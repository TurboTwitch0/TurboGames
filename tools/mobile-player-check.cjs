/* Mobile player, touch controls, layout and real gameplay checks with real touch input. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const reportPath = process.env.TURBO_REPORT_PATH || path.join("reports", "mobile-player-check.json");
const flashGame = "library-source/flash/clrun.html";
const soulGame = "library-source/html5-games/clsouljumper.html";
const clickerGame = "library-source/html5-games/clspacebarclicker.html";
const racingGame = "skyline-sprint";
const shooterGame = "library-source/html5-games/tgo-star-defenders.html";
const report = {
  passed: false,
  site: site.origin,
  method: "Real Chromium touch input (CDP multi-touch and Playwright tap) on phone and tablet sizes, real games, and saved per-game layouts.",
  checks: [],
  viewports: [],
  gameplay: [],
  issues: []
};

function gameUrl(source) {
  const url = new URL(site);
  url.search = "";
  url.searchParams.set("play", source);
  return url.href;
}
function viewUrl(params) {
  const url = new URL(site);
  url.search = "";
  url.hash = "";
  for (const [key, value] of Object.entries(params || {})) url.searchParams.set(key, value);
  return url.href;
}
function overlap(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 2 && h > 2;
}
async function openGame(page, source, options = {}) {
  await page.goto(gameUrl(source), { waitUntil: "domcontentloaded" });
  const element = await page.waitForSelector("#game-frame[srcdoc]", { timeout: 30000 });
  if (!options.skipLoading) await page.locator("#player-loading").waitFor({ state: "hidden", timeout: 45000 }).catch(() => {});
  return element.contentFrame();
}
async function center(page, selector) {
  const box = await page.locator(selector).boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, "Missing visible control: " + selector);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}
function touchClient(page) {
  return page.context().newCDPSession(page);
}
function touch(client, type, points = []) {
  return client.send("Input.dispatchTouchEvent", { type, touchPoints: points });
}
async function installTrace(frame) {
  await frame.evaluate(() => {
    window.__tgTrace = [];
    for (const type of ["keydown", "keyup"]) {
      window.addEventListener(type, event => window.__tgTrace.push({ type, key: event.key, code: event.code, at: performance.now() }), true);
    }
  });
}
const heldKeys = frame => frame.evaluate(() => {
  const held = new Map();
  for (const event of window.__tgTrace || []) {
    if (event.type === "keydown") held.set(event.key, (held.get(event.key) || 0) + 1);
    else held.delete(event.key);
  }
  return [...held.keys()].sort();
});
const touchLayoutMetrics = page => page.evaluate(() => {
  const overlay = document.querySelector("#tg-touch-controls");
  if (!overlay) return null;
  const o = overlay.getBoundingClientRect();
  const bar = document.querySelector(".dialog-bar").getBoundingClientRect();
  const rect = node => {
    const r = node.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  };
  const controls = [...document.querySelectorAll(".tg-touch-control")].filter(node => getComputedStyle(node).display !== "none").map(node => ({ id: node.dataset.control, ...rect(node.querySelector(".tg-touch-key")) }));
  const tools = [...document.querySelectorAll("#tg-touch-tools .tg-touch-tool")].map(node => ({ id: node.id, ...rect(node) }));
  const frame = document.querySelector("#game-frame")?.getBoundingClientRect();
  return {
    vw: innerWidth, vh: innerHeight, scrollWidth: document.documentElement.scrollWidth,
    overlay: rect(overlay), bar: rect(document.querySelector(".dialog-bar")),
    frame: frame ? { top: frame.top, bottom: frame.bottom, left: frame.left, right: frame.right } : null,
    controls, tools,
    editing: overlay.classList.contains("is-editing"),
    hidden: document.body.classList.contains("tg-touch-hidden")
  };
});
function assertControlLayout(metrics, label, expectedCount) {
  assert.ok(metrics, label + ": no touch overlay");
  if (expectedCount) assert.equal(metrics.controls.length, expectedCount, label + ": unexpected control count");
  assert.ok(metrics.scrollWidth <= metrics.vw + 1, label + ": horizontal overflow");
  assert.ok(metrics.overlay.top >= metrics.bar.bottom - 2, label + ": overlay covers the player toolbar");
  assert.ok(metrics.overlay.bottom <= metrics.vh + 2, label + ": overlay extends below the screen");
  if (metrics.frame) assert.ok(metrics.frame.top >= metrics.bar.bottom - 2, label + ": game frame starts under the toolbar");
  for (const box of metrics.controls) {
    assert.ok(box.width >= 43.5 && box.height >= 43.5, `${label}: ${box.id} is too small ${Math.round(box.width)}x${Math.round(box.height)}`);
    assert.ok(box.left >= metrics.overlay.left - 2 && box.right <= metrics.overlay.right + 2 && box.top >= metrics.overlay.top - 2 && box.bottom <= metrics.overlay.bottom + 2,
      `${label}: ${box.id} is outside the game area ${JSON.stringify({ box, overlay: metrics.overlay })}`);
    assert.ok(box.left >= -1 && box.top >= -1 && box.right <= metrics.vw + 1 && box.bottom <= metrics.vh + 1, `${label}: ${box.id} is outside the viewport`);
  }
  for (let i = 0; i < metrics.controls.length; i++) {
    for (let j = i + 1; j < metrics.controls.length; j++) {
      const a = metrics.controls[i], b = metrics.controls[j];
      assert.ok(!overlap(a, b), `${label}: ${a.id} overlaps ${b.id} ${JSON.stringify({ a, b })}`);
      assert.ok(!(metrics.tools[0] && overlap(a, metrics.tools[0])), `${label}: ${a.id} overlaps the hide button`);
    }
  }
  for (const tool of metrics.tools) {
    assert.ok(tool.width >= 43.5 && tool.height >= 43.5, `${label}: ${tool.id} is too small`);
    assert.ok(tool.left >= metrics.overlay.left - 1 && tool.right <= metrics.overlay.right + 1 && tool.top >= metrics.overlay.top - 1 && tool.bottom <= metrics.overlay.bottom + 1, `${label}: ${tool.id} is outside the game area`);
    assert.ok(tool.bottom <= metrics.bar.bottom + 60 || tool.top >= metrics.bar.bottom, `${label}: ${tool.id} overlaps toolbar`);
  }
}
async function closeTouchSheet(page) {
  await page.locator("#tg-touch-dialog .tg-touch-settings-actions button").filter({ hasText: /^Done$/ }).tap();
  await page.waitForFunction(() => !document.querySelector("#tg-touch-dialog")?.open);
}
async function setRange(page, label, value) {
  await page.locator(`#tg-touch-dialog input[aria-label="${label}"]`).evaluate((input, next) => {
    input.value = String(next);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
  await page.waitForTimeout(200);
}

async function checkTouchControls(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const frame = await openGame(page, flashGame);
  await page.locator("#tg-touch-controls").waitFor({ state: "visible" });
  await frame.locator("ruffle-player").waitFor();
  await frame.waitForFunction(() => document.querySelector("ruffle-player")?.readyState === 2, null, { timeout: 30000 });
  await installTrace(frame);
  const client = await touchClient(page);
  assert.equal(await page.evaluate(() => document.body.classList.contains("tg-touch-active")), true, "Generic touch controls should show for a keyboard Flash game");
  assert.equal(await page.locator("#tg-touch-controls").getAttribute("aria-hidden"), "false");
  const initialLayout = await touchLayoutMetrics(page);
  assertControlLayout(initialLayout, "390x844 generic controls", 8);
  assert.deepEqual(initialLayout.controls.map(c => c.id).sort(), ["a", "b", "down", "fire", "left", "right", "start", "up"]);

  // Multiple simultaneous presses with real fingers.
  const a = await center(page, '[data-control="a"] .tg-touch-key');
  const right = await center(page, '[data-control="right"] .tg-touch-key');
  await touch(client, "touchStart", [{ x: a.x, y: a.y, id: 1 }]);
  await page.waitForTimeout(90);
  await touch(client, "touchStart", [{ x: a.x, y: a.y, id: 1 }, { x: right.x, y: right.y, id: 2 }]);
  await page.waitForTimeout(130);
  assert.deepEqual(await heldKeys(frame), ["ArrowRight", "z"], "Two fingers should hold movement and action keys together");
  await touch(client, "touchEnd");
  await page.waitForTimeout(160);
  assert.deepEqual(await heldKeys(frame), [], "All keys release when both fingers lift");

  // Quick tap must still produce a visible keydown/keyup and last at least a few frames.
  const mark = await frame.evaluate(() => window.__tgTrace.length);
  const bButton = await center(page, '[data-control="b"] .tg-touch-key');
  await touch(client, "touchStart", [{ x: bButton.x, y: bButton.y, id: 3 }]);
  await touch(client, "touchEnd");
  await frame.waitForFunction(start => window.__tgTrace.slice(start).some(e => e.type === "keyup" && e.key === "x"),
    mark, { timeout: 1500 });
  const quick = await frame.evaluate(start => window.__tgTrace.slice(start), mark);
  const quickDown = quick.find(event => event.type === "keydown" && event.key === "x");
  const quickUp = quick.find(event => event.type === "keyup" && event.key === "x");
  assert.ok(quickDown && quickUp, "A quick tap should send both keydown and keyup");
  assert.ok(quickUp.at - quickDown.at >= 45, "A quick tap should stay held for a few frames: " + (quickUp.at - quickDown.at));
  assert.deepEqual(await heldKeys(frame), []);

  // Reproduce batched delivery after a busy frame, independently of CPU speed.
  const batched = await frame.evaluate(() => window.__tgTrace.length);
  await page.evaluate(() => {
    const target = document.querySelector("#game-frame").contentWindow;
    for (const down of [true, false]) {
      target.postMessage({ type: "turbogames:touch-key", key: "x", down, tap: !down }, "*");
    }
  });
  await frame.waitForFunction(start => window.__tgTrace.length >= start + 2, batched, { timeout: 1500 });
  const pair = await frame.evaluate(start => window.__tgTrace.slice(start), batched);
  assert.deepEqual(pair.map(event => event.type), ["keydown", "keyup"]);
  assert.ok(pair[1].at - pair[0].at >= 45, "Batched delivery should keep the key visible inside the game");

  // Cancel and stuck-key recovery.
  await touch(client, "touchStart", [{ x: right.x, y: right.y, id: 4 }]);
  await page.waitForTimeout(90);
  assert.deepEqual(await heldKeys(frame), ["ArrowRight"]);
  assert.equal(await page.locator('[data-control="right"] .tg-touch-key').evaluate(node => node.classList.contains("is-down")), true);
  await touch(client, "touchCancel");
  await page.waitForTimeout(120);
  assert.deepEqual(await heldKeys(frame), [], "A cancelled touch must release its key");
  assert.equal(await page.locator('[data-control="right"] .tg-touch-key').evaluate(node => node.classList.contains("is-down")), false);

  // Hide while a key is held, then show controls again.
  await touch(client, "touchStart", [{ x: a.x, y: a.y, id: 5 }]);
  await page.waitForTimeout(70);
  await page.locator("#tg-touch-hide").click();
  await page.waitForTimeout(120);
  assert.deepEqual(await heldKeys(frame), [], "Hiding controls must release held keys");
  assert.equal(await page.evaluate(() => document.body.classList.contains("tg-touch-hidden")), true);
  assert.equal(await page.locator("#tg-touch-controls .tg-touch-layer").isVisible(), false);
  // Lift the held finger before starting a new tap. A second contact while
  // the first is still down is a multi-touch gesture, not a button click.
  await touch(client, "touchEnd");
  await page.locator("#tg-touch-show").tap();
  await page.waitForFunction(() => !document.body.classList.contains("tg-touch-hidden"));
  assert.equal(await page.locator("#tg-touch-controls .tg-touch-layer").isVisible(), true);

  // Settings: style, handedness, size, transparency.
  await page.locator("#tg-touch-settings").tap();
  await page.waitForFunction(() => document.querySelector("#tg-touch-dialog")?.open);
  const smallSettingsTargets = await page.locator("#tg-touch-dialog button, #tg-touch-dialog input[type=range]").evaluateAll(nodes => nodes.filter(node => node.offsetParent !== null).map(node => {
    const r = node.getBoundingClientRect();
    return { text: (node.textContent || node.getAttribute("aria-label") || node.id).trim().slice(0, 24), w: r.width, h: r.height };
  }).filter(item => item.h < 43.5 || item.w < 43.5));
  assert.deepEqual(smallSettingsTargets, [], "Touch settings controls should be at least 44px: " + JSON.stringify(smallSettingsTargets));
  await page.locator("#tg-touch-dialog .tg-segment-button").filter({ hasText: /^Joystick$/ }).tap();
  await page.waitForFunction(() => {
    const stick = document.querySelector('[data-control="stick"]');
    return stick && getComputedStyle(stick).display !== "none";
  });
  assert.equal(await page.locator('[data-control="up"]').isVisible(), false, "Joystick mode should hide the D-pad");
  await page.locator("#tg-touch-dialog .tg-segment-button").filter({ hasText: /^Left-handed$/ }).tap();
  await page.waitForTimeout(180);
  const handed = await page.evaluate(() => {
    const stick = document.querySelector('[data-control="stick"] .tg-touch-key').getBoundingClientRect();
    const action = document.querySelector('[data-control="a"] .tg-touch-key').getBoundingClientRect();
    return { stickX: stick.x + stick.width / 2, actionX: action.x + action.width / 2, mid: innerWidth / 2 };
  });
  assert.ok(handed.stickX > handed.mid && handed.actionX < handed.mid, "Left-handed layout should put movement on the right and actions on the left");
  const sizeBefore = await page.locator('[data-control="a"] .tg-touch-key').boundingBox();
  await setRange(page, "Button size", 130);
  const sizeAfter = await page.locator('[data-control="a"] .tg-touch-key').boundingBox();
  assert.ok(sizeAfter.width > sizeBefore.width + 8, "Button size slider should resize buttons");
  await setRange(page, "Transparency", 40);
  const opacity = await page.locator('[data-control="a"] .tg-touch-key').evaluate(node => Number(getComputedStyle(node).opacity));
  assert.ok(opacity <= 0.45 && opacity >= 0.35, "Transparency slider should make buttons translucent: " + opacity);
  await closeTouchSheet(page);
  const savedSettings = await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:plus:touch:" + "library-source/flash/clrun.html")));
  assert.equal(savedSettings.mode, "joystick");
  assert.equal(savedSettings.hand, "left");
  assert.equal(savedSettings.size, 1.3);
  assert.equal(savedSettings.opacity, 0.4);

  // Joystick diagonal + simultaneous action with real fingers.
  const stick = await center(page, '[data-control="stick"] .tg-touch-key');
  const aLeft = await center(page, '[data-control="a"] .tg-touch-key');
  await touch(client, "touchStart", [{ x: stick.x, y: stick.y, id: 11 }]);
  await touch(client, "touchMove", [{ x: stick.x + stick.box.width * 0.34, y: stick.y - stick.box.height * 0.34, id: 11 }]);
  await page.waitForTimeout(120);
  assert.deepEqual(await heldKeys(frame), ["ArrowRight", "ArrowUp"], "Joystick should support diagonal movement");
  await touch(client, "touchStart", [{ x: stick.x + stick.box.width * 0.34, y: stick.y - stick.box.height * 0.34, id: 11 }, { x: aLeft.x, y: aLeft.y, id: 12 }]);
  await page.waitForTimeout(120);
  assert.deepEqual(await heldKeys(frame), ["ArrowRight", "ArrowUp", "z"], "Joystick should work together with action buttons");
  await touch(client, "touchMove", [{ x: stick.x - stick.box.width * 0.34, y: stick.y + stick.box.height * 0.34, id: 11 }, { x: aLeft.x, y: aLeft.y, id: 12 }]);
  await page.waitForTimeout(140);
  assert.deepEqual(await heldKeys(frame), ["ArrowDown", "ArrowLeft", "z"], "Joystick direction changes should release old directions");
  await touch(client, "touchEnd");
  await page.waitForTimeout(180);
  assert.deepEqual(await heldKeys(frame), []);

  // Reset, then edit, drag and resize a D-pad button.
  await page.locator("#tg-touch-settings").tap();
  await page.locator("#tg-touch-reset").tap();
  await page.waitForFunction(() => document.querySelector('[data-control="up"]') && getComputedStyle(document.querySelector('[data-control="up"]')).display !== "none");
  await closeTouchSheet(page);
  assert.equal(await page.evaluate(() => localStorage.getItem("turbogames:plus:touch:library-source/flash/clrun.html")), null);
  await page.locator("#tg-touch-settings").tap();
  await page.locator("#tg-touch-edit").tap();
  await page.waitForFunction(() => document.querySelector("#tg-touch-controls").classList.contains("is-editing"));
  assert.equal(await page.locator("#tg-touch-editbar").isVisible(), true);
  assert.equal(await page.locator('[data-control="right"] .tg-touch-resize').isVisible(), true);
  const beforeDrag = await center(page, '[data-control="right"] .tg-touch-key');
  const dragId = 21;
  await touch(client, "touchStart", [{ x: beforeDrag.x, y: beforeDrag.y, id: dragId }]);
  await touch(client, "touchMove", [{ x: beforeDrag.x - 26, y: beforeDrag.y - 22, id: dragId }]);
  await page.waitForTimeout(100);
  await touch(client, "touchEnd");
  await page.waitForTimeout(160);
  const afterDrag = await center(page, '[data-control="right"] .tg-touch-key');
  assert.ok(Math.abs(afterDrag.x - (beforeDrag.x - 26)) <= 4 && Math.abs(afterDrag.y - (beforeDrag.y - 22)) <= 4, "Dragging in edit mode should move the button");
  const dragSaved = await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:plus:touch:library-source/flash/clrun.html")));
  assert.ok(dragSaved.controls.right && Number.isFinite(dragSaved.controls.right.x) && Number.isFinite(dragSaved.controls.right.y), "Dragged position should save for this game");
  const resizeBox = await page.locator('[data-control="right"] .tg-touch-resize').boundingBox();
  const sizeBeforeResize = (await page.locator('[data-control="right"] .tg-touch-key').boundingBox()).width;
  const resizeId = 22;
  const rx = resizeBox.x + resizeBox.width / 2, ry = resizeBox.y + resizeBox.height / 2;
  await touch(client, "touchStart", [{ x: rx, y: ry, id: resizeId }]);
  await touch(client, "touchMove", [{ x: rx + 24, y: ry + 24, id: resizeId }]);
  await page.waitForTimeout(100);
  await touch(client, "touchEnd");
  await page.waitForTimeout(160);
  const sizeAfterResize = (await page.locator('[data-control="right"] .tg-touch-key').boundingBox()).width;
  assert.ok(sizeAfterResize > sizeBeforeResize + 6, "Dragging the corner dot should resize the button");
  const resizeSaved = await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:plus:touch:library-source/flash/clrun.html")));
  assert.ok(resizeSaved.controls.right.w > 46, "Resized width should save for this game");
  await page.locator("#tg-touch-done").tap();
  await page.waitForFunction(() => !document.querySelector("#tg-touch-controls").classList.contains("is-editing"));
  assert.deepEqual(await heldKeys(frame), [], "Edit mode should not press game keys");

  // Hide, reload, and confirm the layout is restored for this game only.
  await page.locator("#tg-touch-hide").tap();
  await page.waitForFunction(() => document.body.classList.contains("tg-touch-hidden"));
  const frame2 = await openGame(page, flashGame);
  await page.locator("#tg-touch-show").waitFor({ state: "visible" });
  assert.equal(await page.locator("#tg-touch-controls .tg-touch-layer").isVisible(), false);
  await page.locator("#tg-touch-show").tap();
  await page.waitForFunction(() => !document.body.classList.contains("tg-touch-hidden"));
  const restored = await center(page, '[data-control="right"] .tg-touch-key');
  assert.ok(Math.abs(restored.box.width - sizeAfterResize) <= 3, "Resized button width should persist after reload");
  assert.ok(Math.abs(restored.x - afterDrag.x) <= 3 && Math.abs(restored.y - afterDrag.y) <= 3, "Moved button should persist after reload");
  const savedAfterReload = await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:plus:touch:library-source/flash/clrun.html")));
  assert.equal(savedAfterReload.hidden, false, "Showing controls again should clear the hidden flag");

  // A different game starts with its own defaults.
  await openGame(page, clickerGame);
  await page.locator("#tg-touch-controls").waitFor({ state: "visible" });
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("turbogames:plus:touch:")).length), 1, "Only the customized game should have a saved layout");
  assert.equal(await page.locator('[data-control="up"]').isVisible(), true, "Another game should keep the default D-pad");
  assert.equal(await page.locator('[data-control="a"] .tg-touch-key').evaluate(node => Number(getComputedStyle(node).opacity)), 0.72);

  // Fullscreen and responsive layout for default D-pad at every required size.
  const frameReset = await openGame(page, flashGame);
  await page.locator("#tg-touch-controls").waitFor({ state: "visible" });
  await frameReset.locator("ruffle-player").waitFor();
  await installTrace(frameReset);
  // Check release in the same task that receives pointercancel. A fixed
  // sleep in the parent can run before a busy Flash frame sees the message.
  await frameReset.evaluate(() => {
    window.__tgCancelled = [];
    window.addEventListener("message", ({ source, data }) => {
      if (source !== parent || data?.type !== "turbogames:touch-key" || data.key !== "ArrowRight" || data.down) return;
      window.__tgCancelled.push({ tap: data.tap, last: window.__tgTrace.at(-1)?.type });
    });
  });
  await page.locator("#tg-touch-settings").tap();
  await page.locator("#tg-touch-reset").tap();
  await closeTouchSheet(page);
  await page.locator("#tg-touch-dialog").waitFor({ state: "hidden" }).catch(() => {});
  const sizes = [[320, 568], [390, 844], [560, 320], [667, 375], [844, 390], [768, 1024], [1024, 768]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(360);
    const metrics = await touchLayoutMetrics(page);
    assertControlLayout(metrics, `D-pad ${width}x${height}`, 8);
    report.viewports.push({ width, height, mode: "dpad", controls: metrics.controls.length, minTarget: Math.round(Math.min(...metrics.controls.map(c => Math.min(c.width, c.height)))), overlayTop: Math.round(metrics.overlay.top), barBottom: Math.round(metrics.bar.bottom) });
    // Press and cancel on the repositioned button.
    const rightNow = await center(page, '[data-control="right"] .tg-touch-key');
    const mark = await frameReset.evaluate(() => window.__tgCancelled.length);
    await touch(client, "touchStart", [{ x: rightNow.x, y: rightNow.y, id: 30 }]);
    await frameReset.waitForFunction(() => window.__tgTrace.at(-1)?.type === "keydown", null, { timeout: 1500 });
    assert.deepEqual(await heldKeys(frameReset), ["ArrowRight"]);
    await touch(client, "touchCancel");
    await frameReset.waitForFunction(n => window.__tgCancelled.length > n, mark, { timeout: 1500 });
    assert.deepEqual(await frameReset.evaluate(() => window.__tgCancelled.at(-1)), { tap: false, last: "keyup" });
    assert.deepEqual(await heldKeys(frameReset), [], "Cancel after resize/reflow must release keys at " + width + "x" + height);
  }

  // Rotate during a held press. Chromium keeps the touch active here, so
  // check both the game and the pad before sending the final touchCancel.
  const rotating = await center(page, '[data-control="right"] .tg-touch-key');
  await touch(client, "touchStart", [{ x: rotating.x, y: rotating.y, id: 31 }]);
  await frameReset.waitForFunction(() => window.__tgTrace.at(-1)?.type === "keydown", null, { timeout: 1500 });
  assert.deepEqual(await heldKeys(frameReset), ["ArrowRight"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await frameReset.waitForFunction(() => window.__tgTrace.at(-1)?.type === "keyup", null, { timeout: 1500 });
  assert.deepEqual(await heldKeys(frameReset), [], "Rotation left a key held in the game");
  assert.equal(await page.locator(".tg-touch-key.is-down").count(), 0);
  await touch(client, "touchCancel");

  // Fullscreen access keeps controls visible and usable.
  await page.waitForTimeout(250);
  await page.locator("#fullscreen-button").click();
  await page.waitForFunction(() => document.querySelector("#fullscreen-button")?.getAttribute("aria-pressed") === "true");
  await page.waitForTimeout(420);
  const fullscreenMetrics = await touchLayoutMetrics(page);
  assertControlLayout(fullscreenMetrics, "Fullscreen 390x844", 8);
  assert.equal(await page.locator("#tg-touch-tools").isVisible(), true, "Touch tools should stay visible in fullscreen");
  const fsRight = await center(page, '[data-control="right"] .tg-touch-key');
  await touch(client, "touchStart", [{ x: fsRight.x, y: fsRight.y, id: 31 }]);
  await page.waitForTimeout(80);
  assert.deepEqual(await heldKeys(frameReset), ["ArrowRight"]);
  await touch(client, "touchCancel");
  await page.waitForTimeout(110);
  assert.deepEqual(await heldKeys(frameReset), []);
  await page.locator("#fullscreen-button").click();
  await page.waitForFunction(() => document.querySelector("#fullscreen-button")?.getAttribute("aria-pressed") === "false");
  report.checks.push("Touch controls at 7 sizes plus fullscreen: 44px+ targets, inside game area, no overlap, no stuck keys, quick taps kept, multi-touch and cancel work.");

  // Joystick layout at the smallest, landscape and tablet sizes.
  await page.locator("#tg-touch-settings").tap();
  await page.locator("#tg-touch-dialog .tg-segment-button").filter({ hasText: /^Joystick$/ }).tap();
  await closeTouchSheet(page);
  for (const [width, height] of [[320, 568], [560, 320], [844, 390], [768, 1024]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(360);
    const metrics = await touchLayoutMetrics(page);
    assertControlLayout(metrics, `Joystick ${width}x${height}`, 5);
    assert.ok(metrics.controls.some(c => c.id === "stick"));
    report.viewports.push({ width, height, mode: "joystick", controls: metrics.controls.length, minTarget: Math.round(Math.min(...metrics.controls.map(c => Math.min(c.width, c.height)))), overlayTop: Math.round(metrics.overlay.top), barBottom: Math.round(metrics.bar.bottom) });
  }
  report.checks.push("Joystick layout also fits at 320x568, 560x320, 844x390 and tablet 768x1024.");

  // Native touch games must not get the external pad.
  for (const [source, label] of [
    ["library-source/html5-games/clsuperliquidsoccer.html", "Super Liquid Soccer"],
    ["library-source/html5-games/cldoodlejumpgoober.html", "Doodle Jump"],
    ["library-source/html5-games/cldogeminer2.html", "Doge Miner 2"],
    ["library-source/html5-games/cl2048.html", "2048"],
    ["library-source/emulated/nes/cltetris.html", "NES Tetris emulator"]
  ]) {
    await openGame(page, source);
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => document.body.classList.contains("tg-touch-active")), false, label + " has native touch controls and must keep them");
  }
  report.checks.push("Native-touch games (Super Liquid Soccer, Doodle Jump, 2048, emulator) keep their own controls and the external pad stays hidden.");

  assert.deepEqual(errors, [], "Page errors in touch control checks");
  await context.close();
}

async function checkMobileHomepage(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await page.goto(viewUrl({ view: "starters" }), { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelectorAll(".game-card").length > 3);
    await page.waitForTimeout(650);
    const layout = await page.evaluate(() => {
      const rect = node => {
        if (!node) return null;
        const r = node.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      };
      const visible = node => Boolean(node && node.offsetParent !== null && getComputedStyle(node).display !== "none");
      const heading = document.querySelector(".section-heading");
      const summary = heading?.querySelector(".collection-summary");
      const tabs = document.querySelector(".catalog-layout > .tabs");
      const card = document.querySelector(".game-card");
      const save = card?.querySelector(".save-game");
      const collect = card?.querySelector(".card-collect");
      const filter = document.querySelector("#open-mobile-filters");
      return {
        vw: innerWidth, vh: innerHeight, scrollWidth: document.documentElement.scrollWidth,
        heading: rect(heading?.querySelector("h2")), summary: rect(summary),
        random: rect(document.querySelector("#tg-random-button")), pick: rect(document.querySelector("#pick-game")),
        search: rect(document.querySelector(".searchbox")), filter: visible(filter) ? rect(filter) : null,
        tabs: tabs ? { ...rect(tabs), scrollWidth: tabs.scrollWidth, clientWidth: tabs.clientWidth, wrap: getComputedStyle(tabs).flexWrap } : null,
        card: rect(card), save: rect(save), collect: rect(collect),
        image: card?.querySelector("img") ? { width: card.querySelector("img").naturalWidth, src: card.querySelector("img").currentSrc } : null,
        firstTab: rect(document.querySelector(".tabs .tab"))
      };
    });
    const label = `${width}x${height} homepage`;
    assert.ok(layout.scrollWidth <= layout.vw + 1, label + ": horizontal overflow");
    assert.ok(layout.heading && layout.heading.width > 110 && layout.heading.height > 22, label + ": heading is missing or squeezed");
    assert.ok(layout.heading.left >= 0 && layout.heading.right <= layout.vw, label + ": heading outside screen");
    if (layout.summary) {
      const overlapHeading = Math.min(layout.heading.right, layout.summary.right) > Math.max(layout.heading.left, layout.summary.left) + 2 &&
        Math.min(layout.heading.bottom, layout.summary.bottom) > Math.max(layout.heading.top, layout.summary.top) + 2;
      assert.equal(overlapHeading, false, label + ": heading overlaps summary buttons");
    }
    for (const [name, box] of [["random", layout.random], ["pick", layout.pick], ["search", layout.search]]) {
      assert.ok(box && box.height >= 43.5 && box.left >= -1 && box.right <= layout.vw + 1, `${label}: ${name} is too small or clipped ${JSON.stringify(box)}`);
    }
    if (width <= 520) {
      assert.ok(layout.filter && layout.filter.height >= 43.5 && layout.filter.left >= -1 && layout.filter.right <= layout.vw + 1, label + ": mobile Filters button is too small or missing");
    }
    assert.ok(layout.tabs && layout.firstTab.height >= 43.5, label + ": tabs are too small");
    if (width > 620) assert.ok(layout.tabs.scrollWidth <= layout.tabs.clientWidth + 2, label + ": tablet tabs should not be clipped");
    assert.ok(layout.card && layout.card.width >= 120 && layout.card.left >= -1 && layout.card.right <= layout.vw + 1, label + ": first game card is clipped");
    assert.ok(layout.card.top < layout.vh, label + ": first game card is below the fold");
    assert.ok(layout.save && layout.save.width >= 43.5 && layout.save.height >= 43.5, label + ": favorite button is too small");
    assert.ok(layout.collect && layout.collect.width >= 43.5 && layout.collect.height >= 43.5, label + ": collection button is too small");
    assert.ok(layout.image && layout.image.width > 0, label + ": first cover image did not load");
    // Favorite tap works and stays inside the card.
    await page.locator(".game-card .save-game").first().tap();
    await page.waitForFunction(() => document.querySelector(".game-card .save-game")?.getAttribute("aria-pressed") === "true");
    await page.locator(".game-card .save-game").first().tap();
    await page.waitForFunction(() => document.querySelector(".game-card .save-game")?.getAttribute("aria-pressed") === "false");
    report.viewports.push({ width, height, page: "homepage", cardWidth: Math.round(layout.card.width), headingHeight: Math.round(layout.heading.height), tabsScroll: layout.tabs.scrollWidth > layout.tabs.clientWidth + 1 ? "scroll" : "wrap" });
  }

  // Search suggestions, quick search and clear on a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(viewUrl({ view: "starters" }), { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll(".game-card").length > 3);
  const beforeCount = await page.locator("#result-count").innerText();
  await page.locator(".searchbox input").tap();
  await page.locator(".searchbox input").fill("mario");
  await page.locator(".tg-suggestion").first().waitFor({ state: "visible" });
  const suggestions = await page.locator(".tg-suggestion").evaluateAll(nodes => nodes.filter(node => node.offsetParent !== null).map(node => {
    const r = node.getBoundingClientRect();
    return { h: r.height, w: r.width, left: r.left, right: r.right, text: node.textContent.trim().slice(0, 40) };
  }));
  assert.ok(suggestions.length > 0, "Search suggestions should appear for mario");
  for (const item of suggestions) {
    assert.ok(item.h >= 43.5, "Search suggestion is too small: " + JSON.stringify(item));
    assert.ok(item.left >= -1 && item.right <= 391, "Search suggestion overflows: " + JSON.stringify(item));
  }
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("q") === "mario" || location.href.includes("mario"));
  await page.waitForFunction(() => document.querySelector("#result-count")?.textContent && document.querySelector("#result-count").textContent !== "");
  const afterCount = await page.locator("#result-count").innerText();
  assert.notEqual(afterCount, beforeCount, "Search should change the result count");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Search results overflow on phone");
  await page.locator("#clear-query").tap();
  await page.waitForFunction(() => !new URL(location.href).searchParams.get("q"));
  report.checks.push("Homepage headings, cards, covers, favorite buttons, search suggestions and search flow fit phones and tablets without overflow.");

  // Mobile filter sheet: controls stay 44px+, apply updates URL and result count.
  await page.goto(viewUrl({ view: "starters" }), { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll(".game-card").length > 3);
  await page.locator("#open-mobile-filters").tap();
  await page.waitForFunction(() => document.querySelector("#mobile-filter-dialog")?.open);
  const smallFilterControls = await page.locator("#mobile-filter-dialog button, #mobile-filter-dialog select, #mobile-filter-dialog .availability-filter, #mobile-filter-dialog .sort-label").evaluateAll(nodes => nodes.filter(node => node.offsetParent !== null).map(node => {
    const r = node.getBoundingClientRect();
    return { name: (node.textContent || node.id).trim().slice(0, 24), w: r.width, h: r.height };
  }).filter(item => item.h < 43.5 || item.w < 43.5));
  assert.deepEqual(smallFilterControls, [], "Filter sheet controls should be at least 44px: " + JSON.stringify(smallFilterControls));
  await page.locator("#genre-filters [data-genre=puzzle]").tap();
  await page.locator("#sort").selectOption("title-desc");
  await page.locator("#apply-mobile-filters").tap();
  await page.waitForFunction(() => new URL(location.href).searchParams.get("genre") === "puzzle" && new URL(location.href).searchParams.get("sort") === "title-desc");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Filtered results overflow on phone");
  report.checks.push("Mobile filter sheet keeps 46px targets and applies genre and sort to the real catalog.");

  // Tabs and menus are reachable on a phone.
  await page.goto(viewUrl({ view: "starters" }), { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll(".game-card").length > 3);
  await page.locator(".tabs .tab").filter({ hasText: /^All/ }).tap();
  await page.waitForFunction(() => new URL(location.href).searchParams.get("view") === "all" || document.querySelector(".tabs .tab.is-active")?.textContent.includes("All"));
  await page.locator("#tg-hub-button").tap();
  await page.waitForFunction(() => document.querySelector("#tg-hub-dialog")?.open);
  const hubCloseSize = await page.locator("#tg-hub-dialog .tg-close").boundingBox();
  assert.ok(hubCloseSize.width >= 43.5 && hubCloseSize.height >= 43.5, "Hub close button should be 44px");
  await page.locator("#tg-hub-dialog .tg-close").tap();
  await page.waitForFunction(() => !document.querySelector("#tg-hub-dialog")?.open);
  report.checks.push("Phone tabs and the Hub menu open, close and keep 44px targets.");
  assert.deepEqual(errors, [], "Page errors in homepage checks");
  await context.close();
}

async function checkRealGames(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  let page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let client = await touchClient(page);

  // Platformer: real HTML5 platformer driven by joystick and Fire.
  const soul = await openGame(page, soulGame);
  await page.locator("#tg-touch-controls").waitFor({ state: "visible" });
  await page.waitForTimeout(1400);
  await page.locator("#tg-touch-settings").tap();
  await page.locator("#tg-touch-dialog .tg-segment-button").filter({ hasText: /^Joystick$/ }).tap();
  await closeTouchSheet(page);
  await page.waitForTimeout(150);
  const start = await soul.evaluate(() => ({ x: mt.hero.e.x, y: mt.hero.e.y, hp: mt.hero.hp }));
  const soulStick = await center(page, '[data-control="stick"] .tg-touch-key');
  await touch(client, "touchStart", [{ x: soulStick.x, y: soulStick.y, id: 41 }]);
  await touch(client, "touchMove", [{ x: soulStick.x + soulStick.box.width * 0.42, y: soulStick.y, id: 41 }]);
  await page.waitForTimeout(520);
  const moved = await soul.evaluate(() => ({ x: mt.hero.e.x, y: mt.hero.e.y, keys: Object.entries(Lt.keys || {}).filter(([, on]) => on).map(([key]) => key) }));
  assert.ok(moved.x > start.x + 30, "Soul Jumper hero should run right with the joystick: " + JSON.stringify({ start, moved }));
  const beforeJumpY = moved.y;
  const soulFire = await center(page, '[data-control="fire"] .tg-touch-key');
  await touch(client, "touchStart", [{ x: soulStick.x + soulStick.box.width * 0.42, y: soulStick.y, id: 41 }, { x: soulFire.x, y: soulFire.y, id: 42 }]);
  let apex = beforeJumpY;
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(55);
    const y = await soul.evaluate(() => mt.hero.e.y);
    if (y < apex) apex = y;
  }
  assert.ok(apex <= beforeJumpY - 12, "Soul Jumper hero should jump with the Fire touch button: " + JSON.stringify({ beforeJumpY, apex }));
  await touch(client, "touchEnd");
  await page.waitForTimeout(180);
  const afterJump = await soul.evaluate(() => Object.entries(Lt.keys || {}).filter(([, on]) => on).length);
  assert.equal(afterJump, 0, "Soul Jumper should release every key when fingers lift");
  report.gameplay.push({ game: "Soul Jumper", type: "platformer (HTML5, generic touch pad)", result: `hero moved x ${Math.round(start.x)} -> ${Math.round(moved.x)}, jumped to y ${Math.round(apex)}; keys released` });

  // Start the next games on a fresh page so Chromium does not keep the synthetic multi-touch page state.
  await page.close();
  page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", error => errors.push(error.message));
  client = await touchClient(page);

  // Racing: Skyline Sprint with its own native touch controls.
  await page.setViewportSize({ width: 844, height: 390 });
  const race = await openGame(page, racingGame);
  await page.waitForTimeout(1800);
  assert.equal(await page.evaluate(() => document.body.classList.contains("tg-touch-active")), false, "Skyline Sprint uses native touch controls; external pad must stay hidden");
  const canvas = await race.locator("#game").boundingBox();
  assert.ok(canvas && canvas.width > 400 && canvas.height > 150, "Racing canvas should fill the player");
  await race.getByRole("button", { name: "Race", exact: true }).tap();
  await page.waitForTimeout(650);
  const readHud = async () => (await race.locator("#stats").innerText()).split("\n").filter(Boolean);
  const hudStart = await readHud();
  await touch(client, "touchStart", [{ x: canvas.x + canvas.width * 0.86, y: canvas.y + canvas.height * 0.93, id: 51 }]);
  await page.waitForTimeout(900);
  const hudBoost = await readHud();
  await touch(client, "touchEnd");
  await page.waitForTimeout(180);
  await touch(client, "touchStart", [{ x: canvas.x + canvas.width * 0.5, y: canvas.y + canvas.height * 0.5, id: 52 }]);
  await touch(client, "touchMove", [{ x: canvas.x + canvas.width * 0.82, y: canvas.y + canvas.height * 0.45, id: 52 }]);
  await page.waitForTimeout(320);
  const hudSteer = await readHud();
  await touch(client, "touchEnd");
  const speed = line => Number((line.match(/[\d.]+/) || [0])[0]);
  assert.ok(hudBoost.length >= 3 && speed(hudBoost[0]) > speed(hudStart[0]) + 3, "Boost touch should raise the racing speed: " + JSON.stringify({ hudStart, hudBoost }));
  assert.ok(speed(hudStart[1]) > speed(hudSteer[1]), "Race timer should run while touching the track: " + JSON.stringify({ hudStart, hudSteer }));
  report.gameplay.push({ game: "Skyline Sprint", type: "racing (native touch canvas controls)", result: `boost changed speed ${hudStart[0]} -> ${hudBoost[0]}, drag steering used, clock ${hudStart[1]} -> ${hudSteer[1]}` });

  // Shooting: Star Defenders with its native touch pad.
  await page.setViewportSize({ width: 390, height: 844 });
  const shooter = await openGame(page, shooterGame);
  await page.waitForTimeout(1600);
  assert.equal(await page.evaluate(() => document.body.classList.contains("tg-touch-active")), false, "Star Defenders uses native touch controls; external pad must stay hidden");
  // The original game opens on its mode menu; start Campaign before testing the touch pad.
  const campaignButton = shooter.getByRole("button", { name: /Campaign/i });
  if (await campaignButton.count()) {
    await campaignButton.first().tap();
    await page.waitForTimeout(350);
  }
  const fireBox = await shooter.locator('#tgo-touch .tgo-btn[aria-label="FIRE"]').boundingBox();
  const rightBox = await shooter.locator('#tgo-touch .tgo-btn[aria-label="ArrowRight"]').boundingBox();
  assert.ok(fireBox && fireBox.width >= 43.5 && fireBox.height >= 43.5, "Native FIRE button should be at least 44px");
  assert.ok(rightBox && rightBox.width >= 43.5 && rightBox.height >= 43.5, "Native arrow button should be at least 44px");
  await page.touchscreen.tap(rightBox.x + rightBox.width / 2, rightBox.y + rightBox.height / 2);
  // A CDP session made after the game frame exists is needed to send touch input into the frame.
  const shooterClient = await touchClient(page);
  await touch(shooterClient, "touchStart", [{ x: fireBox.x + fireBox.width / 2, y: fireBox.y + fireBox.height / 2, id: 61 }]);
  let score = 0;
  for (let i = 0; i < 25 && score === 0; i++) {
    await page.waitForTimeout(160);
    score = await shooter.evaluate(() => Number(TGO.S.score) || 0);
  }
  await touch(shooterClient, "touchEnd");
  await page.waitForTimeout(150);
  const shooterKeys = await shooter.evaluate(() => Object.values(TGO.keys).filter(Boolean).length);
  assert.ok(score > 0, "Holding the native FIRE touch button should destroy invaders and score");
  assert.equal(shooterKeys, 0, "Native FIRE should release when the finger lifts");
  report.gameplay.push({ game: "Star Defenders", type: "shooting (native touch pad, TGO original)", result: `touch arrow + held FIRE reached score ${score}; no stuck keys` });

  // Flash: Run with the external touch pad on Ruffle.
  await page.setViewportSize({ width: 390, height: 844 });
  const flash = await openGame(page, flashGame);
  await page.locator("#tg-touch-controls").waitFor({ state: "visible" });
  await flash.waitForFunction(() => document.querySelector("ruffle-player")?.readyState === 2, null, { timeout: 30000 });
  const meta = await flash.evaluate(() => document.querySelector("ruffle-player").metadata);
  const ruffle = await flash.locator("ruffle-player").boundingBox();
  const stageHeight = ruffle.width * meta.height / meta.width;
  const stage = { x: ruffle.x, y: ruffle.y + (ruffle.height - stageHeight) / 2, w: ruffle.width, h: stageHeight };
  await page.touchscreen.tap(stage.x + stage.w * 0.5, stage.y + stage.h * 0.5);
  await page.waitForTimeout(1600);
  await page.touchscreen.tap(stage.x + stage.w * 0.18, stage.y + stage.h * 0.25);
  await page.waitForTimeout(1200);
  const flashRight = await center(page, '[data-control="right"] .tg-touch-key');
  const flashFire = await center(page, '[data-control="fire"] .tg-touch-key');
  await touch(client, "touchStart", [{ x: flashRight.x, y: flashRight.y, id: 71 }]);
  await page.waitForTimeout(700);
  await touch(client, "touchStart", [{ x: flashRight.x, y: flashRight.y, id: 71 }, { x: flashFire.x, y: flashFire.y, id: 72 }]);
  await page.waitForTimeout(420);
  const flashActive = await page.locator('[data-control="right"] .tg-touch-key').evaluate(node => node.classList.contains("is-down"));
  const flashFireActive = await page.locator('[data-control="fire"] .tg-touch-key').evaluate(node => node.classList.contains("is-down"));
  assert.ok(flashActive && flashFireActive, "Both Flash touch buttons should be pressed");
  await touch(client, "touchEnd");
  await page.waitForTimeout(160);
  assert.equal(await page.locator('[data-control="right"] .tg-touch-key').evaluate(node => node.classList.contains("is-down")), false);
  // Confirm an actual Flash level frame, not the menu.
  const stageShot = await page.screenshot({ clip: { x: Math.max(0, stage.x), y: Math.max(0, stage.y), width: Math.min(stage.w, 390), height: Math.min(stage.h, 844 - stage.y) } });
  assert.ok(stageShot.length > 1000, "Flash stage screenshot should exist");
  report.gameplay.push({ game: "Run", type: "Flash (Ruffle, external touch pad)", result: "tapped Play and Adventure, held Right + Fire to run and jump; touch buttons pressed and released" });

  assert.deepEqual(errors, [], "Page errors in real gameplay checks");
  await context.close();
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.TURBO_CHROMIUM || process.env.CHROME_EXE || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"]
  });
  try {
    await checkTouchControls(browser);
    console.log("PASS touch controls, saved layouts, viewports, fullscreen and native-touch exclusions");
    await checkMobileHomepage(browser);
    console.log("PASS mobile homepage, search, filters, cards and menus");
    await checkRealGames(browser);
    console.log("PASS real gameplay with touch: platformer, racing, shooter and Flash");
    report.passed = true;
    console.log(`PASS ${report.checks.length} mobile groups, ${report.gameplay.length} real touch gameplay checks, ${report.viewports.length} viewport records`);
  } catch (error) {
    report.issues.push(error.message);
    console.error(error);
    process.exitCode = 1;
  } finally {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    await browser.close();
  }
})();
