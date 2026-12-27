(() => {
  "use strict";
  const a = createArcade("stack-shift", "Stack Shift");
  let c = a.ctx;
  const maxSize = 6, thickness = .9, travel = 7.4;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const number = (value, fallback = 0) => Number.isFinite(value) && value >= 0 ? value : fallback;
  const help = "Tap or press Space to place a floor. Three perfect drops in a row repair the narrow side.";
  let mode = "rush", speedMode = a.read("slow", false) === true ? "steady" : "normal";
  let stack, top, score, clock, streak, perfects, falling, particles, message;
  let axis, direction, position, velocity, shift, camera, settle, phase, finishIn, glow;
  const runKey = () => "run-" + speedMode;
  let horizon, unit, sky, tower, savedRun = readRun();
  const recordKey = () => mode + "-" + speedMode;
  const best = () => number(a.read(recordKey(), 0));
  const toTime = seconds => seconds ? seconds.toFixed(2) + "s" : "–";
  const block = (level, x = 0, z = 0, w = maxSize, d = maxSize) => ({ level, x, z, w, d });

  function readRun() {
    const run = a.read(runKey(), null);
    if (!run || !Number.isSafeInteger(run.score) || run.score < 1 ||
        run.speedMode !== speedMode ||
        !Array.isArray(run.stack) || run.stack.length < 1 || run.stack.length > 32 ||
        run.stack.some((b, i) => !b || b.level !== run.score + i + 1 - run.stack.length ||
          !Number.isFinite(b.x) || !Number.isFinite(b.z) || Math.abs(b.x) + Math.abs(b.z) > 1e6 ||
          ![b.d, b.w].every(s => Number.isFinite(s) && s >= .1 && s <= maxSize))) return null;
    return run;
  }
  function saveRun() {
    if (mode !== "tower") return;
    savedRun = { score, stack: stack.slice(-32), speedMode, streak, perfects };
    a.save(runKey(), savedRun);
  }
  function reset() {
    score = clock = streak = perfects = 0;
    phase = "ready";
    camera = { x: 0, z: 0, level: 0 };
    top = block(0);
    stack = [top];
    falling = [];
    particles = [];
    message = null;
    settle = finishIn = glow = 0;
  }
  function spawn() {
    // Successive slabs arrive from all four sides at a constant speed.
    axis = score % 2 === 0 ? "x" : "z";
    direction = [1, -1, -1, 1][score % 4];
    velocity = (speedMode === "steady" ? .7 : 1) * (7.4 + 7.2 * (1 - Math.exp(-score / 16)));
    position = -travel;
    shift = direction * position;
    phase = "moving";
  }
  let goal = 0;
  function stats() {
    const left = mode === "rush" ? score + "/20" : "Floor " + score;
    a.stats(left, "Perfect " + streak, mode === "rush" ? clock.toFixed(1) + "s" : "Best " + Math.max(goal, score));
  }
  function start(next = mode, resume = false) {
    mode = next;
    reset();
    if (resume && savedRun) {
      score = savedRun.score;
      streak = clamp(Math.trunc(number(savedRun.streak)), 0, score);
      perfects = clamp(Math.trunc(number(savedRun.perfects)), streak, score);
      stack = savedRun.stack.slice();
      top = stack.at(-1);
      camera = { x: top.x, z: top.z, level: score };
    } else if (mode === "tower" && savedRun) {
      savedRun = null;
      a.save(runKey(), null);
    }
    goal = best();
    spawn();
    stats();
    a.play();
    a.announce(help);
  }
  function menu() {
    reset();
    // A taller example gives a view of the skyline behind the menu.
    stack = Array.from({ length: 9 }, (_, i) => block(i));
    top = stack.at(-1);
    camera.level = top.level;
    spawn();
    const run = savedRun;
    const again = run ? ["Continue · " + run.score, () => start("tower", true)] : ["Endless", () => start("tower")];
    a.stats("20 floors", "Stack Shift", (speedMode === "steady" ? "Steady" : "Normal"));
    const time = number(a.read("rush-" + speedMode, 0));
    const floors = number(a.read("tower-" + speedMode, 0));
    a.show("Stack Shift", time || floors ? ("Sprint " + toTime(time) + " · Best " + floors) : "Rooftop arcade", help, [
      ["Build 20 floors", () => start("rush")], again,
      [speedMode === "steady" ? "Speed · Steady" : "Speed · Normal", () => {
        speedMode = speedMode === "steady" ? "normal" : "steady";
        a.save("slow", speedMode === "steady");
        savedRun = readRun();
        menu();
      }]
    ]);
  }
  function finish() {
    const success = phase === "win";
    if (success && (!goal || clock < goal)) a.save(recordKey(), clock);
    if (mode === "tower") {
      savedRun = null;
      a.save(runKey(), null);
    }
    const count = score + (score === 1 ? " floor" : " floors");
    const label = success ? toTime(clock) + " · " + perfects + " perfect" :
      count + (mode === "tower" ? " · Best " + Math.max(score, goal) : " of 20");
    const detail = success ? (!goal || clock < goal ? "A new personal best!" : "Best time " + toTime(goal) + ".")
      : mode === "tower" && score > goal ? "A new height record!" : "Wait for the bright edges to line up before dropping.";
    phase = "results";
    a.show(success ? "Skyline complete!" : score ? "Tower complete" : "Just missed!", label, detail, [
      [success ? "Race again" : "Try again", () => start()],
      [mode === "rush" ? (savedRun ? "Continue tower" : "Endless") : "20 floors", () => start(mode === "rush" ? "tower" : "rush", mode === "rush" && !!savedRun)],
      ["Menu", menu]
    ], "results");
  }

  function mover() { return { ...top, level: score + 1, [axis]: top[axis] + shift }; }
  function tumble(piece, sign) {
    if (a.reduceMotion) return;
    falling.push({ piece, axis, age: 0, sign });
  }
  function burst(floor, count) {
    if (a.reduceMotion || a.particleRate <= 0) return;
    const total = Math.max(1, Math.round(count * a.particleRate));
    for (let n = 0; n < total; n++) {
      const angle = Math.PI * 2 * n / count;
      const speed = 1 + Math.random() * 3;
      const x = Math.cos(angle), z = Math.sin(angle);
      const edge = 1 / Math.max(Math.abs(x), Math.abs(z));
      particles.push({
        x: floor.x + x * floor.w * edge / 2,
        z: floor.z + z * floor.d * edge / 2, level: floor.level,
        vx: speed * x, vz: speed * z, vy: 1 + Math.random() * 5,
        age: 0, color: ["#fff6ab", "#fff", "#72ffdf", "#ffa1c9"][n % 4]
      });
    }
  }
  function drop() {
    if (phase !== "moving") return;
    const width = axis === "x" ? "w" : "d";
    const current = mover(), sign = Math.sign(shift);
    const delta = Math.abs(shift), size = top[width];
    const tolerance = Math.min(size * .45, .18 + velocity * .018);
    const perfect = delta <= tolerance;
    if (!perfect && size - delta < .1) {
      phase = "miss";
      finishIn = a.reduceMotion ? .15 : .65;
      tumble(current, sign);
      a.tone(285, .38, "triangle", .12, 66);
      return;
    }
    const next = { ...top, level: ++score };
    if (perfect) {
      perfects++;
      streak++;
      glow = 1;
      const repair = streak % 3 === 0 && Math.min(top.w, top.d) < maxSize;
      if (repair) {
        const narrow = top.w < top.d ? "w" : "d";
        next[narrow] = Math.min(maxSize, top[narrow] + 1.1);
      }
      message = { text: repair ? "Repaired!" : streak > 1 ? "Perfect ×" + streak : "Perfect!", age: 0 };
      a.announce(message.text + " Floor " + score + ".");
      burst(next, 14);
      const freq = [392, 494, 587, 784, 988, 1175][Math.min(5, streak - 1)];
      a.tone(freq, .14, "sine", .12, freq);
      if (streak % 3 === 0) a.tone(freq * 1.5, .18, "sine", .05, freq * 1.5, .075);
    } else {
      streak = 0;
      // Intersect on the moving axis. The overhang separates exactly at
      // the edge of the supporting floor and keeps its own angular motion.
      next[axis] += shift / 2;
      next[width] = size - delta;
      current[width] = delta;
      current[axis] = top[axis] + sign * (size + delta) / 2;
      tumble(current, sign);
      message = { text: Math.round(next.w * next.d / 36 * 100) + "% area", age: 0 };
      a.tone(220 + score * 2 % 110, .085, "triangle", .1, 160);
    }
    top = next;
    stack.push(top);
    if (stack.length > 34) stack.shift();
    stats();
    if (mode === "tower") {
      if (score > goal) a.save(recordKey(), score);
      saveRun();
    }
    if (mode === "rush" && score === 20) {
      phase = "win";
      finishIn = a.reduceMotion ? .22 : .95;
      burst(top, 40);
      [392,494,587,784].forEach((note, i) => a.tone(note, .28, "sine", .09, note, i * .095));
    } else {
      phase = "landed";
      settle = .21;
    }
  }
  function move(dt) {
    position += dt * velocity;
    // Reflect at either end with no overshoot or frame-dependent speed.
    const t = (position + travel) % (4 * travel);
    shift = direction * (travel - Math.abs(t - 2 * travel));
  }
  function update(dt) {
    if (phase === "moving" || phase === "landed") {
      if (mode === "rush") {
        const old = Math.floor(clock * 10);
        clock += dt;
        if (Math.floor(clock * 10) !== old) stats();
      }
      if (phase === "moving") move(dt);
      else if ((settle -= dt) <= 0) {
        spawn();
        move(-settle);
      }
    } else if ((finishIn -= dt) <= 0) { finish(); return; }
    const k = a.reduceMotion ? 1 : 1 - Math.exp(-dt * 12);
    camera.x += (top.x - camera.x) * k;
    camera.z += (top.z - camera.z) * k;
    camera.level += (top.level - camera.level) * k;
    glow = Math.max(0, glow - dt * 2.8);
    if (message && (message.age += dt) >= .77) message = null;
    falling = falling.filter(piece => (piece.age += dt) < 1.32);
    particles = particles.filter(p => (p.age += dt) < .7);
  }

  function skyline(w, h) {
    const layer = document.createElement("canvas");
    layer.width = a.canvas.width;
    layer.height = a.canvas.height;
    const g = layer.getContext("2d", { alpha: false });
    g.scale(layer.width / w, layer.height / h);
    let seed = 143;
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    const gradient = g.createLinearGradient(0, 0, 0, h);
    [[0,"#241e56"],[.29,"#68468d"],[.54,"#ed7590"],[.69,"#ffbd8f"],[.72,"#8b5b98"],[1,"#221b4c"]]
      .forEach(([fraction, value]) => gradient.addColorStop(fraction, value));
    g.fillStyle = gradient;
    g.fillRect(0, 0, w, h);
    function box(x, y, width, height, color) {
      g.fillStyle = color;
      g.fillRect(x, y, width, height);
    }
    for (let i = 0; i < 108; i++) {
      const x = random() * w, y = random() * h * .42, r = random() * 1.7 + .3;
      box(x, y, r, r, "#fceaffac");
      if (i % 11 === 0) {
        box(x - 2, y, 5, 1, "#ffeeffa8");
        box(x, y - 2, 1, 5, "#ffeeffa8");
      }
    }
    const sunX = w * .755, sunY = h * .385, r = Math.min(w * .17, h * .157);
    const halo = g.createRadialGradient(sunX, sunY, r * .5, sunX, sunY, r * 2.3);
    halo.addColorStop(0, "#ff9c80af");
    halo.addColorStop(1, "#ff9e7200");
    g.fillStyle = halo;
    g.fillRect(0, 0, w, h);
    const sun = g.createLinearGradient(0, sunY - r, 0, sunY + r);
    sun.addColorStop(0, "#fff6c1");
    sun.addColorStop(1, "#ffa276");
    g.save();
    g.beginPath();
    g.arc(sunX, sunY, r, 0, 2 * Math.PI);
    g.clip();
    g.fillStyle = sun;
    g.fillRect(sunX - r, sunY - r, 2 * r, r);
    for (let i = 0; i < 7; i++) {
      g.fillRect(sunX - r, sunY + r * i / 7, r * 2, r * (.13 - .012 * i));
    }
    g.restore();
    for (let i = 0; i < 24; i++) {
      box(random() * w, (.21 + random() * .4) * h, (.06 + random() * .19) * w, 1 + random() * 3, "#ffd4c42e");
    }
    // Distant roofs, a sunlit inlet, and the near shore are fixed for a
    // viewport. Reusing this layer avoids drawing thousands of windows per frame.
    function city(base, depth, tint, lit) {
      for (let x = -10; x < w; ) {
        const width = (random() * 24 + 14) * depth * clamp(w / 720, .65, 1.2);
        const height = (.056 + random() * .145) * depth * h;
        const y = base - height;
        box(x, y, width, height + 1, tint);
        if (random() < .42) {
          box(x + width * .25, y - 5, width * .5, 6, tint);
          box(x + width * .6, y - 19, 1.5, 17, tint);
          box(x + width * .6, y - 20, 2.5, 2.5, "#ffb796");
        }
        box(x, y, width, 1.5, "#ffd58955");
        const spacing = Math.max(4, 6 * depth);
        for (let u = 3; u < width - 3; u += spacing) {
          for (let v = spacing; v < height - 4; v += spacing) {
            if (random() < .29) box(x + u, y + v, spacing * .48, spacing * .38, lit);
          }
        }
        x += width + random() * 4;
      }
    }
    city(h * .68, .8, "#845484", "#ffd19f7d");
    city(h * .71, 1, "#5c4379", "#ffce94af");
    for (let i = 0; i < 120; i++) {
      box(random() * w, (.71 + random() * .2) * h, random() * 36 + 3, 1 + random() * 1.5, "#ffd1b643");
    }
    city(h, 1.45, "#292553", "#c285be68");
    city(h * 1.08, 1.35, "#191c41", "#ffa89b91");
    const fade = g.createLinearGradient(0, .82 * h, 0, h);
    fade.addColorStop(0, "#160f3900");
    fade.addColorStop(1, "#120d34e8");
    g.fillStyle = fade;
    g.fillRect(0, h * .82, w, h * .18);
    return layer;
  }

  function resize(w, h) {
    unit = Math.min(w / 20.4, h / 17.5);
    horizon = h * .488;
    sky = tower = null;
  }
  function project(x, z, level) {
    const u = x - camera.x, v = z - camera.z;
    return [a.w / 2 + (u - v) * unit * .925, horizon + unit * ((u + v) * .435 - (level - camera.level) * thickness)];
  }
  function polygon(points, fill, border, weight = 1) {
    c.beginPath();
    c.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (border) { c.strokeStyle = border; c.lineWidth = weight; c.stroke(); }
  }
  function segment(p, q, color, weight) {
    c.beginPath();
    c.moveTo(...p);
    c.lineTo(...q);
    c.strokeStyle = color;
    c.lineWidth = weight;
    c.stroke();
  }
  function mix(p, q, v) { return [p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v]; }
  function floorColor(level, light) {
    const hue = level < 0 ? 244 : 175 + 108 * Math.sin((level - 1) * .124);
    return "hsl(" + hue + " " + (level < 0 ? 34 : 72) + "% " + (level < 0 ? light * .53 : light) + "%)";
  }
  function roof(b, inset = 0, lift = 0) {
    const w = Math.max(.01, b.w / 2 - inset), d = Math.max(.01, b.d / 2 - inset);
    return [[-w,-d],[w,-d],[w,d],[-w,d]].map(([x,z]) => project(b.x + x, b.z + z, b.level + lift));
  }
  function side(p, q, level, length, brightness) {
    const depth = unit * thickness;
    const at = (t, y) => {
      const pt = mix(p, q, t);
      pt[1] += depth * y;
      return pt;
    };
    polygon([p, q, at(1, 1), at(0, 1)], floorColor(level, brightness), "#20184796", .95);
    polygon([at(0, .16), at(1, .16), at(1, .8), at(0, .8)], "#17173767");
    const count = Math.min(10, Math.floor(length / .7));
    for (let i = 0; i < count; i++) {
      const x = (i + .19) / count, y = (i + .84) / count;
      polygon([at(x, .29), at(y, .29), at(y, .64), at(x, .64)],
        (i + level * 3) % 5 === 0 ? "#ffddaa" : i % 3 === 0 ? "#a8f4ff68" : "#16163773");
    }
    segment(p, q, "#ffffff60", .043 * unit);
  }
  function slab(b, moving = false) {
    const points = roof(b);
    if (points[2][1] + unit < 0 || points[0][1] > a.h + 3 * unit) return;
    side(points[3], points[2], b.level, b.w, 49);
    side(points[2], points[1], b.level, b.d, 37);
    polygon(points, floorColor(b.level, moving ? 72 : 61), "#15113595", 1);
    if (Math.min(b.w, b.d) > .55) {
      polygon(roof(b, .18), null, moving ? "#f7ffffbc" : "#1e16474d", Math.max(1, unit * .04));
    }
    if (moving) {
      const aligned = Math.abs(shift) <= Math.min(top[axis === "x" ? "w" : "d"] * .45, .18 + velocity * .018);
      polygon(points, aligned ? "#ffffff66" : null, aligned ? "#fff8ae" : "#ffffffa3", aligned ? 2.8 : 1.4);
      if (Math.min(b.w, b.d) > 1.3) {
        const middle = project(b.x, b.z, b.level);
        for (const j of [1,3]) segment(mix(points[j], middle, .79), mix(points[(j+2)%4], middle, .79), "#28235442", 2);
        const cap = { ...b, w: .6, d: .6 };
        polygon(roof(cap), null, "#ffffffab", 1.7);
      }
    }
  }

  function fallingBox({ piece: b, axis: side, age, sign }) {
    const angle = age * 4.75 * sign;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const vertices = [];
    for (const h of [.5, -.5]) {
      for (const [x, z] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
        const dx = x * b.w / 2, dz = z * b.d / 2, height = h * thickness;
        const horizontal = side === "x" ? dx : dz;
        const spun = horizontal * cos + height * sin + angle * .65;
        const y = height * cos - horizontal * sin - 13 * age * age;
        vertices.push(project(b.x + (side === "x" ? spun : dx), b.z + (side === "z" ? spun : dz), b.level - .5 + y / thickness));
      }
    }
    for (const [i, j, k, m, light] of [[0,1,2,3,66],[4,7,6,5,28],[3,2,6,7,48],[2,1,5,6,38],[1,0,4,5,32],[0,3,7,4,45]]) {
      const [p, q, r, s] = [vertices[i], vertices[j], vertices[k], vertices[m]];
      if ((q[0]-p[0])*(r[1]-p[1]) > (q[1]-p[1])*(r[0]-p[0])) {
        polygon([p,q,r,s], floorColor(b.level, light), "#13143260", .8);
      }
    }
  }
  function label(text, y, size, color) {
    c.font = "800 " + size + "px system-ui,sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const width = c.measureText(text).width + 28;
    c.fillStyle = "#211536e6";
    c.beginPath();
    c.roundRect((a.w-width)/2, y - (size+21)/2, width, size+21, 12);
    c.fill();
    c.fillStyle = color;
    c.fillText(text, a.w/2, y);
  }
  // The camera only translates. Draw completed floors once per drop and
  // slide that layer with the camera instead of rebuilding every window.
  function drawTower() {
    const [x, y] = project(top.x, top.z, top.level);
    const width = Math.ceil(18 * unit);
    const height = Math.ceil(a.h - horizon + 7 * unit);
    if (!tower) {
      const layer = document.createElement("canvas");
      layer.width = Math.ceil(width * a.canvas.width / a.w);
      layer.height = Math.ceil(height * a.canvas.height / a.h);
      tower = { layer, ctx: layer.getContext("2d") };
    }
    if (tower.top !== top) {
      const { layer } = tower;
      c = tower.ctx;
      c.setTransform(layer.width / width, 0, 0, layer.height / height, 0, 0);
      c.clearRect(0, 0, width, height);
      c.translate(width / 2 - x, 3 * unit - y);
      for (let i = -Math.ceil(height / (thickness * unit)); i < 0; i++) {
        slab(block(i, 0, 0, 5.5, 5.5));
      }
      for (const b of stack) slab(b);
      c = a.ctx;
      tower.top = top;
    }
    c.drawImage(tower.layer, x - width / 2, y - 3 * unit, width, height);
  }
  function draw() {
    if (!sky) sky = skyline(a.w, a.h);
    c.drawImage(sky, 0, 0, a.w, a.h);
    // Draw backward cuts behind the tower and near cuts in front of it.
    for (const chunk of falling) if (chunk.sign < 0) fallingBox(chunk);
    drawTower();
    if (glow) {
      c.globalAlpha = glow;
      polygon(roof(top), "#fffbe18a", "#fffebd", 2);
      c.globalAlpha = 1;
    }
    if (phase === "moving") {
      const end = s => project(top.x + (axis === "x" ? s : 0), top.z + (axis === "z" ? s : 0), top.level);
      c.setLineDash([4, 7]);
      segment(end(-12), end(12), "#fff2cfa0", 1.5);
      c.setLineDash([]);
      polygon(roof(top), "#23194242", "#fff3c5", 2);
      const m = mover();
      const size = axis === "x" ? "w" : "d";
      if (Math.abs(shift) < top[size]) {
        const shade = { ...top, [axis]: top[axis] + shift / 2, [size]: top[size] - Math.abs(shift) };
        polygon(roof(shade), "#17154174");
      }
      slab(m, true);
    }
    for (const chunk of falling) if (chunk.sign > 0) fallingBox(chunk);
    for (const p of particles) {
      const t = p.age;
      const [x, y] = project(p.x + p.vx * t, p.z + p.vz * t, p.level + p.vy * t - t * t * 10);
      c.fillStyle = p.color;
      c.globalAlpha = clamp(1.6 - t * 2.3, 0, 1);
      const r = Math.max(2, unit * .09);
      c.fillRect(x-r/2, y-r/2, r, r * 1.45);
    }
    c.globalAlpha = 1;
    if (!a.playing) return;
    const size = clamp(a.h * .04, 13, 22);
    if (message && phase !== "miss") {
      c.globalAlpha = clamp((.77 - message.age) * 5, 0, 1);
      label(message.text, Math.max(size + 8, a.h * .12) - (a.reduceMotion ? 0 : message.age * 7), size, streak ? "#fff4a9" : "#fff");
      c.globalAlpha = 1;
    }
    if (score === 0 && phase === "moving") label("Tap or Space to drop", a.h - size - 19, size * .84, "#fffbdc");
    if (score > 0 && phase !== "miss") {
      // Alignment gauge. The cursor and center notch meet at a perfect drop.
      const y = a.h - clamp(a.h * .102, 20, 50);
      const width = Math.min(a.w * .56, 302);
      const left = (a.w - width) / 2;
      const span = (axis === "x" ? top.w : top.d) * width / (2 * travel);
      const cursor = phase === "moving" ? shift / travel : 0;
      const x = a.w / 2 + cursor * width / 2 * (axis === "x" ? 1 : -1);
      c.beginPath();
      c.roundRect(left - 10, y - 13, width + 20, 26, 11);
      c.fillStyle = "#1b1538ea";
      c.fill();
      segment([left,y], [left + width,y], "#74698a", 2);
      segment([a.w/2-span,y], [a.w/2+span,y], "#7df6d9", 4);
      segment([a.w/2,y-8], [a.w/2,y+8], "#fbe694", 2);
      polygon([[x,y-7],[x+6,y],[x,y+7],[x-6,y]], "#fff", "#44285c", 1.4);
    }
  }

  a.run({
    menu, start: () => start(), help, resize, draw, update,
    key: code => { if (["Enter", "Space", "ArrowDown"].includes(code)) drop(); },
    down: drop,
    canPause: () => phase === "moving" || phase === "landed",
    preview: dt => move(dt * .42)
  });
})();
