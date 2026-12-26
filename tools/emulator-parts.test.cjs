const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { File } = require("node:buffer");
const script = fs.readFileSync(path.join(__dirname, "../vendor/games/emulator-parts.js"),"utf8");
const recovery = fs.readFileSync(path.join(__dirname, "../vendor/games/source-recovery.js"),"utf8");
function make(fetch, connection, onLine = true) {
  const detail = { textContent: "" };
  const scope = {
    AbortController, Blob, File, Headers, Response, DOMException,
    setTimeout, clearTimeout, setInterval, clearInterval,
    navigator: { connection, onLine }, fetch,
    document: { getElementById: () => detail }, URL: { createObjectURL: blob => blob }
  };
  const context = vm.createContext(scope);
  vm.runInContext(recovery, context);
  vm.runInContext(script, context);
  return {
    load: (parts, progress, archive, cache, options) => scope.turboEmulatorParts(parts, progress, archive, cache, options),
    detail, scope
  };
}
const fast = { retryBaseMs: 1, jitter: false };

test("Console parts overlap in a bounded queue and keep their original order", async () => {
  let active=0, peak=0;
  const order=[], progress=[];
  const { load }=make(async url => {
    active++;
    peak=Math.max(active,peak);
    await Promise.resolve();
    if (url==="A") await new Promise(resolve=>setTimeout(resolve,30));
    active--;
    order.push(url);
    return new Response(url);
  });
  const data = await load(["A","B","C","D","E"], n=>progress.push(n));
  assert.equal(peak,3);
  assert.notEqual(order[0],"A");
  assert.deepEqual(progress,[0,1,2,3,4,5]);
  assert.equal(await data.text(),"ABCDE");
});

test("Data Saver stays sequential and named archives retain their exact name and type",async () => {
  let active=0;
  const { load } = make(async url=>{
    assert.equal(active++,0);
    await Promise.resolve();
    active--;
    return new Response(url);
  },{saveData:true});
  for (const spec of [
    {name:"arcade.zip",type:"application/zip"},
    {name:"console.7z",type:"application/x-7z-compressed"}
  ]) {
    const file = await load(["part1","part2"],()=>{},spec);
    assert.ok(file instanceof File);
    assert.equal(file.name,spec.name);
    assert.equal(file.type,spec.type);
    assert.equal(await file.text(),"part1part2");
  }
});

test("A bad part cancels other transfers before an invalid game reaches the emulator",async () => {
  const cases = [
    { invalid: () => new Response("missing",{status:404}), requests: ["A","B","C"] },
    { invalid: () => new Response("<!DOCTYPE html>",{headers:{"Content-Type":"text/html; charset=utf-8"}}),
      requests: ["A","B","C","B","B","B"] },
    { invalid: () => new Response(""), requests: ["A","B","C","B","B","B"] }
  ];
  for (const { invalid, requests: expected } of cases) {
    const requests=[];
    const { load,detail } = make(async (url,{signal})=>{
      requests.push(url);
      if (url==="B") return invalid();
      return new Promise((resolve,reject) => signal.addEventListener("abort",()=>reject(new Error("cancelled"))));
    });
    await assert.rejects(load(["A","B","C","D"],()=>{},null,undefined,fast),/Game file 2/);
    assert.deepEqual(requests,expected);
    assert.match(detail.textContent,/Restart game/);
  }
});

test("Only the interrupted part retries automatically, including connection loss during a body", async () => {
  const attempts = { A: 0, B: 0, C: 0, D: 0 };
  const { load } = make(async url => {
    attempts[url]++;
    if (attempts[url] === 1) {
      if (url === "A") throw new TypeError("Network disconnected");
      if (url === "B") return new Response("unavailable", { status: 503 });
      if (url === "C") {
        return new Response(new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("partial"));
            controller.error(new TypeError("Stream interrupted"));
          }
        }));
      }
    }
    return new Response(url);
  });
  const updates = [];
  const game = await load(Object.keys(attempts), n => updates.push(n), null, undefined, fast);
  assert.equal(await game.text(), "ABCD");
  assert.deepEqual(attempts, { A: 2, B: 2, C: 2, D: 1 });
  assert.deepEqual(updates, [0, 1, 2, 3, 4]);
});

test("Manual retry reuses successful files, even when a later part finished first", async () => {
  let broken = true;
  const requests = [];
  const { load } = make(async url => {
    requests.push(url);
    return new Response(url, { status: broken && url === "B" ? 502 : 200 });
  });
  const parts = ["A", "B", "C"];
  const cache = new Array(parts.length);
  await assert.rejects(load(parts, () => {}, null, cache, fast), /HTTP 502/);
  assert.deepEqual(requests, ["A", "B", "C", "B", "B", "B"]);
  broken = false;
  const progress = [];
  const spec = { name: "test.7z", type: "application/x-7z-compressed" };
  const file = await load(parts, n => progress.push(n), spec, cache, fast);
  assert.deepEqual(requests, ["A", "B", "C", "B", "B", "B", "B"]);
  assert.deepEqual(progress, [2, 3]);
  assert.equal(file.name, spec.name);
  assert.equal(file.type, spec.type);
  assert.equal(await file.text(), "ABC");
});

test("A hard error cancels a sibling waiting to retry", async () => {
  const requests = [];
  const { load } = make(async url => {
    requests.push(url);
    if (url === "A") throw new TypeError("Disconnected");
    return new Response("missing", { status: 404 });
  });
  await assert.rejects(load(["A", "B"], () => {}), /HTTP 404/);
  await new Promise(resolve => setTimeout(resolve, 550));
  assert.deepEqual(requests, ["A", "B"]);
});
