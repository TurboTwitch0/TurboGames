"use strict";

// TurboGames proxy gateway.
// A small, allowlisted relay for game resources that the site itself uses.
// It is not an open proxy: only exact HTTPS hosts in proxy-destinations.js
// can be reached, with no credentials, no cookies and strict size/time limits.

const { destinations, byHost, byId } = require("../proxy-destinations.js");

const MAX_REDIRECTS = 2;
const UPSTREAM_TIMEOUT_MS = 8000;
const RATE_LIMIT = 240;
const RATE_WINDOW_MS = 60 * 1000;
const ALLOWED_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const ALLOWED_TYPES = [
  /^text\//i,
  /^application\/(?:javascript|ecmascript|json|xml|xhtml\+xml|wasm|octet-stream|x-www-form-urlencoded)/i,
  /^image\//i,
  /^audio\//i,
  /^video\//i,
  /^font\//i,
  /^application\/vnd\.ms-fontobject/i,
  /^application\/font-woff/i,
  /^model\/gltf/i
];
const FORWARD_REQUEST_HEADERS = ["accept", "accept-language", "range", "if-none-match", "if-modified-since"];
const STRIP_RESPONSE_HEADERS = new Set([
  "set-cookie", "set-cookie2", "content-encoding", "content-length", "transfer-encoding",
  "connection", "keep-alive", "proxy-authenticate", "trailer", "upgrade",
  "content-security-policy", "content-security-policy-report-only", "strict-transport-security",
  "public-key-pins", "alt-svc", "server", "via", "report-to", "nel"
]);
const RATE = new Map();

const isAllowedType = value => {
  if (!value) return false;
  const type = String(value).split(";")[0].trim();
  return ALLOWED_TYPES.some(pattern => pattern.test(type));
};

const clampLimit = destination => Math.min(destination.limitMb || 8, 16) * 1024 * 1024;

// Accept only an absolute HTTPS URL on an approved host. URL parsing also
// normalises dot segments. Userinfo, custom ports and odd protocols fail.
function validateTarget(raw) {
  if (typeof raw !== "string" || raw.length < 10 || raw.length > 4096) {
    return { error: "bad_url", message: "Provide one https URL in the url parameter." };
  }
  let url;
  try { url = new URL(raw); }
  catch { return { error: "bad_url", message: "That URL is not valid." }; }
  if (url.protocol !== "https:") return { error: "https_only", message: "Only https URLs are supported." };
  if (url.username || url.password) return { error: "no_credentials", message: "URLs with usernames or passwords are not allowed." };
  if (url.port && url.port !== "443") return { error: "bad_port", message: "Only the standard https port is allowed." };
  const host = url.hostname.toLowerCase();
  const destination = byHost.get(host);
  if (!destination) {
    return { error: "host_not_allowed", message: "This host is not on the approved destination list.", host };
  }
  if (/%2e%2e|%2f|%5c/i.test(url.pathname)) {
    return { error: "bad_path", message: "That path is not allowed." };
  }
  return { destination, url, host };
}

function clientIp(req) {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded) return forwarded.split(",")[0].trim();
  return req.headers?.["x-real-ip"] || req.socket?.remoteAddress || "unknown";
}

function overRateLimit(ip) {
  const now = Date.now();
  let entry = RATE.get(ip);
  if (!entry || entry.reset <= now) {
    entry = { count: 0, reset: now + RATE_WINDOW_MS };
    RATE.set(ip, entry);
    if (RATE.size > 5000) {
      for (const [key, value] of RATE) if (value.reset <= now) RATE.delete(key);
    }
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT;
}

function sendJson(res, status, body, cache = "no-store") {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Length", Buffer.byteLength(payload));
  res.setHeader("Cache-Control", cache);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.end(payload);
}

function corsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Range, If-None-Match, If-Modified-Since");
  res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges, Content-Type, X-Turbo-Proxy");
  res.setHeader("Access-Control-Max-Age", "86400");
}

