// A background tab on the real clock. Use TURBO_MINUTES=15, 30 or 120.
// The short launch check still exercises freeze/resume but skips the stale state.
// TURBO_CUT_ON_WAKE=1 TURBO_MINUTES=0.18 checks a short screen lock and
// connection loss during a game, before the last network probe has expired.
// TURBO_TAB_SWITCH=1 leaves timers running and cuts the connection after
// switching to another tab for six seconds, without a freeze or resume.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { chromium } = require("playwright");
const { createBlockProxy } = require("./offline-block-proxy.cjs");
const { testInterface } = require("./offline-interface-check.cjs");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const tabSwitch = process.env.TURBO_TAB_SWITCH === "1";
const minutes = Number(process.env.TURBO_MINUTES || (tabSwitch ? 0.1 : 120));
assert.ok(Number.isFinite(minutes) && minutes > 0 && minutes <= 1440);
const directory = process.env.TURBO_ARTIFACT_DIR || tmpdir();
mkdirSync(directory, { recursive: true });
const report = { site: site.origin, minutes, tabSwitch, checks: [], errors: [], passed: false };
const save = () => writeFileSync(process.env.TURBO_REPORT_PATH || join(directory, "suspension.json"),
  JSON.stringify(report, null, 2) + "\n");
const adapter = testInterface();
const gate = adapter || (tabSwitch || process.env.TURBO_CUT_ON_WAKE === "1" ? createBlockProxy(site) : null);
if (adapter) report.network = adapter.state;

function readGlow() {
  return JSON.parse(TurboGameSaves.read("glow-circuit")["glow-circuit:current"] || "null");
}
async function playGlow(page, resume) {
  await page.evaluate(() => TurboApp.openItem(TurboApp.findItem("glow-circuit")));
  const name = resume ? "Resume level 1" : "Play level 1";
  const game = page.frameLocator("#game-frame");
  const button = game.getByRole("button", { name, exact: true });
  // Chromium can expose a cross-process frame's button before compositing
  // the menu. A click that early can land on the iframe element instead.
  await button.waitFor();
  await page.locator("#player-loading").waitFor({ state: "hidden" });
  await page.screenshot({ path: join(directory, resume ? "glow-menu-return.jpg" : "glow-menu.jpg") });
  await button.click();
  await button.waitFor({ state: "hidden" });
  if (resume) assert.deepEqual(await page.evaluate(readGlow), resume);
  return turnTile(page, resume?.moves || 0);
}
async function turnTile(page, before) {
  const canvas = page.frameLocator("#game-frame").locator("canvas");
  assert.ok(await canvas.evaluate(node => document.hasFocus() && document.activeElement === node),
    "Glow Circuit should receive keyboard input after starting the level");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Space", { delay: 110 });
  await page.waitForFunction(moves =>
    JSON.parse(TurboGameSaves.read("glow-circuit")["glow-circuit:current"] || "null")?.moves > moves,
    before);
  const result = await page.evaluate(readGlow);
  assert.equal(result.moves, before + 1);
  return result;
}
async function checkOfflineWake(page, start, prior) {
  await page.waitForFunction(() => !document.hidden && TurboProxy.routingStatus().state === "offline"
    && document.querySelector("#tg-net-status").dataset.state === "offline", null, { timeout: 15000 });
  report.offlineAfterWakeMs = Math.round(performance.now() - start);
  assert.equal(await page.evaluate(() => navigator.onLine), !adapter);
  assert.equal(await page.evaluate(() => fetch("/index.html", { method: "HEAD", cache: "no-store" })
    .then(r => r.status).catch(() => -1)), -1, "A live request must fail");
  assert.deepEqual(await page.evaluate(readGlow), prior.saved);
  if (adapter) {
    await adapter.inspect();
    const resume = page.frameLocator("#game-frame").getByRole("button", { name: "Resume", exact: true });
    await resume.waitFor();
    await page.screenshot({ path: join(directory, "glow-paused.jpg") });
    await resume.click();
    await resume.waitFor({ state: "hidden" });
    prior.saved = await turnTile(page, prior.saved.moves);
    report.offlineMoves = prior.saved.moves;
  } else {
    report.blocked = gate.state.blockedConnections;
    assert.ok(report.blocked > 0);
  }
  await page.screenshot({ path: join(directory, "glow-offline.jpg") });
  const reconnect = performance.now();
  await gate.unblock();
  await page.waitForFunction(() => TurboProxy.routingStatus().active &&
    document.querySelector("#tg-net-status").dataset.state === "online");
  report.recoveredMs = Math.round(performance.now() - reconnect);
  if (adapter) {
    assert.equal(await page.evaluate(() => navigator.onLine), true);
    assert.deepEqual(adapter.state.events.filter(e => e.trusted).map(e => e.type), ["offline", "online"]);
  }
  assert.equal(await page.locator("#game-frame").evaluate((node, old) => node === old, prior.frame), true);
  assert.deepEqual(await page.evaluate(readGlow), prior.saved);
  await page.screenshot({ path: join(directory, "glow-restored.jpg") });
}

