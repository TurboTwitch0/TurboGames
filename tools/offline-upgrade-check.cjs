#!/usr/bin/env node
/* Offline Games upgrade checks: library, queue, pause/resume, staging reuse,
   failure recovery, updates and interruption, damaged cache repair, storage
   limits, offline play and saves, high scores, achievements, reconnect sync,
   removal safety and service worker release handoff.

   TURBO_BROWSER=chromium (default), firefox or webkit. TURBO_BROWSER_PATH
   optionally selects an installed Playwright-compatible executable. The local
   server drops connections during outages, including service worker fetches.
   Storage faults use browser-API emulation. No physical device is used. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const pw = require("playwright");
const offlineCore = require("../offline-core.js");
const baseManifest = require("../offline-manifest.json");
const { createOfflineTestServer } = require("./offline-test-server.cjs");

const engine = process.env.TURBO_BROWSER || "chromium";
if (!["chromium", "firefox", "webkit"].includes(engine)) throw new Error("Unsupported TURBO_BROWSER: " + engine);
// WebKit's context-level offline switch can reject a navigation before the
// service worker can serve the cached page. Drop sockets at the server in all
// three engines, and also exercise silent connectivity loss on WebKit.
const silentReopen = engine === "webkit" || process.env.TURBO_SILENT_REOPEN === "1";
const ROOT = path.resolve(__dirname, "..");
const reportPath = process.env.TURBO_REPORT_PATH || path.join("reports", "offline-upgrade-check.json");
const SNAKE = "library-source/html5-games/tgo-snake-arena.html";
const GLOW = "glow-circuit";
const KEY = {
  queue: "turbogames:offline:queue", scores: "turbogames:offline:scores",
  metrics: "turbogames:offline:metrics", journal: "turbogames:offline:journal"
};
const report = {
  passed: false,
  method: `${engine} headless against tools/offline-test-server.cjs. The server drops all connections during offline reopens. ${silentReopen ? "No browser offline event on reopen." : "The browser also reports offline."} ${engine === "webkit" ? "Reopens use a disposable disk profile." : ""} The mid-download test uses a browser offline event. Storage and quota faults are injected. No physical device.`,
  startedAt: new Date().toISOString(),
  scenarios: [],
  consoleErrors: [],
  pageErrors: []
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function poll(check, timeout = 15000, label = "condition", interval = 100) {
  const deadline = Date.now() + timeout;
  let lastError = null;
  while (Date.now() < deadline) {
    try { const value = await check(); if (value) return value; } catch (error) { lastError = error; }
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? ": " + lastError.message : ""}`);
}

async function launch() {
  const fallback = engine === "chromium" && (process.env.TURBO_CHROMIUM || process.env.CHROME_EXE);
  return pw[engine].launch({
    executablePath: process.env.TURBO_BROWSER_PATH || fallback || undefined,
    headless: true,
    args: engine === "chromium" ? ["--no-sandbox"] : []
  });
}
function contextForReopen(browser, options = { viewport: { width: 1320, height: 920 } }) {
  // WebKit's private profiles can discard CacheStorage bodies when the last
  // tab closes. Persistence tests need a temporary on-disk profile. Keep the
  // same-tab tests in private mode to exercise unavailable storage APIs.
  if (engine !== "webkit") return browser.newContext(options);
  return pw.webkit.launchPersistentContext("", {
    executablePath: process.env.TURBO_BROWSER_PATH || undefined, headless: true, ...options
  });
}
async function disconnectForReopen(server, context) {
  server.blackout();
  if (!silentReopen) await context.setOffline(true);
}
function track(page, bucket) {
  page.on("pageerror", error => { bucket.pageErrors.push(`${bucket.label}: ${error.message}`); report.pageErrors.push(`${bucket.label}: ${error.message}`); });
  page.on("console", message => {
    if (message.type() !== "error") return;
    const text = `${bucket.label}: ${message.text()}`;
    bucket.consoleErrors.push(text);
    report.consoleErrors.push(text);
  });
}
async function newPage(context, bucket, label) {
  const page = await context.newPage();
  // Playing or downloading can earn a Passport level after a dialog closes.
  await page.addLocatorHandler(page.locator("#tg-levelup-close"), reward => reward.click());
  page._tgLabel = label;
  const entry = { label, pageErrors: [], consoleErrors: [] };
  page.on("pageerror", error => { entry.pageErrors.push(error.message); report.pageErrors.push(`${label}: ${error.message}`); });
  page.on("console", message => {
    if (message.type() !== "error") return;
    entry.consoleErrors.push(message.text());
    report.consoleErrors.push(`${label}: ${message.text()}`);
  });
  bucket.pages.push(entry);
  return page;
}
async function waitOnlineReady(page) {
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller && document.querySelector("#tg-net-status")?.dataset.state === "online", null, { timeout: 30000 });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForTimeout(450);
}
async function openDialog(page) {
  if (await page.locator("#tg-offline-dialog[open]").count()) return;
  await page.locator("#tg-net-status").click();
  await page.waitForSelector("#tg-offline-dialog[open]", { timeout: 8000 });
  await page.waitForSelector("#tg-offline-installed-count", { timeout: 8000 });
  await page.waitForFunction(() => /Browser storage used: .+ of |doesn’t report available storage/.test(document.querySelector("#tg-offline-storage-browser")?.textContent || ""), null, { timeout: 8000 });
  await page.waitForTimeout(250);
}
async function closeDialog(page) {
  if (!(await page.locator("#tg-offline-dialog[open]").count())) return;
  await page.locator("#tg-offline-dialog [data-tg-close]").click();
  await page.waitForFunction(() => !document.querySelector("#tg-offline-dialog")?.open, null, { timeout: 5000 });
}
async function closeGame(page) {
  if (!(await page.locator("#game-dialog[open]").count())) return;
  await page.locator("#close-dialog").click();
  await page.waitForFunction(() => !document.querySelector("#game-dialog")?.open, null, { timeout: 8000 });
}
async function clearOfflineSearch(page) {
  const input = page.locator("#tg-offline-search");
  if (await input.count() && await input.inputValue()) { await input.fill(""); await page.waitForTimeout(120); }
}
async function ensureCard(page, id) {
  let card = page.locator(`#tg-offline-dialog [data-offline-game="${id}"]`);
  if (await card.count() === 0) {
    await page.locator("#tg-offline-search").fill(offlineCore.gameById(id).title);
    await page.waitForSelector(`#tg-offline-dialog [data-offline-game="${id}"]`, { timeout: 6000 });
  }
  card = page.locator(`#tg-offline-dialog [data-offline-game="${id}"]`);
  await card.scrollIntoViewIfNeeded();
  return card;
}
async function registryEntry(page, id) {
  return page.evaluate(async id => {
    try {
      const cache = await caches.open("tg-offline-registry");
      const response = await cache.match(location.origin + "/__tg_offline__/games");
      if (!response) return null;
      const data = await response.json();
      return data.games?.[id] || null;
    } catch { return null; }
  }, id);
}
async function installedIds(page) {
  return page.evaluate(async () => {
    try {
      const cache = await caches.open("tg-offline-registry");
      const response = await cache.match(location.origin + "/__tg_offline__/games");
      if (!response) return [];
      return Object.keys((await response.json()).games || {}).sort();
    } catch { return []; }
  });
}
async function waitInstalled(page, id, version = null, timeout = 20000) {
  return poll(async () => {
    const entry = await registryEntry(page, id);
    return entry && (!version || entry.version === version) ? entry : null;
  }, timeout, `installed ${id}${version ? " " + version : ""}`);
}
async function jobState(page, id) {
  return page.evaluate(id => document.querySelector(`[data-offline-job="${id}"]`)?.dataset.jobState || null, id);
}
async function waitJobState(page, id, state, timeout = 20000) {
  await page.waitForSelector(`[data-offline-job="${id}"][data-job-state="${state}"]`, { timeout });
}
async function cacheNames(page) {
  return (await page.evaluate(() => caches.keys())).sort();
}
async function cacheEntries(page, name) {
  return page.evaluate(async name => {
    if (!(await caches.has(name))) return null;
    const cache = await caches.open(name);
    const out = [];
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      out.push({ path: new URL(request.url).pathname, bytes: (await response.blob()).size });
    }
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }, name);
}
async function cacheText(page, name, filePath) {
  return page.evaluate(async ({ name, filePath }) => {
    if (!(await caches.has(name))) return null;
    const cache = await caches.open(name);
    const response = await cache.match(location.origin + filePath);
    return response ? response.text() : null;
  }, { name, filePath });
}
async function stageSnapshot(page) {
  return page.evaluate(async () => {
    const out = {};
    for (const name of (await caches.keys()).filter(item => item.startsWith("tg-offline-stage-")).sort()) {
      const cache = await caches.open(name);
      out[name] = (await cache.keys()).map(request => new URL(request.url).pathname).sort();
    }
    return out;
  });
}
async function stored(page) {
  return page.evaluate(keys => {
    const read = key => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } };
    const unlocked = {};
    try {
      const stats = JSON.parse(localStorage.getItem("turbogames:plus:stats") || "{}");
      for (const [id, value] of Object.entries(stats.unlocked || {})) if (id.startsWith("offline-")) unlocked[id] = Boolean(value);
    } catch {}
    return {
      queue: read(keys.queue), scores: read(keys.scores), metrics: read(keys.metrics), journal: read(keys.journal),
      offlineAchievements: unlocked,
      snakeSave: localStorage.getItem(`turbogames:save:${"library-source/html5-games/tgo-snake-arena.html"}`),
      glowSave: localStorage.getItem("turbogames:save:glow-circuit"),
      saveMeta: localStorage.getItem("turbogames:savemgr:meta")
    };
  }, KEY);
}
async function playSnakeOffline(page, frame) {
  await frame.locator(".tgo-mode-btn").first().click();
  await page.waitForTimeout(150);
  const started = Date.now();
  let lastHead = null, lastDir = { x: 1, y: 0 }, score = 0;
  const directions = { "0,-1": "ArrowUp", "0,1": "ArrowDown", "-1,0": "ArrowLeft", "1,0": "ArrowRight" };
  const scan = () => frame.locator("canvas").evaluate(canvas => {
    const score = Number(document.querySelector("#tgo-score").textContent) || 0;
    if (score > 0 || !document.querySelector("#tgo-overlay").hidden) return { done: true };
    const W = canvas.width, H = canvas.height;
    const image = canvas.getContext("2d").getImageData(0, 0, W, H).data;
    let head = null, food = null;
    for (let y = 0; y < 20; y += 1) for (let x = 0; x < 32; x += 1) {
      const px = Math.floor((x + 0.5) * W / 32), py = Math.floor((y + 0.5) * H / 20);
      const index = (py * W + px) * 4, r = image[index], g = image[index + 1], b = image[index + 2];
      if (!head && r > 185 && r < 235 && g > 235 && b < 135) head = { x, y };
      if (!food && ((r > 235 && g < 165 && b < 165) || (r > 238 && g > 200 && g < 235 && b < 140))) food = { x, y };
    }
    return { head, food };
  });
  while (Date.now() - started < 26000) {
    const grid = await scan();
    if (grid.done) break;
    if (grid.head && lastHead) {
      if (grid.head.x === lastHead.x && grid.head.y === lastHead.y) {
        await page.waitForTimeout(25);
        continue;
      }
      lastDir = { x: Math.sign(grid.head.x - lastHead.x), y: Math.sign(grid.head.y - lastHead.y) };
    }
    if (grid.head) lastHead = grid.head;
    if (grid.head && grid.food) {
      const dx = Math.sign(grid.food.x - grid.head.x), dy = Math.sign(grid.food.y - grid.head.y);
      const candidates = [];
      if (dx) candidates.push({ x: dx, y: 0, distance: Math.abs(grid.food.x - grid.head.x) });
      if (dy) candidates.push({ x: 0, y: dy, distance: Math.abs(grid.food.y - grid.head.y) });
      candidates.sort((a, b) => b.distance - a.distance);
      // Continue straight toward aligned food. Turning perpendicular on
      // every observation made the test zigzag away from easy scores.
      const forward = candidate => candidate.x === lastDir.x && candidate.y === lastDir.y;
      let pick = candidates.find(forward) || candidates.find(c => c.x !== -lastDir.x || c.y !== -lastDir.y);
      if (!pick) {
        // Food is behind the snake. Turn into open space before doubling back.
        pick = lastDir.x ? { x: 0, y: grid.head.y < 10 ? 1 : -1 } : { x: grid.head.x < 16 ? 1 : -1, y: 0 };
      }
      if (!forward(pick)) {
        await page.keyboard.press(directions[`${pick.x},${pick.y}`]);
      }
    }
    await page.waitForTimeout(25);
  }
  const steeringMs = Date.now() - started;
  for (let i = 0; i < 90; i += 1) {
    const hidden = await frame.locator("#tgo-overlay").evaluate(node => node.hidden).catch(() => true);
    if (!hidden) break;
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(700);
  const overlayText = await frame.locator("#tgo-overlay").innerText().catch(() => "");
  // The snake may eat another apple as it coasts into the wall. Compare
  // the persisted score with the actual end of the round.
  score = Number(await frame.locator("#tgo-score").textContent());
  const best = Number(await frame.locator("#tgo-best").textContent().catch(() => "0")) || 0;
  return { score, best, steeringMs, overlayText };
}

function fakeGlowRelease() {
  const game = offlineCore.gameById(GLOW);
  const manifest = JSON.parse(JSON.stringify(baseManifest));
  const entry = manifest.games.find(item => item.id === GLOW);
  const hash = require("node:crypto").createHash("sha256");
  const marker = "tg-offline-update-marker-2026";
  const bodies = {};
  let bytes = 0;
  for (const file of game.files) {
    const raw = fs.readFileSync(path.join(ROOT, file.slice(1)), "utf8");
    const body = file.endsWith(".js") ? `${raw}\n/* ${marker} */\n` : `${raw}\n<!-- ${marker} -->\n`;
    bodies[file] = body;
    hash.update(file).update("\0").update(body).update("\0");
    bytes += Buffer.byteLength(body);
  }
  const version = "f" + hash.digest("hex").slice(0, 12);
  entry.version = version;
  entry.bytes = bytes;
  return { manifest, version, marker, bodies, bytes, game };
}

const SCENARIOS = {
  async "bulk install keeps the phone search active and limits work to one game"(server, browser) {
    server.clearFaults(); server.clearRequests();
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox" });
    const bucket = { pages: [], label: "bulk" };
    const [first, second, third] = offlineCore.listGames();
    const gates = [first, second, third].map(game => server.holdNext(game.files[0]));
    try {
      const page = await newPage(context, bucket, "bulk");
      await page.goto(server.origin + "/", { waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      await page.locator("#tg-offline-download-all").click();
      await poll(() => gates[0].entered && first.files.every(file => server.requestsFor(file).length === 1), 15000, "only the first game's files in flight");
      assert.equal(gates[1].entered, false, "the next game waits for the first");
      assert.equal(await registryEntry(page, first.id), null, "no partial install");
      const queue = page.locator("#tg-offline-queue [data-offline-job]");
      assert.equal(await queue.count(), 3);
      const toggle = page.locator("#tg-offline-show-queue");
      await toggle.tap();
      assert.equal(await queue.count(), offlineCore.listGames().length);
      await toggle.tap();
      const input = page.locator("#tg-offline-search");
      await input.fill("snake arena");
      assert.equal(await page.locator(`[data-offline-job="${SNAKE}"] .tg-offline-cancel-job`).count(), 1, "a queued title remains reachable by search");
      await input.fill("glw");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.type("o");
      assert.equal(await input.evaluate(node => node.selectionStart), 3, "editing in the middle preserves the caret");
      const top = await page.locator("#tg-offline-dialog-body").evaluate(body => { body.scrollTop = 200; return body.scrollTop; });
      assert.ok(top > 0);
      gates[0].release();
      await waitInstalled(page, first.id, first.version);
      await waitJobState(page, second.id, "running");
      assert.equal(await input.evaluate(node => document.activeElement === node && node.selectionStart === 3), true,
        "progress updates keep keyboard focus and caret");
      const after = await page.locator("#tg-offline-dialog-body").evaluate(body => body.scrollTop);
      assert.ok(Math.abs(after - top) <= 4, `sheet stays in place while editing (${top} → ${after}px)`);
      await page.keyboard.type(" ");
      assert.equal(await input.inputValue(), "glo w");
      await input.fill("glow");
      assert.equal(await page.locator('[data-offline-game="glow-circuit"]').count(), 1);
      await poll(() => gates[1].entered, 10000, "second download");
      await page.locator(`[data-offline-job="${second.id}"] .tg-offline-cancel-job`).click();
      await waitJobState(page, third.id, "running");
      gates[1].release();
      assert.equal(await registryEntry(page, second.id), null);
      assert.deepEqual(await installedIds(page), [first.id]);
      assert.ok(!(await cacheNames(page)).includes(offlineCore.stageCacheName(second.id, second.version)));
      assert.deepEqual(bucket.pages.flatMap(entry => entry.pageErrors), []);
      return { passed: true, checks: ["one game in flight with concurrent small files", "keyboard, caret and scroll intact across installs", "cancelling a bulk download leaves no partial copy"] };
    } finally {
      await context.close();
      gates.forEach(gate => gate.release());
      server.clearFaults();
    }
  },

  async "queue, pause/resume, staging reuse, failure recovery and removal"(server, browser) {
    server.clearFaults(); server.clearRequests();
    const context = await browser.newContext({ viewport: { width: 1320, height: 920 } });
    const bucket = { pages: [], label: "queue" };
    const origin = server.origin;
    try {
      let page = await newPage(context, bucket, "queue-main");
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      const downloadAllText = await page.locator("#tg-offline-download-all").innerText();
      assert.match(downloadAllText, /72/, "Download all lists all 72 compatible games");
      assert.match(downloadAllText, /KB|MB/, "Download all shows a size estimate");
      const capacity = await page.evaluate(async () => (await navigator.storage?.estimate?.())?.quota || 0);
      const estimate = await page.locator("#tg-offline-download-estimate").innerText();
      if (capacity) {
        assert.match(estimate, /Estimated total .* free/);
        assert.equal(await page.locator("#tg-offline-storage-bar").isVisible(), true);
      } else {
        assert.match(estimate, /^Estimated total [\d.]+ (KB|MB)$/);
        assert.match(await page.locator("#tg-offline-storage-browser").innerText(), /doesn’t report available storage/);
        assert.equal(await page.locator("#tg-offline-storage-bar").isVisible(), false);
      }
      if (!await page.evaluate(() => typeof navigator.storage?.persisted === "function")) {
        assert.match(await page.locator("#tg-offline-persist-note").innerText(), /Private browsing can clear/);
      }
      const glow = offlineCore.gameById(GLOW);
      const pocket = offlineCore.gameById("pocket-putt");
      const cover = glow.files[2];
      const gate = server.holdNext(cover, 1);
      const glowCard = await ensureCard(page, GLOW);
      assert.match(await glowCard.innerText(), /KB/, "game card shows its download size estimate");
      await glowCard.locator(".tg-offline-download").click();
      await poll(async () => Object.entries(await stageSnapshot(page)).some(([name, files]) => name.startsWith("tg-offline-stage-glow-circuit-") && files.length >= 2), 15000, "glow staging cache with two files");
      for (let i = 0; i < 120 && !gate.entered; i += 1) await sleep(50);
      assert.equal(gate.entered, true, "third file request is held open by test server");
      const pocketCard = await ensureCard(page, "pocket-putt");
      await pocketCard.locator(".tg-offline-download").click();
      await page.waitForFunction(() => document.querySelectorAll("[data-offline-job]").length === 2, null, { timeout: 6000 });
      assert.match(await page.locator("#tg-offline-queue-summary").innerText(), /Downloading 1 · 1 waiting · 0 paused · 0 failed/);
      const queueStates = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-offline-job]")].map(node => [node.dataset.offlineJob, node.dataset.jobState])));
      assert.equal(queueStates[GLOW], "running");
      assert.equal(queueStates["pocket-putt"], "queued");
      await page.locator(`[data-offline-job="${GLOW}"] .tg-offline-pause`).click();
      await waitJobState(page, GLOW, "paused", 15000);
      gate.release();
      await waitInstalled(page, "pocket-putt", pocket.version, 20000);
      await page.waitForFunction(() => !document.querySelector('[data-offline-job="pocket-putt"]'), null, { timeout: 10000 });
      assert.equal(await jobState(page, GLOW), "paused", "paused job stays paused while the next queued game completes");
      assert.match(await page.locator(`[data-offline-job="${GLOW}"]`).innerText(), /Paused/);
      const pausedEntry = await registryEntry(page, GLOW);
      assert.equal(pausedEntry, null, "paused download is not registered as installed");
      const stageAtPause = await stageSnapshot(page);
      const glowStage = Object.entries(stageAtPause).find(([name]) => name.startsWith("tg-offline-stage-glow-circuit-"));
      assert.ok(glowStage && glowStage[1].length === 2, "two staged files wait in the staging cache");
      assert.equal(await cacheNames(page).then(names => names.some(name => name.startsWith("tg-offline-game-glow-circuit-"))), false, "no final game cache before verification");
      const beforeResume = Object.fromEntries(glow.files.map(file => [file, server.requestsFor(file).length]));
      assert.equal(beforeResume[glow.files[0]], 1);
      assert.equal(beforeResume[glow.files[1]], 1);
      assert.equal(beforeResume[cover], 1);
      await page.locator(`[data-offline-job="${GLOW}"] .tg-offline-resume`).click();
      await waitInstalled(page, GLOW, glow.version, 20000);
      await page.waitForFunction(() => !document.querySelector('[data-offline-job="glow-circuit"]'), null, { timeout: 10000 });
      const afterResume = Object.fromEntries(glow.files.map(file => [file, server.requestsFor(file).length]));
      assert.equal(afterResume[glow.files[0]], 1, "resume reused the staged game HTML");
      assert.equal(afterResume[glow.files[1]], 1, "resume reused the staged game script");
      assert.equal(afterResume[cover], 2, "resume fetched only the missing file again");
      assert.match(await page.locator("#tg-offline-status").innerText(), /Glow Circuit is ready for offline play/);
      const installedGlow = await registryEntry(page, GLOW);
      assert.equal(installedGlow.version, glow.version);
      assert.equal((await cacheEntries(page, installedGlow.cache)).length, 3);
      assert.deepEqual(await stageSnapshot(page), {}, "staging caches are removed after completion");

      const sky = offlineCore.gameById("skyline-sprint");
      server.failNext(sky.files[1], "500", 1);
      const skyCard = await ensureCard(page, "skyline-sprint");
      await skyCard.locator(".tg-offline-download").click();
      await waitJobState(page, "skyline-sprint", "failed", 15000);
      const failedRow = await page.locator('[data-offline-job="skyline-sprint"]').innerText();
      assert.match(failedRow, /Download failed/);
      assert.match(failedRow, /Retry/);
      const failedStatus = await page.locator("#tg-offline-status").innerText();
      assert.match(failedStatus, /Skyline Sprint download failed/);
      assert.match(failedStatus, /Nothing was installed/);
      assert.equal(await registryEntry(page, "skyline-sprint"), null);
      assert.equal(await cacheNames(page).then(names => names.some(name => name.startsWith("tg-offline-game-skyline-sprint-"))), false);
      await page.locator('[data-offline-job="skyline-sprint"] .tg-offline-retry').click();
      await waitInstalled(page, "skyline-sprint", sky.version, 20000);
      await page.waitForFunction(() => !document.querySelector('[data-offline-job="skyline-sprint"]'), null, { timeout: 10000 });
      assert.match(await page.locator("#tg-offline-status").innerText(), /Skyline Sprint is ready for offline play/);

      assert.equal((await installedIds(page)).length, 3);
      const removeGlow = await ensureCard(page, GLOW);
      await removeGlow.locator(".tg-offline-remove").click();
      await page.waitForSelector(`[data-offline-game="${GLOW}"] .tg-offline-confirm-remove`);
      assert.match(await page.locator(`[data-offline-game="${GLOW}"] .tg-offline-confirm`).innerText(), /Saved progress, high scores and achievements stay/);
      await page.locator(`[data-offline-game="${GLOW}"] .tg-offline-confirm-remove`).click();
      await poll(async () => (await registryEntry(page, GLOW)) === null, 10000, "glow download removed");
      await page.waitForFunction(() => /Glow Circuit removed\. Saved progress, high scores and achievements stay/.test(document.querySelector("#tg-offline-status")?.textContent || ""), null, { timeout: 10000 });
      assert.equal(await cacheNames(page).then(names => names.some(name => name.includes("glow-circuit"))), false, "remove download deletes only the game's caches");
      assert.equal((await installedIds(page)).length, 2);
      await closeDialog(page);
      assert.deepEqual(bucket.pages.flatMap(entry => entry.pageErrors), [], "no uncaught page errors in queue scenario");
      return { passed: true, checks: ["download all estimate lists 72 games", "queue shows one running and one waiting job", "pause keeps two staged files and skips the missing file on resume", "failed download leaves nothing installed and retry recovers", "remove download deletes only game caches"] };
    } finally { await context.close(); }
  },

  async "offline play, real saved progress, offline high score, achievement, reconnect sync and removal safety"(server, browser) {
    server.clearFaults(); server.clearRequests();
    const context = await contextForReopen(browser);
    const bucket = { pages: [], label: "offline-save" };
    const origin = server.origin;
    try {
      let page = await newPage(context, bucket, "save-online");
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      await page.locator("#tg-offline-search").fill("snake");
      await page.waitForSelector(`#tg-offline-dialog [data-offline-game="${SNAKE}"] .tg-offline-download`);
      assert.match(await page.locator("#tg-offline-dialog .tg-offline-search-meta").innerText(), /match/);
      await page.locator(`#tg-offline-dialog [data-offline-game="${SNAKE}"] .tg-offline-download`).click();
      await waitInstalled(page, SNAKE, offlineCore.gameById(SNAKE).version, 20000);
      await clearOfflineSearch(page);
      const glowCard = await ensureCard(page, GLOW);
      await glowCard.locator(".tg-offline-download").click();
      await waitInstalled(page, GLOW, offlineCore.gameById(GLOW).version, 20000);
      await closeDialog(page);

      await disconnectForReopen(server, context);
      await page.close();
      page = await newPage(context, bucket, "save-offline");
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      assert.equal(await page.evaluate(() => navigator.onLine), silentReopen, "expected connection signal on reopen");
      await page.waitForFunction(() => document.querySelector("#tg-net-status")?.dataset.state === "offline" && !document.querySelector("#tg-offline-home")?.hidden, null, { timeout: 15000 });
      await page.waitForFunction(() => document.querySelectorAll("[data-offline-home-game]").length === 2, null, { timeout: 10000 });
      assert.equal((await page.locator("#tg-net-label").innerText()).trim(), "Offline");
      assert.equal(await page.evaluate(() => document.documentElement.dataset.offline), "on");
      assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true, "service worker controls the reopened offline page");
      const homeMeta = await page.locator("#tg-offline-home-meta").innerText();
      assert.match(homeMeta, /2 ready · 0 high scores/);
      await page.locator("#tg-offline-home-search").fill("snake");
      await page.waitForTimeout(150);
      const homeMatches = await page.locator("[data-offline-home-game]").evaluateAll(nodes => nodes.map(node => node.dataset.offlineHomeGame));
      assert.deepEqual(homeMatches, [SNAKE], "offline home search filters downloaded games");
      await page.locator("#tg-offline-home-clear").click();
      assert.equal(await page.locator("[data-offline-home-game]").count(), 2);

      // Play Snake Arena for real offline, score a point, and let the run end.
      await page.locator(`[data-offline-home-game="${SNAKE}"] .tg-offline-play`).click();
      await page.waitForFunction(() => document.querySelector("#game-dialog")?.open && document.querySelector("#player-loading")?.hidden, null, { timeout: 20000 });
      const frame = page.locator("#game-frame").contentFrame();
      const play = await playSnakeOffline(page, frame);
      assert.ok(play.score >= 1, `Snake Arena scored offline: ${JSON.stringify(play.overlayText)}`);
      assert.match(play.overlayText, /Round over/);
      assert.match(play.overlayText, new RegExp(`Score ${play.score}`));
      assert.equal(await page.locator("#tg-game-dialog, #game-dialog").evaluate(node => node.open), true);
      await page.waitForFunction(id => {
        const journal = JSON.parse(localStorage.getItem("turbogames:offline:journal") || "{}");
        const scores = JSON.parse(localStorage.getItem("turbogames:offline:scores") || "{}");
        return Boolean(journal.pendingPlay && journal.pending?.[id] && scores[id]?.score > 0);
      }, SNAKE, { timeout: 10000 });
      await closeGame(page);
      const afterPlay = await stored(page);
      assert.match(afterPlay.snakeSave || "", /turbo-original-stats:snake-arena/);
      const savedSnake = JSON.parse(afterPlay.snakeSave);
      const snakeStats = JSON.parse(savedSnake["turbo-original-stats:snake-arena"]);
      assert.equal(snakeStats.bestScore, play.score, "the game's own save contains the offline score");
      assert.equal(afterPlay.scores[SNAKE].score, play.score);
      assert.equal(afterPlay.scores[SNAKE].offline, true);
      assert.equal(afterPlay.journal.pendingPlay, true);
      assert.ok(afterPlay.journal.pending?.[SNAKE]);
      assert.equal(afterPlay.metrics.offlinePlays, 1);
      assert.ok(afterPlay.metrics.offlineScores?.[SNAKE]);
      assert.equal(afterPlay.metrics.offlineSyncs, 0);
      assert.equal(afterPlay.offlineAchievements["offline-play"], true);
      assert.equal(afterPlay.offlineAchievements["offline-score"], true);
      assert.equal(afterPlay.offlineAchievements["offline-sync"] || false, false);
      assert.match(homeMeta, /0 high scores/);
      await page.waitForFunction(() => /1 high score/.test(document.querySelector("#tg-offline-home-meta")?.textContent || ""), null, { timeout: 5000 });

      // Check the offline dialog panels while offline.
      await openDialog(page);
      assert.equal((await page.locator("#tg-offline-connection").innerText()).trim(), "Offline");
      assert.equal(await page.locator("#tg-offline-download-all").isDisabled(), true, "downloads are disabled offline");
      assert.equal(await page.locator(`[data-offline-achievement="offline-play"]`).getAttribute("data-unlocked"), "true");
      assert.equal(await page.locator(`[data-offline-achievement="offline-score"]`).getAttribute("data-unlocked"), "true");
      const scoreRow = page.locator(`#tg-offline-scores [data-offline-score="${SNAKE}"]`);
      assert.equal(await scoreRow.count(), 1, "offline high score is listed in the dialog");
      assert.match(await scoreRow.innerText(), new RegExp(`${play.score}`));
      assert.match(await scoreRow.innerText(), /set offline/);
      assert.match(await page.locator("#tg-offline-sync-info").innerText(), /waiting to sync when you reconnect|Offline progress is waiting/);

      // Remove the Snake Arena download while offline; progress, scores and achievements must stay.
      const snakeCard = await ensureCard(page, SNAKE);
      await snakeCard.locator(".tg-offline-remove").click();
      await page.waitForSelector(`[data-offline-game="${SNAKE}"] .tg-offline-confirm-remove`);
      await page.locator(`[data-offline-game="${SNAKE}"] .tg-offline-confirm-remove`).click();
      await poll(async () => (await registryEntry(page, SNAKE)) === null, 10000, "snake download removed");
      await page.waitForFunction(() => /removed\. Saved progress, high scores and achievements stay/.test(document.querySelector("#tg-offline-status")?.textContent || ""), null, { timeout: 10000 });
      assert.match(await page.locator("#tg-offline-status").innerText(), /removed\. Saved progress, high scores and achievements stay/);
      const afterRemove = await stored(page);
      assert.equal(afterRemove.snakeSave, afterPlay.snakeSave, "removing the download keeps the real game save");
      assert.equal(afterRemove.scores[SNAKE].score, play.score, "removing the download keeps the high score");
      assert.equal(afterRemove.offlineAchievements["offline-play"], true);
      assert.equal(afterRemove.offlineAchievements["offline-score"], true);
      assert.ok(afterRemove.journal.pending?.[SNAKE], "pending offline sync survives removal");
      assert.ok(await page.locator(`#tg-offline-scores [data-offline-score="${SNAKE}"]`).count(), "offline high score panel still lists the score after removal");
      assert.equal(await cacheNames(page).then(names => names.some(name => name.includes("tgo-snake-arena"))), false);
      await closeDialog(page);

      // Reconnect while release check is held open so the Syncing indicator is visible.
      const manifestRequests = () => server.requestsFor("/offline-manifest.json").length;
      const beforeRecovery = manifestRequests();
      const gate = server.holdNext("/offline-manifest.json", 1);
      server.restore();
      if (!silentReopen) await context.setOffline(false);
      // With no network event the next scheduled probe can take up to 60 s.
      await page.waitForFunction(() => document.querySelector("#tg-net-label")?.textContent === "Syncing" && document.querySelector("#tg-net-status")?.dataset.state === "syncing", null, { timeout: silentReopen ? 70000 : 10000 });
      try {
        await poll(() => gate.entered, 5000, "reconnect release check");
        // Overlapping app-return notifications used to start three additional
        // requests, risking older replies overwriting the latest registry.
        await page.evaluate(() => {
          for (let i = 0; i < 3; i++) document.dispatchEvent(new Event("visibilitychange"));
        });
        await page.waitForTimeout(250);
        assert.equal(manifestRequests() - beforeRecovery, 1, "one manifest request during reconnect");
      } finally { gate.release(); }
      await page.waitForFunction(() => {
        const metrics = JSON.parse(localStorage.getItem("turbogames:offline:metrics") || "{}");
        const journal = JSON.parse(localStorage.getItem("turbogames:offline:journal") || "{}");
        return document.querySelector("#tg-net-label")?.textContent === "Online" && metrics.offlineSyncs === 1 && journal.lastSync > 0 && !journal.pendingPlay && Object.keys(journal.pending || {}).length === 0;
      }, null, { timeout: 20000 });
      const afterSync = await stored(page);
      assert.equal(afterSync.metrics.offlineSyncs, 1);
      assert.equal(afterSync.offlineAchievements["offline-sync"], true);
      assert.equal(afterSync.snakeSave, afterPlay.snakeSave, "reconnect sync keeps the local save");
      assert.match(afterSync.saveMeta || "", /tgo-snake-arena/, "Save Manager metadata was refreshed on reconnect");
      await openDialog(page);
      assert.match(await page.locator("#tg-offline-sync-info").innerText(), /Last synced at/);
      assert.equal(await page.locator(`[data-offline-achievement="offline-sync"]`).getAttribute("data-unlocked"), "true");
      assert.match(await page.locator(`#tg-offline-scores [data-offline-score="${SNAKE}"]`).innerText(), /set offline/);
      const snakeAgain = await ensureCard(page, SNAKE);
      assert.match(await snakeAgain.innerText(), new RegExp(`Best score ${play.score}.*set offline`), "high score still shows on the game card after removal and reconnect");
      await snakeAgain.locator(".tg-offline-download").click();
      await waitInstalled(page, SNAKE, offlineCore.gameById(SNAKE).version, 20000);
      await clearOfflineSearch(page);
      const glowAgain = await ensureCard(page, GLOW);
      assert.match(await glowAgain.innerText(), /Ready offline/);
      // Remove all downloads: saves, high scores and achievements must stay.
      await page.locator("#tg-offline-remove-all").click();
      await page.waitForSelector("#tg-offline-confirm-remove-all");
      assert.match(await page.locator("#tg-offline-dialog .tg-offline-confirm").last().innerText(), /Saved progress, high scores and achievements stay/);
      await page.locator("#tg-offline-confirm-remove-all").click();
      await poll(async () => (await installedIds(page)).length === 0, 10000, "all downloads removed");
      await page.waitForFunction(() => /Removed 2 offline games\. Saved progress, high scores and achievements stay/.test(document.querySelector("#tg-offline-status")?.textContent || ""), null, { timeout: 10000 });
      const afterRemoveAll = await stored(page);
      assert.equal(afterRemoveAll.snakeSave, afterPlay.snakeSave, "Remove all downloads keeps the game save");
      assert.equal(afterRemoveAll.scores[SNAKE].score, play.score, "Remove all downloads keeps high scores");
      assert.equal(afterRemoveAll.offlineAchievements["offline-sync"], true);
      assert.equal(await page.locator(`#tg-offline-scores [data-offline-score="${SNAKE}"]`).count(), 1, "high score panel remains after Remove all downloads");
      assert.equal(await cacheNames(page).then(names => names.some(name => name.startsWith("tg-offline-game-") || name.startsWith("tg-offline-stage-"))), false);
      await closeDialog(page);
      assert.deepEqual(bucket.pages.flatMap(entry => entry.pageErrors), [], "no uncaught page errors in offline save scenario");
      return { passed: true, checks: ["offline dialog search and offline home search work", "Snake Arena played offline through the real game UI and saved a score", "offline play, offline high score and pending sync recorded", "remove download keeps save, high score, achievement and journal", "reconnect shows Syncing then syncs and unlocks offline-sync", "re-download shows saved high score", "Remove all downloads keeps save, high score and achievements"], snake: { score: play.score, steeringMs: play.steeringMs, overlay: play.overlayText.replace(/\s+/g, " ").trim() } };
    } finally {
      server.releaseAll();
      server.restore();
      await context.close();
    }
  },

  async "individual update notification, interrupted update safety, staged resume and updated offline play"(server, browser) {
    server.clearFaults(); server.clearRequests();
    const context = await contextForReopen(browser);
    const bucket = { pages: [], label: "update" };
    const origin = server.origin;
    try {
      let page = await newPage(context, bucket, "update-install");
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      const game = offlineCore.gameById(GLOW);
      const oldEntry = await registryEntry(page, GLOW);
      assert.equal(oldEntry, null);
      await (await ensureCard(page, GLOW)).locator(".tg-offline-download").click();
      await waitInstalled(page, GLOW, game.version, 20000);
      await closeDialog(page);

      const fake = fakeGlowRelease();
      server.setManifest(fake.manifest);
      for (const [file, body] of Object.entries(fake.bodies)) server.override(file, body);
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      await page.waitForFunction(() => document.querySelector("#tg-offline-updates-count")?.textContent === "1", null, { timeout: 12000 });
      assert.ok(await page.locator("#tg-offline-update-banner").count(), "individual update notification banner is shown");
      const bannerText = await page.locator("#tg-offline-update-banner").innerText();
      assert.match(bannerText, /Update notifications \(1\)/);
      assert.match(bannerText, /Glow Circuit/);
      assert.match(bannerText, /New version|newer or damaged files/);
      assert.match(await page.locator("#tg-offline-update-all").innerText(), /Update all \(1/);
      const updateCard = await ensureCard(page, GLOW);
      assert.equal(await updateCard.getAttribute("data-offline-status"), "update");
      assert.match(await updateCard.locator(".tg-offline-notice").innerText(), new RegExp(`New version ${fake.version} is available`));
      assert.equal((await updateCard.locator(".tg-offline-update").innerText()).trim(), "Update");

      // Start the update, hold its second file, then close the page mid-update.
      const oldEntryBefore = await registryEntry(page, GLOW);
      const gate = server.holdNext(game.files[1], 1);
      await updateCard.locator(".tg-offline-update").click();
      await waitJobState(page, GLOW, "running", 10000);
      const stageName = offlineCore.stageCacheName(game.id, fake.version);
      await poll(async () => (await stageSnapshot(page))[stageName]?.length >= 1, 15000, "update staging cache with first file");
      for (let i = 0; i < 120 && !gate.entered; i += 1) await sleep(50);
      assert.equal(gate.entered, true);
      assert.equal((await registryEntry(page, GLOW)).version, game.version, "old registry entry stays during an unfinished update");
      assert.equal((await cacheEntries(page, oldEntryBefore.cache)).length, 3, "old game cache stays intact during an unfinished update");
      const oldHtml = await cacheText(page, oldEntryBefore.cache, game.files[0]);
      assert.ok(!oldHtml.includes(fake.marker), "old cache still holds the old version");
      const staged = await stageSnapshot(page);
      assert.deepEqual(staged[stageName], [game.files[0]], "first updated file is staged before interruption");
      await page.close();

      // Reopen the site: the interrupted update is detected and the old copy still plays offline.
      // page.close() can return while the old renderer still handles network
      // responses. Keep the file pending until the next page has restored
      // the queue, so the test actually interrupts the second download.
      page = await newPage(context, bucket, "update-reopen");
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      await waitJobState(page, GLOW, "paused", 12000);
      const interruptedText = await page.locator(`[data-offline-job="${GLOW}"]`).innerText();
      assert.match(interruptedText, /Interrupted/);
      assert.match(interruptedText, /Resume to continue from the saved files/);
      assert.equal(await page.locator(`[data-offline-job="${GLOW}"] .tg-offline-resume`).count(), 1);
      assert.equal((await registryEntry(page, GLOW)).version, game.version, "reopened site keeps the old installed version");
      assert.equal((await cacheEntries(page, oldEntryBefore.cache)).length, 3);
      assert.deepEqual((await stageSnapshot(page))[stageName], [game.files[0]], "only the first file survived interruption");
      gate.release();
      await closeDialog(page);
      await disconnectForReopen(server, context);
      await page.close();
      page = await newPage(context, bucket, "update-offline-old");
      await page.goto(origin + "/?play=" + encodeURIComponent(GLOW), { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.querySelector("#game-dialog")?.open && document.querySelector("#player-loading")?.hidden, null, { timeout: 20000 });
      const oldSrcdoc = await page.evaluate(() => document.querySelector("#game-frame")?.srcdoc || "");
      assert.ok(oldSrcdoc.length > 1000, "old online build still boots offline while an update is paused");
      assert.equal(oldSrcdoc.includes(fake.marker), false, "offline play uses the old copy until the update completes");
      assert.equal(await page.evaluate(() => document.querySelector("#player-recovery")?.hidden), true);
      assert.equal((await page.locator("#tg-net-label").innerText()).trim(), "Offline");
      await closeGame(page);

      // Reconnect; the interrupted job stays paused until resumed. Resume finishes the update.
      server.restore();
      if (!silentReopen) await context.setOffline(false);
      await page.waitForFunction(() => document.querySelector("#tg-net-label")?.textContent === "Online", null, { timeout: silentReopen ? 70000 : 12000 });
      await page.waitForTimeout(500);
      await openDialog(page);
      await waitJobState(page, GLOW, "paused", 10000);
      assert.match(await page.locator(`[data-offline-job="${GLOW}"]`).innerText(), /Interrupted/);
      await page.locator(`[data-offline-job="${GLOW}"] .tg-offline-resume`).click();
      await waitInstalled(page, GLOW, fake.version, 20000);
      await page.waitForFunction(() => !document.querySelector('[data-offline-job="glow-circuit"]'), null, { timeout: 10000 });
      await page.waitForFunction(() => document.querySelector("#tg-offline-updates-count")?.textContent === "0", null, { timeout: 10000 });
      assert.equal(await page.locator("#tg-offline-update-banner").count(), 0);
      assert.match(await page.locator("#tg-offline-status").innerText(), /Glow Circuit updated for offline play/);
      const newEntry = await registryEntry(page, GLOW);
      assert.equal(newEntry.version, fake.version);
      assert.notEqual(newEntry.cache, oldEntryBefore.cache);
      assert.equal((await cacheNames(page)).includes(oldEntryBefore.cache), false, "old cache is deleted only after the update succeeds");
      assert.equal((await cacheEntries(page, newEntry.cache)).length, 3);
      for (const file of game.files) {
        const cached = await cacheText(page, newEntry.cache, file);
        assert.ok(cached === fake.bodies[file], "complete updated file in offline cache: " + file);
      }
      assert.equal(newEntry.bytes, fake.bytes);
      assert.deepEqual(await stageSnapshot(page), {}, "update staging cache is removed after completion");
      const htmlRequests = server.requestsFor(game.files[0]).length;
      const jsRequests = server.requestsFor(game.files[1]).length;
      const coverRequests = server.requestsFor(game.files[2]).length;
      assert.equal(htmlRequests, 2, "staged HTML from the interrupted update was reused after reload");
      assert.equal(jsRequests, 3, `expected 3 script requests across download, interruption and resume, received ${jsRequests}`);
      assert.equal(coverRequests, 2, "cover was fetched once on initial install and once on resume");
      await closeDialog(page);

      // Close, go offline, reopen and play the updated copy.
      await disconnectForReopen(server, context);
      await page.close();
      page = await newPage(context, bucket, "update-offline-new");
      await page.goto(origin + "/?play=" + encodeURIComponent(GLOW), { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.querySelector("#game-dialog")?.open && document.querySelector("#player-loading")?.hidden, null, { timeout: 20000 });
      const newSrcdoc = await page.evaluate(() => document.querySelector("#game-frame")?.srcdoc || "");
      assert.ok(newSrcdoc.includes(fake.marker), "updated files boot offline after closing and reopening");
      assert.equal(await page.evaluate(() => document.querySelector("#player-recovery")?.hidden), true);
      await closeGame(page);
      await page.waitForFunction(() => !document.querySelector("#tg-offline-home")?.hidden, null, { timeout: 8000 });
      assert.equal(await page.evaluate(() => document.querySelectorAll("[data-offline-home-game]").length), 1, "updated game is still listed in the offline library");
      assert.equal(await page.locator(`[data-offline-home-game="${GLOW}"]`).count(), 1, "updated game card is present in the offline home");
      assert.deepEqual(bucket.pages.flatMap(entry => entry.pageErrors), [], "no uncaught page errors in update scenario");
      return { passed: true, checks: ["new manifest version shows individual update notification and estimate", "closing mid-update leaves old copy and registry intact", "reopen marks job Interrupted with saved stage files", "old copy boots offline while update is paused", "resume reuses staged HTML and updates fresh files after reload", "updated copy boots offline after close and reopen"], requestCounts: { html: htmlRequests, js: jsRequests, cover: coverRequests } };
    } finally {
      server.releaseAll();
      server.restore();
      server.clearFaults();
      await context.close();
    }
  },

  async "same-size corrupt update is rejected and the installed level still plays offline"(server, browser) {
    server.clearFaults(); server.clearRequests();
    const context = await contextForReopen(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox" });
    const bucket = { pages: [], label: "integrity" };
    const game = offlineCore.gameById(GLOW);
    const script = game.files[1];
    try {
      let page = await newPage(context, bucket, "integrity");
      await page.goto(server.origin + "/", { waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      await (await ensureCard(page, GLOW)).locator(".tg-offline-download").click();
      const original = await waitInstalled(page, GLOW, game.version);
      await closeDialog(page);
      const fake = fakeGlowRelease();
      const bad = Buffer.from(fake.bodies[script]);
      bad[0] ^= 1;
      server.setManifest(fake.manifest);
      for (const [file, body] of Object.entries(fake.bodies)) server.override(file, file === script ? bad : body);
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      await (await ensureCard(page, GLOW)).locator(".tg-offline-update").tap();
      await waitJobState(page, GLOW, "failed");
      assert.match(await page.locator(`[data-offline-job="${GLOW}"]`).innerText(), /did not match the current release/);
      assert.deepEqual(await registryEntry(page, GLOW), original, "the old version is still installed");
      assert.deepEqual(await stageSnapshot(page), {}, "invalid stage discarded");
      assert.equal((await cacheNames(page)).includes(offlineCore.cacheNameFor(GLOW, fake.version)), false);
      assert.equal(await cacheText(page, original.cache, script), fs.readFileSync(path.join(ROOT, script), "utf8"));
      await page.close();
      await disconnectForReopen(server, context);
      page = await newPage(context, bucket, "play-after-corruption");
      await page.goto(server.origin + "/?play=" + GLOW, { waitUntil: "domcontentloaded" });
      const gameFrame = page.frameLocator("#game-frame");
      await gameFrame.getByRole("button", { name: "Play level 1" }).tap();
      const canvas = gameFrame.locator("canvas");
      const box = await canvas.boundingBox();
      const height = box.height - 61;
      const tile = Math.floor((Math.min(box.width, height) - 14) / 3);
      await canvas.tap({ position: { x: box.width / 2 - tile, y: height / 2 - tile } });
      await page.waitForFunction(() => JSON.parse(window.TurboGameSaves.read("glow-circuit")["glow-circuit:current"] || "null")?.moves > 0);
      assert.deepEqual(bucket.pages.flatMap(entry => entry.pageErrors), []);
      return { passed: true, checks: ["same-length HTTP 200 replacement rejected", "previous game and registry unchanged", "old build played and saved a move with server disconnected"] };
    } finally {
      await context.close();
      server.restore();
      server.clearFaults();
    }
  },

  async "damaged cache detection, repair and persistent storage"(server, browser) {
    server.clearFaults(); server.clearRequests();
    const context = await contextForReopen(browser);
    const bucket = { pages: [], label: "repair" };
    const origin = server.origin;
    try {
      let page = await newPage(context, bucket, "repair-main");
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      const game = offlineCore.gameById("pocket-putt");
      await (await ensureCard(page, "pocket-putt")).locator(".tg-offline-download").click();
      await waitInstalled(page, "pocket-putt", game.version, 20000);
      const entry = await registryEntry(page, "pocket-putt");
      const missingFile = entry.files[0].path;
      await page.evaluate(async ({ cache, file }) => {
        const handle = await caches.open(cache);
        await handle.delete(location.origin + file);
      }, { cache: entry.cache, file: missingFile });
      assert.equal((await cacheEntries(page, entry.cache)).length, entry.files.length - 1);
      await closeDialog(page);
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      await page.waitForFunction(() => document.querySelector("#tg-offline-updates-count")?.textContent === "1", null, { timeout: 12000 });
      const card = await ensureCard(page, "pocket-putt");
      assert.equal(await card.getAttribute("data-offline-status"), "update");
      assert.match(await card.locator(".tg-offline-notice").innerText(), /cached file is missing or damaged.*Update again to repair it.*Progress stays safe/);
      assert.equal((await card.locator(".tg-offline-update").innerText()).trim(), "Repair");
      assert.match(await page.locator("#tg-offline-update-banner").innerText(), /newer or damaged files/);
      await card.locator(".tg-offline-update").click();
      await waitInstalled(page, "pocket-putt", game.version, 20000);
      await page.waitForFunction(() => !document.querySelector('[data-offline-job="pocket-putt"]'), null, { timeout: 10000 });
      await page.waitForFunction(() => document.querySelector("#tg-offline-updates-count")?.textContent === "0", null, { timeout: 10000 });
      assert.equal(await page.locator("#tg-offline-update-banner").count(), 0);
      const repaired = await registryEntry(page, "pocket-putt");
      assert.equal((await cacheEntries(page, repaired.cache)).length, entry.files.length, "repair restores every missing cached file");
      assert.equal(repaired.bytes, game.bytes, "repaired cache matches the release byte size");

      // Corruption can also leave all cache keys and sizes untouched.
      const script = game.files[1];
      await page.evaluate(async ({ name, file }) => {
        const cache = await caches.open(name);
        const response = await cache.match(location.origin + file);
        const bytes = new Uint8Array(await response.arrayBuffer());
        bytes[0] ^= 1;
        await cache.put(location.origin + file, new Response(bytes, { headers: response.headers }));
      }, { name: repaired.cache, file: script });
      await closeDialog(page);
      await openDialog(page);
      await page.waitForFunction(() => document.querySelector("#tg-offline-updates-count")?.textContent === "1");
      const sameSize = await ensureCard(page, game.id);
      assert.match(await sameSize.locator(".tg-offline-notice").innerText(), /does not match its release/);
      assert.match(await page.locator(".tg-offline-stats").innerText(), /0 ready for offline play/);
      assert.match(await page.locator(".tg-offline-stats").innerText(), /1 to repair/);
      await sameSize.getByRole("button", { name: "Repair", exact: true }).click();
      await page.waitForFunction(() => document.querySelector("#tg-offline-updates-count")?.textContent === "0" && !document.querySelector("#tg-offline-queue"));
      assert.equal(await cacheText(page, repaired.cache, script), fs.readFileSync(path.join(ROOT, script), "utf8"));

      // Persistent storage button (real browser API; result depends on browser policy).
      let persistResult = "not offered";
      const persist = page.locator("#tg-offline-persist");
      if (await persist.count()) {
        await persist.click();
        await page.waitForFunction(() => /Persistent storage is (on|off)\./.test(document.querySelector("#tg-offline-persist-note")?.textContent || ""), null, { timeout: 8000 });
        persistResult = (await page.locator("#tg-offline-persist-note").innerText()).trim();
        assert.match(persistResult, /Persistent storage is (on|off)\./);
      } else {
        persistResult = (await page.locator("#tg-offline-persist-note").innerText()).trim();
      }
      await closeDialog(page);

      // Reopen offline and boot the repaired game.
      await disconnectForReopen(server, context);
      await page.close();
      page = await newPage(context, bucket, "repair-offline");
      await page.goto(origin + "/?play=pocket-putt", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.querySelector("#game-dialog")?.open && document.querySelector("#player-loading")?.hidden, null, { timeout: 20000 });
      const frame = page.locator("#game-frame").contentFrame();
      await frame.locator("canvas").first().waitFor({ state: "attached", timeout: 8000 });
      const visual = await frame.locator("body").evaluate(body => {
        const canvas = body.querySelector("canvas");
        return Boolean(canvas && canvas.width > 0 && canvas.height > 0 && canvas.getBoundingClientRect().width > 0);
      });
      assert.equal(visual, true, "repaired game boots offline with a visible canvas");
      assert.equal(await page.evaluate(() => document.querySelector("#player-recovery")?.hidden), true);
      await closeGame(page);
      assert.deepEqual(bucket.pages.flatMap(entry => entry.pageErrors), [], "no uncaught page errors in repair scenario");
      return { passed: true, checks: ["deleted cached file triggers automatic damaged detection and Repair label", "repair restores the full cache and clears the update notification", "a modified script with unchanged length is detected and repaired", "persistent storage action is handled", "repaired game boots offline after close and reopen"], persistResult, blackoutHits: server.state.blackoutRequests.length };
    } finally {
      server.restore();
      await context.close();
    }
  },

  async "low storage preflight, quota failure, offline interruption auto-resume and clear unfinished"(server, browser) {
    server.clearFaults(); server.clearRequests();
    const context = await browser.newContext({ viewport: { width: 1320, height: 920 } });
    const bucket = { pages: [], label: "storage" };
    const origin = server.origin;
    try {
      let page = await newPage(context, bucket, "storage-main");
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      await closeDialog(page);
      await page.evaluate(() => {
        if (!navigator.storage) Object.defineProperty(navigator, "storage", { configurable: true, value: {} });
        Object.defineProperty(navigator.storage, "estimate", {
          configurable: true,
          value: async () => ({ usage: 100 * 1024 * 1024, quota: 100 * 1024 * 1024 + 32 * 1024 })
        });
      });
      await openDialog(page);
      await page.waitForFunction(() => !document.querySelector("#tg-offline-storage-warning")?.hidden, null, { timeout: 8000 });
      const storageText = await page.locator("#tg-offline-storage-browser").innerText();
      assert.match(storageText, /Browser storage used: .+ of .+ free/);
      assert.match(storageText, /KB free|MB free/);
      const warning = await page.locator("#tg-offline-storage-warning").innerText();
      assert.match(warning, /Browser storage is low\. .+ is free\. Remove a download or clear unfinished downloads before adding more games\./);
      assert.ok(Number(await page.locator("#tg-offline-storage-bar").getAttribute("aria-valuenow")) >= 95, "storage bar shows almost full");
      assert.match(await page.locator("#tg-offline-download-estimate").innerText(), /free/);
      await (await ensureCard(page, GLOW)).locator(".tg-offline-download").click();
      await page.waitForFunction(() => /Not enough browser storage/.test(document.querySelector("#tg-offline-status")?.textContent || ""), null, { timeout: 8000 });
      assert.equal(await jobState(page, GLOW), null, "preflight blocks the job before downloading");
      assert.equal((await stored(page)).queue.length, 0);
      assert.equal(await registryEntry(page, GLOW), null);
      assert.equal(server.requestsFor(offlineCore.gameById(GLOW).files[0]).length, 0, "no game file is fetched when storage is too low");
      await closeDialog(page);
      // If the browser stops exposing its quota, a stale low value must not
      // permanently block downloads or show a misleading empty progress bar.
      await page.evaluate(() => Object.defineProperty(navigator.storage, "estimate", {
        configurable: true, value: async () => { throw new Error("Storage estimate not available"); }
      }));
      await openDialog(page);
      await page.waitForFunction(() => document.querySelector("#tg-offline-storage-browser")?.textContent.includes("doesn’t report available storage"));
      assert.equal(await page.locator("#tg-offline-storage-bar").isVisible(), false);
      assert.equal(await page.locator("#tg-offline-storage-warning").isVisible(), false);
      assert.doesNotMatch(await page.locator("#tg-offline-download-estimate").innerText(), /free/);
      await closeDialog(page);
      await page.evaluate(() => { delete navigator.storage.estimate; });
      await openDialog(page);
      await page.waitForFunction(() => document.querySelector("#tg-offline-storage-warning")?.hidden === true, null, { timeout: 8000 });

      // Simulate a browser quota failure on Cache.put for one game, then retry.
      await page.evaluate(() => {
        const original = Cache.prototype.put;
        Cache.prototype.put = function patchedPut(request, response) {
          const url = typeof request === "string" ? request : request?.url || "";
          if (window.__tgQuotaFail && url.includes("skyline-sprint")) {
            return Promise.reject(new DOMException("Quota exceeded (injected)", "QuotaExceededError"));
          }
          return original.call(this, request, response);
        };
        window.__tgQuotaFail = true;
      });
      const sky = offlineCore.gameById("skyline-sprint");
      await (await ensureCard(page, "skyline-sprint")).locator(".tg-offline-download").click();
      await waitJobState(page, "skyline-sprint", "failed", 12000);
      const quotaStatus = await page.locator("#tg-offline-status").innerText();
      assert.match(quotaStatus, /Skyline Sprint could not be saved\. Browser storage is full\. Nothing was installed/);
      assert.match(await page.locator('[data-offline-job="skyline-sprint"]').innerText(), /Browser storage is full/);
      assert.equal(await registryEntry(page, "skyline-sprint"), null);
      assert.equal((await cacheNames(page)).some(name => name.includes("skyline-sprint")), false, "quota failure removes the staging cache");
      await page.evaluate(() => { window.__tgQuotaFail = false; });
      await page.locator('[data-offline-job="skyline-sprint"] .tg-offline-retry').click();
      await waitInstalled(page, "skyline-sprint", sky.version, 20000);
      await page.waitForFunction(() => !document.querySelector('[data-offline-job="skyline-sprint"]'), null, { timeout: 10000 });
      assert.match(await page.locator("#tg-offline-status").innerText(), /Skyline Sprint is ready for offline play/);

      // Lose the connection mid-download: job waits for internet and resumes on reconnect.
      const pocket = offlineCore.gameById("pocket-putt");
      const pocketGate = server.holdNext(pocket.files[0], 1);
      await (await ensureCard(page, "pocket-putt")).locator(".tg-offline-download").click();
      await waitJobState(page, "pocket-putt", "running", 10000);
      for (let i = 0; i < 120 && !pocketGate.entered; i += 1) await sleep(50);
      assert.equal(pocketGate.entered, true);
      await context.setOffline(true);
      await page.waitForFunction(() => document.querySelector("#tg-net-label")?.textContent === "Offline", null, { timeout: 8000 });
      server.blackout();
      pocketGate.drop();
      await waitJobState(page, "pocket-putt", "paused", 15000);
      const offlinePausedText = await page.locator('[data-offline-job="pocket-putt"]').innerText();
      assert.match(offlinePausedText, /Waiting for internet/);
      const offlineQueue = (await stored(page)).queue;
      assert.equal(offlineQueue.find(job => job.id === "pocket-putt").reason, "offline");
      assert.equal((await page.locator("#tg-net-label").innerText()).trim(), "Offline");
      server.restore();
      await context.setOffline(false);
      await page.waitForFunction(() => document.querySelector("#tg-net-label")?.textContent !== "Offline" && document.querySelector("#tg-net-label")?.textContent !== "Syncing", null, { timeout: 12000 });
      await waitInstalled(page, "pocket-putt", pocket.version, 20000);
      await page.waitForFunction(() => !document.querySelector('[data-offline-job="pocket-putt"]'), null, { timeout: 10000 });
      assert.equal((await stored(page)).queue.length, 0, "offline-paused job resumes automatically and leaves the queue");

      // Pause another game with one staged file, then clear unfinished downloads.
      const little = offlineCore.gameById("little-match");
      const littleGate = server.holdNext(little.files[1], 1);
      await (await ensureCard(page, "little-match")).locator(".tg-offline-download").click();
      await poll(async () => Object.entries(await stageSnapshot(page)).some(([name, files]) => name.startsWith("tg-offline-stage-little-match-") && files.length >= 1), 15000, "little-match staging cache with first file");
      for (let i = 0; i < 120 && !littleGate.entered; i += 1) await sleep(50);
      await page.locator('[data-offline-job="little-match"] .tg-offline-pause').click();
      await waitJobState(page, "little-match", "paused", 15000);
      littleGate.release();
      await page.waitForFunction(() => {
        const button = document.querySelector("#tg-offline-clear-unfinished");
        return button && !button.disabled;
      }, null, { timeout: 10000 });
      assert.ok(Object.keys(await stageSnapshot(page)).some(name => name.startsWith("tg-offline-stage-little-match-")), "paused game keeps partial staged files");
      const installedBeforeClear = await installedIds(page);
      await page.locator("#tg-offline-clear-unfinished").click();
      await page.waitForFunction(() => /Cleared 1 unfinished download/.test(document.querySelector("#tg-offline-status")?.textContent || ""), null, { timeout: 10000 });
      assert.match(await page.locator("#tg-offline-status").innerText(), /Installed games, saves and scores were not changed/);
      assert.deepEqual(await stageSnapshot(page), {}, "clear unfinished deletes all staging caches");
      assert.equal(await page.locator("#tg-offline-queue-section").count(), 0, "queue is empty after clearing unfinished downloads");
      assert.deepEqual(await installedIds(page), installedBeforeClear, "installed games stay after clearing unfinished downloads");
      assert.equal((await stored(page)).queue.length, 0);
      await closeDialog(page);
      assert.deepEqual(bucket.pages.flatMap(entry => entry.pageErrors), [], "no uncaught page errors in storage scenario");
      return { passed: true, checks: ["low-storage bar, warning and preflight block before any fetch", "injected Cache.put quota failure fails safely and retry succeeds", "connection loss pauses job as waiting for internet and reconnect auto-resumes it", "clear unfinished deletes staging caches and queue while keeping installed games"], lowStorageText: storageText };
    } finally {
      server.releaseAll();
      server.restore();
      await context.close();
    }
  },

  async "service worker release handoff, future-file bypass and preserved offline games"(server, browser) {
    server.clearFaults(); server.clearRequests();
    const context = await contextForReopen(browser);
    const bucket = { pages: [], label: "release" };
    const origin = server.origin;
    try {
      let page = await newPage(context, bucket, "release-old");
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      await waitOnlineReady(page);
      await openDialog(page);
      const game = offlineCore.gameById(GLOW);
      await (await ensureCard(page, GLOW)).locator(".tg-offline-download").click();
      await waitInstalled(page, GLOW, game.version, 20000);
      await closeDialog(page);
      await page.evaluate(() => {
        window.TurboGameSaves.write("glow-circuit", { "glow-circuit:highScore": "12" });
      });
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("turbogames:offline:scores") || "{}")["glow-circuit"]?.score === 12, null, { timeout: 8000 });
      const oldShellName = offlineCore.shellCacheName(offlineCore.SHELL_VERSION);
      const entryBefore = await registryEntry(page, GLOW);

      // Keep a real response open. A connected browser with a stalled
      // network should receive its installed script before we release it.
      const installedApp = await cacheText(page, oldShellName, "/app.js");
      assert.ok(installedApp?.length);
      const pending = server.holdNext("/app.js");
      try {
        const start = Date.now();
        await page.evaluate(() => {
          fetch("/app.js", { cache: "no-store" }).then(response => response.text())
            .then(text => { window.stalledResult = text; }).catch(() => { window.stalledResult = ""; });
        });
        await poll(() => pending.entered, 4000, "server is holding the script request");
        await page.waitForFunction(() => typeof window.stalledResult === "string", null, { timeout: 10000 });
        assert.ok(Date.now() - start >= 3800, "the worker gave the network a chance");
        assert.ok(await page.evaluate(text => window.stalledResult === text, installedApp),
          "the stalled network request returned the cached app script");
      } finally { pending.release(); }

      const newVersion = "2026-12-26.4";
      const newShellName = offlineCore.shellCacheName(newVersion);
      const oldSw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
      const oldCore = fs.readFileSync(path.join(ROOT, "offline-core.js"), "utf8");
      const newSw = oldSw.replace(`const SW_VERSION = "${offlineCore.SHELL_VERSION}";`, `const SW_VERSION = "${newVersion}";`);
      const newCore = oldCore.replace(`const SHELL_VERSION = "${offlineCore.SHELL_VERSION}";`, `const SHELL_VERSION = "${newVersion}";`);
      assert.notEqual(newSw, oldSw); assert.notEqual(newCore, oldCore);
      const newManifest = JSON.parse(JSON.stringify(baseManifest));
      newManifest.shell = newVersion;
      server.override("/sw.js", newSw);
      server.override("/offline-core.js", newCore);
      server.setManifest(newManifest);

      await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        await registration.update();
      });
      await poll(async () => { const names = await cacheNames(page); return names.includes(newShellName) && !names.includes(oldShellName); }, 30000, "new shell cache active and old shell cache removed");
      await page.waitForTimeout(700);
      await openDialog(page);
      await page.waitForSelector("#tg-offline-reload", { timeout: 10000 });
      const reloadAlert = await page.locator(".tg-offline-update-app").innerText();
      assert.match(reloadAlert, /New offline app files are ready\. Reload the page to use them/);
      assert.match(reloadAlert, /Reload now/);
      assert.match(await page.locator("#tg-offline-dialog").innerText(), new RegExp(`Shared app files: version ${newVersion.replace(/\./g, "\\.")}`));
      assert.equal(await page.locator("#tg-offline-installed-count").innerText(), "1", "installed games survive the worker update");
      assert.equal((await cacheNames(page)).includes(oldShellName), false, "old shell cache is removed after the new worker activates");
      assert.equal((await cacheEntries(page, newShellName)).length, offlineCore.SHELL_FILES.length);
      assert.equal((await registryEntry(page, GLOW)).cache, entryBefore.cache, "game cache entry survives the shell update");
      assert.equal((await stored(page)).scores[GLOW].score, 12, "scores survive the shell update");

      // Reload into the new release.
      await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), page.locator("#tg-offline-reload").click()]);
      await waitOnlineReady(page);
      await openDialog(page);
      assert.equal(await page.locator("#tg-offline-reload").count(), 0, "reload clears the update notice");
      assert.match(await page.locator("#tg-offline-dialog").innerText(), new RegExp(`Shared app files: version ${newVersion.replace(/\./g, "\\.")}`));
      assert.equal(await page.locator("#tg-offline-installed-count").innerText(), "1");
      assert.match(await (await ensureCard(page, GLOW)).innerText(), /Ready offline/);
      assert.match(await page.locator(`#tg-offline-scores [data-offline-score="${GLOW}"]`).innerText(), /12/);

      // A file added in a future release is fetched from the network and never added to a cache.
      server.override("/future-release.txt", "future release file");
      const namesBeforeFuture = await cacheNames(page);
      const future = await page.evaluate(async () => {
        const response = await fetch("/future-release.txt", { cache: "no-store" });
        return { status: response.status, text: await response.text() };
      });
      assert.equal(future.status, 200);
      assert.equal(future.text, "future release file");
      const namesAfterFuture = await cacheNames(page);
      assert.deepEqual(namesAfterFuture, namesBeforeFuture, "unknown future release paths bypass the worker without creating caches");
      const cachedFuture = await page.evaluate(async () => {
        for (const name of await caches.keys()) {
          const cache = await caches.open(name);
          if (await cache.match(location.origin + "/future-release.txt")) return name;
        }
        return null;
      });
      assert.equal(cachedFuture, null, "future release file was not cached");
      await closeDialog(page);

      // Offline close and reopen with the new release and preserved game.
      await disconnectForReopen(server, context);
      await page.close();
      page = await newPage(context, bucket, "release-new-offline");
      await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.querySelector("#tg-net-status")?.dataset.state === "offline" && !document.querySelector("#tg-offline-home")?.hidden, null, { timeout: 15000 });
      await page.waitForFunction(() => document.querySelectorAll("[data-offline-home-game]").length === 1, null, { timeout: 10000 });
      assert.match(await page.locator(`[data-offline-home-game="${GLOW}"]`).innerText(), /Ready offline/);
      await page.locator(`[data-offline-home-game="${GLOW}"] .tg-offline-play`).click();
      await page.waitForFunction(() => document.querySelector("#game-dialog")?.open && document.querySelector("#player-loading")?.hidden, null, { timeout: 20000 });
      assert.equal(await page.evaluate(() => document.querySelector("#player-recovery")?.hidden), true);
      assert.ok((await page.evaluate(() => document.querySelector("#game-frame")?.srcdoc || "")).length > 1000);
      await closeGame(page);
      await openDialog(page);
      assert.match(await page.locator("#tg-offline-dialog").innerText(), new RegExp(`Shared app files: version ${newVersion.replace(/\./g, "\\.")}`));
      assert.equal((await page.locator("#tg-offline-connection").innerText()).trim(), "Offline");
      assert.match(await page.locator(`#tg-offline-scores [data-offline-score="${GLOW}"]`).innerText(), /12/);
      await closeDialog(page);
      assert.deepEqual(bucket.pages.flatMap(entry => entry.pageErrors), [], "no uncaught page errors in release scenario");
      return { passed: true, checks: ["new worker installs new shell cache and removes the old shell cache", "old page shows reload notice after controller change", "reload activates the new release and keeps installed games and scores", "future release file bypasses the worker and is not cached", "new release boots the preserved game offline after close and reopen"], newVersion };
    } finally {
      server.releaseAll();
      server.restore();
      server.clearFaults();
      await context.close();
    }
  }
};

