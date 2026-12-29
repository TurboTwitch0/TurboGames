/* My Arcade browser check: real play, saves, notes, collections, challenge
   links, layout, showcase, profile separation, export/import/undo, backup and
   recovery, completed-game fixture, mobile layout and page errors.
   Usage: source out/browser-env.sh; node tools/my-arcade-check.cjs */

const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const expectedChallengeUrl = new URL("challenge.html?c=c1.arcadecheck", site).href;
const root = path.join(__dirname, "..");
const reportPath = process.env.TURBO_REPORT_PATH || path.join(root, "out", "my-arcade-check.json");
const tmpDir = path.join(root, "out", "my-arcade-check");
fs.mkdirSync(tmpDir, { recursive: true });
const report = { passed: false, site, generatedAt: new Date().toISOString(), checks: [], issues: [] };
let passed = 0;
function check(name, condition, detail = "") {
  const ok = Boolean(condition);
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  report.checks.push({ name, pass: ok, detail: text });
  if (ok) { passed += 1; console.log(`PASS ${name}`); }
  else { report.issues.push(`${name}${text ? ` — ${text}` : ""}`); console.log(`FAIL ${name}${text ? ` — ${text}` : ""}`); }
}

const SECTION_TITLES = {
  continue: "Continue playing",
  recent: "Recently played",
  favorites: "Favorite games",
  collections: "Personal collections",
  progress: "XP & level",
  achievements: "Recently unlocked achievements",
  challenges: "Daily & weekly challenges",
  highScores: "Personal high scores",
  mostPlayed: "Most-played games",
  categories: "Favorite game categories",
  playtime: "Playtime statistics",
  activity: "Seven-day & monthly activity",
  completed: "Completed games",
  unfinished: "Unfinished games with progress",
  recommended: "Recommended for you",
  offline: "Offline games",
  challengeLinks: "Saved challenge links",
  notes: "Game notes & ratings"
};
const SECTION_IDS = Object.keys(SECTION_TITLES);

async function waitHome(page) {
  await page.goto(site, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.TurboPlus && window.TurboApp && document.querySelectorAll(".game-card").length > 8, null, { timeout: 30000 });
  await page.waitForTimeout(500);
}
async function waitArcadeReady(page) {
  await page.waitForFunction(() => window.TurboPlus && window.TurboApp && window.TurboArcade
    && document.querySelector("#tg-arcade-dialog[open]")
    && document.querySelector("#tg-arcade-hero-name"), null, { timeout: 30000 });
  await page.waitForTimeout(450);
}
async function gotoArcade(page) {
  await page.goto(site + "?panel=arcade", { waitUntil: "domcontentloaded" });
  await waitArcadeReady(page);
}
async function reloadArcade(page) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitArcadeReady(page);
}
async function waitForReload(page, action) {
  const nav = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => null);
  await action();
  await nav;
  await waitArcadeReady(page);
}
async function closeArcade(page) {
  await page.locator("#tg-arcade-dialog [data-tg-close]").click();
  await page.waitForFunction(() => !document.querySelector("#tg-arcade-dialog[open]"));
  await page.waitForTimeout(200);
}
async function sectionText(page, id) {
  return page.locator(`#tg-arcade-body > [data-arcade-section="${id}"]`).innerText();
}
async function layoutOrder(page) {
  return page.evaluate(() => [...document.querySelectorAll("#tg-arcade-body > [data-arcade-section]")].map(node => node.dataset.arcadeSection));
}
async function readJson(page, key) {
  return page.evaluate(key => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } }, key);
}
async function registry(page) {
  return readJson(page, "turbogames:profiles");
}
async function prefixedSnapshot(page) {
  return page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(key => key.startsWith("turbogames:p:")).sort().map(key => [key, localStorage.getItem(key)])));
}
async function toggleFavorite(page, id) {
  const ok = await page.evaluate(async id => {
    const item = window.TurboApp.byId.get(id);
    if (!item) return false;
    await window.TurboApp.toggleFavorite(item);
    return true;
  }, id);
  await page.waitForTimeout(300);
  return ok;
}
let levelUpChecked = false;
async function dismissLevelUp(page) {
  await page.waitForTimeout(150);
  const overlay = page.locator("#tg-levelup");
  if (!(await overlay.count())) return;
  if (!levelUpChecked) {
    levelUpChecked = true;
    const dialogStart = await page.evaluate(() => ({
      role: document.getElementById("tg-levelup")?.getAttribute("role"),
      modal: document.getElementById("tg-levelup")?.getAttribute("aria-modal"),
      focus: document.activeElement?.id || ""
    }));
    await page.keyboard.press("Tab");
    const afterTab = await page.evaluate(() => Boolean(document.activeElement?.closest("#tg-levelup")));
    await page.keyboard.press("Shift+Tab");
    const afterShiftTab = await page.evaluate(() => Boolean(document.activeElement?.closest("#tg-levelup")));
    await page.keyboard.press("Escape");
    await overlay.waitFor({ state: "detached", timeout: 3000 });
    check("The level-up dialog is a modal, keeps Tab focus inside, and closes with Escape", dialogStart.role === "dialog" && dialogStart.modal === "true" && dialogStart.focus === "tg-levelup-close" && afterTab && afterShiftTab, { ...dialogStart, afterTab, afterShiftTab });
    return;
  }
  await page.keyboard.press("Escape");
  await overlay.waitFor({ state: "detached", timeout: 3000 });
}

