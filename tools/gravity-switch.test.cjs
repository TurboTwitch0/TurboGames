const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "gravity-switch.js"), "utf8");

function makeGame(saves = new Map(), posted = [], options = {}) {
  const gradient = { addColorStop() {} };
  const game = {
    w: 390, h: 720, keys: new Set(), reduceMotion: true, playing: false, touch: false,
    particleRate: 1, sound: true,
    tone() {}, announce(text) { game.status = text; },
    ctx: new Proxy({}, {
      get(target, key) {
        if (key === "measureText") return text => ({ width: String(text).length * 7 });
        if (key === "createLinearGradient" || key === "createRadialGradient") return () => gradient;
        if (key === "canvas") return {};
        return () => {};
      },
      set() { return true; }
    }),
    read(key, fallback) { return saves.has(key) ? structuredClone(saves.get(key)) : fallback; },
    save(key, value) { saves.set(key, structuredClone(value)); },
    stats(...values) { game.hud = values; },
    play() { game.playing = true; game.handlers.resume?.(); },
    pause() { game.playing = false; },
    postAchievement(id) { posted.push(id); },
    toggleSound() { this.sound = !this.sound; return this.sound; },
    show(title, kicker, info, actions, nextView = "menu") {
      game.playing = false;
      game.title = title; game.kicker = kicker; game.info = info; game.nextView = nextView;
      game.actions = Object.fromEntries(actions.map(([label, action]) => [label, action]));
      game.actionList = actions;
    },
    controls(list) {
      game.buttons = Object.fromEntries(list.map(([label, action]) => [label, action]));
      return list.map(() => ({
        disabled: false, attributes: {},
        addEventListener() {}, setAttribute(k, v) { this.attributes[k] = v; },
        classList: { toggle() {} }
      }));
    },
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  vm.runInNewContext(SOURCE, {
    createArcade: (id, title) => {
      assert.equal(id, "gravity-switch");
      assert.equal(title, "Gravity Switch");
      return game;
    },
    window: options.window,
    performance: { now: () => 0 },
    matchMedia: () => ({ matches: false }),
    setTimeout, clearTimeout, Math, structuredClone, console
  }, { filename: "gravity-switch.js" });
  return game;
}

function actionKey(game, prefix) {
  return Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix + " ") || name.startsWith(prefix));
}
function advance(game, seconds, fps = 60) {
  for (let i = 0; i < Math.round(seconds * fps); i++) game.handlers.update(1 / fps);
}

test("menu, level select, saved progression and sound controls use the real shell contract", () => {
  const saves = new Map();
  const game = makeGame(saves);
  assert.equal(game.title, "Gravity Switch");
  assert.ok(game.actions["Play level 1"]);
  assert.ok(game.actions["Level select"]);
  assert.equal(game.hud[0], "Gravity Switch");
  game.actions["Music: On"]();
  assert.equal(saves.get("musicOn"), false);
  assert.ok(game.actions["Music: Off"]);
  game.actions["Sound: On"]();
  assert.equal(game.sound, false);
  assert.ok(game.actions["Sound: Off"]);
  game.actions["Level select"]();
  assert.equal(game.title, "Level select");
  assert.equal(typeof game.actions[actionKey(game, "1")], "function");
  assert.equal(game.actions[actionKey(game, "2")], null, "Level 2 starts locked");
  game.actions.Back();
  assert.ok(game.actions["Play level 1"]);
  // Damaged saves must not break the menu or open later levels early.
  const broken = makeGame(new Map([["records", "not-an-array"], ["unlocked", 999], ["currentLevel", -4]]));
  assert.ok(broken.actions["Play level 1"]);
  broken.actions["Level select"]();
  assert.equal(broken.actions[actionKey(broken, "2")], null);
});

