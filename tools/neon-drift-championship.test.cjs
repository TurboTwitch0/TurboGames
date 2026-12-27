const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const N = require("../games/arcade/neon-drift-championship.js");
const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "neon-drift-championship.js"), "utf8");
const TAU = Math.PI * 2;
const wrap = (v, n) => ((v % n) + n) % n;
const angle = v => wrap(v + Math.PI, TAU) - Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function driveLap(def, upgrades = {}, drift = false) {
  const track = N.buildCircuit(def);
  const car = N.createCar(track);
  const input = { gas: true, brake: false, steer: 0, drift: false };
  let guard = 0;
  while (!car.done && guard++ < 120 * 120) {
    const p = track.path[(car.index + 18) % track.count];
    const diff = angle(Math.atan2(p.y - car.y, p.x - car.x) - car.heading);
    input.steer = clamp(diff * 3.4, -1, 1);
    input.drift = drift && car.speed > 50 && (car.ticks % 220 < 70);
    N.stepCar(track, car, input, upgrades);
  }
  return { track, car };
}

test("all three Neon Drift circuits are distinct and complete with forwards sector progress", () => {
  const layouts = new Set();
  for (const def of N.circuits) {
    const { track, car } = driveLap(def);
    assert.equal(car.done, true, def.name);
    assert.equal(car.resets, 0, def.name + " autopilot stays on the road");
    assert.equal(car.sector, 4);
    assert.equal(car.progress, 1);
    assert.ok(car.ticks > 120 * 14 && car.ticks < 120 * 30);
    const seconds = car.ticks * N.TICK;
    assert.ok(seconds <= def.medals[2], "lap earns at least a bronze medal");
    assert.notEqual(N.medalFor(def, seconds), "Finisher");
    layouts.add(track.length.toFixed(1) + ":" + track.count);
  }
  assert.equal(layouts.size, 3, "circuits have different geometry");
});

test("drifting produces real slide, drift points and turbo upgrades scale rewards", () => {
  const def = N.circuits[0];
  const gripLap = driveLap(def);
  const driftLap = driveLap(def, { engine: 0, grip: 0, turbo: 0 }, true);
  assert.equal(gripLap.car.done, true);
  assert.equal(driftLap.car.done, true);
  assert.equal(gripLap.car.driftScore, 0);
  assert.ok(driftLap.car.driftScore > 20, "held handbrake turns score drift points");
  const stockReward = N.rewardFor(def, driftLap.car, { engine: 0, grip: 0, turbo: 0 });
  const turboReward = N.rewardFor(def, driftLap.car, { engine: 0, grip: 0, turbo: 3 });
  assert.ok(turboReward > stockReward, "turbo kit increases credit earnings");
  const fast = driveLap(def, { engine: 3, grip: 3, turbo: 3 });
  assert.ok(fast.car.ticks < gripLap.car.ticks, "fully upgraded car laps faster than stock");
});

test("leaving the road or spinning into a wall snaps the car back with a recovery penalty", () => {
  const track = N.buildCircuit(N.circuits[0]);
  const car = N.createCar(track);
  for (let i = 0; i < 900; i++) N.stepCar(track, car, { gas: true, brake: false, steer: -1, drift: false }, {});
  assert.ok(car.resets > 0, "full lock into the barrier triggers recovery");
  assert.ok(Number.isFinite(car.x) && Number.isFinite(car.y));
  assert.ok(car.speed < 30 && car.cooldown >= 0);
  assert.ok(Math.abs(car.offset) < N.circuits[0].half);
});

test("saved lap validation and ghost interpolation reject broken traces and follow real samples", () => {
  const { car } = driveLap(N.circuits[0]);
  const lap = { ticks: car.ticks, trace: car.trace, at: 5 };
  assert.equal(N.validLap(lap), true);
  assert.equal(N.validLap({ ...lap, ticks: 20 }), false);
  assert.equal(N.validLap({ ...lap, trace: lap.trace.slice(0, -3).concat([99999]) }), false);
  assert.equal(N.ghostAt(lap, -1), null);
  assert.equal(N.ghostAt(lap, lap.ticks + 1), null);
  const a = N.ghostAt(lap, 60), b = N.ghostAt(lap, 63), mid = N.ghostAt(lap, 63);
  assert.ok(a && b && mid);
  assert.ok(Number.isFinite(a.heading) && Math.hypot(a.x - b.x, a.y - b.y) < 80);
  assert.deepEqual(mid, b, "ghost is stable for the same tick");
});

