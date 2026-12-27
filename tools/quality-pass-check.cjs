/* Shared quality-pass browser checks: Passport, profiles, achievements visuals,
   collections validation, themes, search keyboard flow, menu labels and mobile controls.
   Usage: source out/browser-env.sh; node tools/quality-pass-check.cjs */

const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const reportPath = process.env.TURBO_REPORT_PATH || path.join(__dirname, "..", "out", "quality-pass-check.json");
const report = { passed: false, site, generatedAt: new Date().toISOString(), checks: [], issues: [] };
let passed = 0;
function check(name, condition, detail = "") {
  const ok = Boolean(condition);
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  report.checks.push({ name, pass: ok, detail: text });
  if (ok) { passed += 1; console.log(`PASS ${name}${text ? ` — ${text}` : ""}`); }
  else { report.issues.push(`${name}${text ? ` — ${text}` : ""}`); console.log(`FAIL ${name}${text ? ` — ${text}` : ""}`); }
}
async function waitHome(page) {
  await page.goto(site, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.TurboPlus && window.TurboApp && document.querySelectorAll(".game-card").length > 8, null, { timeout: 30000 });
  await page.waitForTimeout(650);
}
async function openHubCard(page, title) {
  await page.locator("#tg-hub-button").click();
  await page.waitForSelector("#tg-hub-dialog[open]");
  await page.locator("#tg-hub-dialog .tg-hub-card").filter({ hasText: title }).first().click();
}
const glyphIsSvg = node => Boolean(node.querySelector("svg path"));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TURBO_CHROMIUM || "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await waitHome(page);

    // ------------------------------------------------------------------ Hub and menu consistency
    await page.locator("#tg-hub-button").click();
    await page.waitForSelector("#tg-hub-dialog[open]");
    const hub = await page.evaluate(() => {
      const dialog = document.querySelector("#tg-hub-dialog");
      const avatar = dialog.querySelector(".tg-hub-profile .tg-profile-avatar");
      const tools = [...document.querySelectorAll(".footer .tg-footer-tools button")].map(node => node.textContent.trim());
      const nav = [...document.querySelectorAll("#tg-nav-sheet [data-tg-open]")].map(node => node.textContent.trim());
      return {
        text: dialog.innerText,
        avatarSvg: Boolean(avatar?.querySelector("svg path")),
        avatarText: avatar?.textContent.trim() || "",
        tools,
        nav
      };
    });
    const requiredHub = ["Ratings, notes & reports", "Big Screen Mode", "Performance Center", "Controller setup", "Game Health", "Party Cup", "Challenge a Friend", "Workshop", "Collections", "Arcade Passport", "Stats & achievements", "Themes & homepage", "Proxies", "Offline Games", "Save Manager", "Backup & restore"];
    check("Hub lists every tool with one clear name", requiredHub.every(label => hub.text.includes(label)), requiredHub.filter(label => !hub.text.includes(label)));
    check("Hub profile avatar is a line icon, not a missing emoji glyph", hub.avatarSvg && hub.avatarText === "");
    const expectedFooter = ["Collections", "Stats & achievements", "Themes & homepage", "Performance Center", "Proxies", "Backup & restore", "Save Manager", "Offline Games"];
    check("Footer tool names match the Hub and dialog names", expectedFooter.every(label => hub.tools.includes(label)), hub.tools);
    check("Menu uses the same feature names as the Hub", ["Stats & achievements", "Themes & homepage", "Offline Games", "Save Manager", "Proxies", "Collections"].every(label => hub.nav.includes(label)), hub.nav);

    // ------------------------------------------------------------------ Profile + achievements visuals
    await page.locator("#tg-hub-dialog .tg-hub-profile").click();
    await page.waitForSelector("#tg-stats-dialog[open]");
    await page.waitForTimeout(250);
    const avatars = await page.evaluate(() => {
      const choices = [...document.querySelectorAll("#tg-stats-dialog .tg-avatar-choice")];
      return {
        count: choices.length,
        allSvg: choices.every(node => node.querySelector("svg path")),
        labels: choices.map(node => node.getAttribute("aria-label")),
        emojiText: choices.some(node => /[\u{1F000}-\u{1FAFF}]/u.test(node.textContent))
      };
    });
    check("Profile avatar picker shows 12 line icons with clear names", avatars.count === 12 && avatars.allSvg && !avatars.emojiText && avatars.labels.every(label => /^Avatar: /.test(label)), avatars.labels.slice(0, 4));
    await page.evaluate(() => { document.querySelector("#tg-stats-dialog .tg-sheet-body").scrollTop = 420; });
    await page.waitForTimeout(150);
    const scrollBefore = await page.evaluate(() => Math.round(document.querySelector("#tg-stats-dialog .tg-sheet-body").scrollTop));
    await page.locator("#tg-stats-dialog .tg-avatar-choice").nth(4).click();
    await page.waitForTimeout(350);
    const avatarState = await page.evaluate(() => {
      const body = document.querySelector("#tg-stats-dialog .tg-sheet-body");
      const saved = JSON.parse(localStorage.getItem("turbogames:plus:profile") || "{}");
      return { scroll: Math.round(body.scrollTop), active: document.activeElement?.getAttribute("aria-label"), pressed: document.activeElement?.getAttribute("aria-pressed"), saved: saved.avatar };
    });
    check("Choosing an avatar keeps scroll and focus and saves the existing emoji value", Math.abs(avatarState.scroll - scrollBefore) <= 2 && avatarState.active === "Avatar: Fox" && avatarState.pressed === "true" && avatarState.saved === "🦊", { scrollBefore, ...avatarState });

    const nameInput = page.locator("#tg-stats-dialog input[aria-label='Profile name']");
    await nameInput.fill("   ");
    await page.locator("#tg-profile-save").click();
    await page.waitForTimeout(350);
    const blankName = await page.evaluate(() => ({
      value: document.querySelector("#tg-stats-dialog input[aria-label='Profile name']")?.value,
      status: document.querySelector("#tg-stats-dialog .tg-profile-status")?.textContent || "",
      scroll: Math.round(document.querySelector("#tg-stats-dialog .tg-sheet-body").scrollTop)
    }));
    check("An empty profile name falls back to Player One with a visible saved status", blankName.value === "Player One" && /Saved as Player One\./.test(blankName.status), blankName);
    await page.locator("#tg-stats-dialog input[aria-label='Profile name']").fill("Nova Tester");
    await page.locator("#tg-profile-save").click();
    await page.waitForTimeout(350);

    // Achievements + challenges use line glyphs instead of raw emoji.
    const statsGlyphs = await page.evaluate(() => {
      const dialog = document.querySelector("#tg-stats-dialog");
      const challenges = [...dialog.querySelectorAll(".tg-challenge-icon")];
      const achievements = [...dialog.querySelectorAll(".tg-achievement-icon")];
      const categories = [...dialog.querySelectorAll(".tg-achievement-category-name")];
      const rawEmoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
      return {
        challenges: challenges.length,
        challengeSvg: challenges.every(node => node.querySelector("svg path")),
        challengeEmoji: challenges.some(node => rawEmoji.test(node.textContent)),
        achievements: achievements.length,
        achievementSvg: achievements.every(node => node.querySelector("svg path")),
        categorySvg: categories.length > 0 && categories.every(node => node.querySelector("svg path"))
      };
    });
    check("Stats challenge and achievement badges render as line glyphs", statsGlyphs.challenges >= 2 && statsGlyphs.challengeSvg && !statsGlyphs.challengeEmoji && statsGlyphs.achievements >= 60 && statsGlyphs.achievementSvg && statsGlyphs.categorySvg, statsGlyphs);

    // ------------------------------------------------------------------ Passport
    await page.locator("#tg-open-passport").click();
    await page.waitForSelector("#tg-passport-dialog[open]");
    await page.waitForTimeout(300);
    const passportVisual = await page.evaluate(() => {
      const dialog = document.querySelector("#tg-passport-dialog");
      const cats = [...dialog.querySelectorAll(".tg-passport-cat-label")];
      const missions = [...dialog.querySelectorAll(".tg-passport-missions .tg-challenge-icon")];
      const choices = [...dialog.querySelectorAll(".tg-passport-choice")];
      const locked = choices.filter(node => node.disabled);
      const rawEmoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
      return {
        cats: cats.length,
        catSvg: cats.length === 12 && cats.every(node => node.querySelector("svg path")),
        missions: missions.length,
        missionSvg: missions.every(node => node.querySelector("svg path")),
        heroSvg: Boolean(dialog.querySelector(".tg-profile-avatar svg path")),
        choices: choices.length,
        locked: locked.length,
        lockedHasLock: locked.length > 0 && locked.every(node => node.querySelector(".tg-passport-choice-state svg path") && /Select /.test(node.getAttribute("aria-label") || "")),
        titlePreview: Boolean(dialog.querySelector(".tg-passport-preview-title svg path")),
        emojiText: cats.some(node => rawEmoji.test(node.textContent)) || missions.some(node => rawEmoji.test(node.textContent)),
        lockedDisabled: locked.every(node => node.disabled)
      };
    });
    check("Passport categories, missions and rewards use line glyphs, not emoji boxes", passportVisual.catSvg && passportVisual.missions >= 4 && passportVisual.missionSvg && passportVisual.heroSvg && passportVisual.titlePreview && passportVisual.locked > 0 && passportVisual.lockedHasLock && !passportVisual.emojiText, passportVisual);

    await page.evaluate(() => {
      const dialog = document.querySelector("#tg-passport-dialog");
      const sc = dialog.querySelector(".tg-sheet-body");
      const filter = dialog.querySelectorAll(".tg-passport-filter")[2];
      sc.scrollTop = filter.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 30;
    });
    await page.waitForTimeout(150);
    const filterBefore = await page.evaluate(() => Math.round(document.querySelector("#tg-passport-dialog .tg-sheet-body").scrollTop));
    await page.locator("#tg-passport-dialog .tg-passport-filter").nth(2).click();
    await page.waitForTimeout(350);
    const filterAfter = await page.evaluate(() => {
      const dialog = document.querySelector("#tg-passport-dialog");
      const sc = dialog.querySelector(".tg-sheet-body");
      return {
        scroll: Math.round(sc.scrollTop),
        active: document.activeElement?.textContent?.trim() || "",
        pressed: document.activeElement?.getAttribute("aria-pressed"),
        categories: [...dialog.querySelectorAll(".tg-achievement-category")].map(node => node.dataset.category),
        filterText: [...dialog.querySelectorAll(".tg-passport-filter")].find(node => node.getAttribute("aria-pressed") === "true")?.textContent.trim()
      };
    });
    check("Passport category filter keeps the reader near the filter and keeps focus", Math.abs(filterAfter.scroll - filterBefore) <= 250 && (filterAfter.active === "Explorer" || filterAfter.active === "Pinned") && filterAfter.pressed === "true" && filterAfter.categories.join(",") === "explore", { filterBefore, ...filterAfter });
    await page.locator("#tg-passport-dialog .tg-passport-filter").first().click();
    await page.waitForTimeout(300);
    const allCats = await page.evaluate(() => document.querySelectorAll("#tg-passport-dialog .tg-achievement-category").length);
    check("Passport 'All' filter restores every achievement category", allCats === 12, allCats);
    await page.locator("#tg-passport-dialog [data-tg-close]").click();

    // Reload: profile name and avatar persist; profile is still line-icon drawn.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboPlus && window.TurboApp && document.querySelectorAll(".game-card").length > 8, null, { timeout: 30000 });
    await page.waitForTimeout(550);
    await page.locator("#tg-hub-button").click();
    await page.waitForSelector("#tg-hub-dialog[open]");
    const hubAfter = await page.evaluate(() => ({
      name: document.querySelector("#tg-hub-dialog .tg-hub-profile-copy strong")?.childNodes[0]?.textContent?.trim(),
      avatarSvg: Boolean(document.querySelector("#tg-hub-dialog .tg-profile-avatar svg path"))
    }));
    check("Profile name and line avatar persist after reload", hubAfter.name === "Nova Tester" && hubAfter.avatarSvg, hubAfter);
    await page.locator("#tg-hub-dialog .tg-hub-profile").click();
    await page.waitForSelector("#tg-stats-dialog[open]");
    await page.waitForTimeout(250);
    const savedProfile = await page.evaluate(() => ({
      name: document.querySelector("#tg-stats-dialog input[aria-label='Profile name']")?.value,
      avatarPressed: [...document.querySelectorAll("#tg-stats-dialog .tg-avatar-choice")].find(node => node.getAttribute("aria-pressed") === "true")?.getAttribute("aria-label")
    }));
    check("Profile editor shows the saved name and avatar after reload", savedProfile.name === "Nova Tester" && savedProfile.avatarPressed === "Avatar: Fox", savedProfile);
    await page.locator("#tg-stats-dialog [data-tg-close]").click();

    // ------------------------------------------------------------------ Themes
    await page.locator("footer [data-tg-open='themes']").first().click();
    await page.waitForSelector("#tg-theme-dialog[open]");
    await page.waitForTimeout(250);
    const themeCount = await page.locator("#tg-theme-dialog .tg-theme-card").count();
    await page.locator("#tg-theme-dialog .tg-color-input").fill("#ff00aa");
    await page.waitForTimeout(300);
    const accentSet = await page.evaluate(() => ({
      saved: JSON.parse(localStorage.getItem("turbogames:theme") || "{}").accent,
      lime: getComputedStyle(document.documentElement).getPropertyValue("--lime").trim().toLowerCase()
    }));
    check("Custom accent applies immediately and saves", themeCount === 8 && accentSet.saved === "#ff00aa" && /#ff00aa|rgb\(255,\s*0,\s*170\)/.test(accentSet.lime), { themeCount, ...accentSet });
    await page.evaluate(() => {
      const dialog = document.querySelector("#tg-theme-dialog");
      const sc = dialog.querySelector(".tg-sheet-body");
      const row = dialog.querySelector(".tg-segment[aria-label='Motion']");
      sc.scrollTop = row.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 140;
    });
    await page.waitForTimeout(150);
    const themeBefore = await page.evaluate(() => Math.round(document.querySelector("#tg-theme-dialog .tg-sheet-body").scrollTop));
    await page.locator("#tg-theme-dialog .tg-segment[aria-label='Motion'] .tg-segment-button").nth(1).click();
    await page.waitForTimeout(350);
    const themeAfter = await page.evaluate(() => {
      const dialog = document.querySelector("#tg-theme-dialog");
      const sc = dialog.querySelector(".tg-sheet-body");
      const saved = JSON.parse(localStorage.getItem("turbogames:theme") || "{}");
      return {
        scroll: Math.round(sc.scrollTop),
        motion: saved.motion,
        htmlMotion: document.documentElement.dataset.motion,
        active: document.activeElement?.textContent.trim(),
        group: document.activeElement?.closest("[role='group']")?.getAttribute("aria-label"),
        pressed: document.activeElement?.getAttribute("aria-pressed")
      };
    });
    check("Theme changes keep scroll and keyboard focus", Math.abs(themeAfter.scroll - themeBefore) <= 2 && themeAfter.motion === "off" && themeAfter.htmlMotion === "off" && themeAfter.active === "Calm" && themeAfter.group === "Motion" && themeAfter.pressed === "true", { themeBefore, ...themeAfter });
    await page.locator("#tg-theme-dialog .tg-segment[aria-label='Motion'] .tg-segment-button").first().click();
    await page.waitForTimeout(250);
    await page.locator("#tg-theme-dialog .tg-accent-controls button", { hasText: /^Clear$/ }).click();
    await page.waitForTimeout(300);
    const accentCleared = await page.evaluate(() => {
      const dialog = document.querySelector("#tg-theme-dialog");
      const saved = JSON.parse(localStorage.getItem("turbogames:theme") || "{}");
      const clear = [...dialog.querySelectorAll(".tg-accent-controls button")].find(node => node.textContent.trim() === "Clear");
      return { accent: saved.accent || "", motion: saved.motion, clearDisabled: clear?.disabled };
    });
    check("Clear custom accent and Smooth motion restore the theme defaults", accentCleared.accent === "" && accentCleared.motion === "on" && accentCleared.clearDisabled === true, accentCleared);
    await page.locator("#tg-theme-dialog [data-tg-close]").click();

    // ------------------------------------------------------------------ Collections validation + persistence
    await page.locator("footer [data-tg-open='collections']").first().click();
    await page.waitForSelector("#tg-collections-dialog[open]");
    await page.waitForTimeout(250);
    const createInput = page.locator("#tg-collections-dialog input[placeholder='New collection name']");
    await createInput.fill("   ");
    await page.locator("#tg-collections-dialog .tg-new-collection button[type=submit]").click();
    await page.waitForTimeout(300);
    const blankCreate = await page.evaluate(() => ({
      note: document.querySelector("#tg-col-create-note")?.hidden ? "" : document.querySelector("#tg-col-create-note")?.textContent || "",
      invalid: document.querySelector("#tg-collections-dialog input[placeholder='New collection name']")?.getAttribute("aria-invalid"),
      active: document.activeElement?.getAttribute("placeholder"),
      items: document.querySelectorAll("#tg-collections-dialog .tg-col-item").length
    }));
    check("Creating a collection with an empty name shows an inline error and keeps focus", /Enter a name/.test(blankCreate.note) && blankCreate.invalid === "true" && blankCreate.active === "New collection name" && blankCreate.items === 0, blankCreate);
    await page.locator("#tg-collections-dialog input[placeholder='New collection name']").fill("Test Shelf");
    const noteCleared = await page.evaluate(() => document.querySelector("#tg-col-create-note")?.hidden === true && !document.querySelector("#tg-collections-dialog input[placeholder='New collection name']")?.hasAttribute("aria-invalid"));
    await page.locator("#tg-collections-dialog .tg-new-collection button[type=submit]").click();
    await page.waitForTimeout(350);
    const created = await page.evaluate(() => ({
      name: document.querySelector("#tg-col-detail-name")?.value,
      active: document.activeElement?.id,
      listed: [...document.querySelectorAll("#tg-collections-dialog .tg-col-item-name")].map(node => node.textContent)
    }));
    check("Typing clears the collection error; a valid collection is created and named", noteCleared && created.name === "Test Shelf" && created.active === "tg-col-detail-name" && created.listed.includes("Test Shelf"), created);
    const renameInput = page.locator("#tg-col-detail-name");
    await renameInput.fill("");
    await page.locator("#tg-collections-dialog .tg-rename-form button[type=submit]").click();
    await page.waitForTimeout(300);
    const blankRename = await page.evaluate(() => ({
      note: document.querySelector("#tg-col-rename-note")?.hidden ? "" : document.querySelector("#tg-col-rename-note")?.textContent || "",
      value: document.querySelector("#tg-col-detail-name")?.value,
      invalid: document.querySelector("#tg-col-detail-name")?.getAttribute("aria-invalid"),
      active: document.activeElement?.id,
      selected: document.activeElement?.selectionStart === 0 && document.activeElement?.selectionEnd === "Test Shelf".length
    }));
    check("Renaming a collection to an empty name shows an error and restores the old name", /Enter a name to rename/.test(blankRename.note) && blankRename.value === "Test Shelf" && blankRename.invalid === "true" && blankRename.active === "tg-col-detail-name" && blankRename.selected, blankRename);
    await page.locator("#tg-col-detail-name").fill("Renamed Shelf");
    await page.locator("#tg-collections-dialog .tg-rename-form button[type=submit]").click();
    await page.waitForTimeout(300);
    const colSearch = page.locator("#tg-col-search");
    await colSearch.fill("zzzz");
    await page.waitForTimeout(300);
    const noMatch = await page.locator("#tg-col-sidebar, #tg-collections-dialog .tg-col-sidebar").first().innerText();
    await colSearch.fill("");
    await page.waitForTimeout(300);
    await page.locator("#tg-collections-dialog [data-tg-close]").click();
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboPlus && window.TurboApp && document.querySelectorAll(".game-card").length > 8, null, { timeout: 30000 });
    await page.waitForTimeout(550);
    await openHubCard(page, "Collections");
    await page.waitForSelector("#tg-collections-dialog[open]");
    await page.waitForTimeout(300);
    const persisted = await page.evaluate(() => ({
      name: document.querySelector("#tg-col-detail-name")?.value,
      listed: [...document.querySelectorAll("#tg-collections-dialog .tg-col-item-name")].map(node => node.textContent)
    }));
    check("Collections show a no-match hint, rename works, and the list persists after reload", /No collections match/.test(noMatch) && persisted.name === "Renamed Shelf" && persisted.listed.includes("Renamed Shelf"), { noMatch: noMatch.replace(/\s+/g, " ").slice(0, 80), ...persisted });
    await page.locator("#tg-collections-dialog .tg-danger").click();
    await page.waitForTimeout(200);
    const armed = await page.locator("#tg-collections-dialog .tg-danger").innerText();
    await page.locator("#tg-collections-dialog .tg-danger").click();
    await page.waitForTimeout(350);
    const deleted = await page.evaluate(() => ({ empty: document.querySelector("#tg-collections-dialog .tg-col-empty-state h3")?.textContent, items: document.querySelectorAll("#tg-collections-dialog .tg-col-item").length }));
    check("Collection delete still needs a second click and returns to the empty state", armed === "Click again to delete" && deleted.items === 0 && deleted.empty === "Build your first collection", { armed, ...deleted });
    await page.locator("#tg-collections-dialog [data-tg-close]").click();

    // ------------------------------------------------------------------ Search keyboard + no results
    await page.locator("#search").fill("snake");
    await page.waitForTimeout(350);
    await page.keyboard.press("ArrowDown");
    const first = await page.evaluate(() => [...document.querySelectorAll("#tg-search-suggestions [role=option]")].findIndex(node => node.getAttribute("aria-selected") === "true"));
    await page.keyboard.press("ArrowDown");
    const second = await page.evaluate(() => [...document.querySelectorAll("#tg-search-suggestions [role=option]")].findIndex(node => node.getAttribute("aria-selected") === "true"));
    await page.keyboard.press("Escape");
    const escaped = await page.evaluate(() => ({ hidden: document.querySelector("#tg-search-suggestions")?.hidden, value: document.querySelector("#search")?.value, expanded: document.querySelector("#search")?.getAttribute("aria-expanded") }));
    await page.locator("#search").fill("a".repeat(140));
    await page.waitForTimeout(250);
    const longSearch = await page.evaluate(() => {
      const box = document.querySelector("#tg-search-suggestions")?.getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth <= innerWidth + 1, fits: !box || (box.left >= -1 && box.right <= innerWidth + 1) };
    });
    await page.locator("#search").fill("zzzznotagame");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(450);
    const none = await page.evaluate(() => ({
      emptyVisible: !document.querySelector("#empty-state")?.hidden,
      gridHidden: Boolean(document.querySelector("#game-grid")?.hidden),
      title: document.querySelector("#empty-title")?.textContent || "",
      cards: document.querySelectorAll(".game-card").length
    }));
    await page.locator("#clear-search").click();
    await page.waitForTimeout(400);
    const cleared = await page.evaluate(() => ({ value: document.querySelector("#search")?.value, cards: document.querySelectorAll(".game-card").length, emptyHidden: Boolean(document.querySelector("#empty-state")?.hidden) }));
    check("Search suggestions work with arrow keys, Escape closes them, long text fits, and no results has a reset path", first === 0 && second === 1 && escaped.hidden && escaped.value === "snake" && escaped.expanded === "false" && longSearch.overflow && longSearch.fits && none.emptyVisible && none.gridHidden && none.title === "No matches" && none.cards === 0 && cleared.value === "" && cleared.cards > 8 && cleared.emptyHidden, { first, second, escaped, longSearch, none, cleared });
    check("No page errors during desktop shared journeys", errors.length === 0, errors);
    await context.close();

    // ------------------------------------------------------------------ Mobile touch controls
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    const m = await mctx.newPage();
    m.setDefaultTimeout(15000);
    const merrors = [];
    m.on("pageerror", error => merrors.push(error.message));
    await waitHome(m);
    const gameId = "library-source/html5-games/cheeserolling.html";
    const storageKey = `turbogames:plus:touch:${gameId}`;
    const launch = async () => {
      await m.evaluate(id => TurboApp.openItem(TurboApp.byId.get(id)), gameId);
      await m.waitForSelector("#game-dialog[open]", { timeout: 8000 });
      await m.waitForTimeout(1500);
    };
    const touchState = () => m.evaluate(key => {
      const controls = [...document.querySelectorAll("#tg-touch-controls .tg-touch-control")].filter(node => getComputedStyle(node).display !== "none" && node.offsetParent !== null);
      const settings = document.querySelector("#tg-touch-settings")?.getBoundingClientRect();
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      return {
        active: document.body.classList.contains("tg-touch-active"),
        hidden: document.body.classList.contains("tg-touch-hidden"),
        visible: controls.map(node => node.dataset.control),
        settings: settings ? { w: Math.round(settings.width), h: Math.round(settings.height) } : null,
        saved
      };
    }, storageKey);
    await launch();
    const baseTouch = await touchState();
    const noOverflow = await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    check("Mobile keyboard game shows touch controls with a 44px settings tool", baseTouch.active && !baseTouch.hidden && baseTouch.visible.length === 8 && baseTouch.settings?.w >= 44 && baseTouch.settings?.h >= 44 && noOverflow, baseTouch);
    await m.locator("#tg-touch-settings").tap();
    await m.waitForSelector("#tg-touch-dialog[open]");
    await m.waitForTimeout(250);
    const smallTouchControls = await m.evaluate(() => [...document.querySelectorAll("#tg-touch-dialog button, #tg-touch-dialog input")].filter(node => node.offsetParent !== null && !node.closest("[hidden]")).map(node => { const r = node.getBoundingClientRect(); return { label: (node.getAttribute("aria-label") || node.textContent || node.type).trim().slice(0, 22), w: Math.round(r.width), h: Math.round(r.height) }; }).filter(box => box.w < 43.5 || box.h < 43.5));
    await m.evaluate(() => { const sc = document.querySelector("#tg-touch-dialog .tg-sheet-body"); sc.scrollTop = sc.scrollHeight; });
    await m.waitForTimeout(150);
    const touchScroll = await m.evaluate(() => Math.round(document.querySelector("#tg-touch-dialog .tg-sheet-body").scrollTop));
    await m.locator("#tg-touch-dialog .tg-segment[aria-label='Handedness'] .tg-segment-button").nth(1).tap();
    await m.waitForTimeout(300);
    const handState = await m.evaluate(key => {
      const dialog = document.querySelector("#tg-touch-dialog");
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      return { scroll: Math.round(dialog.querySelector(".tg-sheet-body").scrollTop), active: document.activeElement?.textContent.trim(), group: document.activeElement?.closest("[role='group']")?.getAttribute("aria-label"), pressed: document.activeElement?.getAttribute("aria-pressed"), hand: saved?.hand };
    }, storageKey);
    check("Touch control settings fit 44px targets and keep scroll and focus after a choice", smallTouchControls.length === 0 && handState.hand === "left" && handState.active === "Left-handed" && handState.group === "Handedness" && handState.pressed === "true" && Math.abs(handState.scroll - touchScroll) <= 2, { smallTouchControls, touchScroll, ...handState });
    await m.locator("#tg-touch-dialog .tg-segment[aria-label='Control style'] .tg-segment-button").nth(2).tap();
    await m.waitForTimeout(250);
    await m.evaluate(() => {
      const ranges = [...document.querySelectorAll("#tg-touch-dialog input[type=range]")];
      const set = (node, value) => { node.value = String(value); node.dispatchEvent(new Event("input", { bubbles: true })); node.dispatchEvent(new Event("change", { bubbles: true })); };
      set(ranges[0], 130);
      set(ranges[1], 45);
    });
    await m.waitForTimeout(200);
    await m.locator("#tg-touch-dialog .tg-segment[aria-label='Button vibration'] .tg-segment-button").nth(1).tap();
    await m.waitForTimeout(250);
    await m.locator("#tg-touch-dialog button", { hasText: "Done" }).tap();
    await m.waitForTimeout(350);
    const applied = await touchState();
    check("Touch mode, hand, size, opacity and vibration save for the game", applied.saved?.mode === "joystick" && applied.saved?.hand === "left" && applied.saved?.size === 1.3 && applied.saved?.opacity === 0.45 && applied.saved?.haptics === false && applied.visible.join(",") === "stick,a,b,fire,start", applied);
    await m.locator("#tg-touch-settings").tap();
    await m.waitForSelector("#tg-touch-dialog[open]");
    await m.locator("#tg-touch-edit").tap();
    await m.waitForTimeout(350);
    const drag = await m.evaluate(() => { const node = document.querySelector(".tg-touch-control[data-control='a'] .tg-touch-key"); const r = node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, editing: document.querySelector("#tg-touch-controls").classList.contains("is-editing"), bar: Boolean(document.querySelector("#tg-touch-editbar")?.offsetParent) }; });
    await m.mouse.move(drag.x, drag.y); await m.mouse.down(); await m.mouse.move(drag.x - 30, drag.y + 30, { steps: 6 }); await m.mouse.up();
    await m.waitForTimeout(300);
    const handle = await m.locator(".tg-touch-control[data-control='a'] .tg-touch-resize").boundingBox();
    if (handle) { await m.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await m.mouse.down(); await m.mouse.move(handle.x + 20, handle.y + 20, { steps: 5 }); await m.mouse.up(); await m.waitForTimeout(250); }
    const moved = await touchState();
    check("Edit layout drags and resizes a control and saves its position and size", drag.editing && drag.bar && typeof moved.saved?.controls?.a?.x === "number" && typeof moved.saved?.controls?.a?.y === "number" && typeof moved.saved?.controls?.a?.w === "number", { editing: drag.editing, bar: drag.bar, control: moved.saved?.controls?.a });
    await m.locator("#tg-touch-done").tap();
    await m.waitForTimeout(300);
    await m.locator("#tg-touch-hide").tap();
    await m.waitForTimeout(300);
    const hidden = await touchState();
    const showVisible = await m.locator("#tg-touch-show").isVisible();
    await m.evaluate(() => document.querySelector("#game-dialog").close());
    await m.waitForTimeout(450);
    await launch();
    const reopened = await touchState();
    await m.locator("#tg-touch-show").tap();
    await m.waitForTimeout(350);
    const shown = await touchState();
    check("Hiding touch controls persists after reopening the game, and Show controls restores them", hidden.hidden && hidden.saved?.hidden === true && showVisible && reopened.hidden && reopened.saved?.hidden === true && !shown.hidden && shown.visible.length === 5 && shown.saved?.hidden === false, { hidden: hidden.hidden, reopened: reopened.hidden, shown: shown.visible, savedHidden: shown.saved?.hidden });
    await m.locator("#tg-touch-settings").tap();
    await m.waitForSelector("#tg-touch-dialog[open]");
    await m.locator("#tg-touch-reset").tap();
    await m.waitForTimeout(350);
    const reset = await touchState();
    check("Reset to default clears the per-game touch layout and restores the D-pad", reset.saved === null && reset.visible.length === 8 && reset.visible.includes("up") && reset.visible.includes("down"), { saved: reset.saved, visible: reset.visible });
    await m.locator("#tg-touch-dialog button", { hasText: "Done" }).tap();
    check("No page errors during the mobile touch-control journey", merrors.length === 0, merrors);
    await mctx.close();
  } finally {
    await browser.close();
  }
  report.passed = report.issues.length === 0;
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\n${passed}/${report.checks.length} checks passed${report.passed ? "" : " — FAIL"}`);
  if (!report.passed) process.exitCode = 1;
})().catch(error => {
  report.issues.push(String(error?.stack || error));
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.error(error);
  process.exitCode = 1;
});
