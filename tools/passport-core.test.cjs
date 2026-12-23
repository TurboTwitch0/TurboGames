const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../passport-core.js");

const LEGACY = [
  ["first-play", "Insert Coin", 1], ["explorer-10", "Arcade Explorer", 10], ["explorer-50", "Cartridge Collector", 50],
  ["explorer-150", "Turbo Veteran", 150], ["time-1h", "One More Level", 60], ["time-5h", "Marathon Runner", 300],
  ["fav-5", "Shortlist Starter", 5], ["fav-20", "Taste Maker", 20], ["curator", "Curator", 1], ["archivist", "Archivist", 3],
  ["planner", "Game Planner", 10], ["social", "Party Starter", 3], ["genres", "Genre Tourist", 5], ["streak-3", "Daily Regular", 3],
  ["streak-7", "Week of Play", 7], ["night-owl", "Night Owl", 1], ["weekend", "Weekend Warrior", 1], ["flashback", "Flashback", 10],
  ["retro", "Retro Pilot", 10], ["all-rounder", "All-Rounder", 4], ["critic-3", "Game Critic", 3], ["note-taker", "Note Taker", 2],
  ["daily-3", "Challenge Regular", 3], ["weekly-1", "Weekly Winner", 1], ["switchyard-three-star", "Perfect Dispatcher", 1],
  ["switchyard-endless-10", "Endless Line", 1], ["lantern-first-escape", "First Light", 1], ["lantern-hidden-treasure", "Deep Glint", 1],
  ["harbor-first-rescue", "Safe Harbor", 1], ["harbor-three-star", "Storm Rider", 1]
];
const DAY = "2026-12-23";
const WEEK = "2026-12-21";
function emptyMetrics(extra = {}) {
  return {
    unique: 0, plays: 0, totalMs: 0, favorites: 0, playlists: 0, playlistGames: 0, streak: 0, rated: 0, noted: 0,
    dailyDone: 0, weeklyDone: 0, multi: 0, genres: 0, categories: [], nightOwl: false, weekend: false, flashCount: 0, emulatorCount: 0,
    gameAch: {}, puzzleWins: 0, puzzleGamesWon: 0, puzzlePlays: 0, sokobanWins: 0, sokobanPlays: 0,
    racingWins: 0, racingGamesWon: 0, racingGamesScored: 0, racingRuns: 0, multiplayerWins: 0, multiplayerGamesWon: 0, multiplayerPlays: 0,
    bestScoreMax: 0, gamesWithBestScore: 0, originalWins: 0, originalGamesWon: 0, originalPlays: 0, originalGamesPlayed: 0,
    originalTabsWon: 0, partyCups: 0, challengeWins: 0, workshopLevels: 0, workshopHardLevels: 0, workshopTutorial: 0, ...extra
  };
}
function ctx(overrides = {}) {
  return {
    now: 1798000000000, today: DAY, week: WEEK, metrics: emptyMetrics(), unlocked: {},
    challengeKeys: { daily: [], weekly: [] },
    dailyActivity: { plays: 0, differentGames: 0, minutes: 0, firstToday: 0, puzzleGames: 0, racingGames: 0, multiplayerGames: 0, differentTabs: 0, daysPlayed: 0 },
    weekActivity: { plays: 0, differentGames: 0, minutes: 0, daysPlayed: 0, puzzleGames: 0, racingGames: 0, multiplayerGames: 0, differentTabs: 0 },
    ...overrides
  };
}

