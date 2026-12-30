const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const { gzipSync } = require("node:zlib");

const launcher = fs.readFileSync(path.resolve(__dirname, "../library-source/html5-games/clGeometryDashWave.html"), "utf8");
const source = launcher.match(/<script>([\s\S]+?)<\/script>/)[1];
const endpoint = "https://functions.yandexcloud.net/d4e1o2kuk062a4lmbani?action=";
const progressKey = "wave.progress.v1";
const editorKey = "wave.editor.v1";
const complete = JSON.stringify({
  idSave: 8, completedLevels: [0], collectedStars: [1, ...Array(66).fill(0)],
  totalCrystals: 50, totalStars: 1, levelsUnlocked: 2
});

function open(files = new Map()) {
  const network = [], messages = [], events = [];
  const env = vm.createContext({
    atob, Uint8Array, Blob, DecompressionStream, Request, Response, URL, Event, console,
    addEventListener() {},
    dispatchEvent(event) { events.push(event.type); },
    fetch(input) { network.push(input); return Promise.resolve(new Response("public")); },
    document: {
      baseURI: "https://example.org/", getElementById() { return { focus() {}, addEventListener() {} }; }, addEventListener() {}
    },
    localStorage: {
      getItem: key => files.get(key) ?? null,
      setItem: (key, value) => files.set(key, value)
    },
    startSplitUnity() { return Promise.resolve(); }
  });
  env.window = env;
  env.instance = { SendMessage(...args) { messages.push(args); } };
  vm.runInContext(source + "\nygGameInstance = instance;", env);
  return { env, files, network, messages, events };
}

test("Wave gives Unity the complete level arrays immediately at the finish and on reload", async () => {
  const first = open();
  assert.equal(await first.env.LoadCloud(), "no data");
  first.env.SaveCloud(complete);
  for (const { env, messages } of [first, open(first.files)]) {
    assert.equal(env.cloudSaves, JSON.stringify([complete]));
    const raw = await env.LoadCloud();
    assert.deepEqual(messages.at(-1), ["YG2Instance", "SetLoadSaves", raw]);
    assert.deepEqual(JSON.parse(JSON.parse(raw)[0]), JSON.parse(complete));
  }
});

test("Wave rejects incomplete saves without replacing a good finish or erasing damaged imports", async () => {
  const { env, files } = open(new Map([[progressKey, complete]]));
  for (const raw of ["", "null", "{}", "[]", '{"idSave":9,"completedLevels":[],"collectedStars":null}']) {
    env.SaveCloud(raw);
    assert.equal(files.get(progressKey), complete);
  }
  files.set(progressKey, "bad import");
  const damaged = open(files);
  assert.equal(await damaged.env.LoadCloud(), "no data");
  damaged.env.SaveCloud(complete);
  assert.equal(files.get(progressKey), "bad import");
  assert.equal(await damaged.env.LoadCloud(), JSON.stringify([complete]));
  assert.deepEqual(damaged.events, ["turbogames:temporary-saves"]);
});

function encode(levels) {
  return gzipSync(JSON.stringify({ userId: "unauthorized", levelsJson: JSON.stringify({ levels }) })).toString("base64");
}
const load = env => env.fetch(endpoint + "load-levels&userId=unauthorized").then(r => r.json());
const write = (env, body) => env.fetch(new Request(endpoint + "save-levels", { method: "POST", body }));

test("private editor levels survive reload and stay separate from other users and public browsing", async () => {
  const { env, files, network } = open();
  const levels = [{ name: "Local test", objects: [6, 1, 9] }];
  assert.deepEqual(await load(env), { levels: [] });
  assert.equal((await write(env, encode(levels))).status, 200);
  assert.deepEqual(await load(open(files).env), { levels });
  assert.deepEqual(await load(open().env), { levels: [] });
  assert.deepEqual(network, []);
  const list = endpoint + "list-levels";
  assert.equal(await (await env.fetch(list)).text(), "public");
  assert.deepEqual(network, [list]);
  assert.equal((await write(env, encode([]))).status, 200);
  assert.deepEqual(await load(open(files).env), { levels: [] });
});

test("a malformed or oversized editor save cannot replace the previous library or fall back to a shared guest ID", async () => {
  const { env, files, events, network } = open();
  const valid = encode([{ name: "Keep" }]);
  files.set(editorKey, valid);
  for (const body of ["", "not gzip", encode({}), encode(["x".repeat(16 * 1024 * 1024)])]) {
    assert.equal((await write(env, body)).status, 507);
    assert.equal(files.get(editorKey), valid);
  }
  files.set(editorKey, "unreadable");
  assert.equal((await write(env, encode([]))).status, 507);
  assert.equal(files.get(editorKey), "unreadable");
  assert.deepEqual(events, Array(5).fill("turbogames:temporary-saves"));
  assert.deepEqual(network, []);
});
