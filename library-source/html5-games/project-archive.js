/* Restore the archived TurboWarp projects from their 20 MiB hosting parts. */
async function loadProjectArchiveParts(directory, byteLength, onProgress) {
  const partSize = 20 * 1024 * 1024;
  const partCount = Math.ceil(byteLength / partSize);
  const archive = new Uint8Array(byteLength);
  const controller = new AbortController();
  let nextPart = 0;
  let loaded = 0;

  async function downloadParts() {
    while (nextPart < partCount) {
      const index = nextPart++;
      const file = `${directory}/project.part${String(index + 1).padStart(2, "0")}.bin`;
      const response = await fetch(file, { signal: controller.signal });
      if (!response.ok) throw new Error(`Could not load project archive: ${file} (HTTP ${response.status})`);

      let offset = index * partSize;
      const end = Math.min(offset + partSize, byteLength);
      function append(chunk) {
        if (offset + chunk.byteLength > end) throw new Error(`Invalid project archive part size: ${file}`);
        archive.set(chunk, offset);
        offset += chunk.byteLength;
        loaded += chunk.byteLength;
        onProgress(loaded / byteLength);
      }

      if (response.body) {
        const reader = response.body.getReader();
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            append(value);
          }
        } finally {
          reader.releaseLock();
        }
      } else {
        append(new Uint8Array(await response.arrayBuffer()));
      }
      if (offset !== end) throw new Error(`Incomplete project archive part: ${file}`);
    }
  }

  // Stream three parts into fixed offsets, even if they finish out of order.
  try {
    await Promise.all([downloadParts(), downloadParts(), downloadParts()]);
  } catch (error) {
    controller.abort();
    throw error;
  }
  return archive;
}