async function exercise(context) {
  const page = context.pages()[0] || await context.newPage();
  if (adapter) {
    await adapter.inspect();
    await adapter.observe(page);
  }
  const session = tabSwitch ? null : await context.newCDPSession(page);
  page.on("pageerror", error => report.errors.push(error.message.slice(0, 200)));
  page.on("crash", () => report.errors.push("Page crashed"));
  page.on("response", response => {
    const url = new URL(response.url());
    if (site.origin === url.origin && url.pathname === "/api/proxy" && url.searchParams.has("list")) {
      report.checks.push({ time: Date.now(), status: response.status() });
      save();
    }
  });
  await page.bringToFront();
  await page.goto(new URL("?panel=proxies", site).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.TurboProxy?.status().ok);
  await page.locator("label[for=tg-proxy-toggle]").click();
  await page.waitForFunction(() => TurboProxy.routingStatus().active);
  await page.keyboard.press("Escape");
  const prior = gate ? { saved: await playGlow(page), frame: await page.locator("#game-frame").elementHandle() } : null;
  if (gate) {
    report.initialMoves = prior.saved.moves;
    await page.screenshot({ path: join(directory, "glow-before.jpg") });
  }
  report.before = await page.evaluate(() => {
    const events = window.turboLifecycleEvents = [];
    let ticks = 0;
    const timer = setInterval(() => ticks++, 500);
    for (const type of ["freeze", "resume", "visibilitychange"]) {
      document.addEventListener(type, () => {
        events.push({ type, at: Date.now(), ticks, hidden: document.hidden, state: TurboProxy.routingStatus().state });
        if (type === "resume" || (type === "visibilitychange" && !document.hidden)) clearInterval(timer);
      }, true);
    }
    return { shell: TurboOfflineCore.SHELL_VERSION, at: TurboProxy.status().at,
      refreshMs: TurboProxyCore.GATEWAY_TTL_MS, staleMs: TurboProxyCore.ROUTING_STALE_MS };
  });
  const foreground = await context.newPage();
  await foreground.bringToFront();
  await page.waitForFunction(() => document.hidden, null, { polling: 100, timeout: 8000 });
  if (session) await session.send("Page.setWebLifecycleState", { state: "frozen" });
  report.started = new Date().toISOString();
  save();
  console.log(tabSwitch ? "Hidden" : "Frozen", site.host, minutes, "minutes", report.started, report.before);
  const start = performance.now();
  await wait(minutes * 60000 + 350);
  await gate?.block();
  const priorChecks = report.checks.length;
  const wake = performance.now();
  if (session) await session.send("Page.setWebLifecycleState", { state: "active" });
  await page.bringToFront();
  if (gate) await checkOfflineWake(page, wake, prior);
  await page.waitForFunction(previous => !document.hidden && TurboProxy.routingStatus().active &&
    (Date.now() - previous.at < previous.refreshMs || TurboProxy.status().at > previous.at), report.before);
  report.resumedMs = Math.round(performance.now() - start);
  report.events = await page.evaluate(() => window.turboLifecycleEvents);
  const pause = report.events.find(event => tabSwitch ? event.hidden : event.type === "freeze");
  const resume = report.events.find(event => tabSwitch ? !event.hidden : event.type === "resume");
  assert.ok(pause?.hidden && resume && resume.at - pause.at >= minutes * 60000);
  if (tabSwitch) {
    assert.ok(report.events.every(e => e.type === "visibilitychange"), "Tab must stay unfrozen");
    assert.ok(resume.ticks > pause.ticks, "A background timer must keep running");
  } else {
    assert.equal(pause.ticks, resume.ticks, "Tab timers must stop throughout suspension");
  }
  if (resume.at - report.before.at > report.before.staleMs) {
    // The browser may already know that the adapter is down before the
    // resume listener runs. In both cases the old route must be inactive.
    if (adapter) assert.ok(["offline", "stale"].includes(resume.state));
    else assert.equal(resume.state, "stale");
  }
  await page.waitForTimeout(1200);
  report.refreshes = report.checks.slice(priorChecks);
  if (resume.at - report.before.at >= report.before.refreshMs) {
    assert.deepEqual(report.refreshes.map(r => r.status), [200], "Refresh the gateway exactly once after sleep");
  }
  console.log("Resumed", report.events, report.refreshes);
  save();
  if (gate) {
    await page.locator("#close-dialog").click();
    await page.waitForFunction(() => !TurboApp.isGameOpen());
    report.movesAfter = (await playGlow(page, prior.saved)).moves;
    await page.screenshot({ path: join(directory, "glow-resume.jpg") });
    assert.deepEqual(report.errors, []);
    report.passed = true;
    console.log("PASS", site.host, "Glow Circuit stayed open and resumed after",
      adapter ? "a network interface outage" : "a silent outage",
      report.offlineAfterWakeMs, "ms to detect,", report.recoveredMs, "ms to reconnect");
    return;
  }
  await page.evaluate(() => TurboApp.openItem(TurboApp.findItem("library-source/html5-games/clhelixjump.html")));
  const frame = page.frameLocator("#game-frame");
  await frame.locator("canvas").first().waitFor({ state: "attached" });
  await page.locator("#player-loading").waitFor({ state: "hidden" });
  await page.waitForTimeout(5200);
  const box = await page.locator("#game-frame").boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * .64);
  await page.keyboard.press("ArrowLeft", { delay: 1150 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(directory, "helix-after-sleep.jpg") });
  report.after = await page.evaluate(() => {
    const runtime = TurboProxy.state().runtime;
    return { active: TurboProxy.routingStatus().active, fallbacks: runtime.fallbacks,
      scripts: runtime.byType.script, styles: runtime.byType.style, frames: document.querySelectorAll("#game-frame").length };
  });
  assert.deepEqual(report.after, { active: true, fallbacks: 0, scripts: 2, styles: 1, frames: 1 });
  assert.deepEqual(report.errors, []);
  report.passed = true;
  console.log("PASS", site.host, "real sleep for", minutes, "minutes and Helix Jump", report.after);
}

