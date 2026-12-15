// Exercise real two-finger controls, stage completion and progress through the site player.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const artifacts = process.env.TURBO_ARTIFACT_DIR;

async function check(browser, touch) {
  const page = await browser.newPage(touch ? {
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: devices["Pixel 7"].userAgent
  } : { viewport: { width: 1140, height: 814 } });
  const label = touch ? "touch" : "keys";
  const capture = name => artifacts && page.screenshot({ path: path.join(artifacts, "luma-" + label + "-" + name + ".png") });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== site.origin) errors.push(r.url());
  });
  const tap = el => touch ? el.tap() : el.click();
  const game = page.frameLocator("#game-frame");
  const button = name => game.getByRole("button", { name, exact: true });
  const text = selector => game.locator(selector).innerText();
  try {
    const url = new URL(site);
    if (touch) url.search = "?view=new&q=luma";
    else url.search = "?play=luma-relay";
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    if (touch) {
      const card = page.locator('[data-game-id="luma-relay"]');
      await card.locator("img").waitFor({state: "visible"});
      await card.locator("img").evaluate(img => img.decode());
      await capture("card");
      await tap(card.locator(".card-launch"));
    }
    await button("2 players").waitFor();
    const frame = await (await page.locator("#game-frame").elementHandle()).contentFrame();
    assert.equal(await frame.evaluate(() => self.origin), "null");
    await capture("start");
    await tap(button("2 players"));
    await page.waitForTimeout(300);
    await capture("first");
    const canvas = await game.locator("#game").boundingBox();
    const r = Math.max(21.5, Math.min(33, canvas.width * .078, canvas.height * .128));
    const gap = 2 * r + 7;
    const y = canvas.y + canvas.height - r - Math.max(7, Math.min(canvas.width, canvas.height) * .04);
    const forward = [
      { x: canvas.x + 1.5 * gap + 7, y, id: 11 },
      { x: canvas.x + canvas.width - 1.5 * gap - 7, y, id: 12 }
    ];
    const jump = { x: canvas.x + gap + 7, y: y - gap, id: 13 };
    const cdp = await page.context().newCDPSession(page);
    const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const until = ms => frame.waitForFunction(target => {
      const [m, s] = document.querySelector("#stats").lastChild.textContent.split(":");
      return (60 * Number(m) + Number(s)) * 1000 >= target;
    }, ms, { timeout: 7000 });
    if (touch) await send("touchStart", forward);
    else { await page.keyboard.down("d"); await page.keyboard.down("ArrowLeft"); }
    await until(400);
    assert.match(await text("#stats"), /2 \/ 3/);
    if (touch) await send("touchStart", [...forward, jump]);
    else await page.keyboard.press("w");
    await button("Next stage").waitFor({ timeout: 7000 });
    if (touch) await send("touchEnd", []);
    else { await page.keyboard.up("d"); await page.keyboard.up("ArrowLeft"); }
    await capture("finish");
    assert.match(await text("#info"), /New best/);
    await tap(button("Next stage"));
    await tap(button("Controls and stage hint"));
    assert.equal(await text("#headline"), "The ravine");
    await tap(button("Resume"));
    await tap(button("Pause game"));
    await tap(button("Resume"));
    await tap(page.locator("#reload-game"));
    await button("Solo").waitFor();
    assert.match(await text("#kicker"), /02/);
    await tap(button("Stages"));
    assert.match(await text(".map:first-child"), /✓/);
    if (touch) {
      for (const [width, height] of [[320, 568], [568, 320]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(240);
        await capture("stages-" + width);
        assert.equal(await game.locator("#overlay").evaluate(e => e.scrollHeight - e.clientHeight), 0);
        assert.equal(await game.locator("#actions").evaluate(e => e.scrollWidth - e.clientWidth), 0);
      }
    }
    await tap(game.locator(".map").last());
    await capture("selected");
    await tap(button("Solo"));
    if (touch) {
      for (const [width, height] of [[320, 568], [568, 320], [844, 390], [390, 844]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(280);
        await capture("stage15-" + width);
        assert.ok(await button("Pause game").isVisible());
      }
    }
    await page.keyboard.press("e");
    assert.match(await text("#status"), /Luna selected/);
    await page.keyboard.press("Escape");
    await page.locator("#game-dialog").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:recent"))[0]), "luma-relay");
    assert.deepEqual(errors, []);
    console.log("PASS", site.host, label, "both pilots, three sparks, result, stage two, hints, pause, save and Escape");
  } catch (e) {
    await capture("error");
    console.error(label, errors, await text("#stats").catch(() => ""));
    throw e;
  } finally { await page.close(); }
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try { await check(browser, true); await check(browser, false); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
