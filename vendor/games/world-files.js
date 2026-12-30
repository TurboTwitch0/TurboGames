/* Persistent copies of the integrated server's files for sandboxed clients.
   The actual game and its IndexedDB implementation stay in the opaque frame. */
(() => {
  "use strict";
  const prefix = "_net_lax1dude_eaglercraft_v1_8_internal_PlatformFilesystem_";
  const modpack = "_net_lax1dude_eaglercraft_internal_PlatformFilesystem_modpack_1_6_4_magic_";

  function open(factory, name) {
    return new Promise((resolve, reject) => {
      const request = factory.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("filesystem", { keyPath: ["path"] });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }

  function write(db, files) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("filesystem", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore("filesystem");
      for (const { op, path, data } of files) {
        if (op === "clear") store.clear();
        else if (op === "delete") store.delete([path]);
        else store.put({ path, data });
      }
    });
  }

  async function restore(factory, name, files) {
    if (!files.length) return;
    const db = await open(factory, name);
    try { await write(db, files); }
    finally { db.close(); }
  }

  function read(db) {
    return new Promise((resolve, reject) => {
      const request = db.transaction("filesystem").objectStore("filesystem").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function watch(idb, names, send, failed) {
    const transactions = new WeakMap();
    const proto = idb.IDBObjectStore.prototype;
    for (const op of ["put", "add", "delete", "clear"]) {
      const original = proto[op];
      proto[op] = function (...args) {
        const request = original.apply(this, args);
        const tx = this.transaction;
        const drive = names.get(tx.db.name);
        if (!drive || this.name !== "filesystem") return request;
        try {
          const key = args[0];
          let change;
          if (op === "clear") change = { drive, op };
          else if (op === "delete") {
            const path = Array.isArray(key) ? key[0] : key;
            if (typeof path !== "string") throw new Error("Unrecognized filename");
            change = { drive, op, path };
          } else {
            if (typeof key?.path !== "string" || !(key.data instanceof ArrayBuffer)) throw new Error("Unrecognized file");
            // The WASM host can reuse the original buffer immediately.
            change = { drive, op: "put", path: key.path, data: key.data.slice(0) };
          }
          let changes = transactions.get(tx);
          if (!changes) {
            changes = [];
            transactions.set(tx, changes);
            tx.addEventListener("complete", () => { if (changes.length) send(changes); }, { once: true });
          }
          request.addEventListener("success", () => changes.push(change), { once: true });
        } catch { failed(); }
        return request;
      };
    }
  }

  // The client doubles its UI at 640 x 480, even when that crops the
  // welcome screen. Use a single UI scale for small framed windows.
  function fitMenus() {
    const getRatio = Object.getOwnPropertyDescriptor(window, "devicePixelRatio")?.get;
    const original = window.devicePixelRatio;
    try {
      Object.defineProperty(window, "devicePixelRatio", {
        configurable: true,
        get() {
          const ratio = getRatio ? getRatio.call(window) : original;
          if (!innerWidth || !innerHeight) return ratio;
          const w = innerWidth * ratio, h = innerHeight * ratio;
          const factor = Math.max(1, Math.min(Math.floor(w / 320), Math.floor(h / 240)));
          if (w / factor >= 440 && h / factor >= 344) return ratio;
          return Math.max(440 / innerWidth, 352 / innerHeight);
        }
      });
    } catch { /* The browser controls the backing size. */ }
  }

  // Loading terrain can take longer than the browser's user activation.
  // Only capture the mouse from a fresh gesture, never from a timer.
  function offerMouseCapture() {
    if (!window.HTMLCanvasElement || !navigator.userActivation) return;
    const proto = HTMLCanvasElement.prototype;
    const request = proto.requestPointerLock;
    if (!request) return;
    let prompt;
    const onKey = event => { if (event.key === "Escape") dismiss(); };
    function dismiss() {
      prompt?.remove();
      prompt = null;
      document.removeEventListener("pointerlockchange", dismiss);
      window.removeEventListener("keydown", onKey);
    }
    proto.requestPointerLock = function (...args) {
      if (navigator.userActivation.isActive || document.pointerLockElement) {
        dismiss();
        return request.apply(this, args);
      }
      if (prompt?.isConnected) return;
      // EB Client replaces the launcher with document.open(), which removes
      // document and window listeners. Attach only for this prompt's lifetime.
      document.addEventListener("pointerlockchange", dismiss);
      window.addEventListener("keydown", onKey);
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Click to control the mouse";
      button.style.cssText = "position:fixed;top:10%;left:50%;transform:translateX(-50%);z-index:2147483647;padding:10px 14px;border:1px solid #ffffff60;border-radius:10px;background:#151822ef;color:#fff;cursor:pointer;font:600 14px system-ui";
      button.addEventListener("click", () => {
        if (!this.isConnected) return dismiss();
        this.focus({ preventScroll: true });
        const denied = () => { button.textContent = "Mouse blocked. Click to retry or press Esc."; };
        try { request.apply(this, args)?.catch(denied); } catch { denied(); }
      });
      document.body.appendChild(button);
      prompt = button;
    };
  }

  // The 1.6.4 modpack always starts a worker. Sandboxed workers have no
  // database access, so give the server an isolated copy of the two drives
  // it uses. Only completed world changes go back to the frame. Its asset
  // repository is temporary and never enters a player's save or backup.
  function connectModpack(config, fail) {
    const NativeWorker = window.Worker;
    const scripts = ["vendor/indexeddb/indexeddb.js", "vendor/games/world-files.js"]
      .map(path => JSON.stringify(new URL(path, config.parentOrigin).href));
    const bootstrap = new Blob(["importScripts(" + scripts.join(",") + ");"], { type: "text/javascript" });
    const url = URL.createObjectURL(bootstrap);
    window.Worker = class extends NativeWorker {
      constructor(script, options) {
        if (options?.type === "module" || !String(script).startsWith("blob:")) {
          super(script, options);
          return;
        }
        super(url, options);
        const { port1, port2 } = new MessageChannel();
        const factory = window.TurboIDB.indexedDB;
        const world = open(factory, modpack + "worlds");
        const assets = open(factory, modpack + "assetRepository");
        const end = this.terminate.bind(this);
        this.terminate = () => {
          port1.close();
          world.then(db => db.close(), fail);
          end();
        };
        this.postMessage({ type: "modpack", script: String(script) }, [port2]);
        port1.onmessage = event => {
          if (event.data?.type !== "write") return fail();
          world.then(db => write(db, event.data.changes)).catch(fail);
        };
        Promise.all([world.then(read), assets.then(read)]).then(([worlds, repository]) => {
          port1.postMessage({ worlds, repository }, [...worlds, ...repository].map(file => file.data));
        }).catch(fail).finally(() => assets.then(db => db.close(), fail));
      }
    };
  }

  function bootModpackWorker() {
    const idb = self.TurboIDB;
    Object.defineProperty(self, "indexedDB", { configurable: true, value: idb.indexedDB });
    const queue = [];
    const defer = event => queue.push(event);
    self.addEventListener("message", event => {
      const port = event.ports[0];
      if (!port || event.data?.type !== "modpack" || !event.data.script?.startsWith("blob:")) return;
      self.addEventListener("message", defer);
      const fail = () => port.postMessage({ type: "temporary" });
      port.onmessage = async ({ data }) => {
        port.onmessage = null;
        try {
          await Promise.all([
            restore(idb.indexedDB, modpack + "worlds", data.worlds),
            restore(idb.indexedDB, modpack + "assetRepository", data.repository)
          ]);
          watch(idb, new Map([[modpack + "worlds", "worlds"]]), changes => {
            port.postMessage({ type: "write", changes }, changes.filter(c => c.op === "put").map(c => c.data));
          }, fail);
          self.removeEventListener("message", defer);
          importScripts(event.data.script);
          for (const item of queue.splice(0)) self.dispatchEvent(new MessageEvent("message", { data: item.data, ports: item.ports }));
        } catch (error) {
          fail();
          console.error("Could not prepare the modpack worker", error);
        }
      };
    }, { once: true });
  }

  if (typeof window === "undefined") {
    bootModpackWorker();
    return;
  }

  function start(config, warn) {
    offerMouseCapture();
    if (config.worldFiles === "reflex") fitMenus();
    // 1.12.2 stores the whole filesystem, including worlds_list.txt,
    // under one key. 1.8.8 has one database per drive.
    const magic = config.worldFiles === "magic";
    const drivePrefix = magic ? modpack : prefix + "1_8_8_";
    const names = config.worldFiles === "modern"
      ? new Map([[prefix + "1_12_2_", "worlds"]])
      : new Map(["worlds", "resourcePacks"].map(drive => [drivePrefix + drive, drive]));
    const { port1: port, port2 } = new MessageChannel();
    let settle;
    const ready = new Promise(resolve => { settle = resolve; });
    let stopped = false;
    const fail = () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      port.close();
      warn();
      settle();
    };
    const timer = setTimeout(fail, 15000);
    if (magic) connectModpack(config, fail);
    const send = changes => {
      if (stopped) return;
      try {
        const transfers = changes.filter(c => c.op === "put").map(c => c.data);
        port.postMessage({ type: "write", changes }, transfers);
      } catch { fail(); }
    };
    port.onmessageerror = fail;
    port.onmessage = async event => {
      const { type, files } = event.data;
      if (type === "temporary") return fail();
      if (type !== "ready" || stopped) return;
      try {
        const idb = window.TurboIDB;
        await Promise.all(Array.from(names, ([name, drive]) =>
          restore(idb.indexedDB, name, files.filter(file => file.drive === drive))));
        if (stopped) return;
        watch(idb, names, send, fail);
        clearTimeout(timer);
        settle();
      } catch { fail(); }
    };
    parent.postMessage({ type: "turbogames:world-files", nonce: config.nonce }, config.parentOrigin, [port2]);
    return { ready, handles: name => !stopped && names.has(name) };
  }

  window.TurboWorldFiles = Object.freeze({ start });
})();
