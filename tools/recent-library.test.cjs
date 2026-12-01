"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// Exercise the production Recent operations with isolated storage/lock fixtures;
// these are state regressions, not rendered-browser or game-play checks.
const source = fs.readFileSync(require.resolve("../app.js"), "utf8");
const operations = source.slice(source.indexOf("  function recentSnapshot()"), source.indexOf("  function renderRecentShelf()"));
function fixture(store, locks, options = {}) {
  const context = vm.createContext({
    recent: [...(options.initial || store.value)], pendingRecent: [],
    navigator: { locks }, category: options.category || "all", dialog: { open: false },
    rendered: 0, readFails: false, writeFails: false,
    updateLibraryCounts() {}, renderRecentShelf() {},
    render() { context.rendered++; },
    readLibrary(key, fallback) { return context.readFails ? fallback : [...store.value]; },
    persistLibrary(key, next) { if (context.writeFails) return false; store.value = [...next]; return true; }
  });
  vm.runInContext(operations, context);
  return context;
}
const remember = (context, id) => context.rememberItem({ id });
const ids = context => Array.from(context.recent);

test("Recent re-reads durable titles before saving from a stale tab", async () => {
  const store = { value: ["first"] }, tab = fixture(store);
  store.value = ["other-tab", "first"];
  await remember(tab, "new-title");
  assert.deepEqual(store.value, ["new-title", "other-tab", "first"]);
});

test("cooperating tabs merge queued Recent opens under the shared lock", async () => {
  const store = { value: [] };
  let release;
  let queue = new Promise(resolve => { release = resolve; });
  const names = [], locks = { request(name, callback) { names.push(name); const task = queue.then(callback); queue = task.catch(() => {}); return task; } };
  const first = fixture(store, locks), second = fixture(store, locks);
  const one = remember(first, "first"), two = remember(second, "second");
  store.value = ["existing"];
  release(); await Promise.all([one, two]);
  assert.deepEqual(store.value, ["second", "first", "existing"]);
  assert.deepEqual(names, ["turbogames:recent", "turbogames:recent"]);
});

test("failed Recent writes stay in this tab and merge into the next durable save", async () => {
  const store = { value: ["existing"] }, tab = fixture(store);
  tab.writeFails = true;
  await remember(tab, "offline-title");
  assert.deepEqual(store.value, ["existing"]);
  store.value = ["other-tab", "existing"];
  assert.deepEqual(Array.from(tab.recentSnapshot()), ["offline-title", "other-tab", "existing"]);
  tab.readFails = true;
  assert.deepEqual(Array.from(tab.recentSnapshot()), ["offline-title", "existing"]);
  tab.readFails = false; tab.writeFails = false;
  await remember(tab, "next-title");
  assert.deepEqual(store.value, ["next-title", "offline-title", "other-tab", "existing"]);
  assert.deepEqual(Array.from(tab.pendingRecent), []);
});

test("denied Web Locks fall back to merging and refresh an already closed Recent view", async () => {
  const store = { value: ["existing"] }, tab = fixture(store, { request: async () => { throw new Error("Denied"); } }, { category: "recent" });
  await remember(tab, "new-title");
  assert.deepEqual(ids(tab), ["new-title", "existing"]);
  assert.equal(tab.rendered, 1);
});

test("Recent remains unique, most-recent-first, and limited to 24 titles", async () => {
  const store = { value: Array.from({ length: 24 }, (_, i) => `title-${i}`) }, tab = fixture(store);
  await remember(tab, "title-8"); await remember(tab, "new-title");
  assert.equal(store.value.length, 24); assert.equal(new Set(store.value).size, 24);
  assert.deepEqual(store.value.slice(0, 3), ["new-title", "title-8", "title-0"]);
  assert.equal(store.value.includes("title-23"), false);
});
