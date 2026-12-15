// Use the site's real iframe, keyboard, pointer and audio graph. No mock assets.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const output = process.env.TURBO_ARTIFACT_DIR;

function observeAudio() {
  const start = AudioBufferSourceNode.prototype.start;
  window.startedClips = [];
  AudioBufferSourceNode.prototype.start = function (...args) {
    const result = start.apply(this, args);
    if (this.buffer && window.startedClips.length < 2048) {
      startedClips.push([Math.round(this.buffer.duration * 1000), this.context.state, this.loop]);
    }
    return result;
  };
  window.loadedModules = [];
  if (self.Worklet) {
    const load = Worklet.prototype.addModule;
    Worklet.prototype.addModule = async function (...args) {
      const result = await load.apply(this, args);
      loadedModules.push(String(args[0]));
      return result;
    };
  }
}

const cases = {
  async clgrindcraft({ f, click, wait }) {
    await f.locator("#openfl-content canvas").first().waitFor();
    await wait(3800);
    await click(.451, .586);
    await wait(2100);
    await click(.297, .12);
    await wait(1750);
    await click(.297, .12);
    await f.waitForFunction(() => startedClips.some(([ms, state]) => ms === 107 && state === "running"));
    await f.waitForFunction(() => startedClips.some(([ms]) => ms === 477));
  },
  async clbaconmaydie({ f, click, key, wait }) {
    await f.locator("#canvas").waitFor();
    // The intro can take longer than the asset downloads on software WebGL.
    await f.waitForFunction(() => startedClips.some(([ms, state, loop]) => ms === 15360 && state === "running" && loop));
    await wait(3200);
    const countTaps = () => f.evaluate(() => startedClips.filter(([ms]) => ms === 67).length);
    const initial = await countTaps();
    for (let i = 0; i < 4 && await countTaps() === initial; i++) {
      await click(.444, .855);
      await wait(1100);
    }
    assert.ok(await countTaps() > initial, "Start game accepted the pointer");
    await wait(3200);
    await click(.50, .52);
    await wait(5100);
    await key("ArrowRight");
    await key("ArrowLeft");
    await f.waitForFunction(() => startedClips.some(([ms, state]) => ms === 170 && state === "running"));
  },
  async clcookieclicker({ f, page, wait }) {
    const historyLength = await page.evaluate(() => history.length);
    async function replacement(previous) {
      await page.waitForFunction(old => !old.isConnected, previous);
      const current = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
      await current.waitForFunction(() => window.Game?.ready && !Game.promptOn);
      assert.equal(await current.evaluate(() => localStorage.getItem("CookieClickerLang")), "EN");
      assert.equal(await page.evaluate(() => history.length), historyLength);
      return current;
    }
    const initial = await f.frameElement();
    await f.locator("#langSelect-EN").click();
    const playing = await replacement(initial);
    await playing.locator("#bigCookie").click();
    await wait(150);
    await playing.locator("#bigCookie").click();
    await playing.waitForFunction(() => Game.cookies >= 2);
    const oldSave = await playing.evaluate(() => localStorage.getItem(Game.SaveTo));
    await playing.locator("#prefsButton").click();
    await playing.locator("#menu").getByText("Save", { exact: true }).click();
    await playing.waitForFunction(previous => localStorage.getItem(Game.SaveTo) !== previous, oldSave);
    const beforeRestart = await playing.frameElement();
    await page.locator("#reload-game").click();
    const restored = await replacement(beforeRestart);
    assert.equal(await restored.evaluate(() => Game.cookies), 2);
  },
  async clcrazycattle3d({ f, click, hold, wait }) {
    await f.waitForFunction(() => loadedModules.some(u => u.endsWith("index.audio.worklet.js"))
      && loadedModules.some(u => u.endsWith("index.audio.position.worklet.js")));
    await wait(4500);
    await click(.42, .611);
    await wait(1500);
    await click(.117, .414);
    await wait(4100);
    await hold("w", 1000);
  },
  async cltagcm({ f, click, key, hold, wait }) {
    await f.waitForFunction(() => typeof self.coolmathCallLevelStart === "function");
    await wait(5100);
    await click(.5, .65);
    await wait(4100);
    await click(.5, .66);
    await wait(2200);
    await key("ArrowRight");
    await wait(740);
    await key("w");
    await key("ArrowUp");
    await wait(850);
    for (const duration of [2700, 1600, 3900]) {
      await key("Space");
      await wait(duration);
    }
    await Promise.all([hold("d", 900), hold("ArrowLeft", 750)]);
    await key("w");
    await key("ArrowUp");
  },
  async "clescaperoad-2"({ f, key, hold, wait }) {
    await f.waitForFunction(() => window.unityInstance?.Module);
    await wait(4000);
    await key("Space");
    await wait(1400);
    await hold("ArrowRight", 790);
    await wait(2600);
    await f.waitForFunction(() => window.unityInstance?.Module && !window.unityInstance.Module.ABORT);
  },
  async clfnfseekscooldeltarune({ f, key }) {
    await f.waitForFunction(() => document.querySelector("#openfl-content canvas")?.width >= 1280);
    assert.ok((await f.evaluate(() => document.baseURI)).includes("Seek's%20Cool%20Deltarune"));
    await key("Enter");
  }
};

