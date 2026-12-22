/* Original racing games. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, roundRect, text, key, add, end } = TGO;

  /* ============================ Top-Down Racer ============================ */
  TGO.def({
    id: "top-down-racer", title: "Top-Down Racer", genres: ["racing", "action"],
    controls: "Up / W accelerates, Down / S brakes, Left / Right or A / D steers. Space boosts when your nitro bar is full enough. Pass each glowing gate in order and finish your laps.",
    touch: { dpad: true, action: " ", actionLabel: "BOOST" },
    tutorial: [
      "Follow the glowing green gate. Gates must be crossed in order to count.",
      "Nitro fills when you drive cleanly. Hold Space or BOOST on a straight.",
      "Hitting rivals or walls slows you down. Ease off the throttle in tight bends."
    ],
    modes: [
      { id: "3laps", label: "3 Laps", desc: "Race two rivals over three laps. First across the line wins." },
      { id: "5laps", label: "5 Laps", desc: "A longer race with faster rivals and more nitro pickups." },
      { id: "time", label: "Time Trial", desc: "Sixty seconds on an empty track. Set your best lap." }
    ],
    init(s, mode) {
      s.mode = mode || "3laps";
      s.cx = W / 2; s.cy = H / 2; s.outer = 262; s.inner = 152;
      s.startAng = -0.32; s.gates = [s.startAng, s.startAng + Math.PI / 2, s.startAng + Math.PI, s.startAng + 3 * Math.PI / 2];
      const rad = 208;
      s.x = s.cx + Math.cos(s.startAng) * rad; s.y = s.cy + Math.sin(s.startAng) * rad;
      s.a = s.startAng + Math.PI / 2; s.speed = 0; s.laps = 0; s.nextGate = 1; s.cpCool = 0;
      s.lapStart = 0; s.bestLap = TGO.load("bestLap", 0); s.raceTime = TGO.load("bestRace", 0);
      s.lapsTarget = s.mode === "5laps" ? 5 : 3;
      s.timeLimit = s.mode === "time" ? 60 : 0;
      s.boost = 50; s.boosting = false; s.marks = []; s.pads = [];
      for (let i = 0; i < 3; i++) s.pads.push({ ang: s.startAng + 0.9 + i * 2.05, r: 208, cool: 0 });
      s.rivals = [];
      if (s.mode !== "time") {
        const count = s.mode === "5laps" ? 3 : 2;
        for (let i = 0; i < count; i++) s.rivals.push({ ang: s.startAng - 0.55 - i * 0.45, r: 178 + i * 30, w: 0.92 + i * 0.04 + (s.mode === "5laps" ? 0.05 : 0), color: pick(["#6ee7f2", "#ffe66d", "#ff8fb3", "#c792ff"]) });
      }
      s.done = false; s.wallT = 0; s.traveled = 0;
    },
    press(s, k) { /* boost handled in update */ },
    update(s, dt) {
      if (s.done) return;
      const accel = key("arrowup", "w") ? 300 : 0;
      const brake = key("arrowdown", "s") ? 360 : 0;
      const steer = (key("arrowright", "d") ? 1 : 0) - (key("arrowleft", "a") ? 1 : 0);
      s.boosting = key(" ") && s.boost > 8 && s.speed > 40;
      if (s.boosting) {
        s.boost = Math.max(0, s.boost - 38 * dt);
        if (Math.random() < dt * 26) TGO.fx(s, s.x - Math.cos(s.a) * 24, s.y - Math.sin(s.a) * 24, "#ffb86b", 2, { spread: 0.5, angle: s.a + Math.PI, min: 40, max: 140, gravity: 0 });
      }
      s.speed += (accel + (s.boosting ? 380 : 0) - brake) * dt;
      s.speed *= Math.pow(0.6, dt * 0.35);
      const maxSpeed = s.boosting ? 470 : 360;
      s.speed = clamp(s.speed, -120, maxSpeed);
      if (Math.abs(s.speed) > 8) {
        s.a += steer * 2.35 * dt * clamp(Math.abs(s.speed) / 180, 0.4, 1.45) * Math.sign(s.speed);
        if (Math.abs(steer) > 0 && Math.abs(s.speed) > 180) {
          if (Math.random() < dt * 30) {
            s.marks.push({ x: s.x - Math.cos(s.a) * 20, y: s.y - Math.sin(s.a) * 20, a: s.a, life: 1.2 });
            if (s.marks.length > 90) s.marks.shift();
          }
        }
      }
      const px = s.x, py = s.y;
      s.x += Math.cos(s.a) * s.speed * dt; s.y += Math.sin(s.a) * s.speed * dt;
      s.traveled += Math.abs(s.speed) * dt;
      const dx = s.x - s.cx, dy = s.y - s.cy, dist = Math.hypot(dx, dy) || 1;
      let scraped = false;
      if (dist > s.outer - 12) {
        const nx = dx / dist, ny = dy / dist;
        s.x = s.cx + nx * (s.outer - 12); s.y = s.cy + ny * (s.outer - 12);
        s.speed *= 0.8; scraped = true;
      }
      if (dist < s.inner + 12) {
        const nx = dx / dist, ny = dy / dist;
        s.x = s.cx + nx * (s.inner + 12); s.y = s.cy + ny * (s.inner + 12);
        s.speed *= 0.8; scraped = true;
      }
      if (scraped && s.wallT <= 0 && Math.abs(s.speed) > 80) {
        s.wallT = 0.25; TGO.shake(4); TGO.sfx("bounce"); TGO.fx(s, s.x, s.y, "#ffffff", 5, { count: 5 });
      }
      s.wallT -= dt;
      s.boost = Math.min(100, s.boost + 5 * dt + (Math.abs(s.speed) > 200 ? 3 * dt : 0));
      for (const m of s.marks) m.life -= dt;
      s.marks = s.marks.filter(m => m.life > 0);
      for (const pad of s.pads) {
        pad.cool = Math.max(0, pad.cool - dt);
        const pxp = s.cx + Math.cos(pad.ang) * pad.r, pyp = s.cy + Math.sin(pad.ang) * pad.r;
        if (pad.cool <= 0 && Math.hypot(s.x - pxp, s.y - pyp) < 28) {
          pad.cool = 6; s.boost = Math.min(100, s.boost + 40); TGO.sfx("power"); TGO.float(s, "NITRO +40", pxp, pyp - 20, "#ffb86b");
          TGO.fx(s, pxp, pyp, "#ffb86b", 10);
        }
      }
      const ang = Math.atan2(dy, dx);
      const gateAng = s.gates[s.nextGate];
      let diff = ang - gateAng;
      while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
      s.cpCool -= dt;
      if (s.cpCool <= 0 && Math.abs(diff) < 0.16) {
        s.cpCool = 0.55;
        if (s.nextGate === 0) {
          const lapTime = TGO.S.time - s.lapStart; s.lapStart = TGO.S.time;
          s.laps += 1;
          const newBest = !s.bestLap || lapTime < s.bestLap;
          if (newBest) { s.bestLap = lapTime; TGO.save("bestLap", lapTime); TGO.float(s, `BEST LAP ${lapTime.toFixed(1)}s`, s.cx, s.cy - 40, "#d6ff64"); }
          add(60); TGO.sfx("power"); TGO.float(s, `LAP ${s.laps}`, s.x, s.y - 30, "#d6ff64");
          if (s.laps >= s.lapsTarget && s.mode !== "time") {
            s.done = true;
            const total = TGO.S.time;
            if (!s.raceTime || total < s.raceTime) { s.raceTime = total; TGO.save("bestRace", total); }
            TGO.win(`Race complete! ${s.lapsTarget} laps in ${total.toFixed(1)}s. Best lap ${s.bestLap.toFixed(1)}s.`);
            return;
          }
        } else {
          add(15); TGO.sfx("score"); TGO.float(s, "+15", s.x, s.y - 26, "#8cff98");
        }
        TGO.fx(s, s.x, s.y, "#d6ff64", 8);
        s.nextGate = (s.nextGate + 1) % s.gates.length;
      }
      // AI rivals around the oval
      for (const r of s.rivals) {
        r.ang += r.w * (0.9 + Math.min(0.55, s.traveled / 12000)) * dt;
        const rx = s.cx + Math.cos(r.ang) * (r.r + Math.sin(s.traveled * 0.001 + r.w * 9) * 10);
        const ry = s.cy + Math.sin(r.ang) * (r.r + Math.sin(s.traveled * 0.001 + r.w * 9) * 10);
        const rdx = s.x - rx, rdy = s.y - ry, rd = Math.hypot(rdx, rdy) || 1;
        if (rd < 32) {
          s.x = rx + rdx / rd * 33; s.y = ry + rdy / rd * 33;
          s.speed *= 0.72;
          if (s.wallT <= 0) { s.wallT = 0.3; TGO.shake(6); TGO.sfx("hurt"); TGO.fx(s, (s.x + rx) / 2, (s.y + ry) / 2, r.color, 9); }
        }
      }
      if (s.mode === "time" && TGO.S.time >= s.timeLimit) {
        s.done = true;
        TGO.end(`Time! ${s.laps} lap${s.laps === 1 ? "" : "s"} · Best lap ${s.bestLap ? s.bestLap.toFixed(1) + "s" : "—"}`);
      }
    },
    draw(s, c) {
      c.fillStyle = "#0a1017"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#1a2330"; c.beginPath(); c.arc(s.cx, s.cy, s.outer + 12, 0, 7); c.fill();
      c.fillStyle = "#0e1118"; c.beginPath(); c.arc(s.cx, s.cy, s.inner, 0, 7); c.fill();
      c.strokeStyle = "#ffffff55"; c.lineWidth = 3; c.setLineDash([16, 18]); c.beginPath(); c.arc(s.cx, s.cy, (s.outer + s.inner) / 2, 0, 7); c.stroke(); c.setLineDash([]);
      for (const m of s.marks) {
        c.strokeStyle = `rgba(255,255,255,${clamp(m.life / 1.2, 0, 1) * 0.3})`; c.lineWidth = 4; c.beginPath();
        c.moveTo(m.x - Math.cos(m.a) * 8, m.y - Math.sin(m.a) * 8); c.lineTo(m.x + Math.cos(m.a) * 8, m.y + Math.sin(m.a) * 8); c.stroke();
      }
      for (let i = 0; i < s.gates.length; i++) {
        const ang = s.gates[i];
        const active = i === s.nextGate;
        c.strokeStyle = active ? "#d6ff64" : i === 0 ? "#ffffff70" : "#ffffff24"; c.lineWidth = active ? 9 : 4;
        c.beginPath(); c.arc(s.cx, s.cy, (s.inner + s.outer) / 2, ang - 0.2, ang + 0.2); c.stroke();
        c.strokeStyle = active ? "#d6ff64" : "#ffffff40"; c.lineWidth = active ? 3 : 1.5;
        c.beginPath(); c.moveTo(s.cx + Math.cos(ang) * (s.inner + 12), s.cy + Math.sin(ang) * (s.inner + 12)); c.lineTo(s.cx + Math.cos(ang) * (s.outer - 12), s.cy + Math.sin(ang) * (s.outer - 12)); c.stroke();
      }
      for (const pad of s.pads) {
        if (pad.cool > 0) continue;
        const pxp = s.cx + Math.cos(pad.ang) * pad.r, pyp = s.cy + Math.sin(pad.ang) * pad.r;
        c.fillStyle = "#ffb86b55"; c.beginPath(); c.arc(pxp, pyp, 24 + Math.sin(TGO.S.time * 5) * 3, 0, 7); c.fill();
        c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(pxp, pyp, 13, 0, 7); c.fill();
        text(c, "N", pxp, pyp + 1, 13, "#0b1018", "center", 800);
      }
      c.fillStyle = "#8cff98"; c.beginPath(); c.arc(s.cx + Math.cos(s.startAng) * ((s.inner + s.outer) / 2), s.cy + Math.sin(s.startAng) * ((s.inner + s.outer) / 2), 8, 0, 7); c.fill();
      for (const r of s.rivals) {
        const rx = s.cx + Math.cos(r.ang) * r.r, ry = s.cy + Math.sin(r.ang) * r.r;
        c.save(); c.translate(rx, ry); c.rotate(r.ang + Math.PI / 2);
        c.fillStyle = r.color; roundRect(c, -18, -12, 36, 24, 8); c.fill();
        c.fillStyle = "#0b1018"; roundRect(c, -12, -6, 24, 12, 4); c.fill();
        c.restore();
      }
      c.save(); c.translate(s.x, s.y); c.rotate(s.a);
      if (s.boosting) { c.fillStyle = "#ffb86b88"; c.beginPath(); c.moveTo(-20, -8); c.lineTo(-42 - Math.random() * 14, 0); c.lineTo(-20, 8); c.closePath(); c.fill(); }
      c.fillStyle = "#ff6b6b"; roundRect(c, -20, -13, 40, 26, 8); c.fill();
      c.fillStyle = "#2a3342"; roundRect(c, 2, -10, 16, 20, 5); c.fill();
      c.fillStyle = "#ffe66d"; c.fillRect(18, -10, 5, 7); c.fillRect(18, 3, 5, 7);
      c.restore();
      const lapText = s.mode === "time" ? `Lap ${s.laps} · Time ${Math.max(0, Math.ceil(s.timeLimit - TGO.S.time))}s` : `Lap ${Math.min(s.lapsTarget, s.laps + 1)} / ${s.lapsTarget}`;
      text(c, lapText, 22, 28, 15, "#d6ff64", "left");
      text(c, `${Math.round(Math.abs(s.speed))} km/h`, W - 22, 28, 15, "#b7c3d4", "right");
      if (s.bestLap) text(c, `Best lap ${s.bestLap.toFixed(1)}s`, W / 2, 28, 13, "#8fa0b8");
      c.fillStyle = "#1b2638"; roundRect(c, 22, H - 26, 200, 12, 6); c.fill();
      c.fillStyle = s.boosting ? "#ffb86b" : "#6ee7f2"; roundRect(c, 22, H - 26, 200 * clamp(s.boost / 100, 0, 1), 12, 6); c.fill();
      text(c, "NITRO", 232, H - 20, 11, "#8fa0b8", "left");
    }
  });

  /* ================================ Lane Rush ================================ */
  TGO.def({
    id: "lane-rush", title: "Lane Rush", genres: ["racing", "action"],
    controls: "Left / Right, A / D, tap a side of the road, or use the pad to switch lanes. Space or BOOST uses nitro. Dodge traffic, grab coins and nitro cans, and avoid oil slicks.",
    touch: { dpad: true, action: " ", actionLabel: "BOOST" },
    tutorial: [
      "Switch lanes with Left / Right or by tapping a lane.",
      "Coins add score. Passing close to a car gives a near-miss bonus.",
      "Oil slicks make steering sluggish for a moment. Nitro gives a burst of speed."
    ],
    modes: [
      { id: "city", label: "City Drive", desc: "One crash ends the run. Traffic builds steadily." },
      { id: "rush", label: "Rush Hour", desc: "Faster traffic, tighter gaps and a higher top speed." },
      { id: "endless", label: "Endless", desc: "Three crashes allowed. Speed keeps climbing." }
    ],
    init(s, mode) {
      s.mode = mode || "city";
      s.laneCount = 4; s.roadL = 270; s.roadW = 420; s.laneW = 105; s.lane = 1; s.x = laneX(s, 1); s.y = 490;
      s.cars = []; s.spawn = 0.5; s.scroll = 300; s.dist = 0; s.bonus = 0; s.distScore = 0; s.distAwarded = 0;
      s.lives = s.mode === "endless" ? 3 : 1; s.inv = 0; s.oil = 0; s.oilT = 0; s.boost = 40; s.boosting = false;
      s.pickups = []; s.pickupTimer = 0.9; s.oilTimer = 3.5; s.crashT = 0; s.maxScroll = s.mode === "rush" ? 720 : s.mode === "endless" ? 680 : 580;
      s.baseScroll = s.mode === "rush" ? 360 : 300;
      s.scoreBest = TGO.load("best", 0);
    },
    press(s, k) {
      if (s.crashT > 0) return;
      if (k === "arrowleft" || k === "a") { s.lane = Math.max(0, s.lane - 1); TGO.sfx("move"); }
      if (k === "arrowright" || k === "d") { s.lane = Math.min(s.laneCount - 1, s.lane + 1); TGO.sfx("move"); }
    },
    down(s, p) {
      if (s.crashT > 0) return;
      const lane = clamp(Math.floor((p.x - s.roadL) / s.laneW), 0, s.laneCount - 1);
      if (lane !== s.lane) TGO.sfx("move");
      s.lane = lane;
    },
    update(s, dt) {
      if (s.crashT > 0) {
        s.crashT -= dt;
        if (s.crashT <= 0 && !TGO.S.over) end(`Crash at ${Math.floor(s.dist / 10)} metres.`);
        return;
      }
      s.scroll = Math.min(s.maxScroll, s.baseScroll + TGO.S.time * (s.mode === "rush" ? 13 : 11));
      s.boosting = key(" ") && s.boost > 5 && s.inv <= 0;
      if (s.boosting) {
        s.boost = Math.max(0, s.boost - 34 * dt);
        if (Math.random() < dt * 20) TGO.fx(s, s.x, s.y + 44, "#ffb86b", 2, { angle: Math.PI / 2, spread: 0.4, gravity: 0 });
      }
      const speed = s.scroll + (s.boosting ? 190 : 0);
      s.dist += speed * dt;
      s.inv = Math.max(0, s.inv - dt); s.oil = Math.max(0, s.oil - dt);
      const steerRate = s.oil > 0 ? 4.5 : 13;
      s.x += (laneX(s, s.lane) - s.x) * Math.min(1, dt * steerRate);
      const earned = Math.floor(s.dist / 26);
      if (earned > s.distAwarded) {
        add(earned - s.distAwarded);
        s.distAwarded = earned;
      }
      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = Math.max(0.34, (s.mode === "rush" ? 0.8 : 0.95) - TGO.S.time * 0.011);
        const occupied = s.cars.filter(car => car.y < 220).map(car => car.lane);
        const free = [0, 1, 2, 3].filter(lane => !occupied.includes(lane));
        if (free.length) {
          const lane = pick(free);
          const colors = ["#ff8fb3", "#6ee7f2", "#ffe66d", "#c792ff", "#ffb86b"];
          s.cars.push({ lane, y: -90, speed: rand(90, s.mode === "rush" ? 260 : 220), color: pick(colors), near: false });
        }
      }
      s.pickupTimer -= dt;
      if (s.pickupTimer <= 0) {
        s.pickupTimer = rand(1.6, 3.0);
        const lane = ri(0, 3);
        if (!s.cars.some(car => car.lane === lane && car.y < 200)) {
          const type = Math.random() < 0.3 ? "nitro" : "coin";
          s.pickups.push({ lane, y: -50, type, taken: false, spin: rand(6) });
        }
      }
      s.oilTimer -= dt;
      if (s.oilTimer <= 0) {
        s.oilTimer = rand(5, 9);
        const lane = ri(0, 3);
        if (!s.cars.some(car => car.lane === lane && car.y < 200)) s.pickups.push({ lane, y: -50, type: "oil", taken: false, spin: 0 });
      }
      for (const car of s.cars) {
        car.y += (speed - car.speed) * dt;
        const cx = laneX(s, car.lane);
        if (!car.passed && car.y > s.y + 80) { car.passed = true; }
        if (!car.near && Math.abs(car.y - s.y) < 70 && Math.abs(cx - s.x) < 92 && Math.abs(cx - s.x) >= 46) {
          car.near = true; add(10); TGO.float(s, "NEAR MISS +10", s.x, s.y - 50, "#ffe66d"); TGO.sfx("tick");
        }
        if (s.inv <= 0 && Math.abs(cx - s.x) < 46 && Math.abs(car.y - s.y) < 70) {
          s.lives -= 1;
          TGO.shake(12); TGO.sfx("explode"); TGO.fx(s, s.x, s.y, car.color, 22, { max: 320 });
          TGO.fx(s, s.x, s.y, "#ffe66d", 12, { max: 240 });
          if (s.lives <= 0) { s.crashT = 0.22; return; }
          s.inv = 1.4; s.oil = 1.2; car.y = -160; s.lane = ri(0, 3);
        }
      }
      s.cars = s.cars.filter(car => car.y < H + 140);
      for (const p of s.pickups) {
        p.y += speed * dt;
        if (!p.taken && Math.abs(laneX(s, p.lane) - s.x) < 50 && Math.abs(p.y - s.y) < 58) {
          p.taken = true;
          if (p.type === "coin") { add(25); TGO.float(s, "+25", p.x || laneX(s, p.lane), p.y, "#ffe66d"); TGO.sfx("coin"); TGO.fx(s, laneX(s, p.lane), p.y, "#ffe66d", 8); }
          else if (p.type === "nitro") { s.boost = Math.min(100, s.boost + 45); TGO.float(s, "NITRO", laneX(s, p.lane), p.y, "#ffb86b"); TGO.sfx("power"); TGO.fx(s, laneX(s, p.lane), p.y, "#ffb86b", 8); }
          else { s.oil = 1.6; TGO.float(s, "OIL!", laneX(s, p.lane), p.y, "#b7c3d4"); TGO.sfx("hurt"); TGO.shake(4); }
        }
      }
      s.pickups = s.pickups.filter(p => !p.taken && p.y < H + 80);
    },
    draw(s, c) {
      c.fillStyle = "#0c1620"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#111a26"; c.fillRect(0, 0, s.roadL, H); c.fillRect(s.roadL + s.roadW, 0, W - s.roadL - s.roadW, H);
      c.fillStyle = "#202b3a"; c.fillRect(s.roadL, 0, s.roadW, H);
      c.fillStyle = "#8cff98"; c.fillRect(s.roadL - 6, 0, 6, H); c.fillRect(s.roadL + s.roadW, 0, 6, H);
      c.strokeStyle = "#ffffff55"; c.lineWidth = 4; c.setLineDash([34, 28]);
      const off = s.dist % 62;
      for (let i = 1; i < s.laneCount; i++) { const x = s.roadL + i * s.laneW; c.beginPath(); c.moveTo(x, -62 + off); c.lineTo(x, H + off); c.stroke(); }
      c.setLineDash([]);
      for (const p of s.pickups) {
        const cx = laneX(s, p.lane);
        if (p.type === "coin") { c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(cx, p.y, 16, 0, 7); c.fill(); c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(cx, p.y, 9, 0, 7); c.fill(); }
        else if (p.type === "nitro") { c.fillStyle = "#ffb86b"; roundRect(c, cx - 13, p.y - 20, 26, 40, 7); c.fill(); c.fillStyle = "#0b1018"; c.fillRect(cx - 4, p.y - 11, 8, 22); }
        else { c.fillStyle = "#0b101878"; c.beginPath(); c.ellipse(cx, p.y, 38, 30, 0, 0, 7); c.fill(); c.fillStyle = "#b06bff55"; c.beginPath(); c.ellipse(cx - 8, p.y - 6, 16, 9, 0.3, 0, 7); c.fill(); }
      }
      for (const car of s.cars) {
        const cx = laneX(s, car.lane);
        c.fillStyle = car.color; roundRect(c, cx - 32, car.y - 54, 64, 108, 16); c.fill();
        c.fillStyle = "#0b1018"; roundRect(c, cx - 21, car.y - 26, 42, 28, 7); c.fill(); roundRect(c, cx - 21, car.y + 12, 42, 22, 7); c.fill();
      }
      if (!(s.inv > 0 && Math.floor(TGO.S.time * 16) % 2 === 0)) {
        if (s.boosting) { c.fillStyle = "#ffb86b88"; c.beginPath(); c.moveTo(s.x - 24, s.y + 54); c.lineTo(s.x - 34, s.y + 94 + Math.random() * 20); c.lineTo(s.x - 8, s.y + 54); c.moveTo(s.x + 8, s.y + 54); c.lineTo(s.x + 34, s.y + 94 + Math.random() * 20); c.lineTo(s.x + 24, s.y + 54); c.fill(); }
        c.fillStyle = s.oil > 0 ? "#b7c3d4" : "#d6ff64"; roundRect(c, s.x - 32, s.y - 58, 64, 112, 16); c.fill();
        c.fillStyle = "#0b1018"; roundRect(c, s.x - 21, s.y - 30, 42, 32, 7); c.fill(); c.fillStyle = "#2b3d55"; roundRect(c, s.x - 21, s.y + 4, 42, 20, 7); c.fill();
      }
      text(c, `${Math.floor(s.dist / 10)} m`, 22, 28, 17, "#d6ff64", "left");
      text(c, `${Math.round(s.scroll + (s.boosting ? 190 : 0))} km/h`, W - 22, 28, 15, "#b7c3d4", "right");
      if (s.mode === "endless") text(c, `Lives ${Math.max(0, s.lives)}`, 22, 56, 14, "#ff8fb3", "left");
      c.fillStyle = "#1b2638"; roundRect(c, 22, H - 26, 180, 12, 6); c.fill();
      c.fillStyle = s.boosting ? "#ffb86b" : "#6ee7f2"; roundRect(c, 22, H - 26, 180 * clamp(s.boost / 100, 0, 1), 12, 6); c.fill();
    }
  });
  function laneX(s, lane) { return s.roadL + lane * s.laneW + s.laneW / 2; }

  /* =============================== Stunt Rider =============================== */
  TGO.def({
    id: "stunt-rider", title: "Stunt Rider", genres: ["racing", "action"],
    controls: "Space, Up, W, or JUMP jumps. Press again in the air for a double jump. Hold Up / Down (or W / S) in the air to spin for trick points, then land level.",
    touch: { dpad: true, action: " ", actionLabel: "JUMP" },
    tutorial: [
      "Jump over rocks and land on both wheels.",
      "In the air press Up or Down to spin. A full clean spin earns a trick bonus.",
      "You can jump once more while airborne. Grab stars for extra points."
    ],
    modes: [
      { id: "endless", label: "Endless", desc: "Ride as far as you can. One crash ends the run." },
      { id: "time", label: "60s Time Trial", desc: "Ride for sixty seconds and build the biggest score." },
      { id: "tricks", label: "Trick Attack", desc: "90 seconds, fewer rocks, double trick points." }
    ],
    init(s, mode) {
      s.mode = mode || "endless";
      s.x = 230; s.y = 0; s.vy = 0; s.jumps = 0; s.speed = 300; s.dist = 0; s.bonus = 0; s.ground = 470;
      s.obstacles = []; s.stars = []; s.ramps = []; s.spawn = 0.9; s.starTimer = 0.7; s.rampTimer = 2.5;
      s.rot = 0; s.airRot = 0; s.trickCombo = 0; s.flips = 0; s.crashT = 0; s.inv = 0;
      s.timeLimit = s.mode === "time" ? 60 : s.mode === "tricks" ? 90 : 0;
      s.trickMul = s.mode === "tricks" ? 2 : 1; s.obstacleMul = s.mode === "tricks" ? 1.7 : 1;
      s.wheelSpin = 0; s.bestDist = TGO.load("bestDist", 0);
    },
    press(s, k) { if (k === " " || k === "arrowup" || k === "w" || k === "z") jumpRider(s); },
    down(s) { jumpRider(s); },
    update(s, dt) {
      if (s.crashT > 0) { s.crashT -= dt; if (s.crashT <= 0 && !TGO.S.over) end(`You crashed after ${Math.floor(s.dist / 10)} metres.`); return; }
      s.inv = Math.max(0, s.inv - dt);
      s.speed = Math.min(620, 300 + TGO.S.time * (s.mode === "time" ? 11 : 8));
      s.dist += s.speed * dt;
      const prevY = s.y;
      s.vy += 1650 * dt; s.y += s.vy * dt;
      const airborne = s.y < 0;
      if (airborne) {
        const spin = (key("arrowup", "w") ? -1 : 0) + (key("arrowdown", "s") ? 1 : 0);
        if (spin) { s.rot += spin * 5.4 * dt; s.airRot += spin * 5.4 * dt; }
      }
      if (s.y >= 0) {
        if (prevY < 0) landRider(s);
        s.y = 0; s.vy = 0; s.jumps = 0;
      }
      if (s.crashT > 0) return;
      s.spawn -= dt * s.obstacleMul;
      if (s.spawn <= 0) {
        s.spawn = rand(0.8, 1.4);
        if (!s.ramps.some(r => r.x > W - 60)) s.obstacles.push({ x: W + 60, w: rand(38, 62), h: rand(34, 62), hit: false });
      }
      s.starTimer -= dt;
      if (s.starTimer <= 0) { s.starTimer = rand(0.7, 1.4); s.stars.push({ x: W + 60, y: rand(370, 430), taken: false }); }
      s.rampTimer -= dt;
      if (s.rampTimer <= 0) {
        s.rampTimer = rand(4, 7);
        if (!s.obstacles.some(o => o.x > W - 200)) s.ramps.push({ x: W + 60, w: 96, used: false });
      }
      for (const o of s.obstacles) {
        o.x -= s.speed * dt;
        const bikeBottom = s.ground + s.y;
        if (!o.hit && o.x < s.x + 30 && o.x + o.w > s.x - 30 && bikeBottom > s.ground - o.h + 8) {
          s.crashT = 0.35; TGO.shake(12); TGO.sfx("explode"); TGO.fx(s, s.x, s.ground - 20, "#ffb86b", 22, { max: 320 });
          return;
        }
        if (!o.hit && o.x + o.w < s.x - 34) { o.hit = true; add(5); TGO.float(s, "+5", s.x, s.ground - 90, "#8cff98"); }
      }
      for (const r of s.ramps) {
        r.x -= s.speed * dt;
        if (!r.used && Math.abs(r.x + r.w / 2 - s.x) < 42 && s.y > -8) {
          r.used = true; s.vy = -720; s.y = -2; s.jumps = 1; s.rampAir = true; TGO.sfx("jump"); TGO.fx(s, s.x, s.ground, "#6ee7f2", 8);
        }
      }
      s.obstacles = s.obstacles.filter(o => o.x > -120);
      s.ramps = s.ramps.filter(r => r.x > -140);
      for (const st of s.stars) {
        st.x -= s.speed * dt;
        if (!st.taken && Math.abs(st.x - s.x) < 40 && Math.abs((s.ground + s.y - 34) - st.y) < 46) {
          st.taken = true; s.bonus += 15 * s.trickMul; add(15 * s.trickMul); TGO.sfx("coin"); TGO.float(s, "+" + 15 * s.trickMul, st.x, st.y, "#ffe66d"); TGO.fx(s, st.x, st.y, "#ffe66d", 8);
        }
      }
      s.stars = s.stars.filter(st => !st.taken && st.x > -60);
      if (s.mode !== "endless" && TGO.S.time >= s.timeLimit) {
        const dist = Math.floor(s.dist / 10);
        if (dist > s.bestDist) { s.bestDist = dist; TGO.save("bestDist", dist); }
        TGO.end(`Time! ${dist} metres · ${s.flips} trick${s.flips === 1 ? "" : "s"} · ${Math.floor(TGO.S.score)} points.`);
      }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#14213a"); g.addColorStop(0.75, "#2a2a48"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#ffffff77"; for (let i = 0; i < 45; i++) { const sx = ((i * 131 - s.dist * 0.08) % W + W) % W; c.fillRect(sx, (i * 67) % 300, 2, 2); }
      c.fillStyle = "#1b2c33"; c.beginPath(); c.moveTo(0, s.ground);
      for (let x = 0; x <= W; x += 36) c.lineTo(x, s.ground - 25 - Math.sin((x + s.dist * 0.25) * 0.012) * 20);
      c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill();
      c.fillStyle = "#243841"; c.fillRect(0, s.ground, W, H - s.ground);
      c.strokeStyle = "#d6ff6455"; c.lineWidth = 3; c.setLineDash([25, 25]); c.beginPath(); c.moveTo(0, s.ground + 24); c.lineTo(W, s.ground + 24); c.stroke(); c.setLineDash([]);
      for (const r of s.ramps) {
        c.fillStyle = "#3e8a8a"; c.beginPath(); c.moveTo(r.x, s.ground + 2); c.lineTo(r.x + r.w, s.ground - 30); c.lineTo(r.x + r.w, s.ground + 2); c.closePath(); c.fill();
        c.fillStyle = "#8cff98"; c.beginPath(); c.moveTo(r.x + 8, s.ground - 2); c.lineTo(r.x + r.w - 8, s.ground - 26); c.lineTo(r.x + r.w - 8, s.ground - 18); c.lineTo(r.x + 8, s.ground + 5); c.closePath(); c.fill();
      }
      for (const o of s.obstacles) { if (o.hit) continue; c.fillStyle = "#52616f"; c.beginPath(); c.moveTo(o.x, s.ground + 2); c.lineTo(o.x + o.w / 2, s.ground - o.h); c.lineTo(o.x + o.w, s.ground + 2); c.closePath(); c.fill(); }
      for (const st of s.stars) { text(c, "★", st.x, st.y, 30, "#ffe66d"); }
      if (!(s.inv > 0 && Math.floor(TGO.S.time * 18) % 2 === 0)) {
        const bx = s.x, by = s.ground + s.y - 30;
        c.save(); c.translate(bx, by); c.rotate(s.rot + clamp(s.vy / 1600, -0.35, 0.4));
        c.strokeStyle = "#d6ff64"; c.lineWidth = 5; c.beginPath(); c.moveTo(-26, -22); c.lineTo(20, -22); c.lineTo(-4, -44); c.lineTo(26, -48); c.stroke();
        c.fillStyle = "#0b1018"; c.beginPath(); c.arc(-26, -8, 17, 0, 7); c.arc(26, -8, 17, 0, 7); c.fill();
        c.strokeStyle = "#6ee7f2"; c.lineWidth = 3; c.beginPath(); c.arc(-26, -8, 11, 0, 7); c.arc(26, -8, 11, 0, 7); c.stroke();
        c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(-6, -60, 10, 0, 7); c.fill();
        c.restore();
      }
      text(c, `${Math.floor(s.dist / 10)} m`, 22, 28, 17, "#d6ff64", "left");
      if (s.mode !== "endless") text(c, `Time ${Math.max(0, Math.ceil(s.timeLimit - TGO.S.time))}s`, W - 22, 28, 15, "#b7c3d4", "right");
      if (s.flips > 0) text(c, `Tricks ${s.flips}`, 22, 56, 14, "#ffe66d", "left");
      if (s.bestDist) text(c, `Best ${s.bestDist}m`, W / 2, 28, 12, "#6f8199");
    }
  });
  function jumpRider(s) {
    if (s.crashT > 0) return;
    if (s.jumps < 2) {
      s.vy = s.jumps === 0 ? -630 : -540; s.jumps += 1;
      TGO.sfx(s.jumps === 1 ? "jump" : "power");
      TGO.fx(s, s.x, s.ground + s.y, "#8cff98", 6, { angle: Math.PI / 2, spread: 0.8 });
    }
  }
  function landRider(s) {
    const norm = Math.atan2(Math.sin(s.rot), Math.cos(s.rot));
    s.rot = 0;
    const turns = Math.abs(s.airRot) / (Math.PI * 2);
    const full = Math.floor(turns + 0.12);
    s.airRot = 0;
    if (Math.abs(norm) > 1.15) {
      s.crashT = 0.35; TGO.shake(11); TGO.sfx("explode");
      TGO.fx(s, s.x, s.ground, "#ff6b6b", 18, { max: 260 });
      return;
    }
    if (full >= 1) {
      s.flips += full; s.trickCombo += 1;
      const pts = (120 * full + (s.trickCombo > 1 ? 40 * (s.trickCombo - 1) : 0)) * s.trickMul;
      s.bonus += pts; add(pts);
      TGO.float(s, `${full >= 2 ? "DOUBLE " : ""}SPIN +${pts}`, s.x, s.ground - 110, "#ffe66d");
      TGO.sfx("power"); TGO.fx(s, s.x, s.ground, "#ffe66d", 12);
      TGO.shake(4);
    } else {
      s.trickCombo = 0;
      TGO.fx(s, s.x, s.ground, "#8fa0b8", 5, { angle: -Math.PI / 2, spread: 0.7 });
    }
  }
})();
