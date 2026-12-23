const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "switchyard-express.js"), "utf8");

// Independent switch/signal timings used to play each handcrafted yard through
// the public pointer input. Each step is [time, gridX, gridY].
const SOLUTIONS = [
  [[0.1, 5, 4]],
  [[0.1, 3, 4], [0.2, 7, 4], [4.0, 3, 4]],
  [[0.1, 5, 4], [0.2, 8, 4], [2.9, 2, 4], [6.0, 5, 4]],
  [[0.1, 8, 3], [7.0, 5, 3]],
  [[0.2, 8, 4], [0.3, 6, 4], [3.2, 3, 4], [4.0, 3, 4], [8.0, 6, 4]],
  [[0.2, 8, 4], [3.3, 2, 4], [3.5, 2, 4], [5.7, 4, 4], [5.9, 2, 4]],
  [[0.1, 3, 4], [0.2, 8, 4], [0.3, 8, 2]],
  [[0.2, 8, 4], [3.75, 4, 4], [3.8, 2, 4], [4.7, 5, 4], [5.0, 2, 4]],
  [[0.2, 6, 4], [0.3, 8, 4], [1.0, 5, 4], [3.5, 2, 4], [4.4, 2, 4], [8.0, 6, 4], [9.0, 4, 4]],
  [[2.1, 5, 5], [2.2, 5, 5], [2.8, 5, 4], [3.8, 5, 3], [4.4, 5, 5], [7.0, 5, 5]],
  [[0.2, 3, 3], [5.3, 5, 3], [6.2, 5, 3], [6.3, 5, 3], [10.5, 5, 3]],
  [[0.2, 3, 4], [0.3, 4, 4], [0.5, 6, 4], [0.6, 8, 4], [4.5, 4, 4], [5.0, 2, 4], [7.5, 2, 4], [9.5, 6, 4], [11.0, 4, 4], [12.9, 7, 4]]
];

function makeGame(saves = new Map(), posted = []) {
  const game = {
    w: 390, h: 720, keys: new Set(), reduceMotion: true, playing: false, clock: 0,
    tone() {},
    announce(text) { game.status = text; game.announcements.push(text); },
    announcements: [],
    ctx: new Proxy({}, { get: (target, key) => {
      if (key === "measureText") return text => ({ width: String(text).length * 7 });
      if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop() {} });
      if (key === "canvas") return {};
      return (...args) => { game.drawCalls.push(key); return undefined; };
    }, set: () => true }),
    drawCalls: [],
    read(key, fallback) { return saves.has(key) ? structuredClone(saves.get(key)) : fallback; },
    save(key, value) { saves.set(key, structuredClone(value)); },
    stats(...values) { game.hud = values; },
    play() { game.playing = true; },
    show(title, kicker, info, actions, nextView = "menu") {
      game.playing = false;
      game.title = title;
      game.kicker = kicker;
      game.info = info;
      game.nextView = nextView;
      game.actions = Object.fromEntries(actions.map(([key, action]) => [key, action]));
      game.actionList = actions;
    },
    controls(list) {
      game.buttons = Object.fromEntries(list.map(([key, action]) => [key, action]));
      return list.map(() => ({ disabled: false }));
    },
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  const windowObj = { parent: { postMessage: message => posted.push(message) } };
  vm.runInNewContext(SOURCE, {
    createArcade: (name, title) => {
      assert.equal(name, "switchyard-express");
      assert.equal(title, "Switchyard Express");
      return game;
    },
    window: windowObj,
    performance: { now: () => game.clock * 1000 },
    matchMedia: () => ({ matches: false }),
    Math, structuredClone, console
  }, { filename: "switchyard-express.js" });
  return game;
}

function snap(game) { return JSON.parse(JSON.stringify(game.handlers.snapshot())); }

function clickCell(game, x, y) {
  const s = snap(game);
  game.handlers.down({ x: s.origin.x + (x + 0.5) * s.cell, y: s.origin.y + (y + 0.5) * s.cell, id: 1, type: "mouse" });
}

function actionKey(game, prefix) {
  const key = Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix + " ") || name.startsWith(prefix + "·") || name.startsWith(prefix));
  return key;
}

