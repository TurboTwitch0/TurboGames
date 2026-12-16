/* Unity, Godot and GameMaker launchers share this helper. These engines
   can reuse the browser HTTP cache, even when isolated from CacheStorage. */
async function loadGameBlobs(files, progress, controller = new AbortController()) {
  const parts = files.map(({ count = 1 }) => new Array(count));
  const types = files.map(({ path, type }) => type || (path.endsWith(".wasm") ? "application/wasm" : ""));
  const queue = files.flatMap(({ path, count, start = 1, pad = 0 }, file) =>
    Array.from({ length: count ?? 1 }, (_, index) => {
      const number = String(index + start).padStart(pad, "0");
      const url = count == null ? path : path.includes("{part}")
        ? path.replace("{part}", number) : path + ".part" + number;
      return { url, file, index };
    }));
  let next = 0;
  let completed = 0;
  let bytes = 0;

  // A connection reset late in a multi-file download shouldn't throw away
  // every other completed part. Retry just that request, once, on transient
  // errors. A missing part still aborts all workers immediately.
  async function getPart(url, retry = true) {
    const { signal } = controller;
    try {
      const response = await fetch(url, { signal });
      if (!response.ok || /^text\/html\b/i.test(response.headers.get("Content-Type") || "")) {
        if (!retry || ![408, 502, 503, 504].includes(response.status)) {
          throw new Error("Could not download a game file (HTTP " + response.status + ").");
        }
        response.body?.cancel().catch(() => {});
      } else {
        return await response.blob();
      }
    } catch (error) {
      if (!retry || signal.aborted || error.name !== "TypeError") throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 480));
    if (signal.aborted) throw signal.reason;
    return getPart(url, false);
  }

  async function download() {
    while (next < queue.length && !controller.signal.aborted) {
      const { url, file, index } = queue[next++];
      const blob = await getPart(url);
      if (!blob.size) throw new Error("A game file was empty.");
      // Some CDNs return plain WebAssembly even for .br, .gz and .unityweb
      // names. Only label those bytes as WASM if the binary header agrees.
      if (!index && !types[file] && blob.size >= 4 && /wasm\.(br|gz|unityweb)$/i.test(files[file].path)) {
        const magic = new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0);
        if (magic === 0x0061736d) types[file] = "application/wasm";
      }
      parts[file][index] = blob;
      bytes += blob.size;
      progress?.(++completed, queue.length, bytes);
    }
  }

  // One queue for data and WebAssembly. Blob assembly avoids holding the raw
  // chunks, a merged byte array and a second copy for the cache simultaneously.
  try {
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, download));
  } catch (error) {
    controller.abort();
    throw error;
  }
  return parts.map((chunks, index) => new Blob(chunks, {
    type: types[index] || "application/octet-stream"
  }));
}

async function loadUnityParts(files, progress, controller) {
  const blobs = await loadGameBlobs(files, progress, controller);
  return blobs.map(blob => URL.createObjectURL(blob));
}

// Keep the parser's normal fast path. If the engine script directly before
// the startup block failed on the network, retry that exact script once.
function readyGodotEngine(start) {
  if (typeof Engine === "function") {
    start();
    return;
  }
  const source = document.currentScript.previousElementSibling;
  const overlay = document.getElementById("status");
  const notice = document.getElementById("status-notice");
  function report(text) {
    overlay.style.visibility = "visible";
    notice.hidden = false;
    notice.style.display = "block";
    notice.textContent = text;
  }
  function failed() {
    report("The game engine couldn't load. Check your connection and use Restart game to try again.");
  }
  if (!source?.matches("script[data-turbo-godot][src]")) {
    failed();
    return;
  }
  report("Reconnecting to the game…");
  setTimeout(() => {
    const retry = document.createElement("script");
    retry.src = source.src;
    retry.onerror = failed;
    retry.onload = () => {
      if (typeof Engine !== "function") return failed();
      notice.textContent = "";
      notice.style.display = "none";
      start();
    };
    document.head.append(retry);
  }, 500);
}

