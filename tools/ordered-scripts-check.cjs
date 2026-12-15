// A small loopback server simulates an interruption inside a real game
// frame. The browser parses ordinary blocking script tags in source order.
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { chromium } = require("playwright");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const game = "library-source/html5-games/clidlefootballmanager.html";
const target = new URL(site);
target.searchParams.set("play", game);
let counts;
let failures;
const assets = createServer((req, res) => {
  const n = counts[req.url] = (counts[req.url] || 0) + 1;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/javascript");
  if (n <= (failures[req.url] || 0)) {
    res.writeHead(503);
    res.end();
  } else {
    res.end("steps.push(" + JSON.stringify(req.url) + ");");
  }
});

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  await new Promise(resolve => assets.listen(0, "127.0.0.1", resolve));
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(9500);
    const origin = "http://127.0.0.1:" + assets.address().port;
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route(new URL(game, site).href, route => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
        <base href="${origin}/assets/" data-turbo-ordered="./">
        <script>window.steps = ["start"];</script>
        <script src="first.js?v=2&amp;b=3" data-turbo-required></script>
        <script src="second.js"></script>
        <script>steps.push("game");</script>
        <script src="../optional.js"></script>
        <script defer src="late.js"></script>`
    }));
    const first = "/assets/first.js?v=2&b=3";
    const second = "/assets/second.js";
    const dialog = page.locator("#player-recovery");
    async function start(broken) {
      counts = {};
      failures = broken;
      await page.goto(target.href, { waitUntil: "domcontentloaded" });
    }
    async function steps() {
      const el = await page.waitForSelector("#game-frame[srcdoc]");
      const frame = await el.contentFrame();
      await frame.waitForFunction(() => window.steps && document.readyState === "complete");
      assert.equal(await frame.evaluate(() => self.origin), "null");
      return frame.evaluate(() => window.steps);
    }
    const expected = ["start", first, second, "game", "/optional.js", "/assets/late.js"];
    await start({});
    assert.deepEqual(await steps(), expected);
    assert.equal(counts[first], 1);
    await start({ [first]: 1, [second]: 1 });
    assert.deepEqual(await steps(), expected);
    assert.equal(counts[first], 2);
    assert.equal(counts[second], 2);
    assert.equal(await dialog.isHidden(), true);
    assert.equal(await page.locator("#player-status").textContent(), "");
    console.log("PASS healthy files load once and retries finish before dependent code");

    await start({ [first]: 2 });
    await dialog.waitFor({ state: "visible" });
    assert.equal(counts[first], 2);
    assert.equal(new URL(page.url()).searchParams.get("play"), game);
    await page.locator("#retry-game").click();
    assert.deepEqual(await steps(), expected);
    assert.equal(counts[first], 3);
    assert.equal(await dialog.isHidden(), true);
    console.log("PASS a persistent failure offers Retry and the same game can restart");

    await start({ "/optional.js": 1, "/assets/late.js": 1 });
    assert.deepEqual(await steps(), expected.slice(0, 4));
    assert.equal(counts["/optional.js"], 1);
    assert.equal(counts["/assets/late.js"], 1);
    assert.deepEqual(errors, []);
    console.log("PASS unrelated and deferred scripts are left alone");

    // Mr. Mine can also report a widespread image outage after parsing.
    const frame = await page.locator("#game-frame").elementHandle().then(el => el.contentFrame());
    await frame.evaluate(() => window.dispatchEvent(new Event("turbogames:missing-assets")));
    await dialog.waitFor({ state: "visible" });
    assert.equal(await page.locator("#game-frame").count(), 0);
    await page.locator("#retry-game").click();
    assert.deepEqual(await steps(), expected);
    assert.equal(await dialog.isHidden(), true);
    console.log("PASS game-reported missing assets use the same recovery flow");
  } finally {
    await browser.close();
    assets.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