function pickLevel(game, n) {
  if (typeof game.actions["Level select"] !== "function" && game.handlers.menu) game.handlers.menu();
  game.actions["Level select"]();
  const key = actionKey(game, String(n));
  assert.ok(key, "Level " + n + " button exists");
  assert.ok(game.actions[key], "Level " + n + " is unlocked");
  game.actions[key]();
}

// Play a yard with the independent timings above using real cell clicks.
function playYard(game, levelNumber, steps) {
  const queue = steps.slice().sort((p, q) => p[0] - q[0]);
  let next = 0;
  let guard = 0;
  while (snap(game).mode === "playing" && guard++ < 120 * 90) {
    const s = snap(game);
    while (next < queue.length && s.time >= queue[next][0]) {
      clickCell(game, queue[next][1], queue[next][2]);
      next++;
    }
    game.handlers.update(1 / 60);
  }
  assert.notEqual(snap(game).mode, "playing", "Yard " + levelNumber + " finishes within the time limit");
  return snap(game);
}

function maxedProgress() {
  return { stars: Array(12).fill(3), best: Array(12).fill(1200), unlocked: 12, endlessBest: 0 };
}

test("menu, level select and HUD expose the full game structure", () => {
  const posted = [];
  const game = makeGame(new Map(), posted);
  assert.equal(game.title, "Switchyard Express");
  assert.ok(game.actions["Play level 1"]);
  assert.ok(game.actions["Level select"]);
  assert.ok(game.actions["Endless mode"]);
  assert.ok(game.actions["How to play"]);
  assert.equal(snap(game).mode, "menu");
  game.actions["How to play"]();
  assert.equal(snap(game).mode, "help");
  assert.match(game.info, /Trains wait at red signals/i);
  game.actions["Back"]();
  game.actions["Level select"]();
  assert.equal(snap(game).mode, "levels");
  assert.equal(snap(game).progress.unlocked, 1);
  assert.equal(typeof game.actions[actionKey(game, "1")], "function");
  assert.equal(game.actions[actionKey(game, "2")], null, "Level 2 starts locked");
  game.actions["Back"]();
  game.actions["Play level 1"]();
  assert.equal(snap(game).mode, "playing");
  assert.equal(game.playing, true);
  assert.match(game.hud[0], /^1\/12 First Switch/);
  assert.match(game.hud[1], /♥♥♥ · 0\/1/);
  assert.ok(game.buttons.Restart && game.buttons.Hint && game.buttons.Levels);
  game.handlers.snapshot().trains.length; // initial spawn may be empty before time passes
  game.handlers.update(1 / 60);
  assert.equal(game.handlers.snapshot().parTime, 9);
  assert.equal(game.handlers.snapshot().progress.stars.length, 12);
});

test("all 12 handcrafted yards can be completed with real switch clicks for three stars", () => {
  const posted = [];
  const saves = new Map();
  const game = makeGame(saves, posted);
  const seenNames = new Set();
  game.actions["Play level 1"]();
  for (let level = 1; level <= 12; level++) {
    const before = snap(game);
    assert.equal(before.level, level);
    assert.equal(before.hearts, 3);
    assert.equal(before.mode, "playing");
    assert.ok(!seenNames.has(before.name), "Yard name is unique: " + before.name);
    seenNames.add(before.name);
    assert.ok(before.total >= 1);
    assert.ok(before.switches.length >= 1, "Yard " + level + " has a junction");
    const done = playYard(game, level, SOLUTIONS[level - 1]);
    assert.equal(done.mode, "result");
    assert.equal(done.result.win, true, "Yard " + level + " wins");
    assert.equal(done.result.stars, 3, "Yard " + level + " earns three stars (time " + done.time.toFixed(2) + ", mistakes " + done.mistakes + ", par " + done.parTime + ")");
    assert.equal(done.mistakes, 0);
    assert.equal(done.result.delivered, done.total);
    assert.equal(done.lost, 0);
    assert.ok(done.result.time <= done.parTime + 0.01);
    assert.ok(done.progress.stars[level - 1] === 3);
    assert.ok(done.progress.best[level - 1] > 0);
    assert.equal(done.progress.unlocked, Math.min(12, level + 1));
    assert.equal(game.title, "Level complete!");
    assert.equal(saves.get("progress").stars[level - 1], 3);
    if (level < 12) {
      assert.ok(game.actions["Next level"]);
      game.actions["Next level"]();
    } else {
      assert.equal(game.actions["Next level"], undefined);
      assert.equal(done.progress.stars.every(s => s === 3), true);
    }
  }
  assert.equal(saves.get("progress").unlocked, 12);
  assert.ok(posted.some(m => m.type === "turbogames:achievement" && m.id === "switchyard-three-star"));
  // Replaying level 12 from the level picker uses saved progress.
  game.actions["Level select"]();
  assert.ok(actionKey(game, "12"));
  game.actions[actionKey(game, "12")]();
  assert.equal(snap(game).level, 12);
  assert.equal(snap(game).mode, "playing");
});