test("reversing gravity lands the robot on the ceiling, and jumping works in both directions", () => {
  const game = makeGame();
  game.actions["Play level 1"]();
  let s = game.handlers.snapshot();
  assert.equal(s.mode, "playing");
  assert.equal(s.player.gravity, 1);
  assert.ok(Math.abs(s.player.y - 525) < .01);
  game.handlers.key("KeyG");
  advance(game, 1.4);
  s = game.handlers.snapshot();
  assert.equal(s.player.gravity, -1);
  assert.equal(s.player.grounded, true);
  assert.ok(Math.abs(s.player.y - 15) < .8, "robot rests under the ceiling: " + s.player.y);
  assert.ok(Math.abs(s.player.x - 64) < 1, "no horizontal input should not move the robot");
  // Jumping while upside down pushes toward the floor.
  game.handlers.key("Space");
  advance(game, .12);
  s = game.handlers.snapshot();
  assert.ok(s.player.vy > 0 && s.player.y > 20, "upside-down jump moves downward");
  advance(game, 1.3);
  s = game.handlers.snapshot();
  assert.equal(s.player.grounded, true);
  assert.ok(Math.abs(s.player.y - 15) < .8, "robot falls back to the ceiling");
  // Flip down and land on the station floor.
  game.handlers.key("KeyG");
  advance(game, 1.4);
  s = game.handlers.snapshot();
  assert.equal(s.player.gravity, 1);
  assert.equal(s.player.grounded, true);
  assert.ok(Math.abs(s.player.y - 525) < .8, "robot lands on the floor: " + s.player.y);
  // A normal jump rises away from the floor.
  game.handlers.key("Space");
  advance(game, .12);
  s = game.handlers.snapshot();
  assert.ok(s.player.vy < 0 && s.player.y < 515, "normal jump moves upward");
  // Draw and resize must work at phone and landscape sizes.
  game.handlers.resize(844, 390);
  assert.doesNotThrow(() => game.handlers.draw(1.2));
});

test("level 1 can be finished with all three shards for three stars, unlocking level 2 and posting the Passport milestone", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  game.actions["Play level 1"]();
  game.keys.add("ArrowRight");
  let guard = 0;
  while (game.handlers.snapshot().mode === "playing" && guard++ < 1500) {
    const s = game.handlers.snapshot();
    // Collect the floor shard, flip up, collect the ceiling shard, flip down
    // over the last floor shard, then roll into the exit portal.
    if (s.shards[0] && !s.shards[1] && s.player.gravity === 1 && s.player.x > 300) game.handlers.key("KeyG");
    if (s.player.gravity === -1 && s.player.x > 556) game.handlers.key("KeyG");
    game.handlers.update(1 / 60);
  }
  const s = game.handlers.snapshot();
  assert.equal(s.mode, "result");
  assert.equal(game.title, "Level complete!");
  assert.deepEqual(JSON.parse(JSON.stringify(s.shards)), [true, true, true]);
  assert.match(game.info, /★★★/);
  assert.ok(s.time > 3 && s.time < 14, "level time should beat par: " + s.time);
  assert.equal(s.unlocked, 2);
  assert.equal(s.records[0].stars, 3);
  assert.equal(s.records[0].shards, 3);
  assert.deepEqual(saves.get("records")[0], JSON.parse(JSON.stringify(s.records[0])));
  assert.equal(saves.get("unlocked"), 2);
  assert.equal(saves.get("currentLevel"), 1);
  assert.deepEqual(posted, ["gravity-switch-flip"]);
  assert.ok(game.actions["Next level"]);
  // Reloading restores records and unlock state.
  const next = makeGame(saves, []);
  assert.ok(next.actions["Play level 2"]);
  next.actions["Level select"]();
  assert.equal(typeof next.actions[actionKey(next, "2")], "function");
  assert.equal(next.actions[actionKey(next, "3")], null);
  next.actions[actionKey(next, "2")]();
  assert.equal(next.handlers.snapshot().levelIndex, 1);
  assert.equal(next.handlers.snapshot().mode, "playing");
});

test("hazards send the robot to the last respawn point, and restart resets the current level", () => {
  const done = { stars: 1, time: 8, shards: 1 };
  const saves = new Map([["unlocked", 2], ["currentLevel", 1], ["records", [done, null]]]);
  const game = makeGame(saves);
  game.actions["Play level 2"]();
  game.keys.add("ArrowRight");
  let guard = 0;
  while (game.handlers.snapshot().respawns === 0 && guard++ < 360) game.handlers.update(1 / 60);
  let s = game.handlers.snapshot();
  assert.ok(s.respawns >= 1, "running into the first spike must respawn the robot");
  assert.ok(Math.abs(s.player.x - 64) < 3, "respawn returns to the level start");
  assert.ok(Math.abs(s.player.y - 525) < 1);
  assert.ok(s.time > 0);
  game.handlers.start();
  s = game.handlers.snapshot();
  assert.equal(s.levelIndex, 1);
  assert.equal(s.mode, "playing");
  assert.equal(s.respawns, 0);
  assert.ok(Math.abs(s.player.x - 64) < .01);
  assert.equal(s.time, 0);
});

