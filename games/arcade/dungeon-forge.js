// Dungeon Forge. A seeded top-down roguelite: generated rooms, enemy packs,
// forge boons, equipment, multi-phase bosses and persistent ember upgrades.
(() => {
  "use strict";
  const a = createArcade("dungeon-forge", "Dungeon Forge");
  const c = a.ctx;
  const W = 960, H = 540, TAU = Math.PI * 2;
  const ROOM = { x: 58, y: 50, w: 844, h: 430 };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const angleDiff = (a0, b0) => Math.atan2(Math.sin(a0 - b0), Math.cos(a0 - b0));
  const fmt = n => Math.max(0, Math.round(n)).toLocaleString("en-US");

  const WEAPONS = {
    blade: { name: "Cinder Blade", short: "Blade", dmg: 19, cd: .36, range: 88, arc: .95, melee: true, color: "#ffd074", sfx: 420 },
    bow: { name: "Arc Bow", short: "Bow", dmg: 15, cd: .39, range: 430, melee: false, speed: 560, color: "#8ff5ff", sfx: 610 },
    maul: { name: "Quake Maul", short: "Maul", dmg: 31, cd: .74, range: 98, arc: 1.28, melee: true, color: "#ff8d66", sfx: 210 }
  };
  const META = [
    { id: "vitality", name: "Vitality", desc: "+12 starting health per level." },
    { id: "might", name: "Forge Might", desc: "+10% attack damage per level." },
    { id: "greed", name: "Ember Greed", desc: "+12% embers from every run per level." }
  ];
  const META_MAX = 5;
  const COST = level => 25 + level * 25;
  const DIRS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function seedFor(seed, floor, salt = 0) {
    let h = (seed ^ Math.imul(floor, 374761393) ^ Math.imul(salt + 1, 668265263)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return (h ^ (h >>> 16)) >>> 0 || 1;
  }
  function post(id) {
    if (sent.has(id)) return;
    sent.add(id);
    a.postAchievement(id);
  }
  const sent = new Set();

  function defaultProgress() {
    return { embers: 0, bestFloor: 0, runs: 0, meta: { vitality: 0, might: 0, greed: 0 } };
  }
  function loadProgress() {
    const p = defaultProgress();
    const raw = a.read("progress", null);
    if (!raw || typeof raw !== "object") return p;
    p.embers = clamp(Math.floor(Number(raw.embers) || 0), 0, 1e9);
    p.bestFloor = clamp(Math.floor(Number(raw.bestFloor) || 0), 0, 9999);
    p.runs = clamp(Math.floor(Number(raw.runs) || 0), 0, 1e7);
    for (const m of META) p.meta[m.id] = clamp(Math.floor(Number(raw.meta?.[m.id]) || 0), 0, META_MAX);
    return p;
  }
  let progress = loadProgress();
  const saveProgress = () => a.save("progress", progress);

  function loadRun() {
    const raw = a.read("run", null);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (!Number.isFinite(raw.seed) || !Number.isFinite(raw.floor)) return null;
    if (!WEAPONS[raw.weapon]) return null;
    const floor = clamp(Math.floor(raw.floor), 1, 999);
    const maxHp = clamp(Math.floor(Number(raw.maxHp) || 100), 40, 9999);
    return {
      seed: raw.seed >>> 0, floor, hp: clamp(Math.floor(Number(raw.hp) || maxHp), 1, maxHp), maxHp,
      weapon: raw.weapon, embers: clamp(Math.floor(Number(raw.embers) || 0), 0, 1e9),
      kills: clamp(Math.floor(Number(raw.kills) || 0), 0, 1e7),
      upgrades: {
        damage: clamp(Math.floor(Number(raw.upgrades?.damage) || 0), 0, 12),
        speed: clamp(Math.floor(Number(raw.upgrades?.speed) || 0), 0, 8),
        reach: clamp(Math.floor(Number(raw.upgrades?.reach) || 0), 0, 6)
      }
    };
  }
  let savedRun = loadRun();
  function storeRun() {
    if (!state) return;
    savedRun = {
      seed: state.seed, floor: state.floor, hp: Math.max(1, Math.ceil(state.player.hp)), maxHp: state.maxHp,
      weapon: state.weapon, embers: state.embers, kills: state.kills, upgrades: { ...state.upgrades }
    };
    a.save("run", savedRun);
  }

  let phase = "menu";
  let state = null;
  let boonChoices = [];
  let result = null;
  let ambient = 0;
  let view = { scale: 1, ox: 0, oy: 0 };
  let shake = 0, flash = 0, hurtPulse = 0;
  let controller = { id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
  const particles = [];
  const floats = [];
  const projectiles = [];
  const slashes = [];
  const keysHeld = () => a.keys || new Set();
  const [attackButton] = a.controls([["Attack", () => tryAttack()]]);

  let musicOn = a.read("musicOn", true) !== false;
  let musicClock = 0, musicStep = 0;
  const MELODY = [146.83, 174.61, 196, 220, 196, 174.61, 164.81, 196, 220, 261.63, 246.94, 220, 196, 174.61, 146.83, 164.81];
  const BASS = [73.42, 73.42, 87.31, 82.41, 73.42, 65.41, 73.42, 55];

  function resize(w, h) {
    a.w = w; a.h = h;
    const reserve = 56;
    const scale = Math.max(.25, Math.min((w - 12) / W, (h - reserve - 10) / H));
    view = { scale, ox: (w - W * scale) / 2, oy: Math.max(4, (h - reserve - H * scale) / 2) };
    if (attackButton) attackButton.textContent = "Attack";
  }
  function toWorld(p) {
    return { x: (p.x - view.ox) / view.scale, y: (p.y - view.oy) / view.scale };
  }

  function makeObstacles(rnd, floor) {
    const list = [];
    const count = 3 + Math.min(4, Math.floor(floor / 2));
    for (let tries = 0; tries < 120 && list.length < count; tries++) {
      const w = 38 + rnd() * 58, h = 32 + rnd() * 54;
      const x = ROOM.x + 36 + rnd() * (ROOM.w - w - 72);
      const y = ROOM.y + 36 + rnd() * (ROOM.h - h - 72);
      const r = { x, y, w, h, kind: rnd() < .5 ? "pillar" : "rubble" };
      const sx = ROOM.x + ROOM.w / 2, sy = ROOM.y + ROOM.h - 48;
      const cxCheck = x < sx + 95 && x + w > sx - 95 && y < sy + 60 && y + h > sy - 60;
      const topCheck = floor % 3 === 0 && Math.abs(x + w / 2 - sx) < 110 && y < ROOM.y + 160;
      if (cxCheck || topCheck) continue;
      if (list.some(o => x < o.x + o.w + 26 && x + w + 26 > o.x && y < o.y + o.h + 26 && y + h + 26 > o.y)) continue;
      list.push(r);
    }
    return list;
  }
  function freeSpot(rnd, obstacles, padding, minPlayerDist, px, py) {
    for (let tries = 0; tries < 80; tries++) {
      const x = ROOM.x + padding + rnd() * (ROOM.w - padding * 2);
      const y = ROOM.y + padding + rnd() * (ROOM.h - padding * 2);
      if (dist(x, y, px, py) < minPlayerDist) continue;
      if (obstacles.some(o => x > o.x - padding - 8 && x < o.x + o.w + padding + 8 && y > o.y - padding - 8 && y < o.y + o.h + padding + 8)) continue;
      return { x, y };
    }
    return { x: ROOM.x + ROOM.w * .5, y: ROOM.y + ROOM.h * .35 };
  }

  function bossTitle(floor) {
    const tier = Math.floor(floor / 3);
    return ["Forge Golem", "Magma Warden", "Obsidian Titan", "Cinder Colossus"][(tier - 1) % 4];
  }
  function makeEnemy(kind, x, y, floor, rnd) {
    const scale = 1 + (floor - 1) * .16;
    if (kind === "boss") {
      const hp = Math.round((132 + floor * 40) * (1 + (floor - 3) * .05));
      return { kind, boss: true, name: bossTitle(floor), x, y, vx: 0, vy: 0, kx: 0, ky: 0, r: 33, hp, maxHp: hp, speed: 52 + floor * 2.2, dmg: 15 + Math.floor(floor * .9), touchCd: 0, shootCd: 1.5, phase2: false, hitFlash: 0, wobble: rnd() * 6 };
    }
    if (kind === "wisp") {
      const hp = Math.round(23 * scale);
      return { kind, x, y, vx: 0, vy: 0, kx: 0, ky: 0, r: 13, hp, maxHp: hp, speed: 88 + floor * 4.2, dmg: 9 + Math.floor(floor * .6), touchCd: 0, hitFlash: 0, wobble: rnd() * 6 };
    }
    if (kind === "skitter") {
      const hp = Math.round(14 * scale);
      return { kind, x, y, vx: 0, vy: 0, kx: 0, ky: 0, r: 10, hp, maxHp: hp, speed: 132 + floor * 5, dmg: 6 + Math.floor(floor * .45), touchCd: 0, hitFlash: 0, wobble: rnd() * 6 };
    }
    const hp = Math.round(27 * scale);
    return { kind: "caster", x, y, vx: 0, vy: 0, kx: 0, ky: 0, r: 14, hp, maxHp: hp, speed: 58 + floor * 2.4, dmg: 8 + Math.floor(floor * .5), touchCd: 0, shootCd: 1.2 + rnd() * .9, hitFlash: 0, wobble: rnd() * 6 };
  }

  function createFloor(floor, seed, hp, maxHp, carry) {
    const rnd = rng(seedFor(seed, floor, 1));
    const obstacles = makeObstacles(rnd, floor);
    const startX = ROOM.x + ROOM.w / 2, startY = ROOM.y + ROOM.h - 46;
    const enemies = [];
    if (floor % 3 === 0) {
      enemies.push(makeEnemy("boss", startX, ROOM.y + 88, floor, rnd));
      const adds = Math.min(2, Math.floor(floor / 3) - 1);
      for (let i = 0; i < adds; i++) {
        const spot = freeSpot(rnd, obstacles, 26, 170, startX, startY);
        enemies.push(makeEnemy("skitter", spot.x, spot.y, floor, rnd));
      }
    } else {
      const count = Math.min(16, 5 + floor * 2);
      const types = ["wisp", "skitter"];
      if (floor >= 2) types.push("caster");
      if (floor >= 4) types.push("wisp", "caster");
      for (let i = 0; i < count; i++) {
        const kind = types[Math.floor(rnd() * types.length)];
        const spot = freeSpot(rnd, obstacles, 25, 165, startX, startY);
        enemies.push(makeEnemy(kind, spot.x, spot.y, floor, rnd));
      }
    }
    const player = {
      x: startX, y: startY, vx: 0, vy: 0, r: 15, hp, maxHp,
      angle: -Math.PI / 2, cooldown: 0, invuln: .7, hurtFlash: 0
    };
    const floorStart = {
      seed, floor, hp, maxHp, weapon: carry.weapon, upgrades: { ...carry.upgrades }, embers: carry.embers, kills: carry.kills
    };
    return {
      seed, floor, obstacles, enemies, player, maxHp, weapon: carry.weapon,
      upgrades: { ...carry.upgrades }, embers: carry.embers, kills: carry.kills,
      floorStart, cleared: false, clearDelay: 0, time: 0, powerScale: rng(seedFor(seed, floor, 9))
    };
  }

  function beginFloor(floor, hp, carry) {
    state = createFloor(floor, carry.seed, hp, carry.maxHp, carry);
    phase = "playing";
    projectiles.length = 0; slashes.length = 0; particles.length = 0; floats.length = 0;
    controller.id = null; controller.dx = controller.dy = 0;
    shake = flash = hurtPulse = 0;
    a.play();
    const boss = state.enemies.find(e => e.boss);
    a.announce((boss ? "Boss floor " + floor + ": " + boss.name + ". " : "Floor " + floor + ". ") + state.enemies.length + " enemies.");
    updateHud();
    storeRun();
  }
  function startNewRun() {
    const seed = ((Date.now() ^ Math.imul(progress.runs + 1, 2654435761)) >>> 0) || 1;
    const maxHp = 100 + progress.meta.vitality * 12;
    beginFloor(1, maxHp, { seed, maxHp, weapon: "blade", upgrades: { damage: 0, speed: 0, reach: 0 }, embers: 0, kills: 0 });
  }
  function start() {
    if (state && state.floorStart && phase !== "result") {
      const f = state.floorStart;
      beginFloor(f.floor, f.hp, { seed: f.seed, maxHp: f.maxHp, weapon: f.weapon, upgrades: f.upgrades, embers: f.embers, kills: f.kills });
      return;
    }
    if (savedRun) continueRun(); else menu();
  }
  function continueRun() {
    const run = savedRun || loadRun();
    if (!run) { menu(); return; }
    beginFloor(run.floor, run.hp, run);
  }
  function updateHud() {
    if (state && (phase === "playing" || phase === "boon" || phase === "paused")) {
      const w = WEAPONS[state.weapon];
      const left = state.enemies.length;
      const boss = state.enemies.find(e => e.boss);
      a.stats((boss ? "Boss · " : "Floor ") + state.floor, w.short + " · " + (left ? left + " left" : "Cleared"), "HP " + Math.ceil(state.player.hp) + "/" + state.maxHp + " · Embers " + fmt(state.embers));
    } else {
      a.stats("Dungeon Forge", "Best floor " + progress.bestFloor, "Embers " + fmt(progress.embers));
    }
  }

  function menu() {
    phase = "menu"; state = null; savedRun = loadRun();
    updateHud();
    const info = "Carve through a generated dungeon, defeat its boss every third floor and choose a forge boon after each room.\nMove: WASD / arrows or drag on the arena. Attack: Space / J or the Attack button (auto-aims).\nDeath banks embers for permanent Forge upgrades. Your current floor saves automatically.";
    const choices = [];
    if (savedRun) choices.push(["Continue floor " + savedRun.floor, continueRun]);
    choices.push([savedRun ? "New run" : "Start run", startNewRun]);
    choices.push(["Forge upgrades", openForge]);
    choices.push(["How to play", showHelp]);
    choices.push(["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound(); menu(); }]);
    choices.push(["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("musicOn", musicOn); musicClock = 0; menu(); }]);
    a.show("Dungeon Forge", savedRun ? "Floor " + savedRun.floor + " awaits" : "Forge a legend", info, choices, "menu");
  }
  function showHelp() {
    phase = "help";
    a.show("How to play", "Smith's field notes",
      "GOAL\nSurvive as many floors as you can. Every third floor holds a boss with two phases. Clear a room to pick one of three forge boons.\n\nBLADES, BOWS AND MAULS\nCinder Blade swings a quick arc. Arc Bow fires piercing-fast bolts at long range. Quake Maul is slow but sweeps a wide, heavy arc.\n\nENEMIES\nEmber wisps chase you. Skitters are fast and fragile. Robed casters hurl fire orbs and keep their distance. Bosses fire spreads and summon help at half health.\n\nFORGE UPGRADES\nEmbers earned in a run are banked when the run ends. Spend them on Vitality, Forge Might and Ember Greed. Boons inside a run improve damage, speed, reach, health or replace your weapon.",
      [["Back", menu]], "help");
  }
  function openForge() {
    phase = "forge"; updateHud();
    const choices = META.map(m => {
      const lv = progress.meta[m.id];
      const max = lv >= META_MAX;
      const cost = max ? 0 : COST(lv);
      return [m.name + " Lv " + lv + "/" + META_MAX + (max ? " · Max" : " · " + cost + " embers"), max || progress.embers < cost ? null : () => buyMeta(m.id), "level-choice"];
    });
    choices.push(["Back", menu]);
    const info = META.map(m => m.name + ": " + m.desc + " (" + progress.meta[m.id] + "/" + META_MAX + ")").join("\n") +
      "\n\nEmbers in the bank: " + fmt(progress.embers) + ". Best floor: " + progress.bestFloor + ".";
    a.show("Forge upgrades", "Permanent smithing", info, choices, "forge");
  }
  function buyMeta(id) {
    const m = META.find(x => x.id === id);
    if (!m) return;
    const lv = progress.meta[id];
    if (lv >= META_MAX) return;
    const cost = COST(lv);
    if (progress.embers < cost) return;
    progress.embers -= cost;
    progress.meta[id] = lv + 1;
    saveProgress();
    a.tone(392, .12, "triangle", .06, 587);
    a.tone(587, .2, "triangle", .055, 784, .1);
    openForge();
  }

  function addFloat(x, y, text, color) {
    floats.push({ x, y, text, color, life: .9, max: .9 });
    if (floats.length > 60) floats.shift();
  }
  function burst(x, y, count, color, speed = 140, size = 3) {
    if (a.particleRate <= 0) return;
    for (let i = 0; i < Math.round(count * a.particleRate); i++) {
      const t = Math.random() * TAU, s = speed * (.3 + Math.random() * .8);
      particles.push({ x, y, vx: Math.cos(t) * s, vy: Math.sin(t) * s, life: .3 + Math.random() * .5, max: .8, size: size * (.5 + Math.random()), color });
    }
    if (particles.length > 420) particles.splice(0, particles.length - 420);
  }

  function nearestEnemy(x, y, max = 600) {
    let best = null, bd = max;
    for (const e of state.enemies) {
      const d = dist(x, y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function tryAttack() {
    if (phase !== "playing" || !state) return;
    const p = state.player;
    if (p.cooldown > 0) return;
    const w = WEAPONS[state.weapon];
    const target = nearestEnemy(p.x, p.y, w.melee ? 150 : 540);
    if (target) p.angle = Math.atan2(target.y - p.y, target.x - p.x);
    p.cooldown = w.cd * Math.max(.45, 1 - state.upgrades.speed * .08);
    slashes.push({ x: p.x, y: p.y, angle: p.angle, life: w.melee ? .2 : .12, max: w.melee ? .2 : .12, weapon: state.weapon, range: w.range + state.upgrades.reach * 12 });
    a.tone(w.sfx, w.melee ? .09 : .07, w.melee ? "triangle" : "sine", .055, w.melee ? w.sfx * .55 : w.sfx * 1.5);
    const dmg = w.dmg * (1 + state.upgrades.damage * .18) * (1 + progress.meta.might * .10);
    if (w.melee) {
      const range = w.range + state.upgrades.reach * 12;
      for (const e of state.enemies) {
        const d = dist(p.x, p.y, e.x, e.y);
        if (d > range + e.r) continue;
        const ang = Math.atan2(e.y - p.y, e.x - p.x);
        if (d > 20 && Math.abs(angleDiff(ang, p.angle)) > w.arc) continue;
        hitEnemy(e, dmg, Math.cos(ang) * (state.weapon === "maul" ? 260 : 150), Math.sin(ang) * (state.weapon === "maul" ? 260 : 150), w.color);
      }
      shake = Math.max(shake, state.weapon === "maul" ? .18 : .06);
    } else {
      projectiles.push({ team: "player", x: p.x + Math.cos(p.angle) * 18, y: p.y + Math.sin(p.angle) * 18, vx: Math.cos(p.angle) * w.speed, vy: Math.sin(p.angle) * w.speed, r: 7, dmg, life: 1.1, color: w.color });
    }
  }
  function hitEnemy(e, dmg, kx, ky, color = "#ffd074") {
    e.hp -= dmg; e.hitFlash = .15;
    e.kx += kx; e.ky += ky;
    burst(e.x, e.y, 6, color, 150, 3);
    addFloat(e.x, e.y - e.r - 5, Math.round(dmg) + "", "#ffe6ad");
    if (e.hp <= 0) killEnemy(e);
  }
  function killEnemy(e) {
    const idx = state.enemies.indexOf(e);
    if (idx < 0) return;
    state.enemies.splice(idx, 1);
    state.kills++;
    const base = e.boss ? 70 + state.floor * 8 : e.kind === "caster" ? 9 : e.kind === "skitter" ? 5 : 7;
    const gain = Math.max(1, Math.round(base * (1 + progress.meta.greed * .12)));
    state.embers += gain;
    burst(e.x, e.y, e.boss ? 42 : 14, e.boss ? "#ffb347" : "#ff7d5c", e.boss ? 250 : 170, e.boss ? 5 : 3.5);
    addFloat(e.x, e.y - 18, "+" + gain + " embers", "#ffd07a");
    a.tone(e.boss ? 110 : 180, e.boss ? .5 : .12, "sawtooth", .07, e.boss ? 45 : 90);
    if (e.boss) {
      a.tone(262, .25, "triangle", .06, 392, .1);
      a.tone(392, .35, "triangle", .06, 523, .25);
      post("dungeon-forge-boss");
    }
    updateHud();
  }
  function hurtPlayer(amount, reason = "hit") {
    if (phase !== "playing" || !state) return;
    const p = state.player;
    if (p.invuln > 0) return;
    p.hp -= amount;
    p.invuln = .72; p.hurtFlash = .28;
    hurtPulse = .35; flash = .22; shake = Math.max(shake, .16);
    burst(p.x, p.y, 12, "#ff6d62", 160, 3.4);
    a.tone(120, .2, "sawtooth", .075, 58);
    addFloat(p.x, p.y - 24, "-" + Math.round(amount), "#ff9d90");
    updateHud();
    if (p.hp <= 0) {
      p.hp = 0;
      finishRun();
    }
  }
  function finishRun() {
    if (!state) return;
    phase = "result";
    const floor = state.floor, kills = state.kills;
    const banked = Math.max(0, state.embers);
    progress.embers += banked;
    progress.runs += 1;
    progress.bestFloor = Math.max(progress.bestFloor, floor);
    saveProgress();
    a.save("run", null);
    savedRun = null;
    result = { floor, kills, banked };
    state = null;
    projectiles.length = 0; slashes.length = 0;
    a.tone(196, .35, "triangle", .07, 98);
    a.tone(147, .5, "sine", .06, 73, .18);
    updateHud();
    a.show("Run ended", "Floor " + floor + " · " + kills + " foes", "Embers banked: +" + fmt(banked) + ". Bank total: " + fmt(progress.embers) + ". Best floor: " + progress.bestFloor + ". Spend embers in the Forge before your next run.",
      [["New run", startNewRun], ["Forge upgrades", openForge], ["Menu", menu]], "result");
  }

  function buildBoons() {
    const rnd = rng(seedFor(state.seed, state.floor, 77));
    const pool = [];
    for (const id of Object.keys(WEAPONS)) if (id !== state.weapon) {
      pool.push({ id: "weapon:" + id, label: "Equip " + WEAPONS[id].name, desc: WEAPONS[id].name + ": " + (WEAPONS[id].melee ? (id === "maul" ? "slow, wide, heavy knockback" : "quick melee arc") : "long-range bolts"), apply: () => { state.weapon = id; } });
    }
    pool.push({ id: "damage", label: "Tempered Edge · +20% damage", desc: "Sharpen every strike.", apply: () => { state.upgrades.damage = Math.min(12, state.upgrades.damage + 1); } });
    pool.push({ id: "speed", label: "Swift Hands · +12% attack speed", desc: "Swing and fire faster.", apply: () => { state.upgrades.speed = Math.min(8, state.upgrades.speed + 1); } });
    pool.push({ id: "reach", label: "Long Reach · +18% attack range", desc: "Wider swings and farther bolts.", apply: () => { state.upgrades.reach = Math.min(6, state.upgrades.reach + 1); } });
    pool.push({ id: "hearts", label: "Kindled Heart · +25 max HP and heal 25", desc: "A sturdier forge body.", apply: () => { state.maxHp += 25; state.player.maxHp = state.maxHp; state.player.hp = Math.min(state.maxHp, state.player.hp + 25); } });
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const pick = [];
    if (state.player.hp < state.maxHp * .72) {
      pick.push({ id: "heal", label: "Mend · Restore 45% health", desc: "Catch your breath.", apply: () => { state.player.hp = Math.min(state.maxHp, state.player.hp + state.maxHp * .45); } });
    }
    for (const b of pool) { if (pick.length >= 3) break; if (!pick.some(x => x.id === b.id)) pick.push(b); }
    return pick;
  }
  function floorCleared() {
    if (!state || phase !== "playing") return;
    phase = "boon";
    state.cleared = true;
    boonChoices = buildBoons();
    const bossText = state.floor % 3 === 0 ? " · Boss defeated" : "";
    const info = "Floor " + state.floor + " cleared" + bossText + ". Pick one forge boon. Current: " + WEAPONS[state.weapon].name + ", " + Math.ceil(state.player.hp) + "/" + state.maxHp + " HP, " + state.embers + " embers.";
    a.show("Floor cleared", "Choose a forge boon", info,
      boonChoices.map((b, i) => [b.label, () => chooseBoon(i), "wide boon"]).concat([["Menu", menu, "minor"]]), "boon");
  }
  function chooseBoon(index) {
    const b = boonChoices[index];
    if (!b || !state) return;
    b.apply();
    const floor = state.floor + 1;
    const carry = { seed: state.seed, maxHp: state.maxHp, weapon: state.weapon, upgrades: { ...state.upgrades }, embers: state.embers, kills: state.kills };
    const hp = Math.max(1, Math.ceil(state.player.hp));
    a.tone(523, .14, "triangle", .06, 659);
    a.tone(784, .26, "sine", .055, 988, .1);
    beginFloor(floor, hp, carry);
  }

  function collide(e, r) {
    e.x = clamp(e.x, ROOM.x + r, ROOM.x + ROOM.w - r);
    e.y = clamp(e.y, ROOM.y + r, ROOM.y + ROOM.h - r);
    for (const o of state.obstacles) {
      const nx = clamp(e.x, o.x, o.x + o.w), ny = clamp(e.y, o.y, o.y + o.h);
      let dx = e.x - nx, dy = e.y - ny, d = Math.hypot(dx, dy);
      if (d >= r) continue;
      if (d < .001) {
        const left = e.x - o.x, right = o.x + o.w - e.x, top = e.y - o.y, bottom = o.y + o.h - e.y;
        const m = Math.min(left, right, top, bottom);
        if (m === left) e.x = o.x - r; else if (m === right) e.x = o.x + o.w + r; else if (m === top) e.y = o.y - r; else e.y = o.y + o.h + r;
      } else {
        e.x = nx + dx / d * r; e.y = ny + dy / d * r;
      }
    }
  }
  function insideObstacle(x, y) {
    return state.obstacles.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h);
  }

  function updateMusic(dt) {
    if (!musicOn || phase !== "playing") return;
    musicClock -= dt;
    if (musicClock > 0) return;
    musicClock += .24;
    const note = MELODY[musicStep % MELODY.length];
    a.tone(note, .21, "triangle", .022, note);
    if (musicStep % 2 === 0) a.tone(note * 2, .1, "sine", .009, note * 2);
    if (musicStep % 4 === 0) a.tone(BASS[(musicStep / 4) % BASS.length], .34, "sine", .032, BASS[(musicStep / 4) % BASS.length]);
    musicStep++;
  }

  function update(dt) {
    dt = clamp(dt || 0, 0, .06);
    ambient += dt;
    if (shake > 0) shake = Math.max(0, shake - dt * 2.6);
    if (flash > 0) flash = Math.max(0, flash - dt * 2);
    if (hurtPulse > 0) hurtPulse = Math.max(0, hurtPulse - dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt);
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i]; f.life -= dt; f.y -= dt * 28; if (f.life <= 0) floats.splice(i, 1); }
    for (let i = slashes.length - 1; i >= 0; i--) { slashes[i].life -= dt; if (slashes[i].life <= 0) slashes.splice(i, 1); }
    if (phase !== "playing" || !state) return;
    updateMusic(dt);
    state.time += dt;
    const p = state.player;
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);

    // Movement: keyboard, plus a relative drag stick on touch screens.
    let mx = 0, my = 0;
    for (const code of keysHeld()) { const d = DIRS[code]; if (d) { mx += d[0]; my += d[1]; } }
    const dragLen = Math.hypot(controller.dx, controller.dy);
    if (dragLen > 8) { mx += controller.dx / Math.max(46, dragLen) * Math.min(1, dragLen / 32); my += controller.dy / Math.max(46, dragLen) * Math.min(1, dragLen / 32); }
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    const speed = 226;
    p.vx += (mx * speed - p.vx) * Math.min(1, dt * 14);
    p.vy += (my * speed - p.vy) * Math.min(1, dt * 14);
    if (ml > .08 && sideDir(p)) p.angle = Math.atan2(my, mx);
    p.x += p.vx * dt; p.y += p.vy * dt;
    collide(p, p.r);
    function sideDir(pl) { return Math.hypot(pl.vx, pl.vy) > 18; }
    if (keysHeld().has("Space") || keysHeld().has("KeyJ")) tryAttack();

    // Enemies.
    for (const e of state.enemies) {
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.touchCd = Math.max(0, e.touchCd - dt);
      const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
      let ax = dx / d, ay = dy / d;
      if (e.kind === "caster") {
        if (d < 175) { ax = -ax; ay = -ay; }
        else if (d < 320) { ax = -ay * .7; ay = ax * 0 + dx / d * 0; ax = -dy / d * .8; ay = dx / d * .8; }
        e.shootCd -= dt;
        if (e.shootCd <= 0 && d < 520) {
          e.shootCd = 2.35;
          projectiles.push({ team: "enemy", x: e.x, y: e.y, vx: dx / d * 190, vy: dy / d * 190, r: 8, dmg: e.dmg, life: 3.2, color: "#ff8d66" });
          a.tone(240, .12, "sawtooth", .025, 170);
        }
      } else if (e.boss) {
        if (d < 105) { ax *= -.25; ay *= -.25; }
        e.shootCd -= dt;
        if (e.shootCd <= 0) {
          if (!e.phase2 && e.hp <= e.maxHp * .5) {
            e.phase2 = true; e.shootCd = 1.1;
            addFloat(e.x, e.y - 50, "Overdrive!", "#ffd27a");
            a.announce(e.name + " enters overdrive and summons aid.");
            for (let i = 0; i < 2; i++) { const ang = i ? 2.2 : 1.1; const s = freeSpot(state.powerScale, state.obstacles, 26, 150, p.x, p.y); state.enemies.push(makeEnemy("wisp", s.x, s.y, state.floor, state.powerScale)); }
            for (let i = 0; i < 8; i++) { const ang = i / 8 * TAU; projectiles.push({ team: "enemy", x: e.x, y: e.y, vx: Math.cos(ang) * 185, vy: Math.sin(ang) * 185, r: 9, dmg: e.dmg * .7, life: 3.4, color: "#ffb347" }); }
            a.tone(140, .38, "sawtooth", .07, 70);
          } else {
            const base = Math.atan2(dy, dx);
            const spread = e.phase2 ? [-.38, 0, .38, .76, -.76] : [-.22, 0, .22, .7];
            for (const off of spread) projectiles.push({ team: "enemy", x: e.x + Math.cos(base + off) * 26, y: e.y + Math.sin(base + off) * 26, vx: Math.cos(base + off) * 205, vy: Math.sin(base + off) * 205, r: 9, dmg: e.dmg * .72, life: 3.6, color: "#ff8d4d" });
            e.shootCd = e.phase2 ? 1.25 : 1.8;
            a.tone(170, .2, "sawtooth", .05, 95);
          }
        }
      } else {
        if (e.kind === "skitter") { const wob = Math.sin(state.time * 6 + e.wobble) * .35; const ox = ax; ax = ax * Math.cos(wob) - ay * Math.sin(wob); ay = ox * Math.sin(wob) + ay * Math.cos(wob); }
      }
      e.x += (ax * e.speed + e.kx) * dt; e.y += (ay * e.speed + e.ky) * dt;
      e.kx *= Math.exp(-5 * dt); e.ky *= Math.exp(-5 * dt);
      collide(e, e.r);
      if (d < e.r + p.r + 2 && e.touchCd <= 0) {
        e.touchCd = .85;
        hurtPlayer(e.dmg);
        if (phase !== "playing") return;
        p.vx -= dx / d * 130; p.vy -= dy / d * 130;
      }
    }
    // Soft separation so packs do not stack completely.
    for (let i = 0; i < state.enemies.length; i++) for (let j = i + 1; j < state.enemies.length; j++) {
      const x = state.enemies[i], y = state.enemies[j];
      const dx = y.x - x.x, dy = y.y - x.y, d = Math.hypot(dx, dy) || 1, min = x.r + y.r - 4;
      if (d < min) { const push = (min - d) * .5; x.x -= dx / d * push; x.y -= dy / d * push; y.x += dx / d * push; y.y += dy / d * push; }
    }

    // Projectiles.
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const q = projectiles[i];
      q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt;
      let gone = q.life <= 0 || q.x < ROOM.x - 20 || q.x > ROOM.x + ROOM.w + 20 || q.y < ROOM.y - 20 || q.y > ROOM.y + ROOM.h + 20 || insideObstacle(q.x, q.y);
      if (!gone && q.team === "player") {
        for (const e of [...state.enemies]) {
          if (dist(q.x, q.y, e.x, e.y) < q.r + e.r) {
            hitEnemy(e, q.dmg, q.vx * .22, q.vy * .22, q.color);
            gone = true; break;
          }
        }
      } else if (!gone && q.team === "enemy") {
        if (dist(q.x, q.y, p.x, p.y) < q.r + p.r - 3) { hurtPlayer(q.dmg); gone = true; }
      }
      if (gone) projectiles.splice(i, 1);
      if (phase !== "playing") return;
    }

    // Room clear with a short beat so the final hit reads.
    if (!state.enemies.length) {
      state.clearDelay += dt;
      if (state.clearDelay > .42 && phase === "playing") floorCleared();
    } else state.clearDelay = 0;
    updateHud();
  }

  function key(code) {
    if (phase !== "playing") return;
    if (code === "Space" || code === "KeyJ") tryAttack();
    if (code === "KeyE" || code === "Enter") {
      // Quick nudge toward the nearest foe makes keyboard-only play responsive.
      const e = nearestEnemy(state.player.x, state.player.y, 220);
      if (e) { state.player.angle = Math.atan2(e.y - state.player.y, e.x - state.player.x); tryAttack(); }
    }
  }
  function down(p) {
    if (phase !== "playing" || !p) return;
    controller = { id: p.id, ox: p.x, oy: p.y, dx: 0, dy: 0 };
  }
  function move(p) {
    if (phase !== "playing" || !controller || controller.id !== p.id) return;
    let dx = p.x - controller.ox, dy = p.y - controller.oy;
    const l = Math.hypot(dx, dy);
    if (l > 48) { controller.ox += dx * (1 - 48 / l); controller.oy += dy * (1 - 48 / l); dx = p.x - controller.ox; dy = p.y - controller.oy; }
    controller.dx = dx; controller.dy = dy;
  }
  function up(p) {
    if (controller && (p?.id === undefined || p.id === controller.id)) { controller.id = null; controller.dx = controller.dy = 0; }
  }
  function clear() { controller.id = null; controller.dx = controller.dy = 0; }

  // ---------- Drawing ----------
  function rr(x, y, w, h, r, fill, stroke) {
    c.beginPath(); c.roundRect(x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); }
  }
  function circle(x, y, r, fill, stroke, lw = 2) { c.beginPath(); c.arc(x, y, r, 0, TAU); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } }
  function drawForgeFloor(now) {
    const g = c.createRadialGradient(W / 2, H * .44, 40, W / 2, H * .44, 600);
    g.addColorStop(0, "#321b33"); g.addColorStop(.55, "#1d1024"); g.addColorStop(1, "#0c0712");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // Stone floor tiles.
    for (let y = ROOM.y; y < ROOM.y + ROOM.h; y += 43) for (let x = ROOM.x; x < ROOM.x + ROOM.w; x += 43) {
      const alt = ((x / 43 | 0) + (y / 43 | 0)) % 2;
      c.fillStyle = alt ? "#2a1930" : "#25152b";
      c.fillRect(x + 1, y + 1, 41, 41);
      c.fillStyle = "rgba(255,205,140,.04)"; c.fillRect(x + 3, y + 3, 37, 2);
      if (((x * 7 + y * 13) % 89) === 0) { c.strokeStyle = "rgba(0,0,0,.22)"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + 9, y + 11); c.lineTo(x + 23, y + 19); c.lineTo(x + 19, y + 34); c.stroke(); }
    }
    // Room frame and corner braziers.
    c.strokeStyle = "#5d3149"; c.lineWidth = 10; c.strokeRect(ROOM.x - 5, ROOM.y - 5, ROOM.w + 10, ROOM.h + 10);
    c.strokeStyle = "#c97b47"; c.lineWidth = 2; c.strokeRect(ROOM.x + 1, ROOM.y + 1, ROOM.w - 2, ROOM.h - 2);
    for (const [bx, by] of [[ROOM.x + 22, ROOM.y + 22], [ROOM.x + ROOM.w - 22, ROOM.y + 22], [ROOM.x + 22, ROOM.y + ROOM.h - 22], [ROOM.x + ROOM.w - 22, ROOM.y + ROOM.h - 22]]) {
      const fg = c.createRadialGradient(bx, by, 2, bx, by, 70);
      fg.addColorStop(0, "rgba(255,170,70,.32)"); fg.addColorStop(1, "rgba(255,120,40,0)");
      c.fillStyle = fg; c.beginPath(); c.arc(bx, by, 70 + Math.sin(now * 4 + bx) * 5, 0, TAU); c.fill();
      rr(bx - 8, by - 5, 16, 13, 3, "#3a202c", "#9a5a4e");
      c.fillStyle = "#ffb348"; c.beginPath(); c.moveTo(bx - 5, by - 5); c.quadraticCurveTo(bx + Math.sin(now * 9 + bx) * 4, by - 22, bx + 5, by - 5); c.fill();
      c.fillStyle = "#ffe6a0"; c.beginPath(); c.ellipse(bx, by - 8, 2.2, 5, 0, 0, TAU); c.fill();
    }
  }
  function drawObstacles() {
    for (const o of state.obstacles) {
      c.fillStyle = "rgba(0,0,0,.35)"; rr(o.x + 5, o.y + 7, o.w, o.h, 6, "rgba(0,0,0,.35)");
      if (o.kind === "pillar") {
        rr(o.x, o.y, o.w, o.h, 8, "#3f2540", "#8a5161");
        rr(o.x + 5, o.y + 4, o.w - 10, 7, 3, "#6b3d5a");
        c.fillStyle = "rgba(255,178,90,.22)"; c.fillRect(o.x + o.w * .5 - 2, o.y + 12, 4, o.h - 22);
        c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(o.x + 3, o.y + o.h - 6, o.w - 6, 4);
      } else {
        rr(o.x, o.y, o.w, o.h, 12, "#33213c", "#6b4664");
        for (let i = 0; i < 5; i++) circle(o.x + 12 + (i * 37) % (o.w - 18), o.y + 11 + (i * 23) % (o.h - 18), 4 + i % 3, i % 2 ? "#4a2c4e" : "#24172d");
      }
    }
  }
  function drawPlayer(now) {
    if (!state) return;
    const p = state.player, w = WEAPONS[state.weapon];
    // Aim line and ground shadow.
    c.save();
    c.translate(p.x, p.y);
    c.fillStyle = "rgba(0,0,0,.36)"; c.beginPath(); c.ellipse(0, 15, 20, 8, 0, 0, TAU); c.fill();
    c.rotate(p.angle);
    if (p.invuln > 0) { c.globalAlpha = .55 + .35 * Math.sin(now * 24); circle(0, 0, 30, null, "#ffe2a1", 2); c.globalAlpha = 1; }
    // Cape, armor and smith's hood.
    c.fillStyle = p.hurtFlash > 0 ? "#ff8b7d" : "#7d2c3c"; c.beginPath(); c.moveTo(-18, -10); c.quadraticCurveTo(-27, 0, -16, 13); c.lineTo(2, 8); c.lineTo(0, -9); c.closePath(); c.fill();
    rr(-13, -12, 26, 24, 9, p.hurtFlash > 0 ? "#ff9c8a" : "#3d4b68", "#9bb0d4");
    c.fillStyle = "#ffcf73"; c.beginPath(); c.arc(5, 0, 11, 0, TAU); c.fill();
    c.fillStyle = "#222439"; c.beginPath(); c.arc(6, 0, 7.5, 0, TAU); c.fill();
    c.fillStyle = "#8ff5ff"; c.fillRect(4, -4.5, 5, 2.4); c.fillRect(4, 1.8, 5, 2.4);
    // Weapon silhouette points with facing direction.
    c.strokeStyle = w.color; c.lineWidth = 4; c.lineCap = "round";
    c.beginPath(); c.moveTo(10, 12); c.lineTo(28, 12); c.stroke();
    if (state.weapon === "bow") { c.strokeStyle = "#f4e2b8"; c.lineWidth = 2.4; c.beginPath(); c.arc(18, 0, 14, -1.25, 1.25); c.stroke(); c.beginPath(); c.moveTo(22, -13); c.lineTo(22, 13); c.stroke(); }
    else if (state.weapon === "maul") { c.fillStyle = "#e6c7a1"; c.fillRect(23, -13, 9, 26); c.fillStyle = "#9c7a68"; c.fillRect(25, -9, 2, 18); }
    else { c.strokeStyle = "#fff0c0"; c.lineWidth = 2; c.beginPath(); c.moveTo(25, 6); c.lineTo(42, 0); c.lineTo(41, 8); c.stroke(); }
    c.restore();
  }
  function drawEnemy(e, now) {
    c.save(); c.translate(e.x, e.y);
    c.fillStyle = "rgba(0,0,0,.32)"; c.beginPath(); c.ellipse(0, e.r * .78, e.r * 1.05, e.r * .42, 0, 0, TAU); c.fill();
    const bob = Math.sin(now * 5 + e.wobble) * 1.5;
    if (e.kind === "wisp") {
      const g = c.createRadialGradient(0, bob, 2, 0, bob, e.r * 2.4);
      g.addColorStop(0, "rgba(255,170,80,.7)"); g.addColorStop(1, "rgba(255,100,60,0)");
      c.fillStyle = g; c.beginPath(); c.arc(0, bob, e.r * 2.4, 0, TAU); c.fill();
      c.fillStyle = e.hitFlash > 0 ? "#fff1d0" : "#ff7d4e"; c.beginPath(); c.arc(0, bob, e.r, 0, TAU); c.fill();
      c.fillStyle = "#ffd36b"; c.beginPath(); c.arc(-4, bob - 2, 5, 0, TAU); c.fill();
      c.fillStyle = "#3c1b2d"; c.beginPath(); c.arc(-1, bob - 3, 3, 0, TAU); c.fill();
      c.fillStyle = "#fff2c8"; c.beginPath(); c.arc(5, bob - 1, 2, 0, TAU); c.fill();
      c.fillStyle = "#ff9a4e"; c.beginPath(); c.moveTo(-8, bob - 10); c.lineTo(-4, bob - 19 + Math.sin(now * 12) * 2); c.lineTo(0, bob - 10); c.fill();
    } else if (e.kind === "skitter") {
      c.strokeStyle = e.hitFlash > 0 ? "#fff" : "#b26786"; c.lineWidth = 2.4; c.lineCap = "round";
      for (let i = 0; i < 4; i++) { const a0 = Math.PI * (.25 + i * .5), wig = Math.sin(now * 11 + i) * 2; c.beginPath(); c.moveTo(Math.cos(a0) * 6, Math.sin(a0) * 6); c.lineTo(Math.cos(a0) * 16, Math.sin(a0) * 16 + wig); c.stroke(); c.beginPath(); c.moveTo(-Math.cos(a0) * 6, Math.sin(a0) * 6); c.lineTo(-Math.cos(a0) * 16, Math.sin(a0) * 16 - wig); c.stroke(); }
      c.fillStyle = e.hitFlash > 0 ? "#fff1e8" : "#49233d"; c.beginPath(); c.ellipse(0, 0, 13, 10, 0, 0, TAU); c.fill();
      c.fillStyle = "#ff5d7d"; c.beginPath(); c.arc(-5, -2, 3, 0, TAU); c.arc(5, -2, 3, 0, TAU); c.fill();
      c.fillStyle = "#ffd28a"; c.beginPath(); c.moveTo(-5, -6); c.lineTo(-1, -12); c.lineTo(1, -6); c.moveTo(8, -5); c.lineTo(12, -10); c.lineTo(12, -3); c.fill();
    } else if (e.kind === "caster") {
      c.fillStyle = "#34213f"; c.beginPath(); c.moveTo(-17, 16); c.quadraticCurveTo(-12, -8, 0, -19); c.quadraticCurveTo(12, -8, 17, 16); c.closePath(); c.fill();
      c.fillStyle = e.hitFlash > 0 ? "#fff0e0" : "#6d355f"; c.beginPath(); c.moveTo(-10, 14); c.quadraticCurveTo(-7, -4, 0, -14); c.quadraticCurveTo(7, -4, 10, 14); c.closePath(); c.fill();
      c.fillStyle = "#161026"; c.beginPath(); c.ellipse(0, -6, 8, 9, 0, 0, TAU); c.fill();
      c.fillStyle = "#ffbe5e"; c.beginPath(); c.arc(-3.5, -6, 2.2, 0, TAU); c.arc(3.5, -6, 2.2, 0, TAU); c.fill();
      const orb = c.createRadialGradient(16, 3, 1, 16, 3, 13); orb.addColorStop(0, "#fff0ad"); orb.addColorStop(.5, "#ff9b4c"); orb.addColorStop(1, "rgba(255,100,60,0)");
      c.fillStyle = orb; c.beginPath(); c.arc(16 + Math.sin(now * 4) * 2, 3, 13, 0, TAU); c.fill();
    } else if (e.boss) {
      const flip = e.phase2 ? 1 : 0;
      const g = c.createRadialGradient(0, -4, 6, 0, 0, 62);
      g.addColorStop(0, e.phase2 ? "rgba(255,86,60,.42)" : "rgba(255,150,60,.26)"); g.addColorStop(1, "rgba(255,80,30,0)");
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 62, 0, TAU); c.fill();
      c.fillStyle = e.hitFlash > 0 ? "#fff0d0" : "#342c46"; rr(-30, -28, 60, 60, 16, e.hitFlash > 0 ? "#fff0d0" : "#342c46", e.phase2 ? "#ff6f5c" : "#b078a0");
      c.fillStyle = "#4d4164"; rr(-24, -35, 48, 18, 8, "#4d4164");
      // Horns and molten core.
      c.fillStyle = "#d1a6c8"; c.beginPath(); c.moveTo(-22, -30); c.lineTo(-38, -48); c.lineTo(-12, -34); c.fill(); c.beginPath(); c.moveTo(22, -30); c.lineTo(38, -48); c.lineTo(12, -34); c.fill();
      const cg = c.createRadialGradient(0, 0, 1, 0, 0, 18); cg.addColorStop(0, "#fff6c2"); cg.addColorStop(.45, e.phase2 ? "#ff5a36" : "#ff9a45"); cg.addColorStop(1, "rgba(255,90,40,.1)");
      c.fillStyle = cg; c.beginPath(); c.arc(0, 0, 18 + Math.sin(now * 5) * 1.5, 0, TAU); c.fill();
      c.fillStyle = "#1e1628"; c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.fill();
      c.fillStyle = "#ffd36b"; c.fillRect(-20, -17, 10, 5); c.fillRect(10, -17, 10, 5);
      c.fillStyle = "#6f5a88"; rr(-33, 14, 18, 16, 5, "#6f5a88"); rr(15, 14, 18, 16, 5, "#6f5a88");
      if (flip) { c.strokeStyle = "rgba(255,120,80,.7)"; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 43 + Math.sin(now * 6) * 3, 0, TAU); c.stroke(); }
    }
    c.restore();
    if (e.hp < e.maxHp || e.boss) {
      const bw = e.boss ? 86 : Math.max(24, e.r * 2.2), bx = e.x - bw / 2, by = e.y - e.r - (e.boss ? 34 : 15);
      rr(bx - 1, by - 1, bw + 2, 6, 3, "rgba(10,6,16,.8)");
      c.fillStyle = e.boss ? "#ffb347" : "#ff6d62"; c.fillRect(bx, by, bw * clamp(e.hp / e.maxHp, 0, 1), 4);
      if (e.boss) { c.font = "800 11px system-ui,sans-serif"; c.textAlign = "center"; c.fillStyle = "#ffe8c2"; c.fillText(e.name, e.x, by - 5); }
    }
  }
  function drawWorld(now) {
    drawForgeFloor(now);
    if (state) {
      drawObstacles();
      // Telegraph circles under casters.
      for (const f of floats) { c.globalAlpha = clamp(f.life / f.max, 0, 1); c.font = "800 14px system-ui,sans-serif"; c.textAlign = "center"; c.fillStyle = f.color; c.fillText(f.text, f.x, f.y); c.globalAlpha = 1; }
    }
    for (const q of projectiles) {
      const gl = c.createRadialGradient(q.x, q.y, 1, q.x, q.y, q.r * 2.4); gl.addColorStop(0, "#fff8dd"); gl.addColorStop(.4, q.color); gl.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = gl; c.beginPath(); c.arc(q.x, q.y, q.r * 2.4, 0, TAU); c.fill();
    }
    if (state) {
      for (const e of state.enemies) drawEnemy(e, now);
      for (const s of slashes) {
        const k = 1 - s.life / s.max;
        c.save(); c.translate(s.x, s.y); c.rotate(s.angle);
        c.globalAlpha = (1 - k) * .85; c.strokeStyle = s.weapon === "maul" ? "#ffb07a" : "#ffe0a0"; c.lineWidth = s.weapon === "maul" ? 16 : 10; c.lineCap = "round";
        const arc = s.weapon === "maul" ? 1.28 : .95;
        c.beginPath(); c.arc(0, 0, s.range * (.55 + k * .42), -arc, arc); c.stroke();
        c.globalAlpha = 1; c.restore();
      }
      drawPlayer(now);
      // Touch stick marker.
      if (controller.id !== null) {
        const wx = (controller.ox - view.ox) / view.scale, wy = (controller.oy - view.oy) / view.scale;
        circle(wx, wy, 30, "rgba(255,210,140,.09)", "rgba(255,210,140,.35)", 2);
        circle(wx + controller.dx, wy + controller.dy, 13, "rgba(255,210,140,.35)");
      }
    }
    for (const p of particles) { c.globalAlpha = clamp(p.life / p.max, 0, 1); c.fillStyle = p.color; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    c.globalAlpha = 1;
    // Warm forge vignette.
    const vg = c.createRadialGradient(W / 2, H / 2, 240, W / 2, H / 2, 590); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(5,2,10,.6)");
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    if (flash > 0) { c.fillStyle = "rgba(255,70,55," + (flash * .45).toFixed(3) + ")"; c.fillRect(0, 0, W, H); }
  }
  function draw(now) {
    c.fillStyle = "#0c0712"; c.fillRect(0, 0, a.w, a.h);
    c.save();
    c.translate(view.ox + (shake > 0 ? Math.sin(now * 90) * shake * 8 : 0), view.oy + (shake > 0 ? Math.cos(now * 70) * shake * 5 : 0));
    c.scale(view.scale, view.scale);
    c.beginPath(); c.rect(0, 0, W, H); c.clip();
    drawWorld(now);
    c.restore();
    if (state && phase === "playing" && state.enemies.some(e => e.boss)) {
      const boss = state.enemies.find(e => e.boss);
      const bw = Math.min(420, a.w * .56), bx = (a.w - bw) / 2, by = 8;
      rr(bx - 3, by - 3, bw + 6, 15, 7, "rgba(12,7,18,.85)", "#b078a0");
      c.fillStyle = "#ff8b4d"; c.fillRect(bx, by, bw * clamp(boss.hp / boss.maxHp, 0, 1), 9);
      c.fillStyle = "#ffe6bd"; c.font = "800 11px system-ui,sans-serif"; c.textAlign = "center"; c.fillText(boss.name + (boss.phase2 ? " · Overdrive" : ""), a.w / 2, by + 8.5);
    }
  }

  a.run({
    help: "Move with WASD/arrows or drag. Attack with Space/J or the Attack button.",
    menu, start, update, draw, resize,
    preview(dt) { ambient += clamp(dt || 0, 0, .06); },
    key, down, move, up, clear,
    canPause: () => phase === "playing",
    snapshot() {
      return JSON.parse(JSON.stringify({
        phase, floor: state?.floor || 0, seed: state?.seed || 0, hp: state?.player?.hp || 0, maxHp: state?.maxHp || 0,
        weapon: state?.weapon || "", embers: state?.embers || 0, kills: state?.kills || 0,
        enemies: state ? state.enemies.map(e => ({ kind: e.kind, boss: Boolean(e.boss), hp: e.hp, x: e.x, y: e.y, r: e.r, phase2: Boolean(e.phase2) })) : [],
        player: state ? { x: state.player.x, y: state.player.y, cooldown: state.player.cooldown, invuln: state.player.invuln, angle: state.player.angle } : null,
        obstacles: state ? state.obstacles.length : 0,
        boons: boonChoices.map(b => b.id), progress: JSON.parse(JSON.stringify(progress)),
        savedRun: savedRun ? { ...savedRun } : null, result
      }));
    }
  });
})();
