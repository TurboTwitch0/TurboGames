const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "lantern-depths.js"), "utf8");

function makeGame(saves = new Map(), posted = []) {
  const game = {
    w: 390, h: 720, keys: new Set(), reduceMotion: false, playing: false, clock: 0,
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
      game.title = title; game.kicker = kicker; game.info = info; game.nextView = nextView;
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
      assert.equal(name, "lantern-depths");
      assert.equal(title, "Lantern Depths");
      return game;
    },
    window: windowObj,
    performance: { now: () => game.clock * 1000 },
    matchMedia: () => ({ matches: false }),
    Math, structuredClone, console
  }, { filename: "lantern-depths.js" });
  return game;
}

function snap(game) { return JSON.parse(JSON.stringify(game.handlers.snapshot())); }
function actionKey(game, prefix) {
  return Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix));
}
function tick(game, seconds) {
  const n = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < n; i++) game.handlers.update(1 / 60);
}
function waitIdle(game, guard = 90) {
  let n = 0;
  while (n++ < guard) {
    const s = snap(game);
    if (!s.player.moving) break;
    game.handlers.update(1 / 60);
  }
  return snap(game);
}
function stepDir(game, dx, dy) {
  const code = dx === 1 ? "ArrowRight" : dx === -1 ? "ArrowLeft" : dy === 1 ? "ArrowDown" : "ArrowUp";
  game.handlers.key(code);
  return waitIdle(game);
}
function stepTo(game, x, y) {
  let s = snap(game);
  stepDir(game, x - s.player.x, y - s.player.y);
  s = snap(game);
  assert.equal(s.player.x, x, "Moved to column " + x);
  assert.equal(s.player.y, y, "Moved to row " + y);
  return s;
}

// Independent cave planner. It uses the snapshot grid and avoids hazards and
// ice; hidden walls (?) are treated as passable because the autopilot pulses
// before stepping through them.
function planPath(s, target, opts = {}) {
  const rows = s.rows;
  const H = rows.length, W = rows[0].length;
  const blocked = new Set(["#", "T", "^", "L", "G", "I"]);
  if (opts.allowIce) blocked.delete("I");
  const reveal = new Set(s.revealedTreasures || []);
  const start = s.player.x + "," + s.player.y;
  const key = target.x + "," + target.y;
  const prev = new Map([[start, null]]);
  const queue = [[s.player.x, s.player.y]];
  while (queue.length) {
    const [x, y] = queue.shift();
    if (x + "," + y === key) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = nx + "," + ny;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || prev.has(k)) continue;
      const ch = rows[ny][nx];
      if (blocked.has(ch)) continue;
      if (ch === "T" && !reveal.has(k)) continue;
      prev.set(k, [x, y]);
      queue.push([nx, ny]);
    }
  }
  if (!prev.has(key)) return null;
  const path = [];
  let cur = key;
  while (cur !== start) {
    path.push(cur.split(",").map(Number));
    cur = prev.get(cur).join(",");
  }
  path.reverse();
  return path;
}

function waitForEnergy(game) {
  let guard = 0;
  let s = snap(game);
  while (s.pulseEnergy < s.pulseCost && guard++ < 60 * 20) {
    game.handlers.update(1 / 30);
    s = snap(game);
  }
  assert.ok(s.pulseEnergy >= s.pulseCost, "Lantern recharged enough for a pulse");
}

function pulseAt(game, x, y, wantKey) {
  waitForEnergy(game);
  const before = snap(game);
  game.handlers.key("Space");
  let guard = 0;
  let ok = false;
  while (guard++ < 150) {
    game.handlers.update(1 / 30);
    const s = snap(game);
    if (wantKey) ok = s.revealedTreasures.includes(wantKey);
    else ok = s.rows[y][x] !== "?";
    if (ok) break;
  }
  assert.ok(ok, "Pulse revealed " + (wantKey || x + "," + y));
  assert.ok(snap(game).pulseEnergy < before.pulseEnergy, "Pulse used lantern charge");
}

