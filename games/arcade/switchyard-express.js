(() => {
  "use strict";
  const a = createArcade("switchyard-express", "Switchyard Express");
  const c = a.ctx;
  const W = 11, H = 7;
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const OPP = [2, 3, 0, 1];
  const CHARS = {
    H: [1, 3], V: [0, 2], 1: [1, 2], 2: [2, 3], 3: [0, 1], 4: [0, 3],
    T: [0, 1, 2], t: [0, 2, 3], L: [1, 2, 3], l: [0, 1, 3], "+": [0, 1, 2, 3]
  };
  const TYPES = {
    local: { name: "Local", color: "#7df0a5", dark: "#1d5c3d", light: "#d9ffe6", speed: 1.2, glyph: "L", len: 0.5, wid: 0.32 },
    express: { name: "Express", color: "#ff6f6f", dark: "#6b2024", light: "#ffdede", speed: 1.8, glyph: "E", len: 0.62, wid: 0.31 },
    freight: { name: "Freight", color: "#ffc857", dark: "#6b4a12", light: "#fff0c9", speed: 0.9, glyph: "F", len: 0.5, wid: 0.35 },
    mail: { name: "Mail", color: "#6fc4ff", dark: "#1b4d73", light: "#dff2ff", speed: 1.5, glyph: "M", len: 0.52, wid: 0.3 }
  };
  const KEY = (x, y) => x + "," + y;
  const fmt = t => {
    const s = Math.max(0, Math.floor(t));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };

  // Twelve handcrafted yards. Each map is 11 x 7. Track letters:
  // H=left-right, V=up-down, 1=right+down, 2=left+down, 3=up+right, 4=up+left,
  // T=up+right+down, t=up+down+left, L=left+right+down, l=up+right+left, +=crossing.
  const LEVELS = [
    {
      name: "First Switch",
      par: 9,
      map: [
        "           ",
        "     V     ",
        "     V     ",
        "     V     ",
        "HHHHHlHHHH ",
        "           ",
        "           "
      ],
      stations: [{ x: 5, y: 1, type: "local" }],
      switches: { "5,4": 1 },
      signals: [],
      trains: [{ x: 0, y: 4, dir: 1, type: "local", time: 1.0 }],
      solution: [[0.1, 5, 4]]
    },
    {
      name: "Two Lines",
      par: 11,
      map: [
        "           ",
        "   V       ",
        "   V       ",
        "   V       ",
        "HHHlHHHLHH ",
        "       V   ",
        "           "
      ],
      stations: [{ x: 3, y: 1, type: "local" }, { x: 7, y: 5, type: "express" }],
      switches: { "3,4": 1, "7,4": 0 },
      signals: [],
      trains: [
        { x: 0, y: 4, dir: 1, type: "local", time: 1.0 },
        { x: 0, y: 4, dir: 1, type: "express", time: 4.5 }
      ],
      solution: [[0.1, 3, 4], [0.2, 7, 4], [4.0, 3, 4]]
    },
    {
      name: "Red Light",
      par: 12,
      map: [
        "           ",
        "     V     ",
        "     V     ",
        "     V     ",
        "HHHHHlHHLHH",
        "        V  ",
        "           "
      ],
      stations: [{ x: 5, y: 1, type: "local" }, { x: 8, y: 5, type: "express" }],
      switches: { "5,4": 1, "8,4": 0 },
      signals: [{ x: 2, y: 4, red: true }],
      trains: [
        { x: 0, y: 4, dir: 1, type: "local", time: 1.0 },
        { x: 0, y: 4, dir: 1, type: "express", time: 5.0 }
      ],
      solution: [[0.1, 5, 4], [0.2, 8, 4], [2.9, 2, 4], [6.0, 5, 4]]
    },
    {
      name: "Freight Detour",
      par: 14,
      map: [
        "           ",
        "     V     ",
        "     V     ",
        "HHHHHlHHLH ",
        "        V  ",
        "        V  ",
        "           "
      ],
      stations: [{ x: 5, y: 1, type: "local" }, { x: 8, y: 5, type: "freight" }],
      switches: { "5,3": 1, "8,3": 0 },
      signals: [],
      trains: [
        { x: 0, y: 3, dir: 1, type: "freight", time: 1.0 },
        { x: 0, y: 3, dir: 1, type: "local", time: 4.5 }
      ],
      solution: [[0.1, 8, 3], [7.0, 5, 3]]
    },
    {
      name: "Three Branches",
      par: 20,
      map: [
        "           ",
        "   V    V  ",
        "   V    V  ",
        "   V    V  ",
        "HHHlHHLHlH ",
        "      V    ",
        "           "
      ],
      stations: [
        { x: 3, y: 1, type: "local" },
        { x: 6, y: 5, type: "express" },
        { x: 8, y: 1, type: "freight" }
      ],
      switches: { "3,4": 1, "6,4": 0, "8,4": 1 },
      signals: [],
      trains: [
        { x: 0, y: 4, dir: 1, type: "local", time: 1.0 },
        { x: 0, y: 4, dir: 1, type: "express", time: 3.5 },
        { x: 0, y: 4, dir: 1, type: "freight", time: 7.5 }
      ],
      solution: [[0.2, 8, 4], [0.3, 6, 4], [3.2, 3, 4], [4.0, 3, 4], [8.0, 6, 4]]
    },
    {
      name: "Signal Block",
      par: 14,
      map: [
        "           ",
        "    V      ",
        "    V      ",
        "    V      ",
        "HHHHlHHHLH ",
        "        V  ",
        "           "
      ],
      stations: [{ x: 4, y: 1, type: "express" }, { x: 8, y: 5, type: "freight" }],
      switches: { "4,4": 1, "8,4": 0 },
      signals: [{ x: 2, y: 4, red: true }],
      trains: [
        { x: 0, y: 4, dir: 1, type: "freight", time: 1.0 },
        { x: 0, y: 4, dir: 1, type: "express", time: 3.5 }
      ],
      solution: [[0.2, 8, 4], [3.3, 2, 4], [3.5, 2, 4], [5.7, 4, 4], [5.9, 2, 4]]
    },
    {
      name: "Mail Run",
      par: 13,
      map: [
        "        V  ",
        "   V    V  ",
        "   V    V  ",
        "   V    V  ",
        "HHHlHHHHlH ",
        "           ",
        "           "
      ],
      stations: [{ x: 3, y: 1, type: "local" }, { x: 9, y: 4, type: "mail" }],
      switches: { "3,4": 1, "8,4": 1 },
      signals: [{ x: 8, y: 2, red: true }],
      trains: [
        { x: 0, y: 4, dir: 1, type: "local", time: 1.0 },
        { x: 8, y: 0, dir: 2, type: "mail", time: 2.5 },
        { x: 0, y: 4, dir: 1, type: "local", time: 6.0 }
      ],
      solution: [[0.1, 3, 4], [0.2, 8, 4], [0.3, 8, 2]]
    },
    {
      name: "Junction Jumble",
      par: 12,
      map: [
        "           ",
        "  V     V  ",
        "  V     V  ",
        "  V     V  ",
        "HHlHHLHHlH ",
        "     V     ",
        "           "
      ],
      stations: [
        { x: 2, y: 1, type: "local" },
        { x: 5, y: 5, type: "express" },
        { x: 8, y: 1, type: "mail" }
      ],
      switches: { "2,4": 1, "5,4": 0, "8,4": 1 },
      signals: [{ x: 4, y: 4, red: true }],
      trains: [
        { x: 0, y: 4, dir: 1, type: "mail", time: 1.0 },
        { x: 0, y: 4, dir: 1, type: "local", time: 3.0 },
        { x: 0, y: 4, dir: 1, type: "express", time: 6.0 }
      ],
      solution: [[0.2, 8, 4], [3.75, 4, 4], [3.8, 2, 4], [4.7, 5, 4], [5.0, 2, 4]]
    },
    {
      name: "Express Priority",
      par: 15,
      map: [
        "           ",
        "  V   V    ",
        "  V   V    ",
        "  V   V    ",
        "HHlHLHlHLH ",
        "    V   V  ",
        "           "
      ],
      stations: [
        { x: 2, y: 1, type: "local" },
        { x: 4, y: 5, type: "express" },
        { x: 6, y: 1, type: "freight" },
        { x: 8, y: 5, type: "mail" }
      ],
      switches: { "2,4": 1, "4,4": 0, "6,4": 1, "8,4": 0 },
      signals: [{ x: 5, y: 4, red: true }],
      trains: [
        { x: 0, y: 4, dir: 1, type: "freight", time: 1.0 },
        { x: 0, y: 4, dir: 1, type: "local", time: 2.5 },
        { x: 0, y: 4, dir: 1, type: "mail", time: 6.0 },
        { x: 0, y: 4, dir: 1, type: "express", time: 8.5 }
      ],
      solution: [[0.2, 6, 4], [0.3, 8, 4], [1.0, 5, 4], [3.5, 2, 4], [4.4, 2, 4], [8.0, 6, 4], [9.0, 4, 4]]
    },
    {
      name: "Night Mail",
      par: 16,
      map: [
        "     V     ",
        "     V     ",
        "     V     ",
        "HHHHH+HHHHH",
        "     V     ",
        "HHHHH+HHHHH",
        "     V     "
      ],
      stations: [
        { x: 1, y: 5, type: "express" },
        { x: 9, y: 5, type: "freight" },
        { x: 1, y: 3, type: "local" },
        { x: 5, y: 0, type: "mail" }
      ],
      switches: { "5,5": 0, "5,3": 2 },
      signals: [{ x: 5, y: 4, red: true }],
      trains: [
        { x: 5, y: 6, dir: 0, type: "local", time: 1.0 },
        { x: 5, y: 6, dir: 0, type: "express", time: 3.5 },
        { x: 5, y: 6, dir: 0, type: "mail", time: 6.0 },
        { x: 5, y: 6, dir: 0, type: "freight", time: 9.0 }
      ],
      solution: [[2.1, 5, 5], [2.2, 5, 5], [2.8, 5, 4], [3.8, 5, 3], [4.4, 5, 5], [7.0, 5, 5]]
    },
    {
      name: "Rush Hour Junction",
      par: 16,
      map: [
        "     V     ",
        "     V     ",
        "     V     ",
        "HHHHH+HHHHH",
        "     V     ",
        "     V     ",
        "     V     "
      ],
      stations: [{ x: 5, y: 0, type: "local" }, { x: 5, y: 6, type: "express" }],
      switches: { "5,3": 0 },
      signals: [{ x: 3, y: 3, red: true }],
      trains: [
        { x: 0, y: 3, dir: 1, type: "local", time: 1.0 },
        { x: 10, y: 3, dir: 3, type: "express", time: 3.0 },
        { x: 0, y: 3, dir: 1, type: "local", time: 6.0 },
        { x: 10, y: 3, dir: 3, type: "express", time: 9.0 }
      ],
      solution: [[0.2, 3, 3], [5.3, 5, 3], [6.2, 5, 3], [6.3, 5, 3], [10.5, 5, 3]]
    },
    {
      name: "Grand Terminal",
      par: 18,
      map: [
        "           ",
        "  V   V    ",
        "  V   V    ",
        "  V   V    ",
        "HHlHLHlHLH ",
        "    V   V  ",
        "           "
      ],
      stations: [
        { x: 2, y: 1, type: "local" },
        { x: 4, y: 5, type: "express" },
        { x: 6, y: 1, type: "freight" },
        { x: 8, y: 5, type: "mail" }
      ],
      switches: { "2,4": 1, "4,4": 0, "6,4": 1, "8,4": 0 },
      signals: [{ x: 3, y: 4, red: true }, { x: 7, y: 4, red: true }],
      trains: [
        { x: 0, y: 4, dir: 1, type: "express", time: 1.0 },
        { x: 0, y: 4, dir: 1, type: "freight", time: 2.0 },
        { x: 0, y: 4, dir: 1, type: "local", time: 5.0 },
        { x: 0, y: 4, dir: 1, type: "mail", time: 8.0 },
        { x: 0, y: 4, dir: 1, type: "express", time: 11.0 }
      ],
      solution: [
        [0.2, 3, 4], [0.3, 4, 4], [0.5, 6, 4], [0.6, 8, 4], [4.5, 4, 4],
        [5.0, 2, 4], [7.5, 2, 4], [9.5, 6, 4], [11.0, 4, 4], [12.9, 7, 4]
      ]
    }
  ];

  const ENDLESS = [
    {
      map: [
        "           ",
        "     V     ",
        "     V     ",
        "HHHHH+HHHH ",
        "     V     ",
        "     V     ",
        "           "
      ],
      stations: [{ x: 5, y: 1, type: "local" }, { x: 5, y: 5, type: "express" }],
      switches: { "5,3": 1 },
      types: ["local", "express"]
    },
    {
      map: [
        "           ",
        "    V      ",
        "    V      ",
        "HHHH+HHHHH ",
        "    V      ",
        "    V      ",
        "           "
      ],
      stations: [{ x: 4, y: 1, type: "freight" }, { x: 4, y: 5, type: "mail" }],
      switches: { "4,3": 1 },
      types: ["freight", "mail"]
    },
    {
      map: [
        "           ",
        "      V    ",
        "      V    ",
        "HHHHHH+HHH ",
        "      V    ",
        "      V    ",
        "           "
      ],
      stations: [{ x: 6, y: 1, type: "local" }, { x: 6, y: 5, type: "mail" }],
      switches: { "6,3": 1 },
      types: ["local", "mail"]
    }
  ];

  let mode = "menu";
  let currentIndex = 0;
  let endless = false;
  let wave = 0;
  let waveDeliveries = 0;
  let spawnIndex = 0;
  let nextSpawn = 1.0;
  let cells = new Map();
  let stationMap = new Map();
  let interactive = [];
  let levelSpec = null;
  let levelNo = 1;
  let levelName = "";
  let par = 10;
  let elapsed = 0;
  let hearts = 3;
  let delivered = 0;
  let totalTrains = 0;
  let lost = 0;
  let mistakes = 0;
  let deliveries = 0;
  let trains = [];
  let specTrains = [];
  let spawnIdx = 0;
  let particles = [];
  let floats = [];
  let shake = 0;
  let cursor = { x: 5, y: 4 };
  let hintUntil = -1;
  let hintCells = [];
  let banner = 0;
  let stars = 0;
  let result = null;
  let rewarded = false;
  let cell = 44, originX = 10, originY = 10;
  let lastNow = 0;
  const sentAchievements = new Set();

  function loadProgress() {
    const raw = a.read("progress", null);
    const p = { stars: Array(LEVELS.length).fill(0), best: Array(LEVELS.length).fill(0), unlocked: 1, endlessBest: 0 };
    if (raw && typeof raw === "object") {
      if (Array.isArray(raw.stars)) for (let i = 0; i < LEVELS.length; i++) p.stars[i] = Math.max(0, Math.min(3, Math.floor(Number(raw.stars[i]) || 0)));
      if (Array.isArray(raw.best)) for (let i = 0; i < LEVELS.length; i++) p.best[i] = Math.max(0, Math.floor(Number(raw.best[i]) || 0));
      p.unlocked = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(raw.unlocked) || 1)));
      p.endlessBest = Math.max(0, Math.floor(Number(raw.endlessBest) || 0));
    }
    return p;
  }
  let progress = loadProgress();
  function saveProgress() { a.save("progress", progress); }

  function postAchievement(id) {
    if (sentAchievements.has(id)) return;
    sentAchievements.add(id);
    try {
      if (typeof window !== "undefined" && window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "turbogames:achievement", id }, "*");
      }
    } catch { /* The site may not be present when played alone. */ }
  }

  const [restartBtn, hintBtn, levelsBtn] = a.controls([
    ["Restart", () => (endless ? startEndless() : startLevel(currentIndex))],
    ["Hint", hint],
    ["Levels", levelSelect]
  ]);

  function resize(w, h) {
    a.w = w; a.h = h;
    const reserve = 60;
    const availH = Math.max(120, h - reserve);
    cell = Math.floor(Math.min((w - 16) / W, (availH - 14) / H));
    cell = Math.max(18, Math.min(76, cell));
    originX = Math.round((w - W * cell) / 2);
    originY = Math.round(Math.max(6, (availH - H * cell) / 2 + 3));
  }

  function cellAt(x, y) { return cells.get(KEY(x, y)); }

  function compileYard(spec) {
    cells = new Map();
    stationMap = new Map();
    interactive = [];
    for (let y = 0; y < H; y++) {
      const row = spec.map[y] || "";
      for (let x = 0; x < W; x++) {
        const ch = row[x] || " ";
        const base = CHARS[ch];
        if (!base) continue;
        const conns = base.filter(d => {
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) return false;
          const other = CHARS[(spec.map[ny] || "")[nx] || " "];
          return Boolean(other && other.includes(OPP[d]));
        });
        if (!conns.length) continue;
        const node = {
          x, y, ch, conns, sw: 0, red: false,
          switchable: conns.length >= 3,
          maxSw: conns.length === 4 ? 3 : 2,
          signal: false,
          station: null
        };
        cells.set(KEY(x, y), node);
      }
    }
    for (const st of spec.stations || []) {
      const node = cellAt(st.x, st.y);
      if (node) { node.station = st.type; stationMap.set(KEY(st.x, st.y), st.type); }
    }
    for (const sig of spec.signals || []) {
      const node = cellAt(sig.x, sig.y);
      if (node) { node.signal = true; node.red = Boolean(sig.red); }
    }
    const sw = spec.switches || {};
    for (const node of cells.values()) {
      if (node.switchable) {
        const start = sw[KEY(node.x, node.y)];
        node.sw = Number.isFinite(start) ? ((start % node.maxSw) + node.maxSw) % node.maxSw : 0;
      }
      if (node.switchable || node.signal) interactive.push({ x: node.x, y: node.y });
    }
    interactive.sort((p, q) => (p.y - q.y) || (p.x - q.x));
  }

  function reserveForLevel(spec) {
    return (spec.trains || []).reduce((t, tr) => Math.max(t, tr.time || 0), 0);
  }

  function startLevel(index) {
    currentIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    endless = false;
    levelSpec = LEVELS[currentIndex];
    levelNo = currentIndex + 1;
    levelName = levelSpec.name;
    compileYard(levelSpec);
    par = levelSpec.par;
    elapsed = 0;
    hearts = 3;
    delivered = 0;
    lost = 0;
    mistakes = 0;
    stars = 0;
    result = null;
    rewarded = false;
    trains = [];
    particles = [];
    floats = [];
    shake = 0;
    hintUntil = -1;
    hintCells = [];
    banner = 2.4;
    specTrains = levelSpec.trains.map(t => Object.assign({}, t));
    spawnIdx = 0;
    totalTrains = specTrains.length;
    cursor = interactive.length ? { x: interactive[0].x, y: interactive[0].y } : { x: 5, y: 4 };
    hintBtn.disabled = false;
    mode = "playing";
    updateHud();
    resize(a.w, a.h);
    a.play();
    a.announce("Level " + levelNo + ", " + levelName + ". Route every train to its matching station.");
  }

  function startEndless() {
    endless = true;
    levelSpec = null;
    levelNo = 0;
    levelName = "Endless Yard";
    wave = 0;
    waveDeliveries = 0;
    deliveries = 0;
    spawnIndex = 0;
    elapsed = 0;
    hearts = 3;
    delivered = 0;
    lost = 0;
    mistakes = 0;
    stars = 0;
    result = null;
    rewarded = false;
    trains = [];
    particles = [];
    floats = [];
    shake = 0;
    hintUntil = -1;
    hintCells = [];
    banner = 2.4;
    nextSpawn = 1.0;
    totalTrains = 0;
    specTrains = [];
    spawnIdx = 0;
    loadEndlessLayout(wave);
    hintBtn.disabled = true;
    mode = "playing";
    updateHud();
    resize(a.w, a.h);
    a.play();
    a.announce("Endless mode. Keep delivering trains to raise your best.");
  }

  function loadEndlessLayout(index) {
    const layout = ENDLESS[index % ENDLESS.length];
    compileYard(layout);
    cursor = interactive.length ? { x: interactive[0].x, y: interactive[0].y } : { x: 5, y: 3 };
  }

  function liveScore() {
    if (endless) return deliveries * 100;
    return Math.max(0, delivered * 100 + Math.max(0, Math.round((par - elapsed) * 10)) - mistakes * 50);
  }

  function updateHud() {
    if (mode === "menu" || mode === "levels" || mode === "help") {
      const cleared = progress.stars.filter(s => s > 0).length;
      a.stats("Switchyard Express", cleared + " / " + LEVELS.length + " cleared", "Endless best " + progress.endlessBest);
      return;
    }
    if (endless) {
      a.stats("Endless · Yard " + (wave + 1), "♥".repeat(hearts) + "♡".repeat(3 - hearts) + " · " + deliveries + " delivered", "Best " + Math.max(progress.endlessBest, deliveries));
      return;
    }
    a.stats(
      levelNo + "/" + LEVELS.length + " " + levelName,
      "♥".repeat(Math.max(0, hearts)) + "♡".repeat(Math.max(0, 3 - hearts)) + " · " + delivered + "/" + totalTrains,
      fmt(elapsed) + " · " + liveScore()
    );
  }

  function menu() {
    mode = "menu";
    endless = false;
    updateHud();
    const nextLevel = progress.unlocked;
    const slots = progress.stars.filter(s => s > 0).length;
    const summary = "You cleared " + slots + " of " + LEVELS.length + " yards. Earn up to three stars on each yard and keep your best scores.";
    a.show("Switchyard Express", "Rail dispatch puzzle",
      summary + "\n\nRoute every train to the station that matches its colour and type.\nTap a junction to switch the points. Tap a signal to hold or release trains.\nWrong stations, dead ends and crashes cost a heart.",
      [
        ["Play level " + nextLevel, () => startLevel(progress.unlocked - 1)],
        ["Level select", levelSelect],
        ["Endless mode", startEndless],
        ["How to play", showHelp]
      ], "menu");
  }

  function showHelp() {
    mode = "help";
    a.show("How to play", "Dispatcher handbook",
      "GOAL\nRoute each train into the station with the same type and colour. Every train must be delivered or lost before the yard closes.\n\nJUNCTIONS\nTap a junction (or move the grid cursor and press Space) to change the points. Trains take the exit that is highlighted when they approach.\n\nSIGNALS\nTap a signal to turn it red or green. Trains wait at red signals. Use a red signal to hold a fast train while a slow one clears the junction.\n\nTRAIN TYPES\nLocal (green, steady) · Express (red, fast) · Freight (amber, slow) · Mail (blue, quick)\n\nSTARS\n3 stars: no mistakes and finish within par time.\n2 stars: one mistake or just over par.\n1 star: finish with at least one heart left.\n\nCONTROLS\nMouse or touch: tap switches and signals.\nKeyboard: arrows or WASD move the cursor, Space or Enter flips the control.\nP pauses. The Restart, Hint and Levels buttons sit at the bottom.",
      [["Back", menu]], "help");
  }

  function levelSelect() {
    mode = "levels";
    hintUntil = -1;
    const choices = [];
    for (let i = 0; i < LEVELS.length; i++) {
      const unlocked = i < progress.unlocked;
      const s = progress.stars[i];
      let label;
      if (!unlocked) label = (i + 1) + " 🔒";
      else label = (i + 1) + " " + (s > 0 ? "★".repeat(s) + "☆".repeat(3 - s) : "· · ·");
      const cls = "level-choice" + (unlocked && i === Math.min(progress.unlocked - 1, LEVELS.length - 1) ? " selected" : "");
      choices.push([label, unlocked ? () => startLevel(i) : null, cls]);
    }
    choices.push(["Back", menu]);
    a.show("Level Select", progress.stars.filter(s => s > 0).length + " / " + LEVELS.length + " yards cleared",
      "Each yard unlocks the next one. Best score: " + progress.best.map((b, i) => b ? (i + 1) + "=" + b : "").filter(Boolean).slice(-4).join(", "),
      choices, "levels");
  }

  function key(code) {
    if (mode !== "playing") return;
    if (code === "ArrowUp" || code === "KeyW") cursor.y = Math.max(0, cursor.y - 1);
    else if (code === "ArrowDown" || code === "KeyS") cursor.y = Math.min(H - 1, cursor.y + 1);
    else if (code === "ArrowLeft" || code === "KeyA") cursor.x = Math.max(0, cursor.x - 1);
    else if (code === "ArrowRight" || code === "KeyD") cursor.x = Math.min(W - 1, cursor.x + 1);
    else if (code === "Space" || code === "Enter") {
      const node = cellAt(cursor.x, cursor.y);
      if (node && node.switchable) toggleSwitch(node);
      else if (node && node.signal) toggleSignal(node);
      return;
    } else return;
  }

  function pointToCell(p) {
    const x = Math.floor((p.x - originX) / cell);
    const y = Math.floor((p.y - originY) / cell);
    return { x, y };
  }

  function down(p) {
    if (mode !== "playing" || !p) return;
    const g = pointToCell(p);
    if (g.x < 0 || g.x >= W || g.y < 0 || g.y >= H) return;
    cursor = g;
    const node = cellAt(g.x, g.y);
    if (!node) return;
    if (node.switchable) toggleSwitch(node);
    else if (node.signal) toggleSignal(node);
  }

  function toggleSwitch(node) {
    node.sw = (node.sw + 1) % node.maxSw;
    a.tone(240, 0.06, "square", 0.07, 150);
    a.tone(520, 0.05, "triangle", 0.05, 380, 0.03);
    addParticles(node.x + 0.5, node.y + 0.5, 4, "#ffe6a0", 0.9, 0.05);
  }

  function toggleSignal(node) {
    node.red = !node.red;
    if (node.red) a.tone(330, 0.1, "triangle", 0.07, 260);
    else a.tone(640, 0.1, "triangle", 0.07, 820);
    addParticles(node.x + 0.5, node.y + 0.5, 5, node.red ? "#ff7d7d" : "#7dffa6", 0.8, 0.04);
    if (!node.red) {
      for (const train of trains) {
        if (train.alive && train.waiting && train.node.x === node.x && train.node.y === node.y) {
          train.waiting = false;
          depart(train);
        }
      }
    }
  }

  function hint() {
    if (mode !== "playing" || endless || !levelSpec || !levelSpec.solution) {
      a.announce("Hints are available in the story yards.");
      return;
    }
    hintCells = [];
    for (const step of levelSpec.solution) {
      if (step[0] >= elapsed - 0.2 && step[0] <= elapsed + 2.6) {
        if (!hintCells.some(p => p.x === step[1] && p.y === step[2])) hintCells.push({ x: step[1], y: step[2] });
      }
    }
    hintUntil = elapsed + 3;
    a.tone(700, 0.14, "sine", 0.06, 900);
    a.announce(hintCells.length ? "Hint: a highlighted control will need to change soon." : "Hint: all controls are set for the next train.");
  }

  function exitsFor(node, incomingDir) {
    const exits = node.conns.filter(d => d !== OPP[incomingDir]);
    return exits.slice().sort((p, q) => p - q);
  }

  function selectedExit(node, incomingDir) {
    const exits = exitsFor(node, incomingDir);
    if (!exits.length) return -1;
    if (exits.length === 1) return exits[0];
    return exits[node.sw % exits.length];
  }

  function spawnTrain(spec, speedScale) {
    const node = cellAt(spec.x, spec.y);
    if (!node) return;
    const def = TYPES[spec.type];
    const train = {
      type: spec.type, def,
      node: { x: spec.x, y: spec.y }, dir: spec.dir,
      next: null, prog: 0, waiting: false, alive: true,
      speed: def.speed * (speedScale || 1), smoke: 0
    };
    trains.push(train);
    a.tone(spec.type === "express" ? 300 : 220, 0.22, "sawtooth", 0.035, spec.type === "express" ? 380 : 260);
    a.tone(spec.type === "express" ? 360 : 277, 0.26, "sawtooth", 0.03, spec.type === "express" ? 430 : 310, 0.12);
    arrive(train);
  }

  function arrive(train) {
    if (!train.alive) return;
    const node = cellAt(train.node.x, train.node.y);
    if (!node) { loseTrain(train, "derailed"); return; }
    if (node.station) {
      if (node.station === train.type) deliverTrain(train);
      else loseTrain(train, "wrong");
      return;
    }
    if (node.signal && node.red) {
      train.waiting = true;
      train.next = null;
      train.prog = 0;
      return;
    }
    depart(train);
  }

  function depart(train) {
    if (!train.alive) return;
    const node = cellAt(train.node.x, train.node.y);
    if (!node) { loseTrain(train, "derailed"); return; }
    const exit = selectedExit(node, train.dir);
    if (exit < 0) { loseTrain(train, "dead"); return; }
    const nx = train.node.x + DIRS[exit][0], ny = train.node.y + DIRS[exit][1];
    const nextNode = cellAt(nx, ny);
    if (!nextNode || !nextNode.conns.includes(OPP[exit])) { loseTrain(train, "dead"); return; }
    train.dir = exit;
    train.next = { x: nx, y: ny };
    train.prog = 0;
    train.waiting = false;
  }

  function trainGridPos(train) {
    if (train.next) {
      return {
        x: train.node.x + (train.next.x - train.node.x) * train.prog,
        y: train.node.y + (train.next.y - train.node.y) * train.prog
      };
    }
    return { x: train.node.x, y: train.node.y };
  }

  function deliverTrain(train) {
    if (!train.alive) return;
    train.alive = false;
    const p = trainGridPos(train);
    delivered++;
    if (endless) {
      deliveries++;
      waveDeliveries++;
      if (deliveries > progress.endlessBest) { progress.endlessBest = deliveries; saveProgress(); }
      if (deliveries >= 10) postAchievement("switchyard-endless-10");
    }
    addParticles(p.x + 0.5, p.y + 0.5, 16, train.def.color, 1.4, 0.1);
    addFloat(p.x + 0.5, p.y - 0.1, "+100", train.def.light);
    a.tone(660, 0.12, "sine", 0.08, 880);
    a.tone(990, 0.18, "sine", 0.07, 1180, 0.1);
    updateHud();
  }

  function loseTrain(train, reason) {
    if (!train.alive) return;
    train.alive = false;
    const p = trainGridPos(train);
    hearts = Math.max(0, hearts - 1);
    mistakes++;
    lost++;
    shake = a.reduceMotion ? 0 : 1;
    addParticles(p.x + 0.5, p.y + 0.5, reason === "collision" ? 24 : 14, "#ffb35c", 1.5, 0.12);
    addParticles(p.x + 0.5, p.y + 0.5, 8, "#ff5c5c", 1.2, 0.16);
    const text = reason === "wrong" ? "Wrong platform!" : reason === "collision" ? "Crash!" : "Dead end!";
    addFloat(p.x + 0.5, p.y - 0.2, text, "#ffb3a1");
    a.tone(180, 0.18, "sawtooth", 0.09, 70);
    a.tone(110, 0.24, "square", 0.06, 45, 0.08);
    a.announce(text);
    updateHud();
  }

  function addParticles(gx, gy, count, color, life, size) {
    if (a.particleRate <= 0) return;
    const total = Math.round(count * a.particleRate);
    for (let i = 0; i < total; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = 0.25 + Math.random() * 1.15;
      particles.push({
        x: gx, y: gy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 0.25,
        life: life * (0.55 + Math.random() * 0.65), max: life, size: size * (0.6 + Math.random() * 0.9), color
      });
    }
    if (particles.length > 420) particles.splice(0, particles.length - 420);
  }

  function addFloat(gx, gy, text, color) {
    floats.push({ x: gx, y: gy, text, color, life: 1.5, max: 1.5 });
  }

  function updateEndlessSpawn(dt) {
    if (waveDeliveries >= 5 && trains.length === 0) {
      wave = (wave + 1) % ENDLESS.length;
      waveDeliveries = 0;
      spawnIndex = 0;
      loadEndlessLayout(wave);
      nextSpawn = elapsed + 0.9;
      banner = 1.6;
      a.tone(523, 0.12, "triangle", 0.06, 659);
      a.tone(784, 0.18, "triangle", 0.05, 988, 0.1);
      a.announce("New yard. Deliver five more trains.");
    }
    if (waveDeliveries < 5 && elapsed >= nextSpawn) {
      const layout = ENDLESS[wave % ENDLESS.length];
      const type = layout.types[spawnIndex % 2];
      spawnIndex++;
      const scale = Math.min(1.45, 1 + deliveries * 0.015);
      spawnTrain({ x: 0, y: 3, dir: 1, type, time: nextSpawn }, scale);
      const interval = Math.max(2.7, 4.0 - deliveries * 0.06);
      nextSpawn = elapsed + interval;
    }
  }

  function update(dt) {
    if (mode !== "playing") return;
    dt = Math.min(0.05, Math.max(0, dt));
    elapsed += dt;
    if (banner > 0) banner = Math.max(0, banner - dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 2.6);

    if (endless) updateEndlessSpawn(dt);
    else {
      while (spawnIdx < specTrains.length && elapsed >= specTrains[spawnIdx].time) {
        const spec = specTrains[spawnIdx++];
        spawnTrain(spec, 1);
      }
    }

    for (const train of trains) {
      if (!train.alive) continue;
      if (train.waiting) continue;
      if (!train.next) { arrive(train); if (!train.alive || train.waiting || !train.next) continue; }
      train.prog += train.speed * dt;
      train.smoke += dt;
      if (train.smoke > 0.22) {
        train.smoke = 0;
        if (a.particleRate > 0 && Math.random() <= a.particleRate) {
          const p = trainGridPos(train);
          particles.push({ x: p.x + 0.5, y: p.y + 0.5, vx: -0.1 + Math.random() * 0.2, vy: -0.22 - Math.random() * 0.15, life: 0.8, max: 0.8, size: 0.07 + Math.random() * 0.05, color: "#d8dde4" });
        }
      }
      let guard = 0;
      while (train.alive && !train.waiting && train.next && train.prog >= 1 && guard++ < 3) {
        train.prog -= 1;
        train.node = { x: train.next.x, y: train.next.y };
        train.next = null;
        train.prog = Math.max(0, train.prog);
        arrive(train);
        if (!train.alive || train.waiting) break;
        const leftover = train.prog;
        train.prog = leftover;
      }
      if (train.alive && !train.next && !train.waiting) arrive(train);
    }

    // Pairwise collisions between trains sharing a cell or crossing it together.
    for (let i = 0; i < trains.length; i++) {
      const p = trains[i];
      if (!p.alive) continue;
      for (let j = i + 1; j < trains.length; j++) {
        const q = trains[j];
        if (!q.alive) continue;
        const pp = trainGridPos(p), qq = trainGridPos(q);
        const dx = pp.x - qq.x, dy = pp.y - qq.y;
        if (dx * dx + dy * dy < 0.42 * 0.42) {
          p.alive = false;
          q.alive = false;
          const mx = (pp.x + qq.x) / 2 + 0.5, my = (pp.y + qq.y) / 2 + 0.5;
          p.next = null; q.next = null;
          p.node = { x: Math.round(mx - 0.5), y: Math.round(my - 0.5) };
          q.node = { x: Math.round(mx - 0.5), y: Math.round(my - 0.5) };
          p.prog = 0; q.prog = 0;
          const before = hearts;
          // One collision costs one heart, even though both trains are removed.
          hearts = Math.max(0, hearts - 1);
          mistakes++;
          lost += 2;
          shake = a.reduceMotion ? 0 : 1.2;
          addParticles(mx, my, 30, "#ffb35c", 1.6, 0.13);
          addParticles(mx, my, 12, "#ff5c5c", 1.3, 0.17);
          addFloat(mx, my - 0.2, "Crash!", "#ffb3a1");
          a.tone(150, 0.26, "sawtooth", 0.1, 55);
          a.tone(95, 0.3, "square", 0.07, 40, 0.08);
          a.announce("Train crash!");
          if (hearts !== before) updateHud();
        }
      }
    }
    trains = trains.filter(t => t.alive);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.exp(-1.8 * dt); p.vy *= Math.exp(-1.4 * dt);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt; f.y -= dt * 0.55;
      if (f.life <= 0) floats.splice(i, 1);
    }

    if (hearts <= 0) {
      if (endless) finishEndless();
      else finishLevel(false);
      return;
    }
    if (!endless) {
      if (spawnIdx >= specTrains.length && trains.length === 0) finishLevel(true);
    }
  }

  function finishLevel(win) {
    mode = "result";
    if (win) {
      stars = mistakes === 0 && elapsed <= par ? 3 : mistakes <= 1 && delivered > 0 ? 2 : 1;
      const total = liveScore();
      const i = currentIndex;
      const firstThree = stars === 3;
      if (stars > progress.stars[i]) progress.stars[i] = stars;
      if (total > progress.best[i]) progress.best[i] = total;
      progress.unlocked = Math.max(progress.unlocked, Math.min(LEVELS.length, i + 2));
      saveProgress();
      if (firstThree) postAchievement("switchyard-three-star");
      result = { win: true, stars, score: total, time: elapsed, delivered, lost, mistakes, level: i + 1 };
      const label = "★".repeat(stars) + "☆".repeat(3 - stars);
      const detail = "Score " + total + " · Time " + fmt(elapsed) + " · Delivered " + delivered + "/" + totalTrains + (lost ? " · Lost " + lost : "");
      a.tone(523, 0.16, "triangle", 0.08, 659);
      a.tone(659, 0.16, "triangle", 0.08, 784, 0.12);
      a.tone(784, 0.3, "triangle", 0.09, 1046, 0.24);
      const actions = [];
      if (i < LEVELS.length - 1) actions.push(["Next level", () => startLevel(i + 1)]);
      actions.push(["Replay", () => startLevel(i)]);
      actions.push(["Level select", levelSelect]);
      a.show("Level complete!", "Yard " + (i + 1) + " · " + label, detail, actions, "result");
      a.announce("Level complete. " + stars + " stars. Score " + total + ".");
      updateHud();
    } else {
      result = { win: false, stars: 0, score: liveScore(), time: elapsed, delivered, lost, mistakes, level: levelNo };
      a.tone(260, 0.25, "sawtooth", 0.08, 140);
      a.tone(160, 0.4, "sawtooth", 0.07, 70, 0.16);
      a.show("Yard blocked", "Yard " + levelNo + " · " + levelName, "Three hearts lost. Clear the wrong routes and try the yard again.", [
        ["Retry level", () => startLevel(currentIndex)],
        ["Level select", levelSelect]
      ], "result");
      a.announce("Yard blocked. Three hearts lost.");
      updateHud();
    }
  }

  function finishEndless() {
    mode = "result";
    stars = 0;
    if (deliveries > progress.endlessBest) progress.endlessBest = deliveries;
    saveProgress();
    result = { win: false, stars: 0, score: deliveries * 100, time: elapsed, delivered: deliveries, lost, mistakes, endless: true };
    a.tone(260, 0.28, "sawtooth", 0.08, 130);
    a.tone(150, 0.4, "sawtooth", 0.07, 65, 0.18);
    a.show("Endless over", deliveries + " trains delivered", "Best: " + progress.endlessBest + " deliveries. Every five deliveries opens a new yard.", [
      ["Try again", startEndless],
      ["Menu", menu]
    ], "result");
    a.announce("Endless over. " + deliveries + " deliveries.");
    updateHud();
  }

  function roundRect(x, y, w, h, r) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  }

  function gridToPx(gx, gy) {
    return { x: originX + (gx + 0.5) * cell, y: originY + (gy + 0.5) * cell };
  }

  function drawBackground(now) {
    const g = c.createLinearGradient(0, 0, a.w, a.h);
    g.addColorStop(0, "#0d1b20");
    g.addColorStop(0.55, "#12251f");
    g.addColorStop(1, "#0c171c");
    c.fillStyle = g;
    c.fillRect(0, 0, a.w, a.h);
    // Soft glow and distant treeline pattern.
    const glow = c.createRadialGradient(a.w * 0.5, originY + H * cell * 0.35, 10, a.w * 0.5, originY + H * cell * 0.5, Math.max(a.w, a.h) * 0.72);
    glow.addColorStop(0, "rgba(255,205,120,0.10)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, a.w, a.h);
  }

  function drawYardFloor(now) {
    const pad = Math.max(6, cell * 0.18);
    c.save();
    roundRect(originX - pad, originY - pad, W * cell + pad * 2, H * cell + pad * 2, cell * 0.55);
    c.fillStyle = "rgba(18, 34, 27, 0.88)";
    c.fill();
    c.strokeStyle = "rgba(160, 200, 170, 0.16)";
    c.lineWidth = 1.5;
    c.stroke();
    c.clip();
    // Grass tufts and lots in the empty corners.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (cellAt(x, y)) continue;
        const px = originX + x * cell, py = originY + y * cell;
        c.fillStyle = (x + y) % 2 ? "rgba(255,255,255,0.018)" : "rgba(0,0,0,0.045)";
        c.fillRect(px, py, cell, cell);
        if ((x * 7 + y * 13) % 5 === 0) {
          c.fillStyle = "rgba(126, 178, 120, 0.18)";
          c.beginPath();
          c.arc(px + cell * ((x * 0.17 + y * 0.23) % 0.7 + 0.15), py + cell * ((x * 0.31 + y * 0.11) % 0.7 + 0.15), cell * 0.055, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    c.restore();
  }

  function drawRail(node) {
    const cx = originX + (node.x + 0.5) * cell;
    const cy = originY + (node.y + 0.5) * cell;
    const half = cell * 0.5;
    // Ballast pad.
    roundRect(cx - cell * 0.44, cy - cell * 0.44, cell * 0.88, cell * 0.88, cell * 0.2);
    c.fillStyle = "#272c30";
    c.fill();
    roundRect(cx - cell * 0.4, cy - cell * 0.4, cell * 0.8, cell * 0.8, cell * 0.16);
    c.fillStyle = "#30363b";
    c.fill();
    for (const d of node.conns) {
      const dx = DIRS[d][0], dy = DIRS[d][1];
      const px = -dy, py = dx;
      const ex = cx + dx * half, ey = cy + dy * half;
      // Sleepers.
      c.strokeStyle = "#5d4a37";
      c.lineWidth = Math.max(1.4, cell * 0.055);
      c.lineCap = "butt";
      const n = 4;
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1);
        const sx = cx + dx * half * t, sy = cy + dy * half * t;
        c.beginPath();
        c.moveTo(sx - px * cell * 0.29, sy - py * cell * 0.29);
        c.lineTo(sx + px * cell * 0.29, sy + py * cell * 0.29);
        c.stroke();
      }
      // Steel rails.
      for (const side of [-1, 1]) {
        const off = side * cell * 0.095;
        c.strokeStyle = "#8c9aa5";
        c.lineWidth = Math.max(1.6, cell * 0.048);
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(cx + px * off, cy + py * off);
        c.lineTo(ex + px * off, ey + py * off);
        c.stroke();
        c.strokeStyle = "rgba(226, 239, 245, 0.7)";
        c.lineWidth = Math.max(0.6, cell * 0.014);
        c.beginPath();
        c.moveTo(cx + px * off, cy + py * off);
        c.lineTo(ex + px * off, ey + py * off);
        c.stroke();
      }
    }
    // Junction centre plate.
    c.fillStyle = "#3a4147";
    c.beginPath();
    c.arc(cx, cy, cell * 0.19, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#1e2327";
    c.beginPath();
    c.arc(cx, cy, cell * 0.07, 0, Math.PI * 2);
    c.fill();
  }

  function drawStations(now) {
    for (const node of cells.values()) {
      if (!node.station) continue;
      const def = TYPES[node.station];
      const cx = originX + (node.x + 0.5) * cell;
      const cy = originY + (node.y + 0.5) * cell;
      const r = cell * 0.4;
      c.save();
      const pulse = 0.5 + 0.5 * Math.sin(now * 2.6 + node.x + node.y);
      roundRect(cx - r, cy - r, r * 2, r * 2, cell * 0.22);
      c.fillStyle = def.dark + "aa";
      c.fill();
      c.strokeStyle = def.color;
      c.lineWidth = Math.max(1.6, cell * 0.045);
      c.stroke();
      c.globalAlpha = 0.25 + pulse * 0.2;
      roundRect(cx - r * 0.72, cy - r * 0.72, r * 1.44, r * 1.44, cell * 0.16);
      c.strokeStyle = def.light;
      c.lineWidth = 1.2;
      c.stroke();
      c.globalAlpha = 1;
      // Roof stripe.
      c.fillStyle = def.color;
      roundRect(cx - r, cy - r - cell * 0.09, r * 2, cell * 0.15, cell * 0.06);
      c.fill();
      // Type glyph, kept in a small badge at the platform corner.
      const bx = cx + r * 0.62, by = cy - r * 0.62;
      c.beginPath();
      c.arc(bx, by, Math.max(7, cell * 0.16), 0, Math.PI * 2);
      c.fillStyle = def.color;
      c.fill();
      c.fillStyle = "#0d1716";
      c.font = "900 " + Math.max(8, Math.round(cell * 0.2)) + "px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(def.glyph, bx, by + 0.5);
      // Label above or below the platform.
      const below = node.y === 0;
      const ly = below ? cy + r + Math.max(8, cell * 0.22) : cy - r - Math.max(9, cell * 0.25);
      const fs = Math.max(8, Math.min(13, Math.round(cell * 0.21)));
      c.font = "800 " + fs + "px system-ui, sans-serif";
      const label = def.name.toUpperCase();
      const tw = c.measureText(label).width + 10;
      roundRect(cx - tw / 2, ly - fs * 0.75, tw, fs * 1.45, fs * 0.5);
      c.fillStyle = "rgba(7, 14, 16, 0.86)";
      c.fill();
      c.fillStyle = def.color;
      c.fillText(label, cx, ly + 0.5);
      c.restore();
    }
  }

  function drawSignals(now) {
    for (const node of cells.values()) {
      if (!node.signal) continue;
      const cx = originX + (node.x + 0.5) * cell;
      const cy = originY + (node.y + 0.5) * cell;
      const lx = cx - cell * 0.31, ly = cy - cell * 0.32;
      const color = node.red ? "#ff5d5d" : "#68ff9f";
      const glow = node.red ? "#ff5d5d" : "#68ff9f";
      c.save();
      // Signal base and post.
      c.fillStyle = "#0b1214";
      c.beginPath();
      c.arc(lx, ly, Math.max(8, cell * 0.2), 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "rgba(255,255,255,0.35)";
      c.lineWidth = Math.max(1, cell * 0.026);
      c.stroke();
      const r = Math.max(3.5, cell * 0.095);
      const gr = c.createRadialGradient(lx, ly, 0, lx, ly, r * 2.4);
      gr.addColorStop(0, glow + "cc");
      gr.addColorStop(1, glow + "00");
      c.fillStyle = gr;
      c.beginPath();
      c.arc(lx, ly, r * 2.4, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = color;
      c.beginPath();
      c.arc(lx, ly, r, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "rgba(255,255,255,0.75)";
      c.beginPath();
      c.arc(lx - r * 0.3, ly - r * 0.3, r * 0.32, 0, Math.PI * 2);
      c.fill();
      // Small click ring.
      c.strokeStyle = "rgba(255,255,255,0.22)";
      c.lineWidth = 1;
      c.beginPath();
      c.arc(cx, cy, cell * 0.43, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
  }

  function drawJunctionSwitches(now) {
    for (const node of cells.values()) {
      if (!node.switchable) continue;
      const cx = originX + (node.x + 0.5) * cell;
      const cy = originY + (node.y + 0.5) * cell;
      const lx = cx + cell * 0.28, ly = cy + cell * 0.3;
      c.save();
      // Lever housing.
      c.fillStyle = "rgba(8, 15, 17, 0.9)";
      c.beginPath();
      c.arc(lx, ly, Math.max(7, cell * 0.18), 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "rgba(255, 214, 120, 0.55)";
      c.lineWidth = Math.max(1, cell * 0.028);
      c.stroke();
      // State dots.
      const n = node.maxSw;
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI * 0.5 + (i - (n - 1) / 2) * 0.85;
        const dx = lx + Math.cos(ang) * cell * 0.085;
        const dy = ly + Math.sin(ang) * cell * 0.085;
        c.fillStyle = i === node.sw ? "#ffd678" : "rgba(255, 214, 120, 0.25)";
        c.beginPath();
        c.arc(dx, dy, Math.max(1.5, cell * 0.035), 0, Math.PI * 2);
        c.fill();
      }
      // Lever arm.
      const la = -Math.PI * 0.5 + (node.sw - (n - 1) / 2) * 0.85;
      c.strokeStyle = "#ffe6ad";
      c.lineWidth = Math.max(1.5, cell * 0.045);
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(lx, ly);
      c.lineTo(lx + Math.cos(la) * cell * 0.16, ly + Math.sin(la) * cell * 0.16);
      c.stroke();
      // Click ring.
      c.strokeStyle = "rgba(255,255,255,0.18)";
      c.lineWidth = 1;
      c.beginPath();
      c.arc(cx, cy, cell * 0.43, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
  }

  function drawRouteHints(now) {
    for (const train of trains) {
      if (!train.alive || !train.next) continue;
      const target = cellAt(train.next.x, train.next.y);
      if (!target) continue;
      const incoming = train.dir;
      const exit = selectedExit(target, OPP[incoming]);
      if (exit < 0) continue;
      const jx = originX + (target.x + 0.5) * cell;
      const jy = originY + (target.y + 0.5) * cell;
      const ex = jx + DIRS[exit][0] * cell * 0.4;
      const ey = jy + DIRS[exit][1] * cell * 0.4;
      c.save();
      c.strokeStyle = train.def.color;
      c.globalAlpha = 0.75;
      c.lineWidth = Math.max(2, cell * 0.07);
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(jx, jy);
      c.lineTo(ex, ey);
      c.stroke();
      c.fillStyle = train.def.color;
      c.beginPath();
      c.arc(ex, ey, Math.max(2.5, cell * 0.07), 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  function drawTrain(train, now) {
    if (!train.alive) return;
    const gp = trainGridPos(train);
    const px = originX + (gp.x + 0.5) * cell;
    const py = originY + (gp.y + 0.5) * cell;
    const def = train.def;
    const angle = Math.atan2(DIRS[train.dir][1], DIRS[train.dir][0]);
    const L = cell * def.len, Wd = cell * def.wid;
    c.save();
    c.translate(px, py);
    c.rotate(angle);
    // Shadow.
    c.fillStyle = "rgba(0,0,0,0.36)";
    c.beginPath();
    c.ellipse(cell * 0.04, cell * 0.08, L * 0.58, Wd * 0.6, 0, 0, Math.PI * 2);
    c.fill();
    // Headlight beam.
    const beam = c.createLinearGradient(L * 0.4, 0, L * 0.95, 0);
    beam.addColorStop(0, "rgba(255, 246, 190, 0.55)");
    beam.addColorStop(1, "rgba(255, 246, 190, 0)");
    c.fillStyle = beam;
    c.beginPath();
    c.moveTo(L * 0.42, -Wd * 0.18);
    c.lineTo(L * 0.95, -Wd * 0.65);
    c.lineTo(L * 0.95, Wd * 0.65);
    c.lineTo(L * 0.42, Wd * 0.18);
    c.closePath();
    c.fill();
    // Freight trailing wagon.
    if (train.type === "freight") {
      roundRect(-L * 0.5 - cell * 0.34, -Wd * 0.4, cell * 0.34, Wd * 0.8, cell * 0.06);
      c.fillStyle = def.dark;
      c.fill();
      c.strokeStyle = def.color;
      c.lineWidth = Math.max(1, cell * 0.03);
      c.stroke();
      c.fillStyle = "rgba(0,0,0,0.25)";
      c.fillRect(-L * 0.5 - cell * 0.26, -Wd * 0.32, cell * 0.05, Wd * 0.64);
    }
    // Body.
    roundRect(-L * 0.5, -Wd * 0.5, L, Wd, Wd * 0.32);
    c.fillStyle = def.dark;
    c.fill();
    c.strokeStyle = "#0a1112";
    c.lineWidth = Math.max(1.4, cell * 0.04);
    c.stroke();
    roundRect(-L * 0.42, -Wd * 0.38, L * 0.8, Wd * 0.76, Wd * 0.25);
    c.fillStyle = def.color;
    c.fill();
    // Stripe and windows.
    c.fillStyle = def.light;
    c.globalAlpha = 0.85;
    roundRect(-L * 0.4, -Wd * 0.06, L * 0.76, Wd * 0.12, Wd * 0.05);
    c.fill();
    c.globalAlpha = 1;
    c.fillStyle = "#11222a";
    roundRect(L * 0.12, -Wd * 0.28, L * 0.2, Wd * 0.56, Wd * 0.12);
    c.fill();
    if (train.type === "express") {
      c.beginPath();
      c.moveTo(L * 0.34, -Wd * 0.36);
      c.lineTo(L * 0.62, 0);
      c.lineTo(L * 0.34, Wd * 0.36);
      c.closePath();
      c.fillStyle = def.color;
      c.fill();
      c.strokeStyle = "#0a1112";
      c.lineWidth = Math.max(1.2, cell * 0.03);
      c.stroke();
    }
    if (train.type === "mail") {
      c.fillStyle = "#f6fbff";
      c.fillRect(-L * 0.28, -Wd * 0.22, L * 0.3, Wd * 0.44);
      c.strokeStyle = def.dark;
      c.lineWidth = Math.max(1, cell * 0.025);
      c.beginPath();
      c.moveTo(-L * 0.28, -Wd * 0.22);
      c.lineTo(-L * 0.13, 0);
      c.lineTo(L * 0.02, -Wd * 0.22);
      c.stroke();
    }
    // Headlight.
    const blink = train.waiting ? 0.4 + 0.6 * Math.abs(Math.sin(now * 8)) : 1;
    c.fillStyle = "rgba(255, 250, 210," + (0.65 * blink) + ")";
    c.beginPath();
    c.arc(L * 0.44, 0, Math.max(2, cell * 0.065), 0, Math.PI * 2);
    c.fill();
    c.restore();
    if (train.waiting) {
      const fs = Math.max(9, Math.round(cell * 0.24));
      const label = "HOLD";
      c.font = "800 " + fs + "px system-ui, sans-serif";
      c.textAlign = "center";
      c.fillStyle = "rgba(6, 12, 14, 0.82)";
      const tw = c.measureText(label).width + 10;
      roundRect(px - tw / 2, py - cell * 0.7, tw, fs * 1.35, fs * 0.4);
      c.fill();
      c.fillStyle = "#ff8d8d";
      c.textBaseline = "middle";
      c.fillText(label, px, py - cell * 0.7 + fs * 0.7);
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const px = originX + (p.x + 0.5) * cell;
      const py = originY + (p.y + 0.5) * cell;
      c.globalAlpha = Math.max(0, p.life / p.max);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(px, py, Math.max(1, p.size * cell), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    for (const f of floats) {
      const px = originX + f.x * cell;
      const py = originY + f.y * cell;
      c.globalAlpha = Math.min(1, f.life * 1.6);
      c.font = "800 " + Math.max(10, Math.min(16, Math.round(cell * 0.32))) + "px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 3;
      c.strokeStyle = "rgba(5, 10, 12, 0.85)";
      c.strokeText(f.text, px, py);
      c.fillStyle = f.color;
      c.fillText(f.text, px, py);
    }
    c.globalAlpha = 1;
  }

  function drawCursorAndHint(now) {
    const x = originX + cursor.x * cell, y = originY + cursor.y * cell;
    const pad = cell * 0.045;
    c.save();
    roundRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2, cell * 0.18);
    c.strokeStyle = "rgba(240, 250, 255, 0.78)";
    c.lineWidth = Math.max(1.5, cell * 0.045);
    c.stroke();
    c.restore();
    if (hintUntil > elapsed && mode === "playing") {
      for (const h of hintCells) {
        const hx = originX + h.x * cell, hy = originY + h.y * cell;
        const pulse = 0.55 + 0.45 * Math.sin(now * 7);
        c.save();
        c.globalAlpha = 0.45 + pulse * 0.5;
        roundRect(hx + cell * 0.02, hy + cell * 0.02, cell - cell * 0.04, cell - cell * 0.04, cell * 0.2);
        c.strokeStyle = "#ffd86b";
        c.lineWidth = Math.max(2.5, cell * 0.07);
        c.stroke();
        c.restore();
      }
    }
  }

  function drawBanner() {
    if (banner <= 0 || mode !== "playing") return;
    const alpha = Math.min(1, banner * 1.2);
    const text = endless ? "Endless Yard " + (wave + 1) + " · " + ENDLESS[wave % ENDLESS.length].types.map(t => TYPES[t].name).join(" & ") : "Yard " + levelNo + " · " + levelName;
    c.save();
    c.globalAlpha = alpha;
    const fs = Math.max(12, Math.min(20, Math.round(a.w * 0.028)));
    c.font = "800 " + fs + "px system-ui, sans-serif";
    const tw = c.measureText(text).width + 34;
    const x = (a.w - tw) / 2, y = originY + cell * 0.32;
    roundRect(x, y, tw, fs * 2.1, fs);
    c.fillStyle = "rgba(7, 15, 18, 0.9)";
    c.fill();
    c.strokeStyle = "rgba(255, 215, 130, 0.45)";
    c.lineWidth = 1.5;
    c.stroke();
    c.fillStyle = "#ffe9b8";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, a.w / 2, y + fs * 1.05);
    c.restore();
  }

  function draw(now) {
    lastNow = now;
    c.save();
    if (shake > 0 && !a.reduceMotion) {
      c.translate(Math.sin(now * 91) * shake * 4, Math.cos(now * 77) * shake * 3);
    }
    drawBackground(now);
    if (a.w > 0 && cell > 0) {
      drawYardFloor(now);
      for (const node of cells.values()) drawRail(node);
      drawStations(now);
      drawRouteHints(now);
      drawSignals(now);
      drawJunctionSwitches(now);
      const ordered = trains.slice().sort((p, q) => trainGridPos(p).y - trainGridPos(q).y);
      for (const train of ordered) drawTrain(train, now);
      drawParticles();
      if (mode === "playing") drawCursorAndHint(now);
      drawBanner();
    } else {
      c.fillStyle = "#fff";
      c.fillText("Loading yard...", 20, 30);
    }
    c.restore();
  }

  function snapshot() {
    const list = [];
    for (const node of cells.values()) {
      if (node.switchable) list.push({ x: node.x, y: node.y, state: node.sw, max: node.maxSw });
    }
    const sigs = [];
    for (const node of cells.values()) {
      if (node.signal) sigs.push({ x: node.x, y: node.y, red: node.red });
    }
    const sts = [];
    for (const node of cells.values()) {
      if (node.station) sts.push({ x: node.x, y: node.y, type: node.station });
    }
    return {
      mode, endless, level: levelNo, name: levelName, wave, layout: wave,
      hearts, delivered, total: totalTrains, lost, mistakes, score: liveScore(),
      stars, time: elapsed, parTime: par, deliveries,
      width: W, height: H, cell, origin: { x: originX, y: originY },
      cursor: { x: cursor.x, y: cursor.y },
      trains: trains.filter(t => t.alive).map(t => {
        const p = trainGridPos(t);
        return {
          x: p.x, y: p.y, type: t.type, waiting: t.waiting, dir: t.dir,
          node: { x: t.node.x, y: t.node.y },
          next: t.next ? { x: t.next.x, y: t.next.y } : null, prog: t.prog, speed: t.speed
        };
      }),
      switches: list, signals: sigs, stations: sts,
      progress: { stars: progress.stars.slice(), best: progress.best.slice(), unlocked: progress.unlocked, endlessBest: progress.endlessBest },
      result
    };
  }

  // Initial geometry so pointer input works before the first resize event.
  resize(a.w, a.h);
  const handlers = {
    help: "Route each train to the station of its type. Tap junctions and signals, or use the arrow keys and Space. P pauses.",
    menu,
    start: () => (endless ? startEndless() : startLevel(currentIndex)),
    update,
    draw,
    key,
    down,
    up: () => {},
    resize,
    snapshot
  };
  a.run(handlers);
  if (typeof window !== "undefined") window.__turboState = snapshot;
})();
