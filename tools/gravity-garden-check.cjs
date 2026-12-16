// Use the same isolated, storage-backed player as a visitor. The retired
// Solar Sandbox stays on its own page until the visitor chooses the new game.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const output = process.env.TURBO_ARTIFACT_DIR;
const oldId = "library-source/html5-games/clsolarsandbox.html";
const save = "turbogames:save:gravity-garden";

async function play(browser, touch) {
  const page = await browser.newPage(touch ? {
    ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1
  } : { viewport: { width: 1140, height: 814 } });
  page.setDefaultTimeout(18000);
  const mode = touch ? "touch" : "keys";
  const errors = [];
  const capture = name => output && page.screenshot({ path: path.join(output, "garden-" + mode + "-" + name + ".png") });
  const game = page.frameLocator("#game-frame");
  const tap = target => touch ? target.tap() : target.click();
  const press = name => tap(game.getByRole("button", { name, exact: true }));
  const visible = heading => game.getByRole("heading", { name: heading, exact: true }).waitFor();
  const stats = () => game.locator("#stats").innerText();
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => {
    const url = new URL(r.url());
    if (url.pathname.endsWith(oldId) || (/^https?:/.test(url.protocol) && url.origin !== site.origin)) errors.push(r.url());
  });
  try {
    const url = new URL(site);
    if (touch) url.searchParams.set("play", oldId);
    else url.search = "?view=new&q=gravity";
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    if (touch) {
      await page.locator("#player-recovery").waitFor();
      assert.match(await page.locator("#recovery-description").innerText(), /ended support/);
      assert.equal(await page.locator("#game-frame").count(), 0);
      await capture("choice");
      await tap(page.getByRole("button", { name: "Try Gravity Garden" }));
    } else {
      const card = page.locator('[data-game-id="gravity-garden"]');
      await card.locator("img").evaluate(img => img.decode());
      await capture("card");
      await tap(card.locator(".card-launch"));
    }
    await visible("Gravity Garden");
    assert.equal(new URL(page.url()).searchParams.get("play"), "gravity-garden");
    assert.equal(await game.locator("body").evaluate(el => el.ownerDocument.defaultView.origin), "null");
    await capture("home");
    await press("Fly missions");
    if (touch) {
      await press("Launch");
      await press("Pause game");
      await visible("Paused");
      await press("Resume");
    } else await page.keyboard.press("Space");
    await page.waitForTimeout(720);
    await capture("flight");
    await visible("Route clear");
    await press("Next mission");
    if (touch) {
      await page.setViewportSize({width: 568, height: 320});
      await page.waitForTimeout(250);
      await capture("landscape");
      for (let i = 0; i < 11; i++) await press("Turn left one degree");
    } else {
      for (let i = 0; i < 11; i++) await page.keyboard.press("ArrowLeft");
    }
    assert.match(await stats(), /270°/);
    assert.match(await stats(), /3 \/ 3/);
    await press("Launch");
    await visible("Route clear");
    await capture("win");
    await press("Map");
    await visible("Mission map");
    assert.equal(await game.locator(".done").count(), 2);
    if (touch) {
      for (const [width, height] of [[568, 320], [320, 568], [390, 844]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(180);
        await capture("map-" + width);
        assert.equal(await game.locator("#overlay").evaluate(el => el.scrollHeight - el.clientHeight), 0);
      }
    }
    await press("Back");
    await press("Sandbox");
    await capture("solar");
    await press("More");
    await press("New system");
    await press("Empty sky");
    const canvas = game.locator("#game");
    const area = await canvas.boundingBox();
    const x = area.x + area.width / 2, y = area.y + area.height / 2;
    const offset = Math.min(area.width, area.height) * .22;
    if (touch) {
      await page.touchscreen.tap(x, y);
      const cdp = await page.context().newCDPSession(page);
      const send = (type, y) => cdp.send("Input.dispatchTouchEvent", { type,
        touchPoints: type === "touchEnd" ? [] : [{ id: 3, x: x + offset, y }]
      });
      await send("touchStart", y);
      await send("touchMove", y - offset * .6);
      await capture("aim");
      await send("touchEnd", y);
    } else {
      await page.mouse.click(x, y);
      await page.keyboard.press("Enter");
    }
    assert.match(await stats(), /2 \/ 20/);
    await press("Undo");
    assert.match(await stats(), /1 \/ 20/);
    if (touch) await page.touchscreen.tap(x + offset, y);
    else await page.mouse.click(x + offset, y);
    await page.waitForFunction(k => {
      const state = JSON.parse(localStorage.getItem(k) || "{}");
      return JSON.parse(state["gravity-garden:system"] || "{}").world?.length === 2 &&
        JSON.parse(state["gravity-garden:flights"] || "[]").filter(Boolean).length === 2;
    }, save);
    await page.reload({ waitUntil: "domcontentloaded" });
    await visible("Gravity Garden");
    await press("My garden");
    assert.match(await stats(), /2 \/ 20/);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:recent"))), ["gravity-garden"]);
    await capture("restored");
    await tap(page.locator("#close-dialog"));
    await page.locator("#game-dialog").waitFor({ state: "hidden" });
    assert.equal(new URL(page.url()).searchParams.has("play"), false);
    assert.deepEqual(errors, []);
    console.log("PASS", site.host, mode, "two routes, add and undo, restored garden, Recent and close");
  } catch (error) {
    await capture("failure");
    console.error(mode, errors.slice(0, 3));
    throw error;
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {})
  });
  try {
    await play(browser, false);
    await play(browser, true);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
