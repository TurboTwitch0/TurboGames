const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "island-architect.js"), "utf8");

function makeGame(saves = new Map(), posted = []) {
  const game = {
    w: 390, h: 844, keys: new Set(), reduceMotion: true, playing: false, particleRate: 1, sound: true,
    tone() {}, announce(text) { game.status = text; },
    read(key, fallback) { return saves.has(key) ? structuredClone(saves.get(key)) : fallback; },
    save(key, value) { saves.set(key, structuredClone(value)); },
    stats(...values) { game.hud = values; },
    play() { game.playing = true; },
    show(title, kicker, info, actions, nextView = "menu") {
      game.playing = false; game.title = title; game.kicker = kicker; game.info = info; game.nextView = nextView;
      game.actionList = actions;
      game.actions = Object.fromEntries(actions.map(([label, action]) => [label, action]));
    },
    controls(list) {
      game.controlList = list;
      game.controls = list.map(([label, action]) => ({
        label, textContent: label, disabled: false,
        click() { if (!this.disabled) action(); }
      }));
      return game.controls;
    },
    toggleSound() { game.sound = !game.sound; return game.sound; },
    postAchievement(id) { posted.push(id); },
    ctx: new Proxy({}, {
      get(target, key) {
        if (key === "measureText") return text => ({ width: String(text).length * 6 });
        if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop() {} });
        if (key === "canvas") return {};
        return () => {};
      },
      set() { return true; }
    }),
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  vm.runInNewContext(SOURCE, {
    createArcade: (id, title) => { assert.equal(id, "island-architect"); assert.equal(title, "Island Architect"); return game; },
    window: { parent: { postMessage() {} } }, Math, structuredClone, console,
    performance: { now: () => 0 }, matchMedia: () => ({ matches: false })
  }, { filename: "island-architect.js" });
  return game;
}
const snap = game => JSON.parse(JSON.stringify(game.handlers.snapshot()));
function actionKey(game, prefix) {
  return Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix));
}
function clickTile(game, idx) {
  const s = snap(game);
  const col = idx % 9, row = Math.floor(idx / 9);
  game.handlers.down({ x: s.layout.gx + (col + 0.5) * s.layout.tile, y: s.layout.gy + (row + 0.5) * s.layout.tile, id: 1, type: "mouse" });
  assert.equal(snap(game).selected, idx);
}
function advance(game, seconds, step = 1 / 30) {
  for (let t = 0; t < seconds; t += step) {
    if (!game.playing) break;
    game.handlers.update(step);
  }
}

