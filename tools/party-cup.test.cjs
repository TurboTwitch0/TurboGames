/* Party Cup rules: scoring, ties, equal attempts, duplicate protection, resume, rematch, history. */
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../party-core.js");

function seeded(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}
function makePlayers(count) {
  return Array.from({ length: count }, (_, i) => ({
    name: "Player " + (i + 1),
    avatar: core.AVATARS[i],
    color: core.COLORS[i]
  }));
}
function startCup(count, roundsCount, games) {
  const players = makePlayers(count);
  return core.createTournament({
    players,
    roundsCount,
    games: games || core.GAME_IDS.slice(0, roundsCount),
    playlist: core.GAME_IDS.slice(),
    randomGames: false,
    now: 1000
  });
}
function playRound(state, scores) {
  const ids = state.players.map(p => p.id);
  const order = core.roundOrder(ids, state.round);
  for (const pid of order) {
    const token = "turn-test-" + state.round + "-" + pid + "-token";
    const begun = core.beginAttempt(state, token, 2000);
    assert.equal(begun.ok, true);
    const result = core.acceptResult(state, {
      token,
      gameId: state.games[state.round],
      score: scores[pid] ?? scores[ids.indexOf(pid)],
      won: false,
      time: 12.5,
      message: "Round finished"
    }, { now: 3000 });
    assert.equal(result.accepted, true, "result accepted for " + pid);
    const advanced = core.advanceFromResult(state, 4000);
    assert.equal(advanced.ok, true);
  }
  assert.equal(state.phase, "round-result");
}
function playFullCup(count, roundsCount, roundScores) {
  const state = startCup(count, roundsCount);
  for (let r = 0; r < roundsCount; r += 1) {
    playRound(state, roundScores[r]);
    const next = core.advanceFromRound(state, 5000 + r);
    assert.equal(next.ok, true);
  }
  return state;
}

test("Cup points table and setup checks are clear", () => {
  assert.deepEqual(core.pointsTable(2), [10, 7]);
  assert.deepEqual(core.pointsTable(3), [10, 7, 5]);
  assert.deepEqual(core.pointsTable(8), [10, 7, 5, 4, 3, 2, 1, 0]);
  const base = { players: makePlayers(2), roundsCount: 3, games: ["darts-3000", "bowling", "mini-putt"], playlist: core.GAME_IDS.slice() };
  assert.equal(core.validateSetup(base).ok, true);
  assert.match(core.validateSetup({ ...base, players: makePlayers(1) }).errors.join(" "), /two players/);
  const duplicate = makePlayers(2); duplicate[1].name = "player 1";
  assert.match(core.validateSetup({ ...base, players: duplicate }).errors.join(" "), /different/);
  assert.match(core.validateSetup({ ...base, games: ["darts-3000", "darts-3000", "bowling"] }).errors.join(" "), /different game/);
  assert.match(core.validateSetup({ ...base, roundsCount: 5, games: ["darts-3000", "bowling", "mini-putt"] }).errors.join(" "), /5 round games/);
  assert.match(core.validateSetup({ ...base, playlist: [], games: [] }).errors[0], /Pick at least 3 playlist games for 3 rounds/, "the first message points to the playlist when too few games are selected");
  assert.match(core.validateSetup({ ...base, roundsCount: 5, playlist: ["darts-3000", "bowling", "mini-putt"], games: ["darts-3000", "bowling", "mini-putt"] }).errors[0], /Pick at least 5 playlist games for 5 rounds/);
  assert.throws(() => core.createTournament({ ...base, roundsCount: 4 }), /3-round or 5-round/);
});

