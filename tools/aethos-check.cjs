// The broken Aethos export reached Freeplay and hung when a track was picked.
// Start with Options to check that it can load its shared image on a cold visit.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
site.searchParams.set("play", "library-source/html5-games/clfnfaethos.html");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const output = process.env.TURBO_ARTIFACT_DIR;

// Haxe renders all its controls onto a WebGL canvas. Detect its actual
// yellow main menu, purple options and red song selection between fades.
async function menu(page, canvas) {
  const clip = await canvas.boundingBox();
  const png = await page.screenshot({ clip });
  return page.evaluate(async bytes => {
    const data = Uint8Array.from(atob(bytes), ch => ch.charCodeAt(0));
    const image = await createImageBitmap(new Blob([data], { type: "image/png" }));
    const ctx = new OffscreenCanvas(60, 40).getContext("2d");
    ctx.drawImage(image, 0, 0, 60, 40);
    image.close();
    const pixels = ctx.getImageData(0, 0, 60, 40).data;
    let yellow = 0, purple = 0, red = 0, white = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
      if (Math.min(r, g, b) >= 206) white++;
      if (r > 178 && g > 125 && b < 132 && r > g) yellow++;
      if (r > 140 && b > 150 && g < 165 && b > g + 50) purple++;
      if (r > 94 && g < 65 && b > 36) red++;
    }
    // The background arrives before the selectable menu text. On slow
    // frames, pressing Up during that transition starts Freeplay instead.
    return yellow > 950 && white > 40 ? "main" : purple > 950 ? "options" : red > 1300 ? "tracks" : "";
  }, png.toString("base64"));
}

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 814 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(54000);
  const errors = [];
  const capture = name => output && page.screenshot({ path: path.join(output, "aethos-" + name + ".png") });
  page.on("dialog", async d => { errors.push(d.message()); await d.dismiss(); });
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => {
    if (r.status() >= 400 && /(?:\/aethos\/|\/26695\/)/.test(r.url())) errors.push(r.url());
  });
  await page.addInitScript(() => {
    if (self === parent) return;
    // The two menus and song load more than 250 assets. Retain late requests.
    performance.setResourceTimingBufferSize(1200);
    const start = AudioBufferSourceNode.prototype.start;
    window.tracksPlayed = [];
    AudioBufferSourceNode.prototype.start = function (...args) {
      const out = start.apply(this, args);
      if (this.buffer?.duration > 300 && this.context.state === "running") window.tracksPlayed.push(this.buffer.duration);
      return out;
    };
  });
  try {
    await page.goto(site.href, { waitUntil: "domcontentloaded" });
    const frame = await (await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]")).contentFrame();
    const canvas = frame.locator("canvas").first();
    await canvas.waitFor();
    await frame.waitForFunction(() => performance.getEntriesByType("resource").some(e => e.name.includes("/manifest/videos.json")));
    const press = async key => page.keyboard.press(key, { delay: 110 });
    const until = async (target, intro = false) => {
      const start = Date.now();
      let next = start;
      while (Date.now() - start < 50000) {
        if (await menu(page, canvas) === target) {
          await page.waitForTimeout(900);
          await capture(target);
          return;
        }
        if (intro && Date.now() >= next) {
          await press("Enter");
          next = Date.now() + 4900;
        }
        await page.waitForTimeout(520);
      }
      assert.fail("Could not reach " + target);
    };
    await until("main", true);
    await press("ArrowUp");
    await page.waitForTimeout(440);
    await press("Enter");
    await until("options");
    await press("Escape");
    await until("main");
    await press("ArrowDown");
    await page.waitForTimeout(440);
    await press("Enter");
    await until("tracks");
    await press("Enter");
    await frame.waitForFunction(() => window.tracksPlayed.some(time => time > 320 && time < 324));
    await page.keyboard.down("ArrowLeft");
    await page.waitForTimeout(230);
    await capture("playing");
    await page.keyboard.up("ArrowLeft");
    const requests = await frame.evaluate(() => performance.getEntriesByType("resource").map(r => new URL(r.name).pathname));
    for (const file of ["/underworld/grace.PNG.png", "/aethos/Voices.ogg", "/aethos/Inst.ogg"]) {
      assert.ok(requests.some(url => url.endsWith(file)), "Missing " + file);
    }
    assert.deepEqual(errors, []);
    console.log("PASS", site.host, "Aethos options, freeplay, both audio files, stage image and song playback");
  } catch (e) {
    await capture("failure");
    console.error(errors.slice(0, 4));
    throw e;
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try { await check(browser); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
