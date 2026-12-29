const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "profile-core.js"), "utf8");

test("a denied localStorage getter keeps the default profile usable", () => {
  const context = { get localStorage() { throw new DOMException("Blocked", "SecurityError"); } };
  vm.runInNewContext(source, context);
  const profiles = context.TurboProfiles;
  assert.equal(profiles.activeId(), profiles.DEFAULT_ID);
  assert.equal(profiles.key("favorites"), "turbogames:favorites");
  assert.equal(profiles.create({ name: "Two" }).ok, false);
  assert.equal(profiles.list().length, 1);
});

class FakeStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
    this.failWrites = false;
  }
  get length() { return this.map.size; }
  key(index) { return [...this.map.keys()][index] ?? null; }
  getItem(key) { return this.map.has(String(key)) ? this.map.get(String(key)) : null; }
  setItem(key, value) {
    if (this.failWrites) throw new Error("quota");
    this.map.set(String(key), String(value));
  }
  removeItem(key) { this.map.delete(String(key)); }
  clear() { this.map.clear(); }
}

function boot(initial = {}) {
  const localStorage = new FakeStorage(initial);
  const sessionStorage = new FakeStorage();
  const listeners = {};
  let reloads = 0;
  const context = {
    localStorage, sessionStorage,
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    location: { reload() { reloads += 1; } },
    console, URL, Date, Math, JSON, Number, String, Object, Array, Set
  };
  vm.runInNewContext(source, context, { filename: "profile-core.js" });
  return {
    TP: context.TurboProfiles,
    localStorage,
    sessionStorage,
    fireStorage(key) { for (const fn of listeners.storage || []) fn({ key }); },
    reloads: () => reloads
  };
}

test("default profile keeps legacy keys and registry starts with one local profile", () => {
  const { TP, localStorage } = boot({ "turbogames:favorites": '["glow-circuit"]', "turbogames:plus:profile": '{"name":"Legacy Player"}' });
  assert.equal(TP.activeId(), "default");
  assert.equal(TP.key("favorites"), "turbogames:favorites");
  assert.equal(TP.keyFor("default", "save:glow-circuit"), "turbogames:save:glow-circuit");
  assert.equal(TP.list().length, 1);
  assert.equal(TP.list()[0].name, "Legacy Player");
  const registry = JSON.parse(localStorage.getItem("turbogames:profiles"));
  assert.equal(registry.version, 1);
  assert.equal(registry.activeId, "default");
});

test("create, rename and switch keep separate key prefixes", () => {
  const { TP, localStorage } = boot({ "turbogames:favorites": '["glow-circuit"]' });
  const created = TP.create({ name: "  Alice   Two  ", avatar: "🦊", color: "#8EE7FF" });
  assert.equal(created.ok, true);
  assert.match(created.profile.id, /^p-[a-z0-9-]+$/);
  assert.equal(created.profile.name, "Alice Two");
  assert.equal(created.profile.avatar, "🦊");
  assert.equal(created.profile.color, "#8ee7ff");
  assert.equal(TP.activeId(), created.profile.id);
  assert.equal(TP.key("favorites"), `turbogames:p:${created.profile.id}:favorites`);
  assert.equal(TP.keyFor("default", "favorites"), "turbogames:favorites");
  assert.equal(localStorage.getItem("turbogames:favorites"), '["glow-circuit"]');
  const own = JSON.parse(localStorage.getItem(`turbogames:p:${created.profile.id}:plus:profile`));
  assert.deepEqual(own, { name: "Alice Two", avatar: "🦊", color: "#8ee7ff" });
  assert.equal(TP.update(created.profile.id, { name: "", avatar: "bad", color: "red" }).ok, false);
  assert.equal(TP.update(created.profile.id, { name: "Rival", avatar: "🐙", color: "#ff8fb3" }).ok, true);
  assert.equal(TP.active().name, "Rival");
  TP.syncActive({ name: "Rival", avatar: "🐙", color: "not-a-color" });
  assert.equal(TP.active().color, "#ff8fb3");
  assert.equal(TP.switchTo("default").ok, true);
  assert.equal(TP.activeId(), "default");
  assert.equal(TP.switchTo("missing").ok, false);
  assert.equal(TP.list().find(profile => profile.id === created.profile.id).name, "Rival");
});

