/* TurboGames Party Cup — page controller. Tournament rules live in party-core.js. */
(function startPartyCup() {
  "use strict";
  const core = window.TurboPartyCore;
  const $ = id => document.getElementById(id);
  if (!core) {
    const main = document.querySelector(".party-main");
    if (main) main.textContent = "Party Cup could not load its rules. Reload the page.";
    return;
  }

  const GAMES = {
    "darts-3000": {
      title: "Darts 3000", mode: "9", modeLabel: "9 Darts",
      cover: "assets/covers/arcade/tgo-darts-3000.svg", page: "library-source/html5-games/tgo-darts-3000.html",
      how: "Throw 9 darts at the board. Each wedge scores its number. Rings double or triple it, and the bulls score 25 or 50.",
      controls: "Click or tap the board to throw. Mouse, touch and pointer input work."
    },
    "hoops-shot": {
      title: "Hoops Shot", mode: "30", modeLabel: "30 Seconds",
      cover: "assets/covers/arcade/tgo-hoops-shot.svg", page: "library-source/html5-games/tgo-hoops-shot.html",
      how: "Score as many baskets as you can in 30 seconds. Swishes, long shots and combos add bonus points.",
      controls: "Click or tap once to lock the angle, then click or tap again to set power."
    },
    "mini-putt": {
      title: "Mini Putt", mode: "party3", modeLabel: "3 Holes",
      cover: "assets/covers/arcade/tgo-mini-putt.svg", page: "library-source/html5-games/tgo-mini-putt.html",
      how: "Putt through three quick holes. Each hole gives points, with extra points for matching or beating par.",
      controls: "Drag from the ball and release to putt. Or use Left / Right and hold Space, then release."
    },
    "bowling": {
      title: "Ten Pin Bowling", mode: "five", modeLabel: "5 Frames",
      cover: "assets/covers/arcade/tgo-bowling.svg", page: "library-source/html5-games/tgo-bowling.html",
      how: "Bowl five frames. Every pin is one point, and strikes or spares add bonus points.",
      controls: "Aim with the pointer or Left / Right. Hold click or Space to charge, then release."
    },
    "penalty-kick": {
      title: "Penalty Kick", mode: "5", modeLabel: "5 Kicks",
      cover: "assets/covers/arcade/tgo-penalty-kick.svg", page: "library-source/html5-games/tgo-penalty-kick.html",
      how: "Take five kicks at goal. Goals score 100 points plus a growing streak bonus.",
      controls: "Click or press Space to lock your aim, then click or press Space again to shoot."
    },
    "bullseye-archery": {
      title: "Bullseye Archery", mode: "five", modeLabel: "5 Arrows",
      cover: "assets/covers/arcade/tgo-bullseye-archery.svg", page: "library-source/html5-games/tgo-bullseye-archery.html",
      how: "Shoot five arrows at a moving target. Gold scores 10 ring points, and streak bonuses add extra points.",
      controls: "Aim with the pointer. Hold click or Space to charge, then release to shoot."
    }
  };
  const GAME_LIST = core.GAME_IDS.map(id => ({ id, ...GAMES[id] }));
  const SCREEN_IDS = ["landing", "stage", "podium", "history"];
  const AVATAR_NAMES = {
    "🦊": "Fox", "🐼": "Panda", "🐸": "Frog", "🐙": "Octopus", "🦄": "Unicorn", "🐯": "Tiger", "🐨": "Koala", "🦁": "Lion",
    "🐵": "Monkey", "🐧": "Penguin", "🐳": "Whale", "🦖": "Dinosaur", "🐝": "Bee", "🦋": "Butterfly", "🐰": "Rabbit", "🐬": "Dolphin"
  };
  const FALLBACK_CODES = {
    "🦊": "FX", "🐼": "PA", "🐸": "FR", "🐙": "OC", "🦄": "UN", "🐯": "TI", "🐨": "KO", "🦁": "LI",
    "🐵": "MO", "🐧": "PE", "🐳": "WH", "🦖": "DI", "🐝": "BE", "🦋": "BU", "🐰": "RA", "🐬": "DO", "🎮": "GM"
  };
  const ICONS = {
    trophy: '<svg viewBox="0 0 24 24"><path d="M7 4h10v4.5a5 5 0 0 1-10 0V4Zm0 1H4v2a3 3 0 0 0 3 3m10-5h3v2a3 3 0 0 1-3 3m-5 3.5V16m-4 4h8m-4-4v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    crown: '<svg viewBox="0 0 24 24"><path d="m3 8 4.6 3.1L12 5l4.4 6.1L21 8l-2 10H5L3 8Z" fill="currentColor"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24"><path d="M4 7h3c4.2 0 5.8 10 10 10h3m-3-3 3 3-3 3M4 17h3c1.7 0 2.9-1.7 4-3.7M14 8.6C15 7.6 16 7.1 17 7.1h3m-3-3 3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  // Some systems and kiosk browsers do not ship an emoji font. Detect that
  // once and show short code badges instead of missing-glyph boxes.
  const emojiReady = (() => {
    try {
      if (typeof document === "undefined") return true;
      const canvas = document.createElement("canvas");
      canvas.width = 32; canvas.height = 32;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return true;
      ctx.font = '24px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      ctx.textBaseline = "top";
      ctx.fillText("🦊", 1, 2);
      const first = ctx.getImageData(0, 0, 32, 32).data;
      ctx.clearRect(0, 0, 32, 32);
      ctx.fillText("🐼", 1, 2);
      const second = ctx.getImageData(0, 0, 32, 32).data;
      let differs = 0;
      for (let i = 0; i < first.length; i += 4) {
        if (Math.abs(first[i] - second[i]) + Math.abs(first[i + 1] - second[i + 1]) + Math.abs(first[i + 2] - second[i + 2]) > 24) differs += 1;
      }
      return differs >= 6;
    } catch { return true; }
  })();
  function glyph(avatar) {
    const value = typeof avatar === "string" ? avatar : "";
    return el("span", { class: "avatar-glyph" + (emojiReady ? "" : " is-text") }, emojiReady ? value : (FALLBACK_CODES[value] || "??"));
  }
  function avatarChip(avatar, color) {
    return el("span", { class: "avatar-chip", style: { background: color || "#24344c" } }, glyph(avatar));
  }
  function icon(name) {
    return el("span", { class: `party-icon party-icon-${name}`, "aria-hidden": "true", html: ICONS[name] || "" });
  }

  /* ---------- Small DOM and storage helpers ---------- */
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === "class") node.className = value;
        else if (key === "text") node.textContent = value;
        else if (key === "html") node.innerHTML = value;
        else if (key === "dataset") Object.assign(node.dataset, value);
        else if (key === "style") {
          for (const [name, styleValue] of Object.entries(value)) {
            if (name.startsWith("--")) node.style.setProperty(name, styleValue);
            else node.style[name] = styleValue;
          }
        } else if (key === "value" || key === "checked" || key === "disabled" || key === "hidden" || key === "selected" || key === "textContent") {
          node[key] = value;
        } else if (key.startsWith("on") && typeof value === "function") {
          node.addEventListener(key.slice(2), value);
        } else if (value === true) node.setAttribute(key, "");
        else node.setAttribute(key, String(value));
      }
    }
    for (const child of children.flat(3)) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child && child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  }
  function gameOf(id) { return GAMES[id] || { title: id, modeLabel: "", cover: "", page: "", how: "", controls: "" }; }
  function formatDate(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    try {
      return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch { return date.toISOString().slice(0, 16).replace("T", " "); }
  }
  function reduceMotion() {
    try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
  }

  /* ---------- Saved state ---------- */
  let active = core.normalizeActive(readJson(core.KEYS.active, null));
  let history = core.normalizeHistory(readJson(core.KEYS.history, []));
  let savedPlaylists = core.normalizePlaylists(readJson(core.KEYS.playlists, []));
  const prefs = (() => {
    const raw = readJson(core.KEYS.prefs, null);
    return { sound: !(raw && raw.sound === false) };
  })();
  let setup = loadSetup();
  let screen = "landing";
  let avatarPickerFor = null;
  let iframeEl = null;
  let loadingTimer = 0;
  let finishTimer = 0;
  let gameReady = false;
  let playError = "";
  let busy = false;
  let toastTimer = 0;
  let storageWarned = false;
  let confettiStop = null;
  let playlistDraft = "";
  let pendingFocusKey = null;
  let historyReturn = "landing";

  function defaultPlayers(count) {
    return Array.from({ length: count }, (_, index) => ({
      id: core.makeId("p"),
      name: `Player ${index + 1}`,
      avatar: core.AVATARS[index % core.AVATARS.length],
      color: core.COLORS[index % core.COLORS.length]
    }));
  }
  function defaultSetup() {
    const draft = {
      players: defaultPlayers(2),
      roundsCount: 3,
      playlist: core.GAME_IDS.slice(),
      games: [],
      randomGames: true
    };
    fillGames(draft, true);
    return draft;
  }
  function fillGames(target, randomise) {
    const rounds = target.roundsCount;
    const pool = core.GAME_IDS.filter(id => target.playlist.includes(id));
    let games = Array.isArray(target.games)
      ? target.games.filter((id, index, list) => pool.includes(id) && list.indexOf(id) === index)
      : [];
    if (games.length > rounds) games = games.slice(0, rounds);
    if (randomise && pool.length >= rounds) {
      target.games = core.pickRandomGames(pool, rounds) || games.slice(0, rounds);
      return;
    }
    const remaining = pool.filter(id => !games.includes(id));
    for (let i = remaining.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
    while (games.length < rounds && remaining.length) games.push(remaining.shift());
    target.games = games;
  }
  function loadSetup() {
    const raw = readJson(core.KEYS.setup, null);
    if (!raw || typeof raw !== "object") return defaultSetup();
    const rawPlayers = Array.isArray(raw.players) ? raw.players.slice(0, core.MAX_PLAYERS) : [];
    let players;
    if (rawPlayers.length >= core.MIN_PLAYERS) {
      const used = new Set();
      players = rawPlayers.map((entry, index) => {
        const player = core.normalizePlayer(entry && typeof entry === "object" ? entry : {}, index);
        while (used.has(player.id)) player.id = core.makeId("p");
        used.add(player.id);
        return { ...player, name: core.cleanText(entry?.name, 14) };
      });
    } else {
      players = defaultPlayers(2);
    }
    const roundsCount = core.ROUND_OPTIONS.includes(Number(raw.roundsCount)) ? Number(raw.roundsCount) : 3;
    let playlist = Array.isArray(raw.playlist)
      ? core.GAME_IDS.filter(id => raw.playlist.includes(id))
      : core.GAME_IDS.slice();
    // A non-empty playlist with no known game ids is damaged data, not an
    // intentionally empty playlist. Recover the full default playlist.
    if (Array.isArray(raw.playlist) && raw.playlist.length > 0 && playlist.length === 0) playlist = core.GAME_IDS.slice();
    const draft = {
      players,
      roundsCount,
      playlist,
      games: Array.isArray(raw.games) ? raw.games.filter(id => core.GAME_IDS.includes(id)) : [],
      randomGames: raw.randomGames !== false
    };
    fillGames(draft, false);
    return draft;
  }

  function warnStorage() {
    if (storageWarned) return;
    storageWarned = true;
    showToast("Browser storage is full or blocked. Keep this tab open to finish the cup.");
  }
  function persistSetup() { if (!writeJson(core.KEYS.setup, setup)) warnStorage(); }
  function persistActive() {
    if (!active) {
      try { localStorage.removeItem(core.KEYS.active); } catch { /* Storage can be blocked. */ }
      return;
    }
    if (!writeJson(core.KEYS.active, active)) warnStorage();
  }
  function persistHistory() { if (!writeJson(core.KEYS.history, history.slice(0, core.HISTORY_LIMIT))) warnStorage(); }
  function persistPlaylists() { if (!writeJson(core.KEYS.playlists, savedPlaylists)) warnStorage(); }
  function persistPrefs() { writeJson(core.KEYS.prefs, { sound: prefs.sound }); }

  /* ---------- Sound, toast and dialog ---------- */
  let audio = null;
  function playNotes(notes) {
    if (!prefs.sound) return;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      if (!audio) audio = new AudioCtor();
      if (audio.state === "suspended") audio.resume();
      const start = audio.currentTime + 0.01;
      for (const [freq, delay, duration, type, volume] of notes) {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = type || "triangle";
        osc.frequency.setValueAtTime(freq, start + delay);
        gain.gain.setValueAtTime(0.0001, start + delay);
        gain.gain.exponentialRampToValueAtTime(volume || 0.05, start + delay + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + delay + duration);
        osc.connect(gain).connect(audio.destination);
        osc.start(start + delay);
        osc.stop(start + delay + duration + 0.03);
      }
    } catch { /* Sound is optional. */ }
  }
  function sound(kind) {
    if (kind === "click") playNotes([[520, 0, 0.06, "triangle", 0.035]]);
    else if (kind === "turn") playNotes([[440, 0, 0.09, "triangle", 0.05], [660, 0.09, 0.12, "triangle", 0.05]]);
    else if (kind === "result") playNotes([[620, 0, 0.08, "triangle", 0.05], [820, 0.08, 0.14, "triangle", 0.05]]);
    else if (kind === "round") playNotes([[523, 0, 0.1, "triangle", 0.05], [659, 0.1, 0.1, "triangle", 0.05], [784, 0.2, 0.16, "triangle", 0.055]]);
    else if (kind === "win") playNotes([
      [523, 0, 0.14, "triangle", 0.06], [659, 0.14, 0.14, "triangle", 0.06],
      [784, 0.28, 0.14, "triangle", 0.06], [1047, 0.42, 0.34, "triangle", 0.07],
      [784, 0.8, 0.12, "triangle", 0.05], [1047, 0.94, 0.42, "triangle", 0.07]
    ]);
  }
  function showToast(message, ms) {
    const node = $("party-toast");
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, ms || 3200);
  }
  function confirmDialog(options) {
    const dialog = $("party-dialog");
    if (!dialog) return Promise.resolve(false);
    if (dialog.open) return Promise.resolve(false);
    const opts = options || {};
    return new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        dialog.removeEventListener("cancel", onCancel);
        dialog.removeEventListener("click", onBackdrop);
        if (dialog.open) dialog.close();
        resolve(value);
      };
      const onCancel = event => { event.preventDefault(); finish(false); };
      const onBackdrop = event => { if (event.target === dialog) finish(false); };
      const cancel = el("button", { type: "button", class: "party-btn ghost", onclick: () => finish(false) }, opts.cancelLabel || "Cancel");
      const confirm = el("button", { type: "button", class: `party-btn ${opts.danger ? "danger" : "primary"}`, id: "party-dialog-confirm", onclick: () => finish(true) }, opts.confirmLabel || "Confirm");
      dialog.replaceChildren(
        el("div", { class: "party-dialog-card" },
          el("h2", { id: "party-dialog-title" }, opts.title || "Are you sure?"),
          el("p", {}, opts.text || ""),
          el("div", { class: "party-dialog-actions" }, cancel, confirm)
        )
      );
      dialog.addEventListener("cancel", onCancel);
      dialog.addEventListener("click", onBackdrop);
      dialog.showModal();
      try { confirm.focus({ preventScroll: true }); } catch { /* Focus is optional. */ }
    });
  }

  /* ---------- Confetti ---------- */
  function startConfetti(duration) {
    stopConfetti();
    if (reduceMotion()) return;
    const canvas = $("party-confetti");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const colors = ["#d6ff64", "#6ee7f2", "#ffd166", "#ff6bcb", "#b18cff", "#ffffff"];
    if (active && active.players) active.players.forEach(player => colors.push(player.color));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = window.innerWidth + "px";
      canvas.style.height = window.innerHeight + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    const particles = Array.from({ length: 150 }, (_, index) => ({
      x: Math.random() * window.innerWidth,
      y: -20 - Math.random() * window.innerHeight * 0.6,
      vx: (Math.random() - 0.5) * 120,
      vy: 110 + Math.random() * 190,
      size: 5 + Math.random() * 8,
      spin: (Math.random() - 0.5) * 9,
      angle: Math.random() * Math.PI,
      color: colors[index % colors.length],
      shape: index % 3,
      sway: Math.random() * Math.PI * 2
    }));
    const started = performance.now();
    let last = started;
    const total = duration || 6500;
    let raf = 0;
    const tick = now => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsed = now - started;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      const fade = elapsed > total - 900 ? Math.max(0, (total - elapsed) / 900) : 1;
      ctx.globalAlpha = fade;
      for (const p of particles) {
        p.sway += dt * 2.2;
        p.x += (p.vx + Math.sin(p.sway) * 40) * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        if (p.y > window.innerHeight + 30) { p.y = -30; p.x = Math.random() * window.innerWidth; }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        if (p.shape === 0) ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        else if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.size / 2.4, 0, 7); ctx.fill(); }
        else { ctx.beginPath(); ctx.moveTo(0, -p.size / 2); ctx.lineTo(p.size / 2, p.size / 2); ctx.lineTo(-p.size / 2, p.size / 2); ctx.closePath(); ctx.fill(); }
        ctx.restore();
      }
      if (elapsed < total) raf = requestAnimationFrame(tick);
      else { ctx.clearRect(0, 0, window.innerWidth, window.innerHeight); cleanup(); }
    };
    const cleanup = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      confettiStop = null;
    };
    confettiStop = cleanup;
    raf = requestAnimationFrame(tick);
  }
  function stopConfetti() {
    if (confettiStop) { confettiStop(); confettiStop = null; }
  }

  /* ---------- Top bar and screens ---------- */
  function syncTopActions() {
    const historyBtn = $("party-history-btn");
    const historyLabel = $("history-btn-label");
    const count = $("history-count");
    const onHistory = screen === "history";
    if (count) { count.textContent = String(history.length); count.hidden = onHistory; }
    const backLabel = active ? "Back to cup" : "Back";
    if (historyLabel) historyLabel.textContent = onHistory ? backLabel : "History";
    if (historyBtn) {
      const playing = screen === "stage" && active && active.phase === "playing";
      historyBtn.disabled = Boolean(playing);
      historyBtn.title = playing ? "Finish the current attempt before opening history" : (onHistory ? "Return to the previous screen" : "Open tournament history");
      historyBtn.setAttribute("aria-label", onHistory ? backLabel : `Open tournament history, ${history.length} saved`);
    }
    const soundBtn = $("party-sound-btn");
    if (soundBtn) {
      soundBtn.textContent = prefs.sound ? "Sound on" : "Sound off";
      soundBtn.setAttribute("aria-pressed", String(prefs.sound));
    }
  }
  function setScreen(name) {
    for (const key of SCREEN_IDS) {
      const node = $("screen-" + key);
      if (node) node.hidden = key !== name;
    }
    screen = name;
    syncTopActions();
  }
  function cleanupStage() {
    clearTimeout(loadingTimer);
    clearTimeout(finishTimer);
    loadingTimer = 0;
    finishTimer = 0;
    if (iframeEl) {
      iframeEl.remove();
      iframeEl = null;
    }
    gameReady = false;
    playError = "";
  }

  /* ---------- Landing screen ---------- */
  function setupErrors() {
    return core.validateSetup({
      players: setup.players,
      roundsCount: setup.roundsCount,
      games: setup.games,
      playlist: setup.playlist
    }).errors;
  }
  function refreshSetupStatus() {
    const errors = setupErrors();
    const status = $("setup-status");
    const startBtn = $("start-cup-btn");
    if (status) {
      status.textContent = errors.length ? errors[0] : `Ready: ${setup.players.length} players · ${setup.roundsCount} rounds · ${setup.players.length * setup.roundsCount} turns in total.`;
      status.classList.toggle("is-error", errors.length > 0);
      status.classList.toggle("is-ready", errors.length === 0);
    }
    if (startBtn) {
      startBtn.disabled = errors.length > 0;
      startBtn.textContent = `Start ${setup.roundsCount}-round cup`;
    }
    const counts = new Map();
    setup.players.forEach(player => {
      const key = core.cleanText(player.name, 14).toLowerCase();
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    document.querySelectorAll(".player-row").forEach(row => {
      const id = row.dataset.player;
      const player = setup.players.find(p => p.id === id);
      const input = row.querySelector(".name-input");
      if (!player || !input) return;
      const key = core.cleanText(player.name, 14).toLowerCase();
      const invalid = !key || counts.get(key) > 1;
      input.classList.toggle("is-invalid", invalid);
      input.setAttribute("aria-invalid", String(invalid));
    });
  }
  function focusKeyNode(key) {
    if (!key) return null;
    if (key.startsWith("id:")) return document.getElementById(key.slice(3));
    try { return document.querySelector(`[data-focus-key="${CSS.escape(key)}"]`); } catch { return null; }
  }
  function rerenderLanding(nextKey) {
    const active = document.activeElement;
    const explicit = pendingFocusKey || nextKey;
    pendingFocusKey = null;
    const key = explicit || active?.dataset?.focusKey || (active?.id ? `id:${active.id}` : "");
    const scroll = window.scrollY;
    renderLanding();
    try { window.scrollTo({ top: scroll, left: 0, behavior: "instant" }); } catch { window.scrollTo(0, scroll); }
    let target = focusKeyNode(key);
    if (!target && key.startsWith("remove:")) target = document.getElementById(setup.players.length < core.MAX_PLAYERS ? "add-player-count" : "remove-player-count");
    // A stepper button becomes disabled at the 2 or 8 player limit. Move focus
    // to the other enabled stepper instead of dropping it on the page body.
    if (target && target.disabled) {
      if (target.id === "add-player-count") target = document.getElementById("remove-player-count");
      else if (target.id === "remove-player-count") target = document.getElementById("add-player-count");
      else target = null;
    }
    if (target && target !== document.body && !target.disabled) {
      try { target.focus({ preventScroll: true }); } catch { /* Focus is optional. */ }
    }
  }
  function nextDefaultPlayer() {
    const index = setup.players.length;
    const usedAvatars = new Set(setup.players.map(p => p.avatar));
    const usedColors = new Set(setup.players.map(p => p.color));
    const avatar = core.AVATARS.find(a => !usedAvatars.has(a)) || core.AVATARS[index % core.AVATARS.length];
    const color = core.COLORS.find(c => !usedColors.has(c)) || core.COLORS[index % core.COLORS.length];
    return { id: core.makeId("p"), name: `Player ${index + 1}`, avatar, color };
  }
  function setPlayerCount(count) {
    const next = Math.max(core.MIN_PLAYERS, Math.min(core.MAX_PLAYERS, count));
    while (setup.players.length < next) setup.players.push(nextDefaultPlayer());
    if (setup.players.length > next) setup.players = setup.players.slice(0, next);
    avatarPickerFor = null;
    persistSetup();
    sound("click");
    rerenderLanding();
  }
  function removePlayer(id) {
    if (setup.players.length <= core.MIN_PLAYERS) return;
    setup.players = setup.players.filter(player => player.id !== id);
    if (avatarPickerFor === id) avatarPickerFor = null;
    persistSetup();
    sound("click");
    rerenderLanding();
  }
  function setRounds(count) {
    if (!core.ROUND_OPTIONS.includes(count) || setup.roundsCount === count) return;
    setup.roundsCount = count;
    fillGames(setup, false);
    persistSetup();
    sound("click");
    rerenderLanding();
  }
  function togglePlaylistGame(id) {
    if (!core.GAME_IDS.includes(id)) return;
    if (setup.playlist.includes(id)) setup.playlist = setup.playlist.filter(game => game !== id);
    else setup.playlist = core.GAME_IDS.filter(game => game === id || setup.playlist.includes(game));
    fillGames(setup, false);
    persistSetup();
    sound("click");
    rerenderLanding();
  }
  function setSlot(roundIndex, gameId) {
    if (!setup.playlist.includes(gameId)) return;
    if (setup.games.some((id, index) => index !== roundIndex && id === gameId)) return;
    setup.games[roundIndex] = gameId;
    persistSetup();
    rerenderLanding();
  }
  function randomizeGames() {
    if (setup.playlist.length < setup.roundsCount) {
      showToast(`Pick at least ${setup.roundsCount} games for your playlist first.`);
      return;
    }
    setup.games = core.pickRandomGames(setup.playlist, setup.roundsCount) || setup.games;
    persistSetup();
    sound("result");
    rerenderLanding();
  }
  function savePlaylist() {
    const input = $("playlist-name-input");
    if (!input) return;
    const name = core.cleanText(input.value, 30);
    if (!name) { showToast("Give the playlist a name first."); input.focus(); return; }
    if (!setup.playlist.length) { showToast("Pick at least one game for the playlist."); return; }
    if (savedPlaylists.length >= core.PLAYLIST_LIMIT) { showToast("Playlist limit reached. Delete one playlist first."); return; }
    const entry = { id: core.makeId("list"), name, games: setup.playlist.slice(), createdAt: Date.now() };
    savedPlaylists = core.normalizePlaylists([entry, ...savedPlaylists]);
    persistPlaylists();
    playlistDraft = "";
    sound("result");
    rerenderLanding("id:playlist-name-input");
    showToast(`Saved playlist "${name}".`);
  }
  function applyPlaylist(id) {
    const entry = savedPlaylists.find(list => list.id === id);
    if (!entry) return;
    setup.playlist = core.GAME_IDS.filter(game => entry.games.includes(game));
    fillGames(setup, false);
    playlistDraft = entry.name;
    persistSetup();
    sound("click");
    rerenderLanding(`load-list:${id}`);
    showToast(`Loaded playlist "${entry.name}".`);
  }
  async function deletePlaylist(list) {
    if (!list) return;
    const ok = await confirmDialog({
      title: "Delete this playlist?",
      text: `"${list.name}" will be removed from this browser. Your current round games stay as they are.`,
      confirmLabel: "Delete playlist", cancelLabel: "Keep playlist", danger: true
    });
    if (!ok) return;
    savedPlaylists = savedPlaylists.filter(entry => entry.id !== list.id);
    persistPlaylists();
    sound("click");
    rerenderLanding("id:save-playlist-btn");
    showToast(`Deleted playlist "${list.name}".`);
  }

  function landingResumeBanner() {
    if (!active) return null;
    const finished = active.phase === "podium";
    const player = core.currentPlayer(active);
    const done = active.players.filter(p => active.results[active.round]?.[p.id]).length;
    return el("section", { class: "party-resume", id: "party-resume", "aria-label": "Saved tournament" },
      el("div", { class: "party-resume-copy" },
        el("p", { class: "party-kicker" }, finished ? "FINAL PODIUM READY" : "SAVED CUP IN PROGRESS"),
        el("h2", {}, finished ? "Your cup is finished" : `Resume round ${active.round + 1} of ${active.roundsCount}`),
        el("p", {}, finished
          ? "See the champion, the podium and the full results."
          : `${gameOf(active.games[active.round]).title} · ${player ? player.name + "'s turn" : "Next turn"} · ${done} of ${active.players.length} attempts done this round · ${active.players.length} players`)
      ),
      el("div", { class: "party-resume-actions" },
        el("button", { type: "button", class: "party-btn primary big", id: "resume-cup-btn", onclick: resumeActive }, finished ? "Open final podium" : "Resume tournament"),
        el("button", { type: "button", class: "party-btn ghost small", id: "discard-cup-btn", onclick: discardActiveConfirm }, "Discard")
      )
    );
  }
  function landingHero() {
    return el("section", { class: "party-hero" },
      el("div", { class: "party-hero-copy" },
        el("p", { class: "party-kicker" }, "2–8 PLAYERS · ONE DEVICE · ZERO ACCOUNTS"),
        el("h1", { class: "party-title" }, "TurboGames ", el("span", { class: "party-title-accent" }, "Party Cup")),
        el("p", { class: "party-lead" }, "Pass the device, play real TurboGames originals, and crown one champion. Every player gets the same games and the same number of turns."),
        el("div", { class: "party-tags" },
          el("span", { class: "party-tag" }, "3 or 5 rounds"),
          el("span", { class: "party-tag" }, "Real game scores"),
          el("span", { class: "party-tag" }, "Pass-and-play"),
          el("span", { class: "party-tag" }, "Saved progress")
        )
      ),
      el("div", { class: "party-hero-art", "aria-hidden": "true", html: `
        <svg viewBox="0 0 260 220" role="presentation">
          <defs>
            <linearGradient id="cupGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#d6ff64"/><stop offset="1" stop-color="#8cff98"/>
            </linearGradient>
            <linearGradient id="cupShade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#9be24a"/><stop offset="1" stop-color="#5a9e24"/>
            </linearGradient>
          </defs>
          <circle cx="130" cy="112" r="98" fill="#a9adff14" stroke="#a9adff44" stroke-width="2" stroke-dasharray="5 9"/>
          <g transform="rotate(-14 58 60)"><rect x="34" y="36" width="26" height="12" rx="3" fill="#ff6bcb"/><rect x="44" y="44" width="12" height="24" rx="3" fill="#6ee7f2"/></g>
          <g transform="rotate(22 212 52)"><rect x="196" y="30" width="24" height="12" rx="3" fill="#ffd166"/><rect x="202" y="38" width="12" height="22" rx="3" fill="#b18cff"/></g>
          <g transform="rotate(12 238 150)"><circle cx="230" cy="140" r="8" fill="#ff8a6b"/><circle cx="246" cy="164" r="6" fill="#d6ff64"/></g>
          <path d="M84 44h92v22c0 34-19 58-46 68-27-10-46-34-46-68Z" fill="url(#cupGrad)"/>
          <path d="M84 48H66c0 22 8 36 24 42M176 48h18c0 22-8 36-24 42" fill="none" stroke="#d6ff64" stroke-width="8" stroke-linecap="round"/>
          <path d="M106 132h48l6 34h-60Z" fill="url(#cupShade)"/>
          <rect x="94" y="164" width="72" height="18" rx="7" fill="#a9adff"/>
          <rect x="82" y="180" width="96" height="20" rx="8" fill="#4d5b8f"/>
          <text x="130" y="94" text-anchor="middle" font-size="42" font-family="Trebuchet MS, system-ui, sans-serif" font-weight="900" fill="#0b1018">1</text>
          <circle cx="130" cy="34" r="15" fill="#ffd166"/><path d="M116 32l-10-12 12 5 4-12 5 12 12-5-8 12Z" fill="#ffd166"/>
        </svg>` })
    );
  }
  function landingSteps() {
    const steps = [
      ["Set up", "Add 2 to 8 players. Pick names, avatars, colors and the games."],
      ["Pass", "Each player takes one turn per round. The pass screen says who is next."],
      ["Score", "The game sends its real final score. Ties share Cup points."],
      ["Crown", "The podium shows the champion. Rematch or save to history."]
    ];
    return el("ol", { class: "party-steps" }, steps.map(([title, note], index) =>
      el("li", {}, el("span", { class: "step-num" }, String(index + 1)), el("div", {}, el("strong", {}, title), el("span", {}, note)))
    ));
  }
  function playerRow(player, index) {
    const block = el("div", { class: "player-block" });
    const usedAvatars = new Set(setup.players.filter(p => p.id !== player.id).map(p => p.avatar));
    const usedColors = new Set(setup.players.filter(p => p.id !== player.id).map(p => p.color));
    const displayName = () => core.cleanText(player.name, 14) || `player ${index + 1}`;
    let syncLabels = () => {};
    const avatarBtn = el("button", {
      type: "button", class: "avatar-btn", style: { background: player.color },
      dataset: { avatarBtn: player.id, focusKey: `avatar:${player.id}` },
      "aria-label": `Change avatar for ${displayName()} (${AVATAR_NAMES[player.avatar] || "avatar"})`,
      "aria-expanded": String(avatarPickerFor === player.id), "aria-haspopup": "true",
      onclick: () => {
        const opening = avatarPickerFor !== player.id;
        avatarPickerFor = opening ? player.id : null;
        pendingFocusKey = opening ? `avatar-choice:${player.id}:${core.AVATARS.indexOf(player.avatar)}` : `avatar:${player.id}`;
        sound("click");
        rerenderLanding();
      }
    }, glyph(player.avatar));
    const nameInput = el("input", {
      type: "text", class: "name-input", value: player.name, maxlength: "14", autocomplete: "off",
      spellcheck: "false", placeholder: `Player ${index + 1}`, "aria-label": `Name for player ${index + 1}`,
      oninput: event => {
        player.name = event.target.value.slice(0, 14);
        persistSetup();
        refreshSetupStatus();
        syncLabels();
      }
    });
    const swatchButtons = core.COLORS.map((color, colorIndex) => el("button", {
      type: "button", class: "swatch" + (player.color === color ? " is-active" : "") + (usedColors.has(color) ? " is-used" : ""),
      style: { background: color }, dataset: { focusKey: `color:${player.id}:${colorIndex}` },
      "aria-label": `Color ${colorIndex + 1} for ${displayName()}`, "aria-pressed": String(player.color === color), title: `Color ${colorIndex + 1}`,
      onclick: () => { player.color = color; persistSetup(); sound("click"); rerenderLanding(); }
    }));
    const swatches = el("div", { class: "swatches", role: "group", "aria-label": `Color for ${displayName()}` }, swatchButtons);
    const removeBtn = el("button", {
      type: "button", class: "icon-remove", dataset: { focusKey: `remove:${player.id}` },
      "aria-label": `Remove ${displayName()}`,
      disabled: setup.players.length <= core.MIN_PLAYERS, title: "Remove player",
      onclick: () => removePlayer(player.id)
    }, "×");
    syncLabels = () => {
      avatarBtn.setAttribute("aria-label", `Change avatar for ${displayName()} (${AVATAR_NAMES[player.avatar] || "avatar"})`);
      swatches.setAttribute("aria-label", `Color for ${displayName()}`);
      swatchButtons.forEach((button, colorIndex) => button.setAttribute("aria-label", `Color ${colorIndex + 1} for ${displayName()}`));
      removeBtn.setAttribute("aria-label", `Remove ${displayName()}`);
    };
    block.append(el("div", { class: "player-row", dataset: { player: player.id } }, avatarBtn, nameInput, swatches, removeBtn));
    if (avatarPickerFor === player.id) {
      block.append(el("div", { class: "avatar-panel" },
        el("p", { class: "avatar-panel-note" }, `Choose an avatar for ${displayName()}`),
        el("div", { class: "avatar-grid", role: "group", "aria-label": `Choose an avatar for ${displayName()}` },
          core.AVATARS.map((avatar, avatarIndex) => {
            const used = usedAvatars.has(avatar) && avatar !== player.avatar;
            return el("button", {
              type: "button", class: "avatar-choice" + (player.avatar === avatar ? " is-active" : "") + (used ? " is-used" : ""),
              dataset: { focusKey: `avatar-choice:${player.id}:${avatarIndex}` },
              "aria-label": `${AVATAR_NAMES[avatar] || "Animal"} avatar for ${displayName()}${used ? " (used by another player)" : ""}`,
              "aria-pressed": String(player.avatar === avatar), disabled: used, title: AVATAR_NAMES[avatar] || "Avatar",
              onclick: () => { player.avatar = avatar; avatarPickerFor = null; pendingFocusKey = `avatar:${player.id}`; persistSetup(); sound("click"); rerenderLanding(); }
            }, glyph(avatar));
          })
        )
      ));
    }
    return block;
  }
  function setupPlayersCard() {
    const count = setup.players.length;
    return el("section", { class: "setup-card", "aria-labelledby": "setup-players-title" },
      el("div", { class: "card-head" },
        el("div", {}, el("p", { class: "party-kicker" }, "STEP 1"), el("h2", { id: "setup-players-title" }, "Players")),
        el("div", { class: "player-count" },
          el("button", { type: "button", class: "stepper-btn", id: "remove-player-count", "aria-label": "Remove one player", disabled: count <= core.MIN_PLAYERS, onclick: () => setPlayerCount(count - 1) }, "−"),
          el("strong", { id: "player-count", "aria-live": "polite" }, String(count)),
          el("button", { type: "button", class: "stepper-btn", id: "add-player-count", "aria-label": "Add one player", disabled: count >= core.MAX_PLAYERS, onclick: () => setPlayerCount(count + 1) }, "+")
        )
      ),
      el("p", { class: "card-note" }, "2 to 8 players. Tap an avatar to change it. Names must be different."),
      el("div", { class: "player-list", id: "player-list" }, setup.players.map(playerRow)),
      el("div", { class: "format-block" },
        el("h3", {}, "Tournament length"),
        el("div", { class: "segmented", role: "group", "aria-label": "Tournament length" },
          core.ROUND_OPTIONS.map(rounds => el("button", {
            type: "button", class: "seg-btn" + (setup.roundsCount === rounds ? " is-active" : ""), "aria-pressed": String(setup.roundsCount === rounds),
            dataset: { focusKey: `rounds:${rounds}` }, onclick: () => setRounds(rounds)
          }, `${rounds} rounds`))
        ),
        el("p", { class: "card-note" }, "Every player plays every round once. The starting player rotates each round, so everyone starts the same number of rounds in a 3-round cup and close to the same in a 5-round cup.")
      ),
      el("div", { class: "setup-start" },
        el("p", { class: "setup-status", id: "setup-status", role: "status", "aria-live": "polite" }, ""),
        el("button", { type: "button", class: "party-btn primary xl", id: "start-cup-btn", onclick: startCup }, "Start 3-round cup")
      )
    );
  }
  function setupGamesCard() {
    const rounds = setup.roundsCount;
    const playlistSet = new Set(setup.playlist);
    const playlistGames = el("div", { class: "playlist-grid", id: "playlist-grid" },
      GAME_LIST.map(game => {
        const selected = playlistSet.has(game.id);
        return el("button", {
          type: "button", class: "playlist-game" + (selected ? " is-selected" : ""), "aria-pressed": String(selected),
          dataset: { game: game.id, focusKey: `game:${game.id}` }, onclick: () => togglePlaylistGame(game.id)
        },
          el("img", { src: game.cover, alt: "", width: "64", height: "64", loading: "lazy" }),
          el("span", { class: "playlist-copy" },
            el("strong", {}, game.title),
            el("span", {}, `${game.modeLabel} · highest score wins`)
          ),
          el("span", { class: "playlist-check", "aria-hidden": "true" }, selected ? "✓" : "+")
        );
      })
    );
    const savedRow = el("div", { class: "saved-playlists" },
      el("label", { class: "sr-only", for: "playlist-name-input" }, "Playlist name"),
      el("div", { class: "save-playlist-row" },
        el("input", { type: "text", id: "playlist-name-input", maxlength: "30", placeholder: "Name this playlist", autocomplete: "off", value: playlistDraft, oninput: event => { playlistDraft = event.target.value.slice(0, 30); } }),
        el("button", { type: "button", class: "party-btn ghost small", id: "save-playlist-btn", onclick: savePlaylist }, "Save playlist")
      ),
      savedPlaylists.length ? el("div", { class: "playlist-chips", "aria-label": "Saved playlists" },
        savedPlaylists.map(list => el("span", { class: "playlist-chip" },
          el("button", { type: "button", class: "playlist-chip-load", dataset: { focusKey: `load-list:${list.id}` }, onclick: () => applyPlaylist(list.id), title: `Load playlist ${list.name}: ${list.games.map(g => gameOf(g).title).join(", ")}` }, list.name),
          el("button", { type: "button", class: "playlist-chip-delete", dataset: { focusKey: `delete-list:${list.id}` }, "aria-label": `Delete playlist ${list.name}`, onclick: () => deletePlaylist(list) }, "×")
        ))
      ) : null
    );
    const slots = el("div", { class: "round-slots", id: "round-slots" },
      Array.from({ length: rounds }, (_, roundIndex) => {
        const current = setup.games[roundIndex] || "";
        const select = el("select", {
          class: "slot-select", "aria-label": `Game for round ${roundIndex + 1}`, dataset: { focusKey: `slot:${roundIndex}` },
          onchange: event => setSlot(roundIndex, event.target.value)
        },
          el("option", { value: "", disabled: true, selected: !current }, "Choose a game"),
          GAME_LIST.filter(game => playlistSet.has(game.id)).map(game => {
            const usedElsewhere = setup.games.some((id, index) => index !== roundIndex && id === game.id);
            return el("option", { value: game.id, disabled: usedElsewhere, selected: current === game.id }, `${game.title} · ${game.modeLabel}`);
          })
        );
        return el("label", { class: "round-slot" }, el("span", { class: "round-slot-label" }, `Round ${roundIndex + 1}`), select);
      })
    );
    const table = core.pointsTable(setup.players.length);
    return el("section", { class: "setup-card", "aria-labelledby": "setup-games-title" },
      el("div", { class: "card-head" },
        el("div", {}, el("p", { class: "party-kicker" }, "STEP 2"), el("h2", { id: "setup-games-title" }, "Games & playlist")),
        el("span", { class: "count-badge", id: "playlist-count" }, `${setup.playlist.length} of ${GAME_LIST.length} selected`)
      ),
      el("p", { class: "card-note" }, "Pick the games for your custom playlist. Then pick each round game or shuffle them at random."),
      playlistGames,
      savedRow,
      el("div", { class: "rounds-block" },
        el("div", { class: "rounds-head" },
          el("h3", {}, `${rounds} round${rounds === 1 ? "" : "s"}`),
          el("button", { type: "button", class: "party-btn secondary small", id: "randomize-games-btn", onclick: randomizeGames }, icon("shuffle"), el("span", {}, "Shuffle games"))
        ),
        slots,
        el("label", { class: "check-row" },
          el("input", { type: "checkbox", id: "random-rematch-toggle", checked: setup.randomGames, onchange: event => { setup.randomGames = event.target.checked; persistSetup(); } }),
          el("span", {}, "Shuffle games again for a rematch")
        )
      ),
      el("div", { class: "rules-card" },
        el("h3", {}, "How scoring works"),
        el("p", {}, "Every player plays each round game once. The game sends its real final score to the cup. The highest score wins the round."),
        el("div", { class: "points-scroll" },
          el("table", { class: "points-table" },
            el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Place"), table.map((_, index) => el("th", { scope: "col" }, core.placeLabel(index + 1))))),
            el("tbody", {}, el("tr", {}, el("th", { scope: "row" }, "Cup points"), table.map(points => el("td", {}, core.formatPoints(points)))))
          )
        ),
        el("p", { class: "rules-note" }, `Tied scores share the Cup points for the places they cover. With ${setup.players.length} players, two players tied for 1st share ${core.formatPoints((table[0] + table[1]) / 2)} points.`),
        el("h4", {}, "Final standings and tie-breakers"),
        el("ol", { class: "tiebreak-list" },
          el("li", {}, "Most Cup points"),
          el("li", {}, "More round wins (1st places)"),
          el("li", {}, "More 2nd places"),
          el("li", {}, "Better place in the final round"),
          el("li", {}, "Still level? Players share the place and the title.")
        ),
        el("p", { class: "rules-note" }, "The cup saves after every attempt. Close the page at any time and resume later.")
      )
    );
  }
  function renderLanding() {
    const root = $("screen-landing");
    if (!root) return;
    root.replaceChildren();
    const banner = landingResumeBanner();
    if (banner) root.append(banner);
    root.append(landingHero(), landingSteps(), el("div", { class: "setup-grid" }, setupPlayersCard(), setupGamesCard()));
    refreshSetupStatus();
  }
  function showLanding(focusBanner) {
    cleanupStage();
    stopConfetti();
    avatarPickerFor = null;
    setScreen("landing");
    renderLanding();
    if (focusBanner && $("resume-cup-btn")) {
      $("resume-cup-btn").scrollIntoView({ block: "center" });
      try { $("resume-cup-btn").focus({ preventScroll: true }); } catch { /* Focus is optional. */ }
    }
  }

  /* ---------- Tournament setup actions ---------- */
  async function startCup() {
    if (busy) return;
    const errors = setupErrors();
    if (errors.length) { refreshSetupStatus(); showToast(errors[0]); return; }
    if (active) {
      const replace = await confirmDialog({
        title: "Replace the saved cup?",
        text: active.phase === "podium" ? "The finished cup is already in your history. Starting a new cup clears the podium." : "A saved tournament is waiting. Starting a new cup will discard it.",
        confirmLabel: "Start new cup", cancelLabel: "Keep saved cup", danger: active.phase !== "podium"
      });
      if (!replace) return;
    }
    const used = new Set();
    const players = setup.players.map((player, index) => {
      const clean = core.normalizePlayer({ ...player, name: core.cleanText(player.name, 14) || `Player ${index + 1}` }, index);
      while (used.has(clean.id)) clean.id = core.makeId("p");
      used.add(clean.id);
      return clean;
    });
    setup.players = players;
    fillGames(setup, false);
    let created;
    try {
      created = core.createTournament({
        players,
        roundsCount: setup.roundsCount,
        games: setup.games,
        playlist: setup.playlist,
        randomGames: setup.randomGames,
        rng: Math.random
      });
    } catch (error) {
      showToast(error.message || "The cup setup is not valid.");
      return;
    }
    active = created;
    avatarPickerFor = null;
    persistSetup();
    persistActive();
    sound("turn");
    showStage();
    showToast(`Cup started! ${players.length} players · ${setup.roundsCount} rounds.`);
  }
  function resumeActive() {
    if (!active) return;
    active = core.normalizeActive(active);
    if (!active) {
      active = null;
      persistActive();
      showToast("The saved cup could not be read. Start a new cup instead.");
      showLanding();
      return;
    }
    persistActive();
    if (active.phase === "podium") { showPodium(); return; }
    sound("turn");
    showStage();
  }
  async function discardActiveConfirm() {
    if (!active) return;
    const ok = await confirmDialog({
      title: "Discard the saved cup?",
      text: "The current tournament progress will be removed. Finished cups in history stay.",
      confirmLabel: "Discard cup", cancelLabel: "Keep cup", danger: true
    });
    if (!ok) return;
    active = null;
    persistActive();
    showLanding();
  }
  async function exitPlayingConfirm() {
    if (!active || active.phase !== "playing") { exitToMenu(); return; }
    const player = core.currentPlayer(active);
    const ok = await confirmDialog({
      title: "Exit this attempt?",
      text: `${player ? player.name + "'s" : "This"} current attempt will not be scored. The cup stays saved, and this player can start again later. Use Finish early first to keep the score.`,
      confirmLabel: "Exit attempt", cancelLabel: "Keep playing", danger: true
    });
    if (!ok) return;
    exitToMenu();
  }
  function exitToMenu() {
    if (!active) { showLanding(); return; }
    if (active.phase === "playing") {
      active = core.normalizeActive(active);
      persistActive();
    }
    cleanupStage();
    sound("click");
    showLanding(true);
    showToast(active.phase === "podium" ? "Final podium saved." : "Cup saved. Your turn is waiting here when you return.");
  }

  /* ---------- Stage: shared pieces ---------- */
  function playerById(id) { return active.players.find(player => player.id === id) || { id, name: "Player", avatar: "🎮", color: "#d6ff64" }; }
  function stageHead() {
    const game = gameOf(active.games[active.round]);
    return el("div", { class: "stage-head" },
      el("div", { class: "stage-head-copy" },
        el("p", { class: "party-kicker" }, `ROUND ${active.round + 1} OF ${active.roundsCount} · ${active.players.length} PLAYERS`),
        el("h2", {}, game.title)
      ),
      el("button", { type: "button", class: "party-btn ghost small", id: "stage-exit-btn", onclick: exitToMenu }, "Save & exit")
    );
  }
  function scoreboardNode() {
    const rows = core.standings(active);
    const currentId = core.currentPlayer(active)?.id;
    const hasCompletedRound = active.roundPoints.some(bucket => Object.keys(bucket).length > 0);
    const list = el("ol", { class: "score-list" });
    for (const row of rows) {
      const result = active.results[active.round]?.[row.playerId];
      const waiting = active.phase === "pass" || active.phase === "result";
      list.append(el("li", { class: "score-row" + (row.place <= 3 ? " is-top" : "") + (row.shared ? " is-shared" : "") },
        el("span", { class: "score-place", "aria-label": core.placeLabel(row.place) + (row.shared ? " tied" : "") }, row.shared ? "=" + row.place : String(row.place)),
        el("span", { class: "score-avatar", style: { background: row.color }, "aria-hidden": "true" }, glyph(row.avatar)),
        el("span", { class: "score-name" }, row.name,
          hasCompletedRound && row.tiebreak ? el("small", {}, row.tiebreak.replace("Tie-breaker: ", "Tie-break: ")) : null),
        el("span", { class: "score-this", title: "Raw score in this round" }, result ? String(result.score) : (waiting && row.playerId === currentId ? "…" : "—")),
        el("strong", { class: "score-total" }, core.formatPoints(row.total))
      ));
    }
    return el("aside", { class: "scoreboard", "aria-label": "Live scoreboard" },
      el("div", { class: "scoreboard-head" }, el("h3", {}, "Live scoreboard"), el("span", {}, `Round ${active.round + 1} of ${active.roundsCount}`)),
      list,
      el("p", { class: "scoreboard-note" }, "Round score on the left · Cup points on the right. Ties share points.")
    );
  }
  function compactBoardNode() {
    const rows = core.standings(active);
    return el("div", { class: "compact-board", "aria-label": "Live standings" },
      el("span", { class: "compact-label" }, "Standings"),
      rows.map(row => el("span", { class: "compact-pill", style: { "--pc": row.color } },
        el("span", { "aria-hidden": "true" }, glyph(row.avatar)), ` ${row.name} · ${core.formatPoints(row.total)}`
      ))
    );
  }
  function attemptDots() {
    const order = core.roundOrder(active.players.map(p => p.id), active.round);
    return el("div", { class: "attempt-dots", role: "list", "aria-label": "Attempts in this round" },
      order.map((id, index) => {
        const player = playerById(id);
        const done = Boolean(active.results[active.round]?.[id]);
        const current = index === active.turn;
        const stateText = done ? "done" : current ? "up now" : "waiting";
        return el("span", {
          class: "attempt-dot" + (done ? " is-done" : "") + (current ? " is-current" : ""),
          style: { "--pc": player.color }, role: "listitem",
          title: `${player.name}: ${stateText}`, "aria-label": `${player.name}: ${stateText}`
        }, glyph(player.avatar), el("em", {}, done ? "✓" : String(index + 1)));
      })
    );
  }
  function focusWhenReady(node) {
    if (!node) return;
    setTimeout(() => { try { if (node.isConnected) node.focus({ preventScroll: true }); } catch { /* Focus is optional. */ } }, 60);
  }

  /* ---------- Stage: pass screen ---------- */
  function renderPass() {
    cleanupStage();
    stopConfetti();
    setScreen("stage");
    const root = $("screen-stage");
    root.replaceChildren();
    const player = core.currentPlayer(active);
    if (!player) { showLanding(); return; }
    const game = gameOf(active.games[active.round]);
    const total = active.players.length;
    const table = core.pointsTable(total);
    const firstOfRound = active.turn === 0;
    const card = el("section", { class: "pass-card", style: { "--player-color": player.color } },
      el("p", { class: "party-kicker" }, `ROUND ${active.round + 1} OF ${active.roundsCount} · ${game.title.toUpperCase()} · ${game.modeLabel.toUpperCase()}`),
      firstOfRound ? el("p", { class: "round-intro" }, `New round · ${game.title}. Everyone plays once. Highest score wins the round.`) : null,
      el("div", { class: "pass-avatar", style: { background: player.color }, "aria-hidden": "true" }, glyph(player.avatar)),
      el("p", { class: "pass-label" }, "Pass the device to"),
      el("h2", { class: "pass-name", id: "pass-player-name" }, player.name),
      el("p", { class: "pass-attempt" }, `Attempt ${active.turn + 1} of ${total} this round`),
      attemptDots(),
      el("div", { class: "pass-game" },
        el("img", { src: game.cover, alt: "", width: "84", height: "84" }),
        el("div", { class: "pass-game-copy" },
          el("strong", {}, `${game.title} · ${game.modeLabel}`),
          el("p", {}, game.how),
          el("p", { class: "pass-controls" }, game.controls)
        )
      ),
      el("p", { class: "pass-rule" }, `Cup points this round: ${table.map((points, index) => `${core.placeLabel(index + 1)} ${core.formatPoints(points)}`).join(" · ")}. Ties share the points.`),
      el("button", {
        type: "button", class: "party-btn primary xl pass-start", id: "pass-start-btn",
        onclick: beginTurn, "aria-label": `Start ${player.name}'s turn`
      }, `Start ${player.name}'s turn`),
      el("p", { class: "pass-note" }, "Only one player plays at a time. Tap the button when the device is in the right hands. The game starts right away.")
    );
    const layout = el("div", { class: "stage-layout" },
      el("div", { class: "stage-main" }, card),
      scoreboardNode()
    );
    root.append(stageHead(), layout);
    focusWhenReady($("pass-start-btn"));
  }
  function beginTurn() {
    if (busy || !active || active.phase !== "pass") return;
    busy = true;
    const token = core.makeToken();
    const outcome = core.beginAttempt(active, token);
    busy = false;
    if (!outcome.ok) {
      showToast("That turn could not start. Try again.");
      renderStage();
      return;
    }
    persistActive();
    sound("click");
    renderStage();
  }

  /* ---------- Stage: playing screen and game bridge ---------- */
  function gameUrl(game, state, player) {
    const params = new URLSearchParams({
      tgParty: state.turnToken,
      tgMode: game.mode,
      tgPlayer: core.cleanText(player.name, 16),
      tgColor: player.color,
      tgRound: String(state.round + 1)
    });
    return `${game.page}?${params.toString()}`;
  }
  function buildGameFrame(game, player, url) {
    const frame = el("iframe", {
      class: "play-frame", id: "party-game-frame",
      title: `${game.title} for ${player.name}`,
      src: url,
      allow: "autoplay; fullscreen; gamepad",
      sandbox: "allow-scripts allow-same-origin allow-pointer-lock"
    });
    return frame;
  }
  function loadingContent() {
    return [
      el("span", { class: "spinner", "aria-hidden": "true" }),
      el("strong", {}, `Loading ${gameOf(active?.games[active?.round]).title}…`),
      el("span", {}, "The game starts as soon as it is ready.")
    ];
  }
  function showPlayError(message) {
    playError = message;
    const overlay = $("play-loading");
    if (!overlay) return;
    overlay.hidden = false;
    overlay.classList.add("is-error");
    overlay.replaceChildren(
      el("strong", {}, "The game did not start"),
      el("span", {}, message),
      el("div", { class: "play-error-actions" },
        el("button", { type: "button", class: "party-btn secondary small", id: "play-reload-btn", onclick: reloadFrame }, "Reload game"),
        el("button", { type: "button", class: "party-btn ghost small", id: "play-zero-btn", onclick: finishWithZero }, "Finish with 0")
      )
    );
  }
  function mountPlaying() {
    cleanupStage();
    stopConfetti();
    setScreen("stage");
    const root = $("screen-stage");
    root.replaceChildren();
    const player = core.currentPlayer(active);
    const game = gameOf(active.games[active.round]);
    if (!player || !game.page) { showLanding(); return; }
    const total = active.players.length;
    const bar = el("div", { class: "play-bar" },
      el("div", { class: "play-who" },
        el("span", { class: "mini-avatar", style: { background: player.color }, "aria-hidden": "true" }, glyph(player.avatar)),
        el("div", { class: "play-who-copy" },
          el("strong", {}, `${player.name}'s turn`),
          el("span", {}, `Round ${active.round + 1} of ${active.roundsCount} · ${game.title} · Attempt ${active.turn + 1} of ${total}`)
        )
      ),
      el("div", { class: "play-actions" },
        el("button", { type: "button", class: "party-btn ghost small", id: "play-restart-btn", onclick: restartAttempt }, "Restart"),
        el("button", { type: "button", class: "party-btn ghost small", id: "play-finish-btn", onclick: finishEarlyConfirm }, "Finish early"),
        el("button", { type: "button", class: "party-btn ghost small", id: "play-exit-btn", onclick: exitPlayingConfirm }, "Exit")
      )
    );
    iframeEl = buildGameFrame(game, player, gameUrl(game, active, player));
    const loading = el("div", { class: "play-loading", id: "play-loading" }, loadingContent());
    const wrap = el("div", { class: "play-frame-wrap", id: "play-frame-wrap" }, loading, iframeEl);
    const layout = el("div", { class: "stage-layout is-playing" },
      el("div", { class: "stage-main" }, bar, compactBoardNode(), el("div", { class: "play-stage" }, wrap)),
      scoreboardNode()
    );
    root.append(layout);
    loadingTimer = setTimeout(() => {
      if (screen === "stage" && active && active.phase === "playing" && !gameReady) {
        showPlayError("The game is taking too long to load. Check your connection, then reload it.");
      }
    }, 12000);
  }
  function reloadFrame() {
    if (!active || active.phase !== "playing") return;
    const player = core.currentPlayer(active);
    const game = gameOf(active.games[active.round]);
    const wrap = $("play-frame-wrap");
    if (!player || !wrap) { renderStage(); return; }
    cleanupStage();
    const loading = el("div", { class: "play-loading", id: "play-loading" }, loadingContent());
    iframeEl = buildGameFrame(game, player, gameUrl(game, active, player));
    wrap.replaceChildren(loading, iframeEl);
    loadingTimer = setTimeout(() => {
      if (screen === "stage" && active && active.phase === "playing" && !gameReady) {
        showPlayError("The game is taking too long to load. Check your connection, then reload it.");
      }
    }, 12000);
  }
  async function restartAttempt() {
    if (!active || active.phase !== "playing") return;
    const player = core.currentPlayer(active);
    const ok = await confirmDialog({
      title: "Restart this attempt?",
      text: `The current score for ${player.name}'s turn will be lost. The same game starts again from zero.`,
      confirmLabel: "Restart attempt", cancelLabel: "Keep playing"
    });
    if (!ok || !active || active.phase !== "playing") return;
    sound("click");
    reloadFrame();
  }
  async function finishEarlyConfirm() {
    if (!active || active.phase !== "playing" || !iframeEl) return;
    const player = core.currentPlayer(active);
    const ok = await confirmDialog({
      title: "Finish this attempt early?",
      text: `${player.name}'s current score in ${gameOf(active.games[active.round]).title} will be sent to the cup. You cannot undo this.`,
      confirmLabel: "Finish and send score", cancelLabel: "Keep playing"
    });
    if (!ok || !active || active.phase !== "playing" || !iframeEl) return;
    try { iframeEl.contentWindow.postMessage({ type: "turbogames:party-finish", token: active.turnToken }, "*"); } catch { /* Frame may be reloading. */ }
    clearTimeout(finishTimer);
    finishTimer = setTimeout(() => {
      if (active && active.phase === "playing" && screen === "stage") {
        showToast("The game did not answer. Use Reload or Finish with 0.");
      }
    }, 3500);
  }
  async function finishWithZero() {
    if (!active || active.phase !== "playing") return;
    const ok = await confirmDialog({
      title: "Record 0 for this attempt?",
      text: "Use this only if the game will not start. The turn ends with a score of 0 and the cup continues.",
      confirmLabel: "Record 0", cancelLabel: "Try again", danger: true
    });
    if (!ok || !active || active.phase !== "playing") return;
    const result = core.acceptResult(active, {
      token: active.turnToken,
      gameId: active.games[active.round],
      score: 0, won: false, time: 0, message: "Game did not load — 0 points."
    });
    if (!result.accepted) return;
    clearTimeout(loadingTimer);
    clearTimeout(finishTimer);
    persistActive();
    cleanupStage();
    sound("result");
    renderStage();
  }
  function handleGameMessage(message) {
    if (!message || typeof message !== "object") return;
    if (message.type === "turbogames:party-ready") {
      if (!iframeEl || !active || active.phase !== "playing") return;
      if (message.token !== active.turnToken) return;
      gameReady = true;
      clearTimeout(loadingTimer);
      const overlay = $("play-loading");
      if (overlay) overlay.hidden = true;
      try { iframeEl.focus(); iframeEl.contentWindow.focus(); } catch { /* Focus is optional. */ }
      return;
    }
    if (message.type === "turbogames:party-result") {
      if (!iframeEl || !active || active.phase !== "playing") return;
      if (message.gameId !== active.games[active.round]) return;
      const outcome = core.acceptResult(active, message);
      if (!outcome.accepted) return; // Duplicate, stale or wrong-game results are ignored.
      clearTimeout(loadingTimer);
      clearTimeout(finishTimer);
      persistActive();
      cleanupStage();
      sound("result");
      renderStage();
    }
  }

  /* ---------- Stage: result screens ---------- */
  function renderResult() {
    cleanupStage();
    stopConfetti();
    setScreen("stage");
    const root = $("screen-stage");
    root.replaceChildren();
    const player = core.currentPlayer(active);
    const game = gameOf(active.games[active.round]);
    const entry = player ? active.results[active.round]?.[player.id] : null;
    if (!player || !entry) { showLanding(); return; }
    const done = active.players.filter(p => active.results[active.round]?.[p.id]).length;
    const last = done === active.players.length;
    const card = el("section", { class: "result-card", style: { "--player-color": player.color } },
      el("p", { class: "party-kicker" }, `ROUND ${active.round + 1} OF ${active.roundsCount} · ${game.title.toUpperCase()} · ATTEMPT ${active.turn + 1} OF ${active.players.length}`),
      el("div", { class: "result-avatar", style: { background: player.color }, "aria-hidden": "true" }, glyph(player.avatar)),
      el("h2", {}, `${player.name}'s score`),
      el("div", { class: "result-score" }, el("strong", { id: "result-score" }, String(entry.score)), el("span", {}, "points")),
      entry.message ? el("p", { class: "result-message" }, entry.message) : null,
      el("p", { class: "result-note" }, last
        ? `All ${active.players.length} players have played ${game.title}. Round points are ready.`
        : `${done} of ${active.players.length} attempts done this round. Cup points are awarded when everyone finishes the round.`),
      el("button", { type: "button", class: "party-btn primary xl", id: "result-continue-btn", onclick: continueFromResult }, last ? "See round results" : "Continue")
    );
    root.append(stageHead(), el("div", { class: "stage-layout" }, el("div", { class: "stage-main" }, card), scoreboardNode()));
    focusWhenReady($("result-continue-btn"));
  }
  function continueFromResult() {
    if (busy || !active || active.phase !== "result") return;
    busy = true;
    const btn = $("result-continue-btn");
    if (btn) btn.disabled = true;
    const outcome = core.advanceFromResult(active);
    busy = false;
    if (!outcome.ok) {
      if (btn) btn.disabled = false;
      showToast("The next turn could not start. Reload the page if this repeats.");
      return;
    }
    persistActive();
    sound(outcome.roundComplete ? "round" : "turn");
    renderStage();
  }
  function renderRoundResult() {
    cleanupStage();
    stopConfetti();
    setScreen("stage");
    const root = $("screen-stage");
    root.replaceChildren();
    const game = gameOf(active.games[active.round]);
    const entryId = id => active.results[active.round]?.[id]?.score;
    const ranking = core.scoreRound(active.results[active.round] || {}, active.players.map(p => p.id));
    const winners = ranking.filter(row => row.rank === 1).map(row => playerById(row.playerId));
    const last = active.round + 1 >= active.roundsCount;
    const list = el("ol", { class: "round-list" });
    for (const row of ranking) {
      const player = playerById(row.playerId);
      list.append(el("li", { class: "round-row" + (row.rank === 1 ? " is-winner" : "") + (row.tied ? " is-tied" : ""), dataset: { player: player.id } },
        el("span", { class: "round-place" }, `${row.tied ? "=" : ""}${row.rank}`),
        el("span", { class: "score-avatar", style: { background: player.color }, "aria-hidden": "true" }, glyph(player.avatar)),
        el("span", { class: "round-name" }, player.name,
          row.tied ? el("small", {}, row.rank === 1 ? "Tied for 1st" : "Tied") : null),
        el("span", { class: "round-raw" }, el("strong", {}, String(entryId(player.id))), " pts"),
        el("span", { class: "round-cup" }, el("strong", {}, "+" + core.formatPoints(row.points)), " cup pts")
      ));
    }
    const winnersText = winners.length === 1 ? winners[0].name : winners.map(w => w.name).join(" & ");
    const card = el("section", { class: "round-card" },
      el("p", { class: "party-kicker" }, `ROUND ${active.round + 1} OF ${active.roundsCount} COMPLETE`),
      el("h2", {}, `${game.title} results`),
      el("p", { class: "round-winner" }, icon("trophy"), el("span", {}, winners.length === 1 ? `Round winner: ${winnersText}` : `Round winners: ${winnersText}`)),
      list,
      el("p", { class: "rules-note" }, "Tied scores share the Cup points for the places they cover. Every player has one score in this round."),
      el("button", { type: "button", class: "party-btn primary xl", id: "round-next-btn", onclick: continueFromRound },
        last ? "See final podium" : `Next: round ${active.round + 2} · ${gameOf(active.games[active.round + 1]).title}`)
    );
    root.append(stageHead(), el("div", { class: "stage-layout" }, el("div", { class: "stage-main" }, card), scoreboardNode()));
    focusWhenReady($("round-next-btn"));
  }
  function ensureHistory() {
    if (!active || active.phase !== "podium") return null;
    const record = active.historyId ? history.find(item => item.id === active.historyId) : null;
    if (record) return record;
    // A saved history id that is no longer in the list was deleted on purpose.
    // Never add that finished cup back when the podium renders again.
    if (active.historyId) return null;
    const created = core.createHistoryRecord(active);
    if (!created) return null;
    active.historyId = created.id;
    persistActive();
    history = core.normalizeHistory([created, ...history]);
    persistHistory();
    syncTopActions();
    return created;
  }
  function continueFromRound() {
    if (busy || !active || active.phase !== "round-result") return;
    busy = true;
    const btn = $("round-next-btn");
    if (btn) btn.disabled = true;
    const outcome = core.advanceFromRound(active);
    busy = false;
    if (!outcome.ok) {
      if (btn) btn.disabled = false;
      showToast("The next round could not start. Reload the page if this repeats.");
      return;
    }
    if (outcome.phase === "podium") {
      persistActive();
      ensureHistory();
      showPodium();
    } else {
      persistActive();
      sound("turn");
      renderStage();
    }
  }
  function renderStage() {
    if (!active) { showLanding(); return; }
    if (active.phase === "podium") { showPodium(); return; }
    if (active.phase === "pass") { renderPass(); return; }
    if (active.phase === "playing") { mountPlaying(); return; }
    if (active.phase === "result") { renderResult(); return; }
    if (active.phase === "round-result") { renderRoundResult(); return; }
    showLanding();
  }
  function showStage() {
    if (!active) { showLanding(); return; }
    if (active.phase === "podium") { showPodium(); return; }
    renderStage();
    window.scrollTo(0, 0);
  }

  /* ---------- Podium ---------- */
  function finalTable(rows) {
    const body = el("tbody");
    rows.forEach(row => {
      body.append(el("tr", { class: row.place === 1 ? "is-champion" : "" },
        el("td", { class: "place-cell" }, el("span", { class: "place-pill place-" + Math.min(3, row.place) }, `${row.shared ? "=" : ""}${core.placeLabel(row.place)}`)),
        el("td", {}, el("span", { class: "table-player" },
          el("span", { class: "score-avatar", style: { background: row.color }, "aria-hidden": "true" }, glyph(row.avatar)),
          el("span", {}, el("strong", {}, row.name), row.tiebreak ? el("small", {}, row.tiebreak) : null)
        )),
        el("td", { class: "num-cell" }, String(row.wins)),
        el("td", { class: "num-cell total-cell" }, core.formatPoints(row.total))
      ));
    });
    return el("div", { class: "table-scroll" },
      el("table", { class: "final-table" },
        el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Place"), el("th", { scope: "col" }, "Player"), el("th", { scope: "col" }, "Round wins"), el("th", { scope: "col" }, "Cup points"))),
        body
      )
    );
  }
  function podiumSteps(rows) {
    const groups = new Map();
    for (const row of rows) {
      if (!groups.has(row.place)) groups.set(row.place, []);
      groups.get(row.place).push(row);
    }
    const order = [2, 1, 3].filter(place => groups.has(place));
    const steps = el("div", { class: "podium-steps", role: "img", "aria-label": `Podium: ${rows.slice(0, 3).map(r => `${core.placeLabel(r.place)} ${r.name}`).join(", ")}` });
    for (const place of order) {
      const group = groups.get(place);
      const people = el("div", { class: "podium-people" });
      for (const row of group) {
        people.append(el("div", { class: "podium-person", style: { "--pc": row.color } },
          el("div", { class: "podium-avatar", style: { background: row.color } },
            place === 1 ? el("span", { class: "podium-crown", "aria-hidden": "true" }, icon("crown")) : null,
            el("span", { class: "podium-emoji", "aria-hidden": "true" }, glyph(row.avatar))
          ),
          el("strong", { class: "podium-name" }, row.name),
          el("span", { class: "podium-points" }, `${core.formatPoints(row.total)} pts`)
        ));
      }
      const delay = place === 1 ? "0.38s" : place === 2 ? "0.18s" : "0.04s";
      steps.append(el("div", { class: `podium-step place-${place}`, dataset: { place: String(place) }, style: { "--delay": delay } },
        people,
        el("div", { class: "podium-block" },
          el("span", { class: `podium-medal medal-${place}`, "aria-hidden": "true" }, String(place)),
          el("span", { class: "podium-place" }, core.placeLabel(place)),
          el("span", { class: "podium-names" }, group.map(g => g.name).join(" & "))
        )
      ));
    }
    return steps;
  }
  function renderPodium() {
    cleanupStage();
    setScreen("podium");
    const root = $("screen-podium");
    root.replaceChildren();
    if (!active || active.phase !== "podium") { showLanding(); return; }
    ensureHistory();
    const rows = core.standings(active);
    const champions = rows.filter(row => row.place === 1);
    const names = champions.map(row => row.name);
    const title = champions.length === 1 ? `${names[0]} wins the Party Cup!` : `${names.join(" & ")} share the Party Cup!`;
    const sub = champions.length === 1
      ? `Champion with ${core.formatPoints(champions[0].total)} Cup points after ${active.roundsCount} rounds.`
      : `Level after every tie-breaker with ${core.formatPoints(champions[0].total)} Cup points each.`;
    const gamesLine = active.games.map((id, index) => `R${index + 1} ${gameOf(id).title}`).join(" · ");
    root.append(
      el("section", { class: "podium-hero" },
        el("p", { class: "party-kicker" }, `FINAL PODIUM · ${active.roundsCount} ROUNDS · ${active.players.length} PLAYERS`),
        el("h1", { class: "podium-title", id: "podium-title", tabindex: "-1" }, title),
        el("p", { class: "podium-sub" }, sub),
        podiumSteps(rows),
        el("p", { class: "podium-games" }, gamesLine),
        el("div", { class: "podium-actions" },
          el("button", { type: "button", class: "party-btn primary xl", id: "rematch-btn", onclick: () => rematch("setting") }, active.randomGames ? "Rematch · new games" : "Rematch · same games"),
          el("button", { type: "button", class: "party-btn secondary xl", id: "rematch-new-btn", onclick: () => rematch(active.randomGames ? "same" : "new") }, active.randomGames ? "Rematch · same games" : "Rematch · new games"),
          el("button", { type: "button", class: "party-btn ghost", id: "new-cup-btn", onclick: backToSetupFromPodium }, "Change setup")
        ),
        el("p", { class: "podium-rematch-note" }, active.randomGames
          ? "A rematch keeps the same players. The first button picks new games at random from your playlist; the second keeps the same games."
          : "A rematch keeps the same players. The first button keeps the same games; the second picks new games at random from your playlist.")
      ),
      el("section", { class: "final-section", "aria-labelledby": "final-standings-title" },
        el("h2", { id: "final-standings-title" }, "Final standings"),
        finalTable(rows),
        el("p", { class: "rules-note" }, "Tie-breakers: Cup points, then round wins, then 2nd places, then the final round place. Players still level share the place and the title.")
      )
    );
    sound("win");
    startConfetti(7000);
    window.scrollTo(0, 0);
    focusWhenReady($("podium-title"));
  }
  function showPodium() {
    if (!active || active.phase !== "podium") { showLanding(); return; }
    renderPodium();
  }
  function rematch(choice) {
    if (!active || active.phase !== "podium") return;
    const mode = choice === "same" || choice === "new" ? choice : (active.randomGames ? "new" : "same");
    const previousId = active.id;
    const previousGames = active.games.slice();
    const options = mode === "new"
      ? { newGames: true, randomGames: true, rng: Math.random }
      : { newGames: false, randomGames: false, rng: Math.random };
    const next = core.createRematch(active, options);
    if (!next || next.id === previousId) { showToast("A rematch could not be created. Use Change setup."); return; }
    const changed = next.games.some((game, index) => game !== previousGames[index]);
    active = next;
    persistActive();
    sound("turn");
    showStage();
    showToast(changed ? "Rematch started with new games from your playlist." : "Rematch started with the same games.");
  }
  function backToSetupFromPodium() {
    active = null;
    persistActive();
    sound("click");
    showLanding();
  }

  /* ---------- History ---------- */
  function historyCard(record) {
    const championText = record.champions.map(id => record.players.find(p => p.id === id)?.name || "Champion").join(" & ");
    const championAvatars = record.champions.map(id => record.players.find(p => p.id === id) || { avatar: "🎮", color: "#24344c" });
    const top = record.standings.slice(0, 3);
    const matrixBody = el("tbody");
    for (const row of record.standings) {
      matrixBody.append(el("tr", {},
        el("td", {}, el("span", { class: "table-player" },
          el("span", { class: "score-avatar", style: { background: row.color }, "aria-hidden": "true" }, glyph(row.avatar)),
          el("strong", {}, row.name)
        )),
        record.games.map((_, roundIndex) => {
          const entry = record.results[roundIndex]?.[row.playerId];
          const cup = record.roundPoints[roundIndex]?.[row.playerId];
          return el("td", { class: "num-cell" },
            el("strong", {}, entry ? String(entry.score) : "—"),
            el("small", {}, `+${core.formatPoints(cup || 0)}`)
          );
        }),
        el("td", { class: "num-cell total-cell" }, core.formatPoints(row.total))
      ));
    }
    return el("article", { class: "history-card", dataset: { history: record.id } },
      el("header", { class: "history-head" },
        el("div", { class: "history-champ" },
          el("span", { class: "history-champ-avatar", "aria-hidden": "true" }, championAvatars.map(player => avatarChip(player.avatar, player.color))),
          el("div", {},
            el("p", { class: "party-kicker" }, `${record.roundsCount}-ROUND CUP · ${record.players.length} PLAYERS`),
            el("h3", {}, record.champions.length > 1 ? `Champions: ${championText}` : `Champion: ${championText}`),
            el("span", { class: "history-date" }, formatDate(record.finishedAt))
          )
        ),
        el("button", { type: "button", class: "party-btn ghost small", "aria-label": `Delete cup from ${formatDate(record.finishedAt)}`, onclick: () => deleteHistory(record) }, "Delete")
      ),
      el("div", { class: "history-games" }, record.games.map((id, index) => el("span", { class: "history-game-chip" }, `R${index + 1} · ${gameOf(id).title}`))),
      el("div", { class: "history-top" }, top.map(row => el("span", { class: "history-top-row", style: { "--pc": row.color } },
        el("span", { class: `history-medal medal-${Math.min(3, row.place)}`, "aria-hidden": "true" }, String(row.place)),
        el("span", { class: "score-avatar", style: { background: row.color }, "aria-hidden": "true" }, glyph(row.avatar)),
        el("strong", {}, row.name),
        el("span", {}, `${core.formatPoints(row.total)} pts${row.shared ? " · tied" : ""}`)
      ))),
      el("details", { class: "history-details" },
        el("summary", {}, "Full results"),
        el("div", { class: "table-scroll" },
          el("table", { class: "history-table" },
            el("thead", {}, el("tr", {},
              el("th", { scope: "col" }, "Player"),
              record.games.map((_, index) => el("th", { scope: "col" }, `R${index + 1}`)),
              el("th", { scope: "col" }, "Total")
            )),
            matrixBody
          )
        ),
        el("p", { class: "rules-note" }, "Each cell shows the raw game score and the Cup points earned in that round.")
      )
    );
  }
  async function deleteHistory(record) {
    if (!record) return;
    const ok = await confirmDialog({
      title: "Remove this cup from history?",
      text: "Its scores and full results will be removed from this browser. Your current setup and any other saved cups stay as they are.",
      confirmLabel: "Remove cup", cancelLabel: "Keep cup", danger: true
    });
    if (!ok) return;
    history = history.filter(item => item.id !== record.id);
    if (active && active.phase === "podium" && active.historyId === record.id) {
      active.historyId = "removed";
      persistActive();
    }
    persistHistory();
    syncTopActions();
    renderHistory();
    showToast("Cup removed from history.");
  }
  function startSetupFromHistory() {
    showLanding(false);
    setTimeout(() => {
      const input = document.querySelector(".name-input");
      const card = document.querySelector(".setup-grid");
      if (card) try { card.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" }); } catch {}
      if (input) try { input.focus({ preventScroll: true }); } catch { /* Focus is optional. */ }
    }, 80);
  }
  function renderHistory() {
    setScreen("history");
    const root = $("screen-history");
    root.replaceChildren();
    root.append(el("div", { class: "history-head-row" },
      el("div", {}, el("p", { class: "party-kicker" }, "THIS BROWSER"), el("h1", { id: "history-title", tabindex: "-1" }, "Tournament history"))
    ));
    if (!history.length) {
      root.append(el("section", { class: "history-empty" },
        el("strong", {}, "No finished cups yet."),
        el("p", {}, "Finish a 3-round or 5-round cup and it will appear here with every score, ready for a rematch."),
        el("button", { type: "button", class: "party-btn primary", id: "history-setup-btn", onclick: startSetupFromHistory }, "Set up a cup")
      ));
      focusWhenReady($("history-title"));
      return;
    }
    root.append(el("div", { class: "history-list" }, history.map(historyCard)));
    focusWhenReady($("history-title"));
  }
  function goBackFromHistory() {
    if (historyReturn === "podium" && active && active.phase === "podium") { showPodium(); return; }
    if (historyReturn === "stage" && active) {
      if (active.phase === "podium") showPodium();
      else showStage();
      return;
    }
    showLanding(Boolean(active && active.phase !== "podium"));
  }
  function showHistory() {
    if (screen !== "history") historyReturn = screen === "stage" && active ? "stage" : (screen === "podium" ? "podium" : "landing");
    cleanupStage();
    stopConfetti();
    renderHistory();
    window.scrollTo(0, 0);
  }

  /* ---------- Events and boot ---------- */
  window.addEventListener("message", event => {
    if (!iframeEl || event.source !== iframeEl.contentWindow) return;
    handleGameMessage(event.data);
  });
  function boot() {
    const historyBtn = $("party-history-btn");
    if (historyBtn) historyBtn.addEventListener("click", () => {
      if (screen === "history") { sound("click"); goBackFromHistory(); return; }
      if (screen === "stage" && active && active.phase === "playing") return;
      sound("click");
      showHistory();
    });
    const soundBtn = $("party-sound-btn");
    if (soundBtn) soundBtn.addEventListener("click", () => {
      prefs.sound = !prefs.sound;
      persistPrefs();
      syncTopActions();
      if (prefs.sound) sound("click");
    });
    syncTopActions();
    showLanding();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
