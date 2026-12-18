(function startTurboPlus() {
  "use strict";

  const T = window.TurboApp;
  if (!T || !Array.isArray(T.items) || !window.TurboGameCategories) return;
  const { items, byId, genresById, genreNames, categoryNames, normalize } = T;
  const itemsById = byId instanceof Map ? byId : new Map(items.map(item => [item.id, item]));
  const root = document.documentElement;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem("turbogames:" + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem("turbogames:" + key, JSON.stringify(value)); return true; }
      catch { return false; }
    }
  };
  const clampInt = (value, min, max) => Math.max(min, Math.min(max, Number.isFinite(value) ? Math.floor(value) : 0));

  // ---------------------------------------------------------------------------
  // Small DOM helper. Text children are always inserted as text nodes.
  // ---------------------------------------------------------------------------
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value == null || value === false) continue;
        if (key === "class") node.className = value;
        else if (key === "dataset") Object.assign(node.dataset, value);
        else if (key === "html") node.innerHTML = value;
        else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
        else if (key === "style" && typeof value === "object") Object.assign(node.style, value);
        else if (key in node) { try { node[key] = value; } catch { node.setAttribute(key, value); } }
        else node.setAttribute(key, value);
      }
    }
    for (const child of children.flat(3)) {
      if (child == null || child === false) continue;
      node.append(child && child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }
  const iconHtml = (path, extra = "") => `<svg viewBox="0 0 24 24" aria-hidden="true"${extra ? " " + extra : ""}><path d="${path}"/></svg>`;
  const svgPaths = {
    play: "m8 5 10 7-10 7Z",
    heart: "M20.8 5.8a5.5 5.5 0 0 0-7.8 0L12 7l-1-1.2a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z",
    dice: "M4 4h16v16H4Zm4 4h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01",
    folder: "M4 7h6l2 2h8v10H4ZM4 7V5h4l2 2",
    trophy: "M8 4h8v5a4 4 0 0 1-8 0Zm-3 1h3v3a3 3 0 0 1-3-3Zm14 0h-3v3a3 3 0 0 0 3-3ZM12 13v4m-4 3h8m-7-3h6",
    palette: "M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2s-1-2 0-3 3 0 4-1a7 7 0 0 0-6-12ZM8 9h.01M12 7h.01M16 10h.01M8 14h.01",
    shield: "M12 3 5 6v6c0 4.2 2.9 7.4 7 9 4.1-1.6 7-4.8 7-9V6Zm-2.6 9 1.9 1.9 3.6-3.8",
    clock: "M3 11a9 9 0 1 1 2.7 7M3 4v7h7M12 7v5l3 2",
    users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0m2-9a3 3 0 0 0 0-6m3 15a6 6 0 0 0-3-5",
    plus: "M12 5v14M5 12h14",
    check: "m5 12 5 5 9-11",
    arrow: "M5 19 19 5M5 5h14v14",
    close: "m6 6 12 12M18 6 6 18",
    save: "M5 4h11l3 3v13H5ZM8 4v6h7V4M8 20v-6h8v6",
    key: "M4 4h16v16H4Zm4 5h8M8 12h.01M12 12h.01M16 12h.01M8 16h8",
    refresh: "M20 7v5h-5M19.5 11a8 8 0 1 0-1 6M20 12 16 7",
    external: "M14 4h6v6M20 4 10 14M10 5H5v14h14v-5",
    trash: "M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13M10 11v6M14 11v6",
    link: "m10 13 4-4M8.5 15.5l-1 1a4.2 4.2 0 0 1-6-6l4-4a4.2 4.2 0 0 1 6 0M15.5 8.5l1-1a4.2 4.2 0 0 1 6 6l-4 4a4.2 4.2 0 0 1-6 0"
  };
  const svg = (name, cls = "") => `<svg${cls ? ` class="${cls}"` : ""} viewBox="0 0 24 24" aria-hidden="true"><path d="${svgPaths[name] || ""}"/></svg>`;

  // ---------------------------------------------------------------------------
  // State: theme, playlists, play statistics.
  // ---------------------------------------------------------------------------
  const THEMES = [
    { id: "lime", name: "Arcade Lime", note: "The classic TurboGames look", colors: ["#0b1018", "#d6ff64", "#a9adff"] },
    { id: "ember", name: "Ember Rush", note: "Warm amber and rose on charcoal", colors: ["#160d11", "#ffb86b", "#ff8fb3"] },
    { id: "ocean", name: "Deep Ocean", note: "Cool cyan and blue on midnight", colors: ["#07131c", "#6ee7f2", "#8ab4ff"] },
    { id: "grape", name: "Neon Grape", note: "Violet and pink on plum", colors: ["#0f0a1c", "#c6a8ff", "#ff9ee0"] },
    { id: "forest", name: "Moss Arcade", note: "Fresh mint and teal on pine", colors: ["#07150f", "#8cf2b0", "#7fe0e6"] }
  ];
  const defaultPrefs = { theme: "lime", density: "comfortable", motion: "on", glow: "on", proxy: false };
  function loadPrefs() {
    const raw = store.get("theme", null);
    const prefs = { ...defaultPrefs };
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      if (THEMES.some(theme => theme.id === raw.theme)) prefs.theme = raw.theme;
      if (["comfortable", "compact"].includes(raw.density)) prefs.density = raw.density;
      if (["on", "off"].includes(raw.motion)) prefs.motion = raw.motion;
      if (["on", "off"].includes(raw.glow)) prefs.glow = raw.glow;
      prefs.proxy = raw.proxy === true;
    }
    return prefs;
  }
  const prefs = loadPrefs();
  function savePrefs() { store.set("theme", prefs); }
  function applyTheme(animate = false) {
    if (animate && prefs.motion !== "off") {
      root.classList.add("tg-theme-shift");
      clearTimeout(applyTheme.timer);
      applyTheme.timer = setTimeout(() => root.classList.remove("tg-theme-shift"), 380);
    }
    root.dataset.theme = prefs.theme;
    if (prefs.density === "compact") root.dataset.density = "compact"; else delete root.dataset.density;
    root.dataset.motion = prefs.motion;
    root.dataset.glow = prefs.glow;
    const theme = THEMES.find(entry => entry.id === prefs.theme) || THEMES[0];
    $('meta[name="theme-color"]')?.setAttribute("content", theme.colors[0]);
  }

  function makeId(prefix = "c") {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  // Playlists: name + ordered list of catalog ids.
  function loadPlaylists() {
    const raw = store.get("plus:playlists", []);
    if (!Array.isArray(raw)) return [];
    const used = new Set();
    return raw.slice(0, 40).filter(entry => entry && typeof entry === "object" && typeof entry.name === "string").map(entry => {
      let id = typeof entry.id === "string" && /^[a-z0-9-]{3,60}$/i.test(entry.id) ? entry.id : makeId();
      while (used.has(id)) id = makeId();
      used.add(id);
      const games = Array.isArray(entry.games)
        ? [...new Set(entry.games.filter(gameId => typeof gameId === "string" && itemsById.has(gameId)))].slice(0, 300)
        : [];
      return {
        id,
        name: entry.name.trim().slice(0, 40) || "Untitled collection",
        games,
        createdAt: Number(entry.createdAt) || Date.now(),
        updatedAt: Number(entry.updatedAt) || Date.now()
      };
    });
  }
  let playlists = loadPlaylists();
  let playlistWriteWarned = false;
  function savePlaylists(message) {
    if (!store.set("plus:playlists", playlists) && !playlistWriteWarned) {
      playlistWriteWarned = true;
      toast("Browser storage is full. Collections will last for this tab only.");
    }
    updatePlusBadges();
    renderShelves();
    if (message) toast(message, { icon: "📁" });
  }

  // Play stats: per-game play count and time, daily totals, achievements.
  function emptyStats() {
    return { games: {}, days: {}, unlocked: {}, sessions: [], streak: { last: "", count: 0 }, flags: {} };
  }
  function loadStats() {
    const raw = store.get("plus:stats", null);
    const stats = emptyStats();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return stats;
    if (raw.games && typeof raw.games === "object") {
      for (const [id, game] of Object.entries(raw.games).slice(0, 5000)) {
        if (!itemsById.has(id) || !game || typeof game !== "object") continue;
        stats.games[id] = {
          plays: clampInt(game.plays, 0, 1000000),
          ms: clampInt(game.ms, 0, 1000 * 60 * 60 * 10000),
          last: clampInt(game.last, 0, 9e15),
          first: clampInt(game.first, 0, 9e15)
        };
      }
    }
    if (raw.days && typeof raw.days === "object") {
      for (const [day, ms] of Object.entries(raw.days).slice(-400)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(day)) stats.days[day] = clampInt(ms, 0, 1000 * 60 * 60 * 24);
      }
    }
    if (raw.unlocked && typeof raw.unlocked === "object") {
      for (const [id, at] of Object.entries(raw.unlocked).slice(0, 100)) {
        if (typeof id === "string" && /^[a-z0-9-]{2,40}$/.test(id)) stats.unlocked[id] = clampInt(at, 0, 9e15) || Date.now();
      }
    }
    if (Array.isArray(raw.sessions)) {
      stats.sessions = raw.sessions.filter(session => session && itemsById.has(session.id) && typeof session === "object").slice(0, 40).map(session => ({
        id: session.id,
        at: clampInt(session.at, 0, 9e15),
        ms: clampInt(session.ms, 0, 1000 * 60 * 60 * 24)
      }));
    }
    if (raw.streak && typeof raw.streak === "object") {
      stats.streak = {
        last: /^\d{4}-\d{2}-\d{2}$/.test(raw.streak.last) ? raw.streak.last : "",
        count: clampInt(raw.streak.count, 0, 100000)
      };
    }
    if (raw.flags && typeof raw.flags === "object") {
      if (raw.flags.nightOwl === true) stats.flags.nightOwl = true;
      if (raw.flags.weekend === true) stats.flags.weekend = true;
    }
    return stats;
  }
  let stats = loadStats();
  let statsWriteWarned = false;
  function saveStats() {
    if (!store.set("plus:stats", stats) && !statsWriteWarned) {
      statsWriteWarned = true;
      toast("Browser storage is full. Play history will last for this tab only.");
    }
  }

  const pad2 = value => String(value).padStart(2, "0");
  const dayKey = (date = new Date()) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  const isMultiplayer = item => Boolean(item && ((Array.isArray(item.tags) && item.tags.includes("multiplayer")) || genresById.get(item.id)?.includes("multiplayer")));
  const isOnline = item => Boolean(item && Array.isArray(item.tags) && item.tags.includes("online"));
  const isCoop = item => Boolean(item && Array.isArray(item.tags) && (item.tags.includes("co-op") || item.tags.includes("cooperative")));
  const isLocalMulti = item => isMultiplayer(item) && !isOnline(item);
  const isAvailable = item => Boolean(item && item.sourceStatus !== "unavailable");
  const runsHere = item => Boolean(item && !item.externalUrl && item.sourceStatus !== "unavailable");

  function formatDuration(ms, compact = false) {
    const totalMinutes = Math.floor(Math.max(0, ms) / 60000);
    if (totalMinutes < 1) {
      const seconds = Math.round(Math.max(0, ms) / 1000);
      return seconds <= 0 ? "0 min" : compact ? "<1m" : `${seconds} sec`;
    }
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (compact) return hours ? (minutes ? `${hours}h ${minutes}m` : `${hours}h`) : `${minutes}m`;
    return hours ? (minutes ? `${hours}h ${minutes}m` : `${hours}h`) : `${totalMinutes} min`;
  }

  function summary() {
    let totalMs = 0, plays = 0, multi = 0;
    const genres = new Set();
    const categories = new Set();
    for (const [id, game] of Object.entries(stats.games)) {
      const item = itemsById.get(id);
      if (!item) continue;
      totalMs += game.ms || 0;
      plays += game.plays || 0;
      categories.add(item.category);
      for (const genreId of genresById.get(id) || []) genres.add(genreId);
      if (isMultiplayer(item)) multi += 1;
    }
    let firstPlays = 0;
    for (const game of Object.values(stats.games)) if (game.plays > 0) firstPlays += 1;
    return {
      totalMs, plays, unique: firstPlays, genres: genres.size, categories: [...categories], multi,
      favorites: T.favorites?.size || 0,
      playlists: playlists.length,
      playlistGames: playlists.reduce((total, list) => total + list.games.length, 0),
      streak: stats.streak.count || 0
    };
  }

  const ACHIEVEMENTS = [
    { id: "first-play", name: "Insert Coin", desc: "Open your first game", icon: "🕹️", goal: 1, progress: s => s.unique },
    { id: "explorer-10", name: "Arcade Explorer", desc: "Play 10 different games", icon: "🧭", goal: 10, progress: s => s.unique },
    { id: "explorer-50", name: "Cartridge Collector", desc: "Play 50 different games", icon: "🎒", goal: 50, progress: s => s.unique },
    { id: "explorer-150", name: "Turbo Veteran", desc: "Play 150 different games", icon: "🏆", goal: 150, progress: s => s.unique },
    { id: "time-1h", name: "One More Level", desc: "Play for 1 hour in total", icon: "⏱️", goal: 60, progress: s => Math.floor(s.totalMs / 60000) },
    { id: "time-5h", name: "Marathon Runner", desc: "Play for 5 hours in total", icon: "🏃", goal: 300, progress: s => Math.floor(s.totalMs / 60000) },
    { id: "fav-5", name: "Shortlist Starter", desc: "Save 5 games", icon: "♡", goal: 5, progress: s => s.favorites },
    { id: "fav-20", name: "Taste Maker", desc: "Save 20 games", icon: "💚", goal: 20, progress: s => s.favorites },
    { id: "curator", name: "Curator", desc: "Create your first collection", icon: "📁", goal: 1, progress: s => s.playlists },
    { id: "archivist", name: "Archivist", desc: "Create 3 collections", icon: "🗂️", goal: 3, progress: s => s.playlists },
    { id: "planner", name: "Game Planner", desc: "Put 10 games in collections", icon: "📌", goal: 10, progress: s => s.playlistGames },
    { id: "social", name: "Party Starter", desc: "Play 3 multiplayer games", icon: "🎮", goal: 3, progress: s => s.multi },
    { id: "genres", name: "Genre Tourist", desc: "Play games from 5 genres", icon: "🎨", goal: 5, progress: s => s.genres },
    { id: "streak-3", name: "Daily Regular", desc: "Play on 3 days in a row", icon: "🔥", goal: 3, progress: s => s.streak },
    { id: "streak-7", name: "Week of Play", desc: "Play on 7 days in a row", icon: "📅", goal: 7, progress: s => s.streak },
    { id: "night-owl", name: "Night Owl", desc: "Start a game between midnight and 5 AM", icon: "🌙", goal: 1, progress: () => stats.flags.nightOwl ? 1 : 0 },
    { id: "weekend", name: "Weekend Warrior", desc: "Play on a Saturday or Sunday", icon: "🛋️", goal: 1, progress: () => stats.flags.weekend ? 1 : 0 },
    { id: "flashback", name: "Flashback", desc: "Play 10 Flash games", icon: "⚡", goal: 10, progress: s => countCategory(s, "flash") },
    { id: "retro", name: "Retro Pilot", desc: "Play 10 emulator games", icon: "📼", goal: 10, progress: s => countCategory(s, "emulator") },
    { id: "all-rounder", name: "All-Rounder", desc: "Play a game, a Flash title, an emulator title and an app", icon: "🧩", goal: 4, progress: s => ["games", "flash", "emulator", "apps"].filter(cat => s.categories.includes(cat)).length }
  ];
  function countCategory(s, category) {
    let count = 0;
    for (const id of Object.keys(stats.games)) if (itemsById.get(id)?.category === category) count += 1;
    return count;
  }

  const pendingUnlocks = [];
  let unlockFlush = 0;
  function flushUnlocks() {
    const item = pendingUnlocks.shift();
    if (!item) return;
    toast(`Achievement unlocked: ${item.name}. ${item.desc}.`, { icon: item.icon, tone: "achievement" });
    unlockFlush = setTimeout(flushUnlocks, 900);
  }
  function checkAchievements(silent = false) {
    const s = summary();
    let changed = false;
    for (const achievement of ACHIEVEMENTS) {
      if (stats.unlocked[achievement.id]) continue;
      let value = 0;
      try { value = achievement.progress(s) || 0; } catch { value = 0; }
      if (value >= achievement.goal) {
        stats.unlocked[achievement.id] = Date.now();
        changed = true;
        if (!silent) pendingUnlocks.push(achievement);
      }
    }
    if (changed) saveStats();
    if (!silent && pendingUnlocks.length && !unlockFlush) flushUnlocks();
    updatePlusBadges();
    if (changed && dialogIsOpen("tg-stats-dialog")) renderStats();
    return changed;
  }

  // ---------------------------------------------------------------------------
  // Play session tracking. Time counts only while a ready game is open and the
  // page is visible. Short sessions still count as a play.
  // ---------------------------------------------------------------------------
  let session = null;
  function visibleTime() {
    if (!session || !session.readyAt) return;
    const now = Date.now();
    if (document.visibilityState === "visible") {
      session.acc += Math.min(Math.max(0, now - session.last), 6 * 60 * 60 * 1000);
    }
    session.last = now;
  }
  function beginPlay(item) {
    if (!item || !itemsById.has(item.id)) return;
    finishSession();
    const now = Date.now();
    const today = dayKey();
    if (stats.streak.last !== today) {
      const yesterday = dayKey(new Date(now - 86400000));
      stats.streak.count = stats.streak.last === yesterday ? stats.streak.count + 1 : 1;
      stats.streak.last = today;
    }
    const game = stats.games[item.id] || (stats.games[item.id] = { plays: 0, ms: 0, last: 0, first: 0 });
    game.plays += 1;
    game.first = game.first || now;
    game.last = now;
    if (!stats.flags) stats.flags = {};
    const hour = new Date(now).getHours();
    const weekday = new Date(now).getDay();
    if (hour < 5) stats.flags.nightOwl = true;
    if (weekday === 0 || weekday === 6) stats.flags.weekend = true;
    session = { id: item.id, title: item.title, readyAt: 0, acc: 0, last: now };
    saveStats();
    checkAchievements();
    refreshStatUI();
  }
  function markSessionReady(item) {
    if (!item) return;
    if (!session || session.id !== item.id) beginPlay(item);
    if (session && session.id === item.id && !session.readyAt && T.isGameOpen()) {
      session.readyAt = Date.now();
      session.last = session.readyAt;
    }
  }
  function finishSession() {
    if (!session) return;
    visibleTime();
    const active = session;
    session = null;
    if (!active.readyAt || active.acc < 1000) return;
    const duration = Math.min(active.acc, 6 * 60 * 60 * 1000);
    const game = stats.games[active.id];
    if (game) {
      game.ms += duration;
      game.last = Date.now();
    }
    const today = dayKey();
    stats.days[today] = Math.min((stats.days[today] || 0) + duration, 24 * 60 * 60 * 1000);
    stats.sessions.unshift({ id: active.id, at: Date.now(), ms: duration });
    stats.sessions = stats.sessions.slice(0, 40);
    saveStats();
    checkAchievements();
    refreshStatUI();
  }

  // ---------------------------------------------------------------------------
  // Advanced filters. app.js calls these hooks during matching and sorting.
  // ---------------------------------------------------------------------------
  const advDefaults = { players: "any", where: "any", size: "any", platform: "any" };
  const adv = { ...advDefaults };
  const advLabels = {
    players: { single: "1 player", multi: "2+ players" },
    where: { here: "Runs here", online: "Opens online", missing: "Needs a source" },
    size: { quick: "Quick load", large: "Large game" },
    platform: { flash: "Flash", html5: "HTML5", nes: "NES", snes: "SNES", gba: "GBA", nds: "Nintendo DS", n64: "N64", psx: "PlayStation", sega: "Sega", atari: "Atari 2600", dos: "DOS", arcade: "Arcade" }
  };
  const PLATFORM_TAGS = {
    nes: ["nes"], snes: ["snes"], gba: ["gba"], nds: ["nds"], n64: ["n64"], psx: ["psx"],
    sega: ["segaMD", "segaGG", "segaMS"], atari: ["atari2600"], dos: ["dos"], arcade: ["arcade"]
  };
  function platformMatches(item, platform) {
    if (platform === "any") return true;
    const tags = Array.isArray(item.tags) ? item.tags : [];
    if (platform === "flash") return item.category === "flash" || tags.includes("flash");
    if (platform === "html5") return tags.includes("html5-games");
    return (PLATFORM_TAGS[platform] || []).some(tag => tags.includes(tag));
  }
  function accepts(item) {
    if (adv.players === "single" && isMultiplayer(item)) return false;
    if (adv.players === "multi" && !isMultiplayer(item)) return false;
    if (adv.where === "here" && !runsHere(item)) return false;
    if (adv.where === "online" && !item.externalUrl) return false;
    if (adv.where === "missing" && item.sourceStatus !== "unavailable") return false;
    if (adv.size === "large" && !(item.sourceBytes > 2 * 1024 * 1024)) return false;
    if (adv.size === "quick" && item.sourceBytes > 2 * 1024 * 1024) return false;
    if (!platformMatches(item, adv.platform)) return false;
    return true;
  }
  let titleCollator;
  const collator = () => (titleCollator ??= new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }));
  let shuffleSeed = Math.floor(Date.now() / 300000);
  function seededShuffle(list, seed) {
    let state = (seed >>> 0) || 1;
    const random = () => {
      state += 0x6d2b79f5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
  function sortMatches(matches, value) {
    if (value === "played") {
      const score = item => {
        const game = stats.games[item.id];
        return game ? game.ms + game.plays * 60000 : 0;
      };
      return matches.slice().sort((a, b) => score(b) - score(a) || collator().compare(a.title, b.title));
    }
    if (value === "newest") {
      return matches.slice().sort((a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)));
    }
    if (value === "random") return seededShuffle(matches, shuffleSeed);
    return null;
  }
  function activeFilters() {
    const result = [];
    for (const key of Object.keys(advDefaults)) {
      if (adv[key] !== "any" && advLabels[key]?.[adv[key]]) result.push({ key, label: advLabels[key][adv[key]] });
    }
    return result;
  }
  function resetFilters() {
    Object.assign(adv, advDefaults);
    updateAdvancedBadge();
  }
  function clearFilter(key) {
    if (!(key in advDefaults) || adv[key] === "any") return false;
    adv[key] = "any";
    updateAdvancedBadge();
    return true;
  }
  function activeCount() {
    return Object.keys(advDefaults).filter(key => adv[key] !== "any").length;
  }
  function readParams(params) {
    for (const key of Object.keys(advDefaults)) {
      const value = params.get(key);
      adv[key] = value && advLabels[key]?.[value] ? value : "any";
    }
    updateAdvancedBadge();
  }
  function writeParams(url) {
    for (const key of Object.keys(advDefaults)) {
      if (adv[key] !== "any") url.searchParams.set(key, adv[key]);
      else url.searchParams.delete(key);
    }
  }
  function updateAdvancedBadge() {
    const count = activeCount();
    const badge = $("#tg-advanced-count");
    if (badge) { badge.textContent = count; badge.hidden = count === 0; }
    const button = $("#tg-open-advanced");
    if (button) button.setAttribute("aria-label", count ? `More filters, ${count} active` : "More filters");
  }
  function onAdvancedChanged() {
    updateAdvancedBadge();
    window.TurboAppHooks?.writeFilters?.();
    T.render();
    if (dialogIsOpen("tg-advanced-dialog")) renderAdvanced();
  }

  // ---------------------------------------------------------------------------
  // Toast + dialog helpers.
  // ---------------------------------------------------------------------------
  function toast(message, { icon = "", tone = "info" } = {}) {
    const box = $("#tg-toasts");
    if (!box) return;
    if (box.children.length >= 4) box.firstElementChild?.remove();
    const node = el("div", { class: `tg-toast ${tone}` },
      icon ? el("span", { class: "tg-toast-icon", "aria-hidden": "true" }, icon) : null,
      el("span", { class: "tg-toast-copy" }, message));
    box.append(node);
    setTimeout(() => {
      node.classList.add("is-leaving");
      setTimeout(() => node.remove(), 280);
    }, 4200);
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch { /* fall through to the legacy path */ }
    try {
      const area = el("textarea", { value: text, readonly: true, style: { position: "fixed", top: "0", left: "-9999px" } });
      document.body.append(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch { return false; }
  }

  function dialogIsOpen(id) {
    return Boolean(document.getElementById(id)?.open);
  }
  function wireSheet(dialog) {
    if (!dialog || dialog.dataset.tgWired) return;
    dialog.dataset.tgWired = "1";
    dialog.addEventListener("click", event => {
      if (event.target === dialog) { dialog.close(); return; }
      const closer = event.target.closest?.("[data-tg-close]");
      if (closer && dialog.contains(closer)) dialog.close();
    });
  }
  function openSheet(dialog) {
    if (!dialog) return;
    wireSheet(dialog);
    if (dialog.open) return;
    const other = $("dialog.tg-sheet[open]");
    if (other && other !== dialog) other.close();
    try { dialog.showModal(); } catch { dialog.setAttribute("open", ""); }
  }
  function ensureDialog(id, eyebrow, title) {
    let dialog = document.getElementById(id);
    if (dialog) return dialog;
    dialog = el("dialog", { id, class: "tg-sheet", "aria-labelledby": `${id}-title` });
    dialog.innerHTML = `<div class="tg-sheet-shell tg-sheet-small">
      <header class="tg-sheet-head"><div><p class="eyebrow">${eyebrow}</p><h2 id="${id}-title">${title}</h2></div><button class="icon-button close-button tg-close" type="button" data-tg-close aria-label="Close ${title}"><span aria-hidden="true">×</span></button></header>
      <div class="tg-sheet-body" id="${id}-body"></div></div>`;
    document.body.append(dialog);
    wireSheet(dialog);
    return dialog;
  }
  $$("dialog.tg-sheet").forEach(wireSheet);

  // ---------------------------------------------------------------------------
  // Covers and small card builders.
  // ---------------------------------------------------------------------------
  function coverFor(item) {
    if (!item) return "assets/fallback-cover.svg";
    if (item.imageType === "illustrated" || !item.image) {
      return window.TurboCoverArt?.coverFor(item, genresById.get(item.id)?.[0] || "arcade") || "assets/fallback-cover.svg";
    }
    return item.image;
  }
  function coverImage(item, width = 400, lazy = true) {
    const image = el("img", {
      src: coverFor(item),
      alt: "",
      width,
      height: width,
      loading: lazy ? "lazy" : "eager",
      decoding: "async",
      class: item?.imageFit === "contain" ? "tg-cover is-contained" : "tg-cover"
    });
    image.addEventListener("error", () => {
      if (image.getAttribute("src") !== "assets/fallback-cover.svg") image.src = "assets/fallback-cover.svg";
    }, { once: true });
    return image;
  }
  function genreText(item) {
    const first = (genresById.get(item.id) || [])[0];
    return first ? genreNames.get(first) : (categoryNames[item.category] || item.category);
  }
  function playMode(item) {
    if (isOnline(item)) return "Online";
    if (isCoop(item)) return "Co-op";
    if (isMultiplayer(item)) return "Same device";
    return "";
  }
  function itemMeta(item) {
    const game = stats.games[item.id];
    const parts = [genreText(item)];
    if (isMultiplayer(item)) parts.push(playMode(item));
    if (game?.ms) parts.push(formatDuration(game.ms, true));
    return parts.join(" · ");
  }

  // ---------------------------------------------------------------------------
  // Discovery shelves: daily pick, continue, recommended, trending, friends, collections.
  // ---------------------------------------------------------------------------
  const shelvesRoot = $("#tg-shelves");
  let multiFilter = "all";
  let shelvesTimer;
  let shelvesRendered = false;
  let dailyCountdownTimer;
  function hashString(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    return hash >>> 0;
  }
  function daySeed() { return hashString(dayKey() + "turbogames"); }
  function dailyPool() {
    return items.filter(item => isAvailable(item) && runsHere(item) && item.category !== "apps" && item.category !== "misc");
  }
  function dailyPick() {
    const pool = dailyPool();
    if (!pool.length) return null;
    return pool[daySeed() % pool.length];
  }
  function staffPicks() {
    const featured = items.filter(item => item.featured && isAvailable(item));
    const fresh = items.filter(item => item.isNew && isAvailable(item));
    const starters = ["orbit-breaker", "little-match", "skyline-sprint", "pulsar-hockey", "pocket-putt", "stack-shift", "beat-harbor", "glow-circuit", "luma-relay", "gravity-garden"]
      .map(id => itemsById.get(id)).filter(item => isAvailable(item));
    const seen = new Set();
    return [...starters, ...fresh, ...featured].filter(item => item && isAvailable(item) && !seen.has(item.id) && seen.add(item.id));
  }
  function recommendedItems(limit = 10) {
    const genreWeight = new Map();
    const tagWeight = new Map();
    const recentIds = (() => { try { return JSON.parse(localStorage.getItem("turbogames:recent") || "[]"); } catch { return []; } })();
    const addWeights = (item, weight) => {
      if (!item) return;
      for (const genreId of genresById.get(item.id) || []) genreWeight.set(genreId, (genreWeight.get(genreId) || 0) + weight);
      for (const tag of item.tags || []) {
        if (["flash", "html5-games", "games", "emulator", "emulated", "multiplayer", "local", "online", "2 player", "two player", "2p"].includes(tag)) continue;
        tagWeight.set(tag, (tagWeight.get(tag) || 0) + weight);
      }
    };
    (Array.isArray(recentIds) ? recentIds.slice(0, 8) : []).forEach(id => addWeights(itemsById.get(id), 4));
    for (const id of T.favorites || []) addWeights(itemsById.get(id), 3);
    for (const list of playlists) for (const id of list.games.slice(0, 30)) addWeights(itemsById.get(id), 2);
    for (const id of Object.keys(stats.games).slice(0, 30)) addWeights(itemsById.get(id), 1);
    const exclude = new Set(Array.isArray(recentIds) ? recentIds.slice(0, 3) : []);
    const hasTaste = genreWeight.size > 0 || tagWeight.size > 0;
    if (!hasTaste) return staffPicks().slice(0, limit);
    const seed = daySeed();
    const scored = items.filter(item => isAvailable(item) && !exclude.has(item.id) && item.category !== "apps" && item.category !== "misc").map(item => {
      let score = 0;
      for (const genreId of genresById.get(item.id) || []) score += genreWeight.get(genreId) || 0;
      for (const tag of item.tags || []) score += tagWeight.get(tag) || 0;
      if (item.featured) score += 1.5;
      if (item.isNew) score += 1;
      score += ((hashString(item.id + seed) % 1000) / 1000) * 0.9;
      return { item, score };
    }).filter(entry => entry.score > 0.9).sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map(entry => entry.item);
  }
  function trendingItems(limit = 10) {
    const seed = daySeed();
    const score = item => {
      const game = stats.games[item.id];
      let value = 0;
      if (item.featured) value += 3;
      if (item.isNew) value += 2;
      if (game) value += Math.min(10, game.plays * 2.2) + Math.min(4, game.ms / 600000);
      const recentBoost = stats.sessions.some(session => session.id === item.id && Date.now() - session.at < 7 * 86400000);
      if (recentBoost) value += 1.5;
      value += ((hashString(item.id + seed) % 1000) / 1000) * 1.3;
      return value;
    };
    return items.filter(item => isAvailable(item) && item.category !== "apps" && item.category !== "misc")
      .map(item => ({ item, value: score(item) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, limit)
      .map(entry => entry.item);
  }
  function continueItems(limit = 8) {
    return Object.entries(stats.games)
      .filter(([, game]) => game.ms > 30000 || game.plays > 0)
      .sort((a, b) => (b[1].last || 0) - (a[1].last || 0))
      .map(([id]) => itemsById.get(id))
      .filter(item => item && isAvailable(item))
      .slice(0, limit);
  }
  function multiplayerPool() {
    const pool = items.filter(item => isAvailable(item) && isMultiplayer(item));
    if (multiFilter === "online") return pool.filter(isOnline);
    if (multiFilter === "local") return pool.filter(isLocalMulti);
    if (multiFilter === "coop") return pool.filter(isCoop);
    const rank = item => (item.featured ? 2 : 0) + (item.isNew ? 1 : 0) + (isOnline(item) ? 0.5 : 0);
    return pool.slice().sort((a, b) => rank(b) - rank(a));
  }

  function miniCard(item, metaOverride) {
    const launch = el("button", {
      type: "button", class: "tg-mini-launch", "aria-label": `Open ${item.title}`,
      onclick: () => T.openItem(item)
    },
      el("span", { class: "tg-mini-art" }, coverImage(item, 200), el("span", { class: "tg-mini-play", "aria-hidden": "true" }, "▶")),
      el("span", { class: "tg-mini-name" }, item.title),
      el("span", { class: "tg-mini-meta" }, metaOverride || itemMeta(item)));
    const add = el("button", {
      type: "button", class: "tg-mini-add", title: "Add to collection", "aria-label": `Add ${item.title} to a collection`,
      onclick: event => { event.stopPropagation(); pickCollection(item, event.currentTarget); }
    }, "+");
    return el("article", { class: "tg-mini-card" }, launch, add);
  }
  function shelfSection({ id, eyebrow, title, subtitle, items: list, card, actions, className = "" }) {
    const track = el("div", { class: "tg-shelf-track" });
    for (const item of list) track.append(card ? card(item) : miniCard(item));
    const heading = el("header", { class: "tg-shelf-head" },
      el("div", { class: "tg-shelf-title" },
        el("p", { class: "eyebrow" }, eyebrow),
        el("h2", { id: `${id}-title` }, title),
        subtitle ? el("p", { class: "tg-shelf-sub" }, subtitle) : null),
      actions ? el("div", { class: "tg-shelf-actions" }, actions) : null);
    return el("section", { class: `tg-shelf ${className}`, "aria-labelledby": `${id}-title`, dataset: { shelf: id } }, heading, track);
  }
  function dailyCard() {
    const item = dailyPick();
    if (!item) return null;
    const today = dayKey();
    const playedToday = stats.games[item.id] && dayKey(new Date(stats.games[item.id].last || 0)) === today;
    const game = stats.games[item.id];
    const playButton = el("button", { type: "button", class: "primary-action tg-daily-play", onclick: () => T.openItem(item) },
      el("span", { class: "tg-btn-icon", html: svg("play") }), "Play now");
    const saveButton = el("button", {
      type: "button", class: "secondary-action tg-daily-save", "aria-pressed": String(Boolean(T.favorites?.has(item.id))),
      onclick: async event => {
        await T.toggleFavorite(item);
        const saved = Boolean(T.favorites?.has(item.id));
        event.currentTarget.setAttribute("aria-pressed", String(saved));
        event.currentTarget.lastChild.textContent = saved ? "Saved" : "Save";
      }
    }, el("span", { class: "tg-btn-icon", html: svg("heart") }), T.favorites?.has(item.id) ? "Saved" : "Save");
    const addButton = el("button", { type: "button", class: "secondary-action tg-daily-add", onclick: () => pickCollection(item) },
      el("span", { class: "tg-btn-icon", html: svg("plus") }), "Collection");
    const copy = el("div", { class: "tg-daily-copy" },
      el("p", { class: "eyebrow" }, `Daily pick · ${stats.streak.count > 1 ? `${stats.streak.count}-day streak` : "A fresh title each day"}`),
      el("h2", { id: "tg-daily-title" }, item.title),
      el("p", { class: "tg-daily-desc" }, `${genreText(item)} · ${categoryNames[item.category] || item.category} · Resets at local midnight${playedToday ? " · Played today ✓" : ""}`),
      game ? el("p", { class: "tg-daily-history" }, `You have played this ${game.plays} ${game.plays === 1 ? "time" : "times"}${game.ms ? ` for ${formatDuration(game.ms)}` : ""}.`) : el("p", { class: "tg-daily-history" }, "Open it today to start or extend your daily streak."),
      el("div", { class: "tg-daily-actions" }, playButton, saveButton, addButton));
    const art = el("div", { class: "tg-daily-art" }, coverImage(item, 360, false), el("span", { class: "tg-daily-tag" }, playedToday ? "Played today" : "Today's pick"));
    return el("section", { class: "tg-daily", "aria-labelledby": "tg-daily-title" }, art, copy);
  }
  function renderShelves() {
    if (!shelvesRoot || root.classList.contains("is-embedded")) return;
    if (document.body.classList.contains("is-browsing")) return;
    clearInterval(dailyCountdownTimer);
    shelvesRoot.replaceChildren();
    const daily = dailyCard();
    if (daily) shelvesRoot.append(daily);
    const continueList = continueItems();
    if (continueList.length) {
      shelvesRoot.append(shelfSection({
        id: "continue", eyebrow: "Pick up where you left off", title: "Continue playing",
        items: continueList,
        actions: el("button", { type: "button", class: "text-button", onclick: () => document.querySelector('.tab[data-category="recent"]')?.click() }, "Recent history", el("span", { "aria-hidden": "true" }, " →"))
      }));
    }
    const recommended = recommendedItems(10);
    if (recommended.length) {
      shelvesRoot.append(shelfSection({
        id: "recommended", eyebrow: "Matches your taste", title: "Recommended for you",
        subtitle: (T.favorites?.size || playlists.length || Object.keys(stats.games).length) ? "Based on your saved games, collections and plays." : "Start playing and saving games to tune these picks.",
        items: recommended,
        actions: el("button", { type: "button", class: "text-button", onclick: () => openRandom("any") }, "Surprise me", el("span", { "aria-hidden": "true" }, " ↻"))
      }));
    }
    const trending = trendingItems(10);
    if (trending.length) {
      shelvesRoot.append(shelfSection({
        id: "trending", eyebrow: "Hot on TurboGames", title: "Trending now",
        subtitle: "Featured favorites, new releases and games players open most on this device.",
        items: trending,
        actions: el("button", { type: "button", class: "text-button", onclick: () => { shuffleSeed = Math.floor(Math.random() * 1e9); renderShelves(); toast("Trending shelf refreshed."); } }, "Refresh", el("span", { "aria-hidden": "true" }, " ↻"))
      }));
    }
    const friends = multiplayerPool();
    if (friends.length) {
      const chips = el("div", { class: "tg-chip-row", role: "group", "aria-label": "Multiplayer type" });
      for (const [value, label] of [["all", "All"], ["online", "Online"], ["local", "Same device"], ["coop", "Co-op"]]) {
        chips.append(el("button", {
          type: "button", class: "tg-chip", "aria-pressed": String(multiFilter === value),
          onclick: () => { multiFilter = value; renderShelves(); const button = shelvesRoot.querySelector(`.tg-chip[aria-pressed="true"]`); button?.focus({ preventScroll: true }); }
        }, label));
      }
      shelvesRoot.append(shelfSection({
        id: "friends", eyebrow: "Multiplayer discovery", title: "Play with friends",
        subtitle: `${friends.length} ${friends.length === 1 ? "title" : "titles"} · Online rooms or local matches on one device.`,
        items: friends.slice(0, 10), className: "tg-shelf-friends",
        actions: el("div", { class: "tg-shelf-action-stack" }, chips, el("button", { type: "button", class: "text-button", onclick: () => { multiFilter = "all"; T.showGenre("multiplayer"); } }, "Browse all multiplayer", el("span", { "aria-hidden": "true" }, " →")))
      }));
    }
    if (playlists.length) {
      const cards = playlists.slice(0, 6).map(list => {
        const thumbs = el("span", { class: "tg-col-thumbs" });
        for (const id of list.games.slice(0, 3)) {
          const item = itemsById.get(id);
          if (item) thumbs.append(coverImage(item, 120));
        }
        if (!list.games.length) thumbs.append(el("span", { class: "tg-col-empty" }, "+"));
        return el("button", {
          type: "button", class: "tg-collection-card", onclick: () => openCollections(list.id)
        },
          thumbs,
          el("span", { class: "tg-collection-card-copy" },
            el("strong", {}, list.name),
            el("span", {}, `${list.games.length} ${list.games.length === 1 ? "game" : "games"}`)),
          el("span", { class: "tg-collection-card-go", html: svg("arrow") }));
      });
      const track = el("div", { class: "tg-collection-track" }, cards);
      shelvesRoot.append(el("section", { class: "tg-shelf tg-shelf-collections", "aria-labelledby": "tg-collections-shelf-title" },
        el("header", { class: "tg-shelf-head" },
          el("div", { class: "tg-shelf-title" },
            el("p", { class: "eyebrow" }, "Your playlists"),
            el("h2", { id: "tg-collections-shelf-title" }, "Your collections")),
          el("div", { class: "tg-shelf-actions" },
            el("button", { type: "button", class: "text-button", onclick: () => openCollections("new") }, "+ New collection"),
            el("button", { type: "button", class: "text-button", onclick: () => openCollections() }, "Manage", el("span", { "aria-hidden": "true" }, " →")))),
        track));
    }
    shelvesRendered = true;
    // Refresh the daily card when the local day changes.
    dailyCountdownTimer = setInterval(() => {
      if (document.hidden || !shelvesRoot.isConnected) return;
      if (daySeed() !== renderShelves.lastSeed) scheduleShelves();
    }, 60000);
    renderShelves.lastSeed = daySeed();
  }
  function scheduleShelves() {
    clearTimeout(shelvesTimer);
    shelvesTimer = setTimeout(renderShelves, 90);
  }

  // ---------------------------------------------------------------------------
  // Search suggestions.
  // ---------------------------------------------------------------------------
  let searchIndex = null;
  let suggestionRows = [];
  let suggestionIndex = -1;
  let suggestionBox;
  let searchDebounce;
  const searchInput = $("#search");
  const searchBox = $(".searchbox");
  function loadSearches() {
    const raw = store.get("plus:searches", []);
    return Array.isArray(raw) ? raw.filter(term => typeof term === "string" && term.trim().length >= 2).slice(0, 6) : [];
  }
  let recentSearches = loadSearches();
  function rememberSearch(term) {
    const clean = term.trim().slice(0, 60);
    if (clean.length < 2) return;
    recentSearches = [clean, ...recentSearches.filter(old => old.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    store.set("plus:searches", recentSearches);
  }
  function buildSearchIndex() {
    if (searchIndex) return searchIndex;
    searchIndex = items.map(item => {
      const title = normalize(item.title);
      const fields = `${title} ${normalize((item.tags || []).join(" "))} ${(genresById.get(item.id) || []).map(id => normalize(genreNames.get(id) || id)).join(" ")}`;
      return { item, title, compactTitle: title.replaceAll(" ", ""), text: fields };
    });
    return searchIndex;
  }
  function querySuggestions(query) {
    const index = buildSearchIndex();
    const normalized = normalize(query);
    if (!normalized) return [];
    const terms = normalized.split(" ").filter(Boolean);
    const compact = normalized.replaceAll(" ", "");
    const scored = [];
    for (const entry of index) {
      let score = 0;
      if (entry.title === normalized || entry.compactTitle === compact) score = 10;
      else if (entry.title.startsWith(normalized)) score = 8;
      else if (entry.title.includes(normalized) || entry.compactTitle.includes(compact)) score = 5;
      else if (terms.every(term => entry.title.includes(term))) score = 4;
      else if (terms.every(term => entry.text.includes(term))) score = 2;
      if (!score) continue;
      if (entry.item.sourceStatus === "unavailable") score -= 3;
      if (entry.item.featured) score += 0.4;
      scored.push({ entry, score });
    }
    scored.sort((a, b) => b.score - a.score || a.entry.item.title.localeCompare(b.entry.item.title));
    return scored.slice(0, 8).map(match => match.entry.item);
  }
  function ensureSuggestionBox() {
    if (!searchBox || suggestionBox) return;
    suggestionBox = el("div", { id: "tg-search-suggestions", class: "tg-suggestions", role: "listbox", "aria-label": "Search suggestions", hidden: true });
    searchBox.append(suggestionBox);
    searchInput?.setAttribute("aria-autocomplete", "list");
    searchInput?.setAttribute("aria-controls", "tg-search-suggestions");
    searchInput?.setAttribute("aria-expanded", "false");
    suggestionBox.addEventListener("mousedown", event => event.preventDefault());
    suggestionBox.addEventListener("click", event => {
      const row = event.target.closest("[data-suggestion]");
      if (!row) return;
      const value = row.dataset.suggestion;
      if (value === "__all__") {
        const term = searchInput.value.trim();
        if (term) rememberSearch(term);
        hideSuggestions();
        T.setSearchQuery(searchInput.value);
      } else if (row.dataset.recent) {
        searchInput.value = value;
        hideSuggestions();
        T.setSearchQuery(value);
        rememberSearch(value);
      } else {
        const item = itemsById.get(row.dataset.gameId);
        if (item) {
          searchInput.value = item.title;
          hideSuggestions();
          T.setSearchQuery(item.title);
          rememberSearch(item.title);
        }
      }
      searchInput.focus({ preventScroll: true });
    });
  }
  function hideSuggestions() {
    if (!suggestionBox) return;
    suggestionBox.hidden = true;
    suggestionRows = [];
    suggestionIndex = -1;
    searchInput?.setAttribute("aria-expanded", "false");
    searchInput?.removeAttribute("aria-activedescendant");
  }
  function refreshSuggestions() {
    ensureSuggestionBox();
    if (!suggestionBox || document.activeElement !== searchInput || T.isGameOpen() || $("dialog.tg-sheet[open]")) { hideSuggestions(); return; }
    const query = searchInput.value.trim();
    suggestionBox.replaceChildren();
    suggestionRows = [];
    suggestionIndex = -1;
    if (!query) {
      if (!recentSearches.length) { hideSuggestions(); return; }
      suggestionBox.append(el("p", { class: "tg-suggest-label" }, "Recent searches"));
      recentSearches.forEach(term => {
        const button = el("button", { type: "button", class: "tg-suggestion tg-suggestion-recent", role: "option", "aria-selected": "false", dataset: { suggestion: term, recent: "1", index: String(suggestionRows.length) } },
          el("span", { class: "tg-suggestion-icon", html: svg("clock") }),
          el("span", { class: "tg-suggestion-title" }, term),
          el("span", { class: "tg-suggestion-meta" }, "Search again"));
        suggestionRows.push(button);
        suggestionBox.append(button);
      });
      suggestionBox.hidden = false;
      searchInput.setAttribute("aria-expanded", "true");
      return;
    }
    const matches = querySuggestions(query);
    if (!matches.length) {
      suggestionBox.append(el("p", { class: "tg-suggest-empty" }, "No quick matches. Press Enter to search all titles."));
    } else {
      suggestionBox.append(el("p", { class: "tg-suggest-label" }, "Games"));
      for (const item of matches) {
        const button = el("button", { type: "button", class: "tg-suggestion", role: "option", "aria-selected": "false", dataset: { suggestion: item.title, gameId: item.id, index: String(suggestionRows.length) } },
          coverImage(item, 32, true),
          el("span", { class: "tg-suggestion-title" }, item.title),
          el("span", { class: "tg-suggestion-meta" }, genreText(item)));
        suggestionRows.push(button);
        button.id = `tg-suggestion-${suggestionRows.length}`;
        suggestionBox.append(button);
      }
    }
    const all = el("button", { type: "button", class: "tg-suggestion tg-suggestion-all", role: "option", "aria-selected": "false", dataset: { suggestion: "__all__", index: String(suggestionRows.length) } },
      el("span", { class: "tg-suggestion-icon", html: svg("arrow") }),
      el("span", { class: "tg-suggestion-title" }, `Search all titles for “${query.slice(0, 40)}”`));
    all.id = `tg-suggestion-${suggestionRows.length + 1}`;
    suggestionRows.push(all);
    suggestionBox.append(all);
    suggestionBox.hidden = false;
    searchInput.setAttribute("aria-expanded", "true");
  }
  function highlightSuggestion(nextIndex) {
    if (!suggestionRows.length) return;
    suggestionIndex = (nextIndex + suggestionRows.length) % suggestionRows.length;
    suggestionRows.forEach((row, index) => {
      const active = index === suggestionIndex;
      row.classList.toggle("is-active", active);
      row.setAttribute("aria-selected", String(active));
    });
    const active = suggestionRows[suggestionIndex];
    searchInput.setAttribute("aria-activedescendant", active.id);
    active.scrollIntoView({ block: "nearest" });
  }
  function wireSearch() {
    if (!searchInput) return;
    searchInput.addEventListener("focus", refreshSuggestions);
    searchInput.addEventListener("input", () => {
      refreshSuggestions();
      clearTimeout(searchDebounce);
      const term = searchInput.value.trim();
      if (term.length >= 2) searchDebounce = setTimeout(() => { if (searchInput.value.trim() === term && document.activeElement !== searchInput) rememberSearch(term); }, 1200);
    });
    searchInput.addEventListener("blur", () => setTimeout(() => { if (!searchBox?.contains(document.activeElement)) hideSuggestions(); }, 120));
    // Use a capture listener above the input so Enter on a highlighted row
    // runs before the catalog's own search handler.
    window.addEventListener("keydown", event => {
      if (event.target !== searchInput) return;
      if (event.key === "ArrowDown") {
        if (suggestionBox && !suggestionBox.hidden) { event.preventDefault(); event.stopImmediatePropagation(); highlightSuggestion(suggestionIndex + 1); }
        else { refreshSuggestions(); if (suggestionRows.length) { event.preventDefault(); event.stopImmediatePropagation(); highlightSuggestion(0); } }
      } else if (event.key === "ArrowUp") {
        if (suggestionBox && !suggestionBox.hidden && suggestionRows.length) { event.preventDefault(); event.stopImmediatePropagation(); highlightSuggestion(suggestionIndex - 1); }
      } else if (event.key === "Enter" && suggestionIndex >= 0 && suggestionRows[suggestionIndex]) {
        event.preventDefault();
        event.stopImmediatePropagation();
        suggestionRows[suggestionIndex].click();
      } else if (event.key === "Escape" && suggestionBox && !suggestionBox.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        hideSuggestions();
      } else if (event.key === "Enter") {
        hideSuggestions();
        const term = searchInput.value.trim();
        if (term) rememberSearch(term);
      }
    }, true);
  }

  // ---------------------------------------------------------------------------
  // Collections (dialogs + picker + share links).
  // ---------------------------------------------------------------------------
  let selectedCollectionId = null;
  let sharedPreview = null;
  let pendingDeleteId = null;
  let pickerItem = null;
  function createPlaylist(name, games = []) {
    const clean = String(name || "").trim().slice(0, 40) || "New collection";
    const list = { id: makeId(), name: clean, games: [...new Set(games.filter(id => itemsById.has(id)))].slice(0, 300), createdAt: Date.now(), updatedAt: Date.now() };
    playlists.unshift(list);
    playlists = playlists.slice(0, 40);
    savePlaylists();
    checkAchievements();
    return list;
  }
  function updatePlaylist(id, updater) {
    const list = playlists.find(entry => entry.id === id);
    if (!list) return null;
    updater(list);
    list.updatedAt = Date.now();
    savePlaylists();
    checkAchievements();
    refreshStatUI();
    return list;
  }
  function togglePlaylistGame(id, gameId) {
    const list = playlists.find(entry => entry.id === id);
    if (!list || !itemsById.has(gameId)) return false;
    const has = list.games.includes(gameId);
    updatePlaylist(id, entry => { entry.games = has ? entry.games.filter(value => value !== gameId) : [...new Set([...entry.games, gameId])].slice(0, 300); });
    return !has;
  }
  function playlistLink(list) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    if (list.games.length) url.searchParams.set("list", list.games.map(encodeURIComponent).join(","));
    return url.href;
  }
  function ensureSharedPreview() {
    const params = new URLSearchParams(location.search);
    const raw = params.get("list");
    if (!raw) { sharedPreview = null; return; }
    const ids = [];
    for (const part of raw.split(",").slice(0, 100)) {
      let id;
      try { id = decodeURIComponent(part); } catch { id = part; }
      if (itemsById.has(id) && !ids.includes(id)) ids.push(id);
    }
    if (ids.length) sharedPreview = { id: "shared-preview", name: "Shared collection", games: ids, shared: true };
  }
  function openCollections(select) {
    ensureSharedPreview();
    if (select === "new") selectedCollectionId = "new";
    else if (select && (playlists.some(list => list.id === select) || (sharedPreview && select === "shared-preview"))) selectedCollectionId = select;
    else if (selectedCollectionId === "new") selectedCollectionId = null;
    if (!selectedCollectionId) selectedCollectionId = playlists[0]?.id || (sharedPreview ? "shared-preview" : null);
    renderCollections();
    openSheet($("#tg-collections-dialog"));
  }
  function renderCollections() {
    const body = $("#tg-collections-body");
    if (!body) return;
    if (sharedPreview) ensureSharedPreview();
    if (selectedCollectionId && !playlists.some(list => list.id === selectedCollectionId) && !(sharedPreview && selectedCollectionId === "shared-preview")) selectedCollectionId = playlists[0]?.id || null;
    const active = selectedCollectionId === "shared-preview" && sharedPreview
      ? sharedPreview
      : playlists.find(list => list.id === selectedCollectionId) || null;
    body.replaceChildren();
    const layout = el("div", { class: "tg-collections-layout" });
    const sidebar = el("div", { class: "tg-col-sidebar" });
    const createForm = el("form", { class: "tg-new-collection" });
    const nameInput = el("input", { type: "text", maxLength: 40, placeholder: "New collection name", "aria-label": "New collection name", autocomplete: "off" });
    const createButton = el("button", { type: "submit", class: "tg-small-primary" }, "Create");
    createForm.append(nameInput, createButton);
    createForm.addEventListener("submit", event => {
      event.preventDefault();
      const name = nameInput.value.trim();
      if (!name) { nameInput.focus(); return; }
      const list = createPlaylist(name);
      selectedCollectionId = list.id;
      toast(`Created “${list.name}”.`, { icon: "📁" });
      renderCollections();
      const firstGame = $("#tg-col-detail-name");
      firstGame?.focus();
    });
    sidebar.append(createForm);
    const listBox = el("div", { class: "tg-col-list" });
    if (sharedPreview) {
      listBox.append(el("button", { type: "button", class: `tg-col-item${selectedCollectionId === "shared-preview" ? " is-active" : ""}`, "aria-pressed": String(selectedCollectionId === "shared-preview"), onclick: () => { selectedCollectionId = "shared-preview"; renderCollections(); } },
        el("span", { class: "tg-col-item-name" }, sharedPreview.name),
        el("span", { class: "tg-col-item-count" }, String(sharedPreview.games.length))));
    }
    if (!playlists.length && !sharedPreview) {
      listBox.append(el("p", { class: "tg-col-hint" }, "You have no collections yet. Create one to group games for later."));
    }
    for (const list of playlists) {
      const thumbs = el("span", { class: "tg-col-item-thumbs", "aria-hidden": "true" });
      for (const id of list.games.slice(0, 2)) { const item = itemsById.get(id); if (item) thumbs.append(coverImage(item, 40)); }
      listBox.append(el("button", { type: "button", class: `tg-col-item${list.id === selectedCollectionId ? " is-active" : ""}`, "aria-pressed": String(list.id === selectedCollectionId), onclick: () => { selectedCollectionId = list.id; pendingDeleteId = null; renderCollections(); } },
        thumbs,
        el("span", { class: "tg-col-item-name" }, list.name),
        el("span", { class: "tg-col-item-count" }, String(list.games.length))));
    }
    sidebar.append(listBox);
    layout.append(sidebar);
    const detail = el("div", { class: "tg-col-detail" });
    if (!active) {
      detail.append(el("div", { class: "tg-col-empty-state" },
        el("span", { class: "tg-col-empty-icon", "aria-hidden": "true" }, "📁"),
        el("h3", {}, "Build your first collection"),
        el("p", {}, "Group games into playlists like “Rainy Sunday”, “Two-player night” or “Speedrun warm-up”. Collections stay in this browser, and you can share one with a link.")));
    } else {
      const isShared = active === sharedPreview;
      const header = el("div", { class: "tg-col-detail-head" });
      if (isShared) {
        header.append(el("div", { class: "tg-col-title-row" }, el("h3", {}, active.name), el("span", { class: "tg-badge" }, "Shared link")));
        header.append(el("div", { class: "tg-col-actions" },
          el("button", { type: "button", class: "primary-action tg-compact-action", onclick: () => {
            const list = createPlaylist("Shared collection", active.games);
            sharedPreview = null;
            selectedCollectionId = list.id;
            const url = new URL(location.href); url.searchParams.delete("list"); history.replaceState(history.state, "", url);
            toast(`Saved “${list.name}” to your collections.`, { icon: "📁" });
            renderCollections();
          } }, "Save to my collections"),
          el("button", { type: "button", class: "secondary-action tg-compact-action", onclick: () => { if (active.games[0]) { $("#tg-collections-dialog").close(); T.openItem(itemsById.get(active.games[0])); } } }, "Play first game")));
      } else {
        const renameForm = el("form", { class: "tg-rename-form" });
        const renameInput = el("input", { id: "tg-col-detail-name", type: "text", value: active.name, maxLength: 40, "aria-label": "Collection name" });
        renameForm.append(renameInput, el("button", { type: "submit", class: "tg-small-ghost" }, "Rename"));
        renameForm.addEventListener("submit", event => {
          event.preventDefault();
          const value = renameInput.value.trim();
          if (!value) { renameInput.focus(); return; }
          updatePlaylist(active.id, list => { list.name = value.slice(0, 40); });
          toast("Collection renamed.", { icon: "✏️" });
          renderCollections();
        });
        header.append(el("div", { class: "tg-col-title-row" }, renameForm));
        const delButton = el("button", { type: "button", class: `tg-small-ghost tg-danger${pendingDeleteId === active.id ? " is-armed" : ""}` }, pendingDeleteId === active.id ? "Click again to delete" : "Delete");
        delButton.addEventListener("click", () => {
          if (pendingDeleteId !== active.id) { pendingDeleteId = active.id; renderCollections(); return; }
          const [removed] = playlists.filter(list => list.id === active.id);
          playlists = playlists.filter(list => list.id !== active.id);
          pendingDeleteId = null;
          selectedCollectionId = playlists[0]?.id || null;
          updatePlaylist(removed?.id || "", () => {});
          savePlaylists();
          toast(`Deleted “${removed?.name || "collection"}”.`, { icon: "🗑️" });
          renderCollections();
        });
        const playFirst = el("button", { type: "button", class: "primary-action tg-compact-action", disabled: !active.games.length, onclick: () => { const first = itemsById.get(active.games[0]); if (first) { $("#tg-collections-dialog").close(); T.openItem(first); } } }, el("span", { class: "tg-btn-icon", html: svg("play") }), "Play first");
        const shuffle = el("button", { type: "button", class: "secondary-action tg-compact-action", disabled: !active.games.length, onclick: () => {
          const pick = active.games[Math.floor(Math.random() * active.games.length)];
          const item = itemsById.get(pick);
          if (item) { $("#tg-collections-dialog").close(); T.openItem(item); }
        } }, "Shuffle play");
        const shareButton = el("button", { type: "button", class: "tg-small-ghost", disabled: !active.games.length, onclick: async () => {
          const ok = await copyText(playlistLink(active));
          toast(ok ? `Link copied for “${active.name}”. Anyone with the link can save a copy.` : "Could not copy the link. Allow clipboard access and try again.", { icon: ok ? "🔗" : "⚠️" });
        } }, el("span", { class: "tg-inline-icon", html: svg("link") }), "Copy link");
        header.append(el("div", { class: "tg-col-actions" }, playFirst, shuffle, shareButton, delButton));
      }
      detail.append(header);
      const countLine = el("p", { class: "tg-col-count" }, `${active.games.length} ${active.games.length === 1 ? "game" : "games"} · ${active.games.length ? "Play, shuffle or remove titles below." : "Add games with the + button on any card."}`);
      detail.append(countLine);
      if (active.games.length) {
        const list = el("div", { class: "tg-col-games" });
        active.games.forEach((id, index) => {
          const item = itemsById.get(id);
          if (!item) return;
          const row = el("div", { class: "tg-col-game" },
            el("button", { type: "button", class: "tg-col-game-launch", onclick: () => { $("#tg-collections-dialog").close(); T.openItem(item); } },
              coverImage(item, 64),
              el("span", { class: "tg-col-game-copy" }, el("strong", {}, item.title), el("span", {}, itemMeta(item)))),
            isShared
              ? el("span", { class: "tg-col-game-index" }, String(index + 1))
              : el("button", { type: "button", class: "tg-icon-ghost tg-col-remove", "aria-label": `Remove ${item.title} from ${active.name}`, title: "Remove from collection", onclick: () => {
                  togglePlaylistGame(active.id, item.id);
                  renderCollections();
                } }, el("span", { html: svg("close") })));
          list.append(row);
        });
        detail.append(list);
      } else if (!isShared) {
        detail.append(el("div", { class: "tg-col-empty-state tg-col-empty-small" },
          el("p", {}, "This collection is empty. Close this panel and tap the + button on any game card to add it."),
          el("button", { type: "button", class: "tg-small-ghost", onclick: () => { $("#tg-collections-dialog").close(); if (T.isGameOpen()) return; document.querySelector("#search")?.focus({ preventScroll: true }); } }, "Find games")));
      }
    }
    layout.append(detail);
    body.append(layout);
  }
  function pickCollection(item, trigger) {
    if (!item) return;
    pickerItem = item;
    renderPicker();
    openSheet($("#tg-collection-picker-dialog"));
  }
  function renderPicker() {
    const body = $("#tg-picker-body");
    if (!body || !pickerItem) return;
    const item = pickerItem;
    $("#tg-picker-title").textContent = `Add “${item.title}”`;
    body.replaceChildren();
    const head = el("div", { class: "tg-picker-head" }, coverImage(item, 64), el("div", {}, el("strong", {}, item.title), el("p", {}, genreText(item))));
    body.append(head);
    if (!playlists.length) body.append(el("p", { class: "tg-col-hint" }, "Create a collection below, then add this game to it."));
    const list = el("div", { class: "tg-picker-list" });
    for (const playlist of playlists) {
      const added = playlist.games.includes(item.id);
      const button = el("button", { type: "button", class: `tg-picker-item${added ? " is-added" : ""}`, "aria-pressed": String(added), onclick: () => {
        const nowAdded = togglePlaylistGame(playlist.id, item.id);
        toast(nowAdded ? `Added to “${playlist.name}”.` : `Removed from “${playlist.name}”.`, { icon: nowAdded ? "📁" : "" });
        renderPicker();
        if (dialogIsOpen("tg-collections-dialog")) renderCollections();
      } },
        el("span", { class: "tg-picker-check", "aria-hidden": "true" }, added ? "✓" : ""),
        el("span", { class: "tg-picker-name" }, playlist.name),
        el("span", { class: "tg-picker-count" }, `${playlist.games.length} ${playlist.games.length === 1 ? "game" : "games"}`));
      list.append(button);
    }
    if (playlists.length) body.append(list);
    const form = el("form", { class: "tg-new-collection tg-picker-new" });
    const input = el("input", { type: "text", maxLength: 40, placeholder: "New collection name", "aria-label": "New collection name", autocomplete: "off" });
    form.append(input, el("button", { type: "submit", class: "tg-small-primary" }, "Create & add"));
    form.addEventListener("submit", event => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      const created = createPlaylist(name, [item.id]);
      toast(`Created “${created.name}” and added ${item.title}.`, { icon: "📁" });
      renderPicker();
      if (dialogIsOpen("tg-collections-dialog")) renderCollections();
    });
    body.append(form);
    body.append(el("div", { class: "tg-picker-footer" }, el("button", { type: "button", class: "primary-action tg-compact-action", onclick: () => $("#tg-collection-picker-dialog").close() }, "Done")));
  }

  // ---------------------------------------------------------------------------
  // Random game picker.
  // ---------------------------------------------------------------------------
  let randomItem = null;
  let randomSpinTimer = null;
  let randomPoolCache = null;
  function randomPool(scope) {
    let pool = items.filter(isAvailable);
    if (scope === "local") pool = pool.filter(runsHere);
    else if (scope === "multiplayer") pool = pool.filter(isMultiplayer);
    else if (scope === "unplayed") pool = pool.filter(item => !stats.games[item.id]);
    else if (scope === "current") pool = (T.getVisible?.() || []).filter(isAvailable);
    if (!pool.length && scope !== "any") pool = items.filter(isAvailable);
    if (scope === "current" && !pool.length) pool = items.filter(isAvailable);
    return pool;
  }
  function openRandom(scope) {
    renderRandom(scope);
    openSheet($("#tg-random-dialog"));
    startSpin();
  }
  function renderRandom(scope = "any") {
    const body = $("#tg-random-body");
    if (!body) return;
    body.replaceChildren();
    const scopeSelect = el("select", { id: "tg-random-scope", "aria-label": "Random pick source" },
      el("option", { value: "any" }, "Any game"),
      el("option", { value: "local" }, "Games that run here"),
      el("option", { value: "current" }, "Current collection view"),
      el("option", { value: "multiplayer" }, "Multiplayer games"),
      el("option", { value: "unplayed" }, "Games I have not played"));
    scopeSelect.value = scope;
    const stage = el("div", { class: "tg-random-stage", id: "tg-random-stage" },
      el("div", { class: "tg-random-art", id: "tg-random-art" }, el("span", { class: "tg-random-q", "aria-hidden": "true" }, "?")),
      el("div", { class: "tg-random-copy" },
        el("p", { class: "eyebrow", id: "tg-random-kind" }, "Random picker"),
        el("h3", { id: "tg-random-pick-title" }, "Spin to find a game"),
        el("p", { id: "tg-random-desc", class: "tg-random-desc" }, "Press Spin and TurboGames will choose a title for you."),
        el("p", { id: "tg-random-status", class: "tg-random-status", role: "status", "aria-live": "polite" }, "")));
    const play = el("button", { type: "button", class: "primary-action tg-compact-action", id: "tg-random-play", disabled: true }, el("span", { class: "tg-btn-icon", html: svg("play") }), "Play");
    const spin = el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-random-spin" }, "Spin again");
    const save = el("button", { type: "button", class: "tg-small-ghost", id: "tg-random-save", disabled: true }, "♡ Save");
    const add = el("button", { type: "button", class: "tg-small-ghost", id: "tg-random-add", disabled: true }, "+ Collection");
    const actions = el("div", { class: "tg-random-actions" }, play, spin, save, add);
    const scopeLabel = el("label", { class: "tg-random-scope", for: "tg-random-scope" }, "Pick from", scopeSelect);
    body.append(stage, actions, scopeLabel);
    scopeSelect.addEventListener("change", () => startSpin());
    spin.addEventListener("click", () => startSpin());
    play.addEventListener("click", () => { if (randomItem) { $("#tg-random-dialog").close(); T.openItem(randomItem); } });
    save.addEventListener("click", async () => {
      if (!randomItem) return;
      await T.toggleFavorite(randomItem);
      const saved = Boolean(T.favorites?.has(randomItem.id));
      save.textContent = saved ? "♥ Saved" : "♡ Save";
      save.setAttribute("aria-pressed", String(saved));
    });
    add.addEventListener("click", () => { if (randomItem) pickCollection(randomItem); });
  }
  function startSpin() {
    const scope = $("#tg-random-scope")?.value || "any";
    const pool = randomPool(scope);
    if (!pool.length) return;
    clearInterval(randomSpinTimer);
    clearTimeout(startSpin.finish);
    randomItem = null;
    const previous = randomPoolCache;
    const stage = $("#tg-random-stage");
    const art = $("#tg-random-art");
    const title = $("#tg-random-pick-title");
    const desc = $("#tg-random-desc");
    const kind = $("#tg-random-kind");
    const status = $("#tg-random-status");
    const play = $("#tg-random-play");
    const save = $("#tg-random-save");
    const add = $("#tg-random-add");
    const spin = $("#tg-random-spin");
    stage?.classList.add("is-spinning");
    play.disabled = true; save.disabled = true; add.disabled = true; spin.disabled = true;
    status.textContent = "Picking a game…";
    kind.textContent = "Spinning";
    let tick = 0;
    const cycle = () => {
      const sample = pool[Math.floor(Math.random() * pool.length)];
      title.textContent = sample.title;
      desc.textContent = `${genreText(sample)} · ${categoryNames[sample.category] || sample.category}`;
      tick += 1;
    };
    cycle();
    randomSpinTimer = setInterval(cycle, 85);
    startSpin.finish = setTimeout(() => {
      clearInterval(randomSpinTimer);
      let choice = pool[Math.floor(Math.random() * pool.length)];
      let guard = 0;
      while (pool.length > 1 && choice === previous && guard < 6) { choice = pool[Math.floor(Math.random() * pool.length)]; guard += 1; }
      randomPoolCache = choice;
      randomItem = choice;
      stage?.classList.remove("is-spinning");
      art?.replaceChildren(coverImage(choice, 260, false));
      title.textContent = choice.title;
      desc.textContent = `${genreText(choice)} · ${categoryNames[choice.category] || choice.category}${choice.sourceBytes > 2 * 1024 * 1024 ? " · Large game" : ""}`;
      kind.textContent = `Your pick · ${pool.length.toLocaleString()} ${pool.length === 1 ? "title" : "titles"} in the pool`;
      status.textContent = `Your pick is ${choice.title}.`;
      play.disabled = false; save.disabled = false; add.disabled = false; spin.disabled = false;
      const saved = Boolean(T.favorites?.has(choice.id));
      save.textContent = saved ? "♥ Saved" : "♡ Save";
      save.setAttribute("aria-pressed", String(saved));
      play.focus({ preventScroll: true });
    }, 1050);
  }

  // ---------------------------------------------------------------------------
  // Advanced filters dialog.
  // ---------------------------------------------------------------------------
  function renderAdvanced() {
    const body = $("#tg-advanced-body");
    if (!body) return;
    body.replaceChildren();
    const form = el("form", { class: "tg-advanced-form" });
    const adds = (key, label, options) => {
      const select = el("select", { id: `tg-adv-${key}`, name: key });
      for (const [value, text] of options) select.append(el("option", { value }, text));
      select.value = adv[key];
      select.addEventListener("change", () => { adv[key] = select.value; onAdvancedChanged(); });
      return el("label", { class: "tg-field", for: `tg-adv-${key}` }, el("span", {}, label), select);
    };
    form.append(
      adds("players", "Players", [["any", "Any number"], ["single", "Single player"], ["multi", "2+ players"]]),
      adds("where", "How it opens", [["any", "Anywhere"], ["here", "Runs on TurboGames"], ["online", "Opens the game site"], ["missing", "Needs a new source"]]),
      adds("size", "Download size", [["any", "Any size"], ["quick", "Quick load (under 2 MB)"], ["large", "Large game (2 MB+)"]])
    );
    const platforms = [["any", "Any platform"], ["arcade", "Arcade"], ["flash", "Flash"], ["html5", "HTML5"], ["nes", "NES"], ["snes", "SNES"], ["gba", "Game Boy Advance"], ["nds", "Nintendo DS"], ["n64", "Nintendo 64"], ["psx", "PlayStation"], ["sega", "Sega"], ["atari", "Atari 2600"], ["dos", "DOS"]];
    form.append(adds("platform", "Platform or format", platforms));
    const note = el("p", { class: "tg-adv-note" }, "Filters combine with the tabs, search and genre buttons. They also update the page link, so you can share the filtered view.");
    const reset = el("button", { type: "button", class: "secondary-action tg-compact-action", onclick: () => { resetFilters(); onAdvancedChanged(); renderAdvanced(); } }, "Reset filters");
    const done = el("button", { type: "button", class: "primary-action tg-compact-action", onclick: () => $("#tg-advanced-dialog").close() }, "Show results");
    form.append(note, el("div", { class: "tg-advanced-actions" }, reset, done));
    body.append(form);
  }

  // ---------------------------------------------------------------------------
  // Themes dialog.
  // ---------------------------------------------------------------------------
  function segment(label, name, options, current, onChange) {
    const group = el("div", { class: "tg-segment", role: "group", "aria-label": label });
    for (const [value, text] of options) {
      group.append(el("button", { type: "button", class: "tg-segment-button", "aria-pressed": String(current === value), onclick: () => onChange(value) }, text));
    }
    return el("div", { class: "tg-pref-row" }, el("span", { class: "tg-pref-label" }, label), group);
  }
  function renderTheme() {
    const body = $("#tg-theme-body");
    if (!body) return;
    body.replaceChildren();
    const swatches = el("div", { class: "tg-theme-grid", role: "group", "aria-label": "Color themes" });
    for (const theme of THEMES) {
      const active = prefs.theme === theme.id;
      const dots = el("span", { class: "tg-theme-dots", "aria-hidden": "true" }, theme.colors.map(color => el("span", { style: { background: color } })));
      swatches.append(el("button", { type: "button", class: `tg-theme-card${active ? " is-active" : ""}`, "aria-pressed": String(active), onclick: () => {
        prefs.theme = theme.id;
        savePrefs();
        applyTheme(true);
        renderTheme();
        toast(`${theme.name} theme applied.`, { icon: "🎨" });
      } },
        dots,
        el("strong", {}, theme.name),
        el("span", {}, theme.note),
        active ? el("span", { class: "tg-theme-active" }, "Active") : null));
    }
    body.append(el("p", { class: "tg-section-label" }, "Color theme"), swatches);
    const options = el("div", { class: "tg-pref-list" });
    options.append(
      segment("Grid density", "density", [["comfortable", "Comfortable"], ["compact", "Compact"]], prefs.density, value => { prefs.density = value; savePrefs(); applyTheme(true); renderTheme(); }),
      segment("Motion", "motion", [["on", "Smooth"], ["off", "Calm"]], prefs.motion, value => { prefs.motion = value; savePrefs(); applyTheme(true); renderTheme(); }),
      segment("Background glow", "glow", [["on", "On"], ["off", "Off"]], prefs.glow, value => { prefs.glow = value; savePrefs(); applyTheme(true); renderTheme(); })
    );
    body.append(el("p", { class: "tg-section-label" }, "Layout and motion"), options);
    body.append(el("div", { class: "tg-theme-footer" },
      el("button", { type: "button", class: "secondary-action tg-compact-action", onclick: () => { Object.assign(prefs, defaultPrefs, { proxy: prefs.proxy }); savePrefs(); applyTheme(true); renderTheme(); toast("Look reset to Arcade Lime."); } }, "Reset to classic"),
      el("span", { class: "tg-muted-note" }, "Saved on this device.")));
  }

  // ---------------------------------------------------------------------------
  // Stats + achievements dialog.
  // ---------------------------------------------------------------------------
  let resetStatsArmed = false;
  function lastSevenDays() {
    const days = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      days.push({ key: dayKey(date), label: ["S", "M", "T", "W", "T", "F", "S"][date.getDay()], ms: stats.days[dayKey(date)] || 0 });
    }
    return days;
  }
  function refreshStatUI() {
    updatePlusBadges();
    if (dialogIsOpen("tg-stats-dialog")) renderStats();
    if (dialogIsOpen("tg-hub-dialog")) renderHub();
  }
  function renderStats() {
    const body = $("#tg-stats-body");
    if (!body) return;
    const s = summary();
    const unlockedCount = ACHIEVEMENTS.filter(achievement => stats.unlocked[achievement.id]).length;
    body.replaceChildren();
    const cards = el("div", { class: "tg-stat-grid" },
      el("div", { class: "tg-stat-card tg-stat-accent" }, el("span", { class: "tg-stat-label" }, "Total playtime"), el("strong", {}, formatDuration(s.totalMs)), el("span", { class: "tg-stat-note" }, s.totalMs ? "Time counted while a game is open" : "Open a game to start tracking")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Titles played"), el("strong", {}, s.unique.toLocaleString()), el("span", { class: "tg-stat-note" }, `${s.plays.toLocaleString()} ${s.plays === 1 ? "session" : "sessions"} opened`)),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Day streak"), el("strong", {}, `${s.streak} ${s.streak === 1 ? "day" : "days"}`), el("span", { class: "tg-stat-note" }, stats.streak.last ? `Last played ${stats.streak.last}` : "Play today to start a streak")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Achievements"), el("strong", {}, `${unlockedCount} / ${ACHIEVEMENTS.length}`), el("span", { class: "tg-stat-note" }, `${s.favorites} saved · ${s.playlists} ${s.playlists === 1 ? "collection" : "collections"}`)));
    body.append(cards);

    const days = lastSevenDays();
    const max = Math.max(60000, ...days.map(day => day.ms));
    const chart = el("div", { class: "tg-week-chart", role: "img", "aria-label": `Playtime over the last 7 days: ${days.map(day => `${day.label} ${formatDuration(day.ms)}`).join(", ")}` });
    for (const day of days) {
      chart.append(el("div", { class: "tg-week-col", title: `${day.key}: ${formatDuration(day.ms)}` },
        el("span", { class: "tg-week-bar-wrap" }, el("span", { class: "tg-week-bar", style: { height: `${Math.max(4, Math.round((day.ms / max) * 100))}%` } })),
        el("span", { class: "tg-week-label" }, day.label)));
    }
    body.append(el("section", { class: "tg-stats-section" }, el("h3", {}, "Last 7 days"), chart));

    const top = Object.entries(stats.games).sort((a, b) => (b[1].ms - a[1].ms) || (b[1].plays - a[1].plays)).slice(0, 6);
    if (top.length) {
      const list = el("div", { class: "tg-top-games" });
      for (const [id, game] of top) {
        const item = itemsById.get(id);
        if (!item) continue;
        list.append(el("div", { class: "tg-top-game" },
          el("button", { type: "button", class: "tg-col-game-launch", onclick: () => { $("#tg-stats-dialog").close(); T.openItem(item); } },
            coverImage(item, 56), el("span", { class: "tg-col-game-copy" }, el("strong", {}, item.title), el("span", {}, `${formatDuration(game.ms)} · ${game.plays} ${game.plays === 1 ? "session" : "sessions"}`))),
          el("button", { type: "button", class: "tg-small-ghost", onclick: () => { $("#tg-stats-dialog").close(); T.openItem(item); } }, "Play")));
      }
      body.append(el("section", { class: "tg-stats-section" }, el("h3", {}, "Most played"), list));
    }

    const grid = el("div", { class: "tg-achievement-grid" });
    for (const achievement of ACHIEVEMENTS) {
      const unlockedAt = stats.unlocked[achievement.id];
      let value = 0;
      try { value = achievement.progress(s) || 0; } catch { value = 0; }
      const percent = Math.min(100, Math.round((value / achievement.goal) * 100));
      grid.append(el("article", { class: `tg-achievement${unlockedAt ? " is-unlocked" : ""}` },
        el("span", { class: "tg-achievement-icon", "aria-hidden": "true" }, achievement.icon),
        el("div", { class: "tg-achievement-copy" },
          el("strong", {}, achievement.name),
          el("span", {}, achievement.desc),
          el("div", { class: "tg-achievement-progress", role: "progressbar", "aria-label": `${achievement.name} progress`, "aria-valuemin": "0", "aria-valuemax": String(achievement.goal), "aria-valuenow": String(Math.min(value, achievement.goal)) },
            el("span", { style: { width: `${percent}%` } })),
          el("span", { class: "tg-achievement-meta" }, unlockedAt ? `Unlocked ${new Date(unlockedAt).toLocaleDateString()}` : `${Math.min(value, achievement.goal)} / ${achievement.goal}`))));
    }
    body.append(el("section", { class: "tg-stats-section" }, el("h3", {}, `Achievements · ${unlockedCount} of ${ACHIEVEMENTS.length}`), grid));

    const resetButton = el("button", { type: "button", class: `tg-small-ghost tg-danger${resetStatsArmed ? " is-armed" : ""}` }, resetStatsArmed ? "Click again to erase stats" : "Reset stats & achievements");
    resetButton.addEventListener("click", () => {
      if (!resetStatsArmed) { resetStatsArmed = true; renderStats(); return; }
      const unlocked = stats.unlocked;
      stats = emptyStats();
      stats.games = {};
      stats.days = {};
      stats.unlocked = {};
      stats.sessions = [];
      stats.streak = { last: "", count: 0 };
      stats.flags = {};
      void unlocked;
      saveStats();
      resetStatsArmed = false;
      session = null;
      updatePlusBadges();
      renderStats();
      renderShelves();
      toast("Playtime statistics reset. Saved games and collections are unchanged.");
    });
    body.append(el("div", { class: "tg-stats-footer" }, resetButton, el("span", { class: "tg-muted-note" }, "Stats, saved games and collections stay in this browser.")));
  }

  // ---------------------------------------------------------------------------
  // Proxy client + dialog.
  // ---------------------------------------------------------------------------
  const proxyCatalog = window.TurboProxyDestinations;
  const proxyByHost = proxyCatalog?.byHost instanceof Map ? proxyCatalog.byHost : new Map();
  const proxyList = proxyCatalog?.destinations || [];
  const gateway = { checked: false, ok: false, at: 0, list: proxyList };
  let proxyProbes = null;
  let proxyError = "";

  function approvedDestination(raw) {
    let url;
    try { url = new URL(raw); } catch { return null; }
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return proxyByHost.get(url.hostname.toLowerCase()) || null;
  }
  async function checkGateway(force = false) {
    if (gateway.checked && !force && Date.now() - gateway.at < 5 * 60 * 1000) return gateway;
    try {
      const response = await fetch("/api/proxy?list=1", { headers: { Accept: "application/json" }, cache: force ? "no-store" : "default" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data?.service !== "TurboGames Proxy Gateway" || !Array.isArray(data.destinations)) throw new Error("Unexpected reply");
      gateway.checked = true; gateway.ok = true; gateway.at = Date.now(); gateway.list = data.destinations; gateway.error = "";
    } catch {
      gateway.checked = true; gateway.ok = false; gateway.at = Date.now(); gateway.error = "Gateway not reachable";
    }
    return gateway;
  }
  function attrValue(value) {
    return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  const proxiedAttr = raw => {
    const encoded = encodeURIComponent(raw).replace(/['()!*~]/g, char => "%" + char.charCodeAt(0).toString(16).toUpperCase());
    return `${location.origin}/api/proxy?url=${encoded}`;
  };
  const PROXY_FALLBACK_SCRIPT = `<script>(function(){document.addEventListener("error",function(event){var node=event.target;if(!node||!node.getAttribute||!node.hasAttribute("data-turbo-direct"))return;var direct=node.getAttribute("data-turbo-direct");node.removeAttribute("data-turbo-direct");if(!direct)return;try{if(node.tagName==="LINK"){node.href=direct;}else{node.src=direct;}}catch(error){}},true);})();</script>`;
  function rewriteHtml(html) {
    if (!prefs.proxy || !gateway.ok || typeof html !== "string" || !html) return html;
    let changed = false;
    const attributePattern = /<(script|link|img|source|audio|video)\b([^>]*?)\s(src|href)\s*=\s*(["'])(https:\/\/[^"'\s>]+)\4([^>]*)>/gi;
    let output = html.replace(attributePattern, (match, tag, before, attr, quote, url, after) => {
      if (/\bdata-turbo-proxy\b/i.test(match)) return match;
      if (!approvedDestination(url)) return match;
      changed = true;
      const direct = attrValue(url);
      const target = attrValue(proxiedAttr(url));
      return `<${tag} data-turbo-proxy data-turbo-direct="${direct}"${before} ${attr}=${quote}${target}${quote}${after}>`;
    });
    if (!changed) return html;
    const marker = output.indexOf("__TURBOGAMES_CONFIG__");
    const styleFallback = (text) => {
      const doctype = text.match(/^\uFEFF?\s*<!doctype[^>]*>/i);
      if (doctype) return text.slice(0, doctype[0].length) + PROXY_FALLBACK_SCRIPT + text.slice(doctype[0].length);
      const head = text.search(/<head\b[^>]*>/i);
      if (head !== -1) {
        const end = text.indexOf(">", head);
        return text.slice(0, end + 1) + PROXY_FALLBACK_SCRIPT + text.slice(end + 1);
      }
      return PROXY_FALLBACK_SCRIPT + text;
    };
    if (marker !== -1) {
      const close = output.indexOf("</script>", marker);
      if (close !== -1) return output.slice(0, close + 9) + PROXY_FALLBACK_SCRIPT + output.slice(close + 9);
    }
    return styleFallback(output);
  }
  window.TurboProxy = Object.freeze({
    rewriteHtml,
    isApprovedUrl: url => Boolean(approvedDestination(url)),
    status: () => ({ checked: gateway.checked, ok: gateway.ok }),
    destinations: proxyList
  });
  function proxyStorageKey() { return "plus:proxy-probes"; }
  function readCachedProbes() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(proxyStorageKey()) || "null");
      if (raw && raw.at && Date.now() - raw.at < 10 * 60 * 1000 && Array.isArray(raw.results)) return raw.results;
    } catch { /* storage can be blocked */ }
    return null;
  }
  function cacheProbes(results) {
    try { sessionStorage.setItem(proxyStorageKey(), JSON.stringify({ at: Date.now(), results })); } catch { /* ignore */ }
  }
  async function directProbe(destination) {
    if (!destination.probe) return { id: destination.id, ok: null, status: 0, ms: 0, note: "No test file" };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const started = performance.now();
    try {
      await fetch(destination.probe, { method: "HEAD", mode: "no-cors", cache: "no-store", signal: controller.signal });
      return { id: destination.id, ok: true, status: 0, ms: Math.round(performance.now() - started), note: "Direct check" };
    } catch (error) {
      return { id: destination.id, ok: false, status: 0, ms: Math.round(performance.now() - started), note: error.name === "AbortError" ? "Timeout" : "Blocked or offline" };
    } finally { clearTimeout(timer); }
  }
  async function runProbes() {
    const state = await checkGateway();
    if (state.ok) {
      try {
        const response = await fetch("/api/proxy?check=all", { cache: "no-store" });
        if (response.ok) {
          const data = await response.json();
          if (Array.isArray(data.results)) { proxyProbes = data.results; cacheProbes(proxyProbes); return proxyProbes; }
        }
      } catch { /* fall through to direct checks */ }
    }
    proxyProbes = await Promise.all(proxyList.map(destination => directProbe(destination)));
    cacheProbes(proxyProbes);
    return proxyProbes;
  }
  async function testSingleDestination(id) {
    const destination = proxyList.find(entry => entry.id === id);
    if (!destination) return null;
    const state = await checkGateway();
    let result;
    if (state.ok) {
      try {
        const response = await fetch(`/api/proxy?check=${encodeURIComponent(id)}`, { cache: "no-store" });
        if (response.ok) { const data = await response.json(); result = data.result; }
      } catch { /* fall back below */ }
    }
    if (!result) result = await directProbe(destination);
    if (!result.note && !state.ok) result = { ...result, note: "Direct check" };
    proxyProbes = (proxyProbes || []).filter(entry => entry.id !== id).concat(result);
    cacheProbes(proxyProbes);
    return result;
  }
  function probeRow(destination, result, busy = false) {
    const status = busy ? "checking" : !result ? "unknown" : result.ok === null ? "unknown" : result.ok ? "online" : "offline";
    const statusText = busy ? "Checking…" : status === "online" ? `Online${result.ms ? ` · ${result.ms} ms` : ""}` : status === "offline" ? (result.note || "Offline") : status === "unknown" ? (result?.note || "Not tested") : "Not tested";
    return el("div", { class: "tg-proxy-row", dataset: { destination: destination.id } },
      el("div", { class: "tg-proxy-row-main" },
        el("strong", {}, destination.name),
        el("span", { class: "tg-proxy-host" }, destination.host),
        el("span", { class: "tg-proxy-purpose" }, destination.purpose)),
      el("span", { class: `tg-status-pill is-${status}` }, el("span", { class: "tg-status-dot", "aria-hidden": "true" }), statusText),
      el("button", { type: "button", class: "tg-small-ghost tg-proxy-test", disabled: busy, dataset: { proxyTest: destination.id }, "aria-label": `Test ${destination.name}` }, "Test"));
  }
  function renderProxies(state = "idle") {
    const body = $("#tg-proxies-body");
    if (!body) return;
    body.replaceChildren();
    const checking = state === "checking" || !gateway.checked;
    const online = gateway.ok;
    const banner = el("section", { class: `tg-proxy-banner${online ? " is-online" : gateway.checked ? " is-offline" : ""}` },
      el("div", { class: "tg-proxy-banner-copy" },
        el("span", { class: "tg-status-pill " + (checking ? "is-checking" : online ? "is-online" : "is-offline") }, el("span", { class: "tg-status-dot", "aria-hidden": "true" }), checking ? "Checking gateway…" : online ? "Gateway online" : "Gateway unavailable")),
      el("p", {}, online
        ? "Approved game files can load through a TurboGames gateway on this site. If the gateway fails, the game restores the original file address automatically."
        : gateway.checked
          ? "This host does not answer the proxy gateway. Games still load directly from their original approved sources, and the checks below fall back to direct tests."
          : "Checking the gateway on this site…"));
    body.append(banner);

    const toggle = el("input", { type: "checkbox", id: "tg-proxy-toggle", checked: prefs.proxy });
    toggle.addEventListener("change", async () => {
      if (toggle.checked) {
        toggle.disabled = true;
        const result = await checkGateway(true);
        toggle.disabled = false;
        if (!result.ok) {
          toggle.checked = false;
          prefs.proxy = false;
          savePrefs();
          toast("The proxy gateway is not available here. Games still load directly.", { tone: "warn" });
          renderProxies();
          return;
        }
        prefs.proxy = true;
        savePrefs();
        toast("Proxy routing is on for approved game files. Direct fallback stays ready.", { icon: "🛡️" });
      } else {
        prefs.proxy = false;
        savePrefs();
        toast("Proxy routing is off. Games load directly from their original sources.");
      }
      renderProxies();
    });
    const toggleRow = el("div", { class: "tg-proxy-toggle-row" },
      el("label", { class: "tg-switch", for: "tg-proxy-toggle" }, toggle, el("span", { class: "tg-switch-track", "aria-hidden": "true" }), el("span", { class: "tg-switch-copy" }, el("strong", {}, "Route approved game files through the proxy"), el("span", {}, "Scripts, styles, images and data from approved hosts. Local games, saves and accounts never use the proxy."))));
    body.append(toggleRow);

    const listHead = el("div", { class: "tg-proxy-list-head" },
      el("h3", {}, "Approved destinations"),
      el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-proxy-test-all", disabled: checking }, checking ? "Testing…" : "Test all"));
    const list = el("div", { class: "tg-proxy-list", id: "tg-proxy-list" });
    for (const destination of proxyList) {
      const result = proxyProbes?.find(entry => entry.id === destination.id);
      list.append(probeRow(destination, result, state === "checking" && !result));
    }
    body.append(el("section", { class: "tg-proxy-section" }, listHead, list));

    const form = el("form", { class: "tg-proxy-check-form" });
    const input = el("input", { type: "url", placeholder: "Paste an approved file URL to check it", "aria-label": "Check an approved URL", autocomplete: "off", spellcheck: false });
    const result = el("p", { class: "tg-proxy-check-result", role: "status", "aria-live": "polite" }, "");
    form.append(el("label", { class: "tg-field" }, el("span", {}, "Check a URL before loading"), input), el("button", { type: "submit", class: "tg-small-primary" }, "Check URL"));
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const raw = input.value.trim();
      if (!raw) { input.focus(); return; }
      const destination = approvedDestination(raw);
      if (!destination) {
        result.className = "tg-proxy-check-result is-bad";
        result.textContent = "Not approved. Only the hosts in the list above can use the proxy.";
        return;
      }
      result.className = "tg-proxy-check-result";
      result.textContent = `Approved host (${destination.name}). Testing through the gateway…`;
      const state = await checkGateway();
      if (!state.ok) {
        result.textContent = `${destination.name} is approved, but the gateway is not reachable on this host. The game will use the direct address instead.`;
        return;
      }
      const started = performance.now();
      try {
        const response = await fetch(`/api/proxy?url=${encodeURIComponent(raw)}`, { method: "HEAD", cache: "no-store" });
        const ms = Math.round(performance.now() - started);
        result.className = `tg-proxy-check-result ${response.ok ? "is-good" : "is-bad"}`;
        result.textContent = response.ok ? `Gateway answered HTTP ${response.status} in ${ms} ms.` : `Gateway answered HTTP ${response.status}. Direct loading will be used if this file fails.`;
      } catch {
        result.className = "tg-proxy-check-result is-bad";
        result.textContent = "The gateway request failed. The game will fall back to the direct address.";
      }
    });
    body.append(el("section", { class: "tg-proxy-section" }, el("h3", {}, "URL checker"), form, result));

    body.append(el("section", { class: "tg-proxy-section tg-proxy-about" },
      el("h3", {}, "Why this stays safe"),
      el("ul", {},
        el("li", {}, "Allowlist only: exact HTTPS hosts used by game engines and libraries. Other addresses are refused with HTTP 403."),
        el("li", {}, "No credentials, cookies or logins pass through the gateway. Requests are GET and HEAD only."),
        el("li", {}, "Redirects are checked against the same list, files have a size limit, and slow origins time out."),
        el("li", {}, "Automatic fallback: if a proxied file fails, the player restores the original address and loads directly."),
        el("li", {}, "Direct loading always works if the gateway is missing or offline."))));

    const testAll = $("#tg-proxy-test-all", body);
    testAll?.addEventListener("click", async () => {
      testAll.disabled = true;
      testAll.textContent = "Testing…";
      proxyProbes = null;
      await refreshProxyStatus();
    });
    $$("[data-proxy-test]", body).forEach(button => button.addEventListener("click", async () => {
      const id = button.dataset.proxyTest;
      if (!proxyList.some(entry => entry.id === id)) return;
      button.disabled = true;
      button.textContent = "…";
      await testSingleDestination(id);
      renderProxies();
    }));
  }
  let proxyRefreshing = false;
  async function refreshProxyStatus() {
    if (proxyRefreshing) return;
    proxyRefreshing = true;
    renderProxies("checking");
    try {
      proxyProbes = readCachedProbes();
      await checkGateway(true);
      if (!proxyProbes) await runProbes();
    } catch { proxyError = "Reliability check failed"; }
    proxyRefreshing = false;
    renderProxies();
  }
  function openProxies() {
    if (!proxyProbes) proxyProbes = readCachedProbes();
    renderProxies(proxyProbes ? "idle" : "checking");
    openSheet($("#tg-proxies-dialog"));
    refreshProxyStatus();
  }

  // ---------------------------------------------------------------------------
  // Hub, backup and shortcuts dialogs.
  // ---------------------------------------------------------------------------
  function updatePlusBadges() {
    const detail = $("#ribbon-collections-detail");
    if (detail) detail.textContent = playlists.length ? `${playlists.length} ${playlists.length === 1 ? "collection" : "collections"} saved` : "Build your own playlists";
    const collectionsButton = $("[data-tg-open='collections']");
    if (collectionsButton) collectionsButton.setAttribute("aria-label", `Open collections, ${playlists.length} saved`);
  }
  function openStats() { renderStats(); openSheet($("#tg-stats-dialog")); }
  function openThemes() { renderTheme(); openSheet($("#tg-theme-dialog")); }
  function openAdvanced() { renderAdvanced(); openSheet($("#tg-advanced-dialog")); }
  function renderHub() {
    const body = $("#tg-hub-body");
    if (!body) return;
    const s = summary();
    const unlocked = ACHIEVEMENTS.filter(achievement => stats.unlocked[achievement.id]).length;
    const theme = THEMES.find(entry => entry.id === prefs.theme) || THEMES[0];
    body.replaceChildren();
    const cards = [
      { icon: "folder", title: "Collections", note: playlists.length ? `${playlists.length} playlist${playlists.length === 1 ? "" : "s"} · ${s.playlistGames} ${s.playlistGames === 1 ? "game" : "games"}` : "Build custom playlists", onClick: () => openCollections() },
      { icon: "dice", title: "Surprise me", note: "Spin up a random game", onClick: () => openRandom("any") },
      { icon: "trophy", title: "Stats & achievements", note: `${unlocked} / ${ACHIEVEMENTS.length} unlocked · ${formatDuration(s.totalMs, true)} played`, onClick: openStats },
      { icon: "palette", title: "Themes & layout", note: `${theme.name} · ${prefs.density === "compact" ? "Compact" : "Comfortable"} grid`, onClick: openThemes },
      { icon: "shield", title: "Proxies", note: prefs.proxy ? "Routing on · fallback ready" : "Safe gateway for game files", onClick: openProxies },
      { icon: "users", title: "Play with friends", note: `${multiplayerPool().length} online and local multiplayer titles`, onClick: () => { $("#tg-hub-dialog").close(); multiFilter = "all"; T.showGenre("multiplayer"); } },
      { icon: "save", title: "Backup & restore", note: "Export or import your library", onClick: openBackup },
      { icon: "key", title: "Keyboard shortcuts", note: "Move around TurboGames faster", onClick: openShortcuts }
    ];
    const grid = el("div", { class: "tg-hub-grid" });
    for (const card of cards) {
      grid.append(el("button", { type: "button", class: "tg-hub-card", onclick: card.onClick },
        el("span", { class: "tg-hub-icon", html: svg(card.icon) }),
        el("span", { class: "tg-hub-copy" }, el("strong", {}, card.title), el("span", {}, card.note)),
        el("span", { class: "tg-hub-arrow", html: svg("arrow") })));
    }
    body.append(grid, el("p", { class: "tg-hub-note" }, "Everything in Turbo Hub stays in this browser. No account is needed."));
  }
  function openHub() { renderHub(); openSheet($("#tg-hub-dialog")); }
  function openShortcuts() {
    const dialog = ensureDialog("tg-shortcuts-dialog", "Shortcuts", "Keyboard shortcuts");
    const body = $("#tg-shortcuts-dialog-body");
    body.replaceChildren();
    const list = el("div", { class: "tg-shortcut-list" });
    for (const [keys, text] of [
      [["/"], "Focus search"], [["Ctrl", "K"], "Open search suggestions"], [["R"], "Random game"], [["C"], "Collections"], [["S"], "Stats and achievements"], [["T"], "Themes and layout"], [["P"], "Proxies"], [["H"], "Turbo Hub"], [["Enter"], "Play the selected game or apply a search"], [["Esc"], "Close the player or an open panel"]
    ]) {
      const keysBox = el("span", { class: "tg-shortcut-keys" });
      keys.forEach((key, index) => { if (index) keysBox.append(" + "); keysBox.append(el("kbd", {}, key)); });
      list.append(el("div", { class: "tg-shortcut-row" }, keysBox, el("span", {}, text)));
    }
    body.append(list, el("p", { class: "tg-muted-note" }, "Shortcuts pause while a game or a dialog is open."));
    openSheet(dialog);
  }
  function readRawLibrary(key) {
    try { const raw = JSON.parse(localStorage.getItem(`turbogames:${key}`) || "[]"); return Array.isArray(raw) ? raw.filter(id => typeof id === "string" && itemsById.has(id)) : []; }
    catch { return []; }
  }
  function openBackup() {
    const dialog = ensureDialog("tg-backup-dialog", "Your data", "Backup & restore");
    const body = $("#tg-backup-dialog-body");
    body.replaceChildren();
    const status = el("p", { class: "tg-backup-status", role: "status", "aria-live": "polite" }, "");
    const exportButton = el("button", { type: "button", class: "primary-action tg-compact-action", onclick: () => {
      const payload = {
        app: "TurboGames", version: 1, exportedAt: new Date().toISOString(),
        favorites: readRawLibrary("favorites"), recent: readRawLibrary("recent"),
        playlists, stats, look: { theme: prefs.theme, density: prefs.density, motion: prefs.motion, glow: prefs.glow }
      };
      try {
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = el("a", { href: url, download: `turbogames-backup-${dayKey()}.json` });
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        status.className = "tg-backup-status is-good";
        status.textContent = "Backup downloaded. Keep the file private: it holds your play history.";
      } catch { status.textContent = "The browser blocked the download. Try a different browser."; }
    } }, "Download backup");
    const fileInput = el("input", { type: "file", accept: "application/json,.json", id: "tg-import-file", class: "tg-file-input" });
    const importButton = el("button", { type: "button", class: "secondary-action tg-compact-action", onclick: () => { if (fileInput.files?.[0]) importBackup(fileInput.files[0], status); else { status.textContent = "Choose a backup file first."; fileInput.click(); } } }, "Import selected file");
    fileInput.addEventListener("change", () => { if (fileInput.files?.[0]) importBackup(fileInput.files[0], status); });
    body.append(
      el("section", { class: "tg-backup-section" },
        el("h3", {}, "Move or protect your library"),
        el("p", {}, "Export your saved games, recent history, collections, stats and look as one JSON file. Import it on another device or browser. Nothing is uploaded."),
        el("div", { class: "tg-backup-actions" }, exportButton)),
      el("section", { class: "tg-backup-section" },
        el("h3", {}, "Restore from a backup"),
        el("p", {}, "Importing merges saved games, collections and achievements. Existing items stay."),
        el("label", { class: "tg-field", for: "tg-import-file" }, el("span", {}, "Backup file"), fileInput),
        el("div", { class: "tg-backup-actions" }, importButton)),
      status);
    openSheet(dialog);
  }
  async function importBackup(file, status) {
    if (file.size > 2 * 1024 * 1024) { status.className = "tg-backup-status is-bad"; status.textContent = "That file is too large to be a TurboGames backup."; return; }
    let data;
    try { data = JSON.parse(await file.text()); }
    catch { status.className = "tg-backup-status is-bad"; status.textContent = "That file is not valid JSON."; return; }
    if (!data || typeof data !== "object" || data.app !== "TurboGames") { status.className = "tg-backup-status is-bad"; status.textContent = "That file is not a TurboGames backup."; return; }
    let changes = 0;
    const favorites = new Set(T.favorites || []);
    const incomingFavorites = Array.isArray(data.favorites) ? data.favorites.filter(id => typeof id === "string" && itemsById.has(id)) : [];
    for (const id of incomingFavorites) { if (!favorites.has(id)) { favorites.add(id); changes += 1; } }
    if (incomingFavorites.length) {
      T.favorites?.add && incomingFavorites.forEach(id => T.favorites.add(id));
      store.set("favorites", [...favorites]);
    }
    const incomingRecent = Array.isArray(data.recent) ? data.recent.filter(id => typeof id === "string" && itemsById.has(id)) : [];
    if (incomingRecent.length) {
      const merged = [...new Set([...readRawLibrary("recent"), ...incomingRecent])].slice(0, 24);
      store.set("recent", merged);
    }
    if (Array.isArray(data.playlists)) {
      for (const entry of data.playlists.slice(0, 40)) {
        if (!entry || typeof entry !== "object" || typeof entry.name !== "string") continue;
        const games = Array.isArray(entry.games) ? entry.games.filter(id => typeof id === "string" && itemsById.has(id)) : [];
        const existing = playlists.find(list => list.id === entry.id || list.name.toLowerCase() === entry.name.trim().toLowerCase());
        if (existing) {
          const before = existing.games.length;
          existing.games = [...new Set([...existing.games, ...games])].slice(0, 300);
          if (existing.games.length !== before) changes += 1;
        } else if (playlists.length < 40) {
          playlists.push({ id: typeof entry.id === "string" && /^[a-z0-9-]{3,60}$/i.test(entry.id) ? entry.id : makeId(), name: entry.name.trim().slice(0, 40) || "Imported collection", games: games.slice(0, 300), createdAt: Date.now(), updatedAt: Date.now() });
          changes += 1;
        }
      }
    }
    if (data.stats && typeof data.stats === "object") {
      for (const [id, game] of Object.entries(data.stats.games || {}).slice(0, 5000)) {
        if (!itemsById.has(id) || !game || typeof game !== "object") continue;
        const target = stats.games[id] || (stats.games[id] = { plays: 0, ms: 0, last: 0, first: 0 });
        const plays = clampInt(game.plays, 0, 1000000);
        const ms = clampInt(game.ms, 0, 1000 * 60 * 60 * 10000);
        if (plays > target.plays) target.plays = plays;
        if (ms > target.ms) target.ms = ms;
        target.first = target.first ? Math.min(target.first, clampInt(game.first, 0, 9e15) || target.first) : clampInt(game.first, 0, 9e15);
        target.last = Math.max(target.last, clampInt(game.last, 0, 9e15));
        changes += 1;
      }
      for (const [day, ms] of Object.entries(data.stats.days || {}).slice(-400)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(day)) stats.days[day] = Math.max(stats.days[day] || 0, clampInt(ms, 0, 86400000));
      }
      for (const id of Object.keys(data.stats.unlocked || {})) {
        if (ACHIEVEMENTS.some(achievement => achievement.id === id) && !stats.unlocked[id]) { stats.unlocked[id] = Date.now(); changes += 1; }
      }
      if (data.stats.streak && typeof data.stats.streak === "object") {
        const count = clampInt(data.stats.streak.count, 0, 100000);
        if (count > stats.streak.count) stats.streak = { last: /^\d{4}-\d{2}-\d{2}$/.test(data.stats.streak.last) ? data.stats.streak.last : stats.streak.last, count };
      }
      if (data.stats.flags && typeof data.stats.flags === "object") {
        stats.flags ||= {};
        if (data.stats.flags.nightOwl === true) stats.flags.nightOwl = true;
        if (data.stats.flags.weekend === true) stats.flags.weekend = true;
      }
    }
    if (data.look && typeof data.look === "object") {
      if (THEMES.some(theme => theme.id === data.look.theme)) prefs.theme = data.look.theme;
      if (["comfortable", "compact"].includes(data.look.density)) prefs.density = data.look.density;
      if (["on", "off"].includes(data.look.motion)) prefs.motion = data.look.motion;
      if (["on", "off"].includes(data.look.glow)) prefs.glow = data.look.glow;
      savePrefs(); applyTheme(true);
    }
    savePlaylists();
    saveStats();
    T.refreshRemoteState?.();
    T.render();
    renderShelves();
    checkAchievements();
    status.className = "tg-backup-status is-good";
    status.textContent = changes ? `Backup imported. ${changes} ${changes === 1 ? "item" : "items"} added or updated.` : "Backup read. Your library already has everything in it.";
  }

  // ---------------------------------------------------------------------------
  // Keyboard shortcuts and global events.
  // ---------------------------------------------------------------------------
  function openTarget(target) {
    if (target === "collections") openCollections();
    else if (target === "stats") openStats();
    else if (target === "themes") openThemes();
    else if (target === "proxies") openProxies();
    else if (target === "backup") openBackup();
    else if (target === "shortcuts") openShortcuts();
    else if (target === "random") openRandom("any");
    else if (target === "hub") openHub();
    else if (target === "advanced") openAdvanced();
  }
  function wireEvents() {
    $("#tg-hub-button")?.addEventListener("click", openHub);
    $$("[data-tg-open]").forEach(button => button.addEventListener("click", () => openTarget(button.dataset.tgOpen)));
    $("#hero-random")?.addEventListener("click", () => openRandom("any"));
    $("#ribbon-random")?.addEventListener("click", () => openRandom("any"));
    $("#tg-random-button")?.addEventListener("click", () => openRandom("any"));
    $("#hero-stats")?.addEventListener("click", openStats);
    $("#hero-theme")?.addEventListener("click", openThemes);
    $("#ribbon-collections")?.addEventListener("click", () => openCollections());
    $("#ribbon-proxies")?.addEventListener("click", openProxies);
    $("#tg-open-advanced")?.addEventListener("click", openAdvanced);
    $("#collect-active-game")?.addEventListener("click", () => {
      const item = T.getActiveItem?.();
      if (item) pickCollection(item);
    });
    $("#share-collect")?.addEventListener("click", () => {
      const item = T.getActiveItem?.();
      if (item) pickCollection(item);
    });
    window.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.isComposing) return;
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k" && !T.isGameOpen()) {
        event.preventDefault();
        event.stopPropagation();
        searchInput?.focus({ preventScroll: true });
        refreshSuggestions();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || typing) return;
      if (T.isGameOpen() || document.querySelector("dialog.tg-sheet[open]")) return;
      const key = event.key.toLowerCase();
      const map = { r: "random", c: "collections", s: "stats", t: "themes", p: "proxies", h: "hub", "?": "shortcuts" };
      if (map[key]) {
        event.preventDefault();
        openTarget(map[key]);
      }
    });
    document.addEventListener("click", event => {
      if (!suggestionBox || suggestionBox.hidden) return;
      if (!searchBox?.contains(event.target)) hideSuggestions();
    });
  }

  // ---------------------------------------------------------------------------
  // app.js hooks.
  // ---------------------------------------------------------------------------
  window.TurboPlus = Object.freeze({
    accepts,
    sortMatches,
    activeFilters,
    clearFilter,
    activeCount,
    readParams,
    writeParams,
    resetFilters,
    pickCollection
  });

  // ---------------------------------------------------------------------------
  // Boot.
  // ---------------------------------------------------------------------------
  applyTheme(false);
  wireEvents();
  wireSearch();

  // Re-apply advanced filters that app.js could not read before this file ran.
  (function restoreAdvancedFromUrl() {
    let params = new URLSearchParams(location.search);
    const keys = Object.keys(advDefaults);
    if (!keys.some(key => params.has(key)) && window.__tgInitialSearch) {
      const initial = new URLSearchParams(window.__tgInitialSearch);
      if (keys.some(key => initial.has(key))) {
        const merged = new URLSearchParams(params);
        for (const key of keys) if (initial.has(key) && !params.has(key)) merged.set(key, initial.get(key));
        params = merged;
      }
    }
    readParams(params);
    if (activeCount()) {
      window.TurboAppHooks?.writeFilters?.();
      T.render();
    }
  })();

  if (T.getActiveItem && T.isGameOpen()) {
    const active = T.getActiveItem();
    if (active) {
      beginPlay(active);
      if ($("#player-loading")?.hidden) markSessionReady(active);
    }
  }

  // Track storage changes from other tabs for our own data.
  window.addEventListener("storage", event => {
    if (event.storageArea !== localStorage) return;
    if (event.key === null || event.key === "turbogames:plus:playlists") {
      playlists = loadPlaylists();
      updatePlusBadges();
      renderShelves();
      if (dialogIsOpen("tg-collections-dialog")) renderCollections();
      if (dialogIsOpen("tg-collection-picker-dialog")) renderPicker();
    }
    if (event.key === null || event.key === "turbogames:plus:stats") {
      stats = loadStats();
      refreshStatUI();
      renderShelves();
    }
    if (event.key === null || event.key === "turbogames:theme") {
      Object.assign(prefs, loadPrefs());
      applyTheme(false);
      if (dialogIsOpen("tg-theme-dialog")) renderTheme();
    }
  });

  window.addEventListener("turbo:open", event => {
    if (event.detail?.item) { beginPlay(event.detail.item); hideSuggestions(); }
  });
  window.addEventListener("turbo:ready", event => {
    if (event.detail?.item) markSessionReady(event.detail.item);
  });
  window.addEventListener("turbo:close", () => { finishSession(); });
  window.addEventListener("turbo:library", () => {
    checkAchievements();
    renderShelves();
    if (dialogIsOpen("tg-stats-dialog")) renderStats();
    if (dialogIsOpen("tg-collection-picker-dialog")) renderPicker();
  });
  window.addEventListener("turbo:render", () => {
    updatePlusBadges();
    scheduleShelves();
  });
  window.addEventListener("pagehide", () => { finishSession(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") visibleTime();
    else if (session) session.last = Date.now();
  });

  // Existing tabs can change Saved/Recent from another tab without a custom event.
  window.addEventListener("storage", event => {
    if (event.key === "turbogames:favorites" || event.key === "turbogames:recent" || event.key === null) {
      updatePlusBadges();
      scheduleShelves();
    }
  });

  // Defer shelf work until the container is near the viewport or the page is idle.
  function startShelves() {
    if (!shelvesRoot) return;
    if (typeof IntersectionObserver === "function") {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); scheduleShelves(); }
      }, { rootMargin: "420px 0px" });
      observer.observe(shelvesRoot);
      setTimeout(() => { observer.disconnect(); scheduleShelves(); }, 2500);
    } else setTimeout(scheduleShelves, 400);
  }

  const idle = callback => (window.requestIdleCallback ? window.requestIdleCallback(callback, { timeout: 1800 }) : setTimeout(callback, 350));
  idle(startShelves);
  idle(() => { updatePlusBadges(); checkAchievements(); });

  // Proxy gateway: only contact it when routing was enabled before, or on demand.
  if (prefs.proxy) idle(() => { checkGateway().catch(() => {}); });

  // Direct links to panels and shared collections.
  (function openFromUrl() {
    const params = new URLSearchParams(location.search);
    const panel = params.get("panel");
    if (panel && ["collections", "stats", "themes", "proxies", "backup", "shortcuts", "hub", "random", "advanced"].includes(panel)) {
      setTimeout(() => openTarget(panel), 60);
    } else if (params.get("list")) {
      setTimeout(() => openCollections("shared-preview"), 80);
    }
  })();
})();
