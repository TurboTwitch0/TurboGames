const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "circuit-builder.js"), "utf8");

function makeGame(saves = new Map(), posted = []) {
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
      game.buttonList = list.map(([label, action]) => ({
        label, action, disabled: false, textContent: label, attributes: {},
        setAttribute(k, v) { this.attributes[k] = v; }
      }));
      return game.buttonList;
    },
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  vm.runInNewContext(SOURCE, {
    createArcade: (id, title) => {
      assert.equal(id, "circuit-builder");
      assert.equal(title, "Circuit Builder");
      return game;
    },
    performance: { now: () => 0 },
    matchMedia: () => ({ matches: false }),
    setTimeout, clearTimeout, Math, structuredClone, console
  }, { filename: "circuit-builder.js" });
  return game;
}
const snap = game => JSON.parse(JSON.stringify(game.handlers.snapshot()));
function cellPoint(s, cell) {
  const col = cell % s.size, row = Math.floor(cell / s.size);
  return { x: s.layout.left + (col + .5) * s.layout.cell, y: s.layout.top + (row + .5) * s.layout.cell, id: 1 };
}
function actionKey(game, prefix) {
  return Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix + " ") || name.startsWith(prefix));
}
function pressAt(game, cell) {
  const p = cellPoint(snap(game), cell);
  game.handlers.down({ ...p, id: 7 });
  game.handlers.up({ ...p, id: 7 });
}

test("menu, sound settings, level select and locked boards behave like a complete arcade game", () => {
  const saves = new Map();
  const game = makeGame(saves);
  assert.equal(game.title, "Circuit Builder");
  assert.ok(game.actions["Play level 1"]);
  assert.ok(game.actions["Level select"]);
  assert.equal(game.hud[0], "Circuit Builder");
  game.actions["Music: On"]();
  assert.equal(saves.get("musicOn"), false);
  assert.ok(game.actions["Music: Off"]);
  game.actions["Sound: On"]();
  assert.equal(game.sound, false);
  assert.ok(game.actions["Sound: Off"]);
  game.actions["Level select"]();
  assert.equal(game.title, "Level select");
  assert.equal(typeof game.actions[actionKey(game, "1")], "function");
  assert.equal(game.actions[actionKey(game, "2")], null, "Level 2 is locked at first");
  game.actions[actionKey(game, "1")]();
  assert.equal(snap(game).mode, "playing");
  assert.equal(game.playing, true);
  assert.equal(game.buttonList[0].disabled, true);
  assert.equal(game.buttonList[3].disabled, true);
  // Draw and resize must not throw on phone and landscape canvases.
  game.handlers.resize(844, 390);
  assert.doesNotThrow(() => game.handlers.draw(1.5));
  game.handlers.resize(390, 844);
  assert.doesNotThrow(() => game.handlers.draw(2.5));
});

test("all 36 deterministic levels are distinct, have valid budgets and can be solved through the real Hint button", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  game.actions["Play level 1"]();
  const layouts = new Set();
  const bulbCounts = new Set();
  const sizes = new Set();
  for (let n = 1; n <= 36; n++) {
    let s = snap(game);
    assert.equal(s.levelIndex, n - 1);
    assert.equal(s.mode, "playing");
    assert.ok(s.sources.length >= 1, "level " + n + " has a source");
    assert.ok(s.bulbs >= 2 && s.bulbs <= 6, "level " + n + " bulb count");
    assert.ok(s.par >= 2 && s.limit >= s.par, "level " + n + " wire budget");
    assert.ok(s.solution.length <= s.limit, "stored solution fits the limit");
    assert.equal(s.solution.every(cell => s.kind[cell] === 0), true, "solution uses open cells");
    for (const bulb of s.bulbList) {
      assert.equal(s.solution.some(cell => Math.abs(Math.floor(cell / s.size) - Math.floor(bulb / s.size)) + Math.abs(cell % s.size - bulb % s.size) === 1), true, "every bulb touches the stored tree");
    }
    assert.ok(s.lit < s.bulbs, "level " + n + " starts unsolved");
    layouts.add(`${s.size}:${s.kind.join("")}:${s.sources.join(",")}:${s.bulbList.join(",")}:${s.solution.join(",")}`);
    bulbCounts.add(s.bulbs); sizes.add(s.size);
    let guard = 0;
    while (!snap(game).complete && guard++ < 80) {
      game.buttons.Hint();
    }
    assert.equal(snap(game).complete, true, "level " + n + " completes from hints");
    assert.ok(snap(game).wires.length <= snap(game).limit);
    guard = 0;
    while (snap(game).mode === "playing" && guard++ < 40) game.handlers.update(1 / 30);
    s = snap(game);
    assert.equal(s.mode, "result", "level " + n + " shows the result overlay");
    assert.equal(game.title, n < 36 ? "Circuit complete!" : "Grid complete!");
    assert.equal(s.records[n - 1].wires, s.wires.length);
    assert.ok(s.records[n - 1].stars >= 1 && s.records[n - 1].stars <= 3);
    assert.equal(s.unlocked, Math.min(36, n + 1));
    assert.equal(saves.get("records")[n - 1].wires, s.wires.length);
    assert.equal(saves.get("current"), null);
    if (n < 36) {
      assert.ok(game.actions["Next level"]);
      game.actions["Next level"]();
    }
  }
  assert.equal(layouts.size, 36, "all 36 boards are distinct");
  assert.deepEqual([...sizes], [5, 6, 7, 8, 9]);
  assert.deepEqual([...bulbCounts], [2, 3, 4, 5, 6]);
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), ["circuit-builder-bright"]);
  // Reloading restores every solved record.
  const reloaded = makeGame(saves, []);
  assert.equal(reloaded.hud[1], "36/36 solved");
  reloaded.actions["Level select"]();
  reloaded.actions["›"]();
  reloaded.actions["›"]();
  assert.equal(typeof reloaded.actions[actionKey(reloaded, "36")], "function");
});

