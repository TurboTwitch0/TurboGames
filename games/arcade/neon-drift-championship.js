// Neon Drift Championship. The circuit geometry and drift physics use fixed
// world units so keyboard, touch controls, saved ghosts and tests share one
// simulation. A lap is valid only after forwards progress through every sector.
(() => {
  "use strict";
  const W = 960, H = 600, tau = Math.PI * 2, TICK = 1 / 120;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const wrap = (v, n) => ((v % n) + n) % n;
  const angle = v => wrap(v + Math.PI, tau) - Math.PI;
  const upgradesInfo = [
    { id: "engine", name: "Engine", note: "top speed and acceleration" },
    { id: "grip", name: "Handling", note: "steering and tyre grip" },
    { id: "turbo", name: "Turbo kit", note: "drift drive and credit bonus" }
  ];
  const upgradeCosts = [100, 180, 280];
  const circuits = [
    {
      name: "Midnight Loop", difficulty: "Club", half: 48, medals: [21, 25, 32],
      reward: 90,
      knots: [[190, 462], [438, 494], [702, 474], [840, 378], [836, 228], [736, 118],
        [535, 156], [394, 112], [219, 120], [112, 228], [128, 374]]
    },
    {
      name: "Sunset Carousel", difficulty: "Pro", half: 43, medals: [22, 26, 33],
      reward: 130,
      knots: [[190, 482], [470, 500], [748, 466], [858, 336], [810, 194], [656, 118],
        [478, 170], [356, 128], [196, 142], [94, 252], [106, 393]]
    },
    {
      name: "Crystal Gauntlet", difficulty: "Expert", half: 39, medals: [23, 27, 35],
      reward: 180,
      knots: [[232, 458], [450, 498], [694, 482], [834, 398], [748, 316], [856, 228],
        [742, 110], [556, 128], [452, 224], [330, 142], [150, 128], [92, 248],
        [168, 336], [102, 424]]
    }
  ];
  const themes = [
    { sky: ["#080b24", "#1d1449", "#3b1459"], ground: ["#0a1030", "#151344"], road: ["#1d2142", "#11142c"],
      glow: "#ff3fd1", glow2: "#39f4ff", accent: "#fff06a", line: "#f6f0ff", skyline: ["#17153e", "#241851", "#0d1638"] },
    { sky: ["#1b102f", "#76204a", "#f06d44"], ground: ["#221434", "#3c1f42"], road: ["#342943", "#191626"],
      glow: "#ffb23e", glow2: "#ff3f86", accent: "#7dfbff", line: "#fff4d8", skyline: ["#2a193a", "#422342", "#17162e"] },
    { sky: ["#05162a", "#0b3350", "#176278"], ground: ["#082035", "#0d2d45"], road: ["#1a324a", "#0f1f33"],
      glow: "#59f7ff", glow2: "#b28cff", accent: "#eaffff", line: "#f4fdff", skyline: ["#0c2940", "#123c55", "#071b30"] }
  ];

  function buildCircuit(def) {
    const knots = def.knots.map(([x, y]) => [(x - W / 2) * 1.05 + W / 2, (y - H / 2) * 1.06 + H / 2]);
    const line = [];
    let length = 0;
    for (let i = 0; i < knots.length; i++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map(offset => knots[wrap(i + offset, knots.length)]);
      for (let n = 0; n < 56; n++) {
        const t = n / 56;
        const point = b.map((v, j) => ((1 - t) ** 3 * a[j] + (3 * t ** 3 - 6 * t * t + 4) * v
          + (-3 * t ** 3 + 3 * t * t + 3 * t + 1) * c[j] + t ** 3 * d[j]) / 6);
        const prev = line.at(-1);
        if (prev) length += Math.hypot(point[0] - prev.x, point[1] - prev.y);
        line.push({ x: point[0], y: point[1], s: length });
      }
    }
    length += Math.hypot(line[0].x - line.at(-1).x, line[0].y - line.at(-1).y);
    line.push({ ...line[0], s: length });
    const count = Math.round(length / 4);
    const step = length / count;
    let j = 1;
    const path = Array.from({ length: count }, (_, i) => {
      const s = i * step;
      while (line[j].s < s) j++;
      const p = line[j - 1], q = line[j];
      const f = (s - p.s) / Math.max(1e-6, q.s - p.s);
      return { x: p.x + f * (q.x - p.x), y: p.y + f * (q.y - p.y) };
    });
    for (let i = 0; i < count; i++) {
      const a = path[wrap(i - 1, count)], b = path[(i + 1) % count];
      path[i].dir = Math.atan2(b.y - a.y, b.x - a.x);
    }
    return { path, length, count, step, def };
  }

  function cleanUpgrades(raw) {
    const out = { engine: 0, grip: 0, turbo: 0 };
    for (const item of upgradesInfo) {
      const value = Number(raw && raw[item.id]);
      out[item.id] = Number.isFinite(value) ? clamp(Math.floor(value), 0, 3) : 0;
    }
    return out;
  }

  function createCar(track) {
    const start = track.path[0];
    return {
      x: start.x, y: start.y, heading: start.dir, vx: 0, vy: 0,
      index: 0, progressIndex: 0, sector: 0, ticks: 0, trace: [], done: false,
      resets: 0, cooldown: 0, driftScore: 0, driftTime: 0, drifting: false,
      speed: 0, offset: 0, offroad: false, braking: false, slip: 0
    };
  }

  function recordTrace(car) {
    if (car.trace.length >= 24000) return;
    car.trace.push(Math.round(car.x), Math.round(car.y), Math.round(1000 * angle(car.heading)));
  }

  function stepCar(track, car, input, upgrades, dt = TICK) {
    if (car.done) return car;
    const gas = Boolean(input && input.gas), brake = Boolean(input && input.brake);
    const drift = Boolean(input && input.drift);
    const steer = clamp(Number(input && input.steer) || 0, -1, 1);
    const up = cleanUpgrades(upgrades);
    if (!(car.ticks % 6)) recordTrace(car);
    car.ticks++;
    const { path, count } = track;
    const half = track.def.half;
    const off = Math.abs(car.offset) > half - 4;
    const engine = 1 + up.engine * 0.075;
    const gripUp = 1 + up.grip * 0.12;
    const turbo = 1 + up.turbo * 0.1;
    const maxSpeed = (off ? 58 : 98 * engine) * (drift ? 0.94 : 1);
    const accel = (off ? 56 : 108 * engine) * (drift ? 1 + up.turbo * 0.07 : 1);
    const oldHeading = car.heading;
    const speedFactor = clamp(Math.abs(car.speed) / 27, 0, 1.12) * (1 - 0.18 * clamp(Math.abs(car.speed) / maxSpeed, 0, 1));
    const dir = car.speed >= 0 ? 1 : -1;
    const turnRate = steer * (2.75 + up.grip * 0.17) * speedFactor * (drift ? 1.45 : 1) * (off ? 0.72 : 1) * dir;
    car.heading = angle(car.heading + turnRate * dt);
    const fx = Math.cos(car.heading), fy = Math.sin(car.heading);
    const rx = -fy, ry = fx;
    let vf = car.vx * fx + car.vy * fy;
    let vl = car.vx * rx + car.vy * ry;
    if (gas) vf += accel * dt * (vf < 0 ? 2.2 : 1);
    if (brake) vf -= (off ? 62 : (vf > 0 ? 172 : 82)) * dt;
    vf *= Math.exp(-dt * (gas ? 0.16 : 0.62) * (off ? 2.3 : 1));
    if (!gas && !brake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 16 * dt);
    vf = clamp(vf, -40, maxSpeed);
    const grip = off ? 2.0 : drift ? 1.55 : 6.8 * gripUp;
    vl *= Math.exp(-grip * dt);
    if (drift && Math.abs(vl) > 9 && !off) vf += 11 * turbo * dt;
    car.vx = fx * vf + rx * vl;
    car.vy = fy * vf + ry * vl;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    car.oldHeading = oldHeading;

    let best = Infinity, index = car.index;
    for (let n = car.index - 9; n <= car.index + 9; n++) {
      const p = path[wrap(n, count)];
      const d = (p.x - car.x) ** 2 + (p.y - car.y) ** 2;
      if (d < best) { best = d; index = n; }
    }
    const nextIndex = wrap(index, count);
    const delta = wrap(index - car.index + count / 2, count) - count / 2;
    if (delta > 0) car.progressIndex += delta;
    car.index = nextIndex;
    const p = path[nextIndex];
    car.offset = (car.y - p.y) * Math.cos(p.dir) - (car.x - p.x) * Math.sin(p.dir);
    car.cooldown = Math.max(0, car.cooldown - dt);
    const lost = best > (half + 23) ** 2 || Math.abs(car.offset) > half + 25 || !Number.isFinite(car.x);
    if (lost) {
      car.x = p.x; car.y = p.y;
      car.heading = p.dir;
      car.vx = Math.cos(p.dir) * 16; car.vy = Math.sin(p.dir) * 16;
      car.offset = 0; car.resets++; car.cooldown = 0.7;
      car.driftTime = 0;
    }
    car.speed = Math.hypot(car.vx, car.vy);
    car.offroad = Math.abs(car.offset) > half - 4;
    car.braking = brake && car.speed > 8;
    car.slip = car.speed > 24 ? Math.abs(angle(Math.atan2(car.vy, car.vx) - car.heading)) : 0;
    car.drifting = drift && car.speed > 30 && car.slip > 0.2 && !car.offroad;
    if (car.drifting) {
      car.driftScore += dt * car.speed * Math.min(1.2, car.slip) * 1;
      car.driftTime += dt;
      if (car.driftTime > 2.4) car.driftTime = 0;
    } else if (car.driftTime > 0) car.driftTime = Math.max(0, car.driftTime - dt * 2);
    car.sector = Math.min(4, Math.floor(4 * car.progressIndex / count));
    car.progress = clamp(car.progressIndex / count, 0, 1);
    if (car.progressIndex >= count && !car.done) {
      car.done = true;
      car.sector = 4;
      if (car.ticks % 6) recordTrace(car);
    }
    return car;
  }

  function medalFor(def, seconds) {
    return ["Gold", "Silver", "Bronze"][def.medals.findIndex(limit => seconds <= limit)] || "Finisher";
  }
  function validLap(lap) {
    if (!lap || !Number.isSafeInteger(lap.ticks) || lap.ticks < 600) return false;
    const t = lap.trace;
    return Array.isArray(t) && t.length >= 300 && t.length % 3 === 0 && t.length <= 24000
      && t.every((n, i) => Number.isInteger(n) && (i % 3 === 2 ? Math.abs(n) <= 3142 : n >= -40 && n <= (i % 3 ? H + 40 : W + 40)));
  }
  function ghostAt(lap, ticks) {
    if (!validLap(lap) || ticks < 0 || ticks > lap.ticks) return null;
    const f = ticks / 6;
    const i = Math.floor(f) * 3;
    const t = lap.trace;
    if (i >= t.length) return null;
    const j = Math.min(i + 3, t.length - 3);
    const blend = Math.hypot(t[i] - t[j], t[i + 1] - t[j + 1]) > 35 ? 0 : f % 1;
    return {
      x: t[i] + blend * (t[j] - t[i]),
      y: t[i + 1] + blend * (t[j + 1] - t[i + 1]),
      heading: t[i + 2] / 1000 + blend * angle((t[j + 2] - t[i + 2]) / 1000)
    };
  }
  function rewardFor(def, car, upgrades) {
    const seconds = car.ticks * TICK;
    const rank = medalFor(def, seconds);
    const clean = Math.max(0, 1 - car.resets * 0.14);
    const bonus = rank === "Gold" ? 1.35 : rank === "Silver" ? 1.18 : rank === "Bronze" ? 1.06 : 1;
    const turboBonus = 1 + cleanUpgrades(upgrades).turbo * 0.06;
    return Math.round((def.reward + car.driftScore * 0.55 + Math.max(0, def.medals[0] + 8 - seconds) * 2) * clean * bonus * turboBonus);
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { W, H, TICK, circuits, themes, upgradesInfo, upgradeCosts, buildCircuit, cleanUpgrades, createCar, stepCar, medalFor, validLap, ghostAt, rewardFor };
    return;
  }

  const a = createArcade("neon-drift-championship", "Neon Drift Championship");
  const c = a.ctx;
  const ID = "neon-drift-championship";
  const touch = Boolean(a.touch);
  const tracks = circuits.map(buildCircuit);
  let credits = Math.max(0, Math.floor(Number(a.read("credits", 0)) || 0));
  let upgrades = cleanUpgrades(a.read("upgrades", null));
  let musicOn = a.read("music", true) !== false;
  const records = circuits.map((def, i) => {
    const lap = a.read("best-" + i, null);
    return validLap(lap) ? lap : null;
  });
  let currentCircuit = clamp(Math.floor(Number(a.read("last-circuit", 0)) || 0), 0, circuits.length - 1);
  let car, track, clock = 0, finishDelay = 0, message = "", messageTime = 0, oldBest = null;
  let skidMarks = [], smoke = [], camera = {}, backdrop = null, backdropKey = "", rpmClock = 0, engineToneClock = 0;
  let musicClock = 0, musicStep = 0, runCredits = 0, resultShown = false, sectorFlash = 0;
  const fingers = new Map();
  const pad = typeof document !== "undefined" ? document.getElementById("tools") : null;
  const labels = ["Steer left", "Steer right", "Gas", "Drift"];
  const buttons = touch ? a.controls([["←", () => {}], ["→", () => {}], ["GAS", () => {}], ["DRIFT", () => {}]]) : [];
  const help = touch
    ? "Hold GAS and steer with ← and →. Hold DRIFT while turning to slide. Release GAS to slow."
    : "Hold ↑ or W for gas. Steer with ← → or A D. Hold Space to drift. Brake with ↓ or S. Chase your saved ghost and earn credits for upgrades.";

  // Original synthwave loop, scheduled only while the race is being updated.
  const MUSIC = [
    45, 57, 52, 57, 48, 60, 55, 60, 45, 57, 64, 57, 43, 55, 50, 55,
    45, 57, 52, 57, 41, 53, 48, 53, 43, 55, 50, 57, 45, 64, 69, 64
  ];
  const LEAD = [69, 0, 72, 0, 76, 0, 72, 0, 67, 0, 71, 0, 74, 0, 71, 0, 69, 0, 72, 0, 76, 0, 79, 0, 74, 0, 71, 0, 67, 0, 0, 0];
  function midi(note) { return 440 * 2 ** ((note - 69) / 12); }
  function updateMusic(elapsed) {
    if (!musicOn) return;
    musicClock += elapsed;
    const stepTime = 60 / 112 / 2;
    let guard = 0;
    while (musicClock >= stepTime && guard++ < 4) {
      musicClock -= stepTime;
      const bass = MUSIC[musicStep % MUSIC.length];
      const lead = LEAD[musicStep % LEAD.length];
      if (bass) a.tone(midi(bass - 12), stepTime * 1.45, "triangle", .045, midi(bass - 12));
      if (lead) a.tone(midi(lead), stepTime * .72, "square", .016, midi(lead));
      musicStep++;
    }
  }
  function setHeld() {
    if (!buttons.length) return;
    const held = new Set(fingers.values());
    for (let i = 0; i < buttons.length; i++) buttons[i].classList?.toggle("held", held.has(i));
  }
  for (let i = 0; i < buttons.length; i++) {
    const button = buttons[i];
    button.textContent = i === 0 ? "" : i === 1 ? "" : i === 2 ? "GAS" : "DRIFT";
    button.className = i === 0 ? "steer left" : i === 1 ? "steer right" : i === 2 ? "gas" : "drift";
    button.setAttribute("aria-label", labels[i]);
    button.addEventListener("touchstart", e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    button.addEventListener("contextmenu", e => e.preventDefault());
    button.addEventListener("pointerdown", e => {
      if (!a.playing || e.button !== 0) return;
      e.preventDefault();
      try { button.setPointerCapture(e.pointerId); } catch { /* Synthetic tests have no capture. */ }
      fingers.set(e.pointerId, i);
      setHeld();
    });
    button.addEventListener("pointermove", e => {
      if (!fingers.has(e.pointerId)) return;
      const over = buttons.indexOf(document.elementFromPoint(e.clientX, e.clientY));
      if (over < 0 || (over === 2) !== (i === 2) || (over === 3) !== (i === 3)) return;
      fingers.set(e.pointerId, over);
      setHeld();
    });
    for (const evt of ["pointerup", "pointercancel", "lostpointercapture"]) {
      button.addEventListener(evt, e => { fingers.delete(e.pointerId); setHeld(); });
    }
  }
  function clear() { fingers.clear(); setHeld(); }
  function readControls() {
    const held = new Set(fingers.values());
    const key = (...codes) => codes.some(code => a.keys && a.keys.has(code));
    const brake = key("ArrowDown", "KeyS");
    const gas = held.has(2) || key("ArrowUp", "KeyW");
    const drift = held.has(3) || key("Space");
    const turn = Number(held.has(1) || key("ArrowRight", "KeyD")) - Number(held.has(0) || key("ArrowLeft", "KeyA"));
    return { gas: gas && !brake, brake, drift, steer: turn };
  }

  function paintBackdrop(track, circuitIndex, density, marginX, marginY) {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((W + 2 * marginX) * density));
    canvas.height = Math.max(1, Math.round((H + 2 * marginY) * density));
    const gg = canvas.getContext("2d");
    const theme = themes[circuitIndex];
    const half = track.def.half;
    let seed = (9187 + circuitIndex * 7349) >>> 0;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    gg.scale(density, density);
    gg.translate(marginX, marginY);
    const bg = gg.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, theme.sky[0]); bg.addColorStop(0.48, theme.sky[1]); bg.addColorStop(1, theme.sky[2]);
    gg.fillStyle = bg;
    gg.fillRect(-marginX, -marginY, W + 2 * marginX, H + 2 * marginY);
    // Stars and a low neon sun.
    for (let i = 0; i < 140; i++) {
      const x = random() * (W + 2 * marginX) - marginX, y = random() * (H + 2 * marginY) - marginY;
      gg.globalAlpha = 0.15 + random() * 0.5;
      gg.fillStyle = i % 5 ? "#d9e8ff" : theme.glow2;
      gg.fillRect(x, y, 1.5 + random() * 1.5, 1.5 + random() * 1.5);
    }
    gg.globalAlpha = 1;
    const sx = circuitIndex === 1 ? 760 : 200, sy = 128;
    const sun = gg.createLinearGradient(0, sy - 100, 0, sy + 100);
    sun.addColorStop(0, theme.accent); sun.addColorStop(1, theme.glow);
    gg.fillStyle = sun; gg.beginPath(); gg.arc(sx, sy, circuitIndex === 2 ? 58 : 82, 0, tau); gg.fill();
    gg.globalAlpha = 0.18; gg.fillStyle = theme.accent;
    gg.beginPath(); gg.arc(sx, sy, circuitIndex === 2 ? 96 : 124, 0, tau); gg.fill(); gg.globalAlpha = 1;
    // Perspective grid and distant blocks.
    const ground = gg.createLinearGradient(0, 210, 0, H);
    ground.addColorStop(0, "rgba(0,0,0,0)"); ground.addColorStop(0.35, theme.ground[0]); ground.addColorStop(1, theme.ground[1]);
    gg.fillStyle = ground; gg.fillRect(-marginX, 200, W + 2 * marginX, H + marginY - 200);
    gg.strokeStyle = theme.glow + "26"; gg.lineWidth = 1.4;
    for (let i = 0; i < 15; i++) { const y = 300 + i * i * 1.55; gg.beginPath(); gg.moveTo(-marginX, y); gg.lineTo(W + marginX, y); gg.stroke(); }
    for (let i = -16; i <= 28; i++) {
      gg.beginPath(); gg.moveTo(W / 2 + i * 22, 250); gg.lineTo(W / 2 + i * 94, H + marginY); gg.stroke();
    }
    for (let i = 0; i < 46; i++) {
      const x = -marginX + random() * (W + 2 * marginX), w = 24 + random() * 68, h = 32 + random() * 135;
      const y = 315 - h + random() * 70;
      gg.fillStyle = theme.skyline[i % theme.skyline.length];
      gg.fillRect(x, y, w, h + 60);
      gg.fillStyle = random() < 0.45 ? theme.glow + "66" : theme.glow2 + "55";
      for (let wy = y + 9; wy < y + h; wy += 11) {
        for (let wx = x + 6; wx < x + w - 5; wx += 9) if (random() < 0.36) gg.fillRect(wx, wy, 3.5, 4.5);
      }
    }
    // Paint the road with layered neon edges.
    const path = new Path2D();
    for (const p of track.path) path.lineTo(p.x, p.y);
    path.closePath();
    gg.lineJoin = "round"; gg.lineCap = "round";
    const stroke = (width, color, dash = []) => { gg.strokeStyle = color; gg.lineWidth = width; gg.setLineDash(dash); gg.stroke(path); };
    gg.save();
    gg.shadowColor = theme.glow; gg.shadowBlur = 28;
    stroke(half * 2 + 14, theme.glow + "aa");
    gg.restore();
    stroke(half * 2 + 9, "#0b0c20");
    stroke(half * 2 + 5, theme.glow2, [17, 14]);
    stroke(half * 2, theme.road[0]);
    stroke(half * 2 - 10, theme.road[1]);
    stroke(half * 2 - 14, "rgba(255,255,255,.06)");
    stroke(half * 2 - 24, theme.road[0]);
    stroke(3, "rgba(255,255,255,.42)", [16, 22]);
    gg.setLineDash([]);
    // Kerb stripes on corners.
    for (let i = 0; i < track.count; i += 2) {
      const p = track.path[i], bend = angle(track.path[(i + 6) % track.count].dir - p.dir);
      if (Math.abs(bend) < 0.09) continue;
      for (const side of [-1, 1]) {
        gg.save(); gg.translate(p.x, p.y); gg.rotate(p.dir);
        gg.fillStyle = Math.floor(i / 2) % 2 ? "#fff6f9" : theme.glow;
        gg.fillRect(-5, side * (half - 1) - 3, 10, 6);
        gg.restore();
      }
    }
    // Checkpoints and start gantry.
    for (let k = 1; k < 4; k++) {
      const p = track.path[Math.floor(k * track.count / 4)];
      gg.save(); gg.translate(p.x, p.y); gg.rotate(p.dir);
      for (const side of [-1, 1]) {
        gg.fillStyle = "#09122a"; gg.fillRect(-13, side * (half + 12) - 6, 26, 12);
        gg.fillStyle = k % 2 ? theme.glow2 : theme.glow; gg.fillRect(-9, side * (half + 12) - 3, 18, 6);
        gg.fillStyle = theme.glow + "cc"; gg.fillRect(-2, side * half - 7, 4, 14);
      }
      gg.restore();
    }
    const first = track.path[0];
    gg.save(); gg.translate(first.x, first.y); gg.rotate(first.dir);
    const cell = (half * 2) / 12;
    for (let x = 0; x < 2; x++) for (let y = 0; y < 12; y++) {
      gg.fillStyle = (x + y) % 2 ? "#131633" : "#fff9ee";
      gg.fillRect((x - 1) * cell, -half + y * cell, cell + 0.4, cell + 0.4);
    }
    gg.fillStyle = "#0a0d21"; gg.fillRect(-58, -half - 18, 14, half * 2 + 36);
    gg.fillStyle = theme.glow2; gg.fillRect(-54, -half - 13, 6, 16); gg.fillRect(-54, half - 3, 6, 16);
    gg.fillStyle = theme.accent; gg.fillRect(-54, -40, 6, 80);
    gg.restore();
    // Roadside neon decorations placed away from the tarmac.
    const motifs = [];
    for (let i = 0; i < 74; i++) {
      const x = 45 + random() * (W - 90), y = 60 + random() * (H - 115);
      let nearest = 999;
      for (let j = 0; j < track.count; j += 7) nearest = Math.min(nearest, Math.hypot(track.path[j].x - x, track.path[j].y - y));
      if (nearest < half + 42) continue;
      motifs.push({ x, y, s: 0.65 + random() * 0.8, k: Math.floor(random() * 3) });
    }
    for (const m of motifs) {
      gg.save(); gg.translate(m.x, m.y); gg.scale(m.s, m.s);
      gg.fillStyle = "rgba(2,4,20,.42)"; gg.beginPath(); gg.ellipse(0, 12, 20, 9, 0, 0, tau); gg.fill();
      if (circuitIndex === 0) {
        gg.fillStyle = "#0b2030"; gg.beginPath(); gg.moveTo(-4, 8); gg.quadraticCurveTo(4, -36, 16, -62); gg.quadraticCurveTo(-2, -42, -8, 8); gg.fill();
        for (let q = 0; q < 5; q++) {
          gg.rotate((tau / 5) * 1.15 + 0.2); gg.fillStyle = q % 2 ? theme.glow : theme.glow2;
          gg.beginPath(); gg.moveTo(0, -3); gg.quadraticCurveTo(14, -24, 38, -17); gg.quadraticCurveTo(20, -14, 7, -1); gg.fill();
        }
      } else if (circuitIndex === 1) {
        gg.fillStyle = "#2a1638"; gg.beginPath(); gg.moveTo(-17, 12); gg.lineTo(-10, -20); gg.lineTo(-1, -39); gg.lineTo(9, -18); gg.lineTo(19, 12); gg.closePath(); gg.fill();
        gg.fillStyle = theme.glow; gg.beginPath(); gg.moveTo(-10, -20); gg.lineTo(-1, -39); gg.lineTo(2, -15); gg.closePath(); gg.fill();
      } else {
        gg.fillStyle = "#e8fbffcc"; gg.beginPath(); gg.moveTo(0, -44); gg.lineTo(16, -4); gg.lineTo(5, 13); gg.lineTo(-10, 11); gg.lineTo(-17, -6); gg.closePath(); gg.fill();
        gg.fillStyle = theme.glow; gg.beginPath(); gg.moveTo(0, -44); gg.lineTo(6, -7); gg.lineTo(-2, 12); gg.lineTo(-13, -3); gg.closePath(); gg.fill();
        gg.fillStyle = "#ffffffaa"; gg.beginPath(); gg.moveTo(0, -44); gg.lineTo(6, -7); gg.lineTo(1, -18); gg.closePath(); gg.fill();
      }
      gg.restore();
    }
    return { canvas, marginX, marginY, density };
  }

  function layout() {
    if (pad) pad.classList.remove("beside");
    const padH = touch && a.playing ? clamp(a.h * 0.125, 54, 76) : 0;
    const width = Math.max(1, a.w);
    const height = Math.max(1, a.h - padH);
    const portrait = height > width * 1.06;
    const scale = Math.min((portrait ? height : width) / W, (portrait ? width : height) / H);
    const areaW = portrait ? height : width, areaH = portrait ? width : height;
    const mx = clamp(Math.ceil(Math.max(0, (areaW / scale - W) / 2)) + 2, 2, 760);
    const my = clamp(Math.ceil(Math.max(0, (areaH / scale - H) / 2)) + 2, 2, 460);
    Object.assign(camera, { x: width / 2, y: height / 2, scale, portrait, padH, marginX: mx, marginY: my });
    if (!track) return;
    const density = clamp(Math.ceil(2 * scale * (a.canvas ? a.canvas.width / Math.max(1, a.w) : 1) * 2) / 4, 0.75, 2);
    const key = [currentCircuit, density, mx, my].join(":");
    if (key !== backdropKey) {
      backdropKey = key;
      backdrop = paintBackdrop(track, currentCircuit, density, mx, my);
    }
  }

  function menu() {
    track = tracks[currentCircuit];
    car = createCar(track);
    oldBest = records[currentCircuit];
    clock = 0; finishDelay = 0; skidMarks = []; smoke = []; resultShown = false;
    layout();
    a.stats("Time trial", credits + " cr", records.filter(Boolean).length + "/3 tracks");
    const choices = [];
    circuits.forEach((def, i) => {
      const lap = records[i];
      const detail = lap ? medalFor(def, lap.ticks * TICK) + " · " + (lap.ticks * TICK).toFixed(2) + " s" : def.difficulty;
      choices.push([def.name + "  ·  " + detail, () => start(i), "course"]);
    });
    choices.push(["Upgrades", upgradesMenu, "wide"]);
    choices.push(["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound?.(); menu(); }]);
    choices.push(["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("music", musicOn); menu(); }]);
    a.show("Neon Drift Championship", "Time trial  /  Chase the ghost", help, choices);
  }
  function upgradesMenu() {
    const choices = upgradesInfo.map(item => {
      const lv = upgrades[item.id];
      const cost = upgradeCosts[lv];
      const label = lv >= 3 ? item.name + " · MAX" : item.name + " · Lv " + lv + "/3 · " + cost + " cr";
      const canBuy = lv < 3 && credits >= cost;
      return [label, canBuy ? () => buyUpgrade(item.id) : null, "upgrade"];
    });
    choices.push(["Back", menu, "wide"]);
    a.show("Upgrade Garage", credits + " credits  ·  " + (upgrades.engine + upgrades.grip + upgrades.turbo) + "/9 installed",
      "Engine adds top speed. Handling sharpens steering and grip. The turbo kit adds drive out of drifts and a credit bonus. Earn credits by finishing laps.", choices, "upgrades");
  }
  function buyUpgrade(id) {
    const lv = upgrades[id];
    const cost = upgradeCosts[lv];
    if (lv >= 3 || credits < cost) return;
    credits -= cost;
    upgrades = { ...upgrades, [id]: lv + 1 };
    a.save("credits", credits);
    a.save("upgrades", upgrades);
    a.tone(480, .12, "triangle", .09, 720);
    a.tone(720, .16, "sine", .08, 960, .08);
    upgradesMenu();
  }
  function start(index = currentCircuit) {
    currentCircuit = clamp(Number(index) || 0, 0, circuits.length - 1);
    a.save("last-circuit", currentCircuit);
    track = tracks[currentCircuit];
    car = createCar(track);
    oldBest = records[currentCircuit];
    clock = 0; finishDelay = 0; message = ""; messageTime = 0; sectorFlash = 0;
    skidMarks = []; smoke = []; rpmClock = 0; engineToneClock = 0; musicClock = 0; musicStep = 0;
    runCredits = 0; resultShown = false; backdropKey = "";
    a.play();
    layout();
    a.announce(circuits[currentCircuit].name + ". " + help);
    a.tone(392, .11, "triangle", .08, 587);
    a.tone(587, .18, "triangle", .08, 784, .1);
  }
  function finishLap() {
    if (resultShown) return;
    resultShown = true;
    const def = circuits[currentCircuit];
    const seconds = car.ticks * TICK;
    const rank = medalFor(def, seconds);
    const record = !oldBest || car.ticks < oldBest.ticks;
    if (record) {
      const lap = { ticks: car.ticks, trace: car.trace, at: Date.now() };
      if (validLap(lap)) {
        records[currentCircuit] = lap;
        oldBest = lap;
        a.save("best-" + currentCircuit, lap);
      }
    }
    runCredits = rewardFor(def, car, upgrades);
    credits += runCredits;
    a.save("credits", credits);
    a.postAchievement?.("neon-drift-finish");
    const info = (record ? "New personal best! " : "Best " + (oldBest.ticks * TICK).toFixed(2) + " s. ")
      + "+" + runCredits + " credits · " + Math.round(car.driftScore) + " drift pts · "
      + car.resets + (car.resets === 1 ? " reset" : " resets") + ".";
    a.show(rank + " · " + seconds.toFixed(2) + " s", def.name + (record ? "  /  Personal best" : ""), info,
      [["Race again", () => start(currentCircuit)], ["Next circuit", () => start((currentCircuit + 1) % circuits.length)],
        ["Upgrades", upgradesMenu], ["Menu", menu]], "result");
    [440, 554, 659, 880].forEach((hz, i) => a.tone(hz, .25, "triangle", .11, hz, i * .085));
  }
  function update(elapsed) {
    if (!car || !track) return;
    const dtE = clamp(elapsed, 0, 0.1);
    messageTime = Math.max(0, messageTime - dtE);
    sectorFlash = Math.max(0, sectorFlash - dtE);
    if (car.done) {
      finishDelay -= dtE;
      if (finishDelay <= 0) finishLap();
      return;
    }
    const input = readControls();
    clock += dtE;
    updateMusic(dtE);
    let guard = 0;
    const beforeSector = car.sector;
    while (clock >= TICK && guard++ < 20 && !car.done) {
      clock -= TICK;
      const prevHeading = car.heading;
      stepCar(track, car, input, upgrades, TICK);
      // Collect skid marks and drift smoke from the real physics step.
      if (!a.reduceMotion && car.speed > 30 && (car.drifting || car.braking) && Math.abs(car.offset) < circuits[currentCircuit].half) {
        skidMarks.push({ x: car.x, y: car.y, h: prevHeading, drift: car.drifting, t: car.ticks });
      }
      if (!a.reduceMotion && car.drifting && (a.particleRate ?? 1) > 0 && car.ticks % 4 === 0) {
        smoke.push({ x: car.x, y: car.y, vx: -car.vx * .12 + Math.sin(car.ticks) * 9, vy: -car.vy * .12 + Math.cos(car.ticks * .7) * 9, r: 5, life: .55 });
      }
    }
    while (skidMarks.length > 150) skidMarks.shift();
    while (skidMarks.length && car.ticks - skidMarks[0].t > 420) skidMarks.shift();
    for (let i = smoke.length - 1; i >= 0; i--) {
      const p = smoke[i]; p.life -= dtE; p.x += p.vx * dtE; p.y += p.vy * dtE; p.r += 22 * dtE;
      if (p.life <= 0) smoke.splice(i, 1);
    }
    if (car.sector > beforeSector && car.sector < 4) {
      sectorFlash = .8; message = "Sector " + car.sector + " / 4  ·  " + (car.ticks * TICK).toFixed(2) + " s"; messageTime = .9;
      a.tone(520 + car.sector * 80, .1, "sine", .07);
    }
    if (car.done) {
      finishDelay = .62;
      a.tone(880, .22, "triangle", .12, 1318);
      a.announce("Lap complete in " + (car.ticks * TICK).toFixed(2) + " seconds, " + medalFor(circuits[currentCircuit], car.ticks * TICK) + " medal.");
    }
    if (car.resets > 0 && car.cooldown > 0.62) {
      message = "Back on the grid line"; messageTime = .7;
      a.tone(160, .16, "triangle", .08, 70);
    }
    const speed = car.speed;
    if (speed > 8 && (engineToneClock -= dtE) <= 0) {
      const hz = 42 + speed * .95;
      a.tone(hz, .12, "sawtooth", .022, hz * 1.03);
      engineToneClock = .11;
    }
    a.stats(car.done ? "Finish" : circuits[currentCircuit].name, (car.ticks * TICK).toFixed(2) + " s",
      oldBest ? "PB " + (oldBest.ticks * TICK).toFixed(2) + " s" : "Gold " + circuits[currentCircuit].medals[0] + " s");
  }

  function roundBox(g, x, y, w, h, r, fill, stroke, lw = 1) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function polygon(g, pts, fill) {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath(); g.fillStyle = fill; g.fill();
  }
  function drawCarShape(g, carState, ghost = false) {
    const theme = themes[currentCircuit];
    g.save();
    g.translate(carState.x, carState.y);
    g.rotate(carState.heading);
    g.scale(1.08, 1.08);
    if (ghost) {
      g.globalAlpha = .48;
      roundBox(g, -23, -12, 46, 24, 8, "#55f7ff", "#d8ffff", 2);
      polygon(g, [[-9, -8], [4, -8], [11, 0], [4, 8], [-9, 8], [-14, 0]], "#c9ffff");
      polygon(g, [[19, -5], [24, 0], [19, 5]], "#55f7ff");
      g.restore();
      return;
    }
    // Shadow and headlight fans.
    roundBox(g, -22, -13, 48, 27, 9, "rgba(0,0,0,.42)");
    if (!a.reduceMotion) {
      for (const side of [-1, 1]) {
        const beam = g.createLinearGradient(22, 0, 92, 0);
        beam.addColorStop(0, "rgba(255,246,170,.5)"); beam.addColorStop(1, "rgba(255,246,170,0)");
        polygon(g, [[22, side * 6], [94, side * 30], [84, side * 2], [30, side * 1]], beam);
      }
    }
    // Wheels.
    for (const x of [-16, 12]) for (const y of [-14, 9]) roundBox(g, x, y, 10, 6, 2, "#060816");
    // Low wedge body.
    roundBox(g, -24, -11, 47, 22, 7, "#0d1029");
    const body = g.createLinearGradient(-24, -12, 24, 14);
    body.addColorStop(0, "#ff4fa8"); body.addColorStop(.55, theme.glow); body.addColorStop(1, "#ff9b45");
    roundBox(g, -23, -10, 45, 20, 6, body, "#ffd7f6", 1.2);
    // Side intakes and racing stripe.
    roundBox(g, -22, -10, 42, 3, 1.5, "#ffe9ffcc");
    roundBox(g, -22, 7, 42, 3, 1.5, "#37144488");
    roundBox(g, -12, -8, 24, 3, 1, "#fff6d8");
    // Glass canopy.
    polygon(g, [[-11, -7], [3, -8], [12, -4], [12, 4], [3, 8], [-11, 7], [-16, 0]], "#0d213c");
    polygon(g, [[-8, -6], [2, -6], [7, -3], [-9, 1]], "#56d8ff");
    polygon(g, [[-8, 6], [2, 6], [8, 3], [-5, 2]], "#1c5b83");
    // Rear wing and lights.
    roundBox(g, -27, -14, 5, 28, 2, "#10152d");
    roundBox(g, -29, -13, 2, 26, 1, theme.glow2);
    roundBox(g, -24, -8, 3, 5, 1, "#fffbcf");
    roundBox(g, -24, 3, 3, 5, 1, "#fffbcf");
    roundBox(g, -24, -8, 3, 5, 1, carState.braking ? "#ff2e4d" : "#ffd36b");
    roundBox(g, -24, 3, 3, 5, 1, carState.braking ? "#ff2e4d" : "#ffd36b");
    // Number badge.
    roundBox(g, -5, -3, 9, 6, 1.5, "#0e1530");
    roundBox(g, -3, -2, 5, 4, 1, theme.accent);
    g.restore();
  }

  function draw(time) {
    if (!camera.scale) layout();
    const theme = themes[currentCircuit];
    c.fillStyle = theme.sky[0];
    c.fillRect(0, 0, a.w, a.h);
    if (!track) return;
    if (!backdrop) {
      const key = [currentCircuit, camera.portrait ? 1 : 0, Math.round(camera.scale * 100)].join(":");
      if (key !== backdropKey) { backdropKey = key; backdrop = paintBackdrop(track, currentCircuit, 1, camera.marginX, camera.marginY); }
    }
    c.save();
    c.translate(camera.x, camera.y);
    if (camera.portrait) c.rotate(-Math.PI / 2);
    c.scale(camera.scale, camera.scale);
    c.translate(-W / 2, -H / 2);
    if (backdrop?.canvas) {
      c.drawImage(backdrop.canvas, -backdrop.marginX, -backdrop.marginY, W + 2 * backdrop.marginX, H + 2 * backdrop.marginY);
    } else {
      c.fillStyle = theme.ground[0]; c.fillRect(-200, -200, W + 400, H + 400);
    }
    // Skid marks and tyre smoke.
    for (const s of skidMarks) {
      const age = car ? clamp((car.ticks - s.t) / 420, 0, 1) : 1;
      c.save(); c.translate(s.x, s.y); c.rotate(s.h);
      c.globalAlpha = (1 - age) * (s.drift ? .55 : .3);
      for (const y of [-10, 9]) { c.fillStyle = s.drift ? "#f7d7ff" : "#11142f"; c.fillRect(-8, y - 1, 10, 2); }
      c.restore();
    }
    if (!a.reduceMotion) for (const p of smoke) {
      c.globalAlpha = Math.max(0, p.life / .55) * .32;
      c.fillStyle = "#ffcef4"; c.beginPath(); c.arc(p.x, p.y, p.r, 0, tau); c.fill();
    }
    c.globalAlpha = 1;
    // Saved ghost from an earlier best lap.
    const ghost = oldBest && car && !car.done ? ghostAt(oldBest, car.ticks) : null;
    if (ghost && car && car.ticks > 0) drawCarShape(c, ghost, true);
    if (car) {
      if (car.cooldown > 0) {
        c.beginPath(); c.arc(car.x, car.y, clamp(17 / camera.scale, 28, 44), 0, tau);
        c.strokeStyle = "#fff2a8"; c.lineWidth = clamp(2 / camera.scale, 2, 5); c.stroke();
      }
      drawCarShape(c, car, false);
    }
    c.restore();
    if (!a.playing || !car) return;
    // In-world style banners and top-of-track messages.
    const bannerY = Math.max(58, camera.padH ? (camera.y - 24) : camera.y - 24);
    if (!car.ticks) {
      banner(touch ? "Hold GAS and steer · DRIFT to slide" : "↑ gas  ·  ← → steer  ·  Space drift", bannerY, theme.accent);
    } else if (car.done) {
      banner("LAP COMPLETE  ·  " + (car.ticks * TICK).toFixed(2) + " s", bannerY, theme.accent);
    } else if (messageTime > 0) {
      banner(message, bannerY, theme.glow2);
    } else if (car.drifting) {
      banner("DRIFT  +" + Math.round(car.driftScore) + "   x" + (1 + Math.min(3, Math.floor(car.driftTime * 2))) + ".0", bannerY, theme.glow);
    } else if (car.offroad) {
      banner("OFF TRACK  ·  ease back to the neon line", bannerY, "#ffb16e");
    }
  }
  function banner(text, y, color) {
    c.font = "800 " + clamp(a.w / 34, 11, 17) + "px system-ui,sans-serif";
    const width = Math.min(a.w - 18, c.measureText(text).width + 32);
    roundBox(c, camera.x - width / 2, y - 19, width, 38, 13, "rgba(5,8,28,.86)", color + "aa", 1.4);
    c.fillStyle = color; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(text, camera.x, y + 1, width - 16);
  }
  function snapshot() {
    return {
      circuit: currentCircuit, credits, upgrades: { ...upgrades }, records: records.map(lap => lap ? { ticks: lap.ticks, samples: lap.trace.length / 3 } : null),
      car: car ? { x: car.x, y: car.y, heading: car.heading, speed: car.speed, ticks: car.ticks, sector: car.sector, done: car.done, resets: car.resets, driftScore: car.driftScore, progress: car.progress, trace: car.trace.length / 3, index: car.index } : null,
      target: car && track ? (() => { const p = track.path[(car.index + 20) % track.count]; return { x: p.x, y: p.y }; })() : null,
      musicOn, resultShown, runCredits
    };
  }
  a.run({ help, menu, start, update, draw, resize: layout, resume: layout, clear, down() {}, move() {}, up() {}, snapshot });
})();
