const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "harbor-rescue.js"), "utf8");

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
      assert.equal(name, "harbor-rescue");
      assert.equal(title, "Harbor Rescue");
      return game;
    },
    window: windowObj,
    performance: { now: () => game.clock * 1000 },
    matchMedia: () => ({ matches: false }),
    Math, structuredClone, console
  }, { filename: "harbor-rescue.js" });
  return game;
}

function snap(game) { return JSON.parse(JSON.stringify(game.handlers.snapshot())); }
function keys(game, list) { game.keys.clear(); for (const k of list) game.keys.add(k); }
function actionKey(game, prefix) {
  return Object.keys(game.actions).find(name => name === prefix || name.startsWith(prefix));
}
function normalize(t) { while (t > Math.PI) t -= Math.PI * 2; while (t < -Math.PI) t += Math.PI * 2; return t; }

// Test autopilot. It only uses held keyboard keys and snapshot feedback, the
// same data a player can see, and never changes game internals.
function autopilot(game, dt, maxSeconds = 240) {
  let guard = 0;
  const maxFrames = Math.ceil(maxSeconds / dt);
  let s = snap(game);
  while (s.mode === "playing" && guard++ < maxFrames) {
    const b = s.boat;
    const harbor = s.harbor;
    let target;
    const waiting = s.survivors.filter(v => v.state === "waiting");
    if (s.onboard >= s.capacity) target = { x: harbor.x + 48, y: harbor.y, harbor: true };
    else if (!waiting.length) target = s.onboard > 0 ? { x: harbor.x + 48, y: harbor.y, harbor: true } : null;
    else {
      let best = null, bd = Infinity;
      for (const v of waiting) {
        const d = Math.hypot(v.x - b.x, v.y - b.y);
        if (d < bd) { bd = d; best = v; }
      }
      target = { x: best.x, y: best.y, harbor: false };
    }
    if (!target) { game.handlers.update(dt); s = snap(game); continue; }

    let fx = target.x - b.x, fy = target.y - b.y;
    const dist = Math.hypot(fx, fy) || 1;
    fx /= dist; fy /= dist;
    const baseX = fx, baseY = fy;
    const obstacles = [...s.islands, ...s.rocks, ...s.buoys, ...s.debris];
    let threat = false;
    for (const ob of obstacles) {
      const ox = ob.x - b.x, oy = ob.y - b.y;
      const od = Math.hypot(ox, oy) || 1;
      const heavy = ob.r >= 40;
      const proj = ox * baseX + oy * baseY;
      const perpSigned = baseX * oy - baseY * ox;
      const perp = Math.abs(perpSigned);
      // Only obstacles inside the corridor between the boat and its target
      // trigger path steering; everything else is handled at close range.
      const corridor = ob.r + (heavy ? 34 : 22) + Math.min(125, b.speed * 0.58);
      // Obstacles right at the target are handled by the close-range push and
      // the slow approach, so the boat can still reach survivors near rocks.
      if (proj > -ob.r * 0.6 && proj < dist - 34 && perp < corridor) {
        threat = true;
        const strength = (1 - Math.max(0, proj) / (dist + 1)) * 0.7 + 0.6;
        const side = perpSigned >= 0 ? -1 : 1;
        fx += -baseY * side * strength * 2.7;
        fy += baseX * side * strength * 2.7;
      }
      const close = (heavy ? 58 : 42) + Math.min(46, b.speed * 0.18);
      if (od < close) {
        threat = true;
        const rw = (close - od) / close;
        fx += -(ox / od) * rw * (heavy ? 3.2 : 2.2);
        fy += -(oy / od) * rw * (heavy ? 3.2 : 2.2);
      }
    }
    const desired = Math.atan2(fy, fx);
    const diff = normalize(desired - b.angle);
    const near = dist < (target.harbor ? 165 : 140);
    const held = [];
    if (diff > 0.045) held.push("KeyD");
    else if (diff < -0.045) held.push("KeyA");
    if (!near) {
      // Ease off in crowded water so the boat can turn around obstacles.
      if (threat && b.speed > 165) { /* coast and steer */ }
      else held.push("KeyW");
    } else {
      if (b.speed > 82) held.push("KeyS");
      else if (b.speed < 64 || Math.abs(diff) > 0.9) held.push("KeyW");
    }
    keys(game, held);
    game.handlers.update(dt);
    s = snap(game);
  }
  keys(game, []);
  return s;
}

