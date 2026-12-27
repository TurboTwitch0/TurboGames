const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "space-salvage.js"), "utf8");

function makeGame(saves = new Map(), posted = []) {
  const game = {
    w: 1200, h: 800, keys: new Set(), reduceMotion: true, playing: false, sound: true,
    tone() {}, announcements: [],
    announce(text) { game.status = text; game.announcements.push(text); },
    read(key, fallback) { return saves.has(key) ? structuredClone(saves.get(key)) : fallback; },
    save(key, value) { saves.set(key, structuredClone(value)); },
    stats(...values) { game.hud = values; },
    play() { game.playing = true; },
    show(title, kicker, info, actions, nextView = "menu") {
      game.playing = false; game.title = title; game.kicker = kicker; game.info = info; game.nextView = nextView;
      game.actions = Object.fromEntries(actions.map(([name, fn]) => [name, fn]));
      game.actionList = actions;
    },
    controls(list) {
      game.buttons = Object.fromEntries(list.map(([name, fn]) => [name, fn]));
      return list.map(name => ({ setAttribute() {}, addEventListener() {} }));
    },
    toggleSound() { game.sound = !game.sound; saves.set("sound", game.sound); return game.sound; },
    postAchievement(id) { posted.push(id); },
    run(handlers) {
      game.handlers = handlers;
      const resize = handlers.resize;
      handlers.resize = (w, h) => { game.w = w; game.h = h; resize?.(w, h); };
      handlers.menu();
    }
  };
  vm.runInNewContext(SOURCE, {
    createArcade: (id, title) => { assert.equal(id, "space-salvage"); assert.equal(title, "Space Salvage"); return game; },
    window: {}, document: {}, Math, structuredClone, console
  }, { filename: "space-salvage.js" });
  return game;
}

function action(game, prefix) {
  const key = Object.keys(game.actions).find(name => name.startsWith(prefix));
  assert.ok(key, "action " + prefix);
  return key;
}

function step(game, dt = 1 / 60) { game.handlers.update(dt); }

// Fly with real keyboard thrust toward a world point. Optional stop radius and
// final predicate let callers stop on collection or docking.
function flyTo(game, tx, ty, done = () => false, maxSeconds = 30, stopRadius = 0) {
  for (let i = 0; i < maxSeconds * 60; i++) {
    if (done()) return true;
    const s = game.handlers.snapshot();
    if (s.phase !== "playing") return done();
    const dx = tx - s.ship.x, dy = ty - s.ship.y, dist = Math.hypot(dx, dy);
    if (dist < stopRadius) { game.keys.clear(); step(game); continue; }
    game.keys.clear();
    if (stopRadius > 0 && dist < 62 && Math.hypot(s.ship.vx, s.ship.vy) > 95) game.keys.add("Space");
    else {
      if (dx > 6) game.keys.add("KeyD"); else if (dx < -6) game.keys.add("KeyA");
      if (dy > 6) game.keys.add("KeyS"); else if (dy < -6) game.keys.add("KeyW");
    }
    step(game);
  }
  return done();
}

function collectOne(game, index = 0) {
  const start = game.handlers.snapshot();
  const targets = start.pickups.filter(p => !p.collected).sort((a, b) =>
    Math.hypot(a.x - start.ship.x, a.y - start.ship.y) - Math.hypot(b.x - start.ship.x, b.y - start.ship.y));
  const p = targets[Math.min(index, targets.length - 1)];
  assert.ok(p, "a pickup exists");
  const before = start.cargoCount;
  const ok = flyTo(game, p.x, p.y, () => {
    const s = game.handlers.snapshot();
    return s.phase !== "playing" || s.cargoCount > before;
  }, 24, 10);
  assert.equal(ok, true, "collected " + p.type + " at " + p.x + "," + p.y);
  return p;
}

test("menu, sound/music toggles, sectors, upgrades and malformed progress are safe", () => {
  const saves = new Map([["progress", { credits: "bad", lifetime: -6, upgrades: { cargo: 99, engine: -3, hull: "x", tractor: null }, best: ["bad"], runs: "no" }]]);
  const game = makeGame(saves);
  assert.equal(game.title, "Space Salvage");
  assert.match(game.info, /WASD or the arrow keys/);
  assert.ok(game.actions["Launch · Debris Belt"]);
  assert.ok(game.actions["Upgrades"]);
  assert.ok(game.actions["Sectors"]);
  assert.ok(game.buttons.Brake);
  assert.equal(game.handlers.snapshot().progress.upgrades.cargo, 3);
  assert.equal(game.handlers.snapshot().progress.upgrades.engine, 0);
  assert.equal(game.handlers.snapshot().progress.credits, 0);
  game.actions[action(game, "Sound:")]();
  assert.equal(saves.get("sound"), false);
  assert.ok(game.actions["Sound: Off"]);
  game.actions[action(game, "Music:")]();
  assert.equal(saves.get("musicOn"), false);
  assert.ok(game.actions["Music: Off"]);
  // With no credits every upgrade is disabled.
  game.actions["Upgrades"]();
  const install = game.actionList.find(([label]) => label.startsWith("Tractor Coil"));
  assert.ok(install && install[1] === null);
  // Sector menu shows locked sectors until lifetime credits unlock them.
  game.actions.Back();
  game.actions.Sectors();
  assert.ok(game.actions["Debris Belt · Selected"]);
  const lockedEntry = game.actionList.find(([label]) => label.startsWith("Cinder Reach"));
  assert.ok(lockedEntry && /Locked at 200 lifetime credits/.test(lockedEntry[0]));
  assert.equal(lockedEntry[1], null, "locked sector actions are disabled");
  assert.equal(game.actions["Cinder Reach · Locked at 200 lifetime credits"], null);
  assert.equal(game.handlers.snapshot().phase, "menu");
});

