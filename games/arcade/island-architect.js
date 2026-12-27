// Island Architect: a relaxing island building game with original art and music.
(() => {
  "use strict";
  const GRID = 9, TICK = 4.5, TAU = Math.PI * 2;
  const WATER = 0, GRASS = 1, FOREST = 2, ROCK = 3, SAND = 4;
  const ISLANDS = [
    { name: "Dewdrop Cove", seed: 1129, target: 45, size: 0.74 },
    { name: "Coral Terrace", seed: 2371, target: 60, size: 0.70 },
    { name: "Mistfall Atoll", seed: 3517, target: 78, size: 0.66 }
  ];
  const COSTS = { cabin: { wood: 8 }, sawmill: { wood: 6 }, quarry: { wood: 10 }, farm: { wood: 5 }, reclaim: { stone: 5 } };
  const SCORES = { town: 12, cabin: 8, sawmill: 6, quarry: 7, farm: 6 };
  const NAMES = { town: "Town Hall", cabin: "Cabin", sawmill: "Sawmill", quarry: "Quarry", farm: "Farm" };
  const TERRAIN_NAMES = ["Water", "Grass", "Forest", "Rock", "Sand"];
  const HINTS = {
    town: "The heart of the island. Produces 2 coins per cycle.",
    cabin: "Produces 4 coins per cycle for the harbor.",
    sawmill: "Earns 2 wood plus 1 for each neighbouring forest tile.",
    quarry: "Produces 3 stone per cycle.",
    farm: "Earns 2 food plus 1 for each neighbouring water tile."
  };
  const MELODY = [72, 76, 79, 84, 79, 76, 74, 71, 72, 76, 79, 83, 81, 79, 76, 74, 71, 74, 76, 79, 76, 74, 72, null, 67, 71, 74, 76, 79, 76, 74, 72];
  const BASS = [48, 45, 50, 43, 48, 45, 53, 43];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const clampInt = (v, lo, hi, fallback = 0) => Number.isFinite(Number(v)) ? clamp(Math.floor(Number(v)), lo, hi) : fallback;
  const hz = midi => 440 * 2 ** ((midi - 69) / 12);
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  function hash2(seed, r, c) {
    let h = Math.imul((seed ^ Math.imul(r + 3, 374761393) ^ Math.imul(c + 7, 668265263)) >>> 0, 1274126177) >>> 0;
    h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }
  function adjacent(idx, fn) {
    const r = Math.floor(idx / GRID), c = idx % GRID;
    for (const [dr, dc] of DIRS) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) fn(nr * GRID + nc, nr, nc);
    }
  }
  function generateTerrain(def, index) {
    const terrain = Array(GRID * GRID).fill(WATER);
    for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
      const dx = (c - 4) / 4, dy = (r - 4) / 4;
      let shape;
      if (index === 0) shape = dx * dx * 1.06 + dy * dy * 1.12;
      else if (index === 1) shape = Math.min((dx - 0.18) ** 2 / 0.78 + (dy + 0.08) ** 2 / 1.04, (dx + 0.27) ** 2 / 0.68 + (dy - 0.16) ** 2 / 0.88);
      else shape = dx * dx + dy * dy * 1.25 + Math.sin(c * 1.1 + r * 0.8 + index) * 0.07;
      const noise = (hash2(def.seed, r, c) - 0.5) * 0.26;
      if (shape + noise < def.size) terrain[r * GRID + c] = GRASS;
    }
    const set = (r, c, t) => { terrain[r * GRID + c] = t; };
    // A balanced starting clearing: forest, rock, grass and a small tidal pool.
    set(4, 4, GRASS); set(4, 3, FOREST); set(4, 5, ROCK); set(3, 4, GRASS);
    set(5, 4, ROCK); set(5, 3, FOREST); set(5, 5, GRASS); set(3, 3, FOREST);
    set(2, 4, WATER); set(2, 3, WATER);
    const reserved = new Set([3 * GRID + 2, 3 * GRID + 3, 3 * GRID + 4, 3 * GRID + 5, 4 * GRID + 3, 4 * GRID + 4, 4 * GRID + 5, 5 * GRID + 3, 5 * GRID + 4, 5 * GRID + 5, 2 * GRID + 3, 2 * GRID + 4]);
    for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
      const i = r * GRID + c;
      if (terrain[i] !== GRASS || reserved.has(i)) continue;
      const h = hash2(def.seed + 91, r, c);
      if (h < 0.22) terrain[i] = FOREST;
      else if (h < 0.35) terrain[i] = ROCK;
      else if (h < 0.42) terrain[i] = SAND;
    }
    return terrain;
  }
  function newState(index) {
    const terrain = generateTerrain(ISLANDS[index], index);
    const buildings = Array(GRID * GRID).fill("");
    buildings[4 * GRID + 4] = "town";
    return { terrain, buildings, res: { wood: 40, stone: 20, food: 8, coins: 12 }, timer: 0, elapsed: 0, built: 0, reclaimed: 0, completed: false, score: 12 };
  }
  function computeScore(s) {
    let score = 0;
    for (const b of s.buildings) if (SCORES[b]) score += SCORES[b];
    return score + Math.max(0, s.reclaimed) * 5;
  }
  function productionFor(s, idx) {
    const b = s.buildings[idx];
    if (b === "town") return { coins: 2 };
    if (b === "cabin") return { coins: 4 };
    if (b === "quarry") return { stone: 3 };
    if (b === "sawmill") {
      let trees = 0; adjacent(idx, j => { if (s.terrain[j] === FOREST) trees++; });
      return { wood: 2 + trees };
    }
    if (b === "farm") {
      let shores = 0; adjacent(idx, j => { if (s.terrain[j] === WATER) shores++; });
      return { food: 2 + shores };
    }
    return {};
  }
  function sanitizeState(raw, index) {
    if (!raw || typeof raw !== "object") return null;
    if (!Array.isArray(raw.terrain) || raw.terrain.length !== GRID * GRID) return null;
    if (!raw.terrain.every(v => Number.isInteger(v) && v >= 0 && v <= SAND)) return null;
    const base = newState(index);
    base.terrain = raw.terrain.slice();
    base.buildings = Array(GRID * GRID).fill("");
    if (Array.isArray(raw.buildings) && raw.buildings.length === GRID * GRID) {
      for (let i = 0; i < GRID * GRID; i++) {
        const v = raw.buildings[i];
        if (typeof v === "string" && Object.hasOwn(SCORES, v)) base.buildings[i] = v;
      }
    }
    const center = 4 * GRID + 4;
    base.buildings[center] = "town";
    base.terrain[center] = GRASS;
    const res = raw.res && typeof raw.res === "object" ? raw.res : {};
    for (const key of ["wood", "stone", "food", "coins"]) base.res[key] = clampInt(res[key], 0, 999999, base.res[key]);
    base.built = clampInt(raw.built, 0, GRID * GRID, 0);
    base.reclaimed = clampInt(raw.reclaimed, 0, GRID * GRID, 0);
    base.timer = clamp(Number.isFinite(Number(raw.timer)) ? Number(raw.timer) : 0, 0, TICK);
    base.elapsed = clamp(Number.isFinite(Number(raw.elapsed)) ? Number(raw.elapsed) : 0, 0, 1e9);
    base.completed = raw.completed === true;
    base.score = computeScore(base);
    return base;
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { ISLANDS, COSTS, SCORES, TICK, GRID, generateTerrain, newState, computeScore, productionFor, sanitizeState };
    return;
  }

  const a = createArcade("island-architect", "Island Architect");
  const c = a.ctx;
  const help = "Tap a tile or move with the arrow keys or WASD. Choose Cabin, Sawmill, Quarry, Farm or Reclaim from the buttons below, or press 1 to 5. Sawmills earn extra wood near forest, quarries need rock, and farms need grass or sand. Reclaim turns shore water into new land. Every few seconds your buildings add resources. Reach the harmony target to open the next island.";

  const [cabinBtn, sawmillBtn, quarryBtn, farmBtn, reclaimBtn] = a.controls([
    ["Cabin", () => build("cabin")],
    ["Sawmill", () => build("sawmill")],
    ["Quarry", () => build("quarry")],
    ["Farm", () => build("farm")],
    ["Reclaim", () => build("reclaim")]
  ]);
  const buildButtons = [cabinBtn, sawmillBtn, quarryBtn, farmBtn, reclaimBtn];
  const TYPE_ORDER = ["cabin", "sawmill", "quarry", "farm", "reclaim"];

  let progress = loadProgress();
  let currentIndex = 0, state = null, selected = 4 * GRID + 4;
  let floaters = [], finished = true, toast = "", toastT = 0, uiTimer = 0, toneGap = 0;
  let musicOn = a.read("music", true) !== false, musicStep = 0, musicTimer = 0;
  const sentAchievements = new Set();
  const previewState = newState(0);
  const layout = { tile: 32, gx: 0, gy: 0, panel: { x: 0, y: 0, w: 100, h: 80 }, landscape: false, playH: 0 };

  function loadProgress() {
    const raw = a.read("progress", null);
    const p = { unlocked: 1, best: [0, 0, 0] };
    if (raw && typeof raw === "object") {
      p.unlocked = clampInt(raw.unlocked, 1, ISLANDS.length, 1);
      for (let i = 0; i < ISLANDS.length; i++) p.best[i] = clampInt(raw.best?.[i], 0, 99999, 0);
    }
    return p;
  }
  const saveProgress = () => a.save("progress", progress);
  const saveIsland = () => { if (state) a.save("island-" + currentIndex, state); };
  const loadIsland = index => sanitizeState(a.read("island-" + index, null), index);
  function unlockAchievement(id) {
    if (sentAchievements.has(id)) return;
    sentAchievements.add(id);
    a.postAchievement(id);
  }
  function say(text) { toast = text; toastT = 2.5; a.announce(text); }
  function sfx(freq, dur = 0.1, type = "sine", level = 0.06, endHz = freq) {
    if (toneGap > 0) return;
    toneGap = 0.05;
    a.tone(freq, dur, type, level, endHz);
  }
  function updateMusic(dt) {
    if (!musicOn) return;
    musicTimer -= dt;
    if (musicTimer > 0) return;
    const step = musicStep % MELODY.length;
    const note = MELODY[step];
    if (note) a.tone(hz(note), 0.62, "triangle", 0.017);
    if (step % 4 === 0) a.tone(hz(BASS[(step / 4) % BASS.length]), 0.9, "sine", 0.022);
    musicStep++; musicTimer = 0.4;
  }

  function computeLayout() {
    const w = a.w, h = a.h;
    const bottom = a.playing ? 60 : 0;
    const playH = Math.max(120, h - bottom);
    const landscape = w > playH * 1.18;
    let tile, gx, gy, panel;
    if (landscape) {
      const panelW = Math.min(300, Math.max(208, w * 0.33));
      const availW = Math.max(120, w - panelW - 28);
      tile = Math.max(16, Math.min(availW / GRID, (playH - 12) / GRID));
      const gridW = tile * GRID;
      gx = Math.max(6, (availW - gridW) / 2 + 2);
      gy = Math.max(4, (playH - gridW) / 2);
      const px = Math.min(w - panelW - 8, gx + gridW + 12);
      panel = { x: px, y: Math.max(6, gy), w: w - px - 8, h: Math.min(playH - 12, Math.max(170, gridW)) };
    } else {
      const panelH = Math.min(132, Math.max(92, playH * 0.2));
      tile = Math.max(16, Math.min((w - 16) / GRID, (playH - panelH - 18) / GRID));
      const gridW = tile * GRID;
      gx = (w - gridW) / 2;
      const contentH = gridW + 8 + panelH;
      gy = Math.max(6, (playH - contentH) / 2);
      panel = { x: 8, y: gy + gridW + 8, w: w - 16, h: panelH };
    }
    layout.tile = tile; layout.gx = gx; layout.gy = gy; layout.panel = panel; layout.landscape = landscape; layout.playH = playH;
  }
  function tileCenter(idx) {
    return { x: layout.gx + (idx % GRID + 0.5) * layout.tile, y: layout.gy + (Math.floor(idx / GRID) + 0.5) * layout.tile };
  }
  function addFloater(text, idx, color = "#eaffd6") {
    const p = tileCenter(idx);
    floaters.push({ x: p.x, y: p.y - layout.tile * 0.35, text, life: 0, color });
    if (floaters.length > 10) floaters.shift();
  }
  function updateFloaters(dt) {
    for (const f of floaters) { f.life += dt; f.y -= dt * 16; }
    floaters = floaters.filter(f => f.life < 1.4);
  }

  function cannotBuild(type, s = state) {
    if (!s) return "No island is open.";
    const t = s.terrain[selected], b = s.buildings[selected];
    if (type === "reclaim") {
      if (t !== WATER) return "Reclaim works only on water.";
      let shore = false;
      adjacent(selected, j => { if (s.terrain[j] !== WATER || s.buildings[j]) shore = true; });
      if (!shore) return "Reclaim needs water beside land.";
      if (s.res.stone < COSTS.reclaim.stone) return "Need " + (COSTS.reclaim.stone - s.res.stone) + " more stone.";
      return null;
    }
    if (t === WATER) return "Buildings need land.";
    if (b) return "That tile is already built on.";
    if (type === "quarry" && t !== ROCK) return "Quarry must stand on rock.";
    if (type === "farm" && t !== GRASS && t !== SAND) return "Farm needs grass or sand.";
    if (s.res.wood < COSTS[type].wood) return "Need " + (COSTS[type].wood - s.res.wood) + " more wood.";
    return null;
  }
  function selectedInfo(s = state) {
    if (!s) return { title: "Island preview", hint: "Choose an island to begin building." };
    const t = s.terrain[selected], b = s.buildings[selected];
    if (b) return { title: NAMES[b] + " on " + TERRAIN_NAMES[t].toLowerCase(), hint: HINTS[b] };
    if (t === WATER) {
      let shore = false; adjacent(selected, j => { if (s.terrain[j] !== WATER || s.buildings[j]) shore = true; });
      return { title: "Open water", hint: shore ? "Reclaim this shore for 5 stone to add new land." : "Deep water. Reclaim only works beside land." };
    }
    if (t === ROCK) return { title: "Rock outcrop", hint: "Quarry (10 wood) belongs on rock." };
    if (t === FOREST) return { title: "Forest", hint: "Sawmill (6 wood) earns extra beside forest. Cabins fit too." };
    return { title: TERRAIN_NAMES[t] + " clearing", hint: "Cabin (8 wood) or Farm (5 wood) fit here. Sawmill also fits." };
  }
  function describeSelected() {
    if (!state) return;
    const info = selectedInfo();
    a.announce((Math.floor(selected / GRID) + 1) + ", " + (selected % GRID + 1) + ". " + info.title + ". " + info.hint);
  }
  function refreshButtons() {
    for (let i = 0; i < TYPE_ORDER.length; i++) {
      const btn = buildButtons[i];
      if (!btn) continue;
      btn.disabled = !state || finished || cannotBuild(TYPE_ORDER[i]) !== null;
    }
  }
  function updateHud() {
    if (!state) {
      a.stats("Island Architect", ISLANDS.length + " islands", progress.unlocked + " / " + ISLANDS.length + " open");
      return;
    }
    const def = ISLANDS[currentIndex], r = state.res;
    a.stats(def.name, "Wood " + r.wood + " · Stone " + r.stone + " · Food " + r.food, "Coins " + r.coins + " · Harmony " + state.score + "/" + def.target);
  }

  function menu() {
    state = null; finished = true; floaters = []; selected = 4 * GRID + 4; toast = ""; toastT = 0;
    computeLayout(); updateHud();
    const choices = [];
    ISLANDS.forEach((def, i) => {
      const unlocked = i < progress.unlocked;
      const exists = Boolean(loadIsland(i));
      const label = def.name + (unlocked ? (exists ? " · Continue · best " + progress.best[i] : " · New island") : " · Locked");
      choices.push([label, unlocked ? () => startIsland(i, false) : null, "island-choice" + (i === 0 && !exists ? " primary" : "")]);
    });
    choices.push(["How to play", showHelp]);
    choices.push(["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound(); menu(); }]);
    choices.push(["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("music", musicOn); menu(); }]);
    a.show("Island Architect", "A quiet place to build", "Grow a small island into a lively home. Gather wood and stone, build across the land and reclaim quiet water.", choices);
    refreshButtons();
  }
  function showHelp() {
    a.show("How to play", "Island Architect", help + " Each structure adds harmony. Press P to pause. Pause also offers Restart for a fresh island.", [["Back", menu]], "help");
  }

  function startIsland(index, fresh = false) {
    index = Math.floor(Number(index));
    if (!Number.isInteger(index) || index < 0 || index >= ISLANDS.length) return false;
    if (index + 1 > progress.unlocked) { say("Clear the earlier island to open " + ISLANDS[index].name + "."); return false; }
    currentIndex = index;
    const loaded = fresh ? null : loadIsland(index);
    state = loaded || newState(index);
    selected = 4 * GRID + 4; floaters = []; finished = false; toast = ""; toastT = 0; uiTimer = 0; toneGap = 0;
    musicStep = 0; musicTimer = 0;
    if (state.score > progress.best[currentIndex]) progress.best[currentIndex] = state.score;
    saveIsland(); saveProgress();
    a.play();
    computeLayout();
    refreshButtons(); updateHud();
    say(loaded ? "Welcome back to " + ISLANDS[currentIndex].name + "." : ISLANDS[currentIndex].name + ". Tap a tile, then choose a building.");
    return true;
  }
  function keepBuilding() {
    if (!state) return menu();
    finished = false;
    computeLayout();
    a.play();
    refreshButtons(); updateHud();
    say("Back to building on " + ISLANDS[currentIndex].name + ".");
    return true;
  }
  function showCompletion() {
    const def = ISLANDS[currentIndex];
    [523, 659, 784, 1047].forEach((f, i) => a.tone(f, 0.32, "sine", 0.075, f, i * 0.1));
    const actions = [];
    if (currentIndex < ISLANDS.length - 1) actions.push(["Next island", () => startIsland(currentIndex + 1, false)]);
    actions.push(["Keep building", keepBuilding], ["Menu", menu]);
    const extra = currentIndex < ISLANDS.length - 1 ? ISLANDS[currentIndex + 1].name + " is now open." : "Every island is open. Keep building for a higher best.";
    a.show("Island flourishing!", def.name + " · Harmony " + state.score + " / " + def.target,
      "The island reached its harmony target. Your buildings and land are saved. " + extra, actions, "result");
  }
  function build(type) {
    if (!state || finished || !a.playing) return false;
    if (!Object.hasOwn(COSTS, type)) return false;
    const err = cannotBuild(type);
    if (err) { say(err); sfx(150, 0.13, "sine", 0.055, 110); return false; }
    if (type === "reclaim") {
      state.res.stone -= COSTS.reclaim.stone;
      state.terrain[selected] = GRASS;
      state.reclaimed++;
      addFloater("New land", selected, "#d9ffca");
      sfx(360, 0.16, "triangle", 0.07, 560);
      a.tone(520, 0.16, "sine", 0.055, 700, 0.08);
      say("New land reclaimed from the shore.");
    } else {
      state.res.wood -= COSTS[type].wood;
      state.buildings[selected] = type;
      state.built++;
      addFloater(NAMES[type] + " built", selected, "#fff0ad");
      sfx(440, 0.14, "triangle", 0.07, 620);
      a.tone(660, 0.18, "sine", 0.06, 880, 0.08);
      say(NAMES[type] + " built. Harmony rises.");
    }
    state.score = computeScore(state);
    if (state.score > progress.best[currentIndex]) progress.best[currentIndex] = state.score;
    let newlyCompleted = false;
    const def = ISLANDS[currentIndex];
    if (!state.completed && state.score >= def.target) {
      state.completed = true; newlyCompleted = true;
      progress.unlocked = Math.max(progress.unlocked, Math.min(ISLANDS.length, currentIndex + 2));
      progress.best[currentIndex] = Math.max(progress.best[currentIndex], state.score);
    }
    saveIsland(); saveProgress();
    if (state.built >= 5) unlockAchievement("island-architect-grow");
    updateHud(); refreshButtons();
    if (newlyCompleted) { showCompletion(); return true; }
    return true;
  }
  function produce() {
    if (!state) return;
    const gain = { wood: 0, stone: 0, food: 0, coins: 0 };
    let floatersAdded = 0;
    for (let i = 0; i < GRID * GRID; i++) {
      if (!state.buildings[i]) continue;
      const p = productionFor(state, i);
      let made = false;
      for (const key of Object.keys(p)) { gain[key] += p[key]; made = true; }
      if (made && floatersAdded < 4) {
        const parts = Object.entries(p).map(([k, v]) => "+" + v + " " + k);
        addFloater(parts.join(" "), i, "#d8fff6");
        floatersAdded++;
      }
    }
    for (const key of Object.keys(gain)) state.res[key] += gain[key];
    state.timer = 0;
    saveIsland();
    sfx(700, 0.12, "sine", 0.035, 920);
  }
  function update(dt) {
    if (!state || finished) return;
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    toneGap = Math.max(0, toneGap - dt);
    toastT = Math.max(0, toastT - dt);
    updateMusic(dt);
    state.elapsed += dt;
    state.timer += dt;
    let guard = 0;
    while (state.timer >= TICK && guard++ < 3) { state.timer -= TICK; produce(); }
    updateFloaters(dt);
    uiTimer -= dt;
    if (uiTimer <= 0) { uiTimer = 0.2; updateHud(); refreshButtons(); }
  }
  function selectTile(index) {
    if (!state) return;
    selected = clamp(Math.floor(index), 0, GRID * GRID - 1);
    describeSelected();
    refreshButtons();
    sfx(540, 0.045, "sine", 0.028, 620);
  }
  function key(code) {
    if (!state || finished) return;
    const r = Math.floor(selected / GRID), col = selected % GRID;
    let nr = r, nc = col;
    if (code === "ArrowLeft" || code === "KeyA") nc--;
    else if (code === "ArrowRight" || code === "KeyD") nc++;
    else if (code === "ArrowUp" || code === "KeyW") nr--;
    else if (code === "ArrowDown" || code === "KeyS") nr++;
    else if (/^Digit[1-5]$/.test(code)) { build(TYPE_ORDER[Number(code.slice(5)) - 1]); return; }
    else return;
    selectTile(clamp(nr, 0, GRID - 1) * GRID + clamp(nc, 0, GRID - 1));
  }
  function down(p) {
    if (!state || finished) return;
    computeLayout();
    const col = Math.floor((p.x - layout.gx) / layout.tile), row = Math.floor((p.y - layout.gy) / layout.tile);
    if (col >= 0 && col < GRID && row >= 0 && row < GRID) selectTile(row * GRID + col);
  }

  function roundRect(g, x, y, w, h, r, fill, stroke, lw = 2) {
    g.beginPath(); g.roundRect(x, y, w, h, r);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function drawOcean(g, now) {
    const bg = g.createLinearGradient(0, 0, a.w, a.h);
    bg.addColorStop(0, "#0a4a61"); bg.addColorStop(0.55, "#083b55"); bg.addColorStop(1, "#062b41");
    g.fillStyle = bg; g.fillRect(0, 0, a.w, a.h);
    g.lineCap = "round";
    for (let i = 0; i < 26; i++) {
      const x = ((i * 137 + 41) % Math.max(1, a.w - 40)) + 10;
      const y = ((i * 89 + 33) % Math.max(1, a.h - 30)) + 10;
      const drift = Math.sin(now * 0.7 + i * 1.7) * 14;
      g.strokeStyle = i % 3 === 0 ? "#a7f4ef4a" : "#a7f4ef24";
      g.lineWidth = i % 3 === 0 ? 2.2 : 1.5;
      g.beginPath(); g.moveTo(x + drift, y); g.quadraticCurveTo(x + drift + 12, y - 5, x + drift + 24, y);
      g.quadraticCurveTo(x + drift + 36, y + 5, x + drift + 48, y); g.stroke();
    }
  }
  function drawTile(g, s, idx, x, y, tile, now) {
    const t = s.terrain[idx], pad = Math.max(0.8, tile * 0.035), gap = Math.max(1.1, tile * 0.06);
    const tx = x + gap, ty = y + gap, tw = tile - gap * 2;
    if (t === WATER) {
      roundRect(g, tx, ty, tw, tw, tw * 0.16, "#21a4c033", "#8de7e226", 1);
      const phase = (Math.floor(now * 1.4) + idx) % 5;
      if (phase === 0) {
        g.strokeStyle = "#d4fff799"; g.lineWidth = Math.max(1.2, tile * 0.035); g.lineCap = "round";
        g.beginPath(); g.moveTo(x + tile * 0.28, y + tile * 0.5);
        g.quadraticCurveTo(x + tile * 0.4, y + tile * 0.42, x + tile * 0.52, y + tile * 0.5);
        g.quadraticCurveTo(x + tile * 0.64, y + tile * 0.58, x + tile * 0.74, y + tile * 0.5); g.stroke();
      }
      return;
    }
    const colors = t === GRASS ? ["#8fd56f", "#6dbc5c"] : t === SAND ? ["#f6e4a6", "#e8cf8b"] : t === FOREST ? ["#7bc866", "#5fab59"] : ["#b9c5cd", "#95a3af"];
    g.fillStyle = "#03243455"; roundRect(g, tx + 1.5, ty + 2.5, tw, tw, tw * 0.22, "#03243455");
    roundRect(g, tx, ty, tw, tw, tw * 0.22, colors[0], "#ffffff38", 1);
    roundRect(g, tx + tw * 0.08, ty + tw * 0.06, tw * 0.84, tw * 0.36, tw * 0.16, colors[1] + "66");
    if (t === GRASS) {
      for (let k = 0; k < 5; k++) {
        const hx = tx + tw * (0.15 + 0.7 * hash2(17 + idx, k, 1)), hy = ty + tw * (0.3 + 0.6 * hash2(23 + idx, k, 2));
        g.fillStyle = k % 2 ? "#c9f29d" : "#4c9f54";
        g.beginPath(); g.ellipse(hx, hy, tw * 0.055, tw * 0.035, -0.4, 0, TAU); g.fill();
      }
    } else if (t === SAND) {
      for (let k = 0; k < 4; k++) {
        g.fillStyle = "#fff6d6aa";
        g.beginPath(); g.arc(tx + tw * (0.2 + 0.6 * hash2(31 + idx, k, 3)), ty + tw * (0.25 + 0.55 * hash2(37 + idx, k, 4)), Math.max(1, tw * 0.035), 0, TAU); g.fill();
      }
    } else if (t === ROCK) {
      const poly = (pts, fill) => { g.beginPath(); pts.forEach(([px, py], i) => i ? g.lineTo(tx + px * tw, ty + py * tw) : g.moveTo(tx + px * tw, ty + py * tw)); g.closePath(); g.fillStyle = fill; g.fill(); };
      poly([[0.14, 0.82], [0.3, 0.38], [0.56, 0.28], [0.84, 0.62], [0.7, 0.88], [0.3, 0.9]], "#778795");
      poly([[0.3, 0.38], [0.56, 0.28], [0.66, 0.52], [0.38, 0.62]], "#d5e0e6");
      poly([[0.38, 0.62], [0.66, 0.52], [0.84, 0.62], [0.7, 0.88], [0.3, 0.9]], "#a9b8c3");
      poly([[0.2, 0.7], [0.3, 0.58], [0.35, 0.78], [0.26, 0.86]], "#84939f");
    } else if (t === FOREST) {
      for (let k = 0; k < 3; k++) {
        const hx = tx + tw * (0.25 + 0.5 * hash2(53 + idx, k, 5)), hy = ty + tw * (0.34 + 0.44 * hash2(59 + idx, k, 6));
        const r = tw * (0.155 + 0.03 * (k % 2));
        g.fillStyle = "#1e6448aa"; g.beginPath(); g.ellipse(hx + r * 0.2, hy + r * 0.95, r * 0.8, r * 0.35, 0, 0, TAU); g.fill();
        g.fillStyle = "#6f452e"; g.fillRect(hx - r * 0.16, hy + r * 0.35, r * 0.32, r * 0.65);
        g.fillStyle = k % 2 ? "#2f9668" : "#368f66"; g.beginPath(); g.arc(hx, hy, r, 0, TAU); g.fill();
        g.fillStyle = "#58bd7d"; g.beginPath(); g.arc(hx - r * 0.3, hy - r * 0.32, r * 0.55, 0, TAU); g.fill();
        g.fillStyle = "#7bd590aa"; g.beginPath(); g.arc(hx - r * 0.42, hy - r * 0.45, r * 0.22, 0, TAU); g.fill();
      }
    }
  }
  function drawBuilding(g, kind, cx, cy, tile, idx, now) {
    const u = tile / 52;
    g.save(); g.translate(cx, cy);
    g.fillStyle = "#04304455"; g.beginPath(); g.ellipse(0, u * 15, u * 20, u * 7, 0, 0, TAU); g.fill();
    if (kind === "town") {
      roundRect(g, -15 * u, -5 * u, 30 * u, 21 * u, 4 * u, "#fff0cf", "#d9b787", Math.max(1, u));
      g.beginPath(); g.moveTo(-21 * u, -5 * u); g.lineTo(0, -23 * u); g.lineTo(21 * u, -5 * u); g.closePath(); g.fillStyle = "#e77450"; g.fill();
      g.fillStyle = "#b84c3d"; g.fillRect(-21 * u, -5 * u, 42 * u, 4 * u);
      roundRect(g, -4 * u, 6 * u, 8 * u, 10 * u, 3 * u, "#7c4c33");
      roundRect(g, -12 * u, 2 * u, 5 * u, 6 * u, 1.5 * u, "#63c9e0");
      roundRect(g, 7 * u, 2 * u, 5 * u, 6 * u, 1.5 * u, "#63c9e0");
      g.fillStyle = "#f7ecd0"; g.fillRect(-1 * u, -35 * u, 2 * u, 13 * u);
      g.beginPath(); g.moveTo(1 * u, -34 * u); g.lineTo(13 * u, -30 * u); g.lineTo(1 * u, -26 * u); g.closePath(); g.fillStyle = "#ff8b6d"; g.fill();
    } else if (kind === "cabin") {
      roundRect(g, -11 * u, -2 * u, 22 * u, 16 * u, 3 * u, "#fff3da", "#d8b88b", Math.max(1, u));
      g.beginPath(); g.moveTo(-15 * u, -2 * u); g.lineTo(0, -16 * u); g.lineTo(15 * u, -2 * u); g.closePath(); g.fillStyle = "#e77450"; g.fill();
      roundRect(g, -3 * u, 5 * u, 6 * u, 9 * u, 2 * u, "#835134");
      roundRect(g, 5 * u, 3 * u, 4 * u, 5 * u, 1.5 * u, "#69cde0");
      g.fillStyle = "#f4e6cd66"; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(-3 * u + Math.sin(now * 0.7 + idx + k) * 3 * u, -20 * u - k * 4 * u, 2.4 * u, 0, TAU); g.fill(); }
    } else if (kind === "sawmill") {
      roundRect(g, -14 * u, -3 * u, 28 * u, 17 * u, 3 * u, "#c08a58", "#8b5d3b", Math.max(1, u));
      g.beginPath(); g.moveTo(-18 * u, -3 * u); g.lineTo(-7 * u, -15 * u); g.lineTo(9 * u, -15 * u); g.lineTo(18 * u, -3 * u); g.closePath(); g.fillStyle = "#8d5c3d"; g.fill();
      g.save(); g.translate(7 * u, 5 * u); g.rotate(now * 0.9 + idx);
      g.fillStyle = "#d7e4ea"; g.beginPath(); g.arc(0, 0, 6.2 * u, 0, TAU); g.fill();
      g.strokeStyle = "#7d94a4"; g.lineWidth = Math.max(1, 1.4 * u); g.beginPath(); g.arc(0, 0, 6.2 * u, 0, TAU); g.stroke();
      g.fillStyle = "#6d8494"; g.beginPath(); g.moveTo(0, -3 * u); g.lineTo(1.6 * u, -6.6 * u); g.lineTo(3 * u, -3 * u); g.closePath(); g.fill();
      g.restore();
      roundRect(g, -11 * u, 2 * u, 12 * u, 4.5 * u, 2 * u, "#7a4f34");
      roundRect(g, -10 * u, 7 * u, 12 * u, 4.5 * u, 2 * u, "#90623f");
      g.fillStyle = "#ffe0b1"; g.beginPath(); g.arc(-4.5 * u, 4.2 * u, 1.3 * u, 0, TAU); g.arc(-3.5 * u, 9.2 * u, 1.3 * u, 0, TAU); g.fill();
    } else if (kind === "quarry") {
      roundRect(g, -13 * u, 2 * u, 12 * u, 11 * u, 2 * u, "#aeb9c2", "#748693", Math.max(1, u));
      roundRect(g, 0, -1 * u, 13 * u, 14 * u, 2 * u, "#8f9da9", "#627482", Math.max(1, u));
      roundRect(g, -7 * u, -12 * u, 13 * u, 11 * u, 2 * u, "#c8d2d8", "#748693", Math.max(1, u));
      g.strokeStyle = "#644632"; g.lineWidth = Math.max(1.4, 2 * u); g.lineCap = "round";
      g.beginPath(); g.moveTo(-15 * u, 2 * u); g.lineTo(-5 * u, -6 * u); g.moveTo(-5 * u, -6 * u); g.lineTo(4 * u, -15 * u); g.stroke();
      g.beginPath(); g.moveTo(-16 * u, 4 * u); g.lineTo(-16 * u, -4 * u); g.strokeStyle = "#7c5638"; g.stroke();
      g.fillStyle = "#ffe08a"; g.beginPath(); g.arc(-16 * u, -4 * u, 2.2 * u, 0, TAU); g.fill();
    } else if (kind === "farm") {
      roundRect(g, -17 * u, 1 * u, 34 * u, 15 * u, 4 * u, "#d8b65c", "#a88346", Math.max(1, u));
      for (let k = 0; k < 4; k++) {
        const fx = -11 * u + k * 7.5 * u;
        g.strokeStyle = "#7cc35e"; g.lineWidth = Math.max(1.2, 1.7 * u); g.beginPath(); g.moveTo(fx, -1 * u); g.lineTo(fx, 12 * u); g.stroke();
        g.fillStyle = k % 2 ? "#ffd166" : "#8ed46f"; g.beginPath(); g.arc(fx, -2 * u, 1.8 * u, 0, TAU); g.fill();
        g.beginPath(); g.arc(fx + 1.5 * u, 4 * u, 1.5 * u, 0, TAU); g.fill();
        g.beginPath(); g.arc(fx - 1.2 * u, 9 * u, 1.5 * u, 0, TAU); g.fill();
      }
      g.fillStyle = "#9a7446"; g.fillRect(-18 * u, 1 * u, 36 * u, 2 * u);
      for (let k = 0; k < 5; k++) g.fillRect(-18 * u + k * 8.4 * u, -2 * u, 1.6 * u, 5 * u);
    }
    g.restore();
  }
  function wrapLines(g, text, x, y, maxW, lineH, maxLines = 2) {
    const words = String(text).split(/\s+/); let line = "", lines = 0;
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (g.measureText(test).width > maxW && line) {
        g.fillText(line, x, y); y += lineH; lines++;
        if (lines >= maxLines) return y;
        line = word;
      } else line = test;
    }
    if (line && lines < maxLines) { g.fillText(line, x, y); y += lineH; }
    return y;
  }
  function drawPanel(g, s, now) {
    const p = layout.panel; if (!p || p.h < 50) return;
    const pad = 11;
    roundRect(g, p.x, p.y, p.w, p.h, 13, "#062633e6", "#8fe8d766", 1.5);
    g.save(); g.beginPath(); g.roundRect(p.x, p.y, p.w, p.h, 13); g.clip();
    g.textAlign = "left"; g.textBaseline = "alphabetic";
    const def = ISLANDS[currentIndex];
    const small = layout.landscape ? 12 : Math.max(10, Math.min(12, layout.tile * 0.29));
    let y = p.y + 19;
    g.fillStyle = "#ffe08a"; g.font = "800 " + (small + 2) + "px system-ui,sans-serif";
    g.fillText(def.name, p.x + pad, y, p.w - pad * 2);
    const pct = clamp(s.score / def.target, 0, 1);
    y += 8;
    roundRect(g, p.x + pad, y, p.w - pad * 2, 8, 4, "#0a3644", "#73c9bd55", 1);
    if (pct > 0) roundRect(g, p.x + pad, y, Math.max(6, (p.w - pad * 2) * pct), 8, 4, "#7cf2d0");
    y += 19;
    g.fillStyle = "#d9fff5"; g.font = "700 " + small + "px system-ui,sans-serif";
    g.fillText("Harmony " + s.score + " / " + def.target + (s.completed ? " · Flourishing" : ""), p.x + pad, y, p.w - pad * 2);
    y += small + 7;
    const info = selectedInfo(s);
    g.fillStyle = "#fff6d8"; g.font = "800 " + small + "px system-ui,sans-serif";
    g.fillText("Tile: " + info.title, p.x + pad, y, p.w - pad * 2);
    y += small + 5;
    g.fillStyle = "#c5ecf0"; g.font = "600 " + small + "px system-ui,sans-serif";
    y = wrapLines(g, info.hint, p.x + pad, y, p.w - pad * 2, small + 3, layout.landscape ? 3 : 2);
    y += 2;
    g.fillStyle = "#9fd9df"; g.font = "600 " + Math.max(9.5, small - 1) + "px system-ui,sans-serif";
    const legend = "Cabin 8 wood · Sawmill 6 wood · Quarry 10 wood on rock · Farm 5 wood on grass or sand · Reclaim 5 stone";
    y = wrapLines(g, legend, p.x + pad, y, p.w - pad * 2, small + 2, layout.landscape ? 3 : 2);
    if (layout.landscape && y < p.y + p.h - 12) {
      g.fillStyle = "#7cf2d0"; g.font = "700 " + small + "px system-ui,sans-serif";
      g.fillText("Buildings pay out every " + TICK + " seconds.", p.x + pad, p.y + p.h - 12, p.w - pad * 2);
    }
    g.restore();
  }
  function draw(now) {
    c.fillStyle = "#062b41"; c.fillRect(0, 0, a.w, a.h);
    computeLayout();
    drawOcean(c, now);
    const s = state || previewState;
    const tile = layout.tile;
    for (let idx = 0; idx < GRID * GRID; idx++) {
      const x = layout.gx + (idx % GRID) * tile, y = layout.gy + Math.floor(idx / GRID) * tile;
      drawTile(c, s, idx, x, y, tile, now);
    }
    for (let idx = 0; idx < GRID * GRID; idx++) {
      if (!s.buildings[idx]) continue;
      const p = tileCenter(idx);
      drawBuilding(c, s.buildings[idx], p.x, p.y, tile, idx, now);
    }
    if (state) {
      const col = selected % GRID, row = Math.floor(selected / GRID);
      const x = layout.gx + col * tile, y = layout.gy + row * tile;
      const pulse = 0.65 + Math.sin(now * 4) * 0.25;
      c.save();
      c.strokeStyle = "#fff3b0"; c.lineWidth = Math.max(2.5, tile * 0.075); c.globalAlpha = pulse;
      c.beginPath(); c.roundRect(x + 1.5, y + 1.5, tile - 3, tile - 3, tile * 0.24); c.stroke();
      c.strokeStyle = "#ffffffcc"; c.lineWidth = 1.4; c.globalAlpha = 0.8;
      c.beginPath(); c.roundRect(x + tile * 0.14, y + tile * 0.14, tile * 0.72, tile * 0.72, tile * 0.18); c.stroke();
      c.restore();
    }
    for (const f of floaters) {
      c.globalAlpha = clamp(1 - f.life / 1.4, 0, 1);
      c.font = "800 " + Math.max(11, Math.min(15, tile * 0.3)) + "px system-ui,sans-serif";
      c.textAlign = "center"; c.textBaseline = "middle";
      c.lineWidth = 4; c.strokeStyle = "#052633cc"; c.strokeText(f.text, f.x, f.y);
      c.fillStyle = f.color; c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;
    drawPanel(c, s, now);
    if (toastT > 0 && toast) {
      c.font = "800 14px system-ui,sans-serif";
      const tw = Math.min(a.w - 24, c.measureText(toast).width + 28);
      const tx = (a.w - tw) / 2, ty = Math.max(4, layout.gy - 34);
      roundRect(c, tx, ty, tw, 28, 12, "#05202be8", "#ffe08a66", 1);
      c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#fff4c8";
      c.fillText(toast, a.w / 2, ty + 14, tw - 16);
    }
  }

  function snapshot() {
    computeLayout();
    return JSON.parse(JSON.stringify({
      currentIndex, selected, layout, progress, finished, musicOn, toast,
      state, target: ISLANDS[currentIndex].target, islandName: ISLANDS[currentIndex].name,
      centerIndex: 4 * GRID + 4
    }));
  }

  a.run({ help, menu, start: () => startIsland(currentIndex, true), update, draw, resize: computeLayout, key, down, canPause: () => true, snapshot });
})();
