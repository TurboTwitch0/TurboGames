// Open the existing launchers through the real library player. No substituted
// network responses, save injection or alternate player origin.
const assert = require("node:assert/strict");
const { chromium, devices } = require("playwright");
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
    hasTouch: phone, isMobile: phone, reducedMotion: "reduce",
    ...(phone && process.env.TURBO_PHONE === "1" ? { userAgent: devices["Pixel 7"].userAgent } : {})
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
    let frame = await el.contentFrame();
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
    } else if (name === "clstickjetchallenge") {
      await wait(() => typeof window.miniplaySend2API === "function" &&
        document.querySelector("canvas")?.clientHeight > 200);
      await page.waitForTimeout(5300);
      const box = await el.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height * .94);
      await page.waitForTimeout(2500);
    } else if (name === "clspacebarclicker") {
      await wait(() => document.querySelectorAll("#items .item").length === 10);
      await frame.locator("#sb").click();
      for (let i = 0; i < 33; i++) await page.keyboard.press("Space");
      await wait(() => Number(document.getElementById("counter").innerText) >= 30);
      await frame.locator("#items .item").first().click();
      const upgraded = () => JSON.parse(localStorage.getItem("spacebar_clicker_game"))?.items[0].lvl === 1 &&
        document.getElementById("per_second")?.textContent.includes("0.2");
      await wait(upgraded);
      await page.locator("#reload-game").click();
      await el.waitForElementState("hidden");
      frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
      await wait(upgraded);
    } else if (name === "clplinko") {
      await wait(() => document.querySelector("canvas")?.width > 300);
      const balance = () => document.body.innerText.match(/\$\s*([0-9.]+)/)?.[1];
      assert.equal(await frame.evaluate(balance), "200.00");
      await frame.getByRole("button", { name: "Drop Ball", exact: true }).click();
      await wait(() => /\$\s*199\.00/.test(document.body.innerText));
      await wait(() => !/\$\s*199\.00/.test(document.body.innerText));
      assert.ok(Number(await frame.evaluate(balance)) > 199, "Ball did not settle");
    } else if (name === "clomeganuggetclicker") {
      const ready = () => window.gameInstance?.Module &&
        document.querySelector("#unity-canvas")?.getAttribute("aria-busy") === "false";
      await wait(ready);
      const canvas = frame.locator("#unity-canvas");
      await page.waitForTimeout(2700);
      const box = await canvas.boundingBox();
      async function tap(x, y) {
        const pos = [box.x + box.width * x, box.y + box.height * y];
        if (phone) await page.touchscreen.tap(...pos);
        else await page.mouse.click(...pos, { delay: 45 });
      }
      for (let i = 0; i < 25; i++) {
        await tap(.34, .60);
        await page.waitForTimeout(125);
      }
      await wait(() => JSON.parse(localStorage.getItem("savesData"))?.Money >= 20);
      await tap(.895, .26);
      const saved = () => JSON.parse(localStorage.getItem("savesData"))?.StrengthAutoclick === 1;
      await wait(saved);
      await page.locator("#reload-game").click();
      await el.waitForElementState("hidden");
      frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
      await wait(ready);
      await wait(saved);
      const money = await frame.evaluate(() => JSON.parse(localStorage.getItem("savesData")).Money);
      await frame.waitForFunction(last => JSON.parse(localStorage.getItem("savesData")).Money > last, money);
    } else if (name === "clmotox3mm") {
      const state = value => frame.waitForFunction(expected =>
        window.Phaser?.GAMES?.[0]?.state.current === expected, value, { timeout: 44000 });
      await state("menu");
      const canvas = frame.locator("#content canvas").first();
      await canvas.waitFor();
      const box = await el.boundingBox();
      const press = async (x, y) => {
        const pos = [box.x + x * box.width, box.y + y * box.height];
        if (phone) await page.touchscreen.tap(...pos);
        else await page.mouse.click(...pos);
      };
      await page.waitForTimeout(1800);
      await press(phone ? .89 : .75, .405);
      await state("choose_zone");
      await page.waitForTimeout(1700);
      await press(phone ? .27 : .08, .78);
      await state("gameplay");
      await page.waitForTimeout(1800);
      const start = await frame.evaluate(() => Phaser.GAMES[0].world.children[1].x);
      if (phone) {
        const client = await page.context().newCDPSession(page);
        const point = { x: box.x + box.width * .94, y: box.y + box.height * .87 };
        await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
        await page.waitForTimeout(3300);
        await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        await page.keyboard.down("ArrowUp");
        await page.waitForTimeout(3200);
        await page.keyboard.up("ArrowUp");
      }
      await frame.waitForFunction(x => Math.abs(Phaser.GAMES[0].world.children[1].x - x) > 100, start);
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
    if (process.env.TURBO_ARTIFACT_DIR) {
      const dir = process.env.TURBO_ARTIFACT_DIR;
      require("node:fs").mkdirSync(dir, {recursive:true});
      await page.screenshot({path:require("node:path").join(dir, name + "-failure.jpg")}).catch(() => {});
    }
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
    for (const name of games) await check(browser, name, process.env.TURBO_PHONE === "1" || ["clNutsandBoltsScrewingPuzzle", "clbrawlstarsremake", "clwheeliebike", "clboxingrandom"].includes(name));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
