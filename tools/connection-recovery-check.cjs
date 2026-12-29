// Test the actual player, service worker and network sockets. Only this browser
// loses connectivity. The first outage deliberately leaves navigator.onLine true.
const assert = require("node:assert/strict");
const { join } = require("node:path");
const { chromium } = require("playwright");
const { createBlockProxy } = require("./offline-block-proxy.cjs");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const gate = createBlockProxy(site);

async function state(page) {
  return page.evaluate(() => ({
    browser: navigator.onLine,
    pill: document.querySelector("#tg-net-status").dataset.state,
    offline: !document.querySelector("#tg-offline-home").hidden,
    proxy: TurboProxy.routingStatus().state,
    frames: document.querySelectorAll("#game-frame").length
  }));
}
async function waitForNetwork(page, online, timeout = 30000) {
  await page.waitForFunction(expected => {
    const pill = document.querySelector("#tg-net-status")?.dataset.state;
    return pill === (expected ? "online" : "offline")
      && document.querySelector("#tg-offline-home")?.hidden === expected
      && window.TurboProxy?.routingStatus().state === (expected ? "active" : "offline");
  }, online, { timeout });
  console.log(await state(page));
}
async function reachSite(page) {
  return page.evaluate(() => fetch("/index.html", { method: "HEAD", cache: "no-store" })
    .then(r => r.status).catch(() => -1));
}
function progress() {
  const data = TurboGameSaves.read("glow-circuit");
  const current = JSON.parse(data["glow-circuit:current"] || "null");
  return current?.moves > 0 ? current : null;
}

