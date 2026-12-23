const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../workshop-core.js");

/* ---------- Small BFS solver used only to prove the example levels are solvable ---------- */
function solve(rows, limit = 400000) {
  const game = core.createGame(rows);
  if (!game) return -1;
  const walls = game.walls;
  const goals = game.goals;
  const H = game.height, W = game.width;
  const crateList = [];
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (game.crates[y][x]) crateList.push(y * W + x);
  const goalSet = new Set();
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (goals[y][x]) goalSet.add(y * W + x);
  const isWall = idx => walls[Math.floor(idx / W)][idx % W];
  const key = (p, crates) => p + "|" + crates.join(",");
  const solved = crates => crates.every(c => goalSet.has(c));
  if (solved(crateList)) return 0;
  const start = { p: game.player.y * W + game.player.x, crates: crateList, moves: 0 };
  const seen = new Set([key(start.p, start.crates)]);
  const queue = [start];
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  let head = 0;
  while (head < queue.length && seen.size < limit) {
    const cur = queue[head++];
    const py = Math.floor(cur.p / W), px = cur.p % W;
    for (const [dx, dy] of dirs) {
      const nx = px + dx, ny = py + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const np = ny * W + nx;
      if (isWall(np)) continue;
      let crates = cur.crates;
      const hit = crates.indexOf(np);
      if (hit !== -1) {
        const bx = nx + dx, by = ny + dy;
        if (bx < 0 || by < 0 || bx >= W || by >= H) continue;
        const bp = by * W + bx;
        if (isWall(bp) || crates.includes(bp)) continue;
        crates = crates.slice();
        crates[hit] = bp;
        crates.sort((a, b) => a - b);
      }
      const k = key(np, crates);
      if (seen.has(k)) continue;
      seen.add(k);
      if (solved(crates)) return cur.moves + 1;
      queue.push({ p: np, crates, moves: cur.moves + 1 });
    }
  }
  return -1;
}

function play(rows, moves) {
  const state = core.createGame(rows);
  const dirs = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
  for (const ch of moves) {
    const res = core.stepGame(state, dirs[ch][0], dirs[ch][1]);
    assert.equal(res.moved, true, "move " + ch + " should work");
  }
  return state;
}

function sampleLevel(overrides = {}) {
  return core.validateLevel({
    game: "sokoban", name: "Test Floor", difficulty: "easy",
    rows: ["#######", "#     #", "# @$. #", "#     #", "#######"],
    playtested: true, bestMoves: 2, ...overrides
  }).level;
}

test("sokoban is registered as the first Workshop game and example levels are original, valid and solvable", () => {
  assert.equal(core.GAME_ID, "sokoban");
  assert.ok(core.GAME_IDS.includes("sokoban"));
  assert.ok(core.EXAMPLES.length >= 4, "several original example levels");
  const names = new Set();
  for (const example of core.EXAMPLES) {
    assert.ok(!names.has(example.name), "example names are unique");
    names.add(example.name);
    const check = core.validateLevel({
      game: "sokoban", name: example.name, difficulty: example.difficulty, rows: example.rows,
      playtested: true, bestMoves: 3
    });
    assert.equal(check.ok, true, example.name + " is valid: " + JSON.stringify(check.issues));
    assert.ok(["easy", "medium", "hard", "expert"].includes(example.difficulty));
    const moves = solve(example.rows);
    assert.ok(moves > 0, example.name + " is solvable");
  }
});

