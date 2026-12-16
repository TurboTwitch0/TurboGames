// Follow the visitor's path through New games, the sandbox and a reload.
// Drive with the keyboard and touchscreen, without altering the simulation.
const assert = require("node:assert/strict");
const { chromium, devices } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const { validLap, dt } = require("../games/arcade/coastline-rally.js");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const output = process.env.TURBO_ARTIFACT_DIR;
const id = "coastline-rally";

async function race(browser, mobile) {
  const page = await browser.newPage({
    ...(mobile ? devices["Pixel 7"] : {}),
    viewport: mobile ? {width:390,height:844} : {width:1140,height:814},
    reducedMotion:"reduce"
  });
  page.setDefaultTimeout(35000);
  const mode = mobile ? "touch" : "keys";
  const errors = [];
  const game = page.frameLocator("#game-frame");
  const use = el => mobile ? el.tap() : el.click();
  const button = name => game.getByRole("button", {name,exact:typeof name === "string"});
  const capture = async name => {
    if (!output) return;
    fs.mkdirSync(output, {recursive:true});
    await page.screenshot({scale:"css", path:path.join(output, site.hostname + "-rally-" + mode + "-" + name + ".png")});
  };
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", req => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== site.origin) errors.push(req.url());
  });
  try {
    const url = new URL(site);
    if (mobile) url.searchParams.set("play", id);
    else url.search = "?view=new&q=coastline";
    await page.goto(url.href,{waitUntil:"domcontentloaded"});
    if (!mobile) {
      const card = page.locator('[data-game-id="coastline-rally"]');
      await card.locator("img").evaluate(img => img.decode());
      await use(card.locator(".card-launch"));
    }
    await button(/Lagoon Loop/).waitFor();
    assert.equal(await game.locator("body").evaluate(el => el.ownerDocument.defaultView.origin), "null");
    assert.equal(new URL(page.url()).searchParams.get("play"), id);
    await capture("menu");
    await use(button(/Lagoon Loop/));
    const stats = game.locator("#stats");
    await stats.getByText("Lagoon Loop").waitFor();
    await capture("grid");
    if (!mobile) {
      await page.keyboard.down("ArrowUp");
      await page.waitForTimeout(2350);
      await page.keyboard.down("ArrowLeft");
      await page.waitForTimeout(420);
      await page.keyboard.up("ArrowLeft");
      await capture("bend");
      await button("Race again").waitFor({timeout:85000});
      await page.keyboard.up("ArrowUp");
      const lap = await stats.evaluate(el => JSON.parse(
        el.ownerDocument.defaultView.localStorage.getItem("coastline-rally:lap-0")));
      assert.ok(validLap(lap));
      const time = (lap.ticks * dt).toFixed(2) + " s";
      assert.ok((await game.locator("#headline").innerText()).includes(time));
      await capture("finish");
      await use(button("Race again"));
      await stats.getByText("PB " + time).waitFor();
      await page.keyboard.down("ArrowUp");
      await page.waitForTimeout(500);
      await page.keyboard.up("ArrowUp");
      await page.waitForTimeout(600);
      await capture("ghost");
      await page.keyboard.press("p");
      await use(button("Menu"));
      await page.reload({waitUntil:"domcontentloaded"});
      await button(/Lagoon Loop/).waitFor();
      assert.ok((await button(/Lagoon Loop/).innerText()).includes(time));
      await use(button(/Lagoon Loop/));
      await stats.getByText("PB " + time).waitFor();
      await capture("reload");
      console.log("PASS", site.hostname, "lap", time, "replay, saved ghost and reload");
    } else {
      const cdp = await page.context().newCDPSession(page);
      const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", {type,touchPoints});
      async function center(name, id) {
        const b = await button(name).boundingBox();
        assert.ok(b && b.width >= 40 && b.height >= 40, name);
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= page.viewportSize().width + 1 &&
          b.y + b.height <= page.viewportSize().height + 1, name + " is clipped");
        return {x: b.x + b.width/2, y:b.y + b.height/2, id};
      }
      for (const [width,height] of [[390,844],[844,390],[568,320],[320,568]]) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(320);
        const go = await center("Gas",1);
        const left = await center("Steer left",2);
        const right = await center("Steer right",2);
        const before = await stats.innerText();
        await send("touchStart",[go]);
        await page.waitForTimeout(510);
        await send("touchStart",[go,left]);
        await game.locator("#tools .held").nth(1).waitFor({timeout:3500});
        await send("touchMove",[go,right]);
        await game.locator("#tools button:nth-child(2).held").waitFor({timeout:3500});
        await capture("race-" + width);
        await send("touchEnd",[]);
        await game.locator("#tools .held").first().waitFor({state:"detached"});
        assert.notEqual(await stats.innerText(), before);
        await use(button("Pause game"));
        await use(button("Menu"));
        await use(button(width === 390 ? /Ember Ridge/ : /Moonlit Pass/));
      }
      console.log("PASS", site.hostname, "three courses and simultaneous gas and steering in four viewports");
    }
    assert.deepEqual(errors, []);
  } catch (error) {
    await capture("error").catch(() => {});
    throw error;
  } finally { await page.close(); }
}
(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage"],
    ...(proxy ? {proxy:{server:proxy,bypass:"localhost,127.0.0.1"}} : {})
  });
  try {
    await race(browser,true);
    await race(browser,false);
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode=1;});
