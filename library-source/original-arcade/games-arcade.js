/* Original arcade and action games, part 1. */
(function () {
  "use strict";
  const { W, H, rand, ri, pick, clamp, hit, roundRect, text, key, add, end, win, sfx, fx, float, shake, load, save } = TGO;

  /* ============================== SNAKE ARENA ============================== */
  TGO.def({
    id: "snake-arena", title: "Snake Arena", genres: ["arcade", "action"],
    controls: "Arrow keys, WASD, or the on-screen pad to turn. Eat fruit and avoid walls and your tail.",
    tutorial: ["You cannot reverse direction.", "Every fifth bite spawns a golden fruit worth 3 points.", "Eat again quickly to build a combo for bonus points."],
    modes: [
      { id: "classic", label: "Classic", desc: "Walls and your tail end the run. Speed rises as you grow." },
      { id: "portal", label: "Portal Walls", desc: "Edges wrap around. Your tail still bites." },
      { id: "practice", label: "Practice · 60s", desc: "Slow pace, wrapping walls, tail hits trim you instead of ending the run." }
    ],
    touch: true,
    init(s, mode) {
      s.mode = mode || "classic";
      s.cols = 32; s.rows = 20;
      s.snake = [{ x: 16, y: 10 }, { x: 15, y: 10 }, { x: 14, y: 10 }];
      s.dir = { x: 1, y: 0 }; s.queue = [];
      s.timer = 0;
      s.practice = s.mode === "practice";
      s.wrap = s.mode !== "classic";
      s.step = s.practice ? 0.16 : 0.13;
      s.eats = 0; s.combo = 0; s.comboTimer = 0; s.bestCombo = 0;
      s.timeLeft = 60;
      s.food = placeFood(s, false);
      float(s, "Go!", W / 2, 110, "#d6ff64");
    },
    press(s, k) {
      const map = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
      const d = map[k]; if (!d) return;
      const last = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
      if (d[0] === -last.x && d[1] === -last.y) return;
      if (d[0] === last.x && d[1] === last.y) return;
      if (s.queue.length < 2) { s.queue.push({ x: d[0], y: d[1] }); sfx("move", 3); }
    },
    update(s, dt) {
      if (s.practice) {
        s.timeLeft -= dt;
        if (s.timeLeft <= 0) { end(`Practice complete — ${Math.floor(TGO.S.score)} points, best combo ×${s.bestCombo}.`); return; }
      }
      if (s.comboTimer > 0) { s.comboTimer -= dt; if (s.comboTimer <= 0) s.combo = 0; }
      s.timer += dt;
      while (s.timer >= s.step && !TGO.S.over) {
        s.timer -= s.step;
        if (s.queue.length) s.dir = s.queue.shift();
        let hx = s.snake[0].x + s.dir.x, hy = s.snake[0].y + s.dir.y;
        if (s.wrap) { hx = (hx + s.cols) % s.cols; hy = (hy + s.rows) % s.rows; }
        else if (hx < 0 || hy < 0 || hx >= s.cols || hy >= s.rows) {
          sfx("hurt"); shake(9); fx(s, s.snake[0].x * 30 + 15, s.snake[0].y * 30 + 15, "#ff6b6b", 18);
          end("You hit the wall."); return;
        }
        const eating = hx === s.food.x && hy === s.food.y;
        const body = eating ? s.snake : s.snake.slice(0, -1);
        if (body.some(seg => seg.x === hx && seg.y === hy)) {
          if (s.practice) {
            s.snake = s.snake.slice(0, 4); s.combo = 0;
            sfx("hurt"); shake(5); fx(s, hx * 30 + 15, hy * 30 + 15, "#ff8fb3", 10);
            s.snake.unshift({ x: hx, y: hy });
            s.snake.pop();
            continue;
          }
          sfx("hurt"); shake(9); fx(s, hx * 30 + 15, hy * 30 + 15, "#ff6b6b", 18);
          end("You bit your own tail."); return;
        }
        s.snake.unshift({ x: hx, y: hy });
        if (eating) {
          const golden = s.food.golden;
          s.combo = s.comboTimer > 0 ? Math.min(5, s.combo + 1) : 1;
          s.bestCombo = Math.max(s.bestCombo, s.combo);
          s.comboTimer = 2.5;
          const base = golden ? 3 : 1;
          const bonus = s.combo > 1 ? Math.min(2, s.combo - 1) : 0;
          add(base + bonus);
          if (golden) { sfx("power"); float(s, `+${base + bonus} GOLDEN`, hx * 30 + 15, hy * 30 + 6, "#ffe66d"); }
          else { sfx("coin", s.combo); float(s, `+${base + bonus}`, hx * 30 + 15, hy * 30 + 6, "#d6ff64"); }
          fx(s, hx * 30 + 15, hy * 30 + 15, golden ? "#ffe66d" : "#ff6b6b", golden ? 16 : 10);
          s.eats += 1;
          s.food = placeFood(s, s.eats % 5 === 0);
          if (!s.practice) s.step = Math.max(0.065, 0.13 - TGO.S.score * 0.002);
        } else s.snake.pop();
      }
    },
    draw(s, c) {
      c.fillStyle = "#0d1522"; c.fillRect(0, 0, W, H);
      c.strokeStyle = "#ffffff08"; c.lineWidth = 1;
      for (let x = 0; x <= s.cols; x++) { c.beginPath(); c.moveTo(x * 30, 0); c.lineTo(x * 30, H); c.stroke(); }
      for (let y = 0; y <= s.rows; y++) { c.beginPath(); c.moveTo(0, y * 30); c.lineTo(W, y * 30); c.stroke(); }
      if (s.wrap) {
        c.strokeStyle = "#6ee7f255"; c.lineWidth = 4; c.setLineDash([10, 10]);
        c.strokeRect(4, 4, W - 8, H - 8); c.setLineDash([]);
        text(c, "PORTAL EDGES", W - 16, 20, 10, "#6ee7f2", "right");
      }
      const pulse = 1 + Math.sin(TGO.S.time * 6) * 0.08;
      const foodColor = s.food.golden ? "#ffe66d" : "#ff6b6b";
      c.fillStyle = foodColor; c.beginPath(); c.arc(s.food.x * 30 + 15, s.food.y * 30 + 15, 11 * pulse, 0, 7); c.fill();
      c.fillStyle = s.food.golden ? "#fff7c2" : "#ffb1b1"; c.beginPath(); c.arc(s.food.x * 30 + 19, s.food.y * 30 + 10, 3, 0, 7); c.fill();
      if (s.food.golden) text(c, "★", s.food.x * 30 + 15, s.food.y * 30 + 16, 13, "#7a5a00");
      s.snake.forEach((seg, i) => {
        c.fillStyle = i === 0 ? "#d6ff64" : `hsl(${88 + Math.min(i, 40) * 2}, 70%, ${Math.max(32, 58 - i * 1.1)}%)`;
        roundRect(c, seg.x * 30 + 2, seg.y * 30 + 2, 26, 26, 8); c.fill();
      });
      const head = s.snake[0];
      c.fillStyle = "#0b1018";
      c.beginPath(); c.arc(head.x * 30 + (s.dir.x >= 0 ? 20 : 10), head.y * 30 + (s.dir.y === 0 ? 12 : 20), 3, 0, 7); c.fill();
      if (s.combo > 1) text(c, `Combo ×${s.combo}`, W / 2, 22, 18, "#ffe66d");
      if (s.practice) text(c, `Time ${Math.max(0, Math.ceil(s.timeLeft))}s`, 20, 22, 15, "#8fa0b8", "left");
    }
  });
  function placeFood(s, golden) {
    for (let i = 0; i < 400; i++) {
      const f = { x: ri(0, s.cols - 1), y: ri(0, s.rows - 1), golden: !!golden };
      if (!s.snake.some(seg => seg.x === f.x && seg.y === f.y)) return f;
    }
    return { x: 0, y: 0, golden: !!golden };
  }

  /* ============================== PONG DUEL ============================== */
  TGO.def({
    id: "pong-duel", title: "Pong Duel", genres: ["arcade", "sports", "multiplayer"],
    controls: "Player 1: W / S. Player 2: Up / Down arrows or drag the right half. Drag the left half to move Player 1. First to 7 wins.",
    tutorial: ["Hit the ball with the edge of your paddle to change its angle.", "Each rally makes the ball faster.", "In 2-player mode, arrows control the right paddle."],
    modes: [
      { id: "cpu", label: "Vs Computer", desc: "Play the computer. First to 7 points wins." },
      { id: "hard", label: "Hard CPU", desc: "A faster ball and a sharper computer paddle." },
      { id: "2p", label: "2 Players", desc: "W / S against Arrow keys. Local multiplayer." }
    ],
    touch: { dpad: false, action: false },
    init(s, mode) {
      s.mode = mode || "cpu";
      s.l = { y: H / 2 - 50, ty: H / 2 - 50, vy: 0 };
      s.r = { y: H / 2 - 50, ty: H / 2 - 50, vy: 0 };
      s.ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, speed: 0 };
      s.ls = 0; s.rs = 0; s.serve = 0.9; s.serveDir = Math.random() < 0.5 ? 1 : -1;
      s.pw = 14; s.ph = 100; s.rally = 0; s.target = 7; s.lastScorer = "left";
      s.modeName = TGO.modeDef(s.mode).label;
    },
    down(s, p) {
      if (p.x < W / 2) s.dragL = p.y;
      else if (s.mode === "2p") s.dragR = p.y;
    },
    move(s, p) {
      if (!p.down) return;
      if (p.x < W / 2) s.dragL = p.y;
      else if (s.mode === "2p") s.dragR = p.y;
    },
    up(s) { s.dragL = null; s.dragR = null; },
    update(s, dt) {
      const speed = 560;
      if (s.dragL !== null && s.dragL !== undefined) s.l.ty = s.dragL - s.ph / 2;
      else {
        if (key("w")) s.l.ty -= speed * dt;
        if (key("s")) s.l.ty += speed * dt;
      }
      if (s.mode === "2p") {
        if (s.dragR !== null && s.dragR !== undefined) s.r.ty = s.dragR - s.ph / 2;
        else {
          if (key("arrowup")) s.r.ty -= speed * dt;
          if (key("arrowdown")) s.r.ty += speed * dt;
        }
      } else {
        const cfg = s.mode === "hard" ? { track: 520, err: 12, react: 0.05 } : { track: 350, err: 46, react: 0.1 };
        const ball = s.ball;
        const predict = ball.vx > 0 ? ball.y + ball.vy * cfg.react : H / 2;
        const wobble = Math.sin(TGO.S.time * 1.7) * cfg.err;
        const target = predict + wobble - s.ph / 2;
        s.r.ty += clamp(target - s.r.ty, -cfg.track * dt, cfg.track * dt);
      }
      s.l.ty = clamp(s.l.ty, 8, H - s.ph - 8); s.r.ty = clamp(s.r.ty, 8, H - s.ph - 8);
      const beforeL = s.l.y, beforeR = s.r.y;
      s.l.y += (s.l.ty - s.l.y) * Math.min(1, dt * 22);
      s.r.y += (s.r.ty - s.r.y) * Math.min(1, dt * 22);
      s.l.vy = (s.l.y - beforeL) / Math.max(dt, 0.001);
      s.r.vy = (s.r.y - beforeR) / Math.max(dt, 0.001);

      const b = s.ball;
      if (s.serve > 0) {
        s.serve -= dt;
        b.x = W / 2; b.y = H / 2; b.vx = 0; b.vy = 0;
        if (s.serve <= 0) {
          const base = s.mode === "hard" ? 500 : 420;
          b.speed = base;
          b.vx = s.serveDir * base;
          b.vy = rand(-140, 140);
          s.rally = 0;
          sfx("select");
        }
        return;
      }
      const steps = Math.max(1, Math.ceil(Math.abs(b.vx) * dt / 8));
      for (let i = 0; i < steps; i++) {
        const d = dt / steps;
        b.x += b.vx * d; b.y += b.vy * d;
        if (b.y < 10) { b.y = 10; b.vy = Math.abs(b.vy); sfx("bounce", 2); }
        if (b.y > H - 10) { b.y = H - 10; b.vy = -Math.abs(b.vy); sfx("bounce", 2); }
        const lx = 42, rx = W - 42;
        if (b.vx < 0 && b.x - 10 < lx && b.x > lx - 30 && b.y > s.l.y - 6 && b.y < s.l.y + s.ph + 6) {
          b.x = lx + 11;
          const off = clamp((b.y - (s.l.y + s.ph / 2)) / (s.ph / 2), -1, 1);
          const spd = Math.min(920, b.speed * 1.06 + 8);
          const ang = off * 1.0;
          b.vx = Math.cos(ang) * spd; b.vy = Math.sin(ang) * spd + clamp(s.l.vy, -400, 400) * 0.22;
          b.speed = Math.hypot(b.vx, b.vy);
          s.rally++; s.lastScorer = "left";
          sfx("hit", Math.min(12, s.rally)); fx(s, b.x, b.y, "#d6ff64", 8, { angle: 0, spread: 0.7 }); shake(2);
        }
        if (b.vx > 0 && b.x + 10 > rx && b.x < rx + 30 && b.y > s.r.y - 6 && b.y < s.r.y + s.ph + 6) {
          b.x = rx - 11;
          const off = clamp((b.y - (s.r.y + s.ph / 2)) / (s.ph / 2), -1, 1);
          const spd = Math.min(920, b.speed * 1.06 + 8);
          const ang = off * 1.0;
          b.vx = -Math.cos(ang) * spd; b.vy = Math.sin(ang) * spd + clamp(s.r.vy, -400, 400) * 0.22;
          b.speed = Math.hypot(b.vx, b.vy);
          s.rally++; s.lastScorer = "right";
          sfx("hit", Math.min(12, s.rally)); fx(s, b.x, b.y, "#6ee7f2", 8, { angle: Math.PI, spread: 0.7 }); shake(2);
        }
        if (b.x < 0 || b.x > W) {
          const leftScored = b.x > W;
          if (leftScored) s.ls++; else s.rs++;
          sfx("score"); shake(6);
          fx(s, leftScored ? W - 6 : 6, clamp(b.y, 20, H - 20), leftScored ? "#d6ff64" : "#ff6b6b", 18, { angle: leftScored ? Math.PI : 0, spread: 0.9 });
          if (s.ls >= s.target) {
            if (s.mode === "2p") win(`Player 1 wins ${s.ls}–${s.rs}!`);
            else win(`You win ${s.ls}–${s.rs}!`);
            return;
          }
          if (s.rs >= s.target) {
            if (s.mode === "2p") win(`Player 2 wins ${s.rs}–${s.ls}!`);
            else end(`Computer wins ${s.rs}–${s.ls}.`);
            return;
          }
          s.serveDir = leftScored ? 1 : -1;
          s.serve = 0.85;
          b.x = W / 2; b.y = H / 2; b.vx = 0; b.vy = 0; b.speed = 0;
          return;
        }
      }
    },
    draw(s, c) {
      c.fillStyle = "#081019"; c.fillRect(0, 0, W, H);
      c.strokeStyle = "#ffffff22"; c.lineWidth = 3; c.setLineDash([18, 18]);
      c.beginPath(); c.moveTo(W / 2, 16); c.lineTo(W / 2, H - 16); c.stroke(); c.setLineDash([]);
      c.strokeStyle = "#ffffff10"; c.lineWidth = 2; c.strokeRect(22, 16, W - 44, H - 32);
      c.fillStyle = "#d6ff6455"; c.beginPath(); c.arc(42, s.l.y + s.ph / 2, 44, 0, 7); c.fill();
      c.fillStyle = "#6ee7f255"; c.beginPath(); c.arc(W - 42, s.r.y + s.ph / 2, 44, 0, 7); c.fill();
      c.fillStyle = "#d6ff64"; roundRect(c, 35, s.l.y, s.pw, s.ph, 7); c.fill();
      c.fillStyle = s.mode === "2p" ? "#6ee7f2" : "#ff8fb3"; roundRect(c, W - 35 - s.pw, s.r.y, s.pw, s.ph, 7); c.fill();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(s.ball.x, s.ball.y, 10, 0, 7); c.fill();
      c.fillStyle = "#ffffff55"; c.beginPath(); c.arc(s.ball.x - 3, s.ball.y - 3, 3.5, 0, 7); c.fill();
      text(c, String(s.ls), W / 2 - 70, 52, 44, "#d6ff64");
      text(c, String(s.rs), W / 2 + 70, 52, 44, s.mode === "2p" ? "#6ee7f2" : "#ff8fb3");
      text(c, s.mode === "2p" ? "PLAYER 1  ·  PLAYER 2" : "PLAYER 1  ·  COMPUTER", W / 2, 98, 12, "#8fa0b8");
      if (s.rally > 1) text(c, `Rally ×${s.rally}`, W / 2, 126, 14, "#ffe66d");
      if (s.serve > 0) text(c, "Get ready...", W / 2, H - 60, 18, "#d6ff64");
    }
  });

  /* ============================ BRICK BREAKER BLITZ ============================ */
  TGO.def({
    id: "brick-breaker-blitz", title: "Brick Breaker Blitz", genres: ["arcade", "action"],
    controls: "Move the paddle with the mouse, touch, or A / D and arrow keys. Space or Z launches the ball.",
    tutorial: ["Catch falling capsules for power-ups: W wide paddle, M multi-ball, L extra life, S slow ball.", "Hard bricks show cracks and need two or three hits.", "Campaign has six levels. Endless keeps going."],
    modes: [
      { id: "campaign", label: "Campaign · 6 Levels", desc: "Clear six patterned stages with power-ups and hard bricks." },
      { id: "endless", label: "Endless", desc: "Stages keep coming with tougher bricks and faster balls." },
      { id: "practice", label: "Practice", desc: "Five lives, slower ball, no pressure." }
    ],
    touch: { dpad: true, action: " ", actionLabel: "FIRE" },
    init(s, mode) {
      s.mode = mode || "campaign";
      s.px = W / 2; s.pw = 140; s.basePw = 140; s.ph = 14; s.py = 556;
      s.lives = s.mode === "practice" ? 5 : 3;
      s.level = 1; s.balls = []; s.powerups = [];
      s.fxTimers = { wide: 0, slow: 0 };
      s.flash = 0;
      buildLevel(s);
      resetBall(s);
    },
    press(s, k) { if (k === " " || k === "z") launchBalls(s); },
    move(s, p) { s.px = clamp(p.x, s.pw / 2, W - s.pw / 2); if (p.down) launchBalls(s); },
    down(s) { launchBalls(s); },
    update(s, dt) {
      s.flash = Math.max(0, s.flash - dt);
      if (s.fxTimers.wide > 0) s.fxTimers.wide -= dt;
      if (s.fxTimers.slow > 0) s.fxTimers.slow -= dt;
      const wantW = s.fxTimers.wide > 0 ? 210 : s.basePw;
      if (s.pw !== wantW) s.pw += clamp(wantW - s.pw, -500 * dt, 500 * dt);
      const dir = (key("arrowright", "d") ? 1 : 0) - (key("arrowleft", "a") ? 1 : 0);
      if (dir) s.px = clamp(s.px + dir * 780 * dt, s.pw / 2, W - s.pw / 2);
      if (key(" ") || key("z")) launchBalls(s);
      let attachedCount = 0;
      for (const b of s.balls) {
        if (b.attached) { b.x = s.px; b.y = s.py - 18; attachedCount++; }
      }
      if (attachedCount) s.launchTimer -= dt;
      if (attachedCount && s.launchTimer <= 0) launchBalls(s);
      const slowMul = s.fxTimers.slow > 0 ? 0.78 : 1;
      for (const b of s.balls) {
        if (b.attached) continue;
        b.trail = b.trail || [];
        b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 6) b.trail.shift();
        const steps = Math.max(1, Math.ceil((Math.abs(b.vx) + Math.abs(b.vy)) * dt / 9));
        for (let step = 0; step < steps && !TGO.S.over; step++) {
          const d = dt / steps;
          b.x += b.vx * slowMul * d; b.y += b.vy * slowMul * d;
          if (b.x < 12) { b.x = 12; b.vx = Math.abs(b.vx); sfx("bounce", 3); }
          if (b.x > W - 12) { b.x = W - 12; b.vx = -Math.abs(b.vx); sfx("bounce", 3); }
          if (b.y < 12) { b.y = 12; b.vy = Math.abs(b.vy); sfx("bounce", 3); }
          if (b.y > H + 24) { b.dead = true; break; }
          if (b.vy > 0 && b.y + 9 > s.py - s.ph / 2 && b.y < s.py + 20 && Math.abs(b.x - s.px) < s.pw / 2 + 9) {
            b.y = s.py - s.ph / 2 - 9;
            const off = clamp((b.x - s.px) / (s.pw / 2), -1, 1);
            const speed = Math.min(760, Math.hypot(b.vx, b.vy) * 1.02 + 4);
            const ang = -Math.PI / 2 + off * 1.05;
            b.vx = Math.cos(ang) * speed; b.vy = Math.sin(ang) * speed;
            sfx("bounce", 5);
          }
          for (const brick of s.bricks) {
            if (!brick.alive) continue;
            if (b.x + 9 > brick.x && b.x - 9 < brick.x + brick.w && b.y + 9 > brick.y && b.y - 9 < brick.y + brick.h) {
              const overlapX = Math.min(b.x + 9 - brick.x, brick.x + brick.w - (b.x - 9));
              const overlapY = Math.min(b.y + 9 - brick.y, brick.y + brick.h - (b.y - 9));
              if (overlapX < overlapY) b.vx *= -1; else b.vy *= -1;
              brick.hp -= 1;
              shake(2);
              if (brick.hp <= 0) {
                brick.alive = false;
                const pts = 10 + (brick.hard ? 8 : 0) + Math.round(brick.row * 1.5);
                add(pts);
                sfx(brick.hard ? "explode" : "hit", brick.hard ? 0 : 3);
                fx(s, brick.x + brick.w / 2, brick.y + brick.h / 2, brick.color, brick.hard ? 12 : 7);
                float(s, `+${pts}`, brick.x + brick.w / 2, brick.y + 4, "#d6ff64");
                maybeDropPowerup(s, brick);
              } else {
                add(3);
                sfx("hit", 5);
                fx(s, b.x, b.y, brick.color, 5);
              }
              break;
            }
          }
          if (s.bricks.every(br => !br.alive)) {
            add(100);
            sfx("power");
            fx(s, W / 2, 200, "#ffe66d", 36, { max: 320 });
            shake(5);
            if (s.mode === "campaign" && s.level >= 6) { win(`Campaign complete — all 6 levels cleared with ${s.lives} lives left!`); return; }
            s.level += 1;
            if (s.mode === "practice") s.lives = Math.max(s.lives, 3);
            buildLevel(s); resetBall(s);
            float(s, `Level ${s.level}`, W / 2, 180, "#d6ff64");
            return;
          }
        }
      }
      s.balls = s.balls.filter(b => !b.dead);
      for (const pu of s.powerups) {
        pu.y += 150 * dt; pu.rot += dt * 2;
        if (pu.y > s.py - 26 && pu.y < s.py + 22 && Math.abs(pu.x - s.px) < s.pw / 2 + 22) {
          pu.taken = true;
          collectPowerup(s, pu);
        }
        if (pu.y > H + 30) pu.taken = true;
      }
      s.powerups = s.powerups.filter(p => !p.taken);
      if (!s.balls.length) {
        s.lives -= 1;
        sfx("hurt"); shake(8);
        fx(s, s.px, H - 20, "#ff6b6b", 16);
        if (s.lives <= 0) { end(`Out of lives on level ${s.level}.`); return; }
        resetBall(s);
      }
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0d1827"); g.addColorStop(1, "#080d15"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (const brick of s.bricks) {
        if (!brick.alive) continue;
        c.fillStyle = brick.color; roundRect(c, brick.x, brick.y, brick.w, brick.h, 7); c.fill();
        c.fillStyle = "#ffffff30"; roundRect(c, brick.x + 4, brick.y + 4, brick.w - 8, 5, 3); c.fill();
        if (brick.hp > 1) {
          c.strokeStyle = "#0b101877"; c.lineWidth = 2;
          c.beginPath(); c.moveTo(brick.x + 8, brick.y + brick.h - 6); c.lineTo(brick.x + brick.w / 2, brick.y + 6); c.lineTo(brick.x + brick.w - 9, brick.y + brick.h - 8); c.stroke();
        }
        if (brick.hard) { c.strokeStyle = "#ffffff45"; c.lineWidth = 1.5; roundRect(c, brick.x + 1, brick.y + 1, brick.w - 2, brick.h - 2, 6); c.stroke(); }
      }
      for (const pu of s.powerups) {
        c.save(); c.translate(pu.x, pu.y); c.rotate(Math.sin(pu.rot) * 0.3);
        c.fillStyle = pu.color; c.beginPath(); c.arc(0, 0, 15, 0, 7); c.fill();
        c.strokeStyle = "#ffffff88"; c.lineWidth = 2; c.stroke();
        text(c, pu.letter, 0, 1, 15, "#0b1018", "center", 800);
        c.restore();
      }
      for (const b of s.balls) {
        if (b.trail) for (let i = 0; i < b.trail.length; i++) {
          const t = b.trail[i]; c.globalAlpha = (i + 1) / b.trail.length * 0.35;
          c.fillStyle = "#ffffff"; c.beginPath(); c.arc(t.x, t.y, 5, 0, 7); c.fill();
        }
        c.globalAlpha = 1;
        c.fillStyle = "#fff"; c.beginPath(); c.arc(b.x, b.y, 9, 0, 7); c.fill();
        c.fillStyle = "#d6ff6455"; c.beginPath(); c.arc(b.x, b.y, 13, 0, 7); c.fill();
      }
      c.fillStyle = s.fxTimers.wide > 0 ? "#6ee7f2" : "#d6ff64";
      roundRect(c, s.px - s.pw / 2, s.py - s.ph / 2, s.pw, s.ph, 7); c.fill();
      c.fillStyle = "#ffffff40"; roundRect(c, s.px - s.pw / 2 + 8, s.py - s.ph / 2 + 2, s.pw - 16, 4, 2); c.fill();
      text(c, s.mode === "campaign" ? `Level ${s.level} / 6` : s.mode === "endless" ? `Endless · Level ${s.level}` : `Practice · Level ${s.level}`, 20, 26, 15, "#8fa0b8", "left");
      text(c, "●".repeat(Math.max(0, s.lives)), W - 20, 26, 17, "#ff6b6b", "right");
      if (s.fxTimers.wide > 0) text(c, `WIDE ${s.fxTimers.wide.toFixed(1)}s`, 20, 50, 12, "#6ee7f2", "left");
      if (s.fxTimers.slow > 0) text(c, `SLOW ${s.fxTimers.slow.toFixed(1)}s`, 20, 68, 12, "#6ee7f2", "left");
      if (s.flash > 0) { c.fillStyle = `rgba(214,255,100,${s.flash})`; c.fillRect(0, 0, W, H); }
    }
  });
  function buildLevel(s) {
    const cols = 12, gap = 6, margin = 36, w = (W - margin * 2 - gap * (cols - 1)) / cols;
    const colors = ["#ff6b6b", "#ffb86b", "#ffe66d", "#8cff98", "#6ee7f2", "#c792ff"];
    const stage = s.mode === "endless" ? (s.level - 1) % 5 : Math.min(5, s.level - 1);
    const cycle = Math.floor((s.level - 1) / 5);
    const rows = s.mode === "endless" ? 5 : stage === 0 ? 4 : stage === 1 ? 5 : 5;
    s.bricks = [];
    for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
      const row = rows - 1 - r;
      let exists = true, hard = false;
      if (stage === 1) exists = (r + col) % 2 === 0 || r === 0 || r === rows - 1;
      else if (stage === 2) exists = Math.abs(col - 5.5) + Math.abs(r - 2) * 0.9 < 6.4;
      else if (stage === 3) { hard = (r === 0 || r === rows - 1) && col % 2 === 0; exists = !(col === 0 || col === cols - 1) || r === 0; }
      else if (stage === 4) { exists = !(col >= 4 && col <= 7 && r >= 1 && r <= 2); hard = r === 0 || (col === 5 || col === 6); }
      else if (stage === 5) { exists = !(col + r === 4 && col < 5); hard = (r + col) % 3 === 0; }
      if (cycle > 0 && (col + r) % 4 === 0) hard = true;
      if (!exists) continue;
      const hp = hard ? Math.min(3, 2 + Math.min(1, cycle)) : 1;
      s.bricks.push({
        x: margin + col * (w + gap), y: 62 + r * 34, w, h: 26, row, alive: true, hard, hp,
        color: hard ? "#9aa8bd" : colors[(r + stage) % colors.length]
      });
    }
    // Safety: never start with an empty board.
    if (!s.bricks.length) for (let col = 0; col < cols; col++) s.bricks.push({ x: margin + col * (w + gap), y: 62, w, h: 26, row: 0, alive: true, hard: false, hp: 1, color: colors[col % colors.length] });
  }
  function resetBall(s) {
    s.balls = [{ x: s.px, y: s.py - 18, vx: 0, vy: 0, attached: true, trail: [] }];
    s.launchTimer = 1.1;
  }
  function launchBalls(s) {
    if (!s.balls.some(b => b.attached)) return;
    const base = s.mode === "practice" ? 360 : 420 + Math.min(160, s.level * 20);
    for (const b of s.balls) {
      if (!b.attached) continue;
      b.attached = false;
      b.vx = rand(-0.5, 0.5) * base;
      b.vy = -Math.sqrt(Math.max(1, base * base - b.vx * b.vx));
    }
    s.launchTimer = 0;
    sfx("jump", 4);
  }
  function maybeDropPowerup(s, brick) {
    if (Math.random() > 0.2) return;
    const roll = Math.random();
    let type = "wide";
    if (roll > 0.78) type = "life";
    else if (roll > 0.55) type = "multi";
    else if (roll > 0.35) type = "slow";
    if (s.mode === "practice" && type === "life") type = "multi";
    const map = { wide: ["W", "#6ee7f2"], multi: ["M", "#ffe66d"], life: ["L", "#ff8fb3"], slow: ["S", "#8cff98"] };
    s.powerups.push({ x: brick.x + brick.w / 2, y: brick.y + brick.h / 2, vy: 0, type, letter: map[type][0], color: map[type][1], rot: 0, taken: false });
  }
  function collectPowerup(s, pu) {
    sfx("power"); fx(s, pu.x, pu.y, pu.color, 14); shake(3);
    if (pu.type === "wide") { s.fxTimers.wide = 12; float(s, "Wide paddle", s.px, s.py - 44, "#6ee7f2"); }
    else if (pu.type === "slow") { s.fxTimers.slow = 9; float(s, "Slow ball", s.px, s.py - 44, "#8cff98"); }
    else if (pu.type === "life") { s.lives = Math.min(6, s.lives + 1); float(s, "+1 life", s.px, s.py - 44, "#ff8fb3"); }
    else if (pu.type === "multi") {
      const src = s.balls.find(b => !b.attached) || s.balls[0];
      if (src) {
        for (const sign of [-1, 1]) {
          s.balls.push({ x: src.x, y: src.y, vx: src.vx * 0.92 + sign * 130, vy: src.vy || -baseSpeed(s), attached: false, trail: [] });
        }
        float(s, "Multi-ball!", s.px, s.py - 44, "#ffe66d");
      }
    }
  }
  function baseSpeed(s) { return s.mode === "practice" ? 360 : 430; }

  /* ============================== STAR DEFENDERS ============================== */
  TGO.def({
    id: "star-defenders", title: "Star Defenders", genres: ["arcade", "action"],
    controls: "Move with A / D or arrow keys. Shoot with Space or Z. Touch or click the game to fire. Stop every wave before it reaches the bottom.",
    tutorial: ["Catch capsules: R rapid fire, T triple shot, S shield.", "Diverters leave formation and dive at you.", "Bosses appear on waves 5 and 10 in Campaign."],
    modes: [
      { id: "campaign", label: "Campaign · 10 Waves", desc: "Clear ten waves. Bosses guard waves 5 and 10." },
      { id: "arcade", label: "Arcade Endless", desc: "Waves never stop. A boss appears every fifth wave." },
      { id: "blitz", label: "Blitz", desc: "Faster, deadlier invaders with only two ships." }
    ],
    touch: { dpad: true, action: " ", actionLabel: "FIRE" },
    init(s, mode) {
      s.mode = mode || "campaign";
      s.x = W / 2; s.y = 540; s.bullets = []; s.ebullets = []; s.enemies = []; s.powerups = [];
      s.cd = 0; s.level = 1; s.lives = s.mode === "blitz" ? 2 : 3;
      s.enemyDir = 1; s.shoot = 0.9; s.firing = false; s.shield = 0; s.rapid = 0; s.triple = 0;
      s.inv = 1.2; s.diveTimer = 2.4; s.kills = 0; s.speedScale = s.mode === "blitz" ? 1.35 : 1;
      s.stars = Array.from({ length: 70 }, () => ({ x: rand(W), y: rand(H), z: rand(1, 2.4) }));
      spawnWave(s);
      float(s, s.mode === "campaign" ? "Wave 1 — Defend the line!" : "Wave 1", W / 2, 150, "#d6ff64");
    },
    down(s) { s.firing = true; }, up(s) { s.firing = false; },
    update(s, dt) {
      s.inv = Math.max(0, s.inv - dt);
      if (key("arrowleft", "a")) s.x -= 440 * dt;
      if (key("arrowright", "d")) s.x += 440 * dt;
      s.x = clamp(s.x, 30, W - 30);
      s.rapid = Math.max(0, s.rapid - dt); s.triple = Math.max(0, s.triple - dt);
      s.cd -= dt;
      if ((key(" ") || key("z") || s.firing) && s.cd <= 0) {
        s.cd = s.rapid > 0 ? 0.09 : 0.18;
        if (s.triple > 0) {
          s.bullets.push({ x: s.x, y: s.y - 24, vx: -170, vy: -640 });
          s.bullets.push({ x: s.x, y: s.y - 24, vx: 0, vy: -700 });
          s.bullets.push({ x: s.x, y: s.y - 24, vx: 170, vy: -640 });
        } else s.bullets.push({ x: s.x, y: s.y - 24, vx: 0, vy: -680 });
        sfx("shoot", s.triple > 0 ? 2 : 0);
        fx(s, s.x, s.y - 26, "#ffe66d", 2, { angle: -Math.PI / 2, spread: 0.4, max: 70 });
      }
      for (const b of s.bullets) { b.y += (b.vy || -680) * dt; b.x += (b.vx || 0) * dt; }
      s.bullets = s.bullets.filter(b => b.y > -30 && b.x > -20 && b.x < W + 20);
      const alive = s.enemies.filter(e => e.alive);
      if (!alive.length) {
        s.level += 1; add(75); sfx("power"); fx(s, W / 2, 120, "#ffe66d", 24, { max: 300 });
        if (s.mode === "campaign" && s.level > 10) { win(`Campaign complete — ${s.kills} invaders destroyed with ${s.lives} lives left!`); return; }
        spawnWave(s);
        float(s, s.level === 5 || s.level === 10 ? "WARNING — BOSS INCOMING" : `Wave ${s.level}`, W / 2, 150, "#ffe66d");
        return;
      }
      const speed = (34 + s.level * 12 + s.kills * 0.4) * s.speedScale;
      const boss = alive.find(e => e.boss);
      let edge = false;
      for (const e of alive) {
        if (e.boss) {
          e.x = W / 2 + Math.sin(TGO.S.time * 0.9) * 280;
          e.y = 110 + Math.sin(TGO.S.time * 1.4) * 24;
        } else if (e.dive) {
          const dx = s.x - e.x, dy = s.y - e.y, len = Math.hypot(dx, dy) || 1;
          e.x += dx / len * (150 + s.level * 9) * dt;
          e.y += Math.max(150, dy / len * (190 + s.level * 10)) * dt;
          if (e.y > H + 40) e.alive = false;
        } else {
          e.x += speed * dt * s.enemyDir;
          if ((s.enemyDir > 0 && e.x > W - 58) || (s.enemyDir < 0 && e.x < 58)) edge = true;
        }
      }
      if (edge) { s.enemyDir *= -1; for (const e of alive) if (!e.boss && !e.dive) e.y += 22; }
      s.diveTimer -= dt;
      if (s.diveTimer <= 0 && s.level >= 2) {
        s.diveTimer = Math.max(1.4, 3.2 - s.level * 0.1);
        const cands = alive.filter(e => !e.boss && !e.dive);
        if (cands.length) { const d = pick(cands); d.dive = true; sfx("move", -4); }
      }
      s.shoot -= dt;
      if (s.shoot <= 0) {
        s.shoot = Math.max(0.26, 0.95 - s.level * 0.07) / (s.mode === "blitz" ? 1.5 : 1);
        if (boss) {
          for (const ang of [-0.35, 0, 0.35]) {
            const a = Math.PI / 2 + ang;
            s.ebullets.push({ x: boss.x, y: boss.y + 44, vx: Math.cos(a) * (220 + s.level * 8), vy: Math.sin(a) * (220 + s.level * 8) });
          }
          sfx("shoot", -8);
        } else if (alive.length) {
          const shooter = pick(alive.filter(e => !e.dive)) || alive[0];
          const dx = s.x - shooter.x, dy = s.y - shooter.y, len = Math.hypot(dx, dy) || 1;
          const bs = 250 + s.level * 16;
          s.ebullets.push({ x: shooter.x, y: shooter.y + 16, vx: dx / len * bs, vy: dy / len * bs });
          sfx("shoot", -5);
        }
      }
      for (const b of s.ebullets) { b.x += (b.vx || 0) * dt; b.y += (b.vy || (260 + s.level * 18)) * dt; }
      s.ebullets = s.ebullets.filter(b => b.y < H + 30 && b.y > -40 && b.x > -30 && b.x < W + 30);
      for (const b of s.bullets) {
        for (const e of alive) {
          if (!e.alive) continue;
          const rr = e.boss ? 54 : 22;
          if (Math.hypot(b.x - e.x, b.y - e.y) < rr + 6) {
            b.dead = true; e.hp -= 1;
            if (e.hp <= 0) {
              e.alive = false; s.kills += 1;
              const pts = e.boss ? 500 : e.armored ? 30 : 15;
              add(pts);
              sfx(e.boss ? "explode" : "hit", e.boss ? -6 : 2);
              fx(s, e.x, e.y, e.boss ? "#ffe66d" : e.color, e.boss ? 40 : 12, { max: e.boss ? 340 : 200 });
              if (e.boss) shake(10); else shake(2);
              float(s, `+${pts}`, e.x, e.y - 10, e.boss ? "#ffe66d" : "#d6ff64");
              if (e.boss) { dropPowerup(s, e.x, e.y, "shield"); dropPowerup(s, e.x - 50, e.y, "triple"); }
              else if (Math.random() < 0.13) dropPowerup(s, e.x, e.y, pick(["rapid", "triple", "shield"]));
            } else { sfx("tick"); fx(s, b.x, b.y, "#ffffff", 3); }
            break;
          }
        }
      }
      s.bullets = s.bullets.filter(b => !b.dead);
      for (const b of s.ebullets) {
        if (Math.hypot(b.x - s.x, b.y - s.y) < 26) { b.dead = true; hitPlayer(s); if (TGO.S.over) return; }
      }
      for (const e of alive) if (e.alive && e.y > 500) { sfx("hurt"); shake(10); end("The invaders reached your line."); return; }
      for (const e of alive) if (e.alive && e.dive && Math.hypot(e.x - s.x, e.y - s.y) < 30) { e.alive = false; hitPlayer(s); if (TGO.S.over) return; }
      s.ebullets = s.ebullets.filter(b => !b.dead);
      for (const pu of s.powerups) {
        pu.y += 135 * dt;
        if (Math.hypot(pu.x - s.x, pu.y - s.y) < 34) {
          pu.taken = true;
          sfx("power"); fx(s, pu.x, pu.y, pu.color, 14);
          if (pu.type === "rapid") { s.rapid = 12; float(s, "Rapid fire!", s.x, s.y - 40, "#ffe66d"); }
          else if (pu.type === "triple") { s.triple = 12; float(s, "Triple shot!", s.x, s.y - 40, "#6ee7f2"); }
          else { s.shield = Math.min(3, s.shield + 1); float(s, "Shield up!", s.x, s.y - 40, "#8cff98"); }
        }
        if (pu.y > H + 30) pu.taken = true;
      }
      s.powerups = s.powerups.filter(p => !p.taken);
    },
    draw(s, c) {
      c.fillStyle = "#070b14"; c.fillRect(0, 0, W, H);
      for (const st of s.stars) { c.fillStyle = st.z > 2 ? "#ffffffaa" : "#ffffff55"; c.fillRect(st.x, (st.y + TGO.S.time * 14 * st.z) % H, st.z, st.z); }
      for (const e of s.enemies) if (e.alive) {
        if (e.boss) {
          c.fillStyle = "#ff8fb3"; roundRect(c, e.x - 70, e.y - 38, 140, 76, 22); c.fill();
          c.fillStyle = "#3a1220"; roundRect(c, e.x - 46, e.y - 16, 92, 26, 10); c.fill();
          c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(e.x - 26, e.y - 4, 7, 0, 7); c.arc(e.x + 26, e.y - 4, 7, 0, 7); c.fill();
          c.fillStyle = "#ffffff22"; c.fillRect(0, 44, W, 12);
          c.fillStyle = "#ff6b6b"; c.fillRect(0, 44, W * clamp(e.hp / e.maxHp, 0, 1), 12);
          text(c, "BOSS", W / 2, 60, 12, "#ffb1b1");
        } else {
          if (e.dive) { c.fillStyle = e.color + "44"; c.beginPath(); c.arc(e.x, e.y, 34, 0, 7); c.fill(); }
          c.fillStyle = e.color; roundRect(c, e.x - 23, e.y - 14, 46, 26, 9); c.fill();
          if (e.armored) { c.strokeStyle = "#ffffffaa"; c.lineWidth = 2.5; roundRect(c, e.x - 25, e.y - 16, 50, 30, 10); c.stroke(); }
          c.fillStyle = "#0b1018"; c.beginPath(); c.arc(e.x - 9, e.y - 1, 3.5, 0, 7); c.arc(e.x + 9, e.y - 1, 3.5, 0, 7); c.fill();
        }
      }
      for (const pu of s.powerups) {
        c.fillStyle = pu.color; c.beginPath(); c.arc(pu.x, pu.y, 13, 0, 7); c.fill();
        text(c, pu.letter, pu.x, pu.y + 1, 14, "#0b1018", "center", 800);
      }
      c.fillStyle = "#d6ff64"; c.beginPath(); c.moveTo(s.x, s.y - 26); c.lineTo(s.x - 24, s.y + 20); c.lineTo(s.x, s.y + 12); c.lineTo(s.x + 24, s.y + 20); c.closePath(); c.fill();
      if (s.shield > 0) {
        c.strokeStyle = `rgba(140,255,152,${0.5 + Math.sin(TGO.S.time * 5) * 0.2})`; c.lineWidth = 3;
        c.beginPath(); c.arc(s.x, s.y, 34, 0, 7); c.stroke();
        text(c, "S".repeat(s.shield), s.x, s.y + 36, 11, "#8cff98");
      }
      c.fillStyle = "#fff"; for (const b of s.bullets) roundRect(c, b.x - 3, b.y - 11, 6, 20, 3), c.fill();
      c.fillStyle = "#ff6b6b"; for (const b of s.ebullets) c.beginPath(), c.arc(b.x, b.y, 5, 0, 7), c.fill();
      text(c, `Wave ${s.level}${s.mode === "campaign" ? " / 10" : ""}`, 20, 22, 15, "#8fa0b8", "left");
      text(c, "♥ ".repeat(Math.max(0, s.lives)), W - 20, 22, 18, "#ff6b6b", "right");
      if (s.rapid > 0) text(c, `RAPID ${s.rapid.toFixed(0)}s`, 20, 42, 11, "#ffe66d", "left");
      if (s.triple > 0) text(c, `TRIPLE ${s.triple.toFixed(0)}s`, 120, 42, 11, "#6ee7f2", "left");
      if (TGO.S.time < 2) text(c, s.mode === "campaign" ? "Defend the bottom line" : "Survive the waves", W / 2, H - 26, 15, "#b7c6d8");
    }
  });
  function spawnWave(s) {
    s.enemies = []; s.ebullets = []; s.shoot = 1.0;
    const bossWave = (s.mode === "campaign" && (s.level === 5 || s.level === 10)) || (s.mode === "arcade" && s.level % 5 === 0);
    if (bossWave) {
      const hp = 26 + s.level * 6;
      s.enemies.push({ x: W / 2, y: 110, hp, maxHp: hp, boss: true, alive: true, color: "#ff8fb3", row: 0 });
      return;
    }
    const rows = 3 + Math.min(2, Math.floor((s.level + 1) / 2));
    const cols = 8;
    const palette = ["#ff8fb3", "#6ee7f2", "#a9adff", "#8cff98", "#ffe66d"];
    for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
      const armored = s.level >= 3 && (r === 0 && col % 3 === 1);
      s.enemies.push({
        x: 130 + col * 100, y: 74 + r * 52, row: r, alive: true,
        color: palette[r % palette.length], armored, hp: armored ? 2 : 1
      });
    }
  }
  function dropPowerup(s, x, y, type) {
    const map = { rapid: ["R", "#ffe66d"], triple: ["T", "#6ee7f2"], shield: ["S", "#8cff98"] };
    s.powerups.push({ x, y, type, letter: map[type][0], color: map[type][1], taken: false });
  }
  function hitPlayer(s) {
    if (s.inv > 0) return;
    if (s.shield > 0) {
      s.shield -= 1; s.inv = 0.8;
      sfx("bounce", -4); fx(s, s.x, s.y, "#8cff98", 16); shake(4);
      float(s, "Shield absorbed it!", s.x, s.y - 36, "#8cff98");
      return;
    }
    s.lives -= 1; s.inv = 1.4;
    sfx("hurt"); shake(8); fx(s, s.x, s.y, "#ff6b6b", 18);
    if (s.lives <= 0) { end(`Fleet destroyed on wave ${s.level}. ${s.kills} kills.`); return; }
    float(s, `${s.lives} ship${s.lives === 1 ? "" : "s"} left`, s.x, s.y - 36, "#ff8fb3");
  }

  /* ============================== ROCK BLASTER ============================== */
  TGO.def({
    id: "rock-blaster", title: "Rock Blaster", genres: ["arcade", "action"],
    controls: "Rotate with Left / Right or A / D. Thrust with Up or W. Shoot with Space or Z. Warp with Shift or E. Rocks wrap around the edges.",
    tutorial: ["Use Shift or E to warp to a random spot when surrounded.", "Shoot the flying saucer for a big bonus.", "Each cleared wave adds rocks and speed."],
    modes: [
      { id: "classic", label: "Classic", desc: "Three ships, endless waves." },
      { id: "shield", label: "Shield Runner", desc: "One ship with three shields. Power-ups drop more often." },
      { id: "speed", label: "Speed Swarm", desc: "Faster rocks, two ships, double points." }
    ],
    touch: { dpad: true, actions: [{ key: " ", label: "FIRE" }, { key: "Shift", label: "WARP" }] },
    init(s, mode) {
      s.mode = mode || "classic";
      s.x = W / 2; s.y = H / 2; s.a = -Math.PI / 2; s.vx = 0; s.vy = 0;
      s.bullets = []; s.rocks = []; s.powerups = []; s.saucer = null;
      s.lives = s.mode === "speed" ? 2 : s.mode === "shield" ? 1 : 3;
      s.shield = s.mode === "shield" ? 3 : 0;
      s.inv = 2; s.cd = 0; s.wave = 1; s.warpCd = 0; s.triple = 0; s.rapid = 0; s.mult = s.mode === "speed" ? 2 : 1;
      s.saucerTimer = rand(9, 15); s.speedScale = s.mode === "speed" ? 1.45 : 1;
      spawningWave(s, 5);
      float(s, "Wave 1", W / 2, 120, "#d6ff64");
    },
    press(s, k) { if (k === "shift" || k === "e") warpShip(s); },
    update(s, dt) {
      s.inv = Math.max(0, s.inv - dt); s.warpCd = Math.max(0, s.warpCd - dt);
      s.triple = Math.max(0, s.triple - dt); s.rapid = Math.max(0, s.rapid - dt);
      if (key("arrowleft", "a")) s.a -= 3.3 * dt;
      if (key("arrowright", "d")) s.a += 3.3 * dt;
      if (key("arrowup", "w")) {
        s.vx += Math.cos(s.a) * 320 * dt; s.vy += Math.sin(s.a) * 320 * dt;
        if (Math.random() < 0.5) fx(s, s.x - Math.cos(s.a) * 16, s.y - Math.sin(s.a) * 16, "#ffb86b", 2, { angle: s.a + Math.PI, spread: 0.4, max: 90, lifeMax: 0.3 });
      }
      s.vx *= 0.992; s.vy *= 0.992;
      s.x = (s.x + s.vx * dt + W) % W; s.y = (s.y + s.vy * dt + H) % H;
      s.cd -= dt;
      if ((key(" ") || key("z")) && s.cd <= 0) {
        s.cd = s.rapid > 0 ? 0.11 : 0.2;
        const shots = s.triple > 0 ? [-0.2, 0, 0.2] : [0];
        for (const off of shots) {
          const ang = s.a + off;
          s.bullets.push({ x: s.x + Math.cos(ang) * 22, y: s.y + Math.sin(ang) * 22, vx: Math.cos(ang) * 700 + s.vx * 0.4, vy: Math.sin(ang) * 700 + s.vy * 0.4, life: 0.95 });
        }
        sfx("shoot", s.triple > 0 ? 3 : -3);
      }
      for (const b of s.bullets) { b.x = (b.x + b.vx * dt + W) % W; b.y = (b.y + b.vy * dt + H) % H; b.life -= dt; }
      s.bullets = s.bullets.filter(b => b.life > 0);
      for (const r of s.rocks) { r.x = (r.x + r.vx * dt * s.speedScale + W) % W; r.y = (r.y + r.vy * dt * s.speedScale + H) % H; r.rot += r.spin * dt; }
      for (const b of s.bullets) {
        for (const r of s.rocks) {
          if (!r.dead && hit(b.x, b.y, 3, r.x, r.y, r.r)) {
            b.life = 0; r.hp -= 1;
            if (r.hp <= 0) {
              r.dead = true;
              const pts = Math.round(r.r * 3) * s.mult;
              add(pts); sfx("hit", r.r > 30 ? 0 : 4); shake(r.r > 34 ? 4 : 2);
              fx(s, r.x, r.y, "#b7c3d4", r.r > 30 ? 14 : 8);
              float(s, `+${pts}`, r.x, r.y - 10, "#d6ff64");
              if (r.r > 24) for (let i = 0; i < 2; i++) {
                const ang = rand(Math.PI * 2);
                s.rocks.push({ x: r.x, y: r.y, r: r.r * 0.56, vx: r.vx + Math.cos(ang) * 90, vy: r.vy + Math.sin(ang) * 90, rot: rand(6), spin: rand(-2, 2), hp: 2 });
              }
              if (Math.random() < (s.mode === "shield" ? 0.16 : 0.09)) {
                const type = Math.random() < 0.5 ? "triple" : "shield";
                s.powerups.push({ x: r.x, y: r.y, vx: rand(-30, 30), vy: rand(-30, 30), type, rot: 0, taken: false });
              }
            }
            break;
          }
        }
      }
      s.rocks = s.rocks.filter(r => !r.dead);
      // Saucer
      s.saucerTimer -= dt;
      if (!s.saucer && s.saucerTimer <= 0) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        s.saucer = { x: dir > 0 ? -50 : W + 50, y: rand(90, H - 90), vx: dir * (95 + s.wave * 8), hp: 3 + Math.floor(s.wave / 2), shoot: 1.2, fire: 0 };
        s.saucerTimer = rand(16, 24);
      }
      if (s.saucer) {
        const sa = s.saucer;
        sa.x += sa.vx * dt; sa.y += Math.sin(TGO.S.time * 2) * 20 * dt * 3;
        sa.fire -= dt;
        if (sa.fire <= 0) {
          sa.fire = 1.5;
          const dx = s.x - sa.x, dy = s.y - sa.y, len = Math.hypot(dx, dy) || 1;
          s.bullets.push({ hostile: true, x: sa.x, y: sa.y, vx: dx / len * 260, vy: dy / len * 260, life: 2.4 });
        }
        for (const b of s.bullets) {
          if (!b.hostile && Math.hypot(b.x - sa.x, b.y - sa.y) < 30) {
            b.life = 0; sa.hp -= 1; sfx("hit", 6); fx(s, b.x, b.y, "#ffb86b", 5);
            if (sa.hp <= 0) {
              add(250 * s.mult); sfx("explode"); shake(6);
              fx(s, sa.x, sa.y, "#ffe66d", 28, { max: 300 });
              float(s, `+${250 * s.mult} SAUCER`, sa.x, sa.y - 16, "#ffe66d");
              s.saucer = null; break;
            }
          }
        }
      }
      for (const pu of s.powerups) {
        pu.x = (pu.x + pu.vx * dt + W) % W; pu.y = (pu.y + pu.vy * dt + H) % H; pu.rot += dt;
        pu.vx *= Math.pow(0.6, dt); pu.vy *= Math.pow(0.6, dt);
        if (Math.hypot(pu.x - s.x, pu.y - s.y) < 30) {
          pu.taken = true; sfx("power"); fx(s, pu.x, pu.y, "#ffe66d", 12);
          if (pu.type === "triple") { s.triple = 12; float(s, "Triple shot!", s.x, s.y - 32, "#ffe66d"); }
          else { s.shield += 1; float(s, "Shield +1", s.x, s.y - 32, "#8cff98"); }
        }
      }
      s.powerups = s.powerups.filter(p => !p.taken);
      // Player damage
      if (s.inv <= 0) {
        let hitSomething = false;
        for (const r of s.rocks) if (hit(s.x, s.y, 15, r.x, r.y, r.r * 0.84)) { hitSomething = true; break; }
        if (!hitSomething && s.saucer && Math.hypot(s.x - s.saucer.x, s.y - s.saucer.y) < 36) hitSomething = true;
        for (const b of s.bullets) if (b.hostile && Math.hypot(b.x - s.x, b.y - s.y) < 20) { b.life = 0; hitSomething = true; }
        if (hitSomething) damageShip(s);
        if (TGO.S.over) return;
      }
      if (!s.rocks.length) {
        s.wave += 1;
        add(60 * s.mult); sfx("power"); shake(5);
        fx(s, W / 2, H / 2, "#ffe66d", 24, { max: 320 });
        float(s, `Wave ${s.wave}`, W / 2, 140, "#d6ff64");
        spawningWave(s, Math.min(9, 4 + s.wave));
      }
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
      if (s.saucer) {
        c.fillStyle = "#ffb86b"; c.beginPath(); c.ellipse(s.saucer.x, s.saucer.y, 30, 11, 0, 0, 7); c.fill();
        c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(s.saucer.x, s.saucer.y - 9, 12, Math.PI, 0); c.fill();
        c.fillStyle = "#6ee7f2"; for (let i = -1; i <= 1; i++) { c.beginPath(); c.arc(s.saucer.x + i * 14, s.saucer.y + 2, 3, 0, 7); c.fill(); }
      }
      for (const pu of s.powerups) {
        c.save(); c.translate(pu.x, pu.y); c.rotate(pu.rot);
        c.fillStyle = pu.type === "triple" ? "#ffe66d" : "#8cff98"; c.beginPath(); c.arc(0, 0, 13, 0, 7); c.fill();
        text(c, pu.type === "triple" ? "T" : "S", 0, 1, 13, "#0b1018", "center", 800);
        c.restore();
      }
      if (s.inv <= 0 || Math.floor(TGO.S.time * 12) % 2 === 0) {
        c.save(); c.translate(s.x, s.y); c.rotate(s.a);
        c.fillStyle = "#d6ff64"; c.beginPath(); c.moveTo(24, 0); c.lineTo(-16, -14); c.lineTo(-8, 0); c.lineTo(-16, 14); c.closePath(); c.fill();
        c.restore();
        if (s.shield > 0) {
          c.strokeStyle = `rgba(140,255,152,${0.45 + Math.sin(TGO.S.time * 5) * 0.2})`; c.lineWidth = 3;
          c.beginPath(); c.arc(s.x, s.y, 26, 0, 7); c.stroke();
        }
      }
      for (const b of s.bullets) {
        c.fillStyle = b.hostile ? "#ff6b6b" : "#fff";
        c.beginPath(); c.arc(b.x, b.y, b.hostile ? 5 : 3.2, 0, 7); c.fill();
      }
      text(c, `Wave ${s.wave} · Rocks ${s.rocks.length}`, 20, 22, 14, "#8fa0b8", "left");
      text(c, "♥ ".repeat(Math.max(0, s.lives)) + (s.shield ? " ⛨" + s.shield : ""), W - 20, 22, 17, "#ff6b6b", "right");
      if (s.triple > 0) text(c, `TRIPLE ${Math.ceil(s.triple)}s`, 20, 42, 11, "#ffe66d", "left");
      text(c, s.warpCd > 0 ? `Warp ${s.warpCd.toFixed(1)}s` : "Warp ready (Shift)", W - 20, 42, 11, s.warpCd > 0 ? "#6f8199" : "#6ee7f2", "right");
    }
  });
  function spawningWave(s, count) {
    for (let i = 0; i < count; i++) spawnRock(s, true);
  }
  function spawnRock(s, away) {
    let x, y;
    do { x = rand(W); y = rand(H); } while (away && Math.hypot(x - s.x, y - s.y) < 170);
    const r = rand(22, 46); const ang = rand(Math.PI * 2); const sp = rand(30, 80) + s.wave * 4;
    s.rocks.push({ x, y, r, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, rot: rand(6), spin: rand(-1.6, 1.6), hp: r > 34 ? 3 : 2 });
  }
  function warpShip(s) {
    if (s.warpCd > 0 || s.inv > 0) return;
    s.warpCd = 5;
    if (s.shield > 0) s.shield -= 1;
    sfx("shift"); fx(s, s.x, s.y, "#6ee7f2", 18, { max: 250 });
    let nx, ny, tries = 0;
    do { nx = rand(80, W - 80); ny = rand(80, H - 80); tries++; } while (tries < 40 && s.rocks.some(r => Math.hypot(nx - r.x, ny - r.y) < r.r + 70));
    s.x = nx; s.y = ny; s.vx = 0; s.vy = 0; s.inv = 1.0;
    fx(s, s.x, s.y, "#6ee7f2", 18, { max: 250 });
  }
  function damageShip(s) {
    if (s.shield > 0) {
      s.shield -= 1; s.inv = 1.6;
      sfx("bounce", -4); shake(5); fx(s, s.x, s.y, "#8cff98", 16, { max: 240 });
      float(s, "Shield down!", s.x, s.y - 32, "#8cff98");
      return;
    }
    s.lives -= 1; s.inv = 2.4;
    sfx("explode"); shake(10); fx(s, s.x, s.y, "#ff6b6b", 24, { max: 280 });
    if (s.lives <= 0) { end(`Ship destroyed on wave ${s.wave} — ${Math.floor(TGO.S.score)} points.`); return; }
    s.x = W / 2; s.y = H / 2; s.vx = 0; s.vy = 0;
    float(s, `${s.lives} ship${s.lives === 1 ? "" : "s"} left`, s.x, s.y - 32, "#ff8fb3");
  }

  /* ============================== JETPACK ASCENT ============================== */
  TGO.def({
    id: "jetpack-ascent", title: "Jetpack Ascent", genres: ["arcade", "action"],
    controls: "Hold Space, Up, W, or the on-screen button to boost upward. Tap or click to boost too. Fly through the gaps, collect coins and avoid the towers.",
    tutorial: ["Hold boost to rise and release to fall.", "Coins sit in the middle of each gap for bonus points.", "Practice mode gives three hearts."],
    modes: [
      { id: "classic", label: "Classic", desc: "One touch ends the run. Towers speed up as you pass them." },
      { id: "practice", label: "Practice · 3 Hearts", desc: "Three hearts, wider gaps and a slower start." },
      { id: "rush", label: "Rush · Double Points", desc: "Faster towers, moving gaps after five passes, double points." }
    ],
    touch: { dpad: false, action: " ", actionLabel: "BOOST" },
    init(s, mode) {
      s.mode = mode || "classic";
      s.y = 300; s.vy = 0; s.x = 230; s.pipes = []; s.coins = [];
      s.timer = 0.9; s.hearts = s.mode === "practice" ? 3 : 1;
      s.touchThrust = false; s.inv = 0; s.passed = 0;
      s.speedScale = s.mode === "rush" ? 1.28 : 1; s.mult = s.mode === "rush" ? 2 : 1;
      s.streak = 0;
    },
    press(s, k) {
      if (k === " " || k === "arrowup" || k === "w" || k === "z") { s.vy = Math.min(s.vy, -330); sfx("jump", 2); }
    },
    down(s) { s.touchThrust = true; s.vy = Math.min(s.vy, -330); sfx("jump", 2); },
    up(s) { s.touchThrust = false; },
    update(s, dt) {
      s.inv = Math.max(0, s.inv - dt);
      const thrusting = key(" ", "arrowup", "w", "z") || s.touchThrust;
      if (thrusting) {
        s.vy -= 2350 * dt;
        if (Math.random() < 0.6) fx(s, s.x - 20, s.y + 12, pick(["#ffb86b", "#ffe66d", "#ff6b6b"]), 1, { angle: Math.PI * 0.75, spread: 0.4, max: 110, lifeMin: 0.15, lifeMax: 0.3, size: 3, gravity: 40 });
      }
      s.vy += 1380 * dt;
      s.vy = clamp(s.vy, -420, 540);
      s.y += s.vy * dt;
      if (s.y < 22 || s.y > H - 22) { crash(s, s.y < 22 ? "You flew too high." : "You hit the ground."); return; }
      s.timer -= dt;
      if (s.timer <= 0) {
        const interval = (s.mode === "practice" ? 1.7 : 1.65) - s.passed * 0.02;
        s.timer = Math.max(s.mode === "practice" ? 1.15 : 0.9, interval) / s.speedScale;
        const gap = s.mode === "practice" ? Math.max(180, 230 - s.passed * 2) : Math.max(138, 200 - s.passed * 2.2);
        const gy = rand(110, H - 110);
        const osc = s.mode === "rush" && s.passed >= 5 ? 20 : 0;
        s.pipes.push({ x: W + 60, gy, curGy: gy, gap, passed: false, osc });
        if (Math.random() < 0.75) s.coins.push({ x: W + 60, y: gy, taken: false });
      }
      const speed = Math.min(400 * s.speedScale, (s.mode === "practice" ? 210 : 240 + s.passed * 5.5) * s.speedScale);
      for (const p of s.pipes) {
        p.x -= speed * dt;
        p.curGy = p.gy + (p.osc ? Math.sin(TGO.S.time * 2.2 + p.x * 0.012) * p.osc : 0);
        if (!p.passed && p.x + 38 < s.x) {
          p.passed = true; s.passed += 1; s.streak += 1;
          const bonus = s.streak % 5 === 0 ? 5 : 0;
          add((1 + bonus) * s.mult);
          sfx("score", Math.min(8, s.streak));
          float(s, bonus ? `+${(1 + bonus) * s.mult} CHECKPOINT` : `+${s.mult}`, s.x, s.y - 34, bonus ? "#ffe66d" : "#d6ff64");
          if (bonus) { sfx("power"); shake(3); fx(s, s.x, s.y, "#ffe66d", 18); }
        }
        if (p.x > -80 && p.x < W + 80 && Math.abs(s.x - p.x) < 38 + 15) {
          if (s.y < p.curGy - p.gap / 2 + 4 || s.y > p.curGy + p.gap / 2 - 4) { crash(s, `You clipped a tower at ${TGO.S.score} points.`); return; }
        }
      }
      s.pipes = s.pipes.filter(p => p.x > -80);
      for (const coin of s.coins) {
        coin.x -= speed * dt;
        if (!coin.taken && Math.hypot(coin.x - s.x, coin.y - s.y) < 32) {
          coin.taken = true;
          add(5 * s.mult); sfx("coin"); fx(s, coin.x, coin.y, "#ffe66d", 12);
          float(s, `+${5 * s.mult}`, coin.x, coin.y - 14, "#ffe66d");
        }
      }
      s.coins = s.coins.filter(c => !c.taken && c.x > -40);
    },
    draw(s, c) {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#122341"); g.addColorStop(0.65, "#1b3c64"); g.addColorStop(1, "#0f2b3a"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "#ffffff30"; for (let i = 0; i < 8; i++) { const x = (i * 173 - TGO.S.time * 22) % (W + 120); c.beginPath(); c.arc(x < 0 ? x + W : x, 80 + (i % 3) * 90, 28, 0, 7); c.fill(); }
      for (const p of s.pipes) {
        c.fillStyle = "#2fbb7a"; c.fillRect(p.x - 34, 0, 68, p.curGy - p.gap / 2); c.fillRect(p.x - 34, p.curGy + p.gap / 2, 68, H - p.curGy - p.gap / 2);
        c.fillStyle = "#8cffb8"; c.fillRect(p.x - 40, p.curGy - p.gap / 2 - 22, 80, 22); c.fillRect(p.x - 40, p.curGy + p.gap / 2, 80, 22);
        c.fillStyle = "#ffffff18"; c.fillRect(p.x - 24, 0, 10, Math.max(0, p.curGy - p.gap / 2 - 22));
      }
      for (const coin of s.coins) {
        c.fillStyle = "#ffe66d"; c.beginPath(); c.arc(coin.x, coin.y, 12 + Math.sin(TGO.S.time * 6) * 1.5, 0, 7); c.fill();
        c.fillStyle = "#fff7c2"; c.beginPath(); c.arc(coin.x - 3, coin.y - 4, 3.5, 0, 7); c.fill();
      }
      c.save(); c.translate(s.x, s.y); c.rotate(clamp(s.vy / 850, -0.5, 0.7));
      if (s.inv > 0 && Math.floor(TGO.S.time * 14) % 2 === 0) c.globalAlpha = 0.45;
      c.fillStyle = "#ffb86b"; c.beginPath(); c.arc(0, 0, 24, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(9, -5, 4, 0, 7); c.fill();
      c.fillStyle = "#ff6b6b"; roundRect(c, -34, -7, 16, 14, 4); c.fill();
      c.fillStyle = "#ffe66d"; c.beginPath(); c.moveTo(-32, -6); c.lineTo(-48 - rand(0, 14), 0); c.lineTo(-32, 6); c.closePath(); c.fill();
      c.restore();
      text(c, `Passed ${s.passed}`, 20, 22, 15, "#b7c6d8", "left");
      if (s.mode === "practice") text(c, "♥ ".repeat(Math.max(0, s.hearts)), W - 20, 22, 18, "#ff6b6b", "right");
      else text(c, s.mode === "rush" ? "RUSH ×2" : "CLASSIC", W - 20, 22, 13, s.mode === "rush" ? "#ffe66d" : "#8fa0b8", "right");
    }
  });
  function crash(s, msg) {
    if (s.mode === "practice" && s.hearts > 1) {
      s.hearts -= 1; s.y = 300; s.vy = -120; s.inv = 1.4;
      s.pipes = []; s.timer = 1.2; s.streak = 0;
      sfx("hurt"); shake(7); fx(s, s.x, s.y, "#ff6b6b", 16);
      float(s, `${s.hearts} heart${s.hearts === 1 ? "" : "s"} left`, s.x, s.y - 36, "#ff8fb3");
      return;
    }
    sfx("explode"); shake(10); fx(s, s.x, s.y, "#ff6b6b", 22, { max: 280 });
    end(msg);
  }

  /* ============================== FROGGER CROSSING ============================== */
  TGO.def({
    id: "frogger-crossing", title: "Frogger Crossing", genres: ["arcade", "action"],
    controls: "Arrow keys, WASD, the on-screen pad, or swipe to hop one square. Cross the road, ride the logs and reach the top bank.",
    tutorial: ["Cars and logs move in different directions on each lane.", "Logs carry you down the river. Do not drift off the edge.", "Each lane speeds up after you reach the bank."],
    modes: [
      { id: "classic", label: "Classic · 5 Banks", desc: "Three lives, 40 seconds per attempt. Reach five banks to win." },
      { id: "rush", label: "Rush · 8 Banks", desc: "Faster traffic, 30 seconds per attempt, more banks." },
      { id: "practice", label: "Practice", desc: "Slower traffic, five lives, no timer, three banks to win." }
    ],
    touch: true,
    init(s, mode) {
      s.mode = mode || "classic";
      s.row = 11; s.x = W / 2; s.y = 11 * 48 + 24;
      s.lives = s.mode === "practice" ? 5 : 3;
      s.goal = s.mode === "rush" ? 8 : s.mode === "practice" ? 3 : 5;
      s.crossings = 0;
      s.speedMul = s.mode === "practice" ? 0.7 : s.mode === "rush" ? 1.4 : 1;
      s.maxTimer = s.mode === "practice" ? Infinity : s.mode === "rush" ? 30 : 40;
      s.timer = s.maxTimer;
      s.cars = []; s.logs = []; s.swipe = null; s.falling = false; s.crossedFlash = 0;
      s.levels = 1;
      for (let row = 7; row <= 10; row++) {
        const dir = row % 2 ? 1 : -1, count = 3 + (row % 2);
        for (let i = 0; i < count; i++) s.cars.push({ row, x: (i * W / count + row * 131) % W, len: rand(62, 96), dir, speed: rand(95, 150) * s.speedMul, color: pick(["#ff8fb3", "#6ee7f2", "#ffb86b", "#a9adff"]) });
      }
      for (let row = 1; row <= 4; row++) {
        const dir = row % 2 ? -1 : 1, count = 3;
        for (let i = 0; i < count; i++) s.logs.push({ row, x: (i * W / count + row * 120) % W, len: rand(150, 230), dir, speed: rand(55, 90) * s.speedMul });
      }
      s.bestCrossings = load("bestCrossings", 0);
      float(s, s.mode === "practice" ? "Take your time" : "Cross the road!", W / 2, 34, "#d6ff64");
    },
    press(s, k) {
      const map = { arrowup: [0, -1, "w"], w: [0, -1, "w"], arrowdown: [0, 1, "s"], s: [0, 1, "s"], arrowleft: [-1, 0, "a"], a: [-1, 0, "a"], arrowright: [1, 0, "d"], d: [1, 0, "d"] };
      const d = map[k]; if (d) hop(s, d[0], d[1]);
    },
    down(s, p) { s.swipe = { x: p.x, y: p.y }; },
    move(s, p) {
      if (!s.swipe) return;
      const dx = p.x - s.swipe.x, dy = p.y - s.swipe.y;
      if (Math.hypot(dx, dy) > 34) {
        if (Math.abs(dx) > Math.abs(dy)) hop(s, Math.sign(dx), 0);
        else hop(s, 0, Math.sign(dy));
        s.swipe = { x: p.x, y: p.y };
      }
    },
    up(s) { s.swipe = null; },
    update(s, dt) {
      s.crossedFlash = Math.max(0, s.crossedFlash - dt);
      for (const car of s.cars) car.x = (car.x + car.dir * car.speed * dt + W + 160) % (W + 320) - 80;
      for (const log of s.logs) log.x = (log.x + log.dir * log.speed * dt + W + 260) % (W + 420) - 120;
      if (s.maxTimer !== Infinity) {
        s.timer -= dt;
        if (s.timer <= 0) { loseLife(s, "Time ran out!"); return; }
      }
      const row = s.row;
      s.falling = false;
      if (row >= 1 && row <= 4) {
        const log = s.logs.find(l => l.row === row && s.x > l.x && s.x < l.x + l.len);
        if (!log) { loseLife(s, "Splash! The frog fell in the river."); return; }
        s.x = clamp(s.x + log.dir * log.speed * dt, 18, W - 18);
        if (s.x <= 18 || s.x >= W - 18) { loseLife(s, "The log carried the frog off the map."); return; }
      }
      if (row >= 7 && row <= 10) {
        for (const car of s.cars) {
          if (car.row === row && s.x + 14 > car.x && s.x - 14 < car.x + car.len) { loseLife(s, "A car hit the frog."); return; }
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
      for (const log of s.logs) {
        c.fillStyle = "#9c6b3f"; roundRect(c, log.x, log.row * 48 + 10, log.len, 28, 12); c.fill();
        c.fillStyle = "#c48a55"; roundRect(c, log.x + 8, log.row * 48 + 14, log.len - 16, 7, 4); c.fill();
      }
      const colors = ["#ff8fb3", "#6ee7f2", "#ffb86b", "#a9adff"];
      s.cars.forEach((car, i) => {
        c.fillStyle = car.color || colors[i % 4]; roundRect(c, car.x, car.row * 48 + 10, car.len, 28, 8); c.fill();
        c.fillStyle = "#0b1018"; c.beginPath(); c.arc(car.x + 16, car.row * 48 + 36, 6, 0, 7); c.arc(car.x + car.len - 16, car.row * 48 + 36, 6, 0, 7); c.fill();
        c.fillStyle = "#ffffff55"; c.fillRect(car.x + 8, car.row * 48 + 13, car.len - 16, 4);
      });
      if (s.row === 0) { c.fillStyle = "#d6ff6433"; c.fillRect(0, 0, W, 48); }
      c.save(); c.translate(s.x, s.y);
      if (s.falling) c.rotate(Math.sin(TGO.S.time * 12) * 0.3);
      c.fillStyle = s.crossedFlash > 0 ? "#ffffff" : "#d6ff64"; c.beginPath(); c.arc(0, 0, 16, 0, 7); c.fill();
      c.fillStyle = "#0b1018"; c.beginPath(); c.arc(-6, -5, 3, 0, 7); c.arc(6, -5, 3, 0, 7); c.fill();
      c.restore();
      text(c, "GOAL BANK", W / 2, 24, 13, "#8cffb8");
      text(c, `Banks ${s.crossings}/${s.goal}`, 20, 24, 14, "#d6ff64", "left");
      text(c, "♥ ".repeat(Math.max(0, s.lives)), W - 20, 24, 16, "#ff6b6b", "right");
      if (s.maxTimer !== Infinity) {
        const frac = clamp(s.timer / s.maxTimer, 0, 1);
        c.fillStyle = "#ffffff22"; roundRect(c, W / 2 - 90, 40, 180, 8, 4); c.fill();
        c.fillStyle = frac < 0.25 ? "#ff6b6b" : "#d6ff64"; roundRect(c, W / 2 - 90, 40, 180 * frac, 8, 4); c.fill();
      }
    }
  });
  function hop(s, dx, dy) {
    if (TGO.S.over) return;
    const cell = 48;
    const row = clamp(s.row + dy, 0, 11);
    s.row = row; s.y = row * cell + cell / 2;
    if (dx) s.x = clamp(s.x + dx * cell, cell * 0.6, W - cell * 0.6);
    sfx("jump", 5);
    if (row === 0) {
      s.crossings += 1;
      const gain = 25 + Math.max(0, Math.round((s.timer === Infinity ? 20 : s.timer) / 3));
      add(gain);
      sfx("score"); fx(s, s.x, s.y, "#d6ff64", 16); shake(2);
      float(s, `+${gain} BANK!`, s.x, s.y + 20, "#d6ff64");
      s.crossedFlash = 0.35;
      if (s.crossings >= s.goal) {
        save("bestCrossings", Math.max(s.bestCrossings || 0, s.crossings));
        win(`${s.crossings} banks crossed with ${s.lives} lives left!`);
        return;
      }
      s.row = 11; s.y = 11 * cell + cell / 2; s.x = W / 2;
      s.timer = s.maxTimer;
      s.speedMul = Math.min(2.2, s.speedMul * 1.06);
      sfx("power");
    }
  }
  function loseLife(s, msg) {
    s.lives -= 1;
    sfx("hurt"); shake(8); fx(s, s.x, s.y, "#ff6b6b", 16);
    if (s.lives <= 0) { end(`${msg} Crossed ${s.crossings} bank${s.crossings === 1 ? "" : "s"}.`); return; }
    s.row = 11; s.y = 11 * 48 + 24; s.x = W / 2;
    s.timer = s.maxTimer; s.swipe = null;
    float(s, `${s.lives} lives left`, W / 2, 60, "#ff8fb3");
  }
})();
