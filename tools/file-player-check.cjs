// A tiny original 6502 program, so this check never needs a player's files.
// Display blue, turn red while the NES A button is down, then return to blue.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, devices } = require("playwright");

function colorTest() {
  const rom = Buffer.alloc(16 + 16384 + 8192);
  rom.set([0x4e, 0x45, 0x53, 0x1a, 1, 1]);  // iNES, NROM-128
  const reset = [
    0x78, 0xd8, 0xa2, 0xff, 0x9a, 0xe8,
    0x8e, 0, 0x20, 0x8e, 1, 0x20, 0x8e, 0x10, 0x40, 0x2c, 2, 0x20, 0x10, 0xfb
  ];
  const loop = [
    0x2c, 2, 0x20, 0x10, 0xfb, // VBlank
    0xa9, 1, 0x8d, 0x16, 0x40, 0xa9, 0, 0x8d, 0x16, 0x40, 0xad, 0x16, 0x40, 0x29, 1,
    0xf0, 4, 0xa9, 0x16, 0xd0, 2, 0xa9, 0x21, 0xaa, // read A and select color
    0xa9, 0x3f, 0x8d, 6, 0x20, 0xa9, 0, 0x8d, 6, 0x20, 0x8e, 7, 0x20,
    0x8d, 6, 0x20, 0x8d, 6, 0x20, 0x4c, reset.length, 0x80 // background at $3f00
  ];
  rom.set([...reset, ...loop], 16);
  rom.set([0, 0x80, 0, 0x80, 0, 0x80], 16 + 0x4000 - 6);
  return rom;
}

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const artifacts = process.env.TURBO_ARTIFACT_DIR;
const id = "library-source/emulated/nes/clburgertime.html";

