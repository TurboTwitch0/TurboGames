const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../games/arcade/sky-courier.js");
const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "sky-courier.js"), "utf8");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

test("Sky Courier has nine distinct contracts and a clean flight plan lands every one for three stars", () => {
  assert.equal(S.CONTRACTS.length, 9);
  const names = new Set(S.CONTRACTS.map(c => c.name));
  assert.equal(names.size, 9, "every contract has a unique name");
  const layouts = new Set();
  for (const def of S.CONTRACTS) {
    layouts.add([def.width, def.runway.x, def.runway.width, def.obstacles.length, def.winds.length].join(":"));
    const plane = S.landableRoute(def);
    assert.equal(plane.landed, true, def.name + " lands");
    assert.equal(plane.crashed, false, def.name + " does not crash");
    assert.equal(plane.stars, 3, def.name + " earns three stars (touchdown " + plane.touchdown.toFixed(1) + ")");
    assert.ok(plane.touchdown <= 32, "three-star touchdown is soft");
    assert.ok(plane.fuel >= 18, "three-star landing keeps reserve fuel");
    assert.ok(plane.x > def.runway.x + 7 && plane.x < def.runway.x + def.runway.width - 7, def.name + " stops on the strip");
    assert.ok(plane.score >= 50 && plane.score <= 100);
    assert.ok(plane.time > 10 && plane.time < 30);
  }
  assert.equal(layouts.size, 9, "contracts grow in length and vary their strips and hazards");
  assert.ok(S.CONTRACTS[0].runway.width > S.CONTRACTS[8].runway.width);
  assert.ok(S.CONTRACTS[8].width > S.CONTRACTS[0].width);
});

test("fuel burns, climbing costs extra, cans refill the tank and empty tanks force a glide", () => {
  const def = S.CONTRACTS[0];
  const level = S.createPlane(def), climbing = S.createPlane(def);
  for (let i = 0; i < 120; i++) { S.stepPlane(def, level, {}); S.stepPlane(def, climbing, { climb: true }); }
  assert.ok(climbing.fuel < level.fuel, "climbing burns more fuel than level flight");
  assert.ok(climbing.y < level.y, "climbing gains altitude");
  assert.ok(level.fuel < def.fuel, "fuel drains over time");
  const pickup = S.createPlane(def);
  pickup.fuel = 40; pickup.x = def.cans[0].x - 46; pickup.y = def.cans[0].y;
  let guard = 0;
  while (!pickup.collected.length && guard++ < 300) S.stepPlane(def, pickup, {});
  assert.equal(pickup.collected[0], 0, "flying near a can collects it");
  assert.ok(pickup.fuel > 55, "the can adds fuel");
  const empty = S.createPlane(def);
  empty.fuel = 0.01; empty.x = 300; empty.y = 150;
  let previous = empty.y;
  for (let i = 0; i < 120; i++) { S.stepPlane(def, empty, { climb: true }); }
  assert.ok(empty.y > previous && empty.vy > 0, "an empty tank sinks even while climb is held");
});

test("wind zones push the plane and hazards, ground strikes and hard landings fail clearly", () => {
  const withWind = S.CONTRACTS[3];
  const zone = withWind.winds[1];
  let up = S.windAt(withWind, zone.x + 10, 0), down = S.windAt(withWind, zone.x + 10, 1.7);
  assert.ok(up > 20 && down > 20, "the downdraft zone applies a real downward force");
  assert.equal(S.windAt(withWind, 10, 0), 0, "wind is local to its marked band");
  const gust = S.stepPlane(withWind, Object.assign(S.createPlane(withWind), { x: zone.x + 10, y: 150, vy: 0 }), {}, 1 / 60);
  const calm = S.CONTRACTS[0];
  const calmPlane = S.stepPlane(calm, Object.assign(S.createPlane(calm), { x: 300, y: 150, vy: 0 }), {}, 1 / 60);
  assert.ok(gust.vy > calmPlane.vy, "downdraft moves the plane down faster than calm air");
  const first = S.CONTRACTS[0], obstacle = first.obstacles[1];
  const crash = Object.assign(S.createPlane(first), { x: obstacle.x - 18, y: S.GROUND - obstacle.h - 2, vy: -5 });
  let guard = 0;
  while (!crash.crashed && guard++ < 30) S.stepPlane(first, crash, {});
  assert.equal(crash.crashed, true);
  assert.match(crash.failure, /Struck a tower/);
  const ground = Object.assign(S.createPlane(first), { x: 350, y: S.GROUND - 12, vy: 40 });
  for (let i = 0; i < 30 && !ground.crashed; i++) S.stepPlane(first, ground, {});
  assert.equal(ground.crashed, true);
  assert.match(ground.failure, /Ground strike/);
  const hard = Object.assign(S.createPlane(first), { x: first.runway.x + first.runway.width / 2, y: S.GROUND - 12, vy: 104 });
  for (let i = 0; i < 30 && !hard.crashed; i++) S.stepPlane(first, hard, {});
  assert.equal(hard.crashed, true);
  assert.match(hard.failure, /Hard landing/);
});

