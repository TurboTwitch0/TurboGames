const assert = require("node:assert/strict");
const test = require("node:test");
const core = require("../save-core.js");

function sampleData(extra = {}) {
  return { "glow-circuit:current": JSON.stringify({ level: 3, moves: 12 }), "glow-circuit:sound": "true", ...extra };
}

test("save records classify empty, valid, damaged and oversized text safely", () => {
  assert.equal(core.parseSaveRecord(null).status, "empty");
  assert.equal(core.parseSaveRecord("").status, "corrupt");
  assert.equal(core.parseSaveRecord("{broken").status, "corrupt");
  assert.equal(core.parseSaveRecord("[1,2]").status, "corrupt");
  assert.equal(core.parseSaveRecord("42").status, "corrupt");
  assert.equal(core.parseSaveRecord("{}").status, "empty");
  const parsed = core.parseSaveRecord(JSON.stringify({ a: "1", b: "two", bad: 5 }));
  assert.equal(parsed.status, "ok");
  assert.equal(parsed.keys, 2);
  assert.deepEqual(parsed.data, { a: "1", b: "two" });
  assert.ok(parsed.bytes > 0);
  const huge = JSON.stringify({ a: "x".repeat(core.MAX_SAVE_BYTES + 10) });
  assert.equal(core.parseSaveRecord(huge).status, "corrupt");
  assert.match(core.parseSaveRecord(huge).reason, /8 MB/);
});

test("save data validation is strict for imports and lenient for stored data", () => {
  assert.equal(core.validateSaveData(null).ok, false);
  assert.equal(core.validateSaveData({ a: 5 }).ok, false);
  assert.equal(core.validateSaveData(["a"]).ok, false);
  assert.equal(core.validateSaveData({ "": "x" }).ok, false);
  const good = core.validateSaveData({ a: "1" });
  assert.equal(good.ok, true);
  assert.equal(good.keys, 1);
  assert.deepEqual(core.cleanSaveData({ a: "1", b: 2, c: "three" }), { a: "1", c: "three" });
  const big = core.validateSaveData({ a: "y".repeat(core.MAX_SAVE_BYTES + 1) });
  assert.equal(big.ok, false);
  assert.match(big.error, /larger than 8 MB/);
});

test("diff and merge previews never overwrite existing keys without an explicit replace", () => {
  const current = { score: "10", level: "2", old: "x" };
  const incoming = { score: "99", level: "2", extra: "new" };
  const diff = core.diffSaves(current, incoming);
  assert.deepEqual(diff.added, ["extra"]);
  assert.deepEqual(diff.changed, ["score"]);
  assert.deepEqual(diff.removed, ["old"]);
  assert.deepEqual(diff.same, ["level"]);
  assert.deepEqual(core.mergeSaveData(current, incoming, "merge"), { score: "10", level: "2", old: "x", extra: "new" });
  assert.deepEqual(core.mergeSaveData(current, incoming, "replace"), { score: "99", level: "2", extra: "new" });

  const currentRaw = JSON.stringify(current);
  const merge = core.previewSaveChange(currentRaw, incoming, "merge");
  assert.equal(merge.ok, true);
  assert.equal(merge.willOverwrite, false);
  assert.equal(merge.adds, 1);
  assert.equal(merge.overwrites, 0);
  assert.equal(merge.added.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(merge.resultData)), { score: "10", level: "2", old: "x", extra: "new" });

  const replace = core.previewSaveChange(currentRaw, incoming, "replace");
  assert.equal(replace.willOverwrite, true);
  assert.equal(replace.overwrites, 1);
  assert.equal(replace.removes, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(replace.resultData)), { score: "99", level: "2", extra: "new" });
  const same = core.previewSaveChange(currentRaw, current, "replace");
  assert.equal(same.changes, false);
  assert.equal(same.willOverwrite, false);
  const sameMerge = core.previewSaveChange(currentRaw, current, "merge");
  assert.equal(sameMerge.changes, false);
});

test("a damaged current save is marked clearly and kept by a recovery point", () => {
  const preview = core.previewSaveChange("{broken", sampleData(), "merge");
  assert.equal(preview.ok, true);
  assert.equal(preview.current.status, "corrupt");
  assert.equal(preview.currentCorrupt, true);
  assert.equal(preview.willOverwrite, true);
  assert.equal(preview.changes, true);
  assert.deepEqual(JSON.parse(JSON.stringify(preview.resultData)), sampleData());
  const badIncoming = core.previewSaveChange("{}", { key: 5 }, "merge");
  assert.equal(badIncoming.ok, false);
});