async function check(browser, touch) {
  const label = touch ? "touch" : "keys";
  const context = await browser.newContext({
    ...(touch ? {
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: devices["Pixel 7"].userAgent
    } : { viewport: { width: 1140, height: 814 } })
  });
  const page = await context.newPage();
  // BurgerTime now has a working source. Use a local fixture entry so the
  // Play your copy path stays covered without changing the real catalog.
  await page.route("**/catalog.js*", async route => {
    const response = await route.fetch();
    const text = await response.text();
    const prefix = "window.TURBO_CATALOG = ";
    assert.ok(text.trimStart().startsWith(prefix), "catalog.js should assign window.TURBO_CATALOG");
    const source = text.trim();
    const end = source.lastIndexOf(";");
    const catalog = JSON.parse(source.slice(prefix.length, end > 0 ? end : undefined));
    const fixture = catalog.find(item => item.id === id);
    assert.ok(fixture, "BurgerTime must exist in the catalog fixture");
    fixture.sourceStatus = "unavailable";
    fixture.fileCore = "nes";
    fixture.sourceIssue = "Test fixture: no source file";
    await route.fulfill({ response, body: prefix + JSON.stringify(catalog) + ";\n", headers: { ...response.headers(), "content-type": "application/javascript; charset=utf-8" } });
  });
  const save = tag => artifacts && page.screenshot({ path: path.join(artifacts, "file-" + label + "-" + tag + ".png") });
  const errors = [], requests = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => { errors.push(d.message()); d.dismiss().catch(() => {}); });
  page.on("request", r => requests.push(r));
  const tap = locator => touch ? locator.tap() : locator.click();
  const localFile = name => ({ name, buffer: colorTest(), mimeType: "application/octet-stream" });
  const backup = JSON.stringify({ score: "7654321" });
  const saveKey = "turbogames:save:" + id;
  try {
    const url = new URL(site);
    url.searchParams.set("play", id);
    await page.addInitScript(([key, data]) => {
      if (self === top) localStorage.setItem(key, data);
    }, [saveKey, backup]);
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const play = page.getByRole("button", { name: "Play your copy" });
    await play.waitFor();
    await save("recovery");
    assert.equal(await page.locator("#retry-game").isVisible(), false);
    await tap(play);
    const frame = await (await page.waitForSelector("#game-frame[data-file-player][srcdoc]")).contentFrame();
    const input = frame.locator("#file");
    await frame.getByRole("button", { name: "Choose file" }).waitFor();
    assert.equal(await input.getAttribute("accept"), ".nes");
    assert.equal(await frame.evaluate(() => origin), "null");
    assert.equal(await page.locator("#game-frame").getAttribute("sandbox"), "allow-scripts allow-downloads");
    assert.equal(await frame.evaluate(() => localStorage.getItem("score")), null);
    await frame.evaluate(() => localStorage.setItem("score", "1"));
    await save("choose");
    await input.setInputFiles(localFile("private-sample.gba"));
    await frame.getByText(/doesn’t match/).waitFor();
    await input.setInputFiles({ ...localFile("private-sample.nes"), buffer: Buffer.alloc(16400) });
    await frame.getByText(/doesn’t match/).waitFor();
    assert.ok(requests.every(r => !r.url().includes(id) && !r.url().includes("emulatorjs.org")));
    const before = requests.length;
    await input.setInputFiles(localFile("private-sample.NES"));
    await frame.waitForFunction(() => window.EJS_emulator?.started, null, { timeout: 54000 });
    await frame.waitForFunction(() => EJS_emulator.gameManager.getFrameNum() > 32);
    assert.equal(await frame.evaluate(() => EJS_gameUrl.name), "game.nes");
    assert.equal(await input.inputValue(), "");
    async function verify(red, name) {
      const box = await frame.locator("canvas.ejs_canvas").boundingBox();
      const pixels = await page.screenshot({ clip: { x: box.x + box.width / 2, y: box.y + box.height * .23, width: 6, height: 6 } });
      const rgb = await page.evaluate(async b64 => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]));
        const ctx = new OffscreenCanvas(6, 6).getContext("2d");
        ctx.drawImage(image, 0, 0);
        return Array.from(ctx.getImageData(2, 2, 1, 1).data);
      }, pixels.toString("base64"));
      assert.ok((red ? rgb[0] - rgb[2] : rgb[2] - rgb[0]) > 90, name + " " + rgb);
      await save(name);
    }
    await verify(false, "running");
    const cdp = await page.context().newCDPSession(page);
    if (touch) {
      const key = frame.locator(".ejs_virtualGamepad_button.b_a");
      const b = await key.boundingBox();
      assert.ok(b?.width >= 44 && await key.evaluate(el => {
        const r = el.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
      }));
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart", touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 }]
      });
    } else await page.keyboard.down("z");
    await page.waitForTimeout(380);
    await verify(true, "pressed");
    if (touch) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else await page.keyboard.up("z");
    await page.waitForTimeout(380);
    await verify(false, "released");
    for (const request of requests.slice(before)) {
      const href = request.url();
      assert.equal(request.method(), "GET");
      assert.equal(request.postData(), null);
      // Cover artwork can arrive while the game starts. It is not user data.
      if (href.startsWith(site.origin + "/assets/")) continue;
      assert.doesNotMatch(href, /private-sample|[?]/i);
      assert.match(href, /^(blob:null\/|https:\/\/cdn\.emulatorjs\.org\/4\.2\.3\/data\/)/);
    }
    await tap(page.locator("#reload-game"));
    const next = page.frameLocator("#game-frame");
    await next.getByRole("button", { name: "Choose file" }).waitFor();
    assert.equal(await next.locator("#file").inputValue(), "");
    await tap(page.locator("#close-dialog"));
    await page.locator("#game-dialog").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(k => localStorage.getItem(k), saveKey), backup);
    assert.ok(!await page.evaluate(key => (localStorage.getItem("turbogames:recent") || "").includes(key), id));
    assert.deepEqual(errors, []);
    console.log("PASS", site.host, label, "local file, controller colors, no upload, reload, saves and Recent");
  } catch (e) { await save("fail"); console.error(label, errors.slice(0, 3)); throw e; }
  finally { await page.close(); await context.close(); }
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
})().catch(e => { console.error(e); process.exitCode = 1; });
