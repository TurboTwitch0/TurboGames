// Exercise the touch layer with real Chromium fingers and the actual training
// game. Pause/resume must be handled by the game, including a short tap.
const { chromium, devices } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
site.searchParams.set("play", "library-source/html5-games/clsuperliquidsoccer.html");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const out = process.env.TURBO_ARTIFACT_DIR;

async function check(browser) {
  const page = await browser.newPage({ viewport:{width:844,height:390},
    hasTouch:true, isMobile:true, userAgent:devices["Pixel 7"].userAgent });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(75000);
  const capture = async name => {
    if (!out) return;
    fs.mkdirSync(out,{recursive:true});
    await page.screenshot({path:path.join(out, site.hostname + "-soccer-" + name + ".jpg")});
  };
  const cdp = await page.context().newCDPSession(page);
  function touch(type, ...touchPoints) {
    return cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
  }
  await page.goto(site.href, { waitUntil:"domcontentloaded" });
  const el = await page.waitForSelector("#game-frame[srcdoc]");
  const frame = await el.contentFrame();
  const pad = frame.locator("#turbo-pad");
  await pad.waitFor();
  await frame.evaluate(() => {
    window.controlTrace = [];
    for (const type of ["keydown","keyup"]) {
      addEventListener(type, e => controlTrace.push([type,e.key]),true);
    }
  });
  const held = () => frame.evaluate(() => {
    const pressed = new Set();
    for (const [type,key] of controlTrace) {
      if (type === "keydown") pressed.add(key);
      else pressed.delete(key);
    }
    return [...pressed].sort();
  });
  const button = name => pad.getByRole("button",{name,exact:true});
  async function point(locator, id, x=.5, y=.5) {
    const box = await locator.boundingBox();
    return { id, x:box.x + box.width*x, y:box.y + box.height*y };
  }
  await page.waitForTimeout(1800);
  await capture("start");
  const stick = pad.locator("#stick");
  const center = await point(stick,1);
  const right = await point(stick,1,.89);
  const sprint = await point(button("Sprint"),2);
  await touch("touchStart",center);
  await touch("touchMove",right);
  await touch("touchStart",right,sprint);
  await page.waitForTimeout(560);
  assert.deepEqual(await held(),["d","p"]);
  await capture("running");
  await touch("touchMove",await point(stick,1,.17,.85),sprint);
  await page.waitForTimeout(200);
  assert.deepEqual(await held(),["a","p","s"]);
  await touch("touchCancel");
  await page.waitForTimeout(200);
  assert.deepEqual(await held(),[]);
  for (const action of ["Shoot","Pass","Through","Chip pass or slide"]) {
    await button(action).tap();
    await page.waitForTimeout(170);
  }
  assert.deepEqual(await held(),[]);
  const keys = await frame.evaluate(() => controlTrace.filter(([type]) => type === "keydown").map(([,key]) => key));
  for (const key of ["m","j","l","i"]) assert.ok(keys.includes(key),key + " missing");
  await button("Hide controls").tap();
  await stick.waitFor({state:"hidden",timeout:3000});
  await button("Show controls").tap();
  await stick.waitFor({timeout:3000});
  await button("Pause").tap();
  await pad.waitFor({state:"hidden",timeout:5000});
  await page.waitForTimeout(600);
  await capture("paused");
  const resume = await point(el,1,.51,.77);
  await page.touchscreen.tap(resume.x,resume.y);
  await pad.waitFor({timeout:6000});
  await page.waitForTimeout(360);
  await touch("touchStart",right);
  for (const [width,height] of [[375,667],[320,568],[390,844],[568,320],[844,390]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(450);
    if (width === 375) await touch("touchEnd");
    assert.deepEqual(await held(),[],"held key on rotation");
    const dimensions = await pad.evaluate(host => {
      const items = [...host.shadowRoot.querySelectorAll("#stick, button")];
      return { w:innerWidth, h:innerHeight, targets:items.map(item => {
        const {left,top,right,bottom,width,height} = item.getBoundingClientRect();
        return {left,top,right,bottom,width,height};
      }) };
    });
    const {w,h,targets} = dimensions;
    assert.equal(targets.length,8);
    for (const box of targets) {
      assert.ok(box.left >= 0 && box.top >= 0 && box.right <= w && box.bottom <= h);
      assert.ok(box.width >= 44 && box.height >= 44);
      if (h > w) {
        assert.ok(box.bottom <= h/2 - w*9/32 || box.top >= h/2 + w*9/32,
          "A control covers the field " + JSON.stringify({width,height,box}));
      }
    }
    await capture(width);
  }
  assert.deepEqual(errors,[]);
  console.log("PASS", site.hostname, "two fingers, diagonal, cancel, all actions, pause and resume, five phone sizes");
  await page.close();
}
(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"],
    ...(proxy ? {proxy:{server:proxy,bypass:"localhost,127.0.0.1"}} : {})
  });
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
