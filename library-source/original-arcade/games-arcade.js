/* Original arcade and action games, part 1. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, hit, roundRect, text, key, add, end } = TGO;

  TGO.def({
    id: "snake-arena", title: "Snake Arena", genres: ["arcade", "action"],
    controls: "Arrow keys, WASD, or the on-screen pad to turn. Eat fruit and avoid the walls and your tail.",
    touch: true,
    init(s) {
      s.size = 30; s.cols = 32; s.rows = 20;
      s.snake = [{ x: 16, y: 10 }, { x: 15, y: 10 }, { x: 14, y: 10 }];
      s.dir = { x: 1, y: 0 }; s.next = { x: 1, y: 0 };
      s.timer = 0; s.step = 0.13; s.food = placeFood(s);
    },
    press(s, k) {
      const map = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
      const d = map[k]; if (!d) return;
      if (d[0] === -s.dir.x && d[1] === -s.dir.y) return;
      s.next = { x: d[0], y: d[1] };
    },
    update(s, dt) {
      s.timer += dt;
      while (s.timer >= s.step && !TGO.S.over) {
        s.timer -= s.step;
        s.dir = s.next;
        const head = { x: s.snake[0].x + s.dir.x, y: s.snake[0].y + s.dir.y };
        if (head.x < 0 || head.y < 0 || head.x >= s.cols || head.y >= s.rows) { end("You hit the wall."); return; }
        if (s.snake.some((seg, i) => i < s.snake.length - 1 && seg.x === head.x && seg.y === head.y)) { end("You bit your own tail."); return; }
        s.snake.unshift(head);
        if (head.x === s.food.x && head.y === s.food.y) {
          add(1); s.food = placeFood(s);
          s.step = Math.max(0.065, 0.13 - TGO.S.score * 0.002);
        } else s.snake.pop();
      }
    },
    draw(s, c) {
      c.fillStyle = "#0d1522"; c.fillRect(0, 0, W, H);
      c.strokeStyle = "#ffffff08"; c.lineWidth = 1;
      for (let x = 0; x <= s.cols; x++) { c.beginPath(); c.moveTo(x * 30, 0); c.lineTo(x * 30, H); c.stroke(); }
      for (let y = 0; y <= s.rows; y++) { c.beginPath(); c.moveTo(0, y * 30); c.lineTo(W, y * 30); c.stroke(); }
      c.fillStyle = "#ff6b6b"; c.beginPath(); c.arc(s.food.x * 30 + 15, s.food.y * 30 + 15, 11, 0, 7); c.fill();
      c.fillStyle = "#8cff98"; c.beginPath(); c.arc(s.food.x * 30 + 19, s.food.y * 30 + 10, 3, 0, 7); c.fill();
      s.snake.forEach((seg, i) => {
        c.fillStyle = i === 0 ? "#d6ff64" : `hsl(${88 + i * 2}, 70%, ${Math.max(34, 58 - i * 1.2)}%)`;
        roundRect(c, seg.x * 30 + 2, seg.y * 30 + 2, 26, 26, 8); c.fill();
      });
      const head = s.snake[0];
      c.fillStyle = "#0b1018";
      c.beginPath(); c.arc(head.x * 30 + (s.dir.x >= 0 ? 20 : 10), head.y * 30 + (s.dir.y === 0 ? 12 : 20), 3, 0, 7); c.fill();
    }
  });
  function placeFood(s) {
    for (let i = 0; i < 300; i++) {
      const f = { x: ri(0, s.cols - 1), y: ri(0, s.rows - 1) };
      if (!s.snake.some(seg => seg.x === f.x && seg.y === f.y)) return f;
    }
    return { x: 0, y: 0 };
  }

  TGO.def({
    id: "pong-duel", title: "Pong Duel", genres: ["arcade", "sports", "multiplayer"],
    controls: "Player 1: W / S. Player 2: Up / Down arrows or drag the right half. The right paddle is a computer until you use its keys. First to 7 wins.",
    touch: { dpad: false, action: false },
    init(s) {
      s.l = { y: H / 2 - 50, ty: H / 2 - 50 }; s.r = { y: H / 2 - 50, ty: H / 2 - 50 };
      s.ball = { x: W / 2, y: H / 2, vx: 0, vy: 0 }; s.ls = 0; s.rs = 0; s.serve = 0.8; s.rightUsed = false; s.pw = 14; s.ph = 100;
    },
    key(s, k, down) {
      if (down && (k === "arrowup" || k === "arrowdown")) { s.rightUsed = true; s.rt = (s.rt || 0) + 1; }
    },
    update(s, dt) {
      const speed = 520;
      if (key("w")) s.l.ty -= speed * dt;
      if (key("s")) s.l.ty += speed * dt;
      if (s.rightUsed) {
        if (key("arrowup")) s.r.ty -= speed * dt;
        if (key("arrowdown")) s.r.ty += speed * dt;
      } else {
        const target = s.ball.y - s.ph / 2;
        s.r.ty += clamp(target - s.r.ty, -300 * dt, 300 * dt);
      }
      s.l.ty = clamp(s.l.ty, 8, H - s.ph - 8); s.r.ty = clamp(s.r.ty, 8, H - s.ph - 8);
      s.l.y += (s.l.ty - s.l.y) * Math.min(1, dt * 20); s.r.y += (s.r.ty - s.r.y) * Math.min(1, dt * 20);
      if (s.serve > 0) {
        s.serve -= dt;
        s.ball.x = W / 2; s.ball.y = H / 2;
        if (s.serve <= 0) { s.ball.vx = 390 * (Math.random() < 0.5 ? -1 : 1); s.ball.vy = rand(-190, 190); }
        return;
      }
      const b = s.ball; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y < 10) { b.y = 10; b.vy = Math.abs(b.vy); }
      if (b.y > H - 10) { b.y = H - 10; b.vy = -Math.abs(b.vy); }
      if (b.vx < 0 && b.x - 10 < 36 + s.pw && b.x > 20 && b.y > s.l.y && b.y < s.l.y + s.ph) {
        b.x = 36 + s.pw + 10; b.vx = Math.abs(b.vx) * 1.045; b.vy += ((b.y - (s.l.y + s.ph / 2)) / (s.ph / 2)) * 190;
      }
      if (b.vx > 0 && b.x + 10 > W - 36 - s.pw && b.x < W - 20 && b.y > s.r.y && b.y < s.r.y + s.ph) {
        b.x = W - 36 - s.pw - 10; b.vx = -Math.abs(b.vx) * 1.045; b.vy += ((b.y - (s.r.y + s.ph / 2)) / (s.ph / 2)) * 190;
      }
      if (b.x < -20) { s.rs++; s.serve = 0.8; }
      if (b.x > W + 20) { s.ls++; s.serve = 0.8; }
      if (s.ls >= 7 || s.rs >= 7) end(`${s.ls >= 7 ? "Player 1" : "Player 2"} wins ${Math.max(s.ls, s.rs)}–${Math.min(s.ls, s.rs)}.`);
    },
    move(s, p) {
      if (!p.down) return;
      if (p.x < W / 2) s.l.ty = p.y - s.ph / 2;
      else { s.r.ty = p.y - s.ph / 2; s.rightUsed = true; }
    },
    draw(s, c) {
      c.fillStyle = "#0a111b"; c.fillRect(0, 0, W, H);
      c.strokeStyle = "#ffffff1c"; c.setLineDash([10, 14]); c.lineWidth = 4;
      c.beginPath(); c.moveTo(W / 2, 10); c.lineTo(W / 2, H - 10); c.stroke(); c.setLineDash([]);
      c.fillStyle = "#d6ff64"; roundRect(c, 22, s.l.y, s.pw, s.ph, 7); c.fill();
      c.fillStyle = "#6ee7f2"; roundRect(c, W - 22 - s.pw, s.r.y, s.pw, s.ph, 7); c.fill();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(s.ball.x, s.ball.y, 10, 0, 7); c.fill();
      text(c, s.ls, W / 2 - 70, 70, 54, "#d6ff64"); text(c, s.rs, W / 2 + 70, 70, 54, "#6ee7f2");
    }
  });

  TGO.def({
    id: "brick-breaker-blitz", title: "Brick Breaker Blitz", genres: ["arcade", "action"],
    controls: "Move the paddle with the mouse, touch, or A / D and arrow keys. Space launches the ball. Clear every brick to reach the next level.",
    touch: { dpad: true, action: " ", actionLabel: "FIRE" },
    init(s) {
      s.px = W / 2; s.pw = 140; s.ph = 14; s.py = 560; s.lives = 3; s.level = 1; s.bricks = [];
      makeBricks(s); resetBall(s);
    },
    press(s, k) { if ((k === " " || k === "z") && s.attached && s.launchTimer <= 0) launch(s); },
    update(s, dt) {
      const px = key("arrowleft", "a") ? -1 : key("arrowright", "d") ? 1 : 0;
      s.px = clamp(s.px + px * 760 * dt, s.pw / 2, W - s.pw / 2);
      if (s.attached) {
        s.ball.x = s.px; s.ball.y = s.py - 18;
        s.launchTimer -= dt;
        if (s.launchTimer <= 0) launch(s);
        return;
      }
      if (key("arrowleft", "a")) s.px = clamp(s.px - 760 * dt, s.pw / 2, W - s.pw / 2);
      const b = s.ball; const steps = Math.max(1, Math.ceil((Math.abs(b.vx) + Math.abs(b.vy)) * dt / 10));
      for (let step = 0; step < steps && !TGO.S.over; step++) {
        b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
        if (b.x < 12) { b.x = 12; b.vx = Math.abs(b.vx); }
        if (b.x > W - 12) { b.x = W - 12; b.vx = -Math.abs(b.vx); }
        if (b.y < 12) { b.y = 12; b.vy = Math.abs(b.vy); }
        if (b.y > H + 20) { loseLife(s); return; }
        if (b.vy > 0 && b.y + 9 > s.py - s.ph / 2 && b.y < s.py + 20 && Math.abs(b.x - s.px) < s.pw / 2 + 9) {
          b.y = s.py - s.ph / 2 - 9;
          const off = (b.x - s.px) / (s.pw / 2);
          const speed = Math.min(680, Math.hypot(b.vx, b.vy) * 1.015);
          const ang = -Math.PI / 2 + off * 1.05;
          b.vx = Math.cos(ang) * speed; b.vy = Math.sin(ang) * speed;
        }
        for (const brick of s.bricks) {
          if (!brick.alive) continue;
          if (b.x + 9 > brick.x && b.x - 9 < brick.x + brick.w && b.y + 9 > brick.y && b.y - 9 < brick.y + brick.h) {
            const overlapX = Math.min(b.x + 9 - brick.x, brick.x + brick.w - (b.x - 9));
            const overlapY = Math.min(b.y + 9 - brick.y, brick.y + brick.h - (b.y - 9));
            if (overlapX < overlapY) b.vx *= -1; else b.vy *= -1;
            brick.alive = false; add(10 + (brick.row === 0 ? 20 : 0));
            break;
          }
        }
        if (s.bricks.every(brick => !brick.alive)) {
          s.level++; add(100); makeBricks(s); resetBall(s); return;
        }
      }
    },
    move(s, p) { s.px = clamp(p.x, s.pw / 2, W - s.pw / 2); if (p.down && s.attached) launch(s); },
    down(s) { if (s.attached) launch(s); },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0d1827"); g.addColorStop(1, "#080d15"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      const colors = ["#ff6b6b", "#ffb86b", "#ffe66d", "#8cff98", "#6ee7f2"];
      for (const b of s.bricks) {
        if (!b.alive) continue;
        c.fillStyle = colors[b.row % colors.length]; roundRect(c, b.x, b.y, b.w, b.h, 7); c.fill();
        c.fillStyle = "#ffffff30"; roundRect(c, b.x + 4, b.y + 4, b.w - 8, 5, 3); c.fill();
      }
      c.fillStyle = "#d6ff64"; roundRect(c, s.px - s.pw / 2, s.py - s.ph / 2, s.pw, s.ph, 7); c.fill();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(s.ball.x, s.ball.y, 9, 0, 7); c.fill();
      text(c, `Level ${s.level}`, 20, 26, 15, "#8fa0b8", "left");
      text(c, "●".repeat(s.lives), W - 20, 26, 17, "#ff6b6b", "right");
    }
  });
  function makeBricks(s) {
    const cols = 12, rows = 4 + Math.min(2, s.level - 1), gap = 6, margin = 36, w = (W - margin * 2 - gap * (cols - 1)) / cols;
    s.bricks = [];
    for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) s.bricks.push({ x: margin + col * (w + gap), y: 62 + r * 32, w, h: 24, row: r, alive: true });
  }
  function resetBall(s) { s.attached = true; s.ball = { x: s.px, y: s.py - 18, vx: 0, vy: 0 }; s.launchTimer = 1.1; }
  function launch(s) {
    if (!s.attached) return;
    s.attached = false; s.launchTimer = 0;
    const speed = 430 + s.level * 25;
    s.ball.vx = rand(-0.5, 0.5) * speed; s.ball.vy = -Math.sqrt(Math.max(1, speed * speed - s.ball.vx * s.ball.vx));
  }
  function loseLife(s) {
    s.lives -= 1;
    if (s.lives <= 0) end(`Out of lives on level ${s.level}.`);
    else resetBall(s);
  }

  TGO.def({
    id: "star-defenders", title: "Star Defenders", genres: ["arcade", "action"],
    controls: "Move with A / D or arrow keys. Shoot with Space or Z. Touch or click the game to fire. Stop every wave before it reaches the bottom.",
    touch: { dpad: true, action: " ", actionLabel: "FIRE" },
    init(s) {
      s.x = W / 2; s.y = 540; s.bullets = []; s.ebullets = []; s.cd = 0; s.level = 1; s.lives = 3; s.enemyDir = 1; s.shoot = 0; s.firing = false; s.stars = Array.from({ length: 70 }, () => ({ x: rand(W), y: rand(H), s: rand(1, 2.4) }));
      spawnWave(s);
    },
    down(s) { s.firing = true; }, up(s) { s.firing = false; },
    update(s, dt) {
      if (key("arrowleft", "a")) s.x -= 430 * dt;
      if (key("arrowright", "d")) s.x += 430 * dt;
      s.x = clamp(s.x, 30, W - 30);
      s.cd -= dt;
      if ((key(" ") || key("z") || s.firing) && s.cd <= 0) { s.bullets.push({ x: s.x, y: s.y - 24 }); s.cd = 0.18; }
      for (const b of s.bullets) b.y -= 640 * dt;
      s.bullets = s.bullets.filter(b => b.y > -20);
      const alive = s.enemies.filter(e => e.alive);
      if (!alive.length) { s.level++; add(75); spawnWave(s); return; }
      const speed = 34 + s.level * 12;
      let edge = false;
      for (const e of alive) { e.x += speed * dt * s.enemyDir; if ((s.enemyDir > 0 && e.x > W - 58) || (s.enemyDir < 0 && e.x < 58)) edge = true; }
      if (edge) { s.enemyDir *= -1; for (const e of alive) e.y += 22; }
      s.shoot -= dt;
      if (s.shoot <= 0) {
        s.shoot = Math.max(0.28, 0.95 - s.level * 0.07);
        const shooter = pick(alive);
        s.ebullets.push({ x: shooter.x, y: shooter.y + 16 });
      }
      for (const b of s.ebullets) b.y += (260 + s.level * 18) * dt;
      s.ebullets = s.ebullets.filter(b => b.y < H + 20);
      for (const b of s.bullets) {
        for (const e of alive) {
          if (e.alive && Math.abs(b.x - e.x) < 25 && Math.abs(b.y - e.y) < 18) { e.alive = false; b.dead = true; add(15); break; }
        }
      }
      s.bullets = s.bullets.filter(b => !b.dead);
      for (const b of s.ebullets) {
        if (Math.abs(b.x - s.x) < 24 && Math.abs(b.y - s.y) < 22) { b.dead = true; s.lives--; if (s.lives <= 0) { end(`The invaders broke through on wave ${s.level}.`); return; } }
      }
      s.ebullets = s.ebullets.filter(b => !b.dead);
      if (alive.some(e => e.y > 500)) end("The invaders reached your line.");
    },
    draw(s, c) {
      c.fillStyle = "#070b14"; c.fillRect(0, 0, W, H);
      for (const st of s.stars) { c.fillStyle = "#ffffff" + (st.s > 2 ? "aa" : "55"); c.fillRect(st.x, (st.y + TGO.S.time * 14 * st.s) % H, st.s, st.s); }
      for (const e of s.enemies) if (e.alive) {
        c.fillStyle = e.row === 0 ? "#ff8fb3" : e.row === 1 ? "#6ee7f2" : "#a9adff";
        roundRect(c, e.x - 23, e.y - 14, 46, 26, 9); c.fill();
        c.fillStyle = "#0b1018"; c.beginPath(); c.arc(e.x - 9, e.y - 1, 3.5, 0, 7); c.arc(e.x + 9, e.y - 1, 3.5, 0, 7); c.fill();
      }
      c.fillStyle = "#d6ff64"; c.beginPath(); c.moveTo(s.x, s.y - 26); c.lineTo(s.x - 24, s.y + 20); c.lineTo(s.x, s.y + 12); c.lineTo(s.x + 24, s.y + 20); c.closePath(); c.fill();
      c.fillStyle = "#fff"; for (const b of s.bullets) roundRect(c, b.x - 3, b.y - 11, 6, 20, 3), c.fill();
      c.fillStyle = "#ff6b6b"; for (const b of s.ebullets) c.beginPath(), c.arc(b.x, b.y, 5, 0, 7), c.fill();
      text(c, `Wave ${s.level}`, 20, 26, 15, "#8fa0b8", "left"); text(c, "♥ ".repeat(s.lives), W - 20, 26, 18, "#ff6b6b", "right");
    }
  });
  function spawnWave(s) {
    s.enemies = [];
    for (let r = 0; r < 3 + Math.min(2, s.level - 1); r++) for (let col = 0; col < 8; col++) s.enemies.push({ x: 130 + col * 100, y: 70 + r * 52, row: r, alive: true });
    s.ebullets = []; s.shoot = 0.8;
  }

  TGO.def({
    id: "rock-blaster", title: "Rock Blaster", genres: ["arcade", "action"],
    controls: "Rotate with Left / Right or A / D. Thrust with Up or W. Shoot with Space or Z. Rocks wrap around the edges.",
    touch: { dpad: true, action: " ", actionLabel: "FIRE" },
    init(s) { s.x = W / 2; s.y = H / 2; s.a = -Math.PI / 2; s.vx = 0; s.vy = 0; s.bullets = []; s.rocks = []; s.lives = 3; s.inv = 0; s.cd = 0; for (let i = 0; i < 6; i++) spawnRock(s, true); },
    update(s, dt) {
      if (key("arrowleft", "a")) s.a -= 3.3 * dt;
      if (key("arrowright", "d")) s.a += 3.3 * dt;
      if (key("arrowup", "w")) { s.vx += Math.cos(s.a) * 320 * dt; s.vy += Math.sin(s.a) * 320 * dt; }
      s.vx *= 0.992; s.vy *= 0.992;
      s.x = (s.x + s.vx * dt + W) % W; s.y = (s.y + s.vy * dt + H) % H;
      s.cd -= dt; s.inv -= dt;
      if ((key(" ") || key("z")) && s.cd <= 0) {
        s.cd = 0.2; s.bullets.push({ x: s.x + Math.cos(s.a) * 22, y: s.y + Math.sin(s.a) * 22, vx: Math.cos(s.a) * 700 + s.vx * 0.4, vy: Math.sin(s.a) * 700 + s.vy * 0.4, life: 0.95 });
      }
      for (const b of s.bullets) { b.x = (b.x + b.vx * dt + W) % W; b.y = (b.y + b.vy * dt + H) % H; b.life -= dt; }
      s.bullets = s.bullets.filter(b => b.life > 0);
      for (const r of s.rocks) { r.x = (r.x + r.vx * dt + W) % W; r.y = (r.y + r.vy * dt + H) % H; r.rot += r.spin * dt; }
      for (const b of s.bullets) {
        for (const r of s.rocks) {
          if (!r.dead && hit(b.x, b.y, 3, r.x, r.y, r.r)) {
            b.life = 0; r.hp -= 1;
            if (r.hp <= 0) {
              r.dead = true; add(Math.round(r.r * 3));
              if (r.r > 24) for (let i = 0; i < 2; i++) {
                const child = { x: r.x + rand(-8, 8), y: r.y + rand(-8, 8), r: r.r * 0.56, vx: r.vx + rand(-90, 90), vy: r.vy + rand(-90, 90), rot: rand(6), spin: rand(-2, 2), hp: 2 };
                s.rocks.push(child);
              }
            }
            break;
          }
        }
      }
      s.rocks = s.rocks.filter(r => !r.dead);
      if (s.inv <= 0) {
        for (const r of s.rocks) {
          if (hit(s.x, s.y, 16, r.x, r.y, r.r * 0.86)) {
            s.lives--; s.inv = 2.2; s.x = W / 2; s.y = H / 2; s.vx = 0; s.vy = 0;
            if (s.lives <= 0) { end(`Ship destroyed — score ${Math.floor(TGO.S.score)}.`); return; }
            break;
          }
        }
      }
      if (!s.rocks.length) { for (let i = 0; i < 5; i++) spawnRock(s, true); add(60); }
    },
    draw(s, c) {
      c.fillStyle = "#060a12"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#ffffff22"; for (let i = 0; i < 45; i++) c.fillRect((i * 137) % W, (i * 91 + TGO.S.time * 4) % H, 2, 2);
      for (const r of s.rocks) {
        c.save(); c.translate(r.x, r.y); c.rotate(r.rot);
        c.strokeStyle = "#b7c3d4"; c.lineWidth = 2.5; c.fillStyle = "rgba(40,54,74,.9)";
        c.beginPath();
        for (let i = 0; i < 8; i++) { const ang = i / 8 * Math.PI * 2; const rr = r.r * (0.78 + ((i * 37) % 10) / 35); if (i) c.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr); else c.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr); }
        c.closePath(); c.fill(); c.stroke(); c.restore();
      }
      if (s.inv <= 0 || Math.floor(TGO.S.time * 12) % 2 === 0) {
        c.save(); c.translate(s.x, s.y); c.rotate(s.a);
        c.fillStyle = "#d6ff64"; c.beginPath(); c.moveTo(24, 0); c.lineTo(-16, -14); c.lineTo(-8, 0); c.lineTo(-16, 14); c.closePath(); c.fill();
        c.restore();
      }
      c.fillStyle = "#fff"; for (const b of s.bullets) c.beginPath(), c.arc(b.x, b.y, 3.2, 0, 7), c.fill();
      text(c, `Rocks ${s.rocks.length}`, 20, 26, 15, "#8fa0b8", "left"); text(c, "♥ ".repeat(s.lives), W - 20, 26, 18, "#ff6b6b", "right");
    }
  });
  function spawnRock(s, away) {
    let x, y;
    do { x = rand(W); y = rand(H); } while (away && Math.hypot(x - s.x, y - s.y) < 170);
    const r = rand(22, 46); const ang = rand(Math.PI * 2); const sp = rand(30, 85);
    s.rocks.push({ x, y, r, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, rot: rand(6), spin: rand(-1.6, 1.6), hp: r > 34 ? 3 : 2 });
  }

  TGO.def({
    id: "jetpack-ascent", title: "Jetpack Ascent", genres: ["arcade", "action"],
    controls: "Press Space, Up, W, or tap the screen to boost upward. Fly through the gaps and do not touch the towers.",
    touch: { dpad: false, action: " ", actionLabel: "BOOST" },
    init(s) { s.y = 300; s.vy = 0; s.pipes = []; s.timer = 0.9; s.x = 230; },
    press(s, k) { if (k === " " || k === "arrowup" || k === "w" || k === "z") s.vy = -410; },
    down(s) { s.vy = -410; },
    update(s, dt) {
      s.vy += 1380 * dt; s.y += s.vy * dt;
      if (s.y < 22 || s.y > H - 22) { end(s.y < 22 ? "You flew too high." : "You hit the ground."); return; }
      s.timer -= dt;
      if (s.timer <= 0) {
        s.timer = Math.max(1.05, 1.65 - TGO.S.score * 0.02);
        const gap = Math.max(142, 196 - TGO.S.score * 3);
        s.pipes.push({ x: W + 60, gy: rand(110, H - 110), gap, passed: false });
      }
      const speed = Math.min(360, 235 + TGO.S.score * 6);
      for (const p of s.pipes) {
        p.x -= speed * dt;
        if (!p.passed && p.x + 38 < s.x) { p.passed = true; add(1); }
        if (Math.abs(s.x - p.x) < 38 + 18) {
          if (s.y < p.gy - p.gap / 2 || s.y > p.gy + p.gap / 2) { end(`You clipped a tower at score ${TGO.S.score}.`); return; }
        }
      }
      s.pipes = s.pipes.filter(p => p.x > -60);
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#122341"); g.addColorStop(0.65, "#1b3c64"); g.addColorStop(1, "#0f2b3a"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#ffffff30"; for (let i = 0; i < 8; i++) { const x = (i * 173 - TGO.S.time * 22) % (W + 120); c.beginPath(); c.arc(x < 0 ? x + W : x, 80 + (i % 3) * 90, 28, 0, 7); c.fill(); }
      for (const p of s.pipes) {
        c.fillStyle = "#2fbb7a"; c.fillRect(p.x - 34, 0, 68, p.gy - p.gap / 2); c.fillRect(p.x - 34, p.gy + p.gap / 2, 68, H - p.gy - p.gap / 2);
        c.fillStyle = "#8cffb8"; c.fillRect(p.x - 40, p.gy - p.gap / 2 - 22, 80, 22); c.fillRect(p.x - 40, p.gy + p.gap / 2, 80, 22);
      }
      c.save(); c.translate(s.x, s.y); c.rotate(clamp(s.vy / 850, -0.5, 0.7));
      c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(0, 0, 24, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(9, -5, 4, 0, 7); c.fill();
      c.fillStyle = "#ff6b6b"; roundRect(c, -34, -7, 16, 14, 4); c.fill();
      c.fillStyle = "#ffe66d"; c.beginPath(); c.moveTo(-32, -6); c.lineTo(-48 - rand(0, 12), 0); c.lineTo(-32, 6); c.closePath(); c.fill();
      c.restore();
    }
  });

  TGO.def({
    id: "frogger-crossing", title: "Frogger Crossing", genres: ["arcade", "action"],
    controls: "Arrow keys, WASD, or the on-screen pad move the frog one square. Cross the road, ride the logs and reach the top bank.",
    touch: true,
    press(s, k) {
      const cell = 48, map = { arrowup: [0, -1, "w"], w: [0, -1, "w"], arrowdown: [0, 1, "s"], s: [0, 1, "s"], arrowleft: [-1, 0, "a"], a: [-1, 0, "a"], arrowright: [1, 0, "d"], d: [1, 0, "d"] };
      const d = map[k]; if (!d) return;
      const row = clamp(s.row + d[1], 0, 11);
      s.row = row; s.y = row * cell + cell / 2;
      if (d[0]) s.x = clamp(s.x + d[0] * cell, cell * 0.6, W - cell * 0.6);
      if (row === 0) { add(25); s.row = 11; s.y = 11 * cell + cell / 2; s.x = W / 2; s.speed += 0.08; }
    },
    init(s) {
      s.row = 11; s.x = W / 2; s.y = 11 * 48 + 24; s.speed = 1; s.cars = []; s.logs = [];
      for (let row = 7; row <= 10; row++) {
        const dir = row % 2 ? 1 : -1, count = 3 + (row % 2);
        for (let i = 0; i < count; i++) s.cars.push({ row, x: rand(W), len: rand(60, 100), dir, speed: rand(95, 155) });
      }
      for (let row = 1; row <= 4; row++) {
        const dir = row % 2 ? -1 : 1, count = 3;
        for (let i = 0; i < count; i++) s.logs.push({ row, x: (i * W / count + row * 120) % W, len: rand(150, 230), dir, speed: rand(55, 90) });
      }
    },
    update(s, dt) {
      for (const car of s.cars) { car.x = (car.x + car.dir * car.speed * s.speed * dt + W + 160) % (W + 320) - 80; }
      for (const log of s.logs) { log.x = (log.x + log.dir * log.speed * s.speed * dt + W + 260) % (W + 420) - 120; }
      const row = s.row;
      if (row >= 1 && row <= 4) {
        const log = s.logs.find(l => l.row === row && s.x > l.x && s.x < l.x + l.len);
        if (!log) { end("The frog fell in the river."); return; }
        s.x = clamp(s.x + log.dir * log.speed * s.speed * dt, 18, W - 18);
        if (s.x <= 18 || s.x >= W - 18) { end("The log carried the frog off the map."); return; }
      }
      if (row >= 7 && row <= 10) {
        for (const car of s.cars) {
          if (car.row === row && s.x + 16 > car.x && s.x - 16 < car.x + car.len) { end("A car hit the frog."); return; }
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#0f1b20"; c.fillRect(0, 0, W, H);
      const rowY = r => r * 48;
      c.fillStyle = "#163a2a"; c.fillRect(0, rowY(0), W, 48); c.fillRect(0, rowY(5), W, 96); c.fillRect(0, rowY(11), W, 48);
      c.fillStyle = "#141c27"; c.fillRect(0, rowY(7), W, 192);
      c.fillStyle = "#12324f"; c.fillRect(0, rowY(1), W, 192);
      c.strokeStyle = "#ffffff28"; c.setLineDash([22, 18]); c.lineWidth = 3;
      for (let r = 8; r <= 10; r += 1) { c.beginPath(); c.moveTo(0, rowY(r)); c.lineTo(W, rowY(r)); c.stroke(); }
      c.setLineDash([]);
      for (const log of s.logs) { c.fillStyle = "#9c6b3f"; roundRect(c, log.x, log.row * 48 + 10, log.len, 28, 12); c.fill(); c.fillStyle = "#c48a55"; roundRect(c, log.x + 8, log.row * 48 + 14, log.len - 16, 7, 4); c.fill(); }
      const colors = ["#ff8fb3", "#6ee7f2", "#ffb86b", "#a9adff"];
      s.cars.forEach((car, i) => { c.fillStyle = colors[i % 4]; roundRect(c, car.x, car.row * 48 + 10, car.len, 28, 8); c.fill(); c.fillStyle = "#0b1018"; c.beginPath(); c.arc(car.x + 16, car.row * 48 + 36, 6, 0, 7); c.arc(car.x + car.len - 16, car.row * 48 + 36, 6, 0, 7); c.fill(); });
      c.fillStyle = "#d6ff64"; c.beginPath(); c.arc(s.x, s.y, 16, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(s.x - 6, s.y - 5, 3, 0, 7); c.arc(s.x + 6, s.y - 5, 3, 0, 7); c.fill();
      text(c, "GOAL", W / 2, 24, 14, "#8cffb8");
    }
  });
})();