async function playGame(page, id, ms) {
  await page.evaluate(id => { const T = window.TurboApp; T.openItem(T.byId.get(id)); }, id);
  await page.waitForSelector("#game-dialog[open]", { timeout: 15000 });
  await page.waitForTimeout(ms);
  await page.locator("#close-dialog").click();
  await page.waitForFunction(() => !document.querySelector("#game-dialog[open]"), null, { timeout: 15000 });
  await page.waitForTimeout(550);
}
async function downloadFile(page, locator, name) {
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), locator.click()]);
  const dest = path.join(tmpDir, name);
  await download.saveAs(dest);
  return dest;
}
async function waitBackupReady(page) {
  await page.waitForFunction(() => window.TurboPlus && document.querySelector("#tg-backup-dialog[open]"), null, { timeout: 30000 });
  await page.waitForTimeout(350);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TURBO_CHROMIUM || "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  try {
    // ------------------------------------------------------------------ 1. Fresh dashboard and honest empty states
    await waitHome(page);
    await page.locator("#tg-my-arcade-button").click();
    await page.waitForSelector("#tg-arcade-dialog[open]");
    await waitArcadeReady(page);
    const structure = await page.evaluate(() => ({
      order: [...document.querySelectorAll("#tg-arcade-body > [data-arcade-section]")].map(node => node.dataset.arcadeSection),
      titles: Object.fromEntries([...document.querySelectorAll("#tg-arcade-body > [data-arcade-section]")].map(node => [node.dataset.arcadeSection, node.querySelector("h3")?.textContent.trim() || ""])),
      hero: document.querySelector("#tg-arcade-hero-name")?.textContent,
      hasNullText: document.querySelector(".tg-arcade-hero")?.innerText.includes("null"),
      avatarSvg: Boolean(document.querySelector(".tg-arcade-hero .tg-profile-avatar svg path")),
      title: document.querySelector(".tg-arcade-hero .tg-player-title")?.textContent
    }));
    check("My Arcade opens from the header and shows all 18 sections in the default order", structure.order.join(",") === SECTION_IDS.join(","), structure.order);
    check("Every dashboard section has the right visible title", SECTION_IDS.every(id => structure.titles[id] === SECTION_TITLES[id]), structure.titles);
    check("Profile hero is real local profile data with a line avatar and unlocked title", structure.hero === "Player One · Level 1" && structure.avatarSvg && structure.title === "Newcomer" && !structure.hasNullText, { hero: structure.hero, title: structure.title, hasNull: structure.hasNullText });
    const emptyTexts = {};
    for (const id of ["continue", "recent", "favorites", "collections", "progress", "achievements", "highScores", "mostPlayed", "categories", "completed", "unfinished", "recommended", "offline", "notes"]) {
      emptyTexts[id] = await sectionText(page, id);
    }
    const emptyOk = /No saved game to continue/i.test(emptyTexts.continue)
      && /No recently played games/i.test(emptyTexts.recent)
      && /No favorite games yet/i.test(emptyTexts.favorites)
      && /No personal collections yet/i.test(emptyTexts.collections)
      && /0 XP/i.test(emptyTexts.progress) && /0 of 77 unlocked/i.test(emptyTexts.progress)
      && /No achievements unlocked/i.test(emptyTexts.achievements)
      && /No personal high scores/i.test(emptyTexts.highScores)
      && /No play sessions yet/i.test(emptyTexts.mostPlayed)
      && /No favorite categories yet/i.test(emptyTexts.categories)
      && /No completed games yet/i.test(emptyTexts.completed)
      && /No unfinished games/i.test(emptyTexts.unfinished)
      && /Play a game first/i.test(emptyTexts.recommended)
      && /0 of 72 first-party games installed/i.test(emptyTexts.offline)
      && /No ratings or notes yet/i.test(emptyTexts.notes);
    check("A new profile shows honest empty states with 0 XP and no invented games, scores or achievements", emptyOk, { progress: emptyTexts.progress.slice(0, 120), recommended: emptyTexts.recommended.slice(0, 100) });

    // ------------------------------------------------------------------ 2. Real activity: favorites, playtime, notes, save, collection, link
    await closeArcade(page);
    await toggleFavorite(page, "pulsar-hockey");
    await toggleFavorite(page, "sky-courier");
    const favAfterToggle = await readJson(page, "turbogames:favorites");
    check("Favorites use the real app toggle and save under the default profile keys", Array.isArray(favAfterToggle) && favAfterToggle.includes("pulsar-hockey") && favAfterToggle.includes("sky-courier"), favAfterToggle);

    await playGame(page, "glow-circuit", 2600);
    await page.waitForFunction(() => {
      try { return JSON.parse(localStorage.getItem("turbogames:recent") || "[]").includes("glow-circuit"); } catch { return false; }
    }, null, { timeout: 10000 });
    const afterFirstPlay = await page.evaluate(() => ({
      stats: JSON.parse(localStorage.getItem("turbogames:plus:stats") || "null"),
      recent: JSON.parse(localStorage.getItem("turbogames:recent") || "[]")
    }));
    check("Opening and closing a real game records a session, playtime and recent entry", afterFirstPlay.recent.includes("glow-circuit") && (afterFirstPlay.stats?.games?.["glow-circuit"]?.ms || 0) > 0 && (afterFirstPlay.stats?.games?.["glow-circuit"]?.plays || 0) >= 1, afterFirstPlay.stats?.games?.["glow-circuit"]);

    await dismissLevelUp(page);

    // Add a private rating and note through the real game guide.
    await page.evaluate(() => { const T = window.TurboApp; T.openItem(T.byId.get("glow-circuit")); });
    await page.waitForSelector("#game-dialog[open]", { timeout: 15000 });
    await page.waitForTimeout(1400);
    await page.locator("#tg-player-info").click();
    await page.waitForSelector("#tg-gameinfo-dialog[open]");
    await page.locator("#tg-gameinfo-dialog .tg-star").nth(3).click();
    await page.locator('#tg-gameinfo-dialog textarea[aria-label="Your note about this game"]').fill("Aim for the combo lanes on level 3.");
    await page.getByRole("button", { name: "Save rating & note" }).click();
    await page.waitForFunction(() => (localStorage.getItem("turbogames:plus:ratings") || "").includes("combo lanes"), null, { timeout: 10000 });
    await page.locator("#tg-gameinfo-dialog [data-tg-close]").click();
    await page.waitForFunction(() => !document.querySelector("#tg-gameinfo-dialog[open]"));
    await page.locator("#close-dialog").click();
    await page.waitForFunction(() => !document.querySelector("#game-dialog[open]"));
    await page.waitForTimeout(500);
    const rating = await readJson(page, "turbogames:plus:ratings");
    check("A star rating and private note save for the game", rating?.["glow-circuit"]?.stars === 4 && /combo lanes/.test(rating?.["glow-circuit"]?.note || ""), rating?.["glow-circuit"]);
    await dismissLevelUp(page);

    await page.evaluate(() => window.TurboGameSaves.write("glow-circuit", {
      "turbo-original-best:glow-circuit": "4200",
      "turbo-original-stats:glow-circuit": JSON.stringify({ bestScore: 4200, plays: 2, wins: 1 }),
      "turbo-original-data:glow-circuit:current": JSON.stringify({ level: 3, moves: 42 })
    }));
    await page.waitForFunction(() => (localStorage.getItem("turbogames:save:glow-circuit") || "").includes("turbo-original-best:glow-circuit"), null, { timeout: 10000 });

    // Create a collection and add Glow Circuit through the existing card + picker.
    await dismissLevelUp(page);
    await page.locator("#tg-hub-button").click();
    await page.waitForSelector("#tg-hub-dialog[open]");
    await page.locator("#tg-hub-dialog .tg-hub-card").filter({ hasText: "Collections" }).first().click();
    await page.waitForSelector("#tg-collections-dialog[open]");
    await page.locator("#tg-collections-dialog input[placeholder='New collection name']").fill("Cozy evening");
    await page.locator("#tg-collections-dialog .tg-new-collection button[type=submit]").click();
    await page.waitForTimeout(350);
    await page.locator("#tg-collections-dialog [data-tg-close]").click();
    await page.waitForFunction(() => !document.querySelector("#tg-collections-dialog[open]"));
    await page.locator("#search").fill("Glow Circuit");
    await page.waitForTimeout(500);
    await dismissLevelUp(page);
    await page.locator(".game-card").filter({ hasText: "Glow Circuit" }).first().locator(".card-collect").click();
    await page.waitForSelector("#tg-collection-picker-dialog[open]");
    await page.locator("#tg-collection-picker-dialog .tg-picker-item").filter({ hasText: "Cozy evening" }).first().click();
    await page.waitForTimeout(250);
    await page.locator("#tg-collection-picker-dialog").getByRole("button", { name: "Done" }).click();
    await page.waitForTimeout(250);
    await page.locator("#search").fill("");
    await page.waitForTimeout(450);
    const playlists = await readJson(page, "turbogames:plus:playlists");
    check("A personal collection is created and holds the real game", Array.isArray(playlists) && playlists.some(list => list.name === "Cozy evening" && list.games.includes("glow-circuit")), playlists);

    // ------------------------------------------------------------------ 3. Populated dashboard
    await gotoArcade(page);
    const progress = await sectionText(page, "progress");
    const achievements = await sectionText(page, "achievements");
    const challenges = await sectionText(page, "challenges");
    const highScores = await sectionText(page, "highScores");
    const mostPlayed = await sectionText(page, "mostPlayed");
    const categories = await sectionText(page, "categories");
    const playtime = await sectionText(page, "playtime");
    const activity = await sectionText(page, "activity");
    const completed = await sectionText(page, "completed");
    const unfinished = await sectionText(page, "unfinished");
    const recommended = await sectionText(page, "recommended");
    const offline = await sectionText(page, "offline");
    const notes = await sectionText(page, "notes");
    const collections = await sectionText(page, "collections");
    const favorites = await sectionText(page, "favorites");
    const recent = await sectionText(page, "recent");
    const continueText = await sectionText(page, "continue");
    const statsNow = await readJson(page, "turbogames:plus:stats");
    const unlockedNow = Object.keys(statsNow?.unlocked || {}).length;
    const recCards = await page.locator('#tg-arcade-body > [data-arcade-section="recommended"] .tg-arcade-card strong').allInnerTexts();
    const charts = await page.evaluate(() => [...document.querySelectorAll('#tg-arcade-body > [data-arcade-section="activity"] .tg-arcade-chart')].map(chart => ({
      columns: chart.querySelectorAll(".tg-arcade-bar-column").length,
      nonzero: [...chart.querySelectorAll(".tg-arcade-bar")].filter(bar => parseFloat(bar.style.height) > 0).length
    })));
    check("Continue playing lists the real save and can resume it", /Glow Circuit/.test(continueText) && /Resume/.test(continueText), continueText.slice(0, 100));
    check("Recently played shows the real play session", /Glow Circuit/.test(recent) && /session/i.test(recent), recent.slice(0, 110));
    check("Favorite games shows both real favorites", /Pulsar Hockey/.test(favorites) && /Sky Courier/.test(favorites), favorites.slice(0, 120));
    check("Personal collections shows the saved collection", /Cozy evening/.test(collections) && /1 game/.test(collections), collections.slice(0, 100));
    const xpMatch = progress.match(/CURRENT XP\s+([\d,]+)/i);
    const xpValue = Number((xpMatch?.[1] || "0").replace(/,/g, ""));
    check("XP and level show the real XP, level, title and completion percentage", xpValue > 0 && /Level \d+/i.test(progress) && /Newcomer/i.test(progress) && /ACHIEVEMENT COMPLETION\s+\d+%/i.test(progress) && new RegExp(`${unlockedNow} of 77 unlocked`).test(progress), { unlockedNow, xpValue, text: progress.slice(0, 160) });
    check("Recently unlocked achievements matches the real unlocked achievements", unlockedNow >= 1 && /Insert Coin/.test(achievements) && new RegExp(`${unlockedNow} of 77`).test(achievements), { unlockedNow, text: achievements.slice(0, 130) });
    check("Daily and weekly challenges use the real challenge progress", /Daily challenge/i.test(challenges) && /Weekly challenge/i.test(challenges) && /\d+ \/ \d+/.test(challenges), challenges.slice(0, 170));
    check("Personal high scores shows the real saved best score for Glow Circuit", /Glow Circuit/.test(highScores) && /4,?200/.test(highScores) && !/No personal high scores/.test(highScores), highScores.slice(0, 130));
    check("Most-played games ranks the games with real play time", /Glow Circuit/.test(mostPlayed) && /session|sec|min/i.test(mostPlayed), mostPlayed.slice(0, 120));
    check("Favorite categories come from the played game's real genres", /Arcade/i.test(categories) && !/No favorite categories/.test(categories), categories.slice(0, 130));
    check("Playtime statistics show counted time and sessions", /Total playtime/i.test(playtime) && /Sessions/i.test(playtime) && !/No sessions yet/.test(playtime) && !/Open a game to start tracking/.test(playtime), playtime.slice(0, 140));
    check("Seven-day and monthly charts render 7 and 30 real bars with play time today", charts.length === 2 && charts[0].columns === 7 && charts[1].columns === 30 && charts[0].nonzero >= 1 && /Bars show real play time/.test(activity), charts);
    check("Completed games stays empty until a real completion achievement unlocks", /No completed games yet/i.test(completed), completed.slice(0, 100));
    check("Unfinished games shows the saved, not completed Glow Circuit progress", /Glow Circuit/.test(unfinished) && /Resume/.test(unfinished) && /Saved progress/.test(unfinished), unfinished.slice(0, 130));
    check("Recommendations are based on real history and exclude the played game", recCards.length >= 1 && !recCards.includes("Glow Circuit") && /unplayed games/i.test(recommended), recCards.slice(0, 5));
    check("Offline games shows the honest installed count and an open control", /0 of 72 first-party games installed/i.test(offline) && /Open Offline Games/.test(offline), offline.slice(0, 130));
    check("Game notes and ratings shows the real four-star note", /Glow Circuit/.test(notes) && /combo lanes/.test(notes) && /★/.test(notes), notes.slice(0, 140));

    // Challenge links: reject a bad link, save a relative link as an absolute safe URL.
    await page.locator("#tg-arcade-challenge-url").fill("javascript:alert(1)");
    await page.locator("#tg-arcade-save-link").click();
    await page.waitForTimeout(180);
    const badLink = await page.evaluate(() => ({
      invalid: document.querySelector("#tg-arcade-challenge-url")?.getAttribute("aria-invalid"),
      status: document.querySelector('[data-arcade-section="challengeLinks"] .tg-arcade-inline-status')?.textContent || "",
      rows: document.querySelectorAll("[data-challenge-link]").length
    }));
    check("Unsafe challenge links are rejected with a clear message", badLink.invalid === "true" && /valid http or https/i.test(badLink.status) && badLink.rows === 0, badLink);
    await page.locator("#tg-arcade-challenge-url").fill("challenge.html?c=c1.arcadecheck");
    await page.locator("#tg-arcade-challenge-label").fill("Friday duel");
    await page.locator("#tg-arcade-save-link").click();
    await page.waitForTimeout(250);
    const links = await readJson(page, "turbogames:plus:challengeLinks");
    const linkSection = await sectionText(page, "challengeLinks");
    check("A saved challenge link is stored for the profile with a safe absolute URL", Array.isArray(links) && links.length === 1 && links[0].label === "Friday duel" && links[0].url === expectedChallengeUrl && /Friday duel/.test(linkSection) && /Open/.test(linkSection), links);

    // ------------------------------------------------------------------ 4. Customize layout: hide, reorder, persist
    await page.locator("#tg-arcade-customize-toggle").click();
    await page.waitForTimeout(150);
    await page.locator('[data-arcade-hide="notes"]').click();
    await page.waitForTimeout(150);
    const focusAfterHide = await page.evaluate(() => ({
      hide: document.activeElement?.dataset?.arcadeHide || "",
      label: document.activeElement?.getAttribute("aria-label") || "",
      pressed: document.activeElement?.getAttribute("aria-pressed") || ""
    }));
    check("Hiding a dashboard section keeps keyboard focus on its Show control", focusAfterHide.hide === "notes" && /^Show /.test(focusAfterHide.label) && focusAfterHide.pressed === "false", focusAfterHide);
    await page.locator('[aria-label="Move Continue playing down"]').click();
    await page.waitForTimeout(200);
    const layoutAfter = await readJson(page, "turbogames:plus:arcade:layout");
    let order = await layoutOrder(page);
    const notesHidden = await page.locator('#tg-arcade-body > [data-arcade-section="notes"]').count() === 0;
    check("Customize layout moves a section and hides another", order[0] === "recent" && order[1] === "continue" && notesHidden && layoutAfter.hidden.includes("notes"), { order: order.slice(0, 4), hidden: layoutAfter.hidden });
    await reloadArcade(page);
    order = await layoutOrder(page);
    check("Dashboard order and hidden sections persist after refresh", order[0] === "recent" && order[1] === "continue" && await page.locator('#tg-arcade-body > [data-arcade-section="notes"]').count() === 0, order.slice(0, 4));
    await page.locator("#tg-arcade-customize-toggle").click();
    await page.locator('[data-arcade-hide="notes"]').click();
    await page.locator('[data-arcade-hide="offline"]').click();
    await page.waitForTimeout(200);
    const restoredNotes = await page.locator('#tg-arcade-body > [data-arcade-section="notes"]').count() === 1;
    const hiddenOffline = await page.locator('#tg-arcade-body > [data-arcade-section="offline"]').count() === 0;
    check("Hidden sections can be shown again while another section stays hidden", restoredNotes && hiddenOffline, { restoredNotes, hiddenOffline });
    await reloadArcade(page);
    const layoutSaved = await readJson(page, "turbogames:plus:arcade:layout");
    order = await layoutOrder(page);
    check("Layout changes survive a second refresh and keep notes visible", (await page.locator('#tg-arcade-body > [data-arcade-section="notes"]').count()) === 1
      && (await page.locator('#tg-arcade-body > [data-arcade-section="offline"]').count()) === 0
      && order[0] === "recent" && order[1] === "continue" && layoutSaved.hidden.includes("offline"), layoutSaved);

    // ------------------------------------------------------------------ 5. Profile editor, showcase, frames, titles
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.waitForSelector("#tg-arcade-profile-editor");
    const showcaseBefore = await page.locator(".tg-arcade-showcase-card").count();
    const pickerButtons = await page.locator(".tg-arcade-showcase-picker .tg-small-ghost").count();
    check("Unlocked achievements appear in the showcase picker and auto-fill the showcase", showcaseBefore >= 1 && pickerButtons === unlockedNow, { showcaseBefore, pickerButtons, unlockedNow });
    await page.getByRole("button", { name: "Clear showcase" }).click();
    await page.waitForTimeout(150);
    await page.locator('[aria-label="Showcase: Insert Coin"]').click();
    await page.waitForTimeout(200);
    const showcaseState = await page.evaluate(() => ({
      cards: [...document.querySelectorAll(".tg-arcade-showcase-card")].map(node => node.textContent.trim()),
      stored: JSON.parse(localStorage.getItem("turbogames:plus:arcade:showcase") || "null")
    }));
    check("The achievement showcase keeps the chosen unlocked achievement and saves it", showcaseState.cards.length === 1 && /Insert Coin/.test(showcaseState.cards[0]) && Array.isArray(showcaseState.stored) && showcaseState.stored.join(",") === "first-play", showcaseState);
    const cosmetics = await page.evaluate(() => ({
      framesEnabled: document.querySelectorAll(".tg-passport-frame-choice:not([disabled])").length,
      framesLocked: document.querySelectorAll(".tg-passport-frame-choice[disabled]").length,
      titlesEnabled: document.querySelectorAll(".tg-passport-title-choice:not([disabled])").length,
      titlesLocked: document.querySelectorAll(".tg-passport-title-choice[disabled]").length,
      activeFrame: document.querySelector(".tg-passport-frame-choice.is-active")?.dataset.id || ""
    }));
    check("Cosmetic frames and titles show unlocked choices and keep locked choices disabled", cosmetics.framesEnabled >= 1 && cosmetics.titlesEnabled >= 1 && cosmetics.framesLocked + cosmetics.titlesLocked >= 1, cosmetics);
    const frameToPick = page.locator(".tg-passport-frame-choice:not([disabled]):not(.is-active)").first();
    if (await frameToPick.count()) {
      const preferred = await frameToPick.getAttribute("data-id");
      await frameToPick.click();
      await page.waitForTimeout(200);
      const frameApplied = await page.locator(".tg-arcade-hero .tg-profile-avatar").evaluate((node, id) => node.classList.contains(`tg-frame-${id}`), preferred);
      check("Selecting an unlocked cosmetic frame applies it to the profile avatar", frameApplied, preferred);
    } else {
      check("Selecting an unlocked cosmetic frame applies it to the profile avatar", cosmetics.activeFrame === "classic" && /tg-frame-classic/.test(await page.locator(".tg-arcade-hero .tg-profile-avatar").getAttribute("class")), cosmetics.activeFrame);
    }
    check("The unlocked title is shown on the profile hero", /Newcomer/i.test(await page.locator(".tg-arcade-hero .tg-player-title").textContent()), await page.locator(".tg-arcade-hero .tg-player-title").textContent());
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.waitForTimeout(150);

    // ------------------------------------------------------------------ 6. Second profile: empty, separated and persistent
    const defaultFavoriteSnapshot = (await readJson(page, "turbogames:favorites")) || [];
    const defaultSaveSnapshot = await page.evaluate(() => localStorage.getItem("turbogames:save:glow-circuit"));
    const defaultStatsSnapshot = await page.evaluate(() => localStorage.getItem("turbogames:plus:stats"));
    const defaultPassportSnapshot = await page.evaluate(() => localStorage.getItem("turbogames:plus:passport"));
    const defaultLinksSnapshot = await page.evaluate(() => localStorage.getItem("turbogames:plus:challengeLinks"));
    await page.locator("#tg-arcade-new-toggle").click();
    await page.locator("#tg-arcade-new-name").fill("Alice");
    await waitForReload(page, () => page.locator("#tg-arcade-create-profile").click());
    const aliceState = await page.evaluate(() => {
      const registry = JSON.parse(localStorage.getItem("turbogames:profiles") || "null");
      const alice = registry.profiles.find(profile => profile.name === "Alice");
      return { registry, alice, aliceKeys: Object.keys(localStorage).filter(key => alice && key.startsWith(`turbogames:p:${alice.id}:`)).sort() };
    });
    const aliceId = aliceState.alice?.id;
    check("Creating a local profile switches to it with its own prefix and keeps two profiles", Boolean(aliceId) && aliceState.registry.profiles.length === 2 && aliceState.registry.activeId === aliceId, aliceState.registry.profiles.map(profile => profile.name));
    const aliceHero = await page.locator("#tg-arcade-hero-name").textContent();
    const aliceFav = await sectionText(page, "favorites");
    const aliceRecent = await sectionText(page, "recent");
    const aliceProgress = await sectionText(page, "progress");
    const aliceNotes = await sectionText(page, "notes");
    const aliceLinks = await sectionText(page, "challengeLinks");
    const aliceCollections = await sectionText(page, "collections");
    const aliceHigh = await sectionText(page, "highScores");
    const aliceLayout = await readJson(page, `turbogames:p:${aliceId}:plus:arcade:layout`);
    const aliceOrder = await layoutOrder(page);
    check("The new profile starts empty and does not see the first profile's games or records", aliceHero === "Alice · Level 1" && /No favorite games yet/.test(aliceFav) && /No recently played games/.test(aliceRecent) && /0 XP/i.test(aliceProgress) && /No ratings or notes yet/.test(aliceNotes) && /No saved challenge links/.test(aliceLinks) && /No personal collections yet/.test(aliceCollections) && /No personal high scores/.test(aliceHigh), { aliceHero, aliceFav: aliceFav.slice(0, 70) });
    check("The new profile has its own default layout, not the first profile's hidden sections", aliceLayout === null && aliceOrder[0] === "continue" && (await page.locator('#tg-arcade-body > [data-arcade-section="offline"]').count()) === 1, { order: aliceOrder.slice(0, 3), aliceLayout });
    const legacyUnchangedWhenAlice = await page.evaluate(() => ({
      favorites: localStorage.getItem("turbogames:favorites"),
      save: localStorage.getItem("turbogames:save:glow-circuit"),
      stats: localStorage.getItem("turbogames:plus:stats"),
      passport: localStorage.getItem("turbogames:plus:passport"),
      links: localStorage.getItem("turbogames:plus:challengeLinks")
    }));
    check("Creating a second profile leaves the first profile's legacy data untouched", JSON.stringify(JSON.parse(legacyUnchangedWhenAlice.favorites)) === JSON.stringify(defaultFavoriteSnapshot)
      && legacyUnchangedWhenAlice.save === defaultSaveSnapshot && legacyUnchangedWhenAlice.stats === defaultStatsSnapshot
      && legacyUnchangedWhenAlice.passport === defaultPassportSnapshot && legacyUnchangedWhenAlice.links === defaultLinksSnapshot, legacyUnchangedWhenAlice.favorites);

    await closeArcade(page);
    await toggleFavorite(page, "realmz-io");
    await page.evaluate(() => window.TurboGameSaves.write("glow-circuit", { "glow-circuit:level": "9" }));
    await page.waitForTimeout(250);
    const aliceWrites = await page.evaluate(id => ({
      fav: localStorage.getItem(`turbogames:p:${id}:favorites`),
      save: localStorage.getItem(`turbogames:p:${id}:save:glow-circuit`),
      defaultFav: localStorage.getItem("turbogames:favorites"),
      defaultSave: localStorage.getItem("turbogames:save:glow-circuit")
    }), aliceId);
    check("Alice's favorite and save write only to Alice's keys and never change the first profile", JSON.parse(aliceWrites.fav || "[]").includes("realmz-io") && /"9"/.test(aliceWrites.save || "")
      && JSON.parse(aliceWrites.defaultFav || "[]").join(",") === defaultFavoriteSnapshot.join(",") && aliceWrites.defaultSave === defaultSaveSnapshot, aliceWrites);
    await gotoArcade(page);
    const aliceFavText = await sectionText(page, "favorites");
    const aliceContinue = await sectionText(page, "continue");
    const aliceRecentText = await sectionText(page, "recent");
    check("Alice's dashboard shows Alice's favorite and save, and no played sessions", /Realmz\.io/.test(aliceFavText) && /Glow Circuit/.test(aliceContinue) && /No recently played games/.test(aliceRecentText), { fav: aliceFavText.slice(0, 90), continue: aliceContinue.slice(0, 90) });

    // Rename Alice, change avatar and color; refresh; check persistence.
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.locator('input[aria-label="My Arcade profile name"]').fill("Rival");
    await page.locator("#tg-arcade-save-name").click();
    await page.waitForTimeout(200);
    await page.locator('[aria-label="My Arcade avatar: Fox"]').click();
    await page.locator('[aria-label="My Arcade avatar color #ff8fb3"]').click();
    await page.waitForTimeout(200);
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.waitForTimeout(150);
    await reloadArcade(page);
    const rivalState = await page.evaluate(id => ({
      hero: document.querySelector("#tg-arcade-hero-name")?.textContent,
      profile: JSON.parse(localStorage.getItem(`turbogames:p:${id}:plus:profile`) || "null"),
      registry: JSON.parse(localStorage.getItem("turbogames:profiles") || "null").profiles.find(profile => profile.id === id)
    }), aliceId);
    check("Profile name, avatar and color save and persist after refresh", rivalState.hero === "Rival · Level 1" && rivalState.profile?.name === "Rival" && rivalState.profile?.avatar === "🦊" && rivalState.profile?.color === "#ff8fb3" && rivalState.registry?.name === "Rival", rivalState);
    const rivalFavText = await sectionText(page, "favorites");
    check("Renaming a profile keeps its own data", /Realmz\.io/.test(rivalFavText), rivalFavText.slice(0, 80));

    // Layout per profile: hide Playtime only on Rival.
    await page.locator("#tg-arcade-customize-toggle").click();
    await page.locator('[data-arcade-hide="playtime"]').click();
    await page.waitForTimeout(200);
    await reloadArcade(page);
    const rivalLayout = await readJson(page, `turbogames:p:${aliceId}:plus:arcade:layout`);
    const defaultLayoutWhileRival = await readJson(page, "turbogames:plus:arcade:layout");
    check("Layout customization is stored per profile and does not change the first profile", rivalLayout?.hidden.includes("playtime") && !rivalLayout.hidden.includes("offline")
      && defaultLayoutWhileRival?.hidden.includes("offline") && !defaultLayoutWhileRival.hidden.includes("playtime"), { rivalHidden: rivalLayout?.hidden, defaultHidden: defaultLayoutWhileRival?.hidden });
    const rivalKeysBeforeSwitch = await prefixedSnapshot(page);

    // Switch back to the first profile; everything belongs to it again.
    await waitForReload(page, () => page.locator("#tg-arcade-profile-select").selectOption("default"));
    const switchBack = await page.evaluate(() => ({ hero: document.querySelector("#tg-arcade-hero-name")?.textContent, notice: document.querySelector(".tg-arcade-notice")?.textContent || "" }));
    const backTexts = {
      favorites: await sectionText(page, "favorites"), recent: await sectionText(page, "recent"), notes: await sectionText(page, "notes"),
      links: await sectionText(page, "challengeLinks"), high: await sectionText(page, "highScores"), continue: await sectionText(page, "continue")
    };
    order = await layoutOrder(page);
    const defaultLayoutAfterSwitch = await readJson(page, "turbogames:plus:arcade:layout");
    const prefixedAfterSwitch = await prefixedSnapshot(page);
    check("Switching back restores the first profile with its favorites, saves, records, notes and showcase link", /^Player One · Level \d+$/.test(switchBack.hero || "") && /Switched to Player One/i.test(switchBack.notice)
      && /Pulsar Hockey/.test(backTexts.favorites) && /Sky Courier/.test(backTexts.favorites) && /Glow Circuit/.test(backTexts.recent)
      && /combo lanes/.test(backTexts.notes) && /Friday duel/.test(backTexts.links) && /4,?200/.test(backTexts.high) && /Glow Circuit/.test(backTexts.continue), switchBack);
    check("Switching back restores the first profile's own layout and keeps Rival's data intact", order[0] === "recent" && order[1] === "continue"
      && (await page.locator('#tg-arcade-body > [data-arcade-section="offline"]').count()) === 0
      && (await page.locator('#tg-arcade-body > [data-arcade-section="notes"]').count()) === 1
      && defaultLayoutAfterSwitch.hidden.includes("offline") && JSON.stringify(prefixedAfterSwitch) === JSON.stringify(rivalKeysBeforeSwitch), { order: order.slice(0, 3), defaultHidden: defaultLayoutAfterSwitch.hidden });
    await reloadArcade(page);
    check("The first profile keeps its data after another refresh", /Pulsar Hockey/.test(await sectionText(page, "favorites")) && /combo lanes/.test(await sectionText(page, "notes")) && /Friday duel/.test(await sectionText(page, "challengeLinks")) && /^Player One · Level \d+$/.test((await page.locator('#tg-arcade-hero-name').textContent()) || ""));

    // ------------------------------------------------------------------ 7. Profile export, archive export, import and undo
    const profileFile = await downloadFile(page, page.locator("#tg-arcade-export-profile"), "profile.json");
    const profilePkg = JSON.parse(fs.readFileSync(profileFile, "utf8"));
    const requiredKeys = ["favorites", "recent", "plus:stats", "plus:passport", "plus:ratings", "save:glow-circuit", "plus:arcade:layout", "plus:arcade:showcase", "plus:challengeLinks"];
    check("Profile export is a safe raw TurboGames package with real profile data", profilePkg.app === "TurboGames" && profilePkg.kind === "turbogames-profile" && profilePkg.profile?.name === "Player One"
      && requiredKeys.every(key => typeof profilePkg.data?.[key] === "string") && Object.keys(profilePkg.data).every(key => !key.startsWith("turbogames:")), Object.keys(profilePkg.data || {}));
    check("Profile export data matches the stored favorite, save and layout values", profilePkg.data.favorites === JSON.stringify(defaultFavoriteSnapshot)
      && profilePkg.data["save:glow-circuit"] === defaultSaveSnapshot && JSON.parse(profilePkg.data["plus:arcade:layout"]).hidden.includes("offline")
      && JSON.parse(profilePkg.data["plus:arcade:showcase"]).join(",") === "first-play" && JSON.parse(profilePkg.data["plus:challengeLinks"])[0].label === "Friday duel", profilePkg.data["plus:arcade:showcase"]);
    const allFile = await downloadFile(page, page.locator("#tg-arcade-export-all"), "profiles.json");
    const allPkg = JSON.parse(fs.readFileSync(allFile, "utf8"));
    check("Export all profiles creates an archive with both separate local profiles", allPkg.kind === "turbogames-profiles" && Array.isArray(allPkg.profiles) && allPkg.profiles.length === 2
      && allPkg.profiles.map(entry => entry.profile.name).sort().join(",") === "Player One,Rival", allPkg.profiles?.map(entry => entry.profile.name));

    await waitForReload(page, () => page.locator("#tg-arcade-import-file").setInputFiles(profileFile));
    const imported = await page.evaluate(() => {
      const registry = JSON.parse(localStorage.getItem("turbogames:profiles") || "null");
      const created = registry.profiles.find(profile => profile.name === "Player One (2)");
      return { registry, created, hero: document.querySelector("#tg-arcade-hero-name")?.textContent, notice: document.querySelector(".tg-arcade-notice")?.textContent || "", undo: Boolean(document.querySelector("#tg-arcade-undo-import")) };
    });
    const importedFav = await sectionText(page, "favorites");
    const importedNotes = await sectionText(page, "notes");
    const importedLinks = await sectionText(page, "challengeLinks");
    const legacyAfterImport = await page.evaluate(() => ({ favorites: localStorage.getItem("turbogames:favorites"), save: localStorage.getItem("turbogames:save:glow-circuit"), links: localStorage.getItem("turbogames:plus:challengeLinks") }));
    check("Importing a profile always creates a new separate profile and never overwrites the current one", imported.registry.profiles.length === 3 && imported.created && imported.registry.activeId === imported.created.id
      && /^Player One \(2\) · Level \d+$/.test(imported.hero || "") && /Imported Player One \(2\)/i.test(imported.notice) && imported.undo
      && legacyAfterImport.favorites === JSON.stringify(defaultFavoriteSnapshot) && legacyAfterImport.save === defaultSaveSnapshot, { hero: imported.hero, names: imported.registry.profiles.map(profile => profile.name) });
    check("The imported profile displays the exported favorites, notes and challenge links", /Pulsar Hockey/.test(importedFav) && /Sky Courier/.test(importedFav) && /combo lanes/.test(importedNotes) && /Friday duel/.test(importedLinks), { fav: importedFav.slice(0, 90) });
    const importedId = imported.created?.id;
    const importedKeysExist = await page.evaluate(id => Object.keys(localStorage).some(key => key.startsWith(`turbogames:p:${id}:`)), importedId);
    await waitForReload(page, () => page.locator("#tg-arcade-undo-import").click());
    const afterUndo = await page.evaluate(id => {
      const registry = JSON.parse(localStorage.getItem("turbogames:profiles") || "null");
      return { registry, hero: document.querySelector("#tg-arcade-hero-name")?.textContent, notice: document.querySelector(".tg-arcade-notice")?.textContent || "", leftover: Object.keys(localStorage).filter(key => key.startsWith(`turbogames:p:${id}:`)), undo: Boolean(document.querySelector("#tg-arcade-undo-import")) };
    }, importedId);
    check("Undo removes the imported profile and its keys and returns to the previous profile", importedKeysExist && afterUndo.registry.profiles.length === 2 && afterUndo.registry.activeId === "default"
      && /^Player One · Level \d+$/.test(afterUndo.hero || "") && /Removed the imported profile/i.test(afterUndo.notice) && afterUndo.leftover.length === 0 && !afterUndo.undo, afterUndo);
    check("Undo keeps both original profiles' data intact", /Pulsar Hockey/.test(await sectionText(page, "favorites")) && JSON.stringify(await prefixedSnapshot(page)) === JSON.stringify(rivalKeysBeforeSwitch), "favorites and Rival keys verified");

    // ------------------------------------------------------------------ 8. Backup, import merge and recovery with two profiles
    await page.goto(site + "?panel=backup", { waitUntil: "domcontentloaded" });
    await waitBackupReady(page);
    const backupFile = await downloadFile(page, page.getByRole("button", { name: "Download backup" }), "backup.json");
    const backupPkg = JSON.parse(fs.readFileSync(backupFile, "utf8"));
    check("Library backup includes profile data plus My Arcade layout, showcase and challenge links", backupPkg.profile?.name === "Player One" && Array.isArray(backupPkg.favorites) && backupPkg.favorites.includes("pulsar-hockey")
      && backupPkg.saves?.items?.["glow-circuit"]?.status === "ok" && backupPkg.saves.items["glow-circuit"].data?.["turbo-original-best:glow-circuit"] === "4200" && backupPkg.arcade && Array.isArray(backupPkg.arcade.layout?.order) && backupPkg.arcade.layout.hidden.includes("offline")
      && Array.isArray(backupPkg.arcade.showcase) && backupPkg.arcade.showcase.join(",") === "first-play" && Array.isArray(backupPkg.arcade.challengeLinks) && backupPkg.arcade.challengeLinks.some(link => link.label === "Friday duel"), { name: backupPkg.profile?.name, arcade: backupPkg.arcade && Object.keys(backupPkg.arcade) });

    await gotoArcade(page);
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.locator('input[aria-label="My Arcade profile name"]').fill("Before Restore");
    await page.locator("#tg-arcade-save-name").click();
    await page.waitForTimeout(200);
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.waitForTimeout(150);
    await page.locator("#tg-arcade-customize-toggle").click();
    await page.locator('[data-arcade-hide="notes"]').click();
    await page.waitForTimeout(200);
    await closeArcade(page);
    await toggleFavorite(page, "beat-harbor");
    const preImportDefault = await page.evaluate(() => ({
      favorites: JSON.parse(localStorage.getItem("turbogames:favorites") || "[]"),
      profile: JSON.parse(localStorage.getItem("turbogames:plus:profile") || "null"),
      layout: JSON.parse(localStorage.getItem("turbogames:plus:arcade:layout") || "null"),
      links: JSON.parse(localStorage.getItem("turbogames:plus:challengeLinks") || "[]").map(link => link.label),
      note: JSON.parse(localStorage.getItem("turbogames:plus:ratings") || "{}")["glow-circuit"]?.note || ""
    }));
    const rivalBeforeBackup = await prefixedSnapshot(page);
    await page.goto(site + "?panel=backup", { waitUntil: "domcontentloaded" });
    await waitBackupReady(page);
    await page.locator("#tg-import-file").setInputFiles(backupFile);
    await page.waitForTimeout(1100);
    const backupImport = await page.evaluate(() => ({
      status: document.querySelector("#tg-backup-dialog .tg-backup-status")?.textContent || "",
      recovery: [...document.querySelectorAll("#tg-backup-dialog button")].some(button => button.textContent.includes("Restore previous data")),
      favorites: JSON.parse(localStorage.getItem("turbogames:favorites") || "[]"),
      profile: JSON.parse(localStorage.getItem("turbogames:plus:profile") || "null"),
      layout: JSON.parse(localStorage.getItem("turbogames:plus:arcade:layout") || "null"),
      links: JSON.parse(localStorage.getItem("turbogames:plus:challengeLinks") || "[]").map(link => link.label),
      recoveryKey: localStorage.getItem("turbogames:plus:recovery")
    }));
    check("Backup import merges the saved profile and keeps the favorite added before import", /Backup imported/i.test(backupImport.status) && backupImport.recovery
      && backupImport.favorites.includes("pulsar-hockey") && backupImport.favorites.includes("sky-courier") && backupImport.favorites.includes("beat-harbor")
      && backupImport.profile?.name === "Player One" && backupImport.layout?.hidden?.includes("offline") && !backupImport.layout.hidden.includes("notes")
      && backupImport.links.includes("Friday duel") && Boolean(backupImport.recoveryKey), { status: backupImport.status, favorites: backupImport.favorites, name: backupImport.profile?.name, hidden: backupImport.layout?.hidden });
    check("Backup import creates a recovery point and leaves Rival's profile keys untouched", JSON.stringify(await prefixedSnapshot(page)) === JSON.stringify(rivalBeforeBackup), "Rival keys identical");
    await page.getByRole("button", { name: "Restore previous data" }).click();
    await page.waitForTimeout(1300);
    const backupRestore = await page.evaluate(() => ({
      status: document.querySelector("#tg-backup-dialog .tg-backup-status")?.textContent || "",
      favorites: JSON.parse(localStorage.getItem("turbogames:favorites") || "[]"),
      profile: JSON.parse(localStorage.getItem("turbogames:plus:profile") || "null"),
      layout: JSON.parse(localStorage.getItem("turbogames:plus:arcade:layout") || "null"),
      links: JSON.parse(localStorage.getItem("turbogames:plus:challengeLinks") || "[]").map(link => link.label),
      note: JSON.parse(localStorage.getItem("turbogames:plus:ratings") || "{}")["glow-circuit"]?.note || "",
      recoveryKey: localStorage.getItem("turbogames:plus:recovery")
    }));
    check("Restore previous data returns to the pre-import profile, layout and arcade data", /Previous data restored/i.test(backupRestore.status)
      && backupRestore.profile?.name === "Before Restore" && backupRestore.layout?.hidden?.includes("notes") && backupRestore.layout.hidden.includes("offline")
      && backupRestore.links.includes("Friday duel") && /combo lanes/.test(backupRestore.note)
      && backupRestore.favorites.includes("beat-harbor") && backupRestore.favorites.includes("pulsar-hockey"), { status: backupRestore.status, name: backupRestore.profile?.name, hidden: backupRestore.layout?.hidden, favorites: backupRestore.favorites, links: backupRestore.links, note: backupRestore.note, recoveryKey: backupRestore.recoveryKey });
    check("Recovery leaves the other profile's keys untouched", JSON.stringify(await prefixedSnapshot(page)) === JSON.stringify(rivalBeforeBackup), "Rival keys identical");

    // Leave the first profile tidy: name Player One, notes visible again.
    await gotoArcade(page);
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.locator('input[aria-label="My Arcade profile name"]').fill("Player One");
    await page.locator("#tg-arcade-save-name").click();
    await page.waitForTimeout(200);
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.locator("#tg-arcade-customize-toggle").click();
    await page.locator('[data-arcade-hide="notes"]').click();
    await closeArcade(page);

    // ------------------------------------------------------------------ 9. Profile delete and completed-game fixture
    await gotoArcade(page);
    await page.locator("#tg-arcade-new-toggle").click();
    await page.locator("#tg-arcade-new-name").fill("Temp");
    await waitForReload(page, () => page.locator("#tg-arcade-create-profile").click());
    const tempId = (await registry(page)).profiles.find(profile => profile.name === "Temp")?.id;
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.locator('[aria-label="Delete profile Temp"]').click();
    await page.waitForTimeout(180);
    const armedDelete = await page.locator('[aria-label="Confirm delete profile Temp"]').count();
    await waitForReload(page, () => page.locator('[aria-label="Confirm delete profile Temp"]').click());
    const afterDelete = await page.evaluate(id => ({
      registry: JSON.parse(localStorage.getItem("turbogames:profiles") || "null"),
      hero: document.querySelector("#tg-arcade-hero-name")?.textContent,
      notice: document.querySelector(".tg-arcade-notice")?.textContent || "",
      leftovers: Object.keys(localStorage).filter(key => key.startsWith(`turbogames:p:${id}:`))
    }), tempId);
    check("Deleting an active profile needs confirmation, removes its keys and returns to a remaining profile", armedDelete === 1 && afterDelete.registry.profiles.length === 2 && afterDelete.registry.activeId === "default"
      && /^Player One · Level \d+$/.test(afterDelete.hero || "") && /Deleted Temp/i.test(afterDelete.notice) && afterDelete.leftovers.length === 0, afterDelete);

    await page.locator("#tg-arcade-new-toggle").click();
    await page.locator("#tg-arcade-new-name").fill("Fixture");
    await waitForReload(page, () => page.locator("#tg-arcade-create-profile").click());
    const fixtureId = (await registry(page)).profiles.find(profile => profile.name === "Fixture")?.id;
    await page.evaluate(id => {
      const key = logical => window.TurboProfiles.keyFor(id, logical);
      const now = Date.now();
      const today = new Date(now).toISOString().slice(0, 10);
      localStorage.setItem(key("plus:stats"), JSON.stringify({
        games: { "sky-courier": { plays: 1, ms: 120000, last: now, first: now } },
        days: { [today]: 120000 }, unlocked: { "sky-courier-land": now }, sessions: [{ id: "sky-courier", at: now, ms: 120000 }],
        streak: { last: today, count: 1 }, flags: {}, activity: { [today]: { plays: 1, ids: ["sky-courier"] } }, challenges: { daily: [], weekly: [] }
      }));
      localStorage.setItem(key("plus:passport"), JSON.stringify({ v: 1, claims: {}, banked: 20, rewards: {}, firsts: {}, selected: { frame: "classic", title: "newcomer", theme: "" }, pinned: [] }));
      localStorage.setItem(key("save:sky-courier"), JSON.stringify({ "sky-courier:progress": JSON.stringify({ unlocked: 1, stars: [1, 2, 0], bestScore: [1200, 900, 0], bestTime: [0, 0, 0], deliveries: 2 }) }));
      localStorage.setItem(key("save:glow-circuit"), JSON.stringify({ "turbo-original-best:glow-circuit": "7000", "turbo-original-stats:glow-circuit": JSON.stringify({ bestScore: 7000, plays: 1, wins: 0 }) }));
    }, fixtureId);
    await gotoArcade(page);
    const fixtureCompleted = await page.locator('#tg-arcade-body > [data-arcade-section="completed"] .tg-arcade-complete-row').allInnerTexts();
    const fixtureUnfinished = await page.locator('#tg-arcade-body > [data-arcade-section="unfinished"] .tg-arcade-game-row').allInnerTexts();
    const fixtureScores = await sectionText(page, "highScores");
    check("Completed games lists a game only from an explicit completion achievement and removes it from unfinished", fixtureCompleted.length === 1 && /Sky Courier/.test(fixtureCompleted[0]) && /\d+\/\d+\/\d+/.test(fixtureCompleted[0])
      && fixtureUnfinished.length === 1 && /Glow Circuit/.test(fixtureUnfinished[0]), { completed: fixtureCompleted, unfinished: fixtureUnfinished });
    check("High scores from saves show both games with their stored best scores", /Sky Courier/.test(fixtureScores) && /1,?200/.test(fixtureScores) && /Glow Circuit/.test(fixtureScores) && /7,?000/.test(fixtureScores), fixtureScores.slice(0, 160));
    await page.locator("#tg-arcade-edit-toggle").click();
    await page.locator('[aria-label="Delete profile Fixture"]').click();
    await page.waitForTimeout(180);
    await waitForReload(page, () => page.locator('[aria-label="Confirm delete profile Fixture"]').click());
    check("The test fixture profile is removed and only the two real profiles remain", (await registry(page)).profiles.map(profile => profile.name).sort().join(",") === "Player One,Rival" && /^Player One · Level \d+$/.test((await page.locator("#tg-arcade-hero-name").textContent()) || ""), (await registry(page)).profiles.map(profile => profile.name));

    // ------------------------------------------------------------------ 10. Mobile layout, no horizontal overflow
    for (const [width, height] of [[390, 844], [320, 700]]) {
      await page.setViewportSize({ width, height });
      await gotoArcade(page);
      const mobile = await page.evaluate(() => {
        const dialog = document.querySelector("#tg-arcade-dialog");
        const body = dialog.querySelector(".tg-sheet-body");
        const close = dialog.querySelector("[data-tg-close]");
        const dr = dialog.getBoundingClientRect();
        const cr = close.getBoundingClientRect();
        const sections = [...body.querySelectorAll(":scope > [data-arcade-section]")];
        const outside = sections.filter(node => { const r = node.getBoundingClientRect(); return r.left < dr.left - 1 || r.right > dr.right + 1; }).length;
        body.scrollTop = body.scrollHeight;
        return {
          docOverflow: document.documentElement.scrollWidth - window.innerWidth,
          bodyOverflow: body.scrollWidth - body.clientWidth,
          dialogWidth: Math.round(dr.width), dialogInside: dr.left >= -1 && dr.right <= window.innerWidth + 1,
          closeSize: [Math.round(cr.width), Math.round(cr.height)],
          sections: sections.length, outside,
          scrolled: body.scrollTop > 0,
          heroVisible: document.querySelector("#tg-arcade-hero-name")?.textContent || ""
        };
      });
      check(`At ${width}px the dashboard has no horizontal overflow, fits inside the dialog and keeps a 44px close target`, mobile.docOverflow <= 1 && mobile.bodyOverflow <= 1 && mobile.dialogInside
        && mobile.closeSize[0] >= 44 && mobile.closeSize[1] >= 44 && mobile.sections >= 16 && mobile.outside === 0 && mobile.scrolled && /Player One · Level \d+/.test(mobile.heroVisible), mobile);
    }

    check("No page errors occurred during the My Arcade journeys", pageErrors.length === 0, pageErrors.slice(0, 3));
    report.passed = report.issues.length === 0;
  } catch (error) {
    report.issues.push(String(error && error.stack || error).slice(0, 1600));
    report.pageErrors = pageErrors.slice(0, 8);
    console.error(error);
  }
  await context.close();
  await browser.close();
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`${passed}/${report.checks.length} checks passed${report.passed ? "" : " — FAILED"}`);
  if (!report.passed) console.log(report.issues.join("\n"));
  process.exit(report.passed ? 0 : 1);
})();