test("drawing, dragging, undo, erase mode, keyboard, hint and reset change the real board state", () => {
  const saves = new Map();
  const game = makeGame(saves);
  game.actions["Play level 1"]();
  let s = snap(game);
  // Place a wire on the first stored solution cell, then drag to the second.
  const first = s.solution[0], second = s.solution[1];
  assert.equal(Math.abs(Math.floor(first / s.size) - Math.floor(second / s.size)) + Math.abs(first % s.size - second % s.size), 1, "first two solution cells touch");
  const p1 = cellPoint(s, first), p2 = cellPoint(s, second);
  game.handlers.down({ ...p1, id: 3 });
  game.handlers.move({ ...p2, id: 3 });
  game.handlers.up({ ...p2, id: 3 });
  s = snap(game);
  assert.deepEqual(s.wires, [first, second].sort((a, b) => a - b));
  assert.equal(s.history, 1, "a whole drag stroke is one undo step");
  assert.ok(saves.get("current") && saves.get("current").wires.length === 2);
  game.handlers.key("KeyZ");
  s = snap(game);
  assert.deepEqual(s.wires, []);
  assert.equal(s.history, 0);
  // A single tap places one cell. Erase drag removes wire again.
  pressAt(game, first);
  s = snap(game);
  assert.deepEqual(s.wires, [first]);
  game.buttons["Erase: Off"]();
  s = snap(game);
  assert.equal(s.eraseMode, true);
  assert.equal(game.buttonList[2].textContent, "Erase: On");
  pressAt(game, first);
  s = snap(game);
  assert.deepEqual(s.wires, []);
  assert.equal(s.complete, false);
  game.buttons["Erase: Off"]();
  assert.equal(snap(game).eraseMode, false);
  // Keyboard: cursor starts on the first solution cell; Space adds, Z removes.
  game.handlers.key("Space");
  s = snap(game);
  assert.deepEqual(s.wires, [first]);
  game.handlers.key("KeyZ");
  assert.deepEqual(snap(game).wires, []);
  // Keyboard arrows move the cursor to a new cell.
  const oldCursor = snap(game).cursor;
  game.handlers.key("ArrowRight");
  assert.notEqual(snap(game).cursor, oldCursor);
  // Hint adds the next solution cell, increments hints and persists.
  game.buttons.Hint();
  s = snap(game);
  assert.deepEqual(s.wires, [first]);
  assert.equal(s.hints, 1);
  assert.equal(saves.get("current").hints, 1);
  // Reset clears the board and is undoable.
  game.buttons.Reset();
  s = snap(game);
  assert.deepEqual(s.wires, []);
  assert.equal(s.hints, 0);
  game.buttons.Undo();
  s = snap(game);
  assert.deepEqual(s.wires, [first]);
  assert.equal(s.hints, 1);
  // A board with wires away from the bulbs never counts as solved.
  const decoy = s.kind.findIndex((kind, i) => kind === 0 && !s.solution.includes(i));
  assert.ok(decoy >= 0, "level 1 has an open decoy cell");
  pressAt(game, decoy);
  s = snap(game);
  assert.ok(s.wires.includes(decoy));
  assert.equal(s.complete, false);
  assert.ok(s.lit < s.bulbs);
});

test("wire limit blocks extra wire, and a mid-board save resumes after reload", () => {
  const saves = new Map();
  const game = makeGame(saves);
  game.actions["Play level 1"]();
  let s = snap(game);
  // Fill the board with decoy wires up to the limit.
  const open = s.kind.map((kind, i) => kind === 0 ? i : -1).filter(i => i >= 0);
  let placed = 0;
  for (const cell of open) {
    if (placed >= s.limit) break;
    pressAt(game, cell);
    placed++;
  }
  s = snap(game);
  assert.equal(s.wires.length, s.limit);
  const leftover = open.find(cell => !s.wires.includes(cell));
  pressAt(game, leftover);
  assert.equal(snap(game).wires.length, s.limit, "extra wire beyond the limit is rejected");
  assert.match(game.status, /Wire limit|limit/);
  // Build a fresh partial board on level 1 and reload.
  game.buttons.Reset();
  s = snap(game);
  const first = s.solution[0];
  pressAt(game, first);
  assert.deepEqual(saves.get("current").wires, [first]);
  const reloaded = makeGame(saves);
  assert.ok(reloaded.actions["Resume level 1"], "menu offers to resume the saved board");
  reloaded.actions["Resume level 1"]();
  s = snap(reloaded);
  assert.equal(s.mode, "playing");
  assert.deepEqual(s.wires, [first]);
  assert.equal(s.levelIndex, 0);
  // A damaged current save is ignored rather than crashing the board.
  const broken = makeGame(new Map([["current", { level: 99, wires: "bad" }], ["records", [null, { stars: 9, wires: -3 }]]]));
  assert.ok(broken.actions["Play level 1"]);
});
