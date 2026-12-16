// Drive the phone player with real touchscreen input. Use a clean context for
// each game so a previous save cannot skip the introduction.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const base = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const out = process.env.TURBO_ARTIFACT_DIR;

async function check(browser, slug) {
  const page = await browser.newPage({ isMobile:true, hasTouch:true, userAgent:devices["Pixel 7"].userAgent, viewport:{width:844, height:390} });
  const url = new URL(base);
  url.searchParams.set("play", "library-source/html5-games/" + slug + ".html");
  const errors = [], parts = [];
  const capture = async name => {
    if (!out) return;
    fs.mkdirSync(out, {recursive:true});
    await page.screenshot({path:path.join(out,[url.hostname,slug,name].join("-")+".jpg")});
  };
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", r => {
    if (/resources\.zip\.part\d+$/.test(r.url())) parts.push([r.method(), r.url()]);
  });
  page.on("console", m => {
    if (m.text().includes("TurboGames could not open a game file")) errors.push(m.text());
  });

  try {
    const start = Date.now();
    await page.goto(url.href,{waitUntil:"domcontentloaded"});
    const host = page.locator(".canvas-player #game-frame");
    const frame = await (await host.elementHandle()).contentFrame();
    await frame.waitForFunction(() => document.querySelector("#progress-container")?.hidden,
      null, {timeout:75000});
    console.log(slug, "runtime", Date.now()-start, "ms,", parts.length, "initial requests");
    assert.equal(await frame.evaluate(() => self.origin), "null");
    assert(!parts.some(([method]) => method === "HEAD"));
    const session = await page.context().newCDPSession(page);
    const gesture = async (locator, x, y, hold = 100, dy = 0) => {
      const box = await locator.boundingBox();
      const point = {x:box.x + x*box.width, y:box.y + y*box.height};
      const send = (type, points) => session.send("Input.dispatchTouchEvent", {type,touchPoints:points});
      await send("touchStart",[point]);
      await page.waitForTimeout(90);
      if (dy) {
        for (let i=1; i<=8; i++) {
          await page.waitForTimeout(28);
          await send("touchMove",[{x:point.x, y:point.y + dy*box.height*i/8}]);
        }
      }
      await page.waitForTimeout(hold);
      await send("touchEnd",[]);
    };
    const key = name => page.locator('.canvas-keys button[data-key="' + name + '"]');
    const toggle = page.locator(".canvas-keys #toggle");
    const fullscreen = page.locator("#fullscreen-button");
    const focused = () => page.waitForFunction(() => document.activeElement.id === "game-frame", null, {timeout:4000});
    const saved = key => frame.evaluate(name => localStorage.getItem(name), key);
    // Sample the actual scene. The loader, menu and playable frames all
    // share one canvas, so a visible canvas alone cannot verify progress.
    const scene = async (name, timeout = 75000) => {
      await frame.waitForFunction(name => {
        const small = document.createElement("canvas");
        small.width=128;
        small.height=96;
        const ctx = small.getContext("2d");
        ctx.drawImage(document.getElementById("MMFCanvas"),0,0,128,96);
        const data = ctx.getImageData(0,0,128,96).data;
        let red=0, yellow=0, blue=0, grey=0;
        for (let i=0; i<data.length; i+=4) {
          const [r,g,b] = [data[i],data[i+1],data[i+2]];
          if (r>65 && r>2*g && r>2*b) red++;
          if (r>55 && g>39 && b<55) yellow++;
          if (b>23 && b>r*1.18) blue++;
          if (r>60 && g>60 && b>60) grey++;
        }
        return {
          warning:red>85 && red<1400 && blue<100,
          title:red>1800,
          dialogue:yellow>25 && red<50 && blue<1600,
          minigame:blue>1800 && yellow>50 && grey>840,
          bedroom:blue>1800 && yellow<50 && grey>90,
          menu:red>600 && grey>15 && blue<600,
          instructions:red>1800 && grey<25,
          office:red<180 && blue>980 && grey>20 && grey<260,
          cameras:grey>450 && blue>1200
        }[name];
      }, name, {timeout, polling:350});
      console.log(slug,name,Date.now()-start,"ms");
    };

    if (slug === "clFNAF4") {
      const dimensions = await host.boundingBox();
      assert(Math.abs(dimensions.width/dimensions.height - 4/3)<0.01);
      assert.equal(await frame.evaluate(() => innerWidth),1024);
      await scene("warning");
      assert(parts.length < 18, "warning should not require the entire archive");
      await toggle.tap();
      assert(!await key("Enter").isVisible());
      await toggle.tap();
      await page.locator("#save-active-game").focus();
      await key("Enter").tap();
      await focused();
      await scene("title");
      await page.waitForTimeout(4200);
      await capture("title");
      await page.waitForTimeout(420);
      await gesture(host,.505,.502,220);
      await focused();
      await scene("dialogue",45000);
      await page.waitForTimeout(1300);
      // Wait for the room itself. Slower devices can still be drawing
      // the first line of dialogue when the initial Enter arrives.
      for (let i=0; i<10; i++) {
        await key("Enter").tap();
        try {
          await scene("minigame",2400);
          break;
        } catch (error) {
          if (i === 9 || error.name !== "TimeoutError") throw error;
        }
      }
      await page.waitForTimeout(1150);
      await capture("minigame");
      await gesture(key("d"),.5,.5,800);
      await gesture(key("a"),.5,.5,900);
      await gesture(key("w"),.5,.5,2300);
      await page.waitForTimeout(10000);
      await fullscreen.tap();
      await page.waitForSelector('#fullscreen-button[aria-pressed="true"]');
      await focused();
      await key("Enter").tap();
      await frame.waitForFunction(() => localStorage.getItem("fn4")?.includes("scene=1"),null,{timeout:12000});
      await fullscreen.tap();
      await page.waitForSelector('#fullscreen-button[aria-pressed="false"]');
      await focused();
      await scene("bedroom",105000);
      assert.match(await saved("fn4"),/night=1/);
      await capture("bedroom");
      await gesture(host,.066,.514,190);
      await page.waitForTimeout(1900);
      await gesture(key("Control"),.5,.5,890);
      await gesture(key("Shift"),.5,.5,890);
      assert.equal(await page.locator(".canvas-keys button.down").count(),0);
      await capture("door");
    } else {
      await scene("menu");
      await page.waitForTimeout(1000);
      await capture("menu");
      await gesture(host,.12,.565,390);
      await scene("instructions",52000);
      await page.waitForTimeout(1500);
      await key("Enter").tap();
      await scene("office",45000);
      assert.match(await saved("TEOD2"),/night=1/);
      await capture("office");
      await page.waitForTimeout(2600);
      await gesture(host,.52,.96,2090,-.21);
      await scene("cameras",15000);
      await capture("cameras");
      await page.waitForTimeout(1450);
      await gesture(host,.52,.96,2090,-.21);
      await scene("office",15000);
    }
    assert.deepEqual(errors,[]);
    await page.locator("#close-dialog").tap();
    await page.waitForSelector(".canvas-player",{state:"detached"});
    console.log("PASS",url.hostname,slug,"phone inputs and Night 1");
  } catch (error) {
    await capture("failed").catch(() => {});
    console.error(slug,errors);
    throw error;
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"],
    ...(proxy ? {proxy:{server:proxy,bypass:"localhost,127.0.0.1"}} : {})
  });
  try {
    const games = process.argv.slice(2);
    for (const slug of games.length ? games : ["clFNAF4","clteod"]) await check(browser,slug);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
