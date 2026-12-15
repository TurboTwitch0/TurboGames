// Exercise the real page under controlled, temporary network failures.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    async function fixture(failures, query = "?view=new") {
      const page = await browser.newPage({viewport: {width: 320, height: 568}, isMobile: true, hasTouch: true});
      const attempts = {};
      const firstError = new Promise(resolve => {
        page.on("response", response => { if (response.status() >= 400) resolve(response); });
      });
      const errors = [];
      page.setDefaultTimeout(12000);
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== site.origin) return route.continue();
        const path = url.pathname.substring(1);
        attempts[path] = (attempts[path] || 0) + 1;
        const fault = failures[path];
        if (fault && attempts[path] <= fault.count) {
          return fault.abort ? route.abort("connectionreset") :
            route.fulfill({status: fault.status || 503, contentType: "text/plain", body: "Cannot load"});
        }
        return route.continue();
      });
      await page.goto(new URL(query, site).href, {waitUntil:"domcontentloaded"});
      async function finish() {
        assert.deepEqual(errors, []);
        await page.close();
      }
      return {page, attempts, firstError, finish};
    }

    const once = { count: 1 };
    for (const failures of [
      {}, {"brand.css": once}, {"catalog.js": once, "library.css": once}, {"source-recovery.js": once, "game-categories.js": {count:2}},
      {"app.js": {count:1, abort:true}}, {"catalog.js": once, "app.js": once, "styles.css": once}
    ]) {
      const {page, attempts, finish} = await fixture(failures);
      const card = page.locator('[data-game-id="realmz-io"]');
      await card.waitFor();
      await page.locator("#startup-recovery").waitFor({state:"hidden"});
      assert.equal(await card.count(), 1);
      assert.equal(attempts["catalog.js"], (failures["catalog.js"]?.count || 0) + 1);
      assert.equal(attempts["app.js"], failures["app.js"] ? 2 : 1);
      for (const [file, failure] of Object.entries(failures)) {
        assert.equal(attempts[file], failure.count + 1, file);
      }
      await page.getByRole("button", {name:"Open Realmz.io", exact:true}).tap();
      await page.frameLocator("#game-frame").locator("h1").waitFor();
      await page.locator("#close-dialog").tap();
      await page.locator("#game-dialog").waitFor({state:"hidden"});
      assert.equal(new URL(page.url()).searchParams.get("view"), "new");
      await finish();
      console.log("PASS startup", Object.keys(failures).join(" + ") || "healthy first request");
    }

    const retired = "library-source/html5-games/clsolarsandbox.html";
    const missing = await fixture({}, "?play=" + encodeURIComponent(retired));
    await missing.page.locator("#player-recovery").waitFor();
    assert.match(await missing.page.locator("#recovery-description").innerText(), /ended support/);
    assert.equal(missing.attempts[retired], undefined);
    assert.equal(await missing.page.locator("#retry-game").isVisible(), false);
    await missing.page.locator("#return-to-collection").tap();
    await missing.page.locator("#game-dialog").waitFor({ state: "hidden" });
    await missing.finish();
    console.log("PASS retired game skips the download and returns to the collection");

    const outage = {"catalog.js": {count:3}};
    const broken = await fixture(outage, "?play=orbit-breaker");
    const reload = broken.page.locator("#startup-recovery a");
    await reload.waitFor();
    assert.equal(broken.attempts["catalog.js"], 3);
    assert.equal(broken.attempts["app.js"], 1);
    assert.equal(new URL(broken.page.url()).searchParams.get("play"), "orbit-breaker");
    await reload.tap();
    await broken.page.frameLocator("#game-frame").locator("canvas").waitFor();
    assert.equal(broken.attempts["catalog.js"], 4);
    await broken.finish();
    console.log("PASS persistent outage stops after two retries and preserves the game URL");

    const game = "games/orbit-breaker.html";
    for (const failure of [once, {count:1, abort:true}, {count:5, status:404}, {count:5}]) {
      const {page, attempts, finish} = await fixture({[game]:failure}, "?play=orbit-breaker");
      if (failure.count === 1) await page.frameLocator("#game-frame").locator("canvas").waitFor();
      else await page.locator("#retry-game").waitFor();
      assert.equal(attempts[game], failure.status === 404 ? 1 : 2);
      await finish();
    }
    console.log("PASS one retry for temporary game errors and no automatic retry for a missing file");

    const closed = await fixture({[game]:once}, "?play=orbit-breaker");
    const response = await closed.firstError;
    assert.equal(response.status(), 503);
    assert.ok(response.url().endsWith(game));
    await closed.page.locator("#close-dialog").tap();
    await closed.page.waitForTimeout(600);
    assert.equal(closed.attempts[game], 1);
    await closed.finish();
    console.log("PASS closing the player cancels an outstanding retry");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
