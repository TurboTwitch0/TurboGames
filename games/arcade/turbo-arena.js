// Turbo Arena. A local party arena with four original fighters, power-ups,
// three modes and a CPU rival. Everything is drawn and synthesised in code.
(() => {
  "use strict";
  const a = createArcade("turbo-arena", "Turbo Arena");
  const c = a.ctx;
  const W = 960, H = 540, TAU = Math.PI * 2;
  const ARENA = { x: 72, y: 64, w: 816, h: 412 };
  const CX = ARENA.x + ARENA.w / 2, CY = ARENA.y + ARENA.h / 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const fmtTime = t => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");

  const CHARS = {
    nova: { id: "nova", name: "Nova", role: "Star guard", color: "#ffd166", dark: "#b45d2a", glow: "#ff9b54", speed: 232, cd: .42, power: 380, range: 150, r: 19, mass: 1, blurb: "Balanced pulse and steady feet." },
    rook: { id: "rook", name: "Rook", role: "Anvil bruiser", color: "#ff8d6b", dark: "#6b2c3c", glow: "#ffb48d", speed: 186, cd: .64, power: 640, range: 158, r: 23, mass: 1.45, blurb: "Slow, heavy blasts that send rivals flying." },
    zipp: { id: "zipp", name: "Zipp", role: "Volt sprinter", color: "#b9ff62", dark: "#25605c", glow: "#e9ff9f", speed: 292, cd: .27, power: 250, range: 118, r: 16, mass: .78, blurb: "Fastest fighter with rapid short pulses." },
    lumen: { id: "lumen", name: "Lumen", role: "Prism seeker", color: "#c3a6ff", dark: "#4b3a91", glow: "#ecdfff", speed: 214, cd: .5, power: 335, range: 218, r: 18, mass: 1, blurb: "Longest reach pulse for careful shots." }
  };
  const CHAR_IDS = Object.keys(CHARS);
  const MODES = {
    star: { id: "star", name: "Star Rush", target: 5, rule: "First to 5 stars", hint: "Grab falling stars. A blast makes your rival drop one." },
    ring: { id: "ring", name: "Ring Out", target: 3, rule: "First to 3 ring-outs", hint: "Blast your rival off the floating platform. Stay on the stone." },
    ball: { id: "ball", name: "Ball Blitz", target: 3, rule: "First to 3 goals", hint: "Pulse the energy ball into the rival goal. P1 shoots right, P2 shoots left." }
  };
  const MODE_IDS = Object.keys(MODES);
  const POWERUPS = {
    shield: { name: "Shield", color: "#7ff4ff", dur: 6.5 },
    rapid: { name: "Rapid", color: "#ffd166", dur: 6.5 },
    speed: { name: "Speed", color: "#b9ff62", dur: 6.5 }
  };
  const POWER_IDS = Object.keys(POWERUPS);
  const KEY_MAP = {
    p1: { up: ["KeyW"], down: ["KeyS"], left: ["KeyA"], right: ["KeyD"] },
    p2: { up: ["ArrowUp"], down: ["ArrowDown"], left: ["ArrowLeft"], right: ["ArrowRight"] }
  };

  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  let sentAchievement = false;
  function post(id) {
    if (sentAchievement) return;
    sentAchievement = true;
    a.postAchievement(id);
  }

  function defaultSettings() {
    return { p1: "nova", p2: "rook", opponent: "cpu", lastMode: "star", matches: 0,
      records: { star: [0, 0], ring: [0, 0], ball: [0, 0] } };
  }
  function loadSettings() {
    const s = defaultSettings();
    const raw = a.read("settings", null);
    if (!raw || typeof raw !== "object") return s;
    if (CHARS[raw.p1]) s.p1 = raw.p1;
    if (CHARS[raw.p2]) s.p2 = raw.p2;
    if (raw.opponent === "2p" || raw.opponent === "cpu") s.opponent = raw.opponent;
    if (MODES[raw.lastMode]) s.lastMode = raw.lastMode;
    s.matches = clamp(Math.floor(Number(raw.matches) || 0), 0, 1e7);
    for (const id of MODE_IDS) {
      for (let i = 0; i < 2; i++) s.records[id][i] = clamp(Math.floor(Number(raw.records?.[id]?.[i]) || 0), 0, 1e7);
    }
    return s;
  }
  let settings = loadSettings();
  const saveSettings = () => a.save("settings", settings);
  let musicOn = a.read("musicOn", true) !== false;
  let musicClock = 0, musicStep = 0;
  const MELODY = [329.63, 392, 440, 493.88, 523.25, 493.88, 440, 392, 329.63, 293.66, 329.63, 392, 440, 392, 329.63, 293.66,
    349.23, 440, 523.25, 587.33, 659.25, 587.33, 523.25, 440, 392, 329.63, 392, 440, 493.88, 440, 392, 329.63];
  const BASS = [82.41, 82.41, 110, 98, 87.31, 87.31, 110, 123.47];
  const MELODY2 = [523.25, 659.25, 587.33, 783.99, 659.25, 587.33, 523.25, 493.88, 440, 493.88, 523.25, 587.33, 659.25, 587.33, 523.25, 440];

  let phase = "menu";
  let match = null;
  let modeCounter = 0;
  let ambient = 0;
  let view = { scale: 1, ox: 0, oy: 0 };
  const joysticks = new Map();
  const [p1Button, p2Button] = a.controls([
    ["P1 Blast", () => blast(0)],
    ["P2 Blast", () => blast(1)]
  ]);

  function resize(w, h) {
    a.w = w; a.h = h;
    const reserve = 60;
    const scale = Math.max(.25, Math.min((w - 14) / W, (h - reserve - 8) / H));
    view = { scale, ox: (w - W * scale) / 2, oy: Math.max(3, (h - reserve - H * scale) / 2) };
  }
  function toWorld(p) {
    return { x: (p.x - view.ox) / view.scale, y: (p.y - view.oy) / view.scale };
  }
  function setControlsForMode() {
    if (!p1Button || !p2Button) return;
    p1Button.hidden = false;
    p2Button.hidden = settings.opponent === "cpu";
  }
  function updateHud() {
    if (match && (phase === "playing" || phase === "paused" || phase === "result")) {
      const m = MODES[match.mode];
      const p2Name = settings.opponent === "cpu" ? "CPU" : "P2";
      a.stats(m.name, "P1 " + match.scores[0] + " – " + match.scores[1] + " " + p2Name, m.rule + " · " + fmtTime(match.time));
    } else {
      const total = MODE_IDS.reduce((n, id) => n + settings.records[id][0] + settings.records[id][1], 0);
      a.stats("Turbo Arena", settings.opponent === "cpu" ? "Solo vs CPU" : "2 players local", "Wins " + settings.records.star[0] + " / " + settings.records.ring[0] + " / " + settings.records.ball[0] + " · " + total + " matches");
    }
  }

  function menu() {
    phase = "menu"; match = null;
    updateHud();
    const p2 = settings.opponent === "cpu" ? "CPU" : "Player 2";
    const info = "A fast local arena with four original fighters and three modes. Pick a mode to start.\nP1: WASD + Space/F. P2: arrows + Enter. Touch: drag to move and use P1 Blast / P2 Blast. Power-ups: Shield, Rapid and Speed.\nFighters: " + CHARS[settings.p1].name + " (P1) vs " + (settings.opponent === "cpu" ? CHARS[settings.p2].name + " CPU" : CHARS[settings.p2].name + " (P2)") + ".";
    const choices = MODE_IDS.map(id => {
      const m = MODES[id];
      return [m.name + " · " + settings.records[id][0] + "-" + settings.records[id][1], () => beginMatch(id), "mode-choice"];
    });
    choices.push(["Characters", showCharacters]);
    choices.push(["Opponent: " + (settings.opponent === "cpu" ? "vs CPU" : "2 Players"), () => { settings.opponent = settings.opponent === "cpu" ? "2p" : "cpu"; saveSettings(); menu(); }]);
    choices.push(["How to play", showHelp]);
    choices.push(["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound(); menu(); }]);
    choices.push(["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("musicOn", musicOn); musicClock = 0; menu(); }]);
    a.show("Turbo Arena", "Pick a mode · " + p2 + " ready", info, choices, "menu");
  }
  function showHelp() {
    phase = "help";
    a.show("How to play", "Arena handbook",
      "STAR RUSH\nCollect five stars. Each blast knocks a rival back and makes them drop a star if they have one.\n\nRING OUT\nThe arena floats in the sky. Blast your rival past the edge. First to three ring-outs wins. Stay on the stone!\n\nBALL BLITZ\nPulse the energy ball. Player 1 scores in the right goal and Player 2 scores in the left goal. First to three goals wins.\n\nPOWER-UPS\nShield blocks blasts for a short time. Rapid halves your blast cooldown. Speed boosts movement. Walk over a power-up to collect it.\n\nCONTROLS\nP1: WASD move, Space or F blast. P2: arrow keys move, Enter blast. On touch, drag to move and tap Blast. Two players drag on opposite halves of the arena.",
      [["Back", menu]], "help");
  }
  function showCharacters() {
    phase = "characters";
    const choices = [];
    for (const id of CHAR_IDS) choices.push(["P1 " + CHARS[id].name, () => selectChar("p1", id), "level-choice" + (settings.p1 === id ? " selected" : "")]);
    for (const id of CHAR_IDS) choices.push(["P2 " + CHARS[id].name, () => selectChar("p2", id), "level-choice" + (settings.p2 === id ? " selected" : "")]);
    choices.push(["Back", menu, "wide"]);
    const info = CHAR_IDS.map(id => CHARS[id].name + " (" + CHARS[id].role + "): " + CHARS[id].blurb + " Speed " + CHARS[id].speed + ", cooldown " + CHARS[id].cd + "s, reach " + CHARS[id].range + ".").join("\n");
    a.show("Characters", "P1 " + CHARS[settings.p1].name + " · P2 " + CHARS[settings.p2].name, info, choices, "characters");
  }
  function selectChar(slot, id) {
    if (!CHARS[id]) return;
    settings[slot] = id; saveSettings();
    a.tone(480, .1, "triangle", .05, 660);
    showCharacters();
  }

  function makePlayer(index) {
    const char = CHARS[index === 0 ? settings.p1 : settings.p2];
    return {
      index, char, x: index === 0 ? ARENA.x + 132 : ARENA.x + ARENA.w - 132, y: CY,
      vx: 0, vy: 0, dirx: index === 0 ? 1 : -1, diry: 0, cooldown: 0, stun: 0, invuln: 1.1,
      blastT: 0, hurtT: 0, respawn: 0, buffs: { shield: 0, rapid: 0, speed: 0 }, out: false
    };
  }
  function resetPositions() {
    const p0 = match.players[0], p1 = match.players[1];
    p0.x = ARENA.x + 132; p0.y = CY; p0.vx = p0.vy = 0; p0.dirx = 1; p0.diry = 0; p0.invuln = 1.1; p0.stun = 0;
    p1.x = ARENA.x + ARENA.w - 132; p1.y = CY; p1.vx = p1.vy = 0; p1.dirx = -1; p1.diry = 0; p1.invuln = 1.1; p1.stun = 0;
  }
  function freeSpot(rnd, marginX = 70, marginY = 64, avoid = 95) {
    for (let i = 0; i < 50; i++) {
      const x = ARENA.x + marginX + rnd() * (ARENA.w - marginX * 2);
      const y = ARENA.y + marginY + rnd() * (ARENA.h - marginY * 2);
      if (match && match.players.some(p => dist(x, y, p.x, p.y) < avoid)) continue;
      if (match && match.powerups.some(q => dist(x, y, q.x, q.y) < 80)) continue;
      return { x, y };
    }
    return { x: CX, y: ARENA.y + ARENA.h * .3 };
  }
  function spawnStar(initial = false) {
    const pos = initial && match.stars.length === 0 ? { x: CX, y: CY } : freeSpot(match.rng, 78, 70, 90);
    match.stars.push({ x: pos.x, y: pos.y, born: match.time, phase: match.rng() * TAU });
  }
  function addPowerup(type, x, y) {
    match.powerups.push({ type, x, y, born: match.time, phase: match.rng() * TAU });
  }
  function spawnPowerup() {
    if (match.powerups.length >= 2) return;
    const type = POWER_IDS[Math.floor(match.rng() * POWER_IDS.length)];
    const pos = freeSpot(match.rng, 84, 72, 70);
    addPowerup(type, pos.x, pos.y);
  }
  function beginMatch(id = settings.lastMode) {
    if (!MODES[id]) id = "star";
    settings.lastMode = id; saveSettings();
    modeCounter++;
    const seed = (0x51a7c0de + modeCounter * 7919) >>> 0;
    match = {
      mode: id, target: MODES[id].target, scores: [0, 0], time: 0, winner: null, rng: rng(seed),
      players: [makePlayer(0), makePlayer(1)], stars: [], ball: null, powerups: [], waves: [], particles: [], floats: [],
      powerTimer: 8.5, starTimer: 2.4, ballReset: 0, seed
    };
    if (id === "star") { spawnStar(true); match.starTimer = 2.2; }
    if (id === "ball") { match.ball = { x: CX, y: CY, vx: 0, vy: 0, r: 16, trail: [] }; }
    addPowerup("shield", CX, ARENA.y + ARENA.h * .2);
    joysticks.clear(); match.joysticks = {};
    setControlsForMode();
    phase = "playing";
    a.play();
    a.announce(MODES[id].name + ". " + MODES[id].hint + " " + (settings.opponent === "cpu" ? "Player 1 versus CPU." : "Two players."));
    updateHud();
  }
  function start() {
    if (match && match.mode) beginMatch(match.mode);
    else menu();
  }

  function burst(x, y, count, color, speed = 180, size = 3) {
    if (a.particleRate <= 0) return;
    const n = Math.round(count * a.particleRate);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * TAU, sp = speed * (.3 + Math.random() * .85);
      match.particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: .25 + Math.random() * .4, max: .65, size: size * (.5 + Math.random()), color });
    }
    if (match.particles.length > 360) match.particles.splice(0, match.particles.length - 360);
  }
  function addFloat(x, y, text, color) {
    match.floats.push({ x, y, text, color, life: 1, max: 1 });
    if (match.floats.length > 24) match.floats.shift();
  }
  function blast(index) {
    if (phase !== "playing" || !match || match.winner) return;
    const p = match.players[index], ch = p.char;
    if (p.respawn > 0 || p.stun > .1 || p.cooldown > 0) return;
    let dx = p.dirx, dy = p.diry;
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    p.dirx = dx; p.diry = dy;
    p.cooldown = ch.cd * (p.buffs.rapid > 0 ? .5 : 1);
    p.blastT = .22;
    const speed = 760, life = ch.range / speed;
    match.waves.push({
      owner: index, x: p.x + dx * (p.char.r + 2), y: p.y + dy * (p.char.r + 2), dx, dy, speed,
      range: ch.range, traveled: 0, radius: 15 + ch.range * .045, power: ch.power, life, maxLife: life,
      hitPlayer: false, hitBall: false, color: ch.glow
    });
    burst(p.x + dx * p.char.r, p.y + dy * p.char.r, 5, ch.glow, 110, 2.2);
    a.tone(index === 0 ? 420 : 360, .1, "triangle", .05, index === 0 ? 760 : 650);
    a.tone(index === 0 ? 840 : 720, .06, "sine", .025, 1200);
  }
  function hitPlayer(attackerIndex, targetIndex, dx, dy, power) {
    const target = match.players[targetIndex], src = match.players[attackerIndex];
    if (target.respawn > 0 || target.invuln > 0) return false;
    if (target.buffs.shield > 0) {
      addFloat(target.x, target.y - 32, "Blocked!", "#7ff4ff");
      burst(target.x, target.y, 10, "#7ff4ff", 160, 2.5);
      a.tone(520, .12, "sine", .04, 880);
      return true;
    }
    const inv = 1 / target.char.mass;
    target.vx += dx * power * inv;
    target.vy += dy * power * inv;
    target.stun = Math.max(target.stun, .28);
    target.invuln = .22; target.hurtT = .22;
    burst(target.x, target.y, 14, src.char.glow, 220, 3.4);
    a.tone(150, .16, "sawtooth", .06, 75);
    if (match.mode === "star" && match.scores[targetIndex] > 0) {
      match.scores[targetIndex] -= 1;
      const pos = { x: target.x, y: target.y };
      match.stars.push({ x: pos.x, y: pos.y, born: match.time, phase: match.rng() * TAU });
      addFloat(target.x, target.y - 36, "Dropped a star!", "#ffd166");
    } else {
      addFloat(target.x, target.y - 34, "Blast!", "#ffe7b0");
    }
    updateHud();
    return true;
  }
  function resetBall(direction = 0) {
    const b = match.ball;
    const base = direction || (match.rng() < .5 ? .38 : Math.PI - .38);
    const ang = base + (match.rng() - .5) * .42;
    b.x = CX; b.y = CY; b.vx = Math.cos(ang) * 150; b.vy = Math.sin(ang) * 150; b.trail.length = 0;
  }
  function award(index, label, color) {
    if (!match || match.winner) return false;
    match.scores[index] = Math.min(match.target, match.scores[index] + 1);
    addFloat(CX, CY - 70, label, color);
    updateHud();
    if (match.scores[index] >= match.target) { endMatch(index); return true; }
    return false;
  }
  function ringOut(index) {
    if (!match || match.winner) return;
    const other = 1 - index;
    const p = match.players[index];
    burst(p.x, p.y, 26, p.char.glow, 240, 4);
    a.tone(260, .4, "triangle", .065, 80);
    addFloat(p.x, p.y, "Ring out!", "#ffd166");
    if (award(other, (other === 0 ? "P1" : settings.opponent === "cpu" ? "CPU" : "P2") + " scores!", other === 0 ? "#ffd166" : "#7ff4ff")) return;
    p.x = ARENA.x + (index === 0 ? 132 : ARENA.w - 132);
    p.y = CY; p.vx = p.vy = 0; p.stun = 0; p.respawn = .55; p.invuln = 1.4;
    p.dirx = index === 0 ? 1 : -1; p.diry = 0;
  }
  function endMatch(winner) {
    if (!match || match.winner !== null) return;
    match.winner = winner;
    phase = "result";
    settings.records[match.mode][winner] += 1;
    settings.matches += 1;
    saveSettings();
    post("turbo-arena-win");
    const m = MODES[match.mode];
    const name = winner === 0 ? "Player 1" : settings.opponent === "cpu" ? "CPU" : "Player 2";
    const champion = winner === 0 ? CHARS[settings.p1].name : CHARS[settings.p2].name;
    a.tone(440, .15, "triangle", .07, 554);
    a.tone(554, .15, "triangle", .07, 659, .12);
    a.tone(659, .15, "triangle", .07, 880, .24);
    a.tone(880, .36, "triangle", .075, 1046, .36);
    joysticks.clear(); match.joysticks = {};
    updateHud();
    a.show(name + " wins!", m.name + " · " + match.scores[0] + " – " + match.scores[1], champion + " takes the arena in " + fmtTime(match.time) + ". Records " + settings.records[match.mode].join(" – ") + ". Pick a rematch or try another mode.",
      [["Rematch", () => beginMatch(match.mode)], ["Change mode", menu], ["Characters", showCharacters], ["Menu", menu]], "result");
  }

  function keyboardVector(index) {
    const map = KEY_MAP[index === 0 ? "p1" : "p2"];
    let mx = 0, my = 0;
    for (const k of a.keys) {
      if (map.left.includes(k)) mx -= 1;
      if (map.right.includes(k)) mx += 1;
      if (map.up.includes(k)) my -= 1;
      if (map.down.includes(k)) my += 1;
    }
    return { mx, my };
  }
  function joystickVector(index) {
    let mx = 0, my = 0;
    if (!match) return { mx, my };
    for (const stick of Object.values(match.joysticks)) {
      if (stick.player !== index) continue;
      const l = Math.hypot(stick.dx, stick.dy);
      if (l > 7) { mx += stick.dx / Math.max(40, l) * Math.min(1, l / 24); my += stick.dy / Math.max(40, l) * Math.min(1, l / 24); }
    }
    return { mx, my };
  }
  function setDirFromMove(p, mx, my) {
    const l = Math.hypot(mx, my);
    if (l > .12) { p.dirx = mx / l; p.diry = my / l; }
  }
  function cpuThink(p, opp) {
    const ch = p.char, ai = { mx: 0, my: 0, fire: false };
    const nearestPower = match.powerups.map(q => ({ q, d: dist(p.x, p.y, q.x, q.y) })).sort((x, y) => x.d - y.d)[0];
    let tx = opp.x, ty = opp.y, wantDist = 88, aimX = opp.x, aimY = opp.y;
    if (nearestPower && nearestPower.d < 280 && !Object.values(p.buffs).some(v => v > 0)) { tx = nearestPower.q.x; ty = nearestPower.q.y; wantDist = 0; }
    else if (match.mode === "star") {
      const target = match.stars.map(s => ({ s, d: dist(p.x, p.y, s.x, s.y) })).sort((x, y) => x.d - y.d)[0];
      if (target) { tx = target.s.x; ty = target.s.y; wantDist = 0; }
    } else if (match.mode === "ball" && match.ball) {
      const b = match.ball;
      // P2 shoots toward the left goal, so stand on the right side of the ball.
      tx = b.x + 62; ty = b.y; wantDist = 0; aimX = b.x; aimY = b.y;
      const d = dist(p.x, p.y, b.x, b.y);
      if (d < ch.range * .82 && p.cooldown <= 0 && p.x > b.x - 8) { ai.fire = true; }
    } else if (match.mode === "ring") {
      tx = opp.x; ty = opp.y; wantDist = 100;
      // Do not walk backwards off the platform.
      if (p.x < ARENA.x + 58) { tx = Math.max(tx, CX); ty = p.y; }
      if (p.x > ARENA.x + ARENA.w - 58) { tx = Math.min(tx, CX); ty = p.y; }
      if (p.y < ARENA.y + 52) { ty = Math.max(ty, CY); tx = p.x; }
      if (p.y > ARENA.y + ARENA.h - 52) { ty = Math.min(ty, CY); tx = p.x; }
    }
    // Pick a power-up only if it is not a suicide walk in Ring Out.
    let dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    if (match.mode === "ring" && nearestPower && nearestPower.d < 220 && !Object.values(p.buffs).some(v => v > 0)) {
      const q = nearestPower.q;
      const safe = q.x > ARENA.x + 45 && q.x < ARENA.x + ARENA.w - 45 && q.y > ARENA.y + 40 && q.y < ARENA.y + ARENA.h - 40;
      if (safe) { dx = q.x - p.x; dy = q.y - p.y; d = Math.hypot(dx, dy); wantDist = 0; }
    }
    if (d > Math.max(8, wantDist - 6)) { ai.mx = dx / d; ai.my = dy / d; }
    const oppD = dist(p.x, p.y, opp.x, opp.y);
    if (match.mode !== "ball" && oppD < ch.range * .86 && p.cooldown <= 0 && opp.invuln <= 0) {
      const ax = aimX - p.x, ay = aimY - p.y, al = Math.hypot(ax, ay) || 1;
      // Aim in front of a moving target slightly.
      p.dirx = ax / al; p.diry = ay / al; ai.fire = true;
      ai.aim = true;
    } else if (ai.fire && match.mode === "ball") {
      const ax = match.ball.x - p.x, ay = match.ball.y - p.y, al = Math.hypot(ax, ay) || 1;
      p.dirx = ax / al; p.diry = ay / al; ai.aim = true;
    }
    return ai;
  }

  function updateMusic(dt) {
    if (!musicOn || phase !== "playing" || !match || match.winner !== null) return;
    musicClock -= dt;
    if (musicClock > 0) return;
    musicClock += .155;
    const seq = match.mode === "ball" ? MELODY2 : MELODY;
    const note = seq[musicStep % seq.length];
    a.tone(note, .13, "square", .016, note);
    a.tone(note * .5, .16, "triangle", .02, note * .5);
    if (musicStep % 4 === 0) a.tone(BASS[(musicStep / 4) % BASS.length], .26, "sawtooth", .022, BASS[(musicStep / 4) % BASS.length]);
    musicStep++;
  }

  function update(dt) {
    dt = clamp(dt || 0, 0, .06);
    ambient += dt;
    if (!match || phase !== "playing") return;
    updateMusic(dt);
    if (match.winner !== null) return;
    match.time += dt;
    const mode = match.mode, target = match.target;

    for (let i = match.particles.length - 1; i >= 0; i--) {
      const q = match.particles[i]; q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.exp(-3 * dt); q.vy *= Math.exp(-3 * dt);
      if (q.life <= 0) match.particles.splice(i, 1);
    }
    for (let i = match.floats.length - 1; i >= 0; i--) { const f = match.floats[i]; f.life -= dt; f.y -= dt * 28; if (f.life <= 0) match.floats.splice(i, 1); }

    const cpu = settings.opponent === "cpu";
    const inputs = [{ mx: 0, my: 0 }, { mx: 0, my: 0 }];
    for (let i = 0; i < 2; i++) {
      const p = match.players[i];
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.stun = Math.max(0, p.stun - dt);
      p.invuln = Math.max(0, p.invuln - dt);
      p.blastT = Math.max(0, p.blastT - dt);
      p.hurtT = Math.max(0, p.hurtT - dt);
      p.respawn = Math.max(0, p.respawn - dt);
      for (const k of Object.keys(p.buffs)) p.buffs[k] = Math.max(0, p.buffs[k] - dt);
      if (i === 1 && cpu) {
        const ai = cpuThink(p, match.players[0]);
        inputs[i] = { mx: ai.mx, my: ai.my };
        if (ai.fire) blast(1);
      } else {
        const kv = keyboardVector(i), jv = joystickVector(i);
        let mx = kv.mx + jv.mx, my = kv.my + jv.my;
        const l = Math.hypot(mx, my);
        if (l > 1) { mx /= l; my /= l; }
        inputs[i] = { mx, my };
      }
    }
    // Physics.
    for (let i = 0; i < 2; i++) {
      const p = match.players[i], inp = inputs[i];
      if (p.respawn > 0) { p.vx = p.vy = 0; continue; }
      const inputLen = Math.hypot(inp.mx, inp.my);
      const speed = p.char.speed * (p.buffs.speed > 0 ? 1.36 : 1) * (p.stun > 0 ? .32 : 1);
      if (inputLen > .08) {
        if (!(i === 1 && cpu && p.dirSetByAi)) { /* fixed below */ }
        p.vx += (inp.mx * speed - p.vx) * Math.min(1, dt * 13);
        p.vy += (inp.my * speed - p.vy) * Math.min(1, dt * 13);
        if (!(i === 1 && cpu)) setDirFromMove(p, inp.mx, inp.my);
      } else {
        p.vx *= Math.exp(-7.5 * dt); p.vy *= Math.exp(-7.5 * dt);
      }
      // Friction always pulls knockback down gently, even while steering.
      if (p.stun > 0) { p.vx *= Math.exp(-2.8 * dt); p.vy *= Math.exp(-2.8 * dt); }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (mode !== "ring") {
        if (p.x < ARENA.x + p.char.r) { p.x = ARENA.x + p.char.r; p.vx = Math.abs(p.vx) * .35; }
        if (p.x > ARENA.x + ARENA.w - p.char.r) { p.x = ARENA.x + ARENA.w - p.char.r; p.vx = -Math.abs(p.vx) * .35; }
        if (p.y < ARENA.y + p.char.r) { p.y = ARENA.y + p.char.r; p.vy = Math.abs(p.vy) * .35; }
        if (p.y > ARENA.y + ARENA.h - p.char.r) { p.y = ARENA.y + ARENA.h - p.char.r; p.vy = -Math.abs(p.vy) * .35; }
      } else if (p.x < ARENA.x - 26 || p.x > ARENA.x + ARENA.w + 26 || p.y < ARENA.y - 26 || p.y > ARENA.y + ARENA.h + 26) {
        ringOut(i);
        if (match.winner !== null) return;
      }
    }
    // Fighter separation (non-lethal): keeps bodies from stacking.
    {
      const p0 = match.players[0], p1 = match.players[1];
      if (p0.respawn <= 0 && p1.respawn <= 0) {
        const dx = p1.x - p0.x, dy = p1.y - p0.y, d = Math.hypot(dx, dy) || 1, min = p0.char.r + p1.char.r - 5;
        if (d < min) {
          const push = (min - d) * .5;
          if (mode !== "ring" || (p0.x > ARENA.x + 40 && p1.x < ARENA.x + ARENA.w - 40)) {
            p0.x -= dx / d * push; p0.y -= dy / d * push; p1.x += dx / d * push; p1.y += dy / d * push;
          }
        }
      }
    }
    // Stars.
    if (mode === "star") {
      match.starTimer -= dt;
      if (match.stars.length < 2 && match.starTimer <= 0) { spawnStar(); match.starTimer = 2.4; }
      for (let i = match.stars.length - 1; i >= 0; i--) {
        const s = match.stars[i];
        let taken = false;
        for (let pi = 0; pi < 2 && !taken; pi++) {
          const p = match.players[pi];
          if (p.respawn > 0) continue;
          if (dist(p.x, p.y, s.x, s.y) < 26 + p.char.r * .35) {
            match.stars.splice(i, 1); taken = true;
            burst(s.x, s.y, 15, "#ffd166", 180, 3);
            a.tone(740, .11, "sine", .06, 1100);
            a.tone(1100, .17, "sine", .045, 1480, .08);
            addFloat(s.x, s.y - 20, pi === 0 ? "P1 +1" : cpu ? "CPU +1" : "P2 +1", pi === 0 ? "#ffd166" : "#7ff4ff");
            if (award(pi, "+1 star", pi === 0 ? "#ffd166" : "#7ff4ff")) return;
          }
        }
      }
    }
    // Power-ups: spawn and collect.
    match.powerTimer -= dt;
    if (match.powerTimer <= 0) { spawnPowerup(); match.powerTimer = 9.5; }
    for (let i = match.powerups.length - 1; i >= 0; i--) {
      const q = match.powerups[i];
      let picked = -1;
      for (let pi = 0; pi < 2; pi++) {
        const p = match.players[pi];
        if (p.respawn > 0) continue;
        if (dist(p.x, p.y, q.x, q.y) < 24 + p.char.r * .25) { picked = pi; break; }
      }
      if (picked < 0) continue;
      const def = POWERUPS[q.type], p = match.players[picked];
      p.buffs[q.type] = Math.max(p.buffs[q.type], def.dur);
      match.powerups.splice(i, 1);
      burst(q.x, q.y, 16, def.color, 180, 3);
      addFloat(q.x, q.y - 22, def.name + "!", def.color);
      a.tone(620, .12, "triangle", .055, 940);
      a.tone(940, .18, "sine", .04, 1240, .09);
    }
    // Waves hitting fighters and the energy ball.
    for (let i = match.waves.length - 1; i >= 0; i--) {
      const w = match.waves[i];
      w.life -= dt; w.traveled += w.speed * dt; w.x += w.dx * w.speed * dt; w.y += w.dy * w.speed * dt;
      const other = 1 - w.owner, opp = match.players[other];
      if (!w.hitPlayer && opp.respawn <= 0 && dist(w.x, w.y, opp.x, opp.y) < opp.char.r + w.radius) {
        w.hitPlayer = true;
        if (hitPlayer(w.owner, other, w.dx, w.dy, w.power)) {
          if (mode === "star") { /* score handled in hitPlayer */ }
        }
      }
      if (mode === "ball" && match.ball && !w.hitBall) {
        const b = match.ball;
        if (dist(w.x, w.y, b.x, b.y) < b.r + w.radius) {
          w.hitBall = true;
          b.vx += w.dx * w.power * 1.35; b.vy += w.dy * w.power * 1.35;
          const sp = Math.hypot(b.vx, b.vy), cap = 700;
          if (sp > cap) { b.vx = b.vx / sp * cap; b.vy = b.vy / sp * cap; }
          burst(b.x, b.y, 9, w.color, 160, 2.4);
          a.tone(520, .08, "square", .035, 700);
        }
      }
      if (w.traveled >= w.range || w.life <= 0) match.waves.splice(i, 1);
    }
    // Ball Blitz.
    if (mode === "ball" && match.ball) {
      const b = match.ball;
      // A gentle lane current keeps the ball from parking on the top or bottom boards.
      b.vy += (CY - b.y) * .85 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.vx *= Math.exp(-.32 * dt); b.vy *= Math.exp(-.32 * dt);
      if (b.y - b.r < ARENA.y) { b.y = ARENA.y + b.r; b.vy = Math.abs(b.vy) * .78 + 25; a.tone(240, .05, "sine", .025, 190); }
      if (b.y + b.r > ARENA.y + ARENA.h) { b.y = ARENA.y + ARENA.h - b.r; b.vy = -Math.abs(b.vy) * .78 - 25; a.tone(240, .05, "sine", .025, 190); }
      const goalHalf = 68;
      const inGoalLane = Math.abs(b.y - CY) < goalHalf;
      if (b.x - b.r < ARENA.x) {
        if (inGoalLane) {
          if (b.x < ARENA.x - 14) {
            burst(b.x, b.y, 28, "#7ff4ff", 260, 4);
            a.tone(300, .3, "triangle", .07, 500);
            addFloat(CX, CY - 54, "P2 goal!", "#7ff4ff");
            if (award(1, settings.opponent === "cpu" ? "CPU scores!" : "Player 2 scores!", "#7ff4ff")) return;
            resetBall();
          }
        } else { b.x = ARENA.x + b.r; b.vx = Math.abs(b.vx) * .86; }
      }
      if (b.x + b.r > ARENA.x + ARENA.w) {
        if (inGoalLane) {
          if (b.x > ARENA.x + ARENA.w + 14) {
            burst(b.x, b.y, 28, "#ffd166", 260, 4);
            a.tone(440, .16, "triangle", .065, 660);
            a.tone(660, .22, "triangle", .06, 880, .1);
            addFloat(CX, CY - 54, "P1 goal!", "#ffd166");
            if (award(0, "Player 1 scores!", "#ffd166")) return;
            resetBall();
          }
        } else { b.x = ARENA.x + ARENA.w - b.r; b.vx = -Math.abs(b.vx) * .86; }
      }
      b.trail.unshift({ x: b.x, y: b.y });
      if (b.trail.length > 9) b.trail.pop();
    }
    updateHud();
  }

  function key(code) {
    if (phase !== "playing" || !match || match.winner !== null) return;
    if (code === "Space" || code === "KeyF") blast(0);
    else if ((code === "Enter" || code === "Period" || code === "Slash") && settings.opponent === "2p") blast(1);
  }
  function down(p) {
    if (phase !== "playing" || !match || !p) return;
    const w = toWorld(p);
    let player = 0;
    if (settings.opponent === "2p") player = w.x < CX ? 0 : 1;
    match.joysticks[p.id] = { player, ox: p.x, oy: p.y, dx: 0, dy: 0 };
  }
  function move(p) {
    if (phase !== "playing" || !match) return;
    const st = match.joysticks[p.id];
    if (!st) return;
    let dx = p.x - st.ox, dy = p.y - st.oy;
    const l = Math.hypot(dx, dy);
    if (l > 44) { st.ox += dx * (1 - 44 / l); st.oy += dy * (1 - 44 / l); dx = p.x - st.ox; dy = p.y - st.oy; }
    st.dx = dx; st.dy = dy;
  }
  function up(p) { if (match && p && match.joysticks[p.id]) delete match.joysticks[p.id]; }
  function clear() { if (match) match.joysticks = {}; joysticks.clear(); }

  // ---------- Drawing ----------
  function rr(x, y, w, h, r, fill, stroke, lw = 2) {
    c.beginPath(); c.roundRect(x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
  }
  function circle(x, y, r, fill, stroke, lw = 2) { c.beginPath(); c.arc(x, y, r, 0, TAU); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } }
  function starPath(x, y, r, points, inner, rot = 0) {
    c.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const rad = i % 2 ? r * inner : r, ang = rot + i * Math.PI / points - Math.PI / 2;
      c.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
    }
    c.closePath();
  }
  function drawBackdrop(now) {
    if (!match || match.mode === "star") {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0a1e42"); g.addColorStop(.55, "#10224b"); g.addColorStop(1, "#070d20");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 70; i++) {
        const x = (i * 137.5) % W, y = (i * 83.7) % H, tw = .35 + .3 * Math.sin(now * 1.8 + i);
        c.fillStyle = i % 4 === 0 ? "rgba(255,209,102," + tw.toFixed(2) + ")" : "rgba(160,220,255," + tw.toFixed(2) + ")";
        c.fillRect(x, y, i % 5 === 0 ? 2.5 : 1.5, i % 5 === 0 ? 2.5 : 1.5);
      }
    } else if (match.mode === "ring") {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#17336f"); g.addColorStop(.5, "#4c67b8"); g.addColorStop(1, "#ef9b8b");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      circle(770, 115, 50, "rgba(255,237,184,.55)"); circle(770, 115, 34, "rgba(255,247,214,.85)");
      for (let i = 0; i < 9; i++) {
        const cx = ((i * 173 + now * (5 + i % 3)) % (W + 160)) - 80, cy = 120 + (i * 67) % 360;
        c.fillStyle = "rgba(255,255,255," + (0.11 + (i % 3) * .05) + ")";
        c.beginPath(); c.ellipse(cx, cy, 92, 22, 0, 0, TAU); c.ellipse(cx + 52, cy - 12, 58, 20, 0, 0, TAU); c.ellipse(cx - 48, cy - 5, 44, 16, 0, 0, TAU); c.fill();
      }
    } else {
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#071b2f"); g.addColorStop(.5, "#0e3244"); g.addColorStop(1, "#091225");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 24; i++) { const x = 30 + (i * 79) % 900, y = i % 2 ? 26 : 512; circle(x, y, 4 + i % 3, i % 3 === 0 ? "#ffd166" : i % 3 === 1 ? "#7ff4ff" : "#c3a6ff"); }
    }
  }
  function drawArena(now) {
    if (!match) return;
    if (match.mode === "ring") {
      // Floating stone platform with drop shadow over the clouds.
      for (let i = 3; i >= 1; i--) rr(ARENA.x + i * 7, ARENA.y + 36 + i * 9, ARENA.w, ARENA.h, 32, "rgba(18,24,58," + (0.12 * (4 - i)) + ")");
      rr(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 30, "#3c3560", "#f6c48d", 5);
      rr(ARENA.x + 14, ARENA.y + 12, ARENA.w - 28, ARENA.h - 28, 22, null, "rgba(255,255,255,.12)", 2);
      for (let i = 0; i < 14; i++) {
        const x = ARENA.x + 40 + (i * 137) % (ARENA.w - 80), y = ARENA.y + 30 + (i * 79) % (ARENA.h - 60);
        c.strokeStyle = "rgba(20,18,48,.36)"; c.lineWidth = 2;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + 22, y + 9); c.lineTo(x + 14, y + 24); c.stroke();
      }
      // Rune ring in the centre.
      circle(CX, CY, 84, null, "rgba(255,209,102,.2)", 3);
      circle(CX, CY, 56, null, "rgba(255,209,102,.16)", 2);
      c.fillStyle = "rgba(255,255,255,.035)"; c.fillRect(ARENA.x + 18, ARENA.y + 18, ARENA.w - 36, 34);
      // Edge warning stripes.
      for (let x = ARENA.x + 44; x < ARENA.x + ARENA.w - 40; x += 58) {
        rr(x, ARENA.y - 3, 30, 6, 3, "rgba(255,209,102,.7)"); rr(x, ARENA.y + ARENA.h - 3, 30, 6, 3, "rgba(255,209,102,.7)");
      }
    } else if (match.mode === "ball") {
      rr(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 22, "#0d3a4b", "#5ff0ff", 4);
      rr(ARENA.x + 12, ARENA.y + 12, ARENA.w - 24, ARENA.h - 24, 16, null, "rgba(255,255,255,.13)", 2);
      c.strokeStyle = "rgba(255,255,255,.22)"; c.lineWidth = 3; c.beginPath(); c.moveTo(CX, ARENA.y + 12); c.lineTo(CX, ARENA.y + ARENA.h - 12); c.stroke();
      circle(CX, CY, 60, null, "rgba(255,255,255,.2)", 3); circle(CX, CY, 8, "rgba(255,255,255,.28)");
      // Goals.
      const gh = 136;
      rr(ARENA.x - 18, CY - gh / 2, 26, gh, 10, "rgba(127,244,255,.16)", "#7ff4ff", 4);
      rr(ARENA.x + ARENA.w - 8, CY - gh / 2, 26, gh, 10, "rgba(255,209,102,.16)", "#ffd166", 4);
      for (let y = CY - gh / 2 + 14; y < CY + gh / 2 - 8; y += 16) { c.strokeStyle = "rgba(255,255,255,.2)"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(ARENA.x - 14, y); c.lineTo(ARENA.x + 4, y); c.moveTo(ARENA.x + ARENA.w - 4, y); c.lineTo(ARENA.x + ARENA.w + 14, y); c.stroke(); }
    } else {
      rr(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 24, "#141c43", "#6c8cff", 4);
      rr(ARENA.x + 12, ARENA.y + 12, ARENA.w - 24, ARENA.h - 24, 17, null, "rgba(255,255,255,.1)", 2);
      c.strokeStyle = "rgba(255,255,255,.09)"; c.lineWidth = 1.5;
      for (let x = ARENA.x + 68; x < ARENA.x + ARENA.w; x += 68) { c.beginPath(); c.moveTo(x, ARENA.y + 16); c.lineTo(x, ARENA.y + ARENA.h - 16); c.stroke(); }
      for (let y = ARENA.y + 68; y < ARENA.y + ARENA.h; y += 68) { c.beginPath(); c.moveTo(ARENA.x + 16, y); c.lineTo(ARENA.x + ARENA.w - 16, y); c.stroke(); }
      starPath(CX, CY, 78, 8, .55, now * .15); c.fillStyle = "rgba(111,247,255,.07)"; c.fill(); c.strokeStyle = "rgba(111,247,255,.2)"; c.lineWidth = 2; c.stroke();
      circle(CX, CY, 130, null, "rgba(255,209,102,.09)", 2);
    }
  }
  function drawPowerup(q, now) {
    const def = POWERUPS[q.type], y = q.y + Math.sin(now * 3 + q.phase) * 3;
    const g = c.createRadialGradient(q.x, y, 2, q.x, y, 36); g.addColorStop(0, def.color + "88"); g.addColorStop(1, def.color + "00");
    c.fillStyle = g; c.beginPath(); c.arc(q.x, y, 36, 0, TAU); c.fill();
    circle(q.x, y, 19, "#10203c", def.color, 3);
    c.save(); c.translate(q.x, y); c.fillStyle = def.color; c.strokeStyle = def.color; c.lineWidth = 2.5; c.lineCap = "round";
    if (q.type === "shield") { c.beginPath(); c.moveTo(0, -9); c.lineTo(8, -5); c.lineTo(6, 5); c.lineTo(0, 10); c.lineTo(-6, 5); c.lineTo(-8, -5); c.closePath(); c.stroke(); c.beginPath(); c.moveTo(-3, 0); c.lineTo(0, 3); c.lineTo(4, -3); c.stroke(); }
    else if (q.type === "rapid") { c.beginPath(); c.moveTo(2, -10); c.lineTo(-6, 1); c.lineTo(-1, 1); c.lineTo(-3, 10); c.lineTo(6, -2); c.lineTo(1, -2); c.closePath(); c.fill(); }
    else { c.beginPath(); c.moveTo(-8, -3); c.lineTo(-1, -3); c.lineTo(-5, -8); c.moveTo(1, 3); c.lineTo(8, 3); c.lineTo(4, 8); c.moveTo(-8, 4); c.lineTo(-3, 4); c.moveTo(4, -5); c.lineTo(9, -5); c.stroke(); }
    c.restore();
    c.font = "800 10px system-ui,sans-serif"; c.textAlign = "center"; c.fillStyle = def.color; c.fillText(def.name.toUpperCase(), q.x, y + 34);
  }
  function drawStar(s, now) {
    const y = s.y + Math.sin(now * 3.2 + s.phase) * 4;
    const g = c.createRadialGradient(s.x, y, 2, s.x, y, 34); g.addColorStop(0, "rgba(255,220,120,.55)"); g.addColorStop(1, "rgba(255,180,60,0)");
    c.fillStyle = g; c.beginPath(); c.arc(s.x, y, 34, 0, TAU); c.fill();
    starPath(s.x, y, 17, 5, .46, now * 1.4 + s.phase); c.fillStyle = "#ffd166"; c.fill(); c.strokeStyle = "#fff4c8"; c.lineWidth = 2; c.stroke();
    circle(s.x - 3, y - 4, 3, "#fff8dd");
  }
  function drawWave(w) {
    const k = clamp(w.life / w.maxLife, 0, 1), grow = 1 - k;
    c.save(); c.translate(w.x, w.y); c.rotate(Math.atan2(w.dy, w.dx));
    c.globalAlpha = .72 * k + .1; c.strokeStyle = w.color; c.lineWidth = 5 + 3 * k; c.lineCap = "round";
    const rr0 = w.radius * (.7 + grow * .6);
    c.beginPath(); c.arc(-4, 0, rr0, -1.05, 1.05); c.stroke();
    c.globalAlpha = .3 * k; c.lineWidth = 2; c.beginPath(); c.arc(-10, 0, rr0 * .7, -.8, .8); c.stroke();
    c.restore(); c.globalAlpha = 1;
  }
  function drawFighter(p, now) {
    const ch = p.char, idx = p.index, label = idx === 0 ? "P1" : settings.opponent === "cpu" ? "CPU" : "P2";
    const team = idx === 0 ? "#ffd166" : "#7ff4ff";
    if (p.respawn > 0) {
      c.globalAlpha = .45; circle(p.x, p.y, 24 + Math.sin(now * 12) * 3, null, team, 3); c.globalAlpha = 1;
      c.font = "900 12px system-ui,sans-serif"; c.textAlign = "center"; c.fillStyle = team; c.fillText(label + " returns", p.x, p.y - 34);
      return;
    }
    const bob = Math.sin(now * 5 + idx * 2) * 1.3;
    c.save(); c.translate(p.x, p.y + bob);
    // Ground shadow and team ring.
    c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.ellipse(0, ch.r + 7, ch.r * 1.05, ch.r * .42, 0, 0, TAU); c.fill();
    if (p.buffs.speed > 0) {
      c.strokeStyle = "rgba(185,255,98,.65)"; c.lineWidth = 3; c.lineCap = "round";
      c.beginPath(); c.moveTo(-p.dirx * 20 - p.diry * 10, -p.diry * 20 + p.dirx * 10); c.lineTo(-p.dirx * 44, -p.diry * 44); c.moveTo(-p.dirx * 20 + p.diry * 10, -p.diry * 20 - p.dirx * 10); c.lineTo(-p.dirx * 38, -p.diry * 38); c.stroke();
    }
    circle(0, 0, ch.r + 5, null, p.hurtT > 0 ? "#ffffff" : team, p.blastT > 0 ? 4.5 : 2.5);
    if (p.invuln > 0) { c.globalAlpha = .35 + .25 * Math.sin(now * 20); circle(0, 0, ch.r + 10, null, "#ffffff", 2); c.globalAlpha = 1; }
    c.rotate(Math.atan2(p.diry, p.dirx));
    if (ch.id === "nova") {
      // Star-guard: cape, round helmet, star crest.
      c.fillStyle = ch.dark; c.beginPath(); c.moveTo(-11, -ch.r); c.quadraticCurveTo(-36, -8, -30, 14); c.lineTo(-8, 8); c.closePath(); c.fill();
      c.fillStyle = p.hurtT > 0 ? "#fff5de" : ch.color; circle(0, 0, ch.r, p.hurtT > 0 ? "#fff5de" : ch.color, "#fff1bf", 2.5);
      c.fillStyle = "#4b2c34"; c.beginPath(); c.ellipse(3, 0, 11, 9, 0, 0, TAU); c.fill();
      c.fillStyle = "#7ff4ff"; c.fillRect(0, -5, 8, 3); c.fillRect(0, 2, 8, 3);
      starPath(-5, 0, 7, 5, .45, 0); c.fillStyle = "#fff3bd"; c.fill();
    } else if (ch.id === "rook") {
      // Anvil bruiser: block body, horn shoulders, furnace eyes.
      c.fillStyle = ch.dark; c.beginPath(); c.moveTo(-10, -ch.r + 2); c.lineTo(-30, -ch.r - 13); c.lineTo(-6, -ch.r - 2); c.moveTo(-10, ch.r - 2); c.lineTo(-30, ch.r + 13); c.lineTo(-6, ch.r + 2); c.fill();
      rr(-ch.r + 2, -ch.r + 3, ch.r * 2 - 4, ch.r * 2 - 6, 8, p.hurtT > 0 ? "#fff0e6" : "#594a63", "#d3b7d1", 2.5);
      c.fillStyle = ch.color; c.beginPath(); c.arc(2, 0, 11, -Math.PI / 2, Math.PI / 2); c.lineTo(-3, 0); c.closePath(); c.fill();
      c.fillStyle = "#24182d"; c.fillRect(8, -8, 6, 12);
      c.fillStyle = "#ffd166"; c.fillRect(10, -5, 5, 3); c.fillRect(10, 2, 5, 3);
    } else if (ch.id === "zipp") {
      // Volt sprinter: dart body, twin fins, lightning crest.
      c.fillStyle = ch.dark; c.beginPath(); c.moveTo(-8, -9); c.lineTo(-32, -17); c.lineTo(-20, 0); c.lineTo(-32, 17); c.lineTo(-8, 9); c.closePath(); c.fill();
      c.fillStyle = p.hurtT > 0 ? "#fefff4" : ch.color; c.beginPath(); c.ellipse(0, 0, ch.r + 4, ch.r - 2, 0, 0, TAU); c.fill();
      c.fillStyle = "#163b3f"; c.beginPath(); c.ellipse(7, 0, 9, 10, 0, 0, TAU); c.fill();
      c.fillStyle = "#eaffb0"; c.fillRect(7, -6, 6, 3); c.fillRect(7, 2, 6, 3);
      c.fillStyle = "#fff8c2"; c.beginPath(); c.moveTo(-13, -12); c.lineTo(-4, -22); c.lineTo(-6, -13); c.lineTo(2, -18); c.lineTo(-5, -7); c.closePath(); c.fill();
    } else {
      // Prism seeker: wing fins, diamond body, halo.
      c.fillStyle = "rgba(195,166,255,.34)"; c.beginPath(); c.moveTo(-9, -8); c.lineTo(-34, -26); c.lineTo(-22, -4); c.closePath(); c.fill(); c.beginPath(); c.moveTo(-9, 8); c.lineTo(-34, 26); c.lineTo(-22, 4); c.closePath(); c.fill();
      c.fillStyle = p.hurtT > 0 ? "#fff8ff" : ch.color; c.beginPath(); c.moveTo(ch.r + 3, 0); c.lineTo(2, -ch.r); c.lineTo(-ch.r, 0); c.lineTo(2, ch.r); c.closePath(); c.fill();
      c.strokeStyle = "#fff3ff"; c.lineWidth = 2; c.stroke();
      c.fillStyle = "#2a2456"; c.beginPath(); c.ellipse(4, 0, 8, 10, 0, 0, TAU); c.fill();
      c.fillStyle = "#ffe9a8"; c.fillRect(4, -6, 7, 3); c.fillRect(4, 3, 7, 3);
      c.strokeStyle = "rgba(236,223,255,.8)"; c.lineWidth = 2.5; c.beginPath(); c.ellipse(-2, 0, 12, 22, 0, 0, TAU); c.stroke();
    }
    c.restore();
    // Blast-ready glint, shield, rapid sparks and label.
    if (p.buffs.shield > 0) {
      c.save(); c.globalAlpha = .28 + .16 * Math.sin(now * 8); circle(p.x, p.y, ch.r + 17, "rgba(127,244,255,.3)", "#7ff4ff", 3); c.globalAlpha = 1; c.restore();
    }
    if (p.buffs.rapid > 0) for (let i = 0; i < 3; i++) { const ang = now * 6 + i * 2.1; circle(p.x + Math.cos(ang) * (ch.r + 9), p.y + Math.sin(ang) * (ch.r + 9), 2.5, "#ffd166"); }
    if (p.blastT > 0 && p.cooldown <= .05) circle(p.x, p.y, ch.r + 8, null, "rgba(255,255,255,.45)", 2);
    if (p.stun > .1) for (let i = 0; i < 3; i++) { const ang = now * 8 + i * TAU / 3; starPath(p.x + Math.cos(ang) * 18, p.y - ch.r - 12 + Math.sin(ang) * 4, 4, 4, .45, now * 4); c.fillStyle = "#ffe28a"; c.fill(); }
    c.font = "900 12px system-ui,sans-serif"; c.textAlign = "center"; c.lineWidth = 4; c.strokeStyle = "rgba(6,12,30,.85)";
    c.strokeText(label + " · " + ch.name, p.x, p.y - ch.r - 18); c.fillStyle = team; c.fillText(label + " · " + ch.name, p.x, p.y - ch.r - 18);
  }
  function drawBall(now) {
    const b = match.ball; if (!b) return;
    for (let i = b.trail.length - 1; i >= 0; i--) { const t = b.trail[i]; c.globalAlpha = .16 * (1 - i / b.trail.length); circle(t.x, t.y, b.r - i * .8, "#7ff4ff"); }
    c.globalAlpha = 1;
    const g = c.createRadialGradient(b.x - 5, b.y - 6, 2, b.x, b.y, b.r + 8);
    g.addColorStop(0, "#ffffff"); g.addColorStop(.4, "#8ff9ff"); g.addColorStop(1, "#2467c9");
    circle(b.x, b.y, b.r + 7, null, "rgba(143,249,255,.25)", 6);
    circle(b.x, b.y, b.r, g, "#d9ffff", 2.5);
    c.strokeStyle = "rgba(255,255,255,.65)"; c.lineWidth = 2; c.beginPath(); c.arc(b.x, b.y, b.r * .55, now * 3, now * 3 + 2.2); c.stroke();
    circle(b.x - 5, b.y - 6, 3.5, "rgba(255,255,255,.8)");
  }
  function drawWorld(now) {
    drawBackdrop(now);
    if (!match) {
      // Menu showcase: four fighters posed on the central court.
      rr(ARENA.x, ARENA.y + 24, ARENA.w, ARENA.h - 48, 26, "#14204b", "#6c8cff", 4);
      starPath(CX, 285, 140, 10, .62, now * .1); c.fillStyle = "rgba(111,247,255,.06)"; c.fill();
      circle(CX, 285, 104, null, "rgba(255,209,102,.15)", 3);
      return;
    }
    drawArena(now);
    for (const q of match.powerups) drawPowerup(q, now);
    for (const s of match.stars) drawStar(s, now);
    if (match.ball) drawBall(now);
    for (const w of match.waves) drawWave(w);
    drawFighter(match.players[0], now);
    drawFighter(match.players[1], now);
    for (const p of match.particles) { c.globalAlpha = clamp(p.life / p.max, 0, 1); c.fillStyle = p.color; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    c.globalAlpha = 1;
    for (const f of match.floats) { c.globalAlpha = clamp(f.life / f.max, 0, 1); c.font = "900 15px system-ui,sans-serif"; c.textAlign = "center"; c.lineWidth = 4; c.strokeStyle = "rgba(6,12,30,.82)"; c.strokeText(f.text, f.x, f.y); c.fillStyle = f.color; c.fillText(f.text, f.x, f.y); }
    c.globalAlpha = 1;
    // Build / version stamp in the corner.
    c.font = "800 10px system-ui,sans-serif"; c.textAlign = "left"; c.fillStyle = "rgba(255,255,255,.38)"; c.fillText("TURBO ARENA · " + MODES[match.mode].name.toUpperCase(), 18, 22);
  }
  function draw(now) {
    c.fillStyle = "#071426"; c.fillRect(0, 0, a.w, a.h);
    c.save(); c.translate(view.ox, view.oy); c.scale(view.scale, view.scale);
    c.beginPath(); c.rect(0, 0, W, H); c.clip();
    drawWorld(now);
    if (!match && phase === "menu") {
      // Small character previews in the corners of the menu backdrop.
      const ids = CHAR_IDS;
      for (let i = 0; i < 4; i++) {
        const ch = CHARS[ids[i]], x = 250 + i * 154, y = 240 + Math.sin(now * 2 + i) * 5;
        const dummy = { index: i % 2, char: ch, x, y, dirx: i < 2 ? 1 : -1, diry: 0, stun: 0, invuln: 0, hurtT: 0, blastT: 0, respawn: 0, buffs: { shield: 0, rapid: 0, speed: 0 } };
        drawFighter(dummy, now);
      }
    }
    c.restore();
  }

  a.run({
    help: "P1: WASD + Space/F blast. P2: arrows + Enter blast. Drag to move on touch.",
    menu, start, update, draw, resize,
    preview(dt) { ambient += clamp(dt || 0, 0, .06); },
    key, down, move, up, clear,
    canPause: () => phase === "playing",
    snapshot() {
      return JSON.parse(JSON.stringify({
        phase, modeId: match?.mode || "", time: match?.time || 0, scores: match ? [...match.scores] : [0, 0],
        target: match?.target || 0, winner: match ? match.winner : null,
        players: match ? match.players.map(p => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, dirx: p.dirx, diry: p.diry, char: p.char.id, cooldown: p.cooldown, stun: p.stun, invuln: p.invuln, respawn: p.respawn, buffs: { ...p.buffs } })) : [],
        stars: match ? match.stars.map(s => ({ x: s.x, y: s.y })) : [],
        ball: match?.ball ? { x: match.ball.x, y: match.ball.y, vx: match.ball.vx, vy: match.ball.vy, r: match.ball.r } : null,
        powerups: match ? match.powerups.map(q => ({ type: q.type, x: q.x, y: q.y })) : [],
        waves: match ? match.waves.length : 0,
        settings: JSON.parse(JSON.stringify(settings))
      }));
    }
  });
})();
