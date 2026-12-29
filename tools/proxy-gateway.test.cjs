const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const { createHandler } = require("../api/proxy.js")._internal;

// Controlled local fixtures. The gateway still validates HTTPS fixture.test URLs
// and redirects; only the outbound fetch is mapped to a loopback HTTP server.
const fixtureState = { failProbe: false };

function startServer(server) {
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}
function stopServer(server) {
  return new Promise(resolve => server.close(() => resolve()));
}
function request(port, path, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method, headers }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end();
  });
}

function startFixture() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://fixture.test");
    const path = url.pathname;
    const send = (status, type, body, extra = {}) => {
      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body || ""));
      res.writeHead(status, { "Content-Type": type, "Content-Length": buffer.length, ...extra });
      res.end(req.method === "HEAD" ? undefined : buffer);
    };
    if (path === "/unreachable.js") { req.socket.destroy(); return; }
    if (path === "/ok.js") return send(200, "application/javascript; charset=utf-8", "window.__fixtureRuns=(window.__fixtureRuns||0)+1;");
    if (path === "/probe.js") { if (fixtureState.failProbe) return send(503, "text/plain", "down"); return send(200, "application/javascript", "/* probe ok */"); }
    if (path === "/style.css") return send(200, "text/css", "body{color:red}");
    if (path === "/page.html") return send(200, "text/html", "<!doctype html><script>window.parentPwned=1</script>");
    if (path === "/icon.svg") return send(200, "image/svg+xml", "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
    if (path === "/html-as-js.js") return send(200, "text/html", "<!doctype html><script>alert(1)</script>");
    if (path === "/svg-as-js.js") return send(200, "image/svg+xml", "<svg onload=alert(1)>");
    if (path === "/notfound.js") return send(404, "application/javascript", "missing");
    if (path === "/error503.js") return send(503, "text/plain", "busy");
    if (path === "/slow.js") { setTimeout(() => send(200, "application/javascript", "slow();"), 500); return; }
    if (path === "/slowbody.js") {
      res.writeHead(200, { "Content-Type": "application/javascript", "Content-Length": "100" });
      res.write("var a=1;");
      setTimeout(() => { if (!res.destroyed) res.end("var b=2;"); }, 500);
      return;
    }
    if (path === "/big-declared.js") {
      const body = "x".repeat(50000);
      res.writeHead(200, { "Content-Type": "application/javascript", "Content-Length": body.length });
      res.end(req.method === "HEAD" ? undefined : body);
      return;
    }
    if (path === "/big-stream.js") {
      res.writeHead(200, { "Content-Type": "application/javascript", "Transfer-Encoding": "chunked" });
      if (req.method === "HEAD") { res.end(); return; }
      let count = 0;
      const chunk = "y".repeat(4096);
      const timer = setInterval(() => {
        if (res.destroyed) { clearInterval(timer); return; }
        res.write(chunk);
        count += chunk.length;
        if (count >= 40960) { clearInterval(timer); res.end(); }
      }, 5);
      return;
    }
    if (path === "/leak-headers.js") {
      return send(200, "application/javascript", "ok();", {
        "Set-Cookie": "session=secret; Path=/",
        "Access-Control-Allow-Origin": "https://evil.test",
        "Access-Control-Allow-Credentials": "true",
        "X-Frame-Options": "ALLOWALL",
        "Content-Security-Policy": "script-src https://evil.test",
        "Server": "fixture-secret-server",
        "Cache-Control": "no-store"
      });
    }
    if (path === "/bb-redirect.js") { res.writeHead(302, { Location: "https://bitbucket.org/user/repo/raw/HEAD/ok.js" }); res.end(); return; }
    if (path === "/bb-redirect-active.js") { res.writeHead(302, { Location: "https://bitbucket.org/user/repo/raw/HEAD/page.html" }); res.end(); return; }
    if (path === "/bb-probe.js") { res.writeHead(302, { Location: "https://bitbucket.org/user/repo/raw/HEAD/probe.js" }); res.end(); return; }
    if (path === "/redirect-ok.js") { res.writeHead(302, { Location: "https://fixture.test/ok.js" }); res.end(); return; }
    if (path === "/redirect-http.js") { res.writeHead(302, { Location: "http://fixture.test/ok.js" }); res.end(); return; }
    if (path === "/redirect-badhost.js") { res.writeHead(302, { Location: "https://evil.test/ok.js" }); res.end(); return; }
    if (path === "/redirect-private.js") { res.writeHead(302, { Location: "https://127.0.0.1/ok.js" }); res.end(); return; }
    if (path === "/redirect-active.js") { res.writeHead(302, { Location: "https://fixture.test/page.html" }); res.end(); return; }
    if (path === "/redirect-svg.js") { res.writeHead(302, { Location: "https://fixture.test/icon.svg" }); res.end(); return; }
    if (path === "/redirect-loop.js") { res.writeHead(302, { Location: "https://fixture.test/redirect-loop.js" }); res.end(); return; }
    if (path === "/redirect-many1.js") { res.writeHead(302, { Location: "https://fixture.test/redirect-many2.js" }); res.end(); return; }
    if (path === "/redirect-many2.js") { res.writeHead(302, { Location: "https://fixture.test/redirect-many3.js" }); res.end(); return; }
    if (path === "/redirect-many3.js") { res.writeHead(302, { Location: "https://fixture.test/ok.js" }); res.end(); return; }
    if (path === "/probe-html.js") return send(200, "text/html", "<!doctype html><title>not a game file</title>");
    if (path === "/probe-404.js") return send(404, "application/javascript", "missing");
    if (path === "/probe-empty.js") return send(200, "application/javascript", "");
    if (path === "/probe-big.js") return send(200, "application/javascript", "z".repeat(200000));
    if (path === "/probe-slow.js") { setTimeout(() => send(200, "application/javascript", "slow probe"), 500); return; }
    send(404, "text/plain", "no fixture");
  });
  return startServer(server).then(port => ({ server, port }));
}

