// Use the actual archive loader, courses, audio engine and guest save provider.
// Select "wave" or "rabbit" to test just one of the two larger downloads.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const out = process.env.TURBO_ARTIFACT_DIR;
const phone = process.argv.includes("--phone");

async function launch(context, slug) {
  const url = new URL(site);
  url.searchParams.set("play", "library-source/html5-games/" + slug + ".html");
  const page = await context.newPage();
  const errors = [];
  let archiveBytes = 0;
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", message => {
    if (/INVALID_VALUE: texImage2D|Audio track could not start/.test(message.text())) errors.push(message.text());
  });
  page.on("request", request => {
    if (request.url().startsWith("http://127.0.0.1:21420/")) errors.push(request.url());
  });
  page.on("response", response => {
    if (/project\.part\d+\.bin/.test(response.url())) archiveBytes += Number(response.headers()["content-length"] || 0);
  });
  const start = Date.now();
  await page.goto(url.href, { waitUntil:"domcontentloaded" });
  const container = await page.waitForSelector("#game-frame[srcdoc], #game-frame[src]");
  const frame = await container.contentFrame();
  await frame.waitForFunction(() => document.querySelector("#loading")?.hidden
    || document.querySelector("#error")?.hidden === false, null, {timeout:140000});
  assert.equal(await frame.locator("#error").isVisible(), false);
  assert.equal(await frame.evaluate(() => self.origin), "null");
  console.log(slug, "ready", Date.now() - start, "ms,", archiveBytes, "archive bytes before play");
  await frame.evaluate(() => {
    const engine = vm.runtime.audioEngine;
    window.probe = engine.audioContext.createAnalyser();
    engine.inputNode.connect(probe);
  });
  const capture = async name => {
    if (!out) return;
    fs.mkdirSync(out, {recursive:true});
    const file = [url.hostname, slug, phone ? "phone" : "desktop", name].join("-") + ".jpg";
    await page.screenshot({path:path.join(out, file)});
  };
  const point = async (x,y) => {
    const box = await container.boundingBox();
    if (slug === "clgdwaveover100mb") {
      const canvas = await frame.evaluate(() => vm.renderer.canvas.getBoundingClientRect().toJSON());
      return [box.x + canvas.x + canvas.width*x, box.y + canvas.y + canvas.height*y];
    }
    return [box.x + box.width*x, box.y + box.height*y];
  };
  const click = async (x,y) => {
    const pos = await point(x,y);
    if (phone) await page.touchscreen.tap(...pos);
    else await page.mouse.click(...pos,{delay:120});
  };
  const music = async (source, previous = null) => (await frame.waitForFunction(([source, previous]) => {
    const t = vm.runtime.targets.find(t => t.getName() === source);
    if (!t?.volume) return false;
    const playing = Object.values(t.sprite.soundBank.soundPlayers).find(s =>
      s.isPlaying && s.id.startsWith("music-") && s.id !== previous);
    if (!playing) return false;
    const samples = new Float32Array(probe.fftSize);
    probe.getFloatTimeDomainData(samples);
    return samples.some(value => Math.abs(value) > .001) && playing.id;
  }, [source, previous])).jsonValue();
  return {page, frame, capture, click, point, music, errors};
}

async function rabbit(context) {
  const slug = "clrabbithole106";
  const {page, frame, capture, click, music, errors} = await launch(context, slug);
  const title = () => frame.evaluate(() => vm.runtime.targets.some(t =>
    t.visible && t.getName() === "TitleScreen//Logo"));
  try {
    // Each click advances one line of the introductory dialogue.
    for (let i = 0; i < 50 && !(await title()); i++) {
      await click(.49,.50);
      await page.waitForTimeout(770);
    }
    assert.ok(await title(), "Intro did not reach the title");
    const menu = await music("MiscEngines//MusicEngine");
    await page.waitForTimeout(1650);
    await capture("title");
    await click(.923,.775);
    await frame.waitForFunction(() => vm.runtime.targets.some(t => t.visible && t.getName() === "Settings//Volume"));
    const settings = await music("MiscEngines//MusicEngine", menu);
    await page.waitForTimeout(1200);
    await click(.916,.16);
    await frame.waitForFunction(() => Number(Object.values(vm.runtime.targets[0].variables)
      .find(v => v.name === "AUDIO_Volume").value) === 5);
    await capture("volume");
    await click(.693,.941);
    await music("MiscEngines//MusicEngine", settings);
    await page.waitForTimeout(1300);
    assert.deepEqual(errors, []);
    await page.close();
    const fresh = await launch(context, slug);
    await fresh.frame.waitForFunction(() => Number(Object.values(vm.runtime.targets[0].variables)
      .find(v => v.name === "AUDIO_Volume").value) === 5);
    assert.deepEqual(fresh.errors, []);
    await fresh.page.close();
    console.log("PASS Rabbit Hole title, Settings, music change and volume 5 restored in a new tab");
  } catch (e) {
    if (!page.isClosed()) await capture("failed");
    console.error(errors);
    throw e;
  }
}

async function wave(context) {
  const {page, frame, capture, click, point, music, errors} = await launch(context, "clgdwaveover100mb");
  try {
    await click(.5,.5);
    const menu = () => frame.waitForFunction(() => vm.runtime.targets.some(t => t.visible && t.getName() === "1button")
      && vm.runtime.targets.filter(t => t.getName().endsWith("button")).every(t =>
        !Object.values(t.sprite.soundBank.soundPlayers).some(s => s.id.startsWith("music-") && s.isPlaying)));
    await menu();
    await page.waitForTimeout(900);
    for (const [index,x] of [[1,.125],[3,.375],[11,.625],[5,.875],[1,.125]]) {
      await click(x,.333);
      await music(index + "button");
      await frame.waitForFunction(() => vm.runtime.targets.some(t => t.getName() === "layout" && t.visible));
      if (index === 1) {
        assert.ok(await frame.evaluate(() => {
          const renderer = vm.renderer;
          const limit = renderer.gl.getParameter(renderer.gl.MAX_TEXTURE_SIZE);
          return Object.values(renderer._allSkins).filter(s => s?._maxTextureScale)
            .every(s => Math.max(...s.size) * s._largestMIPScale <= limit);
        }));
      }
      if (phone) {
        const [x,y] = await point(.55,.5);
        const cdp = await context.newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[{x,y}]});
        await page.waitForTimeout(320);
        await cdp.send("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]});
        await cdp.detach();
      } else {
        await page.mouse.down();
        await page.waitForTimeout(320);
        await page.mouse.up();
      }
      await capture("course" + index);
      await click(.083,.905);
      await menu();
      await page.waitForTimeout(700);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log("PASS Geometry Dash Wave Classic, Hills, Ocean, Chasm, Classic with music and menu returns");
  } catch (e) {
    await capture("failed");
    console.error(errors);
    throw e;
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"],
    ...(proxy ? {proxy:{server:proxy,bypass:"localhost,127.0.0.1"}} : {})
  });
  try {
    const context = await browser.newContext(phone ? {
      viewport:{width:844,height:390}, hasTouch:true, isMobile:true, userAgent:devices["Pixel 7"].userAgent
    } : {viewport:{width:1140,height:814}});
    const selected = process.argv.slice(2).filter(x => !x.startsWith("--"));
    if (!selected.length || selected.includes("wave")) await wave(context);
    if (!selected.length || selected.includes("rabbit")) await rabbit(context);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
