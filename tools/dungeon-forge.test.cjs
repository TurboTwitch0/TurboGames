const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "dungeon-forge.js"), "utf8");

function makeGame(saves = new Map(), posted = []) {
  const game = {
    w: 960, h: 540, keys: new Set(), touch: false, reduceMotion: true, playing: false, particleRate: 1, sound: true,
    tone() {}, announcements: [],
    announce(text) { game.status = text; game.announcements.push(text); },
    ctx: new Proxy({}, {
      get(target, key) {
        if (key === "measureText") return text => ({ width: String(text).length * 7 });
        if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop() {} });
        if (key === "canvas") return {};
        return () => undefined;
      },
      set() { return true; }
    }),
    read(key, fallback) { return saves.has(key) ? structuredClone(saves.get(key)) : fallback; },
    save(key, value) { saves.set(key, structuredClone(value)); },
    stats(...v) { game.hud = v; },
    play() { game.playing = true; },
    toggleSound() { game.sound = !game.sound; return game.sound; },
    postAchievement(id) { posted.push(id); },
    show(title, kicker, info, actions, nextView = "menu") {
      game.playing = false; game.title = title; game.kicker = kicker; game.info = info; game.nextView = nextView;
      game.actionList = actions;
      game.actions = Object.fromEntries(actions.map(([label, action]) => [label, action]));
    },
    controls(list) {
      game.buttons = Object.fromEntries(list.map(([label, action]) => [label, action]));
      return list.map(() => ({ disabled: false, hidden: false, textContent: "" }));
    },
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  vm.runInNewContext(SOURCE, {
    createArcade(name, title) { assert.equal(name, "dungeon-forge"); assert.equal(title, "Dungeon Forge"); return game; },
    window: { parent: { postMessage() {} } }, performance: { now: () => Date.now() },
    matchMedia: () => ({ matches: false }), Math, structuredClone, console, Date
  }, { filename: "dungeon-forge.js" });
  return game;
}

function snap(game) { return JSON.parse(JSON.stringify(game.handlers.snapshot())); }
function action(game, prefix) {
  const key = Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix));
  return key ? game.actions[key] : null;
}
function setMove(game, dx, dy) {
  game.keys.delete("KeyW"); game.keys.delete("KeyS"); game.keys.delete("KeyA"); game.keys.delete("KeyD");
  if (dx < -8) game.keys.add("KeyA"); if (dx > 8) game.keys.add("KeyD");
  if (dy < -8) game.keys.add("KeyW"); if (dy > 8) game.keys.add("KeyS");
}
// A real-input bot: steers with the movement keys and uses the Attack button.
function fight(game, maxSeconds = 30) {
  const step = 1 / 60;
  for (let frame = 0; frame < maxSeconds * 60 && snap(game).phase === "playing"; frame++) {
    const s = snap(game);
    if (s.enemies.length && s.player) {
      const target = s.enemies.reduce((best, e) => {
        const d = Math.hypot(e.x - s.player.x, e.y - s.player.y);
        return !best || d < best.d ? { e, d } : best;
      }, null);
      const dx = target.e.x - s.player.x, dy = target.e.y - s.player.y;
      setMove(game, dx, dy);
      if (target.d < 95) game.buttons.Attack();
    }
    game.handlers.update(step);
  }
  game.keys.clear();
}