function playCave(game, caveIndex, expect) {
  let s = snap(game);
  assert.equal(s.cave, caveIndex);
  let guard = 0;
  while (s.mode === "playing" && guard++ < 80) {
    // Choose the nearest remaining crystal; when none remain, head for the gate.
    const crystals = [];
    const treasures = new Set(s.revealedTreasures || []);
    for (let y = 0; y < s.rows.length; y++) for (let x = 0; x < s.rows[y].length; x++) {
      if (s.rows[y][x] === "C") crystals.push({ x, y });
    }
    const targets = crystals.length ? crystals : [{ x: s.exit.x, y: s.exit.y }];
    let best = null;
    for (const t of targets) {
      const p = planPath(s, t);
      if (p && (!best || p.length < best.path.length)) best = { target: t, path: p };
    }
    assert.ok(best, "A route exists in cave " + (caveIndex + 1) + " from " + s.player.x + "," + s.player.y);
    const next = best.path[0];
    const ch = s.rows[next[1]][next[0]];
    if (ch === "?") {
      pulseAt(game, next[0], next[1]);
      s = snap(game);
      assert.notEqual(s.rows[next[1]][next[0]], "?", "Hidden bridge is now open");
      continue;
    }
    stepDir(game, next[0] - s.player.x, next[1] - s.player.y);
    s = snap(game);
    if ((s.mode === "dead" || s.mode === "result") && s.mode !== "playing") break;
  }
  s = snap(game);
  assert.equal(s.mode, "result", "Cave " + (caveIndex + 1) + " is cleared. mode=" + s.mode + " pos=" + s.player.x + "," + s.player.y + " crystalsLeft=" + s.crystalsLeft);
  assert.equal(s.result.win, true);
  assert.equal(s.crystalsCollected, s.crystalsTotal, "Every crystal was collected");
  assert.equal(s.crystalsLeft, 0);
  if (expect) expect(s);
  return s;
}

test("menu, help, reduced flashes and cave select are wired", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  assert.equal(game.title, "Lantern Depths");
  assert.equal(game.nextView, "menu");
  assert.equal(snap(game).mode, "menu");
  assert.ok(actionKey(game, "Enter Sunken Grotto"));
  assert.ok(game.actions["Choose cave"]);
  assert.ok(game.actions["Lantern workshop"]);
  assert.ok(game.actions["How to play"]);
  assert.ok(actionKey(game, "Reduced flashes: Off"));

  // Reduced flashes toggle persists and can be switched back.
  game.actions[actionKey(game, "Reduced flashes:")]();
  assert.equal(snap(game).reducedFlash, true);
  assert.equal(snap(game).progress.reducedFlash, true);
  assert.ok(actionKey(game, "Reduced flashes: On"));
  assert.equal(saves.get("progress").reducedFlash, true);

  // Help returns to the menu.
  game.actions[actionKey(game, "How to play")]();
  assert.equal(snap(game).mode, "help");
  assert.match(game.info, /Hidden treasure/i);
  assert.match(game.info, /Reduced flashes/i);
  game.actions["Back"]();
  assert.equal(snap(game).mode, "menu");

  // Cave select locks caves beyond progress.unlocked.
  game.actions["Choose cave"]();
  assert.equal(snap(game).mode, "caves");
  const locked = game.actionList.find(([label]) => label.startsWith("2. Crystal Caverns"));
  assert.ok(locked && locked[1] === null, "Cave 2 starts locked");
  const first = game.actionList.find(([label]) => label.startsWith("1. Sunken Grotto"));
  assert.equal(typeof first[1], "function");
  const lockedBtn = game.actions[actionKey(game, "2. Crystal Caverns")];
  if (typeof lockedBtn === "function") lockedBtn(); // the shell disables this button
  assert.equal(snap(game).mode, "caves");
  game.actions["Back"]();
  assert.equal(snap(game).mode, "menu");

  // Default touch/keyboard help text exists for the pause screen.
  assert.match(game.handlers.help, /Space pulses/i);
});

