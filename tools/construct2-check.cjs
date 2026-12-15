// Verify the engine actually ticks inside the library player. An empty canvas
// can also appear in a broken export with a missing dependency.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const phone = process.env.TURBO_TOUCH === "1";
const requested = new Set(process.argv.slice(2));
const catalog = fs.readFileSync(path.join(__dirname, "../catalog.js"), "utf8");
const entries = JSON.parse(catalog.substring(catalog.indexOf("=") + 1).trim().replace(/;$/, ""));
const versions = { jquery2: "2.1.1", jquery3: "3.4.1" };
const games = entries.filter(game => versions[game.playerAssets]);
const nameOf = game => path.parse(game.source).name;

async function check(browser, game) {
  const name = nameOf(game);
  const version = versions[game.playerAssets];
  const url = new URL(site);
  url.searchParams.set("play", game.id);
  const page = await browser.newPage({
    viewport: phone ? { width: 844, height: 390 } : { width: 1150, height: 812 },
    hasTouch: phone, isMobile: phone, reducedMotion: "reduce"
  });
  const errors = [];
  const libraries = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
  page.on("request", request => {
    const file = new URL(request.url()).pathname.split("/").pop();
    if (/^jquery(?:-\d.*)?(?:\.min)?\.js$/i.test(file)) libraries.push(request.url());
  });
  try {
    // Minified runtimes rename tickcount and running_layout. For these,
    // count the engine's own scheduled frames, excluding Playwright's polls.
    await page.addInitScript(() => {
      if (window === window.parent) return;
      const request = window.requestAnimationFrame;
      window.engineFrames = 0;
      window.requestAnimationFrame = function (callback) {
        const engine = window.cr_getC2Runtime?.();
        if (engine && Object.values(engine).includes(callback)) window.engineFrames++;
        return request.call(window, callback);
      };
    });
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const el = await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]");
    const frame = await el.contentFrame();
    const wait = (fn, arg) => frame.waitForFunction(fn, arg, { timeout: 46000 });
    await wait(() => window.jQuery && window.cr_getC2Runtime?.() &&
      (cr_getC2Runtime().tickcount ?? window.engineFrames) > 3);
    const first = await frame.evaluate(() => cr_getC2Runtime().tickcount ?? window.engineFrames);
    if (name === "clovofixed") {
      await wait(() => cr_getC2Runtime().running_layout?.name === "Main Menu" && window.languageJSON?.languages);
    }
    await wait(before => {
      // Some games swap canvases or hide them while leaving the preloader.
      const canvas = document.getElementById("c2canvas");
      return (cr_getC2Runtime().tickcount ?? window.engineFrames) > before + 8
        && canvas?.clientWidth > 85 && canvas.clientHeight > 90;
    }, first);
    const snapshot = await wait(() => {
      const engine = cr_getC2Runtime();
      const canvas = document.getElementById("c2canvas");
      if (!canvas?.clientWidth || !canvas.clientHeight) return false;
      return {
        jquery: jQuery.fn.jquery, ticks: engine.tickcount ?? window.engineFrames, layout: engine.running_layout?.name,
        width: canvas.clientWidth, height: canvas.clientHeight, origin: self.origin,
        bundled: !!window.languageJSON?.languages, zone: typeof window.moment?.tz?.guess
      };
    });
    const state = await snapshot.jsonValue();
    assert.equal(state.origin, "null");
    assert.equal(state.jquery, version);
    assert.ok(state.width > 85 && state.height > 90, JSON.stringify(state));
    assert.deepEqual(libraries, [new URL("vendor/games/jquery/jquery-" + version + ".min.js", site).href]);
    assert.equal(await page.evaluate(() => typeof window.jQuery), "undefined");
    if (name === "clfearassessment") assert.equal(state.zone, "function");
    if (name === "clovofixed") assert.equal(state.bundled, true);
    assert.equal(await page.locator("#player-recovery").isVisible(), false);
    assert.deepEqual(errors, []);
    console.log("PASS", name, phone ? "phone" : "desktop", state.layout || "runtime", state.ticks, "frames");
  } catch (error) {
    console.error("FAIL", name, errors.slice(0, 3), error.message.slice(0, 260));
    process.exitCode = 1;
  } finally {
    await page.close();
  }
}

(async () => {
  const selected = games.filter(game => !requested.size || requested.has(nameOf(game)));
  assert.equal(selected.length, requested.size || games.length);
  assert.ok(selected.length, "no matching Construct 2 games");
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    for (const game of selected) await check(browser, game);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