const testDestinations = [
  { id: "fixture", name: "Fixture", host: "fixture.test", purpose: "Allowed test files", probe: "https://fixture.test/probe.js", limitMb: 0.01, extensions: ["js", "css", "json"] },
  { id: "fixture-badprobe", name: "Bad Type Probe", host: "badprobe.test", purpose: "Probe returns HTML", probe: "https://badprobe.test/probe-html.js", limitMb: 0.01, extensions: ["js"] },
  { id: "fixture-missingprobe", name: "Missing Probe", host: "missingprobe.test", purpose: "Probe returns 404", probe: "https://missingprobe.test/probe-404.js", limitMb: 0.01, extensions: ["js"] },
  { id: "fixture-emptyprobe", name: "Empty Probe", host: "emptyprobe.test", purpose: "Probe returns no bytes", probe: "https://emptyprobe.test/probe-empty.js", limitMb: 0.01, extensions: ["js"] },
  { id: "fixture-bigprobe", name: "Big Probe", host: "bigprobe.test", purpose: "Probe returns a large file", probe: "https://bigprobe.test/probe-big.js", limitMb: 0.01, extensions: ["js"] },
  { id: "fixture-slowprobe", name: "Slow Probe", host: "slowprobe.test", purpose: "Probe times out", probe: "https://slowprobe.test/probe-slow.js", limitMb: 0.01, extensions: ["js"] },
  { id: "fixture-noprobe", name: "No Probe", host: "noprobe.test", purpose: "No test file", probe: null, limitMb: 0.01, extensions: ["js"] }
];