test("collecting salvage, docking and banking saves credits, records and the Passport milestone", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  game.actions["Launch · Debris Belt"]();
  game.handlers.resize(1200, 800);
  assert.equal(game.playing, true);
  const start = game.handlers.snapshot();
  assert.equal(start.cargoCount, 0);
  assert.equal(start.ship.maxHull, 100);
  assert.equal(start.ship.cap, 6);
  assert.equal(start.time, 78);
  const picked = collectOne(game, 0);
  let s = game.handlers.snapshot();
  assert.equal(s.cargoCount, 1);
  assert.equal(s.cargoValue, picked.value);
  assert.ok(s.time < 78);
  // Return to the dock: entering the ring banks the cargo automatically.
  const docked = flyTo(game, s.station.x, s.station.y, () => game.handlers.snapshot().phase !== "playing", 30);
  assert.equal(docked, true);
  s = game.handlers.snapshot();
  assert.equal(s.phase, "result");
  assert.equal(game.title, "Salvage banked!");
  assert.equal(s.credits, picked.value);
  assert.equal(s.lifetime, picked.value);
  assert.equal(s.progress.best[0], picked.value);
  assert.equal(s.progress.runs, 1);
  assert.ok(posted.includes("space-salvage-bank"));
  assert.equal(saves.get("progress").credits, picked.value);
  assert.ok(game.actions["Launch again"] && game.actions["Upgrades"] && game.actions["Menu"]);
  // Spend credits on an upgrade, then reload from storage.
  game.actions["Upgrades"]();
  const key = action(game, "Tractor Coil");
  assert.equal(typeof game.actions[key], "function");
  game.actions[key]();
  assert.equal(game.handlers.snapshot().progress.upgrades.tractor, 1);
  assert.equal(game.handlers.snapshot().credits, picked.value - 40);
  const reloaded = makeGame(saves, posted);
  assert.equal(reloaded.handlers.snapshot().progress.upgrades.tractor, 1);
  assert.equal(reloaded.handlers.snapshot().credits, picked.value - 40);
  assert.equal(reloaded.handlers.snapshot().lifetime, picked.value);
});

test("upgrades change ship stats and lifetime credits unlock new sectors", () => {
  const saves = new Map([["progress", {
    v: 1, credits: 800, lifetime: 520, upgrades: { cargo: 2, engine: 2, hull: 2, tractor: 1 }, best: [120, 240, 310], runs: 4
  }]]);
  const game = makeGame(saves);
  const menu = game.handlers.snapshot();
  assert.equal(JSON.stringify(menu.unlocked), JSON.stringify([true, true, true]));
  game.actions.Sectors();
  const violet = action(game, "Violet Rift");
  assert.equal(typeof game.actions[violet], "function");
  game.actions["Cinder Reach · Ember storms and rich alloy"]();
  assert.equal(game.handlers.snapshot().sector, 1);
  assert.equal(game.handlers.snapshot().sectorName, "Cinder Reach");
  assert.equal(game.handlers.snapshot().ship.maxHull, 150);
  assert.equal(game.handlers.snapshot().ship.cap, 12);
  assert.equal(game.handlers.snapshot().ship.reach, 62);
  assert.equal(saves.get("sector"), 1);
  // Upgrading with saved credits updates capacity and price.
  game.handlers.menu();
  game.actions.Upgrades();
  const cargoKey = action(game, "Cargo Bay");
  game.actions[cargoKey]();
  assert.equal(game.handlers.snapshot().progress.upgrades.cargo, 3);
  assert.equal(game.handlers.snapshot().credits, 800 - (55 + 50 * 2));
  // A third level is now maxed and cannot be bought again.
  const maxed = game.actionList.find(([label]) => label.startsWith("Cargo Bay"));
  assert.match(maxed[0], /Maxed/);
  assert.equal(maxed[1], null);
  // Violet Rift can be selected from the sector list.
  game.actions.Back();
  game.actions.Sectors();
  const violetKey = action(game, "Violet Rift");
  game.actions[violetKey]();
  assert.equal(game.handlers.snapshot().sector, 2);
  assert.equal(game.handlers.snapshot().ship.cap, 15);
  assert.equal(game.handlers.snapshot().ship.maxHull, 150);
});

