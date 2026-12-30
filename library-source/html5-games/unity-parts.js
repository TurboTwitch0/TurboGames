/* Unity, Godot and GameMaker launchers share this helper. These engines
   can reuse the browser HTTP cache, even when isolated from CacheStorage.
   Downloads use TurboSourceRecovery for bounded retries, byte-range resume,
   kept completed parts, integrity checks and approved alternate sources. */

function unityRecovery() {
  if (!globalThis.TurboSourceRecovery) throw new Error("Download recovery is unavailable.");
  return globalThis.TurboSourceRecovery;
}

function unityBuildSpecs(files, expectedMagic) {
  const R = unityRecovery();
  const specs = [];
  files.forEach(({ path, count, start = 1, pad = 0, name, expectedMagic: magic }, file) => {
    const total = count ?? 1;
    for (let index = 0; index < total; index++) {
      const number = String(index + start).padStart(pad, "0");
      const url = count == null ? path : path.includes("{part}")
        ? path.replace("{part}", number) : path + ".part" + number;
      specs.push({
        url,
        name: count == null ? (name || R.fileNameFromUrl(url)) : (name ? name + ".part" + number : R.fileNameFromUrl(url)),
        // A file signature starts its first chunk. The other chunks are
        // continuations, even when the export starts numbering at zero.
        expectedMagic: index === 0 ? magic || (file === 0 ? expectedMagic : null) : null
      });
    }
  });
  return specs;
}

function unityStats(states) {
  let done = 0;
  let received = 0;
  let total = 0;
  let known = true;
  for (const state of states) {
    if (state.done) done++;
    received += state.received || 0;
    if (state.total != null) total += state.total;
    else if (state.done && state.blob) total += state.blob.size;
    else known = false;
  }
  return { done, total: states.length, received, bytesTotal: known ? total : 0 };
}

async function unityBlobs(files, states) {
  const types = files.map(({ path, type }) => type || (path.endsWith(".wasm") ? "application/wasm" : ""));
  const blobs = [];
  let offset = 0;
  for (let file = 0; file < files.length; file++) {
    const count = files[file].count ?? 1;
    const chunks = states.slice(offset, offset + count).map(state => state.blob);
    // Some CDNs return plain WebAssembly even for .br, .gz and .unityweb
    // names. Only label those bytes as WASM if the binary header agrees.
    if (!types[file] && chunks[0] && /wasm\.(br|gz|unityweb)$/i.test(files[file].path)) {
      if (chunks[0].size >= 4) {
        const magic = new DataView(await chunks[0].slice(0, 4).arrayBuffer()).getUint32(0);
        if (magic === 0x0061736d) types[file] = "application/wasm";
      }
    }
    blobs.push(new Blob(chunks, { type: types[file] || "application/octet-stream" }));
    offset += count;
  }
  return blobs;
}

async function loadGameBlobs(files, progress, controller, options = {}) {
  const R = unityRecovery();
  const specs = unityBuildSpecs(files, options.expectedMagic);
  const states = specs.map(spec => R.createState(spec));
  const total = specs.length;
  let complete = 0;
  let bytes = 0;
  const signal = controller ? controller.signal : options.signal;
  await R.downloadQueue(states, Object.assign({}, options, {
    signal,
    maxWorkers: options.maxWorkers ?? 4,
    onEvent(event) {
      if (options.onEvent) options.onEvent(event);
      if (event.type === "file-done") {
        complete++;
        bytes += states[event.index].blob.size;
        progress?.(complete, total, bytes);
      }
    }
  }));
  return unityBlobs(files, states);
}

async function loadUnityParts(files, progress, controller, options = {}) {
  const blobs = await loadGameBlobs(files, progress, controller, options);
  return blobs.map(blob => URL.createObjectURL(blob));
}

function waitForPanelAction(state) {
  return new Promise(resolve => { state.resolve = resolve; });
}

