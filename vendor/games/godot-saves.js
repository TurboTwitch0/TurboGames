/* Keep selected Godot, Unity and GameMaker files in the player's per-game save.
   A browser with native database access already persists its own files. */
(() => {
  "use strict";
  const idb = window.TurboIDB;
  if (!idb || !(indexedDB instanceof idb.IDBFactory)) return;
  // Unity stores PlayerPrefs under a directory derived from about:srcdoc.
  // Each game still has its own isolated database and save.
  const unityFiles = (...slots) => ["42fb6da8932a376855d42a0296b2b158", ["PlayerPrefs", ...slots], "/idbfs"];
  const profiles = new Map([
    ["tower-wizard", ["Tower Wizard", ["game.res", "device_settings.res"]]],
    ["crazy-cattle", ["CrazyCattle3D", ["crazysavefile.tres"]]],
    ["crazy-chicken", ["CrazyChicken3D Remaster", ["savefile.tres"]]],
    ["small-mazes", ["", [
      "options.save", "options2.save", "Saves/gameflags.save",
      "Saves/savegame1.save", "Saves/savegame2.save", "Saves/savegame3.save"
    ]]],
    ["liquid-soccer", ["", ["slssettings.cfg", "slsstats.stat", "slsteams.cfg"]]],
    ["let-it-consume", ["Let It Consume", ["savegame.json"]]],
    ["gamemaker-soft-wet", ["kirby ~ soft & wet", [
      "config.ini", "controls.ini", "general.ini", "data1.ini", "data1.ini_bak", "mysterytreats.ini"
    ], "/_savedata"]],
    ["gamemaker-number-factory", ["", [
      "score.save", "bindings.save", "localization.save", "fullscreen.save", "audio.save"
    ], "/_savedata"]],
    ["unity-block-blast", unityFiles()],
    ["unity-jetski", unityFiles()],
    ["unity-lummm", unityFiles("Saves/save_slot_0.lummm", "Saves/save_slot_1.lummm", "Saves/save_slot_2.lummm")]
  ]);
  const profile = profiles.get(document.currentScript.dataset.userfs);
  if (!profile) return;
  const [title, files, database = "/userfs"] = profile;
  const unity = database === "/idbfs";
  const base = database === "/userfs" && title ? database + "/godot/app_userdata" : database;
  const folder = title ? base + "/" + title : base;
  // IDBFS needs each parent directory before it can populate a file. Only
  // make paths from the explicit list above, never from imported save keys.
  const directories = new Set();
  for (const file of files) {
    const path = (folder + "/" + file).split("/");
    for (let i = 3; i < path.length; i++) directories.add(path.slice(0,i).join("/"));
  }
  const key = "__turbo_userfs_v1";
  const limit = 256 * 1024;
  let active = true;
  function temporary() {
    if (!active) return;
    active = false;
    window.dispatchEvent(new Event("turbogames:temporary-saves"));
  }

  function encode(bytes) {
    if (!(bytes instanceof Uint8Array || bytes instanceof Int8Array) || bytes.length > limit) {
      throw new Error("Unsupported save file");
    }
    bytes = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return btoa(binary);
  }
  function readSave() {
    const text = localStorage.getItem(key);
    if (text === null) return [];
    const data = JSON.parse(text);
    const saved = [];
    for (const name of files) {
      if (!Object.hasOwn(data, name)) continue;
      const { time, bytes, signed } = data[name];
      if (!Number.isSafeInteger(time) || !Number.isFinite(new Date(time).getTime())
          || typeof bytes !== "string" || bytes.length > 2 * limit) throw new Error("Invalid save");
      const ArrayType = signed ? Int8Array : Uint8Array;
      const contents = ArrayType.from(atob(bytes), ch => ch.charCodeAt(0));
      if (contents.length > limit) throw new Error("Oversized save");
      saved.push([name, { mode: 33206, timestamp: new Date(time), contents }]);
    }
    if (!saved.length) throw new Error("Unrecognized save");
    return saved;
  }

  let saved;
  try { saved = readSave(); }
  catch { temporary(); return; } // Preserve an unreadable snapshot for recovery.

  // Let IDBFS create its own database, schema and indexes. Add the directories
  // and files in its first upgrade transaction, before the initial filesystem sync.
  const db = idb.IDBDatabase.prototype;
  const create = db.createObjectStore;
  db.createObjectStore = function (name) {
    const store = create.apply(this, arguments);
    if (this.name !== database || name !== "FILE_DATA" || !saved.length) return store;
    try {
      store.transaction.addEventListener("abort", temporary);
      for (const dir of directories) {
        store.put({ mode: unity ? 16877 : 16893, timestamp: new Date() }, dir);
      }
      for (const [file, value] of saved) store.put(value, folder + "/" + file);
      saved = [];
    } catch { temporary(); }
    return store;
  };

  // Read only committed files. Never copy logs, shader caches or unrelated
  // databases. Missing files after a deliberate reset must stay deleted.
  const transaction = db.transaction;
  function snapshot(database) {
    if (!active) return;
    try {
      const read = transaction.call(database, "FILE_DATA", "readonly");
      const store = read.objectStore("FILE_DATA");
      const requests = files.map(name => store.get(folder + "/" + name));
      read.addEventListener("abort", temporary);
      read.addEventListener("complete", () => {
        if (!active) return;
        try {
          const data = {};
          requests.forEach(({ result }, i) => {
            if (!result) return;
            data[files[i]] = {
              time: result.timestamp.getTime(),
              bytes: encode(result.contents),
              signed: result.contents instanceof Int8Array
            };
          });
          const text = Object.keys(data).length ? JSON.stringify(data) : null;
          if (text === localStorage.getItem(key)) return;
          if (text === null) localStorage.removeItem(key);
          else localStorage.setItem(key, text);
        } catch { temporary(); }
      });
    } catch { temporary(); }
  }
  db.transaction = function (stores, mode) {
    const tx = transaction.apply(this, arguments);
    if (active && this.name === database && mode === "readwrite" && tx.objectStoreNames.contains("FILE_DATA")) {
      tx.addEventListener("complete", () => snapshot(this));
    }
    return tx;
  };
  window.__TURBOGAMES_USERFS__ = database;
})();
