/* TurboGames Proxy: pure client rules for URL checks, clear error messages,
   response-time labels, retry cooldowns, saved state, recovery events and the
   copyable diagnostic report. No DOM and no browser storage here. Runs in
   pages and in Node tests. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TurboProxyCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const VERSION = 3;
  const STATE_VERSION = 1;
  const PROBE_TTL_MS = 10 * 60 * 1000; // cached destination results are reused for 10 minutes
  const GATEWAY_TTL_MS = 5 * 60 * 1000; // gateway metadata is checked at most every 5 minutes
  const ROUTING_STALE_MS = 10 * 60 * 1000; // pause proxying when the gateway state is older than this
  const TEST_COOLDOWN_MS = 60 * 1000; // after a failed test
  const FALLBACK_COOLDOWN_MS = 2 * 60 * 1000; // after a real file fell back to its direct address
  const GATEWAY_COOLDOWN_MS = 30 * 1000; // after the gateway itself failed
  const GATEWAY_BACKOFF_MAX_MS = 2 * 60 * 1000; // cap for automatic retries during an outage
  const RESOURCE_TYPES = Object.freeze(["script", "style", "image", "audio", "video", "font", "other"]);
  const ACTIVE_EXTENSIONS = new Set(["html", "htm", "xhtml", "xml", "xsl", "xslt", "svg", "swf", "pdf", "jsx", "tsx", "php", "asp", "aspx", "jsp", "cgi", "pl", "py", "sh", "exe", "dll", "bat", "cmd", "ps1", "msi", "jar", "hta"]);
  const MAX_RECENT_EVENTS = 12;
  const HOST_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

  /* One clear meaning and next step for every error code the gateway returns. */
  const ERRORS = Object.freeze({
    bad_url: { title: "Invalid address", meaning: "The address is not a valid URL.", action: "Paste the full https address of one file." },
    https_only: { title: "Not HTTPS", meaning: "Only HTTPS addresses can use the gateway.", action: "Use the https version of the address." },
    no_credentials: { title: "Address has a login", meaning: "Addresses with a username or password are blocked.", action: "Remove the login part before the host name." },
    bad_port: { title: "Custom port blocked", meaning: "Only the standard HTTPS port is allowed.", action: "Remove the port number from the address." },
    host_not_allowed: { title: "Host not approved", meaning: "This host is not on the approved destination list.", action: "Open the game directly instead, or use a file from an approved host." },
    bad_path: { title: "Path blocked", meaning: "The address contains an encoded path or a traversal marker.", action: "Use the normal public file address." },
    resource_not_allowed: { title: "File type not supported", meaning: "Only approved game-resource files can use the gateway. Pages, SVG, Flash, PDF and programs never pass through.", action: "Let the game load this file directly from its original address." },
    method_not_allowed: { title: "Method not allowed", meaning: "The gateway accepts GET, HEAD and OPTIONS only.", action: "Use a normal file request." },
    cross_site_blocked: { title: "Blocked for another site", meaning: "The gateway only serves TurboGames game frames and pages.", action: "Open the game on TurboGames." },
    rate_limited: { title: "Too many requests", meaning: "The gateway request limit was reached for now.", action: "Wait for the countdown, then try again. Games keep loading directly meanwhile." },
    proxy_disabled: { title: "Gateway turned off", meaning: "The site owner switched off the proxy gateway.", action: "Games load directly from their original sources." },
    gateway_unavailable: { title: "Gateway unavailable", meaning: "The gateway answered with a temporary server error.", action: "Wait a moment, then recheck. Games load directly meanwhile." },
    upstream_unreachable: { title: "Destination unreachable", meaning: "The destination did not answer the gateway.", action: "Try again later. The game will use the direct address." },
    upstream_timeout: { title: "Destination too slow", meaning: "The destination took longer than the gateway time limit.", action: "Try again later. The game will use the direct address." },
    upstream_failed: { title: "Transfer interrupted", meaning: "The destination stopped sending the file.", action: "Try again. The game will use the direct address." },
    upstream_status: { title: "Destination error", meaning: "The destination answered with an error status.", action: "The file may be missing at the source. The game will try the direct address." },
    bad_redirect: { title: "Invalid redirect", meaning: "The destination sent a redirect that cannot be followed safely.", action: "The game will try the direct address." },
    redirect_blocked: { title: "Redirect blocked", meaning: "The destination tried to redirect to an insecure, private or unapproved address or file type.", action: "The game will try the direct address." },
    too_many_redirects: { title: "Too many redirects", meaning: "The destination redirected more times than the gateway allows.", action: "The game will try the direct address." },
    type_not_allowed: { title: "Unsupported file type", meaning: "The destination returned a file type the gateway does not relay. HTML, SVG and other active documents are always blocked.", action: "This file loads directly from its source." },
    too_large: { title: "File too large", meaning: "The file is larger than the gateway size limit for this host.", action: "This file loads directly from its source." },
    network_error: { title: "Gateway not reachable", meaning: "This browser could not contact the gateway.", action: "Check your connection, then recheck the gateway. Games still load directly." },
    timeout: { title: "Request timed out", meaning: "The gateway or destination took too long to answer.", action: "Try again later. The game will use the direct address." },
    empty_response: { title: "Empty reply", meaning: "The destination answered but sent no file data.", action: "Try again later. The game will use the direct address." },
    unknown: { title: "Request failed", meaning: "The request did not complete.", action: "Try again. The game will use the direct address if needed." }
  });

  function explainError(code, details) {
    const info = ERRORS[code] || ERRORS.unknown;
    const data = details && typeof details === "object" ? details : {};
    let meaning = info.meaning;
    if (code === "upstream_status" && Number.isFinite(data.upstreamStatus)) meaning = `The destination answered with HTTP ${data.upstreamStatus}.`;
    if (code === "too_large" && Number.isFinite(data.maxMb)) meaning = `The file is larger than the ${data.maxMb} MB gateway limit.`;
    if (code === "rate_limited" && Number.isFinite(data.retryAfter)) meaning = `The request limit was reached. Try again in ${data.retryAfter} seconds.`;
    return { code: ERRORS[code] ? code : "unknown", title: info.title, meaning, action: info.action, text: `${info.title}. ${meaning} ${info.action}` };
  }

  function formatMs(ms) {
    if (!Number.isFinite(ms) || ms < 0) return "—";
    if (ms < 1000) return `${Math.round(ms)} ms`;
    return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "—";
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  }

  function formatRelative(timestamp, now = Date.now()) {
    if (!Number.isFinite(timestamp) || timestamp <= 0) return "Never";
    const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
    if (seconds < 3) return "Just now";
    if (seconds < 60) return `${seconds} s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    return `${Math.floor(hours / 24)} d ago`;
  }

  function formatSeconds(ms) {
    return `${Math.max(0, Math.ceil(ms / 1000))} s`;
  }

  function emptyResourceCounts() {
    return { script: 0, style: 0, image: 0, audio: 0, video: 0, font: 0, other: 0 };
  }

  function normalizeResourceType(value) {
    const key = typeof value === "string" ? value.trim().toLowerCase() : "";
    return RESOURCE_TYPES.includes(key) ? key : "other";
  }

  function formatResourceCounts(rawCounts) {
    const source = rawCounts && typeof rawCounts === "object" ? rawCounts : {};
    const names = {
      script: ["script", "scripts"], style: ["stylesheet", "stylesheets"], image: ["image", "images"],
      audio: ["audio file", "audio files"], video: ["video", "videos"], font: ["font", "fonts"],
      other: ["other file", "other files"]
    };
    const parts = [];
    for (const type of RESOURCE_TYPES) {
      const count = Math.round(finiteNumber(source[type], 0, 1e7));
      if (count > 0) parts.push(`${count} ${names[type][count === 1 ? 0 : 1]}`);
    }
    return parts.join(", ");
  }

  function formatReportTime(timestamp) {
    if (!Number.isFinite(timestamp) || timestamp <= 0) return "never";
    try { return new Date(timestamp).toISOString(); } catch { return "unknown"; }
  }

  function pathExtension(pathname) {
    const last = String(pathname || "").split("/").pop() || "";
    const dot = last.lastIndexOf(".");
    return dot > 0 ? last.slice(dot + 1).toLowerCase() : "";
  }

  /* Same rules as the gateway, used for instant feedback in the URL checker. */
  function checkUrl(raw, catalog) {
    if (typeof raw !== "string" || raw.trim().length < 10 || raw.length > 4096) {
      return { ok: false, error: "bad_url", explanation: explainError("bad_url") };
    }
    const trimmed = raw.trim();
    const rawPath = trimmed.split(/[?#]/)[0];
    if (/%2e%2e|%2f|%5c|%00|\\/i.test(rawPath)) {
      return { ok: false, error: "bad_path", explanation: explainError("bad_path") };
    }
    let url;
    try { url = new URL(trimmed); }
    catch { return { ok: false, error: "bad_url", explanation: explainError("bad_url") }; }
    let host;
    try { host = url.hostname.toLowerCase(); } catch { return { ok: false, error: "bad_url", explanation: explainError("bad_url") }; }
    const byHost = catalog?.byHost instanceof Map ? catalog.byHost : new Map((catalog?.destinations || []).map(item => [item.host, item]));
    const destination = byHost.get(host);
    if (url.protocol !== "https:") return { ok: false, error: "https_only", explanation: explainError("https_only"), destination: destination || null };
    if (url.username || url.password) return { ok: false, error: "no_credentials", explanation: explainError("no_credentials"), destination: destination || null };
    if (url.port && url.port !== "443") return { ok: false, error: "bad_port", explanation: explainError("bad_port"), destination: destination || null };
    if (!destination) return { ok: false, error: "host_not_allowed", explanation: explainError("host_not_allowed"), host };
    if (/%2e%2e|%2f|%5c|%00/i.test(url.pathname) || url.pathname.includes("\\")) {
      return { ok: false, error: "bad_path", explanation: explainError("bad_path"), destination };
    }
    const ext = pathExtension(url.pathname);
    if (!ext || ACTIVE_EXTENSIONS.has(ext) || !(destination.extensions || []).includes(ext)) {
      return { ok: false, error: "resource_not_allowed", explanation: explainError("resource_not_allowed"), destination, ext };
    }
    return { ok: true, destination, url, ext, host };
  }

  function emptyState() {
    return {
      version: STATE_VERSION,
      probes: {},
      cooldowns: {},
      lastSuccess: {},
      lastGatewayOkAt: 0,
      lastGatewayMs: 0,
      runtime: { proxyOk: 0, fallbacks: 0, byType: emptyResourceCounts(), lastOk: null, lastFallback: null, recent: [] }
    };
  }

  function finiteNumber(value, min = 0, max = 1e15) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : 0;
  }

  function cleanString(value, max = 80) {
    return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max) : "";
  }

  function normalizeHost(value) {
    const host = cleanString(value, 255).toLowerCase();
    return HOST_PATTERN.test(host) ? host : "";
  }

  function normalizeProbe(raw) {
    if (!raw || typeof raw !== "object") return null;
    const ok = raw.ok === true ? true : raw.ok === false ? false : null;
    const verified = ok === true && raw.verified === true;
    return {
      ok,
      verified,
      status: finiteNumber(raw.status, 0, 999),
      ms: finiteNumber(raw.ms, 0, 3600000),
      bytes: finiteNumber(raw.bytes, 0, 1e12),
      type: cleanString(raw.type, 64),
      checkedAt: finiteNumber(raw.checkedAt, 0, 1e15),
      error: typeof raw.error === "string" && ERRORS[raw.error] ? raw.error : null,
      note: cleanString(raw.note, 120),
      cached: raw.cached === true
    };
  }

  function normalizeCooldown(raw) {
    if (!raw || typeof raw !== "object") return null;
    const until = finiteNumber(raw.until, 0, 1e15);
    if (!until) return null;
    return { until, reason: cleanString(raw.reason, 40) || "failed" };
  }

  function normalizeState(raw) {
    const state = emptyState();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return state;
    if (raw.probes && typeof raw.probes === "object" && !Array.isArray(raw.probes)) {
      let count = 0;
      for (const [id, value] of Object.entries(raw.probes)) {
        if (count >= 40 || !/^[a-z0-9-]{1,32}$/.test(id)) continue;
        const probe = normalizeProbe(value);
        if (probe) { state.probes[id] = probe; count += 1; }
      }
    }
    if (raw.cooldowns && typeof raw.cooldowns === "object" && !Array.isArray(raw.cooldowns)) {
      let count = 0;
      for (const [key, value] of Object.entries(raw.cooldowns)) {
        const host = key === "gateway" || /^[a-z0-9-]{1,32}$/.test(key) ? key : normalizeHost(key);
        const cooldown = normalizeCooldown(value);
        if (host && cooldown && count < 60) { state.cooldowns[host] = cooldown; count += 1; }
      }
    }
    if (raw.lastSuccess && typeof raw.lastSuccess === "object" && !Array.isArray(raw.lastSuccess)) {
      let count = 0;
      for (const [key, value] of Object.entries(raw.lastSuccess)) {
        const name = key === "gateway" || /^[a-z0-9-]{1,32}$/.test(key) ? key : normalizeHost(key);
        const at = finiteNumber(value, 0, 1e15);
        if (name && at && count < 60) { state.lastSuccess[name] = at; count += 1; }
      }
    }
    state.lastGatewayOkAt = finiteNumber(raw.lastGatewayOkAt, 0, 1e15);
    state.lastGatewayMs = finiteNumber(raw.lastGatewayMs, 0, 3600000);
    const runtime = raw.runtime && typeof raw.runtime === "object" && !Array.isArray(raw.runtime) ? raw.runtime : {};
    state.runtime.proxyOk = finiteNumber(runtime.proxyOk, 0, 1e7);
    state.runtime.fallbacks = finiteNumber(runtime.fallbacks, 0, 1e7);
    state.runtime.byType = emptyResourceCounts();
    if (runtime.byType && typeof runtime.byType === "object" && !Array.isArray(runtime.byType)) {
      for (const type of RESOURCE_TYPES) state.runtime.byType[type] = finiteNumber(runtime.byType[type], 0, 1e7);
    }
    for (const key of ["lastOk", "lastFallback"]) {
      const entry = runtime[key];
      if (entry && typeof entry === "object") {
        const host = normalizeHost(entry.host);
        const at = finiteNumber(entry.at, 0, 1e15);
        if (host && at) state.runtime[key] = { host, at };
      }
    }
    if (Array.isArray(runtime.recent)) {
      state.runtime.recent = runtime.recent.slice(-MAX_RECENT_EVENTS).map(entry => {
        if (!entry || typeof entry !== "object") return null;
        const host = normalizeHost(entry.host);
        const at = finiteNumber(entry.at, 0, 1e15);
        const event = entry.event === "fallback" ? "fallback" : "proxy-ok";
        if (!host || !at) return null;
        const item = { event, host, at };
        if (event === "proxy-ok") item.resource = normalizeResourceType(entry.resource);
        return item;
      }).filter(Boolean);
    }
    return state;
  }

  function cooldownRemaining(state, key, now = Date.now()) {
    const entry = state?.cooldowns?.[key];
    if (!entry || !Number.isFinite(entry.until)) return 0;
    const left = entry.until - now;
    return left > 0 ? left : 0;
  }

  /* A failed test starts a short cooldown. A verified test clears it and saves
     the time of the last real success. A gateway reply alone is never enough. */
  function recordProbe(rawState, result, now = Date.now()) {
    const state = normalizeState(rawState);
    if (!result || typeof result !== "object" || !/^[a-z0-9-]{1,32}$/.test(String(result.id || ""))) return state;
    const id = String(result.id);
    const probe = normalizeProbe({ ...result, checkedAt: result.checkedAt || now });
    if (!probe) return state;
    state.probes[id] = probe;
    if (probe.ok === true && probe.verified) {
      state.lastSuccess[id] = probe.checkedAt || now;
      delete state.cooldowns[id];
    } else if (probe.ok === false) {
      const retry = Number(result.retryAfterSeconds);
      const cooldownMs = probe.error === "rate_limited" && Number.isFinite(retry) && retry > 0 ? Math.min(retry, 600) * 1000 : TEST_COOLDOWN_MS;
      state.cooldowns[id] = { until: now + cooldownMs, reason: probe.error || "failed" };
    } else {
      delete state.cooldowns[id];
    }
    return state;
  }

  function recordGatewayCheck(rawState, result, now = Date.now()) {
    const state = normalizeState(rawState);
    if (result?.ok === true) {
      state.lastGatewayOkAt = now;
      state.lastGatewayMs = finiteNumber(result.ms, 0, 3600000);
      state.lastSuccess.gateway = now;
      delete state.cooldowns.gateway;
    } else if (result?.checked) {
      const retry = Number(result.retryAfterSeconds);
      const ms = result.error === "rate_limited" && Number.isFinite(retry) && retry > 0 ? Math.min(retry, 600) * 1000 : GATEWAY_COOLDOWN_MS;
      state.cooldowns.gateway = { until: now + ms, reason: result.error || "network_error" };
    }
    return state;
  }

  function noteRuntimeEvent(rawState, event, now = Date.now()) {
    const state = normalizeState(rawState);
    if (!event || typeof event !== "object") return state;
    const host = normalizeHost(event.host);
    if (!host) return state;
    const kind = event.event === "fallback" ? "fallback" : event.event === "proxy-ok" ? "proxy-ok" : "";
    if (!kind) return state;
    if (kind === "proxy-ok") {
      const resource = normalizeResourceType(event.resource);
      state.runtime.proxyOk += 1;
      state.runtime.byType[resource] += 1;
      state.runtime.lastOk = { host, at: now };
      state.lastSuccess[host] = now;
      delete state.cooldowns[host];
      state.runtime.recent.push({ event: kind, host, at: now, resource });
    } else {
      state.runtime.fallbacks += 1;
      state.runtime.lastFallback = { host, at: now };
      state.cooldowns[host] = { until: now + FALLBACK_COOLDOWN_MS, reason: "fallback" };
      state.runtime.recent.push({ event: kind, host, at: now });
    }
    if (state.runtime.recent.length > MAX_RECENT_EVENTS) state.runtime.recent = state.runtime.recent.slice(-MAX_RECENT_EVENTS);
    return state;
  }

  /* Decide if the page should rewrite a host through the gateway right now. */
  function canRouteHost(state, gateway, host, now = Date.now()) {
    if (gateway?.online === false) return false;
    if (!gateway?.ok || !gateway?.checked) return false;
    const at = Number(gateway.at);
    if (!Number.isFinite(at) || at <= 0 || now - at > ROUTING_STALE_MS) return false;
    if (cooldownRemaining(state, "gateway", now) > 0) return false;
    const clean = normalizeHost(host);
    if (!clean) return false;
    return cooldownRemaining(state, clean, now) === 0;
  }

  /* Explain the current routing mode in one place. Routing is paused rather
     than silent when the gateway is unchecked, stale, offline or cooling down. */
  function routingStatus(rawState, gateway, preference, now = Date.now()) {
    const state = normalizeState(rawState);
    const info = gateway && typeof gateway === "object" ? gateway : {};
    const checked = info.checked === true;
    const ok = checked && info.ok === true;
    const at = finiteNumber(info.at, 0, 1e15);
    const ageMs = at > 0 ? Math.max(0, now - at) : 0;
    const stale = ok && ageMs > ROUTING_STALE_MS;
    const cooldownMs = cooldownRemaining(state, "gateway", now);
    const base = { active: false, paused: false, state: "off", label: "Routing off", detail: "Games load directly from their original sources.", ageMs, cooldownMs, retryAt: 0, code: null };
    if (preference !== true) return base;
    if (info.online === false) {
      return { ...base, paused: true, state: "offline", label: "Routing paused · offline", detail: "This device is offline, so games load directly. Routing resumes automatically when the connection returns.", code: "network_error" };
    }
    if (ok && !stale && cooldownMs === 0) {
      return { ...base, active: true, state: "active", label: "Routing active", detail: `Gateway checked ${formatRelative(at, now)}. Approved game files load through the gateway with direct fallback ready.` };
    }
    if (info.checking === true) {
      return { ...base, paused: true, state: "checking", label: "Checking gateway…", detail: "Proxy routing is paused while the gateway is checked. Games load directly until the check finishes. The check runs automatically." };
    }
    if (ok && stale) {
      return { ...base, paused: true, state: "stale", label: "Routing paused · gateway check due", detail: "The last gateway check is more than 10 minutes old. Routing pauses so games never wait on an old result. A fresh check starts automatically, and routing resumes when it passes." };
    }
    if (!checked) {
      return { ...base, paused: true, state: "unchecked", label: "Routing paused · gateway not checked", detail: "The gateway has not been checked yet. The first check starts automatically. Games load directly until it passes." };
    }
    const rawCode = typeof info.error === "string" ? info.error : "";
    const reason = state.cooldowns.gateway?.reason || "";
    const code = ERRORS[rawCode] ? rawCode : ERRORS[reason] ? reason : "gateway_unavailable";
    const explanation = explainError(code);
    const waitText = cooldownMs > 0 ? ` Next automatic check in ${formatSeconds(cooldownMs)}.` : " The gateway is rechecked automatically.";
    return { ...base, paused: true, state: "unavailable", label: "Routing paused · gateway unavailable", detail: `${explanation.title}. ${explanation.meaning} Games load directly meanwhile.${waitText}`, code, retryAt: cooldownMs > 0 ? now + cooldownMs : 0 };
  }

  /* Decide when the client should check the gateway metadata again. Healthy
     routing refreshes before it goes stale; failures wait for the cooldown. */
  function gatewayCheckDue(rawState, gateway, preference, now = Date.now()) {
    const state = normalizeState(rawState);
    const info = gateway && typeof gateway === "object" ? gateway : {};
    if (preference !== true) return { due: false, reason: "off", waitMs: 0 };
    if (info.online === false) return { due: false, reason: "offline", waitMs: 0 };
    if (info.checking === true) return { due: false, reason: "checking", waitMs: 0 };
    if (info.checked !== true) return { due: true, reason: "initial", waitMs: 0 };
    const at = finiteNumber(info.at, 0, 1e15);
    const age = at > 0 ? Math.max(0, now - at) : Infinity;
    if (info.ok === true) {
      if (age >= GATEWAY_TTL_MS) return { due: true, reason: age > ROUTING_STALE_MS ? "stale" : "refresh", waitMs: 0 };
      return { due: false, reason: "fresh", waitMs: Math.max(0, GATEWAY_TTL_MS - age) };
    }
    const left = cooldownRemaining(state, "gateway", now);
    if (left > 0) return { due: false, reason: "cooldown", waitMs: left };
    if (age >= GATEWAY_COOLDOWN_MS) return { due: true, reason: "retry", waitMs: 0 };
    return { due: false, reason: "cooldown", waitMs: Math.max(0, GATEWAY_COOLDOWN_MS - age) };
  }

  function destinationView(state, destination, now = Date.now()) {
    const normalized = normalizeState(state);
    const probe = normalized.probes[destination.id] || null;
    const cooldownMs = cooldownRemaining(normalized, destination.id, now);
    const lastSuccessAt = normalized.lastSuccess[destination.id] || 0;
    let status = "untested";
    let label = "Not tested";
    let detail = destination.probe ? "Run a check to measure this destination." : "No test file is configured for this host. Test one URL with the checker below.";
    let code = null;
    if (!destination.probe) {
      status = "untested";
      label = "No test file";
    } else if (probe?.ok === true && probe.verified) {
      status = "working";
      label = `Working · ${formatMs(probe.ms)}`;
      detail = `${probe.type || "File"} · ${formatBytes(probe.bytes)} read and checked${probe.cached ? " · cached result" : ""}`;
    } else if (probe?.ok === true && !probe.verified) {
      status = "unverified";
      label = "Not verified";
      detail = "The browser reached the host directly, but it cannot read or check the file without the gateway.";
    } else if (probe?.ok === false) {
      status = "failed";
      code = probe.error || "unknown";
      const explanation = explainError(code, { upstreamStatus: probe.status });
      label = explanation.title;
      detail = `${explanation.meaning} ${explanation.action}`;
    } else if (probe?.note) {
      detail = probe.note;
    }
    if (cooldownMs > 0) {
      status = "cooldown";
      label = `Retry in ${formatSeconds(cooldownMs)}`;
      const reason = normalized.cooldowns[destination.id]?.reason || "failed";
      detail = reason === "fallback"
        ? "A game file switched to its direct address after a gateway problem. This host is skipped until the countdown ends."
        : `${explainError(reason).title}. This test is paused until the countdown ends.`;
    }
    return { status, label, detail, cooldownMs, lastSuccessAt, probe, code };
  }

  function summarizeDestinations(state, destinations, now = Date.now()) {
    const totals = { working: 0, failed: 0, untested: 0, unverified: 0, cooldown: 0, total: 0 };
    for (const destination of destinations || []) {
      const view = destinationView(state, destination, now);
      totals[view.status] = (totals[view.status] || 0) + 1;
      totals.total += 1;
    }
    return totals;
  }

  /* Plain-text report the user can copy. It never includes IP addresses,
     cookies, storage keys or full file URLs with query values. */
  function buildDiagnostics({ state, destinations, gateway, now = Date.now(), page = "", userAgent = "", online = null } = {}) {
    const normalized = normalizeState(state);
    const list = Array.isArray(destinations) ? destinations : [];
    const lines = [];
    lines.push("TurboGames Proxy Diagnostic Report");
    lines.push(`Generated: ${formatReportTime(now)}`);
    lines.push(`Page: ${cleanString(page, 240) || "unknown"}`);
    lines.push(`Network: ${online === true ? "online" : online === false ? "offline" : "unknown"}`);
    lines.push(`Browser: ${cleanString(userAgent, 200) || "unknown"}`);
    lines.push("");
    lines.push("Routing");
    lines.push(`- Saved preference: ${gateway?.preference ? "proxy routing on, direct fallback ready" : "direct only"}`);
    lines.push(`- Gateway status: ${gateway?.checking ? "checking" : gateway?.ok ? "online" : gateway?.checked ? "unavailable" : "not checked"}`);
    lines.push(`- Gateway response: ${gateway?.ms ? formatMs(gateway.ms) : "—"}`);
    lines.push(`- Gateway last checked: ${gateway?.at ? formatReportTime(gateway.at) : "never"}`);
    lines.push(`- Last gateway success: ${normalized.lastGatewayOkAt ? formatReportTime(normalized.lastGatewayOkAt) : "never"}`);
    const routing = routingStatus(normalized, gateway, gateway?.preference === true, now);
    lines.push(`- Routing state: ${routing.label}${routing.detail ? ` — ${routing.detail}` : ""}`);
    if (gateway?.preference === true) {
      const plan = gatewayCheckDue(normalized, gateway, true, now);
      lines.push(`- Automatic gateway check: ${plan.due ? "due now" : plan.waitMs > 0 ? `in ${formatSeconds(plan.waitMs)}` : plan.reason}`);
    }
    if (gateway?.error) lines.push(`- Gateway error: ${explainError(gateway.error).text}`);
    if (gateway?.policy) {
      const policy = gateway.policy;
      lines.push(`- Limits: ${policy.maxFileMb || "?"} MB per file, ${policy.timeoutSeconds || "?"} s per request, ${policy.redirects ?? "?"} redirects, ${policy.perIpPerMinute || "?"} file requests per minute, ${policy.probesPerIpPerMinute || "?"} tests per minute`);
      lines.push(`- Allowed methods: ${Array.isArray(policy.methods) ? policy.methods.join(", ") : "GET, HEAD"}`);
    }
    lines.push("- Proxied game files that loaded: " + normalized.runtime.proxyOk);
    const breakdown = formatResourceCounts(normalized.runtime.byType);
    if (breakdown) lines.push("- Proxied load breakdown: " + breakdown);
    lines.push("- Direct fallbacks after a proxy failure: " + normalized.runtime.fallbacks);
    if (normalized.runtime.lastOk) lines.push(`- Last proxied file loaded: ${normalized.runtime.lastOk.host} at ${formatReportTime(normalized.runtime.lastOk.at)}`);
    if (normalized.runtime.lastFallback) lines.push(`- Last direct fallback: ${normalized.runtime.lastFallback.host} at ${formatReportTime(normalized.runtime.lastFallback.at)}`);
    lines.push("");
    lines.push("Approved destinations (a working result needs verified file data, not only a gateway reply)");
    if (!list.length) lines.push("- No destination list loaded");
    for (const destination of list) {
      const view = destinationView(normalized, destination, now);
      const probe = view.probe;
      const cooldown = view.cooldownMs;
      const bits = [`- ${destination.name} (${destination.host}): ${view.label}`];
      if (probe?.ok === true && probe.verified) {
        bits.push(`${formatMs(probe.ms)}`, `HTTP ${probe.status}`, `${probe.type || "file"}`, `${formatBytes(probe.bytes)} sampled`);
      } else {
        if (cooldown > 0) bits.push(`${formatSeconds(cooldown)} left`);
        if (probe?.error) bits.push(`code ${probe.error}`);
      }
      if (probe?.checkedAt) bits.push(`checked ${formatReportTime(probe.checkedAt)}`);
      bits.push(`last success ${view.lastSuccessAt ? formatReportTime(view.lastSuccessAt) : "never"}`);
      lines.push(bits.join(" · "));
    }
    lines.push("");
    lines.push("Recent recovery events (newest last)");
    if (!normalized.runtime.recent.length) lines.push("- None in this browser");
    for (const entry of normalized.runtime.recent) {
      const kind = entry.event === "fallback" ? "direct fallback used for " : `proxied ${entry.resource && entry.resource !== "other" ? `${entry.resource} ` : "file "}loaded for `;
      lines.push(`- ${formatReportTime(entry.at)} ${kind}${entry.host}`);
    }
    lines.push("");
    lines.push("Notes");
    lines.push("- Only approved HTTPS game-resource files use the gateway. HTML, SVG, Flash, PDF, archives from non-ROM hosts, scripts outside approved hosts and personal data never pass through.");
    lines.push("- Remote game code runs in a sandboxed frame with an opaque origin. Proxied files never run under the TurboGames page origin.");
    lines.push("- A failed proxied script loads its direct address at the same point in the page. A failed style, image or media file restores its direct address.");
    return lines.join("\n");
  }

  return Object.freeze({
    VERSION, STATE_VERSION, PROBE_TTL_MS, GATEWAY_TTL_MS, ROUTING_STALE_MS, TEST_COOLDOWN_MS, FALLBACK_COOLDOWN_MS, GATEWAY_COOLDOWN_MS, GATEWAY_BACKOFF_MAX_MS, RESOURCE_TYPES,
    ERRORS, explainError, formatMs, formatBytes, formatRelative, formatSeconds, formatReportTime, formatResourceCounts,
    emptyResourceCounts, normalizeResourceType,
    checkUrl, emptyState, normalizeState, normalizeHost, cooldownRemaining, recordProbe, recordGatewayCheck,
    noteRuntimeEvent, canRouteHost, routingStatus, gatewayCheckDue, destinationView, summarizeDestinations, buildDiagnostics
  });
});
