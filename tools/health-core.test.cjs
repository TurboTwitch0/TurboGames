const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const core = require("./health-core.cjs");

const ROOT = path.resolve(__dirname, "..");
const baseItem = (over = {}) => ({
  id: "demo-game", title: "Demo Game", category: "games", source: "library-source/html5-games/demo.html", image: "assets/covers/thumbs/demo.webp", ...over
});
const run = (over = {}) => ({
  id: "demo-game", title: "Demo Game", device: "desktop", checkedAt: "2026-12-26T12:00:00.000Z", opened: true, correctGame: true,
  titleShown: "Demo Game", gameplayStarted: true, startupMs: 1200, startupTimedOut: false, recoveryVisible: false, recoveryText: "",
  unavailable: false, incompatible: false, keyboard: "supported", saves: "not_detected", fullscreen: "supported",
  downloadBytes: 1000, downloadBytesComplete: true, knownIssues: [], notes: [], inputEvidence: "Pointer input changed a stable game canvas.", ...over
});

test("loadCatalog keeps the full catalog with unique ids", () => {
  const items = core.loadCatalog(ROOT);
  assert.ok(items.length >= 3100);
  assert.equal(new Set(items.map(i => i.id)).size, items.length);
  assert.ok(items.every(i => typeof i.id === "string" && typeof i.title === "string" && typeof i.source === "string"));
});

test("engine detection uses measured source markers, not invented labels", () => {
  assert.equal(core.detectEngine(baseItem({ source: "games/orbit-breaker.html" })), "TurboGames original (HTML5)");
  assert.equal(core.detectEngine(baseItem({}), '<base href="../original-arcade/"><script>window.ORIGINAL_GAME="snake-arena"</script>'), "TurboGames original (HTML5)");
  assert.equal(core.detectEngine(baseItem({ source: "library-source/html5-games/tgo-example.html" })), "HTML5");
  assert.equal(core.detectEngine(baseItem({}), "GameMaker_Init();"), "GameMaker");
  assert.equal(core.detectEngine(baseItem({ source: "apps/focus-room.html" })), "TurboGames tool (HTML5)");
  assert.equal(core.detectEngine(baseItem({ source: "library-source/flash/clbloons.html" })), "Flash (Ruffle)");
  assert.equal(core.detectEngine(baseItem({ playerAssets: "parts" }), "startUnityBuild('game')"), "Unity WebGL");
  assert.equal(core.detectEngine(baseItem({ playerAssets: "parts" }), "<div data-turbo-godot>"), "Godot");
  assert.equal(core.detectEngine(baseItem({ playerAssets: "parts" }), "startGameMakerBuild('leaf') runner.js"), "GameMaker");
  assert.equal(core.detectEngine(baseItem({ openFL: true })), "OpenFL");
  assert.equal(core.detectEngine(baseItem({ playerAssets: "construct" })), "Construct");
  assert.equal(core.detectEngine(baseItem({ playerAssets: "clickteam" })), "Clickteam");
  assert.equal(core.detectEngine(baseItem({}), "<script>turbowarp scratch-vm</script>"), "Scratch");
  assert.equal(core.detectEngine(baseItem({ source: "library-source/emulated/n64/clfzerox.html", category: "emulator" })), "EmulatorJS (Nintendo 64)");
  assert.equal(core.detectEngine(baseItem({ source: "library-source/emulated/nds/clgame.html", category: "emulator" })), "EmulatorJS (Nintendo DS)");
  assert.equal(core.detectEngine(baseItem({ source: "library-source/emulated/gba/clgame.html", category: "emulator" })), "EmulatorJS (Game Boy Advance)");
  assert.equal(core.detectEngine(baseItem({ source: "library-source/emulated/arcade/clgame.html", category: "emulator" })), "EmulatorJS (Arcade)");
  assert.equal(core.detectEngine(baseItem({ source: "library-source/emulated/clemujs.html", category: "emulator" }), 'EJS_core = "snes";'), "EmulatorJS (SNES)");
  assert.equal(core.detectEngine(baseItem({ launchMode: "official", externalUrl: "https://example.com" })), "External link");
});

