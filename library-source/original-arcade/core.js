/* TurboGames Original Arcade — shared canvas game shell. */
(function () {
  "use strict";
  const W = 960, H = 600;
  const TGO = { W, H, games: {}, keys: {}, S: { score: 0, best: 0, over: false, msg: "", paused: false, time: 0 } };
  window.TGO = TGO;
  TGO.def = function (game) { TGO.games[game.id] = game; };
  TGO.key = (...names) => names.some(name => TGO.keys[String(name).toLowerCase() === "space" ? " " : String(name).toLowerCase()]);
  TGO.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  TGO.rand = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  TGO.ri = (a, b) => Math.floor(TGO.rand(a, b + 1));
  TGO.pick = list => list[Math.floor(Math.random() * list.length)];
  TGO.hit = (ax, ay, ar, bx, by, br) => Math.hypot(ax - bx, ay - by) < ar + br;
  TGO.roundRect = function (ctx, x, y, w, h, r) {
    const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  };
  TGO.text = function (ctx, value, x, y, size, color, align, weight) {
    ctx.save();
    ctx.font = `${weight || 700} ${size}px "Trebuchet MS", system-ui, sans-serif`;
    ctx.textAlign = align || "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color || "#f4f7fb";
    ctx.fillText(String(value), x, y);
    ctx.restore();
  };

  let game, state, canvas, ctx, wrap, stage, overlay, lastTime = 0, raf = 0;
  let pointer = { x: W / 2, y: H / 2, down: false };

  function bestKey() { return "turbo-original-best:" + game.id; }
  function loadBest() { try { return Number(localStorage.getItem(bestKey())) || 0; } catch { return 0; } }
  function saveBest() { try { if (TGO.S.best > 0) localStorage.setItem(bestKey(), String(Math.floor(TGO.S.best))); } catch {} }

  TGO.end = function (message) {
    if (TGO.S.over) return;
    TGO.S.over = true;
    TGO.S.msg = message || `Game over — score ${Math.floor(TGO.S.score)}`;
    if (TGO.S.score > TGO.S.best) { TGO.S.best = Math.floor(TGO.S.score); saveBest(); }
    showOverlay();
  };
  TGO.add = function (n) { TGO.S.score += n || 1; if (TGO.S.score > TGO.S.best) TGO.S.best = Math.floor(TGO.S.score); };
  TGO.overlay = false;

  function showOverlay() {
    if (!overlay) return;
    overlay.hidden = false;
    overlay.innerHTML = "";
    const card = document.createElement("div");
    card.className = "tgo-overlay-card";
    if (TGO.S.paused) {
      card.innerHTML = "<strong>Paused</strong><span>Press P or the Resume button to continue.</span>";
    } else {
      card.innerHTML = "<strong>Round over</strong><span></span>";
      card.querySelector("span").textContent = TGO.S.msg;
      const again = document.createElement("button");
      again.type = "button";
      again.textContent = "Play again";
      again.addEventListener("click", () => reset());
      card.append(again);
    }
    overlay.append(card);
  }
  function hideOverlay() { if (overlay) overlay.hidden = true; }

  function reset() {
    state = {};
    TGO.S.score = 0; TGO.S.time = 0; TGO.S.over = false; TGO.S.msg = ""; TGO.S.paused = false;
    pointer.down = false;
    overlay.classList.remove("is-paused");
    if (game.reset) game.reset(state); else if (game.init) game.init(state);
    hideOverlay();
    syncHud();
  }

  function syncHud() {
    if (!wrap) return;
    const score = wrap.querySelector("#tgo-score");
    const best = wrap.querySelector("#tgo-best");
    const pause = wrap.querySelector("#tgo-pause");
    if (score) score.textContent = String(Math.floor(TGO.S.score));
    if (best) best.textContent = String(Math.floor(TGO.S.best));
    if (pause) pause.textContent = TGO.S.paused ? "Resume" : "Pause";
  }

  function setKey(name, down, repeat) {
    const k = String(name).toLowerCase() === "space" ? " " : String(name).toLowerCase();
    TGO.keys[k] = down;
    if (down && TGO.S.over) {
      if (k === "enter" || k === "r") reset();
      return;
    }
    if (k === "r" && down && !repeat) { reset(); return; }
    if (k === "p" && down && !repeat) { togglePause(); return; }
    if (TGO.S.paused) return;
    if (game.key) game.key(state, k, down, repeat);
    if (down && !repeat && game.press) game.press(state, k);
  }
  function togglePause() {
    if (TGO.S.over) return;
    TGO.S.paused = !TGO.S.paused;
    if (TGO.S.paused) showOverlay(); else hideOverlay();
    syncHud();
  }

  function toVirtual(event) {
    const r = canvas.getBoundingClientRect();
    return { x: TGO.clamp(((event.clientX - r.left) / r.width) * W, 0, W), y: TGO.clamp(((event.clientY - r.top) / r.height) * H, 0, H) };
  }

  function buildDom() {
    const style = document.createElement("style");
    style.textContent = `
      html,body{margin:0;height:100%;background:#080b10;overflow:hidden;font-family:"Trebuchet MS",system-ui,sans-serif;color:#f4f7fb}
      #tgo-wrap{height:100%;display:flex;flex-direction:column;background:radial-gradient(circle at 50% 20%,#132132,#080b10 72%)}
      #tgo-hud{display:flex;align-items:center;gap:8px;padding:7px 12px;background:#0d121bf2;border-bottom:1px solid #263244;min-height:44px;box-sizing:border-box;flex-wrap:nowrap}
      #tgo-title{font-weight:800;font-size:14px;letter-spacing:.4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
      .tgo-stat{display:flex;align-items:center;gap:5px;font:700 11px ui-monospace,Consolas,monospace;color:#9fb0c7;white-space:nowrap}
      .tgo-stat b{color:#d6ff64;font-size:13px}
      #tgo-hud button{min-height:34px;padding:0 11px;border:1px solid #35445a;border-radius:9px;background:#172131;color:#f4f7fb;font:700 11px inherit;cursor:pointer}
      #tgo-hud button:hover{border-color:#d6ff64;color:#d6ff64}
      #tgo-stage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:8px;box-sizing:border-box}
      canvas{display:block;max-width:100%;max-height:100%;background:#0d131d;border:1px solid #243247;border-radius:14px;box-shadow:0 14px 40px #0008;touch-action:none;user-select:none;-webkit-user-select:none}
      #tgo-overlay{position:absolute;inset:0;display:grid;place-items:center;background:#060910a8;backdrop-filter:blur(3px);z-index:20;padding:16px}
      #tgo-overlay[hidden]{display:none}
      .tgo-overlay-card{display:grid;gap:10px;justify-items:center;max-width:420px;padding:22px 26px;border:1px solid #34455d;border-radius:18px;background:#111927f2;text-align:center;box-shadow:0 20px 50px #000a}
      .tgo-overlay-card strong{font-size:22px;color:#d6ff64}
      .tgo-overlay-card span{font-size:13px;color:#b8c4d6;line-height:1.5}
      .tgo-overlay-card button{min-height:44px;padding:0 20px;border:0;border-radius:11px;background:#d6ff64;color:#0b1018;font:800 13px inherit;cursor:pointer}
      .tgo-hint{padding:4px 12px 7px;text-align:center;font-size:11px;color:#8fa0b8;line-height:1.4}
      #tgo-touch{position:absolute;inset:0;pointer-events:none;z-index:10}
      .tgo-pad{position:absolute;left:12px;bottom:12px;display:grid;grid-template-columns:repeat(3,46px);grid-template-rows:repeat(3,46px);gap:4px;pointer-events:auto}
      .tgo-act{position:absolute;right:14px;bottom:20px;pointer-events:auto;display:flex;gap:8px;align-items:flex-end}
      .tgo-btn{display:grid;place-items:center;width:46px;height:46px;padding:0;border:1px solid #ffffff45;border-radius:13px;background:#0b1018c4;color:#fff;font:800 13px ui-monospace,monospace;touch-action:none;user-select:none;-webkit-user-select:none;opacity:.86}
      .tgo-btn.down,.tgo-btn:active{background:#d6ff64;color:#0b1018;opacity:1}
      .tgo-act .tgo-btn{width:62px;height:62px;border-radius:50%;font-size:14px}
      .tgo-pad .up{grid-column:2;grid-row:1}.tgo-pad .left{grid-column:1;grid-row:2}.tgo-pad .right{grid-column:3;grid-row:2}.tgo-pad .down{grid-column:2;grid-row:3}
      @media (max-width:560px){
        #tgo-title{font-size:12px}.tgo-stat span{display:none}#tgo-hud{gap:5px;padding:6px 7px}#tgo-hud button{padding:0 8px}
        .tgo-hint{font-size:10px;padding:3px 6px 5px}
        .tgo-pad{left:6px;bottom:6px;grid-template-columns:repeat(3,42px);grid-template-rows:repeat(3,42px)}
        .tgo-btn{width:42px;height:42px}.tgo-act{right:8px;bottom:12px}.tgo-act .tgo-btn{width:56px;height:56px}
      }
      @media (hover:hover) and (pointer:fine){ #tgo-touch{display:none} }
      @media (max-height:430px){ .tgo-hint{display:none} #tgo-hud{min-height:38px;padding-top:2px;padding-bottom:2px} #tgo-stage{padding:4px} }
    `;
    document.head.append(style);
    wrap = document.createElement("div");
    wrap.id = "tgo-wrap";
    wrap.innerHTML = `
      <div id="tgo-hud">
        <span id="tgo-title"></span>
        <span class="tgo-stat"><span>Score</span><b id="tgo-score">0</b></span>
        <span class="tgo-stat"><span>Best</span><b id="tgo-best">0</b></span>
        <button id="tgo-pause" type="button">Pause</button>
        <button id="tgo-restart" type="button">Restart</button>
      </div>
      <div id="tgo-stage">
        <canvas id="tgo-canvas" width="${W}" height="${H}" aria-label="${game.title} game canvas"></canvas>
        <div id="tgo-touch"></div>
        <div id="tgo-overlay" hidden></div>
      </div>
      <div class="tgo-hint">${game.controls || ""}</div>`;
    document.body.append(wrap);
    canvas = wrap.querySelector("#tgo-canvas");
    ctx = canvas.getContext("2d");
    stage = wrap.querySelector("#tgo-stage");
    overlay = wrap.querySelector("#tgo-overlay");
    wrap.querySelector("#tgo-title").textContent = game.title;
    wrap.querySelector("#tgo-pause").addEventListener("click", togglePause);
    wrap.querySelector("#tgo-restart").addEventListener("click", reset);
    if (game.touch) buildTouch();

    canvas.addEventListener("pointerdown", event => {
      event.preventDefault();
      canvas.setPointerCapture?.(event.pointerId);
      pointer = toVirtual(event); pointer.down = true;
      if (game.down && !TGO.S.over && !TGO.S.paused) game.down(state, pointer, event);
    });
    canvas.addEventListener("pointermove", event => {
      const p = toVirtual(event);
      pointer.x = p.x; pointer.y = p.y;
      if (game.move && !TGO.S.over && !TGO.S.paused) game.move(state, pointer, event);
    });
    const up = event => {
      if (!pointer.down) return;
      pointer.down = false;
      if (game.up && !TGO.S.over && !TGO.S.paused) game.up(state, pointer, event);
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("contextmenu", event => event.preventDefault());

    document.addEventListener("keydown", event => {
      const k = event.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "spacebar"].includes(k)) event.preventDefault();
      setKey(k, true, event.repeat);
    });
    document.addEventListener("keyup", event => { setKey(event.key, false, false); });
  }

  function buildTouch() {
    const box = wrap.querySelector("#tgo-touch");
    const cfg = game.touch === true ? {} : game.touch;
    if (cfg.dpad !== false) {
      const pad = document.createElement("div");
      pad.className = "tgo-pad";
      const bind = (cls, key) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "tgo-btn " + cls; b.textContent = cfg.label || "";
        b.setAttribute("aria-label", key);
        const down = e => { e.preventDefault(); b.classList.add("down"); setKey(cfg[cls] || key, true, false); };
        const up = e => { e.preventDefault(); b.classList.remove("down"); setKey(cfg[cls] || key, false, false); };
        b.addEventListener("pointerdown", down);
        b.addEventListener("pointerup", up);
        b.addEventListener("pointercancel", up);
        b.addEventListener("pointerleave", e => { if (e.buttons) up(e); });
        return b;
      };
      pad.append(bind("up", "ArrowUp"), bind("left", "ArrowLeft"), bind("right", "ArrowRight"), bind("down", "ArrowDown"));
      box.append(pad);
    }
    if (cfg.action) {
      const act = document.createElement("div");
      act.className = "tgo-act";
      const b = document.createElement("button");
      b.type = "button"; b.className = "tgo-btn"; b.textContent = cfg.actionLabel || "ACT"; b.setAttribute("aria-label", cfg.actionLabel || "Action");
      const down = e => { e.preventDefault(); b.classList.add("down"); setKey(cfg.action, true, false); };
      const up = e => { e.preventDefault(); b.classList.remove("down"); setKey(cfg.action, false, false); };
      b.addEventListener("pointerdown", down); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
      act.append(b);
      box.append(act);
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    if (!TGO.S.paused) {
      TGO.S.time += dt;
      if (game.update && !TGO.S.over) game.update(state, dt);
      if (TGO.S.score > TGO.S.best) TGO.S.best = Math.floor(TGO.S.score);
    }
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (game.draw) game.draw(state, ctx);
    ctx.restore();
    syncHud();
  }

  function boot() {
    const id = window.ORIGINAL_GAME;
    game = TGO.games[id];
    if (!game) { document.body.textContent = "Unknown game: " + id; return; }
    buildDom();
    TGO.S.best = loadBest();
    reset();
    raf = requestAnimationFrame(frame);
    window.addEventListener("pagehide", () => { cancelAnimationFrame(raf); saveBest(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