function makeGame(saves = new Map(), options = {}) {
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
    createArcade: (name, title) => { assert.equal(name, "neon-drift-championship"); assert.equal(title, "Neon Drift Championship"); return game; },
    window: windowObj, performance: { now: () => 0 }, matchMedia: () => ({ matches: false }),
    structuredClone, Math, Date
  }, { filename: "neon-drift-championship.js" });
  game.posted = posted; game.tones = tones;
  return game;
}
function actionKey(game, prefix) {
  const key = Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix));
  assert.ok(key, "Missing action " + prefix + " in " + Object.keys(game.actions).join(", "));
  return key;
}
function driveWithKeyboard(game) {
  let guard = 0;
  while (!game.handlers.snapshot().resultShown && guard++ < 120 * 60) {
    const snap = game.handlers.snapshot();
    if (snap.car && !snap.car.done && snap.target) {
      const diff = angle(Math.atan2(snap.target.y - snap.car.y, snap.target.x - snap.car.x) - snap.car.heading);
      game.keys.delete("ArrowLeft"); game.keys.delete("ArrowRight");
      if (diff > 0.035) game.keys.add("ArrowRight");
      else if (diff < -0.035) game.keys.add("ArrowLeft");
      game.keys.add("ArrowUp");
    }
    game.handlers.update(1 / 120);
  }
  assert.ok(guard < 120 * 60, "keyboard race finishes");
}

test("Neon Drift menu, lap save, ghost, credits, upgrades and sound settings persist in the real UI flow", () => {
  const saves = new Map();
  const game = makeGame(saves);
  assert.equal(game.title, "Neon Drift Championship");
  assert.equal(game.controlDefs.length, 4);
  assert.match(game.info, /drift|Space/i);
  assert.equal(Object.keys(game.actions).filter(k => /Loop|Carousel|Gauntlet/.test(k)).length, 3);
  assert.ok(game.actions["Upgrades"]);
  assert.ok(actionKey(game, "Sound: On"));
  assert.ok(actionKey(game, "Music: On"));

  // The on-screen GAS button feeds the same input state as the keyboard.
  game.actions[actionKey(game, "Midnight Loop")]();
  assert.equal(game.playing, true);
  const gasButton = game.controlButtons[2];
  gasButton.listeners.pointerdown[0]({ button: 0, pointerId: 7, preventDefault() {} });
  for (let i = 0; i < 30; i++) game.handlers.update(1 / 120);
  assert.ok(game.handlers.snapshot().car.speed > 1, "touch gas accelerates the car");
  gasButton.listeners.pointerup[0]({ pointerId: 7 });
  // Restart from the shared pause flow resets the lap cleanly.
  game.handlers.start();
  assert.equal(game.handlers.snapshot().car.ticks, 0);

  driveWithKeyboard(game);
  assert.equal(game.handlers.snapshot().resultShown, true);
  assert.match(game.title, /^(Gold|Silver|Bronze|Finisher) · /);
  assert.match(game.title, /Gold/, "stock autopilot lap earns gold");
  const lap = saves.get("best-0");
  assert.ok(N.validLap(lap));
  assert.equal(saves.get("credits"), game.handlers.snapshot().credits);
  assert.ok(saves.get("credits") >= 100);
  assert.ok(game.posted.includes("neon-drift-finish"), "Passport achievement is posted");
  assert.ok(game.tones.length > 5, "music and engine cues use original WebAudio tones");

  game.actions["Race again"]();
  const restarted = game.handlers.snapshot();
  assert.equal(restarted.car.ticks, 0);
  assert.equal(restarted.resultShown, false);
  assert.equal(restarted.records[0].ticks, lap.ticks);
  // Replay uses the saved ghost record.
  const ghost = N.ghostAt(lap, 180);
  assert.ok(ghost && Number.isFinite(ghost.x));

  // Buy an engine upgrade and verify it survives a fresh load.
  const before = restarted.credits;
  game.handlers.menu();
  game.actions["Upgrades"]();
  const engineKey = actionKey(game, "Engine · Lv 0/3 · 100 cr");
  // One gold lap awards enough credits for the first engine.
  assert.ok(before >= 100, "credits cover first upgrade");
  assert.equal(typeof game.actions[engineKey], "function");
  game.actions[engineKey]();
  assert.equal(saves.get("upgrades").engine, 1);
  assert.equal(saves.get("credits"), before - 100);
  assert.match(game.title, /Upgrade Garage/);
  game.actions["Back"]();
  const reloaded = makeGame(saves);
  assert.match(actionKey(reloaded, "Midnight Loop"), /Gold · /);
  assert.ok(reloaded.handlers.snapshot().credits === before - 100);
  assert.equal(actionKey(reloaded, "Sound: On").length > 0, true);
  reloaded.actions[actionKey(reloaded, "Sound: On")]();
  assert.equal(reloaded.sound, false);
  assert.ok(actionKey(reloaded, "Sound: Off"), "sound label refreshes after toggle");
  reloaded.actions[actionKey(reloaded, "Music: On")]();
  assert.equal(saves.has("music"), true);
  assert.ok(actionKey(reloaded, "Music: Off"), "music setting refreshes and persists");
  reloaded.actions[actionKey(reloaded, "Midnight Loop")]();
  assert.equal(reloaded.handlers.snapshot().upgrades.engine, 1, "upgraded engine is used by the race");
});
