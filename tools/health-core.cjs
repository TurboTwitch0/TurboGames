/* Shared data rules for the TurboGames Game Health system. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const STATUSES = ["working", "partially_working", "slow_loading", "incompatible_device", "unavailable", "untested"];
const STATUS_LABELS = {
  working: "Working",
  partially_working: "Partially working",
  slow_loading: "Slow loading",
  incompatible_device: "Incompatible device",
  unavailable: "Unavailable",
  untested: "Untested"
};
const STATUS_DESCRIPTIONS = {
  working: "The correct game opened and input confirmed gameplay started. This does not mean a full playthrough.",
  partially_working: "The game opened, but input did not confirm gameplay, or another limitation affects play.",
  slow_loading: "The game opened or kept loading beyond 20 seconds in the test browser.",
  incompatible_device: "This device or browser could not run a required feature.",
  unavailable: "The original game files are removed or missing.",
  untested: "No browser check has been recorded yet. This is not a failure."
};
const COMPAT_LABELS = {
  supported: "Supported",
  limited: "Limited",
  not_detected: "Not detected",
  untested: "Untested"
};
const ENGINE_ORDER = [
  "TurboGames original (HTML5)", "EmulatorJS", "Unity WebGL", "Godot", "GameMaker",
  "Flash (Ruffle)", "OpenFL", "Construct", "Scratch", "Clickteam", "Playables",
  "RPG Maker", "Phaser (HTML5)", "HTML5", "External link", "TurboGames tool (HTML5)"
];
const SLOW_LOADING_MS = 20000;
const HEALTH_SCHEMA = 1;

function loadCatalog(root = path.resolve(__dirname, "..")) {
  const file = path.join(root, "catalog.js");
  const text = fs.readFileSync(file, "utf8").replace(/^window\.TURBO_CATALOG\s*=\s*/, "").replace(/;\s*$/, "");
  return JSON.parse(text);
}

function readSourceHead(root, item, maxBytes = 400000) {
  try {
    const file = path.join(root, item.source || "");
    const fd = fs.openSync(file, "r");
    try {
      const buffer = Buffer.alloc(Math.min(maxBytes, Math.max(1, fs.fstatSync(fd).size)));
      const read = fs.readSync(fd, buffer, 0, buffer.length, 0);
      return buffer.subarray(0, read).toString("utf8");
    } finally { fs.closeSync(fd); }
  } catch { return ""; }
}

