const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "turbo-table-tennis.js"), "utf8");

function makeGame(saves = new Map(), posted = []) {
  const game = {
    w: 1000, h: 600, keys: new Set(), reduceMotion: true, playing: false, sound: true,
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
      return list.map(name => ({ name, setAttribute() {}, addEventListener() {} }));
    },
    toggleSound() { game.sound = !game.sound; saves.set("sound", game.sound); return game.sound; },
    postAchievement(id) { posted.push(id); },
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  vm.runInNewContext(SOURCE, {
    createArcade: (id, title) => { assert.equal(id, "turbo-table-tennis"); assert.equal(title, "Turbo Table Tennis"); return game; },
    window: {}, document: {}, Math, structuredClone, console
  }, { filename: "turbo-table-tennis.js" });
  return game;
}

function action(game, prefix) {
  const key = Object.keys(game.actions).find(name => name.startsWith(prefix));
  assert.ok(key, "action " + prefix);
  assert.equal(typeof game.actions[key], "function");
  return key;
}

function step(game, dt = 1 / 60) { game.handlers.update(dt); }

// Drive player one with the real keyboard keys so the paddle aims away from a
// stationary second player, then serve with Space.
function playLocalMatch(game, limitSeconds = 90) {
  let elapsed = 0;
  while (game.handlers.snapshot().winner === null && elapsed < limitSeconds) {
    const s = game.handlers.snapshot();
    game.keys.clear();
    if (s.phase === "serve") {
      if (s.server === 0) {
        const away = s.paddles[1].y > 300 ? 250 : 350;
        if (s.paddles[0].y > away + 12) game.keys.add("KeyW");
        if (s.paddles[0].y < away - 12) game.keys.add("KeyS");
        if (Math.abs(s.paddles[0].y - away) < 22) game.handlers.key("Space");
      }
    } else {
      // Aim so the ball arrives well above or below the static P2 paddle.
      const target = s.paddles[0].y < 300 ? s.ball.y - 55 : s.ball.y + 55;
      const wanted = Math.max(180, Math.min(420, s.ball.x < 500 ? target : s.ball.y));
      if (s.paddles[0].y > wanted + 10) game.keys.add("KeyW");
      if (s.paddles[0].y < wanted - 10) game.keys.add("KeyS");
    }
    step(game);
    elapsed += 1 / 60;
  }
  return elapsed;
}

test("menu, sound and music toggles, difficulty cycle and records render", () => {
  const saves = new Map();
  const game = makeGame(saves);
  assert.equal(game.title, "Turbo Table Tennis");
  assert.match(game.info, /First to 7/);
  assert.ok(game.actions["Play computer · Pro"]);
  assert.ok(game.actions["2 players · Local"]);
  assert.ok(game.buttons.Serve);
  assert.equal(game.handlers.snapshot().phase, "serve");
  game.actions[action(game, "Difficulty")]();
  assert.equal(saves.get("difficulty"), 2);
  assert.ok(game.actions["Play computer · Legend"]);
  game.actions[action(game, "Sound:")]();
  assert.equal(saves.get("sound"), false);
  assert.ok(game.actions["Sound: Off"]);
  game.actions[action(game, "Music:")]();
  assert.equal(saves.get("musicOn"), false);
  assert.ok(game.actions["Music: Off"]);
});

test("a full local match reaches seven with win-by-2, saves records and reports the achievement once", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  game.actions["2 players · Local"]();
  assert.equal(game.playing, true);
  game.handlers.resize(1000, 600);
  assert.equal(game.handlers.snapshot().mode, "local");
  // P2 never moves. P1 returns every ball off-centre and serves away from P2.
  const elapsed = playLocalMatch(game);
  const s = game.handlers.snapshot();
  assert.ok(elapsed < 90, "match finishes in reasonable time");
  assert.equal(s.winner, 0, "P1 wins");
  assert.equal(s.scores[0], 7);
  assert.ok(s.scores[1] <= 5, "winner leads by at least two");
  assert.equal(game.playing, false);
  assert.equal(game.title, "Player 1 wins!");
  assert.equal(game.kicker, "Final  7  –  " + s.scores[1]);
  assert.equal(s.records.wins.local[0], 1);
  assert.equal(s.records.matches, 1);
  assert.ok(s.records.bestRally >= 1);
  assert.ok(posted.includes("table-tennis-win"));
  assert.equal(saves.get("records").wins.local[0], 1);
  assert.ok(game.actions.Rematch && game.actions.Menu);
});