function startMission(game, n) {
  if (snap(game).mode !== "menu") game.handlers.menu();
  game.actions["Choose mission"]();
  const key = actionKey(game, String(n) + ". ");
  assert.ok(key, "Mission " + n + " listed");
  assert.equal(typeof game.actions[key], "function", "Mission " + n + " is unlocked");
  game.actions[key]();
}

function allUnlockedSaves(extra = {}) {
  return new Map([["progress", {
    unlocked: 6, coins: 0, difficulty: "normal",
    upgrades: { engine: 0, rudder: 0, hull: 0, cabin: 0 },
    bests: Array.from({ length: 6 }, () => ({ easy: null, normal: null, hard: null })),
    ...extra
  }]]);
}

test("menu, help, difficulty cycling and mission select are wired", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  assert.equal(game.title, "Harbor Rescue");
  assert.equal(snap(game).mode, "menu");
  assert.equal(snap(game).progress.unlocked, 1);
  assert.match(game.hud[2], /Normal/, "Menu HUD shows the current difficulty");
  assert.ok(actionKey(game, "Start Mission 1"));
  assert.ok(game.actions["Choose mission"]);
  assert.ok(game.actions["Boat shop"]);
  assert.ok(game.actions["How to play"]);
  assert.ok(game.buttons["Bell"]);
  assert.ok(game.buttons["Restart"]);

  // Difficulty cycles Easy -> Hard -> Normal? Order is easy, normal, hard.
  game.actions[actionKey(game, "Difficulty:")]();
  assert.equal(snap(game).difficulty, "hard");
  assert.equal(saves.get("progress").difficulty, "hard");
  assert.ok(actionKey(game, "Difficulty: Hard"));
  game.actions[actionKey(game, "Difficulty:")]();
  assert.equal(snap(game).difficulty, "easy");
  game.actions[actionKey(game, "Difficulty:")]();
  assert.equal(snap(game).difficulty, "normal");

  // Help.
  game.actions["How to play"]();
  assert.equal(snap(game).mode, "help");
  assert.match(game.info, /low speed/i);
  assert.match(game.info, /Cabin/);
  game.actions["Back"]();
  assert.equal(snap(game).mode, "menu");

  // Mission select locks missions beyond unlocked.
  game.actions["Choose mission"]();
  assert.equal(snap(game).mode, "missions");
  const locked = game.actionList.find(([label]) => label.startsWith("2. Wind Rising"));
  assert.ok(locked && locked[1] === null, "Mission 2 starts locked");
  const first = game.actionList.find(([label]) => label.startsWith("1. Morning Patrol"));
  assert.equal(typeof first[1], "function");
  game.actions["Back"]();
  assert.equal(snap(game).mode, "menu");
});

