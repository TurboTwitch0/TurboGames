// Walk New games as a visitor. TURBO_CHECK_PUBLISHER=1 also follows each
// publisher link once, stopping at its landing page without entering a room.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const games = ["Realmz.io", "Bonk.io", "skribbl.io", "Splix.io", "GoBattle.io", "Hexanaut.io", "Gartic.io"];
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    for (const [width, height] of [[1280, 850], [320, 568], [568, 320], [390, 844]]) {
      const touch = width < 800;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      const activate = target => touch ? target.tap() : target.click();
      page.setDefaultTimeout(18000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const external = new Set();
      page.on("request", request => {
        const { protocol, origin } = new URL(request.url());
        if (protocol.startsWith("http") && origin !== site.origin) external.add(origin);
      });
      await page.goto(new URL("?view=new", site).href, { waitUntil: "domcontentloaded" });
      const frame = page.frameLocator("#game-frame");
      for (const title of games) {
        const id = title.toLowerCase().replace(".", "-");
        const url = "https://" + title.toLowerCase() + "/";
        const card = page.locator('#game-grid [data-game-id="' + id + '"]');
        await activate(card.getByRole("button", {name: "Open " + title, exact: true}));
        const link = frame.getByRole("link");
        await link.waitFor();
        await page.locator("#player-loading").waitFor({state: "hidden"});
        assert.equal(await frame.locator("h1").innerText(), title);
        assert.equal(await page.locator("#open-game-tab").getAttribute("href"), url);
        assert.equal(await frame.locator("script, iframe").count(), 0);
        assert.equal(await link.getAttribute("href"), url);
        assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
        assert.equal(await link.getAttribute("target"), "_blank");
        assert.ok(await link.evaluate(el => {
          const rect = el.getBoundingClientRect();
          return rect.height >= 44 && rect.top >= 0 && rect.bottom <= innerHeight &&
            document.documentElement.scrollWidth <= innerWidth;
        }), title + " play button must fit the player at " + width);
        assert.ok(await frame.locator("img").evaluate(img => img.complete && img.naturalWidth > 0));
        assert.ok(!external.has(new URL(url).origin), "Publisher should only load after activation");
        await activate(page.locator("#save-active-game"));
        await page.locator('#save-active-game[aria-pressed="true"]').waitFor();
        if (process.env.TURBO_CHECK_PUBLISHER && width === 390) {
          const [popup] = await Promise.all([context.waitForEvent("page"), activate(link)]);
          await popup.waitForURL(url, {waitUntil: "domcontentloaded", timeout: 30000});
          assert.ok((await popup.title()).toLowerCase().includes(id.split("-")[0]), title);
          assert.ok(await popup.evaluate(() => window.opener === null));
          await popup.close();
          assert.equal(new URL(page.url()).searchParams.get("play"), id);
        }
        await activate(page.locator("#close-dialog"));
        await page.locator("#game-dialog").waitFor({state: "hidden"});
        await page.waitForFunction(id => ["recent", "favorites"].every(key =>
          JSON.parse(localStorage.getItem("turbogames:" + key)).includes(id)), id);
        console.log("PASS", site.host, width, title);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
