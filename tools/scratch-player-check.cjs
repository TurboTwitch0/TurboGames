// Drive the public launchers by mouse. Read Scratch's stage variables to confirm
// movement, spending and a completed round without altering the simulation.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const out = process.env.TURBO_ARTIFACT_DIR;
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

async function check(browser, slug) {
  const url = new URL(site);
  url.searchParams.set("play", "library-source/html5-games/" + slug + ".html");
  const page = await browser.newPage({ viewport:{width:1140, height:814}, reducedMotion:"reduce" });
  const errors = [];
  let bytes = 0, requests = 0;
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", response => {
    if (response.url().startsWith("blob:")) return;
    bytes += Number(response.headers()["content-length"] || 0);
    requests++;
  });
  const capture = async label => {
    if (!out) return;
    fs.mkdirSync(out, { recursive:true });
    await page.screenshot({ path:path.join(out, url.hostname + "-" + slug + "-" + label + ".jpg") });
  };
  const start = Date.now();
  try {
    await page.goto(url.href, { waitUntil:"domcontentloaded" });
    const el = await page.waitForSelector("#game-frame[srcdoc]");
    assert.doesNotMatch(await el.getAttribute("sandbox"), /allow-same-origin/);
    const frame = await el.contentFrame();
    await frame.waitForFunction(() => document.querySelector("#loading")?.hidden
      || document.querySelector("#error")?.hidden === false, null, { timeout:140000 });
    assert.equal(await frame.locator("#error").isVisible(), false);
    assert.equal(await frame.evaluate(() => self.origin), "null");
    console.log(slug, "ready in", Date.now() - start, "ms,", requests, "responses,", bytes, "bytes from content-length");
    const box = await el.boundingBox();
    const point = (x,y) => [box.x + box.width*x, box.y + box.height*y];
    const click = (x,y) => page.mouse.click(...point(x,y), { delay:130 });
    const visible = name => frame.waitForFunction(name =>
      vm.runtime.targets.some(t => t.visible && t.getName() === name), name);
    const value = key => frame.evaluate(key =>
      Object.values(vm.runtime.targets[0].variables).find(v => v.name === key).value, key);
    if (slug === "clgettingoverit") {
      await frame.locator("#launch").click();
      await frame.waitForFunction(() => vm.runtime.targets.filter(t => t.visible && t.getName() === "Splash").length > 4);
      await page.waitForTimeout(950);
      await capture("menu");
      await click(.594,.562);
      await visible("Comment");
      await page.waitForTimeout(750);
      const x = Number(await value("HAMMER X"));
      await page.mouse.move(...point(.35,.29), {steps:12});
      await frame.waitForFunction(x =>
        Math.abs(vm.runtime.targets.find(t => t.getName() === "Hammer").x - x) > 40, x);
      await page.mouse.move(...point(.57,.74), {steps:12});
      await frame.waitForFunction(() => Math.abs(Number(Object.values(vm.runtime.targets[0].variables)
        .find(v => v.name === "PLAYER X").value)) > 2);
      await capture("climbing");
      console.log(slug, "player moved to", await value("PLAYER X"), await value("PLAYER Y"));
    } else {
      await visible("Play Game select");
      await page.waitForTimeout(950);
      await capture("update");
      await click(.501,.815);
      await frame.waitForFunction(() => !vm.runtime.targets.some(t => t.visible && t.getName() === "Notices"));
      await frame.evaluate(() => {
        const engine = vm.runtime.audioEngine;
        window.musicProbe = engine.audioContext.createAnalyser();
        engine.inputNode.connect(musicProbe);
      });
      const audio = previous => frame.waitForFunction(previous => {
        const tracks = Object.values(vm.runtime.targets[0].sprite.soundBank.soundPlayers);
        const playing = tracks.find(t => t.isPlaying && t.id.startsWith("music-") && previous !== t.id);
        if (!playing) return false;
        const samples = new Float32Array(musicProbe.fftSize);
        musicProbe.getFloatTimeDomainData(samples);
        return samples.some(v => Math.abs(v) > .001) && playing.id;
      }, previous);
      const menu = await (await audio(null)).jsonValue();
      await click(.174,.797);
      await visible("Level Select");
      await page.waitForTimeout(800);
      await click(.271,.341);
      await visible("Difficulty");
      await page.waitForTimeout(800);
      await click(.318,.332);
      await visible("Quincy_Card");
      const level = await (await audio(menu)).jsonValue();
      await page.waitForTimeout(700);
      assert.equal(Number(await value("Money")), 650);
      await capture("meadow");
      await click(.807,.128);
      await page.waitForTimeout(300);
      await page.mouse.move(...point(.431,.308), {steps:12});
      await page.waitForTimeout(250);
      await click(.431,.308);
      await frame.waitForFunction(() => Number(Object.values(vm.runtime.targets[0].variables)
        .find(v => v.name === "Money").value) === 200);
      await click(.133,.945);
      await frame.waitForFunction(() => Number(Object.values(vm.runtime.targets[0].variables)
        .find(v => v.name === "Round").value) === 2, null, {timeout:65000});
      assert.ok(Number(await value("Money")) > 200);
      await capture("round2");
      console.log(slug, "round 2, cash", await value("Money"), "music", menu, "to", level);
    }
    await page.click("#close-dialog");
    await page.waitForSelector("#game-frame", { state:"detached" });
    assert.deepEqual(errors, []);
    console.log("PASS", slug);
  } catch (err) {
    console.error(slug, errors);
    await capture("failed");
    throw err;
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy:{ server:proxy, bypass:"localhost,127.0.0.1" } } : {})
  });
  try {
    const selected = process.argv.slice(2);
    for (const slug of selected.length ? selected : ["clgettingoverit","clbloonsTD6scratch"]) {
      await check(browser, slug);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
