// Circuit Builder. A deterministic 36-level circuit routing puzzle. Draw wire
// across empty cells to connect power sources to every bulb. Every board keeps
// a stored solution for hints and automated verification.
(() => {
  "use strict";
  const a = createArcade("circuit-builder", "Circuit Builder");
  const c = a.ctx;
  const TOTAL = 36;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const NAMES = [
    "First Spark", "Copper Loop", "Twin Terminals", "Closed Circuit", "Relay Row", "Bright Path",
    "Fuse Box", "Parallel Lines", "Switchback", "Junction", "Power Grid", "Bright Maze",
    "Static Field", "Silver Trace", "Cross Feed", "Live Wire", "Node Garden", "Two Rails",
    "Voltage Drop", "Cascade", "Bus Line", "Tin Roof", "Glow Works", "Short Route",
    "Fuse and Flow", "Arc Relay", "Twin Coils", "Night Grid", "Current Map", "Sparkline",
    "Copper Weave", "High Charge", "Final Circuit", "Mainframe", "Overdrive", "Bright Core"
  ];
  const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function rng(seed) {
    let value = seed >>> 0;
    return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
  }
  function shuffled(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  function makeLevel(number) {
    const size = number <= 8 ? 5 : number <= 14 ? 6 : number <= 20 ? 7 : number <= 28 ? 8 : 9;
    const random = rng(98731 + number * 7919);
    const total = size * size;
    const kind = new Int8Array(total); // 0 empty, 1 source, 2 bulb, 3 wall
    const at = (r, col) => r * size + col;
    const inside = (r, col) => r >= 0 && col >= 0 && r < size && col < size;
    const neighbours = cell => {
      const r = Math.floor(cell / size), col = cell % size, out = [];
      for (const [dr, dc] of DIRECTIONS) {
        if (!inside(r + dr, col + dc)) continue;
        out.push(at(r + dr, col + dc));
      }
      return out;
    };
    const sourceRow = 1 + Math.floor(random() * (size - 2));
    const sourceCol = Math.floor(random() * 2);
    const source = at(sourceRow, sourceCol);
    kind[source] = 1;
    const sources = [source];
    // Grow a connected tree of wire cells. The order below is a valid solution
    // prefix because every cell was added beside an earlier tree cell.
    const tree = new Set([source + 1]);
    const order = [source + 1];
    const density = .165 + Math.min(.06, number * .0018) + random() * .04;
    const targetTree = clamp(Math.round(total * density) + 1 + Math.floor(number / 12), 4, total - 2);
    function grow() {
      for (let attempt = 0; attempt < 80; attempt++) {
        let base = order[Math.floor(random() * order.length)];
        const br = Math.floor(base / size), bc = base % size;
        const dirs = shuffled(DIRECTIONS.slice(), random);
        for (const [dr, dc] of dirs) {
          if (!inside(br + dr, bc + dc)) continue;
          const next = at(br + dr, bc + dc);
          if (next === source || tree.has(next)) continue;
          tree.add(next); order.push(next); return next;
        }
        // Frontier fallback keeps growth moving when a branch is boxed in.
        const frontier = [];
        for (const cell of order) {
          for (const next of neighbours(cell)) if (next !== source && !tree.has(next)) frontier.push(next);
        }
        if (frontier.length) {
          const next = frontier[Math.floor(random() * frontier.length)];
          tree.add(next); order.push(next); return next;
        }
      }
      return -1;
    }
    let guard = 0;
    while (order.length < targetTree && guard++ < 500) grow();
    const bulbCount = 2 + Math.floor((number - 1) / 8);
    const nearSource = new Set();
    for (const s of sources) for (const n of neighbours(s)) nearSource.add(n);
    function bulbCandidates() {
      const list = [];
      for (let cell = 0; cell < total; cell++) {
        if (tree.has(cell) || kind[cell] !== 0 || nearSource.has(cell)) continue;
        if (neighbours(cell).some(n => tree.has(n))) list.push(cell);
      }
      return list;
    }
    let candidates = bulbCandidates();
    guard = 0;
    while (candidates.length < bulbCount && guard++ < 200) { grow(); candidates = bulbCandidates(); }
    shuffled(candidates, random);
    const bulbs = candidates.slice(0, bulbCount);
    for (const cell of bulbs) kind[cell] = 2;
    // Later boards add a second entry point touching another part of the tree.
    if (number >= 13) {
      const extra = [];
      for (let cell = 0; cell < total; cell++) {
        if (tree.has(cell) || kind[cell] !== 0) continue;
        if (!neighbours(cell).some(n => tree.has(n))) continue;
        if (neighbours(cell).some(n => kind[n] === 2)) continue;
        if (neighbours(cell).some(n => kind[n] === 1)) continue;
        extra.push(cell);
      }
      if (extra.length) {
        const second = extra[Math.floor(random() * extra.length)];
        kind[second] = 1; sources.push(second);
      }
    }
    const wallChance = number <= 6 ? .06 : Math.min(.24, .09 + number * .0038);
    for (let cell = 0; cell < total; cell++) {
      if (tree.has(cell) || kind[cell] !== 0) continue;
      if (random() < wallChance) kind[cell] = 3;
    }
    let open = 0;
    for (let cell = 0; cell < total; cell++) if (kind[cell] === 0) open++;
    // Guarantee enough open cells for the stored tree plus a little slack.
    if (open < order.length + 2) {
      for (let cell = 0; cell < total && open < order.length + 2; cell++) {
        if (kind[cell] === 3 && !neighbours(cell).some(n => n === source)) { kind[cell] = 0; open++; }
      }
    }
    const par = order.length;
    const limit = Math.min(order.length + (number <= 24 ? 2 : 1), open);
    return {
      number, name: NAMES[number - 1] || `Grid ${number}`, size, kind: Array.from(kind), sources, bulbs,
      solution: order.slice(), par, limit, open
    };
  }
  const levels = Array.from({ length: TOTAL }, (_, i) => makeLevel(i + 1));

  function neighboursOf(level, cell) {
    const r = Math.floor(cell / level.size), col = cell % level.size, out = [];
    for (const [dr, dc] of DIRECTIONS) {
      const nr = r + dr, nc = col + dc;
      if (nr >= 0 && nc >= 0 && nr < level.size && nc < level.size) out.push(nr * level.size + nc);
    }
    return out;
  }
  function power(level, wires) {
    const powered = new Set(), queue = [];
    for (const source of level.sources) {
      for (const n of neighboursOf(level, source)) {
        if (wires.has(n) && !powered.has(n)) { powered.add(n); queue.push(n); }
      }
    }
    while (queue.length) {
      const cell = queue.pop();
      for (const n of neighboursOf(level, cell)) {
        if (wires.has(n) && !powered.has(n)) { powered.add(n); queue.push(n); }
      }
    }
    let lit = 0;
    for (const bulb of level.bulbs) {
      if (neighboursOf(level, bulb).some(n => powered.has(n))) lit++;
    }
    return { powered, lit };
  }

  function loadRecords() {
    const raw = a.read("records", null);
    const out = Array.from({ length: TOTAL }, () => null);
    if (Array.isArray(raw)) {
      for (let i = 0; i < TOTAL; i++) {
        const item = raw[i];
        if (!item || typeof item !== "object") continue;
        const stars = clamp(Math.floor(Number(item.stars) || 0), 0, 3);
        const wires = Math.floor(Number(item.wires) || 0);
        if (stars > 0 && wires > 0) out[i] = { stars, wires };
      }
    }
    return out;
  }
  function unlockedFrom(records) {
    let unlocked = 1;
    for (let i = 0; i < TOTAL; i++) {
      if (!records[i]) break;
      unlocked = Math.min(TOTAL, i + 2);
    }
    return unlocked;
  }
  function readCurrent() {
    const raw = a.read("current", null);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const level = Math.floor(Number(raw.level) || 0);
    if (level < 1 || level > TOTAL || !Array.isArray(raw.wires)) return null;
    return {
      level,
      wires: raw.wires.filter(n => Number.isInteger(n) && n >= 0 && n < 81).slice(0, 200),
      hints: clamp(Math.floor(Number(raw.hints) || 0), 0, 200)
    };
  }
  let records = loadRecords();
  let unlocked = unlockedFrom(records);
  const initialCurrent = readCurrent();
  let levelIndex = initialCurrent && initialCurrent.level <= unlocked
    ? initialCurrent.level - 1
    : clamp(Math.floor(Number(a.read("currentLevel", 0)) || 0), 0, unlocked - 1);
  let level = levels[levelIndex];
  let wires = new Set(), powered = new Set(), lit = 0, hints = 0, history = [], cursor = 0;
  let eraseMode = false, complete = false, finishDelay = 0, lastHint = -1, hintFlash = 0;
  let banner = "", bannerTime = 0, limitFlash = 0, keyboard = false, stroke = null;
  let mode = "menu", nowClock = 0, sent = new Set();
  let musicOn = a.read("musicOn", true) !== false;
  let musicClock = 0, musicStep = 0;
  const melody = [523.25, 659.25, 587.33, 783.99, 659.25, 880, 783.99, 659.25, 587.33, 493.88, 523.25, 392, 440, 523.25, 587.33, 659.25];
  const bass = [130.81, 130.81, 164.81, 146.83, 110, 110, 146.83, 130.81];
  const help = "Drag across empty cells to draw wire. Drag from wire (or use Erase) to remove it. Power flows from each glowing source through connected wire into every bulb. Stay inside the wire limit. Hint places the next wire from a stored solution and lowers the star rating. Keyboard: arrows move, Space toggles wire, Z undoes, H hints, E toggles erase, R resets.";
  const layout = { cell: 40, left: 0, top: 0, board: 200, availW: 0, availH: 0, side: false };
  const pad = typeof document !== "undefined" ? document.getElementById("tools") : null;
  const buttons = a.controls([["Undo", undo], ["Hint", hint], ["Erase: Off", toggleErase], ["Reset", reset]]);
  let particles = [];

  function onOpen(cell) { return cell >= 0 && cell < level.kind.length && level.kind[cell] === 0; }
  function layoutNow() {
    if (!level) return;
    const side = a.touch && a.playing && a.w > a.h * 1.18;
    layout.side = side;
    if (pad) pad.classList.toggle("side", side);
    const availW = side ? Math.max(120, a.w - 122) : a.w;
    const availH = a.playing && !side ? Math.max(120, a.h - 78) : a.h;
    const cell = Math.max(12, Math.floor(Math.min(availW - 22, availH - 24) / level.size));
    const board = cell * level.size;
    const left = Math.floor((availW - board) / 2);
    const top = Math.max(8, Math.floor((availH - board) / 2) + 3);
    Object.assign(layout, { cell, left, top, board, size: level.size, availW, availH });
  }
  function updateButtons() {
    if (!buttons.length) return;
    const [undoButton, hintButton, eraseButton, resetButton] = buttons;
    if (undoButton) undoButton.disabled = mode !== "playing" || complete || history.length === 0;
    if (hintButton) hintButton.disabled = mode !== "playing" || complete;
    if (eraseButton) {
      eraseButton.disabled = mode !== "playing" || complete;
      eraseButton.textContent = "Erase: " + (eraseMode ? "On" : "Off");
      eraseButton.setAttribute?.("aria-pressed", String(eraseMode));
    }
    if (resetButton) resetButton.disabled = mode !== "playing" || complete || (wires.size === 0 && hints === 0);
  }
  function updateHud() {
    if (!level) return;
    a.stats(`${levelIndex + 1}/36 ${level.name}`, `${lit}/${level.bulbs.length} lit`, `${wires.size}/${level.limit} wires`);
  }
  function recompute(allowComplete = true) {
    const result = power(level, wires);
    powered = result.powered; lit = result.lit;
    if (allowComplete && mode === "playing" && !complete && lit === level.bulbs.length) {
      complete = true; finishDelay = .52; limitFlash = 0;
      burst(level.bulbs);
      if (!sent.has("circuit-builder-bright")) {
        sent.add("circuit-builder-bright");
        a.postAchievement("circuit-builder-bright");
      }
      [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => a.tone(hz, .24, "sine", .1, hz, i * .07));
      banner = "All bulbs powered!"; bannerTime = 1.4;
    }
    updateButtons();
  }
  function burst(cells) {
    if (a.reduceMotion) return;
    const amount = Math.round(3 * (a.particleRate ?? 1));
    for (const cell of cells) {
      const cx = layout.left + (cell % level.size + .5) * layout.cell;
      const cy = layout.top + (Math.floor(cell / level.size) + .5) * layout.cell;
      for (let i = 0; i < amount; i++) {
        const ang = Math.random() * Math.PI * 2, speed = 30 + Math.random() * 90;
        particles.push({ x: cx, y: cy, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, life: .55, max: .55, color: i % 2 ? "#ffe187" : "#8dfff0" });
      }
    }
  }
  function say(text, time = 1.3) { banner = text; bannerTime = time; }
  function showLimit() {
    limitFlash = .45;
    say(`Wire limit ${level.limit}/${level.limit}. Undo or erase a wire.`);
    a.tone(150, .14, "square", .06, 110);
    a.announce(banner);
  }
  function loadLevel(index) {
    levelIndex = clamp(index, 0, TOTAL - 1);
    level = levels[levelIndex];
    wires = new Set(); hints = 0; history = []; complete = false; finishDelay = 0;
    eraseMode = false; lastHint = -1; hintFlash = 0; stroke = null; limitFlash = 0; particles = [];
    cursor = level.solution[0] ?? 0;
    layoutNow();
    recompute(false);
    updateHud();
  }
  function validSavedWires(saved) {
    const out = new Set();
    if (!saved) return out;
    for (const cell of saved.wires) {
      if (!Number.isInteger(cell) || !onOpen(cell) || out.has(cell)) continue;
      if (out.size >= level.limit) break;
      out.add(cell);
    }
    return out;
  }
  function saveCurrent() {
    a.save("current", { level: levelIndex + 1, wires: [...wires].sort((x, y) => x - y), hints });
  }
  function pushHistory() {
    history.push({ wires: [...wires], hints });
    if (history.length > 240) history.shift();
    updateButtons();
  }
  function toneFor(cell) {
    const row = Math.floor(cell / level.size);
    a.tone(300 + row * 36 + (wires.size % 5) * 28, .055, "triangle", .045, 420 + row * 30);
  }
  function afterWireChange() {
    recompute();
    updateHud();
    if (!complete && mode === "playing") saveCurrent();
  }
  function place(cell, erase) {
    if (!onOpen(cell)) return false;
    if (erase) {
      if (!wires.has(cell)) return false;
      wires.delete(cell);
      lastHint = -1;
      afterWireChange();
      toneFor(cell);
      return true;
    }
    if (wires.has(cell)) return false;
    if (wires.size >= level.limit) { showLimit(); return false; }
    wires.add(cell);
    lastHint = -1;
    afterWireChange();
    toneFor(cell);
    return true;
  }
  function cellAt(x, y) {
    const col = Math.floor((x - layout.left) / layout.cell);
    const row = Math.floor((y - layout.top) / layout.cell);
    if (col < 0 || row < 0 || col >= level.size || row >= level.size) return -1;
    return row * level.size + col;
  }
  function pointInCell(cell) {
    return {
      x: layout.left + (cell % level.size + .5) * layout.cell,
      y: layout.top + (Math.floor(cell / level.size) + .5) * layout.cell
    };
  }
  function startStroke(cell, erase) {
    if (!onOpen(cell)) return;
    if (!erase && !wires.has(cell) && wires.size >= level.limit) { showLimit(); return; }
    pushHistory();
    stroke = { erase: erase || wires.has(cell), last: cell, changed: false };
    if (place(cell, stroke.erase)) stroke.changed = true;
    else if (!wires.has(cell) && stroke.erase) { /* erasing an already empty pad */ }
  }
  function down(p) {
    if (mode !== "playing" || complete) return;
    keyboard = false;
    const cell = cellAt(p.x, p.y);
    if (cell < 0) return;
    cursor = cell;
    startStroke(cell, eraseMode);
    if (!stroke) return;
    stroke.id = p.id;
  }
  function move(p) {
    if (!stroke || p.id !== stroke.id || mode !== "playing") return;
    const cell = cellAt(p.x, p.y);
    if (cell < 0 || cell === stroke.last) return;
    stroke.last = cell;
    if (!onOpen(cell)) return;
    if (stroke.erase) { if (wires.has(cell) && place(cell, true)) stroke.changed = true; }
    else if (!wires.has(cell) && place(cell, false)) stroke.changed = true;
  }
  function up(p) {
    if (!stroke || p.id !== stroke.id) return;
    const changed = stroke.changed;
    stroke = null;
    if (!changed) history.pop();
    updateButtons();
  }
  function undo() {
    if (mode !== "playing" || complete || !history.length) return;
    const previous = history.pop();
    wires = new Set(previous.wires);
    hints = previous.hints;
    lastHint = -1;
    recompute();
    updateHud();
    saveCurrent();
    a.tone(330, .1, "triangle", .06, 240);
    say("Undone.", .7);
  }
  function hint() {
    if (mode !== "playing" || complete) return;
    const next = level.solution.find(cell => !wires.has(cell) && onOpen(cell));
    if (next === undefined) { say("The stored wires are already in place."); return; }
    if (wires.size >= level.limit) { showLimit(); return; }
    pushHistory();
    wires.add(next);
    hints += 1;
    lastHint = next; hintFlash = 2.2;
    cursor = next;
    const pt = pointInCell(next);
    burst([next]);
    recompute();
    updateHud();
    if (!complete) saveCurrent();
    a.tone(720, .13, "triangle", .08, 940);
    if (!complete) {
      const row = Math.floor(next / level.size) + 1, col = next % level.size + 1;
      say(`Hint wire placed: row ${row}, column ${col}.`, 1.8);
      a.announce(`Hint wire placed at row ${row}, column ${col}. ${lit} of ${level.bulbs.length} bulbs are lit.`);
    }
  }
  function toggleErase() {
    if (mode !== "playing" || complete) return;
    eraseMode = !eraseMode;
    updateButtons();
    a.tone(eraseMode ? 260 : 380, .08, "sine", .06);
    say(eraseMode ? "Erase mode on. Tap or drag wire to remove it." : "Draw mode on.", 1.2);
  }
  function reset() {
    if (mode !== "playing" || complete) return;
    if (wires.size === 0 && hints === 0) { say("The board is empty."); return; }
    pushHistory();
    wires.clear(); hints = 0; lastHint = -1; eraseMode = false;
    recompute();
    updateHud();
    saveCurrent();
    a.tone(220, .16, "sawtooth", .06, 150);
    say("Board reset.", .9);
  }
  function key(code) {
    if (mode !== "playing" || complete) return;
    if (code === "KeyZ") return undo();
    if (code === "KeyH") return hint();
    if (code === "KeyE") return toggleErase();
    if (code === "KeyR") return reset();
    if (code.startsWith("Arrow")) {
      keyboard = true;
      const row = Math.floor(cursor / level.size), col = cursor % level.size;
      if (code === "ArrowUp") cursor = Math.max(0, row - 1) * level.size + col;
      else if (code === "ArrowDown") cursor = Math.min(level.size - 1, row + 1) * level.size + col;
      else if (code === "ArrowLeft") cursor = row * level.size + Math.max(0, col - 1);
      else cursor = row * level.size + Math.min(level.size - 1, col + 1);
      a.tone(440 + row * 22, .03, "sine", .025);
      return;
    }
    if (code === "Space" || code === "Enter") {
      keyboard = true;
      if (!onOpen(cursor)) { a.tone(160, .08, "square", .04); return; }
      if (!eraseMode && !wires.has(cursor) && wires.size >= level.limit) { showLimit(); return; }
      pushHistory();
      const changed = place(cursor, eraseMode || wires.has(cursor));
      if (!changed) history.pop();
      updateButtons();
    }
  }
  function finish() {
    if (mode !== "playing") return;
    let stars = 3;
    if (wires.size > level.par || hints > 0) stars = 2;
    if (wires.size > level.par + 1 || hints > 1) stars = 1;
    const old = records[levelIndex];
    let best = false;
    if (!old || stars > old.stars || (stars === old.stars && wires.size < old.wires)) {
      records[levelIndex] = { stars, wires: wires.size };
      best = true;
    }
    unlocked = unlockedFrom(records);
    a.save("records", records);
    a.save("current", null);
    const nextIndex = Math.min(TOTAL - 1, levelIndex + 1);
    a.save("currentLevel", nextIndex);
    mode = "result";
    const info = `Wires ${wires.size}/${level.limit}  ·  Par ${level.par}  ·  ` +
      (hints ? `${hints} hint${hints === 1 ? "" : "s"}` : "No hints") +
      `  ·  ${"★".repeat(stars)}${"☆".repeat(3 - stars)}` + (best ? "  ·  New best!" : "");
    const options = [["Level select", levelSelect], ["Menu", menu]];
    if (levelIndex < TOTAL - 1) options.unshift(["Next level", () => start(levelIndex + 1, false)]);
    options.unshift([levelIndex < TOTAL - 1 ? "Replay level" : "Play again", () => start(levelIndex, false)]);
    a.show(levelIndex === TOTAL - 1 ? "Grid complete!" : "Circuit complete!",
      `Level ${levelIndex + 1}/36  ·  ${level.name}`, info, options, "result");
  }
  function tickMusic(dt) {
    if (!musicOn) return;
    musicClock -= dt;
    if (musicClock > 0) return;
    musicClock += .28;
    const note = melody[musicStep % melody.length];
    if (note) a.tone(note, .22, "triangle", .022, note);
    if (musicStep % 2 === 0) {
      const low = bass[Math.floor(musicStep / 2) % bass.length];
      a.tone(low, .4, "sine", .03, low);
    }
    if (musicStep % 8 === 5) a.tone(note / 2, .28, "sine", .014, note / 2, .14);
    musicStep += 1;
  }
  function update(dt) {
    dt = clamp(Number(dt) || 0, 0, .05);
    nowClock += dt;
    for (const q of particles) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.exp(-2 * dt); q.vy *= Math.exp(-2 * dt); }
    particles = particles.filter(q => q.life > 0);
    if (mode !== "playing") return;
    bannerTime = Math.max(0, bannerTime - dt);
    hintFlash = Math.max(0, hintFlash - dt);
    limitFlash = Math.max(0, limitFlash - dt);
    if (complete) {
      finishDelay -= dt;
      if (finishDelay <= 0) finish();
      return;
    }
    tickMusic(dt);
  }

  // ---------- Drawing ----------
  function roundRect(x, y, w, h, r, fill, stroke, line = 1.5) {
    c.beginPath(); c.roundRect(x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
  }
  function drawPcbBackground(now) {
    const bg = c.createLinearGradient(0, 0, a.w, a.h);
    bg.addColorStop(0, "#071720"); bg.addColorStop(.55, "#0b2230"); bg.addColorStop(1, "#0a1b2c");
    c.fillStyle = bg; c.fillRect(0, 0, a.w, a.h);
    c.save();
    c.strokeStyle = "#48b6b51c"; c.lineWidth = 2;
    const step = 46;
    for (let i = 0; i < 10; i++) {
      const y = (i * 71 + 19) % Math.max(1, a.h);
      c.beginPath(); c.moveTo(0, y); c.lineTo(a.w * .22, y);
      c.lineTo(a.w * .22 + 34, y - 34); c.lineTo(a.w * .22 + 110, y - 34); c.stroke();
      c.beginPath(); c.moveTo(a.w, a.h - y); c.lineTo(a.w * .8, a.h - y);
      c.lineTo(a.w * .8 - 30, a.h - y + 30); c.stroke();
    }
    for (let i = 0; i < 16; i++) {
      const x = (i * 97 + 31) % Math.max(1, a.w), y = (i * 53 + 41) % Math.max(1, a.h);
      c.fillStyle = "#5fd4c51f"; c.beginPath(); c.arc(x, y, 3.5, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#7be8de24"; c.lineWidth = 1; c.beginPath(); c.arc(x, y, 6.5, 0, Math.PI * 2); c.stroke();
    }
    c.fillStyle = "#6ff0ff0d"; c.beginPath(); c.arc(a.w * .88, a.h * .12, Math.min(a.w, a.h) * .34, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  function wireColour(isPowered) { return isPowered ? "#7dffe0" : "#5b7f8a"; }
  function drawBoard(now) {
    const { cell, left, top, board, size } = layout;
    // Backplate and glow.
    roundRect(left - 12, top - 12, board + 24, board + 24, 20, "#051219e6", "#4a8b9b88", 2);
    roundRect(left - 7, top - 7, board + 14, board + 14, 15, "#0a1d29", "#7adbe533", 1.5);
    const baseCells = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const cellIndex = row * size + col, kind = level.kind[cellIndex];
        const x = left + col * cell, y = top + row * cell;
        const pad = cell * .07;
        if (kind === 3) {
          roundRect(x + pad * .5, y + pad * .5, cell - pad, cell - pad, cell * .12, "#07131c", "#2f4f5f", 1.2);
          c.save(); c.strokeStyle = "#355a6b88"; c.lineWidth = Math.max(1, cell * .035);
          const cxp = x + cell / 2, cyp = y + cell / 2, r = cell * .2;
          c.beginPath(); c.moveTo(cxp - r, cyp - r); c.lineTo(cxp + r, cyp + r); c.moveTo(cxp + r, cyp - r); c.lineTo(cxp - r, cyp + r); c.stroke();
          c.fillStyle = "#4f7f90aa"; for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.arc(cxp + dx * cell * .31, cyp + dy * cell * .31, Math.max(1, cell * .035), 0, Math.PI * 2); c.fill(); }
          c.restore();
        } else if (kind === 0) {
          roundRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2, cell * .12, "#0d2633", "#2b556566", 1);
          c.fillStyle = "#5ec9d21f"; c.beginPath(); c.arc(x + cell / 2, y + cell / 2, Math.max(1.4, cell * .045), 0, Math.PI * 2); c.fill();
          baseCells.push(cellIndex);
        }
      }
    }
    // Wires: draw connections first, then the round wire nodes.
    c.save(); c.lineCap = "round"; c.lineJoin = "round";
    for (const pass of [0, 1]) {
      for (const cellIndex of wires) {
        if (!level || !onOpen(cellIndex)) continue;
        const isPowered = powered.has(cellIndex);
        if ((pass === 0) !== !isPowered) continue;
        const row = Math.floor(cellIndex / size), col = cellIndex % size;
        const x = left + (col + .5) * cell, y = top + (row + .5) * cell;
        const link = (dx, dy) => {
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx * cell, y + dy * cell);
          c.strokeStyle = isPowered ? "#0f4a4e" : "#142d39"; c.lineWidth = cell * .27; c.stroke();
          c.strokeStyle = isPowered ? "#79ffe2" : "#5f8490"; c.lineWidth = cell * .13; c.stroke();
        };
        for (const [dx, dy] of DIRECTIONS) {
          const nr = row + dy, nc = col + dx;
          if (nr < 0 || nc < 0 || nr >= size || nc >= size) continue;
          const other = nr * size + nc;
          if (wires.has(other) || level.kind[other] === 1 || level.kind[other] === 2) link(dx, dy);
        }
      }
    }
    for (const cellIndex of wires) {
      const row = Math.floor(cellIndex / size), col = cellIndex % size;
      const x = left + (col + .5) * cell, y = top + (row + .5) * cell, isPowered = powered.has(cellIndex);
      c.fillStyle = isPowered ? "#0a3f43" : "#132c38"; c.beginPath(); c.arc(x, y, cell * .16, 0, Math.PI * 2); c.fill();
      c.fillStyle = isPowered ? "#b5fff0" : "#7c9da7"; c.beginPath(); c.arc(x, y, cell * .095, 0, Math.PI * 2); c.fill();
      if (isPowered) {
        c.globalAlpha = .16 + .08 * Math.sin(now * 5 + cellIndex);
        c.fillStyle = "#73ffe0"; c.beginPath(); c.arc(x, y, cell * .32, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
      }
    }
    c.restore();
    // Sources and bulbs sit above the wire ends.
    for (const source of level.sources) {
      const row = Math.floor(source / size), col = source % size;
      const x = left + (col + .5) * cell, y = top + (row + .5) * cell;
      const pulse = .5 + .5 * Math.sin(now * 4 + col);
      c.save();
      c.globalAlpha = .16 + pulse * .1; c.fillStyle = "#ffd26b"; c.beginPath(); c.arc(x, y, cell * .62, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
      const g = c.createLinearGradient(x - cell * .35, y - cell * .35, x + cell * .35, y + cell * .35);
      g.addColorStop(0, "#ffe89a"); g.addColorStop(.5, "#ffb64d"); g.addColorStop(1, "#c86a2e");
      roundRect(x - cell * .35, y - cell * .35, cell * .7, cell * .7, cell * .18, g, "#fff3c4", Math.max(1.5, cell * .05));
      roundRect(x - cell * .25, y - cell * .25, cell * .5, cell * .5, cell * .1, "#3c2414aa", "#ffe1a380", 1);
      c.fillStyle = "#fff2b8";
      c.beginPath();
      c.moveTo(x + cell * .04, y - cell * .22); c.lineTo(x - cell * .1, y + cell * .02); c.lineTo(x - cell * .01, y + cell * .02);
      c.lineTo(x - cell * .07, y + cell * .22); c.lineTo(x + cell * .12, y - cell * .04); c.lineTo(x + cell * .02, y - cell * .04);
      c.closePath(); c.fill();
      c.restore();
    }
    for (const bulb of level.bulbs) {
      const row = Math.floor(bulb / size), col = bulb % size;
      const x = left + (col + .5) * cell, y = top + (row + .5) * cell;
      const on = neighboursOf(level, bulb).some(n => powered.has(n));
      // The static check above mirrors lit; each bulb gets its own glow when a
      // powered wire touches it.
      const isOn = on && lit > 0;
      c.save();
      if (isOn) {
        c.globalAlpha = .2 + .07 * Math.sin(now * 4 + row); c.fillStyle = "#ffe57c"; c.beginPath(); c.arc(x, y, cell * .66, 0, Math.PI * 2); c.fill();
        c.globalAlpha = 1;
      }
      // Screw base and glass envelope.
      roundRect(x - cell * .18, y + cell * .2, cell * .36, cell * .16, cell * .04, "#9bb1bc", "#d6e6ec", 1);
      c.fillStyle = "#66808f"; c.fillRect(x - cell * .15, y + cell * .25, cell * .3, Math.max(1, cell * .03));
      c.beginPath(); c.arc(x, y - cell * .03, cell * .29, 0, Math.PI * 2);
      const glass = c.createRadialGradient(x - cell * .08, y - cell * .12, 1, x, y - cell * .03, cell * .31);
      if (isOn) { glass.addColorStop(0, "#fffde3"); glass.addColorStop(.45, "#ffe475"); glass.addColorStop(1, "#f09b42"); }
      else { glass.addColorStop(0, "#52798a"); glass.addColorStop(.6, "#274656"); glass.addColorStop(1, "#152d3a"); }
      c.fillStyle = glass; c.fill(); c.strokeStyle = isOn ? "#fff5c4" : "#7095a5"; c.lineWidth = Math.max(1.4, cell * .04); c.stroke();
      c.strokeStyle = isOn ? "#9b551f" : "#496878"; c.lineWidth = Math.max(1.2, cell * .035);
      c.beginPath(); c.moveTo(x - cell * .08, y + cell * .12); c.lineTo(x - cell * .04, y - cell * .02); c.lineTo(x, y + cell * .1); c.lineTo(x + cell * .04, y - cell * .02); c.lineTo(x + cell * .08, y + cell * .12); c.stroke();
      if (isOn) {
        c.strokeStyle = "#fff2a588"; c.lineWidth = Math.max(1.2, cell * .035);
        for (let i = 0; i < 6; i++) {
          const ang = now * .5 + i * Math.PI / 3;
          c.beginPath(); c.moveTo(x + Math.cos(ang) * cell * .41, y - cell * .03 + Math.sin(ang) * cell * .41);
          c.lineTo(x + Math.cos(ang) * cell * .51, y - cell * .03 + Math.sin(ang) * cell * .51); c.stroke();
        }
      }
      c.restore();
    }
    // Keyboard cursor, hint halo and wire limit warning.
    if (keyboard && mode === "playing") {
      const row = Math.floor(cursor / size), col = cursor % size;
      const x = left + col * cell, y = top + row * cell;
      roundRect(x + 2, y + 2, cell - 4, cell - 4, cell * .15, null, eraseMode ? "#ffb06b" : "#f4ffff", Math.max(2, cell * .055));
    }
    if (lastHint >= 0 && hintFlash > 0 && onOpen(lastHint)) {
      const row = Math.floor(lastHint / size), col = lastHint % size;
      const x = left + col * cell, y = top + row * cell;
      c.save(); c.globalAlpha = Math.min(1, hintFlash);
      roundRect(x + 1, y + 1, cell - 2, cell - 2, cell * .15, null, "#ffe17c", Math.max(2, cell * .06));
      c.restore();
    }
    if (limitFlash > 0) {
      c.save(); c.globalAlpha = Math.min(.8, limitFlash * 2); roundRect(left - 10, top - 10, board + 20, board + 20, 18, null, "#ff8a64", 4); c.restore();
    }
    for (const q of particles) {
      const k = q.life / q.max;
      c.globalAlpha = k; c.fillStyle = q.color; c.beginPath(); c.arc(q.x, q.y, Math.max(1, k * cell * .07), 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    if (bannerTime > 0) {
      c.save();
      c.globalAlpha = clamp(bannerTime * 2.2, 0, 1);
      c.font = `800 ${Math.max(12, Math.min(17, cell * .44))}px system-ui, sans-serif`;
      c.textAlign = "center"; c.textBaseline = "middle";
      const width = Math.min(board + 16, c.measureText(banner).width + 32);
      const by = Math.max(22, top + 20);
      roundRect(left + board / 2 - width / 2, by - 15, width, 30, 13, "#041019f2", "#9cecff4d", 1.4);
      c.fillStyle = "#f2fdff"; c.fillText(banner, left + board / 2, by, width - 16);
      c.restore();
    }
  }
  function draw(now) {
    now = now || nowClock;
    c.save();
    drawPcbBackground(now);
    if (level) drawBoard(now);
    c.restore();
  }

  function menu() {
    mode = "menu"; stroke = null; clearStroke();
    const saved = readCurrent();
    if (saved && saved.level <= unlocked) levelIndex = saved.level - 1;
    else levelIndex = clamp(Math.floor(Number(a.read("currentLevel", levelIndex)) || 0), 0, unlocked - 1);
    loadLevel(levelIndex);
    const resume = Boolean(saved && saved.level === levelIndex + 1 && saved.wires.length > 0);
    a.stats("Circuit Builder", `${records.filter(Boolean).length}/36 solved`, `${unlocked}/36 open`);
    a.show("Circuit Builder", "Connect every bulb", help, [
      [(resume ? "Resume " : "Play ") + "level " + (levelIndex + 1), () => start(levelIndex, resume)],
      ["Level select", levelSelect],
      ["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("musicOn", musicOn); musicClock = 0; menu(); }],
      ["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound(); menu(); }]
    ], "menu");
  }
  function levelSelect(page = 0) {
    const pages = Math.ceil(TOTAL / 12);
    page = clamp(page, 0, pages - 1);
    const choices = [];
    for (let n = page * 12 + 1; n <= Math.min(TOTAL, page * 12 + 12); n++) {
      const rec = records[n - 1];
      const open = n <= unlocked;
      choices.push([`${n}${rec ? " ✓" : ""}`, open ? () => start(n - 1, false) : null,
        "level-choice" + (n === levelIndex + 1 ? " selected" : "")]);
    }
    choices.push(["‹", page > 0 ? () => levelSelect(page - 1) : null, "page"]);
    choices.push(["Back", menu, "page"]);
    choices.push(["›", page < pages - 1 ? () => levelSelect(page + 1) : null, "page"]);
    a.show("Level select", `Page ${page + 1}/${pages} · ${records.filter(Boolean).length}/36 solved`,
      "Every board has at least one stored solution. Solve with par wires and no hints for three stars.", choices, "levels");
  }
  function start(index = levelIndex, resume = false) {
    const saved = resume ? readCurrent() : null;
    const goResume = Boolean(saved && saved.level === clamp(index, 0, TOTAL - 1) + 1 && saved.wires.length > 0);
    mode = "playing";
    loadLevel(clamp(index, 0, unlocked - 1));
    if (goResume) {
      wires = validSavedWires(saved);
      hints = saved.hints;
      complete = false; finishDelay = 0;
      recompute();
      updateHud();
    } else {
      a.save("current", null);
    }
    a.save("currentLevel", levelIndex);
    a.play();
    layoutNow();
    banner = a.touch ? "Drag on empty cells to draw wire. Cover every bulb." : "Arrow keys move  ·  Space toggles wire  ·  H hints  ·  Z undo";
    bannerTime = 2.4;
    musicClock = 0;
    updateButtons();
    a.announce(`Level ${levelIndex + 1}: ${level.name}. ${lit} of ${level.bulbs.length} bulbs lit. Wire limit ${level.limit}.`);
    a.tone(392, .11, "triangle", .08, 523.25);
    a.tone(659.25, .15, "triangle", .075, 783.99, .08);
  }
  function clearStroke() { stroke = null; if (pad) pad.classList.remove("side"); }
  function clear() { stroke = null; }
  function snapshot() {
    return {
      mode, levelIndex, levelName: level?.name, size: level?.size || 0, total: TOTAL,
      levelNumber: level?.number, lit, bulbs: level?.bulbs.length || 0, bulbList: level?.bulbs ? [...level.bulbs] : [],
      sources: level?.sources ? [...level.sources] : [], wires: [...wires].sort((x, y) => x - y),
      powered: [...powered], hints, limit: level?.limit, par: level?.par, complete, finishDelay,
      cursor, eraseMode, history: history.length, records: records.map(r => r ? { ...r } : null), unlocked,
      layout: { ...layout }, solution: level?.solution ? [...level.solution] : [], kind: level?.kind ? [...level.kind] : [],
      view: { cell: layout.cell, left: layout.left, top: layout.top, size: level?.size || 0 },
      musicOn, canvas: { w: a.w, h: a.h }
    };
  }
  a.run({ help, menu, start, update, draw, resize: layoutNow, resume: layoutNow, key, down, move, up, clear,
    canPause: () => mode === "playing" && !complete, snapshot });
})();
