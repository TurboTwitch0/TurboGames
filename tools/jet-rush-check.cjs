// Verify an actual flight and restart, inside the regular TurboGames player.
const assert = require("node:assert/strict");
const { chromium, devices } = require("playwright");
const path = require("node:path");
const fs = require("node:fs");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const url = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const source = "library-source/html5-games/cljetrush.html";
url.searchParams.set("play", source);

function observe() {
  const decode = AudioContext.prototype.decodeAudioData;
  const start = AudioBufferSourceNode.prototype.start;
  window.audio = { decoded: [], played: [], failures: [] };
  AudioContext.prototype.decodeAudioData = function (buffer, ...args) {
    const tag = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
    const result = decode.call(this, buffer, ...args);
    result.then(() => audio.decoded.push(tag), e => audio.failures.push(e.message));
    return result;
  };
  AudioBufferSourceNode.prototype.start = function (...args) {
    const result = start.apply(this, args);
    if (this.buffer) audio.played.push(Math.round(1000 * this.buffer.duration));
    return result;
  };
}

async function check(browser, phone) {
  const page = await browser.newPage(phone ? {
    ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1
  } : { viewport: { width: 1140, height: 814 } });
  page.setDefaultTimeout(46000);
  const errors = [];
  await page.addInitScript(observe);
  page.on("pageerror", e => errors.push(e.message.slice(0, 140)));
  page.on("console", m => {
    if (/Exception|failed to Get DomainURL|Decode error/.test(m.text())) errors.push(m.text().slice(0, 150));
  });
  const mode = phone ? "touch" : "desktop";
  const dir = process.env.TURBO_ARTIFACT_DIR;
  const capture = async tag => {
    if (!dir) return;
    fs.mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, url.hostname + "-jet-" + mode + "-" + tag + ".jpg") });
  };
  try {
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const el = await page.waitForSelector("#game-dialog[open] #game-frame[data-native-launch]");
    const frame = await el.contentFrame();
    await frame.waitForFunction(() => window.audio?.decoded.length >= 14 && audio.played.includes(25000));
    assert.equal(frame.url(), new URL(source, url).href);
    assert.equal(await frame.evaluate(() => self.origin), "null");
    assert.equal(await frame.evaluate(() => audio.decoded.filter(tag => tag === "OggS").length), 4);
    assert.deepEqual(await frame.evaluate(() => audio.failures), []);
    const canvas = frame.locator("canvas");
    const left = frame.getByRole("button", { name: "Steer left" });
    await page.waitForTimeout(1150);
    await capture("menu");
    if (phone) {
      await left.waitFor();
      const portrait = await canvas.boundingBox();
      await page.setViewportSize({ width: 844, height: 390 });
      await frame.waitForFunction(w => {
        const c = document.querySelector("canvas");
        return c.clientWidth > w && c.clientWidth === c.width && c.clientHeight * 2 === c.clientWidth;
      }, portrait.width);
      await page.waitForTimeout(750);
      await capture("landscape");
      assert.ok((await left.boundingBox()).x + (await left.boundingBox()).width <= (await canvas.boundingBox()).x);
    } else assert.equal(await left.isVisible(), false);

    const touch = phone && await page.context().newCDPSession(page);
    async function press(target, x, y, ms) {
      const b = await target.boundingBox();
      const point = { x: b.x + x * b.width, y: b.y + y * b.height };
      if (!phone) return page.mouse.click(point.x, point.y, { delay: ms });
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await page.waitForTimeout(ms);
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await press(canvas, .384, .747, 180);
    // These are actual audio events from the flight, collision and next run.
    await frame.waitForFunction(() => audio.played.includes(44571));
    if (phone) {
      await press(left, .5, .5, 350);
      assert.equal(await frame.locator(".pressed").count(), 0);
    } else {
      await page.keyboard.down("ArrowRight");
      await page.waitForTimeout(350);
      await page.keyboard.up("ArrowRight");
    }
    await capture("flight");
    await frame.waitForFunction(() => audio.played.includes(1979));
    await page.waitForTimeout(2100);
    const count = await frame.evaluate(() => audio.played.filter(ms => ms === 44571).length);
    await capture("result");
    await press(canvas, .31, .69, 180);
    await frame.waitForFunction(n => audio.played.filter(ms => ms === 44571).length > n, count);
    await page.waitForTimeout(900);
    await capture("restart");
    assert.deepEqual(errors, []);
    console.log("PASS Jet Rush", mode, "14 clips decoded, steering, result, restart");
  } catch (error) {
    await capture("failed");
    console.error(mode, error.stack.slice(0, 400), errors.slice(0, 4));
    process.exitCode = 1;
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    await check(browser, false);
    await check(browser, true);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
