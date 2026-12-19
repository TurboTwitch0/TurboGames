"use strict";

// TurboGames proxy gateway.
// A small, allowlisted relay for game resources that the site itself uses.
// It is not an open proxy: only exact HTTPS hosts in proxy-destinations.js
// and game-resource file types can be reached, with no credentials, no
// cookies, no active documents and strict size, time and usage limits.

const { destinations, byHost, byId, extensions } = require("../proxy-destinations.js");

const MAX_REDIRECTS = 2;
const UPSTREAM_TIMEOUT_MS = 7500;
const MAX_BODY_BYTES = 8 * 1024 * 1024; // hard ceiling for the price of one request
const RATE_LIMIT = 90; // proxy file requests per IP per minute
const CHECK_LIMIT = 12; // probe requests per IP per minute
const INSTANCE_LIMIT = 900; // all requests per warm instance per minute
const INSTANCE_DAILY_LIMIT = 12000; // all requests per warm instance per day
const RATE_WINDOW_MS = 60 * 1000;
const ALLOWED_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const SAFE_EXTENSIONS = new Set(extensions);
const ACTIVE_EXTENSIONS = new Set(["html", "htm", "xhtml", "xml", "xsl", "xslt", "svg", "swf", "pdf", "jsx", "tsx", "php", "asp", "aspx", "jsp", "cgi", "pl", "py", "sh", "exe", "dll", "bat", "cmd", "ps1", "msi", "jar", "hta"]);
const ALLOWED_TYPES = [
  /^text\/css(?:\s*;|$)/i,
  /^text\/javascript(?:\s*;|$)/i,
  /^text\/plain(?:\s*;|$)/i,
  /^application\/(?:javascript|ecmascript|x-javascript|json|wasm|x-font-ttf|x-font-opentype|vnd\.ms-fontobject|font-woff|zip|x-zip-compressed|x-7z-compressed)(?:\s*;|$)/i,
  /^application\/octet-stream(?:\s*;|$)/i,
  /^image\/(?:png|jpeg|gif|webp|avif|x-icon|bmp|vnd\.microsoft\.icon)(?:\s*;|$)/i,
  /^audio\/(?:mpeg|ogg|wav|x-wav|mp4|aac|flac|webm|opus)(?:\s*;|$)/i,
  /^video\/(?:mp4|webm|ogg|ogv|x-m4v)(?:\s*;|$)/i,
  /^font\/(?:woff|woff2|ttf|otf|sfnt)(?:\s*;|$)/i
];
const FORWARD_REQUEST_HEADERS = ["accept", "accept-language", "range", "if-none-match", "if-modified-since"];
// Only these upstream headers are copied. Everything else (cookies, CORS
// rules, frame options, content-disposition, server hints and so on) drops.
const FORWARD_RESPONSE_HEADERS = new Set(["content-type", "content-range", "accept-ranges", "etag", "last-modified"]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const RATE = new Map();
const INSTANCE = { minute: 0, day: 0, minuteAt: 0, dayAt: 0 };

const isAllowedType = value => {
  if (!value) return false;
  const type = String(value).split(";")[0].trim();
  return ALLOWED_TYPES.some(pattern => pattern.test(type));
};

const clampLimit = destination => Math.min(destination.limitMb || 8, 16) * 1024 * 1024;

function pathExtension(url) {
  const last = url.pathname.split("/").pop() || "";
  const dot = last.lastIndexOf(".");
  return dot > 0 ? last.slice(dot + 1).toLowerCase() : "";
}

// Accept only an absolute HTTPS URL on an approved host with an approved
// game-resource file extension. URL parsing also normalises dot segments.
// Userinfo, custom ports and odd protocols fail.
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
  if (/%2e%2e|%2f|%5c|%00/i.test(url.pathname)) {
    return { error: "bad_path", message: "That path is not allowed." };
  }
  const ext = pathExtension(url);
  if (!ext || ACTIVE_EXTENSIONS.has(ext) || !SAFE_EXTENSIONS.has(ext) || !(destination.extensions || []).includes(ext)) {
    return { error: "resource_not_allowed", message: "Only approved game-resource files can use the gateway." };
  }
  return { destination, url, host, ext };
}

function clientIp(req) {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded) return forwarded.split(",")[0].trim().slice(0, 64);
  return String(req.headers?.["x-real-ip"] || req.socket?.remoteAddress || "unknown").slice(0, 64);
}

