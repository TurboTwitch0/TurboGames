// Controlled fixtures for the shared loading and recovery core. No real
// network is used: every status, stall, interruption and corrupt body is
// produced by a local fake fetch.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { setTimeout: delay } = require("node:timers/promises");

const R = require("../vendor/games/source-recovery.js");
const sha = "0123456789abcdef0123456789abcdef01234567";
const base = "https://cdn.jsdelivr.net/gh/acme/game@" + sha + "/";
const raw = "https://raw.githubusercontent.com/acme/game/" + sha + "/";
const enc = new TextEncoder();
const fast = { retryBaseMs: 1, retryMaxMs: 2, jitter: false };
const bytesOf = value => enc.encode(value);
const rangeOf = init => init?.headers?.Range || init?.headers?.range || null;

function response(body, status = 200, headers = {}) {
  return new Response(body === null ? null : bytesOf(body), {
    status,
    headers: { "Content-Type": "application/octet-stream", ...headers }
  });
}

function interrupted(first, headers = {}, status = 200) {
  return new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(bytesOf(first));
      setTimeout(() => {
        try { controller.error(new TypeError("Stream interrupted")); } catch {}
      }, 5);
    }
  }), { status, headers: { "Content-Type": "application/octet-stream", ...headers } });
}

async function runDownload(spec, fetchImpl, options = {}) {
  const state = R.createState(typeof spec === "string" ? spec : spec);
  const events = [];
  const blob = await R.downloadState(state, { fetchImpl, ...fast, ...options }, event => events.push(event));
  return { state, events, blob, text: await blob.text() };
}

async function rejected(promise) {
  try { await promise; } catch (error) { return error; }
  assert.fail("Expected the download to fail");
}

test("approved alternates are only pinned jsDelivr and GitHub Raw pairs", () => {
  const pinned = base + "game.7z.part2";
  assert.deepEqual(R.alternateSources(pinned), [raw + "game.7z.part2"]);
  assert.deepEqual(R.alternateSources(raw + "game.7z.part2"), [pinned]);
  assert.deepEqual(R.alternateSources(pinned + "?token=1"), [raw + "game.7z.part2?token=1"]);
  assert.deepEqual(R.alternateSources("https://cdn.jsdelivr.net/gh/acme/game@main/game.7z.part2"), []);
  assert.deepEqual(R.alternateSources("https://example.com/acme/game@main/game.7z.part2"), []);
  assert.deepEqual(R.alternateSources("https://cdn.jsdelivr.net/gh/acme/game@" + sha.toUpperCase() + "/game.7z.part2"), []);
  assert.equal(R.rangeAllowed(raw + "game.7z.part2"), false);
  assert.equal(R.rangeAllowed(pinned), true);
});

test("404, 403 and 410 switch once to the identical pinned alternate", async () => {
  for (const status of [404, 403, 410]) {
    const calls = [];
    const url = base + "game.zip.part1";
    const result = await runDownload({ url, expectedMagic: "zip" }, async (requested, init) => {
      calls.push([requested, rangeOf(init)]);
      if (requested === url) return response("missing", status);
      return response("PK\u0003\u0004payload", 200, { "Content-Length": "11" });
    });
    assert.deepEqual(calls, [[url, null], [raw + "game.zip.part1", null]]);
    assert.equal(result.text, "PK\u0003\u0004payload");
    assert.equal(result.state.source, 1);
    assert.equal(result.events.filter(event => event.type === "alternate").length, 1);
    assert.match(result.events.find(event => event.type === "alternate").message, new RegExp("HTTP " + status));
  }
});

test("missing files without an approved alternate are not guessed or repeated", async () => {
  for (const url of [
    "https://cdn.jsdelivr.net/gh/acme/game@main/game.zip.part1",
    "https://example.com/other/game.zip.part1"
  ]) {
    const calls = [];
    const error = await rejected(runDownload(url, async requested => {
      calls.push(requested);
      return response("missing", 404);
    }));
    assert.equal(error.status, 404);
    assert.equal(error.code, "missing");
    assert.match(error.message, /HTTP 404/);
    assert.deepEqual(calls, [url]);
  }
});

