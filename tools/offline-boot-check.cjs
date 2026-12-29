#!/usr/bin/env node
/* Offline library boot check. Downloads every compatible first-party original
   from the target site, closes the site, switches the browser context offline,
   reopens the site and boots every installed game from its offline cache.
   Runs in headless Chromium with Playwright context.setOffline(true), which is
   browser-emulated offline mode. No physical device is used. */
"use strict";
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const assert = require("node:assert/strict");
const pw = require("playwright");
const manifest = require("../offline-manifest.json");
const offlineCore = require("../offline-core.js");
const { createOfflineTestServer } = require("./offline-test-server.cjs");
const { createBlockProxy } = require("./offline-block-proxy.cjs");

const externalSite = process.env.TURBO_TEST_URL || "";
let site = externalSite ? new URL(externalSite) : null;
let reportPath = process.env.TURBO_REPORT_PATH || "";
let testServer = null;
let blockProxy = null;
const expectedGames = manifest.games.slice().sort((a, b) => a.id.localeCompare(b.id));
const report = {
  passed: false,
  site: externalSite || "local test server",
  method: "Chromium headless with real Service Worker and Cache Storage; Playwright context.setOffline(true) at the browser context level; site closed and reopened. Because this Chromium build allows service-worker network fetches to bypass context offline emulation, the local run cuts every HTTP connection at its test server, and a hosted HTTPS run blocks all browser connections through a local tunnel proxy while offline. Browser-emulated offline, not a physical device.",
  startedAt: new Date().toISOString(),
  shellVersion: manifest.shell,
  expectedCount: expectedGames.length,
  installedCount: 0,
  downloadMs: 0,
  offlineHome: null,
  cacheAudit: null,
  games: [],
  failed: [],
  pageErrors: [],
  consoleErrors: []
};

function launchOptions(proxyUrl) {
  const options = {
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE || undefined,
    headless: true,
    args: ["--no-sandbox"]
  };
  if (proxyUrl) options.proxy = { server: proxyUrl };
  return options;
}
function track(page, label) {
  page.on("pageerror", error => report.pageErrors.push(`${label}: ${error.message}`));
  page.on("console", message => {
    if (message.type() === "error") report.consoleErrors.push(`${label}: ${message.text()}`);
  });
}
async function waitForServiceWorker(page) {
  await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) throw new Error("No service worker support");
    const registration = await navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" });
    await navigator.serviceWorker.ready;
    return Boolean(registration);
  });
}
async function auditCaches(page, origin) {
  return page.evaluate(async expected => {
    const names = (await caches.keys()).sort();
    const shellName = expected.names.shell;
    const registryName = "tg-offline-registry";
    const expectedShell = new Set(expected.shellFiles.map(file => new URL(file, location.origin).href));
    const allowedGames = new Map(expected.games.map(game => [game.id, { version: game.version, files: game.files, bytes: game.bytes }]));
    const issues = [];
    const summary = { caches: names, shellEntries: 0, gameCaches: 0, gameEntries: 0, exactCopies: 0, gameBytes: 0, registryGames: 0 };
    const registry = await caches.open(registryName);
    const registryKeys = (await registry.keys()).map(request => new URL(request.url).pathname).sort();
    if (registryKeys.join(",") !== "/__tg_offline__/games,/__tg_offline__/shell") issues.push(`registry keys: ${registryKeys.join(",")}`);
    const gamesBody = await (await registry.match(new URL("/__tg_offline__/games", location.origin).href))?.json();
    const installed = gamesBody?.games || {};
    summary.registryGames = Object.keys(installed).length;
    const shellCache = await caches.open(shellName);
    const shellRequests = await shellCache.keys();
    summary.shellEntries = shellRequests.length;
    for (const request of shellRequests) {
      if (!expectedShell.has(request.url)) issues.push(`unexpected shell entry ${request.url}`);
      if (new URL(request.url).origin !== location.origin) issues.push(`cross-origin shell entry ${request.url}`);
    }
    const keepCaches = new Set([shellName, registryName]);
    for (const [id, entry] of Object.entries(installed)) {
      const expectedGame = allowedGames.get(id);
      if (!expectedGame) { issues.push(`unknown installed game ${id}`); continue; }
      if (!names.includes(entry.cache)) { issues.push(`missing cache for ${id}`); continue; }
      keepCaches.add(entry.cache);
      summary.gameCaches += 1;
      const cache = await caches.open(entry.cache);
      const requests = await cache.keys();
      const expectedFiles = new Set(expectedGame.files.map(file => new URL(file, location.origin).href));
      let bytes = 0;
      for (const request of requests) {
        if (!expectedFiles.has(request.url)) issues.push(`unexpected entry ${request.url} in ${entry.cache}`);
        if (new URL(request.url).origin !== location.origin) issues.push(`cross-origin game entry ${request.url}`);
        const blob = await (await cache.match(request)).blob();
        const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
        const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
        if (hash === expected.hashes[new URL(request.url).pathname]) summary.exactCopies += 1;
        else issues.push(`${id} cache differs from the checkout at ${request.url}`);
        bytes += blob.size;
        summary.gameEntries += 1;
      }
      summary.gameBytes += bytes;
      if (requests.length !== expectedGame.files.length) issues.push(`${id} cache has ${requests.length} files, expected ${expectedGame.files.length}`);
      if (bytes !== entry.bytes) issues.push(`${id} cache holds ${bytes} bytes, registry says ${entry.bytes}`);
      if (entry.version !== expectedGame.version) issues.push(`${id} version ${entry.version} is not current ${expectedGame.version}`);
    }
    for (const name of names) {
      if (!keepCaches.has(name)) issues.push(`unexpected cache ${name}`);
      if (/proxy|api|turbofile|personal/i.test(name)) issues.push(`forbidden cache name ${name}`);
    }
    return { summary, issues };
  }, {
    names: { shell: "tg-offline-shell-" + manifest.shell.replace(/\./g, "-") },
    shellFiles: offlineCore.SHELL_FILES,
    hashes: Object.fromEntries(manifest.games.flatMap(game => game.files).map(file => [
      file, createHash("sha256").update(fs.readFileSync(path.join(__dirname, "..", file))).digest("hex")
    ])),
    games: manifest.games.map(game => ({ id: game.id, version: game.version, files: game.files, bytes: game.bytes }))
  });
}