test("kills, dead ends and wrong stations cost hearts, record mistakes and update stars", () => {
  // Dead end: do nothing on level 1, so the local runs past the junction.
  const saves = new Map();
  const game = makeGame(saves, []);
  game.actions["Play level 1"]();
  let guard = 0;
  while (snap(game).mode === "playing" && guard++ < 60 * 40) game.handlers.update(1 / 60);
  const sawDeadEnd = game.announcements.some(text => /Dead end/.test(text));
  let s = snap(game);
  assert.equal(s.result.win, true, "A yard with one lost train can still close while hearts remain");
  assert.equal(s.delivered, 0);
  assert.equal(s.lost, 1);
  assert.equal(s.mistakes, 1);
  assert.equal(s.hearts, 2);
  assert.equal(s.result.stars, 1, "No deliveries means only one star");
  assert.equal(sawDeadEnd, true, "The lost train reports a dead end");
  assert.equal(s.progress.stars[0], 1);
  assert.equal(s.progress.unlocked, 2);
  assert.equal(s.progress.best[0], 0, "A yard with no deliveries and one mistake keeps no positive best score");

  // Wrong station: on level 2, leave the first junction set for Local after
  // Local has passed it, so the Express also climbs into the Local platform.
  const g2 = makeGame(new Map(), []);
  g2.actions["Play level 1"]();
  playYard(g2, 1, SOLUTIONS[0]);
  g2.actions["Next level"]();
  clickCell(g2, 3, 4); // to local branch for the first train
  clickCell(g2, 7, 4); // to freight/express branch (unused by this test train)
  let sawWrong = false;
  guard = 0;
  while (snap(g2).mode === "playing" && guard++ < 60 * 40) {
    g2.handlers.update(1 / 60);
    const cur = snap(g2);
    if (cur.lost === 1 && cur.delivered === 1) sawWrong = true;
    if (cur.lost === 1 && cur.delivered === 1) break;
  }
  const wrongMsg = g2.announcements.some(text => /Wrong platform|Crash/.test(text));
  s = snap(g2);
  assert.equal(sawWrong, true, "Express entered the Local platform");
  assert.equal(s.mistakes, 1);
  assert.equal(s.hearts, 2);
  assert.equal(s.delivered, 1);
  assert.equal(s.lost, 1);
  assert.equal(wrongMsg, true, "The misrouted train reports a wrong platform or crash");
  assert.equal(s.stations.filter(st => st.type === "local").length, 1);
  assert.equal(s.stations.filter(st => st.type === "express").length, 1);

  // Crash: on level 11 with no switch changes, the Local enters the wrong
  // platform first and then the trains collide on the shared branch.
  const crashSaves = new Map([["progress", maxedProgress()]]);
  const g3 = makeGame(crashSaves, []);
  pickLevel(g3, 11);
  let crashed = false;
  let crashSnap = null;
  guard = 0;
  while (snap(g3).mode === "playing" && guard++ < 60 * 30) {
    g3.handlers.update(1 / 60);
    if (/crash/i.test(g3.status)) { crashed = true; crashSnap = snap(g3); break; }
  }
  assert.equal(crashed, true, "Trains collided on the shared branch");
  assert.match(g3.status, /crash/i);
  assert.ok(crashSnap.lost >= 2, "The crash removes both colliding trains");
  assert.ok(crashSnap.hearts <= 2, "The crash costs a heart");
  // Let the rest of the broken yard run out, then check the blocked result.
  guard = 0;
  while (snap(g3).mode === "playing" && guard++ < 60 * 90) g3.handlers.update(1 / 60);
  s = snap(g3);
  assert.equal(s.mode, "result");
  assert.equal(s.result.win, false);
  assert.equal(s.hearts, 0);
  assert.equal(s.mistakes, 3);
  assert.equal(s.delivered, 0);
});

