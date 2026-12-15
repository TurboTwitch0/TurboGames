// Exercise real game input and persistence inside the isolated site player.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

async function check(browser, name) {
  const page = await browser.newPage({ viewport: { width: 1140, height: 820 } });
  const errors = [];
  const missing = [];
  const id = "library-source/html5-games/" + name + ".html";
  const target = new URL(site);
  target.searchParams.set("play", id);
  page.setDefaultTimeout(45000);
  page.on("pageerror", e => errors.push(e.message.slice(0, 140)));
  page.on("response", response => {
    if (response.status() >= 400) missing.push(new URL(response.url()).pathname.slice(-66));
  });
  page.on("dialog", async dialog => {
    errors.push(dialog.message().slice(0, 140));
    await dialog.dismiss();
  });
  try {
    await page.goto(target.href, {waitUntil: "domcontentloaded"});
    const element = page.locator("#game-frame[srcdoc]");
    const frame = await (await element.elementHandle()).contentFrame();
    assert.equal(await frame.evaluate(() => origin), "null");
    if (name === "clsprunkipyramixed") {
      const ready = () => page.frameLocator("#game-frame").locator("canvas").first().waitFor();
      await ready();
      await frame.waitForFunction(() => window.vm?.runtime.threads.length > 0);
      await page.waitForTimeout(1800);
      const box = await element.boundingBox();
      const point = (x, y) => [box.x + box.width * x, box.y + box.height * y];
      await page.mouse.click(...point(.50, .856), {delay: 130});
      await page.waitForTimeout(800);
      await page.mouse.move(...point(.212, .776));
      await page.mouse.down();
      await page.waitForTimeout(220);
      await page.mouse.move(...point(.198, .433), {steps: 15});
      await page.waitForTimeout(160);
      await page.mouse.up();
      // The first character earns a coin and dismisses the tutorial.
      await page.waitForFunction(key => {
        const save = JSON.parse(localStorage.getItem(key) || "{}");
        return Number(JSON.parse(save["pyramixed:progress"] || "{}").money1) >= 1;
      }, "turbogames:save:" + id, { timeout: 14000 });
      await page.locator("#reload-game").click();
      await page.waitForFunction(() => !!document.querySelector("#game-frame[srcdoc]"));
      const next = await (await element.elementHandle()).contentFrame();
      assert.notEqual(frame, next);
      await next.waitForFunction(() => window.vm?.runtime.threads.length > 0);
      assert.ok(await next.evaluate(() => {
        const progress = JSON.parse(localStorage.getItem("pyramixed:progress"));
        return progress.money1 >= 1 && Number(progress.start) === 1;
      }));
    } else {
      await frame.waitForFunction(() => Boolean(window.unityInstance?.Module));
      await frame.locator("#unity-loading-bar").waitFor({ state: "hidden" });
      const ready = async () => {
        const canvas = frame.locator("#unity-canvas");
        const b = await canvas.boundingBox(), bounds = await element.boundingBox();
        assert.ok(Math.abs(b.width - bounds.width) < 2 && Math.abs(b.height - bounds.height) < 2);
        await frame.waitForFunction(() => {
          const canvas = document.getElementById("unity-canvas");
          return Math.abs(canvas.width - innerWidth) <= 2 && Math.abs(canvas.height - innerHeight) <= 2;
        });
      };
      await ready();
      await page.setViewportSize({width: 844, height: 390});
      await page.waitForTimeout(500);
      await ready();
      assert.equal(await frame.evaluate(() => !!window.unityInstance.Module.ABORT), false);
    }
    assert.deepEqual(errors, []);
    assert.doesNotMatch(await page.locator("#player-status").innerText(), /loading error/i);
    console.log("PASS", site.host, name, "unavailable resources", missing);
  } catch (error) {
    console.error("FAIL", name, errors.slice(0, 2), missing.slice(0, 3));
    throw error;
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
    ...(proxy ? {proxy: {server: proxy, bypass: "localhost,127.0.0.1"}} : {})
  });
  try {
    await check(browser, "clblockcraftshooter");
    await check(browser, "clsprunkipyramixed");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