test("controller support only copies the existing Big Screen verified library", () => {
  const bridges = core.readBridgeIds(ROOT);
  assert.ok(bridges.has("pulsar-hockey"));
  assert.equal(core.controllerSupport({ id: "pulsar-hockey" }, bridges).value, "supported");
  assert.equal(core.controllerSupport({ id: "library-source/emulated/nes/cltetris.html", category: "emulator" }, bridges).value, "supported");
  assert.equal(core.controllerSupport({ id: "x", emulatorLauncher: "snes" }, bridges).value, "supported");
  assert.equal(core.controllerSupport({ id: "x", controls: "Keyboard, Gamepad" }, bridges).value, "supported");
  assert.equal(core.controllerSupport({ id: "x", category: "games", controls: "Mouse" }, bridges).value, "untested");
  assert.deepEqual(core.catalogIssues({ id: "x", sourceStatus: "unavailable" }), ["The original game files are unavailable."]);
  assert.deepEqual(core.catalogIssues({ id: "x", sourceIssue: "Needs WebAssembly JSPI in this browser." }), ["Needs WebAssembly JSPI in this browser."]);
});

test("status rules never mark a canvas-only result working", () => {
  assert.equal(core.classifyRun(null), "untested");
  assert.equal(core.classifyRun({ opened: true, correctGame: true, gameplayStarted: false }), "partially_working");
  assert.equal(core.classifyRun({ opened: true, correctGame: false, gameplayStarted: true }), "partially_working");
  assert.equal(core.classifyRun({ opened: true, correctGame: true, gameplayStarted: true, startupMs: 1200 }), "working");
  assert.equal(core.classifyRun({ opened: true, correctGame: true, gameplayStarted: true, startupMs: 20000 }), "slow_loading");
  assert.equal(core.classifyRun({ opened: true, correctGame: true, gameplayStarted: true, startupMs: 19999 }), "working");
  assert.equal(core.classifyRun({ opened: false, startupTimedOut: true }), "slow_loading");
  assert.equal(core.classifyRun({ unavailable: true }), "unavailable");
  assert.equal(core.classifyRun({ incompatible: true, opened: false }), "incompatible_device");
  assert.equal(core.SLOW_LOADING_MS, 20000);
});

test("mergeHealth preserves every entry and keeps untested fields unknown", () => {
  const items = [baseItem({ id: "one", title: "One" }), baseItem({ id: "two", title: "Two", sourceStatus: "unavailable", sourceIssue: "Source missing." }), baseItem({ id: "three", title: "Three" })];
  const report = core.mergeHealth({
    items, raw: { runs: {} }, engines: { one: "Godot", two: "HTML5", three: "Flash (Ruffle)" },
    generatedAt: "2026-12-26T12:00:00.000Z", bridgeIds: new Set()
  });
  assert.equal(report.entries.length, 3);
  assert.equal(report.summary.entries, 3);
  assert.equal(report.summary.tested, 0);
  assert.equal(report.summary.statuses.unavailable, 1);
  assert.equal(report.summary.statuses.untested, 2);
  assert.equal(report.summary.catalogKnownUnavailable, 1);
  const [one, two, three] = report.entries;
  assert.equal(one.status, "untested");
  assert.equal(one.tested, false);
  assert.equal(one.lastVerified, null);
  assert.equal(one.startupMs, null);
  assert.equal(one.downloadBytes, null);
  assert.equal(one.correctGameOpened, null);
  assert.equal(one.gameplayStarted, null);
  assert.equal(one.keyboard, "untested");
  assert.equal(one.mobile, "untested");
  assert.equal(one.controller, "untested");
  assert.equal(one.saves, "untested");
  assert.equal(one.fullscreen, "untested");
  assert.equal(one.engine, "Godot");
  assert.equal(one.name, "One");
  assert.equal(two.status, "unavailable");
  assert.equal(two.catalogKnown, true);
  assert.equal(two.tested, false);
  assert.deepEqual(two.knownIssues, ["Source missing."]);
  assert.equal(three.status, "untested");
  assert.equal(Object.values(report.summary.statuses).reduce((a, b) => a + b, 0), 3);
});

