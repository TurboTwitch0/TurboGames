/* Original sports and rhythm games. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, roundRect, text, key, add, end } = TGO;

  TGO.def({
    id: "penalty-kick", title: "Penalty Kick", genres: ["sports", "arcade"],
    controls: "Click, tap, or press Space to lock your aim, then click again to set power and shoot. The keeper dives to one side. Score as many as you can from five kicks.",
    touch: { dpad: false, action: " ", actionLabel: "KICK" },
    init(s) { s.phase = "aim"; s.clock = 0; s.shots = 0; s.goals = 0; s.goalL = 290; s.goalR = 670; s.goalT = 160; s.goalB = 350; s.aimX = 480; s.aimY = 220; s.power = 0.5; s.keeperX = 480; s.ballX = 480; s.ballY = 470; s.targetX = 480; s.targetY = 220; s.result = ""; s.flight = 0; s.resultTimer = 0; },
    press(s, k) { if (k === " " || k === "enter" || k === "z") this.kick(s); },
    down(s) { this.kick(s); },
    kick(s) {
      if (s.phase === "aim") { s.phase = "power"; s.clock = 0; }
      else if (s.phase === "power") {
        s.phase = "fly"; s.flight = 0; s.keeperX = rand(s.goalL + 30, s.goalR - 30); s.keeperDir = s.keeperX < 480 ? -1 : 1; s.targetX = s.aimX; s.targetY = s.aimY;
      }
    },
    update(s, dt) {
      s.clock += dt;
      if (s.phase === "aim") {
        s.aimX = s.goalL + 35 + ((Math.sin(s.clock * 2.7) + 1) / 2) * (s.goalR - s.goalL - 70);
        s.aimY = s.goalT + 30 + ((Math.sin(s.clock * 1.9 + 1) + 1) / 2) * 100;
      } else if (s.phase === "power") {
        s.power = (Math.sin(s.clock * 4.6) + 1) / 2;
      } else if (s.phase === "fly") {
        s.flight += dt / 0.42;
        const infl = clamp(s.flight, 0, 1);
        s.ballX = 480 + (s.targetX - 480) * infl;
        s.ballY = 470 + (s.targetY - 470) * infl - Math.sin(infl * Math.PI) * 40;
        if (s.flight >= 1) {
          s.shots += 1;
          const saved = Math.abs(s.targetX - s.keeperX) < 78 && Math.random() < 0.86 + s.power * 0.05;
          if (!saved) { s.goals += 1; add(1); s.result = "Goal!"; } else { s.result = "Saved!"; }
          s.phase = "result"; s.resultTimer = 1.05;
        }
      } else if (s.phase === "result") {
        s.resultTimer -= dt;
        if (s.resultTimer <= 0) {
          if (s.shots >= 5) { end(`${s.goals} goal${s.goals === 1 ? "" : "s"} from 5 penalties.`); return; }
          s.phase = "aim"; s.clock = 0; s.ballX = 480; s.ballY = 470; s.result = "";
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
      if (s.phase === "aim") { c.strokeStyle = "#d6ff64"; c.lineWidth = 4; c.beginPath(); c.arc(s.aimX, s.aimY, 18, 0, 7); c.stroke(); c.beginPath(); c.moveTo(s.aimX - 28, s.aimY); c.lineTo(s.aimX + 28, s.aimY); c.moveTo(s.aimX, s.aimY - 28); c.lineTo(s.aimX, s.aimY + 28); c.stroke(); }
      c.fillStyle = "#fff"; c.beginPath(); c.arc(s.ballX, s.ballY, 18, 0, 7); c.fill();
      c.fillStyle = "#1c2633"; [[-6, -4], [7, 2], [-2, 8], [11, -8]].forEach(([dx, dy]) => { c.beginPath(); c.arc(s.ballX + dx, s.ballY + dy, 3.4, 0, 7); c.fill(); });
      if (s.phase === "power") { c.fillStyle = "#ffffff28"; roundRect(c, 280, 552, 400, 20, 10); c.fill(); c.fillStyle = s.power > 0.75 ? "#ff6b6b" : "#d6ff64"; roundRect(c, 280, 552, 400 * s.power, 20, 10); c.fill(); text(c, "POWER — click to shoot", 480, 588, 13, "#b7c3d4"); }
      if (s.result) text(c, s.result, 480, 92, 42, s.result === "Goal!" ? "#d6ff64" : "#ff8fb3");
      text(c, `Kick ${Math.min(5, s.shots + (s.phase === "result" ? 0 : 1))}/5 · Goals ${s.goals}`, 22, 28, 16, "#f4f7fb", "left");
      text(c, "●".repeat(s.goals) + "○".repeat(Math.max(0, s.shots - s.goals)), W - 22, 28, 17, "#ffe66d", "right");
    }
  });

  TGO.def({
    id: "hoops-shot", title: "Hoops Shot", genres: ["sports", "arcade"],
    controls: "Click, tap, or press Space to lock the shot angle, then click again to set power. The hoop moves across the court. Score as many baskets as you can in 60 seconds.",
    touch: { dpad: false, action: " ", actionLabel: "SHOOT" },
    init(s) { s.phase = "aim"; s.clock = 0; s.angle = 62; s.power = 0.6; s.hoopX = 480; s.ballX = 170; s.ballY = 520; s.vx = 0; s.vy = 0; s.made = 0; s.shots = 0; s.result = ""; s.resultTimer = 0; s.scored = false; },
    press(s, k) { if (k === " " || k === "enter" || k === "z") this.shoot(s); },
    down(s) { this.shoot(s); },
    shoot(s) {
      if (s.phase === "aim") { s.phase = "power"; s.clock = 0; }
      else if (s.phase === "power") {
        const a = s.angle * Math.PI / 180; const speed = 430 + s.power * 560;
        s.vx = Math.cos(a) * speed; s.vy = -Math.sin(a) * speed;
        s.phase = "fly"; s.ballX = 170; s.ballY = 520; s.scored = false; s.shots += 1;
      }
    },
    update(s, dt) {
      s.clock += dt; s.hoopX = 480 + Math.sin(TGO.S.time * 1.25) * 190;
      if (s.phase === "aim") { s.angle = 54 + ((Math.sin(s.clock * 1.9) + 1) / 2) * 28; }
      else if (s.phase === "power") { s.power = (Math.sin(s.clock * 3.7) + 1) / 2; }
      else if (s.phase === "fly") {
        const py = s.ballY, px = s.ballX;
        s.vy += 1250 * dt; s.ballX += s.vx * dt; s.ballY += s.vy * dt;
        if (!s.scored && s.vy > 0 && py <= 204 && s.ballY >= 204 && Math.abs((px + s.ballX) / 2 - s.hoopX) < 40) {
          s.scored = true; s.made += 1; add(2); s.result = pick(["Swish! +2", "Basket! +2", "Nothing but net! +2"]); s.resultTimer = 0.9; s.phase = "result"; return;
        }
        if (s.ballY > H + 50 || s.ballX > W + 60 || s.ballX < -60) { s.result = "Missed"; s.resultTimer = 0.55; s.phase = "result"; }
      } else if (s.phase === "result") {
        s.resultTimer -= dt;
        if (s.resultTimer <= 0) { s.phase = "aim"; s.clock = 0; s.result = ""; s.ballX = 170; s.ballY = 520; }
      }
      if (TGO.S.time >= 60 && !TGO.S.over) end(`Time! You scored ${s.made} basket${s.made === 1 ? "" : "s"} from ${s.shots} shots.`);
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#24131a"); g.addColorStop(1, "#0f0b10"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#3a2118"; c.fillRect(0, 470, W, H - 470);
      c.strokeStyle = "#ffffff20"; c.lineWidth = 2; for (let x = 40; x < W; x += 90) { c.beginPath(); c.moveTo(x, 470); c.lineTo(x * 0.7 + 120, H); c.stroke(); }
      c.fillStyle = "#e8eef5"; c.fillRect(s.hoopX - 55, 120, 110, 62); c.strokeStyle = "#ff6b6b"; c.lineWidth = 5; c.strokeRect(s.hoopX - 55, 120, 110, 62);
      c.strokeStyle = "#ff8a3d"; c.lineWidth = 8; c.beginPath(); c.moveTo(s.hoopX - 46, 200); c.lineTo(s.hoopX + 46, 200); c.stroke();
      c.strokeStyle = "#ffffff77"; c.lineWidth = 2; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(s.hoopX - 44 + i * 14.5, 203); c.lineTo(s.hoopX - 30 + i * 10, 255); c.stroke(); }
      c.fillStyle = "#ff8a3d"; c.beginPath(); c.arc(s.ballX, s.ballY, 20, 0, 7); c.fill();
      c.strokeStyle = "#7a3514"; c.lineWidth = 2.5; c.beginPath(); c.arc(s.ballX, s.ballY, 20, 0, 7); c.moveTo(s.ballX - 20, s.ballY); c.lineTo(s.ballX + 20, s.ballY); c.moveTo(s.ballX, s.ballY - 20); c.lineTo(s.ballX, s.ballY + 20); c.stroke();
      if (s.phase === "aim" || s.phase === "power") {
        const a = s.angle * Math.PI / 180; const len = 70 + (s.phase === "power" ? s.power * 80 : 50);
        c.strokeStyle = "#d6ff64"; c.lineWidth = 5; c.beginPath(); c.moveTo(170, 520); c.lineTo(170 + Math.cos(a) * len, 520 - Math.sin(a) * len); c.stroke();
        c.fillStyle = "#d6ff64"; c.beginPath(); c.arc(170 + Math.cos(a) * len, 520 - Math.sin(a) * len, 7, 0, 7); c.fill();
      }
      if (s.phase === "power") { c.fillStyle = "#ffffff28"; roundRect(c, 280, 560, 400, 18, 9); c.fill(); c.fillStyle = "#ff8a3d"; roundRect(c, 280, 560, 400 * s.power, 18, 9); c.fill(); text(c, "POWER — click to shoot", 480, 588, 13, "#b7c3d4"); }
      if (s.result) text(c, s.result, 480, 78, 34, s.scored ? "#d6ff64" : "#ff8fb3");
      text(c, `Time ${Math.max(0, Math.ceil(60 - TGO.S.time))}s · Baskets ${s.made}`, 22, 28, 16, "#ffe66d", "left");
    }
  });

  TGO.def({
    id: "air-hockey", title: "Air Hockey Duel", genres: ["sports", "multiplayer", "arcade"],
    controls: "Player 1: W / S or drag the left half. Player 2: Up / Down arrows or drag the right half. The right mallet is a computer until you use its controls. First to 7 wins.",
    touch: { dpad: false, action: false },
    init(s) { s.lp = { x: 110, y: 300, ty: 300 }; s.rp = { x: W - 110, y: 300, ty: 300 }; s.puck = { x: W / 2, y: H / 2, vx: 0, vy: 0 }; s.ls = 0; s.rs = 0; s.serve = 0.8; s.rightUsed = false; s.mouseL = null; s.mouseR = null; },
    key(s, k, down) { if (down && (k === "arrowup" || k === "arrowdown")) s.rightUsed = true; },
    move(s, p) {
      if (!p.down) return;
      if (p.x < W / 2) { s.mouseL = clamp(p.y, 110, H - 110); } else { s.mouseR = clamp(p.y, 110, H - 110); s.rightUsed = true; }
    },
    update(s, dt) {
      const sp = 520;
      if (s.mouseL !== null) { s.lp.ty = s.mouseL; s.mouseL = null; }
      else { if (key("w")) s.lp.ty -= sp * dt; if (key("s")) s.lp.ty += sp * dt; }
      if (s.mouseR !== null) { s.rp.ty = s.mouseR; s.mouseR = null; }
      else if (s.rightUsed) { if (key("arrowup")) s.rp.ty -= sp * dt; if (key("arrowdown")) s.rp.ty += sp * dt; }
      else { s.rp.ty += clamp(s.puck.y - s.rp.ty, -260 * dt, 260 * dt); }
      s.lp.ty = clamp(s.lp.ty, 112, H - 112); s.rp.ty = clamp(s.rp.ty, 112, H - 112);
      s.lp.y += (s.lp.ty - s.lp.y) * Math.min(1, dt * 20); s.rp.y += (s.rp.ty - s.rp.y) * Math.min(1, dt * 20);
      const p = s.puck;
      if (s.serve > 0) { s.serve -= dt; p.x = W / 2; p.y = H / 2; if (s.serve <= 0) { p.vx = 310 * (Math.random() < 0.5 ? 1 : -1); p.vy = rand(-170, 170); } return; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.y < 52) { p.y = 52; p.vy = Math.abs(p.vy); } if (p.y > H - 52) { p.y = H - 52; p.vy = -Math.abs(p.vy); }
      for (const [mallet, side] of [[s.lp, 1], [s.rp, -1]]) {
        const dx = p.x - mallet.x, dy = p.y - mallet.y, d = Math.hypot(dx, dy) || 1;
        if (d < 50) {
          const nx = dx / d, ny = dy / d; p.x = mallet.x + nx * 51; p.y = mallet.y + ny * 51;
          const spd = Math.min(680, Math.hypot(p.vx, p.vy) * 1.07 + 30);
          p.vx = nx * spd * (side === 1 ? Math.max(0.3, Math.abs(nx)) : Math.max(0.3, Math.abs(nx))) + side * 20;
          p.vy = ny * spd;
          if (side === 1 && p.vx < 120) p.vx = 120; if (side === -1 && p.vx > -120) p.vx = -120;
        }
      }
      if (p.x < 44) { if (Math.abs(p.y - 300) < 86) { s.rs += 1; resetPuck(s, -1); } else { p.x = 44; p.vx = Math.abs(p.vx); } }
      if (p.x > W - 44) { if (Math.abs(p.y - 300) < 86) { s.ls += 1; resetPuck(s, 1); } else { p.x = W - 44; p.vx = -Math.abs(p.vx); } }
      if (s.ls >= 7 || s.rs >= 7) end(`${s.ls >= 7 ? "Player 1" : "Player 2"} wins ${Math.max(s.ls, s.rs)}–${Math.min(s.ls, s.rs)}!`);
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
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(s.rp.x, s.rp.y, 33, 0, 7); c.fill(); c.fillStyle = "#d4fbff"; c.beginPath(); c.arc(s.rp.x - 8, s.rp.y - 9, 10, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(s.puck.x, s.puck.y, 21, 0, 7); c.fill(); c.strokeStyle = "#e8eef5"; c.lineWidth = 3; c.stroke();
      text(c, s.ls, W / 2 - 80, 72, 50, "#ff6b6b"); text(c, s.rs, W / 2 + 80, 72, 50, "#6ee7f2");
      text(c, "P1: W/S or drag left", 60, H - 24, 11, "#8fa0b8", "left"); text(c, "P2: arrows or drag right", W - 60, H - 24, 11, "#8fa0b8", "right");
    }
  });
  function resetPuck(s, dir) { s.serve = 0.9; s.puck = { x: W / 2, y: H / 2, vx: 0, vy: 0 }; s.serveDir = dir; }

  TGO.def({
    id: "darts-3000", title: "Darts 3000", genres: ["sports", "arcade"],
    controls: "Click or tap the board to throw a dart. Close to the centre scores more: bull 50, then rings worth 25, 20, 15, 10, 5 and 2. Twelve darts per game.",
    touch: { dpad: false, action: false },
    init(s) { s.cx = 480; s.cy = 286; s.radii = [28, 56, 88, 122, 158, 194, 232]; s.values = [50, 25, 20, 15, 10, 5, 2]; s.colors = ["#ff6b6b", "#ffe66d", "#6ee7f2", "#ff8fb3", "#c792ff", "#8cff98", "#ffb86b"]; s.darts = []; s.left = 12; s.last = null; s.flash = 0; },
    down(s, p) {
      if (s.left <= 0) return;
      const d = Math.hypot(p.x - s.cx, p.y - s.cy);
      let pts = 0; for (let i = 0; i < s.radii.length; i++) if (d <= s.radii[i]) { pts = s.values[i]; break; }
      s.darts.push({ x: p.x, y: p.y }); s.left -= 1; s.last = { pts, x: p.x, y: p.y }; s.flash = 0.5;
      if (pts) add(pts);
      if (s.left <= 0) end(`Game over! Total score ${Math.floor(TGO.S.score)}.`);
    },
    update(s, dt) { if (s.flash > 0) s.flash -= dt; },
    draw(s, c) {
      c.fillStyle = "#0d1119"; c.fillRect(0, 0, W, H);
      for (let i = s.radii.length - 1; i >= 0; i--) {
        c.fillStyle = s.colors[i]; c.beginPath(); c.arc(s.cx, s.cy, s.radii[i], 0, 7); c.fill();
        c.strokeStyle = "#0b1018aa"; c.lineWidth = 3; c.stroke();
      }
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(s.cx, s.cy, 10, 0, 7); c.fill();
      c.strokeStyle = "#ffffff55"; c.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.beginPath(); c.moveTo(s.cx + Math.cos(a) * 60, s.cy + Math.sin(a) * 60); c.lineTo(s.cx + Math.cos(a) * 232, s.cy + Math.sin(a) * 232); c.stroke(); }
      for (const d of s.darts) { c.strokeStyle = "#f4f7fb"; c.lineWidth = 4; c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x + 16, d.y + 26); c.stroke(); c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(d.x, d.y, 5, 0, 7); c.fill(); }
      if (s.last) text(c, s.last.pts ? `+${s.last.pts}` : "Miss", 480, 560, 28, s.flash > 0 ? "#d6ff64" : "#8fa0b8");
      text(c, `Darts left ${s.left} / 12`, 22, 28, 16, "#d6ff64", "left");
      const vals = ["50", "25", "20", "15", "10", "5", "2"];
      text(c, "Rings: " + vals.join(" · "), W - 22, 28, 12, "#6f8199", "right");
    }
  });

  TGO.def({
    id: "rhythm-tap", title: "Rhythm Tap", genres: ["rhythm", "arcade"],
    controls: "Press D, F, J, K when notes reach the line, or tap a lane on a touch screen. Keep a combo for bonus points.",
    touch: { dpad: false, action: false },
    init(s) { s.lanes = 4; s.ox = (W - 400) / 2; s.laneW = 100; s.hitY = 474; s.notes = []; s.spawn = 0.6; s.hits = 0; s.misses = 0; s.combo = 0; s.maxCombo = 0; s.flash = [-1, -1, -1, -1]; s.colors = ["#ff6b6b", "#6ee7f2", "#ffe66d", "#8cff98"]; s.keysLabel = ["D", "F", "J", "K"]; },
    press(s, k) {
      const lane = { d: 0, f: 1, j: 2, k: 3 }[k];
      if (lane !== undefined) hitLane(s, lane);
    },
    down(s, p) {
      const lane = Math.floor((p.x - s.ox) / s.laneW);
      if (lane >= 0 && lane < 4) hitLane(s, lane);
    },
    update(s, dt) {
      const speed = Math.min(470, 290 + TGO.S.time * 3.2);
      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = Math.max(0.34, 0.62 - TGO.S.time * 0.0045);
        if (Math.random() < 0.82) s.notes.push({ lane: ri(0, 3), y: -26, done: false });
        if (Math.random() < 0.18) s.notes.push({ lane: ri(0, 3), y: -110, done: false });
      }
      for (const n of s.notes) {
        n.y += speed * dt;
        if (!n.done && n.y > s.hitY + 58) { n.done = true; n.missed = true; s.misses += 1; s.combo = 0; }
      }
      s.notes = s.notes.filter(n => n.y < H + 60 && !n.missed);
      for (let i = 0; i < 4; i++) if (s.flash[i] > 0) s.flash[i] -= dt;
      if (TGO.S.time >= 55 && !TGO.S.over) end(`${s.hits} hits · best combo ${s.maxCombo} · ${s.misses} misses.`);
    },
    draw(s, c) {
      c.fillStyle = "#0b0e19"; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 4; i++) {
        const x = s.ox + i * s.laneW;
        c.fillStyle = i % 2 ? "#111828" : "#0e1422"; c.fillRect(x, 0, s.laneW, H);
        if (s.flash[i] > 0) { c.fillStyle = s.colors[i] + "44"; c.fillRect(x, 0, s.laneW, H); }
        c.strokeStyle = "#ffffff12"; c.lineWidth = 1; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke();
        roundRect(c, x + 32, s.hitY - 10, 36, 34, 9); c.strokeStyle = s.colors[i]; c.lineWidth = 3; c.stroke();
        text(c, s.keysLabel[i], x + 50, s.hitY + 7, 15, s.colors[i]);
      }
      c.fillStyle = "#ffffff30"; c.fillRect(s.ox, s.hitY, 400, 3);
      for (const n of s.notes) {
        if (n.done || n.y < -60) continue;
        const x = s.ox + n.lane * s.laneW + 16;
        roundRect(c, x, n.y - 14, s.laneW - 32, 28, 10); c.fillStyle = s.colors[n.lane]; c.fill();
        c.fillStyle = "#ffffff55"; roundRect(c, x + 6, n.y - 9, s.laneW - 44, 6, 3); c.fill();
      }
      text(c, `Time ${Math.max(0, Math.ceil(55 - TGO.S.time))}s`, 22, 28, 16, "#d6ff64", "left");
      if (s.combo > 1) text(c, `Combo ×${s.combo}`, W / 2, 68, 30, "#ffe66d");
      text(c, `${s.hits} hits · ${s.misses} misses`, W - 22, 28, 14, "#8fa0b8", "right");
    }
  });
  function hitLane(s, lane) {
    s.flash[lane] = 0.16;
    let best = null;
    for (const n of s.notes) {
      if (n.done || n.lane !== lane) continue;
      const diff = Math.abs(n.y - s.hitY);
      if (diff <= 66 && (!best || diff < Math.abs(best.y - s.hitY))) best = n;
    }
    if (!best) { s.combo = 0; return; }
    const diff = Math.abs(best.y - s.hitY);
    best.done = true; s.hits += 1; s.combo += 1; s.maxCombo = Math.max(s.maxCombo, s.combo);
    add(diff <= 26 ? 30 : 15);
  }
})();
