/* Shared download recovery for every local game loader.
   Bounded retries, byte-range resume, partial-file reuse, integrity checks,
   approved identical-source fallback, connection awareness and a clear UI. */
(function (global) {
  "use strict";
  const TRANSIENT_STATUSES = [408, 425, 429, 500, 502, 503, 504];
  const DEFAULTS = Object.freeze({
    attempts: 4,
    retryBaseMs: 500,
    retryMaxMs: 4000,
    maxRetryAfterMs: 30000,
    stallMs: 20000,
    offlineWaitMs: 60000,
    jitter: true
  });
  const MAGIC = {
    zip: [0x50, 0x4b],
    "7z": [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c],
    wasm: [0x00, 0x61, 0x73, 0x6d],
    gzip: [0x1f, 0x8b],
    png: [0x89, 0x50, 0x4e, 0x47]
  };
  // Capture the browser's own fetch and timers before compatibility wrappers replace them.
  const nativeFetch = typeof global.fetch === "function" ? global.fetch.bind(global) : null;
  const timerSet = typeof setTimeout === "function" ? setTimeout : global.setTimeout;
  const timerClear = typeof clearTimeout === "function" ? clearTimeout : global.clearTimeout;
  const intervalSet = typeof setInterval === "function" ? setInterval : global.setInterval;
  const intervalClear = typeof clearInterval === "function" ? clearInterval : global.clearInterval;

  function isTransientStatus(status) {
    return TRANSIENT_STATUSES.includes(status);
  }

  function downloadError(message, props) {
    const error = new Error(message);
    error.turboDownload = true;
    Object.assign(error, props || {});
    return error;
  }

  function cancelledError() {
    return downloadError("Download cancelled.", { code: "cancelled", name: "AbortError", retryable: false });
  }

  function abortError() {
    try { return new DOMException("The download was cancelled.", "AbortError"); }
    catch { return cancelledError(); }
  }

  function formatBytes(bytes) {
    const value = Math.max(0, Number(bytes) || 0);
    if (value < 1024) return Math.round(value) + " B";
    if (value < 1048576) return (value / 1024).toFixed(value < 10240 ? 1 : 0) + " KB";
    return (value / 1048576).toFixed(1) + " MB";
  }

  function formatSeconds(ms) {
    if (ms < 1000) return "<1 s";
    const seconds = ms / 1000;
    return (seconds < 10 && Math.abs(seconds - Math.round(seconds)) > 0.05 ? seconds.toFixed(1) : Math.round(seconds)) + " s";
  }

  function parseRetryAfter(value, now = Date.now()) {
    if (typeof value !== "string") return null;
    const text = value.trim();
    if (!text) return null;
    if (/^\d+$/.test(text)) return Math.max(0, Number(text) * 1000);
    const at = Date.parse(text);
    return Number.isFinite(at) ? Math.max(0, at - now) : null;
  }

  // Only pinned public GitHub revisions qualify: both addresses return the
  // exact same bytes for the same commit. Never guess a branch or another game.
  function alternateSources(url) {
    try {
      if (typeof url !== "string" || /[?#]/.test(url)) {
        const parsed = new URL(url);
        const query = parsed.search;
        const clean = parsed.origin + parsed.pathname;
        const found = alternateSources(clean);
        return found.map(item => item + query);
      }
      const parsed = new URL(url);
      let match;
      if (parsed.hostname === "cdn.jsdelivr.net"
          && (match = parsed.pathname.match(/^\/gh\/([\w.-]+\/[\w.-]+)@([a-f0-9]{40})(\/.*)$/))) {
        return ["https://raw.githubusercontent.com/" + match[1] + "/" + match[2] + match[3]];
      }
      if (parsed.hostname === "raw.githubusercontent.com"
          && (match = parsed.pathname.match(/^\/([\w.-]+\/[\w.-]+)\/([a-f0-9]{40})(\/.*)$/))) {
        return ["https://cdn.jsdelivr.net/gh/" + match[1] + "@" + match[2] + match[3]];
      }
    } catch { /* Unusual or relative addresses have no alternate. */ }
    return [];
  }

  // GitHub Raw rejects the CORS preflight that Range triggers. Its files
  // resume from the start of the affected part, while completed parts stay.
  function rangeAllowed(url) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return !(host === "raw.githubusercontent.com" || host === "githubusercontent.com" || host.endsWith(".githubusercontent.com"));
    } catch { return true; }
  }

  function connectionWorkers(limit, nav) {
    const connection = nav && nav.connection ? nav.connection : {};
    const type = String(connection.effectiveType || "");
    if (connection.saveData === true || /^(slow-2g|2g)$/i.test(type)) return 1;
    const lowMemory = Number(nav && nav.deviceMemory) > 0 && Number(nav.deviceMemory) <= 2;
    if (/^3g$/i.test(type) || lowMemory) return Math.max(1, Math.min(2, limit));
    return Math.max(1, limit);
  }

  function fileNameFromUrl(url) {
    try {
      const name = decodeURIComponent(new URL(String(url), "https://game.local/").pathname.split("/").pop() || "game file");
      return name || "game file";
    } catch { return "game file"; }
  }

  function createState(spec) {
    if (spec && Array.isArray(spec.chunks)) return spec;
    const url = typeof spec === "string" ? spec : spec.url;
    return {
      url,
      name: (spec && spec.name) || fileNameFromUrl(url),
      alternates: spec && spec.alternates ? spec.alternates.slice() : alternateSources(url),
      expectedMagic: spec && spec.expectedMagic ? spec.expectedMagic : null,
      chunks: [],
      received: 0,
      total: null,
      done: false,
      blob: null,
      contentType: "",
      sourceIndex: 0,
      error: null,
      phase: "waiting"
    };
  }

  function resetState(state) {
    state.chunks = [];
    state.received = 0;
    state.total = null;
    state.blob = null;
    state.contentType = "";
    state.done = false;
  }

  function normalizeOptions(options) {
    const input = options || {};
    const result = Object.assign({}, DEFAULTS);
    for (const [key, value] of Object.entries(input)) {
      if (value !== undefined) result[key] = value;
    }
    result.attempts = Math.max(1, Math.min(10, Number(result.attempts) || DEFAULTS.attempts));
    result.retryBaseMs = Math.max(0, Number(result.retryBaseMs));
    result.retryMaxMs = Math.max(result.retryBaseMs, Number(result.retryMaxMs));
    result.maxRetryAfterMs = Math.max(0, Number(result.maxRetryAfterMs));
    result.stallMs = Math.max(1, Number(result.stallMs));
    result.offlineWaitMs = Math.max(0, Number(result.offlineWaitMs));
    result.fetchImpl = typeof input.fetchImpl === "function" ? input.fetchImpl : nativeFetch;
    result.requestInit = input.requestInit && typeof input.requestInit === "object" ? input.requestInit : null;
    return result;
  }

  function isOnline(opts) {
    if (typeof opts.isOnline === "function") return Boolean(opts.isOnline());
    return global.navigator?.onLine !== false;
  }

  function backoffMs(attempt, opts) {
    const base = Math.min(opts.retryMaxMs, opts.retryBaseMs * (2 ** Math.max(0, attempt - 1)));
    if (!opts.jitter) return base;
    return Math.round(base * (0.85 + Math.random() * 0.3));
  }

  function checkAborted(signal) {
    if (signal?.aborted) throw cancelledError();
  }

  function sleep(ms, signal) {
    if (!ms) { checkAborted(signal); return Promise.resolve(); }
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = error => {
        if (settled) return;
        settled = true;
        timerClear(timer);
        signal?.removeEventListener?.("abort", onAbort);
        if (error) reject(error); else resolve();
      };
      const onAbort = () => finish(cancelledError());
      const timer = timerSet(() => finish(), ms);
      if (signal) {
        if (signal.aborted) { finish(cancelledError()); return; }
        signal.addEventListener("abort", onAbort, { once: true });
      }
    });
  }

  function waitForOnline(opts, signal, emit, state) {
    checkAborted(signal);
    if (isOnline(opts)) return null;
    emit({
      type: "waiting", index: state.index, state, reason: "offline",
      message: "You appear to be offline. Waiting for the internet connection to return."
    });
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer;
      let poll;
      const finish = error => {
        if (settled) return;
        settled = true;
        timerClear(timer);
        intervalClear(poll);
        global.removeEventListener?.("online", onOnline);
        signal?.removeEventListener?.("abort", onAbort);
        if (error) reject(error); else resolve();
      };
      const onOnline = () => { if (isOnline(opts)) finish(); };
      const onAbort = () => finish(cancelledError());
      global.addEventListener?.("online", onOnline);
      signal?.addEventListener?.("abort", onAbort, { once: true });
      poll = intervalSet(() => { if (isOnline(opts)) finish(); }, 200);
      timer = timerSet(() => {
        if (isOnline(opts)) finish();
        else finish(downloadError("No internet connection. Check your connection, then select Retry.", {
          code: "offline", retryable: false, allowAlternate: false
        }));
      }, opts.offlineWaitMs);
    });
  }

  function headerTotal(headers) {
    if (!headers || typeof headers.get !== "function") return null;
    if (headers.get("content-encoding")) return null;
    const raw = headers.get("content-length");
    if (!raw || !/^\d+$/.test(String(raw).trim())) return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }

  function parseContentRange(value) {
    const match = String(value || "").trim().match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
    if (!match) return null;
    const start = Number(match[1]);
    const end = Number(match[2]);
    const total = match[3] === "*" ? null : Number(match[3]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) return null;
    if (total !== null && (!Number.isSafeInteger(total) || end >= total)) return null;
    return { start, end, total };
  }

  function cancelBody(response) {
    try { response?.body?.cancel?.().catch?.(() => {}); } catch {}
  }

  function httpError(response) {
    const status = response.status;
    const retryAfterMs = parseRetryAfter(response.headers?.get?.("retry-after"));
    const base = { status, statusText: response.statusText || "", retryAfterMs };
    if (status === 429) {
      return downloadError("The server is busy (HTTP 429).", Object.assign(base, {
        code: "rate_limited", rateLimited: true, retryable: true, allowAlternate: true
      }));
    }
    if ([408, 425, 500, 502, 503, 504].includes(status)) {
      return downloadError("The server is temporarily unavailable (HTTP " + status + ").", Object.assign(base, {
        code: "server", retryable: true, allowAlternate: true
      }));
    }
    if (status === 403) {
      return downloadError("The server refused the file (HTTP 403: access denied).", Object.assign(base, {
        code: "forbidden", retryable: false, allowAlternate: true, immediateAlternate: true
      }));
    }
    if (status === 404) {
      return downloadError("The game file was not found (HTTP 404).", Object.assign(base, {
        code: "missing", retryable: false, allowAlternate: true, immediateAlternate: true
      }));
    }
    if (status === 410) {
      return downloadError("The game file is no longer available (HTTP 410).", Object.assign(base, {
        code: "gone", retryable: false, allowAlternate: true, immediateAlternate: true
      }));
    }
    return downloadError("The server returned HTTP " + status + ".", Object.assign(base, {
      code: "http", retryable: false
    }));
  }

  function networkError(raw, context) {
    if (context.signal?.aborted) return cancelledError();
    if (context.timedOut) {
      return downloadError("The download timed out after " + formatSeconds(context.stallMs) + " without data.", {
        code: "timeout", retryable: true, allowAlternate: true
      });
    }
    if (raw?.turboDownload) return raw;
    if (context.stallMs && /abort/i.test(String(raw?.name || "")) && !context.signal?.aborted) {
      return downloadError("The download timed out after " + formatSeconds(context.stallMs) + " without data.", {
        code: "timeout", retryable: true, allowAlternate: true
      });
    }
    return downloadError("The connection was interrupted.", {
      code: "network", retryable: true, allowAlternate: true, cause: raw
    });
  }

  function magicBytes(kind) {
    if (!kind) return null;
    if (Array.isArray(kind)) return kind;
    return MAGIC[kind] || null;
  }

  function validateMagic(state, opts) {
    const magic = magicBytes(opts.expectedMagic != null ? opts.expectedMagic : state.expectedMagic);
    if (!magic || !magic.length) return;
    const first = [];
    for (const chunk of state.chunks) {
      for (let i = 0; i < chunk.length && first.length < magic.length; i++) first.push(chunk[i]);
      if (first.length >= magic.length) break;
    }
    if (first.length < magic.length || magic.some((value, index) => first[index] !== value)) {
      resetState(state);
      throw downloadError("The downloaded file is damaged or incomplete (unexpected file contents).", {
        code: "corrupted", retryable: true, allowAlternate: true
      });
    }
  }

  async function attemptDownload(state, url, opts, emit, attempt) {
    const signal = opts.signal;
    const controller = new AbortController();
    let timedOut = false;
    let stallTimer = null;
    const onAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    const armStall = () => {
      if (stallTimer) timerClear(stallTimer);
      stallTimer = timerSet(() => { timedOut = true; controller.abort(); }, opts.stallMs);
    };
    let reader = null;
    try {
      armStall();
      const useRange = state.received > 0 && rangeAllowed(url);
      emit({
        type: "attempt", index: state.index, state, url, sourceIndex: state.sourceIndex,
        attempt, attempts: opts.attempts, rangeStart: useRange ? state.received : 0
      });
      let response;
      try {
        const init = Object.assign({}, opts.requestInit || {}, { method: "GET", signal: controller.signal });
        if (useRange) init.headers = Object.assign({}, init.headers || {}, { Range: "bytes=" + state.received + "-" });
        response = await opts.fetchImpl(url, init);
      } catch (raw) {
        throw networkError(raw, { signal, timedOut, stallMs: opts.stallMs });
      }
      armStall();
      const status = response.status;
      let rangeEnd = null;
      let rangeStart = 0;
      if (status === 416 && state.received > 0) {
        cancelBody(response);
        resetState(state);
        emit({ type: "restart", index: state.index, state, reason: "range-rejected" });
        throw downloadError("The server could not continue the partial file. Restarting this file.", {
          code: "incomplete", retryable: true, allowAlternate: true
        });
      }
      if (status === 206) {
        const range = parseContentRange(response.headers?.get?.("content-range"));
        if (!range) {
          cancelBody(response);
          resetState(state);
          throw downloadError("The server sent an invalid partial file response.", {
            code: "corrupted", retryable: true, allowAlternate: true
          });
        }
        if (range.start !== state.received) {
          cancelBody(response);
          if (range.start === 0) resetState(state);
          throw downloadError(range.start === 0
            ? "The server restarted the file from the beginning." : "The server sent an unexpected part of the file.", {
            code: "incomplete", retryable: true, allowAlternate: true
          });
        }
        if (range.total !== null) {
          if (state.total !== null && state.total !== range.total) {
            cancelBody(response);
            resetState(state);
            throw downloadError("The file size changed during the download.", {
              code: "corrupted", retryable: true, allowAlternate: true
            });
          }
          state.total = range.total;
        }
        rangeStart = range.start;
        rangeEnd = range.end;
      } else if (status >= 200 && status < 300) {
        if (state.received > 0) {
          emit({ type: "restart", index: state.index, state, reason: "range-ignored" });
          resetState(state);
        }
        state.total = headerTotal(response.headers);
      } else {
        const error = httpError(response);
        cancelBody(response);
        throw error;
      }
      const type = String(response.headers?.get?.("content-type") || "").split(";")[0].trim().toLowerCase();
      if (type === "text/html" || type === "application/xhtml+xml") {
        cancelBody(response);
        resetState(state);
        throw downloadError("The download returned a web page instead of a game file.", {
          code: "corrupted", retryable: true, allowAlternate: true
        });
      }
      if (!state.contentType && type) state.contentType = type;
      const sessionStart = state.received;
      let sessionBytes = 0;
      if (response.body && typeof response.body.getReader === "function") {
        reader = response.body.getReader();
        for (;;) {
          let result;
          try { result = await reader.read(); }
          catch (raw) { throw networkError(raw, { signal, timedOut, stallMs: opts.stallMs }); }
          if (result.done) break;
          armStall();
          const chunk = result.value;
          if (!chunk || !chunk.byteLength) continue;
          const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
          const overSize = (rangeEnd !== null && sessionBytes + bytes.byteLength > rangeEnd - rangeStart + 1)
            || (rangeEnd === null && state.total !== null && state.received + bytes.byteLength > state.total);
          if (overSize) {
            resetState(state);
            throw downloadError("The downloaded file size does not match the server size.", {
              code: "corrupted", retryable: true, allowAlternate: true
            });
          }
          state.chunks.push(bytes);
          state.received += bytes.byteLength;
          sessionBytes += bytes.byteLength;
          emit({ type: "bytes", index: state.index, state, delta: bytes.byteLength, received: state.received, total: state.total });
        }
        try { reader.releaseLock(); } catch {}
        reader = null;
      } else {
        const buffer = new Uint8Array(await response.arrayBuffer());
        if (buffer.byteLength) {
          state.chunks.push(buffer);
          state.received += buffer.byteLength;
          sessionBytes += buffer.byteLength;
          emit({ type: "bytes", index: state.index, state, delta: buffer.byteLength, received: state.received, total: state.total });
        }
      }
      if (stallTimer) { timerClear(stallTimer); stallTimer = null; }
      if (rangeEnd !== null) {
        const expected = rangeEnd - rangeStart + 1;
        if (sessionBytes !== expected) {
          if (sessionBytes > expected) {
            resetState(state);
            throw downloadError("The server sent more data than it declared.", {
              code: "corrupted", retryable: true, allowAlternate: true
            });
          }
          throw downloadError("The download stopped early (" + formatBytes(state.received) +
            (state.total !== null ? " of " + formatBytes(state.total) : "") + ").", {
            code: "incomplete", retryable: true, allowAlternate: true
          });
        }
      }
      if (state.total !== null) {
        if (state.received < state.total) {
          throw downloadError("The download stopped early (" + formatBytes(state.received) +
            " of " + formatBytes(state.total) + ").", {
            code: "incomplete", retryable: true, allowAlternate: true
          });
        }
        if (state.received > state.total) {
          resetState(state);
          throw downloadError("The downloaded file size does not match the server size.", {
            code: "corrupted", retryable: true, allowAlternate: true
          });
        }
      }
      if (!state.received) {
        resetState(state);
        throw downloadError("A game file was empty.", { code: "empty", retryable: true, allowAlternate: true });
      }
      validateMagic(state, opts);
      state.blob = new Blob(state.chunks, { type: state.contentType || "application/octet-stream" });
      state.done = true;
      state.phase = "done";
      state.error = null;
      state.attempts = attempt;
      return state.blob;
    } catch (raw) {
      const error = networkError(raw, { signal, timedOut, stallMs: opts.stallMs });
      if (signal?.aborted) throw cancelledError();
      throw error;
    } finally {
      if (stallTimer) timerClear(stallTimer);
      if (reader) { try { await reader.cancel(); } catch {} }
      signal?.removeEventListener?.("abort", onAbort);
    }
  }

  async function downloadState(state, options, emit = () => {}) {
    const opts = normalizeOptions(options);
    if (!opts.fetchImpl) throw downloadError("Downloading is not supported in this browser.", { code: "unsupported", retryable: false });
    if (state.done && state.blob) return state.blob;
    const signal = opts.signal;
    checkAborted(signal);
    const urls = [state.url].concat(state.alternates || alternateSources(state.url), opts.alternates || [])
      .filter((value, index, all) => typeof value === "string" && value && all.indexOf(value) === index);
    let sourceIndex = 0;
    let lastError = null;
    const startedAt = Date.now();
    outer: while (sourceIndex < urls.length) {
      const url = urls[sourceIndex];
      state.sourceIndex = sourceIndex;
      state.source = sourceIndex;
      state.phase = "downloading";
      for (let attempt = 1; attempt <= opts.attempts; attempt++) {
        const onlineWait = waitForOnline(opts, signal, emit, state);
        if (onlineWait) await onlineWait;
        checkAborted(signal);
        state.attempts = attempt;
        try {
          return await attemptDownload(state, url, opts, emit, attempt);
        } catch (raw) {
          const error = raw?.turboDownload ? raw : networkError(raw, { signal, stallMs: opts.stallMs });
          state.error = error;
          if (error.code === "cancelled" || signal?.aborted) throw cancelledError();
          lastError = error;
          const hasAlt = sourceIndex < urls.length - 1 && error.allowAlternate !== false;
          const switchSource = reason => {
            const next = urls[sourceIndex + 1];
            emit({
              type: "alternate", index: state.index, state, from: url, to: next, reason,
              message: error.message + " Trying an approved alternate source."
            });
            sourceIndex++;
            state.sourceIndex = sourceIndex;
            state.error = null;
            state.attempts = 0;
          };
          if (error.immediateAlternate && hasAlt) { switchSource(); continue outer; }
          if (!error.retryable) throw error;
          const retryAfter = error.retryAfterMs;
          if (retryAfter !== null && retryAfter !== undefined && retryAfter > opts.maxRetryAfterMs) {
            if (hasAlt) { switchSource(); continue outer; }
            error.message = error.message.replace(/\.?$/, ".") + " Retry again in " + Math.ceil(retryAfter / 1000) + " seconds.";
            throw error;
          }
          if (attempt >= opts.attempts) {
            if (hasAlt) { switchSource(); continue outer; }
            throw error;
          }
          const delayMs = retryAfter !== null && retryAfter !== undefined
            ? Math.min(retryAfter, opts.maxRetryAfterMs) : backoffMs(attempt, opts);
          emit({
            type: "retry", index: state.index, state, error, url, attempt, attempts: opts.attempts,
            delayMs, retryAt: Date.now() + delayMs, received: state.received, total: state.total,
            message: error.message + " Retrying in " + formatSeconds(delayMs) + " (attempt " + (attempt + 1) + " of " + opts.attempts + ")."
          });
          await sleep(delayMs, signal);
        }
      }
    }
    throw lastError || downloadError("The game file could not be downloaded.", { code: "failed", retryable: false });
  }

  async function downloadQueue(items, options = {}) {
    const opts = normalizeOptions(options);
    const emit = typeof options.onEvent === "function" ? options.onEvent : () => {};
    const states = items.map((item, index) => {
      const state = createState(item);
      state.index = index;
      return state;
    });
    const only = options.only ? new Set(options.only) : null;
    const pending = states.map((state, index) => index)
      .filter(index => !states[index].done && (!only || only.has(index)));
    if (!pending.length) return states;
    const limit = Math.max(1, Math.min(8, Number(options.maxWorkers) || 3));
    const workers = connectionWorkers(limit, options.navigator !== undefined ? options.navigator : global.navigator);
    const local = new AbortController();
    const outerSignal = options.signal;
    const onOuterAbort = () => local.abort();
    if (outerSignal) {
      if (outerSignal.aborted) local.abort();
      else outerSignal.addEventListener("abort", onOuterAbort, { once: true });
    }
    let cursor = 0;
    let firstError = null;
    emit({ type: "queue-start", states, pending: pending.slice(), workers });
    async function worker() {
      for (;;) {
        if (local.signal.aborted || cursor >= pending.length) return;
        const index = pending[cursor++];
        const state = states[index];
        if (state.done) continue;
        state.error = null;
        state.phase = "downloading";
        emit({ type: "file-start", index, state });
        try {
          await downloadState(state, Object.assign({}, options, { signal: local.signal }), emit);
          emit({ type: "file-done", index, state });
        } catch (error) {
          if (error.code === "cancelled" && !outerSignal?.aborted) {
            state.phase = "waiting";
            state.error = null;
            return;
          }
          state.error = error;
          state.phase = "failed";
          error.index = index;
          error.fileName = state.name;
          if (!firstError) {
            firstError = error;
            emit({ type: "file-failed", index, state, error });
            local.abort();
          }
          return;
        }
      }
    }
    try {
      await Promise.allSettled(Array.from({ length: Math.min(workers, pending.length) }, worker));
    } finally {
      outerSignal?.removeEventListener?.("abort", onOuterAbort);
    }
    if (outerSignal?.aborted) throw cancelledError();
    if (firstError) throw firstError;
    emit({ type: "queue-end", states });
    return states;
  }

  async function fetchRecovered(source, init = {}) {
    const url = typeof source === "string" ? source : source?.url;
    const headers = init && init.headers instanceof Headers ? init.headers : new Headers(init?.headers || {});
    const method = String(init?.method || source?.method || "GET").toUpperCase();
    if (!url || method !== "GET" || init?.body || headers.has("range")) {
      if (!nativeFetch) throw new TypeError("Failed to fetch");
      return nativeFetch(source, init);
    }
    const state = createState({ url });
    const requestInit = {};
    for (const key of ["credentials", "mode", "cache", "redirect", "referrer", "referrerPolicy"]) {
      if (init[key] !== undefined) requestInit[key] = init[key];
    }
    const customHeaders = {};
    try {
      for (const [name, value] of headers.entries()) customHeaders[name] = value;
    } catch {}
    if (Object.keys(customHeaders).length) requestInit.headers = customHeaders;
    try {
      await downloadState(state, { signal: init.signal, requestInit });
      const responseHeaders = new Headers();
      if (state.contentType) responseHeaders.set("Content-Type", state.contentType);
      responseHeaders.set("Content-Length", String(state.blob.size));
      responseHeaders.set("X-Turbo-Source", state.source === 0 ? "primary" : "alternate");
      return new Response(state.blob, { status: 200, statusText: "OK", headers: responseHeaders });
    } catch (error) {
      if (error.code === "cancelled" || init.signal?.aborted) throw abortError();
      if (error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        return new Response(null, { status: error.status, statusText: error.statusText || "" });
      }
      const failure = new TypeError(error.message || "Failed to fetch");
      failure.cause = error;
      throw failure;
    }
  }

  // Shared download panel for game frames. It reports only real state and
  // real byte counts. Each failed file has its own Retry button.
  function createPanel(doc, options = {}) {
    if (!doc || typeof doc.createElement !== "function") return null;
    const mount = options.mount || doc.body || doc.documentElement;
    if (!mount || typeof mount.appendChild !== "function") return null;
    const root = doc.createElement("section");
    if (!root || typeof root.setAttribute !== "function" || !root.style) return null;
    root.className = "turbo-download-panel" + (options.className ? " " + options.className : "");
    if (options.id) root.id = options.id;
    root.setAttribute("data-turbo-download", "");
    root.setAttribute("role", "region");
    root.setAttribute("aria-label", options.title || "Game download");
    Object.assign(root.style, {
      boxSizing: "border-box", padding: "12px 14px", borderRadius: "14px",
      background: "rgba(16,24,40,.96)", color: "#fff",
      font: "500 13px/1.4 system-ui, sans-serif", textAlign: "left",
      boxShadow: "0 8px 30px rgba(0,0,0,.45)", width: "min(440px, calc(100% - 20px))",
      maxHeight: "72vh", overflow: "auto", zIndex: "2147483646"
    });
    if (!options.inline) {
      Object.assign(root.style, { position: "fixed", left: "50%", bottom: "14px", transform: "translateX(-50%)" });
    } else {
      Object.assign(root.style, { position: "relative", margin: "12px auto 0" });
    }
    const head = doc.createElement("div");
    Object.assign(head.style, { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" });
    const title = doc.createElement("strong");
    title.textContent = options.title || "Downloading game files";
    Object.assign(title.style, { fontSize: "14px" });
    const cancel = doc.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel download";
    cancel.setAttribute("data-turbo-cancel", "");
    Object.assign(cancel.style, {
      font: "inherit", fontWeight: "700", minHeight: "36px", padding: "6px 10px", borderRadius: "9px",
      border: "1px solid rgba(255,255,255,.35)", background: "transparent", color: "#fff", cursor: "pointer"
    });
    head.append(title, cancel);
    const stage = doc.createElement("p");
    stage.setAttribute("role", "status");
    stage.setAttribute("aria-live", "polite");
    Object.assign(stage.style, { margin: "8px 0 6px", minHeight: "1.4em" });
    const meter = doc.createElement("progress");
    meter.setAttribute("aria-label", "Game file download");
    Object.assign(meter.style, { width: "100%", height: "10px", accentColor: "#d6ff64" });
    meter.removeAttribute("value");
    const size = doc.createElement("p");
    Object.assign(size.style, { margin: "6px 0", color: "#cbd5e1", fontSize: "12px" });
    size.textContent = "";
    const list = doc.createElement("ul");
    Object.assign(list.style, { listStyle: "none", margin: "8px 0", padding: "0", display: "grid", gap: "6px", maxHeight: "30vh", overflow: "auto" });
    const actions = doc.createElement("div");
    Object.assign(actions.style, { display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "8px" });
    const retryAll = doc.createElement("button");
    retryAll.type = "button";
    retryAll.textContent = "Retry failed files";
    retryAll.hidden = true;
    Object.assign(retryAll.style, {
      font: "inherit", fontWeight: "700", minHeight: "38px", padding: "8px 12px", borderRadius: "9px",
      border: "0", background: "#d6ff64", color: "#0b1018", cursor: "pointer"
    });
    actions.append(retryAll);
    root.append(head, stage, meter, size, list, actions);
    mount.appendChild(root);
    const rows = [];
    let retryFileHandler = null;
    let retryAllHandler = null;
    let cancelHandler = null;
    cancel.addEventListener("click", () => { if (cancelHandler) cancelHandler(); });
    retryAll.addEventListener("click", () => { if (retryAllHandler) retryAllHandler(); });
    const api = {
      root, title, stage, meter, size, list, actions, cancel, retryAll,
      setStage(text) { stage.textContent = text || ""; },
      setTitle(text) { title.textContent = text || ""; },
      setBytes(received, total) {
        const have = Math.max(0, Number(received) || 0);
        const known = Number(total) || 0;
        if (known > 0) {
          meter.max = known;
          meter.value = Math.min(have, known);
          size.textContent = formatBytes(have) + " of " + formatBytes(known) + " downloaded";
        } else {
          meter.removeAttribute("value");
          size.textContent = formatBytes(have) + " downloaded";
        }
      },
      setFiles(files) {
        list.textContent = "";
        rows.length = 0;
        files.forEach((file, index) => {
          const name = typeof file === "string" ? file : file.name;
          const item = doc.createElement("li");
          item.dataset.fileIndex = String(index);
          Object.assign(item.style, { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "4px 8px", alignItems: "center", padding: "6px 8px", borderRadius: "9px", background: "rgba(255,255,255,.07)" });
          const label = doc.createElement("span");
          label.textContent = name;
          label.title = name;
          Object.assign(label.style, { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: "600" });
          const status = doc.createElement("span");
          status.style.color = "#cbd5e1";
          status.style.fontSize = "12px";
          status.textContent = "Waiting";
          const retry = doc.createElement("button");
          retry.type = "button";
          retry.textContent = "Retry";
          retry.setAttribute("aria-label", "Retry " + name);
          retry.hidden = true;
          Object.assign(retry.style, {
            gridColumn: "2", font: "inherit", fontWeight: "700", minHeight: "32px", padding: "4px 10px",
            borderRadius: "8px", border: "1px solid rgba(255,255,255,.35)", background: "transparent", color: "#fff", cursor: "pointer"
          });
          retry.addEventListener("click", () => { if (retryFileHandler) retryFileHandler(index); });
          item.append(label, status, retry);
          list.appendChild(item);
          rows.push({ item, label, status, retry });
        });
      },
      setFile(index, update = {}) {
        const row = rows[index];
        if (!row) return;
        if (update.status !== undefined) row.status.textContent = update.status;
        row.item.dataset.state = update.state || "";
        if (update.retryable !== undefined) row.retry.hidden = !update.retryable;
        if (update.retryLabel) row.retry.setAttribute("aria-label", "Retry " + update.retryLabel);
      },
      showRetryAll(visible, label) {
        retryAll.hidden = !visible;
        if (label) retryAll.textContent = label;
      },
      showCancel(visible, label) {
        cancel.hidden = !visible;
        cancel.disabled = !visible;
        if (label) cancel.textContent = label;
      },
      onRetryFile(handler) { retryFileHandler = handler; },
      onRetryAll(handler) { retryAllHandler = handler; },
      onCancel(handler) { cancelHandler = handler; },
      remove() { root.remove(); }
    };
    if (options.files) api.setFiles(options.files);
    return api;
  }

  const api = Object.freeze({
    DEFAULTS, TRANSIENT_STATUSES, MAGIC,
    isTransientStatus, parseRetryAfter, alternateSources, rangeAllowed,
    connectionWorkers, formatBytes, formatSeconds, fileNameFromUrl,
    createState, downloadState, downloadQueue, fetchRecovered, createPanel,
    cancelledError, abortError
  });
  if (typeof module === "object" && module.exports) module.exports = api;
  global.TurboSourceRecovery = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