test("mergeHealth carries measured fields, issues and mobile results without inventing values", () => {
  const items = [baseItem({ id: "game-a", title: "Game A" }), baseItem({ id: "game-b", title: "Game B", userFiles: "game-b" })];
  const raw = { runs: {
    "game-a": {
      desktop: run({ id: "game-a", startupMs: 1200, downloadBytes: 2048, downloadBytesComplete: true, keyboard: "not_detected", saves: "not_detected", fullscreen: "supported", knownIssues: ["Audio warning from the game."], notes: ["Measured in Chromium."] }),
      mobile: run({ id: "game-a", device: "mobile", titleShown: "Game A", keyboard: "untested", saves: "untested", fullscreen: "untested", gameplayStarted: true, opened: true, knownIssues: ["Touch menu covers the screen."] })
    },
    "game-b": {
      desktop: run({ id: "game-b", opened: true, correctGame: false, titleShown: "Wrong Title", gameplayStarted: false, startupMs: 21500, downloadBytes: 4096, downloadBytesComplete: false, fullscreen: "not_detected", clock: "ignored" })
    }
  } };
  const report = core.mergeHealth({ items, raw, engines: { "game-a": "Godot", "game-b": "Unity WebGL" }, bridgeIds: new Set(), generatedAt: "2026-12-26T13:00:00.000Z" });
  const a = report.entries.find(e => e.id === "game-a");
  assert.equal(a.status, "working");
  assert.equal(a.tested, true);
  assert.equal(a.lastVerified, "2026-12-26T12:00:00.000Z");
  assert.equal(a.startupMs, 1200);
  assert.equal(a.downloadBytes, 2048);
  assert.equal(a.downloadBytesComplete, true);
  assert.equal(a.correctGameOpened, true);
  assert.equal(a.gameplayStarted, true);
  assert.equal(a.keyboard, "not_detected");
  assert.equal(a.mobile, "supported");
  assert.equal(a.saves, "not_detected");
  assert.equal(a.fullscreen, "supported");
  assert.deepEqual(a.knownIssues, ["Audio warning from the game.", "Mobile check: Touch menu covers the screen."]);
  const b = report.entries.find(e => e.id === "game-b");
  assert.equal(b.status, "slow_loading");
  assert.equal(b.correctGameOpened, false);
  assert.equal(b.gameplayStarted, false);
  assert.equal(b.downloadBytes, 4096);
  assert.equal(b.downloadBytesComplete, false);
  assert.equal(b.fullscreen, "not_detected");
  assert.equal(b.tested, true);
  // The report must not keep raw-only extra fields.
  assert.equal("clock" in b, false);
  assert.equal(report.summary.statuses.working, 1);
  assert.equal(report.summary.statuses.slow_loading, 1);
  assert.equal(report.summary.tested, 2);
  assert.equal(report.summary.mobileTested, 1);
  assert.equal(report.summary.testedWithIssues, 1);
});

test("a mobile-only check fills mobile results and leaves desktop keyboard untested", () => {
  const items = [baseItem({ id: "phone-only", title: "Phone Only" })];
  const raw = { runs: { "phone-only": { mobile: run({ id: "phone-only", titleShown: "Phone Only", device: "mobile", opened: true, gameplayStarted: true, startupMs: 900, keyboard: "untested", saves: "not_detected", fullscreen: "untested" }) } } };
  const report = core.mergeHealth({ items, raw, engines: { "phone-only": "HTML5" }, bridgeIds: new Set() });
  const entry = report.entries[0];
  assert.equal(entry.status, "working");
  assert.equal(entry.keyboard, "untested");
  assert.equal(entry.mobile, "supported");
  assert.equal(entry.fullscreen, "untested");
  assert.equal(entry.saves, "not_detected");
  assert.equal(report.summary.mobileTested, 1);
});

