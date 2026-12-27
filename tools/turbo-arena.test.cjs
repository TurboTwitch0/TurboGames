const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "games", "arcade", "turbo-arena.js"), "utf8");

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
      game.buttonEls = list.map(([label]) => ({ label, hidden: false, disabled: false, textContent: label }));
      return game.buttonEls;
    },
    run(handlers) { game.handlers = handlers; handlers.menu(); }
  };
  vm.runInNewContext(SOURCE, {
    createArcade(name, title) { assert.equal(name, "turbo-arena"); assert.equal(title, "Turbo Arena"); return game; },
    window: { parent: { postMessage() {} } }, performance: { now: () => Date.now() },
    matchMedia: () => ({ matches: false }), Math, structuredClone, console, Date
  }, { filename: "turbo-arena.js" });
  return game;
}
const snap = g => JSON.parse(JSON.stringify(g.handlers.snapshot()));
function action(g, prefix) {
  const key = Object.keys(g.actions).find(name => name === prefix || name.startsWith(prefix));
  return key ? g.actions[key] : null;
}
const DIR_KEYS = {
  0: { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS" },
  1: { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown" }
};
function setMove(g, index, dx, dy, stop = 9) {
  const k = DIR_KEYS[index];
  for (const c of Object.values(k)) g.keys.delete(c);
  if (dx < -stop) g.keys.add(k.left); if (dx > stop) g.keys.add(k.right);
  if (dy < -stop) g.keys.add(k.up); if (dy > stop) g.keys.add(k.down);
}
function choose(g, slot, charName) {
  g.actions.Characters();
  const label = "P" + (slot + 1) + " " + charName;
  assert.ok(g.actions[label], label + " exists");
  g.actions[label]();
  g.actions.Back();
}
function configure2p(g, p1, p2) {
  if (snap(g).settings.opponent === "cpu") g.actions["Opponent: vs CPU"]();
  if (p1) choose(g, 0, p1);
  if (p2) choose(g, 1, p2);
}

test("menu, character picker, opponent toggle and settings persist across reload", () => {
  const saves = new Map(), posted = [];
  const g = makeGame(saves, posted);
  assert.equal(g.title, "Turbo Arena");
  assert.ok(action(g, "Star Rush"));
  assert.ok(action(g, "Ring Out"));
  assert.ok(action(g, "Ball Blitz"));
  action(g, "Characters")();
  assert.equal(g.title, "Characters");
  action(g, "P1 Rook")();
  action(g, "P2 Lumen")();
  assert.equal(g.title, "Characters", "picker refreshes after each choice");
  action(g, "Back")();
  assert.equal(g.title, "Turbo Arena");
  action(g, "Opponent: vs CPU")();
  assert.ok(action(g, "Opponent: 2 Players"));
  action(g, "Sound: On")();
  assert.equal(g.sound, false);
  action(g, "Music: On")();
  const reloaded = makeGame(new Map(saves));
  const s = snap(reloaded);
  assert.equal(s.settings.p1, "rook");
  assert.equal(s.settings.p2, "lumen");
  assert.equal(s.settings.opponent, "2p");
  assert.equal(reloaded.read("musicOn", true), false);
});

test("Star Rush can be won with real movement keys and remembers records and achievement", () => {
  const saves = new Map(), posted = [];
  const g = makeGame(saves, posted);
  configure2p(g, "Zipp", "Rook");
  action(g, "Star Rush")();
  let s = snap(g);
  assert.equal(s.phase, "playing");
  assert.equal(s.modeId, "star");
  assert.equal(s.target, 5);
  assert.ok(s.stars.length >= 1);
  assert.equal(g.buttonEls[1].hidden, false, "P2 Blast is visible in local 2P mode");
  let frames = 0;
  while (snap(g).phase === "playing" && frames < 60 * 70) {
    const cur = snap(g);
    const p = cur.players[0];
    if (cur.stars.length) {
      const target = cur.stars.map(st => ({ st, d: Math.hypot(st.x - p.x, st.y - p.y) })).sort((a, b) => a.d - b.d)[0];
      setMove(g, 0, target.st.x - p.x, target.st.y - p.y);
    }
    g.handlers.update(1 / 60); frames++;
  }
  g.keys.clear();
  s = snap(g);
  assert.equal(s.phase, "result");
  assert.equal(s.winner, 0);
  assert.equal(s.scores[0], 5);
  assert.equal(s.settings.records.star[0], 1);
  assert.equal(g.title, "Player 1 wins!");
  assert.ok(posted.includes("turbo-arena-win"));
  // Rematch resets positions and scores using the same mode.
  action(g, "Rematch")();
  s = snap(g);
  assert.equal(s.phase, "playing");
  assert.equal(s.modeId, "star");
  assert.deepEqual(s.scores, [0, 0]);
  assert.ok(s.players[0].x < 300 && s.players[1].x > 650);
});

test("Ring Out scores real knockbacks off the platform and ends at three", () => {
  const saves = new Map(), posted = [];
  const g = makeGame(saves, posted);
  configure2p(g, "Rook", "Zipp");
  action(g, "Ring Out")();
  assert.equal(snap(g).modeId, "ring");
  assert.equal(snap(g).target, 3);
  let frames = 0, sawRingOut = false;
  while (snap(g).phase === "playing" && frames < 60 * 60) {
    const cur = snap(g), p = cur.players[0], q = cur.players[1];
    if (q.respawn > 0) {
      sawRingOut = true;
      setMove(g, 0, 480 - p.x, 268 - p.y);
    } else {
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
      if (d > 72) setMove(g, 0, dx, dy);
      else {
        setMove(g, 0, 0, 0);
        if (p.cooldown <= 0 && q.invuln <= 0) {
          // Face the rival with a tiny real movement tap, then use the real button.
          setMove(g, 0, dx, dy, 0);
          g.handlers.update(1 / 120);
          g.keys.clear();
          g.handlers.update(1 / 120);
          g.buttons["P1 Blast"]();
        }
      }
    }
    g.handlers.update(1 / 60); frames++;
  }
  g.keys.clear();
  const s = snap(g);
  assert.equal(s.phase, "result");
  assert.equal(s.winner, 0);
  assert.equal(s.scores[0], 3, "P1 scores three ring-outs");
  assert.equal(s.settings.records.ring[0], 1);
  assert.ok(sawRingOut, "a rival actually fell off the platform");
  assert.equal(action(g, "Change mode") !== null, true);
});

test("Ball Blitz passes the power-up, keyboard two-player controls and three real goals", () => {
  const saves = new Map(), posted = [];
  const g = makeGame(saves, posted);
  configure2p(g, "Rook", "Zipp");
  action(g, "Ball Blitz")();
  let s = snap(g);
  assert.equal(s.modeId, "ball");
  assert.ok(s.ball, "energy ball exists");
  assert.equal(s.ball.x, 480);
  assert.ok(s.powerups.some(q => q.type === "shield"));
  // Walk over the opening Shield power-up with real keys.
  let guard = 0;
  while (snap(g).powerups.length && guard++ < 60 * 8) {
    const cur = snap(g), p = cur.players[0], q = cur.powerups[0];
    setMove(g, 0, q.x - p.x, q.y - p.y);
    g.handlers.update(1 / 60);
  }
  s = snap(g);
  assert.ok(s.players[0].buffs.shield > 0, "Shield power-up applies a timed buff");
  // Two-player keyboard movement at the same time: P1 right, P2 left.
  const before = snap(g).players.map(p => p.x);
  g.keys.clear(); g.keys.add("KeyD"); g.keys.add("ArrowLeft");
  for (let i = 0; i < 24; i++) g.handlers.update(1 / 60);
  g.keys.clear();
  s = snap(g);
  assert.ok(s.players[0].x > before[0] + 15, "P1 moves right with D");
  assert.ok(s.players[1].x < before[1] - 10, "P2 moves left with ArrowLeft");
  // Score three goals by standing to the left of the ball and pulsing it right.
  let frames = 0;
  while (snap(g).phase === "playing" && frames < 60 * 90) {
    const cur = snap(g), p = cur.players[0], b = cur.ball;
    if (!b) break;
    // Stand behind the ball on the line from the ball to the centre of the right goal.
    const gx = 900 - b.x, gy = 270 - b.y, gl = Math.hypot(gx, gy) || 1;
    const ux = gx / gl, uy = gy / gl;
    const standX = b.x - ux * 56, standY = b.y - uy * 56;
    const dx = standX - p.x, dy = standY - p.y;
    if (Math.abs(dx) > 11 || Math.abs(dy) > 11) setMove(g, 0, dx, dy);
    else {
      // Face the shot direction with real keys, then use the real Blast button.
      g.keys.clear();
      if (ux > .08) g.keys.add("KeyD"); else if (ux < -.08) g.keys.add("KeyA");
      if (uy > .08) g.keys.add("KeyS"); else if (uy < -.08) g.keys.add("KeyW");
      g.handlers.update(1 / 120);
      g.keys.clear();
      g.handlers.update(1 / 120);
      if (p.cooldown <= 0) g.buttons["P1 Blast"]();
    }
    g.handlers.update(1 / 60); frames++;
  }
  g.keys.clear();
  s = snap(g);
  assert.equal(s.phase, "result");
  assert.equal(s.winner, 0);
  assert.equal(s.scores[0], 3, "P1 scores three goals");
  assert.equal(s.settings.records.ball[0], 1);
  assert.ok(g.title.startsWith("Player 1 wins!"));
});

test("blast cooldowns, pause restart, CPU rival and character differences use the real rules", () => {
  const saves = new Map();
  // CPU opponent moves and fires on its own while P1 stands still.
  const cpuGame = makeGame(saves);
  assert.equal(snap(cpuGame).settings.opponent, "cpu");
  action(cpuGame, "Star Rush")();
  const start = snap(cpuGame);
  assert.equal(start.players[1].char, "rook");
  assert.equal(cpuGame.buttonEls[1].hidden, true, "P2 Blast hides when the CPU controls player two");
  let cpuMoved = false, cpuFired = false;
  for (let i = 0; i < 60 * 6; i++) {
    cpuGame.handlers.update(1 / 60);
    const cur = snap(cpuGame);
    if (cur.phase !== "playing") break;
    if (Math.abs(cur.players[1].x - start.players[1].x) > 10) cpuMoved = true;
    if (cur.players[1].cooldown > 0 || cur.waves > 0) cpuFired = true;
  }
  assert.ok(cpuMoved, "CPU rival chases stars or power-ups");
  assert.ok(cpuFired, "CPU rival uses its blast");
  // Pause-style restart resets the current match, not the records.
  cpuGame.handlers.start();
  assert.equal(snap(cpuGame).phase, "playing");
  assert.equal(snap(cpuGame).modeId, "star");
  assert.ok(snap(cpuGame).players[0].x < 300);
  // Blast keys and cooldown for both players in local 2P.
  configure2p(cpuGame, "Nova", "Rook");
  action(cpuGame, "Star Rush")();
  cpuGame.keys.clear();
  cpuGame.handlers.key("Space");
  assert.ok(snap(cpuGame).players[0].cooldown > .2);
  const afterP1 = snap(cpuGame);
  cpuGame.handlers.key("Space"); // still cooling down: no extra wave
  assert.equal(snap(cpuGame).waves, afterP1.waves);
  cpuGame.handlers.key("Enter");
  assert.ok(snap(cpuGame).players[1].cooldown > .3);
  // Zipp covers more ground than Rook in the same time with the same key.
  const measure = charName => {
    const gg = makeGame(new Map());
    configure2p(gg, charName, "Nova");
    action(gg, "Star Rush")();
    gg.keys.clear(); gg.keys.add("KeyA");
    const x0 = snap(gg).players[0].x;
    for (let i = 0; i < 18; i++) gg.handlers.update(1 / 60);
    return x0 - snap(gg).players[0].x;
  };
  const zipp = measure("Zipp"), rook = measure("Rook");
  assert.ok(zipp > rook + 4, "Zipp is faster than Rook");
});

test("touch drag steers the correct fighter in solo and local two-player modes", () => {
  const saves = new Map();
  // Solo vs CPU: any drag moves P1.
  const solo = makeGame(saves);
  action(solo, "Star Rush")();
  const p0 = snap(solo).players[0].x;
  solo.handlers.down({ x: 300, y: 400, id: 9, type: "touch" });
  solo.handlers.move({ x: 345, y: 400, id: 9, type: "touch" });
  for (let i = 0; i < 20; i++) solo.handlers.update(1 / 60);
  solo.handlers.up({ x: 345, y: 400, id: 9, type: "touch" });
  assert.ok(snap(solo).players[0].x > p0 + 12, "solo drag steers P1");
  // Two players: left-half drag moves P1, right-half drag moves P2.
  const duo = makeGame(new Map());
  configure2p(duo, "Nova", "Rook");
  action(duo, "Star Rush")();
  const before = snap(duo).players.map(p => p.x);
  duo.handlers.down({ x: 160, y: 400, id: 1, type: "touch" });
  duo.handlers.move({ x: 195, y: 400, id: 1, type: "touch" });
  duo.handlers.down({ x: 700, y: 400, id: 2, type: "touch" });
  duo.handlers.move({ x: 665, y: 400, id: 2, type: "touch" });
  for (let i = 0; i < 20; i++) duo.handlers.update(1 / 60);
  duo.handlers.up({ x: 195, y: 400, id: 1, type: "touch" });
  duo.handlers.up({ x: 665, y: 400, id: 2, type: "touch" });
  const after = snap(duo).players;
  assert.ok(after[0].x > before[0] + 10, "left-half drag steers P1");
  assert.ok(after[1].x < before[1] - 8, "right-half drag steers P2");
});
