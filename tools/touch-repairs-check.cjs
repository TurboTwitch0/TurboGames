/* Real taps and drags through the TurboGames player. This uses an emulated
   phone and a disposable profile. Only read game state in assertions. */
const assert = require("node:assert/strict");
const { mkdirSync } = require("node:fs");
const { join } = require("node:path");
const { chromium, devices } = require("playwright");
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const out = process.env.TURBO_ARTIFACT_DIR;
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const phone = { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 };
const games = { clblockblast: blockBlast, clcreaturecardidle: creatureCards, clsupersantakicker: santa, clwebecomewhatwebehold: behold };
const focus = process.env.TURBO_GAME;
if (focus && !Object.hasOwn(games, focus)) throw new Error("Unknown test game " + focus);
if (out) mkdirSync(out, { recursive: true });

async function run(browser, key, test) {
  const page = await browser.newPage(phone);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = new URL(site);
  const id = "library-source/html5-games/" + key + ".html";
  url.searchParams.set("play", id);
  page.setDefaultTimeout(60000);
  const shot = async name => {
    if (out) await page.screenshot({ path: join(out, key + "-" + name + ".jpg"), quality: 86 });
  };
  async function open() {
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const frame = await (await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]")).contentFrame();
    await frame.waitForLoadState("domcontentloaded");
    await page.waitForFunction(() => document.querySelector("#player-loading")?.hidden ||
      !document.querySelector("#player-loading")?.getClientRects().length);
    assert.equal(await frame.evaluate(() => self.origin), "null");
    assert.equal(await page.evaluate(() => document.body.classList.contains("tg-touch-active")), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    return frame;
  }
  const drag = async (x, y, endX, endY, count = 14) => {
    const session = await page.context().newCDPSession(page);
    try {
      for (let i = 0; i <= count; i++) {
        const point = { x: x + (endX - x) * i / count, y: y + (endY - y) * i / count };
        await session.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: [point] });
        await page.waitForTimeout(34);
      }
      await page.waitForTimeout(170);
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } finally { await session.detach(); }
  };
  try {
    await test({ page, open, id, shot, drag });
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot("error").catch(() => {});
    console.error(key, errors);
    throw error;
  } finally { await page.close(); }
}

async function blockBlast({ page, open, id, shot, drag }) {
  async function ready() {
    const frame = await open();
    await frame.waitForFunction(() => document.querySelector("#unity-progress-bar-full")?.style.width === "100%" &&
      document.querySelector("#unity-loading-bar")?.style.display === "none");
    // Unity hides its loader before the tray finishes sliding into position.
    // Keep the minimum animation time and allow slow renderers enough frames.
    const clock = await frame.evaluateHandle(() => ({ start: performance.now(), frames: 0 }));
    try {
      await frame.waitForFunction(t => ++t.frames >= 45 && performance.now() - t.start >= 2800,
        clock, { polling: "raf", timeout: 45000 });
    } finally {
      await clock.dispose();
    }
    return frame;
  }
  // UnityPrf scalar integer fields use a 0xfe marker and a little-endian value.
  function score(expected) {
    const prefs = JSON.parse(localStorage.getItem("__turbo_userfs_v1") || "{}").PlayerPrefs;
    if (!prefs) return false;
    const bytes = atob(prefs.bytes);
    return bytes.startsWith("UnityPrf") && ["CurrentScore", "HighScore"].every(name => {
      const field = name + "\xfe";
      const offset = bytes.indexOf(field);
      if (offset < 0) return false;
      const data = Uint8Array.from(bytes.slice(offset + field.length, offset + field.length + 4), c => c.charCodeAt(0));
      return new DataView(data.buffer).getInt32(0, true) === expected;
    });
  }
  let frame = await ready();
  await drag(194, 715, 218, 692, 12);
  for (const value of [63, 156]) {
    await frame.waitForFunction(score, value, { timeout: 18000 });
    await shot("score-" + value);
    const saved = await frame.evaluate(() => localStorage.getItem("__turbo_userfs_v1"));
    await page.waitForFunction(({ id, saved }) => window.TurboGameSaves.read(id).__turbo_userfs_v1 === saved, { id, saved });
    frame = await ready();
    assert.ok(await frame.evaluate(score, value), "score after reloading " + value);
    await shot("resume-" + value);
    if (value === 63) await drag(195, 715, 212, 688, 16);
  }
  console.log("Block Blast advanced to 63 and 156 with two drags and restored both scores after reload");
}

