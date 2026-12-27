// Turbo Table Tennis. A top-down rally game with spin, wall rebounds and a
// computer opponent. The rule engine is independent of orientation: portrait
// screens show the same table turned sideways and map touches back to it.
(() => {
  "use strict";
  const a = createArcade("turbo-table-tennis", "Turbo Table Tennis");
  const c = a.ctx;
  const tau = Math.PI * 2;
  const W = 1000, H = 600, TOP = 118, BOT = 482;
  const LEFT = 170, RIGHT = 830, PR = 14, PH = 58, R = 11;
  const TARGET = 7;
  const DIFFS = [
    { name: "Rookie", speed: 430, error: 76, react: .2 },
    { name: "Pro", speed: 590, error: 38, react: .11 },
    { name: "Legend", speed: 760, error: 15, react: .045 }
  ];
  const help = "First to 7, win by 2. P1: W / S. P2: Arrow Up / Down. Drag on your side on touch, and press Space or Serve to start the rally.";
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const int = (v, lo, hi, fallback) => Number.isFinite(Number(v)) ? clamp(Math.floor(Number(v)), lo, hi) : fallback;
  const midi = n => 440 * 2 ** ((n - 69) / 12);

  // Bouncy original harbour-club melody in eighth notes.
  const melody = [76, 79, 84, 79, 76, 72, 74, 76, 79, 84, 88, 84, 79, 76, 74, 72,
    76, 79, 84, 86, 84, 79, 76, 74, 72, 74, 76, 79, 76, 74, 72, 0];
  const bass = [48, 48, 53, 53, 55, 55, 50, 50];
  let musicOn = a.read("musicOn", true) !== false;
  let musicStep = 0, musicClock = 0;
  let diff = int(a.read("difficulty", 1), 0, 2, 1);
  let solo = true;
  const records = loadRecords();
  let state;
  let view = { cx: 0, cy: 0, scale: 1, vertical: false, playH: 1 };
  const [serveButton] = a.controls([["Serve", () => serveNow()]]);
  serveButton?.setAttribute?.("aria-label", "Serve ball");

  function freshRecords() {
    return { wins: { solo: [0, 0, 0], local: [0, 0] }, bestRally: 0, matches: 0 };
  }
  function loadRecords() {
    const clean = freshRecords(), raw = a.read("records", null);
    if (raw && typeof raw === "object") {
      if (raw.wins && typeof raw.wins === "object") {
        if (Array.isArray(raw.wins.solo)) for (let i = 0; i < 3; i++) clean.wins.solo[i] = int(raw.wins.solo[i], 0, 999999, 0);
        if (Array.isArray(raw.wins.local)) for (let i = 0; i < 2; i++) clean.wins.local[i] = int(raw.wins.local[i], 0, 999999, 0);
      }
      clean.bestRally = int(raw.bestRally, 0, 999999, 0);
      clean.matches = int(raw.matches, 0, 999999, 0);
    }
    return clean;
  }
  function saveRecords() { a.save("records", records); }
  function newState(isSolo, d) {
    return {
      solo: isSolo, diff: d, scores: [0, 0], phase: "serve", serveWait: 1.05, server: 0, winner: null,
      ball: { x: LEFT + 44, y: H / 2, vx: 0, vy: 0, spin: 0, trail: [] },
      paddles: [{ x: LEFT, y: H / 2, vy: 0, target: null, pointer: null },
        { x: RIGHT, y: H / 2, vy: 0, target: null, pointer: null }],
      aiTarget: H / 2, aiClock: 0, rally: 0, caption: "P1 to serve", captionTime: 1.05,
      particles: [], shake: 0, clock: 0, lastHit: -1, hitFlash: 0, clockFlash: 0, trailClock: 0, pointFlash: 0
    };
  }
  function layout() {
    const reserve = a.playing ? 56 : 0;
    const playH = Math.max(1, a.h - reserve);
    const vertical = playH > a.w * 1.08;
    const scale = vertical ? Math.min(a.w / H, playH / W) : Math.min(a.w / W, playH / H);
    view = { cx: a.w / 2, cy: playH / 2, scale: Math.max(.05, scale), vertical, playH };
  }
  function toWorld(p) {
    const u = (p.x - view.cx) / view.scale, v = (p.y - view.cy) / view.scale;
    return { x: W / 2 + (view.vertical ? -v : u), y: H / 2 + (view.vertical ? u : v) };
  }
  function updateHud() {
    if (!state) return;
    const rival = state.solo ? "CPU " + DIFFS[state.diff].name : "P2";
    a.stats("P1  " + state.scores[0], "First to 7  /  Rally " + state.rally, rival + "  " + state.scores[1]);
  }
  function menu() {
    state = newState(true, diff);
    state.phase = "serve"; state.caption = ""; state.serveWait = 1.4;
    solo = true;
    layout();
    a.stats("First to 7", "Rally arena", "Win by 2");
    const sw = records.wins.solo, lw = records.wins.local;
    const summary = "Wins vs CPU: " + (sw[0] + sw[1] + sw[2]) + " · Local: P1 " + lw[0] + " / P2 " + lw[1] +
      (records.bestRally ? " · Best rally " + records.bestRally : "");
    a.show("Turbo Table Tennis", summary, help, [
      ["Play computer · " + DIFFS[diff].name, () => start(true, diff)],
      ["2 players · Local", () => start(false, 0)],
      ["Difficulty · " + DIFFS[diff].name, () => { diff = (diff + 1) % 3; a.save("difficulty", diff); menu(); }],
      ["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound(); menu(); }],
      ["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("musicOn", musicOn); if (a.sound) a.tone(660, .09, "triangle", .08); menu(); }]
    ]);
    layout();
  }
  function start(isSolo = state ? state.solo : true, d = state ? state.diff : diff) {
    solo = Boolean(isSolo);
    diff = int(d, 0, 2, diff);
    if (solo) a.save("difficulty", diff);
    state = newState(solo, diff);
    state.paddles[0].y = H / 2;
    layout();
    a.play();
    musicStep = 0; musicClock = 0;
    updateHud();
    a.announce((solo ? "Turbo Table Tennis versus " + DIFFS[diff].name : "Turbo Table Tennis local two player") + ". " + help);
    a.tone(523, .09, "triangle", .1, 700);
    a.tone(784, .14, "triangle", .09, 1040, .08);
  }
  function serveNow() {
    if (!state || state.phase !== "serve") return;
    const p = state.paddles[state.server];
    const b = state.ball;
    const dir = state.server === 0 ? 1 : -1;
    state.phase = "rally";
    state.serveWait = 0;
    state.rally = 0;
    b.x = state.server === 0 ? LEFT + 44 : RIGHT - 44;
    b.y = clamp(p.y, TOP + R, BOT - R);
    b.vx = dir * (424 + 20 * state.diff);
    b.vy = clamp((p.y - H / 2) * .5, -150, 150) + clamp(p.vy * .12, -70, 70);
    b.spin = 0;
    b.trail.length = 0;
    state.caption = "";
    state.captionTime = 0;
    a.tone(860, .08, "triangle", .1, 1080);
    a.announce(state.server === 0 ? "P1 serves" : (state.solo ? "Computer serves" : "P2 serves"));
  }
  function burst(x, y, color, count) {
    if (!state || a.reduceMotion || a.particleRate <= 0) return;
    const n = Math.round(count * a.particleRate);
    for (let i = 0; i < n; i++) {
      const ang = (Math.random() - .5) * 1.6 + (x < W / 2 ? 0 : Math.PI);
      const sp = 90 + Math.random() * 250;
      state.particles.push({ x, y, color, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: .18 + Math.random() * .28, r: 1.5 + Math.random() * 3 });
    }
    if (state.particles.length > 120) state.particles.splice(0, state.particles.length - 120);
  }
  function addTrail() {
    if (!state) return;
    const t = state.ball.trail;
    t.push({ x: state.ball.x, y: state.ball.y });
    if (t.length > 14) t.shift();
  }
  function aiThink(h) {
    state.aiClock -= h;
    if (state.aiClock > 0) return;
    const d = DIFFS[state.diff], b = state.ball, p = state.paddles[1];
    state.aiClock = d.react;
    let target = H / 2;
    if (state.phase === "serve") {
      target = state.server === 1 ? H / 2 + Math.sin(state.clock * 1.9) * 42 : H / 2;
    } else if (b.vx > 35) {
      const t = (RIGHT - 22 - b.x) / b.vx;
      if (t > 0 && t < 2.4) {
        let y = b.y + b.vy * t + .5 * b.spin * 42 * t * t;
        const lo = TOP + R, hi = BOT - R, span = hi - lo;
        let m = ((y - lo) % (2 * span) + 2 * span) % (2 * span);
        if (m > span) m = 2 * span - m;
        y = lo + m;
        const aim = Math.sin(state.clock * 2.7 + state.diff * 1.8) * d.error * .55;
        target = clamp(y + aim, TOP + PH, BOT - PH);
      }
    } else {
      target = H / 2 + Math.sin(state.clock * 1.4) * 24;
    }
    state.aiTarget = clamp(target, TOP + PH, BOT - PH);
  }
  function stepPaddle(i, h) {
    const p = state.paddles[i], lo = TOP + PH, hi = BOT - PH;
    let ny = p.y;
    if (state.solo && i === 1) {
      aiThink(h);
      const maxMove = DIFFS[state.diff].speed * h;
      ny = p.y + clamp(state.aiTarget - p.y, -maxMove, maxMove);
    } else {
      let dir = 0;
      if (i === 0) {
        if (a.keys.has("KeyW")) dir -= 1;
        if (a.keys.has("KeyS")) dir += 1;
      } else {
        if (a.keys.has("ArrowUp")) dir -= 1;
        if (a.keys.has("ArrowDown")) dir += 1;
      }
      if (dir) {
        p.target = null;
        ny = clamp(p.y + dir * 720 * h, lo, hi);
      } else if (p.target !== null) {
        const maxMove = 1500 * h;
        ny = clamp(p.y + clamp(p.target - p.y, -maxMove, maxMove), lo, hi);
      }
    }
    ny = clamp(ny, lo, hi);
    p.vy = (ny - p.y) / h;
    p.y = ny;
  }
  function hitPaddle(i) {
    const p = state.paddles[i], b = state.ball;
    const toward = i === 0 ? b.vx < 0 : b.vx > 0;
    if (!toward) return;
    const face = i === 0 ? LEFT + PR : RIGHT - PR;
    const withinX = i === 0
      ? b.x - R <= face && b.x > LEFT - PR - R - 4
      : b.x + R >= face && b.x < RIGHT + PR + R + 4;
    const offset = (b.y - p.y) / (PH + R);
    if (!withinX || Math.abs(offset) > 1) return;
    const current = Math.max(330, Math.hypot(b.vx, b.vy));
    const speed = clamp(current * 1.045 + 10, 380, 860);
    const angle = clamp(offset, -1, 1) * .56;
    const dir = i === 0 ? 1 : -1;
    b.vx = dir * speed * Math.cos(angle);
    b.vy = clamp(speed * Math.sin(angle) + clamp(p.vy * .15, -140, 140), -speed * .78, speed * .78);
    b.spin = clamp(offset * 1.35 + p.vy * .0011 + b.spin * .35, -1.8, 1.8);
    b.x = i === 0 ? face + R + .8 : face - R - .8;
    state.rally++;
    state.lastHit = i;
    state.hitFlash = .16;
    state.shake = Math.min(7, 2 + state.rally * .3);
    if (state.rally > records.bestRally) records.bestRally = state.rally;
    burst(b.x, b.y, i === 0 ? "#ff8b5b" : "#63e8ff", 10);
    const tone = 260 + Math.min(220, state.rally * 14 + Math.abs(offset) * 90);
    a.tone(tone, .075, "triangle", .14, 150);
    a.tone(tone * 2.02, .04, "sine", .035);
    addTrail();
  }
  function scorePoint(scorer) {
    if (!state || state.phase !== "rally") return;
    state.scores[scorer]++;
    const [s0, s1] = state.scores;
    const lead = Math.abs(s0 - s1);
    const matchOver = (s0 >= TARGET || s1 >= TARGET) && lead >= 2;
    state.ball.vx = 0; state.ball.vy = 0; state.ball.spin = 0;
    state.ball.x = scorer === 0 ? W - 28 : 28;
    burst(scorer === 0 ? W - 40 : 40, state.ball.y, scorer === 0 ? "#ff9d66" : "#66e8ff", 24);
    state.shake = 6;
    a.tone(scorer === 0 ? 540 : 400, .2, "triangle", .11, scorer === 0 ? 790 : 280);
    if (records.bestRally > 0) saveRecords();
    if (matchOver) {
      finishMatch(scorer);
      return;
    }
    const total = s0 + s1;
    state.server = Math.floor(total / 2) % 2;
    state.phase = "serve";
    state.serveWait = 1.05;
    state.rally = 0;
    state.caption = (scorer === 0 ? "P1" : (state.solo ? "CPU" : "P2")) + " scores   " + s0 + " – " + s1;
    state.captionTime = 1.1;
    state.pointFlash = .5;
    const p = state.paddles[state.server];
    state.ball.x = state.server === 0 ? LEFT + 44 : RIGHT - 44;
    state.ball.y = p.y;
    state.ball.trail.length = 0;
    updateHud();
    a.announce(state.caption);
  }
  function finishMatch(winner) {
    state.phase = "over";
    state.winner = winner;
    state.caption = "";
    records.matches++;
    let title;
    if (state.solo) {
      if (winner === 0) records.wins.solo[state.diff]++;
      title = winner === 0 ? "You win!" : "Computer wins";
    } else {
      records.wins.local[winner]++;
      title = winner === 0 ? "Player 1 wins!" : "Player 2 wins!";
    }
    saveRecords();
    if (!state.solo || winner === 0) a.postAchievement("table-tennis-win");
    [523, 659, 784, 1047].forEach((n, i) => a.tone(n, .28, "triangle", .13, n, i * .085));
    const finalScore = state.scores[0] + "  –  " + state.scores[1];
    const best = records.bestRally ? " · Best rally " + records.bestRally : "";
    a.show(title, "Final  " + finalScore, (state.solo ? DIFFS[state.diff].name + " computer" : "Local two player") + best +
      ". Rematch, or return to the menu to change mode.", [["Rematch", start], ["Menu", menu]], "result");
    layout();
  }
  function tick(h) {
    stepPaddle(0, h);
    stepPaddle(1, h);
    const b = state.ball;
    if (state.phase === "serve") {
      b.x = state.server === 0 ? LEFT + 44 : RIGHT - 44;
      b.y = clamp(state.paddles[state.server].y, TOP + R, BOT - R);
      b.vx = b.vy = b.spin = 0;
      state.serveWait -= h;
      if (state.serveWait <= 0) serveNow();
      return;
    }
    if (state.phase !== "rally") return;
    b.vy += b.spin * 42 * h;
    b.vy = clamp(b.vy, -760, 760);
    b.x += b.vx * h;
    b.y += b.vy * h;
    if (b.y < TOP + R) {
      b.y = TOP + R; b.vy = Math.abs(b.vy) * .93; b.spin *= .55; state.clockFlash = .08;
      a.tone(320, .045, "sine", .05, 260);
    } else if (b.y > BOT - R) {
      b.y = BOT - R; b.vy = -Math.abs(b.vy) * .93; b.spin *= .55; state.clockFlash = .08;
      a.tone(320, .045, "sine", .05, 260);
    }
    hitPaddle(0);
    if (state.phase === "rally") hitPaddle(1);
    if (b.x < 55) scorePoint(1);
    else if (b.x > W - 55) scorePoint(0);
  }
  function tickMusic(dt) {
    if (!musicOn || !a.sound) return;
    musicClock -= dt;
    if (musicClock > 0) return;
    const stepDur = 60 / 132 / 2;
    musicClock = Math.max(0, musicClock) + stepDur;
    const note = melody[musicStep % melody.length];
    if (note) a.tone(midi(note), .19, "triangle", .026, midi(note) * 1.01);
    if (musicStep % 4 === 0) {
      const b = bass[Math.floor(musicStep / 4) % bass.length];
      a.tone(midi(b), .24, "sine", .035, midi(b));
    }
    if (musicStep % 2 === 0) a.tone(1500, .018, "square", .012, 900);
    musicStep++;
  }
  function update(dt) {
    if (!state || state.phase === "over") return;
    const elapsed = clamp(Number(dt) || 0, 0, .05);
    if (elapsed <= 0) return;
    state.clock += elapsed;
    tickMusic(elapsed);
    state.captionTime = Math.max(0, state.captionTime - elapsed);
    state.hitFlash = Math.max(0, state.hitFlash - elapsed);
    state.clockFlash = Math.max(0, state.clockFlash - elapsed);
    state.pointFlash = Math.max(0, state.pointFlash - elapsed);
    state.shake = Math.max(0, state.shake - elapsed * 26);
    state.trailClock -= elapsed;
    if (state.phase === "rally" && state.trailClock <= 0) {
      state.trailClock = .022;
      addTrail();
    }
    const steps = Math.max(1, Math.ceil(elapsed / (1 / 120)));
    const h = elapsed / steps;
    for (let i = 0; i < steps && state.phase !== "over"; i++) tick(h);
    if (!state) return;
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= elapsed;
      if (p.life <= 0) state.particles.splice(i, 1);
      else { p.x += p.vx * elapsed; p.y += p.vy * elapsed; p.vx *= .94; p.vy *= .94; }
    }
    if (state.phase !== "over") updateHud();
  }
  function down(p) {
    if (!state || state.phase === "over") return;
    if (state.phase === "serve") serveNow();
    const w = toWorld(p);
    const side = state.solo ? 0 : (w.x <= W / 2 ? 0 : 1);
    const paddle = state.paddles[side];
    if (paddle.pointer !== null) return;
    paddle.pointer = p.id;
    paddle.target = clamp(w.y, TOP + PH, BOT - PH);
  }
  function move(p) {
    if (!state) return;
    let paddle = state.paddles.find(item => item.pointer === p.id);
    if (!paddle && state.solo && p.type === "mouse" && state.paddles[0].pointer === null) paddle = state.paddles[0];
    if (!paddle) return;
    const w = toWorld(p);
    paddle.target = clamp(w.y, TOP + PH, BOT - PH);
  }
  function up(p) {
    if (!state) return;
    const paddle = state.paddles.find(item => item.pointer === p.id);
    if (paddle) { paddle.pointer = null; paddle.target = null; }
  }
  function clear() {
    if (!state) return;
    for (const p of state.paddles) { p.pointer = null; p.target = null; }
  }
  function key(code) {
    if (!state) return;
    if ((code === "Space" || code === "Enter") && state.phase === "serve") serveNow();
  }

  function rr(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r);
    else g.rect(x, y, w, h);
  }
  function circle(g, x, y, r, fill, stroke, lw = 2) {
    g.beginPath(); g.arc(x, y, r, 0, tau);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  const crowd = (() => {
    let seed = 9173;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const spots = [];
    for (let i = 0; i < 74; i++) spots.push({ x: 34 + rand() * 932, y: 26 + rand() * 52, c: Math.floor(rand() * 5), s: .7 + rand() * .6 });
    for (let i = 0; i < 40; i++) spots.push({ x: 34 + rand() * 932, y: 526 + rand() * 48, c: Math.floor(rand() * 5), s: .6 + rand() * .5 });
    return spots;
  })();
  const shirt = ["#ff7a4d", "#ffd05a", "#5ed9e8", "#c59bff", "#7ff0a0"];
  function drawFace(g, x, y, side, active) {
    const color = side === 0 ? "#ff6b45" : "#42dbef";
    const dark = side === 0 ? "#8e2731" : "#145d86";
    g.save();
    g.translate(x, y);
    g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 12; g.shadowOffsetY = 7;
    rr(g, -18, -PH + 8, 36, PH * 2 - 6, 17); g.fillStyle = "#3a2118"; g.fill();
    g.shadowColor = "transparent";
    rr(g, -13, -PH, 26, PH * 2, 13);
    const face = g.createLinearGradient(-13, -PH, 15, PH);
    face.addColorStop(0, side === 0 ? "#ffb07d" : "#9af4ff");
    face.addColorStop(.24, color);
    face.addColorStop(.78, dark);
    face.addColorStop(1, "#190f2c");
    g.fillStyle = face; g.fill();
    g.strokeStyle = active ? "#fff6c9" : "rgba(255,255,255,.35)"; g.lineWidth = active ? 3 : 1.5; g.stroke();
    g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 1.4;
    for (let i = -2; i <= 2; i++) {
      g.beginPath(); g.moveTo(-11, i * 20 - 8); g.lineTo(11, i * 20 - 16); g.stroke();
    }
    rr(g, -17, -9, 5, 30, 3); g.fillStyle = "rgba(255,255,255,.22)"; g.fill();
    if (active) {
      g.globalAlpha = .16 + .07 * Math.sin(state.clock * 9);
      circle(g, 0, 0, PH + 14, color); g.globalAlpha = 1;
    }
    g.restore();
  }
  function draw() {
    layout();
    c.fillStyle = "#070b1a";
    c.fillRect(0, 0, a.w, a.h);
    c.save();
    const shakeX = state && state.shake > 0 ? Math.sin(state.clock * 73) * state.shake : 0;
    const shakeY = state && state.shake > 0 ? Math.cos(state.clock * 59) * state.shake * .6 : 0;
    c.translate(view.cx + shakeX * view.scale, view.cy + shakeY * view.scale);
    if (view.vertical) c.rotate(-Math.PI / 2);
    c.scale(view.scale, view.scale);
    c.translate(-W / 2, -H / 2);
    // Stadium floor and light pools.
    const floor = c.createLinearGradient(0, 0, 0, H);
    floor.addColorStop(0, "#07152a"); floor.addColorStop(.42, "#0e2138"); floor.addColorStop(1, "#070a1e");
    c.fillStyle = floor; c.fillRect(-600, -300, W + 1200, H + 600);
    for (const [x, col] of [[150, "#ffb45e"], [500, "#6ee8ff"], [850, "#ff7a9d"]]) {
      const beam = c.createRadialGradient(x, 20, 10, x, 250, 380);
      beam.addColorStop(0, col + "42"); beam.addColorStop(.55, col + "12"); beam.addColorStop(1, col + "00");
      c.fillStyle = beam; c.fillRect(x - 360, -120, 720, 800);
      c.save(); c.globalAlpha = .82; c.fillStyle = "#eaf8ff";
      rr(c, x - 34, -13, 68, 14, 7); c.fill();
      c.fillStyle = "rgba(255,255,255,.16)";
      c.beginPath(); c.moveTo(x - 22, 0); c.lineTo(x - 140, 330); c.lineTo(x + 140, 330); c.lineTo(x + 22, 0); c.fill();
      c.restore();
    }
    // Audience silhouettes around the court.
    for (const p of crowd) {
      c.globalAlpha = .62;
      circle(c, p.x, p.y + 8, 8 * p.s, "#0a0f21");
      rr(c, p.x - 7 * p.s, p.y - 2, 14 * p.s, 18 * p.s, 5); c.fillStyle = shirt[p.c]; c.fill();
      circle(c, p.x, p.y - 3, 5 * p.s, "#f1b48f");
      c.globalAlpha = 1;
    }
    // Sponsor rail and court markings.
    c.fillStyle = "rgba(6,12,30,.85)"; rr(c, 20, 488, 960, 26, 8); c.fill();
    c.fillStyle = "rgba(121,226,255,.55)"; c.font = "800 13px system-ui,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("T U R B O   T A B L E   T E N N I S   ·   R A L L Y   A R E N A", 500, 501);
    c.strokeStyle = "rgba(110,232,255,.22)"; c.lineWidth = 2;
    rr(c, 92, 94, 816, 418, 32); c.stroke();
    // Table shadow, frame and playing surface.
    c.save();
    c.translate(7, 16); c.fillStyle = "rgba(0,0,0,.5)"; rr(c, 72, 102, 856, 411, 30); c.fill();
    c.restore();
    const wood = c.createLinearGradient(0, 100, 0, 512);
    wood.addColorStop(0, "#5c3c2c"); wood.addColorStop(.08, "#8f5633"); wood.addColorStop(.5, "#4c2e26"); wood.addColorStop(1, "#271a25");
    rr(c, 72, 100, 856, 412, 28); c.fillStyle = wood; c.fill();
    c.strokeStyle = "rgba(255,200,140,.35)"; c.lineWidth = 2; c.stroke();
    rr(c, 92, TOP, 816, BOT - TOP, 16);
    const felt = c.createLinearGradient(92, TOP, 908, BOT);
    felt.addColorStop(0, "#0d6074"); felt.addColorStop(.35, "#0a4667"); felt.addColorStop(.7, "#0c335e"); felt.addColorStop(1, "#182a68");
    c.fillStyle = felt; c.fill();
    c.strokeStyle = "rgba(230,252,255,.82)"; c.lineWidth = 5; c.stroke();
    rr(c, 105, TOP + 12, 790, BOT - TOP - 24, 10);
    c.strokeStyle = "rgba(222,249,255,.28)"; c.lineWidth = 2; c.stroke();
    // Faint half-court line and table branding.
    c.strokeStyle = "rgba(220,250,255,.25)"; c.lineWidth = 3;
    c.beginPath(); c.moveTo(105, H / 2); c.lineTo(895, H / 2); c.stroke();
    c.save(); c.globalAlpha = .085; c.fillStyle = "#eaffff"; c.font = "950 72px system-ui,sans-serif";
    c.fillText("TURBO", W / 2, H / 2 + 4); c.restore();
    // Net, posts and mesh.
    c.fillStyle = "rgba(2,8,20,.4)";
    c.beginPath(); c.ellipse(W / 2 + 8, H / 2 + 4, 28, 196, 0, 0, tau); c.fill();
    c.save();
    c.strokeStyle = "rgba(240,252,255,.42)"; c.lineWidth = 1.2;
    for (let y = TOP - 12; y <= BOT + 12; y += 11) {
      c.beginPath(); c.moveTo(W / 2 - 7, y); c.lineTo(W / 2 + 7, y); c.stroke();
    }
    for (let x = W / 2 - 7; x <= W / 2 + 7; x += 4.5) {
      c.beginPath(); c.moveTo(x, TOP - 12); c.lineTo(x, BOT + 12); c.stroke();
    }
    c.fillStyle = "rgba(245,253,255,.9)"; rr(c, W / 2 - 8, TOP - 14, 16, 5, 2); c.fill(); rr(c, W / 2 - 8, BOT + 9, 16, 5, 2); c.fill();
    const mesh = c.createLinearGradient(W / 2 - 8, 0, W / 2 + 8, 0);
    mesh.addColorStop(0, "rgba(255,255,255,.12)"); mesh.addColorStop(.5, "rgba(255,255,255,.34)"); mesh.addColorStop(1, "rgba(255,255,255,.08)");
    c.fillStyle = mesh; c.fillRect(W / 2 - 7, TOP - 12, 14, BOT - TOP + 24);
    c.restore();
    // Net posts stand above the table edge.
    for (const y of [TOP - 13, BOT + 13]) {
      circle(c, W / 2, y, 11, "#1b2a48", "#dff9ff", 3);
      circle(c, W / 2 - 3, y - 3, 3, "rgba(255,255,255,.65)");
    }
    if (state) {
      const active = state.phase === "rally";
      drawFace(c, LEFT, state.paddles[0].y, 0, active && state.lastHit === 0);
      drawFace(c, RIGHT, state.paddles[1].y, 1, active && state.lastHit === 1);
      // Paddle tags.
      c.font = "800 13px system-ui,sans-serif"; c.textBaseline = "middle";
      c.fillStyle = "#ffb28e"; c.textAlign = "left"; c.fillText("P1", 118, TOP - 2);
      c.fillStyle = "#8feaff"; c.textAlign = "right";
      c.fillText(state.solo ? "CPU" : "P2", 882, TOP - 2);
      // Ball trail.
      const b = state.ball;
      for (let i = 0; i < b.trail.length; i++) {
        const t = b.trail[i], f = (i + 1) / b.trail.length;
        c.globalAlpha = f * .22;
        circle(c, t.x, t.y, R * (.35 + .55 * f), "#ffe36d");
      }
      c.globalAlpha = 1;
      // Ball shadow and body.
      c.save();
      c.globalAlpha = .35; circle(c, b.x + 5, b.y + 9, R * 1.05, "#020712"); c.restore();
      const glow = c.createRadialGradient(b.x, b.y, 1, b.x, b.y, R * 2.5);
      glow.addColorStop(0, "rgba(255,236,138,.7)"); glow.addColorStop(1, "rgba(255,191,66,0)");
      c.fillStyle = glow; circle(c, b.x, b.y, R * 2.5, null); c.fillStyle = glow; c.beginPath(); c.arc(b.x, b.y, R * 2.5, 0, tau); c.fill();
      const ballFill = c.createRadialGradient(b.x - 4, b.y - 5, 1, b.x, b.y, R);
      ballFill.addColorStop(0, "#fffde7"); ballFill.addColorStop(.45, "#ffe56e"); ballFill.addColorStop(1, "#f29324");
      circle(c, b.x, b.y, R, ballFill, "rgba(255,255,255,.85)", 1.6);
      c.strokeStyle = "rgba(150,76,13,.5)"; c.lineWidth = 1.4;
      c.beginPath(); c.arc(b.x - 3, b.y - 1, 8, -.7, 1.3); c.stroke();
      // Hit flash and serve ring.
      if (state.hitFlash > 0) {
        c.globalAlpha = state.hitFlash * 5;
        circle(c, b.x, b.y, R + 16 + (0.16 - state.hitFlash) * 70, null, state.lastHit === 0 ? "#ffb685" : "#8becff", 3);
        c.globalAlpha = 1;
      }
      if (state.phase === "serve") {
        const p = state.paddles[state.server];
        c.globalAlpha = .55 + .3 * Math.sin(state.clock * 8);
        c.strokeStyle = "#ffe57a"; c.lineWidth = 3; c.setLineDash([8, 8]);
        rr(c, (state.server === 0 ? LEFT - 38 : RIGHT - 22), p.y - PH - 16, 60, PH * 2 + 32, 20); c.stroke();
        c.setLineDash([]); c.globalAlpha = 1;
      }
      // Sparks.
      for (const p of state.particles) {
        c.globalAlpha = clamp(p.life * 5, 0, 1);
        circle(c, p.x, p.y, p.r, p.color);
      }
      c.globalAlpha = 1;
    }
    c.restore();
    // Upright caption pill.
    if (state && state.phase !== "over" && (state.caption || state.phase === "serve")) {
      const text = state.caption || (state.server === 0 ? "P1 to serve" : (state.solo ? "CPU to serve" : "P2 to serve"));
      if (!state.caption || state.captionTime > 0) {
        c.font = "800 14px system-ui,sans-serif";
        const tw = Math.min(a.w - 24, c.measureText(text).width + 34);
        const y = 24;
        rr(c, a.w / 2 - tw / 2, y - 15, tw, 30, 15); c.fillStyle = "rgba(5,12,28,.88)"; c.fill();
        c.strokeStyle = "rgba(255,222,125,.5)"; c.lineWidth = 1.5; c.stroke();
        c.fillStyle = "#fff2c6"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, a.w / 2, y + 1, tw - 14);
      }
    }
  }
  function snapshot() {
    if (!state) return null;
    return {
      solo: state.solo, diff: state.diff, mode: state.solo ? "solo" : "local", phase: state.phase, scores: [...state.scores],
      serveWait: state.serveWait, server: state.server, winner: state.winner, rally: state.rally,
      ball: { x: state.ball.x, y: state.ball.y, vx: state.ball.vx, vy: state.ball.vy, spin: state.ball.spin },
      paddles: state.paddles.map(p => ({ x: p.x, y: p.y, vy: p.vy, target: p.target, pointer: p.pointer })),
      records: JSON.parse(JSON.stringify(records)), musicOn, view: { ...view }
    };
  }
  a.run({ help, menu, start, update, draw, resize: layout, resume: layout, down, move, up, clear, key, snapshot });
})();
