(function startTurboPlus() {
  "use strict";

  const T = window.TurboApp;
  if (!T || !Array.isArray(T.items) || !window.TurboGameCategories) return;
  const P = window.TurboPassportCore;
  const S = window.TurboSaveCore;
  const PF = window.TurboPerformanceCore;
  if (!P || !S || !PF) { console.warn("TurboGames Plus needs passport-core.js, save-core.js and performance-core.js."); return; }
  const O = window.TurboOfflineCore || null;
  const { items, byId, genresById, genreNames, categoryNames, normalize } = T;
  const itemsById = byId instanceof Map ? byId : new Map(items.map(item => [item.id, item]));
  const root = document.documentElement;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const TP = window.TurboProfiles || null;
  const profileKey = logical => TP && typeof TP.key === "function" ? TP.key(logical) : "turbogames:" + String(logical).replace(/^turbogames:/, "");
  const deviceKey = logical => "turbogames:" + String(logical).replace(/^turbogames:/, "");
  const saveStorageKey = id => profileKey("save:" + id);
  function makeStore(keyFor) {
    return {
      get(key, fallback) {
        try {
          const raw = localStorage.getItem(keyFor(key));
          return raw === null ? fallback : JSON.parse(raw);
        } catch { return fallback; }
      },
      set(key, value) {
        try { localStorage.setItem(keyFor(key), JSON.stringify(value)); return true; }
        catch { return false; }
      }
    };
  }
  /* Player data uses the active profile namespace. Device settings share one key. */
  const store = makeStore(profileKey);
  const deviceStore = makeStore(deviceKey);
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
    health: "M3 12h4l2.5-7 4.5 14 2.5-7H21",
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
    link: "m10 13 4-4M8.5 15.5l-1 1a4.2 4.2 0 0 1-6-6l4-4a4.2 4.2 0 0 1 6 0M15.5 8.5l1-1a4.2 4.2 0 0 1 6 6l-4 4a4.2 4.2 0 0 1-6 0",
    star: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9Z",
    focus: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M9 9h6v6H9Z",
    info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v5m0-8h.01",
    eyeOff: "M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7a12 12 0 0 1-2.2 3.3M6.2 6.2A12 12 0 0 0 2.5 12c1 2.5 4.5 7 9.5 7 1.4 0 2.7-.3 3.9-.9",
    sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6",
    fullscreen: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
    party: "M5 19l4-11 7 7-11 4ZM14 4l1.2 2.4M18.5 3.5l.4 2.7M21 9l-2.4 1M10.5 3l.8 1.8",
    challenge: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM12 12l7-7m-2-2 2 2-2 2",
    workshop: "M4 4h7v7H4Zm9 0h7v7h-7ZM4 13h7v7H4Zm9 0h7v7h-7Z",
    passport: "M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 4h7M8 11h7M8 15h4M17 17h.01",
    archive: "M4 7h16v13H4ZM3 4h18v4H3Zm6 7h6M10 13h4",
    download: "M12 4v11m-5-5 5 5 5-5M5 20h14",
    upload: "M12 15V4m-5 5 5-5 5 5M5 20h14",
    performance: "M4.2 18a9.5 9.5 0 1 1 15.6 0M12 12l4.4-4.4M7.5 14h.01M12 16h.01M16.5 14h.01M12 3v2",
    eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    gamepad: "M7 8h10a5 5 0 0 1 4.8 6.6l-.8 2.6a2.4 2.4 0 0 1-4.2.9L15 16H9l-1.8 2.1a2.4 2.4 0 0 1-4.2-.9l-.8-2.6A5 5 0 0 1 7 8ZM7 11v3M5.5 12.5h3M16 11.5h.01M18 13.5h.01"
  };
  const svg = (name, cls = "") => `<svg${cls ? ` class="${cls}"` : ""} viewBox="0 0 24 24" aria-hidden="true"><path d="${svgPaths[name] || ""}"/></svg>`;

  // Line icons for avatars and Passport rewards. Stored emoji values stay the same,
  // so existing profiles, backups and saves keep working.
  Object.assign(svgPaths, {
    joystick: "M12 4v7M9 4h6M6 12h12l1.6 4.5a2.2 2.2 0 0 1-3.7 2.2L15 17H9l-.9 1.7a2.2 2.2 0 0 1-3.7-2.2Z",
    alien: "M12 3c-4 0-7 3-7 7 0 3 2 5 4 6l-1 4 4-2 4 2-1-4c2-1 4-3 4-6 0-4-3-7-7-7ZM9.5 10h.01M14.5 10h.01",
    dragon: "M3 17c4 0 6-2 7-6 1 4 3 6 8 6M5 10c2-4 5-5 8-4M18 7l3-2-2 4M9 19l1-3M13 20v-3M17 19l-1-3",
    fox: "m4 6 4 3h8l4-3-1 8-7 6-7-6Zm5 8h.01M15 14h.01M12 17v-2",
    octopus: "M12 4a6 6 0 0 1 6 6v5M12 4a6 6 0 0 0-6 6v5M6 15v4M9 15v5M12 15v5M15 15v5M18 15v4M9.5 10h.01M14.5 10h.01",
    robot: "M7 8h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm5-4v4M9 13h.01M15 13h.01M9 16h6",
    rocket: "M12 3c3 2 5 5 5 9l3 3-4 1-2 4-2-4-2 4-2-4-4-1 3-3c0-4 2-7 5-9ZM12 10h.01M9 19l3 2 3-2",
    bolt: "m13 2-8 12h6l-1 8 8-12h-6Z",
    target: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 4h.01",
    puzzle: "M9 4h3a2 2 0 1 1 4 0h3v5a2 2 0 1 1 0 4v5h-5a2 2 0 1 0-4 0H5v-5a2 2 0 1 0 0-4Z",
    lock: "M6 11h12v9H6ZM8 11V8a4 4 0 0 1 8 0v3M12 14v3",
    tag: "M3 12V4h8l10 10-8 8ZM7 7h.01",
    ticket: "M4 7h16v4a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4Zm9 0v2m0 2v2m0 2v2",
    compass: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm3.5 5.5-2 5-5 2 2-5Z",
    calendar: "M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2",
    flag: "M6 21V4M6 5h11l-2 4 2 4H6",
    medal: "M8 3h8l-2 6h-4ZM12 9a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 2.5.8 1.7 1.8.2-1.3 1.3.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.3 1.8-.2Z",
    sparkle: "M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z",
    flame: "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 1-6 1-9Z",
    moon: "M19 15a8 8 0 1 1-9-11 7 7 0 0 0 9 11Z",
    crown: "m4 8 4 4 4-6 4 6 4-4-2 11H6ZM7 20h10",
    note: "M6 3h9l4 4v14H6ZM15 3v5h4M9 12h7M9 16h5",
    gift: "M4 10h16v11H4ZM3 6h18v4H3ZM12 6v15M12 6C10 3 7 3 7 5s3 1 5 1Zm0 0c2-3 5-3 5-1s-3 1-5 1Z",
    chart: "M5 20V10M11 20V4M17 20v-7M3 20h18",
    bag: "M5 8h14l1 12H4ZM9 8V6a3 3 0 0 1 6 0v2",
    pin: "M9 3h6l-1 6 4 4H6l4-4ZM12 13v8",
    brick: "M3 6h18v12H3ZM3 12h18M9 6v6M15 12v6M7 12v6M17 6v6",
    cap: "M3 10 12 5l9 5-9 5ZM7 12v5c3 2 7 2 10 0v-5M21 10v6",
    box: "M4 8 12 4l8 4v8l-8 4-8-4ZM4 8l8 4 8-4M12 12v8",
    sofa: "M5 11V8a2 2 0 0 1 4 0v3h6V8a2 2 0 0 1 4 0v3a3 3 0 0 1 2 3v5H3v-5a3 3 0 0 1 2-3ZM3 16h18",
    run: "M14 4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM11 8l-2 4 3 2v5M9 12l-3 2M12 14l4 2M9 19l-2 2",
    coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v10M9 8h4a2 2 0 0 1 0 4H9m4 0a2 2 0 0 1 0 4H9",
    wheel: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 12l6-4M12 12l-6-4M12 12l7 3M12 12l-7 3M12 12v7",
    gem: "M6 4h12l3 6-9 11L3 10ZM3 10h18M9 4l3 6 3-6M12 10v11",
    hand: "M8 12V5a1.5 1.5 0 0 1 3 0v6m0-7a1.5 1.5 0 0 1 3 0v7m0-6a1.5 1.5 0 0 1 3 0v7m0-4a1.5 1.5 0 0 1 3 0v6c0 4-3 6-7 6h-1c-3 0-5-2-6-5l-1-4a1.5 1.5 0 0 1 3-1",
    ruler: "m4 16 12-12 4 4L8 20ZM8 12l4 4M11 9l4 4",
    hall: "M3 10 12 4l9 6M5 10v9M9 10v9M15 10v9M19 10v9M3 19h18M4 10h16",
    leaf: "M5 19C5 10 10 5 20 5c0 10-5 15-14 14M5 19c3-5 7-8 11-10",
    wave: "M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0",
    head: "M12 3a7 7 0 0 0-4 12.7V19h6v-3.3A7 7 0 0 0 12 3ZM8 8h8M10 11h.01M14 11h.01",
    image: "M4 5h16v14H4ZM4 16l5-5 4 4 2-2 5 5M9 9h.01"
  });
  const AVATAR_NAMES = { "🕹️": "Joystick", "👾": "Alien", "🎮": "Gamepad", "🐉": "Dragon", "🦊": "Fox", "🐙": "Octopus", "🚀": "Rocket", "⚡": "Bolt", "🌟": "Star", "🎯": "Target", "🧩": "Puzzle", "🤖": "Robot" };
  const AVATAR_ICONS = { "🕹️": "joystick", "👾": "alien", "🎮": "gamepad", "🐉": "dragon", "🦊": "fox", "🐙": "octopus", "🚀": "rocket", "⚡": "bolt", "🌟": "star", "🎯": "target", "🧩": "puzzle", "🤖": "robot" };
  const GLYPH_ICONS = {
    "🎟️": "ticket", "🧭": "compass", "⏱️": "clock", "⌛": "clock", "⏲️": "clock", "📁": "folder", "🗂️": "folder",
    "📅": "calendar", "📆": "calendar", "🗓️": "calendar", "🧩": "puzzle", "🏁": "flag", "🎮": "gamepad", "🕹️": "joystick",
    "🏆": "trophy", "🥇": "medal", "🏅": "medal", "🎖️": "medal", "🧱": "brick", "📥": "download", "🎒": "bag", "🏃": "run",
    "♡": "heart", "💚": "heart", "📌": "pin", "🎨": "palette", "🔥": "flame", "🌙": "moon", "🛋️": "sofa", "⚡": "bolt",
    "📼": "save", "⭐": "star", "🌟": "star", "✨": "sparkle", "📝": "note", "📊": "chart", "📈": "chart", "👑": "crown",
    "🎁": "gift", "🎲": "dice", "👾": "alien", "🚀": "rocket", "🗺️": "map", "🔒": "lock", "🏷️": "tag", "✅": "check",
    "🖼️": "image", "🧠": "head", "💡": "sparkle", "📦": "box", "🏗️": "brick", "🏎️": "flag", "🛣️": "flag", "🚦": "flag",
    "🚂": "save", "🏮": "flame", "💎": "gem", "⛵": "map", "🌊": "wave", "🤝": "users", "💥": "sparkle", "🎉": "party",
    "🎡": "wheel", "🏰": "hall", "📐": "ruler", "🎓": "cap", "🧳": "archive", "✈️": "rocket", "🔄": "refresh", "🪙": "coin",
    "🌱": "leaf", "🖐️": "hand", "🔟": "target", "🛂": "passport", "🏛️": "hall", "🗄️": "archive", "🎯": "target", "⚠️": "info",
    "🗑️": "trash", "✏️": "note", "🔗": "link", "🛡️": "shield", "↺": "refresh", "★": "star", "☆": "star"
  };
  const avatarSvg = emoji => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${svgPaths[AVATAR_ICONS[emoji] || "gamepad"]}"/></svg>`;
  const glyphSvg = value => {
    const name = GLYPH_ICONS[value] || "medal";
    return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${svgPaths[name] || svgPaths.star}"/></svg>`;
  };
  const glyphSpan = (value, cls = "tg-glyph") => el("span", { class: cls, "aria-hidden": "true", html: glyphSvg(value) });

  // ---------------------------------------------------------------------------
  // State: theme, playlists, play statistics.
  // ---------------------------------------------------------------------------
  const THEMES = [
    { id: "lime", name: "Arcade Lime", note: "The classic TurboGames look", colors: ["#0b1018", "#d6ff64", "#a9adff"] },
    { id: "ember", name: "Ember Rush", note: "Warm amber and rose on charcoal", colors: ["#160d11", "#ffb86b", "#ff8fb3"] },
    { id: "ocean", name: "Deep Ocean", note: "Cool cyan and blue on midnight", colors: ["#07131c", "#6ee7f2", "#8ab4ff"] },
    { id: "grape", name: "Neon Grape", note: "Violet and pink on plum", colors: ["#0f0a1c", "#c6a8ff", "#ff9ee0"] },
    { id: "forest", name: "Moss Arcade", note: "Fresh mint and teal on pine", colors: ["#07150f", "#8cf2b0", "#7fe0e6"] },
    { id: "crimson", name: "Crimson Grid", note: "Hot red and ice blue on black", colors: ["#170a0c", "#ff6b6b", "#7dd3fc"] },
    { id: "candy", name: "Candy Cabinet", note: "Bubblegum pink and aqua on navy", colors: ["#0c1024", "#ff8fd8", "#8ef0e0"] },
    { id: "mono", name: "Mono Terminal", note: "High-contrast white on ink", colors: ["#0a0c0e", "#f3f4f6", "#c7d2fe"] }
  ];
  const HOME_SECTIONS = [
    { id: "daily", label: "Daily pick" },
    { id: "continue", label: "Recently played" },
    { id: "favorites", label: "Your favorites" },
    { id: "recommended", label: "Recommended for you" },
    { id: "categories", label: "Browse by category" },
    { id: "recent", label: "Recently added" },
    { id: "updated", label: "Recently repaired games" },
    { id: "friends", label: "Play with friends" },
    { id: "challenges", label: "Daily & weekly challenges" },
    { id: "trending", label: "Trending now" },
    { id: "collections", label: "Your collections" }
  ];
  const HOME_KEYS = HOME_SECTIONS.map(section => section.id);
  const defaultPrefs = {
    theme: "lime", density: "comfortable", motion: "on", glow: "on", proxy: false,
    accent: "", lowPower: false, touch: "auto", homeLayout: "discover", sound: "on",
    sections: [...HOME_KEYS], hiddenSections: []
  };
  function loadPrefs() {
    const raw = deviceStore.get("theme", null);
    const prefs = { ...defaultPrefs };
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      if (THEMES.some(theme => theme.id === raw.theme)) prefs.theme = raw.theme;
      if (["comfortable", "compact"].includes(raw.density)) prefs.density = raw.density;
      if (["on", "off"].includes(raw.motion)) prefs.motion = raw.motion;
      if (["on", "off"].includes(raw.glow)) prefs.glow = raw.glow;
      prefs.proxy = raw.proxy === true;
      if (typeof raw.accent === "string" && /^#[0-9a-f]{6}$/i.test(raw.accent)) prefs.accent = raw.accent.toLowerCase();
      prefs.lowPower = raw.lowPower === true;
      if (["auto", "on", "off"].includes(raw.touch)) prefs.touch = raw.touch;
      if (["on", "off"].includes(raw.sound)) prefs.sound = raw.sound;
      if (["discover", "library"].includes(raw.homeLayout)) prefs.homeLayout = raw.homeLayout;
      if (Array.isArray(raw.sections)) {
        const valid = [...new Set(raw.sections.filter(key => HOME_KEYS.includes(key)))];
        for (const key of HOME_KEYS) if (!valid.includes(key)) valid.push(key);
        prefs.sections = valid;
      }
      if (Array.isArray(raw.hiddenSections)) prefs.hiddenSections = [...new Set(raw.hiddenSections.filter(key => HOME_KEYS.includes(key)))];
    }
    return prefs;
  }
  const prefs = loadPrefs();
  function savePrefs() { deviceStore.set("theme", prefs); }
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
    root.dataset.lowpower = prefs.lowPower ? "on" : "off";
    const libraryFirst = prefs.homeLayout === "library" || new URLSearchParams(location.search).get("home") === "library";
    root.dataset.home = libraryFirst ? "library" : "discover";
    if (document.body) document.body.classList.toggle("is-library-first", libraryFirst);
    if (prefs.accent) root.style.setProperty("--lime", prefs.accent);
    else root.style.removeProperty("--lime");
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) { const bg = getComputedStyle(root).getPropertyValue("--bg").trim(); if (bg) themeColor.setAttribute("content", bg); }
    const theme = THEMES.find(entry => entry.id === prefs.theme) || THEMES[0];
    $('meta[name="theme-color"]')?.setAttribute("content", theme.colors[0]);
    document.body?.classList.toggle("tg-touch-active", touchEnabled());
    window.dispatchEvent(new CustomEvent("turbo:look", { detail: { lowPower: prefs.lowPower } }));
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
    return { games: {}, days: {}, unlocked: {}, sessions: [], streak: { last: "", count: 0 }, flags: {}, activity: {}, challenges: { daily: [], weekly: [] } };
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
    if (raw.activity && typeof raw.activity === "object") {
      for (const [day, entry] of Object.entries(raw.activity).slice(-90)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !entry || typeof entry !== "object") continue;
        const ids = Array.isArray(entry.ids) ? [...new Set(entry.ids.filter(id => typeof id === "string" && itemsById.has(id)))].slice(0, 80) : [];
        stats.activity[day] = { plays: clampInt(entry.plays, 0, 100000), ids };
      }
    }
    if (raw.challenges && typeof raw.challenges === "object") {
      for (const kind of ["daily", "weekly"]) {
        if (Array.isArray(raw.challenges[kind])) stats.challenges[kind] = raw.challenges[kind].filter(key => typeof key === "string" && /^[0-9a-z:_-]{4,40}$/.test(key)).slice(-120);
      }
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

  // Profile, personal ratings, notes and issue reports. Everything is local.
  const AVATARS = ["🕹️", "👾", "🎮", "🐉", "🦊", "🐙", "🚀", "⚡", "🌟", "🎯", "🧩", "🤖"];
  const AVATAR_COLORS = ["#d6ff64", "#a9adff", "#ffb86b", "#6ee7f2", "#ff8fb3", "#8cf2b0"];
  const defaultProfile = { name: "Player One", avatar: "🕹️", color: "#d6ff64" };
  function loadProfile() {
    const raw = store.get("plus:profile", null);
    const profile = { ...defaultProfile };
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      if (typeof raw.name === "string" && raw.name.trim()) profile.name = raw.name.trim().slice(0, 30);
      if (typeof raw.avatar === "string" && AVATARS.includes(raw.avatar)) profile.avatar = raw.avatar;
      if (typeof raw.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color)) profile.color = raw.color.toLowerCase();
    } else {
      const meta = TP?.active?.();
      if (meta) {
        if (meta.name) profile.name = String(meta.name).trim().slice(0, 30) || defaultProfile.name;
        if (AVATARS.includes(meta.avatar)) profile.avatar = meta.avatar;
        if (/^#[0-9a-f]{6}$/i.test(meta.color || "")) profile.color = meta.color.toLowerCase();
      }
    }
    try { TP?.syncActive?.(profile); } catch {}
    return profile;
  }
  let profile = loadProfile();
  let profileSavedNotice = "";
  let profileRenderTimer = 0;
  function saveProfile() { store.set("plus:profile", profile); TP?.syncActive?.(profile); }

  // Arcade Passport: XP, levels, missions, rewards and cosmetics. All local.
  let passportWriteWarned = false;
  let passportState = P.normalizeState(store.get("plus:passport", null));
  function savePassport() {
    const stored = P.normalizeState(store.get("plus:passport", null));
    passportState = P.mergeStates(passportState, stored);
    if (!store.set("plus:passport", passportState) && !passportWriteWarned) {
      passportWriteWarned = true;
      toast("Browser storage is full. Passport progress will last for this tab only.");
    }
  }
  function passportInfo() { return P.levelInfo(P.xpOf(passportState)); }
  function selectedTitle() { const item = P.TITLES.find(entry => entry.id === passportState.selected.title); const info = passportInfo(); return item && P.isUnlocked(item.unlock, info.level, stats.unlocked) ? item : P.TITLES[0]; }
  function profileAvatar(extra = "") {
    const info = passportInfo();
    const frame = P.FRAMES.find(entry => entry.id === passportState.selected.frame);
    const frameId = frame && P.isUnlocked(frame.unlock, info.level, stats.unlocked) ? frame.id : "classic";
    return el("span", { class: `tg-profile-avatar tg-frame-${frameId}${extra ? " " + extra : ""}`, style: { background: profile.color, color: "#0b1018" }, "aria-hidden": "true", html: avatarSvg(profile.avatar) });
  }
  function titleChip(extra = "") { return el("span", { class: `tg-player-title${extra ? " " + extra : ""}` }, selectedTitle().name); }
  function ensurePassportSelection() {
    const info = passportInfo();
    const owned = P.itemsWithOwnership(info.level, stats.unlocked);
    let changed = false;
    for (const kind of ["frame", "accent", "title"]) {
      const item = owned[kind].find(entry => entry.id === passportState.selected[kind]);
      if (!item || !item.owned) { passportState.selected[kind] = P.DEFAULT_SELECTED[kind]; changed = true; }
    }
    if (changed) savePassport();
  }

  function loadRatings() {
    const raw = store.get("plus:ratings", null);
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [id, entry] of Object.entries(raw).slice(0, 500)) {
      if (!itemsById.has(id) || !entry || typeof entry !== "object") continue;
      const stars = clampInt(entry.stars, 0, 5);
      const note = typeof entry.note === "string" ? entry.note.trim().slice(0, 600) : "";
      if (!stars && !note) continue;
      out[id] = { stars, note, updatedAt: clampInt(entry.updatedAt, 0, 9e15) || Date.now() };
    }
    return out;
  }
  let ratings = loadRatings();
  function saveRatings() { store.set("plus:ratings", ratings); }

  function loadReports() {
    const raw = store.get("plus:reports", []);
    if (!Array.isArray(raw)) return [];
    return raw.filter(entry => entry && typeof entry === "object" && itemsById.has(entry.gameId)).slice(0, 50).map(entry => ({
      id: typeof entry.id === "string" ? entry.id.slice(0, 60) : makeId("r"),
      gameId: entry.gameId,
      type: typeof entry.type === "string" ? entry.type.slice(0, 40) : "Other",
      details: typeof entry.details === "string" ? entry.details.slice(0, 1200) : "",
      at: clampInt(entry.at, 0, 9e15) || Date.now(),
      status: entry.status === "copied" ? "copied" : "saved"
    }));
  }
  let reports = loadReports();
  function saveReports() { store.set("plus:reports", reports.slice(0, 50)); }

  function touchEnabled() {
    if (prefs.touch === "on") return true;
    if (prefs.touch === "off") return false;
    return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  }

  // Real, non-fabricated control guidance from catalog metadata and known engines.
  const KNOWN_INFO = {
    "library-source/html5-games/cllummm.html": {
      controls: "Select a language, choose Start and pick a file. Select a level, then Play. Use the direction pad to move.",
      tips: "The three save files stay separate. In landscape, the controls sit beside the game."
    },
    "library-source/html5-games/clkartbros.html": {
      controls: "Choose Quick Play, select a driver and press Ready. Choose a track and press Ready again. Drive with WASD or the arrow keys.",
      tips: "Space uses a power-up. Hold left Shift to look behind you."
    },
    "library-source/html5-games/clebclient.html": {
      controls: "Select Singleplayer, then Continue on the single-thread message. Use WASD to walk, Space to jump and Esc to pause.",
      tips: "Use Save and Quit to Title before closing the player. Worlds stay in this browser profile. Use the world's Backup button to keep a separate copy."
    },
    "library-source/html5-games/clshotout4.html": {
      controls: "Tap each fighter, then an arena. Player 1 uses WASD and Space. Player 2 uses the arrow keys and /.",
      tips: "On phones, rotate to landscape and set touch controls to Auto. Each player gets a direction pad and an action button."
    },
    "library-source/html5-games/clsoccerrandomgood.html": {
      controls: "Tap Play and choose 1P or 2P. Hold your half of the pitch to jump. On a keyboard, use W and the up arrow.",
      tips: "Wait for kickoff before jumping."
    },
    "library-source/html5-games/clzombierush.html": {
      controls: "Choose Solo to start. On a phone, drag the joystick in the lower left to move. Your character fires automatically.",
      tips: "Keep moving to leave space between you and the next wave. Some music is missing from this edition."
    },
    "library-source/html5-games/cltankpixel.html": {
      controls: "Hold your side of the arena to move. On a keyboard, use W and the up arrow.",
      tips: "Rotate your phone to landscape for more room on each side."
    },
    "library-source/html5-games/clslitherio.html": {
      controls: "Choose Play Now to start Snake. Use the steering control shown in the game.",
      tips: "This entry contains a separate Snake game. It does not connect to the official Slither.io servers."
    },
    "library-source/html5-games/clnubbysnumberfactory.html": {
      controls: "Hold the right mouse button to aim. While holding it, click the left button to launch Nubby. On a touch screen, drag to aim and lift to launch.",
      tips: "Tap menu buttons without dragging. The music volume and sound effects volume are saved separately. Some effects are missing from this web edition."
    },
    "library-source/html5-games/clkirbysoftandwet.html": {
      controls: "Use the arrow keys to choose a game. Press Z to select or advance and X to go back. In Fish, press Z to cast.",
      tips: "If the game asks about an update, press X to play the current web edition."
    },
    "library-source/html5-games/cl20smallmazes.html": {
      controls: "Use the arrow keys or WASD to move the blue dot, including on the menu. Guide it to a save slot to start.",
      tips: "Follow the instructions on each maze. In the folding maze, press Space to change the path."
    },
    "library-source/html5-games/clGeometryDashWave.html": {
      controls: "Hold Space or press and hold the screen to climb. Release to dive. Short taps help in narrow gaps.",
      tips: "Level progress and your editor creations are saved to this browser profile. Browsing community levels needs an internet connection."
    },
    "library-source/html5-games/clblockblast.html": {
      controls: "Drag a piece from the tray onto an empty space and release it to place it.",
      tips: "Fill a row or column to clear it. Your board and score return when you reopen the game in this profile."
    },
    "library-source/html5-games/clcreaturecardidle.html": {
      controls: "Select a creature card and tap an empty space to place it. Tap the shop to buy another pack.",
      tips: "Keep the income display in view to see how a placement changes your earnings."
    },
    "library-source/html5-games/clwebecomewhatwebehold.html": {
      controls: "Move the viewfinder and click to take a photo. On a phone, drag to frame your shot and lift your finger to take it.",
      tips: "Turn your phone sideways to make the picture larger."
    },
    "library-source/html5-games/clkanyezone.html": {
      controls: "Use Left and Right to circle the zone, Space to warp and Enter for a new game. On a phone, use the buttons below the board.",
      tips: "Warp moves you to the other side of the circle."
    },
    "library-source/html5-games/clleafblower.html": {
      controls: "Sweep the pointer across the field to push leaves off the edges. Close the rewards panel to get back to the field.",
      tips: "Open Options and choose Save before you close the game. Your progress and the game's backup stay in this profile."
    },
    "library-source/html5-games/clclassof09.html": { controls: "Mouse or touch to choose dialogue options. Click the game once to focus keyboard input.", tips: "Progress saves inside the game while it stays open. Use fullscreen for the best view." },
    "library-source/html5-games/clcoldfront.html": { controls: "Arrow keys or WASD to move, Z or Enter to confirm or interact, X or Esc to open the menu. Click the game first to focus input.", tips: "Use the game's own save command so progress is written to this browser." },
    "library-source/html5-games/cldeadplate.html": { controls: "Arrow keys to move, Z or Enter to confirm or interact, X to cancel or open the menu.", tips: "Click inside the game first so keyboard input reaches the story." },
    "library-source/html5-games/cljellymario.html": { controls: "Arrow keys or WASD to move and jump, Space to jump. On a phone, use the touch controls.", tips: "Mario stretches and wobbles; short hops help on narrow platforms." },
    "library-source/html5-games/clminicrossword.html": { controls: "Click a square or clue, then type letters with the keyboard. Arrow keys move between squares, Space changes direction.", tips: "Use Backspace to clear a square." },
    "library-source/html5-games/clminiflips.html": { controls: "Click to start, pick stage 1, then press C, W, Up arrow or Space, or left click, to jump. The hero runs by itself.", tips: "On a phone, tap the game to jump. Click or tap once so your input reaches the game." },
    "library-source/html5-games/clmonstertracks.html": { controls: "Arrow keys or WASD drive the monster truck. Space or Enter activates menu buttons; click to pause.", tips: "Release the throttle before sharp turns." },
    "library-source/html5-games/clmotox3m2.html": { controls: "Right arrow or D accelerates, Left arrow or A brakes, Up arrow or W leans forward, Down arrow or S leans back.", tips: "Use Up and Down in the air to balance the bike before landing." },
    "library-source/html5-games/clstickmanhook.html": { controls: "Click PLAY, then click or tap to throw the hook. Hold to keep the line, or click again to release and swing.", tips: "Time each hook to keep your speed and clear the gaps." },
    "library-source/html5-games/cloddbotout.html": { controls: "Arrow keys move Odd Bot; Z or Space interacts. R restarts a level, and the on-screen arrows work with mouse or touch.", tips: "Each screen is a small physics puzzle. Look for switches and movable blocks." },
    "library-source/html5-games/clsaihatestation.html": { controls: "Arrow keys or WASD move, Z or Enter confirms, X opens the menu. Mouse or touch works on the title and save screens.", tips: "Pick your language and text speed at the first screen; saves are stored in your browser." },
    "library-source/html5-games/clhumanexpenditureprogram.html": { controls: "Click or tap the on-screen prompts. Keyboard shortcuts are shown by the game when a scene is active.", tips: "If the 3D view does not appear, reload or try fullscreen on a device with WebGL enabled." },
    "library-source/html5-games/clangrybirdsonline.html": { controls: "Drag back from the slingshot and release to launch a bird. Click the numbered level buttons to choose a stage.", tips: "The game is a restored Flash build; click once inside the player so mouse input reaches it." },
    "library-source/html5-games/cldogeminer.html": { controls: "Click START PLAYING and the tutorial buttons. Click Doge to mine coins, then use the Store and Upgrades tabs to grow your income.", tips: "Buy helpers and upgrades as soon as you can afford them. Your progress saves in this browser." }
  };
  function infoFor(item) {
    const known = KNOWN_INFO[item.source] || {};
    const genres = genresById.get(item.id) || [];
    let controls = known.controls || item.controls || "";
    let tips = known.tips || "";
    if (!controls) {
      if (item.category === "flash") controls = "Click the game once to focus it, then use the mouse and keyboard controls shown in the game. Many Flash titles use arrow keys or WASD to move and Space to act.";
      else if (item.category === "emulator") controls = "Use the on-screen gamepad, a connected controller, or the keyboard mapping shown in the player. Click inside the game to focus input; use the menu button for saves and fullscreen.";
      else if (genres.includes("racing")) controls = "Use arrow keys or WASD to steer and accelerate; on touch screens use the on-screen controls. Click the game first to focus input.";
      else if (genres.includes("puzzle")) controls = "Use the mouse or touch to select and place pieces. Many puzzle games also accept arrow keys and Space or Enter.";
      else if (genres.includes("multiplayer")) controls = "Player one uses the keyboard or touch controls; player two and online modes follow the instructions shown inside the game.";
      else controls = "Use the mouse, touch, or keyboard controls shown inside the game. Click the game once to focus keyboard input.";
    }
    if (!tips) tips = "If the game does not respond, click inside the game window, press the Restart button, or try fullscreen. Saves stay in this browser.";
    return { controls, tips };
  }
  function gameDescription(item) {
    if (typeof item.description === "string" && item.description.trim()) return item.description.trim();
    const genre = (genresById.get(item.id) || [])[0];
    const genreLabel = genre ? genreNames.get(genre) : (categoryNames[item.category] || item.category);
    const tags = (item.tags || []).filter(tag => !["flash", "html5-games", "games", "emulator", "emulated"].includes(tag)).slice(0, 4);
    const blurbs = {
      action: "Stay quick, dodge hazards and push for a higher score each run.",
      shooter: "Aim carefully, manage your ammo and clear each wave before it closes in.",
      racing: "Learn the track, find clean racing lines and beat your best time.",
      sports: "Time your moves and score points in short, replayable matches.",
      puzzle: "Think ahead, spot patterns and solve each stage at your own pace.",
      strategy: "Plan your moves, manage your resources and outsmart the opposition.",
      horror: "Explore carefully, watch for clues and keep your nerve in the dark.",
      multiplayer: "Play locally with friends, or join an online match where the game supports it.",
      arcade: "Easy to pick up, hard to master, with a score to chase each run."
    };
    const blurb = blurbs[genre] || "Jump in, learn the controls as you go and try to beat your best result.";
    const cleanGenre = String(genreLabel || "").toLowerCase().replace(/\s*games?$/, "").trim();
    return `Play ${item.title}, a free ${cleanGenre ? `${cleanGenre} game` : "browser game"} online on TurboGames. ${blurb}${tags.length ? ` Themes: ${tags.join(", ")}.` : ""}`;
  }

  // Daily and weekly challenges computed from real play activity.
  function activityForDay(day) {
    return stats.activity?.[day] || { plays: 0, ids: [] };
  }
  function weekKey(date = new Date()) {
    const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = (copy.getDay() + 6) % 7;
    copy.setDate(copy.getDate() - day);
    return dayKey(copy);
  }
  function weekDays() {
    const start = new Date();
    const offset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - offset);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      return dayKey(date);
    });
  }
  function dailyChallenge() {
    const today = dayKey();
    const activity = activityForDay(today);
    const minutes = Math.floor((stats.days[today] || 0) / 60000);
    const firstToday = activity.ids.filter(id => dayKey(new Date(stats.games[id]?.first || 0)) === today).length;
    const categories = new Set(activity.ids.map(id => itemsById.get(id)?.category).filter(Boolean)).size;
    const options = [
      { id: "daily-plays", title: "Warm up", desc: "Play 2 games today", icon: "🎮", goal: 2, value: Math.min(activity.plays, 2), unit: "games" },
      { id: "daily-new", title: "Try something new", desc: "Start 1 game for the first time today", icon: "✨", goal: 1, value: Math.min(firstToday, 1), unit: "new game" },
      { id: "daily-minutes", title: "Steady session", desc: "Play for 10 minutes today", icon: "⏱️", goal: 10, value: Math.min(minutes, 10), unit: "minutes" },
      { id: "daily-variety", title: "Mix it up", desc: "Play games from 2 different tabs today", icon: "🧭", goal: 2, value: Math.min(categories, 2), unit: "tabs" }
    ];
    const chosen = options[daySeed() % options.length];
    chosen.done = chosen.value >= chosen.goal;
    chosen.key = `${today}:${chosen.id}`;
    return chosen;
  }
  function weeklyChallenge() {
    const days = weekDays();
    const ids = new Set();
    let plays = 0, ms = 0;
    for (const day of days) {
      const activity = activityForDay(day);
      plays += activity.plays;
      activity.ids.forEach(id => ids.add(id));
      ms += stats.days[day] || 0;
    }
    const minutes = Math.floor(ms / 60000);
    const categories = new Set([...ids].map(id => itemsById.get(id)?.category).filter(Boolean)).size;
    const week = weekKey();
    const options = [
      { id: "weekly-variety", title: "Variety pack", desc: "Play 5 different games this week", icon: "🎒", goal: 5, value: Math.min(ids.size, 5), unit: "games" },
      { id: "weekly-minutes", title: "Weekly marathon", desc: "Play for 30 minutes this week", icon: "🏃", goal: 30, value: Math.min(minutes, 30), unit: "minutes" },
      { id: "weekly-tabs", title: "Arcade tour", desc: "Play games from 3 different tabs this week", icon: "🗺️", goal: 3, value: Math.min(categories, 3), unit: "tabs" },
      { id: "weekly-plays", title: "Regular player", desc: "Open 10 game sessions this week", icon: "🕹️", goal: 10, value: Math.min(plays, 10), unit: "sessions" }
    ];
    const seed = hashString(week + "weekly");
    const chosen = options[seed % options.length];
    chosen.done = chosen.value >= chosen.goal;
    chosen.key = `${week}:${chosen.id}`;
    return chosen;
  }
  function recordChallengeCompletions() {
    const list = [dailyChallenge(), weeklyChallenge()];
    let changed = false;
    for (const challenge of list) {
      const kind = challenge.id.startsWith("daily-") ? "daily" : "weekly";
      if (challenge.done && !stats.challenges[kind].includes(challenge.key)) {
        stats.challenges[kind].push(challenge.key);
        stats.challenges[kind] = stats.challenges[kind].slice(-120);
        changed = true;
        toast(`${kind === "daily" ? "Daily" : "Weekly"} challenge complete: ${challenge.title}!`, { icon: challenge.icon, tone: "achievement" });
      }
    }
    if (changed) saveStats();
  }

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
      streak: stats.streak.count || 0,
      rated: Object.keys(ratings).length,
      noted: Object.values(ratings).filter(entry => entry.note).length,
      dailyDone: stats.challenges?.daily?.length || 0,
      weeklyDone: stats.challenges?.weekly?.length || 0
    };
  }

  const ACHIEVEMENTS = P.ACHIEVEMENTS;
  const GAME_ACHIEVEMENT_IDS = new Set([
    "switchyard-three-star", "switchyard-endless-10", "lantern-first-escape",
    "lantern-hidden-treasure", "harbor-first-rescue", "harbor-three-star",
    "neon-drift-finish", "sky-courier-land", "tower-fortress-clear", "island-architect-grow",
    "gravity-switch-flip", "circuit-builder-bright", "table-tennis-win", "space-salvage-bank",
    "dungeon-forge-boss", "turbo-arena-win"
  ]);
  const GENRE_TAGS = new Set(["action", "adventure", "arcade", "puzzle", "racing", "sports", "multiplayer", "strategy", "horror", "rhythm", "memory"]);
  function readLocalJson(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw === null ? fallback : JSON.parse(raw); } catch { return fallback; }
  }
  function itemHasGenre(item, genre) {
    if (!item) return false;
    const genres = genresById.get(item.id) || [];
    const tags = Array.isArray(item.tags) ? item.tags : [];
    return genres.includes(genre) || tags.includes(genre);
  }
  /* Flat, verified metrics used by achievements, missions and the cabinet.
     Game results come from the local records the players write (turbo-original-*),
     Workshop levels from saved playtested levels, Party Cup and Challenge history. */
  function collectPassportMetrics() {
    const s = summary();
    const m = {
      unique: s.unique, plays: s.plays, totalMs: s.totalMs, favorites: s.favorites, playlists: s.playlists, playlistGames: s.playlistGames,
      streak: s.streak, rated: s.rated, noted: s.noted, dailyDone: s.dailyDone, weeklyDone: s.weeklyDone, multi: s.multi, genres: s.genres,
      categories: s.categories, nightOwl: Boolean(stats.flags && stats.flags.nightOwl), weekend: Boolean(stats.flags && stats.flags.weekend),
      flashCount: 0, emulatorCount: 0, gameAch: stats.unlocked,
      puzzleWins: 0, puzzleGamesWon: 0, puzzlePlays: 0, sokobanWins: 0, sokobanPlays: 0,
      racingWins: 0, racingGamesWon: 0, racingGamesScored: 0, racingRuns: 0,
      multiplayerWins: 0, multiplayerGamesWon: 0, multiplayerPlays: 0,
      bestScoreMax: 0, gamesWithBestScore: 0, originalWins: 0, originalGamesWon: 0, originalPlays: 0, originalGamesPlayed: 0, originalTabsWon: 0,
      partyCups: 0, challengeWins: 0, workshopLevels: 0, workshopHardLevels: 0, workshopTutorial: 0,
      offlineInstalled: 0, offlinePlays: 0, offlineScores: 0, offlineSyncs: 0
    };
    for (const [id, game] of Object.entries(stats.games)) {
      const item = itemsById.get(id);
      if (!item || !game || !game.plays) continue;
      if (item.category === "flash") m.flashCount += 1;
      if (item.category === "emulator") m.emulatorCount += 1;
    }
    const wonGames = new Set(), playedGames = new Set(), racingWon = new Set(), racingScored = new Set();
    const puzzleWon = new Set(), multiplayerWon = new Set(), tabsWon = new Set();
    let statsKeys = [];
    /* Legacy top-level original stats belong to the default profile. In-app play
       writes each game's stats into that profile's save record instead. */
    if (!TP || TP.activeId() === "default") {
      try { for (let i = 0; i < localStorage.length; i += 1) { const key = localStorage.key(i); if (key && key.startsWith("turbo-original-stats:")) statsKeys.push({ key, prefix: "turbo-original-stats:" }); } } catch { statsKeys = []; }
    }
    try {
      for (const entry of saveEntriesRaw()) {
        const parsed = S.parseSaveRecord(entry.raw);
        if (parsed.status !== "ok") continue;
        for (const rawKey of Object.keys(parsed.data)) {
          if (typeof rawKey === "string" && rawKey.startsWith("turbo-original-stats:")) statsKeys.push({ key: parsed.data[rawKey] ? rawKey : "", raw: parsed.data[rawKey] });
        }
      }
    } catch {}
    for (const statEntry of statsKeys.slice(0, 800)) {
      const key = statEntry.key || "";
      const gameId = key.startsWith("turbo-original-stats:") ? key.slice("turbo-original-stats:".length) : "";
      if (!/^[a-z0-9-]{2,40}$/.test(gameId)) continue;
      const catalogId = `library-source/html5-games/tgo-${gameId}.html`;
      const item = itemsById.get(catalogId);
      if (!item) continue;
      let raw = null;
      try { raw = statEntry.raw !== undefined ? JSON.parse(statEntry.raw) : readLocalJson(key, null); } catch { raw = null; }
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      const plays = clampInt(Number(raw.plays), 0, 1000000);
      const wins = clampInt(Number(raw.wins), 0, 1000000);
      let best = clampInt(Number(raw.bestScore), 0, 1e9);
      let legacyBest = null;
      if (!TP || TP.activeId() === "default") legacyBest = readLocalJson(`turbo-original-best:${gameId}`, 0);
      else {
        for (const entry of saveEntriesRaw()) {
          const parsed = S.parseSaveRecord(entry.raw);
          if (parsed.status !== "ok") continue;
          const value = parsed.data[`turbo-original-best:${gameId}`];
          if (value !== undefined) { legacyBest = Number(value) || 0; break; }
        }
      }
      best = Math.max(best, clampInt(Number(legacyBest), 0, 1e9));
      const runs = wins + plays;
      const puzzle = itemHasGenre(item, "puzzle");
      const racing = itemHasGenre(item, "racing");
      const multiplayer = isMultiplayer(item);
      m.originalWins += wins;
      m.originalPlays += runs;
      m.bestScoreMax = Math.max(m.bestScoreMax, best);
      if (best > 0) m.gamesWithBestScore += 1;
      if (runs > 0) playedGames.add(gameId);
      if (racing) { m.racingRuns += runs; if (best > 0) racingScored.add(gameId); }
      if (puzzle) m.puzzlePlays += runs;
      if (gameId === "sokoban") m.sokobanPlays += runs;
      if (multiplayer) m.multiplayerPlays += runs;
      if (wins > 0) {
        wonGames.add(gameId);
        if (puzzle) { m.puzzleWins += wins; puzzleWon.add(gameId); }
        if (racing) { m.racingWins += wins; racingWon.add(gameId); }
        if (multiplayer) { m.multiplayerWins += wins; multiplayerWon.add(gameId); }
        if (gameId === "sokoban") m.sokobanWins += wins;
        const genres = genresById.get(catalogId);
        const names = new Set([...(Array.isArray(genres) ? genres : []), ...(Array.isArray(item.tags) ? item.tags : [])]);
        let addedTab = false;
        for (const name of names) if (GENRE_TAGS.has(name)) { tabsWon.add(name); addedTab = true; }
        if (!addedTab) tabsWon.add(item.category || "games");
      }
    }
    m.originalGamesWon = wonGames.size;
    m.originalGamesPlayed = playedGames.size;
    m.puzzleGamesWon = puzzleWon.size;
    m.racingGamesWon = racingWon.size;
    m.racingGamesScored = racingScored.size;
    m.multiplayerGamesWon = multiplayerWon.size;
    m.originalTabsWon = tabsWon.size;
    const history = readLocalJson(profileKey("party:history"), []);
    m.partyCups = Array.isArray(history) ? history.filter(entry => entry && Array.isArray(entry.champions) && entry.champions.length > 0).slice(0, 500).length : 0;
    const duelHistory = readLocalJson(profileKey("challenge:history"), []);
    m.challengeWins = Array.isArray(duelHistory) ? duelHistory.filter(entry => entry && entry.valid === true && entry.outcome === "win").slice(0, 500).length : 0;
    const levels = readLocalJson(profileKey("workshop:levels"), []);
    if (Array.isArray(levels)) {
      const tested = levels.filter(entry => entry && entry.playtested === true && Number(entry.bestMoves) >= 1);
      m.workshopLevels = Math.min(1000, tested.length);
      m.workshopHardLevels = tested.filter(entry => entry.difficulty === "hard" || entry.difficulty === "expert").length;
    }
    const shopPrefs = readLocalJson(profileKey("workshop:prefs"), null);
    m.workshopTutorial = shopPrefs && shopPrefs.tutorialDone === true ? 1 : 0;
    const offlineMetrics = O ? O.normalizeOfflineMetrics(readLocalJson(profileKey("offline:metrics"), null)) : null;
    if (offlineMetrics) {
      m.offlineInstalled = Object.keys(offlineMetrics.everInstalled).length;
      m.offlinePlays = offlineMetrics.offlinePlays;
      m.offlineScores = Object.keys(offlineMetrics.offlineScores).length;
      m.offlineSyncs = offlineMetrics.offlineSyncs;
    }
    return m;
  }
  function passportActivityBase(ids) {
    const out = { puzzleGames: 0, racingGames: 0, multiplayerGames: 0, differentTabs: 0 };
    const tabs = new Set();
    for (const id of ids) {
      const item = itemsById.get(id);
      if (!item) continue;
      tabs.add(item.category || "games");
      if (itemHasGenre(item, "puzzle")) out.puzzleGames += 1;
      if (itemHasGenre(item, "racing")) out.racingGames += 1;
      if (isMultiplayer(item)) out.multiplayerGames += 1;
    }
    out.differentTabs = tabs.size;
    return out;
  }
  function passportActivityForDay(day) {
    const activity = activityForDay(day);
    const ids = [...new Set((activity.ids || []).filter(id => itemsById.has(id)))];
    const firstToday = Object.values(stats.games).filter(game => game && game.first && dayKey(new Date(game.first)) === day).length;
    return {
      plays: activity.plays || 0, differentGames: ids.length, minutes: Math.floor((stats.days[day] || 0) / 60000),
      firstToday, daysPlayed: activity.plays > 0 ? 1 : 0, ...passportActivityBase(ids)
    };
  }
  function passportActivityForWeek() {
    const ids = new Set();
    let plays = 0, minutes = 0, daysPlayed = 0;
    for (const day of weekDays()) {
      const activity = activityForDay(day);
      plays += activity.plays || 0;
      minutes += Math.floor((stats.days[day] || 0) / 60000);
      if (activity.plays > 0) daysPlayed += 1;
      for (const id of activity.ids || []) if (itemsById.has(id)) ids.add(id);
    }
    return { plays, differentGames: ids.size, minutes, daysPlayed, ...passportActivityBase([...ids]) };
  }
  function passportContext(metrics) {
    return {
      now: Date.now(), today: dayKey(), week: weekKey(), metrics, unlocked: stats.unlocked,
      challengeKeys: stats.challenges, dailyActivity: passportActivityForDay(dayKey()), weekActivity: passportActivityForWeek()
    };
  }
  function passportCompletion() {
    const info = passportInfo();
    return P.completionOf({ state: passportState, level: info.level, unlocked: stats.unlocked });
  }
  function creditPassportLaunchToday(gameId) {
    const today = dayKey();
    const credit = P.creditLaunch(passportState, today, gameId);
    passportState = credit.state;
    savePassport();
    return credit.gained;
  }
  function creditPassportTimeToday(activeMinutes) {
    const credit = P.creditTime(passportState, dayKey(), activeMinutes);
    passportState = credit.state;
    savePassport();
    return credit.gained;
  }

  const pendingUnlocks = [];
  let unlockFlush = 0;
  function flushUnlocks() {
    const item = pendingUnlocks.shift();
    if (!item) { unlockFlush = 0; return; }
    toast(item.message, { icon: item.icon, tone: item.tone || "achievement" });
    unlockFlush = setTimeout(flushUnlocks, 900);
  }
  function refreshPassportUI() {
    if (dialogIsOpen("tg-stats-dialog")) renderStats();
    if (dialogIsOpen("tg-passport-dialog")) renderPassport();
    if (dialogIsOpen("tg-hub-dialog")) renderHub();
    updatePlusBadges();
  }
  /* Evaluate all progression once. XP claims, rewards and firsts are keyed, so
     repeated calls (or other tabs and backup imports) never pay twice. */
  /* Keep achievements unlocked by another open tab before this tab evaluates. */
  function mergeStoredUnlocks() {
    try {
      const stored = store.get("plus:stats", null);
      if (!stored || !stored.unlocked || typeof stored.unlocked !== "object") return;
      let added = false;
      for (const [id, at] of Object.entries(stored.unlocked)) {
        if (!Object.prototype.hasOwnProperty.call(stats.unlocked, id)) {
          stats.unlocked[id] = Number.isFinite(Number(at)) ? Number(at) : Date.now();
          added = true;
        }
      }
      if (added) saveStats();
    } catch {}
  }
  function runPassport(silent = false) {
    mergeStoredUnlocks();
    const result = P.evaluate(passportContext(collectPassportMetrics()), passportState);
    if (Object.keys(result.unlocked).length !== Object.keys(stats.unlocked).length) {
      stats.unlocked = result.unlocked;
      saveStats();
    }
    passportState = result.state;
    savePassport();
    ensurePassportSelection();
    if (!silent) {
      for (const item of result.newAchievements) pendingUnlocks.push({ message: `Achievement unlocked: ${item.name}. ${item.desc}. (+${item.xp} XP)`, icon: item.icon, tone: "achievement" });
      for (const mission of result.newMissions) pendingUnlocks.push({ message: `${mission.kind === "daily" ? "Daily mission" : "Weekly mission"} complete: ${mission.title}. (+${mission.xp} XP)`, icon: mission.icon, tone: "achievement" });
      if (!result.leveledUp) {
        for (const reward of result.newRewards) pendingUnlocks.push({ message: `New reward: ${reward.name} (${P.KIND_LABELS[reward.kind] || "reward"}).`, icon: reward.icon, tone: "achievement" });
      }
    }
    refreshPassportUI();
    return result;
  }
  function checkAchievements(silent = false) {
    recordChallengeCompletions();
    const result = runPassport(silent);
    if (!silent) {
      if (pendingUnlocks.length && !unlockFlush) flushUnlocks();
      if (result.leveledUp || result.newAchievements.length || result.newMissions.length || result.newRewards.length) {
        playRewardSound(result.leveledUp ? "levelup" : "reward");
      }
      if (result.leveledUp) showLevelUp(result);
    }
    return Boolean(result.newAchievements.length || result.leveledUp || result.newMissions.length || result.newRewards.length);
  }

  // ---------------------------------------------------------------------------
  // Play session tracking. A play and a streak day count only after the game
  // reports ready. Time counts while the page is visible; switching tabs
  // flushes the visible span so no elapsed time is lost.
  // ---------------------------------------------------------------------------
  let session = null;
  /* Input heartbeat for time XP: a game earns time XP only while the player has
     interacted recently. A game left open without input earns nothing. */
  function noteInput() { if (session) session.lastInput = Date.now(); }
  function addVisibleTime() {
    if (!session || !session.readyAt) return;
    const now = Date.now();
    const delta = Math.min(Math.max(0, now - session.last), 6 * 60 * 60 * 1000);
    session.acc += delta;
    if (document.activeElement && document.activeElement.id === "game-frame") session.lastInput = now;
    if (session.lastInput && now - session.lastInput <= 2 * 60 * 1000) session.xpAcc += delta;
    session.last = now;
  }
  function beginPlay(item) {
    if (!item || !itemsById.has(item.id)) return;
    finishSession();
    // Pending only: a failed launch must not change plays, streaks, days or XP.
    session = { id: item.id, title: item.title, readyAt: 0, acc: 0, xpAcc: 0, lastInput: Date.now(), last: Date.now(), counted: false };
  }
  function countLaunch() {
    if (!session || session.counted) return;
    const now = Date.now();
    const today = dayKey();
    const target = stats.games[session.id];
    session.before = {
      hadGame: Boolean(target), plays: target ? target.plays : 0, first: target ? target.first : 0, last: target ? target.last : 0,
      streakLast: stats.streak.last, streakCount: stats.streak.count,
      unlocked: { ...stats.unlocked }, passport: JSON.stringify(passportState)
    };
    if (stats.streak.last !== today) {
      const yesterday = dayKey(new Date(now - 86400000));
      stats.streak.count = stats.streak.last === yesterday ? stats.streak.count + 1 : 1;
      stats.streak.last = today;
    }
    const game = stats.games[session.id] || (stats.games[session.id] = { plays: 0, ms: 0, last: 0, first: 0 });
    game.plays += 1;
    game.first = game.first || now;
    game.last = now;
    if (!stats.flags) stats.flags = {};
    const hour = new Date(now).getHours();
    const weekday = new Date(now).getDay();
    if (hour < 5) stats.flags.nightOwl = true;
    if (weekday === 0 || weekday === 6) stats.flags.weekend = true;
    if (!stats.activity) stats.activity = {};
    const activity = stats.activity[today] || (stats.activity[today] = { plays: 0, ids: [] });
    activity.plays += 1;
    if (!activity.ids.includes(session.id)) activity.ids.push(session.id);
    const days = Object.keys(stats.activity).sort();
    if (days.length > 90) for (const old of days.slice(0, days.length - 90)) delete stats.activity[old];
    session.counted = true;
    saveStats();
    creditPassportLaunchToday(session.id);
    checkAchievements();
    refreshStatUI();
    offlineNotePlay(session.id);
  }
  function markSessionReady(item) {
    if (!item || !itemsById.has(item.id)) return;
    if (!session || session.id !== item.id) beginPlay(item);
    if (!session || session.id !== item.id || !T.isGameOpen()) return;
    countLaunch();
    if (!session.readyAt) {
      session.readyAt = Date.now();
      session.last = session.readyAt;
    }
  }
  function cancelFailedLaunch(item) {
    if (!session || (item && session.id !== item.id)) return;
    if (!session.counted) { session = null; return; }
    // The frame reported ready and then failed almost at once. Undo that play
    // and restore the exact streak values that existed before this launch.
    if (session.before) {
      const before = session.before;
      const game = stats.games[session.id];
      if (game) {
        if (before.hadGame) { game.plays = before.plays; game.first = before.first; game.last = before.last; }
        else delete stats.games[session.id];
      }
      stats.streak = { last: before.streakLast, count: before.streakCount };
      if (before.unlocked) stats.unlocked = { ...before.unlocked };
      if (before.passport) {
        try { passportState = P.normalizeState(JSON.parse(before.passport)); savePassport(); } catch { /* Keep the current Passport. */ }
      }
    }
    session = null;
    saveStats();
    refreshStatUI();
  }
  function finishSession() {
    if (!session) return;
    if (document.visibilityState === "visible") addVisibleTime();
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
    if (active.xpAcc >= 5 * 60 * 1000) creditPassportTimeToday(Math.min(25, Math.floor(active.xpAcc / 60000)));
    saveStats();
    checkAchievements();
    refreshStatUI();
  }

  // ---------------------------------------------------------------------------
  // Advanced filters. app.js calls these hooks during matching and sorting.
  // ---------------------------------------------------------------------------
  const advDefaults = { players: "any", touch: "any", controller: "any", engine: "any", where: "any", size: "any", platform: "any" };
  const adv = { ...advDefaults };
  const advLabels = {
    players: { single: "1 player", multi: "Multiplayer" },
    touch: { yes: "Touch controls" },
    controller: { yes: "Controller ready" },
    engine: { arcade: "Turbo Arcade", html5: "HTML5", flash: "Flash", emulator: "Emulator", construct: "Construct", scratch: "Scratch", godot: "Godot" },
    where: { here: "Runs here", online: "Opens online", missing: "Needs a source" },
    size: { quick: "Quick load", large: "Large game" },
    platform: { flash: "Flash", html5: "HTML5", nes: "NES", snes: "SNES", gba: "GBA", nds: "Nintendo DS", n64: "N64", psx: "PlayStation", sega: "Sega", atari: "Atari 2600", dos: "DOS", arcade: "Arcade" }
  };
  const PLATFORM_TAGS = {
    nes: ["nes"], snes: ["snes"], gba: ["gba"], nds: ["nds"], n64: ["n64"], psx: ["psx"],
    sega: ["segaMD", "segaGG", "segaMS"], atari: ["atari2600"], dos: ["dos"], arcade: ["arcade"]
  };
  // Honest capability checks based on catalog metadata. Touch: games tagged for
  // touch, native touch pads, emulators with on-screen controls and the original
  // TurboGames Arcade set. Controller: emulator players and guides that name a
  // controller or gamepad.
  function hasTouchSupport(item) {
    if (!item) return false;
    const tags = Array.isArray(item.tags) ? item.tags : [];
    const source = item.source || item.id || "";
    return tags.includes("touch") || Boolean(item.touchPad)
      || item.category === "emulator" || Boolean(item.emulatorLauncher)
      || item.playerAssets === "nds" || item.playerAssets === "arcade"
      || source.startsWith("games/") || source.startsWith("library-source/html5-games/tgo-")
      || /^library-source\/(?:html5-games|flash)\/cl(?:2048|1\.|superliquidsoccer|doodlejumpgoober)/.test(source);
  }
  function supportsController(item) {
    if (!item) return false;
    return item.category === "emulator" || Boolean(item.emulatorLauncher) || /controller|gamepad/i.test(item.controls || "");
  }
  function engineOf(item) {
    const id = item.id || "";
    const source = item.source || id;
    const tags = Array.isArray(item.tags) ? item.tags : [];
    if (item.category === "emulator" || item.emulatorLauncher) return "emulator";
    if (item.playerAssets === "construct" || tags.includes("construct") || /construct/i.test(source)) return "construct";
    if (/scratch/i.test(source) || tags.includes("scratch")) return "scratch";
    if (/godot/i.test(source) || tags.includes("godot")) return "godot";
    if (item.category === "flash" || tags.includes("flash")) return "flash";
    if (tags.includes("original") || tags.includes("turbo original") || source.startsWith("games/") || id.startsWith("library-source/html5-games/tgo-")) return "arcade";
    if (tags.includes("html5") || tags.includes("html5-games") || item.category === "games") return "html5";
    return "other";
  }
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
    if (adv.touch === "yes" && !hasTouchSupport(item)) return false;
    if (adv.controller === "yes" && !supportsController(item)) return false;
    if (adv.engine !== "any" && engineOf(item) !== adv.engine) return false;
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
      icon ? glyphSpan(icon, "tg-toast-icon") : null,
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

  // Optional reward sounds: short synthesised tones, no audio files. Off means silent.
  let rewardAudio = null;
  function playRewardSound(kind = "reward") {
    if (prefs.sound === "off") return;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      if (!rewardAudio) rewardAudio = new AudioCtor();
      if (rewardAudio.state === "suspended") rewardAudio.resume().catch(() => {});
      const notes = kind === "levelup" ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 880];
      const start = rewardAudio.currentTime + 0.02;
      notes.forEach((freq, index) => {
        const osc = rewardAudio.createOscillator();
        const gain = rewardAudio.createGain();
        const at = start + index * 0.11;
        osc.type = "triangle";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.08, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.26);
        osc.connect(gain);
        gain.connect(rewardAudio.destination);
        osc.start(at);
        osc.stop(at + 0.28);
      });
    } catch { /* Sound is optional and can be blocked by the browser. */ }
  }
  // Polished level-up card. Calm and low-power modes keep it still.
  let levelUpTimer = 0;
  let levelUpReturnFocus = null;
  let activeLevelUp = null;
  let pendingLevelUp = null;
  function focusableIn(container) {
    return [...container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter(node => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden" && !node.closest("[hidden], [inert]"));
  }
  function wrapFocus(container, event) {
    const items = focusableIn(container);
    if (!items.length) { event.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement;
    if (!container.contains(active)) { event.preventDefault(); (event.shiftKey ? last : first).focus({ preventScroll: true }); return; }
    if (event.shiftKey && active === first) { event.preventDefault(); last.focus({ preventScroll: true }); }
    else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus({ preventScroll: true }); }
  }
  function closeLevelUp(restoreFocus = true) {
    clearTimeout(levelUpTimer);
    const overlay = document.getElementById("tg-levelup");
    if (!overlay) return;
    overlay.remove();
    activeLevelUp = null;
    const target = levelUpReturnFocus;
    levelUpReturnFocus = null;
    if (restoreFocus) {
      if (target && target.isConnected && target.getClientRects().length) target.focus({ preventScroll: true });
      window.dispatchEvent(new CustomEvent("turbo:levelup-close"));
    }
  }
  function armLevelUpTimer(card) {
    clearTimeout(levelUpTimer);
    // A focused or hovered dialog stays open so readers can finish it.
    levelUpTimer = setTimeout(() => {
      if (!card.isConnected) return;
      if (card.matches(":hover") || card.contains(document.activeElement)) { armLevelUpTimer(card); return; }
      closeLevelUp();
    }, 6500);
  }
  function showPendingLevelUp() {
    const result = pendingLevelUp;
    if (!result) return;
    pendingLevelUp = null;
    showLevelUp(result);
  }
  window.addEventListener("turbo:bigscreen-close", showPendingLevelUp);
  function showLevelUp(result) {
    // Controller navigation belongs to the TV library until the player leaves
    // it. A modal here would hide the controls but still let them fire.
    if (root.dataset.bigscreen === "on") {
      pendingLevelUp = result;
      return;
    }
    const openDialog = document.querySelector("dialog[open]");
    if (openDialog) {
      // Native modal dialogs own the top layer and focus. Wait for the dialog
      // to close instead of showing an inert card behind it.
      pendingLevelUp = result;
      if (openDialog.dataset.tgLevelUpWait !== "1") {
        openDialog.dataset.tgLevelUpWait = "1";
        openDialog.addEventListener("close", () => {
          delete openDialog.dataset.tgLevelUpWait;
          setTimeout(showPendingLevelUp, 30);
        }, { once: true });
      }
      return;
    }
    closeLevelUp(false);
    activeLevelUp = result;
    const active = document.activeElement;
    levelUpReturnFocus = active instanceof HTMLElement && active !== document.body ? active : null;
    const info = P.levelInfo(result.xpAfter);
    const rewards = [...(result.newRewards || [])];
    const card = el("div", { id: "tg-levelup", class: "tg-levelup", role: "dialog", "aria-modal": "true", "aria-labelledby": "tg-levelup-title", "aria-describedby": "tg-levelup-desc" },
      el("div", { class: "tg-levelup-glow", "aria-hidden": "true" }),
      el("div", { class: "tg-levelup-card" },
        el("p", { class: "eyebrow" }, "Arcade Passport"),
        glyphSpan("⭐", "tg-levelup-burst"),
        el("h2", { id: "tg-levelup-title" }, "LEVEL UP!"),
        el("strong", { class: "tg-levelup-number", id: "tg-levelup-level" }, `Level ${info.level}`),
        el("p", { id: "tg-levelup-desc", class: "tg-levelup-desc" }, info.maxed ? "You reached the top Passport level. Thank you for playing!" : `You earned ${result.xpGained.toLocaleString()} XP. ${info.xpToNext} XP to level ${info.level + 1}.`),
        rewards.length ? el("ul", { class: "tg-levelup-rewards", id: "tg-levelup-rewards" }, rewards.slice(0, 8).map(reward => el("li", {}, glyphSpan(reward.icon || "🎁"), ` ${reward.name} · ${P.KIND_LABELS[reward.kind] || "reward"}`))) : null,
        el("div", { class: "tg-levelup-bar", "aria-hidden": "true" }, el("span", { style: { width: `${Math.round(info.progress * 100)}%` } })),
        el("button", { type: "button", class: "primary-action tg-compact-action", id: "tg-levelup-close", onclick: closeLevelUp }, "Continue")));
    card.addEventListener("click", event => { if (event.target === card) closeLevelUp(); });
    document.body.append(card);
    document.getElementById("tg-levelup-close")?.focus({ preventScroll: true });
    armLevelUpTimer(card);
  }

  function dialogIsOpen(id) {
    return Boolean(document.getElementById(id)?.open);
  }
  // Re-rendering a sheet must not throw the reader back to the top or drop keyboard focus.
  function captureSheetView(dialog) {
    if (!dialog) return null;
    const scroller = dialog.querySelector(".tg-sheet-body, .tg-nav-body");
    const active = document.activeElement;
    let focus = null;
    if (active && dialog.contains(active) && active !== dialog) {
      focus = {
        id: active.id || "",
        cls: typeof active.className === "string" ? active.className.split(/\s+/).filter(Boolean)[0] || "" : "",
        group: active.closest?.("[role='group']")?.getAttribute("aria-label") || "",
        aria: active.getAttribute("aria-label") || "",
        key: active.getAttribute("data-sheet-focus") || "",
        text: (active.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80)
      };
    }
    return { top: scroller ? scroller.scrollTop : 0, focus };
  }
  function restoreSheetView(dialog, view) {
    if (!dialog || !view) return;
    const scroller = dialog.querySelector(".tg-sheet-body, .tg-nav-body");
    if (scroller) scroller.scrollTop = view.top;
    const f = view.focus;
    if (!f) return;
    let target = f.key
      ? [...dialog.querySelectorAll("[data-sheet-focus]")].find(node => !node.disabled && node.getAttribute("data-sheet-focus") === f.key && node.offsetParent !== null) || null
      : null;
    if (!target && f.id) target = dialog.querySelector(`#${f.id}`);
    if (!target && f.cls) {
      target = [...dialog.querySelectorAll(`.${f.cls}`)]
        .filter(node => !node.disabled && node.offsetParent !== null)
        .find(node => {
          const group = node.closest("[role='group']")?.getAttribute("aria-label") || "";
          if (f.group && group !== f.group) return false;
          if (f.aria) return node.getAttribute("aria-label") === f.aria;
          const text = (node.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80);
          return text === f.text || text.startsWith(f.text);
        }) || null;
    }
    if (!target) return;
    target.focus({ preventScroll: true });
    if (scroller) {
      const tr = target.getBoundingClientRect();
      const sr = scroller.getBoundingClientRect();
      if (tr.top < sr.top + 8) scroller.scrollTop += tr.top - sr.top - 8;
      else if (tr.bottom > sr.bottom - 8) scroller.scrollTop += tr.bottom - sr.bottom + 8;
    }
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
  // Swipe down on a sheet header to close it on touch screens.
  function enableSheetSwipe(dialog) {
    if (!dialog) return;
    dialog.classList.add("tg-sheet-swipe");
    const header = dialog.querySelector(".tg-sheet-head, .tg-nav-head, .mobile-filter-header");
    if (!header || header.dataset.tgSwipe === "1") return;
    header.dataset.tgSwipe = "1";
    let startY = 0, startX = 0, pointerId = null, dragging = false;
    header.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse" || event.target.closest?.("button, a, input, select, textarea, label")) return;
      pointerId = event.pointerId; startY = event.clientY; startX = event.clientX; dragging = true;
      try { header.setPointerCapture(event.pointerId); } catch {}
      dialog.style.transition = "none";
    });
    header.addEventListener("pointermove", event => {
      if (!dragging || event.pointerId !== pointerId) return;
      const dy = event.clientY - startY, dx = event.clientX - startX;
      if (dy > 0 && dy > Math.abs(dx) * 0.8) {
        dialog.style.transform = `translateY(${Math.min(dy, 260)}px)`;
        if (event.cancelable) event.preventDefault();
      }
    });
    const finish = event => {
      if (!dragging || (event.pointerId !== undefined && event.pointerId !== pointerId)) return;
      dragging = false; pointerId = null;
      const dy = Math.max(0, (event.clientY || startY) - startY);
      dialog.style.transition = "transform .18s ease";
      dialog.style.transform = "";
      setTimeout(() => { if (dialog.style) dialog.style.transition = ""; }, 200);
      if (dy > 70 && dialog.open) dialog.close();
    };
    header.addEventListener("pointerup", finish);
    header.addEventListener("pointercancel", finish);
  }
  function openSheet(dialog) {
    if (!dialog) return;
    wireSheet(dialog);
    enableSheetSwipe(dialog);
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
  // Shelf covers load only when their own card is near the viewport. Native
  // lazy loading still fetched every card in an off-screen horizontal row.
  const pendingCovers = new WeakMap();
  const reduceImages = () => Boolean(root.dataset.dataSaver === "on" || root.dataset.imageQuality === "low" || root.dataset.lowpower === "on"
    || navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType || ""));
  function showCover(image) {
    const data = pendingCovers.get(image);
    if (!data) return;
    pendingCovers.delete(image);
    coverLoader?.unobserve(image);
    if (data.srcset) { image.srcset = data.srcset; image.sizes = data.sizes; }
    image.src = data.source;
  }
  const coverLoader = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && entry.target.isConnected) showCover(entry.target);
    }
  }, { rootMargin: reduceImages() ? "0px" : "100px 60px" }) : null;
  function coverImage(item, width = 400, lazy = true) {
    const source = coverFor(item);
    const compact = /\.(?:webp|jpe?g|png)(?:[?#].*)?$/i.test(source)
      ? source.replace(/\.(?:webp|jpe?g|png)([?#].*)?$/i, "-360.webp$1") : "";
    const props = {
      alt: "",
      width,
      height: width,
      decoding: "async",
      class: item?.imageFit === "contain" ? "tg-cover is-contained" : "tg-cover"
    };
    const defer = lazy && coverLoader;
    const quality = root.dataset.imageQuality || "high";
    const reducedImage = reduceImages() || quality === "balanced";
    const chosen = compact && reducedImage ? compact : source;
    if (!defer) props.src = chosen;
    if (compact && !defer && !reducedImage) {
      props.srcset = `${compact} 360w, ${source} 384w`;
      props.sizes = width <= 120 ? "64px" : "(max-width: 760px) 32vw, 200px";
    }
    if (lazy) props.fetchpriority = "low";
    const image = el("img", props);
    image.addEventListener("error", () => {
      if (image.getAttribute("src") !== "assets/fallback-cover.svg") {
        image.removeAttribute("srcset");
        image.removeAttribute("sizes");
        image.src = "assets/fallback-cover.svg";
      }
    }, { once: true });
    if (defer) {
      pendingCovers.set(image, { source, srcset: compact ? `${compact} 360w, ${source} 384w` : "", sizes: width <= 120 ? "64px" : "(max-width: 760px) 32vw, 200px" });
      coverLoader.observe(image);
    }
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
    const recentIds = (() => { try { return JSON.parse(localStorage.getItem(profileKey("recent")) || "[]"); } catch { return []; } })();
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
    // Real play history: time and repeat sessions count more than a one-off open.
    for (const [id, game] of Object.entries(stats.games).slice(0, 60)) {
      const weight = 1 + Math.min(5, (game.plays || 0) * 0.6) + Math.min(4, (game.ms || 0) / 900000);
      addWeights(itemsById.get(id), weight);
    }
    // Personal 4-5 star ratings strengthen taste signals; 1-2 star ratings weaken them.
    for (const [id, entry] of Object.entries(ratings)) {
      if (entry.stars >= 4) addWeights(itemsById.get(id), (entry.stars - 3) * 4);
      else if (entry.stars && entry.stars <= 2) addWeights(itemsById.get(id), -2 * (3 - entry.stars));
    }
    const exclude = new Set(Array.isArray(recentIds) ? recentIds.slice(0, 3) : []);
    const hasTaste = [...genreWeight.values()].some(value => value > 0) || [...tagWeight.values()].some(value => value > 0);
    if (!hasTaste) return staffPicks().slice(0, limit);
    const seed = daySeed();
    const scored = items.filter(item => isAvailable(item) && !exclude.has(item.id) && item.category !== "apps" && item.category !== "misc").map(item => {
      let score = 0;
      for (const genreId of genresById.get(item.id) || []) score += genreWeight.get(genreId) || 0;
      for (const tag of item.tags || []) score += tagWeight.get(tag) || 0;
      if (item.featured) score += 1.5;
      if (item.isNew) score += 1;
      const personal = ratings[item.id];
      if (personal?.stars) score += personal.stars >= 4 ? 2 : personal.stars <= 2 ? -5 : 0;
      const played = stats.games[item.id];
      if (played && Date.now() - (played.last || 0) < 3 * 86400000) score -= 3;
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
  function recentPlayedIds() {
    try {
      const raw = JSON.parse(localStorage.getItem(profileKey("recent")) || "[]");
      return Array.isArray(raw) ? raw.filter(id => typeof id === "string" && itemsById.has(id)) : [];
    } catch { return []; }
  }
  function recentlyPlayedItems(limit = 10) {
    const seen = new Set();
    const list = [];
    for (const id of recentPlayedIds()) {
      const item = itemsById.get(id);
      if (!item || seen.has(id) || !isAvailable(item)) continue;
      seen.add(id);
      list.push(item);
      if (list.length >= limit) break;
    }
    if (list.length < limit) {
      for (const [id] of Object.entries(stats.games).sort((a, b) => (b[1].last || 0) - (a[1].last || 0))) {
        const item = itemsById.get(id);
        if (!item || seen.has(id) || !isAvailable(item)) continue;
        seen.add(id);
        list.push(item);
        if (list.length >= limit) break;
      }
    }
    return list;
  }
  function recentlyAddedItems(limit = 10) {
    return items.filter(item => item.isNew && isAvailable(item) && item.category !== "apps" && item.category !== "misc")
      .slice().sort((a, b) => String(b.addedAt || "").localeCompare(String(a.addedAt || ""))).slice(0, limit);
  }
  function recentlyUpdatedItems(limit = 10) {
    return items.filter(item => item.updatedAt && !item.isNew && item.addedAt !== item.updatedAt && isAvailable(item))
      .slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, limit);
  }
  function challengeCard() {
    recordChallengeCompletions();
    const daily = dailyChallenge();
    const weekly = weeklyChallenge();
    const card = (challenge, label) => {
      const percent = Math.min(100, Math.round((challenge.value / challenge.goal) * 100));
      return el("article", { class: `tg-challenge${challenge.done ? " is-done" : ""}` },
        glyphSpan(challenge.icon, "tg-challenge-icon"),
        el("div", { class: "tg-challenge-copy" },
          el("span", { class: "tg-challenge-label" }, label),
          el("strong", {}, challenge.title),
          el("span", {}, challenge.desc),
          el("div", { class: "tg-achievement-progress", role: "progressbar", "aria-label": `${label} challenge progress`, "aria-valuemin": "0", "aria-valuemax": String(challenge.goal), "aria-valuenow": String(challenge.value) },
            el("span", { style: { width: `${percent}%` } })),
          el("span", { class: "tg-challenge-meta" }, challenge.done ? "Completed ✓" : `${challenge.value} / ${challenge.goal} ${challenge.unit}`)));
    };
    return el("section", { class: "tg-shelf tg-shelf-challenges", "aria-labelledby": "tg-challenges-title" },
      el("header", { class: "tg-shelf-head" },
        el("div", { class: "tg-shelf-title" },
          el("p", { class: "eyebrow" }, "Goals that count real play"),
          el("h2", { id: "tg-challenges-title" }, "Daily & weekly challenges")),
        el("div", { class: "tg-shelf-actions" },
          el("button", { type: "button", class: "text-button", onclick: openStats }, "Stats", el("span", { "aria-hidden": "true" }, " →")))),
      el("div", { class: "tg-challenge-grid" }, card(daily, "Daily challenge"), card(weekly, "Weekly challenge")));
  }
  function renderShelves() {
    if (!shelvesRoot || root.classList.contains("is-embedded")) return;
    if (document.body.classList.contains("is-browsing")) return;
    clearInterval(dailyCountdownTimer);
    shelvesRoot.replaceChildren();
    const hidden = new Set(prefs.hiddenSections || []);
    const builders = {
      daily: () => dailyCard(),
      challenges: () => challengeCard(),
      continue: () => {
        const list = recentlyPlayedItems(10);
        if (!list.length) return null;
        const returnToRecent = () => {
          document.querySelector('.tab[data-category="recent"]')?.click();
          document.querySelector("#catalog")?.scrollIntoView({ block: "start" });
        };
        return shelfSection({
          id: "continue", eyebrow: "Pick up where you left off", title: "Recently played",
          subtitle: "Games you opened on this device, newest first.",
          items: list,
          actions: el("button", { type: "button", class: "text-button", onclick: returnToRecent }, "View history", el("span", { "aria-hidden": "true" }, " →"))
        });
      },
      favorites: () => {
        const list = [...(T.favorites || [])].map(id => itemsById.get(id)).filter(item => item && isAvailable(item)).slice(0, 12);
        if (!list.length) return null;
        const openSaved = () => {
          document.querySelector('.tab[data-category="saved"]')?.click();
          document.querySelector("#catalog")?.scrollIntoView({ block: "start" });
        };
        return shelfSection({
          id: "favorites", eyebrow: "Quick access", title: "Your favorites",
          subtitle: `${list.length} saved ${list.length === 1 ? "title" : "titles"} on this device.`,
          items: list,
          actions: el("button", { type: "button", class: "text-button", onclick: openSaved }, "Open saved", el("span", { "aria-hidden": "true" }, " →"))
        });
      },
      categories: () => {
        const counts = new Map([...genreNames.keys()].filter(id => id !== "all").map(id => [id, 0]));
        for (const item of items) {
          if (!isAvailable(item)) continue;
          for (const id of genresById.get(item.id) || []) if (counts.has(id)) counts.set(id, counts.get(id) + 1);
        }
        const tiles = el("div", { class: "tg-genre-grid" });
        for (const [id, total] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
          if (!total) continue;
          tiles.append(el("button", {
            type: "button", class: "tg-genre-tile", onclick: () => T.showGenre(id),
            "aria-label": `Browse ${genreNames.get(id)}: ${total} titles`
          },
            el("span", { class: "tg-genre-tile-name" }, genreNames.get(id)),
            el("span", { class: "tg-genre-tile-count" }, `${total.toLocaleString()} ${total === 1 ? "title" : "titles"}`)));
        }
        if (!tiles.children.length) return null;
        return el("section", { class: "tg-shelf tg-shelf-categories", "aria-labelledby": "categories-title", dataset: { shelf: "categories" } },
          el("header", { class: "tg-shelf-head" },
            el("div", { class: "tg-shelf-title" },
              el("p", { class: "eyebrow" }, "Game categories"),
              el("h2", { id: "categories-title" }, "Browse by category")),
            el("div", { class: "tg-shelf-actions" },
              el("button", { type: "button", class: "text-button", onclick: () => T.showGenre("all") }, "All genres", el("span", { "aria-hidden": "true" }, " →")))),
          tiles);
      },
      recommended: () => {
        const list = recommendedItems(10);
        if (!list.length) return null;
        return shelfSection({
          id: "recommended", eyebrow: "Matches your taste", title: "Recommended for you",
          subtitle: (T.favorites?.size || playlists.length || Object.keys(stats.games).length || Object.keys(ratings).length) ? "Based on your plays, ratings, saved games and collections on this device." : "Staff picks to start you off. Play, rate or save games to tune these picks on this device.",
          items: list,
          actions: el("button", { type: "button", class: "text-button", onclick: () => openRandom("any") }, "Surprise me", el("span", { "aria-hidden": "true" }, " ↻"))
        });
      },
      trending: () => {
        const list = trendingItems(10);
        if (!list.length) return null;
        return shelfSection({
          id: "trending", eyebrow: "Hot on TurboGames", title: "Trending now",
          subtitle: "Featured picks, new releases and the games you play most on this device.",
          items: list,
          actions: el("button", { type: "button", class: "text-button", onclick: () => { shuffleSeed = Math.floor(Math.random() * 1e9); renderShelves(); toast("Trending shelf refreshed."); } }, "Refresh", el("span", { "aria-hidden": "true" }, " ↻"))
        });
      },
      recent: () => {
        const list = recentlyAddedItems(10);
        if (!list.length) return null;
        return shelfSection({
          id: "recent", eyebrow: "Fresh in the catalog", title: "Recently added",
          subtitle: "New games and apps added to the catalog.",
          items: list,
          actions: el("button", { type: "button", class: "text-button", onclick: () => { T.showGenre("all"); document.querySelector("#catalog")?.scrollIntoView({ block: "start" }); } }, "Browse all", el("span", { "aria-hidden": "true" }, " →"))
        });
      },
      updated: () => {
        const list = recentlyUpdatedItems(10);
        if (!list.length) return null;
        return shelfSection({
          id: "updated", eyebrow: "Recently updated", title: "Recently repaired",
          subtitle: "Recently updated games with source or compatibility repairs.",
          items: list
        });
      },
      friends: () => {
        const friends = multiplayerPool();
        if (!friends.length) return null;
        const basePool = items.filter(item => isAvailable(item) && isMultiplayer(item));
        const counts = {
          all: basePool.length,
          online: basePool.filter(isOnline).length,
          local: basePool.filter(isLocalMulti).length,
          coop: basePool.filter(isCoop).length
        };
        const chips = el("div", { class: "tg-chip-row", role: "group", "aria-label": "Multiplayer type" });
        for (const [value, label] of [["all", "All"], ["online", "Online"], ["local", "Same device"], ["coop", "Co-op"]]) {
          chips.append(el("button", {
            type: "button", class: "tg-chip", "aria-pressed": String(multiFilter === value),
            "aria-label": `${label}: ${counts[value]} titles`,
            onclick: () => { multiFilter = value; renderShelves(); const button = shelvesRoot.querySelector(`.tg-chip[aria-pressed="true"]`); button?.focus({ preventScroll: true }); }
          }, el("span", {}, label), el("span", { class: "tg-chip-count" }, counts[value].toLocaleString())));
        }
        return shelfSection({
          id: "friends", eyebrow: "Multiplayer discovery", title: "Play with friends",
          subtitle: `${friends.length} of ${counts.all.toLocaleString()} multiplayer ${counts.all === 1 ? "title" : "titles"} in this view. Online titles use rooms or links; same-device titles use one screen.`,
          items: friends.slice(0, 12), className: "tg-shelf-friends",
          actions: el("div", { class: "tg-shelf-action-stack" }, chips, el("button", { type: "button", class: "text-button", onclick: () => { multiFilter = "all"; T.showGenre("multiplayer"); } }, "Browse all multiplayer", el("span", { "aria-hidden": "true" }, " →")))
        });
      },
      collections: () => {
        if (!playlists.length) return null;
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
        return el("section", { class: "tg-shelf tg-shelf-collections", "aria-labelledby": "tg-collections-shelf-title" },
          el("header", { class: "tg-shelf-head" },
            el("div", { class: "tg-shelf-title" },
              el("p", { class: "eyebrow" }, "Your playlists"),
              el("h2", { id: "tg-collections-shelf-title" }, "Your collections")),
            el("div", { class: "tg-shelf-actions" },
              el("button", { type: "button", class: "text-button", onclick: () => openCollections("new") }, "+ New collection"),
              el("button", { type: "button", class: "text-button", onclick: () => openCollections() }, "Manage", el("span", { "aria-hidden": "true" }, " →")))),
          track);
      }
    };
    const order = (prefs.sections || HOME_KEYS).filter(key => HOME_KEYS.includes(key));
    for (const key of HOME_KEYS) if (!order.includes(key)) order.push(key);
    for (const key of order) {
      if (hidden.has(key)) continue;
      const node = builders[key]?.();
      if (node) shelvesRoot.append(node);
    }
    if (!shelvesRoot.children.length) {
      shelvesRoot.append(el("section", { class: "tg-shelf" },
        el("div", { class: "tg-shelf-head" },
          el("div", { class: "tg-shelf-title" },
            el("p", { class: "eyebrow" }, "Homepage"),
            el("h2", {}, "All sections are hidden")),
          el("div", { class: "tg-shelf-actions" },
            el("button", { type: "button", class: "text-button", onclick: openThemes }, "Edit homepage", el("span", { "aria-hidden": "true" }, " →"))))));
    }
    shelvesRendered = true;
    delete root.dataset.homePending;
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
    const result = T.searchTitles ? T.searchTitles(query, 8) : { exact: [], fuzzy: [], correction: "" };
    return { ...result, items: result.exact.length ? result.exact : result.fuzzy };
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
      } else if (row.dataset.correct) {
        searchInput.value = value;
        hideSuggestions();
        T.setSearchQuery(value);
        rememberSearch(value);
      } else if (row.dataset.action === "saved") {
        searchInput.value = value;
        hideSuggestions();
        document.querySelector('.tab[data-category="saved"]')?.click();
        T.setSearchQuery(value);
        rememberSearch(value);
      } else if (row.dataset.collection) {
        searchInput.value = value;
        hideSuggestions();
        rememberSearch(value);
        openCollections(row.dataset.collection, value);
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
          T.setSearchQuery(item.title, { all: true });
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
      suggestionBox.append(el("div", { class: "tg-suggest-head" },
        el("p", { class: "tg-suggest-label" }, "Recent searches"),
        el("button", { type: "button", class: "tg-suggest-clear", onclick: () => { recentSearches = []; store.set("plus:searches", []); refreshSuggestions(); searchInput?.focus({ preventScroll: true }); } }, "Clear")));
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
    const result = querySuggestions(query);
    const useFuzzy = !result.exact.length && result.fuzzy.length > 0;
    const matches = result.items;
    const pushRow = (button, id) => {
      button.id = `tg-suggestion-${suggestionRows.length + 1}`;
      suggestionRows.push(button);
      suggestionBox.append(button);
      return button;
    };
    if (result.correction) {
      pushRow(el("button", { type: "button", class: "tg-suggestion tg-suggestion-recent tg-suggestion-correct", role: "option", "aria-selected": "false", dataset: { suggestion: result.correction, correct: "1", index: String(suggestionRows.length) } },
        el("span", { class: "tg-suggestion-icon", html: svg("check") }),
        el("span", { class: "tg-suggestion-title" }, `Did you mean “${result.correction}”?`),
        el("span", { class: "tg-suggestion-meta" }, "Corrected search")));
    }
    if (!matches.length) {
      if (!result.correction) suggestionBox.append(el("p", { class: "tg-suggest-empty" }, "No quick matches. Press Enter to search all titles."));
    } else {
      suggestionBox.append(el("p", { class: "tg-suggest-label" }, useFuzzy ? "Close matches" : "Games"));
      for (const item of matches) {
        const meta = useFuzzy ? `Close match · ${genreText(item)}` : genreText(item);
        pushRow(el("button", { type: "button", class: "tg-suggestion", role: "option", "aria-selected": "false", dataset: { suggestion: item.title, gameId: item.id, index: String(suggestionRows.length) } },
          coverImage(item, 32, true),
          el("span", { class: "tg-suggestion-title" }, item.title),
          el("span", { class: "tg-suggestion-meta" }, meta)));
      }
    }
    // Search inside the saved library and collections without leaving the box.
    const savedMatches = matches.filter(item => T.favorites?.has(item.id)).length;
    if (savedMatches) {
      pushRow(el("button", { type: "button", class: "tg-suggestion tg-suggestion-all tg-suggestion-saved", role: "option", "aria-selected": "false", dataset: { suggestion: query, action: "saved", index: String(suggestionRows.length) } },
        el("span", { class: "tg-suggestion-icon", html: svg("heart") }),
        el("span", { class: "tg-suggestion-title" }, `Search favorites for “${query.slice(0, 34)}”`),
        el("span", { class: "tg-suggestion-meta" }, `${savedMatches} saved`)));
    }
    const normalizedQuery = normalize(query);
    const matchingIds = new Set(matches.map(item => item.id));
    let collectionRows = 0;
    for (const list of playlists) {
      if (collectionRows >= 2) break;
      const inside = list.games.filter(id => matchingIds.has(id)).length;
      const nameMatch = normalizedQuery && normalize(list.name).includes(normalizedQuery);
      if (!inside && !nameMatch) continue;
      collectionRows += 1;
      pushRow(el("button", { type: "button", class: "tg-suggestion tg-suggestion-all tg-suggestion-collection", role: "option", "aria-selected": "false", dataset: { suggestion: query, collection: list.id, index: String(suggestionRows.length) } },
        el("span", { class: "tg-suggestion-icon", html: svg("folder") }),
        el("span", { class: "tg-suggestion-title" }, `Search “${list.name}”`),
        el("span", { class: "tg-suggestion-meta" }, inside ? `${inside} matching` : `${list.games.length} ${list.games.length === 1 ? "game" : "games"}`)));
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
  let collectionQuery = "";
  let collectionNotice = "";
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
  function openCollections(select, query = "") {
    collectionQuery = typeof query === "string" ? query.trim().slice(0, 60) : "";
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
    const notice = collectionNotice;
    collectionNotice = "";
    if (sharedPreview) ensureSharedPreview();
    if (selectedCollectionId && !playlists.some(list => list.id === selectedCollectionId) && !(sharedPreview && selectedCollectionId === "shared-preview")) selectedCollectionId = playlists[0]?.id || null;
    const active = selectedCollectionId === "shared-preview" && sharedPreview
      ? sharedPreview
      : playlists.find(list => list.id === selectedCollectionId) || null;
    body.replaceChildren();
    const layout = el("div", { class: "tg-collections-layout" });
    const sidebar = el("div", { class: "tg-col-sidebar" });
    const normalizedCollectionQuery = normalize(collectionQuery);
    const queryTokens = normalizedCollectionQuery.split(" ").filter(Boolean);
    const gameMatchesQuery = item => !queryTokens.length || (() => {
      const text = normalize([item.title, ...(item.tags || []), ...(genresById.get(item.id) || [])].join(" "));
      return queryTokens.every(token => text.includes(token));
    })();
    const listMatchesQuery = list => !queryTokens.length
      || normalize(list.name).includes(normalizedCollectionQuery)
      || list.games.some(id => { const item = itemsById.get(id); return item && gameMatchesQuery(item); });
    const collectionSearch = el("input", {
      id: "tg-col-search", type: "search", value: collectionQuery, maxLength: 60,
      placeholder: "Search collections and games", autocomplete: "off",
      "aria-label": "Search collections and games"
    });
    collectionSearch.addEventListener("input", () => {
      collectionQuery = collectionSearch.value;
      renderCollections();
      const next = $("#tg-col-search");
      if (next) {
        next.focus({ preventScroll: true });
        try { next.setSelectionRange(next.value.length, next.value.length); } catch { /* search inputs can block selection in some browsers. */ }
      }
    });
    sidebar.append(el("div", { class: "tg-col-search" }, collectionSearch));
    const createForm = el("form", { class: "tg-new-collection" });
    const nameInput = el("input", { type: "text", maxLength: 40, placeholder: "New collection name", "aria-label": "New collection name", autocomplete: "off" });
    const createButton = el("button", { type: "submit", class: "tg-small-primary" }, "Create");
    const createNote = el("p", { class: "tg-col-form-note", id: "tg-col-create-note", role: "status", "aria-live": "polite", hidden: notice !== "create" }, "Enter a name for your collection.");
    if (notice === "create") { nameInput.setAttribute("aria-invalid", "true"); createForm.classList.add("is-invalid"); }
    nameInput.addEventListener("input", () => { createNote.hidden = true; nameInput.removeAttribute("aria-invalid"); createForm.classList.remove("is-invalid"); });
    createForm.append(nameInput, createButton);
    createForm.addEventListener("submit", event => {
      event.preventDefault();
      const name = nameInput.value.trim();
      if (!name) {
        collectionNotice = "create";
        renderCollections();
        $("#tg-collections-dialog input[placeholder='New collection name']")?.focus({ preventScroll: true });
        return;
      }
      const list = createPlaylist(name);
      selectedCollectionId = list.id;
      toast(`Created “${list.name}”.`, { icon: "📁" });
      renderCollections();
      const firstGame = $("#tg-col-detail-name");
      firstGame?.focus();
    });
    sidebar.append(createForm, createNote);
    const listBox = el("div", { class: "tg-col-list" });
    if (sharedPreview && listMatchesQuery(sharedPreview)) {
      listBox.append(el("button", { type: "button", class: `tg-col-item${selectedCollectionId === "shared-preview" ? " is-active" : ""}`, "aria-pressed": String(selectedCollectionId === "shared-preview"), onclick: () => { selectedCollectionId = "shared-preview"; renderCollections(); } },
        el("span", { class: "tg-col-item-name" }, sharedPreview.name),
        el("span", { class: "tg-col-item-count" }, String(sharedPreview.games.length))));
    }
    if (!playlists.length && !sharedPreview) {
      listBox.append(el("p", { class: "tg-col-hint" }, "You have no collections yet. Create one to group games for later."));
    }
    let shownLists = 0;
    for (const list of playlists) {
      if (!listMatchesQuery(list)) continue;
      shownLists += 1;
      const thumbs = el("span", { class: "tg-col-item-thumbs", "aria-hidden": "true" });
      for (const id of list.games.slice(0, 2)) { const item = itemsById.get(id); if (item) thumbs.append(coverImage(item, 40)); }
      listBox.append(el("button", { type: "button", class: `tg-col-item${list.id === selectedCollectionId ? " is-active" : ""}`, "aria-pressed": String(list.id === selectedCollectionId), onclick: () => { selectedCollectionId = list.id; pendingDeleteId = null; renderCollections(); } },
        thumbs,
        el("span", { class: "tg-col-item-name" }, list.name),
        el("span", { class: "tg-col-item-count" }, String(list.games.length))));
    }
    if (collectionQuery && playlists.length && !shownLists && !(sharedPreview && listMatchesQuery(sharedPreview))) {
      listBox.append(el("p", { class: "tg-col-hint" }, `No collections match “${collectionQuery}”.`));
    }
    sidebar.append(listBox);
    layout.append(sidebar);
    const detail = el("div", { class: "tg-col-detail" });
    if (!active) {
      detail.append(el("div", { class: "tg-col-empty-state" },
        el("span", { class: "tg-col-empty-icon", "aria-hidden": "true", html: svg("folder") }),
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
        const renameNote = el("p", { class: "tg-col-form-note", id: "tg-col-rename-note", role: "status", "aria-live": "polite", hidden: notice !== "rename" }, "Enter a name to rename this collection.");
        if (notice === "rename") { renameInput.setAttribute("aria-invalid", "true"); renameForm.classList.add("is-invalid"); }
        renameInput.addEventListener("input", () => { renameNote.hidden = true; renameInput.removeAttribute("aria-invalid"); renameForm.classList.remove("is-invalid"); });
        renameForm.append(renameInput, el("button", { type: "submit", class: "tg-small-ghost" }, "Rename"));
        renameForm.addEventListener("submit", event => {
          event.preventDefault();
          const value = renameInput.value.trim();
          if (!value) {
            collectionNotice = "rename";
            renderCollections();
            const next = $("#tg-col-detail-name");
            next?.focus({ preventScroll: true });
            next?.select?.();
            return;
          }
          updatePlaylist(active.id, list => { list.name = value.slice(0, 40); });
          toast("Collection renamed.", { icon: "✏️" });
          renderCollections();
        });
        header.append(el("div", { class: "tg-col-title-row" }, renameForm, renameNote));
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
      const activeNameMatches = Boolean(queryTokens.length) && normalize(active.name).includes(normalizedCollectionQuery);
      const shownGames = activeNameMatches
        ? active.games.filter(id => itemsById.has(id))
        : active.games.filter(id => { const item = itemsById.get(id); return item && gameMatchesQuery(item); });
      const countLine = el("p", { class: "tg-col-count" }, queryTokens.length && !activeNameMatches
        ? `${shownGames.length} of ${active.games.length} ${active.games.length === 1 ? "game" : "games"} match “${collectionQuery}”.`
        : `${active.games.length} ${active.games.length === 1 ? "game" : "games"} · ${active.games.length ? "Play, shuffle or remove titles below." : "Add games with the + button on any card."}`);
      detail.append(countLine);
      if (active.games.length && !shownGames.length) {
        detail.append(el("div", { class: "tg-col-empty-state tg-col-empty-small" },
          el("p", {}, `No games in this collection match “${collectionQuery}”.`),
          el("button", { type: "button", class: "tg-small-ghost", onclick: () => { collectionQuery = ""; renderCollections(); } }, "Clear search")));
      } else if (active.games.length) {
        const list = el("div", { class: "tg-col-games" });
        shownGames.forEach((id, index) => {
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
      adds("players", "Players", [["any", "Any number"], ["single", "Single player"], ["multi", "Multiplayer (2+)"]]),
      adds("touch", "Touch support", [["any", "Any touch support"], ["yes", "Works with touch controls"]]),
      adds("controller", "Controller support", [["any", "Any controller support"], ["yes", "Works with a controller"]]),
      adds("engine", "Game engine", [["any", "Any engine"], ["arcade", "Turbo Arcade (HTML5)"], ["html5", "HTML5"], ["flash", "Flash (Ruffle)"], ["emulator", "Emulator"], ["construct", "Construct"], ["scratch", "Scratch"], ["godot", "Godot"]]),
      adds("where", "How it opens", [["any", "Anywhere"], ["here", "Runs on TurboGames"], ["online", "Opens the game site"], ["missing", "Needs a new source"]]),
      adds("size", "Download size", [["any", "Any size"], ["quick", "Quick load (under 2 MB)"], ["large", "Large game (2 MB+)"]])
    );
    const platforms = [["any", "Any platform"], ["arcade", "Arcade"], ["flash", "Flash"], ["html5", "HTML5"], ["nes", "NES"], ["snes", "SNES"], ["gba", "Game Boy Advance"], ["nds", "Nintendo DS"], ["n64", "Nintendo 64"], ["psx", "PlayStation"], ["sega", "Sega"], ["atari", "Atari 2600"], ["dos", "DOS"]];
    form.append(adds("platform", "Platform or format", platforms));
    const note = el("p", { class: "tg-adv-note" }, "Filters combine with the tabs, search and genre buttons. They also update the page link, so you can share the filtered view. Touch and controller filters use game tags, player type and control guides in the catalog.");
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
    const dialog = body.closest("dialog");
    const sheetView = captureSheetView(dialog);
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

    // Custom accent colour overrides the selected theme's main accent.
    const currentTheme = THEMES.find(entry => entry.id === prefs.theme) || THEMES[0];
    const accentValue = prefs.accent || currentTheme.colors[1];
    const accentInput = el("input", { type: "color", value: accentValue, "aria-label": "Custom accent color", class: "tg-color-input" });
    accentInput.addEventListener("input", () => {
      prefs.accent = accentInput.value.toLowerCase();
      savePrefs();
      applyTheme(true);
    });
    const accentPresets = el("div", { class: "tg-accent-row", role: "group", "aria-label": "Accent presets" });
    for (const color of ["#d6ff64", "#6ee7f2", "#ff8fb3", "#ffb86b", "#a9adff", "#8cf2b0", "#ff6b6b", "#f3f4f6"]) {
      accentPresets.append(el("button", {
        type: "button", class: `tg-accent-swatch${prefs.accent === color ? " is-active" : ""}`, style: { background: color },
        "aria-label": `Use accent ${color}`, "aria-pressed": String(prefs.accent === color),
        onclick: () => { prefs.accent = color; savePrefs(); applyTheme(true); renderTheme(); }
      }));
    }
    const accentRow = el("div", { class: "tg-pref-row" },
      el("div", { class: "tg-accent-copy" }, el("span", { class: "tg-pref-label" }, "Custom accent"), el("span", { class: "tg-muted-note" }, "Overrides the selected theme's highlight color.")),
      el("div", { class: "tg-accent-controls" }, accentPresets, accentInput,
        el("button", { type: "button", class: "tg-small-ghost", disabled: !prefs.accent, onclick: () => { prefs.accent = ""; savePrefs(); applyTheme(true); renderTheme(); } }, "Clear")));
    body.append(el("p", { class: "tg-section-label" }, "Custom accent"), accentRow);

    const options = el("div", { class: "tg-pref-list" });
    options.append(
      segment("Grid density", "density", [["comfortable", "Comfortable"], ["compact", "Compact"]], prefs.density, value => { prefs.density = value; savePrefs(); applyTheme(true); renderTheme(); }),
      segment("Motion", "motion", [["on", "Smooth"], ["off", "Calm"]], prefs.motion, value => {
        prefs.motion = value;
        let next = PF.updateSetting(PERF.state, "animations", value === "off" ? "off" : "full");
        if (value === "on") next = PF.updateSetting(next, "reducedMotion", "off");
        PERF.state = next;
        applyPerformance({ animate: true });
        renderTheme();
      }),
      segment("Reward sounds", "sound", [["on", "On"], ["off", "Off"]], prefs.sound, value => { prefs.sound = value; savePrefs(); renderTheme(); if (value === "on") playRewardSound("reward"); toast(value === "on" ? "Reward sounds on." : "Reward sounds off. All rewards stay the same."); }),
      segment("Background glow", "glow", [["on", "On"], ["off", "Off"]], prefs.glow, value => {
        prefs.glow = value;
        PERF.state = PF.updateSetting(PERF.state, "backgroundEffects", value === "off" ? "off" : "full");
        applyPerformance({ animate: true });
        renderTheme();
      }),
      segment("Low-performance mode", "lowPower", [["off", "Off"], ["on", "On"]], prefs.lowPower ? "on" : "off", value => {
        PERF.state = PF.setPreset(PERF.state, value === "on" ? "ultra-low" : "balanced");
        prefs.lowPower = value === "on";
        applyPerformance({ animate: true });
        renderTheme();
        toast(prefs.lowPower ? "Low-performance mode on. Heavy effects are reduced." : "Low-performance mode off.");
      }),
      segment("Homepage layout", "homeLayout", [["discover", "Discover"], ["library", "Library first"]], prefs.homeLayout === "library" || new URLSearchParams(location.search).get("home") === "library" ? "library" : "discover", value => {
        prefs.homeLayout = value;
        const url = new URL(location.href);
        url.searchParams.delete("home");
        history.replaceState(history.state, "", url);
        savePrefs(); applyTheme(true); renderTheme(); renderShelves();
        toast(value === "library" ? "Library first on. Games open right below the header." : "Discover layout on. Featured shelves are back.");
      }),
      segment("Touch controls", "touch", [["auto", "Auto"], ["on", "On"], ["off", "Off"]], prefs.touch, value => { prefs.touch = value; savePrefs(); applyTheme(true); renderTheme(); syncTouchControls(); })
    );
    body.append(el("p", { class: "tg-section-label" }, "Layout, motion and performance"), options);
    body.append(el("p", { class: "tg-muted-note" }, prefs.homeLayout === "library" || new URLSearchParams(location.search).get("home") === "library"
      ? "Library first hides the featured hero and shelves so the search bar and game grid come first. Open this panel to switch back."
      : "Choose Library first to hide the featured hero and shelves so search and the game grid come first."));

    // Homepage section customisation: reorder or hide discovery shelves.
    const sectionList = el("div", { class: "tg-section-editor" });
    const order = (prefs.sections || HOME_KEYS).filter(key => HOME_KEYS.includes(key));
    for (const key of HOME_KEYS) if (!order.includes(key)) order.push(key);
    order.forEach((key, index) => {
      const meta = HOME_SECTIONS.find(section => section.id === key);
      if (!meta) return;
      const isHidden = (prefs.hiddenSections || []).includes(key);
      const move = delta => {
        const next = [...order];
        const target = index + delta;
        if (target < 0 || target >= next.length) return;
        [next[index], next[target]] = [next[target], next[index]];
        prefs.sections = next;
        savePrefs(); renderTheme(); renderShelves();
      };
      sectionList.append(el("div", { class: `tg-section-edit-row${isHidden ? " is-hidden" : ""}` },
        el("span", { class: "tg-section-edit-name" }, meta.label, isHidden ? " · hidden" : ""),
        el("div", { class: "tg-section-edit-actions" },
          el("button", { type: "button", class: "tg-icon-ghost", disabled: index === 0, "aria-label": `Move ${meta.label} up`, title: "Move up", onclick: () => move(-1) }, "↑"),
          el("button", { type: "button", class: "tg-icon-ghost", disabled: index === order.length - 1, "aria-label": `Move ${meta.label} down`, title: "Move down", onclick: () => move(1) }, "↓"),
          el("button", { type: "button", class: "tg-small-ghost", "aria-pressed": String(!isHidden), onclick: () => {
            const hidden = new Set(prefs.hiddenSections || []);
            if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
            prefs.hiddenSections = [...hidden];
            savePrefs(); renderTheme(); renderShelves();
          } }, isHidden ? "Show" : "Hide"))));
    });
    body.append(el("p", { class: "tg-section-label" }, "Homepage sections"), el("p", { class: "tg-muted-note" }, "Change the order of shelves on the homepage or hide the ones you do not use."), sectionList);

    body.append(el("div", { class: "tg-theme-footer" },
      el("button", { type: "button", class: "secondary-action tg-compact-action", onclick: () => { const proxy = prefs.proxy; Object.assign(prefs, defaultPrefs, { proxy, sections: [...HOME_KEYS], hiddenSections: [] }); PERF.state = PF.setPreset(PERF.state, "balanced"); savePrefs(); applyPerformance({ animate: true }); renderTheme(); renderShelves(); toast("Look and homepage reset to the classic layout."); } }, "Reset to classic"),
      el("span", { class: "tg-muted-note" }, "Saved on this device.")));
    restoreSheetView(dialog, sheetView);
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
  function passportHeroEl(showButton = true) {
    const info = passportInfo();
    const completion = passportCompletion();
    return el("section", { class: "tg-stats-section tg-passport-hero", "aria-labelledby": "tg-passport-hero-title" },
      el("div", { class: "tg-passport-hero-head" },
        profileAvatar("tg-profile-avatar-lg"),
        el("div", { class: "tg-passport-hero-copy" },
          el("span", { class: "tg-stat-label" }, "Arcade Passport"),
          el("h3", { id: "tg-passport-hero-title" }, `${profile.name} · Level ${info.level}`, titleChip()),
          el("div", { class: "tg-level-bar", role: "progressbar", "aria-label": "Passport level progress", "aria-valuemin": "0", "aria-valuemax": String(Math.max(1, info.need)), "aria-valuenow": String(info.current) },
            el("span", { id: "tg-passport-xp-fill", style: { width: `${Math.round(info.progress * 100)}%` } })),
          el("span", { class: "tg-level-meta", id: "tg-passport-xp-label" }, info.maxed ? `${info.xp.toLocaleString()} XP · Top level reached` : `${info.current} / ${info.need} XP to level ${info.level + 1} · ${info.xp.toLocaleString()} XP total`)),
        el("div", { class: "tg-passport-completion" }, el("strong", { id: "tg-passport-completion-value" }, `${completion.percent}%`), el("span", {}, "Passport complete"))),
      el("div", { class: "tg-passport-hero-actions" },
        showButton ? el("button", { type: "button", class: "primary-action tg-compact-action", id: "tg-open-passport", onclick: () => { $("#tg-stats-dialog")?.close(); openPassport(); } }, "Open Arcade Passport") : null,
        el("span", { class: "tg-muted-note" }, `${completion.unlockedCount} of ${completion.totalCount} achievements · ${info.xp.toLocaleString()} XP`)));
  }
  function achievementCard(achievement, m) {
    const unlockedAt = stats.unlocked[achievement.id];
    const value = Math.min(achievement.goal, Math.max(0, Math.floor(Number(achievement.progress(m)) || 0)));
    const percent = Math.min(100, Math.round((value / achievement.goal) * 100));
    return el("article", { class: `tg-achievement${unlockedAt ? " is-unlocked" : ""}`, dataset: { achievement: achievement.id } },
      glyphSpan(achievement.icon, "tg-achievement-icon"),
      el("div", { class: "tg-achievement-copy" },
        el("strong", {}, achievement.name),
        el("span", {}, achievement.desc),
        el("div", { class: "tg-achievement-progress", role: "progressbar", "aria-label": `${achievement.name} progress`, "aria-valuemin": "0", "aria-valuemax": String(achievement.goal), "aria-valuenow": String(value) },
          el("span", { style: { width: `${percent}%` } })),
        el("span", { class: "tg-achievement-meta" }, `${unlockedAt ? `Unlocked ${new Date(unlockedAt).toLocaleDateString()} · ` : `${value} / ${achievement.goal} · `}+${achievement.xp} XP`)));
  }
  function achievementGroups(m, filter = "all") {
    const wrap = el("div", { class: "tg-achievement-cats" });
    for (const category of P.categorySummaries(stats.unlocked)) {
      if (filter !== "all" && filter !== category.id) continue;
      const list = ACHIEVEMENTS.filter(item => item.category === category.id);
      const grid = el("div", { class: "tg-achievement-grid" });
      for (const achievement of list) grid.append(achievementCard(achievement, m));
      wrap.append(el("div", { class: "tg-achievement-category", dataset: { category: category.id } },
        el("div", { class: "tg-achievement-category-head" },
          el("span", { class: "tg-achievement-category-name" }, glyphSpan(category.icon), ` ${category.label}`),
          el("span", { class: "tg-achievement-category-count" }, `${category.done} / ${category.total} · ${category.percent}%`)),
        el("div", { class: "tg-achievement-progress tg-category-progress", role: "progressbar", "aria-label": `${category.label} completion`, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(category.percent) },
          el("span", { style: { width: `${category.percent}%` } })),
        grid));
    }
    return wrap;
  }
  let passportFilter = "all";
  function openPassport() {
    const dialog = ensureDialog("tg-passport-dialog", "Progression", "Arcade Passport");
    dialog.querySelector(".tg-sheet-shell")?.classList.remove("tg-sheet-small");
    checkAchievements(true);
    renderPassport();
    openSheet(dialog);
  }
  function renderPassport() {
    const body = $("#tg-passport-dialog-body");
    if (!body) return;
    const dialog = body.closest("dialog");
    const sheetView = captureSheetView(dialog);
    const m = collectPassportMetrics();
    const info = passportInfo();
    const completion = passportCompletion();
    const owned = P.itemsWithOwnership(info.level, stats.unlocked);
    const today = dayKey();
    const board = P.missionBoard(passportActivityForDay(today), passportActivityForWeek(), today, weekKey());
    const paid = key => Boolean(passportState.claims[key]);
    body.replaceChildren();
    body.append(passportHeroEl(false));

    const overviewTile = (label, value, percent) => el("div", { class: "tg-passport-tile" },
      el("span", { class: "tg-stat-label" }, label), el("strong", {}, value),
      el("div", { class: "tg-achievement-progress", role: "progressbar", "aria-label": `${label} completion`, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(percent) },
        el("span", { style: { width: `${percent}%` } })));
    body.append(el("section", { class: "tg-stats-section tg-passport-overview" },
      el("h3", {}, "Completion percentages"),
      el("div", { class: "tg-passport-tiles" },
        overviewTile("Passport", `${completion.percent}%`, completion.percent),
        overviewTile("Achievements", `${completion.unlockedCount} / ${completion.totalCount}`, completion.achievements),
        overviewTile("Level", `${info.level} / ${P.MAX_LEVEL}`, completion.level),
        overviewTile("Collectibles", `${completion.collectibles}%`, completion.collectibles)),
      el("p", { class: "tg-section-label" }, "Achievement categories"),
      el("div", { class: "tg-passport-cat-grid" }, P.categorySummaries(stats.unlocked).map(category => el("div", { class: "tg-passport-cat", dataset: { category: category.id } },
        el("span", { class: "tg-passport-cat-label" }, glyphSpan(category.icon), ` ${category.label}`),
        el("strong", {}, `${category.percent}%`),
        el("div", { class: "tg-achievement-progress", role: "progressbar", "aria-label": `${category.label} completion`, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(category.percent) },
          el("span", { style: { width: `${category.percent}%` } })))))));

    const missionCard = mission => {
      const percent = Math.min(100, Math.round((mission.value / mission.goal) * 100));
      const done = mission.done;
      return el("article", { class: `tg-passport-mission tg-challenge${done ? " is-done" : ""}`, dataset: { mission: mission.id, kind: mission.kind } },
        glyphSpan(mission.icon, "tg-challenge-icon"),
        el("div", { class: "tg-challenge-copy" },
          el("span", { class: "tg-challenge-label" }, `${mission.kind === "daily" ? "Daily mission" : "Weekly mission"} · +${mission.xp} XP`),
          el("strong", {}, mission.title),
          el("span", {}, mission.desc),
          el("div", { class: "tg-achievement-progress", role: "progressbar", "aria-label": `${mission.title} progress`, "aria-valuemin": "0", "aria-valuemax": String(mission.goal), "aria-valuenow": String(mission.value) },
            el("span", { style: { width: `${percent}%` } })),
          el("span", { class: "tg-challenge-meta" }, done ? (paid(mission.claimKey) ? "Completed ✓ XP added" : "Completed ✓") : `${mission.value} / ${mission.goal} ${mission.unit}`)));
    };
    body.append(el("section", { class: "tg-stats-section", "aria-labelledby": "tg-passport-daily-title" },
      el("h3", { id: "tg-passport-daily-title" }, "Daily missions"),
      el("p", { class: "tg-muted-note" }, "Three fresh missions each day, based on real play. Missing a day never removes XP or rewards."),
      el("div", { class: "tg-passport-missions" }, board.daily.map(missionCard))));

    const weekly = weeklyChallenge();
    const weeklyPercent = Math.min(100, Math.round((weekly.value / weekly.goal) * 100));
    const weeklyCard = el("article", { class: `tg-challenge tg-passport-weekly-challenge${weekly.done ? " is-done" : ""}` },
      glyphSpan(weekly.icon, "tg-challenge-icon"),
      el("div", { class: "tg-challenge-copy" },
        el("span", { class: "tg-challenge-label" }, "Weekly challenge · +60 XP"),
        el("strong", {}, weekly.title),
        el("span", {}, weekly.desc),
        el("div", { class: "tg-achievement-progress", role: "progressbar", "aria-label": "Weekly challenge progress", "aria-valuemin": "0", "aria-valuemax": String(weekly.goal), "aria-valuenow": String(weekly.value) },
          el("span", { style: { width: `${weeklyPercent}%` } })),
        el("span", { class: "tg-challenge-meta" }, weekly.done ? "Completed ✓ XP added" : `${weekly.value} / ${weekly.goal} ${weekly.unit}`)));
    body.append(el("section", { class: "tg-stats-section" },
      el("h3", {}, "Weekly challenges"),
      el("p", { class: "tg-muted-note" }, "Three weekly missions plus the weekly challenge. A fresh set starts every Monday, with no penalty if you skip a week."),
      el("div", { class: "tg-passport-missions" }, [weeklyCard, ...board.weekly.map(missionCard)])));

    body.append(el("section", { class: "tg-stats-section" },
      el("h3", {}, "Milestone rewards"),
      el("p", { class: "tg-muted-note" }, "Reach a level to earn its rewards. Every reward is cosmetic and free. Rewards never repeat."),
      el("div", { class: "tg-passport-milestones" }, P.MILESTONES.map(group => {
        const earned = info.level >= group.level;
        return el("div", { class: `tg-passport-milestone${earned ? " is-earned" : ""}`, dataset: { level: group.level } },
          el("span", { class: "tg-passport-milestone-level" }, `Lv ${group.level}`),
          el("div", { class: "tg-passport-milestone-copy" },
            el("strong", {}, earned ? "Earned ✓" : `${group.xpAt.toLocaleString()} XP`),
            el("span", { class: "tg-passport-milestone-rewards" }, group.rewards.flatMap((reward, index) => [index ? " · " : "", glyphSpan(reward.icon || "🎁"), ` ${reward.name}`]))));
      }))));

    const cabinetItem = (item, kind) => el("div", { class: `tg-passport-${kind}${item.owned ? " is-earned" : ""}`, dataset: { id: item.id }, title: item.owned ? item.note : item.unlockText },
      glyphSpan(item.owned ? item.icon : "🔒", "tg-achievement-icon"),
      el("strong", {}, item.owned ? item.name : "Locked"),
      el("span", {}, item.owned ? item.note : item.unlockText));
    const recent = P.recentAchievements(stats.unlocked, 3);
    body.append(el("section", { class: "tg-stats-section" },
      el("h3", {}, "Trophy cabinet"),
      el("p", { class: "tg-section-label" }, `Trophies · ${owned.trophy.filter(item => item.owned).length} of ${owned.trophy.length}`),
      el("div", { class: "tg-passport-cabinet" }, owned.trophy.map(item => cabinetItem(item, "trophy"))),
      el("p", { class: "tg-section-label" }, `Collectible badges · ${owned.badge.filter(item => item.owned).length} of ${owned.badge.length}`),
      el("div", { class: "tg-passport-cabinet" }, owned.badge.map(item => cabinetItem(item, "badge"))),
      el("p", { class: "tg-muted-note tg-recent-achievements" }, recent.length ? ["Latest achievements: ", ...recent.flatMap((item, index) => [index ? " · " : "", glyphSpan(item.icon), ` ${item.name}`])] : "Play a game to start your cabinet.")));

    const firstsCtx = { metrics: m, unlockedCount: Object.keys(stats.unlocked).length, level: info.level, xp: info.xp, missionCount: Object.keys(passportState.claims).filter(key => key.startsWith("mission:daily:")).length };
    const firsts = P.firstsWithState(passportState, firstsCtx);
    body.append(el("section", { class: "tg-stats-section" },
      el("h3", {}, `Personal milestones · ${firsts.filter(item => item.done).length} of ${firsts.length}`),
      el("div", { class: "tg-passport-firsts" }, firsts.map(first => el("div", { class: `tg-passport-first${first.done ? " is-done" : ""}`, dataset: { first: first.id } },
        first.done ? glyphSpan(first.icon, "tg-passport-first-icon") : el("span", { class: "tg-passport-first-dot", "aria-hidden": "true" }, "·"),
        el("div", {}, el("strong", {}, first.name), el("span", {}, first.done && first.at ? `Earned ${new Date(first.at).toLocaleDateString()}` : first.desc)))))));

    const pickCosmetic = (kind, id) => {
      const result = P.selectCosmetic(passportState, kind, id, stats.unlocked);
      if (!result.ok) { toast(result.reason, { icon: "🔒" }); return; }
      passportState = result.state;
      savePassport();
      if (kind === "accent") {
        const accent = P.ACCENTS.find(item => item.id === id);
        prefs.accent = accent && accent.color ? accent.color : "";
        savePrefs();
        applyTheme(true);
      }
      renderPassport();
      if (dialogIsOpen("tg-stats-dialog")) renderStats();
      if (dialogIsOpen("tg-hub-dialog")) renderHub();
      renderShelves();
      toast(`${result.item.name} selected.`, { icon: "✨" });
    };
    const choiceRow = (kind, list, label) => el("div", { class: "tg-passport-choice-group" },
      el("p", { class: "tg-section-label" }, label),
      el("div", { class: "tg-passport-choices" }, list.map(item => el("button", {
        type: "button", class: `tg-passport-choice tg-passport-${kind}-choice${passportState.selected[kind] === item.id ? " is-active" : ""}${item.owned ? "" : " is-locked"}`,
        dataset: { kind, id: item.id }, disabled: !item.owned, "aria-pressed": String(passportState.selected[kind] === item.id), "aria-label": `Select ${item.name}`,
        title: item.owned ? item.note : `${item.unlockText}`,
        onclick: () => pickCosmetic(kind, item.id)
      },
        el("span", { class: `tg-passport-choice-preview tg-passport-preview-${kind}`, style: kind === "accent" ? { background: item.color || "var(--lime)" } : kind === "frame" ? { background: profile.color, color: "#0b1018" } : null, "aria-hidden": "true", html: kind === "frame" ? avatarSvg(profile.avatar) : kind === "title" ? glyphSvg("🏷️") : "" }),
        el("strong", {}, item.name),
        el("span", { class: "tg-passport-choice-state" }, item.owned ? (passportState.selected[kind] === item.id ? "Selected" : item.note) : [glyphSpan("🔒"), ` ${item.unlockText}`])))));
    body.append(el("section", { class: "tg-stats-section" },
      el("h3", {}, "Customize your Passport"),
      el("p", { class: "tg-muted-note" }, "Frames, accents and titles come from levels and achievements. They are only for display."),
      choiceRow("frame", owned.frame, "Profile frames"),
      choiceRow("accent", owned.accent, "Theme accents"),
      choiceRow("title", owned.title, "Player titles")));

    const filters = el("div", { class: "tg-passport-filters", role: "group", "aria-label": "Achievement category" },
      [{ id: "all", label: `All ${ACHIEVEMENTS.length}`, icon: "🏅" }, ...P.CATEGORIES].map(category => el("button", {
        type: "button", class: `tg-passport-filter${passportFilter === category.id ? " is-active" : ""}`, "aria-pressed": String(passportFilter === category.id),
        onclick: () => { passportFilter = category.id; renderPassport(); }
      }, glyphSpan(category.icon), ` ${category.label}`)));
    body.append(el("section", { class: "tg-stats-section" },
      el("h3", {}, `Achievements · ${completion.unlockedCount} of ${ACHIEVEMENTS.length}`),
      filters, achievementGroups(m, passportFilter)));

    body.append(el("section", { class: "tg-stats-section tg-passport-footer" },
      el("div", { class: "tg-pref-row" },
        el("span", { class: "tg-pref-label" }, "Reward sounds"),
        el("div", { class: "tg-segment", role: "group", "aria-label": "Reward sounds" }, [["on", "On"], ["off", "Off"]].map(([value, text]) => el("button", {
          type: "button", class: "tg-segment-button", "aria-pressed": String(prefs.sound === value),
          onclick: () => { prefs.sound = value; savePrefs(); renderPassport(); if (value === "on") playRewardSound("reward"); }
        }, text)))),
      el("p", { class: "tg-muted-note" }, "Arcade Passport is free and optional. No ads, no paid items, no currencies and no penalties for missed days. Everything stays in this browser.")));
    restoreSheetView(dialog, sheetView);
  }
  function renderStats() {
    const body = $("#tg-stats-body");
    if (!body) return;
    const dialog = body.closest("dialog");
    const sheetView = captureSheetView(dialog);
    const s = summary();
    const m = collectPassportMetrics();
    const unlockedCount = ACHIEVEMENTS.filter(achievement => stats.unlocked[achievement.id]).length;
    body.replaceChildren();
    const cards = el("div", { class: "tg-stat-grid" },
      el("div", { class: "tg-stat-card tg-stat-accent" }, el("span", { class: "tg-stat-label" }, "Total playtime"), el("strong", {}, formatDuration(s.totalMs)), el("span", { class: "tg-stat-note" }, s.totalMs ? "Time counted while a game is open" : "Open a game to start tracking")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Titles played"), el("strong", {}, s.unique.toLocaleString()), el("span", { class: "tg-stat-note" }, `${s.plays.toLocaleString()} ${s.plays === 1 ? "session" : "sessions"} opened`)),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Day streak"), el("strong", {}, `${s.streak} ${s.streak === 1 ? "day" : "days"}`), el("span", { class: "tg-stat-note" }, stats.streak.last ? `Last played ${stats.streak.last}` : "Play today to start a streak")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Achievements"), el("strong", {}, `${unlockedCount} / ${ACHIEVEMENTS.length}`), el("span", { class: "tg-stat-note" }, `${s.favorites} saved · ${s.playlists} ${s.playlists === 1 ? "collection" : "collections"}`)));
    body.append(cards, passportHeroEl(true));

    // Gaming profile with a customisable avatar and name.
    const avatar = profileAvatar();
    const nameInput = el("input", { type: "text", maxLength: 30, value: profile.name, "aria-label": "Profile name", placeholder: "Your player name" });
    const nameCount = el("span", { class: "tg-profile-count", "aria-hidden": "true" }, `${nameInput.value.length}/30`);
    const initialProfileStatus = profileSavedNotice || "Saved on this device.";
    profileSavedNotice = "";
    const profileStatus = el("p", { class: "tg-profile-status tg-muted-note", role: "status", "aria-live": "polite" }, initialProfileStatus);
    const saveName = () => {
      profile.name = nameInput.value.trim().slice(0, 30) || defaultProfile.name;
      saveProfile();
      profileStatus.textContent = `Saved as ${profile.name}.`;
      profileSavedNotice = `Saved as ${profile.name}.`;
      clearTimeout(profileRenderTimer);
      profileRenderTimer = setTimeout(() => {
        if (dialogIsOpen("tg-stats-dialog")) renderStats();
        if (dialogIsOpen("tg-hub-dialog")) renderHub();
        renderShelves();
      }, 0);
    };
    nameInput.addEventListener("input", () => { nameCount.textContent = `${nameInput.value.length}/30`; profileStatus.textContent = nameInput.value.trim() === profile.name ? "Saved on this device." : "Unsaved change. Tap Save name."; });
    nameInput.addEventListener("change", saveName);
    const nameForm = el("form", { class: "tg-profile-name-form", onsubmit: event => { event.preventDefault(); saveName(); } },
      el("label", {}, el("span", { class: "tg-stat-label" }, "Player name"), el("span", { class: "tg-profile-input-row" }, nameInput, nameCount)),
      el("button", { type: "submit", class: "tg-small-primary", id: "tg-profile-save" }, "Save name"));
    const avatarChoices = el("div", { class: "tg-avatar-grid", role: "group", "aria-label": "Choose your avatar" });
    for (const emoji of AVATARS) {
      avatarChoices.append(el("button", { type: "button", class: `tg-avatar-choice${profile.avatar === emoji ? " is-active" : ""}`, title: AVATAR_NAMES[emoji] || "Avatar", "aria-pressed": String(profile.avatar === emoji), "aria-label": `Avatar: ${AVATAR_NAMES[emoji] || "Game character"}`, onclick: () => { profile.avatar = emoji; saveProfile(); setTimeout(() => { if (dialogIsOpen("tg-stats-dialog")) renderStats(); if (dialogIsOpen("tg-hub-dialog")) renderHub(); }, 0); }, html: avatarSvg(emoji) }));
    }
    const colorChoices = el("div", { class: "tg-accent-row", role: "group", "aria-label": "Choose avatar color" });
    for (const color of AVATAR_COLORS) {
      colorChoices.append(el("button", { type: "button", class: `tg-accent-swatch${profile.color === color ? " is-active" : ""}`, style: { background: color }, "aria-pressed": String(profile.color === color), "aria-label": `Avatar color ${color}`, onclick: () => { profile.color = color; saveProfile(); setTimeout(() => { if (dialogIsOpen("tg-stats-dialog")) renderStats(); }, 0); } }));
    }
    body.append(el("section", { class: "tg-stats-section tg-profile-card", "aria-labelledby": "tg-profile-title" },
      el("div", { class: "tg-profile-head" },
        avatar,
        el("div", { class: "tg-profile-copy" }, el("h3", { id: "tg-profile-title" }, "Gaming profile", titleChip()), el("p", { class: "tg-muted-note" }, "Your name and avatar appear on this device only.")),
        el("div", { class: "tg-profile-name" }, nameForm, profileStatus)),
      el("div", { class: "tg-profile-options" },
        el("div", { class: "tg-field" }, el("span", {}, "Avatar"), avatarChoices),
        el("div", { class: "tg-field" }, el("span", {}, "Avatar color"), colorChoices))));

    // Live daily and weekly challenge progress from real activity.
    recordChallengeCompletions();
    const daily = dailyChallenge();
    const weekly = weeklyChallenge();
    const challengeRow = (challenge, label) => {
      const percent = Math.min(100, Math.round((challenge.value / challenge.goal) * 100));
      return el("article", { class: `tg-challenge${challenge.done ? " is-done" : ""}` },
        glyphSpan(challenge.icon, "tg-challenge-icon"),
        el("div", { class: "tg-challenge-copy" },
          el("span", { class: "tg-challenge-label" }, label),
          el("strong", {}, challenge.title),
          el("span", {}, challenge.desc),
          el("div", { class: "tg-achievement-progress", role: "progressbar", "aria-label": `${label} challenge progress`, "aria-valuemin": "0", "aria-valuemax": String(challenge.goal), "aria-valuenow": String(challenge.value) },
            el("span", { style: { width: `${percent}%` } })),
          el("span", { class: "tg-challenge-meta" }, challenge.done ? "Completed ✓" : `${challenge.value} / ${challenge.goal} ${challenge.unit}`)));
    };
    body.append(el("section", { class: "tg-stats-section" },
      el("h3", {}, "Daily & weekly challenges"),
      el("div", { class: "tg-challenge-grid" }, challengeRow(daily, "Today"), challengeRow(weekly, "This week")),
      el("p", { class: "tg-muted-note" }, `${s.dailyDone} daily and ${s.weeklyDone} weekly challenges completed on this device.`)));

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

    body.append(el("section", { class: "tg-stats-section", id: "tg-achievements-section" },
      el("h3", {}, `Achievements · ${unlockedCount} of ${ACHIEVEMENTS.length}`),
      el("p", { class: "tg-muted-note" }, "Grouped by category. Open the Arcade Passport for daily missions, weekly challenges, rewards and the trophy cabinet."),
      achievementGroups(m)));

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
      toast("Playtime statistics reset. Saved games, collections and Passport rewards are unchanged.");
    });
    body.append(el("div", { class: "tg-stats-footer" }, resetButton, el("span", { class: "tg-muted-note" }, "Stats, saved games and collections stay in this browser.")));
    restoreSheetView(dialog, sheetView);
  }

  // ---------------------------------------------------------------------------
  // Proxy client + dashboard.
  // ---------------------------------------------------------------------------
  const CORE = window.TurboProxyCore || null;
  const proxyCatalog = window.TurboProxyDestinations;
  const proxyByHost = proxyCatalog?.byHost instanceof Map ? proxyCatalog.byHost : new Map();
  const proxyList = proxyCatalog?.destinations || [];
  const PROXY_STATE_KEY = "plus:proxy-state";
  const proxyGateway = { checked: false, ok: false, at: 0, ms: 0, checking: false, error: "", policy: null, limits: new Map(), autoFailures: 0, nextAutoAt: 0 };
  let proxyData = CORE ? CORE.normalizeState(deviceStore.get(PROXY_STATE_KEY, null)) : null;
  let proxyBusy = false;
  let proxyTesting = new Set();
  let proxyUrlRequest = 0;
  let proxyTicker = null;
  let proxyGatewayPromise = null;
  let proxyGatewayController = null;
  let proxyMaintenanceTimer = null;
  let proxyHiddenAt = 0;
  let proxyPausedWhileOpen = false;
  let proxyNoticeTimer = null;
  let proxyLaunchStats = { ok: 0, fallback: 0, byType: CORE ? CORE.emptyResourceCounts() : {} };
  let proxyOfflineEvent = navigator.onLine === false;
  function proxyNetworkOnline() {
    return navigator.onLine !== false && !proxyOfflineEvent;
  }

  function saveProxyState(next) {
    if (!CORE) return;
    proxyData = CORE.normalizeState(next);
    deviceStore.set(PROXY_STATE_KEY, proxyData);
  }
  function proxyDestination(id) {
    return proxyList.find(entry => entry.id === id) || null;
  }
  function approvedDestination(raw) {
    if (!CORE) return null;
    const check = CORE.checkUrl(raw, proxyCatalog);
    return check.ok ? check.destination : null;
  }
  function proxyGatewayView(now = Date.now()) {
    return { checked: proxyGateway.checked, ok: proxyGateway.ok, checking: proxyGateway.checking, at: proxyGateway.at, ms: proxyGateway.ms, error: proxyGateway.error, online: proxyNetworkOnline() };
  }
  function proxyRouting(now = Date.now()) {
    if (!CORE) return null;
    return CORE.routingStatus(proxyData, proxyGatewayView(now), prefs.proxy, now);
  }
  function gameDialogIsOpen() {
    return Boolean(T.isGameOpen?.() || document.querySelector("#game-dialog")?.open);
  }
  function withTimeout(promise, ms) {
    let timer = 0;
    const wait = new Promise(resolve => { timer = setTimeout(resolve, ms); });
    return Promise.race([Promise.resolve(promise).catch(() => {}), wait]).finally(() => clearTimeout(timer));
  }
  function noteGatewayFailure(code, retryAfterSeconds = 0, at = Date.now()) {
    proxyGateway.checked = true;
    proxyGateway.ok = false;
    proxyGateway.at = at;
    proxyGateway.ms = 0;
    proxyGateway.error = code || "network_error";
    const retry = Number(retryAfterSeconds);
    const retryAfter = retry > 0 ? retry : 0;
    if (proxyData) saveProxyState(CORE.recordGatewayCheck(proxyData, { ok: false, checked: true, error: proxyGateway.error, retryAfterSeconds: retryAfter }, at));
    proxyGateway.autoFailures = Math.min((proxyGateway.autoFailures || 0) + 1, 6);
    const backoff = retryAfter > 0
      ? Math.min(retryAfter, 600) * 1000
      : Math.min(CORE.GATEWAY_BACKOFF_MAX_MS, CORE.GATEWAY_COOLDOWN_MS * (2 ** Math.min(proxyGateway.autoFailures - 1, 4)));
    proxyGateway.nextAutoAt = at + backoff;
  }
  async function checkGateway(force = false) {
    if (!CORE) return proxyGateway;
    const now = Date.now();
    if (!proxyNetworkOnline()) {
      if (!proxyGateway.checked) {
        proxyGateway.checked = true;
        proxyGateway.ok = false;
        proxyGateway.at = now;
        proxyGateway.ms = 0;
        proxyGateway.error = "network_error";
      }
      proxyAfterGatewayChange();
      return proxyGateway;
    }
    if (!force) {
      if (proxyGateway.checked && proxyGateway.ok && now - proxyGateway.at < CORE.GATEWAY_TTL_MS) return proxyGateway;
      if (proxyGateway.checked && !proxyGateway.ok) {
        const wait = Math.max(CORE.cooldownRemaining(proxyData, "gateway", now), Math.max(0, CORE.GATEWAY_COOLDOWN_MS - Math.max(0, now - proxyGateway.at)), proxyGateway.nextAutoAt ? Math.max(0, proxyGateway.nextAutoAt - now) : 0);
        if (wait > 0) return proxyGateway;
      }
    }
    if (proxyGatewayPromise) return proxyGatewayPromise;
    const before = proxyRouting(now);
    if (force) { proxyGateway.autoFailures = 0; proxyGateway.nextAutoAt = 0; }
    proxyGatewayPromise = (async () => {
      proxyGateway.checking = true;
      proxyAfterGatewayChange();
      const started = Date.now();
      let timedOut = false;
      const controller = new AbortController();
      proxyGatewayController = controller;
      const abortTimer = setTimeout(() => { timedOut = true; controller.abort(); }, 8000);
      try {
        const response = await fetch("/api/proxy?list=1", { headers: { Accept: "application/json" }, cache: force ? "no-store" : "default", signal: controller.signal });
        if (!response.ok) {
          const data = await response.json().catch(() => null);
          const headerRetry = Number(response.headers.get("Retry-After")) || Number(data?.retryAfter) || 0;
          const serverCode = typeof data?.error === "string" && CORE.explainError(data.error).code === data.error ? data.error : "";
          const code = serverCode || (response.status === 429 ? "rate_limited" : response.status >= 500 ? "gateway_unavailable" : "network_error");
          throw Object.assign(new Error(`HTTP ${response.status}`), { code, retryAfterSeconds: response.status === 429 ? Math.max(1, headerRetry || 60) : headerRetry });
        }
        const data = await response.json();
        if (data?.service !== "TurboGames Proxy Gateway" || !Array.isArray(data.destinations)) throw Object.assign(new Error("Unexpected reply"), { code: "network_error" });
        proxyGateway.checked = true;
        proxyGateway.ok = true;
        proxyGateway.at = Date.now();
        proxyGateway.ms = proxyGateway.at - started;
        proxyGateway.error = "";
        proxyGateway.policy = data.policy || null;
        proxyGateway.limits = new Map(data.destinations.map(entry => [entry.id, entry]));
        proxyGateway.autoFailures = 0;
        proxyGateway.nextAutoAt = 0;
        if (proxyData) saveProxyState(CORE.recordGatewayCheck(proxyData, { ok: true, checked: true, ms: proxyGateway.ms }, proxyGateway.at));
      } catch (error) {
        const code = timedOut || error?.name === "AbortError" ? "timeout" : error?.code || "network_error";
        if (proxyNetworkOnline()) {
          noteGatewayFailure(code, Number(error?.retryAfterSeconds) || 0, Date.now());
          if (code === "network_error" || code === "timeout") offlineDetectConnection();
        }
      } finally {
        clearTimeout(abortTimer);
        if (proxyGatewayController === controller) proxyGatewayController = null;
        proxyGateway.checking = false;
        proxyGatewayPromise = null;
      }
      proxyAfterGatewayChange(before);
      return proxyGateway;
    })();
    return proxyGatewayPromise;
  }
  function attrValue(value) {
    return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  const proxiedAttr = raw => {
    const encoded = encodeURIComponent(raw).replace(/['()!*~]/g, char => "%" + char.charCodeAt(0).toString(16).toUpperCase());
    return `${location.origin}/api/proxy?url=${encoded}`;
  };
  // Classic parser-blocking scripts keep their place in the page. A failed
  // proxied script writes its direct script at the same parser point, so the
  // next script still waits for it and no script runs twice. Styles, images
  // and media restore their direct address through the same error listener.
  const PROXY_BOOTSTRAP = `<script>(function(){
function clean(value){return String(value||"").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");}
function hostOf(node){try{return new URL(node.getAttribute("data-turbo-direct")).hostname.toLowerCase();}catch(e){return "";}}
function resourceOf(node){var tag=node.tagName;if(tag==="SCRIPT")return "script";if(tag==="IMG")return "image";if(tag==="AUDIO")return "audio";if(tag==="VIDEO")return "video";if(tag==="SOURCE"){var parent=node.parentElement;if(parent){if(parent.tagName==="AUDIO")return "audio";if(parent.tagName==="VIDEO")return "video";if(parent.tagName==="PICTURE")return "image";}return "other";}if(tag==="LINK"){var rel=String(node.getAttribute("rel")||"").toLowerCase();if(rel.indexOf("stylesheet")!==-1)return "style";if(rel.indexOf("icon")!==-1)return "image";var as=String(node.getAttribute("as")||"").toLowerCase();if(as==="script"||as==="style"||as==="image"||as==="audio"||as==="video"||as==="font")return as;return "other";}return "other";}
function counted(node){return node&&node.nodeType===1&&node.hasAttribute("data-turbo-counted");}
function report(kind,node,resource){try{var host=hostOf(node);if(!host)return;var cfg=window.__TURBOGAMES_CONFIG__;parent.postMessage({type:"turbogames:proxy",event:kind,host:host,resource:resource||resourceOf(node)},(cfg&&cfg.parentOrigin)||"*");}catch(e){}}
function isProxied(node){return node&&node.nodeType===1&&node.hasAttribute("data-turbo-proxy")&&node.hasAttribute("data-turbo-direct")&&!node.hasAttribute("data-turbo-fallback");}
window.__tgProxyLoad=function(node){if(!isProxied(node)||counted(node))return;node.setAttribute("data-turbo-counted","1");report("proxy-ok",node);};
window.__tgProxyDirect=function(node){if(!node||!node.getAttribute)return;var direct=node.getAttribute("data-turbo-direct");if(!direct||node.hasAttribute("data-turbo-fallback"))return;node.onerror=null;node.setAttribute("data-turbo-fallback","1");node.removeAttribute("data-turbo-proxy");report("fallback",node);document.write('<script src="'+clean(direct)+'"><\\/script>');};
window.__tgProxyFallback=function(node){
  if(!isProxied(node))return;
  var direct=node.getAttribute("data-turbo-direct");
  if(!direct)return;
  node.setAttribute("data-turbo-fallback","1");
  node.removeAttribute("data-turbo-proxy");
  report("fallback",node);
  if(node.tagName==="LINK"){node.href=direct;return;}
  var owner=node.tagName==="SOURCE"?node.parentElement:node;
  var media=owner&&(owner.tagName==="AUDIO"||owner.tagName==="VIDEO");
  var resume=media&&!owner.paused&&!owner.ended;
  var time=media?owner.currentTime:0;
  node.src=direct;
  if(!media)return;
  // Updating a child source alone leaves currentSrc pointing at the failed URL.
  if(owner!==node)owner.load();
  if(time>0)owner.addEventListener("loadedmetadata",function(){
    try{owner.currentTime=Math.min(time,owner.duration||time);}catch(e){}
  },{once:true});
  if(resume){
    var play=owner.play();
    if(play&&play.catch)play.catch(function(){});
  }
};
function proxiedSource(parent,current){var list=parent.querySelectorAll("source[data-turbo-proxy]");for(var i=0;i<list.length;i++){if(!list[i].hasAttribute("data-turbo-fallback")&&list[i].src===current)return list[i];}if(list.length===1&&!list[0].hasAttribute("data-turbo-fallback")&&/\\/api\\/proxy\\?/.test(current))return list[0];return null;}
document.addEventListener("load",function(event){var node=event.target;if(!node||!node.getAttribute||!node.hasAttribute)return;if(node.tagName==="SCRIPT"){if(!node.hasAttribute("data-turbo-fallback"))window.__tgProxyLoad(node);return;}if(node.tagName==="IMG"){if(isProxied(node)){window.__tgProxyLoad(node);return;}if(!counted(node)&&node.parentElement&&node.parentElement.tagName==="PICTURE"){var source=proxiedSource(node.parentElement,node.currentSrc||"");if(source&&!counted(source)){node.setAttribute("data-turbo-counted","1");source.setAttribute("data-turbo-counted","1");report("proxy-ok",source,"image");}}return;}if(node.tagName==="LINK"&&isProxied(node))window.__tgProxyLoad(node);},true);
function mediaLoaded(event){var node=event.target;if(!node||!node.getAttribute||!node.hasAttribute)return;if(node.tagName!=="AUDIO"&&node.tagName!=="VIDEO")return;if(counted(node))return;var type=node.tagName==="AUDIO"?"audio":"video";var target=null;if(isProxied(node)){target=node;}else{target=proxiedSource(node,node.currentSrc||"");}if(!target)return;node.setAttribute("data-turbo-counted","1");if(target!==node)target.setAttribute("data-turbo-counted","1");report("proxy-ok",target,type);}
document.addEventListener("loadeddata",mediaLoaded,true);
document.addEventListener("canplay",mediaLoaded,true);
document.addEventListener("error",function(event){var node=event.target;if(!node||!node.getAttribute||!node.hasAttribute||!isProxied(node))return;if(node.tagName==="SCRIPT")return;window.__tgProxyFallback(node);},true);
})();</script>`;
  function rewriteHtml(html) {
    if (!prefs.proxy || !CORE || !proxyData || typeof html !== "string" || !html) return html;
    if (!/<script|<link|<img|<source|<audio|<video/i.test(html)) return html;
    let changed = false;
    const allowed = destination => destination && CORE.canRouteHost(proxyData, proxyGateway, destination.host);
    // 1. Approved classic scripts keep their parser position. A failed proxy
    // load writes the direct script at the same point, in order, once.
    let output = html.replace(/<script\b([^>]*)>/gi, (match, attrs) => {
      if (/\bdata-turbo-/i.test(attrs)) return match;
      const srcMatch = attrs.match(/\bsrc\s*=\s*(["'])(https:\/\/[^"'\s>]+)\1/i);
      if (!srcMatch) return match;
      if (/\b(?:defer|async|nomodule)\b/i.test(attrs)) return match;
      const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      if (typeMatch) {
        const type = (typeMatch[1] || typeMatch[2] || typeMatch[3] || "").trim().toLowerCase();
        if (type && !/^(?:text|application)\/(?:x-)?javascript$/.test(type)) return match;
      }
      const rawUrl = srcMatch[2].replace(/&amp;/g, "&");
      const destination = approvedDestination(rawUrl);
      if (!allowed(destination)) return match;
      changed = true;
      const quoted = srcMatch[1];
      const newSrc = `src=${quoted}${attrValue(proxiedAttr(rawUrl))}${quoted}`;
      const rewritten = attrs.replace(srcMatch[0], () => newSrc) +
        ` data-turbo-proxy="1" data-turbo-direct="${attrValue(rawUrl)}" onload="window.__tgProxyLoad&&window.__tgProxyLoad(this)" onerror="window.__tgProxyDirect&&window.__tgProxyDirect(this)"`;
      return `<script${rewritten}>`;
    });
    // 2. Styles, images, audio, video and sources keep an error fallback.
    const attributePattern = /<(link|img|source|audio|video)\b([^>]*?)\s(src|href)\s*=\s*(["'])(https:\/\/[^"'\s>]+)\4([^>]*)>/gi;
    output = output.replace(attributePattern, (match, tag, before, attr, quote, url, after) => {
      if (/\bdata-turbo-proxy\b/i.test(match)) return match;
      const rawUrl = url.replace(/&amp;/g, "&");
      const destination = approvedDestination(rawUrl);
      if (!allowed(destination)) return match;
      if (tag === "link" && !/\brel\s*=\s*["']?(?:stylesheet|preload|icon|prefetch|modulepreload)\b/i.test(match)) return match;
      changed = true;
      return `<${tag} data-turbo-proxy="1" data-turbo-direct="${attrValue(rawUrl)}"${before} ${attr}=${quote}${attrValue(proxiedAttr(rawUrl))}${quote}${after}>`;
    });
    if (!changed) return html;
    const injectBootstrap = text => {
      const doctype = text.match(/^\uFEFF?\s*<!doctype[^>]*>/i);
      if (doctype) return text.slice(0, doctype[0].length) + PROXY_BOOTSTRAP + text.slice(doctype[0].length);
      const head = text.search(/<head\b[^>]*>/i);
      if (head !== -1) {
        const end = text.indexOf(">", head);
        return text.slice(0, end + 1) + PROXY_BOOTSTRAP + text.slice(end + 1);
      }
      return PROXY_BOOTSTRAP + text;
    };
    return injectBootstrap(output);
  }
  window.TurboProxy = Object.freeze({
    rewriteHtml,
    isApprovedUrl: url => Boolean(approvedDestination(url)),
    status: () => ({ checked: proxyGateway.checked, ok: proxyGateway.ok, at: proxyGateway.at, ms: proxyGateway.ms, error: proxyGateway.error, checking: proxyGateway.checking }),
    routingStatus: () => proxyRouting(),
    nextCheck: () => CORE ? CORE.gatewayCheckDue(proxyData, proxyGatewayView(), true, Date.now()) : null,
    ensureReady: options => ensureProxyReady(options),
    refreshGateway: force => checkGateway(force !== false),
    state: () => proxyData,
    destinations: proxyList
  });

  // Game frames report real file outcomes. A successful proxied script, style,
  // image or media file records its host, type and time once. A direct fallback
  // starts a short cooldown for that host.
  window.addEventListener("message", event => {
    const data = event.data;
    if (!CORE || !data || data.type !== "turbogames:proxy" || typeof data.host !== "string") return;
    const frame = document.getElementById("game-frame");
    if (!frame || event.source !== frame.contentWindow) return;
    const host = CORE.normalizeHost(data.host);
    if (!proxyByHost.has(host)) return;
    const kind = data.event === "fallback" ? "fallback" : data.event === "proxy-ok" ? "proxy-ok" : "";
    if (!kind) return;
    const at = Date.now();
    saveProxyState(CORE.noteRuntimeEvent(proxyData, { event: kind, host, resource: data.resource }, at));
    if (kind === "proxy-ok") {
      const type = CORE.normalizeResourceType(data.resource);
      proxyLaunchStats.ok += 1;
      proxyLaunchStats.byType[type] += 1;
    } else {
      proxyLaunchStats.fallback += 1;
    }
    updateLoadingProxyStatus();
    if (dialogIsOpen("tg-proxies-dialog")) syncProxyRuntimeUi(at);
  });

  function proxyTimeLabel(timestamp) {
    if (!timestamp) return "Never";
    try { return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }); } catch { return "—"; }
  }
  async function directProbe(destination) {
    if (!destination.probe) return { id: destination.id, ok: null, verified: false, status: 0, ms: 0, bytes: 0, type: "", checkedAt: Date.now(), error: null, note: "No test file" };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const started = performance.now();
    try {
      await fetch(destination.probe, { method: "HEAD", mode: "no-cors", cache: "no-store", signal: controller.signal });
      return { id: destination.id, ok: true, verified: false, status: 0, ms: Math.round(performance.now() - started), bytes: 0, type: "", checkedAt: Date.now(), error: null, note: "Direct host reachable; the browser cannot verify the file without the gateway." };
    } catch (error) {
      const timeout = error?.name === "AbortError";
      return { id: destination.id, ok: false, verified: false, status: 0, ms: Math.round(performance.now() - started), bytes: 0, type: "", checkedAt: Date.now(), error: timeout ? "timeout" : "network_error", note: timeout ? "Direct check timed out." : "Direct check was blocked or the device is offline." };
    } finally { clearTimeout(timer); }
  }
  async function testDestination(id, { fresh = true } = {}) {
    const destination = proxyDestination(id);
    if (!destination || !CORE) return null;
    if (proxyTesting.has(id)) return null;
    proxyTesting.add(id);
    syncProxyList();
    let result = null;
    try {
      if (!proxyGateway.checked) await checkGateway();
      if (proxyGateway.ok) {
        let response = null;
        try {
          response = await fetch(`/api/proxy?check=${encodeURIComponent(id)}${fresh ? "&fresh=1" : ""}`, { headers: { Accept: "application/json" }, cache: "no-store" });
        } catch { response = null; }
        if (response && response.ok) {
          const data = await response.json().catch(() => null);
          if (data && data.result && typeof data.result === "object") result = { ...data.result, id, verified: data.result.verified === true };
        } else if (response) {
          const data = await response.json().catch(() => null);
          const retryAfter = Math.max(1, Number(response.headers.get("Retry-After")) || Number(data?.retryAfter) || 60);
          if (response.status === 429 || data?.error === "rate_limited") {
            result = { id, ok: false, verified: false, status: 429, ms: 0, bytes: 0, type: "", checkedAt: Date.now(), error: "rate_limited", retryAfterSeconds: retryAfter, note: `Too many requests. Retry in ${retryAfter} seconds.` };
          } else if (data && typeof data.error === "string") {
            const explanation = CORE.explainError(data.error, { upstreamStatus: data.upstreamStatus || response.status, retryAfter: data.retryAfter });
            result = { id, ok: false, verified: false, status: response.status, ms: 0, bytes: 0, type: "", checkedAt: Date.now(), error: explanation.code, note: explanation.text };
          }
        }
        if (!result) {
          const direct = await directProbe(destination);
          result = { ...direct, note: direct.ok ? "Gateway test failed. Direct host reachable, but the file is not verified." : "Gateway test failed. " + direct.note };
        }
      } else {
        result = await directProbe(destination);
      }
      saveProxyState(CORE.recordProbe(proxyData, result, Date.now()));
    } finally {
      proxyTesting.delete(id);
      renderProxies();
    }
    return result;
  }
  async function runAllProbes() {
    if (proxyBusy || !CORE) return;
    proxyBusy = true;
    renderProxies();
    try {
      if (!proxyGateway.checked) await checkGateway();
      const now = Date.now();
      const targets = proxyList.filter(destination => CORE.cooldownRemaining(proxyData, destination.id, now) === 0);
      if (!targets.length) {
        toast("Every destination is in a retry cooldown. Wait for a countdown, then test again.", { tone: "warn" });
        return;
      }
      if (proxyGateway.ok) {
        let response = null;
        try {
          response = await fetch("/api/proxy?check=all&fresh=1", { headers: { Accept: "application/json" }, cache: "no-store" });
        } catch { response = null; }
        if (response && response.ok) {
          const data = await response.json().catch(() => null);
          if (data && Array.isArray(data.results)) {
            let next = proxyData;
            for (const entry of data.results) {
              if (!entry || typeof entry !== "object" || !proxyDestination(entry.id)) continue;
              next = CORE.recordProbe(next, { ...entry, verified: entry.verified === true }, Date.now());
            }
            saveProxyState(next);
            return;
          }
        }
        if (response && response.status === 429) {
          const retryAfter = Math.max(1, Number(response.headers.get("Retry-After")) || 60);
          toast(`Too many tests. Try again in ${retryAfter} seconds. Games keep loading directly meanwhile.`, { tone: "warn" });
          return;
        }
        // Gateway failed during the test: report it and use unverified direct checks.
        const failureAt = Date.now();
        const before = proxyRouting(failureAt);
        noteGatewayFailure("network_error", 0, failureAt);
        proxyAfterGatewayChange(before);
      }
      const results = await Promise.all(targets.map(destination => directProbe(destination)));
      let next = proxyData;
      for (const result of results) {
        next = CORE.recordProbe(next, { ...result, note: result.ok ? "Gateway unavailable. Direct host reachable, but the file is not verified." : "Gateway unavailable. " + result.note }, Date.now());
      }
      saveProxyState(next);
    } finally {
      proxyBusy = false;
      renderProxies();
    }
  }
  async function checkUrlThroughGateway(raw, destination) {
    let result;
    const started = performance.now();
    if (!proxyGateway.checked) await checkGateway();
    if (proxyGateway.ok) {
      try {
        const response = await fetch(`/api/proxy?url=${encodeURIComponent(raw)}`, { method: "HEAD", cache: "no-store" });
        const ms = Math.round(performance.now() - started);
        if (response.ok) {
          const type = response.headers.get("Content-Type") || "file";
          const verifiedBy = response.headers.get("X-Turbo-Proxy-Destination") || destination.name;
          result = { tone: "good", text: `Gateway verified ${type} from ${verifiedBy}: HTTP ${response.status} in ${CORE.formatMs(ms)}. This checks one file, not the whole game.` };
        } else {
          const data = await response.json().catch(() => null);
          const code = data?.error || (response.status === 429 ? "rate_limited" : "upstream_status");
          const explanation = CORE.explainError(code, { upstreamStatus: data?.upstreamStatus || response.status, retryAfter: Number(response.headers.get("Retry-After")) || data?.retryAfter });
          result = { tone: "bad", text: `${explanation.text} (Gateway HTTP ${response.status}, ${CORE.formatMs(ms)}.)` };
          if (code === "rate_limited") {
            const retryAfter = Math.max(1, Number(response.headers.get("Retry-After")) || data?.retryAfter || 60);
            const next = CORE.normalizeState(proxyData);
            next.cooldowns[destination.id] = { until: Date.now() + retryAfter * 1000, reason: "rate_limited" };
            saveProxyState(next);
          }
        }
      } catch {
        result = { tone: "bad", text: `${CORE.explainError("network_error").text} The game will use the direct address instead.` };
      }
    } else {
      const direct = await directProbe(destination);
      result = direct.ok
        ? { tone: "", text: `The gateway is not reachable. The direct host answered in ${CORE.formatMs(direct.ms)}, but the browser cannot verify the file without the gateway. The game will use the direct address.` }
        : { tone: "bad", text: `The gateway is not reachable, and the direct check failed: ${direct.note}` };
    }
    return result;
  }

  function syncProxyRow(row, destination, now) {
    if (!row || !CORE) return;
    const view = CORE.destinationView(proxyData, destination, now);
    const testing = proxyTesting.has(destination.id);
    const pill = row.querySelector(".tg-status-pill");
    const label = row.querySelector(".tg-status-label");
    const detail = row.querySelector(".tg-proxy-detail");
    const meta = row.querySelector(".tg-proxy-meta");
    const button = row.querySelector("[data-proxy-test]");
    if (pill && label) {
      pill.className = `tg-status-pill is-${testing ? "checking" : view.status}`;
      label.textContent = testing ? "Testing…" : view.label;
    }
    if (detail) detail.textContent = view.detail;
    if (meta) {
      const probe = view.probe;
      const bits = [];
      if (probe?.ms) bits.push(`Response ${CORE.formatMs(probe.ms)}`);
      if (probe?.bytes) bits.push(`${CORE.formatBytes(probe.bytes)} sampled`);
      bits.push(`Last success: ${view.lastSuccessAt ? CORE.formatRelative(view.lastSuccessAt, now) : "Never"}`);
      if (probe?.checkedAt) bits.push(`Checked ${CORE.formatRelative(probe.checkedAt, now)}${probe.cached ? " (cached)" : ""}`);
      meta.textContent = bits.join(" · ");
    }
    if (button) {
      const cooling = view.cooldownMs > 0;
      button.disabled = testing || cooling || proxyBusy;
      button.textContent = testing ? "Testing…" : cooling ? `Retry in ${CORE.formatSeconds(view.cooldownMs)}` : "Test";
      button.setAttribute("aria-label", cooling ? `Retry ${destination.name} in ${CORE.formatSeconds(view.cooldownMs)}` : `Test ${destination.name}`);
    }
  }
  function syncProxyList() {
    if (!CORE) return;
    const now = Date.now();
    for (const destination of proxyList) {
      const row = document.querySelector(`[data-proxy-row="${destination.id}"]`);
      if (row) syncProxyRow(row, destination, now);
    }
    const totals = CORE.summarizeDestinations(proxyData, proxyList, now);
    const summary = document.querySelector("#tg-proxy-totals");
    if (summary) summary.textContent = `${totals.working} working · ${totals.failed + totals.cooldown} need attention · ${totals.untested + totals.unverified} not tested`;
    const testAll = document.querySelector("#tg-proxy-test-all");
    if (testAll) {
      testAll.disabled = proxyBusy || proxyTesting.size > 0;
      testAll.textContent = proxyBusy ? "Testing…" : "Test all";
    }
    syncProxyRoutingUi(now);
  }
  function updateProxyTicker() {
    if (!CORE) return;
    if (!dialogIsOpen("tg-proxies-dialog")) { stopProxyTicker(); return; }
    syncProxyList();
  }
  function startProxyTicker() {
    if (proxyTicker) return;
    proxyTicker = setInterval(updateProxyTicker, 1000);
  }
  function stopProxyTicker() {
    if (proxyTicker) { clearInterval(proxyTicker); proxyTicker = null; }
  }
  document.querySelector("#tg-proxies-dialog")?.addEventListener("close", stopProxyTicker);

  function proxyRuntimeText() {
    if (!CORE || !proxyData) return "";
    const runtime = proxyData.runtime;
    const breakdown = CORE.formatResourceCounts(runtime.byType);
    if (!runtime.proxyOk && !runtime.fallbacks) return "No proxied game files have loaded in this browser yet. When a proxied script, stylesheet, image or media file fails, the game loads its direct address once and in order.";
    const parts = [`Proxied files loaded: ${runtime.proxyOk}${breakdown ? ` (${breakdown})` : ""}.`, `Direct fallbacks used: ${runtime.fallbacks}.`];
    if (runtime.lastOk) parts.push(`Last proxied file: ${runtime.lastOk.host} at ${proxyTimeLabel(runtime.lastOk.at)}.`);
    if (runtime.lastFallback) parts.push(`Last fallback: ${runtime.lastFallback.host} at ${proxyTimeLabel(runtime.lastFallback.at)}.`);
    return parts.join(" ");
  }
  function proxyDiagnosticText(now = Date.now()) {
    if (!CORE || !proxyData) return "";
    return CORE.buildDiagnostics({
      state: proxyData,
      destinations: proxyList,
      gateway: { checked: proxyGateway.checked, ok: proxyGateway.ok, checking: proxyGateway.checking, at: proxyGateway.at, ms: proxyGateway.ms, error: proxyGateway.error, policy: proxyGateway.policy, preference: prefs.proxy, online: proxyNetworkOnline() },
      now,
      page: location.origin + location.pathname,
      userAgent: navigator.userAgent,
      online: proxyNetworkOnline()
    });
  }
  function updateLoadingProxyStatus() {
    const node = document.querySelector("#loading-proxy-status");
    if (!node) return;
    if (!prefs.proxy || (!proxyLaunchStats.ok && !proxyLaunchStats.fallback)) {
      node.hidden = true;
      node.textContent = "";
      return;
    }
    const breakdown = CORE ? CORE.formatResourceCounts(proxyLaunchStats.byType) : "";
    node.hidden = false;
    node.textContent = `Proxied files: ${proxyLaunchStats.ok}${breakdown ? ` (${breakdown})` : ""} · Direct fallbacks: ${proxyLaunchStats.fallback}`;
  }
  function resetLoadingProxyStatus() {
    proxyLaunchStats = { ok: 0, fallback: 0, byType: CORE ? CORE.emptyResourceCounts() : {} };
    updateLoadingProxyStatus();
  }
  function positionPlayerProxyNote() {
    const note = document.querySelector("#player-proxy-note");
    if (!note || note.hidden) return;
    const surface = document.querySelector("#player-surface");
    const bar = document.querySelector("#game-dialog .dialog-bar");
    if (!surface || !bar) return;
    const surfaceRect = surface.getBoundingClientRect();
    let top = bar.getBoundingClientRect().bottom - surfaceRect.top + 8;
    const status = document.querySelector("#player-status");
    if (status && status.textContent.trim()) {
      const statusRect = status.getBoundingClientRect();
      if (statusRect.height > 0) top = Math.max(top, statusRect.bottom - surfaceRect.top + 6);
    }
    note.style.top = `${Math.round(top)}px`;
  }
  function updatePlayerProxyNote(now = Date.now(), recovered = false) {
    const note = document.querySelector("#player-proxy-note");
    if (!note || !CORE) return;
    clearTimeout(proxyNoticeTimer);
    proxyNoticeTimer = null;
    if (!prefs.proxy) { note.hidden = true; note.textContent = ""; proxyPausedWhileOpen = false; return; }
    const routing = proxyRouting(now);
    if (!routing || !gameDialogIsOpen()) { note.hidden = true; note.textContent = ""; return; }
    if (routing.paused) {
      const loadingNode = document.querySelector("#player-loading");
      const playing = Boolean(loadingNode?.hidden);
      if (playing && !["checking", "unchecked"].includes(routing.state)) proxyPausedWhileOpen = true;
      note.hidden = false;
      note.className = "player-proxy-note is-paused";
      const wait = routing.cooldownMs > 0 ? ` Next check in ${CORE.formatSeconds(routing.cooldownMs)}.` : routing.state === "checking" ? " Checking now…" : "";
      note.textContent = `${routing.label}. Games load directly meanwhile.${wait}`;
      positionPlayerProxyNote();
      return;
    }
    if (routing.active && recovered && proxyPausedWhileOpen) {
      proxyPausedWhileOpen = false;
      note.hidden = false;
      note.className = "player-proxy-note is-recovered";
      note.textContent = "Proxy routing is active again. Restart the game to route its files. Saves are kept.";
      positionPlayerProxyNote();
      proxyNoticeTimer = setTimeout(() => {
        const current = document.querySelector("#player-proxy-note");
        if (current) { current.hidden = true; current.textContent = ""; }
      }, 12000);
      return;
    }
    note.hidden = true;
    note.textContent = "";
    if (routing.state === "off") proxyPausedWhileOpen = false;
  }
  function proxyUiModel(now = Date.now(), testing = false) {
    const routing = proxyRouting(now) || { active: false, paused: false, state: "off", label: "Routing off", detail: "", cooldownMs: 0 };
    const offline = !proxyNetworkOnline();
    const online = proxyGateway.ok && !offline;
    const checking = testing || proxyGateway.checking || (!proxyGateway.checked && !offline);
    const plan = CORE ? CORE.gatewayCheckDue(proxyData, proxyGatewayView(now), true, now) : { due: false, reason: "", waitMs: 0 };
    let waitMs = 0;
    if (proxyGateway.checking) waitMs = 0;
    else if (proxyGateway.checked && !proxyGateway.ok) waitMs = Math.max(plan.waitMs || 0, proxyGateway.nextAutoAt ? Math.max(0, proxyGateway.nextAutoAt - now) : 0, CORE ? CORE.cooldownRemaining(proxyData, "gateway", now) : 0);
    else if (online) waitMs = plan.waitMs || 0;
    let nextText;
    if (!prefs.proxy) nextText = "Routing is off. Turn it on to use the gateway.";
    else if (proxyGateway.checking) nextText = "Checking the gateway now…";
    else if (routing.state === "offline") nextText = "Resumes automatically when the connection returns";
    else if (routing.active) nextText = waitMs > 0 ? `Next automatic check in ${CORE.formatSeconds(waitMs)}` : "Automatic checks stay on";
    else if (waitMs > 0) nextText = `Next automatic check in ${CORE.formatSeconds(waitMs)}`;
    else if (plan.due || proxyGateway.nextAutoAt) nextText = "Automatic check starting now";
    else nextText = "Automatic checks stay on";
    const gatewayLabel = offline && !online ? "Offline" : online ? "Gateway online" : checking ? "Checking gateway…" : "Gateway unavailable";
    const gatewayTone = online ? "online" : checking && !offline ? "checking" : "offline";
    const routingTone = routing.active ? "online" : routing.state === "off" ? "off" : routing.state === "checking" || routing.state === "unchecked" ? "checking" : "offline";
    let intro;
    if (checking && !online) intro = offline ? "This device is offline. Games load directly until the connection returns." : "Checking the gateway on this site. This uses one small cached request.";
    else if (prefs.proxy) {
      if (routing.active) intro = `The gateway answered in ${CORE.formatMs(proxyGateway.ms)}. Routing is active for approved game files from the hosts below. If a proxied file fails, the game loads the direct address instead.`;
      else intro = `${routing.label}. ${routing.detail}`;
    } else if (online) intro = `The gateway answered in ${CORE.formatMs(proxyGateway.ms)}. It relays only approved game files from the hosts below. Routing is off, so games load directly.`;
    else intro = `${CORE.explainError(proxyGateway.error || "network_error").text} Games load directly from their original sources until the gateway returns.`;
    return { routing, online, offline, checking, plan, waitMs, nextText, gatewayLabel, gatewayTone, routingTone, intro };
  }
  function syncProxyRoutingUi(now = Date.now()) {
    if (!CORE || !proxyData) return;
    const ui = proxyUiModel(now, proxyBusy);
    const routing = ui.routing;
    const setText = (selector, text) => {
      const node = document.querySelector(selector);
      if (node && node.textContent !== text) node.textContent = text;
    };
    const banner = document.querySelector(".tg-proxy-banner");
    if (banner) {
      banner.classList.toggle("is-online", ui.online);
      banner.classList.toggle("is-offline", !ui.online && (proxyGateway.checked || ui.offline));
    }
    const gatewayPill = document.querySelector("#tg-proxy-gateway-pill");
    if (gatewayPill) gatewayPill.className = `tg-status-pill is-${ui.gatewayTone}`;
    setText("#tg-proxy-gateway-pill .tg-status-label", ui.gatewayLabel);
    setText("#tg-proxy-gateway-intro", ui.intro);
    const routingBlock = document.querySelector("#tg-proxy-routing");
    if (routingBlock) routingBlock.className = `tg-proxy-routing is-${routing.state}`;
    const routingPill = document.querySelector("#tg-proxy-routing-pill");
    if (routingPill) routingPill.className = `tg-status-pill is-${ui.routingTone}`;
    setText("#tg-proxy-routing-pill .tg-status-label", routing.label);
    setText("#tg-proxy-routing-next", ui.nextText);
    setText("#tg-proxy-routing-detail", routing.detail);
    setText("#tg-proxy-routing-cell", routing.label);
    const lastSuccess = proxyData.lastSuccess.gateway || proxyData.lastGatewayOkAt;
    setText("#tg-proxy-last-success", lastSuccess ? `${proxyTimeLabel(lastSuccess)} · ${CORE.formatRelative(lastSuccess, now)}` : "Never on this device");
    setText("#tg-proxy-last-reply", proxyGateway.at ? `${proxyTimeLabel(proxyGateway.at)} · ${ui.online ? CORE.formatMs(proxyGateway.ms) : "failed"}` : "Not checked yet");
    setText("#tg-proxy-preference", prefs.proxy ? "Proxy on · direct fallback ready" : "Direct only");
    const paused = document.querySelector("#tg-proxy-paused");
    if (paused) {
      paused.hidden = !routing.paused;
      paused.textContent = routing.paused ? `${routing.label}. ${routing.detail}${routing.state === "unavailable" ? "" : ` ${ui.nextText}.`}` : "";
    }
    const recheck = document.querySelector("#tg-proxy-recheck");
    if (recheck) {
      recheck.disabled = ui.checking || proxyGateway.checking;
      recheck.textContent = proxyGateway.checking ? "Checking…" : "Recheck gateway";
    }
    setText("#tg-proxy-runtime-summary", proxyRuntimeText());
  }
  function syncProxyRuntimeUi(now = Date.now()) {
    if (!CORE || !proxyData) return;
    syncProxyRoutingUi(now);
    const report = document.querySelector("#tg-proxy-report-text");
    if (report) report.value = proxyDiagnosticText(now);
  }
  function proxyAfterGatewayChange(before = null) {
    if (!CORE) return;
    const now = Date.now();
    const current = proxyRouting(now);
    const recovered = Boolean(before && !before.active && current?.active && before.state !== "off");
    updatePlayerProxyNote(now, recovered);
    syncProxyRoutingUi(now);
    if (recovered) {
      const report = document.querySelector("#tg-proxy-report-text");
      if (report) report.value = proxyDiagnosticText(now);
    }
    if (before && (before.active !== current?.active || before.state !== current?.state)) {
      window.dispatchEvent(new CustomEvent("turbo:proxy-routing", { detail: { status: current } }));
    }
  }
  async function ensureProxyReady({ timeoutMs = 2500 } = {}) {
    if (!CORE) return null;
    if (!prefs.proxy || !proxyNetworkOnline()) { updatePlayerProxyNote(); return proxyRouting(); }
    const now = Date.now();
    const plan = CORE.gatewayCheckDue(proxyData, proxyGatewayView(now), true, now);
    if (proxyGatewayPromise) {
      await withTimeout(proxyGatewayPromise, timeoutMs);
    } else if (plan.due) {
      proxyGateway.nextAutoAt = 0;
      await withTimeout(checkGateway(true), timeoutMs);
    }
    const routing = proxyRouting();
    updatePlayerProxyNote();
    return routing;
  }
  function proxyMaintenance(force = false) {
    if (!CORE) return;
    if (!prefs.proxy) { updatePlayerProxyNote(); syncProxyRoutingUi(); return; }
    if (document.hidden && !force) return;
    if (!proxyNetworkOnline()) { updatePlayerProxyNote(); syncProxyRoutingUi(); return; }
    const now = Date.now();
    const plan = CORE.gatewayCheckDue(proxyData, proxyGatewayView(now), true, now);
    if (!force) {
      if (!plan.due) { syncProxyRoutingUi(now); return; }
      if (proxyGateway.nextAutoAt && now < proxyGateway.nextAutoAt) { syncProxyRoutingUi(now); return; }
    } else {
      proxyGateway.nextAutoAt = 0;
      proxyGateway.autoFailures = 0;
    }
    syncProxyRoutingUi(now);
    checkGateway(force);
  }

  function renderProxies() {
    const body = $("#tg-proxies-body");
    if (!body) return;
    if (!CORE) {
      body.replaceChildren(el("p", { class: "tg-muted-note" }, "The proxy dashboard files did not load. Games still load directly from their original sources."));
      return;
    }
    // A probe can finish between pointerdown and pointerup. Keep interactive
    // elements mounted so an update cannot drop a click or interrupt typing.
    if (!$("#tg-proxy-toggle", body)) buildProxyPanel(body);
    syncProxyList();
    const toggle = $("#tg-proxy-toggle", body);
    if (!toggle.disabled) toggle.checked = prefs.proxy;
    for (const destination of proxyList) {
      const purpose = $(`[data-proxy-row="${destination.id}"] .tg-proxy-purpose`, body);
      const serverLimit = proxyGateway.limits.get(destination.id)?.limitMb;
      const limit = Number.isFinite(serverLimit) ? serverLimit : Math.min(destination.limitMb || 8, Number(proxyGateway.policy?.maxFileMb) || 8);
      purpose.textContent = `${destination.purpose} · files up to ${limit} MB`;
    }
    const policy = proxyGateway.policy;
    $("#tg-proxy-limits", body).textContent = `Limits: files up to ${policy?.maxFileMb || 8} MB, ${policy?.timeoutSeconds || 7.5} seconds per request, ${policy?.redirects ?? 2} redirects, ${policy?.perIpPerMinute || 90} file requests per minute per visitor and ${policy?.probesPerIpPerMinute || 12} tests per minute. Extra load is refused with HTTP 429 and a Retry-After time.`;
    $("#tg-proxy-report-text", body).value = proxyDiagnosticText();
  }

  function buildProxyPanel(body) {
    const banner = el("section", { class: "tg-proxy-banner" },
      el("div", { class: "tg-proxy-banner-head" },
        el("span", { class: "tg-status-pill", id: "tg-proxy-gateway-pill" },
          el("span", { class: "tg-status-dot", "aria-hidden": "true" }),
          el("span", { class: "tg-status-label" })),
        el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-proxy-recheck" })),
      el("p", { id: "tg-proxy-gateway-intro" }),
      el("div", { class: "tg-proxy-routing", id: "tg-proxy-routing" },
        el("div", { class: "tg-proxy-routing-head" },
          el("span", { class: "tg-status-pill", id: "tg-proxy-routing-pill" },
            el("span", { class: "tg-status-dot", "aria-hidden": "true" }),
            el("span", { class: "tg-status-label" })),
          el("span", { class: "tg-proxy-routing-next", id: "tg-proxy-routing-next" })),
        el("p", { class: "tg-proxy-routing-detail", id: "tg-proxy-routing-detail" })),
      el("dl", { class: "tg-proxy-status-grid" },
        el("div", {}, el("dt", {}, "Last successful connection"), el("dd", { id: "tg-proxy-last-success" })),
        el("div", {}, el("dt", {}, "Last gateway reply"), el("dd", { id: "tg-proxy-last-reply" })),
        el("div", {}, el("dt", {}, "Saved routing preference"), el("dd", { id: "tg-proxy-preference" })),
        el("div", {}, el("dt", {}, "Proxy routing now"), el("dd", { id: "tg-proxy-routing-cell" }))));
    body.append(banner);

    const toggle = el("input", { type: "checkbox", id: "tg-proxy-toggle" });
    toggle.addEventListener("change", async () => {
      if (toggle.checked) {
        toggle.disabled = true;
        try {
          const result = await checkGateway(true);
          prefs.proxy = result.ok;
          if (result.ok) {
            offlineDetectConnection();
            toast("Proxy routing is saved on for approved game files. Direct fallback stays ready.", { icon: "🛡️" });
          } else {
            toast("The proxy gateway is not reachable here. Games still load directly.", { tone: "warn" });
          }
        } finally {
          toggle.disabled = false;
          toggle.checked = prefs.proxy;
        }
      } else {
        prefs.proxy = false;
        toast("Proxy routing is off. Games load directly from their original sources.");
      }
      savePrefs();
      updatePlayerProxyNote();
      renderProxies();
    });
    body.append(el("div", { class: "tg-proxy-toggle-row" },
      el("label", { class: "tg-switch", for: "tg-proxy-toggle" }, toggle, el("span", { class: "tg-switch-track", "aria-hidden": "true" }),
        el("span", { class: "tg-switch-copy" },
          el("strong", {}, "Route approved game files through the proxy"),
          el("span", {}, "Classic scripts, styles, images, fonts, media and game data from the approved hosts. A failed proxied script loads its direct address at the same point in the page. Deferred, module and async scripts, local games, saves and accounts stay direct. Saved on this device."))),
      el("p", { class: "tg-proxy-warning", id: "tg-proxy-paused", hidden: true })));

    const listHead = el("div", { class: "tg-proxy-list-head" },
      el("div", {},
        el("h3", {}, "Approved destinations"),
        el("p", { class: "tg-proxy-totals", id: "tg-proxy-totals" })),
      el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-proxy-test-all" }));
    const list = el("div", { class: "tg-proxy-list", id: "tg-proxy-list" });
    for (const destination of proxyList) {
      const row = el("div", { class: "tg-proxy-row", dataset: { destination: destination.id, proxyRow: destination.id } },
        el("div", { class: "tg-proxy-row-main" },
          el("strong", {}, destination.name),
          el("span", { class: "tg-proxy-host" }, destination.host),
          el("span", { class: "tg-proxy-purpose" }),
          el("span", { class: "tg-proxy-detail" }),
          el("span", { class: "tg-proxy-meta" })),
        el("span", { class: "tg-status-pill" },
          el("span", { class: "tg-status-dot", "aria-hidden": "true" }),
          el("span", { class: "tg-status-label" })),
        el("button", { type: "button", class: "tg-small-ghost tg-proxy-test", dataset: { proxyTest: destination.id } }));
      list.append(row);
    }
    body.append(el("section", { class: "tg-proxy-section" },
      listHead,
      el("p", { class: "tg-proxy-note" }, "A destination shows Working only after the gateway fetched real file bytes with an allowed file type. A gateway reply alone is not enough. When the gateway is offline, direct checks show as Not verified because the browser cannot read the file."),
      list));

    // URL checker
    const form = el("form", { class: "tg-proxy-check-form", noValidate: true });
    const input = el("input", { type: "url", placeholder: "Paste an approved file URL to check it", "aria-label": "Check an approved URL", autocomplete: "off", spellcheck: false });
    const result = el("p", { class: "tg-proxy-check-result", id: "tg-proxy-url-result", role: "status", "aria-live": "polite" });
    function displayResult({ text, tone }) {
      result.textContent = text;
      result.className = `tg-proxy-check-result${tone ? " is-" + tone : ""}`;
    }
    input.addEventListener("input", () => {
      proxyUrlRequest++;
      displayResult({ text: "" });
    });
    form.append(el("label", { class: "tg-field" }, el("span", {}, "Check a URL before loading"), input), el("button", { type: "submit", class: "tg-small-primary" }, "Check URL"));
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const request = ++proxyUrlRequest;
      const raw = input.value.trim();
      const check = CORE.checkUrl(raw, proxyCatalog);
      if (!raw || !check.ok) {
        displayResult({ tone: "bad", text: check.explanation.text });
        input.focus();
        input.select();
        return;
      }
      displayResult({ text: "Checking file…" });
      const answer = await checkUrlThroughGateway(raw, check.destination);
      if (request === proxyUrlRequest) displayResult(answer);
      renderProxies();
    });
    body.append(el("section", { class: "tg-proxy-section" }, el("h3", {}, "URL checker"), form, result));

    // Automatic recovery summary
    body.append(el("section", { class: "tg-proxy-section tg-proxy-recovery" },
      el("h3", {}, "Automatic recovery"),
      el("p", { class: "tg-proxy-note", id: "tg-proxy-runtime-summary" }, proxyRuntimeText())));

    // Diagnostic report
    const reportArea = el("textarea", { class: "tg-proxy-report-text", id: "tg-proxy-report-text", readonly: true, rows: 7, "aria-label": "Diagnostic report" });
    const reportStatus = el("p", { class: "tg-proxy-check-result", id: "tg-proxy-report-status", role: "status", "aria-live": "polite" }, "");
    const copyReport = el("button", { type: "button", class: "tg-small-primary", id: "tg-proxy-copy-report" }, "Copy report");
    copyReport.addEventListener("click", async () => {
      const text = reportArea.value;
      const ok = await copyText(text);
      reportStatus.className = `tg-proxy-check-result ${ok ? "is-good" : "is-bad"}`;
      reportStatus.textContent = ok ? "Diagnostic report copied. It has no IP address, cookie or login data." : "Copy was blocked. Select the report text above and copy it manually.";
    });
    body.append(el("section", { class: "tg-proxy-section tg-proxy-diagnostics" },
      el("div", { class: "tg-proxy-list-head" }, el("h3", {}, "Diagnostic report"), copyReport),
      el("p", { class: "tg-proxy-note" }, "Share this report when you ask for help. It lists status, times, error codes and hosts. It does not include IP addresses, cookies, logins or full file URLs."),
      reportArea,
      reportStatus));

    // Troubleshooting
    body.append(el("details", { class: "tg-proxy-section tg-proxy-help" },
      el("summary", {}, "Connection troubleshooting"),
      el("ol", {},
        el("li", {}, "Check that this device is online, then press Recheck gateway. A green gateway is separate from each destination's Working status."),
        el("li", {}, "Press Test all. A destination shows Working only after a real file check. Not verified means the browser reached the host but could not read the file."),
        el("li", {}, "A red destination may be blocked on your network or down at the source. Let the file load directly: the game uses the direct address automatically."),
        el("li", {}, "Too many requests shows a countdown. The gateway limits tests and files per visitor and per server instance to keep hosting costs low. Games still load directly during a cooldown."),
        el("li", {}, "Unsupported file type, file too large or blocked redirect means the file is outside the safe gateway rules. It loads from its original address."),
        el("li", {}, "Turn routing off to compare. If a game works only with routing off, copy the diagnostic report and share it."),
        el("li", {}, "Routing paused means no new game file is sent through the gateway. It resumes automatically after a successful check at startup, when you return to the page, when the network reconnects, or every 5 minutes while routing is on. A game opened during a pause loads directly; restart it after routing recovers to route its files."),
        el("li", {}, "Counts: each successful proxied script, stylesheet, image, audio or video file is counted once. Direct fallbacks count proxied files that failed and switched to the direct address."))));

    // Technical limits
    body.append(el("section", { class: "tg-proxy-section tg-proxy-about" },
      el("h3", {}, "What the gateway supports"),
      el("ul", {},
        el("li", {}, "Supported files: classic JavaScript, CSS, PNG, JPEG, WebP, GIF, AVIF and ICO images, web fonts, audio, video, WebAssembly and JSON game data from the approved hosts above. ROM archives pass only from Internet Archive."),
        el("li", {}, "Not supported: HTML, XHTML, XML, SVG, Flash SWF, PDF, programs and extensionless or traversal URLs. Deferred, module and async scripts keep their direct address."),
        el("li", { id: "tg-proxy-limits" }),
        el("li", {}, "Safe recovery: a failed proxied classic script loads its direct address at the same parser point, executes once, and later scripts still wait for it. Failed styles, images and media restore their direct addresses."),
        el("li", {}, "Security: HTTPS only, approved public hosts only, private networks blocked, cookies and credentials dropped, redirects re-checked, origin headers stripped, and every reply has nosniff plus a sandbox policy. Remote documents cannot run under the TurboGames origin."),
        el("li", {}, "Cost protection: sandboxed game frames and same-origin pages only, per-visitor and warm-instance minute and daily budgets, a hard size ceiling, short timeouts, verified probe cache and edge caching. Direct loading always works if the gateway is off or offline."))));

    $("#tg-proxy-recheck", body)?.addEventListener("click", async () => {
      proxyGateway.checked = false;
      proxyGateway.autoFailures = 0;
      proxyGateway.nextAutoAt = 0;
      renderProxies();
      await checkGateway(true);
      renderProxies();
    });
    $("#tg-proxy-test-all", body)?.addEventListener("click", () => { runAllProbes(); });
    $$("[data-proxy-test]", body).forEach(button => button.addEventListener("click", async () => {
      const id = button.dataset.proxyTest;
      if (!proxyDestination(id)) return;
      await testDestination(id, { fresh: true });
    }));
  }

  let proxyRefreshing = false;
  async function refreshProxyStatus() {
    if (!CORE || proxyRefreshing) return;
    proxyRefreshing = true;
    try {
      if (!proxyGateway.checked) renderProxies();
      await checkGateway(false);
      renderProxies();
      // First visit only: run one test pass so every row has a starting
      // status. Later opens reuse saved results until the user asks.
      if (!Object.keys(proxyData.probes).length && !proxyBusy) await runAllProbes();
    } catch {
      noteGatewayFailure("network_error");
      renderProxies();
    } finally {
      proxyRefreshing = false;
    }
  }
  function openProxies() {
    proxyUrlRequest++;
    renderProxies();
    const result = $("#tg-proxy-url-result");
    if (result) result.textContent = "";
    const copied = $("#tg-proxy-report-status");
    if (copied) copied.textContent = "";
    openSheet($("#tg-proxies-dialog"));
    startProxyTicker();
    refreshProxyStatus();
  }

  function proxyConnectionChanged(online) {
    if (!CORE || proxyOfflineEvent === !online) return;
    const before = proxyRouting();
    proxyOfflineEvent = !online;
    if (online) {
      const wasPaused = Boolean(proxyPausedWhileOpen);
      const finish = () => {
        if (!wasPaused) return;
        proxyPausedWhileOpen = true;
        updatePlayerProxyNote(Date.now(), true);
      };
      const refresh = () => {
        if (!proxyNetworkOnline()) return;
        if (proxyData?.cooldowns.gateway?.reason === "rate_limited" && CORE.cooldownRemaining(proxyData, "gateway") > 0) {
          proxyAfterGatewayChange(before);
          return;
        }
        proxyGateway.nextAutoAt = 0;
        proxyGateway.autoFailures = 0;
        proxyMaintenance(true);
        if (proxyGatewayPromise) proxyGatewayPromise.then(finish).catch(finish);
        else finish();
      };
      if (proxyGatewayPromise) proxyGatewayPromise.finally(refresh);
      else refresh();
    } else {
      proxyGateway.ok = false;
      try { proxyGatewayController?.abort(); } catch {}
      proxyAfterGatewayChange(before);
    }
  }
  // Long sessions: keep routing fresh with one small metadata check every few
  // minutes while visible, and recover automatically after outages or sleep.
  if (CORE) {
    proxyMaintenanceTimer = setInterval(() => proxyMaintenance(false), 15000);
    window.addEventListener("resize", positionPlayerProxyNote);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { proxyHiddenAt = Date.now(); return; }
      if (proxyHiddenAt && Date.now() - proxyHiddenAt > CORE.GATEWAY_TTL_MS) proxyGateway.nextAutoAt = 0;
      proxyHiddenAt = 0;
      proxyMaintenance(false);
    });
    window.addEventListener("focus", () => proxyMaintenance(false));
    window.addEventListener("turbo:open", () => {
      proxyPausedWhileOpen = false;
      resetLoadingProxyStatus();
      setTimeout(() => updatePlayerProxyNote(), 0);
    });
    window.addEventListener("turbo:ready", () => {
      const routing = proxyRouting();
      if (prefs.proxy && routing?.paused && !["checking", "unchecked"].includes(routing.state)) proxyPausedWhileOpen = true;
      updatePlayerProxyNote();
    });
    window.addEventListener("turbo:fail", () => updatePlayerProxyNote());
    proxyMaintenance(false);
  }
  // ---------------------------------------------------------------------------
  // Player guide, personal ratings, notes, issue reports, focus mode and touch pad.
  // ---------------------------------------------------------------------------
  function copyText(text) {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true).catch(() => copyTextFallback(text));
    return Promise.resolve(copyTextFallback(text));
  }
  function copyTextFallback(text) {
    try {
      const area = el("textarea", { value: text, style: { position: "fixed", left: "-9999px", top: "0" }, readonly: true });
      document.body.append(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch { return false; }
  }
  function issueUrl(item, type, details) {
    const title = `[Game issue] ${item.title}`;
    const diagnostics = `Game: ${item.title} (${item.id})\nSource: ${item.source}\nCategory: ${item.category}\nPage: ${location.origin}${location.pathname}\nBrowser: ${navigator.userAgent}\nViewport: ${window.innerWidth}x${window.innerHeight}`;
    const body = `### What happened\n${details || "Describe the problem here."}\n\n### Issue type\n${type}\n\n### Diagnostics\n${diagnostics}\n`;
    return `https://github.com/TurboTwitch0/TurboGames/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  }
  function openGameInfo(item) {
    if (!item) return;
    const dialog = ensureDialog("tg-gameinfo-dialog", "Game guide", "Game guide & notes");
    const body = $("#tg-gameinfo-dialog-body");
    if (!body) return;
    body.replaceChildren();
    const info = infoFor(item);
    const entry = ratings[item.id] || { stars: 0, note: "", updatedAt: 0 };
    const head = el("div", { class: "tg-info-head" },
      coverImage(item, 96, false),
      el("div", { class: "tg-info-copy" },
        el("span", { class: "tg-badge" }, genreText(item)),
        el("h3", {}, item.title),
        el("p", { class: "tg-info-desc" }, gameDescription(item))));
    const guide = el("section", { class: "tg-info-section" },
      el("h3", {}, "How to play"),
      el("div", { class: "tg-info-guide" },
        el("div", {}, el("strong", {}, "Controls"), el("p", {}, info.controls)),
        el("div", {}, el("strong", {}, "Helpful tips"), el("p", {}, info.tips))),
      el("p", { class: "tg-muted-note" }, "Open the keyboard shortcuts panel or use Fullscreen for a larger view. Progress saves stay in this browser."));

    // Personal rating + note
    let currentStars = entry.stars;
    const starsRow = el("div", { class: "tg-star-row", role: "group", "aria-label": "Your rating" });
    const starButtons = [];
    const updateStars = () => {
      starButtons.forEach((button, index) => {
        button.textContent = index < currentStars ? "★" : "☆";
        button.setAttribute("aria-pressed", String(index < currentStars));
        button.setAttribute("aria-label", `${index + 1} star${index ? "s" : ""}`);
      });
    };
    for (let index = 0; index < 5; index += 1) {
      const button = el("button", { type: "button", class: "tg-star", onclick: () => {
        currentStars = currentStars === index + 1 ? 0 : index + 1;
        updateStars();
      } }, "☆");
      starButtons.push(button);
      starsRow.append(button);
    }
    updateStars();
    const noteInput = el("textarea", { class: "tg-note-input", maxLength: 600, rows: 3, placeholder: "Write a private note about this game: tips, favourite levels, or what to try next.", "aria-label": "Your note about this game" }, entry.note || "");
    const ratingStatus = el("p", { class: "tg-backup-status", role: "status", "aria-live": "polite" }, entry.stars || entry.note ? "Saved on this device." : "");
    const saveRating = () => {
      const note = noteInput.value.trim().slice(0, 600);
      if (!currentStars && !note) delete ratings[item.id];
      else ratings[item.id] = { stars: currentStars, note, updatedAt: Date.now() };
      saveRatings();
      checkAchievements();
      ratingStatus.className = "tg-backup-status is-good";
      ratingStatus.textContent = currentStars || note ? "Rating and note saved on this device." : "Rating and note removed.";
      renderShelves();
      if (dialogIsOpen("tg-stats-dialog")) renderStats();
      if (dialogIsOpen("tg-hub-dialog")) renderHub();
    };
    const ratingSection = el("section", { class: "tg-info-section" },
      el("h3", {}, "My rating & notes"),
      el("p", { class: "tg-muted-note" }, "Personal only. Ratings shape recommendations and notes stay in this browser."),
      el("div", { class: "tg-rating-editor" }, starsRow, el("span", { class: "tg-muted-note tg-rating-current" }, currentStars ? `${currentStars} / 5 stars` : "Not rated")),
      noteInput,
      el("div", { class: "tg-info-actions" },
        el("button", { type: "button", class: "primary-action tg-compact-action", onclick: saveRating }, "Save rating & note"),
        el("button", { type: "button", class: "tg-small-ghost", onclick: () => { currentStars = 0; noteInput.value = ""; updateStars(); saveRating(); } }, "Clear")));
    // Keep the star count label fresh on click.
    starsRow.addEventListener("click", () => {
      const label = ratingSection.querySelector(".tg-rating-current");
      if (label) label.textContent = currentStars ? `${currentStars} / 5 stars` : "Not rated";
    });

    // Real issue report: saved locally, copied as text, or opened as a prefilled GitHub issue.
    const typeSelect = el("select", { "aria-label": "Issue type" },
      ...["Game won't load", "Controls not responding", "Audio problem", "Visual or display problem", "Game crashes", "Other"].map(value => el("option", { value }, value)));
    const detailsInput = el("textarea", { class: "tg-note-input", maxLength: 1200, rows: 4, placeholder: "What happened? Include the level or action, what you expected, and what you saw.", "aria-label": "Describe the issue" });
    const reportStatus = el("p", { class: "tg-backup-status", role: "status", "aria-live": "polite" }, "");
    const reportText = () => `Game: ${item.title} (${item.id})\nIssue type: ${typeSelect.value}\nDetails: ${detailsInput.value.trim() || "(not described)"}\nBrowser: ${navigator.userAgent}\nViewport: ${window.innerWidth}x${window.innerHeight}\nSource: ${item.source}`;
    const saveReport = (statusText, copied = false) => {
      reports.unshift({ id: makeId("r"), gameId: item.id, type: typeSelect.value, details: detailsInput.value.trim().slice(0, 1200), at: Date.now(), status: copied ? "copied" : "saved" });
      reports = reports.slice(0, 50);
      saveReports();
      reportStatus.className = "tg-backup-status is-good";
      reportStatus.textContent = statusText;
    };
    const reportSection = el("section", { class: "tg-info-section" },
      el("h3", {}, "Report a game issue"),
      el("p", { class: "tg-muted-note" }, "Reports are saved on this device. Copy one to send it to the developer, or open a prefilled GitHub issue in a new tab."),
      el("label", { class: "tg-field" }, el("span", {}, "What kind of issue is it?"), typeSelect),
      detailsInput,
      el("div", { class: "tg-info-actions" },
        el("button", { type: "button", class: "primary-action tg-compact-action", onclick: async () => {
          const ok = await copyText(reportText());
          saveReport(ok ? "Report copied and saved on this device." : "Report saved. Clipboard copying was blocked; select and copy the text manually.", ok);
        } }, "Copy report"),
        el("button", { type: "button", class: "secondary-action tg-compact-action", onclick: () => {
          saveReport("Report saved. The GitHub issue page opens in a new tab.", false);
          window.open(issueUrl(item, typeSelect.value, detailsInput.value.trim()), "_blank", "noopener,noreferrer");
        } }, "Open GitHub issue"),
        el("button", { type: "button", class: "tg-small-ghost", onclick: () => saveReport("Report saved on this device.") }, "Save report")),
      reportStatus);

    body.append(head, guide, el("div", { class: "tg-info-actions tg-info-controller" },
      el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-gameinfo-controller", disabled: typeof window.TurboBigScreen?.openControllerSettings !== "function", onclick: () => { dialog.close(); window.TurboBigScreen?.openControllerSettings?.(); } }, "Controller setup"),
      el("span", { class: "tg-muted-note" }, "Connect a controller, press a button, then remap buttons or test vibration in Big Screen Mode.")), ratingSection, reportSection, el("div", { class: "tg-info-footer" },
      el("button", { type: "button", class: "tg-small-ghost", onclick: () => openNotes() }, "All my notes & reports"),
      el("button", { type: "button", class: "tg-small-ghost", onclick: () => { dialog.close(); } }, "Close")));
    openSheet(dialog);
  }
  function openNotes() {
    const dialog = ensureDialog("tg-notes-dialog", "Your library", "Ratings, notes & reports");
    const body = $("#tg-notes-dialog-body");
    if (!body) return;
    body.replaceChildren();
    const entries = Object.entries(ratings).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    if (!entries.length) body.append(el("div", { class: "tg-col-empty-state tg-empty-notes" },
      el("span", { class: "tg-col-empty-icon", "aria-hidden": "true", html: svg("star") }),
      el("p", {}, "You have not rated or written notes for any game yet. Open a game, choose the star button in the player toolbar, and add a rating or note.")));
    else {
      const list = el("div", { class: "tg-top-games" });
      for (const [id, entry] of entries) {
        const item = itemsById.get(id);
        if (!item) continue;
        list.append(el("div", { class: "tg-top-game tg-note-row" },
          coverImage(item, 56),
          el("div", { class: "tg-col-game-copy" }, el("strong", {}, item.title), el("span", {}, `${"★".repeat(entry.stars)}${"☆".repeat(5 - entry.stars)}${entry.note ? ` · ${entry.note}` : " · No note"}`)),
          el("button", { type: "button", class: "tg-small-ghost", onclick: () => openGameInfo(item) }, "Edit")));
      }
      body.append(el("section", { class: "tg-stats-section" }, el("h3", {}, `Rated & noted · ${entries.length}`), list));
    }
    if (reports.length) {
      const list = el("div", { class: "tg-top-games" });
      for (const report of reports.slice(0, 12)) {
        const item = itemsById.get(report.gameId);
        if (!item) continue;
        list.append(el("div", { class: "tg-report-row" },
          el("div", { class: "tg-col-game-copy" }, el("strong", {}, `${item.title} · ${report.type}`), el("span", {}, `${new Date(report.at).toLocaleString()}${report.details ? ` — ${report.details}` : ""}`)),
          el("button", { type: "button", class: "tg-small-ghost", onclick: () => openGameInfo(item) }, "Open game")));
      }
      body.append(el("section", { class: "tg-stats-section" }, el("h3", {}, `Saved issue reports · ${reports.length}`), el("p", { class: "tg-muted-note" }, "These stay on this device until you clear your browser data."), list));
    }
    openSheet(dialog);
  }

  // Focus mode: hide the site behind the player and expand the game window.
  function setFocusMode(on) {
    const active = Boolean(on);
    document.body.classList.toggle("tg-focus-mode", active);
    const button = $("#tg-focus-button");
    if (button) {
      button.setAttribute("aria-pressed", String(active));
      button.title = active ? "Exit focus mode (F)" : "Focus mode (F)";
      button.setAttribute("aria-label", active ? "Exit focus mode" : "Enter focus mode");
    }
    try { $("#game-frame")?.contentWindow?.postMessage({ type: "turbogames:focus-mode", active }, "*"); } catch {}
    if (active) toast("Focus mode on. Press F or Esc to leave.", { icon: "🎯" });
  }
  function toggleFocusMode() {
    if (!T.isGameOpen()) return;
    setFocusMode(!document.body.classList.contains("tg-focus-mode"));
  }

  // On-screen touch pad for keyboard games on phones and tablets.
  const TOUCH_CONTROLS = {
    up: { key: "ArrowUp", label: "Up", text: "", arrow: "m6 14 6-6 6 6", cls: "up", w: 46, h: 46, minW: 36, maxW: 120 },
    left: { key: "ArrowLeft", label: "Left", text: "", arrow: "m14 6-6 6 6 6", cls: "left", w: 46, h: 46, minW: 36, maxW: 120 },
    right: { key: "ArrowRight", label: "Right", text: "", arrow: "m10 6 6 6-6 6", cls: "right", w: 46, h: 46, minW: 36, maxW: 120 },
    down: { key: "ArrowDown", label: "Down", text: "", arrow: "m6 10 6 6 6-6", cls: "down", w: 46, h: 46, minW: 36, maxW: 120 },
    stick: { key: null, label: "Movement joystick", text: "", cls: "stick", w: 136, h: 136, minW: 92, maxW: 200 },
    a: { key: "z", label: "A button", text: "A", cls: "a", w: 58, h: 58, minW: 36, maxW: 140, round: true },
    b: { key: "x", label: "B button", text: "B", cls: "b", w: 52, h: 52, minW: 36, maxW: 140, round: true },
    fire: { key: " ", label: "Fire or jump button", text: "Fire", cls: "fire", w: 50, h: 50, minW: 36, maxW: 140, round: true },
    start: { key: "Enter", label: "Start", text: "Start", cls: "start", w: 62, h: 46, minW: 48, maxW: 160 }
  };
  // Shot Out 4 needs two independent groups of keys. Keep their layout
  // separate so a saved single-player layout is still available in D-pad mode.
  const DUEL_KEYS = [];
  for (const [player, keys] of [[1, ["w", "a", "d", "s", " "]], [2, ["ArrowUp", "ArrowLeft", "ArrowRight", "ArrowDown", "/"]]]) {
    ["up", "left", "right", "down", "fire"].forEach((control, index) => {
      const id = "p" + player + control;
      const base = TOUCH_CONTROLS[control];
      TOUCH_CONTROLS[id] = {
        ...base, key: keys[index], label: "Player " + player + " " + (control === "fire" ? "action" : control),
        text: control === "fire" ? "P" + player : base.text, w: 46, h: 46
      };
      DUEL_KEYS.push(id);
    });
  }
  const TOUCH_ORDER = ["up", "left", "right", "down", "stick", "a", "b", "fire", "start", ...DUEL_KEYS];
  const TOUCH_STORE_PREFIX = "plus:touch:";
  let touchPad, touchLayer, touchCtx = null;
  let touchItem = null, touchLayout = null, touchEditing = false, touchRaf = 0;
  const touchControlEls = new Map();
  const touchPointers = new Map();
  const touchKeyState = new Map();
  const touchStick = { pointerId: null, keys: new Set() };

  function clampNumber(value, min, max, fallback) {
    return Math.max(min, Math.min(max, Number.isFinite(value) ? value : fallback));
  }
  function touchDefaultLayout() {
    return { v: 1, mode: "auto", hand: "right", size: 1, opacity: 0.72, hidden: false, haptics: true, controls: {} };
  }
  function sanitizeTouchLayout(raw) {
    const layout = touchDefaultLayout();
    if (!raw || typeof raw !== "object") return layout;
    if (["auto", "dpad", "joystick"].includes(raw.mode)) layout.mode = raw.mode;
    if (raw.hand === "left") layout.hand = "left";
    layout.size = clampNumber(Number(raw.size), 0.7, 1.5, 1);
    layout.opacity = clampNumber(Number(raw.opacity), 0.2, 1, 0.72);
    layout.hidden = Boolean(raw.hidden);
    if (raw.haptics === false) layout.haptics = false;
    if (raw.controls && typeof raw.controls === "object") {
      for (const id of TOUCH_ORDER) {
        const saved = raw.controls[id];
        if (!saved || typeof saved !== "object") continue;
        const def = TOUCH_CONTROLS[id];
        const entry = {};
        if (Number.isFinite(Number(saved.x))) entry.x = clampNumber(Number(saved.x), 0, 1, 0.5);
        if (Number.isFinite(Number(saved.y))) entry.y = clampNumber(Number(saved.y), 0, 1, 0.5);
        if (Number.isFinite(Number(saved.w))) entry.w = clampNumber(Number(saved.w), def.minW, def.maxW, def.w);
        if (Object.keys(entry).length) layout.controls[id] = entry;
      }
    }
    return layout;
  }
  function loadTouchLayout(gameId) {
    return sanitizeTouchLayout(deviceStore.get(TOUCH_STORE_PREFIX + gameId, null));
  }
  function saveTouchLayout() {
    if (touchItem && touchLayout) deviceStore.set(TOUCH_STORE_PREFIX + touchItem.id, touchLayout);
  }
  function resetTouchLayout() {
    if (!touchItem) return;
    try { localStorage.removeItem(deviceKey(TOUCH_STORE_PREFIX + touchItem.id)); } catch {}
    touchLayout = touchDefaultLayout();
    setTouchEditing(false);
    layoutTouchControls();
    if (dialogIsOpen("tg-touch-dialog")) renderTouchSettings();
    syncTouchControls();
    toast("Touch controls reset for this game.", { icon: "↺" });
  }
  function ownsNativeTouch(item) {
    if (!item) return false;
    const source = item.source || item.id || "";
    if (item.touchPad) return true;
    // These exports have their own phone controls. A second pad covers
    // the native movement buttons and the touch zones for the second player.
    if (/^library-source\/html5-games\/cl(?:tankpixel|soccerrandomgood|babychiccoadventure|zombierush)\.html$/.test(source)) return true;
    if (/library-source\/html5-games\/tgo-/.test(source)) return true;
    if (item.category === "emulator" || item.playerAssets === "arcade") return true;
    // Local TurboGames arcade pages (Orbit Breaker, Little Match, ...) have their own pointer and touch input.
    if (source.startsWith("games/")) return true;
    if (item.playerAssets === "nds" || item.playerAssets === "cabinet") return true;
    if (/library-source\/(?:html5-games|flash)\/(?:cl2048[^/]*|cl1|clsuperliquidsoccer|cldoodlejumpgoober|cldogeminer2|clsonic\d*mobile)\.html$/i.test(source)) return true;
    return Array.isArray(item.tags) && item.tags.some(tag => String(tag).toLowerCase() === "touch");
  }
  function touchAutoMode(item) {
    if (item?.source === "library-source/html5-games/clshotout4.html") return "duel";
    const genres = (genresById.get(item?.id) || []).map(String);
    const tags = (item?.tags || []).map(tag => String(tag).toLowerCase());
    const words = genres.concat(tags);
    return words.some(word => ["racing", "driving", "platformer", "shooter", "action", "runner", "run", "flying", "flight"].includes(word)) ? "joystick" : "dpad";
  }
  function touchMode() {
    if (!touchLayout) return "dpad";
    return touchLayout.mode === "auto" ? touchAutoMode(touchItem) : touchLayout.mode;
  }
  function sendTouchKey(key, down, tap = false) {
    const frame = $("#game-frame");
    try { frame?.contentWindow?.postMessage({ type: "turbogames:touch-key", key, down: Boolean(down), tap }, "*"); } catch {}
  }
  function sendTouchReleaseAll() {
    const frame = $("#game-frame");
    try { frame?.contentWindow?.postMessage({ type: "turbogames:touch-release-all" }, "*"); } catch {}
  }
  function touchPressKey(key, pointerId, button) {
    if (touchPointers.has(pointerId)) touchReleasePointer(pointerId, true);
    if (!key) return;
    const count = touchKeyState.get(key) || 0;
    if (count === 0) {
      sendTouchKey(key, true);
      if (touchLayout?.haptics !== false && typeof navigator.vibrate === "function") { try { navigator.vibrate(8); } catch {} }
    }
    touchKeyState.set(key, count + 1);
    touchPointers.set(pointerId, { key, button });
    if (button) button.classList.add("is-down");
  }
  function touchReleasePointer(pointerId, immediate = false) {
    const entry = touchPointers.get(pointerId);
    if (!entry) return;
    touchPointers.delete(pointerId);
    entry.button?.classList.remove("is-down");
    const count = touchKeyState.get(entry.key);
    if (count > 1) {
      touchKeyState.set(entry.key, count - 1);
      return;
    }
    touchKeyState.delete(entry.key);
    sendTouchKey(entry.key, false, !immediate);
  }
  function releaseAllTouchKeys() {
    touchKeyState.clear();
    touchPointers.clear();
    for (const entry of touchControlEls.values()) entry.button.classList.remove("is-down");
    touchStick.pointerId = null;
    touchStick.keys.clear();
    const knob = touchControlEls.get("stick")?.button.querySelector(".tg-touch-stick-knob");
    if (knob) knob.style.transform = "";
    sendTouchReleaseAll();
  }
  function positionTouchPad() {
    const surface = $("#player-surface");
    if (!surface || !touchPad) return null;
    const surfaceRect = surface.getBoundingClientRect();
    const bar = surface.querySelector(".dialog-bar");
    const barRect = bar?.getBoundingClientRect();
    const top = barRect ? Math.max(0, barRect.bottom - surfaceRect.top) : 0;
    const height = Math.max(120, surfaceRect.height - top);
    touchPad.style.top = `${Math.round(top)}px`;
    touchPad.style.height = `${Math.round(height)}px`;
    return { W: Math.max(1, surfaceRect.width), H: Math.round(height), top };
  }
  function touchScaleFor(ctx) {
    const shortLandscape = ctx.H < 250 ? 0.86 : 1;
    const scale = clampNumber(Math.min(ctx.W, ctx.H) / 390, 0.94, 1.22, 1) * clampNumber(Number(touchLayout?.size), 0.7, 1.5, 1) * (ctx.H < 430 ? 0.95 : 1) * shortLandscape;
    return Math.max(0.72, scale);
  }
  function layoutTouchControls() {
    if (!touchPad || !touchLayout) return;
    const ctx = positionTouchPad();
    if (!ctx) return;
    const scale = touchScaleFor(ctx);
    ctx.scale = scale;
    touchCtx = ctx;
    const mode = touchMode();
    const dirLeft = touchLayout.hand !== "left";
    const shown = mode === "duel" ? DUEL_KEYS : mode === "joystick" ? ["stick", "a", "b", "fire", "start"] : ["up", "left", "right", "down", "a", "b", "fire", "start"];
    const dims = {};
    for (const id of TOUCH_ORDER) {
      const def = TOUCH_CONTROLS[id];
      const override = touchLayout.controls[id] || {};
      const baseW = override.w || def.w;
      const baseH = baseW * (def.h / def.w);
      let width = Math.max(44, baseW * scale);
      let height = Math.max(44, baseH * scale);
      if (id === "start") { width = Math.max(52, width); height = Math.max(44, height); }
      dims[id] = { w: width, h: height, baseW };
    }
    const u = scale;
    const step = Math.max(48, 47 * u);
    const dirHalfW = dims.up.w / 2, dirHalfH = dims.up.h / 2;
    const dirCX = dirLeft ? Math.max(78 * u, dirHalfW + 6 + step) : Math.min(ctx.W - 78 * u, ctx.W - (dirHalfW + 6 + step));
    const dirCY = Math.min(ctx.H - 82 * u, ctx.H - dirHalfH - 6 - step);
    const actX = dirLeft ? ctx.W - 82 * u : 82 * u;
    const sign = dirLeft ? 1 : -1;
    const defaults = {
      up: { x: dirCX, y: dirCY - step }, down: { x: dirCX, y: dirCY + step },
      left: { x: dirCX - step, y: dirCY }, right: { x: dirCX + step, y: dirCY },
      stick: { x: dirCX, y: ctx.H - 94 * u },
      a: { x: actX + sign * 16 * u, y: ctx.H - 66 * u },
      b: { x: actX - sign * 48 * u, y: ctx.H - 108 * u },
      fire: { x: actX + sign * 16 * u, y: ctx.H - 136 * u },
      start: { x: actX - sign * 48 * u, y: ctx.H - 48 * u }
    };
    if (mode === "duel") {
      const limit = Math.max(44, Math.min((ctx.W - 32) / 6, (ctx.H - 24) / 3));
      for (const id of shown) dims[id].w = dims[id].h = Math.min(dims[id].w, limit);
      const side = Math.max(...shown.map(id => dims[id].w));
      const spacing = side + 4;
      const edge = spacing + side / 2 + 6;
      const y = ctx.H - edge;
      for (const player of ["p1", "p2"]) {
        const left = (player === "p1") === dirLeft;
        const x = left ? edge : ctx.W - edge;
        defaults[player + "up"] = { x, y: y - spacing };
        defaults[player + "left"] = { x: x - spacing, y };
        defaults[player + "right"] = { x: x + spacing, y };
        defaults[player + "down"] = { x, y: y + spacing };
        defaults[player + "fire"] = { x: x + (left ? spacing : -spacing), y: y - spacing };
      }
    }
    for (const id of TOUCH_ORDER) {
      const entry = touchControlEls.get(id);
      const dim = dims[id];
      entry.wrap.style.display = shown.includes(id) ? "" : "none";
      if (!shown.includes(id)) { entry.cx = 0; entry.cy = 0; continue; }
      const override = touchLayout.controls[id] || {};
      const px = Number.isFinite(override.x) ? override.x * ctx.W : defaults[id].x;
      const py = Number.isFinite(override.y) ? override.y * ctx.H : defaults[id].y;
      const halfW = dim.w / 2, halfH = dim.h / 2;
      const minX = Math.min(halfW + 4, ctx.W / 2), maxX = Math.max(ctx.W - halfW - 4, ctx.W / 2);
      const minY = Math.min(halfH + 4, ctx.H / 2), maxY = Math.max(ctx.H - halfH - 4, ctx.H / 2);
      const cx = clampNumber(px, minX, maxX, ctx.W / 2);
      const cy = clampNumber(py, minY, maxY, ctx.H / 2);
      entry.wrap.style.left = `${cx}px`;
      entry.wrap.style.top = `${cy}px`;
      entry.wrap.style.width = `${dim.w}px`;
      entry.wrap.style.height = `${dim.h}px`;
      entry.cx = cx / ctx.W;
      entry.cy = cy / ctx.H;
      entry.displayW = dim.w;
      entry.displayH = dim.h;
      entry.baseW = dim.baseW;
    }
    touchPad.classList.toggle("is-editing", touchEditing);
    touchPad.style.setProperty("--tg-touch-opacity", String(touchLayout.opacity));
  }
  function scheduleTouchLayout() {
    if (touchRaf) return;
    touchRaf = requestAnimationFrame(() => {
      touchRaf = 0;
      if (T.isGameOpen() && touchLayout) layoutTouchControls();
    });
  }
  function stickPoint(event) {
    const entry = touchControlEls.get("stick");
    if (!entry) return;
    const rect = entry.button.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const dx = event.clientX - cx, dy = event.clientY - cy;
    const dist = Math.hypot(dx, dy);
    const travel = rect.width * 0.32;
    const knobScale = dist > 0 ? Math.min(1, travel / dist) : 0;
    const knob = entry.button.querySelector(".tg-touch-stick-knob");
    if (knob) knob.style.transform = `translate(${dx * knobScale}px, ${dy * knobScale}px)`;
    const keys = new Set();
    if (dist > rect.width * 0.13) {
      const ax = dx / dist, ay = dy / dist, threshold = 0.38;
      if (ax > threshold) keys.add("ArrowRight");
      if (ax < -threshold) keys.add("ArrowLeft");
      if (ay > threshold) keys.add("ArrowDown");
      if (ay < -threshold) keys.add("ArrowUp");
    }
    const button = entry.button;
    for (const key of [...touchStick.keys]) {
      if (keys.has(key)) continue;
      touchStick.keys.delete(key);
      touchReleasePointer("stick:" + key, false);
    }
    for (const key of keys) {
      if (touchStick.keys.has(key)) continue;
      touchStick.keys.add(key);
      touchPressKey(key, "stick:" + key, button);
    }
    if (touchStick.keys.size) button.classList.add("is-down");
  }
  function endTouchStick(event, immediate) {
    if (touchStick.pointerId !== event.pointerId) return;
    touchStick.pointerId = null;
    for (const key of [...touchStick.keys]) {
      touchStick.keys.delete(key);
      touchReleasePointer("stick:" + key, immediate);
    }
    const knob = touchControlEls.get("stick")?.button.querySelector(".tg-touch-stick-knob");
    if (knob) knob.style.transform = "";
  }
  function startTouchStick(event) {
    event.preventDefault();
    const entry = touchControlEls.get("stick");
    if (!entry || touchStick.pointerId !== null) return;
    touchStick.pointerId = event.pointerId;
    try { entry.button.setPointerCapture(event.pointerId); } catch {}
    stickPoint(event);
  }
  function startTouchDrag(event, id) {
    event.preventDefault();
    event.stopPropagation();
    const entry = touchControlEls.get(id);
    const ctx = touchCtx;
    if (!entry || !ctx) return;
    const start = { x: event.clientX, y: event.clientY, cx: entry.cx, cy: entry.cy };
    const pointerId = event.pointerId;
    let moved = false;
    const move = moveEvent => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      const nx = clampNumber(start.cx + (moveEvent.clientX - start.x) / ctx.W, 0, 1, start.cx);
      const ny = clampNumber(start.cy + (moveEvent.clientY - start.y) / ctx.H, 0, 1, start.cy);
      touchLayout.controls[id] = Object.assign({}, touchLayout.controls[id], { x: nx, y: ny });
      moved = true;
      layoutTouchControls();
    };
    const finish = finishEvent => {
      if (finishEvent.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", finish, true);
      if (moved) saveTouchLayout();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", finish, true);
  }
  function startTouchResize(event, id) {
    event.preventDefault();
    event.stopPropagation();
    const entry = touchControlEls.get(id);
    const ctx = touchCtx, def = TOUCH_CONTROLS[id];
    if (!entry || !ctx || !def) return;
    const start = { x: event.clientX, y: event.clientY, baseW: entry.baseW, cx: entry.cx, cy: entry.cy };
    const pointerId = event.pointerId;
    let changed = false;
    const move = moveEvent => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      const delta = ((moveEvent.clientX - start.x) + (moveEvent.clientY - start.y)) / 2;
      const nextBase = clampNumber(start.baseW + (delta * 2) / ctx.scale, def.minW, def.maxW, start.baseW);
      touchLayout.controls[id] = Object.assign({}, touchLayout.controls[id], { x: start.cx, y: start.cy, w: nextBase });
      changed = true;
      layoutTouchControls();
    };
    const finish = finishEvent => {
      if (finishEvent.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", finish, true);
      if (changed) saveTouchLayout();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", finish, true);
  }
  function bindTouchControl(id) {
    const entry = touchControlEls.get(id);
    const { wrap, button, handle, def } = entry;
    if (id === "stick") {
      button.addEventListener("pointerdown", event => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        if (touchEditing) { startTouchDrag(event, id); return; }
        startTouchStick(event);
      });
      button.addEventListener("pointermove", event => { if (touchStick.pointerId === event.pointerId) stickPoint(event); });
      button.addEventListener("pointerup", event => endTouchStick(event, false));
      button.addEventListener("pointercancel", event => endTouchStick(event, true));
      button.addEventListener("lostpointercapture", event => endTouchStick(event, true));
    } else {
      button.addEventListener("pointerdown", event => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        if (touchEditing) { startTouchDrag(event, id); return; }
        event.preventDefault();
        try { button.setPointerCapture(event.pointerId); } catch {}
        touchPressKey(def.key, event.pointerId, button);
      });
      button.addEventListener("pointerup", event => touchReleasePointer(event.pointerId, false));
      button.addEventListener("pointercancel", event => touchReleasePointer(event.pointerId, true));
      button.addEventListener("lostpointercapture", event => touchReleasePointer(event.pointerId, true));
    }
    handle.addEventListener("pointerdown", event => {
      if (!touchEditing) return;
      startTouchResize(event, id);
    });
    button.addEventListener("contextmenu", event => event.preventDefault());
    wrap.addEventListener("dragstart", event => event.preventDefault());
  }
  function buildTouchPad() {
    if (touchPad) return;
    const surface = $("#player-surface");
    if (!surface) return;
    touchPad = el("div", { id: "tg-touch-controls", class: "tg-touch-controls", "aria-label": "On-screen touch controls" });
    touchLayer = el("div", { class: "tg-touch-layer" });
    touchPad.append(touchLayer);
    for (const id of TOUCH_ORDER) {
      const def = TOUCH_CONTROLS[id];
      const wrap = el("div", { class: `tg-touch-control tg-touch-${def.cls}`, dataset: { control: id } });
      const button = el("button", { type: "button", class: `tg-touch-key ${def.cls}${def.round ? " is-round" : ""}`, "aria-label": def.label, title: def.label });
      if (id === "stick") {
        button.classList.add("tg-touch-stick");
        button.append(el("span", { class: "tg-touch-stick-ring", "aria-hidden": "true" }), el("span", { class: "tg-touch-stick-knob", "aria-hidden": "true" }));
      } else if (def.arrow) {
        button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${def.arrow}"/></svg>`;
      } else {
        button.append(el("span", { class: "tg-touch-key-label", "aria-hidden": "true" }, def.text));
      }
      const handle = el("span", { class: "tg-touch-resize", "aria-hidden": "true" });
      wrap.append(button, handle);
      touchLayer.append(wrap);
      touchControlEls.set(id, { wrap, button, handle, def, cx: 0.5, cy: 0.5, baseW: def.w, displayW: def.w, displayH: def.h });
    }
    const hideButton = el("button", { type: "button", class: "tg-touch-tool", id: "tg-touch-hide", "aria-label": "Hide touch controls", title: "Hide touch controls", html: svg("eyeOff") });
    hideButton.addEventListener("click", () => {
      if (!touchLayout) return;
      touchLayout.hidden = true;
      saveTouchLayout();
      setTouchEditing(false);
      releaseAllTouchKeys();
      syncTouchControls();
    });
    const settingsButton = el("button", { type: "button", class: "tg-touch-tool", id: "tg-touch-settings", "aria-label": "Touch control settings", title: "Touch control settings", html: svg("sliders") });
    settingsButton.addEventListener("click", openTouchSettings);
    const tools = el("div", { id: "tg-touch-tools", class: "tg-touch-tools" }, hideButton, settingsButton);
    const showButton = el("button", { type: "button", class: "tg-touch-show", id: "tg-touch-show", "aria-label": "Show touch controls" }, "Show controls");
    showButton.addEventListener("click", () => {
      if (!touchLayout) return;
      touchLayout.hidden = false;
      saveTouchLayout();
      syncTouchControls();
    });
    const editBar = el("div", { class: "tg-touch-editbar", id: "tg-touch-editbar" },
      el("span", { class: "tg-touch-editlabel" }, "Drag to move · corner dot to resize"),
      el("button", { type: "button", class: "tg-touch-tool tg-touch-done", id: "tg-touch-done", onclick: () => setTouchEditing(false) }, "Done"),
      el("button", { type: "button", class: "tg-touch-tool", id: "tg-touch-edit-reset", onclick: resetTouchLayout }, "Reset"),
      el("button", { type: "button", class: "tg-touch-tool", id: "tg-touch-edit-fullscreen", "aria-label": "Go fullscreen", title: "Go fullscreen", html: svg("fullscreen"), onclick: () => $("#fullscreen-button")?.click() }));
    touchPad.append(tools, showButton, editBar);
    // After multi-touch, Chromium can deliver a complete tap over an
    // iframe without generating a click. Handle just the toolbar buttons.
    // Cancel the compatibility click so a tap cannot toggle a setting twice.
    for (const button of touchPad.querySelectorAll(".tg-touch-tool, .tg-touch-show")) {
      let start = null;
      button.addEventListener("touchstart", event => {
        start = event.changedTouches.length === 1 ? event.changedTouches[0] : null;
      }, { passive: true });
      button.addEventListener("touchcancel", () => { start = null; }, { passive: true });
      button.addEventListener("touchend", event => {
        const from = start;
        start = null;
        if (!from || event.defaultPrevented || !event.cancelable || button.disabled) return;
        const end = [...event.changedTouches].find(point => point.identifier === from.identifier);
        if (!end || Math.hypot(end.clientX - from.clientX, end.clientY - from.clientY) > 12 ||
            !button.contains(document.elementFromPoint(end.clientX, end.clientY))) return;
        event.preventDefault();
        button.click();
      }, { passive: false });
    }
    surface.append(touchPad);
    for (const id of TOUCH_ORDER) bindTouchControl(id);
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(scheduleTouchLayout);
      observer.observe(surface);
      const bar = surface.querySelector(".dialog-bar");
      if (bar) observer.observe(bar);
    }
    window.addEventListener("resize", scheduleTouchLayout, { passive: true });
    const onRotate = () => {
      // Mobile browsers can rotate the viewport without sending pointercancel.
      // A held direction now sits under a different part of the screen.
      if (touchPointers.size || touchStick.pointerId !== null) releaseAllTouchKeys();
      scheduleTouchLayout();
    };
    window.addEventListener("orientationchange", onRotate, { passive: true });
    window.screen?.orientation?.addEventListener?.("change", onRotate);
    window.visualViewport?.addEventListener("resize", scheduleTouchLayout, { passive: true });
    document.addEventListener("fullscreenchange", scheduleTouchLayout);
    window.addEventListener("blur", () => releaseAllTouchKeys());
    document.addEventListener("visibilitychange", () => { if (document.hidden) releaseAllTouchKeys(); });
    window.addEventListener("pagehide", () => releaseAllTouchKeys());
    document.addEventListener("click", event => { if (event.target.closest?.("#reload-game")) releaseAllTouchKeys(); });
  }
  function setTouchEditing(on) {
    touchEditing = Boolean(on) && Boolean(touchItem);
    releaseAllTouchKeys();
    touchPad?.classList.toggle("is-editing", touchEditing);
    if (touchEditing) toast("Drag controls to move them. Drag the corner dot to resize.", { icon: "🎮" });
    layoutTouchControls();
  }
  function renderTouchSettings() {
    const body = $("#tg-touch-dialog-body");
    if (!body || !touchItem || !touchLayout) return;
    const dialog = body.closest("dialog");
    const sheetView = captureSheetView(dialog);
    body.replaceChildren();
    const intro = el("p", { class: "tg-muted-note" }, touchAutoMode(touchItem) === "duel"
      ? "Auto gives each player a separate pad. Left-handed swaps the two players. D-pad and Joystick use single-player controls."
      : `These settings and positions save for ${touchItem.title} only. Right-handed puts movement on the left. Left-handed puts movement on the right.`);
    const modeRow = segment("Control style", "touch-mode", [["auto", "Auto"], ["dpad", "D-pad"], ["joystick", "Joystick"]], touchLayout.mode, value => {
      touchLayout.mode = value;
      saveTouchLayout();
      layoutTouchControls();
      renderTouchSettings();
    });
    const handRow = segment("Handedness", "touch-hand", [["right", "Right-handed"], ["left", "Left-handed"]], touchLayout.hand, value => {
      touchLayout.hand = value;
      saveTouchLayout();
      layoutTouchControls();
      renderTouchSettings();
    });
    const slider = (label, key, min, max, step) => {
      const output = el("output", { class: "tg-touch-output" }, `${Math.round(touchLayout[key] * 100)}%`);
      const input = el("input", { type: "range", min, max, step, value: Math.round(touchLayout[key] * 100), "aria-label": label });
      input.addEventListener("input", () => {
        touchLayout[key] = Number(input.value) / 100;
        output.textContent = `${input.value}%`;
        layoutTouchControls();
      });
      input.addEventListener("change", saveTouchLayout);
      return el("label", { class: "tg-pref-row tg-touch-slider" }, el("span", { class: "tg-pref-label" }, label), el("span", { class: "tg-touch-range" }, input, output));
    };
    const editButton = el("button", { type: "button", class: "primary-action tg-compact-action", id: "tg-touch-edit", onclick: () => {
      $("#tg-touch-dialog")?.close();
      setTouchEditing(true);
    } }, "Edit layout");
    const fullscreenButton = el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-touch-fullscreen", onclick: () => {
      $("#tg-touch-dialog")?.close();
      $("#fullscreen-button")?.click();
    } }, "Fullscreen");
    const resetButton = el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-touch-reset", onclick: resetTouchLayout }, "Reset to default");
    const doneButton = el("button", { type: "button", class: "secondary-action tg-compact-action", onclick: () => $("#tg-touch-dialog")?.close() }, "Done");
    body.append(
      intro, modeRow, handRow,
      slider("Button size", "size", 70, 150, 5),
      slider("Transparency", "opacity", 20, 100, 5),
      segment("Button vibration", "touch-haptics", [["on", "On"], ["off", "Off"]], touchLayout.haptics === false ? "off" : "on", value => {
        touchLayout.haptics = value === "on";
        saveTouchLayout();
        renderTouchSettings();
        if (touchLayout.haptics && typeof navigator.vibrate === "function") { try { navigator.vibrate(18); } catch {} }
      }),
      el("p", { class: "tg-muted-note" }, "Auto uses a joystick for action, driving and platform games, and a D-pad for other games. Joystick supports diagonal movement. Vibration is a short tap response on phones that support it. To move or resize a button, choose Edit layout, drag the button, then drag its corner dot."),
      el("div", { class: "tg-touch-settings-actions" }, editButton, fullscreenButton, resetButton, doneButton)
    );
    restoreSheetView(dialog, sheetView);
  }
  function openTouchSettings() {
    if (!touchItem || !touchLayout) return;
    releaseAllTouchKeys();
    const dialog = ensureDialog("tg-touch-dialog", "Touch controls", "Control layout");
    dialog.classList.add("tg-touch-settings");
    renderTouchSettings();
    openSheet(dialog);
  }
  function syncTouchControls() {
    buildTouchPad();
    const active = T.isGameOpen() ? T.getActiveItem() : null;
    const applicable = Boolean(touchEnabled() && active && !ownsNativeTouch(active));
    const id = active?.id || null;
    if (id !== (touchItem?.id || null)) {
      releaseAllTouchKeys();
      touchEditing = false;
      touchItem = active || null;
      touchLayout = active ? loadTouchLayout(active.id) : null;
    }
    if (!applicable) {
      releaseAllTouchKeys();
      touchEditing = false;
    }
    document.body.classList.toggle("tg-touch-active", applicable);
    document.body.classList.toggle("tg-touch-hidden", Boolean(applicable && touchLayout?.hidden));
    if (touchPad) {
      touchPad.setAttribute("aria-hidden", String(!applicable));
      touchPad.classList.toggle("is-editing", Boolean(applicable && touchEditing));
    }
    if (applicable) layoutTouchControls();
  }
  function wirePlayerExtras() {
    const actions = $(".dialog-actions");
    if (actions && !$("#tg-player-info")) {
      const infoButton = el("button", { type: "button", class: "icon-button", id: "tg-player-info", title: "Game guide, rating & notes", "aria-label": "Game guide, rating and notes", html: svg("info") });
      const focusButton = el("button", { type: "button", class: "icon-button", id: "tg-focus-button", title: "Focus mode (F)", "aria-label": "Enter focus mode", "aria-pressed": "false", html: svg("focus") });
      const closeButton = actions.querySelector("#close-dialog");
      if (closeButton) { actions.insertBefore(infoButton, closeButton); actions.insertBefore(focusButton, closeButton); }
      else { actions.append(infoButton, focusButton); }
      infoButton.addEventListener("click", () => { const item = T.getActiveItem(); if (item) openGameInfo(item); });
      focusButton.addEventListener("click", toggleFocusMode);
    }
    buildTouchPad();
    syncTouchControls();
  }

  // ---------------------------------------------------------------------------
  // Save Manager: supported game saves, checkpoints, slots, recovery and backups.
  // ---------------------------------------------------------------------------
  const SAVE_API = () => window.TurboGameSaves || null;
  const SM_STORE = { meta: "savemgr:meta", slots: "savemgr:slots", checkpoints: "savemgr:checkpoints", recovery: "savemgr:recovery", quarantine: "savemgr:quarantine" };
  const SM_LOCK_KEY = "turbogames:savemgr:lock";
  const SM = { selected: null, status: null };

  function formatSaveStamp(ms) {
    const value = Number(ms);
    if (!Number.isFinite(value) || value <= 0) return "Not recorded";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleString([], { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  function saveFileSlug(text) { return String(text || "save").replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "save"; }
  function downloadTextFile(filename, text, type = "application/json") {
    try {
      const blob = new Blob([text], { type });
      const url = URL.createObjectURL(blob);
      const anchor = el("a", { href: url, download: filename });
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return true;
    } catch { return false; }
  }
  function saveEntriesRaw() {
    const api = SAVE_API();
    if (!api) return [];
    try { return api.entries().map(entry => ({ id: entry.id, raw: typeof entry.raw === "string" ? entry.raw : "" })); }
    catch { return []; }
  }
  function saveGameInfo(id) {
    const item = itemsById.get(id);
    const compat = S.classifyItem(item || null);
    return { item, title: item?.title || id, engine: compat.engine, compat };
  }
  function loadSaveManager() {
    return {
      meta: S.normalizeMeta(store.get(SM_STORE.meta, null)),
      slots: S.normalizeSlots(store.get(SM_STORE.slots, null)),
      checkpoints: S.normalizeCheckpoints(store.get(SM_STORE.checkpoints, null)),
      recovery: S.normalizeRecoveryPoints(store.get(SM_STORE.recovery, null)),
      quarantine: S.normalizeQuarantine(store.get(SM_STORE.quarantine, null))
    };
  }
  function saveManagerFingerprint(entries = saveEntriesRaw()) {
    return S.checksum(JSON.stringify([...entries].sort((a, b) => a.id.localeCompare(b.id))));
  }
  function currentRawFor(id) {
    const entry = saveEntriesRaw().find(item => item.id === id);
    return entry ? entry.raw : null;
  }
  function saveRows(meta, manager) {
    return saveEntriesRaw().map(entry => {
      const parsed = S.parseSaveRecord(entry.raw);
      if (parsed.status === "empty") return null;
      const info = saveGameInfo(entry.id);
      return {
        id: entry.id, raw: entry.raw, parsed, ...info, meta: meta.games[entry.id] || null,
        lastPlayed: Number(stats.games?.[entry.id]?.last) || 0, bytes: parsed.bytes, keys: parsed.keys,
        corrupt: parsed.status === "corrupt", slots: manager.slots[entry.id] || {}, checkpoints: manager.checkpoints[entry.id] || []
      };
    }).filter(Boolean).sort((a, b) => (b.meta?.lastSaved || b.lastPlayed || 0) - (a.meta?.lastSaved || a.lastPlayed || 0) || a.title.localeCompare(b.title));
  }
  function syncSaveMeta() {
    const meta = S.normalizeMeta(store.get(SM_STORE.meta, null));
    const entries = saveEntriesRaw();
    const seen = new Set();
    let changed = false;
    const now = Date.now();
    for (const entry of entries) {
      const parsed = S.parseSaveRecord(entry.raw);
      if (parsed.status === "empty") continue;
      seen.add(entry.id);
      const hash = S.checksum(entry.raw);
      const existing = meta.games[entry.id];
      if (existing && existing.hash === hash && existing.bytes === parsed.bytes && existing.corrupt === (parsed.status === "corrupt")) continue;
      const lastPlayed = Number(stats.games?.[entry.id]?.last) || 0;
      meta.games[entry.id] = {
        lastSaved: existing ? now : (lastPlayed || now), bytes: parsed.bytes, keys: parsed.keys, hash, approx: !existing, corrupt: parsed.status === "corrupt"
      };
      changed = true;
    }
    for (const id of Object.keys(meta.games)) if (!seen.has(id)) { delete meta.games[id]; changed = true; }
    if (changed) { meta.updatedAt = now; store.set(SM_STORE.meta, meta); }
    return meta;
  }
  function markSaveMeta(id, data, savedAt) {
    const clean = S.cleanSaveData(data);
    const raw = JSON.stringify(clean);
    const meta = S.normalizeMeta(store.get(SM_STORE.meta, null));
    meta.games[id] = { lastSaved: Number.isFinite(savedAt) && savedAt > 0 ? savedAt : Date.now(), bytes: S.utf8Bytes(raw), keys: Object.keys(clean).length, hash: S.checksum(raw), approx: false, corrupt: false };
    meta.updatedAt = Date.now();
    store.set(SM_STORE.meta, meta);
  }
  function noteSaveWritten(id) {
    const meta = S.normalizeMeta(store.get(SM_STORE.meta, null));
    const entry = saveEntriesRaw().find(item => item.id === id);
    if (!entry) delete meta.games[id];
    else {
      const parsed = S.parseSaveRecord(entry.raw);
      if (parsed.status === "empty") delete meta.games[id];
      else meta.games[id] = { lastSaved: Date.now(), bytes: parsed.bytes, keys: parsed.keys, hash: S.checksum(entry.raw), approx: false, corrupt: parsed.status === "corrupt" };
    }
    meta.updatedAt = Date.now();
    store.set(SM_STORE.meta, meta);
    refreshSaveManagerUI();
  }
  function acquireSaveLock() {
    const owner = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      const raw = localStorage.getItem(SM_LOCK_KEY);
      if (raw) {
        try { const lock = JSON.parse(raw); if (lock && lock.owner && Date.now() - Number(lock.at || 0) < 4000) return null; } catch {}
      }
      localStorage.setItem(SM_LOCK_KEY, JSON.stringify({ owner, at: Date.now() }));
      const check = JSON.parse(localStorage.getItem(SM_LOCK_KEY) || "null");
      if (check && check.owner === owner) return owner;
    } catch {}
    return null;
  }
  function saveLockError() {
    try { const probe = "turbogames:savemgr:probe"; localStorage.setItem(probe, "1"); localStorage.removeItem(probe); return "Another tab is changing saves right now. Wait a moment and try again."; }
    catch { return "Browser storage is full or unavailable. Nothing was changed."; }
  }
  function releaseSaveLock(owner) {
    try {
      const lock = JSON.parse(localStorage.getItem(SM_LOCK_KEY) || "null");
      if (lock && lock.owner === owner) localStorage.removeItem(SM_LOCK_KEY);
    } catch {}
  }
  function localChars() {
    let chars = 0;
    try { for (let i = 0; i < localStorage.length; i += 1) { const key = localStorage.key(i); if (key) chars += key.length + (localStorage.getItem(key) || "").length; } } catch {}
    return chars;
  }
  function saveRecoveryPoints(points) {
    const normalized = S.normalizeRecoveryPoints(points);
    for (let len = normalized.length; len >= 1; len -= 1) if (store.set(SM_STORE.recovery, normalized.slice(0, len))) return normalized.slice(0, len);
    return null;
  }
  function addRecoveryPoint(label, manager) {
    const existing = S.normalizeRecoveryPoints(store.get(SM_STORE.recovery, null));
    const current = manager || loadSaveManager();
    const point = S.makeRecoveryPoint({ label, entries: saveEntriesRaw(), manager: { slots: current.slots, checkpoints: current.checkpoints }, now: Date.now() });
    const saved = saveRecoveryPoints(S.pushRecovery(existing, point));
    return saved ? { ok: true, point, points: saved } : { ok: false, error: "Not enough browser storage to save a recovery point. Nothing was changed." };
  }
  function restoreSingleRaw(api, id, raw) {
    if (raw === null) { api.remove(id); return; }
    const parsed = S.parseSaveRecord(raw);
    if (parsed.status === "ok") api.write(id, parsed.data);
    else if (parsed.status === "corrupt") api.writeRaw(id, raw);
    else api.remove(id);
  }
  function restoreSavesSnapshot(snapshot, savedAtMap) {
    const api = SAVE_API();
    if (!api) return { ok: false, error: "The save bridge is not ready yet." };
    const current = saveEntriesRaw();
    const meta = S.normalizeMeta(store.get(SM_STORE.meta, null));
    const failures = [];
    let changed = 0;
    const now = Date.now();
    for (const entry of current) {
      if (Object.prototype.hasOwnProperty.call(snapshot, entry.id)) continue;
      if (api.remove(entry.id)?.persisted) changed += 1; else failures.push(entry.id);
    }
    for (const [id, raw] of Object.entries(snapshot)) {
      const existing = current.find(entry => entry.id === id);
      if (existing && existing.raw === raw) continue;
      const parsed = S.parseSaveRecord(raw);
      let res;
      if (parsed.status === "ok") res = api.write(id, parsed.data);
      else if (parsed.status === "corrupt") res = api.writeRaw(id, raw);
      else res = api.remove(id);
      if (res?.ok && res.persisted) changed += 1; else failures.push(id);
    }
    for (const id of Object.keys(meta.games)) if (!Object.prototype.hasOwnProperty.call(snapshot, id)) delete meta.games[id];
    for (const [id, raw] of Object.entries(snapshot)) {
      const parsed = S.parseSaveRecord(raw);
      const savedAt = Number(savedAtMap?.[id]);
      const stamp = Number.isFinite(savedAt) && savedAt > 0 ? savedAt : now;
      if (parsed.status === "ok") meta.games[id] = { lastSaved: stamp, bytes: parsed.bytes, keys: parsed.keys, hash: S.checksum(raw), approx: false, corrupt: false };
      else if (parsed.status === "corrupt") meta.games[id] = { lastSaved: stamp, bytes: parsed.bytes, keys: 0, hash: S.checksum(raw), approx: false, corrupt: true };
      else delete meta.games[id];
    }
    meta.updatedAt = now;
    store.set(SM_STORE.meta, meta);
    return { ok: failures.length === 0, changed, failures };
  }
  function applySavesWithUndo(targetSaves, label, managerTarget, savedAtMap) {
    const api = SAVE_API();
    if (!api) return { ok: false, error: "The save bridge is not ready yet." };
    const lock = acquireSaveLock();
    if (!lock) return { ok: false, error: saveLockError() };
    try {
      const beforeManager = loadSaveManager();
      const undo = addRecoveryPoint(label, beforeManager);
      if (!undo.ok) return { ok: false, error: undo.error };
      if (managerTarget) {
        const slotsOk = managerTarget.slots === undefined || store.set(SM_STORE.slots, S.normalizeSlots(managerTarget.slots));
        const cpOk = managerTarget.checkpoints === undefined || store.set(SM_STORE.checkpoints, S.normalizeCheckpoints(managerTarget.checkpoints));
        if (!slotsOk || !cpOk) {
          if (managerTarget.slots !== undefined) store.set(SM_STORE.slots, beforeManager.slots);
          if (managerTarget.checkpoints !== undefined) store.set(SM_STORE.checkpoints, beforeManager.checkpoints);
          return { ok: false, error: "Not enough browser storage to apply this change. Nothing was changed." };
        }
      }
      const result = restoreSavesSnapshot(targetSaves, savedAtMap);
      if (!result.ok) {
        restoreSavesSnapshot(undo.point.saves);
        if (managerTarget) {
          if (managerTarget.slots !== undefined) store.set(SM_STORE.slots, beforeManager.slots);
          if (managerTarget.checkpoints !== undefined) store.set(SM_STORE.checkpoints, beforeManager.checkpoints);
        }
        return { ok: false, error: "Browser storage could not keep the change. The earlier saves were kept." };
      }
      return { ok: true, changed: result.changed };
    } finally { releaseSaveLock(lock); }
  }
  function writeSingleSaveWithRecovery(id, data, label, savedAt) {
    const api = SAVE_API();
    if (!api) return { ok: false, error: "The save bridge is not ready yet." };
    const lock = acquireSaveLock();
    if (!lock) return { ok: false, error: saveLockError() };
    try {
      const before = currentRawFor(id);
      const recovery = addRecoveryPoint(label);
      if (!recovery.ok) return { ok: false, error: recovery.error };
      const res = api.write(id, data);
      if (!res?.ok || !res.persisted) {
        restoreSingleRaw(api, id, before);
        return { ok: false, error: "Browser storage could not keep this change. The earlier save was kept." };
      }
      markSaveMeta(id, data, savedAt);
      return { ok: true };
    } finally { releaseSaveLock(lock); }
  }
  function deleteSaveWithRecovery(id, title) {
    const api = SAVE_API();
    if (!api) return { ok: false, error: "The save bridge is not ready yet." };
    const lock = acquireSaveLock();
    if (!lock) return { ok: false, error: saveLockError() };
    try {
      const recovery = addRecoveryPoint(`Before deleting save for ${title}`);
      if (!recovery.ok) return { ok: false, error: recovery.error };
      const res = api.remove(id);
      if (!res?.persisted) return { ok: false, error: "Browser storage could not remove the save. Nothing was changed." };
      const meta = S.normalizeMeta(store.get(SM_STORE.meta, null));
      delete meta.games[id];
      meta.updatedAt = Date.now();
      store.set(SM_STORE.meta, meta);
      return { ok: true };
    } finally { releaseSaveLock(lock); }
  }
  function refreshSaveManagerUI() { if (dialogIsOpen("tg-save-dialog")) renderSaveManager(); }
  function smStatus(text, tone = "good") {
    SM.status = { text, tone };
    const node = $("#tg-save-status");
    if (!node) return;
    node.className = `tg-backup-status ${tone === "bad" ? "is-bad" : "is-good"}`;
    node.textContent = text;
  }
  function showPreviewDialog({ eyebrow = "Restore preview", title, nodes = [], confirmLabel = "Confirm", danger = false, onConfirm }) {
    const dialog = ensureDialog("tg-save-preview-dialog", eyebrow, title);
    dialog.querySelector(".tg-sheet-shell")?.classList.remove("tg-sheet-small");
    const eyebrowNode = dialog.querySelector(".eyebrow");
    if (eyebrowNode) eyebrowNode.textContent = eyebrow;
    const titleNode = $("#tg-save-preview-dialog-title");
    if (titleNode) titleNode.textContent = title;
    const body = $("#tg-save-preview-dialog-body");
    body.replaceChildren();
    const status = el("p", { class: "tg-backup-status", id: "tg-save-preview-status", role: "status", "aria-live": "polite" }, "");
    const cancel = el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-save-preview-cancel", onclick: () => dialog.close() }, "Cancel");
    const confirm = el("button", { type: "button", class: `primary-action tg-compact-action${danger ? " tg-danger-action" : ""}`, id: "tg-save-preview-confirm", onclick: async () => {
      if (confirm.disabled) return;
      confirm.disabled = true;
      cancel.disabled = true;
      const label = confirm.textContent;
      confirm.textContent = "Working…";
      try {
        const result = await onConfirm();
        if (result && result.ok) { dialog.close(); return; }
        status.className = "tg-backup-status is-bad";
        status.textContent = (result && result.error) || "The change could not be applied.";
      } catch {
        status.className = "tg-backup-status is-bad";
        status.textContent = "The change could not be applied.";
      } finally {
        confirm.disabled = false;
        cancel.disabled = false;
        confirm.textContent = label;
      }
    } }, confirmLabel);
    body.append(el("div", { class: "tg-save-preview" }, nodes), el("div", { class: "tg-backup-actions tg-save-preview-actions" }, cancel, confirm), status);
    wireSheet(dialog);
    try { dialog.showModal(); } catch { dialog.setAttribute("open", ""); }
    cancel.focus({ preventScroll: true });
  }
  function saveKeyList(keys) {
    if (!keys.length) return null;
    const shown = keys.slice(0, 8);
    const node = el("p", { class: "tg-save-keylist" }, el("span", {}, "Keys: "));
    shown.forEach((key, index) => { if (index) node.append(" "); node.append(el("code", {}, key)); });
    if (keys.length > shown.length) node.append(` +${keys.length - shown.length} more`);
    return node;
  }
  function saveChangePreviewNodes(preview, { sourceText, currentLabel = "Current save", incomingLabel = "Copy" } = {}) {
    const nodes = [];
    if (sourceText) nodes.push(el("p", { class: "tg-save-preview-lead" }, sourceText));
    const keyCount = n => `${n} ${n === 1 ? "key" : "keys"}`;
    const currentText = preview.current.status === "ok" ? `${keyCount(preview.current.keys)} · ${S.formatBytes(preview.current.bytes)}` : preview.current.status === "corrupt" ? "Damaged (raw copy kept in recovery)" : "No save yet";
    nodes.push(el("div", { class: "tg-save-preview-grid" },
      el("div", {}, el("span", { class: "tg-save-preview-label" }, currentLabel), el("strong", {}, currentText)),
      el("div", {}, el("span", { class: "tg-save-preview-label" }, incomingLabel), el("strong", {}, `${keyCount(preview.incoming.keys)} · ${S.formatBytes(preview.incoming.bytes)}`)),
      el("div", {}, el("span", { class: "tg-save-preview-label" }, "New keys"), el("strong", {}, String(preview.adds))),
      el("div", {}, el("span", { class: "tg-save-preview-label" }, "Overwritten keys"), el("strong", {}, String(preview.overwrites))),
      el("div", {}, el("span", { class: "tg-save-preview-label" }, "Removed keys"), el("strong", {}, String(preview.removes))),
      el("div", {}, el("span", { class: "tg-save-preview-label" }, "Result size"), el("strong", {}, S.formatBytes(preview.resultBytes)))));
    if (preview.currentCorrupt) nodes.push(el("p", { class: "tg-save-warning" }, "The current save is damaged. The recovery point keeps its raw bytes before the new data replaces it."));
    if (preview.willOverwrite) nodes.push(el("p", { class: "tg-save-warning" }, "This replaces existing save data for this game. A recovery point is saved automatically first."));
    else if (preview.changes) nodes.push(el("p", { class: "tg-save-note" }, "Only missing keys are added. Existing keys stay."));
    else nodes.push(el("p", { class: "tg-save-note" }, "This changes nothing: the current save already has the same data."));
    if (preview.mode === "merge" && preview.changed.length) nodes.push(el("p", { class: "tg-save-note" }, `${preview.changed.length} existing ${preview.changed.length === 1 ? "key differs" : "keys differ"} and will be kept. Choose replace to use the copy's values.`));
    if (preview.added.length) nodes.push(el("div", { class: "tg-save-preview-keys" }, el("span", { class: "tg-save-label" }, "New keys"), saveKeyList(preview.added)));
    if (preview.mode === "replace" && preview.changed.length) nodes.push(el("div", { class: "tg-save-preview-keys" }, el("span", { class: "tg-save-label" }, "Overwritten keys"), saveKeyList(preview.changed)));
    if (preview.mode === "replace" && preview.removed.length) nodes.push(el("div", { class: "tg-save-preview-keys" }, el("span", { class: "tg-save-label" }, "Removed keys"), saveKeyList(preview.removed)));
    return nodes;
  }
  function openGameImportPreview(envelope, targetId) {
    const info = saveGameInfo(targetId);
    const currentRaw = currentRawFor(targetId);
    const diffHost = el("div", { class: "tg-save-preview-diff" });
    const modeName = "tg-save-import-mode";
    const choices = [["merge", "Keep my current save and add missing keys"], ["replace", "Replace the current save with this copy"]];
    const selectedMode = () => modeBox.querySelector(`input[name="${modeName}"]:checked`)?.value === "replace" ? "replace" : "merge";
    const modeBox = el("div", { class: "tg-save-modes", role: "radiogroup", "aria-label": "Import mode" },
      choices.map(([value, label]) => el("label", {}, el("input", { type: "radio", name: modeName, value, checked: value === "merge", onchange: () => refresh() }), el("span", {}, label))));
    function refresh() {
      const preview = S.previewSaveChange(currentRaw, envelope.data, selectedMode());
      if (!preview.ok) { diffHost.replaceChildren(el("p", { class: "tg-save-warning" }, preview.error)); return; }
      diffHost.replaceChildren(...saveChangePreviewNodes(preview, { sourceText: `Save file for ${info.title}${envelope.savedAt ? ` · saved ${formatSaveStamp(envelope.savedAt)}` : ""}.`, incomingLabel: "Save file" }));
    }
    refresh();
    showPreviewDialog({
      eyebrow: "Restore preview", title: `Import save for ${info.title}`,
      nodes: [
        el("p", { class: "tg-save-compat" }, el("strong", {}, `${info.compat.label}: `), info.compat.note),
        modeBox, diffHost,
        el("p", { class: "tg-save-note" }, "A recovery point of the current saves is saved automatically before this import.")
      ],
      confirmLabel: "Apply save",
      onConfirm: () => {
        if (currentRawFor(targetId) !== currentRaw) return { ok: false, error: "The save changed in another tab after this preview opened. Close this window and try again." };
        const res = writeSingleSaveWithRecovery(targetId, envelope.data, `Before importing save for ${info.title}`, envelope.savedAt || Date.now());
        if (!res.ok) return res;
        SM.selected = targetId;
        smStatus(`Save imported for ${info.title}.`);
        renderSaveManager();
        return { ok: true };
      }
    });
  }
  async function handleGameImportFile(file, targetId) {
    try {
      if (!file) return;
      if (file.size > S.MAX_IMPORT_BYTES) { smStatus("That file is too large to be a save file (over 6 MB).", "bad"); return; }
      const text = await file.text();
      const parsed = S.parseGameExport(text);
      if (!parsed.ok) { smStatus(parsed.error, "bad"); return; }
      const envelope = parsed.envelope;
      if (!itemsById.has(envelope.gameId)) { smStatus(`This save belongs to ${envelope.title || envelope.gameId}, which is not in the catalog.`, "bad"); return; }
      if (targetId && envelope.gameId !== targetId) { smStatus(`This save is for ${saveGameInfo(envelope.gameId).title}, not ${saveGameInfo(targetId).title}.`, "bad"); return; }
      openGameImportPreview(envelope, envelope.gameId);
    } catch { smStatus("The save file could not be read.", "bad"); }
  }
  function createCheckpoint(row, label) {
    const made = S.makeEntry({
      gameId: row.id, kind: "checkpoint",
      label: label || `Checkpoint ${new Date().toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`,
      data: row.parsed.data, savedAt: row.meta?.lastSaved || Date.now(), engine: row.engine
    });
    if (!made.ok) { smStatus(made.error, "bad"); return; }
    const manager = loadSaveManager();
    const added = S.addCheckpoint(manager.checkpoints, row.id, made.entry);
    if (!added.ok) { smStatus(added.error, "bad"); return; }
    if (!store.set(SM_STORE.checkpoints, added.checkpoints)) { smStatus("Could not save the checkpoint. Browser storage is full or unavailable.", "bad"); return; }
    smStatus(`Checkpoint saved for ${row.title}.`);
    renderSaveManager();
  }
  function requestSlotSave(row, index) {
    const made = S.makeEntry({ gameId: row.id, kind: "slot", slot: index, label: `Slot ${index}`, data: row.parsed.data, savedAt: row.meta?.lastSaved || Date.now(), engine: row.engine });
    if (!made.ok) { smStatus(made.error, "bad"); return; }
    const doSave = () => {
      const current = loadSaveManager();
      const set = S.setSlot(current.slots, row.id, index, made.entry);
      if (!set.ok) { smStatus(set.error, "bad"); return; }
      if (!store.set(SM_STORE.slots, set.slots)) { smStatus("Could not save the slot. Browser storage is full or unavailable.", "bad"); return; }
      smStatus(`Saved ${row.title} to slot ${index}.`);
      renderSaveManager();
    };
    const existing = loadSaveManager().slots[row.id]?.[String(index)];
    if (!existing) { doSave(); return; }
    showPreviewDialog({
      eyebrow: "Save slots", title: `Replace slot ${index}?`,
      nodes: [
        el("p", { class: "tg-save-preview-lead" }, `Slot ${index} for ${row.title} already holds a copy from ${formatSaveStamp(existing.createdAt)} (${S.formatBytes(existing.bytes)}).`),
        el("p", { class: "tg-save-note" }, "This replaces the copy in this slot. Your current game save is not changed.")
      ],
      confirmLabel: `Replace slot ${index}`,
      onConfirm: () => { doSave(); return { ok: true }; }
    });
  }
  function requestSlotRestore(row, index, entry) {
    const currentRaw = currentRawFor(row.id);
    const preview = S.previewSaveChange(currentRaw, entry.data, "replace");
    if (!preview.ok) { smStatus(preview.error, "bad"); return; }
    showPreviewDialog({
      eyebrow: "Restore preview", title: `Restore slot ${index} for ${row.title}`,
      nodes: [
        ...saveChangePreviewNodes(preview, { sourceText: `Slot ${index} saved ${formatSaveStamp(entry.createdAt)}.`, incomingLabel: "Slot copy" }),
        el("p", { class: "tg-save-note" }, "The current save for this game is replaced with the slot copy. A recovery point is saved first.")
      ],
      confirmLabel: "Restore slot",
      onConfirm: () => {
        if (currentRawFor(row.id) !== currentRaw) return { ok: false, error: "The save changed in another tab after this preview opened. Close this window and try again." };
        const res = writeSingleSaveWithRecovery(row.id, entry.data, `Before restoring ${row.title} slot ${index}`, entry.savedAt || Date.now());
        if (!res.ok) return res;
        smStatus(`Restored ${row.title} from slot ${index}.`);
        renderSaveManager();
        return { ok: true };
      }
    });
  }
  function requestCheckpointRestore(row, entry) {
    const currentRaw = currentRawFor(row.id);
    const preview = S.previewSaveChange(currentRaw, entry.data, "replace");
    if (!preview.ok) { smStatus(preview.error, "bad"); return; }
    showPreviewDialog({
      eyebrow: "Restore preview", title: `Restore checkpoint for ${row.title}`,
      nodes: [
        ...saveChangePreviewNodes(preview, { sourceText: `Checkpoint "${entry.label}" from ${formatSaveStamp(entry.createdAt)}.`, incomingLabel: "Checkpoint" }),
        el("p", { class: "tg-save-note" }, "The current save for this game is replaced with the checkpoint. A recovery point is saved first.")
      ],
      confirmLabel: "Restore checkpoint",
      onConfirm: () => {
        if (currentRawFor(row.id) !== currentRaw) return { ok: false, error: "The save changed in another tab after this preview opened. Close this window and try again." };
        const res = writeSingleSaveWithRecovery(row.id, entry.data, `Before restoring ${row.title} checkpoint`, entry.savedAt || Date.now());
        if (!res.ok) return res;
        smStatus(`Restored ${row.title} from checkpoint "${entry.label}".`);
        renderSaveManager();
        return { ok: true };
      }
    });
  }
  function requestCheckpointDelete(row, entry) {
    showPreviewDialog({
      eyebrow: "Delete confirmation", title: "Delete checkpoint?", danger: true,
      nodes: [el("p", { class: "tg-save-preview-lead" }, `Delete checkpoint "${entry.label}" for ${row.title} (${formatSaveStamp(entry.createdAt)}, ${S.formatBytes(entry.bytes)})?`), el("p", { class: "tg-save-note" }, "Your current game save is not changed.")],
      confirmLabel: "Delete checkpoint",
      onConfirm: () => {
        const next = S.removeCheckpoint(loadSaveManager().checkpoints, row.id, entry.id);
        if (!store.set(SM_STORE.checkpoints, next)) return { ok: false, error: "Browser storage could not update checkpoints. Nothing was changed." };
        smStatus(`Checkpoint deleted for ${row.title}.`);
        renderSaveManager();
        return { ok: true };
      }
    });
  }
  function requestSlotDelete(row, index) {
    showPreviewDialog({
      eyebrow: "Delete confirmation", title: "Delete slot copy?", danger: true,
      nodes: [el("p", { class: "tg-save-preview-lead" }, `Delete Save Manager slot ${index} for ${row.title}?`), el("p", { class: "tg-save-note" }, "Your current game save is not changed.")],
      confirmLabel: "Delete slot copy",
      onConfirm: () => {
        const next = S.clearSlot(loadSaveManager().slots, row.id, index);
        if (!store.set(SM_STORE.slots, next)) return { ok: false, error: "Browser storage could not update slots. Nothing was changed." };
        smStatus(`Slot ${index} cleared for ${row.title}.`);
        renderSaveManager();
        return { ok: true };
      }
    });
  }
  function confirmDeleteGame(row) {
    showPreviewDialog({
      eyebrow: "Delete confirmation", title: `Delete save for ${row.title}?`, danger: true,
      nodes: [
        el("p", { class: "tg-save-preview-lead" }, `${row.title} keeps ${row.keys} ${row.keys === 1 ? "key" : "keys"} (${S.formatBytes(row.bytes)}) in this browser.`),
        el("p", { class: "tg-save-warning" }, "The game starts with no progress for this title. Other games, favorites, stats and Passport progress are not changed."),
        el("p", { class: "tg-save-note" }, "A recovery point keeps a copy of this save so you can undo the deletion.")
      ],
      confirmLabel: "Delete save",
      onConfirm: () => {
        if (currentRawFor(row.id) !== row.raw) return { ok: false, error: "The save changed in another tab after this confirmation opened. Close this window and try again." };
        const res = deleteSaveWithRecovery(row.id, row.title);
        if (!res.ok) return res;
        if (SM.selected === row.id) SM.selected = null;
        smStatus(`Save deleted for ${row.title}. A recovery point keeps a copy.`);
        renderSaveManager();
        return { ok: true };
      }
    });
  }
  function confirmDeleteQuarantine(item) {
    const info = saveGameInfo(item.id);
    showPreviewDialog({
      eyebrow: "Delete confirmation", title: "Delete kept damaged data?", danger: true,
      nodes: [el("p", { class: "tg-save-preview-lead" }, `Delete the kept damaged copy for ${info.title} from ${formatSaveStamp(item.at)} (${S.formatBytes(item.bytes)})?`), el("p", { class: "tg-save-note" }, "This does not change the current save for this game.")],
      confirmLabel: "Delete kept copy",
      onConfirm: () => {
        const manager = loadSaveManager();
        const next = manager.quarantine.filter(entry => !(entry.id === item.id && entry.at === item.at && entry.raw === item.raw));
        if (!store.set(SM_STORE.quarantine, next)) return { ok: false, error: "Browser storage could not update the kept copies. Nothing was changed." };
        smStatus("Kept damaged data deleted.");
        renderSaveManager();
        return { ok: true };
      }
    });
  }
  function exportGameSave(row) {
    const envelope = S.buildGameExport({ gameId: row.id, title: row.title, engine: row.engine, savedAt: row.meta?.lastSaved || row.lastPlayed || null, data: row.parsed.data });
    const ok = downloadTextFile(`turbogames-save-${saveFileSlug(row.title)}-${dayKey()}.json`, JSON.stringify(envelope, null, 2));
    smStatus(ok ? `Save exported for ${row.title}. Keep the file private: it holds game progress.` : "The browser blocked the download. Try a different browser.", ok ? "good" : "bad");
  }
  function downloadRawSave(id, raw, title) {
    const ok = downloadTextFile(`turbogames-raw-${saveFileSlug(title)}-${dayKey()}.txt`, raw, "text/plain");
    smStatus(ok ? `Raw save data downloaded for ${title}.` : "The browser blocked the download. Try a different browser.", ok ? "good" : "bad");
  }
  function confirmRestoreRecovery(point) {
    const beforeFingerprint = saveManagerFingerprint();
    const currentMap = new Map(saveEntriesRaw().map(entry => [entry.id, entry.raw]));
    const ids = [...new Set([...Object.keys(point.saves), ...currentMap.keys()])].sort((a, b) => saveGameInfo(a).title.localeCompare(saveGameInfo(b).title));
    const counts = { add: 0, restore: 0, remove: 0, same: 0 };
    const rows = ids.map(id => {
      const targetRaw = point.saves[id];
      const curRaw = currentMap.get(id);
      const info = saveGameInfo(id);
      if (targetRaw !== undefined) {
        const parsed = S.parseSaveRecord(targetRaw);
        const size = parsed.status === "ok" ? `${parsed.keys} ${parsed.keys === 1 ? "key" : "keys"} · ${S.formatBytes(parsed.bytes)}` : `Damaged raw data · ${S.formatBytes(parsed.bytes)}`;
        if (curRaw === undefined) { counts.add += 1; return { id, title: info.title, action: "Add", detail: size }; }
        if (curRaw === targetRaw) { counts.same += 1; return { id, title: info.title, action: "Same", detail: "No change" }; }
        counts.restore += 1;
        return { id, title: info.title, action: "Restore", detail: `Replaces the current save · ${size}` };
      }
      counts.remove += 1;
      return { id, title: info.title, action: "Remove", detail: "Not in this recovery point" };
    });
    showPreviewDialog({
      eyebrow: "Restore preview", title: `Restore recovery point: ${point.label}`,
      nodes: [
        el("p", { class: "tg-save-preview-lead" }, `Saved ${formatSaveStamp(point.at)}${point.manager ? " · includes checkpoints and slots" : ""}.`),
        el("div", { class: "tg-save-preview-grid" },
          el("div", {}, el("span", { class: "tg-save-preview-label" }, "Added games"), el("strong", {}, String(counts.add))),
          el("div", {}, el("span", { class: "tg-save-preview-label" }, "Restored games"), el("strong", {}, String(counts.restore))),
          el("div", {}, el("span", { class: "tg-save-preview-label" }, "Removed games"), el("strong", {}, String(counts.remove))),
          el("div", {}, el("span", { class: "tg-save-preview-label" }, "Same games"), el("strong", {}, String(counts.same)))),
        el("p", { class: "tg-save-warning" }, "This replaces your current game saves with this recovery point. The current saves are kept in a new recovery point first."),
        el("div", { class: "tg-save-recovery-list" }, rows.map(row => el("div", { class: "tg-save-preview-row" }, el("strong", {}, row.title), el("span", { class: `tg-save-badge${row.action === "Remove" ? " is-bad" : row.action === "Same" ? " is-quiet" : ""}` }, row.action), el("span", { class: "tg-save-preview-detail" }, row.detail))))
      ],
      confirmLabel: "Restore recovery point",
      onConfirm: () => {
        if (saveManagerFingerprint() !== beforeFingerprint) return { ok: false, error: "Saves changed in another tab after this preview opened. Close this window and try again." };
        const res = applySavesWithUndo(point.saves, `Before restoring recovery point "${point.label}"`, point.manager ? { slots: point.manager.slots, checkpoints: point.manager.checkpoints } : null);
        if (!res.ok) return res;
        smStatus(`Recovery point "${point.label}" restored.`);
        renderSaveManager();
        return { ok: true };
      }
    });
  }
  async function handleLibraryImportFile(file) {
    try {
      if (!file) return;
      if (file.size > S.MAX_BACKUP_BYTES) { smStatus("That file is too large to be a TurboGames backup (over 32 MB).", "bad"); return; }
      let data;
      try { data = JSON.parse(await file.text()); }
      catch { smStatus("That file is not valid JSON.", "bad"); return; }
      if (!data || typeof data !== "object" || data.app !== "TurboGames") { smStatus("That file is not a TurboGames backup.", "bad"); return; }
      openLibraryImportPreview(data);
    } catch { smStatus("The backup file could not be read.", "bad"); }
  }
  function openLibraryImportPreview(data) {
    const fingerprint = saveManagerFingerprint();
    const parsedSaves = data.saves ? S.parseLibrarySaves(data.saves) : null;
    const manager = loadSaveManager();
    const basePreview = parsedSaves && parsedSaves.ok ? S.previewLibrarySaves(saveEntriesRaw(), parsedSaves, "keep") : null;
    const addedSlots = parsedSaves && parsedSaves.ok ? S.mergeSlots(manager.slots, parsedSaves.slots).added : 0;
    const addedCheckpoints = parsedSaves && parsedSaves.ok ? S.mergeCheckpoints(manager.checkpoints, parsedSaves.checkpoints).added : 0;
    const nodes = [];
    const exported = Date.parse(data.exportedAt || "");
    nodes.push(el("p", { class: "tg-save-preview-lead" }, `TurboGames backup${Number.isFinite(exported) ? ` from ${formatSaveStamp(exported)}` : ""} · format version ${Number(data.version) || 1}.`));
    const hasLibraryData = ["favorites", "recent", "playlists", "ratings", "reports", "profile", "stats", "passport", "look"].filter(key => data[key] !== undefined);
    nodes.push(el("p", { class: "tg-save-note" }, `Library data: ${hasLibraryData.length ? hasLibraryData.join(", ") : "none"}. Existing library items are merged; Passport rewards are never counted twice.`));
    const modeName = "tg-save-library-mode";
    const selectedMode = () => modeBox?.querySelector(`input[name="${modeName}"]:checked`)?.value === "replace" ? "replace" : "keep";
    const applyCount = el("p", { class: "tg-save-preview-lead", id: "tg-save-library-apply-count" });
    let modeBox = null;
    if (!data.saves) {
      nodes.push(el("p", { class: "tg-save-note" }, "This backup has no game saves section (older TurboGames backup). Only library data is imported. Your current game saves stay as they are."));
      applyCount.textContent = "No game saves are in this backup. Current game saves stay.";
      nodes.push(applyCount);
    } else if (!parsedSaves || !parsedSaves.ok) {
      nodes.push(el("p", { class: "tg-save-warning" }, `The save section in this backup is damaged and is skipped. ${parsedSaves?.error || ""}`));
      applyCount.textContent = "Game saves are not changed.";
      nodes.push(applyCount);
    } else {
      if (basePreview.conflicts.length) {
        modeBox = el("div", { class: "tg-save-modes", role: "radiogroup", "aria-label": "Save conflicts" },
          [["keep", "Keep my current saves for games that differ (recommended)"], ["replace", "Replace games that differ with the backup saves"]].map(([value, label]) => el("label", {}, el("input", { type: "radio", name: modeName, value, checked: value === "keep", onchange: () => refreshCount() }), el("span", {}, label))));
        nodes.push(modeBox);
        const conflictRows = basePreview.conflicts.slice(0, 30).map(item => {
          const title = itemsById.get(item.id)?.title || item.title;
          const badge = item.currentCorrupt ? "Damaged current save" : "Differs";
          const detail = item.currentCorrupt ? "Choose replace to repair it from the backup" : `${item.changed} changed · ${item.added} new · ${item.removed} removed`;
          return el("div", { class: "tg-save-preview-row" }, el("strong", {}, title), el("span", { class: `tg-save-badge${item.currentCorrupt ? " is-bad" : ""}` }, badge), el("span", { class: "tg-save-preview-detail" }, detail));
        });
        nodes.push(el("div", { class: "tg-save-recovery-list" }, conflictRows));
      }
      nodes.push(el("div", { class: "tg-save-preview-grid" },
        el("div", {}, el("span", { class: "tg-save-preview-label" }, "New game saves"), el("strong", {}, String(basePreview.totals.added))),
        el("div", {}, el("span", { class: "tg-save-preview-label" }, "Differing saves"), el("strong", {}, String(basePreview.totals.conflicts))),
        el("div", {}, el("span", { class: "tg-save-preview-label" }, "Same saves"), el("strong", {}, String(basePreview.totals.same))),
        el("div", {}, el("span", { class: "tg-save-preview-label" }, "Damaged entries skipped"), el("strong", {}, String(basePreview.totals.damaged))),
        el("div", {}, el("span", { class: "tg-save-preview-label" }, "Slots added"), el("strong", {}, String(addedSlots))),
        el("div", {}, el("span", { class: "tg-save-preview-label" }, "Checkpoints added"), el("strong", {}, String(addedCheckpoints)))));
      nodes.push(applyCount);
      nodes.push(el("p", { class: "tg-save-note" }, "New game saves are added in both choices. Existing checkpoints and slots stay; new ones from the backup are added. A recovery point is saved automatically before the import."));
      function refreshCount() {
        const mode = selectedMode();
        const addedCount = basePreview.totals.added; const conflictCount = basePreview.totals.conflicts;
        applyCount.textContent = mode === "replace"
          ? `Will add ${addedCount} new game ${addedCount === 1 ? "save" : "saves"} and replace ${conflictCount} differing game ${conflictCount === 1 ? "save" : "saves"}.`
          : `Will add ${addedCount} new game ${addedCount === 1 ? "save" : "saves"} and keep your current saves for ${conflictCount} differing ${conflictCount === 1 ? "game" : "games"}.`;
      }
      refreshCount();
    }
    showPreviewDialog({
      eyebrow: "Restore preview", title: "Import library backup", nodes,
      confirmLabel: "Import backup",
      onConfirm: () => {
        const mode = selectedMode();
        if (saveManagerFingerprint() !== fingerprint) return { ok: false, error: "Saves changed in another tab after this preview opened. Close this window and open the import again." };
        const validSaves = parsedSaves && parsedSaves.ok && (Object.keys(parsedSaves.items).length + Object.keys(parsedSaves.slots).length + Object.keys(parsedSaves.checkpoints).length > 0);
        if (!validSaves) {
          const recovery = addRecoveryPoint("Before restoring library backup");
          if (!recovery.ok) return { ok: false, error: recovery.error };
        }
        const snapshot = backupPayload();
        snapshot.savedAt = new Date().toISOString();
        store.set("plus:recovery", snapshot);
        const applied = applyBackupData(data, { savesMode: mode });
        if (!applied.ok) return { ok: false, error: applied.error || "The backup could not be imported." };
        smStatus(`Backup imported. ${applied.changes} ${applied.changes === 1 ? "item" : "items"} added or updated.`);
        syncSaveMeta();
        renderSaveManager();
        return { ok: true };
      }
    });
  }
  function saveGuideNode() {
    const counts = {};
    for (const item of items) { const engine = S.classifyItem(item).engine; counts[engine] = (counts[engine] || 0) + 1; }
    const order = ["bridge", "godot", "unity", "gamemaker", "tgo", "arcade", "emulator", "worlds", "native-idb", "online"];
    const yes = value => value ? "Yes" : "No";
    const table = el("div", { class: "tg-save-guide-scroll" }, el("table", { class: "tg-save-guide-table" },
      el("thead", {}, el("tr", {}, ["Save type", "Titles", "Save list", "Checkpoints & slots", "Export / import", "Full backup", "Recovery points"].map(text => el("th", { scope: "col" }, text)))),
      el("tbody", {}, order.map(engine => { const info = S.ENGINES[engine]; return el("tr", {},
        el("th", { scope: "row" }, info.label), el("td", {}, String(counts[engine] || 0)), el("td", {}, yes(info.autoSave)), el("td", {}, yes(info.checkpoints)), el("td", {}, yes(info.exportImport)), el("td", {}, engine === "worlds" ? "Settings only" : yes(info.fullBackup)), el("td", {}, yes(info.recovery))); }))));
    return el("section", { class: "tg-save-section tg-save-guide", id: "tg-save-guide" },
      el("h3", {}, "Save compatibility"),
      el("p", { class: "tg-save-note" }, "Only games that actually write browser storage appear in the saved list. Most of the catalog titles do not write save data, so the list can be much shorter than the catalog."),
      table,
      el("div", { class: "tg-save-guide-notes" }, order.map(engine => el("p", {}, el("strong", {}, `${S.ENGINES[engine].label}: `), S.ENGINES[engine].note))),
      el("p", { class: "tg-save-note" }, "Bridge saves are limited to 8 MB per game. A full library backup includes only browser-storage game saves and Save Manager copies. Export emulator saves and local worlds separately inside each game."));
  }
  function saveGameDetail(row, manager, storageEnabled) {
    const wrap = el("div", { class: "tg-save-detail", "data-game-id": row.id });
    const compat = row.compat;
    wrap.append(el("p", { class: "tg-save-compat" }, el("strong", {}, `${compat.label}: `), compat.note));
    if (compat.id === "emulator") wrap.append(el("p", { class: "tg-save-warning" }, "This entry is browser-bridge data (usually emulator settings). Emulator battery saves and save states are not included. Use the emulator's Save / Export button to download them."));
    if (compat.id === "native-idb") wrap.append(el("p", { class: "tg-save-warning" }, "Eaglercraft 26.2 worlds live in native IndexedDB. They are not in this list or in backups."));
    if (!storageEnabled) wrap.append(el("p", { class: "tg-save-warning" }, "Browser storage is unavailable. Checkpoints, slots, deletes and imports cannot be saved on this device right now."));
    if (row.corrupt) {
      wrap.append(el("p", { class: "tg-save-warning" }, `This save cannot be read: ${row.parsed.reason || "the data is damaged."}`));
      wrap.append(el("p", { class: "tg-save-note" }, "The player treats this game as having no save until you restore a backup, checkpoint or slot. A raw copy is kept in recovery points when you delete or replace it."));
      wrap.append(el("div", { class: "tg-save-detail-actions" },
        el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-raw-export", onclick: () => downloadRawSave(row.id, row.raw, row.title) }, "Download raw data"),
        el("button", { type: "button", class: "secondary-action tg-compact-action tg-danger-action tg-save-delete", onclick: () => confirmDeleteGame(row) }, "Delete damaged save")));
      return wrap;
    }
    const fileInput = el("input", { type: "file", accept: "application/json,.json", class: "tg-file-input tg-save-import-file", hidden: true });
    fileInput.addEventListener("change", () => { const file = fileInput.files?.[0]; fileInput.value = ""; if (file) handleGameImportFile(file, row.id); });
    wrap.append(el("div", { class: "tg-save-detail-actions" },
      el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-export", onclick: () => exportGameSave(row) }, "Export save"),
      el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-import", onclick: () => fileInput.click() }, "Import save"),
      fileInput,
      el("button", { type: "button", class: "secondary-action tg-compact-action tg-danger-action tg-save-delete", onclick: () => confirmDeleteGame(row) }, "Delete save")));
    if (["godot", "unity", "gamemaker"].includes(compat.id)) {
      const files = S.userFiles(row.parsed.data);
      if (files.length) wrap.append(el("div", { class: "tg-save-godot" }, el("span", { class: "tg-save-label" }, compat.label), el("ul", {}, files.slice(0, 20).map(file => el("li", {}, `${file.name} · ${S.formatBytes(file.size)} · ${formatSaveStamp(file.time)}`)))));
      const native = S.nativeSlots(row.item, row.parsed.data);
      if (native.length) wrap.append(el("div", { class: "tg-save-native" }, el("span", { class: "tg-save-label" }, "Native game save files"), el("p", {}, native.map(slot => `Slot ${slot.slot}: ${slot.present ? `present (${S.formatBytes(slot.size)})` : "empty"}`).join(" · "))));
    }
    const keyEntries = Object.entries(row.parsed.data);
    if (keyEntries.length) wrap.append(el("details", { class: "tg-save-keys" }, el("summary", {}, `Saved keys (${keyEntries.length})`), el("ul", {}, keyEntries.slice(0, 40).map(([key, value]) => el("li", {}, el("code", {}, key), ` · ${S.formatBytes(S.utf8Bytes(value))}`))), keyEntries.length > 40 ? el("p", { class: "tg-save-note" }, `+${keyEntries.length - 40} more keys`) : null));
    if (compat.checkpoints) {
      const cpSection = el("section", { class: "tg-save-subsection tg-save-checkpoints" });
      cpSection.append(el("h4", {}, "Manual checkpoints"), el("p", { class: "tg-save-note" }, "A checkpoint copies this game's save now. Keep up to 8 per game and 2 MB in total."));
      const cpInput = el("input", { type: "text", class: "tg-save-input tg-save-cp-name", placeholder: "Checkpoint name (optional)", maxLength: 60, "aria-label": "Checkpoint name" });
      cpSection.append(el("div", { class: "tg-save-inline-form" }, cpInput, el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-checkpoint-new", disabled: !storageEnabled, onclick: () => createCheckpoint(row, cpInput.value.trim()) }, "New checkpoint")));
      const cps = row.checkpoints;
      cpSection.append(cps.length ? el("div", { class: "tg-save-items" }, cps.map(entry => el("div", { class: "tg-save-item tg-save-checkpoint-item", "data-checkpoint-id": entry.id },
        el("div", { class: "tg-save-item-copy" }, el("strong", {}, entry.label), el("span", {}, `${formatSaveStamp(entry.createdAt)} · ${S.formatBytes(entry.bytes)}`)),
        el("div", { class: "tg-save-item-actions" },
          el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-checkpoint-restore", disabled: !storageEnabled, onclick: () => requestCheckpointRestore(row, entry) }, "Preview restore"),
          el("button", { type: "button", class: "secondary-action tg-compact-action tg-danger-action tg-save-checkpoint-delete", disabled: !storageEnabled, onclick: () => requestCheckpointDelete(row, entry) }, "Delete"))))) : el("p", { class: "tg-save-empty" }, "No checkpoints for this game yet."));
      wrap.append(cpSection);
      const slotSection = el("section", { class: "tg-save-subsection tg-save-slots" });
      slotSection.append(el("h4", {}, "Save slots"), el("p", { class: "tg-save-note" }, "Three Save Manager slots hold copies for this game. They are separate from any save slots inside the game."));
      const slotNodes = [];
      for (let index = 1; index <= S.MAX_SLOTS; index += 1) {
        const entry = row.slots[String(index)];
        const actions = [];
        if (entry) {
          actions.push(el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-slot-restore", disabled: !storageEnabled, onclick: () => requestSlotRestore(row, index, entry) }, "Preview restore"));
          actions.push(el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-slot-save", disabled: !storageEnabled, onclick: () => requestSlotSave(row, index) }, "Replace with current"));
          actions.push(el("button", { type: "button", class: "secondary-action tg-compact-action tg-danger-action tg-save-slot-delete", disabled: !storageEnabled, onclick: () => requestSlotDelete(row, index) }, "Delete"));
        } else {
          actions.push(el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-slot-save", disabled: !storageEnabled, onclick: () => requestSlotSave(row, index) }, "Save current save"));
        }
        slotNodes.push(el("div", { class: "tg-save-slot", "data-slot": String(index) },
          el("div", { class: "tg-save-item-copy" }, el("strong", {}, `Slot ${index}`), el("span", {}, entry ? `${formatSaveStamp(entry.createdAt)} · ${S.formatBytes(entry.bytes)}` : "Empty")),
          el("div", { class: "tg-save-item-actions" }, actions)));
      }
      slotSection.append(el("div", { class: "tg-save-items" }, slotNodes));
      wrap.append(slotSection);
    } else {
      wrap.append(el("p", { class: "tg-save-note" }, "Checkpoints and save slots are not offered for this save type. Export and delete still work for browser-bridge data."));
    }
    return wrap;
  }
  function saveGameCard(row, manager, storageEnabled) {
    const selected = SM.selected === row.id;
    const slotCount = Object.keys(row.slots || {}).length;
    const card = el("article", { class: `tg-save-card${selected ? " is-open" : ""}${row.corrupt ? " is-damaged" : ""}`, "data-save-card": row.id });
    card.append(el("div", { class: "tg-save-row" },
      el("div", { class: "tg-save-row-main" },
        el("strong", {}, row.title),
        el("div", { class: "tg-save-badges" },
          el("span", { class: `tg-save-badge${row.corrupt ? " is-bad" : ""}` }, row.corrupt ? "Damaged save" : row.compat.badge),
          el("span", { class: "tg-save-badge is-quiet" }, row.compat.label),
          row.keys ? el("span", { class: "tg-save-badge is-quiet" }, `${row.keys} ${row.keys === 1 ? "key" : "keys"}`) : null,
          row.meta?.approx ? el("span", { class: "tg-save-badge is-quiet" }, "Estimated save date") : null,
          !row.corrupt && slotCount ? el("span", { class: "tg-save-badge is-quiet" }, `${slotCount} slot${slotCount === 1 ? "" : "s"}`) : null,
          !row.corrupt && row.checkpoints.length ? el("span", { class: "tg-save-badge is-quiet" }, `${row.checkpoints.length} checkpoint${row.checkpoints.length === 1 ? "" : "s"}`) : null),
        el("div", { class: "tg-save-facts" },
          el("span", {}, `Last played: ${formatSaveStamp(row.lastPlayed)}`),
          el("span", {}, `Last saved: ${formatSaveStamp(row.meta?.lastSaved)}${row.meta?.approx ? " (estimated)" : ""}`),
          el("span", {}, `Size: ${S.formatBytes(row.bytes)}`))),
      el("div", { class: "tg-save-row-actions" },
        el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-manage", "aria-expanded": String(selected), onclick: () => { SM.selected = selected ? null : row.id; renderSaveManager(); } }, selected ? "Hide" : "Manage"))));
    if (selected) card.append(saveGameDetail(row, manager, storageEnabled));
    return card;
  }
  function saveManagerHubNote() {
    const manager = loadSaveManager();
    const rows = saveRows(manager.meta, manager);
    if (!rows.length) return "Game saves, checkpoints, slots and backups";
    const bytes = rows.reduce((sum, row) => sum + row.bytes, 0);
    return `${rows.length} ${rows.length === 1 ? "saved game" : "saved games"} · ${S.formatBytes(bytes)} · checkpoints & backups`;
  }
  function openSaveManager() {
    const dialog = ensureDialog("tg-save-dialog", "Local game data", "Save Manager");
    dialog.querySelector(".tg-sheet-shell")?.classList.remove("tg-sheet-small");
    dialog.querySelector(".tg-sheet-shell")?.classList.add("tg-save-shell");
    SM.status = null;
    syncSaveMeta();
    renderSaveManager();
    openSheet(dialog);
  }
  function renderSaveManager() {
    const body = $("#tg-save-dialog-body");
    if (!body) return;
    const api = SAVE_API();
    const storageEnabled = Boolean(api?.storageAvailable?.());
    const manager = loadSaveManager();
    const entries = saveEntriesRaw();
    const rows = saveRows(manager.meta, manager);
    const managerRawKeys = [SM_STORE.meta, SM_STORE.slots, SM_STORE.checkpoints, SM_STORE.recovery, SM_STORE.quarantine].map(key => { try { return localStorage.getItem(profileKey(key)) || ""; } catch { return ""; } }).filter(Boolean);
    const storage = S.summarizeStorage({ gameEntries: entries, managerKeys: managerRawKeys, totalChars: localChars(), available: storageEnabled });
    const lastSavedLatest = rows.reduce((max, row) => Math.max(max, row.meta?.lastSaved || 0), 0);
    body.replaceChildren();
    const statusNode = el("p", { class: `tg-backup-status${SM.status ? (SM.status.tone === "bad" ? " is-bad" : " is-good") : ""}`, id: "tg-save-status", role: "status", "aria-live": "polite" }, SM.status ? SM.status.text : "");
    body.append(statusNode);
    if (!storageEnabled) body.append(el("p", { class: "tg-save-alert" }, "Browser storage is unavailable. Saves in this tab last only until you close the page. You can still export them, but Save Manager cannot keep new checkpoints, slots, recovery points or backups on this device."));
    else if (storage.percent >= 90) body.append(el("p", { class: "tg-save-alert" }, `Browser storage is almost full (${storage.percent}% of a typical 5 MB limit). Delete old checkpoints or saves before you import more data.`));
    if (!api) body.append(el("p", { class: "tg-save-alert" }, "The save bridge is not loaded on this page. Reload TurboGames to manage saves."));
    const statCards = [
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Saved games"), el("strong", {}, String(storage.savedGames)), el("span", { class: "tg-stat-note" }, storage.damagedGames ? `${storage.damagedGames} damaged` : storage.savedGames ? `${storage.totalKeys.toLocaleString()} ${storage.totalKeys === 1 ? "key" : "keys"} in total` : "No game saves yet")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Save files"), el("strong", {}, S.formatBytes(storage.saveBytes)), el("span", { class: "tg-stat-note" }, "Supported game saves")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Last saved"), el("strong", { class: "tg-save-date-value" }, lastSavedLatest ? formatSaveStamp(lastSavedLatest) : "No saves yet"), el("span", { class: "tg-stat-note" }, lastSavedLatest ? "Newest save change" : "Play a supported game to start")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Browser storage"), el("strong", {}, `${S.formatBytes(storage.usedBytes)} of ~${S.formatBytes(storage.limitBytes)}`), el("span", { class: "tg-stat-note" }, `${storage.percent}% used · about ${S.formatBytes(storage.freeBytes)} free`), el("span", { class: "tg-save-meter", "aria-hidden": "true" }, el("span", { style: { width: `${storage.percent}%` } })))
    ];
    body.append(el("section", { class: "tg-save-section tg-save-overview" },
      el("div", { class: "tg-save-stats" }, statCards),
      el("p", { class: "tg-save-note" }, `Browser storage used includes all TurboGames data: game saves ${S.formatBytes(storage.saveStorageBytes)}, Save Manager copies ${S.formatBytes(storage.managerStorageBytes)}, other TurboGames data ${S.formatBytes(storage.otherBytes)}. The 5 MB limit is typical; the real limit depends on the browser.`)));
    const backupFileInput = el("input", { type: "file", accept: "application/json,.json", class: "tg-file-input", id: "tg-save-backup-file", hidden: true });
    backupFileInput.addEventListener("change", () => { const file = backupFileInput.files?.[0]; backupFileInput.value = ""; if (file) handleLibraryImportFile(file); });
    const gameFileInput = el("input", { type: "file", accept: "application/json,.json", class: "tg-file-input", id: "tg-save-game-file", hidden: true });
    gameFileInput.addEventListener("change", () => { const file = gameFileInput.files?.[0]; gameFileInput.value = ""; if (file) handleGameImportFile(file); });
    body.append(el("section", { class: "tg-save-section tg-save-actions" },
      el("h3", {}, "Backups and imports"),
      el("div", { class: "tg-backup-actions" },
        el("button", { type: "button", class: "primary-action tg-compact-action", id: "tg-save-download-backup", onclick: () => {
          const payload = backupPayload();
          const ok = downloadTextFile(`turbogames-backup-${dayKey()}.json`, JSON.stringify(payload, null, 2));
          smStatus(ok ? "Full library backup downloaded. Keep it private: it holds your game saves and play history." : "The browser blocked the download. Try a different browser.", ok ? "good" : "bad");
        } }, "Download full backup"),
        el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-save-import-backup", onclick: () => backupFileInput.click() }, "Import library backup"),
        el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-save-import-game", onclick: () => gameFileInput.click() }, "Import game save"),
        backupFileInput, gameFileInput),
      el("p", { class: "tg-save-note" }, "Full backup includes supported game saves, Save Manager checkpoints and slots, plus library data (favorites, collections, stats, Passport and look). Emulator battery saves, save states and local worlds are excluded. Export them inside each game. Imports show a preview first.")));
    const corruptRows = rows.filter(row => row.corrupt);
    if (corruptRows.length || manager.quarantine.length) {
      const section = el("section", { class: "tg-save-section tg-save-damaged" });
      section.append(el("h3", {}, "Damaged data and recovery"));
      if (corruptRows.length) section.append(el("p", { class: "tg-save-note" }, "These saves cannot be read. Open Manage to download raw data, restore an earlier copy over them, or delete them."));
      for (const row of corruptRows) section.append(el("div", { class: "tg-save-damaged-row" }, el("strong", {}, row.title), el("span", {}, `${S.formatBytes(row.bytes)} · ${row.parsed.reason || "Damaged save"}`), el("button", { type: "button", class: "secondary-action tg-compact-action", onclick: () => { SM.selected = row.id; renderSaveManager(); } }, "Manage")));
      if (manager.quarantine.length) {
        section.append(el("h4", {}, "Kept damaged copies"), el("p", { class: "tg-save-note" }, "When a game wrote new data over an unreadable save, Save Manager kept the original bytes here for recovery."));
        for (const item of manager.quarantine) {
          const info = saveGameInfo(item.id);
          section.append(el("div", { class: "tg-save-quarantine-item" }, el("div", { class: "tg-save-item-copy" }, el("strong", {}, info.title), el("span", {}, `${formatSaveStamp(item.at)} · ${S.formatBytes(item.bytes)}`)), el("div", { class: "tg-save-item-actions" },
            el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-quarantine-download", onclick: () => downloadRawSave(item.id, item.raw, info.title) }, "Download raw data"),
            el("button", { type: "button", class: "secondary-action tg-compact-action tg-danger-action tg-save-quarantine-delete", onclick: () => confirmDeleteQuarantine(item) }, "Delete kept copy"))));
        }
      }
      body.append(section);
    }
    if (manager.recovery.length) {
      const section = el("section", { class: "tg-save-section tg-save-recovery" });
      section.append(el("h3", {}, "Recovery points"), el("p", { class: "tg-save-note" }, "Save Manager saves a copy of all game saves automatically before imports, restores and deletes. The 3 newest points stay."));
      for (const point of manager.recovery) {
        const gameCount = Object.keys(point.saves).length;
        section.append(el("div", { class: "tg-save-recovery-item" }, el("div", { class: "tg-save-item-copy" }, el("strong", {}, point.label), el("span", {}, `${formatSaveStamp(point.at)} · ${gameCount} ${gameCount === 1 ? "game" : "games"} · ${S.formatBytes(point.bytes)}`)), el("div", { class: "tg-save-item-actions" },
          el("button", { type: "button", class: "secondary-action tg-compact-action tg-save-recovery-restore", disabled: !storageEnabled, onclick: () => confirmRestoreRecovery(point) }, "Preview restore"))));
      }
      body.append(section);
    }
    const list = el("div", { class: "tg-save-list", id: "tg-save-list" });
    if (!rows.length) list.append(el("p", { class: "tg-save-empty" }, "No supported game saves yet. Play a game that saves progress, such as Glow Circuit, Harbor Rescue or a TurboGames original, then come back. Only games that write browser storage appear here."));
    for (const row of rows) list.append(saveGameCard(row, manager, storageEnabled));
    body.append(el("section", { class: "tg-save-section tg-save-games" },
      el("h3", {}, `Saved games (${rows.length})`),
      el("p", { class: "tg-save-note" }, "Each game keeps one automatic save in the browser save bridge. Use Manage for checkpoints, slots, export, import and delete. Last saved shows the last change Save Manager saw; (estimated) means it uses your last play time from before Save Manager tracked it."),
      list));
    body.append(saveGuideNode());
  }
  window.addEventListener("turbo:save-written", event => { if (event.detail?.id && !dialogIsOpen("tg-save-preview-dialog")) noteSaveWritten(event.detail.id); });
  window.addEventListener("turbo:save-removed", event => { if (event.detail?.id && !dialogIsOpen("tg-save-preview-dialog")) noteSaveWritten(event.detail.id); });
  window.addEventListener("storage", event => {
    const key = event.key;
    const savePrefix = (TP?.prefixFor ? TP.prefixFor(TP.activeId()) : "turbogames:") + "save:";
    const managerPrefix = profileKey("savemgr:");
    if (key === null || (typeof key === "string" && (key.startsWith(savePrefix) || key.startsWith(managerPrefix)))) {
      if (key === SM_LOCK_KEY) return;
      if (dialogIsOpen("tg-save-dialog")) { syncSaveMeta(); renderSaveManager(); }
      if (dialogIsOpen("tg-arcade-dialog")) renderMyArcade();
    }
  });
  // ---------------------------------------------------------------------------
  // Offline Games: library, queue, storage, scores and reconnect sync.
  // ---------------------------------------------------------------------------
  const OFFLINE_LOCK_KEY = "turbogames:offline:lock";
  const OFFLINE_QUEUE_KEY = "turbogames:offline:queue";
  const OFFLINE_SCORES_KEY = "turbogames:offline:scores";
  const OFFLINE_METRICS_KEY = "turbogames:offline:metrics";
  const OFFLINE_JOURNAL_KEY = "turbogames:offline:journal";
  const OFFLINE_LOCK_TTL = 15000;
  const OFFLINE = {
    supported: Boolean(O && typeof caches === "object" && "serviceWorker" in navigator),
    online: navigator.onLine !== false,
    shell: null, games: {}, loaded: false, sw: "unknown", swError: "",
    shellStale: false, reloadNeeded: false, hadController: false,
    remote: null, remoteCheckedAt: 0, releaseError: "",
    queue: [], active: null, progress: {}, pumping: false, queueExpanded: false,
    audit: {}, notifiedUpdates: new Set(), confirm: null, confirmAll: false,
    status: null, installPrompt: null, estimate: null, persisted: null,
    query: "", homeQuery: "", limit: 12, syncing: false,
    scores: {}, metrics: { everInstalled: {}, offlinePlays: 0, offlineScores: {}, offlineSyncs: 0 },
    journal: { pending: {}, pendingPlay: false, lastSync: 0 }
  };
  const OFFLINE_KIND_ORDER = ["arcade", "original"];

  const OFFLINE_PROFILE_KEYS = new Set([OFFLINE_SCORES_KEY, OFFLINE_METRICS_KEY, OFFLINE_JOURNAL_KEY]);
  function offlineStorageKey(key) { return OFFLINE_PROFILE_KEYS.has(key) ? profileKey(key) : key; }
  function offlineReadLocal(key, fallback) {
    try { const raw = localStorage.getItem(offlineStorageKey(key)); return raw === null ? fallback : JSON.parse(raw); }
    catch { return fallback; }
  }
  function offlineWriteLocal(key, value) { try { localStorage.setItem(offlineStorageKey(key), JSON.stringify(value)); return true; } catch { return false; } }
  function offlinePath(path) { return new URL(path, location.origin).href; }
  function offlineEntry(id) { return OFFLINE.games[id] || null; }
  function offlineAuditInfo(id) { return OFFLINE.audit[id] || null; }
  function offlineTarget(game) {
    if (!game) return null;
    const release = OFFLINE.remote && OFFLINE.remote.games ? OFFLINE.remote.games[game.id] : null;
    if (!release) return game;
    return O.targetGame(game, { id: game.id, version: release.version, bytes: release.bytes, files: release.files }) || game;
  }
  function offlineStatus(id) {
    const game = O ? O.gameById(id) : null;
    if (!game) return "available";
    const entry = offlineEntry(id);
    if (!entry) return "available";
    const audit = offlineAuditInfo(id);
    if (audit && audit.state === "damaged") return "update";
    return O.installedStatus(offlineTarget(game), entry);
  }
  function offlineUpdateIds() {
    return Object.keys(OFFLINE.games).filter(id => O.gameById(id) && offlineStatus(id) === "update")
      .sort((a, b) => (O.gameById(a)?.title || a).localeCompare(O.gameById(b)?.title || b));
  }
  function offlineCoverPath(game) {
    return game.files.find(file => /^\/assets\/covers\//.test(file)) || "/assets/fallback-cover.svg";
  }
  function offlineBest(id) { return OFFLINE.scores[id] || null; }
  function offlineBestText(record) {
    if (!record) return "";
    return `${record.label || "Best score"} ${record.score.toLocaleString()}${record.offline ? " · set offline" : ""}`;
  }
  function offlineReadableTime(ms) {
    try { return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch { return ""; }
  }
  function offlineHasPendingJournal() {
    return Boolean(OFFLINE.journal && (Object.keys(OFFLINE.journal.pending || {}).length || OFFLINE.journal.pendingPlay));
  }
  function offlinePendingSaveCount() { return Object.keys(OFFLINE.journal.pending || {}).length; }

  function offlineSaveScores() {
    if (!O) return;
    OFFLINE.scores = O.normalizeScores(OFFLINE.scores);
    offlineWriteLocal(OFFLINE_SCORES_KEY, OFFLINE.scores);
  }
  function offlineSaveMetrics() {
    if (!O) return;
    OFFLINE.metrics = O.normalizeOfflineMetrics(OFFLINE.metrics);
    offlineWriteLocal(OFFLINE_METRICS_KEY, OFFLINE.metrics);
  }
  function offlineSaveJournal() {
    if (!O) return;
    OFFLINE.journal = O.normalizeJournal(OFFLINE.journal);
    offlineWriteLocal(OFFLINE_JOURNAL_KEY, OFFLINE.journal);
  }
  function offlineLoadLocalData() {
    if (!O) return;
    OFFLINE.scores = O.normalizeScores(offlineReadLocal(OFFLINE_SCORES_KEY, {}));
    OFFLINE.metrics = O.normalizeOfflineMetrics(offlineReadLocal(OFFLINE_METRICS_KEY, {}));
    OFFLINE.journal = O.normalizeJournal(offlineReadLocal(OFFLINE_JOURNAL_KEY, {}));
  }

  function offlineHubNote() {
    if (!O) return "Download originals for offline play";
    if (!OFFLINE.supported) return "Not available in this browser";
    const installed = Object.keys(OFFLINE.games).length;
    const updates = offlineUpdateIds().length;
    const jobs = OFFLINE.queue.length;
    if (!OFFLINE.online) return installed ? `Offline · ${installed} ${installed === 1 ? "game" : "games"} ready` : "Offline · No games downloaded yet";
    if (updates) return `${installed} installed · ${updates} update${updates === 1 ? "" : "s"} available`;
    if (jobs) return `${installed} installed · ${jobs} in download queue`;
    if (installed) return `${installed} installed · Ready offline`;
    return "Download original games for offline play";
  }
  async function offlineReadRegistry() {
    if (!OFFLINE.supported) return { shell: null, games: {} };
    try {
      const cache = await caches.open(O.REGISTRY_CACHE);
      const [shellResponse, gamesResponse] = await Promise.all([
        cache.match(offlinePath(O.REGISTRY_KEYS.shell)),
        cache.match(offlinePath(O.REGISTRY_KEYS.games))
      ]);
      let shellRaw = null, gamesRaw = null;
      try { shellRaw = shellResponse ? JSON.parse(await shellResponse.text()) : null; } catch {}
      try { gamesRaw = gamesResponse ? JSON.parse(await gamesResponse.text()) : null; } catch {}
      OFFLINE.shell = O.normalizeShell(shellRaw);
      OFFLINE.games = O.normalizeRegistry(gamesRaw).games;
    } catch { /* Keep the last known list when Cache storage is unavailable. */ }
    OFFLINE.loaded = true;
    return { shell: OFFLINE.shell, games: OFFLINE.games };
  }
  function offlineTellWorker() {
    try { navigator.serviceWorker?.controller?.postMessage({ type: "tg-offline-refresh" }); } catch {}
    try { navigator.serviceWorker?.ready?.then(reg => reg.active?.postMessage({ type: "tg-offline-refresh" })).catch(() => {}); } catch {}
  }
  async function offlineWriteGames(games) {
    const clean = O.normalizeRegistry({ games });
    const cache = await caches.open(O.REGISTRY_CACHE);
    await cache.put(offlinePath(O.REGISTRY_KEYS.games),
      new Response(JSON.stringify(clean), { headers: { "Content-Type": "application/json" } }));
    OFFLINE.games = clean.games;
    offlineTellWorker();
    return clean.games;
  }
  function offlineTouchLock(owner) {
    try { localStorage.setItem(OFFLINE_LOCK_KEY, JSON.stringify({ owner, at: Date.now() })); } catch {}
  }
  function offlineAcquireLock() {
    const owner = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      const raw = localStorage.getItem(OFFLINE_LOCK_KEY);
      if (raw) {
        try { const lock = JSON.parse(raw); if (lock && lock.owner && Date.now() - Number(lock.at || 0) < OFFLINE_LOCK_TTL) return null; } catch {}
      }
      offlineTouchLock(owner);
      const check = JSON.parse(localStorage.getItem(OFFLINE_LOCK_KEY) || "null");
      if (check && check.owner === owner) return owner;
    } catch {}
    return null;
  }
  function offlineLockMessage() {
    try { const probe = "turbogames:offline:probe"; localStorage.setItem(probe, "1"); localStorage.removeItem(probe); return "Another tab is changing offline games right now. Wait a moment and try again."; }
    catch { return "Browser storage is unavailable. Nothing was changed."; }
  }
  function offlineReleaseLock(owner) {
    try { const lock = JSON.parse(localStorage.getItem(OFFLINE_LOCK_KEY) || "null"); if (lock && lock.owner === owner) localStorage.removeItem(OFFLINE_LOCK_KEY); } catch {}
  }
  function offlineJob(id) { return OFFLINE.queue.find(job => job.id === id) || null; }
  function offlineRemoveJob(id, persist = true) {
    const index = OFFLINE.queue.findIndex(job => job.id === id);
    if (index >= 0) OFFLINE.queue.splice(index, 1);
    if (persist) offlineSaveQueue();
  }
  function offlineSaveQueue() {
    if (!O) return;
    const data = OFFLINE.queue.map(job => ({
      id: job.id, action: job.action,
      state: OFFLINE.active && OFFLINE.active.id === job.id ? "running" : job.state,
      reason: job.reason || "", error: job.error || "",
      addedAt: job.addedAt || 0, updatedAt: job.updatedAt || Date.now(),
      attempts: job.attempts || 0, percent: job.percent || 0, bytes: job.bytes || 0, totalBytes: job.totalBytes || 0
    }));
    offlineWriteLocal(OFFLINE_QUEUE_KEY, data);
  }
  function offlineRestoreQueue() {
    if (!O) return;
    OFFLINE.queue = O.normalizeQueue(offlineReadLocal(OFFLINE_QUEUE_KEY, []), O.GAMES.map(game => game.id));
    offlineSaveQueue();
  }
  async function offlineDeleteStageCaches(id) {
    if (!O || !id) return;
    const prefix = `${O.STAGE_CACHE_PREFIX}${O.safeCachePart(id)}-`;
    try { for (const name of await caches.keys()) if (name.startsWith(prefix)) await caches.delete(name); } catch {}
  }
  function offlineQueueTotalBytes() {
    return OFFLINE.queue.reduce((total, job) => {
      const target = offlineTarget(O.gameById(job.id));
      return total + (job.totalBytes || target?.bytes || 0);
    }, 0);
  }
  function offlineProgressText(progress) {
    if (!progress) return "";
    if (progress.phase === "verify") return "Checking the downloaded files…";
    const total = progress.total || 1;
    const current = Math.min(total, (progress.done || 0) + 1);
    const size = progress.bytes ? ` · ${S.formatBytes(progress.bytes)}` : "";
    return `${progress.mode === "update" ? "Updating" : "Downloading"} file ${current} of ${total} · ${Math.round(progress.percent || 0)}%${size}`;
  }
  function offlineJobStatusText(job) {
    if (job.state === "running") return OFFLINE.progress[job.id] ? offlineProgressText(OFFLINE.progress[job.id]) : "Starting download…";
    if (job.state === "queued") return "Waiting in queue.";
    if (job.state === "paused") {
      if (job.reason === "interrupted") return "Interrupted. Resume to continue from the saved files.";
      if (job.reason === "offline") return "Waiting for internet. It will resume automatically when you reconnect.";
      if (job.reason === "locked") return "Another tab is downloading. Wait a moment, then resume.";
      return "Paused. Resume when you are ready.";
    }
    if (job.state === "failed") return job.error || "Download failed. Retry to try again.";
    return "";
  }
  function offlineJobPercent(job) {
    const progress = OFFLINE.progress[job.id];
    if (job.state === "running" && progress) return Math.max(0, Math.min(100, progress.percent || 0));
    return Math.max(0, Math.min(100, Number(job.percent) || 0));
  }
  function offlineRefreshProgress(id) {
    const progress = OFFLINE.progress[id];
    const job = offlineJob(id);
    const percent = progress ? progress.percent : job ? job.percent : 0;
    for (const node of document.querySelectorAll("[data-offline-progress]")) {
      if (node.dataset.offlineProgress !== id) continue;
      const bar = node.querySelector(".tg-offline-progress-bar span");
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, Math.round(percent || 0)))}%`;
      const text = node.querySelector(".tg-offline-progress-text");
      if (text) text.textContent = progress ? offlineProgressText(progress) : job ? offlineJobStatusText(job) : "";
    }
  }
  function offlineSpaceCheck(bytes, label = "this download") {
    if (!OFFLINE.estimate || !O) return true;
    const storage = O.storageStatus(OFFLINE.estimate, bytes);
    if (storage.canFit) return true;
    const free = storage.free === null ? "unknown" : S.formatBytes(storage.free);
    OFFLINE.status = { text: `Not enough browser storage for ${label}. It needs about ${S.formatBytes(bytes)} and ${free} is free. Remove a download or clear unfinished downloads, then try again.`, tone: "bad" };
    return false;
  }
  function offlineEnqueue(ids, action = "download") {
    if (!O) return { ok: false, added: [] };
    if (!OFFLINE.supported) {
      OFFLINE.status = { text: "This browser cannot store offline games. Use a recent browser with service workers and Cache storage.", tone: "bad" };
      renderOfflineGames(); return { ok: false, added: [] };
    }
    if (!OFFLINE.online) {
      OFFLINE.status = { text: "Connect to the internet to download games.", tone: "bad" };
      renderOfflineGames(); return { ok: false, added: [] };
    }
    const now = Date.now();
    const candidates = [];
    let bytes = 0;
    for (const id of [...new Set(Array.isArray(ids) ? ids : [ids])]) {
      const base = O.gameById(id); if (!base) continue;
      const target = offlineTarget(base); if (!target) continue;
      if (offlineJob(id)) continue;
      const status = offlineStatus(id);
      if (action === "update" && status !== "update") continue;
      if (action === "download" && status !== "available") continue;
      candidates.push(target);
      bytes += target.bytes;
    }
    if (!candidates.length) {
      OFFLINE.status = {
        text: action === "update" ? "All downloaded games are already current." : (OFFLINE.queue.length ? "Those games are already in the download queue." : "Every compatible original game is already downloaded."),
        tone: "good"
      };
      renderOfflineGames();
      return { ok: false, added: [] };
    }
    if (!offlineSpaceCheck(bytes, candidates.length === 1 ? candidates[0].title : `${candidates.length} games (${S.formatBytes(bytes)})`)) {
      renderOfflineGames();
      return { ok: false, added: [] };
    }
    const added = [];
    for (const target of candidates) {
      OFFLINE.queue.push({
        id: target.id, action, state: "queued", reason: "", error: "",
        addedAt: now, updatedAt: now, attempts: 0, percent: 0, bytes: 0, totalBytes: target.bytes
      });
      added.push(target.id);
    }
    OFFLINE.confirm = null; OFFLINE.confirmAll = false; OFFLINE.status = null;
    offlineSaveQueue();
    renderOfflineGames();
    offlinePumpQueue();
    return { ok: true, added };
  }
  async function offlineDownload(id, isUpdate = false) {
    const action = isUpdate || offlineStatus(id) === "update" ? "update" : "download";
    return offlineEnqueue([id], action);
  }
  function offlinePauseJob(id) {
    const job = offlineJob(id);
    if (!job || job.state !== "running" || !OFFLINE.active || OFFLINE.active.id !== id) return false;
    OFFLINE.active.paused = true;
    OFFLINE.status = { text: `Pausing ${O.gameById(id)?.title || "download"}…`, tone: "good" };
    try { OFFLINE.active.controller.abort(); } catch {}
    return true;
  }
  async function offlineResumeJob(id) {
    const job = offlineJob(id);
    if (!job || (OFFLINE.active && OFFLINE.active.id === id)) return false;
    if (!OFFLINE.online) {
      OFFLINE.status = { text: "Connect to the internet to resume downloads.", tone: "bad" };
      renderOfflineGames(); return false;
    }
    job.state = "queued"; job.reason = ""; job.error = ""; job.updatedAt = Date.now();
    OFFLINE.status = null;
    offlineSaveQueue(); renderOfflineGames(); offlinePumpQueue();
    return true;
  }
  function offlineRetryJob(id) {
    const job = offlineJob(id);
    if (!job) return;
    if (!OFFLINE.online) { OFFLINE.status = { text: "Connect to the internet to retry downloads.", tone: "bad" }; renderOfflineGames(); return; }
    job.state = "queued"; job.reason = ""; job.error = "";
    job.attempts = Math.min(20, (job.attempts || 0) + 1); job.updatedAt = Date.now();
    OFFLINE.status = null;
    offlineSaveQueue(); renderOfflineGames(); offlinePumpQueue();
  }
  function offlineResumeAll() {
    let count = 0;
    for (const job of OFFLINE.queue) {
      if (job.state === "paused" && job.reason !== "locked") {
        job.state = "queued"; job.reason = ""; job.updatedAt = Date.now(); count += 1;
      }
    }
    if (count) { OFFLINE.status = null; offlineSaveQueue(); renderOfflineGames(); offlinePumpQueue(); }
    return count;
  }
  function offlineRetryFailed() {
    let count = 0;
    for (const job of OFFLINE.queue) {
      if (job.state === "failed") {
        job.state = "queued"; job.reason = ""; job.error = "";
        job.attempts = Math.min(20, (job.attempts || 0) + 1); job.updatedAt = Date.now(); count += 1;
      }
    }
    if (count) { OFFLINE.status = null; offlineSaveQueue(); renderOfflineGames(); offlinePumpQueue(); }
    return count;
  }
  async function offlineCancelJob(id) {
    const job = offlineJob(id);
    if (!job) return { ok: false };
    const title = O.gameById(id)?.title || "Download";
    if (OFFLINE.active && OFFLINE.active.id === id) {
      OFFLINE.active.cancelled = true; OFFLINE.active.paused = false;
      try { OFFLINE.active.controller.abort(); } catch {}
      const started = Date.now();
      while (OFFLINE.active && OFFLINE.active.id === id && Date.now() - started < 5000) await new Promise(resolve => setTimeout(resolve, 25));
    }
    if (offlineJob(id)) offlineRemoveJob(id);
    await offlineDeleteStageCaches(id);
    try { for (const name of await caches.keys()) if (name.startsWith(`${O.GAME_CACHE_PREFIX}${O.safeCachePart(id)}-`)) { const entry = offlineEntry(id); if (!entry || entry.cache !== name) await caches.delete(name); } } catch {}
    OFFLINE.status = { text: `${title} was removed from the queue. Installed games and saves were not changed.`, tone: "good" };
    offlineSaveQueue();
    if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    return { ok: true };
  }
  async function offlineClearQueue() {
    if (OFFLINE.active || OFFLINE.pumping) {
      OFFLINE.status = { text: "Wait for the current download to pause or finish before clearing the queue.", tone: "bad" };
      renderOfflineGames(); return { ok: false };
    }
    const ids = OFFLINE.queue.map(job => job.id);
    OFFLINE.queue = []; OFFLINE.confirmAll = false;
    offlineSaveQueue();
    for (const id of ids) await offlineDeleteStageCaches(id);
    OFFLINE.status = { text: ids.length ? `Cleared ${ids.length} unfinished ${ids.length === 1 ? "download" : "downloads"}. Installed games and saves were not changed.` : "There are no unfinished downloads to clear.", tone: "good" };
    await offlineAfterChange();
    return { ok: true };
  }
  async function offlineClearUnfinished() {
    if (OFFLINE.active || OFFLINE.pumping) {
      OFFLINE.status = { text: "Pause or cancel the current download before clearing unfinished files.", tone: "bad" };
      renderOfflineGames(); return { ok: false };
    }
    const count = OFFLINE.queue.length;
    OFFLINE.queue = []; OFFLINE.confirmAll = false;
    offlineSaveQueue();
    try { for (const name of await caches.keys()) if (name.startsWith(O.STAGE_CACHE_PREFIX)) await caches.delete(name); } catch {}
    OFFLINE.status = { text: count ? `Cleared ${count} unfinished ${count === 1 ? "download" : "downloads"} and partial files. Installed games, saves and scores were not changed.` : "Cleared partial download files. Installed games, saves and scores were not changed.", tone: "good" };
    await offlineAfterChange();
    return { ok: true };
  }
  async function offlinePumpQueue() {
    if (OFFLINE.pumping || !OFFLINE.supported || !OFFLINE.online || !O) return;
    OFFLINE.pumping = true;
    try {
      while (OFFLINE.online) {
        const job = OFFLINE.queue.find(item => item.state === "queued");
        if (!job) break;
        const outcome = await offlineRunJob(job);
        if (outcome === "blocked") break;
      }
    } finally {
      OFFLINE.pumping = false;
      offlineSaveQueue();
      offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
      if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
      if (dialogIsOpen("tg-hub-dialog")) renderHub();
    }
  }
  async function offlineRunJob(job) {
    const base = O.gameById(job.id);
    if (!base) { offlineRemoveJob(job.id); return "failed"; }
    const target = offlineTarget(base);
    if (!target) {
      job.state = "failed"; job.reason = ""; job.error = "This release changed the game files. Reload the page, then retry."; job.updatedAt = Date.now();
      OFFLINE.status = { text: `${base.title} could not be prepared. Reload the page to get the new file list, then retry.`, tone: "bad" };
      offlineSaveQueue(); offlineAfterChange(); return "failed";
    }
    if (!OFFLINE.online) { return "blocked"; }
    const previous = offlineEntry(job.id);
    if (job.action === "download" && previous && offlineStatus(job.id) === "ready") { offlineRemoveJob(job.id); return "done"; }
    const lock = offlineAcquireLock();
    if (!lock) {
      job.state = "paused"; job.reason = "locked"; job.error = ""; job.updatedAt = Date.now();
      OFFLINE.status = { text: offlineLockMessage(), tone: "bad" };
      offlineSaveQueue(); if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
      return "blocked";
    }
    if (OFFLINE.estimate) {
      const storage = O.storageStatus(OFFLINE.estimate, target.bytes);
      if (!storage.canFit) {
        const free = storage.free === null ? "unknown" : S.formatBytes(storage.free);
        job.state = "failed"; job.reason = "";
        job.error = `Browser storage is full. It needs about ${S.formatBytes(target.bytes)} and ${free} is free. Remove a download or clear unfinished downloads, then retry.`;
        job.updatedAt = Date.now();
        OFFLINE.status = { text: `${target.title} needs about ${S.formatBytes(target.bytes)}. Browser storage is low (${free} free). ${previous ? "Your existing offline copy was not changed." : "Nothing was installed."}`, tone: "bad" };
        offlineSaveQueue(); await offlineAfterChange(); offlineReleaseLock(lock); return "failed";
      }
    }
    const cacheName = O.cacheNameFor(job.id, target.version);
    const stageName = O.stageCacheName(job.id, target.version);
    const controller = new AbortController();
    const active = { id: job.id, controller, paused: false, cancelled: false, owner: lock };
    OFFLINE.active = active;
    job.state = "running"; job.phase = "download"; job.reason = ""; job.error = ""; job.updatedAt = Date.now();
    const progress = {
      id: job.id, mode: previous || job.action === "update" ? "update" : "download",
      phase: "download", done: 0, total: target.files.length, bytes: 0, percent: 0, startedAt: Date.now()
    };
    OFFLINE.progress[job.id] = progress;
    OFFLINE.status = null;
    offlineSaveQueue();
    if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    let stage = null;
    let lastTouch = Date.now();
    try {
      for (const file of target.files) if (!O.isTrustedGameFile(base, file)) throw Object.assign(new Error("blocked-file"), { validation: true });
      stage = await caches.open(stageName);
      const allowedHrefs = new Set(target.files.map(file => offlinePath(file)));
      for (const request of await stage.keys()) { if (!allowedHrefs.has(request.url)) await stage.delete(request); }
      const saved = new Map();
      let totalBytes = 0;
      for (const file of target.files) {
        const cached = await stage.match(offlinePath(file));
        if (!cached) continue;
        let blob = null;
        try { blob = await cached.blob(); } catch {}
        if (blob && blob.size > 0 && blob.size <= O.MAX_FILE_BYTES) {
          saved.set(file, { bytes: blob.size, type: cached.headers.get("Content-Type") || "application/octet-stream" });
          totalBytes += blob.size;
        } else await stage.delete(offlinePath(file));
      }
      progress.done = saved.size;
      progress.bytes = totalBytes;
      progress.percent = Math.round((saved.size / target.files.length) * 100);
      job.bytes = totalBytes; job.percent = progress.percent;
      offlineRefreshProgress(job.id);
      // During a bulk install, overlap the small files of this game only.
      // Keep a single writer, stage in order and never refetch a saved part.
      // Settle errors immediately so a later file can fail while we read the first.
      const request = file => fetch(offlinePath(file), { cache: "reload", credentials: "same-origin", redirect: "error", signal: controller.signal });
      const pending = new Map();
      if (!previous && job.action === "download" && OFFLINE.queue.length > 1 &&
          target.files.length <= 3 && target.bytes <= 128 * 1024 && !navigator.connection?.saveData) {
        for (const file of target.files) {
          if (!saved.has(file)) pending.set(file, request(file).then(response => ({ response }), error => ({ error })));
        }
      }
      for (let index = 0; index < target.files.length; index += 1) {
        const file = target.files[index];
        if (saved.has(file)) { progress.done = index + 1; offlineRefreshProgress(job.id); continue; }
        if (Date.now() - lastTouch > 2000) { offlineTouchLock(lock); lastTouch = Date.now(); }
        progress.phase = "download";
        progress.percent = Math.round((index / target.files.length) * 100);
        progress.done = index;
        offlineRefreshProgress(job.id);
        const part = pending.has(file) ? await pending.get(file) : { response: await request(file) };
        if (part.error) throw part.error;
        const response = part.response;
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        if (new URL(response.url).origin !== location.origin) throw new Error("Blocked origin");
        const type = response.headers.get("Content-Type") || "application/octet-stream";
        const expected = Number(response.headers.get("Content-Length")) || 0;
        let bytes;
        if (response.body?.getReader) {
          const reader = response.body.getReader();
          const chunks = [];
          let received = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (active.paused || active.cancelled) {
              try { await reader.cancel(); } catch {}
              throw new DOMException("Aborted", "AbortError");
            }
            chunks.push(value);
            received += value.byteLength;
            if (received > O.MAX_FILE_BYTES) {
              try { await reader.cancel(); } catch {}
              throw Object.assign(new Error("The file is too large."), { validation: true });
            }
            progress.bytes = totalBytes + received;
            const fraction = expected > 0 ? Math.min(1, received / expected) : 0;
            progress.percent = Math.round(((index + fraction) / target.files.length) * 100);
            progress.done = index;
            offlineRefreshProgress(job.id);
          }
          bytes = new Uint8Array(received);
          let offset = 0;
          for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        } else {
          bytes = new Uint8Array(await response.arrayBuffer());
          if (bytes.byteLength > O.MAX_FILE_BYTES) throw Object.assign(new Error("The file is too large."), { validation: true });
        }
        if (!bytes.byteLength) throw Object.assign(new Error("Empty file"), { validation: true });
        if (active.paused || active.cancelled) throw new DOMException("Aborted", "AbortError");
        await stage.put(offlinePath(file), new Response(bytes, { status: 200, headers: { "Content-Type": type, "X-TG-Bytes": String(bytes.byteLength) } }));
        saved.set(file, { bytes: bytes.byteLength, type });
        totalBytes += bytes.byteLength;
        progress.done = index + 1;
        progress.bytes = totalBytes;
        progress.percent = Math.round(((index + 1) / target.files.length) * 100);
        job.bytes = totalBytes; job.percent = progress.percent;
        offlineRefreshProgress(job.id);
      }
      if (active.paused || active.cancelled) throw new DOMException("Aborted", "AbortError");
      progress.phase = "verify"; progress.percent = 100;
      job.percent = 100;
      offlineRefreshProgress(job.id);
      // Read back the staged files, including those saved by an earlier
      // session. Verify the whole game before touching the installed copy.
      const parts = await Promise.all(target.files.map(async file => {
        const info = saved.get(file);
        const response = await stage.match(offlinePath(file));
        const blob = await response?.blob();
        if (!blob?.size || blob.size !== info?.bytes) throw Object.assign(new Error("download-incomplete"), { validation: true });
        return blob;
      }));
      if (!(await O.matchesGameRelease(target, parts))) throw Object.assign(new Error("download-mismatch"), { validation: true });
      if (active.paused || active.cancelled) throw new DOMException("Aborted", "AbortError");
      const fileList = target.files.map((path, index) => ({ path, bytes: parts[index].size }));
      const entry = O.makeInstalledEntry(target, fileList, Date.now(), previous);
      if (!entry || entry.version !== target.version || entry.cache !== cacheName) throw Object.assign(new Error("invalid-entry"), { validation: true });
      const finalCache = await caches.open(cacheName);
      for (const request of await finalCache.keys()) {
        if (!allowedHrefs.has(request.url)) await finalCache.delete(request);
      }
      for (const [index, file] of target.files.entries()) {
        const info = saved.get(file);
        await finalCache.put(offlinePath(file), new Response(parts[index], { headers: { "Content-Type": info.type, "X-TG-Bytes": String(info.bytes) } }));
      }
      const finalKeys = await finalCache.keys();
      if (finalKeys.length !== target.files.length) throw Object.assign(new Error("download-mismatch"), { validation: true });
      const fresh = await offlineReadRegistry();
      if (active.paused || active.cancelled) throw new DOMException("Aborted", "AbortError");
      await offlineWriteGames({ ...fresh.games, [job.id]: entry });
      if (!OFFLINE.metrics.everInstalled[job.id]) { OFFLINE.metrics.everInstalled[job.id] = true; offlineSaveMetrics(); }
      try { await caches.delete(stageName); } catch {}
      if (previous?.cache && previous.cache !== entry.cache) { try { await caches.delete(previous.cache); } catch {} }
      delete OFFLINE.audit[job.id];
      OFFLINE.notifiedUpdates.delete(job.id);
      offlineRemoveJob(job.id, false);
      OFFLINE.status = { text: previous ? `${target.title} updated for offline play.` : `${target.title} is ready for offline play.`, tone: "good" };
      if (OFFLINE.active === active) OFFLINE.active = null;
      offlineReleaseLock(lock);
      offlineSaveQueue();
      // offlineWriteGames just committed the merged registry. The pump redraws
      // at the start of the next job or when the queue stops, including on error.
      await offlineRefreshEstimate(false);
      checkAchievements();
      return "done";
    } catch (error) {
      controller.abort();
      const aborted = Boolean(active.paused || active.cancelled || error?.name === "AbortError");
      const quota = !active.cancelled && (error?.name === "QuotaExceededError" || /quota/i.test(String(error?.message || "")));
      // A lost connection reports a generic fetch error on a Wi-Fi network
      // with no internet. A single broken file must still offer a manual retry.
      if (!aborted && !quota && error?.name === "TypeError" && OFFLINE.online) await offlineDetectConnection();
      const connectionLost = !OFFLINE.online || navigator.onLine === false;
      job.bytes = progress.bytes || job.bytes || 0;
      job.percent = progress.percent || job.percent || 0;
      job.updatedAt = Date.now();
      if (active.cancelled) {
        offlineRemoveJob(job.id, false);
        try { await caches.delete(stageName); } catch {}
        OFFLINE.status = { text: `${target.title} was removed from the queue. Installed games and saves were not changed.`, tone: "good" };
      } else if (connectionLost && !active.paused) {
        job.state = "paused"; job.error = ""; job.reason = "offline";
        OFFLINE.status = { text: `${target.title} paused because the connection was lost. It will resume when you reconnect.`, tone: "good" };
      } else if (aborted) {
        job.state = "paused"; job.error = ""; job.reason = active.paused ? "paused" : "interrupted";
        OFFLINE.status = { text: `${target.title} paused. Resume when you are ready.`, tone: "good" };
      } else if (quota) {
        job.state = "failed"; job.reason = "";
        job.error = "Browser storage is full. Free space by removing a download or clearing unfinished downloads, then retry.";
        try { await caches.delete(stageName); } catch {}
        OFFLINE.status = { text: `${target.title} could not be saved. Browser storage is full. ${previous ? "Your existing offline copy was not changed." : "Nothing was installed."}`, tone: "bad" };
      } else {
        const validation = error?.validation === true;
        job.state = "failed"; job.reason = "";
        job.error = validation
          ? "The download did not match the current release. Retry to download it again."
          : (error?.message === "Failed to fetch" ? "The connection was interrupted." : `Download failed${error?.message ? ": " + error.message : ""}.`);
        if (validation) { try { await caches.delete(stageName); } catch {} }
        OFFLINE.status = { text: `${target.title} download failed. ${previous ? "Your existing offline copy was not changed." : "Nothing was installed."}`, tone: "bad" };
      }
      if (OFFLINE.active === active) OFFLINE.active = null;
      delete OFFLINE.progress[job.id];
      offlineReleaseLock(lock);
      offlineSaveQueue();
      await offlineAfterChange();
      return job.state === "failed" ? "failed" : "paused";
    } finally {
      if (OFFLINE.active === active) OFFLINE.active = null;
      delete OFFLINE.progress[job.id];
      offlineReleaseLock(lock);
      offlineSaveQueue();
      offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
    }
  }
  async function offlineRemove(id) {
    if (!OFFLINE.supported || !O) return { ok: false };
    if (OFFLINE.active && OFFLINE.active.id === id) await offlineCancelJob(id);
    if (offlineJob(id)) { offlineRemoveJob(id); await offlineDeleteStageCaches(id); }
    const lock = offlineAcquireLock();
    if (!lock) { OFFLINE.status = { text: offlineLockMessage(), tone: "bad" }; renderOfflineGames(); return { ok: false }; }
    try {
      const fresh = await offlineReadRegistry();
      const previous = fresh.games[id];
      const nextGames = { ...fresh.games };
      delete nextGames[id];
      await offlineWriteGames(nextGames);
      try {
        for (const name of await caches.keys()) {
          if (name.startsWith(`${O.GAME_CACHE_PREFIX}${O.safeCachePart(id)}-`) || name.startsWith(`${O.STAGE_CACHE_PREFIX}${O.safeCachePart(id)}-`)) await caches.delete(name);
        }
        if (previous?.cache) await caches.delete(previous.cache);
      } catch {}
      delete OFFLINE.audit[id];
      OFFLINE.notifiedUpdates.delete(id);
      OFFLINE.confirm = null;
      OFFLINE.status = { text: `${O.gameById(id)?.title || "Download"} removed. Saved progress, high scores and achievements stay in this browser.`, tone: "good" };
      await offlineAfterChange();
      return { ok: true };
    } catch {
      OFFLINE.status = { text: "Could not remove the download. Nothing was changed.", tone: "bad" };
      return { ok: false };
    } finally {
      offlineReleaseLock(lock);
      if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    }
  }
  async function offlineRemoveAll() {
    if (!OFFLINE.supported || !O) return { ok: false };
    if (OFFLINE.active) await offlineCancelJob(OFFLINE.active.id);
    OFFLINE.queue = []; offlineSaveQueue();
    const lock = offlineAcquireLock();
    if (!lock) { OFFLINE.status = { text: offlineLockMessage(), tone: "bad" }; renderOfflineGames(); return { ok: false }; }
    try {
      const fresh = await offlineReadRegistry();
      const count = Object.keys(fresh.games).length;
      await offlineWriteGames({});
      try {
        for (const name of await caches.keys()) {
          if (name.startsWith(O.GAME_CACHE_PREFIX) || name.startsWith(O.STAGE_CACHE_PREFIX)) await caches.delete(name);
        }
      } catch {}
      OFFLINE.audit = {}; OFFLINE.notifiedUpdates.clear(); OFFLINE.confirmAll = false; OFFLINE.confirm = null;
      OFFLINE.status = { text: count ? `Removed ${count} offline ${count === 1 ? "game" : "games"}. Saved progress, high scores and achievements stay in this browser.` : "There are no offline downloads to remove. Saved progress stays in this browser.", tone: "good" };
      await offlineAfterChange();
      checkAchievements();
      return { ok: true };
    } catch {
      OFFLINE.status = { text: "Could not remove the offline downloads. Nothing was changed.", tone: "bad" };
      return { ok: false };
    } finally {
      offlineReleaseLock(lock);
      if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    }
  }
  function offlineStorageLabel(storage) {
    if (storage.quota > 0) return `Browser storage used: ${S.formatBytes(storage.usage)} of ${S.formatBytes(storage.quota)} (${S.formatBytes(storage.free)} free)`;
    return OFFLINE.estimate ? "This browser doesn’t report available storage." : "Checking available storage…";
  }
  function offlineUpdateStorageNodes() {
    if (!O) return;
    const storage = O.storageStatus(OFFLINE.estimate, 0);
    const node = $("#tg-offline-storage-browser");
    if (node) node.textContent = offlineStorageLabel(storage);
    const bar = $("#tg-offline-storage-bar");
    if (bar) {
      bar.hidden = !storage.quota;
      bar.setAttribute("aria-valuenow", String(Math.round(storage.ratio * 100)));
      const fill = bar.querySelector("span");
      if (fill) fill.style.width = `${Math.round(storage.ratio * 100)}%`;
    }
    const warning = $("#tg-offline-storage-warning");
    if (warning) {
      warning.hidden = !(storage.quota > 0 && storage.low);
      warning.textContent = storage.quota > 0 && storage.low ? `Browser storage is low. ${S.formatBytes(storage.free)} is free. Remove a download or clear unfinished downloads before adding more games.` : "";
    }
  }
  let estimateRequest = 0;
  async function offlineRefreshEstimate(refreshDialog = true) {
    if (!refreshDialog && OFFLINE.estimate?.quota === 0) return;
    const requestId = ++estimateRequest;
    let estimate, timeout;
    try {
      if (navigator.storage?.estimate) {
        estimate = await Promise.race([
          navigator.storage.estimate(),
          new Promise(resolve => { timeout = setTimeout(resolve, 3000); })
        ]);
      }
    } catch {} finally { clearTimeout(timeout); }
    if (requestId !== estimateRequest) return;
    // Some WebKit profiles allow downloads without exposing capacity. Clear
    // old low-space readings and let actual cache quota errors report failures.
    OFFLINE.estimate = { usage: Number(estimate?.usage) || 0, quota: Number(estimate?.quota) || 0 };
    offlineUpdateStorageNodes();
    if (refreshDialog && dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
  }
  async function offlineRequestPersist() {
    try {
      if (navigator.storage?.persist) {
        const granted = await navigator.storage.persist();
        OFFLINE.persisted = Boolean(granted) || Boolean(await navigator.storage.persisted?.());
        OFFLINE.status = {
          text: OFFLINE.persisted ? "Offline games are kept on this device, even when storage runs low." : "The browser did not grant persistent storage. Your offline games still work, but free space may remove them.",
          tone: OFFLINE.persisted ? "good" : "bad"
        };
      } else { OFFLINE.persisted = false; OFFLINE.status = { text: "This browser does not offer persistent storage.", tone: "bad" }; }
    } catch {
      OFFLINE.status = { text: "The browser could not change persistent storage. Nothing else changed.", tone: "bad" };
    }
    if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
  }
  async function offlineAfterChange() {
    if (!O) return;
    await offlineReadRegistry();
    offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
    if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    if (dialogIsOpen("tg-hub-dialog")) renderHub();
    await offlineRefreshEstimate(false);
  }
  function offlineRenderNetStatus() {
    const pill = $("#tg-net-status");
    if (!pill) return;
    const count = Object.keys(OFFLINE.games || {}).length;
    const state = OFFLINE.syncing ? "syncing" : OFFLINE.online ? "online" : "offline";
    const label = OFFLINE.syncing ? "Syncing" : OFFLINE.online ? "Online" : "Offline";
    pill.dataset.state = state;
    const text = $("#tg-net-label");
    if (text) text.textContent = label;
    const detail = count ? `${count} ${count === 1 ? "offline game" : "offline games"} downloaded` : "No offline games downloaded";
    pill.setAttribute("aria-label", `Connection status: ${label}. ${detail}. Open Offline Games.`);
    pill.title = `${label} · ${detail}`;
  }
  function offlineRenderBanner(retried = false) {
    const banner = $("#tg-offline-banner");
    if (!banner) return;
    const offlineNow = !OFFLINE.online;
    banner.hidden = !offlineNow;
    if (!offlineNow) return;
    const text = $("#tg-offline-banner-text");
    const lead = retried ? "Still offline." : "You are offline.";
    if (text) text.textContent = `${lead} We’ll retry automatically.`;
  }
  let offlineGridPending = false;
  function offlineRenderHome() {
    const home = $("#tg-offline-home");
    if (!home) return;
    const offlineNow = !OFFLINE.online;
    home.hidden = !offlineNow;
    // A deep link can start the game before the library finishes its audit.
    // Keep the cards ready for Back, but don't decode the downloaded covers
    // or replace an existing grid behind the player. Refresh it on close.
    offlineGridPending = offlineNow && T.isGameOpen();
    if (offlineGridPending && (!OFFLINE.loaded || home.querySelector("[data-offline-home-game]"))) return;
    const search = $("#tg-offline-home-search");
    if (search && search.value !== (OFFLINE.homeQuery || "")) search.value = OFFLINE.homeQuery || "";
    const clear = $("#tg-offline-home-clear");
    if (clear) clear.hidden = !OFFLINE.homeQuery;
    if (!offlineNow) return;
    const grid = $("#tg-offline-home-grid");
    const note = $("#tg-offline-home-note");
    const meta = $("#tg-offline-home-meta");
    if (!grid) return;
    const installed = Object.keys(OFFLINE.games).filter(id => O.gameById(id)).sort((a, b) => (O.gameById(a)?.title || a).localeCompare(O.gameById(b)?.title || b));
    const title = $("#tg-offline-home-title");
    const tools = home.querySelector(".tg-offline-home-tools");
    if (tools) tools.hidden = !installed.length;
    grid.hidden = !installed.length;
    if (!installed.length) {
      if (meta) meta.textContent = "";
      const reading = OFFLINE.supported && !OFFLINE.loaded;
      if (title) title.textContent = reading ? "Checking downloads…" : "No offline games yet";
      if (note) note.textContent = reading ? "" : "When you reconnect, open Offline Games to download a game for next time.";
      grid.replaceChildren();
      return;
    }
    const queryText = normalize(OFFLINE.homeQuery || "").trim();
    const tokens = queryText.split(" ").filter(Boolean);
    const matches = game => !tokens.length || tokens.every(token => normalize(`${game.title} ${O.kindLabel(game.kind)} ${game.id}`).includes(token));
    const shown = installed.map(id => O.gameById(id)).filter(game => game && matches(game));
    const pendingSync = offlineHasPendingJournal();
    const achievementsUnlocked = ACHIEVEMENTS.filter(item => item.category === "offline" && stats.unlocked[item.id]).length;
    const bestCount = installed.filter(id => offlineBest(id)).length;
    const damaged = installed.filter(id => offlineAuditInfo(id)?.state === "damaged").length;
    if (title) title.textContent = damaged ? "Offline library" : "Ready to play without internet";
    if (note) note.textContent = `Saves stay in this browser${pendingSync ? " and sync when you reconnect" : ""}.`;
    if (meta) meta.textContent = queryText
      ? `${shown.length} of ${installed.length} downloaded games match “${OFFLINE.homeQuery.trim()}”`
      : `${installed.length - damaged} ready · ${damaged ? damaged + " to repair · " : ""}${bestCount} high ${bestCount === 1 ? "score" : "scores"} · ${achievementsUnlocked} offline ${achievementsUnlocked === 1 ? "achievement" : "achievements"}`;
    grid.replaceChildren();
    for (const game of shown) {
      const id = game.id;
      const item = itemsById.get(id);
      const status = offlineStatus(id);
      const audit = offlineAuditInfo(id);
      const ready = status === "ready";
      const best = offlineBest(id);
      const label = audit && audit.state === "damaged" ? "Repair when online" : ready ? "Ready offline" : "Update available";
      grid.append(el("article", { class: `tg-offline-home-card${ready ? "" : " is-update"}`, "data-offline-home-game": id },
        el("img", { alt: "", width: 56, height: 56, loading: "lazy", decoding: "async", src: offlineGridPending ? null : offlineCoverPath(game) }),
        el("div", { class: "tg-offline-home-copy" },
          el("strong", {}, game.title),
          el("span", { class: "tg-offline-badges" },
            el("span", { class: `tg-offline-badge ${ready ? "is-ready" : "is-update"}` }, label),
            el("span", { class: "tg-offline-badge is-quiet" }, S.formatBytes(offlineEntry(id)?.bytes || game.bytes))),
          best ? el("span", { class: "tg-offline-best" }, offlineBestText(best)) : null),
        el("button", { type: "button", class: "primary-action tg-compact-action tg-offline-play", disabled: !item, onclick: () => { if (item) T.openItem(item); } }, "Play offline")));
    }
    if (!shown.length) {
      grid.append(el("div", { class: "tg-offline-home-empty" },
        el("p", {}, "No downloaded games match this search. Clear the search to see every offline game."),
        el("button", {
          type: "button", class: "primary-action tg-compact-action",
          onclick: () => { OFFLINE.homeQuery = ""; offlineRenderHome(); search?.focus(); }
        }, "Clear search")));
    }
  }
  function offlineApplyConnection() {
    const offlineNow = !OFFLINE.online;
    if (offlineNow) root.dataset.offline = "on"; else delete root.dataset.offline;
    offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
    if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    if (dialogIsOpen("tg-hub-dialog")) renderHub();
  }
  function offlineSetOnline(value) {
    if (OFFLINE.online === value) return;
    OFFLINE.online = value;
    proxyConnectionChanged(value);
    if (!value && OFFLINE.active && !OFFLINE.active.paused && !OFFLINE.active.cancelled) {
      OFFLINE.active.controller.abort();
    }
    offlineApplyConnection();
    if (value) offlineHandleReconnect().catch(() => {});
  }
  // A Wi-Fi connection can outlive its internet access. HEAD bypasses the
  // service worker and a cached shell, even when the browser stays "online".
  let connectionProbe = null;
  let connectionTimer = 0;
  let connectionFailures = 0;
  let connectionCheckedAt = 0;
  const connectionInterval = 90000;
  function offlineNeedsProbe() {
    return prefs.proxy || OFFLINE.active || T.isGameOpen() || dialogIsOpen("tg-offline-dialog");
  }
  function offlineWatchConnection() {
    // A downloaded game can run for hours without a network request. The
    // browser may never report a lost connection, even with routing off.
    if (!OFFLINE.online || document.hidden || connectionProbe || connectionTimer || !offlineNeedsProbe()) return;
    const elapsed = Date.now() - connectionCheckedAt;
    const delay = elapsed < 0 ? 0 : Math.max(0, connectionInterval - elapsed);
    connectionTimer = setTimeout(() => {
      connectionTimer = 0;
      // Closing the game should leave an idle catalog quiet.
      if (!document.hidden && offlineNeedsProbe()) offlineDetectConnection();
    }, delay);
  }
  function offlineCancelProbe() {
    clearTimeout(connectionTimer);
    connectionTimer = 0;
    connectionProbe?.controller.abort();
    connectionProbe = null;
  }
  function offlineWaitForNetwork() {
    offlineCancelProbe();
    offlineSetOnline(false);
    // A page opened offline can miss the browser's online event on return.
    // Check only the local flag while disconnected, and stop in hidden tabs.
    if (!document.hidden) connectionTimer = setTimeout(offlineDetectConnection, 5000);
  }
  async function offlineDetectConnection() {
    if (!O || !/^https?:$/.test(location.protocol)) return;
    if (navigator.onLine === false) {
      offlineWaitForNetwork();
      return;
    }
    if (connectionProbe) return connectionProbe.promise;
    clearTimeout(connectionTimer);
    connectionTimer = 0;
    const controller = new AbortController();
    const probe = connectionProbe = { controller };
    const timeout = setTimeout(() => controller.abort(), 6000);
    probe.promise = (async () => {
      let online = false;
      try {
        const response = await fetch(offlinePath("index.html"), {
          method: "HEAD", cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal
        });
        online = response.ok;
      } catch { /* A network failure or a timeout may have no browser event. */ }
      finally { clearTimeout(timeout); }
      // An older HEAD must never undo a newer browser offline event.
      if (connectionProbe !== probe) return;
      connectionProbe = null;
      connectionCheckedAt = Date.now();
      connectionFailures = online ? 0 : Math.min(5, connectionFailures + 1);
      if (navigator.onLine === false) {
        offlineWaitForNetwork();
        return;
      }
      offlineSetOnline(online);
      if (document.hidden) return;
      if (online) offlineWatchConnection();
      else connectionTimer = setTimeout(offlineDetectConnection, Math.min(60000, 5000 * 2 ** (connectionFailures - 1)));
    })();
    return probe.promise;
  }
  let startupAudit = null;
  let auditSequence = 0;
  async function offlineAuditInstalled(startup = false) {
    if (!O) return;
    const games = Object.values(OFFLINE.games).map(entry => ({ entry, target: offlineTarget(O.gameById(entry.id)) }));
    // The app, worker registration and manifest fetch all finish independently.
    // Share the first audit only when the installed files and targets agree.
    // Opening the library, reconnecting or explicitly checking always reads again.
    const key = startup && JSON.stringify(games.map(({ entry, target }) => [entry, target?.version, target?.bytes]));
    if (startup && startupAudit?.key === key) return startupAudit.promise;
    const sequence = ++auditSequence;
    const promise = offlineAuditFiles(games).then(next => {
      if (sequence === auditSequence) OFFLINE.audit = next;
    });
    startupAudit = startup ? { key, promise } : null;
    try { await promise; } catch (error) {
      if (startupAudit?.promise === promise) startupAudit = null;
      throw error;
    }
  }
  async function offlineAuditFiles(games) {
    const next = {};
    for (const { entry, target } of games) {
      if (!target) continue;
      const id = entry.id;
      if (O.installedStatus(target, entry) === "update") {
        next[id] = { state: "outdated", missing: [], detail: "A newer version is available." };
        continue;
      }
      const cache = await caches.open(entry.cache).catch(() => null);
      const parts = await Promise.all(target.files.map(async path => {
        try {
          const response = await cache?.match(offlinePath(path));
          return await response?.blob();
        } catch { return null; }
      }));
      const missing = target.files.filter((path, index) => {
        const bytes = entry.files.find(file => file.path === path)?.bytes;
        return !parts[index]?.size || (bytes > 0 && parts[index].size !== bytes);
      });
      if (missing.length) next[id] = { state: "damaged", missing, detail: `${missing.length} cached ${missing.length === 1 ? "file is" : "files are"} missing or damaged.` };
      else if (!(await O.matchesGameRelease(target, parts))) {
        next[id] = { state: "damaged", missing: [], detail: "The cached game does not match its release." };
      }
    }
    return next;
  }
  async function offlineCleanupOrphans() {
    if (!O || OFFLINE.active) return;
    try {
      const names = await caches.keys();
      const keepGame = new Set(Object.values(OFFLINE.games).map(entry => entry.cache));
      const currentShell = OFFLINE.shell ? O.shellCacheName(OFFLINE.shell.version) : O.shellCacheName(O.SHELL_VERSION);
      for (const name of names) {
        if (name.startsWith(O.SHELL_CACHE_PREFIX)) {
          if (name !== currentShell && OFFLINE.shell && OFFLINE.shell.version === O.SHELL_VERSION) await caches.delete(name);
        } else if (name.startsWith(O.GAME_CACHE_PREFIX)) {
          if (!keepGame.has(name)) await caches.delete(name);
        } else if (name.startsWith(O.STAGE_CACHE_PREFIX)) {
          const used = OFFLINE.queue.some(job => name.startsWith(`${O.STAGE_CACHE_PREFIX}${O.safeCachePart(job.id)}-`));
          if (!used) await caches.delete(name);
        }
      }
    } catch {}
  }
  let releaseCheck = null;
  function offlineCheckForRelease(options = {}) {
    if (!O || !OFFLINE.online) return Promise.resolve(false);
    // Returning to the tab, reconnecting and the periodic update can all
    // request the manifest together. Share one response and one file audit.
    if (!releaseCheck) releaseCheck = offlineFetchRelease(options).finally(() => { releaseCheck = null; });
    return releaseCheck;
  }
  async function offlineFetchRelease(options) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(offlinePath("offline-manifest.json"), { cache: "no-store", credentials: "same-origin", signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const raw = await response.json();
      const manifest = O.normalizeManifest(raw);
      if (!manifest.shell && !Object.keys(manifest.games).length) throw new Error("Invalid offline manifest");
      OFFLINE.remote = manifest;
      OFFLINE.remoteCheckedAt = Date.now();
      OFFLINE.releaseError = "";
      OFFLINE.shellStale = Boolean((manifest.shell && OFFLINE.shell && manifest.shell !== OFFLINE.shell.version) || (manifest.shell && manifest.shell !== O.SHELL_VERSION));
      if (manifest.shell && manifest.shell !== O.SHELL_VERSION) {
        try { const registration = await navigator.serviceWorker?.getRegistration?.(); registration?.update?.().catch(() => {}); } catch {}
      }
      await offlineAuditInstalled(options.startup);
      const updates = offlineUpdateIds();
      const fresh = updates.filter(id => !OFFLINE.notifiedUpdates.has(id));
      for (const id of updates) OFFLINE.notifiedUpdates.add(id);
      if (fresh.length && options.notify !== false) {
        const first = O.gameById(fresh[0]);
        toast(fresh.length === 1
          ? `Update ready for ${first?.title || "1 offline game"}. Open Offline Games to update it.`
          : `${fresh.length} offline updates are ready. Open Offline Games to update them.`, { icon: "⬇️", tone: "info" });
      }
      offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
      if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
      if (dialogIsOpen("tg-hub-dialog")) renderHub();
      return true;
    } catch (error) {
      if (error?.name === "TypeError" || error?.name === "AbortError") offlineDetectConnection();
      OFFLINE.releaseError = "Could not check for new offline versions. Installed games still work.";
      return false;
    } finally { clearTimeout(timeout); }
  }
  async function offlineRefreshScoresFromSaves() {
    if (!O) return false;
    let changed = false;
    const offlineNow = !OFFLINE.online;
    for (const id of Object.keys(OFFLINE.games)) {
      const game = O.gameById(id);
      if (!game) continue;
      if (!OFFLINE.metrics.everInstalled[id]) { OFFLINE.metrics.everInstalled[id] = true; changed = true; }
      let raw = null;
      try { raw = localStorage.getItem(saveStorageKey(id)); } catch {}
      if (raw === null) continue;
      const found = O.extractGameScore(id, raw);
      if (!found) continue;
      const previous = OFFLINE.scores[id];
      if (!previous || found.score > previous.score) {
        OFFLINE.scores[id] = { score: found.score, label: found.label, at: Date.now(), offline: offlineNow ? true : Boolean(previous && previous.offline) };
        if (offlineNow) OFFLINE.metrics.offlineScores[id] = OFFLINE.metrics.offlineScores[id] || Date.now();
        changed = true;
      }
    }
    if (changed) { offlineSaveScores(); offlineSaveMetrics(); }
    return changed;
  }
  async function offlineNotePlay(id) {
    if (!O || OFFLINE.online || !id) return;
    if (!OFFLINE.loaded) { try { await offlineReadRegistry(); } catch {} }
    if (!offlineEntry(id)) return;
    OFFLINE.journal.pendingPlay = true;
    offlineSaveJournal();
    OFFLINE.metrics.offlinePlays += 1;
    offlineSaveMetrics();
    offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
    if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    checkAchievements();
  }
  async function offlineHandleSaveWritten(id) {
    if (!O || !id) return;
    if (!OFFLINE.loaded) { try { await offlineReadRegistry(); } catch {} }
    if (!offlineEntry(id)) return;
    let raw = null;
    try { raw = localStorage.getItem(saveStorageKey(id)); } catch {}
    const found = raw === null ? null : O.extractGameScore(id, raw);
    const offlineNow = !OFFLINE.online;
    let changed = false;
    if (found) {
      const previous = OFFLINE.scores[id];
      if (!previous || found.score > previous.score) {
        OFFLINE.scores[id] = { score: found.score, label: found.label, at: Date.now(), offline: offlineNow };
        if (offlineNow) { OFFLINE.metrics.offlineScores[id] = Date.now(); offlineSaveMetrics(); }
        changed = true;
      }
    }
    if (changed) offlineSaveScores();
    if (offlineNow) {
      OFFLINE.journal.pending[id] = { at: Date.now(), reason: "save" };
      offlineSaveJournal();
    }
    offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
    if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    if (offlineNow || changed) checkAchievements();
  }
  async function offlineSyncPending() {
    if (!O || !OFFLINE.online) return false;
    const pendingIds = Object.keys(OFFLINE.journal.pending || {});
    const pendingPlay = OFFLINE.journal.pendingPlay === true;
    if (!pendingIds.length && !pendingPlay) return false;
    let saves = 0;
    for (const id of pendingIds) { try { if (localStorage.getItem(saveStorageKey(id)) !== null) saves += 1; } catch {} }
    await offlineRefreshScoresFromSaves();
    try { syncSaveMeta(); } catch {}
    try { refreshSaveManagerUI(); } catch {}
    const now = Date.now();
    OFFLINE.journal.pending = {}; OFFLINE.journal.pendingPlay = false; OFFLINE.journal.lastSync = now;
    offlineSaveJournal();
    OFFLINE.metrics.offlineSyncs += 1;
    offlineSaveMetrics();
    OFFLINE.status = { text: saves
      ? `Offline progress synced to this browser (${saves} ${saves === 1 ? "save" : "saves"}). High scores and achievements are up to date.`
      : "Offline progress synced to this browser. High scores and achievements are up to date.", tone: "good" };
    checkAchievements();
    offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
    if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    if (dialogIsOpen("tg-hub-dialog")) renderHub();
    return true;
  }
  let offlineReconnectRun = null;
  function offlineHandleReconnect() {
    if (offlineReconnectRun) return offlineReconnectRun;
    offlineReconnectRun = (async () => {
      if (!OFFLINE.online || !O) return;
      OFFLINE.syncing = true;
      offlineRenderNetStatus();
      try {
        await offlineReadRegistry();
        await offlineCheckForRelease({ notify: false });
        let requeued = false;
        for (const job of OFFLINE.queue) {
          if (job.state === "paused" && job.reason === "offline") { job.state = "queued"; job.reason = ""; job.updatedAt = Date.now(); requeued = true; }
        }
        if (requeued) offlineSaveQueue();
        await offlineSyncPending();
        await offlineCleanupOrphans();
        offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
        if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
        if (dialogIsOpen("tg-hub-dialog")) renderHub();
        offlinePumpQueue();
      } finally {
        OFFLINE.syncing = false;
        offlineRenderNetStatus();
        offlineReconnectRun = null;
      }
    })();
    return offlineReconnectRun;
  }
  function offlineJobBadge(job) {
    if (job.state === "running") return `Downloading ${Math.round(offlineJobPercent(job))}%`;
    if (job.state === "queued") return "Queued";
    if (job.state === "paused") return job.reason === "interrupted" ? "Interrupted" : job.reason === "offline" ? "Waiting for internet" : "Paused";
    if (job.state === "failed") return "Download failed";
    return "Queued";
  }
  function offlineGameCard(game, options = {}) {
    const installed = options.installed === true;
    const entry = offlineEntry(game.id);
    const target = offlineTarget(game);
    const status = offlineStatus(game.id);
    const audit = offlineAuditInfo(game.id);
    const job = offlineJob(game.id);
    const item = itemsById.get(game.id);
    const online = OFFLINE.online;
    const actions = [];
    const badges = [];
    if (job) badges.push(el("span", { class: "tg-offline-badge is-update" }, offlineJobBadge(job)));
    else if (installed && status === "ready") badges.push(el("span", { class: "tg-offline-badge is-ready" }, "Ready offline"));
    else if (installed && status === "update") badges.push(el("span", { class: "tg-offline-badge is-update" }, audit && audit.state === "damaged" ? "Repair needed" : "Update available"));
    else badges.push(el("span", { class: "tg-offline-badge is-quiet" }, "Not downloaded"));
    badges.push(el("span", { class: "tg-offline-badge is-quiet" }, O.kindLabel(game.kind)));
    const best = offlineBest(game.id);
    const progressNode = job ? el("div", { class: "tg-offline-progress", "data-offline-progress": game.id },
      el("span", { class: "tg-offline-progress-bar", "aria-hidden": "true" }, el("span", { style: { width: `${Math.round(offlineJobPercent(job))}%` } })),
      el("span", { class: "tg-offline-progress-text" }, offlineJobStatusText(job))) : null;
    if (job) {
      // Pause, resume, retry and remove controls are in the download queue.
    } else if (installed) {
      if (status === "update") actions.push(el("button", {
        type: "button", class: "primary-action tg-compact-action tg-offline-update",
        disabled: !online || !OFFLINE.supported,
        title: online ? (audit && audit.state === "damaged" ? "Repair the offline copy" : "Download the new version") : "Connect to the internet to update",
        onclick: () => offlineEnqueue([game.id], "update")
      }, audit && audit.state === "damaged" ? "Repair" : "Update"));
      actions.push(el("button", { type: "button", class: "secondary-action tg-compact-action tg-offline-play", disabled: !item, onclick: () => { const dialog = document.getElementById("tg-offline-dialog"); if (dialog?.open) dialog.close(); if (item) T.openItem(item); } }, "Play"));
      actions.push(el("button", { type: "button", class: "secondary-action tg-compact-action tg-danger-action tg-offline-remove", onclick: () => { OFFLINE.confirm = OFFLINE.confirm === game.id ? null : game.id; OFFLINE.status = null; renderOfflineGames(); } }, "Remove download"));
    } else {
      actions.push(el("button", {
        type: "button", class: "primary-action tg-compact-action tg-offline-download",
        disabled: !online || !OFFLINE.supported,
        title: online ? "Download this game for offline play" : "Connect to the internet to download",
        onclick: () => offlineEnqueue([game.id], "download")
      }, "Download for offline play"));
    }
    const facts = `${S.formatBytes(installed && entry ? entry.bytes : target ? target.bytes : game.bytes)}${installed && entry ? ` · Version ${entry.version}` : ""}`;
    const notice = installed && !job && status === "update"
      ? el("span", { class: "tg-offline-notice" }, audit && audit.state === "damaged"
        ? `${audit.detail} Update again to repair it. Progress stays safe.`
        : `New version ${target.version} is available. Your current copy still works offline until you update.`)
      : null;
    const card = el("article", { class: `tg-offline-card${installed ? " is-installed" : ""}${job ? " is-queued" : ""}`, "data-offline-game": game.id, "data-offline-status": job ? job.state : status },
      el("div", { class: "tg-offline-card-main" },
        el("img", { class: "tg-offline-cover", src: offlineCoverPath(game), alt: "", width: 52, height: 52, loading: "lazy" }),
        el("div", { class: "tg-offline-copy" },
          el("strong", {}, game.title),
          el("span", {}, facts),
          best ? el("span", { class: "tg-offline-best" }, offlineBestText(best)) : null,
          el("span", { class: "tg-offline-badges" }, badges),
          notice)),
      progressNode,
      actions.length ? el("div", { class: "tg-offline-actions" }, actions) : null);
    if (installed && OFFLINE.confirm === game.id && !job) {
      card.append(el("div", { class: "tg-offline-confirm" },
        el("span", {}, "Remove this download? Saved progress, high scores and achievements stay in this browser. You can download the game again later."),
        el("button", { type: "button", class: "secondary-action tg-compact-action tg-danger-action tg-offline-confirm-remove", onclick: () => offlineRemove(game.id) }, "Remove download"),
        el("button", { type: "button", class: "secondary-action tg-compact-action tg-offline-cancel-remove", onclick: () => { OFFLINE.confirm = null; renderOfflineGames(); } }, "Keep it")));
    }
    return card;
  }
  function offlineQueueRow(job) {
    const game = O.gameById(job.id);
    if (!game) return null;
    const percent = Math.round(offlineJobPercent(job));
    const active = OFFLINE.active && OFFLINE.active.id === job.id;
    const actions = [];
    if (job.state === "running") actions.push(el("button", {
      type: "button", class: "secondary-action tg-compact-action tg-offline-pause",
      disabled: Boolean(active && OFFLINE.active.paused),
      onclick: () => offlinePauseJob(job.id)
    }, active && OFFLINE.active.paused ? "Pausing…" : "Pause"));
    else if (job.state === "paused") actions.push(el("button", {
      type: "button", class: "primary-action tg-compact-action tg-offline-resume",
      disabled: !OFFLINE.online || Boolean(OFFLINE.active),
      onclick: () => offlineResumeJob(job.id)
    }, "Resume"));
    else if (job.state === "failed") actions.push(el("button", {
      type: "button", class: "primary-action tg-compact-action tg-offline-retry",
      disabled: !OFFLINE.online || Boolean(OFFLINE.active),
      onclick: () => offlineRetryJob(job.id)
    }, "Retry"));
    actions.push(el("button", {
      type: "button", class: "secondary-action tg-compact-action tg-danger-action tg-offline-cancel-job",
      onclick: () => offlineCancelJob(job.id)
    }, "Remove"));
    const size = job.totalBytes || offlineTarget(game)?.bytes || game.bytes;
    return el("article", { class: `tg-offline-job is-${job.state}`, "data-offline-job": job.id, "data-job-state": job.state },
      el("div", { class: "tg-offline-job-main" },
        el("div", { class: "tg-offline-job-copy" },
          el("strong", {}, `${job.action === "update" ? "Update" : "Download"} · ${game.title}`),
          el("span", { class: "tg-offline-job-status" }, offlineJobStatusText(job))),
        el("div", { class: "tg-offline-progress", "data-offline-progress": job.id },
          el("span", { class: "tg-offline-progress-bar", "aria-hidden": "true" }, el("span", { style: { width: `${percent}%` } })),
          el("span", { class: "tg-offline-progress-text" }, job.state === "running" && OFFLINE.progress[job.id] ? offlineProgressText(OFFLINE.progress[job.id]) : `${S.formatBytes(job.bytes || 0)} of ${S.formatBytes(size)}${job.percent ? ` · ${percent}%` : ""}`))),
      el("div", { class: "tg-offline-job-actions" }, actions));
  }
  function renderOfflineGames() {
    const body = $("#tg-offline-dialog-body");
    if (!body || !O) return;
    const registry = OFFLINE.games;
    const installedIds = Object.keys(registry).filter(id => O.gameById(id)).sort((a, b) => (O.gameById(a)?.title || a).localeCompare(O.gameById(b)?.title || b));
    const installedSet = new Set(installedIds);
    const summary = O.summarizeStorage({ games: registry }, OFFLINE.shell);
    const online = OFFLINE.online;
    const queuedIds = new Set(OFFLINE.queue.map(job => job.id));
    const updateIds = offlineUpdateIds();
    const pendingUpdates = updateIds.filter(id => !offlineJob(id));
    const updateBytes = pendingUpdates.reduce((total, id) => total + (offlineTarget(O.gameById(id))?.bytes || 0), 0);
    const missingGamesAll = O.listGames().filter(game => !installedSet.has(game.id));
    const downloadAllGames = missingGamesAll.filter(game => !queuedIds.has(game.id));
    const downloadAllBytes = downloadAllGames.reduce((total, game) => total + (offlineTarget(game)?.bytes || game.bytes), 0);
    const storageState = O.storageStatus(OFFLINE.estimate, 0);
    const online_ = online;
    // Keep the live input attached across progress updates. Replacing it
    // drops keyboard focus, the caret and mobile text composition.
    const scrollTop = body.scrollTop;
    let searchWrap = body.querySelector(".tg-offline-search");
    if (!searchWrap) {
      const input = el("input", { type: "search", id: "tg-offline-search", placeholder: "Search offline games", "aria-label": "Search offline games", autocomplete: "off", spellcheck: false, maxlength: 80 });
      input.addEventListener("input", () => {
        OFFLINE.query = input.value.slice(0, 80);
        OFFLINE.limit = 12;
        renderOfflineGames();
      });
      searchWrap = el("div", { class: "tg-offline-search" },
        el("label", { class: "tg-field" }, el("span", {}, "Find a game"), input),
        el("div", { class: "tg-offline-search-meta" }));
      body.append(searchWrap);
    }
    for (const child of Array.from(body.children)) if (child !== searchWrap) child.remove();
    const header = document.createDocumentFragment();
    header.append(el("p", { class: `tg-backup-status${OFFLINE.status ? (OFFLINE.status.tone === "bad" ? " is-bad" : " is-good") : ""}`, id: "tg-offline-status", role: "status", "aria-live": "polite" }, OFFLINE.status?.text || ""));
    if (!OFFLINE.supported) header.append(el("p", { class: "tg-offline-alert" }, "This browser cannot store offline games. It needs service workers and Cache storage. You can still play games online."));
    else if (OFFLINE.swError) header.append(el("p", { class: "tg-offline-alert" }, OFFLINE.swError));
    if (OFFLINE.reloadNeeded || OFFLINE.shellStale) {
      header.append(el("p", { class: "tg-offline-alert tg-offline-update-app" },
        OFFLINE.reloadNeeded ? "New offline app files are ready. Reload the page to use them." : "Shared offline app files have a new version. They refresh automatically when online.",
        OFFLINE.reloadNeeded
          ? el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-offline-reload", onclick: () => location.reload() }, "Reload now")
          : el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-offline-check-release", onclick: () => offlineCheckForRelease({ notify: true }) }, "Check now")));
    }
    if (!online_) header.append(el("p", { class: "tg-offline-alert" }, "You are offline. Installed games work now. Connect to the internet to download or update games. Saved progress syncs when you reconnect."));
    const pendingSaves = offlinePendingSaveCount();
    const syncText = OFFLINE.syncing
      ? "Syncing offline progress…"
      : offlineHasPendingJournal()
        ? (online_ ? `Offline progress is waiting to sync${pendingSaves ? ` (${pendingSaves} ${pendingSaves === 1 ? "save" : "saves"})` : ""}.` : `${pendingSaves ? `${pendingSaves} offline ${pendingSaves === 1 ? "save" : "saves"}` : "Offline play"} waiting to sync when you reconnect.`)
        : OFFLINE.journal.lastSync ? `Last synced at ${offlineReadableTime(OFFLINE.journal.lastSync)}.` : "Saves, high scores and achievements stay in this browser. Progress syncs when you reconnect.";
    const damaged = installedIds.filter(id => offlineAuditInfo(id)?.state === "damaged").length;
    const statCards = [
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Installed games"), el("strong", { id: "tg-offline-installed-count" }, String(summary.installedCount)), el("span", { class: "tg-stat-note" }, summary.installedCount ? `${summary.installedCount - damaged} ready for offline play` : "No offline games yet")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Updates"), el("strong", { id: "tg-offline-updates-count" }, String(updateIds.length)), el("span", { class: "tg-stat-note" }, damaged ? `${damaged} to repair` : updateIds.length ? "New versions are ready" : "All downloaded games are current")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Game downloads"), el("strong", { id: "tg-offline-storage-games" }, S.formatBytes(summary.gameBytes)), el("span", { class: "tg-stat-note" }, "Only the games you downloaded")),
      el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Total offline storage"), el("strong", { id: "tg-offline-storage-total" }, S.formatBytes(summary.totalBytes)), el("span", { class: "tg-stat-note" }, `Includes ${S.formatBytes(summary.shellBytes)} of shared app files cached once`))
    ];
    header.append(el("section", { class: "tg-offline-section tg-offline-overview" },
      el("div", { class: "tg-offline-headline" },
        el("span", { class: `tg-offline-pill ${online_ ? "is-online" : "is-offline"}`, id: "tg-offline-connection" }, online_ ? "Online" : "Offline"),
        el("span", { class: "tg-offline-note" }, online_ ? "You are connected. Downloads and updates are available." : "You are offline. Installed games still work."),
        OFFLINE.installPrompt ? el("button", { type: "button", class: "secondary-action tg-compact-action tg-offline-install", id: "tg-offline-install", onclick: () => offlineInstallPrompt() }, "Install app") : null),
      el("div", { class: "tg-offline-stats" }, statCards),
      el("p", { class: "tg-offline-note", id: "tg-offline-sync-info" }, syncText),
      el("p", { class: "tg-offline-note" }, `Offline files are stored only on this device. ${OFFLINE.shell ? `Shared app files: version ${OFFLINE.shell.version}.` : "Shared app files are still being prepared in the background."} Only first-party TurboGames files are cached. Games from other sites, emulator files, Flash files, proxies and personal data are never cached.`)));
    if (updateIds.length) {
      const titles = updateIds.slice(0, 4).map(id => O.gameById(id)?.title).filter(Boolean).join(", ") + (updateIds.length > 4 ? ` and ${updateIds.length - 4} more` : "");
      header.append(el("section", { class: "tg-offline-section tg-offline-update-banner", id: "tg-offline-update-banner" },
        el("h3", {}, `Update notifications (${updateIds.length})`),
        el("p", { class: "tg-offline-note" }, `These downloaded games have newer or damaged files: ${titles}. Your current copies keep working until each update finishes.`),
        el("div", { class: "tg-offline-batch-actions" },
          el("span", { class: "tg-offline-pill is-update" }, `${pendingUpdates.length} to update · ${S.formatBytes(updateBytes)}`),
          el("button", {
            type: "button", class: "primary-action tg-compact-action", id: "tg-offline-update-all",
            disabled: !online_ || !pendingUpdates.length,
            onclick: () => offlineEnqueue(pendingUpdates, "update")
          }, pendingUpdates.length ? `Update all (${pendingUpdates.length} · ${S.formatBytes(updateBytes)})` : "Updates in queue"))));
    }
    searchWrap.before(header);
    const queryText = normalize(OFFLINE.query || "").trim();
    const queryTokens = queryText.split(" ").filter(Boolean);
    const matchesQuery = game => !queryTokens.length || queryTokens.every(token => normalize(`${game.title} ${O.kindLabel(game.kind)} ${game.id}`).includes(token));
    const shownInstalled = installedIds.map(id => O.gameById(id)).filter(game => game && matchesQuery(game));
    const availableAll = O.listGames().filter(game => !installedSet.has(game.id) && matchesQuery(game));
    const availableShown = availableAll.slice(0, OFFLINE.limit);
    const searchInput = searchWrap.querySelector("input");
    if (searchInput.value !== (OFFLINE.query || "")) searchInput.value = OFFLINE.query || "";
    const matches = shownInstalled.length + availableAll.length;
    const searchMeta = searchWrap.querySelector(".tg-offline-search-meta");
    searchMeta.replaceChildren(el("span", {}, queryText
      ? `${matches} ${matches === 1 ? "match" : "matches"} for “${OFFLINE.query.trim()}”`
      : `${installedIds.length} installed · ${availableAll.length} available to download`));
    if (queryText || OFFLINE.limit > 12) {
      searchMeta.append(el("button", { type: "button", class: "tg-small-ghost", onclick: () => {
        OFFLINE.query = ""; OFFLINE.limit = 12; renderOfflineGames();
        searchInput.focus({ preventScroll: true });
      } }, "Clear search"));
    }
    if (!OFFLINE.queue.length) OFFLINE.queueExpanded = false;
    if (OFFLINE.queue.length) {
      const waiting = OFFLINE.queue.filter(job => job.state === "queued").length;
      const paused = OFFLINE.queue.filter(job => job.state === "paused").length;
      const failed = OFFLINE.queue.filter(job => job.state === "failed").length;
      const running = OFFLINE.queue.filter(job => job.state === "running").length;
      // Keep the library within reach on a phone during a large download.
      // Paused, failed, active and searched-for games always retain their controls.
      const preview = OFFLINE.queue.filter((job, index) =>
        job.state !== "queued" || index < 3 || (queryText && matchesQuery(O.gameById(job.id))));
      const rows = OFFLINE.queueExpanded ? OFFLINE.queue : preview;
      body.append(el("section", { class: "tg-offline-section tg-offline-queue-section", id: "tg-offline-queue-section" },
        el("h3", {}, `Download queue (${OFFLINE.queue.length})`),
        el("p", { class: "tg-offline-note tg-offline-queue-summary", id: "tg-offline-queue-summary" },
          `${running ? "Downloading 1" : "Idle"} · ${waiting} waiting · ${paused} paused · ${failed} failed · ${S.formatBytes(offlineQueueTotalBytes())} estimated`),
        el("div", { class: "tg-offline-queue-tools" },
          preview.length < OFFLINE.queue.length ? el("button", {
            type: "button", class: "secondary-action tg-compact-action", id: "tg-offline-show-queue",
            "aria-controls": "tg-offline-queue", "aria-expanded": String(OFFLINE.queueExpanded),
            onclick: () => {
              OFFLINE.queueExpanded = !OFFLINE.queueExpanded;
              renderOfflineGames();
              $("#tg-offline-show-queue")?.focus({ preventScroll: true });
            }
          }, OFFLINE.queueExpanded ? "Show fewer" : `Show all ${OFFLINE.queue.length}`) : null,
          paused ? el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-offline-resume-all", disabled: !online_, onclick: () => offlineResumeAll() }, "Resume paused") : null,
          failed ? el("button", { type: "button", class: "primary-action tg-compact-action", id: "tg-offline-retry-failed", disabled: !online_, onclick: () => offlineRetryFailed() }, "Retry failed") : null,
          el("button", { type: "button", class: "secondary-action tg-compact-action tg-danger-action", id: "tg-offline-clear-queue", onclick: () => offlineClearQueue() }, "Clear queue")),
        el("div", { class: "tg-offline-queue-list", id: "tg-offline-queue" }, rows.map(offlineQueueRow).filter(Boolean))));
    }
    body.append(el("section", { class: "tg-offline-section tg-offline-installed-section", id: "tg-offline-library" },
      el("h3", {}, `Offline library (${shownInstalled.length}${queryText ? ` of ${installedIds.length}` : ""})`),
      el("p", { class: "tg-offline-note" }, "Your dedicated offline library. These games work without internet. Remove download deletes only the game files. Saved progress, high scores and achievements stay in this browser."),
      el("div", { class: "tg-offline-list", id: "tg-offline-installed" }, shownInstalled.length
        ? shownInstalled.map(game => offlineGameCard(game, { installed: true }))
        : el("p", { class: "tg-offline-empty" }, queryText ? "No installed games match this search." : online_ ? "No offline games installed yet. Download one below, or use Download all compatible games." : "No offline games installed yet. Connect to the internet to download games."))));
    const offlineAchievements = ACHIEVEMENTS.filter(item => item.category === "offline");
    const unlockedOffline = offlineAchievements.filter(item => stats.unlocked[item.id]).length;
    const scores = Object.entries(OFFLINE.scores)
      .filter(([id]) => O.gameById(id))
      .sort((a, b) => b[1].score - a[1].score || (O.gameById(a[0])?.title || a[0]).localeCompare(O.gameById(b[0])?.title || b[0]))
      .slice(0, 8);
    body.append(el("section", { class: "tg-offline-section tg-offline-highlights", id: "tg-offline-highlights" },
      el("div", { class: "tg-offline-panel tg-offline-achievement-panel" },
        el("h3", {}, `Offline achievements (${unlockedOffline} of ${offlineAchievements.length})`),
        el("p", { class: "tg-offline-note" }, "Earned by downloading, playing offline, setting offline high scores and syncing on reconnect."),
        el("div", { class: "tg-offline-offline-achievements", id: "tg-offline-achievements" }, offlineAchievements.map(item => {
          const unlocked = Boolean(stats.unlocked[item.id]);
          return el("div", { class: `tg-offline-offline-achievement${unlocked ? " is-unlocked" : ""}`, "data-offline-achievement": item.id, "data-unlocked": String(unlocked) },
            glyphSpan(item.icon, "tg-offline-achievement-icon"),
            el("div", { class: "tg-offline-achievement-copy" },
              el("strong", {}, item.name),
              el("span", {}, item.desc)),
            el("span", { class: "tg-offline-badge " + (unlocked ? "is-ready" : "is-quiet") }, unlocked ? "Unlocked" : `+${item.xp} XP`));
        }))),
      el("div", { class: "tg-offline-panel tg-offline-score-panel" },
        el("h3", {}, `Offline high scores (${scores.length})`),
        el("p", { class: "tg-offline-note" }, "Scores come from the progress your first-party games save in this browser. Removing a download keeps them."),
        el("div", { class: "tg-offline-scores", id: "tg-offline-scores" }, scores.length
          ? scores.map(([id, record]) => el("div", { class: "tg-offline-score-row", "data-offline-score": id },
            el("img", { src: offlineCoverPath(O.gameById(id)), alt: "", width: 32, height: 32, loading: "lazy" }),
            el("span", { class: "tg-offline-score-copy" }, el("strong", {}, O.gameById(id).title), el("span", {}, record.label || "Best score")),
            el("span", { class: "tg-offline-score-value" }, record.score.toLocaleString(), record.offline ? el("small", {}, " set offline") : null)))
          : el("p", { class: "tg-offline-empty" }, "No high scores yet. Play a downloaded game while offline and set a score to see it here.")))));
    const availableSection = el("section", { class: "tg-offline-section tg-offline-available-section" });
    availableSection.append(el("h3", {}, queryText ? `Download original games (${availableAll.length} matching)` : `Download original games (${availableAll.length} available)`),
      el("p", { class: "tg-offline-note" }, "Sizes show the game files for each title. Shared TurboGames app and game engine files are cached once and appear in total offline storage. Download works only while you are online."),
      el("div", { class: "tg-offline-batch-actions" },
        el("button", {
          type: "button", class: "primary-action tg-compact-action", id: "tg-offline-download-all",
          disabled: !online_ || !OFFLINE.supported || !downloadAllGames.length,
          onclick: () => offlineEnqueue(downloadAllGames.map(game => game.id), "download")
        }, downloadAllGames.length ? `Download all compatible games (${downloadAllGames.length} · ${S.formatBytes(downloadAllBytes)})` : "All compatible games are downloaded"),
        el("span", { class: "tg-offline-note", id: "tg-offline-download-estimate" }, `Estimated total ${S.formatBytes(downloadAllBytes)}${storageState.free !== null ? ` · ${S.formatBytes(storageState.free)} free` : ""}`)));
    const allGamesByKind = O.listGames();
    for (const kind of OFFLINE_KIND_ORDER) {
      const games = availableShown.filter(game => game.kind === kind);
      if (!games.length) continue;
      const groupTotal = availableAll.filter(game => game.kind === kind).length;
      availableSection.append(el("div", { class: "tg-offline-group", "data-offline-kind": kind },
        el("h4", {}, `${O.kindLabel(kind)} (${games.length}${games.length < groupTotal ? ` of ${groupTotal}` : ""})`),
        el("div", { class: "tg-offline-list" }, games.map(game => offlineGameCard(game)))));
    }
    if (!availableAll.length) availableSection.append(el("p", { class: "tg-offline-empty" }, queryText ? "No downloadable games match this search. Try a shorter name or clear the search." : allGamesByKind.every(game => installedSet.has(game.id)) ? "Every supported original game is downloaded and ready offline." : "No downloadable games are available. Clear the search to see all titles."));
    if (availableShown.length < availableAll.length) {
      availableSection.append(el("div", { class: "tg-offline-more-wrap" },
        el("p", { class: "tg-offline-note" }, `Showing ${availableShown.length} of ${availableAll.length} downloadable games. Search to find a title faster.`),
        el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-offline-more", onclick: () => { OFFLINE.limit += 12; renderOfflineGames(); } }, `Show ${Math.min(12, availableAll.length - availableShown.length)} more games`)));
    }
    body.append(availableSection);
    body.append(el("section", { class: "tg-offline-section tg-offline-storage-section", id: "tg-offline-storage-section" },
      el("h3", {}, "Storage management"),
      el("p", { class: "tg-offline-note", id: "tg-offline-storage-browser" }, offlineStorageLabel(storageState)),
      el("div", { class: "tg-offline-storage-bar", id: "tg-offline-storage-bar", hidden: !storageState.quota, role: "progressbar", "aria-label": "Browser storage in use", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(storageState.ratio * 100)) },
        el("span", { style: { width: `${Math.round(storageState.ratio * 100)}%` } })),
      el("p", { class: "tg-offline-alert", id: "tg-offline-storage-warning", hidden: !(storageState.quota > 0 && storageState.low) },
        storageState.quota > 0 && storageState.low ? `Browser storage is low. ${S.formatBytes(storageState.free)} is free. Remove a download or clear unfinished downloads before adding more games.` : ""),
      el("p", { class: "tg-offline-note", id: "tg-offline-persist-note" },
        OFFLINE.persisted === true ? "Persistent storage is on. The browser keeps offline games when space is needed."
          : OFFLINE.persisted === false ? "Persistent storage is off. The browser may remove offline files when storage runs low."
            : "This browser hasn’t confirmed it will keep downloads. Private browsing can clear them when you close the tab."),
      el("div", { class: "tg-offline-storage-actions" },
        navigator.storage?.persist && OFFLINE.persisted !== true ? el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-offline-persist", onclick: offlineRequestPersist }, "Keep offline games on this device") : null,
        el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-offline-clear-unfinished", disabled: Boolean(OFFLINE.active || OFFLINE.pumping), onclick: offlineClearUnfinished }, OFFLINE.queue.length ? `Clear unfinished downloads (${OFFLINE.queue.length})` : "Clear partial download files"),
        summary.installedCount ? el("button", { type: "button", class: `secondary-action tg-compact-action tg-danger-action tg-offline-remove-all${OFFLINE.confirmAll ? " is-armed" : ""}`, id: "tg-offline-remove-all", disabled: Boolean(OFFLINE.active), onclick: () => { OFFLINE.confirmAll = !OFFLINE.confirmAll; renderOfflineGames(); } }, "Remove all downloads") : null),
      OFFLINE.confirmAll && summary.installedCount ? el("div", { class: "tg-offline-confirm" },
        el("span", {}, `Remove all ${summary.installedCount} offline downloads? Saved progress, high scores and achievements stay in this browser.`),
        el("button", { type: "button", class: "secondary-action tg-compact-action tg-danger-action", id: "tg-offline-confirm-remove-all", onclick: () => offlineRemoveAll() }, "Remove all downloads"),
        el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-offline-cancel-remove-all", onclick: () => { OFFLINE.confirmAll = false; renderOfflineGames(); } }, "Keep them")) : null,
      el("p", { class: "tg-offline-note" }, "Only TurboGames first-party game files are stored. Removing a download or all downloads never deletes saved game progress, high scores or achievements.")));
    body.append(el("p", { class: "tg-offline-note tg-offline-footnote" }, "New downloads and updates save to a separate staging cache first. If a download is paused, fails or is interrupted, your working offline copy stays as it was and saved files are reused when you resume. An update replaces the old copy only after every file is saved and checked."));
    body.scrollTop = scrollTop;
    offlineUpdateStorageNodes();
  }
  async function offlineInstallPrompt() {
    const prompt = OFFLINE.installPrompt;
    if (!prompt) return;
    OFFLINE.installPrompt = null;
    try {
      prompt.prompt();
      const choice = await prompt.userChoice;
      OFFLINE.status = { text: choice?.outcome === "accepted" ? "TurboGames was installed as an app." : "App install was dismissed. You can install again from Offline Games or the browser menu.", tone: "good" };
    } catch {
      OFFLINE.status = { text: "The browser could not show the install prompt. Use the browser menu to install TurboGames.", tone: "bad" };
    }
    renderOfflineGames();
  }
  async function openOfflineGames() {
    if (!O) return;
    offlineDetectConnection();
    const dialog = ensureDialog("tg-offline-dialog", "Play without internet", "Offline Games");
    const shell = dialog.querySelector(".tg-sheet-shell");
    shell?.classList.remove("tg-sheet-small");
    shell?.classList.add("tg-offline-shell");
    OFFLINE.status = null;
    OFFLINE.confirm = null;
    OFFLINE.confirmAll = false;
    openSheet(dialog);
    renderOfflineGames();
    await offlineReadRegistry();
    await offlineAuditInstalled();
    await offlineRefreshScoresFromSaves();
    renderOfflineGames();
    offlineRefreshEstimate();
    if (navigator.storage?.persisted) navigator.storage.persisted().then(value => { OFFLINE.persisted = Boolean(value); if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames(); }).catch(() => {});
  }
  async function offlineSetupWorker() {
    try {
      OFFLINE.hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (OFFLINE.hadController) OFFLINE.reloadNeeded = true;
        OFFLINE.hadController = true;
        offlineReadRegistry().then(() => {
          offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
          if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
          checkAchievements();
        }).catch(() => {});
      });
      const registration = await navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" });
      OFFLINE.sw = "registered";
      const sync = (startup = false) => navigator.serviceWorker.ready.then(() => {
        OFFLINE.sw = "ready";
        return offlineReadRegistry().then(async () => {
          offlineTellWorker();
          await offlineAuditInstalled(startup);
          offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
          if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
          if (dialogIsOpen("tg-hub-dialog")) renderHub();
          checkAchievements();
        });
      }).catch(() => {});
      sync(true);
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "activated") sync();
          else if (installing.state === "redundant") {
            OFFLINE.sw = "failed";
            OFFLINE.swError = "Offline setup could not finish. Check your connection and reload the page. Online play still works.";
            if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
          }
        });
      });
      setInterval(() => {
        if (!OFFLINE.online || document.visibilityState === "hidden") return;
        if (Date.now() - (OFFLINE.remoteCheckedAt || 0) > 5 * 60 * 1000) {
          offlineCheckForRelease({ notify: true }).catch(() => {});
          registration.update().catch(() => {});
        }
      }, 60 * 1000);
    } catch {
      OFFLINE.sw = "failed";
      OFFLINE.swError = "The offline service worker could not start. Offline games need a secure HTTPS address or localhost. Online play still works.";
      if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    }
  }
  function initOffline() {
    window.addEventListener("online", () => {
      if (!O || !/^https?:$/.test(location.protocol)) { proxyConnectionChanged(true); return; }
      offlineCancelProbe();
      offlineDetectConnection();
    });
    window.addEventListener("offline", () => {
      if (O) offlineWaitForNetwork();
      else proxyConnectionChanged(false);
    });
    if (!O) return;
    offlineLoadLocalData();
    offlineRestoreQueue();
    $("#tg-connection-retry")?.addEventListener("click", async event => {
      const button = event.currentTarget;
      if (OFFLINE.online || button.hasAttribute("aria-busy")) return;
      button.setAttribute("aria-busy", "true");
      button.textContent = "Checking…";
      try {
        // Join any automatic check in flight. A retry must not reload a
        // game, rescan the library or start a second reconnect operation.
        await offlineDetectConnection();
      } finally {
        button.removeAttribute("aria-busy");
        button.textContent = "Check now";
        if (!OFFLINE.online) offlineRenderBanner(true);
      }
    });
    const homeSearch = $("#tg-offline-home-search");
    if (homeSearch) homeSearch.addEventListener("input", () => { OFFLINE.homeQuery = homeSearch.value.slice(0, 80); offlineRenderHome(); });
    $("#tg-offline-home-clear")?.addEventListener("click", () => {
      OFFLINE.homeQuery = "";
      if (homeSearch) { homeSearch.value = ""; homeSearch.focus({ preventScroll: true }); }
      offlineRenderHome();
    });
    const checkOnReturn = () => {
      if (!document.hidden && (!OFFLINE.online || Date.now() - connectionCheckedAt > 30000 ||
          (prefs.proxy && !connectionTimer))) offlineDetectConnection();
    };
    // A phone can switch apps or networks without freezing the hidden tab
    // or firing an offline event. Don't reuse its last probe on return.
    const suspendConnection = () => {
      offlineCancelProbe();
      connectionCheckedAt = 0;
    };
    document.addEventListener("freeze", suspendConnection);
    document.addEventListener("resume", checkOnReturn);
    window.addEventListener("pagehide", event => { if (event.persisted) suspendConnection(); });
    window.addEventListener("focus", checkOnReturn);
    window.addEventListener("pageshow", event => { if (event.persisted) checkOnReturn(); });
    window.addEventListener("turbo:ready", offlineWatchConnection);
    window.addEventListener("turbo:fail", offlineDetectConnection);
    window.addEventListener("beforeinstallprompt", event => {
      event.preventDefault();
      OFFLINE.installPrompt = event;
      if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    });
    window.addEventListener("appinstalled", () => {
      OFFLINE.installPrompt = null;
      if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
    });
    // A closing tab must not leave its download lock behind for the next visit.
    window.addEventListener("pagehide", () => {
      offlineCancelProbe();
      const owner = OFFLINE.active && OFFLINE.active.owner;
      if (owner) offlineReleaseLock(owner);
    });
    window.addEventListener("turbo:save-written", event => { if (event.detail?.id) offlineHandleSaveWritten(event.detail.id).catch(() => {}); });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { suspendConnection(); return; }
      checkOnReturn();
      if (document.visibilityState !== "visible" || !OFFLINE.online) return;
      if (Date.now() - (OFFLINE.remoteCheckedAt || 0) > 5 * 60 * 1000) offlineCheckForRelease({ notify: true }).catch(() => {});
    });
    offlineApplyConnection();
    // A full integrity check can read hundreds of files. Test the live
    // connection in parallel so a silent disconnect is visible promptly.
    const connection = offlineDetectConnection();
    offlineRefreshEstimate();
    if (navigator.storage?.persisted) navigator.storage.persisted().then(value => { OFFLINE.persisted = Boolean(value); if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames(); }).catch(() => {});
    (async () => {
      try {
        await offlineReadRegistry();
        if (offlineGridPending) offlineRenderHome();
        await offlineAuditInstalled(true);
        await offlineRefreshScoresFromSaves();
        await offlineCleanupOrphans();
      } catch {}
      offlineRenderHome(); offlineRenderBanner(); offlineRenderNetStatus();
      if (dialogIsOpen("tg-hub-dialog")) renderHub();
      if (dialogIsOpen("tg-offline-dialog")) renderOfflineGames();
      await connection;
      if (OFFLINE.online) {
        try {
          await offlineCheckForRelease({ notify: false, startup: true });
          if (offlineHasPendingJournal()) await offlineSyncPending();
        } catch {}
        offlinePumpQueue();
        checkAchievements();
      }
    })();
    if (!OFFLINE.supported) return;
    offlineSetupWorker();
  }

  // ---------------------------------------------------------------------------
  // Performance Center: presets, settings, overlay and device benchmark.
  // ---------------------------------------------------------------------------
  const PERF_KEY = "performance";
  const perfMedia = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)"); } catch { return null; } })();
  const PERF = {
    state: PF.normalize(null),
    benchmark: null,
    benchRunning: false,
    benchToken: 0,
    lastLaunchMs: null,
    focus: null,
    overlay: { el: null, raf: 0, running: false, lastAt: 0, lastPaint: 0, intervals: [], visibilityHandler: null }
  };
  const performanceReducedOS = () => Boolean(perfMedia?.matches);
  function performanceRuntime() { return PF.runtime(PERF.state, { prefersReducedMotion: performanceReducedOS() }); }
  function savePerformance() { deviceStore.set(PERF_KEY, PERF.state); }
  function loadPerformanceState() {
    const raw = deviceStore.get(PERF_KEY, null);
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      PERF.state = PF.normalize(raw);
      return true;
    }
    // Carry old Themes settings into the new performance model once.
    let state = PF.normalize(null);
    if (prefs.lowPower === true) state = PF.setPreset(state, "battery-saver");
    if (prefs.motion === "off") state = PF.updateSetting(state, "animations", "off");
    if (prefs.glow === "off") state = PF.updateSetting(state, "backgroundEffects", "off");
    state = PF.setOverlay(state, false);
    PERF.state = state;
    return false;
  }
  function openPerformance() {
    const dialog = ensureDialog("tg-performance-dialog", "Run it your way", "Performance Center");
    dialog.classList.add("tg-performance");
    renderPerformance();
    openSheet(dialog);
    setTimeout(raisePerformanceOverlay, 0);
  }
  function applyPerformance({ animate = false, persist = true } = {}) {
    const attrs = PF.attributes(PERF.state, { prefersReducedMotion: performanceReducedOS() });
    // Keep the legacy look fields in sync so existing CSS and the Themes panel agree.
    prefs.motion = attrs.motion;
    prefs.glow = attrs.glow;
    prefs.lowPower = attrs.lowpower === "on";
    if (persist) { savePerformance(); savePrefs(); }
    applyTheme(animate);
    Object.assign(root.dataset, attrs);
    updatePerfOverlayPreset();
    syncPerformanceOverlay();
    applyPerformanceToFrame();
    window.dispatchEvent(new CustomEvent("turbo:performance", { detail: { state: PF.clone(PERF.state), runtime: performanceRuntime() } }));
  }
  function applyPerformanceToFrame() {
    const item = T.getActiveItem?.();
    const frame = document.getElementById("game-frame");
    if (!item || !frame || !PF.supportsCanvasControls(item)) return;
    try { frame.contentWindow?.postMessage({ type: "turbogames:performance", performance: performanceRuntime() }, "*"); } catch {}
  }
  function setPerformancePreset(id, { toastMessage = true } = {}) {
    PERF.state = PF.setPreset(PERF.state, id);
    applyPerformance();
    if (dialogIsOpen("tg-performance-dialog")) renderPerformance();
    if (toastMessage) {
      const name = PF.PRESETS[PERF.state.preset]?.name || "Custom";
      toast(`${name} performance applied.`, { icon: "⚡" });
    }
    return PF.clone(PERF.state);
  }
  function updatePerformanceSetting(key, value) {
    PERF.state = PF.updateSetting(PERF.state, key, value);
    applyPerformance();
    if (dialogIsOpen("tg-performance-dialog")) renderPerformance();
  }
  function setPerformanceOverlay(enabled) {
    PERF.state = PF.setOverlay(PERF.state, enabled);
    applyPerformance();
    if (dialogIsOpen("tg-performance-dialog")) renderPerformance();
  }
  function updatePerfOverlayPreset() {
    const el = PERF.overlay.el;
    if (!el) return;
    const label = el.querySelector("[data-perf-overlay-preset]");
    if (label) label.textContent = PF.PRESETS[PERF.state.preset]?.name || "Custom";
  }
  function measurePageLoadMs() {
    try {
      const nav = performance.getEntriesByType?.("navigation")?.[0];
      if (!nav) return null;
      if (Number.isFinite(nav.loadEventEnd) && nav.loadEventEnd > 0) return nav.loadEventEnd;
      if (Number.isFinite(nav.domContentLoadedEventEnd) && nav.domContentLoadedEventEnd > 0) return nav.domContentLoadedEventEnd;
    } catch {}
    return null;
  }
  function measuredHeapText() {
    try {
      const memory = performance.memory;
      if (memory && Number.isFinite(memory.usedJSHeapSize) && memory.usedJSHeapSize >= 0) {
        const used = `${(memory.usedJSHeapSize / 1048576).toFixed(1)} MB`;
        if (Number.isFinite(memory.jsHeapSizeLimit) && memory.jsHeapSizeLimit > 0) {
          return `${used} / ${(memory.jsHeapSizeLimit / 1073741824).toFixed(1)} GB limit`;
        }
        return used;
      }
    } catch {}
    return null;
  }
  function perfOverlayTick(now) {
    const o = PERF.overlay;
    if (!o.running) return;
    o.raf = 0;
    if (document.hidden) return;
    o.raf = requestAnimationFrame(perfOverlayTick);
    if (o.lastAt) {
      const delta = now - o.lastAt;
      if (delta > 0 && delta < 500) o.intervals.push(delta);
      if (o.intervals.length > 90) o.intervals.shift();
    }
    o.lastAt = now;
    if (now - o.lastPaint < 250) return;
    o.lastPaint = now;
    const stats = PF.analyzeFrames(o.intervals);
    const set = (selector, value) => {
      const node = o.el?.querySelector(selector);
      if (node && node.textContent !== value) node.textContent = value;
    };
    set("[data-perf-fps]", stats ? String(Math.round(stats.fps)) : "—");
    set("[data-perf-frame]", stats ? `${stats.meanFrameMs.toFixed(1)} ms · p95 ${stats.p95FrameMs.toFixed(1)}` : "—");
    const loadMs = measurePageLoadMs();
    set("[data-perf-page-load]", loadMs !== null ? PF.formatMs(loadMs) : "Not reported");
    set("[data-perf-game-load]", PERF.lastLaunchMs !== null ? PF.formatMs(PERF.lastLaunchMs) : "No game yet");
    set("[data-perf-memory]", measuredHeapText() || "Not reported by browser");
  }
  function startPerformanceOverlay() {
    const o = PERF.overlay;
    if (o.running) { updatePerfOverlayPreset(); return; }
    if (!o.el) {
      const node = document.createElement("div");
      node.id = "tg-perf-overlay";
      node.className = "tg-perf-overlay";
      node.setAttribute("role", "status");
      node.setAttribute("aria-live", "off");
      node.setAttribute("aria-label", "Performance overlay");
      node.innerHTML = `<div class="tg-perf-overlay-head"><span class="tg-perf-overlay-dot" aria-hidden="true"></span><strong>Performance</strong><span data-perf-overlay-preset>Balanced</span></div>
        <div class="tg-perf-overlay-grid">
          <div><span>FPS</span><b data-perf-fps>—</b></div>
          <div><span>Frame time</span><b data-perf-frame>—</b></div>
          <div><span>Page load</span><b data-perf-page-load>—</b></div>
          <div><span>Game load</span><b data-perf-game-load>—</b></div>
          <div class="is-wide"><span>JS heap memory</span><b data-perf-memory>Not reported</b></div>
        </div>`;
      document.body.append(node);
      if ("popover" in node) {
        node.setAttribute("popover", "manual");
        try { node.showPopover(); } catch { node.removeAttribute("popover"); node.dataset.fallback = "on"; }
      } else node.dataset.fallback = "on";
      o.el = node;
    }
    o.running = true;
    o.lastAt = 0;
    o.lastPaint = 0;
    o.intervals.length = 0;
    o.visibilityHandler = () => {
      if (!o.running) return;
      if (document.hidden) {
        if (o.raf) cancelAnimationFrame(o.raf);
        o.raf = 0;
        o.lastAt = 0;
        o.intervals.length = 0;
      } else if (!o.raf) {
        o.lastAt = 0;
        o.raf = requestAnimationFrame(perfOverlayTick);
      }
    };
    document.addEventListener("visibilitychange", o.visibilityHandler);
    updatePerfOverlayPreset();
    perfOverlayTick(performance.now());
  }
  function stopPerformanceOverlay() {
    const o = PERF.overlay;
    o.running = false;
    if (o.raf) cancelAnimationFrame(o.raf);
    o.raf = 0;
    o.lastAt = 0;
    o.lastPaint = 0;
    o.intervals.length = 0;
    if (o.visibilityHandler) document.removeEventListener("visibilitychange", o.visibilityHandler);
    o.visibilityHandler = null;
    if (o.el) {
      try { if (o.el.matches?.(":popover-open")) o.el.hidePopover(); } catch {}
      o.el.remove();
      o.el = null;
    }
  }
  function syncPerformanceOverlay() {
    if (PERF.state.overlay) startPerformanceOverlay();
    else stopPerformanceOverlay();
  }
  // A modal dialog joins the top layer above an already open popover. Re-open
  // the overlay popover so its readings stay visible above the player panel.
  function raisePerformanceOverlay() {
    const o = PERF.overlay;
    if (!o.running || !o.el) return;
    try {
      if (o.el.matches?.(":popover-open")) {
        o.el.hidePopover();
        o.el.showPopover();
      }
    } catch { /* Keep the normal fixed position fallback. */ }
  }
  function initPerformance() {
    const stored = loadPerformanceState();
    if (!PERF.bound) {
      PERF.bound = true;
      try {
        perfMedia?.addEventListener?.("change", () => {
          if (PERF.state.settings.reducedMotion === "auto") applyPerformance();
        });
      } catch { /* Older browsers have no change listener. */ }
      window.addEventListener("turbo:game-launched", event => {
        const ms = Number(event.detail?.ms);
        PERF.lastLaunchMs = Number.isFinite(ms) && ms > 0 ? ms : null;
      });
      window.addEventListener("turbo:ready", () => {
        setTimeout(applyPerformanceToFrame, 80);
        setTimeout(raisePerformanceOverlay, 100);
      });
      window.addEventListener("turbo:open", () => setTimeout(raisePerformanceOverlay, 60));
    }
    // Save migrated settings so the pre-paint script reads the same values next visit.
    applyPerformance({ persist: true });
    if (!stored && dialogIsOpen("tg-performance-dialog")) renderPerformance();
  }
  function restorePerformanceFocus() {
    const focus = PERF.focus;
    PERF.focus = null;
    if (!focus || !dialogIsOpen("tg-performance-dialog")) return;
    const body = $("#tg-performance-dialog-body");
    if (!body) return;
    let node = null;
    if (focus.setting) node = $$("[data-perf-setting]", body).find(button => button.dataset.perfSetting === focus.setting && button.dataset.perfValue === focus.value);
    else if (focus.preset) node = $$("[data-perf-preset]", body).find(button => button.dataset.perfPreset === focus.preset);
    else if (focus.overlay) node = $$("[data-perf-overlay]", body).find(button => button.dataset.perfOverlay === focus.overlay);
    else if (focus.id) node = $(`#${focus.id}`);
    if (node && !node.disabled && typeof node.focus === "function") node.focus({ preventScroll: true });
  }
  function drawBenchmarkWorkload(ctx, w, h, time, frame) {
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, "#0b1627");
    gradient.addColorStop(1, "#132038");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i += 1) {
      const angle = i * 2.399 + time * 0.0007;
      const radius = 18 + (i % 13) * 7 + Math.sin(time * 0.003 + i) * 5;
      const x = w / 2 + Math.cos(angle) * radius * 1.8;
      const y = h / 2 + Math.sin(angle * 1.13) * radius * 0.72;
      ctx.beginPath();
      ctx.arc(x, y, 2.2 + (i % 6), 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${(i * 37 + frame * 2) % 360}, 82%, 62%, 0.62)`;
      ctx.fill();
    }
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 132; i += 1) {
      ctx.strokeStyle = `hsla(${(i * 19 + 170) % 360}, 72%, 64%, 0.28)`;
      ctx.beginPath();
      ctx.moveTo((i * 31 + time * 0.03) % w, 0);
      ctx.lineTo((i * 17 + 90) % w, h);
      ctx.stroke();
    }
    for (let i = 0; i < 56; i += 1) {
      const x = ((i * 47 + time * 0.04) % (w + 60)) - 30;
      const y = h - 34 - (i % 5) * 17;
      ctx.fillStyle = `rgba(214, 255, 100, ${0.06 + (i % 4) * 0.03})`;
      ctx.fillRect(x, y, 38, 11);
    }
    ctx.fillStyle = "#d6ff64";
    ctx.font = "700 12px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.fillText("Measuring real frame timing…", 12, h - 10);
  }
  function runDeviceBenchmark() {
    if (PERF.benchRunning) return;
    const dialog = document.getElementById("tg-performance-dialog");
    if (!dialog || !dialog.open) return;
    let canvas = document.getElementById("tg-perf-bench-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const status = document.getElementById("tg-perf-bench-status");
      if (status) status.textContent = "This browser could not start the canvas benchmark.";
      return;
    }
    const token = ++PERF.benchToken;
    PERF.benchRunning = true;
    PERF.benchmark = null;
    // Pause background painting so the canvas workload is the main work measured.
    root.dataset.perfBenchmarking = "on";
    canvas.hidden = false;
    const status = document.getElementById("tg-perf-bench-status");
    if (status) { status.className = "tg-perf-bench-status"; status.textContent = "Running the benchmark… keep this panel open."; }
    const runButton = document.getElementById("tg-perf-run-benchmark");
    if (runButton) runButton.disabled = true;
    const topButton = document.getElementById("tg-perf-run-benchmark-top");
    if (topButton) topButton.disabled = true;
    const results = document.getElementById("tg-perf-bench-results");
    if (results) results.replaceChildren();
    const intervals = [];
    let start = 0;
    let last = 0;
    let frames = 0;
    const finish = () => {
      PERF.benchRunning = false;
      PERF.benchToken += 1;
      delete root.dataset.perfBenchmarking;
      const stats = PF.analyzeFrames(intervals);
      if (!stats) {
        const node = document.getElementById("tg-perf-bench-status");
        if (node) node.textContent = "Not enough frames were measured. Keep this panel open and try again.";
        return;
      }
      const connection = navigator.connection;
      const memory = performance.memory;
      const metrics = {
        ...stats,
        hardwareConcurrency: Number.isFinite(navigator.hardwareConcurrency) ? navigator.hardwareConcurrency : null,
        deviceMemoryGB: Number.isFinite(navigator.deviceMemory) ? navigator.deviceMemory : null,
        effectiveType: typeof connection?.effectiveType === "string" && connection.effectiveType ? connection.effectiveType : null,
        downlinkMbps: Number.isFinite(connection?.downlink) ? connection.downlink : null,
        saveData: connection?.saveData === true,
        prefersReducedMotion: performanceReducedOS(),
        jsHeapMB: memory && Number.isFinite(memory.usedJSHeapSize) ? Math.round(memory.usedJSHeapSize / 104857.6) / 10 : null,
        pageLoadMs: measurePageLoadMs(),
        lastGameLoadMs: PERF.lastLaunchMs,
        benchmarkMs: Math.round(performance.now() - start),
        measuredAt: new Date().toISOString()
      };
      const recommendation = PF.recommend(metrics);
      PERF.benchmark = { metrics, recommendation };
      PERF.focus = { id: "tg-perf-apply-recommendation" };
      renderPerformance();
      restorePerformanceFocus();
    };
    const step = now => {
      if (PERF.benchToken !== token || !canvas.isConnected || !dialog.open) {
        PERF.benchRunning = false;
        PERF.benchToken += 1;
        delete root.dataset.perfBenchmarking;
        return;
      }
      if (!start) { start = now; last = now; }
      else {
        const delta = now - last;
        // Skip the first few warm-up frames so panel and canvas setup are not counted.
        if (frames >= 8 && delta > 0 && delta < 1000) intervals.push(delta);
        last = now;
      }
      drawBenchmarkWorkload(ctx, canvas.width, canvas.height, now, frames);
      frames += 1;
      const elapsed = now - start;
      if ((elapsed >= 1750 && intervals.length >= 18) || elapsed >= 3300) { finish(); return; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function benchmarkResultNode() {
    if (!PERF.benchmark) return null;
    const { metrics, recommendation } = PERF.benchmark;
    const stat = (label, value) => el("div", { class: "tg-perf-result" }, el("span", {}, label), el("strong", {}, value));
    const fact = (label, value) => el("div", { class: "tg-perf-fact" }, el("span", {}, label), el("span", {}, value));
    const facts = [
      fact("CPU threads reported by browser", metrics.hardwareConcurrency !== null ? String(metrics.hardwareConcurrency) : "Not reported by this browser"),
      fact("Device memory reported by browser", metrics.deviceMemoryGB !== null ? `${metrics.deviceMemoryGB} GB` : "Not reported by this browser"),
      fact("Network reported by browser", metrics.effectiveType ? `${metrics.effectiveType}${metrics.downlinkMbps !== null ? ` · ${metrics.downlinkMbps} Mbps` : ""}` : "Not reported by this browser"),
      fact("Browser Data Saver", metrics.saveData ? "On" : "Off"),
      fact("Device reduced motion", metrics.prefersReducedMotion ? "On" : "Off"),
      fact("Measured page load", PF.formatMs(metrics.pageLoadMs)),
      fact("Last measured game load", metrics.lastGameLoadMs !== null ? PF.formatMs(metrics.lastGameLoadMs) : "No game yet"),
      fact("JS heap reported by browser", metrics.jsHeapMB !== null ? `${metrics.jsHeapMB} MB` : "Not reported by this browser")
    ];
    const applyButton = el("button", { type: "button", id: "tg-perf-apply-recommendation", class: "primary-action tg-compact-action", disabled: PERF.state.preset === recommendation.preset, onclick: () => {
      PERF.focus = { preset: recommendation.preset };
      setPerformancePreset(recommendation.preset);
    } }, PERF.state.preset === recommendation.preset ? "Applied" : "Apply recommendation");
    return el("div", { class: "tg-perf-results", id: "tg-perf-bench-results" },
      el("div", { class: "tg-perf-result-grid" },
        stat("Measured FPS", String(Math.round(metrics.fps))),
        stat("Frame time", `${metrics.meanFrameMs.toFixed(1)} ms`),
        stat("95th percentile frame", `${metrics.p95FrameMs.toFixed(1)} ms`),
        stat("Slow benchmark frames", `${Math.round(metrics.slowFrameRatio * 100)}%`)),
      el("div", { class: "tg-perf-recommend" },
        el("div", { class: "tg-perf-recommend-copy" },
          el("strong", {}, `Recommended: ${recommendation.label}`),
          el("ul", {}, recommendation.reasons.map(reason => el("li", {}, reason)))),
        applyButton),
      el("div", { class: "tg-perf-facts" }, facts));
  }
  function renderPerformance() {
    const body = $("#tg-performance-dialog-body");
    if (!body) return;
    const scrollTop = body.scrollTop;
    body.classList.add("tg-perf-body");
    body.replaceChildren();
    const preset = PF.PRESETS[PERF.state.preset] || PF.PRESETS.custom;
    const supportedCount = items.filter(item => PF.supportsCanvasControls(item)).length;
    const labelFor = (key, value) => PF.optionLabel(key, value);
    const hero = el("section", { class: "tg-perf-hero", "aria-labelledby": "tg-perf-active-name" },
      el("div", { class: "tg-perf-hero-head" },
        el("div", { class: "tg-perf-hero-copy" },
          el("span", { class: "tg-perf-kicker" }, "Active preset"),
          el("strong", { id: "tg-perf-active-name" }, `${preset.name}${preset.id === "custom" ? " settings" : " preset"}`),
          el("span", {}, preset.note || "Your own mix.")),
        el("div", { class: "tg-perf-hero-actions" },
          el("button", { type: "button", class: "primary-action tg-compact-action", id: "tg-perf-run-benchmark-top", disabled: PERF.benchRunning, onclick: () => runDeviceBenchmark() }, PERF.benchRunning ? "Benchmark running…" : "Run benchmark"),
          el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-perf-reset-balanced", onclick: () => { PERF.focus = { preset: "balanced" }; setPerformancePreset("balanced"); } }, "Reset to Balanced"))),
      el("div", { class: "tg-perf-live", "aria-label": "Current performance limits" },
        el("span", {}, "Games", el("b", {}, PERF.state.settings.frameLimit === "display" ? "Display rate" : `${PERF.state.settings.frameLimit} FPS`)),
        el("span", {}, "Graphics", el("b", {}, labelFor("gameGraphics", PERF.state.settings.gameGraphics))),
        el("span", {}, "Data saver", el("b", {}, PERF.state.settings.dataSaver ? "On" : "Off")),
        el("span", {}, "Overlay", el("b", {}, PERF.state.overlay ? "On" : "Off"))),
      el("div", { class: "tg-perf-preset-grid", role: "group", "aria-label": "Performance presets" },
        PF.PRESET_LIST.map(item => {
          const active = PERF.state.preset === item.id;
          return el("button", { type: "button", class: `tg-perf-preset${active ? " is-active-tag" : ""}`, "aria-pressed": String(active), dataset: { perfPreset: item.id }, onclick: () => {
            PERF.focus = { preset: item.id };
            setPerformancePreset(item.id);
          } },
            el("span", { class: "tg-perf-preset-badge" }, item.badge),
            el("strong", {}, item.name),
            el("small", {}, item.note));
        })));
    body.append(hero);
    for (const group of PF.GROUPS) {
      const keys = PF.SETTING_KEYS.filter(key => PF.SETTINGS_META[key].group === group.id);
      const settings = el("div", { class: "tg-perf-settings" });
      for (const key of keys) {
        const meta = PF.SETTINGS_META[key];
        const value = PERF.state.settings[key];
        const control = el("div", { class: "tg-segment", role: "group", "aria-label": meta.label });
        for (const [optionValue, label] of meta.options) {
          control.append(el("button", { type: "button", class: "tg-segment-button", "aria-pressed": String(value === optionValue), dataset: { perfSetting: key, perfValue: String(optionValue) }, onclick: () => {
            PERF.focus = { setting: key, value: String(optionValue) };
            updatePerformanceSetting(key, optionValue);
          } }, label));
        }
        settings.append(el("div", { class: "tg-perf-setting", dataset: { perfKey: key } },
          el("div", { class: "tg-perf-setting-copy" }, el("strong", {}, meta.label), el("span", {}, meta.hint)), control));
      }
      body.append(el("section", { class: "tg-perf-group", "aria-labelledby": `tg-perf-group-${group.id}` },
        el("div", { class: "tg-perf-group-head" }, el("span", { class: "tg-inline-icon", html: svg(group.icon) }), el("h3", { id: `tg-perf-group-${group.id}` }, group.label)),
        settings,
        group.id === "games" ? el("p", { class: "tg-muted-note" }, `These game settings apply to ${supportedCount} TurboGames originals. Ultra Low also uses Canvas for select Flash games on their next launch. Other games keep their own settings.`) : null));
    }
    const overlayOn = PERF.state.overlay;
    const overlayCard = el("section", { class: "tg-perf-overlay-card", "aria-labelledby": "tg-perf-overlay-heading" },
      el("div", { class: "tg-perf-setting-copy" },
        el("strong", { id: "tg-perf-overlay-heading" }, "Performance overlay"),
        el("span", {}, "Shows measured FPS, frame timing, page and game load time, and JS heap memory when the browser reports it. Off stops overlay sampling, cancels its animation loop and removes it from the page.")),
      el("div", { class: "tg-segment", role: "group", "aria-label": "Performance overlay" },
        [["off", "Off"], ["on", "On"]].map(([value, label]) => el("button", { type: "button", class: "tg-segment-button", "aria-pressed": String(overlayOn === (value === "on")), dataset: { perfOverlay: value }, onclick: () => {
          PERF.focus = { overlay: value };
          setPerformanceOverlay(value === "on");
        } }, label))));
    body.append(overlayCard);
    const benchmark = el("section", { class: "tg-perf-bench", "aria-labelledby": "tg-perf-bench-title" },
      el("div", { class: "tg-perf-bench-head" },
        el("div", {},
          el("h3", { id: "tg-perf-bench-title" }, "Device benchmark"),
          el("p", {}, "Runs a short real canvas workload in this panel and measures frame timing. It reports only values this browser gives and recommends a preset. It does not guess hardware.")),
        el("div", { class: "tg-perf-bench-actions" },
          el("button", { type: "button", class: "secondary-action tg-compact-action", id: "tg-perf-run-benchmark", disabled: PERF.benchRunning, onclick: () => runDeviceBenchmark() }, PERF.benchRunning ? "Benchmark running…" : PERF.benchmark ? "Run again" : "Start benchmark"))),
      el("canvas", { id: "tg-perf-bench-canvas", class: "tg-perf-bench-canvas", width: 360, height: 180, "aria-label": "Device benchmark test canvas", hidden: !PERF.benchRunning }),
      el("p", { id: "tg-perf-bench-status", class: `tg-perf-bench-status${PERF.benchmark ? " is-good" : ""}`, role: "status", "aria-live": "polite" }, PERF.benchRunning ? "Running the benchmark… keep this panel open." : PERF.benchmark ? "Benchmark complete. Results are from this browser session." : "Not run yet. The benchmark takes about two seconds."),
      benchmarkResultNode());
    body.append(benchmark);
    body.append(el("div", { class: "tg-perf-footer" },
      el("span", { class: "tg-muted-note" }, `Preferences stay in this browser. ${supportedCount} original canvas games use the game settings.`),
      el("button", { type: "button", class: "tg-small-ghost", onclick: () => { PERF.focus = { preset: "balanced" }; setPerformancePreset("balanced"); } }, "Restore recommended defaults")));
    body.scrollTop = scrollTop;
    restorePerformanceFocus();
  }
  window.TurboPerformance = {
    getState: () => PF.clone(PERF.state),
    getRuntime: () => performanceRuntime(),
    applyPreset: id => setPerformancePreset(id, { toastMessage: false }),
    open: () => openPerformance(),
    overlayActive: () => PERF.overlay.running,
    supportedCount: () => items.filter(item => PF.supportsCanvasControls(item)).length,
    debug: () => ({ preset: PERF.state.preset, settings: PF.clone(PERF.state.settings), overlay: PERF.state.overlay, overlayRunning: PERF.overlay.running, overlayInDom: Boolean(document.getElementById("tg-perf-overlay")), overlayRaf: PERF.overlay.raf, benchmarkRunning: PERF.benchRunning })
  };
  // ---------------------------------------------------------------------------
  // My Arcade: personal dashboard, local profiles and layout customisation.
  // All numbers come from real local records. Empty records show empty states.
  // ---------------------------------------------------------------------------
  const ARCADE_SECTIONS = Object.freeze([
    { id: "continue", label: "Continue playing", icon: "🎮" },
    { id: "recent", label: "Recently played", icon: "🕹️" },
    { id: "favorites", label: "Favorite games", icon: "♡" },
    { id: "collections", label: "Personal collections", icon: "📁" },
    { id: "progress", label: "XP & level", icon: "⭐" },
    { id: "achievements", label: "Recently unlocked achievements", icon: "🏅" },
    { id: "challenges", label: "Daily & weekly challenges", icon: "📅" },
    { id: "highScores", label: "Personal high scores", icon: "🎯" },
    { id: "mostPlayed", label: "Most-played games", icon: "🏆" },
    { id: "categories", label: "Favorite game categories", icon: "🧭" },
    { id: "playtime", label: "Playtime statistics", icon: "⏱️" },
    { id: "activity", label: "Seven-day & monthly activity", icon: "📊" },
    { id: "completed", label: "Completed games", icon: "🏁" },
    { id: "unfinished", label: "Unfinished games with progress", icon: "🎒" },
    { id: "recommended", label: "Recommended for you", icon: "✨" },
    { id: "offline", label: "Offline games", icon: "📥" },
    { id: "challengeLinks", label: "Saved challenge links", icon: "🔗" },
    { id: "notes", label: "Game notes & ratings", icon: "📝" }
  ]);
  const ARCADE_SECTION_IDS = ARCADE_SECTIONS.map(section => section.id);
  const ARCADE_COMPLETION_GAMES = Object.freeze([
    { id: "neon-drift-championship", achievements: ["neon-drift-finish"] },
    { id: "sky-courier", achievements: ["sky-courier-land"] },
    { id: "tower-fortress", achievements: ["tower-fortress-clear"] },
    { id: "island-architect", achievements: ["island-architect-grow"] },
    { id: "gravity-switch", achievements: ["gravity-switch-flip"] },
    { id: "circuit-builder", achievements: ["circuit-builder-bright"] },
    { id: "turbo-table-tennis", achievements: ["table-tennis-win"] },
    { id: "space-salvage", achievements: ["space-salvage-bank"] },
    { id: "dungeon-forge", achievements: ["dungeon-forge-boss"] },
    { id: "turbo-arena", achievements: ["turbo-arena-win"] },
    { id: "switchyard-express", achievements: ["switchyard-three-star", "switchyard-endless-10"] },
    { id: "lantern-depths", achievements: ["lantern-first-escape"] },
    { id: "harbor-rescue", achievements: ["harbor-first-rescue", "harbor-three-star"] }
  ]);

  function defaultArcadeLayout() { return { order: [...ARCADE_SECTION_IDS], hidden: [] }; }
  function sanitizeArcadeLayout(raw) {
    const layout = defaultArcadeLayout();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return layout;
    if (Array.isArray(raw.order)) {
      const seen = new Set();
      layout.order = [];
      for (const id of raw.order) {
        if (typeof id === "string" && ARCADE_SECTION_IDS.includes(id) && !seen.has(id)) { seen.add(id); layout.order.push(id); }
      }
      for (const id of ARCADE_SECTION_IDS) if (!seen.has(id)) layout.order.push(id);
    }
    if (Array.isArray(raw.hidden)) layout.hidden = [...new Set(raw.hidden.filter(id => typeof id === "string" && ARCADE_SECTION_IDS.includes(id)))];
    return layout;
  }
  let arcadeLayout = sanitizeArcadeLayout(store.get("plus:arcade:layout", null));
  function saveArcadeLayout() {
    if (!store.set("plus:arcade:layout", arcadeLayout)) toast("Browser storage is full. Dashboard layout will last for this tab only.");
  }
  function sanitizeArcadeShowcase(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const id of raw) {
      if (typeof id !== "string" || seen.has(id)) continue;
      if (!ACHIEVEMENTS.some(achievement => achievement.id === id && stats.unlocked[id])) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= 3) break;
    }
    return out;
  }
  const savedArcadeShowcase = store.get("plus:arcade:showcase", null);
  let arcadeShowcase = savedArcadeShowcase === null
    ? ACHIEVEMENTS.filter(achievement => stats.unlocked[achievement.id])
        .sort((a, b) => (stats.unlocked[b.id] || 0) - (stats.unlocked[a.id] || 0)).slice(0, 3).map(achievement => achievement.id)
    : sanitizeArcadeShowcase(savedArcadeShowcase);
  function saveArcadeShowcase() {
    if (!store.set("plus:arcade:showcase", arcadeShowcase)) toast("Browser storage is full. The showcase will last for this tab only.");
  }
  function normalizeChallengeUrl(value) {
    const text = typeof value === "string" ? value.trim() : "";
    if (!text || text.length > 2000) return "";
    try {
      const url = new URL(text, location.origin);
      if (url.protocol !== "http:" && url.protocol !== "https:") return "";
      if (url.href.length > 2000) return "";
      return url.href;
    } catch { return ""; }
  }
  function sanitizeChallengeLinks(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of raw.slice(0, 80)) {
      if (!entry || typeof entry !== "object") continue;
      const url = normalizeChallengeUrl(entry.url);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      out.push({
        id: typeof entry.id === "string" && /^[a-z0-9-]{3,60}$/i.test(entry.id) ? entry.id : makeId("link"),
        url,
        label: typeof entry.label === "string" && entry.label.trim() ? entry.label.trim().slice(0, 60) : "Challenge link",
        savedAt: clampInt(entry.savedAt, 0, 9e15) || Date.now()
      });
      if (out.length >= 40) break;
    }
    return out;
  }
  let challengeLinks = sanitizeChallengeLinks(store.get("plus:challengeLinks", []));
  function saveChallengeLinks() {
    if (!store.set("plus:challengeLinks", challengeLinks.slice(0, 40))) toast("Browser storage is full. Saved links will last for this tab only.");
  }
  let arcadeCustomize = false;
  let arcadeEditOpen = false;
  let arcadeNewOpen = false;
  let arcadeDeleteArmed = "";
  let arcadeNotice = "";
  let arcadeNoticeTone = "good";
  let arcadeOfflineLoading = false;

  function arcadeReload() {
    try {
      const url = new URL(location.href);
      url.searchParams.set("panel", "arcade");
      history.replaceState(null, "", url);
    } catch {}
    location.reload();
  }
  function openArcadeGame(item) {
    const dialog = $("#tg-arcade-dialog");
    if (dialog?.open) dialog.close();
    T.openItem(item);
  }
  function arcadeItemForTitle(title) {
    const wanted = normalize(String(title || ""));
    if (!wanted) return null;
    return items.find(item => normalize(item.title || "") === wanted) || null;
  }
  function arcadeEmpty(message, actionLabel, action) {
    return el("div", { class: "tg-arcade-empty" },
      el("p", {}, message),
      action ? el("button", { type: "button", class: "tg-small-ghost", onclick: action }, actionLabel) : null);
  }
  function arcadeGameRow(item, meta, actionLabel = "Play") {
    return el("div", { class: "tg-arcade-game-row" },
      coverImage(item, 52, false),
      el("div", { class: "tg-arcade-game-copy" }, el("strong", {}, item.title), meta ? el("span", {}, meta) : null),
      el("button", { type: "button", class: "tg-small-primary tg-arcade-open", "aria-label": `${actionLabel} ${item.title}`, onclick: () => openArcadeGame(item) }, actionLabel));
  }
  function arcadeGameCard(item, meta) {
    return el("button", { type: "button", class: "tg-arcade-card", "aria-label": `Play ${item.title}`, onclick: () => openArcadeGame(item) },
      el("span", { class: "tg-arcade-card-art" }, coverImage(item, 180, false)),
      el("span", { class: "tg-arcade-card-copy" }, el("strong", {}, item.title), meta ? el("span", {}, meta) : null));
  }
  function arcadeRecentIds() {
    const ids = [];
    const seen = new Set();
    for (const id of readRawLibrary("recent")) { if (!seen.has(id)) { seen.add(id); ids.push(id); } }
    const played = Object.entries(stats.games).filter(([id, game]) => itemsById.has(id) && game && game.plays > 0)
      .sort((a, b) => (b[1].last || 0) - (a[1].last || 0));
    for (const [id] of played) { if (!seen.has(id)) { seen.add(id); ids.push(id); } }
    return ids;
  }
  function arcadeSaveRows() {
    const manager = loadSaveManager();
    return saveRows(manager.meta, manager).filter(row => row.item && !row.corrupt && row.parsed.status === "ok");
  }
  function arcadeCompletedEntries() {
    const out = [];
    for (const entry of ARCADE_COMPLETION_GAMES) {
      const item = itemsById.get(entry.id);
      if (!item) continue;
      const achievements = entry.achievements.map(id => ACHIEVEMENTS.find(achievement => achievement.id === id))
        .filter(achievement => achievement && stats.unlocked[achievement.id]);
      if (!achievements.length) continue;
      out.push({ item, achievements, at: Math.max(...achievements.map(achievement => Number(stats.unlocked[achievement.id]) || 0)) });
    }
    return out.sort((a, b) => b.at - a.at);
  }
  function arcadeParseValue(value) {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 2000000) return value;
    if (/^[\[{"]/.test(trimmed) || /^-?\d+(?:\.\d+)?$/.test(trimmed) || trimmed === "true" || trimmed === "false" || trimmed === "null") {
      try { return JSON.parse(trimmed); } catch { return value; }
    }
    return value;
  }
  function arcadeScoreNumber(value) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1e12) return Math.floor(value);
    if (typeof value === "string" && /^\s*\d+(?:\.\d+)?\s*$/.test(value)) {
      const number = Number(value);
      if (Number.isFinite(number) && number > 0 && number <= 1e12) return Math.floor(number);
    }
    return 0;
  }
  function arcadeScoreFromValue(value, allowScoreField) {
    if (Array.isArray(value)) return value.reduce((best, entry) => Math.max(best, arcadeScoreNumber(entry)), 0);
    if (value && typeof value === "object") {
      let best = 0;
      for (const field of ["bestScore", "highScore", "highscore", "best", "topScore", "recordScore"]) {
        if (Object.prototype.hasOwnProperty.call(value, field)) best = Math.max(best, arcadeScoreFromValue(value[field], false));
      }
      if (allowScoreField) best = Math.max(best, arcadeScoreNumber(value.score), arcadeScoreNumber(value.points));
      return best;
    }
    return arcadeScoreNumber(value);
  }
  /* Read only explicit best or high score records from a save map. */
  function arcadeBestFromSave(gameId, raw) {
    let save;
    try { save = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return 0; }
    if (!save || typeof save !== "object" || Array.isArray(save)) return 0;
    const prefix = gameId + ":";
    let best = 0;
    for (const [key, rawValue] of Object.entries(save).slice(0, 2000)) {
      if (typeof key !== "string") continue;
      const value = arcadeParseValue(rawValue);
      if (key.startsWith("turbo-original-best:")) {
        best = Math.max(best, arcadeScoreNumber(value));
        continue;
      }
      if (key.startsWith("turbo-original-stats:")) {
        best = Math.max(best, arcadeScoreFromValue(value, false));
        continue;
      }
      const shortKey = key.startsWith(prefix) ? key.slice(prefix.length) : key;
      if (!shortKey || shortKey.length > 120) continue;
      if (/^(?:best(?:score)?s?|personal[-_]?best|high[-_]?scores?|hiscore|top[-_]?scores?|record[-_]?score)(?:$|[-_:])/i.test(shortKey)) {
        best = Math.max(best, arcadeScoreFromValue(value, true));
      } else if (value && typeof value === "object" && !Array.isArray(value) && Object.prototype.hasOwnProperty.call(value, "bestScore")) {
        best = Math.max(best, arcadeScoreFromValue(value.bestScore, false));
      }
    }
    return best;
  }
  function arcadeHighScores() {
    const scores = new Map();
    const offer = (key, entry) => {
      if (!key || !entry || !(entry.score > 0)) return;
      const previous = scores.get(key);
      if (!previous) { scores.set(key, entry); return; }
      if (entry.score > previous.score) scores.set(key, { ...previous, ...entry, at: entry.at || previous.at, offline: entry.offline || previous.offline });
      else if (entry.score === previous.score && !previous.at && entry.at) previous.at = entry.at;
    };
    for (const row of arcadeSaveRows()) {
      const best = arcadeBestFromSave(row.id, row.raw);
      if (best > 0) offer(row.id, { key: row.id, title: row.title, item: row.item, score: best, label: "Best score", at: row.meta?.lastSaved || row.lastPlayed || 0, offline: false });
    }
    const active = TP ? TP.activeId() : "default";
    const directPrefixes = active === "default"
      ? ["turbo-original-stats:", "turbo-original-best:"]
      : [(TP?.prefixFor ? TP.prefixFor(active) : "") + "turbo-original-stats:", (TP?.prefixFor ? TP.prefixFor(active) : "") + "turbo-original-best:"];
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key) continue;
        const statPrefix = directPrefixes.find(prefix => key.startsWith(prefix) && prefix.endsWith("turbo-original-stats:"));
        const bestPrefix = directPrefixes.find(prefix => key.startsWith(prefix) && prefix.endsWith("turbo-original-best:"));
        if (!statPrefix && !bestPrefix) continue;
        let gameId = statPrefix ? key.slice(statPrefix.length) : key.slice(bestPrefix.length);
        if (bestPrefix) gameId = gameId.split(":")[0];
        if (!/^[a-z0-9-]{2,60}$/i.test(gameId)) continue;
        const value = arcadeParseValue(localStorage.getItem(key));
        const score = statPrefix ? arcadeScoreFromValue(value, false) : arcadeScoreNumber(value);
        if (!(score > 0)) continue;
        const item = itemsById.get(`library-source/html5-games/tgo-${gameId}.html`) || itemsById.get(gameId) || arcadeItemForTitle(gameId.replace(/-/g, " "));
        const title = item?.title || gameId.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
        offer(gameId, { key: gameId, title, item, score, label: "Best score", at: 0, offline: false });
      }
    } catch {}
    for (const [id, record] of Object.entries(OFFLINE.scores || {})) {
      if (!record || !(record.score > 0)) continue;
      const item = itemsById.get(id) || arcadeItemForTitle(O?.gameById?.(id)?.title);
      const title = item?.title || O?.gameById?.(id)?.title || id;
      offer(id, { key: id, title, item, score: record.score, label: record.label || "Best score", at: record.at || 0, offline: record.offline === true });
    }
    return [...scores.values()].sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  }
  function arcadeGenreBreakdown() {
    const rows = new Map();
    for (const [id, game] of Object.entries(stats.games)) {
      const item = itemsById.get(id);
      if (!item || !game || !game.plays) continue;
      const genres = (genresById.get(id) || []).filter(Boolean);
      const names = genres.length ? genres.map(genre => genreNames.get(genre) || genre) : [categoryNames[item.category] || item.category || "Other"];
      for (const name of names) {
        const current = rows.get(name) || { name, plays: 0, ms: 0, games: new Set() };
        current.plays += game.plays;
        current.ms += game.ms || 0;
        current.games.add(id);
        rows.set(name, current);
      }
    }
    return [...rows.values()].map(row => ({ name: row.name, plays: row.plays, ms: row.ms, games: row.games.size }))
      .sort((a, b) => b.ms - a.ms || b.plays - a.plays || a.name.localeCompare(b.name));
  }
  function arcadeRecentDays(count) {
    const days = [];
    const totals = [];
    for (let offset = count - 1; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      const key = dayKey(date);
      const ms = Math.max(0, Number(stats.days[key]) || 0);
      days.push({ key, ms, date, short: [ "S", "M", "T", "W", "T", "F", "S" ][date.getDay()], label: date.toLocaleDateString([], { month: "short", day: "numeric" }) });
      totals.push(ms);
    }
    return { days, total: totals.reduce((sum, ms) => sum + ms, 0) };
  }
  function arcadeChart(days) {
    const max = Math.max(0, ...days.map(day => day.ms));
    const chart = el("div", { class: `tg-arcade-chart tg-arcade-chart-${days.length <= 7 ? "week" : "month"}`, role: "img", "aria-label": `${days.length}-day playtime chart` });
    for (const day of days) {
      const height = max > 0 && day.ms > 0 ? Math.max(4, Math.round((day.ms / max) * 100)) : 0;
      chart.append(el("div", { class: "tg-arcade-bar-column", title: `${day.label} · ${formatDuration(day.ms, true)}` },
        el("span", { class: "tg-arcade-bar", style: { height: `${height}%` }, "aria-hidden": "true" }),
        days.length <= 7 ? el("span", { class: "tg-arcade-bar-label", "aria-hidden": "true" }, day.short) : null));
    }
    return chart;
  }
  function arcadeRecommendations() {
    const played = Object.entries(stats.games).filter(([id, game]) => itemsById.has(id) && game && game.plays > 0);
    if (!played.length) return { entries: [], reason: "" };
    const favorites = new Set(readRawLibrary("favorites"));
    const genreWeight = new Map();
    const categoryWeight = new Map();
    const playedIds = new Set();
    for (const [id, game] of played) {
      playedIds.add(id);
      const item = itemsById.get(id);
      const weight = 1 + Math.min(50, game.plays) * 0.4 + Math.min(600, (game.ms || 0) / 60000) / 30
        + (favorites.has(id) ? 2 : 0) + (Number(ratings[id]?.stars) || 0) * 0.6;
      for (const genre of genresById.get(id) || []) genreWeight.set(genre, (genreWeight.get(genre) || 0) + weight);
      if (item?.category) categoryWeight.set(item.category, (categoryWeight.get(item.category) || 0) + weight);
    }
    const topGenres = [...genreWeight.entries()].sort((a, b) => b[1] - a[1]).map(([genre]) => genre);
    const scored = [];
    for (const item of items) {
      if (playedIds.has(item.id) || !isAvailable(item) || !runsHere(item) || item.category === "apps" || item.category === "misc") continue;
      let score = 0;
      for (const genre of genresById.get(item.id) || []) score += genreWeight.get(genre) || 0;
      score += (categoryWeight.get(item.category) || 0) * 0.35;
      if (score <= 0) continue;
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || (Number(Boolean(b.item.featured)) - Number(Boolean(a.item.featured))) || a.item.title.localeCompare(b.item.title));
    const names = topGenres.slice(0, 2).map(genre => genreNames.get(genre) || genre).filter(Boolean);
    const reason = names.length ? names.join(" and ") : [...categoryWeight.keys()].slice(0, 2).map(key => categoryNames[key] || key).join(" and ");
    return { entries: scored.slice(0, 6).map(entry => entry.item), reason };
  }
  function arcadeOfflineInstalled() {
    if (!O) return [];
    const out = [];
    for (const entry of Object.values(OFFLINE.games || {})) {
      const game = O.gameById(entry?.id);
      if (!game) continue;
      const item = itemsById.get(game.id) || arcadeItemForTitle(game.title);
      out.push({ game, item, title: item?.title || game.title || game.id });
    }
    return out.sort((a, b) => a.title.localeCompare(b.title));
  }

  function arcadeProfileHero() {
    const info = passportInfo();
    const completion = passportCompletion();
    const active = TP?.active?.() || { id: "default", name: profile.name, avatar: profile.avatar, color: profile.color };
    const profiles = TP?.list?.() || [{ ...active }];
    const point = TP?.recovery?.() || null;
    const recoveryPoint = store.get("plus:recovery", null);
    // Keep the notice across an automatic re-render (for example when the
    // offline registry finishes loading). Opening the dashboard clears it.
    const noticeText = arcadeNotice;
    const hero = el("section", { class: "tg-arcade-hero", "aria-labelledby": "tg-arcade-hero-name" });

    const nameInput = el("input", { type: "text", maxLength: 30, value: profile.name, "aria-label": "My Arcade profile name", autocomplete: "off" });
    const nameForm = el("form", { class: "tg-arcade-name-form", onsubmit: event => {
      event.preventDefault();
      profile.name = nameInput.value.trim().slice(0, 30) || defaultProfile.name;
      saveProfile();
      arcadeNotice = `Saved profile name as ${profile.name}.`;
      arcadeNoticeTone = "good";
      renderMyArcade();
    } }, nameInput, el("button", { type: "submit", class: "tg-small-primary", id: "tg-arcade-save-name" }, "Save name"));

    const avatarRow = el("div", { class: "tg-avatar-grid", role: "group", "aria-label": "Choose your avatar in My Arcade" });
    for (const emoji of AVATARS) {
      avatarRow.append(el("button", { type: "button", class: `tg-avatar-choice${profile.avatar === emoji ? " is-active" : ""}`, title: AVATAR_NAMES[emoji] || "Avatar", "aria-pressed": String(profile.avatar === emoji), "aria-label": `My Arcade avatar: ${AVATAR_NAMES[emoji] || "Game character"}`, onclick: () => { profile.avatar = emoji; saveProfile(); renderMyArcade(); }, html: avatarSvg(emoji) }));
    }
    const colorRow = el("div", { class: "tg-accent-row", role: "group", "aria-label": "Choose avatar color in My Arcade" });
    for (const color of AVATAR_COLORS) {
      colorRow.append(el("button", { type: "button", class: `tg-accent-swatch${profile.color === color ? " is-active" : ""}`, style: { background: color }, "aria-pressed": String(profile.color === color), "aria-label": `My Arcade avatar color ${color}`, onclick: () => { profile.color = color; saveProfile(); renderMyArcade(); } }));
    }
    const owned = P.itemsWithOwnership(info.level, stats.unlocked);
    const cosmeticRow = (kind, list, label) => el("div", { class: "tg-passport-choice-group" },
      el("p", { class: "tg-section-label" }, label),
      el("div", { class: "tg-passport-choices" }, list.map(item => el("button", {
        type: "button", class: `tg-passport-choice tg-passport-${kind}-choice${passportState.selected[kind] === item.id ? " is-active" : ""}${item.owned ? "" : " is-locked"}`,
        dataset: { kind, id: item.id }, disabled: !item.owned, "aria-pressed": String(passportState.selected[kind] === item.id), "aria-label": `My Arcade select ${kind}: ${item.name}`,
        title: item.owned ? item.note : item.unlockText,
        onclick: () => {
          const result = P.selectCosmetic(passportState, kind, item.id, stats.unlocked);
          if (!result.ok) { toast(result.reason, { icon: "🔒" }); return; }
          passportState = result.state;
          savePassport();
          ensurePassportSelection();
          renderMyArcade();
          if (dialogIsOpen("tg-hub-dialog")) renderHub();
          renderShelves();
        }
      },
        el("span", { class: `tg-passport-choice-preview tg-passport-preview-${kind}`, style: kind === "frame" ? { background: profile.color, color: "#0b1018" } : null, "aria-hidden": "true", html: kind === "frame" ? avatarSvg(profile.avatar) : kind === "title" ? glyphSvg("🏷️") : "" }),
        el("strong", {}, item.name),
        el("span", { class: "tg-passport-choice-state" }, item.owned ? (passportState.selected[kind] === item.id ? "Selected" : item.note) : [glyphSpan("🔒"), ` ${item.unlockText}`])))));
    const unlockedList = ACHIEVEMENTS.filter(achievement => stats.unlocked[achievement.id]);
    const showcasePicker = unlockedList.length
      ? el("div", { class: "tg-arcade-showcase-picker", role: "group", "aria-label": "Choose achievements for the showcase" },
        unlockedList.map(achievement => el("button", {
          type: "button", class: `tg-small-ghost${arcadeShowcase.includes(achievement.id) ? " is-active" : ""}`, "aria-pressed": String(arcadeShowcase.includes(achievement.id)),
          "aria-label": `Showcase: ${achievement.name}`,
          onclick: () => {
            const next = arcadeShowcase.includes(achievement.id) ? arcadeShowcase.filter(id => id !== achievement.id) : [...arcadeShowcase, achievement.id];
            if (next.length > 3) { toast("The achievement showcase holds up to 3 unlocked achievements.", { icon: "🏅" }); return; }
            arcadeShowcase = sanitizeArcadeShowcase(next);
            saveArcadeShowcase();
            renderMyArcade();
          }
        }, glyphSpan(achievement.icon), ` ${achievement.name}`)))
      : el("p", { class: "tg-muted-note" }, "Unlock achievements to choose up to 3 for your showcase.");
    const profileManageList = el("div", { class: "tg-arcade-profile-list" });
    for (const entry of profiles) {
      const isActive = entry.id === active.id;
      const armed = arcadeDeleteArmed === entry.id;
      profileManageList.append(el("div", { class: `tg-arcade-profile-row${isActive ? " is-active" : ""}` },
        el("span", { class: "tg-arcade-profile-row-copy" }, el("strong", {}, entry.name), el("span", {}, isActive ? "Active profile" : "Local profile")),
        el("div", { class: "tg-arcade-profile-row-actions" },
          el("button", { type: "button", class: "tg-small-ghost", disabled: isActive, "aria-label": `Switch to ${entry.name}`, onclick: () => switchArcadeProfile(entry.id) }, "Switch"),
          el("button", { type: "button", class: `tg-small-ghost tg-danger${armed ? " is-armed" : ""}`, disabled: profiles.length <= 1, "aria-label": `${armed ? "Confirm delete" : "Delete"} profile ${entry.name}`, onclick: () => deleteArcadeProfile(entry.id, entry.name) }, armed ? "Confirm delete" : "Delete"))));
    }
    const editor = arcadeEditOpen ? el("div", { class: "tg-arcade-editor", id: "tg-arcade-profile-editor" },
      el("div", { class: "tg-arcade-editor-grid" },
        el("div", { class: "tg-arcade-editor-block" }, el("h4", {}, "Name"), nameForm),
        el("div", { class: "tg-arcade-editor-block" }, el("h4", {}, "Avatar"), avatarRow),
        el("div", { class: "tg-arcade-editor-block" }, el("h4", {}, "Avatar color"), colorRow)),
      el("div", { class: "tg-arcade-editor-block" },
        el("h4", {}, "Cosmetic frame, title & look"),
        el("p", { class: "tg-muted-note" }, "Frames and titles unlock through Arcade Passport levels and achievements. Locked items stay locked."),
        cosmeticRow("frame", owned.frame, "Profile frames"),
        cosmeticRow("title", owned.title, "Player titles")),
      el("div", { class: "tg-arcade-editor-block" },
        el("h4", {}, "Achievement showcase"),
        el("p", { class: "tg-muted-note" }, `Choose up to 3 unlocked achievements (${arcadeShowcase.length}/3).`),
        showcasePicker,
        arcadeShowcase.length ? el("button", { type: "button", class: "tg-small-ghost", onclick: () => { arcadeShowcase = []; saveArcadeShowcase(); renderMyArcade(); } }, "Clear showcase") : null),
      el("div", { class: "tg-arcade-editor-block" },
        el("h4", {}, "Profiles on this device"),
        el("p", { class: "tg-muted-note" }, "Each profile keeps its own favorites, saves, stats, records, achievements and Passport. Deleting a profile removes its local data from this browser."),
        profileManageList)) : null;

    const showcaseNodes = arcadeShowcase.length
      ? arcadeShowcase.map(id => {
          const achievement = ACHIEVEMENTS.find(entry => entry.id === id);
          if (!achievement) return null;
          return el("article", { class: "tg-arcade-showcase-card", dataset: { showcase: achievement.id } },
            glyphSpan(achievement.icon, "tg-arcade-showcase-icon"),
            el("div", {}, el("strong", {}, achievement.name), el("span", {}, achievement.desc)));
        }).filter(Boolean)
      : [el("p", { class: "tg-arcade-showcase-empty" }, unlockedList.length ? "No featured achievements yet. Pick up to 3 in Edit profile." : "Your achievement showcase is empty. Unlock an achievement to feature it here.")];

    const newProfileForm = arcadeNewOpen ? el("form", { class: "tg-arcade-new-profile", id: "tg-arcade-new-profile-form", onsubmit: event => {
      event.preventDefault();
      const input = $("#tg-arcade-new-name");
      const name = input?.value.trim() || "";
      if (!name) {
        arcadeNotice = "Enter a name for the new profile.";
        arcadeNoticeTone = "bad";
        renderMyArcade();
        $("#tg-arcade-new-name")?.focus({ preventScroll: true });
        return;
      }
      if (!TP) { arcadeNotice = "Local profiles are not available on this page."; arcadeNoticeTone = "bad"; renderMyArcade(); return; }
      const result = TP.create({ name });
      if (!result.ok) { arcadeNotice = result.error || "The profile was not created."; arcadeNoticeTone = "bad"; renderMyArcade(); return; }
      TP.setFlash(`Created profile ${result.profile.name}. Each profile keeps its own library, saves and progress.`);
      arcadeReload();
    } },
      el("label", { class: "tg-field", for: "tg-arcade-new-name" }, el("span", {}, "New profile name"),
        el("input", { type: "text", id: "tg-arcade-new-name", maxLength: 30, placeholder: "For example: Player Two", autocomplete: "off", "aria-label": "New profile name" })),
      el("div", { class: "tg-arcade-form-actions" },
        el("button", { type: "submit", class: "tg-small-primary", id: "tg-arcade-create-profile" }, "Create & switch"),
        el("button", { type: "button", class: "tg-small-ghost", onclick: () => { arcadeNewOpen = false; renderMyArcade(); } }, "Cancel"))) : null;

    const importInput = el("input", { type: "file", id: "tg-arcade-import-file", class: "tg-file-input", accept: "application/json,.json", "aria-label": "Choose a profile export file" });
    importInput.addEventListener("change", async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      try {
        const maxBytes = TP?.MAX_IMPORT_FILE_BYTES || 32 * 1024 * 1024;
        if (file.size > maxBytes) throw new Error("That profile file is larger than 32 MB.");
        const parsed = JSON.parse(await file.text());
        const result = parsed?.kind === "turbogames-profiles" ? TP?.importArchive?.(parsed) : TP?.importProfile?.(parsed);
        if (!result?.ok) throw new Error(result?.error || "That file is not a TurboGames profile export.");
        const names = (result.imported || (result.profile ? [result.profile] : [])).map(entry => entry.name).join(", ");
        const skippedProfiles = result.skippedProfiles || 0;
        const skippedItems = result.skipped || 0;
        let message = `Imported ${names || "profile"} as a separate local profile. The current profile was not changed.`;
        if (skippedProfiles) message += ` ${skippedProfiles} profile${skippedProfiles === 1 ? " was" : "s were"} skipped: ${result.errors?.[0] || "invalid data"}`;
        if (skippedItems) message += ` ${skippedItems} oversized data item${skippedItems === 1 ? " was" : "s were"} left out.`;
        TP.setFlash(message.slice(0, 180));
        arcadeReload();
      } catch (error) {
        arcadeNotice = error?.message || "That profile file could not be imported.";
        arcadeNoticeTone = "bad";
        renderMyArcade();
      }
    });

    const select = el("select", { id: "tg-arcade-profile-select", "aria-label": "Active profile" },
      profiles.map(entry => el("option", { value: entry.id, selected: entry.id === active.id }, entry.id === active.id ? `${entry.name} · active` : entry.name)));
    select.addEventListener("change", () => switchArcadeProfile(select.value));

    hero.append(...[
      el("div", { class: "tg-arcade-hero-top" },
        el("div", { class: "tg-arcade-identity" },
          el("div", { class: "tg-arcade-avatar-ring" }, profileAvatar("tg-arcade-avatar")),
          el("div", { class: "tg-arcade-identity-copy" },
            el("p", { class: "eyebrow" }, "My Arcade · local profile"),
            el("h2", { id: "tg-arcade-hero-name" }, `${profile.name} · Level ${info.level}`),
            el("div", { class: "tg-arcade-title-row" }, titleChip(), el("span", { class: "tg-badge" }, `Level ${info.level}`), el("span", { class: "tg-badge" }, `${completion.percent}% complete`), el("span", { class: "tg-badge" }, `${unlockedList.length} / ${ACHIEVEMENTS.length} achievements`)),
            el("p", { class: "tg-muted-note" }, `${info.xp.toLocaleString()} XP · Every profile on this device is private and stored only in this browser.`))),
        el("div", { class: "tg-arcade-hero-actions" },
          el("button", { type: "button", class: "tg-small-primary", id: "tg-arcade-edit-toggle", "aria-expanded": String(arcadeEditOpen), onclick: () => { arcadeEditOpen = !arcadeEditOpen; if (arcadeEditOpen) arcadeNewOpen = false; renderMyArcade(); } }, arcadeEditOpen ? "Close editor" : "Edit profile"),
          el("button", { type: "button", class: "tg-small-ghost", id: "tg-arcade-customize-toggle", "aria-expanded": String(arcadeCustomize), onclick: () => { arcadeCustomize = !arcadeCustomize; renderMyArcade(); } }, arcadeCustomize ? "Close layout editor" : "Customize layout"))),
      el("div", { class: "tg-level-bar tg-arcade-level-bar", role: "progressbar", "aria-label": "Current level progress", "aria-valuemin": "0", "aria-valuemax": String(Math.max(1, info.need)), "aria-valuenow": String(info.current) },
        el("span", { style: { width: `${Math.round(info.progress * 100)}%` } })),
      el("p", { class: "tg-level-meta tg-arcade-level-meta" }, info.maxed ? `${info.xp.toLocaleString()} XP · Top level reached · ${completion.percent}% achievements complete` : `${info.current} / ${info.need} XP to level ${info.level + 1} · ${info.xp.toLocaleString()} XP total · ${completion.percent}% achievements complete`),
      el("div", { class: "tg-arcade-switch-row" },
        el("label", { class: "tg-arcade-switch-label", for: "tg-arcade-profile-select" }, "Active profile"),
        select,
        el("button", { type: "button", class: "tg-small-ghost", id: "tg-arcade-new-toggle", "aria-expanded": String(arcadeNewOpen), onclick: () => { arcadeNewOpen = !arcadeNewOpen; if (arcadeNewOpen) arcadeEditOpen = false; renderMyArcade(); } }, "New profile"),
        el("button", { type: "button", class: "tg-small-ghost", id: "tg-arcade-export-profile", onclick: () => exportArcadeProfile(false) }, "Export profile"),
        el("button", { type: "button", class: "tg-small-ghost", id: "tg-arcade-export-all", onclick: () => exportArcadeProfile(true) }, "Export all profiles"),
        el("button", { type: "button", class: "tg-small-ghost", id: "tg-arcade-import-button", onclick: () => importInput.click() }, "Import profile"),
        importInput),
      newProfileForm,
      el("div", { class: "tg-arcade-showcase" },
        el("div", { class: "tg-arcade-showcase-head" }, el("h3", {}, "Achievement showcase"), el("button", { type: "button", class: "tg-small-ghost", onclick: () => { arcadeEditOpen = true; renderMyArcade(); } }, "Edit showcase")),
        el("div", { class: "tg-arcade-showcase-grid" }, showcaseNodes)),
      noticeText ? el("p", { class: `tg-arcade-notice is-${arcadeNoticeTone}`, role: "status", "aria-live": "polite" }, noticeText) : null,
      point ? el("div", { class: "tg-arcade-recovery" },
        el("p", {}, `Recovery point: imported ${point.names.join(", ")}. Undo removes the imported profile and returns to the previous profile.`),
        el("button", { type: "button", class: "tg-small-ghost", id: "tg-arcade-undo-import", onclick: () => undoArcadeImport() }, "Undo last import")) : null,
      recoveryPoint ? el("div", { class: "tg-arcade-recovery" },
        el("p", {}, "A recovery point from before your last library backup import is saved for this profile."),
        el("button", { type: "button", class: "tg-small-ghost", id: "tg-arcade-open-backup", onclick: () => { $("#tg-arcade-dialog")?.close(); openBackup(); } }, "Open Backup & restore")) : null,
      editor].filter(Boolean));
    return hero;
  }
  function exportArcadeProfile(all = false) {
    if (!TP?.exportProfile || !TP?.exportAll) { toast("Local profiles are not available on this page.", { icon: "🛡️" }); return; }
    const payload = all ? TP.exportAll() : TP.exportProfile();
    if (!payload) { toast("The profile could not be exported.", { icon: "🛡️" }); return; }
    const slug = String(profile.name || "profile").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "profile";
    const filename = all ? `turbogames-profiles-${dayKey()}.json` : `turbogames-profile-${slug}-${dayKey()}.json`;
    const omitted = payload.omitted?.length || payload.profiles?.reduce((count, entry) => count + (entry?.omitted?.length || 0), 0) || 0;
    if (downloadTextFile(filename, JSON.stringify(payload, null, 2))) {
      const message = omitted
        ? `${all ? "Profiles exported" : "Profile exported"}, but ${omitted} oversized data item${omitted === 1 ? " was" : "s were"} left out. Keep the file private.`
        : `${all ? "All profiles exported" : "Profile exported"}. Keep the file private.`;
      toast(message, { icon: "🛡️" });
    } else toast("The browser blocked the download. Try a different browser.", { icon: "🛡️" });
  }
  function switchArcadeProfile(id) {
    if (!TP || !id || id === TP.activeId()) return;
    const result = TP.switchTo(id);
    if (!result.ok) { toast(result.error || "The profile was not switched.", { icon: "🛡️" }); return; }
    const next = TP.active();
    TP.setFlash(`Switched to ${next?.name || "profile"}. Favorites, saves and progress now belong to this profile.`);
    arcadeReload();
  }
  function deleteArcadeProfile(id, name) {
    if (!TP) return;
    if (arcadeDeleteArmed !== id) { arcadeDeleteArmed = id; renderMyArcade(); return; }
    const wasActive = id === TP.activeId();
    const result = TP.remove(id);
    if (!result.ok) { arcadeDeleteArmed = ""; toast(result.error || "The profile was not deleted.", { icon: "🛡️" }); renderMyArcade(); return; }
    arcadeDeleteArmed = "";
    if (wasActive) { TP.setFlash(`Deleted ${name}.`); arcadeReload(); return; }
    arcadeNotice = `Deleted ${name} and its local data.`;
    arcadeNoticeTone = "good";
    renderMyArcade();
  }
  function undoArcadeImport() {
    if (!TP?.undoImport) return;
    const result = TP.undoImport();
    if (!result.ok) { arcadeNotice = result.error || "There is no imported profile to undo."; arcadeNoticeTone = "bad"; renderMyArcade(); return; }
    TP.setFlash("Removed the imported profile and restored the previous profile.");
    arcadeReload();
  }
  function arcadeLayoutEditor() {
    const list = el("div", { class: "tg-section-editor tg-arcade-layout-list" });
    arcadeLayout.order.forEach((id, index) => {
      const meta = ARCADE_SECTIONS.find(section => section.id === id);
      if (!meta) return;
      const hidden = arcadeLayout.hidden.includes(id);
      const move = delta => {
        const next = [...arcadeLayout.order];
        const target = index + delta;
        if (target < 0 || target >= next.length) return;
        [next[index], next[target]] = [next[target], next[index]];
        arcadeLayout = { ...arcadeLayout, order: next };
        saveArcadeLayout();
        renderMyArcade();
      };
      list.append(el("div", { class: `tg-section-edit-row tg-arcade-layout-row${hidden ? " is-hidden" : ""}`, dataset: { layoutSection: id } },
        el("span", { class: "tg-section-edit-name" }, meta.label, hidden ? " · hidden" : ""),
        el("div", { class: "tg-section-edit-actions" },
          el("button", { type: "button", class: "tg-icon-ghost", disabled: index === 0, "aria-label": `Move ${meta.label} up`, title: "Move up", onclick: () => move(-1) }, "↑"),
          el("button", { type: "button", class: "tg-icon-ghost", disabled: index === arcadeLayout.order.length - 1, "aria-label": `Move ${meta.label} down`, title: "Move down", onclick: () => move(1) }, "↓"),
          el("button", { type: "button", class: "tg-small-ghost", "aria-pressed": String(!hidden), "aria-label": `${hidden ? "Show" : "Hide"} ${meta.label}`, dataset: { arcadeHide: id, sheetFocus: `arcade-hide-${id}` }, onclick: () => {
            const set = new Set(arcadeLayout.hidden);
            if (set.has(id)) set.delete(id); else set.add(id);
            arcadeLayout = { ...arcadeLayout, hidden: [...set] };
            saveArcadeLayout();
            renderMyArcade();
          } }, hidden ? "Show" : "Hide"))));
    });
    return el("section", { class: "tg-arcade-section tg-arcade-layout-editor", id: "tg-arcade-layout-editor", "aria-labelledby": "tg-arcade-layout-title" },
      el("div", { class: "tg-arcade-section-head" }, el("h3", { id: "tg-arcade-layout-title" }, glyphSpan("📊", "tg-arcade-section-icon"), "Customize dashboard")),
      el("p", { class: "tg-muted-note" }, "Move sections up or down, or hide the ones you do not use. This layout is saved for the active profile."),
      list,
      el("div", { class: "tg-arcade-form-actions" },
        el("button", { type: "button", class: "tg-small-ghost", id: "tg-arcade-show-all", onclick: () => { arcadeLayout = { ...arcadeLayout, hidden: [] }; saveArcadeLayout(); renderMyArcade(); } }, "Show all sections"),
        el("button", { type: "button", class: "tg-small-ghost", id: "tg-arcade-reset-layout", onclick: () => { arcadeLayout = defaultArcadeLayout(); saveArcadeLayout(); renderMyArcade(); } }, "Reset order")));
  }

  function arcadeSectionContent(id) {
    if (id === "continue") {
      const rows = arcadeSaveRows().slice(0, 4);
      const hasCorrupt = saveRows(loadSaveManager().meta, loadSaveManager()).some(row => row.corrupt);
      if (!rows.length) return arcadeEmpty(hasCorrupt ? "No readable saved game yet. Open Save Manager to inspect damaged saves." : "No saved game to continue yet. Play a game that saves progress, then it appears here.", "Open Save Manager", () => { $("#tg-arcade-dialog")?.close(); openSaveManager(); });
      return el("div", { class: "tg-arcade-list" }, rows.map(row => arcadeGameRow(row.item, `${row.keys} saved ${row.keys === 1 ? "entry" : "entries"} · ${formatSaveStamp(row.meta?.lastSaved || row.lastPlayed)}`, "Resume")),
        el("button", { type: "button", class: "tg-small-ghost tg-arcade-more", onclick: () => { $("#tg-arcade-dialog")?.close(); openSaveManager(); } }, "Open Save Manager"));
    }
    if (id === "recent") {
      const ids = arcadeRecentIds().slice(0, 8);
      if (!ids.length) return arcadeEmpty("No recently played games yet. Games you open appear here in order.");
      return el("div", { class: "tg-arcade-list" }, ids.map(gameId => {
        const item = itemsById.get(gameId);
        const game = stats.games[gameId];
        if (!item) return null;
        const meta = game?.plays ? `${game.plays} ${game.plays === 1 ? "session" : "sessions"} · ${formatDuration(game.ms || 0, true)}${game.last ? ` · ${new Date(game.last).toLocaleDateString()}` : ""}` : "Opened recently";
        return arcadeGameRow(item, meta);
      }).filter(Boolean));
    }
    if (id === "favorites") {
      const ids = readRawLibrary("favorites").slice(0, 6);
      if (!ids.length) return arcadeEmpty("No favorite games yet. Tap the heart on a game card to save it here.", "Browse games", () => { $("#tg-arcade-dialog")?.close(); document.querySelector("#catalog")?.scrollIntoView({ block: "start" }); });
      return el("div", { class: "tg-arcade-card-grid" }, ids.map(gameId => { const item = itemsById.get(gameId); return item ? arcadeGameCard(item, (genresById.get(gameId) || [])[0] ? genreNames.get((genresById.get(gameId) || [])[0]) || "" : categoryNames[item.category] || "Game") : null; }).filter(Boolean));
    }
    if (id === "collections") {
      if (!playlists.length) return arcadeEmpty("No personal collections yet. Group games into playlists for later.", "Open collections", () => { $("#tg-arcade-dialog")?.close(); openCollections(); });
      return el("div", { class: "tg-arcade-list" }, playlists.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 5).map(list =>
        el("button", { type: "button", class: "tg-arcade-collection-row", onclick: () => { $("#tg-arcade-dialog")?.close(); openCollections(list.id); } },
          el("span", { class: "tg-col-item-thumbs", "aria-hidden": "true" }, list.games.slice(0, 3).map(gameId => { const item = itemsById.get(gameId); return item ? coverImage(item, 36, false) : null; }).filter(Boolean)),
          el("span", { class: "tg-arcade-game-copy" }, el("strong", {}, list.name), el("span", {}, `${list.games.length} ${list.games.length === 1 ? "game" : "games"}`)),
          el("span", { class: "tg-arcade-open-label" }, "Open"))),
        el("button", { type: "button", class: "tg-small-ghost tg-arcade-more", onclick: () => { $("#tg-arcade-dialog")?.close(); openCollections(); } }, "Open collections"));
    }
    if (id === "progress") {
      const info = passportInfo();
      const completion = passportCompletion();
      return el("div", { class: "tg-arcade-progress" },
        el("div", { class: "tg-arcade-progress-cards" },
          el("div", { class: "tg-stat-card tg-stat-accent" }, el("span", { class: "tg-stat-label" }, "Current level"), el("strong", { id: "tg-arcade-level-value" }, `Level ${info.level}`), el("span", { class: "tg-stat-note" }, info.maxed ? "Top level reached" : `${info.need - info.current} XP to level ${info.level + 1}`)),
          el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Current XP"), el("strong", { id: "tg-arcade-xp-value" }, info.xp.toLocaleString()), el("span", { class: "tg-stat-note" }, `${info.current} / ${info.need} XP in this level`)),
          el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Achievement completion"), el("strong", { id: "tg-arcade-completion-value" }, `${completion.percent}%`), el("span", { class: "tg-stat-note" }, `${completion.unlockedCount} of ${completion.totalCount} unlocked`)),
          el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, "Unlocked title"), el("strong", {}, selectedTitle().name), el("span", { class: "tg-stat-note" }, `${P.itemsWithOwnership(info.level, stats.unlocked).title.filter(item => item.owned).length} titles available`))),
        el("div", { class: "tg-level-bar", role: "progressbar", "aria-label": "Passport level progress", "aria-valuemin": "0", "aria-valuemax": String(Math.max(1, info.need)), "aria-valuenow": String(info.current) }, el("span", { style: { width: `${Math.round(info.progress * 100)}%` } })),
        el("div", { class: "tg-arcade-form-actions" }, el("button", { type: "button", class: "tg-small-primary", onclick: () => { $("#tg-arcade-dialog")?.close(); openPassport(); } }, "Open Arcade Passport")));
    }
    if (id === "achievements") {
      const completion = passportCompletion();
      const recent = ACHIEVEMENTS.filter(achievement => stats.unlocked[achievement.id])
        .sort((a, b) => (stats.unlocked[b.id] || 0) - (stats.unlocked[a.id] || 0)).slice(0, 5);
      const head = el("div", { class: "tg-arcade-achievement-summary" },
        el("strong", {}, `${completion.percent}%`),
        el("span", {}, `${completion.unlockedCount} of ${completion.totalCount} achievements unlocked`));
      if (!recent.length) return el("div", { class: "tg-arcade-stack" }, head, arcadeEmpty("No achievements unlocked yet. Play a game to make real progress toward your first achievement.", "Open Arcade Passport", () => { $("#tg-arcade-dialog")?.close(); openPassport(); }));
      return el("div", { class: "tg-arcade-stack" }, head,
        el("div", { class: "tg-arcade-achievement-list" }, recent.map(achievement => el("div", { class: "tg-arcade-achievement-row", dataset: { achievement: achievement.id } },
          glyphSpan(achievement.icon, "tg-achievement-icon"),
          el("div", { class: "tg-arcade-game-copy" }, el("strong", {}, achievement.name), el("span", {}, `${achievement.desc} · +${achievement.xp} XP`)),
          el("span", { class: "tg-arcade-stamp" }, stats.unlocked[achievement.id] ? new Date(stats.unlocked[achievement.id]).toLocaleDateString() : "")))),
        el("button", { type: "button", class: "tg-small-ghost tg-arcade-more", onclick: () => { $("#tg-arcade-dialog")?.close(); openPassport(); } }, "Open Arcade Passport"));
    }
    if (id === "challenges") {
      recordChallengeCompletions();
      const daily = dailyChallenge();
      const weekly = weeklyChallenge();
      const card = (challenge, label) => {
        const percent = Math.min(100, Math.round((challenge.value / challenge.goal) * 100));
        return el("article", { class: `tg-challenge${challenge.done ? " is-done" : ""}`, dataset: { challenge: challenge.id } },
          glyphSpan(challenge.icon, "tg-challenge-icon"),
          el("div", { class: "tg-challenge-copy" },
            el("span", { class: "tg-challenge-label" }, label),
            el("strong", {}, challenge.title),
            el("span", {}, challenge.desc),
            el("div", { class: "tg-achievement-progress", role: "progressbar", "aria-label": `${label} challenge progress`, "aria-valuemin": "0", "aria-valuemax": String(challenge.goal), "aria-valuenow": String(challenge.value) }, el("span", { style: { width: `${percent}%` } })),
            el("span", { class: "tg-challenge-meta" }, challenge.done ? "Completed ✓" : `${challenge.value} / ${challenge.goal} ${challenge.unit}`)));
      };
      return el("div", { class: "tg-arcade-stack" },
        el("div", { class: "tg-challenge-grid" }, card(daily, "Daily challenge"), card(weekly, "Weekly challenge")),
        el("p", { class: "tg-muted-note" }, "Progress comes from real play activity on this profile. Daily challenges reset each day and weekly challenges reset each Monday."));
    }
    if (id === "highScores") {
      const scores = arcadeHighScores().slice(0, 7);
      if (!scores.length) return arcadeEmpty("No personal high scores recorded yet. Play a TurboGames original and set a score to see it here.");
      return el("div", { class: "tg-arcade-score-list" }, scores.map((entry, index) => el("div", { class: "tg-arcade-score-row", dataset: { highScore: entry.key } },
        el("span", { class: "tg-arcade-rank" }, `#${index + 1}`),
        entry.item ? coverImage(entry.item, 44, false) : el("span", { class: "tg-arcade-score-art", "aria-hidden": "true", html: svg("trophy") }),
        el("div", { class: "tg-arcade-game-copy" }, el("strong", {}, entry.title), el("span", {}, `${entry.label}${entry.at ? ` · ${new Date(entry.at).toLocaleDateString()}` : ""}${entry.offline ? " · offline" : ""}`)),
        el("strong", { class: "tg-arcade-score-value" }, entry.score.toLocaleString()))));
    }
    if (id === "mostPlayed") {
      const played = Object.entries(stats.games).filter(([gameId, game]) => itemsById.has(gameId) && game && (game.plays > 0 || game.ms > 0))
        .sort((a, b) => (b[1].ms || 0) - (a[1].ms || 0) || (b[1].plays || 0) - (a[1].plays || 0)).slice(0, 6);
      if (!played.length) return arcadeEmpty("No play sessions yet. Your most-played games appear after you play.");
      return el("div", { class: "tg-arcade-list" }, played.map(([gameId, game]) => { const item = itemsById.get(gameId); return item ? arcadeGameRow(item, `${formatDuration(game.ms || 0)} · ${game.plays} ${game.plays === 1 ? "session" : "sessions"}`) : null; }).filter(Boolean));
    }
    if (id === "categories") {
      const rows = arcadeGenreBreakdown().slice(0, 6);
      if (!rows.length) return arcadeEmpty("No favorite categories yet. Categories appear from the games you actually play.");
      const maxMs = Math.max(1, ...rows.map(row => row.ms));
      return el("div", { class: "tg-arcade-category-list" }, rows.map(row => el("div", { class: "tg-arcade-category-row", dataset: { category: row.name } },
        el("div", { class: "tg-arcade-category-head" }, el("strong", {}, row.name), el("span", {}, `${row.games} ${row.games === 1 ? "game" : "games"} · ${row.plays} ${row.plays === 1 ? "session" : "sessions"} · ${formatDuration(row.ms, true)}`)),
        el("div", { class: "tg-achievement-progress", role: "presentation" }, el("span", { style: { width: `${Math.round((row.ms / maxMs) * 100)}%` } })))));
    }
    if (id === "playtime") {
      const s = summary();
      const week = arcadeRecentDays(7);
      const month = arcadeRecentDays(30);
      const today = dayKey();
      const cards = [
        ["Total playtime", formatDuration(s.totalMs), s.totalMs ? "Counted while a game is open" : "Open a game to start tracking"],
        ["Sessions", s.plays.toLocaleString(), s.plays ? "Games opened with play time" : "No sessions yet"],
        ["Titles played", s.unique.toLocaleString(), "Different games played"],
        ["Day streak", `${s.streak} ${s.streak === 1 ? "day" : "days"}`, stats.streak.last ? `Last played ${stats.streak.last}` : "Play today to start a streak"],
        ["Today", formatDuration(stats.days[today] || 0), "Play time today"],
        ["Last 7 days", formatDuration(week.total), "This week"],
        ["Last 30 days", formatDuration(month.total), "This month"],
        ["Average session", s.plays && s.totalMs ? formatDuration(Math.round(s.totalMs / s.plays)) : "None yet", "Total playtime divided by sessions"]
      ];
      return el("div", { class: "tg-arcade-stat-grid" }, cards.map(([label, value, note]) => el("div", { class: "tg-stat-card" }, el("span", { class: "tg-stat-label" }, label), el("strong", {}, value), el("span", { class: "tg-stat-note" }, note))));
    }
    if (id === "activity") {
      const week = arcadeRecentDays(7);
      const month = arcadeRecentDays(30);
      return el("div", { class: "tg-arcade-activity" },
        el("div", { class: "tg-arcade-chart-block" },
          el("div", { class: "tg-arcade-chart-head" }, el("h4", {}, "Last 7 days"), el("span", { class: "tg-muted-note" }, formatDuration(week.total))),
          arcadeChart(week.days),
          el("div", { class: "tg-arcade-chart-labels" }, week.days.map(day => el("span", {}, day.label)))),
        el("div", { class: "tg-arcade-chart-block" },
          el("div", { class: "tg-arcade-chart-head" }, el("h4", {}, "Monthly activity · last 30 days"), el("span", { class: "tg-muted-note" }, formatDuration(month.total))),
          arcadeChart(month.days),
          el("p", { class: "tg-muted-note" }, week.total || month.total ? "Bars show real play time from daily activity records." : "No play time in this period yet. Bars fill as you play.")));
    }
    if (id === "completed") {
      const entries = arcadeCompletedEntries();
      if (!entries.length) return arcadeEmpty("No completed games yet. Finish a TurboGames original with a completion achievement to see it here.");
      return el("div", { class: "tg-arcade-list" }, entries.map(entry => el("div", { class: "tg-arcade-complete-row", dataset: { completed: entry.item.id } },
        coverImage(entry.item, 52, false),
        el("div", { class: "tg-arcade-game-copy" }, el("strong", {}, entry.item.title), el("span", {}, `${entry.achievements.map(achievement => achievement.name).join(" · ")}${entry.at ? ` · ${new Date(entry.at).toLocaleDateString()}` : ""}`)),
        el("button", { type: "button", class: "tg-small-primary tg-arcade-open", "aria-label": `Play ${entry.item.title}`, onclick: () => openArcadeGame(entry.item) }, "Play"))));
    }
    if (id === "unfinished") {
      const completedIds = new Set(arcadeCompletedEntries().map(entry => entry.item.id));
      const rows = arcadeSaveRows().filter(row => !completedIds.has(row.id)).slice(0, 6);
      if (!rows.length) return arcadeEmpty("No unfinished games with saved progress yet. Saved games that are not marked complete appear here.");
      return el("div", { class: "tg-arcade-list" }, rows.map(row => arcadeGameRow(row.item, `Saved progress available · ${formatSaveStamp(row.meta?.lastSaved || row.lastPlayed)}${stats.games[row.id]?.ms ? ` · ${formatDuration(stats.games[row.id].ms, true)} played` : ""}`, "Resume")));
    }
    if (id === "recommended") {
      const { entries, reason } = arcadeRecommendations();
      if (!entries.length) return arcadeEmpty("Play a game first. Recommendations use your real play history and favorite categories, so there is nothing to base them on yet.");
      return el("div", { class: "tg-arcade-stack" },
        el("p", { class: "tg-muted-note" }, `Based on the categories you play most${reason ? `: ${reason}` : ""}. Only unplayed games available on this site appear here.`),
        el("div", { class: "tg-arcade-card-grid" }, entries.map(item => {
          const genre = (genresById.get(item.id) || [])[0];
          return arcadeGameCard(item, `${genre ? genreNames.get(genre) || genre : categoryNames[item.category] || "Game"} · recommended`);
        })));
    }
    if (id === "offline") {
      if (O && OFFLINE.supported && !OFFLINE.loaded && !arcadeOfflineLoading) {
        arcadeOfflineLoading = true;
        offlineReadRegistry().then(() => { arcadeOfflineLoading = false; if (dialogIsOpen("tg-arcade-dialog")) renderMyArcade(); }).catch(() => { arcadeOfflineLoading = false; });
      }
      const installed = arcadeOfflineInstalled();
      const total = O?.GAMES?.length || 0;
      const head = el("p", { class: "tg-muted-note" }, O
        ? OFFLINE.supported
          ? `${installed.length} of ${total} first-party games installed for offline play. Downloads are shared on this device; offline records and progress stay with the active profile.`
          : "Offline downloads are not available in this browser. You can still play installed games online."
        : "Offline games are not available on this page.");
      if (!installed.length) return el("div", { class: "tg-arcade-stack" }, head,
        arcadeEmpty(total ? `No offline games installed yet. ${total} first-party games can be downloaded for offline play.` : "No offline games installed yet.", "Open Offline Games", () => { $("#tg-arcade-dialog")?.close(); openOfflineGames(); }));
      return el("div", { class: "tg-arcade-stack" }, head,
        el("div", { class: "tg-arcade-list" }, installed.slice(0, 6).map(entry => el("div", { class: "tg-arcade-game-row", dataset: { offlineGame: entry.game.id } },
          entry.item ? coverImage(entry.item, 52, false) : el("img", { src: offlineCoverPath(entry.game), alt: "", width: 52, height: 52, loading: "lazy" }),
          el("div", { class: "tg-arcade-game-copy" }, el("strong", {}, entry.title), el("span", {}, `Installed offline${entry.game.kind ? ` · ${O.kindLabel(entry.game.kind)}` : ""}`)),
          entry.item ? el("button", { type: "button", class: "tg-small-primary tg-arcade-open", "aria-label": `Play ${entry.title}`, onclick: () => openArcadeGame(entry.item) }, "Play") : el("span", { class: "tg-badge" }, "Offline")))),
        el("button", { type: "button", class: "tg-small-ghost tg-arcade-more", onclick: () => { $("#tg-arcade-dialog")?.close(); openOfflineGames(); } }, "Open Offline Games"));
    }
    if (id === "challengeLinks") {
      const urlInput = el("input", { type: "text", inputmode: "url", id: "tg-arcade-challenge-url", placeholder: "challenge.html?c=… or https://…", "aria-label": "Challenge link", autocomplete: "off", spellcheck: "false" });
      const labelInput = el("input", { type: "text", id: "tg-arcade-challenge-label", maxLength: 60, placeholder: "Link name (optional)", "aria-label": "Challenge link name", autocomplete: "off" });
      const status = el("p", { class: "tg-arcade-inline-status", role: "status", "aria-live": "polite" });
      const form = el("form", { class: "tg-arcade-link-form", onsubmit: event => {
        event.preventDefault();
        const url = normalizeChallengeUrl(urlInput.value);
        if (!url) { urlInput.setAttribute("aria-invalid", "true"); status.className = "tg-arcade-inline-status is-bad"; status.textContent = "Enter a valid http or https challenge link."; urlInput.focus({ preventScroll: true }); return; }
        const label = labelInput.value.trim().slice(0, 60) || "Challenge link";
        const existing = challengeLinks.find(entry => entry.url === url);
        if (existing) {
          existing.label = label;
          existing.savedAt = Date.now();
          challengeLinks = [existing, ...challengeLinks.filter(entry => entry !== existing)];
        } else {
          challengeLinks = [{ id: makeId("link"), url, label, savedAt: Date.now() }, ...challengeLinks].slice(0, 40);
        }
        saveChallengeLinks();
        toast("Challenge link saved for this profile.", { icon: "🔗" });
        renderMyArcade();
      } },
        el("label", { class: "tg-field", for: "tg-arcade-challenge-url" }, el("span", {}, "Challenge link"), urlInput),
        el("label", { class: "tg-field", for: "tg-arcade-challenge-label" }, el("span", {}, "Name"), labelInput),
        el("div", { class: "tg-arcade-form-actions" },
          el("button", { type: "submit", class: "tg-small-primary", id: "tg-arcade-save-link" }, "Save link"),
          el("a", { class: "tg-small-ghost", href: "challenge.html" }, "Open Challenge a Friend")),
        status);
      const list = challengeLinks.length
        ? el("div", { class: "tg-arcade-list" }, challengeLinks.slice(0, 8).map(entry => el("div", { class: "tg-arcade-link-row", dataset: { challengeLink: entry.id } },
            el("div", { class: "tg-arcade-game-copy" }, el("strong", {}, entry.label), el("span", { class: "tg-arcade-link-url" }, entry.url), el("span", {}, `Saved ${new Date(entry.savedAt).toLocaleDateString()}`)),
            el("div", { class: "tg-arcade-link-actions" },
              el("a", { class: "tg-small-primary", href: entry.url, target: "_blank", rel: "noopener noreferrer", "aria-label": `Open saved link ${entry.label}` }, "Open"),
              el("button", { type: "button", class: "tg-small-ghost", "aria-label": `Copy saved link ${entry.label}`, onclick: async () => {
                try { await navigator.clipboard.writeText(entry.url); toast("Challenge link copied.", { icon: "🔗" }); }
                catch { status.className = "tg-arcade-inline-status is-bad"; status.textContent = "Clipboard copying was blocked. Use Open to visit the link."; }
              } }, "Copy"),
              el("button", { type: "button", class: "tg-small-ghost tg-danger", "aria-label": `Remove saved link ${entry.label}`, onclick: () => {
                challengeLinks = challengeLinks.filter(item => item.id !== entry.id);
                saveChallengeLinks();
                renderMyArcade();
              } }, "Remove")))))
        : arcadeEmpty("No saved challenge links yet. Paste a Challenge a Friend link to keep it here for this profile.");
      return el("div", { class: "tg-arcade-stack" }, form, list);
    }
    if (id === "notes") {
      const entries = Object.entries(ratings).filter(([gameId]) => itemsById.has(gameId)).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
      if (!entries.length) return arcadeEmpty("No ratings or notes yet. Open a game guide and use the stars or note field to add one.", "Open ratings & notes", () => { $("#tg-arcade-dialog")?.close(); openNotes(); });
      return el("div", { class: "tg-arcade-list" }, entries.slice(0, 8).map(([gameId, entry]) => {
        const item = itemsById.get(gameId);
        if (!item) return null;
        return el("div", { class: "tg-arcade-note-row", dataset: { noteGame: gameId } },
          coverImage(item, 52, false),
          el("div", { class: "tg-arcade-game-copy" }, el("strong", {}, item.title), el("span", { class: "tg-arcade-stars", "aria-label": `${entry.stars} of 5 stars` }, `${"★".repeat(entry.stars)}${"☆".repeat(5 - entry.stars)}`), entry.note ? el("span", { class: "tg-arcade-note-text" }, entry.note) : el("span", {}, "No note")),
          el("button", { type: "button", class: "tg-small-ghost", "aria-label": `Edit note and rating for ${item.title}`, onclick: () => { $("#tg-arcade-dialog")?.close(); openGameInfo(item); } }, "Edit"));
      }).filter(Boolean));
    }
    return null;
  }
  function renderMyArcade() {
    const body = $("#tg-arcade-body");
    if (!body) return;
    const dialog = body.closest("dialog");
    const sheetView = captureSheetView(dialog);
    body.replaceChildren();
    body.append(arcadeProfileHero());
    if (arcadeCustomize) body.append(arcadeLayoutEditor());
    const hidden = new Set(arcadeLayout.hidden);
    let shown = 0;
    for (const id of arcadeLayout.order) {
      if (hidden.has(id)) continue;
      const meta = ARCADE_SECTIONS.find(section => section.id === id);
      if (!meta) continue;
      const content = arcadeSectionContent(id);
      if (!content) continue;
      shown += 1;
      body.append(el("section", { class: "tg-arcade-section", dataset: { arcadeSection: id }, "aria-labelledby": `tg-arcade-${id}-title` },
        el("div", { class: "tg-arcade-section-head" },
          el("h3", { id: `tg-arcade-${id}-title` }, glyphSpan(meta.icon, "tg-arcade-section-icon"), meta.label)),
        content));
    }
    if (!shown) {
      body.append(el("section", { class: "tg-arcade-section" },
        arcadeEmpty("All dashboard sections are hidden. Show or reset them in the layout editor.", "Show all sections", () => { arcadeLayout = { ...arcadeLayout, hidden: [] }; saveArcadeLayout(); renderMyArcade(); })));
    }
    restoreSheetView(dialog, sheetView);
  }
  function openMyArcade() {
    const dialog = ensureDialog("tg-arcade-dialog", "Personal dashboard", "My Arcade");
    const shell = dialog.querySelector(".tg-sheet-shell");
    shell?.classList.remove("tg-sheet-small");
    shell?.classList.add("tg-arcade-shell");
    if (!dialog.classList.contains("tg-arcade")) dialog.classList.add("tg-arcade");
    arcadeNotice = TP?.takeFlash?.() || "";
    arcadeNoticeTone = "good";
    arcadeDeleteArmed = "";
    renderMyArcade();
    openSheet(dialog);
    if (O && OFFLINE.supported && !OFFLINE.loaded && !arcadeOfflineLoading) {
      arcadeOfflineLoading = true;
      offlineReadRegistry().then(() => { arcadeOfflineLoading = false; if (dialogIsOpen("tg-arcade-dialog")) renderMyArcade(); }).catch(() => { arcadeOfflineLoading = false; });
    }
  }
  window.TurboArcade = Object.freeze({
    open: openMyArcade,
    layout: () => ({ order: [...arcadeLayout.order], hidden: [...arcadeLayout.hidden] }),
    sections: () => ARCADE_SECTIONS.map(section => ({ ...section })),
    exportProfile: () => TP?.exportProfile?.() || null,
    exportAll: () => TP?.exportAll?.() || null,
    highScores: () => arcadeHighScores(),
    recommendations: () => arcadeRecommendations()
  });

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
    const passportLevel = passportInfo().level;
    body.append(el("button", { type: "button", class: "tg-hub-profile", onclick: () => { $("#tg-hub-dialog").close(); openStats(); } },
      profileAvatar("tg-profile-avatar-hub"),
      el("span", { class: "tg-hub-profile-copy" }, el("strong", {}, profile.name, titleChip()), el("span", {}, `Level ${passportLevel} · ${s.played || s.unique} titles played · ${formatDuration(s.totalMs, true)} playtime`)),
      el("span", { class: "tg-hub-arrow", html: svg("arrow") })));
    const cards = [
      { icon: "star", title: "My Arcade", note: `${profile.name} · Level ${passportLevel} · dashboard, profiles, personal bests & layout`, onClick: () => { $("#tg-hub-dialog").close(); openMyArcade(); } },
      { icon: "star", title: "Ratings, notes & reports", note: `${s.rated} rated · ${s.noted} notes · ${reports.length} saved reports`, onClick: () => openNotes() },
      { icon: "fullscreen", title: "Big Screen Mode", note: "Play with a controller on a TV or large screen", onClick: () => { $("#tg-hub-dialog").close(); window.TurboBigScreen?.open?.(); } },
      { icon: "performance", title: "Performance Center", note: `${PF.PRESETS[PERF.state.preset]?.name || "Custom"} · Overlay ${PERF.state.overlay ? "on" : "off"} · Presets, benchmark & supported game limits`, onClick: () => { $("#tg-hub-dialog").close(); openPerformance(); } },
      { icon: "sliders", title: "Controller setup", note: "Remap buttons, vibration and test a connected controller", onClick: () => { $("#tg-hub-dialog").close(); window.TurboBigScreen?.openControllerSettings?.(); } },
      { icon: "health", title: "Game Health", note: "Browser-checked status, known issues & troubleshooting", onClick: () => { $("#tg-hub-dialog").close(); location.href = "health.html"; } },
      { icon: "party", title: "Party Cup", note: "2–8 players · one device · pass and play", onClick: () => { $("#tg-hub-dialog").close(); location.href = "party.html"; } },
      { icon: "challenge", title: "Challenge a Friend", note: "Score to beat · same seed · share a link", onClick: () => { $("#tg-hub-dialog").close(); location.href = "challenge.html"; } },
      { icon: "workshop", title: "Workshop", note: "Build Sokoban levels · playtest · share", onClick: () => { $("#tg-hub-dialog").close(); location.href = "workshop.html"; } },
      { icon: "folder", title: "Collections", note: playlists.length ? `${playlists.length} playlist${playlists.length === 1 ? "" : "s"} · ${s.playlistGames} ${s.playlistGames === 1 ? "game" : "games"}` : "Build custom playlists", onClick: () => openCollections() },
      { icon: "dice", title: "Surprise me", note: "Spin up a random game", onClick: () => openRandom("any") },
      { icon: "passport", title: "Arcade Passport", note: `Level ${passportLevel} · ${P.xpOf(passportState).toLocaleString()} XP · ${passportCompletion().percent}% complete`, onClick: () => { $("#tg-hub-dialog").close(); openPassport(); } },
      { icon: "trophy", title: "Stats & achievements", note: `${unlocked} / ${ACHIEVEMENTS.length} unlocked · ${formatDuration(s.totalMs, true)} played`, onClick: openStats },
      { icon: "palette", title: "Themes & homepage", note: `${theme.name}${prefs.accent ? " + custom accent" : ""} · ${prefs.homeLayout === "library" ? "Library first" : prefs.lowPower ? "Low-power mode" : prefs.density === "compact" ? "Compact grid" : "Comfortable grid"}`, onClick: openThemes },
      { icon: "shield", title: "Proxies", note: prefs.proxy ? "Routing on · fallback ready" : "Safe gateway for game files", onClick: openProxies },
      { icon: "users", title: "Play with friends", note: `${multiplayerPool().length} online and local multiplayer titles`, onClick: () => { $("#tg-hub-dialog").close(); multiFilter = "all"; T.showGenre("multiplayer"); } },
      { icon: "download", title: "Offline Games", note: offlineHubNote(), onClick: () => { $("#tg-hub-dialog").close(); openOfflineGames(); } },
      { icon: "archive", title: "Save Manager", note: saveManagerHubNote(), onClick: () => { $("#tg-hub-dialog").close(); openSaveManager(); } },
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
      [["/"], "Focus search"], [["Ctrl", "K"], "Open search suggestions"], [["R"], "Random game"], [["C"], "Collections"], [["S"], "Stats and achievements"], [["T"], "Themes and layout"], [["P"], "Proxies"], [["H"], "Turbo Hub"], [["M"], "My Arcade"], [["F"], "Focus mode while a game is open"], [["G"], "Game guide, rating and notes while a game is open"], [["Enter"], "Play the selected game or apply a search"], [["Esc"], "Close the player or an open panel"]
    ]) {
      const keysBox = el("span", { class: "tg-shortcut-keys" });
      keys.forEach((key, index) => { if (index) keysBox.append(" + "); keysBox.append(el("kbd", {}, key)); });
      list.append(el("div", { class: "tg-shortcut-row" }, keysBox, el("span", {}, text)));
    }
    body.append(list, el("p", { class: "tg-muted-note" }, "Shortcuts pause while a game or a dialog is open."));
    openSheet(dialog);
  }
  function readRawLibrary(key) {
    try { const raw = JSON.parse(localStorage.getItem(profileKey(key)) || "[]"); return Array.isArray(raw) ? raw.filter(id => typeof id === "string" && itemsById.has(id)) : []; }
    catch { return []; }
  }
  function openBackup() {
    const dialog = ensureDialog("tg-backup-dialog", "Your data", "Backup & restore");
    const body = $("#tg-backup-dialog-body");
    body.replaceChildren();
    const status = el("p", { class: "tg-backup-status", role: "status", "aria-live": "polite" }, "");
    const exportButton = el("button", { type: "button", class: "primary-action tg-compact-action", onclick: () => {
      const payload = backupPayload();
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
        el("p", {}, "Export your saved games, recent history, collections, stats, Arcade Passport progress and look as one JSON file. Import it on another device or browser. Nothing is uploaded."),
        el("div", { class: "tg-backup-actions" }, exportButton)),
      el("section", { class: "tg-backup-section" },
        el("h3", {}, "Restore from a backup"),
        el("p", {}, "Importing merges saved games, collections, ratings, notes, achievements and Passport XP and rewards. Existing items stay and no reward is counted twice. Older backups without Passport data keep your current Passport."),
        el("label", { class: "tg-field", for: "tg-import-file" }, el("span", {}, "Backup file"), fileInput),
        el("div", { class: "tg-backup-actions" }, importButton)),
      store.get("plus:recovery", null) ? el("section", { class: "tg-backup-section" },
        el("h3", {}, "Recovery point"),
        el("p", {}, "A copy of your local data from before the last import is kept here."),
        el("div", { class: "tg-backup-actions" }, el("button", { type: "button", class: "secondary-action tg-compact-action", onclick: () => restoreRecovery(status) }, "Restore previous data"))) : null,
      status);
    openSheet(dialog);
  }
  function backupPayload() {
    const manager = loadSaveManager();
    return {
      app: "TurboGames", version: S.BACKUP_VERSION, exportedAt: new Date().toISOString(),
      favorites: readRawLibrary("favorites"), recent: readRawLibrary("recent"),
      playlists, stats, ratings, profile, reports: reports.slice(0, 50), passport: passportState,
      saves: S.buildLibrarySaves({ entries: saveEntriesRaw(), meta: manager.meta, slots: manager.slots, checkpoints: manager.checkpoints, describe: id => saveGameInfo(id) }),
      arcade: { layout: arcadeLayout, showcase: arcadeShowcase, challengeLinks },
      performance: PF.clone(PERF.state),
      look: {
        theme: prefs.theme, density: prefs.density, motion: prefs.motion, glow: prefs.glow,
        accent: prefs.accent, lowPower: prefs.lowPower, touch: prefs.touch, homeLayout: prefs.homeLayout,
        sound: prefs.sound, sections: prefs.sections, hiddenSections: prefs.hiddenSections
      }
    };
  }
  function restoreRecovery(status) {
    const snapshot = store.get("plus:recovery", null);
    if (!snapshot || snapshot.app !== "TurboGames") { status.className = "tg-backup-status is-bad"; status.textContent = "No previous recovery point is stored."; return; }
    let savesMessage = "";
    if (snapshot.saves) {
      const parsed = S.parseLibrarySaves(snapshot.saves);
      if (parsed.ok) {
        const target = {};
        const savedAtMap = {};
        for (const [id, item] of Object.entries(parsed.items)) {
          if (item.status === "ok") target[id] = JSON.stringify(item.data);
          else if (typeof item.raw === "string") target[id] = item.raw;
          else continue;
          if (Number.isFinite(item.savedAt) && item.savedAt > 0) savedAtMap[id] = item.savedAt;
        }
        const res = applySavesWithUndo(target, "Before restoring previous library data", { slots: parsed.slots, checkpoints: parsed.checkpoints }, savedAtMap);
        if (!res.ok) { status.className = "tg-backup-status is-bad"; status.textContent = res.error; return; }
        savesMessage = " Game saves also restored.";
      }
    }
    const favorites = new Set(readRawLibrary("favorites"));
    for (const id of Array.isArray(snapshot.favorites) ? snapshot.favorites.filter(id => itemsById.has(id)) : []) favorites.add(id);
    if (Array.isArray(snapshot.favorites)) {
      for (const id of [...favorites]) if (!snapshot.favorites.includes(id)) favorites.delete(id);
      store.set("favorites", [...favorites]);
      T.favorites?.clear?.(); favorites.forEach(id => T.favorites?.add?.(id));
    }
    if (Array.isArray(snapshot.recent)) store.set("recent", snapshot.recent.filter(id => itemsById.has(id)).slice(0, 24));
    if (Array.isArray(snapshot.playlists)) {
      playlists = snapshot.playlists.filter(entry => entry && typeof entry.name === "string").map(entry => ({
        id: typeof entry.id === "string" && /^[a-z0-9-]{3,60}$/i.test(entry.id) ? entry.id : makeId(),
        name: entry.name.trim().slice(0, 40) || "Recovered collection",
        games: Array.isArray(entry.games) ? [...new Set(entry.games.filter(id => typeof id === "string" && itemsById.has(id)))].slice(0, 300) : [],
        createdAt: Number(entry.createdAt) || Date.now(), updatedAt: Number(entry.updatedAt) || Date.now()
      })).slice(0, 40);
      store.set("plus:playlists", playlists);
    }
    if (snapshot.stats && typeof snapshot.stats === "object") { store.set("plus:stats", snapshot.stats); stats = loadStats(); }
    if (snapshot.passport && typeof snapshot.passport === "object") { store.set("plus:passport", P.normalizeState(snapshot.passport)); passportState = P.normalizeState(store.get("plus:passport", null)); }
    if (snapshot.ratings && typeof snapshot.ratings === "object") { store.set("plus:ratings", snapshot.ratings); ratings = loadRatings(); }
    if (snapshot.profile && typeof snapshot.profile === "object") { store.set("plus:profile", snapshot.profile); profile = loadProfile(); TP?.syncActive?.(profile); }
    if (Array.isArray(snapshot.reports)) { store.set("plus:reports", snapshot.reports); reports = loadReports(); }
    if (snapshot.arcade && typeof snapshot.arcade === "object") {
      if (snapshot.arcade.layout) { arcadeLayout = sanitizeArcadeLayout(snapshot.arcade.layout); store.set("plus:arcade:layout", arcadeLayout); }
      if (Array.isArray(snapshot.arcade.showcase)) { arcadeShowcase = sanitizeArcadeShowcase(snapshot.arcade.showcase); store.set("plus:arcade:showcase", arcadeShowcase); }
      if (Array.isArray(snapshot.arcade.challengeLinks)) { challengeLinks = sanitizeChallengeLinks(snapshot.arcade.challengeLinks); store.set("plus:challengeLinks", challengeLinks); }
    }
    if (snapshot.look && typeof snapshot.look === "object") {
      const look = snapshot.look;
      if (THEMES.some(theme => theme.id === look.theme)) prefs.theme = look.theme;
      if (["comfortable", "compact"].includes(look.density)) prefs.density = look.density;
      if (["on", "off"].includes(look.motion)) prefs.motion = look.motion;
      if (["on", "off"].includes(look.glow)) prefs.glow = look.glow;
      prefs.accent = typeof look.accent === "string" && /^#[0-9a-f]{6}$/i.test(look.accent) ? look.accent.toLowerCase() : "";
      prefs.lowPower = look.lowPower === true;
      if (["auto", "on", "off"].includes(look.touch)) prefs.touch = look.touch;
      if (["on", "off"].includes(look.sound)) prefs.sound = look.sound;
      if (Array.isArray(look.sections)) { const valid = [...new Set(look.sections.filter(key => HOME_KEYS.includes(key)))]; for (const key of HOME_KEYS) if (!valid.includes(key)) valid.push(key); prefs.sections = valid; }
      if (Array.isArray(look.hiddenSections)) prefs.hiddenSections = [...new Set(look.hiddenSections.filter(key => HOME_KEYS.includes(key)))];
      savePrefs(); applyTheme(true);
    }
    if (snapshot.performance && typeof snapshot.performance === "object") {
      PERF.state = PF.normalize(snapshot.performance);
      applyPerformance({ animate: true });
    }
    ensurePassportSelection();
    T.refreshRemoteState?.();
    T.render();
    updatePlusBadges();
    renderShelves();
    checkAchievements(true);
    checkAchievements();
    status.className = "tg-backup-status is-good";
    status.textContent = `Previous data restored from the recovery point saved before your import.${savesMessage}`;
  }
  function applySavesSection(data, mode, parsed) {
    const currentEntries = saveEntriesRaw();
    const preview = S.previewLibrarySaves(currentEntries, parsed, mode === "replace" ? "replace" : "keep");
    const manager = loadSaveManager();
    const mergedSlots = S.mergeSlots(manager.slots, parsed.slots);
    const mergedCheckpoints = S.mergeCheckpoints(manager.checkpoints, parsed.checkpoints);
    if (!preview.plan.length && !mergedSlots.added && !mergedCheckpoints.added) {
      const point = addRecoveryPoint("Before importing library backup");
      if (!point.ok) return { ok: false, error: point.error };
      return { ok: true, changed: 0 };
    }
    const prevRaw = new Map(currentEntries.map(entry => [entry.id, entry.raw]));
    const beforeMeta = S.normalizeMeta(store.get(SM_STORE.meta, null));
    const target = {};
    for (const entry of currentEntries) if (S.parseSaveRecord(entry.raw).status !== "empty") target[entry.id] = entry.raw;
    const savedAtMap = {};
    for (const item of preview.plan) {
      target[item.id] = JSON.stringify(item.data);
      const metaAt = parsed.items[item.id]?.savedAt || parsed.meta.games[item.id]?.lastSaved;
      if (Number.isFinite(metaAt) && metaAt > 0) savedAtMap[item.id] = metaAt;
    }
    const res = applySavesWithUndo(target, "Before importing library backup", { slots: mergedSlots.slots, checkpoints: mergedCheckpoints.checkpoints }, savedAtMap);
    if (!res.ok) return { ok: false, error: res.error };
    const meta = S.normalizeMeta(store.get(SM_STORE.meta, null));
    for (const [id, entry] of Object.entries(meta.games)) {
      if (Object.prototype.hasOwnProperty.call(savedAtMap, id)) entry.lastSaved = savedAtMap[id];
      else if (beforeMeta.games[id] && target[id] === prevRaw.get(id)) meta.games[id] = beforeMeta.games[id];
    }
    store.set(SM_STORE.meta, meta);
    return { ok: true, changed: preview.plan.length + mergedSlots.added + mergedCheckpoints.added };
  }
  function applyBackupData(data, { savesMode = "merge" } = {}) {
    let changes = 0;
    if (data.saves !== undefined && data.saves !== null) {
      const parsedSaves = S.parseLibrarySaves(data.saves);
      if (parsedSaves.ok) {
        const savesRes = applySavesSection(data, savesMode, parsedSaves);
        if (!savesRes.ok) return savesRes;
        changes += savesRes.changed;
      }
    }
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
    if (data.ratings && typeof data.ratings === "object") {
      for (const [id, entry] of Object.entries(data.ratings).slice(0, 500)) {
        if (!itemsById.has(id) || !entry || typeof entry !== "object") continue;
        const stars = clampInt(entry.stars, 0, 5);
        const note = typeof entry.note === "string" ? entry.note.trim().slice(0, 600) : "";
        if (!stars && !note) continue;
        const current = ratings[id];
        if (!current || (clampInt(entry.updatedAt, 0, 9e15) || 0) >= (current.updatedAt || 0)) {
          ratings[id] = { stars, note, updatedAt: clampInt(entry.updatedAt, 0, 9e15) || Date.now() };
          changes += 1;
        }
      }
    }
    if (data.profile && typeof data.profile === "object") {
      if (typeof data.profile.name === "string" && data.profile.name.trim()) profile.name = data.profile.name.trim().slice(0, 30);
      if (typeof data.profile.avatar === "string" && AVATARS.includes(data.profile.avatar)) profile.avatar = data.profile.avatar;
      if (typeof data.profile.color === "string" && /^#[0-9a-f]{6}$/i.test(data.profile.color)) profile.color = data.profile.color.toLowerCase();
    }
    if (data.arcade && typeof data.arcade === "object") {
      if (data.arcade.layout) {
        const nextLayout = sanitizeArcadeLayout(data.arcade.layout);
        arcadeLayout = nextLayout;
        changes += 1;
      }
      if (Array.isArray(data.arcade.showcase)) {
        const validIds = new Set(ACHIEVEMENTS.map(achievement => achievement.id));
        arcadeShowcase = [...new Set(data.arcade.showcase.filter(id => validIds.has(id)))].slice(0, 3);
        changes += 1;
      }
      if (Array.isArray(data.arcade.challengeLinks)) {
        const incomingLinks = sanitizeChallengeLinks(data.arcade.challengeLinks);
        const known = new Set(challengeLinks.map(entry => entry.url));
        let addedLinks = 0;
        for (const entry of incomingLinks) if (!known.has(entry.url)) { challengeLinks.push(entry); known.add(entry.url); addedLinks += 1; }
        challengeLinks = challengeLinks.slice(0, 40);
        if (addedLinks) changes += addedLinks;
      }
    }
    if (Array.isArray(data.reports)) {
      const existing = new Set(reports.map(report => report.id));
      for (const entry of data.reports.slice(0, 50)) {
        if (!entry || typeof entry !== "object" || !itemsById.has(entry.gameId)) continue;
        const id = typeof entry.id === "string" ? entry.id.slice(0, 60) : makeId("r");
        if (existing.has(id)) continue;
        reports.push({ id, gameId: entry.gameId, type: typeof entry.type === "string" ? entry.type.slice(0, 40) : "Other", details: typeof entry.details === "string" ? entry.details.slice(0, 1200) : "", at: clampInt(entry.at, 0, 9e15) || Date.now(), status: entry.status === "copied" ? "copied" : "saved" });
      }
      reports = reports.slice(0, 50);
    }
    if (data.stats && typeof data.stats === "object") {
      for (const [id, game] of Object.entries(data.stats.games || {}).slice(0, 5000)) {
        if (!itemsById.has(id) || !game || typeof game !== "object") continue;
        const target = stats.games[id] || (stats.games[id] = { plays: 0, ms: 0, last: 0, first: 0 });
        const plays = clampInt(game.plays, 0, 1000000);
        const ms = clampInt(game.ms, 0, 1000 * 60 * 60 * 10000);
        const first = clampInt(game.first, 0, 9e15);
        const last = clampInt(game.last, 0, 9e15);
        let improved = false;
        if (plays > target.plays) { target.plays = plays; improved = true; }
        if (ms > target.ms) { target.ms = ms; improved = true; }
        if (first && (!target.first || first < target.first)) { target.first = first; improved = true; }
        if (last > target.last) { target.last = last; improved = true; }
        if (improved) changes += 1;
      }
      for (const [day, ms] of Object.entries(data.stats.days || {}).slice(-400)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(day)) stats.days[day] = Math.max(stats.days[day] || 0, clampInt(ms, 0, 86400000));
      }
      for (const [id, at] of Object.entries(data.stats.unlocked || {})) {
        if (ACHIEVEMENTS.some(achievement => achievement.id === id) && !stats.unlocked[id]) { stats.unlocked[id] = clampInt(at, 0, 9e15) || Date.now(); changes += 1; }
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
      if (data.stats.activity && typeof data.stats.activity === "object") {
        stats.activity ||= {};
        for (const [day, entry] of Object.entries(data.stats.activity).slice(-90)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !entry || typeof entry !== "object") continue;
          const ids = Array.isArray(entry.ids) ? [...new Set(entry.ids.filter(id => typeof id === "string" && itemsById.has(id)))].slice(0, 80) : [];
          const plays = clampInt(entry.plays, 0, 100000);
          const current = stats.activity[day];
          if (!current || plays > current.plays) stats.activity[day] = { plays, ids: [...new Set([...(current?.ids || []), ...ids])].slice(0, 80) };
        }
      }
      if (data.stats.challenges && typeof data.stats.challenges === "object") {
        stats.challenges ||= { daily: [], weekly: [] };
        for (const kind of ["daily", "weekly"]) {
          if (Array.isArray(data.stats.challenges[kind])) stats.challenges[kind] = [...new Set([...stats.challenges[kind], ...data.stats.challenges[kind].filter(key => typeof key === "string" && /^[0-9a-z:_-]{4,40}$/.test(key))])].slice(-120);
        }
      }
    }
    // Arcade Passport: merge XP claims, rewards and firsts without counting anything twice.
    // Older backups (version 1 and 2) have no Passport field, so current progress stays.
    if (data.passport && typeof data.passport === "object" && !Array.isArray(data.passport)) {
      const incoming = P.normalizeState(data.passport);
      const beforeXp = P.xpOf(passportState);
      const beforeClaims = Object.keys(passportState.claims).length;
      const mergedPassport = P.mergeStates(passportState, incoming);
      passportState = mergedPassport;
      if (Object.keys(passportState.claims).length !== beforeClaims || P.xpOf(passportState) !== beforeXp) changes += 1;
      savePassport();
    }
    if (data.look && typeof data.look === "object") {
      if (THEMES.some(theme => theme.id === data.look.theme)) prefs.theme = data.look.theme;
      if (["comfortable", "compact"].includes(data.look.density)) prefs.density = data.look.density;
      if (["on", "off"].includes(data.look.motion)) prefs.motion = data.look.motion;
      if (["on", "off"].includes(data.look.glow)) prefs.glow = data.look.glow;
      if (typeof data.look.accent === "string" && /^#[0-9a-f]{6}$/i.test(data.look.accent)) prefs.accent = data.look.accent.toLowerCase();
      if (typeof data.look.accent === "string" && data.look.accent === "") prefs.accent = "";
      if (typeof data.look.lowPower === "boolean") prefs.lowPower = data.look.lowPower;
      if (["auto", "on", "off"].includes(data.look.touch)) prefs.touch = data.look.touch;
      if (["on", "off"].includes(data.look.sound)) prefs.sound = data.look.sound;
      if (["discover", "library"].includes(data.look.homeLayout)) prefs.homeLayout = data.look.homeLayout;
      if (Array.isArray(data.look.sections)) { const valid = [...new Set(data.look.sections.filter(key => HOME_KEYS.includes(key)))]; for (const key of HOME_KEYS) if (!valid.includes(key)) valid.push(key); prefs.sections = valid; }
      if (Array.isArray(data.look.hiddenSections)) prefs.hiddenSections = [...new Set(data.look.hiddenSections.filter(key => HOME_KEYS.includes(key)))];
      savePrefs(); applyTheme(true);
    }
    if (data.performance && typeof data.performance === "object") {
      PERF.state = PF.normalize(data.performance);
      applyPerformance({ animate: true });
    }
    savePlaylists();
    saveStats();
    savePassport();
    saveRatings();
    saveProfile();
    saveReports();
    if (data.arcade && typeof data.arcade === "object") {
      arcadeShowcase = sanitizeArcadeShowcase(arcadeShowcase);
      store.set("plus:arcade:layout", arcadeLayout);
      store.set("plus:arcade:showcase", arcadeShowcase);
      store.set("plus:challengeLinks", challengeLinks);
    }
    ensurePassportSelection();
    T.refreshRemoteState?.();
    T.render();
    renderShelves();
    checkAchievements();
    return { ok: true, changes };
  }
  async function importBackup(file, status) {
    if (file.size > S.MAX_BACKUP_BYTES) { status.className = "tg-backup-status is-bad"; status.textContent = "That file is too large to be a TurboGames backup (over 32 MB)."; return; }
    let data;
    try { data = JSON.parse(await file.text()); }
    catch { status.className = "tg-backup-status is-bad"; status.textContent = "That file is not valid JSON."; return; }
    if (!data || typeof data !== "object" || data.app !== "TurboGames") { status.className = "tg-backup-status is-bad"; status.textContent = "That file is not a TurboGames backup."; return; }
    const parsedSaves = data.saves !== undefined && data.saves !== null ? S.parseLibrarySaves(data.saves) : null;
    if (!(parsedSaves && parsedSaves.ok)) {
      const point = addRecoveryPoint("Before importing library backup");
      if (!point.ok) { status.className = "tg-backup-status is-bad"; status.textContent = point.error; return; }
    }
    // Keep a recovery point so a bad import can be undone without losing local data.
    const recovery = backupPayload();
    recovery.savedAt = new Date().toISOString();
    store.set("plus:recovery", recovery);
    const applied = applyBackupData(data, { savesMode: "merge" });
    if (!applied.ok) { status.className = "tg-backup-status is-bad"; status.textContent = applied.error; return; }
    const message = applied.changes ? `Backup imported. ${applied.changes} ${applied.changes === 1 ? "item" : "items"} added or updated.` : "Backup read. Your library already has everything in it.";
    // Rebuild the dialog so the recovery point from this import appears at once.
    openBackup();
    const freshStatus = $("#tg-backup-dialog .tg-backup-status");
    if (freshStatus) { freshStatus.className = "tg-backup-status is-good"; freshStatus.textContent = message; }
    syncSaveMeta();
    refreshSaveManagerUI();
  }

  // ---------------------------------------------------------------------------
  // Keyboard shortcuts and global events.
  // ---------------------------------------------------------------------------
  // Mobile navigation, swipe-to-close sheets and keyboard-safe viewport sizes.
  function initMobileUX() {
    const updateViewport = () => {
      const vv = window.visualViewport;
      const height = vv ? Math.round(vv.height) : window.innerHeight;
      const top = vv ? Math.round(vv.offsetTop) : 0;
      root.style.setProperty("--tg-vv-height", `${height}px`);
      root.style.setProperty("--tg-vv-top", `${top}px`);
      const keyboard = Boolean(vv && window.innerHeight - vv.height > 120 && vv.height < 600);
      document.body.classList.toggle("tg-keyboard-open", keyboard);
    };
    updateViewport();
    window.visualViewport?.addEventListener("resize", updateViewport, { passive: true });
    window.visualViewport?.addEventListener("scroll", updateViewport, { passive: true });
    window.addEventListener("resize", updateViewport, { passive: true });
    window.addEventListener("orientationchange", updateViewport, { passive: true });
    $$("dialog").forEach(enableSheetSwipe);
    document.addEventListener("keydown", event => {
      const overlay = document.getElementById("tg-levelup");
      if (overlay) {
        if (event.key === "Escape") { event.preventDefault(); closeLevelUp(); return; }
        if (event.key === "Tab") wrapFocus(overlay, event);
        return;
      }
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const openDialogs = [...document.querySelectorAll("dialog[open]")].filter(dialog => dialog.getClientRects().length > 0);
      if (!openDialogs.length) return;
      const active = document.activeElement;
      const dialog = openDialogs.find(item => item.contains(active)) || openDialogs[openDialogs.length - 1];
      wrapFocus(dialog, event);
    });

    const keepFieldVisible = target => {
      if (!target || !["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const scroller = target.closest(".tg-sheet-body, .tg-nav-body, .mobile-filter-content, .tg-info-section, .tg-collections-layout");
      if (!scroller) return;
      const field = target.getBoundingClientRect();
      const box = scroller.getBoundingClientRect();
      if (field.bottom > box.bottom - 28 || field.top < box.top + 12) {
        try { target.scrollIntoView({ block: "center", inline: "nearest", behavior: prefs.motion === "off" ? "auto" : "smooth" }); } catch {}
      }
    };
    document.addEventListener("focusin", event => {
      const target = event.target;
      if (!target?.matches?.("input, textarea, select")) return;
      setTimeout(() => { if (document.activeElement === target) { updateViewport(); keepFieldVisible(target); } }, 260);
    });
  }
  function initMobileNav() {
    const navDialog = $("#tg-nav-sheet");
    const menuButton = $("#tg-mobile-menu");
    if (navDialog && menuButton) {
      const setExpanded = value => menuButton.setAttribute("aria-expanded", String(value));
      const closeNav = () => { if (navDialog.open) navDialog.close(); };
      const toggleNav = () => {
        if (navDialog.open) { closeNav(); return; }
        try { navDialog.showModal(); } catch { navDialog.setAttribute("open", ""); }
        enableSheetSwipe(navDialog);
        setExpanded(true);
      };
      menuButton.addEventListener("click", toggleNav);
      $("#tg-nav-close")?.addEventListener("click", closeNav);
      navDialog.addEventListener("close", () => setExpanded(false));
      navDialog.addEventListener("click", event => { if (event.target === navDialog) closeNav(); });
      // Close the menu before another dialog opens or a navigation action runs.
      navDialog.addEventListener("click", event => {
        const openButton = event.target.closest?.("[data-tg-open], [data-tg-controller]");
        if (openButton) {
          closeNav();
          if (openButton.hasAttribute("data-tg-controller")) setTimeout(() => window.TurboBigScreen?.openControllerSettings?.(), 40);
        }
      }, true);
      navDialog.addEventListener("click", event => {
        const action = event.target.closest?.("[data-tg-nav]")?.dataset.tgNav;
        if (!action) return;
        event.preventDefault();
        closeNav();
        const catalog = $("#catalog");
        if (action === "home") window.scrollTo({ top: 0, behavior: prefs.motion === "off" ? "auto" : "smooth" });
        else if (action === "browse") catalog?.scrollIntoView({ behavior: prefs.motion === "off" ? "auto" : "smooth", block: "start" });
        else if (action === "saved" || action === "recent") {
          $(action === "saved" ? "#header-saved" : "#header-recent")?.click();
          catalog?.scrollIntoView({ behavior: prefs.motion === "off" ? "auto" : "smooth", block: "start" });
        } else if (action === "search") {
          window.scrollTo({ top: 0, behavior: prefs.motion === "off" ? "auto" : "smooth" });
          setTimeout(() => searchInput?.focus({ preventScroll: false }), 40);
        } else if (action === "filters") {
          setTimeout(() => $("#open-mobile-filters")?.click(), 40);
        }
      });
    }
    const bottomNav = $("#tg-bottom-nav");
    bottomNav?.addEventListener("click", event => {
      const saved = event.target.closest?.("[data-tg-bottom='saved']");
      if (!saved) return;
      $("#header-saved")?.click();
      $("#catalog")?.scrollIntoView({ behavior: prefs.motion === "off" ? "auto" : "smooth", block: "start" });
    });
    // On phones and tablets the real Hub button joins the bottom bar, so it
    // keeps its ID, listener and 44px target. It returns to the top bar on wide screens.
    const headerHub = $("#tg-hub-button");
    const headerNav = headerHub?.parentElement;
    const hubSlot = bottomNav?.querySelector("[data-tg-open='hub']");
    const narrowNav = window.matchMedia("(max-width: 860px)");
    if (headerHub && headerNav && hubSlot && !$("#tg-hub-button")?.closest("#tg-bottom-nav")) {
      const placeHub = () => {
        if (narrowNav.matches) {
          if (headerHub.parentElement !== bottomNav) {
            hubSlot.replaceWith(headerHub);
            headerHub.classList.add("tg-bottom-hub");
          }
        } else if (headerHub.parentElement === bottomNav) {
          headerHub.replaceWith(hubSlot);
          headerNav.append(headerHub);
          headerHub.classList.remove("tg-bottom-hub");
        }
      };
      placeHub();
      if (typeof narrowNav.addEventListener === "function") narrowNav.addEventListener("change", placeHub);
      else narrowNav.addListener?.(placeHub);
    }
  }

  function openTarget(target) {
    if (target === "arcade") openMyArcade();
    else if (target === "collections") openCollections();
    else if (target === "stats") openStats();
    else if (target === "passport") openPassport();
    else if (target === "themes") openThemes();
    else if (target === "performance") openPerformance();
    else if (target === "proxies") openProxies();
    else if (target === "backup") openBackup();
    else if (target === "saves") openSaveManager();
    else if (target === "offline") openOfflineGames();
    else if (target === "shortcuts") openShortcuts();
    else if (target === "random") openRandom("any");
    else if (target === "hub") openHub();
    else if (target === "advanced") openAdvanced();
  }
  function wireEvents() {
    $$(".searchbox").forEach(box => box.addEventListener("click", event => {
      if (event.target.closest?.("button, input, a")) return;
      $("#search")?.focus({ preventScroll: true });
    }));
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
      const key = event.key.toLowerCase();
      if (T.isGameOpen()) {
        if (key === "escape" && document.body.classList.contains("tg-pseudo-fullscreen")) {
          event.preventDefault(); event.stopPropagation(); $("#fullscreen-button")?.click(); return;
        }
        if (key === "escape" && touchEditing) {
          event.preventDefault(); event.stopPropagation(); setTouchEditing(false); return;
        }
        if (key === "escape" && document.body.classList.contains("tg-focus-mode") && !document.querySelector("dialog.tg-sheet[open]")) {
          event.preventDefault(); setFocusMode(false); return;
        }
        if (key === "f") { event.preventDefault(); toggleFocusMode(); }
        else if (key === "g" && !document.querySelector("dialog.tg-sheet[open]")) { event.preventDefault(); const item = T.getActiveItem(); if (item) openGameInfo(item); }
        return;
      }
      if (document.querySelector("dialog.tg-sheet[open]")) return;
      const map = { r: "random", c: "collections", s: "stats", t: "themes", p: "proxies", h: "hub", m: "arcade", "?": "shortcuts" };
      if (map[key]) {
        event.preventDefault();
        openTarget(map[key]);
      }
    });
    wirePlayerExtras();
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
  initPerformance();
  initMobileUX();
  initMobileNav();
  wireEvents();
  wirePlayerExtras();
  wireSearch();
  initOffline();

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
    try { if (event.storageArea !== localStorage) return; }
    catch { return; }
    if (event.key === null || event.key === profileKey("plus:playlists")) {
      playlists = loadPlaylists();
      updatePlusBadges();
      renderShelves();
      if (dialogIsOpen("tg-collections-dialog")) renderCollections();
      if (dialogIsOpen("tg-collection-picker-dialog")) renderPicker();
      if (dialogIsOpen("tg-arcade-dialog")) renderMyArcade();
    }
    if (event.key === null || event.key === profileKey("plus:stats")) {
      stats = loadStats();
      refreshStatUI();
      renderShelves();
      if (dialogIsOpen("tg-arcade-dialog")) renderMyArcade();
    }
    if (event.key === null || event.key === profileKey("plus:passport")) {
      passportState = P.normalizeState(store.get("plus:passport", null));
      refreshPassportUI();
      renderShelves();
      if (dialogIsOpen("tg-arcade-dialog")) renderMyArcade();
    }
    if (event.key === null || event.key === profileKey("plus:ratings") || event.key === profileKey("plus:arcade:layout") || event.key === profileKey("plus:arcade:showcase") || event.key === profileKey("plus:challengeLinks")) {
      ratings = loadRatings();
      arcadeLayout = sanitizeArcadeLayout(store.get("plus:arcade:layout", null));
      arcadeShowcase = sanitizeArcadeShowcase(store.get("plus:arcade:showcase", []));
      challengeLinks = sanitizeChallengeLinks(store.get("plus:challengeLinks", []));
      if (dialogIsOpen("tg-arcade-dialog")) renderMyArcade();
    }
    if (event.key === null || event.key === deviceKey("theme")) {
      Object.assign(prefs, loadPrefs());
      applyTheme(false);
      if (dialogIsOpen("tg-theme-dialog")) renderTheme();
    }
    if (event.key === null || event.key === deviceKey("performance")) {
      const next = deviceStore.get(PERF_KEY, null);
      if (next && typeof next === "object") {
        PERF.state = PF.normalize(next);
        applyPerformance({ persist: false });
        if (dialogIsOpen("tg-performance-dialog")) renderPerformance();
      }
    }
  });

  // Any pointer, key, touch, wheel or game-frame focus marks the player as active.
  ["pointerdown", "keydown", "touchstart", "wheel"].forEach(type => window.addEventListener(type, noteInput, { capture: true, passive: true }));
  $("#game-frame")?.addEventListener("focus", noteInput);
  document.addEventListener("keydown", event => { if (event.key === "Escape" && document.getElementById("tg-levelup")) closeLevelUp(); });
  window.addEventListener("turbo:open", event => {
    if (event.detail?.item) { beginPlay(event.detail.item); hideSuggestions(); }
    // Back/Forward and rapid game switches can open the native player just
    // as a reward appears. Keep its focus trap out of the running game.
    if (activeLevelUp) {
      pendingLevelUp = activeLevelUp;
      closeLevelUp(false);
      // The player calls showModal immediately after dispatching turbo:open.
      queueMicrotask(showPendingLevelUp);
    }
    releaseAllTouchKeys();
    syncTouchControls();
    setTimeout(syncTouchControls, 90);
  });
  window.addEventListener("turbo:ready", event => {
    if (event.detail?.item) markSessionReady(event.detail.item);
    syncTouchControls();
  });
  window.addEventListener("turbo:close", () => {
    finishSession();
    setFocusMode(false);
    releaseAllTouchKeys();
    syncTouchControls();
    if (offlineGridPending) offlineRenderHome();
  });
  window.addEventListener("turbo:leave-focus", () => setFocusMode(false));
  window.addEventListener("turbo:focus-toggle", () => { if (T.isGameOpen()) toggleFocusMode(); });
  window.addEventListener("turbo:fail", event => { releaseAllTouchKeys(); cancelFailedLaunch(event.detail?.item); syncTouchControls(); });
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
    if (document.visibilityState === "hidden") addVisibleTime();
    else if (session) session.last = Date.now();
  });

  // Existing tabs can change Saved/Recent from another tab without a custom event.
  window.addEventListener("storage", event => {
    if (event.key === profileKey("favorites") || event.key === profileKey("recent") || event.key === null) {
      updatePlusBadges();
      scheduleShelves();
      if (dialogIsOpen("tg-arcade-dialog")) renderMyArcade();
    }
  });

  // Local games report achievements from inside the player frame. Accept only
  // a known id, a valid achievement definition and a message that comes from
  // the live game frame. app.js normalises parent.postMessage through the
  // page window for opaque frames, so the page window itself is also the
  // expected source when the frame is running under that wrapper.
  window.addEventListener("message", event => {
    const data = event.data;
    if (!data || data.type !== "turbogames:achievement" || typeof data.id !== "string" || !GAME_ACHIEVEMENT_IDS.has(data.id)) return;
    const frame = document.getElementById("game-frame");
    if (!frame || (event.source !== frame.contentWindow && event.source !== window)) return;
    const achievement = ACHIEVEMENTS.find(item => item.id === data.id);
    if (!achievement || stats.unlocked[data.id]) return;
    stats.unlocked[data.id] = Date.now();
    saveStats();
    toast(`Achievement unlocked: ${achievement.name}. ${achievement.desc}. (+${achievement.xp} XP)`, { icon: achievement.icon, tone: "achievement" });
    const result = runPassport(true);
    if (result.leveledUp) { playRewardSound("levelup"); showLevelUp(result); } else { playRewardSound("reward"); }
    refreshStatUI();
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
    if (panel && ["arcade", "collections", "stats", "passport", "themes", "performance", "proxies", "backup", "saves", "offline", "shortcuts", "hub", "random", "advanced"].includes(panel)) {
      setTimeout(() => openTarget(panel), 60);
    } else if (params.get("list")) {
      setTimeout(() => openCollections("shared-preview"), 80);
    }
  })();
})();
