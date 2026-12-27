// Gravity Switch. A side-view physics platformer about turning gravity upside
// down. Coordinates use a 960 x 540 station map; everything is drawn locally.
(() => {
  "use strict";
  const a = createArcade("gravity-switch", "Gravity Switch");
  const c = a.ctx;
  const W = 960, H = 540, PH = 30, PW = 26, STEP = 1 / 120;
  const GRAVITY = 1380, JUMP = 448, SPEED = 236, MAX_FALL = 760;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));
  const floorHazard = (x, w) => [x, 510, w, 30];
  const ceilHazard = (x, w) => [x, 0, w, 30];

  // [name, par seconds, exit, platforms [x, y, w], hazards, shards, checkpoints]
  const levels = [
    { name: "First Flip", par: 14, start: [64, 525], exit: [900, 510],
      platforms: [[170, 330, 80], [835, 140, 70]], hazards: [],
      shards: [[260, 525], [520, 15], [760, 525]], checkpoints: [] },
    { name: "Low Ceiling", par: 16, start: [64, 525], exit: [900, 510],
      platforms: [[260, 380, 140], [520, 250, 160], [730, 390, 130]],
      hazards: [floorHazard(330, 60), floorHazard(690, 70)],
      shards: [[160, 525], [330, 365], [520, 15]], checkpoints: [] },
    { name: "Spikes and Signs", par: 18, start: [64, 525], exit: [900, 510],
      platforms: [[420, 320, 140]],
      hazards: [floorHazard(280, 90), floorHazard(610, 110), ceilHazard(450, 90)],
      shards: [[180, 525], [350, 15], [490, 305]], checkpoints: [] },
    { name: "Lift Off", par: 18, start: [64, 525], exit: [900, 30],
      platforms: [[330, 400, 100], [560, 250, 110]],
      hazards: [floorHazard(250, 80), floorHazard(520, 120), floorHazard(760, 90), ceilHazard(410, 80), ceilHazard(640, 60)],
      shards: [[170, 525], [330, 15], [615, 235]], checkpoints: [] },
    { name: "Split Decision", par: 20, start: [64, 525], exit: [900, 510],
      platforms: [[330, 300, 100], [660, 300, 110]],
      hazards: [floorHazard(230, 70), floorHazard(430, 120), floorHazard(560, 70), ceilHazard(160, 60)],
      shards: [[285, 15], [390, 525], [545, 15]], checkpoints: [[700, 285]] },
    { name: "Pipeline", par: 21, start: [64, 525], exit: [900, 30],
      platforms: [[240, 340, 100], [460, 220, 100], [700, 340, 100]],
      hazards: [floorHazard(180, 80), floorHazard(400, 70), floorHazard(610, 100), floorHazard(820, 80), ceilHazard(300, 90), ceilHazard(520, 80), ceilHazard(740, 80)],
      shards: [[150, 525], [510, 205], [660, 15]], checkpoints: [[560, 525]] },
    { name: "Checkpoint Run", par: 23, start: [64, 525], exit: [900, 510],
      platforms: [[300, 330, 110], [560, 240, 120], [760, 350, 120]],
      hazards: [floorHazard(210, 90), floorHazard(360, 80), floorHazard(610, 110), floorHazard(800, 50), ceilHazard(280, 110), ceilHazard(500, 80), ceilHazard(720, 100)],
      shards: [[140, 525], [620, 225], [860, 15]], checkpoints: [[470, 525], [650, 15]] },
    { name: "Magnet Maze", par: 24, start: [64, 525], exit: [900, 510],
      platforms: [[260, 360, 130], [520, 230, 130], [740, 380, 120]],
      hazards: [floorHazard(200, 80), floorHazard(440, 100), floorHazard(680, 100), ceilHazard(160, 60), ceilHazard(350, 90), ceilHazard(560, 100), ceilHazard(770, 70)],
      shards: [[160, 525], [585, 215], [810, 525]], checkpoints: [[400, 525], [700, 15]] },
    { name: "Pinball Gallery", par: 25, start: [64, 525], exit: [900, 510],
      platforms: [[260, 360, 100], [470, 260, 100], [670, 360, 100]],
      hazards: [floorHazard(160, 70), floorHazard(340, 80), floorHazard(550, 90), floorHazard(760, 80), ceilHazard(240, 90), ceilHazard(440, 90), ceilHazard(640, 110), ceilHazard(840, 60)],
      shards: [[120, 525], [520, 245], [870, 525]], checkpoints: [[450, 525], [790, 15]] },
    { name: "Inverter", par: 26, start: [64, 525], exit: [925, 510],
      platforms: [[300, 360, 100], [450, 240, 110], [650, 340, 110]],
      hazards: [floorHazard(140, 60), floorHazard(280, 70), floorHazard(450, 90), floorHazard(620, 100), floorHazard(800, 80), ceilHazard(200, 70), ceilHazard(360, 80), ceilHazard(550, 80), ceilHazard(720, 90), ceilHazard(880, 60)],
      shards: [[100, 525], [490, 225], [840, 15]], checkpoints: [[750, 525]] },
    { name: "High Voltage", par: 28, start: [64, 525], exit: [900, 510],
      platforms: [[220, 370, 100], [390, 250, 100], [590, 350, 110]],
      hazards: [floorHazard(130, 70), floorHazard(270, 60), floorHazard(420, 80), floorHazard(580, 90), floorHazard(750, 80), ceilHazard(190, 70), ceilHazard(350, 80), ceilHazard(520, 80), ceilHazard(680, 80), ceilHazard(830, 70)],
      shards: [[100, 525], [440, 235], [870, 525]], checkpoints: [[710, 525], [790, 15]] },
    { name: "Zero Gravity Finale", par: 30, start: [64, 525], exit: [900, 30],
      platforms: [[230, 350, 100], [430, 250, 110], [620, 340, 110], [800, 220, 90]],
      hazards: [floorHazard(140, 60), floorHazard(260, 70), floorHazard(400, 90), floorHazard(560, 90), floorHazard(710, 80), floorHazard(850, 60), ceilHazard(190, 60), ceilHazard(330, 80), ceilHazard(480, 80), ceilHazard(630, 90), ceilHazard(780, 70)],
      shards: [[100, 525], [485, 235], [880, 15]], checkpoints: [[520, 525], [750, 15]] }
  ];

  function loadProgress() {
    const raw = a.read("records", null);
    const records = Array.from({ length: levels.length }, () => null);
    if (Array.isArray(raw)) {
      for (let i = 0; i < levels.length; i++) {
        const item = raw[i];
        if (!item || typeof item !== "object") continue;
        const stars = clamp(Math.floor(Number(item.stars) || 0), 0, 3);
        const time = Number(item.time);
        const shards = clamp(Math.floor(Number(item.shards) || 0), 0, 3);
        if (stars > 0 && Number.isFinite(time) && time > 0) records[i] = { stars, time: Math.min(9999, time), shards };
      }
    }
    let unlocked = 1;
    for (let i = 0; i < levels.length; i++) {
      if (!records[i]) break;
      unlocked = Math.min(levels.length, i + 2);
    }
    return { records, unlocked };
  }
  let saved = loadProgress();
  let records = saved.records, unlocked = saved.unlocked;
  let levelIndex = clamp(Math.floor(Number(a.read("currentLevel", 0)) || 0), 0, unlocked - 1);
  let mode = "menu";
  let level, platforms = [], hazards = [], shards = [], checkpoints = [];
  let player, respawn, runTime = 0, respawns = 0, finishDelay = 0, complete = false;
  let acc = 0, flipCooldown = 0, invuln = 0, hurtFlash = 0, banner = "", bannerTime = 0, shake = 0;
  let particles = [], nowClock = 0, sent = new Set();
  let musicOn = a.read("musicOn", true) !== false;
  let musicClock = 0, musicStep = 0;
  const melody = [220, 329.63, 392, 440, 329.63, 523.25, 493.88, 392, 261.63, 329.63, 440, 392, 293.66, 440, 587.33, 493.88];
  const bass = [110, 110, 146.83, 110, 98, 98, 130.81, 110];
  const view = { ox: 0, oy: 0, scale: 1, side: false };
  const pad = typeof document !== "undefined" ? document.getElementById("tools") : null;
  const held = { left: false, right: false };
  const buttons = a.touch ? a.controls([["Left", () => {}], ["Right", () => {}], ["Jump", () => {}], ["Flip", () => {}]]) : [];
  const help = "Move with Left and Right. Jump with Space, Up or W. Flip gravity with Shift or G. Touch players use the buttons. Collect three energy shards and reach the exit portal.";

  function bindHold(button, on) {
    button.addEventListener("touchstart", e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    button.addEventListener("contextmenu", e => e.preventDefault());
    const set = value => { on(value); };
    button.addEventListener("pointerdown", e => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      try { button.setPointerCapture(e.pointerId); } catch { /* Optional capture. */ }
      set(true);
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) button.addEventListener(name, () => set(false));
    button.addEventListener("click", e => { if (e.detail === 0) { set(true); setTimeout(() => set(false), 170); } });
  }
  function bindPress(button, action) {
    button.addEventListener("touchstart", e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    button.addEventListener("contextmenu", e => e.preventDefault());
    button.addEventListener("pointerdown", e => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      action();
    });
    button.addEventListener("click", e => { if (e.detail === 0) action(); });
  }
  if (buttons.length === 4) {
    bindHold(buttons[0], on => { held.left = on; });
    bindHold(buttons[1], on => { held.right = on; });
    bindPress(buttons[2], () => requestJump());
    bindPress(buttons[3], () => requestFlip());
    buttons[0].setAttribute("aria-label", "Move left");
    buttons[1].setAttribute("aria-label", "Move right");
    buttons[2].setAttribute("aria-label", "Jump");
    buttons[3].setAttribute("aria-label", "Flip gravity");
  }

  function layout() {
    const side = a.touch && a.playing && a.w > a.h * 1.18;
    view.side = side;
    if (pad) pad.classList.toggle("side", side);
    const availW = side ? Math.max(120, a.w - 122) : a.w;
    const availH = a.touch && a.playing && !side ? Math.max(120, a.h - 76) : a.h;
    view.scale = Math.max(.1, Math.min(availW / W, availH / H));
    view.ox = (availW - W * view.scale) / 2;
    view.oy = (availH - H * view.scale) / 2;
  }
  function loadLevel(index) {
    levelIndex = clamp(index, 0, levels.length - 1);
    level = levels[levelIndex];
    platforms = level.platforms.map(([x, y, w]) => ({ x, y, w, h: 18 }));
    hazards = level.hazards.map(([x, y, w, h]) => ({ x, y, w, h }));
    shards = level.shards.map(([x, y], i) => ({ x, y, got: false, phase: i * 2.1 }));
    checkpoints = (level.checkpoints || []).map(([x, y]) => ({ x, y, active: false }));
    const [sx, sy] = level.start;
    respawn = { x: sx, y: sy, gravity: 1 };
    player = { x: sx, y: sy, vx: 0, vy: 0, gravity: 1, grounded: true, visAngle: 0 };
    runTime = 0; respawns = 0; finishDelay = 0; complete = false;
    acc = 0; flipCooldown = 0; invuln = 0; hurtFlash = 0; shake = 0;
    banner = a.touch ? "Hold Left or Right. Tap Jump or Flip." : "Move: A/D or arrows  ·  Jump: Space  ·  Flip: Shift or G";
    bannerTime = 2.4;
    particles = [];
    musicClock = 0; musicStep = 0;
  }
  function saveProgress() { a.save("records", records); a.save("unlocked", unlocked); }

  function addBurst(x, y, color, count = 8, speed = 150) {
    const amount = Math.round(count * (a.particleRate ?? 1));
    for (let i = 0; i < amount; i++) {
      const ang = (Math.PI * 2 * i) / Math.max(1, amount) + (i % 3) * .3;
      const vel = speed * (.4 + (i % 5) * .14);
      particles.push({ x, y, vx: Math.cos(ang) * vel, vy: Math.sin(ang) * vel, life: .45, max: .45, color, size: 2 + (i % 3) });
    }
    if (particles.length > 150) particles.splice(0, particles.length - 150);
  }
  function requestJump() {
    if (mode !== "playing" || complete) return;
    if (player.grounded) jump();
    else {
      // A short buffer makes tapping just before landing feel responsive.
      player.jumpBuffer = .12;
    }
  }
  function jump() {
    player.vy = -player.gravity * JUMP;
    player.grounded = false;
    player.jumpBuffer = 0;
    player.coyote = 0;
    a.tone(360 + (player.gravity < 0 ? 120 : 0), .12, "triangle", .1, 620);
    addBurst(player.x, player.y + player.gravity * 12, player.gravity > 0 ? "#8df9ff" : "#ffbf68", 5, 95);
  }
  function requestFlip() {
    if (mode !== "playing" || complete || flipCooldown > 0) return;
    player.gravity *= -1;
    player.grounded = false;
    player.vy = player.gravity * 160;
    player.jumpBuffer = 0;
    flipCooldown = .22;
    a.tone(player.gravity > 0 ? 440 : 660, .2, "sine", .11, player.gravity > 0 ? 230 : 880);
    addBurst(player.x, player.y, player.gravity > 0 ? "#ff9f5c" : "#76e9ff", 12, 170);
  }

  function stepPhysics(dt) {
    const p = player;
    flipCooldown = Math.max(0, flipCooldown - dt);
    invuln = Math.max(0, invuln - dt);
    if (p.jumpBuffer > 0) p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
    if (p.coyote > 0) p.coyote = Math.max(0, p.coyote - dt);
    const left = held.left || a.keys.has("ArrowLeft") || a.keys.has("KeyA");
    const right = held.right || a.keys.has("ArrowRight") || a.keys.has("KeyD");
    const dir = Number(right) - Number(left);
    const target = dir * SPEED;
    const accel = (p.grounded ? 2300 : 1500) * dt;
    p.vx += clamp(target - p.vx, -accel, accel);
    if (!dir && Math.abs(p.vx) < 3) p.vx = 0;
    if (p.jumpBuffer > 0 && (p.grounded || p.coyote > 0)) jump();
    p.vy += p.gravity * GRAVITY * dt;
    p.vy = clamp(p.vy, -MAX_FALL, MAX_FALL);
    const prevY = p.y;
    p.x = clamp(p.x + p.vx * dt, PW / 2 + 2, W - PW / 2 - 2);
    p.y += p.vy * dt;
    const wasGrounded = p.grounded;
    p.grounded = false;
    const halfW = PW / 2, halfH = PH / 2;
    if (p.gravity > 0) {
      if (p.vy >= 0) {
        let land = null;
        const prevBottom = prevY + halfH;
        for (const pl of platforms) {
          if (p.x + halfW < pl.x || p.x - halfW > pl.x + pl.w) continue;
          if (prevBottom <= pl.y + .75 && p.y + halfH >= pl.y) {
            if (land === null || pl.y < land) land = pl.y;
          }
        }
        if (p.y + halfH >= H && (land === null || H < land)) land = H;
        if (land !== null) { p.y = land - halfH; p.vy = 0; p.grounded = true; }
      }
    } else {
      if (p.vy <= 0) {
        let land = null;
        const prevTop = prevY - halfH;
        for (const pl of platforms) {
          if (p.x + halfW < pl.x || p.x - halfW > pl.x + pl.w) continue;
          const bottom = pl.y + pl.h;
          if (prevTop >= bottom - .75 && p.y - halfH <= bottom) {
            if (land === null || bottom > land) land = bottom;
          }
        }
        if (p.y - halfH <= 0 && (land === null || 0 > land)) land = 0;
        if (land !== null) { p.y = land + halfH; p.vy = 0; p.grounded = true; }
      }
    }
    if (p.grounded) p.coyote = .09;
    else if (wasGrounded && p.coyote <= 0) p.coyote = .09;

    // Shards and checkpoints use the player's centre.
    for (const s of shards) {
      if (!s.got && Math.hypot(p.x - s.x, p.y - s.y) < 25) {
        s.got = true;
        a.tone(660 + shards.filter(q => q.got).length * 110, .18, "sine", .11, 990);
        addBurst(s.x, s.y, "#ffe787", 12, 150);
        a.announce(shards.filter(q => q.got).length + " of 3 energy shards.");
      }
    }
    for (const cp of checkpoints) {
      if (!cp.active && Math.hypot(p.x - cp.x, p.y - cp.y) < 28) {
        cp.active = true;
        respawn = { x: cp.x, y: cp.y, gravity: cp.y < H / 2 ? -1 : 1 };
        a.tone(520, .13, "triangle", .085, 700);
        addBurst(cp.x, cp.y, "#7dfbd2", 8, 110);
        banner = "Checkpoint saved"; bannerTime = 1.2;
      }
    }
    if (invuln <= 0) {
      for (const hz of hazards) {
        if (p.x + halfW > hz.x && p.x - halfW < hz.x + hz.w && p.y + halfH > hz.y && p.y - halfH < hz.y + hz.h) {
          hurt();
          break;
        }
      }
    }
    if (mode === "playing" && !complete && Math.hypot(p.x - level.exit[0], p.y - level.exit[1]) < 35) {
      complete = true;
      finishDelay = .52;
      acc = 0;
      a.tone(523.25, .16, "sine", .12);
      a.tone(659.25, .2, "sine", .12, 659.25, .1);
      a.tone(783.99, .28, "sine", .12, 783.99, .2);
      addBurst(level.exit[0], level.exit[1], "#9dffd9", 20, 220);
      banner = "Portal reached!"; bannerTime = 1.2;
    }
  }
  function hurt() {
    if (invuln > 0 || complete) return;
    respawns += 1;
    player.x = respawn.x; player.y = respawn.y; player.vx = 0; player.vy = 0;
    player.gravity = respawn.gravity; player.grounded = true;
    invuln = .85; hurtFlash = 1; shake = .35;
    addBurst(respawn.x, respawn.y, "#ff7a6b", 14, 180);
    a.tone(190, .24, "sawtooth", .09, 70);
    banner = "Zapped! Back to the last checkpoint"; bannerTime = 1.4;
    a.announce(banner);
  }
  function finish() {
    if (mode !== "playing") return;
    const totalShards = shards.filter(s => s.got).length;
    const stars = 1 + (totalShards === 3 ? 1 : 0) + (runTime <= level.par ? 1 : 0);
    const old = records[levelIndex];
    let best = false;
    if (!old || stars > old.stars || (stars === old.stars && runTime < old.time)) {
      records[levelIndex] = { stars, time: Math.min(9999, runTime), shards: totalShards };
      best = true;
    }
    unlocked = Math.max(unlocked, Math.min(levels.length, levelIndex + 2));
    saveProgress();
    const next = Math.min(levels.length - 1, levelIndex + 1);
    a.save("currentLevel", next);
    if (!sent.has("gravity-switch-flip")) {
      sent.add("gravity-switch-flip");
      a.postAchievement("gravity-switch-flip");
    }
    mode = "result";
    const info = `${"★".repeat(stars)}${"☆".repeat(3 - stars)}  ·  ${runTime.toFixed(2)} s  ·  ${totalShards}/3 shards` +
      (best ? "  ·  New personal best!" : "") + `  ·  Par ${level.par} s.`;
    const actions = [["Level select", levelSelect], ["Menu", menu]];
    if (levelIndex < levels.length - 1) actions.unshift(["Next level", () => start(levelIndex + 1)]);
    actions.unshift([levelIndex < levels.length - 1 ? "Replay level" : "Play again", () => start(levelIndex)]);
    a.show(levelIndex === levels.length - 1 ? "Station complete!" : "Level complete!", `Level ${levelIndex + 1}/12  ·  ${level.name}`, info, actions, "result");
  }

  function tickMusic(dt) {
    if (!musicOn) return;
    musicClock -= dt;
    if (musicClock > 0) return;
    musicClock += .24;
    const note = melody[musicStep % melody.length];
    if (note) a.tone(note, .2, "triangle", .026, note);
    if (musicStep % 2 === 0) {
      const low = bass[Math.floor(musicStep / 2) % bass.length];
      a.tone(low, .34, "sine", .034, low);
    }
    if (musicStep % 4 === 2) a.tone(note * 2, .08, "sine", .012, note * 2, .12);
    musicStep += 1;
  }
  function updateHud() {
    if (!level) return;
    const got = shards.filter(s => s.got).length;
    a.stats(`${levelIndex + 1}/12 ${level.name}`, `${got}/3 shards`, `${runTime.toFixed(1)} s`);
  }
  function update(dt) {
    dt = clamp(Number(dt) || 0, 0, .05);
    nowClock += dt;
    for (const q of particles) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 160 * dt; q.vx *= Math.exp(-1.5 * dt); }
    particles = particles.filter(q => q.life > 0);
    hurtFlash = Math.max(0, hurtFlash - dt * 2.6);
    shake = Math.max(0, shake - dt);
    if (mode !== "playing") {
      player.visAngle = lerp(player.visAngle, player.gravity > 0 ? 0 : Math.PI, 12, dt);
      return;
    }
    bannerTime = Math.max(0, bannerTime - dt);
    player.visAngle = lerp(player.visAngle, player.gravity > 0 ? 0 : Math.PI, 16, dt);
    if (complete) {
      finishDelay -= dt;
      if (finishDelay <= 0) finish();
      updateHud();
      return;
    }
    runTime += dt;
    tickMusic(dt);
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard++ < 12 && !complete && mode === "playing") {
      stepPhysics(STEP);
      acc -= STEP;
    }
    if (acc > STEP) acc = 0;
    updateHud();
  }

  // ---------- Drawing ----------
  const stars = Array.from({ length: 86 }, (_, i) => ({
    x: (i * 197.3 + 43) % W, y: (i * 83.7 + 17) % (H - 60) + 24,
    r: .7 + (i % 4) * .45, a: .25 + (i % 5) * .11, p: i * 1.37
  }));
  function roundRect(x, y, w, h, r, fill, stroke, line = 1.5) {
    c.beginPath(); c.roundRect(x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
  }
  function drawPlatform(pl) {
    const grad = c.createLinearGradient(0, pl.y, 0, pl.y + pl.h);
    grad.addColorStop(0, "#2e4a72"); grad.addColorStop(.24, "#203455"); grad.addColorStop(1, "#111c35");
    roundRect(pl.x, pl.y, pl.w, pl.h, 5, grad, "#7be8ff66", 1.5);
    c.fillStyle = "#8cf4ff"; c.fillRect(pl.x + 7, pl.y, pl.w - 14, 2.5);
    c.fillStyle = "#ffa75e"; c.fillRect(pl.x + 7, pl.y + pl.h - 2.5, pl.w - 14, 2.5);
    for (let x = pl.x + 12; x < pl.x + pl.w - 8; x += 24) {
      c.fillStyle = "#0d1730"; c.beginPath(); c.arc(x, pl.y + pl.h / 2, 2.2, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#7fb6df99"; c.beginPath(); c.arc(x - .7, pl.y + pl.h / 2 - .7, .8, 0, Math.PI * 2); c.fill();
    }
  }
  function drawHazards(now) {
    for (const hz of hazards) {
      const ceiling = hz.y < 20;
      const count = Math.max(2, Math.floor(hz.w / 15));
      const w = hz.w / count;
      c.save();
      const glow = c.createLinearGradient(0, ceiling ? 0 : H - 38, 0, ceiling ? 38 : H);
      glow.addColorStop(ceiling ? 0 : 1, "#ff6a4a88"); glow.addColorStop(ceiling ? 1 : 0, "#ff6a4a00");
      c.fillStyle = glow; c.fillRect(hz.x, ceiling ? 0 : H - 38, hz.w, 38);
      for (let i = 0; i < count; i++) {
        const x = hz.x + i * w;
        c.beginPath();
        if (ceiling) { c.moveTo(x, 0); c.lineTo(x + w / 2, hz.y + hz.h - 2); c.lineTo(x + w, 0); }
        else { c.moveTo(x, H); c.lineTo(x + w / 2, hz.y + 2); c.lineTo(x + w, H); }
        c.closePath();
        const g = c.createLinearGradient(x, ceiling ? hz.h : hz.y, x, ceiling ? 0 : H);
        g.addColorStop(0, "#ffe18b"); g.addColorStop(.45, "#ff8555"); g.addColorStop(1, "#a82042");
        c.fillStyle = g; c.fill();
        c.strokeStyle = "#ffd2a280"; c.lineWidth = 1; c.stroke();
      }
      c.globalAlpha = .35 + .18 * Math.sin(now * 5 + hz.x);
      c.fillStyle = "#ff7b57"; c.fillRect(hz.x + 2, ceiling ? hz.y + 2 : hz.y + 6, hz.w - 4, 2);
      c.restore();
    }
  }
  function drawShard(s, now) {
    if (s.got) return;
    const bob = Math.sin(now * 2.6 + s.phase) * 4;
    const spin = Math.sin(now * 1.9 + s.phase);
    c.save();
    c.translate(s.x, s.y + bob);
    c.globalAlpha = .22 + .08 * Math.sin(now * 4 + s.phase);
    c.fillStyle = "#ffe57a"; c.beginPath(); c.arc(0, 0, 27, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
    c.rotate(spin * .35);
    c.beginPath(); c.moveTo(0, -16); c.lineTo(11, 0); c.lineTo(0, 16); c.lineTo(-11, 0); c.closePath();
    const g = c.createLinearGradient(-10, -16, 10, 16);
    g.addColorStop(0, "#fffbd6"); g.addColorStop(.45, "#ffd35d"); g.addColorStop(1, "#ff9146");
    c.fillStyle = g; c.fill();
    c.strokeStyle = "#fff8cb"; c.lineWidth = 1.4; c.stroke();
    c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 12); c.moveTo(-7, 0); c.lineTo(7, 0);
    c.strokeStyle = "#fffbe788"; c.lineWidth = 1; c.stroke();
    c.restore();
  }
  function drawExit(now) {
    const [ex, ey] = level.exit;
    const pulse = .5 + .5 * Math.sin(now * 3.4);
    c.save();
    c.translate(ex, ey);
    c.globalAlpha = .16 + pulse * .1; c.fillStyle = "#83ffdf";
    c.beginPath(); c.arc(0, 0, 48 + pulse * 8, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
    c.lineWidth = 5; c.strokeStyle = "#1b6c78"; c.beginPath(); c.arc(0, 0, 29, 0, Math.PI * 2); c.stroke();
    const ring = c.createLinearGradient(-29, -29, 29, 29);
    ring.addColorStop(0, "#a5fff0"); ring.addColorStop(.5, "#45dcff"); ring.addColorStop(1, "#9c7dff");
    c.strokeStyle = ring; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 29, 0, Math.PI * 2); c.stroke();
    c.save(); c.rotate(now * 1.6);
    c.setLineDash([10, 9]); c.strokeStyle = "#dcfff8"; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, 19, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    c.restore();
    const portal = c.createRadialGradient(0, 0, 1, 0, 0, 17);
    portal.addColorStop(0, "#ecfff9"); portal.addColorStop(.45, "#4fe4e1"); portal.addColorStop(1, "#153a66");
    c.fillStyle = portal; c.beginPath(); c.arc(0, 0, 17, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#ffffffcc"; c.lineWidth = 2.2; c.beginPath();
    c.moveTo(-8, 0); c.lineTo(0, -7); c.lineTo(8, 0); c.moveTo(-8, 5); c.lineTo(0, 12); c.lineTo(8, 5); c.stroke();
    c.restore();
  }
  function drawRobot(p, now) {
    if (invuln > 0 && Math.floor(now * 18) % 2 === 0) return;
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.visAngle);
    if (p.grounded) { c.globalAlpha = .45; c.fillStyle = "#0a1026"; c.beginPath(); c.ellipse(0, 16, 17, 4, 0, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1; }
    // Little boot thrusters / feet.
    roundRect(-10, 11, 8, 6, 2.5, "#ff9d57", "#ffd0a0", 1);
    roundRect(2, 11, 8, 6, 2.5, "#ff9d57", "#ffd0a0", 1);
    // Antenna and ear bolts.
    c.strokeStyle = "#bdf7ff"; c.lineWidth = 2; c.beginPath(); c.moveTo(7, -14); c.lineTo(11, -22); c.stroke();
    c.fillStyle = "#ffe26a"; c.beginPath(); c.arc(11, -23, 3, 0, Math.PI * 2); c.fill();
    // Body shell.
    const body = c.createLinearGradient(-14, -16, 15, 16);
    body.addColorStop(0, "#f6fbff"); body.addColorStop(.45, "#b9e8f6"); body.addColorStop(1, "#5d91bf");
    roundRect(-13, -15, 26, 29, 8, body, "#1e416c", 2);
    roundRect(-10, -11, 8, 7, 2.5, "#5ec9e8", "#173a5d", 1);
    // Visor faces the direction of travel.
    roundRect(-1, -8, 11, 9, 3.5, "#10213f", "#fff3c84d", 1.2);
    c.fillStyle = "#ffd15c"; c.beginPath(); c.arc(4.5, -3.5, 2.6, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#fff5c8"; c.beginPath(); c.arc(5.3, -4.3, 1, 0, Math.PI * 2); c.fill();
    // Chest core and vents.
    c.fillStyle = p.gravity > 0 ? "#53e6d2" : "#ffb45e";
    c.beginPath(); c.arc(-4, 7, 3.3, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#3e6d95"; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(3, 5); c.lineTo(8, 5); c.moveTo(3, 8); c.lineTo(7, 8); c.stroke();
    // Gravity chip arrow on the forehead points the way gravity pulls.
    c.fillStyle = "#1c395c"; c.beginPath(); c.moveTo(5, -12.5); c.lineTo(8.5, -9.5); c.lineTo(1.5, -9.5); c.closePath(); c.fill();
    c.restore();
  }
  function draw(now) {
    now = now || nowClock;
    c.save();
    // Space behind the station, visible around letterboxed views.
    const space = c.createLinearGradient(0, 0, 0, a.h);
    space.addColorStop(0, "#05081b"); space.addColorStop(1, "#0c1230");
    c.fillStyle = space; c.fillRect(0, 0, a.w, a.h);
    for (let i = 0; i < 46; i++) {
      const x = (i * 151.7 + 23) % Math.max(1, a.w), y = (i * 79.3 + 11) % Math.max(1, a.h);
      c.globalAlpha = .2 + .25 * Math.sin(now * .9 + i);
      c.fillStyle = i % 3 ? "#bcd7ff" : "#ffe7b0"; c.fillRect(x, y, 1.4, 1.4);
    }
    c.globalAlpha = 1;
    const sh = shake > 0 ? Math.sin(now * 70) * shake * 10 : 0;
    c.translate(view.ox + sh, view.oy);
    c.scale(view.scale, view.scale);
    c.beginPath(); c.rect(0, 0, W, H); c.clip();
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#101736"); sky.addColorStop(.48, "#18254a"); sky.addColorStop(1, "#0e1530");
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    const neb1 = c.createRadialGradient(210, 180, 0, 210, 180, 330);
    neb1.addColorStop(0, "#3f7ad433"); neb1.addColorStop(1, "#3f7ad400");
    c.fillStyle = neb1; c.fillRect(0, 0, W, H);
    const neb2 = c.createRadialGradient(760, 340, 0, 760, 340, 320);
    neb2.addColorStop(0, "#a95bdc2e"); neb2.addColorStop(1, "#a95bdc00");
    c.fillStyle = neb2; c.fillRect(0, 0, W, H);
    for (const s of stars) {
      c.globalAlpha = s.a * (.7 + .3 * Math.sin(now * 1.4 + s.p));
      c.fillStyle = s.p > 5 ? "#d7e8ff" : "#ffe9c4";
      c.beginPath(); c.arc(s.x, s.y, s.r, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    // Faint gravity arrows in the background.
    c.save(); c.globalAlpha = .055; c.strokeStyle = "#d4ebff"; c.lineWidth = 3;
    for (let x = 150; x < W; x += 210) {
      c.beginPath(); c.moveTo(x, 220); c.lineTo(x, 320); c.moveTo(x - 10, 308); c.lineTo(x, 322); c.lineTo(x + 10, 308); c.stroke();
    }
    c.restore();
    // Ceiling and floor panels.
    const top = c.createLinearGradient(0, 0, 0, 24);
    top.addColorStop(0, "#334b70"); top.addColorStop(.3, "#1c2c4a"); top.addColorStop(1, "#0a1124");
    c.fillStyle = top; c.fillRect(0, 0, W, 20);
    c.fillStyle = "#ffad6377"; c.fillRect(0, 18.5, W, 2);
    const bottom = c.createLinearGradient(0, H - 26, 0, H);
    bottom.addColorStop(0, "#0a1124"); bottom.addColorStop(.65, "#1c2c4a"); bottom.addColorStop(1, "#334b70");
    c.fillStyle = bottom; c.fillRect(0, H - 20, W, 20);
    c.fillStyle = "#83ecff88"; c.fillRect(0, H - 20.5, W, 2);
    for (let x = 30; x < W; x += 62) {
      c.fillStyle = "#0a1228"; c.fillRect(x, 5, 2, 9); c.fillRect(x + 12, H - 14, 2, 9);
    }
    for (const pl of platforms) drawPlatform(pl);
    drawHazards(now);
    // Station windows in the background.
    for (const [wx, wy, ww, wh] of [[110, 92, 150, 40], [410, 150, 110, 34], [740, 84, 140, 42]]) {
      roundRect(wx, wy, ww, wh, 12, "#0a1430cc", "#8ab8dd33", 2);
      c.fillStyle = "#72ddff1c"; for (let i = 8; i < ww - 8; i += 18) c.fillRect(wx + i, wy + 7, 2, wh - 14);
      c.fillStyle = "#c7efff26"; c.fillRect(wx + 8, wy + 7, ww - 16, 3);
    }
    for (const cp of checkpoints) {
      const active = cp.active;
      c.save(); c.translate(cp.x, cp.y);
      c.globalAlpha = active ? .28 : .12 + .08 * Math.sin(now * 3);
      c.fillStyle = active ? "#79ffd2" : "#8cb6d7"; c.beginPath(); c.arc(0, 0, 25, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1; c.strokeStyle = active ? "#9bffe1" : "#7d98b9"; c.lineWidth = 2.4;
      c.setLineDash(active ? [] : [5, 5]); c.beginPath(); c.arc(0, 0, 19, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      c.fillStyle = active ? "#d9fff3" : "#7792b0";
      c.beginPath(); c.moveTo(-4, 8); c.lineTo(-4, -8); c.lineTo(8, -3); c.lineTo(-4, 2); c.closePath(); c.fill();
      c.restore();
    }
    drawExit(now);
    for (const s of shards) drawShard(s, now);
    for (const q of particles) {
      const k = q.life / q.max;
      c.globalAlpha = k;
      c.fillStyle = q.color; c.beginPath(); c.arc(q.x, q.y, q.size * k, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    if (player) drawRobot(player, now);
    // Physics direction marker near the HUD corner of the station.
    c.save(); c.translate(34, 62); c.globalAlpha = .78;
    roundRect(-20, -20, 40, 40, 12, "#081329cc", "#a7dcff33", 1.5);
    c.rotate(player && player.gravity < 0 ? Math.PI : 0);
    c.fillStyle = player && player.gravity < 0 ? "#ffbe6e" : "#7deeff";
    c.beginPath(); c.moveTo(0, 10); c.lineTo(-8, -2); c.lineTo(-3, -2); c.lineTo(-3, -10); c.lineTo(3, -10); c.lineTo(3, -2); c.lineTo(8, -2); c.closePath(); c.fill();
    c.restore();
    if (bannerTime > 0 && mode === "playing") {
      c.globalAlpha = clamp(bannerTime * 2.4, 0, 1);
      c.font = "800 16px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      const width = Math.min(W - 40, c.measureText(banner).width + 42);
      roundRect(W / 2 - width / 2, H - 74, width, 36, 14, "#07122cf0", "#9bdcff4d", 1.5);
      c.fillStyle = "#f2fbff"; c.fillText(banner, W / 2, H - 55);
      c.globalAlpha = 1;
    }
    if (hurtFlash > 0) {
      c.fillStyle = `rgba(255, 92, 72, ${hurtFlash * .22})`; c.fillRect(0, 0, W, H);
    }
    c.restore();
  }

  function menu() {
    mode = "menu";
    held.left = held.right = false;
    if (!level || levelIndex >= unlocked) levelIndex = clamp(levelIndex, 0, unlocked - 1);
    loadLevel(levelIndex);
    const solved = records.filter(Boolean).length;
    a.stats("Gravity Switch", `${solved}/12 cleared`, `${unlocked}/12 open`);
    a.show("Gravity Switch", "Flip the station", help, [
      [`Play level ${levelIndex + 1}`, () => start(levelIndex)],
      ["Level select", levelSelect],
      ["Music: " + (musicOn ? "On" : "Off"), () => { musicOn = !musicOn; a.save("musicOn", musicOn); musicClock = 0; menu(); }],
      ["Sound: " + (a.sound ? "On" : "Off"), () => { a.toggleSound(); menu(); }]
    ], "menu");
  }
  function levelSelect() {
    const choices = [];
    for (let n = 1; n <= levels.length; n++) {
      const rec = records[n - 1];
      const open = n <= unlocked;
      choices.push([`${n}${rec ? " ✓" : ""}`, open ? () => start(n - 1) : null,
        "level-choice" + (n === levelIndex + 1 ? " selected" : "")]);
    }
    choices.push(["Back", menu, "wide"]);
    a.show("Level select", `${records.filter(Boolean).length} of ${levels.length} cleared`, "Earn up to three stars for each portal. Snapshots of your best times and shards are kept in this browser.", choices, "levels");
  }
  function start(index = levelIndex) {
    if (!a.playing) {
      const clamped = clamp(index, 0, unlocked - 1);
      mode = "playing";
      loadLevel(clamped);
      a.save("currentLevel", levelIndex);
      a.play();
      layout();
      a.announce(`Level ${levelIndex + 1}: ${level.name}. ${a.touch ? "Use the buttons to move, jump and flip gravity." : "Move with Left and Right. Jump with Space. Flip gravity with Shift or G."}`);
      a.tone(392, .11, "triangle", .09, 587.33);
      a.tone(659.25, .16, "triangle", .08, 783.99, .08);
      return;
    }
    // Restart from the pause menu starts the current level again.
    loadLevel(levelIndex);
    mode = "playing";
    a.play();
    layout();
    a.announce(`Restarted level ${levelIndex + 1}: ${level.name}.`);
    a.tone(330, .1, "triangle", .08, 440);
  }
  function key(code) {
    if (mode !== "playing" || complete) return;
    if (code === "Space" || code === "ArrowUp" || code === "KeyW") requestJump();
    else if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyG") requestFlip();
  }
  function clear() { held.left = held.right = false; }
  function pause() { clear(); }

  function snapshot() {
    return {
      mode, levelIndex, levelName: level?.name, unlocked,
      player: player ? { x: player.x, y: player.y, vx: player.vx, vy: player.vy, gravity: player.gravity, grounded: player.grounded } : null,
      shards: shards.map(s => s.got), shardsGot: shards.filter(s => s.got).length,
      obstacles: { platforms: platforms.map(p => ({ ...p })), hazards: hazards.map(h => ({ ...h })) },
      exit: level?.exit ? [...level.exit] : null,
      time: runTime, respawns, complete, finishDelay, respawn: { ...respawn },
      checkpoints: checkpoints.map(cp => ({ ...cp })),
      records: records.map(r => r ? { ...r } : null), musicOn, view: { ...view },
      canvas: { w: a.w, h: a.h }
    };
  }
  a.run({ help, menu, start, update, draw, resize: layout, resume: layout, key, clear, pause,
    canPause: () => mode === "playing" && !complete, snapshot });
})();