test("menu starts a procedural run, floor 1 is playable and clears into forge boons", () => {
  const saves = new Map(), posted = [];
  const game = makeGame(saves, posted);
  assert.equal(game.title, "Dungeon Forge");
  assert.ok(action(game, "Start run"));
  assert.ok(action(game, "Sound:"));
  assert.ok(action(game, "Music:"));
  saves.set("run", { seed: 640198659, floor: 1, hp: 100, maxHp: 100, weapon: "blade", embers: 0, kills: 0, upgrades: { damage: 0, speed: 0, reach: 0 } });
  game.handlers.menu();
  action(game, "Continue floor 1")();
  let s = snap(game);
  assert.equal(s.phase, "playing");
  assert.equal(s.floor, 1);
  assert.ok(s.enemies.length >= 5, "floor 1 has an enemy pack");
  assert.ok(s.obstacles >= 2, "floor 1 has generated cover");
  assert.equal(game.playing, true);
  assert.ok(saves.get("run") && saves.get("run").floor === 1, "active run is saved");
  fight(game, 45);
  s = snap(game);
  assert.equal(s.phase, "boon", "clearing the room opens the forge boon overlay");
  assert.equal(game.title, "Floor cleared");
  assert.equal(s.boons.length, 3, "three boon choices are offered");
  assert.equal(game.actionList.filter(([label, act]) => label !== "Menu" && typeof act === "function").length, 3);
  const beforeFloor = s.floor, beforeSeed = s.seed;
  game.actionList[0][1]();
  s = snap(game);
  assert.equal(s.phase, "playing");
  assert.equal(s.floor, beforeFloor + 1);
  assert.equal(s.seed, beforeSeed, "the run seed carries across floors");
  assert.equal(saves.get("run").floor, 2);
  assert.equal(typeof game.buttons.Attack, "function");
});

test("procedural rooms differ by seed, boons persist and a saved run resumes", () => {
  const savesA = new Map();
  const fresh = makeGame(savesA);
  action(fresh, "Start run")();
  assert.equal(snap(fresh).phase, "playing");
  assert.equal(snap(fresh).floor, 1);
  assert.ok(savesA.get("run"));
  savesA.set("run", { seed: 640198659, floor: 1, hp: 100, maxHp: 100, weapon: "blade", embers: 0, kills: 0, upgrades: { damage: 0, speed: 0, reach: 0 } });
  const a = makeGame(savesA);
  action(a, "Continue floor 1")();
  fight(a, 45);
  assert.equal(snap(a).phase, "boon");
  // Pick the boon that is not a weapon if possible, then verify save/resume.
  const choice = a.actionList.find(([label]) => /Tempered|Swift|Long Reach|Kindled|Mend/.test(label)) || a.actionList[0];
  choice[1]();
  const s = snap(a);
  assert.equal(s.phase, "playing");
  assert.equal(s.floor, 2);
  const savesB = new Map(savesA);
  savesB.set("run", { seed: 987654321, floor: 2, hp: 80, maxHp: 120, weapon: "bow", embers: 33, kills: 9, upgrades: { damage: 2, speed: 1, reach: 1 } });
  const b = makeGame(savesB);
  assert.ok(action(b, "Continue floor 2"), "menu offers Continue when a run is saved");
  action(b, "Continue floor 2")();
  const resumed = snap(b);
  assert.equal(resumed.seed, 987654321);
  assert.equal(resumed.weapon, "bow");
  assert.equal(resumed.hp, 80);
  assert.equal(resumed.maxHp, 120);
  assert.equal(resumed.embers, 33);
  assert.equal(resumed.floor, 2);
  // Same seed and floor makes the same room; a different seed makes a different one.
  const c1 = makeGame(new Map([["run", { ...savesB.get("run") }]]));
  action(c1, "Continue floor 2")();
  assert.deepEqual(snap(c1).enemies.map(e => [e.kind, Math.round(e.x), Math.round(e.y)]), resumed.enemies.map(e => [e.kind, Math.round(e.x), Math.round(e.y)]));
  const other = makeGame(new Map([["run", { ...savesB.get("run"), seed: 13579 }]]));
  action(other, "Continue floor 2")();
  assert.notDeepEqual(snap(other).enemies.map(e => [Math.round(e.x), Math.round(e.y)]), resumed.enemies.map(e => [Math.round(e.x), Math.round(e.y)]));
  // Pause restart restores the floor start instead of ending the run.
  b.handlers.update(1 / 60);
  b.handlers.start();
  assert.equal(snap(b).phase, "playing");
  assert.equal(snap(b).floor, 2);
  assert.equal(snap(b).hp, 80);
});

