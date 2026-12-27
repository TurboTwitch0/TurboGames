/* TurboGames Challenge a Friend — page controller. Rules and validation live in challenge-core.js. */
(function startChallengeFriend() {
  "use strict";
  const core = window.TurboChallengeCore;
  const $ = id => document.getElementById(id);
  if (!core) {
    const main = document.querySelector(".ch-main");
    if (main) main.textContent = "Challenge a Friend could not load its rules. Reload the page.";
    return;
  }

  const SCREEN_IDS = ["menu", "incoming", "play", "result", "history", "invalid"];
  const TYPE_HELP = {
    score: "Your friend must beat your score. Both players get the same seed, mode and rules.",
    time: "Your friend must finish faster than your time. If your run does not finish, there is no time to share.",
    seed: "Both players get identical random events. Your friend must beat your score on the same seed."
  };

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
  function reduceMotion() {
    try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
  }
  function scrollPageToTop() {
    try {
      const rootStyle = document.documentElement.style;
      const previous = rootStyle.scrollBehavior;
      rootStyle.scrollBehavior = "auto";
      window.scrollTo(0, 0);
      // Keep the instant override for one task so smooth page CSS cannot
      // turn a screen switch into a long animated scroll.
      setTimeout(() => { rootStyle.scrollBehavior = previous; }, 0);
    } catch { /* Scrolling is optional. */ }
  }
  function focusHeading(host) {
    const heading = host && host.querySelector("h1");
    if (!heading) return;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    try { heading.focus({ preventScroll: true }); } catch { /* Focus is optional. */ }
  }

  /* ---------- Saved state ---------- */
  let history = core.normalizeHistory(readJson(core.KEYS.history, []));
  let records = core.normalizeRecords(readJson(core.KEYS.records, {}));
  const prefs = (() => {
    const raw = readJson(core.KEYS.prefs, null);
    const own = core.cleanText(raw && raw.name, core.NAME_MAX);
    if (own) return { name: own };
    // Use the local TurboGames profile name until this page has its own name.
    const profile = readJson(window.TurboProfiles?.key ? window.TurboProfiles.key("plus:profile") : "turbogames:plus:profile", null);
    const profileName = core.cleanText(profile && profile.name, core.NAME_MAX);
    return { name: profileName || "Challenger" };
  })();
  let form = { game: core.GAME_IDS[0], mode: core.GAMES[core.GAME_IDS[0]].modes[0].id, type: "score", name: prefs.name };
  let screen = "menu";
  let incoming = null;
  let activePlay = null;
  let currentResult = null;
  let iframeEl = null;
  let playTimer = 0;
  let toastTimer = 0;
  let ghostReplayStop = null;

  function persistHistory() { writeJson(core.KEYS.history, history.slice(0, core.HISTORY_LIMIT)); }
  function persistRecords() { writeJson(core.KEYS.records, records); }
  function persistPrefs() { writeJson(core.KEYS.prefs, { name: core.cleanText(prefs.name, core.NAME_MAX) || "Challenger" }); }
  function addHistoryEntry(entry, updateRecords) {
    if (!entry) return;
    history = core.normalizeHistory([entry, ...history]);
    persistHistory();
    if (updateRecords) {
      records = core.applyResultToRecords(records, entry);
      persistRecords();
    }
    syncTopActions();
  }

  /* ---------- Toast and dialog ---------- */
  function showToast(message, ms) {
    const node = $("challenge-toast");
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, ms || 3200);
  }
  function confirmDialog(options) {
    const host = $("challenge-dialog");
    if (!host) return Promise.resolve(false);
    const opts = options || {};
    return new Promise(resolve => {
      let settled = false;
      const previousFocus = document.activeElement;
      const finish = value => {
        if (settled) return;
        settled = true;
        document.removeEventListener("keydown", onKey);
        host.removeEventListener("click", onBackdrop);
        host.hidden = true;
        host.replaceChildren();
        if (value === false && previousFocus && typeof previousFocus.focus === "function" && document.contains(previousFocus)) {
          try { previousFocus.focus({ preventScroll: true }); } catch { /* Focus is optional. */ }
        }
        resolve(value);
      };
      const cancel = el("button", { type: "button", class: "ch-btn ghost", onclick: () => finish(false) }, opts.cancelLabel || "Cancel");
      const ok = el("button", { type: "button", class: "ch-btn primary", id: "challenge-dialog-confirm", onclick: () => finish(true) }, opts.confirmLabel || "Confirm");
      const onKey = event => {
        if (event.key === "Escape") { event.preventDefault(); finish(false); return; }
        if (event.key !== "Tab") return;
        // Keep keyboard focus inside the two dialog actions.
        if (event.shiftKey && document.activeElement === cancel) { event.preventDefault(); ok.focus(); }
        else if (!event.shiftKey && document.activeElement === ok) { event.preventDefault(); cancel.focus(); }
      };
      const onBackdrop = event => { if (event.target === host) finish(false); };
      host.replaceChildren(
        el("div", { class: "ch-dialog-card" },
          el("h2", { id: "challenge-dialog-title" }, opts.title || "Are you sure?"),
          el("p", {}, opts.text || ""),
          el("div", { class: "ch-dialog-actions" }, cancel, ok)
        )
      );
      host.hidden = false;
      document.addEventListener("keydown", onKey);
      host.addEventListener("click", onBackdrop);
      try { ok.focus({ preventScroll: true }); } catch { /* Focus is optional. */ }
    });
  }

  /* ---------- Copy and share ---------- */
  async function copyText(value) {
    if (!value) return false;
    try {
      if (navigator.clipboard?.writeText) {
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
  function challengeHref(challenge) {
    return core.challengeUrl(location.href, core.encodeChallenge(challenge));
  }
  async function copyChallengeLink(challenge, feedbackNode) {
    const ok = await copyText(challengeHref(challenge));
    if (feedbackNode) feedbackNode.textContent = ok ? "Link copied." : "Automatic copying is not available. Long-press the link or select it and copy.";
    showToast(ok ? "Challenge link copied." : "Select the link and copy it.");
    return ok;
  }
  async function shareChallenge(challenge, feedbackNode) {
    const url = challengeHref(challenge);
    const title = "TurboGames Challenge";
    const text = core.shareText(challenge);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url });
        if (feedbackNode) feedbackNode.textContent = "Shared.";
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    const ok = await copyText(url);
    if (feedbackNode) feedbackNode.textContent = ok ? "Link copied." : "Automatic copying is not available. Long-press the link or select it and copy.";
    showToast(ok ? "Challenge link copied." : "Select the link and copy it.");
  }

  /* ---------- Screen switching ---------- */
  function syncTopActions() {
    const count = $("history-count");
    if (count) count.textContent = String(history.length);
    const label = $("history-btn-label");
    if (label) label.textContent = screen === "history" ? "Back to menu" : "History";
    const btn = $("challenge-history-btn");
    if (btn) btn.disabled = screen === "play";
  }
  function setScreen(name) {
    const changed = screen !== name;
    for (const key of SCREEN_IDS) {
      const node = $("screen-" + key);
      if (node) node.hidden = key !== name;
    }
    screen = name;
    syncTopActions();
    if (changed) {
      scrollPageToTop();
      // Wait for the new screen contents, then place keyboard focus on its heading.
      requestAnimationFrame(() => {
        if (screen !== name) return;
        const node = $("screen-" + name);
        if (node && !node.hidden) focusHeading(node);
      });
    }
  }
  function stopGhostReplay() {
    if (ghostReplayStop) { ghostReplayStop(); ghostReplayStop = null; }
  }
  function cleanupPlay() {
    clearTimeout(playTimer);
    playTimer = 0;
    if (iframeEl) {
      iframeEl.remove();
      iframeEl = null;
    }
    activePlay = null;
  }

  /* ---------- Shared blocks ---------- */
  function conditionsRow(label, value, mono, strong) {
    return el("div", { class: "ch-condition-row" },
      el("dt", {}, label),
      el("dd", { class: `${mono ? "is-mono" : ""}${strong ? " is-strong" : ""}` }, value)
    );
  }
  function unverifiedPill(label) {
    return el("span", { class: "ch-unverified-pill" }, label || "Unverified local score");
  }
  function buildRecordsBlock() {
    const rows = [];
    for (const game of core.gameList()) {
      for (const mode of game.modes) {
        const record = records[game.id + "|" + mode.id];
        if (!record) continue;
        rows.push(el("div", { class: "ch-record-row" },
          el("div", { class: "ch-record-name" },
            el("strong", {}, game.title),
            el("span", {}, mode.label)
          ),
          el("div", { class: "ch-record-stats" },
            el("span", { class: "ch-record-pill" }, `Best score ${core.formatScore(record.bestScore)}`),
            record.bestTime ? el("span", { class: "ch-record-pill" }, `Best time ${core.formatTime(record.bestTime)}`) : null,
            el("span", { class: "ch-record-pill soft" }, `${record.attempts} attempt${record.attempts === 1 ? "" : "s"}`)
          )
        ));
      }
    }
    return el("section", { class: "ch-card", "aria-label": "Personal records" },
      el("div", { class: "ch-card-head" },
        el("div", {},
          el("p", { class: "ch-kicker" }, "PERSONAL RECORDS"),
          el("h2", {}, "Your best runs")
        ),
        el("span", { class: "ch-chip-note" }, "Saved in this browser only")
      ),
      rows.length ? el("div", { class: "ch-record-list" }, rows) : el("p", { class: "ch-empty" }, "No records yet. Finish a challenge or start one to set your first record.")
    );
  }
  function historySummary(entry) {
    const challenge = entry.challenge;
    const game = core.gameOf(challenge.game);
    const mode = core.modeDef(challenge.game, challenge.mode);
    const sent = entry.direction === "sent";
    return el("div", { class: "ch-history-mini" },
      el("div", { class: "ch-history-mini-copy" },
        el("span", { class: `ch-direction ${sent ? "sent" : "received"}` }, sent ? "Sent" : "Received"),
        el("strong", {}, `${game.title} · ${mode.label}`),
        el("span", {}, `${core.TYPE_LABELS[challenge.type]} · seed ${challenge.seed} · ${sent ? "target" : "from " + challenge.name} ${core.targetLabel(challenge)}`)
      ),
      el("span", { class: "ch-history-mini-date" }, core.formatDate(entry.at))
    );
  }

  /* ---------- Menu screen ---------- */
  function renderMenu() {
    cleanupPlay();
    stopGhostReplay();
    currentResult = null;
    setScreen("menu");
    const host = $("screen-menu");
    if (!host) return;
    host.replaceChildren();

    host.append(el("section", { class: "ch-hero" },
      el("div", { class: "ch-hero-copy" },
        el("p", { class: "ch-kicker" }, "SCORE TO BEAT · TIME TRIAL · SAME SEED"),
        el("h1", { class: "ch-title" }, "Challenge ", el("span", { class: "ch-title-accent" }, "a Friend")),
        el("p", { class: "ch-lead" }, "Play a TurboGames original, then share one link. Your friend gets the same game, mode, seed and conditions. No account or server is needed."),
        el("div", { class: "ch-tags" },
          el("span", { class: "ch-tag" }, "4 compatible games"),
          el("span", { class: "ch-tag" }, "Same seed for both players"),
          el("span", { class: "ch-tag" }, "Unverified local scores"),
          el("span", { class: "ch-tag" }, "Optional ghost replay")
        )
      ),
      el("div", { class: "ch-hero-art", "aria-hidden": "true", html: `
        <svg viewBox="0 0 260 220" role="presentation">
          <defs>
            <linearGradient id="chTarget" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#6ee7f2"/><stop offset="1" stop-color="#a9adff"/>
            </linearGradient>
          </defs>
          <circle cx="130" cy="112" r="98" fill="#6ee7f212" stroke="#6ee7f244" stroke-width="2" stroke-dasharray="5 9"/>
          <circle cx="130" cy="112" r="72" fill="none" stroke="url(#chTarget)" stroke-width="10" opacity=".85"/>
          <circle cx="130" cy="112" r="44" fill="none" stroke="#d6ff64" stroke-width="10" opacity=".9"/>
          <circle cx="130" cy="112" r="16" fill="#ff8fb3"/>
          <path d="M130 112 212 52" stroke="#d6ff64" stroke-width="7" stroke-linecap="round"/>
          <path d="M212 52l-24 3 10 22Z" fill="#d6ff64"/>
          <g transform="rotate(-16 52 158)"><rect x="26" y="142" width="54" height="34" rx="9" fill="#6ee7f2"/><rect x="38" y="150" width="24" height="12" rx="4" fill="#0b1018"/></g>
          <g transform="rotate(18 206 166)"><rect x="178" y="146" width="56" height="36" rx="9" fill="#ff8fb3"/><rect x="190" y="154" width="24" height="12" rx="4" fill="#0b1018"/></g>
          <path d="M28 76h26M41 63v26M206 82h24M218 70v24" stroke="#a9adff" stroke-width="4" stroke-linecap="round"/>
        </svg>` })
    ));

    const game = core.gameOf(form.game);
    const mode = core.modeDef(form.game, form.mode) || game.modes[0];

    const gameRow = el("div", { class: "ch-game-grid", role: "group", "aria-label": "Choose a game" });
    for (const entry of core.gameList()) {
      const active = form.game === entry.id;
      gameRow.append(el("button", {
        type: "button", class: `ch-game-card${active ? " is-active" : ""}`, "aria-pressed": String(active),
        dataset: { game: entry.id },
        onclick: () => {
          form.game = entry.id;
          form.mode = entry.modes[0].id;
          if (!core.typeAllowed(form.game, form.mode, form.type)) form.type = "score";
          renderMenu();
        }
      },
        el("img", { src: entry.cover, alt: "", width: 120, height: 80, loading: "lazy" }),
        el("span", { class: "ch-game-title" }, entry.title),
        el("span", { class: "ch-game-tag" }, entry.tag + (entry.ghost ? " · Ghost" : ""))
      ));
    }

    const modeRow = el("div", { class: "ch-chip-row", role: "group", "aria-label": "Choose a mode" });
    for (const item of game.modes) {
      const active = form.mode === item.id;
      modeRow.append(el("button", {
        type: "button", class: `ch-chip${active ? " is-active" : ""}`, "aria-pressed": String(active),
        title: item.desc, dataset: { mode: item.id },
        onclick: () => {
          form.mode = item.id;
          if (!core.typeAllowed(form.game, form.mode, form.type)) form.type = "score";
          renderMenu();
        }
      }, item.label));
    }

    const typeRow = el("div", { class: "ch-chip-row", role: "group", "aria-label": "Choose a challenge type" });
    for (const type of core.TYPES) {
      const allowed = core.typeAllowed(form.game, form.mode, type);
      const active = form.type === type;
      typeRow.append(el("button", {
        type: "button", class: `ch-chip${active ? " is-active" : ""}${allowed ? "" : " is-disabled"}`, "aria-pressed": String(active),
        disabled: !allowed, title: allowed ? TYPE_HELP[type] : "This game mode has no finish time. Pick a time trial mode for a fastest-time challenge.",
        dataset: { type },
        onclick: () => {
          if (!allowed) return;
          form.type = type;
          renderMenu();
        }
      }, core.TYPE_LABELS[type]));
    }

    const nameInput = el("input", {
      id: "challenge-name-input", class: "ch-input", type: "text", maxlength: core.NAME_MAX,
      value: form.name, placeholder: "Challenger", autocomplete: "off", spellcheck: "false",
      "aria-label": "Display name on the challenge"
    });
    nameInput.addEventListener("input", () => {
      form.name = core.cleanText(nameInput.value, core.NAME_MAX);
      prefs.name = form.name || "Challenger";
      persistPrefs();
    });
    nameInput.addEventListener("blur", () => {
      if (nameInput.value !== form.name) nameInput.value = form.name;
    });
    nameInput.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      startNewChallenge(form);
    });

    const typeNote = form.type === "time" && !mode.time
      ? "This mode has no finish time. Choose a time trial mode."
      : TYPE_HELP[form.type];

    host.append(el("section", { class: "ch-card ch-create", "aria-label": "Create a challenge" },
      el("div", { class: "ch-card-head" },
        el("div", {},
          el("p", { class: "ch-kicker" }, "CREATE A CHALLENGE"),
          el("h2", {}, "Pick a game, mode and challenge type")
        ),
        el("span", { class: "ch-chip-note" }, "One link · same conditions")
      ),
      el("div", { class: "ch-field" }, el("span", { class: "ch-field-label" }, "1 · Game"), gameRow),
      el("div", { class: "ch-field" }, el("span", { class: "ch-field-label" }, "2 · Mode"), modeRow,
        el("p", { class: "ch-field-desc" }, `${mode.desc} ${game.how}`)),
      el("div", { class: "ch-field" }, el("span", { class: "ch-field-label" }, "3 · Challenge type"), typeRow,
        el("p", { class: "ch-field-desc" }, typeNote)),
      el("div", { class: "ch-field ch-name-field" },
        el("label", { class: "ch-field-label", for: "challenge-name-input" }, "4 · Name on the challenge (optional)"),
        nameInput,
        el("p", { class: "ch-field-desc" }, "This name appears in the link. It starts from your TurboGames profile when available. Use a nickname only and do not add personal details.")),
      el("div", { class: "ch-create-foot" },
        el("p", { class: "ch-create-note" }, "A random seed is set when you start. Your run sets the target, then you get a link to share."),
        el("button", {
          type: "button", class: "ch-btn primary big", id: "challenge-start-btn",
          onclick: () => startNewChallenge(form)
        }, "Start challenge")
      )
    ));

    host.append(el("section", { class: "ch-card", "aria-label": "How challenges work" },
      el("div", { class: "ch-card-head" },
        el("div", {},
          el("p", { class: "ch-kicker" }, "HOW IT WORKS"),
          el("h2", {}, "Same game. Same seed. Fair conditions.")
        )
      ),
      el("ol", { class: "ch-steps" },
        el("li", {}, el("span", { class: "ch-step-num" }, "1"), el("div", {}, el("strong", {}, "Play your run"), el("span", {}, "The game opens in the selected mode with a fixed seed."))),
        el("li", {}, el("span", { class: "ch-step-num" }, "2"), el("div", {}, el("strong", {}, "Share one link"), el("span", {}, "The link carries the game, mode, seed, target and optional ghost."))),
        el("li", {}, el("span", { class: "ch-step-num" }, "3"), el("div", {}, el("strong", {}, "Your friend plays"), el("span", {}, "They get the same mode, seed and rules, then see a side-by-side result."))),
        el("li", {}, el("span", { class: "ch-step-num" }, "4"), el("div", {}, el("strong", {}, "Rematch"), el("span", {}, "Send a rematch challenge back with your result as the new target.")))
      ),
      el("p", { class: "ch-small" }, "Scores are made in the browser and are not verified by a server. Shared links never contain private notes, browsing history, profile information or save data.")
    ));

    host.append(buildRecordsBlock());

    const historyCard = el("section", { class: "ch-card", "aria-label": "Challenge history" },
      el("div", { class: "ch-card-head" },
        el("div", {},
          el("p", { class: "ch-kicker" }, "CHALLENGE HISTORY"),
          el("h2", {}, "Your challenge history")
        ),
        el("button", { type: "button", class: "ch-btn ghost small", id: "open-history-btn", onclick: renderHistory }, history.length ? `Open history (${history.length})` : "Open history")
      ),
      history.length
        ? el("div", { class: "ch-history-mini-list" }, history.slice(0, 3).map(historySummary))
        : el("p", { class: "ch-empty" }, "No challenges yet. Start one above or open a challenge link from a friend.")
    );
    host.append(historyCard);
  }

  function startNewChallenge(source) {
    const name = core.cleanText(source.name, core.NAME_MAX) || "Challenger";
    if (!core.gameOf(source.game) || !core.modeDef(source.game, source.mode) || !core.typeAllowed(source.game, source.mode, source.type)) {
      showToast("Choose a compatible game, mode and challenge type.");
      renderMenu();
      return;
    }
    prefs.name = name;
    persistPrefs();
    const seed = core.randomSeed();
    startPlay({
      direction: "sent",
      draft: { game: source.game, mode: source.mode, type: source.type, seed, name }
    });
  }

  /* ---------- Incoming link screen ---------- */
  function showIncoming(challenge) {
    cleanupPlay();
    stopGhostReplay();
    setScreen("incoming");
    const host = $("screen-incoming");
    if (!host) return;
    const game = core.gameOf(challenge.game);
    const mode = core.modeDef(challenge.game, challenge.mode);
    host.replaceChildren(el("section", { class: "ch-incoming" },
      el("p", { class: "ch-kicker" }, "INCOMING CHALLENGE"),
      el("h1", { class: "ch-title small" }, `${challenge.name} challenged you`),
      el("p", { class: "ch-lead" }, `${game.title} · ${mode.label} · ${core.TYPE_LABELS[challenge.type]}. The same mode, seed and rules apply to both players.`),
      el("dl", { class: "ch-conditions" },
        conditionsRow("Game", game.title),
        conditionsRow("Mode", mode.label),
        conditionsRow("Challenge", core.TYPE_LABELS[challenge.type]),
        conditionsRow("Seed", challenge.seed, true),
        conditionsRow(challenge.type === "time" ? "Time to beat" : "Score to beat", core.targetLabel(challenge), false, true),
        conditionsRow("Challenger", challenge.name),
        challenge.ghost ? conditionsRow("Ghost", "Available in the race") : null
      ),
      el("p", { class: "ch-unverified" }, "Unverified local score: the challenger made this target in their browser. It is a friendly target, not a server-verified record."),
      el("div", { class: "ch-actions" },
        el("button", { type: "button", class: "ch-btn primary big", id: "challenge-accept-btn", onclick: () => { clearUrl(); startPlay({ direction: "received", challenge }); } }, "Accept challenge"),
        el("button", { type: "button", class: "ch-btn ghost", id: "challenge-decline-btn", onclick: () => { clearUrl(); incoming = null; renderMenu(); } }, "Back to menu")
      ),
      el("p", { class: "ch-small" }, "This link holds only the game, mode, seed, target and optional ghost. It has no profile, notes or save data.")
    ));
  }

  /* ---------- Play screen ---------- */
  function startPlay(options) {
    cleanupPlay();
    stopGhostReplay();
    const challenge = options.challenge || null;
    const draft = options.draft || null;
    const source = challenge || draft;
    activePlay = {
      direction: options.direction || (challenge ? "received" : "sent"),
      challenge,
      draft,
      token: core.makeId("play"),
      ready: false,
      game: source.game,
      mode: source.mode,
      seed: source.seed,
      type: source.type,
      name: challenge ? challenge.name : source.name,
      ghost: challenge && challenge.ghost ? challenge.ghost : ""
    };
    setScreen("play");
    renderPlay();
  }

  function renderPlay() {
    const play = activePlay;
    if (!play) return;
    const host = $("screen-play");
    if (!host) return;
    host.replaceChildren();
    const game = core.gameOf(play.game);
    const mode = core.modeDef(play.game, play.mode);
    const target = play.challenge ? core.targetLabel(play.challenge) : null;

    const conditions = [
      el("span", { class: "ch-play-pill" }, game.title),
      el("span", { class: "ch-play-pill" }, mode.label),
      el("span", { class: "ch-play-pill" }, core.TYPE_LABELS[play.type]),
      el("span", { class: "ch-play-pill mono" }, `Seed ${play.seed}`)
    ];
    if (target !== null) conditions.push(el("span", { class: "ch-play-pill target" }, `${play.type === "time" ? "Time to beat" : "Score to beat"}: ${target}`));
    if (play.ghost) conditions.push(el("span", { class: "ch-play-pill ghost" }, "Ghost on"));

    const loading = el("div", { class: "ch-play-loading", id: "challenge-loading", role: "status", "aria-live": "polite" },
      el("span", { class: "ch-spinner", "aria-hidden": "true" }),
      el("strong", {}, "Loading game…"),
      el("span", {}, "Same seed, same mode, same rules.")
    );
    const frameWrap = el("div", { class: "ch-play-frame", id: "challenge-frame-wrap" }, loading);
    const iframe = document.createElement("iframe");
    iframe.className = "ch-frame";
    iframe.id = "challenge-frame";
    iframe.title = `${game.title} challenge`;
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-pointer-lock");
    iframe.allow = "autoplay; fullscreen";
    const params = new URLSearchParams({
      tgChallenge: play.token,
      tgMode: mode.id,
      tgSeed: play.seed,
      tgChallengeType: play.type,
      tgNick: play.name
    });
    if (play.ghost) params.set("tgGhost", play.ghost);
    iframe.src = game.page + "?" + params.toString();
    frameWrap.append(iframe);
    iframeEl = iframe;
    play.ready = false;
    clearTimeout(playTimer);
    playTimer = setTimeout(() => {
      const node = $("challenge-loading");
      if (!node || !iframeEl || activePlay !== play || play.ready) return;
      node.replaceChildren(
        el("strong", {}, "The game did not load."),
        el("span", {}, "Check your connection and try again."),
        el("button", { type: "button", class: "ch-btn ghost small", id: "challenge-retry-btn", onclick: () => startPlay({ direction: play.direction, challenge: play.challenge, draft: play.draft }) }, "Try again")
      );
    }, 15000);

    const info = el("div", { class: "ch-play-info" },
      el("h1", { class: "ch-sr-only" }, play.challenge ? `Play ${game.title} challenge from ${play.challenge.name}` : `Play ${game.title} challenge`),
      el("div", { class: "ch-play-pills" }, conditions),
      el("p", { class: "ch-play-note" }, play.challenge
        ? `${play.challenge.name} set this unverified local target. Beat it with the same seed.`
        : "This run sets your target. Finish the game, then share one link.")
    );
    const actions = el("div", { class: "ch-actions" },
      el("button", {
        type: "button", class: "ch-btn ghost", id: "challenge-finish-btn",
        onclick: async () => {
          const ok = await confirmDialog({
            title: "End this attempt?",
            text: play.type === "time" ? "A time trial needs a finished run. If you end early, there is no time to compare." : "Your current score will be used for this challenge.",
            confirmLabel: "End attempt"
          });
          if (!ok || !iframeEl || activePlay !== play) return;
          try { iframeEl.contentWindow.postMessage({ type: "turbogames:challenge-finish", token: play.token }, "*"); } catch { /* The frame may be gone. */ }
          showToast("Ending attempt…");
        }
      }, "End attempt"),
      el("button", {
        type: "button", class: "ch-btn ghost", id: "challenge-quit-btn",
        onclick: async () => {
          const ok = await confirmDialog({ title: "Leave this challenge?", text: "Your run will not be saved.", confirmLabel: "Leave" });
          if (!ok) return;
          cleanupPlay();
          renderMenu();
        }
      }, "Leave")
    );

    host.append(el("div", { class: "ch-play-head" }, info, actions), frameWrap);
  }

  /* ---------- Game bridge ---------- */
  window.addEventListener("message", event => {
    const play = activePlay;
    if (!play || !iframeEl || event.source !== iframeEl.contentWindow) return;
    const message = event.data;
    if (!message || typeof message !== "object") return;
    if (message.type === "turbogames:challenge-ready") {
      if (message.token !== play.token || message.gameId !== play.game) return;
      play.ready = true;
      clearTimeout(playTimer);
      const loading = $("challenge-loading");
      if (loading) loading.remove();
      return;
    }
    if (message.type === "turbogames:challenge-result") {
      if (message.token !== play.token || message.gameId !== play.game) return;
      handlePlayResult(message);
    }
  });

  function handlePlayResult(message) {
    const play = activePlay;
    if (!play) return;
    const game = core.gameOf(play.game);
    const result = core.sanitizeResult({
      score: message.score,
      time: message.time,
      won: message.won,
      completed: message.completed,
      message: message.message,
      ghost: typeof message.ghost === "string" ? message.ghost : ""
    }, game.id);
    const now = Date.now();
    if (play.direction === "received") {
      const challenge = play.challenge;
      const comparison = core.compareResult(challenge, result);
      const entry = core.makeHistoryEntry({ challenge, direction: "received", result, at: now }, now);
      addHistoryEntry(entry, true);
      currentResult = {
        direction: "received", challenge, result, comparison,
        ghost: challenge.ghost || "", ownGhost: result.ghost || ""
      };
    } else {
      const draft = play.draft;
      const built = core.createFromResult({
        game: draft.game, mode: draft.mode, type: draft.type, seed: draft.seed,
        name: draft.name, result, ghost: result.ghost
      });
      if (!built) {
        currentResult = {
          direction: "sent-failed", draft, result, challenge: null, comparison: null,
          ghost: "", ownGhost: result.ghost || ""
        };
      } else {
        const entry = core.makeHistoryEntry({ challenge: built, direction: "sent", result, at: now }, now);
        addHistoryEntry(entry, true);
        currentResult = {
          direction: "sent", challenge: built, result, comparison: null,
          ghost: built.ghost || "", ownGhost: result.ghost || ""
        };
      }
    }
    cleanupPlay();
    showResult();
  }

  /* ---------- Result and comparison screen ---------- */
  function showResult() {
    stopGhostReplay();
    const toast = $("challenge-toast");
    if (toast) toast.hidden = true;
    setScreen("result");
    renderResult();
  }

  function renderResult() {
    const data = currentResult;
    const host = $("screen-result");
    if (!host) return;
    host.replaceChildren();
    if (!data) { renderMenu(); return; }
    if (data.direction === "received") renderReceivedResult(host, data);
    else if (data.direction === "sent") renderSentResult(host, data);
    else renderFailedResult(host, data);
  }

  function conditionsLine(challenge) {
    const game = core.gameOf(challenge.game);
    const mode = core.modeDef(challenge.game, challenge.mode);
    return el("p", { class: "ch-conditions-line" },
      `${game.title} · ${mode.label} · ${core.TYPE_LABELS[challenge.type]} · `,
      el("span", { class: "is-mono" }, `seed ${challenge.seed}`),
      " · The same conditions apply to both players."
    );
  }

  function renderReceivedResult(host, data) {
    const challenge = data.challenge;
    const result = data.result;
    const comparison = data.comparison;
    const game = core.gameOf(challenge.game);
    const mode = core.modeDef(challenge.game, challenge.mode);
    const isTime = comparison.metric === "time";
    const yourValue = isTime
      ? (comparison.valid ? core.formatTime(result.time) : "Not finished")
      : core.formatScore(result.score);
    const theirValue = isTime ? core.formatTime(challenge.target.time) : core.formatScore(challenge.target.score);
    const headline = !comparison.valid
      ? "Run not finished"
      : comparison.outcome === "win" ? "You win!" : comparison.outcome === "tie" ? "Exact tie!" : "Challenger wins";
    const subline = !comparison.valid
      ? "A time trial needs a finished run. Your time does not count this time. Try a rematch to set a time."
      : comparison.outcome === "win"
        ? (isTime ? `You finished ${core.formatTime(Math.abs(comparison.delta))} faster.` : `You beat the score by ${core.formatScore(Math.abs(comparison.delta))} points.`)
        : comparison.outcome === "tie"
          ? "Both players finished with the same result."
          : (isTime ? `Your time was ${core.formatTime(Math.abs(comparison.delta))} slower.` : `You need ${core.formatScore(Math.abs(comparison.delta))} more points.`);

    const yourExtra = isTime ? `Score ${core.formatScore(result.score)}` : result.time > 0 ? `Time ${core.formatTime(result.time)}` : "";
    const theirExtra = isTime ? `Score ${core.formatScore(challenge.target.score)}` : challenge.target.time > 0 ? `Time ${core.formatTime(challenge.target.time)}` : "";

    const rematchChallenge = core.buildRematch(challenge, result, prefs.name);
    const rematchHint = challenge.type === "time" ? "Finish a time trial run to send a rematch." : "Score some points to send a rematch.";
    const sendRematchBtn = el("button", {
      type: "button", class: "ch-btn secondary", id: "send-rematch-btn", disabled: !rematchChallenge,
      title: rematchChallenge ? "Create a new link with your result as the target and the same seed." : rematchHint,
      onclick: () => {
        if (!rematchChallenge) { showToast(rematchHint); return; }
        const now = Date.now();
        const entry = core.makeHistoryEntry({ challenge: rematchChallenge, direction: "sent", result, at: now }, now);
        addHistoryEntry(entry, false);
        currentResult = {
          direction: "sent", challenge: rematchChallenge, result, comparison: null,
          ghost: rematchChallenge.ghost || "", ownGhost: result.ghost || "", rematchOf: challenge
        };
        renderResult();
      }
    }, "Send rematch challenge");

    host.append(el("section", { class: "ch-result" },
      el("p", { class: "ch-kicker" }, "CHALLENGE RESULT"),
      el("h1", { class: "ch-title small" }, headline),
      el("p", { class: "ch-lead" }, subline),
      conditionsLine(challenge),
      el("div", { class: "ch-compare" },
        el("div", { class: `ch-compare-card you${comparison.outcome === "win" ? " is-win" : ""}` },
          el("span", { class: "ch-compare-label" }, "You"),
          el("strong", { class: "ch-compare-value", id: "compare-your-value" }, yourValue),
          unverifiedPill(),
          yourExtra ? el("span", { class: "ch-compare-extra" }, yourExtra) : null
        ),
        el("div", { class: "ch-compare-vs", "aria-hidden": "true" }, "vs"),
        el("div", { class: `ch-compare-card them${comparison.valid && comparison.outcome === "loss" ? " is-win" : ""}` },
          el("span", { class: "ch-compare-label" }, challenge.name),
          el("strong", { class: "ch-compare-value", id: "compare-their-value" }, theirValue),
          unverifiedPill(),
          theirExtra ? el("span", { class: "ch-compare-extra" }, theirExtra) : null
        )
      ),
      el("p", { class: "ch-unverified" }, "Both scores are local and unverified. TurboGames does not store them on a server."),
      buildGhostReplay(data),
      el("div", { class: "ch-actions" },
        el("button", {
          type: "button", class: "ch-btn primary big", id: "rematch-btn",
          onclick: () => startPlay({ direction: "received", challenge })
        }, "Rematch"),
        sendRematchBtn,
        el("button", { type: "button", class: "ch-btn ghost", id: "result-menu-btn", onclick: () => { clearUrl(); incoming = null; renderMenu(); } }, "Back to challenges")
      ),
      el("p", { class: "ch-small" }, "Rematch plays the same game, mode and seed again. Send rematch challenge makes a new link with your result as the target.")
    ));
  }

  function renderSentResult(host, data) {
    const challenge = data.challenge;
    const result = data.result;
    const game = core.gameOf(challenge.game);
    const mode = core.modeDef(challenge.game, challenge.mode);
    const url = challengeHref(challenge);
    const isTime = challenge.type === "time";
    const targetValue = core.targetLabel(challenge);
    const feedback = el("p", { class: "ch-copy-feedback", id: "copy-feedback", role: "status" }, "");
    const linkInput = el("input", {
      type: "url", readonly: true, class: "ch-link-input", id: "challenge-link", value: url,
      "aria-label": "Challenge link", spellcheck: "false", autocomplete: "off"
    });
    linkInput.addEventListener("click", () => linkInput.select());
    const copyBtn = el("button", {
      type: "button", class: "ch-btn primary", id: "copy-link-btn",
      onclick: async () => {
        const ok = await copyChallengeLink(challenge, feedback);
        copyBtn.textContent = ok ? "Copied" : "Copy link";
      }
    }, "Copy link");
    const shareBtn = typeof navigator.share === "function"
      ? el("button", { type: "button", class: "ch-btn secondary", id: "share-link-btn", onclick: () => shareChallenge(challenge, feedback) }, "Share")
      : null;
    const ghostNote = challenge.ghost ? "A ghost replay of your run is included for the race." : "";

    host.append(el("section", { class: "ch-result" },
      el("p", { class: "ch-kicker" }, "CHALLENGE READY"),
      el("h1", { class: "ch-title small" }, data.rematchOf ? "Rematch challenge ready" : "Challenge ready"),
      el("p", { class: "ch-lead" }, `Send this link to a friend. They get ${game.title} · ${mode.label} · ${core.TYPE_LABELS[challenge.type]} with seed ${challenge.seed}.`),
      el("div", { class: "ch-target-card" },
        el("span", { class: "ch-compare-label" }, isTime ? "Time to beat" : "Score to beat"),
        el("strong", { class: "ch-compare-value", id: "target-value" }, targetValue),
        el("div", { class: "ch-target-meta" },
          unverifiedPill(),
          el("span", { class: "ch-compare-extra" }, `Your score ${core.formatScore(result.score)} · Your time ${core.formatTime(result.time)}`)
        ),
        ghostNote ? el("span", { class: "ch-play-pill ghost" }, "Ghost included") : null
      ),
      el("div", { class: "ch-link-box" },
        el("label", { class: "ch-field-label", for: "challenge-link" }, "Challenge link"),
        el("div", { class: "ch-link-row" }, linkInput, copyBtn, shareBtn),
        feedback
      ),
      el("p", { class: "ch-small" }, "The link contains the game, mode, seed, target and optional ghost only. It has no profile, notes, browsing history or save data."),
      buildGhostReplay(data),
      el("div", { class: "ch-actions" },
        el("button", {
          type: "button", class: "ch-btn primary big", id: "rematch-btn",
          onclick: () => startPlay({
            direction: "sent",
            draft: { game: challenge.game, mode: challenge.mode, type: challenge.type, seed: challenge.seed, name: prefs.name || challenge.name }
          })
        }, "Rematch"),
        el("button", { type: "button", class: "ch-btn ghost", id: "result-menu-btn", onclick: () => { clearUrl(); renderMenu(); } }, "New challenge")
      ),
      el("p", { class: "ch-small" }, "Rematch plays the same game, mode and seed again. Your new result makes a new link.")
    ));
  }

  function renderFailedResult(host, data) {
    const draft = data.draft;
    const game = core.gameOf(draft.game);
    const mode = core.modeDef(draft.game, draft.mode);
    const failTitle = draft.type === "time" ? "No time to share yet" : "No score to share yet";
    const failText = draft.type === "time"
      ? "This is a time trial challenge, but the run did not finish. Finish the race to set a time for your friend to beat."
      : "This challenge needs a score above 0. Play a little longer, then end the attempt or finish the run.";
    host.append(el("section", { class: "ch-result" },
      el("p", { class: "ch-kicker" }, "CHALLENGE NOT READY"),
      el("h1", { class: "ch-title small" }, failTitle),
      el("p", { class: "ch-lead" }, failText),
      el("p", { class: "ch-conditions-line" }, `${game.title} · ${mode.label} · ${core.TYPE_LABELS[draft.type]} · seed ${draft.seed}`),
      el("div", { class: "ch-target-card" },
        el("span", { class: "ch-compare-label" }, "Your run"),
        el("strong", { class: "ch-compare-value" }, draft.type === "time" ? "Not finished" : core.formatScore(data.result.score)),
        el("div", { class: "ch-target-meta" }, unverifiedPill(), el("span", { class: "ch-compare-extra" }, `Score ${core.formatScore(data.result.score)}`))
      ),
      el("div", { class: "ch-actions" },
        el("button", {
          type: "button", class: "ch-btn primary big", id: "rematch-btn",
          onclick: () => startPlay({ direction: "sent", draft })
        }, "Try again"),
        el("button", { type: "button", class: "ch-btn ghost", id: "result-menu-btn", onclick: () => renderMenu() }, "Change challenge")
      )
    ));
  }

  /* ---------- Ghost replay viewer ---------- */
  function buildGhostReplay(data) {
    const challenge = data.challenge;
    const gameId = challenge ? challenge.game : data.draft && data.draft.game;
    const game = core.gameOf(gameId);
    if (!game || !game.ghost) return null;
    const tracks = [];
    if (data.direction === "received") {
      if (data.ghost) {
        const parsed = core.decodeGhost(data.ghost);
        if (parsed && parsed.samples.length) tracks.push({ label: challenge.name || "Challenger", color: "#6ee7f2", samples: parsed.samples });
      }
      if (data.ownGhost) {
        const parsed = core.decodeGhost(data.ownGhost);
        if (parsed && parsed.samples.length) tracks.push({ label: "You", color: "#d6ff64", samples: parsed.samples });
      }
    } else {
      const code = data.ghost || data.ownGhost;
      if (code) {
        const parsed = core.decodeGhost(code);
        if (parsed && parsed.samples.length) tracks.push({ label: "Your ghost", color: "#d6ff64", samples: parsed.samples });
      }
    }
    if (!tracks.length) return null;
    const canvas = el("canvas", { class: "ch-ghost-canvas", width: 720, height: 450, "aria-label": "Ghost replay path" });
    const toggle = el("button", { type: "button", class: "ch-btn ghost small", id: "ghost-replay-btn" }, "Watch ghost replay");
    const stage = el("div", { class: "ch-ghost-stage", id: "challenge-ghost-stage", hidden: true }, canvas);
    const wrap = el("div", { class: "ch-ghost" },
      el("div", { class: "ch-ghost-head" },
        el("div", {},
          el("strong", {}, "Ghost replay"),
          el("span", { class: "ch-small" }, "A replay of the race path. It is only a visual guide.")
        ),
        toggle
      ),
      el("div", { class: "ch-ghost-legend" }, tracks.map(track =>
        el("span", {}, el("i", { style: { background: track.color } }), track.label))),
      stage
    );
    let raf = 0;
    const ctx = canvas.getContext ? canvas.getContext("2d") : null;
    const sx = 720 / 960;
    const sy = 450 / 600;
    const duration = Math.max(...tracks.map(track => track.samples[track.samples.length - 1].t), 0.5) + 0.4;
    function draw(time) {
      if (!ctx) return;
      ctx.fillStyle = "#0d131d";
      ctx.fillRect(0, 0, 720, 450);
      ctx.strokeStyle = "#ffffff12";
      ctx.lineWidth = 1;
      for (let x = 0; x <= 960; x += 120) { ctx.beginPath(); ctx.moveTo(x * sx, 0); ctx.lineTo(x * sx, 450); ctx.stroke(); }
      for (let y = 0; y <= 600; y += 100) { ctx.beginPath(); ctx.moveTo(0, y * sy); ctx.lineTo(720, y * sy); ctx.stroke(); }
      for (const track of tracks) {
        const samples = track.samples;
        ctx.strokeStyle = track.color + "66";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < samples.length; i += 1) {
          const px = samples[i].x * sx, py = samples[i].y * sy;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        let index = 0;
        while (index + 1 < samples.length && samples[index + 1].t <= time) index += 1;
        const sample = samples[Math.min(index, samples.length - 1)];
        ctx.fillStyle = track.color;
        ctx.beginPath();
        ctx.arc(sample.x * sx, sample.y * sy, 8, 0, 7);
        ctx.fill();
        ctx.strokeStyle = "#0b1018";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sample.x * sx, sample.y * sy);
        ctx.lineTo(sample.x * sx + Math.cos(sample.angle) * 15, sample.y * sy + Math.sin(sample.angle) * 15);
        ctx.stroke();
      }
      ctx.fillStyle = "#9cb0c9";
      ctx.font = "700 12px 'Trebuchet MS', sans-serif";
      ctx.fillText(`t = ${Math.min(time, duration - 0.4).toFixed(1)} s`, 14, 22);
    }
    function loop(now) {
      if (!stage.hidden) {
        const startedAt = loop.startedAt || (loop.startedAt = now);
        draw(((now - startedAt) / 1000) % duration);
        raf = requestAnimationFrame(loop);
      }
    }
    toggle.addEventListener("click", () => {
      const show = stage.hidden;
      stage.hidden = !show;
      toggle.textContent = show ? "Hide ghost replay" : "Watch ghost replay";
      if (show) {
        draw(0);
        loop.startedAt = 0;
        raf = requestAnimationFrame(loop);
      } else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    });
    ghostReplayStop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      loop.startedAt = 0;
    };
    return wrap;
  }

  /* ---------- History screen ---------- */
  function outcomeText(entry) {
    if (entry.direction === "sent") return "Target sent";
    if (!entry.valid) return "Run not finished";
    if (entry.outcome === "win") return "You won";
    if (entry.outcome === "tie") return "Tie";
    return "Challenger won";
  }
  function renderHistory() {
    cleanupPlay();
    stopGhostReplay();
    setScreen("history");
    const host = $("screen-history");
    if (!host) return;
    host.replaceChildren();
    const list = el("div", { class: "ch-history-list" });
    for (const entry of history) {
      const challenge = entry.challenge;
      const game = core.gameOf(challenge.game);
      const mode = core.modeDef(challenge.game, challenge.mode);
      const received = entry.direction === "received";
      const card = el("article", { class: "ch-history-card" },
        el("div", { class: "ch-history-head" },
          el("div", { class: "ch-history-badges" },
            el("span", { class: `ch-direction ${received ? "received" : "sent"}` }, received ? "Received" : "Sent"),
            el("span", { class: `ch-outcome ${entry.outcome}${entry.valid ? "" : " invalid"}` }, outcomeText(entry)),
            challenge.replyTo ? el("span", { class: "ch-play-pill ghost" }, "Rematch") : null,
            challenge.ghost ? el("span", { class: "ch-play-pill ghost" }, "Ghost") : null
          ),
          el("span", { class: "ch-history-date" }, core.formatDate(entry.at))
        ),
        el("h3", {}, `${game.title} · ${mode.label}`),
        el("p", { class: "ch-history-conditions" },
          `${core.TYPE_LABELS[challenge.type]} · `, el("span", { class: "is-mono" }, `seed ${challenge.seed}`),
          ` · ${challenge.type === "time" ? "Time to beat" : "Score to beat"}: ${core.targetLabel(challenge)}`),
        el("div", { class: "ch-history-result" },
          el("span", {}, received ? `From ${challenge.name}` : "Sent to a friend"),
          el("span", {}, el("strong", {}, `Your result: ${core.resultValueLabel(challenge, entry.result)}`), " ", unverifiedPill())
        ),
        el("div", { class: "ch-history-actions" },
          el("button", {
            type: "button", class: "ch-btn primary small history-rematch-btn",
            onclick: () => {
              if (received) startPlay({ direction: "received", challenge });
              else startPlay({ direction: "sent", draft: { game: challenge.game, mode: challenge.mode, type: challenge.type, seed: challenge.seed, name: prefs.name || challenge.name } });
            }
          }, "Rematch"),
          received ? null : el("button", {
            type: "button", class: "ch-btn ghost small history-copy-btn",
            onclick: async event => {
              const button = event.currentTarget;
              const ok = await copyChallengeLink(challenge);
              if (ok && button) button.textContent = "Copied";
            }
          }, "Copy link")
        )
      );
      list.append(card);
    }
    host.append(el("section", { class: "ch-history-screen" },
      el("p", { class: "ch-kicker" }, "LOCAL ONLY · NEVER UPLOADED"),
      el("h1", { class: "ch-title small" }, "Challenge history"),
      el("p", { class: "ch-lead" }, "Every challenge you sent or received in this browser. History and records stay on this device."),
      el("div", { class: "ch-actions" },
        el("button", { type: "button", class: "ch-btn ghost", id: "history-back-btn", onclick: renderMenu }, "Back to menu"),
        history.length ? el("button", {
          type: "button", class: "ch-btn ghost", id: "history-clear-btn",
          onclick: async () => {
            const ok = await confirmDialog({ title: "Clear challenge history?", text: "This removes the saved challenge list from this browser. Personal records stay.", confirmLabel: "Clear history" });
            if (!ok) return;
            history = [];
            persistHistory();
            renderHistory();
            requestAnimationFrame(() => focusHeading($("screen-history")));
            showToast("Challenge history cleared.");
          }
        }, "Clear history") : null
      ),
      history.length ? list : el("p", { class: "ch-empty" }, "No challenges yet. Start one from the menu or open a challenge link from a friend."),
      buildRecordsBlock()
    ));
  }

  /* ---------- Invalid link screen ---------- */
  function showInvalid(reason) {
    cleanupPlay();
    stopGhostReplay();
    setScreen("invalid");
    const host = $("screen-invalid");
    if (!host) return;
    const text = String(reason || "").trim();
    const generic = !text || /^This challenge link is not valid\.?$/i.test(text);
    const detail = generic ? "The link is incomplete or damaged. Ask your friend to copy the whole link again." : text;
    host.replaceChildren(el("section", { class: "ch-invalid" },
      el("p", { class: "ch-kicker" }, "CHALLENGE LINK"),
      el("h1", { class: "ch-title small" }, "This challenge link is not valid"),
      el("p", { class: "ch-lead" }, detail),
      el("p", { class: "ch-small" }, "No game was opened and no data was used. Ask your friend to copy the link again."),
      el("div", { class: "ch-actions" },
        el("button", { type: "button", class: "ch-btn primary big", id: "invalid-menu-btn", onclick: renderMenu }, "Open challenge menu"),
        el("a", { class: "ch-btn ghost", href: "index.html" }, "Back to TurboGames")
      )
    ));
  }

  /* ---------- URL and boot ---------- */
  function readCode() {
    const hash = location.hash || "";
    if (hash.startsWith("#c=")) return hash.slice(3);
    try {
      const query = new URLSearchParams(location.search);
      if (query.has("c")) return query.get("c") || "";
    } catch { /* Ignore malformed URLs. */ }
    return null;
  }
  function clearUrl() {
    try { window.history.replaceState(null, "", location.pathname); } catch { /* History API can be blocked. */ }
  }
  function openCode(code) {
    const decoded = core.decodeChallenge(code);
    cleanupPlay();
    stopGhostReplay();
    if (decoded.ok) {
      // Keep the link in the address bar until the challenge is accepted or
      // declined, so a refresh reopens the incoming challenge.
      incoming = decoded.challenge;
      showIncoming(incoming);
    } else {
      clearUrl();
      incoming = null;
      showInvalid(decoded.reason);
    }
  }

  const historyButton = $("challenge-history-btn");
  if (historyButton) historyButton.addEventListener("click", () => {
    if (screen === "history") renderMenu();
    else if (screen !== "play") {
      if (screen === "incoming") clearUrl();
      renderHistory();
    }
  });
  window.addEventListener("hashchange", () => {
    const code = readCode();
    if (code === null) {
      if (screen === "incoming") { incoming = null; renderMenu(); }
      return;
    }
    openCode(code);
  });

  const initialCode = readCode();
  if (initialCode !== null) openCode(initialCode);
  else renderMenu();
})();
