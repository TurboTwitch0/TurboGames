/* TurboGames local profiles: device-level profile registry and profile-scoped
   storage keys. The first profile keeps the legacy turbogames: keys so existing
   data, tests and backups stay valid. Every other profile writes only under
   turbogames:p:<id>: so favorites, saves, records and achievements stay apart. */
(function startTurboProfiles(root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(typeof localStorage !== "undefined" ? localStorage : null, root);
  else root.TurboProfiles = factory(root.localStorage, root);
})(typeof self !== "undefined" ? self : this, function createTurboProfiles(defaultStorage, root) {
  "use strict";
  const ROOT_PREFIX = "turbogames:";
  const PROFILE_PREFIX = "turbogames:p:";
  const REGISTRY_KEY = "turbogames:profiles";
  const RECOVERY_KEY = "turbogames:profiles:recovery";
  const DEFAULT_ID = "default";
  const NAME_MAX = 30;
  const AVATARS = Object.freeze(["🕹️", "👾", "🎮", "🐉", "🦊", "🐙", "🚀", "⚡", "🌟", "🎯", "🧩", "🤖"]);
  const COLORS = Object.freeze(["#d6ff64", "#a9adff", "#ffb86b", "#6ee7f2", "#ff8fb3", "#8cf2b0"]);
  // Match the 8 MB save bridge limit and leave room for JSON escaping and
  // other profile data. Import files may be larger than the raw data total.
  const MAX_DATA_ENTRY = 9 * 1024 * 1024;
  const MAX_DATA_TOTAL = 24 * 1024 * 1024;
  const MAX_IMPORT_FILE_BYTES = 32 * 1024 * 1024;

  /* Profile data keys. Device settings (theme, performance, proxy, offline
     downloads, touch layout) stay global and are not listed here. */
  const DATA_EXACT = new Set([
    "favorites", "recent",
    "plus:playlists", "plus:stats", "plus:passport", "plus:profile", "plus:ratings", "plus:reports", "plus:searches",
    "plus:recovery", "plus:arcade:layout", "plus:arcade:showcase", "plus:challengeLinks",
    "savemgr:meta", "savemgr:slots", "savemgr:checkpoints", "savemgr:recovery", "savemgr:quarantine",
    "offline:scores", "offline:metrics", "offline:journal", "challenge:prefs", "party:prefs", "workshop:prefs"
  ]);
  const DATA_PREFIXES = [
    "save:", "challenge:history", "challenge:records", "party:history", "party:active", "party:playlists", "party:setup",
    "workshop:levels", "workshop:drafts", "turbo-original-stats:", "turbo-original-best:", "turbo-original-data:"
  ];

  function storage() {
    try { return defaultStorage || root?.localStorage || null; } catch { return null; }
  }
  function isProfileLogicalKey(logical) {
    if (typeof logical !== "string" || !logical || logical.length > 140) return false;
    if (DATA_EXACT.has(logical)) return true;
    return DATA_PREFIXES.some(prefix => logical.startsWith(prefix) && logical.length > prefix.length);
  }
  function isValidId(id) { return typeof id === "string" && /^[a-z0-9-]{1,48}$/i.test(id); }
  function sanitizeName(name, fallback = "Player One") {
    const clean = typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, NAME_MAX) : "";
    return clean || fallback;
  }
  function sanitizeAvatar(value) { return AVATARS.includes(value) ? value : AVATARS[0]; }
  function sanitizeColor(value) { return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : COLORS[0]; }
  function readJson(key, fallback) {
    try {
      const raw = storage()?.getItem(key);
      return raw === null || raw === undefined ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  }
  function writeJson(key, value) {
    try { storage().setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  }
  function legacyProfileName() {
    try {
      const raw = storage()?.getItem("turbogames:plus:profile");
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed.name === "string" && parsed.name.trim()) return sanitizeName(parsed.name);
    } catch {}
    return "Player One";
  }
  function sanitizeProfile(raw, fallbackId, fallbackCreated) {
    const id = isValidId(raw?.id) ? raw.id : (isValidId(fallbackId) ? fallbackId : "default");
    const created = Number(raw?.createdAt);
    return {
      id,
      name: sanitizeName(raw?.name, id === DEFAULT_ID ? legacyProfileName() : "Player"),
      avatar: sanitizeAvatar(raw?.avatar),
      color: sanitizeColor(raw?.color),
      createdAt: Number.isFinite(created) && created > 0 ? Math.floor(created) : (fallbackCreated || Date.now())
    };
  }
  function loadRegistry() {
    const raw = readJson(REGISTRY_KEY, null);
    const profiles = [];
    const seen = new Set();
    if (raw && raw.version === 1 && Array.isArray(raw.profiles)) {
      for (const entry of raw.profiles.slice(0, 12)) {
        if (!entry || !isValidId(entry.id) || seen.has(entry.id)) continue;
        seen.add(entry.id);
        profiles.push(sanitizeProfile(entry, entry.id));
      }
    }
    return { version: 1, activeId: raw && isValidId(raw.activeId) && seen.has(raw.activeId) ? raw.activeId : "", profiles };
  }
  function writeRegistry(registry) {
    const activeExists = registry.profiles.some(profile => profile.id === registry.activeId);
    if (!activeExists) registry.activeId = registry.profiles[0]?.id || DEFAULT_ID;
    return writeJson(REGISTRY_KEY, { version: 1, activeId: registry.activeId, profiles: registry.profiles });
  }
  function ensureRegistry() {
    const registry = loadRegistry();
    let changed = false;
    if (!registry.profiles.length) {
      registry.profiles.push({ id: DEFAULT_ID, name: legacyProfileName(), avatar: AVATARS[0], color: COLORS[0], createdAt: Date.now() });
      registry.activeId = DEFAULT_ID;
      changed = true;
    }
    if (!registry.profiles.some(profile => profile.id === registry.activeId)) {
      registry.activeId = registry.profiles[0].id;
      changed = true;
    }
    if (changed) writeRegistry(registry);
    return registry;
  }
  function list() { return ensureRegistry().profiles.map(profile => ({ ...profile })); }
  function activeId() { return ensureRegistry().activeId; }
  function active() {
    const registry = ensureRegistry();
    const found = registry.profiles.find(profile => profile.id === registry.activeId);
    return found ? { ...found } : null;
  }
  function prefixFor(id) { return id === DEFAULT_ID ? ROOT_PREFIX : `${PROFILE_PREFIX}${id}:`; }
  function keyFor(id, logical) {
    const clean = String(logical).replace(/^turbogames:/, "");
    return prefixFor(isValidId(id) ? id : DEFAULT_ID) + clean;
  }
  function key(logical, id) { return keyFor(id || activeId(), logical); }
  function get(id, logical, fallback) {
    try {
      const raw = storage().getItem(keyFor(id, logical));
      return raw === null || raw === undefined ? fallback : raw;
    } catch { return fallback; }
  }
  function set(id, logical, raw) {
    try { storage().setItem(keyFor(id, logical), String(raw)); return true; } catch { return false; }
  }
  function makeId() {
    let id;
    do { id = "p-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6); }
    while (ensureRegistry().profiles.some(profile => profile.id === id));
    return id;
  }
  function uniqueName(registry, wanted, fallback = "Player") {
    const base = sanitizeName(wanted, fallback);
    const taken = new Set(registry.profiles.map(profile => profile.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; n < 100; n += 1) {
      const suffix = ` (${n})`;
      const candidate = base.slice(0, NAME_MAX - suffix.length).trimEnd() + suffix;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return base.slice(0, NAME_MAX - 6) + " " + Math.random().toString(36).slice(2, 5);
  }
  function create(input = {}) {
    const registry = ensureRegistry();
    if (registry.profiles.length >= 12) return { ok: false, error: "This device has the maximum of 12 local profiles." };
    const id = makeId();
    const profile = {
      id,
      name: uniqueName(registry, input.name),
      avatar: sanitizeAvatar(input.avatar),
      color: sanitizeColor(input.color),
      createdAt: Date.now()
    };
    try {
      storage().setItem(prefixFor(id) + "plus:profile", JSON.stringify({ name: profile.name, avatar: profile.avatar, color: profile.color }));
    } catch { return { ok: false, error: "Browser storage is full. The profile was not created." }; }
    registry.profiles.push(profile);
    if (input.activate !== false) registry.activeId = id;
    if (!writeRegistry(registry)) {
      try { storage().removeItem(prefixFor(id) + "plus:profile"); } catch {}
      return { ok: false, error: "Browser storage is full. The profile was not created." };
    }
    return { ok: true, profile: { ...profile } };
  }
  function update(id, patch = {}) {
    const registry = ensureRegistry();
    const profile = registry.profiles.find(entry => entry.id === id);
    if (!profile) return { ok: false, error: "Profile not found." };
    if (patch.name !== undefined) {
      const next = sanitizeName(patch.name, "");
      if (!next) return { ok: false, error: "Enter a profile name." };
      profile.name = next;
    }
    if (patch.avatar !== undefined) {
      if (!AVATARS.includes(patch.avatar)) return { ok: false, error: "Choose a valid avatar." };
      profile.avatar = patch.avatar;
    }
    if (patch.color !== undefined) {
      if (typeof patch.color !== "string" || !/^#[0-9a-f]{6}$/i.test(patch.color)) return { ok: false, error: "Choose a valid avatar color." };
      profile.color = patch.color.toLowerCase();
    }
    if (!writeRegistry(registry)) return { ok: false, error: "Browser storage is full. The profile was not updated." };
    return { ok: true, profile: { ...profile } };
  }
  function syncActive(meta = {}) {
    const current = active();
    if (!current) return;
    const patch = {};
    if (typeof meta.name === "string" && meta.name.trim()) patch.name = meta.name;
    if (typeof meta.avatar === "string" && AVATARS.includes(meta.avatar)) patch.avatar = meta.avatar;
    if (typeof meta.color === "string" && /^#[0-9a-f]{6}$/i.test(meta.color)) patch.color = meta.color;
    if (Object.keys(patch).length) update(current.id, patch);
  }
  function switchTo(id) {
    const registry = ensureRegistry();
    if (!registry.profiles.some(profile => profile.id === id)) return { ok: false, error: "Profile not found." };
    registry.activeId = id;
    if (!writeRegistry(registry)) return { ok: false, error: "Browser storage is full. The profile was not changed." };
    return { ok: true, activeId: id };
  }
  function keysForProfile(id) {
    const store = storage();
    if (!store) return [];
    const prefix = prefixFor(id);
    const out = [];
    try {
      for (let i = 0; i < store.length; i += 1) {
        const full = store.key(i);
        if (typeof full !== "string") continue;
        if (id === DEFAULT_ID) {
          if (full.startsWith(PROFILE_PREFIX) || !full.startsWith(ROOT_PREFIX)) continue;
          const logical = full.slice(ROOT_PREFIX.length);
          if (isProfileLogicalKey(logical)) out.push({ full, logical, raw: store.getItem(full) });
        } else if (full.startsWith(prefix)) {
          const logical = full.slice(prefix.length);
          if (isProfileLogicalKey(logical)) out.push({ full, logical, raw: store.getItem(full) });
        }
      }
    } catch {}
    return out;
  }
  function remove(id) {
    const registry = ensureRegistry();
    if (!registry.profiles.some(profile => profile.id === id)) return { ok: false, error: "Profile not found." };
    if (registry.profiles.length <= 1) return { ok: false, error: "Keep at least one local profile." };
    const store = storage();
    try {
      for (const entry of keysForProfile(id)) store.removeItem(entry.full);
    } catch { return { ok: false, error: "Browser storage could not clear this profile. Nothing was removed." }; }
    registry.profiles = registry.profiles.filter(profile => profile.id !== id);
    if (registry.activeId === id) registry.activeId = registry.profiles[0].id;
    writeRegistry(registry);
    return { ok: true, activeId: registry.activeId };
  }
  function setFlash(message) {
    try { root?.sessionStorage?.setItem("turbogames:profile-flash", String(message || "").slice(0, 180)); } catch {}
  }
  function takeFlash() {
    try {
      const message = root?.sessionStorage?.getItem("turbogames:profile-flash") || "";
      root?.sessionStorage?.removeItem("turbogames:profile-flash");
      return message;
    } catch { return ""; }
  }

  /* Safe export and import. Data is stored as raw localStorage strings under
     whitelisted logical keys only. Import always creates a new local profile,
     so an imported file can never overwrite the current player. */
  function exportProfile(id) {
    const registry = ensureRegistry();
    const profile = registry.profiles.find(entry => entry.id === (id || registry.activeId));
    if (!profile) return null;
    const data = {};
    const omitted = [];
    let total = 0;
    for (const entry of keysForProfile(profile.id)) {
      if (typeof entry.raw !== "string") continue;
      if (entry.raw.length > MAX_DATA_ENTRY || total + entry.raw.length > MAX_DATA_TOTAL) {
        omitted.push(entry.logical);
        continue;
      }
      total += entry.raw.length;
      data[entry.logical] = entry.raw;
    }
    const pkg = {
      app: "TurboGames", version: 1, kind: "turbogames-profile", exportedAt: new Date().toISOString(),
      profile: { name: profile.name, avatar: profile.avatar, color: profile.color, createdAt: profile.createdAt },
      data
    };
    if (omitted.length) pkg.omitted = omitted;
    return pkg;
  }
  function exportAll() {
    return {
      app: "TurboGames", version: 1, kind: "turbogames-profiles", exportedAt: new Date().toISOString(),
      profiles: list().map(profile => exportProfile(profile.id))
    };
  }
  function sanitizeData(data, report) {
    const out = {};
    if (!data || typeof data !== "object" || Array.isArray(data)) return out;
    let total = 0;
    const entries = Object.entries(data);
    if (report && entries.length > 500) report.skipped += entries.length - 500;
    for (const [logical, raw] of entries.slice(0, 500)) {
      if (!isProfileLogicalKey(logical) || typeof raw !== "string") continue;
      if (raw.length > MAX_DATA_ENTRY || total + raw.length > MAX_DATA_TOTAL) { if (report) report.skipped += 1; continue; }
      total += raw.length;
      out[logical] = raw;
    }
    return out;
  }
  function parsePackage(pkg) {
    if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) return { ok: false, error: "That file is not a TurboGames profile export." };
    if (pkg.app !== "TurboGames" || (pkg.kind !== "turbogames-profile" && !(pkg.profile && pkg.data))) {
      return { ok: false, error: "That file is not a TurboGames profile export." };
    }
    const meta = pkg.profile && typeof pkg.profile === "object" ? pkg.profile : {};
    const report = { skipped: 0 };
    const data = sanitizeData(pkg.data, report);
    return {
      ok: true,
      profile: { name: sanitizeName(meta.name, "Imported Player"), avatar: sanitizeAvatar(meta.avatar), color: sanitizeColor(meta.color), createdAt: Number(meta.createdAt) || Date.now() },
      data, skipped: report.skipped
    };
  }
  function writeImported(parsed) {
    const registry = ensureRegistry();
    if (registry.profiles.length >= 12) return { ok: false, error: "This device has the maximum of 12 local profiles." };
    const id = makeId();
    const profile = {
      id,
      name: uniqueName(registry, parsed.profile.name, "Imported Player"),
      avatar: sanitizeAvatar(parsed.profile.avatar),
      color: sanitizeColor(parsed.profile.color),
      createdAt: Date.now()
    };
    const data = { ...parsed.data };
    data["plus:profile"] = JSON.stringify({ name: profile.name, avatar: profile.avatar, color: profile.color });
    const store = storage();
    const written = [];
    try {
      for (const [logical, raw] of Object.entries(data)) {
        const full = prefixFor(id) + logical;
        store.setItem(full, raw);
        written.push(full);
      }
    } catch {
      try { for (const full of written) store.removeItem(full); } catch {}
      return { ok: false, error: "Browser storage is full. The profile was not imported." };
    }
    registry.profiles.push(profile);
    registry.activeId = id;
    if (!writeRegistry(registry)) {
      try { for (const full of written) store.removeItem(full); } catch {}
      return { ok: false, error: "Browser storage is full. The profile was not imported." };
    }
    return { ok: true, profile: { ...profile } };
  }
  function setRecovery(previousActiveId, importedIds, kind) {
    writeJson(RECOVERY_KEY, { version: 1, at: Date.now(), previousActiveId, importedIds, kind });
  }
  function recovery() {
    const raw = readJson(RECOVERY_KEY, null);
    if (!raw || raw.version !== 1 || !Array.isArray(raw.importedIds) || !raw.importedIds.length) return null;
    const registry = ensureRegistry();
    const importedIds = raw.importedIds.filter(id => isValidId(id) && registry.profiles.some(profile => profile.id === id));
    if (!importedIds.length) return null;
    return {
      at: Number(raw.at) || 0,
      previousActiveId: isValidId(raw.previousActiveId) && registry.profiles.some(profile => profile.id === raw.previousActiveId) ? raw.previousActiveId : "",
      importedIds,
      kind: raw.kind === "archive" ? "archive" : "profile",
      names: importedIds.map(id => registry.profiles.find(profile => profile.id === id)?.name || "Profile")
    };
  }
  function importProfile(pkg) {
    const parsed = parsePackage(pkg);
    if (!parsed.ok) return parsed;
    const before = activeId();
    const result = writeImported(parsed);
    if (!result.ok) return result;
    setRecovery(before, [result.profile.id], "profile");
    return { ok: true, profile: result.profile, imported: [result.profile], activeId: result.profile.id, skipped: parsed.skipped || 0 };
  }
  function importArchive(pkg) {
    if (!pkg || typeof pkg !== "object" || pkg.kind !== "turbogames-profiles" || !Array.isArray(pkg.profiles)) {
      return { ok: false, error: "That file is not a TurboGames profile archive." };
    }
    const before = activeId();
    const imported = [];
    const errors = [];
    let skippedData = 0;
    const entries = pkg.profiles.slice(0, 12);
    if (pkg.profiles.length > entries.length) errors.push(`${pkg.profiles.length - entries.length} extra profiles were not imported (12 per archive limit).`);
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const parsed = parsePackage(entry);
      if (!parsed.ok) { errors.push(`Profile ${index + 1}: ${parsed.error}`); continue; }
      const result = writeImported(parsed);
      if (!result.ok) { errors.push(`Profile ${index + 1} (${parsed.profile.name}): ${result.error}`); break; }
      skippedData += parsed.skipped || 0;
      imported.push(result.profile);
    }
    if (!imported.length) return { ok: false, error: errors[0] || "No profiles could be imported from that file." };
    switchTo(imported[0].id);
    setRecovery(before, imported.map(profile => profile.id), "archive");
    return {
      ok: true, imported, activeId: imported[0].id, skippedProfiles: errors.length, errors,
      skipped: skippedData
    };
  }
  function undoImport() {
    const point = recovery();
    if (!point) return { ok: false, error: "There is no imported profile to undo." };
    for (const id of point.importedIds) {
      const registry = ensureRegistry();
      const store = storage();
      try { for (const entry of keysForProfile(id)) store.removeItem(entry.full); } catch {}
      registry.profiles = registry.profiles.filter(profile => profile.id !== id);
      writeRegistry(registry);
    }
    const registry = ensureRegistry();
    if (point.previousActiveId && registry.profiles.some(profile => profile.id === point.previousActiveId)) {
      registry.activeId = point.previousActiveId;
    } else if (!registry.profiles.some(profile => profile.id === registry.activeId)) {
      registry.activeId = registry.profiles[0]?.id || DEFAULT_ID;
    }
    writeRegistry(registry);
    try { storage()?.removeItem(RECOVERY_KEY); } catch {}
    return { ok: true, activeId: registry.activeId };
  }
  function clearRecovery() { try { storage()?.removeItem(RECOVERY_KEY); } catch {} }

  const started = ensureRegistry();
  let loadedActiveId = started.activeId;
  try {
    root?.addEventListener?.("storage", event => {
      if (event.key !== REGISTRY_KEY && event.key !== null) return;
      const next = ensureRegistry().activeId;
      if (next !== loadedActiveId) {
        loadedActiveId = next;
        try { root.location?.reload?.(); } catch {}
      }
    });
  } catch {}

  return Object.freeze({
    REGISTRY_KEY, RECOVERY_KEY, DEFAULT_ID, ROOT_PREFIX, PROFILE_PREFIX, NAME_MAX, AVATARS, COLORS, MAX_IMPORT_FILE_BYTES,
    key, keyFor, prefixFor, isProfileLogicalKey, activeId, active, list, create, update, syncActive, switchTo, remove,
    exportProfile, exportAll, importProfile, importArchive, undoImport, recovery, clearRecovery, setFlash, takeFlash
  });
});