// Shared download flow with stages, real sizes, Cancel, Retry failed files
// and a Retry button for each failed file. Returns assembled blobs.
async function loadGameFiles(files, options = {}) {
  const R = unityRecovery();
  const specs = unityBuildSpecs(files, options.expectedMagic);
  const states = specs.map(spec => R.createState(spec));
  const status = options.status || null;
  const panel = options.panel === false ? null : R.createPanel(document, {
    mount: options.mount || document.body || document.documentElement,
    id: options.panelId || "turbo-download-panel",
    title: options.title || "Downloading game files",
    files: states.map(state => state.name),
    inline: options.inline === true
  });
  const total = specs.length;
  let complete = 0;
  let completedBytes = 0;
  let progress = options.progress || null;
  let currentController = null;
  const actionState = { resolve: null };
  const act = action => {
    if (!actionState.resolve) return;
    const resolve = actionState.resolve;
    actionState.resolve = null;
    resolve(action);
  };
  if (panel) {
    panel.onRetryAll(() => act({ type: "all" }));
    panel.onRetryFile(index => act({ type: "file", index }));
    panel.onCancel(() => {
      if (currentController) currentController.abort();
      act({ type: "cancel" });
    });
  }
  const updateUi = event => {
    const stats = unityStats(states);
    const stageFor = () => {
      if (event.type === "file-start") return "Downloading " + event.state.name + "…";
      if (event.type === "attempt") return event.rangeStart
        ? "Resuming " + event.state.name + " from " + R.formatBytes(event.rangeStart) + "…"
        : "Downloading " + event.state.name + "…";
      if (event.type === "bytes") return stats.done + " of " + total + " files ready · " + R.formatBytes(stats.received) +
        (stats.bytesTotal ? " of " + R.formatBytes(stats.bytesTotal) : " downloaded");
      if (event.type === "retry" || event.type === "waiting" || event.type === "alternate") return event.message;
      if (event.type === "restart") return "Restarting " + event.state.name + "…";
      if (event.type === "file-done") return stats.done + " of " + total + " files ready · " + R.formatBytes(stats.received) +
        (stats.bytesTotal ? " of " + R.formatBytes(stats.bytesTotal) : "");
      return null;
    };
    const stage = stageFor();
    if (panel) {
      if (stage) panel.setStage(stage);
      panel.setBytes(stats.received, stats.bytesTotal);
      if (event.type === "file-start") panel.setFile(event.index, { state: "active", status: "Connecting…", retryable: false });
      else if (event.type === "attempt") panel.setFile(event.index, {
        state: "active", retryable: false,
        status: event.rangeStart ? "Resuming at " + R.formatBytes(event.rangeStart) + "…" : "Downloading…"
      });
      else if (event.type === "bytes") panel.setFile(event.index, {
        state: "active", retryable: false,
        status: event.total ? R.formatBytes(event.received) + " of " + R.formatBytes(event.total) : R.formatBytes(event.received)
      });
      else if (event.type === "retry") panel.setFile(event.index, {
        state: "active", retryable: false,
        status: "Retrying in " + R.formatSeconds(event.delayMs) + " (attempt " + (event.attempt + 1) + " of " + event.attempts + ")"
      });
      else if (event.type === "waiting") panel.setFile(event.index, { state: "active", retryable: false, status: "Waiting for internet" });
      else if (event.type === "alternate") panel.setFile(event.index, { state: "active", retryable: false, status: "Alternate source…" });
      else if (event.type === "file-done") panel.setFile(event.index, {
        state: "done", retryable: false, status: "Done · " + R.formatBytes(event.state.blob?.size || 0)
      });
      else if (event.type === "file-failed") panel.setFile(event.index, {
        state: "failed", retryable: true, status: event.error?.message || "Failed"
      });
    }
    if (status && stage && event.type !== "bytes") status.textContent = stage;
    else if (status && event.type === "bytes" && options.liveStatus) status.textContent = stage;
    if (options.onStats) options.onStats(stats);
    if (options.onEvent) options.onEvent(event, stats);
    if (event.type === "file-done") {
      complete++;
      completedBytes += states[event.index].blob.size;
      progress?.(complete, total, completedBytes);
    }
  };
  let action = { type: "all" };
  for (;;) {
    let only = null;
    if (action.type === "file") {
      if (states[action.index].done) { action = await waitForPanelAction(actionState); continue; }
      only = [action.index];
    }
    currentController = new AbortController();
    const external = options.signal;
    const forwardAbort = () => currentController.abort();
    if (external) {
      if (external.aborted) currentController.abort();
      else external.addEventListener("abort", forwardAbort, { once: true });
    }
    if (panel) {
      panel.showRetryAll(false);
      panel.showCancel(true, "Cancel download");
      panel.setTitle(options.title || "Downloading game files");
    }
    let failure = null;
    try {
      await R.downloadQueue(states, Object.assign({}, options, {
        signal: currentController.signal,
        only,
        maxWorkers: options.maxWorkers ?? 4,
        onEvent: updateUi
      }));
    } catch (error) {
      failure = error;
    }
    external?.removeEventListener?.("abort", forwardAbort);
    currentController = null;
    if (external?.aborted) {
      panel?.remove();
      throw R.cancelledError();
    }
    if (!failure && states.every(state => state.done)) {
      const blobs = await unityBlobs(files, states);
      panel?.remove();
      if (status && options.readyText !== false) status.textContent = options.readyText || "Starting game…";
      return blobs;
    }
    const kept = states.filter(state => state.done).length;
    const cancelled = failure?.code === "cancelled";
    const message = cancelled ? "Download cancelled." : (failure?.message || "Some game files are still missing.");
    if (panel) {
      panel.showCancel(false);
      panel.showRetryAll(true, kept ? "Retry failed files" : "Retry download");
      panel.setStage(message + (kept
        ? " " + kept + " of " + total + " files ready. Retry to download the rest."
        : " Select Retry to try again."));
      panel.setBytes(states.reduce((sum, state) => sum + (state.received || 0), 0), unityStats(states).bytesTotal);
      states.forEach((state, index) => {
        if (!state.done) panel.setFile(index, {
          state: "failed", retryable: true,
          status: state.error?.message || (cancelled ? "Cancelled" : "Waiting")
        });
      });
    }
    if (status) {
      status.textContent = message + (kept ? " " + kept + " of " + total + " files ready." : "") +
        " Use Restart game to try again.";
    }
    if (!panel) throw failure || R.cancelledError();
    do { action = await waitForPanelAction(actionState); } while (action.type === "cancel");
  }
}

