/* Integration check for the ten new arcade originals.
   Covers catalog entries and covers, real catalog launch, instructions,
   sound and music settings, pause and restart, keyboard and touch play,
   saved preferences and progress, Arcade Passport delivery, small screens,
   page errors and remote requests.
   Usage: source out/browser-env.sh; node tools/new-arcade-games-check.cjs */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const site = new URL(process.env.TURBO_TEST_URL || "http://127.0.0.1:8002/");
const reportPath = process.env.TURBO_REPORT_PATH || path.join(__dirname, "..", "out", "new-arcade-games-check.json");
const chromiumPath = process.env.TURBO_CHROMIUM || process.env.CHROME_EXE || "/usr/bin/chromium";

const GAMES = [
  ["neon-drift-championship", "Neon Drift Championship"],
  ["sky-courier", "Sky Courier"],
  ["tower-fortress", "Tower Fortress"],
  ["island-architect", "Island Architect"],
  ["gravity-switch", "Gravity Switch"],
  ["circuit-builder", "Circuit Builder"],
  ["turbo-table-tennis", "Turbo Table Tennis"],
  ["space-salvage", "Space Salvage"],
  ["dungeon-forge", "Dungeon Forge"],
  ["turbo-arena", "Turbo Arena"]
];
const IDS = GAMES.map(([id]) => id);
const NEW_ACHIEVEMENTS = [
  "neon-drift-finish", "sky-courier-land", "tower-fortress-clear", "island-architect-grow",
  "gravity-switch-flip", "circuit-builder-bright", "table-tennis-win", "space-salvage-bank",
  "dungeon-forge-boss", "turbo-arena-win"
];
const SIZES = [[390, 844], [844, 390], [320, 568], [568, 320]];

const report = { passed: false, site: site.href, generatedAt: new Date().toISOString(), checks: [], issues: [] };
let passed = 0;
function check(name, condition, detail = "") {
  const ok = Boolean(condition);
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  report.checks.push({ name, pass: ok, detail: text });
  if (ok) {
    passed += 1;
    console.log(`PASS ${name}${text ? ` — ${text}` : ""}`);
  } else {
    report.issues.push(`${name}${text ? ` — ${text}` : ""}`);
    console.log(`FAIL ${name}${text ? ` — ${text}` : ""}`);
  }
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function poll(fn, timeout = 4000, interval = 120) {
  const started = Date.now();
  let value = false;
  while (Date.now() - started < timeout) {
    value = await fn();
    if (value) return value;
    await sleep(interval);
  }
  return value;
}
function watch(page, errors, remote) {
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    const url = request.url();
    if (/^https?:/.test(url) && new URL(url).origin !== site.origin) remote.push(url);
  });
}
async function snapshot(frame) {
  return frame.locator("body").evaluate(() => {
    const panel = document.querySelector("#panel");
    const overlay = document.querySelector("#overlay");
    const rect = panel ? panel.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
    const actions = [...document.querySelectorAll("#actions button")].map(button => {
      const box = button.getBoundingClientRect();
      return {
        text: button.textContent.trim(), disabled: button.disabled,
        left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height
      };
    });
    return {
      headline: document.querySelector("#headline")?.textContent.trim() || "",
      kicker: document.querySelector("#kicker")?.textContent.trim() || "",
      info: document.querySelector("#info")?.textContent.trim() || "",
      overlayVisible: Boolean(overlay && !overlay.hidden),
      playing: Boolean(window.__TURBO_PERF_STATE__?.playing),
      pauseDisabled: Boolean(document.querySelector("#pause")?.disabled),
      actions,
      stats: [...document.querySelectorAll("#stats span")].map(node => node.textContent.trim()),
      viewport: { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight },
      panel: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height }
    };
  });
}
async function saveMap(page, id) {
  return page.evaluate(gameId => {
    try { return JSON.parse(localStorage.getItem("turbogames:save:" + gameId) || "null"); }
    catch { return null; }
  }, id);
}
function parseSaved(save, key) {
  if (!save || typeof save[key] !== "string") return null;
  try { return JSON.parse(save[key]); } catch { return null; }
}
async function islandState(page) {
  return parseSaved(await saveMap(page, "island-architect"), "island-architect:island-0");
}
function nearestBuildable(state) {
  if (!state || !Array.isArray(state.terrain)) return null;
  const buildings = Array.isArray(state.buildings) ? state.buildings : [];
  let best = null;
  for (let i = 0; i < state.terrain.length; i += 1) {
    const row = Math.floor(i / 9), col = i % 9;
    const terrain = state.terrain[i];
    if (buildings[i] || (terrain !== 1 && terrain !== 4)) continue;
    const distance = Math.abs(row - 4) + Math.abs(col - 4);
    if (!best || distance < best.distance) best = { index: i, row, col, distance };
  }
  return best;
}
async function moveSelection(page, target) {
  const keys = [];
  for (let i = 0; i < Math.abs(target.row - 4); i += 1) keys.push(target.row > 4 ? "ArrowDown" : "ArrowUp");
  for (let i = 0; i < Math.abs(target.col - 4); i += 1) keys.push(target.col > 4 ? "ArrowRight" : "ArrowLeft");
  for (const key of keys) await page.keyboard.press(key);
}
async function menuReady(frame) {
  await frame.locator("#headline").waitFor({ state: "visible" });
  const shot = await snapshot(frame);
  return shot.overlayVisible && shot.actions.some(button => /^Sound: /.test(button.text)) && shot.actions.some(button => /^Music: /.test(button));
}
async function toggleSetting(frame, page, kind, from, to) {
  const button = frame.getByRole("button", { name: `${kind}: ${from}`, exact: true });
  await button.click();
  await sleep(90);
  const shot = await snapshot(frame);
  return shot.actions.some(item => item.text === `${kind}: ${to}`);
}
async function openDirect(page, id) {
  await page.goto(new URL(`?play=${id}`, site).href, { waitUntil: "domcontentloaded" });
  const frame = page.frameLocator("#game-frame");
  await frame.locator("#headline").waitFor({ state: "visible" });
  return frame;
}
async function startFirst(frame) {
  const button = frame.locator("#actions button").first();
  await button.click();
  await frame.locator("#overlay").waitFor({ state: "hidden" });
  await sleep(180);
}
async function pauseRestartMenu(frame, page, title, id) {
  await frame.locator("#pause").click();
  await frame.locator("#overlay").waitFor({ state: "visible" });
  await sleep(60);
  const paused = await snapshot(frame);
  check(`${title}: pause shows Resume, Restart and Menu`,
    paused.headline === "Paused" && !paused.playing && JSON.stringify(paused.actions.map(item => item.text)) === JSON.stringify(["Resume", "Restart", "Menu"]),
    { headline: paused.headline, actions: paused.actions.map(item => item.text) });
  await frame.getByRole("button", { name: "Restart", exact: true }).click();
  await frame.locator("#overlay").waitFor({ state: "hidden" });
  await sleep(180);
  const restarted = await snapshot(frame);
  check(`${title}: restart resumes play`, restarted.playing && !restarted.overlayVisible, restarted.stats);
}
async function pauseToMenu(frame, title) {
  await frame.locator("#pause").click();
  await frame.locator("#overlay").waitFor({ state: "visible" });
  await sleep(60);
  const paused = await snapshot(frame);
  if (paused.headline !== "Paused") return paused;
  await frame.getByRole("button", { name: "Menu", exact: true }).click();
  await sleep(150);
  return snapshot(frame);
}

