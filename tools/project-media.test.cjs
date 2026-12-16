const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {createHash} = require("node:crypto");
const root = path.resolve(__dirname, "../library-source/html5-games");
const script = fs.readFileSync(path.join(root, "project-media.js"), "utf8");
const directory = "clgdwaveover100mb-assets";
const size = 95388497;

function loader(fetch, stream = DecompressionStream) {
  const sandbox = {fetch, DataView, Blob, TextDecoder, DecompressionStream:stream, Response, Uint8Array};
  vm.runInNewContext(script, sandbox);
  return sandbox.openProjectMedia;
}

// Read the existing distribution directly to check real ZIP offsets, including
// a music track which crosses the boundary between the first two parts.
function readFile(url, options) {
  const name = path.join(root, url);
  const range = options.headers?.Range;
  if (!range) return fs.readFileSync(name);
  const [,a,b] = /^bytes=(\d+)-(\d+)$/.exec(range);
  const output = Buffer.alloc(Number(b) - Number(a) + 1);
  const fd = fs.openSync(name, "r");
  try { assert.equal(fs.readSync(fd, output, 0, output.length, Number(a)), output.length); }
  finally { fs.closeSync(fd); }
  return output;
}

test("Range loader shares startup blocks and reconstructs a song spanning two hosting parts", async () => {
  const reads = [];
  const open = loader(async (url, options) => {
    const data = readFile(url, options);
    reads.push(data.length);
    return new Response(data, {status:206});
  });
  const media = await open(directory, size);
  const [first, second] = await Promise.all([media.read("project.json"), media.read("project.json")]);
  assert.equal(JSON.parse(new TextDecoder().decode(first)).targets[0].isStage, true);
  first.fill(0);
  assert.equal(second[0], 123);
  assert.equal(reads.length, 2);
  media.clear();
  const song = "1a6b62da26509231c4f0596cee61f350.mp3";
  const bytes = await media.read(song);
  // TurboWarp uses the MD5 of the uncompressed asset as its file name.
  assert.equal(createHash("md5").update(bytes).digest("hex"), song.split(".")[0]);
  assert.equal(reads.length, 4);
  assert.ok(reads.reduce((sum,n) => sum + n, 0) < 7 * 1024 * 1024);
  await assert.rejects(media.read("missing.svg"), /Missing project asset/);
});

test("A static host returning 200 can use whole parts without downloading the entire archive", async () => {
  const paths = [];
  const open = loader(async url => {
    paths.push(url);
    return new Response(readFile(url, {}));
  });
  const media = await open(directory, size);
  const manifest = await media.read("project.json");
  assert.equal(manifest.length, 199810);
  assert.deepEqual(paths, [directory + "/project.part05.bin", directory + "/project.part01.bin"]);
});

test("Retry truncated transfers once, respect denial and fall back on unsupported formats", async () => {
  let tries = 0;
  const open = loader(async (url, options) => {
    tries++;
    return new Response(tries % 2 ? new Uint8Array(16) : readFile(url, options), {status:206});
  });
  const media = await open(directory, size);
  assert.equal((await media.read("project.json")).length, 199810);
  assert.equal(tries, 4);
  tries = 0;
  const denied = loader(async () => { tries++; return new Response(null, {status:403}); });
  await assert.rejects(denied(directory,size), /HTTP 403/);
  assert.equal(tries, 1);
  const unsupported = loader(async () => new Response(new Uint8Array(100), {status:206}));
  assert.equal(await unsupported("other",100), null);
  assert.equal(await loader(() => assert.fail("unexpected fetch"), null)(directory,size), null);
});