(async () => {
  assert.equal(expectedGames.length, 72, "manifest should list all compatible first-party originals");
  if (!site) {
    testServer = createOfflineTestServer();
    const info = await testServer.started;
    site = new URL(info.url);
  }
  if (!reportPath) reportPath = path.join("reports", `offline-boot-check-${testServer ? "local" : site.hostname + (site.port ? "-" + site.port : "")}.json`);
  report.site = site.origin;
  if (!testServer && site.protocol === "https:" && process.env.TURBO_NO_PROXY !== "1") {
    blockProxy = createBlockProxy(site);
    const proxyInfo = await blockProxy.started;
    report.proxy = proxyInfo.url;
  }
  const browser = await pw.chromium.launch(launchOptions(report.proxy));
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  let page = await context.newPage();
  track(page, "online");
  await page.goto(site.href, { waitUntil: "domcontentloaded" });
  await waitForServiceWorker(page);
  await page.waitForFunction(() => document.querySelector("#tg-net-status")?.dataset.state === "online", null, { timeout: 15000 });
  await page.waitForTimeout(600);
  await page.locator("#tg-net-status").click();
  await page.waitForSelector("#tg-offline-download-all");
  await page.waitForFunction(() => document.querySelector("#tg-offline-installed-count")?.textContent === "0", null, { timeout: 10000 });
  const before = await page.evaluate(() => ({
    downloadAll: document.querySelector("#tg-offline-download-all")?.textContent,
    manifest: Boolean(document.querySelector("#tg-offline-download-all")?.disabled === false)
  }));
  assert.match(before.downloadAll || "", /72/, "Download all should offer all 72 games");
  const downloadStart = Date.now();
  await page.locator("#tg-offline-download-all").click();
  await page.waitForFunction(() => {
    const count = document.querySelector("#tg-offline-installed-count")?.textContent;
    return count === "72" && !document.querySelector("#tg-offline-queue-section");
  }, null, { timeout: 180000 });
  report.downloadMs = Date.now() - downloadStart;
  report.installedCount = Number(await page.locator("#tg-offline-installed-count").textContent());
  const onlineState = await page.evaluate(async () => {
    const registry = await caches.open("tg-offline-registry");
    const games = await (await registry.match(location.origin + "/__tg_offline__/games")).json();
    const metrics = JSON.parse(localStorage.getItem("turbogames:offline:metrics") || "{}");
    const ach = JSON.parse(localStorage.getItem("turbogames:plus:stats") || "{}").unlocked || {};
    return {
      registryGames: Object.keys(games.games).length,
      everInstalled: Object.keys(metrics.everInstalled || {}).length,
      downloadAchievements: Object.keys(ach).filter(id => id.startsWith("offline-")).sort(),
      status: document.querySelector("#tg-offline-status")?.textContent,
      updates: document.querySelector("#tg-offline-updates-count")?.textContent
    };
  });
  assert.equal(onlineState.registryGames, 72, "all 72 games must be registered");
  assert.equal(onlineState.everInstalled, 72, "all 72 games counted in offline metrics");
  assert.equal(onlineState.updates, "0");
  report.cacheAudit = await auditCaches(page, site.origin);
  assert.deepEqual(report.cacheAudit.issues, [], `cache allowlist issues: ${report.cacheAudit.issues.join("; ")}`);
  assert.equal(report.cacheAudit.summary.exactCopies, expectedGames.flatMap(game => game.files).length);

  await page.locator("#tg-offline-dialog").evaluate(dialog => dialog.close());
  if (testServer) testServer.blackout();
  if (blockProxy) blockProxy.block();
  await context.setOffline(true);
  await page.close();
  page = await context.newPage();
  track(page, "offline");
  await page.goto(site.href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector("#tg-net-status")?.dataset.state === "offline", null, { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector("#tg-offline-home")?.hidden && document.querySelectorAll("[data-offline-home-game]").length === 72, null, { timeout: 15000 });
  report.offlineHome = await page.evaluate(() => ({
    label: document.querySelector("#tg-net-label")?.textContent,
    meta: document.querySelector("#tg-offline-home-meta")?.textContent,
    cards: document.querySelectorAll("[data-offline-home-game]").length,
    controller: Boolean(navigator.serviceWorker.controller),
    offlineData: document.documentElement.dataset.offline,
    note: document.querySelector("#tg-offline-home-note")?.textContent
  }));
  assert.equal(report.offlineHome.controller, true, "service worker must control the reopened offline page");
  assert.equal(report.offlineHome.cards, 72);
  assert.equal(report.offlineHome.label, "Offline");

  // Offline library search: one matching title, no matches and clear.
  const homeSearch = page.locator("#tg-offline-home-search");
  await homeSearch.fill("snake");
  await page.waitForTimeout(150);
  const snakeMatches = await page.locator("[data-offline-home-game]").evaluateAll(nodes => nodes.map(node => node.dataset.offlineHomeGame));
  assert.ok(snakeMatches.length >= 1 && snakeMatches.every(id => /snake/i.test(id)), `snake search matches ${snakeMatches.join(",")}`);
  await page.locator("#tg-offline-home-clear").click();
  assert.equal(await page.locator("[data-offline-home-game]").count(), 72, "clearing offline search restores the library");
  await homeSearch.fill("zzzz-no-such-game");
  await page.waitForTimeout(150);
  assert.equal(await page.locator("[data-offline-home-game]").count(), 0);
  assert.match(await page.locator("#tg-offline-home").innerText(), /No downloaded games match this search/);
  await homeSearch.fill("");
  await page.waitForTimeout(150);
  assert.equal(await page.locator("[data-offline-home-game]").count(), 72);

  // Play the first arcade original from the dedicated offline home, then boot every game via offline deep links.
  await page.locator('[data-offline-home-game="glow-circuit"] .tg-offline-play').click();
  await page.waitForFunction(() => document.querySelector("#game-dialog")?.open && document.querySelector("#player-loading")?.hidden, null, { timeout: 20000 });
  const homePlay = await page.evaluate(() => ({
    title: document.querySelector("#dialog-title")?.textContent,
    recoveryHidden: document.querySelector("#player-recovery")?.hidden,
    offline: document.documentElement.dataset.offline
  }));
  assert.equal(homePlay.title, "Glow Circuit");
  assert.equal(homePlay.recoveryHidden, true);
  await page.locator("#game-dialog").evaluate(dialog => dialog.close());

  for (const game of expectedGames) {
    const started = Date.now();
    const entry = { id: game.id, ok: false, ms: 0 };
    try {
      await page.goto(new URL(`?play=${encodeURIComponent(game.id)}`, site).href, { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForFunction(() => document.querySelector("#game-dialog")?.open && document.querySelector("#player-loading")?.hidden, null, { timeout: 20000 });
      const frame = page.locator("#game-frame").contentFrame();
      await frame.locator("canvas, main, .tgo-wrap, #tgo-wrap").first().waitFor({ state: "attached", timeout: 8000 });
      await page.waitForTimeout(120);
      const details = await page.evaluate(() => ({
        title: document.querySelector("#dialog-title")?.textContent || "",
        recoveryHidden: Boolean(document.querySelector("#player-recovery")?.hidden),
        coverRequests: performance.getEntriesByType("resource").filter(e => new URL(e.name).pathname.startsWith("/assets/covers/")).length,
        srcdocBytes: (document.querySelector("#game-frame")?.srcdoc || "").length,
        offline: document.documentElement.dataset.offline === "on",
        onlineLabel: document.querySelector("#tg-net-label")?.textContent
      }));
      const visual = await frame.locator("body").evaluate(body => {
        const canvas = body.querySelector("canvas");
        const rect = canvas?.getBoundingClientRect();
        const bodyChildren = body.children.length;
        return {
          canvas: Boolean(canvas && canvas.width > 0 && canvas.height > 0 && rect && rect.width > 0 && rect.height > 0),
          bodyChildren,
          hasContent: Boolean((body.innerText || "").trim().length || bodyChildren)
        };
      });
      entry.title = details.title;
      entry.ms = Date.now() - started;
      entry.srcdocBytes = details.srcdocBytes;
      entry.coverRequests = details.coverRequests;
      entry.check = { recoveryHidden: details.recoveryHidden, offline: details.offline, label: details.onlineLabel, ...visual };
      const rendered = visual.canvas || visual.bodyChildren >= 2;
      entry.ok = Boolean(details.offline && details.recoveryHidden && details.srcdocBytes > 0 && rendered && visual.hasContent && details.title);
      if (!entry.ok) entry.reason = "boot check failed: " + JSON.stringify(entry.check);
    } catch (error) {
      entry.ms = Date.now() - started;
      entry.reason = String(error.message || error).split("\n")[0].slice(0, 200);
      entry.diagnostics = await page.evaluate(() => ({
        player: document.querySelector("#game-dialog")?.innerText.slice(0, 240),
        label: document.querySelector("#tg-net-label")?.textContent,
        scriptBytes: document.querySelector("#game-frame")?.srcdoc?.length,
        resources: performance.getEntriesByType("resource").length
      })).catch(() => null);
    }
    report.games.push(entry);
    if (!entry.ok) report.failed.push(entry);
    console.log(`${entry.ok ? "PASS" : "FAIL"} ${game.id} ${entry.title ? `(${entry.title}) ` : ""}${entry.ms}ms${entry.reason ? " " + entry.reason : ""}`);
  }
  report.verifiedCount = report.games.filter(game => game.ok).length;
  if (report.games.at(-1)?.ok) {
    await page.locator("#close-dialog").click();
    await page.waitForFunction(count => document.querySelectorAll("[data-offline-home-game] img[src]").length === count,
      expectedGames.length, { timeout: 15000 });
    report.offlineHome.cardsAfterPlay = await page.locator("[data-offline-home-game]").count();
    assert.ok(report.games.every(game => !game.ok || game.coverRequests < expectedGames.length),
      "The player downloaded an entire library of covers behind the game");
  }
  report.verifiedTitles = report.games.filter(game => game.ok).map(game => ({ id: game.id, title: game.title }));
  report.networkCut = {
    contextOffline: true,
    serverBlackout: Boolean(testServer),
    blackoutRequests: testServer ? testServer.state.blackoutRequests.length : null,
    blackoutPaths: testServer ? [...new Set(testServer.state.blackoutRequests.map(entry => entry.path))].slice(0, 12) : [],
    proxyBlocked: Boolean(blockProxy),
    proxyBlockedConnections: blockProxy ? blockProxy.state.blockedConnections : null,
    proxyTunnels: blockProxy ? blockProxy.state.tunnels : null
  };
  report.passed = report.failed.length === 0 && report.pageErrors.length === 0;
  report.finishedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  await browser.close();
  if (blockProxy) await blockProxy.close();
  if (testServer) await testServer.close();
  console.log(`\nInstalled ${report.installedCount} in ${report.downloadMs} ms; offline verified ${report.verifiedCount}/${expectedGames.length}.`);
  if (report.pageErrors.length) console.log("Page errors:", report.pageErrors.slice(0, 8));
  if (report.consoleErrors.length) console.log("Console errors:", report.consoleErrors.slice(0, 8));
  console.log(`Report: ${reportPath}`);
  if (!report.passed) process.exit(1);
})().catch(error => {
  report.error = String(error.stack || error);
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.error(error);
  process.exit(1);
});
