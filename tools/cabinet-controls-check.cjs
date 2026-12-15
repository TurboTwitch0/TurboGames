// Exercise the arcade controls and orientation in the real isolated player.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const artifacts = process.env.TURBO_ARTIFACT_DIR;

async function check(browser, source, touch) {
  const label = source.split("/").pop() + (touch ? "-phone" : "-keyboard");
  const page = await browser.newPage(touch ? {
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
    userAgent: devices["Pixel 7"].userAgent
  } : { viewport: { width: 1140, height: 814 } });
  const problems = [];
  page.on("pageerror", error => problems.push(error.message));
  page.on("dialog", d => { problems.push(d.message()); d.dismiss().catch(() => {}); });
  const save = name => artifacts && page.screenshot({ path: path.join(artifacts, label + "-" + name + ".png") });
  try {
    const url = new URL(site);
    url.searchParams.set("play", "library-source/emulated/" + source + ".html");
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const game = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    const start = game.getByRole("button", { name: "PLAY", exact: true });
    await start.waitFor();
    await game.waitForFunction(() => !document.getElementById("startButton").disabled);
    const hint = game.locator(touch ? ".touch-hint" : ".game-keys");
    assert.match(await hint.innerText(), touch ? /Select.*coin.*Start/ : /V.*coin.*Enter/is);
    assert.ok(await hint.isVisible());
    if (touch) await start.tap();
    else await start.press("Enter");
    await game.waitForFunction(() => window.EJS_emulator?.started, null, { timeout: 55000 });
    assert.equal(await game.evaluate(() => self.origin), "null");
    // FBNeo knows this cabinet is vertical. The old build displayed a
    // horizontal 4:3 raster, even after a manual 90-degree rotation.
    await game.waitForFunction(() => EJS_emulator.gameManager.getVideoDimensions("aspect") === .75,
      null, { timeout: 18000 });
    const pad = name => game.locator(".ejs_virtualGamepad_button.b_" + name);
    if (touch) {
      for (const [width, height] of [[568, 320], [667, 375], [390, 844], [844, 390]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(340);
        for (const name of ["select", "start", "speed_fast", "speed_slow"]) {
          const fit = await pad(name).evaluate(button => {
            const r = button.getBoundingClientRect();
            const margin = (innerWidth - .75 * innerHeight) / 2;
            return {
              clickable: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === button,
              inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.top >= 0,
              clear: r.right <= margin || r.left >= innerWidth - margin,
              target: Math.min(r.width, r.height)
            };
          });
          assert.ok(fit.inside && fit.clickable, label + " " + name + " " + width);
          if (width > height) assert.ok(fit.clear && fit.target >= 44, JSON.stringify(fit));
        }
      }
    }
    async function press(name, key) {
      if (!touch) return page.keyboard.press(key, { delay: 145 });
      // Exercise a brief tap, including the credit and Start debounce.
      return pad(name).tap();
    }
    await game.waitForFunction(() => EJS_emulator.gameManager.getFrameNum() > 520);
    await save("intro");
    await press("select", "v");
    await page.waitForTimeout(1020);
    await press("start", "Enter");
    const frame = await game.evaluate(() => EJS_emulator.gameManager.getFrameNum());
    // Journey takes off from a bright red planet before showing its map.
    const target = frame + (source.includes("journey") ? 125 : 355);
    await game.waitForFunction(n => EJS_emulator.gameManager.getFrameNum() > n, target);
    // A running emulator alone can still be in attract mode. Inspect the
    // central playfield after Start, excluding the title bar and touch pad.
    const shot = await page.screenshot(artifacts ? { path: path.join(artifacts, label + "-playing.png") } : {});
    const colors = await page.evaluate(async base64 => {
      const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const ctx = new OffscreenCanvas(80, 100).getContext("2d");
      const { width, height } = image;
      ctx.drawImage(image, width * .4, height * .28, width * .2, height * .63, 0, 0, 80, 100);
      image.close();
      const { data } = ctx.getImageData(0, 0, 80, 100);
      let teal = 0, red = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i+1], b = data[i+2];
        if (g > 90 && b > 110) teal++;
        if (r > 160 && b < 100) red++;
      }
      return { teal, red };
    }, shot.toString("base64"));
    const details = label + " " + JSON.stringify(colors);
    if (source.includes("journey")) assert.ok(colors.red > 2850, "Journey ship " + details);
    else if (source.includes("qbert")) assert.ok(colors.teal > 830, "Q*bert pyramid " + details);
    else assert.ok(colors.red > 620 && colors.teal > 850, "Player Select " + details);
    assert.deepEqual(problems, []);
    console.log("PASS", site.host, label, "3:4 display, launch instructions and controls");
  } catch (error) {
    await save("error");
    console.error(label, problems.slice(0, 4));
    throw error;
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    await check(browser, "clspaceinvaders95", true);
    await check(browser, "arcade/clqbertarcade", true);
    await check(browser, "arcade/cljourneyarcade", false);
    await check(browser, "arcade/clspaceinvade95", false);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
