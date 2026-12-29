/* Big Screen Mode checks: controller navigation, menus, settings, testing
   screen, quick menu, fullscreen, disconnects and multiple games.
   The Gamepad API is simulated with an injected standard gamepad. Real
   controller hardware is not used by this check. */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const reportPath = process.env.TURBO_REPORT_PATH || path.join(__dirname, "../reports/bigscreen-check.json");

const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../catalog.js"), "utf8"), context);
const catalog = context.window.TURBO_CATALOG;
const BRIDGE_IDS = ["pulsar-hockey", "skyline-sprint", "glow-circuit", "pocket-putt", "stack-shift", "beat-harbor", "luma-relay", "gravity-garden", "coastline-rally"];
const isNative = item => item.category === "emulator" || Boolean(item.emulatorLauncher) || /controller|gamepad/i.test(item.controls || "");
const expected = {
  total: catalog.length,
  native: catalog.filter(item => !BRIDGE_IDS.includes(item.id) && isNative(item)).length,
  bridge: catalog.filter(item => BRIDGE_IDS.includes(item.id)).length,
  verified: catalog.filter(item => BRIDGE_IDS.includes(item.id) || isNative(item)).length
};

/* This function is serialized and injected into the page. */
function fakeGamepadInit() {
  window.__fakePad = {
    connected: false, id: "Simulated Xbox Controller (Test)", index: 0,
    mapping: "standard", buttons: Array(17).fill(0), axes: [0, 0, 0, 0], rumbles: []
  };
  const getGamepads = () => {
    const p = window.__fakePad;
    if (!p || !p.connected) return [];
    return [{
      index: p.index, id: p.id, connected: true, mapping: p.mapping, axes: [...p.axes],
      buttons: p.buttons.map(value => ({ pressed: value > 0.5, touched: value > 0.5, value })),
      vibrationActuator: {
        playEffect(type, params) {
          p.rumbles.push({ type, params: { ...params } });
          return Promise.resolve("complete");
        }
      }
    }];
  };
  try { Object.defineProperty(navigator, "getGamepads", { configurable: true, value: getGamepads }); }
  catch { navigator.getGamepads = getGamepads; }
}

