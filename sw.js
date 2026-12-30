/* TurboGames service worker: caches only allowlisted first-party shell files.
   It never caches network responses in the fetch handler, never handles
   cross-origin or proxy requests, and keeps old offline copies until a new
   copy is complete. Rules and file lists live in offline-core.js.

   Outdated worker safety:
   - SW_VERSION changes with every offline release and is part of the
     offline-core.js import URL, so a browser cannot reuse an old rule file.
   - Shell and navigation requests are network-first. Unknown paths bypass
     the worker, so a new release is never blocked by an old worker.
   - The new shell is installed and validated before skipWaiting. Activation
     removes only old shell caches. */
const SW_VERSION = "2026-12-30.1";
importScripts("/offline-core.js?v=" + SW_VERSION);
const C = self.TurboOfflineCore;
const ORIGIN = self.location.origin;
const SHELL_CACHE = C.shellCacheName(C.SHELL_VERSION);
const REGISTRY_CACHE = C.REGISTRY_CACHE;
const SHELL_KEY = new URL(C.REGISTRY_KEYS.shell, ORIGIN).href;
const GAMES_KEY = new URL(C.REGISTRY_KEYS.games, ORIGIN).href;
const shellPaths = new Set(C.SHELL_FILES);
const gamePaths = new Set(C.GAMES.flatMap(game => game.files));

function abs(path) { return new URL(path, ORIGIN).href; }
function jsonResponse(value) {
  return new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
}
async function readJson(cache, key) {
  const response = await cache.match(key);
  if (!response) return null;
  try { return JSON.parse(await response.text()); } catch { return null; }
}
async function writeJson(cache, key, value) {
  await cache.put(key, jsonResponse(value));
}
function safePath(pathname) {
  if (typeof pathname !== "string" || !pathname.startsWith("/") || pathname.includes("//")) return null;
  if (pathname === "/") return "/";
  if (/[\s\\?#%]/.test(pathname)) return null;
  for (const part of pathname.split("/").slice(1)) if (!part || part === "." || part === "..") return null;
  return pathname;
}

/* Install: fetch the complete shell into a new versioned cache. If any file
   fails, the install fails and the previous worker and cache stay in use. */
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    try {
      const files = [];
      let bytes = 0;
      for (const path of C.SHELL_FILES) {
        if (!C.isTrustedResource(path)) throw new Error("Blocked shell path");
        const response = await fetch(abs(path), { cache: "reload", credentials: "same-origin", redirect: "error" });
        if (!response.ok) throw new Error(`Shell file failed: ${path}`);
        if (new URL(response.url).origin !== ORIGIN) throw new Error("Blocked shell origin");
        const buffer = await response.arrayBuffer();
        if (!buffer.byteLength) throw new Error(`Empty shell file: ${path}`);
        if (buffer.byteLength > C.MAX_FILE_BYTES) throw new Error(`Oversized shell file: ${path}`);
        const type = response.headers.get("Content-Type") || "application/octet-stream";
        await cache.put(abs(path), new Response(buffer, { status: 200, headers: { "Content-Type": type } }));
        files.push({ path, bytes: buffer.byteLength });
        bytes += buffer.byteLength;
      }
      const registryCache = await caches.open(REGISTRY_CACHE);
      const previous = C.normalizeShell(await readJson(registryCache, SHELL_KEY));
      const shell = {
        version: C.SHELL_VERSION, cache: SHELL_CACHE, files, bytes,
        savedAt: previous && previous.version === C.SHELL_VERSION && previous.savedAt ? previous.savedAt : Date.now()
      };
      if (!C.normalizeShell(shell)) throw new Error("Shell manifest is not valid");
      await writeJson(registryCache, SHELL_KEY, shell);
      await self.skipWaiting();
    } catch (error) {
      await caches.delete(SHELL_CACHE);
      throw error;
    }
  })());
});