async function desktopJourney(browser, id, title) {
  const context = await browser.newContext({ viewport: { width: 1140, height: 814 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  const remote = [];
  watch(page, errors, remote);
  try {
    const frame = await openDirect(page, id);
    await sleep(160);
    const menu = await snapshot(frame);
    check(`${title}: catalog player shows the game menu`, menu.headline === title && menu.overlayVisible && !menu.playing, menu.headline);
    check(`${title}: menu paused state and instructions are present`,
      menu.pauseDisabled && menu.actions.length >= 3 && menu.info.length >= 30,
      { infoLength: menu.info.length, actions: menu.actions.map(item => item.text) });
    check(`${title}: sandboxed player origin`, (await frame.locator("#game").evaluate(() => self.origin)) === "null");

    const soundOff = await toggleSetting(frame, page, "Sound", "On", "Off");
    const soundOn = await toggleSetting(frame, page, "Sound", "Off", "On");
    check(`${title}: Sound setting toggles`, soundOff && soundOn);
    const musicOff = await toggleSetting(frame, page, "Music", "On", "Off");
    check(`${title}: Music setting turns off`, musicOff);
    const beforeReloadSave = await poll(async () => {
      const saved = await saveMap(page, id);
      return saved && Object.keys(saved).length > 0 ? saved : null;
    }, 2500, 150);
    check(`${title}: settings write to saved data`, Boolean(beforeReloadSave), beforeReloadSave ? Object.keys(beforeReloadSave) : null);

    await page.reload({ waitUntil: "domcontentloaded" });
    await frame.locator("#headline").waitFor({ state: "visible" });
    await sleep(150);
    const afterReload = await snapshot(frame);
    check(`${title}: Music setting persists after reload`,
      afterReload.overlayVisible && afterReload.actions.some(item => item.text === "Music: Off"),
      afterReload.actions.map(item => item.text));
    await toggleSetting(frame, page, "Music", "Off", "On");

    await startFirst(frame);
    const started = await snapshot(frame);
    check(`${title}: menu starts gameplay`, started.playing && !started.overlayVisible && !started.pauseDisabled, started.stats);
    await pauseRestartMenu(frame, page, title, id);

    let detail = "";
    let circuitDone = false;
    if (id === "neon-drift-championship") {
      await page.keyboard.down("ArrowUp");
      await sleep(1350);
      await page.keyboard.down("ArrowLeft");
      await sleep(360);
      await page.keyboard.down("Space");
      await sleep(280);
      await page.keyboard.up("Space");
      await page.keyboard.up("ArrowLeft");
      await page.keyboard.up("ArrowUp");
      const stats = (await snapshot(frame)).stats;
      const seconds = parseFloat(stats[1] || "0");
      check(`${title}: keyboard driving advances the lap timer`, seconds > 0.8, stats);
      const saved = await saveMap(page, id);
      check(`${title}: circuit choice is saved`, parseSaved(saved, "neon-drift-championship:last-circuit") !== null, saved && Object.keys(saved));
    } else if (id === "sky-courier") {
      const before = (await snapshot(frame)).stats;
      const fuelBefore = Number((before[1] || "").match(/Fuel (\d+)%/)?.[1] ?? 0);
      const distanceBefore = Number((before[2] || "").match(/DZ (\d+) m/)?.[1] ?? 0);
      await page.keyboard.down("ArrowUp");
      await sleep(650);
      await page.keyboard.up("ArrowUp");
      await sleep(80);
      await page.keyboard.down("ArrowDown");
      await sleep(300);
      await page.keyboard.up("ArrowDown");
      await sleep(120);
      const after = (await snapshot(frame)).stats;
      const fuel = Number((after[1] || "").match(/Fuel (\d+)%/)?.[1] ?? 100);
      const distance = Number((after[2] || "").match(/DZ (\d+) m/)?.[1] ?? 0);
      check(`${title}: keyboard climb and dive use fuel and move toward the strip`, fuel < fuelBefore && distance < distanceBefore, { fuelBefore, fuel, distanceBefore, distance });
      const saved = await saveMap(page, id);
      check(`${title}: contract choice is saved`, parseSaved(saved, "sky-courier:last-contract") !== null, saved && Object.keys(saved));
    } else if (id === "tower-fortress") {
      const before = (await snapshot(frame)).stats;
      const gold0 = Number((before[1] || "").match(/(\d+) gold/)?.[1]);
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Digit1");
      await sleep(280);
      const after = (await snapshot(frame)).stats;
      const gold1 = Number((after[1] || "").match(/(\d+) gold/)?.[1]);
      const saved = await saveMap(page, id);
      const current = parseSaved(saved, "tower-fortress:current");
      check(`${title}: keyboard builds a Bolt tower and spends gold`, gold1 === gold0 - 60 && current && current.towers.some(tower => tower.type === "bolt"), { gold0, gold1 });
      await page.keyboard.press("KeyN");
      const waveStarted = await poll(async () => /Wave 1\/12/.test(((await snapshot(frame)).stats[0]) || ""), 2500, 120);
      check(`${title}: keyboard sends the first wave`, waveStarted, (await snapshot(frame)).stats);
    } else if (id === "island-architect") {
      const state = await islandState(page);
      const target = nearestBuildable(state);
      check(`${title}: island save is available after start`, Boolean(state && target), state ? { wood: state.res?.wood, buildings: state.buildings?.filter(Boolean).length } : null);
      if (target) {
        await moveSelection(page, target);
        await page.keyboard.press("Digit1");
        await sleep(350);
        const next = await islandState(page);
        const wood0 = state.res?.wood;
        check(`${title}: keyboard Cabin builds on a chosen grass tile`, next && next.buildings?.[target.index] === "cabin" && next.res?.wood === wood0 - 8 && next.terrain?.[target.index] === 1, next ? { wood: next.res?.wood, tile: next.buildings?.[target.index] } : null);
      }
    } else if (id === "gravity-switch") {
      await page.keyboard.down("ArrowRight");
      await sleep(460);
      await page.keyboard.press("Space");
      await sleep(200);
      await page.keyboard.press("KeyG");
      await sleep(360);
      await page.keyboard.up("ArrowRight");
      const stats = (await snapshot(frame)).stats;
      const seconds = parseFloat(stats[2] || "0");
      check(`${title}: keyboard move, jump and gravity flip run level 1`, /^1\/12 /.test(stats[0] || "") && seconds > 0.6, stats);
    } else if (id === "circuit-builder") {
      for (let i = 0; i < 20; i += 1) {
        const hint = frame.getByRole("button", { name: "Hint", exact: true });
        if (await hint.isDisabled().catch(() => true)) break;
        await hint.click();
        await sleep(140);
      }
      await frame.locator("#headline").filter({ hasText: /Circuit complete/ }).waitFor({ timeout: 8000 });
      await sleep(300);
      const done = await snapshot(frame);
      check(`${title}: Hint solves level 1 and completes the circuit`, done.headline === "Circuit complete!" && done.actions.some(item => item.text === "Next level") && done.actions.some(item => item.text === "Replay level"), done.actions.map(item => item.text));
      const saved = await saveMap(page, id);
      const records = parseSaved(saved, "circuit-builder:records");
      check(`${title}: level record and stars are saved`, Array.isArray(records) && records[0] && records[0].stars >= 1 && records[0].wires >= 1, records && records[0]);
      const unlocked = await poll(async () => page.evaluate(() => {
        const stats = JSON.parse(localStorage.getItem("turbogames:plus:stats") || "{}");
        return Boolean(stats.unlocked && stats.unlocked["circuit-builder-bright"]);
      }), 8000, 150);
      const claims = await page.evaluate(() => JSON.parse(localStorage.getItem("turbogames:plus:passport") || "{}").claims || {});
      check(`${title}: Passport achievement unlocks and awards XP`, unlocked && Number(claims["ach:circuit-builder-bright"]) > 0, { unlocked, xp: claims["ach:circuit-builder-bright"] });
      circuitDone = true;
      await frame.getByRole("button", { name: "Menu", exact: true }).click();
      await sleep(160);
      const back = await snapshot(frame);
      check(`${title}: completion screen returns to the menu`, back.overlayVisible && back.headline === title, back.headline);
    } else if (id === "turbo-table-tennis") {
      const before = (await snapshot(frame)).stats;
      await page.keyboard.press("Space");
      const changed = await poll(async () => JSON.stringify((await snapshot(frame)).stats) !== JSON.stringify(before), 4000, 150);
      const after = (await snapshot(frame)).stats;
      check(`${title}: keyboard serves and the rally or score updates`, changed && after[1].includes("Rally"), { before, after });
      const saved = await saveMap(page, id);
      check(`${title}: match preferences or records are saved`, Boolean(saved && Object.keys(saved).length > 0), saved && Object.keys(saved));
    } else if (id === "space-salvage") {
      const before = (await snapshot(frame)).stats;
      await page.keyboard.down("ArrowUp");
      let collected = false;
      for (let i = 0; i < 45; i += 1) {
        await sleep(60);
        const stats = (await snapshot(frame)).stats;
        if (/Cargo [1-9]\/6/.test(stats[1] || "")) { collected = true; break; }
      }
      await page.keyboard.up("ArrowUp");
      await sleep(100);
      const after = (await snapshot(frame)).stats;
      check(`${title}: keyboard flight collects cargo`, collected && before[1] !== after[1] && /Cargo [1-9]\/6/.test(after[1] || ""), { before, after });
      const saved = await saveMap(page, id);
      check(`${title}: sector progress is saved`, parseSaved(saved, "space-salvage:sector") !== null, saved && Object.keys(saved));
    } else if (id === "dungeon-forge") {
      const before = (await snapshot(frame)).stats;
      await page.keyboard.down("KeyD");
      await sleep(650);
      await page.keyboard.up("KeyD");
      await page.keyboard.press("Space");
      const changed = await poll(async () => JSON.stringify((await snapshot(frame)).stats) !== JSON.stringify(before), 3000, 150);
      const after = (await snapshot(frame)).stats;
      check(`${title}: keyboard movement and attack change the room state`, changed && after[0].startsWith("Floor 1"), { before, after });
      const saved = await saveMap(page, id);
      check(`${title}: dungeon progress or run data is saved`, Boolean(saved && Object.keys(saved).length > 0), saved && Object.keys(saved));
    } else if (id === "turbo-arena") {
      const before = (await snapshot(frame)).stats;
      await page.keyboard.down("KeyD");
      await sleep(450);
      await page.keyboard.up("KeyD");
      await page.keyboard.press("Space");
      const changed = await poll(async () => JSON.stringify((await snapshot(frame)).stats) !== JSON.stringify(before), 2500, 120);
      const after = (await snapshot(frame)).stats;
      check(`${title}: keyboard move and blast run Star Rush`, changed && after[0] === "Star Rush" && /P1 \d+ – \d+ CPU/.test(after[1] || ""), { before, after });
      const saved = await saveMap(page, id);
      const settings = parseSaved(saved, "turbo-arena:settings");
      check(`${title}: mode and settings are saved`, settings && settings.lastMode === "star", settings);
    }

    if (!circuitDone) {
      const back = await pauseToMenu(frame, title);
      check(`${title}: pause menu returns to the main menu with settings`,
        back.overlayVisible && back.headline === title && back.actions.some(item => /^Sound: /.test(item.text)) && back.actions.some(item => /^Music: /.test(item.text)),
        { headline: back.headline, actions: back.actions.map(item => item.text) });
    }
    const finalSave = await saveMap(page, id);
    check(`${title}: saved data survives the journey`, Boolean(finalSave && Object.keys(finalSave).length > 0), finalSave ? Object.keys(finalSave) : null);
    check(`${title}: no page errors on desktop`, errors.length === 0, errors);
    check(`${title}: no remote requests on desktop`, remote.length === 0, remote.slice(0, 3));
    return detail;
  } catch (error) {
    check(`${title}: desktop journey completes`, false, error.message);
    return "";
  } finally {
    await context.close().catch(() => {});
  }
}

async function catalogChecks(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  const errors = [];
  const remote = [];
  watch(page, errors, remote);
  try {
    await page.goto(site.href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.TurboPlus && window.TurboApp && document.querySelectorAll("#game-grid .game-card").length > 8, null, { timeout: 45000 });
    await sleep(400);
    const data = await page.evaluate(({ ids, achievements }) => {
      const catalog = window.TURBO_CATALOG || [];
      const entries = ids.map(id => {
        const item = catalog.find(entry => entry.id === id);
        return item ? {
          id: item.id, title: item.title, source: item.source, image: item.image, imageType: item.imageType,
          playerAssets: item.playerAssets, genres: item.genres, tags: item.tags, description: item.description,
          controls: item.controls, isNew: item.isNew, category: item.category
        } : null;
      });
      const core = window.TurboPassportCore;
      const list = core?.ACHIEVEMENTS || [];
      return {
        total: catalog.length,
        unique: new Set(catalog.map(item => item.id)).size,
        entries,
        passportTotal: list.length,
        passportPresent: achievements.filter(id => list.some(item => item.id === id)),
        passportGameAch: typeof window.TurboPlus === "object"
      };
    }, { ids: IDS, achievements: NEW_ACHIEVEMENTS });
    check("Catalog keeps every entry without duplicate IDs", data.total === 3179 && data.unique === 3179, { total: data.total, unique: data.unique });
    check("Catalog contains all ten new games", data.entries.every(Boolean), data.entries.map(entry => entry?.id || null));
    for (const entry of data.entries.filter(Boolean)) {
      check(`${entry.title}: catalog metadata is complete`,
        entry.category === "games" && entry.source === `games/${entry.id}.html` && entry.image === `assets/covers/arcade/${entry.id}.svg` &&
        entry.imageType === "arcade-illustration" && entry.playerAssets === "arcade" && entry.isNew === true &&
        Array.isArray(entry.genres) && entry.genres.length > 0 && entry.description.length >= 60 && entry.controls.length >= 40,
        { genres: entry.genres, image: entry.image, controlsLength: entry.controls.length });
    }
    const covers = await page.evaluate(urls => Promise.all(urls.map(url => new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve({ url, width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => resolve({ url, width: 0, height: 0 });
      image.src = url;
    }))), data.entries.filter(Boolean).map(entry => entry.image));
    check("All ten covers load as square 512 illustrations", covers.length === 10 && covers.every(cover => cover.width === 512 && cover.height === 512), covers);
    const files = IDS.map(id => {
      const svgPath = path.join(__dirname, "..", "assets", "covers", "arcade", `${id}.svg`);
      const svg = fs.readFileSync(svgPath, "utf8");
      return {
        id,
        svg: /<svg[\s>]/.test(svg) && /viewBox="0 0 512 512"/.test(svg) && !/<image[\s>]/.test(svg) && !/href="https?:/.test(svg) && !/<script[\s>]/i.test(svg),
        html: fs.existsSync(path.join(__dirname, "..", "games", `${id}.html`)),
        script: fs.existsSync(path.join(__dirname, "..", "games", "arcade", `${id}.js`))
      };
    });
    check("All ten covers and game files are original local assets", files.every(file => file.svg && file.html && file.script), files.filter(file => !(file.svg && file.html && file.script)));
    check("Passport registers 77 achievements including the ten new ones", data.passportTotal === 77 && data.passportPresent.length === 10, { total: data.passportTotal, present: data.passportPresent });

    await page.locator('.tab[data-category="new"]').click();
    await page.waitForFunction(ids => ids.every(id => document.querySelector(`#game-grid .game-card[data-game-id="${id}"]`)), IDS, { timeout: 8000 });
    for (const id of IDS) {
      const card = page.locator(`#game-grid .game-card[data-game-id="${id}"]`);
      await card.scrollIntoViewIfNeeded();
      await page.waitForFunction(selector => {
        const image = document.querySelector(selector + " img");
        return Boolean(image && image.complete && image.naturalWidth > 0);
      }, `#game-grid .game-card[data-game-id="${id}"]`, { timeout: 8000 });
    }
    const cards = await page.locator("#game-grid .game-card").evaluateAll((nodes, ids) => nodes.filter(node => ids.includes(node.dataset.gameId)).map(node => {
      const image = node.querySelector("img");
      return { id: node.dataset.gameId, title: node.querySelector(".game-title")?.textContent.trim() || node.textContent.trim().slice(0, 60), image: image?.currentSrc || image?.src || "", loaded: Boolean(image && image.complete && image.naturalWidth > 0) };
    }), IDS);
    check("New games tab lists all ten games with loaded covers", cards.length === 10 && cards.every(card => card.loaded && card.image.includes(`/covers/arcade/${card.id}.svg`)), cards.map(card => ({ id: card.id, image: card.image.split("/").slice(-2).join("/"), loaded: card.loaded })));

    await page.locator('.tab[data-category="games"]').click();
    await page.locator("#search").fill("Neon Drift Championship");
    await page.waitForFunction(() => document.querySelector('#game-grid .game-card[data-game-id="neon-drift-championship"]'), null, { timeout: 8000 });
    const neonCard = await page.locator('#game-grid .game-card[data-game-id="neon-drift-championship"]').innerText();
    check("Catalog search finds Neon Drift Championship", /Neon Drift Championship/i.test(neonCard), neonCard.replace(/\s+/g, " ").slice(0, 80));

    await page.locator("#search").fill("Turbo Arena");
    await page.waitForFunction(() => document.querySelector('#game-grid .game-card[data-game-id="turbo-arena"]'), null, { timeout: 8000 });
    await page.getByRole("button", { name: "Open Turbo Arena", exact: true }).first().click();
    await page.waitForSelector("#game-dialog[open]");
    const frame = page.frameLocator("#game-frame");
    await frame.locator("#headline").filter({ hasText: "Turbo Arena" }).waitFor({ timeout: 20000 });
    const launched = await snapshot(frame);
    check("Catalog card opens the real Turbo Arena player", launched.headline === "Turbo Arena" && launched.overlayVisible, launched.headline);
    await startFirst(frame);
    const playing = await snapshot(frame);
    check("Game opened from the catalog starts and pauses", playing.playing && !playing.overlayVisible, playing.stats);
    await frame.locator("#pause").click();
    await frame.locator("#overlay").waitFor({ state: "visible" });
    const paused = await snapshot(frame);
    check("Catalog-launched game shows the pause overlay", paused.headline === "Paused" && paused.actions.map(item => item.text).includes("Resume"), paused.headline);
    check("Catalog home has no page errors", errors.length === 0, errors);
    check("Catalog home loads no remote requests", remote.length === 0, remote.slice(0, 3));
  } catch (error) {
    check("Catalog checks complete", false, error.message);
  } finally {
    await context.close().catch(() => {});
  }
}

async function mobileChecks(browser) {
  const context = await browser.newContext({
    ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, reducedMotion: "reduce"
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  const remote = [];
  watch(page, errors, remote);
  try {
    for (const [id, title] of GAMES) {
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        errors.length = 0;
        remote.length = 0;
        await page.goto(new URL(`?play=${id}`, site).href, { waitUntil: "domcontentloaded" });
        const frame = page.frameLocator("#game-frame");
        await frame.locator("#headline").waitFor({ state: "visible" });
        await sleep(170);
        const menu = await snapshot(frame);
        const outside = menu.actions.filter(button => button.left < -0.5 || button.right > menu.viewport.width + 0.5 || button.width < 1 || button.height < 1).map(button => button.text);
        const clipped = menu.actions.filter(button => button.top < -1 || button.bottom > menu.viewport.height + 1).map(button => button.text);
        const bad = menu.viewport.scrollWidth > menu.viewport.width + 1 || outside.length > 0 || clipped.length > 0 ||
          menu.panel.left < 0 || menu.panel.right > menu.viewport.width + 1 || menu.panel.top < -1 || menu.panel.bottom > menu.viewport.height + 1 ||
          menu.actions.length < 3 || menu.actions.some(button => button.height < 30);
        check(`${title}: menu fits at ${width}x${height}`, !bad, bad ? { viewport: menu.viewport, panel: menu.panel, outside, clipped, minHeight: Math.min(...menu.actions.map(button => button.height)) } : `${menu.actions.length} buttons`);
      }
    }
    check("Mobile menus load no page errors", errors.length === 0, errors);
    check("Mobile menus load no remote requests", remote.length === 0, remote.slice(0, 3));

    // Catalog player: touch layout, tool sizing and touch hit targets.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [id, title] of GAMES) {
      errors.length = 0;
      remote.length = 0;
      const frame = await openDirect(page, id);
      await sleep(120);
      const menu = await snapshot(frame);
      // Headless Chromium maps synthesized touch clicks inside this sandboxed
      // player to the wrong point. Start this layout pass with a click; the
      // standalone pass below uses real touch taps on the same game code.
      await frame.locator("#actions button").first().click();
      await frame.locator("#overlay").waitFor({ state: "hidden" });
      await sleep(220);
      const tools = await frame.locator("#tools").evaluate(node => {
        const buttons = [...node.querySelectorAll("button")].map(button => {
          const box = button.getBoundingClientRect();
          const style = getComputedStyle(button);
          const visible = style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
          const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return { text: button.textContent.trim(), visible, left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height, topmost: Boolean(top && (top === button || button.contains(top))) };
        });
        return { hidden: node.hidden, buttons, viewport: { width: innerWidth, height: innerHeight } };
      });
      const visible = tools.buttons.filter(button => button.visible);
      const fits = !tools.hidden && visible.length >= 1 && visible.every(button => button.left >= -0.5 && button.right <= tools.viewport.width + 0.5 && button.top >= -0.5 && button.bottom <= tools.viewport.height + 0.5 && button.width >= 34 && button.height >= 30);
      check(`${title}: touch controls appear and fit the phone frame`, fits, { hidden: tools.hidden, visible: visible.map(button => ({ text: button.text, w: Math.round(button.width), h: Math.round(button.height) })) });
      check(`${title}: touch tool buttons are topmost at their centres`, visible.length >= 1 && visible.every(button => button.topmost), visible.filter(button => !button.topmost).map(button => button.text));
      check(`${title}: phone player starts the game`, menu.overlayVisible && (await snapshot(frame)).playing, menu.headline);
      check(`${title}: phone player has no page errors`, errors.length === 0, errors);
      check(`${title}: phone player loads no remote requests`, remote.length === 0, remote.slice(0, 3));
    }

    // Standalone page: real touch taps on the same arcade shell and game code.
    for (const [id, title] of GAMES) {
      errors.length = 0;
      remote.length = 0;
      await page.goto(new URL(`games/${id}.html`, site).href, { waitUntil: "domcontentloaded" });
      await page.locator("#headline").waitFor({ state: "visible" });
      await sleep(120);
      const root = page.locator("html");
      const beforeStart = await snapshot(root);
      await page.locator("#actions button").first().tap();
      await page.locator("#overlay").waitFor({ state: "hidden" });
      await sleep(220);
      const started = await snapshot(root);
      check(`${title}: real touch tap starts the game`, beforeStart.overlayVisible && started.playing && !started.overlayVisible, started.stats);
      const visibleTools = await page.locator("#tools").evaluate(node => [...node.querySelectorAll("button")].filter(button => {
        const box = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        return style.display !== "none" && box.width > 0 && box.height > 0;
      }).length);
      check(`${title}: real touch session shows its controls`, !(await page.locator("#tools").evaluate(node => node.hidden)) && visibleTools >= 1, `${visibleTools} controls`);

      let touchDetail = "";
      if (id === "neon-drift-championship") {
        const gas = page.getByRole("button", { name: "Gas", exact: true });
        await gas.dispatchEvent("pointerdown", { pointerId: 11, button: 0, pointerType: "touch", isPrimary: true, bubbles: true });
        await sleep(120);
        const held = await gas.evaluate(node => node.classList.contains("held"));
        await sleep(450);
        await gas.dispatchEvent("pointerup", { pointerId: 11, button: 0, pointerType: "touch", isPrimary: true, bubbles: true });
        await sleep(120);
        const released = await gas.evaluate(node => !node.classList.contains("held"));
        check(`${title}: holding the touch Gas button engages and releases`, held && released, { held, released });
      } else if (id === "sky-courier") {
        const climb = page.getByRole("button", { name: "Climb", exact: true });
        await climb.dispatchEvent("pointerdown", { pointerId: 12, button: 0, pointerType: "touch", isPrimary: true, bubbles: true });
        await sleep(720);
        await climb.dispatchEvent("pointerup", { pointerId: 12, button: 0, pointerType: "touch", isPrimary: true, bubbles: true });
        await sleep(120);
        const stats = (await snapshot(root)).stats;
        const fuel = Number((stats[1] || "").match(/Fuel (\d+)%/)?.[1] ?? 100);
        touchDetail = stats.join(" · ");
        check(`${title}: holding the touch Climb button burns fuel`, fuel < 100, stats);
      } else if (id === "tower-fortress") {
        await page.keyboard.press("ArrowRight");
        const before = (await snapshot(root)).stats;
        await page.getByRole("button", { name: "Bolt", exact: true }).tap();
        await sleep(300);
        const after = (await snapshot(root)).stats;
        touchDetail = after.join(" · ");
        check(`${title}: tapping Bolt builds a tower and spends gold`, before[1] !== after[1] && /170 gold/.test(after[1] || ""), { before: before[1], after: after[1] });
      } else if (id === "island-architect") {
        const readIsland = () => page.evaluate(() => {
          try { return JSON.parse(localStorage.getItem("island-architect:island-0")); } catch { return null; }
        });
        const state = await readIsland();
        const target = nearestBuildable(state);
        if (target) {
          await moveSelection(page, target);
          await page.getByRole("button", { name: "Cabin", exact: true }).tap();
          await sleep(350);
          const next = await readIsland();
          touchDetail = next ? `wood ${next.res?.wood}` : "";
          check(`${title}: tapping Cabin builds on the chosen tile`, next && next.buildings?.[target.index] === "cabin", { tile: next?.buildings?.[target.index], wood: next?.res?.wood });
        } else {
          check(`${title}: tapping Cabin builds on the chosen tile`, false, "no buildable tile found");
        }
      } else if (id === "gravity-switch") {
        const before = (await snapshot(root)).stats;
        await page.getByRole("button", { name: "Flip gravity", exact: true }).tap();
        await sleep(450);
        const after = (await snapshot(root)).stats;
        touchDetail = after.join(" · ");
        check(`${title}: tapping Flip runs the level`, before[2] !== after[2] && after[0].startsWith("1/12"), { before, after });
      } else if (id === "circuit-builder") {
        const before = (await snapshot(root)).stats;
        await page.getByRole("button", { name: "Hint", exact: true }).tap();
        const changed = await poll(async () => JSON.stringify((await snapshot(root)).stats) !== JSON.stringify(before), 2500, 120);
        const after = (await snapshot(root)).stats;
        touchDetail = after.join(" · ");
        check(`${title}: tapping Hint places wire and updates the HUD`, changed, { before, after });
      } else if (id === "turbo-table-tennis") {
        const before = (await snapshot(root)).stats;
        await page.getByRole("button", { name: "Serve ball", exact: true }).tap();
        const changed = await poll(async () => JSON.stringify((await snapshot(root)).stats) !== JSON.stringify(before), 3500, 150);
        const after = (await snapshot(root)).stats;
        touchDetail = after.join(" · ");
        check(`${title}: tapping Serve starts the rally`, changed && after[1].includes("Rally"), { before, after });
      } else if (id === "space-salvage") {
        const before = (await snapshot(root)).stats;
        await page.getByRole("button", { name: "Brake the ship", exact: true }).tap();
        await sleep(500);
        const after = (await snapshot(root)).stats;
        touchDetail = after.join(" · ");
        check(`${title}: tapping Brake works during flight`, before[0] === after[0] && after[0] === "Debris Belt", { before, after });
      } else if (id === "dungeon-forge") {
        const before = (await snapshot(root)).stats;
        await page.getByRole("button", { name: "Attack", exact: true }).tap();
        const changed = await poll(async () => JSON.stringify((await snapshot(root)).stats) !== JSON.stringify(before), 3000, 150);
        const after = (await snapshot(root)).stats;
        touchDetail = after.join(" · ");
        check(`${title}: tapping Attack changes the fight state`, changed && after[0].startsWith("Floor 1"), { before, after });
      } else if (id === "turbo-arena") {
        const before = (await snapshot(root)).stats;
        await page.getByRole("button", { name: "P1 Blast", exact: true }).tap();
        const changed = await poll(async () => JSON.stringify((await snapshot(root)).stats) !== JSON.stringify(before), 3000, 150);
        const after = (await snapshot(root)).stats;
        touchDetail = after.join(" · ");
        check(`${title}: tapping P1 Blast runs Star Rush`, changed && after[0] === "Star Rush", { before, after });
      }
      check(`${title}: real touch play has no page errors`, errors.length === 0, errors.length ? errors : touchDetail);
      check(`${title}: real touch play loads no remote requests`, remote.length === 0, remote.slice(0, 3));
    }
  } catch (error) {
    check("Mobile checks complete", false, error.message);
  } finally {
    await context.close().catch(() => {});
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: chromiumPath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    console.log("== Catalog");
    await catalogChecks(browser);
    for (const [id, title] of GAMES) {
      console.log(`== Desktop: ${title}`);
      await desktopJourney(browser, id, title);
    }
    console.log("== Mobile");
    await mobileChecks(browser);
  } catch (error) {
    report.issues.push(`Check runner error: ${error.message}`);
    console.log(`FAIL Check runner error — ${error.message}`);
  } finally {
    await browser.close().catch(() => {});
  }
  const failed = report.checks.filter(item => !item.pass).length;
  report.passed = failed === 0;
  report.summary = { passed, failed, total: passed + failed };
  try { fs.mkdirSync(path.dirname(reportPath), { recursive: true }); fs.writeFileSync(reportPath, JSON.stringify(report, null, 2)); } catch { /* Report is optional. */ }
  console.log(`\nSUMMARY ${passed} passed, ${failed} failed`);
  if (failed) console.log(report.issues.join("\n"));
  process.exit(failed ? 1 : 0);
})();