async function downloadUnityBuild(files, status, controller, options = {}) {
  const R = unityRecovery();
  const canPanel = (() => {
    if (typeof document === "undefined" || !document.body || !document.createElement) return false;
    try { const probe = document.createElement("section"); return Boolean(probe && probe.style && probe.setAttribute); }
    catch { return false; }
  })();
  if (canPanel) {
    // The recovery panel owns progress and retry actions until it closes.
    // A second fixed label underneath can cover the game on short screens.
    const wasHidden = status.hidden;
    status.hidden = true;
    try {
      const blobs = await loadGameFiles(files, {
        status,
        signal: controller ? controller.signal : options.signal,
        title: options.title || "Downloading game files",
        panelId: "turbo-unity-download",
        liveStatus: true
      });
      return blobs.map(blob => URL.createObjectURL(blob));
    } catch (error) {
      if (error?.code === "cancelled") throw error;
      status.textContent = (error?.message || "A game file couldn’t load.") + " Use Restart game to try again.";
      throw error;
    } finally {
      status.hidden = wasHidden;
    }
  }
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
  const R = unityRecovery();
  const total = files.reduce((sum, file) => sum + (file.count ?? 1), 0);
  const progress = options.progress || ((loaded, totalFiles) => options.onProgress?.(loaded, totalFiles + 1));
  const canPanel = (() => {
    if (typeof document === "undefined" || !document.body || !document.createElement) return false;
    try { const probe = document.createElement("section"); return Boolean(probe && probe.style && probe.setAttribute); }
    catch { return false; }
  })();
  let blobs;
  if (canPanel) {
    blobs = await loadGameFiles(files, {
      title: "Downloading " + (options.title || "game") + " files",
      panelId: "turbo-godot-download",
      signal: options.signal,
      progress,
      onStats: stats => {
        if (options.onProgress) options.onProgress(stats.done, total + 1);
      }
    });
  } else {
    blobs = await loadGameBlobs(files, progress, null, options);
  }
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

// These standalone Godot exports request capture while booting. Godot does
// not await the request. Offer a real user gesture instead of letting the
// browser reject it. Only the game canvas opts in, never the parent page.
function offerGodotMouseCapture(canvas, button) {
  if (typeof canvas.requestPointerLock !== "function") return;
  const request = canvas.requestPointerLock.bind(canvas);
  const prompt = button.textContent;
  let asked = false;
  let pending = false;
  function sync() {
    pending = false;
    button.hidden = !asked || document.pointerLockElement === canvas;
    button.textContent = prompt;
  }
  function denied() {
    sync();
    button.textContent = "Mouse capture was blocked. Click to retry.";
  }
  canvas.requestPointerLock = () => {
    if (asked) return;
    asked = true;
    sync();
  };
  button.addEventListener("click", () => {
    if (pending || !asked || document.pointerLockElement === canvas) return;
    pending = true;
    canvas.focus({ preventScroll: true });
    try { request()?.catch(denied); }
    catch { denied(); }
  });
  document.addEventListener("pointerlockchange", sync);
  document.addEventListener("pointerlockerror", denied);
}

// Use the same retryable download and exact URL matching as the regular
// Godot player. An omitted part count denotes an unsplit file.
function startSplitGodot({ executable, packParts, wasmParts, config = {} }) {
  const canvas = document.getElementById("canvas");
  const overlay = document.getElementById("status");
  const notice = document.getElementById("status-notice");
  const mouse = document.getElementById("capture-mouse");
  if (mouse) offerGodotMouseCapture(canvas, mouse);
  readyGodotEngine(async () => {
    try {
      notice.style.display = "block";
      notice.textContent = "Starting " + document.title + "…";
      const engine = new Engine({ args: [], canvasResizePolicy: 2, executable, ...config });
      await startGodotBuild(engine, [
        { path: executable + ".pck", count: packParts },
        { path: executable + ".wasm", count: wasmParts }
      ], { canvas, title: document.title });
      overlay.hidden = true;
      window.dispatchEvent(new Event("resize"));
    } catch (error) {
      console.error("Godot startup failed", error);
      notice.textContent = "The game could not start. Use Restart game to try again.";
      if (mouse) mouse.hidden = true;
    }
  });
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
  unityRecovery();
  // Mobile runners unconditionally hide this panel in index.js. Some
  // releases omit the desktop debug UI but still dereference its parent.
  if (!document.getElementById("output-container")) {
    const panel = document.createElement("div");
    panel.id = "output-container";
    panel.hidden = true;
    document.body.appendChild(panel);
  }
  const loading = document.getElementById("loading-text");
  const status = loading || document.getElementById("status");
  const total = files.reduce((n, file) => n + (file.count ?? 1), 0);
  const progress = (loaded, totalFiles, bytes) => {
    status.textContent = "Loading " + loaded + "/" + totalFiles + " · " + Math.ceil(bytes / 1048576) + " MB";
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
    progress(0, total, 0);
    const blobs = await loadGameFiles(files, {
      status,
      progress,
      readyText: false,
      title: "Downloading game files",
      panelId: "turbo-gamemaker-download"
    });
    const mounted = new Map(files.map((file, i) => [new URL(file.name || file.path, document.baseURI).href, URL.createObjectURL(blobs[i])]));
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
    if (status) status.textContent = "Couldn’t load a game file. Use Restart game to try again.";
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

async function fetchGameFile(url, options) {
  const R = unityRecovery();
  return R.fetchRecovered(url, options);
}
