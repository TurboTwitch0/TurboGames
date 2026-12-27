/* TurboGames Party Cup — pure tournament rules and scoring.
   Shared by the browser page and the Node tests. No DOM or storage access here. */
(function attachPartyCore(root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TurboPartyCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildPartyCore() {
  "use strict";

  const SCHEMA = 1;
  const MIN_PLAYERS = 2;
  const MAX_PLAYERS = 8;
  const ROUND_OPTIONS = Object.freeze([3, 5]);
  const HISTORY_LIMIT = 30;
  const PLAYLIST_LIMIT = 20;
  // Cup points by place in one round. A shorter table is used for fewer players.
  const POINTS = Object.freeze([10, 7, 5, 4, 3, 2, 1, 0]);
  const GAME_IDS = Object.freeze([
    "darts-3000",
    "hoops-shot",
    "mini-putt",
    "bowling",
    "penalty-kick",
    "bullseye-archery"
  ]);
  const COLORS = Object.freeze([
    "#d6ff64", "#6ee7f2", "#ff8a6b", "#b18cff",
    "#ffd166", "#4ade80", "#ff6bcb", "#7cc4ff"
  ]);
  const AVATARS = Object.freeze([
    "🦊", "🐼", "🐸", "🐙", "🦄", "🐯", "🐨", "🦁",
    "🐵", "🐧", "🐳", "🦖", "🐝", "🦋", "🐰", "🐬"
  ]);
  const profileKey = logical => (typeof window !== "undefined" && window.TurboProfiles?.key) ? window.TurboProfiles.key(logical) : "turbogames:" + logical;
  const KEYS = Object.freeze({
    active: profileKey("party:active"),
    history: profileKey("party:history"),
    playlists: profileKey("party:playlists"),
    setup: profileKey("party:setup"),
    prefs: profileKey("party:prefs")
  });
  const PHASES = Object.freeze(["pass", "playing", "result", "round-result", "podium"]);

  function clampInt(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, Math.floor(n)));
  }
  function round2(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
  }
  function formatPoints(value) {
    const n = round2(value);
    return Number.isInteger(n) ? String(n) : String(n).replace(/0+$/, "").replace(/\.$/, "");
  }
  function placeLabel(place) {
    const n = Number(place) || 0;
    if (n === 1) return "1st";
    if (n === 2) return "2nd";
    if (n === 3) return "3rd";
    return n + "th";
  }
  function cleanText(value, max) {
    return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
  }
  function makeId(prefix, rng) {
    const random = typeof rng === "function" ? rng : Math.random;
    const rand = Math.floor(random() * 36 ** 6).toString(36).padStart(6, "0");
    return `${prefix || "p"}-${Date.now().toString(36)}-${rand}`;
  }
  function makeToken(rng) {
    const random = typeof rng === "function" ? rng : Math.random;
    const part = () => Math.floor(random() * 36 ** 8).toString(36).padStart(8, "0");
    return `turn-${Date.now().toString(36)}-${part()}-${part()}`;
  }

  function pointsTable(playerCount) {
    const count = clampInt(playerCount, MIN_PLAYERS, MAX_PLAYERS);
    return POINTS.slice(0, count);
  }

  function normalizePlayer(input, index) {
    const source = input && typeof input === "object" ? input : {};
    const color = typeof source.color === "string" && /^#[0-9a-f]{6}$/i.test(source.color)
      ? source.color.toLowerCase() : COLORS[index % COLORS.length];
    const avatar = AVATARS.includes(source.avatar) ? source.avatar : AVATARS[index % AVATARS.length];
    const id = typeof source.id === "string" && /^[a-z0-9-]{3,40}$/i.test(source.id) ? source.id : makeId("p");
    return {
      id,
      name: cleanText(source.name, 14) || `Player ${index + 1}`,
      avatar,
      color
    };
  }

  function sanitizePlayers(list) {
    if (!Array.isArray(list) || list.length < MIN_PLAYERS || list.length > MAX_PLAYERS) return null;
    const usedIds = new Set();
    const players = [];
    for (let i = 0; i < list.length; i++) {
      const source = list[i];
      if (!source || typeof source !== "object") return null;
      const player = normalizePlayer(source, i);
      while (usedIds.has(player.id)) player.id = makeId("p");
      usedIds.add(player.id);
      players.push(player);
    }
    return players;
  }

  function roundOrder(playerIds, roundIndex) {
    const ids = playerIds.slice();
    if (!ids.length) return ids;
    const shift = ((Math.floor(Number(roundIndex) || 0) % ids.length) + ids.length) % ids.length;
    return ids.slice(shift).concat(ids.slice(0, shift));
  }

  function currentPlayer(state) {
    if (!state || !Array.isArray(state.players) || !state.players.length) return null;
    const order = roundOrder(state.players.map(p => p.id), state.round);
    const id = order[clampInt(state.turn, 0, order.length - 1)];
    return state.players.find(player => player.id === id) || null;
  }

  /* Rank one round by raw score and share points between tied players. */
  function scoreRound(results, playerIds) {
    const ids = playerIds.slice();
    const entries = ids.map(id => {
      const raw = results && Object.prototype.hasOwnProperty.call(results, id) ? results[id] : 0;
      const score = raw && typeof raw === "object" ? Number(raw.score) : Number(raw);
      return { playerId: id, score: Number.isFinite(score) ? round2(score) : 0 };
    });
    entries.sort((a, b) => b.score - a.score || ids.indexOf(a.playerId) - ids.indexOf(b.playerId));
    let i = 0;
    while (i < entries.length) {
      let j = i;
      while (j + 1 < entries.length && entries[j + 1].score === entries[i].score) j += 1;
      const slots = POINTS.slice(i, j + 1);
      const avg = round2(slots.reduce((sum, value) => sum + value, 0) / slots.length);
      for (let k = i; k <= j; k += 1) {
        entries[k].rank = i + 1;
        entries[k].points = avg;
        entries[k].tied = j > i;
      }
      i = j + 1;
    }
    return entries;
  }

  function standingsFor(players, roundsCount, roundPoints, roundRanks) {
    const ids = players.map(p => p.id);
    const rows = players.map((player, index) => {
      let total = 0;
      let wins = 0;
      let seconds = 0;
      for (let r = 0; r < roundsCount; r += 1) {
        total += Number(roundPoints?.[r]?.[player.id]) || 0;
        const rank = Number(roundRanks?.[r]?.[player.id]) || 0;
        if (rank === 1) wins += 1;
        if (rank === 2) seconds += 1;
      }
      const lastRank = Number(roundRanks?.[roundsCount - 1]?.[player.id]) || 99;
      return {
        playerId: player.id,
        name: player.name,
        avatar: player.avatar,
        color: player.color,
        order: index,
        total: round2(total),
        wins,
        seconds,
        lastRank
      };
    });
    // Total points, then round wins, then 2nd places, then the final round.
    // Players still level on all four rules share the same place.
    rows.sort((a, b) =>
      b.total - a.total || b.wins - a.wins || b.seconds - a.seconds || a.lastRank - b.lastRank || a.order - b.order
    );
    let place = 0;
    let previousKey = null;
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const key = [row.total, row.wins, row.seconds, row.lastRank].join("|");
      if (key !== previousKey) {
        place = i + 1;
        previousKey = key;
      }
      row.place = place;
      row.key = key;
    }
    const keyCounts = new Map();
    for (const row of rows) keyCounts.set(row.key, (keyCounts.get(row.key) || 0) + 1);
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      row.shared = keyCounts.get(row.key) > 1;
      row.tiebreak = "";
      const levelOnPoints = rows.filter(other => other.total === row.total);
      if (levelOnPoints.length > 1) {
        if (row.shared) {
          row.tiebreak = "Still tied after tie-breakers — shared place";
        } else {
          const above = i > 0 && rows[i - 1].total === row.total ? rows[i - 1] : null;
          const below = rows.slice(i + 1).find(other => other.total === row.total) || null;
          const neighbour = above || below;
          if (neighbour) {
            if (neighbour.wins !== row.wins) row.tiebreak = "Tie-breaker: round wins";
            else if (neighbour.seconds !== row.seconds) row.tiebreak = "Tie-breaker: 2nd places";
            else row.tiebreak = "Tie-breaker: last round place";
          }
        }
      }
      delete row.key;
      delete row.order;
    }
    return rows;
  }

  function standings(state) {
    if (!state) return [];
    return standingsFor(state.players, state.roundsCount, state.roundPoints, state.roundRanks);
  }

  function validateSetup(input) {
    const errors = [];
    const data = input && typeof input === "object" ? input : {};
    const players = Array.isArray(data.players) ? data.players : [];
    if (players.length < MIN_PLAYERS) errors.push("Add at least two players.");
    if (players.length > MAX_PLAYERS) errors.push("A cup can have at most eight players.");
    const names = [];
    for (let i = 0; i < players.length && i < MAX_PLAYERS; i += 1) {
      const name = cleanText(players[i]?.name, 14);
      if (!name) errors.push(`Player ${i + 1} needs a name.`);
      else if (names.some(other => other.toLowerCase() === name.toLowerCase())) errors.push("Player names must be different.");
      names.push(name);
    }
    const roundsCount = Number(data.roundsCount);
    if (!ROUND_OPTIONS.includes(roundsCount)) errors.push("Choose a 3-round or 5-round cup.");
    const games = Array.isArray(data.games) ? data.games : [];
    if (Array.isArray(data.playlist)) {
      const pool = data.playlist.filter(game => GAME_IDS.includes(game));
      if (ROUND_OPTIONS.includes(roundsCount) && new Set(pool).size < roundsCount) errors.push(`Pick at least ${roundsCount} playlist games for ${roundsCount} rounds.`);
      if (games.some(game => !pool.includes(game))) errors.push("Every round game must come from the playlist.");
    }
    if (ROUND_OPTIONS.includes(roundsCount) && games.length !== roundsCount) errors.push(`Choose ${roundsCount} round games.`);
    if (games.some(game => !GAME_IDS.includes(game))) errors.push("One round uses a game that is not in the playlist.");
    if (new Set(games).size !== games.length) errors.push("Each round must use a different game.");
    return { ok: errors.length === 0, errors };
  }

  function createTournament(input) {
    const data = input && typeof input === "object" ? input : {};
    const check = validateSetup(data);
    if (!check.ok) throw new Error(check.errors[0] || "Tournament setup is not valid.");
    const rng = typeof data.rng === "function" ? data.rng : Math.random;
    const now = Number(data.now) || Date.now();
    const players = sanitizePlayers(data.players);
    const roundsCount = Number(data.roundsCount);
    const playlist = Array.isArray(data.playlist)
      ? [...new Set(data.playlist.filter(game => GAME_IDS.includes(game)))]
      : [...new Set(data.games)];
    const round = (count) => Array.from({ length: roundsCount }, () => ({}));
    const id = typeof data.id === "string" && /^[a-z0-9-]{3,60}$/i.test(data.id) ? data.id : makeId("cup", rng);
    return {
      schema: SCHEMA,
      id,
      createdAt: now,
      updatedAt: now,
      players,
      roundsCount,
      playlist,
      randomGames: data.randomGames !== false,
      games: data.games.slice(),
      phase: "pass",
      round: 0,
      turn: 0,
      turnToken: null,
      results: round(),
      roundPoints: round(),
      roundRanks: round(),
      completedAt: null,
      historyId: null
    };
  }

  function beginAttempt(state, token, now) {
    if (!state || state.phase !== "pass") return { ok: false, reason: "not-at-pass-screen" };
    const attemptToken = typeof token === "string" && token.length >= 8 ? token : makeToken();
    state.phase = "playing";
    state.turnToken = attemptToken;
    state.updatedAt = Number(now) || Date.now();
    return { ok: true, token: attemptToken, playerId: currentPlayer(state)?.id || null, gameId: state.games[state.round] };
  }

  /* Accept one real game result. The same turn can score only once. */
  function acceptResult(state, message, options) {
    if (!state) return { accepted: false, reason: "no-tournament" };
    const msg = message && typeof message === "object" ? message : {};
    if (state.phase === "result") {
      const playerId = currentPlayer(state)?.id;
      const existing = playerId ? state.results[state.round]?.[playerId] : null;
      if (existing && typeof msg.token === "string" && msg.token === existing.token) {
        return { accepted: false, duplicate: true, reason: "duplicate-result" };
      }
      return { accepted: false, reason: "not-playing" };
    }
    if (state.phase !== "playing") return { accepted: false, reason: "not-playing" };
    if (!msg.token || msg.token !== state.turnToken) return { accepted: false, reason: "stale-turn-token" };
    const expectedGame = state.games[state.round];
    if (msg.gameId && msg.gameId !== expectedGame) return { accepted: false, reason: "wrong-game" };
    const player = currentPlayer(state);
    if (!player) return { accepted: false, reason: "no-player" };
    const bucket = state.results[state.round];
    if (bucket[player.id]) return { accepted: false, duplicate: true, reason: "duplicate-result" };
    const scoreValue = Number(msg.score);
    if (!Number.isFinite(scoreValue)) return { accepted: false, reason: "bad-score" };
    const now = Number(options?.now) || Date.now();
    const score = Math.max(0, Math.min(10000000, round2(scoreValue)));
    const timeValue = Number(msg.time);
    bucket[player.id] = {
      score,
      won: msg.won === true,
      message: cleanText(msg.message, 200),
      time: Number.isFinite(timeValue) ? round2(Math.max(0, Math.min(100000, timeValue))) : 0,
      at: now,
      token: msg.token,
      gameId: expectedGame
    };
    state.phase = "result";
    state.updatedAt = now;
    return { accepted: true, playerId: player.id, round: state.round, score, gameId: expectedGame };
  }

  function advanceFromResult(state, now) {
    if (!state || state.phase !== "result") return { ok: false, reason: "not-at-result-screen" };
    const stamp = Number(now) || Date.now();
    const ids = state.players.map(p => p.id);
    const order = roundOrder(ids, state.round);
    const roundResults = state.results[state.round] || {};
    if (state.turn + 1 < order.length) {
      state.turn += 1;
      state.phase = "pass";
      state.turnToken = null;
      state.updatedAt = stamp;
      return { ok: true, phase: "pass", round: state.round, turn: state.turn, roundComplete: false };
    }
    if (!order.every(id => roundResults[id])) return { ok: false, reason: "round-incomplete" };
    const ranking = scoreRound(roundResults, ids);
    state.roundPoints[state.round] = {};
    state.roundRanks[state.round] = {};
    for (const entry of ranking) {
      state.roundPoints[state.round][entry.playerId] = entry.points;
      state.roundRanks[state.round][entry.playerId] = entry.rank;
    }
    state.phase = "round-result";
    state.turnToken = null;
    state.updatedAt = stamp;
    return { ok: true, phase: "round-result", round: state.round, roundComplete: true, ranking };
  }

  function advanceFromRound(state, now) {
    if (!state || state.phase !== "round-result") return { ok: false, reason: "not-at-round-result" };
    const stamp = Number(now) || Date.now();
    if (state.round + 1 < state.roundsCount) {
      state.round += 1;
      state.turn = 0;
      state.phase = "pass";
      state.turnToken = null;
      state.updatedAt = stamp;
      return { ok: true, phase: "pass", round: state.round };
    }
    state.phase = "podium";
    state.turn = 0;
    state.turnToken = null;
    state.completedAt = stamp;
    state.updatedAt = stamp;
    return { ok: true, phase: "podium", standings: standings(state) };
  }

  function pickRandomGames(pool, count, rng) {
    const random = typeof rng === "function" ? rng : Math.random;
    const unique = [...new Set((Array.isArray(pool) ? pool : []).filter(game => GAME_IDS.includes(game)))];
    if (count < 1 || unique.length < count) return null;
    for (let i = unique.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [unique[i], unique[j]] = [unique[j], unique[i]];
    }
    return unique.slice(0, count);
  }

  function createRematch(state, options) {
    if (!state || !Array.isArray(state.players)) return null;
    const opts = options && typeof options === "object" ? options : {};
    const rng = typeof opts.rng === "function" ? opts.rng : Math.random;
    const roundsCount = state.roundsCount;
    const playlist = Array.isArray(state.playlist) && new Set(state.playlist.filter(g => GAME_IDS.includes(g))).size >= roundsCount
      ? [...new Set(state.playlist.filter(g => GAME_IDS.includes(g)))]
      : [...new Set(state.games.filter(g => GAME_IDS.includes(g)))];
    const randomise = opts.newGames === true ? true : opts.randomGames !== undefined ? !!opts.randomGames : state.randomGames !== false;
    let games = randomise ? pickRandomGames(playlist, roundsCount, rng) : state.games.slice();
    if (!games || games.length !== roundsCount) games = state.games.slice();
    return createTournament({
      players: state.players.map(p => ({ ...p })),
      roundsCount,
      games,
      playlist,
      randomGames: randomise,
      rng,
      now: opts.now
    });
  }

  /* Load an interrupted tournament safely. An unfinished attempt goes back to
     that player's pass screen, so no turn is skipped and no score is invented. */
  function normalizeActive(raw) {
    if (!raw || typeof raw !== "object" || raw.schema !== SCHEMA) return null;
    const players = sanitizePlayers(raw.players);
    if (!players) return null;
    const roundsCount = ROUND_OPTIONS.includes(Number(raw.roundsCount)) ? Number(raw.roundsCount) : 0;
    if (!roundsCount) return null;
    const games = Array.isArray(raw.games) ? raw.games.slice(0, roundsCount) : [];
    if (games.length !== roundsCount || games.some(game => !GAME_IDS.includes(game))) return null;
    const pidSet = new Set(players.map(p => p.id));
    const ids = players.map(p => p.id);
    const playlist = Array.isArray(raw.playlist)
      ? [...new Set(raw.playlist.filter(game => GAME_IDS.includes(game)))]
      : [...new Set(games)];
    const results = Array.from({ length: roundsCount }, () => ({}));
    if (Array.isArray(raw.results)) {
      for (let r = 0; r < roundsCount; r += 1) {
        const source = raw.results[r];
        if (!source || typeof source !== "object") continue;
        for (const pid of Object.keys(source)) {
          if (!pidSet.has(pid)) continue;
          const entry = source[pid];
          if (!entry || typeof entry !== "object") continue;
          const scoreValue = Number(entry.score);
          if (!Number.isFinite(scoreValue)) continue;
          results[r][pid] = {
            score: Math.max(0, Math.min(10000000, round2(scoreValue))),
            won: entry.won === true,
            message: cleanText(entry.message, 200),
            time: Number.isFinite(Number(entry.time)) ? round2(Math.max(0, Math.min(100000, Number(entry.time)))) : 0,
            at: Number(entry.at) || 0,
            token: typeof entry.token === "string" ? entry.token.slice(0, 80) : "",
            gameId: games[r]
          };
        }
      }
    }
    const roundPoints = Array.from({ length: roundsCount }, () => ({}));
    const roundRanks = Array.from({ length: roundsCount }, () => ({}));
    let completedCount = 0;
    for (let r = 0; r < roundsCount; r += 1) {
      if (!ids.every(id => results[r][id])) break;
      const ranking = scoreRound(results[r], ids);
      for (const entry of ranking) {
        roundPoints[r][entry.playerId] = entry.points;
        roundRanks[r][entry.playerId] = entry.rank;
      }
      completedCount += 1;
    }
    const rawRound = clampInt(raw.round, 0, roundsCount - 1);
    let phase;
    let round;
    let turn = 0;
    if (completedCount === roundsCount) {
      round = roundsCount - 1;
      phase = raw.phase === "round-result" ? "round-result" : "podium";
    } else if (raw.phase === "round-result" && completedCount > 0 && rawRound === completedCount - 1) {
      // The round summary of the last finished round was on screen when the page closed.
      round = rawRound;
      phase = "round-result";
      for (let r = round + 1; r < roundsCount; r += 1) {
        results[r] = {};
        roundPoints[r] = {};
        roundRanks[r] = {};
      }
    } else {
      round = completedCount;
      // Drop anything recorded for later rounds or beyond the first unfinished round.
      for (let r = round + 1; r < roundsCount; r += 1) {
        results[r] = {};
        roundPoints[r] = {};
        roundRanks[r] = {};
      }
      const order = roundOrder(ids, round);
      const rawTurn = clampInt(raw.turn, 0, order.length - 1);
      let firstMissing = 0;
      while (firstMissing < order.length && results[round][order[firstMissing]]) firstMissing += 1;
      phase = "pass";
      if (raw.phase === "result" && Number(raw.round) === round && results[round][order[rawTurn]] && rawTurn === firstMissing - 1) {
        phase = "result";
        turn = rawTurn;
      } else {
        turn = firstMissing < order.length ? firstMissing : order.length - 1;
        phase = "pass";
      }
    }
    const id = typeof raw.id === "string" && /^[a-z0-9-]{3,60}$/i.test(raw.id) ? raw.id : makeId("cup");
    return {
      schema: SCHEMA,
      id,
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Number(raw.updatedAt) || Date.now(),
      players,
      roundsCount,
      playlist,
      randomGames: raw.randomGames !== false,
      games,
      phase,
      round,
      turn,
      turnToken: null,
      results,
      roundPoints,
      roundRanks,
      completedAt: phase === "podium" ? (Number(raw.completedAt) || Date.now()) : null,
      historyId: phase === "podium" && typeof raw.historyId === "string" && /^[a-z0-9-]{3,80}$/i.test(raw.historyId) ? raw.historyId : null
    };
  }

  function createHistoryRecord(state, now) {
    if (!state || !Array.isArray(state.players)) return null;
    const roundsCount = state.roundsCount;
    const complete = state.results && state.results.length === roundsCount &&
      state.results.every(bucket => state.players.every(player => bucket && bucket[player.id]));
    if (!complete) return null;
    const stamp = Number(now) || Date.now();
    const standingsRows = standings(state);
    return {
      id: typeof state.historyId === "string" && /^[a-z0-9-]{3,80}$/i.test(state.historyId) ? state.historyId : makeId("cup"),
      finishedAt: Number(now) || Number(state.completedAt) || stamp,
      createdAt: Number(state.createdAt) || stamp,
      roundsCount,
      players: state.players.map(player => ({ ...player })),
      playlist: Array.isArray(state.playlist) ? state.playlist.slice() : [],
      games: state.games.slice(),
      randomGames: state.randomGames !== false,
      results: state.results.map(bucket => {
        const clean = {};
        for (const player of state.players) {
          const entry = bucket[player.id];
          clean[player.id] = {
            score: round2(entry.score),
            won: entry.won === true,
            message: cleanText(entry.message, 200),
            time: round2(entry.time || 0),
            at: Number(entry.at) || 0
          };
        }
        return clean;
      }),
      roundPoints: state.roundPoints.map(bucket => ({ ...bucket })),
      roundRanks: state.roundRanks.map(bucket => ({ ...bucket })),
      standings: standingsRows.map(row => ({
        playerId: row.playerId,
        name: row.name,
        avatar: row.avatar,
        color: row.color,
        place: row.place,
        total: row.total,
        wins: row.wins,
        seconds: row.seconds,
        lastRank: row.lastRank,
        shared: row.shared,
        tiebreak: row.tiebreak
      })),
      champions: standingsRows.filter(row => row.place === 1).map(row => row.playerId)
    };
  }

  function rebuildHistoryRecord(raw) {
    if (!raw || typeof raw !== "object") return null;
    const players = sanitizePlayers(raw.players);
    if (!players) return null;
    const roundsCount = ROUND_OPTIONS.includes(Number(raw.roundsCount)) ? Number(raw.roundsCount) : 0;
    if (!roundsCount) return null;
    const games = Array.isArray(raw.games) ? raw.games.slice(0, roundsCount) : [];
    if (games.length !== roundsCount || games.some(game => !GAME_IDS.includes(game))) return null;
    const results = Array.from({ length: roundsCount }, () => ({}));
    if (!Array.isArray(raw.results) || raw.results.length < roundsCount) return null;
    for (let r = 0; r < roundsCount; r += 1) {
      const source = raw.results[r];
      if (!source || typeof source !== "object") return null;
      for (const player of players) {
        const entry = source[player.id];
        if (!entry || typeof entry !== "object") return null;
        const scoreValue = Number(entry.score);
        if (!Number.isFinite(scoreValue)) return null;
        results[r][player.id] = {
          score: Math.max(0, Math.min(10000000, round2(scoreValue))),
          won: entry.won === true,
          message: cleanText(entry.message, 200),
          time: Number.isFinite(Number(entry.time)) ? round2(Math.max(0, Math.min(100000, Number(entry.time)))) : 0,
          at: Number(entry.at) || 0,
          token: "",
          gameId: games[r]
        };
      }
    }
    const ids = players.map(p => p.id);
    const roundPoints = [];
    const roundRanks = [];
    for (let r = 0; r < roundsCount; r += 1) {
      const points = {};
      const ranks = {};
      for (const entry of scoreRound(results[r], ids)) {
        points[entry.playerId] = entry.points;
        ranks[entry.playerId] = entry.rank;
      }
      roundPoints.push(points);
      roundRanks.push(ranks);
    }
    const pseudo = {
      players,
      roundsCount,
      results,
      roundPoints,
      roundRanks,
      games,
      playlist: Array.isArray(raw.playlist) ? [...new Set(raw.playlist.filter(game => GAME_IDS.includes(game)))] : [...new Set(games)],
      randomGames: raw.randomGames !== false,
      createdAt: Number(raw.createdAt) || Number(raw.finishedAt) || Date.now(),
      completedAt: Number(raw.finishedAt) || Date.now()
    };
    const record = createHistoryRecord(pseudo, Number(raw.finishedAt) || Date.now());
    if (typeof raw.id === "string" && /^[a-z0-9-]{3,80}$/i.test(raw.id)) record.id = raw.id;
    return record;
  }

  function normalizeHistory(rawList) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const list = [];
    for (const item of rawList) {
      const record = rebuildHistoryRecord(item);
      if (!record || seen.has(record.id)) continue;
      seen.add(record.id);
      list.push(record);
      if (list.length >= HISTORY_LIMIT) break;
    }
    return list.sort((a, b) => b.finishedAt - a.finishedAt);
  }

  function normalizePlaylists(rawList) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const list = [];
    for (const item of rawList) {
      if (!item || typeof item !== "object") continue;
      const name = cleanText(item.name, 30);
      const games = Array.isArray(item.games) ? [...new Set(item.games.filter(game => GAME_IDS.includes(game)))] : [];
      if (!name || !games.length) continue;
      let id = typeof item.id === "string" && /^[a-z0-9-]{3,60}$/i.test(item.id) ? item.id : makeId("list");
      while (seen.has(id)) id = makeId("list");
      seen.add(id);
      list.push({
        id,
        name,
        games: games.slice(0, GAME_IDS.length),
        createdAt: Number(item.createdAt) || Date.now()
      });
      if (list.length >= PLAYLIST_LIMIT) break;
    }
    return list;
  }

  return Object.freeze({
    SCHEMA, MIN_PLAYERS, MAX_PLAYERS, ROUND_OPTIONS, HISTORY_LIMIT, PLAYLIST_LIMIT,
    POINTS, GAME_IDS, COLORS, AVATARS, KEYS, PHASES,
    clampInt, round2, formatPoints, placeLabel, cleanText, makeId, makeToken,
    pointsTable, normalizePlayer, sanitizePlayers, roundOrder, currentPlayer,
    scoreRound, standings, validateSetup, createTournament, beginAttempt, acceptResult,
    advanceFromResult, advanceFromRound, pickRandomGames, createRematch,
    normalizeActive, createHistoryRecord, normalizeHistory, normalizePlaylists
  });
});
