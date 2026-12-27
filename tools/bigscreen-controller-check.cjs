/* Big Screen Mode and Controller setup quality checks.
   Runs against the real local site with Playwright. Controller input is an
   injected simulated standard gamepad; no physical controller is used. */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const reportPath = process.env.TURBO_REPORT_PATH || path.join(__dirname, "../out/bigscreen-controller-check.json");
const report = { passed: false, site, generatedAt: new Date().toISOString(), method: "Headless Chromium with a simulated standard gamepad. Real controller hardware was not tested.", checks: [], measurements: {}, screenshots: [], errors: [] };
function check(name, condition, detail = "") {
  report.checks.push({ name, pass: Boolean(condition), detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  if (!condition) throw new Error(`CHECK FAILED: ${name}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  console.log(`PASS ${name}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}
function fakeGamepadInit(connect = false) {
  window.__fakePad = { connected: connect, id: "Simulated Xbox Controller (Test)", index: 0, mapping: "standard", buttons: Array(17).fill(0), axes: [0, 0, 0, 0], rumbles: [] };
  const getGamepads = () => {
    const p = window.__fakePad;
    if (!p || !p.connected) return [];
    return [{ index: p.index, id: p.id, connected: true, mapping: p.mapping, axes: [...p.axes], buttons: p.buttons.map(value => ({ pressed: value > 0.5, touched: value > 0.5, value })), vibrationActuator: { playEffect(type, params) { p.rumbles.push({ type, params: { ...params } }); return Promise.resolve("complete"); } } }];
  };
  try { Object.defineProperty(navigator, "getGamepads", { configurable: true, value: getGamepads }); } catch { navigator.getGamepads = getGamepads; }
}
function track(page, bucket) { page.on("pageerror", error => bucket.push(error.message)); return bucket; }
async function waitApp(page) {
  await page.goto(site, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.TurboApp && window.TurboPlus && window.TurboBigScreen && document.querySelector("#result-count")?.textContent, null, { timeout: 30000, polling: 100 });
}
async function waitSettings(page) {
  await page.waitForSelector("#tg-bs-settings-dialog[open]", { timeout: 5000 });
  await page.waitForTimeout(280);
}
async function waitGame(page, id) {
  await page.waitForFunction(() => document.querySelector("#player-loading")?.hidden === true && document.querySelector("#game-dialog[open] #game-frame")?.isConnected, null, { timeout: 25000, polling: 100 });
  assert.equal(await page.evaluate(() => window.TurboApp.getActiveItem()?.id), id);
  await page.waitForTimeout(350);
  const handle = await page.waitForSelector("#game-dialog[open] #game-frame");
  return handle.contentFrame();
}
async function tapPad(page, index, hold = 130, rest = 130) {
  await page.evaluate(button => { window.__fakePad.buttons[button] = 1; }, index);
  await page.waitForTimeout(hold);
  await page.evaluate(button => { window.__fakePad.buttons[button] = 0; }, index);
  await page.waitForTimeout(rest);
}

(async () => {
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(site).hostname), "Local site only");
  const browser = await chromium.launch({ executablePath: process.env.TURBO_CHROMIUM || "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    // ---------------------------------------------------------------- No controller, Hub entry
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await desktop.newPage();
    const errors = track(page, []);
    await waitApp(page);
    await page.locator("#tg-hub-button").click();
    await page.waitForSelector("#tg-hub-dialog[open]");
    const hubCard = page.locator("#tg-hub-dialog .tg-hub-card").filter({ hasText: "Controller setup" });
    check("Hub lists a Controller setup card", await hubCard.count() === 1);
    await hubCard.click();
    await waitSettings(page);
    const openedFromHub = await page.evaluate(() => ({
      settingsOpen: document.querySelector("#tg-bs-settings-dialog")?.open === true,
      hubOpen: document.querySelector("#tg-hub-dialog")?.open === true,
      bigScreenOpen: window.TurboBigScreen.isOpen(),
      active: document.activeElement?.id,
      status: document.querySelector("#tg-bs-settings-body .tg-bs-quick-status")?.textContent || "",
      rows: document.querySelectorAll("#tg-bs-settings-body .tg-bs-map-row").length,
      rumbleLabel: document.querySelector("#tg-bs-rumble-toggle")?.textContent || ""
    }));
    check("Hub Controller setup opens the settings modal with no controller and keeps focus", openedFromHub.settingsOpen && !openedFromHub.hubOpen && openedFromHub.bigScreenOpen && openedFromHub.active === "tg-bs-rumble-toggle" && /No controller connected/i.test(openedFromHub.status) && openedFromHub.rows === 7 && /Vibration: On/.test(openedFromHub.rumbleLabel), openedFromHub);

    // Empty controller test from settings.
    await page.locator("#tg-bs-settings-test").click();
    await page.waitForSelector("#tg-bs-test-dialog[open]");
    await page.waitForTimeout(200);
    const emptyTest = await page.evaluate(() => ({
      source: document.querySelector("#tg-bs-test-source")?.textContent || "",
      kind: document.querySelector("#tg-bs-test-kind")?.textContent || "",
      kindData: document.querySelector("#tg-bs-test-kind")?.dataset.kind || "",
      focus: document.activeElement?.id,
      cells: document.querySelectorAll(".tg-bs-test-btn").length
    }));
    await page.locator("#tg-bs-test-rumble").click();
    await page.waitForTimeout(120);
    const emptyRumble = await page.locator("#tg-bs-test-feedback").textContent();
    check("Controller test is honest with no controller and vibration test asks for a controller", /No controller connected/i.test(emptyTest.source) && emptyTest.kindData === "none" && emptyTest.cells === 16 && emptyTest.focus === "tg-bs-test-close" && /Connect a controller first/i.test(emptyRumble), { emptyTest, emptyRumble });
    await page.locator("#tg-bs-test-close").click();
    await page.waitForFunction(() => !document.querySelector("#tg-bs-test-dialog")?.open);

    // Capture cancel with Escape does not change the mapping or get stuck.
    await page.locator("[data-bs-action='settings']").click();
    await waitSettings(page);
    const beforeCancel = await page.locator("#tg-bs-map-back").textContent();
    await page.locator("#tg-bs-map-back").click();
    await page.waitForFunction(() => /Press a button/.test(document.querySelector("#tg-bs-map-back")?.textContent || ""));
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => /Press a button/.test(document.querySelector("#tg-bs-map-back")?.textContent || "") === false);
    const afterCancel = await page.locator("#tg-bs-map-back").textContent();
    check("Button capture cancels safely with Escape", beforeCancel === afterCancel && !/Press a button/.test(afterCancel), { beforeCancel, afterCancel });

    // Done closes the modal and lands in the library; Exit Big Screen returns to the site.
    await page.locator("#tg-bs-settings-done").click();
    await page.waitForFunction(() => !document.querySelector("#tg-bs-settings-dialog")?.open);
    await page.waitForTimeout(250);
    const afterDone = await page.evaluate(() => ({
      open: window.TurboBigScreen.isOpen(), settingsOpen: Boolean(document.querySelector("#tg-bs-settings-dialog")?.open), activeCard: document.activeElement?.classList.contains("tg-bs-card"), exitVisible: document.querySelector(".tg-bs-tool-exit")?.getBoundingClientRect().width > 0
    }));
    check("Closing Controller setup lands on the Big Screen library with card focus and a visible Exit button", afterDone.open && !afterDone.settingsOpen && afterDone.activeCard && afterDone.exitVisible, afterDone);
    await page.locator(".tg-bs-tool-exit").click();
    await page.waitForFunction(() => !window.TurboBigScreen.isOpen());
    const left = await page.evaluate(() => ({ inert: document.querySelector(".site-shell")?.inert, overlayHidden: document.querySelector("#tg-bigscreen")?.hidden, urlParam: new URL(location.href).searchParams.has("bigscreen") }));
    check("Exit Big Screen restores the normal site", left.inert === false && left.overlayHidden === true && left.urlParam === false, left);
    check("No page errors during desktop setup checks", errors.length === 0, errors);
    await desktop.close();

    // ---------------------------------------------------------------- Controller setup from Game guide + supported game
    const gameCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    await gameCtx.addInitScript(fakeGamepadInit, false);
    const gamePage = await gameCtx.newPage();
    const gameErrors = track(gamePage, []);
    await gamePage.goto(`${site}?play=orbit-breaker`, { waitUntil: "domcontentloaded" });
    const orbit = await waitGame(gamePage, "orbit-breaker");
    await orbit.waitForFunction(() => document.getElementById("start")?.onclick, null, { timeout: 5000, polling: 100 });
    await gamePage.locator("#tg-player-info").click();
    await gamePage.waitForSelector("#tg-gameinfo-dialog[open]");
    await gamePage.locator("#tg-gameinfo-controller").click();
    await waitSettings(gamePage);
    const fromInfo = await gamePage.evaluate(() => ({
      settingsOpen: document.querySelector("#tg-bs-settings-dialog")?.open === true,
      bigScreenOpen: window.TurboBigScreen.isOpen(),
      infoOpen: Boolean(document.querySelector("#tg-gameinfo-dialog")?.open),
      gameOpen: window.TurboApp.isGameOpen(),
      active: document.activeElement?.id,
      status: document.querySelector("#tg-bs-settings-body .tg-bs-quick-status")?.textContent || ""
    }));
    check("Controller setup opens from Game guide while a supported original stays loaded", fromInfo.settingsOpen && fromInfo.bigScreenOpen && !fromInfo.infoOpen && fromInfo.gameOpen && fromInfo.active === "tg-bs-rumble-toggle" && /No controller connected/i.test(fromInfo.status), fromInfo);
    await gamePage.locator("#tg-bs-settings-done").click();
    await gamePage.waitForFunction(() => !document.querySelector("#tg-bs-settings-dialog")?.open);
    await gamePage.waitForTimeout(200);
    const orbitFocus = await gamePage.evaluate(() => ({ gameOpen: window.TurboApp.isGameOpen(), active: document.activeElement?.id, bigScreenOpen: window.TurboBigScreen.isOpen() }));
    check("Closing setup returns focus to the open supported game", orbitFocus.gameOpen && orbitFocus.bigScreenOpen && orbitFocus.active === "game-frame", orbitFocus);
    await gamePage.evaluate(() => { window.__fakePad.connected = true; });
    await gamePage.waitForTimeout(400);
    await gamePage.evaluate(() => { window.__fakePad.buttons[9] = 1; });
    await gamePage.waitForSelector("#tg-bs-quick-dialog[open]", { timeout: 4000 });
    await gamePage.evaluate(() => { window.__fakePad.buttons[9] = 0; });
    await gamePage.waitForTimeout(160);
    await gamePage.locator('#tg-bs-quick-list [data-quick="leave"]').click();
    await gamePage.waitForFunction(() => !window.TurboApp.isGameOpen() && !window.TurboBigScreen.isOpen(), null, { timeout: 10000 });
    const leftFromGame = await gamePage.evaluate(() => ({ inert: document.querySelector(".site-shell")?.inert, overlayHidden: document.querySelector("#tg-bigscreen")?.hidden, urlParam: new URL(location.href).searchParams.has("bigscreen") }));
    check("Leaving Big Screen from the in-game quick menu closes the supported game and restores the site", leftFromGame.inert === false && leftFromGame.overlayHidden === true && leftFromGame.urlParam === false, leftFromGame);
    check("No page errors during Game guide Controller setup", gameErrors.length === 0, gameErrors);
    await gameCtx.close();

    // ---------------------------------------------------------------- Third-party game inside Big Screen
    const thirdCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await thirdCtx.addInitScript(fakeGamepadInit, true);
    const thirdPage = await thirdCtx.newPage();
    const thirdErrors = track(thirdPage, []);
    await thirdPage.goto(`${site}?play=library-source/html5-games/cl2048.html&bigscreen=1`, { waitUntil: "domcontentloaded" });
    const third = await waitGame(thirdPage, "library-source/html5-games/cl2048.html");
    await thirdPage.waitForFunction(() => window.TurboBigScreen.isOpen(), null, { timeout: 5000, polling: 100 });
    await thirdPage.waitForTimeout(450);
    await third.evaluate(() => {
      window.__thirdMessages = [];
      window.addEventListener("message", event => { if (event.data?.type === "turbogames:touch-key") window.__thirdMessages.push(event.data); });
    });
    await tapPad(thirdPage, 15, 130, 140);
    await tapPad(thirdPage, 0, 130, 140);
    const thirdInput = await third.evaluate(() => ({ touchKeyMessages: window.__thirdMessages.length, hasContent: Boolean(document.querySelector("canvas, #game-container, .tile-container, #tile-container, .grid-container")) || document.body.innerText.trim().length > 0 }));
    check("A third-party game in Big Screen gets no Big Screen key-bridge messages", thirdInput.touchKeyMessages === 0 && thirdInput.hasContent, thirdInput);
    await thirdPage.evaluate(() => document.getElementById("game-frame").focus());
    await thirdPage.keyboard.press("m");
    await thirdPage.waitForSelector("#tg-bs-quick-dialog[open]", { timeout: 4000 });
    const thirdQuick = await thirdPage.evaluate(() => ({ title: document.querySelector("#tg-bs-quick-title")?.textContent || "", buttons: [...document.querySelectorAll("#tg-bs-quick-list .tg-bs-quick-btn")].map(button => button.dataset.quick), active: document.activeElement?.dataset?.quick || "" }));
    check("Quick menu opens over a third-party game with the player tools", /2048/.test(thirdQuick.title) && JSON.stringify(thirdQuick.buttons) === JSON.stringify(["resume", "restart", "fullscreen", "settings", "exit", "leave"]) && thirdQuick.active === "resume", thirdQuick);
    await thirdPage.locator('#tg-bs-quick-list [data-quick="exit"]').click();
    await thirdPage.waitForFunction(() => !window.TurboApp.isGameOpen(), null, { timeout: 10000 });
    await thirdPage.waitForTimeout(350);
    const thirdExit = await thirdPage.evaluate(() => ({ bsOpen: window.TurboBigScreen.isOpen(), selected: window.TurboBigScreen.getSelectedId(), overlay: document.querySelector("#tg-bigscreen")?.hidden === false, game: window.TurboApp.isGameOpen() }));
    check("Exit to catalog returns from the third-party game to the verified library", thirdExit.bsOpen && !thirdExit.game && thirdExit.overlay, thirdExit);
    await thirdPage.locator(".tg-bs-tool-exit").click();
    await thirdPage.waitForFunction(() => !window.TurboBigScreen.isOpen());
    check("No page errors during third-party Big Screen check", thirdErrors.length === 0, thirdErrors);
    await thirdCtx.close();

    // ---------------------------------------------------------------- Persistence + invalid prefs + favorite empty state
    const prefsCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await prefsCtx.addInitScript(fakeGamepadInit, true);
    const prefsPage = await prefsCtx.newPage();
    const prefsErrors = track(prefsPage, []);
    await prefsPage.addInitScript(() => {
      if (!localStorage.getItem("turbogames:bigscreen")) localStorage.setItem("turbogames:bigscreen", JSON.stringify({ rumble: "yes", mappings: { confirm: 99, back: 0, favorite: 0, menu: "x" } }));
    });
    await waitApp(prefsPage);
    await prefsPage.waitForTimeout(450);
    const repaired = await prefsPage.evaluate(() => window.TurboBigScreen.getPrefs());
    const mappingValues = Object.values(repaired.mappings);
    check("Invalid stored button preferences are repaired to unique valid buttons", repaired.rumble === true && mappingValues.every(value => Number.isInteger(value) && value >= 0 && value <= 15) && new Set(mappingValues).size === mappingValues.length, repaired);

    await prefsPage.keyboard.press("b");
    await prefsPage.waitForFunction(() => window.TurboBigScreen.isOpen());
    await prefsPage.waitForTimeout(250);
    // Empty favorites tab.
    await prefsPage.locator("#tg-bs-tab-favorites").click();
    await prefsPage.waitForTimeout(200);
    const emptyFav = await prefsPage.evaluate(() => ({
      emptyVisible: document.querySelector("#tg-bs-empty")?.hidden === false,
      emptyText: document.querySelector("#tg-bs-empty")?.innerText || "",
      page: document.querySelector("#tg-bs-page")?.textContent || "",
      playDisabled: document.querySelector("#tg-bs-play")?.disabled === true,
      saveDisabled: document.querySelector("#tg-bs-save")?.disabled === true,
      title: document.querySelector("#tg-bs-title")?.textContent || ""
    }));
    check("Favorites empty state explains how to add a game and disables Play and Save", emptyFav.emptyVisible && /No saved controller games yet/i.test(emptyFav.emptyText) && emptyFav.page === "0 titles" && emptyFav.playDisabled && emptyFav.saveDisabled, emptyFav);

    // Add favorite, remap, turn rumble off, persist across reload.
    await prefsPage.locator("#tg-bs-tab-keys").click();
    await prefsPage.waitForTimeout(200);
    await prefsPage.evaluate(() => window.TurboBigScreen.select("glow-circuit"));
    await prefsPage.waitForTimeout(160);
    await prefsPage.locator("#tg-bs-save").click();
    await prefsPage.waitForTimeout(200);
    await prefsPage.locator("[data-bs-action='settings']").click();
    await waitSettings(prefsPage);
    const connected = await prefsPage.evaluate(() => ({ status: document.querySelector("#tg-bs-settings-body .tg-bs-quick-status")?.textContent || "", kind: document.querySelector("#tg-bs-settings-body .tg-bs-quick-status")?.dataset.kind || "", pad: document.querySelector("#tg-bs-pad-label")?.textContent || "" }));
    check("Simulated controller is labelled honestly in Controller setup", /Simulated controller/i.test(connected.status) && connected.kind === "simulated" && /Simulated Xbox Controller/.test(connected.pad), connected);
    await prefsPage.locator("#tg-bs-map-confirm").click();
    await prefsPage.waitForFunction(() => /Press a button/.test(document.querySelector("#tg-bs-map-confirm")?.textContent || ""));
    await prefsPage.evaluate(() => { window.__fakePad.buttons[8] = 1; });
    await prefsPage.waitForTimeout(160);
    await prefsPage.evaluate(() => { window.__fakePad.buttons[8] = 0; });
    await prefsPage.waitForTimeout(220);
    await prefsPage.locator("#tg-bs-rumble-toggle").click();
    await prefsPage.waitForTimeout(150);
    const saved = await prefsPage.evaluate(() => ({ prefs: window.TurboBigScreen.getPrefs(), stored: JSON.parse(localStorage.getItem("turbogames:bigscreen")), label: document.querySelector("#tg-bs-map-confirm")?.textContent || "", rumble: document.querySelector("#tg-bs-rumble-toggle")?.getAttribute("aria-pressed") }));
    check("Remapped button and vibration choice save locally", saved.prefs.mappings.confirm === 8 && saved.prefs.rumble === false && saved.stored.mappings.confirm === 8 && saved.stored.rumble === false && /View/.test(saved.label) && saved.rumble === "false", saved);

    await prefsPage.locator("#tg-bs-settings-done").click();
    await prefsPage.waitForFunction(() => !document.querySelector("#tg-bs-settings-dialog")?.open);
    await prefsPage.locator(".tg-bs-tool-exit").click();
    await prefsPage.waitForFunction(() => !window.TurboBigScreen.isOpen());
    await prefsPage.reload({ waitUntil: "domcontentloaded" });
    await prefsPage.waitForFunction(() => window.TurboBigScreen && window.TurboApp, null, { timeout: 15000 });
    await prefsPage.waitForTimeout(450);
    const afterReload = await prefsPage.evaluate(() => ({ prefs: window.TurboBigScreen.getPrefs(), favorites: JSON.parse(localStorage.getItem("turbogames:favorites") || "[]"), bsOpen: window.TurboBigScreen.isOpen() }));
    check("Controller setup preferences and saved controller favorite survive reload", afterReload.prefs.mappings.confirm === 8 && afterReload.prefs.rumble === false && afterReload.favorites.includes("glow-circuit") && afterReload.bsOpen === false, afterReload);

    // Open Favorites after reload and confirm the game is listed; reset prefs through the UI.
    await prefsPage.keyboard.press("b");
    await prefsPage.waitForFunction(() => window.TurboBigScreen.isOpen());
    await prefsPage.waitForTimeout(250);
    await prefsPage.locator("#tg-bs-tab-favorites").click();
    await prefsPage.waitForTimeout(200);
    const favList = await prefsPage.evaluate(() => ({ ids: window.TurboBigScreen.getListIds(), title: document.querySelector("#tg-bs-title")?.textContent || "" }));
    check("Saved controller favorite appears in the Favorites tab after reload", favList.ids.includes("glow-circuit") && favList.title === "Glow Circuit", favList);
    await prefsPage.locator("[data-bs-action='settings']").click();
    await waitSettings(prefsPage);
    await prefsPage.locator("#tg-bs-map-reset").click();
    await prefsPage.waitForTimeout(150);
    await prefsPage.locator("#tg-bs-rumble-toggle").click();
    await prefsPage.waitForTimeout(150);
    const reset = await prefsPage.evaluate(() => window.TurboBigScreen.getPrefs());
    check("Reset defaults restores button mappings and vibration", reset.rumble === true && JSON.stringify(reset.mappings) === JSON.stringify({ confirm: 0, back: 1, favorite: 2, nextFilter: 3, prevTab: 4, nextTab: 5, menu: 9 }), reset);
    await prefsPage.keyboard.press("Escape");
    await prefsPage.waitForTimeout(150);
    await prefsPage.locator(".tg-bs-tool-exit").click();
    await prefsPage.waitForFunction(() => !window.TurboBigScreen.isOpen());
    check("No page errors during preference persistence checks", prefsErrors.length === 0, prefsErrors);
    await prefsCtx.close();

    // ---------------------------------------------------------------- Mobile menu entry and layouts
    for (const [width, height, label] of [[390, 844, "phone"], [320, 568, "smallPhone"], [844, 390, "landscape"]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
      const p = await ctx.newPage();
      const errs = track(p, []);
      if (label === "phone") {
        await waitApp(p);
        await p.waitForTimeout(400);
        await p.locator("#tg-mobile-menu").click();
        await p.waitForSelector("#tg-nav-sheet[open]");
        await p.locator("#tg-nav-sheet [data-tg-controller]").click();
        await waitSettings(p);
        const menuOpen = await p.evaluate(() => ({
          settingsOpen: document.querySelector("#tg-bs-settings-dialog")?.open === true,
          navOpen: Boolean(document.querySelector("#tg-nav-sheet")?.open),
          bigScreenOpen: window.TurboBigScreen.isOpen(),
          active: document.activeElement?.id,
          inDialog: Boolean(document.activeElement?.closest("#tg-bs-settings-dialog")),
          status: document.querySelector("#tg-bs-settings-body .tg-bs-quick-status")?.textContent || ""
        }));
        check("Mobile menu Controller setup opens the setup modal with focus inside it", menuOpen.settingsOpen && !menuOpen.navOpen && menuOpen.bigScreenOpen && menuOpen.inDialog && menuOpen.status.length > 0, menuOpen);
        await p.locator("#tg-bs-settings-close").click();
        await p.waitForFunction(() => !document.querySelector("#tg-bs-settings-dialog")?.open);
        await p.waitForTimeout(200);
      } else {
        await p.goto(`${site}?bigscreen=1`, { waitUntil: "domcontentloaded" });
        await p.waitForFunction(() => window.TurboBigScreen?.isOpen(), null, { timeout: 12000, polling: 100 });
        await p.waitForTimeout(400);
      }
      const layout = await p.evaluate(() => {
        const rect = selector => { const node = document.querySelector(selector); const box = node?.getBoundingClientRect(); return box ? { top: Math.round(box.top), width: Math.round(box.width), height: Math.round(box.height) } : null; };
        const main = document.querySelector("#tg-bs-main");
        const smallControls = [...document.querySelectorAll("#tg-bigscreen button, #tg-bigscreen [role=tab]")].filter(node => { const box = node.getBoundingClientRect(); return box.width > 0 && (box.height < 40 || box.width < 36); }).map(node => ({ text: (node.textContent || "").trim().slice(0, 24), width: Math.round(node.getBoundingClientRect().width), height: Math.round(node.getBoundingClientRect().height) }));
        const tools = [...document.querySelectorAll(".tg-bs-header-tools .tg-bs-tool")].map(node => ({ text: node.textContent.trim(), ...rect(`[data-bs-action="${node.dataset.bsAction}"]`) }));
        return {
          viewport: { width: innerWidth, height: innerHeight },
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          header: rect(".tg-bs-header"), footer: rect(".tg-bs-footer"),
          main: rect("#tg-bs-main"), mainScrollHeight: main?.scrollHeight || 0, mainClientHeight: main?.clientHeight || 0,
          columns: getComputedStyle(document.querySelector("#tg-bs-grid")).gridTemplateColumns.split(" ").length,
          smallControls, tools, keyboardHintHidden: getComputedStyle(document.querySelector(".tg-bs-keyboard-hint")).display === "none",
          footerNotesHidden: getComputedStyle(document.querySelector(".tg-bs-footer-note")).display === "none",
          exitVisible: rect(".tg-bs-tool-exit")?.height >= 40
        };
      });
      report.measurements[label] = layout;
      const minMain = label === "landscape" ? 220 : width === 320 ? 340 : 560;
      check(`${label} Big Screen layout keeps the library usable without overflow`, layout.overflow === 0 && layout.main.height >= minMain && layout.mainClientHeight >= minMain - 2 && layout.columns === 2 && layout.smallControls.length === 0 && layout.exitVisible && layout.tools.length === 4, layout);
      if (width < 900) check(`${label} Big Screen uses the compact footer and tappable tools`, layout.keyboardHintHidden && layout.footerNotesHidden && layout.tools.every(tool => tool.height >= 40), layout.tools);
      if (width === 320 || width === 844) {
        await p.screenshot({ path: `/tmp/tg-bs-${label}.png` });
        report.screenshots.push(`/tmp/tg-bs-${label}.png`);
      }
      // Settings modal fits the viewport and has no small controls.
      await p.locator("[data-bs-action='settings']").click();
      await p.waitForSelector("#tg-bs-settings-dialog[open]");
      await p.waitForTimeout(220);
      const modal = await p.evaluate(() => {
        const dialog = document.querySelector("#tg-bs-settings-dialog"); const body = document.querySelector("#tg-bs-settings-body");
        const box = dialog.getBoundingClientRect(); const small = [...dialog.querySelectorAll("button")].filter(button => { const r = button.getBoundingClientRect(); return r.width > 0 && r.height < 40; }).length;
        body.scrollTop = body.scrollHeight; const last = [...body.querySelectorAll("button")].at(-1)?.getBoundingClientRect(); const bodyBox = body.getBoundingClientRect();
        return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height), overflowX: dialog.scrollWidth - dialog.clientWidth, smallControls: small, lastVisible: Boolean(last && last.bottom <= bodyBox.bottom + 2) };
      });
      check(`${label} Controller setup fits the viewport and scrolls to Done`, modal.x >= 0 && modal.y >= 0 && modal.x + modal.width <= width + 1 && modal.y + modal.height <= height + 1 && modal.overflowX <= 1 && modal.smallControls === 0 && modal.lastVisible, modal);
      await p.locator("#tg-bs-settings-close").click();
      await p.waitForFunction(() => !document.querySelector("#tg-bs-settings-dialog")?.open);
      await p.waitForTimeout(120);
      await p.locator(".tg-bs-tool-exit").click();
      await p.waitForFunction(() => !window.TurboBigScreen.isOpen());
      check(`${label} has no page errors`, errs.length === 0, errs);
      await ctx.close();
    }
    report.passed = true;
  } catch (error) {
    report.error = error.stack || String(error);
    console.error("FAILED:", error.stack || error);
  } finally {
    await browser.close();
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`REPORT ${reportPath}`);
    console.log(`CHECKS ${report.checks.filter(item => item.pass).length}/${report.checks.length}`);
  }
  if (!report.passed) process.exit(1);
})();
