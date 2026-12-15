(() => {
  "use strict";
  const a = createArcade("pocket-putt", "Pocket Putt");
  const c = a.ctx;
  const W = 820, H = 460, R = 11, drag = 268, maxSpeed = 720;
  const clamp = (v, low, high) => Math.max(low, Math.min(v, high));
  const length = Math.hypot;
  const tau = Math.PI * 2;
  const guide = "Drag toward your target and release to putt. A longer drag hits harder. Tap to aim, then press Putt. Use ← → for aim, ↑ ↓ for power and Space to shoot.";
  const themes = [
    { name: "Mint Coast", sea: "#0b536a", deep: "#072e42", turf: "#39b981", stripe: "#4ec98a", edge: "#16856b", rail: "#e7ffae", rock: "#157263", sky: "#3bdecb" },
    { name: "Red Mesa", sea: "#a95445", deep: "#632937", turf: "#9bc657", stripe: "#a9d45d", edge: "#4d934c", rail: "#ffdf99", rock: "#aa5630", sky: "#ffc26b" },
    { name: "Moon Bay", sea: "#322f74", deep: "#161d49", turf: "#168286", stripe: "#1e9090", edge: "#125c71", rail: "#86f7fb", rock: "#41499b", sky: "#9f94ff" }
  ];

  // Each hole has a safe route on the grass. Bank shots can beat that route.
  // Obstacles are [left, top, width, height]; rubber bumpers are [x, y, radius].
  function hole(name, par, path, walls = [], sand = [], water = [], bumpers = []) {
    const route = path.map(([x,y]) => ({ x, y }));
    return { name, par, route, tee: route[0], cup: route.at(-1), walls, sand, water, bumpers };
  }
  const holes = [
    hole("First light", 2, [[110,245],[710,205]], [], [[280,28,160,67]], [[410,348,194,88]]),
    hole("The dogleg", 2, [[96,335],[396,88],[724,312]], [[337,185,115,275]]),
    hole("Dunes", 2, [[101,88],[664,89],[695,375]], [], [[204,148,360,180]], [[12,301,140,128]], [[617,246,30]]),
    hole("The strait", 3, [[105,352],[233,106],[593,92],[718,352]], [[363,234,79,226]], [], [[270,163,275,290]], [[106,115,33],[713,118,33]]),
    hole("Pebble beach", 3, [[87,230],[292,69],[545,360],[728,220]], [], [[317,304,112,106]], [], [[262,241,78],[589,141,77],[108,58,27],[692,397,26]]),
    hole("Lighthouse", 3, [[89,351],[239,72],[560,394],[731,86]], [[254,157,52,303],[510,0,55,304]], [[347,27,77,74]], [[50,55,86,113],[670,291,103,123]]),

    hole("Cactus bend", 2, [[120,360],[161,88],[710,124]], [[269,191,293,76]], [[309,300,205,114]], [], [[630,296,46]]),
    hole("Oasis", 3, [[97,122],[187,381],[620,367],[708,110]], [], [[331,38,135,102]], [[221,90,370,208]], [[66,235,25],[751,244,23]]),
    hole("The switchback", 4, [[89,81],[87,372],[422,359],[422,85],[741,86]], [[186,0,107,278],[527,175,96,285]], [[345,172,34,93]], [[665,253,124,130]]),
    hole("Sidewinder", 3, [[91,211],[234,392],[564,72],[734,238]], [[119,62,256,61],[470,334,226,65]], [[38,323,69,80]], [], [[286,219,57],[536,224,55]]),
    hole("The canyon", 4, [[68,362],[144,85],[398,224],[652,365],[748,80]], [[235,193,54,267],[534,0,58,257]], [], [[337,0,132,147],[358,311,97,149]], [[67,98,29],[750,358,28]]),
    hole("Sun dial", 3, [[88,80],[83,356],[723,356],[725,79]], [[178,148,456,47],[178,237,456,47]], [[290,0,226,110]], [], [[138,220,25],[670,226,27]]),

    hole("Moonrise", 2, [[84,323],[415,62],[736,338]], [], [], [[245,247,330,201]], [[380,172,49],[111,101,39],[713,97,39]]),
    hole("High tide", 3, [[99,71],[283,379],[514,72],[721,371]], [[191,0,49,183],[366,307,60,153],[561,0,52,106]], [[60,296,129,120],[657,36,108,104]]),
    hole("Pinball", 3, [[89,234],[275,70],[553,388],[732,227]], [], [], [[350,0,122,81],[354,377,112,83]], [[228,251,74],[597,212,72],[389,357,40],[444,110,40]]),
    hole("The viaduct", 4, [[678,75],[109,75],[115,219],[686,219],[719,383]], [[243,132,577,45],[0,267,516,41]], [[247,336,177,81]], [[530,282,117,134]]),
    hole("Eclipse", 4, [[87,355],[344,376],[379,92],[719,94],[718,359]], [[155,0,130,284],[481,167,135,293]], [], [[11,46,88,132],[631,182,40,93]], [[319,207,25],[462,173,24]]),
    hole("Last ferry", 5, [[66,76],[90,378],[350,383],[459,74],[741,88],[747,377]], [[156,0,67,303],[603,153,55,307]], [[261,229,71,68],[477,141,54,92]], [[262,12,106,132],[455,311,80,140]], [[321,187,24],[541,273,24]])
  ];

  const best = a.read("best", []);
  const records = holes.map((_, i) => Number.isInteger(best?.[i]) && best[i] > 0 && best[i] <= 40 ? best[i] : 0);
  const sum = list => list.reduce((total, n) => total + n, 0);
  const validPoint = p => p && p.x >= R && p.x <= W-R && p.y >= R && p.y <= H-R && Number.isFinite(p.x) && Number.isFinite(p.y);
  function readRound() {
    const r = a.read("round", null);
    if (!Number.isInteger(r?.index) || !holes[r.index] || !Array.isArray(r.stops) || !r.stops.length ||
      r.stops.length >= 40 || !r.stops.every(validPoint) || !Array.isArray(r.scores) ||
      r.scores.length !== r.index % 6 || !r.scores.every(n => Number.isInteger(n) && n > 0 && n <= 40)) return null;
    return r;
  }
  let stored = readRound();
  let index = stored?.index ?? 0, level = holes[index], theme = themes[Math.floor(index / 6)];
  let ball = {...level.tee}, stops = [{...level.tee}], scores = [];
  let aim, speed, pointer, action = "ready", rest = 0, effect = null, trail = [];
  let buttons, angleHeld = 0, powerHeld = 0, picture, path, idle = 0;
  let cx, cy, zoom, rotated, playWidth, playHeight;
  function resize(w, h) {
    const side = matchMedia("(max-height:340px) and (min-aspect-ratio:17/10)").matches;
    playWidth = side ? w - Math.min(w * .27, 163) : w;
    playHeight = side ? h : h - 61;
    cx = playWidth / 2;
    cy = playHeight / 2 - 2;
    rotated = playHeight > playWidth;
    zoom = Math.max(.05, Math.min(playWidth / (rotated ? H + 74 : W + 65), playHeight / (rotated ? W + 65 : H + 74)));
    picture = null;
  }
  function point(p) {
    const x = (p.x - cx) / zoom, y = (p.y - cy) / zoom;
    return rotated ? {x:W/2 + y, y:H/2 - x} : {x:W/2 + x, y:H/2 + y};
  }
  const shot = () => ({x:ball.x, y:ball.y, dx:Math.cos(aim)*speed, dy:Math.sin(aim)*speed});
  function aimAt(q) {
    aim = Math.atan2(q.y - ball.y, q.x - ball.x);
    speed = clamp(Math.sqrt(2*drag*length(q.x-ball.x,q.y-ball.y)), 65, maxSpeed);
    path = null;
  }
  const inPatch = (b, rect) => b.x >= rect[0] && b.y >= rect[1] && b.x <= rect[0]+rect[2] && b.y <= rect[1]+rect[3];
  function bounce(b, dx, dy, depth, elasticity) {
    if (depth <= 0) return;
    const v = b.dx * dx + b.dy * dy;
    b.x += dx * depth;
    b.y += dy * depth;
    if (v >= 0) return;
    b.dx -= (1 + elasticity) * v * dx;
    b.dy -= (1 + elasticity) * v * dy;
    b.impact = -v;
  }
  function repel(b, x, y, radius, spring) {
    const dx = b.x-x, dy = b.y-y, d = length(dx, dy);
    if (d && d < radius) bounce(b, dx/d, dy/d, radius-d, spring);
  }

  // The prediction and the live ball share fixed 120 Hz steps. Even at full
  // power the ball moves less than its radius per step, including on a phone.
  function advance(b) {
    b.impact = 0;
    const v = length(b.dx,b.dy);
    if (v < 1) return "rest";
    const loss = (level.sand.some(rect => inPatch(b, rect)) ? 985 : drag) / 120;
    const next = Math.max(0, v - loss);
    const distance = (v + next) / (2 * v * 120);
    b.x += b.dx * distance;
    b.y += b.dy * distance;
    b.dx *= next/v;
    b.dy *= next/v;

    bounce(b, 1,0,R-b.x,.82);
    bounce(b,-1,0,b.x-W+R,.82);
    bounce(b,0, 1,R-b.y,.82);
    bounce(b,0,-1,b.y-H+R,.82);
    for (const [x,y,w,h] of level.walls) repel(b,clamp(b.x,x,x+w),clamp(b.y,y,y+h),R,.82);
    for (const [x,y,r] of level.bumpers) repel(b,x,y,r+R,.98);
    if (level.water.some(rect => inPatch(b, rect))) return "water";
    const d = length(b.x-level.cup.x, b.y-level.cup.y);
    if (d < 17 && next < 207) return "cup";
    if (next === 0) return "rest";
    return "roll";
  }
  function predict() {
    const b = shot(), points = [];
    let state, last = {...b};
    for (let i = 0; i < 360; i++) {
      state = advance(b);
      if (state !== "roll") break;
      if (length(last.x-b.x,last.y-b.y) > 21) {
        last = {x:b.x,y:b.y};
        points.push(last);
      }
    }
    return {points, state, end:b};
  }
  function lineUp() {
    if (action !== "ready") return;
    // Scan backwards so line-up favors a clean shortcut when one is open.
    for (let i=level.route.length-1; i>=0; i--) {
      const q = level.route[i];
      if (length(ball.x-q.x,ball.y-q.y) < 10) continue;
      aimAt(q);
      const test = predict();
      if (test.state === "cup" || test.state === "rest" && length(test.end.x-q.x, test.end.y-q.y) < 5) break;
    }
    refresh();
    a.tone(640,.07);
    a.announce("Suggested putt lined up. Press Space or Putt to play.");
  }

  function refresh() {
    const ready = action === "ready";
    const shots = stops.length - (ready ? 1 : 0);
    a.stats("Hole " + (index%6+1) + "/6", shots + (shots === 1 ? " shot" : " shots"), "Par " + level.par);
    if (!buttons) return;
    buttons[0].disabled = !ready || stops.length < 2;
    buttons[1].disabled = buttons[2].disabled = !ready;
    const text = ready ? "Putt " + Math.round(speed/maxSpeed*100) + "%" : action === "water" ? "Splash!" : "Rolling";
    if (buttons[2].textContent !== text) buttons[2].textContent = text;
  }
  function keep(round) {
    stored = round;
    a.save("round", round);
  }
  function saveStop() {
    keep({ index, scores: [...scores], stops: stops.map(({x,y}) => ({x,y})) });
  }
  function resetRound(i, previous = [], positions = [holes[i].tee]) {
    index = i;
    level = holes[i];
    scores = previous.slice();
    stops = positions.slice();
    ball = {...stops.at(-1)};
    theme = themes[Math.floor(index/6)];
    action = "ready";
    trail = [];
    picture = effect = null;
    rest = idle = 0;
    aimAt(level.cup);
    refresh();
  }
  function start(i = index, previous = scores, positions) {
    resetRound(i, previous, positions);
    saveStop();
    a.play();
    a.announce(level.name + ", par " + level.par + ". " + guide);
  }
  const coursePar = first => sum(holes.slice(first,first+6).map(h => h.par));
  function courses() {
    const list = themes.map((t,i) => [t.name + " · " + coursePar(i*6), () => start(i*6,[])]);
    a.show("Courses", "6 holes per course", "Each number is the total par. Starting a course replaces your current round. Your best scores are kept.", [...list, ["Back", menu]]);
  }
  function card(course) {
    const first = course*6;
    const values = records.slice(first, first+6);
    const rows = values.map((value,i) => (i+1) + ". " + holes[first+i].name + "   " + (value||"–") + " / " + holes[first+i].par);
    const next = (course + 1) % 3;
    a.show(themes[course].name, "Best strokes / par", rows.join("\n"), [
      ["Play course", () => start(first,[])], [themes[next].name + " →", () => card(next)], ["Menu", menu]
    ]);
  }
  function menu() {
    resetRound(stored?.index ?? 0);
    const total = records.filter(Boolean).length;
    a.stats("3 courses", "Pocket Putt", total + "/18");
    const list = stored
      ? [["Resume hole " + (stored.index%6 + 1), () => start(stored.index, stored.scores, stored.stops)]]
      : [["Play Mint Coast", () => start(0,[])]];
    list.push(["Courses",courses],["Scorecard", () => card(Math.floor(index/6))]);
    a.show("Pocket Putt", stored ? theme.name + " · " + level.name : "18 holes · Mini golf",
      guide + " Line up suggests a shot.", list);
  }
  function undo() {
    if (action !== "ready" || stops.length < 2) return;
    stops.pop();
    ball = {...stops.at(-1)};
    trail = [];
    effect = null;
    aimAt(level.cup);
    saveStop();
    a.tone(430,.09,"sine",.06,270);
    refresh();
  }
  function clear() { pointer = null; angleHeld = powerHeld = 0; }
  function shoot() {
    if (action !== "ready") return;
    ball = shot();
    trail = [];
    action = "rolling";
    pointer = null;
    rest = 0;
    a.tone(320,.065,"triangle",.15,105);
    refresh();
  }
  function finish() {
    const n = stops.length, first = index-index%6;
    const total = sum(scores)+n, over = total-coursePar(first);
    const done = index%6 === 5;
    const bestScore = records[index];
    if (!bestScore || n < bestScore) {
      records[index] = n;
      a.save("best",records);
    }
    const next = done ? null : {index:index+1, scores:[...scores,n], stops:[holes[index+1].tee]};
    keep(next);
    const result = n === 1 ? "Hole in one!" : n < level.par ? (n === level.par-1 ? "Birdie!" : "Eagle!") : n === level.par ? "Par!" : "In the cup!";
    const label = done ? (over === 0 ? "Even par" : Math.abs(over) + (over < 0 ? " under par" : " over par")) : level.name;
    const message = done ? theme.name + " complete in " + total + " strokes. " + label + "." :
      label + " · " + n + (n === 1 ? " stroke" : " strokes") + " on a par " + level.par +
      ". " + (bestScore && n < bestScore ? "A new personal best!" : "Next hole is " + holes[index+1].name + ".");
    const nextCourse = (first+6) % 18;
    a.stats("Hole "+(index%6+1)+"/6", n + (n===1?" shot":" shots"), "Par "+level.par);
    a.show(done ? "Round complete!" : result, done ? theme.name : "Hole " + (index%6+1) + " of 6", message, [
      done ? ["Play " + themes[nextCourse/6].name, () => start(nextCourse,[])] :
        ["Next hole", () => start(next.index,next.scores)],
      ["Replay hole", () => start()], ["Menu",menu]
    ], "result");
  }
  function stop() {
    action = "ready";
    if (stops.length >= 39) {
      a.show("Try again", level.name, "You reached the stroke limit. Start the hole over and try Line up for a suggested shot.", [
        ["Replay hole", () => start()], ["Menu",menu]
      ], "result");
      return;
    }
    stops.push({x:ball.x, y:ball.y});
    aimAt(level.cup);
    saveStop();
    refresh();
  }
  function change(direction, power) {
    aim += direction;
    speed = clamp(speed + power, 65, maxSpeed);
    path = null;
    refresh();
  }
  function key(code) {
    if (action !== "ready") return;
    if (code === "KeyZ") undo();
    if (code === "KeyH") lineUp();
    if (code === "Space" || code === "Enter") shoot();
    if (code === "ArrowLeft" || code === "ArrowRight") {
      change(code === "ArrowLeft" ? -.025 : .025, 0);
      angleHeld = -.2;
    }
    if (code === "ArrowUp" || code === "ArrowDown") {
      change(0,code === "ArrowUp" ? 10 : -10);
      powerHeld = -.2;
    }
  }
  function down(p) {
    if (!pointer && action === "ready") pointer = { ...p, oldAim:aim, oldSpeed:speed };
  }
  function move(p) {
    if (pointer?.id !== p.id) return;
    const d = length(p.x-pointer.x,p.y-pointer.y);
    if (d < 9 && !pointer.dragged) return;
    pointer.dragged = true;
    aim = Math.atan2(p.y-pointer.y,p.x-pointer.x) - (rotated ? Math.PI/2 : 0);
    speed = maxSpeed * clamp(d/clamp(Math.min(playWidth,playHeight)*.46,98,233),.09,1);
    path = null;
    refresh();
  }
  function up(p, cancelled) {
    if (pointer?.id !== p.id) return;
    move(p);
    const hold = pointer;
    pointer = null;
    if (cancelled || hold.dragged && length(p.x-hold.x,p.y-hold.y)<9) {
      aim = hold.oldAim;
      speed = hold.oldSpeed;
      path = null;
    } else if (hold.dragged) shoot();
    else aimAt(point(p));
    refresh();
  }
  function update(dt) {
    idle += dt;
    if (effect && (effect.age += dt) > .54) effect = null;
    if (action === "ready") {
      const direction = Number(a.keys.has("ArrowRight")) - Number(a.keys.has("ArrowLeft"));
      const power = Number(a.keys.has("ArrowUp")) - Number(a.keys.has("ArrowDown"));
      if (direction && (angleHeld += dt) > 0) change(direction * dt * 1.8, 0);
      if (power && (powerHeld += dt) > 0) change(0, power * dt * 310);
      return;
    }
    if (action === "water" || action === "cup") {
      rest -= dt;
      if (rest > 0) return;
      if (action === "cup") { finish(); return; }
      ball = {...stops.at(-1)};
      trail = [];
      stop();
      a.announce("Water. Back to the last position, one stroke counted.");
      return;
    }
    rest += dt;
    while (rest >= 1/120 && action === "rolling") {
      rest -= 1/120;
      const state = advance(ball);
      if (!trail.length || length(trail.at(-1).x-ball.x,trail.at(-1).y-ball.y) > 9) {
        trail.push({x:ball.x,y:ball.y});
        if (trail.length > 10) trail.shift();
      }
      if (ball.impact > 45) a.tone(220+ball.impact*.41,.065,"sine",.07,160);
      if (state === "rest") { stop(); break; }
      if (state === "roll") continue;
      action = state;
      rest = .52;
      if (state === "cup") {
        ball = {...level.cup};
        [494,622,740,988].forEach((hz,i) => a.tone(hz,.24,"sine",.075,hz,i*.08));
      } else a.tone(610,.21,"sine",.1,130);
      effect = {x:ball.x, y:ball.y, age:0, color:state === "cup" ? "#ffffab" : "#78efff"};
      refresh();
    }
  }

  function circle(g,x,y,r,color) {
    g.beginPath();
    g.arc(x,y,r,0,tau);
    g.fillStyle = color;
    g.fill();
  }
  function panel(g,x,y,w,h,r,color) {
    g.beginPath();
    g.roundRect(x,y,w,h,r);
    g.fillStyle = color;
    g.fill();
  }
  function transform(g) {
    g.translate(cx,cy);
    if (rotated) g.rotate(Math.PI/2);
    g.scale(zoom,zoom);
    g.translate(-W/2,-H/2);
  }
  function cover() {
    const canvas = document.createElement("canvas");
    canvas.width = a.canvas.width;
    canvas.height = a.canvas.height;
    const g = canvas.getContext("2d", { alpha:false });
    g.scale(canvas.width/a.w,canvas.height/a.h);
    const sky = g.createLinearGradient(0,0,a.w,a.h);
    sky.addColorStop(0,theme.sea);
    sky.addColorStop(1,theme.deep);
    g.fillStyle = sky;
    g.fillRect(0,0,a.w,a.h);
    // Repeatable surface detail, baked once per hole and viewport size.
    let seed = index+231;
    const rand = () => (seed = (Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296;
    for (let i=0; i<100; i++) {
      const x = rand()*a.w, y = rand()*a.h, r = rand()*2+1;
      panel(g,x,y,r*(index>=12?1:8),r,2,"#c0f8ff20");
    }
    g.save();
    transform(g);
    g.shadowColor = "#02142177";
    g.shadowBlur = 26*zoom;
    g.shadowOffsetY = 12*zoom;
    panel(g,-16,-16,W+32,H+32,30,theme.deep);
    g.shadowColor = "transparent";
    panel(g,-17,-17,W+34,H+34,28,theme.rock);
    panel(g,-15,-15,W+30,H+30,26,theme.rail);
    panel(g,-7,-7,W+14,H+14,18,theme.edge);
    g.save();
    panel(g,0,0,W,H,10,theme.turf);
    g.clip();
    g.fillStyle = theme.stripe;
    for (let x=-H; x<W; x+=138) {
      g.beginPath();
      g.moveTo(x,0); g.lineTo(x+69,0);
      g.lineTo(x+69+H*.49,H); g.lineTo(x+H*.49,H);
      g.fill();
    }
    for (let i=0;i<1050;i++) {
      g.fillStyle = i%2 ? "#ffffff1e" : "#07363d16";
      g.fillRect(rand()*W,rand()*H,1+rand()*3,2);
    }
    const shade = g.createLinearGradient(0,0,0,H);
    shade.addColorStop(0,"#062c2c22");
    shade.addColorStop(.3,"#062c2c00");
    shade.addColorStop(1,"#062c2c14");
    g.fillStyle = shade;
    g.fillRect(0,0,W,H);
    for (const [x,y,w,h] of level.sand) {
      panel(g,x-3,y-3,w+6,h+6,20,theme.edge);
      panel(g,x,y,w,h,17,"#d99c53");
      panel(g,x,y+5,w,h-5,16,"#ffe0a0");
      for (let i=0;i<w*h/230;i++) circle(g,x+9+rand()*(w-18),y+10+rand()*(h-18),1+rand()*1.5,i%2 ? "#fff1b8" : "#e7ae6d");
    }
    for (const [x,y,w,h] of level.water) {
      panel(g,x-5,y-5,w+10,h+10,20,theme.edge);
      panel(g,x-2,y-2,w+4,h+4,17,"#b6ffdc");
      panel(g,x,y,w,h,16,"#1ab3d1");
      panel(g,x+5,y+4,w-10,h-9,12,"#178bd0");
      for (let i=0;i<w*h/1330;i++) panel(g,x+9+rand()*(w-42),y+10+rand()*(h-24),14+14*rand(),3,2,"#97effa80");
    }
    for (const [x,y,w,h] of level.walls) {
      panel(g,x+4,y+9,w,h,9,"#06423045");
      panel(g,x,y,w,h,8,theme.rock);
      panel(g,x+1,y,w-2,h-6,8,theme.rail);
      panel(g,x+5,y+4,w-10,h-15,5,theme.edge);
      const span = Math.max(w,h);
      for (let z=14;z<span-9;z+=22) {
        const u = w>h ? x+z : x+w/2, v = w>h ? y+h/2-3 : y+z;
        circle(g,u,v,Math.min(15,Math.min(w,h)/2-7),theme.turf);
        circle(g,u-2,v-4,5,"#eeffb14f");
      }
    }
    for (const [x,y,r] of level.bumpers) {
      circle(g,x+3,y+7,r+1,"#05302944");
      circle(g,x,y,r,"#762e4e");
      circle(g,x,y-4,r-2,"#ff775e");
      circle(g,x,y-5,r*.7,"#ffe5bb");
      circle(g,x,y-5,r*.48,"#f94564");
      circle(g,x-r*.11,y-r*.2-4,r*.16,"#ffad8f");
    }
    g.restore();
    g.lineWidth = 2;
    g.setLineDash([6,5]);
    g.strokeStyle = "#f5ffcfb5";
    g.beginPath(); g.arc(level.tee.x,level.tee.y,22,0,tau); g.stroke();
    g.setLineDash([]);
    circle(g,level.cup.x,level.cup.y,19,"#ccffb1");
    circle(g,level.cup.x,level.cup.y,16,"#062f3a");
    circle(g,level.cup.x,level.cup.y,11,"#061322");
    g.restore();
    picture = canvas;
  }
  function draw() {
    if (!picture) cover();
    c.drawImage(picture,0,0,a.w,a.h);
    c.save();
    transform(c);
    if (action === "rolling") trail.forEach((p,i) => circle(c,p.x,p.y,1+i*.75,"#feffdf59"));
    if (a.playing && action === "ready") {
      path ??= predict();
      for (let i=0;i<path.points.length;i++) {
        const p = path.points[i];
        circle(c,p.x,p.y,4.5,"#17374655");
        circle(c,p.x,p.y-1,3.4,"#fcffea");
      }
      if (path.state !== "cup") {
        c.lineWidth = 3;
        c.strokeStyle = path.state === "water" ? "#ff6359" : "#faffdb";
        c.beginPath(); c.arc(path.end.x,path.end.y,10,0,tau); c.stroke();
      }
    }
    c.save();
    c.translate(level.cup.x,level.cup.y);
    if (rotated) c.rotate(-Math.PI/2);
    const swing = a.reduceMotion ? 0 : 3*Math.sin(idle*4);
    panel(c,-2,-62,4,62,2,"#ecffe6");
    c.fillStyle = "#f53e59";
    c.beginPath(); c.moveTo(2,-62); c.lineTo(41,-50+swing); c.lineTo(2,-36); c.fill();
    circle(c,0,-63,4,"#fff4c2");
    c.restore();
    if (effect) {
      const f = effect.age/.54;
      c.save();
      c.globalAlpha = 1-f;
      for (let i=0; i<12; i++) {
        const distance = 16+(i%3+1)*23*f;
        circle(c,effect.x + Math.sin(i*tau/12)*distance,effect.y + Math.cos(i*tau/12)*distance,6*(1-f),effect.color);
      }
      c.restore();
    }
    const r = (action === "cup" || action === "water") ? R*clamp(rest*3-.48,0,1) : R;
    if (r>0) {
      circle(c,ball.x+2,ball.y+4,r+1,"#10294055");
      circle(c,ball.x,ball.y,r+1,"#0a4851");
      circle(c,ball.x,ball.y,r,"#d0f3ff");
      circle(c,ball.x-1,ball.y-2,r*.78,"#ffffff");
      if (a.playing && action === "ready") {
        c.save();
        c.translate(ball.x,ball.y); c.rotate(aim);
        panel(c,-19-speed*.025,-15,6,30,3,"#23294a");
        panel(c,-20-speed*.025,-14,4,28,2,"#fff69c");
        c.restore();
      }
    }
    c.restore();
    if (pointer?.dragged) {
      c.beginPath();
      c.arc(pointer.x,pointer.y,20,-Math.PI/2,tau*speed/maxSpeed-Math.PI/2);
      c.lineWidth = 5;
      c.strokeStyle = "#fcff96";
      c.stroke();
    }
  }

  buttons = a.controls([["Undo",undo],["Line up",lineUp],["Putt",shoot]]);
  a.run({menu, start:() => start(), help:guide, resize, clear, down, move, up, key, update, draw,
    preview(dt) { idle += dt; }, canPause:() => action !== "cup"});
})();
