/* Exercise actual native and srcdoc launchers in a fresh browser profile. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const launches = [
  ["cldunkshot", "construct"], ["clslitherio", "construct"],
  ["clgeometrydashscratch", "scratch"], ["clgdsubzero", "scratch"],
  ["clfnfqt", "rhythm"], ["cloutnumbered", "rhythm"], ["clfnfstarlightmayhem", "rhythm"]
];

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1120, height: 790 } });
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    for (const [name, type] of launches) {
      const url = new URL(site);
      const id = "library-source/html5-games/" + name + ".html";
      url.searchParams.set("play", id);
      await page.goto(url.href, { waitUntil: "domcontentloaded" });
      const el = await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc], #game-dialog[open] #game-frame[src]");
      assert.doesNotMatch(await el.getAttribute("sandbox"), /allow-same-origin/);
      const frame = await el.contentFrame();
      await frame.waitForFunction(() => window.__TURBOGAMES_COMPAT_NONCE__ && document.readyState !== "loading"
        && [...document.querySelectorAll("canvas")].some(c => c.clientWidth > 150 && c.clientHeight > 100),
        null, { timeout: 45000 });
      await page.waitForSelector("#player-loading[hidden]", { state: "attached" });
      assert.equal(await frame.evaluate(() => self.origin), "null");
      assert.equal(await frame.evaluate(() => location.protocol === "about:"), type === "construct");
      assert.equal(await frame.evaluate(() => "serviceWorker" in navigator), false);
      assert.equal(await page.evaluate(() => "serviceWorker" in navigator), true);
      if (type === "scratch") {
        const dimensions = await frame.evaluate(() => {
          const count = document.body.childElementCount;
          const box = turboScratchBounds('<svg><g transform="translate(2 4)"><rect width="17" height="9"/></g></svg>');
          return [box.x, box.y, box.width, box.height, document.body.childElementCount - count];
        });
        assert.deepEqual(dimensions, [2, 4, 17, 9, 0]);
        await frame.locator("canvas").first().click({ force: true });
      }
      await frame.evaluate(() => localStorage.setItem("check-bridge", "isolated"));
      await page.waitForFunction(key => JSON.parse(localStorage.getItem(key) || "{}")["check-bridge"] === "isolated",
        "turbogames:save:" + id);
      await page.waitForTimeout(700);
      assert.deepEqual(errors, [], name + " raised a runtime error: " + errors.join(" "));
      console.log(name, type, "canvas, isolation and save bridge passed");
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
