"use strict";

// TurboGames proxy gateway.
// A small, allowlisted relay for game resources that the site itself uses.
// It is not an open proxy: only exact HTTPS hosts in proxy-destinations.js
// and game-resource file types can be reached, with no credentials, no
// cookies, no active documents and strict size, time and usage limits.
//
// Requests from sandboxed game frames have an opaque origin, so browsers mark
// them as cross-site. Those subresource requests are allowed only when they
// look like frame subresources (no foreign Origin or Referer, no navigation).
// External pages with their own Origin or Referer stay blocked.

const catalog = require("../proxy-destinations.js");

const DEFAULTS = Object.freeze({
  MAX_REDIRECTS: 2,
  UPSTREAM_TIMEOUT_MS: 7500,
  PROBE_TIMEOUT_MS: 7000,
  MAX_BODY_BYTES: 8 * 1024 * 1024, // hard ceiling for the price of one request
  PROBE_MAX_BYTES: 64 * 1024, // enough to verify real file data, small enough for one cheap probe
  PROBE_CACHE_MS: 30 * 1000,
  RATE_LIMIT: 90, // proxy file requests per IP per minute
  CHECK_LIMIT: 12, // probe requests per IP per minute
  INSTANCE_LIMIT: 900, // all requests per warm instance per minute
  INSTANCE_DAILY_LIMIT: 12000, // all requests per warm instance per day
  RATE_WINDOW_MS: 60 * 1000
});
const ALLOWED_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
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
const FORWARD_REQUEST_HEADERS = ["accept", "range", "if-none-match", "if-modified-since"];
// Only these upstream headers are copied. Everything else (cookies, CORS
// rules, frame options, content-disposition, server hints and so on) drops.
const FORWARD_RESPONSE_HEADERS = new Set(["content-type", "content-range", "accept-ranges", "etag", "last-modified"]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const CROSS_SITE_DESTINATIONS = new Set(["script", "style", "image", "img", "font", "audio", "video", "track", "empty", ""]);
const DOCUMENT_DESTINATIONS = new Set(["document", "iframe", "frame", "embed", "object", "worker", "sharedworker", "serviceworker", "manifest"]);
const CROSS_SITE_MODES = new Set(["no-cors", "cors", "same-origin"]);
const MAX_RATE_KEYS = 4000;

const isAllowedType = value => {
  if (!value) return false;
  const type = String(value).split(";")[0].trim();
  return ALLOWED_TYPES.some(pattern => pattern.test(type));
};

function pathExtension(url) {
  const last = url.pathname.split("/").pop() || "";
  const dot = last.lastIndexOf(".");
  return dot > 0 ? last.slice(dot + 1).toLowerCase() : "";
}

/* Block loopback, link-local, private and other non-public addresses even if a
   catalogue entry or redirect is changed by mistake. */
function isPrivateIpv4(host) {
  const parts = host.split(".");
  if (parts.length !== 4) return false;
  const numbers = parts.map(part => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (numbers.some(number => !Number.isInteger(number) || number < 0 || number > 255)) return false;
  const [a, b] = numbers;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && numbers[2] === 100) || (a === 203 && b === 0 && numbers[2] === 113) ||
    a >= 224;
}

function isPrivateHostname(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".home.arpa")) return true;
  if (host.startsWith("[") || host.includes(":")) {
    const v6 = host.replace(/^\[|\]$/g, "");
    if (v6 === "::1" || v6 === "::" || v6.startsWith("::ffff:")) return true;
    return /^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]|ff[0-9a-f]{2}):/i.test(v6);
  }
  if (isPrivateIpv4(host)) return true;
  return !host.includes(".");
}