test("all four handcrafted caves are cleared with real keyboard input and pulses", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  game.actions[actionKey(game, "Enter Sunken Grotto")]();
  assert.equal(snap(game).mode, "playing");
  assert.equal(snap(game).cave, 0);
  assert.equal(snap(game).rows[7][9], "?", "The hidden bridge starts closed");

  let s = playCave(game, 0);
  assert.equal(s.result.cave, 0);
  assert.ok(s.progress.bestTimes[0] > 0, "Best time saved");
  assert.equal(s.progress.unlocked, 2, "Clearing cave 1 unlocks cave 2");
  assert.equal(posted.filter(m => m.type === "turbogames:achievement" && m.id === "lantern-first-escape").length, 1, "First escape achievement is posted once");
  assert.equal(s.progress.bank, s.crystalsTotal, "Collected crystals go to the persistent bank");

  for (let cave = 1; cave < 4; cave++) {
    assert.ok(actionKey(game, "Next cave"), "Next cave button is offered");
    game.actions["Next cave"]();
    assert.equal(snap(game).mode, "playing");
    assert.equal(snap(game).cave, cave);
    s = playCave(game, cave);
    assert.equal(s.result.cave, cave);
    assert.equal(s.progress.unlocked, Math.min(4, cave + 2));
    assert.ok(s.progress.bestTimes[cave] > 0);
  }
  // Final cave result offers Replay and Menu, not Next cave.
  assert.equal(actionKey(game, "Next cave"), undefined);
  assert.ok(game.actions["Replay"]);
  assert.ok(game.actions["Menu"]);
  game.actions["Menu"]();
  assert.equal(snap(game).mode, "menu");
  const totalCrystals = saves.get("progress").bank;
  assert.ok(totalCrystals >= 14, "Bank holds crystals from all caves: " + totalCrystals);
  assert.equal(saves.get("progress").unlocked, 4);
});

test("hidden treasure is revealed by a pulse and grants the treasure achievement", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  game.actions[actionKey(game, "Enter Sunken Grotto")]();
  let s = snap(game);
  assert.equal(s.rows[1][17], "T", "Treasure starts hidden as rock");
  assert.equal(s.revealedTreasures.length, 0);

  // Go to the tile beside the hidden treasure: (16,1), crossing the hidden bridge.
  const crossing = planPath(s, { x: 16, y: 1 });
  assert.ok(crossing && crossing.some(([x, y]) => s.rows[y][x] === "?"), "Route needs the hidden bridge");
  for (const [x, y] of crossing) {
    s = snap(game);
    if (s.rows[y][x] === "?") { pulseAt(game, x, y); s = snap(game); }
    stepTo(game, x, y);
    s = snap(game);
  }
  assert.equal(s.player.x, 16);
  assert.equal(s.player.y, 1);
  assert.equal(s.treasuresThisRun, 0);
  assert.equal(s.revealedTreasures.includes("17,1"), false);

  // Pulse beside the rock to reveal the treasure, then step onto it.
  pulseAt(game, 17, 1, "17,1");
  s = snap(game);
  assert.equal(s.revealedTreasures.includes("17,1"), true);
  assert.equal(s.treasuresLeft, 1);
  stepTo(game, 17, 1);
  s = snap(game);
  assert.equal(s.treasuresThisRun, 1);
  assert.equal(s.rows[1][17], ".");
  assert.equal(s.progress.treasures[0], 1);
  assert.equal(posted.filter(m => m.type === "turbogames:achievement" && m.id === "lantern-hidden-treasure").length, 1, "Treasure achievement posted");
  assert.ok(s.time > 0);
  assert.equal(saves.get("progress").treasures[0], 1, "Treasure count is saved in progress");
  assert.equal(saves.get("progress").bank, 0, "Treasure is bonus score, not bank crystals");
});
function saveRun(game) { return game.read("run", null); }