// These Godot exports always fetch their original .pck and .wasm names, even
// when the host only has numbered files. Finish downloading before startGame,
// then serve only those two exact engine requests from the assembled blobs.
async function startGodotBuild(engine, files, options) {
  const blobs = await loadGameBlobs(files, (loaded, total) => {
    options.onProgress?.(loaded, total + 1);
  });
  const assets = new Map(files.map((file, index) => [
    new URL(file.name || file.path, document.baseURI).href, blobs[index]
  ]));
  const original = window.fetch;
  function fetchBuild(input, init) {
    const url = new URL(input?.url || input, document.baseURI);
    const blob = assets.get(url.href);
    if (!blob || (init?.method || input?.method || "GET") !== "GET") {
      return original.call(window, input, init);
    }
    return Promise.resolve(new Response(blob, { headers: { "Content-Length": String(blob.size) } }));
  }
  const total = files.reduce((sum, file) => sum + (file.count ?? 1), 0);
  window.fetch = fetchBuild;
  try {
    return await engine.startGame({
      ...options,
      onProgress(current, size) {
        const portion = size > 0 ? Math.min(current / size, 1) : 0;
        options.onProgress?.(total + portion, total + 1);
      }
    });
  } finally {
    if (window.fetch === fetchBuild) window.fetch = original;
    assets.clear();
  }
}

async function downloadUnityBuild(files, status, controller) {
  try {
    const urls = await loadUnityParts(files, (complete, total, bytes) => {
      status.textContent = "Loading " + complete + " of " + total + " files · " + (bytes / 1048576).toFixed(1) + " MB";
    }, controller);
    status.textContent = "Starting game…";
    return urls;
  } catch (error) {
    status.textContent = "A game file couldn’t load. Use Restart game to try again.";
    throw error;
  }
}

// An early SDK callback is insufficient if the actual Unity build still
// needs several files. Wait for both the loader script and the data.
async function prepareUnityBuild(script, build, status, ready, controller) {
  const loader = new Promise((resolve, reject) => {
    const failed = () => reject(new Error("Unity loader failed to download."));
    script.onload = resolve;
    script.onerror = () => {
      // The split loader owns this script. A failed script download does not
      // invalidate the data files which may already be in memory.
      if (!script.dataset?.turboUnityLoader || !script.src) return failed();
      setTimeout(() => {
        if (controller?.signal.aborted) return failed();
        const retry = document.createElement("script");
        retry.onload = resolve;
        retry.onerror = failed;
        retry.src = script.src;
        document.head.appendChild(retry);
      }, 480);
    };
  });
  try {
    const [data] = await Promise.all([build, loader]);
    status.hidden = true;
    await ready(data);
  } catch (error) {
    controller?.abort();
    status.hidden = false;
    status.textContent = "A game file couldn’t load. Use Restart game to try again.";
    console.error(error);
  }
}

// Fetch independent engine assets while the host SDK starts. Use the same
// cross-origin mode and exact URLs as the Unity loader so it reuses them.
function preloadUnityBuild(config) {
  for (const url of [config.frameworkUrl, config.codeUrl, config.dataUrl]) {
    if (!url) continue;
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = "fetch";
    link.crossOrigin = "anonymous";
    link.href = url;
    document.head.append(link);
  }
}

// The loader, the optional host SDK and its timeout can finish in any
// order. A spinner is a progress indicator, not an initialization lock.
function createUnityStartup() {
  let start;
  let requested = false;
  let started = false;
  function launch() {
    if (started || !start || !requested) return;
    started = true;
    return start();
  }
  return {
    ready(callback) { start = callback; return launch(); },
    request() { requested = true; return launch(); }
  };
}