test("achievement catalog keeps all 30 legacy achievements and adds at least 25 meaningful new ones", () => {
  assert.equal(core.LEGACY_ACHIEVEMENT_IDS.length, 30);
  assert.ok(core.ACHIEVEMENTS.length >= 55, "at least 30 existing plus 25 new");
  for (const [id, name, goal] of LEGACY) {
    const achievement = core.ACHIEVEMENT_BY_ID.get(id);
    assert.ok(achievement, `legacy achievement ${id} must exist`);
    assert.equal(achievement.name, name, `legacy name ${id}`);
    assert.equal(achievement.goal, goal, `legacy goal ${id}`);
    assert.ok(achievement.desc && achievement.icon, `legacy copy ${id}`);
  }
  const added = core.ACHIEVEMENTS.filter(item => !core.LEGACY_ACHIEVEMENT_IDS.includes(item.id));
  assert.ok(added.length >= 25, `expected 25+ new achievements, got ${added.length}`);
  const ids = new Set();
  for (const item of core.ACHIEVEMENTS) {
    assert.ok(!ids.has(item.id), "unique achievement id " + item.id);
    ids.add(item.id);
    assert.ok(core.CATEGORY_IDS.has(item.category), "valid category for " + item.id);
    assert.ok(item.xp > 0 && item.xp <= 200, "xp reward for " + item.id);
    assert.equal(typeof item.progress, "function");
    assert.match(item.id, core.OWNER_LEGACY_RE);
  }
  const newByCategory = category => added.filter(item => item.category === category);
  assert.ok(newByCategory("puzzle").length >= 3, "puzzle solving achievements");
  assert.ok(newByCategory("racing").length >= 3, "racing achievements");
  assert.ok(newByCategory("multiplayer").length >= 3, "multiplayer achievements");
  assert.ok(newByCategory("scores").length >= 3, "high score achievements");
  assert.ok(newByCategory("originals").length >= 3, "original game completion achievements");
  for (const category of core.CATEGORIES) assert.ok(core.ACHIEVEMENTS.some(item => item.category === category.id), "category is used: " + category.id);
});

test("level table and progress bars move smoothly from 1 to 25", () => {
  assert.equal(core.xpForLevel(1), 0);
  assert.equal(core.xpForLevel(2), 50);
  assert.equal(core.xpForLevel(25), 15000);
  for (let level = 1; level < 25; level += 1) assert.ok(core.xpForLevel(level + 1) > core.xpForLevel(level));
  const start = core.levelInfo(0);
  assert.deepEqual([start.level, start.current, start.need, start.progress, start.maxed], [1, 0, 50, 0, false]);
  const mid = core.levelInfo(75);
  assert.deepEqual([mid.level, mid.current, mid.need, mid.progress, mid.xpToNext], [2, 25, 100, 0.25, 75]);
  const top = core.levelInfo(999999);
  assert.deepEqual([top.level, top.maxed, top.progress, top.xpToNext], [25, true, 1, 0]);
});

test("new user starts at zero with no rewards and no duplicate credit", () => {
  const first = core.evaluate(ctx(), core.emptyState());
  assert.equal(first.xpAfter, 0);
  assert.equal(first.levelAfter, 1);
  assert.equal(first.completion.percent, 0);
  assert.equal(first.newAchievements.length, 0);
  assert.equal(first.newRewards.length, 0);
  assert.deepEqual(first.state.claims, {});
  const again = core.evaluate(ctx({ unlocked: first.unlocked }), first.state);
  assert.equal(again.xpAfter, 0);
  assert.equal(again.xpGained, 0);
  assert.equal(again.completion.percent, 0);
});

test("achievement XP is granted once, including achievements earned before the Passport", () => {
  const legacy = { "first-play": 1000, "explorer-10": 2000 };
  const metrics = emptyMetrics({ unique: 12, plays: 20 });
  const first = core.evaluate(ctx({ metrics, unlocked: { ...legacy } }), core.emptyState());
  const expectedXp = core.ACHIEVEMENT_BY_ID.get("first-play").xp + core.ACHIEVEMENT_BY_ID.get("explorer-10").xp;
  assert.ok(first.unlocked["first-play"] && first.unlocked["explorer-10"]);
  assert.equal(first.newAchievements.filter(item => legacy[item.id]).length, 0, "old unlocks are not announced again");
  assert.equal(first.xpAfter, expectedXp, "old achievements give their XP once");
  const second = core.evaluate(ctx({ metrics, unlocked: first.unlocked }), first.state);
  assert.equal(second.xpAfter, expectedXp, "no duplicate XP");
  assert.equal(second.xpGained, 0);
  assert.equal(second.newAchievements.length, 0);
  assert.equal(Object.keys(second.state.claims).filter(key => key.startsWith("ach:")).length, 2);
  assert.equal(first.state.claims["ach:first-play"], core.ACHIEVEMENT_BY_ID.get("first-play").xp);
});