async function setup(fixture, options = {}) {
  const handler = createHandler({
    destinations: options.destinations || testDestinations,
    extensions: ["js", "css", "json"],
    fetchImpl: (url, init) => {
      const target = String(url);
      if (target.startsWith("https://bitbucket.org/user/repo/raw/HEAD/")) {
        const path = target.slice("https://bitbucket.org/user/repo/raw/HEAD".length);
        return fetch(`http://127.0.0.1:${fixture.port}${path}`, init);
      }
      const match = target.match(/^https:\/\/([a-z0-9-]+\.test)(\/.*)$/);
      if (!match) return Promise.reject(new TypeError("Unexpected fixture host"));
      return fetch(`http://127.0.0.1:${fixture.port}${match[2]}`, init);
    },
    upstreamTimeoutMs: 250,
    probeTimeoutMs: 300,
    maxBodyBytes: 100000,
    probeMaxBytes: 4096,
    probeCacheMs: 60000,
    maxRedirects: 2,
    rateLimit: 200,
    checkLimit: 100,
    instanceLimit: 1000,
    instanceDailyLimit: 5000,
    ...options
  });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://proxy.local");
    if (url.pathname !== "/api/proxy") { res.writeHead(404); res.end("not found"); return; }
    req.url = url.pathname + url.search;
    Promise.resolve(handler(req, res)).catch(error => { res.writeHead(500); res.end(String(error)); });
  });
  const port = await startServer(server);
  return { handler, server, port };
}
const proxyPath = raw => `/api/proxy?url=${encodeURIComponent(raw)}`;

let fixture;
test.before(async () => {
  fixture = await startFixture();
  // Node loads its fetch implementation lazily. Verify the loopback fixture
  // before timing gateway requests so initialization on busy CI does not use
  // up the 250 ms reserved for the upstream and its response body.
  const probe = await fetch(`http://127.0.0.1:${fixture.port}/probe.js`);
  assert.equal(probe.status, 200);
  assert.equal(await probe.text(), "/* probe ok */");
});
test.after(async () => { await stopServer(fixture.server); });

test("target validation blocks schemes, credentials, ports, private hosts, bad paths and active files", async () => {
  const { server, port, handler } = await setup(fixture);
  try {
    const cases = [
      ["http://fixture.test/ok.js", "https_only", 400],
      ["https://user:pass@fixture.test/ok.js", "no_credentials", 400],
      ["https://fixture.test:8443/ok.js", "bad_port", 400],
      ["https://other.test/ok.js", "host_not_allowed", 403],
      ["https://127.0.0.1/ok.js", "host_not_allowed", 403],
      ["https://localhost/ok.js", "host_not_allowed", 403],
      ["https://[::1]/ok.js", "host_not_allowed", 403],
      ["https://169.254.169.254/latest/meta-data.json", "host_not_allowed", 403],
      ["https://fixture.test/page.html", "resource_not_allowed", 403],
      ["https://fixture.test/icon.svg", "resource_not_allowed", 403],
      ["https://fixture.test/movie.swf", "resource_not_allowed", 403],
      ["https://fixture.test/setup.exe", "resource_not_allowed", 403],
      ["https://fixture.test/%2e%2e/ok.js", "bad_path", 403],
      ["https://fixture.test/no-extension", "resource_not_allowed", 403],
      ["not a url", "bad_url", 400]
    ];
    for (const [raw, error, status] of cases) {
      const res = await request(port, proxyPath(raw));
      assert.equal(res.status, status, `${raw} status`);
      assert.equal(JSON.parse(res.body).error, error, `${raw} error`);
      assert.equal(res.headers["cache-control"], "no-store");
    }
    // Direct validation also rejects private literals and normalises nothing unsafe.
    assert.equal(handler.validateTarget("https://10.0.0.5/ok.js").error, "host_not_allowed");
    assert.equal(handler.validateTarget("https://fixture.test/ok.js?cache=1&b=2").destination.id, "fixture");
    assert.equal(handler.validateTarget("https://fixture.test/a\\b.js").error, "bad_path");
  } finally { await stopServer(server); }
});