test("Round ties share the points for the places they cover", () => {
  // Two players level for 1st share (10 + 7) / 2 = 8.5.
  const two = core.scoreRound({ a: 214, b: 214 }, ["a", "b"]);
  assert.deepEqual(two.map(row => [row.playerId, row.rank, row.points, row.tied]), [["a", 1, 8.5, true], ["b", 1, 8.5, true]]);
  // Three players level for 1st share (10 + 7 + 5) / 3 = 7.33.
  const three = core.scoreRound({ a: 50, b: 50, c: 50, d: 10 }, ["a", "b", "c", "d"]);
  assert.deepEqual(three.map(row => [row.playerId, row.rank, row.points]), [["a", 1, 7.33], ["b", 1, 7.33], ["c", 1, 7.33], ["d", 4, 4]]);
  // Tied for 2nd and 3rd share (7 + 5) / 2 = 6.
  const middle = core.scoreRound({ a: 100, b: 80, c: 80, d: 50 }, ["a", "b", "c", "d"]);
  assert.deepEqual(middle.map(row => [row.playerId, row.rank, row.points]), [["a", 1, 10], ["b", 2, 6], ["c", 2, 6], ["d", 4, 4]]);
});

test("Two-player three-round cup: real order rotates, attempts are equal and duplicate results are ignored", () => {
  const state = startCup(2, 3, ["darts-3000", "penalty-kick", "bullseye-archery"]);
  const [p1, p2] = state.players.map(p => p.id);
  // Round 1 order is p1, p2. p1 scores 120.
  const token1 = "turn-r1-p1-token";
  assert.equal(core.beginAttempt(state, token1, 10).ok, true);
  assert.equal(core.acceptResult(state, { token: "wrong-token-123", gameId: "darts-3000", score: 999 }, { now: 11 }).reason, "stale-turn-token");
  assert.equal(core.acceptResult(state, { token: token1, gameId: "bowling", score: 999 }, { now: 11 }).reason, "wrong-game");
  assert.equal(core.acceptResult(state, { token: token1, gameId: "darts-3000", score: 120, time: 30, message: "x" }, { now: 12 }).accepted, true);
  assert.equal(state.results[0][p1].score, 120);
  // A duplicate message for the same turn cannot score again.
  const duplicate = core.acceptResult(state, { token: token1, gameId: "darts-3000", score: 500 }, { now: 13 });
  assert.equal(duplicate.accepted, false);
  assert.equal(duplicate.duplicate, true);
  assert.equal(state.results[0][p1].score, 120);
  // Negative scores clamp to zero.
  const negative = startCup(2, 3);
  core.beginAttempt(negative, "negative-token-1", 1);
  assert.equal(core.acceptResult(negative, { token: "negative-token-1", gameId: negative.games[0], score: -20 }, { now: 2 }).accepted, true);
  assert.equal(negative.results[0][negative.players[0].id].score, 0);
  assert.equal(core.advanceFromResult(state, 20).ok, true);
  assert.equal(core.currentPlayer(state).id, p2, "turn moves to player 2");
  // A late result from the previous player's iframe is rejected on the next turn.
  const late = core.acceptResult(state, { token: token1, gameId: "darts-3000", score: 500 }, { now: 21 });
  assert.equal(late.accepted, false);
  assert.equal(state.results[0][p2], undefined);
  // While the next player is in a game, an old token is rejected as stale.
  core.beginAttempt(state, "turn-r1-p2-token", 25);
  assert.equal(core.acceptResult(state, { token: token1, gameId: "darts-3000", score: 500 }, { now: 26 }).reason, "stale-turn-token");
  assert.equal(state.results[0][p2], undefined);
  // Reset this probe: the test continues with p2's real attempt below.
  state.phase = "pass"; state.turnToken = null;
  // Double Continue on the result screen cannot skip p2's turn.
  assert.equal(core.advanceFromResult(state, 22).ok, false);
  const token2 = "turn-r1-p2-token";
  core.beginAttempt(state, token2, 30);
  core.acceptResult(state, { token: token2, gameId: "darts-3000", score: 120, time: 20 }, { now: 31 });
  core.advanceFromResult(state, 40);
  // Round 1 is a tie: both earn 8.5 points.
  assert.equal(state.roundPoints[0][p1], 8.5);
  assert.equal(state.roundPoints[0][p2], 8.5);
  core.advanceFromRound(state, 50);
  // Round 2 rotates the starting player: p2 goes first.
  assert.equal(core.currentPlayer(state).id, p2, "round 2 starts with player 2");
  // Finish the remaining rounds with p2 winning round 2 and p1 winning round 3.
  playRound(state, { [p1]: 50, [p2]: 90 });
  core.advanceFromRound(state, 60);
  assert.equal(core.currentPlayer(state).id, p1, "round 3 starts with player 1 again");
  playRound(state, { [p1]: 70, [p2]: 40 });
  core.advanceFromRound(state, 70);
  assert.equal(state.phase, "podium");
  for (const pid of [p1, p2]) {
    const rounds = state.results.map(bucket => bucket[pid]);
    assert.equal(rounds.filter(Boolean).length, 3, "every player has exactly three results: " + pid);
  }
  const table = core.standings(state);
  // p1: 8.5 + 7 + 10 = 25.5; p2: 8.5 + 10 + 7 = 25.5. Both have one win and one 2nd place.
  // Last round: p1 placed 1st and p2 placed 2nd, so the final-round tie-breaker gives p1 the cup.
  assert.equal(table[0].playerId, p1);
  assert.equal(table[0].place, 1);
  assert.equal(table[1].playerId, p2);
  assert.equal(table[1].place, 2);
  assert.equal(table[0].tiebreak, "Tie-breaker: last round place");
  assert.equal(table[0].total, 25.5);
  assert.equal(table[1].total, 25.5);
});

