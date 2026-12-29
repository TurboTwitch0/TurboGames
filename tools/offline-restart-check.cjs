// Quit the entire browser twice. Reopen a saved game in the same disposable
// profile, first through a shared link and then through the offline home.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const pw = require("playwright");
const { createBlockProxy } = require("./offline-block-proxy.cjs");
const { testInterface } = require("./offline-interface-check.cjs");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const engine = process.env.TURBO_BROWSER || "chromium";
assert.ok(["chromium", "firefox", "webkit"].includes(engine), "Unsupported TURBO_BROWSER");
const out = process.env.TURBO_ARTIFACT_DIR || fs.mkdtempSync(path.join(tmpdir(), "tg-restart-"));
const reportPath = process.env.TURBO_REPORT_PATH || path.join(out, "offline-restart-" + engine + ".json");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
const adapter = testInterface();
const gate = adapter || createBlockProxy(site);
const disconnectDuringPlay = Boolean(adapter) || process.env.TURBO_IDLE_OUTAGE === "1";
const profile = fs.mkdtempSync(path.join(tmpdir(), "playwright_" + engine + "dev_profile-tg-"));
const report = { site: site.origin, engine, passed: false, started: new Date().toISOString(), attempts: [], moves: [], errors: [] };
if (adapter) report.network = adapter.state;
const write = () => fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
const readBoard = () => JSON.parse(TurboGameSaves.read("glow-circuit")["glow-circuit:current"] || "null");
const selector = '#tg-offline-dialog [data-offline-game="glow-circuit"]';
let context, page;

async function capture(name) {
  if (page && !page.isClosed()) await page.screenshot({ path: path.join(out, name + ".jpg"), quality: 89, animations: "disabled" });
}

async function launch(route) {
  await adapter?.inspect();
  const chromium = engine === "chromium";
  const executablePath = process.env.TURBO_BROWSER_PATH || (chromium && (process.env.TURBO_CHROMIUM || process.env.CHROME_EXE));
  context = await pw[engine].launchPersistentContext(profile, {
    headless: true, executablePath: executablePath || undefined,
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox",
    proxy: { server: (await gate.started).url, ...(chromium ? { bypass: "<-loopback>" } : {}) },
    args: chromium ? ["--no-sandbox", "--disable-background-networking", "--disable-quic", "--disable-dev-shm-usage"] : []
  });
  page = context.pages()[0] || await context.newPage();
  await adapter?.observe(page);
  report.version = context.browser()?.version();
  page.setDefaultTimeout(35000);
  const rec = { opened: new Date().toISOString(), blocked: gate.state.blocked, issue: [] };
  report.attempts.push(rec);
  page.on("pageerror", error => { rec.issue.push(error.message); report.errors.push(error.message); });
  await page.addLocatorHandler(page.locator("#tg-levelup-close"), button => button.tap());
  await page.goto(new URL(route, site).href, { waitUntil: "domcontentloaded", timeout: 65000 });
  await page.waitForFunction(() => window.TurboGameSaves && navigator.serviceWorker.controller);
  await waitStatus(rec.blocked ? "offline" : "online");
  const previous = gate.state.blockedConnections;
  Object.assign(rec, await networkStatus());
  if (!adapter) {
    rec.rejected = gate.state.blockedConnections;
    assert.ok(rec.reportedOnline, "silent loss must not change the browser's online flag");
    if (rec.blocked) assert.ok(rec.rejected > previous, "the independent probe must hit the cut connection");
  }
  if (rec.blocked) {
    // WebKit can represent the reset CONNECT tunnel as a 502.
    assert.ok(rec.status === -1 || (engine === "webkit" && rec.status === 502));
    assert.equal(rec.cache.length, 1);
  } else assert.equal(rec.status, 200);
  console.log("Launched", rec.shell, "network", rec.status, "installed", rec.cache.length);
  write();
}

async function waitStatus(expected) {
  await page.waitForFunction(state => document.querySelector("#tg-net-status")?.dataset.state === state,
    expected, { timeout: disconnectDuringPlay ? 115000 : 35000 });
}

async function networkStatus() {
  return page.evaluate(async () => ({
    shell: TurboOfflineCore.SHELL_VERSION, reportedOnline: navigator.onLine,
    status: await fetch("/index.html", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) })
      .then(r => r.status).catch(() => -1),
    cache: (await caches.keys()).filter(k => k.startsWith("tg-offline-game-"))
  }));
}

async function stop() {
  await context.close();
  context = null;
  report.attempts.at(-1).closed = new Date().toISOString();
  write();
}

async function startLevel(expected) {
  const frame = page.frameLocator("#game-frame");
  const start = frame.getByRole("button", { name: expected ? "Resume level 1" : "Play level 1", exact: true });
  await start.waitFor();
  await page.locator("#player-loading").waitFor({ state: "hidden" });
  await capture("menu-" + report.attempts.length);
  await start.tap();
  await start.waitFor({ state: "hidden" });
  return tapTile(expected);
}