test("death banks embers, updates best floor and Forge upgrades can be bought", () => {
  const saves = new Map();
  saves.set("run", { seed: 24680, floor: 5, hp: 1, maxHp: 100, weapon: "blade", embers: 64, kills: 21, upgrades: { damage: 0, speed: 0, reach: 0 } });
  const game = makeGame(saves);
  action(game, "Continue floor 5")();
  game.keys.clear();
  // Stand still until the dungeon wins; this uses the real enemy contact rules.
  for (let i = 0; i < 60 * 40 && snap(game).phase === "playing"; i++) game.handlers.update(1 / 60);
  const s = snap(game);
  assert.equal(s.phase, "result");
  assert.equal(s.result.banked, 64);
  assert.equal(s.progress.embers, 64);
  assert.equal(s.progress.bestFloor, 5);
  assert.equal(saves.get("run"), null);
  assert.equal(game.title, "Run ended");
  action(game, "Forge upgrades")();
  assert.equal(game.title, "Forge upgrades");
  const forgeKey = game.actionList.find(([label, act]) => /Vitality/.test(label) && typeof act === "function");
  assert.ok(forgeKey, "first Vitality level is affordable with 64 embers");
  forgeKey[1]();
  const after = snap(game);
  assert.equal(after.progress.meta.vitality, 1);
  assert.equal(after.progress.embers, 39, "25 embers spent on the first tier");
  action(game, "Back")();
  // A new run starts with the permanent health bonus.
  action(game, "Start run")();
  assert.equal(snap(game).maxHp, 112);
});

test("floor 3 is a boss floor and defeating the boss reports the Passport achievement", () => {
  const saves = new Map(), posted = [];
  saves.set("run", {
    seed: 112233, floor: 3, hp: 160, maxHp: 160, weapon: "maul", embers: 12, kills: 18,
    upgrades: { damage: 4, speed: 4, reach: 2 }
  });
  const game = makeGame(saves, posted);
  action(game, "Continue floor 3")();
  let s = snap(game);
  const boss = s.enemies.find(e => e.boss);
  assert.ok(boss, "every third floor spawns a boss enemy");
  assert.equal(boss.kind, "boss");
  assert.match(game.hud[0], /^Boss · 3/);
  fight(game, 45);
  s = snap(game);
  assert.equal(s.phase, "boon", "the boss room clears when the boss dies");
  assert.equal(s.enemies.length, 0);
  assert.ok(posted.includes("dungeon-forge-boss"));
  assert.equal(game.kicker, "Choose a forge boon");
});

test("kills, floor clears and weapon boons keep distinct weapon rules", () => {
  const saves = new Map();
  const game = makeGame(saves);
  // Start with each saved weapon and verify the HUD and attack cadence differ.
  for (const [weapon, expectedCd] of [["blade", .36], ["maul", .74], ["bow", .39]]) {
    saves.set("run", { seed: 555, floor: 1, hp: 100, maxHp: 100, weapon, embers: 0, kills: 0, upgrades: { damage: 0, speed: 0, reach: 0 } });
    const g = makeGame(saves);
    action(g, "Continue floor 1")();
    g.buttons.Attack();
    const s = snap(g);
    assert.ok(Math.abs(s.player.cooldown - expectedCd) < .02, weapon + " cooldown");
    assert.match(g.hud[1], new RegExp({ blade: "Blade", maul: "Maul", bow: "Bow" }[weapon]));
  }
  // Sound and music settings save in the shared store.
  const m = makeGame(new Map());
  action(m, "Sound:")();
  assert.equal(m.sound, false);
  action(m, "Music:")();
  const saved = m.read("musicOn", null);
  assert.equal(saved, false);
});

test("touch drag moves the smith through the public pointer handlers", () => {
  const saves = new Map();
  saves.set("run", { seed: 640198659, floor: 1, hp: 100, maxHp: 100, weapon: "blade", embers: 0, kills: 0, upgrades: { damage: 0, speed: 0, reach: 0 } });
  const game = makeGame(saves);
  action(game, "Continue floor 1")();
  const before = snap(game).player;
  game.handlers.down({ x: 180, y: 600, id: 7, type: "touch" });
  game.handlers.move({ x: 240, y: 560, id: 7, type: "touch" });
  for (let i = 0; i < 24; i++) game.handlers.update(1 / 60);
  game.handlers.up({ x: 240, y: 560, id: 7, type: "touch" });
  const after = snap(game).player;
  assert.ok(after.x > before.x + 20, "dragging right moves right");
  assert.ok(after.y < before.y - 8, "dragging up moves up");
});
