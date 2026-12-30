const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const idbSource = read("vendor/indexeddb/indexeddb.js");
const helper = read("vendor/games/godot-saves.js");
const root = "/userfs/godot/app_userdata/Tower Wizard/";
const key = "__turbo_userfs_v1";

async function launch(data, title = "tower-wizard", database = "/userfs") {
  const events = [];
  const context = vm.createContext({
    setTimeout, clearTimeout, setImmediate, queueMicrotask, structuredClone, Date, Uint8Array, Int8Array,
    Event, DOMException, btoa, atob, console,
    document: { currentScript: { dataset: { userfs: title } } },
    localStorage: {
      getItem: name => data.get(name) ?? null,
      setItem: (name, value) => data.set(name, value),
      removeItem: name => data.delete(name)
    },
    dispatchEvent: e => events.push(e.type)
  });
  vm.runInContext("window = self = globalThis;", context);
  vm.runInContext(idbSource, context);
  context.indexedDB = context.TurboIDB.indexedDB;
  vm.runInContext(helper, context);
  const db = await new Promise((resolve, reject) => {
    const req = context.indexedDB.open(database, 21);
    req.onupgradeneeded = () => req.result.createObjectStore("FILE_DATA").createIndex("timestamp", "timestamp");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return { db, events };
}
const record = bytes => ({ timestamp: new Date(1760002000000), mode:33206, contents:new Uint8Array(bytes) });
async function write(db, update) {
  const tx = db.transaction("FILE_DATA", "readwrite");
  const done = new Promise(resolve => { tx.oncomplete = tx.onabort = resolve; });
  update(tx.objectStore("FILE_DATA"));
  await done;
  // Wait behind the snapshot read scheduled on commit.
  await new Promise(resolve => { db.transaction("FILE_DATA", "readwrite").oncomplete = resolve; });
}
function get(db, name, directory = root) {
  return new Promise((resolve, reject) => {
    const req = db.transaction("FILE_DATA").objectStore("FILE_DATA").get(directory + name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

test("A new game frame restores settings and progress without logs and shaders", async () => {
  const data = new Map();
  const first = await launch(data);
  const bytes = Array.from({length:18000}, (_,i) => i % 256);
  await write(first.db, store => {
    store.put(record(bytes), root + "game.res");
    store.put(record([4,5]), root + "device_settings.res");
    store.put(record([9,9]), root + "logs/godot.log");
    store.put(record([2,2]), root + "shader_cache/shader");
  });
  assert.deepEqual(first.events, []);
  assert.deepEqual(Object.keys(JSON.parse(data.get(key))), ["game.res","device_settings.res"]);
  const next = await launch(data);
  assert.deepEqual([...(await get(next.db, "game.res")).contents], bytes);
  assert.deepEqual([...(await get(next.db, "device_settings.res")).contents], [4,5]);
  assert.equal((await get(next.db, "game.res")).timestamp.getTime(), 1760002000000);
  assert.equal(await get(next.db, "logs/godot.log"), undefined);
  const other = await launch(data, "Unlisted");
  assert.equal(await get(other.db, "game.res"), undefined);
});

test("Block Blast restores its Unity preferences and never mirrors unrelated files", async () => {
  const data = new Map();
  const directory = "/idbfs/42fb6da8932a376855d42a0296b2b158";
  const file = directory + "/PlayerPrefs";
  const start = () => launch(data, "unity-block-blast", "/idbfs");
  const first = await start();
  await write(first.db, store => {
    store.put(record([1, 2, 3]), file);
    store.put(record([6]), directory + "/cache");
    store.put(record([7]), "/idbfs/other/PlayerPrefs");
  });
  assert.deepEqual(Object.keys(JSON.parse(data.get(key))), ["PlayerPrefs"]);
  const next = await start();
  assert.equal((await get(next.db, directory, "")).mode, 16877);
  assert.deepEqual([...(await get(next.db, file, "")).contents], [1, 2, 3]);
  assert.equal(await get(next.db, directory + "/cache", ""), undefined);
  const wrong = await launch(data, "unity-block-blast", "/userfs");
  assert.equal(await get(wrong.db, file, ""), undefined);
});

test("Level Up restores all three Unity slots, removes a deleted one and leaves unrelated files out", async () => {
  const data = new Map();
  const dir = "/idbfs/42fb6da8932a376855d42a0296b2b158";
  const file = n => dir + "/Saves/save_slot_" + n + ".lummm";
  const start = () => launch(data, "unity-lummm", "/idbfs");
  const first = await start();
  await write(first.db, store => {
    store.put(record([99]), dir + "/PlayerPrefs");
    for (const n of [0, 1, 2, 3]) store.put(record([17, n]), file(n));
  });
  const next = await start();
  assert.equal((await get(next.db, dir + "/Saves", "")).mode, 16877);
  assert.deepEqual([...(await get(next.db, dir + "/PlayerPrefs", "")).contents], [99]);
  for (const n of [0, 1, 2]) assert.deepEqual([...(await get(next.db, file(n), "")).contents], [17, n]);
  assert.equal(await get(next.db, file(3), ""), undefined);
  await write(next.db, store => store.delete(file(1)));
  const last = await start();
  assert.equal(await get(last.db, file(1), ""), undefined);
  assert.deepEqual([...(await get(last.db, file(2), "")).contents], [17, 2]);
});

test("GameMaker restores the selected save and backup under its original game directory", async () => {
  const data = new Map();
  const prefix = "/_savedata/kirby ~ soft & wet/";
  const start = () => launch(data, "gamemaker-soft-wet", "/_savedata");
  const first = await start();
  await write(first.db, store => {
    store.put(record([4, 28]), prefix + "data1.ini");
    store.put(record([2]), prefix + "data1.ini_bak");
    store.put(record([0]), "/_savedata/other/data1.ini");
    store.put(record([9]), prefix + "audio-cache.bin");
  });
  assert.deepEqual(Object.keys(JSON.parse(data.get(key))), ["data1.ini", "data1.ini_bak"]);
  const next = await start();
  assert.equal((await get(next.db, prefix.slice(0, -1), "")).mode, 16893);
  assert.deepEqual([...(await get(next.db, "data1.ini", prefix)).contents], [4, 28]);
  assert.deepEqual([...(await get(next.db, "data1.ini_bak", prefix)).contents], [2]);
  assert.equal(await get(next.db, "audio-cache.bin", prefix), undefined);
  assert.equal(await get(next.db, "data1.ini", "/_savedata/other/"), undefined);
});

test("Number Factory saves root files without carrying over runner files or deleted progress", async () => {
  const data = new Map();
  const start = () => launch(data, "gamemaker-number-factory", "/_savedata");
  const first = await start();
  await write(first.db, store => {
    store.put(record([4]), "/_savedata/audio.save");
    store.put(record([8]), "/_savedata/score.save");
    store.put(record([9]), "/_savedata/gamecontrollerdb.txt");
  });
  const second = await start();
  assert.equal((await get(second.db, "score.save", "/_savedata/")).contents[0], 8);
  assert.equal(await get(second.db, "gamecontrollerdb.txt", "/_savedata/"), undefined);
  await write(second.db, store => store.delete("/_savedata/score.save"));
  const last = await start();
  assert.equal(await get(last.db, "score.save", "/_savedata/"), undefined);
  assert.equal((await get(last.db, "audio.save", "/_savedata/")).contents[0], 4);
});

test("Aborted writes leave the old snapshot intact and committed deletes stay deleted", async () => {
  const data = new Map();
  const { db } = await launch(data);
  await write(db, store => store.put(record([7]), root + "game.res"));
  const existing = data.get(key);
  assert.ok(existing);
  await write(db, store => {
    store.put(record([8]), root + "game.res");
    store.transaction.abort();
  });
  assert.equal(data.get(key), existing);
  await write(db, store => store.delete(root + "game.res"));
  assert.equal(data.has(key), false);
});

test("Unreadable or oversized snapshots keep the prior data and signal temporary mode", async () => {
  for (const missing of [true, false]) {
    const data = new Map();
    if (missing) data.set(key, "unreadable");
    const {db, events} = await launch(data);
    await write(db, store => store.put(record([3]), root + "game.res"));
    const existing = data.get(key);
    if (missing) assert.equal(existing, "unreadable");
    else assert.ok(existing);
    await write(db, store => store.put(record(300000), root + "game.res"));
    assert.equal(data.get(key), existing);
    assert.deepEqual(events, ["turbogames:temporary-saves"]);
  }
});

test("The three maze slots share a directory and deleting one keeps the others", async () => {
  const data = new Map();
  const {db} = await launch(data, "small-mazes");
  const folder = "/userfs/Saves/";
  await write(db, store => {
    for (const n of [1,2,3,4]) store.put(record([n]), folder + "savegame" + n + ".save");
    store.put(record([7]), "/userfs/options.save");
    store.put(record([8]), folder + "gameflags.save");
  });
  await write(db, store => store.delete(folder + "savegame2.save"));
  const next = await launch(data, "small-mazes");
  assert.equal((await get(next.db, "Saves", "/userfs/")).mode, 16893);
  assert.equal((await get(next.db, "savegame1.save", folder)).contents[0], 1);
  assert.equal((await get(next.db, "savegame3.save", folder)).contents[0], 3);
  assert.equal(await get(next.db, "savegame2.save", folder), undefined);
  assert.equal(await get(next.db, "savegame4.save", folder), undefined);
  assert.equal((await get(next.db, "options.save", "/userfs/")).contents[0], 7);
  assert.equal((await get(next.db, "gameflags.save", folder)).contents[0], 8);
  assert.deepEqual(next.events, []);
});

test("Older exports restore signed bytes in the root folder without copying unrelated files", async () => {
  const data = new Map();
  const first = await launch(data, "liquid-soccer");
  const sample = Int8Array.of(1, -128, 0, 127, -1, 2).subarray(1, 5);
  await write(first.db, store => {
    store.put({ ...record([]), contents: sample }, "/userfs/slssettings.cfg");
    store.put(record([8]), "/userfs/temporary.cfg");
    store.put(record([9]), root + "game.res");
  });
  assert.deepEqual(Object.keys(JSON.parse(data.get(key))), ["slssettings.cfg"]);
  const next = await launch(data, "liquid-soccer");
  assert.deepEqual((await get(next.db, "slssettings.cfg", "/userfs/")).contents, sample);
  assert.equal(await get(next.db, "godot", "/userfs/"), undefined);
  assert.equal(await get(next.db, "game.res"), undefined);
  assert.deepEqual(next.events, []);
});