test("checkpoint, death, retry and resume keep collected crystals", () => {
  const saves = new Map();
  const game = makeGame(saves, []);
  game.actions[actionKey(game, "Enter Sunken Grotto")]();

  // Collect the crystal at (3,9), then light the checkpoint at (8,9).
  let s = snap(game);
  let path = planPath(s, { x: 3, y: 9 });
  for (const [x, y] of path) stepTo(game, x, y);
  s = snap(game);
  assert.equal(s.crystalsCollected, 1);
  assert.equal(s.crystalsLeft, s.crystalsTotal - 1);

  s = snap(game);
  path = planPath(s, { x: 8, y: 9 });
  assert.ok(path, "Checkpoint reachable");
  for (const [x, y] of path) stepTo(game, x, y);
  s = snap(game);
  assert.deepEqual(s.checkpoint && { x: s.checkpoint.x, y: s.checkpoint.y }, { x: 8, y: 9 });
  assert.equal(s.health, 3);

  // Walk to the floor tile beside the spikes at (2,10), then stand on the spikes.
  s = snap(game);
  const toSpikeSide = planPath(s, { x: 1, y: 10 });
  assert.ok(toSpikeSide);
  for (const [x, y] of toSpikeSide) stepTo(game, x, y);
  stepDir(game, 1, 0); // onto the spikes
  s = snap(game);
  assert.equal(s.player.x, 2);
  assert.equal(s.player.y, 10);
  assert.equal(s.health, 2, "Spikes hurt on arrival");

  let guard = 0;
  while (snap(game).mode === "playing" && guard++ < 60 * 8) game.handlers.update(1 / 60);
  s = snap(game);
  assert.equal(s.mode, "dead", "Standing on spikes drains all hearts");
  assert.equal(s.health, 0);
  assert.equal(game.title, "The dark closes in");
  assert.ok(game.actions["Retry checkpoint"]);
  assert.ok(saveRun(game), "A run was saved on death");
  assert.equal(saveRun(game).cp.x, 8);

  // Retry puts the explorer back at the checkpoint with full health and keeps crystals.
  game.actions["Retry checkpoint"]();
  s = snap(game);
  assert.equal(s.mode, "playing");
  assert.equal(s.health, 3);
  assert.equal(s.player.x, 8);
  assert.equal(s.player.y, 9);
  assert.equal(s.crystalsCollected, 1, "Collected crystal stays collected after retry");
  assert.ok(s.pulseEnergy > 0);

  // Move away, then reload the page: the menu offers Resume and restores the run.
  stepDir(game, 0, -1);
  stepDir(game, 1, 0);
  s = snap(game);
  const savedX = s.player.x, savedY = s.player.y;
  assert.ok(saveRun(game), "Run saved while playing");

  const game2 = makeGame(saves, []);
  assert.ok(actionKey(game2, "Resume Sunken Grotto"), "Menu offers to resume the saved run");
  game2.actions[actionKey(game2, "Resume Sunken Grotto")]();
  const r = snap(game2);
  assert.equal(r.mode, "playing");
  assert.equal(r.cave, 0);
  assert.equal(r.player.x, savedX);
  assert.equal(r.player.y, savedY);
  assert.equal(r.crystalsCollected, 1);
  assert.deepEqual(r.checkpoint && { x: r.checkpoint.x, y: r.checkpoint.y }, { x: 8, y: 9 });
  assert.ok(r.time > 0);
});