test("404 or 403 on both pinned sources stops after one request to each", async () => {
  const calls = [];
  const error = await rejected(runDownload(base + "game.part1", async url => {
    calls.push(url);
    return response("missing", 404);
  }));
  assert.match(error.message, /HTTP 404/);
  assert.deepEqual(calls, [base + "game.part1", raw + "game.part1"]);
});

test("temporary server failures retry with real stages and stop at the attempt limit", async () => {
  for (const status of [408, 425, 429, 500, 502, 503, 504]) {
    const calls = [];
    const url = "https://example.com/game.bin.part1";
    const result = await runDownload(url, async requested => {
      calls.push(requested);
      return calls.length <= 2 ? response("busy", status) : response("ready");
    }, { attempts: 4 });
    assert.equal(result.text, "ready");
    assert.equal(calls.length, 3, "HTTP " + status);
    const retries = result.events.filter(event => event.type === "retry");
    assert.equal(retries.length, 2);
    assert.match(retries[0].message, new RegExp("HTTP " + status));
    assert.match(retries[0].message, /Retrying in /);
    assert.match(retries[0].message, /attempt 2 of 4/);

    const bounded = [];
    const error = await rejected(runDownload(url, async () => {
      bounded.push(url);
      return response("busy", status);
    }, { attempts: 4 }));
    assert.equal(bounded.length, 4, "bounded retries for HTTP " + status);
    assert.equal(error.status, status);
    assert.match(error.message, new RegExp("HTTP " + status));
  }
});

test("Retry-After waits when short and is not hammered when longer than allowed", async () => {
  assert.equal(R.parseRetryAfter("3", 1000), 3000);
  assert.equal(R.parseRetryAfter("0", 1000), 0);
  assert.equal(R.parseRetryAfter("not-a-date"), null);
  const future = new Date(5000).toUTCString();
  assert.equal(R.parseRetryAfter(future, 1000), 4000);
  assert.equal(R.parseRetryAfter(new Date(1000).toUTCString(), 5000), 0);

  const calls = [];
  const result = await runDownload(base + "game.part1", async (url, init) => {
    calls.push([url, rangeOf(init)]);
    if (calls.length === 1) {
      return response("slow down", 429, { "Retry-After": "1" });
    }
    return response("ok");
  }, { attempts: 2, retryBaseMs: 1, retryMaxMs: 2, jitter: false, maxRetryAfterMs: 5000 });
  assert.equal(result.text, "ok");
  assert.equal(calls.length, 2);
  assert.ok(result.events.some(event => event.type === "retry" && event.delayMs === 1000));

  const longCalls = [];
  const started = Date.now();
  const error = await rejected(runDownload("https://example.com/game.part1", async () => {
    longCalls.push(Date.now());
    return response("rate limited", 429, { "Retry-After": "120" });
  }, { attempts: 4 }));
  assert.equal(longCalls.length, 1, "No retry during a long rate-limit window");
  assert.ok(Date.now() - started < 500);
  assert.match(error.message, /Retry again in 120 seconds/);
  assert.equal(error.status, 429);
});

test("an interrupted body resumes from the last complete byte with Range", async () => {
  const calls = [];
  const url = "https://example.com/game.bin.part1";
  const result = await runDownload(url, async (requested, init) => {
    calls.push([requested, rangeOf(init)]);
    if (calls.length === 1) return interrupted("abcd", { "Content-Length": "8" });
    return response("efgh", 206, { "Content-Range": "bytes 4-7/8", "Content-Length": "4" });
  }, { attempts: 2 });
  assert.deepEqual(calls, [[url, null], [url, "bytes=4-"]]);
  assert.equal(result.text, "abcdefgh");
  assert.equal(result.state.received, 8);
  assert.equal(result.state.total, 8);
  assert.equal(result.blob.size, 8);
  const byteEvents = result.events.filter(event => event.type === "bytes");
  assert.deepEqual(byteEvents.map(event => event.received), [4, 8]);
  assert.ok(byteEvents.every(event => event.total === 8));
  assert.equal(result.events.some(event => event.type === "alternate"), false);
});