function headerValue(req, name) {
  const value = req.headers?.[name];
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

function clientIp(req) {
  const forwarded = headerValue(req, "x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64);
  return String(headerValue(req, "x-real-ip") || req.socket?.remoteAddress || "unknown").slice(0, 64);
}

function ownHostname(req) {
  const forwarded = headerValue(req, "x-forwarded-host");
  const raw = (forwarded.split(",")[0].trim() || headerValue(req, "host")).toLowerCase();
  try { return new URL("https://" + raw).hostname.toLowerCase(); } catch { return raw.replace(/:\d+$/, ""); }
}

function createHandler(options = {}) {
  const destinations = Array.isArray(options.destinations) ? options.destinations : catalog.destinations;
  const extensions = Array.isArray(options.extensions) ? options.extensions : catalog.extensions;
  const fetchImpl = typeof options.fetchImpl === "function" ? options.fetchImpl : (url, init) => fetch(url, init);
  const env = options.env || process.env;
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const MAX_REDIRECTS = Number.isFinite(options.maxRedirects) ? options.maxRedirects : DEFAULTS.MAX_REDIRECTS;
  const UPSTREAM_TIMEOUT_MS = Number.isFinite(options.upstreamTimeoutMs) ? options.upstreamTimeoutMs : DEFAULTS.UPSTREAM_TIMEOUT_MS;
  const PROBE_TIMEOUT_MS = Number.isFinite(options.probeTimeoutMs) ? options.probeTimeoutMs : DEFAULTS.PROBE_TIMEOUT_MS;
  const MAX_BODY_BYTES = Number.isFinite(options.maxBodyBytes) ? options.maxBodyBytes : DEFAULTS.MAX_BODY_BYTES;
  const PROBE_MAX_BYTES = Number.isFinite(options.probeMaxBytes) ? options.probeMaxBytes : DEFAULTS.PROBE_MAX_BYTES;
  const PROBE_CACHE_MS = Number.isFinite(options.probeCacheMs) ? options.probeCacheMs : DEFAULTS.PROBE_CACHE_MS;
  const RATE_LIMIT = Number.isFinite(options.rateLimit) ? options.rateLimit : DEFAULTS.RATE_LIMIT;
  const CHECK_LIMIT = Number.isFinite(options.checkLimit) ? options.checkLimit : DEFAULTS.CHECK_LIMIT;
  const INSTANCE_LIMIT = Number.isFinite(options.instanceLimit) ? options.instanceLimit : DEFAULTS.INSTANCE_LIMIT;
  const INSTANCE_DAILY_LIMIT = Number.isFinite(options.instanceDailyLimit) ? options.instanceDailyLimit : DEFAULTS.INSTANCE_DAILY_LIMIT;
  const RATE_WINDOW_MS = Number.isFinite(options.rateWindowMs) ? options.rateWindowMs : DEFAULTS.RATE_WINDOW_MS;
  const SAFE_EXTENSIONS = new Set(extensions);
  const byHost = new Map(destinations.map(destination => [destination.host.toLowerCase(), destination]));
  const byId = new Map(destinations.map(destination => [destination.id, destination]));
  const RATE = new Map();
  const INSTANCE = { minute: 0, day: 0, minuteAt: 0, dayAt: 0 };
  const probeCache = new Map();
  const probeTargets = new Map();

  for (const destination of destinations) {
    if (!destination.probe) { probeTargets.set(destination.id, null); continue; }
    try {
      const url = new URL(destination.probe);
      const valid = url.protocol === "https:" && !url.username && !url.password && (!url.port || url.port === "443") &&
        url.hostname.toLowerCase() === destination.host.toLowerCase() && !isPrivateHostname(url.hostname);
      probeTargets.set(destination.id, valid ? url : null);
    } catch { probeTargets.set(destination.id, null); }
  }

  const clampLimit = destination => Math.min(destination.limitMb || 8, 16) * 1024 * 1024;
  const effectiveLimit = destination => Math.min(clampLimit(destination), MAX_BODY_BYTES);

  // Accept only an absolute HTTPS URL on an approved public host with an
  // approved game-resource file extension. URL parsing also normalises dot
  // segments. Userinfo, custom ports, private addresses and odd protocols fail.
  function validateTarget(raw) {
    if (typeof raw !== "string" || raw.length < 10 || raw.length > 4096) {
      return { error: "bad_url", message: "Provide one https URL in the url parameter." };
    }
    // Check the raw path before URL parsing normalises encoded dot segments.
    const rawPath = raw.split(/[?#]/)[0];
    if (/%2e%2e|%2f|%5c|%00|\\/i.test(rawPath)) {
      return { error: "bad_path", message: "That path is not allowed." };
    }
    let url;
    try { url = new URL(raw); }
    catch { return { error: "bad_url", message: "That URL is not valid." }; }
    if (url.protocol !== "https:") return { error: "https_only", message: "Only https URLs are supported." };
    if (url.username || url.password) return { error: "no_credentials", message: "URLs with usernames or passwords are not allowed." };
    if (url.port && url.port !== "443") return { error: "bad_port", message: "Only the standard https port is allowed." };
    const host = url.hostname.toLowerCase();
    if (isPrivateHostname(host)) return { error: "host_not_allowed", message: "Private and local network addresses are not allowed.", host };
    const destination = byHost.get(host);
    if (!destination) {
      return { error: "host_not_allowed", message: "This host is not on the approved destination list.", host };
    }
    if (/%2e%2e|%2f|%5c|%00/i.test(url.pathname) || url.pathname.includes("\\")) {
      return { error: "bad_path", message: "That path is not allowed." };
    }
    const ext = pathExtension(url);
    if (!ext || ACTIVE_EXTENSIONS.has(ext) || !SAFE_EXTENSIONS.has(ext) || !(destination.extensions || []).includes(ext)) {
      return { error: "resource_not_allowed", message: "Only approved game-resource files can use the gateway." };
    }
    return { destination, url, host, ext };
  }

  function isBitbucketRawRedirect(target, destination, allowNoExtension = false) {
    if (destination.id !== "githack-bb") return false;
    if (target.protocol !== "https:" || target.username || target.password || (target.port && target.port !== "443")) return false;
    if (isPrivateHostname(target.hostname) || target.hostname.toLowerCase() !== "bitbucket.org") return false;
    if (!/^\/[a-z0-9._-]+\/[a-z0-9._-]+\/raw\//i.test(target.pathname)) return false;
    const ext = pathExtension(target);
    if (!ext) return allowNoExtension;
    return !ACTIVE_EXTENSIONS.has(ext) && SAFE_EXTENSIONS.has(ext) && (destination.extensions || []).includes(ext);
  }

  function isArchiveRedirect(target, destination) {
    return destination.id === "archive-org" && target.protocol === "https:" &&
      !target.username && !target.password && (!target.port || target.port === "443") &&
      !isPrivateHostname(target.hostname) &&
      /^(?:[a-z0-9-]+\.)+archive\.org$/i.test(target.hostname) &&
      (() => {
        const ext = pathExtension(target);
        return ext && !ACTIVE_EXTENSIONS.has(ext) && SAFE_EXTENSIONS.has(ext) && (destination.extensions || []).includes(ext);
      })();
  }

  function overLimit(ip, kind = "proxy") {
    const current = now();
    if (current - INSTANCE.minuteAt >= RATE_WINDOW_MS) { INSTANCE.minuteAt = current; INSTANCE.minute = 0; }
    const dayKey = Math.floor(current / 86400000);
    if (INSTANCE.dayAt !== dayKey) { INSTANCE.dayAt = dayKey; INSTANCE.day = 0; }
    INSTANCE.minute += 1;
    INSTANCE.day += 1;
    if (INSTANCE.minute > INSTANCE_LIMIT) return { where: "instance", retryAfter: Math.max(1, Math.ceil(RATE_WINDOW_MS / 1000)) };
    if (INSTANCE.day > INSTANCE_DAILY_LIMIT) return { where: "instance", retryAfter: 3600 };

    const key = `${kind}:${ip}`;
    let entry = RATE.get(key);
    if (!entry || entry.reset <= current) {
      entry = { count: 0, reset: current + RATE_WINDOW_MS };
      RATE.set(key, entry);
      if (RATE.size > MAX_RATE_KEYS) {
        for (const [name, value] of RATE) if (value.reset <= current) RATE.delete(name);
        while (RATE.size > MAX_RATE_KEYS) RATE.delete(RATE.keys().next().value);
      }
    }
    entry.count += 1;
    const limit = kind === "check" ? CHECK_LIMIT : RATE_LIMIT;
    if (entry.count > limit) return { where: "ip", retryAfter: Math.max(1, Math.ceil((entry.reset - current) / 1000)) };
    return null;
  }

  function sendJson(req, res, status, body, cache = "no-store", extra = {}) {
    const payload = JSON.stringify(body);
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Length", Buffer.byteLength(payload));
    res.setHeader("Cache-Control", cache);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Referrer-Policy", "no-referrer");
    for (const [name, value] of Object.entries(extra)) res.setHeader(name, value);
    if (req.method === "HEAD") res.end();
    else res.end(payload);
  }

  function corsHeaders(res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Range, If-None-Match, If-Modified-Since");
    res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges, Content-Type, X-Turbo-Proxy, X-Turbo-Proxy-Destination");
    res.setHeader("Access-Control-Max-Age", "86400");
  }

  function securityHeaders(res) {
    res.setHeader("X-Turbo-Proxy", "1");
    res.setHeader("X-Turbo-Proxy-Version", "3");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
  }

  // Sandboxed game frames have an opaque origin, so their subresource requests
  // arrive as cross-site with no foreign Origin or Referer. Block navigation
  // and any request that names another site as its origin or referrer.
  function crossSiteBlocked(req) {
    const own = ownHostname(req);
    // Older browsers and non-browser clients may omit Fetch Metadata. Always
    // reject a request that names a different site as its origin or referrer.
    const origin = headerValue(req, "origin").trim();
    if (origin && origin.toLowerCase() !== "null") {
      try { if (new URL(origin).hostname.toLowerCase() !== own) return true; } catch { return true; }
    }
    const referer = headerValue(req, "referer").trim();
    if (referer) {
      try { if (new URL(referer).hostname.toLowerCase() !== own) return true; } catch { return true; }
    }
    const site = headerValue(req, "sec-fetch-site").toLowerCase();
    if (!site || site === "same-origin" || site === "none") return false;
    const mode = headerValue(req, "sec-fetch-mode").toLowerCase();
    const dest = headerValue(req, "sec-fetch-dest").toLowerCase();
    if (mode === "navigate" || DOCUMENT_DESTINATIONS.has(dest)) return true;
    if (mode && !CROSS_SITE_MODES.has(mode)) return true;
    if (!CROSS_SITE_DESTINATIONS.has(dest)) return true;
    return false;
  }

  async function readLimited(response, maxBytes) {
    const declared = Number(response.headers.get("content-length") || 0);
    if (declared && declared > maxBytes) {
      response.body?.cancel().catch(() => {});
      return { oversized: true };
    }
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

  // Read a small prefix for a probe. Reaching the cap still proves real file
  // data arrived, so the body is cancelled and the byte count is returned.
  async function readPrefix(response, maxBytes) {
    if (!response.body?.getReader) {
      const buffer = Buffer.from(await response.arrayBuffer());
      return { bytes: Math.min(buffer.length, maxBytes) };
    }
    const reader = response.body.getReader();
    let total = 0;
    try {
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
      }
      if (total >= maxBytes) await reader.cancel().catch(() => {});
    } finally {
      try { reader.releaseLock(); } catch { /* already released */ }
    }
    return { bytes: Math.min(total, maxBytes) };
  }

  async function upstreamFetch(initial, req, destination, deadline, options = {}) {
    let target = initial;
    const visited = new Set([initial.href]);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const remaining = deadline - Date.now();
      if (remaining <= 50) return { error: "upstream_timeout", message: "The destination took too long to answer." };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), remaining);
      let response;
      try {
        const headers = { "user-agent": "TurboGames-Proxy/3.0 (+https://turbogames.vercel.app)", accept: "*/*" };
        for (const name of FORWARD_REQUEST_HEADERS) {
          const value = req.headers?.[name];
          if (typeof value === "string" && value.length < 512) headers[name] = value;
        }
        if (headers.range && !/^bytes=\d{0,12}-\d{0,12}$/.test(headers.range)) delete headers.range;
        response = await fetchImpl(target.href, {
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
        if (next.username || next.password || (next.port && next.port !== "443") || isPrivateHostname(next.hostname)) {
          return { error: "redirect_blocked", message: "The origin tried to redirect to a private or unapproved address." };
        }
        let check = validateTarget(next.href);
        if (check.error && isArchiveRedirect(next, destination)) {
          check = { destination, url: next, host: next.hostname.toLowerCase(), ext: pathExtension(next) };
        } else if (check.error && isBitbucketRawRedirect(next, destination, options.probe === true)) {
          check = { destination, url: next, host: next.hostname.toLowerCase(), ext: pathExtension(next) };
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

  // A destination counts as working only when the gateway fetched real bytes
  // with an allowed file type through the same redirect and timeout rules.
  async function probe(destination, { fresh = false } = {}) {
    const target = probeTargets.get(destination.id);
    const started = Date.now();
    if (!target) {
      return { id: destination.id, ok: null, verified: false, status: 0, ms: 0, bytes: 0, type: "", checkedAt: started, error: null, note: "No test file" };
    }
    const cached = probeCache.get(destination.id);
    if (!fresh && cached && now() - cached.at < PROBE_CACHE_MS) return { ...cached.result, cached: true };
    const result = { id: destination.id, ok: false, verified: false, status: 0, ms: 0, bytes: 0, type: "", checkedAt: started, error: null, note: "" };
    const fail = (error, note, status = 0) => {
      result.ok = false;
      result.verified = false;
      result.error = error;
      result.note = note || "";
      result.status = status;
      result.ms = Math.max(0, Date.now() - started);
      result.checkedAt = Date.now();
      probeCache.set(destination.id, { at: now(), result: { ...result } });
      return result;
    };
    const deadline = started + PROBE_TIMEOUT_MS;
    let upstream;
    try {
      upstream = await upstreamFetch(target, { method: "GET", headers: { range: "bytes=0-2047", accept: "*/*" } }, destination, deadline, { probe: true });
    } catch (error) {
      return fail(error?.name === "AbortError" ? "upstream_timeout" : "upstream_unreachable",
        error?.name === "AbortError" ? "Destination took too long to answer" : "Could not connect to the destination");
    }
    if (upstream.error) return fail(upstream.error, upstream.message || "");
    const { response, timer } = upstream;
    try {
      if (![200, 206].includes(response.status)) {
        response.body?.cancel().catch(() => {});
        return fail("upstream_status", `Destination answered HTTP ${response.status}`, response.status);
      }
      const rawType = response.headers.get("content-type") || "";
      const mime = rawType.split(";")[0].trim().toLowerCase();
      if (!isAllowedType(rawType)) {
        response.body?.cancel().catch(() => {});
        return fail("type_not_allowed", `Destination returned ${mime || "an unknown file type"}`, response.status);
      }
      const { bytes } = await readPrefix(response, PROBE_MAX_BYTES);
      if (!bytes) return fail("empty_response", "Destination sent no file data", response.status);
      result.ok = true;
      result.verified = true;
      result.status = response.status;
      result.bytes = bytes;
      result.type = mime;
      result.ms = Math.max(0, Date.now() - started);
      result.checkedAt = Date.now();
      result.error = null;
      result.note = "";
      probeCache.set(destination.id, { at: now(), result: { ...result } });
      return result;
    } catch (error) {
      return fail(error?.name === "AbortError" ? "upstream_timeout" : "upstream_failed",
        error?.name === "AbortError" ? "Destination took too long to send file data" : "Transfer from the destination stopped");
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
      probe: Boolean(probeTargets.get(destination.id)),
      limitMb: Math.round(effectiveLimit(destination) / 1048576 * 10) / 10,
      extensions: destination.extensions || []
    }));
  }

  function policy() {
    return {
      allowlistOnly: true,
      privateNetworkBlocked: true,
      verifiedProbes: true,
      methods: ["GET", "HEAD"],
      maxFileMb: Math.round(MAX_BODY_BYTES / 1048576 * 10) / 10,
      timeoutSeconds: Math.round(UPSTREAM_TIMEOUT_MS / 100) / 10,
      probeTimeoutSeconds: Math.round(PROBE_TIMEOUT_MS / 100) / 10,
      probeCacheSeconds: Math.round(PROBE_CACHE_MS / 1000),
      perIpPerMinute: RATE_LIMIT,
      probesPerIpPerMinute: CHECK_LIMIT,
      instancePerMinute: INSTANCE_LIMIT,
      instancePerDay: INSTANCE_DAILY_LIMIT,
      redirects: MAX_REDIRECTS,
      retryAfterSeconds: Math.max(1, Math.round(RATE_WINDOW_MS / 1000)),
      extensions: [...SAFE_EXTENSIONS],
      blockedTypes: ["HTML", "XHTML", "XML", "SVG", "SWF", "PDF", "archives from non-ROM hosts", "executables"],
      crossSite: "TurboGames pages and sandboxed game frames only",
      notes: "Only approved public HTTPS hosts and game-resource file types. No cookies, credentials or active documents. A working destination check requires real file data."
    };
  }

  async function handler(req, res) {
    corsHeaders(res);
    securityHeaders(res);

    if (!ALLOWED_METHODS.has(req.method)) {
      res.setHeader("Allow", "GET, HEAD, OPTIONS");
      return sendJson(req, res, 405, { error: "method_not_allowed", message: "Only GET, HEAD and OPTIONS are supported." });
    }
    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.setHeader("Content-Length", "0");
      res.end();
      return;
    }
    if (!req.url) return sendJson(req, res, 400, { error: "bad_request", message: "Missing request URL." });
    let requestUrl;
    try { requestUrl = new URL(req.url, "https://proxy.local"); }
    catch { return sendJson(req, res, 400, { error: "bad_request", message: "Invalid request." }); }
    const params = requestUrl.searchParams;

    // The destination list and policy are public metadata and use no file budget.
    if (params.get("list") === "1") {
      return sendJson(req, res, 200, {
        service: "TurboGames Proxy Gateway",
        version: 3,
        allowlistOnly: true,
        policy: policy(),
        destinations: publicList()
      }, "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
    }

    if (env.TURBO_PROXY_DISABLED === "1") {
      return sendJson(req, res, 503, { error: "proxy_disabled", message: "The proxy gateway is turned off." });
    }

    const check = params.get("check");
    const site = headerValue(req, "sec-fetch-site").toLowerCase();
    if (check && site && site !== "same-origin" && site !== "none") {
      return sendJson(req, res, 403, { error: "cross_site_blocked", message: "Destination tests are only available on TurboGames." });
    }
    if (!check && crossSiteBlocked(req)) {
      return sendJson(req, res, 403, { error: "cross_site_blocked", message: "This gateway only serves TurboGames pages and game frames." });
    }

    const limitKind = check ? "check" : "proxy";
    const limited = overLimit(clientIp(req), limitKind);
    if (limited) {
      const message = limited.where === "instance" ? "The proxy is busy. Try again in a minute." : "Too many proxy requests. Try again in a minute.";
      return sendJson(req, res, 429, { error: "rate_limited", message, retryAfter: limited.retryAfter }, "no-store", { "Retry-After": String(limited.retryAfter) });
    }

    if (check) {
      if (check === "all") {
        const fresh = params.get("fresh") === "1";
        const results = await Promise.all(destinations.map(destination => probe(destination, { fresh })));
        return sendJson(req, res, 200, { ok: results.every(result => result.ok !== false), results, checkedAt: new Date().toISOString() });
      }
      const destination = byId.get(check);
      if (!destination) return sendJson(req, res, 404, { error: "unknown_destination", message: "That destination is not on the approved list." });
      const result = await probe(destination, { fresh: params.get("fresh") === "1" });
      return sendJson(req, res, 200, { ok: result.ok === true, verified: result.verified === true, result, checkedAt: new Date().toISOString() });
    }

    const raw = params.get("url");
    const checked = validateTarget(raw);
    if (checked.error) {
      const status = checked.error === "host_not_allowed" || checked.error === "bad_path" || checked.error === "resource_not_allowed" ? 403 : 400;
      return sendJson(req, res, status, { error: checked.error, message: checked.message });
    }
    const { destination, url } = checked;
    const deadline = Date.now() + UPSTREAM_TIMEOUT_MS;

    let upstream;
    try {
      upstream = await upstreamFetch(url, req, destination, deadline);
    } catch (error) {
      return sendJson(req, res, error?.name === "AbortError" ? 504 : 502, {
        error: error?.name === "AbortError" ? "upstream_timeout" : "upstream_unreachable",
        message: error?.name === "AbortError" ? "The destination took too long to answer." : "The destination could not be reached."
      });
    }
    if (upstream.error === "upstream_timeout") return sendJson(req, res, 504, { error: "upstream_timeout", message: upstream.message });
    if (upstream.error) return sendJson(req, res, 502, { error: upstream.error, message: upstream.message });

    const { response, timer, finalUrl } = upstream;
    try {
      if (![200, 206, 304, 404, 410, 416].includes(response.status)) {
        response.body?.cancel().catch(() => {});
        return sendJson(req, res, 502, { error: "upstream_status", message: `The destination answered with HTTP ${response.status}.`, upstreamStatus: response.status });
      }
      const maxBytes = effectiveLimit(destination);
      const rawType = response.headers.get("content-type") || "";
      const mime = rawType.split(";")[0].trim().toLowerCase();
      if (response.status !== 304 && response.status !== 404 && response.status !== 410 && !isAllowedType(rawType)) {
        response.body?.cancel().catch(() => {});
        return sendJson(req, res, 415, { error: "type_not_allowed", message: "The destination returned a file type that is not supported. Active documents such as HTML and SVG never use the gateway." });
      }
      // Build a clean response header set. Nothing from the origin passes by default.
      const passthrough = {};
      for (const [name, value] of response.headers) {
        const key = name.toLowerCase();
        if (!FORWARD_RESPONSE_HEADERS.has(key) || key === "content-type") continue;
        if (typeof value !== "string" || value.length > 1024 || /[\r\n]/.test(value)) continue;
        passthrough[key] = value;
      }
      const applyFileHeaders = status => {
        res.setHeader("Content-Type", mime || "application/octet-stream");
        for (const [key, value] of Object.entries(passthrough)) res.setHeader(key, value);
        corsHeaders(res);
        securityHeaders(res);
        res.setHeader("X-Turbo-Proxy-Destination", destination.id);
        if (mime === "application/octet-stream") res.setHeader("Content-Disposition", "attachment");
        if (status === 200 || status === 206) {
          res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
          res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
        } else if (status === 304) {
          res.setHeader("Cache-Control", "public, max-age=600");
        } else {
          res.setHeader("Cache-Control", "no-store");
        }
      };

      if (req.method === "HEAD" || response.status === 304 || response.status === 404 || response.status === 410) {
        response.body?.cancel().catch(() => {});
        applyFileHeaders(response.status);
        res.statusCode = response.status;
        if (req.method === "HEAD") {
          const length = response.headers.get("content-length");
          if (length && /^\d{1,12}$/.test(length)) res.setHeader("Content-Length", length);
        }
        res.end();
        return;
      }
      if (response.status === 416) {
        response.body?.cancel().catch(() => {});
        applyFileHeaders(416);
        res.statusCode = 416;
        res.end();
        return;
      }
      const { buffer, oversized } = await readLimited(response, maxBytes);
      if (oversized) {
        return sendJson(req, res, 413, { error: "too_large", message: `The file is larger than the ${Math.round(maxBytes / 1048576 * 10) / 10} MB proxy limit.`, maxMb: Math.round(maxBytes / 1048576 * 10) / 10, finalUrl });
      }
      applyFileHeaders(response.status);
      res.statusCode = response.status;
      res.setHeader("Content-Length", String(buffer.length));
      res.end(buffer);
      return;
    } catch (error) {
      if (!res.headersSent) {
        sendJson(req, res, error?.name === "AbortError" ? 504 : 502, {
          error: error?.name === "AbortError" ? "upstream_timeout" : "upstream_failed",
          message: error?.name === "AbortError" ? "The destination took too long to answer." : "The destination stopped sending data."
        });
      } else {
        res.end();
      }
      return;
    } finally {
      clearTimeout(timer);
    }
  }

  handler.validateTarget = validateTarget;
  handler.isAllowedType = isAllowedType;
  handler.publicList = publicList;
  handler.policy = policy;
  handler.probe = probe;
  return handler;
}

const handler = createHandler();

module.exports = handler;
module.exports._internal = {
  createHandler,
  validateTarget: handler.validateTarget,
  isAllowedType,
  publicList: handler.publicList,
  policy: handler.policy,
  isPrivateHostname,
  destinations: catalog.destinations,
  constants: { ...DEFAULTS, MAX_BODY_BYTES: DEFAULTS.MAX_BODY_BYTES, MAX_REDIRECTS: DEFAULTS.MAX_REDIRECTS, UPSTREAM_TIMEOUT_MS: DEFAULTS.UPSTREAM_TIMEOUT_MS, RATE_LIMIT: DEFAULTS.RATE_LIMIT, CHECK_LIMIT: DEFAULTS.CHECK_LIMIT, PROBE_TIMEOUT_MS: DEFAULTS.PROBE_TIMEOUT_MS, PROBE_MAX_BYTES: DEFAULTS.PROBE_MAX_BYTES }
};
