// Interrupt one loader request while real Unity data is downloading. Exercise
// the tutorial, browser locale and mouse capture inside the site sandbox.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const output = process.env.TURBO_ARTIFACT_DIR;
const interrupt = process.argv.includes("--interrupt");
const id = "library-source/html5-games/clDigOutofPrison.html";
site.searchParams.set("play", id);

async function play(browser) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 814 }, locale: "en-US" });
  const errors = [];
  let attempts = 0, playing = false;
  page.setDefaultTimeout(50000);
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    if (m.text().includes("Gameplay Start")) playing = true;
    if (/ArgumentNullException|CRASH Initialization SDK|wasm streaming compile failed/i.test(m.text())) errors.push(m.text());
  });
  if (interrupt) {
    await page.context().route("**/*.loader.js", route => ++attempts === 1
      ? route.fulfill({ status: 503, body: "Temporary loader failure" }) : route.continue());
  }
  const shot = name => output && page.screenshot({ path: path.join(output, "prison-" + name + ".png") });
  try {
    await page.goto(site.href, { waitUntil: "domcontentloaded" });
    const element = await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]");
    const frame = await element.contentFrame();
    await frame.waitForFunction(() => window.gameInstance?.Module && initGame);
    // A cross-process iframe can start its downloads before Playwright
    // attaches. Check the frame's own recorded requests on a real release.
    const urls = await frame.evaluate(() => performance.getEntriesByType("resource").map(e => e.name));
    const parts = urls.filter(url => /\.(?:wasm|data)\.br\.part\d+$/.test(url));
    if (interrupt) assert.equal(attempts, 2, "The injected failure must be observed and retried");
    assert.equal(urls.filter(url => url.endsWith(".loader.js")).length, interrupt ? 2 : 1);
    assert.equal(parts.length, 4);
    assert.equal(new Set(parts).size, 4);
    assert.equal(await frame.evaluate(() => JSON.parse(environmentData).language), "en");
    assert.equal(await frame.evaluate(() => self.origin), "null");
    const canvas = frame.locator("#unity-canvas");
    await shot("start");
    for (let n = 0; n < 17 && !playing; n++) {
      await canvas.click({ delay: 95 });
      await page.waitForTimeout(950);
    }
    assert.ok(playing, "The tutorial did not start");
    await canvas.click({ delay: 120 });
    await frame.waitForFunction(() => document.pointerLockElement === document.getElementById("unity-canvas"));
    await shot("before");
    await page.keyboard.down("w");
    await page.waitForTimeout(820);
    await page.keyboard.up("w");
    await shot("after");
    await frame.evaluate(() => document.exitPointerLock());
    assert.equal(await page.locator("#player-recovery").isVisible(), false);
    assert.doesNotMatch(await page.locator("#player-status").innerText(), /loading error/i);
    assert.deepEqual(errors, []);
    console.log("PASS", site.host, "Dig Out of Prison", interrupt ? "loader retry" : "normal launch",
      "four unique parts, tutorial and pointer lock");
  } catch (error) {
    await shot("failure");
    console.error("Intercepted loader requests", attempts, errors.slice(0, 3));
    throw error;
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try { await play(browser); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