test("a full 200 reply to a Range request restarts only that incomplete file", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push([url, rangeOf(init)]);
    if (url.endsWith("a.bin.part1")) return response("AAAA");
    if (calls.filter(([name]) => name === url).length === 1) {
      return interrupted("BB", { "Content-Length": "4" });
    }
    return response("BBBB", 200, { "Content-Length": "4" });
  };
  const states = [R.createState("https://example.com/a.bin.part1"), R.createState("https://example.com/b.bin.part1")];
  const events = [];
  await R.downloadQueue(states, { fetchImpl, ...fast, attempts: 2, onEvent: event => events.push(event) });
  assert.equal(await states[0].blob.text(), "AAAA");
  assert.equal(await states[1].blob.text(), "BBBB");
  assert.equal(states[1].received, 4);
  assert.deepEqual(calls, [
    ["https://example.com/a.bin.part1", null],
    ["https://example.com/b.bin.part1", null],
    ["https://example.com/b.bin.part1", "bytes=2-"]
  ]);
  assert.ok(events.some(event => event.type === "restart" && event.index === 1 && event.reason === "range-ignored"));
});

test("incomplete bodies, short 206 replies and oversized files are detected and retried", async () => {
  const shortCalls = [];
  const short = await runDownload("https://example.com/short.part1", async (url, init) => {
    shortCalls.push([url, rangeOf(init)]);
    if (shortCalls.length === 1) return response("abc", 200, { "Content-Length": "8" });
    return response("defgh", 206, { "Content-Range": "bytes 3-7/8", "Content-Length": "5" });
  }, { attempts: 2 });
  assert.equal(short.text, "abcdefgh");
  assert.deepEqual(shortCalls.map(call => call[1]), [null, "bytes=3-"]);
  assert.ok(short.events.some(event => event.type === "retry" && /stopped early/.test(event.message)));

  const partialCalls = [];
  const partial = await runDownload("https://example.com/partial.part1", async (url, init) => {
    partialCalls.push(rangeOf(init));
    if (partialCalls.length === 1) return response("ab", 206, { "Content-Range": "bytes 0-7/8" });
    return response("cdefgh", 206, { "Content-Range": "bytes 2-7/8", "Content-Length": "6" });
  }, { attempts: 2 });
  assert.equal(partial.text, "abcdefgh");
  assert.deepEqual(partialCalls, [null, "bytes=2-"]);

  const bigCalls = [];
  const big = await runDownload("https://example.com/big.part1", async (url, init) => {
    bigCalls.push(rangeOf(init));
    if (bigCalls.length === 1) return response("toolong", 200, { "Content-Length": "2" });
    return response("ok", 200, { "Content-Length": "2" });
  }, { attempts: 2 });
  assert.equal(big.text, "ok");
  assert.deepEqual(bigCalls, [null, null], "A file with the wrong size restarts from zero");
  assert.ok(big.events.some(event => event.type === "retry" && /size does not match/.test(event.message)));
  assert.equal(big.events.find(event => event.type === "bytes").received, 2);
});

