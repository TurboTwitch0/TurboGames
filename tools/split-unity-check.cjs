// Verify the actual build files and running instance inside TurboGames.
// Use TURBO_CHECK_ALL=1 for the larger set of network and GPU-heavy tests.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const output = process.env.TURBO_ARTIFACT_DIR;
const usual = ["cltownscraper", "clbasketballsuperstars", "clSkyRiders", "clagesofconflict",
  "clbaldisbasicsremaster", "clprocessortycoon", "clboomslingers", "clcheeserolling",
  "clgranny22", "clultrakill", "clsurvivorio", "clkartbros"];

function getBuild(name) {
  const file = path.join(__dirname, "../library-source/html5-games", name + ".html");
  const html = fs.readFileSync(file, "utf8");
  const paths = [];
  const descriptor = /\{ path: (buildUrl \+ )?"([^"]+)"(?:, count: (\d+))?(?:, pad: (\d+))?(?:, start: (\d+))? \}/g;
  for (const [, prefix, filePath, n, pad = 0, start = 1] of html.matchAll(descriptor)) {
    const uri = prefix ? "Build" + filePath : filePath;
    if (n) for (let i = 0; i < Number(n); i++) {
      const part = String(i + Number(start)).padStart(pad, "0");
      paths.push(uri.includes("{part}") ? uri.replace("{part}", part) : uri + ".part" + part);
    }
    else paths.push(uri);
  }
  assert.ok(paths.length >= 2, "Expected an existing Unity build in " + file);
  return paths;
}

function partPath(url) {
  const uri = decodeURIComponent(new URL(url).pathname);
  if (!/(?:\.part\d+$|_part\d+\.(?:wasm|data)$)/.test(uri)) return null;
  const start = uri.lastIndexOf("/Build/");
  return uri.slice((start === -1 ? uri.lastIndexOf("/") : start) + 1);
}