async function tapTile(expected) {
  const frame = page.frameLocator("#game-frame");
  if (expected) assert.deepEqual(await page.evaluate(readBoard), expected);
  // Level one has three rows and a 61-pixel toolbar. Tap the upper left tile.
  const canvas = frame.locator("canvas");
  const box = await canvas.boundingBox();
  const height = box.height - 61;
  const tile = Math.floor((Math.min(box.width, height) - 14) / 3);
  await canvas.tap({ position: { x: box.width / 2 - tile, y: height / 2 - tile } });
  await page.waitForFunction(moves => JSON.parse(TurboGameSaves.read("glow-circuit")["glow-circuit:current"] || "null")?.moves > moves, expected?.moves || 0);
  const after = await page.evaluate(readBoard);
  assert.equal(after.moves, (expected?.moves || 0) + 1);
  const label = after.moves + (after.moves === 1 ? " turn" : " turns");
  const hud = frame.locator("#stats");
  await hud.getByText(label, { exact: true }).waitFor();
  // Wait for the HUD and the rotation to reach the displayed frame.
  await hud.evaluate(() => new Promise(resolve => {
    const start = performance.now();
    const untilDrawn = t => t - start >= 500 ? resolve() : requestAnimationFrame(untilDrawn);
    requestAnimationFrame(untilDrawn);
  }));
  report.moves.push(after.moves);
  console.log("Touch input saved move", after.moves);
  return after;
}

async function verifyLibrary() {
  await page.waitForFunction(() => ["favorites", "recent"].every(key =>
    JSON.parse(localStorage.getItem("turbogames:" + key) || "[]").includes("glow-circuit")));
  assert.equal(await page.locator("#save-active-game").getAttribute("aria-pressed"), "true");
  Object.assign(report.attempts.at(-1), { favorite: true, recent: true });
  write();
}

async function openLibrary() {
  if (!await page.locator("#tg-offline-dialog").isVisible()) await page.locator("#tg-net-status").tap();
  await page.locator("#tg-offline-search").fill("Glow Circuit");
}

// Check the current frame while the network changes. A blocked browser
// transport can leave navigator.onLine true for the entire outage.
async function changeDuringPlay(online, board) {
  const frame = await page.locator("#game-frame").elementHandle();
  const start = performance.now();
  if (online) await gate.unblock();
  else await gate.block();
  await waitStatus(online ? "online" : "offline");
  const elapsed = Math.round(performance.now() - start);
  const state = await networkStatus();
  if (online) {
    report.recoveredMs = elapsed;
    report.afterRecovery = state;
    assert.equal(state.status, 200);
  } else {
    report.offlineMs = elapsed;
    report.afterLoss = state;
    assert.ok(state.status === -1 || (engine === "webkit" && state.status === 502));
  }
  if (adapter && engine === "chromium") assert.equal(state.reportedOnline, online);
  if (!adapter) {
    assert.equal(state.reportedOnline, true);
    assert.ok(gate.state.blockedConnections > 0);
  }
  console.log("During play", online ? "online" : "offline", elapsed, "ms");
  assert.ok(await page.locator("#game-frame").evaluate((element, previous) => element === previous, frame));
  const next = await tapTile(board);
  await verifyLibrary();
  return next;
}

async function run() {
  await launch("?panel=offline");
  await openLibrary();
  await page.locator(selector + " .tg-offline-download").tap();
  await page.locator(selector + " .tg-offline-play").tap();
  let board = await startLevel(null);
  await page.locator("#save-active-game").tap();
  await verifyLibrary();
  await capture("online");
  if (disconnectDuringPlay) {
    board = await changeDuringPlay(false, board);
    await capture("disconnected");
  }
  await stop();

  if (!disconnectDuringPlay) gate.block();
  await launch("?play=glow-circuit");
  board = await startLevel(board);
  await verifyLibrary();
  await capture("restart");
  await stop();

  await launch("/");
  await page.locator('[data-offline-home-game="glow-circuit"] .tg-offline-play').tap();
  board = await startLevel(board);
  await verifyLibrary();
  await capture("offline");
  if (disconnectDuringPlay) {
    await changeDuringPlay(true, board);
    if (adapter && engine === "chromium") {
      assert.deepEqual(adapter.state.events.filter(e => e.trusted).map(e => e.type), ["offline", "online"]);
    }
  } else {
    report.rejected = gate.state.blockedConnections;
    await page.locator("#close-dialog").tap();
    const retry = page.locator("#tg-connection-retry");
    await retry.waitFor();
    const started = performance.now();
    gate.unblock();
    await retry.tap();
    await waitStatus("online");
    report.recoveredMs = Math.round(performance.now() - started);
    assert.deepEqual(await page.evaluate(readBoard), board);
    await openLibrary();
    await page.locator(selector + " .tg-offline-play").tap();
    await startLevel(board);
    await verifyLibrary();
  }
  await capture("restored");
  await stop();
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.moves, disconnectDuringPlay ? [1, 2, 3, 4, 5] : [1, 2, 3, 4]);
  report.passed = true;
  console.log("PASS", site.host, engine, "two offline restarts, save, Saved, Recent and recovery");
}

run().catch(async error => {
  report.error = error.message;
  console.error(error);
  if (page && !page.isClosed()) {
    report.failureState = await page.evaluate(() => ({
      online: navigator.onLine, status: document.querySelector("#tg-net-status")?.dataset.state,
      routing: window.TurboProxy?.routingStatus().state, visible: !document.hidden
    })).catch(() => null);
    console.error("Failure state", report.failureState);
  }
  await capture("failure").catch(() => {});
  process.exitCode = 1;
}).finally(async () => {
  try {
    if (context) await context.close();
  } finally {
    await gate.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    report.finished = new Date().toISOString();
    write();
    console.log("Report", reportPath);
  }
});
