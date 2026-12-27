/* TurboGames Challenge a Friend — pure challenge rules, validation and storage helpers.
   Shared by the browser page and the Node tests. No DOM or storage access here. */
(function attachChallengeCore(root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TurboChallengeCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildChallengeCore() {
  "use strict";

  const SCHEMA = 1;
  const CODE_PREFIX = "c1.";
  const HISTORY_LIMIT = 30;
  const NAME_MAX = 16;
  const SEED_RE = /^[0-9a-f]{8}$/;
  const ID_RE = /^ch-[a-z0-9-]{4,40}$/;
  const HISTORY_ID_RE = /^h-[a-z0-9-]{4,48}$/;
  const GHOST_RE = /^g1:[A-Za-z0-9_-]{8,20000}$/;
  const TYPES = Object.freeze(["score", "time", "seed"]);
  const TYPE_LABELS = Object.freeze({ score: "Score to beat", time: "Time trial", seed: "Same seed" });
  const TYPE_SHORT = Object.freeze({ score: "Score", time: "Time", seed: "Seed" });
  const profileKey = logical => (typeof window !== "undefined" && window.TurboProfiles?.key) ? window.TurboProfiles.key(logical) : "turbogames:" + logical;
  const KEYS = Object.freeze({
    history: profileKey("challenge:history"),
    records: profileKey("challenge:records"),
    prefs: profileKey("challenge:prefs")
  });
  const GAMES = Object.freeze({
    "top-down-racer": Object.freeze({
      id: "top-down-racer", title: "Top-Down Racer", tag: "Racing", ghost: true,
      cover: "assets/covers/arcade/tgo-top-down-racer.svg",
      page: "library-source/html5-games/tgo-top-down-racer.html",
      how: "Drive around the oval, pass every glowing gate in order, and finish your laps. Nitro pads and clean driving give you an edge.",
      controls: "Up / W accelerates, Down / S brakes, Left / Right steers, Space boosts.",
      modes: Object.freeze([
        { id: "3laps", label: "3 Laps", desc: "Three laps against two rivals. Finish the race for a time trial target.", time: true },
        { id: "5laps", label: "5 Laps", desc: "Five laps against three faster rivals. Finish for a longer time trial.", time: true },
        { id: "time", label: "Time Trial · 60s", desc: "Sixty seconds on an empty track. Score as many gates and laps as you can.", time: false }
      ])
    }),
    "lane-rush": Object.freeze({
      id: "lane-rush", title: "Lane Rush", tag: "Racing", ghost: true,
      cover: "assets/covers/arcade/tgo-lane-rush.svg",
      page: "library-source/html5-games/tgo-lane-rush.html",
      how: "Switch lanes, dodge traffic, grab coins and nitro, and avoid oil slicks. Traffic and pickups follow the challenge seed.",
      controls: "Left / Right or A / D switches lanes. Space or BOOST uses nitro.",
      modes: Object.freeze([
        { id: "city", label: "City Drive", desc: "One crash ends the run. Traffic builds steadily.", time: false },
        { id: "rush", label: "Rush Hour", desc: "Faster traffic, tighter gaps and a higher top speed.", time: false },
        { id: "endless", label: "Endless", desc: "Three crashes allowed. Speed keeps climbing.", time: false }
      ])
    }),
    "stunt-rider": Object.freeze({
      id: "stunt-rider", title: "Stunt Rider", tag: "Racing", ghost: false,
      cover: "assets/covers/arcade/tgo-stunt-rider.svg",
      page: "library-source/html5-games/tgo-stunt-rider.html",
      how: "Jump rocks and ramps, spin for trick points, and collect stars. Rocks, ramps and stars follow the challenge seed.",
      controls: "Space, Up or W jumps. Press again in the air for a double jump. Hold Up / Down in the air to spin.",
      modes: Object.freeze([
        { id: "endless", label: "Endless", desc: "Ride as far as you can. One crash ends the run.", time: false },
        { id: "time", label: "60s Time Trial", desc: "Ride for sixty seconds and build the biggest score.", time: false },
        { id: "tricks", label: "Trick Attack · 90s", desc: "Ninety seconds, fewer rocks and double trick points.", time: false }
      ])
    }),
    "alpine-slalom": Object.freeze({
      id: "alpine-slalom", title: "Alpine Slalom", tag: "Racing", ghost: true,
      cover: "assets/covers/arcade/tgo-alpine-slalom.svg",
      page: "library-source/html5-games/tgo-alpine-slalom.html",
      how: "Steer between the flags, avoid the trees and reach the gate goal. Gates and trees follow the challenge seed. Finish the run for a time trial target.",
      controls: "Left / Right or A / D steers. Pass between both flags of each gate.",
      modes: Object.freeze([
        { id: "classic", label: "Classic", desc: "Pass 15 gates without a mistake.", time: true },
        { id: "practice", label: "Practice", desc: "No trees. Learn the gates at a calm pace.", time: true },
        { id: "hard", label: "Hard", desc: "Faster skis, tighter gates and more trees. Pass 20 gates.", time: true }
      ])
    })
  });
  const GAME_IDS = Object.freeze(Object.keys(GAMES));

  function clampInt(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, Math.floor(n)));
  }
  function clampNumber(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }
  function round2(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
  }
  function cleanText(value, max) {
    return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
  }
  function makeId(prefix, rng) {
    const random = typeof rng === "function" ? rng : Math.random;
    const rand = Math.floor(random() * 36 ** 6).toString(36).padStart(6, "0");
    return `${prefix || "ch"}-${Date.now().toString(36)}-${rand}`;
  }
  function randomSeed(rng) {
    const random = typeof rng === "function" ? rng : Math.random;
    let out = "";
    for (let i = 0; i < 8; i += 1) out += Math.floor(random() * 16).toString(16);
    return out;
  }
  function formatScore(value) {
    const n = round2(Math.max(0, Number(value) || 0));
    return Number.isInteger(n) ? String(n) : String(n);
  }
  function formatTime(value) {
    const n = round2(Math.max(0, Number(value) || 0));
    return (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")) + " s";
  }
  function formatDate(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    try {
      return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch { return date.toISOString().slice(0, 16).replace("T", " "); }
  }
  function gameOf(id) { return GAMES[id] || null; }
  function modeDef(gameId, modeId) {
    const game = GAMES[gameId];
    return game ? game.modes.find(mode => mode.id === modeId) || null : null;
  }
  function gameList() { return GAME_IDS.map(id => GAMES[id]); }
  function typeAllowed(gameId, modeId, type) {
    const game = GAMES[gameId];
    const mode = modeDef(gameId, modeId);
    if (!game || !mode || !TYPES.includes(type)) return false;
    if (type === "time") return mode.time === true;
    return true;
  }

  /* ---------- Ghost replay data (compact binary, base64url) ---------- */
  function toBase64Url(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function fromBase64Url(text) {
    try {
      let binary;
      if (typeof Buffer !== "undefined") {
        binary = Buffer.from(text.replace(/-/g, "+").replace(/_/g, "/"), "base64");
      } else {
        const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
        const raw = atob(padded);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
        return bytes;
      }
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary[i];
      return bytes;
    } catch { return null; }
  }
  function validateGhost(code) {
    if (typeof code !== "string" || code.length > 20000 || !GHOST_RE.test(code)) return false;
    const bytes = fromBase64Url(code.slice(3));
    if (!bytes || bytes.length < 4) return false;
    if (bytes[0] !== 1) return false;
    const hz = bytes[1];
    if (hz < 1 || hz > 20) return false;
    const count = bytes[2] | (bytes[3] << 8);
    if (count < 1 || count > 1200) return false;
    return bytes.length === 4 + count * 6;
  }
  function decodeGhost(code) {
    if (!validateGhost(code)) return null;
    const bytes = fromBase64Url(code.slice(3));
    if (!bytes) return null;
    const hz = bytes[1];
    const count = bytes[2] | (bytes[3] << 8);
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
  function encodeGhostSamples(samples, hz) {
    if (!Array.isArray(samples) || !samples.length) return "";
    const rate = clampInt(hz, 1, 20);
    const count = Math.min(samples.length, 1200);
    const bytes = new Uint8Array(4 + count * 6);
    bytes[0] = 1; bytes[1] = rate; bytes[2] = count & 255; bytes[3] = (count >> 8) & 255;
    let prevT = Number(samples[0].t) || 0;
    for (let i = 0; i < count; i += 1) {
      const sample = samples[i];
      const t = Number(sample.t) || 0;
      const dt = Math.max(0, Math.min(255, Math.round((t - prevT) * rate)));
      prevT = t;
      const off = 4 + i * 6;
      bytes[off] = dt;
      const x = clampInt(Math.round(Number(sample.x) || 0), 0, 960);
      const y = clampInt(Math.round(Number(sample.y) || 0), 0, 600);
      bytes[off + 1] = x & 255; bytes[off + 2] = (x >> 8) & 255;
      bytes[off + 3] = y & 255; bytes[off + 4] = (y >> 8) & 255;
      bytes[off + 5] = clampInt(Math.round(Number(sample.a) || 0), 0, 255);
    }
    return "g1:" + toBase64Url(bytes);
  }

  /* ---------- Challenge payloads ---------- */
  function normalizeTarget(raw) {
    const data = raw && typeof raw === "object" ? raw : {};
    const score = Number(data.score);
    const time = Number(data.time);
    return {
      score: Number.isFinite(score) ? round2(clampNumber(score, 0, 10000000)) : 0,
      time: Number.isFinite(time) ? round2(clampNumber(time, 0, 100000)) : 0,
      won: data.won === true,
      completed: data.completed === true
    };
  }
  function validateChallenge(raw) {
    const fail = reason => ({ ok: false, reason });
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("The challenge data is not valid.");
    if (raw.v !== SCHEMA) return fail("This challenge link uses a version that is not supported.");
    const game = GAMES[raw.game];
    if (!game) return fail("This challenge uses a game that is not compatible.");
    const mode = modeDef(raw.game, raw.mode);
    if (!mode) return fail("This challenge uses a game mode that does not exist.");
    if (!TYPES.includes(raw.type)) return fail("This challenge has an unknown challenge type.");
    if (raw.type === "time" && !mode.time) return fail("This game mode does not support time trial challenges.");
    const seed = typeof raw.seed === "string" ? raw.seed.toLowerCase() : "";
    if (!SEED_RE.test(seed)) return fail("The challenge seed is not valid.");
    const id = typeof raw.id === "string" && ID_RE.test(raw.id) ? raw.id : "";
    if (!id) return fail("The challenge ID is not valid.");
    const createdAt = Number(raw.createdAt);
    if (!Number.isFinite(createdAt) || createdAt < 1577836800000 || createdAt > 4102444800000) {
      return fail("The challenge date is not valid.");
    }
    const targetRaw = raw.target && typeof raw.target === "object" ? raw.target : null;
    if (!targetRaw) return fail("The challenge target is missing.");
    const score = Number(targetRaw.score);
    const time = Number(targetRaw.time);
    if (!Number.isFinite(score) || score < 0 || score > 10000000) return fail("The challenge score target is not valid.");
    if (!Number.isFinite(time) || time < 0 || time > 100000) return fail("The challenge time target is not valid.");
    if (raw.type === "time" && (time < 0.01 || targetRaw.completed !== true)) return fail("The time trial target is not valid.");
    let ghost = "";
    if (raw.ghost !== undefined && raw.ghost !== null && raw.ghost !== "") {
      if (!game.ghost) return fail("This game does not support ghost replays.");
      if (!validateGhost(raw.ghost)) return fail("The ghost replay data is not valid.");
      ghost = raw.ghost;
    }
    const challenge = {
      v: SCHEMA,
      id,
      game: raw.game,
      mode: raw.mode,
      type: raw.type,
      seed,
      name: cleanText(raw.name, NAME_MAX) || "Challenger",
      target: normalizeTarget(targetRaw),
      createdAt: Math.floor(createdAt),
      ghost
    };
    if (typeof raw.replyTo === "string" && ID_RE.test(raw.replyTo)) challenge.replyTo = raw.replyTo;
    return { ok: true, challenge };
  }
  function createChallenge(input) {
    const data = input && typeof input === "object" ? input : {};
    const now = Number(data.createdAt) || Date.now();
    const payload = {
      v: SCHEMA,
      id: typeof data.id === "string" && ID_RE.test(data.id) ? data.id : makeId("ch"),
      game: data.game,
      mode: data.mode,
      type: data.type,
      seed: typeof data.seed === "string" ? data.seed.toLowerCase() : "",
      name: cleanText(data.name, NAME_MAX) || "Challenger",
      target: normalizeTarget(data.target),
      createdAt: now,
      ghost: typeof data.ghost === "string" ? data.ghost : ""
    };
    if (typeof data.replyTo === "string" && ID_RE.test(data.replyTo)) payload.replyTo = data.replyTo;
    const check = validateChallenge(payload);
    if (!check.ok) throw new Error(check.reason);
    return check.challenge;
  }
  function utf8Encode(text) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text);
    const bytes = [];
    const encoded = unescape(encodeURIComponent(text));
    for (let i = 0; i < encoded.length; i += 1) bytes.push(encoded.charCodeAt(i));
    return new Uint8Array(bytes);
  }
  function utf8Decode(bytes) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(binary));
  }
  function encodeChallenge(input) {
    const check = validateChallenge(input);
    if (!check.ok) throw new Error(check.reason);
    return CODE_PREFIX + toBase64Url(utf8Encode(JSON.stringify(check.challenge)));
  }
  function decodeChallenge(code) {
    const fail = reason => ({ ok: false, reason });
    if (typeof code !== "string") return fail("No challenge code was found.");
    let text = code.trim();
    if (text.startsWith("#")) text = text.slice(1);
    if (text.startsWith("c=")) text = text.slice(2);
    try { text = decodeURIComponent(text); } catch { return fail("The challenge link is damaged."); }
    if (!text.startsWith(CODE_PREFIX)) return fail("This challenge link is not valid.");
    const body = text.slice(CODE_PREFIX.length);
    if (!body || body.length > 24000 || !/^[A-Za-z0-9_-]+$/.test(body)) return fail("The challenge link is damaged or too long.");
    const bytes = fromBase64Url(body);
    if (!bytes || bytes.length > 16000) return fail("The challenge link is damaged or too long.");
    let raw;
    try { raw = JSON.parse(utf8Decode(bytes)); } catch { return fail("The challenge link does not contain valid data."); }
    return validateChallenge(raw);
  }
  function challengeUrl(baseHref, code) {
    let base;
    try { base = new URL(String(baseHref || "challenge.html")); } catch { base = new URL("https://turbogames.vercel.app/challenge.html"); }
    base.search = "";
    base.hash = "c=" + code;
    return base.href;
  }
  function shareText(challenge) {
    const check = validateChallenge(challenge);
    if (!check.ok) return "TurboGames Challenge";
    const clean = check.challenge;
    const game = GAMES[clean.game];
    const mode = modeDef(clean.game, clean.mode);
    const target = clean.type === "time" ? `Beat my time of ${formatTime(clean.target.time)}` : `Beat my score of ${formatScore(clean.target.score)}`;
    return `TurboGames Challenge: ${game.title} · ${mode.label} · ${target} · seed ${clean.seed}`;
  }

  /* ---------- Results and comparisons ---------- */
  function sanitizeResult(raw, gameId) {
    const data = raw && typeof raw === "object" ? raw : {};
    let ghost = "";
    if (typeof data.ghost === "string" && validateGhost(data.ghost)) {
      if (!gameId || (GAMES[gameId] && GAMES[gameId].ghost)) ghost = data.ghost;
    }
    return {
      score: round2(clampNumber(Number.isFinite(Number(data.score)) ? Number(data.score) : 0, 0, 10000000)),
      time: round2(clampNumber(Number.isFinite(Number(data.time)) ? Number(data.time) : 0, 0, 100000)),
      won: data.won === true,
      completed: data.completed === true,
      message: cleanText(data.message, 200),
      ghost
    };
  }
  function compareResult(challenge, result) {
    const check = validateChallenge(challenge);
    if (!check.ok) return { outcome: "lost", valid: false, metric: "score", delta: 0, your: sanitizeResult(result), target: null };
    const clean = check.challenge;
    const your = sanitizeResult(result, clean.game);
    const target = clean.target;
    if (clean.type === "time") {
      const valid = your.completed && your.won && your.time > 0;
      if (!valid) {
        return { outcome: "lost", valid: false, metric: "time", delta: 0, your, target };
      }
      const delta = round2(your.time - target.time);
      const outcome = Math.abs(delta) < 0.005 ? "tie" : delta < 0 ? "win" : "loss";
      return { outcome, valid: true, metric: "time", delta, your, target };
    }
    const delta = round2(your.score - target.score);
    const outcome = delta === 0 ? "tie" : delta > 0 ? "win" : "loss";
    return { outcome, valid: true, metric: "score", delta, your, target };
  }
  function targetLabel(challenge) {
    const check = validateChallenge(challenge);
    if (!check.ok) return "";
    return check.challenge.type === "time" ? formatTime(check.challenge.target.time) : formatScore(check.challenge.target.score);
  }
  function resultValueLabel(challenge, result) {
    const check = validateChallenge(challenge);
    if (!check.ok) return "";
    const res = sanitizeResult(result, check.challenge.game);
    if (check.challenge.type === "time") return res.completed && res.won && res.time > 0 ? formatTime(res.time) : "Not finished";
    return formatScore(res.score);
  }
  function createFromResult(input) {
    const data = input && typeof input === "object" ? input : {};
    if (!typeAllowed(data.game, data.mode, data.type)) return null;
    const result = sanitizeResult(data.result, data.game);
    if (data.type === "time" && !(result.completed && result.won && result.time > 0)) return null;
    // A score target of 0 is not a useful challenge: the friend would need
    // only a tie. Require at least one point for score and same-seed runs.
    if (data.type !== "time" && !(result.score > 0)) return null;
    const game = GAMES[data.game];
    const ghostSource = typeof data.ghost === "string" && data.ghost ? data.ghost : result.ghost;
    let ghost = "";
    if (game.ghost && typeof ghostSource === "string" && validateGhost(ghostSource)) ghost = ghostSource;
    return createChallenge({
      game: data.game,
      mode: data.mode,
      type: data.type,
      seed: data.seed,
      name: data.name,
      target: { score: result.score, time: result.time, won: result.won, completed: result.completed },
      ghost,
      replyTo: data.replyTo,
      createdAt: data.createdAt
    });
  }
  function buildRematch(incoming, result, name) {
    const check = validateChallenge(incoming);
    if (!check.ok) return null;
    const clean = check.challenge;
    const res = sanitizeResult(result, clean.game);
    if (clean.type === "time" && !(res.completed && res.won && res.time > 0)) return null;
    return createFromResult({
      game: clean.game,
      mode: clean.mode,
      type: clean.type,
      seed: clean.seed,
      name: name || "Challenger",
      result: res,
      ghost: res.ghost,
      replyTo: clean.id
    });
  }

  /* ---------- Local history and personal records ---------- */
  function makeHistoryEntry(input, now) {
    const data = input && typeof input === "object" ? input : {};
    const check = validateChallenge(data.challenge);
    if (!check.ok) return null;
    const challenge = check.challenge;
    const result = sanitizeResult(data.result, challenge.game);
    const comparison = compareResult(challenge, result);
    const stamp = Number(data.at) || Number(now) || Date.now();
    return {
      id: typeof data.id === "string" && HISTORY_ID_RE.test(data.id) ? data.id : makeId("h"),
      challenge,
      direction: data.direction === "received" ? "received" : "sent",
      result,
      outcome: comparison.outcome,
      valid: comparison.valid,
      at: stamp
    };
  }
  function normalizeHistory(rawList) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const list = [];
    for (const item of rawList) {
      const entry = makeHistoryEntry(item, item && item.at);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      list.push(entry);
      if (list.length >= HISTORY_LIMIT) break;
    }
    return list.sort((a, b) => b.at - a.at);
  }
  function normalizeRecords(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const key of Object.keys(raw)) {
      const parts = key.split("|");
      if (parts.length !== 2) continue;
      const game = GAMES[parts[0]];
      const mode = modeDef(parts[0], parts[1]);
      if (!game || !mode) continue;
      const entry = raw[key];
      if (!entry || typeof entry !== "object") continue;
      const bestScore = Number(entry.bestScore);
      const bestTime = Number(entry.bestTime);
      const attempts = Number(entry.attempts);
      const updatedAt = Number(entry.updatedAt);
      const clean = {
        bestScore: Number.isFinite(bestScore) && bestScore >= 0 ? round2(Math.min(10000000, bestScore)) : 0,
        bestTime: Number.isFinite(bestTime) && bestTime > 0 ? round2(Math.min(100000, bestTime)) : 0,
        attempts: Number.isFinite(attempts) && attempts > 0 ? Math.min(100000, Math.floor(attempts)) : 0,
        updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0
      };
      if (clean.attempts > 0) out[key] = clean;
    }
    return out;
  }
  function applyResultToRecords(records, entry) {
    const clean = normalizeRecords(records);
    const data = entry && typeof entry === "object" ? entry : {};
    const check = validateChallenge(data.challenge);
    if (!check.ok) return clean;
    const challenge = check.challenge;
    const result = sanitizeResult(data.result, challenge.game);
    const key = challenge.game + "|" + challenge.mode;
    const prev = clean[key] || { bestScore: 0, bestTime: 0, attempts: 0, updatedAt: 0 };
    const next = {
      bestScore: Math.max(prev.bestScore, result.score),
      bestTime: prev.bestTime,
      attempts: Math.min(100000, prev.attempts + 1),
      updatedAt: Number(data.at) || Date.now()
    };
    if (result.completed && result.won && result.time > 0 && (!next.bestTime || result.time < next.bestTime)) {
      next.bestTime = result.time;
    }
    return { ...clean, [key]: next };
  }

  return Object.freeze({
    SCHEMA, CODE_PREFIX, HISTORY_LIMIT, NAME_MAX, TYPES, TYPE_LABELS, TYPE_SHORT,
    KEYS, GAMES, GAME_IDS,
    clampInt, clampNumber, round2, cleanText, makeId, randomSeed, formatScore, formatTime, formatDate,
    gameOf, modeDef, gameList, typeAllowed,
    validateGhost, decodeGhost, encodeGhostSamples,
    validateChallenge, createChallenge, encodeChallenge, decodeChallenge, challengeUrl, shareText,
    sanitizeResult, compareResult, targetLabel, resultValueLabel, createFromResult, buildRematch,
    makeHistoryEntry, normalizeHistory, normalizeRecords, applyResultToRecords
  });
});
