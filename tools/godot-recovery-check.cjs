// Exercise temporary script errors and persistent failure in the normal player.
// A loopback fixture fails the engine script, then redirects to the real engine.
const assert = require("node:assert/strict");
const http = require("node:http");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const url = new URL(site);
url.searchParams.set("play", "library-source/html5-games/clcrazychicken3D.html");

async function check(browser, permanent) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 810 } });
  page.setDefaultTimeout(50000);
  const errors = [];
  let local = 0;
  let engine = 0;
  const gameFiles = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (/\.(wasm|pck)\.part[0-9]+$/.test(request.url())) gameFiles.push(request.url());
  });
  const fail = route => route.fulfill({ status: 503, body: "Temporary outage", contentType: "text/plain" });
  await page.route("**/unity-parts.js", route => ++local === 1 ? fail(route) : route.continue());
  // Parser-initiated scripts in srcdoc can load before Playwright attaches
  // to that frame. Count the requests at the local test server instead.
  let engineURL;
  const server = http.createServer((request, response) => {
    response.setHeader("Cache-Control", "no-store");
    if (request.url !== "/engine.js") return response.writeHead(404).end();
    if (++engine === 1 || permanent) return response.writeHead(503).end();
    response.writeHead(302, {Location: engineURL}).end();
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  await page.route("**/clcrazychicken3D.html", async route => {
    const response = await route.fetch();
    const html = await response.text();
    const base = html.match(/<base href="([^"]+)"/)[1];
    engineURL = new URL("index.js", base).href;
    const tag = `data-turbo-godot src="http://127.0.0.1:${server.address().port}/engine.js"`;
    await route.fulfill({ response, body: html.replace('data-turbo-godot src="index.js"', tag) });
  });
  try {
    const response = await page.goto(url.href, { waitUntil: "domcontentloaded" });
    assert.ok(response.ok(), "Site HTTP " + response.status());
    const player = page.frameLocator("#game-frame");
    if (permanent) {
      const notice = player.locator("#status-notice");
      await notice.filter({hasText: "Restart game"}).waitFor();
      assert.deepEqual(gameFiles, []);
      await page.waitForTimeout(800);
      assert.match(await page.locator("#player-status").innerText(), /loading error/);
    } else {
      await player.locator("#canvas").waitFor();
      await player.locator("#status").waitFor({ state: "detached" });
      await page.waitForTimeout(1100);
      assert.equal(new Set(gameFiles).size, 5);
      assert.doesNotMatch(await page.locator("#player-status").innerText(), /loading error/);
    }
    assert.equal(local, 2);
    assert.equal(engine, 2);
    assert.deepEqual(errors, []);
    await page.locator("#close-dialog").click();
    await page.locator("#game-dialog").waitFor({state: "hidden"});
    console.log("PASS", site.host, permanent ? "engine failure stops after one retry" :
      "recovered local helper and remote engine, then started the game");
  } finally {
    server.close();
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
    await check(browser, true);
    await check(browser, false);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
