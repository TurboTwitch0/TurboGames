(() => {
  "use strict";
  const a = createArcade("pulsar-hockey", "Pulsar Hockey");
  const c = a.ctx;
  const tau = Math.PI * 2;
  const w = 1000, h = 600, goal = 122, paddleR = 47, puckR = 18;
  const colors = ["#53f2ff", "#ff5999"];
  const paddles = colors.map((color, i) => ({
    color, i, startX: i ? 844 : 156, x: i ? 844 : 156, y: h/2, dx: 0, dy: 0,
    score: 0, pointer: null, target: null
  }));
  const puck = { x: w/2, y: h/2, dx: 0, dy: 0 };
  const trail = [], sparks = [];
  const clamp = (x, left, right) => Math.min(right, Math.max(left, x));
  const field = document.createElement("canvas");
  const help = "Drag on your half or use WASD. Player 2 uses the arrow keys or a second finger.";
  let solo = true, vertical, scale, serving, serveSide, caption, won, rally;
  let aiTarget, aiClock, animationClock, trailClock;
  let lastSound = -1, pinned = 0, anchorX = 0, anchorY = 0;
  let expert = a.read("expert", false) === true;
  let wins = Number(a.read("wins", 0)) || 0;

  function menu() {
    paddles.forEach(p => p.score = 0);
    resetServe(1);
    caption = "";
    sparks.length = 0;
    a.stats("P1", "First to 5", "P2");
    a.show("Pulsar Hockey", wins ? wins + " solo win" + (wins === 1 ? "" : "s") : "First to five", help, [
      ["Play solo", () => { solo = true; start(); }],
      ["2 players", () => { solo = false; start(); }],
      ["CPU · " + (expert ? "Pro" : "Rookie"), () => {
        expert = !expert;
        a.save("expert", expert);
        menu();
        document.querySelector("#actions button:last-child").focus({ preventScroll: true });
      }]
    ]);
  }
  function updateHud() {
    a.stats("P1  " + paddles[0].score, "First to 5", paddles[1].score + (solo ? "  CPU" : "  P2"));
  }
  function resetServe(direction) {
    puck.x = w/2;
    puck.y = h/2;
    puck.dx = puck.dy = 0;
    for (const p of paddles) {
      p.x = p.startX;
      p.y = h/2;
      p.dx = p.dy = 0;
    }
    trail.length = 0;
    trailClock = 0;
    pinned = 0;
    anchorX = puck.x;
    anchorY = puck.y;
    aiClock = 0;
    serving = 1.1;
    rally = 0;
    serveSide = direction;
    won = false;
  }
  function start() {
    paddles.forEach(p => p.score = 0);
    sparks.length = 0;
    animationClock = 0;
    lastSound = -1;
    resetServe(solo ? -1 : Math.random() < .5 ? -1 : 1);
    caption = "Ready";
    a.play();
    updateHud();
    a.tone(400, .18, "sine", .12, 580);
  }
  function burst(x, y, color, count) {
    if (a.reduceMotion || a.particleRate <= 0) return;
    const total = Math.round(count * a.particleRate);
    for (let i = 0; i < total; i++) {
      const angle = Math.random()*tau, speed = 130 + Math.random()*300;
      sparks.push({ x, y, color, dx: Math.cos(angle)*speed, dy: Math.sin(angle)*speed, life: .2+Math.random()*.35 });
    }
  }
  function score(i) {
    const p = paddles[i];
    const player = i === 0 ? "P1" : solo ? "CPU" : "P2";
    p.score++;
    updateHud();
    burst(i ? 0 : w, puck.y, p.color, 40);
    a.tone(332, .32, "triangle", .14, 330);
    a.tone(494, .3, "sine", .11, 498, .08);
    a.tone(660, .3, "sine", .1, 690, .16);
    caption = player + " scores";
    a.announce(caption + ". " + paddles[0].score + " to " + paddles[1].score);
    resetServe(i ? -1 : 1);
    if (p.score >= 5) {
      won = true;
      if (i === 0 && solo) a.save("wins", ++wins);
      const result = solo ? (i === 0 ? "You win!" : "CPU wins") : player + " wins!";
      const final = paddles[0].score + "  –  " + paddles[1].score;
      a.show(result, final, solo ? "Solo wins · " + wins : "Ready to switch sides?", [
        ["Rematch", start], ["Menu", menu]
      ], "result");
    }
  }

  // Coordinates are in the horizontal rink, independent of device orientation.
  function position(point) {
    const x = (point.x - a.w/2)/scale, y = (point.y - a.h/2)/scale;
    return { x: w/2 + (vertical ? -y : x), y: h/2 + (vertical ? x : y) };
  }
  function down(point) {
    const target = position(point);
    const p = paddles[solo || target.x <= w/2 ? 0 : 1];
    if (p.pointer !== null) return;
    p.pointer = point.id;
    p.target = target;
  }
  function move(point) {
    const p = paddles.find(p => p.pointer === point.id);
    if (p) p.target = position(point);
    else if (solo && point.type === "mouse" && paddles[0].pointer === null) {
      paddles[0].target = position(point);
    }
  }
  function up(point) {
    const p = paddles.find(p => p.pointer === point.id);
    if (p) { p.pointer = null; p.target = null; }
  }
  function clear() {
    for (const p of paddles) { p.target = null; p.pointer = null; }
  }
  function aim(dt) {
    aiClock -= dt;
    if (aiClock <= 0) {
      aiClock = expert ? .075 : .16;
      const offset = (expert ? 22 : 78) * Math.sin(6.1 * animationClock);
      const attacking = puck.x > 532 && !serving;
      const intercept = clamp((790-puck.x)/Math.max(puck.dx, 1), 0, .29);
      let y = puck.y + (puck.dx > 0 ? intercept*puck.dy : 0);
      if (y < 0) y *= -1;
      if (y > h) y = 2*h-y;
      // Leave room behind the mallet when the puck rides the back wall.
      aiTarget = puck.x > 884 && (puck.y < 105 || puck.y > h-105)
        ? { x: 736, y: h/2 } : attacking
        ? { x: puck.x > 880 ? 942 : puck.x-40, y: puck.y+offset*.65 }
        : { x: 802, y: clamp(y+offset, 115, 485) };
    }
    return aiTarget;
  }
  function steer(p, dt) {
    const cpu = solo && p.i === 1;
    const speed = cpu ? (expert ? 738 : 406) : 1100;
    const target = cpu ? aim(dt) : p.target;
    let x = 0, y = 0;
    if (!cpu) {
      const held = (key, arrow) => ((p.i === 0 && a.keys.has("Key"+key))
        || ((p.i === 1 || solo) && a.keys.has("Arrow"+arrow))) ? 1 : 0;
      const horizontal = held("D","Right") - held("A","Left");
      const upright = held("S","Down") - held("W","Up");
      x = vertical ? -upright : horizontal;
      y = vertical ? horizontal : upright;
    }
    if (x || y) {
      p.target = null;
      const len = Math.hypot(x,y);
      x *= 790/len; y *= 790/len;
    } else if (target) {
      x = (target.x-p.x)*22;
      y = (target.y-p.y)*22;
    }
    const rate = Math.min(1, speed/Math.max(Math.hypot(x,y), 1));
    const boundary = p.i ? w/2 : 0;
    const newX = clamp(p.x + x*rate*dt, boundary+paddleR, boundary+w/2-paddleR);
    const newY = clamp(p.y + y*rate*dt, paddleR, h-paddleR);
    p.dx = (newX-p.x)/dt;
    p.dy = (newY-p.y)/dt;
    p.x = newX; p.y = newY;
  }
  function hit(p) {
    const x = puck.x-p.x, y = puck.y-p.y;
    const radius = paddleR+puckR;
    const distance = Math.hypot(x,y);
    if (distance >= radius) return;
    const nx = distance ? x/distance : p.i ? -1 : 1;
    const ny = distance ? y/distance : 0;
    const approach = (puck.dx-p.dx)*nx+(puck.dy-p.dy)*ny;
    puck.x = p.x+nx*(radius+.05);
    puck.y = p.y+ny*(radius+.05);
    if (approach >= 0) return;
    puck.dx -= 1.93*approach*nx;
    puck.dy -= 1.93*approach*ny;
    const magnitude = Math.max(1, Math.hypot(puck.dx,puck.dy));
    const speed = clamp(magnitude, 440 + Math.min(rally*15, 205), 1220);
    puck.dx *= speed/magnitude;
    puck.dy *= speed/magnitude;
    if (Math.abs(puck.dx) < 122) puck.dx = p.i ? -135 : 135;
    if (approach < -80 && animationClock-lastSound > .046) {
      lastSound = animationClock;
      rally++;
      burst(puck.x,puck.y,p.color,9);
      a.tone(230+Math.min(180,rally*15), .085, "triangle", .15, 100);
    }
  }
  function tick(dt) {
    for (const p of paddles) steer(p,dt);
    if (serving > 0) {
      serving -= dt;
      if (serving > 0) return;
      caption = "";
      serving = 0;
      puck.dx = 420*serveSide;
      puck.dy = (Math.random()-.5)*440;
      a.tone(790,.16,"sine",.1,990);
    }
    puck.x += puck.dx*dt;
    puck.y += puck.dy*dt;
    for (const p of paddles) hit(p);
    let bounce = false;
    if (puck.y < puckR || puck.y > h-puckR) {
      bounce = puck.y < puckR ? puck.dy < 0 : puck.dy > 0;
      puck.dy = (puck.y < puckR ? 1 : -1)*Math.abs(puck.dy);
      puck.y = clamp(puck.y,puckR,h-puckR);
    }
    if (puck.x < puckR || puck.x > w-puckR) {
      if (Math.abs(puck.y-h/2) < goal-puckR/2) {
        if (puck.x <= 0 || puck.x >= w) score(puck.x <= 0 ? 1 : 0);
        return;
      }
      bounce ||= puck.x < puckR ? puck.dx < 0 : puck.dx > 0;
      puck.dx = (puck.x < puckR ? 1 : -1)*Math.abs(puck.dx);
      puck.x = clamp(puck.x,puckR,w-puckR);
    }
    if (bounce && animationClock-lastSound > .046) {
      lastSound = animationClock;
      a.tone(370,.065,"sine",.07,255);
    }
    if (Math.abs(puck.dx)<105) puck.dx = puck.dx < 0 ? -105 : 105;
  }
  function update(dt) {
    animationClock += dt;
    const steps = Math.ceil(dt/.004);
    for (let j = 0; j < steps && !won; j++) tick(dt/steps);
    // A striker held against a rail can trap the puck between colliders.
    // Treat a sustained pin as a dead puck and face off without awarding a point.
    if (!serving && Math.hypot(puck.x-anchorX,puck.y-anchorY) < 31) {
      pinned += dt;
      if (pinned > .73) {
        resetServe(puck.x < w/2 ? 1 : -1);
        caption = "Face-off";
        a.announce(caption);
      }
    } else {
      pinned = 0;
      anchorX = puck.x;
      anchorY = puck.y;
    }
    trailClock -= dt;
    if (trailClock <= 0 && !a.reduceMotion && !serving) {
      trailClock = .013;
      trail.push([puck.x,puck.y]);
      if (trail.length > 12) trail.shift();
    }
    for (let i = sparks.length-1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt;
      if (s.life < 0) sparks.splice(i,1);
      else { s.x += s.dx*dt; s.y += s.dy*dt; }
    }
  }

  function disk(ctx, x, y, r, fill, stroke, width = 2) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,tau);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }
  function paintRink() {
    // The grid, markings and light bloom stay fixed throughout a match.
    const res = clamp(a.canvas.width / a.w * scale, .65, 2);
    field.width = Math.round(1080*res);
    field.height = Math.round(680*res);
    const g = field.getContext("2d");
    g.scale(res,res);
    g.translate(40,40);
    const gradient = g.createLinearGradient(0,0,w,h);
    gradient.addColorStop(0, "#0a3455");
    gradient.addColorStop(.46, "#10143d");
    gradient.addColorStop(1, "#421b50");
    g.fillStyle = gradient;
    g.beginPath(); g.roundRect(0,0,w,h,30); g.fill();
    for (let x=20; x<w; x+=20) {
      for (let y=20; y<h; y+=20) disk(g,x,y,1.25,"#dae9ff2a");
    }
    g.strokeStyle="#cbe0ff39"; g.lineWidth=3;
    g.beginPath(); g.moveTo(w/2,0); g.lineTo(w/2,h); g.stroke();
    disk(g,w/2,h/2,114,"#070a201f","#cbe0ff57",4);
    disk(g,w/2,h/2,128,null,"#cbe0ff26",2);
    disk(g,w/2,h/2,32,"#ffffff15","#cbe0ff40",3);
    for (let i=0; i<2; i++) {
      const color = colors[i];
      g.save();
      if (i) { g.translate(w,0); g.scale(-1,1); }
      g.beginPath();
      g.arc(0,h/2,176,-Math.PI/2,Math.PI/2);
      g.fillStyle = color+"14"; g.fill();
      g.strokeStyle=color+"60"; g.lineWidth=4; g.stroke();
      for (const y of [116,484]) {
        disk(g,248,y,35,null,color+"40",2);
        disk(g,248,y,8,color+"7c");
      }
      g.strokeStyle = color+"a0";
      g.lineWidth=2;
      for (let j=0; j<10; j++) {
        const y = h/2-goal+11+j*24;
        g.beginPath(); g.moveTo(-21,y-4); g.lineTo(-9,y+6); g.stroke();
      }
      g.shadowColor=color; g.shadowBlur=16*res;
      g.lineCap = "round";
      for (let j=0; j<2; j++) {
        g.save();
        if (j) { g.translate(0,h); g.scale(1,-1); }
        g.beginPath();
        g.moveTo(0,h/2-goal); g.lineTo(0,30);
        g.quadraticCurveTo(0,0,30,0); g.lineTo(w/2-8,0);
        g.strokeStyle=color; g.lineWidth=10; g.stroke();
        g.strokeStyle="#f5ffff"; g.lineWidth=3; g.stroke();
        disk(g,0,h/2-goal,8,"#ffffff",color,4);
        g.restore();
      }
      g.restore();
    }
  }
  function resize(width,height) {
    vertical = height > width;
    scale = vertical ? Math.min(height/1080,width/680) : Math.min(width/1080,height/680);
    paintRink();
  }
  function striker(p) {
    c.save();
    c.translate(p.x,p.y);
    c.shadowBlur=18*scale; c.shadowColor=p.color;
    disk(c,0,0,paddleR,"#081730",p.color,5);
    c.shadowBlur=0;
    const shine = c.createLinearGradient(0,-paddleR,0,paddleR);
    shine.addColorStop(0,"#f9ffff");
    shine.addColorStop(.28,p.color);
    shine.addColorStop(1,p.i ? "#7a1454" : "#164eaa");
    disk(c,0,0,paddleR-6,shine);
    disk(c,0,3,27,"#101936",p.color,3);
    disk(c,0,-2,23,shine,"#ecfbff9a",2);
    disk(c,-5,-10,6,"#ffffff85");
    c.restore();
  }
  function draw() {
    c.fillStyle="#080b22";
    c.fillRect(0,0,a.w,a.h);
    c.translate(a.w/2,a.h/2);
    c.scale(scale,scale);
    if (vertical) c.rotate(-Math.PI/2);
    c.translate(-w/2,-h/2);
    c.drawImage(field,-40,-40,1080,680);
    for (let i=0; i<trail.length; i++) {
      c.globalAlpha = .04 + i*.031;
      disk(c,...trail[i],5+i,"#c8ebff");
    }
    for (const s of sparks) {
      c.globalAlpha = Math.min(1,s.life*4);
      disk(c,s.x,s.y,s.life*6,s.color);
    }
    c.globalAlpha = 1;
    paddles.forEach(striker);
    c.shadowColor="#bafffa"; c.shadowBlur=17*scale;
    disk(c,puck.x,puck.y,puckR,"#ffffff","#affbfd",3);
    c.shadowBlur = 0;
    disk(c,puck.x,puck.y,10,"#e7f8ff","#4d86b7",2);
    if (caption && a.playing) {
      c.translate(w/2,h/2);
      if (vertical) c.rotate(Math.PI/2);
      c.fillStyle = "#fbfeff";
      c.font = "900 40px system-ui";
      c.textAlign = "center";
      c.fillText(caption,0,-68);
    }
  }
  a.run({ help, menu, start, update, draw, resize, down, move, up, clear });
})();