test("working requires confirmation; unconfirmed opened games stay partial", () => {
  const items = [baseItem({ id: "bare", title: "Bare" })];
  const raw = { runs: { bare: { desktop: run({ id: "bare", titleShown: "Bare", opened: true, correctGame: true, gameplayStarted: false, inputEvidence: "No input-driven change." }) } } };
  const report = core.mergeHealth({ items, raw, engines: { bare: "HTML5" }, bridgeIds: new Set() });
  assert.equal(report.entries[0].status, "partially_working");
  assert.equal(report.summary.statuses.working, 0);
  assert.equal(report.summary.statuses.partially_working, 1);
  assert.match(core.markdownReport(report), /partially working/i);
});

test("markdown report and dashboard data use only merged values", () => {
  const items = [baseItem({ id: "one", title: "One" }), baseItem({ id: "two", title: "Two" })];
  const raw = { runs: { one: { desktop: run({ id: "one", titleShown: "One" }) } } };
  const report = core.mergeHealth({ items, raw, engines: { one: "Godot", two: "Flash (Ruffle)" }, generatedAt: "2026-12-26T12:00:00.000Z" });
  const md = core.markdownReport(report);
  assert.match(md, /covers all 2 catalog entries\. 1 entries have a recorded browser check/);
  assert.match(md, /1 entries stay \*\*untested\*\*/);
  assert.match(md, /\| Game \| ID \| Engine \| Status \| Last verified \| Startup \| Download/);
  assert.match(md, /\| One \| `one` \| Godot \| Working \| 2026-12-26 \| 1200 ms \| 1000 B \| Yes \| Yes/);
  assert.doesNotMatch(md, /Two.*Working/);
  assert.match(md, /A game is \*\*working\*\* only when the correct game opened and input confirmed gameplay started/);
  const dash = core.dashboardData(report);
  assert.equal(dash.entries.length, 2);
  assert.equal(dash.summary.entries, 2);
  assert.equal(dash.summary.tested, 1);
  assert.equal(dash.statusLabels.working, "Working");
  assert.equal(dash.statusDescriptions.untested.length > 10, true);
  assert.ok(dash.entries.every(e => core.STATUSES.includes(e.status)));
});