test("lantern workshop upgrades cost crystals and change lantern stats", () => {
  const saves = new Map([["progress", {
    unlocked: 4, bestTimes: [20.2, 0, 0, 0], treasures: [1, 0, 0, 0], bank: 12,
    upgrades: { reach: 0, pulse: 0, focus: 0 }, reducedFlash: false
  }]]);
  const game = makeGame(saves, []);
  const before = snap(game);
  assert.equal(before.progress.unlocked, 4);
  assert.ok(Math.abs(before.lightRadius - 2.9) < 1e-9);
  assert.ok(Math.abs(before.pulseRadius - 3.2) < 1e-9);
  assert.ok(Math.abs(before.chargeRate - 8) < 1e-9);
  assert.equal(before.pulseCost, 42);

  game.actions["Lantern workshop"]();
  assert.equal(snap(game).mode, "workshop");
  assert.ok(actionKey(game, "Reach 0/3"));
  // Buy Reach (2), Pulse (2) and Focus (2).
  game.actions[actionKey(game, "Reach 0/3")]();
  let s = snap(game);
  assert.equal(s.upgrades.reach, 1);
  assert.equal(s.bank, 10);
  assert.ok(s.lightRadius > before.lightRadius);
  assert.ok(s.pulseRadius > before.pulseRadius);
  game.actions[actionKey(game, "Pulse 0/3")]();
  s = snap(game);
  assert.equal(s.upgrades.pulse, 1);
  assert.equal(s.bank, 8);
  assert.ok(s.pulseRadius > 3.2 + 0.8);
  game.actions[actionKey(game, "Focus 0/3")]();
  s = snap(game);
  assert.equal(s.upgrades.focus, 1);
  assert.equal(s.bank, 6);
  assert.ok(s.chargeRate > before.chargeRate);
  assert.ok(s.pulseCost < before.pulseCost);

  // Upgrade Reach again (4); the next tier costs 6 and cannot be afforded with 2 left.
  game.actions[actionKey(game, "Reach 1/3")]();
  s = snap(game);
  assert.equal(s.upgrades.reach, 2);
  assert.equal(s.bank, 2);
  const nextReach = game.actionList.find(([label]) => label.startsWith("Reach 2/3"));
  assert.ok(nextReach, "Reach 2/3 listed");
  assert.equal(nextReach[1], null, "Unaffordable upgrade is disabled");
  assert.equal(saves.get("progress").upgrades.reach, 2);
  assert.equal(saves.get("progress").bank, 2);

  // Earn two more crystals by playing, then buy the last Reach tier.
  game.actions["Back"]();
  game.actions["Choose cave"]();
  const cave1 = game.actionList.find(([label]) => label.startsWith("1. Sunken Grotto"));
  assert.equal(cave1[1] !== null, true, "Cleared cave is marked and selectable");
  assert.match(cave1[0], /★/);
  game.actions["Back"]();
  saves.set("progress", { ...saves.get("progress"), bank: 8 });
  const game2 = makeGame(saves, []);
  game2.actions["Lantern workshop"]();
  game2.actions[actionKey(game2, "Reach 2/3")]();
  s = snap(game2);
  assert.equal(s.upgrades.reach, 3);
  assert.equal(s.bank, 2);
  const maxed = game2.actionList.find(([label]) => label.startsWith("Reach"));
  assert.match(maxed[0], /MAX/);
  assert.equal(maxed[1], null);
  // Fully upgraded Reach affects gameplay immediately.
  game2.actions["Back"]();
  assert.equal(snap(game2).mode, "menu");
  game2.actions["Choose cave"]();
  const frozen = game2.actionList.find(([label]) => label.startsWith("4. Frozen Deep"));
  assert.equal(typeof frozen[1], "function");
  frozen[1]();
  assert.equal(snap(game2).mode, "playing");
  assert.ok(snap(game2).lightRadius > 4.2, "Upgraded Reach applies in the cave");
});

test("workshop refuses purchases without enough crystals", () => {
  const saves = new Map([["progress", {
    unlocked: 1, bestTimes: [0, 0, 0, 0], treasures: [0, 0, 0, 0], bank: 1,
    upgrades: { reach: 1, pulse: 0, focus: 0 }, reducedFlash: false
  }]]);
  const game = makeGame(saves, []);
  game.actions["Lantern workshop"]();
  const upgrade = game.actionList.find(([label]) => label.startsWith("Reach"));
  assert.equal(upgrade[1], null, "Disabled when bank is below cost");
  game.handlers.menu();
  game.actions["Lantern workshop"]();
  // No action can be triggered, bank stays untouched.
  assert.equal(snap(game).bank, 1);
  assert.equal(snap(game).upgrades.reach, 1);
});