async function check(browser, name) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 814 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(42000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message.slice(0, 130)));
  page.on("dialog", async d => { errors.push(d.message().slice(0, 130)); await d.dismiss(); });
  page.on("request", r => {
    const asset = new URL(r.url()).pathname;
    if ((name === "clgrindcraft" && /\/sounds\/.*\.mp3$/i.test(asset))
      || (name === "clbaconmaydie" && /\/html5game\/snd_.*\.(?:mp3|ogg)$/i.test(asset))
      || (name === "clcookieclicker" && asset.includes("/cf-fonts/"))) {
      errors.push("Unexpected external request " + r.url().slice(-62));
    }
  });
  try {
    if (["clbaconmaydie", "clgrindcraft", "clcrazycattle3d"].includes(name)) {
      await page.addInitScript(observeAudio);
    }
    const url = new URL(site);
    url.searchParams.set("play", "library-source/html5-games/" + name + ".html");
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const player = await page.waitForSelector("#game-dialog[open] #game-frame");
    await page.waitForFunction(() => document.querySelector("#player-loading").hidden);
    const f = await player.contentFrame();
    await f.waitForFunction(() => self.location.href !== "about:blank" && document.readyState === "complete");
    assert.equal(await f.evaluate(() => self.origin), "null");
    const click = async (x, y) => {
      const b = await player.boundingBox();
      const px = b.x + x * b.width, py = b.y + y * b.height;
      await page.mouse.move(px, py);
      await page.waitForTimeout(125);
      await page.mouse.click(px, py, { delay: 160 });
    };
    const wait = ms => page.waitForTimeout(ms);
    const key = code => page.keyboard.press(code, { delay: 90 });
    const hold = async (code, ms) => {
      await page.keyboard.down(code);
      await wait(ms);
      await page.keyboard.up(code);
    };
    await cases[name]({ f, page, click, key, hold, wait });
    await wait(500);
    assert.doesNotMatch(await page.locator("#player-status").innerText(), /loading error/i);
    assert.deepEqual(errors, []);
    console.log("PASS", name, site.host);
  } catch (e) {
    console.error("FAIL", name, e.message.slice(0, 210), errors.slice(0, 2));
    process.exitCode = 1;
  } finally {
    if (output) {
      fs.mkdirSync(output, { recursive: true });
      await page.screenshot({ path: path.join(output, site.hostname + "-" + name + ".jpg") });
    }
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
    for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(cases)) {
      await check(browser, name);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