test("A tie resolved by round wins picks the player with more first places", () => {
  // 4 players, points 10/7/5/4: p1 ranks 1,1,4 = 24; p2 ranks 2,2,1 = 24.
  const state = playFullCup(4, 3, [
    { 0: 400, 1: 300, 2: 200, 3: 100 },
    { 0: 400, 1: 300, 2: 200, 3: 100 },
    { 0: 100, 1: 400, 2: 300, 3: 200 }
  ]);
  const table = core.standings(state);
  assert.equal(table[0].name, "Player 1");
  assert.equal(table[0].total, 24);
  assert.equal(table[0].wins, 2);
  assert.equal(table[0].place, 1);
  assert.equal(table[1].name, "Player 2");
  assert.equal(table[1].total, 24);
  assert.equal(table[1].wins, 1);
  assert.equal(table[1].place, 2);
  assert.equal(table[0].tiebreak, "Tie-breaker: round wins");
  assert.equal(table[1].tiebreak, "Tie-breaker: round wins");
});

test("A tie that survives every rule shares the place and the title", () => {
  const state = startCup(2, 3);
  playRound(state, { 0: 100, 1: 50 });
  core.advanceFromRound(state, 1);
  playRound(state, { 0: 50, 1: 100 });
  core.advanceFromRound(state, 2);
  playRound(state, { 0: 80, 1: 80 });
  core.advanceFromRound(state, 3);
  const table = core.standings(state);
  assert.equal(table[0].total, 25.5);
  assert.equal(table[1].total, 25.5);
  assert.equal(table[0].place, 1);
  assert.equal(table[1].place, 1);
  assert.equal(table[0].shared, true);
  assert.equal(table[1].shared, true);
  assert.match(table[0].tiebreak, /Still tied/);
  const record = core.createHistoryRecord(state, 10000);
  assert.deepEqual(record.champions.sort(), state.players.map(p => p.id).sort());
});

