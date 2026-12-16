// Exercise real scene changes, a language reload and mouse/touch input in the isolated player.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const base = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const out = process.env.TURBO_ARTIFACT_DIR;
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

async function check(browser, phone, slug) {
  const context = await browser.newContext(phone
    ? { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } }
    : { viewport: { width: 1140, height: 814 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", request => {
    if (/zazub\.png|mobileWarning\.html|^about:.*\.flac/.test(request.url())) errors.push(request.url());
  });
  const save = async label => {
    if (!out) return;
    fs.mkdirSync(out, { recursive: true });
    await page.screenshot({ path: path.join(out, [new URL(base).hostname, slug,
      phone ? "phone" : "desktop", label].join("-") + ".jpg") });
  };
  try {
    const url = new URL(base);
    url.searchParams.set("play", "library-source/html5-games/" + slug + ".html");
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const player = page.locator("#game-frame[srcdoc]");
    const frame = await (await player.elementHandle()).contentFrame();
    assert.equal(await frame.evaluate(() => self.origin), "null");
    const press = el => phone ? el.tap() : el.click();

    if (slug === "clADarkRoom") {
      await press(frame.getByText("enable audio", { exact: true }));
      await frame.locator("#event").waitFor({ state: "hidden" });
      await frame.evaluate(() => {
        window.meter = AudioEngine._audioContext.createAnalyser();
        AudioEngine._master.connect(meter);
      });
      await press(frame.locator("#lightButton"));
      await frame.waitForFunction(() => {
        const data = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(data);
        const tracks = Object.keys(AudioEngine.AUDIO_BUFFER_CACHE);
        return tracks.some(url => url.endsWith("/fire-burning.flac")) &&
          tracks.some(url => url.endsWith("/light-fire.flac")) && data.some(v => Math.abs(v) > .001);
      });
      const loaded = await frame.evaluate(() => Object.keys(AudioEngine.AUDIO_BUFFER_CACHE));
      const source = await frame.evaluate(() => document.baseURI);
      assert.ok(loaded.length <= 4 && loaded.every(s => s.startsWith(source + "audio/")), loaded);
      await frame.waitForFunction(() => JSON.parse(localStorage.gameState).game.fire.value === 3);
      if (!phone) await save("burning");
      if (phone) {
        await press(frame.locator("summary"));
        await press(frame.locator(".lightsOff"));
        await frame.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(39, 40, 35)");
        assert.ok(await frame.evaluate(() =>
          getComputedStyle(document.querySelector("#room-settings")).backgroundColor === getComputedStyle(document.body).backgroundColor &&
          getComputedStyle(document.querySelector("summary")).color === getComputedStyle(document.body).color));
        await frame.locator("#room-settings select").selectOption("fr");
      } else {
        await frame.locator(".customSelectOptions ul").hover();
        await frame.locator("[data-language=fr]").click();
      }
      // The player replaces the isolated document to restore the updated save.
      const translated = page.frameLocator("#game-frame");
      await translated.locator("html[lang=fr] #stokeButton").waitFor({ state: "visible" });
      const state = await translated.locator("body").evaluate(() => [
        document.title, localStorage.lang, JSON.parse(localStorage.gameState).game.fire.value
      ]);
      assert.deepEqual(state, ["Une pièce éclairée", "fr", 3]);
      if (phone) {
        for (const [width, height] of [[320,568],[844,390],[390,844]]) {
          await page.setViewportSize({width, height});
          await translated.locator("summary").tap();
          assert.ok(await translated.locator("#room-settings select").evaluate(el => {
            const r = el.getBoundingClientRect();
            return document.documentElement.scrollWidth <= innerWidth && r.left >= 0 && r.right <= innerWidth &&
              r.top >= 0 && r.bottom <= innerHeight;
          }));
          await translated.locator("summary").tap();
        }
      }
      await save("translated");
    } else {
      await frame.waitForFunction(() => window.cg?.z?.complete && cg.z.naturalWidth && cg.ctx);
      // Taking a mobile screenshot can briefly route the next touch to
      // the outer iframe instead of the game. Capture after touch checks.
      if (!phone) await save("intro");
      await press(frame.locator("canvas"));
      await frame.waitForFunction(() => !!cg.player, null, { timeout: 3000 });
      const rect = await player.boundingBox();
      const point = (x,y) => ({x:rect.x + rect.width*x, y:rect.y + rect.height*y});
      const middle = point(.5,.5);
      const end = point(.6,.56);
      if (phone) {
        const cdp = await context.newCDPSession(page);
        for (const [type,touchPoints] of [["touchStart",[middle]],["touchMove",[end]],["touchEnd",[]]]) {
          await cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
          await page.waitForTimeout(65);
        }
      } else {
        await page.mouse.move(end.x,end.y);
      }
      await frame.waitForFunction(() => cg.player && Math.abs(cg.player.x / innerWidth - .6) < .01 &&
        Math.abs(cg.player.y / innerHeight - .56) < .01, null, {timeout:2500});
      await page.keyboard.press("Space");
      await frame.waitForFunction(() => cg.paused);
      if (!phone) await save("paused");
      await press(frame.locator("canvas"));
      await frame.waitForFunction(() => !cg.paused && cg.player);
      if (phone) await save("playing");
    }
    assert.deepEqual(errors, []);
    console.log("PASS", slug, phone ? "touch" : "mouse");
  } catch (e) {
    await save("failed");
    console.error(slug, phone, errors.slice(0,5));
    throw e;
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage"],
    ...(proxy ? {proxy:{server:proxy,bypass:"localhost,127.0.0.1"}} : {})
  });
  try {
    for (const slug of ["clagariolite", "clADarkRoom"]) {
      for (const phone of [false,true]) await check(browser, phone, slug);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
