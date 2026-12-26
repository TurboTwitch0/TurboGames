/* Load the original launcher's file list in order. The arcade cores need a
   named archive, while most console launchers expect a Blob URL.
   Downloads recover through TurboSourceRecovery: bounded retries, byte-range
   resume, kept completed parts, integrity checks and approved alternates. */
const emulatorStateCache = new WeakMap();

function emulatorArchiveMagic(archive, url) {
  // The original archive extension in the part URL identifies the expected
  // container header. URLs without one keep their original behavior.
  const name = String(url || "");
  if (/\.7z(?:\.part\d+)?(?:[?#]|$)/i.test(name)) return "7z";
  if (/\.zip(?:\.part\d+)?(?:[?#]|$)/i.test(name)) return "zip";
  return null;
}

function emulatorStates(urls, completed, archive) {
  const states = urls.map((url, index) => {
    const done = completed && completed[index] && completed[index].size !== undefined ? completed[index] : null;
    const state = TurboSourceRecovery.createState({
      url,
      name: TurboSourceRecovery.fileNameFromUrl(url),
      expectedMagic: index === 0 ? emulatorArchiveMagic(archive, url) : null
    });
    if (done) {
      state.done = true;
      state.blob = done;
      state.chunks = [new Uint8Array(0)];
      state.received = done.size;
      state.total = done.size;
      state.phase = "done";
    }
    return state;
  });
  return states;
}

function emulatorAssemble(states, archive) {
  const blobs = states.map(state => state.blob || new Blob([]));
  if (archive) return new File(blobs, archive.name, { type: archive.type });
  return URL.createObjectURL(new Blob(blobs, { type: "application/octet-stream" }));
}

function emulatorDoneStats(states) {
  let done = 0;
  let received = 0;
  let known = true;
  let total = 0;
  for (const state of states) {
    if (state.done) done++;
    received += state.received || 0;
    if (state.done && state.total == null) {
      // A completed file with unknown length still counts in received bytes,
      // but the total is unknown so no percentage is invented.
      known = false;
    } else if (state.total == null) {
      known = false;
    } else {
      total += state.total;
    }
  }
  return { done, received, total: known ? total : 0 };
}

async function emulatorRun(states, urls, archive, progress, completed, options = {}) {
  const detail = options.manageDetail ? null : document.getElementById("first-time");
  const total = states.length;
  let lastBytes = states.reduce((sum, state) => sum + (state.done ? (state.blob?.size || state.received || 0) : 0), 0);
  const initialDone = states.filter(state => state.done).length;
  progress(initialDone);
  if (detail && !options.manageDetail) detail.textContent = "Downloading " + total + " game files…";
  const forward = event => {
    if (options.onEvent) options.onEvent(event);
    if (detail && !options.manageDetail) {
      if (event.type === "attempt") {
        const state = event.state;
        detail.textContent = "File " + (event.index + 1) + " of " + total + ": " +
          (event.rangeStart ? "resuming " + TurboSourceRecovery.formatBytes(event.rangeStart) + "…" : "downloading " + state.name + "…");
      } else if (event.type === "retry" || event.type === "waiting" || event.type === "alternate") {
        detail.textContent = event.message;
      } else if (event.type === "bytes") {
        const stats = emulatorDoneStats(states);
        detail.textContent = TurboSourceRecovery.formatBytes(stats.received) +
          (stats.total ? " of " + TurboSourceRecovery.formatBytes(stats.total) : "") + " downloaded";
      }
    }
  };
  let failed = null;
  let statesResult;
  let reportedDone = initialDone;
  try {
    statesResult = await TurboSourceRecovery.downloadQueue(states, {
      only: options.only,
      signal: options.signal,
      fetchImpl: options.fetchImpl,
      attempts: options.attempts,
      retryBaseMs: options.retryBaseMs,
      retryMaxMs: options.retryMaxMs,
      maxRetryAfterMs: options.maxRetryAfterMs,
      stallMs: options.stallMs,
      offlineWaitMs: options.offlineWaitMs,
      jitter: options.jitter,
      maxWorkers: options.maxWorkers ?? 3,
      navigator: options.navigator,
      isOnline: options.isOnline,
      onEvent(event) {
        forward(event);
        if (event.type === "file-done") {
          const index = event.index;
          const blob = states[index].blob;
          if (completed && blob) completed[index] = blob;
          reportedDone = Math.min(total, reportedDone + 1);
          progress(reportedDone);
        }
      }
    });
  } catch (error) {
    failed = error;
    statesResult = states;
  }
  for (const [index, state] of statesResult.entries()) {
    if (state.done && completed && !completed[index]) completed[index] = state.blob;
  }
  if (failed) {
    if (failed.code === "cancelled") {
      throw failed;
    }
    if (failed.index !== undefined && !/^Game file /.test(failed.message || "")) {
      failed.message = "Game file " + (failed.index + 1) + " (" + states[failed.index].name + "): " + failed.message;
    }
    if (detail && !options.manageDetail) {
      const kept = states.filter(state => state.done).length;
      detail.textContent = failed.message + (kept ? " " + kept + " of " + total + " files ready." : "") +
        " Use Restart game to try again.";
    }
    throw failed;
  }
  const targetDone = options.only
    ? options.only.every(index => states[index].done)
    : states.every(state => state.done);
  if (!targetDone) {
    throw TurboSourceRecovery.cancelledError();
  }
  return emulatorAssemble(states, archive);
}

// Compatibility entry for callers and tests. Completed files stay in the
// caller's array, and partial bytes survive manual retries through a WeakMap.
async function turboEmulatorParts(urls, progress, archive, completed, options = {}) {
  if (!urls.length) throw new Error("No game files supplied.");
  if (!globalThis.TurboSourceRecovery) throw new Error("Download recovery is unavailable.");
  let states = completed ? emulatorStateCache.get(completed) : null;
  if (!states || states.length !== urls.length) {
    states = emulatorStates(urls, completed, archive);
    if (completed) emulatorStateCache.set(completed, states);
  }
  try {
    const result = await emulatorRun(states, urls, archive, progress || (() => {}), completed, options);
    if (!options.manageDetail) {
      const detail = document.getElementById("first-time");
      if (detail) detail.textContent = "Starting game…";
    }
    return result;
  } catch (error) {
    if (error.code === "cancelled") {
      const detail = document.getElementById("first-time");
      if (detail) detail.textContent = "Download cancelled. Use Retry download to continue.";
      throw error;
    }
    throw error;
  }
}

// The visible panel for split-file emulator launchers. Completed files stay
// in memory; Retry only requests missing parts, and each failed part has its
// own Retry button. Cancel stops the transfers without discarding good parts.
async function downloadEmulatorGame(urls, progress, archive) {
  const label = document.getElementById("loading-progress");
  const detail = document.getElementById("first-time");
  if (!label || !detail || !globalThis.TurboSourceRecovery) return turboEmulatorParts(urls, progress, archive);

  const panel = document.createElement("section");
  panel.className = "emulator-download";
  const meter = document.createElement("progress");
  meter.max = urls.length;
  meter.setAttribute("aria-label", "Game files downloaded");
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Retry download";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "emulator-cancel";
  cancel.textContent = "Cancel download";
  const actions = document.createElement("div");
  actions.className = "emulator-download-actions";
  actions.append(retry, cancel);
  const list = document.createElement("ul");
  list.className = "emulator-download-files";
  list.setAttribute("aria-label", "Game files");
  detail.setAttribute("role", "status");
  detail.setAttribute("aria-live", "polite");
  detail.before(panel);
  panel.append(label, meter, detail, list, actions);

  const states = emulatorStates(urls, null, archive);
  const rows = states.map((state, index) => {
    const item = document.createElement("li");
    item.dataset.fileIndex = String(index);
    const name = document.createElement("span");
    name.className = "emulator-file-name";
    name.textContent = state.name;
    name.title = state.name;
    const status = document.createElement("span");
    status.className = "emulator-file-state";
    status.textContent = "Waiting";
    const fileRetry = document.createElement("button");
    fileRetry.type = "button";
    fileRetry.className = "emulator-file-retry";
    fileRetry.textContent = "Retry";
    fileRetry.setAttribute("aria-label", "Retry " + state.name);
    fileRetry.hidden = true;
    item.append(name, status, fileRetry);
    list.appendChild(item);
    return { item, status, fileRetry };
  });

  const total = urls.length;
  let activeController = null;
  let pendingAction = null;
  let reportedDone = 0;
  const waitForAction = () => new Promise(resolve => { pendingAction = resolve; });
  const act = action => {
    if (!pendingAction) return;
    const resolve = pendingAction;
    pendingAction = null;
    resolve(action);
  };

  function showBytes(event) {
    const stats = emulatorDoneStats(states);
    meter.max = total;
    meter.value = stats.done;
    meter.setAttribute("aria-valuetext", stats.done + " of " + total + " files ready");
    label.textContent = "Loading " + stats.done + " of " + total + " files";
    if (event?.type === "bytes") {
      detail.textContent = TurboSourceRecovery.formatBytes(stats.received) +
        (stats.total ? " of " + TurboSourceRecovery.formatBytes(stats.total) : "") + " downloaded";
    }
  }
  function markFailure(error, cancelled = false) {
    const kept = states.filter(state => state.done).length;
    meter.max = total;
    meter.value = kept;
    label.textContent = cancelled ? "Download cancelled" : "Download interrupted";
    let reason = cancelled ? "Download cancelled." : (error?.message || "A required file couldn’t load.");
    if (!cancelled && error?.index !== undefined && states[error.index] && !/^Game file /.test(reason)) {
      reason = "Game file " + (error.index + 1) + " (" + states[error.index].name + "): " + reason;
    }
    detail.textContent = reason +
      (kept ? " " + kept + " of " + total + " files ready. Retry to download the rest." :
        " Check your connection and select Retry download.") + " Use Restart game if the problem continues.";
    retry.hidden = false;
    retry.textContent = "Retry download";
    cancel.hidden = true;
    rows.forEach((row, index) => {
      const state = states[index];
      if (state.done) {
        row.item.dataset.state = "done";
        row.status.textContent = "Done · " + TurboSourceRecovery.formatBytes(state.blob?.size || state.received || 0);
        row.fileRetry.hidden = true;
      } else {
        row.item.dataset.state = "failed";
        row.status.textContent = state.error?.message || "Waiting";
        row.fileRetry.hidden = false;
      }
    });
    detail.setAttribute("role", "status");
  }
  function markRunning(only) {
    retry.hidden = true;
    cancel.hidden = false;
    cancel.disabled = false;
    rows.forEach((row, index) => {
      const state = states[index];
      if (state.done) {
        row.status.textContent = "Done · " + TurboSourceRecovery.formatBytes(state.blob?.size || state.received || 0);
        row.fileRetry.hidden = true;
      } else if (!only || only.includes(index)) {
        row.item.dataset.state = "active";
        row.status.textContent = "Starting…";
        row.fileRetry.hidden = true;
      } else {
        row.item.dataset.state = "waiting";
        row.status.textContent = "Waiting";
        row.fileRetry.hidden = true;
      }
    });
  }
  const onEvent = event => {
    const row = event.index !== undefined ? rows[event.index] : null;
    if (event.type === "file-start") {
      if (row) row.status.textContent = "Connecting…";
    } else if (event.type === "attempt") {
      if (row) row.status.textContent = event.rangeStart
        ? "Resuming at " + TurboSourceRecovery.formatBytes(event.rangeStart) + "…"
        : "Downloading…";
      if (event.rangeStart) detail.textContent = "Resuming " + event.state.name + " from " + TurboSourceRecovery.formatBytes(event.rangeStart) + "…";
      else detail.textContent = "Downloading " + event.state.name + "…";
    } else if (event.type === "bytes") {
      if (row) row.status.textContent = event.total
        ? "Downloading " + TurboSourceRecovery.formatBytes(event.received) + " of " + TurboSourceRecovery.formatBytes(event.total)
        : "Downloading " + TurboSourceRecovery.formatBytes(event.received);
      showBytes(event);
    } else if (event.type === "retry") {
      if (row) row.status.textContent = "Retrying in " + TurboSourceRecovery.formatSeconds(event.delayMs) +
        " (attempt " + (event.attempt + 1) + " of " + event.attempts + ")";
      detail.textContent = event.message;
      showBytes(event);
    } else if (event.type === "waiting") {
      if (row) row.status.textContent = "Waiting for internet";
      detail.textContent = event.message;
    } else if (event.type === "alternate") {
      if (row) row.status.textContent = "Trying an approved alternate source…";
      detail.textContent = event.message;
    } else if (event.type === "restart") {
      if (row) row.status.textContent = "Restarting this file…";
    } else if (event.type === "file-done") {
      if (row) {
        row.item.dataset.state = "done";
        row.status.textContent = "Done · " + TurboSourceRecovery.formatBytes(event.state.blob?.size || event.state.received || 0);
        row.fileRetry.hidden = true;
      }
      reportedDone = Math.min(total, reportedDone + 1);
      progress(reportedDone);
      showBytes();
    } else if (event.type === "file-failed") {
      if (row) {
        row.item.dataset.state = "failed";
        row.status.textContent = event.error?.message || "Failed";
      }
    }
    void total;
  };

  retry.addEventListener("click", () => act({ type: "all" }));
  cancel.addEventListener("click", () => {
    if (activeController) {
      activeController.abort();
    }
    act({ type: "cancel" });
  });
  rows.forEach((row, index) => {
    row.fileRetry.addEventListener("click", () => act({ type: "file", index }));
  });

  function finish() {
    const game = emulatorAssemble(states, archive);
    // Leave the launcher's two original nodes for its normal cleanup.
    panel.before(label, detail);
    panel.remove();
    return game;
  }
  function markPartial() {
    const kept = states.filter(state => state.done).length;
    meter.max = total;
    meter.value = kept;
    label.textContent = "Loading " + kept + " of " + total + " files";
    detail.textContent = kept + " of " + total + " files ready. Retry the remaining files or select Retry download.";
    retry.hidden = false;
    cancel.hidden = true;
    rows.forEach((row, index) => {
      const state = states[index];
      if (state.done) {
        row.item.dataset.state = "done";
        row.status.textContent = "Done · " + TurboSourceRecovery.formatBytes(state.blob?.size || state.received || 0);
        row.fileRetry.hidden = true;
      } else {
        row.item.dataset.state = "failed";
        row.status.textContent = state.error?.message || "Paused";
        row.fileRetry.hidden = false;
      }
    });
  }

  let action = { type: "all" };
  for (;;) {
    let only = null;
    if (action.type === "file") {
      if (states[action.index].done) { action = await waitForAction(); continue; }
      only = [action.index];
    }
    activeController = new AbortController();
    markRunning(only);
    let failure = null;
    try {
      await TurboSourceRecovery.downloadQueue(states, {
        onEvent,
        signal: activeController.signal,
        only,
        maxWorkers: 3
      });
    } catch (error) {
      failure = error;
    }
    activeController = null;
    if (!failure && states.every(state => state.done)) return finish();
    if (failure?.code === "cancelled") markFailure(failure, true);
    else if (failure) markFailure(failure);
    else markPartial();
    do { action = await waitForAction(); } while (action.type === "cancel");
  }
}
