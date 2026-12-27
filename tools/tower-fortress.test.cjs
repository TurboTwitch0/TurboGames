const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "tower-fortress.js"), "utf8");

function makeGame(saves = new Map(), posted = []) {
  const game = {
    w: 1140, h: 780, keys: new Set(), reduceMotion: true, playing: false, particleRate: 1, sound: true,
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
        if (key === "measureText") return text => ({ width: String(text).length * 7 });
        if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop() {} });
        if (key === "canvas") return {};
        return () => {};
      },
      set() { return true; }
    }),
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  vm.runInNewContext(SOURCE, {
    createArcade: (id, title) => { assert.equal(id, "tower-fortress"); assert.equal(title, "Tower Fortress"); return game; },
    window: { parent: { postMessage() {} } }, Math, structuredClone, console,
    performance: { now: () => 0 }, matchMedia: () => ({ matches: false })
  }, { filename: "tower-fortress.js" });
  return game;
}
const snap = game => JSON.parse(JSON.stringify(game.handlers.snapshot()));
function action(game, prefix) {
  const key = Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix));
  return key;
}
function startMap(game, index) {
  const key = Object.keys(game.actions).find(name => /^Moss Gate|^Ember Bridge|^Sky Citadel/.test(name) && game.actions[name]);
  assert.ok(key, "map button exists");
  if (index === 0 && !key.startsWith("Moss Gate")) return false;
  if (index === 0) { game.actions[key](); return true; }
  return false;
}
function selectPad(game, index) {
  const s = snap(game);
  const p = s.pads[index];
  game.handlers.down({ x: s.layout.ox + p.x * s.layout.scale, y: s.layout.oy + p.y * s.layout.scale, id: 1, type: "mouse" });
  assert.equal(snap(game).selectedPad, index);
}
function advance(game, seconds, step = 1 / 30) {
  for (let t = 0; t < seconds; t += step) {
    if (!game.playing) break;
    game.handlers.update(step);
  }
}

test("Tower Fortress menus, sound settings, build rules, upgrade paths and resumed saves", () => {
  const saves = new Map(), posted = [];
  const game = makeGame(saves, posted);
  assert.equal(game.title, "Tower Fortress");
  assert.ok(game.actions["How to play"] && game.actions["Sound: On"] && game.actions["Music: On"]);
  assert.equal(game.actions["Ember Bridge · Locked"], null, "Second fortress starts locked");
  game.actions["Sound: On"]();
  assert.equal(saves.get("sound"), undefined, "Shell owns the sound save; toggle still updates state");
  assert.equal(game.sound, false);
  assert.ok(game.actions["Sound: Off"], "Menu label refreshes after sound toggle");
  game.actions["Sound: Off"]();
  assert.equal(game.sound, true);
  game.actions["How to play"]();
  assert.match(game.info, /Bolt towers hit one target/i);
  game.actions["Back"]();

  startMap(game, 0);
  assert.equal(game.playing, true);
  assert.equal(snap(game).gold, 230);
  // Build buttons stay disabled until a pad is selected.
  assert.equal(game.controls[0].disabled, true);
  selectPad(game, 1);
  assert.equal(game.controls[0].disabled, false);
  assert.equal(game.controls[4].disabled, true, "No upgrade before a tower exists");
  game.controls[0].click(); // Bolt
  let s = snap(game);
  assert.equal(s.pads[1].tower.type, "bolt");
  assert.equal(s.pads[1].tower.tier, 1);
  assert.equal(s.gold, 170);
  assert.equal(game.controls[3].textContent, "Path A");
  assert.equal(game.controls[4].textContent, "Path B");
  // Path A at tier two, then upgrade to tier three with Path A button.
  game.controls[3].click();
  s = snap(game);
  assert.equal(s.pads[1].tower.tier, 2);
  assert.equal(s.pads[1].tower.spec, "A");
  assert.equal(s.gold, 75);
  assert.equal(game.controls[3].textContent, "Upgrade");
  assert.equal(game.controls[4].textContent, "Sell");
  assert.equal(game.controls[3].disabled, true, "The final upgrade needs more gold");
  game.controls[3].click();
  assert.equal(snap(game).pads[1].tower.tier, 2, "Disabled upgrade does nothing");
  assert.equal(snap(game).gold, 75);
  // A saved current wave is offered and restored with the same towers.
  const reloaded = makeGame(saves, posted);
  assert.ok(reloaded.actions["Continue Moss Gate · wave 1"]);
  reloaded.actions["Continue Moss Gate · wave 1"]();
  const resumed = snap(reloaded);
  assert.equal(resumed.pads[1].tower.tier, 2);
  assert.equal(resumed.pads[1].tower.spec, "A");
  assert.equal(resumed.gold, 75);

  // Path B and selling: fresh run.
  const third = makeGame(new Map(), []);
  startMap(third, 0);
  selectPad(third, 0);
  third.controls[2].click(); // Cannon 85
  third.controls[4].click(); // Path B cannon, 110
  let t = snap(third);
  assert.equal(t.pads[0].tower.spec, "B");
  assert.equal(t.pads[0].tower.tier, 2);
  assert.equal(t.gold, 35);
  const goldBeforeSell = t.gold;
  third.controls[4].click(); // Sell tier-two tower
  t = snap(third);
  assert.equal(t.pads[0].tower, null);
  assert.ok(t.gold > goldBeforeSell, "Selling refunds part of the investment");
  // Insufficient gold is blocked cleanly (keyboard shortcut uses the same rule).
  selectPad(third, 1);
  third.controls[1].click(); // Frost 70, leaving 82
  assert.equal(snap(third).gold, 82);
  selectPad(third, 3);
  third.handlers.key("Digit3"); // Cannon costs 85
  assert.equal(snap(third).pads[3].tower, null);
  assert.match(third.status, /Need 3 more gold/);
  third.handlers.start();
  assert.equal(snap(third).gold, 230);
  assert.equal(snap(third).pads[1].tower, null, "Restart clears the fortress");
});

