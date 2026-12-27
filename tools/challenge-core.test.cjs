const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../challenge-core.js");

function makeGhost() {
  const samples = [];
  for (let i = 0; i < 24; i += 1) samples.push({ t: i / 8, x: 200 + i * 20, y: 300 + (i % 5) * 12, a: (i * 17) & 255 });
  return core.encodeGhostSamples(samples, 8);
}

function sampleChallenge(overrides = {}) {
  return core.createChallenge({
    game: "top-down-racer",
    mode: "3laps",
    type: "score",
    seed: "a1b2c3d4",
    name: "Rae",
    target: { score: 420, time: 31.25, won: true, completed: true },
    ghost: overrides.ghost === undefined ? makeGhost() : overrides.ghost,
    createdAt: 1766000000000,
    ...overrides
  });
}

test("at least three original games support challenges with fair conditions", () => {
  assert.ok(core.GAME_IDS.length >= 3);
  for (const id of ["top-down-racer", "lane-rush", "stunt-rider", "alpine-slalom"]) {
    const game = core.gameOf(id);
    assert.ok(game, id + " is registered");
    assert.ok(game.page.includes("tgo-" + id + ".html"));
    assert.ok(game.modes.length >= 2);
    for (const mode of game.modes) {
      assert.equal(core.typeAllowed(id, mode.id, "score"), true);
      assert.equal(core.typeAllowed(id, mode.id, "seed"), true);
    }
  }
  assert.equal(core.typeAllowed("top-down-racer", "3laps", "time"), true);
  assert.equal(core.typeAllowed("top-down-racer", "time", "time"), false);
  assert.equal(core.typeAllowed("lane-rush", "city", "time"), false);
  assert.equal(core.typeAllowed("alpine-slalom", "classic", "time"), true);
  assert.equal(core.typeAllowed("darts-3000", "9", "score"), false);
  assert.equal(core.typeAllowed("lane-rush", "city", "bogus"), false);
  assert.equal(core.gameOf("stunt-rider").ghost, false);
  assert.equal(core.gameOf("lane-rush").ghost, true);
});