test("editor tool paints walls, floors, crates, goals and a single player start", () => {
  let rows = core.blankTemplate(6, 5);
  assert.equal(rows.length, 5);
  assert.ok(rows.every(row => row.length === 6));
  assert.equal(core.countTiles(rows).players, 1);
  rows = core.applyToolToRows(rows, 1, 1, "wall");
  assert.equal(rows[1][1], "#");
  rows = core.applyToolToRows(rows, 2, 2, "crate");
  assert.equal(rows[2][2], "$");
  rows = core.applyToolToRows(rows, 4, 2, "goal");
  assert.equal(rows[2][4], ".");
  rows = core.applyToolToRows(rows, 4, 2, "crate");
  assert.equal(rows[2][4], "*", "a crate on a goal becomes a crate-on-goal tile");
  rows = core.applyToolToRows(rows, 2, 2, "floor");
  assert.equal(rows[2][2], " ");
  assert.equal(core.applyToolToRows(rows, 2, 2, "floor"), null, "no change returns null");
  rows = core.applyToolToRows(rows, 4, 3, "player");
  assert.equal(core.countTiles(rows).players, 1, "only one player start");
  assert.equal(rows[2][2], " ", "old player cell becomes floor");
  rows = core.applyToolToRows(rows, 1, 1, "floor");
  assert.equal(rows[1][1], " ");
  const cleared = core.clearRows(rows);
  assert.equal(core.countTiles(cleared).walls, 0);
  assert.equal(core.countTiles(cleared).players, 0);
  assert.equal(core.resizeRows(rows, 7, 6).length, 6);
  assert.ok(core.resizeRows(rows, 7, 6).every(row => row.length === 7));
});

test("validation catches missing names, missing player, crate and goal problems and closed areas", () => {
  const base = ["#######", "#     #", "# @$. #", "#     #", "#######"];
  assert.equal(core.validateEditor({ name: "", rows: base }).ok, false);
  assert.ok(core.validateEditor({ name: "   ", rows: base }).issues.some(i => i.code === "name"));
  const noPlayer = ["#######", "#     #", "#  $. #", "#     #", "#######"];
  assert.ok(core.validateEditor({ name: "x", rows: noPlayer }).issues.some(i => i.code === "player"));
  const twoPlayers = ["#######", "# @ @ #", "#  $. #", "#     #", "#######"];
  assert.ok(core.validateEditor({ name: "x", rows: twoPlayers }).issues.some(i => i.code === "player"));
  const noCrate = ["#######", "#     #", "# @ . #", "#     #", "#######"];
  assert.ok(core.validateEditor({ name: "x", rows: noCrate }).issues.some(i => i.code === "crates"));
  const noGoal = ["#######", "#     #", "# @ $ #", "#     #", "#######"];
  assert.ok(core.validateEditor({ name: "x", rows: noGoal }).issues.some(i => i.code === "goals"));
  const mismatch = ["#######", "# .   #", "# @$$ #", "#     #", "#######"];
  assert.ok(core.validateEditor({ name: "x", rows: mismatch }).issues.some(i => i.code === "counts"));
  const alreadySolved = ["#######", "#     #", "# @ * #", "#     #", "#######"];
  assert.ok(core.validateEditor({ name: "x", rows: alreadySolved }).issues.some(i => i.code === "solved"));
  const closed = ["#######", "# @ # #", "##### #", "#  $ .#", "#######"];
  assert.ok(core.validateEditor({ name: "x", rows: closed }).issues.some(i => i.code === "reach"));
  const ragged = ["#######", "#    #", "# @$. #", "#     #", "#######"];
  assert.ok(core.validateEditor({ name: "x", rows: ragged }).issues.some(i => i.code === "grid"));
  assert.ok(core.validateEditor({ name: "x", rows: ["#".repeat(15), "#".repeat(15), "#".repeat(15), "#".repeat(15)] }).issues.some(i => i.code === "grid"));
  assert.equal(core.validateEditor({ name: "Good Floor", rows: base }).ok, true);
});

test("game engine moves, pushes, blocks, undoes, restarts and detects a solved floor", () => {
  const rows = ["#######", "#     #", "# @$ .#", "#     #", "#######"];
  const state = core.createGame(rows);
  assert.equal(core.stepGame(state, 1, 0).pushed, true);
  assert.equal(state.player.x, 3);
  assert.equal(state.pushes, 1);
  assert.equal(state.moves, 1);
  assert.equal(core.stepGame(state, 1, 0).solved, true);
  assert.equal(state.solved, true);
  assert.equal(core.stepGame(state, -1, 0).moved, false, "no moves after solving");
  assert.equal(core.undoGame(state), true);
  assert.equal(state.moves, 1);
  assert.equal(state.solved, false);
  assert.equal(core.undoGame(state), true);
  assert.equal(state.moves, 0);
  assert.equal(state.pushes, 0);
  assert.equal(core.undoGame(state), false);
  // Wall and push blocking.
  const blocked = core.createGame(["#######", "#     #", "# @$#.#", "# #   #", "#######"]);
  assert.equal(core.stepGame(blocked, 0, 1).moved, false, "wall blocks");
  assert.equal(core.stepGame(blocked, 1, 0).moved, false, "crate blocked by wall");
  // Restart returns to the initial layout.
  const s2 = core.createGame(rows);
  core.stepGame(s2, 1, 0);
  core.resetGame(s2);
  assert.equal(s2.moves, 0);
  assert.equal(s2.player.x, 2);
  assert.equal(core.stateToRows(s2)[2], "# @$ .#");
});

