/* Real Ruffle smoke checks. TURBO_FLASH_FULL=1 includes every restored movie. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const files = ["clrun", "clbloons", "clducklife", "clpeggle", "clflappybird", "clvex2", "clthisistheonlylevel"];
const ultraLow = process.env.TURBO_FLASH_LOW === "1";
const canvasMovies = new Set(["clrun", "clbloons", "clducklife", "clflappybird", "clvex2", "clthisistheonlylevel"]);
const restored = fs.readdirSync(path.join(root, "library-source/flash")).filter(name =>
  name.endsWith(".html") && fs.readFileSync(path.join(root, "library-source/flash", name), "utf8")
    .includes("vendor/games/flash-player.js")).map(name => name.slice(0, -5));
if (process.env.TURBO_FLASH_FULL) files.push(...restored.filter(name => !files.includes(name)));

async function checkStage(frame) {
  await frame.waitForFunction(() => {
    const stage = document.querySelector("ruffle-player");
    return stage?.readyState === 2 && stage.metadata && stage.clientHeight === innerHeight &&
      stage.clientWidth === innerWidth && innerWidth > 0 && innerHeight > 0;
  }, null, { timeout: 30000 });
  const result = await frame.evaluate(() => {
    const main = document.querySelector('link[rel="preload"][as="fetch"]');
    const movie = main && performance.getEntriesByName(main.href, "resource");
    const { width, height } = document.querySelector("ruffle-player").metadata;
    return { size: [innerWidth, innerHeight], stage: [width, height],
      initiators: movie?.map(e => e.initiatorType), start: Math.round(movie?.[0]?.startTime) };
  });
  assert.ok(result.stage.every(n => n > 0), "missing movie dimensions");
  assert.deepEqual(result.initiators, ["link"], "expected one request for the preloaded SWF");
  return result;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  const failures = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 820 } });
    const page = await context.newPage();
    if (ultraLow) {
      await page.addInitScript(state => {
        if (self === top) localStorage.setItem("turbogames:performance", JSON.stringify(state));
      }, require("../performance-core.js").setPreset(null, "ultra-low"));
    }
    let renderer;
    page.on("console", message => {
      const match = message.text().match(/New Ruffle instance created.*Used renderer: ([\w-]+)/);
      if (match) renderer = match[1];
    });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", res => {
      if (res.status() >= 400 && new URL(res.url()).origin === site.origin) errors.push(res.url());
    });
    for (const name of files) {
      errors.length = 0;
      renderer = null;
      try {
        const target = new URL(site);
        target.searchParams.set("play", "library-source/flash/" + name + ".html");
        await page.goto(target.href, { waitUntil: "domcontentloaded" });
        const frame = await (await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]")).contentFrame();
        const stage = await checkStage(frame);
        const canvas = ultraLow && canvasMovies.has(name);
        assert.equal(await frame.evaluate(() => window.RufflePlayer.config.preferredRenderer === "canvas"), canvas);
        if (canvas) assert.equal(renderer, "canvas", "Ruffle did not use the requested renderer");
        stage.renderer = renderer;
        if (["clrun", "clpeggle", "clflappybird"].includes(name)) {
          for (const [width, height] of [[375, 812], [812, 375], [1200, 820]]) {
            await page.setViewportSize({ width, height });
            await checkStage(frame);
          }
          await page.locator("#fullscreen-button").click();
          await page.waitForSelector('#fullscreen-button[aria-pressed="true"]');
          await checkStage(frame);
          await page.locator("#fullscreen-button").click();
          await page.waitForSelector('#fullscreen-button[aria-pressed="false"]');
        }
        assert.deepEqual(errors, []);
        console.log(name, JSON.stringify(stage));
      } catch (error) {
        console.error(name, error.message, errors.slice(0, 3));
        failures.push(name);
      }
    }
  } finally {
    await browser.close();
  }
  assert.deepEqual(failures, []);
  console.log("Passed", files.length, "Flash launchers, including", files.filter(f => restored.includes(f)).length, "restored movies");
})().catch(error => { console.error(error); process.exitCode = 1; });