async function runBigScreenChecks({ page, baseUrl = site.href, outputPath = reportPath } = {}) {
  const report = {
    passed: false,
    site: new URL(baseUrl).origin,
    method: "Chromium checks against the full catalog with an injected simulated standard gamepad. All controller results are simulated. No physical controller hardware was used.",
    simulatedTests: true,
    realHardwareTests: "Not run: no physical controller was available in the test environment.",
    expectedCounts: expected,
    checks: [],
    details: {},
    errors: []
  };
  const passed = (name, detail = "") => {
    report.checks.push(detail ? `${name}: ${detail}` : name);
  };
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));

  const wait = ms => page.waitForTimeout(ms);
  const getPad = value => page.evaluate(patch => Object.assign(window.__fakePad, patch), value);
  const setButtons = async values => page.evaluate(list => {
    window.__fakePad.buttons = Array(17).fill(0);
    for (const [index, value] of Object.entries(list || {})) window.__fakePad.buttons[Number(index)] = value;
  }, values);
  const tap = async (index, hold = 130, rest = 130) => {
    await page.evaluate(button => { window.__fakePad.buttons[button] = 1; }, index);
    await wait(hold);
    await page.evaluate(button => { window.__fakePad.buttons[button] = 0; }, index);
    await wait(rest);
  };
  const hold = async (index, duration) => {
    await page.evaluate(button => { window.__fakePad.buttons[button] = 1; }, index);
    await wait(duration);
    await page.evaluate(button => { window.__fakePad.buttons[button] = 0; }, index);
    await wait(140);
  };
  const info = () => page.evaluate(() => ({
    bsOpen: window.TurboBigScreen?.isOpen(),
    selected: window.TurboBigScreen?.getSelectedId(),
    tab: window.TurboBigScreen?.getTab(),
    gameOpen: window.TurboApp?.isGameOpen(),
    active: window.TurboApp?.getActiveItem()?.id || null,
    quickOpen: document.querySelector("#tg-bs-quick-dialog")?.open || false,
    testOpen: document.querySelector("#tg-bs-test-dialog")?.open || false,
    settingsOpen: document.querySelector("#tg-bs-settings-dialog")?.open || false,
    helpOpen: document.querySelector("#tg-bs-help-dialog")?.open || false,
    fullscreen: Boolean(document.fullscreenElement),
    overlayHidden: document.querySelector("#tg-bigscreen")?.hidden,
    siteInert: document.querySelector(".site-shell")?.inert || false,
    scrollY: window.scrollY
  }));
  const openQuickWithHold = async () => {
    await page.evaluate(() => { window.__fakePad.buttons[9] = 1; });
    await page.waitForFunction(() => document.querySelector("#tg-bs-quick-dialog")?.open, null, { timeout: 4000 });
    await page.evaluate(() => { window.__fakePad.buttons[9] = 0; });
    await wait(160);
  };
  const waitForFrame = async () => {
    await page.waitForSelector("#game-dialog[open] #game-frame[srcdoc]", { timeout: 15000 });
    await page.waitForFunction(() => document.querySelector("#player-loading")?.hidden === true, null, { timeout: 20000 });
    await wait(350);
    const handle = await page.locator("#game-frame").elementHandle();
    const frame = await handle.contentFrame();
    await frame.evaluate(() => {
      window.__keys = [];
      window.addEventListener("keydown", event => window.__keys.push(event.code));
    });
    return { handle, frame };
  };
  const exitQuickWithMouse = async () => {
    await page.locator('#tg-bs-quick-list [data-quick="exit"]').click({ timeout: 5000 });
    await page.waitForFunction(() => !window.TurboApp.isGameOpen(), null, { timeout: 10000 });
    await wait(500);
  };
  const exitQuickWithController = async () => {
    await openQuickWithHold();
    for (let index = 0; index < 4; index += 1) await tap(13, 120, 110);
    const focused = await page.evaluate(() => document.activeElement?.dataset?.quick);
    assert.equal(focused, "exit", "D-pad down should focus Exit to catalog");
    await tap(0, 130, 130);
    await page.waitForFunction(() => !window.TurboApp.isGameOpen(), null, { timeout: 10000 });
    await wait(500);
  };

  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    page.setDefaultTimeout(12000);
    await page.addInitScript(fakeGamepadInit);
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboApp && window.TurboPlus && window.TurboBigScreen && document.querySelector("#result-count")?.textContent, null, { timeout: 30000 });

    // ---------------------------------------------------------------- Existing site
    const before = await page.evaluate(() => ({
      resultCount: document.querySelector("#result-count").textContent,
      catalogCards: document.querySelectorAll("#game-grid .game-card").length,
      bigScreenButton: Boolean(document.querySelector("#tg-bigscreen-button")),
      bigScreenHeroButton: Boolean(document.querySelector("#tg-bigscreen-hero-button")),
      footerButton: Boolean(document.querySelector('[data-tg-bigscreen="1"]')),
      headerOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hubHasBigScreen: false
    }));
    assert.match(before.resultCount, /items/i, "The normal catalog should load before Big Screen Mode opens");
    assert.ok(before.catalogCards > 0, "Normal game cards should render");
    assert.ok(before.bigScreenButton && before.bigScreenHeroButton && before.footerButton, "Big Screen entry buttons should exist");
    assert.equal(before.headerOverflow, 0, "Adding the header Big Screen button must not create page overflow");
    passed("Existing homepage still loads with the full catalog", `${before.catalogCards} cards on the first page`);

    const counts = await page.evaluate(() => ({
      verified: window.TurboBigScreen.getVerifiedIds().length,
      native: window.TurboBigScreen.getNativeIds().length,
      bridge: window.TurboBigScreen.getBridgeIds().length,
      compatBridge: window.TurboBigScreen.getCompatibility("glow-circuit"),
      compatNative: window.TurboBigScreen.getCompatibility("library-source/emulated/nes/cltetris.html"),
      compatNone: window.TurboBigScreen.getCompatibility("orbit-breaker")
    }));
    assert.equal(counts.verified, expected.verified, "Verified library count should match the real catalog");
    assert.equal(counts.native, expected.native, "Native controller count should match the real catalog");
    assert.equal(counts.bridge, expected.bridge, "Big Screen keys count should match the local bridge list");
    assert.equal(counts.verified, counts.native + counts.bridge, "Verified library should contain only native and bridge titles");
    assert.deepEqual([counts.compatBridge, counts.compatNative, counts.compatNone], ["bridge", "native", "none"]);
    report.details.counts = counts;
    passed("Verified controller library matches the catalog", `${counts.verified} titles: ${counts.native} native and ${counts.bridge} Big Screen keys`);

    // ------------------------------------------------------------ Keyboard fallback
    await page.keyboard.press("b");
    await page.waitForFunction(() => window.TurboBigScreen.isOpen(), null, { timeout: 5000 });
    await wait(350);
    const opened = await page.evaluate(() => {
      const selected = document.querySelector(".tg-bs-card.is-selected");
      const art = selected?.querySelector(".tg-bs-card-art");
      const style = art ? getComputedStyle(art) : null;
      return {
        open: window.TurboBigScreen.isOpen(),
        hidden: document.querySelector("#tg-bigscreen").hidden,
        inert: document.querySelector(".site-shell").inert,
        ariaHidden: document.querySelector(".site-shell").getAttribute("aria-hidden"),
        selected: window.TurboBigScreen.getSelectedId(),
        title: document.querySelector("#tg-bs-title").textContent,
        heroArt: document.querySelector("#tg-bs-hero-art").getAttribute("src"),
        cardCount: document.querySelectorAll(".tg-bs-card").length,
        selectedCount: document.querySelectorAll(".tg-bs-card.is-selected").length,
        selectedCurrent: selected?.getAttribute("aria-current"),
        selectedBorder: style?.borderTopColor,
        selectedShadow: style?.boxShadow,
        selectedArtHeight: Math.round(art?.getBoundingClientRect().height || 0),
        focusCard: document.activeElement?.classList.contains("tg-bs-card"),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        page: document.querySelector("#tg-bs-page").textContent,
        gridCols: getComputedStyle(document.querySelector("#tg-bs-grid")).gridTemplateColumns.split(" ").length
      };
    });
    assert.equal(opened.open, true);
    assert.equal(opened.hidden, false);
    assert.equal(opened.inert, true, "Background site should be inert while Big Screen Mode is open");
    assert.equal(opened.selectedCount, 1, "Exactly one card should be highlighted as selected");
    assert.equal(opened.selectedCurrent, "true");
    assert.notEqual(opened.selectedBorder, "rgb(51, 65, 85)", "Selected artwork should use the bright lime border");
    assert.match(opened.selectedShadow, /rgb/, "Selected artwork should have a visible glow shadow");
    assert.ok(opened.selectedArtHeight >= 180, "Selected artwork should be large on a desktop/large monitor");
    assert.equal(opened.focusCard, true, "Keyboard focus should start on the selected game card");
    assert.equal(opened.overflow, 0, "Big Screen Mode should not overflow horizontally");
    assert.ok(opened.title.length > 1 && opened.heroArt.length > 1, "Hero should show large artwork and the selected title");
    assert.equal(opened.gridCols, 4, "Desktop layout should show four large cards per row");
    assert.ok(opened.cardCount >= 10, "A page of large cards should render");
    report.details.desktop = opened;
    passed("Keyboard B opens Big Screen Mode with large artwork and strong selected-game highlight", `${opened.cardCount} cards, ${opened.page}`);

    let state = await info();
    const listBefore = await page.evaluate(() => window.TurboBigScreen.getListIds());
    const startIndex = listBefore.indexOf(state.selected);
    await page.keyboard.press("ArrowRight");
    await wait(150);
    let nextState = await info();
    assert.equal(listBefore.indexOf(nextState.selected), startIndex + 1, "Right arrow should move one card");
    await page.keyboard.press("ArrowDown");
    await wait(150);
    nextState = await info();
    assert.equal(listBefore.indexOf(nextState.selected), startIndex + 1 + 4, "Down arrow should move one row");
    await page.keyboard.press("ArrowLeft");
    await wait(150);
    nextState = await info();
    assert.equal(listBefore.indexOf(nextState.selected), startIndex + 4, "Left arrow should move back one card");
    await page.keyboard.press("ArrowUp");
    await wait(150);
    nextState = await info();
    assert.equal(nextState.selected, state.selected, "Up arrow should return to the first selected card");
    const heroSync = await page.evaluate(() => ({
      title: document.querySelector("#tg-bs-title").textContent,
      cardTitle: document.querySelector(".tg-bs-card.is-selected .tg-bs-card-title")?.textContent,
      focus: document.activeElement?.classList.contains("tg-bs-card") && document.activeElement.classList.contains("is-selected")
    }));
    assert.equal(heroSync.title, heroSync.cardTitle, "Hero title should follow the selected card");
    assert.equal(heroSync.focus, true, "Focus should stay on the selected card");
    passed("Keyboard arrows move through the library and update the hero");

    await page.keyboard.press("e");
    await wait(200);
    let tabs = await info();
    assert.equal(tabs.tab, "native", "E should move to the next library tab");
    const nativeCount = await page.evaluate(() => window.TurboBigScreen.getListIds().length);
    assert.equal(nativeCount, expected.native, "Native tab should list every native controller game");
    await page.keyboard.press("q");
    await wait(200);
    tabs = await info();
    assert.equal(tabs.tab, "all", "Q should move back to the previous tab");

    const favId = await page.evaluate(() => window.TurboBigScreen.getSelectedId());
    await page.keyboard.press("f");
    await wait(250);
    let favoriteState = await page.evaluate(id => ({
      fav: window.TurboApp.favorites.has(id),
      pressed: document.querySelector("#tg-bs-save").getAttribute("aria-pressed"),
      label: document.querySelector("#tg-bs-save-label").textContent,
      count: [...document.querySelectorAll("#tg-bs-tab-favorites .count")].map(node => node.textContent)[0]
    }), favId);
    assert.equal(favoriteState.fav, true);
    assert.equal(favoriteState.pressed, "true");
    assert.equal(favoriteState.label, "Saved");
    await page.keyboard.press("f");
    await wait(250);
    favoriteState = await page.evaluate(id => ({
      fav: window.TurboApp.favorites.has(id),
      pressed: document.querySelector("#tg-bs-save").getAttribute("aria-pressed"),
      count: document.querySelector("#tg-bs-tab-favorites .count").textContent
    }), favId);
    assert.equal(favoriteState.fav, false);
    assert.equal(favoriteState.pressed, "false");
    assert.equal(favoriteState.count, "0");
    passed("Keyboard E/Q changes tabs and F saves or removes favorites", favId);

    await page.keyboard.press("m");
    await page.waitForFunction(() => document.querySelector("#tg-bs-quick-dialog")?.open, null, { timeout: 3000 });
    const menuButtons = await page.evaluate(() => [...document.querySelectorAll("#tg-bs-quick-list .tg-bs-quick-btn")].map(button => button.dataset.quick));
    assert.deepEqual(menuButtons, ["resume", "test", "settings", "help", "fullscreen", "leave"], "Library menu should offer every controller tool");
    await page.keyboard.press("Escape");
    await wait(200);
    assert.equal((await info()).quickOpen, false, "Escape should close the Big Screen menu");

    await page.keyboard.press("t");
    await page.waitForFunction(() => document.querySelector("#tg-bs-test-dialog")?.open, null, { timeout: 3000 });
    const noPadTest = await page.evaluate(() => ({
      kind: document.querySelector("#tg-bs-test-kind").dataset.kind,
      label: document.querySelector("#tg-bs-test-kind").textContent,
      warning: document.querySelector(".tg-bs-test-warning").textContent
    }));
    assert.equal(noPadTest.kind, "none");
    assert.match(noPadTest.warning, /simulated|virtual/i, "Test screen should explain simulated and hardware controller differences");
    await page.keyboard.press("Escape");
    await wait(200);
    assert.equal((await info()).testOpen, false, "Escape should close the controller test");

    await page.keyboard.press("c");
    await page.waitForFunction(() => document.querySelector("#tg-bs-settings-dialog")?.open, null, { timeout: 3000 });
    assert.equal(await page.locator("#tg-bs-settings-body .tg-bs-map-row").count(), 7, "Settings should list all seven remappable actions");
    await page.keyboard.press("Escape");
    await wait(200);
    assert.equal((await info()).settingsOpen, false, "Escape should close button settings");

    await page.keyboard.press("g");
    await page.waitForFunction(() => document.fullscreenElement &&
      document.querySelector("#tg-bs-fullscreen").textContent === "Exit fullscreen", null, { timeout: 5000 });
    const fullOn = await page.evaluate(() => ({ full: Boolean(document.fullscreenElement), label: document.querySelector("#tg-bs-fullscreen").textContent }));
    assert.equal(fullOn.full, true, "Keyboard G should enter fullscreen when the browser allows it");
    assert.equal(fullOn.label, "Exit fullscreen");
    await page.keyboard.press("g");
    await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 });
    assert.equal((await info()).fullscreen, false, "Keyboard G should leave fullscreen");
    passed("Keyboard opens the Big Screen menu, test screen, settings and fullscreen");

    await page.keyboard.press("Escape");
    await wait(300);
    const closed = await page.evaluate(() => ({
      bsOpen: window.TurboBigScreen.isOpen(),
      hidden: document.querySelector("#tg-bigscreen").hidden,
      inert: document.querySelector(".site-shell").inert,
      ariaHidden: document.querySelector(".site-shell").hasAttribute("aria-hidden"),
      dataset: document.documentElement.dataset.bigscreen || null,
      bodyClass: document.documentElement.classList.contains("tg-bigscreen-open"),
      focusId: document.activeElement?.id
    }));
    assert.equal(closed.bsOpen, false);
    assert.equal(closed.hidden, true);
    assert.equal(closed.inert, false, "Background site should work again after Big Screen Mode closes");
    assert.equal(closed.ariaHidden, false);
    assert.equal(closed.dataset, null);
    assert.equal(closed.bodyClass, false);
    assert.equal(closed.focusId, "tg-bigscreen-button", "Focus should return to the Big Screen entry button");
    passed("Escape closes Big Screen Mode and restores the normal site");

    await page.keyboard.press("b");
    await page.waitForFunction(() => window.TurboBigScreen.isOpen(), null, { timeout: 3000 });
    await wait(250);

    // ------------------------------------------------------------ Controller connect
    await getPad({ connected: true, id: "Simulated Xbox Controller (Test)" });
    await page.waitForFunction(() => document.querySelector("#tg-bs-pad-pill")?.dataset.family === "xbox", null, { timeout: 4000 });
    await wait(200);
    const connected = await page.evaluate(() => ({
      label: document.querySelector("#tg-bs-pad-label").textContent,
      family: document.querySelector("#tg-bs-pad-pill").dataset.family,
      notify: document.querySelector("#tg-bs-notify").textContent,
      visible: document.querySelector("#tg-bs-notify").classList.contains("is-visible"),
      popoverOpen: document.querySelector("#tg-bs-notify").matches(":popover-open"),
      info: window.TurboBigScreen.getControllerInfo(),
      hints: [...document.querySelectorAll("#tg-bs-hints .tg-bs-hint kbd")].map(node => node.textContent).join(" ")
    }));
    assert.match(connected.label, /Xbox-style controller: Simulated Xbox Controller/);
    assert.equal(connected.family, "xbox");
    assert.match(connected.notify, /Controller connected: Simulated Xbox Controller/);
    assert.equal(connected.visible, true, "Connection notification should be visible");
    assert.equal(connected.popoverOpen, true, "Connection notification should sit above dialogs");
    assert.equal(connected.info.kind, "simulated");
    assert.equal(connected.info.family, "xbox");
    assert.equal(connected.info.vibration, true);
    assert.match(connected.hints, /^A\b/);
    passed("Simulated Xbox-style controller connects with notification, status pill and vibration support", connected.notify);

    // ------------------------------------------------------------ Controller navigation
    const navStart = await page.evaluate(() => ({
      list: window.TurboBigScreen.getListIds(),
      selected: window.TurboBigScreen.getSelectedId(),
      cols: getComputedStyle(document.querySelector("#tg-bs-grid")).gridTemplateColumns.split(" ").length
    }));
    const startIdx = navStart.list.indexOf(navStart.selected);
    const rumbleStart = await page.evaluate(() => window.__fakePad.rumbles.length);
    await tap(15);
    let controllerState = await page.evaluate(() => ({
      selected: window.TurboBigScreen.getSelectedId(),
      focus: document.activeElement?.classList.contains("is-selected"),
      title: document.querySelector("#tg-bs-title").textContent,
      rumbles: window.__fakePad.rumbles.length
    }));
    assert.equal(navStart.list.indexOf(controllerState.selected), startIdx + 1, "D-pad right should move to the next card");
    assert.equal(controllerState.focus, true, "Selected card should receive focus");
    const selectedTitle = await page.evaluate(() => document.querySelector(".tg-bs-card.is-selected .tg-bs-card-title")?.textContent);
    assert.equal(controllerState.title, selectedTitle, "Hero title should match the selected card after controller movement");
    assert.ok(controllerState.rumbles > rumbleStart, "Vibration should fire on navigation when supported and enabled");
    assert.equal(await page.evaluate(() => window.__fakePad.rumbles.at(-1).type), "dual-rumble");

    await tap(13);
    controllerState = await page.evaluate(() => ({ selected: window.TurboBigScreen.getSelectedId() }));
    assert.equal(navStart.list.indexOf(controllerState.selected), startIdx + 1 + navStart.cols, "D-pad down should move one row");
    await tap(14);
    controllerState = await page.evaluate(() => ({ selected: window.TurboBigScreen.getSelectedId() }));
    assert.equal(navStart.list.indexOf(controllerState.selected), startIdx + navStart.cols, "D-pad left should move back one card");
    await tap(12);
    controllerState = await page.evaluate(() => ({ selected: window.TurboBigScreen.getSelectedId() }));
    assert.equal(controllerState.selected, navStart.selected, "D-pad up should return to the first card");

    // Left stick moves like the D-pad.
    await getPad({ axes: [0.9, 0, 0, 0] });
    await wait(220);
    await getPad({ axes: [0, 0, 0, 0] });
    await wait(160);
    controllerState = await page.evaluate(() => ({ selected: window.TurboBigScreen.getSelectedId() }));
    assert.equal(navStart.list.indexOf(controllerState.selected), startIdx + 1, "Left stick should move the selection");
    await tap(14);

    // Holding a direction repeats smoothly.
    await page.evaluate(() => { window.__fakePad.buttons[13] = 1; });
    await wait(780);
    await page.evaluate(() => { window.__fakePad.buttons[13] = 0; });
    await wait(160);
    const repeated = await page.evaluate(() => ({ selected: window.TurboBigScreen.getSelectedId(), list: window.TurboBigScreen.getListIds() }));
    assert.ok(repeated.list.indexOf(repeated.selected) >= startIdx + navStart.cols * 2, "Holding down should repeat and skip several rows");
    await page.keyboard.press("q");
    await wait(160);
    await page.keyboard.press("e");
    await wait(220);
    passed("D-pad, left stick and repeat navigation move smoothly", `repeated to index ${repeated.list.indexOf(repeated.selected)}`);

    // Tab buttons: Y (nextFilter), RB/LB shoulders.
    await tap(3);
    let ctlTabs = await info();
    assert.equal(ctlTabs.tab, "native", "Y should move to the next tab");
    await tap(4);
    ctlTabs = await info();
    assert.equal(ctlTabs.tab, "all", "LB should move to the previous tab");
    await tap(5);
    ctlTabs = await info();
    assert.equal(ctlTabs.tab, "native", "RB should move to the next tab");
    await tap(4);
    await wait(180);
    passed("Controller next-filter and shoulder buttons switch library tabs");

    // Save favorite with X and check Favorites tab.
    await page.evaluate(() => window.TurboBigScreen.select("pulsar-hockey"));
    await wait(150);
    await tap(2, 170, 200);
    await page.waitForFunction(() => window.TurboApp.favorites.has("pulsar-hockey"), null, { timeout: 3000 });
    await wait(180);
    let ctlFav = await page.evaluate(() => ({
      fav: window.TurboApp.favorites.has("pulsar-hockey"),
      pressed: document.querySelector("#tg-bs-save").getAttribute("aria-pressed")
    }));
    assert.equal(ctlFav.fav, true, "X should save the selected game");
    assert.equal(ctlFav.pressed, "true");
    for (let attempt = 0; attempt < 6 && (await info()).tab !== "favorites"; attempt += 1) await tap(3);
    ctlFav = await info();
    assert.equal(ctlFav.tab, "favorites", "Y should cycle to the Favorites tab");
    const favList = await page.evaluate(() => window.TurboBigScreen.getListIds());
    assert.deepEqual(favList, ["pulsar-hockey"], "Favorites tab should contain the saved controller game");
    passed("Controller X saves a favorite and the Favorites tab lists it");

    // Go to Big Screen keys tab and pick Glow Circuit.
    for (let attempt = 0; attempt < 7 && (await info()).tab !== "keys"; attempt += 1) await tap(3);
    assert.equal((await info()).tab, "keys", "Y should cycle to the Big Screen keys tab");
    await wait(200);
    let keysSelected = await info();
    assert.equal(keysSelected.selected, "pulsar-hockey", "Keys tab should start at the first bridge game");
    await tap(15, 150, 160);
    await tap(15, 150, 160);
    const chosen = await page.evaluate(() => ({ selected: window.TurboBigScreen.getSelectedId(), title: document.querySelector("#tg-bs-title").textContent }));
    assert.equal(chosen.selected, "glow-circuit", "D-pad should reach Glow Circuit");
    assert.equal(chosen.title, "Glow Circuit");
    report.details.selected = chosen;

    // ------------------------------------------------------------ Play bridge game
    await tap(0, 140, 140);
    await page.waitForFunction(() => window.TurboApp.isGameOpen() && window.TurboApp.getActiveItem()?.id === "glow-circuit", null, { timeout: 12000 });
    const glow = await waitForFrame();
    let gameState = await info();
    assert.equal(gameState.bsOpen, true, "Big Screen Mode should stay open behind the game");
    assert.equal(gameState.selected, "glow-circuit", "Return selection should stay on the launched game");
    assert.equal(await page.locator("#game-dialog").getAttribute("open"), "", "Game dialog should be open");

    // Confirm sends Space to the bridge game and starts it.
    await tap(0, 140, 180);
    await wait(250);
    let frameState = await glow.frame.evaluate(() => ({
      keys: window.__keys,
      overlayHidden: document.querySelector("#overlay")?.hidden,
      headline: document.querySelector("#headline")?.textContent || ""
    }));
    assert.ok(frameState.keys.includes("Space"), "Controller confirm should send Space to the Big Screen keys game");
    assert.equal(frameState.overlayHidden, true, "Glow Circuit should leave its menu after controller confirm");

    await tap(15, 160, 160);
    frameState = await glow.frame.evaluate(() => ({ keys: window.__keys }));
    assert.ok(frameState.keys.includes("ArrowRight"), "D-pad right should send ArrowRight to the bridge game");

    gameState = await info();
    const background = await page.evaluate(() => ({
      selected: window.TurboBigScreen.getSelectedId(),
      tab: window.TurboBigScreen.getTab(),
      scrollY: window.scrollY,
      openDialogs: document.querySelectorAll("dialog[open]").length,
      siteInert: document.querySelector(".site-shell").inert,
      activeTag: document.activeElement?.id || document.activeElement?.tagName
    }));
    assert.equal(background.selected, "glow-circuit", "Playing inputs must not move the background library selection");
    assert.equal(background.tab, "keys", "Playing inputs must not change the background tab");
    assert.equal(background.scrollY, gameState.scrollY, "Playing inputs must not scroll the background page");
    assert.equal(background.openDialogs, 1, "No background dialog should open from gameplay input");
    assert.equal(background.siteInert, true);
    assert.equal(background.activeTag, "game-frame", "Game frame should own focus while playing");
    passed("Controller launches Glow Circuit and bridge keys reach the game only", `keys: ${frameState.keys.join(", ")}`);
    passed("Controller inputs do not change the background website while playing");

    // Short Start tap must not open the quick menu. Hold opens it.
    await tap(9, 80, 160);
    assert.equal((await info()).quickOpen, false, "A short Start press must pass through for native gamepad games");
    await openQuickWithHold();
    const quickState = await page.evaluate(() => ({
      open: document.querySelector("#tg-bs-quick-dialog").open,
      title: document.querySelector("#tg-bs-quick-title").textContent,
      buttons: [...document.querySelectorAll("#tg-bs-quick-list .tg-bs-quick-btn")].map(button => button.dataset.quick),
      status: document.querySelector("#tg-bs-quick-status").textContent,
      focus: document.activeElement?.dataset?.quick
    }));
    assert.equal(quickState.open, true, "Holding Start should open the quick menu");
    assert.equal(quickState.title, "Glow Circuit");
    assert.deepEqual(quickState.buttons, ["resume", "restart", "fullscreen", "settings", "exit", "leave"]);
    assert.equal(quickState.focus, "resume");
    assert.match(quickState.status, /Simulated Xbox Controller connected/);
    passed("Holding Start opens the controller-friendly quick menu; a short tap does not");

    // Keyboard M from inside the game frame opens the quick menu too.
    await tap(1, 120, 220);
    assert.equal((await info()).quickOpen, false, "Back should close the quick menu");
    await page.locator("#game-frame").focus();
    await page.keyboard.press("m");
    await page.waitForFunction(() => document.querySelector("#tg-bs-quick-dialog")?.open, null, { timeout: 4000 });
    assert.equal((await info()).quickOpen, true, "Keyboard M inside the game frame should open the quick menu");
    await page.keyboard.press("Escape");
    await wait(220);
    assert.equal((await info()).quickOpen, false, "Escape should close the quick menu");
    passed("Keyboard M opens the quick menu from inside the game; Escape closes it");

    // Fullscreen from the open quick menu stays usable and the game fills the display.
    await page.locator("#game-frame").focus();
    await page.keyboard.press("m");
    await page.waitForFunction(() => document.querySelector("#tg-bs-quick-dialog")?.open, null, { timeout: 4000 });
    await page.locator('#tg-bs-quick-list [data-quick="fullscreen"]').click({ timeout: 5000 });
    await page.waitForFunction(() => Boolean(document.fullscreenElement), null, { timeout: 5000 }).catch(() => {});
    const fullscreenState = await page.evaluate(() => {
      const dialog = document.querySelector("#game-dialog").getBoundingClientRect();
      const quick = document.querySelector("#tg-bs-quick-dialog").getBoundingClientRect();
      return {
        element: document.fullscreenElement?.tagName || null,
        label: document.querySelector('#tg-bs-quick-list [data-quick="fullscreen"] small')?.textContent || "",
        dialog: { width: Math.round(dialog.width), height: Math.round(dialog.height) },
        quickVisible: quick.width > 0 && quick.height > 0,
        viewport: { width: innerWidth, height: innerHeight }
      };
    });
    assert.equal(fullscreenState.element, "HTML", "Big Screen fullscreen should use the page root so menus stay visible");
    assert.equal(fullscreenState.quickVisible, true, "Quick menu should stay visible in fullscreen");
    assert.ok(Math.abs(fullscreenState.dialog.width - fullscreenState.viewport.width) <= 2, "Game dialog should fill the fullscreen width");
    assert.ok(Math.abs(fullscreenState.dialog.height - fullscreenState.viewport.height) <= 2, "Game dialog should fill the fullscreen height");
    await page.locator('#tg-bs-quick-list [data-quick="fullscreen"]').click({ timeout: 5000 });
    await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 });
    await wait(200);
    await page.keyboard.press("Escape");
    await wait(300);
    if (await page.evaluate(() => document.querySelector("#tg-bs-quick-dialog")?.open)) {
      // Some headless fullscreen exits swallow the first Escape; close the menu with its Resume button.
      await page.locator('#tg-bs-quick-list [data-quick="resume"]').click({ timeout: 3000 });
      await wait(220);
    }
    passed("Fullscreen from the quick menu fills the display and keeps the menu visible");

    // Restart game.
    await openQuickWithHold();
    await tap(13, 120, 120);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.quick), "restart");
    await tap(0, 130, 120);
    await page.waitForFunction(() => !document.querySelector("#tg-bs-quick-dialog")?.open, null, { timeout: 4000 });
    await page.waitForFunction(() => document.querySelector("#game-dialog[open] #game-frame[srcdoc]"), null, { timeout: 12000 });
    await wait(500);
    const oldGone = await glow.handle.evaluate(element => !element.isConnected).catch(() => true);
    assert.equal(oldGone, true, "Restart should replace the game frame");
    const restarted = await info();
    assert.equal(restarted.gameOpen, true, "Game should still be open after restart");
    assert.equal(restarted.active, "glow-circuit");
    const restartedFrame = await waitForFrame();
    await tap(0, 140, 180);
    const restartedKeys = await restartedFrame.frame.evaluate(() => ({ keys: window.__keys, overlayHidden: document.querySelector("#overlay")?.hidden }));
    assert.ok(restartedKeys.keys.includes("Space"), "Bridge keys should work after restart");
    assert.equal(restartedKeys.overlayHidden, true, "Restarted game should start from controller input");
    passed("Quick menu Restart reloads the game and controller input still works");

    // Disconnect and reconnect while playing.
    await getPad({ connected: false });
    await page.waitForFunction(() => document.querySelector("#tg-bs-quick-dialog")?.open, null, { timeout: 4000 });
    const disconnected = await page.evaluate(() => ({
      quickOpen: document.querySelector("#tg-bs-quick-dialog").open,
      status: document.querySelector("#tg-bs-quick-status").textContent,
      statusClass: document.querySelector("#tg-bs-quick-status").className,
      notify: document.querySelector("#tg-bs-notify").textContent,
      notifyVisible: document.querySelector("#tg-bs-notify").classList.contains("is-visible"),
      pad: document.querySelector("#tg-bs-pad-label").textContent,
      gameOpen: window.TurboApp.isGameOpen()
    }));
    assert.equal(disconnected.quickOpen, true, "Disconnecting while playing should open the quick menu");
    assert.match(disconnected.status, /Controller disconnected/i);
    assert.match(disconnected.statusClass, /is-warning/);
    assert.match(disconnected.notify, /Controller disconnected: Simulated Xbox Controller/);
    assert.equal(disconnected.notifyVisible, true);
    assert.equal(disconnected.pad, "No controller connected");
    assert.equal(disconnected.gameOpen, true, "The game should stay loaded after a disconnect");

    await getPad({ connected: true, id: "Simulated Xbox Controller (Test)" });
    await page.waitForFunction(() => /Controller reconnected/i.test(document.querySelector("#tg-bs-quick-status")?.textContent || ""), null, { timeout: 4000 });
    await wait(200);
    const reconnected = await page.evaluate(() => ({
      quickOpen: document.querySelector("#tg-bs-quick-dialog").open,
      status: document.querySelector("#tg-bs-quick-status").textContent,
      statusClass: document.querySelector("#tg-bs-quick-status").className,
      notify: document.querySelector("#tg-bs-notify").textContent,
      notifyVisible: document.querySelector("#tg-bs-notify").classList.contains("is-visible"),
      pad: document.querySelector("#tg-bs-pad-label").textContent,
      focus: document.activeElement?.dataset?.quick
    }));
    assert.equal(reconnected.quickOpen, true);
    assert.match(reconnected.status, /Controller reconnected/i);
    assert.match(reconnected.statusClass, /is-good/);
    assert.match(reconnected.notify, /Controller reconnected: Simulated Xbox Controller/);
    assert.equal(reconnected.notifyVisible, true);
    assert.match(reconnected.pad, /Xbox-style controller/);
    await tap(0, 140, 220);
    const resumed = await info();
    assert.equal(resumed.quickOpen, false, "Confirming Resume should close the quick menu");
    assert.equal(resumed.gameOpen, true, "Game should stay open after reconnect and resume");
    passed("Disconnect while playing opens the quick menu; reconnect restores controller and Resume works", reconnected.notify);

    // Exit to catalog with controller.
    await exitQuickWithController();
    const exited = await info();
    assert.equal(exited.gameOpen, false, "Exit to catalog should close the game");
    assert.equal(exited.bsOpen, true, "Exit to catalog should keep Big Screen Mode open");
    assert.equal(exited.overlayHidden, false);
    assert.equal(exited.selected, "glow-circuit", "Exit should return to the launched game in the library");
    const exitFocus = await page.evaluate(() => ({ card: document.querySelector(".tg-bs-card.is-selected")?.dataset.bsId, focused: document.activeElement?.classList.contains("is-selected"), urlPlay: new URL(location.href).searchParams.has("play") }));
    assert.equal(exitFocus.card, "glow-circuit");
    assert.equal(exitFocus.focused, true, "Focus should return to the selected card");
    assert.equal(exitFocus.urlPlay, false, "Closing the game should remove the play link");
    passed("Quick menu Exit to catalog returns to the same selected game");

    // ------------------------------------------------------------ Second game
    await tap(14, 140, 150);
    const secondChoice = await page.evaluate(() => ({ selected: window.TurboBigScreen.getSelectedId(), title: document.querySelector("#tg-bs-title").textContent }));
    assert.equal(secondChoice.selected, "skyline-sprint");
    await tap(0, 140, 150);
    await page.waitForFunction(() => window.TurboApp.isGameOpen() && window.TurboApp.getActiveItem()?.id === "skyline-sprint", null, { timeout: 12000 });
    const skyline = await waitForFrame();
    await tap(0, 140, 180);
    await wait(200);
    const skylineKeys = await skyline.frame.evaluate(() => ({ keys: window.__keys, overlayHidden: document.querySelector("#overlay")?.hidden }));
    assert.ok(skylineKeys.keys.includes("Space"), "Second game should receive bridge confirm");
    assert.equal(skylineKeys.overlayHidden, true, "Second game should start from controller input");
    // Keyboard quick menu and arrow navigation exits.
    await page.locator("#game-frame").focus();
    await page.keyboard.press("m");
    await page.waitForFunction(() => document.querySelector("#tg-bs-quick-dialog")?.open, null, { timeout: 4000 });
    for (let index = 0; index < 4; index += 1) {
      await page.keyboard.press("ArrowDown");
      await wait(70);
    }
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.quick), "exit");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !window.TurboApp.isGameOpen(), null, { timeout: 10000 });
    await wait(500);
    assert.equal((await info()).selected, "skyline-sprint");
    report.details.gamesPlayed = ["glow-circuit", "skyline-sprint"];
    passed("A second game launches, plays with the controller and exits with keyboard menu navigation");
    assert.equal(await page.locator("#tg-levelup").count(), 0, "A Passport level must not cover the controller library");

    // ------------------------------------------------------------ Native controller game
    await page.locator("#tg-bs-tab-native").click({ timeout: 5000 });
    await wait(220);
    await page.evaluate(() => window.TurboBigScreen.select("library-source/emulated/nes/cltetris.html"));
    await wait(250);
    assert.equal((await info()).selected, "library-source/emulated/nes/cltetris.html");
    await tap(0, 140, 150);
    await page.waitForFunction(() => window.TurboApp.isGameOpen() && window.TurboApp.getActiveItem()?.id === "library-source/emulated/nes/cltetris.html", null, { timeout: 12000 });
    const nativeFrame = await waitForFrame();
    const nativeState = await nativeFrame.frame.evaluate(() => ({
      keys: window.__keys || [],
      hasBridgeKey: false,
      overlayHidden: document.querySelector("#overlay")?.hidden ?? null,
      gamepadCount: typeof navigator.getGamepads === "function" ? navigator.getGamepads().length : 0
    }));
    const frameAttrs = await page.evaluate(() => ({
      allow: document.querySelector("#game-frame").getAttribute("allow") || "",
      sandbox: document.querySelector("#game-frame").getAttribute("sandbox") || ""
    }));
    assert.match(frameAttrs.allow, /gamepad/, "Game iframe must keep gamepad permission for native controller games");
    assert.doesNotMatch(frameAttrs.sandbox, /allow-same-origin/, "The player sandbox should stay restrictive");
    await tap(15, 150, 160);
    await tap(0, 140, 160);
    await wait(200);
    const nativeAfter = await nativeFrame.frame.evaluate(() => ({ keys: window.__keys || [], quick: false }));
    assert.ok(!nativeAfter.keys.includes("ArrowRight") && !nativeAfter.keys.includes("Space"), "Big Screen Mode must not inject bridge keys into a native controller game");
    assert.equal((await info()).quickOpen, false, "Short controller taps must not open the quick menu in a native game");
    await getPad({ connected: false });
    await page.waitForFunction(() => document.querySelector("#tg-bs-quick-dialog")?.open, null, { timeout: 4000 });
    await getPad({ connected: true, id: "Simulated Xbox Controller (Test)" });
    await page.waitForFunction(() => /Controller reconnected/i.test(document.querySelector("#tg-bs-quick-status")?.textContent || ""), null, { timeout: 4000 });
    await wait(180);
    for (let index = 0; index < 4; index += 1) await tap(13, 120, 110);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.quick), "exit");
    await tap(0, 130, 130);
    await page.waitForFunction(() => !window.TurboApp.isGameOpen(), null, { timeout: 10000 });
    await wait(500);
    assert.equal((await info()).selected, "library-source/emulated/nes/cltetris.html");
    report.details.native = { ...nativeState, frameAttrs, injectedBridgeKeys: false };
    passed("Native controller game keeps gamepad permission and never receives Big Screen key bridge input", `frame Gamepad API pads: ${nativeState.gamepadCount}`);

    // ------------------------------------------------------------ Test screen
    await page.keyboard.press("t");
    await page.waitForFunction(() => document.querySelector("#tg-bs-test-dialog")?.open, null, { timeout: 3000 });
    await page.evaluate(() => {
      window.__fakePad.buttons[0] = 1; window.__fakePad.buttons[3] = 1;
      window.__fakePad.axes = [0.5, -0.75, 0.25, 0];
    });
    await wait(260);
    const testScreen = await page.evaluate(() => ({
      kind: document.querySelector("#tg-bs-test-kind").dataset.kind,
      kindLabel: document.querySelector("#tg-bs-test-kind").textContent,
      source: document.querySelector("#tg-bs-test-source").textContent,
      warning: document.querySelector(".tg-bs-test-warning").textContent,
      notice: document.querySelector("#tg-bs-test-id").textContent,
      pressed: [...document.querySelectorAll(".tg-bs-test-btn.is-pressed")].map(node => node.dataset.btn),
      axes: [...document.querySelectorAll("#tg-bs-test-axes .tg-bs-axis span:last-child")].map(node => node.textContent),
      knob: document.querySelector("#tg-bs-stick-left-knob").style.transform,
      cells: document.querySelectorAll(".tg-bs-test-btn").length
    }));
    assert.equal(testScreen.kind, "simulated", "Injected simulated pad should be labelled simulated, not hardware");
    assert.equal(testScreen.kindLabel, "Simulated controller");
    assert.match(testScreen.warning, /simulated or virtual controller can look the same as real hardware/i);
    assert.match(testScreen.notice, /not real controller hardware/i);
    assert.deepEqual(testScreen.pressed.sort(), ["0", "3"], "Pressed buttons should highlight in the test screen");
    assert.match(testScreen.axes[0], /\+0\.50/);
    assert.match(testScreen.axes[1], /-0\.75/);
    assert.match(testScreen.knob, /translate\(19(?:\.0)?px, -28\.5px\)/);
    assert.equal(testScreen.cells, 16);
    const rumblesBeforeTest = await page.evaluate(() => window.__fakePad.rumbles.length);
    await page.locator("#tg-bs-test-rumble").click({ timeout: 5000 });
    await wait(150);
    const testVibration = await page.evaluate(() => ({
      rumbles: window.__fakePad.rumbles.length,
      last: window.__fakePad.rumbles.at(-1),
      feedback: document.querySelector("#tg-bs-test-feedback").textContent
    }));
    assert.ok(testVibration.rumbles > rumblesBeforeTest, "Test vibration should call the controller actuator");
    assert.equal(testVibration.last.type, "dual-rumble");
    assert.match(testVibration.feedback, /Vibration test sent/i);
    await page.evaluate(() => { window.__fakePad.buttons[0] = 0; window.__fakePad.buttons[3] = 0; window.__fakePad.axes = [0, 0, 0, 0]; });
    await hold(1, 1350); // Hold Back for about one second closes the test screen (extra time avoids frame-timing flakes).
    assert.equal((await info()).testOpen, false, "Holding Back should close the controller test screen");
    report.details.testScreen = testScreen;
    passed("Controller test screen shows live simulated input and distinguishes simulated tests from real hardware tests", "Simulated controller badge shown");
    passed("Test vibration calls the fake controller actuator and reports success");

    // ------------------------------------------------------------ Settings and remapping
    await page.keyboard.press("c");
    await page.waitForFunction(() => document.querySelector("#tg-bs-settings-dialog")?.open, null, { timeout: 3000 });
    const defaults = await page.evaluate(() => window.TurboBigScreen.getPrefs());
    assert.deepEqual(defaults.mappings, { confirm: 0, back: 1, favorite: 2, nextFilter: 3, prevTab: 4, nextTab: 5, menu: 9 });
    assert.equal(defaults.rumble, true);
    await page.locator("#tg-bs-map-confirm").click({ timeout: 5000 });
    await wait(120);
    assert.match(await page.locator("#tg-bs-map-confirm").textContent(), /Press a button/);
    await page.evaluate(() => { window.__fakePad.buttons[8] = 1; });
    await wait(150);
    await page.evaluate(() => { window.__fakePad.buttons[8] = 0; });
    await wait(220);
    const remapped = await page.evaluate(() => ({
      prefs: window.TurboBigScreen.getPrefs(),
      stored: JSON.parse(localStorage.getItem("turbogames:bigscreen") || "{}"),
      confirmText: document.querySelector("#tg-bs-map-confirm").textContent,
      favoriteText: document.querySelector("#tg-bs-map-favorite").textContent
    }));
    assert.equal(remapped.prefs.mappings.confirm, 8, "New confirm button should save");
    assert.equal(remapped.prefs.mappings.favorite, 2, "Other mappings should stay unchanged");
    assert.equal(remapped.prefs.mappings.nextFilter, 3);
    assert.equal(remapped.stored.mappings.confirm, 8, "Mapping should persist in localStorage");
    assert.match(remapped.confirmText, /View/);
    assert.match(remapped.favoriteText, /X/);
    passed("Button mapping capture updates labels and persists", "confirm -> View (button 9)");

    // Vibration off suppresses rumble; test screen reports it.
    await page.locator("#tg-bs-rumble-toggle").click({ timeout: 5000 });
    await wait(150);
    assert.equal(await page.locator("#tg-bs-rumble-toggle").getAttribute("aria-pressed"), "false");
    await page.locator("#tg-bs-settings-test").click({ timeout: 5000 });
    await page.waitForFunction(() => document.querySelector("#tg-bs-test-dialog")?.open, null, { timeout: 3000 });
    const rumblesOff = await page.evaluate(() => window.__fakePad.rumbles.length);
    await page.locator("#tg-bs-test-rumble").click({ timeout: 5000 });
    await wait(130);
    const offResult = await page.evaluate(() => ({ count: window.__fakePad.rumbles.length, feedback: document.querySelector("#tg-bs-test-feedback").textContent }));
    assert.equal(offResult.count, rumblesOff, "Vibration off must not send vibration commands");
    assert.match(offResult.feedback, /turned off/i);
    await page.keyboard.press("Escape");
    await wait(200);

    // Remapped confirm works in the library; old confirm does nothing.
    await page.locator("#tg-bs-tab-keys").click({ timeout: 5000 });
    await wait(220);
    await page.evaluate(() => window.TurboBigScreen.select("glow-circuit"));
    await wait(160);
    await tap(0, 120, 180); // old confirm should no longer launch after remap
    assert.equal((await info()).gameOpen, false, "Old confirm button should no longer launch after remap");
    await tap(8, 140, 180); // new confirm launches
    await page.waitForFunction(() => window.TurboApp.isGameOpen() && window.TurboApp.getActiveItem()?.id === "glow-circuit", null, { timeout: 12000 });
    await wait(300);
    await openQuickWithHold();
    await exitQuickWithMouse();
    assert.equal((await info()).gameOpen, false);
    report.details.gamesPlayed.push("glow-circuit (remapped confirm)");
    passed("Remapped controller button launches a game and the old button no longer does");

    // Reset defaults and turn vibration back on.
    await page.keyboard.press("c");
    await page.waitForFunction(() => document.querySelector("#tg-bs-settings-dialog")?.open, null, { timeout: 3000 });
    await page.locator("#tg-bs-map-reset").click({ timeout: 5000 });
    await wait(180);
    await page.locator("#tg-bs-rumble-toggle").click({ timeout: 5000 });
    await wait(150);
    const restored = await page.evaluate(() => ({
      prefs: window.TurboBigScreen.getPrefs(),
      stored: JSON.parse(localStorage.getItem("turbogames:bigscreen") || "{}"),
      rumblePressed: document.querySelector("#tg-bs-rumble-toggle").getAttribute("aria-pressed")
    }));
    assert.deepEqual(restored.prefs.mappings, defaults.mappings, "Reset defaults should restore all mappings");
    assert.equal(restored.stored.mappings.confirm, 0);
    assert.equal(restored.prefs.rumble, true);
    assert.equal(restored.rumblePressed, "true");
    await page.locator("#tg-bs-settings-done").click({ timeout: 5000 });
    await wait(200);
    assert.equal((await info()).settingsOpen, false);
    passed("Settings reset restores default mappings and vibration on");

    // ------------------------------------------------------------ PlayStation labels and library reconnect
    await getPad({ connected: false, id: "Simulated Playstation DualSense (Test)" });
    await page.waitForFunction(() => document.querySelector("#tg-bs-notify")?.textContent.includes("Controller disconnected"), null, { timeout: 4000 });
    await getPad({ connected: true, id: "Simulated Playstation DualSense (Test)" });
    await page.waitForFunction(() => document.querySelector("#tg-bs-pad-pill")?.dataset.family === "playstation", null, { timeout: 4000 });
    await wait(220);
    const ps = await page.evaluate(() => ({
      family: document.querySelector("#tg-bs-pad-pill").dataset.family,
      label: document.querySelector("#tg-bs-pad-label").textContent,
      notify: document.querySelector("#tg-bs-notify").textContent,
      hints: [...document.querySelectorAll("#tg-bs-hints .tg-bs-hint kbd")].map(node => node.textContent).join(" "),
      info: window.TurboBigScreen.getControllerInfo()
    }));
    assert.equal(ps.family, "playstation");
    assert.match(ps.label, /PlayStation-style controller/);
    assert.match(ps.notify, /Controller (?:re)?connected: Simulated Playstation DualSense/);
    assert.match(ps.hints, /Cross/);
    assert.match(ps.hints, /Circle/);
    assert.match(ps.hints, /Square/);
    assert.match(ps.hints, /Triangle/);
    assert.match(ps.hints, /Options/);
    assert.equal(ps.info.kind, "simulated");
    // D-pad navigation works with PlayStation pad too.
    const psBefore = await page.evaluate(() => window.TurboBigScreen.getSelectedId());
    await tap(15, 130, 150);
    const psAfter = await page.evaluate(() => window.TurboBigScreen.getSelectedId());
    assert.notEqual(psAfter, psBefore, "PlayStation-style simulated pad should navigate with the D-pad");
    passed("PlayStation-style labels and connection notification work with a simulated PlayStation pad", ps.notify);

    // ------------------------------------------------------------ Large TV and phone layouts
    await page.keyboard.press("Escape"); // close Big Screen to reset layout
    await wait(300);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.keyboard.press("b");
    await page.waitForFunction(() => window.TurboBigScreen.isOpen(), null, { timeout: 3000 });
    await wait(350);
    const tv = await page.evaluate(() => {
      const selected = document.querySelector(".tg-bs-card.is-selected");
      const rect = selected?.getBoundingClientRect();
      return {
        width: innerWidth, height: innerHeight,
        cols: getComputedStyle(document.querySelector("#tg-bs-grid")).gridTemplateColumns.split(" ").length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        selectedArtHeight: Math.round(selected?.querySelector(".tg-bs-card-art").getBoundingClientRect().height || 0),
        titleSize: parseFloat(getComputedStyle(document.querySelector("#tg-bs-title")).fontSize),
        selectedInViewport: Boolean(rect && rect.top >= 0 && rect.left >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth)
      };
    });
    assert.equal(tv.cols, 5, "TV width should show five large cards per row");
    assert.equal(tv.overflow, 0, "TV layout should not overflow horizontally");
    assert.ok(tv.selectedArtHeight >= 250, "Card artwork should be large on a TV");
    assert.ok(tv.titleSize >= 48, "Hero title should be large on a TV");
    assert.equal(tv.selectedInViewport, true, "Selected card should be fully in view on a TV");
    report.details.tv = tv;
    await page.keyboard.press("Escape");
    await wait(250);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press("b");
    await page.waitForFunction(() => window.TurboBigScreen.isOpen(), null, { timeout: 3000 });
    await wait(350);
    const phone = await page.evaluate(() => {
      const selected = document.querySelector(".tg-bs-card.is-selected");
      const rect = selected?.getBoundingClientRect();
      return {
        width: innerWidth,
        cols: getComputedStyle(document.querySelector("#tg-bs-grid")).gridTemplateColumns.split(" ").length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        headerButtonHidden: getComputedStyle(document.querySelector("#tg-bigscreen-button")).display === "none",
        selectedInViewport: Boolean(rect && rect.left >= 0 && rect.right <= innerWidth),
        exitVisible: document.querySelector('[data-bs-action="leave"]').getBoundingClientRect().width > 0
      };
    });
    assert.equal(phone.cols, 2, "Phone layout should show two cards per row");
    assert.equal(phone.overflow, 0, "Phone Big Screen layout should not overflow horizontally");
    assert.equal(phone.headerButtonHidden, true, "Header shortcut should hide on narrow phones to keep the normal header clean");
    assert.equal(phone.selectedInViewport, true);
    assert.equal(phone.exitVisible, true);
    report.details.phone = phone;
    await page.keyboard.press("Escape");
    await wait(250);
    await page.setViewportSize({ width: 1440, height: 1000 });
    passed("Big Screen layout stays usable on a 1920x1080 TV and a 390x844 phone", `TV 5 columns, phone 2 columns, no overflow`);

    // ------------------------------------------------------------ Direct link and site after close
    await page.goto(new URL("?bigscreen=1", baseUrl).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboBigScreen?.isOpen(), null, { timeout: 10000 });
    await wait(300);
    const direct = await page.evaluate(() => ({
      open: window.TurboBigScreen.isOpen(),
      dataset: document.documentElement.dataset.bigscreen,
      hidden: document.querySelector("#tg-bigscreen").hidden
    }));
    assert.equal(direct.open, true, "?bigscreen=1 should open Big Screen Mode");
    assert.equal(direct.dataset, "on");
    assert.equal(direct.hidden, false);
    await page.locator('[data-bs-action="leave"]').click({ timeout: 5000 });
    await wait(400);
    const leftDirect = await page.evaluate(() => ({
      open: window.TurboBigScreen.isOpen(),
      url: location.search,
      dataset: document.documentElement.dataset.bigscreen || null,
      inert: document.querySelector(".site-shell").inert,
      resultCount: document.querySelector("#result-count")?.textContent || "",
      bigscreenParam: new URL(location.href).searchParams.has("bigscreen")
    }));
    assert.equal(leftDirect.open, false);
    assert.equal(leftDirect.inert, false);
    assert.equal(leftDirect.bigscreenParam, false, "Leaving Big Screen Mode should clean the bigscreen URL parameter");
    assert.equal(leftDirect.dataset, null);
    assert.match(leftDirect.resultCount, /items/i, "Normal catalog should still work after leaving Big Screen Mode");
    // Normal search still works.
    await page.fill("#search", "minecraft");
    await wait(450);
    const searchCount = await page.evaluate(() => document.querySelector("#result-count")?.textContent || "");
    assert.ok(Number(searchCount.replace(/[^\d]/g, "").slice(0, 8)) > 0, "Normal search should still return games after Big Screen Mode");
    await page.fill("#search", "");
    await wait(300);
    passed("Direct ?bigscreen=1 link opens Big Screen Mode, Exit closes it and normal search still works");

    assert.deepEqual(errors, [], "No page errors should happen during Big Screen checks");
    report.passed = true;
    passed("No page errors during the full Big Screen check");
  } catch (error) {
    report.errors.push(error.stack || String(error));
    report.checks.push(`FAILED: ${error.message}`);
    throw error;
  } finally {
    report.errors.push(...errors.filter(message => !report.errors.some(entry => entry.includes(message))));
    try {
      await page.screenshot({ path: path.join(__dirname, "../outputs/_bigscreen-final.png") });
    } catch { /* Screenshot is optional in headless runs. */ }
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
  }
  return report;
}

module.exports = { runBigScreenChecks, expected };

if (require.main === module) {
  (async () => {
    let chromium;
    try { ({ chromium } = require("playwright")); }
    catch { console.error("Playwright is required to run this check. Install playwright and chromium first."); process.exit(2); }
    const executablePath = process.env.TURBO_CHROMIUM || process.env.CHROME_EXE || undefined;
    const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    const contextBrowser = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
    const page = await contextBrowser.newPage();
    try {
      const report = await runBigScreenChecks({ page, baseUrl: site.href });
      console.log(`PASS Big Screen Mode: ${report.checks.length} checks passed (${report.simulatedTests ? "simulated controller" : "controller"})`);
      console.log(`Report: ${reportPath}`);
      if (!report.passed) process.exitCode = 1;
    } catch (error) {
      console.error("FAIL", error.message);
      console.error(`Report: ${reportPath}`);
      process.exitCode = 1;
    } finally {
      await browser.close();
    }
  })();
}
