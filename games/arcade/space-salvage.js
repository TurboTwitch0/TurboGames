// Space Salvage. A top-down salvage expedition with inertial flight, drifting
// hazards, a cargo hold and upgrades that persist between runs.
(() => {
  "use strict";
  const a = createArcade("space-salvage", "Space Salvage");
  const c = a.ctx;
  const tau = Math.PI * 2;
  const W = 1200, H = 800, SHIP_R = 15, DOCK_R = 68;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const int = (v, lo, hi, fallback) => Number.isFinite(Number(v)) ? clamp(Math.floor(Number(v)), lo, hi) : fallback;
  const midi = n => 440 * 2 ** ((n - 69) / 12);
  const VALUE = { scrap: 22, alloy: 42, crystal: 65 };
  const TYPE_NAME = { scrap: "Scrap", alloy: "Alloy", crystal: "Crystal" };
  const UPGRADES = [
    { id: "cargo", name: "Cargo Bay", desc: "+3 cargo slots", base: 55, step: 50, max: 3 },
    { id: "engine", name: "Ion Engine", desc: "+12% speed and thrust", base: 50, step: 45, max: 3 },
    { id: "hull", name: "Hull Plating", desc: "+25 maximum hull", base: 45, step: 40, max: 3 },
    { id: "tractor", name: "Tractor Coil", desc: "+32 pickup reach", base: 40, step: 35, max: 3 }
  ];
  const SECTORS = [
    {
      name: "Debris Belt", tag: "Scrap fields and loose rock", unlock: 0, time: 78, multiplier: 1,
      bg: ["#06182c", "#0b3852", "#040a17"], accent: "#65e7ff", accent2: "#ffcf6b", planet: "#1c6f86",
      station: { x: 600, y: 716 }, start: { x: 600, y: 632 },
      pickups: [[620, 548, "crystal"], [770, 470, "alloy"], [390, 505, "scrap"], [900, 340, "alloy"],
        [300, 270, "scrap"], [640, 205, "crystal"], [1010, 560, "scrap"], [165, 585, "crystal"], [515, 365, "scrap"]],
      asteroids: [[140, 150, 36, 24, -12, .4], [960, 170, 42, -22, 16, -.3], [1090, 420, 30, -16, -18, .6],
        [250, 690, 34, 15, -10, .2], [835, 118, 24, -11, 22, -.5], [1115, 655, 32, -18, 12, .35], [62, 350, 28, 21, 11, -.25]],
      mines: [[335, 445], [900, 515], [708, 300], [235, 185]],
      storms: [[430, 305, 84, "ion"], [850, 600, 78, "ion"]]
    },
    {
      name: "Cinder Reach", tag: "Ember storms and rich alloy", unlock: 200, time: 80, multiplier: 1.3,
      bg: ["#1c0b16", "#572118", "#0b0612"], accent: "#ffb45e", accent2: "#6ff5ff", planet: "#a23e24",
      station: { x: 175, y: 690 }, start: { x: 175, y: 598 },
      pickups: [[370, 600, "crystal"], [540, 645, "alloy"], [430, 410, "scrap"], [720, 560, "crystal"],
        [900, 470, "alloy"], [600, 270, "scrap"], [950, 190, "crystal"], [1110, 500, "scrap"], [280, 260, "alloy"], [760, 680, "crystal"]],
      asteroids: [[520, 140, 38, 20, 14, -.35], [880, 90, 30, -14, 20, .4], [1120, 250, 42, -20, -12, .25],
        [130, 250, 32, 16, 8, -.5], [650, 430, 26, -12, -20, .6], [1080, 670, 34, -18, -9, .3], [260, 480, 28, 15, 12, .45]],
      mines: [[450, 530], [820, 380], [610, 590], [345, 190], [1010, 600]],
      storms: [[520, 320, 86, "ember"], [920, 280, 72, "ember"], [160, 400, 68, "ember"]]
    },
    {
      name: "Violet Rift", tag: "Rift storms and rare crystal", unlock: 500, time: 84, multiplier: 1.65,
      bg: ["#100a2b", "#3c1d68", "#070516"], accent: "#c6a2ff", accent2: "#66f2c0", planet: "#5f43b6",
      station: { x: 1020, y: 715 }, start: { x: 1020, y: 625 },
      pickups: [[820, 550, "crystal"], [660, 635, "alloy"], [900, 400, "scrap"], [690, 420, "crystal"],
        [480, 560, "alloy"], [560, 250, "crystal"], [310, 360, "scrap"], [220, 600, "crystal"], [380, 150, "alloy"],
        [1160, 300, "scrap"], [860, 120, "alloy"]],
      asteroids: [[180, 170, 40, 22, 14, -.4], [500, 110, 32, -16, -18, .3], [760, 70, 38, -20, 12, .5],
        [1160, 130, 36, -24, -10, -.2], [80, 420, 34, 18, 10, .4], [1070, 430, 30, -12, -22, .6],
        [460, 680, 36, 16, -8, -.3], [610, 490, 24, -14, 22, .2], [930, 290, 26, 14, -16, -.5]],
      mines: [[740, 500], [420, 450], [560, 330], [270, 520], [950, 220], [1160, 600]],
      storms: [[360, 260, 90, "rift"], [780, 300, 82, "rift"], [570, 560, 76, "rift"], [1040, 540, 60, "rift"]]
    }
  ];
  const help = "Fly with WASD or the arrow keys. On touch, hold or drag to steer toward your finger. Collect glowing salvage, then fly into the dock to bank it. Space or Brake slows the ship. Return before oxygen or hull runs out.";
  const melody = [62, 0, 69, 0, 65, 0, 72, 0, 64, 0, 67, 0, 60, 0, 62, 0, 62, 0, 70, 0, 65, 0, 74, 0, 67, 0, 64, 0, 60, 0, 57, 0];
  const bass = [38, 38, 41, 41, 36, 36, 33, 33];
  let musicOn = a.read("musicOn", true) !== false;
  let musicStep = 0, musicClock = 0;
  let progress = loadProgress();
  let selectedSector = int(a.read("sector", 0), 0, 2, 0);
  if (progress.lifetime < SECTORS[selectedSector].unlock) selectedSector = 0;
  let state = null;
  let view = { cx: 0, cy: 0, scale: 1, vertical: false, playH: 1 };
  const [brakeButton] = a.controls([["Brake", () => brakePulse()]]);
  brakeButton?.setAttribute?.("aria-label", "Brake the ship");

  function freshProgress() {
    return { v: 1, credits: 0, lifetime: 0, upgrades: { cargo: 0, engine: 0, hull: 0, tractor: 0 }, best: [0, 0, 0], runs: 0 };
  }
  function loadProgress() {
    const clean = freshProgress();
    const raw = a.read("progress", null);
    if (raw && typeof raw === "object") {
      clean.credits = int(raw.credits, 0, 1e9, 0);
      clean.lifetime = Math.max(int(raw.lifetime, 0, 1e9, 0), clean.credits);
      clean.runs = int(raw.runs, 0, 1e6, 0);
      if (raw.upgrades && typeof raw.upgrades === "object") {
        for (const u of UPGRADES) clean.upgrades[u.id] = int(raw.upgrades[u.id], 0, u.max, 0);
      }
      if (Array.isArray(raw.best)) for (let i = 0; i < 3; i++) clean.best[i] = int(raw.best[i], 0, 1e9, 0);
    }
    return clean;
  }
  function saveProgress() { a.save("progress", progress); }
  function creditsOf(u, level) { return u.base + u.step * level; }
  function unlockedFor(index) { return progress.lifetime >= SECTORS[index].unlock; }
  function editState(up) { return {
    capacity: () => 6 + 3 * up.cargo, maxHull: () => 100 + 25 * up.hull,
    maxSpeed: () => 190 + 28 * up.engine, accel: () => 520 + 36 * up.engine,
    reach: () => 30 + 32 * up.tractor
  }; }
  function shipStats() { return editState(progress.upgrades); }

  function layout() {
    const reserve = a.playing ? 52 : 0;
    const playH = Math.max(1, a.h - reserve);
    const vertical = playH > a.w * 1.08;
    const scale = vertical ? Math.min(a.w / H, playH / W) : Math.min(a.w / W, playH / H);
    view = { cx: a.w / 2, cy: playH / 2, scale: Math.max(.05, scale), vertical, playH };
  }
  function toWorld(p) {
    const u = (p.x - view.cx) / view.scale, v = (p.y - view.cy) / view.scale;
    return { x: W / 2 + (view.vertical ? -v : u), y: H / 2 + (view.vertical ? u : v) };
  }
  function defNow() { return SECTORS[state ? state.sector : selectedSector]; }
  function updateHud() {
    if (!state) {
      const d = SECTORS[selectedSector];
      a.stats(d.name, "Credits " + progress.credits, "Lifetime " + progress.lifetime);
      return;
    }
    const ship = state.ship;
    a.stats(state.def.name, "Cargo " + state.cargoCount + "/" + ship.cap + " · " + state.cargoValue + " cr",
      "Hull " + Math.max(0, Math.ceil(ship.hull)) + " · " + Math.max(0, Math.ceil(state.time)) + "s");
  }
  function message(text, time = 1.7) {
    if (!state) return;
    state.message = text; state.messageLeft = time;
    a.announce(text);
  }
  function menu() {
    state = null;
    layout();
    updateHud();
    const def = SECTORS[selectedSector];
    const best = progress.best[selectedSector] || 0;
    const info = help + " Banked here: " + best + " cr." + (progress.lifetime ? "" : " Start with the Debris Belt and bank your first haul.");
    a.show("Space Salvage", "Haul it home · Upgrade · Dive deeper", info, [
      ["Launch · " + def.name, () => start(selectedSector)],
      ["Upgrades", shop],
      ["Sectors", sectorMenu],
      ["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound(); menu(); }],
      ["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("musicOn", musicOn); if (a.sound) a.tone(480, .1, "sine", .07); menu(); }]
    ]);
    layout();
  }
  function sectorMenu() {
    state = null;
    layout();
    updateHud();
    const actions = SECTORS.map((sec, i) => {
      const unlocked = unlockedFor(i);
      const status = unlocked ? (i === selectedSector ? "Selected" : sec.tag) : "Locked at " + sec.unlock + " lifetime credits";
      return [sec.name + " · " + status, unlocked ? () => { selectedSector = i; a.save("sector", i); start(i); } : null];
    });
    actions.push(["Back", menu]);
    a.show("Sectors", "Lifetime credits " + progress.lifetime, "Rich salvage and harder hazards wait in each new sector. Unlock them by banking cargo, not by spending credits.", actions, "sectors");
    layout();
  }
  function shop() {
    state = null;
    layout();
    updateHud();
    const up = progress.upgrades;
    const actions = UPGRADES.map(u => {
      const lv = up[u.id], maxed = lv >= u.max, cost = creditsOf(u, lv);
      const can = !maxed && progress.credits >= cost;
      const label = u.name + " · " + u.desc + " · " + (maxed ? "Maxed" : "Lv " + lv + " → " + (lv + 1) + " · " + cost + " cr");
      return [label, can ? () => buyUpgrade(u.id) : null];
    });
    actions.push(["Back", menu]);
    a.show("Ship Upgrades", "Credits " + progress.credits + " · Lifetime " + progress.lifetime,
      "Upgrades are permanent. Each system has three levels and applies to every sector.", actions, "shop");
    layout();
  }
  function buyUpgrade(id) {
    const u = UPGRADES.find(item => item.id === id);
    if (!u) return;
    const lv = progress.upgrades[id];
    if (lv >= u.max) return;
    const cost = creditsOf(u, lv);
    if (progress.credits < cost) { a.tone(150, .12, "square", .06, 110); return; }
    progress.credits -= cost;
    progress.upgrades[id] = lv + 1;
    saveProgress();
    a.tone(520, .11, "triangle", .1, 780);
    a.tone(780, .16, "sine", .08, 1040, .08);
    shop();
  }
  function makeRun(index) {
    const def = SECTORS[index], st = shipStats();
    const cap = st.capacity(), maxHull = st.maxHull();
    return {
      phase: "playing", sector: index, def, time: def.time, maxTime: def.time,
      ship: { x: def.start.x, y: def.start.y, vx: 0, vy: 0, angle: -Math.PI / 2, hull: maxHull, maxHull,
        cap, reach: st.reach(), engine: progress.upgrades.engine, invuln: 0, thrusting: false },
      cargoCount: 0, cargoValue: 0, pickups: def.pickups.map(([x, y, type], i) => ({ x, y, type, value: Math.round(VALUE[type] * def.multiplier), r: 13, phase: i * 1.17, collected: false })),
      asteroids: def.asteroids.map(([x, y, r, vx, vy, spin], i) => ({ x, y, r, vx, vy, spin, rot: i * .8, seed: i * 13 + 3 })),
      mines: def.mines.map(([x, y], i) => ({ x, y, r: 14, armed: true, phase: i * 1.4 })),
      storms: def.storms.map(([x, y, r, kind], i) => ({ x, y, r, kind, phase: i * 1.1 })),
      particles: [], floaters: [], trail: [], pointer: null, clock: 0, shake: 0, brakeTime: 0,
      message: "", messageLeft: 0, warnClock: 0, stormClock: 0, trailClock: 0, banked: 0, towed: false
    };
  }
  function start(index = selectedSector) {
    let i = int(index, 0, SECTORS.length - 1, 0);
    if (!unlockedFor(i)) i = 0;
    selectedSector = i;
    a.save("sector", i);
    state = makeRun(i);
    layout();
    a.play();
    musicStep = 0; musicClock = 0;
    updateHud();
    a.announce("Launch from " + state.def.name + ". " + help);
    a.tone(196, .22, "sine", .09, 392);
    a.tone(392, .18, "triangle", .08, 588, .12);
  }
  function brakePulse() {
    if (!state || state.phase !== "playing") return;
    state.brakeTime = .5;
    a.tone(180, .09, "sine", .06, 90);
  }
  function burst(x, y, color, count, speed = 180) {
    if (!state || a.reduceMotion || a.particleRate <= 0) return;
    const n = Math.round(count * a.particleRate);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * tau, sp = speed * (.3 + Math.random() * .9);
      state.particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: .25 + Math.random() * .45, r: 1.5 + Math.random() * 3, color });
    }
    if (state.particles.length > 180) state.particles.splice(0, state.particles.length - 180);
  }
  function floater(x, y, text, color) {
    if (!state || a.reduceMotion) return;
    state.floaters.push({ x, y, text, color, life: 1.1 });
    if (state.floaters.length > 16) state.floaters.shift();
  }
  function damageShip(amount, source = "Hull") {
    if (!state || state.phase !== "playing") return;
    const ship = state.ship;
    ship.hull = Math.max(0, ship.hull - amount);
    floater(ship.x, ship.y - 24, "-" + Math.round(amount) + " " + source, "#ff947a");
    if (ship.hull <= 0) emergencyTow("Hull breached");
  }
  function collect(p) {
    const ship = state.ship;
    if (ship.hull <= 0 || state.phase !== "playing") return;
    if (state.cargoCount >= ship.cap) {
      if (state.warnClock <= 0) {
        message("Cargo bay full — fly back to the dock", 1.5);
        a.tone(220, .12, "square", .055, 160);
        state.warnClock = 1.4;
      }
      return;
    }
    p.collected = true;
    state.cargoCount++;
    state.cargoValue += p.value;
    burst(p.x, p.y, p.type === "crystal" ? "#8df4ff" : p.type === "alloy" ? "#ffd076" : "#b7c6db", 14);
    floater(p.x, p.y - 16, "+" + p.value + " cr", p.type === "crystal" ? "#95f5ff" : "#ffe08a");
    const tone = p.type === "crystal" ? 880 : p.type === "alloy" ? 660 : 520;
    a.tone(tone, .12, "triangle", .1, tone * 1.45);
    a.tone(tone * 1.5, .16, "sine", .055, tone * 1.9, .07);
    message(TYPE_NAME[p.type] + " loaded · " + state.cargoCount + "/" + ship.cap, 1.05);
    if (state.cargoCount >= ship.cap) {
      state.message = "Cargo full — return to the dock";
      state.messageLeft = 1.8;
    }
  }
  function resultScreen(title, kicker, info, actions) {
    state.phase = "result";
    a.show(title, kicker, info, actions, "result");
    layout();
  }
  function dockBank() {
    if (!state || state.phase !== "playing") return;
    const amount = state.cargoValue, count = state.cargoCount, def = state.def;
    if (amount <= 0) return;
    progress.credits += amount;
    progress.lifetime += amount;
    progress.runs++;
    const oldBest = progress.best[state.sector] || 0;
    progress.best[state.sector] = Math.max(oldBest, amount);
    saveProgress();
    state.banked = amount;
    a.postAchievement("space-salvage-bank");
    [392, 523, 659, 784].forEach((hz, i) => a.tone(hz, .25, "triangle", .11, hz, i * .085));
    const unlockedNow = SECTORS.filter(sec => sec.unlock > 0 && progress.lifetime >= sec.unlock && progress.lifetime - amount < sec.unlock);
    const unlockText = unlockedNow.length ? " New sector unlocked: " + unlockedNow.map(sec => sec.name).join(", ") + "." : "";
    const info = count + " pieces of salvage banked" + (amount > oldBest ? " · New sector record!" : "") +
      ". You now have " + progress.credits + " credits to spend on upgrades." + unlockText;
    resultScreen("Salvage banked!", def.name + " · +" + amount + " credits", info, [
      ["Launch again", () => start(state.sector)],
      ["Upgrades", shop],
      ["Menu", menu]
    ]);
  }
  function emergencyTow(reason) {
    if (!state || state.phase !== "playing") return;
    const amount = Math.floor(state.cargoValue * .5);
    progress.credits += amount;
    progress.lifetime += amount;
    progress.runs++;
    saveProgress();
    state.towed = true;
    state.banked = amount;
    state.phase = "result";
    a.tone(240, .35, "sawtooth", .08, 70);
    const info = (state.cargoCount ? "Emergency tow keeps half the cargo value (" + amount + " credits)." : "No salvage was lost, but the expedition is over.") +
      " Repairs are on the house. Spend credits on upgrades before the next launch.";
    resultScreen("Emergency tow", (reason || "Expedition ended") + " · +" + amount + " credits", info, [
      ["Launch again", () => start(state.sector)],
      ["Upgrades", shop],
      ["Menu", menu]
    ]);
  }
  function tick(h) {
    const ship = state.ship, def = state.def;
    if (state.phase !== "playing") return;
    state.clock += h;
    state.brakeTime = Math.max(0, state.brakeTime - h);
    ship.invuln = Math.max(0, ship.invuln - h);
    state.warnClock = Math.max(0, state.warnClock - h);
    state.stormClock = Math.max(0, state.stormClock - h);
    // Steering: keys, pointer target, or touch hold.
    let ax = 0, ay = 0;
    const braking = a.keys.has("Space") || state.brakeTime > 0;
    if (!braking) {
      if (a.keys.has("KeyA") || a.keys.has("ArrowLeft")) ax -= 1;
      if (a.keys.has("KeyD") || a.keys.has("ArrowRight")) ax += 1;
      if (a.keys.has("KeyW") || a.keys.has("ArrowUp")) ay -= 1;
      if (a.keys.has("KeyS") || a.keys.has("ArrowDown")) ay += 1;
      if (!ax && !ay && state.pointer) {
        const dx = state.pointer.x - ship.x, dy = state.pointer.y - ship.y, d = Math.hypot(dx, dy);
        if (d > 12) {
          const strength = clamp(d / 70, .35, 1);
          ax = dx / d * strength; ay = dy / d * strength;
        }
      }
    }
    const st = shipStats();
    ship.thrusting = !braking && (ax !== 0 || ay !== 0);
    if (ship.thrusting) {
      const len = Math.hypot(ax, ay) || 1;
      const accel = st.accel();
      ship.vx += ax / len * accel * h;
      ship.vy += ay / len * accel * h;
    } else if (braking) {
      const drag = Math.exp(-5.6 * h);
      ship.vx *= drag; ship.vy *= drag;
    }
    const drag = Math.exp(-(ship.thrusting ? 1.85 : 2.15) * h);
    ship.vx *= drag; ship.vy *= drag;
    const maxSpeed = st.maxSpeed();
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > maxSpeed) { ship.vx *= maxSpeed / speed; ship.vy *= maxSpeed / speed; }
    if (speed > 8) ship.angle = Math.atan2(ship.vy, ship.vx);
    ship.x += ship.vx * h;
    ship.y += ship.vy * h;
    const margin = 26 + SHIP_R;
    if (ship.x < margin) { ship.x = margin; ship.vx = Math.abs(ship.vx) * .35; }
    if (ship.x > W - margin) { ship.x = W - margin; ship.vx = -Math.abs(ship.vx) * .35; }
    if (ship.y < margin) { ship.y = margin; ship.vy = Math.abs(ship.vy) * .35; }
    if (ship.y > H - margin) { ship.y = H - margin; ship.vy = -Math.abs(ship.vy) * .35; }
    // Drifting asteroids bounce off the edge.
    for (const rock of state.asteroids) {
      rock.x += rock.vx * h; rock.y += rock.vy * h; rock.rot += rock.spin * h;
      if (rock.x < rock.r + 8) { rock.x = rock.r + 8; rock.vx = Math.abs(rock.vx); }
      if (rock.x > W - rock.r - 8) { rock.x = W - rock.r - 8; rock.vx = -Math.abs(rock.vx); }
      if (rock.y < rock.r + 8) { rock.y = rock.r + 8; rock.vy = Math.abs(rock.vy); }
      if (rock.y > H - rock.r - 8) { rock.y = H - rock.r - 8; rock.vy = -Math.abs(rock.vy); }
      const dx = ship.x - rock.x, dy = ship.y - rock.y, d = Math.hypot(dx, dy), minD = rock.r + SHIP_R;
      if (d < minD && ship.invuln <= 0) {
        const nx = d > .01 ? dx / d : 1, ny = d > .01 ? dy / d : 0;
        ship.x = rock.x + nx * (minD + 2); ship.y = rock.y + ny * (minD + 2);
        const impact = 150 + Math.max(0, -ship.vx * nx - ship.vy * ny) * .35;
        ship.vx = nx * impact; ship.vy = ny * impact;
        ship.invuln = .72; state.shake = 10;
        state.time = Math.max(0, state.time - 1.2);
        burst(ship.x - nx * 12, ship.y - ny * 12, "#ffb46e", 18, 240);
        a.tone(110, .16, "sawtooth", .1, 55);
        damageShip(Math.round(10 + rock.r * .16), "Asteroid");
      }
    }
    // Floating mines detonate on contact.
    for (const mine of state.mines) {
      if (!mine.armed) continue;
      const dx = ship.x - mine.x, dy = ship.y - mine.y, d = Math.hypot(dx, dy);
      if (d < mine.r + SHIP_R + 3) {
        mine.armed = false;
        const nx = d > .01 ? dx / d : 1, ny = d > .01 ? dy / d : 0;
        ship.vx += nx * 240; ship.vy += ny * 240;
        ship.invuln = .8; state.shake = 15;
        burst(mine.x, mine.y, "#ff7a59", 28, 300);
        burst(mine.x, mine.y, "#ffe17c", 14, 180);
        a.tone(90, .24, "sawtooth", .12, 38);
        damageShip(22, "Mine");
      }
    }
    // Storm clouds drain hull while the ship is inside them.
    let inStorm = false;
    for (const storm of state.storms) {
      const d = Math.hypot(ship.x - storm.x, ship.y - storm.y);
      if (d < storm.r) {
        inStorm = true;
        const rate = storm.kind === "rift" ? 16 : storm.kind === "ember" ? 14 : 11;
        ship.hull = Math.max(0, ship.hull - rate * h);
        if (state.stormClock <= 0) {
          state.stormClock = .55;
          floater(ship.x + 12, ship.y - 18, storm.kind.toUpperCase() + " STORM", "#ffbc75");
          a.tone(72, .18, "sawtooth", .045, 54);
        }
        if (state.warnClock <= 0) {
          state.message = "Storm hazard — hull draining";
          state.messageLeft = .9;
          state.warnClock = .85;
        }
        if (ship.hull <= 0) { emergencyTow("Lost in the " + storm.kind + " storm"); return; }
      }
    }
    state.inStorm = inStorm;
    // Tractor collection and automatic docking.
    for (const p of state.pickups) {
      if (p.collected) continue;
      if (Math.hypot(ship.x - p.x, ship.y - p.y) < ship.reach + p.r) {
        collect(p);
        if (state.phase !== "playing") return;
      }
    }
    const defStation = def.station;
    const dockDist = Math.hypot(ship.x - defStation.x, ship.y - defStation.y);
    state.nearDock = dockDist < DOCK_R + 34;
    if (dockDist < DOCK_R && state.cargoCount > 0) { dockBank(); return; }
    // Oxygen timer.
    state.time -= h;
    if (state.time <= 0) { state.time = 0; emergencyTow("Out of oxygen"); return; }
    if (state.cargoCount === 0 && dockDist < DOCK_R + 16 && state.warnClock <= 0) {
      state.warnClock = 2;
      message("Dock here to bank salvage. Head out and collect first.", 1.2);
    }
  }
  function tickMusic(dt) {
    if (!musicOn || !a.sound) return;
    musicClock -= dt;
    if (musicClock > 0) return;
    const stepDur = 60 / 90 / 2;
    musicClock = Math.max(0, musicClock) + stepDur;
    const note = melody[musicStep % melody.length];
    if (note) a.tone(midi(note), .32, "sine", .03, midi(note) * 1.006);
    if (note && musicStep % 4 === 0) a.tone(midi(note + 12), .18, "triangle", .012, midi(note + 12));
    if (musicStep % 8 === 0) {
      const b = bass[Math.floor(musicStep / 8) % bass.length];
      a.tone(midi(b), .5, "triangle", .03, midi(b));
    }
    if (musicStep % 16 === 12) a.tone(1318, .6, "sine", .012, 1174);
    musicStep++;
  }
  function update(dt) {
    if (!state || state.phase !== "playing") return;
    const elapsed = clamp(Number(dt) || 0, 0, .05);
    if (elapsed <= 0) return;
    tickMusic(elapsed);
    state.messageLeft = Math.max(0, state.messageLeft - elapsed);
    state.shake = Math.max(0, state.shake - elapsed * 36);
    state.trailClock -= elapsed;
    if (state.trailClock <= 0 && state.ship.thrusting) {
      state.trailClock = .045;
      state.particles.push({ x: state.ship.x - Math.cos(state.ship.angle) * 18, y: state.ship.y - Math.sin(state.ship.angle) * 18,
        vx: -Math.cos(state.ship.angle) * 48 + (Math.random() - .5) * 30, vy: -Math.sin(state.ship.angle) * 48 + (Math.random() - .5) * 30,
        life: .38, r: 2.4, color: state.def.accent });
    }
    const steps = Math.max(1, Math.ceil(elapsed / (1 / 120)));
    const h = elapsed / steps;
    for (let i = 0; i < steps && state.phase === "playing"; i++) tick(h);
    if (!state) return;
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= elapsed;
      if (p.life <= 0) state.particles.splice(i, 1);
      else { p.x += p.vx * elapsed; p.y += p.vy * elapsed; p.vx *= .96; p.vy *= .96; }
    }
    for (let i = state.floaters.length - 1; i >= 0; i--) {
      const f = state.floaters[i];
      f.life -= elapsed; f.y -= 24 * elapsed;
      if (f.life <= 0) state.floaters.splice(i, 1);
    }
    if (state.phase === "playing") updateHud();
  }
  function down(p) {
    if (!state || state.phase !== "playing") return;
    const w = toWorld(p);
    state.pointer = { id: p.id, x: w.x, y: w.y };
  }
  function move(p) {
    if (!state || !state.pointer || state.pointer.id !== p.id) return;
    const w = toWorld(p);
    state.pointer.x = w.x; state.pointer.y = w.y;
  }
  function up(p) {
    if (state && state.pointer && state.pointer.id === p.id) state.pointer = null;
  }
  function clear() {
    if (state) { state.pointer = null; state.brakeTime = 0; }
  }
  function key(code) {
    if (code === "KeyB" && state && state.phase === "playing") brakePulse();
  }

  function circle(g, x, y, r, fill, stroke, lw = 2) {
    g.beginPath(); g.arc(x, y, r, 0, tau);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r);
    else g.rect(x, y, w, h);
  }
  const stars = (() => {
    let seed = 42871;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const out = [];
    for (let i = 0; i < 190; i++) out.push({ x: rand() * W, y: rand() * H, r: .6 + rand() * 2.1, a: .25 + rand() * .65, p: rand() * tau, s: .6 + rand() * 1.7 });
    return out;
  })();
  function asteroidPoints(seed) {
    const pts = [], n = 9;
    let v = seed;
    for (let i = 0; i < n; i++) {
      v = (Math.imul(v, 1103515245) + 12345) >>> 0;
      const rad = .74 + (v / 4294967296) * .33;
      pts.push([Math.cos(i / n * tau) * rad, Math.sin(i / n * tau) * rad]);
    }
    return pts;
  }
  function drawStation(def, clock) {
    const s = def.station;
    const pulse = .5 + .5 * Math.sin(clock * 2.6);
    c.save();
    c.translate(s.x, s.y);
    // Docking halo.
    const halo = c.createRadialGradient(0, 0, DOCK_R * .32, 0, 0, DOCK_R + 30);
    halo.addColorStop(0, def.accent + "30"); halo.addColorStop(.72, def.accent + "16"); halo.addColorStop(1, def.accent + "00");
    c.fillStyle = halo; c.beginPath(); c.arc(0, 0, DOCK_R + 30, 0, tau); c.fill();
    c.save(); c.rotate(clock * .25);
    c.strokeStyle = def.accent; c.globalAlpha = .48 + pulse * .25; c.lineWidth = 3; c.setLineDash([12, 9]);
    c.beginPath(); c.arc(0, 0, DOCK_R, 0, tau); c.stroke(); c.setLineDash([]);
    for (let i = 0; i < 8; i++) { c.rotate(tau / 8); circle(c, DOCK_R, 0, 3.4, def.accent2); }
    c.restore();
    // Mothership hull.
    rr(c, -74, -36, 148, 72, 24); c.fillStyle = "#0d1b34"; c.fill();
    c.strokeStyle = "rgba(190,230,255,.55)"; c.lineWidth = 2.5; c.stroke();
    rr(c, -62, -25, 124, 22, 11); c.fillStyle = "#d6edf7"; c.fill();
    rr(c, -54, -20, 108, 12, 6); c.fillStyle = "#203d5d"; c.fill();
    rr(c, -62, 6, 54, 20, 9); c.fillStyle = def.accent; c.fill();
    rr(c, 8, 6, 54, 20, 9); c.fillStyle = "#314f70"; c.fill();
    c.fillStyle = "#0d1b34"; c.font = "900 12px system-ui,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("SALVAGE DOCK", 0, -8);
    for (const x of [-46, -23, 0, 23, 46]) { circle(c, x, 16, 3.4, x === 0 ? def.accent2 : "#c9f4ff"); }
    // Dock beacon arrow.
    c.globalAlpha = .65 + pulse * .35;
    c.fillStyle = def.accent2;
    c.beginPath(); c.moveTo(0, -48 - pulse * 4); c.lineTo(-9, -62 - pulse * 4); c.lineTo(9, -62 - pulse * 4); c.closePath(); c.fill();
    c.restore();
  }
  function drawPickup(p, clock) {
    if (p.collected) return;
    const bob = Math.sin(clock * 2.4 + p.phase) * 4;
    c.save();
    c.translate(p.x, p.y + bob);
    const color = p.type === "crystal" ? "#8ef4ff" : p.type === "alloy" ? "#ffd37a" : "#c0d0e2";
    const glow = c.createRadialGradient(0, 0, 1, 0, 0, 34);
    glow.addColorStop(0, color + "55"); glow.addColorStop(1, color + "00");
    c.fillStyle = glow; c.beginPath(); c.arc(0, 0, 34, 0, tau); c.fill();
    c.rotate(Math.sin(clock + p.phase) * .14);
    if (p.type === "crystal") {
      c.beginPath(); c.moveTo(0, -19); c.lineTo(13, -5); c.lineTo(7, 18); c.lineTo(-9, 18); c.lineTo(-14, -4); c.closePath();
      const g = c.createLinearGradient(-14, -18, 12, 18);
      g.addColorStop(0, "#f2ffff"); g.addColorStop(.4, "#7eecff"); g.addColorStop(1, "#3c7fe0");
      c.fillStyle = g; c.fill(); c.strokeStyle = "#ecffff"; c.lineWidth = 2; c.stroke();
      c.strokeStyle = "rgba(255,255,255,.65)"; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(0, -19); c.lineTo(-1, 18); c.moveTo(-14, -4); c.lineTo(0, 0); c.lineTo(13, -5); c.stroke();
    } else if (p.type === "alloy") {
      c.beginPath();
      for (let i = 0; i < 6; i++) { const ang = i / 6 * tau - Math.PI / 2; const x = Math.cos(ang) * 16, y = Math.sin(ang) * 16; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
      c.closePath(); const g = c.createLinearGradient(0, -16, 0, 16); g.addColorStop(0, "#fff2c2"); g.addColorStop(.45, "#ffc85c"); g.addColorStop(1, "#a46724");
      c.fillStyle = g; c.fill(); c.strokeStyle = "#fff6d6"; c.lineWidth = 2; c.stroke();
      rr(c, -8, -4, 16, 8, 3); c.fillStyle = "rgba(92,50,10,.55)"; c.fill();
    } else {
      c.rotate(.3);
      rr(c, -14, -14, 28, 28, 6); const g = c.createLinearGradient(-14, -14, 14, 14); g.addColorStop(0, "#eef7ff"); g.addColorStop(1, "#7894b2");
      c.fillStyle = g; c.fill(); c.strokeStyle = "#e6f4ff"; c.lineWidth = 2; c.stroke();
      c.rotate(-.3); circle(c, 0, 0, 6, "#16314e", "#bfe2ff", 1.7);
      c.fillStyle = "#7999b8"; c.fillRect(-18, -3, 6, 6); c.fillRect(12, -3, 6, 6);
    }
    c.restore();
  }
  function drawStorm(storm, clock) {
    const colors = storm.kind === "ember" ? ["#ff7a4d", "#ffd28a"] : storm.kind === "rift" ? ["#bd8cff", "#6ef2d2"] : ["#5fe4ff", "#b0b8ff"];
    c.save(); c.translate(storm.x, storm.y);
    const g = c.createRadialGradient(0, 0, storm.r * .15, 0, 0, storm.r);
    g.addColorStop(0, colors[0] + "30"); g.addColorStop(.68, colors[0] + "1c"); g.addColorStop(.92, colors[1] + "22"); g.addColorStop(1, colors[0] + "00");
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, storm.r, 0, tau); c.fill();
    c.rotate(clock * (storm.kind === "rift" ? .35 : -.25));
    c.strokeStyle = colors[0]; c.globalAlpha = .5; c.lineWidth = 2.5; c.setLineDash([9, 12]);
    c.beginPath(); c.arc(0, 0, storm.r * .88, 0, tau); c.stroke(); c.setLineDash([]);
    c.globalAlpha = .36; c.strokeStyle = colors[1]; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, storm.r * .55, 0, Math.PI * 1.2); c.stroke();
    for (let i = 0; i < 5; i++) {
      const ang = i * 1.31 + storm.phase, rad = storm.r * (.2 + (i % 3) * .23);
      circle(c, Math.cos(ang) * rad, Math.sin(ang) * rad, 2.2 + (i % 2), colors[1]);
    }
    c.restore();
  }
  function drawAsteroid(rock) {
    c.save(); c.translate(rock.x, rock.y); c.rotate(rock.rot);
    const pts = asteroidPoints(rock.seed);
    c.beginPath();
    pts.forEach(([x, y], i) => i ? c.lineTo(x * rock.r, y * rock.r) : c.moveTo(x * rock.r, y * rock.r));
    c.closePath();
    const g = c.createLinearGradient(-rock.r, -rock.r, rock.r, rock.r);
    g.addColorStop(0, "#8c94a8"); g.addColorStop(.45, "#545d73"); g.addColorStop(1, "#22283c");
    c.fillStyle = g; c.fill(); c.strokeStyle = "rgba(220,232,255,.35)"; c.lineWidth = 2; c.stroke();
    c.fillStyle = "rgba(18,24,42,.5)";
    c.beginPath(); c.arc(-rock.r * .25, -rock.r * .15, rock.r * .22, 0, tau); c.fill();
    c.beginPath(); c.arc(rock.r * .32, rock.r * .22, rock.r * .15, 0, tau); c.fill();
    c.fillStyle = "rgba(255,255,255,.14)";
    c.beginPath(); c.arc(-rock.r * .28, -rock.r * .42, rock.r * .16, 0, tau); c.fill();
    c.restore();
  }
  function drawMine(mine, clock) {
    c.save(); c.translate(mine.x, mine.y);
    if (!mine.armed) {
      c.globalAlpha = .35; c.fillStyle = "#70829a";
      for (let i = 0; i < 4; i++) { c.rotate(tau / 4); rr(c, -2, -14, 4, 28, 2); c.fill(); }
      c.restore(); return;
    }
    const blink = .5 + .5 * Math.sin(clock * 5 + mine.phase);
    const glow = c.createRadialGradient(0, 0, 2, 0, 0, 30);
    glow.addColorStop(0, "rgba(255,96,72,.35)"); glow.addColorStop(1, "rgba(255,96,72,0)");
    c.fillStyle = glow; c.beginPath(); c.arc(0, 0, 30, 0, tau); c.fill();
    c.rotate(clock * .4 + mine.phase);
    c.fillStyle = "#aeb9cc";
    for (let i = 0; i < 8; i++) { c.rotate(tau / 8); c.beginPath(); c.moveTo(-3, -9); c.lineTo(0, -24); c.lineTo(3, -9); c.closePath(); c.fill(); }
    circle(c, 0, 0, 15, "#26334c", "#d9e6f5", 2.5);
    circle(c, 0, 0, 7.5 + blink * 1.5, "#ff5b4a", "#ffd7b5", 2);
    circle(c, -2, -2, 2.2, "rgba(255,255,255,.75)");
    c.restore();
  }
  function drawShip(ship, def, clock) {
    c.save(); c.translate(ship.x, ship.y);
    // Tractor pulse ring.
    c.globalAlpha = .16 + .05 * Math.sin(clock * 3.2);
    c.strokeStyle = def.accent2; c.lineWidth = 2; c.setLineDash([6, 10]);
    c.beginPath(); c.arc(0, 0, ship.reach, 0, tau); c.stroke(); c.setLineDash([]);
    c.globalAlpha = 1;
    c.rotate(ship.angle);
    if (ship.thrusting) {
      const flick = 13 + Math.random() * 10;
      const flame = c.createLinearGradient(-16, 0, -16 - flick, 0);
      flame.addColorStop(0, "#fff8cf"); flame.addColorStop(.35, def.accent); flame.addColorStop(1, "rgba(80,180,255,0)");
      c.fillStyle = flame;
      c.beginPath(); c.moveTo(-15, -7); c.lineTo(-16 - flick, 0); c.lineTo(-15, 7); c.closePath(); c.fill();
    }
    // Wings and cargo pods.
    c.fillStyle = "#2a5f82";
    c.beginPath(); c.moveTo(-10, -9); c.lineTo(-20, -24); c.lineTo(-4, -15); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-10, 9); c.lineTo(-20, 24); c.lineTo(-4, 15); c.closePath(); c.fill();
    c.fillStyle = def.accent; c.fillRect(-15, -23, 8, 7); c.fillRect(-15, 16, 8, 7);
    rr(c, -17, -12, 34, 24, 9);
    const hull = c.createLinearGradient(-18, -12, 16, 12);
    hull.addColorStop(0, "#f0f8ff"); hull.addColorStop(.42, "#b6d5e8"); hull.addColorStop(1, "#547d9e");
    c.fillStyle = hull; c.fill(); c.strokeStyle = "#e9fbff"; c.lineWidth = 2; c.stroke();
    rr(c, 2, -8, 12, 16, 6); c.fillStyle = "#103453"; c.fill();
    c.fillStyle = "#78ecff"; c.beginPath(); c.moveTo(8, -6); c.lineTo(16, -3); c.lineTo(16, 3); c.lineTo(8, 6); c.closePath(); c.fill();
    c.fillStyle = def.accent; c.fillRect(-12, -3.5, 10, 7);
    c.fillStyle = "#0a1c36"; c.fillRect(-4, -2, 6, 4);
    c.restore();
    if (ship.invuln > 0) {
      c.save(); c.globalAlpha = .35 + .35 * Math.sin(clock * 30);
      circle(c, ship.x, ship.y, SHIP_R + 11, null, "#ffcf7a", 3); c.restore();
    }
  }
  function draw() {
    layout();
    const def = defNow();
    const clock = state ? state.clock : 0;
    c.fillStyle = def.bg[2];
    c.fillRect(0, 0, a.w, a.h);
    c.save();
    const sh = state && state.shake > 0 ? state.shake : 0;
    c.translate(view.cx + Math.sin(clock * 77) * sh * view.scale, view.cy + Math.cos(clock * 61) * sh * view.scale);
    if (view.vertical) c.rotate(-Math.PI / 2);
    c.scale(view.scale, view.scale);
    c.translate(-W / 2, -H / 2);
    const bg = c.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, def.bg[1]); bg.addColorStop(.45, def.bg[0]); bg.addColorStop(1, def.bg[2]);
    c.fillStyle = bg; c.fillRect(-700, -500, W + 1400, H + 1000);
    // Nebula clouds and distant planet.
    const neb1 = c.createRadialGradient(W * .28, H * .32, 10, W * .28, H * .32, 430);
    neb1.addColorStop(0, def.accent + "24"); neb1.addColorStop(.55, def.accent + "0c"); neb1.addColorStop(1, def.accent + "00");
    c.fillStyle = neb1; c.beginPath(); c.arc(W * .28, H * .32, 430, 0, tau); c.fill();
    const neb2 = c.createRadialGradient(W * .76, H * .66, 10, W * .76, H * .66, 390);
    neb2.addColorStop(0, def.accent2 + "18"); neb2.addColorStop(1, def.accent2 + "00");
    c.fillStyle = neb2; c.beginPath(); c.arc(W * .76, H * .66, 390, 0, tau); c.fill();
    const planetX = state && state.sector === 1 ? 960 : state && state.sector === 2 ? 170 : 1040;
    const planetY = state && state.sector === 2 ? 650 : 130;
    const pr = state && state.sector === 2 ? 90 : 72;
    const pg = c.createRadialGradient(planetX - pr * .35, planetY - pr * .35, pr * .1, planetX, planetY, pr);
    pg.addColorStop(0, def.accent + "cc"); pg.addColorStop(.55, def.planet); pg.addColorStop(1, "#060b19");
    c.fillStyle = pg; c.beginPath(); c.arc(planetX, planetY, pr, 0, tau); c.fill();
    c.strokeStyle = def.accent + "44"; c.lineWidth = 2.5;
    c.beginPath(); c.ellipse(planetX, planetY, pr * 1.55, pr * .32, -.35, 0, tau); c.stroke();
    // Starfield twinkles.
    for (const s of stars) {
      c.globalAlpha = s.a * (.65 + .35 * Math.sin(clock * s.s + s.p));
      circle(c, s.x, s.y, s.r, "#eef8ff");
    }
    c.globalAlpha = 1;
    // Faint sector grid and border.
    c.strokeStyle = def.accent + "12"; c.lineWidth = 1.5;
    for (let x = 100; x < W; x += 100) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 100; y < H; y += 100) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    c.strokeStyle = "rgba(170,225,255,.18)"; c.lineWidth = 4; rr(c, 8, 8, W - 16, H - 16, 26); c.stroke();
    // Sector landmarks: distant wreck or ring, drawn behind active objects.
    if (!state || state.sector === 0) {
      c.save(); c.translate(160, 710); c.rotate(-.25); c.globalAlpha = .5;
      rr(c, -70, -20, 140, 40, 14); c.fillStyle = "#2a405c"; c.fill();
      rr(c, -44, -34, 30, 24, 6); c.fillStyle = "#3e5975"; c.fill();
      circle(c, 26, 0, 12, "#0d182c", "#6585a4", 2);
      c.restore(); c.globalAlpha = 1;
    }
    const d = def;
    for (const storm of state ? state.storms : d.storms.map(([x, y, r, kind], i) => ({ x, y, r, kind, phase: i * 1.1 }))) drawStorm(storm, clock);
    drawStation(d, clock);
    if (state) {
      for (const p of state.pickups) drawPickup(p, clock);
      for (const mine of state.mines) drawMine(mine, clock);
      for (const rock of state.asteroids) drawAsteroid(rock);
      // Particles and collection trail.
      for (const p of state.particles) {
        c.globalAlpha = clamp(p.life * 2.4, 0, 1);
        circle(c, p.x, p.y, p.r, p.color);
      }
      c.globalAlpha = 1;
      drawShip(state.ship, d, clock);
      // Drag target marker.
      if (state.pointer) {
        c.globalAlpha = .55; c.strokeStyle = d.accent2; c.lineWidth = 2.5;
        circle(c, state.pointer.x, state.pointer.y, 17, null, d.accent2, 2.5);
        c.beginPath(); c.moveTo(state.pointer.x - 25, state.pointer.y); c.lineTo(state.pointer.x - 8, state.pointer.y);
        c.moveTo(state.pointer.x + 8, state.pointer.y); c.lineTo(state.pointer.x + 25, state.pointer.y);
        c.moveTo(state.pointer.x, state.pointer.y - 25); c.lineTo(state.pointer.x, state.pointer.y - 8);
        c.moveTo(state.pointer.x, state.pointer.y + 8); c.lineTo(state.pointer.x, state.pointer.y + 25); c.stroke();
        c.globalAlpha = 1;
      }
      for (const f of state.floaters) {
        c.globalAlpha = clamp(f.life * 1.6, 0, 1);
        c.font = "800 16px system-ui,sans-serif"; c.textAlign = "center"; c.fillStyle = f.color;
        c.fillText(f.text, f.x, f.y);
      }
      c.globalAlpha = 1;
    }
    c.restore();
    // Damage vignette, drawn in screen space.
    if (state && state.phase === "playing") {
      const hurt = 1 - clamp(state.ship.hull / state.ship.maxHull, 0, 1);
      const lowTime = state.time < 12 ? (1 - state.time / 12) * .16 : 0;
      if (hurt > .6 || lowTime > 0 || state.inStorm) {
        const v = c.createRadialGradient(a.w / 2, view.playH / 2, Math.min(a.w, view.playH) * .26, a.w / 2, view.playH / 2, Math.max(a.w, view.playH) * .72);
        const alpha = clamp((hurt > .6 ? (hurt - .6) * .75 : 0) + lowTime + (state.inStorm ? .12 : 0), 0, .42);
        v.addColorStop(0, "rgba(255,60,40,0)"); v.addColorStop(1, "rgba(255,70,40," + alpha.toFixed(3) + ")");
        c.fillStyle = v; c.fillRect(0, 0, a.w, view.playH);
      }
    }
    // Upright caption pill.
    if (state && state.phase === "playing" && state.messageLeft > 0 && state.message) {
      c.font = "800 14px system-ui,sans-serif";
      const tw = Math.min(a.w - 24, c.measureText(state.message).width + 34);
      rr(c, a.w / 2 - tw / 2, 10, tw, 30, 15); c.fillStyle = "rgba(4,10,24,.88)"; c.fill();
      c.strokeStyle = def.accent + "88"; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = "#effaff"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(state.message, a.w / 2, 26, tw - 14);
    }
  }
  function snapshot() {
    if (!state) return {
      phase: "menu", sector: selectedSector, station: { ...SECTORS[selectedSector].station },
      progress: JSON.parse(JSON.stringify(progress)), credits: progress.credits, lifetime: progress.lifetime,
      unlocked: SECTORS.map((sec, i) => unlockedFor(i)), musicOn, view: { ...view }, ship: null
    };
    const ship = state.ship;
    return {
      phase: state.phase, sector: state.sector, sectorName: state.def.name, time: state.time, maxTime: state.maxTime,
      ship: { x: ship.x, y: ship.y, vx: ship.vx, vy: ship.vy, angle: ship.angle, hull: ship.hull, maxHull: ship.maxHull,
        cap: ship.cap, reach: ship.reach, invuln: ship.invuln, thrusting: ship.thrusting },
      cargoCount: state.cargoCount, cargoValue: state.cargoValue, cargoCap: ship.cap,
      station: { ...state.def.station }, pickups: state.pickups.map(p => ({ x: p.x, y: p.y, type: p.type, value: p.value, collected: p.collected })),
      asteroids: state.asteroids.map(r => ({ x: r.x, y: r.y, r: r.r })), mines: state.mines.map(m => ({ x: m.x, y: m.y, armed: m.armed })),
      storms: state.storms.map(s => ({ x: s.x, y: s.y, r: s.r, kind: s.kind })),
      pointer: state.pointer ? { x: state.pointer.x, y: state.pointer.y } : null, brakeTime: state.brakeTime,
      banked: state.banked, towed: state.towed, progress: JSON.parse(JSON.stringify(progress)),
      credits: progress.credits, lifetime: progress.lifetime, unlocked: SECTORS.map((sec, i) => unlockedFor(i)),
      musicOn, view: { ...view }
    };
  }
  a.run({ help, menu, start, update, draw, resize: layout, resume: layout, down, move, up, clear, key, snapshot });
})();