test("soft touchdown inside the strip scores stars and overshooting fails", () => {
  const def = S.CONTRACTS[0];
  const center = def.runway.x + def.runway.width / 2;
  const soft = Object.assign(S.createPlane(def), { x: center, y: S.GROUND - 12, vy: 24, fuel: 70 });
  for (let i = 0; i < 30 && !soft.landed && !soft.crashed; i++) S.stepPlane(def, soft, {});
  assert.equal(soft.landed, true);
  assert.equal(soft.stars, 3);
  assert.ok(soft.touchdown >= 20 && soft.touchdown <= 30);
  assert.ok(soft.score >= 80);
  assert.equal(S.runwayStars({ touchdown: 45 }, 70), 2);
  assert.equal(S.runwayStars({ touchdown: 20 }, 5), 2, "low fuel costs a star");
  assert.equal(S.runwayStars({ touchdown: 70 }, 70), 1);
  const miss = Object.assign(S.createPlane(def), { x: def.runway.x + def.runway.width + 35, y: 300, vy: 0 });
  S.stepPlane(def, miss, {});
  assert.equal(miss.crashed, true);
  assert.match(miss.failure, /Overshot/);
  const grace = Object.assign(S.createPlane(def), { x: 80, y: S.GROUND - 12, vy: 20 });
  for (let i = 0; i < 30 && grace.y > S.GROUND - 40; i++) S.stepPlane(def, grace, {});
  assert.equal(grace.crashed, false, "the home strip gives a gentle bounce at takeoff");
  assert.ok(grace.y < S.GROUND - 20);
});

function makeGame(saves = new Map()) {
  const posted = [], tones = [];
  const game = {
    w: 390, h: 844, keys: new Set(), touch: true, reduceMotion: true, playing: false, sound: true,
    canvas: { width: 780, height: 1688 }, ctx: {},
    tone(...args) { tones.push(args); },
    announce(text) { game.status = text; },
    read(key, fallback) { return saves.has(key) ? structuredClone(saves.get(key)) : fallback; },
    save(key, value) { saves.set(key, structuredClone(value)); },
    stats(...values) { game.hud = values; },
    play() { game.playing = true; game.handlers.resume?.(); },
    toggleSound() { game.sound = !game.sound; game.save("sound", game.sound); return game.sound; },
    postAchievement(id) { posted.push(id); },
    show(title, kicker, info, actions, nextView = "menu") {
      game.playing = false; game.title = title; game.kicker = kicker; game.info = info; game.nextView = nextView;
      game.actionList = actions;
      game.actions = Object.fromEntries(actions.map(([key, action]) => [key, action]));
    },
    controls(list) {
      game.controlDefs = list;
      const made = list.map(([label, action]) => {
        const listeners = {};
        return {
          textContent: label, className: "", disabled: false, listeners,
          classList: { held: false, toggle(name, on) { this.held = Boolean(on); } },
          setAttribute() {}, addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
          fire(type, event = {}) { for (const fn of listeners[type] || []) fn({ preventDefault() {}, button: 0, pointerId: 1, ...event }); }
        };
      });
      game.controlButtons = made;
      return made;
    },
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  const windowObj = { parent: { postMessage: message => posted.push(message) } };
  vm.runInNewContext(SOURCE, {
    createArcade: (name, title) => { assert.equal(name, "sky-courier"); assert.equal(title, "Sky Courier"); return game; },
    window: windowObj, performance: { now: () => 0 }, matchMedia: () => ({ matches: false }),
    structuredClone, Math, Date
  }, { filename: "sky-courier.js" });
  game.posted = posted; game.tones = tones;
  return game;
}
function actionKey(game, prefix) {
  const key = Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix));
  assert.ok(key, "Missing action " + prefix + " in " + Object.keys(game.actions).join(", "));
  return key;
}
function autopilot(game) {
  let guard = 0;
  while (!game.handlers.snapshot().resultShown && guard++ < 120 * 45) {
    const snap = game.handlers.snapshot();
    const p = snap.plane, def = snap.scene;
    game.keys.delete("ArrowUp"); game.keys.delete("ArrowDown");
    if (!p.landed && !p.crashed) {
      const rw = def.runway, center = rw.x + rw.width * 0.42;
      const lastObstacle = Math.max(0, ...def.obstacles.map(o => o.x + o.w));
      if (p.x < lastObstacle + 16) {
        let targetY = p.y, found = false;
        for (const o of def.obstacles) {
          if (o.x + o.w > p.x - 20 && o.x < p.x + 420) {
            const top = S.GROUND - o.h - 56;
            targetY = found ? Math.min(targetY, top) : top;
            found = true;
          }
        }
        targetY = Math.max(42, targetY);
        if (p.y > targetY + 5) game.keys.add("ArrowUp");
        else if (p.y < targetY - 5) game.keys.add("ArrowDown");
      } else {
        const dist = center - p.x;
        const targetY = Math.max(60, S.GROUND - 11 - Math.max(0, dist) * 0.2);
        const desiredVy = clamp((targetY - p.y) * 3.2 + 0.2 * def.speed, -95, 115);
        if (p.vy > desiredVy + 7) game.keys.add("ArrowUp");
        else if (p.vy < desiredVy - 7) game.keys.add("ArrowDown");
      }
    }
    game.handlers.update(1 / 120);
  }
  assert.ok(guard < 120 * 45, "flight finishes");
  return game.handlers.snapshot();
}