test("Tie-breakers run in order: round wins, then 2nd places, then the last round", () => {
  // Three players finish level on points (22) and wins (1 each).
  // The last round places them 1st (Player 3), 2nd (Player 1), 3rd (Player 2).
  const state = playFullCup(3, 3, [
    { 0: 300, 1: 200, 2: 100 },
    { 0: 100, 1: 300, 2: 200 },
    { 0: 200, 1: 100, 2: 300 }
  ]);
  const table = core.standings(state);
  assert.deepEqual(table.map(row => [row.name, row.total, row.wins, row.seconds, row.lastRank, row.place]), [
    ["Player 3", 22, 1, 1, 1, 1],
    ["Player 1", 22, 1, 1, 2, 2],
    ["Player 2", 22, 1, 1, 3, 3]
  ]);
  assert.equal(table[0].tiebreak, "Tie-breaker: last round place");
  assert.equal(table[1].tiebreak, "Tie-breaker: last round place");
  assert.equal(table[2].tiebreak, "Tie-breaker: last round place");
  // Synthetic scores isolate the 2nd-place rule: C has two round wins;
  // B and D share one win, two 2nd places and the same last round, so they share 2nd;
  // A has one win but no 2nd places, so A drops below them.
  const players = makePlayers(4).map((p, i) => ({ ...p, id: "synthetic-" + i }));
  const ten = (id) => ({ [id]: 10 });
  const synthetic = {
    players,
    roundsCount: 3,
    roundPoints: players.map(player => Object.fromEntries(players.map(p => [p.id, 10]))),
    roundRanks: [
      { [players[0].id]: 1, [players[1].id]: 1, [players[2].id]: 1, [players[3].id]: 2 },
      { [players[0].id]: 3, [players[1].id]: 2, [players[2].id]: 1, [players[3].id]: 1 },
      { [players[0].id]: 3, [players[1].id]: 2, [players[2].id]: 4, [players[3].id]: 2 }
    ]
  };
  // A = players[0]: rank 1,3,3 -> wins 1, seconds 0, last 3
  // B = players[1]: rank 1,2,2 -> wins 1, seconds 2, last 2
  // C = players[2]: rank 1,1,4 -> wins 2, seconds 0, last 4
  // D = players[3]: rank 2,1,2 -> wins 1, seconds 2, last 2
  const rows = core.standings(synthetic);
  assert.deepEqual(rows.map(row => [row.name, row.wins, row.seconds, row.lastRank, row.place, row.shared]), [
    ["Player 3", 2, 0, 4, 1, false],
    ["Player 2", 1, 2, 2, 2, true],
    ["Player 4", 1, 2, 2, 2, true],
    ["Player 1", 1, 0, 3, 4, false]
  ]);
  assert.equal(rows[0].tiebreak, "Tie-breaker: round wins");
  assert.match(rows[1].tiebreak, /shared place/);
  assert.equal(rows[3].tiebreak, "Tie-breaker: 2nd places");
  void ten;
});

test("Eight-player five-round cup gives every player five real attempts and keeps all points", () => {
  const rng = seeded(7);
  const state = startCup(8, 5);
  for (let r = 0; r < 5; r += 1) {
    const scores = {};
    state.players.forEach((player, index) => {
      // Include ties: players 2 and 5 tie in every round; players 0 and 1 tie in round 2.
      scores[player.id] = index === 2 || index === 5 ? 300 : r === 2 && (index === 0 || index === 1) ? 500 : 100 + index * 10 + r * 3 + Math.floor(rng() * 5);
    });
    playRound(state, scores);
    assert.equal(Object.keys(state.results[r]).length, 8, "eight results in round " + r);
    assert.equal(Object.keys(state.roundPoints[r]).length, 8, "eight point awards in round " + r);
    const awarded = Object.values(state.roundPoints[r]).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(awarded - 32) <= 0.02, "the round awards the full 32 point pool, got " + awarded);
    if (r < 4) {
      const next = core.advanceFromRound(state, 100 + r);
      assert.equal(next.ok, true);
      assert.equal(state.phase, "pass");
      assert.equal(state.turn, 0, "each round starts at turn 0");
      assert.equal(core.currentPlayer(state).id, state.players[(r + 1) % 8].id, "the starting player rotates each round");
    } else {
      core.advanceFromRound(state, 200);
    }
  }
  assert.equal(state.phase, "podium");
  assert.equal(state.results.every(bucket => Object.keys(bucket).length === 8), true);
  const table = core.standings(state);
  assert.equal(table.length, 8);
  for (let i = 1; i < table.length; i += 1) {
    assert.ok(table[i - 1].place <= table[i].place, "places never go backwards");
    assert.ok(table[i - 1].total >= table[i].total, "totals never go up down the table");
  }
  assert.equal(table.filter(row => row.place === 1).length >= 1, true);
  // Players 3 and 6 tied every round and should sit next to each other with equal totals.
  const p3 = table.find(row => row.name === "Player 3");
  const p6 = table.find(row => row.name === "Player 6");
  assert.equal(p3.place, p6.place, "identical round records share the place");
  assert.equal(p3.shared, true);
  assert.equal(p6.shared, true);
  assert.equal(p3.total, p6.total);
  assert.equal(p3.wins, p6.wins);
  assert.equal(p3.seconds, p6.seconds);
  assert.equal(p3.lastRank, p6.lastRank);
  // Every player got exactly five results.
  for (const player of state.players) {
    assert.equal(state.results.filter(bucket => bucket[player.id]).length, 5);
  }
  const record = core.createHistoryRecord(state, 5000);
  assert.equal(record.standings.length, 8);
  assert.equal(record.results.length, 5);
  assert.equal(record.games.length, 5);
  assert.ok(record.champions.length >= 1);
  assert.deepEqual(core.normalizeHistory([record]).map(r => r.id), [record.id]);
});

