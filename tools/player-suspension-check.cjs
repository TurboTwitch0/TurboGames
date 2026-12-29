// A background tab on the real clock. Use TURBO_MINUTES=15, 30 or 120.
// The short launch check still exercises freeze/resume but skips the stale state.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { chromium } = require("playwright");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const minutes = Number(process.env.TURBO_MINUTES || 120);
assert.ok(Number.isFinite(minutes) && minutes > 0 && minutes <= 1440);
const directory = process.env.TURBO_ARTIFACT_DIR || tmpdir();
mkdirSync(directory, { recursive: true });
const report = { site: site.origin, minutes, checks: [], errors: [], passed: false };
const save = () => writeFileSync(process.env.TURBO_REPORT_PATH || join(directory, "suspension.json"),
  JSON.stringify(report, null, 2) + "\n");

async function exercise(context) {
  const page = context.pages()[0] || await context.newPage();
  const session = await context.newCDPSession(page);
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
  report.before = await page.evaluate(() => {
    const events = window.turboLifecycleEvents = [];
    let ticks = 0;
    const timer = setInterval(() => ticks++, 500);
    for (const type of ["freeze", "resume", "visibilitychange"]) {
      document.addEventListener(type, () => {
        events.push({ type, at: Date.now(), ticks, hidden: document.hidden, state: TurboProxy.routingStatus().state });
        if (type === "resume") clearInterval(timer);
      }, true);
    }
    return { shell: TurboOfflineCore.SHELL_VERSION, at: TurboProxy.status().at,
      refreshMs: TurboProxyCore.GATEWAY_TTL_MS, staleMs: TurboProxyCore.ROUTING_STALE_MS };
  });
  const foreground = await context.newPage();
  await foreground.bringToFront();
  await page.waitForFunction(() => document.hidden, null, { polling: 100, timeout: 8000 });
  await session.send("Page.setWebLifecycleState", { state: "frozen" });
  report.started = new Date().toISOString();
  save();
  console.log("Frozen", site.host, minutes, "minutes", report.started, report.before);
  const start = performance.now();
  await wait(minutes * 60000 + 350);
  const priorChecks = report.checks.length;
  await session.send("Page.setWebLifecycleState", { state: "active" });
  await page.bringToFront();
  await page.waitForFunction(previous => !document.hidden && TurboProxy.routingStatus().active &&
    (Date.now() - previous.at < previous.refreshMs || TurboProxy.status().at > previous.at), report.before);
  report.resumedMs = Math.round(performance.now() - start);
  report.events = await page.evaluate(() => window.turboLifecycleEvents);
  const freeze = report.events.find(event => event.type === "freeze");
  const resume = report.events.find(event => event.type === "resume");
  assert.ok(freeze?.hidden && resume && resume.at - freeze.at >= minutes * 60000);
  assert.equal(freeze.ticks, resume.ticks, "Tab timers must stop throughout suspension");
  if (resume.at - report.before.at > report.before.staleMs) assert.equal(resume.state, "stale");
  await page.waitForTimeout(1200);
  report.refreshes = report.checks.slice(priorChecks);
  if (resume.at - report.before.at >= report.before.refreshMs) {
    assert.deepEqual(report.refreshes.map(r => r.status), [200], "Refresh the gateway exactly once after sleep");
  }
  console.log("Resumed", report.events, report.refreshes);
  save();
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
  const upstream = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
  const folder = mkdtempSync(join(tmpdir(), "turbo-suspension-"));
  const processHandle = spawn(exe, [
    "--user-data-dir=" + folder, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
    "--disable-sync", "--disable-extensions", "--no-sandbox", "--disable-background-networking", "--headless",
    "--window-size=1320,950", "--enable-unsafe-swiftshader", "--mute-audio", "--disable-dev-shm-usage",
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
main().catch(error => { console.error(error); process.exitCode = 1; });
