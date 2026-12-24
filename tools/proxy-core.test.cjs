const assert = require("node:assert/strict");
const test = require("node:test");
const core = require("../proxy-core.js");
const catalog = require("../proxy-destinations.js");

const destinations = catalog.destinations;
const jsdelivr = catalog.byId.get("jsdelivr");

test("URL checks match the gateway rules and explain each refusal", () => {
  const good = core.checkUrl("https://cdn.jsdelivr.net/gh/user/game@1.0/script.js?v=2", catalog);
  assert.equal(good.ok, true);
  assert.equal(good.destination.id, "jsdelivr");
  assert.equal(good.ext, "js");

  const failures = [
    ["http://cdn.jsdelivr.net/x.js", "https_only"],
    ["https://user:pass@cdn.jsdelivr.net/x.js", "no_credentials"],
    ["https://cdn.jsdelivr.net:8443/x.js", "bad_port"],
    ["https://evil.test/x.js", "host_not_allowed"],
    ["https://localhost/x.js", "host_not_allowed"],
    ["https://cdn.jsdelivr.net/page.html", "resource_not_allowed"],
    ["https://cdn.jsdelivr.net/icon.svg", "resource_not_allowed"],
    ["https://cdn.jsdelivr.net/%2e%2e/x.js", "bad_path"],
    ["https://cdn.jsdelivr.net/no-extension", "resource_not_allowed"],
    ["not a url", "bad_url"],
    ["", "bad_url"],
    [null, "bad_url"]
  ];
  for (const [raw, code] of failures) {
    const check = core.checkUrl(raw, catalog);
    assert.equal(check.ok, false, String(raw));
    assert.equal(check.error, code, String(raw));
    assert.equal(check.explanation.code, code);
    assert.ok(check.explanation.title.length > 2);
    assert.ok(check.explanation.text.length > 20);
  }
  // Every approved destination has a working probe file URL, including both githack CDNs.
  for (const destination of destinations) {
    assert.ok(destination.probe, `${destination.id} needs a probe file`);
    const probe = new URL(destination.probe);
    assert.equal(probe.protocol, "https:");
    assert.equal(probe.hostname, destination.host);
    assert.equal(probe.username || probe.password || probe.port || "", "");
  }
});

test("error explanations cover every gateway error code and include dynamic details", () => {
  for (const code of ["bad_url", "https_only", "no_credentials", "bad_port", "host_not_allowed", "bad_path", "resource_not_allowed", "method_not_allowed", "cross_site_blocked", "rate_limited", "proxy_disabled", "gateway_unavailable", "upstream_unreachable", "upstream_timeout", "upstream_failed", "upstream_status", "bad_redirect", "redirect_blocked", "too_many_redirects", "type_not_allowed", "too_large", "network_error", "timeout", "empty_response"]) {
    const info = core.explainError(code);
    assert.equal(info.code, code);
    assert.ok(info.title && info.meaning && info.action && info.text, code);
  }
  assert.match(core.explainError("upstream_status", { upstreamStatus: 404 }).meaning, /404/);
  assert.match(core.explainError("too_large", { maxMb: 4 }).meaning, /4 MB/);
  assert.match(core.explainError("rate_limited", { retryAfter: 30 }).meaning, /30 seconds/);
  assert.equal(core.explainError("made_up_code").code, "unknown");
});

test("formatters stay short and readable", () => {
  assert.equal(core.formatMs(0), "0 ms");
  assert.equal(core.formatMs(850), "850 ms");
  assert.equal(core.formatMs(1250), "1.25 s");
  assert.equal(core.formatMs(NaN), "—");
  assert.equal(core.formatBytes(512), "512 B");
  assert.equal(core.formatBytes(1536), "1.5 KB");
  assert.equal(core.formatBytes(2.5 * 1048576), "2.5 MB");
  assert.equal(core.formatRelative(0, 1000), "Never");
  assert.equal(core.formatRelative(1000, 1100), "Just now");
  assert.equal(core.formatRelative(1000, 65000), "1 min ago");
});

test("state normalisation drops corrupt data and unknown hosts", () => {
  const empty = core.normalizeState(null);
  assert.equal(empty.version, 1);
  assert.deepEqual(empty.probes, {});
  const dirty = core.normalizeState({
    probes: { jsdelivr: { ok: true, verified: true, ms: 100, checkedAt: 1000 }, "../bad": { ok: true }, x: "nope" },
    cooldowns: { jsdelivr: { until: 5000, reason: "failed" }, "evil.test/path": { until: 5000 }, gateway: { until: 9000, reason: "network_error" } },
    lastSuccess: { jsdelivr: 1000, "../bad": 2 },
    runtime: { proxyOk: 2, fallbacks: "x", recent: [{ event: "fallback", host: "cdn.jsdelivr.net", at: 5 }, { event: "other", host: "x" }, null] }
  });
  assert.deepEqual(Object.keys(dirty.probes), ["jsdelivr"]);
  assert.equal(dirty.probes.jsdelivr.verified, true);
  assert.equal(dirty.probes.jsdelivr.checkedAt, 1000);
  assert.deepEqual(Object.keys(dirty.cooldowns).sort(), ["gateway", "jsdelivr"]);
  assert.equal(dirty.lastSuccess.jsdelivr, 1000);
  assert.equal(dirty.runtime.proxyOk, 2);
  assert.equal(dirty.runtime.fallbacks, 0);
  assert.equal(dirty.runtime.recent.length, 1);
});

