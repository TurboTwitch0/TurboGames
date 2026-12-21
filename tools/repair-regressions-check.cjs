// Regression browser checks for the final repair pass. Real player, real files.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";

async function open(browser, slug) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 810 }, reducedMotion: "reduce" });
  const errors = [];
  const failed = [];
  page.on("pageerror", e => errors.push(e.message.slice(0, 200)));
  page.on("requestfailed", r => failed.push(r.url().slice(0, 180) + " :: " + (r.failure()?.errorText || "")));
  const url = new URL(site);
  url.searchParams.set("play", `library-source/html5-games/${slug}.html`);
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await page.locator("#game-dialog[open]").waitFor({ timeout: 15000 });
  await page.locator("#player-loading").waitFor({ state: "hidden", timeout: 45000 }).catch(() => {});
  const frame = await (await page.locator("#game-frame").elementHandle()).contentFrame();
  return { page, frame, errors, failed };
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || process.env.TURBO_CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"]
  });
  try {
    // Dead Plate: the removed Ruby-in-JS plugin must not cause a startup error.
    {
      const { page, frame, errors } = await open(browser, "cldeadplate");
      await page.waitForTimeout(4000);
      assert.equal(await frame.title(), "DEAD PLATE");
      const box = await page.locator("#game-frame").boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      let scene = "";
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Enter");
        await page.waitForTimeout(800);
        scene = await frame.evaluate(() => typeof SceneManager !== "undefined" && SceneManager._scene ? SceneManager._scene.constructor.name : "");
        if (scene === "Scene_Map") break;
      }
      assert.equal(scene, "Scene_Map", "Dead Plate must reach the game map");
      assert.deepEqual(errors, [], "Dead Plate must not report script errors");
      const status = await page.locator("#player-status").innerText().catch(() => "");
      assert.ok(!/loading error/i.test(status), "Dead Plate must not show a false loading-error banner");
      await page.close();
      console.log("PASS Dead Plate loads without the invalid plugin error and reaches Scene_Map");
    }

    // Eaglercraft 26.2: inline EPK XHR bridge and native IndexedDB must reach the game.
    {
      const { page, frame, errors, failed } = await open(browser, "cleaglercraft262");
      const started = Date.now();
      let state;
      while (Date.now() - started < 55000) {
        await page.waitForTimeout(2000);
        state = await frame.evaluate(() => ({
          title: document.title,
          log: (window.__log || []).some(line => String(line).includes("Loaded 24292 resources from EPKs")),
          stage: window.__eaglerCrashJournal?.snapshot?.().state || "",
          text: document.body?.innerText || "",
          ready: document.querySelector("#loading_screen")?.classList.contains("is-ready") || false
        })).catch(() => null);
        if (state?.log && (state.ready || state.stage === "running" || /Edit Profile|Singleplayer|Multiplayer/i.test(state.text))) break;
      }
      assert.ok(state, "Eaglercraft 26.2 frame must stay readable");
      assert.match(state.title, /Eaglercraft 26\.2/);
      assert.ok(state.log, "Eaglercraft 26.2 must load its embedded EPK assets");
      assert.ok(state.ready || state.stage === "running" || /Edit Profile|Singleplayer|Multiplayer/i.test(state.text), "Eaglercraft 26.2 must leave its loading screen");
      assert.deepEqual(failed.filter(x => /assets\.epk|sounds\.epk/.test(x)), [], "Embedded EPK requests must not fail");
      assert.deepEqual(errors, [], "Eaglercraft 26.2 must not throw page errors");
      assert.equal(await page.locator("#player-recovery").isVisible(), false);
      await page.close();
      console.log("PASS Eaglercraft 26.2 loads embedded EPK assets and reaches its game screen");
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