test("links round-trip and carry only challenge fields", () => {
  const ghost = makeGhost();
  const challenge = sampleChallenge({ name: "Zoë 🦊", ghost, notes: "private", profile: { email: "x@y.z" }, saveData: { secret: 1 } });
  assert.equal(challenge.name, "Zoë 🦊");
  assert.equal(challenge.ghost, ghost);
  for (const key of ["notes", "profile", "saveData", "browsingHistory"]) assert.equal(key in challenge, false);
  const code = core.encodeChallenge(challenge);
  assert.ok(code.startsWith("c1."));
  const decoded = core.decodeChallenge(code);
  assert.equal(decoded.ok, true);
  assert.deepEqual(decoded.challenge, challenge);
  assert.equal(core.decodeChallenge("#c=" + code).ok, true);
  assert.equal(core.decodeChallenge("c=" + code).ok, true);
  const url = core.challengeUrl("https://turbogames.vercel.app/challenge.html?old=1#c=old", code);
  assert.equal(url, "https://turbogames.vercel.app/challenge.html#c=" + code);
  assert.equal(core.shareText(challenge), "TurboGames Challenge: Top-Down Racer · 3 Laps · Beat my score of 420 · seed a1b2c3d4");
  // No private values appear in the encoded link.
  const inspect = Buffer.from(code.slice(3).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  for (const privateValue of ["private", "x@y.z", "secret", "browsing"]) assert.equal(inspect.includes(privateValue), false);
});

test("same-seed and time-trial challenges keep their special rules", () => {
  const seedChallenge = sampleChallenge({ type: "seed", ghost: "" });
  assert.equal(seedChallenge.type, "seed");
  assert.equal(seedChallenge.seed, "a1b2c3d4");
  const timeChallenge = core.createChallenge({
    game: "alpine-slalom", mode: "classic", type: "time", seed: "00ff00ff", name: "Tess",
    target: { score: 120, time: 24.5, won: true, completed: true }, createdAt: 1766000000000
  });
  assert.equal(core.decodeChallenge(core.encodeChallenge(timeChallenge)).challenge.target.time, 24.5);
  assert.throws(() => core.createChallenge({
    game: "lane-rush", mode: "city", type: "time", seed: "00ff00ff", name: "Tess",
    target: { score: 100, time: 12, won: true, completed: true }, createdAt: 1766000000000
  }), /time trial/i);
  assert.throws(() => core.createChallenge({
    game: "top-down-racer", mode: "3laps", type: "time", seed: "00ff00ff", name: "Tess",
    target: { score: 100, time: 0, won: false, completed: false }, createdAt: 1766000000000
  }), /time trial target/i);
});

test("invalid and tampered links fail safely", () => {
  const valid = sampleChallenge();
  const raw = JSON.parse(Buffer.from(core.encodeChallenge(valid).slice(3).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  const encodeRaw = value => "c1." + Buffer.from(JSON.stringify(value), "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const cases = [
    [null, "No challenge code"],
    ["", "not valid"],
    ["c2." + core.encodeChallenge(valid).slice(3), "not valid"],
    [encodeRaw({ ...raw, v: 9 }), "version"],
    [encodeRaw({ ...raw, game: "darts-3000" }), "not compatible"],
    [encodeRaw({ ...raw, mode: "nope" }), "does not exist"],
    [encodeRaw({ ...raw, type: "bogus" }), "unknown challenge type"],
    [encodeRaw({ ...raw, mode: "time", type: "time" }), "does not support time trial"],
    [encodeRaw({ ...raw, seed: "xyz" }), "seed"],
    [encodeRaw({ ...raw, id: "bad id!" }), "ID"],
    [encodeRaw({ ...raw, createdAt: 0 }), "date"],
    [encodeRaw({ ...raw, target: null }), "target is missing"],
    [encodeRaw({ ...raw, target: { score: -5, time: 1 } }), "score target"],
    [encodeRaw({ ...raw, target: { score: 5, time: -3 } }), "time target"],
    [encodeRaw({ ...raw, game: "stunt-rider", mode: "time", ghost: makeGhost() }), "ghost"],
    [encodeRaw({ ...raw, ghost: "g1:bad" }), "ghost"],
    [encodeRaw({ ...raw, ghost: makeGhost().slice(0, -4) }), "ghost"],
    ["c1." + "A".repeat(25000), "too long"],
    ["c1.***", "damaged"],
    ["c1.bm90IGpzb24", "valid data"]
  ];
  for (const [code, expected] of cases) {
    const result = core.decodeChallenge(code);
    assert.equal(result.ok, false, `should reject ${String(code).slice(0, 40)}`);
    assert.match(result.reason, new RegExp(expected, "i"));
  }
});

test("score and time comparisons give clear outcomes", () => {
  const score = sampleChallenge({ ghost: "" });
  assert.equal(core.compareResult(score, { score: 421, time: 30 }).outcome, "win");
  assert.equal(core.compareResult(score, { score: 420, time: 30 }).outcome, "tie");
  assert.equal(core.compareResult(score, { score: 419, time: 30 }).outcome, "loss");
  assert.equal(core.compareResult(score, { score: 0, time: 0 }).outcome, "loss");
  const time = core.createChallenge({
    game: "top-down-racer", mode: "3laps", type: "time", seed: "12345678", name: "Rae",
    target: { score: 200, time: 30, won: true, completed: true }, createdAt: 1766000000000
  });
  const win = core.compareResult(time, { score: 150, time: 28.5, won: true, completed: true });
  assert.equal(win.outcome, "win");
  assert.equal(win.valid, true);
  assert.equal(win.delta, -1.5);
  assert.equal(core.compareResult(time, { score: 150, time: 30, won: true, completed: true }).outcome, "tie");
  assert.equal(core.compareResult(time, { score: 300, time: 31.2, won: true, completed: true }).outcome, "loss");
  const unfinished = core.compareResult(time, { score: 300, time: 12, won: false, completed: false });
  assert.equal(unfinished.valid, false);
  assert.equal(unfinished.outcome, "lost");
  assert.equal(core.resultValueLabel(time, { score: 300, time: 12, won: false, completed: false }), "Not finished");
  assert.equal(core.resultValueLabel(time, { time: 21.5, completed: true, won: true }), "21.5 s");
});

test("results create links and rematches with the same seed", () => {
  const ghost = makeGhost();
  const created = core.createFromResult({
    game: "lane-rush", mode: "rush", type: "seed", seed: "abcdef12", name: "Rae",
    result: { score: 340, time: 18.2, won: false, completed: false, ghost }
  });
  assert.ok(created);
  assert.equal(created.seed, "abcdef12");
  assert.equal(created.type, "seed");
  assert.equal(created.target.score, 340);
  assert.equal(created.ghost, ghost);
  const noGhost = core.createFromResult({
    game: "stunt-rider", mode: "time", type: "score", seed: "abcdef12", name: "Rae",
    result: { score: 500, time: 60, won: false, completed: false, ghost }
  });
  assert.equal(noGhost.ghost, "");
  assert.equal(core.createFromResult({
    game: "top-down-racer", mode: "3laps", type: "time", seed: "abcdef12", name: "Rae",
    result: { score: 100, time: 20, won: false, completed: false }
  }), null);
  // Ending a score or same-seed run with 0 points must not create a useless "beat 0" link.
  assert.equal(core.createFromResult({
    game: "top-down-racer", mode: "3laps", type: "score", seed: "abcdef12", name: "Rae",
    result: { score: 0, time: 1, won: false, completed: false }
  }), null);
  assert.equal(core.createFromResult({
    game: "lane-rush", mode: "city", type: "seed", seed: "abcdef12", name: "Rae",
    result: { score: 0, time: 1, won: false, completed: false }
  }), null);
  assert.equal(core.buildRematch(created, { score: 0, time: 17.4, completed: false }, "Tess"), null);
  const rematch = core.buildRematch(created, { score: 390, time: 17.4, completed: false, ghost }, "Tess");
  assert.equal(rematch.game, "lane-rush");
  assert.equal(rematch.mode, "rush");
  assert.equal(rematch.type, "seed");
  assert.equal(rematch.seed, "abcdef12");
  assert.equal(rematch.name, "Tess");
  assert.equal(rematch.target.score, 390);
  assert.equal(rematch.replyTo, created.id);
  assert.equal(core.buildRematch({
    game: "top-down-racer", mode: "3laps", type: "time", seed: "abcdef12", name: "Rae",
    target: { score: 10, time: 20, won: true, completed: true }, createdAt: 1766000000000
  }, { score: 10, time: 5, won: false, completed: false }), null);
});

test("ghost data is compact, bounded and validated", () => {
  const ghost = makeGhost();
  assert.ok(core.validateGhost(ghost));
  assert.ok(ghost.length < 2000);
  const parsed = core.decodeGhost(ghost);
  assert.equal(parsed.hz, 8);
  assert.equal(parsed.samples.length, 24);
  assert.ok(Math.abs(parsed.samples[23].t - 23 / 8) < 1e-6);
  assert.equal(parsed.samples[0].x, 200);
  assert.equal(parsed.samples[23].x, 200 + 23 * 20);
  assert.equal(core.validateGhost(ghost + "A"), false);
  assert.equal(core.decodeGhost("g1:AAAA"), null);
  assert.equal(core.encodeGhostSamples([], 8), "");
  assert.equal(core.decodeGhost(core.encodeGhostSamples([{ t: 0, x: -50, y: 9000, a: 999 }], 8)).samples[0].x, 0);
  assert.equal(core.decodeGhost(core.encodeGhostSamples([{ t: 0, x: -50, y: 9000, a: 999 }], 8)).samples[0].y, 600);
});

test("history and personal records stay local, clean and bounded", () => {
  const challenge = sampleChallenge({ ghost: "" });
  const entry = core.makeHistoryEntry({
    challenge,
    direction: "received",
    result: { score: 500, time: 30, won: true, completed: true },
    at: 1766000005000
  });
  assert.equal(entry.direction, "received");
  assert.equal(entry.outcome, "win");
  assert.equal(entry.valid, true);
  const normalized = core.normalizeHistory([entry, { ...entry }, { challenge: { v: 1 }, direction: "sent" }, ...Array.from({ length: 40 }, (_, i) => core.makeHistoryEntry({
    challenge: sampleChallenge({ ghost: "", seed: (10000000 + i).toString(16).padStart(8, "0") }),
    direction: "sent",
    result: { score: i, time: 10, completed: false },
    at: 1766000000000 + i
  }))]);
  assert.ok(normalized.length <= core.HISTORY_LIMIT);
  assert.equal(new Set(normalized.map(item => item.id)).size, normalized.length);
  assert.ok(normalized.every(item => item.challenge && item.challenge.game === "top-down-racer"));
  let records = core.applyResultToRecords({}, entry);
  assert.equal(records["top-down-racer|3laps"].bestScore, 500);
  assert.equal(records["top-down-racer|3laps"].bestTime, 30);
  assert.equal(records["top-down-racer|3laps"].attempts, 1);
  const second = core.makeHistoryEntry({ challenge, direction: "received", result: { score: 120, time: 28.75, won: true, completed: true }, at: 1766000009000 });
  records = core.applyResultToRecords(records, second);
  assert.equal(records["top-down-racer|3laps"].bestScore, 500);
  assert.equal(records["top-down-racer|3laps"].bestTime, 28.75);
  assert.equal(records["top-down-racer|3laps"].attempts, 2);
  const failedTime = core.applyResultToRecords(records, core.makeHistoryEntry({ challenge, direction: "received", result: { score: 999, time: 5, won: false, completed: false }, at: 1766000010000 }));
  assert.equal(failedTime["top-down-racer|3laps"].bestTime, 28.75);
  assert.equal(failedTime["top-down-racer|3laps"].bestScore, 999);
  const cleaned = core.normalizeRecords({ "top-down-racer|3laps": { bestScore: 10, bestTime: "abc", attempts: 2, updatedAt: 5 }, "bad-game|mode": { bestScore: 9, attempts: 1 }, "lane-rush|nope": { attempts: 2 } });
  assert.deepEqual(Object.keys(cleaned), ["top-down-racer|3laps"]);
  assert.equal(cleaned["top-down-racer|3laps"].bestTime, 0);
  assert.match(core.randomSeed(), /^[0-9a-f]{8}$/);
  assert.match(core.randomSeed(() => 0).toString(), /^0{8}$/);
});
