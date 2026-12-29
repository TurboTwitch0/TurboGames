const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../offline-core.js");

const root = path.join(__dirname, "..");

test("offline game list has at least ten original games and every file exists", () => {
  const games = core.listGames();
  assert.ok(games.length >= 10, "need at least ten supported original games");
  const ids = new Set();
  for (const game of games) {
    assert.equal(ids.has(game.id), false, `duplicate id ${game.id}`);
    ids.add(game.id);
    assert.equal(core.gameById(game.id), game);
    assert.ok(["arcade", "original"].includes(game.kind), `${game.id} has a supported kind`);
    assert.ok(/^\/games\/|^\/library-source\/html5-games\/tgo-/.test(game.files[0]), `${game.id} page is a first-party original`);
    assert.ok(game.version && game.bytes > 0);
    let bytes = 0;
    for (const file of game.files) {
      assert.equal(core.isTrustedGameFile(game, file), true, `${file} is trusted`);
      const disk = path.join(root, file.slice(1));
      assert.equal(fs.existsSync(disk), true, `${file} exists on disk`);
      bytes += fs.statSync(disk).size;
    }
    assert.equal(game.bytes, bytes, `${game.id} bytes match the files on disk; regenerate the list if files changed and bump the version`);
    assert.ok(game.files.length >= 2, `${game.id} has a page and a cover`);
  }
  for (const kind of ["arcade", "original"]) {
    assert.ok(games.filter(game => game.kind === kind).length >= 10 || kind === "arcade", `enough ${kind} games`);
  }
  const originals = games.filter(game => !/^library-source\/emulated|^library-source\/flash|^library-source\/html5-games\/cl/.test(game.id));
  assert.ok(originals.length >= 10);
  const glasses = games.filter(game => /eaglercraft|emulated|flash|cl[A-Z]/.test(game.id));
  assert.equal(glasses.length, 0, "no emulator, Flash, third-party or native IndexedDB games are listed");
});

test("each shared arcade launcher references only the core and the bundle that registers it", () => {
  const games = core.listGames().filter(game => game.id.includes("/tgo-"));
  assert.ok(games.length >= 48);
  for (const game of games) {
    const html = fs.readFileSync(path.join(root, game.id), "utf8");
    const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(match => match[1]);
    assert.equal(scripts.length, 2, game.title);
    assert.equal(scripts[0], "core.js");
    assert.match(scripts[1], /^games-[a-z0-9-]+\.js$/);
    for (const file of scripts) assert.ok(core.SHELL_FILES.includes("/library-source/original-arcade/" + file));
    const source = fs.readFileSync(path.join(root, "library-source/original-arcade", scripts[1]), "utf8");
    const id = path.basename(game.id, ".html").slice(4);
    assert.ok(html.includes(`window.ORIGINAL_GAME="${id}"`), game.title);
    assert.ok(source.includes(`id: "${id}", title:`), game.title);
  }
});