function overLimit(ip, kind = "proxy") {
  const now = Date.now();
  if (now - INSTANCE.minuteAt >= RATE_WINDOW_MS) { INSTANCE.minuteAt = now; INSTANCE.minute = 0; }
  const dayKey = Math.floor(now / 86400000);
  if (INSTANCE.dayAt !== dayKey) { INSTANCE.dayAt = dayKey; INSTANCE.day = 0; }
  INSTANCE.minute += 1;
  INSTANCE.day += 1;
  if (INSTANCE.minute > INSTANCE_LIMIT || INSTANCE.day > INSTANCE_DAILY_LIMIT) return "instance";

  const key = `${kind}:${ip}`;
  let entry = RATE.get(key);
  if (!entry || entry.reset <= now) {
    entry = { count: 0, reset: now + RATE_WINDOW_MS };
    RATE.set(key, entry);
    if (RATE.size > 4000) {
      for (const [name, value] of RATE) if (value.reset <= now) RATE.delete(name);
      while (RATE.size > 4000) RATE.delete(RATE.keys().next().value);
    }
  }
  entry.count += 1;
  return entry.count > (kind === "check" ? CHECK_LIMIT : RATE_LIMIT) ? "ip" : false;
}

function sendJson(res, status, body, cache = "no-store") {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Length", Buffer.byteLength(payload));
  res.setHeader("Cache-Control", cache);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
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

function securityHeaders(res) {
  res.setHeader("X-Turbo-Proxy", "1");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Vary", "Sec-Fetch-Site");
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

async function upstreamFetch(initial, req, destination, deadline = Date.now() + UPSTREAM_TIMEOUT_MS) {
  let target = initial;
  const visited = new Set([initial.href]);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 50) return { error: "upstream_timeout", message: "The destination took too long to answer." };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);
    let response;
    try {
      const headers = { "user-agent": "TurboGames-Proxy/2.0 (+https://turbogames.vercel.app)", accept: "*/*" };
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
    } catch (error) {
      clearTimeout(timer);
      throw error;
    }
    if (REDIRECT_STATUSES.has(response.status)) {
      clearTimeout(timer);
      const location = response.headers.get("location");
      response.body?.cancel().catch(() => {});
      if (!location) return { error: "bad_redirect", message: "The origin sent an invalid redirect." };
      let next;
      try { next = new URL(location, target); } catch { return { error: "bad_redirect", message: "The origin sent an invalid redirect." }; }
      if (next.protocol !== "https:") return { error: "redirect_blocked", message: "The origin tried to redirect to an insecure address." };
      let check = validateTarget(next.href);
      if (check.error && destination.id === "archive-org" && next.protocol === "https:" &&
          !next.username && !next.password && (!next.port || next.port === "443") &&
          /^(?:[a-z0-9-]+\.)+archive\.org$/i.test(next.hostname)) {
        const ext = pathExtension(next);
        if (ext && !ACTIVE_EXTENSIONS.has(ext) && SAFE_EXTENSIONS.has(ext) &&
            (destination.extensions || []).includes(ext)) {
          check = { destination, url: next, host: next.hostname, ext };
        }
      }
      if (check.error) return { error: "redirect_blocked", message: "The origin tried to redirect to an address or file type that is not approved." };
      if (visited.has(check.url.href)) return { error: "bad_redirect", message: "The origin sent a redirect loop." };
      visited.add(check.url.href);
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
  const timer = setTimeout(() => controller.abort(), 5000);
  const started = Date.now();
  try {
    const response = await fetch(destination.probe, {
      method: "HEAD",
      redirect: "manual",
      signal: controller.signal,
      headers: { "user-agent": "TurboGames-Proxy/2.0" }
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
    limitMb: Math.min(destination.limitMb || 8, 16),
    extensions: destination.extensions || []
  }));
}

function policy() {
  return {
    allowlistOnly: true,
    methods: ["GET", "HEAD"],
    maxFileMb: Math.min(MAX_BODY_BYTES / 1048576, 16),
    timeoutSeconds: Math.round(UPSTREAM_TIMEOUT_MS / 100) / 10,
    perIpPerMinute: RATE_LIMIT,
    probesPerIpPerMinute: CHECK_LIMIT,
    redirects: MAX_REDIRECTS,
    extensions: [...SAFE_EXTENSIONS],
    blockedTypes: ["HTML", "XHTML", "XML", "SVG", "SWF", "PDF", "archives and executables"],
    notes: "Only approved HTTPS hosts and game-resource file types. No cookies, credentials or active documents."
  };
}

async function handler(req, res) {
  corsHeaders(res);
  securityHeaders(res);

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

  // The destination list and policy are public metadata and use no file budget.
  if (params.get("list") === "1") {
    return sendJson(res, 200, {
      service: "TurboGames Proxy Gateway",
      version: 2,
      allowlistOnly: true,
      policy: policy(),
      destinations: publicList()
    }, "public, max-age=300, s-maxage=3600");
  }

  // Browser pages on other sites have no reason to call this gateway.
  // Same-origin game frames and direct local testing do not send cross-site.
  const fetchSite = String(req.headers?.["sec-fetch-site"] || "").toLowerCase();
  if (fetchSite === "cross-site") {
    let archiveRequest = false;
    const rawTarget = params.get("url");
    if (rawTarget) {
      try { archiveRequest = new URL(rawTarget).hostname.toLowerCase() === "archive.org"; } catch { /* invalid URL is rejected below */ }
    }
    if (!archiveRequest) {
      return sendJson(res, 403, { error: "cross_site_blocked", message: "This gateway only serves TurboGames pages." });
    }
  }

  if (process.env.TURBO_PROXY_DISABLED === "1") {
    return sendJson(res, 503, { error: "proxy_disabled", message: "The proxy gateway is turned off." });
  }

  const check = params.get("check");
  const limitKind = check ? "check" : "proxy";
  const limited = overLimit(clientIp(req), limitKind);
  if (limited) {
    res.setHeader("Retry-After", "60");
    return sendJson(res, 429, { error: "rate_limited", message: limited === "instance" ? "The proxy is busy. Try again in a minute." : "Too many proxy requests. Try again in a minute." });
  }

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
    const status = checked.error === "host_not_allowed" || checked.error === "bad_path" || checked.error === "resource_not_allowed" ? 403 : 400;
    return sendJson(res, status, { error: checked.error, message: checked.message });
  }
  const { destination, url } = checked;
  const deadline = Date.now() + UPSTREAM_TIMEOUT_MS;

  let upstream;
  try {
    upstream = await upstreamFetch(url, req, destination, deadline);
  } catch (error) {
    return sendJson(res, 502, { error: "upstream_unreachable", message: error.name === "AbortError" ? "The destination took too long to answer." : "The destination could not be reached." });
  }
  if (upstream.error === "upstream_timeout") return sendJson(res, 504, { error: "upstream_timeout", message: upstream.message });
  if (upstream.error) return sendJson(res, 502, { error: upstream.error, message: upstream.message });

  const { response, timer, finalUrl } = upstream;
  const clearTimer = () => clearTimeout(timer);
  try {
    if (![200, 206, 304, 404, 410, 416].includes(response.status)) {
      response.body?.cancel().catch(() => {});
      return sendJson(res, 502, { error: "upstream_status", message: `The destination answered with HTTP ${response.status}.`, upstreamStatus: response.status });
    }
    const maxBytes = Math.min(clampLimit(destination), MAX_BODY_BYTES);
    const rawType = response.headers.get("content-type") || "";
    const mime = rawType.split(";")[0].trim().toLowerCase();
    if (response.status !== 304 && response.status !== 404 && response.status !== 410 && !isAllowedType(rawType)) {
      response.body?.cancel().catch(() => {});
      return sendJson(res, 415, { error: "type_not_allowed", message: "The destination returned a file type that is not supported. Active documents such as HTML and SVG never use the gateway." });
    }
    // Build a clean response header set. Nothing from the origin passes by default.
    const passthrough = {};
    for (const [name, value] of response.headers) {
      const key = name.toLowerCase();
      if (!FORWARD_RESPONSE_HEADERS.has(key) || key === "content-type") continue;
      if (typeof value !== "string" || value.length > 1024 || /[\r\n]/.test(value)) continue;
      passthrough[key] = value;
    }
    res.setHeader("Content-Type", mime || "application/octet-stream");
    for (const [key, value] of Object.entries(passthrough)) res.setHeader(key, value);
    corsHeaders(res);
    securityHeaders(res);
    res.setHeader("X-Turbo-Proxy-Destination", destination.id);
    if (mime === "application/octet-stream") res.setHeader("Content-Disposition", "attachment");
    if (response.status === 200) {
      res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
      res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    } else if (response.status === 206 || response.status === 304) {
      res.setHeader("Cache-Control", "public, max-age=600");
    } else {
      res.setHeader("Cache-Control", "no-store");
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
      sendJson(res, error.name === "AbortError" ? 504 : 502, { error: error.name === "AbortError" ? "upstream_timeout" : "upstream_failed", message: error.name === "AbortError" ? "The destination took too long to answer." : "The destination stopped sending data." });
    } else {
      res.end();
    }
  } finally {
    clearTimer();
  }
}

module.exports = handler;
module.exports._internal = {
  validateTarget, isAllowedType, publicList, policy, destinations,
  constants: { MAX_BODY_BYTES, RATE_LIMIT, CHECK_LIMIT, UPSTREAM_TIMEOUT_MS, MAX_REDIRECTS, ALLOWED_TYPES }
};
