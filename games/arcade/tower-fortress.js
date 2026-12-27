// Tower Fortress: an original lane-based tower defense game.
// All armies, fortresses, towers, art, sounds and music belong to TurboGames.
(() => {
  "use strict";
  const W = 960, H = 560, TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const hz = midi => 440 * 2 ** ((midi - 69) / 12);

  const MAPS = [
    {
      name: "Moss Gate", theme: { bg: ["#164d55", "#071c27"], ground: "#1d5c55", leaf: "#2f8c68", rock: "#426b70", road: "#c29867", edge: "#6f523c", line: "#ffe6ad", accent: "#ffd166" },
      path: [[-24, 286], [186, 286], [186, 146], [468, 146], [468, 410], [716, 410], [716, 276], [984, 276]],
      pads: [[92, 162], [290, 250], [566, 242], [836, 146], [836, 404], [562, 106]]
    },
    {
      name: "Ember Bridge", theme: { bg: ["#502b39", "#1c101d"], ground: "#5b303c", leaf: "#9a4948", rock: "#6d454f", road: "#b89576", edge: "#5b3e39", line: "#ffe4ba", accent: "#ffad5a" },
      path: [[-24, 116], [148, 116], [148, 438], [356, 438], [356, 170], [598, 170], [598, 430], [820, 430], [820, 276], [984, 276]],
      pads: [[72, 286], [270, 256], [472, 300], [682, 284], [876, 140], [762, 104]]
    },
    {
      name: "Sky Citadel", theme: { bg: ["#243b69", "#0d1733"], ground: "#36507d", leaf: "#5b86ad", rock: "#7988a8", road: "#d6c6b0", edge: "#706988", line: "#fff2d4", accent: "#8de4ff" },
      path: [[-24, 84], [124, 84], [124, 478], [338, 478], [338, 252], [560, 252], [560, 84], [786, 84], [786, 462], [984, 462]],
      pads: [[58, 280], [238, 126], [238, 398], [452, 402], [456, 120], [676, 310], [858, 224], [862, 516]]
    }
  ];
  const BASE = {
    bolt: { name: "Bolt", range: 132, damage: 19, rate: 0.72, bulletSpeed: 480, splash: 0, slow: 0, slowDur: 0, pierce: false, color: "#77dcff" },
    frost: { name: "Frost", range: 118, damage: 7, rate: 1.25, bulletSpeed: 380, splash: 0, slow: 0.5, slowDur: 1.8, pierce: false, color: "#bdfff6" },
    cannon: { name: "Cannon", range: 142, damage: 34, rate: 0.62, bulletSpeed: 310, splash: 62, slow: 0, slowDur: 0, pierce: false, color: "#ffd27a" }
  };
  const COSTS = { bolt: { build: 60, path: [95, 160] }, frost: { build: 70, path: [95, 165] }, cannon: { build: 85, path: [110, 185] } };
  const SPEC_NAMES = {
    bolt: { A: "Twin Bolts", B: "Longshot" },
    frost: { A: "Deep Freeze", B: "Blizzard" },
    cannon: { A: "Cluster", B: "Siege" }
  };
  const ENEMY_TYPES = {
    runner: { hp: 32, speed: 90, reward: 6, leak: 1, armor: 0, r: 10, color: "#b18cff" },
    grunt: { hp: 60, speed: 56, reward: 8, leak: 1, armor: 0, r: 12, color: "#74d483" },
    brute: { hp: 155, speed: 38, reward: 16, leak: 2, armor: 0, r: 16, color: "#ff8d6b" },
    shield: { hp: 112, speed: 48, reward: 12, leak: 1, armor: 0.32, r: 13, color: "#7fa6d9" },
    boss: { hp: 520, speed: 26, reward: 90, leak: 6, armor: 0.18, r: 24, color: "#d15bff" }
  };
  const TOTAL_WAVES = 12;
  const MELODY = [62, 65, 69, 74, 72, 69, 67, 65, 62, 65, 69, 72, 77, 74, 72, 69, 67, 70, 74, 79, 77, 74, 72, 70, 69, 72, 74, 77, 74, 72, 69, null];
  const BASS = [38, 38, 41, 43, 41, 38, 36, 38];

  function towerSpecs(type, tier, spec) {
    const s = { ...BASE[type] };
    if (tier >= 2) {
      if (type === "bolt") {
        if (spec === "A") { s.damage *= 1.35; s.rate *= 1.32; s.range *= 1.05; }
        else { s.damage *= 1.72; s.rate *= 0.95; s.range *= 1.28; s.pierce = true; }
        if (tier >= 3) {
          if (spec === "A") { s.damage *= 1.38; s.rate *= 1.15; s.range *= 1.06; }
          else { s.damage *= 1.45; s.range *= 1.12; s.rate *= 1.08; }
        }
      } else if (type === "frost") {
        if (spec === "A") { s.slow = 0.68; s.slowDur = 2.4; s.damage *= 1.25; s.range *= 1.04; }
        else { s.splash = 78; s.slow = 0.42; s.slowDur = 1.8; s.range *= 1.18; s.damage *= 0.9; s.rate *= 1.08; }
        if (tier >= 3) {
          if (spec === "A") { s.slow = 0.78; s.slowDur = 2.8; s.damage *= 1.35; s.range *= 1.08; }
          else { s.splash = 108; s.slow = 0.55; s.slowDur = 2.1; s.damage *= 1.2; s.rate *= 1.1; }
        }
      } else {
        if (spec === "A") { s.splash *= 1.32; s.damage *= 1.3; s.rate *= 0.95; }
        else { s.range *= 1.25; s.damage *= 1.45; s.rate *= 1.15; s.splash *= 0.92; }
        if (tier >= 3) {
          if (spec === "A") { s.splash *= 1.18; s.damage *= 1.35; s.rate *= 1.06; }
          else { s.range *= 1.1; s.damage *= 1.4; s.rate *= 1.12; }
        }
      }
    }
    return s;
  }
  function upgradeCost(tower) {
    return COSTS[tower.type].path[tower.tier === 1 ? 0 : 1];
  }
  function compileMap(def, index) {
    const segs = [];
    let total = 0;
    for (let i = 0; i < def.path.length - 1; i++) {
      const a = def.path[i], b = def.path[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segs.push({ a, b, len, start: total, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) });
      total += len;
    }
    return { ...def, index, segs, total };
  }
  function pathPoint(map, d) {
    d = clamp(d, 0, map.total);
    let seg = map.segs[map.segs.length - 1];
    for (const s of map.segs) if (d <= s.start + s.len) { seg = s; break; }
    const t = seg.len ? clamp((d - seg.start) / seg.len, 0, 1) : 0;
    return { x: seg.a[0] + (seg.b[0] - seg.a[0]) * t, y: seg.a[1] + (seg.b[1] - seg.a[1]) * t, angle: seg.angle };
  }
  function waveArmy(mapIndex, wave) {
    const events = [];
    const add = (type, count, gap, delay) => {
      for (let i = 0; i < count; i++) events.push({ t: delay + i * gap, type });
    };
    add("grunt", 3 + Math.ceil(wave * 0.9), 0.78, 0.4);
    if (wave >= 2) add("runner", 1 + Math.ceil(wave * 0.55), 0.42, 1.2);
    if (wave >= 3 && wave % 2 === 1) add("brute", 1 + Math.floor((wave - 1) / 4), 1.3, 1.7);
    if (wave >= 4) add("shield", 1 + Math.floor(wave / 3), 0.95, 2.2);
    if (wave === 6) add("boss", 1, 1, 3.0);
    if (wave === 12) { add("boss", 1, 1, 2.2); add("brute", 2, 1.2, 6.0); }
    events.sort((a, b) => a.t - b.t);
    return events;
  }
  function enemyStats(type, mapIndex, wave) {
    const b = ENEMY_TYPES[type];
    let hp = b.hp * (1 + 0.12 * (wave - 1) + 0.16 * mapIndex);
    if (type === "boss") hp *= wave >= 12 ? 1.55 : 0.8;
    return {
      hp, maxHp: hp, speed: b.speed * (1 + 0.04 * mapIndex), reward: Math.round(b.reward * (1 + 0.03 * wave)),
      leak: b.leak, armor: b.armor, r: b.r, color: b.color
    };
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { MAPS, TOTAL_WAVES, towerSpecs, upgradeCost, compileMap, pathPoint, waveArmy, enemyStats, COSTS, BASE };
    return;
  }

  const a = createArcade("tower-fortress", "Tower Fortress");
  const c = a.ctx;
  const help = "Build towers beside the road, then hold every wave. Tap a stone pad or use the arrow keys to select one. Pick Bolt, Frost or Cannon, then choose Path A or Path B at tier two. Start each wave when you are ready.";

  const [boltBtn, frostBtn, cannonBtn, pathABtn, pathBBtn, waveBtn] = a.controls([
    ["Bolt", () => buildTower("bolt")],
    ["Frost", () => buildTower("frost")],
    ["Cannon", () => buildTower("cannon")],
    ["Path A", () => specialA()],
    ["Path B", () => specialB()],
    ["Start wave", () => launchWave()]
  ]);

  let progress = loadProgress();
  let mapIndex = 0, map = compileMap(MAPS[0], 0), run = null;
  let selectedPad = -1, phase = "prep", wave = 1, gold = 0, lives = 20;
  let prepTimer = 0, waveTime = 0, spawnQueue = [], spawnIndex = 0, enemies = [], projectiles = [], particles = [];
  let nextId = 1, finished = false, toast = "", toastT = 0, uiTimer = 0, toneGap = 0;
  let musicOn = a.read("music", true) !== false, musicStep = 0, musicTimer = 0;
  const achieved = new Set();
  const layout = { scale: 1, ox: 0, oy: 0 };

  function loadProgress() {
    const raw = a.read("progress", null);
    const p = { unlocked: 1, stars: [0, 0, 0], bestWave: [0, 0, 0] };
    if (raw && typeof raw === "object") {
      p.unlocked = clamp(Math.floor(Number(raw.unlocked) || 1), 1, MAPS.length);
      for (let i = 0; i < MAPS.length; i++) {
        p.stars[i] = clamp(Math.floor(Number(raw.stars?.[i]) || 0), 0, 3);
        p.bestWave[i] = clamp(Math.floor(Number(raw.bestWave?.[i]) || 0), 0, TOTAL_WAVES);
      }
    }
    return p;
  }
  function saveProgress() { a.save("progress", progress); }
  function unlockAchievement(id) {
    if (achieved.has(id)) return;
    achieved.add(id);
    a.postAchievement(id);
  }
  function say(text) { toast = text; toastT = 2.2; a.announce(text); }
  function sfx(freq, dur = 0.1, type = "sine", level = 0.07, endHz = freq) {
    if (toneGap > 0) return;
    toneGap = 0.055;
    a.tone(freq, dur, type, level, endHz);
  }
  function updateMusic(dt) {
    if (!musicOn) return;
    musicTimer -= dt;
    if (musicTimer > 0) return;
    const step = musicStep % MELODY.length;
    const note = MELODY[step];
    if (note) a.tone(hz(note), 0.34, "triangle", 0.02);
    if (step % 4 === 0) a.tone(hz(BASS[(step / 4) % BASS.length]), 0.56, "sine", 0.028);
    musicStep++;
    musicTimer = 0.25;
  }
  function computeLayout() {
    const w = a.w, h = a.h;
    const compact = w > h * 1.55 && h < 460;
    const bottom = a.playing && !compact ? 96 : 0;
    const right = a.playing && compact ? 88 : 0;
    const availW = Math.max(40, w - right), availH = Math.max(40, h - bottom);
    layout.scale = Math.min(availW / W, availH / H);
    layout.ox = (availW - W * layout.scale) / 2;
    layout.oy = (availH - H * layout.scale) / 2;
    layout.compact = compact;
  }
  function toWorld(p) {
    computeLayout();
    return { x: (p.x - layout.ox) / layout.scale, y: (p.y - layout.oy) / layout.scale };
  }

  function readCurrent() {
    const raw = a.read("current", null);
    if (!raw || typeof raw !== "object") return null;
    const m = Math.floor(Number(raw.map));
    if (!Number.isInteger(m) || m < 0 || m >= MAPS.length) return null;
    const wv = Math.floor(Number(raw.wave));
    if (!Number.isInteger(wv) || wv < 1 || wv > TOTAL_WAVES) return null;
    const g = Math.floor(Number(raw.gold)), l = Math.floor(Number(raw.lives));
    if (!Number.isFinite(g) || g < 0 || !Number.isFinite(l) || l < 1) return null;
    const towers = [];
    for (const item of Array.isArray(raw.towers) ? raw.towers.slice(0, 12) : []) {
      if (!item || typeof item !== "object") continue;
      const pad = Math.floor(Number(item.pad));
      if (!Number.isInteger(pad) || pad < 0 || pad >= MAPS[m].pads.length) continue;
      if (!Object.hasOwn(COSTS, item.type)) continue;
      let tier = Math.floor(Number(item.tier) || 1);
      tier = clamp(tier, 1, 3);
      let spec = tier >= 2 && (item.spec === "A" || item.spec === "B") ? item.spec : null;
      if (tier >= 2 && !spec) tier = 1;
      let invested = Math.floor(Number(item.invested) || COSTS[item.type].build);
      invested = clamp(invested, 0, 2000);
      towers.push({ pad, type: item.type, tier, spec, invested });
    }
    return { map: m, wave: wv, gold: g, lives: l, towers };
  }
  function saveCurrent() {
    if (!run || finished) return;
    a.save("current", {
      map: mapIndex, wave, gold, lives,
      towers: run.pads.map((pad, i) => pad.tower ? { pad: i, type: pad.tower.type, tier: pad.tower.tier, spec: pad.tower.spec, invested: pad.tower.invested } : null).filter(Boolean)
    });
  }

  function menu() {
    mapIndex = 0; map = compileMap(MAPS[0], 0); run = null; finished = true; selectedPad = -1;
    computeLayout();
    const cleared = progress.stars.filter(s => s > 0).length;
    a.stats("Tower defense", MAPS.length + " fortresses", cleared + " cleared");
    const choices = [];
    const current = readCurrent();
    if (current) choices.push(["Continue " + MAPS[current.map].name + " · wave " + current.wave, () => resumeRun(current)]);
    MAPS.forEach((m, i) => {
      const unlocked = i === 0 || progress.unlocked >= i + 1;
      const stars = progress.stars[i];
      const label = m.name + (unlocked ? (stars ? " · " + "*".repeat(stars) + " · best wave " + progress.bestWave[i] : " · New") : " · Locked");
      const style = "map-choice" + (!current && i === 0 ? " primary" : "");
      choices.push([label, unlocked ? () => startRun(i) : null, style]);
    });
    choices.push(["How to play", showHelp]);
    choices.push(["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound(); menu(); }]);
    choices.push(["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("music", musicOn); menu(); }]);
    a.show("Tower Fortress", "Defend the gates", "Build towers along the road and hold twelve waves on three fortresses.", choices);
    refreshButtons();
  }
  function showHelp() {
    a.show("How to play", "Tower Fortress", help + " Bolt towers hit one target. Frost towers slow enemies. Cannon towers splash nearby foes. Each tower can follow Path A or Path B at tier two, then upgrade once more. Enemies that reach the gate cost lives; lose all lives and the fortress falls.", [["Back", menu]], "help");
  }

  function resetRunState() {
    enemies = []; projectiles = []; particles = []; spawnQueue = []; spawnIndex = 0;
    waveTime = 0; finished = false; selectedPad = -1; toast = ""; toastT = 0; uiTimer = 0; toneGap = 0;
    musicStep = 0; musicTimer = 0;
  }
  function startRun(index) {
    mapIndex = clamp(Math.floor(Number(index) || 0), 0, MAPS.length - 1);
    map = compileMap(MAPS[mapIndex], mapIndex);
    run = { pads: map.pads.map(([x, y]) => ({ x, y, tower: null })), map };
    gold = 230; lives = 20; wave = 1;
    resetRunState();
    a.play();
    computeLayout();
    beginPrep();
    say(MAPS[mapIndex].name + ". Build towers before the first wave.");
  }
  function resumeRun(data) {
    const cur = data || readCurrent();
    if (!cur) return false;
    mapIndex = cur.map;
    map = compileMap(MAPS[mapIndex], mapIndex);
    run = { pads: map.pads.map(([x, y]) => ({ x, y, tower: null })), map };
    for (const t of cur.towers) {
      run.pads[t.pad].tower = { type: t.type, tier: t.tier, spec: t.spec, cd: 0, invested: t.invested, angle: 0 };
    }
    gold = cur.gold; lives = cur.lives; wave = cur.wave;
    resetRunState();
    a.play();
    computeLayout();
    phase = "prep"; prepTimer = 10;
    refreshButtons(); updateHud();
    say("Wave " + wave + " resumes. The road is quiet for a moment.");
    return true;
  }
  function beginPrep() {
    phase = "prep"; prepTimer = wave === 1 ? 12 : 8; waveTime = 0; spawnQueue = []; spawnIndex = 0;
    saveCurrent(); refreshButtons(); updateHud();
  }
  function launchWave() {
    if (!run || finished || phase !== "prep") return false;
    phase = "wave"; waveTime = 0; spawnQueue = waveArmy(mapIndex, wave); spawnIndex = 0;
    sfx(330, 0.16, "triangle", 0.09, 440);
    say("Wave " + wave + " is on the road!");
    refreshButtons(); updateHud();
    return true;
  }
  function selectedTower() {
    if (!run || selectedPad < 0) return null;
    return run.pads[selectedPad]?.tower || null;
  }
  function selectPad(index) {
    if (!run) return;
    selectedPad = ((Math.floor(index) % run.pads.length) + run.pads.length) % run.pads.length;
    refreshButtons();
    const pad = run.pads[selectedPad];
    const info = pad.tower ? BASE[pad.tower.type].name + " tower, tier " + pad.tower.tier + (pad.tower.spec ? " " + SPEC_NAMES[pad.tower.type][pad.tower.spec] : "") : "Empty build pad";
    a.announce("Pad " + (selectedPad + 1) + ". " + info + ".");
    sfx(480, 0.06, "sine", 0.04, 540);
  }
  function buildTower(type) {
    if (!run || finished || phase === "done") return false;
    if (selectedPad < 0) { say("Select a build pad first."); sfx(180, 0.12, "square", 0.05); return false; }
    const pad = run.pads[selectedPad];
    if (pad.tower) { say("That pad already has a tower."); return false; }
    const cost = COSTS[type].build;
    if (gold < cost) { say("Need " + (cost - gold) + " more gold."); sfx(170, 0.14, "square", 0.06); return false; }
    gold -= cost;
    pad.tower = { type, tier: 1, spec: null, cd: 0, invested: cost, angle: -Math.PI / 2 };
    burst(pad.x, pad.y, BASE[type].color, 10);
    sfx(520, 0.12, "triangle", 0.08, 760);
    say(BASE[type].name + " tower built. Cost " + cost + " gold.");
    saveCurrent(); refreshButtons(); updateHud();
    return true;
  }
  function specialA() {
    if (!run || finished) return false;
    const t = selectedTower();
    if (!t) { say("Select a tower to upgrade."); return false; }
    if (t.tier === 3) { say("This tower is fully upgraded."); return false; }
    const cost = upgradeCost(t);
    if (gold < cost) { say("Need " + (cost - gold) + " more gold for this upgrade."); sfx(170, 0.14, "square", 0.06); return false; }
    gold -= cost; t.invested += cost;
    if (t.tier === 1) { t.tier = 2; t.spec = "A"; say(BASE[t.type].name + " follows Path A: " + SPEC_NAMES[t.type].A + "."); }
    else { t.tier = 3; say(SPEC_NAMES[t.type][t.spec] + " reaches its final tier."); }
    const pad = run.pads[selectedPad];
    burst(pad.x, pad.y, BASE[t.type].color, 12);
    sfx(640, 0.16, "triangle", 0.09, 940);
    saveCurrent(); refreshButtons(); updateHud();
    return true;
  }
  function specialB() {
    if (!run || finished) return false;
    const t = selectedTower();
    if (!t) { say("Select a tower to upgrade."); return false; }
    if (t.tier === 1) {
      const cost = upgradeCost(t);
      if (gold < cost) { say("Need " + (cost - gold) + " more gold for this upgrade."); sfx(170, 0.14, "square", 0.06); return false; }
      gold -= cost; t.invested += cost; t.tier = 2; t.spec = "B";
      const pad = run.pads[selectedPad];
      burst(pad.x, pad.y, BASE[t.type].color, 12);
      sfx(640, 0.16, "triangle", 0.09, 940);
      say(BASE[t.type].name + " follows Path B: " + SPEC_NAMES[t.type].B + ".");
    } else if (t.tier === 2) {
      const refund = Math.floor(t.invested * 0.6);
      gold += refund; run.pads[selectedPad].tower = null;
      burst(run.pads[selectedPad].x, run.pads[selectedPad].y, "#ffe0a0", 8);
      sfx(320, 0.14, "sine", 0.07, 200);
      say("Tower sold for " + refund + " gold.");
    } else { say("This tower is fully upgraded."); return false; }
    saveCurrent(); refreshButtons(); updateHud();
    return true;
  }
  function refreshButtons() {
    if (!boltBtn) return;
    const t = selectedTower();
    const pad = run && selectedPad >= 0 ? run.pads[selectedPad] : null;
    const open = Boolean(pad && !pad.tower) && !finished;
    boltBtn.disabled = !(open && gold >= COSTS.bolt.build);
    frostBtn.disabled = !(open && gold >= COSTS.frost.build);
    cannonBtn.disabled = !(open && gold >= COSTS.cannon.build);
    if (t) {
      pathABtn.textContent = t.tier === 1 ? "Path A" : t.tier === 2 ? "Upgrade" : "Maxed";
      pathBBtn.textContent = t.tier === 1 ? "Path B" : t.tier === 2 ? "Sell" : "Maxed";
      pathABtn.disabled = finished || t.tier >= 3 || gold < upgradeCost(t);
      pathBBtn.disabled = finished || t.tier >= 3 || (t.tier === 1 && gold < upgradeCost(t));
    } else {
      pathABtn.textContent = "Path A"; pathBBtn.textContent = "Path B";
      pathABtn.disabled = true; pathBBtn.disabled = true;
    }
    waveBtn.textContent = phase === "prep" && !finished ? "Start wave" : phase === "wave" ? "Wave " + wave + "/" + TOTAL_WAVES : "Wave";
    waveBtn.disabled = finished || phase !== "prep" || !run;
  }
  function updateHud() {
    if (!run || !map) {
      a.stats("Tower defense", MAPS.length + " fortresses", progress.stars.filter(s => s > 0).length + " cleared");
      return;
    }
    const phaseText = phase === "prep" ? "Wave " + wave + " in " + Math.max(0, Math.ceil(prepTimer)) + "s" : phase === "wave" ? "Wave " + wave + "/" + TOTAL_WAVES : "Report";
    a.stats(map.name + " · " + phaseText, gold + " gold", lives + " lives");
  }

  function spawnEnemy(ev) {
    const s = enemyStats(ev.type, mapIndex, wave);
    const start = pathPoint(map, 0);
    enemies.push({
      id: nextId++, type: ev.type, x: start.x, y: start.y, angle: start.angle, dist: 0,
      hp: s.hp, maxHp: s.maxHp, speed: s.speed, reward: s.reward, leak: s.leak, armor: s.armor, r: s.r, color: s.color,
      slowT: 0, slowFactor: 1, dead: false, hitFlash: 0
    });
  }
  function burst(x, y, color, count) {
    const n = Math.max(2, Math.round(count * (a.particleRate ?? 1)));
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * TAU, sp = 20 + Math.random() * 80;
      particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, t: 0.35 + Math.random() * 0.25, life: 0, r: 2 + Math.random() * 3, color });
    }
  }
  function impact(p, target) {
    const apply = (e) => {
      if (!e || e.dead) return;
      const dealt = p.damage * (p.pierce ? 1 : (1 - clamp(e.armor, 0, 0.85)));
      e.hp -= dealt; e.hitFlash = 0.12;
      if (p.slow > 0) {
        const mult = 1 - p.slow;
        e.slowFactor = e.slowT > 0 ? Math.min(e.slowFactor, mult) : mult;
        e.slowT = Math.max(e.slowT, p.slowDur);
      }
      if (e.hp <= 0) {
        e.dead = true; gold += e.reward;
        burst(e.x, e.y, e.color, e.type === "boss" ? 22 : 9);
        if (e.type === "boss") sfx(130, 0.35, "sawtooth", 0.12, 45);
        else sfx(300 + Math.random() * 120, 0.08, "triangle", 0.045, 180);
      }
    };
    if (p.splash > 0) {
      for (const e of enemies) if (!e.dead && dist(e.x, e.y, p.x, p.y) <= p.splash + e.r) apply(e);
      burst(p.x, p.y, p.color, 14);
      if (p.type === "cannon") sfx(120, 0.15, "triangle", 0.06, 60);
    } else {
      apply(target);
      burst(p.x, p.y, p.color, 5);
    }
  }
  function updateEnemies(dt) {
    for (const e of enemies) {
      if (e.dead) continue;
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowFactor = 1; }
      e.dist += e.speed * (e.slowT > 0 ? e.slowFactor : 1) * dt;
      if (e.dist >= map.total) {
        e.dead = true; lives -= e.leak;
        burst(map.path[map.path.length - 1][0], map.path[map.path.length - 1][1], "#ff6a6a", 10);
        sfx(150, 0.22, "sawtooth", 0.1, 80);
        say(e.type === "boss" ? "The boss broke through! -" + e.leak + " lives" : "An enemy reached the gate! -" + e.leak + " lives");
        if (lives <= 0) { lives = 0; endDefeat(); return; }
      } else {
        const p = pathPoint(map, e.dist);
        e.x = p.x; e.y = p.y; e.angle = p.angle;
      }
    }
    enemies = enemies.filter(e => !e.dead);
  }
  function updateTowers(dt) {
    if (!run) return;
    for (const pad of run.pads) {
      const t = pad.tower;
      if (!t) continue;
      t.cd -= dt;
      if (phase !== "wave" || t.cd > 0) continue;
      const s = towerSpecs(t.type, t.tier, t.spec);
      let target = null;
      for (const e of enemies) {
        if (e.dead) continue;
        if (dist(e.x, e.y, pad.x, pad.y) <= s.range + e.r && (!target || e.dist > target.dist)) target = e;
      }
      if (!target) { t.cd = 0; continue; }
      t.cd = 1 / s.rate;
      t.angle = Math.atan2(target.y - (pad.y - 16), target.x - pad.x);
      projectiles.push({
        x: pad.x + Math.cos(t.angle) * 18, y: pad.y - 16 + Math.sin(t.angle) * 18,
        targetId: target.id, speed: s.bulletSpeed, damage: s.damage, splash: s.splash, slow: s.slow, slowDur: s.slowDur,
        pierce: s.pierce, type: t.type, color: s.color, dead: false
      });
      sfx(t.type === "bolt" ? 720 : t.type === "frost" ? 880 : 190, 0.07, t.type === "cannon" ? "triangle" : "sine", 0.035, t.type === "cannon" ? 90 : 620);
    }
  }
  function updateProjectiles(dt) {
    for (const p of projectiles) {
      if (p.dead) continue;
      const target = enemies.find(e => e.id === p.targetId && !e.dead);
      if (!target) { p.dead = true; continue; }
      const dx = target.x - p.x, dy = target.y - p.y, d = Math.hypot(dx, dy);
      const step = p.speed * dt;
      if (d <= step + target.r * 0.5) {
        p.x = target.x; p.y = target.y; p.dead = true; impact(p, target);
      } else {
        p.x += dx / d * step; p.y += dy / d * step;
      }
    }
    projectiles = projectiles.filter(p => !p.dead);
  }
  function updateParticles(dt) {
    for (const pt of particles) { pt.life += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vx *= Math.exp(-3 * dt); pt.vy *= Math.exp(-3 * dt); }
    particles = particles.filter(pt => pt.life < pt.t);
  }
  function completeWave() {
    const bonus = 20 + wave * 4;
    gold += bonus;
    progress.bestWave[mapIndex] = Math.max(progress.bestWave[mapIndex], wave);
    saveProgress();
    sfx(520, 0.2, "triangle", 0.09, 780);
    if (wave >= TOTAL_WAVES) { endVictory(); return; }
    wave++;
    say("Wave held! +" + bonus + " gold. Prepare for wave " + wave + ".");
    beginPrep();
  }
  function endVictory() {
    finished = true; phase = "done";
    const stars = lives >= 18 ? 3 : lives >= 10 ? 2 : 1;
    progress.stars[mapIndex] = Math.max(progress.stars[mapIndex], stars);
    progress.bestWave[mapIndex] = TOTAL_WAVES;
    progress.unlocked = Math.max(progress.unlocked, Math.min(MAPS.length, mapIndex + 2));
    saveProgress(); a.save("current", null);
    unlockAchievement("tower-fortress-clear");
    [440, 554, 659, 880].forEach((f, i) => a.tone(f, 0.3, "triangle", 0.1, f, i * 0.09));
    refreshButtons(); updateHud();
    const actions = [];
    if (mapIndex < MAPS.length - 1) actions.push(["Next fortress", () => startRun(mapIndex + 1)]);
    actions.push(["Play again", () => startRun(mapIndex)], ["Menu", menu]);
    a.show("Fortress saved!", map.name + " · " + stars + " of 3 stars", "You held all " + TOTAL_WAVES + " waves with " + lives + " lives. Best wave saved. " + (pairsCopy[mapIndex] || ""), actions, "result");
  }
  const pairsCopy = [
    "Moss Gate is secure. Ember Bridge opens next.",
    "Ember Bridge is secure. Sky Citadel opens next.",
    "Every fortress stands. Try a different tower path for a new score."
  ];
  function endDefeat() {
    finished = true; phase = "done";
    const cleared = Math.max(0, wave - 1);
    progress.bestWave[mapIndex] = Math.max(progress.bestWave[mapIndex], cleared);
    saveProgress(); a.save("current", null);
    a.tone(190, 0.45, "sawtooth", 0.11, 70);
    refreshButtons(); updateHud();
    a.show("Fortress fallen", map.name, "You held " + cleared + " of " + TOTAL_WAVES + " waves. Mix Bolt, Frost and Cannon towers, then upgrade along one path.", [["Try again", () => startRun(mapIndex)], ["Menu", menu]], "result");
  }

  function update(dt) {
    if (!run || finished) return;
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    toneGap = Math.max(0, toneGap - dt);
    toastT = Math.max(0, toastT - dt);
    updateMusic(dt);
    if (phase === "prep") {
      prepTimer -= dt;
      if (prepTimer <= 0) launchWave();
    } else if (phase === "wave") {
      waveTime += dt;
      while (spawnIndex < spawnQueue.length && spawnQueue[spawnIndex].t <= waveTime) {
        spawnEnemy(spawnQueue[spawnIndex]); spawnIndex++;
      }
    }
    updateEnemies(dt);
    if (finished) return;
    updateTowers(dt);
    updateProjectiles(dt);
    if (finished) return;
    updateParticles(dt);
    if (phase === "wave" && !finished && spawnIndex >= spawnQueue.length && enemies.length === 0) completeWave();
    uiTimer -= dt;
    if (uiTimer <= 0) { uiTimer = 0.12; refreshButtons(); updateHud(); }
  }

  function key(code) {
    if (!run || finished) return;
    if (code === "ArrowRight" || code === "ArrowDown") { selectPad(selectedPad + 1); return; }
    if (code === "ArrowLeft" || code === "ArrowUp") { selectPad(selectedPad - 1); return; }
    if (code === "Digit1") { buildTower("bolt"); return; }
    if (code === "Digit2") { buildTower("frost"); return; }
    if (code === "Digit3") { buildTower("cannon"); return; }
    if (code === "KeyU") { specialA(); return; }
    if (code === "KeyI") { specialB(); return; }
    if (code === "Enter" || code === "KeyN") { launchWave(); return; }
    if (code === "KeyH") {
      const empty = run.pads.findIndex(p => !p.tower);
      if (empty >= 0) { selectPad(empty); say("Hint: an open build pad is selected. Bolt is cheap, Frost slows, Cannon splashes."); }
      else say("All pads are built. Upgrade a tower along Path A or Path B, or start the wave.");
    }
  }
  function down(p) {
    if (!run || finished) return;
    const w = toWorld(p);
    let best = -1, bestD = 34;
    for (let i = 0; i < run.pads.length; i++) {
      const d = dist(w.x, w.y, run.pads[i].x, run.pads[i].y);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) selectPad(best);
  }

  function roundRect(g, x, y, w, h, r, fill, stroke, lw = 2) {
    g.beginPath(); g.roundRect(x, y, w, h, r);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function pill(g, text, cx, y, bg, ink, size = 15) {
    g.font = "800 " + size + "px system-ui,sans-serif";
    const tw = g.measureText(text).width;
    roundRect(g, cx - tw / 2 - 16, y - size - 8, tw + 32, size + 20, 14, bg, "#ffffff33", 1);
    g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText(text, cx, y);
  }
  function drawBackground(g, now) {
    const th = map.theme;
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, th.bg[0]); grad.addColorStop(1, th.bg[1]);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    let seed = 1973 + mapIndex * 971;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 70; i++) {
      const x = rnd() * W, y = rnd() * H, r = 10 + rnd() * 26;
      g.fillStyle = i % 3 === 0 ? th.leaf + "55" : i % 3 === 1 ? th.rock + "44" : "#00000022";
      g.beginPath(); g.ellipse(x, y, r, r * 0.62, rnd() * TAU, 0, TAU); g.fill();
    }
    for (let i = 0; i < 34; i++) {
      const x = rnd() * W, y = rnd() * H;
      g.fillStyle = i % 2 ? th.leaf : "#ffffff18";
      g.beginPath(); g.arc(x, y, 2 + rnd() * 3, 0, TAU); g.fill();
    }
    // Dashed boundary posts around the field.
    g.strokeStyle = "#ffffff18"; g.lineWidth = 2;
    g.strokeRect(10, 10, W - 20, H - 20);
    // Subtle moving mist.
    g.fillStyle = "#ffffff0b";
    for (let i = 0; i < 3; i++) {
      const x = ((now * (6 + i * 3) + i * 340) % (W + 300)) - 150;
      g.beginPath(); g.ellipse(x, 90 + i * 170, 150, 32, 0, 0, TAU); g.fill();
    }
  }
  function drawPath(g) {
    const th = map.theme;
    g.save(); g.lineJoin = "round"; g.lineCap = "round";
    const trace = () => { g.beginPath(); g.moveTo(map.path[0][0], map.path[0][1]); for (let i = 1; i < map.path.length; i++) g.lineTo(map.path[i][0], map.path[i][1]); };
    trace(); g.strokeStyle = "#00000055"; g.lineWidth = 62; g.stroke();
    trace(); g.strokeStyle = th.edge; g.lineWidth = 52; g.stroke();
    trace(); g.strokeStyle = th.road; g.lineWidth = 44; g.stroke();
    trace(); g.strokeStyle = "#ffffff22"; g.lineWidth = 36; g.stroke();
    trace(); g.setLineDash([13, 18]); g.strokeStyle = th.line; g.lineWidth = 4; g.globalAlpha = 0.62; g.stroke();
    g.setLineDash([]); g.globalAlpha = 1;
    // Start marker and gate.
    const s = map.path[0], e = map.path[map.path.length - 1];
    g.fillStyle = "#0a1b24aa"; g.beginPath(); g.arc(s[0] + 24, s[1], 17, 0, TAU); g.fill();
    g.strokeStyle = th.accent; g.lineWidth = 4; g.stroke();
    g.fillStyle = th.accent; g.beginPath(); g.arc(s[0] + 24, s[1], 5, 0, TAU); g.fill();
    g.save(); g.translate(e[0] - 30, e[1]);
    roundRect(g, -10, -27, 28, 54, 7, "#1a2b36", th.accent, 3);
    roundRect(g, -4, -8, 16, 16, 4, th.accent);
    g.restore();
    g.restore();
  }
  function drawPad(g, pad, index) {
    g.save();
    g.translate(pad.x, pad.y);
    g.fillStyle = "#00000044"; g.beginPath(); g.ellipse(3, 8, 27, 16, 0, 0, TAU); g.fill();
    g.fillStyle = index === selectedPad ? "#315f6e" : "#284652";
    g.beginPath(); g.arc(0, 0, 23, 0, TAU); g.fill();
    g.strokeStyle = index === selectedPad ? "#ffe08a" : "#a4c8d2aa";
    g.lineWidth = index === selectedPad ? 4 : 2; g.stroke();
    if (index === selectedPad) {
      g.setLineDash([5, 5]); g.strokeStyle = "#fff2be"; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, 31, 0, TAU); g.stroke(); g.setLineDash([]);
    }
    if (!pad.tower) {
      g.fillStyle = "#d4ebf166"; g.beginPath();
      g.moveTo(0, -11); g.lineTo(9, 3); g.lineTo(-9, 3); g.closePath(); g.fill();
      g.fillRect(-4, 3, 8, 7);
    }
    g.restore();
  }
  function drawTower(g, pad, now) {
    const t = pad.tower; if (!t) return;
    const s = towerSpecs(t.type, t.tier, t.spec);
    g.save(); g.translate(pad.x, pad.y);
    g.fillStyle = "#00000055"; g.beginPath(); g.ellipse(0, 10, 25, 11, 0, 0, TAU); g.fill();
    // Stone base.
    roundRect(g, -21, 0, 42, 15, 6, "#3b5261", "#86a8b7", 2);
    roundRect(g, -16, -5, 32, 13, 5, "#58788a", "#b4d3de", 1.5);
    const pulse = 1 + Math.sin(now * 2.2 + pad.x) * 0.03;
    g.save(); g.translate(0, -8); g.scale(pulse, pulse);
    if (t.type === "bolt") {
      roundRect(g, -10, -34, 20, 36, 6, "#2c5d7c", "#9be5ff", 2);
      roundRect(g, -15, -40, 30, 10, 4, "#8cdeff", "#d8f7ff", 1.5);
      g.fillStyle = "#143447"; g.beginPath(); g.arc(0, -18, 5, 0, TAU); g.fill();
      g.save(); g.rotate(t.angle + Math.PI / 2);
      roundRect(g, -3, -46, 6, 28, 3, "#d6f6ff");
      g.fillStyle = "#ffd166"; g.beginPath(); g.moveTo(-7, -46); g.lineTo(0, -56); g.lineTo(7, -46); g.closePath(); g.fill();
      g.restore();
    } else if (t.type === "frost") {
      g.fillStyle = "#286d78"; g.beginPath(); g.moveTo(-18, 0); g.lineTo(-13, -34); g.lineTo(13, -34); g.lineTo(18, 0); g.closePath(); g.fill(); g.strokeStyle = "#9af4ec"; g.lineWidth = 2; g.stroke();
      g.save(); g.rotate(Math.sin(now * 1.8 + pad.y) * 0.08);
      g.fillStyle = "#9ff8f1"; g.beginPath(); g.moveTo(0, -58); g.lineTo(15, -32); g.lineTo(8, -8); g.lineTo(-8, -8); g.lineTo(-15, -32); g.closePath(); g.fill();
      g.fillStyle = "#e3fffc"; g.beginPath(); g.moveTo(0, -58); g.lineTo(4, -30); g.lineTo(-8, -8); g.lineTo(-15, -32); g.closePath(); g.fill();
      g.strokeStyle = "#ffffffaa"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -58); g.lineTo(0, -8); g.moveTo(-15, -32); g.lineTo(15, -32); g.stroke();
      g.restore();
    } else {
      roundRect(g, -14, -24, 28, 26, 8, "#74512f", "#efc37b", 2);
      g.save(); g.rotate(t.angle);
      roundRect(g, -7, -14, 34, 16, 7, "#35444f", "#96a9b6", 2);
      roundRect(g, 22, -11, 12, 10, 3, "#ffd166");
      g.restore();
      g.fillStyle = "#ffd27a"; g.beginPath(); g.arc(-8, -15, 4, 0, TAU); g.fill();
    }
    g.restore();
    // Tier pips.
    for (let i = 0; i < t.tier; i++) {
      g.fillStyle = t.spec === "B" && t.tier >= 2 ? "#ffbe6b" : "#ffe38a";
      g.beginPath(); g.arc(-10 + i * 10, 17, 3.4, 0, TAU); g.fill();
    }
    g.restore();
    if (selectedPad >= 0 && run && run.pads[selectedPad] === pad) {
      g.save(); g.strokeStyle = "#ffe38a99"; g.lineWidth = 2; g.setLineDash([7, 7]);
      g.beginPath(); g.arc(pad.x, pad.y, s.range, 0, TAU); g.stroke(); g.setLineDash([]); g.restore();
    }
  }
  function drawEnemy(g, e, now) {
    g.save(); g.translate(e.x, e.y);
    g.fillStyle = "#00000055"; g.beginPath(); g.ellipse(2, e.r * 0.72, e.r * 0.9, e.r * 0.42, 0, 0, TAU); g.fill();
    g.fillStyle = e.hitFlash > 0 ? "#ffffff" : e.color;
    if (e.type === "runner") {
      g.beginPath(); g.moveTo(e.r, 0); g.lineTo(-e.r * 0.7, e.r * 0.8); g.lineTo(-e.r * 0.35, 0); g.lineTo(-e.r * 0.7, -e.r * 0.8); g.closePath(); g.fill();
    } else if (e.type === "brute") {
      roundRect(g, -e.r, -e.r, e.r * 2, e.r * 2, 7, e.color, "#ffd0b8", 2);
      g.fillStyle = "#401c21"; g.fillRect(-8, -6, 5, 5); g.fillRect(3, -6, 5, 5);
    } else if (e.type === "shield") {
      g.beginPath(); g.arc(0, 0, e.r, 0, TAU); g.fill();
      g.fillStyle = "#d7ebff"; g.beginPath(); g.moveTo(-4, -e.r - 4); g.lineTo(4, -e.r - 4); g.lineTo(8, 0); g.lineTo(0, e.r + 5); g.lineTo(-8, 0); g.closePath(); g.fill();
      g.fillStyle = "#304964"; g.beginPath(); g.arc(-4, -3, 2.2, 0, TAU); g.arc(4, -3, 2.2, 0, TAU); g.fill();
    } else if (e.type === "boss") {
      g.beginPath(); g.arc(0, 0, e.r, 0, TAU); g.fill();
      g.fillStyle = "#ffd166"; g.beginPath();
      g.moveTo(-e.r * 0.8, -e.r * 0.7); g.lineTo(-e.r * 0.95, -e.r * 1.45); g.lineTo(-e.r * 0.25, -e.r * 0.96);
      g.lineTo(0, -e.r * 1.55); g.lineTo(e.r * 0.25, -e.r * 0.96); g.lineTo(e.r * 0.95, -e.r * 1.45); g.lineTo(e.r * 0.8, -e.r * 0.7);
      g.closePath(); g.fill();
      g.fillStyle = "#ffe9f8"; g.beginPath(); g.arc(-8, -2, 4, 0, TAU); g.arc(8, -2, 4, 0, TAU); g.fill();
      g.fillStyle = "#32113f"; g.beginPath(); g.arc(-8, -2, 2, 0, TAU); g.arc(8, -2, 2, 0, TAU); g.fill();
    } else {
      g.beginPath(); g.arc(0, 0, e.r, 0, TAU); g.fill();
      g.fillStyle = "#183025"; g.beginPath(); g.arc(-4, -2, 2.3, 0, TAU); g.arc(4, -2, 2.3, 0, TAU); g.fill();
    }
    if (e.slowT > 0) {
      g.strokeStyle = "#9df7ff"; g.lineWidth = 3; g.globalAlpha = 0.8;
      g.beginPath(); g.ellipse(0, 0, e.r + 5, e.r * 0.6 + 4, now * 1.5, 0, TAU); g.stroke(); g.globalAlpha = 1;
    }
    // Health bar.
    const bw = Math.max(24, e.r * 2.2), hpr = clamp(e.hp / e.maxHp, 0, 1);
    g.fillStyle = "#08141bcc"; g.fillRect(-bw / 2, -e.r - 12, bw, 5);
    g.fillStyle = hpr > 0.5 ? "#7df08d" : hpr > 0.25 ? "#ffd166" : "#ff6b6b";
    g.fillRect(-bw / 2 + 1, -e.r - 11, (bw - 2) * hpr, 3);
    g.restore();
  }
  function draw(now) {
    c.fillStyle = "#061019"; c.fillRect(0, 0, a.w, a.h);
    computeLayout();
    c.save();
    c.translate(layout.ox, layout.oy); c.scale(layout.scale, layout.scale);
    c.beginPath(); c.rect(0, 0, W, H); c.clip();
    drawBackground(c, now);
    drawPath(c);
    const pads = run ? run.pads : map.pads.map(([x, y]) => ({ x, y, tower: null }));
    for (let i = 0; i < pads.length; i++) drawPad(c, pads[i], i);
    for (const pad of pads) drawTower(c, pad, now);
    for (const e of enemies) drawEnemy(c, e, now);
    for (const p of projectiles) {
      c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.type === "cannon" ? 7 : 5, 0, TAU); c.fill();
      c.fillStyle = "#ffffffcc"; c.beginPath(); c.arc(p.x - 1.5, p.y - 1.5, 2, 0, TAU); c.fill();
    }
    for (const pt of particles) {
      c.globalAlpha = clamp(1 - pt.life / pt.t, 0, 1);
      c.fillStyle = pt.color; c.beginPath(); c.arc(pt.x, pt.y, pt.r, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    if (run && !finished && phase === "prep") {
      pill(c, "Wave " + wave + " in " + Math.max(0, Math.ceil(prepTimer)) + "s  ·  place towers, then Start wave", W / 2, 42, "#071923e6", "#ffe6a4", 16);
    }
    if (toastT > 0 && toast) pill(c, toast, W / 2, H - 24, "#071923e6", "#f2fbff", 15);
    c.restore();
  }

  function snapshot() {
    computeLayout();
    return JSON.parse(JSON.stringify({
      mapIndex, wave, totalWaves: TOTAL_WAVES, phase, gold, lives, selectedPad, prepTimer, finished,
      progress, layout, mapName: MAPS[mapIndex].name,
      pads: run ? run.pads.map(p => ({ x: p.x, y: p.y, tower: p.tower ? { ...p.tower } : null })) : [],
      enemies, projectiles, current: readCurrent(), musicOn, toast
    }));
  }

  a.run({
    help, menu, start: () => startRun(mapIndex), update, draw, resize: computeLayout, key, down,
    canPause: () => !finished, snapshot
  });
})();