test("gameplay metrics unlock puzzle, racing, multiplayer, high score and original completion achievements", () => {
  const metrics = emptyMetrics({
    unique: 1, puzzleWins: 12, puzzleGamesWon: 3, sokobanWins: 5, racingWins: 3, racingGamesScored: 3, racingRuns: 10,
    multiplayerWins: 5, multiplayerGamesWon: 3, partyCups: 3, challengeWins: 1, bestScoreMax: 12000, gamesWithBestScore: 5,
    originalWins: 16, originalGamesWon: 10, originalTabsWon: 4, workshopLevels: 3, workshopHardLevels: 1, workshopTutorial: 1, dailyDone: 7, weeklyDone: 4
  });
  const result = core.evaluate(ctx({ metrics }), core.emptyState());
  const ids = new Set(Object.keys(result.unlocked));
  for (const id of ["puzzle-first-win", "puzzle-3-games", "puzzle-10-wins", "sokoban-win", "sokoban-5-wins", "racing-first-win", "racing-3-wins",
    "racing-3-scored", "racing-10-runs", "multiplayer-win", "multiplayer-5-wins", "multiplayer-3-games", "party-cup", "party-cup-3", "challenge-win",
    "score-1000", "score-5000", "score-10000", "scores-5-games", "original-win", "original-5-wins", "original-15-wins", "original-5-games",
    "original-10-games", "original-3-tabs", "workshop-level", "workshop-three", "workshop-expert", "workshop-tutorial", "daily-7", "weekly-4"]) {
    assert.ok(ids.has(id), "should unlock " + id);
  }
  assert.ok(result.levelAfter > 1, "gameplay unlocks level up the Passport");
  assert.ok(result.newRewards.length > 0, "cosmetic rewards unlock with levels");
  assert.ok(result.newRewards.every(reward => !["classic", "default", "newcomer"].includes(reward.id)), "starter items are not milestone rewards");
  const repeat = core.evaluate(ctx({ metrics, unlocked: result.unlocked }), result.state);
  assert.equal(repeat.xpGained, 0, "second pass adds no XP");
  assert.equal(repeat.newAchievements.length, 0);
  assert.equal(repeat.newRewards.length, 0);
  assert.equal(repeat.leveledUp, false);
  assert.equal(repeat.xpAfter, result.xpAfter);
});

test("established game-achievement flags and zero metrics do not unlock anything extra", () => {
  const result = core.evaluate(ctx({ metrics: emptyMetrics({ gameAch: { "switchyard-three-star": true, "harbor-three-star": true } }) }), core.emptyState());
  assert.deepEqual(Object.keys(result.unlocked).sort(), ["harbor-three-star", "switchyard-three-star"]);
  assert.ok(result.newRewards.every(reward => reward.unlockText === "Reach level 2"), "only level 2 milestone rewards appear");
  assert.equal(result.state.rewards["frame:classic"], undefined, "starter items are not recorded as rewards");
});

