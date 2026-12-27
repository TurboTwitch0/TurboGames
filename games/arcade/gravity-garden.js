// Gravity Garden. The same fixed physics step draws the dotted forecast
// and flies the real shot. World units are independent of screen pixels.
(() => {
  "use strict";
  const TAU = 2 * Math.PI;
  const G = 16000, dt = 1 / 120, limit = 20;
  const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const radius = mass => mass >= 40 ? 28 * Math.cbrt(mass / 112) : 5 + 4.2 * Math.cbrt(mass);
  const body = (x, y, m, color = 0, vx = 0, vy = 0) => ({ x, y, m, color, vx, vy });
  const clone = world => world.map(({ x, y, m, color, vx, vy }) => body(x, y, m, color, vx, vy));

  // Kick-drift-kick leapfrog. Each pair adds equal and opposite impulses.
  function kick(world, time) {
    for (let i = 0; i < world.length; i++) {
      const a = world[i];
      for (let j = i + 1; j < world.length; j++) {
        const b = world[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const r2 = dx * dx + dy * dy + 16;
        const f = time * G / (r2 * Math.sqrt(r2));
        a.vx += dx * f * b.m;
        a.vy += dy * f * b.m;
        b.vx -= dx * f * a.m;
        b.vy -= dy * f * a.m;
      }
    }
  }
  function evolve(world, time, collide) {
    kick(world, time / 2);
    for (const p of world) { p.x += time * p.vx; p.y += time * p.vy; }
    for (let i = world.length - 1; i >= 0; i--) {
      const a = world[i];
      if (Math.hypot(a.x, a.y) > 1650) {
        world.splice(i, 1);
        continue;
      }
      for (let j = 0; j < i; j++) {
        const b = world[j];
        if (distance(a, b) > radius(a.m) + radius(b.m)) continue;
        for (const key of ["x", "y", "vx", "vy"]) b[key] = (a[key] * a.m + b[key] * b.m) / (a.m + b.m);
        if (a.m > b.m) b.color = a.color;
        b.m += a.m;
        world.splice(i, 1);
        collide?.(b);
        break;
      }
    }
    kick(world, time / 2);
  }
  function orbit(world, p) {
    const pin = world.reduce((best, q) => {
      const force = q.m / Math.max(1, distance(p, q) ** 2);
      return force > best.force ? { force, q } : best;
    }, { force: 0 }).q;
    if (!pin) return;
    const d = Math.max(12, distance(p, pin));
    const speed = Math.sqrt(G * (pin.m + p.m) / d);
    p.vx = pin.vx + (p.y - pin.y) * speed / d;
    p.vy = pin.vy - (p.x - pin.x) * speed / d;
  }
  function balance(world) {
    const mass = world.reduce((m, p) => m + p.m, 0);
    if (mass) for (const k of ["vx", "vy"]) {
      const offset = world.reduce((v, p) => v + p.m * p[k], 0) / mass;
      for (const p of world) p[k] -= offset;
    }
    return world;
  }
  function system(which) {
    if (which === 2) return [];
    if (which === 1) {
      const v = Math.sqrt(G * 64 / 360);
      return [body(-90, 0, 64, 1, 0, v), body(90, 0, 64, 3, 0, -v)];
    }
    const world = [body(0, 0, 112)];
    for (const [x, y, m, color] of [[63, -64, .32, 1], [-130, -65, 1, 2], [111, 168, 1.8, 3], [-170, 202, .18, 4]]) {
      const p = body(x, y, m, color);
      orbit(world, p);
      world.push(p);
    }
    return balance(world);
  }

  // Each flight is a test particle in a static field. Beacons may be hit
  // in any order. Substeps are smaller than the tiniest target.
  function mission(name, from, suns, beacons, angle = 0, power = 100) {
    return {
      name, from: body(...from, 0), suns: suns.map(([x, y, mass], i) => body(x, y, mass, i)),
      beacons: beacons.map(([x, y]) => ({ x, y })), angle, power
    };
  }
  function launch(route, angle, speed) {
    const radians = angle * Math.PI / 180;
    return { ...route.from, vx: Math.cos(radians) * speed, vy: Math.sin(radians) * speed, time: 0, found: 0 };
  }
  function pull(route, p) {
    for (const star of route.suns) {
      const dx = star.x - p.x, dy = star.y - p.y;
      const r2 = dx * dx + dy * dy + 16;
      const f = dt * G * star.m / (2 * r2 * Math.sqrt(r2));
      p.vx += dx * f;
      p.vy += dy * f;
    }
  }
  function advance(route, p) {
    pull(route, p);
    p.x += dt * p.vx;
    p.y += dt * p.vy;
    pull(route, p);
    p.time += dt;
    if (route.suns.some(s => distance(s, p) < radius(s.m) + 5)) return "Impact";
    for (let i = 0; i < route.beacons.length; i++) {
      if (distance(p, route.beacons[i]) <= 19) p.found |= 1 << i;
    }
    if (p.found === (1 << route.beacons.length) - 1) return "Complete";
    if (Math.max(Math.abs(p.x), Math.abs(p.y)) > 330) return "Out of range";
    if (p.time >= 13) return "Time up";
    return "";
  }
  const routes = [
    mission("First light", [-230, 60], [[0, 169, 44]], [[-50, 11], [137, -8], [227, -10]], -18, 150),
    mission("Half moon", [-175, 0], [[0, 0, 110]], [[-135, -111], [26, -172], [161, -64]], -79, 100),
    mission("Sunrise", [0, 230], [[0, 0, 90]], [[119, 126], [127, -67], [-26, -179]], -22, 89),
    mission("Close pass", [-247, 20], [[20, 0, 129]], [[-181, 113], [35, 154], [159, 14], [60, -205]], 80, 83),
    mission("Crosswind", [-180, -190], [[100, 50, 100]], [[-89, -66], [69, 80], [254, -63]], 45, 130),
    mission("Twin suns", [-255, 0], [[0, 130, 64], [0, -130, 64]], [[-110, 11], [82, 37], [227, 91]], 0, 110),
    mission("Pendulum", [245, 150], [[30, 0, 96], [-160, 0, 40]], [[217, 20], [-9, -122], [-141, 106], [5, 196]], -105, 100),
    mission("Over the top", [-220, 112], [[-74, 0, 90], [165, -30, 45]], [[-82, 172], [140, 84], [125, -104], [-61, -125]], 58, 98),
    mission("Drift", [0, -256], [[-98, -45, 68], [115, 25, 110]], [[121, -192], [158, 89], [-60, 103], [-158, -147]], 20, 80),
    mission("Sunflower", [235, 80], [[0, 0, 98], [-112, -172, 42], [108, 214, 44]], [[3, 222], [-137, 76], [-165, -25], [-49, -205], [135, -122]], 125, 113),
    mission("Pinball", [-228, -212], [[-91, -71, 64], [201, -65, 72], [20, 140, 95]], [[-251, -51], [-94, 185], [211, 50], [87, -138], [-29, -133]], 95, 100),
    mission("Aurora", [-208, 144], [[-153, -12, 55], [64, -121, 101], [75, 98, 54]], [[-250, -23], [-35, -206], [162, -76], [80, 144], [-130, 94]], -112, 91)
  ];

  if (typeof module === "object" && module.exports) {
    module.exports = { G, dt, body, radius, evolve, orbit, balance, clone, system, routes, launch, advance };
    return;
  }
  const g = createArcade("gravity-garden", "Gravity Garden");
  const ctx = g.ctx;
  const guide = document.createElement("button");
  guide.className = "icon";
  guide.id = "guide";
  guide.textContent = "?";
  guide.setAttribute("aria-label", "Help and hints");
  document.getElementById("audio").before(guide);
  guide.addEventListener("click", help);

  const presets = ["Solar garden", "Twin stars", "Empty sky"];
  const tools = [["Planet", 1], ["Comet", .16], ["Giant", 6], ["Star", 66], ["Erase", 0]];
  const solutions = [[-18, 150], [-90, 100], [-22, 79], [70, 76], [55, 119], [5, 104],
    [-90, 84], [42, 104], [12, 92], [104, 124], [114, 108], [-126, 112]];
  const gardenHelp = "Tap to add a planet in orbit. Drag to give it a push. Tap the planet button to change tools. Use the arrows and Enter on a keyboard.";
  const flightHelp = "Light every diamond in one flight. Drag to set direction and speed, or use the arrows for fine control. Press Launch or Space.";
  const saved = g.read("flights", []);
  const records = routes.map((_, i) => Number.isFinite(saved?.[i]) && saved[i] > 0 ? saved[i] : 0);
  const medals = () => records.filter(Boolean).length;
  const colorSet = ["#ffe283", "#ff9967", "#66e6ff", "#bd98ff", "#7cf7b4", "#ff8fb9"];
  const modes = [1, 2, 4, 0, .25];
  let world = [], mode = "home", speed = 0, tool = 0, preset = 0, zoom = 1;
  let history = [], trails = new Map(), particles = [], gesture, focus, buttons = [];
  let route, stage, craft, angle, power, attempts, prediction = [], future = 0;
  let delay = 0, elapsed = 0, sinceSave = 0, held = 0, repeat = 0, flash = "", flashLeft = 0;
  const screen = { x: 0, y: 0, k: 1 };
  const degrees = a => ((Math.round(a) % 360) + 360) % 360;
  function validSystem(v) {
    return v && Array.isArray(v.world) && v.world.length <= limit &&
      v.world.every(p => p && [p.x, p.y, p.vx, p.vy].every(n => Number.isFinite(n) && Math.abs(n) <= 5000) &&
        p.m > 0 && p.m < 100000 && Number.isFinite(p.m) && Number.isInteger(p.color) && colorSet[p.color]);
  }
  function snapshot() {
    return { world: clone(world), preset, speed, zoom, tool };
  }
  function restore(state) {
    world = clone(state.world);
    preset = presets[state.preset] ? state.preset : 0;
    tool = tools[state.tool] ? state.tool : 0;
    zoom = [1, .6, 1.5].includes(state.zoom) ? state.zoom : 1;
    speed = Number.isInteger(state.speed) && modes[state.speed] !== undefined ? state.speed : 0;
    trails.clear();
    particles.length = 0;
    layout();
  }
  function writeSystem() {
    if (mode === "garden") g.save("system", snapshot());
    sinceSave = 0;
  }
  window.addEventListener("pagehide", writeSystem);
  function remember() {
    if (history.length >= 20) history.shift();
    history.push(snapshot());
  }
  function undo() {
    if (!history.length) return;
    restore(history.pop());
    g.tone(325, .12, "sine", .05, 220);
    feedback("Last edit undone");
    gardenTools();
    writeSystem();
  }
  function feedback(text, seconds = 2.5) {
    flash = text;
    flashLeft = seconds;
    g.announce(text);
  }
  function resetScreen(next) {
    mode = next;
    delay = elapsed = flashLeft = sinceSave = held = repeat = 0;
    trails.clear();
    particles = [];
    guide.hidden = false;
    clear();
    layout();
  }
  function menu() {
    writeSystem();
    resetScreen("home");
    guide.hidden = true;
    world = system(0);
    g.stats("Gravity Garden", "", medals() + " / 12");
    const savedGarden = validSystem(g.read("system"));
    g.show("Gravity Garden", "Orbital playground", "Bend a comet's path around the suns or build your own planetary system.", [
      [medals() ? "Continue" : "Fly missions", () => startFlight(Math.max(0, records.indexOf(0))), "primary mission"],
      [savedGarden ? "My garden" : "Sandbox", () => garden(), "garden"],
      ["Mission map", map, "wide"]
    ]);
  }
  function map() {
    writeSystem();
    guide.hidden = true;
    const next = records.indexOf(0);
    g.show("Mission map", medals() + " of 12 cleared", "Choose a route. Collect every light in one launch.",
      [...routes.map((r, i) => [String(i + 1).padStart(2, "0") + (records[i] ? " ✓" : ""), () => startFlight(i),
        "sector " + (records[i] ? "done" : i === next ? "primary" : "")]), ["Back", menu, "back"]]);
  }
  function garden(which) {
    const previous = g.read("system");
    resetScreen("garden");
    if (which === undefined && validSystem(previous)) {
      history = [];
      restore(previous);
      feedback("Garden restored");
    } else {
      if (which === undefined) history = [];
      else if (validSystem(previous)) remember();
      preset = which ?? 0;
      world = system(preset);
      speed = tool = 0;
      zoom = 1;
      layout();
      feedback(preset === 2 ? "Tap to plant your first star" : "Tap for orbit  ·  Drag for velocity", 6);
    }
    gardenTools();
    g.play();
    writeSystem();
  }
  function help() {
    if (!g.playing) return;
    guide.hidden = true;
    const resume = () => g.play();
    if (mode === "garden") {
      writeSystem();
      g.show("Garden tools", "Sandbox • auto-saved", gardenHelp, [
        ["Resume", resume], ["New system", () => {
          g.show("New system", "Choose a starting sky", "Your current system will be replaced. Use Undo to bring it back.",
            [...presets.map((name, i) => [name, () => garden(i)]), ["Cancel", resume]]);
        }], ["Menu", menu]
      ]);
    } else {
      const [a, v] = solutions[stage];
      g.show(route.name, "Mission " + (stage + 1), flightHelp, [
        ["Resume", resume], ["Hint", () => g.show("Flight plan", route.name,
          "One route works at " + degrees(a) + "° with power " + v + ". Try setting the angle and adjusting the power to light every diamond.", [
            ["Set angle", () => { craft = null; angle = a; plan(); flightTools(); resume(); }],
            ["Back", resume]
          ])], ["Mission map", map]
      ]);
    }
  }
  function gardenTools() {
    buttons = g.controls([
      [tools[tool][0], changeTool],
      [modes[speed] ? modes[speed] + "×" : "Frozen", cycle],
      ["Undo", undo], [zoom === .6 ? "Far" : zoom === 1 ? "Zoom" : "Near", magnify],
      ["More", help]
    ]);
    buttons[0].className = "main";
    buttons[0].title = "Switch body type (T)";
    buttons[1].title = "Change speed or freeze (Space)";
    buttons[2].disabled = !history.length;
    buttons[3].title = "Change zoom (Z)";
    gardenStats();
  }
  function gardenStats() {
    g.stats("Garden", world.length + " / " + limit, modes[speed] ? modes[speed] + "×" : "Frozen");
  }
  function changeTool() {
    tool = (tool + 1) % tools.length;
    gardenTools();
    feedback(tool === 4 ? "Tap a body to remove it" : tools[tool][0] + " selected");
  }
  function cycle() {
    speed = (speed + 1) % modes.length;
    gardenTools();
    feedback(modes[speed] ? "Time  " + modes[speed] + "×" : "Frozen  ·  Add bodies or change speed");
    writeSystem();
  }
  function magnify() {
    zoom = zoom === 1 ? .6 : zoom === .6 ? 1.5 : 1;
    layout();
    gardenTools();
    feedback(Math.round(zoom * 100) + "% view");
  }
  function position(p) {
    return { x: (p.x - screen.x) / screen.k, y: (p.y - screen.y) / screen.k };
  }
  function newBody(point, end) {
    const m = world.length ? tools[tool][1] : 112;
    const p = body(point.x, point.y, m, world.length % 5 + 1);
    if (end && distance(point, end) > 7 / screen.k) {
      const scale = Math.min(1.45, 280 / distance(point, end));
      p.vx = (end.x - p.x) * scale;
      p.vy = (end.y - p.y) * scale;
    } else orbit(world, p);
    return p;
  }
  function create(point, end) {
    if (tool === 4) {
      const nearest = world.filter(p => distance(p, point) <= radius(p.m) + 17 / screen.k)
        .sort((a, b) => distance(a, point) - distance(b, point))[0];
      if (!nearest) return feedback("Tap a planet or star to erase it");
      remember();
      burst(nearest, colorSet[nearest.color]);
      world.splice(world.indexOf(nearest), 1);
      trails.delete(nearest);
      g.tone(290, .16, "triangle", .08, 130);
      feedback(world.length ? "Removed" : "Empty sky  ·  Choose a tool to start");
    } else {
      if (world.length >= limit) return feedback("Full sky  ·  Erase a body to add another");
      const p = newBody(point, end);
      if (world.some(b => distance(b, p) < radius(b.m) + radius(p.m) + 1)) return feedback("Start farther from a planet");
      remember();
      world.push(p);
      burst(p, colorSet[p.color]);
      g.tone(320 + p.color * 61, .17, "sine", .1, 665);
      flashLeft = 0;
    }
    balance(world);
    gardenTools();
    writeSystem();
  }
  function startFlight(i) {
    stage = i;
    route = routes[i];
    resetScreen("flight");
    craft = null;
    attempts = 0;
    angle = route.angle;
    power = route.power;
    plan();
    flightTools();
    g.play();
    feedback(stage === 0 ? "Launch to follow the dots" : "Drag to aim  ·  Reach every light", 5);
  }
  function plan() {
    angle = degrees(angle);
    power = clamp(Math.round(power), 20, 195);
    const p = launch(route, angle, power);
    prediction = [];
    for (let i = 0; i < 13 / dt; i++) {
      const result = advance(route, p);
      if (i % 5 === 0 || result) prediction.push([p.x, p.y]);
      if (result) break;
    }
    future = p.found;
    flightStats();
  }
  const count = bits => route.beacons.reduce((n, _, i) => n + ((bits >> i) & 1), 0);
  function flightStats() {
    g.stats("M" + (stage + 1), craft ? craft.time.toFixed(1) + " s" : angle + "°  ·  P" + power,
      count(craft ? craft.found : future) + " / " + route.beacons.length);
  }
  function adjust(turn, thrust) {
    if (craft) return;
    angle += turn;
    power += thrust;
    flashLeft = 0;
    plan();
  }
  function flightTools() {
    if (craft) {
      buttons = g.controls([["Recall", recall], ["Mission map", map]]);
      return;
    }
    buttons = g.controls([["−1°", () => adjust(-1, 0)], ["+1°", () => adjust(1, 0)],
      ["Launch", fire], ["P−", () => adjust(0, -1)], ["P+", () => adjust(0, 1)]]);
    const labels = ["Turn left one degree", "Turn right one degree", "Launch", "Reduce power", "Increase power"];
    buttons.forEach((b, i) => {
      b.className = i < 2 ? "angle" : i === 2 ? "main" : "power";
      b.title = labels[i];
      b.setAttribute("aria-label", labels[i]);
    });
    flightStats();
  }
  function fire() {
    if (craft) return;
    flashLeft = 0;
    delay = 0;
    attempts++;
    craft = launch(route, angle, power);
    trails.clear();
    flightTools();
    g.tone(320, .32, "triangle", .075, 1080);
  }
  function recall() {
    craft = null;
    trails.clear();
    flightTools();
    feedback("Aim again", 1);
  }
  function fly() {
    const before = craft.found;
    const result = advance(route, craft);
    if (before !== craft.found) {
      burst(craft, "#ffdd9d");
      g.tone([0, 400, 500, 600, 750, 900][count(craft.found)], .2);
    }
    if (!result) return;
    if (result !== "Complete") {
      burst(craft, "#ff908a");
      g.tone(235, .23, "triangle", .04, 82);
      const score = count(craft.found);
      recall();
      feedback(result + "  ·  " + score + " lights");
      return;
    }
    records[stage] = Math.min(records[stage] || Infinity, craft.time);
    g.save("flights", records);
    guide.hidden = true;
    flightStats();
    [620, 760, 930, 1240].forEach((n, i) => g.tone(n, .25, "sine", .06, n, i / 12));
    const next = records.indexOf(0);
    const last = stage === routes.length - 1;
    g.show(medals() === routes.length ? "All 12 cleared!" : "Route clear", route.name,
      craft.time.toFixed(2) + " s  ·  " + attempts + (attempts === 1 ? " launch" : " launches") +
      "  ·  Best " + records[stage].toFixed(2) + " s", [
        last && next < 0 ? ["Try sandbox", () => garden()] :
          ["Next mission", () => startFlight(last ? next : stage + 1)],
        ["Again", () => startFlight(stage)], ["Map", map], ["Menu", menu]
      ], "won");
  }

  function down(p) {
    if (gesture || (mode === "flight" && craft)) return;
    const anchor = position(p);
    focus = null;
    gesture = { id: p.id, start: anchor, end: anchor, angle, power };
    move(p);
  }
  function move(p) {
    if (!gesture || p.id !== gesture.id) return;
    gesture.end = position(p);
    gesture.points = null;
    if (mode === "flight") {
      const x = gesture.end.x - gesture.start.x, y = gesture.end.y - gesture.start.y;
      const length = Math.hypot(x, y);
      if (length * screen.k < 4) return;
      angle = Math.atan2(y, x) * 180 / Math.PI;
      power = length * .95;
      flashLeft = 0;
      plan();
    }
  }
  function up(p, cancel) {
    if (!gesture || p.id !== gesture.id) return;
    if (cancel) return clear();
    move(p);
    if (mode === "garden") create(gesture.start, gesture.end);
    gesture = null;
  }
  function clear() {
    if (mode === "flight" && gesture) {
      angle = gesture.angle;
      power = gesture.power;
      plan();
    }
    gesture = focus = null;
    held = repeat = 0;
  }
  function key(code) {
    if (code === "KeyH") return help();
    if (gesture) return;
    if (mode === "flight") {
      if (code === "Space" || code === "Enter") return craft ? recall() : fire();
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[code];
      if (move) { held = repeat = 0; adjust(...move); }
    } else {
      if (code === "Space") cycle();
      if (code === "KeyZ") magnify();
      if (code === "KeyU") undo();
      if (code === "KeyT") changeTool();
      if (code === "Enter" || code.startsWith("Arrow")) {
        focus ||= { x: 0, y: -200 };
        if (code === "Enter") create(focus);
      }
    }
  }
  function burst(p, color) {
    if (g.reduceMotion || g.particleRate <= 0) return;
    const total = Math.round(14 * g.particleRate);
    for (let i = 0; i < total; i++) {
      const t = i * TAU / total, v = 20 + Math.random() * 72;
      particles.push({ x: p.x, y: p.y, vx: Math.cos(t) * v, vy: Math.sin(t) * v, color, life: .6 });
    }
  }
  function track(p) {
    if (!trails.has(p)) trails.set(p, []);
    const trail = trails.get(p);
    trail.push([p.x, p.y]);
    if (trail.length > 180) trail.shift();
  }
  function update(time) {
    flashLeft -= time;
    for (const p of particles) { p.x += p.vx * time; p.y += p.vy * time; p.life -= time; }
    if (particles.length) particles = particles.filter(p => p.life > 0);
    const horizontal = +g.keys.has("ArrowRight") - g.keys.has("ArrowLeft");
    const vertical = +g.keys.has("ArrowDown") - g.keys.has("ArrowUp");
    if (mode === "flight") {
      if (!craft) {
        if (gesture || !(horizontal || vertical)) held = repeat = 0;
        else if ((held += time) > .35 && (repeat -= time) <= 0) {
          adjust(horizontal, -vertical);
          repeat = .055;
        }
        return;
      }
      for (delay += time; delay >= dt && craft && g.playing; delay -= dt) {
        fly();
        if (craft && ++elapsed % 4 === 0) track(craft);
      }
      if (craft && g.playing) flightStats();
      return;
    }
    if (focus) {
      const r = 295 / zoom;
      focus.x = clamp(focus.x + time * horizontal * 192 / zoom, -r, r);
      focus.y = clamp(focus.y + time * vertical * 192 / zoom, -r, r);
    }
    if (gesture) return;
    for (delay += time * modes[speed]; delay >= dt; delay -= dt) {
      const n = world.length;
      evolve(world, dt, p => {
        burst(p, colorSet[p.color]);
        g.tone(180, .36, "sine", .08, 54);
        feedback("Collision  ·  Bodies merged", 1.4);
      });
      if (n !== world.length) {
        for (const p of trails.keys()) if (!world.includes(p)) trails.delete(p);
        gardenStats();
        if (!world.length) feedback("Tap anywhere to plant a new star");
      }
      if (++elapsed % 6 === 0) world.forEach(track);
    }
    if ((sinceSave += time) > 2 && modes[speed]) writeSystem();
  }

  // Coordinates and decoration are recomputed only when the viewport changes.
  const sky = document.createElement("canvas");
  sky.width = 0;
  function layout() {
    const side = mode !== "home" && matchMedia("(max-height: 340px) and (min-aspect-ratio: 17/10)").matches;
    const available = g.w - (side ? Math.min(.21 * g.w, 130) + .04 * g.w : 0);
    screen.middle = available / 2;
    const footer = mode === "home" ? 0 : side ? 10 : 63;
    const top = mode === "home" ? 0 : side ? 25 : 42;
    screen.x = screen.middle;
    screen.y = (g.h + top - footer) / 2;
    screen.k = Math.max(.13, Math.min(g.w - 12, g.h - top - footer) / 650) *
      (mode === "garden" ? zoom : mode === "home" ? 1.62 : 1);
    if (mode === "flight") {
      // Fit each course to the space beside the touch controls. Keep the
      // view still while aiming, even when a new arc would leave the board.
      const extent = [route.from, ...route.suns, ...route.beacons];
      const xs = extent.map(p => p.x), ys = extent.map(p => p.y);
      const left = Math.min(...xs), right = Math.max(...xs);
      const low = Math.min(...ys), high = Math.max(...ys);
      screen.k = Math.min((available - 10) / (right - left + 124), (g.h - top - footer) / (high - low + 124));
      screen.x -= (left + right) / 2 * screen.k;
      screen.y -= (low + high) / 2 * screen.k;
    }
    if (sky.width === g.w && sky.height === g.h) return;
    sky.width = g.w;
    sky.height = g.h;
    const c = sky.getContext("2d");
    const gradient = c.createLinearGradient(0, 0, g.w * .38, g.h);
    gradient.addColorStop(0, "#0e2341");
    gradient.addColorStop(.55, "#080d24");
    gradient.addColorStop(1, "#241942");
    c.fillStyle = gradient;
    c.fillRect(0, 0, g.w, g.h);
    let seed = 351;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < Math.min(830, 90 + g.w * g.h / 1500); i++) {
      const x = random() * g.w, y = random() * g.h, s = random() * 1.4 + .4;
      c.fillStyle = i % 4 ? "#e2f9ff" : "#b39aff";
      c.globalAlpha = random() * .68 + .16;
      c.fillRect(x, y, s, s);
      if (i % 29 === 0) {
        c.fillRect(x - 2.5, y, 6, 1);
        c.fillRect(x, y - 2.5, 1, 6);
      }
    }
  }
  function disk(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function ring(x, y, r, color, stroke = 1.5) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.lineWidth = stroke / screen.k;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  function halo(r, color) {
    const bloom = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    bloom.addColorStop(0, color + "a0");
    bloom.addColorStop(.4, color + "46");
    bloom.addColorStop(1, color + "00");
    disk(0, 0, r, bloom);
  }
  function planet(p, time) {
    const size = radius(p.m);
    const star = p.m >= 40;
    const r = Math.max(size, (star ? 10 : 3.5) / screen.k);
    const tone = star ? (p.color === 3 ? "#86ddff" : p.color === 1 ? "#ff9a71" : "#ffbf58") : colorSet[p.color];
    ctx.save();
    ctx.translate(p.x, p.y);
    if (star) {
      halo(r * 4.8, tone);
      ctx.save();
      ctx.rotate(g.reduceMotion ? .2 : time * .08);
      for (let i = 0; i < 24; i++) {
        ctx.rotate(TAU / 24);
        ctx.fillStyle = tone + "b0";
        ctx.fillRect(r * 1.09, -.58, r * (i % 3 ? .09 : .29), 1.16);
      }
      ctx.restore();
      ring(0, 0, 1.06 * r, tone + "ba", 1.2);
    } else if (p.m > 1.5) {
      ctx.rotate(-.37);
      ctx.strokeStyle = tone + "96";
      ctx.lineWidth = .2 * r;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.73, r * .44, 0, 0, TAU);
      ctx.stroke();
    }
    const glow = ctx.createRadialGradient(-r * .38, -r * .46, 0, 0, 0, r);
    glow.addColorStop(0, "#fffde8");
    glow.addColorStop(.53, star ? "#ffeda5" : tone);
    glow.addColorStop(1, star ? tone : "#36486f");
    disk(0, 0, r, glow);
    if (!star) {
      ring(0, 0, r, tone + "de", .95);
      if (p.m > 1.5) {
        ctx.strokeStyle = "#fff4dcbb";
        ctx.lineWidth = .18 * r;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.73, r * .44, 0, 0, Math.PI);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function drawTrail(trail, color) {
    if (!trail || trail.length < 2) return;
    ctx.lineWidth = 1.8 / screen.k;
    ctx.lineCap = "round";
    for (let n = 0; n < 6; n++) {
      const start = Math.floor((trail.length - 1) * n / 6);
      const end = Math.floor((trail.length - 1) * (n + 1) / 6);
      ctx.strokeStyle = color + ["17", "28", "42", "62", "8a", "d0"][n];
      ctx.beginPath();
      ctx.moveTo(...trail[start]);
      for (let i = start + 1; i <= end; i++) ctx.lineTo(...trail[i]);
      ctx.stroke();
    }
  }
  function dots(points, color) {
    let last;
    const r = 1.55 / screen.k;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const p of points) {
      if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < r * 4.5) continue;
      ctx.moveTo(p[0] + r, p[1]);
      ctx.arc(p[0], p[1], r, 0, TAU);
      last = p;
    }
    ctx.fill();
  }
  function previewOrbit() {
    const p = gesture ? newBody(gesture.start, gesture.end) : newBody(focus);
    const test = clone(world);
    const points = [];
    test.push(p);
    balance(test);
    for (let i = 0; i < 160; i++) {
      evolve(test, dt * 4);
      if (!test.includes(p)) break;
      points.push([p.x, p.y]);
    }
    return points;
  }
  function drawGarden(time) {
    if (mode === "home") {
      for (const r of [90, 145, 202, 265]) ring(0, 0, r, "#cafcff24", 1);
    }
    for (const p of world) drawTrail(trails.get(p), colorSet[p.color]);
    for (const p of world) planet(p, time);
    const cursor = gesture?.start ?? focus;
    if (!cursor) return;
    const color = tool === 4 ? "#ffad91" : "#8cffe8";
    if (tool !== 4 && world.length < limit) {
      if (gesture) gesture.points ||= previewOrbit();
      dots(gesture ? gesture.points : previewOrbit(), color);
    }
    ring(cursor.x, cursor.y, 14 / screen.k, color);
    if (gesture) {
      ctx.beginPath();
      ctx.moveTo(cursor.x, cursor.y);
      ctx.lineTo(gesture.end.x, gesture.end.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 / screen.k;
      ctx.stroke();
      disk(gesture.end.x, gesture.end.y, 3 / screen.k, color);
    }
  }
  function drawFlight(time) {
    for (const s of route.suns) {
      ring(s.x, s.y, radius(s.m) + 12, "#ff9c7f54");
      planet(s, time);
    }
    if (!craft) dots(prediction, "#99dfffad");
    else drawTrail(trails.get(craft), "#8affea");
    route.beacons.forEach((p, i) => {
      const bit = 1 << i;
      const acquired = craft && craft.found & bit;
      const aligned = !craft && future & bit;
      const color = acquired || aligned ? "#93ffcc" : "#ffce73";
      const r = Math.max(13, 6 / screen.k);
      ctx.save();
      ctx.translate(p.x, p.y);
      halo(r * 2.6, color);
      ring(0, 0, r * 1.5, color + "93", 1);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = acquired || aligned ? color : "#161d38";
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 / screen.k;
      ctx.fillRect(-r * .58, -r * .58, r * 1.16, r * 1.16);
      ctx.strokeRect(-r * .58, -r * .58, r * 1.16, r * 1.16);
      if (aligned || acquired) disk(0, 0, r * .27, "#16465a");
      ctx.restore();
    });
    ring(route.from.x, route.from.y, 25, "#75fffa80", 1);
    const p = craft || route.from;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(craft ? Math.atan2(p.vy, p.vx) : angle * Math.PI / 180);
    ctx.scale(Math.max(1, 8 / screen.k / 14), Math.max(1, 8 / screen.k / 14));
    halo(32, "#7cfdff");
    if (craft) {
      ctx.fillStyle = "#ffd061";
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.lineTo(-22, 0);
      ctx.lineTo(-6, 4);
      ctx.fill();
    }
    ctx.fillStyle = "#eaffff";
    ctx.strokeStyle = "#041835";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(17, 0);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-12, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    disk(0, 0, 3.4, "#056075");
    ctx.restore();
  }
  function label(text, y, color) {
    ctx.font = "700 " + Math.min(16, Math.max(11, g.w / 28)) + "px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#080d23d9";
    ctx.strokeText(text, screen.middle, y, 2 * screen.middle - 26);
    ctx.fillStyle = color;
    ctx.fillText(text, screen.middle, y, 2 * screen.middle - 26);
  }
  function draw(time) {
    ctx.drawImage(sky, 0, 0, g.w, g.h);
    ctx.save();
    if (mode === "flight" && craft) {
      // Follow a wide detour before the comet swings back into view.
      const x = screen.x + craft.x * screen.k, y = screen.y + craft.y * screen.k;
      const bottom = screen.middle < g.w / 2 ? g.h - 20 : g.h - 74;
      ctx.translate(clamp(x, 20, screen.middle * 2 - 20) - x, clamp(y, 44, bottom) - y);
    }
    ctx.translate(screen.x, screen.y);
    ctx.scale(screen.k, screen.k);
    if (mode === "flight") drawFlight(time);
    else drawGarden(time);
    for (const s of particles) {
      ctx.globalAlpha = Math.min(1, s.life * 2);
      disk(s.x, s.y, 2.6 / screen.k, s.color);
    }
    ctx.restore();
    if (!g.playing) return;
    const y = g.h < 320 ? 15 : 24;
    if (flashLeft > 0) label(flash, y, "#e3edff");
    else if (mode === "flight") {
      const aligned = count(future) === route.beacons.length;
      label(craft ? route.name : aligned ? "All lights aligned" : "Drag to aim  ·  Turn and adjust power",
        y, aligned ? "#93ffcc" : "#e3edff");
    } else label(tool === 4 ? "Tap a body to erase it" : "Tap for orbit  ·  Drag for velocity", y, "#d1dcf7");
  }
  g.run({
    update, draw, menu, down, move, up, key, clear, resize: layout,
    start() { mode === "garden" ? garden(preset) : startFlight(stage); },
    get help() { return mode === "flight" ? flightHelp : gardenHelp; },
    pause() { guide.hidden = true; writeSystem(); },
    resume() { guide.hidden = false; },
    preview(time) { if (mode === "home") evolve(world, Math.min(time, .04) * .6); }
  });
})();