async function checkRetry(page, saved) {
  // Lose the route without an offline event. A player can ask for an
  // immediate check instead of waiting through the automatic backoff.
  gate.block();
  await page.goto(site.href, { waitUntil: "domcontentloaded" });
  await waitForNetwork(page, false);
  const retry = page.getByRole("button", { name: "Check now for an internet connection" });
  await retry.waitFor();
  const version = await page.evaluate(() => TurboOfflineCore.SHELL_VERSION);
  for (const [width, height] of [[320, 568], [568, 320], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await retry.scrollIntoViewIfNeeded();
    const buttons = await page.locator(".tg-offline-banner-actions button").evaluateAll(nodes =>
      nodes.map(node => {
        const box = node.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth && box.height >= 44 && box.width >= 44;
      }));
    assert.deepEqual(buttons, [true, true], "Offline actions at " + width);
    if (process.env.TURBO_ARTIFACT_DIR) await page.screenshot({
      path: join(process.env.TURBO_ARTIFACT_DIR, "offline-banner-" + width + ".jpg")
    });
  }
  await retry.tap();
  await page.waitForFunction(() => document.querySelector("#tg-offline-banner-text").textContent.startsWith("Still offline."));
  assert.equal((await state(page)).browser, true);
  assert.deepEqual(await page.evaluate(progress), saved);
  const start = Date.now();
  gate.unblock();
  await retry.tap();
  await waitForNetwork(page, true);
  await page.locator("#tg-offline-banner").waitFor({ state: "hidden" });
  assert.deepEqual(await page.evaluate(progress), saved);
  console.log("PASS Check now", version, "reconnected in", Date.now() - start, "ms with the save intact");
}

(async () => {
  const proxy = await gate.started;
  const browser = await chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE,
    proxy: { server: proxy.url, bypass: "<-loopback>" },
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-quic"]
  });
  try {
    const errors = [];
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const newPage = async () => {
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      page.on("pageerror", error => errors.push(error.message));
      await page.addLocatorHandler(page.locator("#tg-levelup-close"), reward => reward.tap());
      return page;
    };
    let page = await newPage();
    await page.goto(new URL("?panel=proxies", site).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboProxy?.status().ok && navigator.serviceWorker.controller);
    await page.locator("label[for=tg-proxy-toggle]").tap();
    await waitForNetwork(page, true);
    await page.keyboard.press("Escape");
    await context.setOffline(true);
    await waitForNetwork(page, false);
    await page.getByRole("heading", { name: "No offline games yet" }).waitFor();
    assert.equal(await page.locator("#tg-offline-home-search").isVisible(), false);
    await page.locator("#tg-connection-retry").tap();
    assert.match(await page.locator("#tg-offline-banner-text").innerText(), /^Still offline\./);
    await context.setOffline(false);
    await waitForNetwork(page, true);
    console.log("PASS offline home with no downloads");
    if (await page.locator("#tg-net-status").isVisible()) await page.locator("#tg-net-status").tap();
    else {
      await page.locator("#tg-mobile-menu").tap();
      await page.locator('#tg-nav-sheet [data-tg-open="offline"]').tap();
    }
    await page.locator("#tg-offline-search").fill("Glow Circuit");
    await page.locator('#tg-offline-dialog [data-offline-game="glow-circuit"] .tg-offline-download').tap();
    await page.waitForFunction(() => document.querySelector("#tg-offline-installed-count")?.textContent === "1");
    const hockey = "library-source/html5-games/tgo-air-hockey.html";
    await page.locator("#tg-offline-search").fill("Air Hockey Duel");
    await page.locator(`#tg-offline-dialog [data-offline-game="${hockey}"] .tg-offline-download`).tap();
    await page.waitForFunction(() => document.querySelector("#tg-offline-installed-count")?.textContent === "2");
    gate.block();
    assert.equal(await reachSite(page), -1, "an uncached network request must fail");
    await page.close();
    page = await newPage();
    // Open a saved link before any page can discover the outage. The
    // browser still reports online, and the sandbox cannot use the worker.
    const link = new URL(site);
    link.searchParams.set("play", hockey);
    await page.goto(link.href, { waitUntil: "domcontentloaded" });
    const air = page.frameLocator("#game-frame");
    await air.locator(".tgo-mode-btn").first().tap();
    await air.locator("#tgo-overlay").waitFor({ state: "hidden" });
    const sheet = air.locator("#tgo-canvas");
    await sheet.tap();
    await page.waitForTimeout(500);
    const match = await sheet.evaluate(() => [ORIGINAL_GAME, TGO.S.time, document.querySelectorAll("script[src]").length]);
    assert.equal(match[0], "air-hockey");
    assert.ok(match[1] > 0, "Air Hockey did not start");
    assert.equal(match[2], 0, "A sandboxed script still needs the network");
    assert.equal((await state(page)).browser, true);
    console.log("PASS Air Hockey Duel cold offline deep link and touch input");
    await page.close();
    page = await newPage();
    await page.goto(site.href, { waitUntil: "domcontentloaded" });
    await waitForNetwork(page, false);
    assert.equal((await state(page)).browser, true);
    assert.ok(gate.state.blockedConnections > 0);
    await page.locator("#tg-offline-home-search").fill("missing game");
    await page.locator(".tg-offline-home-empty").getByRole("button", { name: "Clear search" }).tap();
    assert.equal(await page.locator("[data-offline-home-game]").count(), 2);
    await page.locator('[data-offline-home-game="glow-circuit"] .tg-offline-play').tap();
    const game = page.frameLocator("#game-frame");
    await game.getByRole("button", { name: "Play level 1" }).tap();
    // The middle piece may connect all four sides, so tap a corner tile.
    const canvas = game.locator("canvas");
    const box = await canvas.boundingBox();
    const height = box.height - 61; // portrait toolbar
    const tile = Math.floor((Math.min(box.width, height) - 14) / 3);
    await canvas.tap({ position: { x: box.width / 2 - tile, y: height / 2 - tile } });
    await page.waitForFunction(progress);
    const saved = await page.evaluate(progress);
    assert.ok(saved.moves > 0, "tap changed a tile and wrote a save");
    console.log("Offline play", saved.moves, "moves,", gate.state.blockedConnections, "blocked connections");
    const start = Date.now();
    gate.unblock();
    assert.equal(await reachSite(page), 200);
    await waitForNetwork(page, true);
    console.log("Recovered after", Date.now() - start, "ms");
    assert.equal((await state(page)).frames, 1);
    assert.deepEqual(await page.evaluate(progress), saved);
    await page.locator("#close-dialog").tap();
    await page.waitForFunction(() => !TurboApp.isGameOpen());
    await page.goto(new URL("?play=glow-circuit", site).href, { waitUntil: "domcontentloaded" });
    await game.getByRole("button", { name: "Resume level 1" }).tap();
    assert.deepEqual(await page.evaluate(progress), saved);
    await context.setOffline(true);
    await waitForNetwork(page, false);
    assert.equal((await state(page)).browser, false);
    await context.setOffline(false);
    await waitForNetwork(page, true);
    assert.deepEqual(await page.evaluate(progress), saved);
    // Firefox can update navigator.onLine on a reopened tab without notifying
    // the page. Reproduce the missing notification independently in Chromium.
    await context.setOffline(true);
    await waitForNetwork(page, false);
    await page.evaluate(() => {
      window.addEventListener("online", event => {
        event.stopImmediatePropagation();
        window.__testMissedConnectionEvent = true;
      }, { capture: true, once: true });
    });
    const missedAt = Date.now();
    await context.setOffline(false);
    await waitForNetwork(page, true, 20000);
    assert.equal(await page.evaluate(() => window.__testMissedConnectionEvent), true);
    assert.deepEqual(await page.evaluate(progress), saved);
    assert.equal((await state(page)).frames, 1);
    console.log("PASS missed online notification recovered in", Date.now() - missedAt, "ms");
    if (process.env.TURBO_IDLE_OUTAGE === "1") {
      // No navigation, focus change, clock jump, or offline/online event.
      const since = Date.now();
      gate.block();
      await waitForNetwork(page, false, 110000);
      assert.equal((await state(page)).browser, true);
      console.log("Detected silent loss in an open game after", Date.now() - since, "ms");
      gate.unblock();
      await waitForNetwork(page, true);
      assert.deepEqual(await page.evaluate(progress), saved);
      assert.equal((await state(page)).frames, 1);
    }
    await checkRetry(page, saved);
    assert.deepEqual(errors, []);
    console.log("PASS", site.origin, "cold offline launch, save, silent reconnection and browser offline/online events");
  } finally {
    await browser.close();
  }
})().finally(() => gate.close()).catch(error => { console.error(error); process.exitCode = 1; });
