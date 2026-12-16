// Unlock and build a workshop, then enter the same game in a new tab. All
// progress comes from taps or clicks in an empty, temporary browser profile.
const assert = require("node:assert/strict");
const { chromium, devices } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const phone = process.argv.includes("--phone");
const out = process.env.TURBO_ARTIFACT_DIR;
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const id = "library-source/html5-games/clplanetlife.html";
site.searchParams.set("play", id);

(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage"],
    ...(proxy ? { proxy:{server:proxy, bypass:"localhost,127.0.0.1"} } : {})
  });
  try {
    const context = await browser.newContext(phone ? {
      viewport:{width:390, height:844}, isMobile:true, hasTouch:true, userAgent:devices["Pixel 7"].userAgent
    } : {viewport:{width:1140, height:814}});
    const errors = [];
    let page, frame;
    const capture = async name => {
      if (!out || page.isClosed()) return;
      fs.mkdirSync(out, {recursive:true});
      const label = phone ? "phone" : "desktop";
      await page.screenshot({path:path.join(out, site.hostname + "-planet-" + label + "-" + name + ".jpg")});
    };
    async function open() {
      page = await context.newPage();
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(site.href, { waitUntil:"domcontentloaded" });
      const el = await page.waitForSelector("#game-frame[srcdoc]");
      frame = await el.contentFrame();
      await frame.waitForFunction(() => document.querySelector("#gameDiv")?.offsetWidth > 0);
      assert.equal(await frame.evaluate(() => self.origin), "null");
      assert.equal(frame.childFrames().length, 0);
    }
    const press = locator => phone ? locator.tap() : locator.click();
    const option = name => press(frame.locator("#buttons > div").filter({hasText:name}));
    try {
      await open();
      await frame.locator("#buttons").getByText("Hello?").waitFor();
      assert.equal(await frame.evaluate(() => typeof window.translations), "object");
      await capture("start");
      for (const name of ["Hello?", "No", "Yes", ":(", ":)", "Yes!", "Your surface"]) await option(name);
      // Price checks run once per second, even before the workshop is available.
      await page.waitForTimeout(2150);
      assert.deepEqual(errors, []);
      for (const name of ["Space", "Explore", "Asteroid", "Talk to the robot", "Take Burger with you",
        "Ok!", "Your surface", "Talk to Burger", "Chop wood", "Ok!", "Back"]) await option(name);
      const build = frame.locator("#workshopBut");
      await build.waitFor();
      assert.equal(await build.isDisabled(), true);
      if (phone) {
        const box = await page.locator("#game-frame").boundingBox();
        const cdp = await context.newCDPSession(page);
        for (let i = 0; i <= 12; i++) {
          await cdp.send("Input.dispatchTouchEvent", {
            type:i ? "touchMove" : "touchStart",
            touchPoints:[{x:box.x + box.width*.6, y:box.y + box.height*(.75-i*.04)}]
          });
          await page.waitForTimeout(25);
        }
        await cdp.send("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]});
        await frame.waitForFunction(() => document.querySelector("#workshopBut").getBoundingClientRect().bottom <= innerHeight);
        assert.ok(await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await capture("locked");
      await frame.waitForFunction(() => state.wood >= 20 && !document.querySelector("#workshopBut").disabled);
      await press(build);
      await frame.waitForFunction(() => state.workshopPrice[4] && decodeState(localStorage.getItem("state")).workshopPrice[4]);
      await page.waitForFunction(key => {
        const save = JSON.parse(localStorage.getItem(key) || "{}").state;
        return save && JSON.parse(atob(save)).workshopPrice[4];
      }, "turbogames:save:" + id);
      await capture("built");
      await page.close();
      await open();
      await option("Continue");
      await option("Your surface");
      await frame.locator("#buttons").getByText("Workshop", {exact:true}).waitFor();
      assert.deepEqual(await frame.evaluate(() => [state.pickedRobot, state.woodPS, state.workshopPrice[4]]),
        [true, 1, true]);
      const count = await frame.evaluate(() => state.wood);
      await frame.waitForFunction(n => state.wood > n, count);
      await capture("resumed");
      assert.deepEqual(errors, []);
      console.log("PASS Planet Life", phone ? "touch" : "mouse", "workshop, new tab, Continue and wood production");
    } catch (error) {
      console.error(errors, await frame?.evaluate(() => document.body.innerText.slice(-280)));
      await capture("failed");
      throw error;
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