test("only a verified real file result counts as Working and records last success", () => {
  const now = 10_000;
  let state = core.emptyState();
  const destination = jsdelivr;

  // A gateway reply with an unverified direct check is not working.
  state = core.recordProbe(state, { id: destination.id, ok: true, verified: false, status: 0, ms: 120, checkedAt: now, note: "Direct host reachable" }, now);
  let view = core.destinationView(state, destination, now);
  assert.equal(view.status, "unverified");
  assert.notEqual(view.label, "Working");
  assert.match(view.label, /Not verified/);
  assert.equal(view.lastSuccessAt, 0);
  assert.equal(core.cooldownRemaining(state, destination.id, now), 0);

  // Verified file data is working and saves the time.
  state = core.recordProbe(state, { id: destination.id, ok: true, verified: true, status: 200, ms: 142, bytes: 2048, type: "application/javascript", checkedAt: now }, now);
  view = core.destinationView(state, destination, now);
  assert.equal(view.status, "working");
  assert.equal(view.label, "Working · 142 ms");
  assert.equal(view.lastSuccessAt, now);
  assert.match(view.detail, /application\/javascript/);
  assert.match(view.detail, /2\.0 KB/);

  // A failed test starts a cooldown, keeps the old last-success time and does not claim Working.
  state = core.recordProbe(state, { id: destination.id, ok: false, verified: false, status: 504, ms: 7000, checkedAt: now + 1000, error: "upstream_timeout" }, now + 1000);
  view = core.destinationView(state, destination, now + 1000);
  assert.equal(view.status, "cooldown");
  assert.match(view.label, /Retry in 60 s/);
  assert.equal(view.lastSuccessAt, now);
  assert.equal(core.cooldownRemaining(state, destination.id, now + 61_000), 0, "cooldown expires");
  const limited = core.recordProbe(state, { id: destination.id, ok: false, verified: false, status: 429, ms: 0, checkedAt: now + 62_000, error: "rate_limited", retryAfterSeconds: 25 }, now + 62_000);
  assert.equal(core.cooldownRemaining(limited, destination.id, now + 62_000), 25_000, "rate limit uses the server Retry-After time");
  view = core.destinationView(state, destination, now + 61_000);
  assert.equal(view.status, "failed");
  assert.equal(view.code, "upstream_timeout");
  assert.match(view.detail, /took longer/);

  // A later verified result clears the cooldown and updates last success.
  state = core.recordProbe(state, { id: destination.id, ok: true, verified: true, status: 200, ms: 80, bytes: 100, type: "application/json", checkedAt: now + 70_000 }, now + 70_000);
  view = core.destinationView(state, destination, now + 70_000);
  assert.equal(view.status, "working");
  assert.equal(view.lastSuccessAt, now + 70_000);
  assert.equal(core.cooldownRemaining(state, destination.id, now + 70_000), 0);

  // A destination without a test file stays untested.
  const noProbe = { ...destination, id: "noprobe", probe: null };
  assert.equal(core.destinationView(state, noProbe, now).status, "untested");
  assert.equal(core.destinationView(state, noProbe, now).label, "No test file");

  assert.equal(core.summarizeDestinations(state, [destination, noProbe], now + 70_000).working, 1);
  assert.equal(core.summarizeDestinations(state, [destination, noProbe], now + 70_000).untested, 1);
});