test("checkpoints move the respawn point and shards persist after a respawn", () => {
  const done = { stars: 1, time: 9, shards: 1 };
  const saves = new Map([["unlocked", 5], ["currentLevel", 4], ["records", [done, done, done, done, null]]]);
  const game = makeGame(saves);
  game.actions["Play level 5"]();
  // Flip up before the ceiling spikes, collect the ceiling shard, stay on the
  // ceiling until the spikes end, then drop to the floor checkpoint at x=600.
  game.keys.add("ArrowRight");
  let guard = 0, flippedUp = false, flippedDown = false;
  while (game.handlers.snapshot().mode === "playing" && guard++ < 1200) {
    const s = game.handlers.snapshot();
    if (!flippedUp && s.player.gravity === 1 && s.player.x > 96) { flippedUp = true; game.handlers.key("KeyG"); }
    if (!flippedDown && s.player.gravity === -1 && s.player.x > 550) { flippedDown = true; game.handlers.key("KeyG"); }
    game.handlers.update(1 / 60);
    if (game.handlers.snapshot().checkpoints[0].active) break;
  }
  const s = game.handlers.snapshot();
  assert.equal(s.mode, "playing");
  assert.equal(s.checkpoints[0].active, true, "checkpoint becomes active when reached");
  assert.deepEqual(JSON.parse(JSON.stringify(s.respawn)), { x: 700, y: 285, gravity: 1 });
  assert.equal(s.shards[0], true, "ceiling shard was collected before the checkpoint");
  assert.equal(s.shards[2], true, "second ceiling shard was collected before the checkpoint");
});

test("all 12 levels have safe starts, exits, checkpoints and in-bounds shards and hazards", () => {
  const names = new Set();
  for (let n = 1; n <= 12; n++) {
    const done = { stars: 1, time: 10, shards: 1 };
    const records = Array.from({ length: 12 }, (_, i) => i < n - 1 ? done : null);
    const game = makeGame(new Map([["records", records], ["currentLevel", n - 1]]));
    assert.ok(game.actions[`Play level ${n}`], "level " + n + " is offered");
    game.actions[`Play level ${n}`]();
    const s = game.handlers.snapshot();
    assert.ok(!names.has(s.levelName), "level name is unique: " + s.levelName);
    names.add(s.levelName);
    assert.equal(s.levelIndex, n - 1);
    assert.equal(s.mode, "playing");
    assert.ok(Math.abs(s.player.x - 64) < .01 && Math.abs(s.player.y - 525) < .01, "safe floor start");
    assert.ok(s.exit[0] > 880 && s.exit[0] < 950, "exit sits near the right edge");
    assert.equal(s.exit[1] === 510 || s.exit[1] === 30, true, "exit sits on the floor or ceiling");
    // Hazards cannot cover the start, a checkpoint, a shard or the exit lane.
    for (const hz of s.obstacles.hazards) {
      assert.ok(hz.x >= 0 && hz.x + hz.w <= 960 && hz.y >= 0 && hz.y + hz.h <= 540);
      assert.equal(64 + 13 > hz.x && 64 - 13 < hz.x + hz.w && 525 + 15 > hz.y && 525 - 15 < hz.y + hz.h, false, "spawn is clear on level " + n);
      const exitLane = s.exit[1] === 510 ? [510, 540] : [0, 30];
      if (hz.y === exitLane[0] && hz.h === 30) {
        assert.equal(s.exit[0] + 34 > hz.x && s.exit[0] - 34 < hz.x + hz.w, false, "exit lane is clear on level " + n);
      }
    }
    for (const cp of s.checkpoints) {
      assert.ok(cp.x > 16 && cp.x < 944 && cp.y >= 15 && cp.y <= 525);
      for (const hz of s.obstacles.hazards) {
        assert.equal(cp.x + 13 > hz.x && cp.x - 13 < hz.x + hz.w && cp.y + 15 > hz.y && cp.y - 15 < hz.y + hz.h, false, "checkpoint is clear on level " + n);
      }
    }
    assert.equal(s.shards.length, 3, "three shards on level " + n);
    for (const pl of s.obstacles.platforms) assert.ok(pl.x >= 0 && pl.x + pl.w <= 960 && pl.y > 30 && pl.y < 480);
  }
  assert.equal(names.size, 12);
});
