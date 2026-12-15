/* Check the publisher handoff without sending test input into a multiplayer game. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const publisher = "https://realmz.io/";
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    for (const [width, height] of [[1280, 850], [320, 568], [568, 320]]) {
      const touch = width < 800;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      const click = target => touch ? target.tap() : target.click();
      page.setDefaultTimeout(15000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(site.href, { waitUntil: "domcontentloaded" });
      const card = page.getByRole("button", { name: "Open Realmz.io", exact: true });
      await card.waitFor();
      for (const query of ["realmzio", "Realmz.io"]) {
        await page.locator("#search").fill(query);
        await page.waitForFunction(q => new URL(location.href).searchParams.get("q") === q, query);
        assert.equal(await page.locator("#game-grid article").first().getAttribute("data-game-id"), "realmz-io");
      }
      await click(card);
      const frame = page.frameLocator("#game-frame");
      const play = frame.getByRole("link", { name: "Play on Realmz.io" });
      await play.waitFor();
      // A link can be visible while the player is still loading its image.
      await page.locator("#player-loading").waitFor({ state: "hidden" });
      const sandbox = await page.locator("#game-frame").getAttribute("sandbox");
      assert.equal(sandbox, "allow-popups allow-popups-to-escape-sandbox");
      assert.equal(await frame.locator("script, iframe").count(), 0);
      assert.equal(await page.locator("#open-game-tab").getAttribute("href"), publisher);
      assert.equal(await play.getAttribute("href"), publisher);
      assert.equal(await play.getAttribute("rel"), "noopener noreferrer");
      assert.equal(await play.getAttribute("target"), "_blank");
      assert.equal(await frame.locator("img").evaluate(img => img.complete && img.naturalWidth > 0), true);
      assert.ok(await play.evaluate(el => document.documentElement.scrollWidth <= innerWidth &&
        el.getBoundingClientRect().bottom <= innerHeight && el.getBoundingClientRect().top >= 0));
      await click(page.locator("#save-active-game"));
      await page.locator('#save-active-game[aria-pressed="true"]').waitFor();
      await click(page.locator("#share-game"));
      assert.equal(await page.locator("#game-share-link").inputValue(), new URL("?play=realmz-io", site).href);
      await click(page.locator("#close-share"));
      if (process.env.TURBO_CAPTURE_DIR) await page.screenshot({path:process.env.TURBO_CAPTURE_DIR + "/realmz-" + width + ".png"});
      if (process.env.TURBO_CHECK_PUBLISHER && !touch) {
        const [popup] = await Promise.all([context.waitForEvent("page"), click(play)]);
        await popup.waitForURL(publisher, { waitUntil: "domcontentloaded" });
        assert.equal((await popup.title()).toLowerCase(), "realmz.io");
        assert.equal(await popup.evaluate(() => window.opener === null), true);
        await popup.close();
        console.log("Official site opened in an independent tab");
      }
      await click(page.locator("#close-dialog"));
      await page.locator("#game-dialog").waitFor({state:"hidden"});
      await page.waitForFunction(() => ["recent", "favorites"].every(key =>
        JSON.parse(localStorage.getItem("turbogames:" + key)).includes("realmz-io")));
      await page.locator("#search").fill("Orbit Breaker");
      await click(page.getByRole("button", {name:"Open Orbit Breaker", exact:true}));
      await frame.locator("canvas").waitFor();
      const gameSandbox = await page.locator("#game-frame").getAttribute("sandbox");
      assert.match(gameSandbox, /allow-scripts/);
      assert.doesNotMatch(gameSandbox, /allow-same-origin|escape-sandbox/);
      assert.deepEqual(errors, []);
      await context.close();
      console.log("Passed publisher page, search, Saved, Recent, sharing and player isolation", site.href, width, height);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
