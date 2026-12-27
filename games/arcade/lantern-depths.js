(() => {
  "use strict";
  const a = createArcade("lantern-depths", "Lantern Depths");
  const c = a.ctx;
  const T = 32;

  // Four handcrafted caves. ? = hidden bridge revealed by a light pulse.
  // T = hidden treasure revealed by a pulse, K = checkpoint, E = sealed exit.
  const CAVES = [
    {
      name: "Sunken Grotto",
      note: "Tide-worn caves with cold pools and old spikes. A hidden bridge waits by the western wall.",
      palette: {
        bg: "#04181c", floor: "#0b2a2d", floorAlt: "#0e3335", wall: "#17464a", wallTop: "#236167",
        wallDark: "#071b1e", accent: "#7df0e0", warm: "#ffe6a3", water: "#0e5a70", haze: "#0a2f38"
      },
      map: [
        "###################",
        "#S.......#.......T#",
        "#........#..C.....#",
        "#..##....#....##..#",
        "#..##....#....##..#",
        "#........#........#",
        "#...WWW..#..WWW...#",
        "#...WWW..?........#",
        "#........#....##..#",
        "#..C....K#.K..##..#",
        "#.^..##..#........#",
        "#....##..#....C.E.#",
        "###################"
      ]
    },
    {
      name: "Crystal Caverns",
      note: "Glittering violet chambers crossed by warm steam vents. Listen for the hiss, then move.",
      palette: {
        bg: "#0b0820", floor: "#171235", floorAlt: "#1d1640", wall: "#342a63", wallTop: "#4c3f86",
        wallDark: "#0d0a22", accent: "#d7b6ff", warm: "#ffc6ec", water: "#25448a", haze: "#241a4d"
      },
      map: [
        "###################",
        "#S.......#.......T#",
        "#........#..C.....#",
        "#..G..G..#...G....#",
        "#........#....##..#",
        "#...C....?........#",
        "#........#..G.....#",
        "#..##....#........#",
        "#..##....#.C....K.#",
        "#....K...#........#",
        "#...G....#...G..#.#",
        "#........#....C.E.#",
        "###################"
      ]
    },
    {
      name: "Ember Rift",
      note: "A hot fissure of glowing lava cracks and fire vents. Stay off the bright stone.",
      palette: {
        bg: "#160806", floor: "#2a130f", floorAlt: "#341812", wall: "#5a2e22", wallTop: "#7c4432",
        wallDark: "#1a0a08", accent: "#ffb86b", warm: "#ffe0a6", water: "#ff6b3d", haze: "#4a1d12"
      },
      map: [
        "###################",
        "#S.......#.......T#",
        "#...LL...#..C.....#",
        "#...LL...#....G...#",
        "#........#........#",
        "#..C.....?..LL....#",
        "#....G...#..LL....#",
        "#........#........#",
        "#...##...#.G...C..#",
        "#...##...#........#",
        "#..K.....#....##..#",
        "#........#...C..E.#",
        "###################"
      ]
    },
    {
      name: "Frozen Deep",
      note: "Blue ice slides you one extra tile. Spikes hide under frost and vents breathe cold mist.",
      palette: {
        bg: "#061422", floor: "#0f273e", floorAlt: "#14304a", wall: "#294c6e", wallTop: "#3d6a90",
        wallDark: "#081a2b", accent: "#a6e8ff", warm: "#ffefc4", water: "#3b6ea8", haze: "#173a5c"
      },
      map: [
        "###################",
        "#S.......#.......T#",
        "#..III...#..C.....#",
        "#..III...#....##..#",
        "#....^...#........#",
        "#........?..^...G.#",
        "#...C....#........#",
        "#..III...#.C......#",
        "#..III...#....##..#",
        "#....K...#........#",
        "#........#..C...E.#",
        "#........#..I..T..#",
        "###################"
      ]
    }
  ];

  const UPGRADES = [
    { id: "reach", name: "Reach", desc: "Bigger lantern glow and a slightly wider pulse." },
    { id: "pulse", name: "Pulse", desc: "Reveals hidden paths and treasures from farther away." },
    { id: "focus", name: "Focus", desc: "Faster lantern charge and a lower pulse cost." }
  ];
  const MAX_TIER = 3;
  const TIER_COST = [2, 4, 6];
  const DIRS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
  const KEY = (x, y) => x + "," + y;
  const fmt = t => {
    const s = Math.max(0, Math.floor(t));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };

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
    const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    return {
      unlocked: 1,
      bestTimes: [0, 0, 0, 0],
      treasures: [0, 0, 0, 0],
      bank: 0,
      upgrades: { reach: 0, pulse: 0, focus: 0 },
      reducedFlash: Boolean(calm)
    };
  }
  function loadProgress() {
    const raw = a.read("progress", null);
    const p = defaultProgress();
    if (!raw || typeof raw !== "object") return p;
    if (Number.isFinite(raw.unlocked)) p.unlocked = Math.max(1, Math.min(CAVES.length, Math.floor(raw.unlocked)));
    for (let i = 0; i < CAVES.length; i++) {
      p.bestTimes[i] = Number.isFinite(raw.bestTimes?.[i]) ? Math.max(0, Number(raw.bestTimes[i])) : 0;
      p.treasures[i] = Math.max(0, Math.min(4, Math.floor(Number(raw.treasures?.[i]) || 0)));
    }
    p.bank = Math.max(0, Math.floor(Number(raw.bank) || 0));
    for (const u of UPGRADES) {
      p.upgrades[u.id] = Math.max(0, Math.min(MAX_TIER, Math.floor(Number(raw.upgrades?.[u.id]) || 0)));
    }
    if (typeof raw.reducedFlash === "boolean") p.reducedFlash = raw.reducedFlash;
    return p;
  }
  let progress = loadProgress();
  function saveProgress() { a.save("progress", progress); }

  let mode = "menu";
  let caveIndex = 0;
  let grid = [];
  let rowsW = 19, rowsH = 13;
  let exitPos = { x: 16, y: 11 };
  let startPos = { x: 1, y: 1 };
  let totalCrystals = 0;
  let crystalsLeft = 0;
  let treasuresThisRun = 0;
  let revealedT = new Set();
  let revealedWalls = new Set();
  let health = 3;
  let time = 0;
  let pulseEnergy = 100;
  let checkpoint = null;
  let player = { x: 1, y: 1, px: 1, py: 1, fromX: 1, fromY: 1, moving: false, moveT: 0, moveDur: 0.14, face: [1, 0] };
  let lastDir = [1, 0];
  let slideLeft = 0;
  let invuln = 0;
  let repeatTimer = 0;
  let moveCooldown = 0;
  let pulses = [];
  let particles = [];
  let floats = [];
  let dust = [];
  let shake = 0;
  let flash = 0;
  let remain = 0;
  let result = null;
  let zoom = 1, offX = 0, offY = 0, viewAvail = 700;
  let lastNow = 0;
  let pointerStart = null, swiped = false;
  let darkCanvas = null, darkCtx = null;

  function upgrades() { return progress.upgrades; }
  function lightRadius() { return 2.9 + 0.45 * upgrades().reach; }
  function pulseRadius() { return 3.2 + 0.8 * upgrades().pulse + 0.25 * upgrades().reach; }
  function pulseCost() { return 42 - 4 * upgrades().focus; }
  function chargeRate() { return 8 + 3.5 * upgrades().focus; }
  function reducedFlash() { return Boolean(progress.reducedFlash); }

  const [pulseBtn, restartBtn] = a.controls([
    ["Pulse", pulse],
    ["Restart", () => startCave(caveIndex, false)]
  ]);

  function resize(w, h) {
    a.w = w; a.h = h;
    viewAvail = Math.max(160, h - 58);
    const worldW = rowsW * T, worldH = rowsH * T;
    const fit = Math.min((w - 16) / worldW, (viewAvail - 10) / worldH);
    zoom = Math.max(1, Math.min(1.9, fit));
    const viewW = worldW * zoom, viewH = worldH * zoom;
    if (viewW <= w) offX = (w - viewW) / 2;
    else offX = 0;
    if (viewH <= viewAvail) offY = Math.max(4, (viewAvail - viewH) / 2);
    else offY = 0;
  }

  function loadRun() {
    const raw = a.read("run", null);
    if (!raw || typeof raw !== "object" || !Number.isInteger(raw.cave) || raw.cave < 0 || raw.cave >= CAVES.length) return null;
    if (!Number.isInteger(raw.x) || !Number.isInteger(raw.y)) return null;
    return {
      cave: raw.cave, x: raw.x, y: raw.y, health: Math.max(1, Math.min(3, Math.floor(Number(raw.health) || 3))),
      time: Math.max(0, Number(raw.time) || 0), energy: Math.max(0, Math.min(100, Number(raw.energy) || 0)),
      cp: raw.cp && Number.isInteger(raw.cp.x) ? { x: raw.cp.x, y: raw.cp.y, time: Math.max(0, Number(raw.cp.time) || 0) } : null,
      reveal: Array.isArray(raw.reveal) ? raw.reveal.filter(k => typeof k === "string") : [],
      collected: Array.isArray(raw.collected) ? raw.collected.filter(k => typeof k === "string") : [],
      revealedT: Array.isArray(raw.revealedT) ? raw.revealedT.filter(k => typeof k === "string") : [],
      treasures: Array.isArray(raw.treasures) ? raw.treasures.filter(k => typeof k === "string") : []
    };
  }
  let savedRun = loadRun();
  function storeRun() {
    a.save("run", {
      cave: caveIndex, x: player.x, y: player.y, health, time, energy: Math.round(pulseEnergy),
      cp: checkpoint, reveal: [...revealedWalls], collected: collectedList(), revealedT: [...revealedT], treasures: treasuresList()
    });
  }
  function clearRun() { a.save("run", null); savedRun = null; }
  let collected = [];
  function collectedList() { return collected.slice(); }
  let treasures = [];
  function treasuresList() { return treasures.slice(); }
  function saveRunNow() { savedRun = { cave: caveIndex, x: player.x, y: player.y, health, time, energy: pulseEnergy, cp: checkpoint, reveal: [...revealedWalls], collected: collectedList(), revealedT: [...revealedT], treasures: treasuresList() }; a.save("run", savedRun); }

  function setupCave(index, run) {
    caveIndex = index;
    const cave = CAVES[index];
    rowsH = cave.map.length; rowsW = cave.map[0].length;
    grid = cave.map.map(row => row.split(""));
    startPos = { x: 1, y: 1 };
    exitPos = { x: 1, y: 1 };
    totalCrystals = 0;
    for (let y = 0; y < rowsH; y++) for (let x = 0; x < rowsW; x++) {
      const ch = grid[y][x];
      if (ch === "S") { startPos = { x, y }; grid[y][x] = "."; }
      else if (ch === "E") exitPos = { x, y };
      else if (ch === "C") totalCrystals++;
    }
    revealedT = new Set(run ? run.revealedT : []);
    revealedWalls = new Set();
    collected = [];
    treasures = [];
    if (run) {
      for (const k of run.reveal) {
        const [x, y] = k.split(",").map(Number);
        if (grid[y]?.[x] === "?") { grid[y][x] = "."; revealedWalls.add(k); }
      }
      for (const k of run.collected) {
        const [x, y] = k.split(",").map(Number);
        if (grid[y]?.[x] === "C") { grid[y][x] = "."; collected.push(k); }
      }
      for (const k of run.treasures) {
        const [x, y] = k.split(",").map(Number);
        if (grid[y]?.[x] === "T") { grid[y][x] = "."; treasures.push(k); }
      }
    }
    crystalsLeft = 0;
    for (const row of grid) for (const ch of row) if (ch === "C") crystalsLeft++;
    treasuresThisRun = treasures.length;
    checkpoint = run?.cp ? { ...run.cp } : null;
    health = run ? run.health : 3;
    time = run ? run.time : 0;
    pulseEnergy = run ? run.energy : 100;
    player = {
      x: run ? run.x : startPos.x, y: run ? run.y : startPos.y,
      px: run ? run.x : startPos.x, py: run ? run.y : startPos.y,
      fromX: run ? run.x : startPos.x, fromY: run ? run.y : startPos.y,
      moving: false, moveT: 0, moveDur: 0.14, face: [1, 0]
    };
    lastDir = [1, 0];
    slideLeft = 0;
    invuln = 1.2;
    repeatTimer = 0;
    moveCooldown = 0;
    pulses = [];
    particles = [];
    floats = [];
    shake = 0;
    flash = 0;
    remain = 0;
    result = null;
    pointerStart = null;
    seedDust();
    updateHud();
    resize(a.w, a.h);
  }

  function seedDust() {
    dust = [];
    for (let i = 0; i < 42; i++) {
      dust.push({
        x: Math.random() * rowsW * T, y: Math.random() * rowsH * T,
        vx: (Math.random() - 0.5) * 5, vy: -4 - Math.random() * 7,
        r: 0.7 + Math.random() * 1.7, life: 0.4 + Math.random() * 0.6, seed: Math.random() * 6.28
      });
    }
  }

  function cellAt(x, y) { return grid[y]?.[x] || "#"; }

  function isRevealed(x, y) {
    return grid[y]?.[x] === "T" && revealedT.has(KEY(x, y));
  }
  function walkable(x, y) {
    if (x < 0 || y < 0 || x >= rowsW || y >= rowsH) return false;
    const ch = grid[y][x];
    if (ch === "#" || ch === "?") return false;
    if (ch === "T") return revealedT.has(KEY(x, y));
    return true;
  }

  function updateHud() {
    if (mode === "menu" || mode === "caves" || mode === "workshop" || mode === "help") {
      const cleared = progress.bestTimes.filter(t => t > 0).length;
      const found = progress.treasures.reduce((n, v) => n + v, 0);
      a.stats("Lantern Depths", cleared + " / " + CAVES.length + " caves", "◆ " + progress.bank + " · ★ " + found);
      return;
    }
    const cave = CAVES[caveIndex];
    const hearts = "♥".repeat(Math.max(0, health)) + "♡".repeat(Math.max(0, 3 - health));
    a.stats(cave.name, hearts + " · ◆ " + crystalsLeft + " left", "★ " + treasuresThisRun + " · " + fmt(time) + " · ⚡" + Math.round(pulseEnergy));
  }

  function menu() {
    mode = "menu";
    savedRun = loadRun();
    updateHud();
    const cleared = progress.bestTimes.filter(t => t > 0).length;
    const runCave = savedRun ? CAVES[savedRun.cave] : null;
    const nextIndex = Math.min(CAVES.length - 1, Math.max(0, progress.unlocked - 1));
    const first = savedRun && runCave ? "Resume " + runCave.name : "Enter " + CAVES[nextIndex].name;
    const info = "Carry a lantern through dark caves. Find every crystal, open the sealed gate and climb out.\nMove: arrows / WASD, swipe, or use the on-screen controls. Pulse: Space, tap, or the Pulse button.\nA pulse lights hidden bridges (?) and buried treasure (★). K is a checkpoint. Red hazards hurt.\nSpend crystals in the Lantern Workshop to upgrade Reach, Pulse and Focus." +
      (savedRun && runCave ? "\n\nA saved run waits in " + runCave.name + "." : "");
    a.show("Lantern Depths", "A light in the deep", info, [
      [first, () => savedRun ? startCave(savedRun.cave, true, savedRun) : startCave(nextIndex, false)],
      ["Choose cave", caveSelect],
      ["Lantern workshop", workshop],
      ["Reduced flashes: " + (reducedFlash() ? "On" : "Off"), toggleFlash],
      ["How to play", showHelp]
    ], "menu");
  }

  function toggleFlash() {
    progress.reducedFlash = !progress.reducedFlash;
    saveProgress();
    a.tone(progress.reducedFlash ? 420 : 620, 0.12, "sine", 0.06, progress.reducedFlash ? 320 : 760);
    if (mode === "menu") menu();
    else if (mode === "help") showHelp();
  }

  function showHelp() {
    mode = "help";
    a.show("How to play", "Cave explorer's notes",
      "GOAL\nCollect every blue crystal in the cave, then step through the glowing gate. Hidden treasure (★) is optional bonus.\n\nLIGHT PULSE\nPress Space, tap the cave, or use the Pulse button. A pulse ring reveals hidden bridges marked by faint cracks and wakes buried treasure. Pulses use lantern charge (⚡); it refills on its own.\n\nCHECKPOINTS\nStep on a lantern post (K) to light it. If you lose all three hearts you can retry from the last checkpoint. Your crystals stay collected.\n\nHAZARDS\nSpikes (^) and lava (L) hurt on touch. Steam vents (G) hiss, then erupt. Water slows you. Ice slides you one extra tile.\n\nUPGRADES\nCrystals you collect go to your bank. Buy Reach, Pulse and Focus levels in the workshop. Progress, treasures and settings save in this browser.\n\nREDUCED FLASHES\nTurn this on to soften pulse flashes and remove bright hit flashes and shake.",
      [["Back", menu]], "help");
  }

  function caveSelect() {
    mode = "caves";
    const choices = [];
    for (let i = 0; i < CAVES.length; i++) {
      const open = i < progress.unlocked;
      const cleared = progress.bestTimes[i] > 0;
      const label = (i + 1) + ". " + CAVES[i].name + (open ? (cleared ? " ★" : "") : " 🔒");
      choices.push([label, open ? () => startCave(i, false) : null, "level-choice"]);
    }
    choices.push(["Back", menu]);
    a.show("Cave select", progress.bestTimes.filter(t => t > 0).length + " / " + CAVES.length + " caves cleared",
      "Each cave you escape opens the next one. Crystals: ◆ " + progress.bank + " in the bank.", choices, "caves");
  }

  function workshop() {
    mode = "workshop";
    const choices = [];
    for (const u of UPGRADES) {
      const tier = progress.upgrades[u.id];
      const cost = tier < MAX_TIER ? TIER_COST[tier] : 0;
      const label = tier >= MAX_TIER ? u.name + " · MAX" : u.name + " " + tier + "/" + MAX_TIER + " · " + cost + " ◆";
      const act = tier < MAX_TIER && progress.bank >= cost ? () => buyUpgrade(u.id) : null;
      choices.push([label, act, "level-choice"]);
    }
    choices.push(["Back", menu]);
    const info = UPGRADES.map(u => u.name + " " + progress.upgrades[u.id] + "/" + MAX_TIER + " — " + u.desc +
      (progress.upgrades[u.id] < MAX_TIER ? " Next: " + TIER_COST[progress.upgrades[u.id]] + " ◆." : " Fully upgraded.")).join("\n") +
      "\n\nCurrent lantern: glow " + lightRadius().toFixed(1) + " tiles · pulse " + pulseRadius().toFixed(1) + " tiles · cost " + pulseCost() + " · charge " + chargeRate().toFixed(0) + "/s." +
      "\nBank: ◆ " + progress.bank + " crystals. Collect more crystals in caves to afford upgrades.";
    a.show("Lantern workshop", "Tune your lantern", info, choices, "workshop");
  }

  function buyUpgrade(id) {
    const def = UPGRADES.find(u => u.id === id);
    if (!def) return;
    const tier = progress.upgrades[id];
    if (tier >= MAX_TIER) return;
    const cost = TIER_COST[tier];
    if (progress.bank < cost) { a.announce("Not enough crystals."); return; }
    progress.bank -= cost;
    progress.upgrades[id] = tier + 1;
    saveProgress();
    a.tone(520, 0.12, "triangle", 0.08, 780);
    a.tone(780, 0.18, "sine", 0.07, 1040, 0.1);
    if (mode === "workshop") workshop();
    updateHud();
  }

  function startCave(index, resume = false, run = null) {
    setupCave(index, resume ? (run || loadRun()) : null);
    mode = "playing";
    updateHud();
    a.play();
    const cave = CAVES[caveIndex];
    a.announce((resume ? "Resumed " : "Entered ") + cave.name + ". " + crystalsLeft + " crystals left.");
    saveRunNow();
  }

  function pulse() {
    if (mode !== "playing" || remain > 0) return;
    const cost = pulseCost();
    if (pulseEnergy < cost) {
      a.tone(180, 0.12, "sine", 0.05, 140);
      addFloat(player.px + 0.5, player.py - 0.1, "Lantern charge low", "#ffd0a0");
      a.announce("Lantern charge is low. Wait a moment for it to refill.");
      return;
    }
    pulseEnergy -= cost;
    pulses.push({ r: 0.2, maxR: pulseRadius(), age: 0, dur: 0.72, hit: new Set() });
    a.tone(440, 0.26, "sine", 0.075, 880);
    a.tone(660, 0.34, "sine", 0.045, 1320, 0.05);
    a.announce("Light pulse.");
    updateHud();
  }

  function addFloat(gx, gy, text, color) {
    floats.push({ x: gx, y: gy, text, color, life: 1.5, max: 1.5 });
  }
  function burst(gx, gy, count, color, speed = 1.3, size = 0.07) {
    if (a.particleRate <= 0) return;
    const total = Math.round(count * a.particleRate);
    for (let i = 0; i < total; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = (0.25 + Math.random() * 0.9) * speed;
      particles.push({ x: gx, y: gy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.6 + Math.random() * 0.9, max: 1.5, size: size * (0.6 + Math.random()), color });
    }
    if (particles.length > 380) particles.splice(0, particles.length - 380);
  }

  function hurt(reason) {
    if (mode !== "playing" || invuln > 0 || remain > 0) return;
    health = Math.max(0, health - 1);
    invuln = 1.35;
    shake = reducedFlash() ? 0 : 1;
    flash = reducedFlash() ? 0 : 0.5;
    a.tone(150, 0.22, "sawtooth", 0.085, 70);
    a.tone(95, 0.28, "square", 0.055, 45, 0.08);
    addFloat(player.px + 0.5, player.py - 0.15, reason === "lava" ? "Too hot!" : reason === "steam" ? "Steam!" : "Ouch!", "#ffb3a1");
    burst(player.x + 0.5, player.y + 0.5, 10, "#ff8f7a", 1.1, 0.07);
    a.announce("Hurt by " + (reason === "lava" ? "lava" : reason === "steam" ? "steam vent" : "spikes") + ". " + health + " hearts left.");
    updateHud();
    if (health <= 0) die();
  }

  function die() {
    if (mode !== "playing") return;
    mode = "dead";
    a.tone(210, 0.35, "sawtooth", 0.07, 100);
    a.tone(120, 0.5, "sine", 0.06, 55, 0.2);
    saveRunNow();
    a.show("The dark closes in", CAVES[caveIndex].name, "Your lantern is snuffed. Retry from the last checkpoint. Collected crystals stay in your satchel.", [
      ["Retry checkpoint", retryCheckpoint],
      ["Menu", menu]
    ], "dead");
    updateHud();
  }

  function retryCheckpoint() {
    const run = loadRun() || savedRun;
    if (!run) { menu(); return; }
    const pos = run.cp ? { x: run.cp.x, y: run.cp.y } : { x: startPos.x, y: startPos.y };
    const restore = {
      ...run, x: pos.x, y: pos.y, health: 3,
      time: run.cp ? run.cp.time : run.time, energy: Math.max(run.energy, 55)
    };
    setupCave(run.cave, restore);
    mode = "playing";
    updateHud();
    a.play();
    a.announce("Back at the checkpoint. " + health + " hearts restored.");
    saveRunNow();
  }

  function collectCrystal(x, y, silent = false) {
    const k = KEY(x, y);
    if (grid[y][x] !== "C") return;
    grid[y][x] = ".";
    collected.push(k);
    crystalsLeft--;
    progress.bank++;
    saveProgress();
    burst(x + 0.5, y + 0.5, 16, "#9ff2ff", 1.3, 0.075);
    addFloat(x + 0.5, y - 0.1, "+1 ◆", "#bfe9ff");
    if (!silent) {
      a.tone(740, 0.12, "sine", 0.075, 1040);
      a.tone(1110, 0.2, "sine", 0.055, 1400, 0.09);
      a.announce("Crystal collected. " + crystalsLeft + " left. Bank " + progress.bank + ".");
    }
    if (crystalsLeft === 0) {
      addFloat(exitPos.x + 0.5, exitPos.y - 0.2, "Gate open!", "#ffe9a8");
      a.tone(523, 0.16, "triangle", 0.07, 659);
      a.tone(784, 0.3, "triangle", 0.07, 988, 0.13);
      a.announce("All crystals found. The exit gate is open.");
    }
    updateHud();
    if (mode === "playing") saveRunNow();
  }

  function collectTreasure(x, y) {
    const k = KEY(x, y);
    if (grid[y][x] !== "T" || !revealedT.has(k)) return;
    grid[y][x] = ".";
    treasures.push(k);
    treasuresThisRun++;
    progress.treasures[caveIndex] = Math.max(progress.treasures[caveIndex] || 0, treasuresThisRun);
    saveProgress();
    postAchievement("lantern-hidden-treasure");
    burst(x + 0.5, y + 0.5, 26, "#ffe08a", 1.6, 0.085);
    addFloat(x + 0.5, y - 0.15, "Hidden treasure! ★", "#ffe9a8");
    a.tone(880, 0.14, "triangle", 0.08, 1320);
    a.tone(1320, 0.28, "sine", 0.06, 1760, 0.11);
    a.announce("Hidden treasure found. " + treasuresThisRun + " this run.");
    updateHud();
    saveRunNow();
  }

  function touchCheckpoint(x, y) {
    if (!checkpoint || checkpoint.x !== x || checkpoint.y !== y) {
      checkpoint = { x, y, time };
      addFloat(x + 0.5, y - 0.2, "Checkpoint lit", "#9fe8ff");
      burst(x + 0.5, y + 0.5, 12, "#a6e8ff", 1, 0.06);
      a.tone(620, 0.16, "sine", 0.065, 880);
      a.announce("Checkpoint lit.");
      saveRunNow();
    }
  }

  function tryExit() {
    if (crystalsLeft > 0) {
      addFloat(player.x + 0.5, player.y - 0.25, crystalsLeft + " more ◆ needed", "#ffd0a0");
      a.tone(240, 0.13, "triangle", 0.05, 190);
      a.announce("The gate is sealed. " + crystalsLeft + " crystals remain.");
      return;
    }
    finishCave();
  }

  function finishCave() {
    mode = "result";
    remain = 0;
    const cave = CAVES[caveIndex];
    const found = treasuresThisRun;
    const score = 400 + Math.max(0, Math.round((90 - time) * 5)) + collected.length * 120 + found * 250;
    const previous = progress.bestTimes[caveIndex] || 0;
    const newBest = !previous || time < previous;
    if (newBest) progress.bestTimes[caveIndex] = Math.round(time * 10) / 10;
    progress.treasures[caveIndex] = Math.max(progress.treasures[caveIndex] || 0, found);
    progress.unlocked = Math.max(progress.unlocked, Math.min(CAVES.length, caveIndex + 2));
    saveProgress();
    if (caveIndex === 0) postAchievement("lantern-first-escape");
    result = { win: true, cave: caveIndex, time, score, crystals: collected.length, treasures: found, newBest };
    a.tone(523, 0.16, "triangle", 0.08, 659);
    a.tone(659, 0.16, "triangle", 0.08, 784, 0.12);
    a.tone(784, 0.36, "triangle", 0.085, 1046, 0.24);
    clearRun();
    const actions = [];
    if (caveIndex < CAVES.length - 1) actions.push(["Next cave", () => startCave(caveIndex + 1, false)]);
    actions.push(["Replay", () => startCave(caveIndex, false)]);
    actions.push(["Menu", menu]);
    a.show("Cave cleared!", cave.name + (newBest ? " · New best" : ""),
      "Time " + fmt(time) + " · Crystals " + collected.length + "/" + totalCrystals + " · Hidden treasures " + found + " · Score " + score,
      actions, "result");
    a.announce("Cave cleared in " + fmt(time) + ".");
    updateHud();
  }

  function geyserState(x, y) {
    const phase = (time + ((x * 7 + y * 3) % 5) * 0.55) % 3.1;
    return phase;
  }
  function geyserHitting(x, y) {
    const phase = geyserState(x, y);
    return phase >= 1.05 && phase < 1.95;
  }
  function geyserWarning(x, y) {
    const phase = geyserState(x, y);
    return phase >= 0.35 && phase < 1.05;
  }

  function stepTile(dx, dy) {
    if (mode !== "playing" || player.moving || remain > 0) return false;
    if (!dx && !dy) return false;
    lastDir = [dx, dy];
    player.face = [dx, dy];
    const nx = player.x + dx, ny = player.y + dy;
    if (!walkable(nx, ny)) {
      a.tone(120, 0.05, "triangle", 0.025, 90);
      return false;
    }
    player.fromX = player.x;
    player.fromY = player.y;
    player.x = nx;
    player.y = ny;
    player.moving = true;
    player.moveT = 0;
    const dest = cellAt(nx, ny);
    player.moveDur = dest === "W" ? 0.24 : 0.14;
    slideLeft = 0;
    a.tone(dest === "W" ? 230 : 180 + Math.random() * 25, 0.045, "triangle", 0.028, 140);
    return true;
  }

  function arriveAtTile() {
    const x = player.x, y = player.y;
    player.px = x; player.py = y;
    const ch = cellAt(x, y);
    if (ch === "^" || ch === "L") hurt(ch === "L" ? "lava" : "spikes");
    if (ch === "G" && geyserHitting(x, y)) hurt("steam");
    if (ch === "C") collectCrystal(x, y);
    if (ch === "T" && revealedT.has(KEY(x, y))) collectTreasure(x, y);
    if (ch === "K") touchCheckpoint(x, y);
    if (ch === "E") tryExit();
    if (mode === "playing" && ch === "I" && (lastDir[0] || lastDir[1])) slideLeft = 1;
    if (mode === "playing") saveRunNow();
  }

  function key(code) {
    if (mode !== "playing") return;
    if (code === "Space" || code === "Enter") {
      if (code === "Space") pulse();
      return;
    }
    if (code === "KeyR") {
      startCave(caveIndex, false);
      return;
    }
    const dir = DIRS[code];
    if (dir && !player.moving) {
      stepTile(dir[0], dir[1]);
    }
  }

  function down(p) {
    if (mode !== "playing" || !p) return;
    pointerStart = { x: p.x, y: p.y, t: performance.now(), id: p.id };
    swiped = false;
  }
  function move(p) {
    if (mode !== "playing" || !pointerStart || !p) return;
    if (p.id !== undefined && pointerStart.id !== undefined && p.id !== pointerStart.id) return;
    const dx = p.x - pointerStart.x, dy = p.y - pointerStart.y;
    if (Math.hypot(dx, dy) >= 26) {
      swiped = true;
      if (Math.abs(dx) > Math.abs(dy)) stepTile(dx > 0 ? 1 : -1, 0);
      else stepTile(0, dy > 0 ? 1 : -1);
      pointerStart = { x: p.x, y: p.y, t: performance.now(), id: p.id };
    }
  }
  function up(p) {
    if (mode !== "playing" || !pointerStart) return;
    const dt = performance.now() - pointerStart.t;
    const dist = Math.hypot((p?.x || 0) - pointerStart.x, (p?.y || 0) - pointerStart.y);
    if (!swiped && dt < 520 && dist < 22) pulse();
    pointerStart = null;
  }

  function revealPulse(pulse) {
    for (let y = 1; y < rowsH - 1; y++) {
      for (let x = 1; x < rowsW - 1; x++) {
        const ch = grid[y][x];
        if (ch !== "?" && ch !== "T") continue;
        const k = KEY(x, y);
        if (pulse.hit.has(k)) continue;
        if (ch === "T" && revealedT.has(k)) continue;
        const dx = x + 0.5 - (player.px + 0.5), dy = y + 0.5 - (player.py + 0.5);
        if (Math.hypot(dx, dy) <= pulse.r) {
          pulse.hit.add(k);
          if (ch === "?") {
            grid[y][x] = ".";
            revealedWalls.add(k);
            burst(x + 0.5, y + 0.5, 10, "#ffe6a3", 0.9, 0.055);
            a.tone(560, 0.1, "sine", 0.05, 820);
          } else {
            revealedT.add(k);
            burst(x + 0.5, y + 0.5, 12, "#ffe08a", 1, 0.06);
            addFloat(x + 0.5, y - 0.1, "Something glints...", "#ffe9a8");
            a.tone(990, 0.14, "triangle", 0.045, 1320);
          }
          saveRunNow();
        }
      }
    }
  }

  function update(dt) {
    if (mode !== "playing") return;
    dt = Math.min(0.06, Math.max(0, dt));
    time += dt;
    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 2.4);
    if (flash > 0) flash = Math.max(0, flash - dt * 1.8);
    if (moveCooldown > 0) moveCooldown = Math.max(0, moveCooldown - dt);
    if (remain > 0) { remain -= dt; if (remain <= 0) finishCave(); }
    pulseEnergy = Math.min(100, pulseEnergy + chargeRate() * dt);

    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      p.age += dt;
      p.r = p.maxR * Math.min(1, p.age / p.dur);
      revealPulse(p);
      if (p.age >= p.dur) pulses.splice(i, 1);
    }

    if (player.moving) {
      player.moveT = Math.min(1, player.moveT + dt / player.moveDur);
      const k = player.moveT * player.moveT * (3 - 2 * player.moveT);
      player.px = player.fromX + (player.x - player.fromX) * k;
      player.py = player.fromY + (player.y - player.fromY) * k;
      if (player.moveT >= 1) {
        player.moving = false;
        arriveAtTile();
        moveCooldown = 0.04;
      }
    } else if (mode === "playing") {
      if (slideLeft > 0) {
        slideLeft--;
        if (!stepTile(lastDir[0], lastDir[1])) slideLeft = 0;
      } else {
        // Keyboard hold repeats at a comfortable pace.
        if (repeatTimer > 0) repeatTimer -= dt;
        if (repeatTimer <= 0 && a.keys && a.keys.size) {
          let codes = [...a.keys];
          if (a.keys.has("ArrowUp")) codes = ["ArrowUp"];
          else if (a.keys.has("ArrowDown")) codes = ["ArrowDown"];
          else if (a.keys.has("ArrowLeft")) codes = ["ArrowLeft"];
          else if (a.keys.has("ArrowRight")) codes = ["ArrowRight"];
          for (const code of codes) {
            const dir = DIRS[code];
            if (dir) { if (stepTile(dir[0], dir[1])) { repeatTimer = 0.15; break; } }
          }
        }
      }
      // Standing hazards can hurt again after invulnerability ends.
      const ch = cellAt(player.x, player.y);
      if (ch === "^" || ch === "L") hurt(ch === "L" ? "lava" : "spikes");
      else if (ch === "G" && geyserHitting(player.x, player.y)) hurt("steam");
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.exp(-2.2 * dt); p.vy *= Math.exp(-2.2 * dt);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt; f.y -= dt * 0.5;
      if (f.life <= 0) floats.splice(i, 1);
    }
    for (const d of dust) {
      d.x += (d.vx + Math.sin(time * 0.7 + d.seed) * 4) * dt;
      d.y += d.vy * dt;
      if (d.y < -4) { d.y = rowsH * T + 4; d.x = Math.random() * rowsW * T; }
      if (d.x < -4) d.x = rowsW * T + 4;
      if (d.x > rowsW * T + 4) d.x = -4;
    }
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function worldToScreen(wx, wy) { return { x: wx * zoom + offX, y: wy * zoom + offY }; }

  function ensureDarkLayer() {
    if (typeof document === "undefined") return false;
    if (!darkCanvas) {
      darkCanvas = document.createElement("canvas");
      darkCtx = darkCanvas.getContext("2d");
    }
    const w = Math.max(1, Math.round(a.w)), h = Math.max(1, Math.round(a.h));
    if (darkCanvas.width !== w || darkCanvas.height !== h) { darkCanvas.width = w; darkCanvas.height = h; }
    return Boolean(darkCtx);
  }

  function floorColor(pal, x, y) {
    const checker = (x * 31 + y * 17) % 7;
    if (checker === 0) return pal.floorAlt;
    return pal.floor;
  }

  function drawTile(ch, x, y, pal, now) {
    const px = x * T, py = y * T;
    const hidden = ch === "?";
    const wallLike = ch === "#" || hidden;
    if (wallLike) {
      // Rough rock blocks with lit upper edges.
      c.fillStyle = pal.wallDark;
      c.fillRect(px, py, T, T);
      const jag = ((x * 13 + y * 7) % 5) * 0.7;
      c.fillStyle = pal.wall;
      c.beginPath();
      c.roundRect(px + 1, py + 1 + jag * 0.2, T - 2, T - 3, 5);
      c.fill();
      c.fillStyle = pal.wallTop;
      c.beginPath();
      c.roundRect(px + 3, py + 2, T - 6, 4.5, 2.5);
      c.fill();
      c.fillStyle = "rgba(0,0,0,.2)";
      c.fillRect(px + 3, py + T - 8, T - 6, 3);
      c.fillStyle = "rgba(255,255,255,.06)";
      c.fillRect(px + 5, py + 9, 5, 2);
      if (hidden) {
        // Faint runes mark where a pulse can open a hidden way.
        c.strokeStyle = pal.accent;
        c.globalAlpha = 0.34 + 0.12 * Math.sin(now * 2 + x + y);
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(px + 9, py + 21); c.lineTo(px + 16, py + 12); c.lineTo(px + 23, py + 19);
        c.moveTo(px + 13, py + 23); c.lineTo(px + 19, py + 16);
        c.stroke();
        c.globalAlpha = 1;
      }
      return;
    }
    c.fillStyle = floorColor(pal, x, y);
    c.fillRect(px, py, T, T);
    c.fillStyle = "rgba(0,0,0,.09)";
    c.fillRect(px, py + T - 1.5, T, 1.5);
    const seed = (x * 97 + y * 53) % 11;
    if (seed === 2) { c.fillStyle = "rgba(255,255,255,.045)"; c.fillRect(px + 7, py + 8, 4, 2); }
    if (seed === 5) { c.fillStyle = "rgba(0,0,0,.12)"; c.beginPath(); c.arc(px + 22, py + 22, 2.2, 0, 6.3); c.fill(); }
    if (ch === "W") {
      c.fillStyle = pal.water;
      c.fillRect(px + 1, py + 1, T - 2, T - 2);
      c.strokeStyle = "rgba(255,255,255,.28)";
      c.lineWidth = 1.4;
      c.beginPath();
      for (let k = 0; k < 2; k++) {
        const yy = py + 11 + k * 10 + Math.sin(now * 2.4 + x * 0.8 + k) * 1.6;
        c.moveTo(px + 5, yy);
        c.quadraticCurveTo(px + 12, yy - 3, px + 18, yy);
        c.quadraticCurveTo(px + 23, yy + 2, px + 27, yy);
      }
      c.stroke();
    } else if (ch === "I") {
      c.fillStyle = "rgba(180,235,255,.55)";
      c.fillRect(px + 1.5, py + 1.5, T - 3, T - 3);
      c.strokeStyle = "rgba(255,255,255,.5)";
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(px + 5, py + 9); c.lineTo(px + 14, py + 5); c.moveTo(px + 18, py + 24); c.lineTo(px + 26, py + 19);
      c.moveTo(px + 8, py + 22); c.lineTo(px + 13, py + 26);
      c.stroke();
    } else if (ch === "L") {
      const g = c.createLinearGradient(px, py, px + T, py + T);
      g.addColorStop(0, "#ff8a3d"); g.addColorStop(1, "#b52a12");
      c.fillStyle = g;
      c.beginPath(); c.roundRect(px + 1.5, py + 1.5, T - 3, T - 3, 7); c.fill();
      c.fillStyle = "rgba(255,232,150,.85)";
      for (let k = 0; k < 3; k++) {
        const bx = px + 7 + k * 9 + Math.sin(now * 2 + k + x) * 1.5;
        const by = py + 12 + ((k * 7 + y * 3) % 12);
        c.beginPath(); c.arc(bx, by, 1.6 + 0.5 * Math.sin(now * 5 + k), 0, 6.3); c.fill();
      }
      c.fillStyle = "rgba(255,150,60,.2)";
      c.beginPath(); c.arc(px + 16, py + 16, 20, 0, 6.3); c.fill();
    } else if (ch === "^") {
      c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(px + 16, py + 25, 11, 4, 0, 0, 6.3); c.fill();
      for (let k = 0; k < 3; k++) {
        const sx = px + 6 + k * 8;
        c.fillStyle = "#c9d4dc";
        c.beginPath(); c.moveTo(sx, py + 25); c.lineTo(sx + 4.5, py + 8); c.lineTo(sx + 9, py + 25); c.closePath(); c.fill();
        c.fillStyle = "#768794";
        c.beginPath(); c.moveTo(sx + 4.5, py + 8); c.lineTo(sx + 9, py + 25); c.lineTo(sx + 5, py + 25); c.closePath(); c.fill();
        c.fillStyle = "#ffb0a0"; c.beginPath(); c.arc(sx + 4.5, py + 10, 1.2, 0, 6.3); c.fill();
      }
    } else if (ch === "G") {
      const phase = geyserState(x, y);
      const erupting = phase >= 1.05 && phase < 1.95;
      const warning = phase >= 0.35 && phase < 1.05;
      c.fillStyle = "#1e3038";
      c.beginPath(); c.ellipse(px + 16, py + 20, 11, 7, 0, 0, 6.3); c.fill();
      c.strokeStyle = "#5d7c86"; c.lineWidth = 2;
      c.beginPath(); c.ellipse(px + 16, py + 20, 8, 4.8, 0, 0, 6.3); c.stroke();
      c.fillStyle = "#081418"; c.beginPath(); c.ellipse(px + 16, py + 20, 5, 3, 0, 0, 6.3); c.fill();
      if (erupting) {
        const g = c.createRadialGradient(px + 16, py + 14, 1, px + 16, py + 12, 20);
        g.addColorStop(0, "rgba(255,255,255,.92)"); g.addColorStop(0.55, "rgba(200,235,255,.55)"); g.addColorStop(1, "rgba(200,235,255,0)");
        c.fillStyle = g;
        c.beginPath(); c.arc(px + 16, py + 14, 20, 0, 6.3); c.fill();
        c.fillStyle = "rgba(255,255,255,.8)";
        for (let k = 0; k < 4; k++) {
          c.beginPath(); c.arc(px + 9 + k * 5 + Math.sin(now * 12 + k) * 2, py + 5 + (k % 2) * 5, 3.4, 0, 6.3); c.fill();
        }
      } else if (warning) {
        c.fillStyle = "rgba(255,220,160,.8)";
        for (let k = 0; k < 3; k++) {
          const r = 2 + ((now * 18 + k * 6) % 9);
          c.globalAlpha = 0.7 - r / 14;
          c.beginPath(); c.arc(px + 16 + Math.sin(now * 7 + k * 2) * 4, py + 18 - r, r * 0.55, 0, 6.3); c.fill();
        }
        c.globalAlpha = 1;
      }
    } else if (ch === "C") {
      const bob = Math.sin(now * 2.6 + x * 0.9 + y * 0.5) * 1.8;
      const glow = c.createRadialGradient(px + 16, py + 16 + bob, 1, px + 16, py + 16 + bob, 21);
      glow.addColorStop(0, "rgba(140,235,255,.55)"); glow.addColorStop(1, "rgba(140,235,255,0)");
      c.fillStyle = glow; c.fillRect(px - 6, py - 6, T + 12, T + 12);
      c.fillStyle = "#0d3a55";
      c.beginPath(); c.ellipse(px + 16, py + 27, 8, 3, 0, 0, 6.3); c.fill();
      c.save();
      c.translate(px + 16, py + 15 + bob);
      c.rotate(Math.sin(now * 1.4 + x) * 0.16);
      c.fillStyle = "#56d5ff";
      c.beginPath(); c.moveTo(0, -11); c.lineTo(8, -1); c.lineTo(0, 11); c.lineTo(-8, -1); c.closePath(); c.fill();
      c.fillStyle = "#c6f5ff";
      c.beginPath(); c.moveTo(0, -11); c.lineTo(3, -1); c.lineTo(0, 11); c.lineTo(-2, -1); c.closePath(); c.fill();
      c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 1; c.stroke();
      c.restore();
    } else if (ch === "T") {
      if (!revealedT.has(KEY(x, y))) {
        drawTile("#", x, y, pal, now);
        return;
      }
      const bob = Math.sin(now * 3 + x) * 1.6;
      const glow = c.createRadialGradient(px + 16, py + 17 + bob, 1, px + 16, py + 17 + bob, 22);
      glow.addColorStop(0, "rgba(255,215,120,.65)"); glow.addColorStop(1, "rgba(255,215,120,0)");
      c.fillStyle = glow; c.fillRect(px - 6, py - 6, T + 12, T + 12);
      c.fillStyle = "#7a4a18"; c.beginPath(); c.roundRect(px + 8, py + 14 + bob, 16, 12, 3); c.fill();
      c.fillStyle = "#ffd26b"; c.beginPath(); c.roundRect(px + 8, py + 12 + bob, 16, 5, 2); c.fill();
      c.fillStyle = "#fff3c4"; c.fillRect(px + 14.5, py + 17 + bob, 3, 4);
      c.fillStyle = "rgba(255,240,190,.9)";
      c.beginPath(); c.arc(px + 16 + Math.sin(now * 2.2) * 7, py + 7 + bob, 1.5, 0, 6.3); c.fill();
    } else if (ch === "K") {
      const lit = checkpoint && checkpoint.x === x && checkpoint.y === y;
      c.fillStyle = "#22343b"; c.fillRect(px + 14.5, py + 12, 3, 17);
      c.fillStyle = "#4f6b74"; c.fillRect(px + 11, py + 27, 10, 3);
      const g = c.createRadialGradient(px + 16, py + 11, 1, px + 16, py + 11, 18);
      g.addColorStop(0, lit ? "rgba(130,225,255,.7)" : "rgba(130,225,255,.22)"); g.addColorStop(1, "rgba(130,225,255,0)");
      c.fillStyle = g; c.beginPath(); c.arc(px + 16, py + 11, 18, 0, 6.3); c.fill();
      c.fillStyle = "#122229"; c.beginPath(); c.roundRect(px + 11, py + 5, 10, 12, 3); c.fill();
      c.fillStyle = lit ? "#a6ecff" : "#3f6d7d";
      c.beginPath(); c.ellipse(px + 16, py + 11, 3.4, 4.6, 0, 0, 6.3); c.fill();
    } else if (ch === "E") {
      const open = crystalsLeft === 0;
      c.fillStyle = "#101d25";
      c.beginPath(); c.moveTo(px + 5, py + 29); c.lineTo(px + 5, py + 14); c.quadraticCurveTo(px + 16, py + 1, px + 27, py + 14); c.lineTo(px + 27, py + 29); c.closePath(); c.fill();
      const g = c.createRadialGradient(px + 16, py + 18, 1, px + 16, py + 18, open ? 24 : 12);
      if (open) { g.addColorStop(0, "rgba(255,232,160,.95)"); g.addColorStop(1, "rgba(255,200,90,0)"); }
      else { g.addColorStop(0, "rgba(110,150,170,.5)"); g.addColorStop(1, "rgba(110,150,170,0)"); }
      c.fillStyle = g;
      c.beginPath(); c.moveTo(px + 9, py + 29); c.lineTo(px + 9, py + 16); c.quadraticCurveTo(px + 16, py + 8, px + 23, py + 16); c.lineTo(px + 23, py + 29); c.closePath(); c.fill();
      c.strokeStyle = open ? "#ffe6a3" : "#6d8c99";
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(px + 5, py + 29); c.lineTo(px + 5, py + 14); c.quadraticCurveTo(px + 16, py + 1, px + 27, py + 14); c.lineTo(px + 27, py + 29); c.stroke();
      if (!open) {
        c.fillStyle = "#8fb2bf";
        c.beginPath(); c.roundRect(px + 13, py + 18, 6, 7, 2); c.fill();
      }
    }
  }

  // Called inside the world transform: all values here are in world pixels.
  function drawPlayer(now) {
    const s = { x: (player.px + 0.5) * T, y: (player.py + 0.5) * T };
    const r = 10.2;
    const bob = Math.sin(now * 4) * 1.3;
    // Shadow
    c.fillStyle = "rgba(0,0,0,.38)";
    c.beginPath(); c.ellipse(s.x, s.y + r * 0.95, r * 0.95, r * 0.42, 0, 0, 6.3); c.fill();
    // Cloak
    c.fillStyle = invuln > 0 && Math.floor(now * 12) % 2 === 0 ? "#8fa9b8" : "#2c4b57";
    c.beginPath(); c.ellipse(s.x, s.y + bob, r, r * 1.1, 0, 0, 6.3); c.fill();
    c.fillStyle = "#3f6a76";
    c.beginPath(); c.ellipse(s.x, s.y - r * 0.25 + bob, r * 0.86, r * 0.72, 0, 0, 6.3); c.fill();
    // Hood
    c.fillStyle = "#1c333d";
    c.beginPath(); c.arc(s.x, s.y - r * 0.55 + bob, r * 0.6, 0, 6.3); c.fill();
    // Face and eyes
    c.fillStyle = "#e9d8b4";
    c.beginPath(); c.arc(s.x + player.face[0] * 1.6, s.y - r * 0.48 + bob + player.face[1] * 1.2, r * 0.33, 0, 6.3); c.fill();
    c.fillStyle = "#15242b";
    c.beginPath(); c.arc(s.x - 2.1 + player.face[0] * 1.6, s.y - r * 0.5 + bob, 1.25, 0, 6.3); c.fill();
    c.beginPath(); c.arc(s.x + 2.1 + player.face[0] * 1.6, s.y - r * 0.5 + bob, 1.25, 0, 6.3); c.fill();
    // Lantern arm + lamp
    const lx = s.x + player.face[0] * r * 1.2 + 3, ly = s.y + player.face[1] * r * 0.8 + bob - r * 0.25;
    c.strokeStyle = "#c9a45d"; c.lineWidth = 2.2; c.lineCap = "round";
    c.beginPath(); c.moveTo(s.x + r * 0.55, s.y + bob); c.lineTo(lx, ly); c.stroke();
    const lg = c.createRadialGradient(lx, ly, 1, lx, ly, 20);
    lg.addColorStop(0, "rgba(255,236,170,.95)"); lg.addColorStop(0.45, "rgba(255,200,90,.55)"); lg.addColorStop(1, "rgba(255,190,80,0)");
    c.fillStyle = lg; c.beginPath(); c.arc(lx, ly, 20, 0, 6.3); c.fill();
    c.fillStyle = "#fff2bf"; c.beginPath(); c.roundRect(lx - 3.6, ly - 4.6, 7.2, 9.2, 2.4); c.fill();
    c.strokeStyle = "#7a5a24"; c.lineWidth = 1.2; c.strokeRect(lx - 3.6, ly - 4.6, 7.2, 9.2);
  }

  function draw(now) {
    lastNow = now;
    const cave = CAVES[caveIndex] || CAVES[0];
    const pal = cave.palette;
    // Background gradient
    const bg = c.createLinearGradient(0, 0, 0, a.h);
    bg.addColorStop(0, pal.bg); bg.addColorStop(1, "#020608");
    c.fillStyle = bg; c.fillRect(0, 0, a.w, a.h);

    let camX = 0, camY = 0;
    const worldW = rowsW * T, worldH = rowsH * T;
    const viewW = worldW * zoom, viewH = worldH * zoom;
    if (viewW > a.w) {
      camX = Math.max(0, Math.min(viewW - a.w, (player.px + 0.5) * T * zoom - a.w / 2));
      offX = -camX;
    }
    if (viewH > Math.max(120, a.h - 58)) {
      camY = Math.max(0, Math.min(viewH - viewAvail, (player.py + 0.5) * T * zoom - viewAvail / 2));
      offY = -camY;
    }

    // Subtle ambient glow behind cave
    const amb = c.createRadialGradient(a.w / 2, viewAvail / 2, 20, a.w / 2, viewAvail / 2, Math.max(a.w, a.h) * 0.8);
    amb.addColorStop(0, pal.haze); amb.addColorStop(1, "rgba(0,0,0,0)");
    c.globalAlpha = 0.45; c.fillStyle = amb; c.fillRect(0, 0, a.w, a.h); c.globalAlpha = 1;

    c.save();
    if (shake > 0 && !reducedFlash()) {
      c.translate(Math.sin(now * 83) * shake * 3, Math.cos(now * 71) * shake * 2.4);
    }
    // World transform
    c.save();
    c.translate(offX, offY);
    c.scale(zoom, zoom);
    for (let y = 0; y < rowsH; y++) {
      for (let x = 0; x < rowsW; x++) drawTile(grid[y][x], x, y, pal, now);
    }
    // Debris decals
    c.globalAlpha = 0.5;
    c.fillStyle = "#000";
    c.globalAlpha = 1;

    // World-space particles
    for (const p of particles) {
      c.globalAlpha = Math.max(0, Math.min(1, p.life / p.max * 1.6));
      c.fillStyle = p.color;
      c.beginPath(); c.arc(p.x * T, p.y * T, p.size * T, 0, 6.3); c.fill();
    }
    c.globalAlpha = 1;
    // Player in world space
    drawPlayer(now);
    // World floats
    for (const f of floats) {
      c.globalAlpha = Math.max(0, Math.min(1, f.life / f.max * 1.8));
      c.fillStyle = f.color;
      c.font = "700 10.5px system-ui, sans-serif";
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(f.text, f.x * T, f.y * T);
    }
    c.globalAlpha = 1;
    c.restore();

    // Dynamic lighting: darkness layer with soft holes.
    const playerScreen = worldToScreen((player.px + 0.5) * T, (player.py + 0.5) * T);
    const flicker = 0.94 + 0.06 * Math.sin(now * 7.3) + (reducedFlash() ? 0 : 0.025 * Math.sin(now * 17.1));
    const lightPx = lightRadius() * T * zoom * flicker;
    if (ensureDarkLayer()) {
      darkCtx.setTransform(1, 0, 0, 1, 0, 0);
      darkCtx.clearRect(0, 0, darkCanvas.width, darkCanvas.height);
      darkCtx.fillStyle = reducedFlash() ? "rgba(3,8,13,.86)" : "rgba(2,5,11,.9)";
      darkCtx.fillRect(0, 0, darkCanvas.width, darkCanvas.height);
      darkCtx.globalCompositeOperation = "destination-out";
      const hole = (x, y, r, strength) => {
        if (r <= 0 || strength <= 0) return;
        const g = darkCtx.createRadialGradient(x, y, r * 0.12, x, y, r);
        g.addColorStop(0, "rgba(0,0,0," + strength + ")");
        g.addColorStop(0.6, "rgba(0,0,0," + (strength * 0.72) + ")");
        g.addColorStop(1, "rgba(0,0,0,0)");
        darkCtx.fillStyle = g;
        darkCtx.beginPath(); darkCtx.arc(x, y, r, 0, 6.3); darkCtx.fill();
      };
      hole(playerScreen.x, playerScreen.y, lightPx, 1);
      for (const p of pulses) {
        const s = worldToScreen((player.px + 0.5) * T, (player.py + 0.5) * T);
        const fade = Math.min(1, (p.dur - p.age) / 0.28);
        hole(s.x, s.y, p.r * T * zoom, (reducedFlash() ? 0.4 : 0.8) * fade);
      }
      // Soft beacon lights for key places.
      if (exitPos) {
        const es = worldToScreen((exitPos.x + 0.5) * T, (exitPos.y + 0.5) * T);
        hole(es.x, es.y, (crystalsLeft === 0 ? 1.9 : 0.85) * T * zoom, crystalsLeft === 0 ? 0.34 : 0.15);
      }
      if (checkpoint) {
        const cs = worldToScreen((checkpoint.x + 0.5) * T, (checkpoint.y + 0.5) * T);
        hole(cs.x, cs.y, 1.25 * T * zoom, 0.3);
      }
      for (let y = 1; y < rowsH - 1; y++) for (let x = 1; x < rowsW - 1; x++) {
        if (grid[y][x] === "C") {
          const ds = worldToScreen((x + 0.5) * T, (y + 0.5) * T);
          const dd = Math.hypot(ds.x - playerScreen.x, ds.y - playerScreen.y);
          if (dd < lightPx * 1.9) hole(ds.x, ds.y, 0.9 * T * zoom, 0.16);
        }
      }
      darkCtx.globalCompositeOperation = "source-over";
      c.drawImage(darkCanvas, 0, 0, a.w, a.h);
    } else {
      // Fallback for non-browser test canvases.
      c.fillStyle = "rgba(2,5,11,.35)";
      c.fillRect(0, 0, a.w, a.h);
    }

    // Additive pulse rings and warm lantern glow above the darkness.
    c.save();
    c.globalCompositeOperation = "lighter";
    const warm = c.createRadialGradient(playerScreen.x, playerScreen.y, 1, playerScreen.x, playerScreen.y, 54 * zoom);
    warm.addColorStop(0, reducedFlash() ? "rgba(255,222,150,.14)" : "rgba(255,224,160,.24)");
    warm.addColorStop(1, "rgba(255,200,90,0)");
    c.fillStyle = warm; c.beginPath(); c.arc(playerScreen.x, playerScreen.y, 54 * zoom, 0, 6.3); c.fill();
    for (const p of pulses) {
      const s = worldToScreen((player.px + 0.5) * T, (player.py + 0.5) * T);
      const fade = Math.max(0, 1 - p.age / p.dur);
      const rr = p.r * T * zoom;
      c.strokeStyle = "rgba(140,235,255," + ((reducedFlash() ? 0.2 : 0.6) * fade) + ")";
      c.lineWidth = (reducedFlash() ? 1.6 : 3) * zoom;
      c.beginPath(); c.arc(s.x, s.y, rr, 0, 6.3); c.stroke();
      c.strokeStyle = "rgba(255,240,190," + ((reducedFlash() ? 0.12 : 0.34) * fade) + ")";
      c.lineWidth = 1.3 * zoom;
      c.beginPath(); c.arc(s.x, s.y, rr * 0.72, 0, 6.3); c.stroke();
    }
    // Floating dust motes catch the light.
    for (const d of dust) {
      const ds = worldToScreen(d.x, d.y);
      const dd = Math.hypot(ds.x - playerScreen.x, ds.y - playerScreen.y);
      const alpha = Math.max(0, 1 - dd / (lightPx * 1.5)) * 0.55;
      if (alpha > 0.02) {
        c.fillStyle = pal.accent;
        c.globalAlpha = alpha;
        c.beginPath(); c.arc(ds.x, ds.y, d.r * zoom, 0, 6.3); c.fill();
      }
    }
    c.restore();

    // Hit flash (skipped in reduced-flash mode).
    if (flash > 0 && !reducedFlash()) {
      c.fillStyle = "rgba(255,120,100," + (flash * 0.32) + ")";
      c.fillRect(0, 0, a.w, a.h);
    }
    // Vignette and border glow
    const vig = c.createRadialGradient(a.w / 2, viewAvail / 2, Math.min(a.w, viewAvail) * 0.35, a.w / 2, viewAvail / 2, Math.max(a.w, viewAvail) * 0.75);
    vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, "rgba(0,0,0,.42)");
    c.fillStyle = vig; c.fillRect(0, 0, a.w, a.h);

    // Tiny in-canvas charge bar + cave label above the tools bar for quick reading on phones.
    if (mode === "playing" || mode === "dead" || mode === "result") {
      const barW = Math.min(190, a.w * 0.44), barH = 7;
      const bx = 12, by = 12;
      c.fillStyle = "rgba(4,12,18,.72)";
      c.beginPath(); c.roundRect(bx - 5, by - 5, barW + 10, barH + 10, 8); c.fill();
      c.fillStyle = "rgba(255,255,255,.12)";
      c.beginPath(); c.roundRect(bx, by, barW, barH, 4); c.fill();
      const frac = Math.max(0, Math.min(1, pulseEnergy / 100));
      const grad = c.createLinearGradient(bx, 0, bx + barW, 0);
      grad.addColorStop(0, "#8ef0d8"); grad.addColorStop(1, "#ffe6a3");
      c.fillStyle = grad;
      c.beginPath(); c.roundRect(bx, by, Math.max(2, barW * frac), barH, 4); c.fill();
      c.fillStyle = "rgba(240,250,255,.75)";
      c.font = "600 10px system-ui, sans-serif";
      c.textAlign = "left"; c.textBaseline = "middle";
      c.fillText((cave && mode !== "menu" ? cave.name : "Lantern") + "  ·  pulse ⚡", bx + 2, by + barH + 10);
    }
    c.restore();
  }

  function snapshot() {
    let treasuresLeft = 0;
    for (let y = 0; y < rowsH; y++) for (let x = 0; x < rowsW; x++) {
      if (grid[y]?.[x] === "T" && revealedT.has(KEY(x, y))) treasuresLeft++;
    }
    let hiddenLeft = 0;
    for (const row of grid) for (const ch of row) if (ch === "?") hiddenLeft++;
    return {
      mode, cave: caveIndex, caveName: CAVES[caveIndex]?.name || "",
      player: { x: player.x, y: player.y, px: player.px, py: player.py, moving: player.moving, face: player.face.slice() },
      health, crystalsLeft, crystalsTotal: totalCrystals, crystalsCollected: collected.length,
      treasuresLeft, treasuresThisRun, treasuresTotal: CAVES[caveIndex]?.map.flatMap(r => [...r]).filter(ch => ch === "T").length || 0,
      bank: progress.bank, pulseEnergy, checkpoint: checkpoint ? { ...checkpoint } : null,
      time, rows: grid.map(row => row.join("")), exit: { ...exitPos },
      hiddenLeft, revealedTreasures: [...revealedT], hiddenWallsRevealed: [...revealedWalls],
      upgrades: { ...progress.upgrades }, reducedFlash: reducedFlash(),
      lightRadius: lightRadius(), pulseRadius: pulseRadius(), pulseCost: pulseCost(), chargeRate: chargeRate(),
      progress: { unlocked: progress.unlocked, bestTimes: progress.bestTimes.slice(), treasures: progress.treasures.slice(), bank: progress.bank, upgrades: { ...progress.upgrades }, reducedFlash: progress.reducedFlash },
      run: savedRun ? { ...savedRun, reveal: savedRun.reveal?.slice?.(), collected: savedRun.collected?.slice?.(), revealedT: savedRun.revealedT?.slice?.(), treasures: savedRun.treasures?.slice?.() } : loadRun(),
      result
    };
  }

  resize(a.w || 390, a.h || 720);
  setupCave(0, null);
  const handlers = {
    help: "Arrows or WASD move. Space pulses the lantern to reveal hidden paths and treasure. Tap or swipe on touch screens. P pauses.",
    menu,
    start: () => startCave(caveIndex, false),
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
