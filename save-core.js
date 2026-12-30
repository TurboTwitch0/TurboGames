/* TurboGames Save Manager: pure rules for game saves, checkpoints, slots,
   recovery points, previews and backups. No DOM and no browser storage here. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TurboSaveCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const SAVE_PREFIX = "turbogames:save:";
  const BACKUP_VERSION = 4;
  const SAVE_FORMAT = "turbogames-save";
  const SAVE_FORMAT_VERSION = 1;
  const MAX_SAVE_BYTES = 8 * 1024 * 1024;
  const MAX_KEYS = 10000;
  const MAX_IMPORT_BYTES = 6 * 1024 * 1024;
  const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
  const MAX_GAME_ID = 400;
  const MAX_SLOTS = 3;
  const MAX_CHECKPOINTS_PER_GAME = 8;
  const MAX_CHECKPOINTS_TOTAL_BYTES = 2 * 1024 * 1024;
  const MAX_RECOVERY_POINTS = 3;
  const MAX_QUARANTINE = 5;
  const TYPICAL_STORAGE_LIMIT = 5 * 1024 * 1024;
  const NATIVE_IDB_SOURCES = Object.freeze(["library-source/html5-games/cleaglercraft262.html"]);
  const WORLD_SOURCES = Object.freeze([
    "library-source/html5-games/Cleaglercraftmagic.html",
    "library-source/html5-games/clreflexclient.html",
    "library-source/html5-games/clebclient.html",
    "library-source/html5-games/clmodernclient.html",
    "library-source/html5-games/clmodernclientv2.html"
  ]);

  const FEATURE = Object.freeze({
    autoSave: "Automatic save list",
    checkpoints: "Checkpoints and save slots",
    exportImport: "Single-game export and import",
    fullBackup: "Full library backup",
    recovery: "Automatic recovery points"
  });

  const ENGINES = Object.freeze({
    bridge: Object.freeze({
      id: "bridge", label: "Browser save bridge", badge: "Auto-save",
      autoSave: true, checkpoints: true, slots: true, exportImport: true, fullBackup: true, recovery: true,
      note: "The game writes browser storage inside its player frame. TurboGames keeps a copy in this browser (up to 8 MB per game). Only games that have written data appear in the saved list. A game that keeps saves in a server account or its own IndexedDB database may not save here."
    }),
    godot: Object.freeze({
      id: "godot", label: "Godot user files", badge: "Godot save files",
      autoSave: true, checkpoints: true, slots: true, exportImport: true, fullBackup: true, recovery: true,
      note: "The game's user files (save files, options and records) sync through the save bridge. 20 Small Mazes keeps 3 native save files (savegame1-3.save) inside its Godot save. Save Manager slots are separate copies."
    }),
    gamemaker: Object.freeze({
      id: "gamemaker", label: "GameMaker save files", badge: "Game save",
      autoSave: true, checkpoints: true, slots: true, exportImport: true, fullBackup: true, recovery: true,
      note: "TurboGames saves this game's progress and settings in the current browser profile. Export a copy to move them to another browser."
    }),
    unity: Object.freeze({
      id: "unity", label: "Unity player preferences", badge: "Game save",
      autoSave: true, checkpoints: true, slots: true, exportImport: true, fullBackup: true, recovery: true,
      note: "TurboGames saves PlayerPrefs for supported games. This includes the board and scores in Block Blast. Level Up also saves the three in-game files."
    }),
    worlds: Object.freeze({
      id: "worlds", label: "World client settings", badge: "Settings only",
      autoSave: true, checkpoints: true, slots: true, exportImport: true, fullBackup: false, recovery: true,
      note: "Save Manager copies only the settings for this game. Worlds stay separately in this browser and profile. Use Save and Quit before closing the player. Export your worlds in the game before switching sites or clearing browser data."
    }),
    tgo: Object.freeze({
      id: "tgo", label: "TurboGames original", badge: "Original save",
      autoSave: true, checkpoints: true, slots: true, exportImport: true, fullBackup: true, recovery: true,
      note: "TurboGames originals record best scores, wins and unlocks through the save bridge. The game keeps one progress set. Save Manager slots are separate copies, not in-game slots."
    }),
    arcade: Object.freeze({
      id: "arcade", label: "TurboGames arcade", badge: "Arcade save",
      autoSave: true, checkpoints: true, slots: true, exportImport: true, fullBackup: true, recovery: true,
      note: "TurboGames arcade games record best scores and current runs through the save bridge. Glow Circuit and Harbor Rescue keep one current run. Save Manager slots are separate copies, not in-game slots."
    }),
    emulator: Object.freeze({
      id: "emulator", label: "Emulator", badge: "Manual export only",
      autoSave: false, checkpoints: false, slots: false, exportImport: false, fullBackup: false, recovery: false,
      note: "EmulatorJS keeps battery saves and save states in temporary player storage. They are NOT listed here and NOT included in library backups. Use the emulator's Save / Export buttons to download them. Only small emulator settings written through the save bridge can appear in this list."
    }),
    "native-idb": Object.freeze({
      id: "native-idb", label: "Native IndexedDB (Eaglercraft 26.2)", badge: "Not managed",
      autoSave: false, checkpoints: false, slots: false, exportImport: false, fullBackup: false, recovery: false,
      note: "Eaglercraft 26.2 saves its worlds in the browser's own IndexedDB database with native origin access. Those worlds are NOT listed, exported, imported or included in backups."
    }),
    online: Object.freeze({
      id: "online", label: "Official or creator site", badge: "External",
      autoSave: false, checkpoints: false, slots: false, exportImport: false, fullBackup: false, recovery: false,
      note: "This title opens its official or creator site. Its saves stay on that site and are not stored in this browser."
    }),
    unknown: Object.freeze({
      id: "unknown", label: "Game not in catalog", badge: "Unknown game",
      autoSave: false, checkpoints: true, slots: true, exportImport: true, fullBackup: true, recovery: true,
      note: "This save belongs to a game that is not in the current catalog. You can export, back up or delete it, but you cannot launch it here."
    })
  });

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }
  function clampInt(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return min;
    return Math.max(min, Math.min(max, Math.floor(number)));
  }
  function utf8Bytes(text) {
    const value = String(text ?? "");
    if (typeof TextEncoder === "function") return new TextEncoder().encode(value).length;
    return unescape(encodeURIComponent(value)).length;
  }
  function formatBytes(bytes) {
    const value = clampInt(bytes, 0, Number.MAX_SAFE_INTEGER);
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10240 ? 1 : 0)} KB`;
    return `${(value / (1024 * 1024)).toFixed(value < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  }
  function checksum(text) {
    const value = String(text ?? "");
    let hash = 0x811c9dc5;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }
  function isValidGameId(id) {
    return typeof id === "string" && id.length > 0 && id.length <= MAX_GAME_ID && !/[\u0000-\u001f\u007f]/.test(id);
  }

  /* ---------- Save data rules ---------- */
  function cleanSaveData(input) {
    const out = {};
    if (!isPlainObject(input)) return out;
    let count = 0;
    for (const key of Object.keys(input)) {
      if (count >= MAX_KEYS) break;
      const value = input[key];
      if (!key || key.length > 1024 || typeof value !== "string") continue;
      out[key] = value;
      count += 1;
    }
    return out;
  }
  function validateSaveData(input) {
    if (!isPlainObject(input)) return { ok: false, error: "Save data must be an object that maps keys to text values." };
    const keys = Object.keys(input);
    if (keys.length > MAX_KEYS) return { ok: false, error: "Save data has too many entries." };
    const out = {};
    for (const key of keys) {
      if (!key || key.length > 1024) return { ok: false, error: "A save key is empty or too long." };
      if (typeof input[key] !== "string") return { ok: false, error: "Every save value must be text." };
      if (input[key].length > MAX_SAVE_BYTES) return { ok: false, error: "A save value is larger than 8 MB." };
      out[key] = input[key];
    }
    const raw = JSON.stringify(out);
    if (raw.length > MAX_SAVE_BYTES) return { ok: false, error: "Save data is larger than 8 MB." };
    return { ok: true, data: out, bytes: utf8Bytes(raw), keys: keys.length };
  }
  function parseSaveRecord(raw) {
    if (raw === null || raw === undefined) return { status: "empty", reason: "No save is stored for this game.", bytes: 0, keys: 0, data: {}, raw: "" };
    if (typeof raw !== "string") return { status: "corrupt", reason: "The stored save is not text.", bytes: 0, keys: 0, data: {}, raw: "" };
    const bytes = utf8Bytes(raw);
    if (!raw.trim()) return { status: "corrupt", reason: "The stored save is empty or broken.", bytes, keys: 0, data: {}, raw };
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch { return { status: "corrupt", reason: "The stored save is not valid JSON.", bytes, keys: 0, data: {}, raw }; }
    if (!isPlainObject(parsed)) return { status: "corrupt", reason: "The stored save is not a key-value object.", bytes, keys: 0, data: {}, raw };
    if (raw.length > MAX_SAVE_BYTES) return { status: "corrupt", reason: "The stored save is larger than the 8 MB bridge limit.", bytes, keys: 0, data: {}, raw };
    const data = cleanSaveData(parsed);
    const keys = Object.keys(data).length;
    if (!keys) return { status: "empty", reason: "The save has no entries.", bytes, keys: 0, data: {}, raw };
    return { status: "ok", bytes, keys, data, raw };
  }
  function savesEqual(a, b) {
    const left = cleanSaveData(a);
    const right = cleanSaveData(b);
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    for (const key of leftKeys) if (!Object.prototype.hasOwnProperty.call(right, key) || left[key] !== right[key]) return false;
    return true;
  }
  function diffSaves(current, incoming) {
    const cur = cleanSaveData(current);
    const inc = cleanSaveData(incoming);
    const added = [];
    const changed = [];
    const removed = [];
    const same = [];
    for (const key of Object.keys(inc)) {
      if (!Object.prototype.hasOwnProperty.call(cur, key)) added.push(key);
      else if (cur[key] !== inc[key]) changed.push(key);
      else same.push(key);
    }
    for (const key of Object.keys(cur)) if (!Object.prototype.hasOwnProperty.call(inc, key)) removed.push(key);
    return { added, changed, removed, same, hasChanges: added.length + changed.length + removed.length > 0 };
  }
  function mergeSaveData(current, incoming, mode) {
    const cur = cleanSaveData(current);
    const inc = cleanSaveData(incoming);
    if (mode === "replace") return { ...inc };
    const out = { ...cur };
    for (const key of Object.keys(inc)) if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = inc[key];
    return out;
  }
  function previewSaveChange(currentRaw, incomingData, mode = "merge") {
    const valid = validateSaveData(incomingData);
    if (!valid.ok) return { ok: false, error: valid.error };
    const current = parseSaveRecord(currentRaw);
    const currentData = current.status === "ok" ? current.data : {};
    const diff = diffSaves(currentData, valid.data);
    const effectiveMode = mode === "replace" ? "replace" : "merge";
    const result = mergeSaveData(currentData, valid.data, effectiveMode);
    const resultRaw = JSON.stringify(result);
    const corrupt = current.status === "corrupt";
    const adds = effectiveMode === "replace" ? diff.added.length : diff.added.length;
    const overwrites = effectiveMode === "replace" ? (corrupt ? valid.keys : diff.changed.length) : (corrupt ? valid.keys : 0);
    const removes = effectiveMode === "replace" && !corrupt ? diff.removed.length : 0;
    const willOverwrite = effectiveMode === "replace" ? (current.status === "ok" && (diff.changed.length + diff.removed.length > 0)) || corrupt : corrupt || (current.status === "empty" && false);
    const changes = effectiveMode === "replace"
      ? (corrupt || current.status === "empty" || diff.hasChanges)
      : (corrupt ? true : diff.added.length > 0);
    return {
      ok: true, mode: effectiveMode, current: { status: current.status, bytes: current.bytes, keys: current.keys, reason: current.reason || "" },
      incoming: { bytes: valid.bytes, keys: valid.keys }, diff, added: diff.added, changed: diff.changed, removed: diff.removed,
      adds, overwrites, removes, willOverwrite, currentCorrupt: corrupt, changes,
      resultBytes: utf8Bytes(resultRaw), resultKeys: Object.keys(result).length, resultData: result
    };
  }

  /* ---------- Single game export and import ---------- */
  function buildGameExport({ gameId, title, engine, savedAt, data, now }) {
    const clean = cleanSaveData(data);
    return {
      format: SAVE_FORMAT, version: SAVE_FORMAT_VERSION, app: "TurboGames",
      exportedAt: new Date(clampInt(now, 0, 9e15) || Date.now()).toISOString(),
      game: { id: String(gameId), title: String(title || gameId), engine: String(engine || "bridge") },
      savedAt: Number.isFinite(savedAt) ? savedAt : null,
      checksum: checksum(JSON.stringify(clean)),
      data: clean
    };
  }
  function parseGameExport(text) {
    if (typeof text !== "string" || !text.trim()) return { ok: false, error: "This file is empty." };
    if (utf8Bytes(text) > MAX_IMPORT_BYTES) return { ok: false, error: "This file is too large to be a save file (over 6 MB)." };
    let raw;
    try { raw = JSON.parse(text); }
    catch { return { ok: false, error: "This file is not valid JSON." }; }
    if (!isPlainObject(raw)) return { ok: false, error: "This file is not a TurboGames save file." };
    if (raw.format !== SAVE_FORMAT) {
      if (raw.app === "TurboGames" && (raw.look || raw.profile || raw.favorites || raw.passport || raw.saves || raw.stats)) {
        return { ok: false, error: "This is a full library backup. Use Import library backup instead." };
      }
      return { ok: false, error: "This is not a TurboGames save file." };
    }
    if (raw.version !== SAVE_FORMAT_VERSION) return { ok: false, error: "This save file uses an unsupported format version." };
    if (!isPlainObject(raw.game) || !isValidGameId(raw.game.id)) return { ok: false, error: "The save file does not name a valid game." };
    const valid = validateSaveData(raw.data);
    if (!valid.ok) return { ok: false, error: valid.error };
    if (!valid.keys) return { ok: false, error: "This save file has no game data." };
    if (raw.checksum !== undefined) {
      const expected = checksum(JSON.stringify(raw.data));
      if (typeof raw.checksum !== "string" || raw.checksum !== expected) return { ok: false, error: "This save file is damaged: its checksum does not match." };
    }
    return {
      ok: true,
      envelope: {
        gameId: raw.game.id, title: typeof raw.game.title === "string" ? raw.game.title.slice(0, 200) : raw.game.id,
        engine: typeof raw.game.engine === "string" ? raw.game.engine.slice(0, 40) : "bridge",
        savedAt: Number.isFinite(raw.savedAt) ? raw.savedAt : null, data: valid.data, bytes: valid.bytes, keys: valid.keys
      }
    };
  }

  /* ---------- Manager state: meta, slots, checkpoints ---------- */
  function normalizeMeta(raw) {
    const meta = { v: 1, games: {}, updatedAt: 0 };
    if (!isPlainObject(raw)) return meta;
    meta.updatedAt = clampInt(raw.updatedAt, 0, 9e15);
    if (!isPlainObject(raw.games)) return meta;
    let count = 0;
    for (const [id, entry] of Object.entries(raw.games)) {
      if (count >= 5000) break;
      if (!isValidGameId(id) || !isPlainObject(entry)) continue;
      const clean = {
        lastSaved: clampInt(entry.lastSaved, 0, 9e15), bytes: clampInt(entry.bytes, 0, MAX_SAVE_BYTES), keys: clampInt(entry.keys, 0, MAX_KEYS),
        hash: typeof entry.hash === "string" ? entry.hash.slice(0, 64) : "", approx: entry.approx === true, corrupt: entry.corrupt === true
      };
      if (Number.isFinite(entry.lastPlayed)) clean.lastPlayed = clampInt(entry.lastPlayed, 0, 9e15);
      if (!clean.lastSaved && !clean.hash) continue;
      meta.games[id] = clean;
      count += 1;
    }
    return meta;
  }
  function normalizeEntry(raw, kind) {
    if (!isPlainObject(raw)) return null;
    if (!isValidGameId(raw.gameId)) return null;
    if (raw.kind !== kind) return null;
    const valid = validateSaveData(raw.data);
    if (!valid.ok || !valid.keys) return null;
    const entry = {
      id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 80) : "",
      kind, gameId: raw.gameId,
      label: typeof raw.label === "string" ? raw.label.slice(0, 60) : (kind === "slot" ? "Save slot" : "Checkpoint"),
      createdAt: clampInt(raw.createdAt, 0, 9e15) || Date.now(),
      savedAt: Number.isFinite(raw.savedAt) ? clampInt(raw.savedAt, 0, 9e15) : null,
      engine: typeof raw.engine === "string" ? raw.engine.slice(0, 40) : "bridge",
      bytes: valid.bytes, keys: valid.keys, data: valid.data
    };
    if (kind === "slot") {
      const slot = clampInt(raw.slot, 0, MAX_SLOTS);
      if (slot < 1) return null;
      entry.slot = slot;
      entry.id = `slot:${slot}`;
    }
    return entry;
  }
  function makeEntry({ gameId, kind = "checkpoint", slot, label, data, savedAt, engine, now, id }) {
    const valid = validateSaveData(data);
    if (!valid.ok) return { ok: false, error: valid.error };
    if (!valid.keys) return { ok: false, error: "The game has no save data to copy." };
    if (!isValidGameId(gameId)) return { ok: false, error: "Invalid game id." };
    const at = clampInt(now, 0, 9e15) || Date.now();
    const entry = {
      id: id ? String(id).slice(0, 80) : (kind === "slot" ? `slot:${clampInt(slot, 1, MAX_SLOTS)}` : `cp:${at.toString(36)}:${Math.random().toString(36).slice(2, 8)}`),
      kind: kind === "slot" ? "slot" : "checkpoint", gameId,
      label: String(label || (kind === "slot" ? `Slot ${clampInt(slot, 1, MAX_SLOTS)}` : "Checkpoint")).slice(0, 60),
      createdAt: at, savedAt: Number.isFinite(savedAt) ? clampInt(savedAt, 0, 9e15) : null,
      engine: String(engine || "bridge").slice(0, 40), bytes: valid.bytes, keys: valid.keys, data: valid.data
    };
    if (kind === "slot") {
      const slotNumber = Number(slot);
      if (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > MAX_SLOTS) return { ok: false, error: "Slot number must be 1, 2 or 3." };
      entry.slot = slotNumber;
    }
    return { ok: true, entry };
  }
  function normalizeSlots(raw) {
    const slots = {};
    if (!isPlainObject(raw)) return slots;
    for (const [gameId, gameSlots] of Object.entries(raw)) {
      if (!isValidGameId(gameId) || !isPlainObject(gameSlots)) continue;
      const clean = {};
      for (let index = 1; index <= MAX_SLOTS; index += 1) {
        const entry = normalizeEntry(gameSlots[String(index)], "slot");
        if (entry && entry.gameId === gameId) { entry.slot = index; entry.id = `slot:${index}`; clean[String(index)] = entry; }
      }
      if (Object.keys(clean).length) slots[gameId] = clean;
    }
    return slots;
  }
  function normalizeCheckpoints(raw) {
    const checkpoints = {};
    if (!isPlainObject(raw)) return checkpoints;
    for (const [gameId, list] of Object.entries(raw)) {
      if (!isValidGameId(gameId) || !Array.isArray(list)) continue;
      const clean = [];
      for (const item of list) {
        if (clean.length >= MAX_CHECKPOINTS_PER_GAME) break;
        const entry = normalizeEntry(item, "checkpoint");
        if (entry && entry.gameId === gameId) clean.push(entry);
      }
      if (clean.length) checkpoints[gameId] = clean.sort((a, b) => b.createdAt - a.createdAt);
    }
    return checkpoints;
  }
  function totalCheckpointBytes(checkpoints) {
    let total = 0;
    for (const list of Object.values(checkpoints || {})) for (const entry of list || []) total += clampInt(entry?.bytes, 0, MAX_SAVE_BYTES);
    return total;
  }
  function setSlot(slots, gameId, index, entry) {
    const next = normalizeSlots(slots);
    const slot = Number(index);
    if (!Number.isInteger(slot) || slot < 1 || slot > MAX_SLOTS) return { ok: false, error: "Slot number must be 1, 2 or 3." };
    if (!entry || entry.gameId !== gameId) return { ok: false, error: "The slot copy does not belong to this game." };
    next[gameId] = { ...(next[gameId] || {}), [String(slot)]: { ...entry, kind: "slot", slot, id: `slot:${slot}` } };
    return { ok: true, slots: next };
  }
  function clearSlot(slots, gameId, index) {
    const next = normalizeSlots(slots);
    const slot = String(clampInt(index, 1, MAX_SLOTS));
    if (next[gameId]) {
      delete next[gameId][slot];
      if (!Object.keys(next[gameId]).length) delete next[gameId];
    }
    return next;
  }
  function addCheckpoint(checkpoints, gameId, entry) {
    const next = normalizeCheckpoints(checkpoints);
    const list = next[gameId] || [];
    if (!entry || entry.gameId !== gameId || entry.kind !== "checkpoint") return { ok: false, error: "Invalid checkpoint.", checkpoints: next };
    if (list.length >= MAX_CHECKPOINTS_PER_GAME) {
      return { ok: false, error: `This game already has ${MAX_CHECKPOINTS_PER_GAME} checkpoints. Delete one first.`, checkpoints: next };
    }
    if (totalCheckpointBytes(next) + entry.bytes > MAX_CHECKPOINTS_TOTAL_BYTES) {
      return { ok: false, error: `Checkpoints are full (${formatBytes(MAX_CHECKPOINTS_TOTAL_BYTES)} limit). Delete an old checkpoint first.`, checkpoints: next };
    }
    next[gameId] = [entry, ...list].sort((a, b) => b.createdAt - a.createdAt);
    return { ok: true, checkpoints: next };
  }
  function removeCheckpoint(checkpoints, gameId, id) {
    const next = normalizeCheckpoints(checkpoints);
    if (!next[gameId]) return next;
    next[gameId] = next[gameId].filter(entry => entry.id !== id);
    if (!next[gameId].length) delete next[gameId];
    return next;
  }
  function mergeSlots(current, incoming) {
    const base = normalizeSlots(current);
    const extra = normalizeSlots(incoming);
    const out = JSON.parse(JSON.stringify(base));
    let added = 0;
    for (const [gameId, gameSlots] of Object.entries(extra)) {
      out[gameId] ||= {};
      for (let index = 1; index <= MAX_SLOTS; index += 1) {
        const entry = gameSlots[String(index)];
        if (!entry || out[gameId][String(index)]) continue;
        out[gameId][String(index)] = { ...entry, slot: index, id: `slot:${index}` };
        added += 1;
      }
      if (!Object.keys(out[gameId]).length) delete out[gameId];
    }
    return { slots: out, added };
  }
  function mergeCheckpoints(current, incoming) {
    const out = JSON.parse(JSON.stringify(normalizeCheckpoints(current)));
    const extra = normalizeCheckpoints(incoming);
    let added = 0;
    for (const [gameId, list] of Object.entries(extra)) {
      out[gameId] ||= [];
      for (const entry of list) {
        if (out[gameId].some(item => item.id === entry.id)) continue;
        const check = addCheckpoint(out, gameId, entry);
        if (check.ok) { out[gameId] = check.checkpoints[gameId]; added += 1; }
      }
    }
    const normalized = normalizeCheckpoints(out);
    return { checkpoints: normalized, added };
  }

  /* ---------- Recovery points and quarantine ---------- */
  function makeRecoveryPoint({ label, entries, manager, now, id }) {
    const at = clampInt(now, 0, 9e15) || Date.now();
    const saves = {};
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (!entry || !isValidGameId(entry.id) || typeof entry.raw !== "string") continue;
      if (entry.raw.length > MAX_SAVE_BYTES + 1024) continue;
      saves[entry.id] = entry.raw;
    }
    const point = {
      id: id ? String(id).slice(0, 80) : `rec:${at.toString(36)}:${Math.random().toString(36).slice(2, 8)}`,
      label: String(label || "Recovery point").slice(0, 80), at, saves
    };
    if (isPlainObject(manager)) {
      point.manager = { slots: normalizeSlots(manager.slots), checkpoints: normalizeCheckpoints(manager.checkpoints) };
    }
    return point;
  }
  function normalizeRecoveryPoints(raw) {
    if (!Array.isArray(raw)) return [];
    const points = [];
    for (const item of raw) {
      if (points.length >= MAX_RECOVERY_POINTS) break;
      if (!isPlainObject(item) || typeof item.id !== "string" || !item.id) continue;
      const saves = {};
      let bytes = 0;
      if (isPlainObject(item.saves)) {
        for (const [id, value] of Object.entries(item.saves)) {
          if (!isValidGameId(id) || typeof value !== "string") continue;
          if (value.length > MAX_SAVE_BYTES + 1024) continue;
          saves[id] = value; bytes += value.length;
        }
      }
      const point = {
        id: item.id.slice(0, 80), label: typeof item.label === "string" ? item.label.slice(0, 80) : "Recovery point",
        at: clampInt(item.at, 0, 9e15) || Date.now(), saves, bytes: utf8Bytes(JSON.stringify(saves))
      };
      if (isPlainObject(item.manager)) {
        point.manager = { slots: normalizeSlots(item.manager.slots), checkpoints: normalizeCheckpoints(item.manager.checkpoints) };
      }
      points.push(point);
    }
    return points.sort((a, b) => b.at - a.at).slice(0, MAX_RECOVERY_POINTS);
  }
  function pushRecovery(list, point) {
    const points = normalizeRecoveryPoints(list).filter(item => item.id !== point.id);
    points.unshift(point);
    return points.sort((a, b) => b.at - a.at).slice(0, MAX_RECOVERY_POINTS);
  }
  function normalizeQuarantine(raw) {
    if (!Array.isArray(raw)) return [];
    const list = [];
    for (const item of raw) {
      if (list.length >= MAX_QUARANTINE) break;
      if (!isPlainObject(item) || !isValidGameId(item.id) || typeof item.raw !== "string") continue;
      if (item.raw.length > MAX_SAVE_BYTES) continue;
      list.push({ id: item.id, at: clampInt(item.at, 0, 9e15) || Date.now(), bytes: utf8Bytes(item.raw), raw: item.raw });
    }
    return list;
  }

  /* ---------- Storage statistics ---------- */
  function summarizeStorage({ gameEntries = [], managerKeys = [], totalChars = 0, available = true } = {}) {
    let saveBytes = 0, saveChars = 0, savedGames = 0, damagedGames = 0, totalKeys = 0;
    for (const entry of gameEntries) {
      const raw = typeof entry?.raw === "string" ? entry.raw : "";
      const parsed = parseSaveRecord(raw);
      if (parsed.status === "ok") { saveBytes += parsed.bytes; saveChars += raw.length; savedGames += 1; totalKeys += parsed.keys; }
      else if (parsed.status === "corrupt") { saveBytes += parsed.bytes; saveChars += raw.length; damagedGames += 1; }
    }
    let managerChars = 0;
    for (const value of managerKeys) if (typeof value === "string") managerChars += value.length;
    const usedChars = clampInt(totalChars, 0, 1e9);
    const usedBytes = usedChars * 2;
    const saveStorageBytes = saveChars * 2;
    const managerStorageBytes = managerChars * 2;
    const otherBytes = Math.max(0, usedBytes - saveStorageBytes - managerStorageBytes);
    return {
      available: available !== false, savedGames, damagedGames, totalKeys,
      saveBytes, saveStorageBytes, managerStorageBytes, otherBytes, usedBytes,
      limitBytes: TYPICAL_STORAGE_LIMIT, freeBytes: Math.max(0, TYPICAL_STORAGE_LIMIT - usedBytes),
      percent: Math.min(100, Math.round((usedBytes / TYPICAL_STORAGE_LIMIT) * 100))
    };
  }

  /* ---------- Compatibility ---------- */
  function engineInfo(id) { return ENGINES[id] || ENGINES.unknown; }
  function classifyItem(item) {
    if (!item || typeof item !== "object") return { ...ENGINES.unknown, engine: "unknown" };
    let engine = "bridge";
    if (item.category === "emulator" || item.emulatorLauncher) engine = "emulator";
    else if (NATIVE_IDB_SOURCES.includes(item.source)) engine = "native-idb";
    else if (WORLD_SOURCES.includes(item.source)) engine = "worlds";
    else if (typeof item.userFiles === "string" && item.userFiles.startsWith("unity-")) engine = "unity";
    else if (typeof item.userFiles === "string" && item.userFiles.startsWith("gamemaker-")) engine = "gamemaker";
    else if (item.userFiles) engine = "godot";
    else if (item.playerAssets === "arcade" || item.id === "orbit-breaker" || item.id === "little-match") engine = "arcade";
    else if (/\/tgo-/.test(item.source || "") || /^library-source\/html5-games\/tgo-/.test(item.id || "")) engine = "tgo";
    else if (item.launchMode === "official" || item.sourceStatus === "unavailable") engine = "online";
    return { ...ENGINES[engine], engine };
  }
  function userFiles(data) {
    const map = data && typeof data === "object" ? data : {};
    const raw = map.__turbo_userfs_v1;
    if (typeof raw !== "string") return [];
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch { return []; }
    if (!isPlainObject(parsed)) return [];
    const files = [];
    for (const [name, entry] of Object.entries(parsed).slice(0, 50)) {
      if (!isPlainObject(entry) || typeof entry.bytes !== "string") continue;
      const clean = entry.bytes.replace(/[^A-Za-z0-9+/=]/g, "");
      const size = Math.max(0, Math.floor(clean.replace(/=+$/, "").length * 3 / 4));
      files.push({ name: name.slice(0, 200), time: clampInt(entry.time, 0, 9e15), size, signed: entry.signed === true });
    }
    return files.sort((a, b) => a.name.localeCompare(b.name));
  }
  function nativeSlots(item, data) {
    const levelUp = item?.userFiles === "unity-lummm";
    if (!levelUp && item?.userFiles !== "small-mazes") return [];
    const files = userFiles(data);
    const slots = [];
    for (let index = 1; index <= 3; index += 1) {
      const name = levelUp ? `Saves/save_slot_${index - 1}.lummm` : `Saves/savegame${index}.save`;
      const match = files.find(file => levelUp ? file.name === name : file.name.split("/").pop() === `savegame${index}.save`);
      slots.push({ slot: levelUp ? "ABC"[index - 1] : index, present: Boolean(match),
        size: match?.size || 0, time: match?.time || 0, name: match?.name || name });
    }
    return slots;
  }

  /* ---------- Library backups (version 4 saves section) ---------- */
  function buildLibraryItem(id, raw, describe, savedAt) {
    if (!isValidGameId(id)) return null;
    const parsed = parseSaveRecord(raw);
    if (parsed.status === "empty") return null;
    const info = typeof describe === "function" ? describe(id) : null;
    const base = {
      gameId: id, title: info && typeof info.title === "string" ? info.title.slice(0, 200) : id,
      engine: info && typeof info.engine === "string" ? info.engine.slice(0, 40) : "unknown",
      size: parsed.bytes, savedAt: Number.isFinite(savedAt) ? clampInt(savedAt, 0, 9e15) : null
    };
    if (parsed.status === "ok") return { status: "ok", ...base, keys: parsed.keys, checksum: checksum(JSON.stringify(parsed.data)), data: parsed.data };
    return { status: "corrupt", ...base, raw: String(raw || "").slice(0, MAX_SAVE_BYTES + 1024), reason: parsed.reason };
  }
  function buildLibrarySaves({ entries = [], meta, slots, checkpoints, describe, now } = {}) {
    const normalizedMeta = normalizeMeta(meta);
    const items = {};
    let count = 0;
    for (const entry of entries) {
      if (count >= 5000) break;
      if (!entry || !isValidGameId(entry.id)) continue;
      const savedAt = normalizedMeta.games[entry.id]?.lastSaved;
      const item = buildLibraryItem(entry.id, entry.raw, describe, savedAt);
      if (!item) continue;
      items[entry.id] = item;
      count += 1;
    }
    return {
      version: 1, exportedAt: new Date(clampInt(now, 0, 9e15) || Date.now()).toISOString(),
      items, slots: normalizeSlots(slots), checkpoints: normalizeCheckpoints(checkpoints), meta: { v: 1, games: normalizedMeta.games }
    };
  }
  function parseLibrarySaves(raw) {
    const empty = { items: {}, slots: {}, checkpoints: {}, meta: { v: 1, games: {} }, skipped: 0 };
    if (!isPlainObject(raw)) return { ok: false, error: "The backup has no valid save section.", ...empty };
    if (raw.version !== 1) return { ok: false, error: "This backup uses an unsupported save section version.", ...empty };
    const items = {};
    let skipped = 0;
    if (isPlainObject(raw.items)) {
      for (const [id, entry] of Object.entries(raw.items).slice(0, 5000)) {
        if (!isValidGameId(id) || !isPlainObject(entry)) { skipped += 1; continue; }
        const title = typeof entry.title === "string" ? entry.title.slice(0, 200) : id;
        const engine = typeof entry.engine === "string" ? entry.engine.slice(0, 40) : "unknown";
        const savedAt = Number.isFinite(entry.savedAt) ? clampInt(entry.savedAt, 0, 9e15) : null;
        if (entry.status === "ok") {
          const valid = validateSaveData(entry.data);
          if (!valid.ok || !valid.keys) { items[id] = { status: "damaged", gameId: id, title, engine, savedAt, reason: valid.error || "The save has no data." }; skipped += 1; continue; }
          if (entry.checksum !== undefined && entry.checksum !== checksum(JSON.stringify(entry.data))) {
            items[id] = { status: "damaged", gameId: id, title, engine, savedAt, reason: "The save checksum does not match." }; skipped += 1; continue;
          }
          items[id] = { status: "ok", gameId: id, title, engine, savedAt, bytes: valid.bytes, keys: valid.keys, data: valid.data };
        } else if (entry.status === "corrupt") {
          const raw = typeof entry.raw === "string" ? entry.raw.slice(0, MAX_SAVE_BYTES + 1024) : "";
          items[id] = { status: "damaged", gameId: id, title, engine, savedAt, bytes: clampInt(entry.size ?? utf8Bytes(raw), 0, MAX_SAVE_BYTES), reason: typeof entry.reason === "string" ? entry.reason.slice(0, 200) : "The backup holds a damaged save.", ...(raw ? { raw } : {}) };
          skipped += 1;
        } else { skipped += 1; }
      }
    }
    return {
      ok: true, items, slots: normalizeSlots(raw.slots), checkpoints: normalizeCheckpoints(raw.checkpoints),
      meta: normalizeMeta({ v: 1, games: isPlainObject(raw.meta) ? raw.meta.games : {} }), skipped
    };
  }
  function previewLibrarySaves(currentEntries, incoming, mode = "keep") {
    const savedMode = mode === "replace" ? "replace" : "keep";
    const current = new Map();
    for (const entry of Array.isArray(currentEntries) ? currentEntries : []) {
      if (entry && isValidGameId(entry.id) && typeof entry.raw === "string") current.set(entry.id, entry.raw);
    }
    const incomingItems = incoming && isPlainObject(incoming.items) ? incoming.items : {};
    const plan = [];
    const added = [], conflicts = [], same = [], damaged = [];
    for (const [id, item] of Object.entries(incomingItems)) {
      const title = typeof item.title === "string" ? item.title : id;
      const engine = typeof item.engine === "string" ? item.engine : "unknown";
      if (item.status !== "ok") { damaged.push({ id, title, engine, reason: item.reason || "Damaged save data." }); continue; }
      const curRaw = current.get(id);
      const cur = parseSaveRecord(curRaw ?? null);
      if (!curRaw || cur.status === "empty") {
        added.push({ id, title, engine, keys: item.keys, bytes: item.bytes, savedAt: item.savedAt });
        plan.push({ id, action: "add", data: item.data });
        continue;
      }
      if (cur.status === "ok" && savesEqual(cur.data, item.data)) {
        same.push({ id, title, engine });
        continue;
      }
      const curData = cur.status === "ok" ? cur.data : {};
      const diff = diffSaves(curData, item.data);
      conflicts.push({
        id, title, engine, savedAt: item.savedAt, incomingTitle: title, currentCorrupt: cur.status === "corrupt",
        currentBytes: cur.bytes, incomingBytes: item.bytes, changed: diff.changed.length, added: diff.added.length, removed: diff.removed.length,
        same: diff.same.length
      });
      if (savedMode === "replace") plan.push({ id, action: "replace", data: item.data });
    }
    return {
      mode: savedMode, added, conflicts, same, damaged, plan,
      totals: { added: added.length, conflicts: conflicts.length, same: same.length, damaged: damaged.length, apply: plan.length }
    };
  }
  function mergeLibraryMeta(currentMeta, incomingMeta) {
    const current = normalizeMeta(currentMeta);
    const incoming = normalizeMeta(incomingMeta);
    const out = { v: 1, games: { ...current.games }, updatedAt: current.updatedAt };
    for (const [id, entry] of Object.entries(incoming.games)) {
      if (!out.games[id]) out.games[id] = entry;
    }
    return out;
  }

  return Object.freeze({
    SAVE_PREFIX, BACKUP_VERSION, SAVE_FORMAT, SAVE_FORMAT_VERSION, MAX_SAVE_BYTES, MAX_KEYS, MAX_IMPORT_BYTES, MAX_BACKUP_BYTES,
    MAX_GAME_ID, MAX_SLOTS, MAX_CHECKPOINTS_PER_GAME, MAX_CHECKPOINTS_TOTAL_BYTES, MAX_RECOVERY_POINTS,
    MAX_QUARANTINE, TYPICAL_STORAGE_LIMIT, NATIVE_IDB_SOURCES, WORLD_SOURCES, ENGINES, FEATURE,
    isPlainObject, clampInt, utf8Bytes, formatBytes, checksum, isValidGameId,
    cleanSaveData, validateSaveData, parseSaveRecord, savesEqual, diffSaves, mergeSaveData, previewSaveChange,
    buildGameExport, parseGameExport,
    normalizeMeta, normalizeEntry, makeEntry, normalizeSlots, normalizeCheckpoints, totalCheckpointBytes,
    setSlot, clearSlot, addCheckpoint, removeCheckpoint, mergeSlots, mergeCheckpoints,
    makeRecoveryPoint, normalizeRecoveryPoints, pushRecovery, normalizeQuarantine,
    summarizeStorage, engineInfo, classifyItem, userFiles, godotFiles: userFiles, nativeSlots,
    buildLibraryItem, buildLibrarySaves, parseLibrarySaves, previewLibrarySaves, mergeLibraryMeta
  });
});