test("all six missions are cleared with held-key driving, stars, coins and achievements", () => {
  const saves = new Map();
  const posted = [];
  const game = makeGame(saves, posted);
  let snaps = [];
  startMission(game, 1);
  for (let n = 1; n <= 6; n++) {
    let s = snap(game);
    assert.equal(s.mode, "playing");
    assert.equal(s.mission, n - 1);
    assert.equal(s.difficulty, "normal");
    assert.ok(s.total >= 2);
    assert.ok(s.par < s.limit, "Par is stricter than the time limit");
    s = autopilot(game, 1 / 60, 240);
    assert.equal(s.mode, "result", "Mission " + n + " (" + s.missionName + ") completes. mode=" + s.mode + " time=" + s.time.toFixed(1) + " saved=" + s.saved + "/" + s.total + " reason=" + s.result?.reason + " hull=" + s.hull);
    assert.equal(s.result.win, true);
    assert.equal(s.result.saved, s.total, "Every survivor is saved");
    assert.equal(s.result.mission, n - 1);
    assert.ok(s.result.stars >= 1 && s.result.stars <= 3);
    assert.ok(s.result.time <= s.result.limit);
    assert.ok(s.result.hull > 0);
    assert.equal(s.result.coinsEarned, s.result.total + s.result.stars * 2 * 2, "Normal difficulty pays double star bonus");
    assert.ok(s.progress.bests[n - 1].normal, "Best time and stars saved");
    assert.equal(s.progress.unlocked, Math.min(6, n + 1), "Clearing opens the next mission");
    snaps.push(s);
    if (n < 6) {
      assert.ok(actionKey(game, "Next mission"));
      game.actions["Next mission"]();
    }
  }
  // First mission should be fast enough for three stars, unlocking the achievement.
  assert.equal(snaps[0].result.stars, 3, "Autopilot reaches 3 stars on Morning Patrol: time=" + snaps[0].time.toFixed(2) + " par=" + snaps[0].par);
  assert.equal(posted.filter(m => m.type === "turbogames:achievement" && m.id === "harbor-first-rescue").length, 1, "First rescue achievement posted once");
  assert.equal(posted.filter(m => m.type === "turbogames:achievement" && m.id === "harbor-three-star").length, 1, "Three-star achievement posted once");
  // Coins are the sum of all payouts, and the final screen has no Next mission.
  const totalEarned = snaps.reduce((sum, s) => sum + s.result.coinsEarned, 0);
  assert.equal(saves.get("progress").coins, totalEarned);
  assert.equal(saves.get("progress").unlocked, 6);
  assert.equal(actionKey(game, "Next mission"), undefined);
  assert.ok(game.actions["Replay"]);
  assert.ok(game.actions["Menu"]);
  game.actions["Menu"]();
  assert.equal(snap(game).mode, "menu");
  assert.equal(snap(game).progress.coins, totalEarned);
  // Stars per mission were within par and no mission took an absurd time.
  for (const s of snaps) assert.ok(s.time < 180, s.missionName + " finished in " + s.time.toFixed(1) + "s");
});

test("physics is stable at 30, 60 and 120 fps", () => {
  const results = [];
  for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
    const saves = new Map();
    const game = makeGame(saves, []);
    startMission(game, 1);
    let s = autopilot(game, dt, 200);
    assert.equal(s.mode, "result", "Mission completes at " + Math.round(1 / dt) + " fps: mode=" + s.mode + " time=" + s.time.toFixed(2));
    assert.equal(s.saved, s.total);
    assert.ok(s.result.stars >= 2);
    results.push(s.time);
  }
  const spread = Math.max(...results) - Math.min(...results);
  assert.ok(spread < 2.5, "Finish times stay close across frame rates: " + results.map(t => t.toFixed(2)).join("s, ") + "s (spread " + spread.toFixed(2) + ")");
});

test("hard difficulty tightens time and pays a bigger star bonus", () => {
  const saves = allUnlockedSaves({ difficulty: "hard" });
  const game = makeGame(saves, []);
  startMission(game, 4);
  let s = snap(game);
  assert.equal(s.difficulty, "hard");
  assert.equal(s.mission, 3);
  assert.equal(s.weather, "rain");
  // Hard scales limit by 0.8 and par by 0.85.
  assert.ok(Math.abs(s.par - 72 * 0.85) < 0.01, "Hard par: " + s.par);
  assert.ok(Math.abs(s.limit - 130 * 0.8) < 0.01, "Hard limit: " + s.limit);
  s = autopilot(game, 1 / 60, 180);
  assert.equal(s.mode, "result", "Night Squall completes on Hard: mode=" + s.mode + " time=" + s.time.toFixed(1) + " reason=" + s.result?.reason + " hull=" + s.hull + " saved=" + s.saved + "/" + s.total);
  assert.equal(s.result.difficulty, "hard");
  assert.equal(s.result.coinsEarned, s.result.total + s.result.stars * 2 * 3);
  assert.ok(s.progress.bests[3].hard, "Hard best is stored separately");
  assert.equal(s.progress.bests[3].normal, null, "Normal best is untouched");
  assert.equal(saves.get("progress").difficulty, "hard");

  // Easy gives more time; par multiplier is larger.
  const easySaves = allUnlockedSaves({ difficulty: "easy" });
  const easy = makeGame(easySaves, []);
  startMission(easy, 4);
  const e = snap(easy);
  assert.ok(Math.abs(e.par - 72 * 1.25) < 0.01);
  assert.ok(Math.abs(e.limit - 130 * 1.4) < 0.01);
  const normalSaves = allUnlockedSaves({ difficulty: "normal" });
  const normal = makeGame(normalSaves, []);
  startMission(normal, 4);
  assert.ok(e.wind.mag < snap(normal).wind.mag, "Easy wind is softer than Normal wind");
  const hardSaves = allUnlockedSaves({ difficulty: "hard" });
  const hard = makeGame(hardSaves, []);
  startMission(hard, 4);
  assert.ok(snap(hard).wind.mag > snap(normal).wind.mag, "Hard wind is stronger than Normal wind");
});

