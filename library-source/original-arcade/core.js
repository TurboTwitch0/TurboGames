/* TurboGames Original Arcade — shared canvas game shell. */
(function () {
  "use strict";
  const W = 960, H = 600;
  const TGO = {
    W, H, games: {}, keys: {},
    S: { score: 0, best: 0, over: false, won: false, newBest: false, msg: "", paused: false, time: 0, mode: "classic" }
  };
  window.TGO = TGO;
  TGO.def = function (game) { TGO.games[game.id] = game; };
  TGO.key = (...names) => names.some(name => TGO.keys[String(name).toLowerCase() === "space" ? " " : String(name).toLowerCase()]);
  TGO.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /* Seeded gameplay randomness for Challenge a Friend. Ordinary games keep Math.random. */
  function hashSeed(text) {
    let h = 2166136261 >>> 0;
    const value = String(text || "0");
    for (let i = 0; i < value.length; i += 1) {
      h ^= value.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function makeSeededRandom(seed) {
    let a = hashSeed(seed) || 1;
    return function nextRandom() {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  let seededRandom = null;
  function gameplayRandom() { return seededRandom ? seededRandom() : Math.random(); }
  function visualRandom(a, b) { return b === undefined ? Math.random() * a : a + Math.random() * (b - a); }
  TGO.rand = (a, b) => (b === undefined ? gameplayRandom() * a : a + gameplayRandom() * (b - a));
  TGO.ri = (a, b) => Math.floor(TGO.rand(a, b + 1));
  TGO.pick = list => list[Math.floor(gameplayRandom() * list.length)];
  TGO.hit = (ax, ay, ar, bx, by, br) => Math.hypot(ax - bx, ay - by) < ar + br;
  TGO.roundRect = function (ctx, x, y, w, h, r) {
    const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  };
  TGO.text = function (ctx, value, x, y, size, color, align, weight) {
    ctx.save();
    ctx.font = `${weight || 700} ${size}px "Trebuchet MS", system-ui, sans-serif`;
    ctx.textAlign = align || "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color || "#f4f7fb";
    ctx.fillText(String(value), x, y);
    ctx.restore();
  };

  let game, state, canvas, ctx, wrap, stage, overlay, lastTime = 0, raf = 0;
  let pointer = { x: W / 2, y: H / 2, down: false };

  /* Performance Center settings for this shared original-game engine. */
  const mediaReduceQuery = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)"); } catch { return null; } })();
  const mediaReduce = Boolean(mediaReduceQuery?.matches);
  const perf = { preset: "balanced", frameLimit: 0, graphics: "high", qualityScale: 1, particles: "full", particleRate: 1, reducedMotion: false, backgroundPause: true, audio: "balanced", maxVoices: 8 };
  let reducedMotion = mediaReduce;
  const perfState = { drawnFrames: 0, activeVoices: 0 };
  const publishedState = { supported: true, engine: "original-arcade" };
  window.__TURBO_PERF_STATE__ = publishedState;
  function sanitizePerf(config) {
    const next = { ...perf };
    if (!config || typeof config !== "object") return next;
    if ([0, 30, 60].includes(Number(config.frameLimit))) next.frameLimit = Number(config.frameLimit);
    if (["low", "medium", "high"].includes(config.graphics)) next.graphics = config.graphics;
    if (Number.isFinite(config.qualityScale) && config.qualityScale >= 0.4 && config.qualityScale <= 1.5) next.qualityScale = config.qualityScale;
    if (["full", "reduced", "off"].includes(config.particles)) {
      next.particles = config.particles;
      next.particleRate = config.particles === "off" ? 0 : config.particles === "reduced" ? 0.5 : 1;
    }
    if (typeof config.reducedMotion === "boolean") next.reducedMotion = config.reducedMotion;
    if (typeof config.backgroundPause === "boolean") next.backgroundPause = config.backgroundPause;
    if (["minimal", "balanced", "full"].includes(config.audio)) next.audio = config.audio;
    if (Number.isFinite(config.maxVoices) && config.maxVoices >= 0) next.maxVoices = config.maxVoices;
    if (typeof config.preset === "string" && /^[a-z-]{3,24}$/.test(config.preset)) next.preset = config.preset;
    return next;
  }
  function publishPerfState() {
    if (!Object.keys(publishedState).length || publishedState.preset === undefined) {
      Object.assign(publishedState, { supported: true, engine: "original-arcade" });
    }
    Object.assign(publishedState, {
      preset: perf.preset, frameLimit: perf.frameLimit, graphics: perf.graphics, qualityScale: perf.qualityScale,
      particles: perf.particles, reducedMotion, backgroundPause: perf.backgroundPause, audio: perf.audio,
      maxVoices: perf.maxVoices,
      canvasWidth: canvas ? canvas.width : 0, canvasHeight: canvas ? canvas.height : 0,
      drawnFrames: perfState.drawnFrames, activeVoices: activeVoices,
      paused: Boolean(TGO.S?.paused), hiddenPaused: Boolean(perf.backgroundPause && document.hidden)
    });
  }
  function applyPerfConfig(config) {
    const next = sanitizePerf(config);
    Object.assign(perf, next);
    reducedMotion = Boolean(perf.reducedMotion) || mediaReduce;
    lastTime = 0;
    if (canvas && stage) fitCanvas();
    publishPerfState();
  }
  Object.assign(perf, sanitizePerf(window.__TURBO_PERFORMANCE_CONFIG__ || window.__TURBOGAMES_CONFIG__?.performance));
  reducedMotion = Boolean(perf.reducedMotion) || mediaReduce;
  TGO.perf = perf;
  try {
    mediaReduceQuery?.addEventListener?.("change", event => {
      if (!perf.reducedMotion) { reducedMotion = event.matches; lastTime = 0; }
    });
  } catch { /* Older browsers have no change listener. */ }
  let menuOpen = true, captureMode = false, shake = 0, muted = false, started = false;
  let party = null, partySent = false;
  let challenge = null, challengeSent = false, challengeForced = false;
  let ghostSamples = [], ghostTrack = null, ghostIndex = 0;
  const GHOST_GAMES = ["top-down-racer", "lane-rush", "alpine-slalom"];
  const GHOST_HZ = 8;

  function bestKey(modeId) {
    if (!modeId || modeId === "classic" || modeId === "default") return "turbo-original-best:" + game.id;
    return "turbo-original-best:" + game.id + ":" + modeId;
  }
  function loadBest(modeId) { try { return Number(localStorage.getItem(bestKey(modeId))) || 0; } catch { return 0; } }
  function loadOverallBest() {
    let best = loadBest();
    try {
      for (const m of game.modes || []) best = Math.max(best, loadBest(m.id));
      const raw = localStorage.getItem("turbo-original-stats:" + game.id);
      if (raw) best = Math.max(best, Number(JSON.parse(raw).bestScore) || 0);
    } catch {}
    return best;
  }
  function saveBest() {
    try {
      const score = Math.floor(TGO.S.score);
      if (score > loadBest(TGO.S.mode)) localStorage.setItem(bestKey(TGO.S.mode), String(score));
      if (TGO.S.mode !== "classic" && TGO.S.mode !== "default" && score > loadBest()) localStorage.setItem(bestKey(), String(score));
      const key = "turbo-original-stats:" + game.id;
      const stats = JSON.parse(localStorage.getItem(key) || "{}");
      stats.bestScore = Math.max(Number(stats.bestScore) || 0, score);
      stats.plays = Number(stats.plays) || 0;
      stats.wins = Number(stats.wins) || 0;
      localStorage.setItem(key, JSON.stringify(stats));
    } catch {}
  }
  function bumpStat(field) {
    try {
      const key = "turbo-original-stats:" + game.id;
      const stats = JSON.parse(localStorage.getItem(key) || "{}");
      stats[field] = (Number(stats[field]) || 0) + 1;
      localStorage.setItem(key, JSON.stringify(stats));
    } catch {}
  }

  /* ---------- Progress storage helpers for unlocks and records ---------- */
  TGO.load = function (key, fallback) {
    try {
      const raw = localStorage.getItem("turbo-original-data:" + game.id + ":" + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  };
  TGO.save = function (key, value) {
    try { localStorage.setItem("turbo-original-data:" + game.id + ":" + key, JSON.stringify(value)); } catch {}
  };

  /* ---------- Sound effects (synthesised, no files) ---------- */
  let audio = null;
  let activeVoices = 0;
  try { muted = localStorage.getItem("turbo-original-mute") === "1"; } catch {}
  function audioCtx() {
    if (muted) return null;
    if (!audio) {
      try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
    }
    try { if (audio.state === "suspended") audio.resume(); } catch {}
    return audio;
  }
  const SOUNDS = {
    click:  [[520, 0.05, "square", 0.035]],
    select: [[440, 0.05, "triangle", 0.05], [660, 0.07, "triangle", 0.05, 0]],
    move:   [[300, 0.04, "square", 0.025]],
    hit:    [[680, 0.07, "triangle", 0.06], [880, 0.06, "sine", 0.04]],
    score:  [[720, 0.07, "triangle", 0.055], [960, 0.09, "triangle", 0.055, 0.06]],
    coin:   [[988, 0.06, "square", 0.04], [1319, 0.12, "square", 0.04, 0.05]],
    jump:   [[320, 0.08, "triangle", 0.055, 620]],
    bounce: [[220, 0.05, "square", 0.04, 320]],
    power:  [[440, 0.08, "sawtooth", 0.04, 880], [660, 0.12, "triangle", 0.05, 1320, 0.07]],
    hurt:   [[220, 0.12, "sawtooth", 0.07, 90]],
    explode:[[160, 0.16, "sawtooth", 0.07, 40], [90, 0.2, "square", 0.05, 30, 0.03]],
    shoot:  [[880, 0.05, "square", 0.035, 440]],
    shift:  [[520, 0.06, "triangle", 0.05], [780, 0.08, "triangle", 0.05, 0.04]],
    tick:   [[1100, 0.03, "square", 0.025]],
    win:    [[523, 0.12, "triangle", 0.06], [659, 0.12, "triangle", 0.06, 0.11], [784, 0.12, "triangle", 0.06, 0.22], [1047, 0.26, "triangle", 0.06, 0.33]],
    lose:   [[392, 0.16, "sawtooth", 0.05], [311, 0.18, "sawtooth", 0.05, 0.14], [233, 0.3, "sawtooth", 0.05, 0.3]]
  };
  TGO.sfx = function (name, pitch) {
    const ac = audioCtx();
    if (!ac) return;
    const sourceNotes = SOUNDS[name] || SOUNDS.click;
    const notes = perf.audio === "minimal" ? sourceNotes.slice(0, 1) : sourceNotes;
    const mul = pitch ? Math.pow(2, TGO.clamp(pitch, -12, 12) / 12) : 1;
    try {
      let at = ac.currentTime;
      for (const [freq, dur, type, vol, slide, delay] of notes) {
        if (perf.maxVoices > 0 && activeVoices >= perf.maxVoices) break;
        const start = at + (delay || 0);
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = type || "triangle";
        osc.frequency.setValueAtTime(freq * mul, start);
        if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slide * mul), start + dur);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(vol || 0.05, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain).connect(ac.destination);
        activeVoices += 1;
        osc.onended = () => {
          activeVoices = Math.max(0, activeVoices - 1);
          publishedState.activeVoices = activeVoices;
        };
        osc.start(start); osc.stop(start + dur + 0.03);
      }
      publishedState.activeVoices = activeVoices;
    } catch {}
  };
  TGO.toggleMute = function () {
    muted = !muted;
    try { localStorage.setItem("turbo-original-mute", muted ? "1" : "0"); } catch {}
    const btn = wrap && wrap.querySelector("#tgo-mute");
    if (btn) { btn.textContent = muted ? "🔇" : "🔊"; btn.setAttribute("aria-label", muted ? "Turn sound on" : "Mute sound"); }
    if (!muted) TGO.sfx("select");
    return muted;
  };
  TGO.isMuted = () => muted;

  /* ---------- Particles, floating text and screen shake ---------- */
  TGO.fx = function (s, x, y, color, count, opt) {
    if (!s || !s.fx) { if (s) s.fx = []; else return; }
    if (perf.particleRate <= 0) return;
    const o = opt || {};
    const n = Math.max(1, Math.round((count || 8) * perf.particleRate));
    for (let i = 0; i < n; i++) {
      const a = o.angle !== undefined ? o.angle + visualRandom(-(o.spread ?? 0.6), o.spread ?? 0.6) : visualRandom(Math.PI * 2);
      const sp = visualRandom(o.min ?? 40, o.max ?? 220);
      const life = visualRandom(o.lifeMin ?? 0.25, o.lifeMax ?? 0.6);
      s.fx.push({
        x: x + visualRandom(-3, 3), y: y + visualRandom(-3, 3),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life, max: life, color: color || "#d6ff64",
        size: o.size ?? visualRandom(2, 5), gravity: o.gravity ?? 140
      });
    }
    if (s.fx.length > 280) s.fx.splice(0, s.fx.length - 280);
  };
  TGO.float = function (s, label, x, y, color) {
    if (!s) return;
    if (!s.floats) s.floats = [];
    s.floats.push({ label: String(label), x, y, color: color || "#d6ff64", life: 0.9, max: 0.9 });
    if (s.floats.length > 24) s.floats.shift();
  };
  TGO.shake = function (amount) { if (reducedMotion) return; shake = Math.min(20, Math.max(shake, amount || 5)); };
  function stepEffects(s, dt) {
    if (!s) return;
    if (s.fx && s.fx.length) {
      for (const p of s.fx) {
        p.life -= dt; p.vy += p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= Math.pow(0.12, dt);
      }
      s.fx = s.fx.filter(p => p.life > 0);
    }
    if (s.floats && s.floats.length) {
      for (const f of s.floats) { f.life -= dt; f.y -= 42 * dt; }
      s.floats = s.floats.filter(f => f.life > 0);
    }
  }
  function drawEffects(s, c) {
    if (!s) return;
    if (s.fx) for (const p of s.fx) {
      const a = Math.max(0, p.life / p.max);
      c.globalAlpha = a; c.fillStyle = p.color;
      c.beginPath(); c.arc(p.x, p.y, Math.max(0.6, p.size * a), 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    if (s.floats) for (const f of s.floats) {
      const a = Math.max(0, f.life / f.max);
      c.globalAlpha = Math.min(1, a * 1.6);
      TGO.text(c, f.label, f.x, f.y, 18 + (1 - a) * 6, f.color, "center", 800);
    }
    c.globalAlpha = 1;
  }

  TGO.modeDef = function (id) {
    const list = game.modes || [];
    return list.find(m => m.id === id) || { id: id || "classic", label: id || "Classic" };
  };

  TGO.end = function (message, opts) {
    if (TGO.S.over || menuOpen) return;
    TGO.S.over = true;
    TGO.S.won = !!(opts && opts.won);
    TGO.S.msg = message || `Game over — score ${Math.floor(TGO.S.score)}`;
    const score = Math.floor(TGO.S.score);
    const prevOverall = loadOverallBest();
    const prevMode = loadBest(TGO.S.mode);
    TGO.S.newBest = score > prevOverall || (score > 0 && score > prevMode && TGO.S.mode === "classic");
    if (score > TGO.S.best) TGO.S.best = score;
    TGO.S.best = Math.max(loadOverallBest(), TGO.S.best, score);
    saveBest();
    bumpStat(TGO.S.won ? "wins" : "plays");
    TGO.sfx(TGO.S.won ? "win" : "lose");
    showOverlay();
    if (party) sendPartyResult();
    if (challenge) sendChallengeResult();
  };

  /* ---------- Party Cup result bridge (inactive outside a Party Cup turn) ---------- */
  function postParty(payload) {
    if (!party) return;
    try { window.parent.postMessage(payload, "*"); } catch {}
  }
  function sendPartyResult() {
    if (!party || partySent) return;
    partySent = true;
    postParty({
      type: "turbogames:party-result",
      token: party.token,
      gameId: game.id,
      mode: TGO.S.mode,
      score: Math.max(0, Math.floor(Number(TGO.S.score) || 0)),
      won: !!TGO.S.won,
      time: Math.round((Number(TGO.S.time) || 0) * 100) / 100,
      message: String(TGO.S.msg || "")
    });
  }
  /* ---------- Challenge a Friend result bridge (inactive outside a challenge) ---------- */
  function bytesToBase64Url(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function base64UrlToBytes(text) {
    try {
      const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return bytes;
    } catch { return null; }
  }
  function encodeGhost(samples) {
    if (!samples || !samples.length) return "";
    const count = Math.min(samples.length, 1200);
    const bytes = new Uint8Array(4 + count * 6);
    bytes[0] = 1; bytes[1] = GHOST_HZ; bytes[2] = count & 255; bytes[3] = (count >> 8) & 255;
    let prevT = Number(samples[0].t) || 0;
    for (let i = 0; i < count; i += 1) {
      const sample = samples[i];
      const t = Number(sample.t) || 0;
      const dt = Math.max(0, Math.min(255, Math.round((t - prevT) * GHOST_HZ)));
      prevT = t;
      const off = 4 + i * 6;
      bytes[off] = dt;
      const x = Math.max(0, Math.min(960, Math.round(sample.x)));
      const y = Math.max(0, Math.min(600, Math.round(sample.y)));
      bytes[off + 1] = x & 255; bytes[off + 2] = (x >> 8) & 255;
      bytes[off + 3] = y & 255; bytes[off + 4] = (y >> 8) & 255;
      bytes[off + 5] = sample.a & 255;
    }
    return "g1:" + bytesToBase64Url(bytes);
  }
  function decodeGhost(code) {
    if (typeof code !== "string" || !code.startsWith("g1:") || code.length > 20000) return null;
    const bytes = base64UrlToBytes(code.slice(3));
    if (!bytes || bytes.length < 4 || bytes[0] !== 1) return null;
    const hz = bytes[1];
    if (hz < 1 || hz > 20) return null;
    const count = bytes[2] | (bytes[3] << 8);
    if (count < 1 || count > 1200 || bytes.length !== 4 + count * 6) return null;
    const samples = [];
    let t = 0;
    for (let i = 0; i < count; i += 1) {
      const off = 4 + i * 6;
      t += bytes[off] / hz;
      const x = bytes[off + 1] | (bytes[off + 2] << 8);
      const y = bytes[off + 3] | (bytes[off + 4] << 8);
      const raw = bytes[off + 5];
      samples.push({ t, x, y, raw, angle: (raw / 255) * Math.PI * 2, boost: raw > 0 });
    }
    return { hz, samples };
  }
  function ghostAngleFor(s) {
    if (game.id === "top-down-racer") {
      const raw = Number(s.a) || 0;
      const norm = ((raw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      return Math.round((norm / (Math.PI * 2)) * 255) & 255;
    }
    if (game.id === "lane-rush") return s.boosting ? 1 : 0;
    return 0;
  }
  function recordGhost(s) {
    if (!challenge || !s || typeof s.x !== "number" || typeof s.y !== "number") return;
    if (!GHOST_GAMES.includes(game.id) || ghostSamples.length >= 1200) return;
    const last = ghostSamples[ghostSamples.length - 1];
    if (!last) {
      ghostSamples.push({ t: 0, x: s.x, y: s.y, a: ghostAngleFor(s) });
      return;
    }
    if (TGO.S.time - last.t >= 1 / GHOST_HZ - 0.001) {
      ghostSamples.push({ t: TGO.S.time, x: s.x, y: s.y, a: ghostAngleFor(s) });
    }
  }
  function drawGhost(s) {
    if (!ghostTrack || !samplesReady() || !state) return;
    const samples = ghostTrack.samples;
    if (!samples || !samples.length) return;
    const time = Number(TGO.S.time) || 0;
    while (ghostIndex + 1 < samples.length && samples[ghostIndex + 1].t <= time) ghostIndex += 1;
    const a = samples[ghostIndex];
    if (time > a.t + 1.5) return;
    const b = samples[ghostIndex + 1] || a;
    const span = b.t - a.t;
    const k = span > 0 ? TGO.clamp((time - a.t) / span, 0, 1) : 0;
    const x = a.x + (b.x - a.x) * k;
    const y = a.y + (b.y - a.y) * k;
    ctx.save();
    ctx.globalAlpha = 0.55;
    if (game.id === "top-down-racer") {
      ctx.translate(x, y);
      ctx.rotate(a.angle + (b.angle - a.angle) * k);
      ctx.fillStyle = "#6ee7f2";
      TGO.roundRect(ctx, -20, -13, 40, 26, 8); ctx.fill();
      ctx.fillStyle = "#0b1018";
      TGO.roundRect(ctx, 2, -10, 16, 20, 5); ctx.fill();
    } else if (game.id === "lane-rush") {
      if (a.boost) {
        ctx.fillStyle = "#ffb86b";
        ctx.beginPath(); ctx.moveTo(x - 24, y + 54); ctx.lineTo(x, y + 96); ctx.lineTo(x + 24, y + 54); ctx.fill();
      }
      ctx.fillStyle = "#6ee7f2";
      TGO.roundRect(ctx, x - 30, y - 54, 60, 108, 15); ctx.fill();
      ctx.fillStyle = "#0b1018";
      TGO.roundRect(ctx, x - 19, y - 28, 38, 30, 6); ctx.fill();
    } else {
      ctx.fillStyle = "#6ee7f2";
      ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.fill();
      ctx.fillStyle = "#0b1018";
      ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.9;
    TGO.text(ctx, "GHOST", x, y - 36, 11, "#6ee7f2", "center", 800);
    ctx.restore();
  }
  function samplesReady() { return ghostTrack && ghostTrack.samples && ghostTrack.samples.length > 0; }
  function sendChallengeResult() {
    if (!challenge || challengeSent) return;
    challengeSent = true;
    const ghost = GHOST_GAMES.includes(game.id) ? encodeGhost(ghostSamples) : "";
    try {
      window.parent.postMessage({
        type: "turbogames:challenge-result",
        token: challenge.token,
        gameId: game.id,
        mode: TGO.S.mode,
        seed: challenge.seed,
        score: Math.max(0, Math.floor(Number(TGO.S.score) || 0)),
        time: Math.round((Number(TGO.S.time) || 0) * 100) / 100,
        won: !!TGO.S.won,
        completed: !challengeForced && !!TGO.S.won,
        forced: challengeForced,
        message: String(TGO.S.msg || ""),
        ghost
      }, "*");
    } catch {}
  }
  TGO.win = function (message) { TGO.end(message, { won: true }); };
  TGO.add = function (n) {
    TGO.S.score += n || 1;
    if (TGO.S.score > TGO.S.best) TGO.S.best = Math.floor(TGO.S.score);
  };
  TGO.overlay = false;

  function modeMenu() {
    if (!game.modes || game.modes.length <= 1) return null;
    return game.modes;
  }

  function showMenu() {
    if (!overlay) return;
    releaseInputs();
    menuOpen = true;
    overlay.hidden = false;
    overlay.innerHTML = "";
    const card = document.createElement("div");
    card.className = "tgo-overlay-card tgo-menu-card";
    const title = document.createElement("strong");
    title.textContent = game.title;
    card.append(title);
    if (TGO.S.best > 0) {
      const best = document.createElement("span");
      best.className = "tgo-best-line";
      best.textContent = `Personal best: ${Math.floor(TGO.S.best)}`;
      card.append(best);
    }
    const controls = document.createElement("span");
    controls.textContent = game.controls || "";
    card.append(controls);
    const tut = game.tutorial;
    if (tut && tut.length) {
      const list = document.createElement("ul");
      list.className = "tgo-tutorial";
      for (const line of tut) { const li = document.createElement("li"); li.textContent = line; list.append(li); }
      card.append(list);
    }
    const row = document.createElement("div");
    row.className = "tgo-menu-row";
    const modes = modeMenu() || [{ id: "classic", label: "Play", desc: "" }];
    for (const m of modes) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tgo-mode-btn";
      btn.textContent = m.label || m.id;
      if (m.desc) btn.title = m.desc;
      btn.addEventListener("click", () => { TGO.sfx("select"); reset(m.id); });
      row.append(btn);
      if (m.desc) {
        const desc = document.createElement("span");
        desc.className = "tgo-mode-desc";
        desc.textContent = m.desc;
        row.append(desc);
      }
    }
    card.append(row);
    overlay.append(card);
    overlay.classList.remove("is-paused");
  }

  function showOverlay() {
    if (!overlay) return;
    overlay.hidden = false;
    overlay.innerHTML = "";
    const card = document.createElement("div");
    card.className = "tgo-overlay-card";
    if (TGO.S.paused && !TGO.S.over) {
      const head = document.createElement("strong");
      head.textContent = "Paused";
      const note = document.createElement("span");
      note.textContent = "Press P or Resume to continue.";
      card.append(head, note);
      const resume = document.createElement("button");
      resume.type = "button"; resume.textContent = "Resume";
      resume.addEventListener("click", () => togglePause());
      const again = document.createElement("button");
      again.type = "button"; again.className = "tgo-btn-alt"; again.textContent = "Restart";
      again.addEventListener("click", () => reset());
      const row = document.createElement("div");
      row.className = "tgo-menu-row";
      row.append(resume, again);
      card.append(row);
    } else {
      const head = document.createElement("strong");
      head.textContent = TGO.S.won ? "You win!" : "Round over";
      if (TGO.S.won) head.style.color = "#d6ff64";
      const msg = document.createElement("span");
      msg.textContent = TGO.S.msg;
      card.append(head, msg);
      const scoreLine = document.createElement("span");
      scoreLine.className = "tgo-best-line";
      scoreLine.textContent = `Score ${Math.floor(TGO.S.score)} · Best ${Math.floor(TGO.S.best)}` + (TGO.S.newBest ? " · New best!" : "");
      card.append(scoreLine);
      const row = document.createElement("div");
      row.className = "tgo-menu-row";
      const again = document.createElement("button");
      again.type = "button";
      again.textContent = "Play again";
      again.addEventListener("click", () => reset());
      row.append(again);
      const list = modeMenu();
      if (list) {
        const change = document.createElement("button");
        change.type = "button"; change.className = "tgo-btn-alt"; change.textContent = "Change mode";
        change.addEventListener("click", () => showMenu());
        row.append(change);
      } else {
        const menu = document.createElement("button");
        menu.type = "button"; menu.className = "tgo-btn-alt"; menu.textContent = "Main menu";
        menu.addEventListener("click", () => showMenu());
        row.append(menu);
      }
      card.append(row);
    }
    overlay.append(card);
  }
  function hideOverlay() { if (overlay) overlay.hidden = true; }

  function reset(modeId) {
    if (!game) return;
    releaseInputs();
    partySent = false;
    challengeSent = false;
    challengeForced = false;
    state = {};
    TGO.S.score = 0; TGO.S.time = 0; TGO.S.over = false; TGO.S.won = false; TGO.S.newBest = false;
    TGO.S.msg = ""; TGO.S.paused = false;
    if (modeId) TGO.S.mode = modeId;
    else if (!TGO.S.mode) TGO.S.mode = (game.modes && game.modes[0] && game.modes[0].id) || "classic";
    seededRandom = challenge ? makeSeededRandom(challenge.seed) : null;
    ghostIndex = 0;
    ghostSamples = [];
    shake = 0; menuOpen = false;
    overlay.classList.remove("is-paused");
    TGO.sfx("click");
    if (game.reset) game.reset(state, TGO.S.mode); else if (game.init) game.init(state, TGO.S.mode);
    if (challenge && GHOST_GAMES.includes(game.id)) recordGhost(state);
    saveBest();
    bumpStat("started");
    hideOverlay();
    syncHud();
  }

  function syncHud() {
    if (!wrap) return;
    const score = wrap.querySelector("#tgo-score");
    const best = wrap.querySelector("#tgo-best");
    const pause = wrap.querySelector("#tgo-pause");
    const mode = wrap.querySelector("#tgo-mode");
    const mute = wrap.querySelector("#tgo-mute");
    if (score) score.textContent = String(Math.floor(TGO.S.score));
    if (best) best.textContent = String(Math.floor(TGO.S.best));
    if (pause) pause.textContent = TGO.S.paused ? "Resume" : "Pause";
    if (mode) {
      const list = modeMenu();
      if (list) { mode.hidden = false; const md = TGO.modeDef(TGO.S.mode); mode.textContent = md.short || md.label || "Mode"; }
      else mode.hidden = true;
    }
    if (mute) mute.textContent = muted ? "🔇" : "🔊";
  }

  // If focus leaves the game, keyup may go to the player or another tab.
  // Release both polled keys and controls latched in individual games.
  function releaseInputs() {
    const playing = state && !menuOpen && !TGO.S.paused && !TGO.S.over;
    for (const key of Object.keys(TGO.keys)) {
      if (TGO.keys[key] && playing && game.key) game.key(state, key, false, false);
    }
    TGO.keys = {};
    if (pointer.down && playing && game.up) game.up(state, pointer);
    pointer.down = false;
    wrap.querySelectorAll("#tgo-touch .down").forEach(button => button.classList.remove("down"));
  }

  function setKey(name, down, repeat) {
    const k = String(name).toLowerCase() === "space" ? " " : String(name).toLowerCase();
    if (down) audioCtx();
    if (menuOpen) {
      if (down && !repeat && (k === "enter" || k === " ")) {
        const list = modeMenu();
        reset(list ? list[0].id : "classic");
      }
      return;
    }
    if (down && TGO.S.over) {
      if (!repeat && (k === "enter" || k === "r")) reset();
      return;
    }
    if (k === "r" && down && !repeat) { reset(); return; }
    if (k === "p" && down && !repeat) { togglePause(); return; }
    if (TGO.S.paused) return;
    TGO.keys[k] = down;
    if (game.key) game.key(state, k, down, repeat);
    if (down && !repeat && game.press) game.press(state, k);
  }
  function togglePause() {
    if (TGO.S.over || menuOpen) return;
    if (!TGO.S.paused) releaseInputs();
    TGO.S.paused = !TGO.S.paused;
    if (TGO.S.paused) showOverlay(); else hideOverlay();
    syncHud();
    publishPerfState();
  }

  function toVirtual(event) {
    const r = canvas.getBoundingClientRect();
    return { x: TGO.clamp(((event.clientX - r.left) / r.width) * W, 0, W), y: TGO.clamp(((event.clientY - r.top) / r.height) * H, 0, H) };
  }

  function buildDom() {
    const style = document.createElement("style");
    style.textContent = `
      html,body{margin:0;height:100%;background:#080b10;overflow:hidden;font-family:"Trebuchet MS",system-ui,sans-serif;color:#f4f7fb}
      #tgo-wrap{height:100%;display:flex;flex-direction:column;background:radial-gradient(circle at 50% 20%,#132132,#080b10 72%)}
      #tgo-hud{display:flex;align-items:center;gap:8px;padding:7px 12px;background:#0d121bf2;border-bottom:1px solid #263244;min-height:44px;box-sizing:border-box;flex-wrap:nowrap}
      #tgo-title{font-weight:800;font-size:14px;letter-spacing:.4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
      #tgo-wrap.is-party #tgo-hud{border-bottom:3px solid var(--party-color,#d6ff64)}
      #tgo-wrap.is-party #tgo-best-stat{display:none}
      #tgo-wrap.is-challenge #tgo-hud{border-bottom:3px solid var(--challenge-color,#6ee7f2)}
      #tgo-wrap.is-challenge #tgo-best-stat{display:none}
      .tgo-stat{display:flex;align-items:center;gap:5px;font:700 11px ui-monospace,Consolas,monospace;color:#9fb0c7;white-space:nowrap}
      .tgo-stat b{color:#d6ff64;font-size:13px}
      #tgo-hud button{min-height:34px;padding:0 11px;border:1px solid #35445a;border-radius:9px;background:#172131;color:#f4f7fb;font:700 11px inherit;cursor:pointer}
      #tgo-hud button:hover{border-color:#d6ff64;color:#d6ff64}
      #tgo-mode{max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #tgo-stage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:8px;box-sizing:border-box}
      canvas{display:block;max-width:100%;max-height:100%;box-sizing:border-box;background:#0d131d;border:1px solid #243247;border-radius:14px;box-shadow:0 14px 40px #0008;touch-action:none;user-select:none;-webkit-user-select:none}
      #tgo-overlay{position:absolute;inset:0;display:grid;place-items:center;background:#060910c4;backdrop-filter:blur(3px);z-index:20;padding:16px;overflow:auto}
      #tgo-overlay[hidden]{display:none}
      .tgo-overlay-card{display:grid;gap:10px;justify-items:center;max-width:460px;width:100%;box-sizing:border-box;max-height:100%;overflow:auto;padding:22px 26px;border:1px solid #34455d;border-radius:18px;background:#111927f2;text-align:center;box-shadow:0 20px 50px #000a}
      .tgo-overlay-card strong{font-size:22px;color:#d6ff64}
      .tgo-overlay-card span{font-size:13px;color:#b8c4d6;line-height:1.5}
      .tgo-best-line{color:#d6ff64 !important;font-weight:700}
      .tgo-overlay-card button{min-height:42px;padding:0 18px;border:0;border-radius:11px;background:#d6ff64;color:#0b1018;font:800 13px inherit;cursor:pointer}
      .tgo-overlay-card button.tgo-btn-alt{background:#22324a;color:#f4f7fb;border:1px solid #3a4d69}
      .tgo-menu-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center}
      .tgo-mode-desc{flex-basis:100%;font-size:11px;color:#8fa0b8;line-height:1.35;margin-top:-3px}
      .tgo-tutorial{text-align:left;margin:0;padding-left:18px;font-size:12px;color:#a9b9cd;line-height:1.55;max-width:360px}
      .tgo-hint{padding:4px 12px 7px;text-align:center;font-size:11px;color:#8fa0b8;line-height:1.4}
      #tgo-touch{position:absolute;inset:0;pointer-events:none;z-index:10}
      .tgo-pad{position:absolute;left:12px;bottom:12px;display:grid;grid-template-columns:repeat(3,50px);grid-template-rows:repeat(3,50px);gap:4px;pointer-events:auto}
      .tgo-act{position:absolute;right:14px;bottom:20px;pointer-events:auto;display:flex;gap:8px;align-items:flex-end}
      .tgo-btn{display:grid;place-items:center;min-width:50px;height:50px;padding:0 8px;border:1px solid #ffffff45;border-radius:13px;background:#0b1018c4;color:#fff;font:800 12px ui-monospace,monospace;touch-action:none;user-select:none;-webkit-user-select:none;opacity:.9}
      .tgo-btn.down,.tgo-btn:active{background:#d6ff64;color:#0b1018;opacity:1}
      .tgo-act .tgo-btn{min-width:64px;height:64px;border-radius:50%;font-size:13px}
      .tgo-pad .up{grid-column:2;grid-row:1}.tgo-pad .left{grid-column:1;grid-row:2}.tgo-pad .right{grid-column:3;grid-row:2}.tgo-pad .down{grid-column:2;grid-row:3}
      @media (max-width:560px){
        #tgo-title{font-size:11px}.tgo-stat span{display:none}#tgo-hud{gap:4px;padding:5px 6px}#tgo-hud button{padding:0 6px;min-height:32px;font-size:10px}
        #tgo-mode{max-width:72px}
        .tgo-hint{font-size:10px;padding:3px 6px 5px}
        .tgo-pad{left:6px;bottom:6px;grid-template-columns:repeat(3,48px);grid-template-rows:repeat(3,48px)}
        .tgo-btn{min-width:48px;height:48px}.tgo-act{right:8px;bottom:12px}.tgo-act .tgo-btn{min-width:60px;height:60px}
        .tgo-overlay-card{padding:16px 14px}.tgo-overlay-card strong{font-size:19px}
      }
      @media (hover:hover) and (pointer:fine){ #tgo-touch{display:none} }
      @media (max-height:430px){ .tgo-hint{display:none} #tgo-hud{min-height:38px;padding-top:2px;padding-bottom:2px} #tgo-stage{padding:4px} }
    `;
    document.head.append(style);
    wrap = document.createElement("div");
    wrap.id = "tgo-wrap";
    wrap.innerHTML = `
      <div id="tgo-hud">
        <span id="tgo-title"></span>
        <span class="tgo-stat"><span>Score</span><b id="tgo-score">0</b></span>
        <span class="tgo-stat" id="tgo-best-stat"><span>Best</span><b id="tgo-best">0</b></span>
        <button id="tgo-mode" type="button" hidden>Mode</button>
        <button id="tgo-pause" type="button">Pause</button>
        <button id="tgo-restart" type="button">Restart</button>
        <button id="tgo-mute" type="button" aria-label="Mute sound">🔊</button>
        <button id="tgo-full" type="button" aria-label="Fullscreen">⛶</button>
      </div>
      <div id="tgo-stage">
        <canvas id="tgo-canvas" width="${W}" height="${H}" aria-label="${game.title} game canvas"></canvas>
        <div id="tgo-touch"></div>
        <div id="tgo-overlay" hidden></div>
      </div>
      <div class="tgo-hint">${game.controls || ""}</div>`;
    document.body.append(wrap);
    canvas = wrap.querySelector("#tgo-canvas");
    canvas.tabIndex = -1;
    ctx = canvas.getContext("2d", { alpha: false });
    stage = wrap.querySelector("#tgo-stage");
    overlay = wrap.querySelector("#tgo-overlay");
    fitCanvas();
    new ResizeObserver(fitCanvas).observe(stage);
    window.addEventListener("resize", fitCanvas);
    wrap.querySelector("#tgo-title").textContent = game.title;
    wrap.querySelector("#tgo-pause").addEventListener("click", togglePause);
    wrap.querySelector("#tgo-restart").addEventListener("click", () => reset());
    wrap.querySelector("#tgo-mute").addEventListener("click", () => TGO.toggleMute());
    wrap.querySelector("#tgo-mode").addEventListener("click", () => { TGO.sfx("click"); TGO.S.paused = false; showMenu(); });
    wrap.querySelector("#tgo-full").addEventListener("click", () => {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else wrap.requestFullscreen?.();
      } catch {}
    });
    if (game.touch) buildTouch();

    canvas.addEventListener("pointerdown", event => {
      event.preventDefault();
      audioCtx();
      if (menuOpen || TGO.S.over || TGO.S.paused) return;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture?.(event.pointerId);
      pointer = toVirtual(event); pointer.down = true;
      if (game.down) game.down(state, pointer, event);
    });
    canvas.addEventListener("pointermove", event => {
      if (menuOpen) return;
      const p = toVirtual(event);
      pointer.x = p.x; pointer.y = p.y;
      if (game.move && !TGO.S.over && !TGO.S.paused) game.move(state, pointer, event);
    });
    const up = event => {
      if (!pointer.down) return;
      pointer.down = false;
      if (game.up && !TGO.S.over && !TGO.S.paused && !menuOpen) game.up(state, pointer, event);
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("contextmenu", event => event.preventDefault());

    document.addEventListener("keydown", event => {
      const k = event.key.toLowerCase();
      const tag = event.target && event.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      // Space and Enter activate the focused choice, not the default mode.
      if (tag === "BUTTON" && !overlay.hidden && overlay.contains(event.target)
          && (k === " " || k === "spacebar" || k === "enter")) {
        if (!event.isTrusted && !event.repeat) event.target.click();
        return;
      }
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "spacebar"].includes(k)) event.preventDefault();
      setKey(k, true, event.repeat);
    });
    document.addEventListener("keyup", event => { setKey(event.key, false, false); });
    window.addEventListener("blur", releaseInputs);
    document.addEventListener("pointerdown", () => { audioCtx(); }, { once: true });
  }

  function buildTouch() {
    const box = wrap.querySelector("#tgo-touch");
    const cfg = game.touch === true ? {} : game.touch;
    if (cfg.dpad !== false) {
      const pad = document.createElement("div");
      pad.className = "tgo-pad";
      const bind = (cls, key) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "tgo-btn " + cls; b.textContent = cfg.label || "";
        b.setAttribute("aria-label", key);
        const down = e => { e.preventDefault(); b.classList.add("down"); setKey(cfg[cls] || key, true, false); };
        const up = e => { e.preventDefault(); b.classList.remove("down"); setKey(cfg[cls] || key, false, false); };
        b.addEventListener("pointerdown", down);
        b.addEventListener("pointerup", up);
        b.addEventListener("pointercancel", up);
        b.addEventListener("pointerleave", e => { if (e.buttons) up(e); });
        return b;
      };
      pad.append(bind("up", "ArrowUp"), bind("left", "ArrowLeft"), bind("right", "ArrowRight"), bind("down", "ArrowDown"));
      box.append(pad);
    }
    const actions = cfg.actions || (cfg.action ? [{ key: cfg.action, label: cfg.actionLabel || "ACT" }] : []);
    if (actions.length) {
      const act = document.createElement("div");
      act.className = "tgo-act";
      for (const a of actions) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "tgo-btn"; b.textContent = a.label || "ACT"; b.setAttribute("aria-label", a.label || "Action");
        const down = e => { e.preventDefault(); b.classList.add("down"); setKey(a.key, true, false); };
        const up = e => { e.preventDefault(); b.classList.remove("down"); setKey(a.key, false, false); };
        b.addEventListener("pointerdown", down); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
        b.addEventListener("pointerleave", e => { if (e.buttons) up(e); });
        act.append(b);
      }
      box.append(act);
    }
  }

  function fitCanvas() {
    if (!canvas || !stage || !ctx) return;
    const rect = stage.getBoundingClientRect();
    const availableW = Math.max(1, rect.width - 16);
    const availableH = Math.max(1, rect.height - 16);
    const cssScale = Math.min(availableW / W, availableH / H);
    canvas.style.width = Math.max(1, Math.floor(W * cssScale)) + "px";
    canvas.style.height = Math.max(1, Math.floor(H * cssScale)) + "px";
    const width = Math.max(1, Math.round(W * (perf.qualityScale || 1)));
    const height = Math.max(1, Math.round(H * (perf.qualityScale || 1)));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    publishedState.canvasWidth = canvas.width;
    publishedState.canvasHeight = canvas.height;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (perf.backgroundPause && document.hidden) { lastTime = 0; return; }
    if (menuOpen || !started) { lastTime = now; return; }
    if (perf.frameLimit) {
      const interval = 1000 / perf.frameLimit;
      if (lastTime && now - lastTime < interval - 1.5) return;
    }
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    if (!TGO.S.paused) {
      TGO.S.time += dt;
      if (game.update && !TGO.S.over) game.update(state, dt);
      if (state) stepEffects(state, dt);
      if (challenge && !TGO.S.over) recordGhost(state);
      if (TGO.S.score > TGO.S.best) TGO.S.best = Math.floor(TGO.S.score);
      if (!reducedMotion) {
        shake *= Math.pow(0.02, dt);
        if (shake < 0.2) shake = 0;
      } else shake = 0;
    }
    ctx.save();
    if (shake > 0.2 && !reducedMotion) ctx.translate(visualRandom(-shake, shake), visualRandom(-shake, shake));
    ctx.fillStyle = "#0d131d";
    ctx.fillRect(-20, -20, W + 40, H + 40);
    if (game.draw) game.draw(state, ctx);
    if (challenge) drawGhost(state);
    drawEffects(state, ctx);
    ctx.restore();
    perfState.drawnFrames += 1;
    publishedState.drawnFrames = perfState.drawnFrames;
    syncHud();
  }

  function boot() {
    const id = window.ORIGINAL_GAME;
    game = TGO.games[id];
    if (!game) { document.body.textContent = "Unknown game: " + id; return; }
    let partyConfig = null;
    let challengeConfig = null;
    try {
      const query = new URLSearchParams(location.search);
      const cToken = query.get("tgChallenge");
      if (cToken && /^[a-z0-9-]{8,80}$/i.test(cToken)) {
        const seed = (query.get("tgSeed") || "").toLowerCase();
        const type = query.get("tgChallengeType") || "score";
        const ghostRaw = query.get("tgGhost") || "";
        challengeConfig = {
          token: cToken,
          mode: (query.get("tgMode") || "").slice(0, 24),
          seed: /^[0-9a-f]{8}$/.test(seed) ? seed : "00000000",
          type: ["score", "time", "seed"].includes(type) ? type : "score",
          nickname: (query.get("tgNick") || "").replace(/[\u0000-\u001f]/g, "").slice(0, 16),
          ghost: /^g1:[A-Za-z0-9_-]{8,20000}$/.test(ghostRaw) ? ghostRaw : ""
        };
      }
      const token = query.get("tgParty");
      if (token && /^[a-z0-9-]{8,80}$/i.test(token)) {
        const color = query.get("tgColor") || "";
        partyConfig = {
          token,
          mode: (query.get("tgMode") || "").slice(0, 24),
          player: (query.get("tgPlayer") || "").replace(/[\u0000-\u001f]/g, "").slice(0, 16),
          color: /^#[0-9a-f]{6}$/i.test(color) ? color : "#d6ff64"
        };
      }
    } catch {}
    party = partyConfig;
    challenge = challengeConfig;
    buildDom();
    if (challenge) {
      wrap.classList.add("is-challenge");
      ghostTrack = decodeGhost(challenge.ghost);
      window.addEventListener("message", event => {
        const message = event.data;
        if (!message || message.type !== "turbogames:challenge-finish" || message.token !== challenge.token) return;
        if (TGO.S.over || menuOpen) return;
        challengeForced = true;
        TGO.S.paused = false;
        TGO.end(`Attempt ended — score ${Math.floor(TGO.S.score)}.`, { won: false });
      });
    }
    if (party) {
      wrap.classList.add("is-party");
      wrap.style.setProperty("--party-color", party.color);
      window.addEventListener("message", event => {
        const message = event.data;
        if (!message || message.type !== "turbogames:party-finish" || message.token !== party.token) return;
        if (TGO.S.over || menuOpen) return;
        TGO.S.paused = false;
        TGO.end(`Turn ended early — score ${Math.floor(TGO.S.score)}.`, { won: false });
      });
    }
    TGO.S.best = loadOverallBest();
    started = true;
    showMenu();
    if (party) {
      const modes = game.modes || [];
      const wanted = party.mode && modes.some(m => m.id === party.mode) ? party.mode : (modes[0]?.id || "classic");
      reset(wanted);
      wrap.querySelector("#tgo-title").textContent = game.title + (party.player ? " · " + party.player : "");
      postParty({ type: "turbogames:party-ready", token: party.token, gameId: game.id });
    }
    if (challenge) {
      const modes = game.modes || [];
      const wanted = challenge.mode && modes.some(m => m.id === challenge.mode) ? challenge.mode : (modes[0]?.id || "classic");
      reset(wanted);
      wrap.querySelector("#tgo-title").textContent = game.title + " · Challenge";
      try { window.parent.postMessage({ type: "turbogames:challenge-ready", token: challenge.token, gameId: game.id }, "*"); } catch {}
    }
    syncHud();
    publishPerfState();
    raf = requestAnimationFrame(frame);
    window.addEventListener("pagehide", () => { cancelAnimationFrame(raf); saveBest(); });
    document.addEventListener("visibilitychange", () => {
      publishedState.hiddenPaused = Boolean(perf.backgroundPause && document.hidden);
      if (document.hidden) {
        releaseInputs();
        if (perf.backgroundPause && started && !menuOpen && !TGO.S.paused && !TGO.S.over) togglePause();
        if (perf.backgroundPause) { try { if (audio?.state === "running") audio.suspend().catch(() => {}); } catch {} }
      } else if (perf.backgroundPause && !muted && audio?.state === "suspended") {
        try { audio.resume().catch(() => {}); } catch {}
      }
      publishedState.paused = Boolean(TGO.S.paused);
      lastTime = 0;
    });
  }
  window.addEventListener("message", event => {
    const data = event.data;
    if (!data || data.type !== "turbogames:performance" || !data.performance) return;
    if (event.source !== window.parent && event.source !== window) return;
    applyPerfConfig(data.performance);
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
