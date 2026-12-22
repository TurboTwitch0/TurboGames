/* Original action, horror and shooting games, part 2. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, hit, roundRect, text, key, add, end, win, sfx, fx, float, shake } = TGO;

  /* ============================================================
     1. FRUIT SLICE
     ============================================================ */
  TGO.def({
    id: "fruit-slice", title: "Fruit Slice", genres: ["arcade", "action"],
    modes: [
      { id: "classic", label: "Classic", desc: "Three lives. Slice fruit, avoid bombs. Combos multiply points." },
      { id: "zen", label: "Zen · 60s", desc: "No bombs and no lost lives. Practice your slash for 60 seconds." },
      { id: "rush", label: "Rush · 75s", desc: "Fast fruit, more bombs, bigger combos. Score as much as you can." }
    ],
    tutorial: [
      "Drag or swipe across fruit to slice it. A tap also cuts.",
      "Chain slices within one second to build a combo multiplier.",
      "Golden fruit is worth bonus points. Bombs end a life (or the run in Rush)."
    ],
    controls: "Drag or swipe across fruit to slice it. Do not slice bombs. Classic gives three lives; Zen and Rush are timed.",
    touch: { dpad: false, action: false },
    init(s, mode) {
      s.mode = mode || "classic";
      s.fruits = []; s.halves = []; s.trail = []; s.timer = 0.5; s.combo = 0; s.comboTimer = 0;
      s.swiping = false; s.last = null; s.bestCombo = 0; s.sliced = 0; s.bombs = 0; s.invuln = 0;
      s.lives = 3; s.timeLeft = s.mode === "zen" ? 60 : s.mode === "rush" ? 75 : 0;
      s.colors = ["#ff6b6b", "#ffb86b", "#ffe66d", "#8cff98", "#6ee7f2", "#ff8fd8"];
      s.slow = 0;
    },
    spawn(s) {
      const freq = s.mode === "rush" ? 0.68 : s.mode === "zen" ? 1.08 : 0.92;
      s.timer = Math.max(0.3, freq - (TGO.S.time * 0.011));
      const roll = Math.random();
      let kind = "fruit";
      if (s.mode !== "zen" && roll < (s.mode === "rush" ? 0.2 : 0.15)) kind = "bomb";
      else if (roll > 0.94) kind = "golden";
      const bomb = kind === "bomb";
      const r = bomb ? 27 : kind === "golden" ? 32 : rand(28, 39);
      s.fruits.push({
        x: rand(110, W - 110), y: H + 40,
        vx: rand(-100, 100) * (s.mode === "rush" ? 1.25 : 1),
        vy: rand(-880, -700) * (s.mode === "rush" ? 1.08 : 1),
        r, color: kind === "golden" ? "#ffd700" : pick(s.colors),
        rot: rand(6), spin: rand(-3, 3), bomb, golden: kind === "golden",
        dead: false, sliced: false
      });
    },
    update(s, dt) {
      s.comboTimer -= dt; if (s.comboTimer <= 0) s.combo = 0;
      s.invuln = Math.max(0, s.invuln - dt);
      if (s.timeLeft > 0) {
        s.timeLeft -= dt;
        if (s.timeLeft <= 0) {
          win(`${s.mode === "zen" ? "Zen" : "Rush"} complete — ${s.sliced} fruit, best combo ×${s.bestCombo}, score ${Math.floor(TGO.S.score)}.`);
          return;
        }
      }
      s.timer -= dt;
      if (s.timer <= 0) {
        TGO.games["fruit-slice"].spawn(s);
        if (s.mode === "rush" && Math.random() < 0.45) TGO.games["fruit-slice"].spawn(s);
        else if (Math.random() < 0.25) TGO.games["fruit-slice"].spawn(s);
      }
      for (const f of s.fruits) {
        f.vy += 980 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.spin * dt;
        if (f.y > H + 70 && !f.dead) {
          f.dead = true;
          if (!f.sliced && !f.bomb) {
            if (s.mode === "classic") {
              s.lives--; sfx("hurt"); shake(4); s.combo = 0;
              if (s.lives <= 0) { end(`Fruit slipped away — score ${Math.floor(TGO.S.score)}.`); return; }
            } else if (s.mode === "rush" && s.invuln <= 0) {
              s.combo = 0;
            } else s.combo = 0;
          }
        }
      }
      s.fruits = s.fruits.filter(f => !f.dead && f.y < H + 120);
      for (const h of s.halves) {
        h.vy += 900 * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.rot += h.spin * dt; h.life -= dt;
      }
      s.halves = s.halves.filter(h => h.life > 0 && h.y < H + 80);
      if (s.trail.length) s.trail.shift();
    },
    down(s, p) { s.swiping = true; s.last = { x: p.x, y: p.y }; s.trail.push({ x: p.x, y: p.y, life: 0.2 }); sliceAt(s, s.last); },
    move(s, p) {
      if (!s.swiping) return;
      const point = { x: p.x, y: p.y };
      if (s.last) sliceSegment(s, s.last, point);
      s.trail.push(point); if (s.trail.length > 14) s.trail.shift();
      s.last = point;
    },
    up(s) { s.swiping = false; s.last = null; },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#1a1024"); g.addColorStop(1, "#0c0914"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (const f of s.fruits) {
        c.save(); c.translate(f.x, f.y); c.rotate(f.rot);
        if (f.bomb) {
          c.fillStyle = "#1b222d"; c.beginPath(); c.arc(0, 0, f.r, 0, 7); c.fill();
          c.strokeStyle = "#ff6b6b"; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -f.r); c.quadraticCurveTo(14, -f.r - 16, 20, -f.r - 8); c.stroke();
          c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(20, -f.r - 8, 4 + Math.sin(TGO.S.time * 20) * 1.5, 0, 7); c.fill();
        } else {
          c.fillStyle = f.color; c.beginPath(); c.arc(0, 0, f.r, 0, 7); c.fill();
          c.fillStyle = "#ffffff55"; c.beginPath(); c.ellipse(-f.r * 0.32, -f.r * 0.34, f.r * 0.26, f.r * 0.16, -0.6, 0, 7); c.fill();
          c.fillStyle = "#3f9b54"; c.beginPath(); c.ellipse(f.r * 0.25, -f.r * 0.86, f.r * 0.32, f.r * 0.13, -0.5, 0, 7); c.fill();
          if (f.golden) { c.strokeStyle = "#fff8b0"; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, f.r - 5, 0, 7); c.stroke(); }
        }
        c.restore();
      }
      for (const h of s.halves) {
        c.save(); c.translate(h.x, h.y); c.rotate(h.rot); c.globalAlpha = clamp(h.life / 0.5, 0, 1);
        c.fillStyle = h.color; c.beginPath(); c.arc(0, 0, h.r, h.side === 0 ? 0 : -Math.PI / 2, h.side === 0 ? Math.PI : Math.PI / 2); c.lineTo(0, 0); c.closePath(); c.fill();
        c.fillStyle = "#fff4e0"; c.beginPath(); c.ellipse(0, 0, h.r * 0.55, h.r * 0.24, 0, 0, 7); c.fill();
        c.restore();
      }
      if (s.trail.length > 1) {
        c.strokeStyle = "#fff"; c.lineWidth = 4; c.lineCap = "round"; c.globalAlpha = 0.8; c.beginPath();
        s.trail.forEach((pt, i) => i ? c.lineTo(pt.x, pt.y) : c.moveTo(pt.x, pt.y)); c.stroke(); c.globalAlpha = 1;
      }
      if (s.mode === "classic") text(c, "♥ ".repeat(Math.max(0, s.lives)), 20, 26, 18, "#ff6b6b", "left");
      else text(c, `${Math.max(0, Math.ceil(s.timeLeft))}s`, 20, 26, 17, s.timeLeft < 10 ? "#ff6b6b" : "#d6ff64", "left");
      text(c, `Sliced ${s.sliced}`, W - 20, 26, 15, "#8fa0b8", "right");
      if (s.combo > 1) text(c, `Combo ×${s.combo}`, W / 2, 30, 24, "#ffe66d");
    }
  });
  function sliceAt(s, pt) {
    for (const f of s.fruits) {
      if (f.dead || f.sliced) continue;
      if (hit(pt.x, pt.y, 8, f.x, f.y, f.r + 4)) sliceFruit(s, f);
    }
  }
  function sliceSegment(s, a, b) {
    for (let i = 0; i <= 6; i++) sliceAt(s, { x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 });
  }
  function sliceFruit(s, f) {
    if (f.dead || f.sliced) return;
    f.sliced = true; f.dead = true;
    if (f.bomb) {
      s.bombs++;
      sfx("explode"); shake(12);
      fx(s, f.x, f.y, "#ff6b6b", 26, { max: 320 }); fx(s, f.x, f.y, "#ffe66d", 16, { max: 260 });
      float(s, "BOMB!", f.x, f.y - 30, "#ff6b6b");
      if (s.mode !== "zen") {
        s.lives--; s.combo = 0;
        if (s.lives <= 0) { end(`${s.mode === "rush" ? "Rush ended" : "Bomb!"} Final score ${Math.floor(TGO.S.score)}.`); return; }
        s.fruits = s.fruits.filter(o => o.bomb || o === f);
      }
      return;
    }
    s.sliced++;
    s.combo += 1; s.comboTimer = 0.85; s.bestCombo = Math.max(s.bestCombo, s.combo);
    const base = f.golden ? 5 : 1;
    const gain = base * (1 + Math.min(4, s.combo - 1));
    add(gain);
    sfx(f.golden ? "coin" : "score", Math.min(8, s.combo));
    fx(s, f.x, f.y, f.color, f.golden ? 18 : 11, { max: 240, gravity: 320 });
    float(s, `+${gain}`, f.x, f.y - 20, f.golden ? "#ffd700" : "#d6ff64");
    for (const side of [0, 1]) {
      s.halves.push({
        x: f.x, y: f.y, vx: rand(-170, 170), vy: rand(-180, 40), r: f.r,
        color: f.color, rot: f.rot + side * 2, spin: rand(-4, 4), side, life: 0.6
      });
    }
  }

  /* ============================================================
     2. WHACK-A-MOLE
     ============================================================ */
  TGO.def({
    id: "whack-a-mole", title: "Whack-a-Mole", genres: ["arcade", "action"],
    modes: [
      { id: "classic", label: "Classic · 30s", desc: "30 seconds. Hit moles, bonk golden moles for bonus, dodge bombs." },
      { id: "marathon", label: "Marathon · 60s", desc: "A full minute with faster moles and more of them." },
      { id: "perfection", label: "Perfection", desc: "30 seconds with three lives. Every mole that escapes costs one." }
    ],
    tutorial: [
      "Tap or click a mole while its head is up.",
      "Golden moles are worth 3 points. Bombs cost points and break your streak.",
      "Consecutive hits build a streak for bonus points."
    ],
    controls: "Click or tap a mole when it pops up. Golden moles give bonus points. Avoid bombs. Build a streak for more points.",
    touch: { dpad: false, action: false },
    holePos(i) { return { x: W / 2 + ((i % 3) - 1) * 250, y: 160 + Math.floor(i / 3) * 150 }; },
    init(s, mode) {
      s.mode = mode || "classic";
      s.moles = []; s.timer = 0.3; s.hits = 0; s.misses = 0; s.bombs = 0; s.streak = 0; s.bestStreak = 0;
      s.timeLeft = s.mode === "marathon" ? 60 : 30; s.lives = 3; s.flash = 0; s.hammer = { x: W / 2, y: H / 2, t: 0 };
    },
    down(s, p) {
      s.hammer.x = p.x; s.hammer.y = p.y; s.hammer.t = 0.18;
      let hitAny = false;
      for (const m of s.moles) {
        if (m.hit) continue;
        const pos = this.holePos(m.hole);
        if (Math.hypot(p.x - pos.x, p.y - pos.y) < 82) {
          m.hit = true; hitAny = true;
          if (m.kind === "bomb") {
            s.bombs++; s.streak = 0; add(-4);
            sfx("hurt"); shake(7);
            fx(s, pos.x, pos.y, "#ff6b6b", 16, { max: 220 });
            float(s, "-4", pos.x, pos.y - 30, "#ff6b6b");
          } else {
            const gain = (m.kind === "golden" ? 3 : 1) + (s.streak >= 5 ? 1 : 0);
            s.hits++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak);
            add(gain);
            sfx(m.kind === "golden" ? "coin" : "hit", Math.min(10, s.streak));
            fx(s, pos.x, pos.y, m.kind === "golden" ? "#ffd700" : "#d6ff64", 12, { max: 220 });
            float(s, `+${gain}`, pos.x, pos.y - 34, m.kind === "golden" ? "#ffd700" : "#d6ff64");
            if (s.streak > 0 && s.streak % 5 === 0) float(s, `Streak ×${s.streak}!`, W / 2, 96, "#ffe66d");
          }
          break;
        }
      }
      if (!hitAny) { s.streak = 0; sfx("click"); fx(s, p.x, p.y, "#8fa0b8", 4, { max: 80, lifeMax: 0.25 }); }
    },
    update(s, dt) {
      if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);
      s.hammer.t = Math.max(0, s.hammer.t - dt);
      s.timeLeft -= dt;
      if (s.timeLeft <= 0) {
        s.timeLeft = 0;
        win(`Time! ${s.hits} hits · best streak ${s.bestStreak} · score ${Math.floor(TGO.S.score)}.`);
        return;
      }
      const level = 1 + (1 - s.timeLeft / (s.mode === "marathon" ? 60 : 30)) * (s.mode === "marathon" ? 1.6 : 1);
      const maxActive = s.mode === "marathon" ? 3 : 2;
      for (const m of s.moles) {
        m.life -= dt;
        if (!m.hit && m.life <= 0) {
          m.done = true;
          if (m.kind !== "bomb") {
            s.streak = 0; s.misses++;
            if (s.mode === "perfection") {
              s.lives--; sfx("hurt");
              if (s.lives <= 0) { end(`Three moles escaped — score ${Math.floor(TGO.S.score)}.`); return; }
            }
          }
        }
      }
      s.moles = s.moles.filter(m => !m.done && m.life > 0 && !(m.hit && m.life < (m.max || 1) - 0.16));
      s.timer -= dt;
      const active = s.moles.filter(m => !m.hit).length;
      if (s.timer <= 0 && active < maxActive) {
        const free = []; for (let i = 0; i < 9; i++) if (!s.moles.some(m => m.hole === i && !m.hit)) free.push(i);
        if (free.length) {
          const roll = Math.random();
          let kind = "normal";
          if (s.mode !== "perfection" && roll < (s.mode === "marathon" ? 0.18 : 0.14)) kind = "bomb";
          else if (roll > 0.88) kind = "golden";
          const life = Math.max(0.62, (s.mode === "marathon" ? 1.0 : 1.05) - level * 0.16);
          s.moles.push({ hole: pick(free), kind, life, max: life, hit: false, done: false });
        }
        s.timer = rand(0.1, 0.3) / Math.max(0.7, level);
      }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#223a2a"); g.addColorStop(1, "#132118"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 9; i++) {
        const pos = this.holePos(i);
        c.fillStyle = "#0a140d"; c.beginPath(); c.ellipse(pos.x, pos.y + 22, 80, 36, 0, 0, 7); c.fill();
        c.strokeStyle = "#6b4b2c"; c.lineWidth = 7; c.stroke();
        for (const m of s.moles) {
          if (m.hole !== i || m.hit) continue;
          const rise = clamp(m.life * 2.2, 0, 1);
          c.save(); c.beginPath(); c.ellipse(pos.x, pos.y + 22, 78, 34, 0, 0, 7); c.clip();
          if (m.kind === "bomb") {
            const by = pos.y + 26 - rise * 30;
            c.fillStyle = "#1b222d"; c.beginPath(); c.arc(pos.x, by, 34, 0, 7); c.fill();
            c.strokeStyle = "#ff6b6b"; c.lineWidth = 4; c.beginPath(); c.moveTo(pos.x, by - 34); c.quadraticCurveTo(pos.x + 16, by - 58, pos.x + 28, by - 44); c.stroke();
            c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(pos.x + 28, by - 44, 6 + Math.sin(TGO.S.time * 20) * 2, 0, 7); c.fill();
          } else {
            c.fillStyle = m.kind === "golden" ? "#d8a91c" : "#a8774a"; c.beginPath(); c.arc(pos.x, pos.y + 26 - rise * 30, 45, Math.PI, 0); c.lineTo(pos.x + 45, pos.y + 30); c.lineTo(pos.x - 45, pos.y + 30); c.closePath(); c.fill();
            c.fillStyle = m.kind === "golden" ? "#ffe9a0" : "#ffd0aa"; c.beginPath(); c.ellipse(pos.x, pos.y - 8 - (1 - rise) * 10, 23, 18, 0, 0, 7); c.fill();
            c.fillStyle = "#0b1018"; c.beginPath(); c.arc(pos.x - 15, pos.y - 28 - (1 - rise) * 10, 5, 0, 7); c.arc(pos.x + 15, pos.y - 28 - (1 - rise) * 10, 5, 0, 7); c.fill();
            c.fillStyle = m.kind === "golden" ? "#ffd700" : "#ff8fb3"; c.beginPath(); c.arc(pos.x, pos.y - 18 - (1 - rise) * 10, 6, 0, 7); c.fill();
          }
          c.restore();
        }
      }
      if (s.flash > 0) { c.fillStyle = `rgba(255,255,255,${s.flash * 0.7})`; c.fillRect(0, 0, W, H); }
      // Hammer cursor
      c.save(); c.translate(s.hammer.x, s.hammer.y); c.rotate(s.hammer.t > 0 ? 0.6 : -0.35);
      c.strokeStyle = "#a8774a"; c.lineWidth = 7; c.beginPath(); c.moveTo(0, 8); c.lineTo(34, 62); c.stroke();
      c.fillStyle = "#c7d4e6"; roundRect(c, -34, -24, 68, 36, 9); c.fill();
      c.fillStyle = "#8fa0b8"; roundRect(c, -34, -24, 68, 9, 5); c.fill();
      c.restore();
      text(c, `Time ${Math.ceil(s.timeLeft)}s`, 22, 28, 17, s.timeLeft < 8 ? "#ff6b6b" : "#d6ff64", "left");
      text(c, `Hits ${s.hits} · Streak ${s.streak}`, W / 2, 28, 15, "#b7c6d8");
      if (s.mode === "perfection") text(c, "♥ ".repeat(Math.max(0, s.lives)), W - 22, 28, 17, "#ff6b6b", "right");
      else text(c, `Golden ${s.bombs} bombs`, W - 22, 28, 13, "#8fa0b8", "right");
    }
  });

  /* ============================================================
     3. LUNAR LANDER
     ============================================================ */
  const LANDER_MODES = {
    easy: { gravity: 30, thrust: 210, rot: 3.2, fuel: 100, padW: 170, wind: 0, maxVy: 72, maxVx: 48, maxA: 0.3, move: 0, label: "easy" },
    classic: { gravity: 48, thrust: 170, rot: 2.8, fuel: 100, padW: 132, wind: 0, maxVy: 56, maxVx: 42, maxA: 0.26, move: 0, label: "classic" },
    storm: { gravity: 62, thrust: 184, rot: 3.0, fuel: 86, padW: 104, wind: 22, maxVy: 48, maxVx: 38, maxA: 0.22, move: 150, label: "storm" }
  };
  TGO.def({
    id: "lunar-lander", title: "Lunar Lander", genres: ["arcade", "action"],
    modes: [
      { id: "easy", label: "Cadet", desc: "Low gravity, wide pad, plenty of fuel. Land three pads." },
      { id: "classic", label: "Classic", desc: "Normal gravity and one fixed pad. Land three pads gently." },
      { id: "storm", label: "Storm", desc: "Heavy gravity, wind, a moving pad and less fuel. Three pads." }
    ],
    tutorial: [
      "Left / Right rotates. Up or Space fires the thruster.",
      "Touch the pad with a slow vertical speed and an upright lander.",
      "Each soft landing refuels you. Three crashes ends the mission."
    ],
    controls: "Left / Right or A / D rotate. Up, W, or Space fires the thruster. Land softly on the glowing pad. Land three pads before three crashes.",
    touch: { dpad: true, action: " ", actionLabel: "THRUST" },
    init(s, mode) {
      s.mode = mode || "classic"; s.cfg = LANDER_MODES[s.mode] || LANDER_MODES.classic;
      s.goal = 3; s.landed = 0; s.attempts = 3; s.padIndex = 0; s.pad = { x: W / 2, y: 470, w: s.cfg.padW, base: W / 2 };
      placeLander(s);
    },
    update(s, dt) {
      const cfg = s.cfg, pad = s.pad;
      if (cfg.move && pad.base) pad.x = pad.base + Math.sin(TGO.S.time * 1.05 + s.padIndex) * cfg.move;
      const thrusting = s.fuel > 0 && (key("arrowup", "w", " "));
      if (key("arrowleft", "a")) s.a -= cfg.rot * dt;
      if (key("arrowright", "d")) s.a += cfg.rot * dt;
      if (thrusting) {
        s.vx += Math.sin(s.a) * cfg.thrust * dt; s.vy -= Math.cos(s.a) * cfg.thrust * dt;
        s.fuel = Math.max(0, s.fuel - 20 * dt);
        s.thrustFx = (s.thrustFx || 0) - dt;
        if (s.thrustFx <= 0) {
          s.thrustFx = 0.03;
          fx(s, s.x - Math.sin(s.a) * 20, s.y + Math.cos(s.a) * 20, "#ffb86b", 2, { angle: s.a + Math.PI, spread: 0.35, max: 130, lifeMax: 0.35, gravity: 0 });
          if (Math.random() < 0.3) sfx("tick");
        }
      }
      const wind = cfg.wind ? Math.sin(TGO.S.time * 1.7) * cfg.wind : 0;
      s.vy += cfg.gravity * dt; s.vx += wind * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.x < 18) { s.x = 18; s.vx = Math.abs(s.vx) * 0.5; }
      if (s.x > W - 18) { s.x = W - 18; s.vx = -Math.abs(s.vx) * 0.5; }
      if (s.y < 18) { s.y = 18; s.vy = Math.max(0, s.vy); }
      const bottom = s.y + 16;
      if (bottom >= pad.y && bottom <= pad.y + 26 && Math.abs(s.x - pad.x) <= pad.w / 2) {
        const ok = Math.abs(s.vy) < cfg.maxVy && Math.abs(s.vx) < cfg.maxVx && Math.abs(s.a) < cfg.maxA;
        if (ok) {
          const pts = 180 + Math.round(s.fuel * 2) + Math.round((1 - Math.abs(s.vy) / cfg.maxVy) * 60);
          add(pts); s.landed++;
          sfx("power"); sfx("score");
          fx(s, s.x, pad.y, "#8cff98", 18, { angle: -Math.PI / 2, spread: 1.2, max: 180, gravity: 80 });
          float(s, `Soft landing +${pts}`, s.x, pad.y - 40, "#8cff98");
          if (s.landed >= s.goal) {
            win(`Mission complete — ${s.landed} pads landed with ${s.attempts} spare ${s.attempts === 1 ? "lander" : "landers"}. Score ${Math.floor(TGO.S.score)}.`);
            return;
          }
          s.padIndex++; placeLander(s);
          return;
        }
        crashLander(s, s.x, pad.y, "Too fast or tilted — the lander tipped over.");
        return;
      }
      if (bottom >= terrainY(s.x)) crashLander(s, s.x, terrainY(s.x), "You landed on the rocks, not the pad.");
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#050814"); g.addColorStop(1, "#101b33"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#ffffff99"; for (let i = 0; i < 60; i++) c.fillRect((i * 149) % W, (i * 83) % 400, 2, 2);
      c.fillStyle = "#e6ecf5"; c.beginPath(); c.arc(W - 120, 95, 38, 0, 7); c.fill(); c.fillStyle = "#101b33"; c.beginPath(); c.arc(W - 105, 86, 34, 0, 7); c.fill();
      c.fillStyle = "#33425c"; c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) c.lineTo(x, terrainY(x));
      c.lineTo(W, H); c.closePath(); c.fill();
      const pad = s.pad;
      c.fillStyle = "#0d1524"; c.fillRect(pad.x - pad.w / 2, pad.y, pad.w, 18);
      c.strokeStyle = "#8cff98"; c.lineWidth = 5; c.beginPath(); c.moveTo(pad.x - pad.w / 2, pad.y); c.lineTo(pad.x + pad.w / 2, pad.y); c.stroke();
      c.fillStyle = "#8cff98"; c.beginPath(); c.arc(pad.x, pad.y - 8 + Math.sin(TGO.S.time * 4) * 3, 5, 0, 7); c.fill();
      c.save(); c.translate(s.x, s.y); c.rotate(s.a);
      c.fillStyle = "#d6ff64"; c.beginPath(); c.moveTo(0, -18); c.lineTo(14, 14); c.lineTo(-14, 14); c.closePath(); c.fill();
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(0, -4, 6, 0, 7); c.fill();
      c.strokeStyle = "#b7c3d4"; c.lineWidth = 3; c.beginPath(); c.moveTo(-12, 14); c.lineTo(-20, 22); c.moveTo(12, 14); c.lineTo(20, 22); c.stroke();
      c.restore();
      text(c, `Fuel ${Math.round(s.fuel)}%`, 22, 28, 16, s.fuel > 25 ? "#d6ff64" : "#ff6b6b", "left");
      text(c, `Pads ${s.landed}/${s.goal} · Crashes left ${s.attempts}`, W / 2, 28, 15, "#b7c3d4");
      text(c, `Speed ${Math.round(Math.hypot(s.vx, s.vy))}`, W - 22, 28, 16, "#b7c3d4", "right");
      if (s.cfg.wind) text(c, `Wind ${Math.sin(TGO.S.time * 1.7) * s.cfg.wind > 0 ? "→" : "←"} ${Math.round(Math.abs(Math.sin(TGO.S.time * 1.7) * s.cfg.wind))}`, W / 2, 50, 13, "#8fa0b8");
    }
  });
  function terrainY(x) { return 520 + Math.sin(x * 0.012) * 28 + Math.sin(x * 0.031) * 12; }
  function placeLander(s) {
    s.pad.base = rand(190, W - 190);
    s.pad.x = s.pad.base; s.pad.w = s.cfg.padW; s.pad.y = 470;
    s.x = rand(60, 140); s.y = 90; s.vx = rand(40, 70); s.vy = 0; s.a = 0; s.fuel = s.cfg.fuel; s.thrustFx = 0;
  }
  function crashLander(s, x, y, msg) {
    sfx("explode"); shake(12);
    fx(s, x, y, "#ffb86b", 26, { max: 320, angle: -Math.PI / 2, spread: 1.4 }); fx(s, x, y, "#ff6b6b", 16, { max: 240 });
    s.attempts--;
    if (s.attempts <= 0) { end(msg + ` Landed ${s.landed}/${s.goal}. Score ${Math.floor(TGO.S.score)}.`); return; }
    float(s, "Crash! Respawning", x, y - 40, "#ff6b6b");
    placeLander(s);
  }

  /* ============================================================
     4. TANK DUEL
     ============================================================ */
  TGO.def({
    id: "tank-duel", title: "Tank Duel", genres: ["action", "multiplayer", "arcade"],
    modes: [
      { id: "cpu", label: "Duel CPU", desc: "Face the computer tank. First to 3 round wins." },
      { id: "commander", label: "Commander CPU", desc: "Smarter, faster CPU with faster shells. First to 5." },
      { id: "local", label: "2 Players", desc: "Local multiplayer on one keyboard. First to 3 round wins." }
    ],
    tutorial: [
      "Player 1: A / D rotate, W / S drive, Space fires.",
      "Player 2: arrows rotate and drive, Enter fires. In 1-player modes the arrows can take over the CPU tank.",
      "Grab a shield or rapid-fire crate, and use the blocks as cover."
    ],
    controls: "Player 1: A / D rotate, W / S drive, Space fires. Player 2 (local mode): arrows rotate and drive, Enter fires. First to the round target wins.",
    touch: { dpad: true, up: "w", down: "s", left: "a", right: "d", action: " ", actionLabel: "FIRE" },
    init(s, mode) {
      s.mode = mode || "cpu";
      s.firstTo = s.mode === "commander" ? 5 : 3;
      s.hard = s.mode === "commander";
      s.obstacles = [{ x: 430, y: 150, w: 100, h: 70 }, { x: 430, y: 380, w: 100, h: 70 }, { x: 270, y: 280, w: 80, h: 40 }, { x: 610, y: 280, w: 80, h: 40 }];
      s.tanks = [
        { x: 130, y: H / 2, a: 0, hp: 3, cd: 0, shield: 0, rapid: 0 },
        { x: W - 130, y: H / 2, a: Math.PI, hp: 3, cd: 0, shield: 0, rapid: 0 }
      ];
      s.bullets = []; s.roundWins = [0, 0]; s.resetTimer = 0; s.rightUsed = s.mode === "local"; s.aiCd = 0.8;
      s.pickup = null; s.pickupTimer = rand(5, 8);
    },
    key(s, k, down) {
      if (down && ["arrowleft", "arrowright", "arrowup", "arrowdown", "enter"].includes(k)) s.rightUsed = true;
    },
    update(s, dt) {
      if (s.resetTimer > 0) { s.resetTimer -= dt; if (s.resetTimer <= 0) resetTanks(s); return; }
      const [p1, p2] = s.tanks;
      for (const t of s.tanks) { t.rapid = Math.max(0, t.rapid - dt); t.cd = Math.max(0, t.cd - dt); }
      drive(p1, dt, key("a"), key("d"), key("w"), key("s"), key(" "), s, 0);
      if (s.rightUsed) drive(p2, dt, key("arrowleft"), key("arrowright"), key("arrowup"), key("arrowdown"), key("enter"), s, 1);
      else driveTankAI(p2, p1, dt, s);

      s.pickupTimer -= dt;
      if (!s.pickup && s.pickupTimer <= 0) {
        s.pickup = { x: W / 2, y: H / 2, type: Math.random() < 0.5 ? "shield" : "rapid", r: 20 };
        sfx("select");
      }
      if (s.pickup) {
        s.tanks.forEach((t, i) => {
          if (s.pickup && hit(t.x, t.y, 24, s.pickup.x, s.pickup.y, s.pickup.r + 4)) {
            if (s.pickup.type === "shield") t.shield = 1; else t.rapid = 7;
            sfx("power"); fx(s, s.pickup.x, s.pickup.y, s.pickup.type === "shield" ? "#6ee7f2" : "#ffb86b", 16, { max: 200 });
            float(s, s.pickup.type === "shield" ? `${i === 0 ? "P1" : "P2"} Shield!` : `${i === 0 ? "P1" : "P2"} Rapid fire!`, t.x, t.y - 34, "#ffe66d");
            s.pickup = null; s.pickupTimer = rand(6, 10);
          }
        });
      }

      for (const b of s.bullets) { b.x += Math.cos(b.a) * b.speed * dt; b.y += Math.sin(b.a) * b.speed * dt; b.life -= dt; }
      const before = s.bullets.length;
      s.bullets = s.bullets.filter(b => {
        if (b.life <= 0 || b.x < 0 || b.x > W || b.y < 0 || b.y > H) return false;
        for (const o of s.obstacles) {
          if (b.x > o.x && b.x < o.x + o.w && b.y > o.y && b.y < o.y + o.h) {
            fx(s, b.x, b.y, "#b7c3d4", 5, { max: 110 }); return false;
          }
        }
        return true;
      });
      if (s.bullets.length < before && Math.random() < 0.5) sfx("bounce");
      for (const b of s.bullets) {
        if (b.dead) continue;
        s.tanks.forEach((tank, i) => {
          if (i !== b.owner && !b.dead && hit(b.x, b.y, 5, tank.x, tank.y, 23)) {
            b.dead = true;
            if (tank.shield > 0) {
              tank.shield = 0; sfx("bounce"); fx(s, tank.x, tank.y, "#6ee7f2", 14, { max: 200 });
              float(s, "Shield blocked!", tank.x, tank.y - 34, "#6ee7f2");
              return;
            }
            tank.hp -= 1; sfx("hit"); fx(s, tank.x, tank.y, "#ffb86b", 10, { max: 180 });
            if (b.owner === 0) add(20); else add(5);
            if (tank.hp <= 0) {
              const winner = 1 - i;
              s.roundWins[winner]++;
              sfx("explode"); shake(10);
              fx(s, tank.x, tank.y, "#ff6b6b", 30, { max: 320 }); fx(s, tank.x, tank.y, "#ffe66d", 16, { max: 240 });
              if (s.roundWins[winner] >= s.firstTo) {
                if (s.mode === "local") win(`Player ${winner + 1} wins the match ${s.roundWins[winner]}–${s.roundWins[1 - winner]}!`);
                else if (winner === 0) win(`You beat the CPU ${s.roundWins[0]}–${s.roundWins[1]}!`);
                else end(`The CPU wins ${s.roundWins[1]}–${s.roundWins[0]}.`);
              } else {
                s.resetTimer = 1.1;
                s.lastRound = `${winner === 0 ? "Player 1" : s.mode === "local" ? "Player 2" : "CPU"} takes the round!`;
              }
            }
          }
        });
      }
      s.bullets = s.bullets.filter(b => !b.dead);
      for (let i = 0; i < 2; i++) {
        const t = s.tanks[i];
        for (const o of s.obstacles) pushOut(t, o);
        t.x = clamp(t.x, 28, W - 28); t.y = clamp(t.y, 28, H - 28);
      }
    },
    draw(s, c) {
      c.fillStyle = "#101820"; c.fillRect(0, 0, W, H);
      c.strokeStyle = "#ffffff08"; for (let x = 0; x < W; x += 48) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      for (let y = 0; y < H; y += 48) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      for (const o of s.obstacles) { c.fillStyle = "#394b61"; roundRect(c, o.x, o.y, o.w, o.h, 8); c.fill(); c.fillStyle = "#526a86"; roundRect(c, o.x + 5, o.y + 5, o.w - 10, 10, 4); c.fill(); }
      if (s.pickup) {
        const pulse = 3 + Math.sin(TGO.S.time * 6) * 2;
        c.fillStyle = s.pickup.type === "shield" ? "#6ee7f2" : "#ffb86b";
        roundRect(c, s.pickup.x - 16, s.pickup.y - 16, 32, 32, 8); c.fill();
        c.strokeStyle = "#ffffffaa"; c.lineWidth = 3; c.beginPath(); c.arc(s.pickup.x, s.pickup.y, 22 + pulse, 0, 7); c.stroke();
        text(c, s.pickup.type === "shield" ? "S" : "R", s.pickup.x, s.pickup.y + 1, 18, "#0b1018", "center", 800);
      }
      s.tanks.forEach((t, i) => {
        if (t.shield > 0) { c.strokeStyle = "#6ee7f2aa"; c.lineWidth = 4; c.beginPath(); c.arc(t.x, t.y, 32, 0, 7); c.stroke(); }
        c.save(); c.translate(t.x, t.y); c.rotate(t.a);
        c.fillStyle = i === 0 ? "#d6ff64" : "#6ee7f2"; roundRect(c, -24, -19, 48, 38, 9); c.fill();
        c.fillStyle = "#0b1018"; roundRect(c, 12, -5, 32, 10, 4); c.fill();
        c.beginPath(); c.arc(0, 0, 13, 0, 7); c.fill();
        c.restore();
        for (let h = 0; h < 3; h++) { c.fillStyle = h < t.hp ? (i === 0 ? "#d6ff64" : "#6ee7f2") : "#ffffff22"; c.fillRect(28 + i * (W - 170) + h * 18, 20, 14, 8); }
        if (t.rapid > 0) { c.fillStyle = "#ffb86b"; c.fillRect(28 + i * (W - 170), 34, 46 * clamp(t.rapid / 7, 0, 1), 4); }
      });
      for (const b of s.bullets) { c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(b.x, b.y, 6, 0, 7); c.fill(); c.strokeStyle = "#ffb86b55"; c.lineWidth = 3; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - Math.cos(b.a) * 18, b.y - Math.sin(b.a) * 18); c.stroke(); }
      text(c, `P1 ${s.roundWins[0]}`, 24, 26, 16, "#d6ff64", "left");
      text(c, `${s.mode === "local" ? "P2" : "CPU"} ${s.roundWins[1]} · first to ${s.firstTo}`, W - 24, 26, 14, "#6ee7f2", "right");
      if (s.resetTimer > 0 && s.lastRound) text(c, s.lastRound, W / 2, 62, 22, "#ffe66d");
    }
  });
  function pushOut(t, o) {
    const cx = clamp(t.x, o.x, o.x + o.w), cy = clamp(t.y, o.y, o.y + o.h);
    let dx = t.x - cx, dy = t.y - cy, d = Math.hypot(dx, dy);
    const r = 23;
    if (d >= r) return;
    if (d < 0.01) {
      const left = t.x - o.x, right = o.x + o.w - t.x, top = t.y - o.y, bottom = o.y + o.h - t.y;
      const m = Math.min(left, right, top, bottom);
      if (m === left) t.x = o.x - r; else if (m === right) t.x = o.x + o.w + r;
      else if (m === top) t.y = o.y - r; else t.y = o.y + o.h + r;
      return;
    }
    t.x = cx + dx / d * r; t.y = cy + dy / d * r;
  }
  function drive(tank, dt, left, right, fwd, back, fire, s, owner) {
    if (left) tank.a -= 2.8 * dt; if (right) tank.a += 2.8 * dt;
    const move = (fwd ? 1 : 0) - (back ? 1 : 0);
    if (move) { tank.x += Math.cos(tank.a) * 160 * move * dt; tank.y += Math.sin(tank.a) * 160 * move * dt; }
    if (fire && tank.cd <= 0) {
      tank.cd = tank.rapid > 0 ? 0.2 : 0.45;
      s.bullets.push({
        x: tank.x + Math.cos(tank.a) * 34, y: tank.y + Math.sin(tank.a) * 34,
        a: tank.a, speed: s.hard ? 650 : 560, life: 2.2, owner
      });
      sfx("shoot"); fx(s, tank.x + Math.cos(tank.a) * 38, tank.y + Math.sin(tank.a) * 38, "#ffb86b", 4, { angle: tank.a, spread: 0.3, max: 120, gravity: 0 });
    }
  }
  function lineBlocked(ax, ay, bx, by, obstacles) {
    for (let i = 2; i <= 30; i++) {
      const t = i / 32, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      if (obstacles.some(o => x > o.x - 6 && x < o.x + o.w + 6 && y > o.y - 6 && y < o.y + o.h + 6)) return true;
    }
    return false;
  }
  function driveTankAI(tank, enemy, dt, s) {
    s.aiCd = (s.aiCd ?? 0.8) - dt;
    const blocked = lineBlocked(tank.x, tank.y, enemy.x, enemy.y, s.obstacles);
    let aimX = enemy.x, aimY = enemy.y, waypoint = null, wpDist = 0;
    if (blocked) {
      for (const cand of [{ x: 560, y: 90 }, { x: 560, y: 510 }, { x: 760, y: 120 }, { x: 760, y: 480 }]) {
        if (lineBlocked(cand.x, cand.y, enemy.x, enemy.y, s.obstacles)) continue;
        if (!waypoint || Math.abs(cand.y - tank.y) < Math.abs(waypoint.y - tank.y)) waypoint = cand;
      }
      if (waypoint) {
        wpDist = Math.hypot(waypoint.x - tank.x, waypoint.y - tank.y);
        if (wpDist > 34) { aimX = waypoint.x; aimY = waypoint.y; }
      }
    }
    if (s.pickup && !blocked) {
      const pd = Math.hypot(s.pickup.x - tank.x, s.pickup.y - tank.y);
      if (pd < 260 && Math.hypot(enemy.x - s.pickup.x, enemy.y - s.pickup.y) > pd) { aimX = s.pickup.x; aimY = s.pickup.y; }
    }
    const dx = aimX - tank.x, dy = aimY - tank.y, dist = Math.hypot(enemy.x - tank.x, enemy.y - tank.y) || 1;
    let diff = Math.atan2(dy, dx) - tank.a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const aligned = Math.abs(diff) < (s.hard ? 0.1 : 0.16);
    const fire = !blocked && aligned && dist < 680 && s.aiCd <= 0;
    if (fire) s.aiCd = s.hard ? 0.7 + Math.random() * 0.3 : 1.1 + Math.random() * 0.45;
    const approach = blocked ? wpDist > 34 : dist > 300;
    drive(tank, dt, diff < -0.06, diff > 0.06, aligned && approach, !blocked && dist < 150, fire, s, 1);
    if (s.hard && !blocked && dist < 420 && Math.cos(diff) < -0.5) drive(tank, dt, false, false, true, false, false, s, 1);
  }
  function resetTanks(s) {
    s.tanks[0] = { x: 130, y: H / 2, a: 0, hp: 3, cd: 0, shield: 0, rapid: 0 };
    s.tanks[1] = { x: W - 130, y: H / 2, a: Math.PI, hp: 3, cd: 0, shield: 0, rapid: 0 };
    s.bullets = []; s.resetTimer = 0; s.pickup = null; s.pickupTimer = rand(4, 7);
  }

  /* ============================================================
     5. ZOMBIE SURVIVAL
     ============================================================ */
  TGO.def({
    id: "zombie-survival", title: "Zombie Survival", genres: ["horror", "action"],
    modes: [
      { id: "classic", label: "Survive 8 Waves", desc: "Survive eight waves of the horde to win." },
      { id: "endless", label: "Endless", desc: "No last wave. Survive as long as you can." },
      { id: "blitz", label: "Blitz", desc: "Faster zombies and faster spawns. Survive six waves." }
    ],
    tutorial: [
      "Move with WASD or arrow keys. Aim with the mouse and hold click, or press Space to auto-aim at the nearest zombie.",
      "Collect green medkits, orange rapid-fire and blue spread pickups.",
      "Runners are fast and fragile. Brutes are slow and take many hits."
    ],
    controls: "Move with WASD or arrow keys. Aim with the mouse and hold click, or press Space to fire at the nearest zombie. Survive the waves.",
    touch: { dpad: true, action: " ", actionLabel: "FIRE" },
    init(s, mode) {
      s.mode = mode || "classic";
      s.waveGoal = s.mode === "endless" ? Infinity : s.mode === "blitz" ? 6 : 8;
      s.speedMul = s.mode === "blitz" ? 1.25 : 1;
      s.px = W / 2; s.py = H / 2; s.hp = 100; s.zombies = []; s.bullets = []; s.pickups = [];
      s.cd = 0; s.wave = 1; s.kills = 0; s.toSpawn = 4; s.spawnT = 1.1; s.between = 0;
      s.aim = { x: W / 2, y: 100 }; s.mouse = false; s.firing = false; s.hurt = 0; s.inv = 0;
      s.rapid = 0; s.spread = 0; s.shots = 0; s.pickupTimer = 7; s.bestWave = 1;
    },
    move(s, p) { s.aim.x = p.x; s.aim.y = p.y; if (Math.hypot(p.x - s.lastPX || 0, p.y - s.lastPY || 0) > 3 || p.down) s.mouse = true; s.lastPX = p.x; s.lastPY = p.y; },
    down(s, p) { s.aim.x = p.x; s.aim.y = p.y; s.mouse = true; s.firing = true; },
    up(s) { s.firing = false; },
    update(s, dt) {
      s.inv = Math.max(0, s.inv - dt); s.hurt = Math.max(0, s.hurt - dt);
      s.rapid = Math.max(0, s.rapid - dt); s.spread = Math.max(0, s.spread - dt);
      const dx = (key("d", "arrowright") ? 1 : 0) - (key("a", "arrowleft") ? 1 : 0);
      const dy = (key("s", "arrowdown") ? 1 : 0) - (key("w", "arrowup") ? 1 : 0);
      const len = Math.hypot(dx, dy) || 1;
      s.px = clamp(s.px + dx / len * 235 * dt, 22, W - 22); s.py = clamp(s.py + dy / len * 235 * dt, 22, H - 22);

      if (s.between > 0) {
        s.between -= dt;
        if (s.between <= 0) {
          s.wave++; s.bestWave = Math.max(s.bestWave, s.wave);
          s.toSpawn = 4 + s.wave * 2; s.spawnT = 0.6;
          sfx("power"); float(s, `Wave ${s.wave}`, W / 2, 180, "#ffe66d");
        }
      } else {
        if (s.toSpawn > 0) {
          s.spawnT -= dt;
          if (s.spawnT <= 0) {
            s.spawnT = Math.max(0.16, (0.9 - s.wave * 0.06) / s.speedMul);
            spawnZombie(s);
            s.toSpawn--;
          }
        } else if (!s.zombies.length) {
          if (s.wave >= s.waveGoal) {
            win(`You survived ${s.waveGoal} waves with ${Math.floor(TGO.S.score)} points and ${s.kills} kills!`);
            return;
          }
          s.between = 1.6; s.hp = Math.min(100, s.hp + 10);
          sfx("score"); float(s, `Wave cleared! +10 HP`, W / 2, 200, "#8cff98");
        }
      }

      let target = null; let bestD = 1e9;
      for (const z of s.zombies) {
        const zvx = s.px - z.x, zvy = s.py - z.y, zd = Math.hypot(zvx, zvy) || 1;
        z.x += zvx / zd * z.sp * s.speedMul * dt; z.y += zvy / zd * z.sp * s.speedMul * dt; z.hitCd -= dt; z.flash = Math.max(0, (z.flash || 0) - dt);
        if (hit(z.x, z.y, z.r, s.px, s.py, 15) && z.hitCd <= 0 && s.inv <= 0) {
          z.hitCd = 0.6; s.hp -= z.dmg; s.hurt = 0.22; s.inv = 0.25;
          fx(s, s.px, s.py, "#ff6b6b", 8, { max: 140 }); sfx("hurt"); shake(5);
          if (s.hp <= 0) { end(`The horde got you on wave ${s.wave}. Kills: ${s.kills}, score ${Math.floor(TGO.S.score)}.`); return; }
        }
        if (zd < bestD) { bestD = zd; target = z; }
      }

      s.pickupTimer -= dt;
      if (s.pickupTimer <= 0) {
        s.pickupTimer = rand(7, 11);
        const kinds = ["med", "rapid", "spread"];
        s.pickups.push({ x: rand(60, W - 60), y: rand(60, H - 60), type: pick(kinds), t: 0 });
      }
      for (const p of s.pickups) {
        p.t += dt;
        if (hit(p.x, p.y, 16, s.px, s.py, 20)) {
          p.taken = true;
          if (p.type === "med") { s.hp = Math.min(100, s.hp + 25); float(s, "+25 HP", s.px, s.py - 28, "#8cff98"); }
          else if (p.type === "rapid") { s.rapid = 10; float(s, "Rapid fire!", s.px, s.py - 28, "#ffb86b"); }
          else { s.spread = 10; float(s, "Spread shot!", s.px, s.py - 28, "#6ee7f2"); }
          sfx("coin");
        }
      }
      s.pickups = s.pickups.filter(p => !p.taken && p.t < 18);

      s.cd -= dt;
      if ((key(" ") || key("z") || s.firing) && s.cd <= 0) {
        s.cd = s.rapid > 0 ? 0.075 : 0.17;
        let ang;
        if (s.mouse && !key(" ")) ang = Math.atan2(s.aim.y - s.py, s.aim.x - s.px);
        else if (target) ang = Math.atan2(target.y - s.py, target.x - s.px);
        else if (s.mouse) ang = Math.atan2(s.aim.y - s.py, s.aim.x - s.px);
        else ang = -Math.PI / 2;
        const angles = s.spread > 0 ? [ang - 0.17, ang, ang + 0.17] : [ang];
        for (const a of angles) s.bullets.push({ x: s.px, y: s.py, vx: Math.cos(a) * 790, vy: Math.sin(a) * 790, life: 0.85 });
        s.shots++;
        sfx("shoot", -2);
      }
      for (const b of s.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
      s.bullets = s.bullets.filter(b => b.life > 0 && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20);
      for (const b of s.bullets) for (const z of s.zombies) {
        if (z.hp > 0 && hit(b.x, b.y, 4, z.x, z.y, z.r)) {
          b.life = 0; z.hp -= 1; z.flash = 0.1;
          fx(s, b.x, b.y, "#73b86a", 4, { max: 110 });
          if (z.hp <= 0) {
            z.dead = true; s.kills++;
            add(z.kind === "brute" ? 30 : z.kind === "runner" ? 15 : 10);
            fx(s, z.x, z.y, "#73b86a", 12, { max: 180 });
            sfx("hit", 1 + Math.min(5, Math.floor(s.kills / 10)));
          }
        }
      }
      s.bullets = s.bullets.filter(b => b.life > 0);
      s.zombies = s.zombies.filter(z => !z.dead);
    },
    draw(s, c) {
      c.fillStyle = "#0b1210"; c.fillRect(0, 0, W, H);
      c.strokeStyle = "#1b2a22"; c.lineWidth = 1; for (let x = 0; x < W; x += 60) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } for (let y = 0; y < H; y += 60) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      for (const p of s.pickups) {
        const pulse = 1 + Math.sin(p.t * 6) * 0.12;
        c.fillStyle = p.type === "med" ? "#8cff98" : p.type === "rapid" ? "#ffb86b" : "#6ee7f2";
        roundRect(c, p.x - 13 * pulse, p.y - 13 * pulse, 26 * pulse, 26 * pulse, 7); c.fill();
        text(c, p.type === "med" ? "+" : p.type === "rapid" ? "R" : "S", p.x, p.y + 1, 16, "#0b1018", "center", 800);
      }
      for (const z of s.zombies) {
        c.fillStyle = z.flash > 0 ? "#ffffff" : z.kind === "brute" ? "#4f8a48" : z.kind === "runner" ? "#a0e07f" : "#73b86a";
        c.beginPath(); c.arc(z.x, z.y, z.r, 0, 7); c.fill();
        c.fillStyle = "#0b1018"; c.beginPath(); c.arc(z.x - 5, z.y - 6, z.kind === "brute" ? 4 : 3, 0, 7); c.arc(z.x + 5, z.y - 6, z.kind === "brute" ? 4 : 3, 0, 7); c.fill();
        c.fillStyle = "#c94a4a"; c.fillRect(z.x - 6, z.y + 3, 12, 4);
        if (z.hp > 1) { c.fillStyle = "#ffffff22"; c.fillRect(z.x - z.r, z.y - z.r - 8, z.r * 2, 4); c.fillStyle = "#8cff98"; c.fillRect(z.x - z.r, z.y - z.r - 8, z.r * 2 * clamp(z.hp / z.maxHp, 0, 1), 4); }
      }
      c.fillStyle = "#ffd36b"; for (const b of s.bullets) { c.beginPath(); c.arc(b.x, b.y, 4, 0, 7); c.fill(); }
      // aim line
      if (s.mouse) { c.strokeStyle = "#ffffff22"; c.lineWidth = 2; c.beginPath(); c.moveTo(s.px, s.py); c.lineTo(s.aim.x, s.aim.y); c.stroke(); }
      c.fillStyle = s.hurt > 0 ? "#ff9c9c" : "#e8eef5"; c.beginPath(); c.arc(s.px, s.py, 15, 0, 7); c.fill();
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(s.px, s.py, 6, 0, 7); c.fill();
      c.fillStyle = "#222c38"; c.fillRect(20, H - 28, 200, 12); c.fillStyle = s.hp > 35 ? "#8cff98" : "#ff6b6b"; c.fillRect(20, H - 28, 200 * clamp(s.hp / 100, 0, 1), 12);
      text(c, `HP ${Math.max(0, Math.round(s.hp))}`, 22, H - 44, 14, "#b7c3d4", "left");
      text(c, `Wave ${s.wave}${isFinite(s.waveGoal) ? "/" + s.waveGoal : ""} · Kills ${s.kills}`, W - 22, 28, 15, "#8fa0b8", "right");
      if (s.rapid > 0) text(c, `Rapid ${s.rapid.toFixed(1)}s`, 22, 28, 13, "#ffb86b", "left");
      else if (s.spread > 0) text(c, `Spread ${s.spread.toFixed(1)}s`, 22, 28, 13, "#6ee7f2", "left");
    }
  });
  function spawnZombie(s) {
    const edge = ri(0, 3);
    const x = edge === 0 ? rand(W) : edge === 1 ? W + 20 : edge === 2 ? rand(W) : -20;
    const y = edge === 0 ? -20 : edge === 1 ? rand(H) : edge === 2 ? H + 20 : rand(H);
    let kind = "walker", hp = 1 + Math.floor(s.wave / 4), r = 15, sp = rand(52, 78) + s.wave * 6, dmg = 12;
    const roll = Math.random();
    if (s.wave >= 3 && roll < 0.28) { kind = "runner"; hp = 1; r = 13; sp = 112 + s.wave * 5; dmg = 9; }
    else if (s.wave >= 5 && roll > 0.82) { kind = "brute"; hp = 5 + Math.floor(s.wave / 3); r = 24; sp = 38 + s.wave * 2; dmg = 22; }
    s.zombies.push({ x, y, hp, maxHp: hp, r, sp, kind, dmg, hitCd: 0, flash: 0, dead: false });
  }

  /* ============================================================
     6. DUNGEON ESCAPE
     ============================================================ */
  TGO.def({
    id: "dungeon-escape", title: "Dungeon Escape", genres: ["horror", "adventure", "puzzle"],
    modes: [
      { id: "classic", label: "Escape · 5 Floors", desc: "Spirits move after every step. Escape five floors." },
      { id: "relaxed", label: "Relaxed", desc: "Spirits move every other step. Good for learning the maze." },
      { id: "hunt", label: "Hunted", desc: "Spirits move twice per step and the dungeon is smaller. Escape four floors." }
    ],
    tutorial: [
      "Move one square with arrows, WASD or the pad. Collect every key, then reach the glowing exit.",
      "Every time you step, each spirit takes one step toward you (two in Hunted).",
      "Plan your route around the spirits. You can pass a spirit only if it cannot reach your square."
    ],
    controls: "Arrow keys, WASD or the pad move one square. Collect every key, then reach the glowing exit. Spirits move after each step.",
    touch: true,
    press(s, k) {
      const map = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
      const d = map[k]; if (!d || s.busy) return;
      const nx = s.px + d[0], ny = s.py + d[1];
      if (nx < 0 || ny < 0 || nx >= s.cols || ny >= s.rows || s.grid[ny][nx] === 1) return;
      s.px = nx; s.py = ny;
      const keyIdx = s.keys.findIndex(kp => kp.x === nx && kp.y === ny);
      if (keyIdx >= 0) {
        const kp = s.keys.splice(keyIdx, 1)[0];
        add(15); sfx("coin"); fx(s, kp.x * s.cell + s.ox + s.cell / 2, kp.y * s.cell + s.oy + s.cell / 2, "#ffe66d", 12, { max: 150 });
        float(s, "+15", kp.x * s.cell + s.ox + s.cell / 2, kp.y * s.cell + s.oy + s.cell / 2 - 20, "#ffe66d");
      }
      if (s.keys.length === 0 && nx === s.exit.x && ny === s.exit.y) {
        const bonus = 120 + Math.max(0, 80 - s.turn);
        add(bonus);
        sfx("power");
        float(s, `Floor cleared +${bonus}`, nx * s.cell + s.ox + s.cell / 2, ny * s.cell + s.oy, "#d6ff64");
        if (s.level >= s.maxLevel) {
          win(`You escaped all ${s.maxLevel} floors in ${s.totalMoves} moves! Score ${Math.floor(TGO.S.score)}.`);
          return;
        }
        s.level++; buildMaze(s);
        return;
      }
      s.turn++; s.totalMoves++;
      sfx("move");
      const dist = bfsDist(s.grid, { x: s.px, y: s.py }, s.cols, s.rows);
      const steps = s.mode === "hunt" ? 2 : s.mode === "relaxed" ? (s.turn % 2 === 0 ? 1 : 0) : 1;
      for (let step = 0; step < steps; step++) {
        for (const e of s.enemies) stepEnemy(s, e, dist);
        if (s.enemies.some(e => e.x === s.px && e.y === s.py)) {
          sfx("hurt"); shake(8);
          end(`A spirit caught you on floor ${s.level}. Moves ${s.totalMoves}, score ${Math.floor(TGO.S.score)}.`);
          return;
        }
      }
    },
    init(s, mode) {
      s.mode = mode || "classic";
      s.maxLevel = s.mode === "hunt" ? 4 : 5;
      s.level = 1; s.totalMoves = 0; s.cell = 44; s.cols = 21; s.rows = 13;
      buildMaze(s);
    },
    update() {},
    draw(s, c) {
      const cell = s.cell, ox = s.ox, oy = s.oy;
      c.fillStyle = "#070b10"; c.fillRect(0, 0, W, H);
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
        const wall = s.grid[y][x] === 1;
        c.fillStyle = wall ? "#243044" : "#0e1622";
        c.fillRect(ox + x * cell, oy + y * cell, cell - 1, cell - 1);
        if (wall) { c.fillStyle = "#33425c"; c.fillRect(ox + x * cell + 3, oy + y * cell + 3, cell - 7, 4); }
      }
      const gx = s.exit.x * cell + ox + cell / 2, gy = s.exit.y * cell + oy + cell / 2;
      c.fillStyle = s.keys.length ? "#ff6b6b77" : "#d6ff64"; c.beginPath(); c.arc(gx, gy, cell * 0.28 + (s.keys.length ? 0 : Math.sin(TGO.S.time * 5) * 2), 0, 7); c.fill();
      for (const k of s.keys) { const x = k.x * cell + ox + cell / 2, y = k.y * cell + oy + cell / 2; c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(x, y - 4, 7, 0, 7); c.fill(); c.fillRect(x - 2, y - 2, 4, 13); c.fillRect(x, y + 7, 8, 4); }
      for (const e of s.enemies) { const x = e.x * cell + ox + cell / 2, y = e.y * cell + oy + cell / 2; c.fillStyle = "#b06bff"; c.beginPath(); c.arc(x, y, cell * 0.3, 0, 7); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(x - 5, y - 2, 3, 0, 7); c.arc(x + 5, y - 2, 3, 0, 7); c.fill(); }
      const px = s.px * cell + ox + cell / 2, py = s.py * cell + oy + cell / 2;
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(px, py, cell * 0.3, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(px - 5, py - 3, 3, 0, 7); c.arc(px + 5, py - 3, 3, 0, 7); c.fill();
      text(c, `Floor ${s.level}/${s.maxLevel} · Keys ${s.keys.length} · Moves ${s.totalMoves}`, 20, 18, 13, "#b7c3d4", "left");
      text(c, s.mode === "relaxed" ? "Spirits move every other step" : s.mode === "hunt" ? "Spirits move twice per step" : "Spirits move every step", W - 20, 18, 12, "#6f8199", "right");
    }
  });
  function mazeGrid(cols, rows) {
    const grid = Array.from({ length: rows }, () => Array(cols).fill(1));
    const stack = [[1, 1]]; grid[1][1] = 0;
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]].sort(() => Math.random() - 0.5);
      let moved = false;
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[ny][nx] === 1) {
          grid[y + dy / 2][x + dx / 2] = 0; grid[ny][nx] = 0; stack.push([nx, ny]); moved = true; break;
        }
      }
      if (!moved) stack.pop();
    }
    for (let i = 0; i < 26; i++) {
      const x = ri(1, cols - 2), y = ri(1, rows - 2);
      if (grid[y][x] === 1 && ((grid[y][x - 1] === 0 && grid[y][x + 1] === 0) || (grid[y - 1][x] === 0 && grid[y + 1][x] === 0))) grid[y][x] = 0;
    }
    return grid;
  }
  function floorCells(grid) {
    const cells = [];
    for (let y = 1; y < grid.length - 1; y++) for (let x = 1; x < grid[0].length - 1; x++) if (grid[y][x] === 0) cells.push({ x, y });
    return cells;
  }
  function bfsDist(grid, from, cols, rows) {
    const dist = Array.from({ length: rows }, () => Array(cols).fill(-1));
    const q = [[from.x, from.y]]; dist[from.y][from.x] = 0;
    for (let head = 0; head < q.length; head++) {
      const [x, y] = q[head];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && grid[ny][nx] === 0 && dist[ny][nx] < 0) { dist[ny][nx] = dist[y][x] + 1; q.push([nx, ny]); }
      }
    }
    return dist;
  }
  function buildMaze(s) {
    s.cols = 21; s.rows = 13; s.cell = 44; s.ox = (W - s.cols * s.cell) / 2; s.oy = (H - s.rows * s.cell) / 2 + 6;
    s.grid = mazeGrid(s.cols, s.rows);
    s.px = 1; s.py = 1; s.exit = { x: s.cols - 2, y: s.rows - 2 }; s.turn = 0; s.busy = false;
    const dist = bfsDist(s.grid, { x: 1, y: 1 }, s.cols, s.rows);
    const cells = floorCells(s.grid).filter(c => (dist[c.y][c.x] || 0) > 4 && !(c.x === s.exit.x && c.y === s.exit.y));
    const shuffle = list => list.sort(() => Math.random() - 0.5);
    const keys = shuffle(cells.slice());
    s.keys = [];
    const keyCount = Math.min(5, 3 + Math.floor((s.level - 1) / 2) + (s.mode === "relaxed" ? 1 : 0));
    while (s.keys.length < keyCount && keys.length) {
      const p = keys.pop();
      if (s.keys.some(k => Math.hypot(k.x - p.x, k.y - p.y) < 2)) continue;
      s.keys.push(p);
    }
    s.enemies = [];
    const enemyCount = 2 + Math.min(3, s.level - 1) + (s.mode === "hunt" ? 1 : 0);
    const far = cells.filter(c => (dist[c.y][c.x] || 0) > 7 && !s.keys.some(k => k.x === c.x && k.y === c.y));
    for (let i = 0; i < enemyCount && far.length; i++) {
      const idx = ri(0, far.length - 1);
      const spot = far.splice(idx, 1)[0];
      s.enemies.push({ x: spot.x, y: spot.y });
    }
  }
  function stepEnemy(s, e, dist) {
    let best = { x: e.x, y: e.y, d: dist[e.y]?.[e.x] ?? 9999 };
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = e.x + dx, ny = e.y + dy;
      if (nx < 0 || ny < 0 || nx >= s.cols || ny >= s.rows || s.grid[ny][nx] === 1) continue;
      const d = dist[ny]?.[nx] ?? 9999;
      if (d >= 0 && d < best.d) best = { x: nx, y: ny, d };
    }
    e.x = best.x; e.y = best.y;
  }

  /* ============================================================
     7. DARK MAZE
     ============================================================ */
  TGO.def({
    id: "dark-maze", title: "Dark Maze", genres: ["horror", "adventure"],
    modes: [
      { id: "explorer", label: "Explorer · 3 Floors", desc: "Slower shadows, more lantern light. Find five lanterns and reach the exit." },
      { id: "classic", label: "Classic · 5 Floors", desc: "Normal shadow speed. Each lantern widens your light." },
      { id: "nightmare", label: "Nightmare · 5 Floors", desc: "Faster shadows, extra shadows and a smaller light radius." }
    ],
    tutorial: [
      "Move with WASD, arrow keys or the pad. Find five lanterns, then return to the glowing exit at the start.",
      "Every lantern you collect makes your circle of light wider.",
      "Shadows follow the corridors toward you. Keep moving and plan a loop around them."
    ],
    controls: "Move with WASD or arrow keys. Find five lanterns in the dark, then return to the glowing exit at the start. Avoid the shadows.",
    touch: true,
    init(s, mode) {
      s.mode = mode || "classic";
      s.maxLevel = s.mode === "explorer" ? 3 : 5;
      s.baseLight = s.mode === "nightmare" ? 195 : s.mode === "explorer" ? 255 : 230;
      s.interval = s.mode === "nightmare" ? 0.34 : s.mode === "explorer" ? 0.62 : 0.48;
      s.level = 1;
      buildDarkMaze(s);
    },
    update(s, dt) {
      const dx = (key("d", "arrowright") ? 1 : 0) - (key("a", "arrowleft") ? 1 : 0);
      const dy = (key("s", "arrowdown") ? 1 : 0) - (key("w", "arrowup") ? 1 : 0);
      if (dx || dy) {
        const len = Math.hypot(dx, dy) || 1;
        const sp = 200 * dt;
        const nx = s.x + dx / len * sp, ny = s.y + dy / len * sp;
        if (!blocked(s, nx, s.y)) s.x = nx;
        if (!blocked(s, s.x, ny)) s.y = ny;
      }
      for (const l of s.lamps) {
        if (!l.taken && hit(s.x, s.y, 16, l.x, l.y, 20)) {
          l.taken = true; add(20); sfx("coin");
          fx(s, l.x, l.y, "#ffe66d", 14, { max: 160, gravity: 0 });
          float(s, "+20 · Light up", l.x, l.y - 24, "#ffe66d");
        }
      }
      s.light = s.baseLight + s.lamps.filter(l => l.taken).length * 16;
      if (s.lamps.every(l => l.taken) && hit(s.x, s.y, 16, s.exit.x, s.exit.y, 24)) {
        const bonus = 150 + s.level * 25; add(bonus);
        sfx("power");
        float(s, `Floor cleared +${bonus}`, s.exit.x, s.exit.y - 24, "#d6ff64");
        if (s.level >= s.maxLevel) {
          win(`You escaped the dark maze through ${s.maxLevel} floors! Score ${Math.floor(TGO.S.score)}.`);
          return;
        }
        s.level++; buildDarkMaze(s);
        return;
      }
      s.enemyTimer -= dt;
      if (s.enemyTimer <= 0) {
        s.enemyTimer = Math.max(0.18, s.interval - s.level * 0.025);
        const dist = bfsDist(s.grid, { x: Math.floor(s.x / s.cell), y: Math.floor(s.y / s.cell) }, s.cols, s.rows);
        for (const e of s.shadows) {
          let best = { x: e.cx, y: e.cy, d: dist[e.cy]?.[e.cx] ?? 9999 };
          for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = e.cx + ddx, ny = e.cy + ddy;
            if (nx < 0 || ny < 0 || nx >= s.cols || ny >= s.rows || s.grid[ny][nx] === 1) continue;
            const d = dist[ny]?.[nx] ?? 9999;
            if (d >= 0 && d < best.d) best = { x: nx, y: ny, d };
          }
          e.cx = best.x; e.cy = best.y;
        }
      }
      for (const e of s.shadows) {
        e.tx += (e.cx * s.cell - e.tx) * Math.min(1, dt * 6);
        e.ty += (e.cy * s.cell - e.ty) * Math.min(1, dt * 6);
        if (hit(s.x, s.y, 15, e.tx, e.ty, 18)) {
          sfx("hurt"); shake(10);
          end(`A shadow found you on floor ${s.level}. Score ${Math.floor(TGO.S.score)}.`);
          return;
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#05070a"; c.fillRect(0, 0, W, H);
      for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
        const wall = s.grid[y][x] === 1;
        c.fillStyle = wall ? "#1d2839" : "#0c131d";
        c.fillRect(x * s.cell, y * s.cell, s.cell - 1, s.cell - 1);
      }
      const ex = (s.exit.x + 0.5) * s.cell, ey = (s.exit.y + 0.5) * s.cell;
      c.fillStyle = s.lamps.every(l => l.taken) ? "#d6ff64" : "#3d4b5f"; c.beginPath(); c.arc(ex, ey, 15 + (s.lamps.every(l => l.taken) ? Math.sin(TGO.S.time * 5) * 3 : 0), 0, 7); c.fill();
      for (const l of s.lamps) if (!l.taken) {
        c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(l.x, l.y, 8, 0, 7); c.fill();
        c.fillStyle = "#ffe66d30"; c.beginPath(); c.arc(l.x, l.y, 24, 0, 7); c.fill();
      }
      for (const e of s.shadows) { c.fillStyle = "#b06bff"; c.beginPath(); c.arc(e.tx, e.ty, 18, 0, 7); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(e.tx - 5, e.ty - 2, 3, 0, 7); c.arc(e.tx + 5, e.ty - 2, 3, 0, 7); c.fill(); }
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(s.x, s.y, 15, 0, 7); c.fill();
      const g = c.createRadialGradient(s.x, s.y, 24, s.x, s.y, s.light || 230);
      g.addColorStop(0, "rgba(4,6,10,0)"); g.addColorStop(0.62, "rgba(4,6,10,.8)"); g.addColorStop(1, "rgba(4,6,10,.985)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      text(c, `Floor ${s.level}/${s.maxLevel} · Lanterns ${s.lamps.filter(l => !l.taken).length} left`, 20, 18, 13, "#b7c3d4", "left");
    }
  });
  function buildDarkMaze(s) {
    s.cols = 21; s.rows = 13; s.cell = 44;
    s.grid = mazeGrid(s.cols, s.rows);
    s.x = 1.5 * s.cell; s.y = 1.5 * s.cell; s.exit = { x: 1.5 * s.cell, y: 1.5 * s.cell };
    const startDist = bfsDist(s.grid, { x: 1, y: 1 }, s.cols, s.rows);
    const cells = floorCells(s.grid).filter(c => (startDist[c.y][c.x] || 0) > 4);
    const shuffle = list => list.sort(() => Math.random() - 0.5);
    const lamps = shuffle(cells.slice());
    s.lamps = [];
    while (s.lamps.length < 5 && lamps.length) { const p = lamps.pop(); s.lamps.push({ x: (p.x + 0.5) * s.cell, y: (p.y + 0.5) * s.cell, taken: false }); }
    s.shadows = [];
    const count = (s.mode === "nightmare" ? 2 : 1) + Math.min(2, s.level - 1);
    const far = cells.filter(c => (startDist[c.y][c.x] || 0) > 9 && !s.lamps.some(l => Math.floor(l.x / s.cell) === c.x && Math.floor(l.y / s.cell) === c.y));
    for (let i = 0; i < count && far.length; i++) {
      const p = far.splice(ri(0, far.length - 1), 1)[0];
      s.shadows.push({ cx: p.x, cy: p.y, tx: (p.x + 0.5) * s.cell, ty: (p.y + 0.5) * s.cell });
    }
    s.enemyTimer = 0.5; s.light = s.baseLight;
  }
  function blocked(s, x, y) {
    const gx = Math.floor(x / s.cell), gy = Math.floor(y / s.cell);
    if (gx < 0 || gy < 0 || gx >= s.cols || gy >= s.rows) return true;
    return s.grid[gy][gx] === 1;
  }
})();