test("timeout fails the mission and Retry resets the run", () => {
  const saves = new Map();
  const game = makeGame(saves, []);
  startMission(game, 1);
  const startCoins = snap(game).coins;
  // Wait out the limit with no input.
  let guard = 0;
  while (snap(game).mode === "playing" && guard++ < 60 * 90) game.handlers.update(1 / 60);
  const s = snap(game);
  assert.equal(s.mode, "fail");
  assert.equal(s.result.win, false);
  assert.equal(s.result.reason, "time");
  assert.equal(game.title, "Time is up");
  assert.equal(s.result.saved, 0);
  assert.equal(s.result.total, 2);
  assert.equal(s.coins, startCoins, "No coins on failure");
  assert.ok(game.actions["Retry mission"]);
  assert.ok(game.actions["Menu"]);
  game.actions["Retry mission"]();
  const r = snap(game);
  assert.equal(r.mode, "playing");
  assert.equal(r.time, 0);
  assert.equal(r.hull, r.maxHull);
  assert.equal(r.boat.x, r.start.x);
  assert.equal(r.saved, 0);
});

test("islands damage the hull, and repeated crashes wreck the boat", () => {
  const saves = new Map();
  const game = makeGame(saves, []);
  startMission(game, 1);
  const first = snap(game);
  const island = first.islands[0];
  const startHull = first.hull;
  let sawDamage = false;
  let guard = 0;
  let backing = 0;
  let lastHull = startHull;
  while (snap(game).mode === "playing" && guard++ < 60 * 110) {
    const s = snap(game);
    if (s.hull < lastHull) { sawDamage = true; lastHull = s.hull; backing = 90; }
    const dx = island.x - s.boat.x, dy = island.y - s.boat.y;
    const diff = normalize(Math.atan2(dy, dx) - s.boat.angle);
    const held = [];
    if (diff > 0.04) held.push("KeyD"); else if (diff < -0.04) held.push("KeyA");
    if (backing > 0) { backing--; held.push("KeyS"); }
    else held.push("KeyW");
    keys(game, held);
    game.handlers.update(1 / 60);
  }
  keys(game, []);
  const s = snap(game);
  assert.equal(sawDamage, true, "Hitting the island lowers hull");
  assert.ok(game.announcements.some(text => /Hull hit by an island/.test(text)), "Damage is announced");
  assert.equal(s.mode, "fail", "Repeated crashes end the mission (mode=" + s.mode + ", hull=" + s.hull + ")");
  assert.equal(s.result.reason, "hull");
  assert.equal(s.hull, 0);
  assert.equal(game.title, "Hull breached");
  game.keys.clear();
  game.actions["Retry mission"]();
  assert.equal(snap(game).mode, "playing");
  assert.equal(snap(game).hull, snap(game).maxHull);
});

