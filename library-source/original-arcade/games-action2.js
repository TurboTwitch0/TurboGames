/* Original action, horror and shooting games, part 2. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, hit, roundRect, text, key, add, end } = TGO;

  TGO.def({
    id: "fruit-slice", title: "Fruit Slice", genres: ["arcade", "action"],
    controls: "Drag or swipe across fruit to slice it. Do not slice the bombs and do not let fruit fall off the screen. Three misses end the round.",
    touch: { dpad: false, action: false },
    init(s) { s.fruits = []; s.trail = []; s.timer = 0.4; s.lives = 3; s.combo = 0; s.comboTimer = 0; s.swiping = false; s.last = null; s.colors = ["#ff6b6b", "#ffb86b", "#ffe66d", "#8cff98", "#6ee7f2", "#ff8fd8"]; },
    spawn(s) {
      const bomb = Math.random() < 0.16;
      s.fruits.push({ x: rand(110, W - 110), y: H + 40, vx: rand(-100, 100), vy: rand(-880, -700), r: bomb ? 27 : rand(28, 39), color: pick(s.colors), rot: rand(6), spin: rand(-3, 3), bomb, dead: false, sliced: false });
    },
    update(s, dt) {
      s.timer -= dt;
      if (s.timer <= 0) { s.timer = Math.max(0.38, 0.9 - TGO.S.score * 0.012); TGO.games["fruit-slice"].spawn(s); if (Math.random() < 0.3) TGO.games["fruit-slice"].spawn(s); }
      s.comboTimer -= dt; if (s.comboTimer <= 0) s.combo = 0;
      for (const f of s.fruits) {
        f.vy += 980 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.spin * dt;
        if (f.y > H + 70 && !f.dead) {
          f.dead = true;
          if (!f.sliced && !f.bomb) { s.lives--; if (s.lives <= 0) { end(`Fruit slipped away — score ${TGO.S.score}.`); return; } }
        }
      }
      s.fruits = s.fruits.filter(f => !f.dead && f.y < H + 120);
      if (s.trail.length) s.trail.shift();
    },
    down(s, p) { s.swiping = true; s.last = { x: p.x, y: p.y }; s.trail.push({ x: p.x, y: p.y }); sliceAt(s, s.last); },
    move(s, p) {
      if (!s.swiping) return;
      const point = { x: p.x, y: p.y };
      if (s.last) sliceSegment(s, s.last, point);
      s.trail.push(point); if (s.trail.length > 12) s.trail.shift();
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
          c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(20, -f.r - 8, 4, 0, 7); c.fill();
        } else {
          c.fillStyle = f.color; c.beginPath(); c.arc(0, 0, f.r, 0, 7); c.fill();
          c.fillStyle = "#ffffff55"; c.beginPath(); c.ellipse(-f.r * 0.32, -f.r * 0.34, f.r * 0.26, f.r * 0.16, -0.6, 0, 7); c.fill();
          c.fillStyle = "#3f9b54"; c.beginPath(); c.ellipse(f.r * 0.25, -f.r * 0.86, f.r * 0.32, f.r * 0.13, -0.5, 0, 7); c.fill();
        }
        c.restore();
      }
      if (s.trail.length > 1) {
        c.strokeStyle = "#fff"; c.lineWidth = 4; c.lineCap = "round"; c.globalAlpha = 0.8; c.beginPath();
        s.trail.forEach((pt, i) => i ? c.lineTo(pt.x, pt.y) : c.moveTo(pt.x, pt.y)); c.stroke(); c.globalAlpha = 1;
      }
      text(c, `Misses left: ${s.lives}`, 20, 26, 15, "#8fa0b8", "left");
      if (s.combo > 1) text(c, `Combo ×${s.combo}`, W / 2, 30, 24, "#ffe66d");
    }
  });
  function sliceAt(s, pt) {
    for (const f of s.fruits) {
      if (f.dead || hit(pt.x, pt.y, 8, f.x, f.y, f.r)) {
        if (f.dead || !hit(pt.x, pt.y, 8, f.x, f.y, f.r)) continue;
        sliceFruit(s, f);
      }
    }
  }
  function sliceSegment(s, a, b) {
    for (let i = 0; i <= 6; i++) sliceAt(s, { x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 });
  }
  function sliceFruit(s, f) {
    if (f.dead) return;
    f.dead = true; f.sliced = true;
    if (f.bomb) { end(`Bomb! Final score ${TGO.S.score}.`); return; }
    s.combo += 1; s.comboTimer = 0.8; add(1 + Math.min(4, s.combo - 1));
  }

  TGO.def({
    id: "whack-a-mole", title: "Whack-a-Mole", genres: ["arcade", "action"],
    controls: "Click or tap a mole when it pops up. You have 30 seconds. Each hit scores one point.",
    touch: { dpad: false, action: false },
    init(s) { s.mole = null; s.timer = 0.35; s.hits = 0; s.speed = 0.86; s.flash = 0; },
    holePos(i) { return { x: W / 2 + ((i % 3) - 1) * 250, y: 150 + Math.floor(i / 3) * 150 }; },
    down(s, p) {
      if (!s.mole) return;
      const pos = this.holePos(s.mole.hole);
      if (Math.hypot(p.x - pos.x, p.y - pos.y) < 78) { add(1); s.hits++; s.flash = 0.15; s.mole = null; s.timer = Math.min(0.35, s.timer); }
    },
    update(s, dt) {
      if (TGO.S.time >= 30) { end(`Time! You hit ${s.hits} mole${s.hits === 1 ? "" : "s"}.`); return; }
      s.flash = Math.max(0, s.flash - dt);
      if (s.mole) { s.mole.life -= dt; if (s.mole.life <= 0) { s.mole = null; s.timer = rand(0.15, 0.45); } }
      else {
        s.timer -= dt;
        if (s.timer <= 0) {
          s.mole = { hole: ri(0, 8), life: Math.max(0.55, s.speed) };
          s.speed = Math.max(0.52, s.speed - 0.018); s.timer = rand(0.1, 0.3);
        }
      }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#223a2a"); g.addColorStop(1, "#132118"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 9; i++) {
        const pos = this.holePos(i);
        c.fillStyle = "#0a140d"; c.beginPath(); c.ellipse(pos.x, pos.y + 22, 80, 36, 0, 0, 7); c.fill();
        c.strokeStyle = "#6b4b2c"; c.lineWidth = 7; c.stroke();
        if (s.mole && s.mole.hole === i) {
          const rise = clamp(s.mole.life * 2.2, 0, 1);
          c.save(); c.beginPath(); c.ellipse(pos.x, pos.y + 22, 78, 34, 0, 0, 7); c.clip();
          c.fillStyle = "#a8774a"; c.beginPath(); c.arc(pos.x, pos.y + 26 - rise * 30, 45, Math.PI, 0); c.lineTo(pos.x + 45, pos.y + 30); c.lineTo(pos.x - 45, pos.y + 30); c.closePath(); c.fill();
          c.fillStyle = "#ffd0aa"; c.beginPath(); c.ellipse(pos.x, pos.y - 8 - (1 - rise) * 10, 23, 18, 0, 0, 7); c.fill();
          c.fillStyle = "#0b1018"; c.beginPath(); c.arc(pos.x - 15, pos.y - 28 - (1 - rise) * 10, 5, 0, 7); c.arc(pos.x + 15, pos.y - 28 - (1 - rise) * 10, 5, 0, 7); c.fill();
          c.fillStyle = "#ff8fb3"; c.beginPath(); c.arc(pos.x, pos.y - 18 - (1 - rise) * 10, 6, 0, 7); c.fill();
          c.restore();
        }
      }
      if (s.flash > 0) { c.fillStyle = "#ffffff22"; c.fillRect(0, 0, W, H); }
      text(c, `Time ${Math.max(0, Math.ceil(30 - TGO.S.time))}s`, 22, 28, 17, "#d6ff64", "left");
      text(c, `Hits ${s.hits}`, W - 22, 28, 17, "#f4f7fb", "right");
    }
  });

  TGO.def({
    id: "lunar-lander", title: "Lunar Lander", genres: ["arcade", "action"],
    controls: "Left / Right or A / D rotate. Up, W, or Space fires the thruster. Land gently on the flat pad with a slow speed and upright angle.",
    touch: { dpad: true, action: " ", actionLabel: "THRUST" },
    init(s) { s.x = 180; s.y = 90; s.vx = 95; s.vy = 0; s.a = 0; s.fuel = 100; s.pad = [520, 680]; },
    ground(x) {
      const padY = 505;
      if (x > 520 && x < 680) return padY;
      return 430 + Math.sin(x * 0.008) * 46 + Math.sin(x * 0.021 + 1.3) * 22;
    },
    update(s, dt) {
      if (s.fuel > 0) {
        if (key("arrowleft", "a")) s.a -= 2.8 * dt;
        if (key("arrowright", "d")) s.a += 2.8 * dt;
        if (key("arrowup", "w", " ")) {
          s.vx += Math.sin(s.a) * 150 * dt; s.vy -= Math.cos(s.a) * 170 * dt; s.fuel = Math.max(0, s.fuel - 22 * dt);
        }
      }
      s.vy += 48 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.x < 18) { s.x = 18; s.vx = Math.abs(s.vx) * 0.5; }
      if (s.x > W - 18) { s.x = W - 18; s.vx = -Math.abs(s.vx) * 0.5; }
      if (s.y < 18) { s.y = 18; s.vy = Math.max(0, s.vy); }
      const gy = this.ground(s.x);
      if (s.y + 16 >= gy) {
        const onPad = s.x > s.pad[0] + 14 && s.x < s.pad[1] - 14;
        const ok = onPad && Math.abs(s.vy) < 52 && Math.abs(s.vx) < 42 && Math.abs(s.a) < 0.24;
        if (ok) { add(Math.round(200 + s.fuel * 2)); end(`Soft touchdown! Fuel bonus included. Score ${Math.round(TGO.S.score)}.`); }
        else end(onPad ? "Too fast or tilted — the lander tipped over." : "You landed on the rocks, not the pad.");
      }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#050814"); g.addColorStop(1, "#101b33"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#ffffff99"; for (let i = 0; i < 60; i++) c.fillRect((i * 149) % W, (i * 83) % 400, 2, 2);
      c.fillStyle = "#e6ecf5"; c.beginPath(); c.arc(W - 120, 95, 38, 0, 7); c.fill(); c.fillStyle = "#101b33"; c.beginPath(); c.arc(W - 105, 86, 34, 0, 7); c.fill();
      c.fillStyle = "#33425c"; c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) c.lineTo(x, this.ground(x));
      c.lineTo(W, H); c.closePath(); c.fill();
      c.strokeStyle = "#8cff98"; c.lineWidth = 5; c.beginPath(); c.moveTo(s.pad[0], 505); c.lineTo(s.pad[1], 505); c.stroke();
      c.fillStyle = "#8cff98"; c.fillRect(s.pad[0] - 8, 499, 6, 18); c.fillRect(s.pad[1] + 2, 499, 6, 18);
      c.save(); c.translate(s.x, s.y); c.rotate(s.a);
      c.fillStyle = "#d6ff64"; c.beginPath(); c.moveTo(0, -18); c.lineTo(14, 14); c.lineTo(-14, 14); c.closePath(); c.fill();
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(0, -4, 6, 0, 7); c.fill();
      c.strokeStyle = "#b7c3d4"; c.lineWidth = 3; c.beginPath(); c.moveTo(-12, 14); c.lineTo(-20, 22); c.moveTo(12, 14); c.lineTo(20, 22); c.stroke();
      c.restore();
      text(c, `Fuel ${Math.round(s.fuel)}%`, 22, 28, 16, s.fuel > 25 ? "#d6ff64" : "#ff6b6b", "left");
      text(c, `Speed ${Math.round(Math.hypot(s.vx, s.vy))}`, W - 22, 28, 16, "#b7c3d4", "right");
    }
  });

  TGO.def({
    id: "tank-duel", title: "Tank Duel", genres: ["action", "multiplayer", "arcade"],
    controls: "Player 1: A / D rotate, W / S drive, Space fires. Player 2: Left / Right rotate, Up / Down drive, Enter fires. The right tank is a computer until you use its controls. First to 3 hits wins.",
    touch: { dpad: true, up: "w", down: "s", left: "a", right: "d", action: " ", actionLabel: "FIRE" },
    init(s) {
      s.obstacles = [{ x: 430, y: 150, w: 100, h: 70 }, { x: 430, y: 380, w: 100, h: 70 }, { x: 270, y: 280, w: 80, h: 40 }, { x: 610, y: 280, w: 80, h: 40 }];
      s.tanks = [{ x: 130, y: H / 2, a: 0, hp: 3, cd: 0 }, { x: W - 130, y: H / 2, a: Math.PI, hp: 3, cd: 0 }];
      s.bullets = []; s.resetTimer = 0; s.rightUsed = false; s.aiCd = 0.8;
    },
    key(s, k, down) {
      if (down && ["arrowleft", "arrowright", "arrowup", "arrowdown", "enter"].includes(k)) s.rightUsed = true;
    },
    update(s, dt) {
      if (s.resetTimer > 0) { s.resetTimer -= dt; if (s.resetTimer <= 0) resetTanks(s); return; }
      const [p1, p2] = s.tanks;
      drive(p1, dt, key("a"), key("d"), key("w"), key("s"), key(" "), s);
      if (s.rightUsed) drive(p2, dt, key("arrowleft"), key("arrowright"), key("arrowup"), key("arrowdown"), key("enter"), s);
      else driveTankAI(p2, p1, dt, s);
      for (const b of s.bullets) { b.x += Math.cos(b.a) * 560 * dt; b.y += Math.sin(b.a) * 560 * dt; b.life -= dt; }
      s.bullets = s.bullets.filter(b => b.life > 0 && b.x > 0 && b.x < W && b.y > 0 && b.y < H && !s.obstacles.some(o => b.x > o.x && b.x < o.x + o.w && b.y > o.y && b.y < o.y + o.h));
      for (const b of s.bullets) {
        if (b.dead) continue;
        s.tanks.forEach((tank, i) => {
          if (i !== b.owner && !b.dead && hit(b.x, b.y, 4, tank.x, tank.y, 24)) {
            b.dead = true; tank.hp -= 1; add(i === 0 ? -0 : 0);
            if (tank.hp <= 0) end(`${i === 0 ? "Player 2" : "Player 1"} wins the duel!`);
            else { s.resetTimer = 0.9; s.bullets = []; }
          }
        });
      }
      s.bullets = s.bullets.filter(b => !b.dead);
      for (let i = 0; i < 2; i++) {
        for (const o of s.obstacles) if (hit(s.tanks[i].x, s.tanks[i].y, 22, o.x + o.w / 2, o.y + o.h / 2, Math.max(o.w, o.h) / 2)) {
          s.tanks[i].x = clamp(s.tanks[i].x, i === 0 ? 28 : W / 2 + 30, i === 0 ? W / 2 - 30 : W - 28);
        }
        s.tanks[i].x = clamp(s.tanks[i].x, 28, W - 28); s.tanks[i].y = clamp(s.tanks[i].y, 28, H - 28);
      }
    },
    draw(s, c) {
      c.fillStyle = "#101820"; c.fillRect(0, 0, W, H);
      c.strokeStyle = "#ffffff08"; for (let x = 0; x < W; x += 48) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      for (let y = 0; y < H; y += 48) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      for (const o of s.obstacles) { c.fillStyle = "#394b61"; roundRect(c, o.x, o.y, o.w, o.h, 8); c.fill(); c.fillStyle = "#526a86"; roundRect(c, o.x + 5, o.y + 5, o.w - 10, 10, 4); c.fill(); }
      s.tanks.forEach((t, i) => {
        c.save(); c.translate(t.x, t.y); c.rotate(t.a);
        c.fillStyle = i === 0 ? "#d6ff64" : "#6ee7f2"; roundRect(c, -24, -19, 48, 38, 9); c.fill();
        c.fillStyle = "#0b1018"; roundRect(c, 12, -5, 32, 10, 4); c.fill();
        c.beginPath(); c.arc(0, 0, 13, 0, 7); c.fill();
        c.restore();
        for (let h = 0; h < 3; h++) { c.fillStyle = h < t.hp ? (i === 0 ? "#d6ff64" : "#6ee7f2") : "#ffffff22"; c.fillRect(24 + i * (W - 170) + h * 18, 20, 14, 8); }
      });
      for (const b of s.bullets) { c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(b.x, b.y, 6, 0, 7); c.fill(); }
      text(c, s.rightUsed ? "P2" : "CPU", W - 28, H - 18, 12, "#8fa0b8", "right");
    }
  });
  function drive(tank, dt, left, right, fwd, back, fire, s) {
    if (left) tank.a -= 2.6 * dt; if (right) tank.a += 2.6 * dt;
    const move = (fwd ? 1 : 0) - (back ? 1 : 0);
    if (move) { tank.x += Math.cos(tank.a) * 150 * move * dt; tank.y += Math.sin(tank.a) * 150 * move * dt; }
    tank.cd -= dt;
    if (fire && tank.cd <= 0) { tank.cd = 0.45; s.bullets.push({ x: tank.x + Math.cos(tank.a) * 34, y: tank.y + Math.sin(tank.a) * 34, a: tank.a, life: 2.2, owner: s.tanks.indexOf(tank) }); }
  }
  function lineBlocked(ax, ay, bx, by, obstacles) {
    for (let i = 2; i <= 30; i++) {
      const t = i / 32, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      if (obstacles.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h)) return true;
    }
    return false;
  }
  function driveTankAI(tank, enemy, dt, s) {
    s.aiCd = (s.aiCd ?? 0.8) - dt;
    const blocked = lineBlocked(tank.x, tank.y, enemy.x, enemy.y, s.obstacles);
    let aimX = enemy.x, aimY = enemy.y, waypoint = null, wpDist = 0;
    if (blocked) {
      for (const cand of [{ x: 560, y: 90 }, { x: 560, y: 510 }]) {
        if (lineBlocked(cand.x, cand.y, enemy.x, enemy.y, s.obstacles)) continue;
        if (!waypoint || Math.abs(cand.y - tank.y) < Math.abs(waypoint.y - tank.y)) waypoint = cand;
      }
      if (waypoint) {
        wpDist = Math.hypot(waypoint.x - tank.x, waypoint.y - tank.y);
        if (wpDist > 34) { aimX = waypoint.x; aimY = waypoint.y; }
      }
    }
    const dx = aimX - tank.x, dy = aimY - tank.y, dist = Math.hypot(enemy.x - tank.x, enemy.y - tank.y) || 1;
    let diff = Math.atan2(dy, dx) - tank.a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const aligned = Math.abs(diff) < 0.16;
    const fire = !blocked && aligned && dist < 650 && s.aiCd <= 0;
    if (fire) s.aiCd = 1.05 + Math.random() * 0.4;
    const approach = blocked ? wpDist > 34 : dist > 300;
    drive(tank, dt, diff < -0.06, diff > 0.06, aligned && approach, !blocked && dist < 150, fire, s);
  }
  function resetTanks(s) {
    s.tanks[0].x = 130; s.tanks[0].y = H / 2; s.tanks[0].a = 0;
    s.tanks[1].x = W - 130; s.tanks[1].y = H / 2; s.tanks[1].a = Math.PI;
    s.bullets = [];
  }

  TGO.def({
    id: "zombie-survival", title: "Zombie Survival", genres: ["horror", "action"],
    controls: "Move with WASD or arrow keys. Aim with the mouse and hold click, or press Space to fire at the nearest zombie. Survive as many waves as you can.",
    touch: { dpad: true, action: " ", actionLabel: "FIRE" },
    init(s) { s.px = W / 2; s.py = H / 2; s.hp = 100; s.zombies = []; s.bullets = []; s.cd = 0; s.spawn = 0.8; s.wave = 1; s.kills = 0; s.aim = { x: W / 2, y: 100 }; s.mouse = false; s.firing = false; s.hurt = 0; },
    move(s, p) { s.aim.x = p.x; s.aim.y = p.y; if (p.down) s.mouse = true; },
    down(s, p) { s.aim.x = p.x; s.aim.y = p.y; s.mouse = true; s.firing = true; },
    up(s) { s.firing = false; },
    update(s, dt) {
      const dx = (key("d", "arrowright") ? 1 : 0) - (key("a", "arrowleft") ? 1 : 0);
      const dy = (key("s", "arrowdown") ? 1 : 0) - (key("w", "arrowup") ? 1 : 0);
      const len = Math.hypot(dx, dy) || 1;
      s.px = clamp(s.px + dx / len * 230 * dt, 22, W - 22); s.py = clamp(s.py + dy / len * 230 * dt, 22, H - 22);
      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = Math.max(0.32, 1.15 - s.wave * 0.09);
        const edge = ri(0, 3); const x = edge === 0 ? rand(W) : edge === 1 ? W + 20 : edge === 2 ? rand(W) : -20; const y = edge === 0 ? -20 : edge === 1 ? rand(H) : edge === 2 ? H + 20 : rand(H);
        s.zombies.push({ x, y, hp: 1 + Math.floor(s.wave / 4), r: 15, sp: rand(52, 78) + s.wave * 6, hitCd: 0 });
      }
      if (s.kills > 0 && s.kills % 12 === 0 && s.zombies.every(z => z.dead)) { s.wave++; s.kills++; }
      let target = null; let bestD = 1e9;
      for (const z of s.zombies) {
        if (z.dead) continue;
        const zvx = s.px - z.x, zvy = s.py - z.y, zd = Math.hypot(zvx, zvy) || 1;
        z.x += zvx / zd * z.sp * dt; z.y += zvy / zd * z.sp * dt; z.hitCd -= dt;
        if (hit(z.x, z.y, z.r, s.px, s.py, 15) && z.hitCd <= 0) { z.hitCd = 0.55; s.hp -= 14; s.hurt = 0.2; if (s.hp <= 0) { end(`The horde got you on wave ${s.wave}. Kills: ${s.kills}.`); return; } }
        if (zd < bestD) { bestD = zd; target = z; }
      }
      s.hurt = Math.max(0, s.hurt - dt);
      s.cd -= dt;
      if ((key(" ") || key("z") || s.firing) && s.cd <= 0) {
        s.cd = 0.16;
        let ang = s.mouse ? Math.atan2(s.aim.y - s.py, s.aim.x - s.px) : target ? Math.atan2(target.y - s.py, target.x - s.px) : -Math.PI / 2;
        s.bullets.push({ x: s.px, y: s.py, vx: Math.cos(ang) * 760, vy: Math.sin(ang) * 760, life: 0.9 });
      }
      for (const b of s.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
      s.bullets = s.bullets.filter(b => b.life > 0);
      for (const b of s.bullets) for (const z of s.zombies) {
        if (!z.dead && z.hp > 0 && hit(b.x, b.y, 4, z.x, z.y, z.r)) { b.life = 0; z.hp -= 1; if (z.hp <= 0) { z.dead = true; s.kills++; add(10); } }
      }
      s.bullets = s.bullets.filter(b => b.life > 0);
      s.zombies = s.zombies.filter(z => !z.dead);
    },
    draw(s, c) {
      c.fillStyle = "#0b1210"; c.fillRect(0, 0, W, H);
      c.strokeStyle = "#1b2a22"; c.lineWidth = 1; for (let x = 0; x < W; x += 60) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } for (let y = 0; y < H; y += 60) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      for (const z of s.zombies) {
        c.fillStyle = "#73b86a"; c.beginPath(); c.arc(z.x, z.y, z.r, 0, 7); c.fill();
        c.fillStyle = "#0b1018"; c.beginPath(); c.arc(z.x - 5, z.y - 6, 3, 0, 7); c.arc(z.x + 5, z.y - 6, 3, 0, 7); c.fill();
        c.fillStyle = "#c94a4a"; c.fillRect(z.x - 6, z.y + 2, 12, 4);
      }
      c.fillStyle = "#ffd36b"; for (const b of s.bullets) c.beginPath(), c.arc(b.x, b.y, 4, 0, 7), c.fill();
      c.fillStyle = s.hurt > 0 ? "#ff9c9c" : "#e8eef5"; c.beginPath(); c.arc(s.px, s.py, 15, 0, 7); c.fill();
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(s.px, s.py, 6, 0, 7); c.fill();
      c.fillStyle = "#222c38"; c.fillRect(20, H - 28, 200, 12); c.fillStyle = s.hp > 35 ? "#8cff98" : "#ff6b6b"; c.fillRect(20, H - 28, 200 * clamp(s.hp / 100, 0, 1), 12);
      text(c, `HP ${Math.max(0, Math.round(s.hp))}`, 22, H - 44, 14, "#b7c3d4", "left"); text(c, `Wave ${s.wave} · Kills ${s.kills}`, W - 22, 28, 15, "#8fa0b8", "right");
    }
  });

  TGO.def({
    id: "dungeon-escape", title: "Dungeon Escape", genres: ["horror", "adventure", "puzzle"],
    controls: "Arrow keys or WASD move one square. Collect every key, then reach the glowing exit. Each move, the spirits move closer.",
    touch: true,
    press(s, k) {
      const map = { arrowup: [0, -1, "w"], w: [0, -1, "w"], arrowdown: [0, 1, "s"], s: [0, 1, "s"], arrowleft: [-1, 0, "a"], a: [-1, 0, "a"], arrowright: [1, 0, "d"], d: [1, 0, "d"] };
      const d = map[k]; if (!d || s.busy) return;
      const nx = s.px + d[0], ny = s.py + d[1];
      if (s.grid[ny]?.[nx] === 1 || nx < 0 || ny < 0 || nx >= s.cols || ny >= s.rows) return;
      s.px = nx; s.py = ny; s.keysLeft = s.keys.filter(keyPos => !(keyPos.x === nx && keyPos.y === ny));
      if (s.keysLeft.length !== s.keys.length) { add(15); s.keys = s.keysLeft; }
      if (s.keys.length === 0 && nx === s.exit.x && ny === s.exit.y) { add(120); s.level++; buildMaze(s); return; }
      s.turn++;
      for (const e of s.enemies) stepEnemy(s, e);
      if (s.enemies.some(e => e.x === s.px && e.y === s.py)) end(`A spirit caught you on floor ${s.level}.`);
    },
    init(s) { s.level = 1; buildMaze(s); },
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
      c.fillStyle = s.keys.length ? "#ff6b6b77" : "#d6ff64"; c.beginPath(); c.arc(gx, gy, cell * 0.28, 0, 7); c.fill();
      for (const k of s.keys) { const x = k.x * cell + ox + cell / 2, y = k.y * cell + oy + cell / 2; c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(x, y - 4, 7, 0, 7); c.fill(); c.fillRect(x - 2, y - 2, 4, 13); c.fillRect(x, y + 7, 8, 4); }
      for (const e of s.enemies) { const x = e.x * cell + ox + cell / 2, y = e.y * cell + oy + cell / 2; c.fillStyle = "#b06bff"; c.beginPath(); c.arc(x, y, cell * 0.3, 0, 7); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(x - 5, y - 2, 3, 0, 7); c.arc(x + 5, y - 2, 3, 0, 7); c.fill(); }
      const px = s.px * cell + ox + cell / 2, py = s.py * cell + oy + cell / 2;
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(px, py, cell * 0.3, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(px - 5, py - 3, 3, 0, 7); c.arc(px + 5, py - 3, 3, 0, 7); c.fill();
      text(c, `Floor ${s.level} · Keys left ${s.keys.length} · Moves ${s.turn}`, 20, 18, 13, "#b7c3d4", "left");
      text(c, "Reach the exit after taking every key", W - 20, 18, 12, "#6f8199", "right");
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
    while (q.length) {
      const [x, y] = q.shift();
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
    const cells = floorCells(s.grid).filter(c => Math.hypot(c.x - 1, c.y - 1) > 5);
    s.keys = [];
    while (s.keys.length < 3 && cells.length) s.keys.push(cells.splice(ri(0, cells.length - 1), 1)[0]);
    s.enemies = [];
    for (let i = 0; i < 2 + Math.min(2, s.level - 1); i++) {
      const spot = cells.length ? cells.splice(ri(0, cells.length - 1), 1)[0] : { x: s.cols - 2, y: 1 };
      s.enemies.push({ x: spot.x, y: spot.y });
    }
    s.distMap = null;
  }
  function stepEnemy(s, e) {
    if (s.turn % (s.level > 2 ? 1 : 1) !== 0) return;
    const dist = bfsDist(s.grid, { x: s.px, y: s.py }, s.cols, s.rows);
    let best = { x: e.x, y: e.y, d: dist[e.y]?.[e.x] ?? 9999 };
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = e.x + dx, ny = e.y + dy;
      if (nx < 0 || ny < 0 || nx >= s.cols || ny >= s.rows || s.grid[ny][nx] === 1) continue;
      const d = dist[ny]?.[nx] ?? 9999;
      if (d >= 0 && d < best.d) best = { x: nx, y: ny, d };
    }
    e.x = best.x; e.y = best.y;
  }

  TGO.def({
    id: "dark-maze", title: "Dark Maze", genres: ["horror", "adventure"],
    controls: "Move with WASD or arrow keys. Find five lanterns in the dark, then return to the green exit at the start. Avoid the shadows.",
    touch: true,
    init(s) { s.level = 1; buildDarkMaze(s); },
    update(s, dt) {
      const dx = (key("d", "arrowright") ? 1 : 0) - (key("a", "arrowleft") ? 1 : 0);
      const dy = (key("s", "arrowdown") ? 1 : 0) - (key("w", "arrowup") ? 1 : 0);
      if (dx || dy) {
        const len = Math.hypot(dx, dy) || 1;
        const sp = 190 * dt;
        const nx = s.x + dx / len * sp, ny = s.y + dy / len * sp;
        if (!blocked(s, nx, s.y)) s.x = nx;
        if (!blocked(s, s.x, ny)) s.y = ny;
      }
      for (const l of s.lamps) {
        if (!l.taken && hit(s.x, s.y, 16, l.x, l.y, 20)) { l.taken = true; add(20); }
      }
      if (s.lamps.every(l => l.taken) && hit(s.x, s.y, 16, s.exit.x, s.exit.y, 24)) {
        add(150); s.level++; buildDarkMaze(s); return;
      }
      s.enemyTimer -= dt;
      if (s.enemyTimer <= 0) {
        s.enemyTimer = Math.max(0.25, 0.5 - s.level * 0.03);
        for (const e of s.shadows) {
          const dist = bfsDist(s.grid, { x: Math.floor(s.x / s.cell), y: Math.floor(s.y / s.cell) }, s.cols, s.rows);
          let best = { x: e.cx, y: e.cy, d: dist[e.cy]?.[e.cx] ?? 9999 };
          for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = e.cx + ddx, ny = e.cy + ddy;
            if (nx < 0 || ny < 0 || nx >= s.cols || ny >= s.rows || s.grid[ny][nx] === 1) continue;
            const d = dist[ny]?.[nx] ?? 9999;
            if (d >= 0 && d < best.d) best = { x: nx, y: ny, d };
          }
          e.cx = best.x; e.cy = best.y;
          const tx = e.tx + (e.cx * s.cell - e.tx) * 0.45, ty = e.ty + (e.cy * s.cell - e.ty) * 0.45;
          e.tx = tx; e.ty = ty;
          if (hit(s.x, s.y, 15, e.tx, e.ty, 18)) { end(`A shadow found you on floor ${s.level}.`); return; }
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
      c.fillStyle = s.lamps.every(l => l.taken) ? "#d6ff64" : "#3d4b5f"; c.beginPath(); c.arc(ex, ey, 15, 0, 7); c.fill();
      for (const l of s.lamps) if (!l.taken) {
        c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(l.x, l.y, 8, 0, 7); c.fill();
        c.fillStyle = "#ffe66d30"; c.beginPath(); c.arc(l.x, l.y, 24, 0, 7); c.fill();
      }
      for (const e of s.shadows) { c.fillStyle = "#b06bff"; c.beginPath(); c.arc(e.tx, e.ty, 18, 0, 7); c.fill(); }
      c.fillStyle = "#6ee7f2"; c.beginPath(); c.arc(s.x, s.y, 15, 0, 7); c.fill();
      const g = c.createRadialGradient(s.x, s.y, 24, s.x, s.y, 235);
      g.addColorStop(0, "rgba(4,6,10,0)"); g.addColorStop(0.62, "rgba(4,6,10,.8)"); g.addColorStop(1, "rgba(4,6,10,.985)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      text(c, `Floor ${s.level} · Lanterns ${s.lamps.filter(l => !l.taken).length} left`, 20, 18, 13, "#b7c3d4", "left");
    }
  });
  function buildDarkMaze(s) {
    s.cols = 21; s.rows = 13; s.cell = 44; s.ox = (W - s.cols * s.cell) / 2; s.oy = (H - s.rows * s.cell) / 2 + 8;
    s.grid = mazeGrid(s.cols, s.rows);
    s.x = 1.5 * s.cell; s.y = 1.5 * s.cell; s.exit = { x: 1.5 * s.cell, y: 1.5 * s.cell };
    const cells = floorCells(s.grid).filter(c => Math.hypot(c.x - 1, c.y - 1) > 4);
    s.lamps = [];
    while (s.lamps.length < 5 && cells.length) { const p = cells.splice(ri(0, cells.length - 1), 1)[0]; s.lamps.push({ x: (p.x + 0.5) * s.cell, y: (p.y + 0.5) * s.cell, taken: false }); }
    s.shadows = [];
    for (let i = 0; i < 1 + Math.min(2, s.level - 1); i++) {
      const p = cells.length ? cells.splice(ri(0, cells.length - 1), 1)[0] : { x: s.cols - 2, y: s.rows - 2 };
      s.shadows.push({ cx: p.x, cy: p.y, tx: (p.x + 0.5) * s.cell, ty: (p.y + 0.5) * s.cell });
    }
    s.enemyTimer = 0.4;
  }
  function blocked(s, x, y) {
    const r = 11; const gx = Math.floor(x / s.cell), gy = Math.floor(y / s.cell);
    if (gx < 0 || gy < 0 || gx >= s.cols || gy >= s.rows) return true;
    if (s.grid[gy][gx] === 1) return true;
    return false;
  }
})();
