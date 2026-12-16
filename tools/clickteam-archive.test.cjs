const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { deflateRawSync, crc32 } = require("node:zlib");

const script = fs.readFileSync(path.join(__dirname, "../library-source/html5-games/clickteam-archive.js"), "utf8");
function loader(fetch) {
  const context = {
    AbortController, Blob, Response, DecompressionStream, TextDecoder, URL, fetch, setTimeout, clearTimeout,
    window:{}, document:{}
  };
  vm.runInNewContext(script, context);
  return { ...context, clickteamParts(base, progress) {
    const download = context.clickteamFiles(base, progress);
    return n => download('resources.zip.part' + n);
  } };
}

// Classic ZIP with an in-part index, a local header split over a boundary,
// an extra field and a payload split over two different parts. The last
// part holds just the central directory, the footer and a few final bytes.
function fixture() {
  const locals = [], records = [];
  let offset = 0;
  function add(name, text, method = 0) {
    const source = Buffer.from(text);
    const data = method ? deflateRawSync(source) : source;
    const filename = Buffer.from("resources/" + name);
    const local = Buffer.alloc(30);
    const extra = Buffer.from([254,202,0,0]);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(method,8);
    local.writeUInt32LE(crc32(source),14);
    local.writeUInt32LE(data.length,18);
    local.writeUInt32LE(source.length,22);
    local.writeUInt16LE(filename.length,26);
    local.writeUInt16LE(extra.length,28);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50);
    directory.writeUInt16LE(20,4);
    local.copy(directory,6,4,30);
    directory.writeUInt32LE(offset,42);
    const block = Buffer.concat([local,filename,extra,data]);
    offset += block.length;
    locals.push(block);
    records.push(Buffer.concat([directory,filename,extra]));
  }
  add("menu.cch", "m".repeat(442));
  assert.equal(offset, 494);
  add("0012.png", "test image".repeat(220), 8);
  add("0002.ogg", "a".repeat(970));
  const directory = Buffer.concat(records);
  const footer = Buffer.alloc(22);
  footer.writeUInt32LE(0x06054b50);
  footer.writeUInt16LE(records.length,8);
  footer.writeUInt16LE(records.length,10);
  footer.writeUInt32LE(directory.length,12);
  footer.writeUInt32LE(offset,16);
  const bytes = Buffer.concat([...locals, directory, footer]);
  return Array.from({length:Math.ceil(bytes.length / 512)}, (_,i) => bytes.subarray(i*512,(i+1)*512));
}

test("the directory and requested Clickteam asset are enough, even across parts", async () => {
  const parts = fixture();
  const gets = [];
  const { indexClickteam, clickteamParts } = loader(async url => {
    const n = Number(url.pathname.split(".part")[1]);
    gets.push(n);
    return new Response(parts[n-1]);
  });
  const archive = await indexClickteam(parts.length, clickteamParts("https://example.org/foo/"));
  assert.deepEqual(gets, [4]);
  const menu = await archive.read("menu.cch");
  assert.equal(await menu.text(), "m".repeat(442));
  assert.deepEqual(gets, [4,1]);
  const image = await archive.read("0012.png");
  assert.equal(await image.text(), "test image".repeat(220));
  assert.equal(image.type, "image/png");
  assert.deepEqual(gets, [4,1,2]);
  const audio = await archive.read("0002.ogg");
  assert.equal(await audio.text(), "a".repeat(970));
  assert.equal(audio.type, "audio/ogg");
  assert.deepEqual(gets, [4,1,2,3]);
});

test("the archive reader rejects a corrupt footer, truncated part or incorrect local entry", async () => {
  const { indexClickteam } = loader();
  const parts = fixture();
  const index = () => indexClickteam(parts.length, async n => new Blob([parts[n-1]]));
  parts[0][30] ^= 1;
  await assert.rejects((await index()).read("menu.cch"), /Invalid asset path/);
  parts[1] = parts[1].subarray(0,460);
  await assert.rejects((await index()).read("0002.ogg"), /Truncated game part/);
  parts[3] = parts[3].subarray(0,-4);
  await assert.rejects(index(), /Invalid ZIP footer/);
});

test("concurrent requests share downloads and never exceed four active transfers", async () => {
  let active = 0, peak = 0, calls = 0, total = 0;
  const { clickteamParts } = loader(async () => {
    calls++;
    peak = Math.max(++active,peak);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return new Response(new Uint8Array(9));
  });
  const load = clickteamParts("https://example.org/test/", bytes => { total = bytes; });
  await Promise.all([1,2,3,4,5,6,4,3,1,5,7].map(load));
  assert.equal(peak, 4);
  assert.equal(calls, 7);
  assert.equal(total, 63);
});

test("retry transient failures, but never mirror generic denials, HTML or missing files", async () => {
  let attempts = 0;
  const { clickteamParts } = loader(async () => ++attempts === 1
    ? new Response(null,{status:503}) : new Response(new Uint8Array(123)));
  const base = "https://cdn.jsdelivr.net/gh/example/game@main/test/";
  assert.equal((await clickteamParts(base)(3)).size,123);
  assert.equal(attempts,2);
  for (const status of [403,404,200]) {
    const calls = [];
    const load = loader(async url => {
      calls.push(String(url));
      return new Response("Game unavailable", {status});
    }).clickteamParts(base);
    await assert.rejects(load(7), /Could not read resources\.zip\.part7/);
    assert.deepEqual(calls,[base+"resources.zip.part7"]);
  }
});

test("only a jsDelivr package size response uses the matching public revision", async () => {
  const ref = "a".repeat(40);
  const requests = [];
  const { clickteamParts } = loader(async url => {
    requests.push(String(url));
    return requests.length === 1 ? new Response("Package size exceeded the configured limit of 50 MB.", {status:403})
      : new Response(new Uint8Array(28));
  });
  const base = "https://cdn.jsdelivr.net/gh/example/project@" + ref + "/game/";
  assert.equal((await clickteamParts(base)(9)).size, 28);
  assert.deepEqual(requests, [
    base+"resources.zip.part9",
    "https://raw.githubusercontent.com/example/project/" + ref + "/game/resources.zip.part9"
  ]);
});

test("loose Clickteam resources use the authored index, including multi-digit block numbers", async () => {
  const { indexClickteamResources } = loader();
  const files = [];
  const header = Buffer.alloc(2+33*4);
  header.writeUInt16LE(33);
  const index = await indexClickteamResources("game.cch", async file => {
    files.push(file);
    return new Blob([header]);
  });
  assert.deepEqual(files, ["resources/game.cch"]);
  assert.equal(index.assets.size,34);
  for (const name of ["game.cch","game.cc1","game.cc33","M0002.png","0045.mp3"]) {
    assert(index.accepts(name),name);
  }
  for (const name of ["game.cc0","game.cc34","other.cc1","../a.mp3","x.ogg?query","https://example.org/a.png"]) {
    assert(!index.accepts(name),name);
  }
  await index.read("game.cc33");
  assert.equal(files[1],"resources/game.cc33");
  header.writeUInt16LE(34);
  await assert.rejects(indexClickteamResources("game.cch", async () => new Blob([header])),
    /Invalid Clickteam file list/);
});