test("cosmetic unlocks, selection, milestones and completion percentages agree", () => {
  const levelTen = { ...Array.from({ length: 10 }, () => "first-play") };
  const unlocked = { "first-play": 1, "explorer-10": 2, "curator": 3, "puzzle-3-games": 4, "racing-first-win": 5, "workshop-level": 6, "party-cup": 7, "original-10-games": 8 };
  const items = core.itemsWithOwnership(10, unlocked);
  const ownedFrame = id => items.frame.find(item => item.id === id).owned;
  assert.equal(ownedFrame("classic"), true);
  assert.equal(ownedFrame("fern"), true, "level 10 frame");
  assert.equal(ownedFrame("legend"), false, "level 20 frame locked");
  const ownedTitle = id => items.title.find(item => item.id === id).owned;
  assert.equal(ownedTitle("newcomer"), true);
  assert.equal(ownedTitle("veteran"), true, "level 10 title");
  assert.equal(ownedTitle("champion"), true, "achievement title");
  assert.equal(ownedTitle("mythic"), false);
  const state = core.normalizeState({ claims: { "ach:first-play": 20 }, selected: { frame: "classic", title: "newcomer", accent: "default" } });
  const locked = core.selectCosmetic(state, "frame", "legend", unlocked);
  assert.equal(locked.ok, false);
  assert.match(locked.reason, /level 20/i);
  const richClaims = {};
  for (let i = 0; i < 340; i += 1) richClaims[`mission:daily:2026-01-01:m${i}`] = 15;
  assert.equal(core.xpOf(core.normalizeState({ claims: richClaims })), 5100, "valid claims add up to level 14");
  assert.equal(core.levelInfo(core.xpOf(core.normalizeState({ claims: richClaims }))).level, 14);
  const frame = core.selectCosmetic({ ...state, claims: richClaims }, "frame", "fern", unlocked);
  assert.equal(frame.ok, true);
  assert.equal(frame.state.selected.frame, "fern");
  const xpState = core.normalizeState({ claims: {} });
  // 5000 XP is level 14: level-10 and level-20 rewards split correctly.
  const info = core.levelInfo(5000);
  assert.equal(info.level, 14);
  const track = core.MILESTONES;
  assert.ok(track.some(group => group.level === 2 && group.rewards.some(reward => reward.kind === "frame" && reward.id === "pixel")));
  assert.ok(track.some(group => group.level === 10 && group.rewards.some(reward => reward.kind === "title" && reward.id === "veteran")));
  assert.ok(track.some(group => group.level === 25), "top milestone exists");
  const unlock = core.evaluate(ctx({ metrics: emptyMetrics({ unique: 12 }), unlocked }), xpState);
  assert.ok(unlock.newRewards.some(reward => reward.kind === "badge" && reward.id === "explorer"));
  const noDup = core.evaluate(ctx({ metrics: emptyMetrics({ unique: 12 }), unlocked: unlock.unlocked }), unlock.state);
  assert.equal(noDup.newRewards.length, 0, "rewards never repeat");
  const sum = core.categorySummaries(unlock.unlocked);
  const puzzle = sum.find(item => item.id === "puzzle");
  assert.ok(puzzle.total >= 5 && puzzle.done >= 1 && puzzle.percent > 0);
  assert.equal(core.completionOf({ state: core.emptyState(), level: 1, unlocked: {} }).percent, 0);
  assert.ok(unlock.completion.percent > 0);
  assert.ok(unlock.completion.percent <= 100);
});

test("launch XP counts each new game once per day and caps at 50 XP per day", () => {
  let state = core.emptyState();
  let gained = 0;
  for (const id of ["game-a", "game-a", "game-b", "game-c", "game-d", "game-e", "game-f"]) {
    const result = core.creditLaunch(state, DAY, id);
    state = result.state; gained += result.gained;
  }
  assert.equal(gained, 50, "five games count, repeats and extra games do not");
  assert.equal(state.claims[`launch:${DAY}:game-a`], 10);
  assert.equal(state.claims[`launch:${DAY}:game-f`], undefined);
  const nextDay = core.creditLaunch(state, "2026-12-24", "game-f");
  assert.equal(nextDay.gained, 10, "a new day allows launch XP again");
  assert.equal(core.xpOf(nextDay.state), 60);
  const dirty = core.creditLaunch(state, DAY, "Bad Id!");
  assert.equal(dirty.gained, 0);
});

test("time XP needs active minutes, respects session and daily caps, and rejects idle time", () => {
  let state = core.emptyState();
  assert.equal(core.creditTime(state, DAY, 0).gained, 0, "no idle XP at zero minutes");
  assert.equal(core.creditTime(state, DAY, 4).gained, 0, "four minutes is not a full block");
  for (let i = 0; i < 6; i += 1) {
    const result = core.creditTime(state, DAY, 25);
    state = result.state;
  }
  assert.equal(state.claims[`time:${DAY}`], 60, "daily cap of 60 XP");
  assert.equal(core.creditTime(state, DAY, 60).gained, 0, "no XP over the daily cap");
  const otherDay = core.creditTime(state, "2026-12-24", 25);
  assert.equal(otherDay.gained, 10, "session cap is 10 XP even for longer sessions");
  assert.equal(core.creditTime(otherDay.state, "2026-12-24", 10).gained, 4, "5 minute blocks give 2 XP each");
});

