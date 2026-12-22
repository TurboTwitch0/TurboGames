/* Original puzzle and strategy games, part 2. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, roundRect, text, add, end, win, hit, sfx, fx, float, shake } = TGO;

  /* ============================================================
     1. Lights Out
     ============================================================ */
  TGO.def({
    id: "lights-out", title: "Lights Out", genres: ["puzzle", "strategy"],
    controls: "Click or tap a light to toggle it and its neighbours. Turn every light off. Arrow keys move a cursor and Space toggles. Each solved board starts a harder one.",
    tutorial: [
      "Tapping a light changes it and the lights above, below, left and right.",
      "Classic and Giant give you a move budget. Plan your clicks before you spend them.",
      "Blitz mode has a 75 second clock. Each solved board adds 3 bonus seconds.",
      "Every board is generated from a solved board, so every board can be solved."
    ],
    modes: [
      { id: "classic", label: "Classic 5×5", desc: "Limited moves per board. Levels get harder and give more points." },
      { id: "blitz", label: "Blitz 75s", desc: "No move limit. Solve as many boards as you can in 75 seconds." },
      { id: "giant", label: "Giant 6×6", desc: "Six by six boards with a bigger move budget and bigger rewards." }
    ],
    init(s, mode) {
      s.mode = mode === "blitz" || mode === "giant" ? mode : "classic";
      s.n = s.mode === "giant" ? 6 : 5;
      lightLayout(s);
      s.level = 1; s.solvedCount = 0; s.bonusTime = 0; s.busy = 0; s.pending = false;
      s.cursor = { x: Math.floor(s.n / 2), y: Math.floor(s.n / 2) };
      lightBuild(s);
    },
    key(s, k, down, repeat) {
      if (!down || repeat || s.busy > 0) return;
      const d = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] }[k];
      if (d) {
        s.cursor.x = clamp(s.cursor.x + d[0], 0, s.n - 1);
        s.cursor.y = clamp(s.cursor.y + d[1], 0, s.n - 1);
        sfx("move");
        return;
      }
      if (k === " " || k === "enter" || k === "z") lightPress(s, s.cursor.x, s.cursor.y);
    },
    down(s, p) {
      if (s.busy > 0) return;
      const x = Math.floor((p.x - s.ox) / (s.cell + s.gap)), y = Math.floor((p.y - s.oy) / (s.cell + s.gap));
      if (x < 0 || y < 0 || x >= s.n || y >= s.n) return;
      const px = s.ox + x * (s.cell + s.gap), py = s.oy + y * (s.cell + s.gap);
      if (p.x > px + s.cell || p.y > py + s.cell) return;
      s.cursor = { x, y };
      lightPress(s, x, y);
    },
    update(s, dt) {
      if (s.mode === "blitz") {
        const left = 75 + s.bonusTime - TGO.S.time;
        if (left <= 0) { end(`Time! You solved ${s.solvedCount} board${s.solvedCount === 1 ? "" : "s"}.`); return; }
      }
      if (s.busy > 0) {
        s.busy -= dt;
        if (s.busy <= 0) {
          s.busy = 0;
          if (s.pending) { s.pending = false; s.level += 1; lightBuild(s); }
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0d1019"; c.fillRect(0, 0, W, H);
      for (let y = 0; y < s.n; y++) for (let x = 0; x < s.n; x++) {
        const px = s.ox + x * (s.cell + s.gap), py = s.oy + y * (s.cell + s.gap), on = s.grid[y][x];
        roundRect(c, px, py, s.cell, s.cell, 15); c.fillStyle = on ? "#d6ff64" : "#1c2638"; c.fill();
        if (on) {
          c.fillStyle = "#ffffff55"; roundRect(c, px + 14, py + 12, s.cell - 28, 14, 7); c.fill();
          c.fillStyle = "#d6ff6422"; roundRect(c, px - 4, py - 4, s.cell + 8, s.cell + 8, 18); c.fill();
        }
        if (s.cursor && s.cursor.x === x && s.cursor.y === y) {
          c.strokeStyle = "#6ee7f2"; c.lineWidth = 3; roundRect(c, px + 3, py + 3, s.cell - 6, s.cell - 6, 12); c.stroke();
        }
      }
      text(c, `Board ${s.level} · Moves ${s.moves}${s.limit ? "/" + s.limit : ""}`, 22, 28, 16, "#d6ff64", "left");
      if (s.mode === "blitz") {
        const left = Math.max(0, 75 + s.bonusTime - TGO.S.time);
        text(c, `Time ${Math.ceil(left)}s · Solved ${s.solvedCount}`, W - 22, 28, 16, left < 12 ? "#ff8fb3" : "#b7c6d8", "right");
        roundRect(c, 660, 44, 278, 8, 4); c.fillStyle = "#1c2638"; c.fill();
        roundRect(c, 660, 44, Math.max(2, 278 * clamp(left / Math.max(1, 75 + s.bonusTime), 0, 1)), 8, 4); c.fillStyle = left < 12 ? "#ff6b6b" : "#6ee7f2"; c.fill();
      } else {
        text(c, s.limit ? `${s.limit - s.moves} moves left` : "Turn every light off", W - 22, 28, 14, s.limit && s.limit - s.moves <= 1 ? "#ff8fb3" : "#8fa0b8", "right");
      }
    }
  });
  function lightLayout(s) {
    s.cell = s.n === 6 ? 72 : 84;
    s.gap = s.n === 6 ? 10 : 12;
    const span = s.n * s.cell + (s.n - 1) * s.gap;
    s.ox = (W - span) / 2; s.oy = 66;
  }
  function lightBuild(s) {
    s.grid = Array.from({ length: s.n }, () => Array(s.n).fill(false));
    const clicks = s.mode === "blitz" ? 5 + Math.min(10, s.solvedCount * 2) : 4 + Math.min(9, (s.level - 1) * 2);
    const cells = [];
    for (let y = 0; y < s.n; y++) for (let x = 0; x < s.n; x++) cells.push([x, y]);
    cells.sort(() => Math.random() - 0.5);
    const used = cells.slice(0, Math.min(clicks, cells.length));
    for (const [x, y] of used) lightToggle(s, x, y);
    if (s.grid.flat().every(v => !v)) lightToggle(s, Math.floor(s.n / 2), Math.floor(s.n / 2));
    s.moves = 0;
    s.limit = s.mode === "blitz" ? 0 : used.length + (s.mode === "giant" ? 5 : 3);
    s.pending = false; s.busy = 0;
  }
  function lightToggle(s, x, y) {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < s.n && ny < s.n) s.grid[ny][nx] = !s.grid[ny][nx];
    }
  }
  function lightPress(s, x, y) {
    if (TGO.S.over || s.busy > 0) return;
    lightToggle(s, x, y);
    s.moves += 1;
    const px = s.ox + x * (s.cell + s.gap) + s.cell / 2, py = s.oy + y * (s.cell + s.gap) + s.cell / 2;
    fx(s, px, py, "#d6ff64", 5, { max: 130, lifeMax: 0.35 });
    sfx("tick", x + y);
    const lit = s.grid.flat().filter(Boolean).length;
    if (lit === 0) {
      const base = s.n === 6 ? 140 : 80;
      const bonus = s.limit ? Math.max(0, s.limit - s.moves) * 10 : 0;
      const points = base + bonus + s.level * 5;
      add(points);
      s.solvedCount += 1;
      float(s, `+${points}`, W / 2, 300, "#d6ff64");
      fx(s, W / 2, 300, "#d6ff64", 26, { max: 320, lifeMax: 0.8 });
      sfx("power");
      if (s.mode === "blitz") { s.bonusTime += 3; sfx("coin"); float(s, "+3s", W / 2, 340, "#6ee7f2"); }
      s.pending = true; s.busy = 0.55;
      if (s.mode === "blitz" && s.solvedCount >= 1) s.level += 0; // level is board counter here
      return;
    }
    if (s.limit && s.moves >= s.limit) {
      shake(7);
      end(`Out of moves with ${lit} light${lit === 1 ? "" : "s"} still on.`);
    }
  }

  /* ============================================================
     2. Simon Says
     ============================================================ */
  TGO.def({
    id: "simon-says", title: "Simon Says", genres: ["puzzle", "memory"],
    controls: "Watch the pads flash, then click, tap, or press 1–4 in the same order. Every correct round adds one more step.",
    tutorial: [
      "Every pad has its own tone. Listen and watch the pattern.",
      "Classic and Speed give you three lives. A mistake replays the same pattern.",
      "Speed mode flashes faster and adds a timer bar for your answer.",
      "Practice mode never ends. Mistakes simply replay the pattern so you can learn it."
    ],
    modes: [
      { id: "classic", label: "Classic", desc: "Three lives. Sequence grows by one each round." },
      { id: "speed", label: "Speed", desc: "Faster flashes and a timer bar. Three lives." },
      { id: "zen", label: "Practice", desc: "No lives and no timer. Learn the patterns at your own pace." }
    ],
    init(s, mode) {
      s.mode = mode === "speed" || mode === "zen" ? mode : "classic";
      s.padW = 220; s.padH = 190; s.gap = 16;
      s.ox = (W - (2 * s.padW + s.gap)) / 2; s.oy = 96;
      s.colors = ["#ff6b6b", "#6ee7f2", "#ffe66d", "#8cff98"];
      s.lives = s.mode === "zen" ? 0 : 3;
      s.seq = [ri(0, 3)]; s.round = 1;
      s.flash = [0, 0, 0, 0]; s.errorPad = -1; s.message = "";
      s.phase = "intro"; s.phaseT = 0.9; s.playIdx = -1; s.userIdx = 0; s.timeLeft = 0; s.showT = 0;
    },
    press(s, k) {
      const map = { "1": 0, "2": 1, "3": 2, "4": 3, q: 0, w: 1, a: 2, s: 3 };
      if (map[k] !== undefined) simonInput(s, map[k]);
    },
    down(s, p) {
      if (s.phase !== "input") return;
      const x = Math.floor((p.x - s.ox) / (s.padW + s.gap)), y = Math.floor((p.y - s.oy) / (s.padH + s.gap));
      if (x < 0 || y < 0 || x > 1 || y > 1) return;
      const px = s.ox + x * (s.padW + s.gap), py = s.oy + y * (s.padH + s.gap);
      if (p.x > px + s.padW || p.y > py + s.padH) return;
      simonInput(s, y * 2 + x);
    },
    update(s, dt) {
      for (let i = 0; i < 4; i++) if (s.flash[i] > 0) s.flash[i] = Math.max(0, s.flash[i] - dt);
      if (s.phase === "intro") {
        s.phaseT -= dt;
        if (s.phaseT <= 0) { s.phase = "show"; s.showT = 0; s.playIdx = -1; }
        return;
      }
      if (s.phase === "show") {
        const slot = simonSpeed(s);
        s.showT += dt;
        const index = Math.floor(s.showT / slot), inSlot = s.showT - index * slot;
        const lit = index < s.seq.length && inSlot < slot * 0.62 ? s.seq[index] : -1;
        if (lit !== s.playIdx) {
          s.playIdx = lit;
          if (lit >= 0) { sfx("tick", [0, 4, 7, 12][lit]); s.flash[lit] = Math.min(0.2, slot * 0.4); }
        }
        if (s.showT >= s.seq.length * slot + 0.22) {
          s.phase = "input"; s.playIdx = -1; s.userIdx = 0;
          s.timeLeft = s.mode === "speed" ? Math.max(2.2, s.seq.length * 1.05) : 0;
        }
        return;
      }
      if (s.phase === "input") {
        if (s.mode === "speed") {
          s.timeLeft -= dt;
          if (s.timeLeft <= 0) simonMistake(s, -1);
        }
        return;
      }
      if (s.phase === "error") {
        s.phaseT -= dt;
        if (s.phaseT <= 0) {
          s.errorPad = -1; s.phase = "intro"; s.phaseT = 0.55; s.userIdx = 0; s.playIdx = -1;
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0d111c"; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 4; i++) {
        const px = s.ox + (i % 2) * (s.padW + s.gap), py = s.oy + Math.floor(i / 2) * (s.padH + s.gap);
        const lit = s.playIdx === i || s.flash[i] > 0;
        if (s.errorPad === i) { c.fillStyle = "#5a1f2a"; roundRect(c, px, py, s.padW, s.padH, 22); c.fill(); }
        c.globalAlpha = lit ? 1 : 0.36; c.fillStyle = s.colors[i]; roundRect(c, px, py, s.padW, s.padH, 22); c.fill(); c.globalAlpha = 1;
        if (lit) { c.strokeStyle = "#ffffffcc"; c.lineWidth = 5; roundRect(c, px + 4, py + 4, s.padW - 8, s.padH - 8, 18); c.stroke(); }
        text(c, i + 1, px + s.padW - 28, py + s.padH - 26, 20, lit ? "#0b1018" : "#ffffff66", "center", 800);
      }
      const title = s.phase === "show" || s.phase === "intro" ? "Watch the sequence..." : s.phase === "error" ? "Try again — watch the pattern" : `Your turn — repeat ${s.seq.length} steps`;
      text(c, title, W / 2, 38, 19, s.phase === "input" ? "#d6ff64" : "#ffe66d");
      text(c, `Round ${s.seq.length}`, 22, 38, 15, "#8fa0b8", "left");
      if (s.mode === "zen") text(c, "Practice · no lives", W - 22, 38, 14, "#8fa0b8", "right");
      else text(c, "♥ ".repeat(Math.max(0, s.lives)), W - 22, 38, 18, "#ff6b6b", "right");
      if (s.phase === "input") {
        for (let i = 0; i < s.seq.length; i++) {
          c.fillStyle = i < s.userIdx ? "#d6ff64" : "#2a3650";
          c.beginPath(); c.arc(W / 2 - (s.seq.length - 1) * 9 + i * 18, 72, 5, 0, 7); c.fill();
        }
        if (s.mode === "speed") {
          const total = Math.max(2.2, s.seq.length * 1.05);
          roundRect(c, 330, 84, 300, 8, 4); c.fillStyle = "#1c2638"; c.fill();
          roundRect(c, 330, 84, Math.max(2, 300 * clamp(s.timeLeft / total, 0, 1)), 8, 4); c.fillStyle = s.timeLeft < total * 0.3 ? "#ff6b6b" : "#6ee7f2"; c.fill();
        }
      }
      if (s.phase === "show") {
        for (let i = 0; i < s.seq.length; i++) {
          c.fillStyle = i < Math.floor(s.showT / simonSpeed(s)) ? "#ffe66d" : "#2a3650";
          c.beginPath(); c.arc(W / 2 - (s.seq.length - 1) * 9 + i * 18, 72, 5, 0, 7); c.fill();
        }
      }
    }
  });
  function simonSpeed(s) { return s.mode === "speed" ? 0.4 : s.mode === "zen" ? 0.7 : 0.58; }
  function simonInput(s, i) {
    if (TGO.S.over || s.phase !== "input") return;
    s.flash[i] = 0.2;
    sfx("tick", [0, 4, 7, 12][i]);
    const px = s.ox + (i % 2) * (s.padW + s.gap) + s.padW / 2, py = s.oy + Math.floor(i / 2) * (s.padH + s.gap) + s.padH / 2;
    fx(s, px, py, s.colors[i], 6, { max: 150, lifeMax: 0.4 });
    if (s.seq[s.userIdx] !== i) { simonMistake(s, i); return; }
    s.userIdx += 1;
    if (s.userIdx >= s.seq.length) {
      const points = s.seq.length * 5;
      add(points);
      float(s, `+${points}`, W / 2, 300, "#d6ff64");
      sfx("score");
      fx(s, W / 2, 300, "#ffe66d", 16, { max: 240, lifeMax: 0.65 });
      s.seq.push(ri(0, 3));
      s.phase = "intro"; s.phaseT = 0.55; s.userIdx = 0; s.playIdx = -1;
    }
  }
  function simonMistake(s, pad) {
    if (TGO.S.over) return;
    sfx("hurt"); shake(5);
    s.errorPad = pad;
    if (s.mode === "zen") {
      s.message = "Not quite — watch again";
      s.phase = "error"; s.phaseT = 0.85;
      return;
    }
    s.lives -= 1;
    if (s.lives <= 0) {
      end(`Wrong pad after ${s.seq.length} steps. You completed ${s.seq.length - 1} round${s.seq.length === 2 ? "" : "s"}.`);
      return;
    }
    sfx("bounce");
    s.phase = "error"; s.phaseT = 0.85;
  }

  /* ============================================================
     3. Mini Sudoku
     ============================================================ */
  const SUDOKU_MODES = {
    easy: { n: 4, br: 2, bc: 2, blanks: 8, hints: 3, misses: 3, base: 250 },
    hard: { n: 4, br: 2, bc: 2, blanks: 12, hints: 1, misses: 2, base: 420 },
    six: { n: 6, br: 2, bc: 3, blanks: 16, hints: 2, misses: 3, base: 700 }
  };
  TGO.def({
    id: "mini-sudoku", title: "Mini Sudoku 4×4", genres: ["puzzle", "strategy"],
    controls: "Select a square, then tap a number or press 1–6. Arrow keys move the selection. Clear removes a number. Fill every row, column and box with no repeated digits.",
    tutorial: [
      "Every row, every column and every outlined box needs each number exactly once.",
      "A conflicting number turns red and costs one mistake. Clear it and try another number.",
      "Hints fill one square for you, but they reduce your final score.",
      "Score depends on speed, mistakes and hints. Your best time is saved for each mode."
    ],
    modes: [
      { id: "easy", label: "Easy 4×4", desc: "8 empty squares, 3 hints and 3 mistakes allowed." },
      { id: "hard", label: "Hard 4×4", desc: "A nearly empty grid with 1 hint and only 2 mistakes allowed." },
      { id: "six", label: "6×6", desc: "Six by six grid with 2×3 boxes. More numbers, more points." }
    ],
    init(s, mode) {
      s.mode = SUDOKU_MODES[mode] ? mode : "easy";
      const cfg = SUDOKU_MODES[s.mode];
      const puzzle = sudokuMakePuzzle(cfg.n, cfg.br, cfg.bc, cfg.blanks);
      s.n = cfg.n; s.br = cfg.br; s.bc = cfg.bc; s.cfg = cfg;
      s.solution = puzzle.solution; s.grid = puzzle.puzzle;
      s.fixed = s.grid.map(row => row.map(v => v !== 0));
      s.sel = null; s.hintsLeft = cfg.hints; s.mistakes = 0; s.elapsed = 0;
      s.bestTime = Number(TGO.load("besttime:" + s.mode, 0)) || 0;
      s.wrongCell = null; s.wrongT = 0; s.flashT = 0; s.solved = false;
      sudokuLayout(s);
    },
    key(s, k, down, repeat) {
      if (!down || s.solved) return;
      if (/^[1-6]$/.test(k)) { sudokuSet(s, Number(k)); return; }
      if (k === "backspace" || k === "delete" || k === "0") { sudokuClear(s); return; }
      if (k === "h") { sudokuHint(s); return; }
      const d = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] }[k];
      if (d) {
        const cur = s.sel || { x: 0, y: 0 };
        s.sel = { x: clamp(cur.x + d[0], 0, s.n - 1), y: clamp(cur.y + d[1], 0, s.n - 1) };
        sfx("move");
      }
    },
    press(s, k) {
      // Discrete digit and hint presses are handled in key() so one press never fires twice.
    },
    down(s, p) {
      if (s.solved) return;
      for (const b of s.buttons.numbers) {
        if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { sudokuSet(s, b.value); return; }
      }
      for (const b of s.buttons.actions) {
        if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
          if (b.id === "clear") sudokuClear(s);
          else if (b.id === "hint") sudokuHint(s);
          else if (b.id === "new") sudokuNew(s);
          return;
        }
      }
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x >= 0 && y >= 0 && x < s.n && y < s.n && p.x <= s.ox + s.n * s.cell && p.y <= s.oy + s.n * s.cell) {
        s.sel = { x, y };
        sfx("click");
      }
    },
    update(s, dt) {
      if (s.solved) return;
      s.elapsed += dt;
      if (s.wrongT > 0) { s.wrongT -= dt; if (s.wrongT <= 0) s.wrongCell = null; }
      if (s.flashT > 0) s.flashT -= dt;
    },
    draw(s, c) {
      c.fillStyle = "#0d111c"; c.fillRect(0, 0, W, H);
      const gridSize = s.n * s.cell;
      c.fillStyle = "#162033"; roundRect(c, s.ox - 8, s.oy - 8, gridSize + 16, gridSize + 16, 12); c.fill();
      for (let y = 0; y < s.n; y++) for (let x = 0; x < s.n; x++) {
        const px = s.ox + x * s.cell, py = s.oy + y * s.cell;
        const selected = s.sel && s.sel.x === x && s.sel.y === y;
        c.fillStyle = selected ? "#2b3d5a" : s.fixed[y][x] ? "#1a2740" : "#121b2c";
        c.fillRect(px + 2, py + 2, s.cell - 4, s.cell - 4);
        if (s.wrongCell && s.wrongCell.x === x && s.wrongCell.y === y && s.wrongT > 0) {
          c.fillStyle = `rgba(255,107,107,${Math.min(0.55, s.wrongT * 1.6)})`;
          c.fillRect(px + 2, py + 2, s.cell - 4, s.cell - 4);
        }
        const v = s.grid[y][x];
        if (v) {
          const conflict = sudokuConflict(s, x, y);
          const color = conflict ? "#ff6b6b" : s.fixed[y][x] ? "#f4f7fb" : "#d6ff64";
          text(c, v, px + s.cell / 2, py + s.cell / 2 + 2, Math.round(s.cell * 0.48), color);
        }
      }
      c.strokeStyle = "#3e5270"; c.lineWidth = 2;
      for (let i = 0; i <= s.n; i++) {
        c.beginPath(); c.moveTo(s.ox + i * s.cell, s.oy); c.lineTo(s.ox + i * s.cell, s.oy + gridSize); c.stroke();
        c.beginPath(); c.moveTo(s.ox, s.oy + i * s.cell); c.lineTo(s.ox + gridSize, s.oy + i * s.cell); c.stroke();
      }
      c.strokeStyle = "#e6ecf5"; c.lineWidth = 4;
      for (let br = 0; br < s.n / s.br; br++) c.strokeRect(s.ox + 2, s.oy + br * s.br * s.cell + 2, gridSize - 4, s.br * s.cell - 4);
      for (let bc = 0; bc < s.n / s.bc; bc++) c.strokeRect(s.ox + bc * s.bc * s.cell + 2, s.oy + 2, s.bc * s.cell - 4, gridSize - 4);
      for (const b of s.buttons.numbers) {
        roundRect(c, b.x, b.y, b.w, b.h, 12); c.fillStyle = "#1e2d47"; c.fill(); c.strokeStyle = "#42536b"; c.lineWidth = 2; c.stroke();
        text(c, b.value, b.x + b.w / 2, b.y + b.h / 2 + 1, Math.round(b.h * 0.48), "#d6ff64");
      }
      for (const b of s.buttons.actions) {
        const disabled = (b.id === "hint" && (s.hintsLeft <= 0 || s.solved));
        roundRect(c, b.x, b.y, b.w, b.h, 10); c.fillStyle = disabled ? "#182234" : "#243a57"; c.fill();
        c.strokeStyle = "#3a4d69"; c.lineWidth = 2; c.stroke();
        const label = b.id === "clear" ? "Clear" : b.id === "hint" ? `Hint (${s.hintsLeft})` : "New puzzle";
        text(c, label, b.x + b.w / 2, b.y + b.h / 2 + 1, 14, disabled ? "#5b6b82" : "#f4f7fb");
      }
      text(c, `${sudokuFmt(s.elapsed)}`, 22, 26, 16, "#d6ff64", "left");
      text(c, s.bestTime ? `Best ${sudokuFmt(s.bestTime)}` : "Best —", 120, 26, 14, "#8fa0b8", "left");
      text(c, `Mistakes ${s.mistakes}/${s.cfg.misses}`, W - 22, 26, 15, s.mistakes >= s.cfg.misses - 1 ? "#ff8fb3" : "#b7c6d8", "right");
    }
  });
  function sudokuLayout(s) {
    if (s.n === 6) {
      s.cell = 60; s.ox = (W - 360) / 2; s.oy = 46;
      const gap = 6, bw = 54, total = 6 * bw + 5 * gap, x0 = (W - total) / 2;
      s.buttons = { numbers: [], actions: [] };
      for (let i = 0; i < 6; i++) s.buttons.numbers.push({ x: x0 + i * (bw + gap), y: 424, w: bw, h: 56, value: i + 1 });
      const aw = 120, ag = 12, at = 3 * aw + 2 * ag, ax = (W - at) / 2;
      ["clear", "hint", "new"].forEach((id, i) => s.buttons.actions.push({ id, x: ax + i * (aw + ag), y: 494, w: aw, h: 44 }));
    } else {
      s.cell = 84; s.ox = (W - 336) / 2; s.oy = 52;
      const gap = 8, bw = 72, total = 4 * bw + 3 * gap, x0 = (W - total) / 2;
      s.buttons = { numbers: [], actions: [] };
      for (let i = 0; i < 4; i++) s.buttons.numbers.push({ x: x0 + i * (bw + gap), y: 406, w: bw, h: 60, value: i + 1 });
      const aw = 132, ag = 14, at = 3 * aw + 2 * ag, ax = (W - at) / 2;
      ["clear", "hint", "new"].forEach((id, i) => s.buttons.actions.push({ id, x: ax + i * (aw + ag), y: 482, w: aw, h: 46 }));
    }
  }
  function sudokuFmt(sec) {
    const t = Math.max(0, Math.floor(sec));
    return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  }
  function sudokuCountSolutions(grid, n, br, bc, limit) {
    let best = null, bestCand = null;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (grid[y][x]) continue;
      const used = new Set();
      for (let i = 0; i < n; i++) { used.add(grid[y][i]); used.add(grid[i][x]); }
      const bx = Math.floor(x / bc) * bc, by = Math.floor(y / br) * br;
      for (let yy = by; yy < by + br; yy++) for (let xx = bx; xx < bx + bc; xx++) used.add(grid[yy][xx]);
      const cand = [];
      for (let d = 1; d <= n; d++) if (!used.has(d)) cand.push(d);
      if (!cand.length) return 0;
      if (!best || cand.length < bestCand.length) { best = { x, y }; bestCand = cand; if (cand.length === 1) break; }
    }
    if (!best) return 1;
    let count = 0;
    for (const d of bestCand) {
      grid[best.y][best.x] = d;
      count += sudokuCountSolutions(grid, n, br, bc, limit - count);
      grid[best.y][best.x] = 0;
      if (count >= limit) return count;
    }
    return count;
  }
  function sudokuShuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = ri(0, i); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function sudokuMakePuzzle(n, br, bc, blanks) {
    let solution = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => ((bc * (r % br) + Math.floor(r / br) + c) % n) + 1));
    const digits = sudokuShuffle(Array.from({ length: n }, (_, i) => i + 1));
    solution = solution.map(row => row.map(v => digits[v - 1]));
    for (let band = 0; band < n / br; band++) {
      const rows = sudokuShuffle(Array.from({ length: br }, (_, i) => band * br + i));
      const copy = solution.map(r => r.slice());
      rows.forEach((orig, idx) => { copy[band * br + idx] = solution[orig].slice(); });
      solution = copy;
    }
    for (let stack = 0; stack < n / bc; stack++) {
      const cols = sudokuShuffle(Array.from({ length: bc }, (_, i) => stack * bc + i));
      solution = solution.map(row => { const next = row.slice(); cols.forEach((orig, idx) => { next[stack * bc + idx] = row[orig]; }); return next; });
    }
    // Fix band and stack shuffles cleanly (the loops above operate on original indexes).
    const puzzle = solution.map(row => row.slice());
    const cells = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) cells.push([x, y]);
    let removed = 0;
    for (let pass = 0; pass < 3 && removed < blanks; pass++) {
      let progress = false;
      for (const [x, y] of sudokuShuffle(cells)) {
        if (removed >= blanks) break;
        const v = puzzle[y][x];
        if (!v) continue;
        puzzle[y][x] = 0;
        const copy = puzzle.map(row => row.slice());
        if (sudokuCountSolutions(copy, n, br, bc, 2) !== 1) puzzle[y][x] = v;
        else { removed += 1; progress = true; }
      }
      if (!progress) break;
    }
    return { solution, puzzle };
  }
  function sudokuConflict(s, x, y) {
    const v = s.grid[y][x]; if (!v) return false;
    for (let i = 0; i < s.n; i++) { if (i !== x && s.grid[y][i] === v) return true; if (i !== y && s.grid[i][x] === v) return true; }
    const bx = Math.floor(x / s.bc) * s.bc, by = Math.floor(y / s.br) * s.br;
    for (let yy = by; yy < by + s.br; yy++) for (let xx = bx; xx < bx + s.bc; xx++) if ((xx !== x || yy !== y) && s.grid[yy][xx] === v) return true;
    return false;
  }
  function sudokuSet(s, n) {
    if (!s.sel || s.solved || TGO.S.over) return;
    const { x, y } = s.sel;
    if (s.fixed[y][x]) { sfx("bounce"); return; }
    s.grid[y][x] = n;
    const conflict = sudokuConflict(s, x, y);
    const px = s.ox + x * s.cell + s.cell / 2, py = s.oy + y * s.cell + s.cell / 2;
    if (conflict) {
      s.mistakes += 1;
      s.wrongCell = { x, y }; s.wrongT = 0.45;
      sfx("hurt"); shake(4);
      fx(s, px, py, "#ff6b6b", 6, { max: 140, lifeMax: 0.4 });
      float(s, "Mistake", px, py - 20, "#ff8fb3");
      if (s.mistakes >= s.cfg.misses) {
        end(`${s.cfg.misses} mistakes — puzzle failed.`);
      }
      return;
    }
    sfx("tick", n); fx(s, px, py, "#d6ff64", 4, { max: 100, lifeMax: 0.3 });
    sudokuCheckWin(s);
  }
  function sudokuClear(s) {
    if (!s.sel || s.solved) return;
    const { x, y } = s.sel;
    if (s.fixed[y][x] || !s.grid[y][x]) { sfx("bounce"); return; }
    s.grid[y][x] = 0;
    sfx("click");
  }
  function sudokuHint(s) {
    if (s.solved || TGO.S.over) return;
    if (s.hintsLeft <= 0) { sfx("bounce"); return; }
    let cell = s.sel && !s.fixed[s.sel.y][s.sel.x] && !s.grid[s.sel.y][s.sel.x] ? s.sel : null;
    if (!cell) {
      const empty = [];
      for (let y = 0; y < s.n; y++) for (let x = 0; x < s.n; x++) if (!s.fixed[y][x] && !s.grid[y][x]) empty.push({ x, y });
      if (!empty.length) return;
      cell = pick(empty);
    }
    s.hintsLeft -= 1;
    s.grid[cell.y][cell.x] = s.solution[cell.y][cell.x];
    s.fixed[cell.y][cell.x] = true;
    s.sel = cell;
    const px = s.ox + cell.x * s.cell + s.cell / 2, py = s.oy + cell.y * s.cell + s.cell / 2;
    sfx("power"); fx(s, px, py, "#6ee7f2", 10, { max: 170, lifeMax: 0.5 });
    float(s, "Hint", px, py - 20, "#6ee7f2");
    sudokuCheckWin(s);
  }
  function sudokuNew(s) {
    const cfg = SUDOKU_MODES[s.mode];
    const puzzle = sudokuMakePuzzle(cfg.n, cfg.br, cfg.bc, cfg.blanks);
    s.grid = puzzle.puzzle; s.solution = puzzle.solution;
    s.fixed = s.grid.map(row => row.map(v => v !== 0));
    s.sel = null; s.hintsLeft = cfg.hints; s.mistakes = 0; s.elapsed = 0; s.wrongCell = null; s.wrongT = 0; s.solved = false;
    sfx("click");
  }
  function sudokuCheckWin(s) {
    if (s.solved) return;
    for (let y = 0; y < s.n; y++) for (let x = 0; x < s.n; x++) {
      if (!s.grid[y][x] || sudokuConflict(s, x, y)) return;
    }
    s.solved = true;
    const timeBonus = Math.max(0, 180 - Math.floor(s.elapsed) * 2);
    const points = Math.max(60, s.cfg.base + timeBonus - s.mistakes * 45 - (s.cfg.hints - s.hintsLeft) * 40);
    add(points);
    fx(s, W / 2, 300, "#d6ff64", 34, { max: 340, lifeMax: 0.9 });
    float(s, `+${points}`, W / 2, 280, "#d6ff64");
    sfx("power");
    const best = Number(TGO.load("besttime:" + s.mode, 0)) || 0;
    let record = "";
    if (!best || s.elapsed < best) {
      s.bestTime = s.elapsed;
      TGO.save("besttime:" + s.mode, s.elapsed);
      record = " New best time!";
      float(s, "New best time!", W / 2, 330, "#ffe66d");
    }
    win(`Puzzle solved in ${sudokuFmt(s.elapsed)}!${record}`);
  }

  /* ============================================================
     4. Battleship Grid
     ============================================================ */
  TGO.def({
    id: "battleship", title: "Battleship Grid", genres: ["strategy", "puzzle"],
    controls: "Click or tap a square on the enemy grid to fire. Find and sink all three enemy ships before the computer sinks yours. Hits score points; sinking a ship scores more.",
    tutorial: [
      "Each fleet has three ships: one of three squares and two of two squares.",
      "A red ring is a hit and a pale dot is a miss. Sunk ships show their full shape.",
      "Enemy ships do not touch each other, so a miss gives useful clues.",
      "Easy computers fire semi-randomly. Classic and Admiral computers hunt around their hits."
    ],
    modes: [
      { id: "easy", label: "Easy", desc: "The computer mostly fires at random." },
      { id: "classic", label: "Classic", desc: "The computer hunts randomly, then targets neighbours after a hit." },
      { id: "hard", label: "Admiral", desc: "The computer checks every other square and follows up hits tightly." }
    ],
    init(s, mode) {
      s.mode = mode === "easy" || mode === "hard" ? mode : "classic";
      s.n = 8; s.cell = 44; s.ox = 108; s.oy = 102; s.enemyX = 500;
      s.playerFleet = bbMakeFleet();
      s.enemyFleet = bbMakeFleet();
      s.turn = "player"; s.cpuTimer = 0; s.shots = 0; s.hits = 0; s.cpuShots = 0; s.cpuHits = 0;
      s.targets = []; s.cpuLast = null; s.playerLast = null; s.effectT = 0;
    },
    down(s, p) {
      if (TGO.S.over || s.turn !== "player") return;
      const x = Math.floor((p.x - s.enemyX) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x < 0 || y < 0 || x > 7 || y > 7) return;
      const cell = s.enemyFleet.board[y][x];
      if (cell.shot) { sfx("bounce"); return; }
      s.shots += 1;
      const res = bbFire(s.enemyFleet, x, y);
      s.playerLast = { x, y, hit: res.hit };
      const px = s.enemyX + x * s.cell + s.cell / 2, py = s.oy + y * s.cell + s.cell / 2;
      if (res.hit) {
        s.hits += 1; add(5);
        if (res.sunk) {
          add(25); float(s, "Sunk! +25", px, py - 22, "#ffe66d");
          fx(s, px, py, "#ffb86b", 18, { max: 210, lifeMax: 0.6 });
          sfx("explode"); shake(6);
        } else {
          float(s, "+5", px, py - 20, "#d6ff64");
          fx(s, px, py, "#ff6b6b", 8, { max: 150, lifeMax: 0.45 });
          sfx("hit");
        }
      } else {
        float(s, "Miss", px, py - 20, "#9fb0c7");
        fx(s, px, py, "#9fb0c7", 4, { max: 80, lifeMax: 0.35 });
        sfx("bounce");
      }
      if (s.enemyFleet.ships.every(sh => sh.sunk)) {
        const bonus = 50 + Math.max(0, 40 - Math.max(0, s.shots - 12) * 2);
        add(bonus);
        win(`You sank the enemy fleet in ${s.shots} shots! +${bonus}`);
        return;
      }
      s.turn = "cpu"; s.cpuTimer = 0.65;
    },
    update(s, dt) {
      if (s.effectT > 0) s.effectT -= dt;
      if (TGO.S.over || s.turn !== "cpu") return;
      s.cpuTimer -= dt;
      if (s.cpuTimer <= 0) bbCpuFire(s);
    },
    draw(s, c) {
      c.fillStyle = "#0a1420"; c.fillRect(0, 0, W, H);
      bbDrawGrid(c, s.playerFleet, s.ox, s.oy, s.cell, true, s);
      bbDrawGrid(c, s.enemyFleet, s.enemyX, s.oy, s.cell, false, s);
      text(c, "Your fleet", s.ox + 176, 72, 15, "#6ee7f2");
      text(c, "Enemy waters", s.enemyX + 176, 72, 15, "#ffb86b");
      const yourLeft = s.playerFleet.ships.filter(sh => !sh.sunk).length;
      const enemyLeft = s.enemyFleet.ships.filter(sh => !sh.sunk).length;
      text(c, `Ships left  You ${yourLeft}/3 · Enemy ${enemyLeft}/3`, W / 2, 504, 15, "#b7c6d8");
      const acc = s.shots ? Math.round(s.hits / s.shots * 100) : 0;
      text(c, s.turn === "player" ? "Your turn — pick a target" : "Computer is aiming...", W / 2, 534, 20, s.turn === "player" ? "#d6ff64" : "#ffb86b");
      text(c, `Shots ${s.shots} · Hits ${s.hits} · Accuracy ${acc}%`, W / 2, 566, 13, "#8fa0b8");
      if (s.playerLast && s.effectT > 0 && s.playerLast.hit) {
        c.strokeStyle = "#d6ff64"; c.lineWidth = 3;
        c.strokeRect(s.enemyX + s.playerLast.x * s.cell + 2, s.oy + s.playerLast.y * s.cell + 2, s.cell - 4, s.cell - 4);
      }
    }
  });
  function bbMakeFleet() {
    const board = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ({ ship: -1, shot: false })));
    const ships = [];
    for (const len of [3, 2, 2]) {
      for (let tries = 0; tries < 400; tries++) {
        const horiz = Math.random() < 0.5;
        const x = ri(0, 8 - (horiz ? len : 1)), y = ri(0, 8 - (horiz ? 1 : len));
        let ok = true;
        for (let k = 0; k < len; k++) {
          const cx = x + (horiz ? k : 0), cy = y + (horiz ? 0 : k);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const cell = board[cy + dy]?.[cx + dx];
            if (cell && cell.ship >= 0) ok = false;
          }
        }
        if (!ok) continue;
        const ship = { len, cells: [], hits: 0, sunk: false };
        const id = ships.length;
        for (let k = 0; k < len; k++) {
          const cx = x + (horiz ? k : 0), cy = y + (horiz ? 0 : k);
          board[cy][cx].ship = id;
          ship.cells.push({ x: cx, y: cy });
        }
        ships.push(ship);
        break;
      }
    }
    // Fallback if placement failed (extremely unlikely): fill remaining ships along rows.
    let need = [3, 2, 2];
    for (let row = 0; row < 8 && ships.length < 3; row++) {
      for (const len of need) {
        if (ships.length >= 3) break;
        let placed = false;
        for (let x = 0; x + len <= 8 && !placed; x++) {
          let ok = true;
          for (let k = 0; k < len; k++) {
            const cell = board[row]?.[x + k];
            if (!cell || cell.ship >= 0) { ok = false; break; }
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const c2 = board[row + dy]?.[x + k + dx];
              if (c2 && c2.ship >= 0) ok = false;
            }
          }
          if (!ok) continue;
          const ship = { len, cells: [], hits: 0, sunk: false };
          const id = ships.length;
          for (let k = 0; k < len; k++) { board[row][x + k].ship = id; ship.cells.push({ x: x + k, y: row }); }
          ships.push(ship); placed = true;
        }
      }
    }
    return { board, ships };
  }
  function bbFire(fleet, x, y) {
    const cell = fleet.board[y][x];
    cell.shot = true;
    if (cell.ship < 0) return { hit: false, sunk: false };
    const ship = fleet.ships[cell.ship];
    ship.hits += 1;
    if (ship.hits >= ship.len) {
      ship.sunk = true;
      ship.cells.forEach(p => { fleet.board[p.y][p.x].sunk = true; });
      return { hit: true, sunk: true, ship };
    }
    return { hit: true, sunk: false, ship };
  }
  function bbValidTarget(s, t) {
    return t.x >= 0 && t.y >= 0 && t.x < 8 && t.y < 8 && !s.playerFleet.board[t.y][t.x].shot;
  }
  function bbAddTargets(s, x, y) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = { x: x + dx, y: y + dy };
      if (!bbValidTarget(s, t)) continue;
      if (s.playerFleet.board[t.y][t.x].sunk) continue;
      if (s.targets.some(o => o.x === t.x && o.y === t.y)) continue;
      s.targets.push(t);
    }
  }
  function bbCpuFire(s) {
    let target = null;
    if (s.mode === "easy" && s.targets.length && Math.random() > 0.35) {
      while (s.targets.length) { const t = s.targets.pop(); if (bbValidTarget(s, t)) { target = t; break; } }
    } else if (s.mode !== "easy") {
      while (s.targets.length) { const t = s.targets.pop(); if (bbValidTarget(s, t) && !s.playerFleet.board[t.y][t.x].sunk) { target = t; break; } }
    }
    if (!target) {
      const open = [];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (!s.playerFleet.board[y][x].shot) open.push({ x, y });
      if (!open.length) { s.turn = "player"; return; }
      let pool = open;
      if (s.mode === "hard") {
        const parity = open.filter(c => (c.x + c.y) % 2 === 0);
        if (parity.length) pool = parity;
      }
      target = pick(pool);
    }
    s.cpuShots += 1;
    const res = bbFire(s.playerFleet, target.x, target.y);
    s.cpuLast = { x: target.x, y: target.y, hit: res.hit };
    const px = s.ox + target.x * s.cell + s.cell / 2, py = s.oy + target.y * s.cell + s.cell / 2;
    if (res.hit) {
      s.cpuHits += 1;
      if (s.mode !== "easy") bbAddTargets(s, target.x, target.y);
      if (res.sunk) {
        s.targets = s.targets.filter(t => !res.ship.cells.some(c => c.x === t.x && c.y === t.y));
        fx(s, px, py, "#ff6b6b", 16, { max: 200, lifeMax: 0.6 });
        float(s, "Ship sunk!", px, py - 22, "#ff8fb3");
        sfx("explode"); shake(7);
      } else {
        fx(s, px, py, "#ffb86b", 7, { max: 140, lifeMax: 0.4 });
        float(s, "Hit", px, py - 20, "#ff8fb3");
        sfx("hurt");
      }
      if (s.playerFleet.ships.every(sh => sh.sunk)) {
        end(`The computer sank your fleet in ${s.cpuShots} shots. You sank ${s.enemyFleet.ships.filter(sh => sh.sunk).length}/3 enemy ships.`);
        return;
      }
    } else {
      float(s, "Miss", px, py - 20, "#9fb0c7");
      fx(s, px, py, "#9fb0c7", 4, { max: 80, lifeMax: 0.35 });
      sfx("bounce");
    }
    s.effectT = 0.4;
    s.turn = "player";
  }
  function bbDrawGrid(c, fleet, ox, oy, cell, own, s) {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const px = ox + x * cell, py = oy + y * cell, d = fleet.board[y][x];
      const isLast = (own ? s.cpuLast : s.playerLast) && (own ? s.cpuLast : s.playerLast).x === x && (own ? s.cpuLast : s.playerLast).y === y;
      c.fillStyle = d.shot ? (d.ship >= 0 ? (d.sunk ? "#7a2b38" : "#5b2630") : "#101b2a") : d.ship >= 0 && own ? (d.sunk ? "#7a2b38" : "#1b4250") : "#15263a";
      c.fillRect(px, py, cell - 2, cell - 2);
      c.strokeStyle = "#28405c"; c.lineWidth = 1; c.strokeRect(px + 0.5, py + 0.5, cell - 3, cell - 3);
      if (isLast) { c.strokeStyle = "#d6ff64"; c.lineWidth = 2; c.strokeRect(px + 2, py + 2, cell - 7, cell - 7); }
      if (d.shot && d.ship >= 0) {
        c.fillStyle = d.sunk ? "#ffb86b" : "#ff6b6b";
        c.beginPath(); c.arc(px + cell / 2 - 1, py + cell / 2 - 1, d.sunk ? 11 : 9, 0, 7); c.fill();
        c.fillStyle = "#ffffff55"; c.beginPath(); c.arc(px + cell / 2 - 4, py + cell / 2 - 4, 3, 0, 7); c.fill();
      } else if (d.shot) {
        c.fillStyle = "#c7d4e6"; c.beginPath(); c.arc(px + cell / 2 - 1, py + cell / 2 - 1, 4, 0, 7); c.fill();
      } else if (own && d.ship >= 0) {
        c.fillStyle = "#6ee7f2"; roundRect(c, px + 8, py + 8, cell - 18, cell - 18, 6); c.fill();
        c.fillStyle = "#ffffff44"; c.fillRect(px + 12, py + 12, cell - 26, 4);
      }
    }
  }

  /* ============================================================
     5. Checkers
     ============================================================ */
  TGO.def({
    id: "checkers", title: "Checkers Classic", genres: ["strategy", "puzzle", "multiplayer"],
    controls: "Click a red piece, then click a highlighted square to move. Captures are mandatory and chain jumps continue automatically. Reach the far row to crown a king.",
    tutorial: [
      "Red moves first and moves up the board. Dark moves down.",
      "If a capture is available for any piece, you must take it. Jump again if another capture is open.",
      "Kings move and capture in every diagonal direction.",
      "Play the computer on Easy, Normal or Hard, or play locally with a friend on 2 Players."
    ],
    modes: [
      { id: "easy", label: "Easy CPU", desc: "A casual computer that often misses best captures." },
      { id: "normal", label: "Normal CPU", desc: "A solid computer that looks two moves ahead." },
      { id: "hard", label: "Hard CPU", desc: "A strong computer that looks four moves ahead. One mistake can lose." },
      { id: "2p", label: "2 Players", desc: "Local multiplayer. Red and Dark take turns on this device." }
    ],
    init(s, mode) {
      s.mode = ["easy", "normal", "hard", "2p"].includes(mode) ? mode : "normal";
      s.cell = 66; s.ox = (W - 8 * 66) / 2; s.oy = 42;
      s.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      for (let y = 0; y < 3; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2 === 1) s.board[y][x] = { who: 2, king: false };
      for (let y = 5; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2 === 1) s.board[y][x] = { who: 1, king: false };
      s.turn = 1; s.sel = null; s.moves = []; s.chain = null;
      s.cpuTimer = 0; s.lastMove = null; s.moveCount = 0; s.flashT = 0;
      s.captured = { 1: 0, 2: 0 };
    },
    down(s, p) {
      if (TGO.S.over) return;
      const current = s.turn;
      if (s.mode !== "2p" && current !== 1) return;
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x < 0 || y < 0 || x > 7 || y > 7) return;
      const target = s.moves.find(m => m.x === x && m.y === y);
      if (target) { checkersPlayerMove(s, target); return; }
      if (s.chain) { sfx("bounce"); return; }
      const piece = s.board[y][x];
      if (piece && piece.who === current) {
        const options = checkersMovesFor(s.board, x, y);
        const anyJump = checkersHasJump(s.board, current);
        if (anyJump && !options.some(m => m.jump)) {
          s.sel = { x, y }; s.moves = [];
          float(s, "Capture is mandatory", W / 2, 24, "#ff8fb3");
          sfx("bounce");
          return;
        }
        s.sel = { x, y }; s.moves = options;
        sfx("select");
      } else {
        s.sel = null; s.moves = [];
      }
    },
    update(s, dt) {
      if (s.flashT > 0) s.flashT -= dt;
      if (TGO.S.over) return;
      if (s.mode !== "2p" && s.turn === 2) {
        s.cpuTimer -= dt;
        if (s.cpuTimer <= 0) checkersCpuAct(s);
      }
    },
    draw(s, c) {
      c.fillStyle = "#0c121a"; c.fillRect(0, 0, W, H);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const px = s.ox + x * s.cell, py = s.oy + y * s.cell;
        c.fillStyle = (x + y) % 2 ? "#2a3548" : "#151e2c"; c.fillRect(px, py, s.cell, s.cell);
        if (s.lastMove && ((s.lastMove.from.x === x && s.lastMove.from.y === y) || (s.lastMove.to.x === x && s.lastMove.to.y === y))) {
          c.fillStyle = "#ffe66d18"; c.fillRect(px, py, s.cell, s.cell);
        }
        if (s.sel && s.sel.x === x && s.sel.y === y) { c.strokeStyle = "#d6ff64"; c.lineWidth = 4; c.strokeRect(px + 3, py + 3, s.cell - 6, s.cell - 6); }
        if (s.moves.some(m => m.x === x && m.y === y)) {
          const m = s.moves.find(mm => mm.x === x && mm.y === y);
          c.fillStyle = m.jump ? "#ffb86b66" : "#d6ff6455";
          c.beginPath(); c.arc(px + s.cell / 2, py + s.cell / 2, m.jump ? 20 : 16, 0, 7); c.fill();
        }
        const p = s.board[y][x];
        if (p) {
          c.fillStyle = p.who === 1 ? "#ff6b6b" : "#44536b"; c.beginPath(); c.arc(px + 33, py + 35, 23, 0, 7); c.fill();
          c.fillStyle = p.who === 1 ? "#ffb1b1" : "#8b9bb5"; c.beginPath(); c.arc(px + 27, py + 28, 8, 0, 7); c.fill();
          if (p.king) {
            c.fillStyle = "#ffe66d"; c.font = "20px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
            c.fillText("♛", px + 33, py + 37);
          }
        }
      }
      let status;
      if (s.mode === "2p") status = s.turn === 1 ? "Red's turn" : "Dark's turn";
      else status = s.turn === 1 ? "Your turn — move red" : "Computer is thinking...";
      text(c, status, 20, 22, 14, s.turn === 1 || s.mode === "2p" ? "#d6ff64" : "#ffb86b", "left");
      text(c, `Red captured ${s.captured[1]} · Dark captured ${s.captured[2]}`, W - 20, 22, 13, "#8fa0b8", "right");
      if (s.chain) text(c, "Chain jump — keep jumping!", W / 2, 22, 13, "#ffb86b");
    }
  });
  function checkersClone(board) { return board.map(row => row.map(p => (p ? { who: p.who, king: p.king } : null))); }
  function checkersOther(who) { return who === 1 ? 2 : 1; }
  function checkersMovesFor(board, x, y) {
    const p = board[y][x]; if (!p) return [];
    const dirs = p.king ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : p.who === 1 ? [[-1, -1], [1, -1]] : [[-1, 1], [1, 1]];
    const moves = [];
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < 8 && ny < 8 && !board[ny][nx]) moves.push({ x: nx, y: ny, jump: null });
      const jx = x + dx * 2, jy = y + dy * 2;
      if (jx >= 0 && jy >= 0 && jx < 8 && jy < 8 && board[ny]?.[nx] && board[ny][nx].who !== p.who && !board[jy][jx]) moves.push({ x: jx, y: jy, jump: { x: nx, y: ny } });
    }
    const jumps = moves.filter(m => m.jump);
    return jumps.length ? jumps : moves;
  }
  function checkersHasJump(board, who) {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const p = board[y][x];
      if (p && p.who === who && checkersMovesFor(board, x, y).some(m => m.jump)) return true;
    }
    return false;
  }
  function checkersAllMoves(board, who, chain) {
    if (chain) return checkersMovesFor(board, chain.x, chain.y).filter(m => m.jump).map(m => ({ from: { x: chain.x, y: chain.y }, to: m, jump: m.jump }));
    const moves = [], jumps = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const p = board[y][x];
      if (!p || p.who !== who) continue;
      for (const m of checkersMovesFor(board, x, y)) {
        const entry = { from: { x, y }, to: m, jump: m.jump };
        moves.push(entry);
        if (m.jump) jumps.push(entry);
      }
    }
    return jumps.length ? jumps : moves;
  }
  function checkersApplyMove(board, from, to) {
    const p = board[from.y][from.x];
    board[from.y][from.x] = null;
    if (to.jump) board[to.jump.y][to.jump.x] = null;
    let promoted = false;
    if (p.who === 1 && to.y === 0 && !p.king) { p.king = true; promoted = true; }
    if (p.who === 2 && to.y === 7 && !p.king) { p.king = true; promoted = true; }
    board[to.y][to.x] = p;
    let more = false;
    if (to.jump) {
      const further = checkersMovesFor(board, to.x, to.y);
      more = further.some(m => m.jump);
    }
    return { promoted, more };
  }
  function checkersEval(board, root) {
    let score = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const p = board[y][x];
      if (!p) continue;
      let v = p.king ? 175 : 100;
      if (!p.king) v += p.who === 1 ? (7 - y) * 4 : y * 4;
      if (x >= 2 && x <= 5) v += 2;
      score += p.who === root ? v : -v;
    }
    return score;
  }
  function checkersSearch(board, depth, alpha, beta, turn, root, chain, deadline) {
    const moves = checkersAllMoves(board, turn, chain);
    const maxing = turn === root;
    if (!moves.length) return maxing ? -100000 - depth : 100000 + depth;
    if (depth <= 0 || Date.now() > deadline) return checkersEval(board, root);
    let best = maxing ? -Infinity : Infinity;
    for (const mv of moves) {
      const nb = checkersClone(board);
      const res = checkersApplyMove(nb, mv.from, mv.to);
      const value = res.more
        ? checkersSearch(nb, depth - 1, alpha, beta, turn, root, { x: mv.to.x, y: mv.to.y }, deadline)
        : checkersSearch(nb, depth - 1, alpha, beta, checkersOther(turn), root, null, deadline);
      if (maxing) { best = Math.max(best, value); alpha = Math.max(alpha, best); }
      else { best = Math.min(best, value); beta = Math.min(beta, best); }
      if (beta <= alpha) break;
    }
    return best;
  }
  function checkersChooseCpu(s) {
    const moves = checkersAllMoves(s.board, 2, s.chain);
    if (!moves.length) return null;
    if (s.mode === "easy") {
      const jumps = moves.filter(m => m.jump);
      return jumps.length && Math.random() < 0.6 ? pick(jumps) : pick(moves);
    }
    const depth = s.mode === "hard" ? 4 : 2;
    const deadline = Date.now() + (s.mode === "hard" ? 700 : 300);
    const shuffled = moves.slice().sort(() => Math.random() - 0.5);
    const ordered = shuffled.filter(m => m.jump).concat(shuffled.filter(m => !m.jump));
    let bestScore = -Infinity, bestMoves = [];
    for (const mv of ordered) {
      const nb = checkersClone(s.board);
      const res = checkersApplyMove(nb, mv.from, mv.to);
      const value = res.more
        ? checkersSearch(nb, depth, -Infinity, Infinity, 2, 2, { x: mv.to.x, y: mv.to.y }, deadline)
        : checkersSearch(nb, depth, -Infinity, Infinity, 1, 2, null, deadline);
      if (value > bestScore) { bestScore = value; bestMoves = [mv]; }
      else if (value === bestScore) bestMoves.push(mv);
    }
    return pick(bestMoves);
  }
  function checkersEndGame(s, winner) {
    if (TGO.S.over) return;
    const remaining = s.board.flat().filter(p => p && p.who === winner).length;
    if (s.mode === "2p") {
      add(40);
      win(`${winner === 1 ? "Red" : "Dark"} wins the match!`);
      return;
    }
    if (winner === 1) {
      const bonus = 80 + remaining * 5;
      add(bonus);
      win(`You win! ${remaining} piece${remaining === 1 ? "" : "s"} left. +${bonus} bonus.`);
    } else {
      end(`The computer wins this round. You captured ${s.captured[1]} piece${s.captured[1] === 1 ? "" : "s"}.`);
    }
  }
  function checkersAfterMove(s, mover, res, from, to, wasJump) {
    s.lastMove = { from, to };
    s.moveCount += 1;
    if (wasJump) {
      s.captured[mover] += 1;
      const cx = s.ox + to.x * s.cell + s.cell / 2, cy = s.oy + to.y * s.cell + s.cell / 2;
      fx(s, cx, cy, mover === 1 ? "#ff6b6b" : "#8b9bb5", 12, { max: 180, lifeMax: 0.5 });
    }
    if (res.promoted) {
      sfx("power");
      float(s, "King!", s.ox + to.x * s.cell + 33, s.oy + to.y * s.cell + 10, "#ffe66d");
    }
    if (s.mode !== "2p" && mover === 1) {
      let pts = wasJump ? 15 : 2;
      if (res.promoted) pts += 25;
      add(pts);
      if (wasJump) float(s, `+${pts}`, s.ox + to.x * s.cell + 33, s.oy + to.y * s.cell - 4, "#d6ff64");
    } else if (s.mode === "2p" && wasJump) {
      add(10);
    }
    sfx(wasJump ? "hit" : "move", wasJump ? 2 : 0);
    if (res.more) {
      s.chain = { x: to.x, y: to.y };
      s.sel = { x: to.x, y: to.y };
      s.moves = checkersMovesFor(s.board, to.x, to.y).filter(m => m.jump);
      if (s.mode !== "2p" && mover === 2) s.cpuTimer = 0.42;
      return;
    }
    s.chain = null; s.sel = null; s.moves = [];
    const next = checkersOther(mover);
    const nextMoves = checkersAllMoves(s.board, next, null);
    if (!nextMoves.length) { checkersEndGame(s, mover); return; }
    s.turn = next;
    if (s.mode !== "2p" && next === 2) s.cpuTimer = 0.5;
  }
  function checkersPlayerMove(s, target) {
    const from = s.sel;
    if (!from) return;
    const mover = s.board[from.y][from.x]?.who;
    if (!mover) return;
    const wasJump = !!target.jump;
    const res = checkersApplyMove(s.board, from, target);
    checkersAfterMove(s, mover, res, { x: from.x, y: from.y }, { x: target.x, y: target.y }, wasJump);
  }
  function checkersCpuAct(s) {
    if (TGO.S.over || s.turn !== 2) return;
    const mv = checkersChooseCpu(s);
    if (!mv) { checkersEndGame(s, 1); return; }
    const wasJump = !!mv.jump;
    const res = checkersApplyMove(s.board, mv.from, mv.to);
    if (wasJump) {
      const cx = s.ox + mv.to.x * s.cell + s.cell / 2, cy = s.oy + mv.to.y * s.cell + s.cell / 2;
      fx(s, cx, cy, "#8b9bb5", 10, { max: 160, lifeMax: 0.45 });
      shake(3);
    }
    if (s.mode === "2p") { /* not used */ }
    s.lastMove = { from: mv.from, to: mv.to };
    s.moveCount += 1;
    s.captured[2] += wasJump ? 1 : 0;
    if (res.promoted) { sfx("power"); float(s, "CPU king!", s.ox + mv.to.x * s.cell + 33, s.oy + mv.to.y * s.cell - 6, "#ff8fb3"); }
    sfx(wasJump ? "hurt" : "move", wasJump ? 2 : 0);
    if (res.more) {
      s.chain = { x: mv.to.x, y: mv.to.y };
      s.cpuTimer = 0.42;
      return;
    }
    s.chain = null;
    const nextMoves = checkersAllMoves(s.board, 1, null);
    if (!nextMoves.length) { checkersEndGame(s, 2); return; }
    s.turn = 1; s.sel = null; s.moves = [];
  }
})();