function emulatorName(item, sourcePath = "", sourceText = "") {
  const parts = String(sourcePath || item.source || "").split("/");
  const folder = parts[1] === "emulated" && parts.length >= 4 ? String(parts[2] || "") : "";
  const core = String(item.fileCore || "").toLowerCase();
  const names = {
    nes: "NES", snes: "SNES", gba: "Game Boy Advance", mgba: "Game Boy Advance", gb: "Game Boy",
    nds: "Nintendo DS", melonds: "Nintendo DS", desmume: "Nintendo DS", n64: "Nintendo 64",
    parallel_n64: "Nintendo 64", arcade: "Arcade", fbneo: "Arcade", mame2003_plus: "Arcade",
    psx: "PlayStation", segamd: "Sega Genesis", genesis_plus_gx: "Sega Genesis",
    segagg: "Game Gear", segams: "Sega Master System", segasaturn: "Sega Saturn",
    segasaturnhle: "Sega Saturn", atari2600: "Atari 2600", atarilynx: "Atari Lynx",
    dos: "DOS", pokemon: "Game Boy", virtualboy: "Virtual Boy", wonderswan: "WonderSwan",
    colecovision: "ColecoVision", c64: "Commodore 64", jaguar: "Atari Jaguar", bootleg: "Arcade", "genesis plus": "Sega Genesis", genesis_plus_gx: "Sega Genesis", mednafen_wswan: "WonderSwan"
  };
  const key = (folder || core).toLowerCase();
  let label = names[key] || "";
  if (!label && !folder && sourceText) {
    const match = String(sourceText).match(/EJS_core\s*=\s*["']([^"']+)/);
    if (match) label = names[match[1].toLowerCase()] || match[1];
  }
  if (!label && folder && !/\.html?$/i.test(folder)) label = folder;
  return label ? "EmulatorJS (" + label + ")" : "EmulatorJS";
}

function detectEngine(item, sourceText = "") {
  const source = String(item.source || "");
  const text = String(sourceText || "");
  if (item.category === "emulator" || source.startsWith("library-source/emulated/") || item.emulatorLauncher) {
    return emulatorName(item, source, text);
  }
  if (item.category === "flash" || source.startsWith("library-source/flash/")) return "Flash (Ruffle)";
  if (item.launchMode === "official" || item.externalUrl) return "External link";
  if (source.startsWith("apps/")) return "TurboGames tool (HTML5)";
  if (source.startsWith("games/") || (text.includes("original-arcade/") && /window\.ORIGINAL_GAME\s*=/.test(text))) {
    return "TurboGames original (HTML5)";
  }
  if (item.playerAssets === "playables") return "Playables";
  if (item.playerAssets === "clickteam") return "Clickteam";
  if (item.playerAssets === "construct") return "Construct";
  if (item.openFL || /lime\.embed\b/.test(text)) return "OpenFL";
  if (/\bGameMaker_Init\s*\(/.test(text)) return "GameMaker";
  if (item.playerAssets === "parts" || /unity-parts\.js|startUnityBuild|loadUnityParts|startGodotBuild|startGameMakerBuild/.test(text)) {
    if (/data-turbo-godot|startGodotBuild/.test(text)) return "Godot";
    if (/startGameMakerBuild|game\.unx|runner\.js/.test(text)) return "GameMaker";
    if (/startGodotBuild|"godot"|Godot/i.test(text) && /data-turbo-godot|startGodotBuild/.test(text)) return "Godot";
    return "Unity WebGL";
  }
  if (/data-turbo-godot|startGodotBuild/.test(text)) return "Godot";
  if (/startGameMakerBuild/.test(text)) return "GameMaker";
  if (/loadUnityParts|unityInstance|UnityLoader|createUnityInstance|unity-parts\.js/.test(text)) return "Unity WebGL";
  if (/c2runtime|c3runtime|Construct 2|Construct 3/i.test(text)) return "Construct";
  if (/scratch-vm|turbowarp|Scratch\.vm|data-turbo-scratch/i.test(text)) return "Scratch";
  if (/clickteam|mmf2|data-turbo-clickteam/i.test(text)) return "Clickteam";
  if (/RPG Maker|rpg_core|rpg_managers|SceneManager/.test(text)) return "RPG Maker";
  if (/\bPhaser\b/.test(text)) return "Phaser (HTML5)";
  if (/three\.min\.js|three\.module|\bTHREE\./.test(text)) return "Three.js (HTML5)";
  if (/ruffle-player|vendor\/ruffle|SWF_URL/.test(text)) return "Flash (Ruffle)";
  if (/EmulatorJS|EJS_core|EJS_gameUrl/.test(text)) return "EmulatorJS";
  return "HTML5";
}

function buildEngineMap(root, items) {
  const map = {};
  for (const item of items) map[item.id] = detectEngine(item, readSourceHead(root, item));
  return map;
}

function readBridgeIds(root) {
  try {
    const text = fs.readFileSync(path.join(root, "bigscreen.js"), "utf8");
    const match = text.match(/const BRIDGE_IDS\s*=\s*new Set\(\[([\s\S]*?)\]\);/);
    if (!match) return new Set();
    return new Set([...match[1].matchAll(/"([^"]+)"/g)].map(m => m[1]));
  } catch { return new Set(); }
}

function isNativeController(item) {
  return item.category === "emulator" || Boolean(item.emulatorLauncher)
    || /controller|gamepad/i.test(item.controls || "");
}

function controllerSupport(item, bridgeIds = new Set()) {
  if (!item || !item.id) return { value: "untested", evidence: "" };
  if (bridgeIds.has(item.id)) {
    return { value: "supported", evidence: "Existing Big Screen verified controller library: key bridge." };
  }
  if (isNativeController(item)) {
    return { value: "supported", evidence: "Existing Big Screen verified controller library: native controller support." };
  }
  return { value: "untested", evidence: "" };
}

function dedupeIssues(values) {
  const out = [];
  for (const raw of values || []) {
    const item = String(raw || "").replace(/\s+/g, " ").trim();
    if (!item) continue;
    const low = item.toLowerCase();
    if (out.some(existing => existing.toLowerCase().includes(low))) continue;
    for (let i = out.length - 1; i >= 0; i--) if (low.includes(out[i].toLowerCase())) out.splice(i, 1);
    out.push(item);
  }
  return out;
}

function cleanList(values, limit = 8) {
  const out = [];
  for (const value of values || []) {
    const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    if (text && !out.includes(text)) out.push(text.slice(0, 240));
    if (out.length >= limit) break;
  }
  return out;
}

function catalogIssues(item) {
  const issues = [];
  if (item.sourceIssue) issues.push(String(item.sourceIssue));
  if (item.sourceStatus === "unavailable" && !issues.length) issues.push("The original game files are unavailable.");
  return cleanList(issues);
}

function classifyRun(run) {
  if (!run) return "untested";
  if (run.unavailable) return "unavailable";
  if (run.incompatible) return "incompatible_device";
  if (run.opened && Number.isFinite(run.startupMs) && run.startupMs >= SLOW_LOADING_MS) return "slow_loading";
  if (run.startupTimedOut && !run.opened) return "slow_loading";
  if (run.opened && run.correctGame === true && run.gameplayStarted === true) return "working";
  return "partially_working";
}

function runSummary(run) {
  if (!run) return null;
  return {
    device: run.device || "desktop",
    checkedAt: run.checkedAt || null,
    opened: run.opened === true,
    correctGame: run.correctGame === true,
    gameplayStarted: run.gameplayStarted === true,
    startupTimedOut: run.startupTimedOut === true,
    inputEvidence: run.inputEvidence || "",
    recoveryVisible: run.recoveryVisible === true,
    recoveryText: run.recoveryText || "",
    titleShown: run.titleShown || "",
    notes: cleanList(run.notes, 6)
  };
}

function mergeHealth(options = {}) {
  const items = options.items || [];
  const raw = options.raw || { runs: {} };
  const runs = raw.runs || {};
  const engines = options.engines || {};
  const bridgeIds = options.bridgeIds || new Set();
  const generatedAt = options.generatedAt || new Date().toISOString();
  const entries = [];
  for (const item of items) {
    const id = item.id;
    const runsFor = runs[id] || {};
    const desktop = runsFor.desktop || null;
    const mobile = runsFor.mobile || null;
    const primary = desktop || mobile || null;
    const controller = controllerSupport(item, bridgeIds);
    const knownIssues = catalogIssues(item);
    let status = "untested";
    let lastVerified = null;
    let startupMs = null;
    let downloadBytes = null;
    let downloadBytesComplete = false;
    let correctGameOpened = null;
    let gameplayStarted = null;
    let keyboard = "untested";
    let mobileCompat = "untested";
    let saves = "untested";
    let fullscreen = "untested";
    let catalogKnown = false;
    if (primary) {
      const desktopStatus = desktop ? classifyRun(desktop) : null;
      const mobileStatus = mobile ? classifyRun(mobile) : null;
      if (desktop && mobile) {
        if (desktopStatus === "unavailable") status = desktopStatus;
        else if (desktopStatus === "working" || mobileStatus === "working") status = "working";
        else if (desktopStatus === "incompatible_device" || mobileStatus === "incompatible_device") status = "incompatible_device";
        else if (desktopStatus === "slow_loading" || mobileStatus === "slow_loading") status = "slow_loading";
        else if (mobileStatus === "unavailable") status = "unavailable";
        else status = desktopStatus;
      } else {
        status = desktopStatus || mobileStatus;
      }
      lastVerified = primary.checkedAt || null;
      startupMs = Number.isFinite(primary.startupMs) ? Math.round(primary.startupMs) : null;
      downloadBytes = Number.isFinite(primary.downloadBytes) ? Math.round(primary.downloadBytes) : null;
      downloadBytesComplete = primary.downloadBytesComplete === true;
      correctGameOpened = typeof primary.correctGame === "boolean" ? primary.correctGame : null;
      gameplayStarted = typeof primary.gameplayStarted === "boolean" ? primary.gameplayStarted : null;
      keyboard = desktop ? (desktop.keyboard || "untested") : "untested";
      saves = (desktop?.saves || primary.saves || "untested");
      fullscreen = desktop ? (desktop.fullscreen || "untested") : "untested";
      if (mobile) {
        if (mobile.opened && mobile.gameplayStarted) mobileCompat = "supported";
        else if (mobile.opened) mobileCompat = "limited";
        else mobileCompat = "not_detected";
      }
      knownIssues.push(...cleanList(desktop?.knownIssues, 8));
      if (desktop && cleanList(desktop.notes, 8).some(n => /time limit|stopped responding/i.test(n)) && !knownIssues.some(i => /time limit/i.test(i))) {
        knownIssues.push("The browser check hit its time limit during later probes; some compatibility fields may be incomplete.");
      }
      if (mobile) {
        const mobileIssues = cleanList(mobile.knownIssues, 8);
        for (const issue of mobileIssues) knownIssues.push(desktop ? "Mobile check: " + issue : issue);
      }
    } else if (item.sourceStatus === "unavailable") {
      status = "unavailable";
      catalogKnown = true;
    }
    entries.push({
      id,
      title: item.title,
      name: item.title,
      category: item.category,
      source: item.source,
      image: item.image || null,
      engine: engines[id] || detectEngine(item, ""),
      status,
      tested: Boolean(primary),
      lastVerified,
      startupMs,
      startupTimedOut: primary ? primary.startupTimedOut === true : null,
      downloadBytes,
      downloadBytesComplete,
      correctGameOpened,
      gameplayStarted,
      keyboard,
      mobile: mobileCompat,
      controller: controller.value,
      controllerEvidence: controller.evidence,
      saves,
      fullscreen,
      knownIssues: dedupeIssues(cleanList(knownIssues, 14)).slice(0, 10),
      notes: primary ? cleanList(primary.notes, 6) : [],
      evidence: primary ? { desktop: runSummary(desktop), mobile: runSummary(mobile) } : null,
      catalogKnown,
      sourceStatus: item.sourceStatus || null
    });
  }
  const statusCounts = Object.fromEntries(STATUSES.map(s => [s, 0]));
  for (const entry of entries) statusCounts[entry.status]++;
  const engineCounts = {};
  for (const entry of entries) engineCounts[entry.engine] = (engineCounts[entry.engine] || 0) + 1;
  const tested = entries.filter(e => e.tested);
  const verifiedDates = tested.map(e => e.lastVerified).filter(Boolean).sort();
  const summary = {
    entries: entries.length,
    tested: tested.length,
    untested: statusCounts.untested,
    catalogKnownUnavailable: entries.filter(e => e.catalogKnown).length,
    statuses: statusCounts,
    engines: Object.fromEntries(Object.entries(engineCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))),
    entriesWithKnownIssues: entries.filter(e => e.knownIssues.length).length,
    testedWithIssues: tested.filter(e => e.knownIssues.length).length,
    mobileTested: tested.filter(e => e.mobile !== "untested").length,
    lastVerified: verifiedDates.length ? verifiedDates[verifiedDates.length - 1] : null,
    coveragePercent: entries.length ? Math.round(tested.length / entries.length * 1000) / 10 : 0
  };
  return {
    schema: HEALTH_SCHEMA,
    generatedAt,
    catalog: { entries: entries.length, source: "catalog.js" },
    summary,
    statusLabels: STATUS_LABELS,
    statusDescriptions: STATUS_DESCRIPTIONS,
    compatLabels: COMPAT_LABELS,
    slowLoadingMs: SLOW_LOADING_MS,
    methodology: {
      browser: "Playwright Chromium in a fresh context. No game requests are mocked.",
      startup: "Milliseconds from opening the game link until the player page and the game surface are ready.",
      download: "Sum of Content-Length for successful responses during the check. Incomplete when some responses did not declare a length.",
      gameplay: "Working requires the correct game in the player and an input-driven change or a started emulator game surface. A canvas alone is not enough.",
      controller: "Supported only for titles in the existing Big Screen verified controller library (native controller data or tested key bridge). Others stay untested.",
      batches: "Checks run one game at a time with a cooldown between games and bounded timeouts."
    },
    entries
  };
}

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return Math.round(n) + " B";
  if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
  return (n / 1048576).toFixed(1) + " MB";
}

function formatDate(value) {
  if (!value) return "Not tested";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Not tested";
  return date.toISOString().slice(0, 10);
}

function mdEscape(value) {
  return String(value == null ? "" : value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function downloadSizeText(entry) {
  if (entry.downloadBytes == null || entry.downloadBytes <= 0) return "Not measured";
  const size = formatBytes(entry.downloadBytes);
  return entry.downloadBytesComplete ? size : "At least " + size;
}

function markdownReport(report) {
  const lines = [];
  const s = report.summary;
  lines.push("# TurboGames Game Health", "");
  lines.push("Generated: " + report.generatedAt, "");
  lines.push("## Scope", "");
  lines.push("This report covers all " + s.entries + " catalog entries. " + s.tested + " entries have a recorded browser check in this report. The other " + s.untested + " entries stay **untested** until a real check records evidence.");
  lines.push("");
  lines.push(s.catalogKnownUnavailable + " entries are marked unavailable from the existing catalog source record without a new browser check. All other status values come from measured browser checks.");
  lines.push("");
  lines.push("A game is **working** only when the correct game opened and input confirmed gameplay started. A canvas alone is not enough.");
  lines.push("");
  lines.push("## Status summary", "", "| Status | Entries |", "| --- | ---: |");
  for (const status of STATUSES) lines.push("| " + STATUS_LABELS[status] + " | " + s.statuses[status] + " |");
  lines.push("");
  lines.push("Tested entries: " + s.tested + " (" + s.coveragePercent + "% of the catalog). Tested entries with known issues: " + s.testedWithIssues + ".");
  lines.push("");
  lines.push("## Method", "", "| Topic | Rule |", "| --- | --- |");
  for (const [key, value] of Object.entries(report.methodology)) lines.push("| " + mdEscape(key) + " | " + mdEscape(value) + " |");
  lines.push("");
  lines.push("## Tested games", "");
  if (!s.tested) {
    lines.push("No browser audit runs are recorded yet.");
  } else {
    lines.push("| Game | ID | Engine | Status | Last verified | Startup | Download | Correct game | Gameplay | Keyboard | Mobile | Controller | Saves | Fullscreen | Known issues |");
    lines.push("| --- | --- | --- | --- | --- | ---: | ---: | --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const entry of report.entries.filter(e => e.tested).sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || a.title.localeCompare(b.title))) {
      lines.push("| " + [
        entry.title, "`" + entry.id + "`", entry.engine, STATUS_LABELS[entry.status], formatDate(entry.lastVerified),
        entry.startupMs == null ? "Not measured" : Math.round(entry.startupMs) + " ms", downloadSizeText(entry),
        entry.correctGameOpened == null ? "Not tested" : entry.correctGameOpened ? "Yes" : "No",
        entry.gameplayStarted == null ? "Not tested" : entry.gameplayStarted ? "Yes" : "No",
        COMPAT_LABELS[entry.keyboard] || entry.keyboard, COMPAT_LABELS[entry.mobile] || entry.mobile,
        COMPAT_LABELS[entry.controller] || entry.controller, COMPAT_LABELS[entry.saves] || entry.saves,
        COMPAT_LABELS[entry.fullscreen] || entry.fullscreen,
        entry.knownIssues.length ? entry.knownIssues.join("; ") : "None recorded"
      ].map(mdEscape).join(" | ") + " |");
    }
  }
  lines.push("");
  lines.push("## Known issues and next steps", "");
  const testedIssues = report.entries.filter(e => e.tested && e.knownIssues.length);
  if (!testedIssues.length) lines.push("No known issues are recorded for tested games.");
  for (const entry of testedIssues) {
    lines.push("- **" + entry.title + "** (" + STATUS_LABELS[entry.status] + "): " + entry.knownIssues.join("; "));
  }
  lines.push("");
  lines.push("## Run more checks", "");
  lines.push("Start the local server on port 8002, then run a small batch:");
  lines.push("");
  lines.push("```sh");
  lines.push("node tools/game-health-audit.cjs --limit 8 --device desktop --cooldown 1500 --build");
  lines.push("node tools/game-health-audit.cjs --limit 5 --device mobile --cooldown 1500 --build");
  lines.push("```");
  lines.push("");
  lines.push("Use `--ids id1,id2` for named entries. The audit saves each result after every game and keeps every catalog entry.");
  return lines.join("\n") + "\n";
}

function dashboardData(report) {
  return {
    schema: report.schema,
    generatedAt: report.generatedAt,
    summary: report.summary,
    statusLabels: report.statusLabels,
    statusDescriptions: report.statusDescriptions,
    compatLabels: report.compatLabels,
    slowLoadingMs: report.slowLoadingMs,
    methodology: report.methodology,
    entries: report.entries
  };
}

module.exports = {
  STATUSES, STATUS_LABELS, STATUS_DESCRIPTIONS, COMPAT_LABELS, ENGINE_ORDER, SLOW_LOADING_MS, HEALTH_SCHEMA,
  loadCatalog, readSourceHead, detectEngine, buildEngineMap, readBridgeIds, isNativeController,
  controllerSupport, catalogIssues, classifyRun, mergeHealth, markdownReport, dashboardData, formatBytes, formatDate
};