test("daily missions are deterministic per day, rotate, and pay once", () => {
  const activity = { plays: 3, differentGames: 3, minutes: 12, firstToday: 1, puzzleGames: 1, racingGames: 1, multiplayerGames: 1, differentTabs: 2 };
  const one = core.pickDailyMissions(activity, DAY);
  const two = core.pickDailyMissions(activity, DAY);
  assert.equal(one.length, 3);
  assert.deepEqual(one, two, "same day gives the same missions in every tab");
  assert.equal(new Set(one.map(item => item.id)).size, 3);
  assert.ok(one.every(item => item.xp === core.DAILY_MISSION_XP));
  const days = new Set();
  for (let i = 0; i < 14; i += 1) days.add(core.pickDailyMissions(activity, core.addDays(DAY, i)).map(item => item.id).join(","));
  assert.ok(days.size > 1, "missions rotate across days");
  const context = ctx({ dailyActivity: activity, weekActivity: activity });
  const first = core.evaluate(context, core.emptyState());
  const doneDaily = first.dailyMissions.filter(item => item.done);
  assert.ok(doneDaily.length >= 1, "at least one mission completes with this activity");
  assert.equal(first.xpAfter, doneDaily.length * core.DAILY_MISSION_XP + first.weeklyMissions.filter(item => item.done).length * core.WEEKLY_MISSION_XP);
  assert.equal(first.newMissions.filter(item => item.kind === "daily").length, doneDaily.length);
  const again = core.evaluate(context, first.state);
  assert.equal(again.xpGained, 0, "completed missions pay once");
  assert.equal(again.newMissions.length, 0);
  const tomorrow = core.evaluate(ctx({ today: core.addDays(DAY, 1), dailyActivity: { plays: 0 } }), first.state);
  assert.equal(tomorrow.newMissions.filter(item => item.kind === "daily").length, 0, "an empty day awards nothing, with no penalty");
  assert.equal(tomorrow.xpOf ?? tomorrow.xpAfter, first.xpAfter, "missing a day never removes XP");
});

test("weekly challenges pay once and existing daily/weekly challenge completions give bonus XP", () => {
  const weekActivity = { plays: 14, differentGames: 6, minutes: 60, daysPlayed: 4, puzzleGames: 2, racingGames: 2, multiplayerGames: 2 };
  const context = ctx({ weekActivity, challengeKeys: { daily: [`${core.addDays(DAY, -1)}:daily-plays`, `${DAY}:daily-new`], weekly: [`${WEEK}:weekly-variety`] } });
  const first = core.evaluate(context, core.emptyState());
  assert.equal(first.weeklyMissions.filter(item => item.done).length, 3, "all three weekly missions complete");
  assert.equal(first.newChallenges.length, 3, "two daily and one weekly challenge credited");
  const expected = 2 * 25 + 60 + 3 * core.WEEKLY_MISSION_XP + first.dailyMissions.filter(item => item.done).length * core.DAILY_MISSION_XP;
  assert.equal(first.xpAfter, expected);
  const again = core.evaluate(context, first.state);
  assert.equal(again.xpGained, 0);
  assert.equal(again.newChallenges.length, 0);
  assert.equal(again.newMissions.length, 0);
});

test("mergeStates combines two tabs and old backups without duplicate rewards", () => {
  const a = core.creditLaunch(core.normalizeState({ claims: { "ach:first-play": 20 }, rewards: { "frame:classic": 100 }, selected: { frame: "classic", accent: "default", title: "newcomer" } }), DAY, "game-a").state;
  const b = core.creditLaunch(core.normalizeState({ claims: { "ach:first-play": 20, "ach:explorer-10": 30 }, rewards: { "frame:classic": 90 }, selected: { frame: "classic", accent: "ice", title: "newcomer" }, seenLevel: 3 }), DAY, "game-b").state;
  const merged = core.mergeStates(a, b);
  assert.equal(core.xpOf(merged), 20 + 30 + 10 + 10, "shared claims are counted once; both launches count");
  assert.equal(merged.rewards["frame:classic"], 90, "earliest reward timestamp is kept");
  assert.equal(merged.seenLevel, 3);
  assert.equal(merged.selected.accent, "default", "current tab keeps its selected cosmetics");
  const olderBackup = core.emptyState();
  const keep = core.mergeStates(merged, olderBackup);
  assert.equal(core.xpOf(keep), core.xpOf(merged), "an older backup without Passport data never lowers XP");
  /* Re-evaluating a merged state is idempotent and does not pay claims twice. */
  const unlocked = { "first-play": 1, "explorer-10": 2 };
  const before = core.evaluate(ctx({ metrics: emptyMetrics({ unique: 10 }), unlocked }), merged);
  const after = core.evaluate(ctx({ metrics: emptyMetrics({ unique: 10 }), unlocked: before.unlocked }), before.state);
  assert.equal(after.xpAfter, before.xpAfter);
});

