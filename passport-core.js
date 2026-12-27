/* TurboGames Arcade Passport — pure progression rules shared by the site and Node tests.
   No DOM, no storage access. Everything is computed from verified play data. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TurboPassportCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SCHEMA = 1;
  const KEYS = Object.freeze({ state: "turbogames:plus:passport" });
  const MAX_LEVEL = 25;
  const MAX_CLAIMS = 8000;
  const LEVEL_STEP = 25;

  const OWNER_LEGACY_RE = /^[a-z0-9-]{2,40}$/;
  const KEY_RE = /^[a-z0-9:_-]{2,96}$/;
  const CLAIM_RE = /^(?:ach:[a-z0-9-]{2,40}|challenge:(?:daily|weekly):[0-9a-z:_-]{4,40}|mission:(?:daily|weekly):[0-9]{4}-[0-9]{2}-[0-9]{2}:[a-z0-9-]{2,30}|launch:[0-9]{4}-[0-9]{2}-[0-9]{2}:[a-z0-9-]{3,90}|time:[0-9]{4}-[0-9]{2}-[0-9]{2})$/;

  const clampInt = (value, min, max) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, Math.floor(n)));
  };
  function hashString(text) {
    let hash = 2166136261;
    const value = String(text);
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }
  function addDays(day, offset) {
    const parts = String(day).split("-").map(Number);
    const date = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1));
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  }

  /* ---------- Levels and XP ---------- */
  function xpForLevel(level) {
    const n = clampInt(level, 1, MAX_LEVEL);
    return LEVEL_STEP * (n - 1) * n;
  }
  function levelForXp(xp) {
    const total = clampInt(xp, 0, 1e7);
    let level = 1;
    while (level < MAX_LEVEL && total >= xpForLevel(level + 1)) level += 1;
    return level;
  }
  function levelInfo(xp) {
    const total = clampInt(xp, 0, 1e7);
    const level = levelForXp(total);
    const base = xpForLevel(level);
    const nextAt = level >= MAX_LEVEL ? base : xpForLevel(level + 1);
    const need = Math.max(0, nextAt - base);
    const current = Math.max(0, total - base);
    return {
      xp: total, level, maxLevel: MAX_LEVEL, atLevelStart: base, nextAt,
      current: level >= MAX_LEVEL ? 0 : current,
      need, progress: level >= MAX_LEVEL ? 1 : (need ? Math.min(1, current / need) : 1),
      maxed: level >= MAX_LEVEL,
      xpToNext: level >= MAX_LEVEL ? 0 : Math.max(0, nextAt - total)
    };
  }

  /* ---------- Categories ---------- */
  const CATEGORIES = Object.freeze([
    { id: "start", label: "Getting started", icon: "🎟️" },
    { id: "explore", label: "Explorer", icon: "🧭" },
    { id: "playtime", label: "Playtime", icon: "⏱️" },
    { id: "collection", label: "Collections & ratings", icon: "📁" },
    { id: "challenges", label: "Streaks & challenges", icon: "📅" },
    { id: "puzzle", label: "Puzzle solving", icon: "🧩" },
    { id: "racing", label: "Racing", icon: "🏁" },
    { id: "multiplayer", label: "Multiplayer & friends", icon: "🎮" },
    { id: "scores", label: "High scores", icon: "🎯" },
    { id: "originals", label: "Original games", icon: "🏆" },
    { id: "workshop", label: "Workshop", icon: "🧱" },
    { id: "offline", label: "Offline play", icon: "📥" }
  ]);
  const CATEGORY_IDS = new Set(CATEGORIES.map(category => category.id));

  /* ---------- Achievements (30 existing + 31 new + 6 offline + 10 arcade = 77) ---------- */
  const A = (id, name, desc, icon, category, goal, xp, progress) => Object.freeze({ id, name, desc, icon, category, goal, xp, progress });
  const ACHIEVEMENTS = Object.freeze([
    /* Existing TurboGames achievements. Same ids, names, descriptions, icons and goals. */
    A("first-play", "Insert Coin", "Open your first game", "🕹️", "start", 1, 20, m => m.unique),
    A("explorer-10", "Arcade Explorer", "Play 10 different games", "🧭", "explore", 10, 30, m => m.unique),
    A("explorer-50", "Cartridge Collector", "Play 50 different games", "🎒", "explore", 50, 60, m => m.unique),
    A("explorer-150", "Turbo Veteran", "Play 150 different games", "🏆", "explore", 150, 100, m => m.unique),
    A("time-1h", "One More Level", "Play for 1 hour in total", "⏱️", "playtime", 60, 30, m => Math.floor(m.totalMs / 60000)),
    A("time-5h", "Marathon Runner", "Play for 5 hours in total", "🏃", "playtime", 300, 60, m => Math.floor(m.totalMs / 60000)),
    A("fav-5", "Shortlist Starter", "Save 5 games", "♡", "collection", 5, 20, m => m.favorites),
    A("fav-20", "Taste Maker", "Save 20 games", "💚", "collection", 20, 40, m => m.favorites),
    A("curator", "Curator", "Create your first collection", "📁", "collection", 1, 20, m => m.playlists),
    A("archivist", "Archivist", "Create 3 collections", "🗂️", "collection", 3, 40, m => m.playlists),
    A("planner", "Game Planner", "Put 10 games in collections", "📌", "collection", 10, 30, m => m.playlistGames),
    A("social", "Party Starter", "Play 3 multiplayer games", "🎮", "multiplayer", 3, 30, m => m.multi),
    A("genres", "Genre Tourist", "Play games from 5 genres", "🎨", "explore", 5, 30, m => m.genres),
    A("streak-3", "Daily Regular", "Play on 3 days in a row", "🔥", "challenges", 3, 30, m => m.streak),
    A("streak-7", "Week of Play", "Play on 7 days in a row", "📅", "challenges", 7, 60, m => m.streak),
    A("night-owl", "Night Owl", "Start a game between midnight and 5 AM", "🌙", "challenges", 1, 15, m => m.nightOwl ? 1 : 0),
    A("weekend", "Weekend Warrior", "Play on a Saturday or Sunday", "🛋️", "challenges", 1, 15, m => m.weekend ? 1 : 0),
    A("flashback", "Flashback", "Play 10 Flash games", "⚡", "explore", 10, 30, m => m.flashCount),
    A("retro", "Retro Pilot", "Play 10 emulator games", "📼", "explore", 10, 30, m => m.emulatorCount),
    A("all-rounder", "All-Rounder", "Play a game, a Flash title, an emulator title and an app", "🧩", "explore", 4, 30, m => ["games", "flash", "emulator", "apps"].filter(cat => m.categories.includes(cat)).length),
    A("critic-3", "Game Critic", "Rate 3 games", "⭐", "collection", 3, 20, m => m.rated),
    A("note-taker", "Note Taker", "Write notes on 2 games", "📝", "collection", 2, 20, m => m.noted),
    A("daily-3", "Challenge Regular", "Complete 3 daily challenges", "📅", "challenges", 3, 30, m => m.dailyDone),
    A("weekly-1", "Weekly Winner", "Complete a weekly challenge", "🏅", "challenges", 1, 40, m => m.weeklyDone),
    A("switchyard-three-star", "Perfect Dispatcher", "Earn three stars on any Switchyard Express yard", "🚦", "originals", 1, 40, m => m.gameAch["switchyard-three-star"] ? 1 : 0),
    A("switchyard-endless-10", "Endless Line", "Deliver 10 trains in one Endless Yard run", "🚂", "originals", 1, 40, m => m.gameAch["switchyard-endless-10"] ? 1 : 0),
    A("lantern-first-escape", "First Light", "Escape the Sunken Grotto in Lantern Depths", "🏮", "originals", 1, 40, m => m.gameAch["lantern-first-escape"] ? 1 : 0),
    A("lantern-hidden-treasure", "Deep Glint", "Find a hidden treasure in Lantern Depths", "💎", "originals", 1, 40, m => m.gameAch["lantern-hidden-treasure"] ? 1 : 0),
    A("harbor-first-rescue", "Safe Harbor", "Complete a Harbor Rescue mission", "⛵", "originals", 1, 40, m => m.gameAch["harbor-first-rescue"] ? 1 : 0),
    A("harbor-three-star", "Storm Rider", "Earn three stars in Harbor Rescue", "🌊", "originals", 1, 40, m => m.gameAch["harbor-three-star"] ? 1 : 0),
    A("neon-drift-finish", "Drift Champion", "Complete a lap in Neon Drift Championship", "🏁", "originals", 1, 40, m => m.gameAch["neon-drift-finish"] ? 1 : 0),
    A("sky-courier-land", "Sky Courier", "Complete a delivery contract in Sky Courier", "🛩️", "originals", 1, 40, m => m.gameAch["sky-courier-land"] ? 1 : 0),
    A("tower-fortress-clear", "Fortress Keeper", "Clear a map in Tower Fortress", "🏰", "originals", 1, 40, m => m.gameAch["tower-fortress-clear"] ? 1 : 0),
    A("island-architect-grow", "Island Builder", "Build five structures on one island in Island Architect", "🏝️", "originals", 1, 40, m => m.gameAch["island-architect-grow"] ? 1 : 0),
    A("gravity-switch-flip", "Upside Down", "Complete a level in Gravity Switch", "🔄", "originals", 1, 40, m => m.gameAch["gravity-switch-flip"] ? 1 : 0),
    A("circuit-builder-bright", "Circuit Spark", "Power every bulb in a Circuit Builder level", "🔌", "originals", 1, 40, m => m.gameAch["circuit-builder-bright"] ? 1 : 0),
    A("table-tennis-win", "Table Champion", "Win a match in Turbo Table Tennis", "🏓", "originals", 1, 40, m => m.gameAch["table-tennis-win"] ? 1 : 0),
    A("space-salvage-bank", "Salvage Run", "Bank cargo at the station in Space Salvage", "🚀", "originals", 1, 40, m => m.gameAch["space-salvage-bank"] ? 1 : 0),
    A("dungeon-forge-boss", "Forge Breaker", "Defeat a boss in Dungeon Forge", "⚒️", "originals", 1, 40, m => m.gameAch["dungeon-forge-boss"] ? 1 : 0),
    A("turbo-arena-win", "Arena Champion", "Win a match in Turbo Arena", "🥊", "originals", 1, 40, m => m.gameAch["turbo-arena-win"] ? 1 : 0),

    /* New Arcade Passport achievements. */
    A("puzzle-first-win", "First Solution", "Win any puzzle original game", "🧩", "puzzle", 1, 40, m => m.puzzleWins),
    A("puzzle-3-games", "Puzzle Pro", "Win in 3 different puzzle original games", "🧠", "puzzle", 3, 80, m => m.puzzleGamesWon),
    A("puzzle-10-wins", "Mind Bender", "Win 10 puzzle runs in total", "💡", "puzzle", 10, 80, m => m.puzzleWins),
    A("sokoban-win", "Warehouse Worker", "Complete a Sokoban Warehouse level", "📦", "puzzle", 1, 40, m => m.sokobanWins),
    A("sokoban-5-wins", "Shift Supervisor", "Complete 5 Sokoban Warehouse levels", "🏗️", "puzzle", 5, 80, m => m.sokobanWins),
    A("racing-first-win", "Green Light", "Win a race in a racing original game", "🏁", "racing", 1, 40, m => m.racingWins),
    A("racing-3-wins", "Podium Regular", "Win 3 racing runs in total", "🏎️", "racing", 3, 80, m => m.racingWins),
    A("racing-3-scored", "Road Tripper", "Set a score in 3 different racing games", "🛣️", "racing", 3, 60, m => m.racingGamesScored),
    A("racing-10-runs", "Track Day", "Finish 10 racing runs in total", "⏲️", "racing", 10, 60, m => m.racingRuns),
    A("multiplayer-win", "Game Night", "Win a multiplayer original game", "🎮", "multiplayer", 1, 40, m => m.multiplayerWins),
    A("multiplayer-5-wins", "Squad Leader", "Win 5 multiplayer runs in total", "🥇", "multiplayer", 5, 80, m => m.multiplayerWins),
    A("multiplayer-3-games", "Host With The Most", "Win in 3 different multiplayer games", "🎳", "multiplayer", 3, 80, m => m.multiplayerGamesWon),
    A("party-cup", "Cup Holder", "Complete a Party Cup tournament", "🏆", "multiplayer", 1, 80, m => m.partyCups),
    A("party-cup-3", "Cup Collector", "Complete 3 Party Cup tournaments", "🏅", "multiplayer", 3, 120, m => m.partyCups),
    A("challenge-win", "Friend Request", "Win a Challenge a Friend match", "🤝", "multiplayer", 1, 50, m => m.challengeWins),
    A("score-1000", "Score Hunter", "Score 1,000 or more in any original game", "🎯", "scores", 1000, 40, m => m.bestScoreMax),
    A("score-5000", "High Roller", "Score 5,000 or more in any original game", "💥", "scores", 5000, 80, m => m.bestScoreMax),
    A("score-10000", "Score Legend", "Score 10,000 or more in any original game", "🌟", "scores", 10000, 120, m => m.bestScoreMax),
    A("scores-5-games", "Personal Best", "Set a best score in 5 different original games", "📊", "scores", 5, 60, m => m.gamesWithBestScore),
    A("original-win", "Arcade Champion", "Win any original TurboGames Arcade game", "🏆", "originals", 1, 30, m => m.originalWins),
    A("original-5-wins", "Winning Ways", "Win 5 original game runs", "🎉", "originals", 5, 60, m => m.originalWins),
    A("original-15-wins", "Original Ace", "Win 15 original game runs", "🚀", "originals", 15, 100, m => m.originalWins),
    A("original-5-games", "Original Explorer", "Win in 5 different original games", "🗺️", "originals", 5, 80, m => m.originalGamesWon),
    A("original-10-games", "Arcade Completionist", "Win in 10 different original games", "👑", "originals", 10, 150, m => m.originalGamesWon),
    A("original-3-tabs", "Well Rounded", "Win in originals from 3 different genres", "🎡", "originals", 3, 80, m => m.originalTabsWon),
    A("workshop-level", "Level Designer", "Save a playtested Workshop level", "🧱", "workshop", 1, 40, m => m.workshopLevels),
    A("workshop-three", "Level Creator", "Save 3 playtested Workshop levels", "🏰", "workshop", 3, 80, m => m.workshopLevels),
    A("workshop-expert", "Floor Planner", "Save a Hard or Expert Workshop level", "📐", "workshop", 1, 60, m => m.workshopHardLevels),
    A("workshop-tutorial", "Workshop Student", "Finish the Workshop tutorial", "🎓", "workshop", 1, 30, m => m.workshopTutorial ? 1 : 0),
    A("daily-7", "Mission Regular", "Complete 7 daily challenges or missions", "📆", "challenges", 7, 80, m => m.dailyDone),
    A("weekly-4", "Weekly Champion", "Complete 4 weekly challenges", "🗓️", "challenges", 4, 80, m => m.weeklyDone),

    /* Offline play achievements. Progress comes from the local offline ledger. */
    A("offline-first", "Offline Ready", "Download your first game for offline play", "📥", "offline", 1, 20, m => m.offlineInstalled || 0),
    A("offline-five", "Offline Pack", "Download 5 games for offline play", "🎒", "offline", 5, 40, m => m.offlineInstalled || 0),
    A("offline-twenty", "Carry the Arcade", "Download 20 games for offline play", "🧳", "offline", 20, 80, m => m.offlineInstalled || 0),
    A("offline-play", "No Signal, Still Playing", "Play a downloaded game while offline", "✈️", "offline", 1, 30, m => m.offlinePlays || 0),
    A("offline-score", "Offline High Score", "Set a high score after playing offline", "🎯", "offline", 1, 30, m => m.offlineScores || 0),
    A("offline-sync", "Back in Sync", "Reconnect and sync offline progress", "🔄", "offline", 1, 30, m => m.offlineSyncs || 0)
  ]);
  const ACHIEVEMENT_BY_ID = new Map(ACHIEVEMENTS.map(item => [item.id, item]));
  const LEGACY_ACHIEVEMENT_IDS = Object.freeze(ACHIEVEMENTS.slice(0, 30).map(item => item.id));

  /* ---------- Collectible cosmetic items ---------- */
  const FRAMES = Object.freeze([
    { id: "classic", name: "Classic", note: "Clean default border", unlock: { kind: "default" } },
    { id: "pixel", name: "Pixel Pop", note: "Blocky arcade corners", unlock: { kind: "level", level: 2 } },
    { id: "bolt", name: "Volt", note: "Electric streak ring", unlock: { kind: "level", level: 4 } },
    { id: "star", name: "Star Player", note: "Gold star corners", unlock: { kind: "level", level: 6 } },
    { id: "neon", name: "Neon Grid", note: "Bright double outline", unlock: { kind: "level", level: 8 } },
    { id: "fern", name: "Mint Fresh", note: "Soft green glow", unlock: { kind: "level", level: 10 } },
    { id: "aurora", name: "Aurora", note: "Violet and aqua shimmer", unlock: { kind: "level", level: 14 } },
    { id: "legend", name: "Legend", note: "Gold and lime crown ring", unlock: { kind: "level", level: 20 } }
  ]);
  const ACCENTS = Object.freeze([
    { id: "default", name: "Theme default", color: "", note: "Use the theme's own accent", unlock: { kind: "default" } },
    { id: "ice", name: "Ice Blue", color: "#6ee7f2", note: "Cool cyan highlight", unlock: { kind: "level", level: 2 } },
    { id: "sunset", name: "Sunset Amber", color: "#ffb86b", note: "Warm orange highlight", unlock: { kind: "level", level: 3 } },
    { id: "berry", name: "Berry Pink", color: "#ff8fb3", note: "Bright pink highlight", unlock: { kind: "level", level: 5 } },
    { id: "violet", name: "Neon Violet", color: "#a9adff", note: "Soft violet highlight", unlock: { kind: "level", level: 7 } },
    { id: "mint", name: "Mint Green", color: "#8cf2b0", note: "Fresh green highlight", unlock: { kind: "level", level: 9 } },
    { id: "gold", name: "Champion Gold", color: "#ffd76a", note: "Gold highlight", unlock: { kind: "level", level: 12 } },
    { id: "crimson", name: "Crimson Red", color: "#ff6b6b", note: "Hot red highlight", unlock: { kind: "level", level: 16 } }
  ]);
  const TITLES = Object.freeze([
    { id: "newcomer", name: "Newcomer", note: "Your first title", unlock: { kind: "default" } },
    { id: "quick-start", name: "Quick Start", note: "Reach level 2", unlock: { kind: "level", level: 2 } },
    { id: "collector", name: "Collector", note: "Play 10 different games", unlock: { kind: "achievement", id: "explorer-10" } },
    { id: "curator", name: "Curator", note: "Create a collection", unlock: { kind: "achievement", id: "curator" } },
    { id: "regular", name: "Regular", note: "Reach level 5", unlock: { kind: "level", level: 5 } },
    { id: "puzzle-pro", name: "Puzzle Pro", note: "Win in 3 puzzle originals", unlock: { kind: "achievement", id: "puzzle-3-games" } },
    { id: "racer", name: "Road Racer", note: "Win a race", unlock: { kind: "achievement", id: "racing-first-win" } },
    { id: "party-host", name: "Party Host", note: "Complete a Party Cup", unlock: { kind: "achievement", id: "party-cup" } },
    { id: "builder", name: "Level Builder", note: "Save a playtested Workshop level", unlock: { kind: "achievement", id: "workshop-level" } },
    { id: "veteran", name: "Arcade Veteran", note: "Reach level 10", unlock: { kind: "level", level: 10 } },
    { id: "champion", name: "Original Champion", note: "Win in 10 different originals", unlock: { kind: "achievement", id: "original-10-games" } },
    { id: "mythic", name: "Mythic", note: "Reach level 22", unlock: { kind: "level", level: 22 } },
    { id: "legend", name: "Turbo Legend", note: "Reach level 25", unlock: { kind: "level", level: 25 } }
  ]);
  const BADGES = Object.freeze([
    { id: "first-coin", name: "First Coin", icon: "🪙", note: "Opened your first game", unlock: { kind: "achievement", id: "first-play" } },
    { id: "explorer", name: "Trailblazer", icon: "🧭", note: "Played 10 different games", unlock: { kind: "achievement", id: "explorer-10" } },
    { id: "puzzler", name: "Puzzler", icon: "🧩", note: "Won a puzzle original", unlock: { kind: "achievement", id: "puzzle-first-win" } },
    { id: "warehouse", name: "Warehouse Crew", icon: "📦", note: "Completed a Sokoban Warehouse level", unlock: { kind: "achievement", id: "sokoban-win" } },
    { id: "speedster", name: "Speedster", icon: "🏎️", note: "Won a race", unlock: { kind: "achievement", id: "racing-first-win" } },
    { id: "game-night", name: "Game Night", icon: "🎲", note: "Won a multiplayer original", unlock: { kind: "achievement", id: "multiplayer-win" } },
    { id: "cup", name: "Cup Winner", icon: "🏆", note: "Completed a Party Cup", unlock: { kind: "achievement", id: "party-cup" } },
    { id: "score", name: "Score Hunter", icon: "🎯", note: "Scored 1,000 or more", unlock: { kind: "achievement", id: "score-1000" } },
    { id: "original", name: "Arcade Champion", icon: "👾", note: "Won an original game", unlock: { kind: "achievement", id: "original-win" } },
    { id: "builder", name: "Builder", icon: "🧱", note: "Saved a Workshop level", unlock: { kind: "achievement", id: "workshop-level" } },
    { id: "streak", name: "Streak Keeper", icon: "🔥", note: "Played 3 days in a row", unlock: { kind: "achievement", id: "streak-3" } },
    { id: "mission", name: "Mission Runner", icon: "📅", note: "Completed 3 daily challenges", unlock: { kind: "achievement", id: "daily-3" } }
  ]);
  const TROPHIES = Object.freeze([
    { id: "rising", name: "Rising Star", icon: "🌱", note: "Reached level 2", unlock: { kind: "level", level: 2 } },
    { id: "high-five", name: "High Five", icon: "🖐️", note: "Reached level 5", unlock: { kind: "level", level: 5 } },
    { id: "perfect-ten", name: "Perfect Ten", icon: "🔟", note: "Reached level 10", unlock: { kind: "level", level: 10 } },
    { id: "passport-pro", name: "Passport Pro", icon: "🛂", note: "Reached level 15", unlock: { kind: "level", level: 15 } },
    { id: "hall-of-fame", name: "Hall of Fame", icon: "🏛️", note: "Reached level 20", unlock: { kind: "level", level: 20 } },
    { id: "turbo-legend", name: "Turbo Legend", icon: "👑", note: "Reached level 25", unlock: { kind: "level", level: 25 } },
    { id: "arcade-shelf", name: "Arcade Shelf", icon: "🗄️", note: "Won in 5 different originals", unlock: { kind: "achievement", id: "original-5-games" } },
    { id: "cup-shelf", name: "Cup Shelf", icon: "🥇", note: "Completed a Party Cup", unlock: { kind: "achievement", id: "party-cup" } }
  ]);
  const KIND_LABELS = Object.freeze({ frame: "Profile frame", accent: "Theme accent", title: "Player title", badge: "Badge", trophy: "Trophy" });
  const COSMETIC_LISTS = Object.freeze({ frame: FRAMES, accent: ACCENTS, title: TITLES, badge: BADGES, trophy: TROPHIES });
  const DEFAULT_SELECTED = Object.freeze({ frame: "classic", accent: "default", title: "newcomer" });

  function unlockText(unlock) {
    if (!unlock || unlock.kind === "default") return "Starter item";
    if (unlock.kind === "level") return `Reach level ${unlock.level}`;
    if (unlock.kind === "achievement") {
      const achievement = ACHIEVEMENT_BY_ID.get(unlock.id);
      return achievement ? `Unlock achievement “${achievement.name}”` : "Unlock an achievement";
    }
    return "Locked";
  }
  function isUnlocked(unlock, level, unlockedIds) {
    if (!unlock || unlock.kind === "default") return true;
    if (unlock.kind === "level") return level >= unlock.level;
    if (unlock.kind === "achievement") return Boolean(unlockedIds && unlockedIds[unlock.id]);
    return false;
  }
  function itemsWithOwnership(level, unlockedIds) {
    const result = {};
    for (const kind of Object.keys(COSMETIC_LISTS)) {
      result[kind] = COSMETIC_LISTS[kind].map(item => ({
        ...item, kind, owned: isUnlocked(item.unlock, level, unlockedIds), unlockText: unlockText(item.unlock)
      }));
    }
    return result;
  }
  function milestoneTrack() {
    const levels = new Map();
    for (const kind of Object.keys(COSMETIC_LISTS)) {
      for (const item of COSMETIC_LISTS[kind]) {
        if (item.unlock && item.unlock.kind === "level") {
          const level = item.unlock.level;
          if (!levels.has(level)) levels.set(level, []);
          levels.get(level).push({ kind, id: item.id, name: item.name, icon: item.icon || item.color || "🎁", note: item.note || "" });
        }
      }
    }
    return [...levels.entries()].sort((a, b) => a[0] - b[0]).map(([level, rewards]) => ({
      id: `level-${level}`, level, xpAt: xpForLevel(level), rewards
    }));
  }
  const MILESTONES = Object.freeze(milestoneTrack());

  /* ---------- Personal milestones ("firsts") ---------- */
  const FIRSTS = Object.freeze([
    { id: "first-game", name: "First game", desc: "Open your first game", icon: "🕹️", done: c => c.metrics.unique >= 1 },
    { id: "first-achievement", name: "First achievement", desc: "Unlock your first achievement", icon: "🎖️", done: c => c.unlockedCount >= 1 },
    { id: "first-win", name: "First win", desc: "Win any original game", icon: "🥇", done: c => c.metrics.originalWins >= 1 },
    { id: "first-puzzle-win", name: "First puzzle solved", desc: "Win a puzzle original", icon: "🧩", done: c => c.metrics.puzzleWins >= 1 },
    { id: "first-sokoban", name: "First warehouse shift", desc: "Complete Sokoban Warehouse", icon: "📦", done: c => c.metrics.sokobanWins >= 1 },
    { id: "first-race-win", name: "First race won", desc: "Win a racing original", icon: "🏁", done: c => c.metrics.racingWins >= 1 },
    { id: "first-multiplayer-win", name: "First multiplayer win", desc: "Win a multiplayer original", icon: "🎮", done: c => c.metrics.multiplayerWins >= 1 },
    { id: "first-high-score", name: "First high score", desc: "Score 1,000 or more", icon: "🎯", done: c => c.metrics.bestScoreMax >= 1000 },
    { id: "first-party-cup", name: "First Party Cup", desc: "Complete a Party Cup", icon: "🏆", done: c => c.metrics.partyCups >= 1 },
    { id: "first-challenge", name: "First challenge", desc: "Win a Challenge a Friend match", icon: "🤝", done: c => c.metrics.challengeWins >= 1 },
    { id: "first-workshop", name: "First Workshop level", desc: "Save a playtested Workshop level", icon: "🧱", done: c => c.metrics.workshopLevels >= 1 },
    { id: "first-mission", name: "First daily mission", desc: "Complete a daily mission", icon: "📅", done: c => c.missionCount >= 1 },
    { id: "first-daily-challenge", name: "First daily challenge", desc: "Complete a daily challenge", icon: "✅", done: c => c.metrics.dailyDone >= 1 },
    { id: "level-5", name: "Level 5", desc: "Reach Passport level 5", icon: "⭐", done: c => c.level >= 5 },
    { id: "level-10", name: "Level 10", desc: "Reach Passport level 10", icon: "🌟", done: c => c.level >= 10 },
    { id: "level-20", name: "Level 20", desc: "Reach Passport level 20", icon: "👑", done: c => c.level >= 20 },
    { id: "xp-2500", name: "2,500 XP", desc: "Earn 2,500 XP", icon: "📈", done: c => c.xp >= 2500 },
    { id: "xp-7500", name: "7,500 XP", desc: "Earn 7,500 XP", icon: "🚀", done: c => c.xp >= 7500 }
  ]);
  const FIRST_BY_ID = new Map(FIRSTS.map(item => [item.id, item]));

  /* ---------- Daily missions ---------- */
  const DAILY_MISSION_XP = 15;
  const DAILY_POOL = Object.freeze([
    { id: "play-2", title: "Warm up", desc: "Open 2 game sessions today", icon: "🎮", goal: 2, unit: "sessions", metric: a => a.plays },
    { id: "play-4", title: "Arcade run", desc: "Open 4 game sessions today", icon: "🕹️", goal: 4, unit: "sessions", metric: a => a.plays },
    { id: "different-3", title: "Mix it up", desc: "Play 3 different games today", icon: "🎒", goal: 3, unit: "games", metric: a => a.differentGames },
    { id: "minutes-5", title: "Quick break", desc: "Play for 5 minutes today", icon: "⏱️", goal: 5, unit: "minutes", metric: a => a.minutes },
    { id: "minutes-10", title: "Steady session", desc: "Play for 10 minutes today", icon: "⌛", goal: 10, unit: "minutes", metric: a => a.minutes },
    { id: "new-game", title: "Try something new", desc: "Start 1 game for the first time today", icon: "✨", goal: 1, unit: "new game", metric: a => a.firstToday },
    { id: "puzzle-game", title: "Puzzle break", desc: "Play 1 puzzle original today", icon: "🧩", goal: 1, unit: "puzzle game", metric: a => a.puzzleGames },
    { id: "racing-game", title: "Fast lane", desc: "Play 1 racing original today", icon: "🏎️", goal: 1, unit: "racing game", metric: a => a.racingGames },
    { id: "multiplayer-game", title: "Bring a friend", desc: "Play 1 multiplayer original today", icon: "🤝", goal: 1, unit: "multiplayer game", metric: a => a.multiplayerGames },
    { id: "tabs-2", title: "Two tabs", desc: "Play games from 2 different tabs today", icon: "🧭", goal: 2, unit: "tabs", metric: a => a.differentTabs }
  ]);
  const WEEKLY_MISSION_XP = 40;
  const WEEKLY_POOL = Object.freeze([
    { id: "week-games", title: "Variety pack", desc: "Play 5 different games this week", icon: "🎒", goal: 5, unit: "games", metric: a => a.differentGames },
    { id: "week-sessions", title: "Regular player", desc: "Open 12 game sessions this week", icon: "🕹️", goal: 12, unit: "sessions", metric: a => a.plays },
    { id: "week-minutes", title: "Weekly marathon", desc: "Play for 45 minutes this week", icon: "🏃", goal: 45, unit: "minutes", metric: a => a.minutes },
    { id: "week-days", title: "Show up", desc: "Play on 3 days this week", icon: "📅", goal: 3, unit: "days", metric: a => a.daysPlayed },
    { id: "week-puzzle", title: "Puzzle week", desc: "Play 2 different puzzle originals this week", icon: "🧩", goal: 2, unit: "puzzle games", metric: a => a.puzzleGames },
    { id: "week-racing", title: "Race week", desc: "Play 2 different racing originals this week", icon: "🏁", goal: 2, unit: "racing games", metric: a => a.racingGames },
    { id: "week-multi", title: "Game night week", desc: "Play 2 different multiplayer originals this week", icon: "🎮", goal: 2, unit: "multiplayer games", metric: a => a.multiplayerGames }
  ]);

  function sanitizeActivity(raw) {
    const data = raw && typeof raw === "object" ? raw : {};
    const num = key => clampInt(data[key], 0, 100000);
    return {
      plays: num("plays"), differentGames: num("differentGames"), minutes: num("minutes"), firstToday: num("firstToday"),
      puzzleGames: num("puzzleGames"), racingGames: num("racingGames"), multiplayerGames: num("multiplayerGames"),
      differentTabs: num("differentTabs"), daysPlayed: num("daysPlayed")
    };
  }
  function buildMissions(pool, activity, seedText, prefix, xp) {
    const clean = sanitizeActivity(activity);
    const step = pool.length === 10 ? 3 : 2;
    const start = hashString(seedText) % pool.length;
    const chosen = [];
    const used = new Set();
    for (let i = 0; i < 3 && i < pool.length; i += 1) {
      let index = (start + i * step) % pool.length;
      let guard = 0;
      while (used.has(index) && guard < pool.length) { index = (index + 1) % pool.length; guard += 1; }
      if (used.has(index)) continue;
      used.add(index);
      const def = pool[index];
      const value = Math.min(def.goal, Math.max(0, Math.floor(def.metric(clean) || 0)));
      chosen.push({
        id: def.id, title: def.title, desc: def.desc, icon: def.icon, goal: def.goal, unit: def.unit,
        value, done: value >= def.goal, xp, key: `${seedText}:${def.id}`, claimKey: `${prefix}:${seedText}:${def.id}`
      });
    }
    return chosen;
  }
  function pickDailyMissions(activity, day) { return buildMissions(DAILY_POOL, activity, String(day), "mission:daily", DAILY_MISSION_XP); }
  function pickWeeklyMissions(activity, week) { return buildMissions(WEEKLY_POOL, activity, String(week), "mission:weekly", WEEKLY_MISSION_XP); }

  /* ---------- State and XP ledger ---------- */
  function emptyState() {
    return { v: SCHEMA, claims: {}, banked: 0, rewards: {}, firsts: {}, selected: { ...DEFAULT_SELECTED }, seenLevel: 1 };
  }
  /* Claims carry fixed rewards. A stored value can never be worth more than its rule. */
  function maxClaimXp(key) {
    if (key.startsWith("ach:")) { const def = ACHIEVEMENT_BY_ID.get(key.slice(4)); return def ? def.xp : 0; }
    if (key.startsWith("challenge:daily:")) return 25;
    if (key.startsWith("challenge:weekly:")) return 60;
    if (key.startsWith("mission:daily:")) return DAILY_MISSION_XP;
    if (key.startsWith("mission:weekly:")) return WEEKLY_MISSION_XP;
    if (key.startsWith("launch:")) return LAUNCH_XP;
    if (key.startsWith("time:")) return TIME_XP;
    return 0;
  }
  function normalizeStampMap(raw, maxKeys, maxStamp) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    let count = 0;
    for (const [key, stamp] of Object.entries(raw)) {
      if (count >= maxKeys) break;
      if (!KEY_RE.test(key)) continue;
      const at = Number(stamp);
      if (!Number.isFinite(at) || at <= 0) continue;
      out[key] = Math.min(9e15, Math.floor(at));
      count += 1;
    }
    return out;
  }
  function normalizeState(raw) {
    const state = emptyState();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return state;
    if (raw.claims && typeof raw.claims === "object" && !Array.isArray(raw)) {
      const entries = Object.entries(raw.claims);
      let dropped = 0;
      for (const [key, xp] of entries) {
        if (!CLAIM_RE.test(key)) continue;
        const value = clampInt(xp, 0, maxClaimXp(key));
        if (value <= 0) continue;
        if (Object.keys(state.claims).length >= MAX_CLAIMS) { dropped += value; continue; }
        state.claims[key] = value;
      }
      state.banked = Math.min(1e7, clampInt(raw.banked, 0, 1e7) + dropped);
    } else {
      state.banked = clampInt(raw.banked, 0, 1e7);
    }
    state.rewards = normalizeStampMap(raw.rewards, 200, 9e15);
    state.firsts = normalizeStampMap(raw.firsts, 100, 9e15);
    if (raw.selected && typeof raw.selected === "object" && !Array.isArray(raw.selected)) {
      for (const kind of Object.keys(DEFAULT_SELECTED)) {
        const list = COSMETIC_LISTS[kind];
        const id = raw.selected[kind];
        if (typeof id === "string" && list.some(item => item.id === id)) state.selected[kind] = id;
      }
    }
    state.seenLevel = clampInt(raw.seenLevel, 1, MAX_LEVEL);
    return state;
  }
  function xpOf(state) {
    const clean = state && state.claims ? state : normalizeState(state);
    let total = clean.banked || 0;
    for (const value of Object.values(clean.claims)) total += clampInt(value, 0, 500);
    return clampInt(total, 0, 1e7);
  }
  /* Merge two states without counting any claim twice. `prefer` keeps its cosmetic selection. */
  function mergeStates(prefer, other) {
    const a = normalizeState(prefer);
    const b = normalizeState(other);
    const merged = emptyState();
    merged.claims = { ...a.claims };
    for (const [key, xp] of Object.entries(b.claims)) {
      const value = clampInt(xp, 0, maxClaimXp(key));
      if (value <= 0) continue;
      if (!merged.claims[key] || value > merged.claims[key]) merged.claims[key] = value;
    }
    merged.banked = Math.max(a.banked, b.banked);
    const mergeStamp = (first, second) => {
      const out = { ...first };
      for (const [key, at] of Object.entries(second)) if (!out[key] || at < out[key]) out[key] = at;
      return out;
    };
    merged.rewards = mergeStamp(a.rewards, b.rewards);
    merged.firsts = mergeStamp(a.firsts, b.firsts);
    merged.selected = { ...a.selected };
    merged.seenLevel = Math.max(a.seenLevel, b.seenLevel);
    return merged;
  }
  function addClaim(state, key, xp, at, mode = "set") {
    if (!KEY_RE.test(key)) return 0;
    const value = clampInt(xp, 0, 500);
    const existing = state.claims[key];
    if (existing && mode !== "max") return 0;
    if (mode === "max") {
      if (existing && existing >= value) return 0;
      state.claims[key] = value;
      return value - (existing || 0);
    }
    state.claims[key] = value;
    return value;
  }

  /* Launch XP: 10 XP for each new game per day, up to 5 games (50 XP) per day. */
  const LAUNCH_XP = 10;
  const LAUNCH_DAILY_GAMES = 5;
  function creditLaunch(rawState, day, gameId) {
    const state = normalizeState(rawState);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day)) || typeof gameId !== "string") return { state, gained: 0 };
    const token = gameId.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(-80);
    if (token.length < 3) return { state, gained: 0 };
    const key = `launch:${day}:${token}`;
    const prefix = `launch:${day}:`;
    const already = Object.keys(state.claims).filter(name => name.startsWith(prefix)).length;
    if (already >= LAUNCH_DAILY_GAMES) return { state, gained: 0 };
    const gained = addClaim(state, key, LAUNCH_XP, Date.now());
    return { state, gained };
  }
  /* Time XP: 2 XP per 5 active minutes, at most 10 XP per session and 60 XP per day.
     Only active, input-recent visible time reaches this function. */
  const TIME_XP = 60;
  const TIME_SESSION_XP = 10;
  function creditTime(rawState, day, activeMinutes) {
    const state = normalizeState(rawState);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) return { state, gained: 0 };
    const minutes = Math.max(0, Math.floor(Number(activeMinutes) || 0));
    const blocks = Math.floor(minutes / 5);
    const offered = Math.min(TIME_SESSION_XP, blocks * 2);
    if (offered <= 0) return { state, gained: 0 };
    const key = `time:${day}`;
    const existing = state.claims[key] || 0;
    const next = Math.min(TIME_XP, existing + offered);
    if (next <= existing) return { state, gained: 0 };
    state.claims[key] = next;
    return { state, gained: next - existing };
  }

  /* ---------- Evaluate progress ---------- */
  function buildContext(raw) {
    const data = raw && typeof raw === "object" ? raw : {};
    const metrics = data.metrics && typeof data.metrics === "object" ? data.metrics : {};
    return {
      now: clampInt(data.now, 0, 9e15) || Date.now(),
      today: /^\d{4}-\d{2}-\d{2}$/.test(data.today) ? data.today : "1970-01-01",
      week: /^\d{4}-\d{2}-\d{2}$/.test(data.week) ? data.week : "1970-01-01",
      metrics,
      unlocked: data.unlocked && typeof data.unlocked === "object" ? data.unlocked : {},
      challengeKeys: {
        daily: Array.isArray(data.challengeKeys?.daily) ? data.challengeKeys.daily.filter(key => typeof key === "string") : [],
        weekly: Array.isArray(data.challengeKeys?.weekly) ? data.challengeKeys.weekly.filter(key => typeof key === "string") : []
      },
      dailyActivity: sanitizeActivity(data.dailyActivity),
      weekActivity: sanitizeActivity(data.weekActivity)
    };
  }
  function evaluate(rawContext, rawState) {
    const context = buildContext(rawContext);
    const now = context.now;
    const state = normalizeState(rawState);
    const xpBefore = xpOf(state);
    const unlocked = { ...context.unlocked };
    const newAchievements = [];
    for (const achievement of ACHIEVEMENTS) {
      if (unlocked[achievement.id]) continue;
      let value = 0;
      try { value = Number(achievement.progress(context.metrics)) || 0; } catch { value = 0; }
      if (value >= achievement.goal) {
        unlocked[achievement.id] = now;
        newAchievements.push({ id: achievement.id, name: achievement.name, desc: achievement.desc, icon: achievement.icon, category: achievement.category, xp: achievement.xp, at: now });
      }
    }
    /* Achievement XP is credited once per id, including achievements earned before the Passport existed. */
    for (const achievement of ACHIEVEMENTS) {
      if (!unlocked[achievement.id]) continue;
      addClaim(state, `ach:${achievement.id}`, achievement.xp, now);
    }
    const newChallenges = [];
    for (const key of context.challengeKeys.daily) {
      if (!/^[0-9a-z:_-]{4,40}$/i.test(key)) continue;
      const claimKey = `challenge:daily:${key}`;
      const had = Boolean(state.claims[claimKey]);
      if (addClaim(state, claimKey, 25, now) > 0 && !had) newChallenges.push({ kind: "daily", key, xp: 25 });
    }
    for (const key of context.challengeKeys.weekly) {
      if (!/^[0-9a-z:_-]{4,40}$/i.test(key)) continue;
      const claimKey = `challenge:weekly:${key}`;
      const had = Boolean(state.claims[claimKey]);
      if (addClaim(state, claimKey, 60, now) > 0 && !had) newChallenges.push({ kind: "weekly", key, xp: 60 });
    }
    const dailyMissions = pickDailyMissions(context.dailyActivity, context.today);
    const weeklyMissions = pickWeeklyMissions(context.weekActivity, context.week);
    const newMissions = [];
    for (const mission of dailyMissions) {
      if (!mission.done) continue;
      const had = Boolean(state.claims[mission.claimKey]);
      if (addClaim(state, mission.claimKey, mission.xp, now) > 0 && !had) newMissions.push({ ...mission, kind: "daily", at: now });
    }
    for (const mission of weeklyMissions) {
      if (!mission.done) continue;
      const had = Boolean(state.claims[mission.claimKey]);
      if (addClaim(state, mission.claimKey, mission.xp, now) > 0 && !had) newMissions.push({ ...mission, kind: "weekly", at: now });
    }
    const xpAfter = xpOf(state);
    const levelBefore = levelForXp(xpBefore);
    const levelAfter = levelForXp(xpAfter);
    const owned = itemsWithOwnership(levelAfter, unlocked);
    const newRewards = [];
    for (const kind of Object.keys(owned)) {
      for (const item of owned[kind]) {
        if (!item.owned || (item.unlock && item.unlock.kind === "default")) continue;
        const key = `${kind}:${item.id}`;
        if (state.rewards[key]) continue;
        state.rewards[key] = now;
        newRewards.push({ kind, id: item.id, name: item.name, note: item.note, icon: item.icon || ({ frame: "🖼️", accent: "🎨", title: "🏷️" }[kind]) || "🎁", unlockText: item.unlockText, at: now });
      }
    }
    const unlockedCount = ACHIEVEMENTS.filter(achievement => unlocked[achievement.id]).length;
    const missionCount = Object.keys(state.claims).filter(key => key.startsWith("mission:daily:")).length;
    const firstContext = { metrics: context.metrics, unlockedCount, level: levelAfter, xp: xpAfter, missionCount };
    const newFirsts = [];
    for (const first of FIRSTS) {
      if (state.firsts[first.id]) continue;
      let done = false;
      try { done = Boolean(first.done(firstContext)); } catch { done = false; }
      if (!done) continue;
      state.firsts[first.id] = now;
      newFirsts.push({ id: first.id, name: first.name, desc: first.desc, icon: first.icon, at: now });
    }
    state.seenLevel = Math.max(state.seenLevel, levelAfter);
    return {
      state, unlocked, newAchievements, newChallenges, newMissions, newRewards, newFirsts,
      xpBefore, xpAfter, xpGained: Math.max(0, xpAfter - xpBefore), levelBefore, levelAfter,
      leveledUp: levelAfter > levelBefore,
      dailyMissions, weeklyMissions,
      info: levelInfo(xpAfter), completion: completionOf({ state, level: levelAfter, unlocked })
    };
  }

  /* ---------- Summaries, completion and selection ---------- */
  function completionOf({ state, level, unlocked }) {
    const clean = normalizeState(state);
    const lvl = level ? levelForXp(level) : levelForXp(xpOf(clean));
    const unlockedMap = unlocked && typeof unlocked === "object" ? unlocked : {};
    const achievements = ACHIEVEMENTS.filter(item => unlockedMap[item.id]).length / ACHIEVEMENTS.length;
    const levelPart = lvl >= MAX_LEVEL ? 1 : Math.max(0, xpOf(clean)) / xpForLevel(MAX_LEVEL);
    const owned = itemsWithOwnership(lvl, unlockedMap);
    let ownedCount = 0, totalCount = 0;
    for (const kind of Object.keys(owned)) {
      for (const item of owned[kind]) {
        if (item.unlock && item.unlock.kind === "default") continue;
        totalCount += 1;
        if (item.owned) ownedCount += 1;
      }
    }
    const collectibles = totalCount ? ownedCount / totalCount : 0;
    return {
      percent: Math.round((achievements * 0.65 + Math.min(1, levelPart) * 0.15 + collectibles * 0.2) * 100),
      achievements: Math.round(achievements * 100),
      level: Math.round(Math.min(1, levelPart) * 100),
      collectibles: Math.round(collectibles * 100),
      unlockedCount: ACHIEVEMENTS.filter(item => unlockedMap[item.id]).length,
      totalCount: ACHIEVEMENTS.length
    };
  }
  function categorySummaries(unlocked) {
    const unlockedMap = unlocked && typeof unlocked === "object" ? unlocked : {};
    return CATEGORIES.map(category => {
      const list = ACHIEVEMENTS.filter(item => item.category === category.id);
      const done = list.filter(item => unlockedMap[item.id]).length;
      return { ...category, total: list.length, done, percent: list.length ? Math.round((done / list.length) * 100) : 0 };
    });
  }
  function evaluateMetrics(metrics) {
    const result = {};
    for (const achievement of ACHIEVEMENTS) {
      let value = 0;
      try { value = Number(achievement.progress(metrics || {})) || 0; } catch { value = 0; }
      result[achievement.id] = Math.max(0, Math.min(achievement.goal, Math.floor(value)));
    }
    return result;
  }
  function selectCosmetic(rawState, kind, id, unlocked) {
    const state = normalizeState(rawState);
    const list = COSMETIC_LISTS[kind];
    if (!list || typeof id !== "string") return { ok: false, state, reason: "That item does not exist." };
    const item = list.find(entry => entry.id === id);
    if (!item) return { ok: false, state, reason: "That item does not exist." };
    const level = levelForXp(xpOf(state));
    if (!isUnlocked(item.unlock, level, unlocked || {})) return { ok: false, state, reason: unlockText(item.unlock) };
    state.selected = { ...state.selected, [kind]: id };
    return { ok: true, state, item };
  }
  function ownedKeys(state, unlocked) {
    const level = levelForXp(xpOf(state));
    return itemsWithOwnership(level, unlocked || {});
  }
  function missionBoard(dailyActivity, weekActivity, today, week) {
    const daily = pickDailyMissions(dailyActivity, today).map(item => ({ ...item, kind: "daily" }));
    const weekly = pickWeeklyMissions(weekActivity, week).map(item => ({ ...item, kind: "weekly" }));
    return { daily, weekly };
  }
  function firstsWithState(state, context) {
    const clean = normalizeState(state);
    return FIRSTS.map(item => {
      let done = Boolean(clean.firsts[item.id]);
      if (!done) { try { done = Boolean(item.done(context)); } catch { done = false; } }
      return { ...item, done, at: clean.firsts[item.id] || 0 };
    });
  }
  function recentAchievements(unlocked, limit = 5) {
    return ACHIEVEMENTS.filter(item => unlocked && unlocked[item.id])
      .map(item => ({ ...item, at: unlocked[item.id] }))
      .sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, limit);
  }

  return Object.freeze({
    SCHEMA, KEYS, MAX_LEVEL, LEVEL_STEP, OWNER_LEGACY_RE,
    CATEGORIES, CATEGORY_IDS, KIND_LABELS,
    ACHIEVEMENTS, ACHIEVEMENT_BY_ID, LEGACY_ACHIEVEMENT_IDS,
    FRAMES, ACCENTS, TITLES, BADGES, TROPHIES, COSMETIC_LISTS, DEFAULT_SELECTED, MILESTONES, FIRSTS, FIRST_BY_ID,
    DAILY_POOL, WEEKLY_POOL, DAILY_MISSION_XP, WEEKLY_MISSION_XP, LAUNCH_XP, LAUNCH_DAILY_GAMES, TIME_XP, TIME_SESSION_XP,
    hashString, addDays, clampInt,
    xpForLevel, levelForXp, levelInfo,
    unlockText, isUnlocked, itemsWithOwnership, ownedKeys, selectCosmetic,
    sanitizeActivity, pickDailyMissions, pickWeeklyMissions, missionBoard,
    emptyState, normalizeState, xpOf, mergeStates, creditLaunch, creditTime,
    evaluate, completionOf, categorySummaries, evaluateMetrics, firstsWithState, recentAchievements
  });
});
