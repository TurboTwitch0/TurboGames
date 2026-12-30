// Check the original Unity builds inside the catalog frame. Stop before
// any in-game profile or advertising consent choices.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const source = "library-source/html5-games/";
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const out = process.env.TURBO_ARTIFACT_DIR;
const names = fs.readdirSync(path.join(__dirname, "..", source))
  .filter(file => /^clsubwaysurfers.*\.html$/.test(file));
const requested = process.argv.slice(2);
const games = requested.length ? requested : process.env.TURBO_CHECK_ALL ? names :
  names.filter(file => /monaco|neworeleans|barcelona/.test(file));
const report = { site, checkedAt: new Date().toISOString(), results: [], passed: false };

async function check(browser, name, phone) {
  assert.ok(names.includes(name), "Unknown launcher " + name);
  const page = await browser.newPage(phone ? { ...devices["Pixel 7"], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 } :
    { viewport: { width: 922, height: 680 } });
  const row = { name, phone, errors: [], parts: [], ready: false };
  report.results.push(row);
  page.on("pageerror", error => row.errors.push(error.message));
  page.on("dialog", async dialog => { row.errors.push(dialog.message()); await dialog.dismiss(); });
  page.on("response", response => {
    const file = new URL(response.url()).pathname.split("/").pop();
    if (/\.unityweb\.part[12]$/.test(file) && response.ok()) row.parts.push(file);
    if (/^(master-loader|unity|poki-sdk.*)\.js$|torus-bold|^1(-small)?\.(png|jpg)$/.test(file)) row.errors.push(file);
  });
  try {
    const url = new URL(site);
    url.searchParams.set("play", source + name);
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
    await frame.waitForFunction(() => window.unityGame?.Module &&
      document.querySelector("#progress-container.done")?.hidden &&
      document.querySelector("canvas")?.width > 100, null, { timeout: 96000 });
    const build = await frame.evaluate(() => window.config.unityWebglBuildUrl.replace(/\.json$/, ""));
    const expected = ["data", "wasm.code"].flatMap(kind => [1, 2].map(i => build + "." + kind + ".unityweb.part" + i));
    assert.deepEqual(row.parts.sort(), expected.sort());
    await page.waitForTimeout(5900);
    const rect = await frame.locator("canvas").first().boundingBox();
    assert.ok(rect.width > 150 && rect.height > 150 && rect.width <= rect.height * 16 / 9 + 2);
    assert.ok(await page.locator("#player-recovery").isHidden());
    assert.deepEqual(row.errors, []);
    row.ready = true;
    console.log("PASS", name, phone ? "touch viewport" : "desktop", "Unity ready");
  } catch (error) {
    row.errors.push(error.message.slice(0, 280));
    console.error("FAIL", name, row.errors);
  } finally {
    if (out) await page.screenshot({path: path.join(out, name.replace(/\.html$/, ".jpg")), timeout: 12000}).catch(() => {});
    await page.close();
  }
}

(async () => {
  if (out) fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    for (const [i, name] of games.entries()) {
      await check(browser, name, process.env.TURBO_PHONE === "1" || i % 2 === 1);
    }
    report.passed = games.length > 0 && report.results.every(row => row.ready);
    assert.ok(report.passed);
  } finally {
    if (process.env.TURBO_REPORT_PATH) fs.writeFileSync(process.env.TURBO_REPORT_PATH, JSON.stringify(report, null, 2));
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