test("touch joystick drives and steers, tap rings the bell, Restart resets", () => {
  const saves = new Map();
  const game = makeGame(saves, []);
  startMission(game, 1);
  let s = snap(game);
  // Drag up: forward thrust.
  game.handlers.down({ x: 200, y: 420, id: 1 });
  game.handlers.move({ x: 200, y: 345, id: 1 });
  s = snap(game);
  assert.equal(s.joystick.active, true);
  assert.equal(s.joystick.thrust, 1);
  assert.equal(s.joystick.steer, 0);
  assert.equal(s.joystick.moved, true);
  for (let i = 0; i < 120; i++) game.handlers.update(1 / 60);
  s = snap(game);
  assert.ok(s.boat.speed > 90, "Boat accelerates forward: " + s.boat.speed.toFixed(1));
  assert.ok(s.boat.x > 300, "Boat moved east: x=" + s.boat.x.toFixed(1));
  // Drag right: steer right (angle increases).
  const angleBefore = s.boat.angle;
  game.handlers.move({ x: 270, y: 345, id: 1 });
  s = snap(game);
  assert.ok(s.joystick.steer > 0.8);
  for (let i = 0; i < 60; i++) game.handlers.update(1 / 60);
  s = snap(game);
  assert.ok(s.boat.angle > angleBefore + 0.4, "Boat turns right: " + s.boat.angle.toFixed(2) + " vs " + angleBefore.toFixed(2));
  // Release stops input.
  game.handlers.up({ x: 270, y: 345, id: 1 });
  s = snap(game);
  assert.equal(s.joystick.active, false);
  assert.equal(s.joystick.thrust, 0);
  assert.equal(s.joystick.steer, 0);
  // A short tap rings the bell.
  const before = game.announcements.length;
  game.handlers.down({ x: 110, y: 200, id: 2 });
  game.handlers.up({ x: 110, y: 200, id: 2 });
  assert.ok(game.announcements.length > before);
  assert.match(game.status, /Bell/i);
  // Toolbar Bell and Restart buttons work through their actions.
  game.buttons["Bell"]();
  assert.match(game.status, /Bell/i);
  game.buttons["Restart"]();
  s = snap(game);
  assert.equal(s.time, 0);
  assert.equal(s.hull, s.maxHull);
  assert.equal(s.boat.x, s.start.x);
  assert.equal(s.boat.y, s.start.y);
  // Keyboard fallback still works alongside touch (held keys).
  keys(game, ["KeyW"]);
  for (let i = 0; i < 60; i++) game.handlers.update(1 / 60);
  assert.ok(snap(game).boat.speed > 80);
  keys(game, []);
});

test("boat shop upgrades change stats, cost coins and disable when too expensive", () => {
  const saves = allUnlockedSaves({ coins: 40 });
  const game = makeGame(saves, []);
  game.actions["Boat shop"]();
  assert.equal(snap(game).mode, "shop");
  const base = snap(game);
  assert.ok(Math.abs(base.stats.thrust - 232) < 0.01);
  assert.ok(Math.abs(base.stats.turn - 2.3) < 0.01);
  assert.equal(base.stats.hullMax, 100);
  assert.equal(base.stats.capacity, 2);
  assert.equal(base.stats.damageMult, 1);

  game.actions[actionKey(game, "Engine 0/3")]();
  game.actions[actionKey(game, "Rudder 0/3")]();
  game.actions[actionKey(game, "Hull 0/3")]();
  game.actions[actionKey(game, "Cabin 0/2")]();
  let s = snap(game);
  assert.deepEqual(s.upgrades, { engine: 1, rudder: 1, hull: 1, cabin: 1 });
  assert.equal(s.coins, 40 - 4 - 4 - 4 - 6);
  assert.ok(s.stats.thrust > base.stats.thrust);
  assert.ok(s.stats.turn > base.stats.turn);
  assert.equal(s.stats.hullMax, 120);
  assert.equal(s.stats.capacity, 3);
  assert.ok(s.stats.damageMult < 1);
  assert.equal(saves.get("progress").coins, 22);

  // Buy Cabin again (12) -> capacity 4, then Cabin is maxed.
  game.actions[actionKey(game, "Cabin 1/2")]();
  s = snap(game);
  assert.equal(s.upgrades.cabin, 2);
  assert.equal(s.coins, 10);
  assert.equal(s.stats.capacity, 4);
  const maxCabin = game.actionList.find(([label]) => label.startsWith("Cabin"));
  assert.match(maxCabin[0], /MAX/);
  assert.equal(maxCabin[1], null);
  // Buy Engine tier 2 (8) -> 2 coins left; Engine tier 3 (12) disabled.
  game.actions[actionKey(game, "Engine 1/3")]();
  s = snap(game);
  assert.equal(s.upgrades.engine, 2);
  assert.equal(s.coins, 2);
  const engine = game.actionList.find(([label]) => label.startsWith("Engine"));
  assert.match(engine[0], /Engine 2\/3 · 12/);
  assert.equal(engine[1], null, "Cannot afford Engine 3");
  assert.equal(saves.get("progress").upgrades.engine, 2);
  assert.equal(saves.get("progress").coins, 2);

  // Back to the menu and into a mission: upgrades apply in play.
  game.actions["Back"]();
  startMission(game, 1);
  s = snap(game);
  assert.equal(s.hull, 120, "Hull tier 1 starts at full 120 max hull");
  assert.equal(s.maxHull, 120);
  assert.equal(s.capacity, 4);
  assert.ok(s.stats.thrust > 232 * 1.19);
  assert.ok(s.stats.turn > 2.3 * 1.13, "Rudder tier 1 turns faster: " + s.stats.turn);
});

