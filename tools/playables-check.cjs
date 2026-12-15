// Verify real inputs, scene transitions and save restoration in the site player.
// All game state is read-only here. No content or network requests are replaced.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

async function play(browser, name, check) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 814 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", async d => { errors.push(d.message()); await d.dismiss(); });
  const id = "library-source/html5-games/" + name + ".html";
  const url = new URL(site);
  url.searchParams.set("play", id);
  const getFrame = async () => {
    const player = await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]");
    const frame = await player.contentFrame();
    await frame.waitForFunction(() => document.documentElement.dataset.playableState === "ready", null, { timeout: 52000 });
    assert.equal(await frame.evaluate(() => self.origin), "null");
    assert.equal(await frame.evaluate(() => window.ytgame.IN_PLAYABLES_ENV), false);
    assert.equal(await page.locator("#game-frame").getAttribute("referrerpolicy"), "no-referrer");
    await page.waitForFunction(() => document.querySelector("#player-loading").hidden);
    return frame;
  };
  try {
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const f = await getFrame();
    const box = await page.locator("#game-frame").boundingBox();
    const point = (x, y) => [box.x + x * box.width, box.y + y * box.height];
    const click = (x, y) => page.mouse.click(...point(x, y), { delay: 95 });
    async function drag(x, y, targetX, targetY) {
      await page.mouse.move(...point(x, y), { steps: 8 });
      await page.mouse.down();
      await page.mouse.move(...point(targetX, targetY), { steps: 12 });
      await page.mouse.up();
    }
    // Give the introductory transition time to reveal the controls.
    await page.waitForTimeout(1150);
    await check({ f, page, click, drag, getFrame, id });
    assert.deepEqual(errors, []);
    assert.equal(new URL(page.url()).searchParams.get("play"), id);
    console.log("PASS", site.host, name);
  } catch (e) {
    console.error(name, errors);
    throw e;
  } finally {
    await page.close();
  }
}

const cases = {
  async clparkingrush({ page, click, drag, getFrame, id }) {
    await click(.38, .11);
    await page.waitForTimeout(1150);
    await drag(.166, .27, .825, .27);
    await drag(.166, .706, .825, .706);
    await page.waitForFunction(id => {
      const save = JSON.parse(localStorage.getItem("turbogames:save:" + id) || "{}");
      const game = JSON.parse(save["turbogames:playable"] || "{}");
      return JSON.parse(game.savegame || "{}").level === 2;
    }, id);
    await page.reload({ waitUntil: "domcontentloaded" });
    const reopened = await getFrame();
    const restored = await reopened.evaluate(async () => JSON.parse(JSON.parse(await ytgame.game.loadData()).savegame));
    assert.equal(restored.level, 2);
  },
  async cl8ballclassic({ f, page, click, drag }) {
    await f.waitForFunction(() => window.game?.state.current === "mainMenu");
    await click(.5, .86);
    await page.waitForTimeout(950);
    await click(.5, .749);
    await f.waitForFunction(() => game.state.current === "play" && game.state.getCurrentState().gameInfo?.ballArray?.length >= 16);
    await page.waitForTimeout(2200);
    await drag(.672, .43, .322, .43);
    await f.waitForFunction(() => game.state.getCurrentState().gameInfo.shotNum > 0, null, { timeout: 12000 });
    assert.equal(await f.evaluate(() => game.load.crossOrigin), "anonymous");
  },
  async clcrossyroad({ f, page }) {
    const scripts = await f.evaluate(() => performance.getEntriesByType("resource").map(e => new URL(e.name).pathname));
    for (const file of ["game.min.js", "three.min.js"]) {
      assert.equal(scripts.filter(url => url.endsWith("/scripts/" + file)).length, 1, file);
    }
    for (let n = 0; n < 4; n++) {
      await page.keyboard.press("ArrowUp");
      await page.waitForTimeout(370);
    }
    await f.waitForFunction(() => (localStorage.getItem("turbogames:playable") || "").length > 2);
  },
  async clbasketballfrvr({ f, drag }) {
    await drag(.5, .85, .5, .22);
    await f.waitForFunction(() => Number(localStorage.getItem("basketballhighscore.v1")) > 0);
    await f.waitForFunction(() => JSON.parse(localStorage.getItem("turbogames:playable") || "{}").highscore > 0);
  }
};

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(cases);
    for (const name of names) await play(browser, name, cases[name]);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
