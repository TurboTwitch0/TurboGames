/* Exercise the site's real F-Zero X launcher with three tiny test downloads.
   The engine must receive the original file order even after a transfer fails. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
site.searchParams.set("play", "library-source/emulated/n64/clfzerox.html");

async function check(browser, interrupted) {
  const page = await browser.newPage({ viewport: {width:390, height:844}, isMobile:true, hasTouch:true });
  const errors = [];
  const calls = [0, 0, 0];
  const headers = { "Access-Control-Allow-Origin": "*" };
  page.on("pageerror", error => errors.push(error.message));
  // The fixture data cannot run in an emulator. Observe the hand-off without
  // executing loader.js, which can already be preloaded by the game frame.
  await page.addInitScript(() => {
    const append = HTMLBodyElement.prototype.appendChild;
    HTMLBodyElement.prototype.appendChild = function (node) {
      if (node.tagName === "SCRIPT" && node.src === window.EJS_pathtodata + "loader.js") {
        window.handedOff = true;
        return node;
      }
      return append.call(this, node);
    };
  });
  await page.route(/\.part[123]$/, async route => {
    const url = new URL(route.request().url());
    const part = url.pathname.match(/\.part([123])$/);
    const index = Number(part[1]) - 1;
    ++calls[index];
    // Four bounded automatic attempts fail; the completed first and third
    // files stay in memory for the manual Retry download button.
    if (interrupted && index === 1 && calls[index] <= 4) {
      return route.fulfill({headers, status:503, body:"Please retry"});
    }
    if (!interrupted && index === 0 && calls[index] === 1) return route.abort("connectionreset");
    return route.fulfill({headers, contentType:"application/octet-stream", body:["one","two","three"][index]});
  });
  await page.goto(site.href, {waitUntil:"domcontentloaded"});
  const frame = await (await page.waitForSelector("#game-frame[srcdoc]")).contentFrame();
  if (interrupted) {
    const retry = frame.getByRole("button", {name:"Retry download"});
    await retry.waitFor({timeout:9000});
    assert.match(await frame.locator(".emulator-download").textContent(), /2 of 3 files ready/);
    assert.deepEqual(calls, [1,4,1]);
    assert.equal(await frame.evaluate(() => Boolean(window.EJS_gameUrl)), false);
    await retry.tap();
  }
  await frame.waitForFunction(() => window.handedOff && Boolean(window.EJS_gameUrl), null, {timeout:9000});
  assert.equal(await frame.evaluate(async () => (await fetch(EJS_gameUrl)).text()), "onetwothree");
  assert.deepEqual(calls, interrupted ? [1,5,1] : [2,1,1]);
  assert.equal(await frame.locator(".emulator-download").count(), 0);
  assert.equal(await page.locator("#player-recovery").isVisible(), false);
  assert.deepEqual(errors, []);
  console.log(interrupted ? "Retry kept the first and last file" : "Automatic recovery after connection reset", calls);
  await page.close();
}
(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_EXE || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-dev-shm-usage"],
    ...(proxy ? {proxy:{server:proxy, bypass:"localhost,127.0.0.1"}} : {})
  });
  try {
    await check(browser, true);
    await check(browser, false);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