test("single game export files round-trip and reject bad or foreign files", () => {
  const data = sampleData();
  const envelope = core.buildGameExport({ gameId: "glow-circuit", title: "Glow Circuit", engine: "arcade", savedAt: 1760000000000, data, now: 1760000001000 });
  assert.equal(envelope.format, "turbogames-save");
  assert.equal(envelope.version, 1);
  const text = JSON.stringify(envelope);
  const parsed = core.parseGameExport(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.envelope.gameId, "glow-circuit");
  assert.deepEqual(parsed.envelope.data, data);
  assert.equal(parsed.envelope.savedAt, 1760000000000);

  const tampered = JSON.parse(text);
  tampered.data["glow-circuit:sound"] = "false";
  assert.equal(core.parseGameExport(JSON.stringify(tampered)).ok, false);
  assert.match(core.parseGameExport(JSON.stringify(tampered)).error, /checksum/);
  assert.equal(core.parseGameExport("not json").ok, false);
  assert.equal(core.parseGameExport("[]").ok, false);
  assert.equal(core.parseGameExport(JSON.stringify({ format: "other", game: { id: "x" }, data: { a: "1" } })).ok, false);
  const backupLike = { app: "TurboGames", version: 3, favorites: [], look: {}, passport: {} };
  const backupError = core.parseGameExport(JSON.stringify(backupLike));
  assert.equal(backupError.ok, false);
  assert.match(backupError.error, /full library backup/i);
  const noData = core.buildGameExport({ gameId: "glow-circuit", data: {} });
  assert.equal(core.parseGameExport(JSON.stringify(noData)).ok, false);
  const badVersion = { ...envelope, version: 99 };
  assert.equal(core.parseGameExport(JSON.stringify(badVersion)).ok, false);
  const wrongId = { ...envelope, game: { id: "" } };
  assert.equal(core.parseGameExport(JSON.stringify(wrongId)).ok, false);
});

test("checkpoints and slots enforce limits and clean bad entries", () => {
  const data = sampleData();
  const made = core.makeEntry({ gameId: "glow-circuit", kind: "slot", slot: 2, data, savedAt: 100, engine: "arcade", now: 500 });
  assert.equal(made.ok, true);
  assert.equal(made.entry.id, "slot:2");
  assert.equal(made.entry.kind, "slot");
  const set = core.setSlot({}, "glow-circuit", 2, made.entry);
  assert.equal(set.ok, true);
  assert.equal(core.normalizeSlots(set.slots)["glow-circuit"]["2"].keys, 2);
  assert.equal(core.setSlot(set.slots, "glow-circuit", 4, made.entry).ok, false);
  const cleared = core.clearSlot(set.slots, "glow-circuit", 2);
  assert.deepEqual(cleared, {});

  let checkpoints = {};
  for (let i = 0; i < core.MAX_CHECKPOINTS_PER_GAME; i += 1) {
    const entry = core.makeEntry({ gameId: "glow-circuit", kind: "checkpoint", label: `Copy ${i}`, data, engine: "arcade", now: 1000 + i });
    assert.equal(entry.ok, true);
    const added = core.addCheckpoint(checkpoints, "glow-circuit", entry.entry);
    assert.equal(added.ok, true, added.error);
    checkpoints = added.checkpoints;
  }
  const extra = core.makeEntry({ gameId: "glow-circuit", kind: "checkpoint", data, now: 2000 });
  const full = core.addCheckpoint(checkpoints, "glow-circuit", extra.entry);
  assert.equal(full.ok, false);
  assert.match(full.error, /already has 8 checkpoints/);
  const newest = checkpoints["glow-circuit"][0];
  const removed = core.removeCheckpoint(checkpoints, "glow-circuit", newest.id);
  assert.equal(removed["glow-circuit"].length, core.MAX_CHECKPOINTS_PER_GAME - 1);
  assert.equal(core.addCheckpoint(removed, "glow-circuit", extra.entry).ok, true);

  const broken = core.normalizeCheckpoints({ "glow-circuit": [{ kind: "checkpoint", gameId: "glow-circuit", data: { bad: 1 } }, "junk", null] });
  assert.deepEqual(broken, {});
  assert.equal(core.makeEntry({ gameId: "glow-circuit", data: {} }).ok, false);
});