test("web pages, empty bodies and wrong archive headers are rejected as damaged", async () => {
  const htmlCalls = [];
  const html = await rejected(runDownload("https://example.com/game.part1", async () => {
    htmlCalls.push(1);
    return new Response("<!DOCTYPE html>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }, { attempts: 3 }));
  assert.equal(htmlCalls.length, 3);
  assert.match(html.message, /web page instead of a game file/);
  assert.equal(html.code, "corrupted");

  const emptyCalls = [];
  const empty = await rejected(runDownload("https://example.com/empty.part1", async () => {
    emptyCalls.push(1);
    return response("", 200, { "Content-Length": "0" });
  }, { attempts: 2 }));
  assert.equal(emptyCalls.length, 2);
  assert.match(empty.message, /empty/);

  const magicCalls = [];
  const damaged = await rejected(runDownload({ url: "https://example.com/game.zip.part1", expectedMagic: "zip" }, async () => {
    magicCalls.push(1);
    return response("not a zip", 200, { "Content-Length": "9" });
  }, { attempts: 3 }));
  assert.equal(magicCalls.length, 3);
  assert.match(damaged.message, /damaged or incomplete/);
  assert.equal(damaged.code, "corrupted");

  let state;
  const okCalls = [];
  const ok = await runDownload({ url: "https://example.com/game.zip.part1", expectedMagic: "zip" }, async () => {
    okCalls.push(1);
    const value = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    return new Response(value, { headers: { "Content-Length": String(value.length) } });
  });
  state = ok.state;
  assert.equal(okCalls.length, 1);
  assert.equal(state.blob.size, 7);
  assert.deepEqual([...new Uint8Array(await state.blob.arrayBuffer()).slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
});

test("416 on a resume resets the file once and downloads it again", async () => {
  const calls = [];
  const result = await runDownload("https://example.com/game.part1", async (url, init) => {
    calls.push(rangeOf(init));
    if (calls.length === 1) return interrupted("abcd", { "Content-Length": "8" });
    if (calls.length === 2) return response("range not satisfiable", 416);
    return response("abcdefgh", 200, { "Content-Length": "8" });
  }, { attempts: 3 });
  assert.deepEqual(calls, [null, "bytes=4-", null]);
  assert.equal(result.text, "abcdefgh");
  assert.ok(result.events.some(event => event.type === "restart" && event.reason === "range-rejected"));
});

test("a stalled response times out with a useful message and resumes after data stalls", async () => {
  const calls = [];
  const started = Date.now();
  const never = await rejected(runDownload("https://example.com/slow.part1", async (url, init) => {
    calls.push(url);
    return new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });
  }, { attempts: 2, stallMs: 25 }));
  assert.equal(calls.length, 2);
  assert.ok(Date.now() - started >= 25);
  assert.match(never.message, /timed out after <1 s without data/);
  assert.equal(never.code, "timeout");

  const bodyCalls = [];
  const resumed = await runDownload("https://example.com/stalled.part1", async (url, init) => {
    bodyCalls.push(rangeOf(init));
    if (bodyCalls.length === 1) {
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(bytesOf("half"));
          init.signal.addEventListener("abort", () => {
            try { controller.error(new DOMException("Aborted", "AbortError")); } catch {}
          });
        }
      }), { headers: { "Content-Type": "application/octet-stream", "Content-Length": "8" } });
    }
    return response("done", 206, { "Content-Range": "bytes 4-7/8", "Content-Length": "4" });
  }, { attempts: 2, stallMs: 30 });
  assert.deepEqual(bodyCalls, [null, "bytes=4-"]);
  assert.equal(resumed.text, "halfdone");
  assert.ok(resumed.events.some(event => event.type === "retry" && /timed out/.test(event.message)));
});

test("Cancel stops in-flight requests and waiting for a retry", async () => {
  const pending = [];
  const controller = new AbortController();
  const url = "https://example.com/cancel.part1";
  const promise = runDownload(url, async (requested, init) => {
    pending.push(rangeOf(init));
    return new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });
  }, { signal: controller.signal }).catch(error => error);
  await delay(15);
  controller.abort();
  const error = await promise;
  assert.equal(error.code, "cancelled");
  assert.equal(pending.length, 1);

  const backoffCalls = [];
  const retryController = new AbortController();
  const waiting = runDownload(url, async () => {
    backoffCalls.push(1);
    return response("busy", 503);
  }, { attempts: 4, signal: retryController.signal, retryBaseMs: 200, retryMaxMs: 200, jitter: false }).catch(error => error);
  await delay(20);
  retryController.abort();
  const backoffError = await waiting;
  assert.equal(backoffError.code, "cancelled");
  assert.equal(backoffCalls.length, 1, "No request after Cancel during backoff");
});

