/* Original puzzle and strategy games, part 1. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, roundRect, text, add, end, win } = TGO;

  /* ============================== Match Three Gems ============================== */
  const MT = { cols: 8, rows: 8, cell: 62 };
  const MT_COLORS = ["#ff6b6b", "#6ee7f2", "#ffe66d", "#8cff98", "#c792ff", "#ffb86b"];

  TGO.def({
    id: "match-three", title: "Match Three Gems", genres: ["puzzle", "arcade"],
    controls: "Click or tap a gem, then click an adjacent gem to swap them. Match three or more in a row or column. Four in a row makes a Line gem that clears its row and column.",
    tutorial: [
      "Swap two neighbouring gems to make a line of three or more.",
      "Four matched gems leave a glowing Line gem. Match it to clear its whole row and column.",
      "Rush mode has a 75 second timer. Endless mode gives 20 moves. Relaxed mode has no timer."
    ],
    modes: [
      { id: "timed", label: "75s Rush", desc: "Score as much as you can before the 75 second timer runs out." },
      { id: "moves", label: "20 Moves", desc: "You have 20 swaps. Chain cascades for big scores." },
      { id: "relaxed", label: "Relaxed", desc: "No timer and no move limit. Practise cascades and Line gems." }
    ],
    touch: { dpad: false, action: false },
    init(s, mode) {
      s.mode = mode || "timed";
      s.cols = MT.cols; s.rows = MT.rows; s.cell = MT.cell;
      s.ox = (W - s.cols * s.cell) / 2; s.oy = (H - s.rows * s.cell) / 2 + 8;
      s.sel = null; s.moves = 0; s.chainBest = 0; s.lastGain = 0; s.hintT = 0;
      s.moveLimit = s.mode === "moves" ? 20 : 0;
      s.timeLimit = s.mode === "timed" ? 75 : 0;
      s.lastTick = -1;
      generateMatchBoard(s);
    },
    down(s, p) {
      if (TGO.S.over) return;
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x < 0 || y < 0 || x >= s.cols || y >= s.rows) return;
      if (!s.sel) { s.sel = { x, y }; TGO.sfx("click"); return; }
      if (s.sel.x === x && s.sel.y === y) { s.sel = null; return; }
      if (Math.abs(s.sel.x - x) + Math.abs(s.sel.y - y) === 1) {
        const a = s.sel;
        s.sel = null;
        trySwapMatch(s, a.x, a.y, x, y);
      } else { s.sel = { x, y }; TGO.sfx("click"); }
    },
    update(s, dt) {
      s.hintT = Math.max(0, s.hintT - dt);
      if (TGO.S.over) return;
      if (s.timeLimit) {
        const left = Math.ceil(s.timeLimit - TGO.S.time);
        if (left <= 5 && left > 0 && left !== s.lastTick) { s.lastTick = left; TGO.sfx("tick"); }
        if (TGO.S.time >= s.timeLimit) { end(`Time! Final score ${Math.floor(TGO.S.score)}.`); }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0d101c"; c.fillRect(0, 0, W, H);
      roundRect(c, s.ox - 10, s.oy - 10, s.cols * s.cell + 20, s.rows * s.cell + 20, 18);
      c.fillStyle = "#151c2c"; c.fill();
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
        const t = s.grid[y][x]; if (t < 0) continue;
        const px = s.ox + x * s.cell + s.cell / 2, py = s.oy + y * s.cell + s.cell / 2;
        const selected = s.sel && s.sel.x === x && s.sel.y === y;
        c.fillStyle = MT_COLORS[t]; roundRect(c, px - 24, py - 24, 48, 48, 13); c.fill();
        if (s.special[y][x]) {
          c.fillStyle = "#ffffffcc";
          c.fillRect(px - 19, py - 4, 38, 8);
          c.fillRect(px - 4, py - 19, 8, 38);
        } else {
          c.fillStyle = "#ffffff44"; roundRect(c, px - 15, py - 17, 18, 8, 4); c.fill();
        }
        if (selected) {
          c.strokeStyle = "#fff"; c.lineWidth = 4;
          roundRect(c, px - 28, py - 28, 56, 56, 15); c.stroke();
        }
      }
      const title = s.timeLimit ? `Time ${Math.max(0, Math.ceil(s.timeLimit - TGO.S.time))}s`
        : s.moveLimit ? `Moves left ${Math.max(0, s.moveLimit - s.moves)}` : "Relaxed · no timer";
      text(c, title, 22, 27, 16, s.timeLimit && s.timeLimit - TGO.S.time < 10 ? "#ff6b6b" : "#d6ff64", "left");
      if (s.chainBest > 1) text(c, `Best chain ×${s.chainBest}`, W - 22, 27, 14, "#8fa0b8", "right");
      else text(c, "4 in a row creates a Line gem", W - 22, 27, 12, "#6f8199", "right");
      if (s.hintT > 0) text(c, "No moves — board shuffled", W / 2, H - 16, 13, "#ffe66d");
    }
  });

  function generateMatchBoard(s) {
    s.special = Array.from({ length: s.rows }, () => Array(s.cols).fill(0));
    let guard = 0;
    do {
      s.grid = Array.from({ length: s.rows }, () => Array(s.cols).fill(0));
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
        let t;
        do { t = ri(0, 5); } while (
          (x >= 2 && s.grid[y][x - 1] === t && s.grid[y][x - 2] === t) ||
          (y >= 2 && s.grid[y - 1][x] === t && s.grid[y - 2][x] === t)
        );
        s.grid[y][x] = t;
      }
    } while (!hasValidMatchMove(s) && guard++ < 40);
  }

  function findMatches(s) {
    const out = new Set();
    for (let y = 0; y < s.rows; y++) {
      let run = 1;
      for (let x = 1; x <= s.cols; x++) {
        if (x < s.cols && s.grid[y][x] >= 0 && s.grid[y][x] === s.grid[y][x - 1]) run++;
        else { if (run >= 3) for (let k = x - run; k < x; k++) out.add(k + "," + y); run = 1; }
      }
    }
    for (let x = 0; x < s.cols; x++) {
      let run = 1;
      for (let y = 1; y <= s.rows; y++) {
        if (y < s.rows && s.grid[y][x] >= 0 && s.grid[y][x] === s.grid[y - 1][x]) run++;
        else { if (run >= 3) for (let k = y - run; k < y; k++) out.add(x + "," + k); run = 1; }
      }
    }
    return out;
  }

  function hasValidMatchMove(s) {
    for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
      if (s.special[y][x]) return true;
      if (x + 1 < s.cols) {
        swapCells(s, x, y, x + 1, y);
        const ok = findMatches(s).size > 0;
        swapCells(s, x, y, x + 1, y);
        if (ok) return true;
      }
      if (y + 1 < s.rows) {
        swapCells(s, x, y, x, y + 1);
        const ok = findMatches(s).size > 0;
        swapCells(s, x, y, x, y + 1);
        if (ok) return true;
      }
    }
    return false;
  }

  function swapCells(s, ax, ay, bx, by) {
    const t = s.grid[ay][ax]; s.grid[ay][ax] = s.grid[by][bx]; s.grid[by][bx] = t;
    const sp = s.special[ay][ax]; s.special[ay][ax] = s.special[by][bx]; s.special[by][bx] = sp;
  }

  function trySwapMatch(s, ax, ay, bx, by) {
    swapCells(s, ax, ay, bx, by);
    if (!findMatches(s).size) {
      swapCells(s, ax, ay, bx, by);
      TGO.sfx("bounce");
      TGO.float(s, "No match", s.ox + (ax + 0.5) * s.cell, s.oy + (ay + 0.5) * s.cell, "#ff8fb3");
      return;
    }
    s.moves += 1;
    TGO.sfx("move");
    resolveMatchBoard(s, bx, by);
    if (s.moveLimit && s.moves >= s.moveLimit && !TGO.S.over) {
      end(`Out of moves! Final score ${Math.floor(TGO.S.score)}.`);
    }
  }

  function resolveMatchBoard(s, focusX, focusY) {
    let chain = 1;
    for (let guard = 0; guard < 40; guard++) {
      const matches = findMatches(s);
      if (!matches.size) break;
      const remove = new Set(matches);
      const queue = [...matches];
      const seen = new Set();
      while (queue.length) {
        const key = queue.pop();
        if (seen.has(key)) continue;
        seen.add(key);
        const [x, y] = key.split(",").map(Number);
        if (s.special[y][x]) {
          for (let i = 0; i < s.cols; i++) { const k = i + "," + y; if (!remove.has(k)) { remove.add(k); queue.push(k); } }
          for (let j = 0; j < s.rows; j++) { const k = x + "," + j; if (!remove.has(k)) { remove.add(k); queue.push(k); } }
        }
      }
      let madeSpecial = false;
      if (chain === 1 && matches.size >= 4) {
        let bestKey = null;
        for (const k of matches) {
          const [x, y] = k.split(",").map(Number);
          if (!s.special[y][x]) { bestKey = k; break; }
        }
        if (bestKey) {
          const [sx, sy] = bestKey.split(",").map(Number);
          remove.delete(bestKey);
          s.special[sy][sx] = 1;
          madeSpecial = true;
          add(30);
          TGO.float(s, "LINE GEM!", s.ox + (sx + 0.5) * s.cell, s.oy + (sy + 0.5) * s.cell - 18, "#6ee7f2");
          TGO.sfx("power");
        }
      }
      const cells = [];
      let sumX = 0, sumY = 0;
      for (const k of remove) {
        const [x, y] = k.split(",").map(Number);
        cells.push({ x, y, color: MT_COLORS[s.grid[y][x]] || "#fff" });
        sumX += x; sumY += y;
      }
      const gained = cells.length * 10 * chain + (madeSpecial ? 0 : 0);
      add(gained);
      if (chain > s.chainBest) s.chainBest = chain;
      for (let i = 0; i < cells.length && i < 14; i++) {
        TGO.fx(s, s.ox + (cells[i].x + 0.5) * s.cell, s.oy + (cells[i].y + 0.5) * s.cell, cells[i].color, 3, { max: 180, lifeMax: 0.5 });
      }
      const cx = s.ox + ((sumX / cells.length) + 0.5) * s.cell;
      const cy = s.oy + ((sumY / cells.length) + 0.5) * s.cell;
      TGO.float(s, `+${gained}`, cx, cy, chain > 1 ? "#ffe66d" : "#d6ff64");
      if (chain > 1) TGO.float(s, `Chain ×${chain}`, cx, cy - 24, "#6ee7f2");
      if (chain > 1 || cells.length >= 5) { TGO.shake(4 + Math.min(6, chain)); TGO.sfx("power", Math.min(8, chain)); }
      else TGO.sfx("score");
      for (const cell of cells) { s.grid[cell.y][cell.x] = -1; s.special[cell.y][cell.x] = 0; }
      for (let x = 0; x < s.cols; x++) {
        let write = s.rows - 1;
        for (let y = s.rows - 1; y >= 0; y--) {
          if (s.grid[y][x] >= 0) {
            s.grid[write][x] = s.grid[y][x];
            s.special[write][x] = s.special[y][x];
            write--;
          }
        }
        for (let y = write; y >= 0; y--) { s.grid[y][x] = ri(0, 5); s.special[y][x] = 0; }
      }
      chain++;
    }
    if (!hasValidMatchMove(s)) {
      shuffleMatchBoard(s);
      s.hintT = 1.6;
      TGO.sfx("shift");
    }
    void focusX; void focusY;
  }

  function shuffleMatchBoard(s) {
    const pool = [];
    for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) pool.push(s.grid[y][x]);
    for (let tries = 0; tries < 60; tries++) {
      pool.sort(() => Math.random() - 0.5);
      let i = 0;
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) s.grid[y][x] = pool[i++];
      if (!findMatches(s).size && hasValidMatchMove(s)) return;
    }
    generateMatchBoard(s);
  }

  /* ============================== Tic-Tac-Toe ============================== */
  const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

  TGO.def({
    id: "tic-tac-toe", title: "Tic-Tac-Toe", genres: ["puzzle", "multiplayer"],
    controls: "Click or tap an empty square to place your mark. You are X. Get three in a row to win.",
    tutorial: [
      "Three marks in a row, column or diagonal wins the round.",
      "Perfect CPU can never be beaten. Aim for a draw and take the centre first.",
      "2 Players mode lets X and O share this screen. Your record is saved."
    ],
    modes: [
      { id: "smart", label: "Vs CPU", desc: "A strong computer opponent. You are X." },
      { id: "easy", label: "Easy CPU", desc: "A relaxed computer opponent that makes mistakes." },
      { id: "perfect", label: "Perfect CPU", desc: "Unbeatable computer. Can you force a draw?" },
      { id: "local", label: "2 Players", desc: "X and O take turns on this screen." }
    ],
    touch: { dpad: false, action: false },
    init(s, mode) {
      s.mode = mode || "smart";
      s.b = Array(9).fill(0); s.done = false; s.cpu = 0; s.turn = 1; s.round = 1;
      s.ox = (W - 450) / 2; s.oy = 75; s.cell = 150;
      s.winLine = null; s.records = TGO.load("ttt-" + s.mode, { wins: 0, losses: 0, draws: 0 });
    },
    down(s, p) {
      if (s.done || s.cpu > 0) return;
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      if (x < 0 || y < 0 || x > 2 || y > 2) return;
      const i = y * 3 + x; if (s.b[i]) return;
      const mark = s.mode === "local" ? s.turn : 1;
      s.b[i] = mark;
      TGO.sfx("click");
      TGO.fx(s, s.ox + x * s.cell + 75, s.oy + y * s.cell + 75, mark === 1 ? "#d6ff64" : "#6ee7f2", 8, { max: 150 });
      if (finishTTT(s)) return;
      if (s.mode === "local") s.turn = s.turn === 1 ? 2 : 1;
      else s.cpu = 0.35;
    },
    update(s, dt) {
      if (s.cpu > 0) {
        s.cpu -= dt;
        if (s.cpu <= 0) {
          const empty = s.b.map((v, i) => v ? -1 : i).filter(i => i >= 0);
          if (!empty.length) return;
          let m;
          if (s.mode === "easy" && Math.random() < 0.6) m = pick(empty);
          else if (s.mode === "smart" && Math.random() < 0.22) m = pick(empty);
          else m = tttBestMove(s.b, 2);
          if (m >= 0) {
            s.b[m] = 2;
            TGO.sfx("click");
            TGO.fx(s, s.ox + (m % 3) * s.cell + 75, s.oy + Math.floor(m / 3) * s.cell + 75, "#6ee7f2", 8, { max: 150 });
            finishTTT(s);
          }
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0d1420"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#151f30"; roundRect(c, s.ox - 14, s.oy - 14, 478, 478, 20); c.fill();
      c.strokeStyle = "#42536b"; c.lineWidth = 5;
      for (let i = 1; i < 3; i++) {
        c.beginPath(); c.moveTo(s.ox + i * s.cell, s.oy); c.lineTo(s.ox + i * s.cell, s.oy + 450); c.stroke();
        c.beginPath(); c.moveTo(s.ox, s.oy + i * s.cell); c.lineTo(s.ox + 450, s.oy + i * s.cell); c.stroke();
      }
      if (s.winLine) {
        const a = s.winLine[0], b = s.winLine[2];
        const ax = s.ox + (a % 3) * s.cell + 75, ay = s.oy + Math.floor(a / 3) * s.cell + 75;
        const bx = s.ox + (b % 3) * s.cell + 75, by = s.oy + Math.floor(b / 3) * s.cell + 75;
        c.strokeStyle = "#ffe66d99"; c.lineWidth = 16; c.lineCap = "round";
        c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
      }
      s.b.forEach((v, i) => {
        const cx = s.ox + (i % 3) * s.cell + 75, cy = s.oy + Math.floor(i / 3) * s.cell + 75;
        if (v === 1) {
          c.strokeStyle = "#d6ff64"; c.lineWidth = 13; c.lineCap = "round";
          c.beginPath(); c.moveTo(cx - 36, cy - 36); c.lineTo(cx + 36, cy + 36); c.moveTo(cx + 36, cy - 36); c.lineTo(cx - 36, cy + 36); c.stroke();
        }
        if (v === 2) { c.strokeStyle = "#6ee7f2"; c.lineWidth = 13; c.beginPath(); c.arc(cx, cy, 38, 0, Math.PI * 2); c.stroke(); }
      });
      const label = s.mode === "local" ? `Player ${s.turn === 1 ? "X" : "O"}'s turn` : "You are X · Computer is O";
      text(c, label, W / 2, 30, 15, "#8fa0b8");
      const r = s.records;
      const recordText = s.mode === "local" ? `Round ${s.round}` : `Wins ${r.wins} · Losses ${r.losses} · Draws ${r.draws}`;
      text(c, recordText, W / 2, 568, 14, "#7f93ad");
    }
  });

  function tttWinner(b) {
    for (const line of TTT_LINES) {
      const [a, b1, c] = line;
      if (b[a] && b[a] === b[b1] && b[a] === b[c]) return { who: b[a], line };
    }
    return { who: b.every(v => v) ? 3 : 0, line: null };
  }
  function finishTTT(s) {
    const result = tttWinner(s.b);
    if (!result.who) return false;
    s.done = true; s.winLine = result.line;
    const r = s.records;
    if (s.mode === "local") {
      if (result.who === 1) { add(1); TGO.win("Player X wins the round!"); }
      else if (result.who === 2) TGO.end("Player O wins the round!");
      else TGO.end("It is a draw.");
      return true;
    }
    if (result.who === 1) { r.wins += 1; add(1); TGO.win("You win! Nice line."); }
    else if (result.who === 2) { r.losses += 1; TGO.end("The computer won this round."); }
    else { r.draws += 1; TGO.end("It is a draw."); }
    TGO.save("ttt-" + s.mode, r);
    return true;
  }
  function tttOutcome(b) {
    const w = tttWinner(b).who;
    if (w === 1) return 1; if (w === 2) return -1; if (w === 3) return 0; return null;
  }
  function tttMinimax(b, me, turn, depth, alpha, beta) {
    const out = tttOutcome(b);
    if (out === 1) return 10 - depth;
    if (out === -1) return depth - 10;
    if (out === 0) return 0;
    if (turn === me) {
      let best = -Infinity;
      for (let i = 0; i < 9; i++) {
        if (b[i]) continue;
        b[i] = turn;
        best = Math.max(best, tttMinimax(b, me, turn === 1 ? 2 : 1, depth + 1, alpha, beta));
        b[i] = 0;
        alpha = Math.max(alpha, best);
        if (beta <= alpha) break;
      }
      return best;
    }
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = turn;
      best = Math.min(best, tttMinimax(b, me, turn === 1 ? 2 : 1, depth + 1, alpha, beta));
      b[i] = 0;
      beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return best;
  }
  function tttBestMove(b, me) {
    const other = me === 1 ? 2 : 1;
    let best = -1, bestScore = -Infinity;
    const order = [4, 0, 2, 6, 8, 1, 3, 5, 7];
    for (const i of order) {
      if (b[i]) continue;
      b[i] = me;
      const score = tttMinimax(b, me, other, 0, -Infinity, Infinity);
      b[i] = 0;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  /* ============================== Connect Four ============================== */
  const C4 = { cols: 7, rows: 6, cell: 72 };

  TGO.def({
    id: "connect-four", title: "Connect Four", genres: ["puzzle", "multiplayer", "strategy"],
    controls: "Click or tap a column to drop a red disc. The computer plays yellow. Connect four discs in any direction to win.",
    tutorial: [
      "Pick a column. Your disc falls to the lowest free slot.",
      "Four in a row wins: across, down or diagonal. The winning line glows gold.",
      "Hard CPU checks traps two moves ahead. Take the centre column when you can."
    ],
    modes: [
      { id: "classic", label: "Vs CPU", desc: "Play red against a solid computer opponent." },
      { id: "hard", label: "Hard CPU", desc: "The computer looks two moves ahead and blocks traps." },
      { id: "local", label: "2 Players", desc: "Red and yellow take turns on this screen." }
    ],
    touch: { dpad: false, action: false },
    init(s, mode) {
      s.mode = mode || "classic";
      s.cols = C4.cols; s.rows = C4.rows; s.cell = C4.cell;
      s.ox = (W - 7 * s.cell) / 2; s.oy = 68;
      s.board = Array.from({ length: 6 }, () => Array(7).fill(0));
      s.done = false; s.cpu = 0; s.turn = 1; s.hover = null; s.winLine = null;
      s.records = TGO.load("c4-" + s.mode, { wins: 0, losses: 0, draws: 0 });
    },
    move(s, p) {
      const col = Math.floor((p.x - s.ox) / s.cell);
      s.hover = (col >= 0 && col < 7 && p.y > s.oy - 30 && p.y < s.oy + 432) ? col : null;
    },
    down(s, p) {
      if (s.done || s.cpu > 0) return;
      if (s.mode === "local" ? false : s.turn !== 1) return;
      const col = Math.floor((p.x - s.ox) / s.cell);
      if (col < 0 || col >= 7 || p.y < s.oy - 20 || p.y > s.oy + 432) return;
      if (s.mode === "local") {
        if (!dropDisc(s.board, col, s.turn)) return;
        TGO.sfx("click");
        const who = s.turn;
        const line = checkFourLine(s.board, who);
        TGO.fx(s, s.ox + col * s.cell + s.cell / 2, s.oy + 36, who === 1 ? "#ff6b6b" : "#ffe66d", 8, { max: 140 });
        if (line) {
          s.winLine = line; s.done = true;
          if (who === 1) { add(100); TGO.win("Red connected four. Red wins!"); }
          else TGO.end("Yellow connected four. Yellow wins!");
          return;
        }
        if (fullC4(s.board)) { s.done = true; TGO.end("It is a draw."); return; }
        s.turn = who === 1 ? 2 : 1;
        return;
      }
      if (!dropDisc(s.board, col, 1)) return;
      TGO.sfx("click");
      TGO.fx(s, s.ox + col * s.cell + s.cell / 2, s.oy + 36, "#ff6b6b", 8, { max: 140 });
      let line = checkFourLine(s.board, 1);
      if (line) {
        finishC4(s, 1, line);
        return;
      }
      if (fullC4(s.board)) { s.done = true; TGO.end("It is a draw."); return; }
      s.cpu = 0.45;
      s.turn = 2;
    },
    update(s, dt) {
      if (s.cpu > 0 && !s.done) {
        s.cpu -= dt;
        if (s.cpu <= 0) {
          const col = chooseC4Column(s, s.mode === "hard" ? "hard" : "classic");
          if (col < 0) { s.done = true; TGO.end("It is a draw."); return; }
          dropDisc(s.board, col, 2);
          TGO.sfx("click");
          TGO.fx(s, s.ox + col * s.cell + s.cell / 2, s.oy + 36, "#ffe66d", 8, { max: 140 });
          const line = checkFourLine(s.board, 2);
          if (line) { finishC4(s, 2, line); return; }
          if (fullC4(s.board)) { s.done = true; TGO.end("It is a draw."); return; }
          s.turn = 1;
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0b1320"; c.fillRect(0, 0, W, H);
      const previewCol = s.hover;
      if (previewCol !== null && previewCol >= 0 && previewCol < 7 && !s.done && s.cpu <= 0) {
        const color = s.mode === "local" ? (s.turn === 1 ? "#ff6b6b" : "#ffe66d") : "#ff6b6b";
        c.fillStyle = color + "99";
        c.beginPath(); c.arc(s.ox + previewCol * s.cell + s.cell / 2, 36, 18, 0, 7); c.fill();
      }
      c.fillStyle = "#2857a8"; roundRect(c, s.ox - 12, s.oy - 12, 528, 456, 20); c.fill();
      for (let r = 0; r < 6; r++) for (let col = 0; col < 7; col++) {
        const cx = s.ox + col * s.cell + s.cell / 2, cy = s.oy + r * s.cell + s.cell / 2;
        c.fillStyle = "#0b1320"; c.beginPath(); c.arc(cx, cy, 28, 0, 7); c.fill();
        if (s.board[r][col]) {
          c.fillStyle = s.board[r][col] === 1 ? "#ff6b6b" : "#ffe66d";
          c.beginPath(); c.arc(cx, cy, 27, 0, 7); c.fill();
          c.fillStyle = "#ffffff40"; c.beginPath(); c.arc(cx - 9, cy - 10, 8, 0, 7); c.fill();
        }
      }
      if (s.winLine) {
        c.strokeStyle = "#ffffffdd"; c.lineWidth = 5;
        const a = s.winLine[0], b = s.winLine[3];
        c.beginPath();
        c.moveTo(s.ox + a.col * s.cell + s.cell / 2, s.oy + a.row * s.cell + s.cell / 2);
        c.lineTo(s.ox + b.col * s.cell + s.cell / 2, s.oy + b.row * s.cell + s.cell / 2);
        c.stroke();
      }
      const turnText = s.done ? (s.winLine ? "Round complete" : "Draw")
        : s.mode === "local" ? `${s.turn === 1 ? "Red" : "Yellow"}'s turn`
        : s.cpu > 0 ? "Computer is thinking..." : "Your turn — pick a column";
      text(c, turnText, W / 2, 530, 18, s.turn === 2 && s.mode === "local" ? "#ffe66d" : "#d6ff64");
      const r = s.records;
      text(c, s.mode === "local" ? "2 Players local match" : `Wins ${r.wins} · Losses ${r.losses} · Draws ${r.draws}`, W / 2, 562, 13, "#7f93ad");
    }
  });

  function fullColC4(board, col) { return board[0][col] !== 0; }
  function dropDisc(board, col, who) {
    if (fullColC4(board, col)) return false;
    for (let r = 5; r >= 0; r--) if (!board[r][col]) { board[r][col] = who; return true; }
    return false;
  }
  function fullC4(board) { return board[0].every(v => v); }
  function checkFourLine(board, who) {
    for (let r = 0; r < 6; r++) for (let col = 0; col < 7; col++) {
      if (board[r][col] !== who) continue;
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const cells = [{ row: r, col }];
        let ok = true;
        for (let k = 1; k < 4; k++) {
          const rr = r + dr * k, cc = col + dc * k;
          if (rr < 0 || rr > 5 || cc < 0 || cc > 6 || board[rr][cc] !== who) { ok = false; break; }
          cells.push({ row: rr, col: cc });
        }
        if (ok) return cells;
      }
    }
    return null;
  }
  function dropOnCopy(board, col, who) {
    const copy = board.map(row => row.slice());
    if (!dropDisc(copy, col, who)) return null;
    return copy;
  }
  function chooseC4Column(s, level) {
    const board = s.board;
    const open = [];
    for (let col = 0; col < 7; col++) if (!fullColC4(board, col)) open.push(col);
    if (!open.length) return -1;
    for (const col of open) { const b = dropOnCopy(board, col, 2); if (b && checkFourLine(b, 2)) return col; }
    for (const col of open) { const b = dropOnCopy(board, col, 1); if (b && checkFourLine(b, 1)) return col; }
    const order = [3, 2, 4, 1, 5, 0, 6];
    const scored = [];
    for (const col of open) {
      const after = dropOnCopy(board, col, 2);
      let opponentWins = 0, myThreats = 0;
      for (let c2 = 0; c2 < 7; c2++) {
        if (fullColC4(after, c2)) continue;
        const opp = dropOnCopy(after, c2, 1);
        if (opp && checkFourLine(opp, 1)) opponentWins++;
        const mine = dropOnCopy(after, c2, 2);
        if (mine && checkFourLine(mine, 2)) myThreats++;
      }
      let score = -opponentWins * 40 + myThreats * 12 - Math.abs(col - 3) * 2;
      if (level !== "hard") score = -Math.abs(col - 3) * 3 - opponentWins * 50 + myThreats * 5 + rand(0, 2);
      scored.push({ col, score });
    }
    scored.sort((a, b) => b.score - a.score);
    if (level === "hard" && scored[0].score < -30) {
      // All moves lose next turn; still pick the least bad.
    }
    void order;
    return scored[0].col;
  }
  function finishC4(s, who, line) {
    s.done = true; s.winLine = line;
    const r = s.records;
    TGO.shake(6);
    TGO.fx(s, W / 2, s.oy + 216, who === 1 ? "#ff6b6b" : "#ffe66d", 26, { max: 320, lifeMax: 0.9 });
    if (who === 1) { r.wins += 1; add(100); TGO.save("c4-" + s.mode, r); TGO.win("You connected four. You win!"); }
    else { r.losses += 1; TGO.save("c4-" + s.mode, r); TGO.end("The computer connected four."); }
  }

  /* ============================== Memory Match ============================== */
  const MM_SYMBOLS = ["★", "●", "▲", "■", "◆", "♥", "♣", "♠"];

  TGO.def({
    id: "memory-match", title: "Memory Match", genres: ["puzzle", "memory"],
    controls: "Click or tap two cards to turn them over. Match all pairs in as few moves as you can.",
    tutorial: [
      "Turn over two cards. If the symbols match, they stay open.",
      "Consecutive matches build a streak and score bonus points.",
      "Timed Challenge gives 60 seconds. Every mismatch costs 3 seconds."
    ],
    modes: [
      { id: "classic", label: "Classic 4×4", desc: "Eight pairs. Match them all in as few moves as you can." },
      { id: "quick", label: "Quick 4×3", desc: "Six pairs for a faster round." },
      { id: "timed", label: "Timed Challenge", desc: "Eight pairs in 60 seconds. Mismatches cost 3 seconds." }
    ],
    touch: { dpad: false, action: false },
    init(s, mode) {
      s.mode = mode || "classic";
      s.pairs = s.mode === "quick" ? 6 : 8;
      s.cols = 4; s.rows = s.mode === "quick" ? 3 : 4;
      s.cell = 106; s.gap = 14;
      s.ox = (W - (s.cols * s.cell + (s.cols - 1) * s.gap)) / 2;
      s.oy = (H - (s.rows * s.cell + (s.rows - 1) * s.gap)) / 2 + 14;
      s.timeLeft = s.mode === "timed" ? 60 : 0;
      s.symbols = MM_SYMBOLS.slice(0, s.pairs);
      s.deck = [...s.symbols, ...s.symbols].sort(() => Math.random() - 0.5).map((sym, i) => ({ sym, open: false, done: false, i }));
      s.first = null; s.lock = 0; s.lockPair = null; s.moves = 0; s.streak = 0; s.maxStreak = 0;
      s.records = TGO.load("memory-" + s.mode, { bestMoves: 0, bestTime: 0, wins: 0 });
      s.startTime = 0;
    },
    down(s, p) {
      if (s.lock > 0 || TGO.S.over) return;
      const x = Math.floor((p.x - s.ox) / (s.cell + s.gap)), y = Math.floor((p.y - s.oy) / (s.cell + s.gap));
      if (x < 0 || y < 0 || x >= s.cols || y >= s.rows) return;
      const idx = y * s.cols + x;
      const card = s.deck[idx];
      if (!card || card.open || card.done) return;
      if (s.first === idx) return;
      card.open = true;
      TGO.sfx("click");
      TGO.fx(s, s.ox + x * (s.cell + s.gap) + s.cell / 2, s.oy + y * (s.cell + s.gap) + s.cell / 2, "#6ee7f2", 6, { max: 120 });
      if (s.first === null) { s.first = idx; return; }
      s.moves += 1;
      const prev = s.deck[s.first];
      if (prev.sym === card.sym) {
        prev.done = true; card.done = true; s.first = null;
        s.streak += 1; s.maxStreak = Math.max(s.maxStreak, s.streak);
        const bonus = Math.min(20, (s.streak - 1) * 5);
        const pts = 10 + bonus;
        add(pts);
        const cx = s.ox + ((idx % s.cols) + 0.5) * (s.cell + s.gap);
        const cy = s.oy + (Math.floor(idx / s.cols) + 0.5) * (s.cell + s.gap);
        TGO.float(s, `+${pts}`, cx, cy - 20, "#d6ff64");
        if (s.streak > 1) TGO.float(s, `Streak ×${s.streak}`, cx, cy - 44, "#ffe66d");
        TGO.sfx("score", Math.min(8, s.streak - 1));
        TGO.fx(s, cx, cy, "#8cff98", 12, { max: 200 });
        if (s.deck.every(card => card.done)) finishMemory(s);
      } else {
        s.streak = 0;
        s.first = null; s.lock = 0.72; s.lockPair = [prev, card];
        TGO.sfx("bounce");
        TGO.shake(2);
        if (s.mode === "timed") {
          s.timeLeft = Math.max(0, s.timeLeft - 3);
          TGO.float(s, "-3s", 480, 44, "#ff8fb3");
          if (s.timeLeft <= 0) end(`Time! You matched ${s.deck.filter(c => c.done).length / 2} of ${s.pairs} pairs.`);
        }
      }
    },
    update(s, dt) {
      if (s.lock > 0) {
        s.lock -= dt;
        if (s.lock <= 0) {
          s.lock = 0;
          if (s.lockPair) s.lockPair.forEach(card => { card.open = false; });
          s.lockPair = null;
        }
      }
      if (s.mode === "timed" && !TGO.S.over) {
        s.timeLeft -= dt;
        if (s.timeLeft <= 0) {
          s.timeLeft = 0;
          end(`Time! You matched ${s.deck.filter(c => c.done).length / 2} of ${s.pairs} pairs.`);
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0e111b"; c.fillRect(0, 0, W, H);
      s.deck.forEach((card, idx) => {
        const x = s.ox + (idx % s.cols) * (s.cell + s.gap);
        const y = s.oy + Math.floor(idx / s.cols) * (s.cell + s.gap);
        roundRect(c, x, y, s.cell, s.cell, 15);
        c.fillStyle = card.done ? "#1c3b32" : card.open ? "#243a57" : "#182338"; c.fill();
        c.strokeStyle = card.done ? "#8cff98" : "#3a4b66"; c.lineWidth = 2; c.stroke();
        if (card.open || card.done) text(c, card.sym, x + s.cell / 2, y + s.cell / 2 + 2, 46, card.done ? "#8cff98" : "#f4f7fb");
        else {
          c.fillStyle = "#2a3a55"; c.beginPath(); c.arc(x + s.cell / 2, y + s.cell / 2, 16, 0, 7); c.fill();
          c.strokeStyle = "#42597e"; c.lineWidth = 2; c.beginPath(); c.arc(x + s.cell / 2, y + s.cell / 2, 23, 0, 7); c.stroke();
        }
      });
      const matched = s.deck.filter(card => card.done).length / 2;
      const left = s.mode === "timed" ? `Time ${Math.max(0, Math.ceil(s.timeLeft))}s` : `Pairs ${matched} / ${s.pairs}`;
      text(c, s.mode === "timed" ? left : `Moves ${s.moves}`, 22, 27, 16, s.mode === "timed" && s.timeLeft < 10 ? "#ff6b6b" : "#d6ff64", "left");
      text(c, s.mode === "timed" ? `Pairs ${matched} / ${s.pairs}` : `Streak ${s.streak}`, W - 22, 27, 14, "#8fa0b8", "right");
      const rec = s.records;
      if (rec.bestMoves) text(c, `Best ${rec.bestMoves} moves`, W / 2, 27, 13, "#7f93ad");
    }
  });

  function finishMemory(s) {
    const elapsed = TGO.S.time;
    const r = s.records;
    r.wins += 1;
    const stars = s.moves <= s.pairs + 2 ? 3 : s.moves <= s.pairs + 5 ? 2 : 1;
    if (!r.bestMoves || s.moves < r.bestMoves) r.bestMoves = s.moves;
    if (s.mode !== "timed" && (!r.bestTime || elapsed < r.bestTime)) r.bestTime = elapsed;
    TGO.save("memory-" + s.mode, r);
    add(stars * 10);
    TGO.shake(4);
    TGO.fx(s, W / 2, H / 2, "#8cff98", 24, { max: 300, lifeMax: 0.8 });
    TGO.win(`All pairs matched in ${s.moves} moves and ${Math.round(elapsed)} seconds! ${"★".repeat(stars)}`);
  }

  /* ============================== Minesweeper ============================== */
  const MS_CONFIGS = {
    easy: { cols: 9, rows: 9, mines: 10, cell: 52, label: "Easy" },
    medium: { cols: 12, rows: 10, mines: 22, cell: 44, label: "Medium" },
    hard: { cols: 14, rows: 10, mines: 34, cell: 38, label: "Hard" }
  };

  TGO.def({
    id: "minesweeper", title: "Minesweeper", genres: ["puzzle", "strategy"],
    controls: "Click or tap a square to reveal it. Right-click, long-press, or use Flag mode to mark mines. Tap a number with all its mines flagged to open its neighbours.",
    tutorial: [
      "Your first tap is always safe: mines are placed away from it.",
      "Numbers show how many mines touch that square. Flag every mine, then clear every safe square.",
      "Clear a numbered square's neighbours quickly: flag its mines, then tap the number."
    ],
    modes: [
      { id: "easy", label: "Easy 9×9", desc: "9×9 board with 10 mines." },
      { id: "medium", label: "Medium 12×10", desc: "12×10 board with 22 mines." },
      { id: "hard", label: "Hard 14×10", desc: "14×10 board with 34 mines." }
    ],
    touch: { dpad: false, action: false },
    init(s, mode) {
      s.mode = MS_CONFIGS[mode] ? mode : "easy";
      const cfg = MS_CONFIGS[s.mode];
      s.cols = cfg.cols; s.rows = cfg.rows; s.mines = cfg.mines; s.cell = cfg.cell;
      s.ox = (W - s.cols * s.cell) / 2;
      s.oy = 58 + (520 - s.rows * s.cell) / 2;
      s.board = Array.from({ length: s.rows }, () => Array.from({ length: s.cols }, () => ({ mine: false, n: 0, rev: false, flag: false })));
      s.started = false; s.over = false; s.flagMode = false; s.hold = null;
      s.elapsed = 0; s.revealAll = false;
      s.records = TGO.load("ms-" + s.mode, { wins: 0, bestTime: 0 });
    },
    press(s, k) { if (!TGO.S.over && k === "f") { s.flagMode = !s.flagMode; TGO.sfx("click"); } },
    cellAt(s, p) {
      const x = Math.floor((p.x - s.ox) / s.cell), y = Math.floor((p.y - s.oy) / s.cell);
      return x >= 0 && y >= 0 && x < s.cols && y < s.rows ? { x, y } : null;
    },
    down(s, p, event) {
      if (TGO.S.over) return;
      if (p.x > W - 184 && p.x < W - 10 && p.y > 8 && p.y < 48) {
        s.flagMode = !s.flagMode; TGO.sfx("click"); return;
      }
      const cell = this.cellAt(s, p); if (!cell) return;
      if (event?.button === 2 || s.flagMode) { flagCell(s, cell.x, cell.y); return; }
      s.hold = { x: cell.x, y: cell.y, t: performance.now() };
    },
    up(s, p) {
      if (TGO.S.over || !s.hold) return;
      const cell = this.cellAt(s, p);
      const held = performance.now() - (s.hold.t || 0);
      const origin = s.hold; s.hold = null;
      if (!cell || cell.x !== origin.x || cell.y !== origin.y) return;
      if (held > 380) { flagCell(s, origin.x, origin.y); return; }
      const c = s.board[origin.y][origin.x];
      if (c.rev && c.n > 0) { chordCell(s, origin.x, origin.y); return; }
      revealCell(s, origin.x, origin.y);
    },
    update(s, dt) {
      if (!TGO.S.over) s.elapsed += dt;
    },
    draw(s, c) {
      c.fillStyle = "#0c121c"; c.fillRect(0, 0, W, H);
      const bw = s.cols * s.cell, bh = s.rows * s.cell;
      roundRect(c, s.ox - 8, s.oy - 8, bw + 16, bh + 16, 14); c.fillStyle = "#131d2c"; c.fill();
      const nums = ["", "#6ee7f2", "#8cff98", "#ffb86b", "#ff8fb3", "#c792ff", "#ffe66d", "#ffffff", "#ff6b6b"];
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
        const cell = s.board[y][x];
        const px = s.ox + x * s.cell, py = s.oy + y * s.cell;
        const pad = s.cell >= 48 ? 2 : 1;
        c.fillStyle = cell.rev ? (cell.mine ? "#5b2630" : "#0d1522") : "#26364d";
        roundRect(c, px + pad, py + pad, s.cell - pad * 2, s.cell - pad * 2, s.cell >= 48 ? 8 : 5); c.fill();
        if (!cell.rev && !cell.flag) {
          c.fillStyle = "#ffffff14";
          roundRect(c, px + pad + 3, py + pad + 3, s.cell - pad * 2 - 6, Math.max(3, s.cell * 0.12), 3); c.fill();
        }
        const font = Math.round(s.cell * 0.44);
        if (cell.rev && cell.mine) {
          c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(px + s.cell / 2, py + s.cell / 2, s.cell * 0.24, 0, 7); c.fill();
          c.fillStyle = "#0b1018"; c.beginPath(); c.arc(px + s.cell / 2, py + s.cell / 2, s.cell * 0.08, 0, 7); c.fill();
        } else if (cell.rev && cell.n) {
          text(c, cell.n, px + s.cell / 2, py + s.cell / 2 + 1, font, nums[cell.n]);
        } else if (!cell.rev && cell.flag) {
          text(c, "⚑", px + s.cell / 2, py + s.cell / 2 + 1, Math.round(s.cell * 0.48), "#ff6b6b");
        }
      }
      const flags = s.board.flat().filter(c => c.flag).length;
      text(c, `Time ${s.elapsed.toFixed(1)}s`, 20, 27, 15, "#d6ff64", "left");
      text(c, `Mines ${Math.max(0, s.mines - flags)}`, W / 2, 27, 15, "#f4f7fb");
      if (s.records.bestTime) text(c, `Best ${s.records.bestTime.toFixed(1)}s`, W - 196, 27, 13, "#7f93ad", "right");
      roundRect(c, W - 180, 12, 168, 32, 9);
      c.fillStyle = s.flagMode ? "#d6ff64" : "#172131"; c.fill();
      c.strokeStyle = "#35445a"; c.lineWidth = 2; c.stroke();
      text(c, s.flagMode ? "⚑ Flag mode: ON" : "⚑ Flag mode: off", W - 96, 28, 12, s.flagMode ? "#0b1018" : "#b8c4d6", "center", 800);
    }
  });

  function msNeighbors(s, x, y) {
    const out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < s.cols && ny < s.rows) out.push({ x: nx, y: ny });
    }
    return out;
  }
  function msPlaceMines(s, sx, sy) {
    s.started = true;
    const safe = new Set();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = sx + dx, ny = sy + dy;
      if (nx >= 0 && ny >= 0 && nx < s.cols && ny < s.rows) safe.add(nx + "," + ny);
    }
    if (s.cols * s.rows - safe.size < s.mines) safe.clear();
    let placed = 0, guard = 0;
    while (placed < s.mines && guard++ < 4000) {
      const x = ri(0, s.cols - 1), y = ri(0, s.rows - 1);
      if (safe.has(x + "," + y) || s.board[y][x].mine) continue;
      s.board[y][x].mine = true; placed++;
    }
    for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
      let n = 0;
      for (const nb of msNeighbors(s, x, y)) if (s.board[nb.y][nb.x].mine) n++;
      s.board[y][x].n = n;
    }
  }
  function msFlood(s, x, y) {
    const stack = [[x, y]];
    while (stack.length) {
      const [cx, cy] = stack.pop();
      const cell = s.board[cy]?.[cx];
      if (!cell || cell.rev || cell.flag || cell.mine) continue;
      cell.rev = true;
      if (cell.n === 0) for (const nb of msNeighbors(s, cx, cy)) {
        const nc = s.board[nb.y][nb.x];
        if (!nc.rev && !nc.flag && !nc.mine) stack.push([nb.x, nb.y]);
      }
    }
  }
  function revealCell(s, x, y) {
    const c = s.board[y][x];
    if (!c || c.rev || c.flag) return;
    if (!s.started) msPlaceMines(s, x, y);
    if (c.mine) { msLose(s, x, y); return; }
    msFlood(s, x, y);
    TGO.sfx("move");
    if (c.n === 0) TGO.sfx("click");
    msCheckWin(s);
  }
  function flagCell(s, x, y) {
    const c = s.board[y][x];
    if (!c || c.rev) return;
    c.flag = !c.flag;
    TGO.sfx(c.flag ? "tick" : "click");
    TGO.fx(s, s.ox + (x + 0.5) * s.cell, s.oy + (y + 0.5) * s.cell, c.flag ? "#ff6b6b" : "#8fa0b8", 4, { max: 90, lifeMax: 0.35 });
  }
  function chordCell(s, x, y) {
    const c = s.board[y][x];
    if (!c.rev || !c.n) return;
    const nbs = msNeighbors(s, x, y);
    const flags = nbs.filter(nb => s.board[nb.y][nb.x].flag).length;
    if (flags !== c.n) { TGO.sfx("bounce"); return; }
    for (const nb of nbs) {
      const nc = s.board[nb.y][nb.x];
      if (nc.rev || nc.flag) continue;
      if (nc.mine) { msLose(s, nb.x, nb.y); return; }
      msFlood(s, nb.x, nb.y);
    }
    TGO.sfx("score");
    msCheckWin(s);
  }
  function msLose(s, x, y) {
    if (s.over) return;
    s.over = true; s.revealAll = true;
    for (const row of s.board) for (const c of row) if (c.mine) c.rev = true;
    TGO.shake(12);
    TGO.sfx("explode");
    TGO.fx(s, s.ox + (x + 0.5) * s.cell, s.oy + (y + 0.5) * s.cell, "#ff6b6b", 28, { max: 340, lifeMax: 0.8 });
    TGO.fx(s, s.ox + (x + 0.5) * s.cell, s.oy + (y + 0.5) * s.cell, "#ffe66d", 14, { max: 220, lifeMax: 0.6 });
    TGO.end("Boom! You hit a mine.");
  }
  function msCheckWin(s) {
    if (s.over || TGO.S.over) return;
    let safeLeft = 0;
    for (const row of s.board) for (const c of row) if (!c.mine && !c.rev) safeLeft++;
    if (safeLeft > 0) return;
    s.over = true;
    const r = s.records;
    r.wins += 1;
    if (!r.bestTime || s.elapsed < r.bestTime) r.bestTime = s.elapsed;
    TGO.save("ms-" + s.mode, r);
    const pts = Math.max(50, Math.round(1200 - s.elapsed * 6));
    add(pts);
    TGO.shake(5);
    TGO.fx(s, W / 2, H / 2, "#8cff98", 30, { max: 320, lifeMax: 0.9 });
    TGO.win(`Cleared all safe squares in ${s.elapsed.toFixed(1)}s!`);
  }
})();
