/* Original TurboGames Arcade — extra puzzle, action, sports and racing games. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, hit, roundRect, text, key, add, end, win, sfx, fx, float, shake, load, save } = TGO;

  // 1. Sokoban Warehouse
  TGO.def({
    id: "sokoban", title: "Sokoban Warehouse", genres: ["puzzle", "strategy"],
    controls: "Arrow keys, WASD, or the on-screen pad move the player. Push every crate onto a target. Z or UNDO steps back.",
    tutorial: [
      "Push crates by walking into them. You can only push, never pull.",
      "A crate on a lit target turns green. Fill every target to finish the floor.",
      "Moves mode gives a move limit. Time mode gives a timer for each floor.",
      "Z or the UNDO button reverses your last move (not in Moves mode)."
    ],
    touch: { dpad: true, actions: [{ key: "z", label: "UNDO" }] },
    modes: [
      { id: "classic", label: "Classic", desc: "Seven floors. Take your time and undo freely." },
      { id: "moves", label: "Moves", desc: "Finish each floor within a move limit. No undo." },
      { id: "time", label: "Time Attack", desc: "Each floor has a countdown timer." }
    ],
    init(s, mode) {
      s.mode = mode || "classic";
      s.level = 0; s.moves = 0; s.totalMoves = 0; s.banner = ""; s.bannerT = 0;
      s.levels = [
        { par: 12, rows: ["#########", "# . . . #", "#       #", "# $ $ $ #", "#       #", "#   @   #", "#       #", "#########"] },
        { par: 22, rows: ["##########", "#   #    #", "# . # .  #", "# $   $  #", "#   @    #", "# .  $   #", "#        #", "##########"] },
        { par: 20, rows: ["#########", "#   #   #", "# . # . #", "#  $ $  #", "#   @   #", "#  $ $  #", "# .   . #", "#########"] },
        { par: 20, rows: ["##########", "#  .  .  #", "#  $  $  #", "#   @    #", "#  $  $  #", "#  .  .  #", "#        #", "##########"] },
        { par: 10, rows: ["##########", "#        #", "#  . .   #", "#  $ $   #", "#   @    #", "#        #", "#        #", "##########"] },
        { par: 16, rows: ["##########", "#  . .   #", "#  $ $   #", "#   @    #", "#  $     #", "#        #", "#  .     #", "##########"] },
        { par: 12, rows: ["#########", "#       #", "#  ...  #", "#  $$$  #", "#   @   #", "#       #", "#       #", "#########"] }
      ];
      loadSokoban(s);
    },
    key(s, k, down, repeat) {
      if (!down || repeat || s.finished) return;
      if (k === "z" || k === "backspace") { undoSokoban(s); return; }
      const d = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] }[k];
      if (!d) return;
      const nx = s.px + d[0], ny = s.py + d[1];
      if (s.rows[ny]?.[nx] === "#" || s.rows[ny]?.[nx] === undefined) return;
      const box = s.crates.find(c => c.x === nx && c.y === ny);
      if (box) {
        const bx = nx + d[0], by = ny + d[1];
        if (s.rows[by]?.[bx] === "#" || s.rows[by]?.[bx] === undefined || s.crates.some(c => c.x === bx && c.y === by)) { sfx("bounce"); return; }
        if (s.mode !== "moves") s.undo.push({ px: s.px, py: s.py, crates: s.crates.map(c => ({ x: c.x, y: c.y })), moves: s.moves });
        const wasOn = s.targets.some(t => t.x === nx && t.y === ny);
        box.x = bx; box.y = by;
        const nowOn = s.targets.some(t => t.x === bx && t.y === by);
        if (nowOn && !wasOn) { sfx("coin"); fx(s, (bx + 0.5) * s.cell + s.ox, (by + 0.5) * s.cell + s.oy, "#d6ff64", 8); }
        else sfx("hit");
      } else {
        if (s.mode !== "moves") s.undo.push({ px: s.px, py: s.py, crates: s.crates.map(c => ({ x: c.x, y: c.y })), moves: s.moves });
        sfx("move");
      }
      s.px = nx; s.py = ny; s.moves++; s.totalMoves++;
      if (s.mode === "moves" && s.moves > s.moveLimit && !s.finished) {
        s.finished = true; sfx("lose"); end(`Out of moves on floor ${s.level + 1}. Limit was ${s.moveLimit}.`); return;
      }
      if (s.crates.every(c => s.targets.some(t => t.x === c.x && t.y === c.y))) completeSokoban(s);
    },
    update(s, dt) {
      if (s.bannerT > 0) s.bannerT -= dt;
      if (s.finished) return;
      if (s.mode === "time") {
        s.levelTime -= dt;
        if (s.levelTime <= 0) { s.finished = true; sfx("lose"); end(`Time up on floor ${s.level + 1}.`); }
      }
    },
    draw(s, c) {
      c.fillStyle = "#09111b"; c.fillRect(0, 0, W, H);
      const grid = s.rows; const rows = grid.length, cols = grid[0].length, cell = s.cell;
      const ox = s.ox, oy = s.oy;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const wall = grid[y][x] === "#";
        c.fillStyle = wall ? "#2c3e57" : "#111c2a";
        c.fillRect(ox + x * cell, oy + y * cell, cell - 1, cell - 1);
        if (wall) { c.fillStyle = "#3c5373"; c.fillRect(ox + x * cell + 3, oy + y * cell + 3, cell - 7, 5); }
      }
      for (const t of s.targets) {
        const x = ox + t.x * cell + cell / 2, y = oy + t.y * cell + cell / 2;
        c.strokeStyle = "#8cff98"; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 11, 0, 7); c.stroke();
        c.fillStyle = "#8cff9844"; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill();
      }
      for (const b of s.crates) {
        const x = ox + b.x * cell + 7, y = oy + b.y * cell + 7, w = cell - 15;
        const on = s.targets.some(t => t.x === b.x && t.y === b.y);
        c.fillStyle = on ? "#8fae52" : "#b77b45"; roundRect(c, x, y, w, w, 8); c.fill();
        c.strokeStyle = on ? "#d6ff64" : "#6f4422"; c.lineWidth = 4; roundRect(c, x + 3, y + 3, w - 6, w - 6, 6); c.stroke();
        c.beginPath(); c.moveTo(x + 7, y + 7); c.lineTo(x + w - 7, y + w - 7); c.moveTo(x + w - 7, y + 7); c.lineTo(x + 7, y + w - 7); c.stroke();
        if (on) { c.fillStyle = "#ffe66d"; c.fillRect(x + w / 2 - 6, y + w / 2 - 6, 12, 12); }
      }
      const px = ox + s.px * cell + cell / 2, py = oy + s.py * cell + cell / 2;
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(px, py, cell * 0.3, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(px - 6, py - 4, 3, 0, 7); c.arc(px + 6, py - 4, 3, 0, 7); c.fill();
      const done = s.crates.filter(cr => s.targets.some(t => t.x === cr.x && t.y === cr.y)).length;
      text(c, `Floor ${s.level + 1}/${s.levels.length} · Moves ${s.moves} · Crates ${done}/${s.targets.length}`, W / 2, 26, 16, "#d6ff64");
      if (s.mode === "time") text(c, `Time ${Math.max(0, Math.ceil(s.levelTime))}s`, W - 22, 26, 15, s.levelTime < 15 ? "#ff6b6b" : "#f4f7fb", "right");
      if (s.mode === "moves") text(c, `Limit ${s.moveLimit}`, W - 22, 26, 15, "#f4f7fb", "right");
      if (s.mode === "classic" && s.undo.length) text(c, `Undo ×${s.undo.length}`, 22, 26, 13, "#8fa0b8", "left");
      if (s.bannerT > 0) text(c, s.banner, W / 2, 560, 24, "#d6ff64");
      text(c, `Par ${s.par}`, 22, H - 18, 13, "#6f8199", "left");
    }
  });
  function loadSokoban(s) {
    const lvl = s.levels[s.level];
    s.rows = lvl.rows; s.par = lvl.par;
    s.crates = []; s.targets = []; s.undo = [];
    for (let y = 0; y < s.rows.length; y++) for (let x = 0; x < s.rows[y].length; x++) {
      const ch = s.rows[y][x];
      if (ch === "$") s.crates.push({ x, y });
      if (ch === ".") s.targets.push({ x, y });
      if (ch === "@") { s.px = x; s.py = y; }
    }
    const cols = s.rows[0].length, rows = s.rows.length;
    s.cell = Math.min(68, Math.floor((W - 60) / cols), Math.floor((H - 130) / rows));
    s.ox = (W - cols * s.cell) / 2; s.oy = (H - rows * s.cell) / 2 + 14;
    if (s.mode === "time") s.levelTime = Math.max(32, 95 - s.level * 8);
    if (s.mode === "moves") s.moveLimit = lvl.par + 14;
    s.moves = 0;
  }
  function undoSokoban(s) {
    if (s.mode === "moves") { sfx("bounce"); return; }
    const snap = s.undo.pop();
    if (!snap) return;
    s.px = snap.px; s.py = snap.py; s.crates = snap.crates; s.moves = snap.moves;
    sfx("select");
  }
  function completeSokoban(s) {
    const par = s.levels[s.level].par;
    const pts = 100 + Math.max(0, (par + 12 - s.moves) * 5);
    add(pts);
    s.banner = `Floor cleared! +${pts}`; s.bannerT = 1.4;
    sfx("score"); fx(s, W / 2, H / 2, "#d6ff64", 20, { max: 280 });
    if (s.level + 1 < s.levels.length) { s.level++; loadSokoban(s); }
    else {
      s.finished = true;
      add(100 + Math.max(0, 200 - s.totalMoves));
      win(`Warehouse complete! ${s.totalMoves} total moves.`);
    }
  }

  // 2. Sliding Fifteen
  TGO.def({
    id: "sliding-fifteen", title: "Sliding Fifteen", genres: ["puzzle"],
    controls: "Click or tap a tile next to the empty space, or use arrow keys. Put the numbers in order with the blank at the end.",
    tutorial: [
      "Arrows move the tile next to the blank into the blank space.",
      "Start with the top row. Then finish row by row.",
      "Fewer moves earn a higher score. Your best move count is saved for each size."
    ],
    modes: [
      { id: "3x3", label: "3×3 Warm-up", desc: "Eight tiles. A quick puzzle." },
      { id: "4x4", label: "4×4 Classic", desc: "Fifteen tiles. The original challenge." },
      { id: "5x5", label: "5×5 Expert", desc: "Twenty-four tiles. Big and tough." }
    ],
    init(s, mode) {
      s.mode = mode || "4x4";
      s.n = s.mode === "3x3" ? 3 : s.mode === "5x5" ? 5 : 4;
      const n = s.n;
      s.tiles = Array.from({ length: n * n }, (_, i) => (i + 1) % (n * n));
      s.moves = 0; s.solved = false; s.time = 0;
      const blank = () => s.tiles.indexOf(0);
      let last = -1;
      for (let i = 0; i < 140 * n; i++) {
        const b = blank(), r = Math.floor(b / n), c = b % n, opts = [];
        if (r > 0) opts.push(b - n); if (r < n - 1) opts.push(b + n); if (c > 0) opts.push(b - 1); if (c < n - 1) opts.push(b + 1);
        const choices = opts.filter(o => o !== last);
        const target = choices[ri(0, choices.length - 1)];
        swapTiles(s, b, target); last = b;
      }
      if (isSolved(s)) swapTiles(s, blank(), blank() + (blank() % n === 0 ? 1 : -1));
      s.bestMoves = load("best-" + s.mode, 0);
      s.cell = n === 3 ? 148 : n === 4 ? 112 : 86; s.gap = 8;
      s.ox = (W - (n * s.cell + (n - 1) * s.gap)) / 2; s.oy = n === 3 ? 100 : 70;
    },
    key(s, k, down, repeat) {
      if (!down || repeat || s.solved) return;
      const n = s.n, b = s.tiles.indexOf(0), r = Math.floor(b / n), c = b % n;
      let t;
      if (k === "arrowup" || k === "w") { if (r === n - 1) return; t = b + n; }
      else if (k === "arrowdown" || k === "s") { if (r === 0) return; t = b - n; }
      else if (k === "arrowleft" || k === "a") { if (c === n - 1) return; t = b + 1; }
      else if (k === "arrowright" || k === "d") { if (c === 0) return; t = b - 1; }
      else return;
      swapTiles(s, b, t); s.moves++; sfx("move"); checkSolved(s);
    },
    down(s, p) {
      if (s.solved) return;
      const n = s.n;
      const c = Math.floor((p.x - s.ox) / (s.cell + s.gap)), r = Math.floor((p.y - s.oy) / (s.cell + s.gap));
      if (c < 0 || c >= n || r < 0 || r >= n) return;
      const px = s.ox + c * (s.cell + s.gap), py = s.oy + r * (s.cell + s.gap);
      if (p.x > px + s.cell || p.y > py + s.cell) return;
      const t = r * n + c, b = s.tiles.indexOf(0), br = Math.floor(b / n), bc = b % n;
      if (Math.abs(t - b) === n || (Math.abs(t - b) === 1 && r === br)) {
        swapTiles(s, b, t); s.moves++; sfx("move");
        fx(s, s.ox + c * (s.cell + s.gap) + s.cell / 2, py + s.cell / 2, "#6ee7f2", 4, { max: 90, lifeMax: 0.3 });
        checkSolved(s);
      }
    },
    update(s, dt) { if (!s.solved) s.time += dt; },
    draw(s, c) {
      c.fillStyle = "#0c1624"; c.fillRect(0, 0, W, H);
      const n = s.n, cell = s.cell, gap = s.gap, ox = s.ox, oy = s.oy;
      const boardW = n * cell + (n - 1) * gap;
      c.fillStyle = "#111d2e"; roundRect(c, ox - 10, oy - 10, boardW + 20, boardW + 20, 16); c.fill();
      for (let i = 0; i < n * n; i++) {
        if (!s.tiles[i]) continue;
        const r = Math.floor(i / n), col = i % n, x = ox + col * (cell + gap), y = oy + r * (cell + gap);
        const correct = s.tiles[i] === ((i + 1) % (n * n));
        const g = c.createLinearGradient(x, y, x, y + cell);
        g.addColorStop(0, correct ? "#2e9f9f" : "#2e6fbf"); g.addColorStop(1, correct ? "#1a5d62" : "#1a3d78");
        c.fillStyle = g; roundRect(c, x, y, cell, cell, 14); c.fill();
        c.strokeStyle = correct ? "#8cffc244" : "#ffffff30"; c.lineWidth = 2; roundRect(c, x + 3, y + 3, cell - 6, cell - 6, 11); c.stroke();
        text(c, s.tiles[i], x + cell / 2, y + cell / 2 + 2, Math.round(cell * 0.4), "#f4f7fb", "center", 800);
      }
      text(c, s.solved ? "Solved!" : `Moves ${s.moves} · Time ${Math.round(s.time)}s`, W / 2, 32, 17, s.solved ? "#d6ff64" : "#8fa0b8");
      text(c, `Best ${s.bestMoves || "—"} moves`, W - 24, 32, 14, "#6ee7f2", "right");
      text(c, s.mode.replace("x", "×"), 24, 32, 14, "#6f8199", "left");
    }
  });
  function swapTiles(s, a, b) { const v = s.tiles[a]; s.tiles[a] = s.tiles[b]; s.tiles[b] = v; }
  function isSolved(s) { return s.tiles.every((v, i) => v === (i + 1) % (s.n * s.n)); }
  function checkSolved(s) {
    if (!isSolved(s)) return;
    s.solved = true;
    const pts = Math.max(40, 800 - s.moves * 4);
    add(pts);
    if (!s.bestMoves || s.moves < s.bestMoves) { s.bestMoves = s.moves; save("best-" + s.mode, s.moves); }
    sfx("coin"); fx(s, W / 2, H / 2, "#d6ff64", 30, { max: 300 }); shake(4);
    win(`Solved ${s.mode.replace("x", "×")} in ${s.moves} moves! +${pts} points.`);
  }

  // 3. Code Breaker (Mastermind)
  TGO.def({
    id: "code-breaker", title: "Code Breaker", genres: ["puzzle", "strategy"],
    controls: "Click a colour or press 1-6 to add a pebble. Enter or Submit checks the guess. Backspace or Clear removes one pebble.",
    tutorial: [
      "A solid white dot means the right colour in the right place.",
      "A hollow white dot means the right colour in the wrong place.",
      "Crack the secret code before your attempts run out.",
      "Expert mode adds two extra colours. Blitz mode gives you fewer tries."
    ],
    modes: [
      { id: "classic", label: "Classic", desc: "Four colours, ten attempts." },
      { id: "expert", label: "Expert", desc: "Six colours, ten attempts." },
      { id: "blitz", label: "Blitz", desc: "Four colours, eight attempts." }
    ],
    init(s, mode) {
      s.mode = mode || "classic";
      s.paletteLen = s.mode === "expert" ? 6 : 4;
      s.attempts = s.mode === "blitz" ? 8 : 10;
      s.colors = ["#ff6b6b", "#6ee7f2", "#ffe66d", "#8cff98", "#c792ff", "#ffb86b"];
      s.secret = Array.from({ length: 4 }, () => ri(0, s.paletteLen - 1));
      s.current = []; s.history = []; s.done = false;
    },
    key(s, k, down, repeat) {
      if (!down || repeat || s.done) return;
      if (/^[1-6]$/.test(k)) { if (Number(k) <= s.paletteLen && s.current.length < 4) { s.current.push(Number(k) - 1); sfx("tick"); } return; }
      if (k === "backspace" || k === "z") { s.current.pop(); sfx("click"); return; }
      if (k === "enter") submitGuess(s);
    },
    down(s, p) {
      if (s.done) return;
      for (let i = 0; i < s.paletteLen; i++) {
        const x = 130 + i * 68;
        if (Math.hypot(p.x - x, p.y - 520) < 28) { if (s.current.length < 4) { s.current.push(i); sfx("tick"); } return; }
      }
      if (p.x > 560 && p.x < 660 && p.y > 490 && p.y < 550) { s.current.pop(); sfx("click"); return; }
      if (p.x > 680 && p.x < 910 && p.y > 490 && p.y < 550) submitGuess(s);
    },
    update() {},
    draw(s, c) {
      c.fillStyle = "#0d1420"; c.fillRect(0, 0, W, H);
      text(c, "Break the four-colour code", W / 2, 28, 21, "#d6ff64");
      text(c, `Attempts left: ${s.attempts - s.history.length}`, W / 2, 54, 13, "#8fa0b8");
      const rowH = s.attempts > 8 ? 31 : 34;
      const y0 = 78;
      for (let row = 0; row < s.attempts; row++) {
        const y = y0 + row * rowH;
        if (y > 460) break;
        c.fillStyle = row % 2 ? "#ffffff06" : "#ffffff0c"; roundRect(c, 180, y - 15, 600, rowH - 3, 8); c.fill();
        const g = s.history[row];
        for (let i = 0; i < 4; i++) {
          const x = 240 + i * 44;
          c.fillStyle = g ? s.colors[g.guess[i]] : "#1c2838";
          c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill();
        }
        if (g) {
          for (let i = 0; i < g.black; i++) { c.fillStyle = "#f4f7fb"; c.beginPath(); c.arc(470 + i * 19, y, 6, 0, 7); c.fill(); }
          for (let i = 0; i < g.white; i++) { c.strokeStyle = "#f4f7fb"; c.lineWidth = 2; c.beginPath(); c.arc(470 + (g.black + i) * 19, y, 5, 0, 7); c.stroke(); }
        }
      }
      const curY = y0 + s.history.length * rowH;
      if (s.history.length < s.attempts) {
        for (let i = 0; i < 4; i++) {
          const x = 240 + i * 44;
          c.fillStyle = i < s.current.length ? s.colors[s.current[i]] : "#1c2838";
          c.beginPath(); c.arc(x, curY, 11, 0, 7); c.fill();
        }
      }
      for (let i = 0; i < s.paletteLen; i++) {
        const x = 130 + i * 68;
        c.fillStyle = s.colors[i]; c.beginPath(); c.arc(x, 520, 25, 0, 7); c.fill();
        c.strokeStyle = "#ffffff30"; c.lineWidth = 2; c.stroke();
        text(c, i + 1, x, 566, 12, "#8fa0b8");
      }
      c.fillStyle = "#2a3a50"; roundRect(c, 560, 490, 100, 60, 12); c.fill();
      text(c, "Clear", 610, 520, 15, "#f4f7fb");
      c.fillStyle = "#d6ff64"; roundRect(c, 680, 490, 230, 60, 12); c.fill();
      text(c, "Submit", 795, 520, 15, "#0b1018", "center", 800);
    }
  });
  function submitGuess(s) {
    if (s.done || s.current.length !== 4) { if (!s.done) sfx("bounce"); return; }
    const black = s.current.filter((v, i) => v === s.secret[i]).length;
    let white = 0;
    const secretLeft = s.secret.slice(), guessLeft = [];
    for (let i = 0; i < 4; i++) if (s.current[i] === s.secret[i]) secretLeft[i] = -1; else guessLeft.push(s.current[i]);
    for (const col of guessLeft) { const at = secretLeft.indexOf(col); if (at >= 0) { white++; secretLeft[at] = -1; } }
    s.history.push({ guess: s.current.slice(), black, white });
    s.current = [];
    if (black === 4) {
      s.done = true;
      const pts = 100 + (s.attempts - s.history.length) * 15;
      add(pts);
      sfx("win"); fx(s, W / 2, 250, "#d6ff64", 36, { max: 320 }); shake(6);
      win(`Code cracked in ${s.history.length} guesses! +${pts} points.`);
    } else if (s.history.length >= s.attempts) {
      s.done = true; sfx("lose");
      end(`Out of tries. The code was ${s.secret.map(i => i + 1).join("-")}.`);
    } else {
      sfx(black + white > 0 ? "hit" : "bounce");
      float(s, black + white === 0 ? "No match" : `${black} in place · ${white} misplaced`, W / 2, 470, black + white === 0 ? "#ff6b6b" : "#8fa0b8");
    }
  }

  // 4. Peg Solitaire
  TGO.def({
    id: "peg-solitaire", title: "Peg Solitaire", genres: ["puzzle"],
    controls: "Click a peg, then click a highlighted hole two spaces away. Z or UNDO steps back. Leave one peg to win.",
    tutorial: [
      "Jump a peg over a neighbour into an empty hole. The jumped peg is removed.",
      "Pick a board layout. Each board has its own best jump record.",
      "Finish with one peg to win. With no legal jumps left, the run ends."
    ],
    modes: [
      { id: "cross", label: "English Cross", desc: "Classic 33-hole cross board." },
      { id: "small", label: "Small Square", desc: "A faster 5×5 board with 13 holes." },
      { id: "european", label: "European", desc: "Full 7×7 board with 49 holes. Long game." }
    ],
    touch: { dpad: false, actions: [{ key: "z", label: "UNDO" }] },
    init(s, mode) {
      s.mode = mode || "cross";
      s.n = s.mode === "small" ? 5 : 7;
      s.valid = s.mode === "small"
        ? (r, c) => (r >= 1 && r <= 3) || (c >= 1 && c <= 3)
        : s.mode === "european" ? () => true
        : (r, c) => (r >= 2 && r <= 4) || (c >= 2 && c <= 4);
      s.cell = s.n === 5 ? 82 : 62;
      s.ox = (W - s.n * s.cell) / 2; s.oy = 74;
      s.board = Array.from({ length: s.n }, (_, r) => Array.from({ length: s.n }, (_, c) => s.valid(r, c) ? 1 : -1));
      const mid = Math.floor(s.n / 2);
      s.board[mid][mid] = 0;
      s.sel = null; s.moves = 0; s.done = false; s.undo = [];
      s.best = load("best-" + s.mode, 0);
    },
    key(s, k, down, repeat) {
      if (!down || repeat || s.done) return;
      if (k === "z" || k === "backspace") {
        const snap = s.undo.pop();
        if (snap) { s.board = snap.board; s.moves = snap.moves; s.sel = null; sfx("select"); }
      }
    },
    down(s, p) {
      if (s.done) return;
      const c = Math.floor((p.x - s.ox) / s.cell), r = Math.floor((p.y - s.oy) / s.cell);
      if (r < 0 || r >= s.n || c < 0 || c >= s.n || s.board[r][c] === -1) return;
      if (s.board[r][c] === 1) {
        s.sel = { r, c };
        sfx("click");
        return;
      }
      if (!s.sel) return;
      const dr = r - s.sel.r, dc = c - s.sel.c;
      if (!((dr === 0 && Math.abs(dc) === 2) || (dc === 0 && Math.abs(dr) === 2))) { s.sel = null; sfx("bounce"); return; }
      const mr = s.sel.r + dr / 2, mc = s.sel.c + dc / 2;
      if (s.board[mr][mc] !== 1) { s.sel = null; sfx("bounce"); return; }
      s.undo.push({ board: s.board.map(row => row.slice()), moves: s.moves });
      s.board[s.sel.r][s.sel.c] = 0; s.board[mr][mc] = 0; s.board[r][c] = 1;
      const fx0 = s.ox + (s.sel.c + dc / 2) * s.cell + s.cell / 2, fy0 = s.oy + (s.sel.r + dr / 2) * s.cell + s.cell / 2;
      fx(s, fx0, fy0, "#d6ff64", 7, { max: 120, lifeMax: 0.35 });
      sfx("jump");
      s.sel = null; s.moves++;
      if (!hasPegMove(s)) {
        s.done = true; const pegs = countPegs(s);
        if (pegs === 1) {
          const pts = 300 + Math.max(0, 100 - s.moves * 3);
          add(pts);
          if (!s.best || s.moves < s.best) { s.best = s.moves; save("best-" + s.mode, s.moves); }
          sfx("win"); fx(s, W / 2, 300, "#d6ff64", 30, { max: 280 });
          win(`One peg left in ${s.moves} jumps! +${pts} points.`);
        } else {
          add(pegs * 10); sfx("lose");
          end(`No jumps left — ${pegs} pegs remain. Final score ${Math.floor(TGO.S.score)}.`);
        }
      }
    },
    update() {},
    draw(s, c) {
      c.fillStyle = "#101521"; c.fillRect(0, 0, W, H);
      text(c, s.mode === "european" ? "European Peg Solitaire" : s.mode === "small" ? "Small Peg Solitaire" : "Peg Solitaire", W / 2, 28, 22, "#d6ff64");
      text(c, `Moves ${s.moves} · Pegs ${countPegs(s)} · Best ${s.best || "—"} jumps`, W / 2, 56, 13, "#8fa0b8");
      const targets = new Set();
      if (s.sel) for (const m of pegMoves(s, s.sel.r, s.sel.c)) targets.add(m.r + "," + m.c);
      for (let r = 0; r < s.n; r++) for (let col = 0; col < s.n; col++) {
        if (s.board[r][col] === -1) continue;
        const x = s.ox + col * s.cell + s.cell / 2, y = s.oy + r * s.cell + s.cell / 2;
        c.fillStyle = "#1e2b3d"; c.beginPath(); c.arc(x, y, 22, 0, 7); c.fill();
        c.strokeStyle = "#33465f"; c.lineWidth = 2; c.stroke();
        if (targets.has(r + "," + col)) { c.strokeStyle = "#d6ff64"; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 24, 0, 7); c.stroke(); c.fillStyle = "#d6ff6433"; c.beginPath(); c.arc(x, y, 17, 0, 7); c.fill(); }
        if (s.board[r][col] === 1) {
          c.fillStyle = "#d6ff64"; c.beginPath(); c.arc(x, y, 16, 0, 7); c.fill();
          c.fillStyle = "#ffffff50"; c.beginPath(); c.arc(x - 5, y - 6, 6, 0, 7); c.fill();
        }
        if (s.sel && s.sel.r === r && s.sel.c === col) { c.strokeStyle = "#6ee7f2"; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 24, 0, 7); c.stroke(); }
      }
      if (s.undo.length) text(c, `Undo ×${s.undo.length}`, 24, H - 22, 13, "#6f8199", "left");
    }
  });
  function countPegs(s) { return s.board.flat().filter(v => v === 1).length; }
  function pegMoves(s, r0, c0) {
    const out = [];
    for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const mr = r0 + dr, mc = c0 + dc, jr = r0 + dr * 2, jc = c0 + dc * 2;
      if (jr < 0 || jr >= s.n || jc < 0 || jc >= s.n) continue;
      if (s.board[mr]?.[mc] === 1 && s.board[jr]?.[jc] === 0) out.push({ r: jr, c: jc });
    }
    return out;
  }
  function hasPegMove(s) {
    for (let r = 0; r < s.n; r++) for (let c = 0; c < s.n; c++) if (s.board[r][c] === 1 && pegMoves(s, r, c).length) return true;
    return false;
  }

  // 5. Word Hunt
  TGO.def({
    id: "word-hunt", title: "Word Hunt", genres: ["puzzle"],
    controls: "Drag or swipe across letters in a straight line to find each word. H or the Hint button shows a hint. Found words light up.",
    tutorial: [
      "Words run across, down or diagonally. You can also drag backwards.",
      "Each word you find adds to your combo. A hint costs points and has a short cooldown.",
      "Blitz gives you 60 seconds. Marathon asks for ten words."
    ],
    modes: [
      { id: "classic", label: "Classic", desc: "Find six words at your own pace." },
      { id: "blitz", label: "Blitz · 60s", desc: "Find as many words as you can in 60 seconds." },
      { id: "marathon", label: "Marathon", desc: "Find ten words on one grid." }
    ],
    touch: { dpad: false, action: false },
    init(s, mode) {
      s.mode = mode || "classic";
      s.target = s.mode === "marathon" ? 10 : s.mode === "blitz" ? 8 : 6;
      s.timeLeft = s.mode === "blitz" ? 60 : 0;
      s.grid = Array.from({ length: 8 }, () => Array(8).fill(""));
      s.words = []; s.start = null; s.end = null; s.done = false;
      s.combo = 0; s.comboTimer = 0; s.hintCd = 0; s.hintCells = []; s.hintT = 0;
      const bank = ["TURBO", "GAMES", "PIXEL", "QUEST", "ARCADE", "SPRINT", "PUZZLE", "ROCKET", "GALAXY", "DRAGON", "CASTLE", "FOREST", "PIRATE", "ROBOT", "COMET", "LASER", "NINJA", "MAGIC", "PLANET", "SILVER", "SHADOW", "SPARK", "TIGER", "WIZARD"].sort(() => Math.random() - 0.5);
      const dirs = [[0, 1], [1, 0], [1, 1], [1, -1], [0, -1], [-1, 0], [-1, -1], [-1, 1]];
      for (const word of bank) {
        if (s.words.length >= s.target) break;
        let placed = false;
        for (let tries = 0; tries < 250 && !placed; tries++) {
          const d = pick(dirs), r0 = ri(0, 7), c0 = ri(0, 7);
          const cells = Array.from({ length: word.length }, (_, i) => ({ r: r0 + d[0] * i, c: c0 + d[1] * i }));
          if (cells.some(p => p.r < 0 || p.r > 7 || p.c < 0 || p.c > 7)) continue;
          if (cells.some((p, i) => s.grid[p.r][p.c] && s.grid[p.r][p.c] !== word[i])) continue;
          cells.forEach((p, i) => { s.grid[p.r][p.c] = word[i]; });
          s.words.push({ word, cells, found: false }); placed = true;
        }
      }
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (!s.grid[r][c]) s.grid[r][c] = alphabet[ri(0, 25)];
      s.ox = 108; s.oy = 68; s.cell = 54;
      s.hintBtn = { x: 632, y: 504, w: 250, h: 48 };
    },
    cellAt(s, p) {
      const c = Math.floor((p.x - s.ox) / s.cell), r = Math.floor((p.y - s.oy) / s.cell);
      return r >= 0 && r < 8 && c >= 0 && c < 8 ? { r, c } : null;
    },
    down(s, p) {
      if (s.done) return;
      const hb = s.hintBtn;
      if (p.x > hb.x && p.x < hb.x + hb.w && p.y > hb.y && p.y < hb.y + hb.h) { useHint(s); return; }
      const cell = this.cellAt(s, p); if (cell) { s.start = cell; s.end = cell; sfx("tick"); }
    },
    move(s, p) { if (s.done || !s.start) return; const cell = this.cellAt(s, p); if (cell) s.end = cell; },
    up(s) {
      if (s.done || !s.start || !s.end) { s.start = null; s.end = null; return; }
      const line = lineCells(s.start, s.end);
      const str = line.map(p => s.grid[p.r][p.c]).join("");
      const rev = str.split("").reverse().join("");
      const found = line.length >= 3 ? s.words.find(w => !w.found && (w.word === str || w.word === rev)) : null;
      s.start = null; s.end = null;
      if (found) {
        found.found = true;
        s.combo = s.comboTimer > 0 ? s.combo + 1 : 1;
        s.comboTimer = 6;
        const pts = 100 + (s.combo - 1) * 25;
        add(pts);
        const c0 = found.cells.reduce((a, p) => ({ r: a.r + p.r / found.cells.length, c: a.c + p.c / found.cells.length }), { r: 0, c: 0 });
        const px = s.ox + (c0.c + 0.5) * s.cell, py = s.oy + (c0.r + 0.5) * s.cell;
        fx(s, px, py, "#d6ff64", 16, { max: 220 }); float(s, `+${pts}${s.combo > 1 ? " ×" + s.combo : ""}`, px, py - 20, "#ffe66d");
        sfx(s.combo > 1 ? "coin" : "score");
        if (s.words.every(w => w.found)) { s.done = true; add(200); sfx("win"); shake(5); win(`All ${s.words.length} words found! Bonus +200.`); }
      } else {
        sfx("bounce");
      }
    },
    key(s, k, down, repeat) { if (down && !repeat && k === "h") useHint(s); },
    update(s, dt) {
      if (s.done) return;
      if (s.comboTimer > 0) { s.comboTimer -= dt; if (s.comboTimer <= 0) s.combo = 0; }
      if (s.hintCd > 0) s.hintCd -= dt;
      if (s.hintT > 0) { s.hintT -= dt; if (s.hintT <= 0) s.hintCells = []; }
      if (s.mode === "blitz") {
        s.timeLeft -= dt;
        if (s.timeLeft <= 0) { s.done = true; sfx("lose"); end(`Time! You found ${s.words.filter(w => w.found).length} of ${s.words.length} words.`); }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0c1420"; c.fillRect(0, 0, W, H);
      const cell = s.cell, ox = s.ox, oy = s.oy;
      const foundCells = new Set(); s.words.filter(w => w.found).forEach(w => w.cells.forEach(p => foundCells.add(p.r + "," + p.c)));
      const hintSet = new Set(s.hintCells.map(p => p.r + "," + p.c));
      const selected = s.start && s.end ? new Set(lineCells(s.start, s.end).map(p => p.r + "," + p.c)) : new Set();
      c.fillStyle = "#111c2b"; roundRect(c, ox - 6, oy - 6, cell * 8 + 12, cell * 8 + 12, 14); c.fill();
      for (let r = 0; r < 8; r++) for (let col = 0; col < 8; col++) {
        const x = ox + col * cell, y = oy + r * cell, id = r + "," + col;
        c.fillStyle = selected.has(id) ? "#ffe66d" : hintSet.has(id) ? "#b06bff" : foundCells.has(id) ? "#2e9fbf" : "#182739";
        roundRect(c, x + 2, y + 2, cell - 4, cell - 4, 9); c.fill();
        text(c, s.grid[r][col], x + cell / 2, y + cell / 2 + 1, 24, selected.has(id) ? "#0b1018" : foundCells.has(id) ? "#f4f7fb" : "#e8eef5", "center", 800);
      }
      text(c, "Find the words", 760, 84, 20, "#d6ff64", "center", 800);
      const gapRow = s.words.length > 8 ? 40 : 46;
      s.words.forEach((w, i) => {
        const y = 118 + i * gapRow;
        text(c, w.found ? "✓ " + w.word : w.word, 760, y, 16, w.found ? "#8cff98" : "#f4f7fb", "center", 800);
      });
      const hb = s.hintBtn;
      c.fillStyle = s.hintCd > 0 ? "#1a2638" : "#22324a"; roundRect(c, hb.x, hb.y, hb.w, hb.h, 12); c.fill();
      text(c, s.hintCd > 0 ? `Hint ${Math.ceil(s.hintCd)}s` : "Hint (-25)", hb.x + hb.w / 2, hb.y + hb.h / 2, 15, s.hintCd > 0 ? "#6f8199" : "#d6ff64");
      if (s.combo > 1) text(c, `Combo ×${s.combo}`, W / 2, 28, 22, "#ffe66d");
      if (s.mode === "blitz") text(c, `Time ${Math.max(0, Math.ceil(s.timeLeft))}s`, 24, 28, 16, s.timeLeft < 10 ? "#ff6b6b" : "#d6ff64", "left");
      else text(c, `Found ${s.words.filter(w => w.found).length}/${s.words.length}`, 24, 28, 15, "#8fa0b8", "left");
    }
  });
  function lineCells(a, b) {
    const dr = b.r - a.r, dc = b.c - a.c;
    if (!(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) return [a];
    const steps = Math.max(Math.abs(dr), Math.abs(dc));
    return Array.from({ length: steps + 1 }, (_, i) => ({
      r: a.r + Math.sign(dr) * Math.round(Math.abs(dr) ? i * Math.abs(dr) / steps : 0),
      c: a.c + Math.sign(dc) * Math.round(Math.abs(dc) ? i * Math.abs(dc) / steps : 0)
    }));
  }
  function useHint(s) {
    if (s.done || s.hintCd > 0) return;
    const w = s.words.find(w => !w.found);
    if (!w) return;
    s.hintCd = 4; s.hintCells = w.cells; s.hintT = 2;
    TGO.S.score = Math.max(0, TGO.S.score - 25);
    sfx("select");
  }

  // 6. Block Cascade
  TGO.def({
    id: "block-cascade", title: "Block Cascade", genres: ["puzzle", "arcade"],
    controls: "Left / Right or A / D move, Up or W rotates, Down or S soft drops, Space or Z hard drops, C holds. On touch use the pad and the DROP and HOLD buttons.",
    tutorial: [
      "Fill a full row to clear it. Clearing several rows at once scores much more.",
      "The ghost outline shows where the piece will land.",
      "Press C or HOLD to save a piece for later.",
      "Sprint asks for 40 lines. Marathon asks for 100 lines. Speed rises with each level."
    ],
    touch: { dpad: true, actions: [{ key: "z", label: "DROP" }, { key: "c", label: "HOLD" }] },
    modes: [
      { id: "classic", label: "Classic", desc: "Endless play with rising speed." },
      { id: "sprint", label: "Sprint · 40 lines", desc: "Clear 40 lines as fast as you can." },
      { id: "marathon", label: "Marathon · 100 lines", desc: "A longer run with a smooth speed curve." }
    ],
    init(s, mode) {
      s.mode = mode || "classic";
      s.cols = 10; s.rows = 18; s.grid = Array.from({ length: s.rows }, () => Array(s.cols).fill(""));
      s.shapes = [
        [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
        [[1, 1], [1, 1]],
        [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
        [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
        [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
        [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
        [[0, 0, 1], [1, 1, 1], [0, 0, 0]]
      ];
      s.colors = ["#6ee7f2", "#ffe66d", "#b06bff", "#ff6b6b", "#8cff98", "#6ee7f2", "#ffb86b"];
      s.bag = []; s.next = []; s.hold = null; s.canHold = true;
      s.timer = 0; s.lockTimer = 0; s.softTimer = 0; s.combo = 0; s.lines = 0;
      s.startLevel = 1; s.level = 1; s.goal = s.mode === "sprint" ? 40 : s.mode === "marathon" ? 100 : 0;
      s.done = false; s.clearFlash = 0;
      for (let i = 0; i < 3; i++) s.next.push(drawPiece(s));
      spawnBlock(s);
    },
    key(s, k, down, repeat) {
      if (s.done) return;
      if (down && !repeat) {
        if (k === "arrowup" || k === "w") { rotateBlock(s); sfx("move"); return; }
        if (k === "c") { holdPiece(s); return; }
      }
      if (!down) return;
      if (k === "arrowleft" || k === "a") { if (moveBlock(s, -1, 0)) s.lockTimer = 0; }
      else if (k === "arrowright" || k === "d") { if (moveBlock(s, 1, 0)) s.lockTimer = 0; }
      else if (k === "arrowdown" || k === "s") { /* handled in update for smooth soft drop */ }
    },
    press(s, k) {
      if (s.done) return;
      if (k === " " || k === "z") hardDrop(s);
    },
    update(s, dt) {
      if (s.done) return;
      if (s.clearFlash > 0) s.clearFlash -= dt;
      const step = Math.max(0.07, (0.62 - (s.level - 1) * 0.05) * (s.mode === "marathon" ? 1.15 : 1));
      if (key("arrowdown", "s")) {
        s.softTimer += dt;
        while (s.softTimer >= 0.045) { s.softTimer -= 0.045; if (moveBlock(s, 0, 1)) { add(1); s.lockTimer = 0; } else { s.lockTimer += 0.045; break; } }
      } else s.softTimer = 0;
      s.timer += dt;
      if (s.timer >= step) { s.timer = 0; if (moveBlock(s, 0, 1)) s.lockTimer = 0; }
      if (s.piece && collides(s, s.piece.shape, s.piece.x, s.piece.y + 1)) {
        s.lockTimer += dt;
        if (s.lockTimer >= 0.42) lockBlock(s);
      } else s.lockTimer = 0;
    },
    draw(s, c) {
      c.fillStyle = "#090f18"; c.fillRect(0, 0, W, H);
      const cell = 26, bw = s.cols * cell, ox = (W - bw) / 2, oy = 54;
      c.fillStyle = "#0e1826"; roundRect(c, ox - 8, oy - 8, bw + 16, s.rows * cell + 16, 12); c.fill();
      c.strokeStyle = s.clearFlash > 0 ? "#d6ff64" : "#1e2e44"; c.lineWidth = s.clearFlash > 0 ? 4 : 2; c.stroke();
      for (let r = 0; r < s.rows; r++) for (let col = 0; col < s.cols; col++) if (s.grid[r][col]) {
        drawCell(c, ox + col * cell, oy + r * cell, cell, s.grid[r][col]);
      }
      if (s.piece) {
        if (!collides(s, s.piece.shape, s.piece.x, s.piece.y + 1)) {
          let gy = s.piece.y;
          while (!collides(s, s.piece.shape, s.piece.x, gy + 1)) gy++;
          c.globalAlpha = 0.24;
          for (let r = 0; r < s.piece.shape.length; r++) for (let col = 0; col < s.piece.shape[r].length; col++) if (s.piece.shape[r][col]) {
            drawCell(c, ox + (s.piece.x + col) * cell, oy + (gy + r) * cell, cell, s.piece.color);
          }
          c.globalAlpha = 1;
        }
        for (let r = 0; r < s.piece.shape.length; r++) for (let col = 0; col < s.piece.shape[r].length; col++) if (s.piece.shape[r][col]) {
          drawCell(c, ox + (s.piece.x + col) * cell, oy + (s.piece.y + r) * cell, cell, s.piece.color);
        }
      }
      text(c, `Level ${s.level}`, ox - 170, 110, 20, "#d6ff64", "center", 800);
      text(c, `Lines ${s.lines}`, ox - 170, 142, 15, "#8fa0b8");
      text(c, `Combo ×${s.combo}`, ox - 170, 168, 14, s.combo > 1 ? "#ffe66d" : "#6f8199");
      text(c, "NEXT", ox + bw + 170, 84, 13, "#8fa0b8");
      s.next.forEach((idx, i) => {
        const shape = s.shapes[idx];
        const size = 15;
        const w = shape[0].length * size, h = shape.length * size;
        const sx = ox + bw + 170 - w / 2, sy = 104 + i * 78 - h / 2 + 18;
        for (let r = 0; r < shape.length; r++) for (let col = 0; col < shape[r].length; col++) if (shape[r][col]) drawCell(c, sx + col * size, sy + r * size, size, s.colors[idx], true);
      });
      text(c, "HOLD (C)", ox + bw + 170, 330, 13, "#8fa0b8");
      if (s.hold !== null) {
        const shape = s.shapes[s.hold]; const size = 15; const w = shape[0].length * size, h = shape.length * size;
        for (let r = 0; r < shape.length; r++) for (let col = 0; col < shape[r].length; col++) if (shape[r][col]) drawCell(c, ox + bw + 170 - w / 2 + col * size, 362 - h / 2 + r * size, size, s.colors[s.hold], true);
      }
      if (s.goal) text(c, `Goal ${Math.min(s.lines, s.goal)}/${s.goal}`, ox - 170, 208, 13, "#6ee7f2");
      text(c, `Score ${Math.floor(TGO.S.score)}`, W / 2, 28, 17, "#d6ff64");
    }
  });
  function drawCell(c, x, y, size, color, small) {
    c.fillStyle = color; roundRect(c, x + 1, y + 1, size - 2, size - 2, small ? 3 : 5); c.fill();
    c.fillStyle = "#ffffff44"; roundRect(c, x + 3, y + 3, size - 6, Math.max(2, size * 0.18), 2); c.fill();
  }
  function drawPiece(s) {
    if (!s.bag.length) {
      s.bag = [0, 1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5);
    }
    return s.bag.pop();
  }
  function makePiece(s, idx) {
    return { idx, shape: s.shapes[idx].map(row => row.slice()), x: Math.floor((s.cols - s.shapes[idx][0].length) / 2), y: 0, color: s.colors[idx] };
  }
  function spawnBlock(s) {
    const idx = s.next.shift(); s.next.push(drawPiece(s));
    s.piece = makePiece(s, idx);
    s.canHold = true; s.lockTimer = 0; s.timer = 0;
    if (collides(s, s.piece.shape, s.piece.x, s.piece.y)) {
      s.piece = null; s.done = true; sfx("lose");
      end(`Block cascade over — ${Math.floor(TGO.S.score)} points, ${s.lines} lines.`);
    }
  }
  function holdPiece(s) {
    if (!s.canHold || !s.piece || s.done) return;
    const held = s.hold;
    s.hold = s.piece.idx;
    sfx("select");
    if (held === null) { spawnBlock(s); }
    else {
      s.piece = makePiece(s, held); s.lockTimer = 0; s.timer = 0;
      if (collides(s, s.piece.shape, s.piece.x, s.piece.y)) { s.piece = null; s.done = true; end(`Block cascade over — ${Math.floor(TGO.S.score)} points.`); return; }
    }
    s.canHold = false;
  }
  function collides(s, shape, px, py) {
    for (let r = 0; r < shape.length; r++) for (let c = 0; c < shape[r].length; c++) if (shape[r][c]) {
      const x = px + c, y = py + r;
      if (x < 0 || x >= s.cols || y >= s.rows) return true;
      if (y >= 0 && s.grid[y][x]) return true;
    }
    return false;
  }
  function moveBlock(s, dx, dy) {
    if (!s.piece) return false;
    if (collides(s, s.piece.shape, s.piece.x + dx, s.piece.y + dy)) return false;
    s.piece.x += dx; s.piece.y += dy; return true;
  }
  function rotateBlock(s) {
    if (!s.piece) return;
    const m = s.piece.shape, size = m.length;
    const next = Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => m[size - 1 - c][r]));
    for (const dx of [0, -1, 1, -2, 2]) {
      if (!collides(s, next, s.piece.x + dx, s.piece.y)) { s.piece.shape = next; s.piece.x += dx; s.lockTimer = 0; return; }
    }
  }
  function hardDrop(s) {
    if (!s.piece) return;
    let dropped = 0;
    while (moveBlock(s, 0, 1)) dropped++;
    if (dropped) add(dropped * 2);
    sfx("hit");
    lockBlock(s);
  }
  function lockBlock(s) {
    if (!s.piece || s.done) return;
    for (let r = 0; r < s.piece.shape.length; r++) for (let c = 0; c < s.piece.shape[r].length; c++) if (s.piece.shape[r][c]) {
      const y = s.piece.y + r, x = s.piece.x + c;
      if (y >= 0 && y < s.rows && x >= 0 && x < s.cols) s.grid[y][x] = s.piece.color;
    }
    let cleared = 0;
    const cell = 26, ox = (W - s.cols * cell) / 2, oy = 54;
    for (let r = s.rows - 1; r >= 0; r--) {
      if (s.grid[r].every(v => v)) {
        for (let col = 0; col < s.cols; col++) if (col % 2 === 0) fx(s, ox + col * cell + cell / 2, oy + r * cell + cell / 2, s.grid[r][col], 4, { max: 180, angle: -Math.PI / 2, spread: 0.8 });
        s.grid.splice(r, 1); s.grid.unshift(Array(s.cols).fill("")); cleared++; r++;
      }
    }
    if (cleared) {
      s.combo += 1;
      const base = [0, 100, 300, 500, 800][cleared] || 1000;
      const pts = base * s.level + (s.combo - 1) * 50 * s.level;
      add(pts); s.lines += cleared;
      s.level = s.startLevel + Math.floor(s.lines / 8);
      s.clearFlash = 0.25;
      sfx(cleared >= 4 ? "explode" : cleared >= 2 ? "power" : "score");
      shake(cleared >= 3 ? 8 : 3);
      float(s, cleared >= 4 ? `TETRIS +${pts}` : `+${pts}${s.combo > 1 ? " COMBO ×" + s.combo : ""}`, W / 2, 300, "#d6ff64");
      if (s.goal && s.lines >= s.goal) {
        s.done = true;
        if (s.mode === "sprint") add(Math.max(0, Math.round((120 - TGO.S.time) * 10)));
        sfx("win");
        win(`${s.mode === "sprint" ? "Sprint" : "Marathon"} complete! ${s.lines} lines in ${Math.round(TGO.S.time)}s.`);
        return;
      }
    } else s.combo = 0;
    s.timer = 0; s.lockTimer = 0;
    spawnBlock(s);
  }

  // 7. Bomber Grid
  TGO.def({
    id: "bomber-grid", title: "Bomber Grid", genres: ["action", "arcade"],
    controls: "Arrow keys, WASD, or the pad move. Space, Enter, Z, or BOMB places a bomb. Blast every enemy to clear the level.",
    tutorial: [
      "Bombs explode in a cross after a short fuse. Stay out of the blast.",
      "Break crates to find power-ups: extra bomb, longer blast, speed or a life.",
      "Enemies chase you and avoid bomb blasts. Adventure gives three lives. Hardcore gives one."
    ],
    touch: { dpad: true, actions: [{ key: " ", label: "BOMB" }] },
    modes: [
      { id: "adventure", label: "Adventure", desc: "Three lives. Learn the grid and collect power-ups." },
      { id: "hardcore", label: "Hardcore", desc: "One life, faster enemies, tougher levels." }
    ],
    init(s, mode) {
      s.mode = mode || "adventure";
      s.hard = s.mode === "hardcore";
      s.level = 1; s.lives = s.hard ? 1 : 3; s.bombsCap = 1; s.range = 2; s.speed = s.hard ? 0.1 : 0.115;
      s.inv = 0; s.moveTimer = 0; s.clearing = 0;
      buildBomber(s);
    },
    press(s, k) { if (k === " " || k === "z" || k === "enter") placeBomb(s); },
    update(s, dt) {
      if (s.clearing > 0) {
        s.clearing -= dt;
        if (s.clearing <= 0) {
          s.level++; add(100 + s.level * 20);
          buildBomber(s);
        }
        return;
      }
      if (s.inv > 0) s.inv -= dt;
      s.moveTimer -= dt;
      if (s.moveTimer <= 0) {
        let dx = 0, dy = 0;
        if (key("arrowleft", "a")) dx = -1; else if (key("arrowright", "d")) dx = 1;
        else if (key("arrowup", "w")) dy = -1; else if (key("arrowdown", "s")) dy = 1;
        if (dx || dy) {
          const nx = s.px + dx, ny = s.py + dy;
          if (canWalk(s, nx, ny) && !s.bombs.some(b => b.x === nx && b.y === ny)) {
            s.px = nx; s.py = ny; s.moveTimer = s.speed; sfx("move", 8);
            collectPickup(s);
            if (s.enemies.some(e => e.x === s.px && e.y === s.py)) hitPlayer(s, "An enemy caught you");
          } else s.moveTimer = 0.04;
        } else s.moveTimer = 0;
      }
      for (const b of s.bombs) {
        b.timer -= dt;
        if (b.timer <= 0 && !b.exploded) {
          b.exploded = true; b.blast = 0.4;
          sfx("explode"); shake(7);
          const cells = [{ x: b.x, y: b.y }];
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            for (let n = 1; n <= b.range; n++) {
              const x = b.x + dx * n, y = b.y + dy * n;
              if (s.grid[y]?.[x] === 1) break;
              if (s.grid[y]?.[x] === 2) {
                s.grid[y][x] = 0;
                fx(s, (x + 0.5) * s.cell + s.ox, (y + 0.5) * s.cell + s.oy, "#a86a3c", 10, { max: 180 });
                if (Math.random() < 0.36) dropPickup(s, x, y);
                cells.push({ x, y }); add(5); break;
              }
              cells.push({ x, y });
            }
          }
          s.blasts.push(...cells.map(p => ({ x: p.x, y: p.y, life: 0.38, max: 0.38 })));
          for (const e of s.enemies) if (!e.dead && cells.some(p => p.x === e.x && p.y === e.y)) {
            e.dead = true; add(40);
            fx(s, (e.x + 0.5) * s.cell + s.ox, (e.y + 0.5) * s.cell + s.oy, "#ff6b6b", 12, { max: 200 });
            float(s, "+40", (e.x + 0.5) * s.cell + s.ox, (e.y + 0.5) * s.cell + s.oy - 16, "#ffe66d");
          }
          s.enemies = s.enemies.filter(e => !e.dead);
          if (cells.some(p => p.x === s.px && p.y === s.py) && s.inv <= 0) hitPlayer(s, "The blast caught you");
          if (TGO.S.over) return;
          if (!s.enemies.length) { s.clearing = 0.7; sfx("score"); float(s, "Level clear!", W / 2, 280, "#d6ff64"); return; }
        }
      }
      s.bombs = s.bombs.filter(b => !b.exploded);
      for (const b of s.blasts) b.life -= dt;
      s.blasts = s.blasts.filter(b => b.life > 0);
      s.enemyTimer -= dt;
      if (s.enemyTimer <= 0 && s.enemies.length) {
        s.enemyTimer = Math.max(0.18, (s.hard ? 0.38 : 0.5) - s.level * 0.022);
        const danger = blastCells(s);
        const dist = enemyDistMap(s, danger);
        for (const e of s.enemies) {
          const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => canWalk(s, e.x + dx, e.y + dy) && !s.bombs.some(b => b.x === e.x + dx && b.y === e.y + dy) && !danger.has((e.x + dx) + "," + (e.y + dy)));
          if (!opts.length) continue;
          opts.sort((a, b) => (dist[(e.y + a[1]) * s.cols + (e.x + a[0])] ?? 999) - (dist[(e.y + b[1]) * s.cols + (e.x + b[0])] ?? 999));
          const step = Math.random() < (s.hard ? 0.9 : 0.78) ? opts[0] : pick(opts);
          e.x += step[0]; e.y += step[1];
          if (e.x === s.px && e.y === s.py) { hitPlayer(s, "An enemy caught you"); if (TGO.S.over) return; }
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0b1210"; c.fillRect(0, 0, W, H);
      const cell = s.cell, ox = s.ox, oy = s.oy;
      c.fillStyle = "#13221a"; c.fillRect(ox - 4, oy - 4, s.cols * cell + 8, s.rows * cell + 8);
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
        const v = s.grid[y][x], px = ox + x * cell, py = oy + y * cell;
        if (v === 1) {
          c.fillStyle = "#3e5068"; roundRect(c, px + 2, py + 2, cell - 4, cell - 4, 6); c.fill();
          c.fillStyle = "#627997"; roundRect(c, px + 6, py + 6, cell - 12, 7, 3); c.fill();
        } else if (v === 2) {
          c.fillStyle = "#a86a3c"; roundRect(c, px + 4, py + 4, cell - 8, cell - 8, 6); c.fill();
          c.fillStyle = "#ffffff22"; c.fillRect(px + 8, py + 8, cell - 16, 4); c.fill();
        }
      }
      for (const p of s.pickups) {
        const px = ox + p.x * cell + cell / 2, py = oy + p.y * cell + cell / 2;
        c.fillStyle = { bomb: "#ff6b6b", range: "#ffb86b", speed: "#6ee7f2", life: "#8cff98" }[p.type];
        c.beginPath(); c.arc(px, py, 12, 0, 7); c.fill();
        text(c, { bomb: "B", range: "R", speed: "S", life: "+" }[p.type], px, py + 1, 13, "#0b1018", "center", 800);
      }
      for (const b of s.bombs) {
        const cx = ox + b.x * cell + cell / 2, cy = oy + b.y * cell + cell / 2;
        c.fillStyle = "#0d1118"; c.beginPath(); c.arc(cx, cy, 14 + Math.sin(TGO.S.time * 18) * 1.5, 0, 7); c.fill();
        c.strokeStyle = "#ff6b6b"; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, 14, 0, 7); c.stroke();
        c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(cx + 8, cy - 16, 3 + Math.sin(TGO.S.time * 20) * 2, 0, 7); c.fill();
      }
      for (const b of s.blasts) {
        const a = clamp(b.life / b.max, 0, 1);
        c.fillStyle = `rgba(255,${150 + Math.round(a * 80)},80,${0.3 + a * 0.55})`;
        roundRect(c, ox + b.x * cell + 5, oy + b.y * cell + 5, cell - 10, cell - 10, 12); c.fill();
      }
      for (const e of s.enemies) {
        const cx = ox + e.x * cell + cell / 2, cy = oy + e.y * cell + cell / 2;
        c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(cx, cy, 15, 0, 7); c.fill();
        c.fillStyle = "#fff"; c.beginPath(); c.arc(cx - 5, cy - 4, 4, 0, 7); c.arc(cx + 5, cy - 4, 4, 0, 7); c.fill();
        c.fillStyle = "#0b1018"; c.beginPath(); c.arc(cx - 5, cy - 4, 2, 0, 7); c.arc(cx + 5, cy - 4, 2, 0, 7); c.fill();
      }
      if (s.inv <= 0 || Math.floor(TGO.S.time * 12) % 2 === 0) {
        const pcx = ox + s.px * cell + cell / 2, pcy = oy + s.py * cell + cell / 2;
        c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(pcx, pcy, 15, 0, 7); c.fill();
        c.fillStyle = "#0b1018"; c.beginPath(); c.arc(pcx - 5, pcy - 3, 3, 0, 7); c.arc(pcx + 5, pcy - 3, 3, 0, 7); c.fill();
      }
      text(c, `Level ${s.level} · Enemies ${s.enemies.length}`, W / 2, 26, 16, "#d6ff64");
      text(c, `${s.hard ? "HARDCORE" : "ADVENTURE"} · Lives ${s.lives} · Bombs ${s.bombsCap} · Range ${s.range}`, W / 2, H - 14, 12, "#8fa0b8");
    }
  });
  function canWalk(s, x, y) {
    return y >= 0 && y < s.rows && x >= 0 && x < s.cols && s.grid[y][x] === 0;
  }
  function placeBomb(s) {
    if (s.clearing > 0 || s.bombs.length >= s.bombsCap || s.bombs.some(b => b.x === s.px && b.y === s.py)) { sfx("bounce"); return; }
    s.bombs.push({ x: s.px, y: s.py, timer: 1.6, exploded: false, range: s.range });
    sfx("tick");
  }
  function blastCells(s) {
    const danger = new Set();
    for (const b of s.bombs) {
      danger.add(b.x + "," + b.y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let n = 1; n <= b.range; n++) {
          const x = b.x + dx * n, y = b.y + dy * n;
          if (s.grid[y]?.[x] === 1) break;
          danger.add(x + "," + y);
          if (s.grid[y]?.[x] === 2) break;
        }
      }
    }
    return danger;
  }
  function enemyDistMap(s, danger) {
    const dist = new Array(s.cols * s.rows).fill(999);
    const q = [[s.px, s.py]]; dist[s.py * s.cols + s.px] = 0;
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, id = ny * s.cols + nx;
        if (!canWalk(s, nx, ny) || dist[id] !== 999) continue;
        if (danger.has(nx + "," + ny)) continue;
        dist[id] = dist[y * s.cols + x] + 1; q.push([nx, ny]);
      }
    }
    return dist;
  }
  function dropPickup(s, x, y) {
    const type = pick(["bomb", "range", "speed", "life"]);
    s.pickups.push({ x, y, type });
    sfx("select");
  }
  function collectPickup(s) {
    const at = s.pickups.findIndex(p => p.x === s.px && p.y === s.py);
    if (at < 0) return;
    const p = s.pickups.splice(at, 1)[0];
    const px = (s.px + 0.5) * s.cell + s.ox, py = (s.py + 0.5) * s.cell + s.oy;
    if (p.type === "bomb") { s.bombsCap = Math.min(6, s.bombsCap + 1); float(s, "+1 bomb", px, py - 14, "#ff6b6b"); }
    else if (p.type === "range") { s.range = Math.min(6, s.range + 1); float(s, "+1 range", px, py - 14, "#ffb86b"); }
    else if (p.type === "speed") { s.speed = Math.max(0.06, s.speed - 0.012); float(s, "Faster!", px, py - 14, "#6ee7f2"); }
    else { s.lives = Math.min(5, s.lives + 1); float(s, "+1 life", px, py - 14, "#8cff98"); }
    add(15); sfx("power"); fx(s, px, py, "#ffe66d", 10, { max: 150 });
  }
  function hitPlayer(s, reason) {
    if (s.inv > 0 || s.clearing > 0) return;
    s.lives -= 1; s.inv = 1.6;
    sfx("hurt"); shake(10);
    fx(s, (s.px + 0.5) * s.cell + s.ox, (s.py + 0.5) * s.cell + s.oy, "#ff6b6b", 14, { max: 200 });
    if (s.lives <= 0) { end(`${reason} on level ${s.level}. Final score ${Math.floor(TGO.S.score)}.`); return; }
    float(s, "Ouch! -1 life", W / 2, 300, "#ff8fb3");
    s.px = 1; s.py = 1; s.moveTimer = 0;
    const blastAtStart = s.bombs.some(b => b.x === 1 && b.y === 1);
    if (blastAtStart) s.bombs = s.bombs.filter(b => !(b.x === 1 && b.y === 1));
  }
  function buildBomber(s) {
    s.cols = 15; s.rows = 11; s.cell = 48; s.ox = (W - s.cols * s.cell) / 2; s.oy = 64;
    s.grid = Array.from({ length: s.rows }, () => Array(s.cols).fill(0));
    for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
      if (x === 0 || y === 0 || x === s.cols - 1 || y === s.rows - 1 || (x % 2 === 0 && y % 2 === 0)) s.grid[y][x] = 1;
      else if (Math.random() < (s.hard ? 0.3 : 0.26) && !(x < 4 && y < 4)) s.grid[y][x] = 2;
    }
    s.px = 1; s.py = 1; s.bombs = []; s.blasts = []; s.pickups = []; s.enemies = []; s.enemyTimer = 0.7; s.moveTimer = 0; s.clearing = 0; s.inv = 1;
    s.grid[1][2] = 0; s.grid[2][1] = 0; s.grid[1][3] = 0;
    const count = (s.hard ? 1 : 0) + 2 + Math.min(4, s.level - 1);
    let tries = 0;
    while (s.enemies.length < count && tries++ < 400) {
      const x = ri(1, s.cols - 2), y = ri(1, s.rows - 2);
      if (s.grid[y][x] !== 0 || (x + y) < 12) continue;
      if (s.enemies.some(e => e.x === x && e.y === y)) continue;
      s.enemies.push({ x, y });
    }
    if (!s.enemies.length) s.enemies.push({ x: s.cols - 2, y: s.rows - 2 });
  }

  // 8. Sky Shield
  TGO.def({
    id: "sky-shield", title: "Sky Shield", genres: ["action", "arcade"],
    controls: "Move the pointer or aim with arrow keys. Click, tap, or press Space to fire an interceptor. Blast incoming missiles before they reach the cities.",
    tutorial: [
      "Each interceptor flies to your crosshair and bursts. The burst destroys nearby missiles.",
      "Watch the cooldown ring around the crosshair before firing again.",
      "Every three waves one lost city is repaired. Normal asks you to survive 8 waves. Hard asks for 12. Endless never stops."
    ],
    touch: { dpad: false, action: false },
    modes: [
      { id: "normal", label: "Normal · 8 waves", desc: "Five cities and a fair missile speed." },
      { id: "hard", label: "Hard · 12 waves", desc: "Four cities, faster missiles and more of them." },
      { id: "endless", label: "Endless", desc: "Survive as many waves as you can." }
    ],
    init(s, mode) {
      s.mode = mode || "normal";
      s.cfg = s.mode === "hard" ? { waves: 12, cities: 4, speed: 1.25, extra: 2 } : s.mode === "endless" ? { waves: Infinity, cities: 5, speed: 1, extra: 0 } : { waves: 8, cities: 5, speed: 1, extra: 0 };
      const positions = s.cfg.cities === 4 ? [140, 360, 600, 820] : [120, 300, 480, 660, 840];
      s.cities = positions.map(x => ({ x, alive: true }));
      s.incoming = []; s.shots = []; s.blasts = []; s.wave = 1; s.spawned = 0; s.toSpawn = 5;
      s.timer = 0.5; s.waveTimer = 0; s.cd = 0; s.cooldown = s.mode === "hard" ? 0.26 : 0.2;
      s.aim = { x: W / 2, y: 220 }; s.done = false;
      s.stars = Array.from({ length: 70 }, () => ({ x: rand(W), y: rand(440), s: rand(1, 2.2) }));
    },
    move(s, p) { s.aim.x = p.x; s.aim.y = p.y; },
    down(s, p) { s.aim.x = p.x; s.aim.y = p.y; fireShield(s); },
    press(s, k) { if (k === " " || k === "enter") fireShield(s); },
    update(s, dt) {
      if (s.done) return;
      const ax = (key("arrowright", "d") ? 1 : 0) - (key("arrowleft", "a") ? 1 : 0);
      const ay = (key("arrowdown", "s") ? 1 : 0) - (key("arrowup", "w") ? 1 : 0);
      if (ax) s.aim.x = clamp(s.aim.x + ax * 430 * dt, 0, W);
      if (ay) s.aim.y = clamp(s.aim.y + ay * 430 * dt, 30, 520);
      s.cd -= dt;
      s.timer -= dt;
      if (s.spawned < s.toSpawn) {
        if (s.timer <= 0) {
          s.timer = Math.max(0.26, (0.82 - s.wave * 0.045) / (s.mode === "hard" ? 1.15 : 1));
          const alive = s.cities.filter(c => c.alive), tx = alive.length && Math.random() < 0.85 ? pick(alive).x + rand(-28, 28) : rand(70, W - 70);
          const sx = rand(50, W - 50), target = { x: tx, y: 542 };
          const dur = (rand(7.5, 11.5) - Math.min(4, s.wave * 0.28)) / s.cfg.speed;
          s.incoming.push({ x: sx, y: -10, sx, sy: -10, tx: target.x, ty: target.y, vx: (target.x - sx) / dur, vy: (target.y + 10) / dur, speedUp: 1, dead: false });
          s.spawned++;
        }
      } else if (!s.incoming.length && !s.shots.length && !s.blasts.length) {
        s.waveTimer += dt;
        if (s.waveTimer > 1.3) {
          s.waveTimer = 0;
          if (s.wave >= s.cfg.waves) { s.done = true; win(`Sector defended! ${s.cfg.waves} waves cleared with ${s.cities.filter(c => c.alive).length} cities safe.`); return; }
          s.wave++; s.spawned = 0; s.toSpawn = 5 + Math.min(8, s.wave - 1) * 2 + s.cfg.extra; s.timer = 0.5;
          add(50 * s.wave);
          float(s, `Wave ${s.wave} · +${50 * s.wave}`, W / 2, 160, "#d6ff64"); sfx("score");
          if (s.wave % 3 === 0) {
            const lost = s.cities.find(c => !c.alive);
            if (lost) { lost.alive = true; float(s, "City repaired!", lost.x, 490, "#8cff98"); fx(s, lost.x, 520, "#8cff98", 16, { max: 200 }); sfx("power"); }
          }
        }
      }
      for (const m of s.incoming) {
        if (m.dead) continue;
        m.speedUp += dt * 0.012;
        m.x += m.vx * dt * m.speedUp; m.y += m.vy * dt * m.speedUp;
        if (m.y >= m.ty) {
          m.dead = true;
          const city = s.cities.find(c => c.alive && Math.abs(c.x - m.tx) < 48);
          if (city) city.alive = false;
          s.blasts.push({ x: m.tx, y: 540, r: 0, age: 0, life: 0.45, maxDur: 0.45, max: 70, secondary: true });
          fx(s, m.tx, 540, "#ff6b6b", 18, { max: 240 }); shake(12); sfx("explode");
          if (!s.cities.some(c => c.alive)) { s.done = true; end(`All cities lost on wave ${s.wave}. Final score ${Math.floor(TGO.S.score)}.`); return; }
        }
      }
      for (const sh of s.shots) {
        if (sh.dead) continue;
        sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.life -= dt;
        const reached = Math.hypot(sh.x - sh.tx, sh.y - sh.ty) < 18 || (Math.abs(sh.x - sh.tx) + Math.abs(sh.y - sh.ty) < 26);
        if (reached || sh.life <= 0 || sh.y < 8 || sh.x < 0 || sh.x > W || sh.y > 560) {
          sh.dead = true; explodeShield(s, sh.x, sh.y, false);
        }
      }
      for (const b of s.blasts) {
        b.life -= dt; b.age += dt;
        b.r = b.max * clamp(b.age / (b.maxDur * 0.55), 0, 1);
        for (const m of s.incoming) {
          if (!m.dead && Math.hypot(m.x - b.x, m.y - b.y) < b.r + 8) {
            m.dead = true; add(15 * (b.secondary ? 1 : 2));
            fx(s, m.x, m.y, "#ffe66d", 10, { max: 180 }); float(s, `+${15 * (b.secondary ? 1 : 2)}`, m.x, m.y - 10, "#ffe66d");
            sfx("hit");
            if (!b.secondary) explodeShield(s, m.x, m.y, true);
          }
        }
        if (!b.secondary) for (const sh of s.shots) if (!sh.dead && Math.hypot(sh.x - b.x, sh.y - b.y) < b.r + 6) { sh.dead = true; explodeShield(s, sh.x, sh.y, true); }
      }
      s.incoming = s.incoming.filter(m => !m.dead);
      s.shots = s.shots.filter(sh => !sh.dead);
      s.blasts = s.blasts.filter(b => b.life > 0);
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#060a16"); g.addColorStop(1, "#12233b"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (const st of s.stars) { c.fillStyle = "#ffffff" + (st.s > 1.8 ? "bb" : "55"); c.fillRect(st.x, st.y, st.s, st.s); }
      c.fillStyle = "#102a2a"; c.fillRect(0, 548, W, 52);
      for (const city of s.cities) {
        c.fillStyle = city.alive ? "#8cff98" : "#3a4758";
        c.fillRect(city.x - 34, 514, 16, 34); c.fillRect(city.x - 12, 500, 20, 48); c.fillRect(city.x + 16, 522, 16, 26);
        if (city.alive) { c.fillStyle = "#d6ff6455"; c.beginPath(); c.arc(city.x, 520, 42 + Math.sin(TGO.S.time * 3) * 4, 0, 7); c.fill(); }
      }
      c.fillStyle = "#d6ff64"; c.beginPath(); c.moveTo(W / 2 - 24, 562); c.lineTo(W / 2, 532); c.lineTo(W / 2 + 24, 562); c.closePath(); c.fill();
      for (const m of s.incoming) {
        if (m.dead) continue;
        c.strokeStyle = "#ff6b6b66"; c.lineWidth = 2; c.beginPath(); c.moveTo(m.sx, m.sy); c.lineTo(m.x, m.y); c.stroke();
        c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(m.x, m.y, 6, 0, 7); c.fill();
      }
      for (const sh of s.shots) { c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(sh.x, sh.y, 4, 0, 7); c.fill(); c.strokeStyle = "#6ee7f288"; c.lineWidth = 2; c.beginPath(); c.moveTo(W / 2, 532); c.lineTo(sh.x, sh.y); c.stroke(); }
      for (const b of s.blasts) { c.strokeStyle = `rgba(255,230,109,${clamp(b.life / b.maxDur, 0, 1)})`; c.lineWidth = 4; c.beginPath(); c.arc(b.x, b.y, Math.max(2, b.r), 0, 7); c.stroke(); }
      c.strokeStyle = "#d6ff64"; c.lineWidth = 2; c.beginPath(); c.moveTo(s.aim.x - 12, s.aim.y); c.lineTo(s.aim.x + 12, s.aim.y); c.moveTo(s.aim.x, s.aim.y - 12); c.lineTo(s.aim.x, s.aim.y + 12); c.stroke();
      if (s.cd > 0) {
        c.strokeStyle = "#ffb86b"; c.lineWidth = 3; c.beginPath(); c.arc(s.aim.x, s.aim.y, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(s.cd / s.cooldown, 0, 1)); c.stroke();
      } else {
        c.strokeStyle = "#d6ff6455"; c.lineWidth = 2; c.beginPath(); c.arc(s.aim.x, s.aim.y, 24, 0, 7); c.stroke();
      }
      text(c, `Wave ${s.wave}${Number.isFinite(s.cfg.waves) ? "/" + s.cfg.waves : ""}`, 22, 26, 17, "#d6ff64", "left");
      text(c, `Cities ${s.cities.filter(x => x.alive).length}/${s.cities.length}`, W - 22, 26, 16, "#8fa0b8", "right");
    }
  });
  function fireShield(s) {
    if (s.done || s.cd > 0) return;
    s.cd = s.cooldown;
    const dx = s.aim.x - W / 2, dy = s.aim.y - 530, len = Math.hypot(dx, dy) || 1;
    s.shots.push({ x: W / 2, y: 530, vx: dx / len * 900, vy: dy / len * 900, tx: s.aim.x, ty: s.aim.y, life: 2, dead: false });
    sfx("shoot");
  }
  function explodeShield(s, x, y, small) {
    if (s.blasts.filter(b => !b.secondary).length > 5) return;
    s.blasts.push({ x, y, r: 0, age: 0, life: small ? 0.24 : 0.4, maxDur: small ? 0.24 : 0.4, max: small ? 34 : 62, secondary: small });
    if (!small) { fx(s, x, y, "#ffe66d", 10, { max: 180 }); sfx("explode"); shake(3); }
  }

  // 9. Neon Pinball
  TGO.def({
    id: "neon-pinball", title: "Neon Pinball", genres: ["arcade", "action"],
    controls: "Left / A or tap the left half for the left flipper. Right / D or tap the right half for the right flipper. Hold Space or touch to charge the launch, release to fire.",
    tutorial: [
      "Hold Space or touch to charge the launch and release to fire the ball.",
      "Light all three cyan targets to start a multiball and score 500.",
      "A new ball has a short ball-save shield. If it drains in time, the ball comes back.",
      "Turbo mode doubles all points and adds a 90 second timer."
    ],
    touch: { dpad: false, action: false },
    modes: [
      { id: "three", label: "3 Balls", desc: "Classic three-ball game." },
      { id: "five", label: "5 Balls", desc: "More balls for a longer game." },
      { id: "turbo", label: "Turbo · 90s", desc: "Double points but the table closes after 90 seconds." }
    ],
    init(s, mode) {
      s.mode = mode || "three";
      s.maxBalls = s.mode === "five" ? 5 : 3; s.lives = s.maxBalls;
      s.mult = s.mode === "turbo" ? 2 : 1; s.timeLeft = s.mode === "turbo" ? 90 : 0;
      s.waiting = true; s.charging = false; s.charge = 0;
      s.balls = []; s.left = false; s.right = false; s.la = 0.45; s.ra = Math.PI - 0.45;
      s.bumpers = [{ x: 300, y: 190, r: 38, cool: 0 }, { x: 660, y: 190, r: 38, cool: 0 }, { x: 480, y: 130, r: 32, cool: 0 }];
      s.targets = [{ x: 170, y: 340, lit: false, cool: 0 }, { x: 790, y: 340, lit: false, cool: 0 }, { x: 480, y: 280, lit: false, cool: 0 }];
      s.ballSave = 12; s.done = false; s.banner = ""; s.bannerT = 0;
      s.ball = newPinball(s, W / 2, 500);
    },
    key(s, k, down, repeat) {
      if (s.done) return;
      if (k === "arrowleft" || k === "a") { s.left = down; return; }
      if (k === "arrowright" || k === "d") { s.right = down; return; }
      if (k === " " || k === "enter") {
        if (s.waiting) { if (down && !repeat) { s.charging = true; s.charge = 0; } if (!down && s.charging) launchPinball(s); }
      }
    },
    down(s, p) {
      if (s.done) return;
      if (s.waiting) { s.charging = true; s.charge = 0; return; }
      if (p.x < W / 2) s.left = true; else s.right = true;
    },
    up(s) {
      if (s.waiting && s.charging) { launchPinball(s); return; }
      s.left = false; s.right = false;
    },
    update(s, dt) {
      if (s.done) return;
      if (s.bannerT > 0) s.bannerT -= dt;
      if (s.charging) s.charge = Math.min(1, s.charge + dt / 0.9);
      s.cd = 0;
      if (s.mode === "turbo") {
        s.timeLeft -= dt;
        if (s.timeLeft <= 0) { s.done = true; end(`Time! Turbo pinball closed at ${Math.floor(TGO.S.score)} points.`); return; }
      }
      const targetL = s.left ? -0.55 : 0.45, targetR = s.right ? Math.PI + 0.55 : Math.PI - 0.45;
      const prevL = s.la, prevR = s.ra;
      s.la += (targetL - s.la) * Math.min(1, dt * 20); s.ra += (targetR - s.ra) * Math.min(1, dt * 20);
      const lv = (s.la - prevL) / Math.max(dt, 0.001), rv = (s.ra - prevR) / Math.max(dt, 0.001);
      for (const b of s.bumpers) b.cool = Math.max(0, b.cool - dt);
      for (const t of s.targets) t.cool = Math.max(0, t.cool - dt);
      if (s.ballSave > 0 && !s.waiting) s.ballSave -= dt;
      if (s.waiting) { s.ball.x = W / 2 - 16; s.ball.y = 500 + s.charge * 0; return; }
      for (let step = 0; step < 3; step++) {
        const d = dt / 3;
        const b = s.ball;
        b.vy += 760 * d; b.x += b.vx * d; b.y += b.vy * d;
        if (b.x - b.r < 52) { b.x = 52 + b.r; b.vx = Math.abs(b.vx) * 0.92; sfx("bounce"); }
        if (b.x + b.r > W - 52) { b.x = W - 52 - b.r; b.vx = -Math.abs(b.vx) * 0.92; sfx("bounce"); }
        if (b.y - b.r < 38) { b.y = 38 + b.r; b.vy = Math.abs(b.vy) * 0.92; }
        for (const bump of s.bumpers) {
          const dx = b.x - bump.x, dy = b.y - bump.y, dist = Math.hypot(dx, dy) || 1;
          if (dist < bump.r + b.r) {
            const nx = dx / dist, ny = dy / dist;
            b.x = bump.x + nx * (bump.r + b.r + 1); b.y = bump.y + ny * (bump.r + b.r + 1);
            const dot = b.vx * nx + b.vy * ny; b.vx -= 1.9 * dot * nx; b.vy -= 1.9 * dot * ny;
            const kick = 120 * (s.mode === "turbo" ? 1.2 : 1);
            b.vx += nx * kick; b.vy += ny * kick;
            if (bump.cool <= 0) {
              bump.cool = 0.25; const pts = 100 * s.mult; add(pts);
              fx(s, bump.x, bump.y, "#ffe66d", 8, { max: 160 }); sfx("hit");
            }
          }
        }
        for (const t of s.targets) {
          if (Math.hypot(b.x - t.x, b.y - t.y) < b.r + 18) {
            const dx = b.x - t.x, dy = b.y - t.y, dist = Math.hypot(dx, dy) || 1;
            b.x = t.x + dx / dist * (b.r + 19); b.y = t.y + dy / dist * (b.r + 19);
            const dot = b.vx * dx / dist + b.vy * dy / dist; b.vx -= 1.8 * dot * dx / dist; b.vy -= 1.8 * dot * dy / dist;
            if (!t.lit && t.cool <= 0) {
              t.lit = true; t.cool = 0.4; const pts = 50 * s.mult; add(pts);
              fx(s, t.x, t.y, "#6ee7f2", 8, { max: 140 }); sfx("score");
              if (s.targets.every(x => x.lit)) {
                s.targets.forEach(x => { x.lit = false; x.cool = 0.3; });
                add(500 * s.mult);
                if (s.balls.length < 1 || s.balls.length === 1) { s.ball = newPinball(s, W / 2 + 30, 220); s.waiting = false; }
                s.banner = "MULTIBALL!"; s.bannerT = 1.6; shake(8); sfx("power");
                float(s, `Multiball +${500 * s.mult}`, W / 2, 250, "#ffe66d");
              }
            }
          }
        }
        collideFlipper(b, W / 2 - 140, 505, 140, s.la, lv, 1);
        collideFlipper(b, W / 2 + 140, 505, 140, s.ra, rv, -1);
        if (b.y - b.r > H + 20) {
          if (s.ballSave > 0) {
            s.ball = newPinball(s, W / 2, 440); s.ball.vy = -520; s.ballSave = 0;
            s.banner = "BALL SAVED!"; s.bannerT = 1.2; sfx("power");
            float(s, "Ball saved", W / 2, 320, "#8cff98");
            break;
          }
          s.lives--;
          sfx("hurt"); shake(8);
          if (s.lives <= 0) { s.done = true; end(`Pinball over — ${Math.floor(TGO.S.score)} points.`); return; }
          s.waiting = true; s.charging = false; s.charge = 0; s.left = false; s.right = false;
          s.ball = newPinball(s, W / 2 - 16, 500); s.ball.vx = 0; s.ball.vy = 0;
          s.ballSave = 12;
          break;
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#080b18"; c.fillRect(0, 0, W, H);
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#1a1640"); g.addColorStop(1, "#0a0f22"); c.fillStyle = g; c.fillRect(52, 38, W - 104, H - 38);
      c.strokeStyle = "#b06bff88"; c.lineWidth = 5; c.strokeRect(52, 38, W - 104, H - 38);
      for (const b of s.bumpers) {
        c.fillStyle = b.cool > 0 ? "#ffe66d" : "#b06bff"; c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fill();
        c.strokeStyle = "#ffffff55"; c.lineWidth = 4; c.beginPath(); c.arc(b.x, b.y, b.r - 5, 0, 7); c.stroke();
        c.fillStyle = "#ffffff66"; c.beginPath(); c.arc(b.x, b.y, 8, 0, 7); c.fill();
      }
      for (const t of s.targets) {
        c.fillStyle = t.lit ? "#ffe66d" : "#6ee7f2"; roundRect(c, t.x - 28, t.y - 10, 56, 20, 7); c.fill();
      }
      c.strokeStyle = "#d6ff64"; c.lineWidth = 16; c.lineCap = "round";
      c.beginPath(); c.moveTo(W / 2 - 140, 505); c.lineTo(W / 2 - 140 + Math.cos(s.la) * 140, 505 + Math.sin(s.la) * 140); c.stroke();
      c.beginPath(); c.moveTo(W / 2 + 140, 505); c.lineTo(W / 2 + 140 + Math.cos(s.ra) * 140, 505 + Math.sin(s.ra) * 140); c.stroke();
      c.fillStyle = "#ffffff"; c.beginPath(); c.arc(s.ball.x, s.ball.y, s.ball.r, 0, 7); c.fill();
      c.fillStyle = "#8fa0b8"; c.beginPath(); c.arc(s.ball.x - 3, s.ball.y - 3, 3, 0, 7); c.fill();
      text(c, `Balls ${s.lives}`, 74, 24, 15, "#8fa0b8", "left");
      if (s.balls.length || s.targets.every(t => t.lit)) text(c, `Multiball`, W / 2, 24, 14, "#ffe66d");
      if (s.mode === "turbo") text(c, `Time ${Math.max(0, Math.ceil(s.timeLeft))}s`, W - 74, 24, 15, s.timeLeft < 15 ? "#ff6b6b" : "#d6ff64", "right");
      if (s.waiting) {
        text(c, "Hold Space or touch to charge · release to launch", W / 2, 360, 17, "#d6ff64");
        c.fillStyle = "#ffffff26"; roundRect(c, W / 2 - 110, 392, 220, 16, 8); c.fill();
        c.fillStyle = s.charge > 0.85 ? "#ff6b6b" : "#d6ff64"; roundRect(c, W / 2 - 110, 392, 220 * Math.max(0.05, s.charge), 16, 8); c.fill();
      }
      if (s.ballSave > 0 && !s.waiting) text(c, `Ball save ${Math.ceil(s.ballSave)}s`, W / 2, 24, 13, "#8cff98");
      if (s.bannerT > 0) text(c, s.banner, W / 2, 270, 34, "#ffe66d");
    }
  });
  function newPinball(s, x, y) {
    return { x, y, vx: 0, vy: 0, r: 11 };
  }
  function collideFlipper(b, px, py, len, angle, angVel, side) {
    const ex = px + Math.cos(angle) * len, ey = py + Math.sin(angle) * len;
    const dx = ex - px, dy = ey - py, l2 = dx * dx + dy * dy;
    const t = clamp(((b.x - px) * dx + (b.y - py) * dy) / l2, 0, 1);
    const cx = px + dx * t, cy = py + dy * t, ox = b.x - cx, oy = b.y - cy, dist = Math.hypot(ox, oy) || 0.001;
    const minDist = b.r + 10;
    if (dist < minDist) {
      const nx = ox / dist, ny = oy / dist;
      b.x = cx + nx * minDist; b.y = cy + ny * minDist;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) { b.vx -= 1.85 * vn * nx; b.vy -= 1.85 * vn * ny; }
      if (Math.abs(angVel) > 0.6) { b.vx += side * Math.cos(angle + Math.PI / 2) * -angVel * 35; b.vy -= Math.abs(angVel) * 55; }
      const speed = Math.hypot(b.vx, b.vy), cap = 1250;
      if (speed > cap) { b.vx = b.vx / speed * cap; b.vy = b.vy / speed * cap; }
      if (Math.abs(angVel) > 1.2) sfx("hit");
    }
  }
  function launchPinball(s) {
    s.waiting = false; s.charging = false;
    const power = 0.45 + s.charge * 0.55;
    s.ball.x = W / 2 - 16; s.ball.y = 455;
    s.ball.vx = rand(-200, 200) * power; s.ball.vy = -(520 + power * 360);
    s.charge = 0; s.ballSave = 12;
    sfx("shoot");
  }

  // 10. Tower Stack
  TGO.def({
    id: "tower-stack", title: "Tower Stack", genres: ["arcade", "action"],
    controls: "Press Space, click, tap, or use DROP to place the moving block. Align it with the block below to keep the full width.",
    tutorial: [
      "The moving block slides left and right. Drop it over the block below.",
      "Overlap keeps the overlapping part. A near-perfect drop keeps the full width and builds a combo.",
      "A complete miss costs one life. Lose all lives and the tower falls.",
      "Each block makes the next one faster."
    ],
    touch: { dpad: false, actions: [{ key: " ", label: "DROP" }] },
    modes: [
      { id: "normal", label: "Normal", desc: "Three lives and a steady speed ramp." },
      { id: "hard", label: "Hard", desc: "Two lives, a faster start and quick speed growth." },
      { id: "zen", label: "Zen", desc: "Three lives, slow blocks and no speed growth." }
    ],
    init(s, mode) {
      s.mode = mode || "normal";
      s.maxLives = s.mode === "hard" ? 2 : 3; s.lives = s.maxLives;
      s.speedBase = s.mode === "hard" ? 300 : s.mode === "zen" ? 165 : 220;
      s.growth = s.mode === "zen" ? 0 : s.mode === "hard" ? 22 : 14;
      s.blocks = [{ x: W / 2 - 140, y: 540, w: 280, h: 44 }];
      s.combo = 0; s.flash = 0; s.flashPerfect = 0; s.done = false;
      s.bestHeight = load("best-height" + s.mode, 0);
      spawnStack(s);
    },
    down(s) { dropStack(s); },
    press(s, k) { if (k === " " || k === "z" || k === "enter") dropStack(s); },
    update(s, dt) {
      if (s.done) return;
      s.flash = Math.max(0, s.flash - dt); s.flashPerfect = Math.max(0, s.flashPerfect - dt);
      const speed = Math.min(620, s.speedBase + (s.blocks.length - 1) * s.growth);
      s.cur.x += s.dir * speed * dt;
      if (s.cur.x > W - 60 - s.cur.w) { s.cur.x = W - 60 - s.cur.w; s.dir = -1; }
      if (s.cur.x < 60) { s.cur.x = 60; s.dir = 1; }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#121a30"); g.addColorStop(1, "#070b14"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 26; i++) { c.fillStyle = "#ffffff12"; c.fillRect((i * 173) % W, (i * 71 + TGO.S.time * 8) % H, 2, 2); }
      c.fillStyle = "#ffffff08"; c.fillRect(0, 574, W, 26);
      c.fillStyle = "#ffffff08"; c.fillRect(0, 0, W, 52);
      const prev = s.blocks[s.blocks.length - 1];
      if (s.cur) {
        c.strokeStyle = "#ffffff28"; c.setLineDash([8, 8]); c.lineWidth = 2;
        c.strokeRect(prev.x, s.cur.y, prev.w, 44); c.setLineDash([]);
      }
      s.blocks.forEach((b, i) => {
        c.fillStyle = `hsl(${(190 + i * 7) % 360}, 72%, ${52 - (i % 3) * 3}%)`; roundRect(c, b.x, b.y, b.w, b.h, 7); c.fill();
        c.fillStyle = "#ffffff30"; roundRect(c, b.x + 5, b.y + 5, Math.max(0, b.w - 10), 6, 3); c.fill();
      });
      if (s.cur) {
        c.fillStyle = `hsl(${(190 + s.blocks.length * 7) % 360}, 85%, 64%)`; roundRect(c, s.cur.x, s.cur.y, s.cur.w, s.cur.h, 7); c.fill();
        c.fillStyle = "#ffffff55"; roundRect(c, s.cur.x + 5, s.cur.y + 5, Math.max(0, s.cur.w - 10), 6, 3); c.fill();
      }
      if (s.flash > 0) { c.fillStyle = `rgba(255,107,107,${s.flash * 1.4})`; c.fillRect(0, 0, W, H); }
      if (s.flashPerfect > 0) { c.fillStyle = `rgba(214,255,100,${s.flashPerfect * 1.4})`; c.fillRect(0, 0, W, H); }
      text(c, `Height ${s.blocks.length - 1} · Best ${s.bestHeight}`, W / 2, 26, 17, "#d6ff64");
      text(c, "♥ ".repeat(s.lives), 24, 26, 16, "#ff6b6b", "left");
      if (s.combo > 1) text(c, `Perfect ×${s.combo}`, W - 24, 26, 15, "#ffe66d", "right");
      text(c, s.mode === "hard" ? "HARD" : s.mode === "zen" ? "ZEN" : "NORMAL", W - 24, H - 16, 12, "#6f8199", "right");
    }
  });
  function spawnStack(s) {
    const prev = s.blocks[s.blocks.length - 1];
    const y = prev.y - 44;
    const fromLeft = s.blocks.length % 2 === 1;
    s.cur = { x: fromLeft ? 60 : W - 60 - prev.w, y, w: prev.w, h: 44 };
    s.dir = fromLeft ? 1 : -1;
  }
  function dropStack(s) {
    if (s.done || !s.cur) return;
    const prev = s.blocks[s.blocks.length - 1];
    const left = Math.max(s.cur.x, prev.x), right = Math.min(s.cur.x + s.cur.w, prev.x + prev.w);
    const overlap = right - left;
    if (overlap <= 6) {
      s.lives--; s.combo = 0; s.flash = 0.35; shake(12); sfx("hurt");
      fx(s, s.cur.x + s.cur.w / 2, s.cur.y + 22, "#ff6b6b", 16, { max: 220 });
      float(s, "Missed! -1 life", s.cur.x + s.cur.w / 2, s.cur.y - 10, "#ff8fb3");
      if (s.lives <= 0) {
        s.done = true;
        end(`Tower collapsed after ${s.blocks.length - 1} blocks. Score ${Math.floor(TGO.S.score)}.`);
        return;
      }
      spawnStack(s);
      return;
    }
    const perfect = Math.abs(s.cur.x - prev.x) < 7 && Math.abs(s.cur.w - prev.w) < 7;
    let placed;
    if (perfect) {
      s.combo += 1;
      const bonus = 20 * Math.min(s.combo, 8);
      add(10 + bonus);
      s.flashPerfect = 0.25;
      placed = { x: prev.x, y: s.cur.y, w: prev.w, h: 44 };
      fx(s, placed.x + placed.w / 2, placed.y + 22, "#d6ff64", 18, { max: 200 });
      float(s, s.combo > 1 ? `PERFECT ×${s.combo} +${10 + bonus}` : `PERFECT +${10 + bonus}`, placed.x + placed.w / 2, placed.y - 12, "#d6ff64");
      sfx("power"); shake(3);
    } else {
      s.combo = 0;
      add(10);
      placed = { x: left, y: s.cur.y, w: overlap, h: 44 };
      fx(s, left, placed.y + 22, "#6ee7f2", 8, { max: 130 });
      sfx("hit"); shake(2);
    }
    s.blocks.push(placed);
    if (placed.y < 110) { const shift = 110 - placed.y; for (const b of s.blocks) b.y += shift; }
    const height = s.blocks.length - 1;
    if (height > s.bestHeight) { s.bestHeight = height; save("best-height" + s.mode, height); }
    spawnStack(s);
  }

  // 11. Mini Putt
  TGO.def({
    id: "mini-putt", title: "Mini Putt", genres: ["sports", "arcade"],
    controls: "Drag from the ball and release to putt. Or use Left / Right to aim and hold Space to charge, then release. Each course has nine holes with a par.",
    tutorial: [
      "Longer drags hit harder. The dashed line shows your aim.",
      "Sand slows the ball. Water adds one penalty stroke and puts the ball back at the start.",
      "Green boost pads shoot the ball forward. Use them to reach tough holes.",
      "Finish within three strokes over total par to win the course."
    ],
    touch: { dpad: false, action: false },
    modes: [
      { id: "coast", label: "Mint Coast", desc: "Nine friendly holes. No water." },
      { id: "dunes", label: "Sunset Dunes", desc: "Nine holes with sand, water and boost pads." },
      { id: "peaks", label: "Neon Peaks", desc: "Nine tough holes with lots of hazards." },
      { id: "party3", label: "3 Holes", desc: "A quick three-hole sprint for parties. Finish within three strokes of par to win." }
    ],
    init(s, mode) {
      const quick = mode === "party3";
      s.mode = quick ? "coast" : (mode || "coast");
      s.bestKey = quick ? "party3" : s.mode;
      s.courseName = quick ? "Party Sprint (3 holes)" : s.mode === "dunes" ? "Sunset Dunes" : s.mode === "peaks" ? "Neon Peaks" : "Mint Coast";
      s.layouts = [
        { start: { x: 200, y: 480 }, hole: { x: 740, y: 150 }, par: 2, walls: [{ x: 430, y: 280, w: 80, h: 140 }] },
        { start: { x: 200, y: 500 }, hole: { x: 250, y: 140 }, par: 3, walls: [{ x: 500, y: 100, w: 80, h: 190 }, { x: 300, y: 330, w: 180, h: 60 }] },
        { start: { x: 200, y: 470 }, hole: { x: 760, y: 480 }, par: 3, walls: [{ x: 390, y: 250, w: 240, h: 60 }, { x: 580, y: 360, w: 60, h: 140 }] },
        { start: { x: 200, y: 500 }, hole: { x: 760, y: 150 }, par: 3, walls: [{ x: 400, y: 200, w: 70, h: 220 }, { x: 560, y: 420, w: 170, h: 56 }] },
        { start: { x: 480, y: 510 }, hole: { x: 700, y: 140 }, par: 3, walls: [{ x: 520, y: 300, w: 70, h: 170 }] },
        { start: { x: 180, y: 300 }, hole: { x: 780, y: 300 }, par: 3, walls: [{ x: 360, y: 120, w: 70, h: 150 }, { x: 360, y: 360, w: 70, h: 150 }, { x: 580, y: 210, w: 70, h: 210 }] },
        { start: { x: 250, y: 500 }, hole: { x: 720, y: 130 }, par: 4, walls: [{ x: 420, y: 320, w: 220, h: 56 }, { x: 420, y: 120, w: 56, h: 140 }] },
        { start: { x: 160, y: 160 }, hole: { x: 800, y: 470 }, par: 3, walls: [{ x: 300, y: 200, w: 60, h: 240 }, { x: 520, y: 120, w: 60, h: 240 }, { x: 620, y: 400, w: 60, h: 140 }] },
        { start: { x: 480, y: 520 }, hole: { x: 480, y: 120 }, par: 4, walls: [{ x: 230, y: 300, w: 160, h: 60 }, { x: 570, y: 300, w: 160, h: 60 }, { x: 430, y: 200, w: 100, h: 50 }] }
      ];
      if (quick) s.layouts = s.layouts.slice(0, 3);
      s.free = [
        { x: 160, y: 180, w: 110, h: 90 }, { x: 700, y: 300, w: 110, h: 90 }, { x: 640, y: 100, w: 120, h: 70 },
        { x: 140, y: 330, w: 80, h: 70 }, { x: 740, y: 430, w: 90, h: 80 }
      ];
      s.loose = [
        { x: 470, y: 470, w: 80, h: 56, vx: 0, vy: -560 }, { x: 180, y: 430, w: 80, h: 56, vx: 480, vy: -120 },
        { x: 700, y: 140, w: 80, h: 56, vx: -480, vy: 120 }
      ];
      s.holes = s.layouts.map((l, i) => {
        const F = s.free;
        if (s.mode === "coast") return { ...l, sand: [], water: [], boosters: [] };
        if (s.mode === "dunes") return {
          ...l,
          sand: i % 3 === 0 ? [F[0]] : i % 3 === 1 ? [F[1]] : [F[0], F[3]],
          water: i % 4 === 3 ? [F[2]] : [],
          boosters: i === 2 || i === 5 ? [s.loose[0]] : []
        };
        return {
          ...l,
          sand: [F[1], F[4]],
          water: [i % 3 === 0 ? F[0] : i % 3 === 1 ? F[2] : F[3]],
          boosters: [i % 2 === 0 ? s.loose[1] : s.loose[2]]
        };
      });
      s.pars = s.holes.map(h => h.par);
      s.totalPar = s.pars.reduce((a, b) => a + b, 0);
      s.hole = 0; s.strokes = 0; s.total = 0; s.done = false; s.bestTotal = load("best-" + s.bestKey, 0);
      s.left = 112; s.right = 848; s.top = 66; s.bottom = 548;
      loadPutt(s);
    },
    down(s, p) { if (s.done || s.moving || s.pending) return; s.aim = { x: p.x, y: p.y }; s.aiming = true; s.usingPointer = true; s.kCharging = false; },
    move(s, p) { if (s.aiming) s.aim = { x: p.x, y: p.y }; },
    up(s) {
      if (!s.aiming || s.done || s.moving || s.pending) { s.aiming = false; return; }
      s.aiming = false;
      const dx = s.aim.x - s.ball.x, dy = s.aim.y - s.ball.y, dist = Math.hypot(dx, dy);
      if (dist < 12) return;
      putt(s, dx / dist, clamp(dist, 30, 230) / 230);
    },
    key(s, k, down, repeat) {
      if (s.done || s.moving || s.pending) return;
      if (k === " " || k === "enter") {
        if (down && !repeat) { s.kCharging = true; s.kCharge = 0; s.usingPointer = false; }
        else if (!down && s.kCharging) { s.kCharging = false; putt(s, Math.cos(s.kAngle), Math.sin(s.kAngle), Math.max(0.2, s.kCharge)); }
      }
    },
    update(s, dt) {
      if (s.done) return;
      if (s.pending > 0) {
        s.pending -= dt;
        if (s.pending <= 0) nextHole(s);
        return;
      }
      const b = s.ball;
      if (!s.moving) {
        if (!s.usingPointer) {
          if (key("arrowleft", "a")) s.kAngle -= 2.2 * dt;
          if (key("arrowright", "d")) s.kAngle += 2.2 * dt;
        }
        if (s.kCharging) s.kCharge = Math.min(1, s.kCharge + dt / 0.9);
        return;
      }
      s.bounceCd = Math.max(0, (s.bounceCd || 0) - dt);
      const hole = s.holes[s.hole];
      for (let step = 0; step < 4; step++) {
        const d = dt / 4;
        b.x += b.vx * d; b.y += b.vy * d;
        if (b.x - b.r < s.left) { b.x = s.left + b.r; b.vx = Math.abs(b.vx) * 0.82; wallBounce(s, b.x, b.y); }
        if (b.x + b.r > s.right) { b.x = s.right - b.r; b.vx = -Math.abs(b.vx) * 0.82; wallBounce(s, b.x, b.y); }
        if (b.y - b.r < s.top) { b.y = s.top + b.r; b.vy = Math.abs(b.vy) * 0.82; wallBounce(s, b.x, b.y); }
        if (b.y + b.r > s.bottom) { b.y = s.bottom - b.r; b.vy = -Math.abs(b.vy) * 0.82; wallBounce(s, b.x, b.y); }
        for (const w of hole.walls) {
          if (b.x + b.r > w.x && b.x - b.r < w.x + w.w && b.y + b.r > w.y && b.y - b.r < w.y + w.h) {
            const ox = Math.min(b.x + b.r - w.x, w.x + w.w - (b.x - b.r));
            const oy = Math.min(b.y + b.r - w.y, w.y + w.h - (b.y - b.r));
            if (ox < oy) { b.x += (b.x < w.x + w.w / 2 ? -ox : ox); b.vx *= -0.82; }
            else { b.y += (b.y < w.y + w.h / 2 ? -oy : oy); b.vy *= -0.82; }
            wallBounce(s, b.x, b.y);
          }
        }
        for (const w of hole.water) {
          if (b.x > w.x && b.x < w.x + w.w && b.y > w.y && b.y < w.y + w.h) {
            s.strokes++; s.penalty = true; sfx("hurt"); shake(5);
            fx(s, b.x, b.y, "#6ee7f2", 16, { max: 200 }); float(s, "Water +1", b.x, b.y - 16, "#6ee7f2");
            const st = s.layouts[s.hole].start;
            b.x = st.x; b.y = st.y; b.vx = 0; b.vy = 0; s.moving = false; s.aiming = false;
            return;
          }
        }
        let inSand = false;
        for (const sd of hole.sand) if (b.x > sd.x && b.x < sd.x + sd.w && b.y > sd.y && b.y < sd.y + sd.h) inSand = true;
        if (inSand) { const slow = Math.exp(-4.3 * d); b.vx *= slow; b.vy *= slow; }
        else { const slow = Math.exp(-2.05 * d); b.vx *= slow; b.vy *= slow; }
        for (const bp of hole.boosters) {
          if (b.x > bp.x && b.x < bp.x + bp.w && b.y > bp.y && b.y < bp.y + bp.h) {
            b.vx += bp.vx * d * 6; b.vy += bp.vy * d * 6;
            const sp = Math.hypot(b.vx, b.vy), cap = 1250;
            if (sp > cap) { b.vx = b.vx / sp * cap; b.vy = b.vy / sp * cap; }
            if (!s.boostFx || TGO.S.time - s.boostFx > 0.2) { s.boostFx = TGO.S.time; sfx("power"); fx(s, b.x, b.y, "#8cff98", 5, { max: 120 }); }
          }
        }
        const hv = s.holes[s.hole].hole, hd = Math.hypot(b.x - hv.x, b.y - hv.y);
        if (hd < 15 && Math.hypot(b.vx, b.vy) < 430) { holeOut(s); return; }
      }
      if (Math.hypot(b.vx, b.vy) < 9) {
        b.vx = 0; b.vy = 0; s.moving = false;
        if (s.strokes >= 8) {
          float(s, "Pick up · +8", b.x, b.y - 16, "#ff8fb3"); s.total += 8; s.pending = 0.8; s.pendingKind = "pickup"; sfx("bounce");
        }
      }
    },
    draw(s, c) {
      const hole = s.holes[s.hole];
      const dark = s.mode === "peaks";
      c.fillStyle = dark ? "#101426" : s.mode === "dunes" ? "#241a12" : "#10231a"; c.fillRect(0, 0, W, H);
      const g = c.createLinearGradient(0, 60, 0, 570);
      if (dark) { g.addColorStop(0, "#3b3f8f"); g.addColorStop(1, "#232861"); }
      else if (s.mode === "dunes") { g.addColorStop(0, "#c98a52"); g.addColorStop(1, "#9b6538"); }
      else { g.addColorStop(0, "#2f8f5a"); g.addColorStop(1, "#1b6b43"); }
      c.fillStyle = g; roundRect(c, 100, 54, 760, 506, 22); c.fill();
      c.strokeStyle = dark ? "#b06bff66" : "#8cff9844"; c.lineWidth = 4; roundRect(c, 100, 54, 760, 506, 22); c.stroke();
      c.strokeStyle = "#ffffff0d"; c.lineWidth = 1;
      for (let x = 140; x < 840; x += 56) { c.beginPath(); c.moveTo(x, 60); c.lineTo(x, 554); c.stroke(); }
      for (const w of hole.sand) { c.fillStyle = "#d9c27a"; roundRect(c, w.x, w.y, w.w, w.h, 14); c.fill(); c.fillStyle = "#c2a86255"; for (let i = 0; i < 6; i++) c.fillRect(w.x + 12 + (i * 37) % Math.max(1, w.w - 24), w.y + 14 + (i * 29) % Math.max(1, w.h - 24), 5, 3); }
      for (const w of hole.water) { c.fillStyle = "#1b76b8"; roundRect(c, w.x, w.y, w.w, w.h, 14); c.fill(); c.strokeStyle = "#8fd8ff66"; c.lineWidth = 2; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(w.x + 12, w.y + 18 + i * 20 + Math.sin(TGO.S.time * 3 + i) * 3); c.lineTo(w.x + w.w - 12, w.y + 18 + i * 20 + Math.sin(TGO.S.time * 3 + i) * 3); c.stroke(); } }
      for (const bp of hole.boosters) {
        c.fillStyle = "#8cff98"; roundRect(c, bp.x, bp.y, bp.w, bp.h, 12); c.fill();
        const ang = Math.atan2(bp.vy, bp.vx);
        c.save(); c.translate(bp.x + bp.w / 2, bp.y + bp.h / 2); c.rotate(ang);
        c.fillStyle = "#0b1018"; for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(i * 18 - 10, -12); c.lineTo(i * 18 + 6, 0); c.lineTo(i * 18 - 10, 12); c.closePath(); c.fill(); }
        c.restore();
      }
      for (const w of hole.walls) { c.fillStyle = dark ? "#5b4a86" : "#7b4a2b"; roundRect(c, w.x, w.y, w.w, w.h, 10); c.fill(); c.fillStyle = dark ? "#806bb8" : "#a86a3c"; roundRect(c, w.x + 4, w.y + 4, w.w - 8, 7, 4); c.fill(); }
      const hv = hole.hole;
      c.fillStyle = "#06110c"; c.beginPath(); c.arc(hv.x, hv.y, 18, 0, 7); c.fill();
      c.strokeStyle = "#d6ff64"; c.lineWidth = 3; c.beginPath(); c.arc(hv.x, hv.y, 19, 0, 7); c.stroke();
      c.strokeStyle = "#ffffff"; c.lineWidth = 3; c.beginPath(); c.moveTo(hv.x, hv.y); c.lineTo(hv.x, hv.y - 52); c.stroke();
      c.fillStyle = "#ff6b6b"; c.beginPath(); c.moveTo(hv.x, hv.y - 52); c.lineTo(hv.x + 34, hv.y - 42); c.lineTo(hv.x, hv.y - 30); c.closePath(); c.fill();
      if (!s.moving && !s.pending) {
        let dx, dy, len;
        if (s.aiming) { dx = s.aim.x - s.ball.x; dy = s.aim.y - s.ball.y; const dist = Math.hypot(dx, dy) || 1; len = clamp(dist, 20, 230); dx /= dist; dy /= dist; }
        else { dx = Math.cos(s.kAngle); dy = Math.sin(s.kAngle); len = 50 + (s.kCharging ? s.kCharge : 0) * 180; }
        c.strokeStyle = "#ffffffcc"; c.lineWidth = 3; c.setLineDash([9, 8]);
        c.beginPath(); c.moveTo(s.ball.x, s.ball.y); c.lineTo(s.ball.x + dx * len, s.ball.y + dy * len); c.stroke(); c.setLineDash([]);
        if (!s.usingPointer) {
          c.fillStyle = "#ffffff26"; roundRect(c, 350, 566, 260, 14, 7); c.fill();
          c.fillStyle = s.kCharge > 0.85 ? "#ff6b6b" : "#d6ff64"; roundRect(c, 350, 566, 260 * (s.kCharging ? s.kCharge : 0), 14, 7); c.fill();
        }
      }
      if (!s.pending) { c.fillStyle = "#f4f7fb"; c.beginPath(); c.arc(s.ball.x, s.ball.y, s.ball.r, 0, 7); c.fill(); c.fillStyle = "#ffffff80"; c.beginPath(); c.arc(s.ball.x - 4, s.ball.y - 4, 4, 0, 7); c.fill(); }
      text(c, `${s.courseName} · Hole ${s.hole + 1}/${s.holes.length} · Par ${hole.par}`, W / 2, 26, 16, "#d6ff64");
      text(c, `Strokes ${s.strokes} · Total ${s.total} · Best ${s.bestTotal || "—"}`, 22, H - 18, 13, "#b7c3d4", "left");
      text(c, `Course par ${s.totalPar}`, W - 22, H - 18, 13, "#8fa0b8", "right");
      if (s.pending && s.pendingKind === "pickup") text(c, "8 strokes — moving on", W / 2, 300, 22, "#ff8fb3");
    }
  });
  function wallBounce(s, x, y) {
    if ((s.bounceCd || 0) > 0) return;
    s.bounceCd = 0.09; sfx("bounce"); fx(s, x, y, "#ffffff", 3, { max: 80, lifeMax: 0.25 });
  }
  function putt(s, ux, uy, powerFrac) {
    const speed = 260 + powerFrac * 940;
    s.ball.vx = ux * speed; s.ball.vy = uy * speed;
    s.moving = true; s.strokes++; s.total++; s.aiming = false; s.kCharging = false; s.kCharge = 0;
    sfx("hit"); fx(s, s.ball.x, s.ball.y, "#d6ff64", 5, { max: 90, lifeMax: 0.25 });
  }
  function holeOut(s) {
    const par = s.holes[s.hole].par, strokes = s.strokes;
    const diff = strokes - par;
    const bonus = diff <= -2 ? 150 : diff === -1 ? 80 : diff === 0 ? 40 : diff === 1 ? 10 : 0;
    const pts = 100 + bonus;
    add(pts);
    s.ball.vx = 0; s.ball.vy = 0; s.moving = false;
    fx(s, s.holes[s.hole].hole.x, s.holes[s.hole].hole.y, "#d6ff64", 20, { max: 220 });
    float(s, diff <= -2 ? `EAGLE! +${pts}` : diff === -1 ? `BIRDIE! +${pts}` : diff === 0 ? `PAR +${pts}` : `+${pts}`, s.holes[s.hole].hole.x, s.holes[s.hole].hole.y - 36, diff <= 0 ? "#d6ff64" : "#ffe66d");
    sfx(diff < 0 ? "coin" : "score");
    s.pending = 0.85; s.pendingKind = "next";
  }
  function nextHole(s) {
    s.hole++; s.strokes = 0;
    if (s.hole >= s.holes.length) {
      s.hole = s.holes.length - 1; s.done = true;
      if (!s.bestTotal || s.total < s.bestTotal) { s.bestTotal = s.total; save("best-" + (s.bestKey || s.mode), s.total); }
      const diff = s.total - s.totalPar;
      if (diff <= 3) {
        add(Math.max(0, (6 - Math.max(0, diff)) * 40));
        win(`${s.courseName} complete! ${s.total} strokes (par ${s.totalPar}).`);
      } else {
        end(`${s.courseName} complete. ${s.total} strokes — ${diff} over par. Try again for a lower score.`);
      }
      return;
    }
    loadPutt(s);
  }
  function loadPutt(s) {
    const hole = s.holes[s.hole], start = s.layouts[s.hole].start;
    s.walls = hole.walls;
    s.ball = { x: start.x, y: start.y, vx: 0, vy: 0, r: 12 };
    s.moving = false; s.aiming = false; s.kCharging = false; s.kCharge = 0; s.strokes = s.strokes || 0;
    s.pending = 0; s.pendingKind = ""; s.usingPointer = false;
    s.aim = { x: start.x, y: start.y };
    s.kAngle = Math.atan2(hole.hole.y - start.y, hole.hole.x - start.x);
  }

  // 12. Bullseye Archery
  TGO.def({
    id: "bullseye-archery", title: "Bullseye Archery", genres: ["sports"],
    controls: "Aim with the pointer, finger, or arrow keys. Hold click, touch, or Space to charge, then release to shoot. The target moves and the wind pushes the arrow.",
    tutorial: [
      "Hold longer to charge a flatter, faster shot. Release to fire.",
      "Aim into the wind. The wind arrow shows which way the arrow will drift.",
      "Gold centre is 10 points. Two gold hits in a row add a streak bonus.",
      "Score at least 30 with five arrows, or 60 with ten arrows, to win."
    ],
    touch: { dpad: false, action: false },
    modes: [
      { id: "five", label: "5 Arrows", desc: "Five arrows. Score 30 or more to win." },
      { id: "ten", label: "10 Arrows", desc: "Ten arrows. Score 60 or more to win." },
      { id: "storm", label: "Storm", desc: "Five arrows, strong wind and a faster target." }
    ],
    init(s, mode) {
      s.mode = mode || "five";
      s.startArrows = s.mode === "ten" ? 10 : 5;
      s.target = s.mode === "ten" ? 60 : 30;
      s.windMax = s.mode === "storm" ? 150 : 75;
      s.targetSpeed = s.mode === "storm" ? 1.85 : 1.15;
      s.targetAmp = s.mode === "storm" ? 130 : 115;
      s.arrows = s.startArrows; s.total = 0; s.scorePts = 0;
      s.charging = false; s.charge = 0; s.flying = null; s.stuck = []; s.done = false;
      s.aim = { x: 800, y: 300 }; s.targetY = 300; s.targetT = 0; s.wind = rand(-s.windMax, s.windMax);
      s.flash = 0; s.streak = 0; s.lastPts = null; s.lastT = 0;
    },
    down(s, p) { if (s.done || s.flying) return; s.charging = true; s.charge = 0; s.aim = { x: p.x, y: p.y }; },
    move(s, p) { if (!s.flying) s.aim = { x: clamp(p.x, 120, 860), y: clamp(p.y, 60, 520) }; },
    up(s) { if (s.charging && !s.done && !s.flying) { fireArrow(s); } s.charging = false; },
    key(s, k, down, repeat) {
      if (s.done || s.flying) return;
      if (k === " " || k === "enter") {
        if (down && !repeat) { s.charging = true; s.charge = 0; }
        if (!down && s.charging) { fireArrow(s); s.charging = false; }
      }
    },
    update(s, dt) {
      if (s.lastT > 0) s.lastT -= dt;
      if (s.done) return;
      s.targetT += dt * s.targetSpeed;
      s.targetY = 300 + Math.sin(s.targetT) * s.targetAmp;
      s.flash = Math.max(0, s.flash - dt);
      if (!s.flying) {
        if (key("arrowleft", "a")) s.aim.x = clamp(s.aim.x - 360 * dt, 120, 860);
        if (key("arrowright", "d")) s.aim.x = clamp(s.aim.x + 360 * dt, 120, 860);
        if (key("arrowup", "w")) s.aim.y = clamp(s.aim.y - 360 * dt, 60, 520);
        if (key("arrowdown", "s")) s.aim.y = clamp(s.aim.y + 360 * dt, 60, 520);
      }
      if (s.charging) s.charge = Math.min(1, s.charge + dt / 1.1);
      if (s.flying) {
        const a = s.flying;
        a.vx += s.wind * 0.9 * dt; a.vy += 260 * dt; a.x += a.vx * dt; a.y += a.vy * dt;
        if (a.x >= 800) {
          const yAt = a.y;
          const diff = Math.abs(yAt - s.targetY);
          const pts = diff < 18 ? 10 : diff < 42 ? 8 : diff < 72 ? 6 : diff < 105 ? 4 : diff < 145 ? 2 : 0;
          s.total += pts; s.lastPts = pts; s.lastT = 1.2;
          if (pts === 10) { s.streak += 1; if (s.streak > 1) { const b = 5 * (s.streak - 1); add(b); float(s, `Streak ×${s.streak} +${b}`, 740, s.targetY - 46, "#ffe66d"); } } else s.streak = 0;
          if (pts) { add(pts * 10); sfx(pts === 10 ? "power" : "score"); fx(s, 800, yAt, pts === 10 ? "#ffe66d" : "#d6ff64", 8 + pts, { max: 160 }); if (pts === 10) shake(5); }
          else sfx("bounce");
          float(s, pts ? `+${pts * 10}` : "Miss", 790, yAt - 22, pts === 10 ? "#ffe66d" : pts ? "#d6ff64" : "#ff8fb3");
          s.stuck.push({ y: clamp(yAt, 60, 540), score: pts });
          s.flying = null; s.flash = pts === 10 ? 0.28 : 0.1; s.wind = rand(-s.windMax, s.windMax); s.arrows--;
          if (s.arrows <= 0) {
            s.done = true;
            const totalPts = s.total * 10 + Math.max(0, s.total - s.target);
            if (s.total >= s.target) { add(50 + Math.max(0, s.total - s.target) * 5); win(`${s.startArrows} arrows — ${s.total} ring points. Target ${s.target} beaten!`); }
            else end(`${s.startArrows} arrows — ${s.total} ring points. Target was ${s.target}.`);
          }
        }
      }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#86b9e8"); g.addColorStop(0.72, "#cfe7fb"); g.addColorStop(0.72, "#4c9a58"); g.addColorStop(1, "#2a6b3b"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#3e8a4d"; c.beginPath(); c.moveTo(0, 432); c.lineTo(W, 412); c.lineTo(W, 470); c.lineTo(0, 470); c.closePath(); c.fill();
      const ty = s.targetY;
      c.strokeStyle = "#5d3b22"; c.lineWidth = 7; c.beginPath(); c.moveTo(800, ty); c.lineTo(810, 510); c.moveTo(800, ty); c.lineTo(842, 512); c.stroke();
      const rings = [130, 105, 80, 55, 30, 14];
      const colors = ["#f4f7fb", "#f4f7fb", "#2b2b32", "#2b2b32", "#ff6b6b", "#ffe66d"];
      rings.forEach((r, i) => { c.fillStyle = colors[i]; c.beginPath(); c.ellipse(800, ty, r * 0.34, r, 0, 0, 7); c.fill(); c.strokeStyle = "#1b1f27"; c.lineWidth = 2; c.stroke(); });
      for (const st of s.stuck) { c.strokeStyle = "#f4f7fb"; c.lineWidth = 3; c.beginPath(); c.moveTo(800, st.y); c.lineTo(772, st.y + 4); c.stroke(); c.fillStyle = st.score === 10 ? "#ffe66d" : "#ff6b6b"; c.beginPath(); c.arc(772, st.y + 4, 5, 0, 7); c.fill(); }
      const bowAng = Math.atan2(s.aim.y - 492, Math.max(1, s.aim.x - 140));
      c.save(); c.translate(140, 492); c.rotate(bowAng);
      c.fillStyle = "#7b4a2b"; c.beginPath(); c.arc(0, 0, 12, 0, 7); c.fill();
      c.strokeStyle = "#8a5a32"; c.lineWidth = 6; c.beginPath(); c.arc(18, 0, 42, -1.25, 1.25); c.stroke();
      c.strokeStyle = "#f4f7fb"; c.lineWidth = 2; c.beginPath(); c.moveTo(32, -39); c.lineTo(-2 - (s.charging ? s.charge * 12 : 0), 0); c.lineTo(32, 39); c.stroke();
      c.strokeStyle = "#d6ff64"; c.lineWidth = 4; c.beginPath(); c.moveTo(-10, 0); c.lineTo(72 + (s.charging ? s.charge * 26 : 10), 0); c.stroke();
      c.restore();
      if (!s.flying) {
        c.strokeStyle = "#ffffffcc"; c.lineWidth = 2; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(190, 492); c.lineTo(s.aim.x, s.aim.y); c.stroke(); c.setLineDash([]);
        c.strokeStyle = "#d6ff64"; c.lineWidth = 2; c.beginPath(); c.arc(s.aim.x, s.aim.y, 16, 0, 7); c.stroke();
        c.beginPath(); c.moveTo(s.aim.x - 22, s.aim.y); c.lineTo(s.aim.x + 22, s.aim.y); c.moveTo(s.aim.x, s.aim.y - 22); c.lineTo(s.aim.x, s.aim.y + 22); c.stroke();
      }
      if (s.flying) { c.strokeStyle = "#f4f7fb"; c.lineWidth = 3; c.beginPath(); c.moveTo(s.flying.x, s.flying.y); c.lineTo(s.flying.x - s.flying.vx * 0.036, s.flying.y - s.flying.vy * 0.036); c.stroke(); }
      if (s.charging) { c.fillStyle = "#ffffff33"; roundRect(c, 80, 556, 260, 14, 7); c.fill(); c.fillStyle = "#d6ff64"; roundRect(c, 80, 556, 260 * s.charge, 14, 7); c.fill(); text(c, "Release to shoot", 210, 540, 12, "#17324a"); }
      text(c, `Arrows ${s.arrows} · Ring points ${s.total} · Target ${s.target}`, W / 2, 26, 16, "#17324a");
      c.fillStyle = "#ffffff55"; c.fillRect(W - 240, 14, 200, 28);
      const wl = s.wind >= 0 ? "→" : "←";
      const wx = W - 140 + clamp(s.wind / s.windMax, -1, 1) * 70;
      text(c, `Wind ${wl} ${Math.abs(Math.round(s.wind))}`, W - 140, 28, 14, "#17324a");
      c.fillStyle = s.wind > 0 ? "#1f7a8c" : "#a83b5d"; c.beginPath(); c.arc(wx, 29, 5, 0, 7); c.fill();
      if (s.streak > 1) text(c, `Gold streak ×${s.streak}`, W / 2, 62, 18, "#b35c00");
      if (s.flash > 0) { c.fillStyle = `rgba(214,255,100,${s.flash * 0.9})`; c.fillRect(0, 0, W, H); }
    }
  });
  function fireArrow(s) {
    if (s.done || s.flying) return;
    const charge = Math.max(0.25, s.charge), ay = 492, ax = 190, g = 260;
    const vx = 480 + charge * 430, t = (800 - ax) / vx;
    const vy = (s.aim.y - ay - 0.5 * g * t * t) / t;
    s.flying = { x: ax, y: ay, vx, vy };
    s.charging = false; s.charge = 0;
    sfx("shoot"); fx(s, ax, ay, "#ffffff", 5, { max: 100, lifeMax: 0.25 });
  }

  // 13. Ten Pin Bowling
  TGO.def({
    id: "bowling", title: "Ten Pin Bowling", genres: ["sports", "arcade"],
    controls: "Move the pointer or Left / Right to aim. Hold click, touch, or Space to charge, then release to bowl. Clear the pins and beat the target score.",
    touch: { dpad: { up: "arrowleft", down: "arrowright" }, actions: [{ key: " ", label: "HOLD" }] },
    tutorial: [
      "Aim with the pointer or Left / Right keys. Hold click or Space to charge power, then release.",
      "A strike is all ten pins on the first roll. A spare is all ten across two rolls.",
      "Strikes and spares add the next roll's pins as a bonus. The tenth frame can give you three rolls.",
      "Beat the target score to win the round. Your best score is saved."
    ],
    modes: [
      { id: "five", label: "5 Frames", desc: "A quick game. Beat 40 points to win." },
      { id: "ten", label: "10 Frames", desc: "A full game. Beat 80 points to win." }
    ],
    init(s, mode) {
      s.mode = mode === "ten" ? "ten" : "five";
      s.maxFrames = s.mode === "ten" ? 10 : 5;
      s.target = s.mode === "ten" ? 80 : 40;
      s.frame = 0; s.rollInFrame = 0; s.frames = Array.from({ length: s.maxFrames }, () => []);
      s.finished = false; s.charging = false; s.charge = 0; s.aimX = W / 2;
      s.ball = { x: W / 2, y: 528, vx: 0, vy: 0, r: 17 };
      s.rolling = false; s.rollTimer = 0; s.message = "Aim and hold to bowl";
      s.best = Math.max(Number(load("best", 0)) || 0, 0);
      s.newBest = false;
      bowlRack(s, true);
    },
    key(s, k, down, repeat) {
      if (s.finished) return;
      if (s.rolling) return;
      if (down && (k === "arrowleft" || k === "a")) s.aimX = clamp(s.aimX - 34, 352, 608);
      if (down && (k === "arrowright" || k === "d")) s.aimX = clamp(s.aimX + 34, 352, 608);
      if (k === " " && down && !repeat && !s.charging) { s.charging = true; s.charge = 0; }
      if (k === " " && !down && s.charging) bowlBegin(s);
    },
    down(s, p) { if (s.finished || s.rolling) return; s.charging = true; s.charge = 0; s.aimX = clamp(p.x, 352, 608); },
    move(s, p) { if (s.charging) s.aimX = clamp(p.x, 352, 608); },
    up(s) { if (s.charging) bowlBegin(s); },
    update(s, dt) {
      if (s.finished || !s.rolling) { if (s.charging) s.charge = Math.min(1, s.charge + dt / 0.9); return; }
      s.rollTimer += dt;
      const b = s.ball;
      for (let step = 0; step < 4; step++) {
        const d = dt / 4;
        b.x += b.vx * d; b.y += b.vy * d;
        if (b.x < 344 + b.r) { b.x = 344 + b.r; b.vx = Math.abs(b.vx) * 0.62; sfx("bounce"); }
        if (b.x > 616 - b.r) { b.x = 616 - b.r; b.vx = -Math.abs(b.vx) * 0.62; sfx("bounce"); }
        if (b.y < 104 + b.r) { b.y = 104 + b.r; b.vy = Math.abs(b.vy) * 0.3; }
        b.vx *= Math.pow(0.55, d); b.vy *= Math.pow(0.9, d);
        for (const pin of s.pins) {
          if (!pin.up) continue;
          const dx = pin.x - b.x, dy = pin.y - b.y, dist = Math.hypot(dx, dy) || 1;
          if (dist < 31) {
            pin.up = false;
            pin.vx = dx / dist * (210 + rand(0, 160) + Math.abs(b.vy) * 0.22) + rand(-70, 70);
            if (Math.abs(dx) < 14) pin.vx += (Math.random() < 0.5 ? -1 : 1) * rand(130, 210);
            pin.vy = dy / dist * (170 + rand(0, 140));
            pin.fall = 0;
            b.vx += dx / dist * 34 + rand(-12, 12); b.vy *= 0.93;
            sfx("hit", Math.min(8, s.pins.filter(p => !p.up).length));
            fx(s, pin.x, pin.y, "#f5f1e8", 6, { max: 130, lifeMax: 0.4 });
          }
        }
        for (const pin of s.pins) {
          if (pin.up) continue;
          pin.x += pin.vx * d; pin.y += pin.vy * d;
          pin.vx *= Math.pow(0.04, d); pin.vy *= Math.pow(0.04, d); pin.fall = Math.min(1, pin.fall + d * 5);
        }
        for (const a of s.pins) {
          if (a.up) continue;
          for (const p2 of s.pins) {
            if (p2 === a || !p2.up) continue;
            const dx = p2.x - a.x, dy = p2.y - a.y, dist = Math.hypot(dx, dy) || 1;
            if (dist < 42 && Math.hypot(a.vx, a.vy) > 28) {
              p2.up = false; p2.fall = 0;
              const transfer = Math.min(420, Math.hypot(a.vx, a.vy) * 0.85);
              p2.vx = dx / dist * transfer + rand(-40, 40); p2.vy = dy / dist * transfer * 0.8;
              a.vx *= 0.5; a.vy *= 0.5;
              sfx("hit", 5); fx(s, p2.x, p2.y, "#f5f1e8", 5, { max: 120, lifeMax: 0.35 });
            }
          }
        }
      }
      const moving = Math.hypot(b.vx, b.vy) > 28 || s.pins.some(p => !p.up && Math.hypot(p.vx, p.vy) > 30);
      if (s.rollTimer > 3.6 || (b.y < 150 && !moving) || b.y < 96) bowlEndRoll(s);
    },
    draw(s, c) {
      c.fillStyle = "#11161f"; c.fillRect(0, 0, W, H);
      const g = c.createLinearGradient(0, 60, 0, 560); g.addColorStop(0, "#d6a25e"); g.addColorStop(1, "#8b5a31"); c.fillStyle = g;
      c.beginPath(); c.moveTo(280, 60); c.lineTo(680, 60); c.lineTo(644, 560); c.lineTo(316, 560); c.closePath(); c.fill();
      c.fillStyle = "#0d1218"; c.beginPath(); c.moveTo(250, 60); c.lineTo(280, 60); c.lineTo(316, 560); c.lineTo(276, 560); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(680, 60); c.lineTo(710, 60); c.lineTo(684, 560); c.lineTo(644, 560); c.closePath(); c.fill();
      c.strokeStyle = "#ffffff22"; c.lineWidth = 2;
      for (let y = 126; y < 540; y += 72) { c.beginPath(); c.moveTo(286, y); c.lineTo(674, y); c.stroke(); }
      c.fillStyle = "#ffffff20"; for (let i = 0; i < 9; i++) { const x = 330 + i * 38; const y = 550 - i * 8; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 12, y - 22); c.lineTo(x + 24, y); c.closePath(); c.fill(); }
      if (!s.rolling) {
        c.strokeStyle = "#d6ff64"; c.lineWidth = 4; c.setLineDash([8, 8]);
        c.beginPath(); c.moveTo(480, 528); c.lineTo(s.aimX, 160); c.stroke(); c.setLineDash([]);
        c.fillStyle = "#d6ff64"; c.beginPath(); c.arc(s.aimX, 160, 7, 0, 7); c.fill();
      }
      for (const pin of s.pins) {
        c.save(); c.translate(pin.x, pin.y);
        if (!pin.up) { c.globalAlpha = Math.max(0.25, 1 - pin.fall); c.rotate(clamp((pin.x - pin.hx) / 40, -1.3, 1.3)); }
        c.fillStyle = "#f5f1e8"; c.beginPath(); c.ellipse(0, 0, 9, 18, 0, 0, 7); c.fill();
        c.fillStyle = "#e05757"; c.fillRect(-9, -5, 18, 4);
        c.fillStyle = "#c9c3b6"; c.beginPath(); c.arc(0, 15, 7, 0, 7); c.fill();
        c.restore();
      }
      c.fillStyle = "#202a3a"; c.beginPath(); c.arc(s.ball.x, s.ball.y, s.ball.r, 0, 7); c.fill();
      c.fillStyle = "#ffffff44"; c.beginPath(); c.arc(s.ball.x - 5, s.ball.y - 6, 5, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(s.ball.x + 2, s.ball.y - 1, 3, 0, 7); c.arc(s.ball.x + 7, s.ball.y + 4, 3, 0, 7); c.fill();
      if (s.charging) {
        c.fillStyle = "#ffffff33"; roundRect(c, 700, 500, 200, 18, 9); c.fill();
        c.fillStyle = s.charge > 0.82 ? "#ff6b6b" : "#d6ff64"; roundRect(c, 700, 500, 200 * s.charge, 18, 9); c.fill();
        text(c, "POWER", 800, 482, 13, "#d6ff64");
      }
      const total = bowlTotal(s);
      text(c, `${s.mode === "ten" ? "10" : "5"} frames · Target ${s.target}`, 24, 26, 15, "#f4f7fb", "left");
      text(c, `Score ${total}`, W - 24, 26, 17, "#d6ff64", "right");
      if (s.best) text(c, `Best ${s.best}`, W / 2, 26, 13, "#8fa0b8");
      text(c, s.message, W / 2, 574, 14, "#b7c6d8");
      const fw = 56, ox = W / 2 - (s.maxFrames * fw) / 2;
      for (let i = 0; i < s.maxFrames; i++) {
        const x = ox + i * fw, y = 328;
        c.fillStyle = i === s.frame && !s.finished ? "#ffffff24" : "#ffffff12"; roundRect(c, x, y, fw - 4, 46, 6); c.fill();
        const rolls = s.frames[i];
        const marks = rolls.map((r, ri2) => {
          if (ri2 === 0 && r === 10) return "X";
          if (ri2 === 1 && rolls[0] + r === 10) return "/";
          return r === 0 ? "-" : String(r);
        }).join(" ");
        text(c, marks || "", x + (fw - 4) / 2, y + 16, 11, "#f4f7fb");
        text(c, i === s.maxFrames - 1 ? bowlFrameScore(s, i) : bowlFrameScore(s, i) || "", x + (fw - 4) / 2, y + 34, 11, "#d6ff64");
      }
    }
  });
  function bowlRack(s, full) {
    s.pins = [];
    const homes = [
      [0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-3, 3], [-1, 3], [1, 3], [3, 3]
    ];
    homes.forEach(([col, row], i) => {
      const hx = W / 2 + col * 38, hy = 236 - row * 34;
      if (!full && s.pins.length && s.prevUp && s.prevUp[i] === false) return;
      s.pins.push({ x: hx, y: hy, hx, hy, up: true, vx: 0, vy: 0, fall: 0 });
    });
  }
  function bowlBegin(s) {
    if (s.finished || s.rolling) return;
    s.charging = false; s.rolling = true; s.rollTimer = 0;
    s.prevUp = [];
    s.pins.forEach(p => s.prevUp.push(p.up));
    if (s.pins.length === 0) bowlRack(s, true);
    const power = 0.35 + s.charge * 0.65;
    const dx = s.aimX - 480, dy = 120 - 528, dist = Math.hypot(dx, dy) || 1;
    const speed = 620 + power * 420;
    s.ball.x = 480; s.ball.y = 528; s.ball.vx = dx / dist * speed; s.ball.vy = dy / dist * speed;
    s.charge = 0; s.message = "Rolling..."; sfx("power");
    fx(s, 480, 520, "#d6ff64", 6, { max: 100, lifeMax: 0.3 });
  }
  function bowlEndRoll(s) {
    if (!s.rolling) return;
    s.rolling = false; s.ball.vx = 0; s.ball.vy = 0;
    const standing = s.pins.filter(p => p.up).length;
    const knocked = 10 - (s.rollInFrame === 0 ? standing : s.standingBefore - standing);
    const pinsDown = s.rollInFrame === 0 ? 10 - standing : s.standingBefore - standing;
    s.frames[s.frame].push(pinsDown);
    if (pinsDown > 0) { add(pinsDown); }
    s.ball.x = 480; s.ball.y = 528;
    const isLast = s.frame === s.maxFrames - 1;
    let frameDone = false;
    const rolls = s.frames[s.frame];
    if (!isLast) {
      if (s.rollInFrame === 0 && pinsDown === 10) { s.message = "STRIKE!"; frameDone = true; sfx("win"); shakeScreen(5); }
      else if (s.rollInFrame === 1) { s.message = rolls[0] + pinsDown === 10 ? "SPARE!" : (standing === 0 ? "" : `${standing} pins left.`); if (rolls[0] + pinsDown === 10) sfx("win"); frameDone = true; }
      else { s.standingBefore = standing; s.rollInFrame = 1; s.message = `Roll 2 — ${standing} pin${standing === 1 ? "" : "s"} left`; s.ball.x = 480; s.ball.y = 528; return; }
    } else {
      if (rolls.length === 1) {
        if (pinsDown === 10) { s.message = "STRIKE! Two bonus rolls"; s.standingBefore = 10; s.rollInFrame = 1; bowlRack(s, true); return; }
        s.standingBefore = standing; s.rollInFrame = 1; s.message = `Roll 2 — ${standing} pins left`; return;
      }
      if (rolls.length === 2) {
        const bonus = rolls[0] === 10 || rolls[0] + rolls[1] === 10;
        if (bonus) {
          s.message = rolls[0] === 10 ? "STRIKE! Bonus roll" : "SPARE! Bonus roll";
          if (rolls[0] + rolls[1] === 10) { bowlRack(s, true); s.standingBefore = 10; }
          else s.standingBefore = standing;
          s.rollInFrame = 2; return;
        }
        frameDone = true;
      } else frameDone = true;
    }
    if (frameDone) {
      s.frame++;
      if (s.frame >= s.maxFrames) { bowlFinish(s); return; }
      s.rollInFrame = 0; s.standingBefore = 10;
      bowlRack(s, true);
      if (!s.message) s.message = "New frame — aim and bowl";
    }
  }
  function bowlFrameScore(s, index) {
    let total = 0;
    const flat = [];
    for (let f = 0; f < index + 1; f++) for (const r of s.frames[f]) flat.push(r);
    let pos = 0;
    for (let f = 0; f <= index; f++) {
      const rolls = s.frames[f];
      if (f < s.maxFrames - 1) {
        if (rolls[0] === 10) {
          const next1 = flat[pos + 1], next2 = flat[pos + 2];
          if (next1 === undefined || next2 === undefined) return total;
          total += 10 + next1 + next2; pos += 1;
        } else if (rolls.length >= 2) {
          if (rolls[0] + rolls[1] === 10) {
            const next = flat[pos + 2];
            if (next === undefined) return total;
            total += 10 + next; pos += 2;
          } else { total += rolls[0] + rolls[1]; pos += 2; }
        } else return total;
      } else {
        total += rolls.reduce((a, b) => a + b, 0);
      }
    }
    return total;
  }
  function bowlTotal(s) { return bowlFrameScore(s, s.maxFrames - 1); }
  function bowlFinish(s) {
    if (s.finished) return;
    s.finished = true;
    const total = bowlTotal(s);
    TGO.S.score = Math.max(TGO.S.score, total);
    if (total > s.best) { s.best = total; s.newBest = true; save("best", total); }
    const won = total >= s.target;
    if (won) win(`You scored ${total} and beat the target of ${s.target}!`);
    else end(`Round complete — ${total} points. Target was ${s.target}.`);
  }
  function shakeScreen(n) { shake(n); }

  // 14. Alpine Slalom
  TGO.def({
    id: "alpine-slalom", title: "Alpine Slalom", genres: ["racing", "sports"],
    controls: "Left / Right, A / D, or the on-screen pad steer the skier. Pass cleanly between the red and blue flags. Avoid the trees.",
    touch: { dpad: true, action: false },
    tutorial: [
      "Steer with Left / Right or A / D. The skier moves faster as the run goes on.",
      "Pass between both flags of each gate. A clean pass scores points and builds your gate streak.",
      "Hit a flag post, miss a gate, or touch a tree and your run ends.",
      "Reach the gate goal in Classic or Hard mode to win. Practice mode has no trees."
    ],
    modes: [
      { id: "classic", label: "Classic", desc: "Pass 15 gates without a mistake." },
      { id: "practice", label: "Practice", desc: "No trees. Learn the gates at a calm pace." },
      { id: "hard", label: "Hard", desc: "Faster skis, tighter gates, more trees. Pass 20 gates." }
    ],
    init(s, mode) {
      s.mode = mode || "classic";
      s.goal = s.mode === "hard" ? 20 : 15;
      s.x = W / 2; s.vx = 0; s.speed = s.mode === "hard" ? 330 : s.mode === "practice" ? 230 : 270;
      s.baseSpeed = s.speed; s.gates = []; s.trees = []; s.gateTimer = 0.35; s.treeTimer = 0.9;
      s.gatesPassed = 0; s.streak = 0; s.distance = 0; s.done = false; s.flash = 0; s.spawned = 0;
      s.best = Number(load("best", 0)) || 0;
    },
    update(s, dt) {
      if (s.done) return;
      const dir = (key("arrowright", "d") ? 1 : 0) - (key("arrowleft", "a") ? 1 : 0);
      s.vx += dir * 1900 * dt; s.vx *= Math.pow(0.0008, dt);
      s.vx = clamp(s.vx, -450, 450);
      s.x = clamp(s.x + s.vx * dt, 50, W - 50);
      s.speed = Math.min(s.mode === "hard" ? 720 : s.mode === "practice" ? 420 : 620, s.speed + 7 * dt);
      s.distance += s.speed * dt; s.flash = Math.max(0, s.flash - dt);
      s.gateTimer -= dt;
      if (s.gateTimer <= 0 && s.spawned < s.goal + 4) {
        s.gateTimer = Math.max(s.mode === "hard" ? 0.62 : 0.8, 1.3 - s.distance / 7000);
        const minGap = s.mode === "hard" ? 124 : s.mode === "practice" ? 190 : 158;
        const gap = Math.max(minGap, 190 - s.distance / 170);
        let cx = W / 2;
        for (let attempt = 0; attempt < 10; attempt++) {
          cx = rand(gap / 2 + 76, W - gap / 2 - 76);
          if (!s.trees.some(t => t.y < 170 && Math.abs(t.x - cx) < gap / 2 + 40)) break;
        }
        s.gates.push({ x: cx, gap, y: -40, scored: false });
        s.spawned++;
      }
      if (s.mode !== "practice") {
        s.treeTimer -= dt;
        if (s.treeTimer <= 0) {
          s.treeTimer = s.mode === "hard" ? rand(0.35, 0.75) : rand(0.55, 1.1);
          const tx = rand(60, W - 60);
          const nearGate = s.gates.some(g => Math.abs(g.y - (-70)) < 250 && Math.abs(g.x - tx) < g.gap / 2 + 44);
          const nearTree = s.trees.some(t => t.y < 120 && Math.abs(t.x - tx) < 74);
          if (!nearGate && !nearTree) s.trees.push({ x: tx, y: -60, r: 22 });
        }
      }
      for (const g of s.gates) {
        g.y += s.speed * dt;
        if (!g.scored && g.y >= 430) {
          g.scored = true;
          const offset = s.x - g.x, edge = Math.abs(offset);
          const half = g.gap / 2;
          if (edge < half - 14) {
            s.gatesPassed++; s.streak++;
            const pts = 10 + Math.floor(s.speed / 120) + Math.min(10, s.streak - 1) * 2;
            add(pts); TGO.float(s, `+${pts}`, g.x, 390, "#d6ff64");
            s.flash = 0.14; sfx("score", Math.min(8, s.streak));
            fx(s, g.x, 420, "#d6ff64", 8, { angle: -Math.PI / 2, spread: 0.9, max: 180 });
            if (s.gatesPassed >= s.goal) {
              s.done = true;
              const bonus = Math.floor(s.speed / 20) + s.streak * 4;
              add(bonus);
              if (TGO.S.score > s.best) { s.best = Math.floor(TGO.S.score); save("best", s.best); }
              win(`Run complete! ${s.gatesPassed} gates and ${Math.floor(s.distance / 10)}m in ${TGO.S.time.toFixed(1)}s.`); return;
            }
          } else if (edge < half + 16) {
            s.done = true; shake(8); sfx("hurt");
            fx(s, s.x, 430, "#ff6b6b", 16, { max: 240 });
            end(`Clipped a gate after ${s.gatesPassed} clean gates.`); return;
          } else {
            s.streak = 0; sfx("tick");
          }
        }
      }
      for (const t of s.trees) {
        t.y += s.speed * dt;
        if (hit(s.x, 430, 17, t.x, t.y, t.r)) {
          s.done = true; shake(10); sfx("hurt");
          fx(s, s.x, 430, "#ff6b6b", 18, { max: 260 });
          end(`Crashed into a tree after ${s.gatesPassed} gates.`); return;
        }
      }
      s.gates = s.gates.filter(g => g.y < 660); s.trees = s.trees.filter(t => t.y < 660);
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#7db6e8"); g.addColorStop(0.35, "#cfe6fa"); g.addColorStop(1, "#eef6ff"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#ffffff55"; for (let i = 0; i < 12; i++) { const y = (i * 64 + (s.distance || 0) * 0.6) % (H + 64) - 64; c.fillRect((i * 181) % W, y, 80, 5); }
      c.fillStyle = "#93b7d8"; c.beginPath(); c.moveTo(0, 0); c.lineTo(240, 0); c.lineTo(110, 220); c.lineTo(0, 280); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(W, 0); c.lineTo(W - 230, 0); c.lineTo(W - 100, 200); c.lineTo(W, 260); c.closePath(); c.fill();
      for (const t of s.trees) {
        c.fillStyle = "#2a6b4a"; c.beginPath(); c.moveTo(t.x, t.y - 54); c.lineTo(t.x - 36, t.y + 24); c.lineTo(t.x + 36, t.y + 24); c.closePath(); c.fill();
        c.fillStyle = "#1c4b35"; c.beginPath(); c.moveTo(t.x, t.y - 28); c.lineTo(t.x - 42, t.y + 38); c.lineTo(t.x + 42, t.y + 38); c.closePath(); c.fill();
        c.fillStyle = "#6f4a2c"; c.fillRect(t.x - 6, t.y + 34, 12, 16);
        c.fillStyle = "#ffffff"; c.beginPath(); c.moveTo(t.x - 28, t.y + 4); c.lineTo(t.x + 28, t.y + 4); c.lineTo(t.x + 30, t.y + 12); c.lineTo(t.x - 30, t.y + 12); c.closePath(); c.fill();
      }
      for (const gate of s.gates) {
        const half = gate.gap / 2;
        c.strokeStyle = "#ffffff66"; c.setLineDash([7, 8]); c.lineWidth = 2; c.beginPath(); c.moveTo(gate.x - half + 12, gate.y); c.lineTo(gate.x + half - 12, gate.y); c.stroke(); c.setLineDash([]);
        for (const side of [-1, 1]) {
          const x = gate.x + side * half;
          c.strokeStyle = "#34465e"; c.lineWidth = 5; c.beginPath(); c.moveTo(x, gate.y - 28); c.lineTo(x, gate.y + 24); c.stroke();
          c.fillStyle = side < 0 ? "#ff6b6b" : "#6ee7f2";
          c.beginPath(); c.moveTo(x, gate.y - 28); c.lineTo(x + (side < 0 ? 32 : -32), gate.y - 15); c.lineTo(x, gate.y - 2); c.closePath(); c.fill();
        }
      }
      c.save(); c.translate(s.x, 430); c.rotate(clamp(s.vx / 900, -0.4, 0.4));
      c.strokeStyle = "#5b3d25"; c.lineWidth = 5; c.beginPath(); c.moveTo(-28, 28); c.lineTo(28, 28); c.stroke();
      c.fillStyle = "#ff6b6b"; roundRect(c, -18, -12, 36, 34, 12); c.fill();
      c.fillStyle = "#ffe0c2"; c.beginPath(); c.arc(0, -26, 15, 0, 7); c.fill();
      c.fillStyle = "#6ee7f2"; roundRect(c, -18, -42, 36, 13, 6); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(-5, -23, 2.5, 0, 7); c.arc(5, -23, 2.5, 0, 7); c.fill();
      c.restore();
      if (s.flash > 0) { c.fillStyle = `rgba(214,255,100,${s.flash * 1.4})`; c.fillRect(0, 0, W, H); }
      text(c, `Gates ${s.gatesPassed}/${s.goal} · ${Math.round(s.distance / 10)}m`, 22, 27, 16, "#17324a", "left");
      text(c, `Speed ${Math.round(s.speed)}`, W - 22, 27, 16, "#17324a", "right");
      if (s.streak > 1) text(c, `Streak ×${s.streak}`, W / 2, 27, 16, "#17324a");
    }
  });

  // 15. Nitro Drag
  TGO.def({
    id: "nitro-drag", title: "Nitro Drag", genres: ["racing", "action"],
    controls: "Wait for the green light, then press Space, click, tap, or SHIFT to launch. Press again in the green RPM zone to shift up. Beat the rival time.",
    touch: { dpad: false, actions: [{ key: " ", label: "SHIFT" }] },
    tutorial: [
      "Wait for the green light. Pressing during the red lights is a false start.",
      "Press right after green to launch. A fast reaction gives you a small head start.",
      "Each gear has a green RPM zone. Press SHIFT inside it for a perfect shift and extra speed.",
      "Shifting early or late loses speed. Beat the rival's time to win and set a new best ET."
    ],
    modes: [
      { id: "easy", label: "Rookie", desc: "Wide shift zone. Beat 10.3 seconds." },
      { id: "normal", label: "Pro", desc: "Normal shift zone. Beat 9.2 seconds." },
      { id: "hard", label: "Ace", desc: "Narrow shift zone. Beat 8.4 seconds." }
    ],
    init(s, mode) {
      s.mode = mode || "normal";
      s.target = s.mode === "easy" ? 10.3 : s.mode === "hard" ? 8.5 : 9.3;
      s.zone = s.mode === "easy" ? [6400, 9300] : s.mode === "hard" ? [7500, 8900] : [7000, 9100];
      s.phase = "lights"; s.lights = 3; s.lightTimer = 0.7; s.green = false;
      s.done = false; s.time = 0; s.gear = 0; s.rpm = 1100; s.speed = 0; s.distance = 0;
      s.perfect = 0; s.react = 0; s.flash = 0; s.message = "Wait for green, then launch";
      s.bestET = Number(load("bestET", 0)) || 0;
      s.rivalTime = s.target + (s.mode === "hard" ? 0.08 : 0.16);
    },
    down(s) { nitroAction(this, s); },
    press(s, k) { if (k === " " || k === "enter" || k === "z") nitroAction(this, s); },
    update(s, dt) {
      if (s.done) return;
      s.flash = Math.max(0, s.flash - dt);
      if (s.phase === "lights") {
        s.lightTimer -= dt;
        if (s.lightTimer <= 0) {
          if (s.lights > 1) { s.lights--; s.lightTimer = 0.7; sfx("tick"); }
          else { s.lights = 0; s.green = true; s.phase = "ready"; s.react = 0; s.message = "GO! Launch now"; sfx("select"); }
        }
        return;
      }
      if (s.phase === "ready") {
        s.react += dt;
        if (s.react > 1.6) { s.done = true; end("You missed the green light and never launched."); }
        return;
      }
      if (s.phase !== "run") return;
      s.time += dt;
      const [lo, hi] = s.zone;
      const gearCap = [0, 22, 34, 46, 58][s.gear] || 58;
      const inZone = s.rpm >= lo && s.rpm <= hi;
      const accel = (s.gear === 1 ? 16 : 9) * (s.rpm > hi + 700 ? 0.25 : 1);
      s.speed = Math.min(gearCap, s.speed + accel * dt);
      s.speed = Math.min(s.speed, 60);
      if (s.rpm < 10100) s.rpm += (inZone ? 6400 : 5600 + s.gear * 380) * dt;
      if (s.rpm > 10100) s.rpm = 10100;
      s.distance += s.speed * dt;
      if (Math.random() < dt * 8) fx(s, 470 + rand(-30, 30), 440, "#b7c3d4", 1, { max: 50, lifeMax: 0.3, gravity: -20 });
      if (s.distance >= 402) nitroFinish(s);
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#081328"); g.addColorStop(0.45, "#122c55"); g.addColorStop(0.45, "#141a24"); g.addColorStop(1, "#0a0d13"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 5; i++) { const y = 260 + i * 68; c.fillStyle = "#ffffff0d"; c.fillRect(0, y, W, 3); }
      c.fillStyle = "#ffffff22"; c.fillRect(W / 2 - 50, 252, 100, 6); c.fillRect(W / 2 - 50, 520, 100, 6);
      c.fillStyle = "#2a3444"; for (let i = 0; i < 8; i++) { const x = ((i * 160 - (s.distance || 0) * 6) % (W + 160) + W + 160) % (W + 160) - 80; c.fillRect(x, 466, 90, 8); }
      const rivalProgress = s.phase === "run" || s.phase === "done" ? clamp(s.time / s.rivalTime, 0, 1) : 0;
      const playerProgress = clamp(s.distance / 402, 0, 1);
      c.save(); c.translate(W / 2 - 70 + rivalProgress * 140, 372);
      c.fillStyle = "#6ee7f2"; roundRect(c, -62, -24, 124, 36, 12); c.fill();
      c.fillStyle = "#d0f7ff"; roundRect(c, -28, -42, 54, 24, 10); c.fill();
      c.fillStyle = "#11151c"; c.beginPath(); c.arc(-36, 14, 16, 0, 7); c.arc(36, 14, 16, 0, 7); c.fill(); c.restore();
      c.save(); c.translate(W / 2 + 70 - playerProgress * 140, 410);

      c.fillStyle = "#ff6b6b"; roundRect(c, -72, -28, 144, 40, 14); c.fill();
      c.fillStyle = "#ffd0c0"; roundRect(c, -34, -48, 62, 28, 12); c.fill();
      c.fillStyle = "#6ee7f2"; roundRect(c, -58, -18, 34, 16, 5); c.fill(); roundRect(c, 24, -18, 34, 16, 5); c.fill();
      c.fillStyle = "#11151c"; c.beginPath(); c.arc(-42, 16, 20, 0, 7); c.arc(42, 16, 20, 0, 7); c.fill();
      c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(-42, 16, 9, 0, 7); c.arc(42, 16, 9, 0, 7); c.fill();
      c.restore();
      const cx = W / 2, cy = 500, r = 105;
      c.strokeStyle = "#253248"; c.lineWidth = 16; c.beginPath(); c.arc(cx, cy, r, Math.PI, 0); c.stroke();
      const a = Math.PI + clamp((s.rpm - 800) / 9600, 0, 1) * Math.PI;
      const [lo, hi] = s.zone;
      const inZone = s.rpm >= lo && s.rpm <= hi;
      c.strokeStyle = s.rpm > hi + 500 ? "#ff6b6b" : inZone ? "#d6ff64" : "#6ee7f2"; c.lineWidth = 10; c.beginPath(); c.arc(cx, cy, r, Math.PI, a); c.stroke();
      c.strokeStyle = "#d6ff6466"; c.lineWidth = 5; c.beginPath(); c.arc(cx, cy, r, Math.PI + clamp((lo - 800) / 9600, 0, 1) * Math.PI, Math.PI + clamp((hi - 800) / 9600, 0, 1) * Math.PI); c.stroke();
      c.save(); c.translate(cx, cy); c.rotate(a); c.strokeStyle = "#fff"; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 10); c.lineTo(r - 18, 0); c.stroke(); c.restore();
      text(c, `${Math.round(s.rpm)} RPM`, cx, cy - 38, 18, "#f4f7fb");
      text(c, `GEAR ${Math.max(1, s.gear)}/4`, cx, cy - 12, 15, "#8fa0b8");
      if (s.phase === "lights" || s.phase === "ready") {
        for (let i = 0; i < 3; i++) {
          c.fillStyle = s.green ? "#8cff98" : (s.lights <= 3 - i ? "#ff6b6b" : "#223044");
          c.beginPath(); c.arc(W / 2 - 70 + i * 70, 120, 24, 0, 7); c.fill();
        }
        text(c, s.message, W / 2, 180, 21, s.green ? "#8cff98" : "#ffb86b");
        if (s.green) { c.fillStyle = "#d6ff64"; roundRect(c, W / 2 - 110 * (1 - clamp(s.react / 1.6, 0, 1)), 204, 220 * (1 - clamp(s.react / 1.6, 0, 1)), 8, 4); c.fill(); }
      } else {
        c.fillStyle = "#1a2536"; roundRect(c, 220, 92, 520, 18, 9); c.fill();
        c.fillStyle = "#d6ff64"; roundRect(c, 220, 92, 520 * playerProgress, 18, 9); c.fill();
        c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(220 + 520 * rivalProgress, 122, 7, 0, 7); c.fill();
        text(c, `${Math.round(s.distance / 1.6)} ft · ${s.time.toFixed(2)}s`, W / 2, 146, 18, "#f4f7fb");
      }
      if (s.message && s.phase === "run") text(c, s.message, W / 2, 190, 18, "#d6ff64");
      text(c, `Target ${s.target.toFixed(1)}s` + (s.bestET ? ` · Best ${s.bestET.toFixed(2)}s` : ""), W - 26, 28, 14, "#8fa0b8", "right");
      text(c, `Perfect shifts ${s.perfect}`, 26, 28, 14, "#8fa0b8", "left");
      if (s.flash > 0) { c.fillStyle = `rgba(214,255,100,${s.flash * 0.55})`; c.fillRect(0, 0, W, H); }
    }
  });
  function nitroAction(gameDef, s) {
    if (s.done) return;
    if (s.phase === "lights") { s.done = true; sfx("lose"); end("False start! You launched before the green light."); return; }
    if (s.phase === "ready") {
      s.phase = "run"; s.gear = 1; s.rpm = 2200; s.speed = 10; s.distance = 0; s.time = 0;
      s.message = s.react < 0.45 ? "Perfect launch!" : "Launch!"; s.flash = 0.2;
      sfx("power"); shake(6); fx(s, W / 2 + 70, 440, "#ffffff", 14, { max: 200, gravity: 40 });
      return;
    }
    if (s.phase === "run" && s.gear < 4) {
      const [lo, hi] = s.zone;
      if (s.rpm >= lo && s.rpm <= hi) { s.perfect++; s.speed += 7; s.flash = 0.18; s.message = "PERFECT SHIFT"; sfx("shift"); fx(s, W / 2 + 70, 440, "#d6ff64", 10, { max: 180, gravity: 40 }); shake(3); }
      else if (s.rpm < lo - 400) { s.speed = Math.max(4, s.speed * 0.6); s.message = "Early shift — lost speed"; sfx("hurt"); }
      else { s.speed *= 0.9; s.message = "Late shift — engine bogged"; sfx("hurt"); }
      s.gear++; s.rpm = 2100;
      if (s.gear === 4) s.message = "Top gear — hold it!";
    }
  }
  function nitroFinish(s) {
    if (s.done) return;
    s.done = true; s.phase = "done";
    const et = s.time;
    const pts = Math.max(80, Math.round((s.target + 1.5 - et) * 420 + s.perfect * 90 + Math.max(0, 0.8 - s.react) * 120));
    add(pts);
    const newBest = !s.bestET || et < s.bestET;
    if (newBest) { s.bestET = et; save("bestET", et); }
    if (et <= s.rivalTime) win(`Quarter mile in ${et.toFixed(2)}s — you beat the rival!${s.perfect} perfect shifts.`);
    else end(`Quarter mile in ${et.toFixed(2)}s — the rival finished in ${s.rivalTime.toFixed(2)}s.`);
  }

  // 16. Mancala
  TGO.def({
    id: "mancala", title: "Mancala", genres: ["puzzle", "strategy"],
    controls: "Click or tap a pit on your bottom row, or press 1-6, to sow its stones. The last stone in your store gives another turn. End with more stones in your store to win.",
    tutorial: [
      "Pick one of your six bottom pits. Its stones drop one by one around the board, including your own store.",
      "You skip the other player's store. If your last stone lands in your own store, you take another turn.",
      "If your last stone lands in an empty pit on your side, you capture that stone and all stones in the pit opposite.",
      "When one side has no stones left, the game ends. Both players add remaining stones to their own stores. Most stones wins."
    ],
    modes: [
      { id: "casual", label: "Casual CPU", desc: "A friendly computer that looks one move ahead." },
      { id: "sharp", label: "Sharp CPU", desc: "A strong computer that plans ahead." },
      { id: "two", label: "2 Players", desc: "Play locally. Player 2 uses the top row." }
    ],
    init(s, mode) {
      s.mode = mode || "casual";
      s.slots = Array(14).fill(4); s.slots[6] = 0; s.slots[13] = 0;
      s.turn = "p1"; s.aiTimer = 0; s.done = false;
      s.message = s.mode === "two" ? "Player 1 starts" : "Your turn";
      s.flash = 0; s.last = -1; s.wins = Number(load("wins", 0)) || 0; s.losses = Number(load("losses", 0)) || 0;
    },
    key(s, k, down, repeat) {
      if (!down || repeat || s.done || s.turn !== "p1" || s.aiTimer > 0) return;
      if (/^[1-6]$/.test(k)) { const i = Number(k) - 1; if (s.slots[i] > 0) mcMove(s, i, true); }
    },
    down(s, p) {
      if (s.done || s.aiTimer > 0) return;
      const cell = mcPitAt(p);
      if (!cell) return;
      if (cell.side === "bottom" && s.slots[cell.index] > 0 && s.turn === "p1") mcMove(s, cell.index, true);
      else if (cell.side === "top" && s.slots[cell.index] > 0 && s.mode === "two" && s.turn === "p2") mcMove(s, cell.index, false);
    },
    update(s, dt) {
      if (s.done) return;
      s.flash = Math.max(0, s.flash - dt);
      if ((s.turn === "cpu" || s.turn === "p2") && s.aiTimer > 0) {
        s.aiTimer -= dt;
        if (s.aiTimer <= 0) {
          if (s.turn === "p2") s.aiTimer = 0;
          else mcCpuTurn(s);
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#14100b"; c.fillRect(0, 0, W, H);
      const g = c.createLinearGradient(0, 80, 0, 520); g.addColorStop(0, "#9a6538"); g.addColorStop(1, "#5d3a20"); c.fillStyle = g;
      roundRect(c, 120, 86, 720, 420, 34); c.fill();
      c.strokeStyle = "#3e2412"; c.lineWidth = 8; roundRect(c, 120, 86, 720, 420, 34); c.stroke();
      for (let i = 0; i < 6; i++) {
        const x = 330 + i * 82;
        const myTurn = s.turn === "p1";
        mcDrawPit(c, x, 398, 31, s.slots[i], "#2b1a0d", myTurn && s.turn === "p1" && s.slots[i] > 0);
        if (s.last === i) { c.strokeStyle = "#ffe66d"; c.lineWidth = 3; c.beginPath(); c.arc(x, 398, 37, 0, 7); c.stroke(); }
        mcDrawPit(c, x, 190, 31, s.slots[12 - i], "#2b1a0d", s.turn === "p2" && s.slots[12 - i] > 0);
        if (s.last === 12 - i) { c.strokeStyle = "#ffe66d"; c.lineWidth = 3; c.beginPath(); c.arc(x, 190, 37, 0, 7); c.stroke(); }
      }
      mcDrawPit(c, 190, 294, 62, s.slots[13], "#2b1a0d", false);
      mcDrawPit(c, 770, 294, 62, s.slots[6], "#2b1a0d", s.turn === "p1");
      text(c, s.mode === "two" ? "PLAYER 2" : "CPU", 190, 386, 14, "#f4c998");
      text(c, s.mode === "two" ? "PLAYER 1" : "YOU", 770, 386, 14, "#d6ff64");
      text(c, s.message, W / 2, 48, 20, s.flash > 0 ? "#d6ff64" : "#f4f7fb", "center", 800);
      text(c, `You ${s.slots[6]} · ${s.mode === "two" ? "P2" : "CPU"} ${s.slots[13]}`, W / 2, 550, 16, "#b7c6d8");
      if (s.wins || s.losses) text(c, `Record ${s.wins}W-${s.losses}L`, W - 26, 28, 13, "#8fa0b8", "right");
    }
  });
  function mcPitAt(p) {
    for (let i = 0; i < 6; i++) {
      const x = 330 + i * 82;
      if (Math.hypot(p.x - x, p.y - 398) < 36) return { side: "bottom", index: i };
      if (Math.hypot(p.x - x, p.y - 190) < 36) return { side: "top", index: 12 - i };
    }
    return null;
  }
  function mcDrawPit(c, x, y, r, stones, color, active) {
    c.fillStyle = "#2a180b"; c.beginPath(); c.ellipse(x, y, r + 5, r + 5, 0, 0, 7); c.fill();
    c.fillStyle = color; c.beginPath(); c.ellipse(x, y, r, r, 0, 0, 7); c.fill();
    if (active) { c.strokeStyle = "#d6ff6455"; c.lineWidth = 3; c.beginPath(); c.ellipse(x, y, r + 4, r + 4, 0, 0, 7); c.stroke(); }
    for (let i = 0; i < stones; i++) {
      const ring = i < 6 ? 0 : 1, n = i < 6 ? Math.min(stones, 6) : stones - 6;
      const idx = i < 6 ? i : i - 6;
      const ang = (idx / Math.max(1, n)) * Math.PI * 2 + ring * 0.5;
      const rr = ring === 0 ? (stones > 1 ? r * 0.45 : 0) : r * 0.78;
      const sx = x + Math.cos(ang) * rr, sy = y + Math.sin(ang) * rr;
      c.fillStyle = i % 3 === 0 ? "#ffe66d" : i % 3 === 1 ? "#6ee7f2" : "#ffb86b";
      c.beginPath(); c.arc(sx, sy, Math.max(4, Math.min(7, r * 0.2)), 0, 7); c.fill();
      c.fillStyle = "#ffffff66"; c.beginPath(); c.arc(sx - 2, sy - 2, 2, 0, 7); c.fill();
    }
    if (stones === 0) text(c, "0", x, y, 12, "#6f8199");
  }
  function mcSow(slots, start, bottom) {
    let stones = slots[start]; slots[start] = 0;
    const ownStore = bottom ? 6 : 13, skip = bottom ? 13 : 6;
    let idx = start, last = start;
    while (stones > 0) {
      idx = (idx + 1) % 14;
      if (idx === skip) continue;
      slots[idx]++; stones--; last = idx;
    }
    let capture = 0;
    const extra = last === ownStore;
    if (!extra) {
      const ownSide = bottom ? (last >= 0 && last <= 5) : (last >= 7 && last <= 12);
      if (ownSide && slots[last] === 1) {
        const opp = 12 - last;
        if (slots[opp] > 0) { capture = slots[opp] + 1; slots[ownStore] += capture; slots[last] = 0; slots[opp] = 0; }
      }
    }
    return { extra, capture, last };
  }
  function mcMove(s, start, bottom) {
    if (s.done) return;
    const res = mcSow(s.slots, start, bottom);
    s.last = res.last; s.flash = 0.2;
    if (bottom && res.capture) add(res.capture);
    if (res.extra) {
      s.message = bottom ? "Extra turn!" : (s.mode === "two" ? "Player 2 gets another turn" : "CPU gets another turn");
      if (!bottom && s.turn !== "p1") s.aiTimer = 0.45;
      sfx("select");
    } else {
      if (s.turn === "p1") { s.turn = s.mode === "two" ? "p2" : "cpu"; s.message = s.mode === "two" ? "Player 2's turn" : "CPU is thinking..."; if (s.mode !== "two") s.aiTimer = 0.55; }
      else if (s.mode === "two") { s.turn = "p1"; s.message = "Player 1's turn"; }
      else { s.turn = "p1"; s.message = "Your turn"; }
    }
    if (res.capture) { sfx("coin"); TGO.float(s, `+${res.capture}`, bottom ? 770 : 190, 280, "#d6ff64"); fx(s, bottom ? 770 : 190, 294, "#ffe66d", 10, { max: 160 }); }
    else if (!res.extra) sfx("move");
    mcCheckEnd(s);
  }
  function mcEval(slots, bottom) {
    return (slots[6] - slots[13]) * (bottom ? 1 : -1);
  }
  function mcBestMove(slots, bottom, depth) {
    const ownStore = bottom ? 6 : 13;
    let best = -1, bestScore = -1e9;
    for (let start = bottom ? 0 : 7; start < (bottom ? 6 : 13); start++) {
      if (!slots[start]) continue;
      const copy = slots.slice();
      const res = mcSow(copy, start, bottom);
      let score;
      if (depth <= 0 || res.extra) score = mcEval(copy, bottom) + res.capture * 0.5 + (res.extra ? 2 : 0);
      else {
        const nextBottom = !bottom;
        const opp = mcBestMove(copy, nextBottom, depth - 1);
        score = -opp;
      }
      score += Math.random() * 0.01;
      if (score > bestScore) { bestScore = score; best = start; }
    }
    return best;
  }
  function mcCpuTurn(s) {
    if (s.done || s.turn !== "cpu") return;
    const depth = s.mode === "sharp" ? 2 : 0;
    const move = mcBestMove(s.slots, false, depth);
    if (move < 0) { mcFinish(s); return; }
    mcMove(s, move, false);
  }
  function mcCheckEnd(s) {
    if (s.done) return;
    const p1 = s.slots.slice(0, 6).reduce((a, b) => a + b, 0);
    const p2 = s.slots.slice(7, 13).reduce((a, b) => a + b, 0);
    if (p1 === 0 || p2 === 0) mcFinish(s);
  }
  function mcFinish(s) {
    if (s.done) return;
    s.done = true;
    for (let i = 0; i < 6; i++) { s.slots[6] += s.slots[i]; s.slots[i] = 0; }
    for (let i = 7; i < 13; i++) { s.slots[13] += s.slots[i]; s.slots[i] = 0; }
    const you = s.slots[6], cpu = s.slots[13];
    const other = s.mode === "two" ? "Player 2" : "CPU";
    if (s.mode === "two") {
      add(you * 2 + (you > cpu ? 50 : 0));
      if (you > cpu) win(`Player 1 wins ${you}–${cpu}!`);
      else if (cpu > you) end(`Player 2 wins ${cpu}–${you}!`);
      else end(`It's a tie ${you}–${cpu}.`);
      return;
    }
    if (you > cpu) { s.wins++; save("wins", s.wins); add(50 + you * 2); win(`You win ${you}–${cpu}!`); }
    else if (you < cpu) { s.losses++; save("losses", s.losses); add(you * 2); end(`${other} wins ${cpu}–${you}.`); }
    else { add(you * 2); end(`It's a tie ${you}–${cpu}.`); }
  }
})();