test("profile names are unique, sanitized and capped at twelve profiles", () => {
  const { TP } = boot();
  const first = TP.create({ name: "Player One" });
  assert.equal(first.profile.name, "Player One (2)");
  const second = TP.create({ name: "Player One" });
  assert.equal(second.profile.name, "Player One (3)");
  const long = TP.create({ name: "x".repeat(80) });
  assert.equal(long.profile.name.length, TP.NAME_MAX);
  assert.equal(TP.create({ name: "   " }).profile.name, "Player");
  while (TP.list().length < 12) TP.create({ name: "Extra" });
  const full = TP.create({ name: "Too Many" });
  assert.equal(full.ok, false);
  assert.match(full.error, /maximum of 12/);
  assert.equal(TP.list().length, 12);
});

test("profile export includes only whitelisted profile data and excludes device settings", () => {
  const { TP, localStorage } = boot();
  localStorage.setItem("turbogames:theme", '{"theme":"ocean"}');
  localStorage.setItem("turbogames:offline:queue", "[1]");
  localStorage.setItem("turbogames:favorites", '["glow-circuit"]');
  localStorage.setItem("turbogames:save:glow-circuit", '{"level":2}');
  localStorage.setItem("turbogames:plus:stats", '{"games":{}}');
  localStorage.setItem("turbogames:plus:passport", '{"banked":10}');
  localStorage.setItem("turbogames:plus:profile", '{"name":"Player One"}');
  localStorage.setItem("turbogames:plus:challengeLinks", '[{"id":"l1"}]');
  localStorage.setItem("turbogames:turbo-original-best:foo", "1200");
  localStorage.setItem("turbogames:unrelated", "secret");
  const exported = TP.exportProfile();
  assert.equal(exported.app, "TurboGames");
  assert.equal(exported.kind, "turbogames-profile");
  assert.equal(exported.profile.name, "Player One");
  assert.deepEqual(Object.keys(exported.data).sort(), [
    "favorites", "plus:challengeLinks", "plus:passport", "plus:profile", "plus:stats",
    "save:glow-circuit", "turbo-original-best:foo"
  ]);
  assert.equal(exported.data["save:glow-circuit"], '{"level":2}');
  assert.equal(exported.data.theme, undefined);
  assert.equal(exported.data["offline:queue"], undefined);
  assert.equal(exported.data.unrelated, undefined);
});

test("import always creates a separate profile and skips unsafe keys", () => {
  const { TP, localStorage } = boot({ "turbogames:favorites": '["glow-circuit"]' });
  const pkg = {
    app: "TurboGames", version: 1, kind: "turbogames-profile",
    profile: { name: "Player One", avatar: "🚀", color: "#6ee7f2" },
    data: {
      favorites: '["pulsar-hockey"]',
      "save:glow-circuit": '{"level":9}',
      "plus:profile": '{"name":"Should not win"}',
      theme: '{"theme":"crimson"}',
      unrelated: "x",
      "__proto__": '{"polluted":true}',
      "save:bad-number": 5
    }
  };
  const beforeKeys = [...localStorage.map.keys()].sort();
  const imported = TP.importProfile(pkg);
  assert.equal(imported.ok, true);
  assert.equal(imported.profile.name, "Player One (2)");
  assert.notEqual(imported.profile.id, "default");
  assert.equal(TP.activeId(), imported.profile.id);
  assert.equal(localStorage.getItem(`turbogames:p:${imported.profile.id}:favorites`), '["pulsar-hockey"]');
  assert.equal(localStorage.getItem(`turbogames:p:${imported.profile.id}:save:glow-circuit`), '{"level":9}');
  assert.equal(localStorage.getItem(`turbogames:p:${imported.profile.id}:theme`), null);
  assert.equal(localStorage.getItem(`turbogames:p:${imported.profile.id}:unrelated`), null);
  const ownProfile = JSON.parse(localStorage.getItem(`turbogames:p:${imported.profile.id}:plus:profile`));
  assert.equal(ownProfile.name, "Player One (2)");
  // The current legacy profile data stays untouched.
  assert.equal(localStorage.getItem("turbogames:favorites"), '["glow-circuit"]');
  assert.ok(beforeKeys.includes("turbogames:favorites"));
  assert.equal(TP.exportProfile("default").data.favorites, '["glow-circuit"]');
});

test("malformed and foreign imports are rejected without changing state", () => {
  const { TP } = boot();
  for (const bad of [null, "text", [], {}, { app: "Other", kind: "turbogames-profile" }, { app: "TurboGames", kind: "nope" }]) {
    const result = TP.importProfile(bad);
    assert.equal(result.ok, false);
    assert.ok(result.error);
  }
  assert.equal(TP.list().length, 1);
  assert.equal(TP.activeId(), "default");
  assert.equal(TP.recovery(), null);
});