test("Interrupted tournaments resume at the right player without skipping or inventing results", () => {
  const state = startCup(4, 3);
  const [p1, p2, p3, p4] = state.players.map(p => p.id);
  // Playing p1's turn, then the page reloads mid-game.
  core.beginAttempt(state, "turn-r1-p1-live", 100);
  core.acceptResult(state, { token: "turn-r1-p1-live", gameId: state.games[0], score: 111, time: 5 }, { now: 101 });
  let saved = core.normalizeActive(JSON.parse(JSON.stringify(state)));
  assert.equal(saved.phase, "result");
  assert.equal(core.currentPlayer(saved).id, p1, "a recorded result is kept on the result screen");
  core.advanceFromResult(saved, 102);
  assert.equal(core.currentPlayer(saved).id, p2);
  // Interrupted while p2 is playing: no result for p2 yet.
  core.beginAttempt(saved, "turn-r1-p2-live", 103);
  const reloaded = core.normalizeActive(JSON.parse(JSON.stringify(saved)));
  assert.equal(reloaded.phase, "pass", "an unfinished attempt returns to the pass screen");
  assert.equal(core.currentPlayer(reloaded).id, p2, "the same player keeps the attempt");
  assert.equal(reloaded.turnToken, null, "the old attempt token is cleared");
  assert.equal(reloaded.results[0][p2], undefined, "no score is invented");
  assert.equal(reloaded.results[0][p1].score, 111, "earlier result survives reload");
  // A late result from the old page cannot score p2's new attempt.
  assert.equal(core.acceptResult(reloaded, { token: "turn-r1-p2-live", gameId: reloaded.games[0], score: 900 }, { now: 104 }).reason, "not-playing");
  // Finish p2, p3, p4 and check the round result screen survives a reload.
  for (const pid of [p2, p3, p4]) {
    const token = "fresh-" + pid + "-token";
    core.beginAttempt(reloaded, token, 110);
    assert.equal(core.acceptResult(reloaded, { token, gameId: reloaded.games[0], score: pid === p4 ? 50 : 70, time: 4 }, { now: 111 }).accepted, true);
    core.advanceFromResult(reloaded, 112);
  }
  assert.equal(reloaded.phase, "round-result");
  const atRoundResult = core.normalizeActive(JSON.parse(JSON.stringify(reloaded)));
  assert.equal(atRoundResult.phase, "round-result");
  assert.equal(Object.keys(atRoundResult.roundPoints[0]).length, 4);
  core.advanceFromRound(atRoundResult, 120);
  assert.equal(atRoundResult.round, 1);
  assert.equal(atRoundResult.phase, "pass");
  // Corrupt or mismatched data is rejected instead of crashing or losing a turn.
  assert.equal(core.normalizeActive(null), null);
  assert.equal(core.normalizeActive({ schema: 99 }), null);
  assert.equal(core.normalizeActive({ ...atRoundResult, games: ["not-a-game", "x", "y"] }), null);
  assert.equal(core.normalizeActive({ ...atRoundResult, players: [{ id: "only-one", name: "Solo" }] }), null);
  // A phase that claims a later round while round 0 is incomplete falls back to round 0.
  const scrambled = JSON.parse(JSON.stringify(state));
  scrambled.phase = "round-result"; scrambled.round = 2; scrambled.turn = 3;
  const fixed = core.normalizeActive(scrambled);
  assert.equal(fixed.round, 0);
  assert.equal(fixed.phase, "pass");
  assert.equal(core.currentPlayer(fixed).id, p2);
});

