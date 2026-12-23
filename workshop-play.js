/* TurboGames Workshop — Sokoban Warehouse play frame (playtest, examples and shared levels). */
(function startWorkshopPlay() {
  "use strict";
  const core = window.TurboWorkshopCore;
  const $ = id => document.getElementById(id);
  if (!core) {
    const node = $("wp-error");
    if (node) { node.hidden = false; node.textContent = "The game rules did not load. Reload the page."; }
    return;
  }
  const params = new URLSearchParams(location.search);
  const token = params.get("token") || "";
  const canvas = $("wp-canvas");
  const ctx = canvas ? canvas.getContext("2d") : null;
  const parentWindow = window.parent && window.parent !== window ? window.parent : null;

  let level = null;
  let state = null;
  let elapsed = 0;
  let timerId = 0;
  let startedAt = 0;
  let solvedSent = false;

  function post(message) {
    if (!parentWindow) return;
    try { parentWindow.postMessage(message, "*"); } catch { /* The frame may be gone. */ }
  }
  function showError(text) {
    const board = canvas;
    if (board) board.hidden = true;
    const node = $("wp-error");
    if (node) { node.hidden = false; node.textContent = text; }
  }
  function timeText() { return core.formatTime(elapsed); }
  function updateHud() {
    if (!state) return;
    const moves = $("wp-moves"), pushes = $("wp-pushes"), time = $("wp-time");
    if (moves) moves.textContent = "Moves " + state.moves;
    if (pushes) pushes.textContent = "Pushes " + state.pushes;
    if (time) time.textContent = "Time " + timeText();
    if (moves) moves.classList.toggle("is-good", state.solved);
  }
  function syncTimer() {
    if (!state || state.solved) return;
    if (!startedAt) return;
    elapsed = Math.floor((Date.now() - startedAt) / 1000);
    const time = $("wp-time");
    if (time) time.textContent = "Time " + timeText();
  }
  function startTimer() {
    if (startedAt) return;
    startedAt = Date.now();
    clearInterval(timerId);
    timerId = setInterval(syncTimer, 500);
  }
  function stopTimer() {
    syncTimer();
    clearInterval(timerId);
    timerId = 0;
  }

  /* ---------- Drawing ---------- */
  function roundRect(c, x, y, w, h, r) {
    const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    c.beginPath();
    c.moveTo(x + radius, y);
    c.arcTo(x + w, y, x + w, y + h, radius);
    c.arcTo(x + w, y + h, x, y + h, radius);
    c.arcTo(x, y + h, x, y, radius);
    c.arcTo(x, y, x + w, y, radius);
    c.closePath();
  }
  function draw() {
    if (!ctx || !state) return;
    const W = 960, H = 600;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#0a1420");
    bg.addColorStop(0.6, "#0c1828");
    bg.addColorStop(1, "#09111b");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#ffffff08";
    ctx.beginPath();
    ctx.arc(W * 0.82, H * 0.12, 190, 0, Math.PI * 2);
    ctx.fill();

    const cols = state.width, rows = state.height;
    const cell = Math.floor(Math.min(78, (W - 96) / cols, (H - 76) / rows));
    const ox = Math.round((W - cols * cell) / 2);
    const oy = Math.round((H - rows * cell) / 2);
    const gap = Math.max(2, Math.round(cell * 0.045));

    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const px = ox + x * cell, py = oy + y * cell;
        const wall = state.walls[y][x];
        if (wall) {
          ctx.fillStyle = "#00000055";
          roundRect(ctx, px + gap + 2, py + gap + 4, cell - gap * 2, cell - gap * 2, cell * 0.16);
          ctx.fill();
          ctx.fillStyle = "#2a3e59";
          roundRect(ctx, px + gap, py + gap, cell - gap * 2, cell - gap * 2, cell * 0.16);
          ctx.fill();
          ctx.fillStyle = "#3e5878";
          roundRect(ctx, px + gap + cell * 0.1, py + gap + cell * 0.08, cell - gap * 2 - cell * 0.2, cell * 0.16, cell * 0.07);
          ctx.fill();
          ctx.strokeStyle = "#1b2a3f";
          ctx.lineWidth = Math.max(1.5, cell * 0.035);
          roundRect(ctx, px + gap, py + gap, cell - gap * 2, cell - gap * 2, cell * 0.16);
          ctx.stroke();
        } else {
          ctx.fillStyle = "#111d2d";
          roundRect(ctx, px + gap, py + gap, cell - gap * 2, cell - gap * 2, cell * 0.14);
          ctx.fill();
          ctx.strokeStyle = "#ffffff0a";
          ctx.lineWidth = 1;
          roundRect(ctx, px + gap + 1, py + gap + 1, cell - gap * 2 - 2, cell - gap * 2 - 2, cell * 0.14);
          ctx.stroke();
        }
      }
    }
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        if (!state.goals[y][x]) continue;
        const cx = ox + x * cell + cell / 2, cy = oy + y * cell + cell / 2;
        ctx.strokeStyle = "#8cff98";
        ctx.lineWidth = Math.max(3, cell * 0.07);
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 0.26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#8cff9833";
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 0.14, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        if (!state.crates[y][x]) continue;
        const on = state.goals[y][x];
        const px = ox + x * cell + cell * 0.14, py = oy + y * cell + cell * 0.14;
        const size = cell * 0.72;
        ctx.fillStyle = "#00000055";
        roundRect(ctx, px + 3, py + 5, size, size, cell * 0.14);
        ctx.fill();
        const grad = ctx.createLinearGradient(px, py, px + size, py + size);
        if (on) { grad.addColorStop(0, "#a5c95a"); grad.addColorStop(1, "#7f9c45"); }
        else { grad.addColorStop(0, "#c98a4e"); grad.addColorStop(1, "#a56a37"); }
        ctx.fillStyle = grad;
        roundRect(ctx, px, py, size, size, cell * 0.14);
        ctx.fill();
        ctx.strokeStyle = on ? "#d6ff64" : "#6f4422";
        ctx.lineWidth = Math.max(2, cell * 0.055);
        roundRect(ctx, px + size * 0.11, py + size * 0.11, size * 0.78, size * 0.78, cell * 0.09);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px + size * 0.2, py + size * 0.2);
        ctx.lineTo(px + size * 0.8, py + size * 0.8);
        ctx.moveTo(px + size * 0.8, py + size * 0.2);
        ctx.lineTo(px + size * 0.2, py + size * 0.8);
        ctx.stroke();
        if (on) {
          ctx.fillStyle = "#ffe66d";
          const s = size * 0.2;
          ctx.fillRect(px + size / 2 - s / 2, py + size / 2 - s / 2, s, s);
        }
      }
    }
    const px = ox + state.player.x * cell + cell / 2;
    const py = oy + state.player.y * cell + cell / 2;
    const radius = cell * 0.3;
    ctx.fillStyle = "#00000055";
    ctx.beginPath();
    ctx.ellipse(px, py + radius * 0.85, radius * 0.9, radius * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    const body = ctx.createLinearGradient(px - radius, py - radius, px + radius, py + radius);
    body.addColorStop(0, "#8df2fb");
    body.addColorStop(1, "#4cc7d8");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0b1018";
    ctx.lineWidth = Math.max(2, cell * 0.04);
    ctx.stroke();
    ctx.fillStyle = "#0b1018";
    ctx.beginPath();
    ctx.arc(px - radius * 0.34, py - radius * 0.16, radius * 0.16, 0, Math.PI * 2);
    ctx.arc(px + radius * 0.34, py - radius * 0.16, radius * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0b1018";
    ctx.lineWidth = Math.max(1.5, cell * 0.035);
    ctx.beginPath();
    ctx.arc(px, py + radius * 0.12, radius * 0.34, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();

    if (state.solved) {
      ctx.fillStyle = "#d6ff6414";
      ctx.fillRect(0, 0, W, H);
    }
  }

  /* ---------- Actions ---------- */
  function sendState() {
    if (!state) return;
    updateHud();
    post({
      type: "turbogames:workshop-state", token,
      moves: state.moves, pushes: state.pushes, solved: state.solved, elapsed
    });
  }
  function finishSolved() {
    if (solvedSent || !state || !state.solved) return;
    solvedSent = true;
    stopTimer();
    if (elapsed < 1) elapsed = 1;
    updateHud();
    const box = $("wp-solved");
    const text = $("wp-solved-text");
    if (text) text.textContent = `${state.moves} moves · ${state.pushes} pushes · ${timeText()}`;
    draw();
    if (box && !parentWindow) box.hidden = false;
    post({ type: "turbogames:workshop-state", token, moves: state.moves, pushes: state.pushes, solved: true, elapsed });
    post({ type: "turbogames:workshop-solved", token, moves: state.moves, pushes: state.pushes, time: elapsed });
  }
  function move(dx, dy) {
    if (!state || state.solved) return;
    const result = core.stepGame(state, dx, dy);
    if (!result.moved) return;
    startTimer();
    syncTimer();
    draw();
    sendState();
    if (result.solved) finishSolved();
  }
  function undo() {
    if (!state) return;
    core.undoGame(state);
    syncTimer();
    draw();
    sendState();
  }
  function restart() {
    if (!state) return;
    core.resetGame(state);
    solvedSent = false;
    startedAt = 0;
    elapsed = 0;
    stopTimer();
    const box = $("wp-solved");
    if (box) box.hidden = true;
    draw();
    sendState();
  }
  function loadLevel(nextLevel) {
    if (!nextLevel || typeof nextLevel !== "object") return;
    if (nextLevel.game && nextLevel.game !== core.GAME_ID) return;
    const game = core.createGame(nextLevel.rows);
    if (!game) { showError("This level could not be loaded."); return; }
    level = nextLevel;
    state = game;
    solvedSent = false;
    startedAt = 0;
    elapsed = 0;
    stopTimer();
    const box = $("wp-solved");
    if (box) box.hidden = true;
    const name = $("wp-name"), diff = $("wp-diff");
    if (name) name.textContent = core.cleanText(level.name, core.NAME_MAX) || "Workshop level";
    if (diff) diff.textContent = core.difficultyOf(level.difficulty).label;
    canvas.hidden = false;
    const error = $("wp-error");
    if (error) error.hidden = true;
    const undoBtn = $("wp-undo"), restartBtn = $("wp-restart");
    if (undoBtn) undoBtn.disabled = false;
    if (restartBtn) restartBtn.disabled = false;
    draw();
    sendState();
  }

  /* ---------- Events ---------- */
  document.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = String(event.key || "").toLowerCase();
    const dirs = {
      arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
      arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0]
    };
    if (dirs[key]) {
      event.preventDefault();
      move(dirs[key][0], dirs[key][1]);
      return;
    }
    if (key === "z" || key === "backspace") { event.preventDefault(); undo(); return; }
    if (key === "r") { event.preventDefault(); restart(); }
  });
  const bindings = [
    ["wp-up", () => move(0, -1)], ["wp-left", () => move(-1, 0)],
    ["wp-down", () => move(0, 1)], ["wp-right", () => move(1, 0)],
    ["wp-undo", undo], ["wp-restart", restart]
  ];
  for (const [id, handler] of bindings) {
    const node = $(id);
    if (node) node.addEventListener("click", handler);
  }
  window.addEventListener("message", event => {
    if (!parentWindow || event.source !== parentWindow) return;
    const message = event.data;
    if (!message || typeof message !== "object" || message.token !== token) return;
    if (message.type === "turbogames:workshop-load") loadLevel(message.level);
    else if (message.type === "turbogames:workshop-reset") restart();
  });
  if (parentWindow) post({ type: "turbogames:workshop-ready", token, gameId: core.GAME_ID });
  else showError("Open this level from TurboGames Workshop to play it.");
})();