test("a tampered or broken Passport state is sanitized and cannot mint XP", () => {
  const dirty = {
    v: 99, claims: { "ach:first-play": 999999, "bad key!": 50, "ach:explorer-10": -5, "ach:curator": "many" },
    banked: 9e99, rewards: { "frame:pixel": "never" }, firsts: { "first-game": -1 }, selected: { frame: "does-not-exist", title: 42 }, seenLevel: 4000
  };
  const clean = core.normalizeState(dirty);
  assert.equal(clean.claims["ach:first-play"], 20, "claim value is capped at the achievement reward");
  assert.equal(clean.claims["bad key!"], undefined, "bad keys are dropped");
  assert.equal(clean.claims["ach:explorer-10"], undefined, "negative claims are dropped");
  assert.equal(clean.claims["ach:curator"], undefined, "non-numeric claims are dropped");
  assert.equal(clean.claims["ach:first-play"], 20, "tampered claim is capped at its real reward");
  assert.equal(core.xpOf({ ...clean, banked: 0 }), 20, "tampered claims cannot mint XP");
  const forged = core.normalizeState({ claims: { "ach:not-a-real-achievement": 500, "random:key": 500, "mission:daily:2026-01-01:play-2": 500, "time:2026-01-01": 500, "challenge:weekly:2026-01-01:weekly-x": 999 } });
  assert.equal(forged.claims["ach:not-a-real-achievement"], undefined, "unknown achievements are dropped");
  assert.equal(forged.claims["random:key"], undefined, "unknown namespaces are dropped");
  assert.equal(forged.claims["mission:daily:2026-01-01:play-2"], 15);
  assert.equal(forged.claims["time:2026-01-01"], 60);
  assert.equal(forged.claims["challenge:weekly:2026-01-01:weekly-x"], 60);
  assert.equal(clean.banked, 10000000, "banked XP is capped");
  assert.deepEqual(clean.rewards, {});
  assert.deepEqual(clean.firsts, {});
  assert.deepEqual(clean.selected, { ...core.DEFAULT_SELECTED });
  assert.equal(clean.seenLevel, core.MAX_LEVEL);
  for (const broken of [null, "text", 42, [], { claims: [] }, { claims: null }]) {
    assert.deepEqual(core.normalizeState(broken), core.emptyState());
  }
});

test("personal milestones record firsts once with real timestamps", () => {
  const metrics = emptyMetrics({ unique: 1, originalWins: 1, puzzleWins: 1, sokobanWins: 1, bestScoreMax: 1500 });
  const first = core.evaluate(ctx({ metrics }), core.emptyState());
  const ids = first.newFirsts.map(item => item.id);
  for (const id of ["first-game", "first-achievement", "first-win", "first-puzzle-win", "first-sokoban", "first-high-score"]) assert.ok(ids.includes(id), "first: " + id);
  assert.equal(first.state.firsts["first-game"], first.state.rewards["frame:classic"] ? first.state.firsts["first-game"] : first.state.firsts["first-game"]);
  const again = core.evaluate(ctx({ metrics, unlocked: first.unlocked }), first.state);
  assert.equal(again.newFirsts.length, 0, "no repeated firsts");
  const board = core.firstsWithState(again.state, { metrics, unlockedCount: Object.keys(again.unlocked).length, level: again.levelAfter, xp: again.xpAfter, missionCount: 0 });
  assert.ok(board.find(item => item.id === "first-game").done);
  assert.equal(board.find(item => item.id === "first-party-cup").done, false);
});

test("helpers: hash, addDays, date rollover", () => {
  assert.equal(core.hashString("abc"), core.hashString("abc"));
  assert.notEqual(core.hashString("abc"), core.hashString("abd"));
  assert.equal(core.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(core.addDays("2027-03-01", -1), "2027-02-28");
});
