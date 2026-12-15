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
    play() { game.playing = true; },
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