async function readLimited(response, maxBytes) {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared && declared > maxBytes) return { oversized: true };
  if (!response.body?.getReader) {
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length > maxBytes ? { oversized: true } : { buffer };
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { oversized: true };
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try { reader.releaseLock(); } catch { /* already released */ }
  }
  return { buffer: Buffer.concat(chunks, total) };
}

async function upstreamFetch(initial, req, destination) {
  let target = initial;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    let response;
    try {
      const headers = { "user-agent": "TurboGames-Proxy/1.0 (+https://turbogames.vercel.app)" };
      for (const name of FORWARD_REQUEST_HEADERS) {
        const value = req.headers?.[name];
        if (typeof value === "string" && value.length < 512) headers[name] = value;
      }
      if (headers.range && !/^bytes=\d{0,12}-\d{0,12}$/.test(headers.range)) delete headers.range;
      response = await fetch(target.href, {
        method: req.method === "HEAD" ? "HEAD" : "GET",
        headers,
        redirect: "manual",
        signal: controller.signal
      });
    } finally {
      // The response body keeps its own stream after fetch resolves; only
      // clear the timer after the body is consumed or aborted below.
    }
    if (response.status >= 300 && response.status < 400) {
      clearTimeout(timer);
      const location = response.headers.get("location");
      response.body?.cancel().catch(() => {});
      if (!location) return { error: "bad_redirect", message: "The origin sent an invalid redirect." };
      let next;
      try { next = new URL(location, target); } catch { return { error: "bad_redirect", message: "The origin sent an invalid redirect." }; }
      const check = validateTarget(next.href);
      if (check.error) return { error: "redirect_blocked", message: "The origin tried to redirect to a host that is not approved." };
      target = check.url;
      continue;
    }
    return { response, timer, finalUrl: target.href };
  }
  return { error: "too_many_redirects", message: "The origin redirected too many times." };
}