function spendGold(game) {
  // Spend gold in a stable order: build at useful pads, then take Path A upgrades,
  // then Path B on cannon towers. This mirrors a visitor tapping the toolbar.
  const plan = [
    [1, 2], [2, 1], [0, 2], [4, 0], [3, 0], [2, 2], [1, 0], [5, 2], [3, 1], [4, 1], [0, 0], [5, 1]
  ];
  for (let pass = 0; pass < 20; pass++) {
    let acted = false;
    for (const [pad, type] of plan) {
      let s = snap(game);
      if (!s.pads[pad].tower) {
        const cost = [60, 70, 85][type];
        if (s.gold >= cost) {
          selectPad(game, pad);
          if (!game.controls[type].disabled) { game.controls[type].click(); acted = true; }
        }
      }
    }
    for (const [pad, pathStyle] of [[1, 3], [2, 3], [0, 4], [4, 3], [3, 3], [5, 3]]) {
      const s = snap(game);
      const t = s.pads[pad]?.tower;
      if (!t || t.tier >= 3) continue;
      selectPad(game, pad);
      // At tier two the fourth button becomes Sell, so always finish with Upgrade.
      const btn = t.tier === 1 ? game.controls[pathStyle] : game.controls[3];
      if (!btn.disabled) { btn.click(); acted = true; }
    }
    if (!acted) break;
  }
}

test("Moss Gate can be cleared through the public controls, saving stars, unlocking Ember Bridge and posting the Passport achievement", () => {
  const saves = new Map(), posted = [];
  const game = makeGame(saves, posted);
  startMap(game, 0);
  let guard = 0;
  while (snap(game).phase !== "done" && guard++ < 30) {
    let s = snap(game);
    if (s.phase === "prep") {
      spendGold(game);
      s = snap(game);
      assert.equal(game.controls[5].disabled, false, "Start wave is available during prep");
      game.controls[5].click();
      assert.equal(snap(game).phase, "wave");
    }
    let frames = 0;
    while (snap(game).phase === "wave" && frames++ < 30 * 150) game.handlers.update(1 / 30);
    assert.ok(frames < 30 * 150, "Wave resolves");
  }
  const done = snap(game);
  assert.equal(done.phase, "done");
  assert.equal(done.wave, 12, JSON.stringify({ wave: done.wave, lives: done.lives, gold: done.gold, towers: done.pads.map(p => p.tower && [p.tower.type, p.tower.tier, p.tower.spec]), title: game.title, status: game.status }));
  assert.ok(done.lives > 0, "Fortress survives, lives: " + done.lives);
  assert.equal(game.title, "Fortress saved!");
  assert.match(game.kicker, /[123] of 3 stars/);
  assert.ok(done.progress.stars[0] >= 1);
  assert.equal(done.progress.bestWave[0], 12);
  assert.equal(done.progress.unlocked, 2);
  assert.equal(saves.get("current"), null, "Finished runs clear the resume slot");
  assert.ok(posted.includes("tower-fortress-clear"));
  assert.ok(game.actions["Next fortress"]);
  game.actions["Next fortress"]();
  assert.equal(snap(game).mapIndex, 1);
  assert.equal(snap(game).wave, 1);
  assert.equal(saves.get("current").map, 1);
});

test("Doing nothing lets enemies through and ends the fortress with no stars; retry resets lives", () => {
  const saves = new Map(), posted = [];
  const game = makeGame(saves, posted);
  startMap(game, 0);
  let frames = 0;
  while (snap(game).phase !== "done" && frames++ < 30 * 500) game.handlers.update(1 / 30);
  const done = snap(game);
  assert.equal(done.phase, "done");
  assert.equal(done.lives, 0);
  assert.equal(done.progress.stars[0], 0);
  assert.equal(done.progress.unlocked, 1);
  assert.equal(game.title, "Fortress fallen");
  assert.equal(saves.get("current"), null);
  game.actions["Try again"]();
  const retry = snap(game);
  assert.equal(retry.lives, 20);
  assert.equal(retry.gold, 230);
  assert.equal(retry.wave, 1);
  assert.equal(game.playing, true);
  assert.equal(done.progress.stars.every(s => s === 0), true);
  assert.equal(posted.includes("tower-fortress-clear"), false);
});
