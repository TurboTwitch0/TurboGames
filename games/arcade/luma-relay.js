// A pair of little solar explorers. Floor coordinates are in tiles, y goes up.
(() => {
  "use strict";
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const near = (p, q, radius = .55) => Math.abs(p.x - q[0]) <= radius && Math.abs(p.y - q[1]) < .12;
  const floor = [0, 16, 0];
  // [left, right, height, optional pilot or "bridge"]. The two exits, sparks,
  // bridge buttons and launch pads each specify an x and a floor height.
  function level(name, hint, start, platforms, exits, sparks, switches = [], pads = []) {
    return { name, hint, start, platforms, exits, sparks, switches, pads };
  }
  const levels = [
    level("First light", "Collect all three sparks. Park Sol on the gold triangle and Luna on the blue ring.",
      [3.55, 12.45], [floor, [6, 10, 1.5]],
      [[14, 0], [2, 0]], [[5, 0], [8, 1.5], [11, 0]]),
    level("The ravine", "Jump from either bank. If a robot falls, it returns to its landing site with every spark intact.",
      [2.9, 13.1], [[0, 5.8, 0], [6.5, 9.5, 1.4], [10.2, 16, 0]],
      [[14.4, 0], [1.6, 0]], [[4.3, 0], [8, 1.4], [11.7, 0]]),
    level("Color code", "The striped ledges only hold the robot with the matching symbol. Both robots can jump through ledges from below.",
      [7, 9], [floor, [3.2, 6.5, 1.6, 0], [9.5, 12.8, 1.6, 1], [0, 3, 3.2], [13, 16, 3.2]],
      [[1.6, 3.2], [14.4, 3.2]], [[5.4, 1.6], [8, 0], [10.6, 1.6]]),
    level("Night climb", "Walk under the first step and jump straight up. Turn toward the center for the final leap.",
      [1.5, 14.5], [floor, [3.5, 6.8, 1.6, 1], [9.2, 12.5, 1.6, 0], [1, 4, 3.2], [12, 15, 3.2], [5.4, 10.6, 4.7]],
      [[9.25, 4.7], [6.75, 4.7]], [[2.5, 3.2], [8, 0], [13.5, 3.2]]),
    level("Across the sky", "Start on opposite banks. Each robot takes its own lower step, then jumps over the center.",
      [1.7, 14.3], [[0, 4.2, 0], [11.8, 16, 0], [3.7, 6.2, 1.7, 0], [9.8, 12.3, 1.7, 1],
        [7, 9, 3.1], [2.2, 5, 4.6], [11, 13.8, 4.6]],
      [[12.5, 4.6], [3.5, 4.6]], [[4.9, 1.7], [8, 3.1], [11.1, 1.7]]),
    level("Power line", "Stand on the green switch to build a bridge. Leave Sol there until Luna gets across.",
      [1.5, 3.4], [[0, 4.8, 0], [5.6, 10.4, 1, "bridge"], [11.2, 16, 0]],
      [[1.5, 0], [14.5, 0]], [[4, 0], [8, 1], [12.6, 0]], [[2.7, 0]]),
    level("Handoff", "Send one robot across while the other stands on a switch. Trade jobs on the far bank.",
      [3.25, 12.75], [[0, 4, 0], [4.4, 7.2, 1.5, "bridge"], [8.8, 11.6, 1.5, "bridge"], [12, 16, 0]],
      [[14.7, 0], [1.3, 0]], [[5.7, 1.5], [10.3, 1.5], [3.2, 0]], [[2.1, 0], [13.9, 0]]),
    level("Split signal", "Leave Luna on the low switch. Take Sol up to the high switch so Luna can cross.",
      [5, 1.4], [[0, 5.5, 0], [6, 9.5, 1.5, "bridge"], [10.5, 13.2, 3, "bridge"],
        [13, 16, 4.6], [6.8, 9.1, 4.5, 1]],
      [[14.5, 4.6], [8, 4.5]], [[4, 0], [7.5, 1.5], [12, 3]], [[2.6, 0], [14.5, 4.6]]),
    level("Jump jets", "Jump while standing on the pink chevrons for extra height. Aim for a striped ledge.",
      [6.5, 9.5], [floor, [.3, 4.7, 4.1, 0], [11.3, 15.7, 4.1, 1]],
      [[1.6, 4.1], [14.4, 4.1]], [[3.8, 4.1], [8, 0], [12.2, 4.1]], [], [[4.3, 0], [11.7, 0]]),
    level("Long orbit", "Use the jets at the edge of each bank. Let go of the direction key to land in the middle.",
      [1.4, 14.6], [[0, 4, 0], [6.3, 9.7, 2.9], [12, 16, 0], [0, 3.5, 4.2], [12.5, 16, 4.2]],
      [[14.4, 4.2], [1.6, 4.2]], [[3, 0], [8, 2.9], [13, 0]], [], [[3.2, 0], [12.8, 0]]),
    level("Satellite", "Sol holds the bridge from the left. Luna can take over from the far side, then jump up to the ring.",
      [1.3, 3.7], [[0, 4.5, 0], [4.8, 7.6, 1.45, "bridge"], [8.8, 11.5, 1.45, "bridge"], [12, 16, 0],
        [12.5, 16, 4, 1], [5, 8.7, 5.35, 0]],
      [[6.5, 5.35], [14.5, 4]], [[6, 1.45], [10.3, 1.45], [13.1, 0]], [[2, 0], [13, 0]], [[9.6, 1.45], [14.7, 0]]),
    level("Waterfall", "Jump Luna onto the right switch. Sol can reach the bridge from the high left shelf.",
      [2, 14], [[0, 5, 0], [11, 16, 0], [6.4, 9.6, 1.5], [2, 5, 3], [6.2, 9.8, 4.6, "bridge"], [12, 16, 4.1, 1]],
      [[7.5, 4.6], [13, 4.1]], [[8, 1.5], [3, 3], [14, 0]], [[13, 4.1]], [[14, 0]]),
    level("Solar loop", "Luna powers the center. Run Sol off the right edge for the lower spark, then jet back up to the high switch.",
      [1, 3.5], [[0, 4.3, 0], [6.2, 9.8, 3.7, "bridge"], [11.45, 16, 0], [12.1, 16, 5.1, 0], [0, 3.9, 5.1, 1]],
      [[14.3, 5.1], [1.7, 5.1]], [[8, 3.7], [14.7, 0], [3, 0]], [[1.5, 0], [14.3, 5.1]], [[3.4, 0], [12.8, 0]]),
    level("Twin moons", "Cross on the ground first. Power the high shelves from the striped ledges. Jump the final gap between shelves.",
      [1.3, 14.7], [floor, [1, 4.6, 3.5, 1], [11.4, 15, 3.5, 0],
        [5.4, 7.5, 5, "bridge"], [8.5, 10.6, 5, "bridge"]],
      [[6.25, 5], [9.75, 5]], [[2, 3.5], [8, 0], [14, 3.5]], [[3.4, 3.5], [12.6, 3.5], [6.25, 5], [9.75, 5]], [[2.2, 0], [13.8, 0]]),
    level("Beacon ridge", "Take Luna across first. Sol needs the bridge for the return trip, so leave Luna on the upper switch.",
      [1.45, 4.2], [[0, 5, 0], [5.2, 7.8, 1.45, "bridge"], [9, 11, 1.45, "bridge"], [12, 16, 0],
        [12.2, 15.8, 4.1, 1], [5.6, 8.5, 5.3, 0], [0, 3.5, 4.6, 0]],
      [[1.6, 4.6], [14, 4.1]], [[6.6, 1.45], [13.7, 0], [7, 5.3]], [[2.2, 0], [14, 4.1]], [[10, 1.45], [14, 0]])
  ];

  const dt = 1 / 120;
  const makePilot = (x, id) => ({
    x, id, y: 0, vx: 0, vy: 0, facing: id ? -1 : 1,
    grounded: true, grace: .1, jump: 0, docked: false, flash: 0, walk: 0
  });
  const create = index => ({
    index, map: levels[index], pilots: levels[index].start.map(makePilot),
    collected: [false, false, false], power: 0, time: 0, moving: false, won: false
  });
  function step(world, directions, jumps, effect = () => {}) {
    if (world.won) return;
    const { map, pilots } = world;
    if (directions.some(Boolean) || jumps.some(Boolean)) world.moving = true;
    if (world.moving) world.time += dt;
    const powered = map.switches.some(s => pilots.some(p => p.grounded && near(p, s, .66)));
    if (powered && !world.power) effect("power", pilots.find(p => map.switches.some(s => near(p, s, .66))));
    world.power = powered ? .38 : Math.max(0, world.power - dt);
    for (const p of pilots) {
      const dir = directions[p.id];
      if (dir) p.facing = dir;
      const change = (dir ? 39 : 58) * dt;
      p.vx += clamp(5.2 * dir - p.vx, -change, change);
      p.flash = Math.max(0, p.flash - dt);
      p.jump = jumps[p.id] ? .14 : Math.max(0, p.jump - dt);
      p.grace = p.grounded ? .105 : Math.max(0, p.grace - dt);
      if (p.jump && p.grace) {
        const boost = map.pads.some(pad => near(p, pad, .7));
        p.vy = boost ? 15.3 : 9.9;
        p.grace = p.jump = 0;
        p.grounded = false;
        effect(boost ? "boost" : "jump", p);
      }
      p.x = clamp(p.x + p.vx * dt, .36, 15.64);
      p.vy = Math.max(p.vy - 23 * dt, -17);
      const prev = p.y;
      p.y += p.vy * dt;
      const wasGrounded = p.grounded;
      p.grounded = false;
      if (p.vy <= 0) {
        for (const [left, right, y, kind] of map.platforms) {
          if (kind === "bridge" ? !world.power : kind !== undefined && kind !== p.id) continue;
          if (p.x < left - .18 || p.x > right + .18 || prev < y || p.y > y) continue;
          p.grounded = true;
          p.vy = 0;
          p.y = y;
          if (!wasGrounded) effect("land", p);
          break;
        }
      }
      if (p.grounded) p.walk += Math.abs(p.vx) * dt * 5.5;
      if (p.y < -1.25) {
        Object.assign(p, makePilot(map.start[p.id], p.id), { flash: .48 });
        effect("return", p);
      }
      map.sparks.forEach(([x, y], i) => {
        if (world.collected[i] || Math.hypot(p.x - x, p.y + .48 - (y + .76)) > .73) return;
        world.collected[i] = true;
        effect("spark", p, [x, y + .76]);
      });
      const docked = p.grounded && near(p, map.exits[p.id], .72);
      if (docked && !p.docked && world.moving) effect("dock", p);
      p.docked = docked;
    }
    if (world.collected.every(Boolean) && pilots.every(p => p.docked)) {
      world.won = true;
      effect("complete", pilots[0]);
    }
  }
  // Run route tests directly against the fixed-step simulation.
  if (typeof module === "object" && module.exports && typeof window === "undefined") {
    module.exports = { levels, create, step, dt };
    return;
  }

  const a = createArcade("luma-relay", "Luma Relay");
  const c = a.ctx;
  const colors = ["#ffce60", "#65efff"], names = ["Sol", "Luna"];
  const touch = a.touch;
  const hint = document.createElement("button");
  hint.type = "button";
  hint.id = "hint";
  hint.className = "icon";
  hint.textContent = "?";
  hint.setAttribute("aria-label", "Controls and stage hint");
  document.getElementById("hud").insertBefore(hint, document.getElementById("audio"));
  const valid = value => Number.isInteger(value) && value >= 0 && value < levels.length;
  let index = a.read("stage", 0);
  if (!valid(index)) index = 0;
  const scores = a.read("scores", []);
  const records = levels.map((_, i) => [0, 1].map(j => {
    const t = scores?.[i]?.[j];
    return Number.isFinite(t) && t > 0 ? t : 0;
  }));
  const count = () => records.filter(pair => pair.some(Boolean)).length;
  const stamp = time => {
    const ticks = Math.round(time * 10);
    return Math.floor(ticks / 600) + ":" + String(Math.floor(ticks / 10) % 60).padStart(2, "0") + "." + ticks % 10;
  };
  const tag = i => String(i + 1).padStart(2, "0");
  let duo = false, active = 0;
  let world = create(index), accumulator = 0, endTimer = 0, sky;
  let scale, left, base, padLayout, intro = 0, idle = 0;
  let particles = [], result;
  const fingers = new Map(), jumps = [false, false];
  const mapTitle = () => tag(index) + " · " + world.map.name;
  const instructions = () => touch
    ? duo ? "Share the phone. Each side has move and jump buttons." : "Move with the arrows. Tap ↑ to jump and ⇄ to change robots."
    : duo ? "Sol uses A, D and W. Luna uses ←, → and ↑." : "Move with arrows or A/D. Jump with Space or ↑. Press E to swap robots.";
  function stats() {
    a.stats(tag(index) + " / " + levels.length, "✦ " + world.collected.filter(Boolean).length + " / 3", stamp(world.time));
  }
  function clear() {
    fingers.clear();
    jumps.fill(false);
  }
  function reset() {
    world = create(index);
    particles = [];
    accumulator = endTimer = 0;
    active = 0;
    intro = 3.2;
    idle = 0;
    layout();
    stats();
  }
  function menu() {
    reset();
    hint.disabled = true;
    a.stats("Luma Relay", "", count() + " / " + levels.length);
    a.show("Luma Relay", mapTitle(), "Gather all three sparks. Land both robots on their matching beacons.", [
      ["Solo", () => start(false)], ["2 players", () => start(true), "duo"], ["Stages", showMaps, "maps"]
    ]);
  }
  function showMaps() {
    const choices = levels.map((map, i) => [
      tag(i) + (records[i].some(Boolean) ? " ✓" : ""),
      () => { index = i; menu(); },
      "map" + (records[i].some(Boolean) ? " cleared" : "") + (i === index ? " primary" : "")
    ]);
    a.show("Stages", count() + " of " + levels.length + " complete", "Choose any route to play solo or together.",
      [...choices, ["Back", menu, "back"]]);
    document.querySelectorAll(".map").forEach((el, i) => {
      el.setAttribute("aria-label", "Stage " + (i + 1) + ", " + levels[i].name + (records[i].some(Boolean) ? ", complete" : ""));
    });
  }
  function start(together = duo) {
    duo = together;
    reset();
    a.save("stage", index);
    hint.disabled = false;
    a.play();
    a.announce(mapTitle() + ". " + instructions());
    a.tone(395, .14);
    a.tone(592, .2, "sine", .07, 740, .08);
  }
  function showHint() {
    if (!a.playing || world.won) return;
    hint.disabled = true;
    const best = records[index][Number(duo)];
    a.show(world.map.name, "Stage " + tag(index) + (best ? " · Best " + stamp(best) : ""),
      world.map.hint + " " + instructions(), [["Resume", a.play], ["Restart", () => start()], ["Stages", showMaps]], "hint");
  }
  hint.addEventListener("click", showHint);
  function recordWin() {
    const time = world.time, slot = Number(duo);
    const old = records[index][slot];
    const record = !old || time < old;
    if (record) {
      records[index][slot] = time;
      a.save("scores", records);
    }
    const last = index + 1 === levels.length;
    const next = last ? records.findIndex(pair => !pair.some(Boolean)) : index + 1;
    a.save("stage", next < 0 ? 0 : next);
    return { time, record, old, next, last };
  }
  function results({ time, record, old, next, last }) {
    const choices = [["Replay", () => start()], ["Stages", showMaps], ["Menu", menu]];
    if (next >= 0) choices.unshift([last ? "Next unfinished" : "Next stage", () => { index = next; start(); }]);
    a.show(count() === levels.length ? "All beacons lit!" : "Linked!", mapTitle(),
      stamp(time) + " · " + (record ? "New best" : "Best " + stamp(old)) + " · " + count() + " of " + levels.length + " stages",
      choices, "result");
  }

  function burst(x, y, ink, size = 8) {
    if (a.reduceMotion || a.particleRate <= 0) return;
    const count = Math.round(size * a.particleRate);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2, speed = 1.2 + Math.random() * 2.9;
      particles.push({ x, y, ink, vx: speed * Math.cos(angle), vy: 1.5 + speed * Math.sin(angle), life: .25 + Math.random() * .26 });
    }
  }
  function effect(name, p, spark) {
    const note = p.id ? 392 : 294;
    switch (name) {
      case "power": a.tone(240, .22, "triangle", .08, 490); break;
      case "jump":
      case "boost":
        a.tone(note * .7, .17, "triangle", .085, note * (name === "boost" ? 3 : 1.7));
        burst(p.x, p.y + .1, name === "boost" ? "#ff80bd" : colors[p.id], 5);
        break;
      case "land": burst(p.x, p.y, "#b1c2ed", 3); break;
      case "return": a.tone(260, .24, "sine", .085, 125); break;
      case "spark": {
        const total = world.collected.filter(Boolean).length;
        a.tone([0, 523, 659, 784][total], .2);
        burst(...spark, "#fff69a", 12);
        a.announce(total + " of 3 sparks");
        break;
      }
      case "dock":
        a.tone(note * 2, .12, "sine", .055);
        burst(p.x, p.y + .16, colors[p.id]);
        break;
      case "complete":
        // Preserve the win even if the player closes during the celebration.
        result = recordWin();
        endTimer = a.reduceMotion ? .2 : .73;
        hint.disabled = true;
        [392, 494, 587, 784].forEach((hz, n) => a.tone(hz, .28, "sine", .07, hz, n * .085));
        for (const b of world.pilots) burst(b.x, b.y + .8, colors[b.id], 26);
        break;
    }
  }
  function update(delta) {
    const directions = [0, 0];
    const held = code => +a.keys.has(code);
    directions[duo ? 0 : active] = held("KeyD") - held("KeyA");
    directions[duo ? 1 : active] += held("ArrowRight") - held("ArrowLeft");
    fingers.forEach(button => {
      if (button?.move) directions[button.id] += button.move;
    });
    directions[0] = Math.sign(directions[0]);
    directions[1] = Math.sign(directions[1]);
    accumulator += delta;
    while (accumulator >= dt) {
      step(world, directions, jumps, effect);
      jumps.fill(false);
      accumulator -= dt;
    }
    if (world.moving) intro = Math.max(0, intro - delta);
    idle = directions.some(Boolean) ? 0 : idle + delta;
    for (const dot of particles) {
      dot.x += dot.vx * delta;
      dot.vy -= 10 * delta;
      dot.y += dot.vy * delta;
      dot.life -= delta;
    }
    if (particles.length) particles = particles.filter(p => p.life > 0);
    stats();
    if (world.won && (endTimer -= delta) <= 0) results(result);
  }
  function swap() {
    if (duo || world.won) return;
    active ^= 1;
    clear();
    a.tone(active ? 554 : 415, .11);
    a.announce(names[active] + " selected");
  }
  function key(code) {
    if (world.won) return;
    if (code === "KeyR") start();
    if (code === "KeyH" || code === "Slash") showHint();
    if (code === "KeyE" || code === "Enter") swap();
    if (code === "KeyW" || code === "Space") jumps[duo ? 0 : active] = true;
    if (code === "ArrowUp") jumps[duo ? 1 : active] = true;
  }

  function layout() {
    const { w, h } = a;
    const side = touch && w >= 476 && w > h * 2.05;
    const radius = clamp(Math.min(w * .078, h * .128), 21.5, 33);
    const gap = radius * 2 + 7;
    const bottom = h - radius - Math.max(7, Math.min(w, h) * .04);
    const pads = [];
    if (touch) {
      for (const id of [0, 1]) {
        const x = id ? w - gap - 7 : gap + 7;
        if (duo || !id) {
          for (const move of [-1, 1]) pads.push({ x: x + move * gap / 2, y: bottom, id, move });
        }
        if (duo) pads.push({ x, y: bottom - gap, id, jump: true });
        else if (id) {
          pads.push({ x: x - gap / 2, y: bottom, swap: true });
          pads.push({ x: x + gap / 2, y: bottom, jump: true });
        }
      }
    }
    const padWidth = side ? gap * 2 + 12 : 0;
    const padHeight = touch && !side ? h - bottom + radius + (duo ? gap : 0) + 7 : 0;
    const high = Math.max(...world.map.platforms.map(p => p[2]));
    const worldHeight = Math.max(5.25, high + 2.45);
    const space = h - padHeight;
    scale = Math.max(1, Math.min((w - 2 * padWidth - 7) / 16.4, space / (worldHeight + .9)));
    left = (w - scale * 16) / 2;
    base = Math.min(space - scale * .76, space * .58 + scale * (worldHeight * .46 - .48));
    padLayout = { pads, side, radius, space };
    sky = landscape();
  }
  const sx = x => left + x * scale;
  const sy = y => base - y * scale;
  function buttonAt(p) {
    const { pads, radius } = padLayout;
    return pads.find(b => Math.abs(p.x - b.x) <= radius + 3 && Math.abs(p.y - b.y) <= radius + 3);
  }
  function down(p) {
    if (world.won) return;
    const button = buttonAt(p);
    if (button?.swap) { swap(); return; }
    if (button?.jump) jumps[duo ? button.id : active] = true;
    if (button) { fingers.set(p.id, duo ? button : { ...button, id: active }); return; }
    if (!duo) {
      const other = world.pilots[1 - active];
      if (Math.hypot(p.x - sx(other.x), p.y - sy(other.y + .58)) < Math.max(26, .82 * scale)) swap();
      else jumps[active] = true;
    }
  }
  function move(p) {
    const original = fingers.get(p.id);
    if (!original || original.jump) return;
    const over = buttonAt(p);
    const dir = over?.move && (!duo || over.id === original.id) ? over.move : 0;
    fingers.set(p.id, { ...original, move: dir });
  }

  function rect(g, x, y, w, h, r, fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  }
  function poly(g, fill, ...points) {
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }
  function disc(g, x, y, r, ink) {
    g.fillStyle = ink;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  function glow(g, x, y, radius, color) {
    const gradient = g.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color + "62");
    gradient.addColorStop(1, color + "00");
    g.fillStyle = gradient;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  function label(text, x, y, size, color = "#fff", align = "center") {
    c.textAlign = align;
    c.textBaseline = "middle";
    c.font = "800 " + size + "px system-ui,sans-serif";
    c.fillStyle = color;
    c.fillText(text, x, y);
  }
  const themes = [
    ["#0a1135","#39376e","#ff9a77","#fff8be","#f49263","#96536f","#493968","#242346","#151936"],
    ["#041e34","#125277","#6ce9dc","#eafffb","#4ecccc","#16687a","#1a5168","#173350","#0e1b32"],
    ["#190d38","#46226d","#ee71aa","#ffe2fc","#da60ca","#a44698","#663882","#3b235a","#191738"]
  ];
  function landscape() {
    const w = a.w, h = a.h;
    const surface = document.createElement("canvas");
    surface.width = a.canvas.width;
    surface.height = a.canvas.height;
    const g = surface.getContext("2d");
    g.scale(surface.width / w, surface.height / h);
    const palette = themes[Math.floor(index / 5)];
    const horizon = clamp(base - scale * .44, h * .2, h * .83);
    let seed = index * 7069 + 139;
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const wash = g.createLinearGradient(0, 0, 0, horizon);
    wash.addColorStop(0, palette[0]);
    wash.addColorStop(.63, palette[1]);
    wash.addColorStop(1, palette[2]);
    g.fillStyle = wash;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 154; i++) {
      const x = random() * w, y = random() * horizon * .9;
      const radius = Math.min(1.5, w / 600) * (.23 + random() ** 3) + .2;
      disc(g, x, y, radius, i % 4 ? "#fcfcff9a" : "#ffefcb");
      if (i % 23 === 0) {
        g.fillStyle = "#fff9d884";
        g.fillRect(x - 3 * radius, y - .42, radius * 6, .84);
        g.fillRect(x - .42, y - 3 * radius, .84, radius * 6);
      }
    }
    const size = Math.min(w * .139, horizon * .245);
    const x = w * (index % 2 ? .25 : .755), y = horizon * .43;
    glow(g, x, y, size * 2, palette[4]);
    g.save();
    g.translate(x, y);
    g.rotate(-.28);
    const ring = (start, end, width, ink) => {
      g.strokeStyle = ink;
      g.lineWidth = size * width;
      g.beginPath();
      g.ellipse(0, 0, size * 1.62, size * .36, 0, start, end);
      g.stroke();
    };
    ring(Math.PI, Math.PI * 2, .09, palette[3] + "a0");
    const planet = g.createLinearGradient(0, -size, 0, size);
    planet.addColorStop(0, palette[3]);
    planet.addColorStop(.45, palette[4]);
    planet.addColorStop(1, palette[1]);
    disc(g, 0, 0, size, planet);
    g.save(); g.clip();
    for (let line = -6; line <= 7; line++) {
      const top = line * size * .125;
      rect(g, size * (random() * 1.4 - 1.6), top, size * (.5 + random() * 1.6),
        size * (.024 + random() * .083), size * .1, line % 3 ? "#ffffff1f" : "#240c4422");
    }
    disc(g, size * .44, size * .55, size, "#29154f35");
    g.restore();
    ring(0, Math.PI, .11, palette[3] + "cc");
    ring(.26, 2.97, .022, "#ffffffbf");
    g.restore();
    disc(g, x + size * 1.2, y - size * .92, size * .148, palette[3] + "af");
    // Stagger three ridgelines and a small observatory on the horizon.
    for (let layer = 0; layer < 3; layer++) {
      const span = w / (layer === 0 ? 6.6 : 5.4);
      for (let i = -1; i <= 6; i++) {
        const xl = i * span, xm = xl + span * (.42 + random() * .95);
        const high = horizon * (.69 + .116 * layer + random() * .14);
        const low = horizon + (h - horizon) * .36;
        poly(g, palette[5 + layer], xl - .9 * span, low, xm, high, xl + span * 2.8, low);
        poly(g, "#1f153b2b", xm, high, xm + span * .16, low, xl + span * 2.8, low);
        if (layer === 0) {
          poly(g, palette[3] + "44", xm, high, xm + span * .24, high + (low - high) * .14,
            xm + span * .055, high + (low - high) * .09, xm - span * .13, high + (low - high) * .12);
        }
      }
    }
    rect(g, 0, horizon + (h - horizon) * .33, w, h - horizon, 0, palette[7]);
    const station = index % 2 ? .84 : .15;
    const unit = clamp(scale, 13, 60);
    g.save();
    g.translate(w * station, horizon + unit);
    g.scale(unit, unit);
    for (let i = 0; i < 9; i++) {
      const top = -.45 - random() * 1.14, start = (i - 4) * .325;
      rect(g, start, top, .31, 2.5, .03, palette[7]);
      for (let k = 0; k < 4; k++) {
        if (random() > .32) rect(g, start + .05, top + .145 * k + .12, .17, .042, 0, "#ffdeb28f");
      }
    }
    rect(g, 0, -2.35, .07, 1.2, .02, palette[7]);
    disc(g, .035, -2.38, .057, "#fff6ae");
    g.translate(.66, -1.55);
    g.rotate(-.54);
    g.fillStyle = palette[7]; g.beginPath(); g.arc(0, 0, .47, 0, Math.PI); g.fill();
    rect(g, -.017, -.31, .035, .5, .01, palette[7]);
    disc(g, 0, -.32, .053, palette[7]);
    g.restore();
    const haze = g.createLinearGradient(0, horizon * .83, 0, h);
    haze.addColorStop(0, palette[8] + "00");
    haze.addColorStop(.55, palette[8] + "ed");
    haze.addColorStop(1, "#080f20");
    g.fillStyle = haze; g.fillRect(0, horizon * .83, w, h);
    return surface;
  }
  function symbol(x, y, r, id, color) {
    if (id === 0) poly(c, color, x, y-r, x+r, y+r*.75, x-r, y+r*.75);
    else {
      c.strokeStyle = color; c.lineWidth = r * .45;
      c.beginPath(); c.arc(x, y, r * .8, 0, Math.PI * 2); c.stroke();
    }
  }
  function platform([x1, x2, y, kind], t) {
    const x = sx(x1), top = sy(y), w = (x2 - x1) * scale;
    const bridge = kind === "bridge", ink = bridge ? "#65ffba" : colors[kind] || "#e9edff";
    if (bridge && !world.power) {
      c.save();
      c.strokeStyle = "#77ffbcaa";
      c.lineWidth = Math.max(1.8, scale * .077);
      c.setLineDash([scale * .23, scale * .16]);
      c.lineDashOffset = -t * scale * .42;
      c.beginPath(); c.moveTo(x, top); c.lineTo(x + w, top); c.stroke();
      c.restore(); return;
    }
    const u = scale, depth = bridge ? .28 * u : .64 * u;
    if (!bridge) {
      const bottom = y === 0 ? a.h - top + 1 : 1.13 * u;
      poly(c, "#101831", x + .12*u, top + .25*u, x+w-.12*u, top + .25*u,
        x+w-.54*u, top+bottom, x+.67*u, top+bottom);
      poly(c, "#232e51", x + .22*u, top + .45*u, x + w * .38, top + .45*u,
        x + w * .25, top + Math.min(1.4 * u, bottom), x + .58*u, top + .82*u);
      if (y === 0) {
        for (let i = 0; i < w / u - 1; i++) {
          const ox = x + (i+.6) * u;
          poly(c, "#101427", ox, top + .68*u, ox + .4*u, top + .84*u, ox + .32*u, top + u * (1.35 + i % 3 * .35));
        }
      }
    }
    rect(c, x, top, w, depth, .135*u, "#13182e");
    rect(c, x+.035*u, top+.025*u, w-.07*u, depth * .75, .09*u, bridge ? "#0d806d" : "#3d4e75");
    rect(c, x, top, w, .13*u, .09*u, ink);
    rect(c, x+.08*u, top+.13*u, w-.16*u, .072*u, .04*u, ink+"6c");
    if (bridge) return;
    for (let j = 0; j < Math.floor(w/u); j++) {
      const pos = x + (j + .53) * u;
      if (kind !== undefined) symbol(pos, top+.36*u, .13*u, kind, ink);
      else rect(c, pos - .22*u, top + .29*u, .46*u, .094*u, .04*u, "#1f2b4c");
    }
  }
  function drawMarkers(t) {
    for (const s of world.map.switches) {
      const x = sx(s[0]), y = sy(s[1]), u = scale;
      const pressed = world.pilots.some(p => p.grounded && near(p, s, .66));
      const h = (pressed ? .09 : .23) * u;
      if (pressed) glow(c, x, y, 1.1*u, "#73ffad");
      rect(c, x - .71*u, y-h, 1.42*u, h + .04*u, .065*u, "#12594e");
      rect(c, x - .71*u, y-h, 1.42*u, .12*u, .065*u, "#5bffab");
      if (!pressed) {
        const mid = y - (.57 + Math.sin(t*4)*.055) * u;
        poly(c, "#63ffae", x, mid+.11*u, x+.18*u, mid-.09*u, x-.18*u, mid-.09*u);
      }
    }
    for (const [px, py] of world.map.pads) {
      const x = sx(px), y = sy(py), u = scale;
      rect(c, x-.71*u, y-.1*u, 1.42*u, .22*u, .08*u, "#fe78b4");
      glow(c, x, y-.36*u, 1.02*u, "#ff53ae");
      for (let i = 0; i < 2; i++) {
        const mid = y - (.28 + Math.sin(t*5)*.058 + i*.29)*u;
        poly(c, i ? "#ffd0fb" : "#ff89ba", x-.38*u, mid, x, mid-.21*u, x+.38*u, mid,
          x+.38*u, mid+.15*u, x, mid-.05*u, x-.38*u, mid+.15*u);
      }
    }
    world.map.exits.forEach(([px, py], id) => {
      const x = sx(px), y = sy(py), u = scale, ink = colors[id];
      const lit = world.pilots[id].docked;
      c.beginPath(); c.arc(x, y-.72*u, .64*u, Math.PI, 0); c.lineTo(x+.64*u, y); c.lineTo(x-.64*u, y);
      c.closePath(); c.fillStyle = ink + (lit ? "68" : "22"); c.fill();
      c.strokeStyle = ink; c.lineWidth = .075*u; c.stroke();
      rect(c, x-.77*u, y-.08*u, 1.54*u, .18*u, .085*u, ink);
      if (lit) {
        glow(c, x, y-.72*u, 1.36*u, ink);
        c.strokeStyle = "#fff"; c.lineWidth = .087*u;
        c.beginPath(); c.moveTo(x-.16*u, y-1.58*u); c.lineTo(x-.04*u, y-1.46*u);
        c.lineTo(x+.19*u, y-1.71*u); c.stroke();
      } else {
        disc(c, x, y-.76*u, .34*u, "#101932c9");
        symbol(x, y-.76*u, .202*u, id, ink);
      }
    });
    world.map.sparks.forEach(([px, py], i) => {
      if (world.collected[i]) return;
      const x = sx(px), y = sy(py+.76+.095*Math.sin(t*3+i));
      glow(c, x, y, scale*.9, "#fff889");
      c.save(); c.translate(x, y); c.scale(scale * .36, scale * .36);
      poly(c, "#fba638", 0,-1.08, .34,-.26, 1.04,0, .36,.3, 0,1.1, -.36,.3, -1.04,0, -.34,-.26);
      poly(c, "#ffffae", 0,-1.04, .22,-.21, .98,0, .22,.17, 0,.96, -.22,.17, -.98,0, -.22,-.21);
      disc(c, 0, 0, .16, "#fff");
      c.restore();
    });
  }
  function robot(p, t) {
    const ink = colors[p.id], shadow = p.id ? "#08779a" : "#ba5426";
    const other = world.pilots[1 - p.id];
    const crowded = Math.abs(other.x - p.x) < .74 && Math.abs(other.y - p.y) < 1;
    const offset = crowded ? (p.id ? .23 : -.23) : 0;
    const walking = Math.abs(p.vx) > .15;
    const stride = walking && p.grounded ? Math.sin(p.walk) : 0;
    c.save();
    c.translate(sx(p.x + offset), sy(p.y));
    c.scale(scale, scale);
    if (p.flash) c.globalAlpha = .57 + .4 * Math.cos(p.flash * 31);
    if (p.grounded) {
      c.fillStyle = "#10132a7d"; c.beginPath(); c.ellipse(0, -.02, .46, .078, 0, 0, 2*Math.PI); c.fill();
    } else {
      poly(c, ink + "95", -.18, -.12, .18, -.12, .1, .048, 0, .35 + .09 * Math.sin(38*t), -.11, .048);
      poly(c, "#fffadb", -.084, -.095, .084, -.095, 0, .17);
    }
    if (!duo && active === p.id && a.playing && !p.docked) {
      const top = -1.64 - .061 * Math.sin(4 * t);
      poly(c, "#141d35", -.24, top-.08, .24, top-.08, 0, top+.22);
      poly(c, ink, -.18, top-.045, .18, top-.045, 0, top+.15);
    }
    c.scale(p.facing, 1);
    for (const k of [-1, 1]) {
      const lift = p.grounded ? Math.max(0, stride * k) * .15 : .08;
      rect(c, k*(.19 + stride*.115)-.137, -.235-lift, .275, .235, .085, "#091026");
      rect(c, k*(.19 + stride*.115)-.12, -.214-lift, .235, .14, .07, ink);
    }
    c.translate(0, p.grounded ? -.039*Math.abs(stride) - .02*Math.cos(4*t) : -.066);
    c.rotate(p.vx*p.facing*.02);
    // Backpack, suit, insignia and mitts.
    rect(c, -.442, -.655, .26, .415, .092, "#0b1830");
    rect(c, -.391, -.594, .115, .23, .04, shadow);
    rect(c, -.311, -.73, .63, .59, .175, "#0a1630");
    rect(c, -.25, -.642, .514, .45, .107, shadow);
    rect(c, -.25, -.66, .514, .373, .112, ink);
    symbol(.048, -.37, .101, p.id, "#19203b");
    disc(c, .34, -.352 + stride*.128, .146, "#0a132d");
    disc(c, .356, -.37 + stride*.128, .09, "#f9fbff");
    // Antenna and visor silhouette stay distinct even in gray scale.
    rect(c, -.114, -1.26, .071, .27, .03, "#132045");
    disc(c, -.084, -1.26, .09, "#101b38");
    disc(c, -.084, -1.267, .062, ink);
    const radius = p.id ? .34 : .18;
    rect(c, -.465, -1.17, .946, .726, radius, "#0a142b");
    rect(c, -.415, -1.117, .844, .605, radius, shadow);
    rect(c, -.408, -1.115, .843, .523, radius, ink);
    rect(c, -.305, -1.059, .346, .078, .036, "#fffee8b8");
    rect(c, -.245, -.99, .665, .398, .17, "#102141");
    rect(c, -.192, -.958, .546, .132, .074, "#204969");
    const blinking = (t + p.id*1.94) % 4.8 > 4.66;
    for (const x of [-.061,.237]) rect(c, x, -.836, .076, blinking ? .029 : .159, .045, "#f1ffff");
    c.restore();
  }
  function drawPads() {
    if (!a.playing || !touch) return;
    const { pads, radius } = padLayout;
    for (const b of pads) {
      const ink = colors[duo ? b.id : active];
      const pressed = [...fingers.values()].some(f => (f.id === b.id || !duo) &&
        (b.jump ? f.jump : b.move && f.move === b.move));
      c.save();
      c.translate(b.x, b.y);
      c.scale(radius, radius);
      rect(c, -1, -1, 2, 2, .58, pressed ? ink : "#111a34da");
      c.strokeStyle = ink + "c9"; c.lineWidth = .073; c.stroke();
      c.lineWidth = .137; c.lineCap = "round"; c.lineJoin = "round";
      c.strokeStyle = pressed ? "#141d35" : ink;
      if (b.swap) {
        for (const sign of [-1, 1]) {
          c.save(); c.scale(sign, sign);
          c.strokeStyle = colors[+(sign > 0)];
          c.beginPath(); c.moveTo(-.52,-.223); c.lineTo(.51,-.223); c.lineTo(.233,-.507); c.stroke(); c.restore();
        }
      } else {
        c.rotate(b.jump ? -Math.PI/2 : b.move < 0 ? Math.PI : 0);
        c.beginPath(); c.moveTo(-.466,0); c.lineTo(.463,0);
        c.moveTo(.05,-.413); c.lineTo(.463,0); c.lineTo(.05,.413); c.stroke();
      }
      c.restore();
    }
  }
  function draw(now) {
    const t = a.reduceMotion ? 0 : now;
    c.drawImage(sky, 0, 0, a.w, a.h);
    if (sky && !a.reduceMotion) {
      for (let i = 0; i < 24; i++) {
        const y = base - (.52 + (i*193 % 123)/18 + .13 * Math.sin(i+t)) * scale;
        const x = (i * 97 + t*(5 + (i % 4)*3)) % a.w;
        disc(c, x, y, 1.25, i % 3 ? "#fffda975" : "#e4ffffc4");
      }
    }
    for (const item of world.map.platforms) platform(item, t);
    drawMarkers(t);
    robot(world.pilots[1 - active], t);
    robot(world.pilots[active], t);
    for (const dot of particles) disc(c, sx(dot.x), sy(dot.y), scale * dot.life * .138, dot.ink);
    if (a.playing) {
      const { space, side } = padLayout;
      const topSpace = sy(Math.max(...world.map.platforms.map(p => p[2]))+1.85);
      const text = intro && topSpace > 37 ? mapTitle() : "";
      if (text) {
        const font = clamp(a.w / 44, 12, 17);
        c.globalAlpha = Math.min(1, intro);
        label(text, a.w / 2, Math.min(topSpace*.46, 36), font, "#fff7d7");
        c.globalAlpha = 1;
      }
      const free = space - base;
      const description = world.collected.every(Boolean) ? "Park on both matching beacons" :
        (!duo && world.pilots[active].docked && idle > 1) ? (touch ? "Tap ⇄ to swap robots" : "Press E to swap robots") : "";
      if (!side && free > 44 && description) {
        label(description, a.w/2, base + free*.61, clamp(a.w/43, 12, 17), "#fcf8df");
      }
      if (!touch && free > 73 && !description && (intro || idle > 4)) {
        label(duo ? "Sol   A W D     ·     Luna   ← ↑ →" : "← →   Move      Space   Jump      E   Swap      H   Hint",
          a.w/2, base + free*.65, clamp(a.w/58, 11, 16), "#dbe5ff");
      }
      if (touch && !side && free > 72 && !description) {
        label(duo ? "Play together" : names[active] + "   ·   Tap ⇄ to swap", a.w/2,
          base + free*.56, 14, duo ? "#e0eaff" : colors[active]);
      }
      drawPads();
    }
  }
  a.run({
    menu, start: () => start(), update, draw, key, down, move, clear, resize: layout,
    up(point) { fingers.delete(point.id); },
    pause() { hint.disabled = true; },
    canPause() { return !world.won; },
    resume() { hint.disabled = false; },
    get help() { return instructions(); }
  });
})();
