/* Original racing games. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, roundRect, text, key, add, end } = TGO;

  TGO.def({
    id: "top-down-racer", title: "Top-Down Racer", genres: ["racing", "action"],
    controls: "Up / W accelerates, Down / S brakes, Left / Right or A / D steers. Drive counter-clockwise, pass all four checkpoints and finish three laps.",
    touch: { dpad: true, action: false },
    init(s) {
      s.cx = W / 2; s.cy = H / 2; s.outer = 262; s.inner = 152;
      const startAng = -0.32; const rad = 208;
      s.x = s.cx + Math.cos(startAng) * rad; s.y = s.cy + Math.sin(startAng) * rad;
      s.a = startAng + Math.PI / 2; s.speed = 0; s.laps = 0; s.cp = 0; s.cpCount = 4; s.lapStart = 0; s.bestLap = 0; s.finished = false;
    },
    update(s, dt) {
      const accel = key("arrowup", "w") ? 260 : 0;
      const brake = key("arrowdown", "s") ? 330 : 0;
      const steer = (key("arrowright", "d") ? 1 : 0) - (key("arrowleft", "a") ? 1 : 0);
      const px = s.x, py = s.y;
      s.speed += (accel - brake) * dt;
      s.speed *= 0.995;
      s.speed = clamp(s.speed, -110, 330);
      if (Math.abs(s.speed) > 8) s.a += steer * 2.2 * dt * clamp(Math.abs(s.speed) / 180, 0.4, 1.4) * Math.sign(s.speed);
      s.x += Math.cos(s.a) * s.speed * dt; s.y += Math.sin(s.a) * s.speed * dt;
      const dx = s.x - s.cx, dy = s.y - s.cy, dist = Math.hypot(dx, dy);
      if (dist > s.outer - 12) {
        const nx = dx / dist, ny = dy / dist;
        s.x = s.cx + nx * (s.outer - 12); s.y = s.cy + ny * (s.outer - 12);
        s.speed *= 0.82;
      }
      if (dist < s.inner + 12) {
        const nx = dx / dist, ny = dy / dist;
        s.x = s.cx + nx * (s.inner + 12); s.y = s.cy + ny * (s.inner + 12);
        s.speed *= 0.82;
      }
      if (dist > s.outer - 10 || dist < s.inner + 10) s.speed *= 0.94;
      const ang = Math.atan2(dy, dx);
      const target = s.cp * Math.PI / 2;
      let diff = ang - target; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < 0.32 && TGO.S.time - s.lapStart > 2) {
        s.cp += 1; add(15);
        if (s.cp >= s.cpCount) {
          const lapTime = TGO.S.time - s.lapStart; s.lapStart = TGO.S.time;
          if (!s.bestLap || lapTime < s.bestLap) s.bestLap = lapTime;
          s.laps += 1; s.cp = 0; add(60);
          if (s.laps >= 3) { s.finished = true; end(`Three laps complete in ${TGO.S.time.toFixed(1)}s. Best lap ${s.bestLap.toFixed(1)}s.`); }
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0a1017"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#1a2330"; c.beginPath(); c.arc(s.cx, s.cy, s.outer + 12, 0, 7); c.fill();
      c.fillStyle = "#0e1118"; c.beginPath(); c.arc(s.cx, s.cy, s.inner, 0, 7); c.fill();
      c.strokeStyle = "#ffffff55"; c.lineWidth = 3; c.setLineDash([16, 18]); c.beginPath(); c.arc(s.cx, s.cy, (s.outer + s.inner) / 2, 0, 7); c.stroke(); c.setLineDash([]);
      for (let i = 0; i < 4; i++) {
        const ang = i * Math.PI / 2; const active = i === s.cp;
        c.strokeStyle = active ? "#d6ff64" : "#ffffff30"; c.lineWidth = active ? 8 : 4;
        c.beginPath(); c.arc(s.cx, s.cy, (s.inner + s.outer) / 2, ang - 0.28, ang + 0.28); c.stroke();
      }
      c.fillStyle = "#8cff98"; c.beginPath(); c.arc(s.cx + Math.cos(-0.32) * ((s.inner + s.outer) / 2), s.cy + Math.sin(-0.32) * ((s.inner + s.outer) / 2), 8, 0, 7); c.fill();
      c.save(); c.translate(s.x, s.y); c.rotate(s.a);
      c.fillStyle = "#ff6b6b"; roundRect(c, -20, -13, 40, 26, 8); c.fill();
      c.fillStyle = "#2a3342"; roundRect(c, 2, -10, 16, 20, 5); c.fill();
      c.fillStyle = "#ffe66d"; c.fillRect(18, -10, 5, 7); c.fillRect(18, 3, 5, 7);
      c.restore();
      text(c, `Lap ${Math.min(3, s.laps + 1)} / 3 · Checkpoint ${s.cp + 1}/4`, 22, 28, 15, "#d6ff64", "left");
      text(c, `${Math.round(Math.abs(s.speed))} km/h`, W - 22, 28, 15, "#b7c3d4", "right");
      if (s.bestLap) text(c, `Best lap ${s.bestLap.toFixed(1)}s`, W / 2, 28, 13, "#8fa0b8");
    }
  });

  TGO.def({
    id: "lane-rush", title: "Lane Rush", genres: ["racing", "action"],
    controls: "Left / Right, A / D, tap a side of the road, or use the pad to switch lanes. Dodge traffic and keep your speed up.",
    touch: true,
    init(s) {
      s.laneCount = 4; s.roadL = 270; s.roadW = 420; s.laneW = 105; s.lane = 1; s.x = laneX(s, 1); s.y = 490;
      s.cars = []; s.spawn = 0.5; s.scroll = 300; s.dist = 0; s.passedBonus = 0;
    },
    press(s, k) {
      if (k === "arrowleft" || k === "a") s.lane = Math.max(0, s.lane - 1);
      if (k === "arrowright" || k === "d") s.lane = Math.min(s.laneCount - 1, s.lane + 1);
    },
    down(s, p) { s.lane = clamp(Math.floor((p.x - s.roadL) / s.laneW), 0, s.laneCount - 1); },
    update(s, dt) {
      s.scroll = Math.min(620, 300 + TGO.S.time * 11);
      s.dist += s.scroll * dt;
      s.x += (laneX(s, s.lane) - s.x) * Math.min(1, dt * 13);
      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = Math.max(0.34, 0.95 - TGO.S.time * 0.011);
        const occupied = s.cars.filter(car => car.y < 120).map(car => car.lane);
        const free = [0, 1, 2, 3].filter(lane => !occupied.includes(lane));
        if (free.length) {
          const lane = pick(free);
          s.cars.push({ lane, y: -90, speed: rand(90, 220), color: pick(["#ff8fb3", "#6ee7f2", "#ffe66d", "#c792ff", "#ffb86b"]) });
        }
      }
      for (const car of s.cars) {
        car.y += (s.scroll - car.speed) * dt;
        if (!car.passed && car.y > s.y + 80) { car.passed = true; s.passedBonus = (s.passedBonus || 0) + 5; }
        if (Math.abs(laneX(s, car.lane) - s.x) < 46 && Math.abs(car.y - s.y) < 74) { end(`Crash at ${Math.floor(s.dist / 10)} metres.`); return; }
      }
      s.cars = s.cars.filter(car => car.y < H + 120);
      TGO.S.score = Math.floor(s.dist / 26) + s.passedBonus;
    },
    draw(s, c) {
      c.fillStyle = "#0c1620"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#111a26"; c.fillRect(0, 0, s.roadL, H); c.fillRect(s.roadL + s.roadW, 0, W - s.roadL - s.roadW, H);
      c.fillStyle = "#202b3a"; c.fillRect(s.roadL, 0, s.roadW, H);
      c.fillStyle = "#8cff98"; c.fillRect(s.roadL - 6, 0, 6, H); c.fillRect(s.roadL + s.roadW, 0, 6, H);
      c.strokeStyle = "#ffffff55"; c.lineWidth = 4; c.setLineDash([34, 28]);
      const off = (s.dist * 1) % 62;
      for (let i = 1; i < s.laneCount; i++) { const x = s.roadL + i * s.laneW; c.beginPath(); c.moveTo(x, -62 + off); c.lineTo(x, H + off); c.stroke(); }
      c.setLineDash([]);
      for (const car of s.cars) {
        const cx = laneX(s, car.lane);
        c.fillStyle = car.color; roundRect(c, cx - 32, car.y - 54, 64, 108, 16); c.fill();
        c.fillStyle = "#0b1018"; roundRect(c, cx - 21, car.y - 26, 42, 28, 7); c.fill(); roundRect(c, cx - 21, car.y + 12, 42, 22, 7); c.fill();
      }
      c.fillStyle = "#d6ff64"; roundRect(c, s.x - 32, s.y - 58, 64, 112, 16); c.fill();
      c.fillStyle = "#0b1018"; roundRect(c, s.x - 21, s.y - 30, 42, 32, 7); c.fill(); c.fillStyle = "#2b3d55"; roundRect(c, s.x - 21, s.y + 4, 42, 20, 7); c.fill();
      text(c, `${Math.floor(s.dist / 10)} m`, 22, 28, 17, "#d6ff64", "left");
      text(c, `${Math.round(s.scroll)} km/h`, W - 22, 28, 15, "#b7c3d4", "right");
    }
  });
  function laneX(s, lane) { return s.roadL + lane * s.laneW + s.laneW / 2; }

  TGO.def({
    id: "stunt-rider", title: "Stunt Rider", genres: ["racing", "action"],
    controls: "Press Space, Up, W, or tap to jump. Press again in the air for a double jump. Leap over rocks and grab stars.",
    touch: { dpad: true, action: " ", actionLabel: "JUMP" },
    init(s) { s.x = 230; s.y = 0; s.vy = 0; s.jumps = 0; s.speed = 300; s.dist = 0; s.bonus = 0; s.obstacles = []; s.stars = []; s.spawn = 0.9; s.starTimer = 0.7; s.ground = 470; },
    press(s, k) {
      if (k === " " || k === "arrowup" || k === "w" || k === "z") {
        if (s.jumps < 2) { s.vy = s.jumps === 0 ? -630 : -540; s.jumps += 1; }
      }
    },
    down(s) { if (s.jumps < 2) { s.vy = s.jumps === 0 ? -630 : -540; s.jumps += 1; } },
    update(s, dt) {
      s.speed = Math.min(560, 300 + TGO.S.time * 9);
      s.dist += s.speed * dt;
      s.vy += 1650 * dt; s.y += s.vy * dt;
      if (s.y > 0) { s.y = 0; s.vy = 0; s.jumps = 0; }
      s.spawn -= dt;
      if (s.spawn <= 0) { s.spawn = rand(0.75, 1.35); s.obstacles.push({ x: W + 60, w: rand(38, 62), h: rand(34, 62) }); }
      s.starTimer -= dt;
      if (s.starTimer <= 0) { s.starTimer = rand(0.7, 1.4); s.stars.push({ x: W + 60, y: rand(-210, -70), taken: false }); }
      for (const o of s.obstacles) {
        o.x -= s.speed * dt;
        const bikeBottom = s.ground + s.y;
        if (!o.hit && o.x < s.x + 34 && o.x + o.w > s.x - 34 && bikeBottom > s.ground - o.h + 8) { end(`You hit a rock after ${Math.floor(s.dist / 10)} metres.`); return; }
        if (!o.hit && o.x + o.w < s.x - 34) { o.hit = true; }
      }
      s.obstacles = s.obstacles.filter(o => o.x > -120);
      for (const st of s.stars) {
        st.x -= s.speed * dt;
        if (!st.taken && Math.abs(st.x - s.x) < 40 && Math.abs((s.ground + s.y - 34) - (s.ground + st.y)) < 44) { st.taken = true; s.bonus += 15; }
      }
      s.stars = s.stars.filter(st => !st.taken && st.x > -60);
      TGO.S.score = Math.floor(s.dist / 35) + s.bonus;
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#14213a"); g.addColorStop(0.75, "#2a2a48"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#ffffff77"; for (let i = 0; i < 45; i++) c.fillRect((i * 131 - s.dist * 0.08) % W + (i * 131 - s.dist * 0.08 < 0 ? W : 0), (i * 67) % 300, 2, 2);
      c.fillStyle = "#1b2c33"; c.beginPath(); c.moveTo(0, s.ground);
      for (let x = 0; x <= W; x += 36) c.lineTo(x, s.ground - 25 - Math.sin((x + s.dist * 0.25) * 0.012) * 20);
      c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill();
      c.fillStyle = "#243841"; c.fillRect(0, s.ground, W, H - s.ground);
      c.strokeStyle = "#d6ff6455"; c.lineWidth = 3; c.setLineDash([25, 25]); c.beginPath(); c.moveTo(0, s.ground + 24); c.lineTo(W, s.ground + 24); c.stroke(); c.setLineDash([]);
      for (const o of s.obstacles) { if (o.hit) continue; c.fillStyle = "#52616f"; c.beginPath(); c.moveTo(o.x, s.ground + 2); c.lineTo(o.x + o.w / 2, s.ground - o.h); c.lineTo(o.x + o.w, s.ground + 2); c.closePath(); c.fill(); }
      for (const st of s.stars) { c.fillStyle = "#ffe66d"; text(c, "★", st.x, s.ground + st.y, 30, "#ffe66d"); }
      const bx = s.x, by = s.ground + s.y;
      c.save(); c.translate(bx, by); c.rotate(clamp(s.vy / 1400, -0.4, 0.45));
      c.strokeStyle = "#d6ff64"; c.lineWidth = 5; c.beginPath(); c.moveTo(-26, -22); c.lineTo(20, -22); c.lineTo(-4, -44); c.lineTo(26, -48); c.stroke();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(-26, -8, 17, 0, 7); c.arc(26, -8, 17, 0, 7); c.fill();
      c.strokeStyle = "#6ee7f2"; c.lineWidth = 3; c.beginPath(); c.arc(-26, -8, 11, 0, 7); c.arc(26, -8, 11, 0, 7); c.stroke();
      c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(-6, -60, 10, 0, 7); c.fill();
      c.restore();
      text(c, `${Math.floor(s.dist / 10)} m`, 22, 28, 17, "#d6ff64", "left");
    }
  });
})();
