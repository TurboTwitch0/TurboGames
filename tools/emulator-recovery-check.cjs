/* Interrupt individual requests in a real NES Tetris launch, then allow
   the original emulator and game files to run normally in the site player. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
site.searchParams.set("play", "library-source/emulated/nes/cltetris.html");
const cartridge = /\/Tetris[^/]*\.zip$/;
const core = /\/cores\/fceumm[\w-]*-wasm\.data$/;

async function launch(page) {
  const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
  await frame.locator("#startButton").tap();
  return frame;
}

async function check(browser, kind) {
  const page = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true});
  const errors = [], urls = [];
  const loader = kind.startsWith("loader");
  const manual = kind === "missing" || kind.endsWith("outage");
  const packageLimit = kind.startsWith("package-limit");
  let blocked = true;
  page.on("pageerror", err => errors.push(err.message));
  if (loader) {
    // Avoid engine preloads so the route catches loader.js after Play.
    await page.addInitScript(() => {
      if (navigator.connection) Object.defineProperty(navigator.connection, "saveData", { value: true });
    });
  }
  await page.route(loader ? /\/loader\.js$/ : kind === "core" ? core : cartridge, route => {
    const request = route.request();
    if (request.method() !== "GET") return route.continue();
    urls.push(request.url());
    if (!blocked || (!manual && urls.length > 1)) return route.continue();
    if (kind === "disconnected") return route.abort("connectionreset");
    return route.fulfill({
      status:kind === "missing" ? 404 : packageLimit ? 403 : 503,
      headers:{"access-control-allow-origin":"*"},
      body:packageLimit ? "Package size exceeded the configured limit of 50 MB." : "unavailable"
    });
  });
  try {
    await page.goto(site.href, {waitUntil:"domcontentloaded"});
    let frame = await launch(page);
    if (manual) {
      await page.locator("#player-recovery").waitFor({timeout:45000});
      assert.match(await page.locator("#recovery-description").textContent(), /required game file/);
      assert.equal(urls.length, kind === "missing" ? 1 : 2);
      assert.ok(frame.isDetached());
      blocked = false;
      await page.locator("#retry-game").tap();
      frame = await launch(page);
    }
    await frame.waitForFunction(() => window.EJS_emulator?.started, null, {timeout:45000});
    await frame.locator(".ejs_virtualGamepad_button.b_start").waitFor();
    assert.equal(await page.locator("#player-recovery").isVisible(), false);
    assert.equal(urls.length, kind.endsWith("outage") ? 3 : 2);
    assert.equal(new Set(urls).size, 1, "Retry must stay on the original file and engine version");
    assert.deepEqual(errors, []);
    console.log("PASS", site.host, kind, urls.length, "GETs", manual ? "manual recovery" : "automatic recovery");
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"],
    ...(proxy ? {proxy:{server:proxy,bypass:"localhost,127.0.0.1"}} : {})
  });
  try {
    for (const kind of ["package-limit", "package-limit-outage", "loader", "loader-outage", "core", "cartridge", "disconnected", "outage", "missing"]) {
      await check(browser, kind);
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
