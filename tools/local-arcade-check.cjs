/* Exercise local arcade games through the real catalog and isolated player. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
site.searchParams.set("view","new");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    const small = { width: 390, height: 844 };
    const page = await browser.newPage({ viewport:small, hasTouch:true, isMobile:true, reducedMotion:"reduce" });
    const cdp = await page.context().newCDPSession(page);
    const errors = [], remote = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("request", req => {
      if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== site.origin) remote.push(req.url());
    });
    await page.goto(site.href, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-category="new"][aria-pressed="true"]');
    const games = await page.locator("#game-grid .game-card").evaluateAll(list => list.map(el => el.dataset.gameId));
    for (const id of ["realmz-io","glow-circuit","skyline-sprint","pulsar-hockey","pocket-putt"]) assert.ok(games.includes(id), id);
    const frame = page.frameLocator("#game-frame");
    const click = name => frame.getByRole("button", { name, exact:true }).tap();
    const close = async () => {
      await page.locator("#close-dialog").tap();
      await page.locator("#game-dialog").waitFor({state:"hidden"});
      // A real session can earn a level-up card. Close it like a player would.
      const levelUp = page.locator("#tg-levelup");
      await page.waitForTimeout(80);
      if (await levelUp.count()) {
        await page.locator("#tg-levelup-close").tap();
        await levelUp.waitFor({state:"detached"});
      }
      assert.equal(new URL(page.url()).searchParams.get("view"), "new");
    };
    const start = async (title,button) => {
      await page.getByRole("button", {name:"Open "+title,exact:true}).tap();
      await frame.locator("#headline").waitFor();
      assert.equal(await frame.locator("#headline").textContent(), title);
      assert.equal(await frame.locator("#game").evaluate(() => self.origin), "null");
      await click(button);
      await frame.locator("#overlay").waitFor({state:"hidden"});
    };
    const touch = async (type,points) => {
      const box = await frame.locator("#game").boundingBox();
      const touchPoints = points.map(([x,y],id) => ({x:box.x+x*box.width, y:box.y+y*box.height, id}));
      await cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    };
    const hud = () => frame.locator("#stats span").allTextContents();

    await start("Stack Shift", "Endless");
    await page.waitForTimeout(850);
    await touch("touchStart", [[.5,.5]]);
    await touch("touchEnd", []);
    assert.equal((await hud())[0], "Floor 1");
    await page.waitForFunction(() =>
      JSON.parse(JSON.parse(localStorage.getItem("turbogames:save:stack-shift") || "{}")["stack-shift:run-normal"] || "{}")?.score === 1);
    await close();
    await start("Stack Shift", "Continue · 1");
    assert.equal((await hud())[2], "Best 1");
    await click("Pause game");
    await click("Restart");
    assert.equal((await hud())[0], "Floor 0");
    await close();
    console.log("Stack Shift passed touch placement, endless save, resume, best height and restart");

    await start("Glow Circuit","Play level 1");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Space");
    assert.equal((await hud())[1], "8/9 lit");
    await click("Undo");
    assert.equal((await hud())[1], "7/9 lit");
    await page.keyboard.press("Space");
    await page.waitForFunction(() =>
      JSON.parse(JSON.parse(localStorage.getItem("turbogames:save:glow-circuit") || "{}")["glow-circuit:current"] || "{}").moves===1);
    await close();
    await start("Glow Circuit","Resume level 1");
    assert.equal((await hud())[1], "8/9 lit");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await click("Next level");
    assert.equal((await hud())[0],"Level 2");
    await click("Hint");
    assert.match((await hud())[1],/Turn ×/);
    await close();
    console.log("Glow Circuit passed undo, persisted resume, solve, next level and hint");

    await start("Pocket Putt", "Play Mint Coast");
    await touch("touchStart", [[.35,.36]]);
    await touch("touchMove", [[.47,.40]]);
    await touch("touchEnd", []);
    await click("Undo");
    assert.equal((await hud())[1], "0 shots");
    await page.keyboard.press("Space");
    await click("Next hole");
    assert.equal((await hud())[0], "Hole 2/6");
    await click("Line up");
    await page.keyboard.press("Space");
    await page.waitForFunction(() =>
      JSON.parse(JSON.parse(localStorage.getItem("turbogames:save:pocket-putt") || "{}")["pocket-putt:round"] || "{}").stops?.length === 2);
    await page.setViewportSize({ width: 844, height: 390 });
    assert.equal((await hud())[1], "1 shot");
    await close();
    await page.setViewportSize(small);
    await start("Pocket Putt", "Resume hole 2");
    assert.equal((await hud())[1], "1 shot");
    await frame.getByRole("button", {name:/^Putt /}).tap();
    await click("Next hole");
    assert.equal((await hud())[0], "Hole 3/6");
    await close();
    console.log("Pocket Putt passed touch drag, undo, two holes, rotation and mid-hole resume");

    await start("Skyline Sprint","Race");
    await touch("touchStart",[[.77,.67],[.85,.93]]);
    await page.waitForTimeout(1380);
    await touch("touchEnd",[]);
    const [speed,,left] = await hud();
    assert.ok(parseInt(speed)>150,"Boost should accelerate faster than normal");
    assert.ok(parseInt(left)<3280);
    await click("Pause game");
    const stopped = await hud();
    await page.waitForTimeout(250);
    assert.deepEqual(await hud(),stopped);
    await click("Resume");
    await page.keyboard.press("p");
    await click("Menu");
    await click("Route · Marina ›");
    await close();
    await start("Skyline Sprint","Race");
    assert.ok(parseInt((await hud())[2])>3800,"Route selection persisted");
    await close();
    console.log("Skyline Sprint passed touch boost, pause, resume and route persistence");

    await start("Pulsar Hockey","2 players");
    const paddles = async () => frame.locator("#game").evaluate(canvas => {
      const ctx = canvas.getContext("2d");
      const w=canvas.width, h=canvas.height;
      const pixels=ctx.getImageData(0,0,w,h).data;
      const xs=[0,0], counts=[0,0];
      for (let j=0;j<pixels.length;j+=4) {
        const x=(j/4)%w;
        if (x<w*.1 || x>w*.9) continue;
        const top = j<2*w*h;
        const pink = pixels[j]>225 && pixels[j+1]<120 && pixels[j+2]>120;
        const cyan = pixels[j]<131 && pixels[j+1]>210 && pixels[j+2]>200;
        if (top ? pink : cyan) { xs[top?0:1]+=x; counts[top?0:1]++; }
      }
      return xs.map((sum,i)=>sum/counts[i]/w);
    });
    await touch("touchStart",[[.5,.8],[.5,.2]]);
    await touch("touchMove",[[.24,.66],[.78,.34]]);
    await page.waitForTimeout(440);
    const first=await paddles();
    await touch("touchMove",[[.73,.75],[.21,.28]]);
    await page.waitForTimeout(440);
    const second=await paddles();
    await touch("touchEnd",[]);
    assert.ok(first[0]>second[0]+.15 && first[1]<second[1]-.15,"Both strikers changed sides");
    await page.setViewportSize({width:844,height:390});
    await click("Pause game");
    await click("Resume");
    await page.locator("#fullscreen-button").tap();
    await page.waitForFunction(()=>Boolean(document.fullscreenElement));
    await page.locator("#fullscreen-button").tap();
    await page.waitForFunction(()=>!document.fullscreenElement);
    await page.setViewportSize({width:320,height:568});
    assert.equal(await frame.locator("body").evaluate(body=>body.scrollWidth),await frame.locator("body").evaluate(()=>innerWidth));
    await close();
    console.log("Pulsar Hockey passed two-finger play, rotation, fullscreen and 320px fit");
    assert.deepEqual(errors,[]);
    assert.deepEqual(remote,[],"Local game sessions should not request remote assets");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
