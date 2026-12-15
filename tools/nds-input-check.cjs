// Exercise real DS input, including the bottom row previously blocked by the
// emulator toolbar. Selecting the other edition must be an explicit action.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const ds = "library-source/emulated/nds/clbejeweledtwistds.html";

async function check(browser, touch) {
  const page = await browser.newPage(touch ? {
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    userAgent: devices["Pixel 7"].userAgent
  } : { viewport: { width: 1140, height: 814 } });
  const errors = [];
  const requests = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => { errors.push(d.message()); d.dismiss().catch(() => {}); });
  page.on("request", r => requests.push(r.url()));
  const type = touch ? "touch" : "mouse";
  const capture = label => process.env.TURBO_ARTIFACT_DIR &&
    page.screenshot({ path: path.join(process.env.TURBO_ARTIFACT_DIR, "nds-" + type + "-" + label + ".png") });
  const action = el => touch ? el.tap() : el.click();
  const flash = "library-source/flash/clbejeweledtwist" + (touch ? "flash" : "") + ".html";
  try {
    const url = new URL(site);
    url.search = "?view=all&q=bejeweled";
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await action(page.locator('[data-game-id="' + flash + '"] .card-launch'));
    const play = page.getByRole("button", { name: "Play DS edition" });
    await play.waitFor();
    assert.equal(new URL(page.url()).searchParams.get("play"), flash);
    assert.equal(await page.locator("#game-frame").count(), 0);
    assert.ok(!requests.some(s => /twistds\.html|bejeweled.+\.(?:swf|part\d+)/i.test(s)));
    await capture("flash");
    await action(play);
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    assert.equal(new URL(page.url()).searchParams.get("play"), ds);
    assert.equal(new URL(await page.locator("#game-share-link").inputValue()).searchParams.get("play"), ds);
    await frame.waitForSelector("canvas[data-ds-input]", { timeout: 68000 });
    assert.ok(await frame.evaluate(() => EJS_emulator.started && !EJS_emulator.enableMouseLock));
    assert.equal(await frame.evaluate(() => self.origin), "null");
    if (touch) {
      const pad = frame.locator(".ejs_virtualGamepad_button.b_start");
      for (const label of ["Show gamepad", "Hide gamepad", "Show gamepad", "Hide gamepad"]) {
        await action(frame.getByRole("button", { name: label }));
        await pad.waitFor({ state: label.startsWith("Show") ? "visible" : "hidden", timeout: 2800 });
      }
    }

    // Top/bottom mode keeps both 4:3 screens, aligned to the top on phones.
    async function bottomScreen() {
      // The save reminder can temporarily change the toolbar height.
      const box = await frame.locator("canvas.ejs_canvas").boundingBox();
      const h = Math.min(box.height / 2, box.width * .75);
      const w = h * 4 / 3;
      return { x: box.x + (box.width - w) / 2, y: box.y + h, width: w, height: h };
    }
    const press = async (u, v) => {
      const lower = await bottomScreen();
      const x = lower.x + u * lower.width, y = lower.y + v * lower.height;
      if (touch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y, { delay: 155 });
      await page.waitForTimeout(400);
      if (touch) {
        assert.equal(await frame.locator(".ejs_menu_bar_hidden").count(), 1, "a tap opened the emulator menu");
      }
    };
    // Look for the three orange New buttons, the green name keyboard, then
    // the four orange buttons around Play. This checks that the game responds.
    async function state() {
      const png = await page.screenshot({ clip: await bottomScreen() });
      return page.evaluate(async data => {
        const blob = new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]);
        const image = await createImageBitmap(blob);
        const ctx = new OffscreenCanvas(80, 60).getContext("2d");
        ctx.drawImage(image, 0, 0, 80, 60);
        const name = new OffscreenCanvas(256, 192).getContext("2d");
        name.drawImage(image, 0, 0, 256, 192);
        image.close();
        const pixels = ctx.getImageData(0, 0, 80, 60).data;
        let orange = 0, middle = 0, bottom = 0, green = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const x = i / 4 % 80, y = Math.floor(i / 320);
          const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
          if (r > 165 && g > 65 && g < 205 && b < 88) {
            orange++;
            if (x >= 10 && x < 70 && y >= 37 && y < 46) bottom++;
            if (x >= 20 && x < 60 && y >= 24 && y < 37) middle++;
          }
          if (g > 86 && g > r * 1.4 && g > b * 1.3) green++;
        }
        // The publisher logo is orange too, but has no third button.
        if (orange > 550 && middle > 85 && bottom > 120) return "profiles";
        if (orange > 570 && middle < 65) return "menu";
        if (orange < 100 && green > 300) {
          // The centered name replaces "Enter Name". At DS resolution the
          // two letters span 15px, a single letter 8px and the prompt 74px.
          const field = name.getImageData(64, 18, 128, 15).data;
          let left = 128, right = 0;
          for (let i = 0; i < field.length; i += 4) {
            if (Math.min(field[i], field[i + 1], field[i + 2]) < 155) continue;
            left = Math.min(left, i / 4 % 128);
            right = Math.max(right, i / 4 % 128);
          }
          if (right - left >= 10 && right - left <= 21) return "named";
          return "keyboard";
        }
        return "intro";
      }, png.toString("base64"));
    }
    async function waitFor(screen, timeout = 14000) {
      const start = Date.now();
      let observed;
      while (Date.now() - start < timeout) {
        observed = await state();
        if (observed === screen) {
          await page.waitForTimeout(1110);
          if (await state() === screen) return capture(screen);
        }
        await page.waitForTimeout(460);
      }
      assert.fail(type + " expected " + screen + ", last saw " + observed);
    }
    await waitFor("profiles", 69000);
    await press(.5, .30);
    await waitFor("keyboard");
    // Select G, then D. The uppercase and lowercase layouts differ.
    await press(.46, .567);
    await press(.31, .567);
    await waitFor("named", 5000);
    // The check mark is in the last 6% of the display.
    await press(.91, .94);
    await waitFor("menu", 25000);
    assert.equal(await frame.evaluate(() => !!document.pointerLockElement), false);
    assert.ok(!requests.some(s => /bejeweled.+\.swf/i.test(s)));
    await action(page.locator("#close-dialog"));
    await page.locator("#game-dialog").waitFor({ state: "hidden" });
    assert.equal(new URL(page.url()).searchParams.get("play"), null);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:recent"))[0]), ds);
    assert.deepEqual(errors, []);
    console.log("PASS", site.host, type, "Flash recovery, DS profile, keyboard, confirm, game menu and return");
  } catch (e) {
    await capture("error");
    console.error(errors.slice(-3));
    throw e;
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    if (!process.argv.includes("--touch")) await check(browser, false);
    if (!process.argv.includes("--mouse")) await check(browser, true);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
