const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { once } = require("node:events");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const database = read("vendor/indexeddb/indexeddb.js");
const client = read("vendor/games/world-files.js");
const prefix = "_net_lax1dude_eaglercraft_v1_8_internal_PlatformFilesystem_1_8_8_";
const modpack = "_net_lax1dude_eaglercraft_internal_PlatformFilesystem_modpack_1_6_4_magic_";
const file = "worlds/Test/level.dat";

function sandbox() {
  const env = vm.createContext({
    structuredClone, ArrayBuffer, Uint8Array, Date, Error, DOMException, MessageChannel, Event, MessageEvent, URL, Blob,
    setTimeout, clearTimeout, queueMicrotask, setImmediate, console,
    devicePixelRatio: 1, innerWidth: 862, innerHeight: 494
  });
  env.window = env;
  vm.runInContext(database, env);
  return env;
}

async function launch(t, factory, scope = "profile:game", worldFiles = "reflex") {
  const { connectWorldStore } = await import("../vendor/games/world-store.mjs");
  const env = sandbox();
  if (worldFiles === "magic") env.Worker = class {
    constructor(url) { this.script = url; }
    postMessage(data, ports) { this.worker.dispatchEvent(new MessageEvent("message", { data, ports })); }
    terminate() { this.stopped = true; }
    worker = makeWorker(t);
  };
  const controller = new AbortController();
  const events = [];
  let port;
  env.parent = {
    postMessage(message, target, ports) {
      assert.equal(message.nonce, "launch");
      assert.equal(target, "https://site.test");
      port = ports[0];
      connectWorldStore(scope, port, controller.signal, factory);
    }
  };
  vm.runInContext(client, env);
  const session = env.TurboWorldFiles.start({ nonce: "launch", parentOrigin: "https://site.test", worldFiles }, () => events.push("temporary"));
  t.after(() => controller.abort());
  await session.ready;
  async function open(drive = "worlds") {
    const name = worldFiles === "modern" ? prefix.replace("1_8_8_", "1_12_2_")
      : (worldFiles === "magic" ? modpack : prefix) + drive;
    const req = env.TurboIDB.indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("filesystem", { keyPath: ["path"] });
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return { events, open, port, env, session, close: () => controller.abort() };
}

async function storeFile(db, callback) {
  const tx = db.transaction("filesystem", "readwrite");
  const done = new Promise(resolve => { tx.oncomplete = tx.onabort = resolve; });
  callback(tx.objectStore("filesystem"));
  await done;
}

function readFile(db, key = file) {
  return new Promise((resolve, reject) => {
    const request = db.transaction("filesystem").objectStore("filesystem").get([key]);
    request.onsuccess = () => resolve(request.result ? Array.from(new Uint8Array(request.result.data)) : undefined);
    request.onerror = () => reject(request.error);
  });
}

function change(bytes) {
  return { op: "put", drive: "worlds", path: file, data: new Uint8Array(bytes).buffer };
}

test("a new sandbox restores committed world files and excludes other profiles and aborted writes", { timeout: 6000 }, async t => {
  const factory = sandbox().TurboIDB.indexedDB;
  const first = await launch(t, factory);
  assert.ok(first.session.handles(prefix + "worlds"));
  assert.ok(!first.session.handles(prefix + "worlds-other"));
  const db = await first.open();
  const sent = once(first.port, "message");
  const data = new Uint8Array([3, 6, 10]);
  await storeFile(db, store => {
    store.put({ path: file, data: data.buffer });
    data.fill(0);
  });
  const [message] = await sent;
  assert.equal(message.changes.length, 1);
  await storeFile(db, store => { store.put({ path: file, data: data.buffer }); store.transaction.abort(); });
  first.close();
  const second = await launch(t, factory);
  assert.deepEqual(await readFile(await second.open()), [3, 6, 10]);
  const other = await launch(t, factory, "another:game");
  assert.equal(await readFile(await other.open()), undefined);
  assert.deepEqual(first.events, []);
  assert.deepEqual(second.events, []);
});

test("Modern Client 1.12.2 keeps its world index and level files across restarts", async t => {
  const factory = sandbox().TurboIDB.indexedDB;
  const start = () => launch(t, factory, "profile:modern", "modern");
  const first = await start();
  assert.equal(first.session.handles(prefix + "worlds"), false);
  const db = await first.open();
  assert.equal(first.session.handles(db.name), true);
  const sent = once(first.port, "message");
  await storeFile(db, store => {
    store.put({ ...change([1]), path: "worlds_list.txt" });
    store.put({ ...change([2]), path: "eaglercraft/" + file });
  });
  await sent;
  first.close();
  const next = await (await start()).open();
  assert.deepEqual(await readFile(next, "worlds_list.txt"), [1]);
  assert.deepEqual(await readFile(next, "eaglercraft/" + file), [2]);
});

test("a delete stays deleted and a clear is limited to one drive", { timeout: 6000 }, async t => {
  const factory = sandbox().TurboIDB.indexedDB;
  const first = await launch(t, factory);
  const world = await first.open();
  const packs = await first.open("resourcePacks");
  for (const [db, action] of [
    [world, s => { s.add(change([1])); s.put({ ...change([2]), path: "other" }); }],
    [packs, s => s.put(change([8]))],
    [world, s => s.delete([file])],
    [packs, s => s.clear()]
  ]) {
    const write = once(first.port, "message");
    await storeFile(db, action);
    await write;
  }
  first.close();
  const next = await launch(t, factory);
  assert.equal(await readFile(await next.open()), undefined);
  assert.deepEqual(await readFile(await next.open(), "other"), [2]);
  assert.equal(await readFile(await next.open("resourcePacks")), undefined);
});

test("a stale tab cannot overwrite a newer save, and foreign drives cannot request records", { timeout: 6000 }, async t => {
  const { connectWorldStore } = await import("../vendor/games/world-store.mjs");
  const factory = sandbox().TurboIDB.indexedDB;
  async function tab() {
    const controller = new AbortController();
    const { port1, port2 } = new MessageChannel();
    t.after(() => { controller.abort(); port1.close(); });
    const ready = once(port1, "message");
    await connectWorldStore("shared", port2, controller.signal, factory);
    const [snapshot] = await ready;
    return {
      snapshot,
      async update(changes) {
        const written = once(port1, "message");
        port1.postMessage({ type: "write", changes });
        return (await written)[0].type;
      }
    };
  }
  const a = await tab(), b = await tab();
  assert.equal(await a.update([change([7])]), "committed");
  assert.equal(await b.update([change([2])]), "temporary");
  assert.equal(await a.update([change([8]), { ...change([9]), drive: "other" }]), "temporary");
  const last = await tab();
  assert.deepEqual(last.snapshot.files.map(r => [...new Uint8Array(r.data)]), [[7]]);
});

test("a denied parent database leaves the frame playable with an explicit temporary-save warning", { timeout: 5000 }, async t => {
  const bad = { open() { throw new DOMException("Unavailable", "SecurityError"); } };
  const frame = await launch(t, bad);
  assert.deepEqual(frame.events, ["temporary"]);
  assert.equal(frame.session.handles(prefix + "worlds"), false);
  const db = await frame.open();
  await storeFile(db, s => s.put(change([4])));
  assert.deepEqual(await readFile(db), [4]);
});

test("the framed Reflex GUI keeps both onboarding buttons in view", async t => {
  const { env } = await launch(t, sandbox().TurboIDB.indexedDB);
  for (const [width, height] of [[862,494], [700,480], [1240,680], [1073,700], [372,662], [808,303]]) {
    env.innerWidth = width;
    env.innerHeight = height;
    const w = width * env.devicePixelRatio, h = height * env.devicePixelRatio;
    const factor = Math.max(1, Math.min(Math.floor(w / 320), Math.floor(h / 240)));
    assert.ok(w / factor >= 439 && h / factor >= 343, width + " × " + height);
  }
});

// Each worker gets a fresh database factory. Only its MessagePort and
// bootstrap events are shared with the frame, as in the real sandbox.
function makeWorker(t) {
  const env = sandbox();
  delete env.window;
  const target = new EventTarget();
  env.self = env;
  for (const key of ["addEventListener", "removeEventListener", "dispatchEvent"]) {
    env[key] = target[key].bind(target);
  }
  env.addEventListener("message", e => t.after(() => e.ports[0].close()), { once: true });
  env.booted = new Promise(resolve => {
    env.importScripts = script => {
      env.script = script;
      env.addEventListener("message", event => resolve(event.data), { once: true });
    };
  });
  vm.runInContext(client, env);
  return env;
}

test("the modpack worker receives temporary assets and restored world files, and only commits worlds", { timeout: 8000 }, async t => {
  const factory = sandbox().TurboIDB.indexedDB;
  const start = () => launch(t, factory, "profile:modpack", "magic");
  const first = await start();
  const assets = await first.open("assetRepository");
  const asset = ".assetmgr/uuid.txt";
  await storeFile(assets, store => store.put({ path: asset, data: Uint8Array.of(9).buffer }));
  const world = await first.open();
  const seed = once(first.port, "message");
  await storeFile(world, s => s.put(change([1, 2])));
  await seed;
  const server = new first.env.Worker("blob:null/real-worker");
  t.after(() => { server.terminate(); URL.revokeObjectURL(server.script); });
  server.postMessage("start server");
  assert.equal(await server.worker.booted, "start server");
  assert.equal(server.worker.script, "blob:null/real-worker");
  assert.notEqual(server.worker.indexedDB, first.env.TurboIDB.indexedDB);
  async function drive(name) {
    const q = server.worker.indexedDB.open(modpack + name, 1);
    return new Promise((resolve, reject) => {
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
  }
  assert.deepEqual(await readFile(await drive("assetRepository"), asset), [9]);
  const writes = once(first.port, "message");
  const workerWorld = await drive("worlds");
  assert.deepEqual(await readFile(workerWorld), [1, 2]);
  await storeFile(workerWorld, s => s.put(change([6, 7, 8])));
  const [message] = await writes;
  assert.deepEqual(message.changes.map(c => c.path), [file]);
  assert.deepEqual(await readFile(world), [6, 7, 8]);
  first.close();

  const next = await start();
  assert.deepEqual(await readFile(await next.open()), [6, 7, 8]);
  assert.equal(await readFile(await next.open("assetRepository"), asset), undefined);
  assert.deepEqual(first.events, []);
  assert.deepEqual(next.events, []);
});

test("EB Client reassembles both parts and waits for saved worlds before starting the server", async () => {
  const launcher = read("library-source/html5-games/clebclient.html").match(/<script>([\s\S]*?)<\/script>/)[1];
  const bytes = new TextEncoder().encode("A🎮B");
  for (const isolated of [true, false]) {
    const env = sandbox();
    let resume;
    const events = [];
    if (isolated) env.__TURBO_WORLDS_READY__ = new Promise(resolve => { resume = resolve; });
    env.fetch = async url => new Response(url.endsWith(".part1") ? bytes.slice(0, 3) : bytes.slice(3));
    env.document = {
      open() { events.push("open"); },
      write(html) {
        events.push(html);
        env.eaglercraftXOpts = { worldsDB: "worlds" };
      },
      close() { events.push(env.eaglercraftXOpts.singleThreadMode); }
    };
    const boot = vm.runInContext(launcher, env);
    await new Promise(resolve => setImmediate(resolve));
    if (isolated) {
      assert.deepEqual(events, []);
      resume();
    }
    await boot;
    assert.deepEqual(events, ["open", "A🎮B", isolated ? true : undefined]);
    assert.equal(env.eaglercraftXOpts.worldsDB, "worlds");
  }
});

test("the player and Save Manager agree on the isolated world launchers", () => {
  const source = read("app.js").match(/const isolatedWorldGames = new Map\((\[[\s\S]*?\])\);/)[1];
  const sources = JSON.parse(source).map(([name]) => name);
  const saves = require("../save-core.js");
  assert.deepEqual(sources, saves.WORLD_SOURCES);
  for (const name of sources) {
    assert.ok(fs.existsSync(path.join(__dirname, "..", name)));
    assert.equal(saves.classifyItem({ source: name }).fullBackup, false);
  }
});