// These builds already specify their file counts. Start the engine loader and
// the asset queue together. No size probes, extra byte arrays or polling.
function startSplitUnity({ loader, data, code, framework, config = {}, fit = false, hostReady }) {
  const status = document.getElementById("loading-text");
  const canvas = document.getElementById("unity-canvas");
  const script = document.createElement("script");
  script.dataset.turboUnityLoader = "1";
  const controller = new AbortController();
  const files = [data, code];
  if (framework) files.push({ path: framework, type: "application/javascript" });
  const build = downloadUnityBuild(files, status, controller);

  if (fit) {
    // Letterbox the original 16:9 stage, including after phone rotation.
    Object.assign(canvas.parentElement.style, {
      position: "absolute", inset: "0", margin: "auto",
      width: "min(100vw, 177.77778vh)", height: "min(100vh, 56.25vw)"
    });
    Object.assign(canvas.style, { width: "100%", height: "100%" });
  }
  status.setAttribute("role", "status");
  Object.assign(status.style, {
    position: "fixed", inset: "auto 0 7%", width: "fit-content", maxWidth: "90%",
    margin: "auto", padding: "10px 16px", zIndex: 3, background: "#101828eb",
    color: "white", font: "600 15px/1.4 system-ui, sans-serif", borderRadius: "12px",
    textAlign: "center", pointerEvents: "none"
  });

  // Downloads can run while optional profile and cloud-save callbacks
  // initialize. The engine still waits for the original host integration.
  const ready = hostReady ? Promise.all([build, hostReady]).then(([urls]) => urls) : build;
  const started = prepareUnityBuild(script, ready, status, async ([dataUrl, codeUrl, frameworkUrl]) => {
    status.hidden = false;
    const options = {
      streamingAssetsUrl: "StreamingAssets", companyName: "", productName: "", productVersion: "",
      ...config, dataUrl, codeUrl, frameworkUrl: frameworkUrl || config.frameworkUrl
    };
    window.gameInstance = await createUnityInstance(canvas, options, progress => {
      status.textContent = "Starting game · " + Math.round(100 * progress) + "%";
    });
    status.remove();
  }, controller);
  script.src = loader;
  document.head.appendChild(script);
  // The initialized engine has consumed these files. Release their temporary
  // URLs instead of keeping another copy alive until the player closes.
  return started.finally(async () => {
    const urls = await build.catch(() => []);
    for (const url of urls) URL.revokeObjectURL(url);
  });
}

// Two Unity integrations register a popup listener after SDK initialization.
// Their bundled local-mode SDK exposes no popup events. Leave the live SDK,
// initialization failures and all ad requests and results unchanged.
function supportLocalUnityPopupEvents() {
  const source = new URL("cg-sdk.js", document.baseURI);
  function attach(event) {
    const script = event.target;
    if (script.tagName !== "SCRIPT" || script.src.split("?")[0] !== source.href) return;
    document.removeEventListener("load", attach, true);
    const sdk = window.CrazyGames?.SDK;
    if (typeof sdk?.init !== "function") return;
    const init = sdk.init;
    sdk.init = async function (...args) {
      const result = await init.apply(this, args);
      if (this.environment === "local" && this.ad && !this.ad.addAdblockPopupListener) {
        this.ad.addAdblockPopupListener = () => {};
      }
      return result;
    };
  }
  document.addEventListener("load", attach, true);
}

// GameMaker's script must see both the mounted files and the canvas that
// index.js places on Module. Keep the network requests parallel, then run
// tickworker, index and the engine in the order specified by each export.
async function startGameMakerBuild(files, scripts) {
  const loading = document.getElementById("loading-text");
  const status = loading || document.getElementById("status");
  const progress = (loaded, total, bytes) => {
    status.textContent = "Loading " + loaded + "/" + total + " · " + Math.ceil(bytes / 1048576) + " MB";
  };
  const load = src => new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not start " + src));
    document.body.appendChild(script);
  });
  try {
    for (const src of scripts) {
      const preload = document.createElement("link");
      Object.assign(preload, { rel: "preload", as: "script", href: src });
      document.head.appendChild(preload);
    }
    progress(0, files.reduce((n, file) => n + file.count, 0), 0);
    const blobs = await loadUnityParts(files, progress);
    const mounted = new Map(files.map((file, i) => [new URL(file.name || file.path, document.baseURI).href, blobs[i]]));
    function lookup(input) {
      const source = input instanceof Request ? input.url : String(input);
      if (!/\.(unx|dat)([?#]|$)/.test(source)) return;
      const url = new URL(source, document.baseURI);
      url.search = url.hash = "";
      return mounted.get(url.href);
    }
    const get = window.fetch;
    window.fetch = function(input, options) {
      const asset = lookup(input);
      if (asset) input = input instanceof Request ? new Request(asset, input) : asset;
      return get.call(this, input, options);
    };
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url, ...args) {
      return open.call(this, method, lookup(url) || url, ...args);
    };

    supportWindowedGameMaker();

    for (const script of scripts) {
      try { await load(script); }
      catch {
        await new Promise(resolve => setTimeout(resolve, 450));
        await load(script);
      }
    }
    loading?.remove();
  } catch (error) {
    status.textContent = "Couldn’t load a game file. Use Restart game to try again.";
    console.error(error);
  }
}

// A runner's startup reset may request an exit before the player has ever
// entered fullscreen. Keep real fullscreen exits on the native path.
function supportWindowedGameMaker() {
  const exit = document.exitFullscreen;
  if (exit) document.exitFullscreen = function () {
    return this.fullscreenElement ? exit.call(this) : Promise.resolve();
  };
}
