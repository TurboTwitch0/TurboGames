// Only the parent touches the site's IndexedDB. A game receives its own
// file records, never a database name, profile key or database handle.
const drives = new Set(["worlds", "resourcePacks"]);
const MAX_BYTES = 256 * 1024 * 1024;
const MAX_FILES = 100000;
const FILES = "files";
const STATE = "state";
const draining = new Map();

function openStore(factory, name) {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(FILES, { keyPath: ["drive", "path"] });
      request.result.createObjectStore(STATE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function snapshot(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([FILES, STATE]);
    const files = tx.objectStore(FILES).getAll();
    const revision = tx.objectStore(STATE).get("revision");
    tx.oncomplete = () => resolve({ files: files.result, revision: revision.result ?? 0 });
    tx.onabort = () => reject(tx.error);
  });
}

function checkFile(change) {
  if (!change || !drives.has(change.drive)) throw new Error("Unknown game folder");
  if (change.op === "clear") return;
  const { path, data, op } = change;
  if (typeof path !== "string" || !path || path.length > 2048 || path.includes("\0")) {
    throw new Error("Invalid game filename");
  }
  if (op === "delete" || (op === "put" && data instanceof ArrayBuffer)) return;
  throw new Error("Invalid game file");
}

// Commit only records changed by completed game transactions. Include a
// revision check in the same transaction to protect a second open tab.
function commit(db, changes, session) {
  if (!Array.isArray(changes) || !changes.length || changes.length > MAX_FILES) throw new Error("Invalid write");
  for (const change of changes) checkFile(change);
  const tx = db.transaction([FILES, STATE], "readwrite");
  const files = tx.objectStore(FILES);
  const state = tx.objectStore(STATE);
  const read = state.get("revision");
  return new Promise((resolve, reject) => {
    let error;
    read.onsuccess = () => {
      try {
        if ((read.result ?? 0) !== session.revision) throw new Error("Another tab changed this world");
        for (const { op, path, drive, data } of changes) {
          const key = drive + "/" + path;
          if (op === "clear") {
            for (const name of session.sizes.keys()) {
              if (!name.startsWith(drive + "/")) continue;
              session.bytes -= session.sizes.get(name);
              session.sizes.delete(name);
              files.delete([drive, name.slice(drive.length + 1)]);
            }
          } else {
            session.bytes -= session.sizes.get(key) || 0;
            if (op === "delete") {
              files.delete([drive, path]);
              session.sizes.delete(key);
            } else {
              session.bytes += data.byteLength;
              session.sizes.set(key, data.byteLength);
              if (session.bytes > MAX_BYTES || session.sizes.size > MAX_FILES) throw new Error("World storage is full");
              files.put({ drive, path, data });
            }
          }
        }
        state.put(++session.revision, "revision");
      } catch (cause) {
        error = cause;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(error || tx.error);
  });
}

export async function connectWorldStore(scope, port, signal, factory = indexedDB) {
  // A quick restart must also see writes received just before the old
  // iframe closed. A new tab still has to pass the revision check.
  await draining.get(scope);
  if (signal.aborted) { port.close(); return; }
  let db;
  try {
    db = await openStore(factory, "turbogames-worlds:" + scope);
  } catch {
    if (!signal.aborted) port.postMessage({ type: "temporary" });
    port.close();
    return;
  }
  const session = { sizes: new Map(), bytes: 0, revision: 0 };
  let closed = false;
  let failed = false;
  let pending = Promise.resolve();
  const close = () => {
    if (closed) return;
    closed = true;
    port.onmessage = null;
    port.close();
    signal.removeEventListener("abort", close);
    const done = pending.finally(() => {
      db.close();
      if (draining.get(scope) === done) draining.delete(scope);
    });
    draining.set(scope, done);
  };
  const fail = () => {
    failed = true;
    if (closed) return;
    port.postMessage({ type: "temporary" });
    close();
  };
  if (signal.aborted) return close();
  signal.addEventListener("abort", close, { once: true });
  db.onversionchange = fail;
  try {
    const { files, revision } = await snapshot(db);
    if (closed) return;
    session.revision = revision;
    for (const file of files) {
      checkFile({ ...file, op: "put" });
      session.bytes += file.data.byteLength;
      session.sizes.set(file.drive + "/" + file.path, file.data.byteLength);
    }
    port.onmessage = event => {
      if (event.data?.type !== "write") return fail();
      const changes = event.data.changes;
      pending = pending.then(async () => {
        if (failed) return;
        await commit(db, changes, session);
        if (!closed) port.postMessage({ type: "committed", revision: session.revision });
      }).catch(fail);
    };
    port.postMessage({ type: "ready", files }, files.map(file => file.data));
  } catch {
    fail();
  }
}
