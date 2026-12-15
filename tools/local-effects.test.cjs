const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

function effects(name) {
  const blobs = [];
  const baseURI = "https://example.org/game%20folder/";
  const document = { baseURI, currentScript: { dataset: { effects: name } } };
  class XHR {
    open(...args) { return args; }
  }
  const window = { XMLHttpRequest: XHR };
  class MediaURL extends URL {
    static createObjectURL(blob) {
      return "blob:test/" + blobs.push(blob);
    }
  }
  vm.runInNewContext(fs.readFileSync(require.resolve("../vendor/games/local-effects.js"), "utf8"),
    { window, document, URL: MediaURL, Blob });
  const request = new window.XMLHttpRequest();
  assert.ok(request instanceof XHR);
  return { blobs, request, baseURI };
}

async function pcm(blob) {
  const bytes = Buffer.from(await blob.arrayBuffer());
  assert.equal(blob.type, "audio/wav");
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8);
  assert.equal(bytes.toString("ascii", 8, 16), "WAVEfmt ");
  assert.equal(bytes.readUInt16LE(20), 1);
  assert.equal(bytes.readUInt16LE(22), 1);
  assert.equal(bytes.readUInt32LE(24), 22050);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.toString("ascii", 36, 40), "data");
  assert.equal(bytes.readUInt32LE(40), bytes.length - 44);
  const samples = new Int16Array(bytes.buffer, bytes.byteOffset + 44, (bytes.length - 44) / 2);
  assert.ok(samples.some(v => v > 1000) && samples.some(v => v < -1000));
  assert.ok(samples.every(v => Math.abs(v) < 32767), "no clipping");
  assert.equal(samples[0], 0);
  assert.equal(samples.at(-1), 0);
  return samples;
}

test("only GET requests for missing game audio under the correct origin and folder change", () => {
  for (const [pack, clip] of [["craft", "sounds/wood1.mp3"], ["arcade", "html5game/snd_coin.ogg"]]) {
    const { request, blobs, baseURI } = effects(pack);
    assert.deepEqual(request.open("GET", clip, true), ["GET", "blob:test/1", true]);
    assert.equal(request.open("GET", baseURI + clip + "?v=8")[1], "blob:test/1");
    assert.deepEqual(request.open("POST", clip), ["POST", clip]);
    for (const src of ["sounds/1up.ogg", "sounds/wood7.mp3", "html5game/snd_other.ogg",
      "/another/" + clip, "../" + clip, "https://outside.org/game%20folder/" + clip,
      "blob:sample", "data:audio/ogg;base64,", "bad:input://", "game.data"]) {
      assert.deepEqual(request.open("GET", src, false), ["GET", src, false]);
    }
    assert.equal(blobs.length, 1);
  }
  const { request } = effects("unrecognized");
  assert.equal(request.open("GET", "sounds/wood1.mp3")[1], "sounds/wood1.mp3");
});

test("Grindcraft renders all 37 missing cues with distinct pitch variants", async () => {
  const { request, blobs } = effects("craft");
  for (const group of ["wood", "hand", "metal", "dirt", "whoosh", "achieve"]) {
    for (let i = 1; i <= 6; i++) request.open("GET", "sounds/" + group + i + ".mp3");
  }
  request.open("GET", "sounds/explosion.mp3");
  assert.equal(blobs.length, 37);
  const clips = await Promise.all(blobs.map(pcm));
  assert.notDeepEqual(clips[0], clips[3]);
  assert.ok(clips.every(v => v.length < 22050 / 2));
});

test("Arcade effects reuse the same clip for both codecs and provide a complete loop", async () => {
  const { request, blobs } = effects("arcade");
  for (const sound of ["background", "tap", "buzz", "fanfare", "coin", "whoosh", "boom", "thud"]) {
    const src = "html5game/snd_" + sound;
    assert.equal(request.open("GET", src + ".ogg")[1], request.open("GET", src + ".mp3")[1]);
  }
  assert.equal(blobs.length, 8);
  const [loop] = await Promise.all(blobs.map(pcm));
  assert.equal(loop.length, Math.ceil(.24 * 64 * 22050));
});