test("Sky Courier UI flow saves stars, time, score, unlocks and Passport achievement, and survives reload", () => {
  const saves = new Map();
  const game = makeGame(saves);
  assert.equal(game.title, "Sky Courier");
  assert.equal(game.controlDefs.length, 2);
  assert.match(game.info, /climb|Fuel|fuel/i);
  assert.ok(actionKey(game, "Fly contract 1 · Dewdrop Post"));
  assert.ok(game.actions["Contracts"]);
  assert.ok(actionKey(game, "Sound: On"));
  assert.ok(actionKey(game, "Music: On"));
  // Touch hold on CLIMB lifts the plane and the shared restart resets it.
  game.actions[actionKey(game, "Fly contract 1")]();
  assert.equal(game.playing, true);
  const climb = game.controlButtons[0];
  climb.listeners.pointerdown[0]({ button: 0, pointerId: 4, preventDefault() {} });
  for (let i = 0; i < 90; i++) game.handlers.update(1 / 120);
  assert.ok(game.handlers.snapshot().plane.y < 440, "holding CLIMB climbs");
  climb.listeners.pointerup[0]({ pointerId: 4 });
  game.handlers.start();
  assert.equal(game.handlers.snapshot().plane.time, 0);
  assert.equal(game.handlers.snapshot().plane.y, 446);

  const snap = autopilot(game);
  assert.equal(snap.plane.landed, true);
  assert.equal(game.title, "Delivery complete!");
  assert.match(game.kicker, /Dewdrop Post  ·  3\/3 stars/);
  const saved = saves.get("progress");
  assert.equal(saved.unlocked, 2);
  assert.equal(saved.stars[0], 3);
  assert.equal(saved.deliveries, 1);
  assert.ok(saved.bestScore[0] >= 80 && saved.bestTime[0] > 10);
  assert.ok(game.posted.includes("sky-courier-land"), "Passport achievement posted");
  assert.ok(game.tones.length > 5, "procedural music and flight cues play");
  assert.ok(game.actions["Next contract"], "next contract is available");
  assert.ok(game.actions["Fly again"]);

  // The selected contract and unlocked routes persist in a fresh game instance.
  const reloaded = makeGame(saves);
  assert.ok(reloaded.actions["Contracts"]);
  reloaded.actions["Contracts"]();
  assert.equal(reloaded.title, "Choose a contract");
  assert.equal(typeof reloaded.actions[actionKey(reloaded, "1. Dewdrop Post")], "function");
  assert.equal(typeof reloaded.actions[actionKey(reloaded, "2. Harbor Ledger")], "function");
  assert.equal(reloaded.actions[actionKey(reloaded, "3. Mesa Dispatch")], null, "third contract stays locked");
  assert.match(reloaded.kicker, /1 delivered/);
  reloaded.actions[actionKey(reloaded, "2. Harbor Ledger")]();
  assert.equal(reloaded.handlers.snapshot().contract, 1);
  reloaded.handlers.menu();
  assert.ok(actionKey(reloaded, "Fly contract 2 · Harbor Ledger"));
  reloaded.actions[actionKey(reloaded, "Sound: On")]();
  assert.equal(reloaded.sound, false);
  assert.ok(actionKey(reloaded, "Sound: Off"), "sound label refreshes");
  reloaded.actions[actionKey(reloaded, "Music: On")]();
  assert.ok(actionKey(reloaded, "Music: Off"), "music toggle refreshes");
  assert.equal(saves.get("music"), false);
});

test("crashing through a hazard ends the contract with Retry and does not unlock the next route", () => {
  const saves = new Map();
  const game = makeGame(saves);
  game.actions[actionKey(game, "Fly contract 1")]();
  // Stay low so the first hill at x=500 blocks the plane.
  game.keys.add("ArrowDown");
  let guard = 0;
  while (!game.handlers.snapshot().resultShown && guard++ < 120 * 30) game.handlers.update(1 / 120);
  game.keys.delete("ArrowDown");
  assert.ok(guard < 120 * 30, "failed flight resolves");
  const snap = game.handlers.snapshot();
  assert.equal(snap.plane.crashed, true);
  assert.match(game.title, /Delivery failed/);
  assert.match(game.info, /Struck|Ground|Overshot|Hard landing/);
  assert.equal(saves.has("progress"), false, "failed contract writes no progress");
  assert.ok(game.actions["Retry contract"]);
  game.actions["Retry contract"]();
  assert.equal(game.handlers.snapshot().plane.crashed, false);
  assert.equal(game.handlers.snapshot().plane.time, 0);
  assert.equal(game.handlers.snapshot().contract, 0);
});
