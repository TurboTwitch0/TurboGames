// Start a real level from the menu on a touchscreen and with two keyboard players.
// The original port could finish loading before its files were available, or fail
// in game.lua on the first frame with a second player and no attached joystick.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const output = process.env.TURBO_ARTIFACT_DIR;
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const data = fs.readFileSync(path.join(__dirname, "../catalog.js"), "utf8");
const catalog = JSON.parse(data.substring(data.indexOf("=") + 1).trim().replace(/;$/, ""));
site.searchParams.set("play", catalog.find(game => game.source.endsWith("/clmari0.html")).id);

// Sample the visible game, including the WebGL buffer that has been presented
// by the browser. The engine's own buffer is cleared at the end of each frame.
async function sample(page, canvas, x, y, width, height) {
  const box = await canvas.boundingBox();
  const png = await page.screenshot({ clip: {
    x: box.x + box.width * x, y: box.y + box.height * y,
    width: box.width * width, height: box.height * height
  } });
  return page.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes),
      c => c.charCodeAt(0))], { type: "image/png" }));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    image.close();
    let playerPixels = 0, sky = 0, dark = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 92 && data[i + 1] === 148 && data[i + 2] === 252) sky++;
      if (data[i] < 15 && data[i + 1] < 15 && data[i + 2] < 15) dark++;
      if (data[i] === 252 && data[i + 1] === 152 && data[i + 2] === 56) playerPixels++;
    }
    return { playerPixels, sky: sky * 4 / data.length, dark: dark * 4 / data.length };
  }, png.toString("base64"));
}

// Only the player moves into this patch of sky above the starting hill.
async function airborne(page, canvas) {
  return (await sample(page, canvas, .06, .4, .23, .36)).playerPixels > 4;
}

async function check(browser, phone) {
  const page = await browser.newPage({
    ...(phone ? devices["Pixel 7"] : {}),
    viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 822 },
    deviceScaleFactor: 1, reducedMotion: "reduce"
  });
  const mode = phone ? "touch" : "two-players";
  const errors = [];
  const capture = name => output && page.screenshot({ path: path.join(output, "mari0-" + mode + "-" + name + ".png") });
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
  page.on("console", message => {
    if (/error:.*\.lua:|abort\(|runtimeerror/i.test(message.text())) errors.push(message.text());
  });
  try {
    await page.goto(site.href, { waitUntil: "domcontentloaded" });
    const frame = await (await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]")).contentFrame();
    const canvas = frame.locator("#canvas");
    await frame.waitForFunction(() => window.Module?.didSyncFS && Module.calledRun &&
      Module.finishedDataFileDownloads === 1 && !Module.canvas.hidden, null, { timeout: 50000 });
    const pad = frame.locator("#pad");
    assert.equal(await pad.isVisible(), phone);
    let menuLoaded = false;
    for (let n = 0; !menuLoaded && n < 30; n++) {
      await page.waitForTimeout(440);
      const pixels = await sample(page, canvas, .028, .1, .67, .46);
      menuLoaded = pixels.sky > .26 && pixels.dark > .14;
    }
    assert.ok(menuLoaded, "The main menu never initialized");
    await page.waitForTimeout(440);
    if (phone) {
      await pad.locator("#portal").tap();
      assert.equal(await pad.locator("#portal").getAttribute("aria-pressed"), "true");
    } else {
      await canvas.click({ position: { x: 20, y: 20 } });
      await page.waitForTimeout(650);
      await page.keyboard.press("ArrowRight", { delay: 130 });
      await page.waitForTimeout(430);
    }
    await capture("menu");
    const loaded = page.waitForEvent("console", {
      predicate: m => /Loading mappacks\/smb\/1-1\.txt/i.test(m.text()), timeout: 18000
    });
    if (phone) await pad.getByText("Start", { exact: true }).tap();
    else await page.keyboard.press("Enter", { delay: 140 });
    await loaded;
    await page.waitForTimeout(800);
    await capture("level");
    assert.deepEqual(errors, []);
    assert.equal(await airborne(page, canvas), false);
    if (phone) {
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      const center = async (name, id) => {
        const b = await pad.getByRole("button", { name, exact: true }).boundingBox();
        return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 };
      };
      const jump = await center("Jump", 1);
      const right = await center("Right", 2);
      await touch("touchStart", jump);
      await touch("touchStart", jump, right);
      await page.waitForTimeout(185);
      assert.equal(await pad.locator(".held").count(), 2);
      const moved = await airborne(page, canvas);
      await capture("jump");
      assert.ok(moved, "Touch jump did not leave the ground");
      await touch("touchCancel");
      await frame.waitForFunction(() => !document.querySelector(".held"));
      for (const [width, height] of [[320, 568], [568, 320], [844, 390]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(420);
        const fits = await pad.evaluate(el => [...el.querySelectorAll("button")].every(button => {
          const r = button.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === button;
        }));
        assert.ok(fits, "Clipped controls at " + width + " × " + height);
        const field = await canvas.boundingBox();
        assert.ok(Math.abs(field.width / field.height - 25 / 14) < .02);
        if (width < height) assert.ok((await pad.boundingBox()).y >= field.y + field.height - 1);
        await capture(width + "x" + height);
      }
    } else {
      for (const key of ["j", "Space"]) {
        await page.keyboard.down(key);
        await page.waitForTimeout(235);
        const jumped = await airborne(page, canvas);
        await capture("jump-" + key);
        await page.keyboard.up(key);
        assert.ok(jumped, "No jump with " + key);
        for (let i = 0; i < 14; i++) {
          await page.waitForTimeout(190);
          if (!await airborne(page, canvas)) break;
          assert.ok(i < 13, "Player never landed");
        }
      }
    }
    assert.equal(await page.locator("#player-recovery").isVisible(), false);
    assert.deepEqual(errors, []);
    console.log("PASS Mari0", mode, "World 1-1 and jump controls");
  } catch (error) {
    await capture("failure");
    console.error("FAIL Mari0", mode, errors.slice(0, 3), error);
    process.exitCode = 1;
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    await check(browser, true);
    await check(browser, false);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
