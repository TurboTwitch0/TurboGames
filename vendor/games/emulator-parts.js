/* Load the original launcher's file list in order. The arcade cores need a
   named archive, while most console launchers expect a Blob URL. */
async function turboEmulatorParts(urls, progress, archive, completed) {
  "use strict";
  const abort = new AbortController();
  const chunks = completed || new Array(urls.length);
  const detail = document.getElementById("first-time");
  const constrained = navigator.connection?.saveData || /^2g|^slow-2g/.test(navigator.connection?.effectiveType || "");
  const workers = constrained ? 1 : 3;
  let next = 0, complete = chunks.filter(Boolean).length;
  let bytes = chunks.reduce((total, part) => total + part.size, 0);
  const signal = abort.signal;
  async function download(index) {
    for (let attempt = 0; ; attempt++) {
      let temporary = false;
      try {
        const response = await fetch(urls[index], { signal });
        if (!response.ok || /^text\/html\b/i.test(response.headers.get("Content-Type") || "")) {
          temporary = [408, 502, 503, 504].includes(response.status);
          response.body?.cancel().catch(() => {});
          throw new Error("Game file " + (index + 1) + " could not load (HTTP " + response.status + ").");
        }
        const blob = await response.blob();
        if (!blob.size) throw new Error("Game file " + (index + 1) + " was empty.");
        return blob;
      } catch (error) {
        // A dropped connection can reject while reading the response body.
        // Never repeat a cancelled request or a permanent missing-file error.
        if (attempt || signal.aborted || !(temporary || error?.name === "TypeError")) throw error;
        await new Promise(resolve => setTimeout(resolve, 500));
        if (signal.aborted) throw error;
      }
    }
  }
  async function request() {
    while (next < urls.length && !signal.aborted) {
      const index = next++;
      if (chunks[index]) continue;
      const blob = await download(index);
      if (signal.aborted) return;
      chunks[index] = blob;
      bytes += blob.size;
      progress(++complete);
      if (detail) detail.textContent = (bytes / 1048576).toFixed(1) + " MB downloaded";
    }
  }
  try {
    if (!urls.length) throw new Error("No game files supplied.");
    progress(complete);
    if (detail) detail.textContent = "Downloading " + urls.length + " game files…";
    await Promise.all(Array.from({ length: Math.min(workers, urls.length) }, request));
    if (archive) return new File(chunks, archive.name, { type: archive.type });
    return URL.createObjectURL(new Blob(chunks, { type:"application/octet-stream" }));
  } catch (error) {
    abort.abort();
    if (detail) detail.textContent = "A required file couldn’t load. Use Restart game to try again.";
    throw error;
  }
}

// Completed files live only in this launch. Retry fills the gaps without
// re-downloading the rest. Closing or restarting releases the whole queue.
async function downloadEmulatorGame(urls, progress, archive) {
  "use strict";
  const label = document.getElementById("loading-progress");
  const detail = document.getElementById("first-time");
  if (!label || !detail) return turboEmulatorParts(urls, progress, archive);

  const panel = document.createElement("section");
  panel.className = "emulator-download";
  const meter = document.createElement("progress");
  meter.max = urls.length;
  meter.setAttribute("aria-label", "Game files downloaded");
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Retry download";
  detail.setAttribute("role","status");
  detail.before(panel);
  panel.append(label,meter,detail,retry);
  const update = count => {
    progress(count);
    meter.value = count;
    label.textContent = "Loading " + count + " of " + urls.length + " files";
  };
  const chunks = new Array(urls.length);
  for (;;) {
    retry.hidden = true;
    meter.hidden = false;
    try {
      const game = await turboEmulatorParts(urls, update, archive, chunks);
      // Leave the launcher's two original nodes for its normal cleanup.
      panel.before(label,detail);
      panel.remove();
      return game;
    } catch {
      meter.hidden = true;
      label.textContent = "Download interrupted";
      const kept = chunks.filter(Boolean).length;
      detail.textContent = kept
        ? kept + " of " + urls.length + " files ready. Retry to download the rest."
        : "A game file couldn’t load. Check your connection and try again.";
      retry.hidden = false;
      await new Promise(resolve => retry.addEventListener("click",resolve,{once:true}));
    }
  }
}