async function main() {
  // Playwright's normal launch emulates focus in every tab. Connect to a
  // separate, disposable Chromium profile without applying those overrides.
  const exe = process.env.TURBO_CHROMIUM || process.env.CHROME_EXE ||
    (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : chromium.executablePath());
  const upstream = gate ? (await gate.started).url : process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
  const folder = mkdtempSync(join(tmpdir(), "turbo-suspension-"));
  const processHandle = spawn(exe, [
    "--user-data-dir=" + folder, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
    "--disable-sync", "--disable-extensions", "--no-sandbox", "--disable-background-networking", "--headless",
    "--window-size=1320,950", "--enable-unsafe-swiftshader", "--mute-audio", "--disable-dev-shm-usage",
    ...(gate ? ["--disable-quic", "--proxy-bypass-list=<-loopback>"] : []),
    ...(upstream ? ["--proxy-server=" + upstream] : []), "about:blank"
  ], { stdio: "ignore" });
  // A missing executable emits error then close, with no exit event.
  let launchError;
  processHandle.on("error", error => { launchError = error; });
  const exited = new Promise(resolve => processHandle.once("close", resolve));
  let browser, session;
  try {
    let port;
    for (let i = 0; i < 300 && !port; i++) {
      if (launchError) throw launchError;
      assert.equal(processHandle.exitCode, null, "Chromium exited before publishing its debugging port");
      try { port = Number(readFileSync(join(folder, "DevToolsActivePort"), "utf8").split("\n")[0]); }
      catch { await wait(100); }
    }
    assert.ok(port, "Chromium did not start");
    browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, { noDefaults: true });
    session = await browser.newBrowserCDPSession();
    await exercise(browser.contexts()[0]);
  } finally {
    save();
    await session?.send("Browser.close").catch(() => {});
    await browser?.close().catch(() => {});
    if (processHandle.pid && processHandle.exitCode === null) processHandle.kill("SIGTERM");
    await exited;
    rmSync(folder, { force: true, recursive: true, maxRetries: 3 });
  }
}
main().finally(() => gate?.close()).catch(error => { console.error(error); process.exitCode = 1; });
