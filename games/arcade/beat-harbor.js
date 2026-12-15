(() => {
  "use strict";
  const ui = createArcade("beat-harbor", "Beat Harbor");
  const c = ui.ctx;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const lanes = ["#50edff", "#ff82c8", "#ffd165", "#9ffa9b"];
  const letters = ["D", "F", "J", "K"];
  const keys = ["KeyD", "KeyF", "KeyJ", "KeyK", "ArrowLeft", "ArrowDown", "ArrowUp", "ArrowRight"];
  const help = "Tap a lane or press D F J K as a note crosses the line. Hold long notes until the tail passes.";
  // Each bar has eight eighth notes. A dot is a rest and a dash
  // extends the preceding note. No chart requires simultaneous presses.
  const tracks = [
    {
      name: "Low Tide", level: "Easy", bpm: 96, key: 45, bars: 12,
      bass: [0, -5, 3, -2], major: [false, false, true, true],
      riff: [0, 7, 3, 7, 0, 7, 12, 10],
      chart: ["0.1.2.3.", "2.1.0...", "1.3.2.0.", "3...1...", "0.2.1.3.", "0--.3--.",
        "2.0.3.1.", "2--.1...", "3.2.1.0.", "1.2.3--.", "0.1.3.2.", "0--.3--."]
    },
    {
      name: "Glass Ferry", level: "Medium", bpm: 116, key: 41, bars: 16,
      bass: [0, 7, 9, 5], major: [true, true, false, true],
      riff: [7, 12, 4, 7, 12, 16, 7, 4],
      chart: ["1..20.3.", "2.0.1--.", "3.12..0.", "1--.3.2.", "01.2.31.", "2.1.0.32",
        "3--.102.", "2.3.1--.", "0.12..3.", "1..203..", "32.1.02.", "0---.23.",
        "3.2.10.1", "2--.3.12", "103.2.1.", "0.3.1--."]
    },
    {
      name: "Moonwake", level: "Hard", bpm: 136, key: 47, bars: 20,
      bass: [0, -2, -4, -5], major: [false, true, true, false],
      riff: [0, 12, 7, 10, 3, 7, 5, 7],
      chart: ["0.123.1.", "3.2.0.12", "3--.210.", "10.21.3.", "0.13.21.", "23.10.1.",
        "3.12.03.", "1--.2--.", "320.132.", "0.1.2301", "2.310.3.", "1.20.1.3",
        "0--.12.3", "31.2.103", "2031.02.", "3.2.1--.", "0.12.310", "3.2.01.2",
        "123.210.", "3--.0--."]
    }
  ];
  const hitWindow = .165;
  const savedTrack = ui.read("track", 0);
  let index = Number.isInteger(savedTrack) && tracks[savedTrack] ? savedTrack : 0;
  let song, beat, length, approach, notes, music;
  let score, streak, longest, caught, perfect, points, extra, cursor;
  let position, anchor, paused, result, feedback;
  const pressed = new Map();
  const sparks = [];
  let offset = clamp(Number(ui.read("offset", 0)) || 0, -180, 180);
  let bus, soundCursor;
  const seconds = () => performance.now() / 1000;
  const now = () => Math.max(position, seconds() - anchor);
  const accuracy = () => {
    if (cursor && perfect === cursor && !extra) return 100;
    return Math.min(99, Math.round(100 * points / Math.max(1, cursor + extra)));
  };
  const best = () => ui.read("best-" + index, {score: 0, accuracy: 0, streak: 0});

  function arrange() {
    song = tracks[index];
    beat = 60 / song.bpm;
    length = song.bars * 4 * beat;
    approach = beat * 2.85;
    notes = [];
    music = [];
    for (let i = -8; i < song.bars * 8; i++) {
      const time = i * beat / 2;
      const bar = Math.floor(i / 8);
      const step = i % 8;
      const chord = (bar + 4) % 4;
      const symbol = song.chart[bar]?.[step];
      const root = song.key + song.bass[chord];
      const major = song.major[chord];
      if (symbol && /[0-3]/.test(symbol)) {
        let tail = step;
        while (song.chart[bar][tail + 1] === "-") tail++;
        notes.push({ at: time, end: time + (tail - step) * beat / 2, lane: Number(symbol) });
      }
      music.push({ time, step, bar, root, major, symbol });
    }
  }

  // Synthesise only the next few beats. The master gain is disconnected on
  // pause so scheduled sounds cannot leak into menus or a restarted song.
  const hz = note => 440 * Math.pow(2, (note - 69) / 12);
  function voice(at, wave, freq, level, duration, target = freq, attack = .006) {
    const ctx = bus.context;
    const synth = ctx.createOscillator();
    const volume = ctx.createGain();
    synth.type = wave;
    synth.frequency.setValueAtTime(freq, at);
    if (target !== freq) synth.frequency.exponentialRampToValueAtTime(target, at + duration * .65);
    volume.gain.setValueAtTime(.0001, at);
    volume.gain.linearRampToValueAtTime(level, at + attack);
    volume.gain.exponentialRampToValueAtTime(.0001, at + duration);
    synth.connect(volume);
    volume.connect(bus);
    synth.start(at);
    synth.stop(at + duration + .012);
  }
  function synthesize(event, at) {
    const { step, bar, root, major, symbol } = event;
    if (bar < 0) {
      if (step % 2 === 0) voice(at, "sine", step === -2 ? 920 : 690, .12, .16);
      return;
    }
    if (step === 0 || step === 4 || (index > 0 && step === 7 && bar % 2)) {
      voice(at, "sine", 155, .31, .23, 46, .003);
    }
    if (step === 2 || step === 6) {
      voice(at, "triangle", 275, .11, .135, 109);
      voice(at, "square", 1320, .018, .09, 420);
    }
    if (step % 2 || index === 2) {
      voice(at, "square", 3120, .01, .055, 4600, .001);
      voice(at, "triangle", 5722, .016, .045, 3302, .001);
    }
    if (step === 0 || step === 3 || step === 5 || step === 6) {
      voice(at, "triangle", hz(root + (step === 5 ? 7 : 0)), .135, beat * 1.25);
    }
    if (step === 0 || step === 4) {
      const tones = [0, major ? 4 : 3, 7, 12];
      for (const n of tones) voice(at, "sine", hz(root + n + 12), .041, beat * 2.6, hz(root + n + 12), .045);
    }
    if (/[0-3]/.test(symbol)) {
      let interval = song.riff[(step + 2 * (bar % 4)) % 8];
      if (major && interval === 3) interval = 4;
      if (!major && (interval === 4 || interval === 16)) interval--;
      const freq = hz(root + 24 + interval);
      const sustain = song.chart[bar][step + 1] === "-";
      voice(at, "triangle", freq, .119, beat * (sustain ? 2.45 : 1.25));
      voice(at + beat * .75, "sine", freq * .5, .032, beat * 1.1);
    }
  }
  function silence() {
    if (bus) bus.disconnect();
    bus = null;
  }
  function schedule(time) {
    const ctx = ui.audioContext;
    if (ctx?.state !== "running") return;
    if (!bus) {
      bus = ctx.createGain();
      bus.gain.value = .77;
      bus.connect(ctx.destination);
    }
    while (soundCursor < music.length && music[soundCursor].time < time + .24) {
      const event = music[soundCursor++];
      const delay = event.time - time;
      if (delay > -.055) synthesize(event, ctx.currentTime + Math.max(0, delay));
    }
  }
  function cue(time) {
    silence();
    soundCursor = 0;
    while (soundCursor < music.length && music[soundCursor].time < time - .025) soundCursor++;
    schedule(seconds() - anchor);
  }

  function reset() {
    silence();
    arrange();
    position = -4 * beat;
    cursor = score = streak = longest = caught = perfect = points = extra = 0;
    paused = result = false;
    feedback = null;
    sparks.length = 0;
    pressed.clear();
  }
  function menu() {
    reset();
    const record = best();
    ui.stats(song.level, song.bpm + " BPM", record.score ? "Best " + record.score : "4 lanes");
    ui.show("Beat Harbor", "Track " + (index + 1) + " of 3 · " + song.name, help, [
      ["Play " + song.name, start], ["Songs", choose], ["Timing", timing]
    ]);
  }
  function choose() {
    ui.show("Songs", "Beat Harbor", "Choose a track to see your best score.", [
      ...tracks.map((track, i) => [track.name + " · " + track.level, () => {
        index = i;
        ui.save("track", i);
        menu();
      }, i === index ? "primary track" : "track"]),
      ["Back", menu, "minor"]
    ]);
  }
  function timing() {
    ui.show((offset > 0 ? "+" : "") + offset + " ms", "Tap timing",
      "If you hear notes after they cross the line, choose Later. Use Earlier if you hear them first.", [
        ["Earlier", offset > -180 ? () => shift(-30) : null, "secondary"],
        ["Later", offset < 180 ? () => shift(30) : null],
        ["Reset", () => shift(-offset)], ["Done", menu, "primary"]
      ]);
  }
  function shift(change) {
    offset = clamp(offset + change, -180, 180);
    ui.save("offset", offset);
    timing();
  }
  function hud() {
    ui.stats(score + " pts", streak + " streak", cursor ? accuracy() + "%" : song.bpm + " BPM");
  }
  function start() {
    reset();
    hud();
    ui.play();
  }
  function pause() {
    paused = true;
    silence();
  }
  function resume() {
    // Give the player two beats to find their place. Freeze the chart and
    // restart the song from that exact position after the countdown.
    anchor = seconds() - position + (paused ? 2 * beat : 0);
    if (paused) feedback = null;
    paused = false;
    cue(position);
  }
  function finish() {
    silence();
    result = true;
    const record = best();
    const high = score > record.score;
    const percent = accuracy();
    ui.save("best-" + index, {
      score: Math.max(score, record.score),
      accuracy: Math.max(percent, record.accuracy),
      streak: Math.max(longest, record.streak)
    });
    const label = perfect === notes.length && !extra ? "Perfect run" :
      caught === notes.length && !extra ? "Full combo" : high ? "New best" : "Song complete";
    ui.stats(score + " pts", longest + " best", percent + "%");
    ui.show(label, song.name + " · " + percent + "% accuracy",
      caught + " of " + notes.length + " notes · " + perfect + " perfect · " + longest + " longest streak", [
        ["Replay", start], ["Next track", () => {
          index = (index + 1) % tracks.length;
          ui.save("track", index);
          start();
        }], ["Menu", menu]
      ], "complete");
  }

  function flash(label, color, lane) {
    feedback = { label, color, at: position };
    if (ui.reduceMotion || lane == null) return;
    sparks.push({ at: position, lane, color });
  }
  function scoreNote(value) {
    const note = notes[cursor++];
    if (value) {
      streak++;
      longest = Math.max(longest, streak);
      caught++;
      points += value;
      score += Math.round(100 * value) + Math.min(streak, 30) * 2;
      if (value === 1) perfect++;
      flash(value === 1 ? "Perfect" : value === .8 ? "Great" : "Good", lanes[note.lane], note.lane);
    } else {
      streak = 0;
      flash(note.held ? "Hold longer" : "Miss", "#ffafba");
    }
    hud();
  }
  function down(lane) {
    for (const n of pressed.values()) if (n === lane) return true;
    return false;
  }
  function judge(time) {
    while (cursor < notes.length) {
      const note = notes[cursor];
      if (note.held) {
        if (down(note.lane)) {
          note.last = time;
          if (time < note.end) break;
          scoreNote(note.held);
        } else if (time - note.last > .15) scoreNote(0);
        else break;
      } else if (time > note.at + hitWindow) scoreNote(0);
      else break;
    }
  }
  function press(id, lane) {
    if (pressed.has(id)) return;
    const time = now() - offset / 1000;
    judge(time);
    pressed.set(id, lane);
    const note = notes[cursor];
    if (!note || note.held || seconds() - anchor < position - .03) return;
    const diff = Math.abs(note.at - time);
    if (diff <= hitWindow && lane === note.lane) {
      const value = diff <= .064 ? 1 : diff <= .116 ? .8 : .55;
      if (note.end > note.at) {
        note.held = value;
        note.last = time;
        flash("Hold", lanes[lane]);
      } else scoreNote(value);
    } else if (time >= -hitWindow) {
      streak = 0;
      extra++;
      flash(diff <= hitWindow ? "Other lane" : "Early", "#ffc2c9");
      hud();
    }
  }
  function release(id, cancelled = false) {
    const lane = pressed.get(id);
    if (lane === undefined) return;
    const time = now() - offset / 1000;
    pressed.delete(id);
    const note = notes[cursor];
    if (note?.held && note.lane === lane && !down(lane) && !cancelled) {
      scoreNote(time >= note.end - .115 ? note.held : 0);
    }
  }
  function update() {
    const raw = seconds() - anchor;
    position = Math.max(raw, position);
    schedule(raw);
    const time = position - offset / 1000;
    judge(time);
    if (feedback && position - feedback.at > .46) feedback = null;
    while (sparks.length && position - sparks[0].at > .32) sparks.shift();
    if (time >= length && cursor === notes.length) finish();
  }

  function geometry() {
    const { w, h } = ui;
    const near = Math.min(w * .96, Math.max(h * 1.16, 310));
    const far = near * (w > h ? .47 : .58);
    const horizon = h * .227;
    const line = h - clamp(h * .15, 37, 97);
    const widthAt = y => far + (near - far) * clamp((y - horizon) / (line - horizon), 0, 1);
    const x = (lane, y) => w / 2 + (lane - 2) * widthAt(y) / 4;
    return { horizon, line, widthAt, x, near };
  }
  function tap(p) {
    const width = geometry().widthAt(p.y);
    const lane = clamp(Math.floor(2 + 4 * (p.x - ui.w / 2) / width), 0, 3);
    press(p.id, lane);
  }

  // Keep the skyline and its reflected lights out of the animation loop.
  let city;
  function skyline() {
    const { w, h, canvas } = ui;
    if (city && city.width === canvas.width && city.height === canvas.height) return city;
    city = document.createElement("canvas");
    city.width = canvas.width;
    city.height = canvas.height;
    const pen = city.getContext("2d");
    pen.scale(canvas.width / w, canvas.height / h);
    let seed = 9548;
    function rand() {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const shore = h * .37;
    const unit = Math.min(w, h * 1.5);
    function fill(x, y, width, height, color) {
      pen.fillStyle = color;
      pen.fillRect(x, y, width, height);
    }
    function oval(x, y, radius, color) {
      pen.beginPath();
      pen.arc(x, y, radius, 0, Math.PI * 2);
      pen.fillStyle = color;
      pen.fill();
    }
    const sky = pen.createLinearGradient(0, 0, 0, shore);
    sky.addColorStop(0, "#131238");
    sky.addColorStop(.4, "#423778");
    sky.addColorStop(.76, "#d36b99");
    sky.addColorStop(1, "#ffa777");
    fill(0, 0, w, shore + 1, sky);
    for (let i = 0; i < 95; i++) {
      const x = rand() * w, y = rand() * shore * .72;
      const r = (rand() ** 3) * 1.4 + .4;
      oval(x, y, r, "#fff2d0bd");
      if (r > 1.63) {
        fill(x - r * 2.6, y, r * 5.2, .75, "#fff9d3");
        fill(x, y - r * 2.6, .75, r * 5.2, "#fff9d3");
      }
    }
    const sunX = w * .8, sunY = shore * .51, sunR = Math.min(h * .108, w * .102);
    const glow = pen.createRadialGradient(sunX, sunY, sunR * .3, sunX, sunY, sunR * 2.4);
    glow.addColorStop(0, "#ffbc7bcb");
    glow.addColorStop(1, "#ff6b9a00");
    oval(sunX, sunY, sunR * 2.4, glow);
    oval(sunX, sunY, sunR, "#ffdc92");
    for (let i = 0; i < 5; i++) fill(sunX - sunR * 1.17, sunY + sunR * (.16 + .165 * i),
      sunR * (2.45 + rand()), sunR * .052, "#da7297a8");

    for (let layer = 0; layer < 2; layer++) {
      pen.beginPath();
      pen.moveTo(0, shore);
      for (let x = 0; x < w + unit * .1; x += unit * .07) {
        pen.lineTo(x, shore - (rand() + .4) * h * (.083 - layer * .022));
      }
      pen.lineTo(w, shore);
      pen.fillStyle = layer ? "#44316b" : "#79437c";
      pen.fill();
    }
    const water = pen.createLinearGradient(0, shore, 0, h);
    water.addColorStop(0, "#774e91");
    water.addColorStop(.28, "#302e65");
    water.addColorStop(1, "#0b132c");
    fill(0, shore, w, h - shore, water);
    for (let i = 0; i < 400; i++) {
      const x = rand() * w, depth = rand() ** 2;
      fill(x, shore + depth * (h - shore), (.004 + .06 * rand()) * unit, 1 + depth,
        Math.abs(x - sunX) < sunR * (1.3 - depth) ? "#ffd18d70" : "#b7cbff32");
    }
    // Windows, roof aerials and broken vertical ribbons in the water.
    for (let x = -8; x < w;) {
      const bw = Math.max(10, (.018 + rand() * .04) * unit);
      const bh = (.03 + rand() * .104) * h;
      const roof = shore - bh;
      fill(x, roof, bw, bh, rand() > .6 ? "#2c2851" : "#1d1c42");
      if (rand() < .24) {
        fill(x + bw * .3, roof - bh * .24, 1.5, bh * .24, "#1d1c42");
        oval(x + bw * .3, roof - bh * .24, 1.6, "#ffafa3");
      }
      const light = rand() > .5 ? "#ffb36c" : "#77e5f6";
      const row = Math.max(5, bw / 6);
      for (let y = roof + 4; y < shore - 4; y += row) {
        for (let column = 2; column < bw - row * .7; column += row) {
          if (rand() > .59) fill(x + column, y, row * .44, row * .43, light);
        }
      }
      for (let i = 0; i < 13; i++) {
        fill(x + rand() * bw * .52, shore + bh * rand() * 1.56, bw * rand(), 1.3, light + "62");
      }
      x += bw;
    }
    // Lighthouse, beacon and a timber pier on the left.
    const lx = w * .127, r = Math.min(unit * .029, h * .039);
    const top = shore - r * 5.2;
    pen.beginPath();
    pen.moveTo(lx - r * .79, shore);
    pen.lineTo(lx - r * .42, top);
    pen.lineTo(lx + r * .42, top);
    pen.lineTo(lx + r * .79, shore);
    pen.fillStyle = "#ffecca";
    pen.fill();
    fill(lx - r * .57, top + r, r * 1.14, r * .72, "#ef5c77");
    fill(lx - r * .67, top + 3 * r, r * 1.34, r * .72, "#ef5c77");
    fill(lx - r * .62, top - r, r * 1.24, r * 1.18, "#151935");
    fill(lx - r * .44, top - r * .81, r * .88, r * .67, "#ffd771");
    pen.beginPath();
    pen.moveTo(lx - r * .79, top - r);
    pen.lineTo(lx, top - r * 1.84);
    pen.lineTo(lx + r * .79, top - r);
    pen.fillStyle = "#ff6c79";
    pen.fill();
    const beam = pen.createLinearGradient(lx, 0, lx + w * .4, 0);
    beam.addColorStop(0, "#fffab88c");
    beam.addColorStop(1, "#fff8ae00");
    pen.beginPath();
    pen.moveTo(lx, top - r * .45);
    pen.lineTo(lx + w * .4, top - r * 4.1);
    pen.lineTo(lx + w * .4, top + r * .25);
    pen.fillStyle = beam;
    pen.fill();
    fill(0, shore - r * .21, w * .24, r * .6, "#101439");
    for (let x = 0; x < w * .24; x += 1.25 * r) {
      fill(x, shore, r * .28, r * 1.45, "#141738");
      oval(x + r * .12, shore - r * .28, r * .13, "#fff5b0");
    }
    return city;
  }

  function block(x, y, width, height, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    c.fill();
  }
  function stripe(board, from, to, top, bottom, color) {
    c.beginPath();
    c.moveTo(board.x(from, top), top);
    c.lineTo(board.x(to, top), top);
    c.lineTo(board.x(to, bottom), bottom);
    c.lineTo(board.x(from, bottom), bottom);
    c.fillStyle = color;
    c.fill();
  }
  function text(value, x, y, size, color) {
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "900 " + size + "px system-ui, sans-serif";
    c.fillStyle = color;
    c.fillText(value, x, y);
  }
  function draw() {
    const { w, h } = ui;
    const board = geometry();
    const { x, widthAt, near, horizon, line } = board;
    const scene = skyline();
    c.drawImage(scene, 0, 0, w, h);
    const time = ui.playing || result ? position - offset / 1000 : -.3;
    const pulse = ui.reduceMotion ? .6 : (1 - (time / beat - Math.floor(time / beat))) ** 2;
    const yAt = at => {
      const t = clamp(1 - (at - time) / approach, 0, 1.1);
      return horizon + (line - horizon) * (t * .72 + t * t * .28);
    };
    stripe(board, -.035, 4.035, horizon, line, "#0c102ce6");
    for (let i = 0; i < 4; i++) {
      const lit = down(i);
      stripe(board, i + .022, i + .978, horizon, line, lanes[i] + (lit ? "52" : "0c"));
      for (let j = 0; j < 2; j++) {
        const start = i + (j ? .98 : 0);
        stripe(board, start, start + .021, horizon, line, lanes[i] + (lit ? "ee" : "7b"));
      }
    }
    for (let i = Math.ceil(time / beat); i * beat < time + approach; i++) {
      const at = i * beat;
      const y = yAt(at);
      c.fillStyle = i % 4 ? "#e2e5ff27" : "#e2e5ff50";
      c.fillRect(x(0, y), y, widthAt(y), i % 4 ? 1 : 2);
    }

    const tileH = clamp(h * .106, 29, 68);
    const padW = near / 4 - 5;
    for (let i = 0; i < 4; i++) {
      const lit = down(i);
      const left = x(i, line) + 2.5;
      block(left, line + 4, padW, tileH, 10, lit ? lanes[i] : "#090e25");
      block(left, line + 4, padW, tileH - 3, 9, lit ? "#ffffff72" : lanes[i] + "38");
      block(left, line - 3, padW, 6, 3, lanes[i]);
      text(letters[i], x(i + .5, line), line + tileH * .5 + 3, Math.min(26, tileH * .58), lit ? "#132340" : lanes[i]);
    }
    c.fillStyle = "rgba(255,255,255," + (.35 + pulse * .55) + ")";
    c.fillRect(x(0, line), line - 1, near, 2);

    // Draw tails behind the heads. White centers keep notes legible on every lane.
    for (let i = cursor; i < notes.length; i++) {
      const n = notes[i];
      if (n.at > time + approach) break;
      const y = n.held ? line : yAt(n.at);
      const color = lanes[n.lane];
      const width = widthAt(y) * .193;
      const height = Math.min(clamp(h * .043, 11, 28), width * .37);
      const cx = x(n.lane + .5, y);
      if (n.end > n.at) {
        const tail = yAt(n.end);
        stripe(board, n.lane + .27, n.lane + .73, tail, y, color + (n.held ? "ed" : "88"));
        stripe(board, n.lane + .47, n.lane + .53, tail, y, "#ffffff9a");
        const tip = widthAt(tail) * .125;
        block(x(n.lane + .5, tail) - tip / 2, tail - 2, tip, 6, 3, color);
      }
      block(cx - width * .5 - 2, y - height * .5 - 2, width + 4, height + 6, 9, "#080d2d");
      block(cx - width * .5, y - height * .5, width, height, 7, color);
      block(cx - width * .42, y - height * .34, width * .84, height * .25, 5, "#ffffffdf");
      if (height > 16) {
        const label = n.end > n.at ? "HOLD" : letters[n.lane];
        text(label, cx, y + 2.6, Math.min(height * .58, width / label.length), "#191841");
      }
    }
    for (const spark of sparks) {
      const t = (position - spark.at) / .32;
      c.globalAlpha = Math.max(0, 1 - t);
      for (let j = -3; j <= 3; j++) {
        const cx = x(spark.lane + .5, line) + j * t * padW * .2;
        block(cx, line - 10 - t * (1.6 - Math.abs(j) * .28) * tileH, 5, 6, 2, spark.color);
      }
      c.globalAlpha = 1;
    }
    if (!ui.playing) return;
    block(0, 0, w, 5, 0, "#181329");
    block(0, 0, w * clamp(time / length, 0, 1), 5, 0, lanes[2]);
    const freeze = position - (seconds() - anchor);
    const countdown = freeze > .03 ? Math.ceil(freeze / beat) : time < -.12 ? Math.ceil(-position / beat) : 0;
    const label = countdown > 0 ? "Ready   " + countdown : feedback?.label || song.name;
    const size = clamp(Math.min(h * .052, w * .071), 15, 34);
    const cy = h * .115;
    const wide = Math.min(w * .66, size * 7.2);
    block((w - wide) / 2, cy - .82 * size, wide, size * 1.65, size * .8, "#10132ebd");
    text(label, w / 2, cy, size, feedback?.color || "#fff4d7");
  }

  ui.run({
    menu, start, help, update, draw, pause, resume, down: tap,
    up: (p, cancelled) => release(p.id, cancelled),
    key(code) {
      const col = keys.indexOf(code);
      if (col !== -1) press(code, col % 4);
    },
    release: code => release(code),
    clear() { pressed.clear(); },
    soundChanged(on) {
      if (on && ui.playing) cue(position);
      else silence();
    }
  });
})();