test("allowed files keep safe headers, cache efficiently and drop origin headers", async () => {
  const { server, port } = await setup(fixture);
  try {
    const res = await request(port, proxyPath("https://fixture.test/ok.js?v=2"));
    assert.equal(res.status, 200);
    assert.match(res.body, /fixtureRuns/);
    assert.equal(res.headers["content-type"], "application/javascript");
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.equal(res.headers["content-security-policy"], "default-src 'none'; sandbox");
    assert.equal(res.headers["x-frame-options"], "DENY");
    assert.equal(res.headers["referrer-policy"], "no-referrer");
    assert.equal(res.headers["cross-origin-resource-policy"], "cross-origin");
    assert.equal(res.headers["x-turbo-proxy"], "1");
    assert.equal(res.headers["x-turbo-proxy-version"], "3");
    assert.equal(res.headers["x-turbo-proxy-destination"], "fixture");
    assert.equal(res.headers["access-control-allow-origin"], "*");
    assert.match(res.headers["cache-control"], /public, max-age=3600, s-maxage=86400/);
    assert.match(res.headers["vercel-cdn-cache-control"], /s-maxage=86400/);
    assert.equal(res.headers["set-cookie"], undefined);

    const leak = await request(port, proxyPath("https://fixture.test/leak-headers.js"));
    assert.equal(leak.status, 200);
    assert.equal(leak.headers["set-cookie"], undefined, "origin cookies must not pass");
    assert.equal(leak.headers["access-control-allow-origin"], "*", "origin CORS value must not pass");
    assert.equal(leak.headers["access-control-allow-credentials"], undefined);
    assert.equal(leak.headers["x-frame-options"], "DENY", "origin frame policy must not pass");
    assert.equal(leak.headers["content-security-policy"], "default-src 'none'; sandbox");
    assert.equal(leak.headers["server"], undefined);
    assert.match(leak.headers["cache-control"], /public/);

    const head = await request(port, proxyPath("https://fixture.test/ok.js"), { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.body, "");
    assert.equal(head.headers["content-type"], "application/javascript");
    assert.match(head.headers["cache-control"], /public/);

    const options = await request(port, "/api/proxy", { method: "OPTIONS" });
    assert.equal(options.status, 204);
    const post = await request(port, "/api/proxy", { method: "POST" });
    assert.equal(post.status, 405);
    assert.equal(JSON.parse(post.body).error, "method_not_allowed");
  } finally { await stopServer(server); }
});

test("redirects are followed only to approved public HTTPS game files", async () => {
  const { server, port } = await setup(fixture);
  try {
    const ok = await request(port, proxyPath("https://fixture.test/redirect-ok.js"));
    assert.equal(ok.status, 200);
    assert.match(ok.body, /fixtureRuns/);

    for (const [file, error] of [
      ["redirect-http.js", "redirect_blocked"],
      ["redirect-badhost.js", "redirect_blocked"],
      ["redirect-private.js", "redirect_blocked"],
      ["redirect-active.js", "redirect_blocked"],
      ["redirect-svg.js", "redirect_blocked"],
      ["redirect-loop.js", "bad_redirect"],
      ["redirect-many1.js", "too_many_redirects"]
    ]) {
      const res = await request(port, proxyPath(`https://fixture.test/${file}`));
      assert.equal(res.status, 502, `${file} status`);
      assert.equal(JSON.parse(res.body).error, error, `${file} error`);
      assert.equal(res.headers["cache-control"], "no-store");
    }
  } finally { await stopServer(server); }
});

test("bbcdn redirects follow only to public Bitbucket raw game files", async () => {
  const bbDestination = [{ id: "githack-bb", name: "BB CDN", host: "bb.test", purpose: "Test Bitbucket raw", probe: "https://bb.test/bb-probe.js", limitMb: 0.01, extensions: ["js"] }];
  const { server, port } = await setup(fixture, { destinations: bbDestination });
  try {
    const ok = await request(port, proxyPath("https://bb.test/bb-redirect.js"));
    assert.equal(ok.status, 200);
    assert.match(ok.body, /fixtureRuns/);
    const blocked = await request(port, proxyPath("https://bb.test/bb-redirect-active.js"));
    assert.equal(blocked.status, 502);
    assert.equal(JSON.parse(blocked.body).error, "redirect_blocked");
    const probe = JSON.parse((await request(port, "/api/proxy?check=githack-bb&fresh=1")).body);
    assert.equal(probe.result.ok, true);
    assert.equal(probe.result.verified, true);
  } finally { await stopServer(server); }
});

test("unreachable hosts, timeouts, error statuses and unsupported files give clear errors", async () => {
  const { server, port } = await setup(fixture);
  try {
    const unreachable = await request(port, proxyPath("https://fixture.test/unreachable.js"));
    assert.equal(unreachable.status, 502);
    assert.equal(JSON.parse(unreachable.body).error, "upstream_unreachable");

    const slow = await request(port, proxyPath("https://fixture.test/slow.js"));
    assert.equal(slow.status, 504);
    assert.equal(JSON.parse(slow.body).error, "upstream_timeout");

    const slowBody = await request(port, proxyPath("https://fixture.test/slowbody.js"));
    assert.equal(slowBody.status, 504);
    assert.equal(JSON.parse(slowBody.body).error, "upstream_timeout");

    const status = await request(port, proxyPath("https://fixture.test/error503.js"));
    assert.equal(status.status, 502);
    const statusBody = JSON.parse(status.body);
    assert.equal(statusBody.error, "upstream_status");
    assert.equal(statusBody.upstreamStatus, 503);

    const missing = await request(port, proxyPath("https://fixture.test/notfound.js"));
    assert.equal(missing.status, 404);
    assert.equal(missing.headers["cache-control"], "no-store");

    for (const file of ["html-as-js.js", "svg-as-js.js"]) {
      const res = await request(port, proxyPath(`https://fixture.test/${file}`));
      assert.equal(res.status, 415, `${file} status`);
      assert.equal(JSON.parse(res.body).error, "type_not_allowed");
      assert.equal(res.headers["cache-control"], "no-store");
    }
  } finally { await stopServer(server); }
});

test("oversized downloads are refused by declared length and by streaming size", async () => {
  const { server, port } = await setup(fixture);
  try {
    for (const file of ["big-declared.js", "big-stream.js"]) {
      const res = await request(port, proxyPath(`https://fixture.test/${file}`));
      assert.equal(res.status, 413, `${file} status`);
      const body = JSON.parse(res.body);
      assert.equal(body.error, "too_large", `${file} error`);
      assert.equal(res.headers["cache-control"], "no-store");
      assert.equal(res.headers["content-type"], "application/json; charset=utf-8");
    }
  } finally { await stopServer(server); }
});

test("rate limits return 429 with a Retry-After time and do not cache", async () => {
  const { server, port } = await setup(fixture, { rateLimit: 2, checkLimit: 1, instanceLimit: 100, instanceDailyLimit: 1000 });
  try {
    assert.equal((await request(port, proxyPath("https://fixture.test/ok.js"))).status, 200);
    assert.equal((await request(port, proxyPath("https://fixture.test/ok.js"))).status, 200);
    const limited = await request(port, proxyPath("https://fixture.test/ok.js"));
    assert.equal(limited.status, 429);
    const body = JSON.parse(limited.body);
    assert.equal(body.error, "rate_limited");
    assert.ok(Number(limited.headers["retry-after"]) >= 1);
    assert.equal(limited.headers["cache-control"], "no-store");

    const check1 = await request(port, "/api/proxy?check=fixture");
    assert.equal(check1.status, 200);
    const check2 = await request(port, "/api/proxy?check=fixture");
    assert.equal(check2.status, 429);
    assert.equal(JSON.parse(check2.body).error, "rate_limited");
  } finally { await stopServer(server); }
  const instance = await setup(fixture, { instanceLimit: 1, rateLimit: 100, checkLimit: 100 });
  try {
    assert.equal((await request(instance.port, proxyPath("https://fixture.test/ok.js"))).status, 200);
    const busy = await request(instance.port, proxyPath("https://fixture.test/ok.js"));
    assert.equal(busy.status, 429);
    assert.equal(JSON.parse(busy.body).error, "rate_limited");
  } finally { await stopServer(instance.server); }
});

test("probes report working only after verified file bytes, never from a gateway reply alone", async () => {
  const { server, port } = await setup(fixture);
  try {
    fixtureState.failProbe = false;
    const good = await request(port, "/api/proxy?check=fixture");
    assert.equal(good.status, 200);
    const goodBody = JSON.parse(good.body);
    assert.equal(goodBody.ok, true);
    assert.equal(goodBody.verified, true);
    assert.equal(goodBody.result.ok, true);
    assert.equal(goodBody.result.verified, true);
    assert.equal(goodBody.result.status, 200);
    assert.equal(goodBody.result.type, "application/javascript");
    assert.equal(goodBody.result.bytes, 14);
    assert.ok(goodBody.result.ms >= 0);
    assert.equal(goodBody.result.checkedAt > 0, true);
    assert.equal(goodBody.result.cached, undefined);
    assert.equal(goodBody.headers?.["cache-control"], undefined);
    assert.equal(good.headers["cache-control"], "no-store");

    const cached = await request(port, "/api/proxy?check=fixture");
    assert.equal(JSON.parse(cached.body).result.cached, true);
    fixtureState.failProbe = true;
    const fresh = await request(port, "/api/proxy?check=fixture&fresh=1");
    assert.equal(JSON.parse(fresh.body).result.ok, false);
    assert.equal(JSON.parse(fresh.body).result.verified, false);
    assert.equal(JSON.parse(fresh.body).result.error, "upstream_status");
    fixtureState.failProbe = false;

    const badType = await request(port, "/api/proxy?check=fixture-badprobe");
    const badTypeBody = JSON.parse(badType.body);
    assert.equal(badTypeBody.result.ok, false, "gateway answered, destination file is HTML, so it is not working");
    assert.equal(badTypeBody.result.verified, false);
    assert.equal(badTypeBody.result.error, "type_not_allowed");
    assert.equal(badTypeBody.ok, false);

    const missing = JSON.parse((await request(port, "/api/proxy?check=fixture-missingprobe")).body);
    assert.equal(missing.result.ok, false);
    assert.equal(missing.result.error, "upstream_status");
    assert.equal(missing.result.status, 404);

    const empty = JSON.parse((await request(port, "/api/proxy?check=fixture-emptyprobe")).body);
    assert.equal(empty.result.ok, false);
    assert.equal(empty.result.error, "empty_response");

    const big = JSON.parse((await request(port, "/api/proxy?check=fixture-bigprobe")).body);
    assert.equal(big.result.ok, true);
    assert.equal(big.result.verified, true);
    assert.equal(big.result.bytes, 4096, "large probe files are sampled and cancelled at the cap");

    const slow = JSON.parse((await request(port, "/api/proxy?check=fixture-slowprobe")).body);
    assert.equal(slow.result.ok, false);
    assert.equal(slow.result.error, "upstream_timeout");

    const noProbe = JSON.parse((await request(port, "/api/proxy?check=fixture-noprobe")).body);
    assert.equal(noProbe.result.ok, null);
    assert.equal(noProbe.result.verified, false);
    assert.equal(noProbe.result.note, "No test file");

    const all = JSON.parse((await request(port, "/api/proxy?check=all&fresh=1")).body);
    assert.equal(all.results.length, testDestinations.length);
    assert.equal(all.ok, false, "one failing destination makes the overall test false");
    const unknown = await request(port, "/api/proxy?check=unknown-id");
    assert.equal(unknown.status, 404);
  } finally { await stopServer(server); }
});

test("sandboxed game frame subresources are allowed while other sites and navigations are blocked", async () => {
  const { server, port } = await setup(fixture);
  try {
    const path = proxyPath("https://fixture.test/ok.js");
    const sandboxScript = await request(port, path, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "script" } });
    assert.equal(sandboxScript.status, 200, "sandboxed script tag");

    const sandboxFetch = await request(port, path, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty", origin: "null" } });
    assert.equal(sandboxFetch.status, 200, "sandboxed fetch");
    assert.equal(sandboxFetch.headers["access-control-allow-origin"], "*");

    for (const [name, headers] of [
      ["foreign fetch origin", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty", origin: "https://evil.test" }],
      ["foreign referer", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "script", referer: "https://evil.test/page" }],
      ["top-level navigation", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }],
      ["iframe document", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "iframe" }],
      ["foreign image", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "image", referer: "https://evil.test/" }],
      ["foreign origin without fetch metadata", { origin: "https://evil.test" }],
      ["foreign referer without fetch metadata", { referer: "https://evil.test/page" }]
    ]) {
      const res = await request(port, path, { headers });
      assert.equal(res.status, 403, name);
      assert.equal(JSON.parse(res.body).error, "cross_site_blocked", name);
      assert.equal(res.headers["cache-control"], "no-store");
    }

    const sameOrigin = await request(port, path, { headers: { "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty", referer: `http://127.0.0.1:${port}/` } });
    assert.equal(sameOrigin.status, 200);

    const crossCheck = await request(port, "/api/proxy?check=fixture", { headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty", origin: "null" } });
    assert.equal(crossCheck.status, 403, "destination tests stay same-origin only");
    const list = await request(port, "/api/proxy?list=1", { headers: { "sec-fetch-site": "cross-site" } });
    assert.equal(list.status, 200, "public metadata stays readable");
  } finally { await stopServer(server); }
});

