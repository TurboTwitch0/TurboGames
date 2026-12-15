// Use native touch events all the way from the title screen to a paint stroke.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const artifacts = process.env.TURBO_ARTIFACT_DIR;
site.searchParams.set("play", "library-source/emulated/snes/clmariopaint.html");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: devices["Pixel 7"].userAgent
  });
  const capture = label => artifacts && page.screenshot({ path: path.join(artifacts, "paint-" + label + ".png") });
  const errors = [];
  page.on("dialog", d => { errors.push(d.message()); d.dismiss().catch(() => {}); });
  page.on("pageerror", e => errors.push(e.message));
  try {
    await page.goto(site.href, { waitUntil: "domcontentloaded" });
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    assert.match(await frame.locator(".touch-hint").innerText(), /drag to draw/);
    await frame.locator("#startButton").tap();
    const canvas = frame.locator("canvas[data-trackpad]");
    await canvas.waitFor({ timeout: 52000 });
    assert.equal(await frame.evaluate(() => String(EJS_emulator.allSettings["controller-port-device-p1"])), "2");

    // Find the red toolbar and measure only red ink inside the blank paper.
    async function picture() {
      const bounds = await canvas.boundingBox();
      const png = await page.screenshot({ clip: { ...bounds, height: bounds.width * .75 } });
      return page.evaluate(async encoded => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))]));
        const ctx = new OffscreenCanvas(256, 192).getContext("2d");
        ctx.drawImage(image, 0, 0, 256, 192);
        image.close();
        const data = ctx.getImageData(0, 0, 256, 192).data;
        let white = 0, red = 0, ink = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i+1], b = data[i+2];
          if (Math.min(r, g, b) > 230) white++;
          if (r > 110 && r > g * 1.4 && r > b * 1.4) {
            red++;
            const x = i / 4 % 256, y = Math.floor(i / 1024);
            if (x > 10 && x < 246 && y > 30 && y < 162) ink++;
          }
        }
        return { white, red, ink };
      }, png.toString("base64"));
    }
    const cdp = await page.context().newCDPSession(page);
    async function drag(dx, dy, hold = 0) {
      const bounds = await canvas.boundingBox();
      const point = t => [{ x: bounds.x + bounds.width * .5 + dx*t, y: bounds.y + bounds.height * .71 + dy*t }];
      const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      await send("touchStart", point(0));
      if (hold) await page.waitForTimeout(hold);
      for (let n = 1; n <= 30; n++) await send("touchMove", point(n / 30));
      await send("touchEnd", []);
      await page.waitForTimeout(350);
    }
    const deadline = Date.now() + 23000;
    while ((await picture()).white < 38000) {
      assert.ok(Date.now() < deadline, "Title screen did not open");
      await page.waitForTimeout(470);
    }
    await page.waitForTimeout(950);
    await drag(60, 23);
    await capture("glove");
    // Mario moves across the screen. Click as he passes under the glove.
    let sheet;
    for (let i = 0; i < 18; i++) {
      const box = await canvas.boundingBox();
      for (let click = 0; click < 3; click++) {
        await page.touchscreen.tap(box.x + box.width * .5, box.y + box.height * .7);
        await page.waitForTimeout(190);
      }
      sheet = await picture();
      if (sheet.red > 1500 && sheet.white > 29000) break;
    }
    assert.ok(sheet.red > 1500 && sheet.white > 29000, "Blank canvas did not open " + JSON.stringify(sheet));
    await page.waitForTimeout(1250);
    const before = await picture();
    await drag(-96, -42, 390);
    const after = await picture();
    await capture("line");
    assert.ok(after.ink > before.ink + 40, JSON.stringify({ before, after }));
    await drag(0, 80);
    const moved = await picture();
    assert.ok(Math.abs(after.ink - moved.ink) < 24, "Moving the glove after release should not draw");
    assert.equal(await frame.locator(".ejs_menu_bar_hidden").count(), 1, "A stroke opened the menu");
    assert.deepEqual(errors, []);
    await capture("release");
    console.log("PASS", site.host, "SNES Mouse, tap to start, hold and draw, release and move", before.ink, after.ink, moved.ink);
  } catch (e) {
    await capture("error");
    console.error(errors.slice(0, 3));
    throw e;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