async function probe(destination) {
  if (!destination.probe) return { id: destination.id, ok: null, status: 0, ms: 0, note: "No test file" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  const started = Date.now();
  try {
    const response = await fetch(destination.probe, {
      method: "HEAD",
      redirect: "manual",
      signal: controller.signal,
      headers: { "user-agent": "TurboGames-Proxy/1.0" }
    });
    response.body?.cancel().catch(() => {});
    const ok = response.status >= 200 && response.status < 400;
    return { id: destination.id, ok, status: response.status, ms: Date.now() - started };
  } catch (error) {
    return { id: destination.id, ok: false, status: 0, ms: Date.now() - started, note: error.name === "AbortError" ? "Timeout" : "Connection failed" };
  } finally {
    clearTimeout(timer);
  }
}

function publicList() {
  return destinations.map(destination => ({
    id: destination.id,
    name: destination.name,
    host: destination.host,
    purpose: destination.purpose,
    probe: Boolean(destination.probe),
    limitMb: Math.min(destination.limitMb || 8, 16)
  }));
}

async function handler(req, res) {
  corsHeaders(res);
  res.setHeader("X-Turbo-Proxy", "1");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");

  if (!ALLOWED_METHODS.has(req.method)) {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    return sendJson(res, 405, { error: "method_not_allowed", message: "Only GET, HEAD and OPTIONS are supported." });
  }
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Content-Length", "0");
    res.end();
    return;
  }
  if (!req.url) return sendJson(res, 400, { error: "bad_request", message: "Missing request URL." });
  let requestUrl;
  try { requestUrl = new URL(req.url, "https://proxy.local"); }
  catch { return sendJson(res, 400, { error: "bad_request", message: "Invalid request." }); }
  const params = requestUrl.searchParams;

  // The destination list is public metadata and needs no rate budget.
  if (params.get("list") === "1") {
    return sendJson(res, 200, {
      service: "TurboGames Proxy Gateway",
      version: 1,
      allowlistOnly: true,
      destinations: publicList()
    }, "public, max-age=300, s-maxage=600");
  }

  if (overRateLimit(clientIp(req))) {
    res.setHeader("Retry-After", "60");
    return sendJson(res, 429, { error: "rate_limited", message: "Too many proxy requests. Try again in a minute." });
  }

  const check = params.get("check");
  if (check) {
    if (check === "all") {
      const results = await Promise.all(destinations.map(destination => probe(destination)));
      return sendJson(res, 200, { ok: results.every(result => result.ok !== false), results, checkedAt: new Date().toISOString() }, "no-store");
    }
    const destination = byId.get(check);
    if (!destination) return sendJson(res, 404, { error: "unknown_destination", message: "That destination is not on the approved list." });
    const result = await probe(destination);
    return sendJson(res, 200, { ok: result.ok !== false, result, checkedAt: new Date().toISOString() }, "no-store");
  }

  const raw = params.get("url");
  const checked = validateTarget(raw);
  if (checked.error) {
    const status = checked.error === "host_not_allowed" || checked.error === "bad_path" ? 403 : 400;
    return sendJson(res, status, { error: checked.error, message: checked.message });
  }
  const { destination, url } = checked;

  let upstream;
  try {
    upstream = await upstreamFetch(url, req, destination);
  } catch (error) {
    return sendJson(res, 502, { error: "upstream_unreachable", message: error.name === "AbortError" ? "The destination took too long to answer." : "The destination could not be reached." });
  }
  if (upstream.error) return sendJson(res, 502, { error: upstream.error, message: upstream.message });

  const { response, timer, finalUrl } = upstream;
  const clearTimer = () => clearTimeout(timer);
  try {
    if (![200, 206, 304, 404, 410, 416].includes(response.status)) {
      response.body?.cancel().catch(() => {});
      return sendJson(res, 502, { error: "upstream_status", message: `The destination answered with HTTP ${response.status}.`, upstreamStatus: response.status });
    }
    const maxBytes = clampLimit(destination);
    const type = response.headers.get("content-type") || "application/octet-stream";
    if (response.status !== 304 && response.status !== 404 && response.status !== 410 && !isAllowedType(type)) {
      response.body?.cancel().catch(() => {});
      return sendJson(res, 415, { error: "type_not_allowed", message: "The destination returned a file type that is not supported." });
    }
    res.setHeader("Content-Type", type);
    for (const [name, value] of response.headers) {
      if (STRIP_RESPONSE_HEADERS.has(name.toLowerCase())) continue;
      if (name.toLowerCase() === "location") continue;
      try { res.setHeader(name, value); } catch { /* skip invalid upstream header */ }
    }
    res.setHeader("X-Turbo-Proxy", "1");
    res.setHeader("X-Turbo-Proxy-Destination", destination.id);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (response.status === 200) {
      res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
    } else if (response.status === 206 || response.status === 304) {
      res.setHeader("Cache-Control", "public, max-age=600");
    }

    if (req.method === "HEAD" || response.status === 304 || response.status === 404 || response.status === 410) {
      response.body?.cancel().catch(() => {});
      res.statusCode = response.status === 304 ? 304 : response.status;
      if (req.method !== "HEAD") res.end();
      else {
        const length = response.headers.get("content-length");
        if (length && /^\d{1,12}$/.test(length)) res.setHeader("Content-Length", length);
        res.end();
      }
      return;
    }
    if (response.status === 416) {
      response.body?.cancel().catch(() => {});
      res.statusCode = 416;
      res.end();
      return;
    }
    const { buffer, oversized } = await readLimited(response, maxBytes);
    if (oversized) {
      return sendJson(res, 413, { error: "too_large", message: `The file is larger than the ${Math.round(maxBytes / 1048576)} MB proxy limit.`, finalUrl });
    }
    res.statusCode = response.status;
    res.setHeader("Content-Length", String(buffer.length));
    res.end(buffer);
  } catch (error) {
    if (!res.headersSent) {
      sendJson(res, 502, { error: "upstream_failed", message: error.name === "AbortError" ? "The destination took too long to answer." : "The destination stopped sending data." });
    } else {
      res.end();
    }
  } finally {
    clearTimer();
  }
}

module.exports = handler;
module.exports._internal = { validateTarget, isAllowedType, publicList, destinations };
