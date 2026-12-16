const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const script = fs.readFileSync(require.resolve("../library-source/html5-games/scratch-project.js"), "utf8");
const tick = () => new Promise(resolve => setImmediate(resolve));

function helpers() {
  const timers = new Set();
  const context = {
    document: { body: { appendChild(node) { return node; } } },
    TextDecoder,
    setTimeout(fn) { timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    expire() { for (const fn of timers) fn(); timers.clear(); }
  };
  vm.runInNewContext(script, context);
  return context;
}

test("Duplicate Scratch assets share a transfer, not bytes or failed responses", async () => {
  let count = 0;
  const tool = { async get() {
    count++;
    if (count === 2) throw Error("interrupted");
    return Uint8Array.of(18);
  } };
  const restore = helpers().shareScratchAssets({ webHelper: { assetTool: tool } });
  const fetch = () => tool.get({ url: "sprite" });
  const [a, b] = await Promise.all([fetch(), fetch()]);
  assert.equal(count, 1);
  a.fill(0);
  assert.equal(b[0], 18);
  await assert.rejects(fetch(), /interrupted/);
  assert.equal((await fetch())[0], 18);
  restore();
});

test("Large projects bound the number of active requests and drain the queue after errors", async () => {
  let active = 0, peak = 0;
  const tool = { async get({ url }) {
    peak = Math.max(peak, ++active);
    await tick();
    active--;
    if (url === "15") throw Error("interrupted");
    return url;
  } };
  const restore = helpers().shareScratchAssets({ webHelper: { assetTool: tool } });
  const results = await Promise.allSettled(Array.from({length:128}, (_, i) => tool.get({ url: String(i) })));
  assert.ok(peak > 1 && peak <= 36);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 127);
  assert.equal(results.at(-1).value, "127");
  assert.equal(active, 0);
  restore();
});

test("Even a rejected project restores the body, asset store and audio decoder", async () => {
  const { document, loadScratchProject } = helpers();
  const tool = { get() {} };
  const storage = { load() {}, createAsset() {}, AssetType:{}, webHelper: { assetTool: tool } };
  const audioEngine = { decodeSoundPlayer() {} };
  const state = () => [document.body.appendChild, tool.get, storage.load, audioEngine.decodeSoundPlayer];
  const original = state();
  const data = new TextEncoder().encode(JSON.stringify({ targets: [{ name:"Stage", sounds:[] }] }));
  const scaffolding = {
    storage, vm:{runtime:{audioEngine}},
    async loadProject() {
      assert.ok(state().every((value, i) => value !== original[i]));
      throw Error("unavailable");
    }
  };
  await assert.rejects(loadScratchProject(scaffolding, data, ["Stage"]), /unavailable/);
  assert.deepEqual(state(), original);
  delete storage.webHelper;
  scaffolding.loadProject = () => assert.notEqual(document.body.appendChild, original[0]);
  await loadScratchProject(scaffolding, data);
  assert.deepEqual(state(), original);
});

test("Stage music loads on first play, handles cancellation and releases idle buffers", async () => {
  const h = helpers();
  const music = { rate:44100, sampleCount:44100 * 120, assetId:"song", dataFormat:"mp3" };
  const project = new TextEncoder().encode(JSON.stringify({ targets:[{ name:"Stage", sounds:[music] }] }));
  let reads = 0, decodes = 0, starts = 0, disposals = 0;
  let ended;
  const voice = {
    connect(output) { this.chain = output; },
    setPlaybackRate(rate) { this.rate = rate; },
    play() { starts++; },
    stop() { ended(); },
    finished() { return new Promise(resolve => { ended = resolve; }); },
    dispose() { disposals++; }
  };
  const type = {};
  const storage = {
    AssetType: { Sound:type },
    createAsset(kind, format, data, assetId) { return { assetId, data }; },
    async load(kind, assetId, format) {
      assert.equal(kind, type);
      assert.equal(format, "mp3");
      reads++;
      await tick();
      return { assetId, data:Uint8Array.of(25) };
    }
  };
  const audioEngine = {
    async decodeSoundPlayer(sound) {
      assert.equal(sound.data[0], 25);
      decodes++;
      return voice;
    }
  };
  const restore = h.deferScratchAudio({ storage, vm: { runtime: { audioEngine } } }, project, ["Stage"]);
  const asset = await storage.load(type, "song", "mp3");
  const track = await audioEngine.decodeSoundPlayer({ ...music, asset, data:asset.data });
  assert.equal(track.buffer.duration, 120);
  assert.equal(reads, 0);
  const effect = await storage.load(type, "click", "mp3");
  assert.equal(await audioEngine.decodeSoundPlayer(effect), voice);
  assert.deepEqual([reads, decodes], [1, 1]);
  restore();
  track.connect("speaker");
  track.setPlaybackRate(.9);
  track.play();
  const stopped = track.finished();
  track.stop();
  await stopped;
  await tick();
  assert.deepEqual([track.isPlaying, starts, disposals], [false, 0, 1]);
  track.play();
  track.play();
  await tick();
  assert.deepEqual([track.isPlaying, starts, reads, voice.chain, voice.rate], [true, 1, 3, "speaker", .9]);
  ended();
  await track.finished();
  track.play();
  assert.deepEqual([starts, decodes], [2, 3]);
  track.stop();
  h.expire();
  assert.equal(disposals, 2);
  track.play();
  await tick();
  assert.deepEqual([starts, decodes], [3, 4]);
  track.dispose();
  h.expire();
  assert.equal(disposals, 3);
});

test("A muted course does not loop silently, restart late or keep its decoded buffers", async () => {
  const h = helpers();
  let plays = 0, releases = 0;
  const sound = { rate:48000, sampleCount:48000 * 80 };
  const player = h.scratchAudioTrack(sound, "course", async () => {
    await tick();
    let finish;
    return {
      connect() {}, setPlaybackRate() {},
      play() { plays++; },
      finished() { return new Promise(resolve => { finish = resolve; }); },
      stop() { finish?.(); },
      dispose() { releases++; }
    };
  });
  player.play();
  player.suspend();
  await tick();
  assert.equal(player.isPlaying, false);
  assert.deepEqual([plays, releases], [0, 1]);
  player.play();
  await tick();
  let looped = false;
  const untilDone = player.finished().then(() => { looped = true; });
  player.suspend();
  await tick();
  h.expire();
  assert.equal(looped, false);
  assert.deepEqual([plays, releases], [1, 2]);
  player.play();
  await untilDone;
  await tick();
  assert.equal(plays, 2);
  player.dispose();
  assert.equal(releases, 3);
});
