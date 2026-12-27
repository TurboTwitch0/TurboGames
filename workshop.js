/* TurboGames Workshop — page controller. Rules, validation and storage helpers live in workshop-core.js. */
(function startWorkshop() {
  "use strict";
  const core = window.TurboWorkshopCore;
  const $ = id => document.getElementById(id);
  if (!core) {
    const main = document.querySelector(".ws-main");
    if (main) main.textContent = "TurboGames Workshop could not load its rules. Reload the page.";
    return;
  }

  const SCREEN_IDS = ["home", "editor", "play", "solved", "tutorial", "incoming", "invalid"];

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
        } else if (["value", "checked", "disabled", "hidden", "selected", "draggable", "textContent"].includes(key)) {
          node[key] = value;
        } else if (key.startsWith("on") && typeof value === "function") {
          node.addEventListener(key.slice(2), value);
        } else if (value === true) node.setAttribute(key, "");
        else node.setAttribute(key, String(value));
      }
    }
    for (const child of children.flat(4)) {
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
  function clearHash() {
    try { history.replaceState(null, "", location.pathname + location.search); } catch { /* Keep the hash. */ }
  }
  async function copyText(value) {
    if (!value) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch { /* Fall back to the selection method. */ }
    try {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      area.style.top = "0";
      document.body.append(area);
      area.focus();
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch { return false; }
  }
  function downloadText(filename, text) {
    try {
      const blob = new Blob([text], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.rel = "noopener";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return true;
    } catch { return false; }
  }
  function slugify(text) {
    return core.cleanText(text, 40).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "workshop-level";
  }
  function plural(count, word) {
    if (count === 1) return `1 ${word}`;
    if (/(s|x|z|ch|sh)$/.test(word)) return `${count} ${word}es`;
    return `${count} ${word}s`;
  }

  /* ---------- Saved state (separate from built-in Sokoban progress) ---------- */
  let levels = core.normalizeLevels(readJson(core.KEYS.levels, []));
  let drafts = core.normalizeDrafts(readJson(core.KEYS.drafts, []));
  let prefs = core.normalizePrefs(readJson(core.KEYS.prefs, null));

  let screen = "home";
  let session = null;
  let activePlay = null;
  let currentSolved = null;
  let incoming = null;
  let tut = null;
  let toastTimer = 0;
  let draftTimer = 0;
  let painting = false;
  let activePointerId = null;
  let lastPaintKey = "";
  let dialogCloser = null;

  function persistLevels() { writeJson(core.KEYS.levels, levels.slice(0, core.LEVEL_LIMIT)); }
  function persistDrafts() { writeJson(core.KEYS.drafts, drafts.slice(0, core.DRAFT_LIMIT)); }
  function persistPrefs() { writeJson(core.KEYS.prefs, prefs); }

  /* ---------- Toast and dialog ---------- */
  function showToast(message, ms) {
    const node = $("workshop-toast");
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, ms || 3200);
  }
  function closeActiveDialog() {
    if (dialogCloser) dialogCloser();
  }
  function openDialog(options) {
    const host = $("workshop-dialog");
    if (!host) return null;
    closeActiveDialog();
    const opts = options || {};
    const previousFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    let settled = false;
    const focusable = () => [...card.querySelectorAll("button:not([disabled]), input:not([disabled]):not([type=hidden]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])")]
      .filter(node => !node.hidden && node.getClientRects().length > 0);
    const onKey = event => {
      if (event.key === "Escape") { event.preventDefault(); close(false); return; }
      if (event.key !== "Tab") return;
      const list = focusable();
      if (!list.length) { event.preventDefault(); return; }
      const first = list[0], last = list[list.length - 1];
      const inside = card.contains(document.activeElement);
      if (event.shiftKey && (!inside || document.activeElement === first)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (!inside || document.activeElement === last)) { event.preventDefault(); first.focus(); }
    };
    const onBackdrop = event => { if (event.target === host) close(false); };
    function close(value) {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKey, true);
      host.removeEventListener("click", onBackdrop);
      host.hidden = true;
      host.replaceChildren();
      dialogCloser = null;
      if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === "function") {
        try { previousFocus.focus({ preventScroll: true }); } catch { /* Focus is optional. */ }
      }
      if (typeof opts.onClose === "function") opts.onClose(value);
    }
    const buttons = (opts.buttons || []).map(btn => el("button", {
      type: "button", class: `ws-btn ${btn.class || "ghost"}`, id: btn.id || null,
      onclick: () => {
        if (typeof btn.onClick === "function") btn.onClick(() => close(true), close);
        else close(false);
      }
    }, btn.label));
    const card = el("div", { class: "ws-dialog-card" },
      el("div", { class: "ws-dialog-head" },
        el("h2", { id: "workshop-dialog-title" }, opts.title || "Are you sure?"),
        el("button", { type: "button", class: "ws-dialog-close", "aria-label": "Close dialog", onclick: () => close(false) }, "×")
      ),
      opts.text ? el("p", { class: "ws-dialog-text" }, opts.text) : null,
      opts.content || null,
      buttons.length ? el("div", { class: "ws-dialog-actions" }, buttons) : null
    );
    host.replaceChildren(card);
    host.hidden = false;
    document.addEventListener("keydown", onKey, true);
    host.addEventListener("click", onBackdrop);
    dialogCloser = () => close(false);
    try {
      const target = (opts.focus && card.querySelector(opts.focus)) || card.querySelector(".ws-dialog-actions .ws-btn.primary") || card.querySelector(".ws-dialog-close");
      if (target) target.focus({ preventScroll: true });
    } catch { /* Focus is optional. */ }
    return { close: () => close(false) };
  }
  function confirmDialog(options) {
    const opts = options || {};
    return new Promise(resolve => {
      let result = false;
      openDialog({
        title: opts.title || "Are you sure?",
        text: opts.text || "",
        focus: opts.danger ? "#workshop-dialog-cancel" : "#workshop-dialog-confirm",
        buttons: [
          { label: opts.cancelLabel || "Cancel", class: "ghost", id: "workshop-dialog-cancel", onClick: close => close() },
          { label: opts.confirmLabel || "Confirm", class: opts.danger ? "danger" : "primary", id: "workshop-dialog-confirm", onClick: close => { result = true; close(); } }
        ],
        onClose: () => resolve(result)
      });
    });
  }

  /* ---------- Screen switching ---------- */
  function setScreen(name) {
    const changed = screen !== name;
    for (const key of SCREEN_IDS) {
      const node = $("ws-screen-" + key);
      if (node) node.hidden = key !== name;
    }
    screen = name;
    if (changed) {
      try { window.scrollTo({ top: 0, left: 0, behavior: "auto" }); } catch { window.scrollTo(0, 0); }
    }
    const homeBtn = $("workshop-home-btn");
    if (homeBtn) homeBtn.hidden = name === "home";
  }

  /* ---------- Tile rendering helpers ---------- */
  function tileClasses(ch) {
    if (ch === "#") return "is-wall";
    if (ch === ".") return "has-goal";
    if (ch === "$") return "has-crate";
    if (ch === "*") return "has-goal has-crate";
    if (ch === "@") return "has-player";
    if (ch === "+") return "has-goal has-player";
    return "";
  }
  function tileLabel(ch) {
    return { "#": "Wall", " ": "Floor", ".": "Goal", "$": "Crate", "*": "Crate on goal", "@": "Player start", "+": "Player on goal" }[ch] || "Floor";
  }
  function appendTileParts(cell, ch) {
    if (ch === "$" || ch === "*") cell.append(el("span", { class: "ws-crate" }));
    if (ch === "@" || ch === "+") cell.append(el("span", { class: "ws-player" }));
  }
  function buildStaticGrid(rows, options) {
    const opts = options || {};
    const grid = el("div", { class: "ws-grid is-static", role: "img", "aria-label": opts.label || "Sokoban floor" });
    grid.style.setProperty("--ws-cols", String(rows[0].length));
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x += 1) {
        const ch = row[x];
        const isTarget = opts.target && opts.target.x === x && opts.target.y === y;
        const cell = el("div", { class: `ws-cell ${tileClasses(ch)}${isTarget ? " is-target" : ""}` });
        appendTileParts(cell, ch);
        grid.append(cell);
      }
    });
    return grid;
  }
  function toolPreview(toolId) {
    const preview = el("span", { class: "ws-tool-preview" });
    if (toolId === "wall") preview.classList.add("is-wall");
    if (toolId === "goal") preview.classList.add("has-goal");
    if (toolId === "crate") preview.append(el("span", { class: "ws-crate" }));
    if (toolId === "player") preview.append(el("span", { class: "ws-player" }));
    return preview;
  }
  function conditionsRow(label, value, strong) {
    return el("div", { class: "ws-condition-row" }, el("dt", {}, label), el("dd", { class: strong ? "is-strong" : "" }, value));
  }

  /* ---------- Home screen ---------- */
  const HERO_ART = `
    <svg viewBox="0 0 260 220" role="presentation">
      <defs>
        <linearGradient id="wsCrate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d99a5c"/><stop offset="1" stop-color="#a56a37"/></linearGradient>
        <linearGradient id="wsWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3e5878"/><stop offset="1" stop-color="#263b5a"/></linearGradient>
      </defs>
      <rect x="26" y="26" width="168" height="168" rx="20" fill="#0d1828" stroke="#ffffff1f" stroke-width="2"/>
      <g>
        <rect x="40" y="40" width="34" height="34" rx="8" fill="url(#wsWall)"/>
        <rect x="80" y="40" width="34" height="34" rx="8" fill="url(#wsWall)"/>
        <rect x="120" y="40" width="34" height="34" rx="8" fill="url(#wsWall)"/>
        <rect x="160" y="40" width="20" height="34" rx="8" fill="url(#wsWall)"/>
        <rect x="40" y="80" width="34" height="34" rx="8" fill="url(#wsWall)"/>
        <rect x="160" y="80" width="20" height="34" rx="8" fill="url(#wsWall)"/>
        <rect x="40" y="120" width="34" height="34" rx="8" fill="url(#wsWall)"/>
        <rect x="160" y="120" width="20" height="34" rx="8" fill="url(#wsWall)"/>
        <rect x="40" y="160" width="34" height="20" rx="8" fill="url(#wsWall)"/>
        <rect x="80" y="160" width="34" height="20" rx="8" fill="url(#wsWall)"/>
        <rect x="120" y="160" width="34" height="20" rx="8" fill="url(#wsWall)"/>
        <rect x="160" y="160" width="20" height="20" rx="8" fill="url(#wsWall)"/>
      </g>
      <circle cx="137" cy="97" r="14" fill="none" stroke="#8cff98" stroke-width="5"/>
      <circle cx="137" cy="97" r="5" fill="#8cff9844"/>
      <rect x="81" y="81" width="34" height="34" rx="8" fill="url(#wsCrate)" stroke="#6f4422" stroke-width="3"/>
      <path d="M87 87 109 109M109 87 87 109" stroke="#6f4422" stroke-width="3"/>
      <circle cx="97" cy="138" r="13" fill="#6ee7f2" stroke="#0b1018" stroke-width="3"/>
      <circle cx="92" cy="135" r="2.6" fill="#0b1018"/><circle cx="102" cy="135" r="2.6" fill="#0b1018"/>
      <g transform="rotate(24 208 108)">
        <rect x="198" y="44" width="20" height="98" rx="7" fill="#d6ff64"/>
        <rect x="198" y="44" width="20" height="20" rx="7" fill="#6ee7f2"/>
        <path d="M198 142h20l-10 22Z" fill="#ff8fb3"/>
      </g>
      <path d="M30 70h20M40 60v20" stroke="#a9adff" stroke-width="4" stroke-linecap="round"/>
    </svg>`;
  function levelCard(level) {
    const tiles = core.countTiles(level.rows);
    const share = core.canShare(level);
    const diff = core.difficultyOf(level.difficulty);
    const width = level.rows[0].length, height = level.rows.length;
    return el("article", { class: "ws-level-card", dataset: { level: level.id } },
      el("div", {},
        el("h3", {}, level.name),
        el("div", { class: "ws-pills", style: { marginTop: "6px" } },
          el("span", { class: `ws-pill ${level.difficulty}` }, diff.label),
          level.playtested
            ? el("span", { class: "ws-pill tested" }, `Playtested · ${plural(level.bestMoves, "move")}`)
            : el("span", { class: "ws-pill pending" }, "Needs playtest")
        )
      ),
      el("p", { class: "ws-level-meta" }, `${width} × ${height} grid · ${plural(tiles.crates, "crate")} · ${plural(tiles.goals, "goal")} · Updated ${core.formatDate(level.updatedAt)}`),
      share.ok ? null : el("p", { class: "ws-card-note" }, share.reason),
      el("div", { class: "ws-card-actions" },
        el("button", { type: "button", class: "ws-btn primary tiny ws-level-play", dataset: { level: level.id }, onclick: () => { const item = levels.find(entry => entry.id === level.id); if (item) startPlay({ mode: "collection", level: item, levelId: item.id, returnTo: "home" }); } }, "Play"),
        el("button", { type: "button", class: "ws-btn ghost tiny ws-level-edit", dataset: { level: level.id }, onclick: () => { const item = levels.find(entry => entry.id === level.id); if (item) editLevel(item); } }, "Edit"),
        el("button", { type: "button", class: "ws-btn ghost tiny ws-level-share", dataset: { level: level.id }, disabled: !share.ok, title: share.ok ? "Share a link to this level." : share.reason, onclick: () => { const item = levels.find(entry => entry.id === level.id); if (item) openShareDialog(item); } }, "Share"),
        el("button", { type: "button", class: "ws-btn ghost tiny ws-level-duplicate", dataset: { level: level.id }, onclick: () => duplicateLevelById(level.id) }, "Duplicate"),
        el("button", { type: "button", class: "ws-btn ghost tiny ws-level-export", dataset: { level: level.id }, onclick: () => { const item = levels.find(entry => entry.id === level.id); if (item) openExportDialog(item); } }, "Export"),
        el("button", { type: "button", class: "ws-btn danger tiny ws-level-delete", dataset: { level: level.id }, onclick: () => deleteLevelById(level.id) }, "Delete")
      )
    );
  }
  function exampleCard(example) {
    const tiles = core.countTiles(example.rows);
    const diff = core.difficultyOf(example.difficulty);
    const level = { game: core.GAME_ID, id: example.id, name: example.name, difficulty: example.difficulty, rows: example.rows.slice() };
    return el("article", { class: "ws-example-card", dataset: { example: example.id } },
      el("h3", {}, example.name),
      el("div", { class: "ws-pills" },
        el("span", { class: `ws-pill ${example.difficulty}` }, diff.label),
        el("span", { class: "ws-pill" }, `${example.rows[0].length} × ${example.rows.length} · ${plural(tiles.crates, "crate")}`)
      ),
      el("p", { class: "ws-example-tip" }, example.tip),
      el("div", { class: "ws-card-actions" },
        el("button", { type: "button", class: "ws-btn primary tiny ws-example-play", dataset: { example: example.id }, onclick: () => startPlay({ mode: "example", level, returnTo: "home" }) }, "Play"),
        el("button", { type: "button", class: "ws-btn ghost tiny ws-example-remix", dataset: { example: example.id }, onclick: () => remixRows(level) }, "Remix in editor")
      )
    );
  }
  function renderHome() {
    cleanupPlay();
    closeActiveDialog();
    currentSolved = null;
    incoming = null;
    tut = null;
    session = null;
    painting = false;
    setScreen("home");
    const host = $("ws-screen-home");
    if (!host) return;
    host.replaceChildren();

    host.append(el("section", { class: "ws-hero" },
      el("div", { class: "ws-hero-copy" },
        el("p", { class: "ws-kicker" }, "TURBOGAMES WORKSHOP · LEVEL CREATOR"),
        el("h1", { class: "ws-title" }, "Build your own ", el("span", { class: "ws-title-accent" }, "puzzle floors")),
        el("p", { class: "ws-lead" }, "Design Sokoban Warehouse levels on a grid. Playtest them, share them with a link, and keep your work in this browser. No account or server is needed."),
        el("div", { class: "ws-tags" },
          el("span", { class: "ws-tag" }, "Drag and drop or tap to build"),
          el("span", { class: "ws-tag" }, "Playtest before you share"),
          el("span", { class: "ws-tag" }, "Import and export files"),
          el("span", { class: "ws-tag" }, "5 example levels")
        ),
        el("div", { class: "ws-hero-cta" },
          el("button", { type: "button", class: "ws-btn primary big", id: "workshop-new-btn", onclick: newLevel }, "New level"),
          el("button", { type: "button", class: "ws-btn secondary big", id: "workshop-tutorial-btn", onclick: () => openTutorial(0) }, prefs.tutorialDone ? "Replay tutorial" : "Start tutorial"),
          el("button", { type: "button", class: "ws-btn ghost big", id: "workshop-import-hero-btn", onclick: openImportDialog }, "Import")
        )
      ),
      el("div", { class: "ws-hero-art", "aria-hidden": "true", html: HERO_ART })
    ));

    host.append(el("section", { class: "ws-card", id: "workshop-collection", "aria-label": "Your collection" },
      el("div", { class: "ws-card-head" },
        el("div", {},
          el("p", { class: "ws-kicker" }, "YOUR COLLECTION"),
          el("h2", {}, "Created levels"),
          el("p", { class: "ws-small" }, "Saved in this browser only. A level unlocks sharing after a successful playtest.")
        ),
        el("button", { type: "button", class: "ws-btn primary small", id: "workshop-new-btn-2", onclick: newLevel }, "New level")
      ),
      levels.length
        ? el("div", { class: "ws-level-grid", id: "workshop-level-grid" }, levels.map(levelCard))
        : el("p", { class: "ws-empty", id: "workshop-collection-empty" }, "No levels yet. Select New level to build your first Sokoban Warehouse floor, or remix an example below.")
    ));

    const draftRows = drafts.map(draft => {
      const width = draft.rows[0].length, height = draft.rows.length;
      const check = core.validateEditor({ name: draft.name, rows: draft.rows });
      return el("article", { class: "ws-draft-row", dataset: { draft: draft.id } },
        el("div", { class: "ws-draft-copy" },
          el("strong", {}, draft.name || "Untitled draft"),
          el("span", {}, `Updated ${core.formatDate(draft.updatedAt)} · ${width} × ${height}${draft.editingId ? " · working on a saved level" : ""}${check.ok ? "" : " · needs work"}`)
        ),
        el("div", { class: "ws-card-actions" },
          el("button", { type: "button", class: "ws-btn primary tiny ws-draft-continue", dataset: { draft: draft.id }, onclick: () => continueDraft(draft.id) }, "Continue"),
          el("button", { type: "button", class: "ws-btn danger tiny ws-draft-delete", dataset: { draft: draft.id }, onclick: () => deleteDraft(draft.id) }, "Delete")
        )
      );
    });
    host.append(el("section", { class: "ws-card", id: "workshop-drafts", "aria-label": "Saved drafts" },
      el("div", { class: "ws-card-head" },
        el("div", {},
          el("p", { class: "ws-kicker" }, "SAVED DRAFTS"),
          el("h2", {}, "Drafts in progress"),
          el("p", { class: "ws-small" }, "Drafts save automatically while you edit. Continue a draft to keep building.")
        )
      ),
      draftRows.length
        ? el("div", { class: "ws-draft-list", id: "workshop-draft-list" }, draftRows)
        : el("p", { class: "ws-empty", id: "workshop-drafts-empty" }, "No saved drafts. Start a new level and your work will appear here as a draft.")
    ));

    host.append(el("section", { class: "ws-card", id: "workshop-examples", "aria-label": "Example levels" },
      el("div", { class: "ws-card-head" },
        el("div", {},
          el("p", { class: "ws-kicker" }, "EXAMPLE LEVELS"),
          el("h2", {}, "Original floors to try"),
          el("p", { class: "ws-small" }, "Play an example, or remix it in the editor to make it your own.")
        )
      ),
      el("div", { class: "ws-example-grid" }, core.EXAMPLES.map(exampleCard))
    ));

    host.append(el("section", { class: "ws-card", "aria-label": "How Workshop stores your work" },
      el("p", { class: "ws-kicker" }, "GOOD TO KNOW"),
      el("h2", { style: { margin: "4px 0 8px", fontSize: "20px" } }, "Your levels stay separate from built-in progress"),
      el("p", { class: "ws-small" }, "Workshop levels, drafts and the collection are stored in this browser under their own keys. The built-in Sokoban Warehouse floors and records are not changed. Shared links hold only the level name, difficulty and grid. Imported files are checked as data and never run as code."),
      el("div", { class: "ws-actions-row", style: { marginTop: "12px" } },
        el("a", { class: "ws-btn ghost small", href: "index.html?play=library-source/html5-games/tgo-sokoban.html" }, "Play built-in Sokoban Warehouse"),
        el("a", { class: "ws-btn ghost small", href: "index.html" }, "Back to TurboGames library")
      )
    ));
  }

  /* ---------- Level actions ---------- */
  function newLevel() {
    startEditorSession({ rows: core.blankTemplate(9, 7), name: "Untitled Level", difficulty: "easy" });
  }
  function remixRows(level) {
    const base = core.cleanText((level.name || "Level").replace(/\s+Remix$/i, "") + " Remix", core.NAME_MAX);
    startEditorSession({ rows: level.rows.map(row => row.slice()), name: base, difficulty: level.difficulty || "easy", saveDraftNow: true });
    showToast("Example copied to a new draft.");
  }
  function editLevel(level) {
    startEditorSession({
      rows: level.rows.map(row => row.slice()), name: level.name, difficulty: level.difficulty,
      editingId: level.id, playtested: level.playtested, bestMoves: level.bestMoves
    });
  }
  function editLevelById(id) {
    const level = levels.find(entry => entry.id === id);
    if (level) editLevel(level);
    else renderHome();
  }
  function continueDraft(id) {
    const draft = drafts.find(entry => entry.id === id);
    if (!draft) { showToast("That draft was not found."); renderHome(); return; }
    startEditorSession({
      id: draft.id, rows: draft.rows.map(row => row.slice()), name: draft.name, difficulty: draft.difficulty,
      editingId: draft.editingId, playtested: draft.playtested, bestMoves: draft.bestMoves,
      createdAt: draft.createdAt
    });
  }
  async function deleteDraft(id) {
    const draft = drafts.find(entry => entry.id === id);
    if (!draft) return;
    const ok = await confirmDialog({
      title: "Delete this draft?", text: `Delete the draft "${draft.name || "Untitled draft"}"? This cannot be undone.`,
      confirmLabel: "Delete draft", danger: true
    });
    if (!ok) return;
    drafts = drafts.filter(entry => entry.id !== id);
    persistDrafts();
    showToast("Draft deleted.");
    renderHome();
  }
  async function deleteLevelById(id) {
    const level = levels.find(entry => entry.id === id);
    if (!level) return;
    const ok = await confirmDialog({
      title: "Delete this level?", text: `Delete "${level.name}" from your collection? Shared links that already exist are not affected.`,
      confirmLabel: "Delete level", danger: true
    });
    if (!ok) return;
    levels = levels.filter(entry => entry.id !== id);
    persistLevels();
    showToast("Level deleted.");
    renderHome();
  }
  function duplicateLevelById(id) {
    const level = levels.find(entry => entry.id === id);
    if (!level) return;
    const copy = core.duplicateLevel(level);
    if (!copy) { showToast("This level could not be duplicated."); return; }
    if (levels.length >= core.LEVEL_LIMIT) { showToast("Your collection is full. Delete a level first."); return; }
    levels = core.normalizeLevels([copy, ...levels]);
    persistLevels();
    showToast("Level duplicated. Playtest the copy before you share it.");
    renderHome();
  }

  /* ---------- Editor ---------- */
  function startEditorSession(options) {
    const opts = options || {};
    // Keep any unfinished draft before another session replaces it.
    if (screen === "editor" && session) flushDraft();
    clearTimeout(draftTimer);
    cleanupPlay();
    closeActiveDialog();
    clearHash();
    const now = Date.now();
    session = {
      id: opts.id || core.makeId("w"),
      editingId: opts.editingId || "",
      game: core.GAME_ID,
      name: opts.name || "",
      difficulty: opts.difficulty || "easy",
      rows: opts.rows.map(row => row.slice()),
      playtested: opts.playtested === true && Number(opts.bestMoves) >= 1,
      bestMoves: opts.playtested === true && Number(opts.bestMoves) >= 1 ? Math.floor(Number(opts.bestMoves)) : 0,
      tool: "wall",
      undoStack: [],
      redoStack: [],
      dirty: false,
      createdAt: Number(opts.createdAt) || now,
      updatedAt: now
    };
    if (opts.saveDraftNow) saveDraft(false);
    setScreen("editor");
    renderEditor();
  }
  function scheduleDraftSave() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      if (session && (screen === "editor" || screen === "play")) saveDraft(false);
    }, 350);
  }
  function saveDraft(showToastMessage) {
    if (!session) return;
    const now = Date.now();
    session.updatedAt = now;
    const record = {
      v: core.SCHEMA,
      id: session.id,
      editingId: session.editingId || "",
      game: core.GAME_ID,
      name: core.cleanText(session.name, core.NAME_MAX),
      difficulty: session.difficulty,
      rows: session.rows.slice(),
      playtested: session.playtested === true && session.bestMoves >= 1,
      bestMoves: session.bestMoves >= 1 ? session.bestMoves : 0,
      createdAt: session.createdAt,
      updatedAt: now
    };
    const index = drafts.findIndex(entry => entry.id === record.id);
    if (index >= 0) drafts[index] = record; else drafts.unshift(record);
    drafts = core.normalizeDrafts(drafts);
    persistDrafts();
    session.dirty = false;
    if (showToastMessage) showToast("Draft saved.");
  }
  function flushDraft() {
    clearTimeout(draftTimer);
    if (session && session.dirty) saveDraft(false);
  }
  function onGridEdited() {
    session.updatedAt = Date.now();
    session.dirty = true;
    scheduleDraftSave();
    updateGrid();
    refreshEditorStatus();
  }
  function updateGrid() {
    const grid = $("workshop-grid");
    if (!grid || !session) return;
    const rows = session.rows;
    grid.style.setProperty("--ws-cols", String(rows[0].length));
    const fragment = document.createDocumentFragment();
    for (let y = 0; y < rows.length; y += 1) {
      for (let x = 0; x < rows[y].length; x += 1) {
        const ch = rows[y][x];
        const cell = el("button", {
          type: "button", class: `ws-cell ${tileClasses(ch)}`, dataset: { x: String(x), y: String(y) },
          role: "gridcell", "aria-label": `${tileLabel(ch)} at row ${y + 1}, column ${x + 1}`
        });
        appendTileParts(cell, ch);
        fragment.append(cell);
      }
    }
    grid.replaceChildren(fragment);
    const colsInput = $("workshop-cols-input"), rowsInput = $("workshop-rows-input");
    if (colsInput) colsInput.value = String(rows[0].length);
    if (rowsInput) rowsInput.value = String(rows.length);
  }
  function refreshPalette() {
    if (!session) return;
    for (const button of document.querySelectorAll("#ws-screen-editor .ws-tool")) {
      button.setAttribute("aria-pressed", String(button.dataset.tool === session.tool));
    }
    for (const chip of document.querySelectorAll("#ws-screen-editor .ws-diff-chip")) {
      chip.setAttribute("aria-pressed", String(chip.dataset.diff === session.difficulty));
    }
    const hint = $("workshop-tool-hint");
    if (hint) {
      const tool = core.toolOf(session.tool);
      hint.textContent = `${tool.label}: ${tool.hint} Tap a tool, then tap the grid. Or drag a tool onto a cell.`;
    }
  }
  function refreshEditorStatus() {
    if (!session) return;
    const check = core.validateEditor({ name: session.name, rows: session.rows });
    const shareCheck = core.canShare({
      game: core.GAME_ID, name: check.name || session.name, difficulty: session.difficulty,
      rows: session.rows, playtested: session.playtested, bestMoves: session.bestMoves
    });
    const issuesHost = $("workshop-issues");
    if (issuesHost) {
      if (check.ok) {
        issuesHost.replaceChildren(el("p", { class: `ws-validation-ok${session.playtested ? "" : " is-locked"}` },
          session.playtested
            ? `Level is valid. Playtest passed in ${plural(session.bestMoves, "move")}: sharing is unlocked.`
            : "Level is valid. Playtest and solve it to unlock sharing."));
      } else {
        issuesHost.replaceChildren(el("ul", { class: "ws-validation" },
          check.issues.map(issue => el("li", { class: "ws-issue" }, issue.message))));
      }
    }
    const status = $("workshop-playtest-status");
    if (status) {
      status.textContent = session.playtested ? `Playtested · ${plural(session.bestMoves, "move")}` : "Not playtested yet";
      status.classList.toggle("is-tested", session.playtested);
      status.classList.toggle("is-pending", !session.playtested);
    }
    const setButton = (id, disabled, title) => {
      const node = $(id);
      if (!node) return;
      node.disabled = disabled;
      if (title) node.title = title; else node.removeAttribute("title");
    };
    setButton("workshop-playtest-btn", !check.ok, check.ok ? "Playtest this floor in Sokoban Warehouse." : "Fix the validation issues to playtest.");
    setButton("workshop-save-btn", !check.ok, check.ok ? "Save this level to your collection." : "Fix the validation issues to save.");
    setButton("workshop-share-btn", !shareCheck.ok, shareCheck.ok ? "Share a link to this level." : shareCheck.reason);
    setButton("workshop-export-btn", !check.ok, check.ok ? "Export this level as a file." : "Fix the validation issues to export.");
    setButton("workshop-undo-btn", !session.undoStack.length);
    setButton("workshop-redo-btn", !session.redoStack.length);
    const saveLabel = $("workshop-save-btn");
    if (saveLabel) saveLabel.textContent = session.editingId ? "Save changes" : "Save to collection";
    const colsInput = $("workshop-cols-input"), rowsInput = $("workshop-rows-input");
    if (colsInput) colsInput.value = String(session.rows[0].length);
    if (rowsInput) rowsInput.value = String(session.rows.length);
  }
  function selectTool(toolId) {
    if (!session || !core.TOOLS.some(tool => tool.id === toolId)) return;
    session.tool = toolId;
    refreshPalette();
  }
  function applyToolAt(x, y) {
    if (!session || screen !== "editor") return;
    const next = core.applyToolToRows(session.rows, x, y, session.tool);
    if (!next) return;
    session.undoStack.push(session.rows.slice());
    if (session.undoStack.length > 100) session.undoStack.shift();
    session.redoStack = [];
    session.rows = next;
    session.playtested = false;
    session.bestMoves = 0;
    onGridEdited();
  }
  function onGridPointerDown(event) {
    if (!session || screen !== "editor") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const cell = event.target && event.target.closest ? event.target.closest(".ws-cell") : null;
    if (!cell) return;
    const grid = cell.closest(".ws-grid");
    if (!grid || grid.id !== "workshop-grid") return;
    event.preventDefault();
    painting = true;
    activePointerId = event.pointerId;
    lastPaintKey = cell.dataset.x + "," + cell.dataset.y;
    applyToolAt(Number(cell.dataset.x), Number(cell.dataset.y));
  }
  function cellAtPoint(clientX, clientY) {
    const node = document.elementFromPoint(clientX, clientY);
    const cell = node && node.closest ? node.closest(".ws-cell") : null;
    if (!cell) return null;
    const grid = cell.closest(".ws-grid");
    if (!grid || grid.id !== "workshop-grid") return null;
    return cell;
  }
  function onPointerMove(event) {
    if (!painting || screen !== "editor" || !session) return;
    if (activePointerId !== null && event.pointerId !== activePointerId) return;
    const cell = cellAtPoint(event.clientX, event.clientY);
    if (!cell) return;
    const key = cell.dataset.x + "," + cell.dataset.y;
    if (key === lastPaintKey) return;
    lastPaintKey = key;
    applyToolAt(Number(cell.dataset.x), Number(cell.dataset.y));
  }
  function endPainting() {
    painting = false;
    activePointerId = null;
    lastPaintKey = "";
  }
  function onGridDrop(event) {
    if (!session || screen !== "editor") return;
    const cell = event.target && event.target.closest ? event.target.closest(".ws-cell") : null;
    if (!cell) return;
    const grid = cell.closest(".ws-grid");
    if (!grid || grid.id !== "workshop-grid") return;
    event.preventDefault();
    let toolId = "";
    try { toolId = event.dataTransfer.getData("text/plain") || ""; } catch { /* No drag data. */ }
    if (!core.TOOLS.some(tool => tool.id === toolId)) return;
    selectTool(toolId);
    applyToolAt(Number(cell.dataset.x), Number(cell.dataset.y));
  }
  function undoEditor() {
    if (!session || !session.undoStack.length) return;
    session.redoStack.push(session.rows.slice());
    session.rows = session.undoStack.pop();
    session.playtested = false;
    session.bestMoves = 0;
    onGridEdited();
  }
  function redoEditor() {
    if (!session || !session.redoStack.length) return;
    session.undoStack.push(session.rows.slice());
    session.rows = session.redoStack.pop();
    session.playtested = false;
    session.bestMoves = 0;
    onGridEdited();
  }
  function resizeEditor(colsRaw, rowsRaw) {
    if (!session) return;
    const width = core.clampInt(colsRaw, core.LIMITS.colsMin, core.LIMITS.colsMax);
    const height = core.clampInt(rowsRaw, core.LIMITS.rowsMin, core.LIMITS.rowsMax);
    if (width === session.rows[0].length && height === session.rows.length) {
      refreshEditorStatus();
      return;
    }
    session.undoStack.push(session.rows.slice());
    if (session.undoStack.length > 100) session.undoStack.shift();
    session.redoStack = [];
    session.rows = core.resizeRows(session.rows, width, height);
    session.playtested = false;
    session.bestMoves = 0;
    onGridEdited();
  }
  async function clearEditor() {
    if (!session) return;
    const ok = await confirmDialog({
      title: "Clear the grid?",
      text: "This removes all walls, floors, crates, goals and the player from this level. Undo can bring the old grid back.",
      confirmLabel: "Clear grid", danger: true
    });
    if (!ok || !session || screen !== "editor") return;
    session.undoStack.push(session.rows.slice());
    session.redoStack = [];
    session.rows = core.clearRows(session.rows);
    session.playtested = false;
    session.bestMoves = 0;
    onGridEdited();
    showToast("Grid cleared.");
  }
  function saveToCollection() {
    if (!session) return;
    const check = core.validateEditor({ name: session.name, rows: session.rows });
    if (!check.ok) { showToast(check.issues[0].message); return; }
    const now = Date.now();
    const existingIndex = session.editingId ? levels.findIndex(entry => entry.id === session.editingId) : -1;
    if (!session.editingId && levels.length >= core.LEVEL_LIMIT) {
      showToast("Your collection is full. Delete a level first.");
      return;
    }
    const base = existingIndex >= 0 ? levels[existingIndex] : null;
    const result = core.validateLevel({
      v: core.SCHEMA, id: session.editingId || core.makeId("w"), game: core.GAME_ID,
      name: session.name, difficulty: session.difficulty, rows: session.rows,
      playtested: session.playtested, bestMoves: session.bestMoves,
      createdAt: base ? base.createdAt : session.createdAt, updatedAt: now
    });
    if (!result.ok) { showToast(result.issues[0] ? result.issues[0].message : "This level is not valid."); return; }
    const saved = result.level;
    if (existingIndex >= 0) levels[existingIndex] = saved; else levels.unshift(saved);
    levels = core.normalizeLevels(levels);
    persistLevels();
    clearTimeout(draftTimer);
    const wasEditing = !!session.editingId;
    drafts = drafts.filter(entry => entry.id !== session.id);
    persistDrafts();
    session.editingId = saved.id;
    session.name = saved.name;
    session.updatedAt = now;
    session.dirty = false;
    showToast(wasEditing ? "Changes saved to your collection." : "Saved to your collection.");
    const nameInput = $("workshop-name-input");
    if (nameInput) nameInput.value = session.name;
    refreshEditorStatus();
  }
  function startPlaytest() {
    if (!session) return;
    const check = core.validateEditor({ name: session.name, rows: session.rows });
    if (!check.ok) { showToast(check.issues[0].message); return; }
    session.name = check.name;
    if (session.dirty) saveDraft(false);
    clearTimeout(draftTimer);
    startPlay({
      mode: "editor",
      level: { game: core.GAME_ID, name: check.name, difficulty: session.difficulty, rows: check.rows.slice() },
      returnTo: "editor"
    });
  }
  function returnToEditor() {
    if (!session) { renderHome(); return; }
    cleanupPlay();
    currentSolved = null;
    setScreen("editor");
    renderEditor();
    showToast("Back in the editor.");
  }
  function renderEditor() {
    if (!session) { renderHome(); return; }
    cleanupPlay();
    setScreen("editor");
    const host = $("ws-screen-editor");
    if (!host) return;
    host.replaceChildren();

    const nameInput = el("input", {
      id: "workshop-name-input", class: "ws-input", type: "text", maxlength: core.NAME_MAX,
      value: session.name, placeholder: "Name your level", autocomplete: "off", spellcheck: "false",
      "aria-label": "Level name"
    });
    nameInput.addEventListener("input", () => {
      if (!session) return;
      session.name = nameInput.value;
      session.updatedAt = Date.now();
      session.dirty = true;
      scheduleDraftSave();
      refreshEditorStatus();
    });
    nameInput.addEventListener("blur", () => {
      if (!session) return;
      const clean = core.cleanText(session.name, core.NAME_MAX);
      if (clean !== nameInput.value) nameInput.value = clean;
      session.name = clean;
      refreshEditorStatus();
    });

    const diffRow = el("div", { class: "ws-diff-row", role: "group", "aria-label": "Difficulty" });
    for (const diff of core.DIFFICULTIES) {
      diffRow.append(el("button", {
        type: "button", class: "ws-diff-chip", dataset: { diff: diff.id },
        "aria-pressed": String(session.difficulty === diff.id), title: diff.note,
        onclick: () => {
          if (!session) return;
          session.difficulty = diff.id;
          session.updatedAt = Date.now();
          session.dirty = true;
          scheduleDraftSave();
          refreshPalette();
          refreshEditorStatus();
        }
      }, diff.label));
    }

    const grid = el("div", { id: "workshop-grid", class: "ws-grid", role: "grid", "aria-label": "Level grid. Tap or drag to place tiles." });
    grid.addEventListener("pointerdown", onGridPointerDown);
    grid.addEventListener("dragover", event => {
      if (!session || screen !== "editor" || painting) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    });
    grid.addEventListener("drop", onGridDrop);

    const colsInput = el("input", { id: "workshop-cols-input", type: "number", min: core.LIMITS.colsMin, max: core.LIMITS.colsMax, value: String(session.rows[0].length), "aria-label": "Columns" });
    const rowsInput = el("input", { id: "workshop-rows-input", type: "number", min: core.LIMITS.rowsMin, max: core.LIMITS.rowsMax, value: String(session.rows.length), "aria-label": "Rows" });
    const onResize = () => resizeEditor(colsInput.value, rowsInput.value);
    colsInput.addEventListener("change", onResize);
    rowsInput.addEventListener("change", onResize);

    const boardCard = el("div", { class: "ws-board-card" },
      el("div", { class: "ws-name-row" },
        nameInput,
        diffRow
      ),
      grid,
      el("div", { class: "ws-board-foot" },
        el("div", { class: "ws-size-fields" },
          el("label", { class: "ws-size-field", for: "workshop-cols-input" }, "Columns", colsInput),
          el("label", { class: "ws-size-field", for: "workshop-rows-input" }, "Rows", rowsInput)
        ),
        el("span", { class: "ws-status-pill", id: "workshop-playtest-status" }, "Not playtested yet")
      )
    );

    const toolGrid = el("div", { class: "ws-tool-grid", role: "group", "aria-label": "Tile tools" });
    for (const tool of core.TOOLS) {
      const button = el("button", {
        type: "button", class: "ws-tool", draggable: true, dataset: { tool: tool.id },
        "aria-pressed": String(session.tool === tool.id),
        title: `${tool.label}: ${tool.hint} Tap to select, or drag onto the grid.`
      }, toolPreview(tool.id), el("span", { class: "ws-tool-name" }, tool.label));
      button.addEventListener("click", () => selectTool(tool.id));
      button.addEventListener("dragstart", event => {
        selectTool(tool.id);
        try {
          event.dataTransfer.setData("text/plain", tool.id);
          event.dataTransfer.effectAllowed = "copy";
        } catch { /* Drag data is optional. */ }
      });
      toolGrid.append(button);
    }

    const side = el("aside", { class: "ws-side", "aria-label": "Editor tools and status" },
      el("section", { class: "ws-panel" },
        el("p", { class: "ws-panel-kicker" }, "TILE TOOLS"),
        el("h2", {}, "Build the floor"),
        toolGrid,
        el("p", { class: "ws-hint", id: "workshop-tool-hint" }, "")
      ),
      el("section", { class: "ws-panel" },
        el("p", { class: "ws-panel-kicker" }, "ACTIONS"),
        el("h2", {}, "Test, save and share"),
        el("div", { class: "ws-action-grid" },
          el("button", { type: "button", class: "ws-btn primary", id: "workshop-playtest-btn", onclick: startPlaytest }, "Playtest"),
          el("button", { type: "button", class: "ws-btn secondary", id: "workshop-save-btn", onclick: saveToCollection }, "Save to collection"),
          el("button", { type: "button", class: "ws-btn ghost", id: "workshop-undo-btn", onclick: undoEditor }, "Undo"),
          el("button", { type: "button", class: "ws-btn ghost", id: "workshop-redo-btn", onclick: redoEditor }, "Redo"),
          el("button", { type: "button", class: "ws-btn ghost", id: "workshop-share-btn", onclick: shareEditorLevel }, "Share"),
          el("button", { type: "button", class: "ws-btn ghost", id: "workshop-export-btn", onclick: exportEditorLevel }, "Export"),
          el("button", { type: "button", class: "ws-btn ghost", id: "workshop-save-draft-btn", onclick: () => { if (session) { session.dirty = true; saveDraft(true); } } }, "Save draft"),
          el("button", { type: "button", class: "ws-btn danger", id: "workshop-clear-btn", onclick: clearEditor }, "Clear grid")
        ),
        el("p", { class: "ws-hint" }, "Undo and redo cover grid changes. Shortcuts: Ctrl+Z and Ctrl+Shift+Z.")
      ),
      el("section", { class: "ws-panel" },
        el("p", { class: "ws-panel-kicker" }, "VALIDATION"),
        el("h2", {}, "Level check"),
        el("div", { id: "workshop-issues", "aria-live": "polite" })
      )
    );

    host.append(el("div", { class: "ws-editor" },
      el("div", { class: "ws-editor-head" },
        el("div", {},
          el("p", { class: "ws-kicker" }, "SOKOBAN WAREHOUSE · LEVEL EDITOR"),
          el("h1", { class: "ws-title small" }, session.editingId ? "Edit your level" : "New level")
        ),
        el("button", { type: "button", class: "ws-btn ghost small", id: "workshop-editor-back-btn", onclick: goHome }, "← Workshop home")
      ),
      el("div", { class: "ws-editor-layout" }, boardCard, side)
    ));

    updateGrid();
    refreshPalette();
    refreshEditorStatus();
  }
  function editorLevelForShare() {
    if (!session) return null;
    const check = core.validateEditor({ name: session.name, rows: session.rows });
    if (!check.ok) { showToast(check.issues[0].message); return null; }
    return {
      game: core.GAME_ID, name: check.name, difficulty: session.difficulty, rows: check.rows.slice(),
      playtested: session.playtested, bestMoves: session.bestMoves
    };
  }
  function shareEditorLevel() {
    const level = editorLevelForShare();
    if (!level) return;
    openShareDialog(level);
  }
  function exportEditorLevel() {
    const level = editorLevelForShare();
    if (!level) return;
    openExportDialog(level);
  }

  /* ---------- Share, export and import dialogs ---------- */
  function openShareDialog(level) {
    const check = core.canShare(level);
    if (!check.ok) { showToast(check.reason); return; }
    const clean = check.level;
    const url = core.levelUrl(location.href, core.encodeLevel(clean));
    const feedback = el("p", { class: "ws-dialog-feedback", id: "workshop-copy-feedback", role: "status" }, "");
    const linkInput = el("input", {
      type: "url", readonly: true, class: "ws-link-input", id: "workshop-share-link", value: url,
      "aria-label": "Level share link", spellcheck: "false", autocomplete: "off"
    });
    linkInput.addEventListener("click", () => linkInput.select());
    const buttons = [
      {
        label: "Copy link", class: "primary", id: "workshop-copy-link",
        onClick: async (close, closeFn) => {
          const ok = await copyText(url);
          feedback.textContent = ok ? "Link copied." : "Copying is not available. Long-press the link and copy it.";
          feedback.classList.toggle("is-good", ok);
          const node = $("workshop-copy-link");
          if (node) node.textContent = ok ? "Copied" : "Copy link";
        }
      }
    ];
    if (typeof navigator.share === "function") {
      buttons.push({
        label: "Share", class: "secondary", id: "workshop-share-native",
        onClick: async () => {
          try {
            await navigator.share({ title: "TurboGames Workshop level", text: core.shareText(clean), url });
            feedback.textContent = "Shared.";
            feedback.classList.add("is-good");
          } catch (error) {
            if (error && error.name === "AbortError") return;
            const ok = await copyText(url);
            feedback.textContent = ok ? "Link copied." : "Copying is not available. Long-press the link and copy it.";
          }
        }
      });
    }
    buttons.push({ label: "Close", class: "ghost", id: "workshop-share-close", onClick: close => close() });
    openDialog({
      title: "Share this level",
      text: `Send this link to a friend. They get "${clean.name}" (${core.difficultyOf(clean.difficulty).label}) and can play it right away. The link holds only the level name, difficulty and grid.`,
      content: el("div", {},
        el("div", { class: "ws-link-row" }, linkInput),
        el("p", { class: "ws-small" }, `Playtested by you in ${plural(clean.bestMoves, "move")}. The link has no drafts, profile or save data.`),
        feedback
      ),
      buttons
    });
  }
  function openExportDialog(level) {
    const check = core.validateLevel(level);
    if (!check.ok) { showToast(check.issues[0] ? check.issues[0].message : "This level is not valid."); return; }
    const clean = check.level;
    const text = core.exportLevelText(clean);
    const feedback = el("p", { class: "ws-dialog-feedback", id: "workshop-export-feedback", role: "status" }, "");
    const area = el("textarea", { id: "workshop-export-text", class: "ws-textarea", rows: 8, readonly: true, spellcheck: "false", "aria-label": "Exported level data" });
    area.value = text;
    area.addEventListener("focus", () => area.select());
    openDialog({
      title: "Export level",
      text: `Save "${clean.name}" as a file or copy the JSON. The file holds level data only. Importing it later needs a new playtest before sharing.`,
      focus: "#workshop-export-text",
      content: el("div", { class: "ws-import-body" }, area, feedback),
      buttons: [
        {
          label: "Download file", class: "secondary", id: "workshop-export-download",
          onClick: () => {
            const ok = downloadText(slugify(clean.name) + ".turbogames-workshop.json", text);
            feedback.textContent = ok ? "Download started." : "The download could not start. Copy the JSON instead.";
            feedback.classList.toggle("is-good", ok);
          }
        },
        {
          label: "Copy JSON", class: "primary", id: "workshop-export-copy",
          onClick: async () => {
            const ok = await copyText(text);
            feedback.textContent = ok ? "Level JSON copied." : "Copying is not available. Select the text and copy it.";
            feedback.classList.toggle("is-good", ok);
          }
        },
        { label: "Close", class: "ghost", id: "workshop-export-close", onClick: close => close() }
      ]
    });
  }
  function openImportDialog() {
    const feedback = el("p", { class: "ws-dialog-feedback", id: "workshop-import-feedback", role: "status" }, "");
    const area = el("textarea", {
      id: "workshop-import-text", class: "ws-textarea", rows: 6, spellcheck: "false", autocomplete: "off",
      placeholder: "Paste exported level JSON or a Workshop share link here",
      "aria-label": "Level data to import"
    });
    const setFeedback = (message, kind) => {
      feedback.textContent = message;
      feedback.classList.toggle("is-good", kind === "good");
      feedback.classList.toggle("is-bad", kind === "bad");
    };
    area.addEventListener("input", () => { if (feedback.textContent) setFeedback("", ""); });
    const file = el("input", { type: "file", id: "workshop-import-file", class: "ws-file", accept: ".json,.txt,application/json,text/plain" });
    file.addEventListener("change", async () => {
      const chosen = file.files && file.files[0];
      if (!chosen) return;
      if (chosen.size > 60000) { setFeedback("That file is too large for a Workshop level.", "bad"); return; }
      try {
        area.value = await chosen.text();
        setFeedback("File loaded. Select Import level to check it.", "good");
      } catch {
        setFeedback("The file could not be read.", "bad");
      }
    });
    openDialog({
      title: "Import a level",
      text: "Paste level data from an export file or a Workshop share link. Imported data is checked as plain text and never run as code. Imported levels need a playtest before you share them.",
      focus: "#workshop-import-text",
      content: el("div", { class: "ws-import-body" },
        area,
        el("label", { class: "ws-file-label", for: "workshop-import-file" }, "Or choose a level file (.json or .txt)"),
        file,
        feedback
      ),
      buttons: [
        { label: "Cancel", class: "ghost", id: "workshop-import-cancel", onClick: close => close() },
        {
          label: "Import level", class: "primary", id: "workshop-import-confirm",
          onClick: close => {
            const result = core.importLevelText(area.value);
            if (!result.ok) {
              setFeedback(result.reason, "bad");
              return;
            }
            close();
            startEditorSession({
              rows: result.level.rows.map(row => row.slice()), name: result.level.name,
              difficulty: result.level.difficulty, playtested: false, bestMoves: 0, saveDraftNow: true
            });
            showToast("Level imported. Playtest it before you share it.");
          }
        }
      ]
    });
  }

  /* ---------- Playtest and shared play ---------- */
  function cleanupPlay() {
    if (activePlay) {
      clearTimeout(activePlay.timeout);
      if (activePlay.iframe) activePlay.iframe.remove();
      activePlay = null;
    }
  }
  function startPlay(options) {
    cleanupPlay();
    closeActiveDialog();
    const opts = options || {};
    const source = opts.level || {};
    const level = {
      game: core.GAME_ID, name: core.cleanText(source.name, core.NAME_MAX) || "Workshop level",
      difficulty: source.difficulty || "easy", rows: (source.rows || []).map(row => String(row))
    };
    if (!core.normalizeRows(level.rows)) { showToast("This level could not be opened."); return; }
    activePlay = {
      token: core.makeId("play"), mode: opts.mode || "example", level, levelId: opts.levelId || "",
      returnTo: opts.returnTo || "home", solved: false, ready: false, iframe: null, timeout: 0
    };
    setScreen("play");
    renderPlay();
  }
  function renderPlay() {
    const play = activePlay;
    if (!play) return;
    const host = $("ws-screen-play");
    if (!host) return;
    host.replaceChildren();
    const diff = core.difficultyOf(play.level.difficulty);
    const tiles = core.countTiles(play.level.rows);
    const modeLabel = play.mode === "editor" ? "Playtest" : play.mode === "shared" ? "Shared level" : play.mode === "example" ? "Example level" : (play.level.playtested ? "Practice" : "Playtest");
    const backLabel = play.returnTo === "editor" ? "Back to editor" : "Back to Workshop";
    let note = "Example level. Play it, or remix it in the editor.";
    if (play.mode === "editor") note = "Playtest: solve the floor to unlock sharing, then return to the editor. Your grid is kept.";
    else if (play.mode === "shared") note = "Shared level: solve the floor with the same rules. No account is needed.";
    else if (play.mode === "collection") note = play.level.playtested ? "Practice run. Your saved playtest result stays on record." : "Solve the floor to pass the playtest and unlock sharing for this level.";
    const head = el("div", { class: "ws-play-head" },
      el("div", {},
        el("p", { class: "ws-kicker" }, "SOKOBAN WAREHOUSE · " + modeLabel.toUpperCase()),
        el("h1", { class: "ws-title small", id: "workshop-play-title" }, play.level.name),
        el("div", { class: "ws-play-pills" },
          el("span", { class: `ws-pill ${play.level.difficulty}` }, diff.label),
          el("span", { class: "ws-pill" }, `${play.level.rows[0].length} × ${play.level.rows.length} grid`),
          el("span", { class: "ws-pill" }, plural(tiles.crates, "crate")),
          el("span", { class: "ws-play-pill is-mode", id: "workshop-play-mode" }, modeLabel)
        )
      ),
      el("div", { class: "ws-actions-row" },
        el("button", { type: "button", class: "ws-btn primary", id: "workshop-play-back-btn", onclick: () => playBack(play) }, backLabel),
        el("button", {
          type: "button", class: "ws-btn ghost", id: "workshop-play-restart-top-btn",
          onclick: () => {
            if (activePlay === play && play.iframe && play.ready) {
              try { play.iframe.contentWindow.postMessage({ type: "turbogames:workshop-reset", token: play.token }, "*"); } catch { /* The frame may be gone. */ }
            }
          }
        }, "Restart")
      )
    );
    const loading = el("div", { class: "ws-play-loading", id: "workshop-loading" },
      el("span", { class: "ws-spinner", "aria-hidden": "true" }),
      el("strong", {}, "Loading floor…"),
      el("span", {}, "Move with the arrow keys, W A S D, or the pad.")
    );
    const frameWrap = el("div", { class: "ws-play-frame", id: "workshop-frame-wrap" }, loading);
    const iframe = document.createElement("iframe");
    iframe.className = "ws-frame";
    iframe.id = "workshop-frame";
    iframe.title = `${play.level.name} · Sokoban Warehouse ${modeLabel}`;
    iframe.tabIndex = 0;
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin");
    iframe.src = core.GAMES[core.GAME_ID].playPage + "?token=" + encodeURIComponent(play.token);
    frameWrap.append(iframe);
    play.iframe = iframe;
    play.ready = false;
    play.timeout = setTimeout(() => {
      const node = $("workshop-loading");
      if (!node || activePlay !== play || play.ready) return;
      node.replaceChildren(
        el("strong", {}, "The floor did not load."),
        el("span", {}, "Check your connection and try again."),
        el("button", {
          type: "button", class: "ws-btn ghost small", id: "workshop-retry-btn",
          onclick: () => startPlay({ mode: play.mode, level: play.level, levelId: play.levelId, returnTo: play.returnTo })
        }, "Try again")
      );
    }, 15000);
    host.append(head, frameWrap, el("p", { class: "ws-play-note" }, note));
  }
  function playBack(play) {
    if (play.returnTo === "editor" && session) { returnToEditor(); return; }
    goHome();
  }
  function handlePlayMessage(event) {
    const play = activePlay;
    if (!play || !play.iframe || event.source !== play.iframe.contentWindow) return;
    const message = event.data;
    if (!message || typeof message !== "object" || message.token !== play.token) return;
    if (message.type === "turbogames:workshop-ready") {
      if (message.gameId !== core.GAME_ID) return;
      play.ready = true;
      clearTimeout(play.timeout);
      const loading = $("workshop-loading");
      if (loading) loading.remove();
      try { play.iframe.contentWindow.postMessage({ type: "turbogames:workshop-load", token: play.token, level: play.level }, "*"); } catch { /* The frame may be gone. */ }
      // Move keyboard focus into the game so arrow keys and WASD work right away.
      try { play.iframe.focus({ preventScroll: true }); } catch { /* Focus is optional. */ }
      return;
    }
    if (message.type === "turbogames:workshop-solved") {
      handlePlaySolved(play, message);
    }
  }
  function handlePlaySolved(play, message) {
    if (!play || play.solved) return;
    play.solved = true;
    const moves = core.clampInt(message.moves, 1, core.MAX_MOVES);
    const pushes = core.clampInt(message.pushes, 0, core.MAX_MOVES);
    const time = core.clampInt(message.time, 1, 86400);
    let wasTested = false;
    if (play.mode === "editor" && session) {
      wasTested = session.playtested;
      session.playtested = true;
      session.bestMoves = session.bestMoves >= 1 ? Math.min(session.bestMoves, moves) : moves;
      session.updatedAt = Date.now();
      saveDraft(false);
    } else if (play.mode === "collection") {
      const index = levels.findIndex(entry => entry.id === play.levelId);
      if (index >= 0) {
        wasTested = levels[index].playtested;
        const result = core.validateLevel(core.applyPlaytest(levels[index], { solved: true, moves }, Date.now()));
        if (result.ok) {
          levels[index] = result.level;
          levels = core.normalizeLevels(levels);
          persistLevels();
        }
      }
    }
    const solvedData = {
      mode: play.mode, level: play.level, levelId: play.levelId, returnTo: play.returnTo,
      moves, pushes, time, wasTested, savedToCollection: false
    };
    cleanupPlay();
    currentSolved = solvedData;
    setScreen("solved");
    renderSolved();
  }
  function playAgain() {
    const data = currentSolved;
    if (!data) { renderHome(); return; }
    startPlay({ mode: data.mode, level: data.level, levelId: data.levelId, returnTo: data.returnTo });
  }
  function renderSolved() {
    const data = currentSolved;
    const host = $("ws-screen-solved");
    if (!host) return;
    host.replaceChildren();
    if (!data) { renderHome(); return; }
    setScreen("solved");
    const diff = core.difficultyOf(data.level.difficulty);
    const isEditor = data.mode === "editor";
    const isShared = data.mode === "shared";
    const kicker = isEditor ? "PLAYTEST PASSED" : isShared ? "SHARED LEVEL SOLVED" : data.mode === "collection" ? "LEVEL SOLVED" : "EXAMPLE SOLVED";
    const title = isEditor ? "Playtest passed" : "Floor solved!";
    let lead = `You solved ${data.level.name} in ${plural(data.moves, "move")} and ${plural(data.pushes, "push")} in ${core.formatTime(data.time)}.`;
    if (isEditor) lead += data.wasTested ? " Sharing stays unlocked." : " Sharing is now unlocked. Return to the editor to share the level.";
    if (isShared) lead += " The creator solved this level before sharing it.";
    const actions = el("div", { class: "ws-actions-row" });
    if (isEditor) {
      actions.append(
        el("button", { type: "button", class: "ws-btn primary big", id: "workshop-return-editor-btn", onclick: returnToEditor }, "Return to editor"),
        el("button", { type: "button", class: "ws-btn secondary", id: "workshop-play-again-btn", onclick: playAgain }, "Play again"),
        el("button", { type: "button", class: "ws-btn ghost", id: "workshop-solved-home-btn", onclick: goHome }, "Workshop home")
      );
    } else if (isShared) {
      actions.append(
        el("button", { type: "button", class: "ws-btn primary big", id: "workshop-solved-home-btn", onclick: goHome }, "Back to Workshop"),
        el("button", {
          type: "button", class: "ws-btn secondary", id: "workshop-save-shared-btn", disabled: data.savedToCollection,
          onclick: () => saveSharedLevel(data)
        }, data.savedToCollection ? "Saved to collection" : "Save to my collection"),
        el("button", { type: "button", class: "ws-btn ghost", id: "workshop-play-again-btn", onclick: playAgain }, "Play again")
      );
    } else if (data.mode === "collection") {
      actions.append(
        el("button", { type: "button", class: "ws-btn primary big", id: "workshop-solved-home-btn", onclick: goHome }, "Back to Workshop"),
        el("button", { type: "button", class: "ws-btn secondary", id: "workshop-solved-edit-btn", onclick: () => editLevelById(data.levelId) }, "Edit level"),
        el("button", { type: "button", class: "ws-btn ghost", id: "workshop-play-again-btn", onclick: playAgain }, "Play again")
      );
    } else {
      actions.append(
        el("button", { type: "button", class: "ws-btn primary big", id: "workshop-solved-home-btn", onclick: goHome }, "Back to Workshop"),
        el("button", { type: "button", class: "ws-btn secondary", id: "workshop-solved-remix-btn", onclick: () => remixRows(data.level) }, "Remix in editor"),
        el("button", { type: "button", class: "ws-btn ghost", id: "workshop-play-again-btn", onclick: playAgain }, "Play again")
      );
    }
    host.append(el("section", { class: "ws-solved-card", "aria-label": "Level solved" },
      el("span", { class: "ws-solved-mark", "aria-hidden": "true" }, "✓"),
      el("p", { class: "ws-kicker" }, kicker),
      el("h1", { class: "ws-title small" }, title),
      el("p", { class: "ws-lead" }, lead),
      el("div", { class: "ws-pills", style: { justifyContent: "center" } },
        el("span", { class: `ws-pill ${data.level.difficulty}` }, diff.label),
        el("span", { class: "ws-pill tested" }, isEditor ? "Playtest passed" : "Solved")
      ),
      el("div", { class: "ws-solved-stats" },
        el("div", { class: "ws-solved-stat" }, el("strong", { id: "workshop-solved-moves" }, String(data.moves)), el("span", {}, "Moves")),
        el("div", { class: "ws-solved-stat" }, el("strong", { id: "workshop-solved-pushes" }, String(data.pushes)), el("span", {}, "Pushes")),
        el("div", { class: "ws-solved-stat" }, el("strong", { id: "workshop-solved-time" }, core.formatTime(data.time)), el("span", {}, "Time"))
      ),
      actions
    ));
  }
  function saveSharedLevel(data) {
    if (!data || data.savedToCollection) return;
    const duplicate = levels.some(entry => entry.name === data.level.name && entry.rows.join("\n") === data.level.rows.join("\n"));
    if (!duplicate) {
      if (levels.length >= core.LEVEL_LIMIT) { showToast("Your collection is full. Delete a level first."); return; }
      const result = core.validateLevel({
        v: core.SCHEMA, id: core.makeId("w"), game: core.GAME_ID, name: data.level.name,
        difficulty: data.level.difficulty, rows: data.level.rows, playtested: true, bestMoves: data.moves,
        createdAt: Date.now(), updatedAt: Date.now()
      });
      if (!result.ok) { showToast(result.issues[0] ? result.issues[0].message : "This level could not be saved."); return; }
      levels = core.normalizeLevels([result.level, ...levels]);
      persistLevels();
      data.savedToCollection = true;
      showToast("Saved to your collection.");
    } else {
      data.savedToCollection = true;
      showToast("This level is already in your collection.");
    }
    renderSolved();
  }

  /* ---------- Tutorial ---------- */
  function openTutorial(stepIndex) {
    if (screen === "editor" && session) flushDraft();
    clearTimeout(draftTimer);
    cleanupPlay();
    closeActiveDialog();
    clearHash();
    session = null;
    tut = { step: core.clampInt(stepIndex || 0, 0, core.TUTORIAL.length - 1), phase: 0, state: null, miniRows: null, miniTool: "floor", complete: false, feedback: "" };
    initTutorialStep();
    setScreen("tutorial");
    renderTutorial();
  }
  function initTutorialStep() {
    if (!tut) return;
    const step = core.TUTORIAL[tut.step];
    tut.phase = 0;
    tut.complete = false;
    tut.feedback = "";
    if (step.rule === "editor-wall") {
      tut.state = null;
      tut.miniRows = step.rows.slice();
      tut.miniTool = "floor";
    } else {
      tut.state = core.createGame(step.rows);
      tut.miniRows = null;
    }
  }
  function completeTutorialStep(message) {
    if (!tut) return;
    tut.complete = true;
    tut.feedback = message;
    renderTutorial();
  }
  function tutorialMove(dx, dy) {
    if (!tut || !tut.state) return;
    const step = core.TUTORIAL[tut.step];
    if (tut.complete) return;
    const result = core.stepGame(tut.state, dx, dy);
    if (!result.moved) return;
    if (step.rule === "moved" && tut.state.moves >= 1) { completeTutorialStep("You moved. Next: push a crate."); return; }
    if (step.rule === "pushed" && tut.state.pushes >= 1) { completeTutorialStep("You pushed a crate. Next: fill a goal."); return; }
    if (step.rule === "solved" && tut.state.solved) { completeTutorialStep("Goal filled. You solved the floor!"); return; }
    if (step.rule === "push-then-undo" && tut.phase === 0 && result.pushed) {
      tut.phase = 1;
      tut.feedback = "Good push. Now press Undo to step back.";
    }
    renderTutorial();
  }
  function tutorialUndo() {
    if (!tut || !tut.state || tut.complete) return;
    const step = core.TUTORIAL[tut.step];
    if (!core.undoGame(tut.state)) return;
    if (step.rule === "push-then-undo" && tut.phase === 1) {
      completeTutorialStep("Undo stepped back one move. You finished all the steps!");
      return;
    }
    renderTutorial();
  }
  function tutorialRestart() {
    if (!tut) return;
    const step = core.TUTORIAL[tut.step];
    if (step.rule === "editor-wall") {
      tut.miniRows = step.rows.slice();
      tut.miniTool = "floor";
      tut.complete = false;
      tut.feedback = "";
      renderTutorial();
      return;
    }
    if (!tut.state) return;
    core.resetGame(tut.state);
    if (!tut.complete) { tut.phase = 0; tut.feedback = ""; }
    renderTutorial();
  }
  function tutorialEditorCell(x, y) {
    if (!tut || tut.complete) return;
    const step = core.TUTORIAL[tut.step];
    const target = step.target;
    if (target && target.x === x && target.y === y) {
      if (tut.miniTool !== "wall") {
        tut.feedback = "Pick the Wall tool first, then tap the marked tile.";
        renderTutorial();
        return;
      }
      const next = core.applyToolToRows(tut.miniRows, x, y, "wall");
      if (next) tut.miniRows = next;
      completeTutorialStep("Wall placed. You are ready to build your own floor.");
      return;
    }
    const next = core.applyToolToRows(tut.miniRows, x, y, tut.miniTool);
    if (next) {
      tut.miniRows = next;
      tut.feedback = "That tile changed. Now tap the marked tile with the Wall tool.";
      renderTutorial();
    }
  }
  function renderTutorial() {
    if (!tut) { renderHome(); return; }
    setScreen("tutorial");
    const host = $("ws-screen-tutorial");
    if (!host) return;
    host.replaceChildren();
    const steps = core.TUTORIAL;
    const step = steps[tut.step];
    const total = steps.length;
    const isEditorStep = step.rule === "editor-wall";
    const rows = isEditorStep ? tut.miniRows : core.stateToRows(tut.state);

    const dots = el("div", { class: "ws-steps", role: "list", "aria-label": "Tutorial steps" },
      steps.map((item, index) => el("span", {
        class: `ws-step-dot${index === tut.step ? " is-current" : ""}${index < tut.step ? " is-done" : ""}`,
        role: "listitem"
      }, `${index + 1}. ${item.title}`)));

    let gridNode;
    if (isEditorStep) {
      gridNode = el("div", { class: "ws-grid ws-tutorial-grid", role: "grid", "aria-label": "Mini editor" });
      gridNode.style.setProperty("--ws-cols", String(rows[0].length));
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x += 1) {
          const ch = row[x];
          const isTarget = step.target && step.target.x === x && step.target.y === y;
          const cell = el("button", {
            type: "button", class: `ws-cell ${tileClasses(ch)}${isTarget ? " is-target" : ""}`,
            dataset: { x: String(x), y: String(y) },
            "aria-label": `${tileLabel(ch)} at row ${y + 1}, column ${x + 1}${isTarget ? " (marked tile)" : ""}`,
            onclick: () => tutorialEditorCell(x, y)
          });
          appendTileParts(cell, ch);
          gridNode.append(cell);
        }
      });
    } else {
      gridNode = buildStaticGrid(rows, { label: step.title + " floor" });
      gridNode.classList.add("ws-tutorial-grid");
    }

    let controls;
    if (isEditorStep) {
      const tools = el("div", { class: "ws-tut-tools", role: "group", "aria-label": "Tutorial tile tools" });
      for (const tool of core.TOOLS) {
        tools.append(el("button", {
          type: "button", class: "ws-tool ws-tut-tool", dataset: { tool: tool.id },
          "aria-pressed": String(tut.miniTool === tool.id),
          onclick: () => { if (!tut || tut.complete) return; tut.miniTool = tool.id; tut.feedback = ""; renderTutorial(); }
        }, toolPreview(tool.id), el("span", { class: "ws-tool-name" }, tool.label)));
      }
      controls = el("div", { class: "ws-tutorial-controls" },
        el("div", { class: "ws-tutorial-side" }, tools),
        el("div", { class: "ws-actions-row" },
          el("button", { type: "button", class: "ws-btn ghost small", id: "workshop-tut-restart", onclick: tutorialRestart }, "Reset tile")
        )
      );
    } else {
      controls = el("div", { class: "ws-tutorial-controls" },
        el("div", { class: "ws-pad", role: "group", "aria-label": "Move the keeper" },
          el("button", { type: "button", class: "ws-pad-btn up", id: "workshop-tut-up", "aria-label": "Move up", onclick: () => tutorialMove(0, -1) }, "▲"),
          el("button", { type: "button", class: "ws-pad-btn left", id: "workshop-tut-left", "aria-label": "Move left", onclick: () => tutorialMove(-1, 0) }, "◀"),
          el("button", { type: "button", class: "ws-pad-btn down", id: "workshop-tut-down", "aria-label": "Move down", onclick: () => tutorialMove(0, 1) }, "▼"),
          el("button", { type: "button", class: "ws-pad-btn right", id: "workshop-tut-right", "aria-label": "Move right", onclick: () => tutorialMove(1, 0) }, "▶")
        ),
        el("div", { class: "ws-tutorial-side" },
          el("div", { class: "ws-actions-row" },
            el("button", { type: "button", class: "ws-btn ghost small", id: "workshop-tut-undo", onclick: tutorialUndo }, "Undo"),
            el("button", { type: "button", class: "ws-btn ghost small", id: "workshop-tut-restart", onclick: tutorialRestart }, "Restart")
          ),
          el("p", { class: "ws-small", id: "workshop-tut-stats" }, `Moves ${tut.state.moves} · Pushes ${tut.state.pushes}`)
        )
      );
    }

    host.append(el("section", { class: "ws-tutorial" },
      el("div", { class: "ws-tutorial-head" },
        el("div", {},
          el("p", { class: "ws-kicker" }, "INTERACTIVE TUTORIAL"),
          el("h1", { class: "ws-title small" }, "Learn Sokoban Workshop")
        ),
        el("button", { type: "button", class: "ws-btn ghost small", id: "workshop-tutorial-back", onclick: goHome }, "← Workshop home")
      ),
      dots,
      el("div", { class: "ws-tutorial-card", style: { marginTop: "14px" } },
        el("p", { class: "ws-step-count" }, `Step ${tut.step + 1} of ${total}`),
        el("h2", {}, step.title),
        el("p", { class: "ws-tut-text" }, step.text),
        gridNode,
        controls,
        el("p", { class: `ws-feedback${tut.complete ? " is-good" : ""}`, id: "workshop-tut-feedback", role: "status", "aria-live": "polite" }, tut.feedback || (tut.complete ? "Step complete." : "")),
        el("p", { class: "ws-tip-box" }, step.tip),
        el("div", { class: "ws-tut-foot" },
          el("span", { class: "ws-small", style: { margin: "0" } }, "Use the pad, the buttons, or the arrow keys and W A S D. Z undoes and R restarts."),
          el("button", {
            type: "button", class: "ws-btn primary", id: "workshop-tutorial-next", disabled: !tut.complete,
            onclick: () => {
              if (!tut || !tut.complete) return;
              if (tut.step + 1 >= core.TUTORIAL.length) {
                prefs.tutorialDone = true;
                persistPrefs();
                tut = null;
                renderHome();
                showToast("Tutorial complete. Build your first level.");
                return;
              }
              tut.step += 1;
              initTutorialStep();
              renderTutorial();
            }
          }, tut.step + 1 >= total ? "Finish tutorial" : "Next step")
        )
      )
    ));
  }

  /* ---------- Incoming link and invalid link ---------- */
  function renderIncoming() {
    if (!incoming) { renderHome(); return; }
    setScreen("incoming");
    const host = $("ws-screen-incoming");
    if (!host) return;
    host.replaceChildren();
    const level = incoming.level;
    const tiles = core.countTiles(level.rows);
    const diff = core.difficultyOf(level.difficulty);
    host.append(el("section", { class: "ws-incoming" },
      el("p", { class: "ws-kicker" }, "SHARED LEVEL"),
      el("h1", { class: "ws-title small" }, level.name),
      el("p", { class: "ws-lead" }, "A Sokoban Warehouse floor shared with you. The creator solved it before sharing."),
      el("dl", { class: "ws-conditions" },
        conditionsRow("Game", "Sokoban Warehouse"),
        conditionsRow("Difficulty", diff.label),
        conditionsRow("Grid", `${level.rows[0].length} × ${level.rows.length}`),
        conditionsRow("Crates and goals", `${plural(tiles.crates, "crate")} · ${plural(tiles.goals, "goal")}`),
        conditionsRow("Creator playtest", `Solved in ${plural(level.bestMoves, "move")}`, true)
      ),
      el("p", { class: "ws-unverified" }, "This level was made in another browser. The playtest count is local and not verified by a server. The link contains only the level name, difficulty and grid data."),
      el("div", { class: "ws-actions" },
        el("button", { type: "button", class: "ws-btn primary big", id: "workshop-incoming-play", onclick: () => { clearHash(); startPlay({ mode: "shared", level, returnTo: "home" }); } }, "Play level"),
        el("button", { type: "button", class: "ws-btn secondary", id: "workshop-incoming-save", disabled: incoming.saved, onclick: saveIncoming }, incoming.saved ? "Saved to collection" : "Save to my collection"),
        el("button", { type: "button", class: "ws-btn ghost", id: "workshop-incoming-back", onclick: goHome }, "Back to Workshop")
      ),
      el("p", { class: "ws-small" }, "Saving adds a copy to your own collection. Any change you make to your copy resets the playtest, so you must solve it again before you share it.")
    ));
  }
  function saveIncoming() {
    if (!incoming || incoming.saved) return;
    const level = incoming.level;
    const duplicate = levels.some(entry => entry.name === level.name && entry.rows.join("\n") === level.rows.join("\n"));
    if (!duplicate) {
      if (levels.length >= core.LEVEL_LIMIT) { showToast("Your collection is full. Delete a level first."); return; }
      const result = core.validateLevel({
        v: core.SCHEMA, id: core.makeId("w"), game: core.GAME_ID, name: level.name, difficulty: level.difficulty,
        rows: level.rows, playtested: true, bestMoves: level.bestMoves,
        createdAt: level.createdAt || Date.now(), updatedAt: Date.now()
      });
      if (!result.ok) { showToast(result.issues[0] ? result.issues[0].message : "This level could not be saved."); return; }
      levels = core.normalizeLevels([result.level, ...levels]);
      persistLevels();
    }
    incoming.saved = true;
    showToast(duplicate ? "This level is already in your collection." : "Saved to your collection.");
    renderIncoming();
  }
  function renderInvalid(reason) {
    setScreen("invalid");
    const host = $("ws-screen-invalid");
    if (!host) return;
    host.replaceChildren(el("section", { class: "ws-invalid" },
      el("p", { class: "ws-kicker" }, "WORKSHOP LEVEL LINK"),
      el("h1", { class: "ws-title small" }, "This level link is not valid"),
      el("p", { class: "ws-lead" }, reason || "The link is damaged or uses data that this version cannot read."),
      el("p", { class: "ws-small" }, "No level was loaded and no data was used. Ask your friend to copy the link again."),
      el("div", { class: "ws-actions" },
        el("button", { type: "button", class: "ws-btn primary big", id: "workshop-invalid-home", onclick: goHome }, "Back to Workshop")
      )
    ));
  }

  /* ---------- Navigation and global events ---------- */
  function goHome() {
    closeActiveDialog();
    if (screen === "editor" && session) flushDraft();
    clearTimeout(draftTimer);
    cleanupPlay();
    clearHash();
    renderHome();
  }
  function onGlobalKeyDown(event) {
    const dialog = $("workshop-dialog");
    if (dialog && !dialog.hidden) return;
    if (screen === "editor" && session) {
      const tag = event.target && event.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (event.ctrlKey || event.metaKey) {
        const key = String(event.key || "").toLowerCase();
        if (key === "z") {
          event.preventDefault();
          if (event.shiftKey) redoEditor(); else undoEditor();
        } else if (key === "y") {
          event.preventDefault();
          redoEditor();
        }
      }
      return;
    }
    if (screen === "tutorial" && tut) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const step = core.TUTORIAL[tut.step];
      if (!step || step.rule === "editor-wall") return;
      const key = String(event.key || "").toLowerCase();
      const dirs = {
        arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
        arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0]
      };
      if (dirs[key]) {
        event.preventDefault();
        tutorialMove(dirs[key][0], dirs[key][1]);
        return;
      }
      if (key === "z" || key === "backspace") { event.preventDefault(); tutorialUndo(); return; }
      if (key === "r") { event.preventDefault(); tutorialRestart(); }
    }
  }
  function bindTopActions() {
    const importBtn = $("workshop-import-btn");
    if (importBtn) importBtn.addEventListener("click", openImportDialog);
    const tutorialBtn = $("workshop-tutorial-top-btn");
    if (tutorialBtn) tutorialBtn.addEventListener("click", () => openTutorial(0));
    const homeBtn = $("workshop-home-btn");
    if (homeBtn) homeBtn.addEventListener("click", goHome);
  }
  function handleHashRoute() {
    const raw = (location.hash || "").replace(/^#/, "");
    if (!raw.startsWith("l=")) return false;
    const result = core.decodeLevelCode(raw);
    closeActiveDialog();
    if (screen === "editor" && session) flushDraft();
    clearTimeout(draftTimer);
    cleanupPlay();
    session = null;
    tut = null;
    currentSolved = null;
    if (result.ok) {
      incoming = { level: result.level, saved: false };
      renderIncoming();
    } else {
      incoming = null;
      renderInvalid(result.reason);
    }
    return true;
  }
  function boot() {
    bindTopActions();
    window.addEventListener("message", handlePlayMessage);
    window.addEventListener("keydown", onGlobalKeyDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", endPainting);
    window.addEventListener("pointercancel", endPainting);
    window.addEventListener("hashchange", () => { handleHashRoute(); });
    // A reload or tab close must not drop a change made during the save debounce.
    const flushPendingDraft = () => {
      if (session && session.dirty && (screen === "editor" || screen === "play")) flushDraft();
    };
    window.addEventListener("pagehide", flushPendingDraft);
    document.addEventListener("visibilitychange", () => { if (document.hidden) flushPendingDraft(); });
    if (handleHashRoute()) return;
    renderHome();
  }
  boot();
})();
