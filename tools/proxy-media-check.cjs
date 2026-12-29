// Inject a media-only fixture into one disposable player's launcher response.
// Files come from the approved host. Only the failing run intercepts the
// gateway response to simulate an outage. No remote files are changed.
const assert = require("node:assert/strict");
const pw = require("playwright");
const engine = process.env.TURBO_BROWSER || "chromium";
const phone = process.env.TURBO_PHONE === "1";
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const upstream = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const mediaBase = "https://cdn.jsdelivr.net/gh/mdn/shared-assets@main/";
const playerId = "library-source/html5-games/clhelixjump.html";
const fixture = `<!doctype html><html><head><title>Media playback check</title></head>
<body><button id="play">Play media</button>
<audio id="sound" src="${mediaBase}audio/t-rex-roar.mp3" preload="auto"></audio>
<video id="clip" muted playsinline preload="auto" width="260"><source src="${mediaBase}videos/flower.webm" type="video/webm"></video>
<script>
document.getElementById("play").onclick = () => {
  const list = [...document.querySelectorAll("audio,video")];
  Promise.all(list.map(media => media.play())).catch(error => document.body.dataset.error = error.name);
};
</script></body></html>`;

async function run(browser, mode) {
  const context = await browser.newContext(phone ? {
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox"
  } : { viewport: { width: 1060, height: 890 } });
  const page = await context.newPage();
  const errors = [], requests = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => {
    const url = new URL(r.url());
    if (url.searchParams.get("url")?.startsWith(mediaBase) || r.url().startsWith(mediaBase)) {
      requests.push([url.pathname === "/api/proxy" ? "gateway" : "direct", r.status(), r.headers()["content-type"]]);
    }
  });
  page.setDefaultTimeout(18000);
  try {
    await context.route(new URL(playerId, site).href, route => route.fulfill({
      status: 200, contentType: "text/html; charset=utf-8", body: fixture
    }));
    if (mode === "outage") {
      await context.route(url => url.pathname === "/api/proxy" && url.searchParams.has("url"), route => route.fulfill({
        status: 503, contentType: "text/plain", body: "Fixture outage"
      }));
    }
    await page.goto(new URL("?panel=proxies", site).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboProxy?.status().ok);
    if (mode !== "off") {
      await page.locator("label[for=tg-proxy-toggle]").click();
      await page.waitForFunction(() => TurboProxy.routingStatus().active);
    }
    await page.keyboard.press("Escape");
    await page.evaluate(id => TurboApp.openItem(TurboApp.findItem(id)), playerId);
    const frame = page.frameLocator("#game-frame");
    const play = frame.locator("#play");
    await play.waitFor();
    const surface = await (await page.locator("#game-frame").elementHandle()).contentFrame();
    const snapshot = () => surface.evaluate(() => Array.from(document.querySelectorAll("audio,video"), el => ({
      id: el.id, ready: el.readyState, src: el.currentSrc, paused: el.paused, time: el.currentTime,
      error: el.error?.code || document.body.dataset.error, duration: el.duration,
      frames: el.getVideoPlaybackQuality?.().totalVideoFrames
    })));
    try {
      await surface.waitForFunction(() => [...document.querySelectorAll("audio,video")].every(el => el.readyState >= 2), null, { timeout: 18000 });
      if (phone) await play.tap(); else await play.click();
      await surface.waitForFunction(() => [...document.querySelectorAll("audio,video")].every(el => el.currentTime >= .4), null, { timeout: 8000 });
      await surface.evaluate(() => { document.querySelector("video").currentTime = 3; });
      await surface.waitForFunction(() => document.querySelector("video").currentTime > 3.35);
      await surface.waitForFunction(() => [...document.querySelectorAll("audio,video")].every(el => el.ended), null, { timeout: 9000 });
    } finally {
      console.log(mode, requests, await snapshot());
    }
    const [sound, clip] = await snapshot();
    for (const result of [sound, clip]) {
      assert.equal(result.src.startsWith(mediaBase), mode !== "active");
      assert.ok(!result.error && result.duration > 1 && result.time >= result.duration - .1);
    }
    assert.ok(clip.frames > 1);
    const counts = await page.evaluate(() => TurboProxy.state().runtime);
    assert.equal(counts.byType.audio, mode === "active" ? 1 : 0);
    assert.equal(counts.byType.video, mode === "active" ? 1 : 0);
    assert.equal(counts.fallbacks, mode === "outage" ? 2 : 0);
    assert.deepEqual(errors, []);
    console.log("PASS", mode, "played audio and video, verified seeking, playback to the end and counters");
  } finally {
    await context.close();
  }
}
(async () => {
  console.log("Testing", site.origin, engine, phone ? "emulated phone" : "desktop");
  const browser = await pw[engine].launch({
    ...(engine === "chromium" ? {
      executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--mute-audio"]
    } : { executablePath: process.env.TURBO_BROWSER_PATH || undefined }),
    ...(upstream ? { proxy: { server: upstream, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    for (const mode of ["active", "off", "outage"]) await run(browser, mode);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
