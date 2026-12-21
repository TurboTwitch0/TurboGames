/* Original TurboGames Arcade — extra puzzle, action, sports and racing games. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, hit, roundRect, text, key, add, end } = TGO;

  // 1. Sokoban Warehouse
  TGO.def({
    id: "sokoban", title: "Sokoban Warehouse", genres: ["puzzle", "strategy"],
    controls: "Arrow keys, WASD, or the on-screen pad move the player. Push every crate onto a target. Press R to restart.",
    touch: true,
    init(s) {
      s.level = 0; s.moves = 0;
      s.levels = [
        ["#########", "# . . . #", "#       #", "# $ $ $ #", "#       #", "#   @   #", "#       #", "#########"],
        ["##########", "#   #    #", "# . # .  #", "# $   $  #", "#   @    #", "# .  $   #", "#        #", "##########"],
        ["#########", "#   #   #", "# . # . #", "#  $ $  #", "#   @   #", "#  $ $  #", "# .   . #", "#########"],
        ["##########", "#  .  .  #", "#  $  $  #", "#   @    #", "#  $  $  #", "#  .  .  #", "#        #", "##########"]
      ];
      loadSokoban(s);
    },
    key(s, k, down, repeat) {
      if (!down || repeat) return;
      const d = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] }[k];
      if (!d) return;
      const nx = s.px + d[0], ny = s.py + d[1];
      if (s.rows[ny]?.[nx] === "#") return;
      const box = s.crates.find(c => c.x === nx && c.y === ny);
      if (box) {
        const bx = nx + d[0], by = ny + d[1];
        if (s.rows[by]?.[bx] === "#" || s.crates.some(c => c.x === bx && c.y === by)) return;
        box.x = bx; box.y = by;
      }
      s.px = nx; s.py = ny; s.moves++;
      if (s.crates.every(c => s.targets.some(t => t.x === c.x && t.y === c.y))) {
        add(100 + Math.max(0, 60 - s.moves));
        if (s.level + 1 < s.levels.length) { s.level++; s.moves = 0; loadSokoban(s); }
        else { add(100); end(`Warehouse complete! Moves ${s.moves}.`); }
      }
    },
    update() {},
    draw(s, c) {
      c.fillStyle = "#09111b"; c.fillRect(0, 0, W, H);
      const grid = s.rows; const rows = grid.length, cols = grid[0].length, cell = 58;
      const ox = (W - cols * cell) / 2, oy = (H - rows * cell) / 2 + 14;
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
        c.fillStyle = "#b77b45"; roundRect(c, x, y, w, w, 8); c.fill();
        c.strokeStyle = "#6f4422"; c.lineWidth = 4; roundRect(c, x + 3, y + 3, w - 6, w - 6, 6); c.stroke();
        c.beginPath(); c.moveTo(x + 7, y + 7); c.lineTo(x + w - 7, y + w - 7); c.moveTo(x + w - 7, y + 7); c.lineTo(x + 7, y + w - 7); c.stroke();
        if (s.targets.some(t => t.x === b.x && t.y === b.y)) { c.fillStyle = "#d6ff64"; c.fillRect(x + w / 2 - 6, y + w / 2 - 6, 12, 12); }
      }
      const px = ox + s.px * cell + cell / 2, py = oy + s.py * cell + cell / 2;
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(px, py, cell * 0.3, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(px - 6, py - 4, 3, 0, 7); c.arc(px + 6, py - 4, 3, 0, 7); c.fill();
      text(c, `Level ${s.level + 1}/${s.levels.length} · Moves ${s.moves}`, W / 2, 26, 17, "#d6ff64");
    }
  });
  function loadSokoban(s) {
    s.rows = s.levels[s.level];
    s.crates = []; s.targets = [];
    for (let y = 0; y < s.rows.length; y++) for (let x = 0; x < s.rows[y].length; x++) {
      const ch = s.rows[y][x];
      if (ch === "$") s.crates.push({ x, y });
      if (ch === ".") s.targets.push({ x, y });
      if (ch === "@") { s.px = x; s.py = y; }
    }
  }

  // 2. Sliding Fifteen
  TGO.def({
    id: "sliding-fifteen", title: "Sliding Fifteen", genres: ["puzzle"],
    controls: "Click or tap a tile next to the empty space, or use arrow keys. Put the numbers 1 to 15 in order.",
    init(s) {
      s.tiles = Array.from({ length: 16 }, (_, i) => (i + 1) % 16);
      s.moves = 0; s.solved = false;
      const blank = () => s.tiles.indexOf(0);
      let last = -1;
      for (let i = 0; i < 160; i++) {
        const b = blank(), r = Math.floor(b / 4), c = b % 4, opts = [];
        if (r > 0) opts.push(b - 4); if (r < 3) opts.push(b + 4); if (c > 0) opts.push(b - 1); if (c < 3) opts.push(b + 1);
        const choices = opts.filter(o => o !== last); const pickIdx = choices[ri(0, choices.length - 1)];
        swapTiles(s, b, pickIdx); last = b;
      }
      if (isSolved(s)) swapTiles(s, blank(), blank() + (blank() % 4 === 0 ? 1 : -1));
    },
    key(s, k, down, repeat) {
      if (!down || repeat || s.solved) return;
      const b = s.tiles.indexOf(0), r = Math.floor(b / 4), c = b % 4;
      const map = { arrowup: b + 4, w: b + 4, arrowdown: b - 4, s: b - 4, arrowleft: b + 1, a: b + 1, arrowright: b - 1, d: b - 1 };
      let t = map[k]; if (t === undefined || t < 0 || t > 15) return;
      if (k === "arrowup" || k === "w") { if (r === 3) return; }
      if (k === "arrowdown" || k === "s") { if (r === 0) return; }
      if (k === "arrowleft" || k === "a") { if (c === 3) return; }
      if (k === "arrowright" || k === "d") { if (c === 0) return; }
      swapTiles(s, b, t); s.moves++; checkSolved(s);
    },
    down(s, p) {
      if (s.solved) return;
      const cell = 118, gap = 8, ox = (W - (cell * 4 + gap * 3)) / 2, oy = 66;
      const c = Math.floor((p.x - ox) / (cell + gap)), r = Math.floor((p.y - oy) / (cell + gap));
      if (c < 0 || c > 3 || r < 0 || r > 3) return;
      const t = r * 4 + c, b = s.tiles.indexOf(0), br = Math.floor(b / 4), bc = b % 4;
      if (Math.abs(t - b) === 4 || (Math.abs(t - b) === 1 && r === br)) { swapTiles(s, b, t); s.moves++; checkSolved(s); }
    },
    update() {},
    draw(s, c) {
      c.fillStyle = "#0c1624"; c.fillRect(0, 0, W, H);
      const cell = 118, gap = 8, ox = (W - (cell * 4 + gap * 3)) / 2, oy = 66;
      for (let i = 0; i < 16; i++) {
        if (!s.tiles[i]) continue;
        const r = Math.floor(i / 4), col = i % 4, x = ox + col * (cell + gap), y = oy + r * (cell + gap);
        const g = c.createLinearGradient(x, y, x, y + cell);
        g.addColorStop(0, "#2e9fbf"); g.addColorStop(1, "#1a5d78");
        c.fillStyle = g; roundRect(c, x, y, cell, cell, 14); c.fill();
        c.strokeStyle = "#ffffff30"; c.lineWidth = 2; roundRect(c, x + 3, y + 3, cell - 6, cell - 6, 11); c.stroke();
        text(c, s.tiles[i], x + cell / 2, y + cell / 2 + 2, 44, "#f4f7fb", "center", 800);
      }
      text(c, s.solved ? "Solved!" : `Moves ${s.moves}`, W / 2, 32, 17, s.solved ? "#d6ff64" : "#8fa0b8");
    }
  });
  function swapTiles(s, a, b) { const v = s.tiles[a]; s.tiles[a] = s.tiles[b]; s.tiles[b] = v; }
  function isSolved(s) { return s.tiles.every((v, i) => v === (i + 1) % 16); }
  function checkSolved(s) {
    if (!isSolved(s)) return;
    s.solved = true; add(500 + Math.max(0, 100 - s.moves)); end(`Puzzle solved in ${s.moves} moves!`);
  }

  // 3. Code Breaker (Mastermind)
  TGO.def({
    id: "code-breaker", title: "Code Breaker", genres: ["puzzle", "strategy"],
    controls: "Tap a colour or press 1-4 to add it. Enter or Submit checks the guess. Backspace removes one pebble.",
    init(s) {
      s.colors = ["#ff6b6b", "#6ee7f2", "#ffe66d", "#8cff98"];
      s.secret = Array.from({ length: 4 }, () => ri(0, 3));
      s.current = []; s.history = []; s.attempts = 10; s.done = false;
    },
    key(s, k, down, repeat) {
      if (!down || repeat || s.done) return;
      if (/^[1-4]$/.test(k)) { if (s.current.length < 4) s.current.push(Number(k) - 1); return; }
      if (k === "backspace") { s.current.pop(); return; }
      if (k === "enter") submitGuess(s);
    },
    down(s, p) {
      if (s.done) return;
      if (p.y > 470) {
        for (let i = 0; i < 4; i++) {
          const x = 190 + i * 84;
          if (Math.hypot(p.x - x, p.y - 520) < 31) { if (s.current.length < 4) s.current.push(i); return; }
        }
        if (p.x > 660 && p.x < 760 && p.y > 490 && p.y < 550) { s.current.pop(); return; }
        if (p.x > 790 && p.x < 910 && p.y > 490 && p.y < 550) submitGuess(s);
      }
    },
    update() {},
    draw(s, c) {
      c.fillStyle = "#0d1420"; c.fillRect(0, 0, W, H);
      text(c, "Break the four-colour code", W / 2, 32, 22, "#d6ff64");
      text(c, `Attempts left: ${s.attempts - s.history.length}`, W / 2, 62, 14, "#8fa0b8");
      for (let row = 0; row < 10; row++) {
        const y = 88 + row * 36;
        c.fillStyle = row % 2 ? "#ffffff06" : "#ffffff0c"; roundRect(c, 180, y - 15, 600, 31, 8); c.fill();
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
      const curY = 88 + s.history.length * 36;
      for (let i = 0; i < 4; i++) {
        const x = 240 + i * 44;
        c.fillStyle = i < s.current.length ? s.colors[s.current[i]] : "#1c2838";
        c.beginPath(); c.arc(x, curY, 11, 0, 7); c.fill();
      }
      for (let i = 0; i < 4; i++) {
        const x = 190 + i * 84;
        c.fillStyle = s.colors[i]; c.beginPath(); c.arc(x, 520, 26, 0, 7); c.fill();
        text(c, i + 1, x, 568, 12, "#8fa0b8");
      }
      c.fillStyle = "#2a3a50"; roundRect(c, 660, 490, 100, 60, 12); c.fill();
      text(c, "Clear", 710, 520, 15, "#f4f7fb");
      c.fillStyle = "#d6ff64"; roundRect(c, 790, 490, 120, 60, 12); c.fill();
      text(c, "Submit", 850, 520, 15, "#0b1018", "center", 800);
    }
  });
  function submitGuess(s) {
    if (s.done || s.current.length !== 4) return;
    const black = s.current.filter((v, i) => v === s.secret[i]).length;
    let white = 0;
    const secretLeft = s.secret.slice(), guessLeft = [];
    for (let i = 0; i < 4; i++) if (s.current[i] === s.secret[i]) secretLeft[i] = -1; else guessLeft.push(s.current[i]);
    for (const col of guessLeft) { const at = secretLeft.indexOf(col); if (at >= 0) { white++; secretLeft[at] = -1; } }
    s.history.push({ guess: s.current.slice(), black, white });
    s.current = [];
    if (black === 4) {
      s.done = true; add(100 + (10 - s.history.length) * 15);
      end(`Code cracked in ${s.history.length} guesses!`);
    } else if (s.history.length >= s.attempts) {
      s.done = true; end(`Out of tries. The code was ${s.secret.map(i => i + 1).join("-")}.`);
    }
  }

  // 4. Peg Solitaire
  TGO.def({
    id: "peg-solitaire", title: "Peg Solitaire", genres: ["puzzle"],
    controls: "Click a peg, then click a hole two spaces away to jump over a neighbour. Leave one peg to win.",
    init(s) {
      s.board = Array.from({ length: 7 }, (_, r) => Array.from({ length: 7 }, (_, c) => {
        const valid = (r >= 2 && r <= 4) || (c >= 2 && c <= 4);
        return valid ? 1 : -1;
      }));
      s.board[3][3] = 0; s.sel = null; s.moves = 0; s.done = false;
    },
    down(s, p) {
      if (s.done) return;
      const cell = 66, ox = (W - 7 * cell) / 2, oy = 86;
      const c = Math.floor((p.x - ox) / cell), r = Math.floor((p.y - oy) / cell);
      if (r < 0 || r > 6 || c < 0 || c > 6 || s.board[r][c] === -1) return;
      if (s.board[r][c] === 1) { s.sel = { r, c }; return; }
      if (!s.sel) return;
      const dr = r - s.sel.r, dc = c - s.sel.c;
      if (Math.abs(dr) + Math.abs(dc) !== 2 || (Math.abs(dr) === 1 && Math.abs(dc) === 1) || (dr !== 0 && dc !== 0)) { s.sel = null; return; }
      const mr = s.sel.r + dr / 2, mc = s.sel.c + dc / 2;
      if (s.board[mr][mc] !== 1) { s.sel = null; return; }
      s.board[s.sel.r][s.sel.c] = 0; s.board[mr][mc] = 0; s.board[r][c] = 1; s.sel = null; s.moves++;
      if (!hasPegMove(s)) {
        s.done = true; const pegs = countPegs(s);
        if (pegs === 1) { add(300 + Math.max(0, 80 - s.moves)); end(`One peg left in ${s.moves} jumps. Perfect!`); }
        else end(`No jumps left — ${pegs} pegs remain.`);
      }
    },
    update() {},
    draw(s, c) {
      c.fillStyle = "#101521"; c.fillRect(0, 0, W, H);
      const cell = 66, ox = (W - 7 * cell) / 2, oy = 86;
      text(c, "Peg Solitaire", W / 2, 30, 24, "#d6ff64");
      text(c, `Moves ${s.moves} · Pegs ${countPegs(s)}`, W / 2, 60, 14, "#8fa0b8");
      for (let r = 0; r < 7; r++) for (let col = 0; col < 7; col++) {
        if (s.board[r][col] === -1) continue;
        const x = ox + col * cell + cell / 2, y = oy + r * cell + cell / 2;
        c.fillStyle = "#1e2b3d"; c.beginPath(); c.arc(x, y, 23, 0, 7); c.fill();
        c.strokeStyle = "#33465f"; c.lineWidth = 2; c.stroke();
        if (s.board[r][col] === 1) {
          c.fillStyle = "#d6ff64"; c.beginPath(); c.arc(x, y, 17, 0, 7); c.fill();
          c.fillStyle = "#ffffff50"; c.beginPath(); c.arc(x - 5, y - 6, 6, 0, 7); c.fill();
        }
        if (s.sel && s.sel.r === r && s.sel.c === col) { c.strokeStyle = "#6ee7f2"; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 25, 0, 7); c.stroke(); }
      }
    }
  });
  function countPegs(s) { return s.board.flat().filter(v => v === 1).length; }
  function hasPegMove(s) {
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) if (s.board[r][c] === 1)
      for (const [dr, dc] of [[0, 2], [0, -2], [2, 0], [-2, 0]]) {
        const mr = r + dr / 2, mc = c + dc / 2, jr = r + dr, jc = c + dc;
        if (jr >= 0 && jr < 7 && jc >= 0 && jc < 7 && s.board[mr][mc] === 1 && s.board[jr][jc] === 0) return true;
      }
    return false;
  }

  // 5. Word Hunt
  TGO.def({
    id: "word-hunt", title: "Word Hunt", genres: ["puzzle"],
    controls: "Drag across adjacent letters, horizontally, vertically or diagonally, to find each word. Found words are highlighted.",
    init(s) {
      s.grid = Array.from({ length: 8 }, () => Array(8).fill(""));
      s.words = []; s.start = null; s.end = null; s.done = false;
      const bank = ["TURBO", "GAMES", "PIXEL", "QUEST", "ARCADE", "SPRINT", "PUZZLE", "ROCKET"].sort(() => Math.random() - 0.5).slice(0, 4);
      const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
      let tries = 0;
      while (s.words.length < bank.length && tries++ < 300) {
        const word = bank[s.words.length], d = pick(dirs), r0 = ri(0, 7), c0 = ri(0, 7);
        const cells = Array.from({ length: word.length }, (_, i) => ({ r: r0 + d[0] * i, c: c0 + d[1] * i }));
        if (cells.some(p => p.r < 0 || p.r > 7 || p.c < 0 || p.c > 7)) continue;
        if (cells.some((p, i) => s.grid[p.r][p.c] && s.grid[p.r][p.c] !== word[i])) continue;
        cells.forEach((p, i) => { s.grid[p.r][p.c] = word[i]; });
        s.words.push({ word, cells, found: false });
      }
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (!s.grid[r][c]) s.grid[r][c] = alphabet[ri(0, 25)];
    },
    cellAt(p) {
      const cell = 56, ox = 128, oy = 68;
      const c = Math.floor((p.x - ox) / cell), r = Math.floor((p.y - oy) / cell);
      return r >= 0 && r < 8 && c >= 0 && c < 8 ? { r, c } : null;
    },
    down(s, p) { if (s.done) return; const cell = this.cellAt(p); if (cell) { s.start = cell; s.end = cell; } },
    move(s, p) { if (s.done || !s.start) return; const cell = this.cellAt(p); if (cell) s.end = cell; },
    up(s) {
      if (s.done || !s.start || !s.end) { s.start = null; s.end = null; return; }
      const line = lineCells(s.start, s.end);
      const str = line.map(p => s.grid[p.r][p.c]).join("");
      const rev = str.split("").reverse().join("");
      const found = s.words.find(w => !w.found && (w.word === str || w.word === rev));
      if (found) { found.found = true; add(100); }
      s.start = null; s.end = null;
      if (s.words.every(w => w.found)) { s.done = true; add(200); end("All words found!"); }
    },
    update() {},
    draw(s, c) {
      c.fillStyle = "#0c1420"; c.fillRect(0, 0, W, H);
      const cell = 56, ox = 128, oy = 68;
      const foundCells = new Set(); s.words.filter(w => w.found).forEach(w => w.cells.forEach(p => foundCells.add(p.r + "," + p.c)));
      const selected = s.start && s.end ? new Set(lineCells(s.start, s.end).map(p => p.r + "," + p.c)) : new Set();
      c.fillStyle = "#111c2b"; roundRect(c, ox - 6, oy - 6, cell * 8 + 12, cell * 8 + 12, 14); c.fill();
      for (let r = 0; r < 8; r++) for (let col = 0; col < 8; col++) {
        const x = ox + col * cell, y = oy + r * cell, id = r + "," + col;
        c.fillStyle = selected.has(id) ? "#ffe66d" : foundCells.has(id) ? "#2e9fbf" : "#182739";
        roundRect(c, x + 2, y + 2, cell - 4, cell - 4, 9); c.fill();
        text(c, s.grid[r][col], x + cell / 2, y + cell / 2 + 1, 24, selected.has(id) || foundCells.has(id) ? "#0b1018" : "#e8eef5", "center", 800);
      }
      text(c, "Find the words", 720, 82, 20, "#d6ff64", "center", 800);
      s.words.forEach((w, i) => {
        const y = 132 + i * 48;
        c.fillStyle = w.found ? "#1c3a2d" : "#172436"; roundRect(c, 640, y - 22, 160, 42, 10); c.fill();
        text(c, w.word, 720, y, 16, w.found ? "#8cff98" : "#f4f7fb", "center", 800);
      });
    }
  });
  function lineCells(a, b) {
    const dr = b.r - a.r, dc = b.c - a.c;
    if (!(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) return [a];
    const steps = Math.max(Math.abs(dr), Math.abs(dc));
    return Array.from({ length: steps + 1 }, (_, i) => ({
      r: a.r + Math.sign(dr) * Math.round((Math.abs(dr) ? i * Math.abs(dr) / steps : 0)),
      c: a.c + Math.sign(dc) * Math.round((Math.abs(dc) ? i * Math.abs(dc) / steps : 0))
    }));
  }

  // 6. Block Cascade
  TGO.def({
    id: "block-cascade", title: "Block Cascade", genres: ["puzzle", "arcade"],
    controls: "Left / Right move, Up rotates, Down soft drops, and Space or Z hard drops. Clear complete rows to score.",
    touch: { dpad: true, action: "z", actionLabel: "DROP" },
    init(s) {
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
      s.timer = 0; s.lines = 0; s.level = 1; s.done = false;
      spawnBlock(s);
    },
    key(s, k, down, repeat) {
      if (!down || repeat || s.done) return;
      if (k === "arrowleft" || k === "a") moveBlock(s, -1, 0);
      else if (k === "arrowright" || k === "d") moveBlock(s, 1, 0);
      else if (k === "arrowdown" || k === "s") { if (!moveBlock(s, 0, 1)) lockBlock(s); }
      else if (k === "arrowup" || k === "w") rotateBlock(s);
      else if (k === " " || k === "z") hardDrop(s);
    },
    update(s, dt) {
      if (s.done) return;
      s.timer += dt;
      const step = Math.max(0.1, 0.62 - (s.level - 1) * 0.045);
      if (s.timer >= step) { s.timer = 0; if (!moveBlock(s, 0, 1)) lockBlock(s); }
    },
    draw(s, c) {
      c.fillStyle = "#090f18"; c.fillRect(0, 0, W, H);
      const cell = 26, bw = s.cols * cell, ox = (W - bw) / 2, oy = 54;
      c.fillStyle = "#0e1826"; roundRect(c, ox - 8, oy - 8, bw + 16, s.rows * cell + 16, 12); c.fill();
      for (let r = 0; r < s.rows; r++) for (let col = 0; col < s.cols; col++) if (s.grid[r][col]) {
        drawCell(c, ox + col * cell, oy + r * cell, cell, s.grid[r][col]);
      }
      if (s.piece) for (let r = 0; r < s.piece.shape.length; r++) for (let col = 0; col < s.piece.shape[r].length; col++) if (s.piece.shape[r][col]) {
        drawCell(c, ox + (s.piece.x + col) * cell, oy + (s.piece.y + r) * cell, cell, s.piece.color);
      }
      text(c, `Level ${s.level}`, ox - 180, 120, 20, "#d6ff64", "center", 800);
      text(c, `Lines ${s.lines}`, ox - 180, 156, 16, "#8fa0b8");
      text(c, "← →", ox + bw + 170, 120, 18, "#6ee7f2", "center", 800);
      text(c, "move", ox + bw + 170, 146, 13, "#8fa0b8");
      text(c, "↑ rotate", ox + bw + 170, 188, 15, "#f4f7fb");
      text(c, "Space drop", ox + bw + 170, 218, 15, "#f4f7fb");
    }
  });
  function drawCell(c, x, y, size, color) {
    c.fillStyle = color; roundRect(c, x + 1, y + 1, size - 2, size - 2, 5); c.fill();
    c.fillStyle = "#ffffff44"; roundRect(c, x + 4, y + 4, size - 8, 4, 2); c.fill();
  }
  function spawnBlock(s) {
    const idx = ri(0, s.shapes.length - 1);
    const shape = s.shapes[idx].map(row => row.slice());
    const width = shape[0].length;
    s.piece = { shape, x: Math.floor((s.cols - width) / 2), y: 0, color: s.colors[idx] };
    if (collides(s, s.piece.shape, s.piece.x, s.piece.y)) { s.done = true; end(`Block cascade over — ${TGO.S.score} points.`); }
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
    const m = s.piece.shape, size = m.length;
    const next = Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => m[size - 1 - c][r]));
    for (const dx of [0, -1, 1, -2, 2]) {
      if (!collides(s, next, s.piece.x + dx, s.piece.y)) { s.piece.shape = next; s.piece.x += dx; return; }
    }
  }
  function hardDrop(s) {
    while (moveBlock(s, 0, 1)) {}
    lockBlock(s);
  }
  function lockBlock(s) {
    if (!s.piece) return;
    for (let r = 0; r < s.piece.shape.length; r++) for (let c = 0; c < s.piece.shape[r].length; c++) if (s.piece.shape[r][c]) {
      const y = s.piece.y + r, x = s.piece.x + c;
      if (y >= 0 && y < s.rows && x >= 0 && x < s.cols) s.grid[y][x] = s.piece.color;
    }
    let cleared = 0;
    for (let r = s.rows - 1; r >= 0; r--) {
      if (s.grid[r].every(v => v)) { s.grid.splice(r, 1); s.grid.unshift(Array(s.cols).fill("")); cleared++; r++; }
    }
    if (cleared) {
      s.lines += cleared; add([0, 100, 300, 520, 800][cleared] || 900);
      s.level = 1 + Math.floor(s.lines / 8);
    }
    s.timer = 0; spawnBlock(s);
  }

  // 7. Bomber Grid
  TGO.def({
    id: "bomber-grid", title: "Bomber Grid", genres: ["action", "arcade"],
    controls: "Arrow keys, WASD, or the pad move one square. Space, Enter, or BOMB places a bomb. Blast every enemy.",
    touch: { dpad: true, action: " ", actionLabel: "BOMB" },
    init(s) { s.level = 1; buildBomber(s); },
    key(s, k, down, repeat) {
      if (!down || repeat) return;
      const d = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] }[k];
      if (d) {
        const nx = s.px + d[0], ny = s.py + d[1];
        if (canWalk(s, nx, ny) && !s.bombs.some(b => b.x === nx && b.y === ny)) { s.px = nx; s.py = ny; }
      } else if (k === " " || k === "z" || k === "enter") placeBomb(s);
    },
    update(s, dt) {
      for (const b of s.bombs) {
        b.timer -= dt;
        if (b.timer <= 0 && !b.exploded) {
          b.exploded = true; b.blast = 0.36;
          const cells = [{ x: b.x, y: b.y }];
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            for (let n = 1; n <= 2; n++) {
              const x = b.x + dx * n, y = b.y + dy * n;
              if (s.grid[y]?.[x] === 1) break;
              if (s.grid[y]?.[x] === 2) { s.grid[y][x] = 0; add(5); cells.push({ x, y }); break; }
              cells.push({ x, y });
            }
          }
          s.blasts.push(...cells.map(p => ({ x: p.x, y: p.y, life: 0.36 })));
          if (cells.some(p => p.x === s.px && p.y === s.py)) { end(`The blast caught you on level ${s.level}.`); return; }
          for (const e of s.enemies) if (cells.some(p => p.x === e.x && p.y === e.y)) { e.dead = true; add(40); }
          s.enemies = s.enemies.filter(e => !e.dead);
          if (!s.enemies.length) { add(100); s.level++; buildBomber(s); return; }
        }
      }
      s.bombs = s.bombs.filter(b => !b.exploded);
      for (const b of s.blasts) b.life -= dt;
      s.blasts = s.blasts.filter(b => b.life > 0);
      s.enemyTimer -= dt;
      if (s.enemyTimer <= 0 && s.enemies.length) {
        s.enemyTimer = Math.max(0.24, 0.55 - s.level * 0.025);
        for (const e of s.enemies) {
          if (hit(e.x, e.y, 0.35, s.px, s.py, 0.35)) { end(`An enemy caught you on level ${s.level}.`); return; }
          const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => canWalk(s, e.x + dx, e.y + dy));
          opts.sort((a, b) => (Math.abs(e.x + a[0] - s.px) + Math.abs(e.y + a[1] - s.py)) - (Math.abs(e.x + b[0] - s.px) + Math.abs(e.y + b[1] - s.py)));
          if (opts.length && Math.random() < 0.78) { e.x += opts[0][0]; e.y += opts[0][1]; }
          else if (opts.length && Math.random() < 0.5) { const o = pick(opts); e.x += o[0]; e.y += o[1]; }
          if (hit(e.x, e.y, 0.35, s.px, s.py, 0.35)) { end(`An enemy caught you on level ${s.level}.`); return; }
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0b1210"; c.fillRect(0, 0, W, H);
      const cell = 48, ox = (W - s.cols * cell) / 2, oy = 64;
      c.fillStyle = "#13221a"; c.fillRect(ox - 4, oy - 4, s.cols * cell + 8, s.rows * cell + 8);
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
        const v = s.grid[y][x], px = ox + x * cell, py = oy + y * cell;
        if (v === 1) {
          c.fillStyle = "#3e5068"; roundRect(c, px + 2, py + 2, cell - 4, cell - 4, 6); c.fill();
          c.fillStyle = "#627997"; roundRect(c, px + 6, py + 6, cell - 12, 7, 3); c.fill();
        } else if (v === 2) {
          c.fillStyle = "#a86a3c"; roundRect(c, px + 4, py + 4, cell - 8, cell - 8, 6); c.fill();
          c.fillStyle = "#ffffff22"; c.fillRect(px + 8, py + 8, cell - 16, 4);
        }
      }
      for (const b of s.bombs) {
        const cx = ox + b.x * cell + cell / 2, cy = oy + b.y * cell + cell / 2;
        c.fillStyle = "#0d1118"; c.beginPath(); c.arc(cx, cy, 14, 0, 7); c.fill();
        c.strokeStyle = "#ff6b6b"; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, 14, 0, 7); c.stroke();
        c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(cx + 8, cy - 16, 4 + Math.sin(TGO.S.time * 18) * 2, 0, 7); c.fill();
      }
      for (const b of s.blasts) {
        const a = clamp(b.life / 0.36, 0, 1);
        c.fillStyle = `rgba(255,184,107,${0.35 + a * 0.5})`;
        roundRect(c, ox + b.x * cell + 5, oy + b.y * cell + 5, cell - 10, cell - 10, 12); c.fill();
      }
      for (const e of s.enemies) {
        const cx = ox + e.x * cell + cell / 2, cy = oy + e.y * cell + cell / 2;
        c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(cx, cy, 15, 0, 7); c.fill();
        c.fillStyle = "#fff"; c.beginPath(); c.arc(cx - 5, cy - 4, 4, 0, 7); c.arc(cx + 5, cy - 4, 4, 0, 7); c.fill();
        c.fillStyle = "#0b1018"; c.beginPath(); c.arc(cx - 5, cy - 4, 2, 0, 7); c.arc(cx + 5, cy - 4, 2, 0, 7); c.fill();
      }
      const pcx = ox + s.px * cell + cell / 2, pcy = oy + s.py * cell + cell / 2;
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(pcx, pcy, 15, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(pcx - 5, pcy - 3, 3, 0, 7); c.arc(pcx + 5, pcy - 3, 3, 0, 7); c.fill();
      text(c, `Level ${s.level} · Enemies ${s.enemies.length}`, W / 2, 28, 17, "#d6ff64");
    }
  });
  function canWalk(s, x, y) {
    return y >= 0 && y < s.rows && x >= 0 && x < s.cols && s.grid[y][x] === 0;
  }
  function placeBomb(s) {
    if (s.bombs.length >= 2 || s.bombs.some(b => b.x === s.px && b.y === s.py)) return;
    s.bombs.push({ x: s.px, y: s.py, timer: 1.8, exploded: false });
  }
  function buildBomber(s) {
    s.cols = 15; s.rows = 11; s.grid = Array.from({ length: s.rows }, () => Array(s.cols).fill(0));
    for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
      if (x === 0 || y === 0 || x === s.cols - 1 || y === s.rows - 1 || (x % 2 === 0 && y % 2 === 0)) s.grid[y][x] = 1;
      else if (Math.random() < 0.27 && !(x < 3 && y < 3)) s.grid[y][x] = 2;
    }
    s.px = 1; s.py = 1; s.bombs = []; s.blasts = []; s.enemies = []; s.enemyTimer = 0.6;
    s.grid[1][2] = 0; s.grid[2][1] = 0;
    let tries = 0;
    while (s.enemies.length < 2 + Math.min(3, s.level - 1) && tries++ < 200) {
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
    controls: "Move the pointer to aim and click or press Space to launch an interceptor. Click near incoming missiles to destroy them.",
    init(s) {
      s.cities = [120, 300, 480, 660, 840].map(x => ({ x, alive: true }));
      s.incoming = []; s.shots = []; s.blasts = []; s.wave = 1; s.spawned = 0; s.toSpawn = 5; s.timer = 0.3; s.waveTimer = 0; s.cd = 0; s.aim = { x: W / 2, y: 220 }; s.done = false;
      s.stars = Array.from({ length: 70 }, () => ({ x: rand(W), y: rand(440), s: rand(1, 2.2) }));
    },
    move(s, p) { s.aim.x = p.x; s.aim.y = p.y; },
    down(s, p) { s.aim.x = p.x; s.aim.y = p.y; fireShield(s); },
    key(s, k, down, repeat) { if (k === " " && down && !repeat) fireShield(s); },
    update(s, dt) {
      if (s.done) return;
      s.cd -= dt;
      s.timer -= dt;
      if (s.spawned < s.toSpawn) {
        if (s.timer <= 0) {
          s.timer = Math.max(0.28, 0.8 - s.wave * 0.045);
          const alive = s.cities.filter(c => c.alive), tx = alive.length && Math.random() < 0.85 ? pick(alive).x + rand(-28, 28) : rand(70, W - 70);
          const start = { x: rand(50, W - 50), y: -10 }, target = { x: tx, y: 548 };
          const d = Math.hypot(target.x - start.x, target.y - start.y), dur = rand(7.5, 11.5) - Math.min(4, s.wave * 0.25);
          s.incoming.push({ x: start.x, y: start.y, sx: start.x, sy: start.y, tx: target.x, ty: target.y, vx: (target.x - start.x) / dur, vy: (target.y - start.y) / dur, dead: false, speedUp: 1 });
          s.spawned++;
        }
      } else if (!s.incoming.length && !s.shots.length) {
        s.waveTimer += dt;
        if (s.waveTimer > 1.4) { s.wave++; s.spawned = 0; s.toSpawn = 5 + Math.min(8, s.wave - 1) * 2; s.timer = 0.5; s.waveTimer = 0; }
      }
      for (const m of s.incoming) {
        if (m.dead) continue;
        m.speedUp += dt * 0.012;
        m.x += m.vx * dt * m.speedUp; m.y += m.vy * dt * m.speedUp;
        if (m.y >= m.ty) {
          m.dead = true;
          const city = s.cities.find(c => c.alive && Math.abs(c.x - m.tx) < 48);
          if (city) city.alive = false;
          s.blasts.push({ x: m.tx, y: 548, r: 0, life: 0.45, max: 70 });
          if (!s.cities.some(c => c.alive)) { s.done = true; end(`All cities lost on wave ${s.wave}.`); return; }
        }
      }
      for (const sh of s.shots) {
        if (sh.dead) continue;
        sh.x += sh.vx * dt; sh.y += sh.vy * dt;
        if (sh.life !== undefined) sh.life -= dt;
        if (sh.y < 10 || sh.x < 0 || sh.x > W || sh.y > 560) { sh.dead = true; s.blasts.push({ x: sh.x, y: sh.y, r: 0, life: 0.35, max: 58 }); }
      }
      for (const b of s.blasts) {
        b.life -= dt; b.r += (dt / 0.4) * b.max;
        for (const m of s.incoming) if (!m.dead && Math.hypot(m.x - b.x, m.y - b.y) < b.r + 8) { m.dead = true; add(15); s.blasts.push({ x: m.x, y: m.y, r: 0, life: 0.3, max: 42 }); }
        for (const sh of s.shots) if (!sh.dead && Math.hypot(sh.x - b.x, sh.y - b.y) < b.r + 6) sh.dead = true;
      }
      for (const m of s.incoming) if (!m.dead) for (const b of s.blasts) if (Math.hypot(m.x - b.x, m.y - b.y) < b.r + 8) { m.dead = true; add(15); }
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
        c.strokeStyle = "#ff6b6b66"; c.lineWidth = 2; c.beginPath(); c.moveTo(m.sx, m.sy); c.lineTo(m.x, m.y); c.stroke();
        c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(m.x, m.y, 6, 0, 7); c.fill();
      }
      for (const sh of s.shots) { c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(sh.x, sh.y, 4, 0, 7); c.fill(); c.strokeStyle = "#6ee7f288"; c.lineWidth = 2; c.beginPath(); c.moveTo(W / 2, 532); c.lineTo(sh.x, sh.y); c.stroke(); }
      for (const b of s.blasts) { c.strokeStyle = `rgba(255,230,109,${clamp(b.life / 0.4, 0, 1)})`; c.lineWidth = 4; c.beginPath(); c.arc(b.x, b.y, Math.max(2, b.r), 0, 7); c.stroke(); }
      c.strokeStyle = "#d6ff64"; c.lineWidth = 2; c.beginPath(); c.moveTo(s.aim.x - 12, s.aim.y); c.lineTo(s.aim.x + 12, s.aim.y); c.moveTo(s.aim.x, s.aim.y - 12); c.lineTo(s.aim.x, s.aim.y + 12); c.stroke();
      text(c, `Wave ${s.wave}`, 22, 26, 17, "#d6ff64", "left");
      text(c, `Cities ${s.cities.filter(x => x.alive).length}/5`, W - 22, 26, 17, "#8fa0b8", "right");
    }
  });
  function fireShield(s) {
    if (s.done || s.cd > 0) return;
    s.cd = 0.2;
    const dx = s.aim.x - W / 2, dy = s.aim.y - 530, len = Math.hypot(dx, dy) || 1;
    s.shots.push({ x: W / 2, y: 530, vx: dx / len * 900, vy: dy / len * 900 });
  }

  // 9. Neon Pinball
  TGO.def({
    id: "neon-pinball", title: "Neon Pinball", genres: ["arcade", "action"],
    controls: "Left / A or tap the left half for the left flipper. Right / D or tap the right half for the right flipper. Space launches the ball.",
    init(s) {
      s.lives = 3; s.waiting = true; s.ball = { x: W / 2, y: 455, vx: 0, vy: 0, r: 11 };
      s.left = false; s.right = false; s.la = 0.45; s.ra = Math.PI - 0.45; s.lv = 0; s.rv = 0;
      s.bumpers = [{ x: 300, y: 190, r: 38, cool: 0 }, { x: 660, y: 190, r: 38, cool: 0 }, { x: 480, y: 130, r: 32, cool: 0 }];
      s.targets = [{ x: 170, y: 340, cool: 0 }, { x: 790, y: 340, cool: 0 }, { x: 480, y: 280, cool: 0 }];
      s.done = false;
    },
    key(s, k, down) {
      if (s.done) return;
      if (k === "arrowleft" || k === "a") s.left = down;
      if (k === "arrowright" || k === "d") s.right = down;
      if (k === " " && down) { if (s.waiting) launchPinball(s); }
    },
    down(s, p) {
      if (s.done) return;
      if (s.waiting) { launchPinball(s); return; }
      if (p.x < W / 2) s.left = true; else s.right = true;
    },
    up(s) { s.left = false; s.right = false; },
    update(s, dt) {
      if (s.done) return;
      const targetL = s.left ? -0.55 : 0.45, targetR = s.right ? Math.PI + 0.55 : Math.PI - 0.45;
      s.lv = (targetL - s.la) * 18; s.rv = (targetR - s.ra) * 18;
      s.la += (targetL - s.la) * Math.min(1, dt * 20); s.ra += (targetR - s.ra) * Math.min(1, dt * 20);
      for (const b of s.bumpers) b.cool = Math.max(0, b.cool - dt);
      for (const t of s.targets) t.cool = Math.max(0, t.cool - dt);
      if (s.waiting) return;
      const b = s.ball;
      for (let step = 0; step < 2; step++) {
        const d = dt / 2;
        b.vy += 760 * d; b.x += b.vx * d; b.y += b.vy * d;
        if (b.x - b.r < 52) { b.x = 52 + b.r; b.vx = Math.abs(b.vx) * 0.92; }
        if (b.x + b.r > W - 52) { b.x = W - 52 - b.r; b.vx = -Math.abs(b.vx) * 0.92; }
        if (b.y - b.r < 38) { b.y = 38 + b.r; b.vy = Math.abs(b.vy) * 0.92; }
        for (const bump of s.bumpers) {
          const dx = b.x - bump.x, dy = b.y - bump.y, dist = Math.hypot(dx, dy) || 1;
          if (dist < bump.r + b.r) {
            const nx = dx / dist, ny = dy / dist;
            b.x = bump.x + nx * (bump.r + b.r + 1); b.y = bump.y + ny * (bump.r + b.r + 1);
            const dot = b.vx * nx + b.vy * ny; b.vx -= 1.9 * dot * nx; b.vy -= 1.9 * dot * ny;
            b.vx += nx * 120; b.vy += ny * 120;
            if (bump.cool <= 0) { bump.cool = 0.25; add(100); }
          }
        }
        for (const t of s.targets) {
          if (Math.hypot(b.x - t.x, b.y - t.y) < b.r + 18) {
            const dx = b.x - t.x, dy = b.y - t.y, dist = Math.hypot(dx, dy) || 1;
            b.x = t.x + dx / dist * (b.r + 19); b.y = t.y + dy / dist * (b.r + 19);
            const dot = b.vx * dx / dist + b.vy * dy / dist; b.vx -= 1.8 * dot * dx / dist; b.vy -= 1.8 * dot * dy / dist;
            if (t.cool <= 0) { t.cool = 0.5; add(50); }
          }
        }
        collideFlipper(b, W / 2 - 140, 505, 140, s.la, s.lv, 1);
        collideFlipper(b, W / 2 + 140, 505, 140, s.ra, s.rv, -1);
        if (b.y - b.r > H + 20) {
          s.lives--;
          if (s.lives <= 0) { s.done = true; end(`Pinball over — ${TGO.S.score} points.`); return; }
          s.waiting = true; b.x = W / 2; b.y = 455; b.vx = 0; b.vy = 0; s.left = false; s.right = false;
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
        c.fillStyle = t.cool > 0 ? "#ffe66d" : "#6ee7f2"; roundRect(c, t.x - 28, t.y - 10, 56, 20, 7); c.fill();
      }
      c.strokeStyle = "#d6ff64"; c.lineWidth = 16; c.lineCap = "round";
      c.beginPath(); c.moveTo(W / 2 - 140, 505); c.lineTo(W / 2 - 140 + Math.cos(s.la) * 140, 505 + Math.sin(s.la) * 140); c.stroke();
      c.beginPath(); c.moveTo(W / 2 + 140, 505); c.lineTo(W / 2 + 140 + Math.cos(s.ra) * 140, 505 + Math.sin(s.ra) * 140); c.stroke();
      c.fillStyle = "#ffffff"; c.beginPath(); c.arc(s.ball.x, s.ball.y, s.ball.r, 0, 7); c.fill();
      c.fillStyle = "#8fa0b8"; c.beginPath(); c.arc(s.ball.x - 3, s.ball.y - 3, 3, 0, 7); c.fill();
      text(c, `Balls ${s.lives}`, 74, 24, 15, "#8fa0b8", "left");
      if (s.waiting) text(c, "Press Space or tap to launch", W / 2, 360, 20, "#d6ff64");
    }
  });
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
    }
  }
  function launchPinball(s) {
    s.waiting = false; s.ball.x = W / 2; s.ball.y = 440; s.ball.vx = rand(-160, 160); s.ball.vy = -640;
  }

  // 10. Tower Stack
  TGO.def({
    id: "tower-stack", title: "Tower Stack", genres: ["arcade", "action"],
    controls: "Press Space, click, tap, or use DROP to place the moving block. Align it with the block below to build the tallest tower.",
    touch: { dpad: false, action: " ", actionLabel: "DROP" },
    init(s) {
      s.blocks = [{ x: W / 2 - 130, y: 530, w: 260, h: 44 }];
      s.flash = 0; s.done = false; spawnStack(s);
    },
    down(s) { dropStack(s); },
    press(s, k) { if (k === " " || k === "z") dropStack(s); },
    update(s, dt) {
      if (s.done) return;
      s.flash = Math.max(0, s.flash - dt);
      s.flashStack = Math.max(0, (s.flashStack || 0) - dt);
      const speed = 240 + s.blocks.length * 12;
      s.cur.x += s.dir * speed * dt;
      if (s.cur.x > W - 60 - s.cur.w) { s.cur.x = W - 60 - s.cur.w; s.dir = -1; }
      if (s.cur.x < 60) { s.cur.x = 60; s.dir = 1; }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#121a30"); g.addColorStop(1, "#070b14"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 24; i++) { c.fillStyle = "#ffffff10"; c.fillRect((i * 173) % W, (i * 71 + TGO.S.time * 8) % H, 2, 2); }
      c.fillStyle = "#ffffff08"; c.fillRect(0, 574, W, 26);
      for (const b of s.blocks) {
        c.fillStyle = `hsl(${190 + b.y * 0.12}, 70%, 52%)`; roundRect(c, b.x, b.y, b.w, b.h, 7); c.fill();
        c.fillStyle = "#ffffff30"; roundRect(c, b.x + 5, b.y + 5, b.w - 10, 6, 3); c.fill();
      }
      if (s.cur) {
        c.fillStyle = `hsl(${190 + s.cur.y * 0.12}, 80%, 62%)`; roundRect(c, s.cur.x, s.cur.y, s.cur.w, s.cur.h, 7); c.fill();
        c.fillStyle = "#ffffff55"; roundRect(c, s.cur.x + 5, s.cur.y + 5, s.cur.w - 10, 6, 3); c.fill();
      }
      if (s.flash > 0) { c.fillStyle = `rgba(214,255,100,${s.flash * 1.8})`; c.fillRect(0, 0, W, H); }
      text(c, `${s.blocks.length} blocks`, W / 2, 30, 18, "#d6ff64");
    }
  });
  function spawnStack(s) {
    const prev = s.blocks[s.blocks.length - 1];
    const y = prev.y - 44;
    s.cur = { x: 60, y, w: prev.w, h: 44, dir: 1 };
    s.dir = 1;
    s.cur.x = Math.random() < 0.5 ? 60 : W - 60 - s.cur.w;
  }
  function dropStack(s) {
    if (s.done || !s.cur) return;
    const prev = s.blocks[s.blocks.length - 1];
    const left = Math.max(s.cur.x, prev.x), right = Math.min(s.cur.x + s.cur.w, prev.x + prev.w);
    const overlap = right - left;
    if (overlap <= 4) { s.done = true; end(`Tower collapsed after ${s.blocks.length - 1} blocks.`); return; }
    const perfect = Math.abs(s.cur.x - prev.x) < 7;
    if (perfect) { s.flash = 0.25; add(20); }
    const placed = { x: perfect ? prev.x : left, y: s.cur.y, w: perfect ? prev.w : overlap, h: 44 };
    s.blocks.push(placed); add(10);
    if (placed.y < 100) { const shift = 110 - placed.y; for (const b of s.blocks) b.y += shift; }
    spawnStack(s);
  }

  // 11. Mini Putt
  TGO.def({
    id: "mini-putt", title: "Mini Putt", genres: ["sports", "arcade"],
    controls: "Press, drag, or tap where you want the ball to go and release. Longer aim lines hit harder. Sink all five holes.",
    init(s) { s.hole = 0; s.strokes = 0; s.total = 0; s.done = false; loadPutt(s); },
    down(s, p) { if (s.done || s.moving) return; s.aim = { x: p.x, y: p.y }; s.aiming = true; },
    move(s, p) { if (s.aiming) s.aim = { x: p.x, y: p.y }; },
    up(s) {
      if (!s.aiming || s.done || s.moving) { s.aiming = false; return; }
      s.aiming = false;
      const dx = s.aim.x - s.ball.x, dy = s.aim.y - s.ball.y, dist = Math.hypot(dx, dy);
      if (dist < 12) return;
      const power = clamp(dist, 30, 230);
      s.ball.vx = dx / dist * power * 5.2; s.ball.vy = dy / dist * power * 5.2;
      s.moving = true; s.strokes++; s.total++;
    },
    update(s, dt) {
      if (s.done || !s.moving) return;
      const b = s.ball;
      for (let step = 0; step < 4; step++) {
        const d = dt / 4;
        b.x += b.vx * d; b.y += b.vy * d;
        if (b.x - b.r < s.left) { b.x = s.left + b.r; b.vx = Math.abs(b.vx) * 0.82; }
        if (b.x + b.r > s.right) { b.x = s.right - b.r; b.vx = -Math.abs(b.vx) * 0.82; }
        if (b.y - b.r < s.top) { b.y = s.top + b.r; b.vy = Math.abs(b.vy) * 0.82; }
        if (b.y + b.r > s.bottom) { b.y = s.bottom - b.r; b.vy = -Math.abs(b.vy) * 0.82; }
        for (const w of s.walls) {
          if (b.x + b.r > w.x && b.x - b.r < w.x + w.w && b.y + b.r > w.y && b.y - b.r < w.y + w.h) {
            const ox = Math.min(b.x + b.r - w.x, w.x + w.w - (b.x - b.r));
            const oy = Math.min(b.y + b.r - w.y, w.y + w.h - (b.y - b.r));
            if (ox < oy) { b.x += (b.x < w.x + w.w / 2 ? -ox : ox); b.vx *= -0.82; }
            else { b.y += (b.y < w.y + w.h / 2 ? -oy : oy); b.vy *= -0.82; }
          }
        }
        const slow = Math.exp(-2.1 * d); b.vx *= slow; b.vy *= slow;
        const hv = s.holes[s.hole], hd = Math.hypot(b.x - hv.x, b.y - hv.y);
        if (hd < 15 && Math.hypot(b.vx, b.vy) < 430) {
          add(120 + Math.max(0, 60 - s.strokes * 8));
          s.hole++; s.strokes = 0;
          if (s.hole >= s.holes.length) { s.hole = s.holes.length - 1; s.done = true; add(150); end(`Round complete in ${s.total} strokes!`); return; }
          loadPutt(s); return;
        }
      }
      if (Math.hypot(b.vx, b.vy) < 10) { b.vx = 0; b.vy = 0; s.moving = false; if (s.strokes > 12) { s.strokes = 0; loadPutt(s); } }
    },
    draw(s, c) {
      c.fillStyle = "#10231a"; c.fillRect(0, 0, W, H);
      const g = c.createLinearGradient(0, 60, 0, 570); g.addColorStop(0, "#2f8f5a"); g.addColorStop(1, "#1b6b43"); c.fillStyle = g;
      roundRect(c, 100, 54, 760, 506, 22); c.fill();
      c.strokeStyle = "#8cff9844"; c.lineWidth = 4; roundRect(c, 100, 54, 760, 506, 22); c.stroke();
      c.strokeStyle = "#ffffff0d"; c.lineWidth = 1;
      for (let x = 140; x < 840; x += 56) { c.beginPath(); c.moveTo(x, 60); c.lineTo(x, 554); c.stroke(); }
      for (const w of s.walls) { c.fillStyle = "#7b4a2b"; roundRect(c, w.x, w.y, w.w, w.h, 10); c.fill(); c.fillStyle = "#a86a3c"; roundRect(c, w.x + 4, w.y + 4, w.w - 8, 7, 4); c.fill(); }
      const hv = s.holes[s.hole];
      c.fillStyle = "#06110c"; c.beginPath(); c.arc(hv.x, hv.y, 18, 0, 7); c.fill();
      c.strokeStyle = "#d6ff64"; c.lineWidth = 3; c.beginPath(); c.arc(hv.x, hv.y, 19, 0, 7); c.stroke();
      c.strokeStyle = "#ffffff"; c.lineWidth = 3; c.beginPath(); c.moveTo(hv.x, hv.y); c.lineTo(hv.x, hv.y - 52); c.stroke();
      c.fillStyle = "#ff6b6b"; c.beginPath(); c.moveTo(hv.x, hv.y - 52); c.lineTo(hv.x + 34, hv.y - 42); c.lineTo(hv.x, hv.y - 30); c.closePath(); c.fill();
      if (s.aiming) {
        const dx = s.aim.x - s.ball.x, dy = s.aim.y - s.ball.y, dist = Math.hypot(dx, dy) || 1, len = clamp(dist, 20, 230);
        c.strokeStyle = "#ffffffcc"; c.lineWidth = 3; c.setLineDash([9, 8]);
        c.beginPath(); c.moveTo(s.ball.x, s.ball.y); c.lineTo(s.ball.x + dx / dist * len, s.ball.y + dy / dist * len); c.stroke(); c.setLineDash([]);
      }
      c.fillStyle = "#f4f7fb"; c.beginPath(); c.arc(s.ball.x, s.ball.y, s.ball.r, 0, 7); c.fill();
      c.fillStyle = "#ffffff80"; c.beginPath(); c.arc(s.ball.x - 4, s.ball.y - 4, 4, 0, 7); c.fill();
      text(c, `Hole ${s.hole + 1}/${s.holes.length} · Strokes ${s.strokes}`, W / 2, 28, 17, "#d6ff64");
    }
  });
  function loadPutt(s) {
    const layouts = [
      { holes: [{ x: 740, y: 150 }], walls: [{ x: 430, y: 280, w: 80, h: 140 }], start: { x: 220, y: 480 } },
      { holes: [{ x: 250, y: 140 }], walls: [{ x: 500, y: 100, w: 80, h: 190 }, { x: 300, y: 330, w: 180, h: 60 }], start: { x: 200, y: 500 } },
      { holes: [{ x: 760, y: 480 }], walls: [{ x: 390, y: 250, w: 240, h: 60 }, { x: 580, y: 360, w: 60, h: 140 }], start: { x: 200, y: 470 } },
      { holes: [{ x: 760, y: 150 }], walls: [{ x: 400, y: 200, w: 70, h: 220 }, { x: 560, y: 420, w: 170, h: 56 }], start: { x: 200, y: 500 } },
      { holes: [{ x: 700, y: 140 }], walls: [{ x: 520, y: 300, w: 70, h: 170 }], start: { x: 480, y: 510 } }
    ];
    s.holes = layouts.map(l => l.holes[0]); s.walls = layouts[s.hole].walls;
    const start = layouts[s.hole].start;
    s.ball = { x: start.x, y: start.y, vx: 0, vy: 0, r: 12 }; s.moving = false; s.aiming = false; s.aim = { x: start.x, y: start.y };
    s.left = 112; s.right = 848; s.top = 66; s.bottom = 548;
  }

  // 12. Bullseye Archery
  TGO.def({
    id: "bullseye-archery", title: "Bullseye Archery", genres: ["sports"],
    controls: "Aim with the pointer or finger, hold to charge power, then release to shoot. Five arrows. The target moves with the wind.",
    init(s) {
      s.arrows = 5; s.total = 0; s.charging = false; s.charge = 0; s.flying = null; s.stuck = []; s.done = false;
      s.aim = { x: 800, y: 300 }; s.targetY = 300; s.wind = rand(-60, 60); s.flash = 0;
    },
    down(s, p) { if (s.done || s.flying) return; s.charging = true; s.charge = 0; s.aim = { x: p.x, y: p.y }; },
    move(s, p) { s.aim = { x: p.x, y: p.y }; },
    up(s) { if (s.charging && !s.done && !s.flying) fireArrow(s); s.charging = false; },
    key(s, k, down, repeat) {
      if (k !== " " || repeat) return;
      if (down && !s.flying && !s.done) { s.charging = true; s.charge = 0; }
      if (!down && s.charging) { fireArrow(s); s.charging = false; }
    },
    update(s, dt) {
      if (s.done) return;
      s.targetY = 300 + Math.sin(TGO.S.time * 1.15) * 115;
      s.flash = Math.max(0, s.flash - dt);
      if (s.charging) s.charge = Math.min(1, s.charge + dt / 1.1);
      if (s.flying) {
        const a = s.flying; a.vx += s.wind * 0.9 * dt; a.vy += 260 * dt; a.x += a.vx * dt; a.y += a.vy * dt;
        if (a.x >= 800) {
          const diff = Math.abs(a.y - s.targetY);
          const pts = diff < 18 ? 10 : diff < 42 ? 8 : diff < 72 ? 6 : diff < 105 ? 4 : diff < 145 ? 2 : 0;
          s.total += pts; s.arrows--; if (pts) add(pts * 10);
          s.stuck.push({ y: a.y, score: pts }); s.flying = null; s.flash = 0.25; s.wind = rand(-70, 70);
          if (s.arrows <= 0) { s.done = true; add(s.total * 5); end(`Five arrows — ${s.total} points.`); }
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
      for (const st of s.stuck) { c.strokeStyle = "#f4f7fb"; c.lineWidth = 3; c.beginPath(); c.moveTo(800, st.y); c.lineTo(772, st.y + 4); c.stroke(); c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(772, st.y + 4, 5, 0, 7); c.fill(); }
      c.save(); c.translate(140, 492); c.rotate(Math.atan2(s.aim.y - 492, s.aim.x - 140));
      c.fillStyle = "#7b4a2b"; c.beginPath(); c.arc(0, 0, 12, 0, 7); c.fill();
      c.strokeStyle = "#8a5a32"; c.lineWidth = 6; c.beginPath(); c.arc(18, 0, 42, -1.25, 1.25); c.stroke();
      c.strokeStyle = "#f4f7fb"; c.lineWidth = 2; c.beginPath(); c.moveTo(32, -39); c.lineTo(-2, 0); c.lineTo(32, 39); c.stroke();
      c.strokeStyle = "#d6ff64"; c.lineWidth = 4; c.beginPath(); c.moveTo(-10, 0); c.lineTo(72 + (s.charging ? s.charge * 26 : 10), 0); c.stroke();
      c.restore();
      if (!s.flying) {
        c.strokeStyle = "#ffffffcc"; c.lineWidth = 2; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(190, 492); c.lineTo(s.aim.x, s.aim.y); c.stroke(); c.setLineDash([]);
        c.strokeStyle = "#d6ff64"; c.lineWidth = 2; c.beginPath(); c.arc(s.aim.x, s.aim.y, 16, 0, 7); c.stroke();
      }
      if (s.flying) { c.strokeStyle = "#f4f7fb"; c.lineWidth = 3; c.beginPath(); c.moveTo(s.flying.x, s.flying.y); c.lineTo(s.flying.x - s.flying.vx * 0.036, s.flying.y - s.flying.vy * 0.036); c.stroke(); }
      if (s.charging) { c.fillStyle = "#ffffff33"; roundRect(c, 80, 556, 260, 14, 7); c.fill(); c.fillStyle = "#d6ff64"; roundRect(c, 80, 556, 260 * s.charge, 14, 7); c.fill(); }
      text(c, `Arrows ${s.arrows} · Score ${s.total}`, W / 2, 28, 18, "#f4f7fb");
      text(c, `Wind ${s.wind > 0 ? "→" : "←"} ${Math.abs(Math.round(s.wind))}`, W - 100, 28, 15, "#f4f7fb");
      if (s.flash > 0) { c.fillStyle = `rgba(214,255,100,${s.flash * 0.7})`; c.fillRect(0, 0, W, H); }
    }
  });
  function fireArrow(s) {
    if (s.done || s.flying) return;
    const charge = Math.max(0.25, s.charge), ay = 492, ax = 190, g = 260;
    const vx = 480 + charge * 430, t = (800 - ax) / vx;
    const vy = (s.aim.y - ay - 0.5 * g * t * t) / t;
    s.flying = { x: ax, y: ay, vx, vy };
    s.charging = false; s.charge = 0;
  }

  // 13. Ten Pin Bowling
  TGO.def({
    id: "bowling", title: "Ten Pin Bowling", genres: ["sports", "arcade"],
    controls: "Move the pointer to aim, hold click or touch to charge power, then release to bowl. Five frames, two rolls each.",
    init(s) {
      s.frame = 1; s.roll = 1; s.done = false; s.charging = false; s.charge = 0; s.aimX = W / 2;
      s.ball = null; s.pins = []; s.rolling = false; s.rollTimer = 0; s.standingBefore = 10; s.knockedThisRoll = 0; s.message = "Aim and hold to bowl";
      resetRack(s);
    },
    down(s, p) { if (s.done || s.rolling) return; s.charging = true; s.charge = 0; s.aimX = clamp(p.x, 350, 610); },
    move(s, p) { if (s.charging) s.aimX = clamp(p.x, 350, 610); },
    up(s) {
      if (!s.charging || s.done || s.rolling) { s.charging = false; return; }
      s.charging = false; beginRoll(s);
    },
    update(s, dt) {
      if (s.done) return;
      if (s.charging) s.charge = Math.min(1, s.charge + dt / 0.9);
      if (!s.rolling) return;
      s.rollTimer += dt;
      const b = s.ball;
      for (let step = 0; step < 4; step++) {
        const d = dt / 4;
        b.x += b.vx * d; b.y += b.vy * d;
        if (b.y < 96) { b.vy = Math.abs(b.vy) * 0.35; b.y = 96; }
        if (b.x < 344) { b.x = 344; b.vx = Math.abs(b.vx) * 0.6; }
        if (b.x > 616) { b.x = 616; b.vx = -Math.abs(b.vx) * 0.6; }
        for (const pin of s.pins) {
          if (pin.down) continue;
          const dx = pin.x - b.x, dy = pin.y - b.y, dist = Math.hypot(dx, dy) || 1;
          if (dist < 24) {
            pin.down = true; pin.vx = dx / dist * (180 + Math.random() * 120); pin.vy = dy / dist * (160 + Math.random() * 100);
            b.vx *= 0.9; b.vy *= 0.95; s.knockedThisRoll++; add(10);
          }
        }
        for (const pin of s.pins) if (pin.down) {
          pin.x += pin.vx * d; pin.y += pin.vy * d; pin.vx *= 0.9; pin.vy *= 0.9;
        }
      }
      if (s.rollTimer > 3.4 || (b.y < 96 && Math.hypot(b.vx, b.vy) < 80)) finishRoll(s);
    },
    draw(s, c) {
      c.fillStyle = "#11161f"; c.fillRect(0, 0, W, H);
      const g = c.createLinearGradient(0, 60, 0, 560); g.addColorStop(0, "#d6a25e"); g.addColorStop(1, "#8b5a31"); c.fillStyle = g;
      c.beginPath(); c.moveTo(280, 60); c.lineTo(680, 60); c.lineTo(640, 560); c.lineTo(320, 560); c.closePath(); c.fill();
      c.fillStyle = "#0d1218"; c.beginPath(); c.moveTo(250, 60); c.lineTo(280, 60); c.lineTo(320, 560); c.lineTo(280, 560); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(680, 60); c.lineTo(710, 60); c.lineTo(680, 560); c.lineTo(640, 560); c.closePath(); c.fill();
      c.strokeStyle = "#ffffff22"; c.lineWidth = 2;
      for (let y = 120; y < 540; y += 70) { c.beginPath(); c.moveTo(285, y); c.lineTo(675, y); c.stroke(); }
      c.fillStyle = "#ffffff18"; for (let i = 0; i < 7; i++) { const x = 350 + i * 43; c.beginPath(); c.moveTo(x, 510); c.lineTo(x + 12, 480); c.lineTo(x + 24, 510); c.closePath(); c.fill(); }
      if (!s.rolling) { c.strokeStyle = "#d6ff64"; c.lineWidth = 4; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(480, 520); c.lineTo(s.aimX, 160); c.stroke(); c.setLineDash([]); }
      if (!s.rolling && s.ball) { c.fillStyle = "#202a3a"; c.beginPath(); c.arc(s.ball.x, s.ball.y, 17, 0, 7); c.fill(); c.fillStyle = "#ffffff44"; c.beginPath(); c.arc(s.ball.x - 5, s.ball.y - 6, 5, 0, 7); c.fill(); }
      else if (s.rolling) { c.fillStyle = "#202a3a"; c.beginPath(); c.arc(s.ball.x, s.ball.y, 17, 0, 7); c.fill(); c.fillStyle = "#ffffff55"; c.beginPath(); c.arc(s.ball.x - 5, s.ball.y - 6, 5, 0, 7); c.fill(); }
      for (const pin of s.pins) {
        c.save(); c.translate(pin.x, pin.y); if (pin.down) c.globalAlpha = 0.55;
        c.fillStyle = "#f5f1e8"; c.beginPath(); c.ellipse(0, 0, 10, 19, 0, 0, 7); c.fill();
        c.fillStyle = "#e05757"; c.fillRect(-10, -5, 20, 5);
        c.fillStyle = "#c9c3b6"; c.beginPath(); c.arc(0, 16, 8, 0, 7); c.fill(); c.restore();
      }
      if (s.charging) {
        c.fillStyle = "#ffffff33"; roundRect(c, 700, 500, 200, 18, 9); c.fill();
        c.fillStyle = s.charge > 0.8 ? "#ff6b6b" : "#d6ff64"; roundRect(c, 700, 500, 200 * s.charge, 18, 9); c.fill();
        text(c, "POWER", 800, 484, 13, "#d6ff64");
      }
      text(c, `Frame ${s.frame}/5 · Roll ${s.roll}`, W / 2, 28, 18, "#d6ff64");
      text(c, s.message, 220, 100, 15, "#b7c6d8", "center");
      text(c, `Knocked ${s.pins.filter(p => p.down).length}/10`, 740, 100, 15, "#f4f7fb", "center");
    }
  });
  function resetRack(s) {
    s.pins = [];
    let idx = 0;
    for (let row = 0; row < 4; row++) {
      const count = row + 1, y = 150 + row * 38;
      for (let i = 0; i < count; i++) s.pins.push({ x: W / 2 + (i - (count - 1) / 2) * 40, y, down: false, vx: 0, vy: 0 });
    }
    // Spread the front row wider into a standard triangle.
    s.pins.forEach((pin, i) => {
      const rows = [1, 2, 3, 4]; let count = 0, row = 0;
      for (let r = 0; r < rows.length; r++) { if (i < count + rows[r]) { row = r; break; } count += rows[r]; }
      const pos = i - count; pin.x = W / 2 + (pos - (row) / 2) * 42; pin.y = 150 + row * 38;
    });
    s.knockedThisRoll = 0; s.standingBefore = 10; s.rollTimer = 0; s.rolling = false;
    s.ball = { x: 480, y: 528, vx: 0, vy: 0 };
  }
  function beginRoll(s) {
    const power = 0.35 + s.charge * 0.65;
    s.rolling = true; s.rollTimer = 0; s.standingBefore = s.pins.filter(p => !p.down).length; s.knockedThisRoll = 0;
    s.ball.x = 480; s.ball.y = 528;
    const dx = s.aimX - 480, dy = 120 - 528, dist = Math.hypot(dx, dy) || 1;
    const speed = 660 + power * 360;
    s.ball.vx = dx / dist * speed; s.ball.vy = dy / dist * speed;
    s.charge = 0; s.message = "Rolling...";
  }
  function finishRoll(s) {
    s.rolling = false; s.ball.vx = 0; s.ball.vy = 0;
    const standing = s.pins.filter(p => !p.down).length;
    const strike = standing === 0 && s.roll === 1;
    if (strike) { add(20); s.frame++; s.roll = 1; }
    else if (s.roll === 1) { s.roll = 2; }
    else { s.frame++; s.roll = 1; }
    if (s.frame > 5) {
      s.done = true; add(50); end(`Five frames complete — ${TGO.S.score} points.`); return;
    }
    if (strike || s.roll === 1) {
      resetRack(s);
      s.message = strike ? "STRIKE! +20 bonus — new frame" : "New frame — aim and bowl";
    } else {
      s.ball.x = 480; s.ball.y = 528; s.ball.vx = 0; s.ball.vy = 0; s.rollTimer = 0; s.knockedThisRoll = 0;
      s.message = `Roll 2 — ${standing} pins left`;
    }
  }

  // 14. Alpine Slalom
  TGO.def({
    id: "alpine-slalom", title: "Alpine Slalom", genres: ["racing", "sports"],
    controls: "Left / Right, A / D, or the on-screen pad steer the skier. Pass between every gate and avoid the trees. The slope gets faster.",
    touch: { dpad: true, action: false },
    init(s) {
      s.x = W / 2; s.vx = 0; s.speed = 270; s.gates = []; s.trees = []; s.gateTimer = 0.4; s.treeTimer = 1.1; s.gatesPassed = 0; s.distance = 0; s.done = false; s.flash = 0;
    },
    update(s, dt) {
      if (s.done) return;
      const dir = (key("arrowright", "d") ? 1 : 0) - (key("arrowleft", "a") ? 1 : 0);
      s.vx += dir * 1800 * dt; s.vx *= Math.pow(0.0009, dt);
      s.vx = clamp(s.vx, -430, 430);
      s.x = clamp(s.x + s.vx * dt, 50, W - 50);
      s.speed = Math.min(620, s.speed + 7 * dt);
      s.distance += s.speed * dt; s.flash = Math.max(0, s.flash - dt);
      s.gateTimer -= dt;
      if (s.gateTimer <= 0) {
        s.gateTimer = Math.max(0.72, 1.25 - s.distance / 7000);
        const gap = Math.max(120, 178 - s.distance / 140);
        let cx = W / 2;
        for (let attempt = 0; attempt < 8; attempt++) {
          cx = rand(gap / 2 + 70, W - gap / 2 - 70);
          if (!s.trees.some(t => t.y < 160 && Math.abs(t.x - cx) < gap / 2 + 34)) break;
        }
        s.gates.push({ x: cx, gap, y: -40, scored: false });
      }
      s.treeTimer -= dt;
      if (s.treeTimer <= 0) {
        s.treeTimer = rand(0.45, 1.05);
        const tx = rand(60, W - 60);
        if (!s.gates.some(g => g.y < 120 && Math.abs(g.x - tx) < g.gap / 2 + 30)) s.trees.push({ x: tx, y: -60, r: 24 });
      }
      for (const g of s.gates) {
        g.y += s.speed * dt;
        if (!g.scored && g.y > 400) {
          g.scored = true;
          const edge = Math.abs(s.x - g.x);
          if (edge < g.gap / 2 - 12) { s.gatesPassed++; add(10 + Math.floor(s.speed / 120)); s.flash = 0.14; }
          else if (Math.abs(edge - g.gap / 2) < 22) { end(`Clipped a gate after ${s.gatesPassed} gates.`); return; }
        }
      }
      for (const t of s.trees) {
        t.y += s.speed * dt;
        if (hit(s.x, 430, 19, t.x, t.y, t.r)) { end(`Crashed into a tree after ${s.gatesPassed} gates.`); return; }
      }
      s.gates = s.gates.filter(g => g.y < 660); s.trees = s.trees.filter(t => t.y < 660);
      const n = Math.floor(s.distance / 400);
      if (n > (s.rewarded || 0)) { add(n - (s.rewarded || 0)); s.rewarded = n; }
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
        for (const side of [-1, 1]) {
          const x = gate.x + side * gate.gap / 2;
          c.strokeStyle = "#34465e"; c.lineWidth = 5; c.beginPath(); c.moveTo(x, gate.y - 26); c.lineTo(x, gate.y + 24); c.stroke();
          c.fillStyle = side < 0 ? "#ff6b6b" : "#6ee7f2";
          c.beginPath(); c.moveTo(x, gate.y - 26); c.lineTo(x + (side < 0 ? 30 : -30), gate.y - 14); c.lineTo(x, gate.y - 2); c.closePath(); c.fill();
        }
        c.strokeStyle = "#ffffff88"; c.setLineDash([7, 8]); c.lineWidth = 2; c.beginPath(); c.moveTo(gate.x - gate.gap / 2 + 14, gate.y); c.lineTo(gate.x + gate.gap / 2 - 14, gate.y); c.stroke(); c.setLineDash([]);
      }
      c.save(); c.translate(s.x, 430); c.rotate(clamp(s.vx / 900, -0.4, 0.4));
      c.strokeStyle = "#5b3d25"; c.lineWidth = 5; c.beginPath(); c.moveTo(-28, 28); c.lineTo(28, 28); c.stroke();
      c.fillStyle = "#ff6b6b"; roundRect(c, -18, -12, 36, 34, 12); c.fill();
      c.fillStyle = "#ffe0c2"; c.beginPath(); c.arc(0, -26, 15, 0, 7); c.fill();
      c.fillStyle = "#6ee7f2"; roundRect(c, -18, -42, 36, 13, 6); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(-5, -23, 2.5, 0, 7); c.arc(5, -23, 2.5, 0, 7); c.fill();
      c.restore();
      c.fillStyle = s.flash > 0 ? "rgba(214,255,100,.28)" : "transparent"; c.fillRect(0, 0, W, H);
      text(c, `Gates ${s.gatesPassed} · ${Math.round(s.distance / 10)}m`, 22, 27, 16, "#17324a", "left");
      text(c, `Speed ${Math.round(s.speed)}`, W - 22, 27, 16, "#17324a", "right");
    }
  });

  // 15. Nitro Drag
  TGO.def({
    id: "nitro-drag", title: "Nitro Drag", genres: ["racing", "action"],
    controls: "Press Space, click, tap, or SHIFT at the green light to launch. Shift again near the green line on the rev gauge. Finish the quarter mile fast.",
    touch: { dpad: false, action: " ", actionLabel: "SHIFT" },
    init(s) {
      s.phase = "lights"; s.lights = 3; s.lightTimer = 0.7; s.green = false; s.done = false;
      s.time = 0; s.gear = 0; s.rpm = 1200; s.speed = 0; s.distance = 0; s.perfect = 0; s.message = "Wait for green, then launch"; s.flash = 0; s.react = 0;
    },
    down(s) { dragAction(s); },
    press(s, k) { if (k === " " || k === "enter" || k === "z") dragAction(s); },
    update(s, dt) {
      if (s.done) return;
      s.flash = Math.max(0, s.flash - dt);
      if (s.phase === "lights") {
        s.lightTimer -= dt;
        if (s.lightTimer <= 0) {
          if (s.lights > 1) { s.lights--; s.lightTimer = 0.7; }
          else { s.lights = 0; s.green = true; s.phase = "ready"; s.react = 0; s.message = "GO! Launch now"; }
        }
        return;
      }
      if (s.phase === "ready") { s.react += dt; return; }
      if (s.phase === "run") {
        s.time += dt;
        const gearMax = [0, 30, 48, 66, 84][s.gear] || 84;
        const sweet = s.gear < 4 && s.rpm >= 7600 && s.rpm <= 9200;
        const accel = (s.gear === 1 ? 46 : 28) * (s.rpm > 9300 ? 0.2 : 1);
        s.speed = Math.min(96, s.speed + accel * dt);
        if (s.gear >= 4) { s.speed = Math.max(s.speed, 72 + Math.min(12, s.time * 2)); }
        s.rpm += (s.rpm > 9300 ? 1400 : 2600 + s.gear * 380) * dt;
        if (s.rpm > 9600) s.rpm = 9300;
        s.distance += s.speed * dt;
        if (s.distance >= 402) {
          s.phase = "done"; s.done = true;
          const pts = Math.max(100, Math.round(3000 - s.time * 210 + s.perfect * 180 + Math.max(0, 1.2 - s.react) * 120));
          add(pts); end(`Quarter mile in ${s.time.toFixed(2)}s — ${s.perfect} perfect shifts.`);
        }
      }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#081328"); g.addColorStop(0.45, "#122c55"); g.addColorStop(0.45, "#141a24"); g.addColorStop(1, "#0a0d13"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 5; i++) { const y = 260 + i * 68; c.fillStyle = "#ffffff0d"; c.fillRect(0, y, W, 3); }
      c.fillStyle = "#ffffff22"; c.fillRect(W / 2 - 50, 252, 100, 6); c.fillRect(W / 2 - 50, 520, 100, 6);
      c.fillStyle = "#2a3444"; for (let i = 0; i < 8; i++) { const x = ((i * 160 - (s.distance || 0) * 6) % (W + 160) + W + 160) % (W + 160) - 80; c.fillRect(x, 466, 90, 8); }
      c.save(); c.translate(W / 2, 400);
      c.fillStyle = "#ff6b6b"; roundRect(c, -72, -28, 144, 40, 14); c.fill();
      c.fillStyle = "#ffd0c0"; roundRect(c, -34, -48, 62, 28, 12); c.fill();
      c.fillStyle = "#6ee7f2"; roundRect(c, -58, -18, 34, 16, 5); c.fill(); roundRect(c, 24, -18, 34, 16, 5); c.fill();
      c.fillStyle = "#11151c"; c.beginPath(); c.arc(-42, 16, 20, 0, 7); c.arc(42, 16, 20, 0, 7); c.fill();
      c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(-42, 16, 9, 0, 7); c.arc(42, 16, 9, 0, 7); c.fill();
      c.restore();
      const cx = W / 2, cy = 500, r = 105;
      c.strokeStyle = "#253248"; c.lineWidth = 16; c.beginPath(); c.arc(cx, cy, r, Math.PI, 0); c.stroke();
      const a = Math.PI + clamp((s.rpm - 800) / 8800, 0, 1) * Math.PI;
      c.strokeStyle = s.rpm > 9200 ? "#ff6b6b" : s.rpm > 7600 ? "#d6ff64" : "#6ee7f2"; c.lineWidth = 10; c.beginPath(); c.arc(cx, cy, r, Math.PI, a); c.stroke();
      c.strokeStyle = "#d6ff6488"; c.lineWidth = 4; c.beginPath(); c.arc(cx, cy, r, Math.PI + 0.8 * Math.PI, Math.PI + 0.98 * Math.PI); c.stroke();
      c.save(); c.translate(cx, cy); c.rotate(a); c.strokeStyle = "#fff"; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 10); c.lineTo(r - 18, 0); c.stroke(); c.restore();
      text(c, `${Math.round(s.rpm)} RPM`, cx, cy - 38, 18, "#f4f7fb");
      text(c, `GEAR ${Math.max(1, s.gear)}/4`, cx, cy - 12, 15, "#8fa0b8");
      if (s.phase === "lights" || s.phase === "ready") {
        for (let i = 0; i < 3; i++) {
          c.fillStyle = s.green ? "#8cff98" : (s.lights <= 3 - i ? "#ff6b6b" : "#223044");
          c.beginPath(); c.arc(W / 2 - 70 + i * 70, 120, 24, 0, 7); c.fill();
        }
        text(c, s.message, W / 2, 180, 21, s.green ? "#8cff98" : "#ffb86b");
      } else {
        c.fillStyle = "#1a2536"; roundRect(c, 220, 92, 520, 18, 9); c.fill();
        c.fillStyle = "#d6ff64"; roundRect(c, 220, 92, 520 * clamp(s.distance / 402, 0, 1), 18, 9); c.fill();
        text(c, `${Math.round(s.distance * 1.6)} ft · ${s.time.toFixed(2)}s`, W / 2, 136, 18, "#f4f7fb");
      }
      text(c, s.green && s.phase === "ready" ? "Perfect launch window" : "1/4 mile drag", W - 26, 28, 15, "#8fa0b8", "right");
      if (s.flash > 0) { c.fillStyle = `rgba(214,255,100,${s.flash * 0.55})`; c.fillRect(0, 0, W, H); }
    }
  });
  function dragAction(s) {
    if (s.done) return;
    if (s.phase === "lights") { s.done = true; end("False start! You launched before the green light."); return; }
    if (s.phase === "ready") {
      s.phase = "run"; s.gear = 1; s.rpm = 2200; s.speed = 8; s.distance = 0; s.time = 0; s.message = ""; s.flash = 0.2;
      return;
    }
    if (s.phase === "run" && s.gear < 4) {
      if (s.rpm >= 7600 && s.rpm <= 9200) { s.perfect++; s.speed += 8; s.flash = 0.2; s.message = "PERFECT SHIFT"; }
      else if (s.rpm < 6800) { s.speed = Math.max(4, s.speed * 0.62); s.message = "Early shift — lost speed"; }
      else { s.speed *= 0.92; s.message = "Late shift — engine bogged"; }
      s.gear++; s.rpm = 2100;
      if (s.gear === 4) s.message = "Top gear — hold it!";
    }
  }

  // 16. Mancala
  TGO.def({
    id: "mancala", title: "Mancala", genres: ["puzzle", "strategy"],
    controls: "Click or tap one of your six bottom pits to sow the stones. Last stone in your store gives another turn. End with more stones in your store to win.",
    init(s) {
      s.slots = Array(14).fill(4); s.slots[6] = 0; s.slots[13] = 0;
      s.turn = "p"; s.aiTimer = 0; s.done = false; s.message = "Your turn"; s.flash = 0;
    },
    down(s, p) {
      if (s.done || s.turn !== "p" || s.aiTimer > 0) return;
      const cell = mancalaPitAt(p);
      if (cell && cell.side === "p" && s.slots[cell.index] > 0) playerSow(s, cell.index);
    },
    update(s, dt) {
      if (s.done) return;
      s.flash = Math.max(0, s.flash - dt);
      if (s.turn === "a" && s.aiTimer > 0) {
        s.aiTimer -= dt;
        if (s.aiTimer <= 0) aiSow(s);
      }
    },
    draw(s, c) {
      c.fillStyle = "#14100b"; c.fillRect(0, 0, W, H);
      const g = c.createLinearGradient(0, 80, 0, 520); g.addColorStop(0, "#9a6538"); g.addColorStop(1, "#5d3a20"); c.fillStyle = g;
      roundRect(c, 120, 86, 720, 420, 34); c.fill();
      c.strokeStyle = "#3e2412"; c.lineWidth = 8; roundRect(c, 120, 86, 720, 420, 34); c.stroke();
      for (let i = 0; i < 6; i++) {
        const x = 330 + i * 82;
        drawMancalaPit(c, x, 398, 31, s.slots[i], "#2b1a0d", s.turn === "p");
        drawMancalaPit(c, x, 190, 31, s.slots[12 - i], "#2b1a0d", s.turn === "a");
      }
      drawMancalaPit(c, 190, 294, 62, s.slots[13], "#2b1a0d", false);
      drawMancalaPit(c, 770, 294, 62, s.slots[6], "#2b1a0d", s.turn === "p");
      text(c, "CPU", 190, 386, 14, "#f4c998");
      text(c, "YOU", 770, 386, 14, "#d6ff64");
      text(c, s.message, W / 2, 48, 20, s.flash > 0 ? "#d6ff64" : "#f4f7fb", "center", 800);
      text(c, `You ${s.slots[6]} · CPU ${s.slots[13]}`, W / 2, 550, 16, "#b7c6d8");
    }
  });
  function mancalaPitAt(p) {
    for (let i = 0; i < 6; i++) {
      const x = 330 + i * 82;
      if (Math.hypot(p.x - x, p.y - 398) < 34) return { side: "p", index: i };
      if (Math.hypot(p.x - x, p.y - 190) < 34) return { side: "a", index: 12 - i };
    }
    return null;
  }
  function drawMancalaPit(c, x, y, r, stones, color, active) {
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
  function playerSow(s, start) {
    const res = sowMancala(s.slots, start, true);
    if (res.storeGain) add(res.storeGain);
    if (res.capture) add(res.capture);
    s.flash = 0.2;
    if (res.extra) { s.message = "Extra turn!"; }
    else { s.turn = "a"; s.aiTimer = 0.55; s.message = "CPU is thinking..."; }
    checkMancalaEnd(s);
  }
  function aiSow(s) {
    if (s.done) return;
    let best = null, bestScore = -1e9;
    for (let i = 7; i <= 12; i++) {
      if (!s.slots[i]) continue;
      const copy = s.slots.slice(); const res = sowMancala(copy, i, false);
      const score = (copy[13] - s.slots[13]) * 2 + res.capture * 2.5 + res.extra * 5 + copy[i] * 0.1;
      if (score > bestScore) { bestScore = score; best = { i, res }; }
    }
    if (!best) { finishMancala(s); return; }
    const res = sowMancala(s.slots, best.i, false);
    if (res.extra) { s.aiTimer = 0.45; s.message = "CPU gets another turn"; }
    else { s.turn = "p"; s.message = "Your turn"; }
    checkMancalaEnd(s);
  }
  function sowMancala(slots, start, player) {
    let stones = slots[start]; slots[start] = 0;
    let idx = start, last = start, storeGain = 0, capture = 0;
    const ownStore = player ? 6 : 13, skip = player ? 13 : 6;
    while (stones > 0) {
      idx = (idx + 1) % 14;
      if (idx === skip) continue;
      slots[idx]++; stones--; last = idx;
      if (idx === ownStore) storeGain++;
    }
    let extra = last === ownStore;
    if (!extra) {
      const isOwnPit = player ? (last >= 0 && last <= 5) : (last >= 7 && last <= 12);
      if (isOwnPit && slots[last] === 1) {
        const opp = player ? 12 - last : 12 - last;
        if (slots[opp] > 0) { capture = slots[opp] + 1; slots[ownStore] += capture; slots[last] = 0; slots[opp] = 0; }
      }
    }
    return { extra, storeGain, capture };
  }
  function checkMancalaEnd(s) {
    if (s.done) return;
    const pLeft = s.slots.slice(0, 6).reduce((a, b) => a + b, 0);
    const aLeft = s.slots.slice(7, 13).reduce((a, b) => a + b, 0);
    if (pLeft === 0 || aLeft === 0) finishMancala(s);
  }
  function finishMancala(s) {
    if (s.done) return;
    s.done = true;
    for (let i = 0; i < 6; i++) { s.slots[6] += s.slots[i]; s.slots[i] = 0; }
    for (let i = 7; i < 13; i++) { s.slots[13] += s.slots[i]; s.slots[i] = 0; }
    const you = s.slots[6], cpu = s.slots[13];
    if (you > cpu) add(50);
    add(you * 2);
    end(you === cpu ? `It's a tie ${you}–${cpu}.` : you > cpu ? `You win ${you}–${cpu}!` : `CPU wins ${cpu}–${you}.`);
  }
})();
