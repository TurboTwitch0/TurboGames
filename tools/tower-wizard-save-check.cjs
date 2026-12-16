// Earn enough magic for the first tower. Save through the game and then load a
// completely new page in the same browser, without reusing the frame or its DB.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const id = "library-source/html5-games/cltowerwizard.html";
const output = process.env.TURBO_ARTIFACT_DIR;
site.searchParams.set("play", id);

async function openGame(context, errors) {
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(85000);
  await page.goto(site.href, { waitUntil:"domcontentloaded" });
  const el = await page.waitForSelector("#game-frame[srcdoc]");
  const frame = await el.contentFrame();
  await frame.waitForFunction(() => {
    const canvas = document.getElementById("canvas");
    return canvas?.width > 300 && !document.querySelector("#status-progress")?.getClientRects().length;
  });
  await page.waitForTimeout(2500);
  assert.equal(await frame.evaluate(() => self.origin), "null");
  const bounds = await el.boundingBox();
  async function press(x,y,delay=100) {
    const box = await el.boundingBox();
    await page.mouse.click(box.x + x*box.width, box.y + y*box.height, { delay });
    await page.waitForTimeout(750);
  }
  async function capture(name) {
    if (!output) return;
    fs.mkdirSync(output, {recursive:true});
    await page.screenshot({ path:path.join(output, site.hostname + "-tower-" + name + ".png") });
  }
  // Look for the pink stonework below the orb, away from labels and controls.
  async function visibleTower() {
    const image = await page.screenshot({clip:{
      x:bounds.x + bounds.width*.47, y:bounds.y + bounds.height*.71,
      width:bounds.width*.06, height:bounds.height*.25
    }});
    return page.evaluate(async source => {
      const bitmap = await createImageBitmap(await (await fetch("data:image/png;base64," + source)).blob());
      const { width, height } = bitmap;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const data = ctx.getImageData(0, 0, width, height).data;
      let pink = 0;
      for (let i=0; i<data.length; i+=4) {
        if (data[i]>190 && data[i+1]>88 && data[i+2]>90 && data[i]-data[i+1]>46 && data[i]-data[i+2]>34) pink++;
      }
      return pink / (width * height) > .12;
    }, image.toString("base64"));
  }
  return { page, frame, press, visibleTower, capture };
}

(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"],
    ...(proxy ? {proxy:{server:proxy,bypass:"localhost,127.0.0.1"}} : {})
  });
  try {
    const context = await browser.newContext({ viewport:{width:1140,height:814}, reducedMotion:"reduce" });
    const errors = [];
    const game = await openGame(context, errors);
    await game.capture("start");
    assert.equal(await game.visibleTower(), false);
    // The splash can finish a frame before the game starts accepting input.
    await game.press(.5,.726);
    await game.press(.5,.726);
    await game.capture("begun");
    await game.press(.655,.586);
    await game.press(.655,.586);
    await game.capture("orb");
    await game.press(.5,.79,15700);
    await game.capture("magic");
    await game.press(.505,.552);
    // The build animation can still cover the tower after five seconds on
    // software rendering. Wait for the actual stonework before opening Save.
    await game.page.waitForTimeout(4500);
    for (let i = 0; i < 12 && !await game.visibleTower(); i++) {
      await game.page.waitForTimeout(750);
    }
    await game.page.waitForTimeout(1700);
    await game.capture("built");
    assert.ok(await game.visibleTower(), "Expected a tower before saving");
    const previous = await game.frame.evaluate(() => localStorage.getItem("__turbo_userfs_v1"));
    await game.press(.077,.045);
    await game.press(.122,.325);
    await game.capture("saved");
    await game.page.waitForFunction(({key,previous}) => {
      const saved = JSON.parse(localStorage.getItem(key))?.__turbo_userfs_v1;
      return saved && saved !== previous;
    }, {key:"turbogames:save:" + id,previous}, {timeout:11000});
    const files = await game.frame.evaluate(() => JSON.parse(localStorage.getItem("__turbo_userfs_v1")));
    assert.deepEqual(Object.keys(files), ["game.res","device_settings.res"]);
    await game.page.close();
    const next = await openGame(context, errors);
    await next.page.waitForTimeout(2200);
    await next.capture("restored");
    assert.ok(await next.visibleTower(), "Expected to resume with the same tower");
    assert.deepEqual(errors, []);
    console.log("PASS", site.host, "built first tower, saved progress and settings, resumed in a new page");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