test("slots and checkpoints from another backup merge without replacing local copies", () => {
  const data = sampleData();
  const slot2 = core.makeEntry({ gameId: "g", kind: "slot", slot: 2, data, now: 1 }).entry;
  const slot1 = core.makeEntry({ gameId: "g", kind: "slot", slot: 1, data: { a: "other" }, now: 2 }).entry;
  const local = core.setSlot({}, "g", 1, slot1).slots;
  const incoming = core.setSlot({}, "g", 2, slot2).slots;
  const merged = core.mergeSlots(local, incoming);
  assert.equal(merged.added, 1);
  assert.equal(merged.slots.g["1"].data.a, "other");
  assert.equal(merged.slots.g["2"].data["glow-circuit:sound"], "true");
  assert.equal(merged.slots.g["2"].data.a, undefined);
  const cpLocal = core.addCheckpoint({}, "g", core.makeEntry({ gameId: "g", data, now: 5, id: "cp:local" }).entry).checkpoints;
  const cpIncoming = core.addCheckpoint({}, "g", core.makeEntry({ gameId: "g", data, now: 6, id: "cp:backup" }).entry).checkpoints;
  const mergedCp = core.mergeCheckpoints(cpLocal, cpIncoming);
  assert.equal(mergedCp.added, 1);
  assert.equal(mergedCp.checkpoints.g.length, 2);
  assert.equal(core.mergeCheckpoints(mergedCp.checkpoints, cpIncoming).added, 0);
});

test("recovery points keep the last three and keep corrupt raw bytes exactly", () => {
  const points = [];
  for (let i = 0; i < 5; i += 1) {
    points.push(core.makeRecoveryPoint({ label: `Point ${i}`, entries: [{ id: "glow-circuit", raw: i === 4 ? "{broken" : "{\"a\":\"1\"}" }], now: 1000 + i }));
  }
  let list = [];
  for (const point of points) list = core.pushRecovery(list, point);
  assert.equal(list.length, 3);
  assert.equal(list[0].label, "Point 4");
  assert.equal(list[0].saves["glow-circuit"], "{broken");
  const normalized = core.normalizeRecoveryPoints([...list, { id: "bad", saves: { "../x": "no" } }]);
  assert.equal(normalized.length, 3);
  const withManager = core.makeRecoveryPoint({ label: "Before backup", entries: [], manager: { slots: { g: { 1: core.makeEntry({ gameId: "g", kind: "slot", slot: 1, data: { a: "1" } }).entry } }, checkpoints: {} }, now: 5000 });
  assert.equal(withManager.manager.slots.g["1"].keys, 1);
  const quarantine = core.normalizeQuarantine([{ id: "g", at: 1, raw: "{bad" }, { id: "bad id\u0000", raw: "x" }, "junk"]);
  assert.equal(quarantine.length, 1);
  assert.equal(quarantine[0].raw, "{bad");
});

test("storage statistics separate save bytes from total browser use", () => {
  const good = JSON.stringify({ a: "1", b: "hello" });
  const summary = core.summarizeStorage({
    gameEntries: [{ id: "g1", raw: good }, { id: "g2", raw: "{broken" }, { id: "g3", raw: "null" }],
    managerKeys: [JSON.stringify({ slots: {} })],
    totalChars: 1000, available: false
  });
  assert.equal(summary.available, false);
  assert.equal(summary.savedGames, 1);
  assert.equal(summary.damagedGames, 2);
  assert.equal(summary.totalKeys, 2);
  assert.equal(summary.usedBytes, 2000);
  assert.ok(summary.saveBytes > 0);
  assert.ok(summary.saveStorageBytes > 0);
  assert.ok(summary.managerStorageBytes > 0);
  assert.ok(summary.otherBytes >= 0);
  assert.equal(summary.limitBytes, core.TYPICAL_STORAGE_LIMIT);
  assert.equal(summary.freeBytes, Math.max(0, core.TYPICAL_STORAGE_LIMIT - 2000));
  assert.equal(core.formatBytes(512), "512 B");
  assert.match(core.formatBytes(2048), /2\.0 KB/);
  assert.match(core.formatBytes(3 * 1024 * 1024), /3\.0 MB/);
});

