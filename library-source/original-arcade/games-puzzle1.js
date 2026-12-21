/* Original puzzle and strategy games, part 1. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, roundRect, text, add, end } = TGO;

  TGO.def({
    id: "match-three", title: "Match Three Gems", genres: ["puzzle", "arcade"],
    controls: "Click or tap a gem, then click an adjacent gem to swap them. Match three or more in a row or column. You have 75 seconds.",
    touch: { dpad: false, action: false },
    init(s) {
      s.cols = 8; s.rows = 8; s.cell = 62; s.ox = (W - s.cols * s.cell) / 2; s.oy = (H - s.cols * s.cell) / 2;
      s.colors = ["#ff6b6b", "#6ee7f2", "#ffe66d", "#8cff98", "#c792ff", "#ffb86b"];
      s.grid = [];
      for (let y = 0; y < s.rows; y++) {
        s.grid[y] = [];
        for (let x = 0; x < s.cols; x++) {
          let t;
          do { t = ri(0, s.colors.length - 1); } while ((x >= 2 && s.grid[y][x - 1] === t && s.grid[y][x - 2] === t) || (y >= 2 && s.grid[y - 1][x] === t && s.grid[y - 2][x] === t));
          s.grid[y][x] = t;
        }
      }
      s.sel = null;
    },
    down(s, p) {
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x < 0 || y < 0 || x >= s.cols || y >= s.rows) return;
      if (!s.sel) { s.sel = { x, y }; return; }
      if (s.sel.x === x && s.sel.y === y) { s.sel = null; return; }
      if (Math.abs(s.sel.x - x) + Math.abs(s.sel.y - y) === 1) {
        const a = s.sel; const tmp = s.grid[a.y][a.x]; s.grid[a.y][a.x] = s.grid[y][x]; s.grid[y][x] = tmp;
        const matches = findMatches(s);
        if (!matches.size) { const back = s.grid[a.y][a.x]; s.grid[a.y][a.x] = s.grid[y][x]; s.grid[y][x] = back; }
        else resolveMatches(s);
        s.sel = null;
      } else s.sel = { x, y };
    },
    update(s) { if (TGO.S.time >= 75) end(`Time! Final score ${Math.floor(TGO.S.score)}.`); },
    draw(s, c) {
      c.fillStyle = "#0d101c"; c.fillRect(0, 0, W, H);
      roundRect(c, s.ox - 10, s.oy - 10, s.cols * s.cell + 20, s.cols * s.cell + 20, 18); c.fillStyle = "#151c2c"; c.fill();
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
        const t = s.grid[y][x]; const px = s.ox + x * s.cell + s.cell / 2, py = s.oy + y * s.cell + s.cell / 2;
        c.fillStyle = s.colors[t]; roundRect(c, px - 24, py - 24, 48, 48, 13); c.fill();
        c.fillStyle = "#ffffff44"; roundRect(c, px - 15, py - 17, 18, 8, 4); c.fill();
        if (s.sel && s.sel.x === x && s.sel.y === y) { c.strokeStyle = "#fff"; c.lineWidth = 4; roundRect(c, px - 28, py - 28, 56, 56, 15); c.stroke(); }
      }
      text(c, `Time ${Math.max(0, Math.ceil(75 - TGO.S.time))}s`, 22, 28, 16, "#d6ff64", "left");
    }
  });
  function findMatches(s) {
    const out = new Set();
    for (let y = 0; y < s.rows; y++) {
      let run = 1;
      for (let x = 1; x <= s.cols; x++) {
        if (x < s.cols && s.grid[y][x] === s.grid[y][x - 1]) run++;
        else { if (run >= 3) for (let k = x - run; k < x; k++) out.add(k + "," + y); run = 1; }
      }
    }
    for (let x = 0; x < s.cols; x++) {
      let run = 1;
      for (let y = 1; y <= s.rows; y++) {
        if (y < s.rows && s.grid[y][x] === s.grid[y - 1][x]) run++;
        else { if (run >= 3) for (let k = y - run; k < y; k++) out.add(x + "," + k); run = 1; }
      }
    }
    return out;
  }
  function resolveMatches(s) {
    let chain = 1;
    for (let guard = 0; guard < 30; guard++) {
      const matches = findMatches(s);
      if (!matches.size) break;
      add(matches.size * 10 * chain); chain += 1;
      for (const key of matches) { const [x, y] = key.split(",").map(Number); s.grid[y][x] = -1; }
      for (let x = 0; x < s.cols; x++) {
        const col = [];
        for (let y = s.rows - 1; y >= 0; y--) if (s.grid[y][x] !== -1) col.push(s.grid[y][x]);
        while (col.length < s.rows) col.push(ri(0, s.colors.length - 1));
        for (let y = s.rows - 1, i = 0; y >= 0; y--, i++) s.grid[y][x] = col[i];
      }
    }
  }

  TGO.def({
    id: "tic-tac-toe", title: "Tic-Tac-Toe", genres: ["puzzle", "multiplayer"],
    controls: "Click or tap an empty square to place X. The computer plays O. Get three in a row to win.",
    touch: { dpad: false, action: false },
    init(s) { s.b = Array(9).fill(0); s.done = false; s.cpu = 0; s.ox = (W - 450) / 2; s.oy = 75; s.cell = 150; },
    down(s, p) {
      if (s.done || s.cpu > 0) return;
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x < 0 || y < 0 || x > 2 || y > 2) return;
      const i = y * 3 + x; if (s.b[i]) return;
      s.b[i] = 1;
      if (finish(s)) return;
      s.cpu = 0.35;
    },
    update(s, dt) {
      if (s.cpu > 0) { s.cpu -= dt; if (s.cpu <= 0) { const m = bestMove(s.b, 2); if (m >= 0) s.b[m] = 2; finish(s); } }
    },
    draw(s, c) {
      c.fillStyle = "#0d1420"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#151f30"; roundRect(c, s.ox - 14, s.oy - 14, 478, 478, 20); c.fill();
      c.strokeStyle = "#42536b"; c.lineWidth = 5;
      for (let i = 1; i < 3; i++) { c.beginPath(); c.moveTo(s.ox + i * s.cell, s.oy); c.lineTo(s.ox + i * s.cell, s.oy + 450); c.stroke(); c.beginPath(); c.moveTo(s.ox, s.oy + i * s.cell); c.lineTo(s.ox + 450, s.oy + i * s.cell); c.stroke(); }
      s.b.forEach((v, i) => {
        const cx = s.ox + (i % 3) * s.cell + 75, cy = s.oy + Math.floor(i / 3) * s.cell + 75;
        if (v === 1) { c.strokeStyle = "#d6ff64"; c.lineWidth = 13; c.lineCap = "round"; c.beginPath(); c.moveTo(cx - 36, cy - 36); c.lineTo(cx + 36, cy + 36); c.moveTo(cx + 36, cy - 36); c.lineTo(cx - 36, cy + 36); c.stroke(); }
        if (v === 2) { c.strokeStyle = "#6ee7f2"; c.lineWidth = 13; c.beginPath(); c.arc(cx, cy, 38, 0, Math.PI * 2); c.stroke(); }
      });
      text(c, "You are X · Computer is O", W / 2, 30, 15, "#8fa0b8");
    }
  });
  function winnerOf(b) {
    const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    for (const [a, b1, c] of lines) if (b[a] && b[a] === b[b1] && b[a] === b[c]) return b[a];
    return b.every(v => v) ? 3 : 0;
  }
  function finish(s) {
    const w = winnerOf(s.b);
    if (!w) return false;
    s.done = true;
    if (w === 1) { add(1); end("You win! Nice line."); }
    else if (w === 2) end("The computer won this round.");
    else end("It is a draw.");
    return true;
  }
  function bestMove(b, me) {
    let bestScore = -Infinity, best = -1;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = me; const score = minimax(b, 0, false, me); b[i] = 0;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
  }
  function minimax(b, depth, maxing, me) {
    const w = winnerOf(b);
    if (w === me) return 10 - depth; if (w === 3) return 0; if (w) return depth - 10;
    const other = me === 1 ? 2 : 1; let best = maxing ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = maxing ? me : other;
      const v = minimax(b, depth + 1, !maxing, me); b[i] = 0;
      best = maxing ? Math.max(best, v) : Math.min(best, v);
    }
    return best;
  }

  TGO.def({
    id: "connect-four", title: "Connect Four", genres: ["puzzle", "multiplayer", "strategy"],
    controls: "Click or tap a column to drop a red disc. The computer plays yellow. Connect four discs in any direction to win.",
    touch: { dpad: false, action: false },
    init(s) { s.cols = 7; s.rows = 6; s.cell = 72; s.ox = (W - 7 * 72) / 2; s.oy = 68; s.board = Array.from({ length: 6 }, () => Array(7).fill(0)); s.done = false; s.cpu = 0; },
    down(s, p) {
      if (s.done || s.cpu > 0) return;
      const col = Math.floor((p.x - s.ox) / s.cell);
      if (col < 0 || col >= 7 || p.y < s.oy - 20 || p.y > s.oy + 432) return;
      if (drop(s, col, 1)) { if (checkFour(s, 1)) { s.done = true; add(1); end("You connected four. You win!"); return; } if (full(s)) { s.done = true; end("It is a draw."); return; } s.cpu = 0.45; }
    },
    update(s, dt) {
      if (s.cpu > 0) {
        s.cpu -= dt;
        if (s.cpu <= 0) {
          const col = chooseFourColumn(s);
          if (col < 0) { s.done = true; end("It is a draw."); return; }
          drop(s, col, 2);
          if (checkFour(s, 2)) { s.done = true; end("The computer connected four."); return; }
          if (full(s)) { s.done = true; end("It is a draw."); }
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0b1320"; c.fillRect(0, 0, W, H);
      const chosen = chooseFourColumn(s);
      if (chosen >= 0 && s.cpu > 0) { c.fillStyle = "#ffe66d88"; c.beginPath(); c.arc(s.ox + chosen * s.cell + s.cell / 2, 38, 18, 0, 7); c.fill(); }
      c.fillStyle = "#2857a8"; roundRect(c, s.ox - 12, s.oy - 12, 528, 456, 20); c.fill();
      for (let r = 0; r < 6; r++) for (let col = 0; col < 7; col++) {
        const cx = s.ox + col * s.cell + s.cell / 2, cy = s.oy + r * s.cell + s.cell / 2;
        c.fillStyle = "#0b1320"; c.beginPath(); c.arc(cx, cy, 28, 0, 7); c.fill();
        if (s.board[r][col]) { c.fillStyle = s.board[r][col] === 1 ? "#ff6b6b" : "#ffe66d"; c.beginPath(); c.arc(cx, cy, 27, 0, 7); c.fill(); c.fillStyle = "#ffffff40"; c.beginPath(); c.arc(cx - 9, cy - 10, 8, 0, 7); c.fill(); }
      }
    }
  });
  function fullCol(s, col) { return s.board[0][col] !== 0; }
  function drop(s, col, who) {
    if (fullCol(s, col)) return false;
    for (let r = 5; r >= 0; r--) if (!s.board[r][col]) { s.board[r][col] = who; return true; }
    return false;
  }
  function full(s) { return s.board[0].every(v => v); }
  function checkFour(s, who) {
    for (let r = 0; r < 6; r++) for (let col = 0; col < 7; col++) {
      if (s.board[r][col] !== who) continue;
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        let ok = true;
        for (let k = 1; k < 4; k++) { const rr = r + dr * k, cc = col + dc * k; if (rr < 0 || rr > 5 || cc < 0 || cc > 6 || s.board[rr][cc] !== who) { ok = false; break; } }
        if (ok) return true;
      }
    }
    return false;
  }
  function wouldWin(s, col, who) {
    let r = -1; for (let y = 5; y >= 0; y--) if (!s.board[y][col]) { r = y; break; }
    if (r < 0) return false;
    s.board[r][col] = who; const win = checkFour(s, who); s.board[r][col] = 0; return win;
  }
  function chooseFourColumn(s) {
    const order = [3, 2, 4, 1, 5, 0, 6];
    for (const who of [2, 1]) {
      for (const col of order) if (!fullCol(s, col) && wouldWin(s, col, who)) return col;
    }
    for (const col of order) if (!fullCol(s, col)) return col;
    return -1;
  }

  TGO.def({
    id: "memory-match", title: "Memory Match", genres: ["puzzle", "memory"],
    controls: "Click or tap two cards to turn them over. Match all eight pairs in as few moves as you can.",
    touch: { dpad: false, action: false },
    init(s) {
      s.symbols = ["★", "●", "▲", "■", "◆", "♥", "♣", "♠"];
      s.deck = [...s.symbols, ...s.symbols].sort(() => Math.random() - 0.5).map((sym, i) => ({ sym, open: false, done: false, i }));
      s.first = null; s.lock = 0; s.moves = 0; s.cell = 106; s.gap = 14; s.ox = (W - (4 * 106 + 3 * 14)) / 2; s.oy = 78;
    },
    down(s, p) {
      if (s.lock > 0) return;
      const x = Math.floor((p.x - s.ox) / (s.cell + s.gap)), y = Math.floor((p.y - s.oy) / (s.cell + s.gap));
      if (x < 0 || y < 0 || x > 3 || y > 3) return;
      const idx = y * 4 + x; const card = s.deck[idx];
      if (!card || card.open || card.done) return;
      if (s.first === idx) return;
      card.open = true;
      if (s.first === null) { s.first = idx; return; }
      s.moves += 1;
      if (s.deck[s.first].sym === card.sym) {
        s.deck[s.first].done = true; card.done = true; s.first = null; add(10); TGO.S.best = Math.max(TGO.S.best, Math.floor(TGO.S.score));
        if (s.deck.every(card => card.done)) end(`All matched in ${s.moves} moves and ${Math.round(TGO.S.time)} seconds!`);
      } else { const prev = s.deck[s.first]; s.first = null; s.lock = 0.7; s.lockPair = [prev, card]; }
    },
    update(s, dt) {
      if (s.lock > 0) { s.lock -= dt; if (s.lock <= 0) { s.lock = 0; s.lockPair.forEach(card => { card.open = false; }); s.lockPair = null; } }
    },
    draw(s, c) {
      c.fillStyle = "#0e111b"; c.fillRect(0, 0, W, H);
      s.deck.forEach((card, idx) => {
        const x = s.ox + (idx % 4) * (s.cell + s.gap), y = s.oy + Math.floor(idx / 4) * (s.cell + s.gap);
        roundRect(c, x, y, s.cell, s.cell, 15);
        c.fillStyle = card.done ? "#1c3b32" : card.open ? "#243a57" : "#182338"; c.fill();
        c.strokeStyle = card.done ? "#8cff98" : "#3a4b66"; c.lineWidth = 2; c.stroke();
        if (card.open || card.done) text(c, card.sym, x + s.cell / 2, y + s.cell / 2 + 2, 46, card.done ? "#8cff98" : "#f4f7fb");
        else { c.fillStyle = "#2a3a55"; c.beginPath(); c.arc(x + s.cell / 2, y + s.cell / 2, 16, 0, 7); c.fill(); }
      });
      text(c, `Moves ${s.moves}`, 22, 30, 16, "#d6ff64", "left"); text(c, `Pairs ${s.deck.filter(card => card.done).length / 2} / 8`, W - 22, 30, 15, "#8fa0b8", "right");
    }
  });

  TGO.def({
    id: "minesweeper", title: "Minesweeper", genres: ["puzzle", "strategy"],
    controls: "Click or tap a square to reveal it. Right-click or long-press a square to flag it, or press F to toggle flag mode. Clear every safe square.",
    touch: { dpad: false, action: false },
    init(s) {
      s.n = 9; s.cell = 56; s.ox = (W - 504) / 2; s.oy = 62; s.mines = 10; s.started = false; s.over = false; s.flagMode = false;
      s.board = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ({ mine: false, n: 0, rev: false, flag: false })));
      s.hold = null;
    },
    place(s, sx, sy) {
      s.started = true;
      let placed = 0;
      while (placed < s.mines) {
        const x = ri(0, 8), y = ri(0, 8);
        if ((x === sx && y === sy) || s.board[y][x].mine) continue;
        s.board[y][x].mine = true; placed++;
      }
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) { const c = s.board[y + dy]?.[x + dx]; if (c?.mine) n++; }
        s.board[y][x].n = n;
      }
    },
    cellAt(s, p) {
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      return x >= 0 && y >= 0 && x < 9 && y < 9 ? { x, y } : null;
    },
    press(s, k) { if (!s.over && k === "f") s.flagMode = !s.flagMode; },
    down(s, p, event) {
      if (s.over) return;
      const cell = this.cellAt(s, p); if (!cell) return;
      if (event?.button === 2 || s.flagMode) { this.flag(s, cell.x, cell.y); return; }
      s.hold = { x: cell.x, y: cell.y, t: performance.now() };
    },
    up(s, p) {
      if (s.over || !s.hold) return;
      const cell = this.cellAt(s, p);
      const held = performance.now() - (s.hold.t || 0);
      const origin = s.hold; s.hold = null;
      if (!cell || cell.x !== origin.x || cell.y !== origin.y) return;
      if (held > 380) { this.flag(s, origin.x, origin.y); return; }
      this.reveal(s, origin.x, origin.y);
    },
    flag(s, x, y) {
      const c = s.board[y][x]; if (c.rev) return;
      c.flag = !c.flag;
    },
    reveal(s, x, y) {
      const c = s.board[y][x];
      if (c.flag || c.rev) return;
      if (!s.started) this.place(s, x, y);
      if (c.mine) { s.over = true; c.rev = true; end("Boom! You hit a mine."); return; }
      const stack = [[x, y]];
      while (stack.length) {
        const [cx, cy] = stack.pop(); const cell = s.board[cy]?.[cx];
        if (!cell || cell.rev || cell.flag) continue;
        cell.rev = true;
        if (cell.n === 0) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && s.board[cy + dy]?.[cx + dx] && !s.board[cy + dy][cx + dx].mine) stack.push([cx + dx, cy + dy]);
      }
      const safeLeft = s.board.flat().filter(c => !c.mine && !c.rev).length;
      if (!safeLeft) { s.over = true; add(100); end(`Cleared all safe squares in ${Math.round(TGO.S.time)}s!`); }
    },
    draw(s, c) {
      c.fillStyle = "#0c121c"; c.fillRect(0, 0, W, H);
      roundRect(c, s.ox - 10, s.oy - 10, 524, 524, 16); c.fillStyle = "#131d2c"; c.fill();
      const nums = ["", "#6ee7f2", "#8cff98", "#ffb86b", "#ff8fb3", "#c792ff", "#ffe66d", "#ffffff", "#ff6b6b"];
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
        const cell = s.board[y][x]; const px = s.ox + x * s.cell, py = s.oy + y * s.cell;
        c.fillStyle = cell.rev ? "#0d1522" : "#26364d";
        roundRect(c, px + 2, py + 2, s.cell - 4, s.cell - 4, 8); c.fill();
        if (cell.rev && cell.mine) { c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(px + 28, py + 28, 13, 0, 7); c.fill(); }
        else if (cell.rev && cell.n) text(c, cell.n, px + 28, py + 29, 24, nums[cell.n]);
        else if (!cell.rev && cell.flag) text(c, "⚑", px + 28, py + 29, 25, "#ff6b6b");
      }
      text(c, `Mines ${s.mines} · Flags ${s.board.flat().filter(c => c.flag).length}`, 22, 28, 15, "#d6ff64", "left");
      text(c, s.flagMode ? "Flag mode ON — tap a square" : "Right-click / long press / F = flag", W - 22, 28, 12, s.flagMode ? "#ffe66d" : "#6f8199", "right");
    }
  });
})();
