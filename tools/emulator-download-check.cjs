/* Real multi-part cartridge and arcade archive loads, plus an unavailable link.
   The final failure exercise is local only and deliberately returns a 404. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const game = source => {
  const url = new URL(site);
  url.searchParams.set("play", "library-source/emulated/" + source + ".html");
  return url.href;
};

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    for (const [source,kind] of [
      ["n64/clfzerox","console"], ["arcade/clhyperstreetfighter2","arcade"],
      ["clfamidash1.2.8album","album"], ["nes/clfamidashAlbum1.2.8","album"], ["arcade/clgalaga88","classic"]
    ]) {
      await page.goto(game(source),{waitUntil:"domcontentloaded"});
      const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
      const play = frame.locator("#startButton");
      await frame.waitForFunction(()=>document.readyState==="complete");
      if (await play.count()) await play.tap();
      await frame.waitForFunction(()=>Boolean(window.EJS_emulator?.started),null,{timeout:60000});
      await frame.locator("canvas.ejs_canvas").waitFor();
      await frame.locator(".ejs_virtualGamepad_button.b_start").waitFor();
      const info = await frame.evaluate(()=>{
        const parts = performance.getEntriesByType("resource")
          .filter(entry=>/\.part\d+$/.test(entry.name))
          .map(entry=>[entry.startTime,entry.responseEnd]);
        return { parts, type:EJS_gameUrl instanceof File ? EJS_gameUrl.type : typeof EJS_gameUrl,
          path:EJS_pathtodata, sync:EJS_defaultOptions.vsync, touch:EJS_defaultOptions["virtual-gamepad"],
          origin:self.origin };
      });
      assert.equal(info.origin,"null");
      assert.equal(info.touch,"enabled");
      if (kind==="arcade" || kind==="console") {
        assert.ok(info.parts.length>=2);
        assert.ok(info.parts[1][0]<info.parts[0][1],"Downloads should overlap in a fresh profile");
        assert.equal(info.type,kind==="arcade" ? "application/zip" : "string");
      }
      if (kind==="arcade") assert.equal(info.sync,"disabled");
      if (kind==="album") assert.match(info.path,/bubblfan\/emu@master\/$/);
      await page.waitForTimeout(580);
      assert.deepEqual(errors,[]);
      console.log(source,"started with virtual controls",info.parts.length,"parts");
    }
    const unavailableInfo = await page.evaluate(() => {
      const item = window.TURBO_CATALOG.find(entry => entry.sourceStatus === "unavailable");
      return item ? { id: item.id, source: item.source } : null;
    });
    assert.ok(unavailableInfo, "The catalog must keep a known unavailable title");
    const requests = [];
    page.on("request",req=>requests.push(req.url()));
    const unavailableUrl = new URL(site);
    unavailableUrl.searchParams.set("play", unavailableInfo.id);
    await page.goto(unavailableUrl.href,{waitUntil:"domcontentloaded"});
    await page.waitForSelector("#player-recovery:not([hidden])");
    assert.match(await page.locator("#recovery-description").textContent(),/required game file|original game files were removed/i);
    assert.equal(requests.some(url=>decodeURIComponent(new URL(url).pathname).includes(unavailableInfo.source)),false);
    assert.equal(await page.locator("#retry-game").isVisible(),false);
    console.log("Missing file explanation passed");
    if (["localhost","127.0.0.1"].includes(site.hostname)) {
      const retryPage = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      retryPage.on("pageerror",e=>errors.push(e.message));
      const part = /\.part\d+$/;
      await retryPage.route(part,route=>route.fulfill({status:404,body:"missing",headers:{"access-control-allow-origin":"*"}}));
      await retryPage.goto(game("n64/clfzerox"),{waitUntil:"domcontentloaded"});
      const retryFrame = await (await retryPage.waitForSelector("#game-frame[srcdoc]")).contentFrame();
      const retry = retryFrame.getByRole("button",{name:"Retry download"});
      await retry.waitFor({timeout:8000});
      assert.equal(await retryFrame.locator("canvas").count(),0);
      await retryPage.unroute(part);
      await retry.tap();
      await retryFrame.waitForFunction(()=>Boolean(window.EJS_emulator?.started),null,{timeout:45000});
      assert.equal(await retryFrame.locator(".emulator-download").count(),0);
      assert.deepEqual(errors,[]);
      console.log("Aborted the partial download and started the same game after a successful retry");
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
