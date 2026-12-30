/* Verify the real emulator, including first input, in the isolated site player. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const tetris = "library-source/emulated/nes/cltetris.html";

async function checkLaunch(browser, touch) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1152, height: 800 },
    hasTouch: touch, isMobile: touch, reducedMotion: "reduce"
  });
  try {
    const errors = [], downloads = [], cartridge = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("request", request => {
      downloads.push(request.url());
      if (/Tetris.*\.zip/.test(request.url())) cartridge.push(request.method());
    });
    const url = new URL(site);
    url.searchParams.set("play", tetris);
    if (touch) url.searchParams.set("embed", "1");
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const el = await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]");
    const frame = await el.contentFrame();
    const launch = frame.getByRole("button", { name: "PLAY", exact: true });
    await launch.waitFor();
    await frame.waitForFunction(() => !document.getElementById("startButton").disabled);
    assert.equal(await frame.evaluate(() => self.origin), "null");
    assert.equal(await page.locator("#game-grid .game-card").count(), 0);
    assert.equal(await frame.locator(".game-keys").isVisible(), !touch);
    assert.equal(await frame.locator(".touch-hint").isVisible(), touch);
    assert.equal(await frame.locator(".game-cover").evaluate(el => el.naturalWidth > 0), true);
    assert.equal(downloads.some(s => /\.zip|cloak\.js|fonts\.googleapis/.test(s)), false);
    const preloads = await frame.evaluate(() => [...document.querySelectorAll('link[rel="preload"]')].map(link => link.href));
    for (const file of ["loader.js", "emulator.min.js", "emulator.min.css"]) {
      assert.equal(preloads.filter(url => url.endsWith("/" + file)).length, 1, file);
    }
    if (touch) await launch.tap();
    else { await launch.focus(); await page.keyboard.press("Enter"); }
    await launch.waitFor({ state: "hidden", timeout: 3000 });
    await frame.waitForFunction(() => window.EJS_emulator?.started, null, { timeout: 50000 });
    assert.deepEqual(cartridge, ["GET"], "A fresh frame needs only the cartridge itself");
    assert.equal(downloads.some(s => /cloak\.js/.test(s)), false);
    assert.equal(await frame.locator(".emulator-intro").isVisible(), false);
    const pad = frame.locator(".ejs_virtualGamepad_button.b_start");
    const canvas = frame.locator("canvas.ejs_canvas");
    await canvas.waitFor();
    await pad.waitFor({ state: touch ? "visible" : "hidden" });
    if (touch) {
      // The automatic menu used to cover the pad for the first three seconds.
      await page.waitForTimeout(650);
      assert.equal(await pad.evaluate(button => {
        const box = button.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === button;
      }), true, "The opening menu must not intercept Start");
      await frame.locator(".ejs_virtualGamepad_open").tap();
      const menu = frame.locator(".ejs_menu_bar:not(.ejs_menu_bar_hidden)");
      await menu.waitFor({ timeout: 1600 });
      assert.match(await menu.textContent(), /Save State/i);
      await menu.waitFor({ state: "hidden", timeout: 6000 });
    }
    const cdp = await page.context().newCDPSession(page);
    async function pressStart() {
      if (!touch) return page.keyboard.press("Enter", { delay: 110 });
      const box = await pad.boundingBox();
      assert.ok(box && box.y + box.height <= page.viewportSize().height);
      const touchPoints = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
      await page.waitForTimeout(110);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    // The emulator starts before the copyright notice accepts input.
    // Wait for the cyan board frame unique to gameplay, without changing
    // the game clock or reading emulated memory. Use the entire canvas so
    // letterboxing and touch controls can move with the viewport.
    const boardVisible = async () => {
      const data = (await canvas.screenshot()).toString("base64");
      return page.evaluate(async image => {
        const bitmap = await createImageBitmap(await (await fetch("data:image/png;base64," + image)).blob());
        const buffer = document.createElement("canvas");
        buffer.width = bitmap.width;
        buffer.height = bitmap.height;
        const context = buffer.getContext("2d");
        context.drawImage(bitmap, 0, 0);
        bitmap.close();
        const pixels = context.getImageData(0, 0, buffer.width, buffer.height).data;
        let cyan = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
          if (g > 140 && g - r > 20 && b > 140 && Math.abs(g - b) < 25) cyan++;
        }
        return cyan > buffer.width * buffer.height * .012;
      }, data);
    };
    const deadline = Date.now() + 45000;
    let playing = false;
    while (!playing && Date.now() < deadline) {
      await pressStart();
      await page.waitForTimeout(850);
      playing = await boardVisible();
    }
    assert.ok(playing, "Tetris did not reach the playfield with Start");
    if (touch) {
      await page.setViewportSize({ width: 844, height: 390 });
      await pad.waitFor();
      await page.waitForTimeout(550);
      await pressStart();
    } else {
      await page.keyboard.down("ArrowDown");
      await page.waitForTimeout(760);
      await page.keyboard.up("ArrowDown");
    }
    assert.equal(await frame.evaluate(() => Boolean(window.EJS_emulator?.started)), true);
    await page.locator("#save-active-game").click();
    await page.waitForSelector('#save-active-game[aria-pressed="true"]');
    await page.locator("#close-dialog").click();
    await page.waitForSelector("#game-grid .game-card", { state: "attached" });
    assert.equal(await page.locator("#saved-count").textContent(), "1");
    assert.equal(await page.locator(".recent-pick").first().getAttribute("data-recent-id"), tetris);
    assert.equal(new URL(page.url()).searchParams.has("play"), false);
    assert.deepEqual(errors, []);
    console.log(touch ? "Touch + rotation" : "Keyboard", "passed with Tetris, Saved, Recent and deferred cards");
  } finally { await page.close(); }
}
async function checkModuleLaunch(browser) {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, reducedMotion: "reduce"
  });
  const requests = [], errors = [];
  page.on("request", request => requests.push(request.url()));
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => {
    if (r.status() >= 400 && /\/(?:emu@|EmulatorJS@)|NBA%20Jam/i.test(r.url())) errors.push(r.status() + " " + r.url());
  });
  try {
    const url = new URL(site);
    url.searchParams.set("play", "library-source/emulated/snes/clnbajamte.html");
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    await frame.waitForFunction(() => document.getElementById("startButton")?.disabled === false);
    assert.equal(await frame.locator('link[rel="modulepreload"][href$="/emulator.min.js"]').count(), 1);
    assert.ok(!requests.some(url => /\.zip|cloak\.js|\/cores\//.test(url)), "wait for Play before fetching the core and cartridge");
    await frame.locator("#startButton").tap();
    await frame.waitForFunction(() => window.EJS_emulator?.started, null, { timeout: 60000 });
    await frame.locator("canvas.ejs_canvas").waitFor();
    await frame.locator(".ejs_virtualGamepad_button.b_start").tap();
    // Chromium can omit early srcdoc preloads from page.on("request").
    // Resource Timing in the frame includes the preload and any duplicate.
    const resources = await frame.evaluate(() => performance.getEntriesByType("resource").map(r => r.name));
    for (const file of ["loader.js", "emulator.min.js", "emulator.min.css"]) {
      assert.equal(resources.filter(url => url.endsWith("/" + file)).length, 1, file);
    }
    assert.equal(requests.filter(url => /NBA%20Jam.*\.zip/i.test(url)).length, 1);
    assert.equal(requests.filter(url => /\/cores\/snes9x(?:-legacy)?-wasm\.data/.test(url)).length, 1);
    assert.deepEqual(errors, []);
    console.log("NBA Jam Tournament Edition on SNES started with one download each for module, style, core and cartridge");
  } finally { await page.close(); }
}

async function checkLibraryLaunchers(browser) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce"
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const requests = [];
  page.on("request", r => requests.push(r.url()));
  try {
    for (const [slug, size] of [["clpokeblack2", 154], ["clmedalofhonor", 526], ["clgloryhunters", 0]]) {
      const url = new URL(site);
      url.searchParams.set("play", "library-source/html5-games/" + slug + ".html");
      await page.goto(url.href, { waitUntil: "domcontentloaded" });
      const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
      const start = frame.locator("#startButton");
      await frame.waitForFunction(() => document.getElementById("startButton")?.disabled === false);
      const label = frame.locator(".download-size");
      assert.equal(await label.count(), size ? 1 : 0);
      assert.equal(await frame.evaluate(() => self.origin), "null");
      assert.equal(await frame.evaluate(() => EJS_defaultOptions["virtual-gamepad"]), "enabled");
      await frame.locator(".game-cover").waitFor();
      for (const [width, height] of [[390, 844], [844, 390], [320, 568]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(180);
        if (size) assert.equal(await label.innerText(), size + " MB download");
        for (const control of size ? [start, label] : [start]) {
          const fits = await control.evaluate(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
          });
          assert.ok(fits, slug + " at " + width);
        }
      }
      assert.ok(!requests.some(s => /cloak\.js|\/genizy\/emu|\.zip(?:$|\?)|\.gb$|google\.com\/jsapi/i.test(s)));
      // The large archives are opt-in. Keep real input and full startup
      // coverage for the small Game Boy title on normal test runs.
      if (!size || process.env.TURBO_LARGE_GAMES === "1") {
        await start.tap();
        await frame.waitForFunction(() => window.EJS_emulator?.started, null, { timeout: size ? 240000 : 50000 });
        await frame.locator("canvas.ejs_canvas").waitFor();
        await frame.locator(".ejs_virtualGamepad_button.b_start").waitFor();
        await frame.locator(".ejs_virtualGamepad_button.b_start").tap();
        assert.ok(!await frame.locator(".emulator-intro").isVisible());
        console.log("Touch launch and controls", slug);
      } else console.log("Verified size, deferred download and touch layout", slug);
      requests.length = 0;
    }
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    await checkModuleLaunch(browser);
    await checkLaunch(browser, false);
    await checkLaunch(browser, true);
    await checkLibraryLaunchers(browser);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
