const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

// Use the actual game rules through their public inputs. The site/player
// integration is covered separately by the Playwright checks.
function playGame(id, storage = new Map()) {
  const game = {
    w: 390, h: 720, keys: new Set(), reduceMotion: true, playing: false,
    tone() {}, announce(text) { game.status = text; },
    read(key, fallback) { return storage.get(key) ?? fallback; },
    save(key, value) { storage.set(key, structuredClone(value)); },
    stats(...values) { game.hud = values; },
    clock: 0,
    play() { game.playing = true; game.handlers.resume?.(); },
    show(title, kicker, info, actions) {
      game.playing = false;
      game.title = title;
      game.info = info;
      game.actions = Object.fromEntries(actions.map(([key, action]) => [key, action]));
    },
    controls(controls) {
      game.buttons = Object.fromEntries(controls.map(([key, action]) => [key, action]));
      return controls.map(() => ({}));
    },
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  const source = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", id + ".js"), "utf8");
  vm.runInNewContext(source, {
    createArcade: name => { assert.equal(name, id); return game; },
    performance: { now: () => game.clock * 1000 },
    matchMedia: () => ({ matches: false })
  }, { filename: id + ".js" });
  return game;
}

test("Glow Circuit has 36 distinct solvable boards, stable hints and persistent unlocks", () => {
  const saves = new Map();
  const game = playGame("glow-circuit", saves);
  const layouts = new Set();
  game.actions["Play level 1"]();
  for (let level = 1; level <= 36; level++) {
    assert.equal(game.hud[0], "Level " + level);
    const initial = saves.get("current");
    layouts.add(initial.masks.join("-"));
    const [lit, count] = game.hud[1].split(" ")[0].split("/").map(Number);
    assert.ok(lit < count && count === initial.masks.length);
    for (let i = 0; i < count && game.hud[1] !== count + "/" + count + " lit"; i++) {
      game.handlers.key("KeyH");
      const turns = Number(game.hud[1].split("×")[1]);
      assert.ok(turns > 0 && turns <= 3);
      for (let j = 0; j < turns; j++) game.handlers.key("Space");
    }
    assert.equal(game.hud[1], count + "/" + count + " lit", "Connected board " + level);
    for (let frame = 0; frame < 60 && game.playing; frame++) game.handlers.update(1/60);
    assert.equal(game.title, level < 36 ? "Connected!" : "Grid complete!");
    assert.ok(saves.get("records")[level-1] > 0);
    if (level < 36) game.actions["Next level"]();
  }
  assert.equal(layouts.size, 36);
  assert.equal(saves.get("current"), null);
  const replay = playGame("glow-circuit", saves);
  assert.ok(replay.actions["Play level 36"]);
  assert.equal(replay.hud[1], "36 / 36");
});

test("Undo, reset and resume keep Glow Circuit tiles and move counts consistent", () => {
  const saves = new Map();
  const game = playGame("glow-circuit", saves);
  game.actions["Play level 1"]();
  const initial = saves.get("current").masks;
  game.handlers.key("ArrowUp");
  game.handlers.key("Space");
  assert.equal(game.hud[2], "1 turn");
  game.buttons.Undo();
  assert.deepEqual(saves.get("current").masks, initial);
  assert.equal(game.hud[2], "0 turns");
  game.handlers.key("Space");
  const saved = saves.get("current");
  const reloaded = playGame("glow-circuit", saves);
  reloaded.actions["Resume level 1"]();
  assert.deepEqual(saves.get("current"), saved);
  assert.equal(reloaded.hud[2], "1 turn");
  reloaded.buttons.Reset();
  assert.deepEqual(saves.get("current").masks, initial);
  assert.equal(reloaded.hud[2], "0 turns");
});

test("Pocket Putt has a par route through all 18 holes at different frame rates", () => {
  const saves = new Map();
  const g = playGame("pocket-putt", saves);
  g.handlers.resize(g.w, g.h);
  g.actions["Play Mint Coast"]();
  for (let i = 0; i < 18; i++) {
    assert.equal(saves.get("round").index, i);
    const par = Number(g.hud[2].split(" ")[1]);
    const rate = [30, 60, 120][i % 3];
    for (let n = 0; n < par && g.playing; n++) {
      g.handlers.key("KeyH");
      g.handlers.key("Space");
      for (let frame = 0; frame < 4 * rate && g.playing; frame++) g.handlers.update(1 / rate);
    }
    assert.equal(g.playing, false, "Hole " + (i + 1));
    assert.ok(saves.get("best")[i] > 0 && saves.get("best")[i] <= par);
    if (i % 6 === 5) {
      assert.equal(g.title, "Round complete!");
      assert.equal(saves.get("round"), null);
      if (i < 17) g.actions[i === 5 ? "Play Red Mesa" : "Play Moon Bay"]();
    } else g.actions["Next hole"]();
  }
  g.actions.Menu();
  assert.equal(g.hud[2], "18/18");
  g.actions.Scorecard();
  assert.equal(g.title, "Mint Coast");
});

test("Pocket Putt restores a wet ball to its last lie, persists and undoes the stroke", () => {
  const saves = new Map();
  const g = playGame("pocket-putt", saves);
  g.handlers.resize(g.w, g.h);
  g.actions["Play Mint Coast"]();
  const tee = saves.get("round").stops[0];
  // In portrait the water on the first green is on the left.
  const target = { x: 79, y: 391, id: 1 };
  g.handlers.down(target);
  g.handlers.up(target, false);
  g.buttons.Putt();
  for (let frame = 0; frame < 220; frame++) g.handlers.update(1 / 60);
  assert.match(g.status, /Water/);
  assert.deepEqual(saves.get("round").stops, [tee, tee]);
  const resumed = playGame("pocket-putt", saves);
  resumed.actions["Resume hole 1"]();
  assert.equal(resumed.hud[1], "1 shot");
  resumed.buttons.Undo();
  assert.equal(resumed.hud[1], "0 shots");
  assert.deepEqual(saves.get("round").stops, [tee]);
});

function placeFloor(game, floor, fps, early = 0, slow = false) {
  const speed = (7.4 + 7.2 * (1 - Math.exp(-floor / 16))) * (slow ? .7 : 1);
  const time = 7.4 / speed + (floor ? .21 : 0) - early;
  for (let i = 0; i < Math.round(time * fps); i++) game.handlers.update(1 / fps);
  if (floor % 2) game.handlers.down({ x: 150, y: 260 });
  else game.handlers.key(floor % 4 ? "ArrowDown" : "Space");
}

test("Stack Shift can finish 20 perfect floors at 30, 60 and 120 fps and restart", () => {
  for (const fps of [30, 60, 120]) {
    const saves = new Map();
    const game = playGame("stack-shift", saves);
    game.actions["Build 20 floors"]();
    for (let i = 0; i < 20; i++) {
      placeFloor(game, i, fps);
      game.handlers.key("Space"); // A second tap while settling must have no effect.
      assert.equal(game.hud[0], (i + 1) + "/20");
      assert.equal(game.hud[1], "Perfect " + (i + 1));
    }
    assert.equal(game.handlers.canPause(), false);
    game.handlers.update(.3);
    assert.equal(game.title, "Skyline complete!");
    assert.ok(saves.get("rush-normal") > 17 && saves.get("rush-normal") < 19);
    game.actions["Race again"]();
    assert.equal(game.hud[0], "0/20");
    game.handlers.down({});
    game.handlers.update(.3);
    assert.equal(game.title, "Just missed!");
    game.actions["Try again"]();
    assert.equal(game.playing, true);
  }
});

test("Stack Shift trims overhangs, repairs narrow floors and resumes each speed independently", () => {
  const saves = new Map();
  const game = playGame("stack-shift", saves);
  game.actions.Endless();
  placeFloor(game, 0, 60, .2);
  const width = saves.get("run-normal").stack.at(-1).w;
  assert.ok(Math.abs(width - 4.52) < .001);
  for (let i = 1; i <= 3; i++) placeFloor(game, i, 60);
  assert.match(game.status, /Repaired/);
  assert.ok(Math.abs(saves.get("run-normal").stack.at(-1).w - width - 1.1) < .001);
  game.handlers.menu();
  game.actions["Speed · Normal"]();
  game.actions.Endless();
  placeFloor(game, 0, 60, 0, true);
  const next = playGame("stack-shift", saves);
  next.actions["Continue · 1"]();
  assert.deepEqual(next.hud, ["Floor 1", "Perfect 1", "Best 1"]);
  next.handlers.menu();
  next.actions["Speed · Steady"]();
  next.actions["Continue · 4"]();
  assert.deepEqual(next.hud, ["Floor 4", "Perfect 3", "Best 4"]);
  next.handlers.key("Enter");
  next.handlers.update(.3);
  assert.equal(next.title, "Tower complete");
  assert.equal(saves.get("run-normal"), null);
  assert.equal(saves.get("run-steady").score, 1);
  assert.equal(saves.get("tower-normal"), 4);
  saves.set("run-normal", { score: 3, speedMode: "normal", stack: [{ level: 3, x: Infinity }] });
  playGame("stack-shift", saves).actions.Endless();
});

// Keys on each eighth note, with dashes for held notes.
const performances = [
  [96,
    "D.F.J.K.J.F.D...F.K.J.D.K...F...D.J.F.K.D--.K--.J.D.K.F.J--.F...K.J.F.D.F.J.K--.D.F.K.J.D--.K--."],
  [116,
    "F..JD.K.J.D.F--.K.FJ..D.F--.K.J.DF.J.KF.J.F.D.KJK--.FDJ.J.K.F--.D.FJ..K.F..JDK..KJ.F.DJ.D---.JK.K.J.FD.FJ--.K.FJFDK.J.F.D.K.F--."],
  [136,
    "D.FJK.F.K.J.D.FJK--.JFD.FD.JF.K.D.FK.JF.JK.FD.F.K.FJ.DK.F--.J--.KJD.FKJ.D.F.JKDFJ.KFD.K.F.JD.F.KD--.FJ.KKF.J.FDKJDKF.DJ.K.J.F--.D.FJ.KFDK.J.DF.JFJK.JFD.K--.D--."]
];

test("Beat Harbor can complete all three charts with perfect holds and saves per-song bests", () => {
  const saves = new Map();
  const game = playGame("beat-harbor", saves);
  game.actions["Play Low Tide"]();
  for (const [index, [bpm, line]] of performances.entries()) {
    const step = 30 / bpm;
    const zero = game.clock + 8 * step;
    const advance = i => {
      game.clock = zero + i * step;
      game.handlers.update();
    };
    const count = line.replace(/[.-]/g, "").length;
    let points = 0;
    for (let n = 1; n <= count; n++) points += 100 + 2 * Math.min(30, n);
    for (let i = 0; i < line.length; i++) {
      advance(i);
      if (line[i] === ".") continue;
      const key = "Key" + line[i];
      game.handlers.key(key);
      // Browser key repeats must not count as extra notes.
      game.handlers.key(key);
      while (line[i + 1] === "-") advance(++i);
      game.handlers.release(key);
    }
    advance(line.length + .1);
    assert.equal(game.playing, false);
    assert.equal(game.title, "Perfect run");
    assert.deepEqual(saves.get("best-" + index), { score: points, accuracy: 100, streak: count });
    if (index < 2) game.actions["Next track"]();
  }
  game.actions.Replay();
  game.clock += 100;
  game.handlers.update();
  assert.equal(game.title, "Song complete");
  assert.deepEqual(game.hud, ["0 pts", "0 best", "0%"]);
  const restored = playGame("beat-harbor", saves);
  assert.ok(restored.actions["Play Moonwake"]);
  assert.equal(restored.hud[2], "Best " + saves.get("best-2").score);
});

test("Beat Harbor timing, pause countdown, touch lanes and early release use the song clock", () => {
  const saves = new Map();
  const game = playGame("beat-harbor", saves);
  game.actions.Timing();
  for (let i = 0; i < 6; i++) game.actions.Later();
  assert.equal(saves.get("offset"), 180);
  assert.equal(game.actions.Later, null);
  game.actions.Done();
  game.actions["Play Low Tide"]();
  game.clock = 2.68;
  game.handlers.down({ x: 25, y: 650, id: 8 });
  game.handlers.up({ id: 8 });
  assert.deepEqual(game.hud, ["102 pts", "1 streak", "100%"]);
  game.handlers.update();
  game.handlers.pause();
  game.handlers.clear();
  game.clock += 30;
  game.handlers.resume();
  game.clock += .5;
  game.handlers.key("ArrowDown");
  game.handlers.release("ArrowDown");
  game.handlers.update();
  assert.equal(game.hud[0], "102 pts");
  game.clock += .75 + .625;
  game.handlers.key("ArrowDown");
  game.handlers.release("ArrowDown");
  assert.equal(game.hud[0], "206 pts");
  game.clock += 19 * .625;
  game.handlers.key("KeyD");
  game.clock += .2;
  game.handlers.release("KeyD");
  assert.equal(game.hud[0], "206 pts");
  assert.equal(game.hud[1], "0 streak");
  game.clock += 30;
  game.handlers.update();
  assert.match(game.info, /^2 of /);
  game.actions.Menu();
  game.actions.Songs();
  game.actions["Glass Ferry · Medium"]();
  assert.equal(saves.get("track"), 1);
  assert.equal(game.hud[2], "4 lanes");
  game.actions.Timing();
  game.actions.Reset();
  assert.equal(saves.get("offset"), 0);
});