test("ice slides the explorer one extra tile, and hazards are labelled", () => {
  const saves = new Map([["progress", {
    unlocked: 4, bestTimes: [0, 0, 0, 0], treasures: [0, 0, 0, 0], bank: 0,
    upgrades: { reach: 0, pulse: 0, focus: 0 }, reducedFlash: false
  }]]);
  const game = makeGame(saves, []);
  game.actions["Choose cave"]();
  game.actions[actionKey(game, "4. Frozen Deep")]();
  let s = snap(game);
  assert.equal(s.cave, 3);
  assert.equal(s.caveName, "Frozen Deep");
  stepTo(game, 2, 1);
  stepTo(game, 2, 2);
  assert.equal(snap(game).rows[2][3], "I");
  game.handlers.key("ArrowRight");
  // Let the slide across the ice finish.
  for (let i = 0; i < 120; i++) { game.handlers.update(1 / 60); s = snap(game); if (s.rows[2][6] === "." && s.player.x === 6 && !s.player.moving && i > 12) break; }
  s = snap(game);
  assert.equal(s.player.x, 6, "Slid from the ice onto the far floor");
  assert.equal(s.player.y, 2);
  assert.equal(s.health, 3);

  // Frozen Deep has spike and steam hazards and more than one hidden treasure.
  assert.ok(s.rows.flat().join("").includes("^"));
  assert.ok(s.rows.flat().join("").includes("G"));
  assert.equal(s.treasuresTotal, 2);
  // The spike tile in cave 1 is avoided by the autopilot but hurts when stepped on.
  game.handlers.menu();
});

test("rendering works in every mode and screen size, with and without reduced flashes", () => {
  const saves = new Map([["progress", {
    unlocked: 3, bestTimes: [24, 0, 0, 0], treasures: [1, 0, 0, 0], bank: 3,
    upgrades: { reach: 1, pulse: 0, focus: 0 }, reducedFlash: false
  }]]);
  const game = makeGame(saves, []);
  for (const [w, h] of [[390, 720], [1280, 800], [360, 640], [844, 390]]) {
    game.w = w; game.h = h;
    game.handlers.resize(w, h);
    for (const mode of ["menu", "help", "caves", "workshop"]) {
      if (mode === "menu") game.handlers.menu();
      else if (mode === "help") game.handlers.menu(), game.actions["How to play"]();
      else if (mode === "caves") game.handlers.menu(), game.actions["Choose cave"]();
      else game.handlers.menu(), game.actions["Lantern workshop"]();
      game.handlers.draw(1.25);
    }
    // Reduced flash on.
    game.handlers.menu();
    if (snap(game).reducedFlash === false) game.actions[actionKey(game, "Reduced flashes:")]();
    assert.equal(snap(game).reducedFlash, true);
    game.handlers.draw(2.5);
    // Playing, pulse and cave switch.
    game.actions["Choose cave"]();
    game.actions[actionKey(game, "1. Sunken Grotto")]();
    game.handlers.key("Space");
    game.handlers.update(1 / 60);
    game.handlers.draw(3.0);
    game.handlers.key("ArrowRight");
    game.handlers.update(1 / 60);
    game.handlers.draw(3.2);
    // Pointer swipe and tap.
    game.handlers.down({ x: 100, y: 100, id: 1 });
    game.handlers.move({ x: 40, y: 100, id: 1 });
    waitIdle(game);
    game.handlers.up({ x: 40, y: 100, id: 1 });
    const s = snap(game);
    assert.equal(s.mode, "playing");
    assert.equal(s.cave, 0);
    assert.equal(typeof game.handlers.down, "function");
    assert.equal(typeof game.handlers.move, "function");
    assert.equal(typeof game.handlers.up, "function");
    assert.ok(game.drawCalls.includes("fillText"));
    assert.ok(game.drawCalls.includes("arc"));
    // Use the Pulse control button action directly (real clicks go through the shell).
    const before = snap(game).pulseEnergy;
    if (snap(game).pulseEnergy >= snap(game).pulseCost) {
      game.buttons["Pulse"]();
      assert.ok(snap(game).pulseEnergy < before);
    }
  }
  // Pause-style restart resets the current cave without crashing.
  game.buttons["Restart"]();
  assert.equal(snap(game).mode, "playing");
  assert.equal(snap(game).crystalsCollected, 0);
  assert.equal(snap(game).health, 3);
});
