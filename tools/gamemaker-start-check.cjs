// Real GameMaker launches in the TurboGames player. Use TURBO_CHECK_ALL=1
// for the full set, or pass one or more launcher names to limit downloads.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const phone = process.env.TURBO_PHONE === "1";
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const output = process.env.TURBO_ARTIFACT_DIR;
const games = {
  clnubbysnumberfactory: 5, clkirbysoftandwet: 8, clsoniceexeog: 2, clBusterJam: 17,
  clmindwave: 17, clundertaleyellow: 12, clsugaryspire: 5, clleafblower: 3, clfivenightsatfrickbears3: 9
};

async function check(browser, name) {
  assert.ok(Object.hasOwn(games, name), "Unknown game " + name);
  const page = await browser.newPage(phone
    ? { ...devices["Pixel 7"], deviceScaleFactor: 1, viewport: { width: 844, height: 390 } }
    : { viewport: { width: 1024, height: 765 } });
  const errors = [];
  const attempts = new Map();
  const drop = name === "clfivenightsatfrickbears3" ? "game.unx01" : "game.unx.part2";
  const part = /\.(?:unx|dat)(?:\.part\d+|\d{2})$/;
  const interrupted = process.env.TURBO_INTERRUPT === "1";
  const delay = Number(process.env.TURBO_GAMEMAKER_DELAY) || 0;
  page.setDefaultTimeout(90000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => {
    errors.push(dialog.message());
    await dialog.dismiss();
  });
  if (delay) {
    // The engine used to execute against an uninitialized Module if the
    // smaller setup script happened to arrive later than runner.js.
    await page.route("**/index.js", async route => {
      await page.waitForTimeout(delay);
      await route.continue();
    });
  }
  if (interrupted) {
    await page.route(part, route => {
      const file = route.request().url().split("/").pop();
      const count = (attempts.get(file) || 0) + 1;
      attempts.set(file, count);
      return file === drop && count === 1 ? route.abort("connectionreset") : route.continue();
    });
  }
  try {
    const url = new URL(site);
    url.searchParams.set("play", "library-source/html5-games/" + name + ".html");
    const start = Date.now();
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    await frame.waitForFunction(() => {
      const canvas = window.Module?.canvas;
      return window.Module?.calledRun && canvas.width >= 320 && canvas.clientHeight > 200;
    });
    await frame.locator("#canvas").waitFor({ state: "visible" });
    const elapsed = Date.now() - start;
    await page.waitForTimeout(2500);
    assert.equal(await frame.evaluate(() => self.origin), "null");
    if (phone && name !== "clleafblower") {
      assert.equal(await frame.evaluate(() => document.getElementById("output-container")?.hidden), true);
      assert.doesNotMatch(await frame.locator("body").innerText(), /Exception thrown/i);
    }
    const resources = await frame.evaluate(() => performance.getEntriesByType("resource").map(r => r.name));
    const parts = resources.filter(url => part.test(url));
    assert.equal(new Set(parts).size, games[name], "Missing game or audio part");
    if (interrupted) {
      assert.equal(attempts.size, games[name]);
      for (const [file, count] of attempts) {
        assert.equal(count, file === drop ? 2 : 1, "Unexpected request count for " + file);
      }
    }
    const toggle = page.locator("#fullscreen-button");
    await toggle.click();
    await page.waitForFunction(() => !!document.fullscreenElement);
    await toggle.click();
    await page.waitForFunction(() => !document.fullscreenElement);
    await frame.locator("#canvas").waitFor({ state: "visible" });
    assert.deepEqual(errors, []);
    console.log("PASS", name, elapsed, "ms", games[name], "parts", "fullscreen");
  } finally {
    if (output) {
      fs.mkdirSync(output, { recursive: true });
      await page.screenshot({ path: path.join(output, site.hostname + "-" + name + ".jpg") }).catch(() => {});
    }
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    const list = process.argv.length > 2 ? process.argv.slice(2) : process.env.TURBO_CHECK_ALL
      ? Object.keys(games) : ["clnubbysnumberfactory", "clkirbysoftandwet", "clsoniceexeog", "clleafblower"];
    for (const name of list) {
      try { await check(browser, name); }
      catch (error) { console.error("FAIL", name, error); process.exitCode = 1; }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
