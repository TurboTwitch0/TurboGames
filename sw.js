/* TurboGames service worker: caches only allowlisted first-party files.
   It never caches network responses in the fetch handler, never handles
   cross-origin or proxy requests, and keeps old offline copies until a new
   copy is complete. Rules and file lists live in offline-core.js. */
importScripts("/offline-core.js");
const C = self.TurboOfflineCore;
const ORIGIN = self.location.origin;
const SHELL_CACHE = C.shellCacheName(C.SHELL_VERSION);
const REGISTRY_CACHE = C.REGISTRY_CACHE;
const SHELL_KEY = new URL(C.REGISTRY_KEYS.shell, ORIGIN).href;
const GAMES_KEY = new URL(C.REGISTRY_KEYS.games, ORIGIN).href;
const shellPaths = new Set(C.SHELL_FILES);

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

/* Activate: keep the current shell and every game cache. Old shell caches
   from earlier versions are removed only after the new shell is complete. */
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
async function networkFirst(request, path) {
  try { return await fetch(request); }
  catch (error) {
    const cached = await cachedShell(path);
    if (cached) return cached;
    throw error;
  }
}
async function offlineNavigation(request, path) {
  try { return await fetch(request); }
  catch { /* Offline or no network: use the cached shell. */ }
  const target = path === "/" ? "/index.html" : path;
  const cached = await cachedShell(target) || await cachedShell("/index.html");
  if (cached) return cached;
  try { return await fetch(request); }
  catch { return new Response("TurboGames is offline and its offline files are not installed yet.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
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
  if (url.search) return;
  const isNavigation = request.mode === "navigate";
  event.respondWith((async () => {
    try {
      const state = await loadState();
      const installed = state.gameByPath.get(path);
      if (installed) {
        // Installed game files come from their own versioned cache first.
        const cached = await matchCache(installed.cache, path);
        if (cached) return cached;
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
      throw error;
    }
  })());
});