/* Activate: keep the current shell and every game, registry and staging
   cache. Old shell caches from earlier versions are removed only after the
   new shell is complete. */
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    for (const name of names) {
      if (name.startsWith(C.SHELL_CACHE_PREFIX) && name !== SHELL_CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

/* The page tells us when the game registry changed. */
let statePromise = null;
let stateAt = 0;
self.addEventListener("message", event => {
  const data = event.data;
  if (data && data.type === "tg-offline-refresh") {
    statePromise = null;
    stateAt = 0;
  }
});

async function loadState() {
  const now = Date.now();
  if (statePromise && now - stateAt < 2000) return statePromise;
  stateAt = now;
  statePromise = (async () => {
    const registryCache = await caches.open(REGISTRY_CACHE);
    const shell = C.normalizeShell(await readJson(registryCache, SHELL_KEY));
    const registry = C.normalizeRegistry(await readJson(registryCache, GAMES_KEY));
    const gameByPath = new Map();
    for (const entry of Object.values(registry.games)) {
      for (const file of entry.files) gameByPath.set(file.path, entry);
    }
    return { shell, gameByPath };
  })().catch(() => ({ shell: null, gameByPath: new Map() }));
  return statePromise;
}
async function gameForPath(path) {
  const state = await loadState();
  return state.gameByPath.get(path) || null;
}

async function matchCache(cacheName, path) {
  try {
    const cache = await caches.open(cacheName);
    return await cache.match(abs(path)) || null;
  } catch { return null; }
}
async function cachedShell(path) {
  const state = await loadState();
  if (!state.shell) return null;
  if (!shellPaths.has(path)) return null;
  return matchCache(state.shell.cache, path);
}
// A disconnected access point can keep a TCP request pending for minutes.
// Prefer the live release, but give an installed copy a chance after 4 seconds.
// A cold cache must still wait for the original network response.
async function networkFirst(request, path) {
  const fallback = async () => {
    const cached = await cachedShell(path);
    if (cached || request.mode !== "navigate" || path === "/index.html") return cached;
    return cachedShell("/index.html");
  };
  const controller = new AbortController();
  let timer;
  try {
    const network = fetch(request, { signal: controller.signal });
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), 4000); });
    let response = await Promise.race([network, timeout]);
    if (!response) {
      const cached = await fallback();
      if (cached) {
        controller.abort();
        return cached;
      }
      response = await network;
    }
    if (response.ok && new URL(response.url).origin === ORIGIN) return response;
    return await fallback() || response;
  } catch (error) {
    const cached = await fallback();
    if (cached) return cached;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
// A deep link uses the cached index without storing the query.
async function offlineNavigation(request, path) {
  try { return await networkFirst(request, path === "/" ? "/index.html" : path); }
  catch {
    return new Response("TurboGames is offline and its offline files are not installed yet.", {
      status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  let url;
  try { url = new URL(request.url); } catch { return; }
  if (url.origin !== ORIGIN) return;
  const path = safePath(url.pathname);
  if (!path) return;
  // Never touch the proxy, API routes or internal registry keys.
  if (path === "/api" || path.startsWith("/api/") || path.startsWith("/__tg_offline__/")) return;
  const isNavigation = request.mode === "navigate";
  // Only navigation requests may carry a query string. Resource requests with
  // a query bypass the worker, so new cache-busted release files are untouched.
  if (url.search && !isNavigation) return;
  // Ordinary catalog covers and online-only launchers have no offline copy.
  // Leave those requests to the browser, including its normal image error path.
  if (!isNavigation && !shellPaths.has(path) && !gamePaths.has(path)) return;
  // A fresh game download always requires the network. Avoid reading the
  // entire installed library after each game invalidates the registry.
  if (!isNavigation && !shellPaths.has(path) && (request.cache === "reload" || request.cache === "no-store")) return;
  event.respondWith((async () => {
    try {
      const installed = gamePaths.has(path) ? await gameForPath(path) : null;
      if (installed) {
        // A fresh download or update asks for the network copy. Never return
        // the old cached file to an explicit reload/no-store request.
        const wantsFresh = request.cache === "reload" || request.cache === "no-store";
        if (!wantsFresh) {
          const cached = await matchCache(installed.cache, path);
          if (cached) return cached;
        }
        return await fetch(request);
      }
      if (isNavigation) return await offlineNavigation(request, path);
      if (shellPaths.has(path)) return await networkFirst(request, path);
      return await fetch(request);
    } catch (error) {
      if (isNavigation) {
        const cached = await cachedShell("/index.html");
        if (cached) return cached;
      }
      // A downloadable title can appear in a shelf before it is installed.
      // Signal an ordinary image load failure to the card's fallback handler
      // without rejecting respondWith() in WebKit when the network is down.
      if (request.destination === "image" && error?.name === "TypeError") {
        return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
      throw error;
    }
  })());
});