async function check(browser, name) {
  const phone = name === "clagesofconflict";
  const page = await browser.newPage(phone ? {
    ...devices["Pixel 7"], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1
  } : { viewport: { width: 1140, height: 814 } });
  page.setDefaultTimeout(72000);
  const errors = [], requests = [], warnings = [];
  const expected = getBuild(name);
  const start = Date.now();
  page.on("pageerror", error => errors.push(error.message.slice(0, 125)));
  page.on("dialog", async dialog => { errors.push(dialog.message().slice(0,125)); await dialog.dismiss(); });
  page.on("console", msg => {
    if (/wasm streaming compile failed|falling back to ArrayBuffer instantiation/i.test(msg.text())) {
      errors.push(msg.text().slice(0, 140));
    }
  });
  page.on("response", response => {
    if (response.status() >= 400) warnings.push(response.url().split("?")[0].slice(-85));
  });
  page.on("request", r => {
    const uri = partPath(r.url());
    if (uri) requests.push([r.method(), uri]);
  });

  async function ready() {
    const frame = await (await page.waitForSelector("#game-frame[srcdoc], #game-frame[data-native-launch]")).contentFrame();
    await frame.waitForFunction(() => self.gameInstance?.Module
      || document.querySelector("#loading-text")?.textContent.includes("Restart game"));
    assert.ok(await frame.evaluate(() => Boolean(self.gameInstance?.Module)), "Unity did not initialize");
    await frame.locator("#loading-text").waitFor({ state: "detached" });
    assert.equal(await frame.evaluate(() => self.origin), "null");
    return frame;
  }
  try {
    const url = new URL(site);
    url.searchParams.set("play", "library-source/html5-games/" + name + ".html");
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const frame = await ready();
    const elapsed = Date.now() - start;
    await page.waitForTimeout(name === "clultrakill" ? 8500 : 2450);
    if (name === "clultrakill") {
      // The old inline launch crashed in the first frame of the boot sequence.
      assert.equal(frame.url(), new URL(url.searchParams.get("play"), site).href);
      assert.ok(await frame.evaluate(() => !gameInstance.Module.ABORT));
    }
    if (name === "clgranny22") {
      assert.ok(await frame.evaluate(() => window.myGameInstance === window.gameInstance));
    }
    assert.deepEqual(requests.filter(([method]) => method !== "GET"), []);
    // An inline loader can start requests before Playwright attaches to the
    // cross-process frame. Resource Timing records those early downloads too.
    const urls = await frame.evaluate(() => performance.getEntriesByType("resource").map(entry => entry.name));
    if (name === "clkartbros") {
      assert.deepEqual(await frame.evaluate(() => ({
        live: window.unityInstance === window.gameInstance && !window.gameInstance.Module.ABORT,
        display: Array.isArray(window.aiptag?.cmd?.display)
      })), { live: true, display: true });
      assert.ok(!urls.some(url => /adinplay\.com|recordsession\.php|email-decode\.min\.js/.test(url)));
    }
    const downloads = urls.map(partPath).filter(Boolean);
    assert.deepEqual(downloads.sort(), expected.filter(s => /(?:\.part\d+$|_part\d+\.(?:wasm|data)$)/.test(s)).sort());
    const canvas = frame.locator("#unity-canvas");
    const b = await canvas.boundingBox();
    assert.ok(b.width > 200 && b.height > 110);
    if (["clfunnyshooter2", "clfunnyshooter22", "clobbyswing", "clswingforbrainrots", "clspacewarsbattleground"].includes(name)) {
      const bounds = await page.locator("#game-frame").boundingBox();
      assert.ok(Math.abs(bounds.width - b.width) <= 2 && Math.abs(bounds.height - b.height) <= 2);
      assert.ok(await canvas.evaluate(c => c.width > 300 && c.height > 150));
      if (name === "clobbyswing" || name === "clswingforbrainrots") {
        await canvas.focus();
        if (output) {
          fs.mkdirSync(output, {recursive: true});
          await page.screenshot({path:path.join(output, site.hostname + "-" + name + "-before.jpg")});
        }
        await page.keyboard.down("w");
        await page.waitForTimeout(1600);
        await page.keyboard.press("Space", {delay:150});
        await page.waitForTimeout(1300);
        await page.keyboard.up("w");
        assert.ok(await frame.evaluate(() => !window.gameInstance.Module.ABORT));
      }
    }
    if (name === "cltownscraper") {
      await frame.waitForFunction(() => location.hash.length > 4);
      const code = await frame.evaluate(() => location.hash);
      // The town layout is generated per run. A click off the buildable
      // grid only moves the cursor, so try another tile if nothing changed.
      const changed = old => location.hash !== old && location.hash === localStorage.getItem("townscraper:town");
      for (const [x, y] of [[.51, .58], [.43, .49], [.59, .54]]) {
        const bounds = await canvas.boundingBox();
        await page.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y, { delay: 145 });
        try {
          await frame.waitForFunction(changed, code, { timeout: 4000 });
          break;
        } catch (e) {
          if (e.name !== "TimeoutError") throw e;
        }
      }
      assert.ok(await frame.evaluate(changed, code), "Building a tile must change and store the town code");
      const saved = await frame.evaluate(() => location.hash);
      await page.locator("#reload-game").click();
      const next = await ready();
      // Wait through the title animation: the bootstrap sets the hash
      // before the engine reads it and starts rebuilding the town.
      await page.waitForTimeout(6500);
      assert.equal(await next.evaluate(() => location.hash), saved, "The edited town should be restored");
    }
    if (phone) {
      for (const [width, height] of [[390, 844], [844, 390]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(400);
        const size = await canvas.boundingBox();
        const max = await page.locator("#game-frame").boundingBox();
        assert.ok(size.width <= max.width + 1 && size.height <= max.height + 1);
        assert.ok(Math.abs(size.width / size.height - 16 / 9) < .02);
      }
    }
    assert.deepEqual(errors, []);
    assert.doesNotMatch(await page.locator("#player-status").innerText(), /loading error/i);
    console.log("PASS", name, elapsed, "ms", downloads.length, "parts", warnings);
  } catch (error) {
    console.error("FAIL", name, error.message.slice(0, 165), errors.slice(0, 3), warnings.slice(0, 3));
    process.exitCode = 1;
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
    const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "../catalog.js"), "utf8").split(" = ")[1].trim().slice(0, -1));
    const all = () => catalog.filter(item => {
      if (!item.source.startsWith("library-source/html5-games/")) return false;
      const file = path.join(__dirname, "..", item.source);
      if (fs.statSync(file).size > 128 * 1024) return false;
      const source = fs.readFileSync(file, "utf8");
      return source.includes("startSplitUnity({") || (source.includes("await downloadUnityBuild([")
        && source.includes("window.gameInstance ="));
    }).map(item => path.basename(item.source, ".html"));
    const games = process.argv.length > 2 ? process.argv.slice(2) : process.env.TURBO_CHECK_ALL ? all() : usual;
    for (const name of games) await check(browser, name);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
