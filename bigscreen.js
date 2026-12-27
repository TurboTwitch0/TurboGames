/* TurboGames Big Screen Mode: controller-first library, menus and quick menu. */
(function startBigScreenMode() {
  "use strict";

  const T = window.TurboApp;
  const root = document.documentElement;
  if (!T || !Array.isArray(T.items) || !root) return;

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const STORE_KEY = "turbogames:bigscreen";
  const DEFAULT_MAP = Object.freeze({ confirm: 0, back: 1, favorite: 2, nextFilter: 3, prevTab: 4, nextTab: 5, menu: 9 });
  const ACTIONS = [
    { id: "confirm", label: "Confirm / Play", hint: "Opens the selected game or the focused button." },
    { id: "back", label: "Back / Close", hint: "Closes a panel or leaves Big Screen Mode." },
    { id: "favorite", label: "Save favorite", hint: "Adds or removes the selected game from Saved." },
    { id: "nextFilter", label: "Next library tab", hint: "Moves to the next library tab." },
    { id: "prevTab", label: "Previous tab", hint: "Left shoulder button by default." },
    { id: "nextTab", label: "Next tab", hint: "Right shoulder button by default." },
    { id: "menu", label: "Menu / Quick menu", hint: "Opens the Big Screen menu. Hold it for one second while playing." }
  ];
  const XBOX_BUTTONS = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "LS", "RS", "D-pad up", "D-pad down", "D-pad left", "D-pad right", "Guide"];
  const PS_BUTTONS = ["Cross", "Circle", "Square", "Triangle", "L1", "R1", "L2", "R2", "Create", "Options", "L3", "R3", "D-pad up", "D-pad down", "D-pad left", "D-pad right", "PS"];
  const BRIDGE_IDS = new Set([
    "pulsar-hockey", "skyline-sprint", "glow-circuit", "pocket-putt", "stack-shift",
    "beat-harbor", "luma-relay", "gravity-garden", "coastline-rally"
  ]);
  const TABS = [
    { id: "all", label: "All verified" },
    { id: "native", label: "Native controller" },
    { id: "keys", label: "Big Screen keys" },
    { id: "favorites", label: "Favorites" },
    { id: "recent", label: "Recently played" }
  ];
  const GENRES = {
    arcade: "Arcade", action: "Action", puzzle: "Puzzle", racing: "Racing", sports: "Sports",
    shooter: "Shooter", strategy: "Strategy", multiplayer: "Multiplayer", music: "Music",
    platformer: "Platformer", horror: "Horror", adventure: "Adventure"
  };

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value == null || value === false) continue;
        if (key === "class") node.className = value;
        else if (key === "dataset") Object.assign(node.dataset, value);
        else if (key === "html") node.innerHTML = value;
        else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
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

  function loadStore(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  }
  function saveStore(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  }
  function loadPrefs() {
    const raw = loadStore(STORE_KEY, null);
    const prefs = { rumble: true, mappings: { ...DEFAULT_MAP } };
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      if (typeof raw.rumble === "boolean") prefs.rumble = raw.rumble;
      if (raw.mappings && typeof raw.mappings === "object") {
        const used = new Set();
        const assigned = new Set();
        for (const action of ACTIONS) {
          const value = raw.mappings[action.id];
          if (Number.isInteger(value) && value >= 0 && value <= 15 && !used.has(value)) {
            prefs.mappings[action.id] = value;
            used.add(value);
            assigned.add(action.id);
          }
        }
        // Repair invalid or duplicate saved bindings without losing valid ones.
        for (const action of ACTIONS) {
          if (assigned.has(action.id)) continue;
          let next = DEFAULT_MAP[action.id];
          while (used.has(next)) next = (next + 1) % 16;
          prefs.mappings[action.id] = next;
          used.add(next);
        }
      }
    }
    return prefs;
  }
  let prefs = loadPrefs();
  function savePrefs() { saveStore(STORE_KEY, prefs); }

  // ---------------------------------------------------------------------------
  // Verified library. Native controller titles come from the catalog controller
  // data (emulators, emulator launchers and explicit controller controls).
  // Local arcade titles in BRIDGE_IDS use the tested Big Screen key bridge.
  // ---------------------------------------------------------------------------
  const isNativeController = item => item.category === "emulator"
    || Boolean(item.emulatorLauncher) || /controller|gamepad/i.test(item.controls || "");
  const bridgeItems = T.items.filter(item => BRIDGE_IDS.has(item.id));
  const nativeItems = T.items.filter(item => !BRIDGE_IDS.has(item.id) && isNativeController(item));
  const verifiedItems = [...bridgeItems, ...nativeItems];
  const verifiedById = new Map(verifiedItems.map(item => [item.id, item]));

  // ---------------------------------------------------------------------------
  // State.
  // ---------------------------------------------------------------------------
  let open = false;
  let activeTab = "all";
  let selectedId = null;
  let pageStart = 0;
  let modal = null;
  let quickReason = "";
  let captureAction = null;
  let captureIgnore = new Set();
  let testHoldBackStart = 0;
  let testRefs = null;
  let notifyTimer = 0;
  let notifyNode = null;
  let launchedOnce = false;
  let pollTimer = 0;
  let dirState = { up: { held: false, nextAt: 0 }, down: { held: false, nextAt: 0 }, left: { held: false, nextAt: 0 }, right: { held: false, nextAt: 0 } };
  let menuHoldStart = 0;
  let menuHoldOpened = false;
  let backHoldStart = 0;
  let backHoldOpened = false;
  let bridgeHeld = new Set();
  let bridgeHeartbeat = 0;
  let bridgeWaitRelease = true;
  let pads = [];
  let activePad = null;
  let prevPressed = [];
  let padSig = "";
  let knownPads = new Map();
  let seenPadIds = new Set();
  let padsInitialized = false;
  let lastPadKey = "";
  let overlay, siteShell, quickDialog, settingsDialog, testDialog, helpDialog;
  const tabButtons = new Map();

  // ---------------------------------------------------------------------------
  // Small helpers.
  // ---------------------------------------------------------------------------
  function isTyping(target) {
    return Boolean(target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable));
  }
  function clamp01(value) { return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)); }
  function prefersReducedMotion() {
    return root.dataset.motion === "off" || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  }
  function familyOf(pad) {
    if (!pad) return "none";
    const id = String(pad.id || "");
    if (/playstation|dualshock|dualsense|sony|054c|wireless controller/i.test(id)) return "playstation";
    if (/xbox|xinput|045e/i.test(id)) return "xbox";
    if (/nintendo|switch|joy-con|pro controller|057e/i.test(id)) return "nintendo";
    return "generic";
  }
  function familyName(family) {
    return { xbox: "Xbox-style", playstation: "PlayStation-style", nintendo: "Nintendo-style", generic: "Standard" }[family] || "Standard";
  }
  function buttonNames(pad) {
    const family = familyOf(pad);
    if (family === "playstation") return PS_BUTTONS;
    if (family === "xbox" || family === "nintendo") return XBOX_BUTTONS;
    return Array.from({ length: 17 }, (_, index) => `Button ${index + 1}`);
  }
  function buttonName(index, pad) {
    return buttonNames(pad)[index] || `Button ${index + 1}`;
  }
  function glyphFor(action, pad = activePad) {
    const family = familyOf(pad);
    const names = family === "playstation" ? PS_BUTTONS : XBOX_BUTTONS;
    return names[prefs.mappings[action]] || `Button ${prefs.mappings[action] + 1}`;
  }
  function shortPadName(pad) {
    const id = String(pad?.id || "Controller").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
    return id.length > 34 ? `${id.slice(0, 31)}…` : id;
  }
  function controllerSummary(pad) {
    return `${familyName(familyOf(pad))} controller: ${shortPadName(pad)}`;
  }
  function classifyPad(pad) {
    if (!pad) return { kind: "none", label: "No controller connected" };
    const id = String(pad.id || "");
    if (/(simulat|virtual|mock|fake|test pad|test controller|test gamepad)/i.test(id)) {
      return { kind: "simulated", label: "Simulated controller" };
    }
    return { kind: "hardware", label: "Controller hardware" };
  }
  function defaultMappings() { prefs.mappings = { ...DEFAULT_MAP }; savePrefs(); }

  // ---------------------------------------------------------------------------
  // Notification toast. Uses the Popover API so it stays visible above modal
  // dialogs, including the game player and the quick menu.
  // ---------------------------------------------------------------------------
  function ensureNotify() {
    if (notifyNode) return notifyNode;
    notifyNode = el("div", { id: "tg-bs-notify", class: "tg-bs-notify", popover: "manual", role: "status", "aria-live": "polite" });
    document.body.append(notifyNode);
    return notifyNode;
  }
  function notify(text, tone = "info") {
    const node = ensureNotify();
    node.textContent = text;
    node.dataset.tone = tone;
    node.classList.add("is-visible");
    try {
      if (typeof node.showPopover === "function" && !node.matches(":popover-open")) node.showPopover();
    } catch { /* Older browsers show the fixed toast. */ }
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => {
      try { node.hidePopover?.(); } catch { /* Ignore. */ }
      node.classList.remove("is-visible");
    }, 3200);
  }
  function announce(text) {
    const live = $("#tg-bs-live");
    if (live) live.textContent = text;
  }

  // ---------------------------------------------------------------------------
  // Catalog helpers.
  // ---------------------------------------------------------------------------
  function coverFor(item) {
    if (!item) return "assets/fallback-cover.svg";
    if (item.image && item.imageType !== "illustrated") return item.image;
    const genre = T.genresById?.get?.(item.id)?.[0] || "arcade";
    return window.TurboCoverArt?.coverFor?.(item, genre) || item.image || "assets/fallback-cover.svg";
  }
  function isFavorite(id) {
    return Boolean(T.favorites?.has?.(id));
  }
  function recentItems() {
    const raw = loadStore(window.TurboProfiles?.key ? window.TurboProfiles.key("recent") : "turbogames:recent", []);
    return Array.isArray(raw) ? raw.map(id => verifiedById.get(id)).filter(Boolean) : [];
  }
  function currentList() {
    if (activeTab === "native") return nativeItems;
    if (activeTab === "keys") return bridgeItems;
    if (activeTab === "favorites") return verifiedItems.filter(item => isFavorite(item.id));
    if (activeTab === "recent") return recentItems();
    return verifiedItems;
  }
  function tabCount(id) {
    if (id === "native") return nativeItems.length;
    if (id === "keys") return bridgeItems.length;
    if (id === "favorites") return verifiedItems.filter(item => isFavorite(item.id)).length;
    if (id === "recent") return recentItems().length;
    return verifiedItems.length;
  }
  function selectedItem() {
    return verifiedById.get(selectedId) || null;
  }
  function typeLabel(item) {
    if (BRIDGE_IDS.has(item.id)) return "TurboGames arcade";
    if (item.category === "emulator") {
      if (item.playerAssets === "cabinet") return "Arcade cabinet";
      if (item.playerAssets === "nds") return "Nintendo DS";
      if (item.playerAssets === "snesMouse") return "SNES mouse";
      return "Emulator";
    }
    if (item.emulatorLauncher) return "Emulator launcher";
    if (item.category === "games") return "Browser game";
    return T.categoryNames?.[item.category] || item.category || "Game";
  }
  function badgeShort(item) {
    if (BRIDGE_IDS.has(item.id)) return "Keys";
    if (item.category === "emulator") {
      if (item.playerAssets === "cabinet") return "Arcade";
      if (item.playerAssets === "nds") return "DS";
      return "Emulator";
    }
    if (item.emulatorLauncher) return "Launcher";
    return "Controller";
  }
  function metaLine(item) {
    const parts = [typeLabel(item)];
    const genre = T.genresById?.get?.(item.id)?.[0];
    const genreName = genre ? (T.genreNames?.get?.(genre) || GENRES[genre]) : "";
    if (genreName) parts.push(genreName);
    if ((item.tags || []).includes("multiplayer")) parts.push("Multiplayer");
    parts.push(BRIDGE_IDS.has(item.id) ? "Big Screen keys" : "Native controller");
    return parts.join(" · ");
  }
  function descriptionFor(item) {
    if (typeof item.description === "string" && item.description.trim()) return item.description.trim();
    if (BRIDGE_IDS.has(item.id)) {
      return `Play ${item.title} on the big screen. Big Screen Mode sends controller presses as keys for this title, so you can start and play it without a mouse.`;
    }
    return `Play ${item.title} on the big screen. This title is in the verified controller library and keeps its native gamepad support.`;
  }
  function controlsFor(item, bridge) {
    if (bridge) {
      return "Controller: D-pad or left stick moves · confirm presses Space · hold Start or Back for the quick menu. Keyboard fallback: arrows or WASD, Space or Enter. This title has no built-in gamepad code; Big Screen Mode maps your controller to its keys.";
    }
    if (item.category === "emulator") {
      return "Native controller support: the emulator reads your controller directly. Hold Start/Options or Back/Circle for the quick menu; short presses still reach the game." + (item.controls ? ` ${item.controls}` : "");
    }
    return "Native controller support is kept for this title. Hold Start/Options or Back/Circle for the quick menu; short presses still reach the game.";
  }

  // ---------------------------------------------------------------------------
  // Entry points.
  // ---------------------------------------------------------------------------
  function injectEntryPoints() {
    const nav = $(".library-shortcuts");
    if (nav && !$("#tg-bigscreen-button")) {
      const button = el("button", {
        type: "button", id: "tg-bigscreen-button", class: "library-shortcut tg-bigscreen-button",
        title: "Open Big Screen Mode (B)", "aria-label": "Open Big Screen Mode", "aria-haspopup": "dialog"
      });
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg><span class="shortcut-label">Big Screen</span>';
      button.addEventListener("click", () => openBigScreen());
      const hubButton = $("#tg-hub-button");
      if (hubButton && hubButton.parentElement === nav) nav.insertBefore(button, hubButton);
      else nav.append(button);
    }
    const heroLinks = $(".hero-links");
    if (heroLinks && !$("#tg-bigscreen-hero-button")) {
      const button = el("button", { type: "button", id: "tg-bigscreen-hero-button", class: "starter-link tg-bigscreen-hero-button" }, "Big Screen Mode");
      button.addEventListener("click", () => openBigScreen());
      heroLinks.append(button);
    }
    const footerTools = $(".tg-footer-tools");
    if (footerTools && !$("[data-tg-bigscreen]")) {
      const button = el("button", { type: "button", "data-tg-bigscreen": "1", title: "Open Big Screen Mode" }, "Big Screen Mode");
      button.addEventListener("click", () => openBigScreen());
      footerTools.append(button);
    }
  }

  // ---------------------------------------------------------------------------
  // Overlay setup.
  // ---------------------------------------------------------------------------
  function buildOverlay() {
    overlay = el("div", { id: "tg-bigscreen", class: "tg-bigscreen", role: "region", "aria-label": "Big Screen Mode" });
    overlay.hidden = true;
    overlay.innerHTML = `
      <header class="tg-bs-header">
        <div class="tg-bs-brand">
          <img src="assets/brand/turbogames-mark.svg" alt="" width="52" height="52" />
          <div><p class="tg-bs-kicker">TurboGames console</p><h1>Big Screen Mode</h1></div>
        </div>
        <div class="tg-bs-header-tools">
          <div id="tg-bs-pad-pill" class="tg-bs-pad-pill" role="status" data-family="none"><span class="tg-bs-dot" aria-hidden="true"></span><span id="tg-bs-pad-label">No controller connected</span></div>
          <button type="button" class="tg-bs-tool" data-bs-action="test">Test controller</button>
          <button type="button" class="tg-bs-tool" data-bs-action="settings">Button settings</button>
          <button type="button" class="tg-bs-tool" data-bs-action="fullscreen" id="tg-bs-fullscreen">Fullscreen</button>
          <button type="button" class="tg-bs-tool tg-bs-tool-exit" data-bs-action="leave">Exit Big Screen</button>
        </div>
      </header>
      <main class="tg-bs-main" id="tg-bs-main">
        <section class="tg-bs-hero" aria-labelledby="tg-bs-title">
          <div class="tg-bs-hero-art"><img id="tg-bs-hero-art" src="assets/fallback-cover.svg" alt="" width="640" height="480" /></div>
          <div class="tg-bs-hero-copy">
            <p class="tg-bs-eyebrow" id="tg-bs-hero-eyebrow">Verified controller library</p>
            <h2 id="tg-bs-title">Choose a game</h2>
            <p class="tg-bs-badge-row"><span id="tg-bs-compat" class="tg-bs-badge"></span><span id="tg-bs-meta" class="tg-bs-meta"></span></p>
            <p id="tg-bs-desc" class="tg-bs-desc"></p>
            <p id="tg-bs-controls" class="tg-bs-controls"></p>
            <div class="tg-bs-hero-actions">
              <button type="button" class="tg-bs-play" id="tg-bs-play"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 3 11 7L6 17Z"/></svg><span id="tg-bs-play-label">Play</span></button>
              <button type="button" class="tg-bs-save" id="tg-bs-save" aria-pressed="false"><span id="tg-bs-save-icon" aria-hidden="true">♡</span><span id="tg-bs-save-label">Save</span></button>
            </div>
          </div>
        </section>
        <section class="tg-bs-library" aria-labelledby="tg-bs-library-title">
          <div class="tg-bs-library-head">
            <div>
              <p class="tg-bs-eyebrow">Controller library</p>
              <h3 id="tg-bs-library-title">Verified controller games</h3>
              <p id="tg-bs-library-note" class="tg-bs-note">Native controller titles keep their built-in gamepad support. Big Screen keys titles use a tested key bridge. Pick a title and press Play or the confirm button.</p>
            </div>
            <p id="tg-bs-page" class="tg-bs-page" role="status"></p>
          </div>
          <div id="tg-bs-tabs" class="tg-bs-tabs" role="tablist" aria-label="Controller library filters"></div>
          <div id="tg-bs-grid" class="tg-bs-grid" aria-label="Verified controller games"></div>
          <div id="tg-bs-empty" class="tg-bs-empty" hidden></div>
        </section>
      </main>
      <footer class="tg-bs-footer">
        <div id="tg-bs-hints" class="tg-bs-hints"></div>
        <p class="tg-bs-footer-note">Verified controller games use native gamepad support or Big Screen keys. Saves, favorites and button mappings stay in this browser.</p>
      </footer>
      <p id="tg-bs-live" class="player-sr-status" aria-live="polite"></p>
    `;
    document.body.append(overlay);

    const tabsRoot = $("#tg-bs-tabs", overlay);
    for (const tab of TABS) {
      const button = el("button", { type: "button", class: "tg-bs-tab", role: "tab", id: `tg-bs-tab-${tab.id}`, "aria-selected": "false", dataset: { bsTab: tab.id } },
        el("span", {}, tab.label), el("span", { class: "count" }, "0"));
      button.addEventListener("click", () => setTab(tab.id));
      tabsRoot.append(button);
      tabButtons.set(tab.id, button);
    }

    overlay.addEventListener("click", event => {
      const action = event.target.closest?.("[data-bs-action]")?.dataset.bsAction;
      if (action === "test") { openTest(); return; }
      if (action === "settings") { openSettings(); return; }
      if (action === "fullscreen") { toggleFullscreen(); return; }
      if (action === "leave") { leaveBigScreen(); return; }
      const card = event.target.closest?.(".tg-bs-card");
      if (card?.dataset.bsId) selectItem(card.dataset.bsId, { focus: true, scroll: false });
    });
    overlay.addEventListener("dblclick", event => {
      const card = event.target.closest?.(".tg-bs-card");
      if (card?.dataset.bsId === selectedId) launchSelected();
    });
    $("#tg-bs-play", overlay).addEventListener("click", launchSelected);
    $("#tg-bs-save", overlay).addEventListener("click", toggleFavoriteSelected);
  }

  function buildDialogs() {
    quickDialog = el("dialog", { id: "tg-bs-quick-dialog", class: "tg-bs-dialog", "aria-labelledby": "tg-bs-quick-title" });
    quickDialog.innerHTML = `<div class="tg-bs-dialog-shell">
      <header class="tg-bs-dialog-head"><div><p class="tg-bs-eyebrow" id="tg-bs-quick-eyebrow">Big Screen menu</p><h2 id="tg-bs-quick-title">Menu</h2></div><button type="button" class="tg-bs-dialog-close" id="tg-bs-quick-close" aria-label="Close menu">×</button></header>
      <div class="tg-bs-dialog-body"><p id="tg-bs-quick-status" class="tg-bs-quick-status"></p><div id="tg-bs-quick-list" class="tg-bs-quick-list"></div></div>
      <footer class="tg-bs-dialog-foot" id="tg-bs-quick-foot"></footer></div>`;
    settingsDialog = el("dialog", { id: "tg-bs-settings-dialog", class: "tg-bs-dialog", "aria-labelledby": "tg-bs-settings-title" });
    settingsDialog.innerHTML = `<div class="tg-bs-dialog-shell">
      <header class="tg-bs-dialog-head"><div><p class="tg-bs-eyebrow">Controller setup</p><h2 id="tg-bs-settings-title">Buttons &amp; vibration</h2></div><button type="button" class="tg-bs-dialog-close" id="tg-bs-settings-close" aria-label="Close button settings">×</button></header>
      <div class="tg-bs-dialog-body" id="tg-bs-settings-body"></div>
      <footer class="tg-bs-dialog-foot">Changes save in this browser. Default layout follows standard Xbox and PlayStation controllers.</footer></div>`;
    testDialog = el("dialog", { id: "tg-bs-test-dialog", class: "tg-bs-dialog", "aria-labelledby": "tg-bs-test-title" });
    testDialog.innerHTML = `<div class="tg-bs-dialog-shell">
      <header class="tg-bs-dialog-head"><div><p class="tg-bs-eyebrow">Controller check</p><h2 id="tg-bs-test-title">Test controller</h2></div><button type="button" class="tg-bs-dialog-close" id="tg-bs-test-close" aria-label="Close controller test">×</button></header>
      <div class="tg-bs-dialog-body" id="tg-bs-test-body"></div>
      <footer class="tg-bs-dialog-foot">Hold the Back button for one second to close this screen. Keyboard: Esc closes.</footer></div>`;
    helpDialog = el("dialog", { id: "tg-bs-help-dialog", class: "tg-bs-dialog", "aria-labelledby": "tg-bs-help-title" });
    helpDialog.innerHTML = `<div class="tg-bs-dialog-shell">
      <header class="tg-bs-dialog-head"><div><p class="tg-bs-eyebrow">Big Screen guide</p><h2 id="tg-bs-help-title">Controls &amp; shortcuts</h2></div><button type="button" class="tg-bs-dialog-close" id="tg-bs-help-close" aria-label="Close controls guide">×</button></header>
      <div class="tg-bs-dialog-body" id="tg-bs-help-body"></div>
      <footer class="tg-bs-dialog-foot">Keyboard fallback works everywhere in Big Screen Mode. Press Esc or the Back button to close this guide.</footer></div>`;
    for (const dialog of [quickDialog, settingsDialog, testDialog, helpDialog]) {
      document.body.append(dialog);
      dialog.addEventListener("cancel", event => { event.preventDefault(); closeBsDialog(); });
    }
    $("#tg-bs-quick-close", quickDialog).addEventListener("click", () => closeBsDialog());
    $("#tg-bs-settings-close", settingsDialog).addEventListener("click", () => closeBsDialog());
    $("#tg-bs-test-close", testDialog).addEventListener("click", () => closeBsDialog());
    $("#tg-bs-help-close", helpDialog).addEventListener("click", () => closeBsDialog());
  }

  function activeBsDialog() {
    return [quickDialog, settingsDialog, testDialog, helpDialog].find(dialog => dialog?.open) || null;
  }
  function anyBsDialogOpen() { return Boolean(activeBsDialog()); }
  function testOpen() { return Boolean(testDialog?.open); }
  function settingsOpen() { return Boolean(settingsDialog?.open); }
  function quickOpen() { return Boolean(quickDialog?.open); }
  function helpOpen() { return Boolean(helpDialog?.open); }

  // ---------------------------------------------------------------------------
  // Rendering.
  // ---------------------------------------------------------------------------
  function updateTabs() {
    for (const tab of TABS) {
      const button = tabButtons.get(tab.id);
      if (!button) continue;
      button.setAttribute("aria-selected", String(tab.id === activeTab));
      button.setAttribute("tabindex", tab.id === activeTab ? "0" : "-1");
      const count = button.querySelector(".count");
      if (count) count.textContent = tabCount(tab.id).toLocaleString();
    }
  }
  function gridColumns() {
    const grid = $("#tg-bs-grid");
    if (!grid) return 4;
    const columns = getComputedStyle(grid).gridTemplateColumns;
    if (!columns || columns === "none") return 4;
    const count = columns.split(" ").filter(Boolean).length;
    return Math.max(1, Math.min(6, count || 4));
  }
  function metaLabel(item) {
    const parts = [typeLabel(item)];
    const genre = T.genresById?.get?.(item.id)?.[0];
    const genreName = genre ? (T.genreNames?.get?.(genre) || GENRES[genre]) : "";
    if (genreName) parts.push(genreName);
    return parts.join(" · ");
  }
  function makeCard(item) {
    const bridge = BRIDGE_IDS.has(item.id);
    const card = el("button", { type: "button", class: "tg-bs-card", dataset: { bsId: item.id }, title: `Select ${item.title}` });
    const art = el("span", { class: "tg-bs-card-art" });
    const image = el("img", { src: coverFor(item), alt: "", loading: "lazy", decoding: "async", width: 520, height: 450 });
    if (item.imageFit === "contain") image.classList.add("is-contained");
    art.append(image, el("span", { class: "tg-bs-card-badge" }, badgeShort(item)), el("span", { class: "tg-bs-card-play", "aria-hidden": "true" }, "▶"));
    card.append(art, el("span", { class: "tg-bs-card-title" }, item.title), el("span", { class: "tg-bs-card-meta" }, metaLabel(item)));
    return card;
  }
  function cardFor(id) {
    const grid = $("#tg-bs-grid");
    return grid ? [...grid.children].find(card => card.dataset.bsId === id) || null : null;
  }
  function updateCardSelection() {
    for (const card of $$(".tg-bs-card", $("#tg-bs-grid"))) {
      const selected = card.dataset.bsId === selectedId;
      card.classList.toggle("is-selected", selected);
      if (selected) card.setAttribute("aria-current", "true");
      else card.removeAttribute("aria-current");
    }
  }
  function renderHero(item) {
    const art = $("#tg-bs-hero-art");
    const title = $("#tg-bs-title");
    const eyebrow = $("#tg-bs-hero-eyebrow");
    const badge = $("#tg-bs-compat");
    const meta = $("#tg-bs-meta");
    const desc = $("#tg-bs-desc");
    const controls = $("#tg-bs-controls");
    const play = $("#tg-bs-play");
    const save = $("#tg-bs-save");
    const saveIcon = $("#tg-bs-save-icon");
    const saveLabel = $("#tg-bs-save-label");
    if (!item) {
      const list = currentList();
      art.src = "assets/fallback-cover.svg";
      art.classList.remove("is-contained");
      eyebrow.textContent = "Verified controller library";
      title.textContent = "Choose a game";
      badge.hidden = false;
      badge.className = "tg-bs-badge";
      badge.textContent = "Controller ready";
      badge.dataset.compat = "none";
      meta.textContent = `${verifiedItems.length.toLocaleString()} verified titles`;
      desc.textContent = activeTab === "favorites" && !list.length
        ? "No saved controller games yet. Select a game, then press Save or the favorite button to add one here."
        : activeTab === "recent" && !list.length
          ? "No recent controller games yet. Play a game and it will appear here."
          : "No games match this tab. Use the next-tab button to choose another library tab.";
      controls.textContent = "Keyboard fallback: arrow keys or WASD move, Enter plays, Esc closes, Q / E changes tabs.";
      play.disabled = true;
      save.disabled = true;
      save.setAttribute("aria-pressed", "false");
      saveIcon.textContent = "♡";
      saveLabel.textContent = "Save";
      return;
    }
    const bridge = BRIDGE_IDS.has(item.id);
    art.src = coverFor(item);
    art.classList.toggle("is-contained", item.imageFit === "contain");
    eyebrow.textContent = bridge ? "Big Screen keys" : "Verified controller game";
    title.textContent = item.title;
    badge.hidden = false;
    badge.className = "tg-bs-badge" + (bridge ? " is-bridge" : "");
    badge.textContent = bridge ? "Big Screen keys" : "Verified controller game";
    badge.dataset.compat = bridge ? "bridge" : "native";
    meta.textContent = metaLine(item);
    desc.textContent = descriptionFor(item);
    controls.textContent = controlsFor(item, bridge);
    play.disabled = false;
    save.disabled = false;
    const favorite = isFavorite(item.id);
    save.setAttribute("aria-pressed", String(favorite));
    save.setAttribute("aria-label", favorite ? `Remove ${item.title} from favorites` : `Save ${item.title} to favorites`);
    saveIcon.textContent = favorite ? "♥" : "♡";
    saveLabel.textContent = favorite ? "Saved" : "Save";
  }
  function renderGridPage(list, index) {
    const grid = $("#tg-bs-grid");
    const empty = $("#tg-bs-empty");
    const page = $("#tg-bs-page");
    if (!list.length) {
      grid.replaceChildren();
      grid.hidden = true;
      empty.hidden = false;
      empty.replaceChildren(el("strong", {}, activeTab === "favorites" ? "No saved controller games yet" : activeTab === "recent" ? "No recent controller games yet" : "No games in this tab"),
        activeTab === "favorites" ? "Select any verified game and press Save to keep it here." : activeTab === "recent" ? "Launch a verified controller game and it will show up here." : "Use the next-tab button to see the verified controller library.");
      page.textContent = "0 titles";
      return;
    }
    empty.hidden = true;
    grid.hidden = false;
    const columns = gridColumns();
    const pageSize = columns * 3;
    pageStart = Math.max(0, Math.floor(Math.max(0, index) / pageSize) * pageSize);
    const slice = list.slice(pageStart, pageStart + pageSize);
    grid.replaceChildren(...slice.map(makeCard));
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    page.textContent = `Page ${Math.floor(pageStart / pageSize) + 1} of ${totalPages} · ${list.length.toLocaleString()} ${list.length === 1 ? "title" : "titles"}`;
    updateCardSelection();
  }
  function renderLibrary({ focus = false } = {}) {
    updateTabs();
    const list = currentList();
    let index = list.findIndex(item => item.id === selectedId);
    if (index < 0) {
      selectedId = list[0]?.id || null;
      index = selectedId ? 0 : -1;
    }
    renderHero(index >= 0 ? list[index] : null);
    renderGridPage(list, index);
    if (focus) {
      requestAnimationFrame(() => {
        if (!open || anyBsDialogOpen()) return;
        const card = cardFor(selectedId);
        if (card) card.focus({ preventScroll: true });
        else tabButtons.get(activeTab)?.focus({ preventScroll: true });
      });
    }
  }
  function focusSelectedCard() {
    if (!open) return;
    const card = cardFor(selectedId);
    if (card) card.focus({ preventScroll: true });
    else tabButtons.get(activeTab)?.focus({ preventScroll: true });
  }
  function renderHints() {
    const hints = $("#tg-bs-hints");
    if (!hints) return;
    hints.replaceChildren();
    const add = (key, label) => {
      const span = el("span", { class: "tg-bs-hint" });
      span.append(el("kbd", {}, key), document.createTextNode(label));
      hints.append(span);
    };
    add(glyphFor("confirm"), "Play");
    add("D-pad / Stick", "Move");
    add(glyphFor("favorite"), "Save");
    add(`${glyphFor("nextFilter")} / LB RB`, "Tab");
    add(glyphFor("menu"), "Menu");
    add(glyphFor("back"), "Back");
    hints.append(el("span", { class: "tg-bs-keyboard-hint" },
      "Keyboard fallback: arrow keys or WASD move · Enter plays · Esc closes · Q / E tabs · F saves · M menu · T test controller · C settings · G fullscreen."));
  }
  function updateControllerUI() {
    const pill = $("#tg-bs-pad-pill");
    const label = $("#tg-bs-pad-label");
    if (!pill || !label) return;
    pill.dataset.family = activePad ? familyOf(activePad) : "none";
    label.textContent = activePad ? controllerSummary(activePad) : "No controller connected";
    renderHints();
  }
  function updateGlyphs() {
    renderHints();
    if (quickDialog?.open) {
      const focusAction = document.activeElement?.dataset?.quick || "";
      renderQuick(focusAction);
    }
  }

  // ---------------------------------------------------------------------------
  // Selection and tabs.
  // ---------------------------------------------------------------------------
  function selectItem(id, { focus = true, scroll = true, rumble: doRumble = true } = {}) {
    const list = currentList();
    const index = list.findIndex(item => item.id === id);
    if (index < 0) return;
    const changed = selectedId !== id;
    if (changed) {
      selectedId = id;
      const columns = gridColumns();
      const pageSize = columns * 3;
      const neededStart = Math.floor(index / pageSize) * pageSize;
      const grid = $("#tg-bs-grid");
      const hasCard = Boolean(cardFor(id));
      if (!hasCard || neededStart !== pageStart || grid.hidden) renderGridPage(list, index);
      else updateCardSelection();
      renderHero(list[index]);
      announce(`${list[index].title}. ${index + 1} of ${list.length}.`);
      if (doRumble) rumble(0.2, 30, 0.1);
    }
    if (focus) {
      const card = cardFor(id);
      card?.focus({ preventScroll: true });
    }
    if (scroll) {
      const card = cardFor(id);
      card?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
    }
  }
  function moveSelection(direction) {
    const list = currentList();
    if (!list.length) return;
    let index = list.findIndex(item => item.id === selectedId);
    if (index < 0) index = 0;
    const columns = gridColumns();
    const column = index % columns;
    let next = index;
    if (direction === "left" && column > 0) next = index - 1;
    else if (direction === "right" && column < columns - 1 && index + 1 < list.length) next = index + 1;
    else if (direction === "up" && index - columns >= 0) next = index - columns;
    else if (direction === "down" && index + columns < list.length) next = index + columns;
    if (next !== index) selectItem(list[next].id);
  }
  function setTab(id) {
    if (!TABS.some(tab => tab.id === id) || id === activeTab) return;
    activeTab = id;
    selectedId = null;
    pageStart = 0;
    resetDirections();
    renderLibrary({ focus: true });
    const list = currentList();
    const label = TABS.find(tab => tab.id === id)?.label || id;
    announce(`${label} tab. ${list.length} ${list.length === 1 ? "title" : "titles"}.`);
    rumble(0.24, 40, 0.12);
  }
  function cycleTab(delta) {
    const index = TABS.findIndex(tab => tab.id === activeTab);
    const next = TABS[(index + delta + TABS.length) % TABS.length];
    if (next) setTab(next.id);
  }

  // ---------------------------------------------------------------------------
  // Gamepad polling and connection management.
  // ---------------------------------------------------------------------------
  function readPads() {
    try {
      if (typeof navigator.getGamepads !== "function") return [];
      return [...navigator.getGamepads()].filter(pad => pad && pad.connected !== false).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    } catch { return []; }
  }
  function isButtonPressed(button) {
    return Boolean(button && (button.pressed || button.value > 0.5));
  }
  function currentButtons(pad) {
    if (!pad?.buttons) return [];
    const length = Math.max(pad.buttons.length, 17);
    return Array.from({ length }, (_, index) => isButtonPressed(pad.buttons[index]));
  }
  function isActionPressed(pad, action) {
    if (!pad) return false;
    const index = prefs.mappings[action];
    return isButtonPressed(pad.buttons?.[index]);
  }
  function edgePressed(action) {
    if (!activePad) return false;
    const index = prefs.mappings[action];
    return isButtonPressed(activePad.buttons?.[index]) && !prevPressed[index];
  }
  function padAxis(pad, index) {
    const value = Number(pad?.axes?.[index]);
    return Number.isFinite(value) ? value : 0;
  }
  function scanConnections(list) {
    const next = new Map();
    for (const pad of list) next.set(pad.index ?? 0, { id: String(pad.id || "Controller"), pad });
    const key = [...next.entries()].map(([index, entry]) => `${index}:${entry.id}`).join("|");
    activePad = list[0] || null;
    if (!padsInitialized) {
      knownPads = next;
      lastPadKey = key;
      padsInitialized = true;
      seenPadIds = new Set([...next.values()].map(entry => entry.id));
      updateControllerUI();
      return;
    }
    if (key !== lastPadKey) {
      const old = knownPads;
      knownPads = next;
      lastPadKey = key;
      for (const [index, entry] of old) {
        const replacement = next.get(index);
        if (!replacement || replacement.id !== entry.id) onControllerDisconnected(entry.pad, entry.id);
      }
      for (const [index, entry] of next) {
        const previous = old.get(index);
        if (!previous || previous.id !== entry.id) onControllerConnected(entry.pad);
      }
    }
    updateControllerUI();
  }
  function onControllerConnected(pad) {
    const id = String(pad?.id || "Controller");
    const wasSeen = seenPadIds.has(id);
    seenPadIds.add(id);
    const label = shortPadName(pad);
    notify(`${wasSeen ? "Controller reconnected" : "Controller connected"}: ${label}`, "good");
    if (!open) return;
    if (quickOpen() && T.isGameOpen()) {
      quickReason = "reconnected";
      renderQuick(document.activeElement?.dataset?.quick || "resume");
    } else if (settingsOpen()) {
      renderSettings(document.activeElement?.id || "");
    }
    renderHints();
    announce(`${wasSeen ? "Controller reconnected" : "Controller connected"}: ${label}.`);
  }
  function onControllerDisconnected(pad, id) {
    const name = shortPadName(pad || { id });
    notify(`Controller disconnected: ${name}`, "warning");
    releaseBridge();
    if (!open) return;
    if (T.isGameOpen()) {
      if (quickOpen()) {
        quickReason = "disconnected";
        renderQuick(document.activeElement?.dataset?.quick || "resume");
      } else if (!settingsOpen() && !testOpen() && !helpOpen()) {
        openQuickMenu({ reason: "disconnected" });
      }
    } else if (settingsOpen()) {
      renderSettings(document.activeElement?.id || "");
    }
    renderHints();
    announce("Controller disconnected. Keyboard controls still work.");
  }
  function resetDirections() {
    for (const key of Object.keys(dirState)) dirState[key] = { held: false, nextAt: 0 };
  }
  function stepDirection(direction, down, now, trigger) {
    const state = dirState[direction];
    if (!down) { state.held = false; return; }
    if (!state.held) {
      state.held = true;
      state.nextAt = now + 360;
      trigger();
    } else if (now >= state.nextAt) {
      state.nextAt = now + 125;
      trigger();
    }
  }
  function directionsFromPad(pad, pressed) {
    return {
      up: Boolean(pressed[12] || padAxis(pad, 1) < -0.55),
      down: Boolean(pressed[13] || padAxis(pad, 1) > 0.55),
      left: Boolean(pressed[14] || padAxis(pad, 0) < -0.55),
      right: Boolean(pressed[15] || padAxis(pad, 0) > 0.55)
    };
  }
  // Poll on a timer instead of requestAnimationFrame. A slow game frame can push
  // rAF below 10 FPS, which makes short controller presses fall between samples.
  function startLoop() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      if (!open) { stopLoop(); return; }
      if (document.visibilityState === "hidden") return;
      poll(performance.now());
    }, 16);
  }
  function stopLoop() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = 0;
  }
  function poll(now) {
    const list = readPads();
    scanConnections(list);
    const pad = activePad;
    const signature = pad ? `${pad.index ?? 0}:${pad.id || ""}` : "";
    if (signature !== padSig) {
      padSig = signature;
      prevPressed = pad ? currentButtons(pad) : [];
      resetDirections();
      menuHoldStart = 0; menuHoldOpened = false; backHoldStart = 0; backHoldOpened = false; testHoldBackStart = 0;
      renderHints();
      if (testOpen()) updateTestScreen(pad);
    }
    const pressed = pad ? currentButtons(pad) : [];
    if (testOpen()) {
      updateTestScreen(pad, pressed);
      handleTestInput(pad, pressed, now);
      prevPressed = pressed;
      return;
    }
    if (settingsOpen() && updateCapture(pad, pressed)) {
      // The button that was just mapped must not also click a dialog button.
      prevPressed = pressed;
      return;
    }
    if (captureAction) {
      prevPressed = pressed;
      return;
    }
    updateBridge(pad, pressed);
    if (!open) { prevPressed = pressed; return; }
    if (anyBsDialogOpen()) {
      handleModalInput(pad, pressed, now);
      prevPressed = pressed;
      return;
    }
    if (T.isGameOpen()) {
      handlePlayingInput(pad, pressed, now);
      prevPressed = pressed;
      return;
    }
    handleLibraryInput(pad, pressed, now);
    prevPressed = pressed;
  }

  // ---------------------------------------------------------------------------
  // Controller actions in library, modals and gameplay.
  // ---------------------------------------------------------------------------
  function handleLibraryInput(pad, pressed, now) {
    if (!pad) return;
    const dirs = directionsFromPad(pad, pressed);
    for (const direction of ["up", "down", "left", "right"]) {
      stepDirection(direction, dirs[direction], now, () => moveSelection(direction));
    }
    if (edgePressed("confirm")) launchSelected();
    else if (edgePressed("back")) leaveBigScreen();
    else if (edgePressed("favorite")) toggleFavoriteSelected();
    else if (edgePressed("nextFilter") || edgePressed("nextTab")) cycleTab(1);
    else if (edgePressed("prevTab")) cycleTab(-1);
    else if (edgePressed("menu")) openQuickMenu();
  }
  function handlePlayingInput(pad, pressed, now) {
    if (!pad) return;
    advanceHold("menu", now);
    advanceHold("back", now);
  }
  function advanceHold(action, now) {
    if (!activePad) return;
    const down = isActionPressed(activePad, action);
    if (action === "menu") {
      if (!down) { menuHoldStart = 0; menuHoldOpened = false; return; }
      if (menuHoldOpened) return;
      if (!menuHoldStart) menuHoldStart = now;
      else if (now - menuHoldStart >= 850) {
        menuHoldOpened = true;
        menuHoldStart = 0;
        openQuickMenu();
      }
    } else {
      if (!down) { backHoldStart = 0; backHoldOpened = false; return; }
      if (backHoldOpened) return;
      if (!backHoldStart) backHoldStart = now;
      else if (now - backHoldStart >= 850) {
        backHoldOpened = true;
        backHoldStart = 0;
        openQuickMenu();
      }
    }
  }
  function handleModalInput(pad, pressed, now) {
    if (!pad) return;
    const up = Boolean(pressed[12] || padAxis(pad, 1) < -0.55);
    const down = Boolean(pressed[13] || padAxis(pad, 1) > 0.55);
    stepDirection("up", up, now, () => moveModalFocus(-1));
    stepDirection("down", down, now, () => moveModalFocus(1));
    if (edgePressed("confirm")) clickFocusedModal();
    else if (edgePressed("back")) closeBsDialog();
    else if (edgePressed("menu")) closeBsDialog();
  }

  // ---------------------------------------------------------------------------
  // Bridge keys for the local arcade titles. Native controller games never
  // receive these messages, so their built-in gamepad support is untouched.
  // ---------------------------------------------------------------------------
  function sendBridgeKey(key, down) {
    const frame = $("#game-frame");
    try { frame?.contentWindow?.postMessage({ type: "turbogames:touch-key", key, down }, "*"); } catch { /* Frame may be reloading. */ }
  }
  function releaseBridge() {
    bridgeWaitRelease = true;
    if (!bridgeHeld.size) return;
    for (const key of [...bridgeHeld]) sendBridgeKey(key, false);
    bridgeHeld = new Set();
    bridgeHeartbeat = 0;
  }
  function updateBridge(pad, pressed) {
    const item = T.getActiveItem();
    const bridgeActive = open && T.isGameOpen() && item && BRIDGE_IDS.has(item.id)
      && !anyBsDialogOpen() && !captureAction;
    const axisX = padAxis(pad, 0);
    const axisY = padAxis(pad, 1);
    // A button held in a menu must be released before it reaches a game.
    if (bridgeWaitRelease) {
      const held = Boolean(pad && (pressed.slice(0, 16).some(Boolean) || Math.abs(axisX) > 0.45 || Math.abs(axisY) > 0.45));
      if (!held) bridgeWaitRelease = false;
    }
    const next = new Set();
    if (bridgeActive && pad && !bridgeWaitRelease) {
      if (pressed[14] || axisX < -0.45) next.add("ArrowLeft");
      if (pressed[15] || axisX > 0.45) next.add("ArrowRight");
      if (pressed[12] || axisY < -0.45) next.add("ArrowUp");
      if (pressed[13] || axisY > 0.45) next.add("ArrowDown");
      if (isActionPressed(pad, "confirm")) next.add(" ");
    }
    const now = performance.now();
    let changed = next.size !== bridgeHeld.size;
    if (!changed) for (const key of next) if (!bridgeHeld.has(key)) { changed = true; break; }
    const heartbeat = next.size > 0 && now - bridgeHeartbeat > 200;
    if (!changed && !heartbeat) return;
    if (!bridgeActive && bridgeHeld.size) {
      releaseBridge();
      return;
    }
    if (changed) {
      for (const key of [...bridgeHeld]) if (!next.has(key)) sendBridgeKey(key, false);
      for (const key of next) if (!bridgeHeld.has(key)) sendBridgeKey(key, true);
      bridgeHeld = next;
      if (next.size) bridgeHeartbeat = now;
    } else if (heartbeat && bridgeHeld.size) {
      // Re-send held keys in case the game frame finished loading after the press.
      for (const key of bridgeHeld) sendBridgeKey(key, true);
      bridgeHeartbeat = now;
    }
  }

  // ---------------------------------------------------------------------------
  // Modal focus helpers and dialogs.
  // ---------------------------------------------------------------------------
  function modalFocusables(dialog = activeBsDialog()) {
    if (!dialog) return [];
    return $$("button:not([disabled]), [href], input:not([disabled]), select:not([disabled])", dialog)
      .filter(node => node.offsetParent !== null || dialog.contains(document.activeElement));
  }
  function moveModalFocus(delta) {
    const dialog = activeBsDialog();
    if (!dialog) return;
    const items = modalFocusables(dialog);
    if (!items.length) return;
    let index = items.indexOf(document.activeElement);
    index = index < 0 ? 0 : (index + delta + items.length) % items.length;
    items[index].focus();
    items[index].scrollIntoView({ block: "nearest" });
    rumble(0.18, 25, 0.08);
  }
  function clickFocusedModal() {
    const dialog = activeBsDialog();
    if (!dialog) return;
    const focused = document.activeElement;
    if (focused && dialog.contains(focused) && focused.tagName === "BUTTON" && !focused.disabled) focused.click();
    else modalFocusables(dialog)[0]?.click();
  }
  function showBsDialog(dialog, focusSelector) {
    if (!dialog.open) {
      try { dialog.showModal(); } catch { dialog.setAttribute("open", ""); }
    }
    resetDirections();
    // Focus right away so a quick arrow press cannot be undone by a later frame callback.
    const focusTarget = () => {
      if (!dialog.open) return;
      const target = (focusSelector && dialog.querySelector(focusSelector)) || modalFocusables(dialog)[0];
      target?.focus({ preventScroll: true });
    };
    focusTarget();
    requestAnimationFrame(() => {
      if (!dialog.open) return;
      const active = document.activeElement;
      if (active && dialog.contains(active) && active !== dialog && active.matches?.("button, [href], input, select, textarea, [tabindex]")) return;
      focusTarget();
    });
  }
  function closeBsDialog(restoreFocus = true) {
    const dialog = activeBsDialog();
    modal = null;
    captureAction = null;
    captureIgnore = new Set();
    testHoldBackStart = 0;
    quickReason = "";
    modal = null;
    if (dialog) {
      try { dialog.close(); } catch { dialog.removeAttribute("open"); }
    }
    resetDirections();
    if (restoreFocus) {
      requestAnimationFrame(() => {
        if (!open) return;
        if (T.isGameOpen()) $("#game-frame")?.focus({ preventScroll: true });
        else focusSelectedCard();
      });
    }
  }

  function openQuickMenu({ reason = "" } = {}) {
    if (!open) return;
    if (anyBsDialogOpen() && !quickOpen()) closeBsDialog(false);
    quickReason = reason || quickReason;
    if (quickOpen()) { renderQuick(document.activeElement?.dataset?.quick || ""); return; }
    modal = "quick";
    releaseBridge();
    renderQuick("");
    showBsDialog(quickDialog, ".tg-bs-quick-btn");
    rumble(0.3, 65, 0.15);
  }
  function renderQuick(focusAction = "") {
    const playing = T.isGameOpen();
    const item = playing ? T.getActiveItem() : selectedItem();
    $("#tg-bs-quick-title", quickDialog).textContent = playing ? (item?.title || "Playing") : "Big Screen menu";
    $("#tg-bs-quick-eyebrow", quickDialog).textContent = playing ? "Quick menu" : "Big Screen menu";
    const status = $("#tg-bs-quick-status", quickDialog);
    status.className = "tg-bs-quick-status";
    status.dataset.reason = quickReason || (playing ? "playing" : "library");
    if (playing) {
      if (!activePad) {
        status.classList.add("is-warning");
        status.textContent = quickReason === "disconnected"
          ? "Controller disconnected. Reconnect it to keep playing, or use the keyboard."
          : "No controller connected. Reconnect a controller, or use the keyboard.";
      } else if (quickReason === "reconnected") {
        status.classList.add("is-good");
        status.textContent = `Controller reconnected. ${controllerSummary(activePad)} is ready. Choose Resume to go back to the game.`;
      } else {
        status.textContent = `${controllerSummary(activePad)} connected. Choose Resume to go back to the game. Hold Start/Options or Back/Circle for one second while playing to open this menu.`;
      }
    } else {
      status.textContent = activePad
        ? `${controllerSummary(activePad)} connected. Choose an option.`
        : "No controller connected. Keyboard controls work too: arrow keys or WASD move, Enter plays, Esc closes.";
    }
    const list = $("#tg-bs-quick-list", quickDialog);
    list.replaceChildren();
    const add = (action, label, note, handler, cls = "") => {
      const button = el("button", { type: "button", class: "tg-bs-quick-btn" + (cls ? ` ${cls}` : ""), dataset: { quick: action } },
        el("span", {}, label), el("small", {}, note));
      button.addEventListener("click", handler);
      list.append(button);
    };
    if (playing) {
      add("resume", "Resume game", activePad ? `Press ${glyphFor("confirm")} to go back` : "Keyboard: Esc", () => resumeFromQuick());
      add("restart", "Restart game", "Load the current game again", () => restartCurrentGame());
      add("fullscreen", document.fullscreenElement ? "Exit fullscreen" : "Fullscreen", "Fill the screen", () => toggleFullscreen());
      add("settings", "Controller buttons & vibration", "Change mappings", () => { closeBsDialog(false); openSettings(); });
      add("exit", "Exit to catalog", "Return to the Big Screen library", () => exitGameToCatalog());
      add("leave", "Leave Big Screen Mode", "Close the game and return to the site", () => { closeBsDialog(false); leaveBigScreen(); }, "is-danger");
    } else {
      add("resume", "Back to library", "Close this menu", () => closeBsDialog());
      add("test", "Test controller", "Check buttons, sticks and vibration", () => { closeBsDialog(false); openTest(); });
      add("settings", "Button settings", "Change mappings and vibration", () => { closeBsDialog(false); openSettings(); });
      add("help", "Controls & shortcuts", "Controller and keyboard guide", () => { closeBsDialog(false); openHelp(); });
      add("fullscreen", document.fullscreenElement ? "Exit fullscreen" : "Fullscreen", "Fill the screen", () => { closeBsDialog(false); toggleFullscreen(); });
      add("leave", "Leave Big Screen Mode", "Return to TurboGames", () => { closeBsDialog(false); leaveBigScreen(); }, "is-danger");
    }
    $("#tg-bs-quick-foot", quickDialog).textContent = playing
      ? `Hold ${glyphFor("menu")} or ${glyphFor("back")} for one second while playing to open this menu. Keyboard: M. Short presses still reach games with native controller support.`
      : `Keyboard: arrow keys or WASD move, Enter chooses, Esc closes. Press ${glyphFor("menu")} to open this menu.`;
    if (quickDialog.open) {
      const target = focusAction ? quickDialog.querySelector(`[data-quick="${focusAction}"]`) : null;
      const next = target || quickDialog.querySelector(".tg-bs-quick-btn");
      if (next) next.focus({ preventScroll: true });
    }
  }
  function resumeFromQuick() {
    closeBsDialog();
    announce("Resumed game.");
  }
  function restartCurrentGame() {
    closeBsDialog(false);
    releaseBridge();
    const recovery = $("#player-recovery");
    const button = recovery && !recovery.hidden ? $("#retry-game") : $("#reload-game");
    if (button && !button.disabled) {
      button.click();
      notify("Restarting game…", "info");
      announce("Game restarted.");
    } else {
      notify("The game could not be restarted. Close it and try again.", "warning");
    }
  }
  function exitGameToCatalog() {
    closeBsDialog(false);
    releaseBridge();
    const closeButton = $("#close-dialog");
    if (closeButton && T.isGameOpen()) closeButton.click();
    announce("Returned to the Big Screen catalog.");
  }

  // ---------------------------------------------------------------------------
  // Settings and button mapping capture.
  // ---------------------------------------------------------------------------
  function openSettings(focusId) {
    if (!open) return;
    if (anyBsDialogOpen()) closeBsDialog(false);
    modal = "settings";
    renderSettings(focusId || "");
    showBsDialog(settingsDialog, focusId ? `#${focusId}` : "#tg-bs-rumble-toggle");
    announce("Button settings open.");
  }
  function renderSettings(focusId = "") {
    const body = $("#tg-bs-settings-body", settingsDialog);
    body.replaceChildren();
    const kind = classifyPad(activePad);
    const status = el("p", { class: "tg-bs-quick-status" }, activePad
      ? `${kind.label}: ${activePad.id || "Controller"}. Press Change, then press a controller button.`
      : "No controller connected. Connect one to test new buttons. Keyboard controls still work.");
    status.dataset.kind = kind.kind;
    body.append(status);

    const rumbleButton = el("button", { type: "button", id: "tg-bs-rumble-toggle", class: "tg-bs-toggle", "aria-pressed": String(prefs.rumble) },
      prefs.rumble ? "Vibration: On" : "Vibration: Off");
    rumbleButton.addEventListener("click", () => {
      prefs.rumble = !prefs.rumble;
      savePrefs();
      renderSettings("tg-bs-rumble-toggle");
      if (prefs.rumble) {
        const supported = rumble(0.45, 110, 0.2);
        announce(supported ? "Vibration on." : "Vibration on. This controller does not report vibration support.");
      } else {
        announce("Vibration off.");
      }
    });
    body.append(el("section", { class: "tg-bs-section" },
      el("h3", {}, "Controller vibration"),
      el("p", { class: "tg-bs-note" }, "Rumble plays on menu moves, selections and menu opens when your controller supports it and vibration is on."),
      rumbleButton));

    const mapList = el("div", { class: "tg-bs-map-list" });
    for (const action of ACTIONS) {
      const index = prefs.mappings[action.id];
      const capturing = captureAction === action.id;
      const button = el("button", {
        type: "button", id: `tg-bs-map-${action.id}`,
        class: "tg-bs-map-btn" + (capturing ? " is-capturing" : ""),
        dataset: { capture: action.id }
      }, capturing ? "Press a button…" : `${buttonName(index, activePad)} · button ${index + 1}`);
      button.addEventListener("click", () => startCapture(action.id));
      mapList.append(el("div", { class: "tg-bs-map-row" },
        el("div", {}, el("strong", {}, action.label), el("span", {}, action.hint)), button));
    }
    const actions = el("div", { class: "tg-bs-settings-actions" });
    const resetButton = el("button", { type: "button", class: "tg-bs-action-btn", id: "tg-bs-map-reset" }, "Reset defaults");
    resetButton.addEventListener("click", () => {
      defaultMappings();
      captureAction = null;
      renderSettings("tg-bs-map-reset");
      updateGlyphs();
      announce("Button mappings reset to defaults.");
    });
    const testButton = el("button", { type: "button", class: "tg-bs-action-btn", id: "tg-bs-settings-test" }, "Test controller");
    testButton.addEventListener("click", () => { closeBsDialog(false); openTest(); });
    const doneButton = el("button", { type: "button", class: "tg-bs-action-btn", id: "tg-bs-settings-done" }, "Done");
    doneButton.addEventListener("click", () => closeBsDialog());
    actions.append(resetButton, testButton, doneButton);
    body.append(el("section", { class: "tg-bs-section" },
      el("h3", {}, "Button mappings"),
      el("p", { class: "tg-bs-note" }, "Press Change, then press a controller button. If another action uses that button, the two actions swap."),
      mapList, actions));
    if (focusId && settingsDialog.open) {
      requestAnimationFrame(() => { if (settingsDialog.open) $(`#${focusId}`, settingsDialog)?.focus({ preventScroll: true }); });
    }
  }
  function startCapture(actionId) {
    captureAction = actionId;
    captureIgnore = new Set();
    if (activePad?.buttons) {
      for (let index = 0; index < activePad.buttons.length; index += 1) {
        if (isButtonPressed(activePad.buttons[index])) captureIgnore.add(index);
      }
    }
    resetDirections();
    renderSettings(`tg-bs-map-${actionId}`);
    announce(`Press a controller button for ${ACTIONS.find(action => action.id === actionId)?.label || actionId}. Press Escape to cancel.`);
  }
  function cancelCapture(focus = true) {
    if (!captureAction) return;
    const actionId = captureAction;
    captureAction = null;
    captureIgnore = new Set();
    renderSettings(`tg-bs-map-${actionId}`);
    if (focus) requestAnimationFrame(() => { if (settingsDialog.open) $(`#tg-bs-map-${actionId}`, settingsDialog)?.focus({ preventScroll: true }); });
    announce("Button change cancelled.");
  }
  function updateCapture(pad, pressed) {
    if (!captureAction || !pad) return false;
    for (const index of [...captureIgnore]) if (!pressed[index]) captureIgnore.delete(index);
    let found = -1;
    for (let index = 0; index < pressed.length; index += 1) {
      if (pressed[index] && !prevPressed[index] && !captureIgnore.has(index)) { found = index; break; }
    }
    if (found < 0) return false;
    const actionId = captureAction;
    const previous = prefs.mappings[actionId];
    const conflict = Object.keys(prefs.mappings).find(key => key !== actionId && prefs.mappings[key] === found);
    prefs.mappings[actionId] = found;
    if (conflict) prefs.mappings[conflict] = previous;
    savePrefs();
    captureAction = null;
    captureIgnore = new Set();
    rumble(0.45, 90, 0.25);
    renderSettings(`tg-bs-map-${actionId}`);
    updateGlyphs();
    announce(`${ACTIONS.find(action => action.id === actionId)?.label || actionId} set to ${buttonName(found, pad)}.`);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Controller testing screen.
  // ---------------------------------------------------------------------------
  function buildTestScreen() {
    const body = $("#tg-bs-test-body", testDialog);
    body.replaceChildren();
    const source = el("span", { class: "tg-bs-test-source", id: "tg-bs-test-source" }, "No controller connected");
    const kind = el("span", { class: "tg-bs-kind", id: "tg-bs-test-kind", dataset: { kind: "none" } }, "No controller");
    const top = el("div", { class: "tg-bs-test-top" }, source, kind);
    const idLine = el("p", { class: "tg-bs-test-id", id: "tg-bs-test-id" }, "Connect a controller and press a button to wake it.");
    const warning = el("p", { class: "tg-bs-test-warning" }, "This screen reads the browser Gamepad API. A simulated or virtual controller can look the same as real hardware. Simulated tests do not prove that real hardware works. Move the sticks, press buttons and use the vibration test to check your controller.");
    const leftStick = el("div", { class: "tg-bs-stick", id: "tg-bs-stick-left" }, el("span", { id: "tg-bs-stick-left-knob", "aria-hidden": "true" }), el("small", {}, "Left stick"));
    const rightStick = el("div", { class: "tg-bs-stick", id: "tg-bs-stick-right" }, el("span", { id: "tg-bs-stick-right-knob", "aria-hidden": "true" }), el("small", {}, "Right stick"));
    const sticks = el("div", { class: "tg-bs-test-sticks" }, leftStick, rightStick);
    const axes = el("div", { class: "tg-bs-test-axes", id: "tg-bs-test-axes" });
    const axisRows = [];
    for (let index = 0; index < 4; index += 1) {
      const bar = el("b");
      axisRows.push({ bar, value: el("span", {}, "0.00") });
      axes.append(el("div", { class: "tg-bs-axis" },
        el("span", {}, index < 2 ? `Left axis ${index === 0 ? "X" : "Y"}` : `Right axis ${index === 2 ? "X" : "Y"}`),
        el("span", { class: "tg-bs-axis-bar" }, bar), axisRows[index].value));
    }
    const buttons = el("div", { class: "tg-bs-test-buttons", id: "tg-bs-test-buttons" });
    const buttonRefs = [];
    for (let index = 0; index < 16; index += 1) {
      const name = el("span", { class: "tg-bs-test-btn-name" }, `Button ${index + 1}`);
      const bar = el("b");
      const cell = el("div", { class: "tg-bs-test-btn", dataset: { btn: String(index) } },
        name, el("small", {}, `Button ${index + 1}`), el("span", { class: "tg-bs-test-btn-bar" }, bar));
      buttons.append(cell);
      buttonRefs.push({ cell, name, bar, small: cell.querySelector("small") });
    }
    const feedback = el("p", { class: "tg-bs-test-feedback", id: "tg-bs-test-feedback", role: "status", "aria-live": "polite" }, "");
    const testRumble = el("button", { type: "button", class: "tg-bs-action-btn", id: "tg-bs-test-rumble" }, "Test vibration");
    testRumble.addEventListener("click", () => {
      if (!prefs.rumble) { feedback.textContent = "Vibration is turned off in Button settings."; return; }
      if (!activePad) { feedback.textContent = "Connect a controller first."; return; }
      const supported = rumble(0.8, 600, 0.5);
      feedback.textContent = supported
        ? "Vibration test sent. Check that your controller vibrates."
        : "This controller does not report vibration support.";
    });
    const closeButton = el("button", { type: "button", class: "tg-bs-action-btn", id: "tg-bs-test-view-close" }, "Close test");
    closeButton.addEventListener("click", () => closeBsDialog());
    const actions = el("div", { class: "tg-bs-test-actions" }, testRumble, closeButton);
    body.append(top, idLine, warning, sticks, axes, buttons, feedback, actions);
    testRefs = {
      source, kind, idLine, stickLeft: $("#tg-bs-stick-left-knob", body), stickRight: $("#tg-bs-stick-right-knob", body),
      axisRows, buttonRefs, feedback
    };
  }
  function openTest() {
    if (!open) return;
    if (anyBsDialogOpen()) closeBsDialog(false);
    modal = "test";
    testHoldBackStart = 0;
    buildTestScreen();
    updateTestScreen(activePad);
    showBsDialog(testDialog, "#tg-bs-test-close");
    announce("Controller test open. Press buttons and move sticks to test them.");
  }
  function updateTestScreen(pad, pressed = null) {
    if (!testRefs || !testDialog.open) return;
    const kind = classifyPad(pad);
    testRefs.source.textContent = pad ? (pad.id || "Controller") : "No controller connected";
    testRefs.kind.textContent = kind.label;
    testRefs.kind.dataset.kind = kind.kind;
    testRefs.idLine.textContent = pad
      ? `Mapping: ${pad.mapping === "standard" ? "standard" : pad.mapping || "unknown"} · Index ${pad.index ?? 0}. ${kind.kind === "simulated" ? "This test uses simulated input, not real controller hardware." : "The browser reports a controller. Use the vibration test and stick movement to confirm real hardware."}`
      : "Connect a controller and press a button to wake it. Simulated and real controllers both appear here through the browser.";
    const names = buttonNames(pad);
    const axisValues = [0, 1, 2, 3].map(index => padAxis(pad, index));
    for (let index = 0; index < 4; index += 1) {
      const value = axisValues[index];
      const width = Math.round(Math.abs(value) * 50);
      testRefs.axisRows[index].bar.style.width = `${width}%`;
      testRefs.axisRows[index].bar.style.left = value >= 0 ? "50%" : `${50 - width}%`;
      testRefs.axisRows[index].value.textContent = (value >= 0 ? "+" : "") + value.toFixed(2);
    }
    testRefs.stickLeft.style.transform = `translate(${(axisValues[0] * 38).toFixed(1)}px, ${(axisValues[1] * 38).toFixed(1)}px)`;
    testRefs.stickRight.style.transform = `translate(${(axisValues[2] * 38).toFixed(1)}px, ${(axisValues[3] * 38).toFixed(1)}px)`;
    for (let index = 0; index < testRefs.buttonRefs.length; index += 1) {
      const button = pad?.buttons?.[index];
      const down = Boolean(pressed ? pressed[index] : isButtonPressed(button));
      const value = clamp01(button?.value ?? (down ? 1 : 0));
      const ref = testRefs.buttonRefs[index];
      ref.name.textContent = names[index] || `Button ${index + 1}`;
      ref.small.textContent = `Button ${index + 1}`;
      ref.cell.classList.toggle("is-pressed", down);
      ref.cell.dataset.pressed = String(down);
      ref.bar.style.width = `${Math.round(value * 100)}%`;
    }
  }
  function handleTestInput(pad, pressed, now) {
    if (!pad) { testHoldBackStart = 0; return; }
    const backDown = Boolean(pressed[prefs.mappings.back]);
    if (!backDown) { testHoldBackStart = 0; return; }
    if (!testHoldBackStart) { testHoldBackStart = now; return; }
    if (now - testHoldBackStart >= 900) {
      testHoldBackStart = 0;
      closeBsDialog();
    }
  }

  // ---------------------------------------------------------------------------
  // Help guide.
  // ---------------------------------------------------------------------------
  function openHelp() {
    if (!open) return;
    if (anyBsDialogOpen()) closeBsDialog(false);
    modal = "help";
    const body = $("#tg-bs-help-body", helpDialog);
    body.replaceChildren();
    const rows = [
      ["Move selection", `D-pad or left stick. Keyboard: arrow keys or WASD. Hold to repeat.`],
      ["Play selected game", `${glyphFor("confirm")}. Keyboard: Enter or Space.`],
      ["Save favorite", `${glyphFor("favorite")}. Keyboard: F.`],
      ["Change library tab", `${glyphFor("nextFilter")} or ${glyphFor("prevTab")} / ${glyphFor("nextTab")}. Keyboard: Q or E.`],
      ["Big Screen menu", `${glyphFor("menu")}. Keyboard: M.`],
      ["Quick menu while playing", `Hold ${glyphFor("menu")} or ${glyphFor("back")} for one second. Keyboard: M. In local arcade games Esc also opens it. Short controller presses still reach games with native controller support.`],
      ["Back or close", `${glyphFor("back")}. Keyboard: Esc.`],
      ["Test controller", "Big Screen menu, or keyboard T."],
      ["Button settings", "Big Screen menu, or keyboard C."],
      ["Fullscreen", "Big Screen menu, or keyboard G. Toggle fullscreen again to return."],
      ["Leave Big Screen Mode", "Exit Big Screen button, the Big Screen menu, or Back on the library screen. Keyboard: Esc on the library."]
    ];
    const list = el("ul", { class: "tg-bs-help-list" });
    for (const [keys, text] of rows) list.append(el("li", {}, el("kbd", {}, keys), el("span", {}, text)));
    body.append(list, el("p", { class: "tg-bs-test-warning" },
      "Xbox-style and PlayStation-style controllers use their standard button names. Other standard gamepads use Button 1 to Button 17. You can change every action in Button settings. Games with native controller support read the controller directly; Big Screen Mode does not replace or block their gamepad input."));
    showBsDialog(helpDialog, "#tg-bs-help-close");
    announce("Controls and shortcuts open.");
  }

  // ---------------------------------------------------------------------------
  // Game control.
  // ---------------------------------------------------------------------------
  function launchSelected() {
    const item = selectedItem();
    if (!item || T.isGameOpen()) return;
    releaseBridge();
    selectedId = item.id;
    try { T.openItem(item); }
    catch { notify("The game could not open. Try another title.", "warning"); return; }
    rumble(0.5, 100, 0.3);
    if (!launchedOnce) {
      launchedOnce = true;
      notify(`Hold ${glyphFor("menu")} or ${glyphFor("back")} for one second to open the Quick menu.`, "info");
    }
    announce(`Opening ${item.title}. Hold the menu button or Back for one second for the Quick menu.`);
  }
  async function toggleFavoriteSelected() {
    const item = selectedItem();
    if (!item) return;
    try { await Promise.resolve(T.toggleFavorite?.(item)); } catch { /* Keep the current library state. */ }
    if (!open) return;
    renderLibrary({ focus: true });
    const favorite = isFavorite(item.id);
    announce(`${item.title} ${favorite ? "saved to favorites" : "removed from favorites"}.`);
    if (favorite) rumble(0.34, 60, 0.18);
    else rumble(0.2, 45, 0.1);
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    try {
      const request = root.requestFullscreen?.({ navigationUI: "hide" });
      if (request?.catch) request.catch(() => notify("Fullscreen was blocked by the browser. Press F11 or use the browser fullscreen control.", "warning"));
      else if (!request) notify("Fullscreen is not available in this browser. Press F11 instead.", "warning");
    } catch {
      notify("Fullscreen was blocked by the browser. Press F11 or use the browser fullscreen control.", "warning");
    }
  }
  function updateFullscreenUI() {
    const button = $("#tg-bs-fullscreen");
    if (button) button.textContent = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen";
    if (quickOpen()) renderQuick(document.activeElement?.dataset?.quick || "");
  }
  function openControllerSettings() {
    if (!open) openBigScreen();
    openSettings();
  }
  function openBigScreen() {
    if (open) return;
    open = true;
    launchedOnce = false;
    root.dataset.bigscreen = "on";
    root.classList.add("tg-bigscreen-open");
    overlay.hidden = false;
    siteShell = $(".site-shell");
    if (siteShell) {
      siteShell.inert = true;
      siteShell.setAttribute("aria-hidden", "true");
    }
    activeTab = "all";
    selectedId = null;
    pageStart = 0;
    captureAction = null;
    resetDirections();
    renderLibrary();
    updateControllerUI();
    startLoop();
    requestAnimationFrame(() => {
      if (!open || anyBsDialogOpen()) return;
      if (T.isGameOpen()) announce("Big Screen Mode opened with a game. Hold the menu button or Back for one second for the Quick menu.");
      else {
        focusSelectedCard();
        announce("Big Screen Mode opened. Use the D-pad or left stick to choose a game, then press confirm.");
      }
    });
  }
  function leaveBigScreen() {
    if (!open) return;
    releaseBridge();
    if (T.isGameOpen()) {
      const closeButton = $("#close-dialog");
      if (closeButton) closeButton.click();
    }
    closeBsDialog(false);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    overlay.hidden = true;
    open = false;
    root.classList.remove("tg-bigscreen-open");
    delete root.dataset.bigscreen;
    if (siteShell) {
      siteShell.inert = false;
      siteShell.removeAttribute("aria-hidden");
    }
    stopLoop();
    resetDirections();
    const url = new URL(location.href);
    if (url.searchParams.get("bigscreen") === "1") {
      url.searchParams.delete("bigscreen");
      history.replaceState(history.state, "", url);
    }
    const entry = $("#tg-bigscreen-button") || $("#tg-bigscreen-hero-button");
    entry?.focus?.({ preventScroll: true });
    announce("Big Screen Mode closed.");
  }

  // ---------------------------------------------------------------------------
  // Rumble.
  // ---------------------------------------------------------------------------
  function rumble(strong = 0.3, duration = 80, weak = 0.15) {
    if (!prefs.rumble || !activePad) return false;
    const actuator = activePad.vibrationActuator || activePad.hapticActuators?.[0];
    if (!actuator || typeof actuator.playEffect !== "function") return false;
    try {
      const result = actuator.playEffect("dual-rumble", {
        startDelay: 0, duration, strongMagnitude: clamp01(strong), weakMagnitude: clamp01(weak)
      });
      if (result && typeof result.catch === "function") result.catch(() => {});
      return true;
    } catch { return false; }
  }

  // ---------------------------------------------------------------------------
  // Keyboard fallback.
  // ---------------------------------------------------------------------------
  function onKeyDown(event) {
    if (event.isComposing) return;
    if (!open) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.key.toLowerCase() === "b" && !isTyping(event.target) && !T.isGameOpen() && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        event.stopPropagation();
        openBigScreen();
      }
      return;
    }
    if (isTyping(event.target)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    const lower = key.length === 1 ? key.toLowerCase() : key;
    if (captureAction) {
      if (key === "Escape") {
        event.preventDefault();
        cancelCapture();
      }
      event.stopPropagation();
      return;
    }
    if (testOpen()) {
      if (key === "Escape") {
        event.preventDefault();
        closeBsDialog();
      }
      event.stopPropagation();
      return;
    }
    if (anyBsDialogOpen()) {
      if (key === "Escape" || key === "Backspace") {
        event.preventDefault();
        event.stopPropagation();
        closeBsDialog();
        return;
      }
      if (key === "ArrowUp" || key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) moveModalFocus(-1);
        return;
      }
      if (key === "ArrowDown" || key === "ArrowRight") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) moveModalFocus(1);
        return;
      }
      if (lower === "g") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) toggleFullscreen();
        return;
      }
      event.stopPropagation();
      return;
    }
    if (T.isGameOpen()) {
      if (key === "Escape" || lower === "m") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) openQuickMenu();
      } else if (lower === "g") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) toggleFullscreen();
      }
      return;
    }
    const nav = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right" };
    if (nav[lower]) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) moveSelection(nav[lower]);
      return;
    }
    if (key === "Enter" || key === " ") {
      const focused = document.activeElement;
      if (focused && focused.matches?.("button") && overlay.contains(focused) && !focused.classList.contains("tg-bs-card")) {
        return; // Let the focused button handle Enter or Space natively.
      }
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) launchSelected();
      return;
    }
    if (key === "Escape" || key === "Backspace") {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) leaveBigScreen();
      return;
    }
    if (lower === "q") { event.preventDefault(); event.stopPropagation(); if (!event.repeat) cycleTab(-1); return; }
    if (lower === "e") { event.preventDefault(); event.stopPropagation(); if (!event.repeat) cycleTab(1); return; }
    if (lower === "f") { event.preventDefault(); event.stopPropagation(); if (!event.repeat) toggleFavoriteSelected(); return; }
    if (lower === "m") { event.preventDefault(); event.stopPropagation(); if (!event.repeat) openQuickMenu(); return; }
    if (lower === "t") { event.preventDefault(); event.stopPropagation(); if (!event.repeat) openTest(); return; }
    if (lower === "c") { event.preventDefault(); event.stopPropagation(); if (!event.repeat) openSettings(); return; }
    if (lower === "g") { event.preventDefault(); event.stopPropagation(); if (!event.repeat) toggleFullscreen(); return; }
    // Keep unhandled keys away from the site shortcuts behind Big Screen Mode.
    event.stopPropagation();
  }

  // ---------------------------------------------------------------------------
  // Boot.
  // ---------------------------------------------------------------------------
  buildOverlay();
  buildDialogs();
  injectEntryPoints();
  updateControllerUI();
  window.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("fullscreenchange", updateFullscreenUI);
  window.addEventListener("gamepadconnected", () => scanConnections(readPads()));
  window.addEventListener("gamepaddisconnected", () => scanConnections(readPads()));
  setInterval(() => {
    if (open || document.visibilityState === "hidden") return;
    scanConnections(readPads());
  }, 300);

  window.addEventListener("turbo:open", event => {
    releaseBridge();
    if (open && event.detail?.item) {
      selectedId = event.detail.item.id;
      announce(`Opening ${event.detail.item.title}.`);
    }
  });
  window.addEventListener("turbo:close", () => {
    releaseBridge();
    bridgeHeld = new Set();
    if (!open) return;
    if (quickOpen()) closeBsDialog(false);
    renderLibrary({ focus: true });
    const item = selectedItem();
    if (item) announce(`Returned to the Big Screen catalog. ${item.title} selected.`);
  });
  window.addEventListener("turbo:ready", () => {
    if (!open || !T.isGameOpen() || anyBsDialogOpen()) return;
    requestAnimationFrame(() => {
      if (open && T.isGameOpen() && !anyBsDialogOpen()) $("#game-frame")?.focus({ preventScroll: true });
    });
  });
  window.addEventListener("turbo:bigscreen-escape", () => {
    if (open && T.isGameOpen()) openQuickMenu();
  });
  window.addEventListener("turbo:bigscreen-menu", () => {
    if (open && T.isGameOpen() && !quickOpen()) openQuickMenu();
  });
  window.addEventListener("pagehide", () => { releaseBridge(); stopLoop(); });
  window.addEventListener("pageshow", event => { if (event.persisted && open) startLoop(); });
  window.addEventListener("storage", event => {
    if (!open) return;
    const favoritesKey = window.TurboProfiles?.key ? window.TurboProfiles.key("favorites") : "turbogames:favorites";
    const recentKey = window.TurboProfiles?.key ? window.TurboProfiles.key("recent") : "turbogames:recent";
    if (event.key === null || event.key === favoritesKey || event.key === recentKey || event.key === "turbogames:bigscreen") {
      if (event.key === "turbogames:bigscreen") { prefs = loadPrefs(); renderHints(); }
      else if (!anyBsDialogOpen()) renderLibrary({ focus: false });
    }
  });

  window.TurboBigScreen = Object.freeze({
    version: 1,
    open: openBigScreen,
    openControllerSettings,
    close: leaveBigScreen,
    isOpen: () => open,
    getSelectedId: () => selectedId,
    getTab: () => activeTab,
    getListIds: () => currentList().map(item => item.id),
    getVerifiedIds: () => verifiedItems.map(item => item.id),
    getNativeIds: () => nativeItems.map(item => item.id),
    getBridgeIds: () => bridgeItems.map(item => item.id),
    getCompatibility: id => (BRIDGE_IDS.has(id) ? "bridge" : isNativeController(verifiedById.get(id) || {}) ? "native" : "none"),
    getPrefs: () => ({ rumble: prefs.rumble, mappings: { ...prefs.mappings } }),
    select: id => selectItem(id, { focus: true, scroll: true }),
    getControllerInfo: () => activePad ? {
      id: activePad.id, index: activePad.index, mapping: activePad.mapping,
      family: familyOf(activePad), kind: classifyPad(activePad).kind,
      vibration: Boolean(activePad.vibrationActuator && typeof activePad.vibrationActuator.playEffect === "function")
    } : null
  });

  if (new URLSearchParams(location.search).get("bigscreen") === "1") {
    setTimeout(openBigScreen, 0);
  }
})();
