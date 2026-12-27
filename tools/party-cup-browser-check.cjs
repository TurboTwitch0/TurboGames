/* Real-browser regression checks for TurboGames Party Cup.
   Covers the setup → pass → game bridge → round → podium journey, history,
   playlists, rematches, persistence, invalid storage and 390/320px layouts. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const core = require("../party-core.js");

const site = process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/";
const partyUrl = new URL("party.html", site).href;
const reportPath = process.env.TURBO_REPORT_PATH || path.join(__dirname, "../reports/party-cup-browser-check.json");
const report = { passed: false, url: partyUrl, checks: [], errors: [], screenshots: [] };

function check(name, condition, detail = "") {
  report.checks.push({ name, pass: Boolean(condition), detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  if (!condition) throw new Error(`CHECK FAILED: ${name}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  console.log(`PASS ${name}`);
}
function makePlayers() {
  return [
    { id: "p-alex", name: "ALEX", avatar: core.AVATARS[0], color: core.COLORS[0] },
    { id: "p-sam", name: "Sam", avatar: core.AVATARS[1], color: core.COLORS[1] }
  ];
}
function passState(players = makePlayers()) {
  return core.createTournament({
    players, roundsCount: 3, games: core.GAME_IDS.slice(0, 3), playlist: core.GAME_IDS.slice(), randomGames: false, now: 1000
  });
}
function completedCup(players = makePlayers()) {
  const state = core.createTournament({
    players, roundsCount: 3, games: core.GAME_IDS.slice(0, 3), playlist: core.GAME_IDS.slice(), randomGames: false, now: 1000
  });
  const scores = [[120, 60], [80, 140], [150, 90]];
  for (let r = 0; r < 3; r += 1) {
    for (let t = 0; t < players.length; t += 1) {
      const player = core.currentPlayer(state);
      const token = core.makeToken();
      core.beginAttempt(state, token);
      const index = players.findIndex(entry => entry.id === player.id);
      core.acceptResult(state, { token, gameId: state.games[r], score: scores[r][Math.min(index, 1)], message: "Round complete" });
      core.advanceFromResult(state);
    }
    core.advanceFromRound(state);
  }
  const record = core.createHistoryRecord(state, 5000);
  state.historyId = record.id;
  return { state, record };
}
async function seedContext(context, payload) {
  await context.addInitScript(data => {
    try {
      if (sessionStorage.getItem("__party_seeded")) return;
      for (const [key, value] of Object.entries(data)) localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
      sessionStorage.setItem("__party_seeded", "1");
    } catch {}
  }, payload);
}
async function openParty(page, context) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(partyUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.getElementById("screen-landing")?.hidden, null, { timeout: 12000 });
  return errors;
}
async function finishTurn(page) {
  await page.waitForSelector("#pass-start-btn", { timeout: 6000 });
  const expectedName = await page.locator("#pass-player-name").innerText();
  await page.click("#pass-start-btn");
  await page.waitForSelector("#party-game-frame", { timeout: 6000 });
  const handle = await page.waitForSelector("#party-game-frame");
  const frame = await handle.contentFrame();
  await page.waitForFunction(() => document.getElementById("play-loading")?.hidden === true, null, { timeout: 15000, polling: 150 });
  const frameInfo = await frame.evaluate(() => ({ title: document.title, search: location.search, text: document.body.innerText.slice(0, 120) }));
  await page.click("#play-finish-btn");
  await page.waitForSelector("#party-dialog[open]");
  await page.click("#party-dialog-confirm");
  await page.waitForSelector("#result-continue-btn", { timeout: 8000 });
  return { expectedName, frameInfo, score: await page.locator("#result-score").innerText(), nextLabel: await page.locator("#result-continue-btn").innerText() };
}

(async () => {
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(site).hostname), "Party Cup browser check is local only");
  const browser = await chromium.launch({ executablePath: process.env.TURBO_CHROMIUM || "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    /* ---------- Desktop setup, validation, playlists and persistence ---------- */
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    const page = await desktop.newPage();
    const desktopErrors = await openParty(page, desktop);
    check("Party Cup landing renders without page errors", desktopErrors.length === 0 && await page.locator(".player-row").count() === 2, desktopErrors);

    // Empty history and its setup shortcut.
    await page.click("#party-history-btn");
    await page.waitForSelector("#history-title");
    check("Empty history has clear copy and a back label", /No finished cups yet/.test(await page.locator("#screen-history").innerText()) && await page.locator("#history-btn-label").innerText() === "Back" && await page.locator("#history-count").isHidden());
    await page.click("#history-setup-btn");
    await page.waitForTimeout(250);
    check("Empty history Set up a cup button reaches the player form", await page.locator("#screen-landing").isVisible() && await page.evaluate(() => document.activeElement?.classList.contains("name-input")));

    // Duplicate and empty names.
    const names = page.locator(".name-input");
    await names.nth(0).fill("ALEX");
    await names.nth(1).fill("alex");
    assert.match(await page.locator("#setup-status").innerText(), /different/);
    assert.equal(await page.locator("#start-cup-btn").isDisabled(), true);
    assert.equal(await names.nth(0).getAttribute("aria-invalid"), "true");
    await names.nth(1).fill("   ");
    assert.match(await page.locator("#setup-status").innerText(), /Player 2 needs a name/);
    assert.equal(await page.locator("#start-cup-btn").isDisabled(), true);
    await names.nth(1).fill("Sam");
    assert.match(await page.locator("#setup-status").innerText(), /Ready: 2 players · 3 rounds · 6 turns/);
    check("Invalid names block the start button and show helpful errors", true);

    // Player count limits, avatars, colors and focus retention.
    for (let i = 0; i < 6; i += 1) { await page.click("#add-player-count"); await page.waitForTimeout(30); }
    check("Player count stops at 8 and moves focus to the enabled Remove stepper", await page.locator(".player-row").count() === 8 && await page.locator("#add-player-count").isDisabled() && await page.evaluate(() => document.activeElement?.id) === "remove-player-count");
    while (await page.locator(".player-row").count() > 2) { await page.locator(".icon-remove").last().click(); await page.waitForTimeout(30); }
    check("Player count stops at 2 and disables Remove", await page.locator(".player-row").count() === 2 && await page.locator(".icon-remove").first().isDisabled());
    await page.locator(".avatar-btn").first().click();
    await page.waitForSelector(".avatar-panel");
    const picker = await page.evaluate(() => ({
      choices: document.querySelectorAll(".avatar-choice").length,
      disabled: document.querySelectorAll(".avatar-choice:disabled").length,
      focusInside: Boolean(document.activeElement?.closest(".avatar-panel")),
      note: document.querySelector(".avatar-panel-note")?.textContent
    }));
    check("Avatar picker opens with its own note, focus and a used-avatar guard", picker.choices === 16 && picker.disabled >= 1 && picker.focusInside && /Choose an avatar for ALEX/.test(picker.note), picker);
    await page.locator(".avatar-choice").filter({ has: page.locator(".avatar-glyph") }).nth(2).click();
    await page.waitForTimeout(100);
    const picked = await page.evaluate(() => ({ label: document.querySelector(".avatar-btn").getAttribute("aria-label"), focusBack: document.activeElement?.hasAttribute("data-avatar-btn"), expanded: document.querySelector(".avatar-btn").getAttribute("aria-expanded") }));
    check("Choosing an avatar updates the label, closes the picker and returns focus", /Frog/.test(picked.label) && picked.focusBack === true && picked.expanded === "false", picked);
    await page.locator(".player-row").first().locator(".swatch").nth(2).click();
    await page.waitForTimeout(80);
    check("Color change persists and keeps keyboard focus on the chosen swatch", await page.locator(".player-row").first().locator(".swatch").nth(2).getAttribute("aria-pressed") === "true" && (await page.evaluate(() => document.activeElement?.dataset.focusKey || "")).includes(":2"));

    // Round options, playlist minimums and shuffle errors.
    await page.locator(".seg-btn").filter({ hasText: "5 rounds" }).click();
    await page.waitForTimeout(80);
    check("Five-round format is available and keeps focus on its button", /Ready: 2 players · 5 rounds · 10 turns/.test(await page.locator("#setup-status").innerText()) && (await page.evaluate(() => document.activeElement?.dataset.focusKey)) === "rounds:5");
    for (const id of ["bowling", "penalty-kick", "bullseye-archery", "mini-putt"]) { await page.locator(`.playlist-game[data-game="${id}"]`).click(); await page.waitForTimeout(30); }
    const playlistError = await page.locator("#setup-status").innerText();
    assert.match(playlistError, /Pick at least 5 playlist games for 5 rounds/);
    assert.equal(await page.locator("#start-cup-btn").isDisabled(), true);
    await page.click("#randomize-games-btn");
    await page.waitForTimeout(80);
    assert.match(await page.locator("#party-toast").innerText(), /Pick at least 5 games for your playlist first/);
    check("Too few playlist games explain the problem and block Start and Shuffle", true);
    for (const id of ["bowling", "penalty-kick", "bullseye-archery", "mini-putt"]) { await page.locator(`.playlist-game[data-game="${id}"]`).click(); await page.waitForTimeout(30); }
    await page.locator(".seg-btn").filter({ hasText: "3 rounds" }).click();
    await page.waitForTimeout(80);
    check("Restoring playlist games makes the cup ready again", /Ready: 2 players · 3 rounds/.test(await page.locator("#setup-status").innerText()) && !(await page.locator("#start-cup-btn").isDisabled()));

    // Saved playlists: empty name, draft retention, save/load/delete confirmation.
    await page.click("#save-playlist-btn");
    await page.waitForTimeout(80);
    assert.match(await page.locator("#party-toast").innerText(), /Give the playlist a name first/);
    await page.fill("#playlist-name-input", "Friday Cup");
    await page.locator('.playlist-game[data-game="darts-3000"]').click();
    await page.waitForTimeout(80);
    const draftKept = await page.inputValue("#playlist-name-input");
    await page.locator('.playlist-game[data-game="darts-3000"]').click();
    await page.waitForTimeout(80);
    await page.click("#save-playlist-btn");
    await page.waitForTimeout(100);
    check("Playlist draft survives re-render and Save resets the input", draftKept === "Friday Cup" && await page.inputValue("#playlist-name-input") === "" && await page.locator(".playlist-chip").count() === 1 && await page.evaluate(() => document.activeElement?.id) === "playlist-name-input");
    await page.locator(".playlist-chip-load").click();
    await page.waitForTimeout(80);
    check("Loading a saved playlist restores all games and its name", /Loaded playlist "Friday Cup"/.test(await page.locator("#party-toast").innerText()) && await page.inputValue("#playlist-name-input") === "Friday Cup" && /6 of 6 selected/.test(await page.locator("#playlist-count").innerText()));
    await page.locator(".playlist-chip-delete").click();
    await page.waitForSelector("#party-dialog[open]");
    assert.match(await page.locator("#party-dialog").innerText(), /Delete this playlist/);
    await page.locator("#party-dialog .party-btn.ghost").click();
    await page.waitForTimeout(100);
    assert.equal(await page.locator(".playlist-chip").count(), 1);
    await page.locator(".playlist-chip-delete").click();
    await page.waitForSelector("#party-dialog[open]");
    await page.click("#party-dialog-confirm");
    await page.waitForTimeout(100);
    check("Deleting a playlist asks first and moves focus to Save playlist", await page.locator(".playlist-chip").count() === 0 && await page.evaluate(() => document.activeElement?.id) === "save-playlist-btn");

    // Sound preference and reload persistence.
    await page.click("#party-sound-btn");
    await page.waitForTimeout(60);
    assert.equal(await page.locator("#party-sound-btn").innerText(), "Sound off");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !document.getElementById("screen-landing")?.hidden);
    const afterReload = await page.evaluate(() => ({
      names: [...document.querySelectorAll(".name-input")].map(input => input.value),
      sound: document.getElementById("party-sound-btn").textContent,
      stored: JSON.parse(localStorage.getItem("turbogames:party:prefs")),
      players: document.querySelectorAll(".player-row").length
    }));
    check("Setup names, player count and sound preference survive reload", JSON.stringify(afterReload.names) === JSON.stringify(["ALEX", "Sam"]) && afterReload.sound === "Sound off" && afterReload.stored.sound === false && afterReload.players === 2, afterReload);
    await page.click("#party-sound-btn");

    // Start, save & exit, reload, resume.
    await page.click("#start-cup-btn");
    await page.waitForSelector("#pass-start-btn");
    await page.waitForTimeout(120);
    check("Starting a cup opens the pass screen for Player 1", await page.locator("#pass-player-name").innerText() === "ALEX" && await page.evaluate(() => document.activeElement?.id) === "pass-start-btn");
    await page.click("#stage-exit-btn");
    await page.waitForTimeout(150);
    check("Save & exit shows the saved cup banner on the landing screen", /SAVED CUP IN PROGRESS/.test(await page.locator("#party-resume").innerText()) && /Resume round 1 of 3/.test(await page.locator("#party-resume").innerText()));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !document.getElementById("screen-landing")?.hidden);
    check("Saved cup banner survives reload", await page.locator("#party-resume").count() === 1 && /Resume tournament/.test(await page.locator("#resume-cup-btn").innerText()));
    await page.click("#resume-cup-btn");
    await page.waitForSelector("#pass-start-btn");

    // Exit confirmation while a game is running.
    await page.click("#pass-start-btn");
    await page.waitForSelector("#party-game-frame", { timeout: 6000 });
    await page.waitForFunction(() => document.getElementById("play-loading")?.hidden === true, null, { timeout: 15000, polling: 150 });
    await page.click("#play-exit-btn");
    await page.waitForSelector("#party-dialog[open]");
    assert.match(await page.locator("#party-dialog").innerText(), /Exit this attempt\?/);
    await page.locator("#party-dialog .party-btn.ghost").click();
    await page.waitForTimeout(120);
    assert.equal(await page.locator("#party-game-frame").count(), 1);
    await page.click("#play-exit-btn");
    await page.waitForSelector("#party-dialog[open]");
    await page.click("#party-dialog-confirm");
    await page.waitForTimeout(150);
    check("Leaving a running game asks first; Keep playing keeps it and Exit saves the cup", await page.locator("#screen-landing").isVisible() && /Resume round 1 of 3/.test(await page.locator("#party-resume").innerText()));
    await page.click("#resume-cup-btn");
    await page.waitForSelector("#pass-start-btn");

    // Finish the three-round cup through the real game bridge.
    const turns = [];
    for (let round = 0; round < 3; round += 1) {
      for (let turn = 0; turn < 2; turn += 1) {
        const result = await finishTurn(page);
        turns.push(result);
        assert.ok(result.frameInfo.search.includes("tgParty=") && result.frameInfo.search.includes("tgMode=") && result.frameInfo.search.includes("tgPlayer="), "game URL carries party parameters");
        const last = turn === 1;
        assert.equal(result.nextLabel, last ? "See round results" : "Continue");
        await page.click("#result-continue-btn");
        await page.waitForTimeout(180);
      }
      await page.waitForSelector("#round-next-btn");
      assert.match(await page.locator(".round-winner").innerText(), /Round winners: ALEX & Sam/);
      await page.click("#round-next-btn");
      await page.waitForTimeout(220);
    }
    await page.waitForSelector("#podium-title");
    check("Game bridge starts every turn with the right player and finishes the cup", turns.length === 6 && turns[0].expectedName === "ALEX" && turns[1].expectedName === "Sam" && turns[0].score === "0" && /Penalty Kick|Darts 3000|Mini Putt|Hoops Shot|Ten Pin Bowling|Bullseye Archery/.test(turns[0].frameInfo.title), turns.map(item => `${item.expectedName}:${item.score}`));
    check("Tied cup crowns shared champions and saves one history record", /ALEX & Sam share the Party Cup/.test(await page.locator("#podium-title").innerText()) && await page.locator("#history-count").innerText() === "1");
    await page.screenshot({ path: "out/party-browser-podium.png", fullPage: true });

    // History from the podium returns to the podium.
    await page.click("#party-history-btn");
    await page.waitForSelector("#history-title");
    assert.equal(await page.locator("#history-btn-label").innerText(), "Back to cup");
    assert.equal(await page.locator("#history-back-btn").count(), 0);
    await page.locator(".history-details summary").first().click();
    assert.equal(await page.locator(".history-table tbody tr").count(), 2);
    check("History shows the full results and the header has a single clear back control", await page.locator("#history-btn-label").innerText() === "Back to cup" && await page.locator(".history-table tbody tr").count() === 2);
    await page.click("#party-history-btn");
    await page.waitForSelector("#podium-title");
    check("Back to cup from History returns to the finished podium", await page.locator("#screen-podium").isVisible() && !(await page.locator("#screen-landing").isVisible()));

    // Rematch same games from the tied podium.
    const podiumGames = await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:party:active")).games);
    const podiumButtons = await page.locator(".podium-actions button").allInnerTexts();
    assert.deepEqual(podiumButtons, ["Rematch · new games", "Rematch · same games", "Change setup"]);
    await page.click("#rematch-new-btn");
    await page.waitForTimeout(180);
    const rematchSame = await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:party:active")));
    check("Rematch same games keeps the games, resets progress and explains itself", JSON.stringify(rematchSame.games) === JSON.stringify(podiumGames) && rematchSame.phase === "pass" && rematchSame.randomGames === false && /same games/.test(await page.locator("#party-toast").innerText()), { games: rematchSame.games, randomGames: rematchSame.randomGames });
    await page.click("#stage-exit-btn");
    await page.waitForTimeout(120);
    await page.click("#discard-cup-btn");
    await page.waitForSelector("#party-dialog[open]");
    await page.click("#party-dialog-confirm");
    await page.waitForTimeout(120);
    check("Discarding a rematch keeps the finished cup in history", await page.locator("#party-resume").count() === 0 && await page.locator("#history-count").innerText() === "1");
    check("No page errors during the desktop journey", desktopErrors.length === 0, desktopErrors);
    await desktop.close();

    /* ---------- Seeded non-tied podium: rematch buttons, history deletion persistence ---------- */
    const seeded = completedCup();
    const podiumContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    await seedContext(podiumContext, { [core.KEYS.active]: seeded.state, [core.KEYS.history]: [seeded.record], [core.KEYS.setup]: { players: seeded.state.players, roundsCount: 3, playlist: seeded.state.playlist, games: seeded.state.games, randomGames: false } });
    const podiumPage = await podiumContext.newPage();
    const podiumErrors = await openParty(podiumPage, podiumContext);
    assert.match(await podiumPage.locator("#party-resume").innerText(), /Your cup is finished/);
    await podiumPage.click("#resume-cup-btn");
    await podiumPage.waitForSelector("#podium-title");
    const podiumInfo = await podiumPage.evaluate(() => ({
      title: document.getElementById("podium-title").textContent,
      steps: [...document.querySelectorAll(".podium-step")].map(node => node.dataset.place),
      rows: [...document.querySelectorAll(".final-table tbody tr")].map(row => row.innerText.replace(/\s+/g, " ").trim()),
      buttons: [...document.querySelectorAll(".podium-actions button")].map(button => button.textContent)
    }));
    check("Non-tied podium shows the champion, 2nd place and Cup points", podiumInfo.title === "ALEX wins the Party Cup!" && JSON.stringify(podiumInfo.steps) === JSON.stringify(["2", "1"]) && podiumInfo.rows.some(row => /ALEX/.test(row) && /27/.test(row)) && podiumInfo.rows.some(row => /Sam/.test(row) && /24/.test(row)), podiumInfo);
    check("With shuffle off, the two rematch buttons keep distinct labels", JSON.stringify(podiumInfo.buttons) === JSON.stringify(["Rematch · same games", "Rematch · new games", "Change setup"]), podiumInfo.buttons);
    await podiumPage.click("#rematch-btn");
    await podiumPage.waitForTimeout(150);
    let active = await podiumPage.evaluate(() => JSON.parse(localStorage.getItem("turbogames:party:active")));
    check("Primary rematch honors the saved shuffle setting without duplicating the second button", JSON.stringify(active.games) === JSON.stringify(seeded.state.games) && active.randomGames === false && /same games/.test(await podiumPage.locator("#party-toast").innerText()));

    // Put the finished podium back, reload, and use the other rematch button.
    await podiumPage.evaluate(({ state, record, keys }) => {
      localStorage.setItem(keys.active, JSON.stringify(state));
      localStorage.setItem(keys.history, JSON.stringify([record]));
    }, { state: seeded.state, record: seeded.record, keys: core.KEYS });
    await podiumPage.reload({ waitUntil: "domcontentloaded" });
    await podiumPage.waitForFunction(() => !document.getElementById("screen-landing")?.hidden);
    await podiumPage.click("#resume-cup-btn");
    await podiumPage.waitForSelector("#podium-title");
    await podiumPage.click("#rematch-new-btn");
    await podiumPage.waitForTimeout(200);
    active = await podiumPage.evaluate(() => JSON.parse(localStorage.getItem("turbogames:party:active")));
    check("Rematch with new games starts a fresh valid cup from the playlist", active.phase === "pass" && active.randomGames === true && active.games.length === 3 && new Set(active.games).size === 3 && active.games.every(id => core.GAME_IDS.includes(id)), { games: active.games, randomGames: active.randomGames });
    check("No page errors during seeded podium and rematch checks", podiumErrors.length === 0, podiumErrors);
    await podiumContext.close();

    // Delete the finished cup from history, then verify it does not come back.
    const deleteCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    const deleteSeed = completedCup();
    await seedContext(deleteCtx, { [core.KEYS.active]: deleteSeed.state, [core.KEYS.history]: [deleteSeed.record] });
    const deletePage = await deleteCtx.newPage();
    const deleteErrors = await openParty(deletePage, deleteCtx);
    await deletePage.click("#resume-cup-btn");
    await deletePage.waitForSelector("#podium-title");
    await deletePage.click("#party-history-btn");
    await deletePage.waitForSelector(".history-card");
    await deletePage.locator(".history-card .party-btn.ghost").click();
    await deletePage.waitForSelector("#party-dialog[open]");
    assert.match(await deletePage.locator("#party-dialog").innerText(), /Remove this cup from history/);
    await deletePage.locator("#party-dialog .party-btn.ghost").click();
    await deletePage.waitForTimeout(80);
    assert.equal(await deletePage.locator(".history-card").count(), 1);
    await deletePage.locator(".history-card .party-btn.ghost").click();
    await deletePage.waitForSelector("#party-dialog[open]");
    await deletePage.click("#party-dialog-confirm");
    await deletePage.waitForTimeout(150);
    assert.equal(await deletePage.locator(".history-empty").count(), 1);
    await deletePage.click("#party-history-btn");
    await deletePage.waitForTimeout(150);
    const afterDelete = await deletePage.evaluate(() => ({ history: JSON.parse(localStorage.getItem("turbogames:party:history")), active: JSON.parse(localStorage.getItem("turbogames:party:active")) }));
    check("Deleting a finished cup asks first, empties history and preserves the active podium", afterDelete.history.length === 0 && afterDelete.active && afterDelete.active.phase === "podium" && afterDelete.active.historyId === "removed" && await deletePage.locator("#screen-podium").isVisible(), afterDelete.active && { phase: afterDelete.active.phase, historyId: afterDelete.active.historyId });
    await deletePage.reload({ waitUntil: "domcontentloaded" });
    await deletePage.waitForFunction(() => !document.getElementById("screen-landing")?.hidden);
    await deletePage.click("#resume-cup-btn");
    await deletePage.waitForSelector("#podium-title");
    await deletePage.waitForTimeout(150);
    const afterDeleteReload = await deletePage.evaluate(() => JSON.parse(localStorage.getItem("turbogames:party:history")));
    check("A deleted cup is not added back to history when the podium reloads", afterDeleteReload.length === 0 && await deletePage.locator("#history-count").innerText() === "0" && await deletePage.locator("#podium-title").isVisible());
    check("No page errors during history deletion checks", deleteErrors.length === 0, deleteErrors);
    await deleteCtx.close();

    /* ---------- Invalid and corrupt storage ---------- */
    const corruptContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await seedContext(corruptContext, {
      [core.KEYS.active]: JSON.stringify({ schema: 99, players: [], phase: "playing" }),
      [core.KEYS.history]: JSON.stringify([{ junk: true }, null, { schema: 7 }]),
      [core.KEYS.playlists]: JSON.stringify([{ name: "", games: [] }, { name: "x", games: ["not-a-game"] }]),
      [core.KEYS.setup]: JSON.stringify({ players: [{ name: "Solo" }], roundsCount: 99, playlist: ["bad"], games: ["bad"], randomGames: "yes" }),
      [core.KEYS.prefs]: JSON.stringify({ sound: false })
    });
    const corruptPage = await corruptContext.newPage();
    const corruptErrors = await openParty(corruptPage, corruptContext);
    const corruptState = await corruptPage.evaluate(() => ({
      players: [...document.querySelectorAll(".name-input")].map(input => input.value),
      rounds: document.querySelector(".seg-btn.is-active")?.textContent,
      playlist: document.getElementById("playlist-count")?.textContent,
      sound: document.getElementById("party-sound-btn")?.textContent,
      status: document.getElementById("setup-status")?.textContent,
      banner: Boolean(document.getElementById("party-resume"))
    }));
    await corruptPage.click("#party-history-btn");
    await corruptPage.waitForSelector("#history-title");
    check("Corrupt saved data falls back safely to defaults without errors", corruptErrors.length === 0 && JSON.stringify(corruptState.players) === JSON.stringify(["Player 1", "Player 2"]) && corruptState.rounds === "3 rounds" && /6 of 6 selected/.test(corruptState.playlist) && corruptState.sound === "Sound off" && /Ready: 2 players/.test(corruptState.status) && !corruptState.banner && await corruptPage.locator(".history-empty").count() === 1, corruptState);
    await corruptContext.close();

    const brokenContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await seedContext(brokenContext, {
      [core.KEYS.active]: "{not json",
      [core.KEYS.history]: "[[[",
      [core.KEYS.playlists]: "null",
      [core.KEYS.setup]: "\"oops\"",
      [core.KEYS.prefs]: "42"
    });
    const brokenPage = await brokenContext.newPage();
    const brokenErrors = await openParty(brokenPage, brokenContext);
    check("Malformed JSON in storage does not crash Party Cup", brokenErrors.length === 0 && await brokenPage.locator(".player-row").count() === 2 && await brokenPage.locator("#history-count").innerText() === "0");
    await brokenContext.close();

    /* ---------- Mobile layouts and touch journey at 390px and 320px ---------- */
    for (const [width, height] of [[390, 844], [320, 568]]) {
      const pass = passState();
      const mobile = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
      await seedContext(mobile, { [core.KEYS.active]: pass, [core.KEYS.setup]: { players: pass.players, roundsCount: 3, playlist: pass.playlist, games: pass.games, randomGames: false }, [core.KEYS.playlists]: [{ id: "list-friday", name: "Friday Cup", games: ["darts-3000", "bowling", "mini-putt"], createdAt: 1 }] });
      const mobilePage = await mobile.newPage();
      const mobileErrors = await openParty(mobilePage, mobile);
      const landing = await mobilePage.evaluate(() => {
        const row = document.querySelector(".player-row");
        const box = node => { const rect = node.getBoundingClientRect(); return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) }; };
        const swatches = [...row.querySelectorAll(".swatch")].map(node => box(node));
        const tops = swatches.map(item => item.y).sort((a, b) => a - b);
        const top = node => Math.round(node.getBoundingClientRect().top);
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          rowHeight: Math.round(row.getBoundingClientRect().height),
          swatchRows: tops.reduce((rows, y, index) => (index === 0 || y - tops[index - 1] > 8 ? rows + 1 : rows), 0),
          swatchMinWidth: Math.min(...swatches.map(item => item.w)),
          swatchMinHeight: Math.min(...swatches.map(item => item.h)),
          aligned: Math.abs(top(row.querySelector(".name-input")) - top(row.querySelector(".avatar-btn"))) <= 4 && Math.abs(top(row.querySelector(".name-input")) - top(row.querySelector(".icon-remove"))) <= 4,
          brand: document.querySelector(".party-brand-copy strong")?.textContent,
          brandVisible: document.querySelector(".party-brand-copy strong")?.getClientRects().length > 0,
          topButtons: [...document.querySelectorAll(".party-top-actions .party-btn")].map(box),
          chipButtons: [...document.querySelectorAll(".playlist-chip button")].map(node => ({ ...box(node), label: node.getAttribute("aria-label") || node.textContent })),
          resumeButton: box(document.getElementById("resume-cup-btn"))
        };
      });
      check(`${width}px landing fits without horizontal scroll`, landing.scrollWidth <= landing.innerWidth && landing.topButtons.every(item => item.x >= 0 && item.x + item.w <= width) && landing.resumeButton.h >= 44, landing);
      check(`${width}px player row is compact and all eight color swatches keep 44px targets`, landing.rowHeight <= 175 && landing.swatchRows === 2 && landing.swatchMinWidth >= 44 && landing.swatchMinHeight >= 44 && landing.aligned, landing);
      check(`${width}px header keeps the TurboGames brand name visible`, landing.brandVisible && landing.brand === "TurboGames", { brand: landing.brand });
      check(`${width}px saved playlist controls keep 44px targets`, landing.chipButtons.length === 2 && landing.chipButtons.every(item => item.w >= 44 && item.h >= 44 && item.x >= 0 && item.x + item.w <= width), landing.chipButtons);
      await mobilePage.screenshot({ path: `out/party-browser-landing-${width}.png`, fullPage: false });

      // Pass screen and live mobile play.
      await mobilePage.tap("#resume-cup-btn");
      await mobilePage.waitForSelector("#pass-start-btn");
      const passMetrics = await mobilePage.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        startHeight: Math.round(document.getElementById("pass-start-btn").getBoundingClientRect().height),
        name: document.getElementById("pass-player-name")?.textContent
      }));
      check(`${width}px pass screen fits and keeps a large Start target`, passMetrics.width <= width && passMetrics.startHeight >= 58 && passMetrics.name === "ALEX", passMetrics);
      if (width === 390) await mobilePage.screenshot({ path: "out/party-browser-pass-390.png", fullPage: false });

      await mobilePage.tap("#pass-start-btn");
      await mobilePage.waitForSelector("#party-game-frame");
      await mobilePage.waitForFunction(() => document.getElementById("play-loading")?.hidden === true, null, { timeout: 15000, polling: 150 });
      await mobilePage.waitForTimeout(120);
      const playing = await mobilePage.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        frame: (() => { const rect = document.querySelector(".play-frame-wrap").getBoundingClientRect(); return { w: Math.round(rect.width), h: Math.round(rect.height), right: Math.round(rect.right) }; })(),
        buttons: [...document.querySelectorAll(".play-actions button")].map(button => ({ text: button.textContent.trim(), h: Math.round(button.getBoundingClientRect().height) })),
        compactBoard: Boolean(document.querySelector(".compact-board")?.getClientRects().length)
      }));
      check(`${width}px live game layout fits with finger-sized controls`, playing.width <= width && playing.frame.right <= width && playing.frame.h >= 280 && playing.buttons.every(button => button.h >= 44) && playing.compactBoard, playing);
      if (width === 390) await mobilePage.screenshot({ path: "out/party-browser-playing-390.png", fullPage: false });
      await mobilePage.tap("#play-finish-btn");
      await mobilePage.waitForSelector("#party-dialog[open]");
      await mobilePage.tap("#party-dialog-confirm");
      await mobilePage.waitForSelector("#result-continue-btn", { timeout: 8000 });
      const result = await mobilePage.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        score: document.getElementById("result-score")?.textContent,
        buttonHeight: Math.round(document.getElementById("result-continue-btn").getBoundingClientRect().height)
      }));
      check(`${width}px result screen fits after a real game turn`, result.width <= width && result.score === "0" && result.buttonHeight >= 58, result);
      await mobilePage.tap("#result-continue-btn");
      await mobilePage.waitForSelector("#pass-start-btn");
      check(`${width}px next player pass screen is ready with no errors`, await mobilePage.locator("#pass-player-name").innerText() === "Sam" && mobileErrors.length === 0, mobileErrors);
      await mobile.close();

      // Mobile podium and history with a seeded finished cup.
      const finished = completedCup();
      const finishCtx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: "reduce" });
      await seedContext(finishCtx, { [core.KEYS.active]: finished.state, [core.KEYS.history]: [finished.record] });
      const finishPage = await finishCtx.newPage();
      const finishErrors = await openParty(finishPage, finishCtx);
      await finishPage.tap("#resume-cup-btn");
      await finishPage.waitForSelector("#podium-title");
      await finishPage.waitForTimeout(200);
      const podium = await finishPage.evaluate(() => {
        const tableScroll = document.querySelector(".final-section .table-scroll");
        const buttons = [...document.querySelectorAll(".podium-actions button")].map(button => { const rect = button.getBoundingClientRect(); return { text: button.textContent, h: Math.round(rect.height), right: Math.round(rect.right) }; });
        return {
          width: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          tableScrollWidth: tableScroll?.scrollWidth,
          tableClientWidth: tableScroll?.clientWidth,
          headerCells: [...document.querySelectorAll(".final-table thead th")].map(cell => cell.textContent),
          lastColumnVisible: (() => { const cell = document.querySelector(".final-table tbody tr td:last-child"); const rect = cell.getBoundingClientRect(); return rect.right <= window.innerWidth && rect.width > 0; })(),
          buttons
        };
      });
      check(`${width}px podium fits and shows Cup points without sideways scrolling`, podium.width <= width && podium.tableScrollWidth <= podium.tableClientWidth + 1 && podium.lastColumnVisible && podium.buttons.every(button => button.h >= 44 && button.right <= width), podium);
      await finishPage.screenshot({ path: `out/party-browser-podium-${width}.png`, fullPage: true });
      await finishPage.tap("#party-history-btn");
      await finishPage.waitForSelector(".history-card");
      const history = await finishPage.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        chips: document.querySelectorAll(".history-card .avatar-chip").length,
        deleteHeight: Math.round(document.querySelector(".history-card .party-btn").getBoundingClientRect().height),
        back: document.getElementById("history-btn-label").textContent
      }));
      check(`${width}px history fits with avatar chips and a clear Back to cup control`, history.width <= width && history.chips >= 1 && history.deleteHeight >= 44 && history.back === "Back to cup", history);
      check(`${width}px mobile podium/history has no page errors`, finishErrors.length === 0, finishErrors);
      await finishCtx.close();
    }
    report.passed = true;
  } catch (error) {
    report.error = error.stack || String(error);
    console.error("FAILED:", error.stack || error);
  } finally {
    await browser.close();
    try { fs.mkdirSync(path.dirname(reportPath), { recursive: true }); fs.writeFileSync(reportPath, JSON.stringify(report, null, 2)); } catch {}
    console.log(`CHECKS ${report.checks.filter(item => item.pass).length}/${report.checks.length}`);
    console.log(`REPORT ${reportPath}`);
  }
  if (!report.passed) process.exit(1);
})();
