// Test the real, isolated Godot frame, including its engine and game data.
// TURBO_CHECK_ALL=1 includes large downloads. Pass specific slugs to narrow it.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const output = process.env.TURBO_ARTIFACT_DIR;
const games = {
  clcrazycattle3d: 6, clcrazychicken3D: 5, clslotornot: 3, clsiloshowdow: 4, cltelephonetrouble: 3,
  clswitchblade: 3, cltowerwizard: 6, clgrn: 11, classesmentexaminationque: 9,
  clhellron: 2, clportal2d: 2, clkillover: 2, cllittlerunmo: 7, clletitconsume: 4,
  clfused240: 15, clknockknock: 22, clfnfgodot: 23,
  "!": 9, cl20smallmazes: 3, clbergentruck201x: 7, clcaptchaware: 5,
  clcavecrawler: 3, clcoalllcdemo: 9, "clcrankit!": 9, cldbsniper: 3,
  cldungeonsanddegenerategamblerdebug: 7, clegg: 12, clhitstunfly: 9, clpereelous: 11,
  clsm63redux: 3, cluncannycatgolf: 8, clwermhole: 4
};

async function check(browser, name) {
  assert.ok(Object.hasOwn(games, name), "Unknown game " + name);
  const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
  page.setDefaultTimeout(90000);
  const errors = [];
  const downloads = new Set();
  const interrupted = process.env.TURBO_INTERRUPT === "1";
  const attempts = new Map();
  if (interrupted) {
    await page.route(/\.(pck|wasm)(\.br)?(\.part\d+)?$/, route => {
      const url = route.request().url();
      const first = attempts.size === 0;
      attempts.set(url, (attempts.get(url) || 0) + 1);
      return first ? route.abort("connectionreset") : route.continue();
    });
  }
  // The Godot 3 templates run a separate frame loop for the loading
  // spinner. It should stop as soon as the game replaces that screen.
  if (name === "cl20smallmazes") {
    await page.addInitScript(() => {
      const request = requestAnimationFrame;
      window.spinnerFrames = 0;
      window.requestAnimationFrame = function (callback) {
        if (callback.name === "animate" && String(callback).includes("animationCallbacks")) spinnerFrames++;
        return request.call(window, callback);
      };
    });
  }
  const start = Date.now();
  await page.addInitScript(() => {
    if (!self.Worklet) return;
    const original = Worklet.prototype.addModule;
    window.loadedWorklets = [];
    Worklet.prototype.addModule = async function (name, ...options) {
      const result = await original.call(this, name, ...options);
      loadedWorklets.push(String(name));
      return result;
    };
  });
  page.on("pageerror", error => errors.push(error.message.slice(0, 150)));
  page.on("dialog", async dialog => { errors.push(dialog.message().slice(0, 140)); await dialog.dismiss(); });
  page.on("response", response => {
    const url = new URL(response.url());
    if (/\.(pck|wasm)(\.br)?(\.part\d+)?$/.test(url.pathname) && response.ok()) {
      downloads.add(url.href);
    }
  });

  try {
    const url = new URL(site);
    url.searchParams.set("play", "library-source/html5-games/" + name + ".html");
    const response = await page.goto(url.href, { waitUntil: "domcontentloaded" });
    assert.ok(response.ok(), "Site HTTP " + response.status());
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    await frame.waitForFunction(() => {
      const canvas = document.querySelector("#canvas");
      const notice = document.querySelector("#status-notice")?.innerText.trim();
      if (notice === "Reconnecting to the game…") return false;
      const busy = document.querySelectorAll("#status-progress, #status-indeterminate, #loading");
      return notice ||
        (canvas?.width > 300 && canvas.height > 150 && [...busy].every(el => !el.getClientRects().length));
    });
    assert.equal(await frame.evaluate(() => document.querySelector("#status-notice")?.innerText.trim() || ""), "");
    const elapsed = Date.now() - start;
    await frame.locator("#canvas").waitFor({ state: "visible" });
    const spin = await frame.evaluate(() => window.spinnerFrames);
    await page.waitForTimeout(2500);
    if (name === "cl20smallmazes") {
      assert.ok(spin > 0, "Loading animation never ran");
      assert.equal(await frame.evaluate(() => window.spinnerFrames), spin, "Spinner still running in game");
    }
    assert.equal(await frame.evaluate(() => self.origin), "null");
    assert.equal(downloads.size, games[name], "Unexpected game or engine files " + [...downloads].join(", "));
    if (["cldbsniper", "clcrazycattle3d", "clletitconsume", "clfused240", "clknockknock"].includes(name)) {
      const modules = await frame.evaluate(() => loadedWorklets);
      assert.ok(modules.some(url => url.endsWith(".audio.worklet.js")), "Audio processor missing");
    }
    if (interrupted) {
      const [first, ...others] = [...attempts.values()];
      assert.equal(first, 2, "Expected one retry of the interrupted download");
      assert.equal(others.length, games[name] - 1);
      assert.ok(others.every(count => count === 1), "A completed file was downloaded twice");
    }
    assert.deepEqual(errors, []);
    console.log("PASS", name, elapsed, "ms", downloads.size, "files");
  } finally {
    if (output) {
      fs.mkdirSync(output, { recursive: true });
      await page.screenshot({ path: path.join(output, site.hostname + "-" + name + ".jpg") }).catch(() => {});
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
    const list = process.argv.length > 2 ? process.argv.slice(2) : process.env.TURBO_CHECK_ALL
      ? Object.keys(games) : ["clcrazychicken3D", "cltowerwizard", "clportal2d", "clkillover"];
    for (const name of list) {
      try { await check(browser, name); }
      catch (error) { console.error("FAIL", name, error); process.exitCode = 1; }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
