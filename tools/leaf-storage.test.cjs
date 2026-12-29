const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const adapter = fs.readFileSync(path.join(__dirname, "../vendor/games/leaf-storage.js"), "utf8");
const launcher = fs.readFileSync(path.join(__dirname, "../library-source/html5-games/clleafblower.html"), "utf8");
const root = "/_savedata";
const dir = root + "/5cc13b39-ac9e-46de-b3ff-eb97ee5c9ad6";
const file = dir + "/save.dat";
const key = "__turbo_leaf_files_v1";
const timestamp = new Date("2026-12-29T00:00:00Z");
function open(data = new Map(), compress = true) {
  const events = [];
  const window = { dispatchEvent: event => events.push(event.type) };
  const localStorage = {
    getItem(name) { return data.get(name) ?? null; },
    setItem(name, value) { data.set(name, value); }
  };
  vm.runInNewContext(adapter, {
    window, localStorage, Event, atob, btoa, Date, Uint8Array, Blob, Response,
    CompressionStream: compress ? CompressionStream : undefined, DecompressionStream
  });
  const storage = window.TurboLeafStorage.open(root);
  return { storage, data, events };
}

test("Leaf Blower mounts the GXMFS adapter before starting the runner", () => {
  assert.match(launcher, /<script src="\.\.\/\.\.\/vendor\/games\/leaf-storage\.js"><\/script>[\s\S]*gameStorage: window\.TurboLeafStorage/);
});

test("the runner can list, save and reload binary game files and their timestamps", async () => {
  const { storage, data, events } = open();
  const contents = Uint8Array.from({ length: 1221484 }, (_, i) => i % 256);
  const original = contents.slice();
  const folder = storage.put({ mode: 16893, timestamp }, dir);
  const saves = [file, file + "-1"].map(name => storage.put({ mode: 33206, timestamp, contents }, name));
  contents.fill(0);
  await Promise.all([folder, ...saves]);
  assert.deepEqual(events, []);
  assert.ok(data.get(key).length < 100000, "a repetitive save and its backup should compress");
  const restored = open(data);
  const list = await restored.storage.list();
  assert.equal(list[file].timestamp.getTime(), timestamp.getTime());
  assert.equal((await restored.storage.get(dir)).mode, 16893);
  const value = await restored.storage.get(file);
  assert.equal(value.mode, 33206);
  assert.deepEqual(value.contents, original);
  assert.deepEqual((await restored.storage.get(file + "-1")).contents, original);
  value.contents.fill(0);
  assert.deepEqual((await restored.storage.get(file)).contents, original);
  assert.deepEqual(restored.events, []);
});

test("overlapping updates and deletion keep the runner's write order", async () => {
  const { storage, data } = open();
  const latest = new Uint8Array([0, 127, 128, 255]);
  await Promise.all([
    storage.put({ mode: 33206, timestamp, contents: new Uint8Array(64000) }, file),
    storage.put({ mode: 33206, timestamp, contents: latest }, file),
    storage.put({ mode: 33206, timestamp, contents: latest }, file + "-1"),
    storage.delete(file + "-1")
  ]);
  const restored = open(data).storage;
  assert.deepEqual((await restored.get(file)).contents, latest);
  assert.equal(await restored.get(file + "-1"), undefined);
});

test("older browsers store uncompressed files and empty files losslessly", async () => {
  const { storage, data } = open(undefined, false);
  const contents = new Uint8Array(1400).fill(251);
  await storage.put({ mode: 33206, timestamp, contents }, file);
  await storage.put({ mode: 33206, timestamp, contents: new Uint8Array() }, file + "-1");
  const restored = open(data).storage;
  assert.deepEqual((await restored.get(file)).contents, contents);
  assert.equal((await restored.get(file + "-1")).contents.byteLength, 0);
});

test("invalid data remains recoverable instead of being overwritten by a new run", async () => {
  for (const raw of [
    "{",
    JSON.stringify({ [file]: { time: 0, mode: 33206, size: 1000000000, data: "" } }),
    JSON.stringify({ [file]: { time: 0, mode: 33206, size: 10, gzip: true, data: "AQID" } }),
    JSON.stringify({ [root + "/../other"]: { time: 0, mode: 16893 } })
  ]) {
    const { storage, data, events } = open(new Map([[key, raw]]));
    assert.deepEqual(Object.keys(await storage.list()), []);
    await storage.put({ mode: 16893, timestamp }, dir);
    assert.deepEqual(events, ["turbogames:temporary-saves"]);
    assert.equal(data.get(key), raw);
  }
});