test("three mistakes end a yard with the blocked overlay and no saved stars", () => {
  const saves = new Map([["progress", maxedProgress()]]);
  const game = makeGame(saves, []);
  pickLevel(game, 11);
  let guard = 0;
  while (snap(game).mode === "playing" && guard++ < 60 * 90) game.handlers.update(1 / 60);
  const s = snap(game);
  assert.equal(s.mode, "result");
  assert.equal(s.result.win, false);
  assert.equal(s.hearts, 0);
  assert.equal(s.mistakes, 3);
  assert.equal(game.title, "Yard blocked");
  assert.equal(typeof game.actions["Retry level"], "function");
  // Retry restores three hearts and the same yard.
  game.actions["Retry level"]();
  assert.equal(snap(game).mode, "playing");
  assert.equal(snap(game).hearts, 3);
  assert.equal(snap(game).level, 11);
  assert.equal(snap(game).time, 0);
});

test("red signals hold trains until toggled green", () => {
  const saves = new Map([["progress", maxedProgress()]]);
  const posted = [];
  const game = makeGame(saves, posted);
  pickLevel(game, 3);
  clickCell(game, 5, 4); // Local branch
  clickCell(game, 8, 4); // Express branch
  let guard = 0;
  while (snap(game).time < 3.1 && guard++ < 60 * 10) game.handlers.update(1 / 60);
  let s = snap(game);
  assert.equal(s.signals[0].red, true);
  const held = s.trains.find(t => t.waiting);
  assert.ok(held, "A train waits at the red signal");
  assert.equal(held.node.x, 2);
  assert.equal(held.node.y, 4);
  assert.equal(held.x, 2);
  assert.equal(s.delivered, 0);
  // Hold for another second: the train must not creep forward.
  for (let i = 0; i < 60; i++) game.handlers.update(1 / 60);
  s = snap(game);
  assert.equal(s.trains.find(t => t.waiting).x, 2);
  assert.equal(s.delivered, 0);
  // Turn the signal green and check the same train departs and delivers.
  clickCell(game, 2, 4);
  s = snap(game);
  assert.equal(s.signals[0].red, false);
  guard = 0;
  let flipped = false;
  while (snap(game).mode === "playing" && guard++ < 60 * 40) {
    if (!flipped && snap(game).time >= 6.85) { clickCell(game, 5, 4); flipped = true; }
    game.handlers.update(1 / 60);
  }
  s = snap(game);
  assert.equal(s.result.win, true);
  assert.equal(s.delivered, 2);
  assert.equal(s.hearts, 3);
  assert.ok(s.time > 5.5);
});

test("keyboard cursor moves over the grid and flips switches and signals", () => {
  const saves = new Map([["progress", maxedProgress()]]);
  const game = makeGame(saves, []);
  pickLevel(game, 1);
  let s = snap(game);
  assert.deepEqual(s.cursor, { x: 5, y: 4 });
  assert.equal(s.switches[0].state, 1);
  game.handlers.key("Space");
  s = snap(game);
  assert.equal(s.switches[0].state, 0);
  // Move away and back, then use Enter and WASD.
  game.handlers.key("ArrowLeft");
  assert.deepEqual(snap(game).cursor, { x: 4, y: 4 });
  game.handlers.key("KeyD");
  assert.deepEqual(snap(game).cursor, { x: 5, y: 4 });
  game.handlers.key("KeyW");
  assert.deepEqual(snap(game).cursor, { x: 5, y: 3 });
  game.handlers.key("ArrowDown");
  assert.deepEqual(snap(game).cursor, { x: 5, y: 4 });
  game.handlers.key("Enter");
  assert.equal(snap(game).switches[0].state, 1);
  // Cursor stops at the yard edges.
  for (let i = 0; i < 20; i++) game.handlers.key("ArrowUp");
  assert.equal(snap(game).cursor.y, 0);
  for (let i = 0; i < 20; i++) game.handlers.key("ArrowLeft");
  assert.equal(snap(game).cursor.x, 0);

  // Signal toggling through the cursor on level 3.
  pickLevel(game, 3);
  let cur = snap(game).cursor;
  assert.deepEqual(cur, { x: 2, y: 4 }, "First interactive control is the signal");
  assert.equal(snap(game).signals[0].red, true);
  game.handlers.key("Space");
  assert.equal(snap(game).signals[0].red, false);
  game.handlers.key("Space");
  assert.equal(snap(game).signals[0].red, true);
  game.handlers.key("ArrowRight");
  assert.deepEqual(snap(game).cursor, { x: 3, y: 4 });
});