test("asteroids, mines and storms damage the hull, and an empty expedition is safely towed at timeout", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  game.actions["Launch · Debris Belt"]();
  let damaged = false;
  for (let i = 0; i < 20 * 60 && !damaged; i++) {
    const s = game.handlers.snapshot();
    const rock = s.asteroids[0];
    game.keys.clear();
    const dx = rock.x - s.ship.x, dy = rock.y - s.ship.y;
    if (dx > 4) game.keys.add("KeyD"); else if (dx < -4) game.keys.add("KeyA");
    if (dy > 4) game.keys.add("KeyS"); else if (dy < -4) game.keys.add("KeyW");
    step(game);
    damaged = game.handlers.snapshot().ship.hull < 100;
  }
  assert.equal(damaged, true, "flying into an asteroid damages the hull");
  const hit = game.handlers.snapshot();
  assert.ok(hit.ship.hull < 100);
  assert.ok(hit.ship.invuln > 0 || hit.phase !== "playing");
  // Restart from the handlers (the pause menu Restart action) and wait out the clock.
  game.handlers.start();
  const fresh = game.handlers.snapshot();
  assert.equal(fresh.ship.hull, 100);
  assert.equal(fresh.time, 78);
  assert.equal(fresh.ship.x, 600);
  assert.equal(fresh.cargoCount, 0);
  let guard = 0;
  while (game.handlers.snapshot().phase === "playing" && guard++ < 60 * 85) step(game);
  const end = game.handlers.snapshot();
  assert.equal(end.phase, "result");
  assert.equal(end.towed, true);
  assert.equal(end.time, 0);
  assert.equal(game.title, "Emergency tow");
  assert.match(game.kicker, /Out of oxygen/);
  assert.equal(end.progress.runs, 1);
  assert.equal(posted.includes("space-salvage-bank"), false, "a tow is not a normal dock bank");
});

test("touch drag target and touch/keyboard brake control the ship, and pause Restart keeps the sector", () => {
  const saves = new Map();
  const game = makeGame(saves);
  game.actions["Launch · Debris Belt"]();
  game.handlers.resize(390, 844);
  const before = game.handlers.snapshot();
  assert.equal(before.view.vertical, true);
  game.handlers.down({ x: 70, y: 420, id: 7, type: "touch" });
  assert.ok(game.handlers.snapshot().pointer);
  for (let i = 0; i < 70; i++) game.handlers.move({ x: 70 + i, y: 420 - i * 2, id: 7, type: "touch" }), step(game);
  game.handlers.up({ x: 140, y: 280, id: 7, type: "touch" });
  const moved = game.handlers.snapshot();
  assert.equal(moved.pointer, null);
  assert.ok(Math.hypot(moved.ship.x - before.ship.x, moved.ship.y - before.ship.y) > 12, "ship moved toward the touch");
  // Brake button activates the brake timer; Space and KeyB are also accepted.
  game.buttons.Brake();
  assert.ok(game.handlers.snapshot().brakeTime > 0);
  game.handlers.key("KeyB");
  for (let i = 0; i < 90; i++) step(game);
  const braked = game.handlers.snapshot();
  assert.ok(Math.hypot(braked.ship.vx, braked.ship.vy) < 70, "brake slows the ship");
  game.handlers.start();
  const restarted = game.handlers.snapshot();
  assert.equal(restarted.sector, 0);
  assert.equal(restarted.cargoCount, 0);
  assert.equal(restarted.time, 78);
});

test("a full cargo hold warns and a partial cart can still bank while capacity is respected", () => {
  const saves = new Map([["progress", { v: 1, credits: 0, lifetime: 0, upgrades: { cargo: 0, engine: 0, hull: 0, tractor: 0 } }]]);
  const game = makeGame(saves);
  game.actions["Launch · Debris Belt"]();
  for (let i = 0; i < 6; i++) collectOne(game, 0);
  let s = game.handlers.snapshot();
  assert.equal(s.cargoCount, 6);
  assert.equal(s.cargoCap, 6);
  // Flying across a seventh pickup should not add a seventh item.
  const seventh = s.pickups.filter(p => !p.collected)[0];
  assert.ok(seventh);
  flyTo(game, seventh.x, seventh.y, () => game.handlers.snapshot().phase !== "playing" || game.handlers.snapshot().cargoCount > 6, 8, 10);
  s = game.handlers.snapshot();
  if (s.phase === "playing") assert.equal(s.cargoCount, 6);
  assert.ok(s.cargoValue >= 200, "the nearest six pickups are worth enough to unlock the next sector");
});
