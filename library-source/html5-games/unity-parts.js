/* Assemble existing Unity files using the HTTP cache. CacheStorage is unavailable
   inside an isolated player, even on browsers that support it on the main site. */
async function loadUnityParts(files, progress) {
  const controller = new AbortController();
  const parts = files.map(({ count = 1 }) => new Array(count));
  const queue = files.flatMap(({ path, count, start = 1 }, file) =>
    Array.from({ length: count ?? 1 }, (_, index) => ({
      url: count == null ? path : path + ".part" + (index + start), file, index
    })));
  let next = 0;
  let completed = 0;
  let bytes = 0;

  async function download() {
    while (next < queue.length && !controller.signal.aborted) {
      const { url, file, index } = queue[next++];
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok || /^text\/html\b/i.test(response.headers.get("Content-Type") || "")) {
        throw new Error("Could not download a Unity game file (HTTP " + response.status + ").");
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error("A Unity game file was empty.");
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
  return parts.map((chunks, index) => URL.createObjectURL(new Blob(chunks, {
    type: files[index].type || (files[index].path.endsWith(".wasm") ? "application/wasm" : "application/octet-stream")
  })));
}

async function downloadUnityBuild(files, status) {
  try {
    const urls = await loadUnityParts(files, (complete, total, bytes) => {
      status.textContent = "Loading " + complete + " of " + total + " files · " + (bytes / 1048576).toFixed(1) + " MB";
    });
    status.textContent = "Starting game…";
    return urls;
  } catch (error) {
    status.textContent = "A game file couldn’t load. Use Restart game to try again.";
    throw error;
  }
}
