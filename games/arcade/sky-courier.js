// Sky Courier. Side-view cargo flight with fixed-step wind, fuel, terrain
// hazards and runway landings. Contracts are hand-tuned finite courses, so
// every route can be learned, replayed for three stars and verified in tests.
(() => {
  "use strict";
  const W = 1000, H = 600, GROUND = 500, TICK = 1 / 120, tau = Math.PI * 2;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const CONTRACTS = [
    {
      name: "Dewdrop Post", cargo: "Morning letters", theme: 0, width: 1500, fuel: 100, speed: 102, fuelRate: 1.8,
      runway: { x: 1200, width: 240 },
      obstacles: [{ type: "hill", x: 500, w: 160, h: 82 }, { type: "tower", x: 845, w: 38, h: 105 }],
      winds: [{ x: 1030, w: 220, force: -15, label: "Gentle lift" }],
      cans: [{ x: 690, y: 372, value: 20 }]
    },
    {
      name: "Harbor Ledger", cargo: "Port ledgers", theme: 1, width: 1700, fuel: 96, speed: 105, fuelRate: 1.95,
      runway: { x: 1380, width: 220 },
      obstacles: [{ type: "tower", x: 470, w: 42, h: 112 }, { type: "hill", x: 760, w: 175, h: 108 }, { type: "tower", x: 1090, w: 40, h: 132 }],
      winds: [{ x: 860, w: 210, force: 20, label: "Downdraft" }, { x: 1120, w: 180, force: -28, label: "Harbor lift" }],
      cans: [{ x: 650, y: 326, value: 22 }, { x: 1050, y: 294, value: 22 }]
    },
    {
      name: "Mesa Dispatch", cargo: "Clinic supplies", theme: 2, width: 1850, fuel: 92, speed: 108, fuelRate: 2.0,
      runway: { x: 1510, width: 200 },
      obstacles: [{ type: "mesa", x: 470, w: 180, h: 96 }, { type: "tower", x: 830, w: 44, h: 142 }, { type: "hill", x: 1090, w: 155, h: 118 }],
      winds: [{ x: 720, w: 180, force: 30, label: "Dust downdraft" }, { x: 1210, w: 180, force: -34, label: "Ridge lift" }],
      cans: [{ x: 735, y: 292, value: 24 }, { x: 1170, y: 328, value: 24 }]
    },
    {
      name: "Pine Ridge Run", cargo: "Ranger post", theme: 3, width: 1950, fuel: 88, speed: 110, fuelRate: 2.05,
      runway: { x: 1600, width: 180 },
      obstacles: [{ type: "mountain", x: 430, w: 190, h: 158 }, { type: "mountain", x: 860, w: 158, h: 130 }, { type: "mountain", x: 1250, w: 150, h: 154 }],
      winds: [{ x: 680, w: 190, force: -30, label: "Pine lift" }, { x: 1070, w: 170, force: 34, label: "Cold downdraft" }],
      cans: [{ x: 675, y: 258, value: 24 }, { x: 1080, y: 280, value: 24 }]
    },
    {
      name: "Saltwind Express", cargo: "Glass and tools", theme: 4, width: 2100, fuel: 84, speed: 112, fuelRate: 2.08,
      runway: { x: 1740, width: 165 },
      obstacles: [{ type: "spire", x: 460, w: 44, h: 150 }, { type: "mesa", x: 900, w: 170, h: 122 }, { type: "mountain", x: 1290, w: 165, h: 172 }],
      winds: [{ x: 600, w: 170, force: 40, label: "Salt gust down" }, { x: 980, w: 170, force: -40, label: "Salt gust up" }, { x: 1440, w: 170, force: 28, label: "Crosswind down" }],
      cans: [{ x: 760, y: 244, value: 24 }, { x: 1200, y: 240, value: 24 }, { x: 1490, y: 304, value: 24 }]
    },
    {
      name: "Glacier Mail", cargo: "Winter parcels", theme: 5, width: 2200, fuel: 80, speed: 114, fuelRate: 2.12,
      runway: { x: 1830, width: 150 },
      obstacles: [{ type: "spire", x: 430, w: 46, h: 182 }, { type: "spire", x: 790, w: 48, h: 204 }, { type: "spire", x: 1150, w: 46, h: 166 }, { type: "spire", x: 1485, w: 48, h: 190 }],
      winds: [{ x: 620, w: 170, force: -34, label: "Ice lift" }, { x: 990, w: 160, force: 38, label: "Glacier downdraft" }, { x: 1370, w: 170, force: -28, label: "Valley lift" }],
      cans: [{ x: 700, y: 204, value: 25 }, { x: 1090, y: 202, value: 25 }, { x: 1420, y: 234, value: 25 }]
    },
    {
      name: "Canyon Relay", cargo: "Relay parts", theme: 6, width: 2350, fuel: 76, speed: 116, fuelRate: 2.18,
      runway: { x: 1970, width: 138 },
      obstacles: [{ type: "mesa", x: 420, w: 185, h: 186 }, { type: "spire", x: 750, w: 48, h: 160 }, { type: "mountain", x: 1040, w: 170, h: 194 }, { type: "mesa", x: 1390, w: 170, h: 168 }, { type: "spire", x: 1660, w: 44, h: 145 }],
      winds: [{ x: 600, w: 150, force: 34, label: "Canyon sink" }, { x: 930, w: 170, force: -38, label: "Hot updraft" }, { x: 1240, w: 190, force: 30, label: "Ridge sink" }, { x: 1630, w: 150, force: -26, label: "Canyon lift" }],
      cans: [{ x: 790, y: 188, value: 25 }, { x: 1225, y: 180, value: 25 }, { x: 1590, y: 226, value: 25 }]
    },
    {
      name: "Thunderhead Rush", cargo: "Storm sensors", theme: 7, width: 2450, fuel: 72, speed: 118, fuelRate: 2.22,
      runway: { x: 2070, width: 120 },
      obstacles: [{ type: "spire", x: 410, w: 46, h: 176 }, { type: "tower", x: 690, w: 44, h: 206 }, { type: "mountain", x: 990, w: 160, h: 214 }, { type: "spire", x: 1310, w: 46, h: 188 }, { type: "mesa", x: 1600, w: 165, h: 172 }],
      winds: [{ x: 560, w: 160, force: 46, label: "Squall down" }, { x: 880, w: 160, force: -44, label: "Squall up" }, { x: 1190, w: 170, force: 42, label: "Storm sink" }, { x: 1510, w: 170, force: 38, label: "Headwind sink" }],
      cans: [{ x: 760, y: 184, value: 25 }, { x: 1160, y: 176, value: 25 }, { x: 1500, y: 180, value: 25 }, { x: 1800, y: 244, value: 25 }]
    },
    {
      name: "Skyline Finale", cargo: "Festival beacon", theme: 8, width: 2600, fuel: 72, speed: 122, fuelRate: 2.25,
      runway: { x: 2200, width: 106 },
      obstacles: [{ type: "tower", x: 400, w: 42, h: 190 }, { type: "mountain", x: 650, w: 155, h: 224 }, { type: "spire", x: 980, w: 46, h: 202 }, { type: "mesa", x: 1310, w: 165, h: 188 }, { type: "spire", x: 1620, w: 44, h: 194 }, { type: "tower", x: 1900, w: 40, h: 150 }],
      winds: [{ x: 470, w: 150, force: -44, label: "Tower lift" }, { x: 810, w: 150, force: 48, label: "Ridge sink" }, { x: 1130, w: 160, force: -45, label: "Sky lift" }, { x: 1460, w: 160, force: 48, label: "Mesa sink" }, { x: 1840, w: 170, force: 34, label: "Final descent wind" }],
      cans: [{ x: 720, y: 164, value: 25 }, { x: 1220, y: 154, value: 25 }, { x: 1600, y: 166, value: 25 }]
    }
  ];
  const PALETTES = [
    { sky: ["#22335f", "#e68578", "#ffe0a6"], far: ["#6f5f86", "#4e4d76"], ground: ["#3f7f54", "#1b4639"], runway: "#3f405b", accent: "#ffb23e", cloud: "#ffe4d4", text: "#fff5e8" },
    { sky: ["#278edc", "#8bd7f5", "#e4f9ff"], far: ["#4d8fae", "#356986"], ground: ["#3a9463", "#1f5c48"], runway: "#38435b", accent: "#ffd04a", cloud: "#ffffff", text: "#f3fbff" },
    { sky: ["#432454", "#c95754", "#ffd07a"], far: ["#7d3f5e", "#552c4a"], ground: ["#a6543f", "#5c2939"], runway: "#39354a", accent: "#ffe26a", cloud: "#ffd9bf", text: "#fff3e2" },
    { sky: ["#3d84c5", "#9bcfe9", "#ecf8ff"], far: ["#587c9b", "#3d5c7b"], ground: ["#2f6d58", "#173f3e"], runway: "#354353", accent: "#ff775c", cloud: "#ffffff", text: "#f3fcff" },
    { sky: ["#3a8cc4", "#c6d9cb", "#fff0c4"], far: ["#a17e6d", "#765b5b"], ground: ["#c5a66d", "#806246"], runway: "#454356", accent: "#ff9b3d", cloud: "#fff8e8", text: "#fffaf0" },
    { sky: ["#1b537f", "#79c2e9", "#def5ff"], far: ["#7aa6c4", "#557b9e"], ground: ["#d9eef7", "#8eb5ca"], runway: "#3e4b62", accent: "#ff5e63", cloud: "#ffffff", text: "#f6fdff" },
    { sky: ["#a94a45", "#ee9e60", "#ffe1a4"], far: ["#9a4c4c", "#6b303b"], ground: ["#cb7447", "#7e3c39"], runway: "#40394b", accent: "#69f1ff", cloud: "#ffe0bc", text: "#fff5e4" },
    { sky: ["#18223a", "#3e506f", "#7e8da0"], far: ["#3a4767", "#252f4e"], ground: ["#3f5363", "#202c40"], runway: "#252e46", accent: "#ffe15a", cloud: "#aab8ca", text: "#f2f7ff" },
    { sky: ["#11163d", "#583778", "#f18a72"], far: ["#352b67", "#211e4a"], ground: ["#164954", "#0a2838"], runway: "#292a4b", accent: "#ffd65c", cloud: "#ffcfbd", text: "#fff7eb" }
  ];
  const OBSTACLE_NAMES = { hill: "hill", mountain: "mountain ridge", mesa: "mesa", spire: "rock spire", tower: "tower" };

  function cleanProgress(raw) {
    const out = { unlocked: 1, stars: Array(CONTRACTS.length).fill(0), bestScore: Array(CONTRACTS.length).fill(0), bestTime: Array(CONTRACTS.length).fill(0), deliveries: 0 };
    if (!raw || typeof raw !== "object") return out;
    out.unlocked = clamp(Math.floor(Number(raw.unlocked) || 1), 1, CONTRACTS.length);
    for (let i = 0; i < CONTRACTS.length; i++) {
      out.stars[i] = clamp(Math.floor(Number(raw.stars?.[i]) || 0), 0, 3);
      out.bestScore[i] = Math.max(0, Math.floor(Number(raw.bestScore?.[i]) || 0));
      const time = Number(raw.bestTime?.[i]) || 0;
      out.bestTime[i] = Number.isFinite(time) && time > 0 ? Math.round(time * 100) / 100 : 0;
    }
    out.deliveries = Math.max(0, Math.floor(Number(raw.deliveries) || 0));
    return out;
  }
  function windAt(def, x, time = 0) {
    let force = 0;
    for (const zone of def.winds || []) {
      if (x >= zone.x && x <= zone.x + zone.w) {
        force += zone.force * (1 + 0.14 * Math.sin(time * 1.8 + zone.x * 0.011));
      }
    }
    return force;
  }
  function createPlane(def) {
    return {
      x: 62, y: 446, vy: -12, fuel: def.fuel, time: 0, landed: false, crashed: false,
      failure: "", touchdown: 0, stars: 0, score: 0, collected: [], wind: 0, boost: 0
    };
  }
  function runwayStars(plane, fuel) {
    const touchdown = Math.max(0, plane.touchdown);
    if (touchdown <= 32 && fuel >= 18) return 3;
    if (touchdown <= 58) return 2;
    return 1;
  }
  function scoreFor(plane, fuel) {
    return Math.round(clamp(100 - Math.max(0, plane.touchdown) * 1.05 + fuel * 0.22, 0, 100));
  }
  function fail(plane, reason) {
    if (plane.landed || plane.crashed) return plane;
    plane.crashed = true;
    plane.failure = reason;
    plane.vy = Math.max(plane.vy, 20);
    return plane;
  }
  function stepPlane(def, plane, input, dt = TICK) {
    if (plane.landed || plane.crashed) return plane;
    plane.time += dt;
    const climb = Boolean(input && input.climb), dive = Boolean(input && input.dive);
    const wind = windAt(def, plane.x, plane.time);
    plane.wind = wind;
    const burning = (def.fuelRate || 2) + (climb ? 1.1 : 0) + (dive ? 0.22 : 0);
    plane.fuel = Math.max(0, plane.fuel - burning * dt);
    const empty = plane.fuel <= 0;
    let thrust = 11 + wind;
    if (empty) thrust += 88;
    else if (climb && !dive) thrust -= 196;
    else if (dive && !climb) thrust += 158;
    plane.vy += thrust * dt;
    const damping = empty ? 1.1 : climb || dive ? 0.72 : 1.62;
    plane.vy *= Math.exp(-damping * dt);
    plane.vy = clamp(plane.vy, -98, 122);
    const prevX = plane.x, prevY = plane.y;
    plane.x += def.speed * dt;
    plane.y += plane.vy * dt;
    if (plane.y < 24) { plane.y = 24; if (plane.vy < 0) plane.vy = 0; }
    // Fuel cans are collected by proximity.
    for (let i = 0; i < (def.cans || []).length; i++) {
      const can = def.cans[i];
      if (plane.collected.includes(i)) continue;
      if (Math.hypot(plane.x - can.x, plane.y - can.y) < 42) {
        plane.collected.push(i);
        plane.fuel = Math.min(100, plane.fuel + (can.value || 24));
        plane.boost = 1;
      }
    }
    // Solid obstacles stand on the ground.
    const left = plane.x - 18, right = plane.x + 18, top = plane.y - 8, bottom = plane.y + 8;
    for (const o of def.obstacles || []) {
      if (right > o.x + 3 && left < o.x + o.w - 3 && bottom > GROUND - o.h + 2 && top < GROUND - 2) {
        fail(plane, "Struck a " + (OBSTACLE_NAMES[o.type] || "hazard") + " near " + Math.round(o.x) + " m");
        plane.x = prevX; plane.y = prevY;
        return plane;
      }
    }
    // Touchdown and landing checks.
    const gearY = plane.y + 11;
    if (gearY >= GROUND) {
      const rw = def.runway;
      if (plane.x >= rw.x + 7 && plane.x <= rw.x + rw.width - 7) {
        const impact = plane.vy;
        if (impact > 84) {
          fail(plane, "Hard landing · touchdown was " + Math.round(impact) + " m/s. Flare before touching the strip.");
          plane.y = GROUND - 11;
          return plane;
        }
        plane.y = GROUND - 11;
        plane.vy = 0;
        plane.touchdown = Math.max(0, impact);
        plane.landed = true;
        plane.stars = runwayStars(plane, plane.fuel);
        plane.score = scoreFor(plane, plane.fuel);
        return plane;
      }
      plane.y = GROUND - 11;
      if (plane.x < 220) {
        // Departure strip grace: a gentle bounce back into the air.
        plane.y = GROUND - 45;
        plane.vy = -38;
      } else {
        fail(plane, "Ground strike outside the landing strip");
      }
      return plane;
    }
    const rw = def.runway;
    if (plane.x > rw.x + rw.width + 34) {
      fail(plane, "Overshot the landing strip. Start your descent earlier.");
      return plane;
    }
    if (plane.x > def.width - 12) {
      fail(plane, "Flew past the delivery zone");
    }
    return plane;
  }
  function landableRoute(def) {
    // Deterministic flight plan used by tests and previews: stay above the
    // tallest hazard that is close ahead, then follow a low landing slope.
    const plane = createPlane(def);
    const rw = def.runway;
    const center = rw.x + rw.width * 0.42;
    const lastObstacle = Math.max(0, ...(def.obstacles || []).map(o => o.x + o.w));
    const approachStart = lastObstacle + 16;
    let guard = 0;
    while (!plane.landed && !plane.crashed && guard++ < 120 * 90) {
      const input = { climb: false, dive: false };
      if (plane.x < approachStart) {
        let targetY = plane.y, found = false;
        for (const o of def.obstacles || []) {
          if (o.x + o.w > plane.x - 20 && o.x < plane.x + 420) {
            const top = GROUND - o.h - 56;
            targetY = found ? Math.min(targetY, top) : top;
            found = true;
          }
        }
        targetY = Math.max(42, targetY);
        if (plane.y > targetY + 5) input.climb = true;
        else if (plane.y < targetY - 5) input.dive = true;
      } else {
        const dist = center - plane.x;
        const targetY = Math.max(60, GROUND - 11 - Math.max(0, dist) * 0.2);
        const desiredVy = clamp((targetY - plane.y) * 3.2 + 0.2 * def.speed, -95, 115);
        if (plane.vy > desiredVy + 7) input.climb = true;
        else if (plane.vy < desiredVy - 7) input.dive = true;
      }
      stepPlane(def, plane, input);
    }
    return plane;
  }
  if (typeof module === "object" && module.exports) {
    module.exports = { W, H, GROUND, TICK, CONTRACTS, PALETTES, cleanProgress, windAt, createPlane, stepPlane, runwayStars, scoreFor, landableRoute };
    return;
  }

  const a = createArcade("sky-courier", "Sky Courier");
  const c = a.ctx;
  const touch = Boolean(a.touch);
  const help = touch
    ? "Hold CLIMB or DIVE to steer the plane. Fly over hazards, collect fuel cans, then touch down gently on the orange landing strip."
    : "Hold ↑ or W to climb, ↓ or S to dive. Fly over hazards, collect fuel cans and land gently on the orange strip. Watch your fuel.";
  let progress = cleanProgress(a.read("progress", null));
  let currentContract = clamp(Math.floor(Number(a.read("last-contract", progress.unlocked - 1)) || 0), 0, progress.unlocked - 1);
  let musicOn = a.read("music", true) !== false;
  let def = CONTRACTS[currentContract], plane = createPlane(def);
  let clock = 0, resultShown = false, resultDelay = 0, runMode = "menu", failReason = "";
  let camera = {}, scene = null, musicClock = 0, musicStep = 0, engineClock = 0;
  let trail = [], pops = [], confetti = [], bannerText = "", bannerTime = 0, lowFuelWarned = false;
  const fingers = new Map();
  const pad = typeof document !== "undefined" ? document.getElementById("tools") : null;
  const labels = ["Climb", "Dive"];
  const buttons = touch ? a.controls([["CLIMB", () => {}], ["DIVE", () => {}]]) : [];
  const MUSIC_LEAD = [
    74, 0, 78, 81, 0, 78, 76, 0, 74, 0, 71, 74, 0, 69, 71, 0,
    74, 0, 78, 83, 0, 81, 78, 0, 76, 0, 74, 71, 0, 69, 66, 0
  ];
  const MUSIC_BASS = [50, 0, 50, 0, 47, 0, 47, 0, 45, 0, 45, 0, 43, 0, 43, 0, 50, 0, 50, 0, 47, 0, 47, 0, 45, 0, 45, 0, 43, 0, 43, 0];
  function midi(note) { return 440 * 2 ** ((note - 69) / 12); }
  function updateMusic(elapsed) {
    if (!musicOn) return;
    musicClock += elapsed;
    const stepTime = 60 / 96 / 2;
    let guard = 0;
    while (musicClock >= stepTime && guard++ < 4) {
      musicClock -= stepTime;
      const lead = MUSIC_LEAD[musicStep % MUSIC_LEAD.length], bass = MUSIC_BASS[musicStep % MUSIC_BASS.length];
      if (lead) a.tone(midi(lead), stepTime * 1.25, "triangle", .036, midi(lead));
      if (bass) a.tone(midi(bass - 12), stepTime * 1.5, "sine", .042, midi(bass - 12));
      if (musicStep % 8 === 0) a.tone(1800, .025, "sine", .012, 2200);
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
    button.textContent = labels[i].toUpperCase();
    button.className = i === 0 ? "climb" : "dive";
    button.setAttribute("aria-label", labels[i]);
    button.addEventListener("touchstart", e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    button.addEventListener("contextmenu", e => e.preventDefault());
    button.addEventListener("pointerdown", e => {
      if (!a.playing || e.button !== 0) return;
      e.preventDefault();
      try { button.setPointerCapture(e.pointerId); } catch { /* Mock pointers have no capture. */ }
      fingers.set(e.pointerId, i);
      setHeld();
    });
    button.addEventListener("pointermove", e => {
      if (!fingers.has(e.pointerId)) return;
      const over = buttons.indexOf(document.elementFromPoint(e.clientX, e.clientY));
      if (over < 0 || over > 1) return;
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
    let climb = held.has(0) || key("ArrowUp", "KeyW", "Space");
    let dive = held.has(1) || key("ArrowDown", "KeyS");
    if (climb && dive) climb = dive = false;
    return { climb, dive };
  }

  function layout() {
    if (pad) pad.classList.remove("beside");
    const padH = touch && a.playing ? clamp(a.h * 0.125, 54, 72) : 0;
    const areaW = Math.max(1, a.w), areaH = Math.max(1, a.h - padH);
    const ratio = areaW / areaH;
    const scale = ratio < 1.12 ? areaW / 720 : Math.min(areaW / 1000, areaH / 600);
    const viewW = areaW / Math.max(0.1, scale), viewH = areaH / Math.max(0.1, scale);
    const viewTop = Math.min(0, GROUND - 0.82 * viewH);
    const camX = viewW >= def.width ? (def.width - viewW) / 2 : clamp(plane.x - viewW * 0.32, 0, def.width - viewW);
    Object.assign(camera, { scale, viewW, viewH, viewTop, camX, areaW, areaH, padH, ratio });
    if (typeof document !== "undefined" && !scene) scene = buildCloudDecor(def.theme);
  }
  function makeScene(index) {
    let seed = (4319 + index * 7919) >>> 0;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const clouds = Array.from({ length: 16 }, () => ({
      x: random() * 4200, y: 40 + random() * 330, s: 0.65 + random() * 1.5, speed: 5 + random() * 11, layer: random() < 0.5 ? 0.25 : 0.48
    }));
    const birds = Array.from({ length: 5 }, () => ({ x: random() * 3000, y: 90 + random() * 170, s: 0.7 + random() * 0.7 }));
    const ridges = [];
    for (let layer = 0; layer < 2; layer++) {
      let y = 380 + layer * 42;
      const pts = [{ x: -200, y: 620 }];
      for (let x = -200; x <= 4400; x += 100) {
        y = 378 + layer * 42 + Math.sin(x * 0.008 + layer * 2 + index) * 24 + (random() - 0.5) * 36;
        pts.push({ x, y });
      }
      pts.push({ x: 4400, y: 620 });
      ridges.push(pts);
    }
    return { clouds, birds, ridges };
  }
  function buildCloudDecor(index) { return makeScene(index); }

  function menu() {
    runMode = "menu"; resultShown = false; clock = 0; trail = []; pops = []; confetti = [];
    currentContract = clamp(currentContract, 0, progress.unlocked - 1);
    def = CONTRACTS[currentContract];
    plane = createPlane(def);
    scene = makeScene(def.theme);
    bannerText = ""; bannerTime = 0;
    layout();
    const starsTotal = progress.stars.reduce((sum, v) => sum + v, 0);
    a.stats("Sky Courier", progress.deliveries + "/" + CONTRACTS.length + " routes", starsTotal + "/" + CONTRACTS.length * 3 + " stars");
    const choices = [
      ["Fly contract " + (currentContract + 1) + " · " + def.name, () => start(currentContract)],
      ["Contracts", contractsMenu, "wide"],
      ["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound?.(); menu(); }],
      ["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("music", musicOn); menu(); }]
    ];
    a.show("Sky Courier", (progress.unlocked > 1 ? "Next delivery" : "First delivery") + "  /  " + def.cargo,
      "Hold ↑/W to climb and ↓/S to dive. Dodge hazards, collect fuel cans and land softly on the orange strip. " + help, choices);
  }
  function contractsMenu() {
    const choices = CONTRACTS.map((contract, i) => {
      const open = i < progress.unlocked;
      const detail = !open ? "Locked" : progress.stars[i] ? progress.stars[i] + "/3 stars" : "Unflown";
      return [(i + 1) + ". " + contract.name + " · " + detail, open ? () => start(i) : null, "route"];
    });
    choices.push(["Back", menu, "wide"]);
    a.show("Choose a contract", progress.deliveries + " delivered  ·  " + progress.unlocked + "/" + CONTRACTS.length + " unlocked",
      "Complete a contract to unlock the next route. Replay routes to improve your stars, score and time.", choices, "contracts");
  }
  function start(index = currentContract) {
    currentContract = clamp(Number(index) || 0, 0, progress.unlocked - 1);
    def = CONTRACTS[currentContract];
    a.save("last-contract", currentContract);
    plane = createPlane(def);
    climbTone = 0;
    clock = 0; resultShown = false; resultDelay = 0; failReason = ""; runMode = "play";
    trail = []; pops = []; confetti = []; musicClock = 0; musicStep = 0; engineClock = 0;
    lowFuelWarned = false; bannerText = "Delivery for " + def.name + " · land on the orange strip"; bannerTime = 3.2;
    scene = makeScene(def.theme);
    a.play();
    layout();
    a.announce(def.name + ". " + help);
    a.tone(392, .12, "triangle", .08, 523);
    a.tone(523, .16, "sine", .07, 659, .09);
  }
  let climbTone = 0;
  function completeDelivery() {
    if (resultShown) return;
    resultShown = true; runMode = "result";
    const time = plane.time;
    const previousStars = progress.stars[currentContract] || 0;
    const previousScore = progress.bestScore[currentContract] || 0;
    const previousTime = progress.bestTime[currentContract] || 0;
    const newBestStars = plane.stars > previousStars;
    const newBestScore = plane.score > previousScore;
    const newBestTime = !previousTime || time < previousTime;
    progress.stars[currentContract] = Math.max(previousStars, plane.stars);
    progress.bestScore[currentContract] = Math.max(previousScore, plane.score);
    progress.bestTime[currentContract] = newBestTime ? Math.round(time * 100) / 100 : previousTime;
    progress.deliveries += 1;
    if (currentContract + 1 < CONTRACTS.length) progress.unlocked = Math.max(progress.unlocked, currentContract + 2);
    a.save("progress", progress);
    a.postAchievement?.("sky-courier-land");
    const info = "Touchdown " + plane.touchdown.toFixed(1) + " m/s · fuel " + Math.ceil(plane.fuel) + "% · score " + plane.score
      + (newBestScore ? " · new best!" : "") + (newBestStars ? " · more stars!" : "")
      + (currentContract + 1 < CONTRACTS.length ? " · next contract unlocked." : " · all nine routes delivered!");
    const choices = [["Fly again", () => start(currentContract)]];
    if (currentContract + 1 < CONTRACTS.length && currentContract + 1 < progress.unlocked) choices.unshift(["Next contract", () => start(currentContract + 1)]);
    choices.push(["Contracts", contractsMenu], ["Menu", menu]);
    const heading = currentContract === CONTRACTS.length - 1 && progress.deliveries >= CONTRACTS.length ? "Sky Courier complete!" : "Delivery complete!";
    a.show(heading, def.name + "  ·  " + plane.stars + "/3 stars  ·  " + time.toFixed(2) + " s", info, choices, "result");
    [523, 659, 784, 1047].forEach((hz, i) => a.tone(hz, .28, "triangle", .11, hz, i * .085));
  }
  function completeFailure() {
    if (resultShown) return;
    resultShown = true; runMode = "result";
    const info = failReason + ". Fuel " + Math.ceil(plane.fuel) + "% remaining. " + (plane.fuel <= 0 ? "Collect fuel cans and climb gently to save fuel." : "Use short taps of climb and dive and line up early with the runway.");
    a.show("Delivery failed", def.name + "  ·  " + Math.round(plane.x) + " m", info,
      [["Retry contract", () => start(currentContract)], ["Contracts", contractsMenu], ["Menu", menu]], "result");
    a.tone(196, .3, "triangle", .12, 92);
    a.tone(131, .4, "sawtooth", .07, 65, .08);
  }
  function update(elapsed) {
    if (!plane || !def) return;
    const dtE = clamp(elapsed, 0, 0.1);
    if (bannerTime > 0) bannerTime = Math.max(0, bannerTime - dtE);
    // Effects keep animating while the landing/crash result waits briefly.
    for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i]; p.life -= dtE; p.x += p.vx * dtE; p.y += p.vy * dtE; p.vy += 60 * dtE; if (p.life <= 0) pops.splice(i, 1); }
    for (let i = confetti.length - 1; i >= 0; i--) { const p = confetti[i]; p.life -= dtE; p.x += p.vx * dtE; p.y += p.vy * dtE; p.vy += 90 * dtE; p.rot += p.spin * dtE; if (p.life <= 0) confetti.splice(i, 1); }
    if (runMode !== "play") {
      layout();
      return;
    }
    if (plane.landed || plane.crashed) {
      resultDelay -= dtE;
      layout();
      if (resultDelay <= 0) {
        if (plane.landed) completeDelivery(); else { failReason = plane.failure; completeFailure(); }
      }
      return;
    }
    const input = readControls();
    clock += dtE;
    updateMusic(dtE);
    let guard = 0;
    let step = 0;
    while (clock >= TICK && guard++ < 20 && !plane.landed && !plane.crashed) {
      clock -= TICK;
      const beforeFuel = plane.fuel, beforeCollected = plane.collected.length, beforeX = plane.x, beforeY = plane.y, beforeVy = plane.vy;
      stepPlane(def, plane, input, TICK);
      // Collect pickup effects from the real step.
      if (plane.collected.length > beforeCollected) {
        for (let i = 0; i < plane.collected.length; i++) {
          if (plane.collected[i] >= beforeCollected) {
            const can = def.cans[plane.collected[i]];
            pops.push({ x: can.x, y: can.y, vx: 0, vy: -42, life: .7, text: "+" + (can.value || 24) + " fuel" });
          }
        }
        a.tone(740, .09, "sine", .08, 980);
        a.tone(988, .14, "sine", .07, 1318, .07);
        a.announce("Fuel can collected. Fuel " + Math.ceil(plane.fuel) + " percent.");
      }
      if (beforeFuel > 0 && plane.fuel <= 0) {
        bannerText = "FUEL EMPTY · glide toward the strip!"; bannerTime = 2.4;
        a.tone(190, .35, "sawtooth", .06, 88);
      }
      if (!lowFuelWarned && plane.fuel > 0 && plane.fuel < 18) {
        lowFuelWarned = true; bannerText = "Low fuel · find a can or land soon"; bannerTime = 2.2;
        a.tone(340, .13, "triangle", .06, 280);
      }
      // Propeller trail puffs.
      if (!a.reduceMotion && (a.particleRate ?? 1) > 0 && step % 5 === 0) {
        trail.push({ x: beforeX - 26 + Math.sin(plane.time * 30) * 2, y: beforeY + 2, life: .42, r: 3 + (step % 3) });
      }
      step++;
      if (plane.landed) {
        resultDelay = .9;
        bannerText = "Touchdown!"; bannerTime = 1.4;
        for (let i = 0; i < 26; i++) confetti.push({
          x: def.runway.x + def.runway.width / 2 + (i - 13) * 7, y: GROUND - 22,
          vx: (i - 13) * 9 + (i % 3 - 1) * 14, vy: -90 - (i % 5) * 28, rot: i, spin: 3 + (i % 4), life: 1.2 + (i % 4) * .12,
          color: i % 2 ? "#ffd65c" : (i % 3 ? "#ff8b57" : "#8ef7ff")
        });
        a.tone(659, .14, "triangle", .1, 784);
        a.tone(784, .2, "triangle", .1, 1047, .08);
        a.tone(1047, .28, "sine", .1, 1319, .17);
        a.announce("Touchdown. " + plane.stars + " stars.");
      } else if (plane.crashed) {
        resultDelay = .68;
        if (!a.reduceMotion) for (let i = 0; i < 18; i++) pops.push({ x: plane.x, y: plane.y, vx: (i % 6 - 2.5) * 30, vy: -50 - (i % 4) * 24, life: .7, text: "" });
        a.tone(160, .4, "sawtooth", .1, 55);
        a.announce(plane.failure);
      }
      if (plane.x > beforeX) {
        // Clouds and birds use their own light motion; no simulation state to update.
      }
    }
    while (trail.length && trail[0].life <= 0) trail.shift();
    for (let i = trail.length - 1; i >= 0; i--) { trail[i].life -= dtE; if (trail[i].life <= 0) trail.splice(i, 1); }
    while (trail.length > 46) trail.shift();
    // Keep camera locked on the plane while playing.
    layout();
    if (Math.hypot(plane.vy, def.speed) > 4 && (engineClock -= dtE) <= 0) {
      const pitch = 52 + Math.abs(plane.vy) * .25;
      a.tone(pitch, .11, "sawtooth", .018, pitch * 1.04);
      engineClock = .12;
    }
    const distance = Math.max(0, Math.ceil(def.runway.x - plane.x));
    a.stats(def.name, "Fuel " + Math.ceil(plane.fuel) + "%", plane.landed ? "Landed" : plane.crashed ? "Crashed" : "DZ " + distance + " m");
  }

  function drawSky(pal) {
    const g = c.createLinearGradient(0, 0, 0, a.h);
    g.addColorStop(0, pal.sky[0]); g.addColorStop(0.62, pal.sky[1]); g.addColorStop(1, pal.sky[2]);
    c.fillStyle = g; c.fillRect(0, 0, a.w, a.h);
    // Soft sun and horizon glow in screen space.
    const sx = a.w * (0.72 + 0.04 * Math.sin(def.theme));
    const sy = a.h * (camera.ratio < 1.12 ? 0.25 : 0.34);
    const glow = c.createRadialGradient(sx, sy, 0, sx, sy, a.w * .34);
    glow.addColorStop(0, pal.accent + "bb"); glow.addColorStop(.22, pal.accent + "55"); glow.addColorStop(1, pal.accent + "00");
    c.fillStyle = glow; c.beginPath(); c.arc(sx, sy, a.w * .34, 0, tau); c.fill();
    c.fillStyle = pal.accent; c.globalAlpha = .88; c.beginPath(); c.arc(sx, sy, Math.min(a.w, a.h) * .055, 0, tau); c.fill(); c.globalAlpha = 1;
    // Parallax clouds and birds behind the world layer.
    if (scene) {
      for (const cloud of scene.clouds) {
        const span = 4200, rel = ((cloud.x - camera.camX * cloud.layer) % span + span) % span;
        const x = (rel / span) * (a.w + 260) - 130;
        const y = cloud.y * (a.h / 600) * .72;
        drawCloud(x, y, cloud.s * Math.min(1.4, a.w / 600 + .4), pal.cloud);
      }
      c.strokeStyle = pal.sky[0] + "aa"; c.lineWidth = 1.4;
      for (const bird of scene.birds) {
        const span = 3000, rel = ((bird.x - camera.camX * .55) % span + span) % span;
        const x = (rel / span) * a.w, y = bird.y * (a.h / 600) * .7 + Math.sin(performance.now() / 900 + bird.x) * 5;
        const s = bird.s * 4.5;
        c.beginPath(); c.moveTo(x - s, y); c.quadraticCurveTo(x - s * .4, y - s * .55, x, y); c.quadraticCurveTo(x + s * .4, y - s * .55, x + s, y); c.stroke();
      }
    }
  }
  function drawCloud(x, y, s, color) {
    c.save(); c.translate(x, y); c.scale(s, s); c.globalAlpha = .58; c.fillStyle = color;
    c.beginPath(); c.ellipse(0, 0, 48, 17, 0, 0, tau); c.ellipse(-27, 6, 28, 14, 0, 0, tau); c.ellipse(25, 6, 32, 14, 0, 0, tau); c.ellipse(-2, -10, 25, 17, 0, 0, tau); c.fill();
    c.restore();
  }
  function roundBox(g, x, y, w, h, r, fill, stroke, lw = 1) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function polygon(g, pts, fill, stroke, lw = 1) {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function drawObstacle(o, pal) {
    const base = GROUND, top = GROUND - o.h, x = o.x, w = o.w, h = o.h;
    c.save();
    if (o.type === "tower") {
      c.fillStyle = "rgba(10,14,30,.22)"; c.fillRect(x + 12, top, w, h);
      c.fillStyle = "#3e4961"; c.fillRect(x + 2, top, w - 4, h);
      for (let y = top + 10; y < base; y += 26) {
        c.fillStyle = y / 26 % 2 ? "#e7edf7" : pal.accent;
        c.fillRect(x + 5, y, w - 10, 12);
        c.strokeStyle = "#1e2638"; c.lineWidth = 3;
        c.beginPath(); c.moveTo(x + 5, y + 12); c.lineTo(x + w - 5, y + 26); c.moveTo(x + w - 5, y + 12); c.lineTo(x + 5, y + 26); c.stroke();
      }
      roundBox(c, x - 9, top - 8, w + 18, 10, 4, "#2d364d");
      c.fillStyle = "#ff4a5c"; c.beginPath(); c.arc(x + w / 2, top - 13, 5, 0, tau); c.fill();
      c.globalAlpha = .25; c.beginPath(); c.arc(x + w / 2, top - 13, 12, 0, tau); c.fill(); c.globalAlpha = 1;
    } else if (o.type === "spire") {
      polygon(c, [[x, base], [x + w * .2, top + h * .39], [x + w * .4, top + 8], [x + w * .53, top], [x + w * .72, top + h * .25], [x + w * .88, top + h * .56], [x + w, base]], "#475a78");
      polygon(c, [[x + w * .2, base], [x + w * .4, top + 8], [x + w * .53, top], [x + w * .52, base]], "#6d84a4");
      polygon(c, [[x + w * .53, top], [x + w * .72, top + h * .25], [x + w * .64, base], [x + w * .52, base]], "#2e405d");
      polygon(c, [[x + w * .42, top + 9], [x + w * .53, top], [x + w * .61, top + 17], [x + w * .5, top + 22]], "#f4fbff");
    } else if (o.type === "mesa") {
      polygon(c, [[x, base], [x + 8, top + 16], [x + 20, top + 4], [x + 34, top], [x + w - 30, top + 3], [x + w - 12, top + 14], [x + w, base]], "#a45d4f");
      polygon(c, [[x + 16, top + 8], [x + 34, top], [x + w - 30, top + 3], [x + w - 20, top + 16], [x + 30, top + 20]], "#e69a6b");
      c.fillStyle = "#7d3e43"; c.fillRect(x + w * .28, top + 26, w * .12, h - 26); c.fillStyle = "#c97b58"; c.fillRect(x + w * .63, top + 38, w * .09, h - 38);
    } else if (o.type === "mountain") {
      const peakX = x + w * .48, peakY = top;
      polygon(c, [[x, base], [x + w * .32, top + h * .48], [peakX, peakY], [x + w * .76, top + h * .55], [x + w, base]], pal.far[0]);
      polygon(c, [[peakX, peakY], [x + w * .76, top + h * .55], [x + w, base], [x + w * .54, base]], pal.far[1]);
      polygon(c, [[x + w * .32, top + h * .48], [peakX, peakY], [x + w * .67, top + h * .47], [x + w * .54, top + h * .55]], "#fdfeffbb");
      polygon(c, [[x + w * .59, top + h * .23], [peakX, peakY], [x + w * .68, top + h * .3]], "#ffffffcc");
    } else {
      polygon(c, [[x, base], [x + w * .2, top + h * .3], [x + w * .5, top], [x + w * .8, top + h * .34], [x + w, base]], pal.ground[0]);
      polygon(c, [[x + w * .5, top], [x + w * .8, top + h * .34], [x + w, base], [x + w * .55, base]], pal.ground[1]);
      polygon(c, [[x + w * .22, top + h * .31], [x + w * .5, top], [x + w * .67, top + h * .26], [x + w * .47, top + h * .35]], "#f2f7e9aa");
    }
    c.restore();
  }
  function drawRunway(rw, isTarget, pal, time) {
    const x = rw.x, w = rw.width, y = GROUND;
    c.save();
    // Lighting glow on target strip.
    if (isTarget) {
      const glow = c.createLinearGradient(0, y - 70, 0, y);
      glow.addColorStop(0, pal.accent + "00"); glow.addColorStop(1, pal.accent + "44");
      c.fillStyle = glow; c.fillRect(x - 24, y - 70, w + 48, 70);
    }
    roundBox(c, x, y - 9, w, 19, 4, "#242b3f", "#0c1020", 2);
    c.fillStyle = pal.runway; c.fillRect(x + 3, y - 8, w - 6, 14);
    c.fillStyle = isTarget ? "#fff8e8" : "#d4d8e8";
    for (let dx = 18; dx < w - 22; dx += 34) c.fillRect(x + dx, y - 2, 15, 3);
    // Threshold piano keys at both ends.
    for (let i = 0; i < 6; i++) {
      c.fillStyle = i % 2 ? "#fff" : pal.accent;
      c.fillRect(x + 4 + i * ((w - 12) / 6), y - 7, (w - 12) / 12, 12);
    }
    // Edge lights blink slowly.
    for (let dx = 4; dx <= w - 4; dx += 22) {
      const on = Math.sin(time * 3 + dx * .08) > -.2;
      c.fillStyle = isTarget ? (on ? "#fff7b0" : "#7d6a3d") : "#8ea3c0";
      c.beginPath(); c.arc(x + dx, y - 11, 2.2, 0, tau); c.fill();
    }
    if (isTarget) {
      // Approach chevrons, marker boards and a windsock.
      for (let k = 1; k <= 3; k++) {
        const ax = x - k * 58;
        c.strokeStyle = pal.accent + (k === 1 ? "dd" : k === 2 ? "99" : "55");
        c.lineWidth = 7 - k;
        c.beginPath(); c.moveTo(ax, y - 32); c.lineTo(ax + 26, y - 17); c.lineTo(ax, y - 2); c.stroke();
      }
      c.fillStyle = "#fff8e8"; c.font = "900 15px system-ui,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("LAND", x + w / 2, y + 25);
      c.strokeStyle = "#dee7f4"; c.lineWidth = 3; c.beginPath(); c.moveTo(x + w + 8, y - 42); c.lineTo(x + w + 8, y); c.stroke();
      const sway = Math.sin(time * 4) * 5;
      polygon(c, [[x + w + 9, y - 40], [x + w + 34, y - 35 + sway], [x + w + 34, y - 23 + sway], [x + w + 9, y - 27]], "#ff7a4d");
      polygon(c, [[x + w + 9, y - 30], [x + w + 34, y - 26 + sway], [x + w + 34, y - 22 + sway], [x + w + 9, y - 24]], "#fff6e6");
    } else {
      c.fillStyle = "#e6eefa"; c.font = "800 11px system-ui,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("HOME STRIP", x + w / 2, y + 22);
    }
    c.restore();
  }
  function drawFuelCan(can, taken, time) {
    if (taken) return;
    const bob = Math.sin(time * 3 + can.x * .02) * 5;
    c.save(); c.translate(can.x, can.y + bob); c.rotate(Math.sin(time * 2 + can.x) * .08);
    const halo = c.createRadialGradient(0, 0, 4, 0, 0, 38);
    halo.addColorStop(0, "#ffe55e88"); halo.addColorStop(1, "#ffe55e00");
    c.fillStyle = halo; c.beginPath(); c.arc(0, 0, 38, 0, tau); c.fill();
    roundBox(c, -15, -19, 30, 38, 6, "#ffb432", "#fff2a8", 2.5);
    roundBox(c, -11, -14, 22, 27, 4, "#f18a21");
    c.fillStyle = "#fff8da"; c.font = "900 21px system-ui,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("F", 0, 1);
    roundBox(c, 7, -24, 9, 8, 2, "#3b2a3f");
    c.strokeStyle = "#ffe9a1"; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, 27, -.6, .9); c.stroke(); c.beginPath(); c.arc(0, 0, 27, Math.PI - .6, Math.PI + .9); c.stroke();
    c.restore();
  }
  function drawWind(zone, time) {
    const up = zone.force < 0;
    c.save();
    for (let i = 0; i < 6; i++) {
      const x = zone.x + 14 + i * (zone.w - 28) / 5;
      const y = 260 + Math.sin(time * 2.2 + i * 1.4 + zone.x * .01) * 46;
      c.globalAlpha = .23;
      c.strokeStyle = up ? "#9ff9ff" : "#ffd793"; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(x, y + (up ? 36 : -36)); c.lineTo(x, y + (up ? -24 : 24)); c.stroke();
      c.beginPath(); c.moveTo(x, y + (up ? -24 : 24)); c.lineTo(x - 6, y + (up ? -13 : 13)); c.moveTo(x, y + (up ? -24 : 24)); c.lineTo(x + 6, y + (up ? -13 : 13)); c.stroke();
    }
    c.globalAlpha = .5; c.fillStyle = up ? "#c8fdff" : "#ffe4b0"; c.font = "800 11px system-ui,sans-serif"; c.textAlign = "center";
    c.fillText(zone.label || (up ? "LIFT" : "SINK"), zone.x + zone.w / 2, 142);
    c.restore();
  }
  function drawPlane(time) {
    c.save(); c.translate(plane.x, plane.y);
    const tilt = plane.crashed ? clamp(plane.time * 2, 0, 1.15) : clamp(plane.vy * 0.0042, -0.34, 0.38);
    c.rotate(tilt);
    // Soft ground shadow when low.
    const alt = clamp((GROUND - plane.y) / 460, 0, 1);
    c.globalAlpha = (1 - alt) * .25; c.fillStyle = "#07101f";
    c.beginPath(); c.ellipse(0, (GROUND - plane.y) / Math.max(.4, camera.scale) * .02 + 34, 34 * (1 - alt * .5), 6, 0, 0, tau); c.fill(); c.globalAlpha = 1;
    // Tail fin and stabilizer.
    polygon(c, [[-22, -3], [-43, -25], [-37, -25], [-16, -7]], "#f7f0dc", "#1c2b3f", 2);
    polygon(c, [[-26, -4], [-40, -21], [-35, -10]], "#ff8a57");
    polygon(c, [[-30, 2], [-48, 2], [-42, 8], [-22, 7]], "#f7f0dc", "#1c2b3f", 2);
    // Fuselage.
    const body = c.createLinearGradient(0, -17, 0, 17);
    body.addColorStop(0, "#f9f4e6"); body.addColorStop(.55, "#dfe9e9"); body.addColorStop(1, "#8fa9b8");
    c.beginPath(); c.ellipse(0, 0, 34, 12, 0, 0, tau); c.fillStyle = body; c.fill(); c.strokeStyle = "#1c2b3f"; c.lineWidth = 2.4; c.stroke();
    // Cargo stripe and strapped crate.
    roundBox(c, -25, -6, 30, 9, 3, "#34b6b0");
    c.fillStyle = "#ff8a57"; c.fillRect(20, -8, 6, 16);
    roundBox(c, -10, 8, 16, 9, 2, "#b9824b", "#3a2b2d", 1.5);
    c.fillStyle = "#f2d9a8"; c.fillRect(-2, 9, 2.5, 7);
    // Cockpit glass.
    polygon(c, [[5, -11], [17, -10], [21, -3], [8, -4]], "#82e1f4", "#1e3550", 1.5);
    polygon(c, [[8, -10], [14, -9], [13, -4], [9, -5]], "#d8fbff");
    // High parasol wing.
    roundBox(c, -19, -24, 46, 6, 3, "#ffcf52", "#1c2b3f", 1.8);
    c.fillStyle = "#fff1b5"; c.fillRect(-15, -24, 28, 2);
    c.strokeStyle = "#31415b"; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(-10, -20); c.lineTo(-4, -12); c.moveTo(16, -20); c.lineTo(10, -12); c.stroke();
    // Landing gear.
    c.strokeStyle = "#2a364c"; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(-7, 9); c.lineTo(-10, 17); c.moveTo(10, 9); c.lineTo(12, 17); c.stroke();
    c.fillStyle = "#172032";
    c.beginPath(); c.arc(-10, 18, 4.5, 0, tau); c.fill(); c.beginPath(); c.arc(12, 18, 4.5, 0, tau); c.fill();
    c.fillStyle = "#aab7cb"; c.beginPath(); c.arc(-10, 18, 1.6, 0, tau); c.fill(); c.beginPath(); c.arc(12, 18, 1.6, 0, tau); c.fill();
    // Spinning propeller at the nose.
    if (!plane.crashed) {
      c.save(); c.translate(37, 0);
      c.fillStyle = "#ff8a57"; c.beginPath(); c.ellipse(0, 0, 4, 6, 0, 0, tau); c.fill();
      c.rotate(time * 34);
      c.globalAlpha = .38; c.fillStyle = "#e8f3ff"; c.beginPath(); c.ellipse(0, 0, 3, 24, 0, 0, tau); c.fill(); c.globalAlpha = 1;
      c.strokeStyle = "#e8f3ff"; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -23); c.lineTo(0, 23); c.stroke();
      c.restore();
    } else {
      c.fillStyle = "#ff8a57"; c.beginPath(); c.arc(37, 0, 5, 0, tau); c.fill();
    }
    if (plane.landed) {
      c.fillStyle = "#1b2a3e"; c.globalAlpha = .25; c.beginPath(); c.ellipse(0, 25, 38, 5, 0, 0, tau); c.fill(); c.globalAlpha = 1;
    }
    c.restore();
  }
  function draw(time) {
    if (!camera.scale) layout();
    const pal = PALETTES[def.theme];
    drawSky(pal);
    c.save();
    c.scale(camera.scale, camera.scale);
    c.translate(-camera.camX, -camera.viewTop);
    // Distant ridges (drawn with parallax offsets relative to camera).
    if (scene) {
      for (let layer = 0; layer < 2; layer++) {
        c.globalAlpha = layer ? .8 : .55;
        polygon(c, scene.ridges[layer].map((p, i) => [p.x, p.y]), pal.far[layer]);
      }
    }
    c.globalAlpha = 1;
    // Ground slab and grass line.
    const groundX = camera.camX - 100, groundW = camera.viewW + 200;
    const gg = c.createLinearGradient(0, GROUND, 0, camera.viewTop + camera.viewH + 80);
    gg.addColorStop(0, pal.ground[0]); gg.addColorStop(1, pal.ground[1]);
    c.fillStyle = gg; c.fillRect(groundX, GROUND, groundW, Math.max(600, camera.viewTop + camera.viewH - GROUND + 200));
    c.fillStyle = "#ffffff22"; c.fillRect(groundX, GROUND, groundW, 3);
    // Ground texture strokes.
    c.strokeStyle = pal.ground[1]; c.lineWidth = 2;
    for (let x = Math.floor((camera.camX - 80) / 60) * 60; x < camera.camX + camera.viewW + 80; x += 60) {
      const n = Math.sin(x * .031 + def.theme) * 16;
      c.beginPath(); c.moveTo(x, GROUND + 18 + n); c.lineTo(x + 26, GROUND + 15 + n); c.stroke();
    }
    // Departure and destination runways.
    drawRunway({ x: 24, width: 172 }, false, pal, def.theme % 2 ? time : time);
    drawRunway(def.runway, true, pal, time);
    // Wind fields.
    for (const zone of def.winds || []) drawWind(zone, time);
    // Hazard shadows and rocks on the ground line.
    for (const o of def.obstacles || []) drawObstacle(o, pal);
    for (let i = 0; i < (def.cans || []).length; i++) drawFuelCan(def.cans[i], plane.collected.includes(i), time);
    // Propeller trail and pickup text.
    for (const p of trail) {
      c.globalAlpha = Math.max(0, p.life / .42) * .28; c.fillStyle = "#ffffff";
      c.beginPath(); c.arc(p.x, p.y, p.r + p.life * 5, 0, tau); c.fill();
    }
    c.globalAlpha = 1;
    for (const p of pops) {
      c.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      if (p.text) {
        c.font = "900 15px system-ui,sans-serif"; c.textAlign = "center"; c.fillStyle = "#fff2a1";
        c.strokeStyle = "#152238"; c.lineWidth = 4; c.strokeText(p.text, p.x, p.y); c.fillText(p.text, p.x, p.y);
      } else {
        c.fillStyle = p.life > .35 ? "#fff2b8" : "#ff8b57";
        c.beginPath(); c.arc(p.x, p.y, 4 + (p.life * 5) % 5, 0, tau); c.fill();
      }
    }
    c.globalAlpha = 1;
    // Target strip beacon marker above the runway (helps orientation on long routes).
    const rw = def.runway;
    const bob = Math.sin(time * 2.4) * 5;
    polygon(c, [[rw.x + rw.width / 2, 415 + bob], [rw.x + rw.width / 2 - 11, 433 + bob], [rw.x + rw.width / 2 + 11, 433 + bob]], pal.accent, "#24304b", 2);
    c.fillStyle = pal.accent; c.font = "800 12px system-ui,sans-serif"; c.textAlign = "center"; c.fillText("LANDING STRIP", rw.x + rw.width / 2, 404 + bob);
    drawPlane(time);
    // Confetti on landing.
    for (const p of confetti) {
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.globalAlpha = clamp(p.life, 0, 1);
      c.fillStyle = p.color; c.fillRect(-4, -2, 8, 4); c.restore();
    }
    c.globalAlpha = 1;
    c.restore();
    if (!a.playing) return;
    // On-canvas banner in screen space.
    if (bannerTime > 0 && bannerText) {
      c.font = "800 " + clamp(a.w / 32, 11, 17) + "px system-ui,sans-serif";
      const width = Math.min(a.w - 20, c.measureText(bannerText).width + 34);
      const y = Math.max(54, (camera.areaH || a.h) * .11);
      roundBox(c, a.w / 2 - width / 2, y - 20, width, 40, 14, "rgba(8,17,34,.82)", "#ffd67a88", 1.4);
      c.fillStyle = "#fff5d7"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(bannerText, a.w / 2, y + 1, width - 16);
    }
    if (plane.fuel < 25 && !plane.landed && !plane.crashed) {
      c.fillStyle = "#ffdc5e"; c.font = "800 12px system-ui,sans-serif"; c.textAlign = "right";
      c.fillText("LOW FUEL", a.w - 16, (camera.areaH || a.h) - 18);
    }
  }
  function snapshot() {
    return {
      contract: currentContract,
      progress: structuredClone(progress),
      plane: { x: plane.x, y: plane.y, vy: plane.vy, fuel: plane.fuel, time: plane.time, landed: plane.landed, crashed: plane.crashed, failure: plane.failure, touchdown: plane.touchdown, stars: plane.stars, score: plane.score, collected: [...plane.collected] },
      scene: structuredClone(def),
      resultShown, failReason, musicOn, runMode
    };
  }
  a.run({ help, menu, start, update, draw, resize: layout, resume: layout, clear, down() {}, move() {}, up() {}, snapshot });
})();
