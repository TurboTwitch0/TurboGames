/* Original sports and rhythm games. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, roundRect, text, key, add, end } = TGO;

  /* =============================== Penalty Kick =============================== */
  TGO.def({
    id: "penalty-kick", title: "Penalty Kick", genres: ["sports", "arcade"],
    controls: "Move the pointer or aim reticle, then click, tap, or press Space to lock your aim. Click or press Space again to shoot at the power you want. The keeper dives and gets sharper each kick.",
    touch: { dpad: false, action: " ", actionLabel: "KICK" },
    tutorial: [
      "Aim for a corner. Top corners are harder for the keeper to reach.",
      "The power bar swings back and forth. Shoot near the green zone.",
      "Goals in a row build a streak bonus. Watch out for the posts."
    ],
    modes: [
      { id: "5", label: "5 Kicks", desc: "Score 3 or more from five kicks to win the shootout." },
      { id: "10", label: "10 Kicks", desc: "A longer shootout. Score 6 or more to win." },
      { id: "sudden", label: "Sudden Death", desc: "Keep scoring. One miss or save ends the run. The keeper learns fast." }
    ],
    init(s, mode) {
      s.mode = mode || "5";
      s.totalKicks = s.mode === "5" ? 5 : s.mode === "10" ? 10 : Infinity;
      s.phase = "aim"; s.clock = 0; s.shots = 0; s.goals = 0; s.saves = 0; s.streak = 0;
      s.bestStreak = TGO.load("bestStreak", 0);
      s.goalL = 290; s.goalR = 670; s.goalT = 160; s.goalB = 350;
      s.aimX = 480; s.aimY = 220; s.power = 0.5; s.keeperX = 480; s.keeperY = 330;
      s.ballX = 480; s.ballY = 470; s.targetX = 480; s.targetY = 220; s.result = ""; s.resultKind = ""; s.flight = 0; s.resultTimer = 0;
      s.usePointer = false; s.pointerX = 480; s.pointerY = 230; s.keeperRead = 0.3;
    },
    press(s, k) { if (k === " " || k === "enter" || k === "z") kickAction(s); },
    down(s, p) {
      if (s.phase === "aim") { s.aimX = clamp(p.x, s.goalL + 16, s.goalR - 16); s.aimY = clamp(p.y, s.goalT + 14, s.goalB - 14); s.usePointer = true; }
      kickAction(s);
    },
    move(s, p) { if (s.phase === "aim" && p.down) { s.aimX = clamp(p.x, s.goalL + 16, s.goalR - 16); s.aimY = clamp(p.y, s.goalT + 14, s.goalB - 14); s.usePointer = true; } },
    update(s, dt) {
      s.clock += dt;
      if (s.phase === "aim") {
        if (!s.usePointer) {
          s.aimX = s.goalL + 35 + ((Math.sin(s.clock * 2.7) + 1) / 2) * (s.goalR - s.goalL - 70);
          s.aimY = s.goalT + 30 + ((Math.sin(s.clock * 1.9 + 1) + 1) / 2) * 100;
        }
      } else if (s.phase === "power") {
        s.power = (Math.sin(s.clock * 4.6) + 1) / 2;
      } else if (s.phase === "fly") {
        s.flight += dt / 0.42;
        const infl = clamp(s.flight, 0, 1);
        s.ballX = 480 + (s.targetX - 480) * infl;
        s.ballY = 470 + (s.targetY - 470) * infl - Math.sin(infl * Math.PI) * 40;
        if (s.flight >= 1) {
          s.shots += 1;
          const keeperFinalX = 480 + (s.keeperX - 480) * 1.25;
          const keeperFinalY = 290;
          const reachX = 66; const reachY = 100;
          const nearPost = s.targetX < s.goalL + 12 || s.targetX > s.goalR - 12 || s.targetY < s.goalT + 11;
          const saved = !nearPost && Math.abs(s.targetX - clamp(keeperFinalX, s.goalL + 20, s.goalR - 20)) < reachX && Math.abs(s.targetY - keeperFinalY) < reachY;
          if (nearPost) {
            s.result = "Off the woodwork!"; s.resultKind = "post";
            TGO.sfx("bounce"); TGO.shake(4); TGO.fx(s, s.targetX, s.targetY, "#ffffff", 8);
            s.streak = 0;
          } else if (saved) {
            s.result = "Saved!"; s.resultKind = "save"; s.saves += 1; s.streak = 0;
            TGO.sfx("hurt"); TGO.fx(s, keeperFinalX, keeperFinalY + 20, "#ffe66d", 8);
          } else {
            s.result = "Goal!"; s.resultKind = "goal"; s.goals += 1; s.streak += 1;
            const pts = 100 + (s.streak - 1) * 20;
            add(pts);
            if (s.streak > s.bestStreak) { s.bestStreak = s.streak; TGO.save("bestStreak", s.bestStreak); }
            TGO.float(s, s.streak > 1 ? `GOAL +${pts} · STREAK ${s.streak}` : `GOAL +${pts}`, s.targetX, s.targetY - 26, "#d6ff64");
            TGO.sfx("score"); TGO.fx(s, s.targetX, s.targetY, "#d6ff64", 16, { max: 280 }); TGO.shake(3);
          }
          s.phase = "result"; s.resultTimer = 1.05;
        }
      } else if (s.phase === "result") {
        s.resultTimer -= dt;
        if (s.resultTimer <= 0) {
          if (s.mode === "sudden") {
            if (s.resultKind !== "goal") { finishKicks(s, false); return; }
          } else if (s.shots >= s.totalKicks) {
            finishKicks(s, s.goals >= Math.ceil(s.totalKicks / 2));
            return;
          }
          s.phase = "aim"; s.clock = 0; s.ballX = 480; s.ballY = 470; s.result = ""; s.resultKind = "";
          s.keeperY = 330; s.keeperX = 480;
          s.keeperRead = Math.min(0.66, (s.mode === "sudden" ? 0.4 : 0.3) + s.shots * 0.03);
        }
      }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#12351f"); g.addColorStop(0.55, "#1d5232"); g.addColorStop(1, "#173d26"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#f4f7fb"; roundRect(c, s.goalL - 12, s.goalT - 12, s.goalR - s.goalL + 24, s.goalB - s.goalT + 28, 6); c.fill();
      c.fillStyle = "#122018"; c.fillRect(s.goalL, s.goalT, s.goalR - s.goalL, s.goalB - s.goalT);
      c.strokeStyle = "#ffffff44"; c.lineWidth = 1.5;
      for (let x = s.goalL; x <= s.goalR; x += 38) { c.beginPath(); c.moveTo(x, s.goalT); c.lineTo(x, s.goalB); c.stroke(); }
      for (let y = s.goalT; y <= s.goalB; y += 31) { c.beginPath(); c.moveTo(s.goalL, y); c.lineTo(s.goalR, y); c.stroke(); }
      c.strokeStyle = "#f4f7fb"; c.lineWidth = 7; c.beginPath(); c.moveTo(s.goalL - 12, s.goalT); c.lineTo(s.goalL - 12, s.goalB + 10); c.moveTo(s.goalR + 12, s.goalT); c.lineTo(s.goalR + 12, s.goalB + 10); c.moveTo(s.goalL - 12, s.goalT); c.lineTo(s.goalR + 12, s.goalT); c.stroke();
      let kx = 480, ky = 330;
      if (s.phase === "fly" || s.phase === "result") { const f = s.phase === "fly" ? clamp(s.flight, 0, 1) : 1; kx = 480 + (s.keeperX - 480) * Math.min(1, f * 1.4); ky = 330 - Math.min(1, f * 1.4) * 48; }
      c.strokeStyle = "#ffe66d"; c.lineWidth = 12; c.lineCap = "round"; c.beginPath(); c.moveTo(kx - 30, ky); c.lineTo(kx + 30, ky); c.stroke();
      c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(kx, ky - 24, 16, 0, 7); c.fill();
      c.fillStyle = "#6ee7f2"; roundRect(c, kx - 16, ky - 8, 32, 46, 8); c.fill();
      if (s.phase === "aim") {
        c.strokeStyle = "#d6ff64"; c.lineWidth = 4; c.beginPath(); c.arc(s.aimX, s.aimY, 18, 0, 7); c.stroke();
        c.beginPath(); c.moveTo(s.aimX - 28, s.aimY); c.lineTo(s.aimX + 28, s.aimY); c.moveTo(s.aimX, s.aimY - 28); c.lineTo(s.aimX, s.aimY + 28); c.stroke();
      }
      c.fillStyle = "#fff"; c.beginPath(); c.arc(s.ballX, s.ballY, 18, 0, 7); c.fill();
      c.fillStyle = "#1c2633"; [[-6, -4], [7, 2], [-2, 8], [11, -8]].forEach(([dx, dy]) => { c.beginPath(); c.arc(s.ballX + dx, s.ballY + dy, 3.4, 0, 7); c.fill(); });
      if (s.phase === "power") {
        c.fillStyle = "#ffffff28"; roundRect(c, 280, 552, 400, 20, 10); c.fill();
        c.fillStyle = "#8cff9866"; roundRect(c, 280 + 400 * 0.45, 552, 400 * 0.28, 20, 5); c.fill();
        c.fillStyle = s.power > 0.85 ? "#ff6b6b" : "#d6ff64"; roundRect(c, 280, 552, 400 * s.power, 20, 10); c.fill();
        text(c, "POWER — click or press Space to shoot", 480, 588, 13, "#b7c3d4");
      }
      if (s.result) text(c, s.result, 480, 92, 36, s.resultKind === "goal" ? "#d6ff64" : "#ff8fb3");
      const kicks = s.mode === "sudden" ? "Sudden death" : `Kick ${Math.min(s.totalKicks, s.shots + (s.phase === "result" ? 0 : 1))}/${s.totalKicks}`;
      text(c, `${kicks} · Goals ${s.goals} · Streak ${s.streak}`, 22, 28, 15, "#f4f7fb", "left");
      text(c, `Best streak ${s.bestStreak}`, W - 22, 28, 14, "#ffe66d", "right");
    }
  });
  function kickAction(s) {
    if (s.phase === "aim") { s.phase = "power"; s.clock = 0; TGO.sfx("select"); return; }
    if (s.phase === "power") {
      s.phase = "fly"; s.flight = 0; s.targetX = s.aimX; s.targetY = s.aimY;
      const diveRight = Math.random() < s.keeperRead ? s.targetX >= 480 : s.targetX < 480;
      const err = rand(-30, 30);
      s.keeperX = diveRight ? clamp(s.targetX + err, s.goalL + 34, s.goalR - 34) : (diveRight ? s.goalR - 40 : s.goalL + 40);
      s.keeperY = 330;
      TGO.sfx("shoot");
    }
  }
  function finishKicks(s, won) {
    const summary = `${s.goals} goal${s.goals === 1 ? "" : "s"} from ${s.shots} kick${s.shots === 1 ? "" : "s"}${s.mode === "sudden" ? ` · Golden streak ${s.goals}` : ""}. Best streak ${s.bestStreak}.`;
    if (s.mode === "sudden") { end(`Sudden death ended. ${summary}`); return; }
    if (won) TGO.win(`Shootout won! ${summary}`);
    else end(`Shootout lost. ${summary}`);
  }

  /* ================================= Hoops Shot ================================= */
  TGO.def({
    id: "hoops-shot", title: "Hoops Shot", genres: ["sports", "arcade"],
    controls: "Click, tap, or press Space to lock the shot angle, then click or press Space again to set power. Shots from farther away are worth three points. The hoop moves.",
    touch: { dpad: false, action: " ", actionLabel: "SHOOT" },
    tutorial: [
      "The angle swings first, then the power. Two taps or clicks release the ball.",
      "Green dots show the likely arc. Long shots score 3 points.",
      "A swish, with no rim, adds a bonus. Back-to-back baskets build a combo."
    ],
    modes: [
      { id: "60", label: "60 Seconds", desc: "Score as many baskets as you can in one minute. 12 or more wins." },
      { id: "30", label: "30 Seconds", desc: "A fast half-minute challenge. 6 or more wins." },
      { id: "endless", label: "Endless", desc: "No timer. Three misses end the run. Combo points grow." }
    ],
    init(s, mode) {
      s.mode = mode || "60";
      s.timeLimit = s.mode === "60" ? 60 : s.mode === "30" ? 30 : 0;
      s.phase = "aim"; s.clock = 0; s.angle = 62; s.power = 0.6; s.hoopX = 480; s.hoopSpeed = s.mode === "30" ? 1.6 : s.mode === "endless" ? 1.4 : 1.25;
      s.ballX = 170; s.ballY = 520; s.vx = 0; s.vy = 0; s.made = 0; s.shots = 0; s.misses = 0; s.combo = 0; s.maxCombo = 0;
      s.result = ""; s.resultTimer = 0; s.scored = false; s.swish = false; s.three = false;
      s.bestCombo = TGO.load("bestCombo", 0);
    },
    press(s, k) { if (k === " " || k === "enter" || k === "z") shootAction(s); },
    down(s) { shootAction(s); },
    update(s, dt) {
      s.clock += dt;
      s.hoopX = 480 + Math.sin(TGO.S.time * s.hoopSpeed) * 190;
      if (s.phase === "aim") { s.angle = 54 + ((Math.sin(s.clock * 1.9) + 1) / 2) * 28; }
      else if (s.phase === "power") { s.power = (Math.sin(s.clock * 3.7) + 1) / 2; }
      else if (s.phase === "fly") {
        const py = s.ballY, px = s.ballX;
        s.vy += 1250 * dt; s.ballX += s.vx * dt; s.ballY += s.vy * dt;
        if (!s.scored && s.vy > 0 && py <= 204 && s.ballY >= 204) {
          const offset = Math.abs((px + s.ballX) / 2 - s.hoopX);
          if (offset < 42) {
            s.scored = true; s.made += 1; s.combo += 1; s.maxCombo = Math.max(s.maxCombo, s.combo);
            s.swish = offset < 16;
            s.three = s.hoopX - 170 > 400;
            const base = s.three ? 3 : 2;
            const bonus = s.swish ? 1 : 0;
            const comboBonus = Math.min(4, Math.floor((s.combo - 1) / 2));
            const pts = base + bonus + comboBonus;
            add(pts);
            if (s.maxCombo > s.bestCombo) { s.bestCombo = s.maxCombo; TGO.save("bestCombo", s.bestCombo); }
            s.result = `${s.swish ? "Swish!" : "Basket!"} +${pts}${s.combo > 1 ? ` · ×${s.combo}` : ""}`;
            TGO.float(s, `+${pts}`, s.hoopX, 170, "#d6ff64");
            TGO.sfx("score"); TGO.fx(s, s.hoopX, 204, "#ff8a3d", 14, { max: 260 }); TGO.shake(2);
            s.resultTimer = 0.9; s.phase = "result"; return;
          }
        }
        if (s.ballY > H + 50 || s.ballX > W + 60 || s.ballX < -60) {
          if (!s.scored) { s.combo = 0; s.misses += 1; s.result = "Missed"; TGO.sfx("bounce"); }
          s.resultTimer = 0.55; s.phase = "result";
        }
      } else if (s.phase === "result") {
        s.resultTimer -= dt;
        if (s.resultTimer <= 0) {
          if (s.mode === "endless" && s.misses >= 3) { end(`Three misses — ${s.made} basket${s.made === 1 ? "" : "s"} from ${s.shots} shots. Best combo ${s.bestCombo}.`); return; }
          s.phase = "aim"; s.clock = 0; s.result = ""; s.ballX = 170; s.ballY = 520;
        }
      }
      if (s.timeLimit && TGO.S.time >= s.timeLimit && !TGO.S.over) {
        const target = s.timeLimit === 60 ? 12 : 6;
        const msg = `Time! ${s.made} basket${s.made === 1 ? "" : "s"} from ${s.shots} shots. Best combo ${s.maxCombo}.`;
        if (s.made >= target) TGO.win(msg); else end(msg);
      }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#24131a"); g.addColorStop(1, "#0f0b10"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#3a2118"; c.fillRect(0, 470, W, H - 470);
      c.strokeStyle = "#ffffff20"; c.lineWidth = 2; for (let x = 40; x < W; x += 90) { c.beginPath(); c.moveTo(x, 470); c.lineTo(x * 0.7 + 120, H); c.stroke(); }
      c.fillStyle = "#e8eef5"; c.fillRect(s.hoopX - 55, 120, 110, 62); c.strokeStyle = "#ff6b6b"; c.lineWidth = 5; c.strokeRect(s.hoopX - 55, 120, 110, 62);
      c.strokeStyle = "#ff8a3d"; c.lineWidth = 8; c.beginPath(); c.moveTo(s.hoopX - 46, 200); c.lineTo(s.hoopX + 46, 200); c.stroke();
      c.strokeStyle = "#ffffff77"; c.lineWidth = 2; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(s.hoopX - 44 + i * 14.5, 203); c.lineTo(s.hoopX - 30 + i * 10, 255); c.stroke(); }
      if (s.phase === "aim" || s.phase === "power") {
        const a = s.angle * Math.PI / 180; const sp = 430 + s.power * 560;
        let px = 170, py = 520, vx = Math.cos(a) * sp, vy = -Math.sin(a) * sp;
        for (let i = 0; i < 16; i++) {
          px += vx * 0.055; py += vy * 0.055; vy += 1250 * 0.055;
          if (py > 560) break;
          c.fillStyle = `rgba(214,255,100,${0.65 - i * 0.035})`; c.beginPath(); c.arc(px, py, 3.5, 0, 7); c.fill();
        }
      }
      c.fillStyle = "#ff8a3d"; c.beginPath(); c.arc(s.ballX, s.ballY, 20, 0, 7); c.fill();
      c.strokeStyle = "#7a3514"; c.lineWidth = 2.5; c.beginPath(); c.arc(s.ballX, s.ballY, 20, 0, 7); c.moveTo(s.ballX - 20, s.ballY); c.lineTo(s.ballX + 20, s.ballY); c.moveTo(s.ballX, s.ballY - 20); c.lineTo(s.ballX, s.ballY + 20); c.stroke();
      if (s.phase === "aim" || s.phase === "power") {
        const a = s.angle * Math.PI / 180; const len = 70 + (s.phase === "power" ? s.power * 80 : 50);
        c.strokeStyle = "#d6ff64"; c.lineWidth = 5; c.beginPath(); c.moveTo(170, 520); c.lineTo(170 + Math.cos(a) * len, 520 - Math.sin(a) * len); c.stroke();
        c.fillStyle = "#d6ff64"; c.beginPath(); c.arc(170 + Math.cos(a) * len, 520 - Math.sin(a) * len, 7, 0, 7); c.fill();
      }
      if (s.phase === "power") { c.fillStyle = "#ffffff28"; roundRect(c, 280, 560, 400, 18, 9); c.fill(); c.fillStyle = "#ff8a3d"; roundRect(c, 280, 560, 400 * s.power, 18, 9); c.fill(); text(c, "POWER — click or press Space to shoot", 480, 588, 13, "#b7c3d4"); }
      if (s.result) text(c, s.result, 480, 78, 30, s.scored ? "#d6ff64" : "#ff8fb3");
      if (s.timeLimit) text(c, `Time ${Math.max(0, Math.ceil(s.timeLimit - TGO.S.time))}s · Baskets ${s.made}`, 22, 28, 16, "#ffe66d", "left");
      else text(c, `Misses ${s.misses}/3 · Baskets ${s.made}`, 22, 28, 16, "#ffe66d", "left");
      if (s.combo > 1) text(c, `Combo ×${s.combo}`, W - 22, 28, 16, "#d6ff64", "right");
    }
  });
  function shootAction(s) {
    if (s.phase === "aim") { s.phase = "power"; s.clock = 0; TGO.sfx("select"); }
    else if (s.phase === "power") {
      const a = s.angle * Math.PI / 180; const speed = 430 + s.power * 560;
      s.vx = Math.cos(a) * speed; s.vy = -Math.sin(a) * speed;
      s.phase = "fly"; s.ballX = 170; s.ballY = 520; s.scored = false; s.shots += 1; TGO.sfx("shoot");
      TGO.fx(s, 170, 520, "#ff8a3d", 5);
    }
  }

  /* ================================ Air Hockey ================================ */
  TGO.def({
    id: "air-hockey", title: "Air Hockey Duel", genres: ["sports", "multiplayer", "arcade"],
    controls: "Player 1: W / S or drag the left half. Player 2: Up / Down arrows or drag the right half. In single-player the right mallet is a computer until you use its keys. First to 7 goals wins.",
    touch: { dpad: false, action: false },
    tutorial: [
      "Drag your mallet into the puck to smack it across the table.",
      "Hit the puck while moving for extra speed. Guard your own goal mouth.",
      "Use the 2 Players mode for a local match on one device."
    ],
    modes: [
      { id: "cpu", label: "Vs CPU", desc: "Face a steady computer opponent. First to 7 goals wins." },
      { id: "hard", label: "Vs CPU Hard", desc: "A faster, more accurate computer opponent." },
      { id: "2p", label: "2 Players", desc: "Local multiplayer: W/S on the left, arrow keys on the right." }
    ],
    init(s, mode) {
      s.mode = mode || "cpu";
      s.lp = { x: 110, y: 300, ty: 300, py: 300 }; s.rp = { x: W - 110, y: 300, ty: 300, py: 300 };
      s.puck = { x: W / 2, y: H / 2, vx: 0, vy: 0 }; s.ls = 0; s.rs = 0; s.serve = 0.8; s.serveDir = 1;
      s.rightUsed = s.mode === "2p"; s.mouseL = null; s.mouseR = null; s.cpuSpeed = s.mode === "hard" ? 400 : 270; s.cpuTrack = s.mode === "hard" ? 20 : 13;
      s.rally = 0; s.hitCool = 0; s.best = TGO.load("bestRally", 0);
    },
    key(s, k, down) {
      if (s.mode !== "2p" && down && (k === "arrowup" || k === "arrowdown")) s.rightUsed = true;
    },
    move(s, p) {
      if (!p.down) return;
      if (p.x < W / 2) { s.mouseL = clamp(p.y, 110, H - 110); } else { s.mouseR = clamp(p.y, 110, H - 110); s.rightUsed = true; }
    },
    update(s, dt) {
      const sp = 560;
      s.lp.py = s.lp.y; s.rp.py = s.rp.y;
      if (s.mouseL !== null) { s.lp.ty = s.mouseL; s.mouseL = null; }
      else { if (key("w")) s.lp.ty -= sp * dt; if (key("s")) s.lp.ty += sp * dt; }
      if (s.mouseR !== null) { s.rp.ty = s.mouseR; s.mouseR = null; }
      else if (s.rightUsed) { if (key("arrowup")) s.rp.ty -= sp * dt; if (key("arrowdown")) s.rp.ty += sp * dt; }
      else {
        const target = s.puck.y + rand(-8, 8);
        s.rp.ty += clamp(target - s.rp.ty, -s.cpuSpeed * dt, s.cpuSpeed * dt);
      }
      s.lp.ty = clamp(s.lp.ty, 112, H - 112); s.rp.ty = clamp(s.rp.ty, 112, H - 112);
      s.lp.y += (s.lp.ty - s.lp.y) * Math.min(1, dt * 20); s.rp.y += (s.rp.ty - s.rp.y) * Math.min(1, dt * 20);
      const lvy = (s.lp.y - s.lp.py) / Math.max(dt, 0.001), rvy = (s.rp.y - s.rp.py) / Math.max(dt, 0.001);
      const p = s.puck;
      if (s.serve > 0) {
        s.serve -= dt; p.x = W / 2; p.y = H / 2; p.vx = 0; p.vy = 0;
        if (s.serve <= 0) {
          p.vx = 310 * s.serveDir; p.vy = rand(-170, 170);
          TGO.sfx("tick");
        }
        return;
      }
      s.hitCool = Math.max(0, s.hitCool - dt);
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.y < 52) { p.y = 52; p.vy = Math.abs(p.vy); TGO.sfx("bounce"); }
      if (p.y > H - 52) { p.y = H - 52; p.vy = -Math.abs(p.vy); TGO.sfx("bounce"); }
      for (const [mallet, side, mvy] of [[s.lp, 1, lvy], [s.rp, -1, rvy]]) {
        const dx = p.x - mallet.x, dy = p.y - mallet.y, d = Math.hypot(dx, dy) || 1;
        if (d < 52) {
          const nx = dx / d, ny = dy / d;
          p.x = mallet.x + nx * 53; p.y = mallet.y + ny * 53;
          const spd = Math.min(700, Math.hypot(p.vx, p.vy) * 1.07 + 30 + Math.abs(mvy) * 0.2);
          p.vx = nx * spd + side * Math.abs(ny) * 20;
          p.vy = ny * spd + clamp(mvy * 0.35, -260, 260);
          if (side === 1 && p.vx < 140) p.vx = 140;
          if (side === -1 && p.vx > -140) p.vx = -140;
          if (s.hitCool <= 0) {
            s.hitCool = 0.12; s.rally += 1;
            if (s.rally > s.best) { s.best = s.rally; TGO.save("bestRally", s.best); }
            TGO.sfx("hit"); TGO.fx(s, p.x, p.y, side === 1 ? "#ff6b6b" : "#6ee7f2", 6, { max: 180 });
          }
        }
      }
      if (p.x < 44) {
        if (Math.abs(p.y - 300) < 86) { s.rs += 1; TGO.sfx("score"); TGO.fx(s, 40, p.y, "#ff6b6b", 16); TGO.shake(3); if (checkAirWin(s)) return; resetPuck(s, 1); }
        else { p.x = 44; p.vx = Math.abs(p.vx); TGO.sfx("bounce"); }
      }
      if (p.x > W - 44) {
        if (Math.abs(p.y - 300) < 86) { s.ls += 1; TGO.sfx("score"); TGO.fx(s, W - 40, p.y, "#6ee7f2", 16); TGO.shake(3); if (checkAirWin(s)) return; resetPuck(s, -1); }
        else { p.x = W - 44; p.vx = -Math.abs(p.vx); TGO.sfx("bounce"); }
      }
    },
    draw(s, c) {
      c.fillStyle = "#081019"; c.fillRect(0, 0, W, H);
      roundRect(c, 24, 28, W - 48, H - 56, 26); c.fillStyle = "#10263c"; c.fill(); c.strokeStyle = "#3b6fa0"; c.lineWidth = 5; c.stroke();
      c.strokeStyle = "#ffffff2c"; c.lineWidth = 3; c.beginPath(); c.moveTo(W / 2, 44); c.lineTo(W / 2, H - 44); c.stroke();
      c.beginPath(); c.arc(W / 2, H / 2, 78, 0, 7); c.stroke();
      c.fillStyle = "#05090f"; c.fillRect(14, 222, 26, 156); c.fillRect(W - 40, 222, 26, 156);
      c.strokeStyle = "#6ee7f2"; c.lineWidth = 4; c.beginPath(); c.moveTo(40, 222); c.lineTo(40, 378); c.stroke();
      c.strokeStyle = "#ff8fb3"; c.beginPath(); c.moveTo(W - 40, 222); c.lineTo(W - 40, 378); c.stroke();
      c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(s.lp.x, s.lp.y, 33, 0, 7); c.fill(); c.fillStyle = "#ffd0d0"; c.beginPath(); c.arc(s.lp.x - 8, s.lp.y - 9, 10, 0, 7); c.fill();
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(s.rp.x, s.rp.y, 33, 0, 7); c.fill(); c.fillStyle = "#d6fbff"; c.beginPath(); c.arc(s.rp.x - 8, s.rp.y - 9, 10, 0, 7); c.fill();
      c.fillStyle = "#f4f7fb"; c.beginPath(); c.arc(s.puck.x, s.puck.y, 21, 0, 7); c.fill(); c.strokeStyle = "#0b1018"; c.lineWidth = 3; c.stroke();
      text(c, String(s.ls), 260, 58, 30, "#ff6b6b"); text(c, String(s.rs), W - 260, 58, 30, "#6ee7f2");
      text(c, "First to 7", W / 2, 58, 14, "#8fa0b8");
      text(c, s.mode === "2p" ? "P2: arrows" : (s.rightUsed ? "P2: arrows" : "CPU"), W - 60, H - 36, 12, "#8fa0b8", "right");
      if (s.mode !== "2p") text(c, `Rally best ${s.best}`, 60, H - 36, 12, "#6f8199", "left");
      if (s.serve > 0) text(c, "Get ready...", W / 2, 300, 16, "#d6ff64");
    }
  });
  function checkAirWin(s) {
    if (s.ls >= 7) { TGO.win(`Player 1 wins ${s.ls}–${s.rs}!`); return true; }
    if (s.rs >= 7) {
      const label = s.mode === "2p" ? "Player 2" : "CPU";
      TGO.end(`${label} wins ${s.rs}–${s.ls}!`);
      return true;
    }
    return false;
  }
  function resetPuck(s, dir) { s.serve = 0.9; s.puck = { x: W / 2, y: H / 2, vx: 0, vy: 0 }; s.serveDir = dir; s.rally = 0; }

  /* ================================= Darts 3000 ================================= */
  TGO.def({
    id: "darts-3000", title: "Darts 3000", genres: ["sports", "arcade"],
    controls: "Click or tap the board to throw a dart. Each wedge scores its number, the narrow outer ring doubles it, the narrow inner ring triples it, and the bulls score 25 and 50.",
    touch: { dpad: false, action: false },
    tutorial: [
      "Aim for the thin triple ring to score three times the wedge value.",
      "Inner bull is 50. Outer bull is 25.",
      "Moving Board mode shifts the board side to side. Lead your throw."
    ],
    modes: [
      { id: "12", label: "12 Darts", desc: "Score attack with twelve darts. Reach 320 to win." },
      { id: "9", label: "9 Darts", desc: "Nine quick darts. Reach 240 to win." },
      { id: "moving", label: "Moving Board", desc: "Twelve darts on a swaying board. Reach 320 to win." }
    ],
    init(s, mode) {
      s.mode = mode || "12";
      s.dartsLeft = s.mode === "9" ? 9 : 12;
      s.totalDarts = s.dartsLeft;
      s.target = s.mode === "9" ? 240 : 320;
      s.sectors = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
      s.thrown = []; s.last = null; s.flash = 0; s.cx = 480; s.cy = 286;
      s.best = TGO.load("best", 0); s.aim = { x: 480, y: 286 };
      s.done = false; s.moving = s.mode === "moving";
    },
    move(s, p) { s.aim.x = p.x; s.aim.y = p.y; },
    down(s, p) {
      if (s.done || s.dartsLeft <= 0) return;
      const cx = s.cx, cy = s.cy;
      const dx = p.x - cx, dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      let pts = 0, label = "Miss";
      if (d <= 12) { pts = 50; label = "BULL 50"; }
      else if (d <= 30) { pts = 25; label = "25"; }
      else if (d <= 210) {
        const ang = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
        const idx = Math.floor(ang / (Math.PI * 2 / 20)) % 20;
        const base = s.sectors[idx];
        if (d >= 196 && d <= 208) { pts = base * 2; label = `D${base}`; }
        else if (d >= 96 && d <= 104) { pts = base * 3; label = `T${base}`; }
        else { pts = base; label = String(base); }
        if (d > 208) { pts = 0; label = "Miss"; }
      }
      s.thrown.push({ x: p.x, y: p.y });
      s.dartsLeft -= 1; s.last = { pts, label }; s.flash = 0.5;
      if (pts) {
        add(pts);
        if (TGO.S.score > s.best) { s.best = Math.floor(TGO.S.score); TGO.save("best", s.best); }
        TGO.float(s, label + " +" + pts, p.x, p.y - 24, pts >= 40 ? "#ffe66d" : "#d6ff64");
        TGO.sfx(pts >= 40 ? "power" : "score");
        TGO.fx(s, p.x, p.y, pts >= 40 ? "#ffe66d" : "#8cff98", pts >= 40 ? 10 : 5);
        if (pts >= 40) TGO.shake(3);
      } else {
        TGO.sfx("bounce");
      }
      if (s.dartsLeft <= 0) { s.done = true; finishDarts(s); }
    },
    update(s, dt) {
      if (s.moving) s.cx = 480 + Math.sin(TGO.S.time * 0.9) * 42;
      s.flash = Math.max(0, s.flash - dt);
    },
    draw(s, c) {
      c.fillStyle = "#0d1119"; c.fillRect(0, 0, W, H);
      const cx = s.cx, cy = s.cy;
      c.fillStyle = "#151c28"; roundRect(c, cx - 240, cy - 240, 480, 480, 24); c.fill();
      for (let i = 0; i < 20; i++) {
        const a0 = i * Math.PI / 10 - Math.PI / 2 - Math.PI / 20, a1 = a0 + Math.PI / 10;
        c.fillStyle = i % 2 ? "#202b3d" : "#e8d9b8";
        c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, 210, a0, a1); c.closePath(); c.fill();
        const mid = (a0 + a1) / 2;
        text(c, s.sectors[i], cx + Math.cos(mid) * 225, cy + Math.sin(mid) * 225, 14, "#b7c6d8");
      }
      const ring = (r0, r1, color) => { c.beginPath(); c.arc(cx, cy, r1, 0, 7); c.arc(cx, cy, r0, 0, 7, true); c.fillStyle = color; c.fill("evenodd"); };
      ring(196, 208, "#ff6b6b"); ring(96, 104, "#8cff98");
      ring(30, 42, "#8cff98"); ring(0, 12, "#ff6b6b");
      c.fillStyle = "#8cff9844"; c.beginPath(); c.arc(cx, cy, 30, 0, 7); c.fill();
      c.fillStyle = "#0b1018aa"; c.beginPath(); c.arc(cx, cy, 12, 0, 7); c.fill();
      c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(cx, cy, 7, 0, 7); c.fill();
      c.strokeStyle = "#ffffff22"; c.lineWidth = 1.5;
      for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10 - Math.PI / 2 - Math.PI / 20; c.beginPath(); c.moveTo(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42); c.lineTo(cx + Math.cos(a) * 232, cy + Math.sin(a) * 232); c.stroke(); }
      for (const d of s.thrown) { c.strokeStyle = "#f4f7fb"; c.lineWidth = 4; c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x + 16, d.y + 26); c.stroke(); c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(d.x, d.y, 5, 0, 7); c.fill(); }
      if (s.dartsLeft > 0) {
        c.strokeStyle = "#d6ff64"; c.lineWidth = 2; c.beginPath(); c.moveTo(s.aim.x - 12, s.aim.y); c.lineTo(s.aim.x + 12, s.aim.y); c.moveTo(s.aim.x, s.aim.y - 12); c.lineTo(s.aim.x, s.aim.y + 12); c.stroke();
      }
      if (s.last) text(c, s.last.label, 480, 560, 22, s.flash > 0 ? "#d6ff64" : "#8fa0b8");
      text(c, `Darts ${s.dartsLeft}/${s.totalDarts} · Target ${s.target}`, 22, 28, 15, "#d6ff64", "left");
      const pct = clamp(TGO.S.score / s.target, 0, 1);
      c.fillStyle = "#1b2638"; roundRect(c, W / 2 - 100, 20, 200, 12, 6); c.fill();
      c.fillStyle = pct >= 1 ? "#8cff98" : "#d6ff64"; roundRect(c, W / 2 - 100, 20, 200 * pct, 12, 6); c.fill();
      text(c, `Best ${s.best}`, W - 22, 28, 14, "#ffe66d", "right");
    }
  });
  function finishDarts(s) {
    const won = TGO.S.score >= s.target;
    const msg = `${Math.floor(TGO.S.score)} points with ${s.totalDarts} darts. Best ${s.best}.`;
    if (won) TGO.win(`Target beaten! ${msg}`); else end(`So close! ${msg}`);
  }

  /* ================================= Rhythm Tap ================================= */
  TGO.def({
    id: "rhythm-tap", title: "Rhythm Tap", genres: ["rhythm", "arcade"],
    controls: "Press D, F, J, K when notes reach the line, or tap a lane on a touch screen. Burn with a combo for bonus points and hit Perfect for the best accuracy.",
    touch: { dpad: false, action: false },
    tutorial: [
      "Notes travel down four lanes. Press the key for that lane as a note crosses the line.",
      "D F J K map to the four lanes. On touch, tap the lane.",
      "Perfect hits score more. Missed notes break your combo."
    ],
    modes: [
      { id: "normal", label: "Normal", desc: "A 45-second song at a steady pace." },
      { id: "fast", label: "Fast", desc: "A 40-second high-tempo song. Faster notes and tighter timing." },
      { id: "endless", label: "Endless", desc: "Keep going until you miss 10 notes or reach 90 seconds." }
    ],
    init(s, mode) {
      s.mode = mode || "normal";
      s.lanes = 4; s.ox = (W - 400) / 2; s.laneW = 100; s.hitY = 474;
      s.speed = s.mode === "fast" ? 560 : 470;
      s.colors = ["#ff6b6b", "#6ee7f2", "#ffe66d", "#8cff98"];
      s.keysLabel = ["D", "F", "J", "K"];
      s.flash = [-1, -1, -1, -1];
      s.notes = buildChart(s);
      s.hits = 0; s.perfects = 0; s.misses = 0; s.combo = 0; s.maxCombo = 0; s.accSum = 0; s.judged = 0;
      s.judge = null; s.judgeT = 0; s.finished = false; s.endTime = s.notes.length ? s.notes[s.notes.length - 1].time + 1.1 : 30;
      if (s.mode === "endless") s.endTime = 90;
      s.bestAcc = TGO.load("bestAcc", 0);
    },
    press(s, k) {
      const lane = { d: 0, f: 1, j: 2, k: 3 }[k];
      if (lane !== undefined) hitLane(s, lane);
    },
    down(s, p) {
      const lane = Math.floor((p.x - s.ox) / s.laneW);
      if (lane >= 0 && lane < 4 && p.y > 80) hitLane(s, lane);
    },
    update(s, dt) {
      if (s.finished) return;
      const now = TGO.S.time;
      for (let i = 0; i < 4; i++) if (s.flash[i] > 0) s.flash[i] -= dt;
      if (s.judgeT > 0) { s.judgeT -= dt; if (s.judgeT <= 0) s.judge = null; }
      for (const n of s.notes) {
        if (n.done) continue;
        if (now - n.time > 0.22) {
          n.done = true; n.missed = true; s.misses += 1; s.combo = 0; s.judged += 1;
          s.judge = { label: "Miss", color: "#ff8fb3" }; s.judgeT = 0.4;
          TGO.sfx("tick", -5); TGO.shake(2);
        }
      }
      if (s.mode === "endless" && s.misses >= 10) { finishRhythm(s, false); return; }
      if (now >= s.endTime) {
        const acc = s.judged ? s.accSum / s.judged : 0;
        if (s.judged > 0) finishRhythm(s, acc >= 0.78 && s.misses <= 8);
      }
    },
    draw(s, c) {
      c.fillStyle = "#0b0e19"; c.fillRect(0, 0, W, H);
      const now = TGO.S.time;
      const beat = (now * (s.mode === "fast" ? 140 : 110) / 60) % 1;
      c.fillStyle = `rgba(255,255,255,${0.03 + (1 - beat) * 0.05})`;
      for (let i = 0; i < 4; i++) { const x = s.ox + i * s.laneW; if (s.flash[i] > 0) { c.fillStyle = s.colors[i] + "44"; c.fillRect(x, 0, s.laneW, H); } c.fillStyle = i % 2 ? "#111828" : "#0e1422"; c.fillRect(x, 0, s.laneW, H); if (s.flash[i] > 0) { c.fillStyle = s.colors[i] + "33"; c.fillRect(x, 0, s.laneW, H); } c.strokeStyle = "#ffffff12"; c.lineWidth = 1; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      c.strokeStyle = `rgba(255,255,255,${0.06 + (1 - beat) * 0.1})`; c.lineWidth = 2; c.beginPath(); c.moveTo(s.ox, s.hitY); c.lineTo(s.ox + 400, s.hitY); c.stroke();
      for (let i = 0; i < 4; i++) {
        const x = s.ox + i * s.laneW;
        roundRect(c, x + 32, s.hitY - 10, 36, 34, 9); c.strokeStyle = s.colors[i]; c.lineWidth = 3; c.stroke();
        text(c, s.keysLabel[i], x + 50, s.hitY + 7, 15, s.colors[i]);
      }
      for (const n of s.notes) {
        if (n.done) continue;
        const y = s.hitY + (n.time - now) * s.speed;
        if (y < -50 || y > H + 40) continue;
        const x = s.ox + n.lane * s.laneW + 16;
        roundRect(c, x, y - 14, s.laneW - 32, 28, 10); c.fillStyle = s.colors[n.lane]; c.fill();
        c.fillStyle = "#ffffff55"; roundRect(c, x + 6, y - 9, s.laneW - 44, 6, 3); c.fill();
      }
      if (s.judge) text(c, s.judge.label, W / 2, 230, 34, s.judge.color, "center", 800);
      text(c, s.mode === "endless" ? `Time ${Math.max(0, Math.ceil(90 - now))}s` : `Time ${Math.max(0, Math.ceil(Math.max(0, s.endTime - 1.1 - now)))}s`, 22, 28, 16, "#d6ff64", "left");
      if (s.combo > 1) text(c, `Combo ×${s.combo}`, W / 2, 68, 30, "#ffe66d");
      text(c, `${s.hits} hits · ${s.misses} misses · ${s.maxCombo} max combo`, W - 22, 28, 13, "#8fa0b8", "right");
      if (s.mode === "endless") text(c, `Misses left ${Math.max(0, 10 - s.misses)}`, 22, 56, 13, "#ff8fb3", "left");
    }
  });
  function buildChart(s) {
    const bpm = s.mode === "fast" ? 140 : 110;
    const stepDur = 60 / bpm / 2;
    const duration = s.mode === "fast" ? 40 : s.mode === "endless" ? 90 : 45;
    const notes = [];
    let seed = Math.floor(Math.random() * 1e9) + 7;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const patterns = [
      [0, 1, 2, 3], [0, 2, 1, 3], [3, 2, 1, 0], [1, 1, 2, 2], [0, 3, 1, 2], [2, 3, 1, 0, 1, 2], [0, 0, 2, 3, 1, 2]
    ];
    let pat = patterns[Math.floor(rnd() * patterns.length)];
    let pi = 0;
    const totalSteps = Math.floor(duration / stepDur);
    for (let step = 4; step < totalSteps; step++) {
      if (s.mode === "endless" && step > 4 && step % 64 === 0) pat = patterns[Math.floor(rnd() * patterns.length)];
      const lane = pat[pi % pat.length]; pi++;
      if (step % 32 === 31) continue;
      notes.push({ time: step * stepDur, lane, done: false, missed: false });
      if (rnd() < (s.mode === "fast" ? 0.22 : 0.12) && step > 8) {
        notes.push({ time: step * stepDur, lane: (lane + 1 + Math.floor(rnd() * 2)) % 4, done: false, missed: false });
      }
    }
    return notes;
  }
  function hitLane(s, lane) {
    if (s.finished) return;
    s.flash[lane] = 0.16;
    const now = TGO.S.time;
    let best = null;
    for (const n of s.notes) {
      if (n.done || n.lane !== lane) continue;
      const diff = Math.abs(n.time - now);
      if (diff <= 0.24 && (!best || diff < Math.abs(best.time - now))) best = n;
    }
    if (!best) { s.combo = 0; TGO.sfx("tick", -8); return; }
    const diff = Math.abs(best.time - now);
    best.done = true; s.hits += 1; s.combo += 1; s.maxCombo = Math.max(s.maxCombo, s.combo); s.judged += 1;
    const perfect = diff <= 0.075;
    if (perfect) { s.perfects += 1; s.accSum += 1; } else { s.accSum += 0.6; }
    const mult = 1 + Math.min(3, Math.floor(s.combo / 10)) * 0.25;
    add(Math.round((perfect ? 30 : 15) * mult));
    s.judge = { label: perfect ? "Perfect!" : "Good", color: perfect ? "#d6ff64" : "#8cff98" }; s.judgeT = 0.35;
    TGO.sfx("hit", [0, 4, 7, 12][lane]);
    TGO.fx(s, s.ox + lane * s.laneW + s.laneW / 2, s.hitY, s.colors[lane], perfect ? 9 : 5, { angle: -Math.PI / 2, spread: 0.9, max: 180 });
  }
  function finishRhythm(s, won) {
    if (s.finished) return;
    s.finished = true;
    const acc = s.judged ? s.accSum / s.judged : 0;
    if (acc > s.bestAcc) { s.bestAcc = acc; TGO.save("bestAcc", acc); }
    const msg = `Accuracy ${Math.round(acc * 100)}% · ${s.perfects} perfect · Max combo ${s.maxCombo} · ${s.misses} misses.`;
    if (won) TGO.win(`Song cleared! ${msg}`); else end(`Song ended. ${msg}`);
  }
})();