test("Rematches keep the players and reset every score", () => {
  const state = playFullCup(2, 3, [
    { 0: 100, 1: 80 },
    { 0: 90, 1: 120 },
    { 0: 70, 1: 70 }
  ]);
  const oldIds = state.players.map(p => p.id);
  const rematch = core.createRematch(state, { newGames: false, now: 9000 });
  assert.notEqual(rematch.id, state.id);
  assert.deepEqual(rematch.players.map(p => p.id), oldIds);
  assert.deepEqual(rematch.games, state.games);
  assert.equal(rematch.phase, "pass");
  assert.equal(rematch.round, 0);
  assert.equal(rematch.turn, 0);
  assert.equal(rematch.results.every(bucket => Object.keys(bucket).length === 0), true);
  assert.equal(core.standings(rematch).every(row => row.total === 0), true);
  // A random rematch picks a new set of distinct games from the playlist.
  const randomState = startCup(2, 3);
  const rng = seeded(11);
  const randomRematch = core.createRematch(randomState, { rng, now: 10000 });
  assert.equal(randomRematch.games.length, 3);
  assert.equal(new Set(randomRematch.games).size, 3);
  assert.equal(randomRematch.games.every(game => randomState.playlist.includes(game)), true);
  // Pick random games only returns distinct games from the pool.
  const picked = core.pickRandomGames(["darts-3000", "bowling", "mini-putt", "hoops-shot"], 3, seeded(3));
  assert.equal(new Set(picked).size, 3);
  assert.equal(picked.every(game => core.GAME_IDS.includes(game)), true);
  assert.equal(core.pickRandomGames(["darts-3000", "bowling"], 3, seeded(3)), null);
});

test("History records survive storage, stay newest first and skip damaged entries", () => {
  const first = playFullCup(2, 3, [{ 0: 100, 1: 80 }, { 0: 90, 1: 120 }, { 0: 70, 1: 70 }]);
  const firstRecord = core.createHistoryRecord(first, 100000);
  const second = playFullCup(2, 3, [{ 0: 50, 1: 90 }, { 0: 50, 1: 90 }, { 0: 50, 1: 90 }]);
  const secondRecord = core.createHistoryRecord(second, 200000);
  const loaded = core.normalizeHistory([firstRecord, { junk: true }, null, secondRecord, { ...firstRecord }]);
  assert.equal(loaded.length, 2);
  assert.deepEqual(loaded.map(record => record.id), [secondRecord.id, firstRecord.id]);
  assert.deepEqual(loaded[0].champions, [secondRecord.champions[0]]);
  assert.equal(core.normalizeHistory("broken").length, 0);
  const playlists = core.normalizePlaylists([
    { name: "  Quick night  ", games: ["darts-3000", "bowling", "nope"] },
    { name: "", games: ["bowling"] },
    { name: "Another", games: ["mini-putt"], id: "list-test-1" }
  ]);
  assert.equal(playlists.length, 2);
  assert.equal(playlists[0].name, "Quick night");
  assert.deepEqual(playlists[0].games, ["darts-3000", "bowling"]);
});
