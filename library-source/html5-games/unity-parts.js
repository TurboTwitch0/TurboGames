/* Assemble existing Unity files using the HTTP cache. CacheStorage is unavailable
   inside an isolated player, even on browsers that support it on the main site. */
async function loadUnityParts(files, progress) {
  const controller = new AbortController();
  const parts = files.map(({ count = 1 }) => new Array(count));
  const queue = files.flatMap(({ path, count, start = 1 }, file) =>
    Array.from({ length: count ?? 1 }, (_, index) => ({
      url: count == null ? path : path.includes("{part}")
        ? path.replace("{part}", index + start) : path + ".part" + (index + start),
      file, index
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

// An early SDK callback is insufficient if the actual Unity build still
// needs several files. Wait for both the loader script and the data.
async function prepareUnityBuild(script, build, status, ready) {
  const loader = new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = () => reject(new Error("Unity loader failed to download."));
  });
  try {
    const [data] = await Promise.all([build, loader]);
    status.hidden = true;
    ready(data);
  } catch (error) {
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
