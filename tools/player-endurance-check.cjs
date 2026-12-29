// Two hours on the browser's normal clock, in one tab. Set TURBO_MINUTES
// for a shorter smoke run. No timer or network interception.
const assert = require("node:assert/strict");
const { existsSync, mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { chromium } = require("playwright");
const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const minutes = Number(process.env.TURBO_MINUTES || 120);
assert.ok(Number.isFinite(minutes) && minutes > 0);
const upstream = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const directory = process.env.TURBO_ARTIFACT_DIR || tmpdir();
const file = process.env.TURBO_REPORT_PATH || join(directory, "player-endurance.json");
const helix = "library-source/html5-games/clhelixjump.html";
const rhythm = "library-source/html5-games/clrh.html";
const report = { site: site.origin, minutes, games: [], checks: [], errors: [], passed: false };
const save = () => writeFileSync(file, JSON.stringify(report, null, 2) + "\n");

async function run(browser) {
  mkdirSync(directory, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 834 } });
  const session = await page.context().newCDPSession(page);
  await session.send("Performance.enable");
  const start = performance.now();
  report.started = new Date().toISOString();
  const seconds = () => Math.floor((performance.now() - start) / 1000);
  const note = message => { report.errors.push({ at: seconds(), message }); save(); };
  page.on("crash", () => note("Player crashed"));
  page.on("pageerror", error => note(error.message.slice(0, 250)));
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === site.origin && url.pathname === "/api/proxy" && url.searchParams.has("list")) {
      report.checks.push({ at: seconds(), status: response.status() });
      console.log(seconds(), "gateway", response.status());
      save();
    }
  });
  await page.goto(new URL("?panel=proxies", site).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.TurboProxy?.status().ok);
  await page.locator("label[for=tg-proxy-toggle]").click();
  await page.waitForFunction(() => TurboProxy.routingStatus().active);
  await page.keyboard.press("Escape");
  report.shell = await page.evaluate(() => TurboOfflineCore.SHELL_VERSION);
  const games = await page.evaluate(() => TurboApp.items.filter(item => item.source.includes("/tgo-")).map(item => item.id));
  assert.ok(games.length >= 48);
  games.splice(Math.floor(games.length / 2), 0, rhythm);
  games.unshift(helix);
  games.push(helix);
  const state = () => page.evaluate(() => ({
    active: TurboProxy.routingStatus().active, frames: document.querySelectorAll("#game-frame").length,
    open: TurboApp.isGameOpen(), visible: !document.hidden,
    counts: TurboProxy.state().runtime?.byType, fallbacks: TurboProxy.state().runtime?.fallbacks
  }));
  const interval = minutes * 60000 / (games.length - 1);
  for (const [i, id] of games.entries()) {
    const due = start + i * interval;
    if (performance.now() < due) await page.waitForTimeout(due - performance.now());
    const item = { id, at: seconds() };
    report.games.push(item);
    try {
      const reward = page.locator("#tg-levelup-close");
      if (await reward.isVisible()) await reward.click();
      const before = await state();
      await page.evaluate(id => TurboApp.openItem(TurboApp.findItem(id)), id);
      assert.equal(await reward.count(), 0, "Passport should wait until the player closes");
      const frame = page.frameLocator("#game-frame");
      await page.waitForFunction(() => document.querySelector("#player-loading")?.hidden);
      if (id === helix || id === rhythm) {
        await frame.locator("canvas").first().waitFor({ state: "attached" });
        await page.waitForTimeout(5200);
        const box = await page.locator("#game-frame").boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height * .64);
        await page.keyboard.down("ArrowLeft");
        await page.waitForTimeout(1100);
        await page.keyboard.up("ArrowLeft");
        await page.keyboard.press("Space");
        await page.waitForTimeout(1600);
        await page.screenshot({ path: join(directory, "play-" + i + ".jpg") });
        // Diagnostics are cumulative. Compare each launch's delta with
        // the separate per-game count displayed in the loading panel.
        const after = await state();
        item.counts = Object.fromEntries(Object.entries(after.counts)
          .map(([type, value]) => [type, value - (before.counts?.[type] || 0)]));
        item.fallbacks = after.fallbacks - before.fallbacks;
        assert.equal(item.fallbacks, 0);
        assert.equal(item.counts.script, id === helix ? 2 : 1);
        assert.equal(item.counts.style, id === helix ? 1 : 0);
        const label = await page.locator("#loading-proxy-status").textContent();
        assert.match(label, id === helix ? /Proxied files: 3\b/ : /Proxied files: 1\b/);
      } else {
        const canvas = frame.locator("#tgo-canvas");
        await canvas.waitFor();
        const mode = frame.locator(".tgo-mode-btn").first();
        item.mode = await mode.innerText();
        await mode.press("Enter");
        await frame.locator("#tgo-overlay").waitFor({ state: "hidden", timeout: 4000 });
        const read = () => canvas.evaluate(() => ({
          name: window.ORIGINAL_GAME, time: window.TGO.S.time, paused: window.TGO.S.paused
        }));
        const first = await read();
        assert.ok(id.endsWith("/tgo-" + first.name + ".html"));
        await canvas.click();
        await page.waitForTimeout(1800);
        const played = await read();
        assert.ok(played.time > first.time, "The game clock did not advance");
        await frame.locator("#tgo-restart").click();
        const reset = await read();
        assert.ok(reset.time < played.time && !reset.paused, "Restart did not reset the running round");
        item.advanced = true;
      }
      // During a full run, let games span gateway refreshes and record
      // unexpected closes. Leave the last ten seconds for cleanup.
      const until = i + 1 === games.length ? 0 : due + interval - 10000;
      while (performance.now() < until) {
        await page.waitForTimeout(Math.min(30000, until - performance.now()));
        const sample = await state();
        assert.ok(sample.open && sample.visible && sample.frames === 1, "The active player disappeared");
      }
      item.active = (await state()).active;
      assert.ok(item.active, "Gateway routing did not recover");
      assert.doesNotMatch(await page.locator("#game-dialog").innerText(), /reported a loading error/i);
    } catch (error) {
      item.error = error.message.slice(0, 250);
      note(item.error);
      await page.screenshot({ path: join(directory, "failure-" + i + ".jpg") }).catch(() => {});
    }
    if ((await state()).open) await page.locator("#close-dialog").click();
    await page.waitForFunction(() => !TurboApp.isGameOpen() && !document.querySelector("#game-frame"));
    const { metrics } = await session.send("Performance.getMetrics");
    item.heapMB = Math.round(metrics.find(m => m.name === "JSHeapUsedSize").value / 104857.6) / 10;
    console.log(seconds(), i + 1, id.split("/").pop(), item.error || "PASS", item.heapMB, "MB");
    save();
  }
  report.seconds = seconds();
  assert.ok(report.seconds >= Math.floor(minutes * 60));
  assert.deepEqual(report.errors, []);
  assert.ok(report.checks.every(check => check.status === 200));
  // Gateway metadata expires in five minutes, with a short polling delay.
  const times = [0, ...report.checks.map(check => check.at), report.seconds];
  assert.ok(times.slice(1).every((time, i) => time - times[i] <= 360), "A gateway refresh was missed");
  report.passed = true;
  save();
  console.log("PASS", report.seconds, "real seconds,", games.length, "launches,", report.checks.length, "gateway checks");
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--mute-audio"],
    ...(upstream ? { proxy: { server: upstream, bypass: "localhost,127.0.0.1" } } : {})
  });
  try { await run(browser); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