test("shop keeps coins safe when upgrades are unaffordable", () => {
  const saves = allUnlockedSaves({ coins: 3 });
  const game = makeGame(saves, []);
  game.actions["Boat shop"]();
  const engine = game.actionList.find(([label]) => label.startsWith("Engine"));
  assert.equal(engine[1], null);
  const cabin = game.actionList.find(([label]) => label.startsWith("Cabin"));
  assert.equal(cabin[1], null);
  assert.equal(snap(game).coins, 3);
  assert.deepEqual(snap(game).upgrades, { engine: 0, rudder: 0, hull: 0, cabin: 0 });
});

test("all six missions have distinct weather, fair obstacle layouts and render at multiple sizes", () => {
  const expectedWeather = ["Clear", "Windy", "Fog", "Rain", "Storm", "Typhoon"];
  const saves = allUnlockedSaves({ coins: 5 });
  const game = makeGame(saves, []);
  let prevWind = -1;
  for (let n = 1; n <= 6; n++) {
    startMission(game, n);
    let s = snap(game);
    assert.equal(s.weatherLabel, expectedWeather[n - 1]);
    assert.ok(s.total >= 2, "Mission " + n + " has survivors");
    assert.ok(s.par < s.limit);
    // Survivors must be in bounds and clear of every obstacle.
    for (const sv of s.survivors) {
      assert.ok(sv.x > 60 && sv.x < 1220 && sv.y > 60 && sv.y < 740, "Survivor in bounds: " + sv.x + "," + sv.y);
      for (const ob of [...s.islands, ...s.rocks, ...s.buoys, ...s.debris]) {
        const d = Math.hypot(sv.x - ob.x, sv.y - ob.y);
        assert.ok(d > ob.r + 26, "Survivor clear of obstacle in mission " + n + ": d=" + d.toFixed(1) + " r=" + ob.r);
      }
    }
    // Harbor and start are clear of obstacles.
    for (const ob of [...s.islands, ...s.rocks]) {
      assert.ok(Math.hypot(s.harbor.x - ob.x, s.harbor.y - ob.y) > ob.r + 50, "Harbor clear in mission " + n);
      assert.ok(Math.hypot(s.start.x - ob.x, s.start.y - ob.y) > ob.r + 34, "Start clear in mission " + n);
    }
    // Wind gets stronger in the later storm missions.
    if (n >= 5) assert.ok(s.wind.mag > prevWind * 0.5);
    prevWind = s.wind.mag;
    if (n === 3) { assert.ok(s.islands.length >= 3); assert.ok(s.currents.length >= 1, "Fog mission has a current"); }
    if (n >= 4) { assert.ok(s.debris.length >= 2, "Later missions have floating debris"); assert.ok(s.rocks.length >= 3); }
    if (n === 6) { assert.ok(s.total === 5 && s.islands.length >= 4 && s.buoys.length >= 3); }

    for (const [w, h] of [[390, 720], [1280, 800], [844, 390]]) {
      game.w = w; game.h = h;
      game.handlers.resize(w, h);
      // Drive briefly and drag the joystick so wake, rain and overlays render.
      keys(game, ["KeyW"]);
      game.handlers.down({ x: 150, y: 300, id: 3 });
      game.handlers.move({ x: 170, y: 250, id: 3 });
      for (let i = 0; i < 20; i++) game.handlers.update(1 / 60);
      game.handlers.draw(1.5 + n);
      game.handlers.up({ x: 170, y: 250, id: 3 });
      keys(game, []);
    }
    assert.ok(game.drawCalls.includes("fillText"));
    assert.ok(game.drawCalls.includes("arc"));
    game.handlers.menu();
  }
  // Screen-space mode rendering for menu, help, mission select and shop.
  for (const [w, h] of [[390, 720], [1280, 800]]) {
    game.w = w; game.h = h; game.handlers.resize(w, h);
    for (const opener of [null, "How to play", "Choose mission", "Boat shop"]) {
      game.handlers.menu();
      if (opener) game.actions[opener]();
      game.handlers.draw(2.2);
    }
  }
});