test("offline waits for the connection, times out, and recovers mid-download", async () => {
  let online = false;
  const waitingCalls = [];
  const waitingEvents = [];
  const state = R.createState("https://example.com/offline.part1");
  const waiting = R.downloadState(state, {
    ...fast, attempts: 1, offlineWaitMs: 2000, isOnline: () => online,
    fetchImpl: async () => { waitingCalls.push(1); return response("back"); }
  }, event => waitingEvents.push(event));
  await delay(30);
  assert.equal(waitingCalls.length, 0);
  assert.ok(waitingEvents.some(event => event.type === "waiting" && event.reason === "offline"));
  online = true;
  const blob = await waiting;
  assert.equal(await blob.text(), "back");
  assert.equal(waitingCalls.length, 1);
  assert.ok(waitingEvents.some(event => event.type === "attempt"));

  const neverCalls = [];
  const timeoutStarted = Date.now();
  const offlineError = await rejected(R.downloadState(R.createState("https://example.com/offline2.part1"), {
    ...fast, attempts: 2, offlineWaitMs: 25, isOnline: () => false,
    fetchImpl: async () => { neverCalls.push(1); return response("no"); }
  }));
  assert.equal(neverCalls.length, 0);
  assert.equal(offlineError.code, "offline");
  assert.match(offlineError.message, /No internet connection/);
  assert.ok(Date.now() - timeoutStarted >= 20);

  const cancelController = new AbortController();
  const cancelOffline = R.downloadState(R.createState("https://example.com/offline3.part1"), {
    ...fast, attempts: 2, offlineWaitMs: 5000, signal: cancelController.signal, isOnline: () => false,
    fetchImpl: async () => { neverCalls.push(1); return response("no"); }
  }).catch(error => error);
  await delay(10);
  cancelController.abort();
  const cancelled = await cancelOffline;
  assert.equal(cancelled.code, "cancelled");
  assert.equal(neverCalls.length, 0);

  let connected = true;
  let midCalls = 0;
  const midEvents = [];
  const mid = R.downloadState(R.createState("https://example.com/lost.part1"), {
    ...fast, attempts: 3, offlineWaitMs: 2000, isOnline: () => connected,
    fetchImpl: async () => {
      midCalls++;
      if (midCalls === 1) { connected = false; return response("busy", 503); }
      return response("recovered");
    }
  }, event => midEvents.push(event));
  await delay(40);
  assert.equal(midCalls, 1);
  assert.ok(midEvents.some(event => event.type === "waiting"));
  connected = true;
  const midBlob = await mid;
  assert.equal(await midBlob.text(), "recovered");
  assert.equal(midCalls, 2);
});

test("Cancel keeps completed files and a later retry requests only the missing part", async () => {
  const requests = [];
  const states = ["a", "b", "c"].map(name => R.createState("https://example.com/" + name + ".part1"));
  const controller = new AbortController();
  const fetchImpl = async (url, init) => {
    requests.push(url);
    if (url.endsWith("a.part1")) return response("AAAA");
    return new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });
  };
  const first = R.downloadQueue(states, { fetchImpl, ...fast, maxWorkers: 2, signal: controller.signal }).catch(error => error);
  await delay(20);
  controller.abort();
  const error = await first;
  assert.equal(error.code, "cancelled");
  assert.equal(states[0].done, true);
  assert.equal(await states[0].blob.text(), "AAAA");
  assert.equal(states[1].done, false);
  assert.deepEqual(requests, [
    "https://example.com/a.part1",
    "https://example.com/b.part1",
    "https://example.com/c.part1"
  ]);

  requests.length = 0;
  const secondFetch = async url => {
    requests.push(url);
    return response(url.split("/").pop()[0].toUpperCase().repeat(4));
  };
  await R.downloadQueue(states, { fetchImpl: secondFetch, ...fast, maxWorkers: 2 });
  assert.deepEqual(requests, ["https://example.com/b.part1", "https://example.com/c.part1"]);
  assert.ok(states.every(state => state.done));
  assert.equal(await states[1].blob.text(), "BBBB");
  assert.equal(await states[2].blob.text(), "CCCC");
});

test("a hard failure fails fast, cancels siblings and keeps useful error details", async () => {
  const requests = [];
  const states = ["first", "second"].map(name => R.createState("https://example.com/" + name + ".part1"));
  const events = [];
  const error = await rejected(R.downloadQueue(states, { ...fast, maxWorkers: 2, onEvent: event => events.push(event), fetchImpl: async (url, init) => {
    requests.push(url);
    if (url.endsWith("first.part1")) return response("missing", 404);
    return new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });
  } }));
  assert.match(error.message, /HTTP 404/);
  assert.equal(error.index, 0);
  assert.equal(error.fileName, "first.part1");
  assert.deepEqual(requests, ["https://example.com/first.part1", "https://example.com/second.part1"]);
  assert.equal(states[1].done, false);
  assert.ok(events.some(event => event.type === "file-failed" && event.index === 0));
});