test("compatibility classes cover bridge, Godot, originals, arcade, emulators, native IndexedDB and external sites", () => {
  assert.equal(core.classifyItem({ id: "library-source/html5-games/tgo-snake-arena.html", source: "library-source/html5-games/tgo-snake-arena.html" }).engine, "tgo");
  assert.equal(core.classifyItem({ id: "glow-circuit", source: "games/glow-circuit.html", playerAssets: "arcade" }).engine, "arcade");
  assert.equal(core.classifyItem({ id: "orbit-breaker", source: "games/orbit-breaker.html" }).engine, "arcade");
  assert.equal(core.classifyItem({ id: "library-source/html5-games/cltowerwizard.html", userFiles: "tower-wizard" }).engine, "godot");
  assert.equal(core.classifyItem({ id: "library-source/emulated/n64/clfzerox.html", category: "emulator" }).engine, "emulator");
  assert.equal(core.classifyItem({ id: "library-source/emulated/x.html", emulatorLauncher: true }).engine, "emulator");
  assert.equal(core.classifyItem({ id: "library-source/html5-games/cleaglercraft262.html", source: "library-source/html5-games/cleaglercraft262.html" }).engine, "native-idb");
  assert.equal(core.classifyItem({ id: "x", source: "x.html", launchMode: "official" }).engine, "online");
  assert.equal(core.classifyItem({ id: "x", source: "x.html", sourceStatus: "unavailable" }).engine, "online");
  assert.equal(core.classifyItem({ id: "library-source/html5-games/cl2048.html", source: "library-source/html5-games/cl2048.html" }).engine, "bridge");
  assert.equal(core.classifyItem(null).engine, "unknown");
  assert.equal(core.engineInfo("emulator").fullBackup, false);
  assert.equal(core.engineInfo("native-idb").fullBackup, false);
  assert.equal(core.engineInfo("bridge").fullBackup, true);
  assert.match(core.engineInfo("emulator").note, /NOT included in library backups/i);
  assert.match(core.engineInfo("native-idb").note, /NOT listed, exported, imported or included/i);
});

test("Unity file backups include progress while world client backups cover only settings", () => {
  const block = core.classifyItem({ userFiles: "unity-block-blast" });
  assert.equal(block.engine, "unity");
  assert.equal(core.classifyItem({ userFiles: "gamemaker-soft-wet" }).engine, "gamemaker");
  assert.equal(block.fullBackup, true);
  assert.deepEqual(core.userFiles({ __turbo_userfs_v1: '{"PlayerPrefs":{"time":148,"bytes":"YQ=="}}' }),
    [{ name: "PlayerPrefs", time: 148, size: 1, signed: false }]);
  const reflex = core.classifyItem({ source: "library-source/html5-games/clreflexclient.html" });
  assert.equal(reflex.engine, "worlds");
  assert.equal(reflex.fullBackup, false);
  assert.equal(reflex.badge, "Settings only");
  assert.match(reflex.note, /Export your worlds/);
});

test("Godot save files decode names, sizes and the three native maze slots", () => {
  const files = {
    "game.res": { time: 1760000000000, bytes: Buffer.from([1, 2, 3, 4]).toString("base64"), signed: false },
    "device_settings.res": { time: 1760000000001, bytes: Buffer.from([5, 6]).toString("base64"), signed: true }
  };
  const data = { __turbo_userfs_v1: JSON.stringify(files), other: "kept" };
  const decoded = core.godotFiles(data);
  assert.equal(decoded.length, 2);
  assert.equal(decoded[0].name, "device_settings.res");
  assert.equal(decoded[0].size, 2);
  assert.equal(decoded[0].signed, true);
  assert.equal(core.godotFiles({ __turbo_userfs_v1: "{bad" }).length, 0);
  const mazeData = {
    __turbo_userfs_v1: JSON.stringify({
      "Saves/savegame1.save": files["game.res"], "Saves/savegame3.save": files["device_settings.res"], "options.save": files["game.res"]
    })
  };
  const slots = core.nativeSlots({ userFiles: "small-mazes" }, mazeData);
  assert.equal(slots.length, 3);
  assert.equal(slots[0].present, true);
  assert.equal(slots[1].present, false);
  assert.equal(slots[2].present, true);
  assert.equal(slots[2].size, 2);
  assert.deepEqual(core.nativeSlots({ userFiles: "tower-wizard" }, mazeData), []);
});

test("Level Up maps zero-based file names to the game's A, B and C slots", () => {
  const files = {
    PlayerPrefs: { bytes: "YQ==" }, "Saves/save_slot_1.lummm": { bytes: "YWI=" },
    "Other/save_slot_2.lummm": { bytes: "YQ==" }
  };
  const slots = core.nativeSlots({ userFiles: "unity-lummm" }, { __turbo_userfs_v1: JSON.stringify(files) });
  assert.deepEqual(slots.map(s => [s.slot, s.size, s.present]), [["A", 0, false], ["B", 2, true], ["C", 0, false]]);
});

