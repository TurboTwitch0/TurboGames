(() => {
  "use strict";
  const a = createArcade("harbor-rescue", "Harbor Rescue");
  const c = a.ctx;
  const W = 1280, H = 800;
  const BOAT_R = 16;
  const HARBOR = { x: 155, y: 420, r: 88 };
  const START = { x: 248, y: 458, angle: 0 };
  const PICKUP_R = 46;
  const PICKUP_SPEED = 92;
  const DROP_SPEED = 112;

  const WEATHER = {
    clear: { label: "Clear", wind: 4, windDir: 0.4, tint: null, rain: 0, fog: 0, wave: 0.35, lightning: 0, streaks: 0, sky: "#0d4a63" },
    windy: { label: "Windy", wind: 32, windDir: 0.35, tint: "rgba(20,60,80,.06)", rain: 0, fog: 0, wave: 0.85, lightning: 0, streaks: 0.6, sky: "#0d4b65" },
    fog: { label: "Fog", wind: 8, windDir: 1.1, tint: "rgba(150,170,175,.1)", rain: 0, fog: 0.86, wave: 0.45, lightning: 0, streaks: 0, sky: "#14506a" },
    rain: { label: "Rain", wind: 24, windDir: 2.35, tint: "rgba(8,22,44,.3)", rain: 0.55, fog: 0.08, wave: 0.75, lightning: 0, streaks: 0, sky: "#0a3a52" },
    storm: { label: "Storm", wind: 44, windDir: 2.05, tint: "rgba(5,13,30,.44)", rain: 0.9, fog: 0.16, wave: 1.05, lightning: 1, streaks: 0, sky: "#082c44" },
    typhoon: { label: "Typhoon", wind: 64, windDir: 3.55, tint: "rgba(3,9,24,.52)", rain: 1, fog: 0.24, wave: 1.35, lightning: 1.3, streaks: 0.9, sky: "#06253c" }
  };

  const DIFFS = {
    easy: { key: "easy", label: "Easy", limit: 1.4, par: 1.25, wind: 0.65, damage: 0.6, coin: 1, blurb: "More time, softer wind and lighter damage." },
    normal: { key: "normal", label: "Normal", limit: 1, par: 1, wind: 1, damage: 1, coin: 2, blurb: "The intended ride." },
    hard: { key: "hard", label: "Hard", limit: 0.8, par: 0.85, wind: 1.2, damage: 1.35, coin: 3, blurb: "Less time, stronger wind, heavier damage, more coins." }
  };
  const DIFF_ORDER = ["easy", "normal", "hard"];

  const UPGRADES = [
    { id: "engine", name: "Engine", max: 3, cost: [4, 8, 12], desc: "Stronger thrust and a higher top speed." },
    { id: "rudder", name: "Rudder", max: 3, cost: [4, 8, 12], desc: "Faster, tighter turns." },
    { id: "hull", name: "Hull", max: 3, cost: [4, 8, 12], desc: "More hull points and less crash damage." },
    { id: "cabin", name: "Cabin", max: 2, cost: [6, 12], desc: "Room for one more survivor on each trip." }
  ];

  const MISSIONS = [
    {
      name: "Morning Patrol", weather: "clear", par: 30, limit: 75,
      blurb: "Two sailors wave from calm water near the breakwater.",
      survivors: [{ x: 520, y: 300 }, { x: 760, y: 520 }],
      islands: [{ x: 420, y: 500, r: 60 }, { x: 860, y: 280, r: 70 }],
      rocks: [], buoys: [{ x: 640, y: 400, r: 13 }], debris: [], currents: []
    },
    {
      name: "Wind Rising", weather: "windy", par: 44, limit: 95,
      blurb: "The wind picks up. Three boats are in trouble across the bay.",
      survivors: [{ x: 540, y: 220 }, { x: 700, y: 610 }, { x: 1020, y: 380 }],
      islands: [{ x: 400, y: 420, r: 55 }, { x: 820, y: 300, r: 60 }, { x: 880, y: 640, r: 70 }],
      rocks: [{ x: 620, y: 470, r: 16 }], buoys: [{ x: 560, y: 460, r: 13 }, { x: 960, y: 520, r: 13 }],
      debris: [], currents: [], windDir: 0.35
    },
    {
      name: "Harbor Fog", weather: "fog", par: 58, limit: 115,
      blurb: "Fog swallows the bay. Follow your compass beacons and the current.",
      survivors: [{ x: 480, y: 560 }, { x: 820, y: 200 }, { x: 1080, y: 560 }],
      islands: [{ x: 380, y: 330, r: 60 }, { x: 680, y: 430, r: 75 }, { x: 920, y: 300, r: 55 }, { x: 1020, y: 660, r: 50 }],
      rocks: [{ x: 560, y: 400, r: 15 }, { x: 880, y: 520, r: 16 }],
      buoys: [{ x: 620, y: 240, r: 13 }, { x: 760, y: 640, r: 13 }],
      debris: [], currents: [{ x: 760, y: 420, r: 95, ax: 0, ay: 34 }], windDir: 1.1
    },
    {
      name: "Night Squall", weather: "rain", par: 72, limit: 130,
      blurb: "Cold rain, a cross wind and four survivors to bring home.",
      survivors: [{ x: 500, y: 240 }, { x: 720, y: 640 }, { x: 1065, y: 205 }, { x: 1120, y: 560 }],
      islands: [{ x: 360, y: 430, r: 65 }, { x: 640, y: 400, r: 65 }, { x: 900, y: 520, r: 60 }, { x: 1010, y: 300, r: 45 }],
      rocks: [{ x: 520, y: 520, r: 16 }, { x: 800, y: 260, r: 16 }, { x: 1120, y: 420, r: 16 }],
      buoys: [{ x: 600, y: 600, r: 13 }, { x: 800, y: 420, r: 13 }],
      debris: [{ x: 880, y: 180, r: 13 }, { x: 700, y: 540, r: 13 }],
      currents: [{ x: 640, y: 560, r: 80, ax: 18, ay: -26 }], windDir: 2.35
    },
    {
      name: "Thunder Run", weather: "storm", par: 86, limit: 150,
      blurb: "Thunder rolls over the bay. Watch the rocks and the lightning.",
      survivors: [{ x: 460, y: 260 }, { x: 700, y: 600 }, { x: 980, y: 220 }, { x: 1120, y: 520 }],
      islands: [{ x: 350, y: 480, r: 62 }, { x: 600, y: 420, r: 62 }, { x: 840, y: 560, r: 58 }, { x: 1000, y: 340, r: 50 }],
      rocks: [{ x: 500, y: 340, r: 15 }, { x: 740, y: 180, r: 16 }, { x: 800, y: 700, r: 16 }, { x: 1120, y: 400, r: 15 }],
      buoys: [{ x: 420, y: 280, r: 13 }, { x: 900, y: 220, r: 13 }],
      debris: [{ x: 760, y: 460, r: 13 }, { x: 1040, y: 620, r: 13 }, { x: 560, y: 600, r: 13 }],
      currents: [{ x: 620, y: 540, r: 90, ax: 22, ay: -22 }, { x: 960, y: 250, r: 70, ax: -18, ay: 20 }], windDir: 2.05
    },
    {
      name: "Typhoon Watch", weather: "typhoon", par: 108, limit: 175,
      blurb: "A typhoon bears down on the harbor. Five people are still out there.",
      survivors: [{ x: 470, y: 250 }, { x: 660, y: 620 }, { x: 960, y: 200 }, { x: 1110, y: 340 }, { x: 1140, y: 600 }],
      islands: [{ x: 355, y: 460, r: 60 }, { x: 580, y: 400, r: 55 }, { x: 820, y: 300, r: 55 }, { x: 900, y: 580, r: 60 }],
      rocks: [{ x: 500, y: 520, r: 15 }, { x: 700, y: 180, r: 16 }, { x: 760, y: 520, r: 16 }, { x: 1000, y: 700, r: 16 }, { x: 1180, y: 240, r: 15 }],
      buoys: [{ x: 410, y: 260, r: 13 }, { x: 880, y: 220, r: 13 }, { x: 1040, y: 640, r: 13 }],
      debris: [{ x: 600, y: 700, r: 13 }, { x: 760, y: 400, r: 13 }, { x: 980, y: 460, r: 13 }, { x: 1140, y: 180, r: 13 }],
      currents: [{ x: 600, y: 520, r: 90, ax: 22, ay: -18 }, { x: 940, y: 260, r: 80, ax: -14, ay: 22 }, { x: 1090, y: 570, r: 80, ax: -18, ay: -16 }], windDir: 3.55
    }
  ];

  const KEY = (x, y) => x + "," + y;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const normAngle = t => { while (t > Math.PI) t -= Math.PI * 2; while (t < -Math.PI) t += Math.PI * 2; return t; };
  const fmtTime = t => (Math.round(t * 10) / 10).toFixed(1) + "s";

  const sentAchievements = new Set();
  function postAchievement(id) {
    if (sentAchievements.has(id)) return;
    sentAchievements.add(id);
    try {
      if (typeof window !== "undefined" && window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "turbogames:achievement", id }, "*");
      }
    } catch { /* Standalone play has no parent page. */ }
  }

  function defaultProgress() {
    return {
      unlocked: 1, coins: 0, difficulty: "normal",
      upgrades: { engine: 0, rudder: 0, hull: 0, cabin: 0 },
      bests: MISSIONS.map(() => ({ easy: null, normal: null, hard: null }))
    };
  }
  function loadProgress() {
    const raw = a.read("progress", null);
    const p = defaultProgress();
    if (!raw || typeof raw !== "object") return p;
    p.unlocked = clamp(Math.floor(Number(raw.unlocked) || 1), 1, MISSIONS.length);
    p.coins = Math.max(0, Math.floor(Number(raw.coins) || 0));
    if (DIFFS[raw.difficulty]) p.difficulty = raw.difficulty;
    for (const u of UPGRADES) p.upgrades[u.id] = clamp(Math.floor(Number(raw.upgrades?.[u.id]) || 0), 0, u.max);
    for (let i = 0; i < MISSIONS.length; i++) {
      for (const d of DIFF_ORDER) {
        const b = raw.bests?.[i]?.[d];
        if (b && Number.isFinite(b.time) && Number.isFinite(b.stars)) {
          p.bests[i][d] = { time: Math.max(0, Number(b.time)), stars: clamp(Math.floor(b.stars), 1, 3) };
        }
      }
    }
    return p;
  }
  let progress = loadProgress();
  function saveProgress() { a.save("progress", progress); }

  let mode = "menu";
  let missionIndex = 0;
  let mission = MISSIONS[0];
  let weather = WEATHER[mission.weather];
  let diff = DIFFS[progress.difficulty];
  let time = 0;
  let parTime = 30, limitTime = 75;
  let boat = { x: START.x, y: START.y, angle: START.angle, vx: 0, vy: 0 };
  let hull = 100;
  let survivors = [];
  let islands = [], rocks = [], buoys = [], debris = [], currents = [];
  let saved = 0, onboard = 0, total = 0;
  let hitCooldown = 0, dropTimer = 0, wakeTimer = 0, sprayTimer = 0;
  let shake = 0, flash = 0, bellRing = 0;
  let particles = [], floats = [], waves = [];
  let joystick = { active: false, id: null, sx: 0, sy: 0, x: 0, y: 0, moved: false, thrust: 0, steer: 0 };
  let result = null;
  let scale = 1, offX = 0, offY = 0, viewAvail = 700;
  let fogCanvas = null, fogCtx = null;

  function engineTier() { return progress.upgrades.engine; }
  function rudderTier() { return progress.upgrades.rudder; }
  function hullTier() { return progress.upgrades.hull; }
  function cabinTier() { return progress.upgrades.cabin; }
  function thrustPower() { return 232 * (1 + 0.1 * engineTier()); }
  function turnPower() { return 2.3 * (1 + 0.14 * rudderTier()); }
  function maxHull() { return 100 + 20 * hullTier(); }
  function damageMult() { return (1 - 0.08 * hullTier()) * diff.damage; }
  function capacity() { return 2 + cabinTier(); }
  function windNow() { return weather.wind * diff.wind * (0.58 + 0.28 * Math.sin(time * 0.82 + 1.3) + 0.14 * Math.sin(time * 2.1 + 0.4)); }

  const [bellBtn, restartBtn] = a.controls([
    ["Bell", bell],
    ["Restart", () => startMission(missionIndex)]
  ]);

  function resize(w, h) {
    a.w = w; a.h = h;
    viewAvail = Math.max(160, h - 58);
    const fit = Math.min((w - 12) / W, (viewAvail - 8) / H);
    // Wide screens frame the whole harbor. Narrow or short screens zoom in and
    // follow the boat so the sea fills the canvas instead of showing blank bands.
    if (fit >= 0.62) scale = Math.min(1.05, fit);
    else scale = Math.min(1.3, Math.max(w / 540, viewAvail / H));
  }

  function updateHud() {
    const narrow = a.w < 560;
    if (mode === "menu" || mode === "missions" || mode === "shop" || mode === "help") {
      const cleared = progress.bests.filter(b => b.easy || b.normal || b.hard).length;
      if (narrow) a.stats("Harbor Rescue", cleared + "/" + MISSIONS.length + " · ⚓ " + progress.coins, DIFFS[progress.difficulty].label);
      else a.stats("Harbor Rescue", cleared + " / " + MISSIONS.length + " missions · ⚓ " + progress.coins, "Difficulty: " + DIFFS[progress.difficulty].label);
      return;
    }
    const w = WEATHER[mission.weather];
    if (narrow) {
      a.stats("M" + (missionIndex + 1) + " · " + w.label, "Hull " + Math.max(0, Math.round(hull)) + "% · " + saved + "/" + total, time.toFixed(1) + "s/" + parTime.toFixed(0) + "s");
      return;
    }
    a.stats(
      "Mission " + (missionIndex + 1) + " · " + mission.name,
      "Hull " + Math.max(0, Math.round(hull)) + "% · Aboard " + onboard + "/" + capacity() + " · Saved " + saved + "/" + total,
      w.label + " · " + time.toFixed(1) + "s / par " + parTime.toFixed(0) + "s"
    );
  }

  function menu() {
    mode = "menu";
    diff = DIFFS[progress.difficulty];
    updateHud();
    const next = Math.min(MISSIONS.length - 1, progress.unlocked - 1);
    const m = MISSIONS[next];
    const cleared = progress.bests.filter(b => b.easy || b.normal || b.hard).length;
    const info = "You are the harbor rescue boat. Bring every survivor back to the dock before the time limit. Ease off the throttle to pick people up and to drop them off.\n" +
      "Drive: W / ↑ thrust, S / ↓ brake and reverse, A D / ← → steer. On touch or with a mouse, drag on the water: up is forward, left and right steer. Tap or Space rings the bell.\n" +
      "Wind pushes the boat. Islands and rocks damage the hull. Buoys and debris get in the way. Currents drag you along.\n" +
      "Three stars: finish at or under par time. Earn coins for every rescue and star, then buy Engine, Rudder, Hull and Cabin upgrades.\n\n" +
      "Difficulty: " + DIFFS[progress.difficulty].label + " — " + DIFFS[progress.difficulty].blurb + "\n" +
      "Cleared: " + cleared + " / " + MISSIONS.length + " · Coins: ⚓ " + progress.coins + " · Best boat: Engine " + engineTier() + ", Rudder " + rudderTier() + ", Hull " + hullTier() + ", Cabin " + cabinTier() + ".";
    a.show("Harbor Rescue", "Answer the call",
      info,
      [
        ["Start Mission " + (next + 1) + " · " + m.name, () => startMission(next), "primary"],
        ["Choose mission", missionSelect],
        ["Boat shop", () => shop()],
        ["Difficulty: " + DIFFS[progress.difficulty].label, cycleDifficulty],
        ["How to play", showHelp]
      ], "menu");
  }

  function cycleDifficulty() {
    const i = DIFF_ORDER.indexOf(progress.difficulty);
    progress.difficulty = DIFF_ORDER[(i + 1) % DIFF_ORDER.length];
    saveProgress();
    a.tone(480, 0.1, "triangle", 0.06, 600);
    if (mode === "menu") menu();
    else if (mode === "missions") missionSelect();
    else if (mode === "result" || mode === "fail") menu();
  }

  function showHelp() {
    mode = "help";
    a.show("How to play", "Harbor rescue notes",
      "GOAL\nRescue every survivor and bring them to the harbor dock on the west side of the bay. Pick up at low speed by coming close. The dock is the pale ring around the pier. Drop off at low speed inside the ring. The boat holds " + capacity() + " survivors; upgrade the Cabin for more room.\n\nDRIVING\nKeyboard: W or ↑ thrusts, S or ↓ brakes and reverses, A D or ← → steer. On screen or with a mouse: press on the water and drag. Up is forward; drag farther for more throttle. Tap without dragging to ring the bell. The boat keeps sliding, so start turning early.\n\nHARBOR WEATHER\nClear and windy days are easy to read. Fog hides the far bay, but beacon markers point to waiting survivors and the dock. Rain, storm and typhoon add stronger wind, heavy rain, lightning and rough water.\n\nHAZARDS\nIslands and rocks hit hard and cost hull. Buoys bounce you softly. Floating debris slows the boat and scratches the hull. Currents show as bright arrows and push the boat along.\n\nSCORING AND UPGRADES\nFinish at or under par time for three stars. You get coins for each saved survivor plus a star bonus. Spend coins in the Boat shop on Engine, Rudder, Hull and Cabin. Easy, Normal and Hard change time limits, par, wind, damage and coin bonus.\n\nSAVING\nYour best time and stars for each mission and difficulty, coins, upgrades and mission unlocks save in this browser.",
      [["Back", menu]], "help");
  }

  function missionSelect() {
    mode = "missions";
    const d = DIFFS[progress.difficulty];
    const choices = [];
    for (let i = 0; i < MISSIONS.length; i++) {
      const open = i < progress.unlocked;
      const best = progress.bests[i][d.key];
      const stars = best ? " " + "★".repeat(best.stars) + "☆".repeat(3 - best.stars) : "";
      const label = (i + 1) + ". " + MISSIONS[i].name + " · " + WEATHER[MISSIONS[i].weather].label + (open ? stars : " 🔒");
      choices.push([label, open ? () => startMission(i) : null, "level-choice"]);
    }
    choices.push(["Back", menu]);
    a.show("Choose mission", "Difficulty: " + d.label + " · Best stars for " + d.label,
      d.blurb + " Mission 1 is always open. Clearing a mission opens the next one on every difficulty.", choices, "missions");
  }

  function shop() {
    mode = "shop";
    const choices = [];
    for (const u of UPGRADES) {
      const tier = progress.upgrades[u.id];
      const cost = tier < u.max ? u.cost[tier] : 0;
      const label = tier >= u.max ? u.name + " · MAX" : u.name + " " + tier + "/" + u.max + " · " + cost + " ⚓";
      choices.push([label, tier < u.max && progress.coins >= cost ? () => buyUpgrade(u.id) : null, "level-choice"]);
    }
    choices.push(["Back", menu]);
    const info = UPGRADES.map(u => u.name + " " + progress.upgrades[u.id] + "/" + u.max + " — " + u.desc +
      (progress.upgrades[u.id] < u.max ? " Next: " + u.cost[progress.upgrades[u.id]] + " ⚓." : " Fully upgraded.")).join("\n") +
      "\n\nCoins: ⚓ " + progress.coins + ".\nBoat now: top thrust " + thrustPower().toFixed(0) + " · turn " + turnPower().toFixed(1) + " · hull " + maxHull() + " · cabin " + capacity() + " survivors.";
    a.show("Boat shop", "Fit out the rescue boat", info, choices, "shop");
  }

  function buyUpgrade(id) {
    const u = UPGRADES.find(v => v.id === id);
    if (!u) return;
    const tier = progress.upgrades[id];
    if (tier >= u.max) return;
    const cost = u.cost[tier];
    if (progress.coins < cost) return;
    progress.coins -= cost;
    progress.upgrades[id] = tier + 1;
    saveProgress();
    a.tone(520, 0.12, "triangle", 0.08, 760);
    a.tone(780, 0.18, "sine", 0.06, 1040, 0.1);
    if (mode === "shop") shop();
    updateHud();
  }

  function startMission(index) {
    missionIndex = clamp(Math.floor(index) || 0, 0, MISSIONS.length - 1);
    mission = MISSIONS[missionIndex];
    weather = WEATHER[mission.weather];
    diff = DIFFS[progress.difficulty];
    parTime = mission.par * diff.par;
    limitTime = mission.limit * diff.limit;
    time = 0;
    boat = { x: START.x, y: START.y, angle: START.angle, vx: 0, vy: 0 };
    hull = maxHull();
    islands = mission.islands.map(o => ({ ...o }));
    rocks = mission.rocks.map(o => ({ ...o }));
    buoys = mission.buoys.map((o, i) => ({ ...o, phase: i * 1.7 }));
    debris = mission.debris.map((o, i) => ({ ...o, phase: i * 0.9, rot: i * 0.7 }));
    currents = mission.currents.map(o => ({ ...o }));
    survivors = mission.survivors.map((s, i) => ({ x: s.x, y: s.y, state: "waiting", phase: i * 1.3 }));
    saved = 0; onboard = 0; total = survivors.length;
    hitCooldown = 0; dropTimer = 0; wakeTimer = 0; sprayTimer = 0;
    shake = 0; flash = 0; bellRing = 0;
    particles = []; floats = [];
    waves = [];
    for (let i = 0; i < 26; i++) waves.push({ x: Math.random() * W, y: Math.random() * H, len: 30 + Math.random() * 70, ph: Math.random() * 6.28, sp: 8 + Math.random() * 16 });
    joystick = { active: false, id: null, sx: 0, sy: 0, x: 0, y: 0, moved: false, thrust: 0, steer: 0 };
    result = null;
    mode = "playing";
    resize(a.w, a.h);
    updateHud();
    a.play();
    const dir = mission.windDir ?? weather.windDir;
    a.announce(mission.name + ". " + weather.label + ". Rescue " + total + " survivors. " + diff.label + " difficulty.");
  }

  function bell() {
    if (mode !== "playing") return;
    bellRing = 0.7;
    a.tone(880, 0.22, "triangle", 0.07, 660);
    a.tone(1180, 0.3, "sine", 0.04, 880, 0.06);
    a.announce("Bell rings across the water.");
  }

  function addFloat(wx, wy, text, color) {
    floats.push({ x: wx, y: wy, text, color, life: 1.6, max: 1.6 });
  }
  function burst(wx, wy, count, color, speed = 80, size = 2.4) {
    if (a.particleRate <= 0) return;
    const total = Math.round(count * a.particleRate);
    for (let i = 0; i < total; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = (0.25 + Math.random() * 0.9) * speed;
      particles.push({ x: wx, y: wy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.5 + Math.random() * 0.8, max: 1.3, size: size * (0.6 + Math.random()), color });
    }
    if (particles.length > 420) particles.splice(0, particles.length - 420);
  }

  function damageHull(amount, why) {
    if (mode !== "playing" || hitCooldown > 0) return;
    hitCooldown = 0.5;
    const dmg = Math.max(3, amount);
    hull = Math.max(0, hull - dmg);
    shake = a.reduceMotion ? 0 : 1;
    flash = a.reduceMotion ? 0 : 0.35;
    a.tone(130, 0.2, "sawtooth", 0.08, 70);
    addFloat(boat.x, boat.y - 24, "-" + Math.round(dmg) + " hull", "#ffc1ad");
    burst(boat.x, boat.y, 12, "#ffd7a8", 90, 2.2);
    a.announce("Hull hit by " + why + ". " + Math.round(hull) + "% hull left.");
    updateHud();
    if (hull <= 0) failMission("hull");
  }

  function currentStars(t) {
    if (t <= parTime) return 3;
    if (t <= parTime * 1.3) return 2;
    return 1;
  }

  function finishMission() {
    if (mode !== "playing") return;
    mode = "result";
    const stars = currentStars(time);
    const bonus = stars * 2 * diff.coin;
    const earned = total + bonus;
    const prev = progress.bests[missionIndex][diff.key];
    const improved = !prev || stars > prev.stars || (stars === prev.stars && time < prev.time);
    if (improved) progress.bests[missionIndex][diff.key] = { time: Math.round(time * 10) / 10, stars };
    progress.unlocked = Math.max(progress.unlocked, Math.min(MISSIONS.length, missionIndex + 2));
    progress.coins += earned;
    saveProgress();
    result = {
      win: true, mission: missionIndex, missionName: mission.name, difficulty: diff.key, weather: mission.weather,
      time, par: parTime, limit: limitTime, stars, saved, total, hull: Math.round(hull), coinsEarned: earned, bonus, improved
    };
    postAchievement("harbor-first-rescue");
    if (stars === 3) postAchievement("harbor-three-star");
    a.tone(523, 0.16, "triangle", 0.08, 659);
    a.tone(659, 0.16, "triangle", 0.08, 784, 0.12);
    a.tone(784, 0.34, "triangle", 0.08, 1046, 0.24);
    const actions = [];
    if (missionIndex < MISSIONS.length - 1) actions.push(["Next mission", () => startMission(missionIndex + 1)]);
    actions.push(["Replay", () => startMission(missionIndex)]);
    actions.push(["Menu", menu]);
    a.show("Rescue complete!", mission.name + " · " + diff.label + " · " + "★".repeat(stars) + "☆".repeat(3 - stars),
      "Time " + fmtTime(time) + " (par " + parTime.toFixed(0) + "s) · Hull " + Math.round(hull) + "% · Survivors " + saved + "/" + total + " · Coins +" + earned + " ⚓ (" + total + " rescue + " + bonus + " star bonus).",
      actions, "result");
    a.announce("All survivors saved in " + fmtTime(time) + ". " + stars + " stars. Earned " + earned + " coins.");
    updateHud();
  }

  function failMission(reason) {
    if (mode !== "playing") return;
    mode = "fail";
    const title = reason === "time" ? "Time is up" : reason === "hull" ? "Hull breached" : "Mission failed";
    const text = reason === "time"
      ? "The storm carried the last light away before every survivor was safe. Saved " + saved + " of " + total + "."
      : "The rescue boat took too much damage and had to be towed in. Saved " + saved + " of " + total + ".";
    result = { win: false, reason, mission: missionIndex, missionName: mission.name, difficulty: diff.key, time, saved, total, hull: Math.round(hull) };
    a.tone(240, 0.35, "sawtooth", 0.07, 110);
    a.tone(140, 0.45, "sine", 0.06, 70, 0.18);
    a.show(title, mission.name + " · " + diff.label, text, [
      ["Retry mission", () => startMission(missionIndex)],
      ["Menu", menu]
    ], "fail");
    a.announce(title + ". " + text);
    updateHud();
  }

  function keysHeld(...codes) {
    if (!a.keys) return false;
    for (const code of codes) if (a.keys.has(code)) return true;
    return false;
  }

  function stepPhysics(dt) {
    time += dt;
    if (time >= limitTime) { failMission("time"); return; }
    const limit = limitTime;
    hitCooldown = Math.max(0, hitCooldown - dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 2.4);
    if (flash > 0) flash = Math.max(0, flash - dt * 1.7);
    if (bellRing > 0) bellRing = Math.max(0, bellRing - dt);

    let thrustIn = 0, steerIn = 0;
    if (keysHeld("KeyW", "ArrowUp")) thrustIn += 1;
    if (keysHeld("KeyS", "ArrowDown")) thrustIn -= 1;
    if (keysHeld("KeyD", "ArrowRight")) steerIn += 1;
    if (keysHeld("KeyA", "ArrowLeft")) steerIn -= 1;
    if (joystick.active) { thrustIn += joystick.thrust; steerIn += joystick.steer; }
    thrustIn = clamp(thrustIn, -1, 1);
    steerIn = clamp(steerIn, -1, 1);

    const hx = Math.cos(boat.angle), hy = Math.sin(boat.angle);
    const px = -hy, py = hx;
    let fwd = boat.vx * hx + boat.vy * hy;
    let lat = boat.vx * px + boat.vy * py;
    const power = thrustPower();
    if (thrustIn > 0) fwd += thrustIn * power * dt;
    else if (thrustIn < 0) fwd += thrustIn * power * 0.52 * dt;
    fwd *= Math.exp(-0.95 * dt);
    lat *= Math.exp(-2.5 * dt);
    boat.vx = hx * fwd + px * lat;
    boat.vy = hy * fwd + py * lat;

    // Wind and currents push the hull.
    const wMag = windNow();
    const wDir = mission.windDir ?? weather.windDir;
    boat.vx += Math.cos(wDir) * wMag * dt;
    boat.vy += Math.sin(wDir) * wMag * dt;
    for (const cur of currents) {
      const dx = boat.x - cur.x, dy = boat.y - cur.y;
      if (dx * dx + dy * dy <= cur.r * cur.r) {
        boat.vx += cur.ax * dt;
        boat.vy += cur.ay * dt;
      }
    }

    const speedAbs = Math.hypot(boat.vx, boat.vy);
    boat.angle = normAngle(boat.angle + steerIn * turnPower() * (0.34 + Math.min(1, speedAbs / 150) * 0.82) * dt);
    boat.x += boat.vx * dt;
    boat.y += boat.vy * dt;

    // World edge: soft sea wall bounce.
    const edge = BOAT_R + 6;
    if (boat.x < edge) { boat.x = edge; if (boat.vx < 0) boat.vx *= -0.35; }
    if (boat.x > W - edge) { boat.x = W - edge; if (boat.vx > 0) boat.vx *= -0.35; }
    if (boat.y < edge) { boat.y = edge; if (boat.vy < 0) boat.vy *= -0.35; }
    if (boat.y > H - edge) { boat.y = H - edge; if (boat.vy > 0) boat.vy *= -0.35; }

    // Collisions with round obstacles.
    const collide = (ob, kind, restitution) => {
      let dx = boat.x - ob.x, dy = boat.y - ob.y;
      let dist = Math.hypot(dx, dy);
      const minD = ob.r + BOAT_R;
      if (dist >= minD) return;
      if (dist < 0.001) { dx = 1; dy = 0; dist = 1; }
      const nx = dx / dist, ny = dy / dist;
      boat.x = ob.x + nx * (minD + 0.5);
      boat.y = ob.y + ny * (minD + 0.5);
      const vn = boat.vx * nx + boat.vy * ny;
      if (vn < 0) {
        const impact = -vn;
        boat.vx -= (1 + restitution) * vn * nx;
        boat.vy -= (1 + restitution) * vn * ny;
        if (kind === "island") {
          if (impact > 38) damageHull(clamp((impact - 34) * 0.22, 5, 17) * 1.08 * damageMult(), "an island");
        } else if (kind === "rock") {
          if (impact > 32) damageHull(clamp((impact - 30) * 0.22, 4, 14) * damageMult(), "rocks");
        } else if (kind === "debris") {
          boat.vx *= 0.8; boat.vy *= 0.8;
          if (impact > 75) damageHull(clamp((impact - 60) * 0.14, 2, 6) * damageMult(), "floating debris");
          ob.phase += 0.8;
        } else if (kind === "buoy") {
          ob.phase += 1.4;
          if (impact > 40) a.tone(310, 0.12, "sine", 0.045, 250);
        }
      }
    };
    for (const ob of islands) collide(ob, "island", 0.35);
    for (const ob of rocks) collide(ob, "rock", 0.42);
    for (const ob of buoys) collide(ob, "buoy", 0.65);
    for (const ob of debris) collide(ob, "debris", 0.3);

    // Survivors: pickup near the boat at low speed.
    const speed = Math.hypot(boat.vx, boat.vy);
    for (const s of survivors) {
      s.phase += dt * 1.3;
      if (s.state !== "waiting") continue;
      if (onboard >= capacity()) continue;
      const d = Math.hypot(boat.x - s.x, boat.y - s.y);
      if (d <= PICKUP_R && speed <= PICKUP_SPEED) {
        s.state = "onboard";
        onboard++;
        burst(s.x, s.y, 16, "#ffd27a", 85, 2.4);
        addFloat(s.x, s.y - 20, "Aboard! " + onboard + "/" + capacity(), "#ffe6a3");
        a.tone(620, 0.12, "triangle", 0.075, 840);
        a.tone(840, 0.18, "sine", 0.06, 1080, 0.1);
        a.announce("Survivor aboard. " + onboard + " of " + capacity() + " seats used.");
        updateHud();
      }
    }

    // Drop-off inside the harbor ring at low speed.
    const harborDist = Math.hypot(boat.x - HARBOR.x, boat.y - HARBOR.y);
    if (onboard > 0 && harborDist <= HARBOR.r && speed <= DROP_SPEED) {
      dropTimer -= dt;
      if (dropTimer <= 0) {
        dropTimer = 0.32;
        const person = survivors.find(s => s.state === "onboard");
        if (person) person.state = "saved";
        onboard--;
        saved++;
        burst(HARBOR.x + 30, HARBOR.y + 10, 12, "#9ff2c8", 70, 2.2);
        addFloat(boat.x, boat.y - 26, "Safe ashore " + saved + "/" + total, "#b8ffe0");
        a.tone(760, 0.12, "triangle", 0.075, 980);
        a.tone(980, 0.2, "sine", 0.055, 1240, 0.09);
        a.announce("Survivor safe ashore. " + saved + " of " + total + " saved.");
        updateHud();
        if (saved >= total && onboard === 0) { finishMission(); return; }
      }
    } else {
      dropTimer = Math.max(0, dropTimer - dt * 0.5);
    }

    // Wake and spray particles.
    wakeTimer -= dt;
    if (speed > 32 && wakeTimer <= 0) {
      wakeTimer = 0.045;
      if (a.particleRate > 0 && Math.random() > a.particleRate) { /* Reduced particles: skip this wake. */ } else {
      const bx = boat.x - Math.cos(boat.angle) * 22, by = boat.y - Math.sin(boat.angle) * 22;
      const perp = boat.angle + Math.PI / 2;
      const side = Math.random() < 0.5 ? 1 : -1;
      particles.push({
        x: bx + Math.cos(perp) * side * 8, y: by + Math.sin(perp) * side * 8,
        vx: -Math.cos(boat.angle) * 18 + Math.cos(perp) * side * (12 + Math.random() * 20) + boat.vx * 0.08,
        vy: -Math.sin(boat.angle) * 18 + Math.sin(perp) * side * (12 + Math.random() * 20) + boat.vy * 0.08,
        life: 0.7 + Math.random() * 0.5, max: 1.2, size: 2.2 + Math.random() * 2.4, color: "rgba(214,244,250,.62)"
      });
      }
    }
    const calm = Math.min(1, weather.wave);
    sprayTimer -= dt;
    if (speed > 120 && sprayTimer <= 0) {
      sprayTimer = 0.12 / (0.6 + calm);
      if (a.particleRate > 0 && Math.random() > a.particleRate) { /* Reduced particles: skip this spray. */ } else {
      const bx = boat.x + Math.cos(boat.angle) * 24, by = boat.y + Math.sin(boat.angle) * 24;
      particles.push({
        x: bx + (Math.random() - 0.5) * 10, y: by + (Math.random() - 0.5) * 10,
        vx: boat.vx * 0.25 + (Math.random() - 0.5) * 50, vy: boat.vy * 0.25 - 20 - Math.random() * 30,
        life: 0.4 + Math.random() * 0.35, max: 0.8, size: 1.5 + Math.random() * 2, color: "rgba(235,250,255,.75)"
      });
      }
    }
    if (particles.length > 420) particles.splice(0, particles.length - 420);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.exp(-1.1 * dt); p.vy *= Math.exp(-1.1 * dt);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      floats[i].life -= dt; floats[i].y -= dt * 14;
      if (floats[i].life <= 0) floats.splice(i, 1);
    }
    for (const wv of waves) {
      wv.x += (wv.sp + wMag * 0.6) * dt;
      if (wv.x > W + 80) wv.x = -80;
    }
    if (limit > 0) updateHud();
  }

  function update(dt) {
    if (mode !== "playing") return;
    dt = clamp(dt, 0, 0.06);
    if (dt <= 0) return;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const step = dt / steps;
    for (let i = 0; i < steps && mode === "playing"; i++) stepPhysics(step);
  }

  function key(code) {
    if (mode !== "playing") return;
    if (code === "Space" || code === "Enter") bell();
    else if (code === "KeyR") startMission(missionIndex);
  }

  function down(p) {
    if (mode !== "playing" || !p) return;
    joystick = { active: true, id: p.id ?? null, sx: p.x, sy: p.y, x: p.x, y: p.y, moved: false, thrust: 0, steer: 0 };
  }
  function move(p) {
    if (mode !== "playing" || !joystick.active || !p) return;
    if (p.id !== undefined && joystick.id !== null && p.id !== joystick.id) return;
    joystick.x = p.x; joystick.y = p.y;
    const dx = p.x - joystick.sx, dy = p.y - joystick.sy;
    const dist = Math.hypot(dx, dy);
    if (dist > 10) joystick.moved = true;
    joystick.steer = clamp(dx / 55, -1, 1);
    joystick.thrust = clamp(-dy / 55, -1, 1);
    if (dist < 8) { joystick.steer = 0; joystick.thrust = 0; }
  }
  function up(p, cancel) {
    if (!joystick.active) return;
    if (!cancel && !joystick.moved && mode === "playing") bell();
    joystick.active = false; joystick.id = null; joystick.thrust = 0; joystick.steer = 0; joystick.moved = false;
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function ensureFog() {
    if (typeof document === "undefined") return false;
    if (!fogCanvas) { fogCanvas = document.createElement("canvas"); fogCtx = fogCanvas.getContext("2d"); }
    const w = Math.max(1, Math.round(a.w)), h = Math.max(1, Math.round(a.h));
    if (fogCanvas.width !== w || fogCanvas.height !== h) { fogCanvas.width = w; fogCanvas.height = h; }
    return Boolean(fogCtx);
  }

  function computeCamera() {
    const viewW = W * scale, viewH = H * scale;
    if (viewW <= a.w) offX = (a.w - viewW) / 2;
    else offX = clamp(a.w / 2 - boat.x * scale, a.w - viewW, 0);
    if (viewH <= viewAvail) offY = Math.max(4, (viewAvail - viewH) / 2);
    else offY = clamp(viewAvail / 2 - boat.y * scale, viewAvail - viewH, 0);
  }
  function w2s(wx, wy) { return { x: wx * scale + offX, y: wy * scale + offY }; }

  function drawWater(now) {
    const sky = weather.sky;
    const grad = c.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, sky);
    grad.addColorStop(0.55, "#0b4259");
    grad.addColorStop(1, "#082f43");
    c.fillStyle = grad;
    c.fillRect(0, 0, W, H);
    // Soft depth patches
    c.fillStyle = "rgba(255,255,255,.035)";
    for (let i = 0; i < 5; i++) {
      const cx = 180 + i * 240, cy = 180 + ((i * 173) % 420);
      c.beginPath(); c.ellipse(cx, cy, 210, 90, 0.2, 0, 6.3); c.fill();
    }
    // Wave lines
    const amp = 2.2 + weather.wave * 4.2;
    for (const wv of waves) {
      const yy = wv.y + Math.sin(now * 0.9 + wv.ph) * amp;
      c.strokeStyle = "rgba(210,245,255," + (0.08 + weather.wave * 0.12) + ")";
      c.lineWidth = 1.6 + weather.wave * 0.8;
      c.beginPath();
      c.moveTo(wv.x, yy);
      c.quadraticCurveTo(wv.x + wv.len * 0.5, yy - amp * 1.8, wv.x + wv.len, yy);
      c.stroke();
      if (weather.wave > 0.7) {
        c.fillStyle = "rgba(255,255,255," + (0.06 + weather.wave * 0.08) + ")";
        c.beginPath(); c.ellipse(wv.x + wv.len * 0.55, yy - amp * 1.1, wv.len * 0.18, 2.2, 0, 0, 6.3); c.fill();
      }
    }
  }

  function drawHarbor(now) {
    const { x, y, r } = HARBOR;
    // Safety ring
    c.save();
    c.strokeStyle = "rgba(170,255,225,.32)";
    c.lineWidth = 3;
    c.setLineDash([10, 9]);
    c.lineDashOffset = -now * 12;
    c.beginPath(); c.arc(x, y, r, 0, 6.3); c.stroke();
    c.setLineDash([]);
    c.fillStyle = "rgba(150,255,220,.055)";
    c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill();
    c.restore();
    // Pier
    c.fillStyle = "#3e2a1b";
    c.beginPath(); c.roundRect(28, 356, 132, 128, 8); c.fill();
    c.fillStyle = "#6f4c2e";
    for (let i = 0; i < 12; i++) c.fillRect(34 + (i % 2) * 60, 360 + i * 10.2, 56, 8);
    c.fillStyle = "#8a613b";
    c.fillRect(24, 352, 6, 136); c.fillRect(154, 356, 6, 128);
    // bollards
    for (const [bx, by] of [[34, 370], [34, 428], [34, 476], [150, 370], [150, 476]]) {
      c.fillStyle = "#241a12"; c.beginPath(); c.arc(bx, by, 5, 0, 6.3); c.fill();
    }
    // Harbor house
    c.fillStyle = "#e8e2d2"; c.beginPath(); c.roundRect(46, 386, 54, 46, 5); c.fill();
    c.fillStyle = "#b2362c"; c.beginPath(); c.moveTo(40, 388); c.lineTo(73, 364); c.lineTo(106, 388); c.closePath(); c.fill();
    c.fillStyle = "#2c5d72"; c.fillRect(62, 400, 11, 13); c.fillRect(79, 400, 11, 13);
    c.fillStyle = "#f4efe0"; c.font = "800 11px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("HARBOR", 73, 445);
    // Lighthouse
    c.fillStyle = "#f2ede1"; c.beginPath(); c.moveTo(102, 346); c.lineTo(108, 292); c.lineTo(124, 292); c.lineTo(130, 346); c.closePath(); c.fill();
    c.fillStyle = "#c5392f"; c.fillRect(105, 314, 22, 9); c.fillRect(103, 332, 26, 8);
    c.fillStyle = "#2c3e47"; c.beginPath(); c.roundRect(105, 280, 22, 14, 3); c.fill();
    c.fillStyle = "#ffeaa6"; c.beginPath(); c.arc(116, 287, 6, 0, 6.3); c.fill();
    c.fillStyle = "#273b45"; c.beginPath(); c.moveTo(100, 281); c.lineTo(116, 266); c.lineTo(132, 281); c.closePath(); c.fill();
    // Rotating beam at night or bad weather
    if (weather.rain > 0.3 || weather.fog > 0.3) {
      const ang = now * 0.8;
      c.save();
      c.translate(116, 287);
      c.rotate(ang);
      const bg = c.createLinearGradient(0, 0, 260, 0);
      bg.addColorStop(0, "rgba(255,236,170,.35)"); bg.addColorStop(1, "rgba(255,236,170,0)");
      c.fillStyle = bg;
      c.beginPath(); c.moveTo(0, -4); c.lineTo(260, -44); c.lineTo(260, 44); c.lineTo(0, 4); c.closePath(); c.fill();
      c.restore();
    }
  }

  function drawIsland(ob) {
    const { x, y, r } = ob;
    c.fillStyle = "rgba(0,0,0,.22)"; c.beginPath(); c.ellipse(x + 5, y + 7, r * 1.2, r * 1.08, 0, 0, 6.3); c.fill();
    c.fillStyle = "#d9c58c"; c.beginPath(); c.ellipse(x, y, r * 1.12, r * 1.02, 0.1, 0, 6.3); c.fill();
    c.fillStyle = "#6f9a55"; c.beginPath(); c.ellipse(x - 2, y - 2, r * 0.9, r * 0.82, 0.1, 0, 6.3); c.fill();
    c.fillStyle = "#567f43"; c.beginPath(); c.ellipse(x - r * 0.25, y - r * 0.25, r * 0.48, r * 0.4, 0.2, 0, 6.3); c.fill();
    c.fillStyle = "rgba(255,255,255,.1)"; c.beginPath(); c.ellipse(x - r * 0.35, y - r * 0.4, r * 0.22, r * 0.13, -0.4, 0, 6.3); c.fill();
    // Rocks and palm
    c.fillStyle = "#8a8a82";
    c.beginPath(); c.ellipse(x + r * 0.35, y + r * 0.2, r * 0.22, r * 0.16, 0.4, 0, 6.3); c.fill();
    c.beginPath(); c.ellipse(x - r * 0.35, y + r * 0.3, r * 0.16, r * 0.12, -0.3, 0, 6.3); c.fill();
    // Palm tree trunk and leaves
    c.strokeStyle = "#5b4026"; c.lineWidth = Math.max(3, r * 0.07); c.lineCap = "round";
    c.beginPath(); c.moveTo(x - r * 0.12, y - r * 0.22); c.quadraticCurveTo(x + r * 0.02, y - r * 0.62, x - r * 0.16, y - r * 0.82); c.stroke();
    c.fillStyle = "#3f7a3d";
    for (let k = 0; k < 5; k++) {
      const ang = -2.8 + k * 0.62;
      c.save(); c.translate(x - r * 0.16, y - r * 0.82); c.rotate(ang);
      c.beginPath(); c.ellipse(r * 0.26, 0, r * 0.27, r * 0.075, 0, 0, 6.3); c.fill();
      c.restore();
    }
  }

  function drawBoat(now) {
    const s = w2s(boat.x, boat.y);
    const ang = boat.angle;
    // Headlight in bad visibility
    if (weather.fog > 0.05 || weather.rain > 0.3) {
      c.save();
      c.translate(s.x, s.y);
      c.rotate(ang);
      c.scale(scale, scale);
      const lg = c.createLinearGradient(20, 0, 190, 0);
      lg.addColorStop(0, "rgba(255,238,180,.34)"); lg.addColorStop(1, "rgba(255,238,180,0)");
      c.fillStyle = lg;
      c.beginPath(); c.moveTo(18, -6); c.lineTo(190, -48); c.lineTo(190, 48); c.lineTo(18, 6); c.closePath(); c.fill();
      c.restore();
    }
    c.save();
    c.translate(s.x, s.y);
    c.rotate(ang);
    c.scale(scale, scale);
    // Shadow
    c.fillStyle = "rgba(0,0,0,.3)";
    c.beginPath(); c.ellipse(0, 5, 27, 12, 0, 0, 6.3); c.fill();
    // Hull
    c.fillStyle = "#f3f6f7";
    c.beginPath();
    c.moveTo(27, 0); c.quadraticCurveTo(20, -11, 4, -12); c.lineTo(-19, -10); c.quadraticCurveTo(-25, -8, -25, 0);
    c.quadraticCurveTo(-25, 8, -19, 10); c.lineTo(4, 12); c.quadraticCurveTo(20, 11, 27, 0); c.closePath(); c.fill();
    // Orange rescue stripe
    c.fillStyle = "#f08a2b";
    c.beginPath(); c.moveTo(23, -6); c.quadraticCurveTo(10, -8, -4, -8); c.lineTo(-4, -3); c.quadraticCurveTo(10, -3, 24, -1); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(23, 6); c.quadraticCurveTo(10, 8, -4, 8); c.lineTo(-4, 3); c.quadraticCurveTo(10, 3, 24, 1); c.closePath(); c.fill();
    // Deck line
    c.strokeStyle = "#b8c4c8"; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-17, 0); c.lineTo(22, 0); c.stroke();
    // Cabin
    c.fillStyle = "#2d5f73";
    c.beginPath(); c.roundRect(-13, -7, 19, 14, 4); c.fill();
    c.fillStyle = "#bfe9f5";
    c.beginPath(); c.roundRect(-9, -4.5, 7, 9, 2); c.fill();
    c.beginPath(); c.roundRect(2, -4.5, 4.5, 9, 1.5); c.fill();
    // Rescued passengers as small helmets on the aft deck
    let shown = 0;
    for (const sv of survivors) {
      if (sv.state !== "onboard") continue;
      c.fillStyle = shown % 2 ? "#ffd27a" : "#ffb45e";
      c.beginPath(); c.arc(-9 + (shown % 2) * 7, -12 - Math.floor(shown / 2) * 4, 3.4, 0, 6.3); c.fill();
      c.fillStyle = "#3a2b1c";
      c.beginPath(); c.arc(-10.2 + (shown % 2) * 7, -13 - Math.floor(shown / 2) * 4, 1, 0, 6.3); c.fill();
      shown++;
    }
    // Motor and bow rail
    c.fillStyle = "#2c3438"; c.beginPath(); c.roundRect(-30, -5, 7, 10, 2); c.fill();
    c.strokeStyle = "#d7e3e7"; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(21, -5); c.lineTo(25, 0); c.lineTo(21, 5); c.stroke();
    // Bell flash ring
    if (bellRing > 0) {
      const f = bellRing / 0.7;
      c.strokeStyle = "rgba(255,240,190," + (f * 0.65) + ")";
      c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, 30 + (1 - f) * 90, 0, 6.3); c.stroke();
      c.beginPath(); c.arc(0, 0, 20 + (1 - f) * 60, 0, 6.3); c.stroke();
    }
    c.restore();
  }

  function drawSurvivor(sv, now) {
    if (sv.state === "saved") return;
    const x = sv.x, y = sv.y + Math.sin(now * 2 + sv.phase) * 2.2;
    const bob = Math.sin(now * 2.3 + sv.phase);
    if (sv.state === "waiting") {
      // Pulsing beacon ring
      const pr = 26 + ((now * 18 + sv.phase * 8) % 20);
      c.strokeStyle = "rgba(255,200,110," + (0.55 - (pr - 26) / 36) + ")";
      c.lineWidth = 2;
      c.beginPath(); c.arc(x, y, pr, 0, 6.3); c.stroke();
      c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(x, y + 8, 15, 6, 0, 0, 6.3); c.fill();
      // Life ring float
      c.fillStyle = "#ff8a2b"; c.beginPath(); c.ellipse(x, y, 15, 10, 0, 0, 6.3); c.fill();
      c.fillStyle = "#f6efe2"; c.beginPath(); c.ellipse(x, y, 8, 5.2, 0, 0, 6.3); c.fill();
      // Person waving
      c.fillStyle = "#ffd9a0"; c.beginPath(); c.arc(x, y - 8 + bob * 0.7, 5.2, 0, 6.3); c.fill();
      c.fillStyle = "#e9552e"; c.beginPath(); c.arc(x, y - 10 + bob * 0.7, 5.2, Math.PI, 2 * Math.PI); c.fill();
      c.strokeStyle = "#ffd9a0"; c.lineWidth = 2.4; c.lineCap = "round";
      c.beginPath(); c.moveTo(x + 4, y - 7 + bob); c.lineTo(x + 11, y - 16 + Math.sin(now * 6 + sv.phase) * 3); c.stroke();
      c.strokeStyle = "#ffd9a0"; c.beginPath(); c.moveTo(x - 4, y - 7); c.lineTo(x - 10, y - 12 + Math.sin(now * 5 + sv.phase) * 2); c.stroke();
    } else if (sv.state === "onboard") {
      // Small marker over the boat deck
      c.fillStyle = "rgba(255,214,130,.9)";
      c.beginPath(); c.arc(x, y, 3, 0, 6.3); c.fill();
    }
  }

  function drawCurrent(cur, now) {
    c.save();
    c.strokeStyle = "rgba(140,235,255,.18)";
    c.lineWidth = 2;
    c.setLineDash([8, 12]);
    c.lineDashOffset = -now * 26;
    c.beginPath(); c.arc(cur.x, cur.y, cur.r, 0, 6.3); c.stroke();
    c.setLineDash([]);
    const mag = Math.hypot(cur.ax, cur.ay) || 1;
    const ux = cur.ax / mag, uy = cur.ay / mag;
    const count = 5;
    for (let i = 0; i < count; i++) {
      const t = ((now * 0.18 + i / count) % 1);
      const px = cur.x + ux * (t - 0.5) * cur.r * 1.5 + (Math.sin(i * 2.1) * 0.35 * cur.r) * -uy;
      const py = cur.y + uy * (t - 0.5) * cur.r * 1.5 + (Math.sin(i * 2.1) * 0.35 * cur.r) * ux;
      const alpha = Math.sin(t * Math.PI) * 0.55;
      c.strokeStyle = "rgba(150,236,255," + alpha + ")";
      c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(px - ux * 14, py - uy * 14); c.lineTo(px + ux * 14, py + uy * 14); c.stroke();
      c.beginPath(); c.moveTo(px + ux * 14, py + uy * 14); c.lineTo(px + ux * 5 - uy * 6, py + uy * 5 + ux * 6); c.moveTo(px + ux * 14, py + uy * 14); c.lineTo(px + ux * 5 + uy * 6, py + uy * 5 - ux * 6); c.stroke();
    }
    c.restore();
  }

  function drawRain(now) {
    if (weather.rain <= 0) return;
    const count = Math.round(90 + weather.rain * 190);
    const wDir = mission.windDir ?? weather.windDir;
    const slant = Math.cos(wDir) * 0.7 + 0.32;
    c.save();
    c.lineCap = "round";
    for (let i = 0; i < count; i++) {
      const seed = i * 97.13;
      const speed = 620 + (i % 7) * 80;
      const x = ((seed * 31.7 + now * speed * slant * 0.65) % (a.w + 160)) - 80;
      const y = ((seed * 17.3 + now * speed) % (a.viewH || (a.h + 80))) - 40;
      const len = 12 + (i % 5) * 5 + weather.rain * 9;
      c.strokeStyle = "rgba(200,230,250," + (0.16 + weather.rain * 0.34) + ")";
      c.lineWidth = 1 + (i % 3) * 0.4;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - slant * len, y + len); c.stroke();
    }
    c.restore();
  }

  function drawBeacons(now) {
    const markers = [];
    if (onboard > 0 || saved < total) {
      for (const sv of survivors) if (sv.state === "waiting") markers.push({ x: sv.x, y: sv.y, color: "#ffd27a", harbor: false });
    }
    if (onboard > 0) markers.push({ x: HARBOR.x + 20, y: HARBOR.y, color: "#9ff2c8", harbor: true });
    for (const m of markers) {
      const s = w2s(m.x, m.y);
      const pad = 26;
      const vx = clamp(s.x, pad, a.w - pad), vy = clamp(s.y, pad, Math.min(viewAvail, a.h) - pad);
      const offscreen = Math.abs(vx - s.x) > 2 || Math.abs(vy - s.y) > 2;
      const pulse = 0.65 + 0.35 * Math.sin(now * 4 + m.x * 0.01);
      c.save();
      c.globalAlpha = (m.harbor ? 0.85 : 0.8) * (offscreen ? 0.9 : 0.7) * pulse;
      if (offscreen) {
        const ang = Math.atan2(s.y - vy, s.x - vx);
        c.translate(vx, vy);
        c.rotate(ang);
        c.fillStyle = m.color;
        c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, -6); c.lineTo(-3, 0); c.lineTo(-6, 6); c.closePath(); c.fill();
        c.strokeStyle = "rgba(4,14,22,.8)"; c.lineWidth = 1.5; c.stroke();
      } else {
        c.strokeStyle = m.color; c.lineWidth = 2;
        c.beginPath(); c.arc(s.x, s.y, 22 + pulse * 4, 0, 6.3); c.stroke();
        c.beginPath(); c.moveTo(s.x, s.y - 32); c.lineTo(s.x - 5, s.y - 40); c.lineTo(s.x + 5, s.y - 40); c.closePath();
        c.fillStyle = m.color; c.fill();
      }
      c.restore();
    }
  }

  function drawJoystick() {
    if (!joystick.active) return;
    const dx = joystick.x - joystick.sx, dy = joystick.y - joystick.sy;
    const dist = Math.hypot(dx, dy);
    const maxR = 46;
    const k = dist > maxR ? maxR / dist : 1;
    const kx = joystick.sx + dx * k, ky = joystick.sy + dy * k;
    c.save();
    c.globalAlpha = 0.55;
    c.fillStyle = "rgba(8,24,34,.55)";
    c.beginPath(); c.arc(joystick.sx, joystick.sy, 58, 0, 6.3); c.fill();
    c.strokeStyle = "rgba(180,235,245,.55)"; c.lineWidth = 2;
    c.beginPath(); c.arc(joystick.sx, joystick.sy, 58, 0, 6.3); c.stroke();
    c.fillStyle = "rgba(210,245,250,.75)";
    c.beginPath(); c.arc(kx, ky, 22, 0, 6.3); c.fill();
    c.strokeStyle = "rgba(8,24,34,.6)"; c.beginPath(); c.arc(kx, ky, 22, 0, 6.3); c.stroke();
    c.restore();
  }

  function draw(now) {
    weather = WEATHER[mission.weather] || WEATHER.clear;
    computeCamera();
    // Screen background
    c.fillStyle = "#041b28";
    c.fillRect(0, 0, a.w, a.h);

    let sx = 0, sy = 0;
    if (shake > 0 && !a.reduceMotion) { sx = Math.sin(now * 87) * shake * 4; sy = Math.cos(now * 71) * shake * 3; }

    c.save();
    c.translate(sx, sy);
    // World transform
    c.save();
    c.translate(offX, offY);
    c.scale(scale, scale);
    drawWater(now);
    // Currents below everything else
    for (const cur of currents) drawCurrent(cur, now);
    drawHarbor(now);
    // Buoys
    for (const ob of buoys) {
      const bob = Math.sin(now * 2.2 + ob.phase) * 2;
      c.fillStyle = "rgba(0,0,0,.22)"; c.beginPath(); c.ellipse(ob.x, ob.y + 6, ob.r * 1.1, ob.r * 0.6, 0, 0, 6.3); c.fill();
      c.fillStyle = "#d9432f"; c.beginPath(); c.arc(ob.x, ob.y + bob, ob.r, 0, 6.3); c.fill();
      c.fillStyle = "#f5efe6"; c.beginPath(); c.arc(ob.x, ob.y + bob, ob.r * 0.62, Math.PI, 2 * Math.PI); c.fill();
      c.fillStyle = "#ffe9a8";
      c.globalAlpha = 0.45 + 0.4 * Math.max(0, Math.sin(now * 3 + ob.phase));
      c.beginPath(); c.arc(ob.x, ob.y + bob - ob.r - 3, 3.4, 0, 6.3); c.fill();
      c.globalAlpha = 1;
      c.fillStyle = "#3a1e18"; c.beginPath(); c.arc(ob.x, ob.y + bob, 3, 0, 6.3); c.fill();
    }
    // Rocks
    for (const ob of rocks) {
      c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(ob.x + 3, ob.y + 4, ob.r * 1.15, ob.r * 0.85, 0, 0, 6.3); c.fill();
      c.fillStyle = "#87949a";
      c.beginPath();
      const pts = 7;
      for (let i = 0; i < pts; i++) {
        const ang = i / pts * Math.PI * 2;
        const rr = ob.r * (0.86 + ((i * 37) % 5) * 0.055);
        const px = ob.x + Math.cos(ang) * rr, py = ob.y + Math.sin(ang) * rr * 0.86;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); c.fill();
      c.strokeStyle = "#b7c3c7"; c.lineWidth = 2; c.beginPath(); c.moveTo(ob.x - ob.r * 0.5, ob.y - ob.r * 0.35); c.lineTo(ob.x - ob.r * 0.05, ob.y - ob.r * 0.6); c.stroke();
      // Foam ring
      c.strokeStyle = "rgba(230,250,255,.3)"; c.lineWidth = 2;
      c.beginPath(); c.arc(ob.x, ob.y, ob.r + 4 + Math.sin(now * 2 + ob.x) * 1.5, 0, 6.3); c.stroke();
    }
    // Islands
    for (const ob of islands) drawIsland(ob);
    // Debris
    for (const ob of debris) {
      c.save();
      c.translate(ob.x, ob.y + Math.sin(now * 1.8 + ob.phase) * 2);
      c.rotate(ob.rot + now * 0.2 * Math.sign(ob.phase || 1));
      c.fillStyle = "#7a5634"; c.beginPath(); c.roundRect(-ob.r * 1.3, -ob.r * 0.42, ob.r * 2.6, ob.r * 0.84, 3); c.fill();
      c.fillStyle = "#a87a4c"; c.fillRect(-ob.r * 0.9, -ob.r * 0.25, ob.r * 1.5, 2);
      c.fillStyle = "#4b3420"; c.beginPath(); c.arc(-ob.r * 0.7, 0, 1.6, 0, 6.3); c.fill();
      c.restore();
    }
    // Wake particles below boat
    for (const p of particles) {
      c.globalAlpha = Math.max(0, Math.min(1, p.life / p.max * 1.7));
      c.fillStyle = p.color;
      c.beginPath(); c.arc(p.x, p.y, p.size, 0, 6.3); c.fill();
    }
    c.globalAlpha = 1;
    // Survivors
    for (const sv of survivors) drawSurvivor(sv, now);
    // Boat
    drawBoat(now);
    // Floats
    for (const f of floats) {
      c.globalAlpha = Math.max(0, Math.min(1, f.life / f.max * 1.8));
      c.fillStyle = "rgba(4,14,20,.72)";
      c.font = "800 15px system-ui, sans-serif";
      c.textAlign = "center"; c.textBaseline = "middle";
      const tw = c.measureText(f.text).width + 14;
      c.beginPath(); c.roundRect(f.x - tw / 2, f.y - 11, tw, 22, 11); c.fill();
      c.fillStyle = f.color;
      c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;
    c.restore(); // world

    // Weather overlays in screen space
    if (weather.tint) { c.fillStyle = weather.tint; c.fillRect(0, 0, a.w, a.h); }
    // Wind streaks
    if (weather.streaks > 0) {
      const wDir = mission.windDir ?? weather.windDir;
      c.save();
      c.strokeStyle = "rgba(225,245,255,.16)";
      c.lineWidth = 1.6;
      for (let i = 0; i < 16; i++) {
        const yy = ((i * 71 + now * 40) % (viewAvail + 80)) - 40;
        const xx = ((i * 197 + now * (120 + weather.streaks * 150)) % (a.w + 240)) - 120;
        const len = 40 + (i % 4) * 24 + weather.streaks * 40;
        c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + Math.cos(wDir) * len, yy + Math.sin(wDir) * len * 0.5); c.stroke();
      }
      c.restore();
    }
    // Fog layer with a clear window around the boat
    if (weather.fog > 0.15) {
      const bs = w2s(boat.x, boat.y);
      const opacity = Math.min(0.92, 0.5 + weather.fog * 0.5);
      if (ensureFog()) {
        fogCtx.setTransform(1, 0, 0, 1, 0, 0);
        fogCtx.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
        fogCtx.fillStyle = "rgba(188,206,210," + opacity + ")";
        fogCtx.fillRect(0, 0, fogCanvas.width, fogCanvas.height);
        fogCtx.globalCompositeOperation = "destination-out";
        const radius = Math.max(140, 250 * scale);
        const g = fogCtx.createRadialGradient(bs.x, bs.y, radius * 0.25, bs.x, bs.y, radius);
        g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(0.62, "rgba(0,0,0,.82)"); g.addColorStop(1, "rgba(0,0,0,0)");
        fogCtx.fillStyle = g;
        fogCtx.beginPath(); fogCtx.arc(bs.x, bs.y, radius, 0, 6.3); fogCtx.fill();
        fogCtx.globalCompositeOperation = "source-over";
        c.drawImage(fogCanvas, 0, 0, a.w, a.h);
      } else {
        c.fillStyle = "rgba(188,206,210," + (opacity * 0.35) + ")";
        c.fillRect(0, 0, a.w, a.h);
      }
    }
    drawRain(now);
    // Lightning
    if (weather.lightning > 0 && !a.reduceMotion) {
      const l = Math.pow(Math.max(0, Math.sin(now * 1.7 + Math.sin(now * 0.6) * 2.2) * Math.sin(now * 5.9 + 0.7)), 8);
      if (l > 0.02) { c.fillStyle = "rgba(220,240,255," + (l * 0.22 * weather.lightning) + ")"; c.fillRect(0, 0, a.w, a.h); }
    }
    // Hit flash
    if (flash > 0 && !a.reduceMotion) { c.fillStyle = "rgba(255,120,90," + (flash * 0.3) + ")"; c.fillRect(0, 0, a.w, a.h); }
    // Beacons stay visible above weather so survivors can be found in fog.
    if (mode === "playing") {
      drawBeacons(now);
      drawJoystick();
    }
    // Soft vignette
    const vig = c.createRadialGradient(a.w / 2, viewAvail / 2, Math.min(a.w, viewAvail) * 0.42, a.w / 2, viewAvail / 2, Math.max(a.w, viewAvail) * 0.8);
    vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, "rgba(0,0,0,.34)");
    c.fillStyle = vig; c.fillRect(0, 0, a.w, a.h);
    c.restore();
  }

  function snapshot() {
    return {
      mode, mission: missionIndex, missionName: mission.name, weather: mission.weather, weatherLabel: weather.label, difficulty: diff.key,
      boat: { x: boat.x, y: boat.y, angle: boat.angle, vx: boat.vx, vy: boat.vy, speed: Math.hypot(boat.vx, boat.vy) },
      hull, maxHull: maxHull(), capacity: capacity(), onboard, saved, total,
      survivors: survivors.map(s => ({ x: s.x, y: s.y, state: s.state })),
      harbor: { ...HARBOR }, start: { ...START },
      time, par: parTime, limit: limitTime, stars: currentStars(time),
      islands: islands.map(o => ({ ...o })), rocks: rocks.map(o => ({ ...o })), buoys: buoys.map(o => ({ ...o })),
      debris: debris.map(o => ({ ...o })), currents: currents.map(o => ({ ...o })),
      wind: { x: Math.cos(mission.windDir ?? weather.windDir) * windNow(), y: Math.sin(mission.windDir ?? weather.windDir) * windNow(), mag: windNow() },
      joystick: { active: joystick.active, thrust: joystick.thrust, steer: joystick.steer, moved: joystick.moved },
      coins: progress.coins,
      stats: { thrust: thrustPower(), turn: turnPower(), damageMult: damageMult(), hullMax: maxHull(), capacity: capacity() },
      upgrades: { ...progress.upgrades },
      progress: {
        unlocked: progress.unlocked, coins: progress.coins, difficulty: progress.difficulty,
        upgrades: { ...progress.upgrades }, bests: progress.bests.map(b => ({ easy: b.easy ? { ...b.easy } : null, normal: b.normal ? { ...b.normal } : null, hard: b.hard ? { ...b.hard } : null }))
      },
      result
    };
  }

  resize(a.w || 390, a.h || 720);
  // Fill initial mission data so menu rendering shows a calm harbor preview.
  mission = MISSIONS[0]; weather = WEATHER[mission.weather]; diff = DIFFS[progress.difficulty];
  islands = mission.islands.map(o => ({ ...o })); rocks = mission.rocks.map(o => ({ ...o }));
  buoys = mission.buoys.map((o, i) => ({ ...o, phase: i * 1.7 })); debris = mission.debris.map((o, i) => ({ ...o, phase: i * 0.9, rot: i * 0.7 }));
  currents = mission.currents.map(o => ({ ...o })); survivors = mission.survivors.map((s, i) => ({ x: s.x, y: s.y, state: "waiting", phase: i * 1.3 }));
  total = survivors.length; hull = 100; parTime = mission.par; limitTime = mission.limit;
  for (let i = 0; i < 26; i++) waves.push({ x: Math.random() * W, y: Math.random() * H, len: 30 + Math.random() * 70, ph: Math.random() * 6.28, sp: 8 + Math.random() * 16 });

  const handlers = {
    help: "Drive the rescue boat with WASD or the arrow keys, or drag on the water. Slow down near survivors to pick them up and inside the harbor ring to drop them off. Space rings the bell. P pauses.",
    menu,
    start: () => startMission(missionIndex),
    update,
    draw,
    key,
    down,
    move,
    up,
    resize,
    snapshot
  };
  a.run(handlers);
  if (typeof window !== "undefined") window.__turboState = snapshot;
})();