test("connection-aware limits reduce parallel downloads on slow or saving connections", async () => {
  assert.equal(R.connectionWorkers(4, { connection: { saveData: true } }), 1);
  assert.equal(R.connectionWorkers(4, { connection: { effectiveType: "slow-2g" } }), 1);
  assert.equal(R.connectionWorkers(4, { connection: { effectiveType: "2g" } }), 1);
  assert.equal(R.connectionWorkers(4, { connection: { effectiveType: "3g" } }), 2);
  assert.equal(R.connectionWorkers(4, { deviceMemory: 2 }), 2);
  assert.equal(R.connectionWorkers(4, { connection: { effectiveType: "4g" }, deviceMemory: 8 }), 4);
  for (const [navigator, expected] of [
    [{ connection: { saveData: true } }, 1],
    [{ connection: { effectiveType: "3g" } }, 2],
    [{ connection: { effectiveType: "4g" }, deviceMemory: 8 }, 3]
  ]) {
    let active = 0;
    let peak = 0;
    const states = [0, 1, 2, 3].map(index => R.createState("https://example.com/" + index + ".part1"));
    await R.downloadQueue(states, {
      ...fast, maxWorkers: 3, navigator,
      fetchImpl: async () => {
        active++;
        peak = Math.max(peak, active);
        await delay(15);
        active--;
        return response("x");
      }
    });
    assert.equal(peak, expected);
  }
});

test("fetchRecovered returns a normal Response and exposes the recovered source", async () => {
  const recovery = fs.readFileSync(path.join(__dirname, "../vendor/games/source-recovery.js"), "utf8");
  const calls = [];
  const sandbox = {
    AbortController, Blob, Headers, Response, DOMException, URL, console,
    setTimeout: fn => global.setTimeout(fn, 0), clearTimeout,
    setInterval, clearInterval, navigator: { onLine: true },
    fetch: async (url, init) => {
      calls.push([url, init]);
      if (url === base + "fetch.bin.part1" && calls.filter(([name]) => name === url).length <= 4) return response("busy", 503);
      if (url === raw + "fetch.bin.part1") return response("alternate-data");
      if (url === base + "missing.part1" || url === raw + "missing.part1") return response("missing", 404);
      if (url === base + "broken.part1" || url === raw + "broken.part1") return response("busy", 503);
      return response("direct");
    }
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(recovery, context);
  const T = sandbox.TurboSourceRecovery;
  assert.ok(T);

  const recovered = await T.fetchRecovered(base + "fetch.bin.part1", { credentials: "omit" });
  assert.equal(recovered.status, 200);
  assert.equal(await recovered.text(), "alternate-data");
  assert.equal(recovered.headers.get("X-Turbo-Source"), "alternate");
  assert.equal(recovered.headers.get("Content-Length"), "14");
  const alternateCall = calls.find(([url]) => url === raw + "fetch.bin.part1");
  assert.equal(alternateCall[1].credentials, "omit");
  assert.equal(alternateCall[1].method, "GET");
  assert.equal(calls.filter(([url]) => url === base + "fetch.bin.part1").length, 4, "Bounded before alternate");

  const missing = await T.fetchRecovered(base + "missing.part1");
  assert.equal(missing.status, 404);
  assert.equal(missing.ok, false);

  // A Range request is passed straight to the captured native fetch.
  const ranged = await T.fetchRecovered(base + "direct.part1", { headers: { Range: "bytes=10-19" } });
  assert.equal(ranged.status, 200);
  assert.equal(calls.find(([url]) => url === base + "direct.part1")[1].headers.Range, "bytes=10-19");

  const broken = calls.filter(([url]) => url === base + "broken.part1").length;
  const failure = await T.fetchRecovered(base + "broken.part1", { credentials: "same-origin" }).catch(error => error);
  assert.equal(failure.name, "TypeError");
  assert.match(failure.message, /HTTP 503/);
  assert.equal(calls.filter(([url]) => url === base + "broken.part1").length - broken, 4);
  assert.equal(calls.filter(([url]) => url === raw + "broken.part1").length, 4);
});

test("formatting helpers report real byte sizes and short waits", () => {
  assert.equal(R.formatBytes(0), "0 B");
  assert.equal(R.formatBytes(512), "512 B");
  assert.equal(R.formatBytes(1024), "1.0 KB");
  assert.equal(R.formatBytes(10240), "10 KB");
  assert.equal(R.formatBytes(1048576), "1.0 MB");
  assert.equal(R.formatSeconds(400), "<1 s");
  assert.equal(R.formatSeconds(1500), "1.5 s");
  assert.equal(R.formatSeconds(12000), "12 s");
  assert.equal(R.createPanel(null), null);
  assert.equal(R.createPanel({}), null);
});
