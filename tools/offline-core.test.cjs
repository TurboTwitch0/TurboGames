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
