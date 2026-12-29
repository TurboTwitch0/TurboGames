// Exercise focus changes across the real game iframe and the player toolbar.
const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const { chromium } = require("playwright");
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

async function checkInterruptedLaunch(browser) {
  // Hold one shared dependency until the player changes games. The second
  // game must be able to fetch its own copy without waiting for the first.
  // A fresh profile has no controlling worker. Playwright's global worker
  // blocker reads navigator.serviceWorker in every frame, which throws inside
  // our sandbox before the game can install its compatibility script.
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let release, intercepted = false;
  const blocked = new Promise(resolve => { release = resolve; });
  try {
    const dependency = "**/vendor/games/source-recovery.js";
    await page.route(dependency, async route => {
      intercepted = true;
      await blocked;
      await route.continue().catch(() => {});
    }, { times: 1 });
    await page.goto(site, { waitUntil: "domcontentloaded" });
    const open = slug => page.evaluate(id => {
      TurboApp.openItem(TurboApp.findItem(id));
    }, `library-source/html5-games/tgo-${slug}.html`);
    const loading = page.waitForRequest(dependency);
    await open("dark-maze");
    await loading;
    await open("darts-3000");
    const frame = page.frameLocator("#game-frame");
    const start = frame.locator(".tgo-mode-btn").first();
    await start.press("Enter", { timeout: 15000 });
    const canvas = frame.locator("#tgo-canvas");
    await canvas.waitFor();
    assert.equal(intercepted, true, "The first game's shared dependency was held");
    assert.equal(await canvas.evaluate(() => window.ORIGINAL_GAME), "darts-3000");
    assert.equal(await page.locator("#game-frame").count(), 1);
    assert.deepEqual(errors, []);
    console.log("PASS", site, "switched games during an interrupted support download");
  } finally {
    release();
    await context.close();
  }
}

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 834 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("crash", () => errors.push("Browser crashed"));
  const url = new URL("?play=library-source/html5-games/tgo-zombie-survival.html", site);
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  const frame = page.frameLocator("#game-frame");
  const canvas = frame.locator("#tgo-canvas");
  const overlay = frame.locator("#tgo-overlay");
  await overlay.waitFor();
  await page.locator("#player-loading").waitFor({ state: "hidden" });
  const read = () => canvas.evaluate(() => ({
    mode: TGO.S.mode, paused: TGO.S.paused, right: TGO.key("ArrowRight"), up: TGO.key("ArrowUp")
  }));
  await overlay.getByRole("button", { name: "Endless" }).press("Space");
  await overlay.waitFor({ state: "hidden" });
  assert.equal((await read()).mode, "endless");
  await page.keyboard.down("ArrowRight");
  assert.equal((await read()).right, true);
  await page.locator("#close-dialog").focus();
  await page.keyboard.up("ArrowRight");
  assert.equal((await read()).right, false, "Key stayed down after focus left the frame");
  await canvas.click();
  await page.keyboard.down("ArrowUp");
  assert.equal((await read()).up, true, "Canvas did not regain keyboard focus");
  await page.keyboard.press("p");
  await overlay.waitFor();
  assert.deepEqual(await read(), { mode: "endless", paused: true, right: false, up: false });
  await page.keyboard.up("ArrowUp");
  await overlay.getByRole("button", { name: "Resume" }).press("Space");
  await overlay.waitFor({ state: "hidden" });
  assert.equal((await read()).paused, false);
  await frame.locator("#tgo-mode").click();
  await overlay.getByRole("button", { name: "Blitz" }).press("Enter");
  await overlay.waitFor({ state: "hidden" });
  assert.equal((await read()).mode, "blitz");
  await page.locator("#close-dialog").click();
  await page.locator("#game-frame").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log("PASS", url.origin, "Endless, blur, refocus, pause, resume and Blitz");
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--mute-audio"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    await checkInterruptedLaunch(browser);
    await check(browser);
  }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
