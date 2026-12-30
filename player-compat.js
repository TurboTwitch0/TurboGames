/* TurboGames: provide per-game storage inside isolated game frames. */
(() => {
  "use strict";
  let config;
  try { config = window.__TURBOGAMES_CONFIG__ || JSON.parse(window.name); } catch { return; }
  if (config?.turboGames !== 1 || typeof config.nonce !== "string" || !/^https?:\/\//.test(config.parentOrigin)) return;
  const nativeLaunch = document.currentScript?.dataset.turbogamesDirect === "1";
  // Supported original game engines read their settings after this bridge runs.
  // Keep only the non-sensitive performance settings in a dedicated global.
  try {
    if (config.performance && typeof config.performance === "object" && !Array.isArray(config.performance)) {
      window.__TURBO_PERFORMANCE_CONFIG__ = config.performance;
    }
  } catch { /* Performance settings are optional. */ }
  delete window.__TURBOGAMES_CONFIG__;
  try {
    const namedConfig = JSON.parse(window.name);
    if (namedConfig?.turboGames === 1 && namedConfig.nonce === config.nonce) window.name = "";
  } catch { /* A game's own window name is preserved. */ }
  if (window.__TURBOGAMES_COMPAT_NONCE__ === config.nonce) return;
  window.__TURBOGAMES_COMPAT_NONCE__ = config.nonce;
  // Some archived FNF mods ship placeholder HTML files in place of their font
  // files. Valid fallback faces with the same family names stop those
  // preloaders from stalling. Real font files declared later in the page win.
  try {
    const fontBase = "https://cdn.jsdelivr.net/gh/bubblfan/fridayfunk@65da3b8e88b909a8e27f8d750533a758d8dc54f3/";
    const nokia = fontBase + "flixel/fonts/nokiafc22.ttf";
    const vcr = fontBase + "assets/fonts/vcr.ttf";
    const fallbackFaces = {
      "Nokia Cellphone FC Small": nokia, "Monsterrat": fontBase + "flixel/fonts/monsterrat.ttf",
      "VCR OSD Mono": vcr, "Pixel Arial 11 Bold": fontBase + "assets/fonts/pixel.otf",
      "Ooky": nokia, "Deathblood 3D Italic": nokia, "Deathblood Academy": nokia,
      "Deathblood Academy Italic": nokia, "Panton Black italic Caps": vcr,
      "Pixelated Wingdings Regular": nokia, "Silkscreen": nokia, "Funkin": nokia,
      "Funkin Bold": nokia, "Api Nyala": vcr, "Blenda Script": vcr,
      "Continuum Bold": nokia, "Determination Alt": vcr, "East Sea Dokdo Regular": nokia,
      "Frankenweenie": nokia, "Karma Suture": nokia, "Mario64 Regular": nokia,
      "SM64 V2": nokia, "PhantomMuff 1": nokia, "PlazaStd": vcr,
      "Sonic 1 Debug Regular": nokia, "Sonic 1 HUD Font Regular": nokia, "Sonic 3": nokia
    };
    const fallbackStyle = document.createElement("style");
    fallbackStyle.id = "turbogames-fallback-fonts";
    fallbackStyle.textContent = Object.entries(fallbackFaces)
      .map(([name, src]) => `@font-face{font-family:"${name}";src:url("${src}");font-display:swap}`)
      .join("");
    (document.head || document.documentElement).appendChild(fallbackStyle);
  } catch { /* Fonts are cosmetic; never block a game for this. */ }
  // Archived game pages often call optional ad/analytics SDKs whose remote
  // scripts are gone or blocked. Provide inert stubs so those calls do not
  // stop the game itself from starting.
  try {
    try {
      const rawGetContext = HTMLCanvasElement.prototype.getContext;
      if (rawGetContext && !rawGetContext.__tgPatched) {
        const patchedGetContext = function (type, attrs) {
          if (attrs && attrs.failIfMajorPerformanceCaveat) attrs = Object.assign({}, attrs, { failIfMajorPerformanceCaveat: false });
          return rawGetContext.call(this, type, attrs);
        };
        patchedGetContext.__tgPatched = true;
        HTMLCanvasElement.prototype.getContext = patchedGetContext;
      }
    } catch { /* WebGL probing still uses the native method. */ }
    const noop = () => {};
    const resolved = () => Promise.resolve();
    const emptyPlayer = {
      getData: () => Promise.resolve({}), setData: resolved, getName: () => "", getPhoto: () => "",
      getUniqueID: () => "", isAuthorized: () => false, getMode: () => "lite", setName: resolved, setPhoto: resolved
    };
    const emptyPayments = {
      purchase: resolved, getCatalog: () => Promise.resolve([]), getPurchases: () => Promise.resolve([]), consumePurchase: resolved
    };
    const emptyStorage = { setItem: resolved, getItem: () => Promise.resolve(null), removeItem: resolved, clear: resolved };
    const adInit = () => Promise.resolve({
      adv: {
        showFullscreenAdv: noop,
        showBanner: noop,
        showRewardedVideo: options => options?.callbacks?.onClose?.(),
        getBannerAdvStatus: () => Promise.resolve({ stickyAdvIsShowing: false, reason: "" }),
        hideBannerAdv: resolved
      },
      getPlayer: () => Promise.resolve(emptyPlayer),
      getPayments: () => Promise.resolve(emptyPayments),
      getStorage: () => Promise.resolve(emptyStorage),
      getLeaderboards: () => Promise.resolve({ setLeaderboardScore: resolved, getLeaderboardEntries: () => Promise.resolve({ entries: [] }) }),
      getAchievements: () => Promise.resolve({ unlock: resolved, getAchievements: () => Promise.resolve([]) }),
      getFlags: () => Promise.resolve({ get: () => false }),
      feedback: { canReview: () => Promise.resolve(false), requestReview: resolved },
      shortcut: { canShowPrompt: () => Promise.resolve(false), showPrompt: resolved },
      screen: { fullscreen: { request: resolved, exit: resolved, status: "off" } },
      auth: { openAuthDialog: resolved },
      features: { loadingAPI: { ready: noop } },
      environment: { i18n: { lang: "en", tld: "com", langWithoutRegion: "en" }, app: { id: "" }, browser: { lang: "en", userAgent: navigator.userAgent }, payload: { get: () => Promise.resolve(null) }, client: { version: "" } },
      deviceInfo: { type: "desktop", mobile: false, tablet: false, isMobile: () => false, isTablet: () => false, isDesktop: () => true, isTV: () => false, getInfo: () => ({ type: "desktop", mobile: false, tablet: false }) }
    });
    if (typeof window.showFullscrenAd !== "function") window.showFullscrenAd = noop;
    if (typeof window.showFullscreenAd !== "function") window.showFullscreenAd = noop;
    if (typeof window.ym !== "function") window.ym = noop;
    if (typeof window.gtag !== "function") window.gtag = noop;
    if (!Array.isArray(window.dataLayer)) window.dataLayer = [];
    if (typeof window.maeExportApis_ !== "function") window.maeExportApis_ = noop;
    if (!window.sdk) window.sdk = { load: resolved, showBanner: noop, showAd: noop, onEvent: noop, showRewardedAd: noop, showInterstitial: noop, showPopup: noop, gameLoadingFinished: noop, gameLoadingStart: noop, gameplayStart: noop, gameplayStop: noop, commercialBreak: noop };
    if (!window.YaGames) window.YaGames = { init: adInit };
    if (!window.PokiSDK) window.PokiSDK = { init: resolved, initWithVideoHB: resolved, gameLoadingStart: resolved, gameLoadingStop: resolved, gameLoadingFinished: resolved, gameLoadingDone: resolved, gameLoadingProgress: resolved, gameplayStart: resolved, gameplayStop: resolved, gameInteractive: resolved, roundStart: resolved, roundEnd: resolved, commercialBreak: resolved, rewardedBreak: () => Promise.resolve(false), showAd: resolved, displayAd: resolved, destroyAd: resolved, showBanner: resolved, destroy: resolved, customEvent: noop, happyTime: resolved, muteAd: resolved, setDebug: resolved, setDebugTouchOverlayController: resolved, setPlayerAge: resolved, togglePlayerAdvertisingConsent: resolved, logError: resolved, sendHighscore: resolved, getLeaderboard: resolved, getSharableURL: () => Promise.resolve(""), getURLParam: () => "" };
    if (!window.CrazyGames) window.CrazyGames = { SDK: { init: adInit, game: { loadingStart: resolved, loadingStop: resolved, loadingFinished: resolved, gameplayStart: resolved, gameplayStop: resolved, happytime: resolved, setGameContext: resolved, updateGameContext: resolved }, ad: { requestAd: (type, callback) => { try { callback?.(); } catch {} return resolved(); } }, data: { getItem: () => null, setItem: resolved, removeItem: resolved, clear: resolved }, user: { getUser: () => Promise.resolve(null), isUserSignedIn: () => false, showAuthPrompt: resolved }, banner: { requestBanner: resolved }, auth: { isUserSignedIn: () => false, getUser: () => Promise.resolve(null), showAuthPrompt: resolved } } };
    if (!window.adsbygoogle) window.adsbygoogle = [];
    if (!window.googletag) window.googletag = { cmd: [], pubads: () => ({ addEventListener: noop, refresh: noop, getSlots: () => [] }), enableServices: noop, display: noop, defineSlot: () => ({ addService: noop, setTargeting: noop }), apiReady: true };
    if (!window.gameMonetize) window.gameMonetize = { showBanner: noop, showAd: noop };
    if (typeof window.__jp0 !== "function") window.__jp0 = noop;
    if (typeof window.p8_document !== "function") window.p8_document = () => document;
    if (!window.ytgame) window.ytgame = {};
    if (!window.ytgame.SDK_VERSION) window.ytgame.SDK_VERSION = "1.0.0";
    if (!window.ytgame.IN_PLAYABLES_ENV) window.ytgame.IN_PLAYABLES_ENV = false;
    if (!window.ytgame.system) window.ytgame.system = {
      isAudioEnabled: () => true,
      onAudioEnabledChange: cb => { try { cb?.(true); } catch {} return noop; },
      onPause: () => noop,
      onResume: cb => { try { setTimeout(() => cb?.(), 0); } catch {} return noop; },
      getLanguage: () => Promise.resolve("en"),
      notifyLoadComplete: noop
    };
    if (!window.ytgame.game) window.ytgame.game = {
      onStart: cb => { try { setTimeout(() => cb?.(), 0); } catch {} return noop; },
      onVisibilityChange: cb => { try { setTimeout(() => cb?.(true), 0); } catch {} return noop; },
      firstFrameReady: noop,
      gameReady: noop,
      loadData: () => Promise.resolve(""),
      saveData: () => Promise.resolve()
    };
    if (!window.ytgame.ads) window.ytgame.ads = {
      isAdBreakAvailable: () => false,
      requestAdBreak: cb => { try { cb?.({ breakStatus: "dismissed" }); } catch {} },
      requestInterstitialAd: cb => { try { cb?.(); } catch {} },
      requestRewardedAd: cb => { try { cb?.(); } catch {} }
    };
    if (!window.ytgame.engagement) window.ytgame.engagement = { sendScore: noop };
    if (!window.ytgame.health) window.ytgame.health = { logError: noop, logWarning: noop };
    if (typeof window.ShowFixedRK !== "function") window.ShowFixedRK = noop;
  } catch {}
  // Some Unity frameworks attach ad-SDK listeners to the GameMonetize host
  // element even when the ad script is optional or blocked.
  try {
    const addAdHost = () => {
      if (document.getElementById("gmsoft-jssdk")) return;
      const host = document.createElement("div");
      host.id = "gmsoft-jssdk";
      host.hidden = true;
      host.style.display = "none";
      (document.body || document.documentElement || document).appendChild(host);
    };
    addAdHost();
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addAdHost, { once: true });
  } catch {}
  // A game may reload its own document (e.g. a language change). Request a
  // current snapshot before the stale bootstrap can overwrite newer saves.
  if (!nativeLaunch && config.refreshOnReload && location.href.startsWith("about:srcdoc")
    && performance.getEntriesByType("navigation")[0]?.type === "reload") {
    parent.postMessage({ type: "turbogames:reload", nonce: config.nonce }, config.parentOrigin);
    window.stop();
    return;
  }
  // A native dialog cannot receive a key event from a focused iframe.
  // Enable this shortcut only for games that leave Escape to the player.
  let turboFocusMode = Boolean(config.focusMode);
  if (config.closeOnEscape) {
    window.addEventListener("message", event => {
      if (event.source !== parent || event.data?.type !== "turbogames:focus-mode") return;
      turboFocusMode = Boolean(event.data.active);
    });
    window.addEventListener("keydown", event => {
      if (!event.isTrusted || event.repeat || event.isComposing
          || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey
          || document.pointerLockElement || document.fullscreenElement || document.querySelector("dialog[open]")) return;
      if (event.key.toLowerCase() === "f" && turboFocusMode) {
        event.preventDefault();
        parent.postMessage({ type: "turbogames:focus-toggle", nonce: config.nonce }, config.parentOrigin);
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      parent.postMessage({ type: "turbogames:escape", nonce: config.nonce }, config.parentOrigin);
    });
  }
  // Big Screen Mode keyboard fallback: M asks the player to open its quick menu.
  // This only runs when the game was launched from Big Screen Mode and never
  // touches controller input or the game's own gamepad handling.
  if (config.bigScreen) {
    window.addEventListener("keydown", event => {
      if (!event.isTrusted || event.repeat || event.isComposing || event.defaultPrevented
          || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "m") return;
      if (document.pointerLockElement || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      parent.postMessage({ type: "turbogames:bigscreen-menu", nonce: config.nonce }, config.parentOrigin);
    });
  }
  // Unity's optional asset cache probes window.caches before it falls back to
  // regular HTTP. The opaque-frame getter throws instead of returning absent.
  // Expose absence only in that denied case; never replace a usable Cache API.
  try { void window.caches; }
  catch {
    try { Object.defineProperty(window, "caches", { configurable: true, value: undefined }); } catch {}
  }
  // In an opaque sandbox Chromium exposes a throwing serviceWorker getter.
  // Make the unavailable API fail feature detection for both property reads
  // and "serviceWorker" in navigator. Only this isolated realm is affected.
  try { void navigator.serviceWorker; }
  catch (error) {
    const proto = Object.getPrototypeOf(navigator);
    if (error.name === "SecurityError" && Object.getOwnPropertyDescriptor(proto, "serviceWorker")?.configurable) {
      delete proto.serviceWorker;
    }
  }
  // Some Emscripten cores request a screen wake lock without handling a
  // rejection. Feature-detect it as absent only where the browser denies it.
  if ("wakeLock" in navigator && document.featurePolicy?.allowsFeature("screen-wake-lock") === false) {
    const proto = Object.getPrototypeOf(navigator);
    if (Object.getOwnPropertyDescriptor(proto, "wakeLock")?.configurable) delete proto.wakeLock;
  }
  // Remote worker scripts cannot be constructed from an opaque sandbox frame.
  // Bootstrap a same-origin blob worker that imports the original script.
  try {
    const NativeWorker = window.Worker;
    if (typeof NativeWorker === "function") {
      window.Worker = function (script, options) {
        try {
          const url = new URL(String(script), document.baseURI);
          const local = url.origin === location.origin || /^(?:blob|data):$/i.test(url.protocol);
          if (local) return new NativeWorker(script, options);
          const blob = new Blob(["importScripts(" + JSON.stringify(url.href) + ");"], { type: "text/javascript" });
          return new NativeWorker(URL.createObjectURL(blob), options);
        } catch { return new NativeWorker(script, options); }
      };
      window.Worker.prototype = NativeWorker.prototype;
    }
  } catch {}
  // Corrupt or missing sound files must not stop a game that can run muted.
  try {
    const wrapDecode = Ctx => {
      const nativeDecode = Ctx?.prototype?.decodeAudioData;
      if (typeof nativeDecode !== "function" || Ctx.prototype.__turboDecode) return;
      Ctx.prototype.__turboDecode = true;
      Ctx.prototype.decodeAudioData = function (data, success, failure) {
        let delivered = false;
        const silent = () => {
          try {
            const rate = this.sampleRate || 44100;
            return this.createBuffer(2, 1, rate);
          } catch { return null; }
        };
        const deliver = value => {
          if (delivered) return;
          delivered = true;
          if (typeof success === "function") { try { success(value); } catch {} }
        };
        let result;
        try {
          result = nativeDecode.call(this, data, value => deliver(value));
        } catch (error) {
          const buffer = silent();
          deliver(buffer);
          return Promise.resolve(buffer);
        }
        if (result && typeof result.then === "function") {
          return result.catch(error => {
            const buffer = silent();
            if (buffer) { deliver(buffer); return buffer; }
            if (typeof failure === "function") failure(error);
            throw error;
          });
        }
        return result;
      };
    };
    wrapDecode(window.AudioContext);
    wrapDecode(window.webkitAudioContext);
    wrapDecode(window.OfflineAudioContext);
    wrapDecode(window.webkitOfflineAudioContext);
  } catch {}
  // Multipart files fetched directly by custom launchers recover through the
  // shared downloader: bounded retries, byte-range resume, partial reuse,
  // integrity checks, connection waits and approved identical alternates.
  // Loaders already using TurboSourceRecovery call the native fetch directly.
  try {
    const recovery = window.TurboSourceRecovery;
    const nativeFetch = window.fetch;
    if (recovery?.fetchRecovered && typeof nativeFetch === "function" && !nativeFetch.__turboRecovered) {
      const recoveredFetch = function (input, init) {
        try {
          const request = input instanceof Request ? input : null;
          let url = request ? request.url : String(input);
          // Custom launchers fetch part files relative to <base>; resolve them
          // before checking for a part suffix so recovery also covers them.
          try { url = new URL(url, document.baseURI).href; } catch {}
          const method = String(init?.method || request?.method || "GET").toUpperCase();
          const headers = new Headers(init?.headers || request?.headers || undefined);
          const partFile = /\.part\d+(?:[?#]|$)/i.test(url) && /^https?:/i.test(url);
          const skip = !partFile || method !== "GET" || init?.body || request?.body || headers.has("range")
            || /\/api\/proxy\b/i.test(url) || init?.credentials === "include" || request?.credentials === "include";
          if (skip) return nativeFetch.call(this, input, init);
          const signal = init?.signal || request?.signal || undefined;
          return recovery.fetchRecovered(url, {
            method: "GET", signal,
            credentials: init?.credentials || request?.credentials,
            mode: init?.mode || request?.mode,
            cache: init?.cache || request?.cache,
            redirect: init?.redirect || request?.redirect,
            referrer: init?.referrer || request?.referrer,
            referrerPolicy: init?.referrerPolicy || request?.referrerPolicy
          });
        } catch { return nativeFetch.call(this, input, init); }
      };
      recoveredFetch.__turboRecovered = true;
      window.fetch = recoveredFetch;
    }
  } catch {}
  // Some exports always request raw mouse movement, even on platforms
  // supporting only standard pointer lock. Retry just that unsupported option.
  // Keep the browser's normal gesture, permission and sandbox checks intact.
  const lock = Element.prototype.requestPointerLock;
  if (typeof lock === "function") {
    let rawUnsupported = false;
    const pending = new WeakMap();
    Element.prototype.requestPointerLock = function (...args) {
      if (!args[0]?.unadjustedMovement) return lock.apply(this, args);
      // Unity can request the same lock twice in one click handler.
      if (pending.has(this)) return pending.get(this);
      const result = rawUnsupported ? lock.call(this) : lock.apply(this, args);
      if (typeof result?.catch !== "function") return result;
      const request = result.catch(error => {
        if (rawUnsupported || error?.name !== "NotSupportedError") throw error;
        rawUnsupported = true;
        return lock.call(this);
      }).finally(() => pending.delete(this));
      pending.set(this, request);
      return request;
    };
  }
  if (config.emulator) {
    // The sandbox has a new in-memory database on each launch. In 4.2.0
    // the HEAD request only validates an old ROM cache entry, which cannot
    // exist here. The engine still owns decompression, saves and controls.
    function prepareCartridge(engine) {
      const url = engine.config?.gameUrl;
      if (!databaseDenied || !window.TurboIDB || engine.ejs_version !== "4.2.0"
          || !engine.config?.startOnLoad || engine.failedToStart
          || typeof url !== "string" || !url.startsWith("https://cdn.jsdelivr.net/gh/")
          || url !== window.EJS_gameUrl || /[?#]/.test(url)
          || typeof engine.downloadFile !== "function" || engine.downloadFile.length !== 4) return;
      const download = engine.downloadFile;
      const network = navigator.connection;
      const parallel = !network?.saveData && !/2g$/.test(network?.effectiveType || "")
        && !(navigator.deviceMemory <= 2)
        && /^(?:gba|gb|nes|snes|n64|parallel_n64|segaMD|segaGG|segaMS|atari2600)$/.test(engine.config.system);
      let progress;
      // For cartridge systems overlap the transfer with core compilation,
      // after Play. Keep large disc images and constrained connections serial.
      const file = parallel && download.call(engine, url, value => progress?.(value), true,
        { method: "GET", responseType: "arraybuffer" });
      engine.downloadFile = function (source, update, absolute, options) {
        if (source === url && absolute) {
          if (options?.method === "HEAD") return Promise.resolve({ headers: {} });
          if (options?.method === "GET" && options.responseType === "arraybuffer") {
            engine.downloadFile = download;
            progress = update;
            if (file) return file;
          }
        }
        return download.apply(this, arguments);
      };
    }
    // EmulatorJS briefly opens its menu across Start and Select on phones.
    // Leave its normal menu toggle and game-specific start hooks in place.
    window.EJS_ready = () => {
      const engine = window.EJS_emulator;
      const clearControls = () => {
        // The initial srcdoc script can run before the frame knows its pointer type.
        if (matchMedia("(pointer: coarse)").matches) engine?.menu?.close?.();
      };
      if (!engine || engine.started) return clearControls();
      // A terminal network failure leaves only a Settings button on screen.
      // Wait for the engine to exhaust its own fallback before offering Retry.
      const observer = new MutationObserver(checkFailure);
      function checkFailure() {
        if (!engine.failedToStart) return;
        observer.disconnect();
        if (engine.started || !engine.textElem) return;
        const message = engine.textElem.innerText;
        if (message === engine.localization?.("Network Error")) stopStartup();
        if (message === engine.localization?.("Outdated EmulatorJS version")) stopStartup("version");
      }
      if (engine.textElem) observer.observe(engine.textElem, { childList: true });
      checkFailure();
      prepareCartridge(engine);
      engine.on?.("start", () => {
        observer.disconnect();
        clearControls();
      });
    };
  }

  // A missing sprite or level file can stop an OpenFL preload. Keep a
  // per-game budget and never send a cache key or query to another host.
  if (config.openFL || config.emulator) {
    const retried = new Set();
    // EmulatorJS falls back to a different core version on any failure.
    // Give the configured core and cartridge one more attempt first.
    function emulatorFile(src) {
      if (typeof src !== "string" || !src.startsWith("https://cdn.jsdelivr.net/gh/") || /[?#]/.test(src)) return false;
      if (src === window.EJS_gameUrl) return true;
      if (typeof window.EJS_pathtodata !== "string") return false;
      const base = window.EJS_pathtodata.replace(/\/?$/, "/");
      return src.startsWith(base) && /^cores\/[\w-]+-wasm\.data$/.test(src.slice(base.length));
    }
    function retryURL(src) {
      if (config.emulator) {
        if (retried.size >= 2 || retried.has(src) || !emulatorFile(src)) return;
        retried.add(src);
        return src;
      }
      const base = document.baseURI;
      if (retried.size >= 6 || retried.has(src) || !base.startsWith("https://cdn.jsdelivr.net/gh/")) return;
      const folder = new URL(".", base).href;
      if (!src.startsWith(folder)) return;
      const relative = src.slice(folder.length);
      // OpenFL loads the song list only after the player selects a track.
      // Keep this retry confined to manifests in the same pinned game build.
      const manifest = /^manifest\/[\w-]+\.json(?:\?|$)/i.test(relative) && /@[a-f0-9]{40}\//.test(folder);
      if (!manifest && !/^(?:assets|flixel)\//.test(relative)) return;
      const path = new URL(src).pathname;
      if (!/\.(?:png|jpe?g|webp|json|xml|txt|ogg|mp3|wav)$/i.test(path)) return;
      retried.add(src);
      // jsDelivr can reject a file or package for size. Use the same public
      // GitHub path and revision. Never guess an unversioned branch.
      const repo = path.match(/^\/gh\/([\w-]+\/[\w.-]+)@(main|master|gh-pages|[a-f0-9]{40})\/(.+)$/);
      return repo ? "https://raw.githubusercontent.com/" + repo[1] + "/" + repo[2] + "/" + repo[3] : src;
    }

    // These preloaded images are detached. Their errors never reach document.
    function retrySprite(event) {
      if (!event.isTrusted || this.isConnected || this.srcset) return;
      const src = this.src;
      const retry = retryURL(src);
      if (!retry) return;
      event.stopImmediatePropagation();
      setTimeout(() => {
        if (this.src === src && !this.srcset && !this.naturalWidth) this.src = retry;
      }, 400);
    }
    if (config.openFL) window.Image = new Proxy(window.Image, {
      construct(target, args, ctor) {
        const image = Reflect.construct(target, args, ctor);
        image.addEventListener("error", retrySprite, { capture: true, once: true });
        return image;
      }
    });

    // Chromium can append late bytes from an error body to a new binary
    // response if the same XHR is reopened at HEADERS_RECEIVED. Wait for
    // loadend and keep the original callbacks, response type and aborts.
    const open = XMLHttpRequest.prototype.open;
    const reads = new WeakMap();
    const pending = new WeakMap();
    function monitorRead(event) {
      const source = reads.get(this);
      if (source && !this.withCredentials) {
        const headers = event.type === "readystatechange" && this.readyState === 2;
        const temporary = [408, 425, 429, 500, 502, 503, 504].includes(this.status);
        const lost = config.emulator && event.type === "error";
        // A jsDelivr package-size response can be intermittent for a cartridge.
        // Retry only the original public file, never a redirect or another core.
        const cartridge = config.emulator && source === window.EJS_gameUrl && this.responseURL === source;
        const rejected = this.status === 403 && (config.openFL || cartridge);
        if (lost || (headers && (temporary || rejected))) {
          const retry = retryURL(lost ? source : this.responseURL);
          let delay = 0;
          if (retry && headers && (this.status === 429 || this.status === 503 || (cartridge && rejected))) {
            const header = this.getResponseHeader("Retry-After");
            const seconds = header && /^\d+$/.test(header.trim()) ? Number(header.trim()) : 0;
            // Respect a long rate-limit window instead of hammering the host.
            if (seconds > 30) return;
            delay = Math.max(delay, seconds * 1000);
          }
          if (retry) pending.set(this, { url: retry, lost, delay });
        }
      }
      const next = pending.get(this);
      if (!next) return;
      if (!this.status && !next.lost) { pending.delete(this); return; }
      event.stopImmediatePropagation();
      if (event.type !== "loadend") return;
      reads.delete(this);
      const type = this.responseType;
      const resume = () => {
        // A new open() or abort() during backoff cancels this recovery.
        if (pending.get(this) !== next || this.readyState !== 4) return;
        pending.delete(this);
        open.call(this, "GET", next.url, true);
        this.responseType = type;
        this.send();
      };
      if (config.emulator) setTimeout(resume, Math.max(500, next.delay || 0));
      else if (next.delay) setTimeout(resume, next.delay);
      else resume();
    }
    XMLHttpRequest.prototype.open = function (method, url, async) {
      reads.delete(this);
      pending.delete(this);
      const result = open.apply(this, arguments);
      if (method === "GET" && async !== false && arguments.length <= 3) {
        if (config.openFL) reads.set(this, true);
        else if (emulatorFile(url)) reads.set(this, url);
      }
      return result;
    };
    // OpenFL attaches callbacks before calling open(). In Chromium, XHR
    // events at the target can run in registration order even in capture.
    window.XMLHttpRequest = new Proxy(window.XMLHttpRequest, {
      construct(target, args, ctor) {
        const xhr = Reflect.construct(target, args, ctor);
        for (const type of ["readystatechange", "progress", "load", "error", "loadend"]) {
          xhr.addEventListener(type, monitorRead, true);
        }
        return xhr;
      }
    });
  }
  // Legacy Unity loaders often treat merged blob assets as relative paths.
  // Preserve complete asset URLs without changing their relative-path resolver.
  const wrappedUnity = new WeakSet();
  function prepareUnity(loader) {
    if (!loader || typeof loader.instantiate !== "function" || wrappedUnity.has(loader.instantiate)) return loader;
    const original = loader.instantiate;
    function instantiate(...args) {
      const instance = original.apply(this, args);
      const module = instance?.Module;
      if (module && typeof module.resolveBuildUrl === "function") {
        const resolve = module.resolveBuildUrl;
        module.resolveBuildUrl = function (url) {
          return typeof url === "string" && /^(?:blob:|data:|https?:\/\/)/i.test(url)
            ? url : resolve.call(this, url);
        };
      }
      return instance;
    }
    wrappedUnity.add(instantiate);
    try { loader.instantiate = instantiate; } catch { /* Read-only loaders retain their own resolver. */ }
    return loader;
  }
  try {
    let unity = window.UnityLoader;
    Object.defineProperty(window, "UnityLoader", {
      configurable: true,
      get: () => prepareUnity(unity),
      set: value => { unity = prepareUnity(value); }
    });
  } catch { /* A game with a non-configurable global keeps its own loader. */ }
  // Modern Unity loaders resolve StreamingAssets against document.URL. In an
  // isolated srcdoc player that URL is about:srcdoc, while document.baseURI is
  // the real launcher/creator asset base. Normalize the configuration before
  // the loader's own script.onload callback starts the game.
  const wrappedUnityInstances = new WeakSet();
  function prepareUnityInstance() {
    const original = window.createUnityInstance;
    if (typeof original !== "function" || wrappedUnityInstances.has(original)) return;
    function createUnityInstance(...args) {
      const options = args[1];
      if (options && typeof options === "object") {
        try {
          args[1] = { ...options, streamingAssetsUrl: new URL(options.streamingAssetsUrl || "StreamingAssets", document.baseURI).href };
        } catch { /* Let the original loader report genuinely invalid options. */ }
      }
      return original.apply(this, args);
    }
    wrappedUnityInstances.add(createUnityInstance);
    try { window.createUnityInstance = createUnityInstance; } catch { /* Read-only games keep their own runtime. */ }
  }
  document.addEventListener("load", event => {
    if (event.target?.tagName === "SCRIPT") prepareUnityInstance();
  }, true);
  window.addEventListener("load", prepareUnityInstance, { once: true });
  prepareUnityInstance();
  // Surface startup trouble without suppressing the original error or replacing
  // a running game. Only a neutral message and asset hostname leave the frame.
  // Large native documents may still be streaming long after this first
  // bootstrap. Keep startup reporting open until their DOM is ready, then
  // allow a bounded window for asynchronous engine downloads.
  let readyAt = document.readyState === "loading" ? Infinity : Date.now();
  document.addEventListener("DOMContentLoaded", () => { readyAt = Date.now(); }, { once: true });
  let runtimeReports = 0;
  const optionalHosts = /(?:^|\.)(?:google-analytics\.com|googletagmanager\.com|googlesyndication\.com|doubleclick\.net|googleadservices\.com|adinplay\.com|btloader\.com|onesignal\.com|mochibot\.com|imasdk\.googleapis\.com|google\.com|yandex\.ru|yandex\.net|poki\.com|poki\.io|gamemonetize\.com|gamedistribution\.com|crazygames\.com|sdk\.privacy-center\.org|cpmstar\.com|cloudflareinsights\.com|gamesnacks\.com|metarouter\.io|editmysite\.com|inmobi\.com)$/i;
  function reportStartupError(detail, source = "") {
    if (Date.now() - readyAt > 90000 || runtimeReports >= 3) return;
    let assetHost = "";
    try {
      if (!source) throw new Error("No asset source");
      const url = new URL(source, document.baseURI);
      // Some archived SDKs wrap ad tags in a missing null.html endpoint.
      // A failed optional ad tag shouldn't move the game under the pointer.
      if (/\/null\.(?:html|json)$/i.test(url.pathname)) return;
      // Archived ad SDKs sometimes request a directory as a script. That is
      // never a game file and its 403 is not a loading failure.
      if (url.pathname.endsWith("/")) return;
      if (url.protocol === "blob:") return;
      if (url.hostname === "cdn.jsdelivr.net" && /^\/projects\//i.test(url.pathname)) return;
      if (optionalHosts.test(url.hostname) || /\/gh\/st39\/sdk(?:@|\/)/i.test(url.pathname)
        || /\/gh\/(?:genizy|bubblfan)\/fancade(?:@|\/)/i.test(url.pathname)
        || /\/gh\/bubbls\/UGS-Assets(?:@|\/)/i.test(url.pathname)
        || /\/gh\/a456pur\/seraph(?:@|\/)[^?]*\/[0-9]+i\/s\/[^/]+\.mp3$/i.test(url.pathname)
        || /(?:poki-sdk|gamemonetize|sdkjs\.js|ga\.js|ima3\.js|analytics\.js|gamesnacks|gtag\/js|jsapi|yandex|adsbygoogle|googletag|prebid)/i.test(url.pathname)
        || /\/prebid(?:\d+(?:\.\d+)*)?(?:\.min)?\.js$/i.test(url.pathname)) return;
      if (/^https?:$/.test(url.protocol)) assetHost = url.hostname;
    } catch {}
    runtimeReports++;
    try { parent.postMessage({ type: "turbogames:status", nonce: config.nonce, code: "runtime-error", detail, assetHost }, config.parentOrigin); } catch {}
  }
  function stopStartup(reason) {
    parent.postMessage({ type: "turbogames:status", nonce: config.nonce, code: "required-file-failed",
      incompatible: reason === "version" }, config.parentOrigin);
    window.stop();
  }
  if (!nativeLaunch) window.addEventListener("turbogames:missing-assets", stopStartup, { once: true });

  // Only the launcher script is safe to repeat. The engine has its own
  // fallback for individual dependencies such as emulator.min.js.
  function recoverEmulatorLoader(tag) {
    if (!config.emulator || window.EJS_emulator || tag.onload || tag.onerror || tag.integrity
        || tag.crossOrigin != null || typeof window.EJS_pathtodata !== "string"
        || !tag.src.startsWith("https://cdn.jsdelivr.net/gh/")
        || tag.src !== window.EJS_pathtodata.replace(/\/?$/, "/") + "loader.js") return false;
    if (tag.hasAttribute("data-turbo-retried")) {
      stopStartup();
    } else {
      const retry = document.createElement("script");
      retry.src = tag.src;
      retry.setAttribute("data-turbo-retried", "");
      setTimeout(() => {
        if (!window.EJS_emulator && tag.isConnected && tag.src === retry.src) tag.after(retry);
      }, 500);
    }
    return true;
  }
  // Some games use dozens of parser-blocking scripts with dependencies on
  // the previous tag. An asynchronous retry would run after those dependents.
  let scriptRetries = 0;
  function recoverOrderedScript(tag) {
    if (document.readyState !== "loading" || tag.async || tag.defer || tag.noModule
        || tag.onload || tag.onerror || tag.integrity || tag.crossOrigin != null
        || (tag.type && !/^(?:text|application)\/javascript$/i.test(tag.type))) return false;
    const marker = document.querySelector("base[data-turbo-ordered]");
    if (!marker) return false;
    const folder = new URL(marker.dataset.turboOrdered, marker.href);
    if (!/^https?:$/.test(folder.protocol) || !folder.href.endsWith("/") || !tag.src.startsWith(folder.href)
        || !/\.js(?:[?#]|$)/i.test(tag.src)) return false;
    const required = tag.hasAttribute("data-turbo-required");
    if (tag.hasAttribute("data-turbo-retried") || scriptRetries >= 6) {
      if (!required) return false;
      // Stop before the game can initialize or save without this dependency.
      stopStartup();
      return true;
    }
    scriptRetries++;
    const retry = document.createElement("script");
    retry.src = tag.src;
    if (tag.charset) retry.charset = tag.charset;
    retry.setAttribute("data-turbo-retried", "");
    if (required) retry.setAttribute("data-turbo-required", "");
    // Only during parsing, and only a new script element with the same URL.
    // Let the browser serialize attributes, never write raw game markup here.
    document.write(retry.outerHTML);
    return true;
  }
  function optionalContextError(error) {
    const raw = typeof error === "string" ? error : (error?.reason ?? error?.error ?? error);
    const message = (typeof raw === "string" ? raw : raw?.message) || error?.message || "";
    const candidates = [message, message.replace(/^Uncaught (?:SyntaxError: )?/, "")];
    const stack = String(raw?.stack || error?.error?.stack || error?.reason?.stack || "");
    if (/gmsoftsdk_v5\.js/i.test(stack)) return true;
    if (/GenericFighterMaybe\.js/i.test(String(error?.filename || "") + " " + stack) && /reading 'duration'/i.test(message)) return true;
    if (/sdk\.enjoy4fun\.com/i.test(stack) || /reading 'adsScriptLoaded'/i.test(message)) return true;
    if (/no supported source was found/i.test(message)) return true;
    // A page can opt in to its one verified optional remote-script error by
    // naming the exact message in meta. Never skip every opaque script error.
    const tolerated = document.querySelector('meta[name="turbogames-tolerate-error"]')?.content;
    if (tolerated) {
      try {
        const pattern = new RegExp(tolerated);
        if (candidates.some(value => pattern.test(value))) return true;
      } catch { /* An invalid pattern tolerates nothing. */ }
    }
    return /(?:service\s*worker|serviceWorker|(?:set|assign).*domain.*sandbox)/i.test(message)
      || /unable to decode audio data/i.test(message)
      || /Permissions check failed/i.test(message)
      || /play\(\) request was interrupted by a call to pause\(\)/i.test(message)
      || /play\(\) failed because the user didn't interact with the document first/i.test(message)
      || /reading 'settingsGame'/i.test(message)
      || /null function or function signature mismatch/i.test(message)
      || /blocked a frame .*cross-origin frame/i.test(message)
      || /^(?:uncaught )?event$/i.test(message)
      || /(?:ym|gtag|YaGames|PokiSDK|CrazyGames|gameMonetize|adsbygoogle|googletag|sdk|__jp0) is not defined/i.test(message)
      || /maeExportApis_ is not a function/i.test(message)
      || /Unexpected identifier 'Content'/i.test(message)
      || (typeof Event !== "undefined" && error?.constructor === Event)
      || (error?.name === "NotAllowedError" && /\bwake[- ]?lock\b.*\bpermissions policy\b/i.test(message));
  }
  window.addEventListener("error", event => {
    if (event.target && event.target !== window) {
      // Godot launchers report progress and retry their initial engine tag.
      // A failed second attempt still gets the normal player notice.
      // A failed proxied file is retried at its direct address by the proxy
      // bootstrap. The direct tag reports its own error if that also fails.
      if (event.target.hasAttribute("data-turbo-proxy")) return;
      const failedSrc = event.target.getAttribute("src")?.trim();
      if (event.target.tagName === "SCRIPT" && !event.target.hasAttribute("data-turbo-godot")
          && !event.target.hasAttribute("data-turbo-unity-loader") && failedSrc && failedSrc !== "//") {
        if (event.isTrusted && (recoverEmulatorLoader(event.target) || recoverOrderedScript(event.target))) return;
        reportStartupError("A game script could not be downloaded.", event.target.src);
      }
      return;
    }
    const errorStack = String(event.error?.stack || "");
    if (/gmsoftsdk|games\.azgame\.io/i.test(String(event.filename || "") + errorStack)) return;
    if (/\/gh\/st39\/sdk|poki-sdk|gamemonetize|sdkjs\.js|ga\.js|ima3\.js|cpmstar\.com|gamesnacks|fundingchoicesmessages\.google|googletagservices\.com|securepubads\.g\.doubleclick\.net/i.test(errorStack)) return;
    if (!optionalContextError(event)) reportStartupError("The game reported a startup script error.", event.filename || "");
  }, true);
  window.addEventListener("unhandledrejection", event => {
    if (!optionalContextError(event.reason)) reportStartupError("A game startup operation failed.");
  });
  function install(kind, initial) {
    const values = Object.create(null);
    for (const [key, value] of Object.entries(initial || {})) if (typeof value === "string") values[key] = value;
    const emit = () => !config.temporary && window.parent.postMessage({ type: "turbogames:storage", kind, nonce: config.nonce, data: { ...values } }, config.parentOrigin);
    const methods = {
      getItem(key) { key = String(key); return Object.hasOwn(values, key) ? values[key] : null; },
      setItem(key, value) { key = String(key); value = String(value); const previous = values[key]; values[key] = value; if (JSON.stringify(values).length > 8 * 1024 * 1024) { if (previous === undefined) delete values[key]; else values[key] = previous; throw new DOMException("Game storage is full", "QuotaExceededError"); } emit(); },
      removeItem(key) { delete values[String(key)]; emit(); },
      clear() { for (const key of Object.keys(values)) delete values[key]; emit(); },
      key(index) { return Object.keys(values)[Number(index)] ?? null; }
    };
    const storage = new Proxy(methods, {
      get(target, key) { if (key === "length") return Object.keys(values).length; if (key === Symbol.toStringTag) return "Storage"; if (key in target) return target[key]; return values[key]; },
      set(target, key, value) { if (typeof key === "string") methods.setItem(key, value); return true; },
      deleteProperty(target, key) { methods.removeItem(key); return true; },
      ownKeys() { return Object.keys(values); },
      getOwnPropertyDescriptor(target, key) { if (Object.hasOwn(values, key)) return { configurable: true, enumerable: true, writable: true, value: values[key] }; return Object.getOwnPropertyDescriptor(target, key); }
    });
    return storage;
  }
  for (const [name, kind] of [["localStorage", "local"], ["sessionStorage", "session"]]) {
    try { window[name].getItem("turbo-storage-check"); }
    catch { try { Object.defineProperty(window, name, { configurable: true, value: install(kind, config[kind]) }); } catch {} }
  }
  let cookieBlocked = false;
  try { void document.cookie; document.cookie = "__turbo_cookie_probe=1"; document.cookie = "__turbo_cookie_probe=; max-age=0"; }
  catch { cookieBlocked = true; }
  if (cookieBlocked) {
    let jar;
    try { jar = JSON.parse(localStorage.getItem("__turbo_cookie_jar") || "{}"); } catch { jar = {}; }
    try { Object.defineProperty(document, "cookie", {
      configurable: true,
      get: () => Object.entries(jar).map(([key, value]) => `${key}=${value}`).join("; "),
      set(value) {
        const parts = String(value).split(";");
        const split = parts[0].indexOf("=");
        if (split < 1) return;
        const key = parts[0].slice(0, split).trim();
        const expires = parts.find(part => /^\s*expires=/i.test(part));
        const expired = parts.some(part => /^\s*max-age\s*=\s*0\s*$/i.test(part)) || (expires && Date.parse(expires.slice(expires.indexOf("=") + 1)) < Date.now());
        if (expired) delete jar[key]; else jar[key] = parts[0].slice(split + 1);
        localStorage.setItem("__turbo_cookie_jar", JSON.stringify(jar));
      }
    }); } catch {}
  }
  try { document.domain = document.domain; }
  catch {
    let domain = new URL(document.baseURI).hostname;
    try { Object.defineProperty(document, "domain", { configurable: true, get: () => domain, set: value => { domain = String(value); } }); } catch {}
  }
  let databaseDenied = false;
  try {
    const probe = indexedDB.open("__turbo_storage_probe");
    probe.onsuccess = () => { probe.result.close(); indexedDB.deleteDatabase("__turbo_storage_probe"); };
  } catch { databaseDenied = true; }
  if (databaseDenied && window.TurboIDB) {
    let announced = false;
    let worldFiles;
    function manualSaves() {
      if (announced) return;
      announced = true;
      parent.postMessage({ type: "turbogames:status", nonce: config.nonce, code: "manual-saves" }, config.parentOrigin);
    }
    window.addEventListener("turbogames:temporary-saves", manualSaves, { once: true });
    const database = new Proxy(window.TurboIDB.indexedDB, {
      get(target, property) {
        if (property === "open") return (...args) => {
          // These two caches contain game assets, never the player's saves.
          const background = config.worldFiles === "modern" && args[0] === "modernclient-loading-background";
          const assets = config.worldFiles === "magic" && args[0] === "_net_lax1dude_eaglercraft_internal_PlatformFilesystem_modpack_1_6_4_magic_assetRepository";
          const unityCache = window.__TURBOGAMES_USERFS__ === "/idbfs" && args[0] === "UnityCache";
          if (!background && !assets && !unityCache && args[0] !== window.__TURBOGAMES_USERFS__ && !worldFiles?.handles(args[0])) manualSaves();
          return target.open(...args);
        };
        const value = target[property];
        return typeof value === "function" ? value.bind(target) : value;
      }
    });
    for (const [key, value] of Object.entries(window.TurboIDB)) if (/^IDB/.test(key)) {
      try { Object.defineProperty(window, key, { configurable: true, value }); } catch {}
    }
    try { Object.defineProperty(window, "indexedDB", { configurable: true, value: database }); } catch {}
    window.__turboMemoryIndexedDB = true;
    if (config.worldFiles && !config.temporary) {
      const warn = () => {
        announced = true;
        parent.postMessage({ type: "turbogames:status", nonce: config.nonce, code: "worlds-unavailable" }, config.parentOrigin);
      };
      const start = () => {
        try {
          worldFiles = window.TurboWorldFiles.start(config, warn);
          return worldFiles.ready;
        } catch { warn(); }
      };
      // Prepared pages already include the helper. Direct pages load it
      // next to player-compat before the client's load listener runs.
      const ready = nativeLaunch ? new Promise(resolve => {
        const helper = document.createElement("script");
        helper.src = new URL("vendor/games/world-files.js", document.currentScript.src).href;
        helper.onload = () => resolve(start());
        helper.onerror = () => { warn(); resolve(); };
        document.head.appendChild(helper);
      }) : start();
      if (!nativeLaunch) window.__TURBO_WORLDS_READY__ = ready;
      else window.addEventListener("load", () => {
        // The integrated server's worker cannot reach the frame's
        // IndexedDB. Use the client's own single-thread option.
        if (config.worldFiles === "reflex" && window.eaglercraftXOpts) window.eaglercraftXOpts.singleThreadMode = true;
        const main = window.main;
        if (typeof main === "function") window.main = async function (...args) {
          await ready;
          return main.apply(this, args);
        };
      }, { once: true });
    }
  }
  // On-screen touch controls from the TurboGames player send key events here.
  const touchPressed = new Map();
  const touchCodes = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, " ": 32, Escape: 27, Shift: 16, Tab: 9, z: 90, x: 88, Z: 90, X: 88, c: 67, C: 67, v: 86, V: 86 };
  function dispatchTouchKey(key, down, tap = false) {
    if (typeof key !== "string" || !key || key.length > 20) return;
    const pressed = touchPressed.get(key);
    if (down) {
      // A second quick tap must produce a separate press, never a stale keyup.
      if (pressed?.timer) dispatchTouchKey(key, false);
      else if (pressed) return;
      touchPressed.set(key, { since: performance.now(), timer: 0 });
    } else {
      if (!pressed) return;
      if (pressed.timer) clearTimeout(pressed.timer);
      // The sender and game run on different schedules. A busy game may
      // receive both messages in the same frame. Measure the minimum hold
      // here, without delaying long presses, gamepads or cancellations.
      const remaining = tap ? 60 - (performance.now() - pressed.since) : 0;
      if (remaining > 0) {
        pressed.timer = setTimeout(() => dispatchTouchKey(key, false), remaining);
        return;
      }
      touchPressed.delete(key);
    }
    const code = key === "/" ? "Slash" : key.length === 1 ? (key === " " ? "Space" : `Key${key.toUpperCase()}`) : key;
    const keyCode = key === "/" ? 191 : touchCodes[key] || (/^[a-z]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : 0);
    const type = down ? "keydown" : "keyup";
    const init = { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true };
    try {
      const ev = new KeyboardEvent(type, init);
      try { Object.defineProperty(ev, "keyCode", { get: () => keyCode }); Object.defineProperty(ev, "which", { get: () => keyCode }); } catch {}
      const active = document.activeElement;
      const target = active && active !== document.documentElement && active !== document.body ? active : (document.body || document.documentElement);
      target.dispatchEvent(ev);
    } catch {}
  }
  function releaseTouchKeys() {
    for (const key of [...touchPressed.keys()]) dispatchTouchKey(key, false);
  }
  window.addEventListener("message", event => {
    if (event.source !== window.parent || event.origin !== config.parentOrigin) return;
    const data = event.data;
    if (!data || typeof data.type !== "string") return;
    if (data.type === "turbogames:touch-release-all") { releaseTouchKeys(); return; }
    if (data.type !== "turbogames:touch-key" || typeof data.key !== "string") return;
    dispatchTouchKey(data.key, Boolean(data.down), data.tap === true);
  });
  window.addEventListener("blur", releaseTouchKeys);
  window.addEventListener("pagehide", releaseTouchKeys);
  document.addEventListener("visibilitychange", () => { if (document.hidden) releaseTouchKeys(); });

  // Chromium can send compatibility mouse clicks at an offset inside a
  // sandboxed game frame. Handle clean single-finger taps on normal HTML
  // controls at the real touch point and cancel the displaced native click.
  try {
    const tapControlSelector = 'button, a[href], input[type="button"], input[type="submit"], input[type="reset"], input[type="checkbox"], input[type="radio"], summary, label, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"], [onclick]';
    let pendingTap;
    const tapControlAt = (x, y) => {
      const element = document.elementFromPoint(x, y);
      const control = element?.closest?.(tapControlSelector);
      return control && control.contains(element) ? control : null;
    };
    const tapControlDisabled = control => Boolean(
      control.disabled || control.getAttribute?.("aria-disabled") === "true" || control.closest?.("[inert]")
    );
    window.addEventListener("touchstart", event => {
      if (event.touches.length !== 1) { pendingTap = undefined; return; }
      const touch = event.touches[0];
      const control = tapControlAt(touch.clientX, touch.clientY);
      pendingTap = control && !tapControlDisabled(control)
        ? { identifier: touch.identifier, x: touch.clientX, y: touch.clientY, control }
        : undefined;
    }, { capture: true, passive: true });
    window.addEventListener("touchmove", event => {
      if (!pendingTap) return;
      const touch = [...event.touches].find(item => item.identifier === pendingTap.identifier);
      if (!touch || event.touches.length !== 1 || Math.hypot(touch.clientX - pendingTap.x, touch.clientY - pendingTap.y) > 10) {
        pendingTap = undefined;
      }
    }, { capture: true, passive: true });
    window.addEventListener("touchcancel", () => { pendingTap = undefined; }, { capture: true, passive: true });
    window.addEventListener("touchend", event => {
      const tap = pendingTap;
      pendingTap = undefined;
      if (!tap || event.defaultPrevented || event.touches.length || !event.cancelable) return;
      const touch = [...event.changedTouches].find(item => item.identifier === tap.identifier);
      if (!touch || Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) > 10) return;
      const control = tapControlAt(touch.clientX, touch.clientY);
      if (!control || control !== tap.control || tapControlDisabled(control)) return;
      event.preventDefault();
      try { control.focus({ preventScroll: true }); } catch {}
      try { control.click(); } catch {}
    }, { passive: false });
  } catch { /* Native touches keep working if this helper cannot load. */ }

  if (nativeLaunch) {
    // The parent cannot inspect a sandboxed native document. This confirms
    // that the prepared game document parsed, independently of later assets.
    const reportDocumentReady = () => parent.postMessage({
      type: "turbogames:status",
      nonce: config.nonce,
      code: "native-document-ready"
    }, config.parentOrigin);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", reportDocumentReady, { once: true });
    else reportDocumentReady();
  }
})();
