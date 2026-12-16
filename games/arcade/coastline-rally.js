// Coastline Rally. Road geometry, timing and ghost samples use a fixed world
// coordinate system. Portrait players see the same circuit turned sideways.
(() => {
  "use strict";
  const W = 960, H = 560, tau = Math.PI * 2, dt = 1 / 120;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const wrap = (v, n) => (v % n + n) % n;
  const angle = v => wrap(v + Math.PI, tau) - Math.PI;
  const courses = [
    {
      name: "Lagoon Loop", half: 51, medals: [13.5, 16, 19],
      knots: [[461,461],[706,461],[830,414],[865,286],[820,146],[719,94],[556,146],
        [417,160],[263,101],[146,122],[94,228],[137,356],[252,451]]
    },
    {
      name: "Ember Ridge", half: 45, medals: [14.5, 17.5, 21],
      knots: [[436,464],[680,464],[821,420],[861,293],[840,162],[727,92],[582,118],
        [524,238],[434,287],[355,226],[313,133],[228,93],[118,145],[94,288],[192,408]]
    },
    {
      name: "Moonlit Pass", half: 41, medals: [15.5, 18.5, 21],
      knots: [[427,458],[635,458],[785,448],[861,374],[821,303],[748,278],[707,221],[727,152],
        [675,84],[533,109],[480,238],[389,285],[326,209],[286,109],[185,96],
        [95,178],[122,258],[248,323],[247,416],[311,457]]
    }
  ];

  // Sample a closed cubic B-spline by distance. Drawing, road contact,
  // progress and checkpoint timing all use the same center line.
  function circuit({ knots }) {
    const line = [];
    knots = knots.map(([x,y]) => [(x - 480) * 1.05 + 480, (y - 280) * 1.09 + 280]);
    let length = 0;
    for (let i = 0; i < knots.length; i++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map(offset => knots[wrap(i + offset, knots.length)]);
      for (let n = 0; n < 60; n++) {
        const t = n / 60;
        const point = b.map((x, j) => ((1 - t) ** 3 * a[j] + (3 * t ** 3 - 6 * t * t + 4) * x
          + (-3 * t ** 3 + 3 * t * t + 3 * t + 1) * c[j] + t ** 3 * d[j]) / 6);
        const prev = line.at(-1);
        if (prev) length += Math.hypot(point[0] - prev.x, point[1] - prev.y);
        line.push({ x: point[0], y: point[1], s: length });
      }
    }
    length += Math.hypot(line[0].x - line.at(-1).x, line[0].y - line.at(-1).y);
    line.push({ ...line[0], s: length });
    const count = Math.round(length / 4);
    const step = length / count;
    let j = 1;
    const path = Array.from({ length: count }, (_, i) => {
      const s = i * step;
      while (line[j].s < s) j++;
      const a = line[j - 1], b = line[j];
      const f = (s - a.s) / (b.s - a.s);
      return { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) };
    });
    for (const [i,p] of path.entries()) {
      const a = path[wrap(i - 1, count)], b = path[(i + 1) % count];
      p.dir = Math.atan2(b.y - a.y, b.x - a.x);
    }
    return { path, length, count, step };
  }
  function grid(track) {
    const { x, y, dir } = track.path[0];
    return { x, y, heading: dir, drift: dir, speed: 0, ticks: 0, index: 0,
      offset: 0, sector: 0, spin: 0, recoveries: 0, cooldown: 0, trace: [], done: false };
  }
  function record(car) {
    if (car.trace.length >= 5400) return;
    car.trace.push(Math.round(car.x), Math.round(car.y), Math.round(1000 * angle(car.heading)));
  }

  function advance(track, car, half, gas, turn) {
    if (car.done || (!gas && !car.ticks)) return;
    if (!(car.ticks % 12)) record(car);
    car.ticks++;
    const { path, count } = track;
    const dirt = Math.abs(car.offset) > half - 5;
    const target = gas ? (dirt ? 65 : 175) : 0;
    car.speed += clamp(target - car.speed, -dt * (gas ? 265 : 195), dt * 114);
    const curve = path[wrap(car.index + 6, count)].dir;
    const back = angle(curve - car.heading);
    // A little steering assistance on release. Countersteering and leaving
    // the racing line remain possible, including a full spin on the grass.
    const steer = turn ? turn * (3.6 - .007 * car.speed)
      : clamp(back - .009 * car.offset, -1, 1);
    car.heading = angle(car.heading + dt * steer * Math.min(1, car.speed / 30));
    car.drift = angle(car.drift + angle(car.heading - car.drift) * dt * (dirt ? 5 : 10));
    car.x += dt * car.speed * Math.cos(car.drift);
    car.y += dt * car.speed * Math.sin(car.drift);

    // Only project onto nearby pieces of road. A shortcut across a hairpin
    // or reversing across the stripe cannot award a lap.
    let best = Infinity, index = car.index;
    for (let i = car.index - 4; i <= car.index + 4; i++) {
      const p = path[wrap(i, count)];
      const d = (p.x - car.x) ** 2 + (p.y - car.y) ** 2;
      if (d < best) { best = d; index = i; }
    }
    car.index = index;
    const p = path[wrap(index, count)];
    car.offset = (car.y - p.y) * Math.cos(p.dir) - (car.x - p.x) * Math.sin(p.dir);
    car.spin = Math.abs(back) > 1.65 && gas ? car.spin + dt : 0;
    car.cooldown = Math.max(0, car.cooldown - dt);
    if (best > (half + 19) ** 2 || car.spin > .7) {
      car.x = p.x;
      car.y = p.y;
      car.heading = car.drift = p.dir;
      car.offset = car.spin = 0;
      car.speed = 20;
      car.recoveries++;
      car.cooldown = .68;
    }
    car.sector = Math.max(car.sector, Math.floor(4 * index / count));
    car.done = car.sector === 4;
  }

  function medal(course, seconds) {
    return ["Gold","Silver","Bronze"][course.medals.findIndex(limit => seconds <= limit)] || "Finisher";
  }
  function validLap(lap) {
    if (!lap || !Number.isSafeInteger(lap.ticks) || lap.ticks < 840) return false;
    const t = lap.trace;
    return Array.isArray(t) && t.length === Math.min(5400, Math.ceil(lap.ticks / 12) * 3)
      && t.every((n, i) => Number.isInteger(n) && (i % 3 === 2 ? Math.abs(n) <= 3142 :
        n >= 0 && n <= (i % 3 ? H : W)));
  }
  function ghostAt(lap, ticks) {
    if (!lap || ticks >= lap.ticks) return;
    const f = ticks / 12;
    const i = 3 * Math.floor(f), t = lap.trace;
    if (i >= t.length) return;
    const j = Math.min(i + 3, t.length - 3);
    const blend = Math.hypot(t[i] - t[j], t[i+1] - t[j+1]) > 25 ? 0 : f % 1;
    return {
      x: t[i] + blend * (t[j] - t[i]),
      y: t[i+1] + blend * (t[j+1] - t[i+1]),
      heading: t[i+2] / 1000 + blend * angle((t[j+2] - t[i+2]) / 1000)
    };
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { dt, courses, circuit, grid, advance, medal, validLap, ghostAt };
    return;
  }
  const a = createArcade("coastline-rally", "Coastline Rally");
  const c = a.ctx;
  const themes = [
    { sea: ["#0b8da6","#23dcca"], foam: "#adffef", rock: "#d99e61", sand: "#ffe597",
      turf: "#83cb61", light: "#b0de63", dark: "#51ad69", lane: "#354359", stripe: "#ff5346" },
    { sea: ["#643256","#bf5247"], foam: "#833041", rock: "#c35435", sand: "#ffaf54",
      turf: "#e78c42", light: "#ffb351", dark: "#b86136", lane: "#3b3444", stripe: "#ed4c31" },
    { sea: ["#23295f","#5b50ac"], foam: "#8c9bfa", rock: "#342255", sand: "#9784e6",
      turf: "#38537f", light: "#5b73a3", dark: "#293159", lane: "#282640", stripe: "#d64ca4" }
  ];
  function ellipse(g, x, y, rx, ry, color) {
    g.beginPath();
    g.ellipse(x,y,rx,ry,0,0,tau);
    g.fillStyle = color;
    g.fill();
  }
  function polygon(g, points, color) {
    g.beginPath();
    for (const [x,y] of points) g.lineTo(x,y);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }
  function box(g, x, y, w, h, radius, color) {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x,y,w,h,radius);
    g.fill();
  }
  function tree(g, kind) {
    ellipse(g, 4, 6, 15, 13, "#0d142d4d");
    if (kind === 1) {
      // Flat-topped sandstone stacks.
      polygon(g,[[-14,-7],[-8,-13],[10,-14],[17,0],[14,12],[2,17],[-14,11]],"#873942");
      polygon(g,[[-16,-6],[-6,-16],[10,-14],[16,0],[10,9],[-3,11],[-16,4]],"#ce5230");
      polygon(g,[[-16,-6],[-8,-16],[10,-14],[15,-5],[1,3],[-13,1]],"#ffb053");
      polygon(g,[[-16,-6],[-8,-16],[10,-14],[2,-10],[-11,-6]],"#ffe199");
    } else if (kind === 2) {
      for (let i=0; i<3; i++) {
        const r = 16 - 3*i;
        polygon(g,[[-r,12-i*7],[0,-10-i*7],[r,12-i*7]],["#122344","#175276","#40819a"][i]);
        polygon(g,[[-r,12-i*7],[0,-10-i*7],[-3,8-i*7]],"#74eafd59");
      }
    } else {
      for (let i=0; i<7; i++) {
        g.rotate(tau / 7);
        polygon(g,[[-3,0],[3,-6],[14,-6],[23,2],[12,-1],[15,3],[3,4]],"#135e50");
        polygon(g,[[-3,0],[3,-6],[14,-6],[23,2],[11,-3]],i % 2 ? "#54bb49" : "#83de54");
      }
      ellipse(g,0,0,3,3,"#d8f168");
    }
  }

  function grandstand(g, x, y, random) {
    const colors = ["#ff4a55","#7bfbdd","#fffcd5","#ffd43a","#5686f7","#f57a39"];
    g.save();
    g.translate(x,y);
    box(g, -75,-6,156,40,7,"#14223c66");
    box(g,-78,-14,156,40,6,"#52546c");
    for (let j=0; j<4; j++) {
      const top = j * 9 - 14;
      box(g,-76,top,152,7,1,"#232c48");
      for (let i=0; i<18; i++) {
        const x = (i - 8.5) * 8;
        if (random() < .09) continue;
        ellipse(g,x,top + 4,3.6,3.1,colors[Math.floor(random()*colors.length)]);
        ellipse(g,x,top + 2,2.2,2.6,random() > .5 ? "#502438" : "#e9a561");
      }
    }
    for (const offset of [-78,72]) box(g,offset,-18,6,44,2,"#e5f0f2");
    box(g,-80,19,160,6,2,"#c0d1e3");
    for (let i=0; i<10; i++) box(g,-80+i*16,19,8,6,1,"#e44942");
    g.restore();
  }
  function sail(g, x, y, scale, color) {
    g.save();
    g.translate(x,y);
    g.rotate(-.53);
    g.scale(scale, scale);
    ellipse(g,5,7,13,23,"#05426840");
    polygon(g,[[-8,16],[-7,-7],[0,-24],[8,-6],[7,17]],"#173959");
    polygon(g,[[-8,13],[-7,-8],[0,-26],[8,-9],[7,13]],"#fff9e8");
    polygon(g,[[0,-20],[0,9],[-16,7]],color);
    polygon(g,[[1,-24],[16,3],[1,9]],"#edfaff");
    polygon(g,[[1,1],[11,-6],[14,-1],[1,6]],"#79b2d0");
    g.restore();
  }
  function surf(g, theme, x, y, w, h, seed) {
    for (const [i, color] of [theme.sand, theme.foam, theme.sea[1], theme.sea[0]].entries()) {
      const margin = [14, 8, 5, -6][i];
      const points = [];
      for (let j=0; j<72; j++) {
        const u = j / 72 * tau, r = Math.sin(u * 6 + seed) * 3 + Math.cos(u * 3) * 5;
        points.push([x + (w + margin + r) * Math.cos(u), y + (h + margin + r) * Math.sin(u)]);
      }
      polygon(g,points,color);
    }
  }

  // Paint the detailed background once per size or course, then use one
  // image per frame. No remote textures or per-frame terrain generation.
  function landscape(track, kind, density, marginX, marginY) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round((W + 2 * marginX) * density);
    canvas.height = Math.round((H + 2 * marginY) * density);
    const g = canvas.getContext("2d", {alpha:false});
    const theme = themes[kind];
    const half = courses[kind].half;
    let seed = 9423 + 14111 * kind;
    function random() {
      seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
      return seed / 4294967296;
    }
    g.scale(density,density);
    g.translate(marginX, marginY);
    const sea = g.createLinearGradient(0,0,0,H);
    sea.addColorStop(0, theme.sea[0]);
    sea.addColorStop(1, theme.sea[1]);
    g.fillStyle = sea;
    g.fillRect(-marginX,-marginY,W + 2 * marginX,H + 2 * marginY);
    for (let i=0; i<1750; i++) {
      const x = random() * (W + 2 * marginX) - marginX, y = random() * (H + 2 * marginY) - marginY;
      ellipse(g,x,y,random()*16+1,random()*1.7+.4, random() < .7 ? "#fffccc52" : "#1d24441f");
    }
    const path = new Path2D();
    for (const p of track.path) path.lineTo(p.x, p.y);
    path.closePath();
    g.lineJoin = "round";
    const stroke = (width, color, dash = []) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.setLineDash(dash);
      g.stroke(path);
    };
    const land = (size, color) => {
      g.fillStyle = color;
      g.fill(path);
      stroke(2 * (half + size), color);
    };
    land(46,theme.foam);
    land(40,theme.rock);
    g.save();
    g.translate(-1,-6);
    land(38,theme.sand);
    land(21,theme.turf);
    g.restore();
    land(14,theme.turf);
    g.fillStyle = theme.light;
    g.fill(path);
    // Clip a patchwork of short blades and broad stripes to the infield.
    g.save();
    g.clip(path);
    g.rotate(-.32);
    g.fillStyle = theme.turf;
    for (let x=-300;x<1050;x+=57) g.fillRect(x,-10,29,1000);
    for (let i=0;i<1900;i++) {
      g.fillStyle = random() < .5 ? theme.dark : "#ffffff72";
      g.fillRect(random()*980,random()*920,3,1.5);
    }
    g.restore();
    for (const p of track.path) {
      if (random() < .64) continue;
      const n = half + 37 + random()*8;
      const x = p.x - n*Math.sin(p.dir), y = p.y + n*Math.cos(p.dir);
      ellipse(g, x,y, 1 + random()*6, 2 + random()*4,theme.sand);
    }
    if (!kind) {
      surf(g,theme,450,286,116,54,.7);
      surf(g,theme,645,302,46,37,2.3);
      sail(g,416,289,1.14,"#ff4157");
      sail(g,486,272,.64,"#ffc247");
      sail(g,633,302,.62,"#d1437b");
    }
    if (kind === 1) {
      surf(g,theme,232,281,43,31,2.7);
      surf(g,theme,713,249,58,47,.43);
    }
    if (kind === 2) {
      surf(g,theme,576,307,43,34,2.4);
      surf(g,theme,248,201,42,26,2.1);
    }
    // A strip of spectators faces the grid.
    grandstand(g,452,376,random);
    for (let i=0; i<144; i++) {
      const along = track.path[Math.floor(random()*track.count)];
      const side = random() < .43 ? 1 : -1;
      const n = (half + 26 + (side < 0 ? random() * 32 : random()*6)) * side;
      const x = along.x - n * Math.sin(along.dir), y = along.y + n * Math.cos(along.dir);
      if ((Math.abs(x - 450) < 107 && Math.abs(y - 377) < 46) ||
        (kind === 0 && x > 306 && x < 690 && y > 215 && y < 342)) continue;
      const scale = .46 + random() * .84;
      g.save();
      g.translate(x,y);
      g.scale(scale,scale);
      g.rotate((random() - .5) * (kind ? .6 : tau));
      tree(g,kind);
      g.restore();
    }
    const width = half * 2;
    stroke(width+24,"#14263e32");
    stroke(width+16,"#142236");
    stroke(width+13,"#fff6d8");
    stroke(width+13,theme.stripe,[15,15]);
    stroke(width,theme.lane);
    stroke(width-6,"#ffffff33");
    stroke(width-8,theme.lane);
    stroke(width-18,"#ffffff0d");
    stroke(width-36,theme.lane);
    stroke(19,"#0d0c2426");
    stroke(3,"#ffffff69",[14,17]);
    g.setLineDash([]);
    // Brake lines, corner signs and luminous verge markers.
    for (let i=0;i<track.count;i++) {
      const p = track.path[i];
      const bend = angle(track.path[(i+6)%track.count].dir - p.dir);
      if (Math.abs(bend) > .16) {
        g.save();
        g.translate(p.x,p.y);
        g.rotate(p.dir);
        const slip = bend * 40;
        g.fillStyle = "#12142f35";
        for (const y of [-6,6]) g.fillRect(-2,slip + y,5,3);
        if (!(i%18)) {
          g.translate(0,-Math.sign(bend)*(half+14));
          box(g,-18,-7,36,15,3,"#182037");
          for (let x=-15; x<12; x+=10) {
            polygon(g,[[x,-5],[x+5,-5],[x+10,0],[x+5,5],[x,5],[x+5,0]],"#ffdf46");
          }
        }
        g.restore();
      }
      if (kind === 2 && !(i%7)) {
        for (const side of [-1,1]) {
          const r = side*(half+4);
          const x=p.x-Math.sin(p.dir)*r, y=p.y+Math.cos(p.dir)*r;
          ellipse(g,x,y,8,8,"#41ffe130");
          ellipse(g,x,y,3,3,"#a4fff4");
        }
      }
    }
    for (let i=1; i<4; i++) {
      const p = track.path[Math.ceil(i*track.count/4)];
      g.save();
      g.translate(p.x,p.y);
      g.rotate(p.dir);
      for (const side of [-1,1]) {
        g.fillStyle = "#75ffdc";
        g.fillRect(-3,side*half - 7,6,14);
        box(g,-13,side*(half+13)-6,26,12,3,"#132d47");
        box(g,-9,side*(half+13)-3,18,6,2,"#63ffe2");
      }
      g.restore();
    }
    const first = track.path[0];
    g.save();
    g.translate(first.x,first.y);
    g.rotate(first.dir);
    const check = width / 14;
    for (let i=0; i<2; i++) for (let j=0; j<14; j++) {
      g.fillStyle = (i+j) % 2 ? "#151a30" : "#fffcec";
      g.fillRect((i-1)*check, -half + j*check, check+.2, check+.2);
    }
    for (const side of [-1,1]) {
      for (let i=0;i<3;i++) {
        const x = -32 - 46*i;
        g.fillStyle = "#d2effaa3";
        g.fillRect(x, side*half*.52-11, 2, 22);
        for (const y of [-11,9]) g.fillRect(x-8,side*half*.52 + y,9,2);
      }
      box(g,-7,side*(half+6)-11,14,22,3,"#253049");
      box(g,-4,side*(half+6)-8,8,16,2,"#ffe963");
    }
    for (let i=0;i<2;i++) {
      const x = 50 + i*24;
      polygon(g, [[x,-12],[x+9,-12],[x+20,0],[x+9,12],[x,12],[x+11,0]],"#fff3b8a8");
    }
    g.restore();
    return { canvas, marginX, marginY, density };
  }

  function vehicle(car, ghost) {
    c.save();
    c.translate(car.x,car.y);
    c.rotate(car.heading);
    const size = clamp(.75 / cam.scale, 1, 1.87);
    c.scale(size,size);
    if (ghost) c.globalAlpha = .52;
    else {
      box(c,-17,-8,38,22,9,"#0d10258c");
      if (course === 2) {
        const lights = c.createLinearGradient(12,0,76,0);
        lights.addColorStop(0,"#fff5a591");
        lights.addColorStop(1,"#ffffc200");
        for (const i of [-1,1]) {
          polygon(c,[[14,i*3],[14,i*9],[76,i*23],[70,-i*5]],lights);
        }
      }
    }
    for (const x of [-13,7]) for (const y of [-11,6]) box(c,x,y,9,5,2,"#091127");
    box(c,-18,-10,36,20,6,"#101124");
    box(c,-17,-9,34,18,5,ghost ? "#00e2fe" : "#ea342d");
    box(c,-14,-8,30,12,4,ghost ? "#3cfbff" : "#ff623a");
    box(c,-13,-8,27,2,1,ghost ? "#ccffff" : "#ffac47");
    c.fillStyle = "#fff6c6";
    c.fillRect(-16,-3,32,4);
    c.fillRect(-16,2,32,1);
    for (const side of [-1,1]) {
      box(c,13,side*5-2,3,4,1,"#fff8cd");
      box(c,-17,side*6-2,3,4,1,car.braking ? "#fff2af" : "#b31d3f");
      box(c,1,side*9-2,3,4,1,"#23324a");
    }
    polygon(c,[[-11,-6],[1,-8],[9,-6],[9,6],[1,8],[-11,6]],"#12213b");
    polygon(c,[[2,-6],[7,-5],[8,1],[2,4]],"#5398b6");
    polygon(c,[[-11,-5],[-8,-5],[-8,1],[-11,3]],"#507690");
    box(c,-7,-6,9,12,2,ghost ? "#75ffef" : "#ffda49");
    c.fillStyle = "#162341";
    c.fillRect(-4,-3,1.8,7);
    c.fillRect(-5,-3,2,2);
    box(c,-18,-10,3,20,1,"#10172f");
    box(c,-18,-8,1,14,1,"#8996bb");
    if (!ghost) polygon(c,[[28,0],[21,-5],[21,5]],"#fff17c");
    c.restore();
  }

  const touch = a.touch;
  const help = touch ? "Hold GAS and steer with ← and →. Release GAS to brake."
    : "Hold ↑ or W for gas. Steer with ← → or A D. Or hold and drag ahead of the car.";
  const cam = {};
  const fingers = new Map(), streaks = [];
  const pad = document.getElementById("tools");
  const buttons = touch ? a.controls([["←",()=>{}],["→",()=>{}],["GAS",()=>{}]]) : [];
  const records = courses.map((course,i) => {
    const lap = a.read("lap-"+i, null);
    return validLap(lap) ? lap : null;
  });
  let course, road, art, car, clock, pointer, oldLap, finishDelay, message, flash, rpm;
  const lapTime = ticks => (ticks * dt).toFixed(2) + " s";

  function setup(i) {
    if (course !== i) {
      course = i;
      road = circuit(courses[i]);
      art = undefined;
    }
    car = grid(road);
    oldLap = records[i];
    clock = flash = rpm = finishDelay = 0;
    message = "";
    streaks.length = 0;
    layout();
  }
  function menu() {
    setup(course ?? 0);
    const count = records.filter(Boolean).length;
    a.stats("Time trial", "1 lap", count + "/3 tracks");
    a.show("Coastline Rally", "Time trial  /  Pick a circuit", help,
      courses.map((route, i) => {
        const lap = records[i];
        const result = lap ? medal(route, lap.ticks * dt) + "  " + lapTime(lap.ticks)
          : ["Easy","Medium","Hard"][i];
        return [route.name + "    ·    " + result, () => start(i), "course"];
      }));
  }
  function start(i = course) {
    a.play();
    setup(i);
    a.announce(courses[course].name + ". " + help);
    a.tone(494,.08);
    a.tone(740,.13,"sine",.09,740,.09);
  }
  function finish() {
    const route = courses[course];
    const rank = medal(route,car.ticks * dt);
    const pb = !oldLap || car.ticks < oldLap.ticks;
    const change = oldLap ? " · " + lapTime(Math.abs(oldLap.ticks-car.ticks)) +
      (pb ? " faster" : car.ticks === oldLap.ticks ? " difference" : " slower") : "";
    const target = route.medals.filter(limit => limit < car.ticks * dt).at(-1);
    a.show(rank + " · " + lapTime(car.ticks), route.name + (pb ? "  /  Personal best" : ""),
      car.recoveries + (car.recoveries === 1 ? " recovery" : " recoveries") + change + ". " +
      (target ? "Beat " + target + " s for the next medal." : "Gold achieved! Race your best lap."),
      [["Race again", () => start()], ["Next track", () => start((course+1)%courses.length)], ["Menu", menu]], "results");
  }

  function layout() {
    const width = a.w;
    // Move both thumbs beside the course when it fits between them.
    const wide = touch && width - a.h * W/H >= 2 * clamp(.17 * width + 22,110,160);
    pad.classList.toggle("beside", wide);
    const height = Math.max(1, a.h - (a.playing && !wide ? pad.offsetHeight : 0));
    const portrait = height > width;
    const scale = Math.min((portrait ? height : width) / W, (portrait ? width : height) / H);
    Object.assign(cam, { x: width / 2, y: height / 2, scale, portrait });
    const density = clamp(Math.ceil(2 * scale * a.canvas.width / a.w) / 2, .75, 2);
    const marginX = clamp(Math.ceil(((portrait ? height : width) / scale - W) / 2) + 1, 1, 640);
    const marginY = clamp(Math.ceil(((portrait ? width : height) / scale - H) / 2) + 1, 1, 400);
    if (road && (art?.density !== density || art.marginX !== marginX || art.marginY !== marginY)) {
      art = landscape(road,course,density,marginX,marginY);
    }
  }

  function setHeld() {
    const held = new Set(fingers.values());
    for (const [i, button] of buttons.entries()) button.classList.toggle("held", held.has(i));
  }
  for (const [i, button] of buttons.entries()) {
    if (i === 2) button.className = "gas";
    else {
      button.textContent = "";
      button.className = i === 0 ? "steer left" : "steer right";
    }
    // Pointer events handle the gesture. Avoid a browser fling consuming
    // the first Pause tap after a quick two-finger turn.
    button.addEventListener("touchstart", e => {
      if (e.cancelable) e.preventDefault();
    }, {passive:false});
    button.setAttribute("aria-label", ["Steer left","Steer right","Gas"][i]);
    button.addEventListener("contextmenu",e => e.preventDefault());
    button.addEventListener("pointerdown",e => {
      if (!a.playing || e.button !== 0) return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, i);
      setHeld();
    });
    // Slide from one steering key to the other without lifting a thumb.
    button.addEventListener("pointermove",e => {
      if (!fingers.has(e.pointerId)) return;
      const over = buttons.indexOf(document.elementFromPoint(e.clientX,e.clientY));
      if (over < 0 || (over === 2) !== (i === 2)) return;
      fingers.set(e.pointerId, over);
      setHeld();
    });
    for (const evt of ["pointerup","pointercancel","lostpointercapture"]) {
      button.addEventListener(evt, e => {
        fingers.delete(e.pointerId);
        setHeld();
      });
    }
  }
  function clear() {
    pointer = undefined;
    fingers.clear();
    setHeld();
  }
  function controls() {
    const held = new Set(fingers.values());
    const key = (...codes) => codes.some(code => a.keys.has(code));
    const brake = key("Space","ArrowDown","KeyS");
    let gas = held.has(2) || key("ArrowUp","KeyW");
    let turn = Number(held.has(1) || key("ArrowRight","KeyD"))
      - Number(held.has(0) || key("ArrowLeft","KeyA"));
    if (pointer) {
      const u = (pointer.x - cam.x) / cam.scale, v = (pointer.y - cam.y) / cam.scale;
      const dx = W/2 + (cam.portrait ? -v : u) - car.x;
      const dy = H/2 + (cam.portrait ? u : v) - car.y;
      const delta = angle(Math.atan2(dy,dx) - car.heading);
      if (!turn) turn = clamp(3.6 * delta, -1, 1);
      if (Math.hypot(dx,dy) > 22) gas = true;
    }
    return { gas: gas && !brake, turn };
  }

  function update(elapsed) {
    if (car.done) {
      if ((finishDelay -= elapsed) <= 0) finish();
      return;
    }
    const {gas, turn} = controls();
    const route = courses[course], sector = car.sector, resets = car.recoveries;
    clock += elapsed;
    car.braking = !gas && car.speed > 10;
    while (clock >= dt && !car.done) {
      advance(road,car,route.half,gas,turn);
      clock -= dt;
    }
    flash -= elapsed;
    if (car.done) {
      if (!oldLap || car.ticks < oldLap.ticks) {
        const lap = {ticks:car.ticks, trace:car.trace};
        records[course] = lap;
        a.save("lap-"+course,lap);
      }
      for (const [i,n] of [440,554,659,880].entries()) a.tone(n,.23,"triangle",.16,n,i*.09);
      finishDelay = .58;
    } else if (resets !== car.recoveries) {
      message = "Back on track";
      flash = .68;
      a.tone(170,.15,"triangle",.09,70);
    } else if (sector !== car.sector) {
      message = car.sector + "/4   ·   " + lapTime(car.ticks);
      flash = .82;
      a.tone(470 + 95*car.sector,.12);
    }
    const dirt = Math.abs(car.offset) > route.half - 5;
    if (car.speed > 60 && !a.reduceMotion && (dirt || car.braking || turn)) {
      streaks.push({x:car.x,y:car.y,h:car.drift,dirt,t:car.ticks});
    }
    while (streaks.length && streaks[0].t + 92 < car.ticks) streaks.shift();
    if (car.speed > 12 && (rpm -= elapsed) <= 0 && !car.done) {
      const hz = 48 + car.speed*.57;
      a.tone(hz,.15,"triangle",.038,hz*1.03);
      rpm = .095;
    }
    a.stats(car.done ? "Finish" : car.ticks ? Math.floor(clamp(100*car.index/road.count,0,99))+"%" : route.name,
      lapTime(car.ticks), oldLap ? "PB " + lapTime(oldLap.ticks) : "Gold " + route.medals[0]+" s");
  }

  function banner(text) {
    c.font = "800 " + clamp(a.w / 32,12,18) + "px system-ui,sans-serif";
    const width = Math.min(a.w - 16, c.measureText(text).width + 34);
    c.textAlign = "center";
    c.textBaseline = "middle";
    box(c,cam.x-width/2,cam.y-20,width,40,15,"#07152ef0");
    c.fillStyle = "#fff6ca";
    c.fillText(text,cam.x,cam.y,width-18);
  }
  function draw() {
    if (!art) return;
    c.fillStyle = themes[course].sea[0];
    c.fillRect(0,0,a.w,a.h);
    c.save();
    c.translate(cam.x,cam.y);
    if (cam.portrait) c.rotate(-Math.PI/2);
    c.scale(cam.scale,cam.scale);
    c.translate(-W/2,-H/2);
    c.drawImage(art.canvas,-art.marginX,-art.marginY,W+2*art.marginX,H+2*art.marginY);
    for (const s of streaks) {
      const r = (car.ticks - s.t)/92;
      c.save();
      c.translate(s.x,s.y);
      c.rotate(s.h);
      c.globalAlpha = (1-r)*.5;
      for (const y of [-8,8]) {
        if (s.dirt) ellipse(c,-10-r*9,y*(1+r),4+r*6,4+r*6,"#ffeba5");
        else box(c,-14,y-1.5,5,3,1,"#1b182f");
      }
      c.restore();
    }
    const ghost = ghostAt(oldLap,car.ticks);
    if (ghost && car.ticks) vehicle(ghost,true);
    if (!car.ticks || car.cooldown) {
      c.beginPath();
      c.arc(car.x,car.y,clamp(18/cam.scale,29,45),0,tau);
      c.strokeStyle = "#ffe86f";
      c.lineWidth = clamp(2/cam.scale,2,5);
      c.stroke();
    }
    vehicle(car,false);
    c.restore();
    if (!a.playing) return;
    if (!car.ticks) banner(touch ? "Hold GAS and steer with ← →" : "Hold ↑  ·  Steer ← →  ·  Or drag ahead");
    else if (car.done) banner("Finish!   " + lapTime(car.ticks));
    else if (flash > 0) banner(message);
  }

  a.run({ start, menu, help, clear, update, draw, resize:layout, resume:layout,
    down(p) { pointer = p; },
    move(p) { if (pointer?.id === p.id) pointer = p; },
    up(p) { if (pointer?.id === p.id) pointer = undefined; }
  });
})();
