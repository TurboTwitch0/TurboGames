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
    async function fixture(failures, query = "?view=new", restrictRules = false) {
      // Context routes also see pass-through requests made by the service worker
      // registered on first load, so every retry is counted exactly once.
      const context = await browser.newContext({viewport: {width: 320, height: 568}, isMobile: true, hasTouch: true});
      const page = await context.newPage();
      const attempts = {};
      const firstError = new Promise(resolve => {
        page.on("response", response => { if (response.status() >= 400) resolve(response); });
      });
      const errors = [];
      page.setDefaultTimeout(12000);
      page.on("pageerror", error => errors.push(error.message));
      if (restrictRules) await page.addInitScript(() => {
        if (window !== window.top) return;
        const sheet = CSSStyleSheet.prototype;
        const rules = Object.getOwnPropertyDescriptor(sheet, "cssRules");
        window.restrictedReads = 0;
        Object.defineProperty(sheet, "cssRules", {
          configurable: true,
          get() {
            if (!this.ownerNode?.hasAttribute("data-core")) return rules.get.call(this);
            window.restrictedReads++;
            throw new DOMException("Stylesheet access restricted", "SecurityError");
          }
        });
      });
      // Keep retry counts deterministic: do not let the first-load offline
      // service worker claim the page and pass retries around the test routes.
      await page.addInitScript(() => {
        if (window !== window.top) return;
        try {
          if (navigator.serviceWorker) {
            Object.defineProperty(navigator.serviceWorker, "register", {
              configurable: true, value: () => Promise.reject(new Error("Service worker disabled in test"))
            });
          }
        } catch {}
      });
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== site.origin) return route.continue();
        const path = url.pathname.substring(1);
        attempts[path] = (attempts[path] || 0) + 1;
        const fault = failures[path];
        if (fault && attempts[path] <= fault.count) {
          return fault.abort ? route.abort("connectionreset") :
            route.fulfill({
              status: fault.status || 503, contentType: "text/plain", body: "Cannot load",
              headers: fault.retryAfter ? { "Retry-After": String(fault.retryAfter) } : {}
            });
        }
        return route.continue();
      });
      await page.goto(new URL(query, site).href, {waitUntil:"domcontentloaded"});
      async function finish() {
        assert.deepEqual(errors, []);
        await context.close();
      }
      return {page, attempts, firstError, finish};
    }

    const once = { count: 1 };
    // An attached sheet with an unreadable rule list is still applied.
    // The recovery check must continue through to a real missing script.
    const restricted = await fixture({ "catalog.js": once }, "?view=new", true);
    await restricted.page.locator('[data-game-id="realmz-io"]').waitFor();
    await restricted.page.locator("#startup-recovery").waitFor({ state: "hidden" });
    assert.ok(await restricted.page.evaluate(() => window.restrictedReads > 0));
    assert.equal(restricted.attempts["catalog.js"], 2);
    assert.equal(restricted.attempts["brand.css"], 1);
    await restricted.finish();
    console.log("PASS unavailable stylesheet rules do not break a real startup retry");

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
      assert.equal(attempts[game], failure.status === 404 ? 1 : failure.count === 1 ? 2 : 3);
      await finish();
    }
    console.log("PASS bounded retries for temporary game errors and no automatic retry for a missing file");

    // A failed save bridge must never allow play with an empty save store.
    const support = ["player-compat.js", "vendor/indexeddb/indexeddb.js"];
    const arcade = ["games/arcade/arcade.css", "games/arcade/arcade.js"];
    const repair = await fixture({
      [support[0]]: once, [support[1]]: { abort: true, count: 1 },
      [arcade[0]]: once, [arcade[1]]: once
    }, "?view=new");
    for (const title of ["Beat Harbor", "Pulsar Hockey"]) {
      await repair.page.getByRole("button", {name: "Open " + title, exact: true}).tap();
      const frame = repair.page.frameLocator("#game-frame");
      await frame.locator("#headline").waitFor();
      assert.equal(await frame.locator("#headline").textContent(), title);
      assert.equal(await frame.locator("#game").evaluate(() => Boolean(self.__TURBOGAMES_COMPAT_NONCE__)), true);
      for (const path of [...support, ...arcade]) assert.equal(repair.attempts[path], 2, path);
      await repair.page.locator("#close-dialog").tap();
      await repair.page.locator("#game-dialog").waitFor({state: "hidden"});
    }
    await repair.finish();
    console.log("PASS retries the save bridge, styles and controls and reuses them on the next launch");

    const outageGame = await fixture({"player-compat.js": {count: 2}}, "?play=beat-harbor");
    await outageGame.page.locator("#player-recovery").waitFor();
    assert.equal(await outageGame.page.locator("#game-frame").count(), 0);
    assert.equal(outageGame.attempts["player-compat.js"], 2);
    await outageGame.page.locator("#retry-game").tap();
    await outageGame.page.frameLocator("#game-frame").locator("#headline").waitFor();
    assert.equal(outageGame.attempts["player-compat.js"], 3);
    await outageGame.finish();
    console.log("PASS failed bridge is not cached and a manual retry restores play");

    for (const [name, loader] of [
      ["clcrazychicken3D", "library-source/html5-games/unity-parts.js"],
      ["clblumgirocket", "vendor/games/construct-paths.js"],
      ["cl8ballclassic", "vendor/games/playables-host.js"],
      ["clgrindcraft", "vendor/games/local-effects.js"],
      ["clBrawlstars", "vendor/games/howler/howler.min.js"],
      ["cldunkshot", "vendor/games/jquery/jquery-2.1.1.min.js"],
      ["clovofixed", "vendor/games/jquery/jquery-3.4.1.min.js"]
    ]) {
      const stopped = await fixture({[loader]: { count: 1, status: 404 }},
        "?play=library-source/html5-games/" + name + ".html");
      await stopped.page.locator("#player-recovery").waitFor();
      assert.equal(stopped.attempts[loader], 1);
      assert.equal(await stopped.page.locator("#game-frame").count(), 0);
      await stopped.finish();
      console.log("PASS missing shared file stops before starting", name);
    }

    // A busy browser can take longer than the default 400 ms delay to
    // deliver a tap. Use a real server cooldown, then check on both sides
    // of the retry deadline that the game was closed while still waiting.
    const retryAfter = 4;
    const closed = await fixture({[game]:{ count: 1, retryAfter }}, "?play=orbit-breaker");
    const response = await closed.firstError;
    assert.equal(response.status(), 503);
    assert.ok(response.url().endsWith(game));
    await closed.page.waitForFunction(seconds => document.querySelector("#download-status")?.textContent.includes("Trying again in " + seconds + " s"), retryAfter);
    await closed.page.locator("#close-dialog").tap();
    await closed.page.locator("#game-dialog").waitFor({ state: "hidden" });
    assert.equal(closed.attempts[game], 1, "player closed during the cooldown");
    await closed.page.waitForTimeout(retryAfter * 1000 + 300);
    assert.equal(closed.attempts[game], 1);
    await closed.finish();
    console.log("PASS closing the player cancels an outstanding retry");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