test("undo removes an imported profile and restores the previous active profile", () => {
  const { TP, localStorage } = boot({ "turbogames:favorites": '["glow-circuit"]' });
  const pkg = TP.exportProfile("default");
  const imported = TP.importProfile(pkg);
  assert.equal(imported.ok, true);
  assert.equal(TP.activeId(), imported.profile.id);
  const recovery = TP.recovery();
  assert.equal(recovery.kind, "profile");
  assert.equal(recovery.previousActiveId, "default");
  assert.deepEqual(recovery.importedIds, [imported.profile.id]);
  const undone = TP.undoImport();
  assert.equal(undone.ok, true);
  assert.equal(TP.activeId(), "default");
  assert.equal(TP.list().length, 1);
  assert.equal(TP.recovery(), null);
  assert.equal(localStorage.getItem(`turbogames:p:${imported.profile.id}:favorites`), null);
  assert.equal(localStorage.getItem("turbogames:favorites"), '["glow-circuit"]');
  assert.equal(TP.undoImport().ok, false);
});

test("profile export keeps large saves and reports data that exceeds import limits", () => {
  const { TP, localStorage } = boot();
  const largeSave = JSON.stringify({ blob: "x".repeat(2500000) });
  localStorage.setItem("turbogames:save:big-game", largeSave);
  const exported = TP.exportProfile();
  assert.equal(exported.data["save:big-game"], largeSave, "a valid 2.5 MB save stays in the export");
  assert.equal(exported.omitted, undefined);
  const imported = TP.importProfile(JSON.parse(JSON.stringify(exported)));
  assert.equal(imported.ok, true);
  assert.equal(imported.skipped, 0);
  assert.equal(localStorage.getItem(`turbogames:p:${imported.profile.id}:save:big-game`), largeSave);

  const huge = "y".repeat(9 * 1024 * 1024 + 1);
  const oversizedPkg = {
    app: "TurboGames", kind: "turbogames-profile",
    profile: { name: "Oversized" },
    data: { "save:huge": huge, favorites: '["glow-circuit"]' }
  };
  const before = TP.list().length;
  const partial = TP.importProfile(oversizedPkg);
  assert.equal(partial.ok, true);
  assert.equal(partial.skipped, 1, "an oversized data item is reported instead of silently reported as complete");
  assert.equal(TP.list().length, before + 1);
});

test("archive import reports profiles it cannot import instead of claiming full success", () => {
  const { TP } = boot();
  const archive = {
    app: "TurboGames", kind: "turbogames-profiles",
    profiles: [
      { app: "TurboGames", kind: "turbogames-profile", profile: { name: "Valid One" }, data: { favorites: '["glow-circuit"]' } },
      { bad: true }
    ]
  };
  const imported = TP.importArchive(archive);
  assert.equal(imported.ok, true);
  assert.equal(imported.imported.length, 1);
  assert.equal(imported.skippedProfiles, 1);
  assert.match(imported.errors[0], /Profile 2/);
});

test("archive import adds every valid profile with unique names and undo removes them all", () => {
  const { TP } = boot();
  const a = TP.create({ name: "Nova" });
  assert.equal(a.ok, true);
  TP.switchTo("default");
  TP.create({ name: "Echo" });
  const archive = TP.exportAll();
  assert.equal(archive.profiles.length, 3);
  TP.remove(a.profile.id);
  const currentIds = new Set(TP.list().map(profile => profile.id));
  const imported = TP.importArchive(archive);
  assert.equal(imported.ok, true);
  assert.equal(imported.imported.length, 3);
  assert.ok(imported.imported.every(profile => !currentIds.has(profile.id)));
  const names = imported.imported.map(profile => profile.name);
  assert.equal(new Set(names.map(name => name.toLowerCase())).size, 3);
  assert.match(names.join(" "), /Nova/);
  const beforeUndo = TP.recovery();
  assert.equal(beforeUndo.kind, "archive");
  assert.equal(TP.undoImport().ok, true);
  assert.equal(TP.list().length, 2);
  assert.equal(TP.list().find(profile => profile.name === "Echo").name, "Echo");
  assert.equal(TP.activeId(), TP.list().find(profile => profile.name === "Echo").id);
  assert.equal(TP.recovery(), null);
  assert.equal(TP.importArchive({ kind: "turbogames-profiles", profiles: [{ bad: true }] }).ok, false);
  assert.equal(TP.importArchive({ kind: "nope", profiles: [] }).ok, false);
});