test("build-health writes report, markdown and dashboard data while preserving every catalog entry", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tg-health-"));
  try {
    const items = core.loadCatalog(ROOT);
    const rawFile = path.join(dir, "raw.json");
    const raw = fs.existsSync(path.join(ROOT, "reports/game-health-raw.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "reports/game-health-raw.json"), "utf8")) : { runs: {} };
    fs.writeFileSync(rawFile, JSON.stringify(raw));
    const { build } = require("./build-health.cjs");
    const result = build({ root: ROOT, raw: rawFile, out: path.join(dir, "health.json"), md: path.join(dir, "health.md"), js: path.join(dir, "data.js") });
    const report = JSON.parse(fs.readFileSync(result.outPath, "utf8"));
    assert.equal(report.entries.length, items.length);
    assert.equal(report.summary.entries, items.length);
    assert.equal(report.catalog.entries, items.length);
    assert.equal(Object.values(report.summary.statuses).reduce((a, b) => a + b, 0), items.length);
    assert.equal(new Set(report.entries.map(e => e.id)).size, items.length);
    assert.ok(core.STATUSES.includes(report.entries[0].status));
    for (const entry of report.entries.filter(e => e.status === "working")) {
      assert.equal(entry.tested, true);
      assert.equal(entry.correctGameOpened, true);
      assert.equal(entry.gameplayStarted, true);
    }
    const js = fs.readFileSync(result.jsPath, "utf8");
    assert.ok(js.startsWith("window.TURBO_GAME_HEALTH = "));
    const data = JSON.parse(js.replace(/^window\.TURBO_GAME_HEALTH = /, "").replace(/;\s*$/, ""));
    assert.equal(data.entries.length, items.length);
    assert.equal(data.summary.statuses.untested, report.summary.statuses.untested);
    const md = fs.readFileSync(result.mdPath, "utf8");
    assert.match(md, new RegExp("covers all " + items.length + " catalog entries"));
    assert.match(md, /## Status summary/);
    assert.match(md, /## Tested games/);
    assert.match(md, /## Known issues and next steps/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a health rebuild without new data keeps its timestamp and files stable", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tg-health-stable-"));
  try {
    const rawFile = path.join(dir, "raw.json");
    fs.writeFileSync(rawFile, JSON.stringify({ runs: {} }));
    const { build } = require("./build-health.cjs");
    const paths = { root: ROOT, raw: rawFile, out: path.join(dir, "health.json"), md: path.join(dir, "health.md"), js: path.join(dir, "data.js") };
    const first = build({ ...paths, generatedAt: "2026-12-27T10:00:00.000Z" });
    const before = [fs.readFileSync(first.outPath, "utf8"), fs.readFileSync(first.mdPath, "utf8"), fs.readFileSync(first.jsPath, "utf8")];
    const second = build(paths);
    const after = [fs.readFileSync(second.outPath, "utf8"), fs.readFileSync(second.mdPath, "utf8"), fs.readFileSync(second.jsPath, "utf8")];
    assert.equal(second.report.generatedAt, "2026-12-27T10:00:00.000Z");
    assert.deepEqual(after, before);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("committed game health dashboard and report cover every current catalog entry", () => {
  const items = core.loadCatalog(ROOT);
  const ids = new Set(items.map(item => item.id));
  const js = fs.readFileSync(path.join(ROOT, "game-health-data.js"), "utf8");
  const dash = JSON.parse(js.replace(/^window\.TURBO_GAME_HEALTH = /, "").replace(/;\s*$/, ""));
  assert.equal(dash.entries.length, items.length, "run node tools/build-health.cjs after a catalog change");
  assert.equal(new Set(dash.entries.map(entry => entry.id)).size, items.length);
  assert.ok(dash.entries.every(entry => ids.has(entry.id)));
  assert.equal(dash.summary.entries, items.length);
  const report = JSON.parse(fs.readFileSync(path.join(ROOT, "reports/game-health.json"), "utf8"));
  assert.equal(report.summary.entries, items.length);
  assert.equal(report.catalog.entries, items.length);
  assert.equal(report.generatedAt, dash.generatedAt);
});

test("current raw audit results never claim working without input-confirmed gameplay", () => {
  const rawFile = path.join(ROOT, "reports/game-health-raw.json");
  if (!fs.existsSync(rawFile)) return;
  const raw = JSON.parse(fs.readFileSync(rawFile, "utf8"));
  const items = core.loadCatalog(ROOT);
  const report = core.mergeHealth({ items, raw, engines: core.buildEngineMap(ROOT, items), bridgeIds: core.readBridgeIds(ROOT) });
  assert.equal(report.entries.length, items.length);
  const testedIds = Object.keys(raw.runs).filter(id => raw.runs[id]?.desktop || raw.runs[id]?.mobile);
  assert.equal(report.summary.tested, testedIds.length);
  for (const entry of report.entries) {
    const runs = raw.runs[entry.id] || {};
    if (!runs.desktop && !runs.mobile) assert.equal(entry.tested, false);
    if (entry.status === "working") {
      assert.equal(entry.tested, true);
      assert.equal(entry.correctGameOpened, true);
      assert.equal(entry.gameplayStarted, true);
      assert.ok((runs.desktop && runs.desktop.gameplayStarted || runs.mobile && runs.mobile.gameplayStarted));
    }
    if (entry.status === "slow_loading") {
      assert.ok((entry.startupMs != null && entry.startupMs >= core.SLOW_LOADING_MS) || entry.startupTimedOut || runs.mobile?.startupMs >= core.SLOW_LOADING_MS);
    }
  }
});
