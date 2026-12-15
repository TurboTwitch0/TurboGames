// Exercise a full song in the catalog, including live keyboard and touch input.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
site.searchParams.set("view", "new");
const output = process.env.TURBO_ARTIFACT_DIR;

async function run(browser, width, height, touch) {
  const page = await browser.newPage({viewport: {width, height}, hasTouch: touch, isMobile: touch});
  const failed = [];
  page.on("pageerror", error => failed.push(error.message));
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.origin !== site.origin) failed.push(request.url());
  });
  // Observe audio and mark the start gesture without changing game time.
  await page.addInitScript(() => {
    window.played = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      if (this.context.state === "running") played++;
      return start.apply(this, args);
    };
    document.addEventListener("click", event => {
      if (event.target.textContent === "Play Low Tide") window.startTime = performance.now();
    }, true);
  });
  const frame = page.frameLocator("#game-frame");
  const hud = () => frame.locator("#stats span").allTextContents();
  const click = locator => touch ? locator.tap() : locator.click();
  const choose = label => click(frame.getByRole("button", { name: label, exact: true }));
  const snap = async suffix => {
    if (!output) return;
    fs.mkdirSync(output, {recursive: true});
    await page.screenshot({ path: path.join(output, site.host.replace(":", "-") + "-beat-" + width + "-" + suffix + ".jpg") });
  };
  async function open() {
    await click(page.getByRole("button", { name: "Open Beat Harbor", exact: true }));
    await frame.locator("#headline").waitFor();
    assert.equal(await frame.locator("#game").evaluate(() => self.origin), "null");
  }
  async function fits() {
    const height = await frame.locator("#overlay").evaluate(el => el.scrollHeight - el.clientHeight);
    assert.ok(height < 2, "Panel overflows the " + width + "px screen by " + height);
  }
  try {
    await page.goto(site.href, {waitUntil:"domcontentloaded"});
    await open();
    await fits();
    await choose("Songs");
    await fits();
    await snap("songs");
    await choose("Glass Ferry · Medium");
    assert.equal((await hud())[1], "116 BPM");
    await choose("Songs");
    await choose("Low Tide · Easy");
    await choose("Timing");
    await fits();
    await choose("Later");
    assert.equal(await frame.locator("#headline").textContent(), "+30 ms");
    await choose("Reset");
    await choose("Done");
    await choose("Play Low Tide");
    const canvas = frame.locator("#game");
    const box = await canvas.boundingBox();
    const span = Math.min(box.width * .96, Math.max(box.height * 1.16, 310));
    const start = performance.now() - await canvas.evaluate(() => performance.now() - window.startTime);
    const waitForBeat = n => page.waitForTimeout(Math.max(0, start + 2500 + n * 625 - performance.now()));
    for (let i = 0; i < 4; i++) {
      await waitForBeat(i);
      if (touch) await page.touchscreen.tap(box.x + box.width / 2 + span * (i - 1.5) / 4, box.y + box.height - 15);
      else await page.keyboard.press(["d", "f", "ArrowUp", "k"][i]);
    }
    const score = parseInt((await hud())[0]);
    assert.ok(score >= 260, "Input score " + score);
    assert.ok(await canvas.evaluate(() => window.played > 16), "No live music");
    await snap("keys");
    if (!touch) {
      await waitForBeat(20);
      await page.keyboard.down("d");
      await waitForBeat(21);
      await page.keyboard.up("d");
      assert.ok(parseInt((await hud())[0]) > score, "Hold did not score");
    }
    await choose("Mute sound");
    assert.equal(await frame.locator("#audio").getAttribute("aria-pressed"), "false");
    await choose("Turn on sound");
    await choose("Pause game");
    assert.equal(await frame.locator("#headline").textContent(), "Paused");
    await fits();
    await choose("Resume");
    await frame.locator("#overlay").waitFor({state: "hidden"});
    if (!touch) {
      await frame.getByRole("button", { name: "Replay" }).waitFor({timeout: 27000});
      const final = (await hud())[0];
      assert.match(await frame.locator("#info").innerText(), /of 38 notes/);
      await snap("finish");
      await choose("Replay");
      assert.equal((await hud())[0], "0 pts");
      await choose("Pause game");
      await choose("Menu");
      await click(page.locator("#close-dialog"));
      await page.locator("#game-dialog").waitFor({ state: "hidden" });
      await page.reload({waitUntil: "domcontentloaded"});
      await open();
      assert.equal((await hud())[2], "Best " + parseInt(final));
      console.log("PASS complete Low Tide, replay and best score after reload", final);
    }
    await click(page.locator("#close-dialog"));
    await page.locator("#game-dialog").waitFor({state: "hidden"});
    assert.deepEqual(failed, []);
    console.log("PASS", site.host, width, height, touch ? "touch" : "keyboard", score, "points in first four beats");
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXE || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    ...(proxy ? {proxy: {server: proxy, bypass: "localhost,127.0.0.1"}} : {})
  });
  try {
    await run(browser, 320, 568, true);
    await run(browser, 568, 320, true);
    await run(browser, 1170, 820, false);
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