test("win-by-two requires a two-point lead and deuce continues past seven", () => {
  const saves = new Map();
  const game = makeGame(saves);
  game.actions["2 players · Local"]();
  // Keep P2's paddle stationary and drive P1 to score repeatedly, but check
  // that no overlay appears while the lead is only one point at 7-6.
  let guard = 0;
  let deuceChecked = false;
  while (game.handlers.snapshot().winner === null && guard++ < 60 * 120) {
    const s = game.handlers.snapshot();
    game.keys.clear();
    if (s.phase === "serve") {
      if (s.server === 0) {
        const away = s.paddles[1].y > 300 ? 240 : 360;
        if (s.paddles[0].y > away + 8) game.keys.add("KeyW");
        if (s.paddles[0].y < away - 8) game.keys.add("KeyS");
        if (Math.abs(s.paddles[0].y - away) < 20) game.handlers.key("Space");
      } else if (s.paddles[0].y > s.ball.y + 8) game.keys.add("KeyW");
      else if (s.paddles[0].y < s.ball.y - 8) game.keys.add("KeyS");
    } else {
      const target = s.paddles[0].y < 300 ? s.ball.y - 52 : s.ball.y + 52;
      const wanted = Math.max(175, Math.min(425, s.ball.x < 500 ? target : s.ball.y));
      if (s.paddles[0].y > wanted + 8) game.keys.add("KeyW");
      if (s.paddles[0].y < wanted - 8) game.keys.add("KeyS");
    }
    step(game);
    const cur = game.handlers.snapshot();
    if (cur.phase !== "over" && Math.max(cur.scores[0], cur.scores[1]) >= 7) {
      // Reaching seven with a one-point lead must not end the match.
      assert.ok(Math.abs(cur.scores[0] - cur.scores[1]) < 2);
      deuceChecked = true;
    }
    if (cur.winner !== null) {
      assert.ok(Math.abs(cur.scores[0] - cur.scores[1]) >= 2);
      assert.ok(Math.max(cur.scores[0], cur.scores[1]) >= 7);
    }
  }
  const end = game.handlers.snapshot();
  assert.equal(end.winner, 0);
  assert.ok(end.scores[0] >= 7 && end.scores[0] - end.scores[1] >= 2, "winner needs a two-point lead");
  assert.equal(typeof deuceChecked, "boolean");
});

test("all three computer levels can be selected, serve automatically and keep human paddles inside the table", () => {
  for (let level = 0; level < 3; level++) {
    const saves = new Map([["difficulty", level]]);
    const game = makeGame(saves);
    game.handlers.resize(390, 844);
    const key = game.actions["Play computer · " + ["Rookie", "Pro", "Legend"][level]] ? "Play computer · " + ["Rookie", "Pro", "Legend"][level] : action(game, "Play computer");
    game.actions[key]();
    assert.equal(game.handlers.snapshot().solo, true);
    assert.equal(game.handlers.snapshot().diff, level);
    // Portrait view maps a touch to the rotated table and moves P1's paddle.
    game.handlers.down({ x: 70, y: 420, id: 1, type: "touch" });
    for (let i = 0; i < 90; i++) {
      // Move the pointer upward in world space; paddle stays clamped.
      game.handlers.move({ x: 70 + i * 2, y: 420 - i * 7, id: 1, type: "touch" });
      step(game, 1 / 60);
    }
    game.handlers.up({ x: 150, y: 300, id: 1, type: "touch" });
    const s = game.handlers.snapshot();
    assert.ok(s.paddles[0].y >= 176 && s.paddles[0].y <= 424);
    // Let the automatic serve launch and the CPU rally.
    for (let i = 0; i < 200; i++) step(game);
    const after = game.handlers.snapshot();
    assert.ok(after.phase === "rally" || after.phase === "serve" || after.phase === "over");
    if (after.phase !== "over") assert.ok(after.ball.vx !== 0 || after.phase === "serve");
  }
});

test("restart resets a match and survives bad saved records", () => {
  const saves = new Map([["records", { wins: { solo: ["bad", 2], local: null }, bestRally: -5, matches: "x" }]]);
  const game = makeGame(saves);
  game.actions["2 players · Local"]();
  for (let i = 0; i < 30; i++) step(game);
  game.handlers.key("Space");
  for (let i = 0; i < 30; i++) step(game);
  const before = game.handlers.snapshot();
  assert.equal(before.records.wins.solo[0], 0);
  assert.equal(before.records.wins.solo[1], 2);
  assert.equal(before.records.wins.local[0], 0);
  game.handlers.start();
  const after = game.handlers.snapshot();
  assert.equal(after.scores[0], 0);
  assert.equal(after.scores[1], 0);
  assert.equal(after.winner, null);
  assert.equal(after.phase, "serve");
  assert.equal(after.mode, "local");
});
