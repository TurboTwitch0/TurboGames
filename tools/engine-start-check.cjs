// Real game files in the TurboGames player. Delay the first Jailbreak Obby
// loader when requested to exercise late delivery without replacing any data.
const { chromium, devices } = require("playwright");
const assert = require("node:assert/strict");
const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const usual = ["clgolfbattle", "clngon", "clrollingsky", "clsupitdept", "clLobotomyDash",
  "clredvsblue2", "cljailbreakobbbobob", "clRedBall4"];
const more = ["clmoneyrush", "clluckyblocks", "cl3dash", "cl3dashy", "clLobotemyDash", "clgrannycreepy",
  "clSupremeDuelist2019", "clobby-99-will-lose", "clredvsbluewar", "clskyrace-3d",
  "cluckyblockobbyEUOPHRATESRIVER", "redvbluefix", "clwavedash"];

async function playGolf(page, frame) {
  await frame.waitForFunction(() => window.APP?.assets?.get(25776424)?.loaded && window._menu);
  const assets = await frame.evaluate(() => APP.assets.list().length);
  assert.ok(assets > 500, "Golf Battle registered course assets on Android");
  const canvas = frame.locator("#application-canvas");
  const box = await canvas.boundingBox();
  const x = box.x + box.width / 2;
  await page.waitForTimeout(1800);
  await page.touchscreen.tap(x, box.y + box.height * .82);
  await frame.waitForFunction(() => APP.root.findByName("indicador_bola")?.enabled);
  await page.waitForTimeout(2400);
  const position = () => frame.evaluate(() => {
    const { x, z } = APP.root.findByName("Ball_white").getPosition();
    return [x, z];
  });
  const [x0, z0] = await position();
  const session = await page.context().newCDPSession(page);
  for (let i = 0; i <= 12; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: i === 0 ? "touchStart" : "touchMove",
      touchPoints: [{ x, y: box.y + box.height * (.64 + .26 * i / 12), id: 1 }]
    });
    await page.waitForTimeout(i === 0 ? 95 : 30);
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await frame.waitForFunction(([x0,z0]) => {
    const { x, z } = APP.root.findByName("Ball_white").getPosition();
    return Math.hypot(x - x0, z - z0) > 1;
  }, [x0,z0], { timeout: 6000 });
}

async function check(browser, game) {
  const phone = ["clgolfbattle", "cljailbreakobbbobob"].includes(game);
  const page = await browser.newPage(phone ? {
    ...devices["Pixel 7"], viewport: { width: 844, height: 390 }, deviceScaleFactor: 1
  } : { viewport: { width: 1100, height: 780 } });
  page.setDefaultTimeout(54000);
  const errors = [], parts = [];
  page.on("pageerror", error => errors.push(error.message.slice(0, 120)));
  page.on("dialog", async d => { errors.push(d.message().slice(0,120)); await d.dismiss(); });
  page.on("request", request => {
    const url = new URL(request.url());
    if (/\.(?:unityweb|br)(?:\.part\d+)?$/.test(url.pathname)) parts.push(url.pathname);
  });
  try {
    if (process.env.TURBO_DELAY_LOADER && game === "cljailbreakobbbobob") {
      await page.route("**/*.loader.js", async route => {
        await page.waitForTimeout(5400);
        await route.continue();
      });
    }
    const url = new URL(site);
    url.searchParams.set("play", "library-source/html5-games/" + game + ".html");
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const el = await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]");
    const frame = await el.contentFrame();
    await frame.waitForFunction(() => document.readyState === "complete" && location.href === "about:srcdoc");
    if (game === "clgolfbattle") await playGolf(page, frame);
    else if (game === "clngon") {
      await frame.locator("#start-button").click();
      await frame.waitForFunction(() => !simulation.onTitlePage && !!player?.position);
      const x = await frame.evaluate(() => player.position.x);
      await page.keyboard.down("d");
      await frame.waitForFunction(x => player.position.x > x + 30, x);
      await page.keyboard.up("d");
    } else if (game === "clrollingsky") {
      await frame.waitForFunction(() => window.gameInstance?.Module && !document.querySelector("#build-status"));
      assert.equal(parts.filter(p => p.includes("WebGL.") && p.includes(".part")).length, 5);
      assert.equal(parts.filter(p => p.endsWith(".unityweb")).length, 0);
    } else {
      await frame.waitForFunction(() => {
        const instance = typeof myGameInstance !== "undefined" ? myGameInstance :
          typeof ygGameInstance !== "undefined" ? ygGameInstance : window.unityInstance;
        return instance?.Module && document.querySelector("#unity-canvas")?.width > 300;
      });
      if (game === "clredvsblue2" || game === "redvbluefix") {
        assert.equal(parts.filter(p => p.includes("Final_part")).length, 2);
      }
    }
    await page.waitForTimeout(1000);
    assert.equal(new Set(parts).size, parts.length, "Engine parts requested more than once");
    assert.equal(await frame.evaluate(() => self.origin), "null");
    assert.ok(await page.locator("#player-recovery").isHidden());
    const status = await page.locator("#player-status").textContent();
    if (game === "clwavedash" && /loading error/.test(status)) {
      // The publisher's former host can still report a separate script failure.
      assert.match(status, /loading error from marty-games\.github\.io/);
      console.warn("WARN", game, status);
    } else {
      assert.doesNotMatch(status, /loading error/);
    }
    assert.deepEqual(errors, []);
    console.log("PASS", game, phone ? "Android" : "desktop", parts.length, "Unity assets checked");
  } catch (e) {
    console.error("FAIL", game, e.message.slice(0, 260), errors.slice(0, 2));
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
    const games = process.argv.length > 2 ? process.argv.slice(2) : (process.env.TURBO_CHECK_ALL ? usual.concat(more) : usual);
    for (const game of games) await check(browser, game);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