test("shell list exists and contains only first-party app files", () => {
  assert.ok(core.SHELL_FILES.length > 20);
  let bytes = 0;
  for (const file of core.SHELL_FILES) {
    assert.equal(core.isTrustedResource(file), true, `${file} is trusted`);
    const disk = path.join(root, file.slice(1));
    assert.equal(fs.existsSync(disk), true, `${file} exists on disk`);
    bytes += fs.statSync(disk).size;
  }
  assert.ok(bytes > 1024 * 1024, "shell includes the app library");
  assert.ok(bytes < 6 * 1024 * 1024, "shell stays small");
  assert.equal(core.SHELL_FILES.some(file => /^\/(?:api|vendor\/ruffle|library-source\/emulated|library-source\/flash)\//.test(file)), false);
});

test("trusted resource check blocks external, proxy, traversal and unlisted paths", () => {
  assert.equal(core.isTrustedResource("/games/glow-circuit.html"), true);
  assert.equal(core.isTrustedResource("/games/arcade/glow-circuit.js"), true);
  assert.equal(core.isTrustedResource("/library-source/original-arcade/core.js"), true);
  assert.equal(core.isTrustedResource("/library-source/html5-games/tgo-snake-arena.html"), true);
  for (const bad of [
    null, "", "games/glow-circuit.html", "https://example.com/game.js", "//example.com/x.js",
    "/api/proxy?url=https://example.com", "/api/proxy", "/games/../api/proxy", "/games/./x.js",
    "/games/glow-circuit.html?x=1", "/games/glow-circuit.html#top", "/games/%2e%2e/api/proxy",
    "/games/arcade/other.js", "/library-source/html5-games/cl2048.html", "/library-source/emulated/nes/cltetris.html",
    "/library-source/flash/clbloons.html", "/vendor/ruffle/ruffle.js", "/games/backrooms3d/game.js",
    "/games/multiplayer.js", "/index.html/../sw.js", "/games\\arcade\\arcade.js", "/ library-source/x.js"
  ]) {
    assert.equal(core.isTrustedResource(bad), false, `must block ${String(bad)}`);
  }
});

test("cache names are versioned and registry entries validate strictly", () => {
  const game = core.gameById("glow-circuit");
  assert.ok(game);
  assert.notEqual(core.cacheNameFor(game.id, "1"), core.cacheNameFor(game.id, "2"));
  assert.match(core.cacheNameFor(game.id, "1"), /^tg-offline-game-[a-z0-9-]+-v1$/);
  assert.equal(core.shellCacheName("2026-12-23.1"), "tg-offline-shell-2026-12-23-1");
  const files = game.files.map(file => ({ path: file, bytes: 10 }));
  const entry = core.makeInstalledEntry(game, files, 1000, { installedAt: 500 });
  assert.equal(entry.version, game.version);
  assert.equal(entry.cache, core.cacheNameFor(game.id, game.version));
  assert.equal(entry.installedAt, 500);
  assert.equal(entry.updatedAt, 1000);
  assert.equal(entry.bytes, game.files.length * 10);
  // Missing a file or adding an untrusted file makes the entry invalid.
  assert.equal(core.makeInstalledEntry(game, files.slice(1), 1000), null);
  assert.equal(core.makeInstalledEntry(game, [...files, { path: "/api/proxy", bytes: 1 }], 1000), null);
  const registry = core.normalizeRegistry({ games: { [game.id]: entry, "not-a-game": entry, "cl2048": { id: "cl2048" } } });
  assert.deepEqual(Object.keys(registry.games), [game.id]);
  // A tampered cache name or file list is rejected.
  assert.equal(core.normalizeGameEntry({ ...entry, cache: "tg-offline-game-other-v1" }, game), null);
  assert.equal(core.normalizeGameEntry({ ...entry, files: [{ path: "/games/x.html", bytes: 1 }] }, game), null);
  assert.equal(core.normalizeGameEntry({ ...entry, version: "bad version!" }, game), null);
});

test("installed status reports available, ready and update states", () => {
  const game = core.gameById("library-source/html5-games/tgo-snake-arena.html");
  assert.ok(game);
  const files = game.files.map(file => ({ path: file, bytes: 5 }));
  assert.equal(core.installedStatus(game, null), "available");
  const ready = core.makeInstalledEntry(game, files, 1000);
  assert.equal(core.installedStatus(game, ready), "ready");
  // Older version triggers an update notice.
  const old = { ...ready, version: "0.9", cache: core.cacheNameFor(game.id, "0.9") };
  assert.equal(core.installedStatus(game, old), "update");
  // A changed current release triggers an update notice too.
  const newer = { ...game, version: "2" };
  assert.equal(core.installedStatus(newer, ready), "update");
  assert.equal(core.compareVersions("1.2", "1.10"), -1);
  assert.equal(core.compareVersions("2", "1.9"), 1);
  assert.equal(core.compareVersions("1.0", "1"), 0);
  // A file list that no longer matches the current release needs an update.
  const partial = { ...ready, files: ready.files.slice(0, 1) };
  assert.equal(core.installedStatus(game, partial), "update");
});

test("storage summary adds game files and shared shell files without double counting", () => {
  const game = core.gameById("glow-circuit");
  const entry = core.makeInstalledEntry(game, game.files.map(file => ({ path: file, bytes: 100 })), 10);
  const shell = core.normalizeShell({
    version: "t1", cache: core.shellCacheName("t1"), files: [{ path: "/index.html", bytes: 400 }, { path: "/app.js", bytes: 600 }], bytes: 1000, savedAt: 5
  });
  assert.ok(shell);
  const registry = core.normalizeRegistry({ games: { "glow-circuit": entry } });
  const summary = core.summarizeStorage(registry, shell);
  assert.equal(summary.installedCount, 1);
  assert.equal(summary.gameBytes, 300);
  assert.equal(summary.shellBytes, 1000);
  assert.equal(summary.totalBytes, 1300);
  assert.deepEqual(summary.updates, []);
  assert.equal(core.normalizeShell({ ...shell, files: [{ path: "/api/proxy", bytes: 1 }] }), null);
  assert.equal(core.normalizeShell({ ...shell, cache: "wrong-cache" }), null);
  // Old shell data without a valid cache name is ignored.
  assert.equal(core.summarizeStorage(registry, { version: "t1" }).shellBytes, 0);
});

test("offline list covers every compatible first-party original game and no third-party wrapper", () => {
  const games = core.listGames();
  assert.equal(games.length, 72, "all 72 compatible first-party originals are supported");
  const ids = new Set(games.map(game => game.id));
  for (const id of ["pulsar-hockey","skyline-sprint","glow-circuit","pocket-putt","stack-shift","beat-harbor","luma-relay","gravity-garden","coastline-rally","switchyard-express","lantern-depths","harbor-rescue","neon-drift-championship","sky-courier","tower-fortress","island-architect","gravity-switch","circuit-builder","turbo-table-tennis","space-salvage","dungeon-forge","turbo-arena","little-match","orbit-breaker"]) {
    assert.equal(ids.has(id), true, `arcade/local original ${id} is supported`);
  }
  const tgoFiles = fs.readdirSync(path.join(root, "library-source/html5-games")).filter(name => /^tgo-.*\.html$/.test(name));
  assert.equal(tgoFiles.length, 48);
  for (const name of tgoFiles) {
    const id = `library-source/html5-games/${name}`;
    assert.equal(ids.has(id), true, `${name} is supported offline`);
  }
  for (const excluded of ["slope", "sandspiel", "orb-farm", "realmz-io", "bonk-io", "skribbl-io", "gartic-io"]) {
    assert.equal(ids.has(excluded), false, `${excluded} is an outside or link-only wrapper and must not be cached`);
  }
  assert.equal(games.filter(game => game.kind === "arcade").length, 22);
});

test("content fingerprints and the release manifest match disk files", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "offline-manifest.json"), "utf8"));
  assert.equal(manifest.version, 1);
  assert.equal(manifest.shell, core.SHELL_VERSION);
  assert.equal(manifest.games.length, core.GAMES.length);
  const crypto = require("node:crypto");
  for (const game of core.GAMES) {
    const entry = manifest.games.find(item => item.id === game.id);
    assert.ok(entry, `manifest has ${game.id}`);
    assert.deepEqual(entry.files, game.files);
    assert.equal(entry.bytes, game.bytes);
    const hash = crypto.createHash("sha256");
    let bytes = 0;
    for (const file of game.files) {
      const data = fs.readFileSync(path.join(root, file.slice(1)));
      bytes += data.length;
      hash.update(file); hash.update("\0"); hash.update(data); hash.update("\0");
    }
    const version = "f" + hash.digest("hex").slice(0, 12);
    assert.equal(entry.version, version, `${game.id} version is the content fingerprint`);
    assert.equal(game.version, version);
    assert.equal(entry.bytes, bytes);
    assert.equal(core.isValidVersion(version), true);
  }
});

