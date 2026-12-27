/* Every first-party arcade original must show its menu actions on small
   portrait and landscape screens without clipping or horizontal overflow. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { chromium } = require("playwright");

const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "catalog.js"), "utf8"), context);
const games = context.window.TURBO_CATALOG.filter(item => item.playerAssets === "arcade");
const sizes = [[320, 568], [568, 320], [844, 390]];

(async () => {
  if (!games.length) throw new Error("No arcade catalog entries found");
  const browser = await chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  const failures = [];
  try {
    for (const [width, height] of sizes) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      for (const game of games) {
        errors.length = 0;
        await page.goto(new URL("games/" + game.id + ".html", site).href, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => {
          const overlay = document.querySelector("#overlay");
          return overlay && !overlay.hidden && document.querySelector("#actions button");
        }, null, { timeout: 8000 });
        const state = await page.evaluate(() => {
          const overlay = document.querySelector("#overlay");
          const panel = document.querySelector("#panel");
          const buttons = [...document.querySelectorAll("#actions button")].map(button => {
            const rect = button.getBoundingClientRect();
            const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
            const hit = document.elementFromPoint(x, y);
            return {
              text: (button.textContent || "").trim().slice(0, 30),
              x: rect.x, y: rect.y, width: rect.width, height: rect.height,
              inView: rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
              hit: Boolean(hit && (hit === button || button.contains(hit)))
            };
          });
          const rect = panel.getBoundingClientRect();
          const box = overlay.getBoundingClientRect();
          return {
            panelInView: rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1 && rect.left >= box.left - 1 && rect.right <= box.right + 1,
            overflowX: document.documentElement.scrollWidth > innerWidth + 1,
            buttons
          };
        });
        const badButtons = state.buttons.filter(button => !button.inView || !button.hit || button.width < 44 || button.height < 44);
        if (!state.panelInView || state.overflowX || !state.buttons.length || badButtons.length || errors.length) {
          failures.push({ size: width + "x" + height, game: game.id, panelInView: state.panelInView, overflowX: state.overflowX, badButtons, errors });
        }
      }
      await page.close();
      console.log(`${width}x${height}: ${games.length - failures.filter(item => item.size === width + "x" + height).length}/${games.length} arcade menus fit`);
    }
  } finally {
    await browser.close();
  }
  if (failures.length) {
    console.error(JSON.stringify(failures.slice(0, 12), null, 2));
    console.error(failures.length + " menu layout failures");
    process.exitCode = 1;
  } else {
    console.log(`PASS ${games.length} arcade menus fit ${sizes.length} screen sizes with readable 44px actions`);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