test("list metadata exposes policy and approved destinations without probe URLs", async () => {
  const { server, port } = await setup(fixture);
  try {
    const res = await request(port, "/api/proxy?list=1");
    assert.equal(res.status, 200);
    assert.match(res.headers["cache-control"], /public, max-age=300, s-maxage=3600/);
    const data = JSON.parse(res.body);
    assert.equal(data.service, "TurboGames Proxy Gateway");
    assert.equal(data.version, 3);
    assert.equal(data.allowlistOnly, true);
    assert.equal(data.policy.allowlistOnly, true);
    assert.equal(data.policy.privateNetworkBlocked, true);
    assert.equal(data.policy.verifiedProbes, true);
    assert.equal(data.policy.maxFileMb, 0.1);
    assert.equal(data.policy.timeoutSeconds, 0.3);
    assert.equal(data.destinations.length, testDestinations.length);
    assert.equal(data.destinations.find(d => d.id === "fixture").probe, true);
    assert.equal(data.destinations.find(d => d.id === "fixture-noprobe").probe, false);
    assert.equal(res.body.includes("fixture.test/probe.js"), false, "probe file URLs are not exposed");
    const disabled = await setup(fixture, { env: { TURBO_PROXY_DISABLED: "1" } });
    try {
      const res2 = await request(disabled.port, proxyPath("https://fixture.test/ok.js"));
      assert.equal(res2.status, 503);
      assert.equal(JSON.parse(res2.body).error, "proxy_disabled");
      assert.equal((await request(disabled.port, "/api/proxy?list=1")).status, 200, "metadata still works when routing is switched off");
    } finally { await stopServer(disabled.server); }
  } finally { await stopServer(server); }
});