test("remove deletes only that profile's whitelisted keys and keeps device settings", () => {
  const { TP, localStorage } = boot();
  localStorage.setItem("turbogames:theme", '{"theme":"ocean"}');
  localStorage.setItem("turbogames:offline:queue", "[1]");
  localStorage.setItem("turbogames:favorites", '["glow-circuit"]');
  localStorage.setItem("turbogames:save:glow-circuit", '{"level":1}');
  localStorage.setItem("turbogames:plus:recovery", "{}");
  const alice = TP.create({ name: "Alice" }).profile;
  localStorage.setItem(`turbogames:p:${alice.id}:favorites`, '["sky-courier"]');
  localStorage.setItem(`turbogames:p:${alice.id}:save:sky-courier`, '{"level":4}');
  localStorage.setItem(`turbogames:p:${alice.id}:unrelated`, "keep");
  assert.equal(TP.remove(alice.id).ok, true);
  assert.equal(TP.list().length, 1);
  assert.equal(TP.activeId(), "default");
  assert.equal(localStorage.getItem(`turbogames:p:${alice.id}:favorites`), null);
  assert.equal(localStorage.getItem(`turbogames:p:${alice.id}:save:sky-courier`), null);
  assert.equal(localStorage.getItem(`turbogames:p:${alice.id}:unrelated`), "keep");
  assert.equal(localStorage.getItem("turbogames:favorites"), '["glow-circuit"]');
  assert.equal(localStorage.getItem("turbogames:theme"), '{"theme":"ocean"}');
  // Deleting the legacy profile removes its data keys but keeps other profiles and device settings.
  const bob = TP.create({ name: "Bob" }).profile;
  TP.switchTo("default");
  localStorage.setItem(`turbogames:p:${bob.id}:favorites`, '["realmz-io"]');
  const removedDefault = TP.remove("default");
  assert.equal(removedDefault.ok, true);
  assert.equal(removedDefault.activeId, bob.id);
  assert.equal(localStorage.getItem("turbogames:favorites"), null);
  assert.equal(localStorage.getItem("turbogames:save:glow-circuit"), null);
  assert.equal(localStorage.getItem("turbogames:plus:recovery"), null);
  assert.equal(localStorage.getItem("turbogames:theme"), '{"theme":"ocean"}');
  assert.equal(localStorage.getItem("turbogames:offline:queue"), "[1]");
  assert.equal(localStorage.getItem(`turbogames:p:${bob.id}:favorites`), '["realmz-io"]');
  const last = TP.remove(bob.id);
  assert.equal(last.ok, false);
  assert.equal(TP.list().length, 1);
});

test("failed storage writes leave no partial profile or import", () => {
  const { TP, localStorage } = boot({ "turbogames:favorites": '["glow-circuit"]' });
  localStorage.failWrites = true;
  const created = TP.create({ name: "No Room" });
  assert.equal(created.ok, false);
  assert.match(created.error, /storage is full/i);
  assert.equal(TP.list().length, 1);
  assert.equal([...localStorage.map.keys()].filter(key => key.includes(":p:")).length, 0);
  localStorage.failWrites = false;
  const pkg = TP.exportProfile();
  const before = localStorage.map.size;
  localStorage.failWrites = true;
  const imported = TP.importProfile(pkg);
  assert.equal(imported.ok, false);
  assert.equal(localStorage.map.size, before);
  assert.equal(TP.list().length, 1);
});

test("flash messages and cross-tab profile switches use session data and reload", () => {
  const { TP, localStorage, fireStorage, reloads } = boot();
  TP.setFlash("Switched profile");
  assert.equal(TP.takeFlash(), "Switched profile");
  assert.equal(TP.takeFlash(), "");
  TP.create({ name: "Alice" });
  // Another tab switched the active profile to Alice.
  fireStorage("turbogames:profiles");
  assert.equal(reloads(), 1);
  fireStorage("turbogames:favorites");
  assert.equal(reloads(), 1);
  // Another tab switched back to the default profile.
  TP.switchTo("default");
  fireStorage("turbogames:profiles");
  assert.equal(reloads(), 2);
  assert.equal(localStorage.getItem("turbogames:profiles:recovery"), null);
});
