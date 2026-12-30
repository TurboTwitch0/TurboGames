// Some archived launchers post messages with the opaque frame origin ("null"),
// which the browser rejects. Normalize that target while keeping origin checks.
(() => {
  if (window.__turboPostMessagePatched) return;
  window.__turboPostMessagePatched = true;
  const native = window.postMessage;
  if (typeof native !== "function") return;
  window.postMessage = function (message, targetOrigin, ...rest) {
    if (targetOrigin === "null" || targetOrigin === null) targetOrigin = "*";
    return native.call(this, message, targetOrigin, ...rest);
  };
})();
(function startLibrary() {
  "use strict";
  // A deferred script can still execute when an earlier download failed.
  // Let the page restore the missing dependency before binding any controls.
  if (!window.TURBO_CATALOG?.length || !window.TurboGameCategories || !window.TurboSourceRecovery) {
    document.addEventListener("turbo:dependencies", startLibrary, { once: true });
    return;
  }
  document.documentElement.dataset.libraryStarted = "true";
  const items = window.TURBO_CATALOG;
  const gameCategories = window.TurboGameCategories;
  const allowedGenres = new Set(gameCategories.categories.map(category => category.id));
  const genresById = new Map(items.map(item => [item.id, Array.isArray(item.genreHints) ? item.genreHints.filter(id => allowedGenres.has(id)) : gameCategories.genresFor(item)]));
  const fallbackCover = item => window.TurboCoverArt?.coverFor(item, genresById.get(item.id)?.[0] || "arcade") || "assets/fallback-cover.svg";
  const coverSource = item => item.imageType === "illustrated" || !item.image ? fallbackCover(item) : item.image;
  const boxedCovers = new Set(["library-source/flash/clpottyracers.html", "library-source/flash/clpottyracers2.html"]);
  function fitCover(image, item) {
    image.classList.toggle("is-contained", item?.imageFit === "contain");
    image.classList.toggle("is-letterboxed", boxedCovers.has(item?.id));
  }
  const genreNames = new Map(gameCategories.categories.map(genre => [genre.id, genre.label]));
  const genreButtons = [];
  let genre = "all";
  const byId = new Map(items.map(item => [item.id, item]));
  const newGames = items.filter(item => item.isNew);
  const newLocalGames = newGames.filter(item => item.source.startsWith("games/") && !item.externalUrl);
  const starterIds = new Set(["library-source/html5-games/cl2048.html", "library-source/html5-games/clhextris.html", "library-source/html5-games/clblockblast.html", "library-source/flash/clrun.html", "library-source/flash/clbloons.html", "orbit-breaker", "little-match", ...newLocalGames.map(item => item.id)]);
  const starterRank = new Map([...starterIds].map((id, index) => [id, index]));
  const popularRank = new Map([
    "realmz-io",
    "library-source/flash/clrun.html",
    "library-source/html5-games/clbasketrandom.html",
    "skyline-sprint",
    "pulsar-hockey",
    "library-source/html5-games/clescaperoad-2.html",
    "library-source/flash/clbloons.html",
    "glow-circuit",
    "library-source/html5-games/cldrivemady.html",
    "pocket-putt",
    "stack-shift",
    "beat-harbor",
    "luma-relay",
    "gravity-garden"
  ].map((id, index) => [id, index]));
  const search = document.querySelector("#search");
  const grid = document.querySelector("#game-grid");
  const empty = document.querySelector("#empty-state");
  const count = document.querySelector("#result-count");
  const catalogTitleNode = document.querySelector("#catalog-title");
  const starterNoteNode = document.querySelector("#starter-note");
  const emptyIconNode = document.querySelector("#empty-icon");
  const emptyTitleNode = document.querySelector("#empty-title");
  const emptyDescriptionNode = document.querySelector("#empty-description");
  const clearSearchNode = document.querySelector("#clear-search");
  const quickSearchesNode = document.querySelector("#quick-searches");
  const activeFiltersNode = document.querySelector("#active-filters");
  const filterSummaryNode = document.querySelector("#filter-summary");
  const searchAllResultsNode = document.querySelector("#search-all-results");
  const mobileFilterResultsNode = document.querySelector("#mobile-filter-results");
  const applyMobileFiltersNode = document.querySelector("#apply-mobile-filters");
  const resetMobileFiltersNode = document.querySelector("#reset-mobile-filters");
  const mobileFilterCountNode = document.querySelector("#mobile-filter-count");
  const dataSaver = () => {
    const connection = navigator.connection;
    return Boolean(connection?.saveData || document.documentElement.dataset.dataSaver === "on"
      || document.documentElement.dataset.lowpower === "on"
      || /(^|-)2g$/.test(connection?.effectiveType || ""));
  };
  const imageQuality = () => {
    const value = document.documentElement.dataset.imageQuality;
    return ["high", "balanced", "low"].includes(value) ? value : "high";
  };
  const compactCover = source => /\.(?:webp|jpe?g|png)(?:[?#].*)?$/i.test(source)
    ? source.replace(/\.(?:webp|jpe?g|png)([?#].*)?$/i, "-360.webp$1") : "";
  const coverImageSource = (item, quality = imageQuality()) => {
    const source = coverSource(item);
    const compact = compactCover(source);
    return compact && (quality === "low" || dataSaver()) ? compact : source;
  };
  const COVER_SIZES = "(max-width: 520px) 46vw, (max-width: 760px) 31vw, 190px";
  function addResponsiveCover(image, source, sizes = COVER_SIZES) {
    const compact = compactCover(source);
    if (!compact) { image.removeAttribute("srcset"); image.removeAttribute("sizes"); return; }
    const quality = imageQuality();
    if (dataSaver() || quality === "low") {
      image.removeAttribute("srcset");
      image.removeAttribute("sizes");
      image.src = compact;
    } else if (quality === "balanced") {
      image.srcset = `${compact} 360w`;
      image.sizes = "360px";
    } else {
      image.srcset = `${compact} 360w, ${source} 384w`;
      image.sizes = sizes;
    }
  }
  function performanceOriginal(item) {
    try {
      if (window.TurboPerformanceCore?.supportsCanvasControls) return window.TurboPerformanceCore.supportsCanvasControls(item);
    } catch { /* Use the local rule below. */ }
    return Boolean(item && (item.playerAssets === "arcade" || item.id === "orbit-breaker"
      || /^library-source\/html5-games\/tgo-[a-z0-9-]+\.html$/i.test(String(item.id || ""))));
  }
  function performanceFrameConfig() {
    const d = document.documentElement.dataset;
    const graphics = ["low", "medium", "high"].includes(d.gameGraphics) ? d.gameGraphics : "high";
    const audio = ["minimal", "balanced", "full"].includes(d.audioPerf) ? d.audioPerf : "balanced";
    return {
      preset: d.perfPreset || "balanced",
      frameLimit: d.frameLimit === "30" ? 30 : d.frameLimit === "60" ? 60 : 0,
      graphics,
      qualityScale: graphics === "low" ? 0.6 : graphics === "medium" ? 0.8 : 1,
      particles: ["full", "reduced", "off"].includes(d.particles) ? d.particles : "full",
      particleRate: d.particles === "off" ? 0 : d.particles === "reduced" ? 0.5 : 1,
      reducedMotion: d.reducedMotion === "on",
      backgroundPause: d.bgPause !== "off",
      audio,
      maxVoices: audio === "minimal" ? 2 : audio === "balanced" ? 8 : 0
    };
  }
  const tabs = [...document.querySelectorAll(".tab")];
  const dialog = document.querySelector("#game-dialog");
  const playerSurface = document.querySelector("#player-surface");
  let frame = document.querySelector("#game-frame");
  const dialogTitle = document.querySelector("#dialog-title");
  const playerStatus = document.querySelector("#player-status");
  const saveTip = document.createElement("span");
  saveTip.id = "player-tip";
  saveTip.setAttribute("role", "status");
  dialogTitle.after(saveTip);
  const openTab = document.querySelector("#open-game-tab");
  const gameSandbox = "allow-scripts allow-forms allow-pointer-lock allow-modals allow-popups allow-downloads"
    + (frame.sandbox?.supports?.("allow-presentation") ? " allow-presentation" : "");
  // This self-contained local client keeps its world and resource-pack storage
  // in native IndexedDB. The opaque sandbox replaces IndexedDB with an in-memory
  // shim that its WebAssembly runtime cannot read, so it alone gets same-origin
  // storage. It loads no external scripts.
  const nativeStorageGames = new Set(["library-source/html5-games/cleaglercraft262.html"]);
  const isolatedWorldGames = new Map([
    ["library-source/html5-games/Cleaglercraftmagic.html", "magic"],
    ["library-source/html5-games/clreflexclient.html", "reflex"],
    ["library-source/html5-games/clebclient.html", "eb"],
    ["library-source/html5-games/clmodernclient.html", "modern"],
    ["library-source/html5-games/clmodernclientv2.html", "modern"]
  ]);
  const sandboxFor = item => nativeStorageGames.has(item?.source) ? `${gameSandbox} allow-same-origin` : gameSandbox;
  const creatorPage = item => window.TurboSourceRecovery.creatorHref(item.externalUrl);
  const officialPage = item => item.launchMode === "official" && creatorPage(item);
  const recoveryPage = item => item.sourceStatus === "unavailable" && creatorPage(item);
  function editionLabel(item) {
    if (item.source === "library-source/html5-games/clslitherio.html") return "Snake variant";
    if (officialPage(item)) return item.externalKind === "disc" ? "Disc required" : "Online";
    if (recoveryPage(item)) return item.externalKind === "desktop" ? "Desktop demo" : "Official site";
    return "";
  }
  const reloadGame = document.querySelector("#reload-game");
  const fullscreenButton = document.querySelector("#fullscreen-button");
  const playerSave = document.querySelector("#save-active-game");
  const shareGame = document.querySelector("#share-game");
  const playerShare = document.querySelector("#player-share");
  const shareLink = document.querySelector("#game-share-link");
  const copyLink = document.querySelector("#copy-game-link");
  const shareFeedback = document.querySelector("#share-feedback");
  let shareGeneration = 0;
  const more = document.querySelector("#load-more");
  const sort = document.querySelector("#sort");
  const hideUnavailable = document.querySelector("#hide-unavailable");
  const libraryNote = document.querySelector("#library-note");
  const libraryStorageWarning = "Browser storage is unavailable. Your library will last for this tab.";
  const failedLibraryWrites = new Set();
  const unreadableLibraries = new Set();
  const libraryRecoveryWarning = "Some saved library data couldn’t be read and has been kept for recovery. New changes to that collection last for this tab.";
  const recovery = document.querySelector("#player-recovery");
  const creatorLink = document.querySelector("#creator-site-link");
  const playAlternate = document.querySelector("#play-alternate");
  const playLocalFile = document.querySelector("#play-local-file");
  const loading = document.querySelector("#player-loading");
  const launchProgressLabel = document.querySelector("#launch-progress-label");
  const setLaunchProgress = (value, label) => {
    const progress = document.querySelector("#launch-progress");
    if (!progress) return;
    progress.max = 100;
    if (Number.isFinite(value)) {
      progress.value = Math.max(0, Math.min(100, value));
      if (launchProgressLabel) launchProgressLabel.textContent = `${Math.round(progress.value)}%`;
      progress.setAttribute("aria-valuetext", `${Math.round(progress.value)} percent loaded`);
    } else {
      progress.removeAttribute("value");
      if (launchProgressLabel) launchProgressLabel.textContent = "Loading…";
      progress.setAttribute("aria-valuetext", "Loading");
    }
    if (label) progress.setAttribute("aria-label", label);
  };
  // Loading clock and helpful tips. These are generic hints, not invented progress.
  const loadingElapsed = document.querySelector("#loading-elapsed");
  const loadingTip = document.querySelector("#loading-tip");
  const LOADING_TIPS = [
    "First open of big games can take longer while files download.",
    "Keep this tab open. You can rotate your phone for a wider view.",
    "If loading stalls, use Open in new tab or try again from the recovery panel.",
    "On phones, the game guide explains the controls and touch layout."
  ];
  let loadingClockStart = 0, loadingClockTimer = 0, loadingTipIndex = 0;
  function updateLoadingElapsed() {
    if (!loadingElapsed) return;
    const seconds = Math.max(0, Math.floor((performance.now() - loadingClockStart) / 1000));
    loadingElapsed.textContent = seconds < 1 ? "Just started" : `${seconds}s elapsed`;
  }
  function stopLoadingClock() {
    clearInterval(loadingClockTimer);
    loadingClockTimer = 0;
    if (loadingElapsed) loadingElapsed.textContent = "";
    if (loadingTip) loadingTip.textContent = "";
  }
  function startLoadingClock() {
    stopLoadingClock();
    loadingClockStart = performance.now();
    loadingTipIndex = 0;
    if (loadingTip) loadingTip.textContent = LOADING_TIPS[0];
    updateLoadingElapsed();
    loadingClockTimer = setInterval(() => {
      updateLoadingElapsed();
      const seconds = Math.floor((performance.now() - loadingClockStart) / 1000);
      if (loadingTip && seconds > 0 && seconds % 5 === 0) {
        loadingTipIndex = (loadingTipIndex + 1) % LOADING_TIPS.length;
        loadingTip.textContent = LOADING_TIPS[loadingTipIndex];
      }
    }, 500);
  }
  const feedback = document.querySelector("#action-feedback");
  const pickButton = document.querySelector("#pick-game");
  const quickPick = document.querySelector("#quick-pick");
  const recentShelf = document.querySelector("#recent-shelf");
  const mobileFilterDialog = document.querySelector("#mobile-filter-dialog");
  const mobileFilterContent = document.querySelector("#mobile-filter-content");
  const mobileFilterToggle = document.querySelector("#open-mobile-filters");
  const narrowFilters = window.matchMedia("(max-width: 760px), (max-width: 960px) and (max-height: 520px)");
  const categoryNames = { popular: "Popular", new: "New games", starters: "Start here", all: "All titles", games: "Games", flash: "Flash", apps: "Apps", emulator: "Emulator", misc: "Misc", saved: "Saved", recent: "Recent" };
  const categoryTotals = items.reduce((totals, item) => {
    totals[item.category] = (totals[item.category] || 0) + 1;
    if (item.featured) totals.popular += 1;
    return totals;
  }, { all: items.length, popular: 0, new: newGames.length, starters: items.filter(item => starterIds.has(item.id)).length });
  const parameters = new URLSearchParams(location.search);
  // A game link or embed opens with the entire library behind a modal. Keep
  // the library state current but build its cards only when first revealed.
  const requested = byId.get(parameters.get("play"));
  let libraryDeferred = Boolean(requested);
  const embedded = parameters.get("embed") === "1" || window.self !== window.top;
  document.documentElement.classList.toggle("is-embedded", embedded);
  const sessionSaves = new Map();
  const memorySaves = new Map();
  const profileStorageKey = logical => window.TurboProfiles?.key ? window.TurboProfiles.key(logical) : `turbogames:${logical}`;
  function readLibrary(key, fallback = []) {
    if (unreadableLibraries.has(key)) return fallback;
    let raw;
    try { raw = localStorage.getItem(profileStorageKey(key)); }
    catch { return fallback; }
    try {
      const data = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(data)) throw new Error("Invalid library format");
      return [...new Set(data.filter(id => typeof id === "string" && byId.has(id)))];
    } catch {
      // Keep the original bytes and last readable/tab-local entries until reload.
      unreadableLibraries.add(key);
      libraryNote.textContent = libraryRecoveryWarning;
      return fallback;
    }
  }
  const favorites = new Set(readLibrary("favorites"));
  const pendingFavorites = new Map();
  const favoriteIntents = new Map();
  let recent = readLibrary("recent").slice(0, 24);
  let pendingRecent = [];
  const normalize = text => /^[\x00-\x7f]*$/.test(text)
    ? text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    : text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const searchIndex = new Map();
  let titleCollator;
  const searchGenres = new Map([...genreNames].map(([id, label]) => [id, " " + id + " " + label]));
  // Common short names and alternative titles map to each other. Both the
  // query and the indexed text get the alternate form, so "fnf" finds
  // "Friday Night Funkin" and "gta" finds "Grand Theft Auto".
  const SEARCH_ALIASES = [
    ["fnf", "friday night funkin"], ["fnaf", "five nights at freddy"],
    ["gta", "grand theft auto"], ["smb", "super mario bros"],
    ["btd", "bloons tower defense"], ["pvz", "plants vs zombies"],
    ["cod", "call of duty"], ["tloz", "legend of zelda"],
    ["ssb", "super smash bros"], ["mkw", "mario kart wii"],
    ["mk8", "mario kart 8"], ["mario bros", "super mario bros"],
    ["sonic", "sonic the hedgehog"], ["smash bros", "super smash bros"],
    ["friday night funkin", "fnf"], ["five nights at freddy", "fnaf"],
    ["grand theft auto", "gta"], ["super mario bros", "smb"],
    ["bloons tower defense", "btd"], ["plants vs zombies", "pvz"],
    ["call of duty", "cod"], ["legend of zelda", "tloz"],
    ["super smash bros", "ssb"], ["mario kart wii", "mkw"],
    ["mario kart 8", "mk8"], ["sonic the hedgehog", "sonic"]
  ];
  function hasPhrase(text, phrase) {
    return (" " + text + " ").includes(" " + phrase + " ");
  }
  function searchVariants(normalized) {
    const variants = new Set([normalized]);
    const tokens = normalized.split(" ");
    for (const [short, long] of SEARCH_ALIASES) {
      if (short.includes(" ")) { if (hasPhrase(normalized, long)) variants.add(short); }
      else if (tokens.includes(short)) variants.add(long);
    }
    return [...variants];
  }
  function searchEntry(item) {
    let entry = searchIndex.get(item.id);
    if (!entry) {
      let fields = item.title + " " + item.category + " " + (item.tags || []).join(" ");
      for (const id of genresById.get(item.id)) fields += searchGenres.get(id) || "";
      const text = normalize(fields);
      const title = normalize(item.title);
      entry = {
        text, compact: text.replaceAll(" ", ""), title,
        compactTitle: title.replaceAll(" ", ""), words: text.split(" "), titleWords: title.split(" ")
      };
      searchIndex.set(item.id, entry);
    }
    return entry;
  }
  let category = "popular";
  let displayed = 96;
  let visible = [];
  let activeItem;
  let playerReturnFocus;
  let activeNonce;
  let worldSession;
  let searchTimer;
  let saveTimer;
  let pendingSave;
  let loadController;
  let launchTimer;
  let playerLaunchStart = 0;
  let pseudoFullscreen = false;
  let nativeStartupTimer;
  let focusAfterRestart = false;
  let focusAfterFullscreen = false;
  const nativeStartupLimit = 120000;
  const nativeReadyGrace = 1500;
  let runtimeIssue = "";
  let saveTipTimer;
  // Reuse the toolbar space. Adding a row above an active game moves its
  // controls when the message appears and again when it expires.
  function hideSaveTip() {
    clearTimeout(saveTipTimer);
    saveTip.textContent = "";
  }
  const localArcade = item => item.playerAssets === "arcade" || item.id === "orbit-breaker" || item.id === "little-match";
  const usesEmulator = item => item?.category === "emulator" || item?.emulatorLauncher;
  function manualSaveMessage() {
    if (activeItem?.playerAssets === "cabinet") {
      const start = matchMedia("(pointer: coarse)").matches
        ? "Select adds credit. Tap Start."
        : "V adds credit. Enter starts.";
      return start + " Export to save.";
    }
    return usesEmulator(activeItem) ? "Use Save / Export to keep your progress."
      : "Some saves are temporary. Export if available.";
  }
  let feedbackTimer;
  let pickedItem;
  const featuredGames = [
    { id: "orbit-breaker", image: "assets/brand/orbit-preview.webp", type: "Arcade", controls: "Mouse or touch", description: "Move the paddle to break the orbiting stars.", accent: "#d6ff64" },
    { id: "little-match", type: "Puzzle", controls: "Click or tap", description: "Flip the cards and find all eight pairs.", accent: "#a9adff" },
    { id: "library-source/html5-games/cl2048.html", type: "Puzzle", controls: "Arrow keys or swipe", description: "Slide and combine tiles to reach 2048.", accent: "#ffb58c" }
  ].map(feature => ({ ...feature, item: byId.get(feature.id) })).filter(feature => feature.item && feature.item.sourceStatus !== "unavailable");
  let featuredIndex = 0;
  const featuredCards = [];
  const featuredDots = [];

  const localSource = item => item.source.split("/").map(encodeURIComponent).join("/");
  const saveKey = item => profileStorageKey(`save:${item.id}`);
  const cleanValues = input => {
    const result = Object.create(null);
    if (!input || typeof input !== "object" || Array.isArray(input)) return result;
    for (const [key, value] of Object.entries(input).slice(0, 10000)) {
      if (typeof value === "string") result[key] = value;
    }
    return result;
  };
  function readSave(item) {
    if (memorySaves.has(item.id)) return cleanValues(memorySaves.get(item.id));
    try { return cleanValues(JSON.parse(localStorage.getItem(saveKey(item)) || "{}")); }
    catch { return cleanValues(memorySaves.get(item.id)); }
  }
  function quarantineCorruptSave(id, raw) {
    if (typeof raw !== "string" || !raw || raw.length > 4 * 1024 * 1024) return;
    try {
      const key = profileStorageKey("savemgr:quarantine");
      const parsed = JSON.parse(localStorage.getItem(key) || "[]");
      const list = Array.isArray(parsed) ? parsed.filter(entry => entry && typeof entry.id === "string" && typeof entry.raw === "string") : [];
      if (list.some(entry => entry.id === id && entry.raw === raw)) return;
      list.unshift({ id, at: Date.now(), raw });
      while (list.length > 5 || JSON.stringify(list.slice(0, -1)).length > 400000) list.pop();
      try { localStorage.setItem(key, JSON.stringify(list.slice(0, 5))); } catch {}
    } catch {}
  }
  function flushSave() {
    clearTimeout(saveTimer);
    if (!pendingSave) return;
    const { item, data } = pendingSave;
    pendingSave = undefined;
    memorySaves.set(item.id, data);
    let persisted = false;
    try {
      let existingRaw = null;
      try { existingRaw = localStorage.getItem(saveKey(item)); } catch {}
      if (existingRaw !== null) {
        let valid = false;
        try { const parsed = JSON.parse(existingRaw); valid = Boolean(parsed) && typeof parsed === "object" && !Array.isArray(parsed); } catch {}
        // Never replace unreadable bytes without keeping a copy for recovery.
        if (!valid) quarantineCorruptSave(item.id, existingRaw);
      }
      localStorage.setItem(saveKey(item), JSON.stringify(data));
      persisted = true;
    } catch { playerStatus.textContent = "Browser storage is unavailable. Saves will last for this tab."; }
    window.dispatchEvent(new CustomEvent("turbo:save-written", { detail: { id: item.id, persisted } }));
  }
  window.addEventListener("message", event => {
    if (!activeItem) return;
    const message = event.data;
    if (!message || message.nonce !== activeNonce) return;
    // A same-origin sandboxed frame can expose a distinct WindowProxy here.
    // The per-launch nonce already authenticates its messages.
    if (event.source !== frame.contentWindow && !nativeStorageGames.has(activeItem.source)) return;
    if (message.type === "turbogames:world-files") {
      // Own the scope in the parent. Neither the iframe nor imported saves
      // can select another game's database or another local profile.
      const port = event.ports?.[0];
      if (!port || worldSession === activeNonce || !isolatedWorldGames.has(activeItem.source)
          || frame.hasAttribute("data-file-player") || loadController?.signal.aborted) return;
      worldSession = activeNonce;
      const scope = profileStorageKey("worlds:" + activeItem.id);
      const { signal } = loadController;
      import("./vendor/games/world-store.mjs")
        .then(store => store.connectWorldStore(scope, port, signal))
        .catch(() => { port.postMessage({ type: "temporary" }); port.close(); });
      return;
    }
    if (message.type === "turbogames:focus-toggle") {
      window.dispatchEvent(new CustomEvent("turbo:focus-toggle"));
      return;
    }
    if (message.type === "turbogames:bigscreen-menu") {
      window.dispatchEvent(new CustomEvent("turbo:bigscreen-menu"));
      return;
    }
    if (message.type === "turbogames:escape") {
      // Only the focused local games opt in. Preserve the first Escape for
      // browser fullscreen and keep other games' own pause/menu shortcuts.
      if (localArcade(activeItem) && dialog.open && document.activeElement === frame
          && !document.fullscreenElement && playerShare.hidden && recovery.hidden) {
        if (document.documentElement.dataset.bigscreen === "on") window.dispatchEvent(new CustomEvent("turbo:bigscreen-escape"));
        else if (document.body.classList.contains("tg-focus-mode")) window.dispatchEvent(new CustomEvent("turbo:leave-focus"));
        else closePlayer();
      }
      return;
    }
    if (message.type === "turbogames:reload") {
      // A srcdoc reload replays its original embedded save. Start a fresh
      // frame with the latest writes and a new nonce, keeping this URL.
      if (dialog.open && frame.hasAttribute("srcdoc")) {
        if (document.activeElement === frame) dialogTitle.focus({ preventScroll: true });
        loadItem(activeItem, { playFile: frame.hasAttribute("data-file-player") });
      }
      return;
    }
    if (message.type === "turbogames:status" && message.code === "native-document-ready") {
      if (dialog.open && frame.dataset.nativeLaunch === "1" && !loading.hidden) {
        finishLoading();
        rememberItem(activeItem);
      }
      return;
    }
    if (message.type === "turbogames:status" && message.code === "required-file-failed") {
      if (dialog.open && frame.hasAttribute("srcdoc") && frame.isConnected) {
        frame.remove();
        showRecovery(message.incompatible === true && usesEmulator(activeItem)
          ? "The emulator couldn't load a compatible version. Try again in a moment."
          : "A required game file didn’t download. Check your connection and try again.");
      }
      return;
    }
    if (message.type === "turbogames:status" && message.code === "runtime-error") {
      const host = typeof message.assetHost === "string" && /^[a-z0-9.-]{1,160}$/i.test(message.assetHost) ? ` from ${message.assetHost}` : "";
      const help = activeItem.sourceIssue || "You can restart it or try Open in new tab.";
      runtimeIssue = `This game reported a loading error${host}. ${help}`;
      playerStatus.textContent = runtimeIssue;
      return;
    }
    if (message.type === "turbogames:status" && message.code === "worlds-unavailable" && isolatedWorldGames.has(activeItem.source)) {
      clearTimeout(saveTipTimer);
      saveTip.textContent = "World saves unavailable. Export your world before closing.";
      return;
    }
    if (message.type === "turbogames:status" && message.code === "manual-saves") {
      clearTimeout(saveTipTimer);
      saveTip.textContent = manualSaveMessage();
      saveTipTimer = setTimeout(hideSaveTip, 12000);
      return;
    }
    if (message.type !== "turbogames:storage" || frame.hasAttribute("data-file-player")) return;
    const data = cleanValues(message.data);
    if (JSON.stringify(data).length > 8 * 1024 * 1024) return;
    if (message.kind === "session") sessionSaves.set(activeItem.id, data);
    else if (message.kind === "local") {
      pendingSave = { item: activeItem, data };
      clearTimeout(saveTimer);
      saveTimer = setTimeout(flushSave, 200);
    }
  });
  window.addEventListener("pagehide", flushSave);
  // Filter chips added by upgrade.js use this helper on reset.
  window.TurboAppHooks = { render, writeFilters };

  function persistLibrary(key, value) {
    if (unreadableLibraries.has(key)) {
      libraryNote.textContent = libraryRecoveryWarning;
      return false;
    }
    try {
      localStorage.setItem(profileStorageKey(key), JSON.stringify(value));
      failedLibraryWrites.delete(key);
      if (!failedLibraryWrites.size && libraryNote.textContent === libraryStorageWarning) libraryNote.textContent = "";
      return true;
    } catch {
      failedLibraryWrites.add(key);
      libraryNote.textContent = unreadableLibraries.size ? libraryRecoveryWarning : libraryStorageWarning;
      return false;
    }
  }
  function tellAction(message) {
    clearTimeout(feedbackTimer);
    feedback.textContent = message;
    feedback.hidden = false;
    feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 2600);
  }
  function updateSaveButton(button, item) {
    const saved = favorites.has(item.id);
    button.dataset.saveId = item.id;
    button.textContent = saved ? "♥" : "♡";
    button.setAttribute("aria-pressed", String(saved));
    button.setAttribute("aria-label", `${saved ? "Unsave" : "Save"} ${item.title}`);
    button.title = saved ? "Remove from Saved" : "Save for later";
  }
  function favoriteSnapshot() {
    const latest = new Set(readLibrary("favorites", [...favorites]));
    for (const [id, saved] of pendingFavorites) saved ? latest.add(id) : latest.delete(id);
    return latest;
  }
  window.addEventListener("storage", event => {
    try { if (event.storageArea !== localStorage) return; }
    catch { return; }
    const favoritesKey = profileStorageKey("favorites");
    const recentKey = profileStorageKey("recent");
    if (event.key === null || event.key === favoritesKey) {
      if (event.key === null) pendingFavorites.clear();
      const latest = favoriteSnapshot();
      favorites.clear();
      for (const id of latest) favorites.add(id);
      document.querySelectorAll("[data-save-id]").forEach(button => {
        const item = byId.get(button.dataset.saveId);
        if (item) updateSaveButton(button, item);
      });
    }
    if (event.key === null || event.key === recentKey) {
      if (event.key === null) pendingRecent = [];
      recent = recentSnapshot();
      renderRecentShelf();
    }
    if (event.key === null || event.key === favoritesKey || event.key === recentKey) {
      updateLibraryCounts();
      if (category === "saved" || category === "recent") render({ preserveGrid: true });
    }
  });
  async function toggleFavorite(item) {
    // Preserve every click's intent while a different tab holds the shared lock.
    const saved = !(favoriteIntents.get(item.id)?.saved ?? favorites.has(item.id));
    const intent = { saved };
    favoriteIntents.set(item.id, intent);
    const apply = () => {
      const latest = favoriteSnapshot();
      saved ? latest.add(item.id) : latest.delete(item.id);
      const durable = persistLibrary("favorites", [...latest]);
      if (durable) pendingFavorites.clear();
      else pendingFavorites.set(item.id, saved);
      window.dispatchEvent(new CustomEvent("turbo:library", { detail: { key: "favorites", item, saved } }));
      favorites.clear();
      for (const id of latest) favorites.add(id);
      if (favoriteIntents.get(item.id) === intent) favoriteIntents.delete(item.id);
      updateLibraryCounts();
      if (category === "saved") render({ preserveGrid: true });
      document.querySelectorAll("[data-save-id]").forEach(button => {
        const game = byId.get(button.dataset.saveId);
        if (game) updateSaveButton(button, game);
      });
      const message = saved ? `${item.title} saved${durable ? " to your shortlist" : " for this tab"}.` : `${item.title} removed from Saved${durable ? "" : " for this tab"}.`;
      tellAction(message);
      return message;
    };
    let started = false;
    try {
      if (navigator.locks?.request) {
        return await navigator.locks.request("turbogames:favorites", () => { started = true; return apply(); });
      }
    } catch (error) {
      if (started) throw error;
      // Storage and locks can be denied independently in embedded browsers.
    }
    return apply();
  }
  function selectFeatured(index) {
    if (!featuredGames.length) return;
    featuredIndex = (index + featuredGames.length) % featuredGames.length;
    const selected = featuredGames[featuredIndex];
    featuredCards.forEach((card, cardIndex) => {
      const distance = (cardIndex - featuredIndex + featuredGames.length) % featuredGames.length;
      card.dataset.position = distance === 0 ? "current" : distance === 1 ? "next" : "previous";
      card.setAttribute("aria-label", `${distance === 0 ? "Play" : "Feature"} ${featuredGames[cardIndex].item.title}`);
      featuredDots[cardIndex].setAttribute("aria-pressed", String(distance === 0));
    });
    document.querySelector("#featured-title").textContent = selected.item.title;
    document.querySelector("#featured-description").textContent = selected.description;
    document.querySelector("#featured-meta").textContent = `${selected.type} · ${selected.controls}`;
    const support = document.querySelector("#featured-support");
    if (support) {
      support.replaceChildren();
      const genres = (genresById.get(selected.item.id) || []).map(id => genreNames.get(id)).filter(Boolean);
      const tags = selected.item.tags || [];
      const chips = [...new Set([
        ...genres.map(label => label.replace(/ & .*/, "")),
        tags.includes("multiplayer") ? (tags.includes("online") ? "Online multiplayer" : "Local multiplayer") : "",
        tags.includes("touch") || selected.item.touchPad ? "Touch controls" : ""
      ].filter(Boolean))].slice(0, 4);
      for (const label of chips) {
        const chip = document.createElement("span");
        chip.className = "featured-chip";
        chip.textContent = label;
        support.append(chip);
      }
    }
    document.querySelector("#featured-position").textContent = `${featuredIndex + 1} of ${featuredGames.length}`;
    document.querySelector("#featured-status-title").textContent = ` — ${selected.item.title}`;
    document.querySelector(".welcome").style.setProperty("--stage-accent", selected.accent);
    const play = document.querySelector("#hero-play");
    play.setAttribute("aria-label", `Play ${selected.item.title}`);
    updateSaveButton(document.querySelector("#hero-save"), selected.item);
    const browse = document.querySelector("#featured-browse");
    browse.firstChild.textContent = `Browse ${categoryNames[selected.item.category]} `;
  }
  function initializeShowcase() {
    const stage = document.querySelector("#featured-stage");
    const cards = document.querySelector("#featured-cards");
    const dots = document.querySelector("#featured-dots");
    featuredGames.forEach((feature, index) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "featured-card";
      card.dataset.featureId = feature.id;
      const art = document.createElement("span");
      art.className = "featured-art";
      const image = document.createElement("img");
      const featureSource = feature.image || coverSource(feature.item);
      image.src = featureSource;
      addResponsiveCover(image, featureSource, "(max-width: 760px) 24vw, 140px");
      if (index === 0) image.fetchPriority = "high";
      if (!feature.image) fitCover(image, feature.item);
      image.addEventListener("error", () => {
        fitCover(image);
        image.alt = `${feature.item.title} cover illustration`;
        image.removeAttribute("srcset");
        image.removeAttribute("sizes");
        image.src = fallbackCover(feature.item);
      }, { once: true });
      image.alt = index === 0 ? "Actual Orbit Breaker game canvas with colored targets, a ball, and a lime paddle" : `${feature.item.title} artwork from the existing TurboGames catalog`;
      image.width = 400;
      image.height = 400;
      image.decoding = "async";
      art.append(image);
      const caption = document.createElement("span");
      caption.className = "featured-card-caption";
      caption.textContent = feature.item.title;
      card.append(art, caption);
      card.addEventListener("click", () => index === featuredIndex ? openItem(feature.item) : selectFeatured(index));
      cards.append(card);
      featuredCards.push(card);
      const dot = document.createElement("button");
      dot.type = "button";
      dot.setAttribute("aria-label", `Show ${feature.item.title}`);
      dot.setAttribute("aria-controls", "featured-cards");
      dot.addEventListener("click", () => selectFeatured(index));
      dots.append(dot);
      featuredDots.push(dot);
    });
    document.querySelector("#featured-prev").addEventListener("click", () => selectFeatured(featuredIndex - 1));
    document.querySelector("#featured-next").addEventListener("click", () => selectFeatured(featuredIndex + 1));
    stage.addEventListener("keydown", event => {
      let next;
      if (event.key === "ArrowRight") next = featuredIndex + 1;
      else if (event.key === "ArrowLeft") next = featuredIndex - 1;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = featuredGames.length - 1;
      else if (event.key === "Enter" && event.target === stage) { event.preventDefault(); openItem(featuredGames[featuredIndex].item); return; }
      if (next === undefined) return;
      event.preventDefault();
      selectFeatured(next);
      if (event.target !== stage) featuredCards[featuredIndex].focus({ preventScroll: true });
    });
    let touchOrigin;
    let swipeClick = null;
    const swipeSurface = document.querySelector(".welcome") || stage;
    swipeSurface.addEventListener("pointerdown", event => {
      swipeClick = null;
      if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
      if (touchOrigin) return;
      const control = event.target.closest?.("button, a, input, select, textarea, label, [role='button']");
      if (control && !control.closest("#featured-stage")) return;
      touchOrigin = { x: event.clientX, y: event.clientY, id: event.pointerId };
    });
    swipeSurface.addEventListener("pointercancel", event => {
      if (touchOrigin && event.pointerId === touchOrigin.id) touchOrigin = undefined;
    });
    swipeSurface.addEventListener("pointerup", event => {
      if (!touchOrigin || event.pointerId !== touchOrigin.id) return;
      const dx = event.clientX - touchOrigin.x;
      const dy = event.clientY - touchOrigin.y;
      touchOrigin = undefined;
      if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      // Cancel only the click synthesized at the end of this swipe. A new tap
      // on a control clears it on pointerdown, so controls stay responsive.
      swipeClick = { until: Date.now() + 400, x: event.clientX, y: event.clientY };
      selectFeatured(featuredIndex + (dx < 0 ? 1 : -1));
    });
    swipeSurface.addEventListener("click", event => {
      if (swipeClick && Date.now() < swipeClick.until
          && Math.hypot(event.clientX - swipeClick.x, event.clientY - swipeClick.y) <= 24) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
      swipeClick = null;
    }, true);
    selectFeatured(0);
  }
  function updateLibraryCounts() {
    document.querySelector("#saved-count").textContent = favorites.size;
    document.querySelector("#recent-count").textContent = recent.length;
    document.querySelectorAll("[data-library-count]").forEach(node => {
      const value = node.dataset.libraryCount === "saved" ? favorites.size : recent.length;
      node.textContent = value;
      node.hidden = value === 0;
    });
    document.querySelector("#ribbon-saved-detail").textContent = favorites.size ? `${favorites.size} saved in this browser` : "Keep your favorites here";
    document.querySelector("#ribbon-recent-detail").textContent = recent.length ? `${recent.length} recently opened` : "Reopen a recent game";
  }
  function recentSnapshot() {
    return [...new Set([...pendingRecent, ...readLibrary("recent", recent)])].slice(0, 24);
  }
  async function rememberItem(item) {
    const apply = () => {
      recent = [item.id, ...recentSnapshot().filter(id => id !== item.id)].slice(0, 24);
      if (persistLibrary("recent", recent)) pendingRecent = [];
      else pendingRecent = [item.id, ...pendingRecent.filter(id => id !== item.id)].slice(0, 24);
      updateLibraryCounts();
      renderRecentShelf();
      if (category === "recent" && !dialog.open) render({ preserveGrid: true });
    };
    let started = false;
    try {
      if (navigator.locks?.request) {
        return await navigator.locks.request("turbogames:recent", () => { started = true; return apply(); });
      }
    } catch (error) {
      if (started) throw error;
      // A denied lock must not stop the current-tab Recent fallback.
    }
    return apply();
  }
  function renderRecentShelf() {
    if (libraryDeferred) return;
    const shelf = document.querySelector("#recent-shelf-grid");
    shelf.replaceChildren();
    const recentItems = recent.map(id => byId.get(id)).filter(item => item && item.sourceStatus !== "unavailable").slice(0, 3);
    recentShelf.hidden = recentItems.length === 0;
    for (const item of recentItems) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "recent-pick";
      button.dataset.recentId = item.id;
      button.setAttribute("aria-label", `Open ${item.title} again`);
      const image = document.createElement("img");
      const recentSource = coverSource(item);
      image.src = recentSource;
      addResponsiveCover(image, recentSource, "80px");
      fitCover(image, item);
      image.alt = "";
      image.width = 80;
      image.height = 80;
      image.loading = "lazy";
      image.addEventListener("error", () => {
        fitCover(image);
        image.removeAttribute("srcset");
        image.removeAttribute("sizes");
        image.src = fallbackCover(item);
      }, { once: true });
      const copy = document.createElement("span");
      copy.className = "recent-pick-copy";
      const meta = document.createElement("span");
      meta.textContent = categoryNames[item.category] || item.category;
      const title = document.createElement("strong");
      title.textContent = item.title;
      copy.append(meta, title);
      const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      arrow.setAttribute("class", "recent-pick-arrow");
      arrow.setAttribute("viewBox", "0 0 24 24");
      arrow.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M5 19 19 5M5 5h14v14");
      arrow.append(path);
      button.append(image, copy, arrow);
      button.addEventListener("click", () => openItem(item));
      shelf.append(button);
    }
  }
  function dismissPick(restoreFocus = false) {
    quickPick.hidden = true;
    pickButton.setAttribute("aria-expanded", "false");
    pickedItem = undefined;
    delete quickPick.dataset.pickId;
    if (restoreFocus) pickButton.focus();
  }
  function chooseQuickPick() {
    const candidates = visible.filter(item => item.sourceStatus !== "unavailable");
    if (!candidates.length) return;
    const alternatives = candidates.filter(item => item.id !== pickedItem?.id);
    const pool = alternatives.length ? alternatives : candidates;
    pickedItem = pool[Math.floor(Math.random() * pool.length)];
    quickPick.dataset.pickId = pickedItem.id;
    const image = document.querySelector("#pick-cover");
    image.src = coverSource(pickedItem);
    fitCover(image, pickedItem);
    image.alt = `${pickedItem.title} cover`;
    document.querySelector("#pick-title").textContent = pickedItem.title;
    document.querySelector("#pick-category").textContent = categoryNames[pickedItem.category] || pickedItem.category;
    document.querySelector("#pick-context").textContent = `From ${candidates.length.toLocaleString()} ${candidates.length === 1 ? "matching title" : "matching titles"}. Picks skip known missing sources, but some games still need files from their original sites.`;
    document.querySelector("#pick-again").disabled = candidates.length < 2;
    document.querySelector("#pick-play").setAttribute("aria-label", `Play ${pickedItem.title}`);
    updateSaveButton(document.querySelector("#pick-save"), pickedItem);
    quickPick.hidden = false;
    pickButton.setAttribute("aria-expanded", "true");
  }
  function updateDiscoveryTools() {
    const hasQuery = Boolean(search.value.trim());
    document.querySelector("#clear-query").hidden = !search.value;
    quickSearchesNode.hidden = hasQuery || genre !== "all" || !["all", "popular"].includes(category);
    pickButton.disabled = !visible.some(item => item.sourceStatus !== "unavailable");
    pickButton.title = pickButton.disabled ? "No titles with sources in this view. Try another search or category." : "Preview a random title from this view";
    activeFiltersNode.replaceChildren();
    const filters = [
      { key: "genre", label: genre !== "all" ? `Category: ${genreNames.get(genre)}` : "" },
      { key: "q", label: hasQuery ? `Search: ${search.value.trim()}` : "" },
      { key: "available", label: hideUnavailable.checked ? "Missing sources hidden" : "" },
      { key: "sort", label: sort.value !== "recommended" ? sort.selectedOptions[0].textContent : "" }
    ].concat(window.TurboPlus?.activeFilters?.() || []).filter(filter => filter.label);
    for (const filter of filters) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.filter = filter.key;
      button.setAttribute("aria-label", `Remove ${filter.label}`);
      const label = document.createElement("span");
      label.textContent = filter.label;
      const cross = document.createElement("span");
      cross.textContent = "×";
      cross.setAttribute("aria-hidden", "true");
      button.append(label, cross);
      button.addEventListener("click", () => {
        clearTimeout(searchTimer);
        if (window.TurboPlus?.clearFilter?.(filter.key)) {
          writeFilters();
          render();
          document.querySelector("#tg-open-advanced")?.focus({ preventScroll: true });
          return;
        }
        const target = filter.key === "genre" ? genreButtons[0] : filter.key === "q" ? search : filter.key === "sort" ? sort : hideUnavailable;
        if (filter.key === "genre") genre = "all";
        else if (filter.key === "q") search.value = "";
        else if (filter.key === "sort") sort.value = "recommended";
        else hideUnavailable.checked = false;
        writeFilters();
        render();
        const visibleTarget = mobileFilterContent.contains(target) && !mobileFilterDialog.open ? mobileFilterToggle : target;
        visibleTarget.focus({ preventScroll: true });
      });
      activeFiltersNode.append(button);
    }
    filterSummaryNode.hidden = !filters.length;
    searchAllResultsNode.hidden = !hasQuery || (["all", "popular"].includes(category) && genre === "all");
  }
  function initializeGenres() {
    const container = document.querySelector("#genre-filters");
    for (const definition of gameCategories.categories) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.genre = definition.id;
      const label = document.createElement("span");
      label.textContent = definition.label;
      const total = document.createElement("span");
      total.className = "genre-count";
      total.setAttribute("aria-hidden", "true");
      button.append(label, total);
      button.addEventListener("click", () => {
        clearTimeout(searchTimer);
        genre = definition.id;
        if (category === "popular") category = "all";
        updateTabs();
        writeFilters();
        render();
      });
      container.append(button);
      genreButtons.push(button);
    }
  }
  function updateGenres(matches) {
    const totals = new Map(gameCategories.categories.map(definition => [definition.id, 0]));
    totals.set("all", matches.length);
    for (const item of matches) for (const id of genresById.get(item.id)) totals.set(id, totals.get(id) + 1);
    for (const button of genreButtons) {
      const id = button.dataset.genre;
      const total = totals.get(id);
      button.setAttribute("aria-pressed", String(id === genre));
      button.setAttribute("aria-label", `${genreNames.get(id)}: ${total.toLocaleString()} ${total === 1 ? "title" : "titles"}`);
      button.querySelector(".genre-count").textContent = total.toLocaleString();
    }
  }
  function updateTabs() {
    tabs.forEach(tab => {
      const active = tab.dataset.category === category;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-library-view]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.libraryView === category));
    });
    const selected = tabs.find(tab => tab.dataset.category === category);
    const bar = selected?.parentElement;
    if (bar) {
      const bounds = selected.getBoundingClientRect();
      const viewport = bar.getBoundingClientRect();
      if (bounds.left < viewport.left) bar.scrollLeft -= viewport.left - bounds.left;
      else if (bounds.right > viewport.right) bar.scrollLeft += bounds.right - viewport.right;
    }
    search.setAttribute("aria-label", category === "all" || category === "popular" ? "Search all games and apps" : `Search ${categoryNames[category].toLowerCase()}`);
  }
  function writeFilters() {
    const url = new URL(location.href);
    const values = { view: category === "popular" && !search.value.trim() && genre === "all" ? "" : category, genre: genre === "all" ? "" : genre, q: search.value.trim(), sort: sort.value === "recommended" ? "" : sort.value, available: hideUnavailable.checked ? "1" : "" };
    window.TurboPlus?.writeParams?.(url);
    for (const [key, value] of Object.entries(values)) value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    history.replaceState(history.state, "", url);
  }
  function readFilters() {
    const params = new URLSearchParams(location.search);
    category = Object.hasOwn(categoryNames, params.get("view")) ? params.get("view") : "popular";
    genre = genreNames.has(params.get("genre")) ? params.get("genre") : "all";
    search.value = params.get("q") || "";
    if (category === "popular" && !params.has("view") && (search.value.trim() || genre !== "all")) category = "all";
    sort.value = [...sort.options].some(option => option.value === params.get("sort")) ? params.get("sort") : "recommended";
    hideUnavailable.checked = params.get("available") === "1";
    window.TurboPlus?.readParams?.(params);
    updateTabs();
  }

  // Bounded edit distance with adjacent swaps, used by fuzzy search fallback
  // and spelling suggestions. Stops early when the limit is exceeded.
  function editDistance(a, b, max) {
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    let prevPrev = null;
    let prev = Array.from({ length: lb + 1 }, (_, i) => i);
    for (let i = 1; i <= la; i += 1) {
      const row = [i];
      let min = i;
      for (let j = 1; j <= lb; j += 1) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          value = Math.min(value, (prevPrev?.[j - 2] ?? max) + 1);
        }
        row[j] = value;
        if (value < min) min = value;
      }
      if (min > max) return max + 1;
      prevPrev = prev;
      prev = row;
    }
    return prev[lb];
  }
  function fuzzyLimit(token) {
    return token.length <= 5 ? 1 : token.length <= 8 ? 2 : 3;
  }
  function collectionScopeMatches(item) {
    // Genre counts on Popular describe the collection the genre shortcuts open.
    const matchesCollection = {
      popular: () => true,
      new: item => item.isNew,
      all: () => true,
      starters: item => starterIds.has(item.id),
      saved: item => favorites.has(item.id),
      recent: item => recent.includes(item.id)
    }[category] || (item => item.category === category);
    if (!matchesCollection(item)) return false;
    if (hideUnavailable.checked && item.sourceStatus === "unavailable") return false;
    if (window.TurboPlus?.accepts && !window.TurboPlus.accepts(item)) return false;
    return true;
  }
  function variantMatches(entry, variant, compactVariant) {
    if (entry.text.includes(variant) || entry.compact.includes(compactVariant)) return true;
    return variant.split(" ").every(term => entry.text.includes(term));
  }
  function matchingItems(query, terms, compactQuery, variants) {
    if (!query) return items.filter(collectionScopeMatches);
    const forms = (variants && variants.length ? variants : [query]).map(variant => [variant, variant.replaceAll(" ", "")]);
    return items.filter(item => {
      if (!collectionScopeMatches(item)) return false;
      const entry = searchEntry(item);
      return forms.some(([variant, compact]) => variantMatches(entry, variant, compact));
    });
  }
  // When an exact search finds nothing, match close spellings of each word.
  // This keeps normal substring search exact and still finds typos like
  // "firday night funkin" or "minecrft".
  function fuzzyMatchingItems(query) {
    const tokens = query.split(" ").filter(Boolean);
    if (!tokens.length || tokens.every(token => token.length < 3)) return [];
    const ranked = [];
    for (const item of items) {
      if (!collectionScopeMatches(item)) continue;
      const entry = searchEntry(item);
      let total = 0;
      let titleHits = 0;
      let ok = true;
      for (const token of tokens) {
        if (entry.text.includes(token)) {
          if (entry.title.includes(token)) titleHits += 1;
          continue;
        }
        if (token.length < 3) { ok = false; break; }
        const limit = fuzzyLimit(token);
        let best = limit + 1;
        for (const word of entry.words) {
          if (Math.abs(word.length - token.length) > limit) continue;
          const distance = editDistance(token, word, limit);
          if (distance < best) best = distance;
          if (best === 1 && token.length >= 4) break;
        }
        if (best > limit) { ok = false; break; }
        total += best;
        if (entry.titleWords.some(word => Math.abs(word.length - token.length) <= limit && editDistance(token, word, limit) <= limit)) titleHits += 1;
      }
      if (!ok) continue;
      if (tokens.length > 1 && titleHits === 0) continue;
      ranked.push({ item, total, titleHits });
    }
    ranked.sort((a, b) => b.titleHits - a.titleHits || a.total - b.total
      || Number(a.item.sourceStatus === "unavailable") - Number(b.item.sourceStatus === "unavailable")
      || Number(Boolean(b.item.featured)) - Number(Boolean(a.item.featured))
      || titleCollatorFor().compare(a.item.title, b.item.title));
    return ranked.map(entry => entry.item);
  }
  function titleCollatorFor() {
    return (titleCollator ??= new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }));
  }
  let searchVocabulary = null;
  function spellingSuggestion(query) {
    const tokens = normalize(query).split(" ").filter(Boolean);
    if (!tokens.length) return "";
    if (!searchVocabulary) {
      const counts = new Map();
      for (const item of items) {
        for (const word of normalize(item.title).split(" ")) {
          if (word.length < 3 || /^\d+$/.test(word)) continue;
          counts.set(word, (counts.get(word) || 0) + 1);
        }
      }
      searchVocabulary = [...counts.entries()];
    }
    const aliasShorts = new Set(SEARCH_ALIASES.filter(([short]) => !short.includes(" ")).map(([short]) => short));
    let changed = false;
    const fixed = tokens.map(token => {
      if (token.length < 3 || aliasShorts.has(token)) return token;
      const limit = fuzzyLimit(token);
      let best = token;
      let bestDistance = limit + 1;
      let bestCount = 0;
      for (const [word, freq] of searchVocabulary) {
        if (word === token) return token;
        if (word.startsWith(token)) return token;
        if (Math.abs(word.length - token.length) > limit) continue;
        const distance = editDistance(token, word, limit);
        if (distance < bestDistance || (distance === bestDistance && freq > bestCount)) {
          best = word; bestDistance = distance; bestCount = freq;
        }
      }
      if (bestDistance <= limit) { changed = true; return best; }
      return token;
    });
    if (!changed) return "";
    const corrected = fixed.join(" ");
    return corrected !== normalize(query) ? corrected : "";
  }
  function searchTitles(query, limit = 8) {
    const normalized = normalize(query || "");
    if (!normalized) return { exact: [], fuzzy: [], correction: "" };
    const variants = searchVariants(normalized);
    const scored = [];
    for (const item of items) {
      const entry = searchEntry(item);
      let score = 0;
      for (const variant of variants) {
        const compact = variant.replaceAll(" ", "");
        const terms = variant.split(" ").filter(Boolean);
        if (entry.title === variant || entry.compactTitle === compact) score = Math.max(score, 10);
        else if (entry.title.startsWith(variant)) score = Math.max(score, 8);
        else if (variantMatches(entry, variant, compact)) score = Math.max(score, terms.length > 1 || entry.title.includes(variant) ? 5 : 4);
      }
      if (!score) continue;
      if (item.sourceStatus === "unavailable") score -= 3;
      if (item.featured) score += 0.4;
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || titleCollatorFor().compare(a.item.title, b.item.title));
    const exact = scored.slice(0, limit).map(entry => entry.item);
    const fuzzy = exact.length ? [] : fuzzyMatchingItemsUnscoped(normalized, limit);
    return { exact, fuzzy, correction: exact.length ? "" : spellingSuggestion(query) };
  }
  function fuzzyMatchingItemsUnscoped(normalized, limit) {
    const tokens = normalized.split(" ").filter(Boolean);
    if (!tokens.length || tokens.every(token => token.length < 3)) return [];
    const ranked = [];
    for (const item of items) {
      const entry = searchEntry(item);
      let total = 0, titleHits = 0, ok = true;
      for (const token of tokens) {
        if (entry.text.includes(token)) { if (entry.title.includes(token)) titleHits += 1; continue; }
        if (token.length < 3) { ok = false; break; }
        const max = fuzzyLimit(token);
        let best = max + 1;
        for (const word of entry.words) {
          if (Math.abs(word.length - token.length) > max) continue;
          const distance = editDistance(token, word, max);
          if (distance < best) best = distance;
          if (best === 1 && token.length >= 4) break;
        }
        if (best > max) { ok = false; break; }
        total += best;
        if (entry.titleWords.some(word => Math.abs(word.length - token.length) <= max && editDistance(token, word, max) <= max)) titleHits += 1;
      }
      if (!ok || (tokens.length > 1 && titleHits === 0)) continue;
      if (item.sourceStatus === "unavailable") total += 4;
      ranked.push({ item, total, titleHits });
    }
    ranked.sort((a, b) => b.titleHits - a.titleHits || a.total - b.total || titleCollatorFor().compare(a.item.title, b.item.title));
    return ranked.slice(0, limit).map(entry => entry.item);
  }
  function sortMatches(matches, query, terms, compactQuery) {
    const customOrder = window.TurboPlus?.sortMatches?.(matches, sort.value);
    if (customOrder) return customOrder;
    if (sort.value !== "recommended") {
      titleCollator ??= new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      const direction = sort.value === "title-asc" ? 1 : -1;
      return matches.sort((a, b) => direction * titleCollator.compare(a.title, b.title));
    }
    if (category === "starters") return matches.sort((a, b) => starterRank.get(a.id) - starterRank.get(b.id));
    if (category === "recent") return matches.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));
    if (!query) {
      if (category === "popular" || (category === "all" && genre === "multiplayer")) {
        const rank = item => popularRank.get(item.id) ?? popularRank.size;
        return matches.sort((a, b) => rank(a) - rank(b));
      }
      return matches;
    }
    const ranks = new Map(matches.map(item => {
      const entry = searchEntry(item);
      const title = entry.title ??= normalize(item.title);
      const compactTitle = entry.compactTitle ??= title.replaceAll(" ", "");
      if (title === query || compactTitle === compactQuery) return [item.id, 3];
      if (title.startsWith(query)) return [item.id, 2];
      if (terms.every(term => title.includes(term)) || compactTitle.includes(compactQuery)) return [item.id, 1];
      return [item.id, 0];
    }));
    return matches.sort((a, b) => ranks.get(b.id) - ranks.get(a.id)
      || Number(a.sourceStatus === "unavailable") - Number(b.sourceStatus === "unavailable")
      || Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  }

  // Native lazy loading can still download several screens of artwork at
  // once. Wait until a card is near the viewport before resolving its image,
  // including the SVG covers generated on demand. The card always has a size.
  function createCoverObserver() {
    return typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.target.isConnected) loadCardImage(entry.target);
      }
    }, { rootMargin: dataSaver() ? "0px" : "140px 0px 220px" }) : null;
  }
  let coverObserver = createCoverObserver();
  window.addEventListener("turbo:look", () => {
    if (typeof IntersectionObserver !== "function") return;
    coverObserver?.disconnect();
    coverObserver = createCoverObserver();
    grid.querySelectorAll(".game-card").forEach(card => {
      if (!card.querySelector(".card-image")?.hasAttribute("src")) coverObserver?.observe(card);
    });
  });
  function loadCardImage(card) {
    const image = card.querySelector(".card-image");
    if (!image || image.hasAttribute("src")) return;
    coverObserver?.unobserve(card);
    const item = byId.get(card.dataset.gameId);
    image.addEventListener("error", () => {
      fitCover(image);
      image.removeAttribute("srcset");
      image.removeAttribute("sizes");
      image.src = fallbackCover(item);
    }, { once: true });
    image.src = coverImageSource(item);
  }
  function refreshCardCovers() {
    grid.querySelectorAll(".game-card").forEach(card => {
      const image = card.querySelector(".card-image");
      const item = byId.get(card.dataset.gameId);
      if (!image || !item || !image.getAttribute("src")) return;
      const cover = coverSource(item);
      addResponsiveCover(image, cover);
      image.src = coverImageSource(item);
      fitCover(image, item);
    });
  }
  grid.addEventListener("focusin", event => {
    const card = event.target.closest(".game-card");
    if (card) {
      loadCardImage(card);
      prefetchGame(byId.get(card.dataset.gameId), 150);
    }
  });
  // Start the page download before the click lands. A short delay avoids
  // downloading pages for cards the pointer only crosses on the way.
  grid.addEventListener("pointerover", event => {
    if (event.pointerType === "touch") return;
    const card = event.target.closest?.(".game-card");
    if (card && !card.contains(event.relatedTarget)) prefetchGame(byId.get(card.dataset.gameId));
  });
  grid.addEventListener("pointerdown", event => {
    const card = event.target.closest?.(".game-card");
    if (card) prefetchGame(byId.get(card.dataset.gameId), 0);
  });
  grid.addEventListener("click", event => {
    const button = event.target.closest("button");
    const card = button?.closest(".game-card");
    if (!card) return;
    const item = byId.get(card.dataset.gameId);
    if (button.classList.contains("save-game")) toggleFavorite(item);
    else if (button.classList.contains("card-collect")) window.TurboPlus?.pickCollection?.(item, button);
    else if (button.classList.contains("card-launch")) openItem(item);
  });

  // Clone the same structure on each search. Titles and URLs are set as
  // properties below so no catalog content is parsed as markup.
  const cardTemplate = document.createElement("template");
  cardTemplate.innerHTML = `
    <article class="game-card">
      <button type="button" class="card-launch">
        <span class="card-art">
          <img class="card-image" width="400" height="400" loading="lazy" decoding="async" alt="">
          <span class="card-play" aria-hidden="true"><svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="m6 3 11 7L6 17Z"/></svg></span>
          <span class="card-category"></span>
        </span>
        <span class="card-name"></span>
      </button>
      <button type="button" class="card-collect" aria-label="Add to collection" title="Add to collection"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
      <button type="button" class="save-game"></button>
    </article>`;
  function createCard(item, index) {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const button = card.firstElementChild;
    const art = button.firstElementChild;
    const image = art.firstElementChild;
    const name = button.lastElementChild;
    const save = card.lastElementChild;
    const unavailable = item.sourceStatus === "unavailable";
    card.classList.toggle("source-unavailable", unavailable);
    card.dataset.gameId = item.id;
    button.setAttribute("aria-label", `Open ${item.title}`);
    if (unavailable) button.title = item.sourceIssue || "A matching playable source is still needed.";
    const eager = index < 4 && document.body.classList.contains("is-browsing");
    if (eager) image.loading = "eager";
    image.fetchPriority = index < 4 ? "high" : "low";
    image.alt = `${item.title} cover`;
    const cover = coverSource(item);
    addResponsiveCover(image, cover);
    fitCover(image, item);
    if (eager || !coverObserver) loadCardImage(card);
    else coverObserver.observe(card);
    const playMode = genre === "multiplayer" && item.tags?.includes("multiplayer")
      ? item.tags.includes("online") ? "Online" : "Local play"
      : "";
    art.children[2].textContent = editionLabel(item) || (unavailable ? "Needs source" : playMode || item.category);
    if (item.sourceBytes > 2 * 1024 * 1024) {
      const size = document.createElement("span");
      size.className = "card-size";
      size.textContent = "Large game";
      size.title = `Game page: ${(item.sourceBytes / 1048576).toFixed(1)} MB before compression, plus any additional game assets.`;
      art.append(size);
    }
    name.textContent = item.title;
    name.title = item.title;
    updateSaveButton(save, item);
    return card;
  }
  function appendCards(start) {
    const fragment = document.createDocumentFragment();
    visible.slice(start, displayed).forEach((item, index) => fragment.append(createCard(item, start + index)));
    grid.append(fragment);
    more.hidden = displayed >= visible.length;
    more.textContent = `Show more (${Math.max(0, visible.length - displayed)} remaining)`;
  }
  function render({ preserveGrid = false } = {}) {
    if (libraryDeferred) return;
    const pickHadFocus = quickPick.contains(document.activeElement);
    const focusedCard = preserveGrid ? document.activeElement?.closest(".game-card") : null;
    const focusedId = focusedCard?.dataset.gameId;
    const focusedIndex = focusedCard ? [...grid.children].indexOf(focusedCard) : -1;
    const focusedControl = document.activeElement?.classList.contains("save-game") ? ".save-game" : ".card-launch";
    const previousLimit = displayed;
    dismissPick();
    const query = normalize(search.value);
    const terms = query ? query.split(" ") : [];
    const compactQuery = query.replaceAll(" ", "");
    const variants = query ? searchVariants(query) : [];
    let matches = matchingItems(query, terms, compactQuery, variants);
    let fuzzyUsed = false;
    if (!matches.length && query) {
      const fuzzy = fuzzyMatchingItems(query);
      if (fuzzy.length) { matches = fuzzy; fuzzyUsed = true; }
    }
    const correction = query ? spellingSuggestion(search.value) : "";
    const showAssist = Boolean(query) && (!matches.length || fuzzyUsed || (correction && matches.length <= 5));
    const scoped = matches.filter(item => (category !== "popular" || item.featured)
      && (genre === "all" || genresById.get(item.id).includes(genre)));
    visible = sortMatches(scoped, query, terms, compactQuery);
    updateSearchAssist(matches.length, fuzzyUsed, correction, showAssist);
    updateGenres(matches);
    updateDiscoveryTools();
    document.body.classList.toggle("is-browsing", category !== "popular" || genre !== "all" || Boolean(search.value.trim()));
    catalogTitleNode.textContent = category === "saved" ? "Saved" : category === "recent" ? "Recently opened" : category === "starters" ? "Starter games" : category === "new" ? "New games" : "Browse";
    starterNoteNode.hidden = category !== "starters";
    displayed = preserveGrid ? previousLimit : 96;
    const focusedResult = focusedId ? visible.findIndex(item => item.id === focusedId) : -1;
    if (focusedResult >= displayed) displayed = Math.ceil((focusedResult + 1) / 96) * 96;
    coverObserver?.disconnect();
    grid.replaceChildren();
    count.textContent = `${visible.length.toLocaleString()} ${visible.length === 1 ? "item" : "items"} · ${categoryNames[category]}${genre !== "all" ? ` · ${genreNames.get(genre)}` : ""}`;
    updateMobileFilterSummary();
    const noLibrary = !search.value.trim() && (category === "saved" && favorites.size === 0 || category === "recent" && recent.length === 0);
    const noSavedMatch = Boolean(search.value.trim()) && category === "saved" && favorites.size > 0;
    emptyIconNode.textContent = noLibrary ? category === "saved" ? "♡" : "↶" : noSavedMatch ? "♡" : "⌕";
    emptyTitleNode.textContent = noLibrary ? category === "saved" ? "Nothing saved yet" : "No recent titles" : noSavedMatch ? "No saved matches" : "No matches";
    emptyDescriptionNode.textContent = noLibrary
      ? category === "saved" ? "Tap a heart to save a title. Saved games stay in this browser." : "Open a game to add it here."
      : noSavedMatch ? "None of your saved games match this search. Try another word or browse all titles."
      : search.value.trim() ? (matches.length ? "No titles match every filter. Clear a filter to widen the results." : "Check the spelling, try fewer words, or reset the filters.")
      : "Try a genre, another filter, or reset everything.";
    clearSearchNode.textContent = noLibrary ? "Browse all" : "Reset filters";
    empty.hidden = visible.length > 0;
    grid.hidden = visible.length === 0;
    appendCards(0);
    if (focusedCard) {
      const cards = [...grid.children];
      const nextCard = cards.find(card => card.dataset.gameId === focusedId) || cards[Math.min(focusedIndex, cards.length - 1)];
      const nextControl = nextCard?.querySelector(focusedControl) || document.querySelector("#clear-search");
      nextControl.focus({ preventScroll: true });
      nextControl.scrollIntoView({ block: "nearest", behavior: "instant" });
    } else if (pickHadFocus) (pickButton.disabled ? tabs.find(tab => tab.dataset.category === category) : pickButton)?.focus({ preventScroll: true });
    window.dispatchEvent(new CustomEvent("turbo:render"));
  }

  function updateSearchAssist(matchCount, fuzzyUsed, correction, show) {
    const box = document.querySelector("#search-assist");
    const text = document.querySelector("#search-assist-text");
    const apply = document.querySelector("#search-assist-apply");
    if (!box || !text || !apply) return;
    const term = search.value.trim();
    if (!term || !show) { box.hidden = true; return; }
    box.hidden = false;
    if (!matchCount) text.textContent = correction ? `No exact matches for “${term}”. Did you mean “${correction}”?` : `No exact matches for “${term}”.`;
    else if (fuzzyUsed) text.textContent = `No exact match for “${term}”. Showing close matches.${correction ? ` Did you mean “${correction}”?` : ""}`;
    else text.textContent = `Showing matches for “${term}”.${correction ? ` Did you mean “${correction}”?` : ""}`;
    apply.hidden = !correction;
    apply.textContent = correction ? `Search for “${correction}”` : "";
    apply.dataset.correction = correction || "";
  }
  function updateMobileFilterSummary() {
    const active = Number(genre !== "all") + Number(sort.value !== "recommended") + Number(hideUnavailable.checked) + (window.TurboPlus?.activeCount?.() || 0);
    mobileFilterCountNode.textContent = active;
    mobileFilterCountNode.hidden = active === 0;
    mobileFilterToggle.setAttribute("aria-label", active ? `Filters, ${active} active` : "Filters");
    mobileFilterResultsNode.textContent = `${visible.length.toLocaleString()} ${visible.length === 1 ? "title" : "titles"} · ${categoryNames[category]}`;
    applyMobileFiltersNode.textContent = `Show ${visible.length.toLocaleString()} ${visible.length === 1 ? "title" : "titles"}`;
    resetMobileFiltersNode.disabled = active === 0;
  }
  function closeMobileFilters(restoreFocus = true, showResults = false) {
    if (mobileFilterDialog.open) mobileFilterDialog.close();
    mobileFilterToggle.setAttribute("aria-expanded", "false");
    if (restoreFocus && narrowFilters.matches && !dialog.open) {
      if (showResults) document.querySelector("#catalog").scrollIntoView({ block: "start", behavior: "instant" });
      mobileFilterToggle.focus({ preventScroll: true });
      if (!showResults) mobileFilterToggle.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }
  function initializeMobileFilters() {
    const genreSection = document.querySelector(".genre-section");
    const options = document.querySelector(".collection-filters");
    const genreHome = document.createComment("genre filters home");
    const optionsHome = document.createComment("collection options home");
    genreSection.before(genreHome);
    options.before(optionsHome);
    const syncLayout = () => {
      const focused = document.activeElement;
      if (narrowFilters.matches) {
        const movingFocus = genreSection.contains(focused) || options.contains(focused);
        mobileFilterContent.append(genreSection, options);
        if (movingFocus) mobileFilterToggle.focus();
      } else {
        const restore = mobileFilterDialog.contains(focused) || focused === mobileFilterToggle;
        closeMobileFilters(false);
        genreHome.after(genreSection);
        optionsHome.after(options);
        if (restore) {
          const target = genreSection.contains(focused) || options.contains(focused) ? focused : genreSection.querySelector('[aria-pressed="true"]') || genreButtons[0];
          target?.focus();
        }
      }
    };
    mobileFilterToggle.addEventListener("click", () => {
      if (!narrowFilters.matches || dialog.open) return;
      updateMobileFilterSummary();
      mobileFilterDialog.showModal();
      mobileFilterToggle.setAttribute("aria-expanded", "true");
      document.querySelector("#close-mobile-filters").focus();
    });
    document.querySelector("#close-mobile-filters").addEventListener("click", () => closeMobileFilters());
    document.querySelector("#apply-mobile-filters").addEventListener("click", () => closeMobileFilters(true, true));
    document.querySelector("#reset-mobile-filters").addEventListener("click", () => {
      clearTimeout(searchTimer);
      genre = "all";
      sort.value = "recommended";
      hideUnavailable.checked = false;
      writeFilters();
      render();
      genreButtons[0].focus({ preventScroll: true });
    });
    mobileFilterDialog.addEventListener("cancel", event => { event.preventDefault(); closeMobileFilters(); });
    mobileFilterDialog.addEventListener("keydown", event => {
      if (event.key !== "Tab" || event.ctrlKey || event.metaKey || event.altKey) return;
      const targets = [...mobileFilterDialog.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
        .filter(node => node.tabIndex >= 0 && node.getClientRects().length > 0);
      const first = targets[0];
      const last = targets.at(-1);
      if (!first) return;
      const active = document.activeElement;
      if (event.shiftKey ? active === first || !targets.includes(active) : active === last || !targets.includes(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    });
    mobileFilterDialog.addEventListener("click", event => { if (event.target === mobileFilterDialog) closeMobileFilters(); });
    mobileFilterDialog.addEventListener("close", () => {
      mobileFilterToggle.setAttribute("aria-expanded", "false");
      if (narrowFilters.matches && !dialog.open) mobileFilterToggle.focus({ preventScroll: true });
    });
    if (narrowFilters.addEventListener) narrowFilters.addEventListener("change", syncLayout);
    else narrowFilters.addListener(syncLayout);
    syncLayout();
  }

  function closeSharePanel(restoreFocus = false) {
    shareGeneration++;
    playerShare.hidden = true;
    shareGame.setAttribute("aria-expanded", "false");
    copyLink.removeAttribute("aria-disabled");
    copyLink.textContent = "Copy link";
    shareFeedback.textContent = "";
    if (restoreFocus && dialog.open) shareGame.focus({ preventScroll: true });
  }
  function syncPlayerTools(item) {
    closeSharePanel();
    updateSaveButton(playerSave, item);
    document.querySelector("#player-save-feedback").textContent = "";
    document.querySelector("#player-category").textContent = editionLabel(item) || categoryNames[item.category] || "Game";
    const link = new URL(location.href);
    link.search = "";
    link.hash = "";
    link.searchParams.set("play", item.id);
    shareLink.value = link.href;
  }
  function prepareEmulator(item, html, escapeAttribute) {
    const coinOp = item.playerAssets === "cabinet";
    // A third-party tab-title and key redirect script is unrelated to the
    // emulator. Remove only the known append block, keeping the loader intact.
    html = html.replace(/var\s+script\s*=\s*document\.createElement\("script"\);\s*script\.src\s*=\s*"https:\/\/cdn\.jsdelivr\.net\/gh\/a456pur\/seraph@ae2fcc6d6a9cd051654fcc0519080db1f79cf2a7\/storage\/js\/cloak\.js";\s*document\.body\.appendChild\(script\);/g, "");
    const css = new URL("vendor/games/emulator-start.css", document.baseURI);
    const stylusOnly = html.includes("data-turbo-stylus");
    const snesMouse = html.includes("data-turbo-snes-mouse");
    const button = '<button id="startButton">PLAY</button>';
    if (html.includes(button)) {
      const cover = escapeAttribute(new URL(coverSource(item), document.baseURI).href);
      const megabytes = html.slice(0, 1024).match(/data-download-mb="(\d{1,4})"/)?.[1];
      const sizeHint = megabytes ? `<span class="download-size">${megabytes} MB download</span>` : "";
      html = html.replace(/<link\s+[^>]*href="https:\/\/fonts\.googleapis\.com\/css2\?family=Press\+Start\+2P(?:&amp;|&)display=swap"[^>]*>/i, "");
      html = html.replace(button, () => `<link rel="stylesheet" href="${css.href}">
        <div class="emulator-intro">
          <button id="startButton" aria-label="PLAY" type="button">Play</button>
          <img class="game-cover" src="${cover}" alt="" fetchpriority="low">
          ${stylusOnly ? '<span class="stylus-hint">Click or tap the lower screen to play.</span>'
            : snesMouse ? `<span class="game-keys">Move the glove onto Mario and click to start.</span>
              <span class="touch-hint">Slide to move the glove. Tap when it points at Mario. Hold, then drag to draw.</span>`
            : `<span class="game-keys">
            ${coinOp ? '<span class="game-key"><kbd>V</kbd>Insert coin</span>' : ""}
            <span class="game-key"><kbd>Enter</kbd>Start</span>
            <span class="game-key"><kbd>← ↑ ↓ →</kbd>Move</span>
            <span class="game-key"><kbd>Z X</kbd>Action</span>
          </span>
          <span class="touch-hint">${coinOp ? "Tap Select to insert a coin, then Start." : "Use the on-screen controls to play."}</span>`}
          ${sizeHint}
        </div>`);
    }
    // Keep each launcher’s URL generation, padding, archive name and core.
    // Replace just the merge call in the three known split-file templates.
    const merge = "mergeFiles(parts, updateLoadingProgress)";
    if (html.includes(merge) && html.includes("window.gameconfig") && html.includes('id="loading-progress"')) {
      const helper = new URL("vendor/games/emulator-parts.js", document.baseURI);
      const archive = html.includes("window.gameconfig.romName")
        ? '{ name: window.gameconfig.romName, type: "application/zip" }'
        : html.includes('"Pokeblack.7z"') ? '{ name: "Pokeblack.7z", type: "application/x-7z-compressed" }' : null;
      if (archive || html.includes("URL.createObjectURL(mergedBlob)")) {
        html = html.replace(/<head\b[^>]*>/i, head => head + '<link rel="stylesheet" href="' + css.href + '"><script src="' + helper.href + '"><\/script>');
        html = html.replace(merge, () => '(window.downloadEmulatorGame || mergeFiles)(parts, updateLoadingProgress, ' + archive + ')');
      }
    }
    if (coinOp && !html.includes(css.href) && matchMedia("(pointer: coarse)").matches) {
      html = html.replace(/<head\b[^>]*>/i, head => head + `<link rel="stylesheet" href="${css.href}">`);
    }
    // Start the engine scripts and CSS together, without requesting
    // any game data ahead of Play.
    const dataPath = html.match(/\bEJS_pathtodata\s*=\s*["'](https:\/\/cdn\.jsdelivr\.net\/gh\/[\w.@/-]+)["']/)?.[1];
    if (!dataPath) return html;
    const engine = dataPath.endsWith("/") ? dataPath : dataPath + "/";
    const defaults = {};
    if (matchMedia("(pointer: coarse)").matches) {
      if (!html.includes("virtual-gamepad")) defaults["virtual-gamepad"] = stylusOnly ? "disabled" : "enabled";
      // The default downward-movement trigger opens the menu mid-stroke.
      // The other mode ignores touch events and still provides a menu button.
      if (stylusOnly || snesMouse || item.playerAssets === "nds") defaults.menubarBehavior = "anywhere";
    }
    // Relative mouse mode captures the pointer. DS games need absolute
    // coordinates so that the stylus lands on the item under the cursor.
    if (item.playerAssets === "nds") {
      defaults.melonds_touch_mode = "Touch";
      defaults.desmume_pointer_type = "touch";
    }
    if (Object.keys(defaults).length) {
      // Keep explicit settings in the launcher and the player's own overrides.
      const json = JSON.stringify(defaults);
      if (html.includes("EJS_defaultOptions")) {
        html = html.replace(/\bEJS_defaultOptions\s*=\s*\{/, match => match + json.slice(1, -1) + ",");
      } else {
        html = html.replace(/<head\b[^>]*>/i, head => head + `<script>window.EJS_defaultOptions=${json};<\/script>`);
      }
    }
    if (html.includes(engine + "loader.js") && !dataSaver()) {
      // This loader uses import(). A classic preload would download the
      // same module twice because the browser uses different credentials.
      const modules = engine.startsWith("https://cdn.jsdelivr.net/gh/ap-math-class/emu@");
      const hints = ["loader.js", "emulator.min.js", "emulator.min.css"].map(file => {
        if (modules && file === "emulator.min.js") return `<link rel="modulepreload" href="${engine + file}">`;
        return `<link rel="preload" as="${file.endsWith(".css") ? "style" : "script"}" href="${engine + file}">`;
      }).join("");
      html = html.replace(/<head\b[^>]*>/i, head => head + hints);
    }
    return html;
  }
  // Retry temporary failures with a short bounded backoff for the local game
  // document and its shared support files. A missing file goes straight to
  // recovery. Retry-After is respected; a long rate-limit window is not retried.
  const TEMPORARY_STATUSES = [408, 425, 429, 500, 502, 503, 504];
  function retryAfterMs(response) {
    const raw = response.headers?.get?.("Retry-After");
    if (!raw) return 0;
    const text = raw.trim();
    if (/^\d+$/.test(text)) return Number(text) * 1000;
    const at = Date.parse(text);
    return Number.isFinite(at) ? Math.max(0, at - Date.now()) : 0;
  }
  function waitForRetry(ms, signal) {
    if (!ms) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener?.("abort", onAbort);
        if (error) reject(error); else resolve();
      };
      const onAbort = () => finish(signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" }));
      const timer = setTimeout(() => finish(), ms);
      if (signal) {
        if (signal.aborted) { finish(onAbortError()); return; }
        signal.addEventListener("abort", onAbort, { once: true });
      }
    });
  }
  function onAbortError() {
    return Object.assign(new Error("Aborted"), { name: "AbortError" });
  }
  function pageStatusMessage(status) {
    if (status === 404) return "The game page was not found (HTTP 404). This source may have changed. Try again or choose another game.";
    if (status === 403) return "The server refused this game page (HTTP 403: access denied). Check your connection and try again.";
    if (status === 429) return "The server is busy (HTTP 429). Wait a moment, then try again.";
    if (status === 410) return "The game page is no longer available (HTTP 410).";
    if (status >= 500) return "The game server is temporarily unavailable (HTTP " + status + "). Try again in a moment.";
    return "A file needed to start this game could not be downloaded (HTTP " + status + "). Check your connection and try again.";
  }
  async function fetchGamePage(source, signal, options = {}) {
    const attempts = Math.max(1, options.attempts || 2);
    const init = signal ? { signal } : {};
    for (let attempt = 1; ; attempt++) {
      let response;
      try {
        response = await fetch(source, init);
      } catch (error) {
        if (signal?.aborted || !(error instanceof TypeError) || attempt >= attempts) throw error;
        const delay = Math.min(2000, 400 * (2 ** (attempt - 1)));
        options.onRetry?.({ attempt, attempts, delay, reason: "The connection was interrupted." });
        await waitForRetry(delay, signal);
        continue;
      }
      if (!TEMPORARY_STATUSES.includes(response.status)) return response;
      const retryAfter = retryAfterMs(response);
      if (retryAfter > 30000 || attempt >= attempts) {
        if (!response.ok) {
          const failure = new Error(pageStatusMessage(response.status));
          failure.pageMessage = failure.message;
          failure.retryAfter = retryAfter;
          if (retryAfter > 30000) failure.pageMessage += " The server asked to wait " + Math.ceil(retryAfter / 1000) + " seconds before another try.";
          response.body?.cancel().catch(() => {});
          throw failure;
        }
        return response;
      }
      response.body?.cancel().catch(() => {});
      const delay = retryAfter > 0 ? Math.max(300, Math.min(retryAfter, 30000)) : Math.min(2000, 400 * (2 ** (attempt - 1)));
      options.onRetry?.({ attempt, attempts, delay, status: response.status, reason: pageStatusMessage(response.status) });
      await waitForRetry(delay, signal);
    }
  }

  // Only these local support files are reused. Their code still runs in the
  // isolated frame with a new save store and a fresh nonce on every launch.
  const playerAssets = new Map();
  const playerAssetLoads = new Map();
  // Only a listed script can be requested by catalog metadata. Confirm its
  // actual location in the downloaded page too, in case their versions differ.
  const playerHelpers = new Map([
    ["nds", "vendor/games/nds-input.js"],
    ["cabinet", "vendor/games/cabinet-controls.js"],
    ["snesMouse", "vendor/games/snes-mouse.js"],
    ["parts", "library-source/html5-games/unity-parts.js"],
    ["clickteam", "library-source/html5-games/clickteam-archive.js"],
    ["construct", "vendor/games/construct-paths.js"],
    ["playables", "vendor/games/playables-host.js"],
    ["effects", "vendor/games/local-effects.js"],
    ["howler", "vendor/games/howler/howler.min.js"],
    ["jquery2", "vendor/games/jquery/jquery-2.1.1.min.js"],
    ["jquery3", "vendor/games/jquery/jquery-3.4.1.min.js"]
  ]);
  const helperURLs = new Map(Array.from(playerHelpers.values(),
    path => [new URL(path, document.baseURI).href, path]));
  async function playerAsset(path, signal) {
    if (playerAssets.has(path)) return playerAssets.get(path);
    // Switching games aborts the old fetch synchronously. Its rejected
    // promise can still be in the map until the next microtask.
    const prior = playerAssetLoads.get(path);
    if (prior && !prior.signal?.aborted) return prior.load;
    const load = (async () => {
      const css = path.endsWith(".css");
      const mime = css ? /^text\/css\b/i : /^(?:application|text)\/(?:x-)?javascript\b/i;
      const response = await fetchGamePage(new URL(path, document.baseURI), signal);
      if (!response.ok || new URL(response.url).origin !== location.origin ||
          !mime.test(response.headers.get("Content-Type") || "")) {
        throw new Error("Player file unavailable");
      }
      const source = await response.text();
      if (!source.trim() || /<\/(?:script|style)\b/i.test(source)) throw new Error("Invalid player file");
      const tag = css ? `<style>${source}</style>` : `<script>\n${source}\n<\/script>`;
      playerAssets.set(path, tag);
      return tag;
    })();
    const pending = { load, signal };
    playerAssetLoads.set(path, pending);
    try { return await load; } finally {
      if (playerAssetLoads.get(path) === pending) playerAssetLoads.delete(path);
    }
  }

  // A hovered or focused card starts its page download early. The text is
  // kept for a few cards and reused by the launch, so repeat opens are instant.
  const prefetchedPages = new Map();
  const prefetchedSizes = new Map();
  const prefetchTimers = new Map();
  // Characters, not network bytes. The limits follow the memory caching setting.
  const prefetchMaxPageBytes = 1536 * 1024;
  function memoryCachePolicy() {
    const mode = document.documentElement.dataset.memoryCache || "balanced";
    if (mode === "off") return { pages: 0, chars: 0 };
    if (mode === "high") return { pages: 8, chars: 4 * 1024 * 1024 };
    return { pages: 4, chars: 2 * 1024 * 1024 };
  }
  function preloadMode() {
    if (dataSaver()) return "off";
    const mode = document.documentElement.dataset.gamePreload || "hover";
    return ["off", "hover", "eager"].includes(mode) ? mode : "hover";
  }
  function trimPrefetchedPages(keepId) {
    const { pages, chars } = memoryCachePolicy();
    if (pages <= 0 || chars <= 0) { prefetchedPages.clear(); prefetchedSizes.clear(); return; }
    let total = 0;
    for (const size of prefetchedSizes.values()) total += size;
    while (prefetchedPages.size > pages || total > chars) {
      const victim = [...prefetchedPages.keys()].find(id => id !== keepId && id !== activeItem?.id);
      if (!victim) break;
      total -= prefetchedSizes.get(victim) || 0;
      prefetchedPages.delete(victim);
      prefetchedSizes.delete(victim);
    }
  }
  function rememberPage(id, promise, chars = 0) {
    const { pages, chars: limit } = memoryCachePolicy();
    if (pages <= 0 || limit <= 0 || chars > limit) return;
    prefetchedPages.delete(id);
    prefetchedPages.set(id, promise);
    prefetchedSizes.set(id, chars);
    trimPrefetchedPages(id);
  }
  function forgetPage(id) {
    prefetchedPages.delete(id);
    prefetchedSizes.delete(id);
  }
  function prefetchGame(item, delay = 110) {
    if (!item || preloadMode() === "off" || memoryCachePolicy().pages <= 0 || prefetchedPages.has(item.id) || item.sourceStatus === "unavailable"
        || item.directLaunch || officialPage(item) || libraryDeferred) return;
    if (item.sourceBytes > prefetchMaxPageBytes || dataSaver()) return;
    const pending = prefetchTimers.get(item.id);
    if (pending) clearTimeout(pending);
    const wait = preloadMode() === "eager" ? Math.min(delay, 90) : delay;
    prefetchTimers.set(item.id, setTimeout(() => {
      prefetchTimers.delete(item.id);
      if (preloadMode() === "off" || dataSaver() || memoryCachePolicy().pages <= 0 || prefetchedPages.has(item.id) || prefetchedPages.size >= memoryCachePolicy().pages
          || (dialog.open && activeItem?.id === item.id)) return;
      // Only a small page plus the shared save bridge is warmed before the
      // click. Large games wait until the player actually requests them.
      playerAsset("vendor/indexeddb/indexeddb.js").catch(() => {});
      playerAsset("player-compat.js").catch(() => {});
      const source = new URL(localSource(item), document.baseURI);
      const entry = fetch(source).then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        if ((Number(response.headers.get("content-length")) || 0) > prefetchMaxPageBytes) throw new Error("Game page is large");
        return response.text();
      }).then(html => {
        if (html.length > prefetchMaxPageBytes) throw new Error("Game page is large");
        if (prefetchedPages.get(item.id) === entry) {
          prefetchedSizes.set(item.id, html.length);
          trimPrefetchedPages(item.id);
        }
        return html;
      }).catch(error => {
        if (prefetchedPages.get(item.id) === entry) forgetPage(item.id);
        throw error;
      });
      entry.catch(() => {});
      rememberPage(item.id, entry, 1);
    }, wait));
  }
  let eagerPreloadTimer = 0;
  function startEagerPreload() {
    clearTimeout(eagerPreloadTimer);
    if (preloadMode() !== "eager" || libraryDeferred || dialog.open) return;
    const picks = items.filter(item => item && item.sourceStatus !== "unavailable" && !item.directLaunch && !officialPage(item)
      && !(item.sourceBytes > prefetchMaxPageBytes) && /^(?:games\/|library-source\/html5-games\/tgo-)/.test(item.source || "")).slice(0, 6);
    for (let index = 0; index < picks.length; index += 1) prefetchGame(picks[index], 220 + index * 120);
  }
  window.addEventListener("turbo:performance", () => {
    if (preloadMode() === "off") {
      prefetchedPages.clear();
      prefetchedSizes.clear();
    } else trimPrefetchedPages(null);
    refreshCardCovers();
    if (preloadMode() === "eager") startEagerPreload();
  });

  async function profileScript(path, attribute, profile, signal) {
    if (!profile || !/^[a-z0-9-]+$/.test(profile)) return "";
    const script = await playerAsset(path, signal);
    return script.replace("<script>", `<script data-${attribute}="${profile}">`);
  }

  function stripOptionalAdScripts(html) {
    // Optional ad and analytics bootstraps must not block or delay a game.
    // Their globals are stubbed by player-compat.js when a page still calls them.
    const optionalUrl = /^(?:https?:)?\/\/(?:[a-z0-9-]+\.)*(?:googletagmanager\.com|google-analytics\.com|googlesyndication\.com|doubleclick\.net|googleadservices\.com|google\.com\/jsapi|apis\.google\.com\/js\/platform\.js|gamemonetize\.com|poki\.com|poki\.io|st39\.icu|cloudflareinsights\.com|imasdk\.googleapis\.com|2mdn\.net|yandex\.(?:ru|net|com)|adinplay\.com|btloader\.com|onesignal\.com|gameanalytics\.com|trackjs\.com|addthis\.com|crazygames\.com|gamedistribution\.com|gamepix\.com|cpmstar\.com|gamesnacks\.com|stormsw\.com|s3\.amazonaws\.com\/marketjs-us)/i;
    const optionalPath = /(?:^|\/)(?:poki-sdk[^/]*\.js|poki-master-loader\.js|gmsoftsdk[^/]*\.js|poki3\.js|gameanalytics\.js|cloak\.js)(?:[?#]|$)|\/gh\/st39\/sdk(?:@|\/)|\/gh\/bubblfan\/fancade@[^/]+\/poki-sdk\.js|\/gh\/bubblfan\/google-class@[^/]+\/monster-tracks\/Jump_Gamemonetize\.js/i;
    return html.replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, (tag, source) => {
      const url = source.trim();
      return optionalUrl.test(url) || optionalPath.test(url) ? "" : tag;
    });
  }

  async function preparePlayerAssets(item, signal) {
    if (officialPage(item)) return {};
    const arcade = item.playerAssets === "arcade" && /^[a-z0-9-]+$/.test(item.id)
      && item.source === "games/" + item.id + ".html";
    const cabinet = item.playerAssets === "cabinet";
    const touch = matchMedia("(pointer: coarse)").matches;
    const helper = (!cabinet || touch) && playerHelpers.get(item.playerAssets);
    const [storage, recovery, compatibility, styles, controls, game, support, save, pad, viewport, worlds] = await Promise.all([
      playerAsset("vendor/indexeddb/indexeddb.js", signal),
      playerAsset("vendor/games/source-recovery.js", signal),
      playerAsset("player-compat.js", signal),
      arcade && playerAsset("games/arcade/arcade.css", signal),
      arcade && playerAsset("games/arcade/arcade.js", signal),
      arcade && playerAsset("games/arcade/" + item.id + ".js", signal),
      helper && playerAsset(helper, signal),
      profileScript("vendor/games/godot-saves.js", "userfs", item.userFiles, signal),
      profileScript("vendor/games/touch-pad.js", "pad", touch && item.touchPad, signal),
      item.playerAssets === "clickteam" && import("./vendor/games/canvas-player.mjs"),
      isolatedWorldGames.has(item.source) ? playerAsset("vendor/games/world-files.js", signal) : ""
    ]);
    const input = support && usesEmulator(item) && (cabinet || item.playerAssets === "nds") ? support : "";
    return { bootstrap: storage + recovery + worlds + compatibility + save + pad + input, styles, controls, game, touch, viewport };
  }

  function supportsLocalFile(item) {
    return item?.sourceStatus === "unavailable" && usesEmulator(item)
      && /^(?:nes|snes|gba|mgba|nds|segaMD|parallel_n64|psx|arcade)$/.test(item.fileCore);
  }
  async function loadItem(item, { focusOnReady = false, playFile = false } = {}) {
    const localCopy = playFile && supportsLocalFile(item);
    focusAfterRestart = focusOnReady;
    focusAfterFullscreen = false;
    flushSave();
    clearTimeout(launchTimer);
    clearTimeout(nativeStartupTimer);
    loadController?.abort();
    loadController = new AbortController();
    activeItem = item;
    playerLaunchStart = performance.now();
    const queuedPrefetch = prefetchTimers.get(item.id);
    if (queuedPrefetch) { clearTimeout(queuedPrefetch); prefetchTimers.delete(item.id); }
    syncPlayerTools(item);
    activeNonce = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    const nonce = activeNonce;
    hideSaveTip();
    runtimeIssue = "";
    // A personal file might not match the original game or version. Keep
    // existing saves private and leave them intact, even on a failed boot.
    const config = { turboGames: 1, nonce, parentOrigin: location.origin, temporary: localCopy, openFL: item.openFL,
      bigScreen: document.documentElement.dataset.bigscreen === "on",
      focusMode: document.body.classList.contains("tg-focus-mode"),
      local: localCopy ? {} : readSave(item), session: localCopy ? {} : sessionSaves.get(item.id) || {} };
    if (performanceOriginal(item)) config.performance = performanceFrameConfig();
    if (!localCopy && isolatedWorldGames.has(item.source)) config.worldFiles = isolatedWorldGames.get(item.source);
    // Set srcdoc before insertion: a fresh iframe replaces its initial blank
    // document instead of adding child navigations to the browser Back stack.
    // Clear the old frame first so its large game document is released before
    // the next one is created (important when switching games in one session).
    frame.removeEventListener("load", onFrameLoad);
    frame.removeAttribute("srcdoc");
    frame.removeAttribute("src");
    frame.removeAttribute("name");
    delete frame.dataset.nativeLaunch;
    const nextFrame = frame.cloneNode(false);
    nextFrame.removeAttribute("srcdoc");
    nextFrame.removeAttribute("src");
    nextFrame.removeAttribute("name");
    delete nextFrame.dataset.nativeLaunch;
    nextFrame.toggleAttribute("data-file-player", localCopy);
    nextFrame.addEventListener("load", onFrameLoad);
    frame.remove();
    frame = nextFrame;
    frame.title = item.title;
    // Each launch starts with the standard restrictions, including after a
    // script-free publisher link. Game scripts never inherit popup escape.
    frame.setAttribute("sandbox", localCopy ? "allow-scripts allow-downloads" : sandboxFor(item));
    if (recovery.contains(document.activeElement)) {
      reloadGame.focus({ preventScroll: true });
    }
    recovery.hidden = true;
    window.TurboSourceRecovery.setCreatorLink(creatorLink, null);
    loading.hidden = false;
    loading.querySelector("h3").textContent = `Opening ${item.title}…`;
    document.querySelector("#slow-loading").hidden = true;
    document.querySelector("#loading-new-tab").href = openTab.href;
    const downloadStatus = document.querySelector("#download-status");
    const loadingProxyStatus = document.querySelector("#loading-proxy-status");
    if (loadingProxyStatus) { loadingProxyStatus.hidden = true; loadingProxyStatus.textContent = ""; }
    setLaunchProgress(null, "Game page loading");
    startLoadingClock();
    downloadStatus.textContent = item.sourceBytes > 2 * 1024 * 1024 ? `Game page: ${(item.sourceBytes / 1048576).toFixed(1)} MB uncompressed. Preparing the game and support files…` : "Preparing the game page and support files. Some games download more files after opening.";

    launchTimer = setTimeout(() => { if (activeNonce === nonce && !loading.hidden) document.querySelector("#slow-loading").hidden = false; }, 12000);
    if (item.sourceStatus === "unavailable" && !localCopy) {
      playerStatus.textContent = item.sourceIssue || "This game needs a working source before it can be played.";
      showRecovery(item.sourceIssue || "The original game files are unavailable. Choose another title from the collection.", true);
      return;
    }
    playerStatus.textContent = "";
    let timedOut = false;
    const requestController = loadController;
    const requestTimeout = setTimeout(() => { timedOut = true; requestController.abort(); }, 60000);
    try {
      const source = new URL(localCopy ? "games/file-player.html" : localSource(item), document.baseURI);
      if (!localCopy && item.directLaunch) {
        // The isolated document confirms startup itself. A separate HEAD
        // adds a round trip and cannot predict whether the actual GET works.
        // Prepared pages install the storage bridge before any game scripts.
        // Native navigation also gives URL-sensitive games a real document
        // address and avoids copying large bundles into srcdoc.
        frame.name = JSON.stringify(config);
        frame.dataset.nativeLaunch = "1";
        frame.src = source.href;
        nativeStartupTimer = setTimeout(() => {
          failNativeStartup(nonce, "The game page took too long to start. Try again or choose another game.");
        }, nativeStartupLimit);
        playerSurface.append(frame);
        return;
      }
      // A game must not start without its save bridge. Request known
      // dependencies with the game document and only retry the file that failed.
      const signal = requestController.signal;
      let cachedPage = null;
      const prefetched = localCopy ? null : prefetchedPages.get(item.id);
      if (prefetched) {
        forgetPage(item.id);
        cachedPage = await prefetched.catch(() => null);
        if (activeNonce !== nonce) return;
      }
      let response = null;
      let support;
      if (cachedPage !== null) {
        // Keep the downloaded page available if a support file needs a retry.
        rememberPage(item.id, Promise.resolve(cachedPage), cachedPage.length);
        support = await preparePlayerAssets(item, signal);
        if (activeNonce !== nonce) return;
        setLaunchProgress(100);
        downloadStatus.textContent = "Opening the downloaded game page.";
      } else {
        [response, support] = await Promise.all([
          fetchGamePage(source, signal, {
            attempts: 3,
            onRetry(info) {
              if (activeNonce !== nonce) return;
              const label = info.status === 429 ? "The server is busy (HTTP 429)."
                : info.status ? pageStatusMessage(info.status) : info.reason;
              downloadStatus.textContent = label + " Trying again in " + (info.delay >= 1000 ? Math.round(info.delay / 1000) + " s" : "under 1 s") +
                " (attempt " + (info.attempt + 1) + " of " + info.attempts + ")…";
            }
          }),
          preparePlayerAssets(item, signal)
        ]);
        if (!response.ok) {
          const failure = new Error(pageStatusMessage(response.status));
          failure.pageMessage = failure.message;
          throw failure;
        }
      }
      let html;
      if (cachedPage !== null) html = cachedPage;
      else if (response.body?.getReader) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const chunks = [];
        let received = 0;
        let lastUpdate = 0;
        const compressed = Boolean(response.headers.get("content-encoding"));
        const contentLength = compressed ? 0 : Number(response.headers.get("content-length")) || 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(decoder.decode(value, { stream: true }));
          received += value.byteLength;
          if (contentLength > 0) setLaunchProgress(Math.min(99, Math.max(4, Math.round((received / contentLength) * 92) + 4)));
          if (activeNonce === nonce && performance.now() - lastUpdate > 200) {
            const amount = received < 1048576 ? `${Math.ceil(received / 1024)} KB` : `${(received / 1048576).toFixed(1)} MB`;
            const percent = contentLength > 0 ? ` (${Math.min(100, Math.round((received / contentLength) * 100))}%)` : "";
            downloadStatus.textContent = `Game page: ${amount} downloaded${percent}. More files may load.`;
            lastUpdate = performance.now();
          }
        }
        chunks.push(decoder.decode());
        html = chunks.join("");
        if (contentLength > 0 && received < contentLength) {
          throw new Error("The game page stopped downloading early. Check your connection and try again.");
        }
        if (!html.trim()) throw new Error("The game page was empty. Try again in a moment.");
        setLaunchProgress(100);
      } else {
        html = await response.text();
        if (!html.trim()) throw new Error("The game page was empty. Try again in a moment.");
      }
      if (activeNonce !== nonce) return;
      if (!localCopy) rememberPage(item.id, Promise.resolve(html), html.length);
      if (localCopy) {
        if (!html.includes('data-core=""')) throw new Error("File player unavailable");
        html = html.replace('data-core=""', `data-core="${item.fileCore}"`);
      } else if (officialPage(item)) {
        // Only local, script-free information pages get this sandbox. The
        // publisher's site opens on a deliberate tap in its own normal tab.
        frame.setAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
        frame.srcdoc = html.replace(/<head>/i, () => `<head><base href="${source.href}">`);
        playerSurface.append(frame);
        rememberItem(item);
        return;
      }
      // This paired Google Sites bootstrap is only for its original parent.
      html = html.replace(/<script\s+src=(["'])(?:https?:)?\/\/www\.google\.com\/jsapi\1>\s*<\/script>\s*<script>\s*window\.parent\.maeExportApis_\(\);\s*<\/script>/gi, "");
      html = html.replace(/(<script\b[^>]*>\s*)window\.parent\.maeExportApis_\(\);(\s*<\/script>)/g, "$1try { window.parent.maeExportApis_?.(); } catch (e) {}$2");
      html = stripOptionalAdScripts(html);
      const ruffleRuntime = new URL("vendor/ruffle/ruffle.js", document.baseURI).href;
      html = html.replace(/(<script\b[^>]*\bsrc\s*=\s*["'])([^"']+)(["'][^>]*>)/gi, (tag, before, url, after) => {
        if (/(?:@ruffle-rs\/ruffle|ruffle(?:\.min)?\.js(?:[?#]|$))/.test(url)) return before + ruffleRuntime + after;
        // These local helpers precede the creator's asset base in the launcher.
        if (/\bdata-turbo-local\b/i.test(before)) return before + new URL(url, source).href + after;
        return tag;
      });
      // Match the opening delimiter. An apostrophe inside a double-quoted
      // asset directory (for example Seek's) is part of the URL.
      const configuredBase = html.match(/<base\b[^>]*\bhref\s*=\s*(["'])([^"'<>\s][^<>]*?)\1/i)?.[2];
      const base = configuredBase ? new URL(configuredBase, source).href : source.href;
      const escapeAttribute = value => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
      if (usesEmulator(item)) {
        if (!localCopy) config.emulator = true;
        html = prepareEmulator(item, html, escapeAttribute);
      }
      let flashHead = "";
      let flashConfig = "";
      if (item.category === "flash") {
        // Fetch the movie while Ruffle compiles. Match only a literal file
        // used by the launcher, never an arbitrary link in the page.
        const movie = html.match(/\b(?:SWF_URL\s*=\s*|player\.load\(\s*)(["'])([^"'\n<>]+?\.swf)\1/i);
        if (movie) {
          try {
            const url = new URL(movie[2], base);
            if ((url.protocol === "https:" || url.origin === location.origin) && !url.username && !url.password) {
              flashHead = `<link rel="preload" as="fetch" crossorigin="anonymous" href="${escapeAttribute(url.href)}">`;
            }
          } catch { /* Let the launcher handle unusual paths. */ }
        }
        // The old 5.5:3 wrapper crops the space available to taller movies.
        // Ruffle knows each movie's actual stage ratio, including on rotation.
        if (html.includes("5.5 / 3") && html.includes('id="flash-container"')) {
          flashHead += "<style>#flash-container{width:100%!important;height:100%!important}.black-box{display:none!important}</style>";
          flashConfig = 'letterbox:"on",scale:"showAll",';
        }
        // Software WebGL spends most of its frame budget compositing these
        // vector movies. Keep Ruffle's default for untested and Stage3D titles.
        if (document.documentElement.dataset.perfPreset === "ultra-low" &&
            /^library-source\/flash\/cl(?:run|bloons|ducklife|flappybird|vex2|thisistheonlylevel)\.html$/.test(item.source)) {
          flashConfig += 'preferredRenderer:"canvas",';
        }
      }
      // The original helper tag now has its absolute URL. Preserve data
      // attributes read through document.currentScript by Construct and audio.
      if (html.includes("data-turbo-local")) {
        const helper = html.match(/<script( data-turbo-local(?: data-[\w-]+="[^"<>]*")*) src="([^"<>]+)"><\/script>/);
        const path = helper && helperURLs.get(helper[2]);
        if (path) {
          const script = await playerAsset(path, signal);
          if (activeNonce !== nonce) return;
          html = html.replace(helper[0], () => script.replace("<script>", () => "<script" + helper[1] + ">"));
        }
      }
      if (support.game) {
        // An isolated frame can report the default desktop pointer while
        // its first scripts run. Keep the top-level touch hint available.
        if (support.touch || navigator.maxTouchPoints > 0) html = html.replace(/<html\b/i, "<html data-turbo-touch");
        // The standalone HTML still works outside TurboGames. Run the two
        // deferred scripts in order once the isolated frame has its body.
        html = html.replace('<link rel="stylesheet" href="arcade/arcade.css">', () => support.styles)
          .replace('<script defer src="arcade/arcade.js"><\/script>', "")
          .replace(`<script defer src="arcade/${item.id}.js"><\/script>`, "")
          .replace("</body>", () => support.controls + support.game + "</body>");
      }
      // A deep link can launch before the network probe has noticed an outage.
      // Only the parent can read the installed scripts through the service
      // worker. Resolve these first-party scripts there even when "online".
      // Older downloaded launchers reference all seven bundles. Keep their
      // original execution order while sharing each download across launches.
      const arcadePath = "library-source/original-arcade/";
      if (/^library-source\/html5-games\/tgo-[a-z0-9-]+\.html$/.test(item.source)
          && base === new URL(arcadePath, document.baseURI).href) {
        const scripts = [...html.matchAll(/<script src="(core|games-[a-z0-9-]+)\.js"><\/script>/g)];
        const code = await Promise.all(scripts.map(tag => playerAsset(arcadePath + tag[1] + ".js", signal)));
        if (activeNonce !== nonce) return;
        scripts.forEach((tag, index) => { html = html.replace(tag[0], () => code[index]); });
      } else if (document.documentElement.dataset.offline === "on" || navigator.onLine === false) {
        const tags = [...html.matchAll(/<script\b([^>]*?)\bsrc\s*=\s*["']([^"']+)["']([^>]*?)>\s*<\/script>/gi)];
        for (const tag of tags) {
          const attrs = tag[1] + tag[3];
          if (/\b(?:type|defer|async|integrity|crossorigin|nomodule|data-turbo-)\b/i.test(attrs)) continue;
          let scriptUrl;
          try { scriptUrl = new URL(tag[2], base); } catch { continue; }
          if (scriptUrl.origin !== location.origin || scriptUrl.search || scriptUrl.hash) continue;
          try {
            const scriptResponse = await fetchGamePage(scriptUrl, signal);
            if (!scriptResponse.ok) continue;
            const scriptText = await scriptResponse.text();
            if (!scriptText.trim() || /<\/script\b/i.test(scriptText)) continue;
            html = html.replace(tag[0], () => `<script>${scriptText}<\/script>`);
          } catch { /* Leave the original tag so its own error handling runs. */ }
        }
      }
      if (localArcade(item)) config.closeOnEscape = true;
      config.refreshOnReload = true;
      const serialized = JSON.stringify(config).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
      const rufflePath = JSON.stringify(new URL("vendor/ruffle/", document.baseURI).href);
      // Some Construct exports insert a new ad script after startup. The
      // loaders check these ids before fetching. Keep their existing markers.
      const sdkHosts = ["gamedistribution-jssdk", "gamemonetize-sdk"]
        .filter(id => !html.includes(`id="${id}"`) && !html.includes(`id='${id}'`))
        .map(id => `<script id="${id}"></script>`).join("");
      const bootstrap = `<base href="${escapeAttribute(base)}">${flashHead}${sdkHosts}<script>window.__TURBOGAMES_CONFIG__=${serialized};window.RufflePlayer=window.RufflePlayer||{};window.RufflePlayer.config={...(window.RufflePlayer.config||{}),${flashConfig}publicPath:${rufflePath}};<\/script>${support.bootstrap}`;
      const doctype = html.match(/^\uFEFF?\s*<!doctype[^>]*>/i);
      html = doctype ? html.slice(0, doctype[0].length) + bootstrap + html.slice(doctype[0].length) : bootstrap + html;
      // Before rewriting, make sure the gateway result is current. A stale or
      // unchecked gateway is refreshed once here, with a short wait limit, so
      // routing never stops silently after a long session. If the check is
      // slow or fails, the game loads directly and routing can recover later.
      if (!localCopy && window.TurboProxy?.ensureReady) {
        const plan = window.TurboProxy.nextCheck?.();
        if (plan?.due) downloadStatus.textContent = "Checking the proxy gateway before start…";
        await window.TurboProxy.ensureReady();
        if (activeNonce !== nonce) return;
        downloadStatus.textContent = "Starting the game…";
      }
      // Never proxy-rewrite a page that runs with same-origin storage access.
      if (window.TurboProxy?.rewriteHtml && !nativeStorageGames.has(item?.source)) html = window.TurboProxy.rewriteHtml(html);
      frame.srcdoc = html;
      if (support.viewport) {
        support.viewport.mountCanvasPlayer(playerSurface, frame, item.source, nonce,
          support.touch || navigator.maxTouchPoints > 0, signal);
      } else {
        playerSurface.append(frame);
      }
      if (!localCopy) rememberItem(item);
    } catch (error) {
      if (activeNonce === nonce && (timedOut || error.name !== "AbortError")) showRecovery(timedOut
        ? "The game page took too long to download. Check your connection, then try again or choose a smaller game."
        : error.pageMessage || "A file needed to start this game could not be downloaded. Check your connection and try again.");
    } finally { clearTimeout(requestTimeout); }
  }
  function recoveryGame() {
    const edition = byId.get(activeItem?.alternateId);
    if (edition?.playerAssets === "nds" && edition.sourceStatus !== "unavailable") return edition;
    const related = byId.get(activeItem?.relatedId);
    return related?.playerAssets === "arcade" && related.sourceStatus !== "unavailable" ? related : null;
  }
  function showRecovery(message, missing = false) {
    stopLoadingClock();
    focusAfterRestart = false;
    clearTimeout(launchTimer);
    clearTimeout(nativeStartupTimer);
    loading.hidden = true;
    playerStatus.textContent = "";
    const hasCreatorLink = window.TurboSourceRecovery.setCreatorLink(creatorLink, missing ? activeItem?.externalUrl : null);
    const desktopDemo = hasCreatorLink && activeItem.externalKind === "desktop";
    const other = missing && recoveryGame();
    playAlternate.hidden = !other;
    playAlternate.textContent = other && other.id === activeItem.relatedId ? "Try " + other.title : "Play DS edition";
    playLocalFile.hidden = !missing || !supportsLocalFile(activeItem);
    const icon = recovery.querySelector(".recovery-icon");
    icon.replaceChildren(hasCreatorLink ? openTab.querySelector("svg").cloneNode(true) : missing ? "!" : "↻");
    recovery.classList.toggle("has-creator", hasCreatorLink);
    creatorLink.textContent = desktopDemo ? "View desktop demo" : "Open official game page ↗";
    document.querySelector("#recovery-title").textContent = desktopDemo ? "Desktop demo available"
      : hasCreatorLink ? "Play on the official game page"
      : !playLocalFile.hidden ? "Game source unavailable"
      : other && other.id === activeItem.relatedId ? "Web edition discontinued"
      : other ? "Flash source unavailable"
      : missing ? "This title needs a new source" : "This game couldn't load";
    document.querySelector("#recovery-description").textContent = playLocalFile.hidden ? message
      : "The original host no longer has a required game file. If you have your own copy, you can play it here without uploading it.";
    document.querySelector("#retry-game").hidden = missing;
    recovery.hidden = false;
    window.dispatchEvent(new CustomEvent("turbo:fail", { detail: { item: activeItem } }));
  }
  function openItem(item, navigate = true) {
    closeMobileFilters(false);
    clearTimeout(searchTimer);
    writeFilters();
    if (navigate) {
      const url = new URL(location.href);
      url.searchParams.set("play", item.id);
      history.pushState({ ...history.state, turboPlayer: true }, "", url);
    }
    window.dispatchEvent(new CustomEvent("turbo:open", { detail: { item } }));
    dialogTitle.textContent = item.title;
    const fullSite = new URL(location.href);
    fullSite.searchParams.delete("embed");
    fullSite.searchParams.set("play", item.id);
    fullSite.hash = "";
    openTab.href = officialPage(item) || recoveryPage(item) || fullSite.href;
    if (!dialog.open) {
      let opener = document.activeElement;
      // Forward recreates catalog buttons before reopening the player.
      if (opener === document.body) opener = [...grid.children].find(node => node.dataset.gameId === item.id)?.querySelector(".card-launch") || opener;
      const card = opener?.closest(".game-card");
      playerReturnFocus = {
        opener,
        gameId: card?.dataset.gameId,
        index: card ? [...grid.children].indexOf(card) : -1,
        recentId: opener?.dataset.recentId,
        quickPick: quickPick.contains(opener),
      };
      dialog.showModal();
    }
    loadItem(item);
  }
  function restorePlayerFocus(keepPending = false) {
    const previous = playerReturnFocus;
    if (!keepPending) playerReturnFocus = undefined;
    if (!previous) return;
    let target;
    if (previous?.gameId) {
      const cards = [...grid.children];
      const card = cards.find(node => node.dataset.gameId === previous.gameId) || cards[Math.min(previous.index, cards.length - 1)];
      target = card?.querySelector(".card-launch") || document.querySelector("#clear-search");
    } else if (previous?.recentId) {
      target = [...document.querySelectorAll(".recent-pick")].find(node => node.dataset.recentId === previous.recentId);
    } else if (previous?.quickPick) target = pickButton;
    else if (previous?.opener?.isConnected && previous.opener.getClientRects().length) target = previous.opener;
    if (!target || target.disabled || !target.getClientRects().length || target === document.body || dialog.contains(target)) {
      target = !empty.hidden ? document.querySelector("#clear-search") : search;
    }
    target.focus({ preventScroll: true });
    // History may restore its old viewport after the queued dialog close event.
    setTimeout(() => {
      if (!dialog.open && document.activeElement === target) target.scrollIntoView({ block: "nearest", behavior: "instant" });
    }, 0);
  }
  function releasePlayerFrame() {
    if (!frame) return;
    // Detaching an iframe destroys its document, timers, workers and audio.
    // Clear source attributes before removal so the node releases its page
    // markup right away and holds no game content after the player closes.
    frame.removeEventListener("load", onFrameLoad);
    frame.removeAttribute("srcdoc");
    frame.removeAttribute("src");
    frame.removeAttribute("name");
    delete frame.dataset.nativeLaunch;
    frame.remove();
    playerSurface.querySelectorAll("iframe").forEach(node => {
      node.removeAttribute("srcdoc");
      node.removeAttribute("src");
      node.remove();
    });
    playerSurface.querySelectorAll("audio,video").forEach(node => {
      try { node.pause(); } catch {}
      node.removeAttribute("src");
      node.load?.();
    });
  }
  function closePlayer() {
    loadController?.abort();
    clearTimeout(launchTimer);
    clearTimeout(nativeStartupTimer);
    releasePlayerFrame();
    if (document.body.classList.contains("tg-focus-mode")) window.dispatchEvent(new CustomEvent("turbo:leave-focus"));
    if (history.state?.turboPlayer) {
      // A game iframe can add history entries between the player and collection.
      const navigation = window.navigation;
      const current = navigation?.currentEntry;
      const previous = current && navigation.entries?.()[current.index - 1];
      if (previous && typeof navigation.traverseTo === "function") {
        const nonce = activeNonce;
        const traversal = navigation.traverseTo(previous.key);
        traversal.committed.catch(() => {}); // The finished promise handles the same rejection.
        traversal.finished.catch(error => {
          if (error?.name !== "AbortError" && dialog.open && activeNonce === nonce && navigation.currentEntry?.key === current.key) {
            history.back();
          }
        });
      } else history.back();
    } else {
      const url = new URL(location.href);
      url.searchParams.delete("play");
      history.replaceState(history.state, "", url);
      dialog.close();
      restorePlayerFocus(true);
    }
  }
  function focusReadyGame(trigger) {
    if (dialog.open && frame.isConnected && loading.hidden && recovery.hidden
        && !runtimeIssue && document.activeElement === trigger) {
      frame.focus({ preventScroll: true });
    }
  }
  function finishLoading() {
    clearTimeout(launchTimer);
    clearTimeout(nativeStartupTimer);
    stopLoadingClock();
    setLaunchProgress(100, "Game ready");
    loading.hidden = true;
    playerStatus.textContent = runtimeIssue;
    const launchMs = playerLaunchStart ? performance.now() - playerLaunchStart : 0;
    playerLaunchStart = 0;
    window.dispatchEvent(new CustomEvent("turbo:ready", { detail: { item: activeItem } }));
    if (launchMs > 0 && activeItem) window.dispatchEvent(new CustomEvent("turbo:game-launched", { detail: { item: activeItem, ms: launchMs } }));
    const focusGame = focusAfterRestart;
    const enteredFullscreenWhileLoading = focusAfterFullscreen;
    focusAfterRestart = false;
    focusAfterFullscreen = false;
    if (focusGame) focusReadyGame(reloadGame);
    else if (enteredFullscreenWhileLoading && (document.fullscreenElement === playerSurface || frame.closest(".canvas-player"))) {
      focusReadyGame(fullscreenButton);
    } else if (!officialPage(activeItem)) {
      // The title receives focus during initial load. Move it to the ready
      // frame only if the player hasn't chosen another toolbar action.
      focusReadyGame(dialogTitle);
    }
  }
  function failNativeStartup(nonce, message) {
    if (activeNonce !== nonce || !dialog.open || loading.hidden) return;
    frame.remove();
    showRecovery(message);
  }
  function onFrameLoad(event) {
    if (event.currentTarget !== frame || !activeItem || !dialog.open) return;
    if (frame.dataset.nativeLaunch === "1") {
      if (loading.hidden) return;
      // Failed native navigations fire load as well. Give a successful page's
      // queued bridge acknowledgement a chance to arrive before recovering.
      const nonce = activeNonce;
      clearTimeout(nativeStartupTimer);
      nativeStartupTimer = setTimeout(() => {
        failNativeStartup(nonce, "The game page didn't start. Check your connection and try again.");
      }, nativeReadyGrace);
    } else if (frame.hasAttribute("srcdoc") && !loading.hidden) finishLoading();
  }
  frame.addEventListener("load", onFrameLoad);
  frame.setAttribute("sandbox", gameSandbox);
  frame.setAttribute("referrerpolicy", "no-referrer");
  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      clearTimeout(searchTimer);
      category = tab.dataset.category;
      if (category === "popular") genre = "all";
      updateTabs();
      writeFilters();
      render();
    });
  });
  function applySearch() {
    clearTimeout(searchTimer);
    if (category === "popular" && search.value.trim()) {
      category = "all";
      updateTabs();
    }
    writeFilters();
    render();
  }
  // Build the index in short idle slices before the first search. Direct
  // links and browsers without idle callbacks still index during lookup.
  let warmIndex = 0;
  let warmScheduled = false;
  function scheduleWarmSearch() {
    if (warmScheduled || warmIndex >= items.length || !window.requestIdleCallback) return;
    warmScheduled = true;
    window.requestIdleCallback(warmSearch, { timeout: 300 });
  }
  function warmSearch() {
    warmScheduled = false;
    const started = performance.now();
    while (warmIndex < items.length && performance.now() - started < 8) searchEntry(items[warmIndex++]);
    scheduleWarmSearch();
  }
  search.addEventListener("focus", scheduleWarmSearch);
  search.addEventListener("input", () => {
    scheduleWarmSearch();
    document.querySelector("#clear-query").hidden = !search.value;
    dismissPick();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applySearch, search.value.trim().length > 1 ? 12 : 45);
  });
  search.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing || event.repeat || !search.value.trim()) return;
    event.preventDefault();
    if (new URLSearchParams(location.search).get("q") !== search.value.trim()) applySearch();
    const target = grid.querySelector(".card-launch") || document.querySelector("#clear-search");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", behavior: "instant" });
  });
  for (const input of [sort, hideUnavailable]) input.addEventListener("change", () => { writeFilters(); render(); });
  more.addEventListener("click", () => {
    const start = displayed;
    displayed += 96;
    appendCards(start);
    const nextCard = grid.children[start]?.querySelector(".card-launch");
    nextCard?.focus({ preventScroll: true });
    nextCard?.scrollIntoView({ block: "center", behavior: "instant" });
  });
  function resetCollection(nextCategory = "all") {
    clearTimeout(searchTimer);
    search.value = "";
    window.TurboPlus?.resetFilters?.();
    category = nextCategory;
    genre = "all";
    sort.value = "recommended";
    hideUnavailable.checked = false;
    updateTabs();
    writeFilters();
    render();
  }
  document.querySelector("#clear-search").addEventListener("click", () => { resetCollection(); search.focus(); });
  document.querySelector("#ribbon-search").addEventListener("click", () => {
    resetCollection();
    window.scrollTo({ top: 0, behavior: "instant" });
    search.focus({ preventScroll: true });
  });
  document.querySelector("#hero-starters").addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    resetCollection("starters");
    document.querySelector("#catalog").scrollIntoView({ block: "start" });
    tabs.find(tab => tab.dataset.category === "starters").focus({ preventScroll: true });
  });
  document.querySelectorAll("[data-library-view]").forEach(button => button.addEventListener("click", () => {
    resetCollection(button.dataset.libraryView);
    document.querySelector("#catalog").scrollIntoView({ block: "start" });
    tabs.find(tab => tab.dataset.category === category)?.focus({ preventScroll: true });
  }));
  document.querySelector("#search-assist-apply")?.addEventListener("click", event => {
    const correction = event.currentTarget.dataset.correction;
    if (!correction) return;
    clearTimeout(searchTimer);
    search.value = correction;
    if (category === "popular") { category = "all"; updateTabs(); }
    writeFilters();
    render();
    const target = grid.querySelector(".card-launch") || document.querySelector("#clear-search");
    target?.focus({ preventScroll: true });
  });
  document.querySelector("#clear-query").addEventListener("click", () => {
    clearTimeout(searchTimer);
    search.value = "";
    writeFilters();
    render();
    search.focus();
  });
  document.querySelector("#reset-filters").addEventListener("click", () => { resetCollection(); search.focus(); });
  document.querySelector("#search-all-results").addEventListener("click", () => {
    clearTimeout(searchTimer);
    category = "all";
    genre = "all";
    updateTabs();
    writeFilters();
    render();
    search.focus({ preventScroll: true });
  });
  document.querySelectorAll("#quick-searches [data-query]").forEach(button => button.addEventListener("click", () => {
    clearTimeout(searchTimer);
    category = "all";
    const query = button.dataset.query;
    genre = query !== "all" && genreNames.has(query) ? query : "all";
    search.value = genre === "all" ? query : "";
    updateTabs();
    writeFilters();
    render();
    document.querySelector("#catalog").scrollIntoView({ block: "start" });
    search.focus({ preventScroll: true });
  }));
  document.querySelector("#see-recent").addEventListener("click", () => {
    resetCollection("recent");
    document.querySelector("#catalog").scrollIntoView({ block: "start" });
    tabs.find(tab => tab.dataset.category === "recent").focus({ preventScroll: true });
  });
  pickButton.addEventListener("click", () => {
    clearTimeout(searchTimer);
    // A click may arrive during the search debounce; pick from the current input.
    if (category === "popular" && search.value.trim()) {
      category = "all";
      updateTabs();
    }
    writeFilters();
    render();
    chooseQuickPick();
    if (pickedItem) {
      document.querySelector("#pick-title").focus({ preventScroll: true });
      quickPick.scrollIntoView({ block: "nearest" });
    }
  });
  document.querySelector("#pick-again").addEventListener("click", chooseQuickPick);
  document.querySelector("#pick-play").addEventListener("click", () => { if (pickedItem) openItem(pickedItem); });
  document.querySelector("#pick-save").addEventListener("click", () => { if (pickedItem) toggleFavorite(pickedItem); });
  document.querySelector("#dismiss-pick").addEventListener("click", () => dismissPick(true));
  quickPick.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); dismissPick(true); }
  });
  document.querySelector("#pick-cover").addEventListener("error", event => {
    if (!pickedItem) return;
    const source = fallbackCover(pickedItem);
    if (event.currentTarget.getAttribute("src") !== source) {
      fitCover(event.currentTarget);
      event.currentTarget.src = source;
    }
  });
  if (!libraryDeferred) initializeShowcase();
  if (featuredGames.length) {
    const heroPlay = document.querySelector("#hero-play");
    for (const type of ["pointerenter", "focus"]) heroPlay.addEventListener(type, () => prefetchGame(featuredGames[featuredIndex].item, type === "focus" ? 0 : 40));
    document.querySelector("#hero-save").addEventListener("click", () => toggleFavorite(featuredGames[featuredIndex].item));
    heroPlay.addEventListener("click", () => openItem(featuredGames[featuredIndex].item));
    document.querySelector("#featured-browse").addEventListener("click", () => {
      const selectedCategory = featuredGames[featuredIndex].item.category;
      resetCollection(selectedCategory);
      document.querySelector("#catalog").scrollIntoView({ block: "start" });
      tabs.find(tab => tab.dataset.category === selectedCategory)?.focus({ preventScroll: true });
    });
  }
  document.querySelectorAll("a.brand").forEach(link => link.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    resetCollection("popular");
    const url = new URL(location.href);
    url.hash = "";
    history.replaceState(history.state, "", url);
    window.scrollTo(0, 0);
  }));
  document.querySelector("#close-dialog").addEventListener("click", closePlayer);
  document.querySelector("#cancel-loading").addEventListener("click", closePlayer);
  document.querySelector("#return-to-collection").addEventListener("click", closePlayer);
  playLocalFile.addEventListener("click", () => {
    if (recovery.hidden || playLocalFile.hidden || !supportsLocalFile(activeItem)) return;
    loadItem(activeItem, { playFile: true, focusOnReady: true });
  });
  playAlternate.addEventListener("click", () => {
    const edition = recoveryGame();
    if (!edition || recovery.hidden || playAlternate.hidden) return;
    // Replace the failed launch. Closing the new game returns directly to
    // the same collection, while saves and shared links use the new ID.
    const url = new URL(location.href);
    url.searchParams.set("play", edition.id);
    history.replaceState(history.state, "", url);
    openItem(edition, false);
    dialogTitle.focus({ preventScroll: true });
  });
  document.querySelector("#retry-game").addEventListener("click", () => {
    if (activeItem) loadItem(activeItem, { playFile: frame.hasAttribute("data-file-player") });
  });
  reloadGame.addEventListener("click", () => {
    if (activeItem) loadItem(activeItem, {
      playFile: frame.hasAttribute("data-file-player"),
      focusOnReady: recovery.hidden && document.activeElement === reloadGame
    });
  });
  reloadGame.addEventListener("blur", () => { focusAfterRestart = false; });
  playerSave.addEventListener("click", async () => {
    const item = activeItem;
    if (!item) return;
    const message = await toggleFavorite(item);
    if (dialog.open && activeItem?.id === item.id) document.querySelector("#player-save-feedback").textContent = message;
  });
  shareGame.addEventListener("click", () => {
    if (!activeItem) return;
    if (!playerShare.hidden) { closeSharePanel(true); return; }
    playerShare.hidden = false;
    shareGame.setAttribute("aria-expanded", "true");
    shareFeedback.textContent = "";
    shareLink.focus({ preventScroll: true });
    shareLink.select();
  });
  document.querySelector("#close-share").addEventListener("click", () => closeSharePanel(true));
  playerShare.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeSharePanel(true);
    }
  });
  shareLink.addEventListener("click", () => shareLink.select());
  copyLink.addEventListener("click", async () => {
    const generation = shareGeneration;
    const value = shareLink.value;
    if (!activeItem || !value || copyLink.hasAttribute("aria-disabled")) return;
    copyLink.setAttribute("aria-disabled", "true");
    copyLink.textContent = "Copying…";
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      if (generation !== shareGeneration || playerShare.hidden) return;
      shareFeedback.textContent = "Link copied.";
      copyLink.textContent = "Copied";
    } catch {
      if (generation !== shareGeneration || playerShare.hidden) return;
      copyLink.textContent = "Copy link";
      const copyStillFocused = document.activeElement === copyLink || document.activeElement === shareLink;
      shareFeedback.textContent = copyStillFocused
        ? "Automatic copying is unavailable. Use your browser’s Copy command on the selected link."
        : "Automatic copying is unavailable. Select the link and use your browser’s Copy command.";
      if (copyStillFocused) {
        shareLink.focus({ preventScroll: true });
        shareLink.select();
      }
    } finally {
      if (generation === shareGeneration) copyLink.removeAttribute("aria-disabled");
    }
  });
  dialog.addEventListener("close", () => {
    // A queued close event can arrive after Forward has already reopened it.
    if (dialog.open) return;
    closeSharePanel();
    shareLink.value = "";
    if (document.fullscreenElement === playerSurface) document.exitFullscreen().catch(() => {});
    setPseudoFullscreen(false);
    stopLoadingClock();
    flushSave();
    clearTimeout(launchTimer);
    clearTimeout(nativeStartupTimer);
    stopLoadingClock();
    loadController?.abort();
    hideSaveTip();
    window.dispatchEvent(new CustomEvent("turbo:close", { detail: { item: activeItem } }));
    activeItem = undefined;
    activeNonce = undefined;
    focusAfterRestart = false;
    releasePlayerFrame();
    playerStatus.textContent = "";
    recovery.hidden = true;
    loading.hidden = true;
    if (libraryDeferred) {
      libraryDeferred = false;
      initializeShowcase();
      renderRecentShelf();
      render();
    } else if (category === "recent") render({ preserveGrid: true });
    if (document.getElementById("tg-levelup")) {
      // Keep the return target pending; the level-up dialog restores it when closed.
      document.getElementById("tg-levelup-close")?.focus({ preventScroll: true });
    } else restorePlayerFocus();
  });
  window.addEventListener("turbo:levelup-close", () => {
    if (!dialog.open && !document.getElementById("tg-levelup")) restorePlayerFocus();
  });
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (!playerShare.hidden) closeSharePanel(true);
    else if (pseudoFullscreen) setPseudoFullscreen(false);
    else if (document.body.classList.contains("tg-focus-mode")) window.dispatchEvent(new CustomEvent("turbo:leave-focus"));
    else closePlayer();
  });
  dialog.addEventListener("click", event => { if (event.target === dialog) closePlayer(); });
  window.addEventListener("popstate", () => {
    clearTimeout(searchTimer);
    readFilters();
    const item = byId.get(new URLSearchParams(location.search).get("play"));
    render({ preserveGrid: dialog.open && !item });
    if (item) {
      if (!dialog.open || activeItem?.id !== item.id) openItem(item, false);
    } else if (dialog.open) {
      dialog.close();
      restorePlayerFocus(true);
    }
  });
  fullscreenButton.addEventListener("blur", () => { focusAfterFullscreen = false; });
  function updateFullscreenUI() {
    const expanded = Boolean(document.fullscreenElement) || pseudoFullscreen;
    const label = expanded ? "Exit fullscreen" : "Go fullscreen";
    fullscreenButton.setAttribute("aria-label", label);
    fullscreenButton.title = label;
    fullscreenButton.setAttribute("aria-pressed", String(expanded));
    fullscreenButton.querySelector("path").setAttribute("d", expanded
      ? "M4 9h5V4M15 4v5h5M20 15h-5v5M9 20v-5H4"
      : "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5");
  }
  function setPseudoFullscreen(on) {
    pseudoFullscreen = Boolean(on) && dialog.open;
    document.body.classList.toggle("tg-pseudo-fullscreen", pseudoFullscreen);
    updateFullscreenUI();
    window.dispatchEvent(new CustomEvent("turbo:fullscreen-fallback", { detail: { active: pseudoFullscreen } }));
  }
  fullscreenButton.addEventListener("click", async () => {
    const requestedFrame = frame;
    if (document.fullscreenElement) {
      focusAfterFullscreen = false;
      document.exitFullscreen().catch(() => {});
      return;
    }
    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
      playerStatus.textContent = "";
      return;
    }
    if (typeof playerSurface.requestFullscreen !== "function") {
      setPseudoFullscreen(true);
      playerStatus.textContent = "Immersive fullscreen is on. For browser fullscreen, open the game in a new tab.";
      return;
    }
    try {
      await playerSurface.requestFullscreen();
      if (document.fullscreenElement === playerSurface && frame === requestedFrame) {
        if (loading.hidden) focusReadyGame(fullscreenButton);
        else focusAfterFullscreen = document.activeElement === fullscreenButton;
      }
    } catch {
      // Some mobile browsers block the Fullscreen API inside dialogs or webviews.
      // Fill the screen inside the page instead, so gameplay still gets all the room.
      setPseudoFullscreen(true);
      playerStatus.textContent = "Immersive fullscreen is on. Browser fullscreen is blocked here; open in a new tab for system fullscreen.";
    }
  });
  document.addEventListener("fullscreenchange", event => {
    const expanded = Boolean(document.fullscreenElement);
    updateFullscreenUI();
    if (!expanded && event.target === playerSurface && dialog.open) {
      // Clickteam suspends the simulation and even scene loading on blur.
      if (frame.closest(".canvas-player")) {
        if (loading.hidden) focusReadyGame(fullscreenButton);
        else focusAfterFullscreen = document.activeElement === fullscreenButton;
      } else if (document.activeElement === frame) {
        fullscreenButton.focus({ preventScroll: true });
      }
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "/" && document.activeElement !== search && !dialog.open && !mobileFilterDialog.open && !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
      event.preventDefault(); search.focus();
    }
  });
  // Public hooks for upgrade.js. The catalog, player and saves stay in this closure.
  window.TurboApp = Object.freeze({
    version: 1,
    items,
    byId,
    genresById,
    genreNames,
    categoryNames,
    normalize,
    openItem,
    render,
    getVisible: () => visible,
    getCategory: () => category,
    getGenre: () => genre,
    getQuery: () => search.value,
    isGameOpen: () => dialog.open,
    getActiveItem: () => activeItem,
    favorites,
    findItem: id => byId.get(id),
    toggleFavorite,
    searchTitles,
    setSearchQuery(value, options = {}) {
      clearTimeout(searchTimer);
      search.value = value;
      if (options?.all) { category = "all"; genre = "all"; }
      else if (category === "popular" && value.trim()) category = "all";
      updateTabs();
      writeFilters();
      render();
    },
    showGenre(id) {
      resetCollection("all");
      if (id && genreNames.has(id)) {
        genre = id;
        writeFilters();
        render();
      }
      document.querySelector("#catalog")?.scrollIntoView({ block: "start" });
      tabs.find(tab => tab.dataset.category === category)?.focus({ preventScroll: true });
    },
    refreshRemoteState() {
      recent = recentSnapshot();
      updateLibraryCounts();
      renderRecentShelf();
    }
  });
  // Public save hooks for upgrade.js (Save Manager). Game saves stay in this closure.
  window.TurboGameSaves = Object.freeze({
    keyFor: id => saveKey({ id }),
    storageAvailable() {
      try {
        const probe = profileStorageKey("__save_probe");
        localStorage.setItem(probe, "1");
        localStorage.removeItem(probe);
        return true;
      } catch { return false; }
    },
    entries() {
      const found = new Map();
      const savePrefix = (window.TurboProfiles?.prefixFor ? window.TurboProfiles.prefixFor(window.TurboProfiles.activeId()) : "turbogames:") + "save:";
      try {
        for (let i = 0; i < localStorage.length; i += 1) {
          const key = localStorage.key(i);
          if (key && key.startsWith(savePrefix)) found.set(key.slice(savePrefix.length), localStorage.getItem(key));
        }
      } catch {}
      for (const [id, data] of memorySaves) if (!found.has(id)) { try { found.set(id, JSON.stringify(data)); } catch {} }
      return [...found].map(([id, raw]) => ({ id, raw: typeof raw === "string" ? raw : "" }));
    },
    read(id) { return readSave({ id }); },
    write(id, data) {
      const clean = cleanValues(data);
      memorySaves.set(id, clean);
      try {
        localStorage.setItem(saveKey({ id }), JSON.stringify(clean));
        window.dispatchEvent(new CustomEvent("turbo:save-written", { detail: { id, persisted: true } }));
        return { ok: true, persisted: true };
      } catch {
        window.dispatchEvent(new CustomEvent("turbo:save-written", { detail: { id, persisted: false } }));
        return { ok: true, persisted: false };
      }
    },
    remove(id) {
      memorySaves.delete(id);
      sessionSaves.delete(id);
      let persisted = true;
      try { localStorage.removeItem(saveKey({ id })); } catch { persisted = false; }
      window.dispatchEvent(new CustomEvent("turbo:save-removed", { detail: { id, persisted } }));
      return { ok: persisted, persisted };
    },
    writeRaw(id, raw) {
      memorySaves.delete(id);
      try {
        localStorage.setItem(saveKey({ id }), String(raw));
        window.dispatchEvent(new CustomEvent("turbo:save-written", { detail: { id, persisted: true } }));
        return { ok: true, persisted: true };
      } catch {
        window.dispatchEvent(new CustomEvent("turbo:save-written", { detail: { id, persisted: false } }));
        return { ok: false, persisted: false };
      }
    }
  });
  initializeGenres();
  initializeMobileFilters();
  readFilters();
  document.querySelectorAll("[data-scope-count]").forEach(node => {
    node.textContent = (categoryTotals[node.dataset.scopeCount] || 0).toLocaleString();
  });
  document.querySelector("#total-titles").textContent = items.length.toLocaleString();
  updateLibraryCounts();
  renderRecentShelf();
  render();
  if (preloadMode() === "eager") setTimeout(startEagerPreload, 900);
  if (!libraryDeferred) {
    // Build only the small search index while idle. Shared player files wait
    // for a hover, focus or launch so a visitor who only browses skips them.
    scheduleWarmSearch();
  }
  if (requested) openItem(requested, false);
  else if (parameters.has("play")) {
    libraryNote.textContent = "That title isn't in this catalog. Search the collection to find another.";
    const url = new URL(location.href);
    url.searchParams.delete("play");
    history.replaceState(history.state, "", url);
  }
})();