test("Island Architect menus, sound, tile rules, production, reclaim, completion and reload", () => {
  const saves = new Map(), posted = [];
  const game = makeGame(saves, posted);
  assert.equal(game.title, "Island Architect");
  assert.ok(game.actions["How to play"] && game.actions["Sound: On"] && game.actions["Music: On"]);
  assert.equal(game.actions["Coral Terrace · Locked"], null, "Second island starts locked");
  game.actions["Sound: On"]();
  assert.equal(game.sound, false);
  assert.ok(game.actions["Sound: Off"], "Menu label refresh after sound toggle");
  game.actions["Sound: Off"]();
  assert.equal(game.sound, true);
  game.actions["Music: On"]();
  assert.equal(saves.get("music"), false);
  assert.ok(game.actions["Music: Off"]);
  game.actions["Music: Off"]();
  assert.equal(saves.get("music"), true);
  game.actions["How to play"]();
  assert.match(game.info, /Reclaim turns shore water into new land/i);
  game.actions["Back"]();

  const startKey = actionKey(game, "Dewdrop Cove");
  assert.ok(startKey && game.actions[startKey]);
  game.actions[startKey]();
  assert.equal(game.playing, true);
  let s = snap(game);
  assert.equal(s.islandName, "Dewdrop Cove");
  assert.equal(s.target, 45);
  assert.equal(s.state.score, 12);
  assert.equal(s.state.buildings[s.centerIndex], "town");
  assert.equal(s.state.res.wood, 40);
  assert.equal(s.controls === undefined, true);
  assert.equal(game.controls.every(b => b.disabled), true, "No building on the town tile");
  game.handlers.draw(1.25);

  // Sawmill on the forest tile next to town.
  const forestTile = 4 * 9 + 3;
  clickTile(game, forestTile);
  assert.equal(game.controls[0].disabled, false, "Cabin fits forest");
  assert.equal(game.controls[1].disabled, false, "Sawmill fits forest");
  assert.equal(game.controls[2].disabled, true, "Quarry needs rock");
  assert.equal(game.controls[3].disabled, true, "Farm needs grass or sand");
  game.controls[1].click();
  s = snap(game);
  assert.equal(s.state.buildings[forestTile], "sawmill");
  assert.equal(s.state.res.wood, 34);
  assert.equal(s.state.score, 18);
  assert.equal(s.state.built, 1);

  // Reclaim the tidal water tile (row 2, column 4).
  const waterTile = 2 * 9 + 4;
  clickTile(game, waterTile);
  assert.equal(game.controls[0].disabled, true, "No land building on water");
  assert.equal(game.controls[4].disabled, false, "Shore water can be reclaimed");
  game.controls[4].click();
  s = snap(game);
  assert.equal(s.state.terrain[waterTile], 1, "Reclaimed water becomes grass");
  assert.equal(s.state.buildings[waterTile], "", "Reclaim does not place a building");
  assert.equal(s.state.res.stone, 15);
  assert.equal(s.state.reclaimed, 1);
  assert.equal(s.state.score, 23);
  assert.equal(s.state.built, 1, "Reclaim is land, not a structure");

  // Deep water and invalid terrain are rejected through the keyboard path too.
  clickTile(game, 0);
  assert.equal(game.controls[4].disabled, true, "Deep water is not beside land");
  game.handlers.key("Digit1");
  assert.match(game.status, /Buildings need land/);
  assert.equal(snap(game).state.buildings[0], "");
  clickTile(game, 4 * 9 + 5); // guaranteed rock
  assert.equal(game.controls[3].disabled, true);
  game.handlers.key("Digit4");
  assert.match(game.status, /Farm needs grass or sand/);
  assert.equal(snap(game).state.buildings[4 * 9 + 5], "");
  clickTile(game, s.centerIndex);
  game.handlers.key("Digit0");
  game.handlers.key("Digit1");
  assert.match(game.status, /already built on/);

  // Production timer: sawmill yields wood from adjacent forests, town yields coins.
  const beforeTick = snap(game).state;
  advance(game, 4.7);
  const afterTick = snap(game).state;
  assert.ok(afterTick.res.wood >= beforeTick.res.wood + 3, "Sawmill produced wood, got " + afterTick.res.wood);
  assert.equal(afterTick.res.coins, beforeTick.res.coins + 2, "Town produced two coins");
  assert.ok(afterTick.res.food >= beforeTick.res.food);
  assert.ok(afterTick.timer < 1, "Production timer wrapped");

  // Reloading restores the current island before completion.
  const reloaded = makeGame(saves, posted);
  const continueKey = actionKey(reloaded, "Dewdrop Cove · Continue");
  assert.ok(continueKey, "Saved island is offered on the menu");
  reloaded.actions[continueKey]();
  const restored = snap(reloaded);
  assert.equal(restored.state.buildings[forestTile], "sawmill");
  assert.equal(restored.state.terrain[waterTile], 1);
  assert.equal(restored.state.reclaimed, 1);
  assert.deepEqual(restored.state.res, afterTick.res);

  // Finish the island: quarry, cabin, farm, second sawmill reach the 45 harmony target.
  clickTile(game, 4 * 9 + 5); // rock
  game.controls[2].click();
  clickTile(game, 3 * 9 + 4); // grass
  game.controls[0].click();
  clickTile(game, 5 * 9 + 5); // grass
  game.controls[3].click();
  assert.equal(game.playing, true, "Harmony is still below the target");
  clickTile(game, 5 * 9 + 3); // forest
  game.controls[1].click();
  s = snap(game);
  assert.equal(s.state.built, 5);
  assert.ok(s.state.score >= 45, "Harmony reaches target: " + s.state.score);
  assert.equal(s.state.completed, true);
  assert.equal(game.playing, false);
  assert.equal(game.title, "Island flourishing!");
  assert.equal(s.progress.unlocked, 2);
  assert.ok(s.progress.best[0] >= s.state.score);
  assert.ok(posted.includes("island-architect-grow"));
  assert.ok(game.actions["Keep building"] && game.actions["Next island"] && game.actions["Menu"]);
  assert.equal(saves.get("island-0").completed, true, "Completed island is saved");

  game.actions["Keep building"]();
  assert.equal(snap(game).finished, false);
  assert.equal(game.playing, true);
  game.handlers.menu();
  const nextKey = actionKey(game, "Coral Terrace · New island");
  assert.ok(nextKey && game.actions[nextKey], "Second island is unlocked after clearing the first");
  game.actions[nextKey]();
  s = snap(game);
  assert.equal(s.currentIndex, 1);
  assert.equal(s.islandName, "Coral Terrace");
  assert.equal(s.target, 60);
  assert.equal(s.state.score, 12);
  // Restart starts the current island over.
  game.handlers.start();
  s = snap(game);
  assert.equal(s.currentIndex, 1);
  assert.equal(s.state.built, 0);
  assert.equal(s.state.score, 12);
  assert.equal(s.state.res.wood, 40);
  assert.equal(game.playing, true);

  // A fresh page can continue the completed first island from saved data.
  const third = makeGame(saves, posted);
  const completedKey = actionKey(third, "Dewdrop Cove · Continue");
  assert.ok(completedKey);
  third.actions[completedKey]();
  const finalState = snap(third).state;
  assert.equal(finalState.built, 5);
  assert.equal(finalState.completed, true);
  assert.ok(finalState.score >= 45);
  assert.equal(finalState.buildings[forestTile], "sawmill");
  assert.equal(finalState.terrain[waterTile], 1);
});

test("Corrupt saved island data is ignored and a fresh island loads safely", () => {
  const saves = new Map([["island-0", { terrain: [1, 2], buildings: "bad", res: "bad" }], ["progress", { unlocked: 99, best: [-5, "x", 12] }]]);
  const game = makeGame(saves, []);
  assert.match(actionKey(game, "Dewdrop Cove"), /New island/);
  game.actions[actionKey(game, "Dewdrop Cove")]();
  const s = snap(game);
  assert.equal(s.state.score, 12);
  assert.equal(s.state.buildings[s.centerIndex], "town");
  assert.equal(s.state.res.wood, 40);
  assert.equal(s.progress.unlocked, 3, "Unlocked count is clamped to the real islands");
  assert.equal(s.progress.best[0], 12, "Negative best is clamped, then the fresh island records its starting harmony");
  assert.equal(s.progress.best[1], 0, "Non-numeric best is ignored");
  assert.equal(s.progress.best[2], 12);
});
