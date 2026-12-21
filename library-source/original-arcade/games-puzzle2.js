/* Original puzzle and strategy games, part 2. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, roundRect, text, add, end } = TGO;

  TGO.def({
    id: "lights-out", title: "Lights Out", genres: ["puzzle", "strategy"],
    controls: "Click or tap a light to toggle it and its neighbours. Turn every light off. Each solved board starts a harder one.",
    touch: { dpad: false, action: false },
    init(s) { s.n = 5; s.cell = 88; s.gap = 12; s.ox = (W - (5 * 88 + 4 * 12)) / 2; s.oy = 68; s.level = 1; newLightBoard(s); },
    down(s, p) {
      if (s.next > 0) return;
      const x = Math.floor((p.x - s.ox) / (s.cell + s.gap)), y = Math.floor((p.y - s.oy) / (s.cell + s.gap));
      if (x < 0 || y < 0 || x > 4 || y > 4) return;
      const px = s.ox + x * (s.cell + s.gap), py = s.oy + y * (s.cell + s.gap);
      if (p.x > px + s.cell || p.y > py + s.cell) return;
      toggleLight(s, x, y); s.moves += 1;
      if (s.grid.flat().every(v => !v)) { add(Math.max(25, 90 - s.moves * 3) + s.level * 10); s.next = 0.7; }
    },
    update(s, dt) {
      if (s.next > 0) { s.next -= dt; if (s.next <= 0) { s.level++; newLightBoard(s); } }
    },
    draw(s, c) {
      c.fillStyle = "#0d1019"; c.fillRect(0, 0, W, H);
      for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
        const px = s.ox + x * (s.cell + s.gap), py = s.oy + y * (s.cell + s.gap), on = s.grid[y][x];
        roundRect(c, px, py, s.cell, s.cell, 15); c.fillStyle = on ? "#d6ff64" : "#1c2638"; c.fill();
        if (on) { c.fillStyle = "#ffffff55"; roundRect(c, px + 14, py + 12, s.cell - 28, 14, 7); c.fill(); }
      }
      text(c, `Board ${s.level} · Moves ${s.moves}`, 22, 28, 16, "#d6ff64", "left");
      text(c, "Turn every light off", W - 22, 28, 13, "#6f8199", "right");
    }
  });
  function newLightBoard(s) {
    s.grid = Array.from({ length: 5 }, () => Array(5).fill(false));
    const clicks = 5 + Math.min(10, s.level * 2);
    for (let i = 0; i < clicks; i++) toggleLight(s, ri(0, 4), ri(0, 4));
    if (s.grid.flat().every(v => !v)) toggleLight(s, 2, 2);
    s.moves = 0; s.next = 0;
  }
  function startShow(s) { s.mode = "show"; s.showT = 0; s.playIdx = -1; s.userIdx = 0; s.clickFlash = -1; s.clickT = 0; }
  function toggleLight(s, x, y) {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < 5 && ny < 5) s.grid[ny][nx] = !s.grid[ny][nx]; }
  }

  TGO.def({
    id: "simon-says", title: "Simon Says", genres: ["puzzle", "memory"],
    controls: "Watch the pads flash, then click or tap them in the same order. Every correct round adds one more step.",
    touch: { dpad: false, action: false },
    init(s) { s.padW = 220; s.padH = 190; s.gap = 16; s.ox = (W - (2 * 220 + 16)) / 2; s.oy = 92; s.colors = ["#ff6b6b", "#6ee7f2", "#ffe66d", "#8cff98"]; s.seq = [ri(0, 3)]; startShow(s); },
    down(s, p) {
      if (s.mode !== "input") return;
      const x = Math.floor((p.x - s.ox) / (s.padW + s.gap)), y = Math.floor((p.y - s.oy) / (s.padH + s.gap));
      if (x < 0 || y < 0 || x > 1 || y > 1) return;
      const i = y * 2 + x; s.clickFlash = i; s.clickT = 0.16;
      if (s.seq[s.userIdx] !== i) { end(`Wrong pad — you remembered ${s.userIdx} of ${s.seq.length} steps.`); return; }
      s.userIdx += 1;
      if (s.userIdx >= s.seq.length) {
        add(s.seq.length); s.seq.push(ri(0, 3)); startShow(s);
      }
    },
    update(s, dt) {
      if (s.clickT > 0) { s.clickT -= dt; if (s.clickT <= 0) s.clickFlash = -1; }
      if (s.mode === "show") {
        s.showT += dt;
        const slot = Math.floor(s.showT / 0.62), inSlot = s.showT - slot * 0.62;
        s.playIdx = slot < s.seq.length && inSlot < 0.38 ? s.seq[slot] : -1;
        if (s.showT > s.seq.length * 0.62 + 0.25) { s.mode = "input"; s.playIdx = -1; s.userIdx = 0; }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0d111c"; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 4; i++) {
        const px = s.ox + (i % 2) * (s.padW + s.gap), py = s.oy + Math.floor(i / 2) * (s.padH + s.gap);
        const lit = s.playIdx === i || s.clickFlash === i;
        c.globalAlpha = lit ? 1 : 0.36; c.fillStyle = s.colors[i]; roundRect(c, px, py, s.padW, s.padH, 22); c.fill(); c.globalAlpha = 1;
        if (lit) { c.strokeStyle = "#ffffffcc"; c.lineWidth = 5; roundRect(c, px + 4, py + 4, s.padW - 8, s.padH - 8, 18); c.stroke(); }
      }
      text(c, s.mode === "show" ? "Watch the sequence..." : `Your turn — repeat ${s.seq.length} steps`, W / 2, 42, 18, s.mode === "show" ? "#ffe66d" : "#d6ff64");
    }
  });

  TGO.def({
    id: "mini-sudoku", title: "Mini Sudoku 4×4", genres: ["puzzle", "strategy"],
    controls: "Click or tap a square, then click a number or press 1–4. Fill the grid so every row, column and 2×2 box has 1 to 4.",
    touch: { dpad: false, action: false },
    init(s) {
      s.cell = 92; s.ox = (W - 4 * 92) / 2; s.oy = 48;
      s.sol = [[1, 2, 3, 4], [3, 4, 1, 2], [2, 1, 4, 3], [4, 3, 2, 1]];
      const perm = [1, 2, 3, 4].sort(() => Math.random() - 0.5);
      s.sol = s.sol.map(row => row.map(v => perm[v - 1]));
      const swapRows = (a, b) => { [s.sol[a], s.sol[b]] = [s.sol[b], s.sol[a]]; };
      if (Math.random() < 0.5) swapRows(0, 1); if (Math.random() < 0.5) swapRows(2, 3); if (Math.random() < 0.5) swapRows(0, 2);
      s.grid = s.sol.map(row => [...row]); s.fixed = Array.from({ length: 4 }, () => Array(4).fill(true));
      const cells = []; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) cells.push([x, y]);
      cells.sort(() => Math.random() - 0.5);
      for (let i = 0; i < 8; i++) { const [x, y] = cells[i]; s.grid[y][x] = 0; s.fixed[y][x] = false; }
      s.sel = null; s.done = false;
    },
    press(s, k) { if (/^[1-4]$/.test(k) && s.sel) setSudoku(s, Number(k)); },
    down(s, p) {
      if (s.done) return;
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x >= 0 && y >= 0 && x < 4 && y < 4 && p.x < s.ox + 4 * s.cell && p.y < s.oy + 4 * s.cell) { s.sel = { x, y }; return; }
      if (p.y > 470 && p.y < 556) {
        const num = Math.floor((p.x - s.ox) / s.cell) + 1;
        if (num >= 1 && num <= 4) setSudoku(s, num);
      }
    },
    draw(s, c) {
      c.fillStyle = "#0d111c"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#162033"; roundRect(c, s.ox - 8, s.oy - 8, 384, 384, 12); c.fill();
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const px = s.ox + x * s.cell, py = s.oy + y * s.cell;
        c.fillStyle = s.sel && s.sel.x === x && s.sel.y === y ? "#2b3d5a" : s.fixed[y][x] ? "#1a2740" : "#121b2c";
        c.fillRect(px + 2, py + 2, s.cell - 4, s.cell - 4);
        const v = s.grid[y][x];
        if (v) text(c, v, px + s.cell / 2, py + s.cell / 2 + 2, 42, s.fixed[y][x] ? "#f4f7fb" : sudokuConflict(s, x, y) ? "#ff6b6b" : "#d6ff64");
      }
      c.strokeStyle = "#6f8bb5"; c.lineWidth = 4;
      for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(s.ox + i * s.cell, s.oy); c.lineTo(s.ox + i * s.cell, s.oy + 4 * s.cell); c.stroke(); c.beginPath(); c.moveTo(s.ox, s.oy + i * s.cell); c.lineTo(s.ox + 4 * s.cell, s.oy + i * s.cell); c.stroke(); }
      c.strokeStyle = "#e6ecf5"; c.lineWidth = 4;
      c.strokeRect(s.ox + 2, s.oy + 2, 2 * s.cell - 4, 2 * s.cell - 4); c.strokeRect(s.ox + 2 * s.cell + 2, s.oy + 2, 2 * s.cell - 4, 2 * s.cell - 4);
      c.strokeRect(s.ox + 2, s.oy + 2 * s.cell + 2, 2 * s.cell - 4, 2 * s.cell - 4); c.strokeRect(s.ox + 2 * s.cell + 2, s.oy + 2 * s.cell + 2, 2 * s.cell - 4, 2 * s.cell - 4);
      for (let n = 1; n <= 4; n++) {
        const px = s.ox + (n - 1) * s.cell;
        roundRect(c, px + 6, 478, s.cell - 12, 76, 14); c.fillStyle = "#1e2d47"; c.fill(); c.strokeStyle = "#42536b"; c.lineWidth = 2; c.stroke();
        text(c, n, px + s.cell / 2, 517, 32, "#d6ff64");
      }
    }
  });
  function sudokuConflict(s, x, y) {
    const v = s.grid[y][x]; if (!v) return false;
    for (let i = 0; i < 4; i++) { if (i !== x && s.grid[y][i] === v) return true; if (i !== y && s.grid[i][x] === v) return true; }
    const bx = Math.floor(x / 2) * 2, by = Math.floor(y / 2) * 2;
    for (let yy = by; yy < by + 2; yy++) for (let xx = bx; xx < bx + 2; xx++) if ((xx !== x || yy !== y) && s.grid[yy][xx] === v) return true;
    return false;
  }
  function setSudoku(s, n) {
    if (!s.sel || s.done) return;
    const { x, y } = s.sel; if (s.fixed[y][x]) return;
    s.grid[y][x] = n;
    const full = s.grid.every(row => row.every(v => v));
    if (full) {
      const ok = s.grid.every((row, yy) => row.every((v, xx) => v && !sudokuConflict(s, xx, yy)));
      if (ok) { s.done = true; add(50); end(`Puzzle solved in ${Math.round(TGO.S.time)}s!`); }
    }
  }

  TGO.def({
    id: "battleship", title: "Battleship Grid", genres: ["strategy", "puzzle"],
    controls: "Click or tap a square on the enemy grid to fire. Find and sink all three enemy ships before the computer sinks yours.",
    touch: { dpad: false, action: false },
    init(s) {
      s.n = 8; s.cell = 44; s.ox = 108; s.oy = 102; s.enemyX = 500;
      s.player = makeFleet(s); s.enemy = makeFleet(s);
      s.turn = "player"; s.cpu = 0; s.done = false;
    },
    down(s, p) {
      if (s.done || s.turn !== "player") return;
      const x = Math.floor((p.x - s.enemyX) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x < 0 || y < 0 || x > 7 || y > 7) return;
      if (s.enemy[y][x].shot) return;
      s.enemy[y][x].shot = true;
      if (s.enemy[y][x].ship) { add(5); s.hitMark = { x, y, t: 0.4 }; }
      if (s.enemy.flat().every(c => !c.ship || c.shot)) { s.done = true; add(75); end("You sank the enemy fleet!"); return; }
      s.turn = "cpu"; s.cpu = 0.55;
    },
    update(s, dt) {
      if (s.hitMark) { s.hitMark.t -= dt; if (s.hitMark.t <= 0) s.hitMark = null; }
      if (s.turn === "cpu" && !s.done) {
        s.cpu -= dt;
        if (s.cpu <= 0) {
          const open = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (!s.player[y][x].shot) open.push({ x, y });
          if (open.length) {
            const p = pick(open); s.player[p.y][p.x].shot = true;
            if (s.player.flat().every(c => !c.ship || c.shot)) { s.done = true; end("The computer sank your fleet."); return; }
          }
          s.turn = "player";
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0a1420"; c.fillRect(0, 0, W, H);
      drawGrid(c, s.player, s.ox, s.oy, s.cell, true, s);
      drawGrid(c, s.enemy, s.enemyX, s.oy, s.cell, false, s);
      text(c, "Your fleet", s.ox + 176, 72, 15, "#6ee7f2");
      text(c, "Enemy waters", s.enemyX + 176, 72, 15, "#ffb86b");
      text(c, s.turn === "player" ? "Your turn — pick a target" : "Computer is aiming...", W / 2, 520, 20, s.turn === "player" ? "#d6ff64" : "#ffb86b");
      text(c, "Ships left: " + s.enemy.flat().filter(cell => cell.ship && !cell.shot).length, W / 2, 558, 14, "#8fa0b8");
    }
  });
  function makeFleet(s) {
    const board = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ({ ship: false, shot: false })));
    for (const len of [3, 2, 2]) {
      for (let tries = 0; tries < 200; tries++) {
        const horiz = Math.random() < 0.5; const x = ri(0, 8 - (horiz ? len : 1)), y = ri(0, 8 - (horiz ? 1 : len));
        let ok = true;
        for (let k = 0; k < len; k++) {
          const cx = x + (horiz ? k : 0), cy = y + (horiz ? 0 : k);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (board[cy + dy]?.[cx + dx]?.ship) ok = false;
        }
        if (!ok) continue;
        for (let k = 0; k < len; k++) board[y + (horiz ? 0 : k)][x + (horiz ? k : 0)].ship = true;
        break;
      }
    }
    return board;
  }
  function drawGrid(c, board, ox, oy, cell, own, s) {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const px = ox + x * cell, py = oy + y * cell, d = board[y][x];
      c.fillStyle = d.shot ? (d.ship ? "#5b2630" : "#101b2a") : d.ship && own ? "#1b4250" : "#15263a";
      c.fillRect(px, py, cell - 2, cell - 2);
      c.strokeStyle = "#28405c"; c.lineWidth = 1; c.strokeRect(px + 0.5, py + 0.5, cell - 3, cell - 3);
      if (d.shot && d.ship) { c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(px + cell / 2 - 1, py + cell / 2 - 1, 9, 0, 7); c.fill(); }
      else if (d.shot) { c.fillStyle = "#c7d4e6"; c.beginPath(); c.arc(px + cell / 2 - 1, py + cell / 2 - 1, 4, 0, 7); c.fill(); }
      else if (own && d.ship) { c.fillStyle = "#6ee7f2"; roundRect(c, px + 8, py + 8, cell - 18, cell - 18, 6); c.fill(); }
    }
  }

  TGO.def({
    id: "checkers", title: "Checkers Classic", genres: ["strategy", "puzzle", "multiplayer"],
    controls: "Click a red piece, then click a highlighted square to move. Jump over dark pieces to capture them. Reach the far row to crown a king.",
    touch: { dpad: false, action: false },
    init(s) {
      s.cell = 66; s.ox = (W - 8 * 66) / 2; s.oy = 42; s.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      for (let y = 0; y < 3; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2 === 1) s.board[y][x] = { who: 2, king: false };
      for (let y = 5; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2 === 1) s.board[y][x] = { who: 1, king: false };
      s.sel = null; s.moves = []; s.cpu = 0; s.done = false;
    },
    down(s, p) {
      if (s.done || s.cpu > 0) return;
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x < 0 || y < 0 || x > 7 || y > 7) return;
      const piece = s.board[y][x];
      if (piece && piece.who === 1) { s.sel = { x, y }; s.moves = movesFor(s.board, x, y); return; }
      const chosen = s.sel && s.moves.find(m => m.x === x && m.y === y);
      if (chosen) {
        applyMove(s.board, s.sel, chosen);
        s.sel = null; s.moves = [];
        if (s.board.flat().filter(p => p && p.who === 2).length === 0) { s.done = true; add(60); end("You captured every dark piece. You win!"); return; }
        s.cpu = 0.45;
      }
    },
    update(s, dt) {
      if (s.cpu > 0 && !s.done) {
        s.cpu -= dt;
        if (s.cpu <= 0) {
          const choices = [];
          for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
            const p = s.board[y][x]; if (!p || p.who !== 2) continue;
            for (const m of movesFor(s.board, x, y)) choices.push({ from: { x, y }, to: m, jump: m.jump });
          }
          const jumps = choices.filter(c => c.jump);
          const choice = (jumps.length ? jumps : choices)[Math.floor(Math.random() * (jumps.length || choices.length))];
          if (!choice) { s.done = true; add(60); end("The dark side has no moves left. You win!"); return; }
          if (choice.jump) add(5);
          applyMove(s.board, choice.from, choice.to);
          if (s.board.flat().filter(p => p && p.who === 1).length === 0) { s.done = true; end("All your pieces were captured."); return; }
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0c121a"; c.fillRect(0, 0, W, H);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const px = s.ox + x * s.cell, py = s.oy + y * s.cell;
        c.fillStyle = (x + y) % 2 ? "#2a3548" : "#151e2c"; c.fillRect(px, py, s.cell, s.cell);
        if (s.sel && s.sel.x === x && s.sel.y === y) { c.strokeStyle = "#d6ff64"; c.lineWidth = 4; c.strokeRect(px + 3, py + 3, s.cell - 6, s.cell - 6); }
        if (s.moves.some(m => m.x === x && m.y === y)) { c.fillStyle = "#d6ff6455"; c.beginPath(); c.arc(px + s.cell / 2, py + s.cell / 2, 17, 0, 7); c.fill(); }
        const p = s.board[y][x];
        if (p) {
          c.fillStyle = p.who === 1 ? "#ff6b6b" : "#38455c"; c.beginPath(); c.arc(px + 33, py + 35, 23, 0, 7); c.fill();
          c.fillStyle = p.who === 1 ? "#ffb1b1" : "#7d8ca6"; c.beginPath(); c.arc(px + 27, py + 28, 8, 0, 7); c.fill();
          if (p.king) text(c, "♛", px + 33, py + 36, 22, "#ffe66d");
        }
      }
      text(c, "You: red · Computer: dark · Move up the board", W / 2, 22, 13, "#8fa0b8");
    }
  });
  function movesFor(board, x, y) {
    const p = board[y][x]; if (!p) return [];
    const dirs = p.king ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : p.who === 1 ? [[-1, -1], [1, -1]] : [[-1, 1], [1, 1]];
    const moves = [];
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < 8 && ny < 8 && !board[ny][nx]) moves.push({ x: nx, y: ny, jump: null });
      const jx = x + dx * 2, jy = y + dy * 2;
      if (jx >= 0 && jy >= 0 && jx < 8 && jy < 8 && board[ny]?.[nx] && board[ny][nx].who !== p.who && !board[jy][jx]) moves.push({ x: jx, y: jy, jump: { x: nx, y: ny } });
    }
    // Captures are mandatory when available.
    const jumps = moves.filter(m => m.jump);
    return jumps.length ? jumps : moves;
  }
  function applyMove(board, from, to) {
    const p = board[from.y][from.x];
    board[from.y][from.x] = null;
    if (to.jump) board[to.jump.y][to.jump.x] = null;
    if (p.who === 1 && to.y === 0) p.king = true;
    if (p.who === 2 && to.y === 7) p.king = true;
    board[to.y][to.x] = p;
  }
})();
