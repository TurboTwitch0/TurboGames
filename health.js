/* Game Health dashboard. Reads the generated window.TURBO_GAME_HEALTH object.
   This file and game-health-data.js load only on health.html. */
(function () {
  "use strict";
  const D = window.TURBO_GAME_HEALTH;
  const $ = id => document.getElementById(id);
  const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const STATUS_ORDER = ["working", "partially_working", "slow_loading", "incompatible_device", "unavailable", "untested"];
  const COMPAT_FIELDS = ["keyboard", "mobile", "controller", "saves", "fullscreen"];
  const COMPAT_LABELS = { supported: "Supported", limited: "Limited", not_detected: "Not detected", untested: "Untested" };
  const COMPAT_FIELD_LABELS = { keyboard: "Keyboard", mobile: "Mobile", controller: "Controller", saves: "Saves", fullscreen: "Fullscreen" };
  const CATEGORY_LABELS = { games: "Game", emulator: "Emulator", flash: "Flash", apps: "Tool", misc: "Other" };
  const PAGE_SIZE = 24;
  const METHOD_LABELS = {
    browser: "Browser setup", startup: "Startup time", download: "Download size", gameplay: "Gameplay proof",
    controller: "Controller data", batches: "Batches and limits"
  };

  const summaryEl = $("health-summary");
  const resultsEl = $("health-results");
  const emptyEl = $("health-empty");
  const moreEl = $("health-more");
  const countEl = $("health-results-count");
  const dialogEl = $("health-dialog");
  const dialogBody = $("health-dialog-body");
  const dialogTitle = $("health-dialog-title");
  const controls = {
    q: $("health-query"), status: $("health-status"), engine: $("health-engine"), keyboard: $("health-keyboard"),
    mobile: $("health-mobile"), controller: $("health-controller"), saves: $("health-saves"),
    fullscreen: $("health-fullscreen"), issues: $("health-issues"), sort: $("health-sort")
  };

  if (!D || !Array.isArray(D.entries)) {
    countEl.textContent = "Health data could not be loaded. Run tools/build-health.cjs to generate game-health-data.js.";
    resultsEl.innerHTML = "";
    return;
  }

  const labels = D.statusLabels || {};
  const statuses = STATUS_ORDER.filter(s => labels[s]);
  for (const key of Object.keys(labels)) if (!statuses.includes(key)) statuses.push(key);
  const descriptions = D.statusDescriptions || {};
  const entries = D.entries;
  const total = entries.length;
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const engineNames = Object.keys(D.summary.engines || {}).sort((a, b) => (D.summary.engines[b] || 0) - (D.summary.engines[a] || 0) || a.localeCompare(b));
  const state = { q: "", status: "", engine: "", keyboard: "", mobile: "", controller: "", saves: "", fullscreen: "", issues: false, sort: "status", limit: PAGE_SIZE, game: "" };
  let filtered = entries;
  const searchIndex = new Map(entries.map(entry => [entry.id, [
    entry.title, entry.id, entry.engine, entry.category, labels[entry.status] || entry.status, (entry.knownIssues || []).join(" ")
  ].join(" ").toLowerCase()]));

  function fmtNumber(n) { return Number(n || 0).toLocaleString("en-US"); }
  function fmtBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return "Not measured";
    if (n < 1024) return Math.round(n) + " B";
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
    return (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + " MB";
  }
  function downloadText(entry) {
    if (entry.downloadBytes == null || entry.downloadBytes <= 0) return "Not measured";
    return (entry.downloadBytesComplete ? "" : "At least ") + fmtBytes(entry.downloadBytes);
  }
  function fmtStartup(entry) {
    if (entry.startupTimedOut) return "Still loading at limit";
    if (entry.startupMs == null) return "Not measured";
    return entry.startupMs >= 2000 ? (entry.startupMs / 1000).toFixed(1) + " s" : Math.round(entry.startupMs) + " ms";
  }
  function fmtDate(value) {
    if (!value) return "Not tested";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "Not tested";
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }
  function fmtDateTime(value) {
    if (!value) return "Not tested yet";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "Not tested yet";
    return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });
  }
  function yesNo(value) { return value === true ? "Yes" : value === false ? "No" : "Not tested"; }
  function compatLabel(value) { return COMPAT_LABELS[value] || value || "Untested"; }
  function categoryLabel(category) { return CATEGORY_LABELS[category] || "Entry"; }
  function pct(count) { return total ? ((count / total) * 100).toFixed(1) + "%" : "0%"; }

  function validValue(value, list) { return list.includes(value) ? value : ""; }

  function readUrl() {
    const p = new URLSearchParams(location.search);
    state.q = (p.get("q") || "").slice(0, 100);
    state.status = validValue(p.get("status") || "", statuses);
    state.engine = engineNames.includes(p.get("engine") || "") ? p.get("engine") : "";
    for (const field of COMPAT_FIELDS) {
      state[field] = validValue(p.get(field) || "", ["supported", "limited", "not_detected", "untested"]);
      if (field === "keyboard" && state[field] === "limited") state[field] = "";
      if (field !== "mobile" && state[field] === "limited") state[field] = "";
    }
    state.issues = p.get("issues") === "1";
    const sorts = ["status", "name", "verified", "startup", "download", "issues"];
    state.sort = sorts.includes(p.get("sort") || "") ? p.get("sort") : "status";
    state.limit = PAGE_SIZE;
    state.game = p.get("game") || "";
  }

  function writeUrl() {
    const url = new URL(location.href);
    for (const key of ["q", "status", "engine", "keyboard", "mobile", "controller", "saves", "fullscreen", "issues", "sort", "game"]) url.searchParams.delete(key);
    if (state.q.trim()) url.searchParams.set("q", state.q.trim());
    if (state.status) url.searchParams.set("status", state.status);
    if (state.engine) url.searchParams.set("engine", state.engine);
    for (const field of COMPAT_FIELDS) if (state[field]) url.searchParams.set(field, state[field]);
    if (state.issues) url.searchParams.set("issues", "1");
    if (state.sort !== "status") url.searchParams.set("sort", state.sort);
    if (state.game) url.searchParams.set("game", state.game);
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }

  function syncControls() {
    controls.q.value = state.q;
    controls.status.value = state.status;
    controls.engine.value = state.engine;
    for (const field of COMPAT_FIELDS) controls[field].value = state[field];
    controls.issues.checked = state.issues;
    controls.sort.value = state.sort;
    for (const button of summaryEl.querySelectorAll(".health-stat")) button.setAttribute("aria-pressed", String(button.dataset.status === state.status));
  }

  function populateControls() {
    controls.status.innerHTML = '<option value="">All statuses</option>' + statuses.map(s =>
      `<option value="${esc(s)}">${esc(labels[s])} (${fmtNumber(D.summary.statuses[s])})</option>`).join("");
    controls.engine.innerHTML = '<option value="">All engines</option>' + engineNames.map(name =>
      `<option value="${esc(name)}">${esc(name)} (${fmtNumber(D.summary.engines[name])})</option>`).join("");
    for (const field of COMPAT_FIELDS) {
      const allowed = field === "mobile" ? ["supported", "limited", "not_detected", "untested"] : ["supported", "not_detected", "untested"];
      if (field === "controller") {
        // Controller support comes from the verified Big Screen library, so it is supported or untested.
      }
      controls[field].innerHTML = '<option value="">Any</option>' + allowed.map(v => `<option value="${v}">${compatLabel(v)}</option>`).join("");
    }
  }

  function renderSummary() {
    const s = D.summary;
    summaryEl.innerHTML = statuses.map(status => {
      const count = s.statuses[status] || 0;
      return `<button type="button" class="health-stat" data-status="${esc(status)}" aria-pressed="false" title="Filter by ${esc(labels[status])}">
        <span class="health-stat-top"><span class="health-stat-dot" aria-hidden="true"></span>${esc(labels[status])}</span>
        <strong>${fmtNumber(count)}</strong>
        <small><b>${pct(count)}</b> of ${fmtNumber(total)} catalog entries</small>
      </button>`;
    }).join("");
    $("health-updated").textContent = "Updated " + fmtDateTime(D.generatedAt);
    $("health-coverage").textContent = `${fmtNumber(s.tested)} browser-checked · ${fmtNumber(s.untested)} untested` +
      (s.catalogKnownUnavailable ? ` · ${fmtNumber(s.catalogKnownUnavailable)} catalog-known unavailable` : "");
    $("health-coverage").title = "Only entries with a recorded browser check count as tested. Untested entries are not failures.";
  }

  function renderDefinitions() {
    $("health-definitions").innerHTML = statuses.map(status =>
      `<article class="health-def" data-status="${esc(status)}">
        <h4>${esc(labels[status])}<span>${pct(D.summary.statuses[status] || 0)}</span></h4>
        <p>${esc(descriptions[status] || "")}</p>
      </article>`).join("");
    const method = D.methodology || {};
    $("health-method-grid").innerHTML = Object.keys(method).map(key =>
      `<article class="health-method-item"><h3>${esc(METHOD_LABELS[key] || key)}</h3><p>${esc(method[key])}</p></article>`).join("") +
      `<article class="health-method-item"><h3>Untested entries</h3><p>An entry with no recorded browser check stays untested. We do not infer working, slow or incompatible results from the catalog or from another game.</p></article>`;
  }

  function filterEntries() {
    const tokens = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    filtered = entries.filter(entry => {
      if (state.status && entry.status !== state.status) return false;
      if (state.engine && entry.engine !== state.engine) return false;
      for (const field of COMPAT_FIELDS) if (state[field] && entry[field] !== state[field]) return false;
      if (state.issues && !(entry.knownIssues || []).length) return false;
      if (tokens.length) {
        const hay = searchIndex.get(entry.id) || "";
        if (!tokens.every(token => hay.includes(token))) return false;
      }
      return true;
    });
    const byStatus = (a, b) => statuses.indexOf(a.status) - statuses.indexOf(b.status) || a.title.localeCompare(b.title);
    const sorters = {
      status: byStatus,
      name: (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
      verified: (a, b) => {
        if (Boolean(a.lastVerified) !== Boolean(b.lastVerified)) return a.lastVerified ? -1 : 1;
        return String(b.lastVerified || "").localeCompare(String(a.lastVerified || "")) || a.title.localeCompare(b.title);
      },
      startup: (a, b) => {
        const av = a.startupMs == null ? Infinity : a.startupMs, bv = b.startupMs == null ? Infinity : b.startupMs;
        return av - bv || a.title.localeCompare(b.title);
      },
      download: (a, b) => (Number(b.downloadBytes || -1) - Number(a.downloadBytes || -1)) || a.title.localeCompare(b.title),
      issues: (a, b) => (b.knownIssues || []).length - (a.knownIssues || []).length || byStatus(a, b)
    };
    filtered.sort(sorters[state.sort] || byStatus);
  }

  function compatBadges(entry) {
    return `<div class="health-compat" aria-label="Compatibility">` + COMPAT_FIELDS.map(field => {
      const value = entry[field] || "untested";
      return `<span class="health-compat-item" data-value="${esc(value)}"><i aria-hidden="true"></i><b>${COMPAT_FIELD_LABELS[field]}</b> ${esc(compatLabel(value))}</span>`;
    }).join("") + `</div>`;
  }

  function proofText(entry) {
    if (!entry.tested) {
      return entry.catalogKnown
        ? "Marked unavailable from the catalog source record. No fresh browser check yet."
        : "No browser check yet. This is not a failure.";
    }
    if (entry.status === "unavailable") return "The original game files were unavailable during the browser check.";
    if (entry.status === "incompatible_device") return "A required browser or device feature was not available in the test browser.";
    if (entry.status === "slow_loading") return entry.startupTimedOut ? "Still loading when the check reached its time limit." : "The game opened, but startup took 20 seconds or more.";
    if (entry.gameplayStarted && entry.correctGameOpened) return "The correct game opened and input confirmed gameplay started.";
    if (entry.gameplayStarted) return "Input confirmed gameplay, but the player title did not match the catalog title.";
    if (entry.opened) return "The game opened, but the check did not confirm gameplay.";
    return "The game did not open in the player during the last check.";
  }

  function issuePreview(entry) {
    const issues = entry.knownIssues || [];
    if (!issues.length) return "";
    return `<div class="health-card-issues">
      <strong>Known issues (${issues.length})</strong>
      <ul>${issues.slice(0, 2).map(issue => `<li>${esc(issue)}</li>`).join("")}</ul>
      ${issues.length > 2 ? `<p class="health-more-issues">+${issues.length - 2} more in details</p>` : ""}
    </div>`;
  }

  function cardHtml(entry) {
    const status = entry.status;
    const art = entry.image
      ? `<span class="health-art-fallback" aria-hidden="true">${esc((entry.title || "?").trim().charAt(0).toUpperCase())}</span><img src="${esc(entry.image)}" alt="" width="62" height="62" loading="lazy" decoding="async" onerror="this.remove()" />`
      : `<span class="health-art-fallback" aria-hidden="true">${esc((entry.title || "?").trim().charAt(0).toUpperCase())}</span>`;
    return `<article class="health-card" data-status="${esc(status)}" data-id="${esc(entry.id)}">
      <div class="health-card-head">
        <div class="health-card-art" aria-hidden="true">${art}</div>
        <div class="health-card-title">
          <div class="health-card-tags">
            <span class="health-status" data-status="${esc(status)}">${esc(labels[status] || status)}</span>
            <span class="health-card-cat">${esc(categoryLabel(entry.category))}</span>
          </div>
          <h3>${esc(entry.title)}</h3>
          <code>${esc(entry.id)}</code>
        </div>
      </div>
      <div class="health-card-facts">
        <span><b>Engine</b>${esc(entry.engine)}</span>
        <span><b>Last verified</b>${esc(entry.lastVerified ? fmtDate(entry.lastVerified) : "Not tested")}</span>
        <span><b>Startup</b>${esc(fmtStartup(entry))}</span>
        <span><b>Download size</b>${esc(downloadText(entry))}</span>
      </div>
      ${compatBadges(entry)}
      <p class="health-card-proof">${esc(proofText(entry))}</p>
      ${issuePreview(entry)}
      <div class="health-card-foot">
        <span>${entry.tested ? "Checked " + esc(fmtDate(entry.lastVerified)) : "No browser check yet"}</span>
        <button type="button" class="health-detail-button" data-open="${esc(entry.id)}" aria-label="Details and troubleshooting for ${esc(entry.title)}">Details &amp; troubleshooting →</button>
      </div>
    </article>`;
  }

  const FILTER_CHIP_LABELS = {
    q: "Search", status: "Status", engine: "Engine", keyboard: "Keyboard", mobile: "Mobile",
    controller: "Controller", saves: "Saves", fullscreen: "Fullscreen", issues: "Known issues"
  };

  function renderActiveFilters() {
    const host = $("health-active-filters");
    host.textContent = "";
    const add = (key, text) => {
      const chip = document.createElement("span");
      chip.className = "health-chip";
      chip.append(document.createTextNode(text));
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("aria-label", "Remove filter " + text);
      btn.textContent = "×";
      btn.addEventListener("click", () => {
        state[key] = key === "issues" ? false : "";
        state.limit = PAGE_SIZE;
        syncControls();
        applyFilters();
      });
      chip.append(btn);
      host.append(chip);
    };
    if (state.q.trim()) add("q", "Search: " + state.q.trim());
    if (state.status) add("status", "Status: " + (labels[state.status] || state.status));
    if (state.engine) add("engine", "Engine: " + state.engine);
    for (const field of COMPAT_FIELDS) if (state[field]) add(field, COMPAT_FIELD_LABELS[field] + ": " + compatLabel(state[field]));
    if (state.issues) add("issues", "Has known issues");
  }

  function renderResults() {
    const shown = filtered.slice(0, state.limit);
    resultsEl.innerHTML = shown.map(cardHtml).join("");
    emptyEl.hidden = filtered.length !== 0;
    const noun = filtered.length === 1 ? "entry" : "entries";
    countEl.textContent = filtered.length === total
      ? `Showing ${fmtNumber(shown.length)} of ${fmtNumber(total)} ${noun}`
      : `Showing ${fmtNumber(shown.length)} of ${fmtNumber(filtered.length)} matching ${noun} · ${fmtNumber(total)} in catalog`;
    const remaining = filtered.length - shown.length;
    moreEl.hidden = remaining <= 0;
    moreEl.textContent = remaining > 0 ? `Show ${fmtNumber(Math.min(PAGE_SIZE, remaining))} more ${remaining === 1 ? "entry" : "entries"} (${fmtNumber(remaining)} remaining)` : "";
    renderActiveFilters();
  }

  function applyFilters() {
    filterEntries();
    renderResults();
    writeUrl();
  }

  function resetFilters() {
    for (const key of ["q", "status", "engine", "keyboard", "mobile", "controller", "saves", "fullscreen"]) state[key] = "";
    state.issues = false;
    state.sort = "status";
    state.limit = PAGE_SIZE;
    syncControls();
    applyFilters();
  }

  function engineTip(engine) {
    const text = String(engine || "");
    if (text.startsWith("EmulatorJS")) return "Press Play on the launch screen, then click or tap the emulator screen. The launch screen lists the key map; touch devices show a virtual gamepad.";
    if (text.startsWith("Flash")) return "Flash runs through Ruffle. Click the movie once to focus it, then use the mouse, arrow keys and Space. Some old add-on files may be missing.";
    if (text === "Unity WebGL") return "Wait for the Unity data files to download, click inside the game frame, then press Enter or Space to pass the title screen.";
    if (text === "Godot" || text === "GameMaker") return "Wait for the engine data files, click inside the game once to give it focus, then try Enter, Space or the arrow keys.";
    if (text === "OpenFL") return "Click inside the game once to give it focus, then use the mouse or keyboard shown on screen.";
    if (text === "Scratch") return "Click inside the game to focus it, then press the green flag or use the keyboard controls.";
    if (text === "Clickteam") return "Click inside the game once, then use the mouse or keyboard. On touch screens, tap the game area to focus it.";
    if (text === "Construct") return "Wait for the layout to render, click or tap inside the game, then use its on-screen controls.";
    if (text === "RPG Maker") return "Click inside the game frame, then use the arrow keys and Enter or Z to move through menus.";
    if (text === "External link") return "This entry opens an official page or external destination rather than a local game file.";
    if (text.startsWith("TurboGames")) return "Click Start or Play inside the game, then use the controls shown on screen. This local title has no third-party host.";
    return "Click inside the game frame first, then try Enter, Space, the arrow keys or WASD. Some games need a click on a visible Start or Play button.";
  }

  function troubleshootingSteps(entry) {
    const steps = [];
    const add = text => { if (text && !steps.includes(text)) steps.push(text); };
    if (!entry.tested) {
      add("Open the game and wait for the player to show its launch screen. No browser check has been recorded for this entry yet, so the fields above may be unknown.");
    } else if (entry.status === "unavailable") {
      add("The original game files are unavailable. Use Open game to see whether the player offers an official page or another edition.");
    } else if (entry.status === "incompatible_device") {
      add("This title needs a browser or device feature the test browser did not provide. Use a current desktop Chrome, Edge or Firefox with hardware acceleration enabled, then try again.");
    } else if (entry.status === "slow_loading") {
      add("The game opened slowly or was still loading at the time limit. Keep the tab open on a stable connection and use Try again; large engine files are downloaded only on the first open.");
    } else if (entry.status === "partially_working") {
      add(entry.opened ? "The game opened, but the check did not confirm gameplay. Click inside the game frame, press Enter or Space, and look for a visible Start, Play or New Game control." : "The player did not open the game during the last check. Use Try again, disable strict blockers for this site, then reload.");
    } else {
      add("The last check opened the correct game and confirmed gameplay from input. If input feels unresponsive, click inside the game frame once, then repeat the key or pointer action.");
    }
    add(engineTip(entry.engine));
    if (entry.tested && entry.keyboard === "not_detected") add("Keyboard input did not change the game in the short check. The game may be mouse- or touch-only, or it may need one click inside the frame before keys reach it.");
    if (entry.tested && entry.mobile === "limited") add("The game opened on the mobile check, but touch input did not confirm gameplay. Turn the phone sideways or try a desktop browser.");
    if (entry.tested && entry.mobile === "not_detected") add("The game did not open during the mobile check. Try a desktop browser or reload on a stable connection.");
    if (entry.mobile === "untested") add("No mobile check is recorded yet. If you are on a phone and the game needs a keyboard, connect one or switch to a desktop.");
    if (entry.controller === "untested") add("Controller support is untested for this title. Verified controller support is listed only for the Big Screen controller library.");
    else if (entry.controller === "supported") add("Controller support comes from the existing Big Screen verified library. Connect the controller, press a button so the browser sees it, then open Big Screen Mode from Turbo Hub.");
    if (entry.tested && entry.saves === "not_detected") add("No save write was observed during the short check. Many games only save at a checkpoint or from their own Save control; use the player Save control or Save Manager in Turbo Hub.");
    if (entry.tested && entry.fullscreen === "not_detected") add("The fullscreen button did not enter browser fullscreen during the check. Open the game in its own tab or use your browser’s fullscreen command.");
    if ((entry.knownIssues || []).length) add("Read the known issues above first. A failed optional request can break one mode while the main game still opens.");
    add("If the problem remains, open the game in its own tab and retry once. Include the game ID from this page if you report the issue.");
    return steps.slice(0, 7);
  }

  function evidenceHtml(entry) {
    const evidence = entry.evidence || {};
    const rows = [];
    for (const device of ["desktop", "mobile"]) {
      const run = evidence[device];
      if (!run) continue;
      const label = device === "desktop" ? "Desktop browser check" : "Mobile browser check";
      const details = [];
      if (run.inputEvidence) details.push("Input evidence: " + run.inputEvidence);
      if (run.titleShown) details.push("Player title shown: " + run.titleShown);
      if (run.recoveryText) details.push("Player message: " + run.recoveryText);
      if ((run.notes || []).length) details.push("Notes: " + run.notes.join(" "));
      rows.push(`<li><b>${esc(label)} · ${esc(fmtDateTime(run.checkedAt))}</b>${esc(details.join(" ") || "Browser check recorded.")}</li>`);
    }
    return rows.length ? `<ul class="health-evidence">${rows.join("")}</ul>` : `<p>No browser evidence is recorded for this entry yet.</p>`;
  }

  function openDetail(id, updateUrl = true) {
    const entry = byId.get(id);
    if (!entry) return;
    state.game = id;
    const issues = entry.knownIssues || [];
    const fields = [
      ["Engine", entry.engine],
      ["Verified gameplay status", labels[entry.status] || entry.status, descriptions[entry.status] || ""],
      ["Last verified", entry.tested ? fmtDate(entry.lastVerified) : "Not tested", entry.lastVerified ? fmtDateTime(entry.lastVerified) : "No browser check recorded"],
      ["Startup time", fmtStartup(entry), entry.startupMs != null ? Math.round(entry.startupMs) + " ms measured to game surface" : (entry.startupTimedOut ? "Reached the check time limit" : "Available after a check")],
      ["Download size", downloadText(entry), entry.downloadBytes != null ? (entry.downloadBytesComplete ? "Sum of declared response sizes" : "Lower bound: some responses had no declared size") : "Not measured"],
      ["Correct game opened", yesNo(entry.correctGameOpened)],
      ["Gameplay started", yesNo(entry.gameplayStarted)],
      ["Keyboard", compatLabel(entry.keyboard)],
      ["Mobile", compatLabel(entry.mobile)],
      ["Controller", compatLabel(entry.controller), entry.controllerEvidence || "Only the existing verified Big Screen controller library is marked supported."],
      ["Save support", compatLabel(entry.saves)],
      ["Fullscreen", compatLabel(entry.fullscreen)]
    ];
    const steps = troubleshootingSteps(entry);
    dialogTitle.textContent = entry.title;
    dialogBody.innerHTML = `
      <div class="health-detail-top">
        <span class="health-status" data-status="${esc(entry.status)}">${esc(labels[entry.status] || entry.status)}</span>
        <span class="health-card-cat">${esc(categoryLabel(entry.category))}</span>
        <code class="health-detail-id">${esc(entry.id)}</code>
      </div>
      <dl class="health-detail-grid">
        ${fields.map(([label, value, note]) => `<div class="health-detail-field"><dt>${esc(label)}</dt><dd>${esc(value)}${note ? `<small>${esc(note)}</small>` : ""}</dd></div>`).join("")}
      </dl>
      <section class="health-detail-block" aria-label="Known issues">
        <h3>Known issues</h3>
        ${issues.length
          ? `<ul class="health-detail-issues">${issues.map(issue => `<li>${esc(issue)}</li>`).join("")}</ul>`
          : `<ul class="health-detail-issues is-clean"><li>No known issues recorded${entry.tested ? " in the last browser check." : " — this entry has not been browser-checked yet."}</li></ul>`}
      </section>
      <section class="health-detail-block" aria-label="Evidence">
        <h3>Check evidence</h3>
        ${evidenceHtml(entry)}
      </section>
      <section class="health-detail-block" aria-label="Troubleshooting">
        <h3>Troubleshooting steps</h3>
        <ol class="health-steps">${steps.map(step => `<li>${esc(step)}</li>`).join("")}</ol>
      </section>
      <div class="health-detail-actions">
        <a class="health-primary-link" href="./?play=${encodeURIComponent(entry.id)}">Open game ↗</a>
        <button class="health-secondary-link" type="button" data-copy-link>Copy link to this entry</button>
        <span class="health-copy-status" role="status" aria-live="polite" data-copy-status></span>
      </div>`;
    const copyBtn = dialogBody.querySelector("[data-copy-link]");
    if (copyBtn) copyBtn.addEventListener("click", async () => {
      const url = new URL(location.href);
      url.search = "";
      url.hash = "";
      url.searchParams.set("game", entry.id);
      const status = dialogBody.querySelector("[data-copy-status]");
      try {
        await navigator.clipboard.writeText(url.href);
        status.textContent = "Link copied";
      } catch {
        status.textContent = "Copy this page address with ?game= in it";
      }
    });
    if (!dialogEl.open) {
      if (typeof dialogEl.showModal === "function") dialogEl.showModal(); else dialogEl.setAttribute("open", "");
      document.body.style.overflow = "hidden";
    }
    if (updateUrl) writeUrl();
  }

  function closeDetail() {
    if (dialogEl.open) dialogEl.close();
  }

  dialogEl.addEventListener("close", () => {
    state.game = "";
    document.body.style.overflow = "";
    writeUrl();
  });
  dialogEl.addEventListener("cancel", () => {
    state.game = "";
  });
  dialogEl.addEventListener("click", event => { if (event.target === dialogEl) closeDetail(); });
  $("health-dialog-close").addEventListener("click", closeDetail);

  summaryEl.addEventListener("click", event => {
    const button = event.target.closest(".health-stat");
    if (!button) return;
    state.status = state.status === button.dataset.status ? "" : button.dataset.status;
    state.limit = PAGE_SIZE;
    syncControls();
    applyFilters();
    if (state.status) document.querySelector(".health-results-section")?.scrollIntoView({ block: "start", behavior: "smooth" });
  });

  controls.status.addEventListener("change", () => { state.status = controls.status.value; state.limit = PAGE_SIZE; applyFilters(); });
  controls.engine.addEventListener("change", () => { state.engine = controls.engine.value; state.limit = PAGE_SIZE; applyFilters(); });
  controls.sort.addEventListener("change", () => { state.sort = controls.sort.value; state.limit = PAGE_SIZE; applyFilters(); });
  controls.issues.addEventListener("change", () => { state.issues = controls.issues.checked; state.limit = PAGE_SIZE; applyFilters(); });
  for (const field of COMPAT_FIELDS) controls[field].addEventListener("change", () => { state[field] = controls[field].value; state.limit = PAGE_SIZE; applyFilters(); });
  let searchTimer;
  controls.q.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.q = controls.q.value.slice(0, 100); state.limit = PAGE_SIZE; applyFilters(); }, 90);
  });
  $("health-reset").addEventListener("click", resetFilters);
  $("health-empty-reset").addEventListener("click", resetFilters);
  moreEl.addEventListener("click", () => { state.limit += PAGE_SIZE; renderResults(); });
  resultsEl.addEventListener("click", event => {
    const trigger = event.target.closest("[data-open]");
    if (trigger) openDetail(trigger.dataset.open);
  });
  window.addEventListener("popstate", () => {
    readUrl();
    syncControls();
    applyFilters();
    if (state.game && byId.has(state.game)) openDetail(state.game, false);
    else if (dialogEl.open) dialogEl.close();
  });

  populateControls();
  renderSummary();
  renderDefinitions();
  readUrl();
  syncControls();
  filterEntries();
  renderResults();
  if (state.game && byId.has(state.game)) openDetail(state.game, false);
  else state.game = "";
})();
