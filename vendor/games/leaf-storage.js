// Leaf Blower's pinned GameMaker runner uses GXMFS. It lists timestamps,
// then reads and writes structured file records, including directories.
// The existing TurboGames bridge stores strings isolated by game and profile.
(() => {
  "use strict";
  const key = "__turbo_leaf_files_v1";
  const root = "/_savedata";
  const maxBytes = 8 * 1024 * 1024;
  const directory = 0o040000, file = 0o100000;

  function checkName(name) {
    if (typeof name !== "string" || name.length > 300 || !name.startsWith(root + "/") ||
        name.slice(root.length + 1).split("/").some(part => !/^[a-z0-9_-][a-z0-9_. -]*$/i.test(part))) {
      throw new Error("Invalid Leaf Blower save path");
    }
  }
  function checkMetadata(mode, time) {
    if (!Number.isSafeInteger(time) || !Number.isFinite(new Date(time).getTime()) ||
        !Number.isInteger(mode) || mode < 0 || mode > 0xffff ||
        ![directory, file].includes(mode & 0o170000)) throw new Error("Invalid save metadata");
  }
  function base64(data) {
    let binary = "";
    for (let i = 0; i < data.length; i += 8192) {
      binary += String.fromCharCode(...data.subarray(i, i + 8192));
    }
    return btoa(binary);
  }
  async function pack(bytes) {
    if (bytes.length > maxBytes) throw new Error("Save file is too large");
    // The game writes a full backup alongside its main save. Compress both
    // before posting them to the parent so they fit alongside other games.
    if (bytes.length > 1024 && typeof CompressionStream === "function" && typeof DecompressionStream === "function") {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
      const zipped = new Uint8Array(await new Response(stream).arrayBuffer());
      if (zipped.length < bytes.length) return { gzip: true, size: bytes.length, data: base64(zipped) };
    }
    return { size: bytes.length, data: base64(bytes) };
  }
  async function unpack(entry) {
    if (typeof entry.data !== "string") throw new Error("Invalid save contents");
    const bytes = Uint8Array.from(atob(entry.data), ch => ch.charCodeAt(0));
    if (!entry.gzip) {
      if (bytes.length !== entry.size) throw new Error("Incomplete save");
      return bytes;
    }
    const output = new Uint8Array(entry.size);
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    let offset = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        output.set(value, offset);
        offset += value.length;
      }
    } finally { await reader.cancel().catch(() => {}); }
    if (offset !== entry.size) throw new Error("Incomplete compressed save");
    return output;
  }

  function open(path) {
    if (path !== root) throw new Error("Unknown game storage");
    const entries = new Map();
    let persistent = true;
    function temporary() {
      if (!persistent) return;
      persistent = false;
      window.dispatchEvent(new Event("turbogames:temporary-saves"));
    }
    async function restore() {
      const raw = localStorage.getItem(key);
      if (raw === null) return;
      if (raw.length > maxBytes) throw new Error("Save is too large");
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== "object" || Array.isArray(saved) || Object.keys(saved).length > 128) {
        throw new Error("Invalid save index");
      }
      let total = 0;
      for (const [name, record] of Object.entries(saved)) {
        checkName(name);
        checkMetadata(record.mode, record.time);
        let bytes;
        if ((record.mode & 0o170000) === file) {
          if (!Number.isSafeInteger(record.size) || record.size < 0 || record.size > maxBytes ||
              (total += record.size) > 3 * maxBytes) throw new Error("Invalid save size");
          bytes = await unpack(record);
        }
        entries.set(name, { record, bytes });
      }
    }
    // Keep a corrupt or newer save intact. A temporary run must never replace it.
    let pending = restore().catch(() => { entries.clear(); temporary(); });
    function write(change) {
      // GXMFS can issue multiple syncs in a row. A slower compression operation
      // must not commit over a later write or resurrect a deleted file.
      pending = pending.then(async () => {
        await change();
        if (!persistent) return;
        // Never store a snapshot the next launch would reject.
        const records = Object.create(null);
        let total = 0;
        for (const [name, entry] of entries) {
          total += entry.record.size || 0;
          records[name] = entry.record;
        }
        if (total > 3 * maxBytes || entries.size > 128) throw new Error("Save is too large");
        const saved = JSON.stringify(records);
        if (JSON.stringify({ [key]: saved }).length > maxBytes) throw new Error("Save is too large");
        localStorage.setItem(key, saved);
      }).catch(temporary);
      return pending;
    }
    return {
      path,
      async list() {
        await pending;
        return Object.fromEntries([...entries].map(([name, entry]) => [name, { timestamp: new Date(entry.record.time) }]));
      },
      async get(name) {
        await pending;
        const entry = entries.get(name);
        if (!entry) return undefined;
        const result = { mode: entry.record.mode, timestamp: new Date(entry.record.time) };
        if (entry.bytes) result.contents = entry.bytes.slice();
        return result;
      },
      put(value, name) {
        // Snapshot the runner's mutable buffer before yielding.
        const bytes = value.contents?.slice();
        const mode = value.mode, time = value.timestamp.getTime();
        return write(async () => {
          checkName(name);
          checkMetadata(mode, time);
          const record = { mode, time };
          if ((mode & 0o170000) === file) Object.assign(record, await pack(bytes));
          entries.set(name, { record, bytes });
        });
      },
      delete(name) { return write(() => entries.delete(name)); },
      close() { return pending; }
    };
  }
  window.TurboLeafStorage = { open };
})();
