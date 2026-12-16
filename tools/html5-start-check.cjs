// Open the existing launchers through the real library player. No substituted
// network responses, save injection or alternate player origin.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const construct = [
  "clblumgirocket", "clNutsandBoltsScrewingPuzzle", "clbearsus", "clfallguys",
  "cldandysworldclicker", "cldoomgallery", "clescalatingduel",
  "clfisheatgettingbig", "clmomoscrushers", "clsmc", "clsquidplayground",
  "clminecraftcasesim", "clwheeliebike", "clvolleyrandom", "clsoccerrandomgood", "clbasketrandom", "clboxingrandom"
];

async function check(browser, name, phone) {
  const page = await browser.newPage({
    viewport: phone ? { width: 844, height: 390 } : { width: 1130, height: 820 },
    hasTouch: phone, isMobile: phone, reducedMotion: "reduce"
  });
  const errors = [];
  const parts = new Set();
  if (name === "cljetpackjoyride") {
    page.on("response", response => {
      const path = new URL(response.url()).pathname;
      if (path.includes("/genizy/jride")) errors.push("Stale asset URL " + path);
      if (path.startsWith("/gh/bubblfan/jride@") && /\/(assets|css\/font)\//.test(path)) {
        if (!response.ok()) errors.push(response.status() + " " + path);
        else parts.add(path);
      }
    });
  }
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
  try {
    const url = new URL(site);
    url.searchParams.set("play", "library-source/html5-games/" + name + ".html");
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const el = await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]");
    const frame = await el.contentFrame();
    const wait = fn => frame.waitForFunction(fn, null, { timeout: 44000 });
    if (name === "cljetpackjoyride") {
      await wait(() => document.querySelector("#phaser-canvas canvas")?.width >= 960);
      // The canvas also existed in the broken game. Check Phaser received
      // all 373 game resources and the title font before starting a run.
      for (let i = 0; i < 200 && parts.size < 374; i++) await page.waitForTimeout(500);
      assert.ok(parts.size >= 374, "Incomplete Jetpack assets: " + parts.size);
      await page.waitForTimeout(7000);
      const canvas = frame.locator("#phaser-canvas canvas").first();
      const box = await canvas.boundingBox();
      assert.ok(box && box.width > 315, "Missing game area");
      await page.mouse.move(box.x + box.width * .5, box.y + box.height * .8);
      await page.mouse.down();
      await page.waitForTimeout(2400);
      await page.mouse.up();
      await page.waitForTimeout(1500);
    } else if (name === "clnightcatsurvival") {
      await wait(() => window.gameInstance?.Module &&
        document.querySelector("#unity-canvas")?.getAttribute("aria-busy") === "false");
      await frame.locator("#unity-canvas").focus();
      await page.keyboard.down("w");
      await page.waitForTimeout(3500);
      await page.keyboard.up("w");
    } else if (name === "clcandybox1") {
      await wait(() => /You have [2-9] candies/.test(document.body?.innerText || ""));
      await frame.locator(".candyBoxEatCandiesButton").click();
      await wait(() => /You have 0 candies/.test(document.body?.innerText || ""));
    } else if (name === "cl12minibattles") {
      await wait(() => typeof window.gmCallback?.game_callback === "function" &&
        typeof window.gmonetize_resume === "function" && document.querySelector("#canvas")?.clientWidth > 300);
    } else if (construct.includes(name)) {
      // An allocated but hidden 300 x 150 canvas is a common failure here.
      await wait(() => {
        const files = performance.getEntriesByType("resource").map(r => r.name.split("/").pop());
        return files.includes("dispatchworker.js") && files.includes("jobworker.js") &&
          [...document.querySelectorAll("canvas")].some(c => c.width > 300 &&
            c.clientWidth > 210 && c.clientHeight > 110 && getComputedStyle(c).visibility === "visible");
      });
      if (name === "clbasketrandom" || name === "clboxingrandom") {
        // The broken exports drew Play exactly once. Verify that game time
        // advances and that the first user action actually leaves the intro.
        await wait(() => window.c3_runtimeInterface?._localRuntime?.GetTickCount() > 12);
        const canvas = frame.locator("canvas").first();
        if (phone) await canvas.tap();
        else await canvas.click();
        await wait(() => window.c3_runtimeInterface._localRuntime.GetCurrentLayout()?.GetName() === "game");
      } else if (name === "clminecraftcasesim") {
        await wait(() => window.c3_runtimeInterface?._localRuntime?.GetTickCount() > 60);
        await page.waitForTimeout(1600);
        const box = await frame.locator("canvas").first().boundingBox();
        // Claim the daily bonus in a fresh offline game.
        await page.mouse.click(box.x + box.width/2, box.y + box.height * .868);
        await wait(() => JSON.parse(localStorage.getItem("SAVE_KEY"))?.DailyBonusDaysInRow === 1);
        assert.equal(await frame.evaluate(() => performance.getEntriesByType("resource")
          .some(r => r.name.includes("eponesh.com/gs/api"))), false);
      } else {
        await page.waitForTimeout(1100);
      }
      assert.ok(await frame.evaluate(() => !performance.getEntriesByType("resource").some(r =>
        r.name.startsWith("file:") || r.name.includes("/scripts/https"))));
    } else {
      await wait(() => window.unityInstance?.Module && !document.querySelector("#loading-overlay")
        && window.Howl && window.sound?.state() === "loaded");
      await page.waitForTimeout(1600);
      assert.ok(await frame.evaluate(() => performance.getEntriesByType("resource").some(
        r => r.name.endsWith("/StreamingAssets/SongInMenu.mp3") && r.name.startsWith("https://cdn.jsdelivr.net/"))));
    }
    assert.equal(await frame.evaluate(() => self.origin), "null");
    assert.ok(await page.locator("#player-recovery").isHidden());
    assert.deepEqual(errors, []);
    if (process.env.TURBO_ARTIFACT_DIR) {
      const dir = process.env.TURBO_ARTIFACT_DIR;
      require("node:fs").mkdirSync(dir, {recursive:true});
      await page.screenshot({path:require("node:path").join(dir, name + ".jpg"), scale:"css"});
    }
    console.log(name, phone ? "touch" : "desktop", "passed");
  } catch (e) {
    console.error(name, errors.slice(0, 2), e.message.slice(0, 300));
    process.exitCode = 1;
  } finally {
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
    const games = process.argv.length > 2 ? process.argv.slice(2) :
      ["clBrawlstars", "clbrawlstarsremake", "clcandybox1", "cl12minibattles", ...construct.slice(0, process.env.TURBO_CHECK_ALL ? construct.length : 4)];
    for (const name of games) await check(browser, name, ["clNutsandBoltsScrewingPuzzle", "clbrawlstarsremake", "clwheeliebike", "clboxingrandom"].includes(name));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