test("library save sections export, validate and preview new, changed and damaged saves", () => {
  const describe = id => ({ title: id === "glow-circuit" ? "Glow Circuit" : "Other", engine: id === "glow-circuit" ? "arcade" : "bridge" });
  const currentGood = sampleData();
  const incomingGood = { ...sampleData(), "glow-circuit:level": "4" };
  const saves = core.buildLibrarySaves({
    entries: [
      { id: "glow-circuit", raw: JSON.stringify(currentGood) },
      { id: "damaged", raw: "{broken" },
      { id: "empty", raw: "{}" }
    ],
    meta: { v: 1, games: { "glow-circuit": { lastSaved: 1760000000000, hash: "abc" } } },
    slots: { "glow-circuit": { 1: core.makeEntry({ gameId: "glow-circuit", kind: "slot", slot: 1, data: currentGood }).entry } },
    checkpoints: { "glow-circuit": [core.makeEntry({ gameId: "glow-circuit", data: currentGood, id: "cp:1", now: 10 }).entry] },
    describe, now: 1760000005000
  });
  assert.equal(saves.version, 1);
  assert.equal(saves.items["glow-circuit"].status, "ok");
  assert.equal(saves.items["glow-circuit"].title, "Glow Circuit");
  assert.equal(saves.items["glow-circuit"].savedAt, 1760000000000);
  assert.equal(saves.items["damaged"].status, "corrupt");
  assert.equal(saves.items.empty, undefined);
  const roundTrip = core.parseLibrarySaves(JSON.parse(JSON.stringify(saves)));
  assert.equal(roundTrip.ok, true);
  assert.equal(roundTrip.items["glow-circuit"].status, "ok");
  assert.equal(roundTrip.items.damaged.status, "damaged");
  assert.equal(roundTrip.items.damaged.raw, "{broken", "damaged backup entries keep their raw bytes for restore");
  assert.equal(roundTrip.slots["glow-circuit"]["1"].keys, 2);
  assert.equal(core.MAX_BACKUP_BYTES, 32 * 1024 * 1024);

  const tampered = JSON.parse(JSON.stringify(saves));
  tampered.items["glow-circuit"].checksum = "00000000";
  const tamperedParsed = core.parseLibrarySaves(tampered);
  assert.equal(tamperedParsed.items["glow-circuit"].status, "damaged");

  const currentEntries = [{ id: "glow-circuit", raw: JSON.stringify(currentGood) }, { id: "keep-me", raw: JSON.stringify({ x: "1" }) }];
  const keepPreview = core.previewLibrarySaves(currentEntries, roundTrip, "keep");
  assert.equal(keepPreview.added.length, 0);
  assert.equal(keepPreview.conflicts.length, 0);
  assert.equal(keepPreview.same.length, 1);
  assert.equal(keepPreview.damaged.length, 1);
  // Use incoming with a change:
  const incomingSaves = core.parseLibrarySaves({ version: 1, items: {
    "glow-circuit": { status: "ok", title: "Glow Circuit", engine: "arcade", data: incomingGood, checksum: core.checksum(JSON.stringify(incomingGood)) },
    "new-game": { status: "ok", title: "New Game", engine: "bridge", data: { a: "1" }, checksum: core.checksum(JSON.stringify({ a: "1" })) },
    "bad-game": { status: "corrupt", title: "Bad", engine: "bridge", raw: "{oops" }
  } });
  const previewKeep = core.previewLibrarySaves(currentEntries, incomingSaves, "keep");
  assert.equal(previewKeep.totals.added, 1);
  assert.equal(previewKeep.totals.conflicts, 1);
  assert.equal(previewKeep.totals.damaged, 1);
  assert.equal(previewKeep.totals.apply, 1);
  assert.equal(previewKeep.plan[0].id, "new-game");
  const previewReplace = core.previewLibrarySaves(currentEntries, incomingSaves, "replace");
  assert.equal(previewReplace.totals.apply, 2);
  assert.equal(previewReplace.plan.find(p => p.id === "glow-circuit").action, "replace");
  const damagedCurrent = [{ id: "glow-circuit", raw: "{bad" }];
  const previewCorrupt = core.previewLibrarySaves(damagedCurrent, incomingSaves, "keep");
  assert.equal(previewCorrupt.conflicts[0].currentCorrupt, true);
  assert.equal(previewCorrupt.totals.apply, 1);

  assert.equal(core.parseLibrarySaves(null).ok, false);
  assert.equal(core.parseLibrarySaves({ version: 9 }).ok, false);
  const mergedMeta = core.mergeLibraryMeta({ v: 1, games: { a: { lastSaved: 5, hash: "x" } } }, { v: 1, games: { a: { lastSaved: 9, hash: "y" }, b: { lastSaved: 7, hash: "z" } } });
  assert.equal(mergedMeta.games.a.lastSaved, 5);
  assert.equal(mergedMeta.games.b.lastSaved, 7);
});