test("offline checks accept the exact published bytes and reject a same-size substitution", async () => {
  for (const game of core.listGames()) {
    const parts = game.files.map(file => new Blob([fs.readFileSync(path.join(root, file))]));
    assert.equal(await core.matchesGameRelease(game, parts), true, game.title);
    const changed = new Uint8Array(await parts[0].arrayBuffer());
    changed[0] ^= 1;
    assert.equal(await core.matchesGameRelease(game, [new Blob([changed]), ...parts.slice(1)]), false, game.title);
    assert.equal(await core.matchesGameRelease(game, parts.slice(1)), false, game.title);
    assert.equal(await core.matchesGameRelease({ ...game, bytes: game.bytes + 1 }, parts), false, game.title);
  }
});

test("service worker version and import stay in step with the shell version", () => {
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const coreSource = fs.readFileSync(path.join(root, "offline-core.js"), "utf8");
  const shell = coreSource.match(/const SHELL_VERSION = "([^"]+)";/)[1];
  const swVersion = sw.match(/const SW_VERSION = "([^"]+)";/)[1];
  assert.equal(swVersion, shell);
  assert.match(sw, /importScripts\("\/offline-core\.js\?v=" \+ SW_VERSION\)/);
  assert.match(sw, /updateViaCache/ .source ? /skipWaiting\(\)/ : /skipWaiting\(\)/);
  assert.match(sw, /request\.cache === "reload"/, "fresh downloads bypass the installed cache");
  assert.match(sw, /if \(url\.search && !isNavigation\) return;/, "queries only pass for navigation");
  assert.match(sw, /if \(path === "\/api" \|\| path\.startsWith\("\/api\/"\)/, "proxy and API paths are never intercepted");
  assert.equal(core.SHELL_FILES.includes("/offline-manifest.json"), true);
  assert.equal(core.SHELL_FILES.includes("/sw.js"), false);
});