async function creatureCards({ page, open, id, shot }) {
  let frame = await open();
  const placed = () => frame.locator(".cards-in-play-container .card");
  const hand = () => frame.locator(".card-collection-container .card");
  await hand().first().tap();
  await page.touchscreen.tap(195, 352);
  await placed().first().waitFor();
  await frame.locator("#shopTab").tap();
  const packs = frame.locator(".booster-pack-purchaser");
  await packs.first().waitFor();
  assert.equal(await packs.count(), 6);
  await shot("shop");
  await frame.waitForFunction(() => window.AppComponent?.instance?.gameState.resources.arena1.gold >= 10);
  await packs.first().tap();
  const ok = frame.locator(".booster-pack-cards-received button");
  await ok.waitFor({ timeout: 12000 });
  await shot("bought");
  await ok.tap();
  await frame.locator("#arenaTab").tap();
  await hand().first().waitFor();
  await page.waitForTimeout(300);
  const current = await frame.evaluate(() => localStorage.getItem("gameData"));
  await page.waitForFunction(({ id, current }) => window.TurboGameSaves.read(id).gameData === current, { id, current });
  frame = await open();
  await placed().first().waitFor();
  await hand().first().waitFor();
  const close = frame.locator(".offline-progress .close-div button");
  if (await close.isVisible()) await close.tap();
  await shot("reopened");
  assert.equal(await placed().count(), 1);
  assert.equal(await hand().count(), 1);
  console.log("Creature Card Idle placed a card, bought one and recovered the board and hand on reload");
}

async function santa({ page, open, id, shot }) {
  const frame = await open();
  async function tap(x, y) {
    const box = await page.locator("#game-frame").boundingBox();
    await page.touchscreen.tap(box.x + x * box.width, box.y + y * box.height);
  }
  await frame.waitForFunction(() => window.game?.state?.current === "Loader" && game.btnPlay?.inputEnabled,
    null, { timeout: 90000 });
  await page.waitForTimeout(480);
  await tap(.5, .5);
  await frame.waitForFunction(() => game.state.current === "Title");
  await page.waitForTimeout(2000);
  await tap(.39, .555);
  // The level-select handler is registered only at the end of a
  // frame-counted pan, which can take several seconds on a slow phone.
  await frame.waitForFunction(() => game.state.current === "LevelSelect" &&
    !window.screenShot && game.camera.x === 0 && game.input.onDown.has(lsClick));
  await shot("levels");
  await tap(.112, .39);
  await frame.waitForFunction(() => game.state.current === "Level" &&
    !window.screenShot && !game.physics.p2.paused && window.launcher?.ct === 1);
  await shot("first");
  const started = Date.now();
  await tap(.477, .481);
  // The chimney animation finishes before the game writes the next level.
  // On software graphics this took over 21 seconds after a successful kick.
  await frame.waitForFunction(() => Number(localStorage.getItem("ldatSSK")) >= 2, null, { timeout: 60000 });
  console.log("Super Santa Kicker saved the unlock after", Date.now() - started, "ms");
  await page.waitForFunction(id => Number(TurboGameSaves.read(id).ldatSSK) >= 2, id);
  await shot("unlocked");
  const next = await open();
  await next.waitForFunction(() => Number(window.game?.ldat) >= 2);
  assert.ok(await next.evaluate(() => Number(localStorage.getItem("ldatSSK")) >= 2));
  console.log("Super Santa Kicker unlocked level 2 on a short tap and kept it on reload");
}

async function behold({ page, open, shot, drag }) {
  const frame = await open();
  const canvas = frame.locator("#stage canvas");
  await canvas.waitFor();
  await frame.waitForFunction(() => window.Game?.stage?.children?.some(c => typeof c.mousedown === "function"));
  await page.touchscreen.tap(113, 484);
  await frame.waitForFunction(() => window.Game?.scene?.camera, null, { timeout: 75000 });
  await shot("portrait");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(800);
  const box = await canvas.boundingBox();
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 845 && box.y + box.height <= 391);
  await drag(325, 193, 467, 225);
  const [x, y, frozen] = await frame.evaluate(() => {
    const camera = Game.scene.camera;
    return [camera.x, camera.y, camera.frozen];
  });
  assert.ok(frozen && Math.abs(x - (467 - box.x) / box.width * 960) < 4 && Math.abs(y - (225 - box.y) / box.height * 540) < 4);
  await shot("picture");
  console.log("We Become What We Behold accepted a tap, rotation, aiming drag and photo at the release coordinates");
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || process.env.TURBO_CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    for (const [key, test] of Object.entries(games)) if (!focus || key === focus) await run(browser, key, test);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