(async () => {
  const server = createOfflineTestServer();
  const info = await server.started;
  server.origin = info.origin;
  server.url = info.url;
  const browser = await launch();
  let failed = 0;
  try {
    for (const [name, run] of Object.entries(SCENARIOS)) {
      const started = Date.now();
      const entry = { name, passed: false, ms: 0 };
      console.log(`\n== ${name}`);
      try {
        const result = await run(server, browser);
        Object.assign(entry, result);
        entry.passed = true;
        console.log(`PASS (${Date.now() - started} ms)`);
        if (result.checks) for (const check of result.checks) console.log(`  - ${check}`);
      } catch (error) {
        failed += 1;
        entry.error = String(error.stack || error);
        console.log(`FAIL (${Date.now() - started} ms): ${entry.error}`);
      }
      entry.ms = Date.now() - started;
      report.scenarios.push(entry);
    }
  } finally {
    await browser.close();
    await server.close();
  }
  report.passed = failed === 0 && report.scenarios.every(scenario => scenario.passed) && report.pageErrors.length === 0;
  report.finishedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.log(`\nScenarios: ${report.scenarios.filter(scenario => scenario.passed).length}/${report.scenarios.length} passed, page errors: ${report.pageErrors.length}, console errors recorded: ${report.consoleErrors.length}`);
  if (report.pageErrors.length) console.log("Page errors:", report.pageErrors.slice(0, 10));
  console.log(`Report: ${reportPath}`);
  if (!report.passed) process.exit(1);
})().catch(error => {
  report.error = String(error.stack || error);
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.error(error);
  process.exit(1);
});