test("release target validation only allows allowlisted files and identical file sets", () => {
  const game = core.gameById("glow-circuit");
  const target = core.targetGame(game, { id: game.id, version: "f123456789abc", bytes: game.bytes + 4, files: game.files });
  assert.equal(target.version, "f123456789abc");
  assert.equal(target.bytes, game.bytes + 4);
  assert.equal(core.targetGame(game, { id: game.id, version: "x1", bytes: 1, files: [...game.files, "/api/proxy"] }), null);
  assert.equal(core.targetGame(game, { id: game.id, version: "bad version!", bytes: 1, files: game.files }), null);
  assert.equal(core.targetGame(game, { id: "other", version: "x1", bytes: 1, files: game.files }), null);
  const manifest = core.normalizeManifest({
    version: 1, shell: core.SHELL_VERSION,
    games: [
      { id: game.id, version: "f123456789abc", bytes: game.bytes + 4, files: game.files },
      { id: game.id, version: "bad version!", bytes: 1, files: game.files },
      { id: "unknown", version: "x1", bytes: 1, files: game.files },
      { id: game.id, version: "f999999999999", bytes: 2, files: [...game.files, "/games/evil.js"] }
    ]
  });
  assert.equal(manifest.games[game.id].version, "f123456789abc");
  assert.equal(core.normalizeManifest({ version: 2, shell: core.SHELL_VERSION, games: [] }).shell, "");
});

test("installed status needs the exact current version, not only a newer-looking string", () => {
  const game = core.gameById("glow-circuit");
  const files = game.files.map(file => ({ path: file, bytes: 5 }));
  const entry = core.makeInstalledEntry(game, files, 1000);
  assert.equal(core.installedStatus(game, entry), "ready");
  assert.equal(core.installedStatus({ ...game, version: "z-newer" }, entry), "update");
  assert.equal(core.installedStatus({ ...game, version: "a-older" }, entry), "update");
  assert.equal(core.installedStatus({ ...game, version: game.version, files: [...game.files, "/games/other.js"] }, entry), "update");
});

test("download plan lists missing games, updates and exact byte estimates", () => {
  const games = core.listGames();
  const empty = core.downloadPlan(games, { games: {} });
  assert.equal(empty.missing.length, games.length);
  assert.equal(empty.updates.length, 0);
  assert.equal(empty.missingBytes, games.reduce((total, game) => total + game.bytes, 0));
  const first = games[0];
  const entry = core.makeInstalledEntry(first, first.files.map(file => ({ path: file, bytes: 1 })), 10);
  const plan = core.downloadPlan(games, { games: { [first.id]: entry } });
  assert.equal(plan.missing.includes(first.id), false);
  assert.equal(plan.updates.length, 0);
  const outdatedGame = { ...first, version: "f-new" };
  const plan2 = core.downloadPlan([outdatedGame, games[1]], { games: { [first.id]: entry } });
  assert.deepEqual(plan2.updates, [first.id]);
  assert.deepEqual(plan2.missing, [games[1].id]);
  assert.equal(plan2.updateBytes, first.bytes);
  assert.equal(plan2.totalBytes, first.bytes + games[1].bytes);
  assert.equal(core.downloadPlan([first], { games: { [first.id]: { ...entry, version: "old", cache: core.cacheNameFor(first.id, "old") } } }).updates.length, 1);
});

test("saved scores are extracted from first-party game save formats", () => {
  assert.deepEqual(core.extractGameScore("library-source/html5-games/tgo-snake-arena.html", {
    "turbo-original-stats:snake-arena": JSON.stringify({ bestScore: 420, wins: 2, plays: 5 }),
    "turbo-original-best:snake-arena": "350"
  }), { score: 420, label: "Best score" });
  assert.deepEqual(core.extractGameScore("library-source/html5-games/tgo-darts-3000.html", { "turbo-original-best:darts-3000": "180" }), { score: 180, label: "Best score" });
  assert.deepEqual(core.extractGameScore("glow-circuit", { "glow-circuit:highScore": "77" }), { score: 77, label: "Best score" });
  assert.deepEqual(core.extractGameScore("skyline-sprint", { "skyline-sprint:records": JSON.stringify({ list: [], score: 55 }) }), null, "non-score records are ignored");
  assert.equal(core.extractGameScore("glow-circuit", { "glow-circuit:scores": JSON.stringify([{ score: 10 }, { score: 44 }]) })?.score, 44);
  assert.equal(core.extractGameScore("glow-circuit", null), null);
  assert.equal(core.extractGameScore("glow-circuit", "not json"), null);
  assert.equal(core.extractGameScore("glow-circuit", { "glow-circuit:bestScore": "-5" }), null);
  assert.equal(core.extractGameScore("glow-circuit", { "glow-circuit:bestScore": "99999999999999999" }), null);
  const norm = core.normalizeScores({
    "glow-circuit": { score: 12.9, label: "Best score", at: 5, offline: true },
    "not-a-game": { score: 5 }, "skyline-sprint": { score: -1 }, "pulsar-hockey": { score: 3, label: 7 }
  });
  assert.deepEqual(Object.keys(norm), ["glow-circuit", "pulsar-hockey"]);
  assert.equal(norm["glow-circuit"].score, 12);
  assert.equal(norm["glow-circuit"].offline, true);
  assert.equal(norm["pulsar-hockey"].label, "Best score");
});

