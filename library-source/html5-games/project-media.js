// These two projects are flat, unencrypted ZIPs with a DEFLATE stream for
// each asset. Use the directory at the end to read just the files in use.
// Other layouts and older browsers still use the packaged JSZip loader.
async function openProjectMedia(directory, byteLength) {
  try { new DecompressionStream("deflate-raw"); }
  catch { return null; }
  const partSize = 20 * 1024 * 1024;
  let blockSize = 2 * 1024 * 1024;
  const blockCache = new Map();
  let loading = true;

  // Thousands of assets can be requested in the same frame.
  function limit(max) {
    const waiting = [];
    let active = 0;
    return async work => {
      if (active < max) active++;
      else await new Promise(resolve => waiting.push(resolve));
      try { return await work(); }
      finally {
        if (waiting.length) waiting.shift()();
        else active--;
      }
    };
  }
  const transfer = limit(4);
  const expand = limit(24);

  function request(start, end, probe = false) {
    const part = Math.floor(start / partSize);
    const offset = part * partSize;
    const file = directory + "/project.part" + String(part + 1).padStart(2, "0") + ".bin";
    const range = "bytes=" + (start - offset) + "-" + (end - offset - 1);
    return transfer(async () => {
      for (let attempt = 0; ; attempt++) {
        let response;
        try {
          response = await fetch(file, blockSize === partSize ? {} : { headers: { Range:range } });
          if (response.status !== 206 && response.status !== 200) {
            throw new Error("Could not read " + file + " (HTTP " + response.status + ")");
          }
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (response.status === 200) {
            if (bytes.length !== Math.min(partSize, byteLength - offset)) throw new Error("Incomplete part: " + file);
            // Static servers can ignore Range. Share the whole response and
            // fetch only the parts that contain requested project files.
            if (probe) {
              blockSize = partSize;
              blockCache.set(offset, Promise.resolve(bytes));
            }
            return bytes.subarray(start - offset, end - offset);
          }
          if (bytes.length !== end - start) throw new Error("Incomplete range: " + file);
          return bytes;
        } catch (error) {
          if (attempt || (response && !response.ok && response.status < 500)) throw error;
        }
      }
    });
  }

  // Coalesce startup sprites into shared blocks. Once the menu is ready,
  // fetch each song by its exact range and let the player release its data.
  async function read(start, end) {
    const pieces = [];
    for (let pos = start; pos < end;) {
      const unit = loading ? blockSize : partSize;
      const base = Math.floor(pos / unit) * unit;
      const limit = Math.min(base + unit, byteLength);
      const next = Math.min(limit, end);
      if (loading) {
        if (!blockCache.has(base)) blockCache.set(base, request(base, limit));
        const from = pos - base, to = next - base;
        pieces.push(blockCache.get(base).then(bytes => bytes.subarray(from, to)));
      } else pieces.push(request(pos, next));
      pos = next;
    }
    if (pieces.length === 1) return pieces[0];
    const combined = new Uint8Array(end - start);
    let offset = 0;
    for (const piece of await Promise.all(pieces)) {
      combined.set(piece, offset);
      offset += piece.length;
    }
    return combined;
  }

  const length = Math.min(512 * 1024, byteLength % partSize || partSize);
  const tail = await request(byteLength - length, byteLength, true);
  const index = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  const eocd = length - 22;
  if (eocd < 0 || index.getUint32(eocd, true) !== 0x06054b50) return null;
  const entries = index.getUint16(eocd + 10, true);
  const directoryOffset = index.getUint32(eocd + 16, true);
  let at = directoryOffset - (byteLength - length);
  const files = new Map();
  const decoder = new TextDecoder();
  for (let i = 0; i < entries; i++) {
    if (at < 0 || at + 46 > eocd || index.getUint32(at, true) !== 0x02014b50
        || index.getUint16(at + 8, true) !== 0 || index.getUint16(at + 10, true) !== 8
        || index.getUint32(at + 30, true) !== 0) return null;
    const nameLength = index.getUint16(at + 28, true);
    const name = decoder.decode(tail.subarray(at + 46, at + 46 + nameLength));
    const start = index.getUint32(at + 42, true);
    const header = 30 + nameLength;
    const end = start + header + index.getUint32(at + 20, true);
    if (end > directoryOffset || files.has(name)) return null;
    files.set(name, {start, header, end, length:index.getUint32(at + 24, true)});
    at += 46 + nameLength;
  }
  if (at !== eocd || !files.has("project.json")) return null;

  async function inflate(name) {
    const item = files.get(name);
    if (!item) throw new Error("Missing project asset: " + name);
    const {start, end, header} = item;
    const bytes = await read(start, end);
    const view = new DataView(bytes.buffer, bytes.byteOffset, header);
    if (view.getUint32(0, true) !== 0x04034b50 || view.getUint16(28, true) !== 0
        || decoder.decode(bytes.subarray(30, header)) !== name) throw new Error("Invalid asset header: " + name);
    return expand(async () => {
      const stream = new Blob([bytes.subarray(header)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      const data = await new Response(stream).arrayBuffer();
      if (data.byteLength !== item.length) throw new Error("Incomplete project asset: " + name);
      return new Uint8Array(data);
    });
  }
  return {read:inflate, clear() { loading = false; blockCache.clear(); }};
}

async function playProjectArchive(scaffolding, directory, length, sources, progress) {
  const storage = scaffolding.storage;
  const media = await openProjectMedia(directory, length);
  let read;
  if (media) {
    read = media.read;
    storage.onprogress = (total, loaded) => progress(.15 + .83 * loaded / total);
  } else {
    const data = await loadProjectArchiveParts(directory, length, value => progress(.1 + .65 * value));
    const archive = await Scaffolding.JSZip.loadAsync(data);
    read = path => archive.file(path).async("uint8array");
    storage.onprogress = (total, loaded) => progress(.75 + .23 * loaded / total);
  }
  const data = await read("project.json");
  document.getElementById("archive-stage").textContent = "Preparing game…";
  storage.addHelper({
    async load(type, id, format) {
      const bytes = await read(id + "." + format);
      return storage.createAsset(type, format, bytes, id);
    }
  });
  const restore = deferScratchAudio(scaffolding, data, sources);
  try { await scaffolding.loadProject(data.buffer); }
  finally {
    restore();
    media?.clear();
  }
}