test("saved progress, best scores and stars persist across sessions", () => {
  const saves = new Map();
  const first = makeGame(saves, []);
  first.actions["Play level 1"]();
  playYard(first, 1, SOLUTIONS[0]);
  assert.equal(typeof first.actions["Next level"], "function");
  first.actions["Next level"]();
  playYard(first, 2, SOLUTIONS[1]);
  const saved = saves.get("progress");
  assert.equal(saved.unlocked, 3);
  assert.equal(saved.stars[0], 3);
  assert.equal(saved.stars[1], 3);
  assert.ok(saved.best[0] > 0 && saved.best[1] > 0);

  const second = makeGame(saves, []);
  assert.ok(second.actions["Play level 3"], "Continue label reflects saved unlock");
  assert.match(second.hud[1], /2 \/ 12 cleared/);
  second.actions["Level select"]();
  assert.equal(typeof second.actions[actionKey(second, "3")], "function");
  assert.equal(second.actions[actionKey(second, "4")], null);
  // Replaying level 1 with a mistake must not erase the three-star record or the best score.
  const bestBefore = saves.get("progress").best[0];
  second.actions[actionKey(second, "1")]();
  let guard = 0;
  while (snap(second).mode === "playing" && guard++ < 60 * 40) second.handlers.update(1 / 60);
  const s = snap(second);
  assert.equal(s.result.stars, 1);
  assert.equal(s.progress.stars[0], 3);
  assert.equal(s.progress.best[0], bestBefore);
  assert.equal(s.progress.unlocked, 3);
});

test("Endless mode cycles yards, delivers ten trains, saves the best and posts the achievement", () => {
  const posted = [];
  const saves = new Map();
  const game = makeGame(saves, posted);
  game.actions["Endless mode"]();
  assert.equal(snap(game).mode, "playing");
  assert.equal(snap(game).endless, true);
  assert.equal(game.hud[2], "Best 0");
  game.buttons.Hint();
  assert.match(game.status, /Hints are available in the story yards/);
  let guard = 0;
  let sawSecondLayout = false;
  while (snap(game).mode === "playing" && guard++ < 60 * 120) {
    let s = snap(game);
    if (s.layout >= 1) sawSecondLayout = true;
    if (s.deliveries >= 10) break;
    const sw = s.switches[0];
    const upStation = s.stations.find(st => st.y < sw.y);
    const approaching = s.trains
      .filter(t => t.node && t.next && t.node.y === sw.y && t.node.x < sw.x && t.next.x > t.node.x)
      .sort((p, q) => q.x - p.x);
    if (approaching.length) {
      const lead = approaching[0];
      const desired = lead.type === upStation.type ? 0 : 2;
      let tries = 0;
      while (s.switches[0].state !== desired && tries++ < 3) {
        clickCell(game, sw.x, sw.y);
        s = snap(game);
      }
    }
    game.handlers.update(1 / 60);
  }
  const s = snap(game);
  assert.ok(s.deliveries >= 10, "Autopilot delivered at least ten trains, got " + s.deliveries);
  assert.equal(sawSecondLayout, true, "Endless cycled to the next handcrafted yard");
  assert.equal(s.hearts, 3, "Autopilot preserved all hearts");
  assert.ok(s.progress.endlessBest >= 10);
  assert.ok(saves.get("progress").endlessBest >= 10);
  assert.ok(posted.some(m => m.type === "turbogames:achievement" && m.id === "switchyard-endless-10"));
  assert.ok(posted.some(m => m.type === "turbogames:achievement" && m.id === "switchyard-three-star") === false);

  // Continue until the run is ended deliberately by routing trains wrong.
  guard = 0;
  while (snap(game).mode === "playing" && guard++ < 60 * 180) {
    let cur = snap(game);
    const sw = cur.switches[0];
    // Always force the dead-end state (1) so trains are lost.
    let tries = 0;
    while (cur.switches[0].state !== 1 && tries++ < 4) {
      clickCell(game, sw.x, sw.y);
      cur = snap(game);
    }
    game.handlers.update(1 / 60);
  }
  const over = snap(game);
  assert.equal(over.mode, "result");
  assert.equal(over.hearts, 0);
  assert.equal(game.title, "Endless over");
  assert.ok(over.progress.endlessBest >= 10);
  assert.equal(typeof game.actions["Try again"], "function");

  // A fresh session sees the saved Endless best and can try again.
  const again = makeGame(saves, []);
  assert.match(again.hud[2], /Endless best 1[0-9]/);
  again.actions["Endless mode"]();
  assert.equal(snap(again).deliveries, 0);
  assert.equal(snap(again).hearts, 3);
  assert.match(again.hud[0], /Endless · Yard 1/);
});