test("queue rules pause interrupted jobs, drop unknown games and keep progress", () => {
  const raw = [
    { id: "glow-circuit", action: "download", state: "running", percent: 40, bytes: 100, totalBytes: 300, addedAt: 10 },
    { id: "skyline-sprint", action: "update", state: "paused", reason: "interrupted", percent: 12, bytes: 5, totalBytes: 50 },
    { id: "glow-circuit", action: "download", state: "queued" },
    { id: "not-a-game", action: "download", state: "queued" },
    { id: "pocket-putt", action: "weird", state: "weird", error: "x".repeat(500), attempts: 999 },
    null, "string"
  ];
  const queue = core.normalizeQueue(raw, core.GAMES.map(game => game.id));
  assert.equal(queue.length, 3);
  assert.equal(queue[0].state, "paused");
  assert.equal(queue[0].reason, "interrupted");
  assert.equal(queue[0].percent, 40);
  assert.equal(queue[0].bytes, 100);
  assert.equal(queue[0].totalBytes, 300);
  assert.equal(queue[1].action, "update");
  assert.equal(queue[1].reason, "interrupted");
  assert.equal(queue[2].action, "download");
  assert.equal(queue[2].state, "paused");
  assert.equal(queue[2].attempts, 20);
  assert.equal(queue[2].error.length, 180);
  assert.deepEqual(core.normalizeQueue("bad"), []);
});

test("offline metrics, journal and storage estimates validate and warn correctly", () => {
  const metrics = core.normalizeOfflineMetrics({
    everInstalled: { "glow-circuit": true, "not-a-game": true },
    offlinePlays: 4, offlineSyncs: 2,
    offlineScores: { "skyline-sprint": 123, "not-a-game": 4 }
  });
  assert.deepEqual(Object.keys(metrics.everInstalled), ["glow-circuit"]);
  assert.deepEqual(Object.keys(metrics.offlineScores), ["skyline-sprint"]);
  assert.equal(metrics.offlinePlays, 4);
  assert.equal(metrics.offlineSyncs, 2);
  const journal = core.normalizeJournal({
    pending: { "glow-circuit": { at: 100, reason: "save" }, "bad": { at: 5 } },
    pendingPlay: true, lastSync: 99
  });
  assert.deepEqual(Object.keys(journal.pending), ["glow-circuit"]);
  assert.equal(journal.pendingPlay, true);
  assert.equal(journal.lastSync, 99);
  const low = core.storageStatus({ usage: 950, quota: 1000 }, 100);
  assert.equal(low.free, 50);
  assert.equal(low.low, true);
  assert.equal(low.canFit, false);
  const tiny = core.storageStatus({ usage: 100, quota: 1000 }, 0);
  assert.equal(tiny.low, true, "under 8 MB free is low");
  assert.equal(tiny.canFit, false, "a 64 KB safety margin must fit");
  const small = core.storageStatus({ usage: 100, quota: 4 * 1024 * 1024 }, 0);
  assert.equal(small.low, true, "under 8 MB free is low");
  assert.equal(small.canFit, true);
  const huge = core.storageStatus({ usage: 50 * 1024 * 1024, quota: 10 * 1024 * 1024 * 1024 }, 50 * 1024 * 1024);
  assert.equal(huge.low, false);
  assert.equal(huge.canFit, true);
  assert.equal(core.storageStatus(null, 10).canFit, true);
  assert.equal(core.stageCacheName("glow-circuit", "f1"), "tg-offline-stage-glow-circuit-vf1");
  assert.equal(core.normalizeShell(null), null);
});
