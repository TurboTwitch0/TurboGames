// Simulate interrupted assets in the real preloader, including a direct-launch
// page. The retry and every unrelated game asset come from the actual host.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const output = process.env.TURBO_ARTIFACT_DIR;
const cases = [
  { slug: "clfnfcrunchin", icon: "icon-iamgod", music: true },
  { slug: "claftertheweek", icon: "icon-partytrio", direct: true },
  { slug: "clfnfcrunchin", icon: "icon-iamgod", permanent: true }
];

// In the same isolated frame, verify the fallback cannot carry private data,
// repeat a write or change what the game's binary loader receives.
async function checkScope(page, frame) {
  const requests = [];
  await page.route(/\/turbo-read-test\/|\/manifest\/turbo-read-test-/, route => {
    const request = route.request();
    const url = new URL(request.url());
    const fromSource = url.hostname === "raw.githubusercontent.com";
    requests.push([request.method(), url.hostname, url.pathname.split("/").pop(), url.search]);
    return route.fulfill({
      status: fromSource ? 200 : 403,
      headers: { "Access-Control-Allow-Origin": "null", "Access-Control-Allow-Credentials": "true" },
      body: fromSource ? "song" : "unavailable"
    });
  });
  const checks = await frame.evaluate(async () => {
    const read = (name, method = "GET", credentialed = false) => new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, name + "?local-key=unchanged");
      xhr.responseType = "arraybuffer";
      xhr.withCredentials = credentialed;
      xhr.onload = () => resolve([xhr.status, new TextDecoder().decode(xhr.response)]);
      xhr.onerror = () => reject(new Error("Probe failed"));
      xhr.send();
    });
    return Promise.all([
      read("assets/turbo-read-test/write.json", "POST"),
      read("assets/turbo-read-test/private.json", "GET", true),
      read("api/turbo-read-test/other.json"),
      read("manifest/turbo-read-test-private.json", "GET", true),
      read("manifest/turbo-read-test-page.html"),
      read("manifest/turbo-read-test-songs.json"),
      read("assets/turbo-read-test/music.ogg")
    ]);
  });
  assert.deepEqual(checks, [...Array(5).fill([403, "unavailable"]), [200, "song"], [200, "song"]]);
  assert.deepEqual(requests.filter(r => r[1] === "raw.githubusercontent.com").sort(),
    [["GET", "raw.githubusercontent.com", "music.ogg", ""], ["GET", "raw.githubusercontent.com", "turbo-read-test-songs.json", ""]]);
  assert.equal(requests.length, 9);
}

async function check(browser, { slug, icon, music, direct = false, permanent = false }) {
  const page = await browser.newPage({ viewport: { width: 1060, height: 754 } });
  page.setDefaultTimeout(55000);
  const url = new URL(site);
  url.searchParams.set("play", "library-source/html5-games/" + slug + ".html");
  const errors = [];
  const tries = [];
  const dataRequests = [];
  const sprite = link => link.pathname.endsWith("/assets/images/icons/" + icon + ".png");
  const label = slug + (permanent ? "-missing" : "-retry");
  page.on("pageerror", e => errors.push(e.message));
  let starts = 0;
  page.on("request", r => {
    if (r.method() === "GET" && r.url().split("?")[0].endsWith("/" + slug + ".html")) starts++;
  });
  await page.route(sprite, async route => {
    tries.push(route.request().url());
    if (permanent || tries.length === 1) {
      return route.fulfill({ status: 503, contentType: "text/plain", body: "Test interruption",
        headers: { "Access-Control-Allow-Origin": "*" } });
    }
    return route.continue();
  });
  if (music) await page.route(link => link.pathname.endsWith("/assets/characters/iamgod.json"), route => {
    dataRequests.push(route.request().url());
    if (dataRequests.length > 1) return route.continue();
    return route.fulfill({ status: 403, contentType: "text/plain",
      headers: { "Access-Control-Allow-Origin": "*" }, body: "Package size exceeded the configured limit" });
  });
  if (music) await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = start.apply(this, args);
      if (this.context.state === "running" && this.buffer.duration > 15) window.menuMusic = true;
      return result;
    };
  });
  try {
    const final = page.waitForResponse(r => sprite(new URL(r.url())) && tries.length === 2);
    const [, response] = await Promise.all([page.goto(url.href, { waitUntil: "domcontentloaded" }), final]);
    assert.equal(response.status(), permanent ? 503 : 200);
    const frame = await (await page.locator("#game-frame").elementHandle()).contentFrame();
    assert.equal(await frame.evaluate(() => self.origin), "null");
    assert.equal(frame.url() === new URL(url.searchParams.get("play"), site).href, direct);
    const status = page.locator("#player-status");
    if (permanent) {
      await status.filter({ hasText: /loading error/ }).waitFor();
      await page.waitForTimeout(1300);
      assert.ok(errors.some(s => s.includes(icon)));
    } else {
      const canvas = frame.locator("#openfl-content canvas").first();
      await canvas.waitFor();
      await canvas.focus();
      if (music) {
        // A real click unlocks audio. Software rendering can take longer
        // than the intro soundtrack to reach the main menu.
        await canvas.click();
        const deadline = Date.now() + 90000;
        while (Date.now() < deadline && !await frame.evaluate(() => window.menuMusic)) {
          await page.keyboard.press("Enter", { delay: 100 });
          await page.waitForTimeout(2200);
        }
        await checkScope(page, frame);
        assert.equal(dataRequests.length, 2, "Retry only the interrupted character metadata");
        assert.equal(dataRequests[1], "https://raw.githubusercontent.com/bubbls/fnf-mods/073b2f4f1e5bf5ad0b7ef794498f7fd025729694/crunchin/assets/characters/iamgod.json");
        assert.ok(await frame.evaluate(() => window.menuMusic), "No music after the preloader");
      } else await page.waitForTimeout(4200);
      assert.deepEqual(errors, []);
      assert.doesNotMatch(await status.innerText(), /loading error/);
    }
    assert.equal(starts, 1, "Restarted the whole game");
    const source = new URL(tries[0]);
    assert.equal(source.hostname, "cdn.jsdelivr.net");
    const expected = source.pathname.slice(4).replace("@", "/");
    assert.deepEqual(tries, [tries[0], "https://raw.githubusercontent.com/" + expected]);
    console.log("PASS", site.host, label, "one game launch, two sprite requests");
  } finally {
    if (output) await page.screenshot({ path: path.join(output, label + ".jpg"), quality: 85 }).catch(() => {});
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try { for (const test of cases) await check(browser, test); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