test("share links require a successful playtest and round-trip only safe level fields", () => {
  const untested = sampleLevel({ playtested: false, bestMoves: 0 });
  assert.equal(core.canShare(untested).ok, false);
  assert.match(core.canShare(untested).reason, /playtest/i);
  assert.throws(() => core.encodeLevel(untested), /playtest/i);
  // A solved result from the engine unlocks sharing.
  const draft = { ...untested };
  const passed = core.applyPlaytest(draft, { solved: true, moves: 2 }, 1766000000000);
  assert.equal(passed.playtested, true);
  assert.equal(passed.bestMoves, 2);
  const failed = core.applyPlaytest(draft, { solved: false, moves: 5 }, 1766000000000);
  assert.equal(failed.playtested, false, "an unsolved run does not unlock sharing");
  const level = sampleLevel({ name: "Zoë's Floor", createdAt: 1766000000000 });
  const code = core.encodeLevel(level);
  assert.ok(code.startsWith("w1."));
  const decoded = core.decodeLevelCode(code);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.level.name, "Zoë's Floor");
  assert.equal(decoded.level.difficulty, "easy");
  assert.deepEqual(decoded.level.rows, level.rows);
  assert.equal(decoded.level.playtested, true);
  assert.equal(decoded.level.bestMoves, 2);
  assert.equal(core.decodeLevelCode("#l=" + code).ok, true);
  assert.equal(core.decodeLevelCode("l=" + code).ok, true);
  const url = core.levelUrl("https://turbogames.vercel.app/workshop.html?old=1#l=old", code);
  assert.equal(url, "https://turbogames.vercel.app/workshop.html#l=" + code);
  assert.equal(core.decodeLevelCode(url).ok, true);
  // The payload carries no private or executable fields.
  const payload = JSON.parse(Buffer.from(code.slice(3).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  assert.deepEqual(Object.keys(payload).sort(), ["bestMoves", "createdAt", "difficulty", "game", "name", "playtested", "rows", "v"]);
});

test("malformed or unsafe shared links are rejected without executing anything", () => {
  assert.equal(core.decodeLevelCode("").ok, false);
  assert.equal(core.decodeLevelCode("w1.").ok, false);
  assert.equal(core.decodeLevelCode("w1.!!!!").ok, false);
  assert.equal(core.decodeLevelCode("c1.abc").ok, false);
  assert.equal(core.decodeLevelCode("w1." + "A".repeat(20000)).ok, false);
  assert.equal(core.decodeLevelCode("w1." + Buffer.from("not json").toString("base64url")).ok, false);
  const forge = obj => "w1." + Buffer.from(JSON.stringify(obj)).toString("base64url");
  const base = { v: 1, game: "sokoban", name: "X", difficulty: "easy", rows: ["#######", "#     #", "# @$. #", "#     #", "#######"], playtested: true, bestMoves: 2 };
  assert.equal(core.decodeLevelCode(forge(base)).ok, true, "control case");
  assert.equal(core.decodeLevelCode(forge({ ...base, v: 9 })).ok, false, "wrong version");
  assert.equal(core.decodeLevelCode(forge({ ...base, playtested: false })).ok, false, "unplaytested link");
  assert.equal(core.decodeLevelCode(forge({ ...base, bestMoves: 0 })).ok, false, "missing solve count");
  assert.equal(core.decodeLevelCode(forge({ ...base, game: "other" })).ok, false, "unknown game");
  assert.equal(core.decodeLevelCode(forge({ ...base, rows: ["#######", "#<script>#", "# @$. #", "#     #", "#######"] })).ok, false, "script text in rows");
  assert.equal(core.decodeLevelCode(forge({ ...base, name: "<img src=x onerror=alert(1)>" })).level.name.includes("<img"), true, "name is stored as plain text, never markup");
  assert.equal(core.decodeLevelCode(forge({ ...base, difficulty: "nightmare" })).ok, false);
  assert.equal(core.decodeLevelCode(forge({ ...base, rows: ["###", "#@#", "###"] })).ok, false, "too small");
  assert.equal(core.decodeLevelCode(forge([base])).ok, false, "array payload");
  assert.equal(core.decodeLevelCode(forge({ ...base, __proto__: { polluted: true } })).ok, true);
  assert.equal({}.polluted, undefined);
});

test("import and export validate data and reset playtest status", () => {
  const level = sampleLevel({ name: "Export Me", bestMoves: 2 });
  const text = core.exportLevelText(level);
  const raw = JSON.parse(text);
  assert.equal(raw.format, "turbogames-workshop");
  assert.equal(raw.version, 1);
  assert.equal(raw.name, "Export Me");
  const imported = core.importLevelText(text);
  assert.equal(imported.ok, true);
  assert.equal(imported.source, "file");
  assert.equal(imported.level.playtested, false, "imports need a fresh playtest before sharing");
  assert.equal(imported.level.bestMoves, 0);
  assert.equal(core.importLevelText("").ok, false);
  assert.equal(core.importLevelText("{bad json").ok, false);
  assert.equal(core.importLevelText(JSON.stringify({ format: "other", version: 1 })).ok, false);
  assert.equal(core.importLevelText(JSON.stringify({ format: "turbogames-workshop", version: 2 })).ok, false);
  assert.equal(core.importLevelText(JSON.stringify({ ...raw, rows: ["#######", "#     #", "# @$. #", "#     #", "#######"].map(r => r) })).ok, true);
  assert.equal(core.importLevelText(JSON.stringify({ ...raw, rows: ["#######", "# @ $ #", "#     #", "#     #", "#######"] })).ok, false, "invalid puzzle rejected on import");
  assert.equal(core.importLevelText(JSON.stringify({ ...raw, name: "" })).ok, false, "missing name");
  assert.equal(core.importLevelText("x".repeat(30000)).ok, false, "oversized text");
  const code = core.encodeLevel(level);
  const fromLink = core.importLevelText("https://turbogames.vercel.app/workshop.html#l=" + code);
  assert.equal(fromLink.ok, true);
  assert.equal(fromLink.source, "link");
  assert.equal(fromLink.level.playtested, false);
  // Imported payloads with extra or script fields never become executable code.
  const sneaky = JSON.stringify({ ...raw, script: "alert(1)", onload: "alert(1)", rows: raw.rows });
  const result = core.importLevelText(sneaky);
  assert.equal(result.ok, true);
  assert.equal("script" in result.level, false);
  assert.equal("onload" in result.level, false);
  assert.equal(core.importLevelText("javascript:alert(1)").ok, false);
});

test("drafts, collection levels and prefs are kept separate from built-in progress", () => {
  assert.deepEqual(Object.values(core.KEYS), [
    "turbogames:workshop:drafts", "turbogames:workshop:levels", "turbogames:workshop:prefs"
  ]);
  for (const key of Object.values(core.KEYS)) assert.equal(key.includes("turbo-original"), false);
  const valid = sampleLevel({ name: "Saved" });
  const invalid = { ...valid, id: "w-bad-1", rows: ["#######", "#     #", "#     #", "#     #", "#######"] };
  const levels = core.normalizeLevels([invalid, valid, valid, "junk", null]);
  assert.equal(levels.length, 1, "invalid and duplicate levels are dropped");
  assert.equal(levels[0].name, "Saved");
  const draft = {
    id: "w-draft-1", editingId: "", game: "sokoban", name: "", difficulty: "medium",
    rows: ["#######", "#     #", "#     #", "#     #", "#######"], playtested: false, bestMoves: 0,
    createdAt: 1, updatedAt: 2
  };
  const drafts = core.normalizeDrafts([draft, { ...draft, rows: ["bad"] }, { ...draft, id: "nope" }]);
  assert.equal(drafts.length, 2, "incomplete drafts stay as drafts, shape-invalid drafts are dropped");
  assert.ok(drafts.every(item => item.id.startsWith("w-")));
  assert.equal(core.normalizeDrafts("nope").length, 0);
  assert.deepEqual(core.blankPrefs(), { tutorialDone: false });
  assert.deepEqual(core.normalizePrefs({ tutorialDone: true, extra: 1 }), { tutorialDone: true });
  assert.deepEqual(core.normalizePrefs(null), { tutorialDone: false });
});

test("duplication, playtest updates and collection caps behave", () => {
  const level = sampleLevel({ name: "Original Name", bestMoves: 2 });
  const copy = core.duplicateLevel(level, 1766000000001);
  assert.notEqual(copy.id, level.id);
  assert.equal(copy.name, "Original Name copy");
  assert.equal(copy.playtested, false, "a copy must be playtested before it can be shared");
  assert.equal(copy.bestMoves, 0);
  assert.deepEqual(copy.rows, level.rows);
  const long = sampleLevel({ name: "A".repeat(40) });
  assert.ok(core.duplicateLevel(long).name.length <= core.NAME_MAX);
  assert.equal(core.duplicateLevel({ name: "x" }), null);
  // A better playtest keeps the best move count; a worse one does not replace it.
  const first = core.applyPlaytest({ ...level, playtested: false, bestMoves: 0 }, { solved: true, moves: 12 }, 5);
  assert.equal(first.bestMoves, 12);
  const better = core.applyPlaytest(first, { solved: true, moves: 9 }, 6);
  assert.equal(better.bestMoves, 9);
  const worse = core.applyPlaytest(better, { solved: true, moves: 20 }, 7);
  assert.equal(worse.bestMoves, 9);
  const many = Array.from({ length: 130 }, (_, i) => sampleLevel({ id: "w-level-" + String(i).padStart(4, "0"), name: "L" + i }));
  assert.equal(core.normalizeLevels(many).length, core.LEVEL_LIMIT);
});

test("interactive tutorial steps all use valid mini floors", () => {
  assert.ok(core.TUTORIAL.length >= 4);
  for (const step of core.TUTORIAL) {
    const rows = core.normalizeRows(step.rows);
    assert.ok(rows, step.id + " has a valid grid");
    if (step.rule !== "editor-wall") {
      assert.ok(core.createGame(step.rows), step.id + " has a player start");
    }
  }
  // Step 1 can move, step 2 can push, step 3 can be solved.
  const s1 = core.createGame(core.TUTORIAL[0].rows);
  assert.equal(core.stepGame(s1, 1, 0).moved, true);
  const s2 = core.createGame(core.TUTORIAL[1].rows);
  assert.equal(core.stepGame(s2, 1, 0).pushed, true);
  // Solve tutorial step 3: go to (3,3), push up, walk around to (4,1), push left.
  const s3b = core.createGame(core.TUTORIAL[2].rows);
  assert.equal(core.stepGame(s3b, 0, 1).moved, true); // (2,3)
  assert.equal(core.stepGame(s3b, 1, 0).moved, true); // (3,3)
  assert.equal(core.stepGame(s3b, 0, -1).pushed, true); // crate (3,1), player (3,2)
  assert.equal(core.stepGame(s3b, 1, 0).moved, true); // (4,2)
  assert.equal(core.stepGame(s3b, 0, -1).moved, true); // (4,1)
  assert.equal(core.stepGame(s3b, -1, 0).pushed, true); // crate (2,1), player (3,1)
  assert.equal(s3b.solved, true);
  // Step 4: one push does not solve, undo restores the start, solving takes two more pushes.
  const s4 = core.createGame(core.TUTORIAL[3].rows);
  assert.equal(core.stepGame(s4, 0, -1).pushed, true);
  assert.equal(s4.solved, false);
  assert.equal(core.undoGame(s4), true);
  assert.equal(s4.pushes, 0);
  // Step 5 target is a floor cell inside the mini grid.
  const step5 = core.TUTORIAL[4];
  assert.equal(step5.rows[step5.target.y][step5.target.x], " ");
  const edited = core.applyToolToRows(step5.rows, step5.target.x, step5.target.y, "wall");
  assert.equal(edited[step5.target.y][step5.target.x], "#");
});