test("Endless mode ends after three lost trains and records the score", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  game.actions["Endless mode"]();
  let guard = 0;
  while (snap(game).mode === "playing" && guard++ < 60 * 90) game.handlers.update(1 / 60);
  const s = snap(game);
  assert.equal(s.mode, "result");
  assert.equal(s.hearts, 0);
  assert.equal(s.mistakes, 3);
  assert.equal(s.deliveries, 0);
  assert.equal(s.progress.endlessBest, 0);
  assert.equal(game.title, "Endless over");
  assert.equal(saves.get("progress").endlessBest, 0);
  assert.equal(posted.filter(m => m.id === "switchyard-endless-10").length, 0);
});

test("restart and level buttons work from the in-game touch controls", () => {
  const saves = new Map([["progress", maxedProgress()]]);
  const game = makeGame(saves, []);
  pickLevel(game, 12);
  // Advance and flip a switch, then use Restart.
  for (let i = 0; i < 30; i++) game.handlers.update(1 / 60);
  clickCell(game, 4, 4);
  assert.equal(snap(game).switches.find(s => s.x === 4 && s.y === 4).state, 1);
  game.buttons.Restart();
  let s = snap(game);
  assert.equal(s.time, 0);
  assert.equal(s.mode, "playing");
  assert.equal(s.switches.find(p => p.x === 4 && p.y === 4).state, 0);
  // Hint highlights controls for a few seconds without changing their state.
  game.handlers.update(1 / 60);
  game.buttons.Hint();
  assert.match(game.status, /Hint/);
  assert.equal(snap(game).switches.find(p => p.x === 4 && p.y === 4).state, 0);
  // Levels button opens the picker and clears the yard state.
  game.buttons.Levels();
  s = snap(game);
  assert.equal(s.mode, "levels");
  assert.equal(game.title, "Level Select");
  assert.ok(actionKey(game, "1"));
});

test("trains move, stop, deliver and render without throwing", () => {
  const saves = new Map([["progress", maxedProgress()]]);
  const game = makeGame(saves, []);
  pickLevel(game, 2);
  game.handlers.resize(1280, 800);
  assert.ok(game.handlers.snapshot().cell >= 18);
  clickCell(game, 3, 4);
  clickCell(game, 7, 4);
  game.handlers.update(0.05);
  for (let i = 0; i < 290; i++) game.handlers.update(1 / 60);
  const s = snap(game);
  assert.equal(s.trains.length, 2, "Both trains are on the rails");
  assert.ok(s.trains[0].x > 0);
  assert.equal(s.mode, "playing");
  game.handlers.draw(1.25);
  assert.ok(game.drawCalls.length > 20, "The canvas renderer draws the yard");
});