test("routing pauses when the gateway is stale, offline, cooling down or a host just fell back", () => {
  const now = 50_000;
  let state = core.emptyState();
  const host = "cdn.jsdelivr.net";
  const freshGateway = { ok: true, checked: true, at: now - 1000 };
  assert.equal(core.canRouteHost(state, freshGateway, host, now), true);
  assert.equal(core.canRouteHost(state, { ok: false, checked: true, at: now }, host, now), false);
  assert.equal(core.canRouteHost(state, { ok: true, checked: false, at: 0 }, host, now), false);
  assert.equal(core.canRouteHost(state, { ok: true, checked: true, at: now - core.ROUTING_STALE_MS - 1 }, host, now), false);

  // A real fallback starts a cooldown for the host and records the event.
  state = core.noteRuntimeEvent(state, { event: "fallback", host }, now);
  assert.equal(state.runtime.fallbacks, 1);
  assert.equal(core.cooldownRemaining(state, host, now), core.FALLBACK_COOLDOWN_MS);
  assert.equal(core.canRouteHost(state, freshGateway, host, now), false);
  assert.equal(core.canRouteHost(state, freshGateway, host, now + core.FALLBACK_COOLDOWN_MS + 1), true);

  // A later proxied file load clears the host cooldown and saves last success.
  state = core.noteRuntimeEvent(state, { event: "proxy-ok", host }, now + 10_000);
  assert.equal(state.runtime.proxyOk, 1);
  assert.equal(state.lastSuccess[host], now + 10_000);
  assert.equal(core.cooldownRemaining(state, host, now + 10_000), 0);
  assert.equal(state.runtime.recent.length, 2);
  assert.equal(state.runtime.lastFallback.host, host);
  assert.equal(state.runtime.lastOk.host, host);

  // Unknown or malformed events are ignored.
  const before = JSON.stringify(state);
  state = core.noteRuntimeEvent(state, { event: "fallback", host: "https://evil.test/path?key=secret" }, now);
  state = core.noteRuntimeEvent(state, { event: "other", host }, now);
  assert.equal(JSON.stringify(state), before);

  // Gateway failure starts a short gateway cooldown.
  let gatewayState = core.recordGatewayCheck(core.emptyState(), { ok: false, checked: true, error: "network_error" }, now);
  assert.equal(core.cooldownRemaining(gatewayState, "gateway", now), core.GATEWAY_COOLDOWN_MS);
  assert.equal(core.canRouteHost(gatewayState, freshGateway, host, now), false);
  gatewayState = core.recordGatewayCheck(gatewayState, { ok: true, checked: true, ms: 45 }, now + 40_000);
  assert.equal(gatewayState.lastGatewayOkAt, now + 40_000);
  assert.equal(gatewayState.lastGatewayMs, 45);
  assert.equal(gatewayState.lastSuccess.gateway, now + 40_000);
  assert.equal(core.cooldownRemaining(gatewayState, "gateway", now + 40_000), 0);
});

test("diagnostic report is copyable, accurate and free of private data", () => {
  const now = 1_700_000_000_000;
  let state = core.emptyState();
  state = core.recordProbe(state, { id: "jsdelivr", ok: true, verified: true, status: 200, ms: 123, bytes: 2048, type: "application/javascript", checkedAt: now - 5000 }, now - 5000);
  state = core.recordProbe(state, { id: "github-raw", ok: false, verified: false, status: 0, ms: 250, checkedAt: now - 4000, error: "upstream_timeout" }, now - 4000);
  state = core.noteRuntimeEvent(state, { event: "fallback", host: "raw.githubusercontent.com" }, now - 3000);
  state = core.noteRuntimeEvent(state, { event: "proxy-ok", host: "cdn.jsdelivr.net" }, now - 2000);
  const report = core.buildDiagnostics({
    state,
    destinations,
    gateway: { checked: true, ok: true, at: now - 1000, ms: 88, error: "", policy: { maxFileMb: 8, timeoutSeconds: 7.5, redirects: 2, perIpPerMinute: 90, probesPerIpPerMinute: 12, methods: ["GET", "HEAD"] }, preference: true },
    now,
    page: "https://turbogames.vercel.app/",
    userAgent: "TestBrowser/1.0",
    online: true
  });
  for (const expected of [
    "TurboGames Proxy Diagnostic Report",
    `Generated: ${new Date(now).toISOString()}`,
    "Page: https://turbogames.vercel.app/",
    "Network: online",
    "Browser: TestBrowser/1.0",
    "Saved preference: proxy routing on, direct fallback ready",
    "Gateway status: online",
    "Gateway response: 88 ms",
    "Last gateway success:",
    "Limits: 8 MB per file, 7.5 s per request, 2 redirects, 90 file requests per minute, 12 tests per minute",
    "Proxied game files that loaded: 1",
    "Direct fallbacks after a proxy failure: 1",
    "jsDelivr (cdn.jsdelivr.net): Working · 123 ms",
    "HTTP 200",
    "application/javascript",
    "code upstream_timeout",
    "RawCDN (rawcdn.githack.com)",
    "BB CDN (bbcdn.githack.com)",
    "direct fallback used for raw.githubusercontent.com",
    "proxied file loaded for cdn.jsdelivr.net"
  ]) {
    assert.ok(report.includes(expected), `report should include: ${expected}`);
  }
  assert.equal(report.includes("127.0.0.1"), false);
  assert.equal(report.includes("secret"), false);
  assert.equal(report.includes("cookie="), false);
  // A destination whose only result was unverified must not be listed as Working.
  const unverified = core.recordProbe(core.emptyState(), { id: "unpkg", ok: true, verified: false, status: 0, ms: 90, checkedAt: now }, now);
  const report2 = core.buildDiagnostics({ state: unverified, destinations, gateway: { checked: true, ok: false, at: now, error: "network_error" }, now, online: false });
  const unpkgLine = report2.split("\n").find(line => line.startsWith("- unpkg"));
  assert.ok(unpkgLine.includes("Not verified"));
  assert.equal(unpkgLine.includes("Working"), false);
  assert.match(report2, /Gateway status: unavailable/);
  assert.match(report2, /Network: offline/);
});
