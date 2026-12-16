// Clickteam's browser runtime reads a small .cch and .ccN index first,
// followed by images and sounds for the current frame. Keep compressed
// parts in Blobs and expand only the files it requests.
function clickteamQueue(max) {
  const pending = [];
  let active = 0;
  return async task => {
    if (active < max) active++;
    else await new Promise(resolve => pending.push(resolve));
    try { return await task(); }
    finally {
      if (pending.length) pending.shift()();
      else active--;
    }
  };
}

function clickteamFiles(base, onProgress, parallel = 4) {
  const cache = new Map();
  const transfer = clickteamQueue(parallel);
  const source = new URL(base);
  const repo = source.hostname === "cdn.jsdelivr.net" &&
    source.pathname.match(/^\/gh\/([\w.-]+)\/([\w.-]+)(?:@(main|latest|[a-f\d]{40}))?(\/[^?#]*\/)$/);
  let bytes = 0;

  async function get(file) {
    const url = new URL(file, base);
    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      // Bound a stalled request without forcing slow connections to
      // transfer the entire 20 MB chunk within the first-byte timeout.
      const controller = new AbortController();
      let timer;
      const request = async src => {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(), 25000);
        const result = await fetch(src, {signal:controller.signal});
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(), 180000);
        return result;
      };
      try {
        response = await request(url);
        // jsDelivr recommends the same public GitHub file when a package
        // exceeds its 50 MB limit. Keep any pinned revision in the URL.
        if (response.status === 403 && repo && /^Package size exceeded /.test(await response.text())) {
          const ref = !repo[3] || repo[3] === "latest" ? "main" : repo[3];
          response = await request("https://raw.githubusercontent.com/" + repo[1] + "/" + repo[2] + "/" + ref + repo[4] + file);
        }
        if (response.ok && response.status === 200 && !/^text\//i.test(response.headers.get("Content-Type") || "")) {
          const blob = await response.blob();
          if (blob.size) {
            bytes += blob.size;
            onProgress?.(bytes);
            return blob;
          }
        }
        if (![408, 502, 503, 504].includes(response.status)) break;
      } catch (e) {
        if (attempt) throw e;
      } finally {
        clearTimeout(timer);
      }
      await new Promise(resolve => setTimeout(resolve, 450));
    }
    throw new Error("Could not read " + file + " (HTTP " + response.status + ")");
  }
  return file => {
    if (!cache.has(file)) cache.set(file, transfer(() => get(file)));
    return cache.get(file);
  };
}

// Non-archived exports ship a short .cch file with a count followed
// by a 32-bit length per block. The runtime always needs every block,
// but normally fetches them one at a time (33 for The Falling Star).
async function indexClickteamResources(entry, download, preload) {
  const data = new DataView(await (await download("resources/" + entry)).arrayBuffer());
  const count = data.getUint16(0, true);
  if (!count || count > 256 || data.byteLength !== 2 + count * 4) {
    throw new Error("Invalid Clickteam file list");
  }
  const assets = new Map([[entry, true]]);
  for (let i=1; i<=count; i++) assets.set(entry.slice(0,-1) + i, true);
  function read(name) {
    // The single MPEG frame in these sounds cannot be decoded by Chromium.
    // The publisher also supplies the same effects in Vorbis.
    if (entry === "drweedgaster.cch" && ["0012.mp3","0187.mp3"].includes(name) &&
        document.createElement("audio").canPlayType('audio/ogg; codecs="vorbis"')) {
      name = name.replace(/\.mp3$/, ".ogg");
    }
    const file = download("resources/" + name);
    if (preload) warmClickteamScene(entry, name, download);
    return file;
  }
  // Only the sound and image files use URLs outside the index. Keep
  // unrelated requests, including absolute links, on the native path.
  const accepts = name => assets.has(name) || /^[\w.-]+\.(?:png|mp3|ogg|wav)$/i.test(name);
  return {assets, read, accepts};
}

// The legacy renderer waits for a few images/sounds at a time. Fetch a
// short distance ahead only in continuous runs observed on the first
// screen. Skip sparse sound IDs and all assets for the later levels.
function warmClickteamScene(entry, name, download) {
  const sheets = { "john.cch":251, "drweedgaster.cch":333 };
  if (!Object.hasOwn(sheets, entry)) return;
  const image = /^M(\d{4})\.png$/.exec(name);
  const sound = entry === "john.cch" && /^(\d{4})\.mp3$/.exec(name);
  if (!image && !sound) return;
  const start = Number((image || sound)[1]);
  const last = Math.min(start + 12, image ? sheets[entry] : 363);
  for (let i=start+1; i<=last; i++) {
    if (sound && [29,30,55,58,65,246].includes(i)) continue;
    const id = String(i).padStart(4,"0");
    const file = image ? "M" + id + ".png" : id + ".mp3";
    download("resources/" + file).catch(() => {});
  }
}

// All of these exports use classic ZIP, equally sized chunks except the
// last, and a central directory that fits in the final chunk.
async function indexClickteam(count, part) {
  const last = await part(count);
  const end = new DataView(await last.slice(-22).arrayBuffer());
  if (end.byteLength !== 22 || end.getUint32(0, true) !== 0x06054b50 || end.getUint16(20, true)) {
    throw new Error("Invalid ZIP footer");
  }
  const entries = end.getUint16(10, true);
  const length = end.getUint32(12, true);
  const offset = end.getUint32(16, true);
  const total = offset + length + 22;
  const chunk = (total - last.size) / (count - 1);
  if (!Number.isSafeInteger(chunk) || chunk <= 0 || length + 22 > last.size || entries === 0xffff) {
    throw new Error("Unexpected ZIP parts");
  }
  const buffer = await last.slice(-length - 22, -22).arrayBuffer();
  const directory = new DataView(buffer);
  const decode = new TextDecoder();
  const assets = new Map();
  let at = 0;
  for (let i = 0; i < entries; i++) {
    if (at + 46 > length || directory.getUint32(at,true) !== 0x02014b50 ||
        directory.getUint16(at + 8,true) & 1) throw new Error("Invalid ZIP directory");
    const n = directory.getUint16(at + 28,true);
    const path = decode.decode(new Uint8Array(buffer,at + 46,n));
    const method = directory.getUint16(at + 10,true);
    const compressed = directory.getUint32(at + 20,true);
    const size = directory.getUint32(at + 24,true);
    const start = directory.getUint32(at + 42,true);
    at += 46 + n + directory.getUint16(at + 30,true) + directory.getUint16(at + 32,true);
    if (path === "resources/") continue;
    const name = path.replace(/^resources\//, "");
    if (!name || name.includes("/") || assets.has(name) || ![0,8].includes(method) || start + compressed > offset) {
      throw new Error("Unexpected asset in archive");
    }
    assets.set(name,{ path, start, method, compressed, size });
  }
  if (at !== length) throw new Error("Incomplete directory");

  async function slice(start, size) {
    if (start + size > offset) throw new Error("Invalid asset size");
    const pieces = [];
    while (size > 0) {
      const i = Math.min(count - 1, Math.floor(start / chunk));
      const pos = start - i * chunk;
      const n = Math.min(size, (i + 1 === count ? last.size : chunk) - pos);
      if (n <= 0) throw new Error("Invalid chunk size");
      pieces.push(part(i + 1).then(blob => {
        if (blob.size !== (i + 1 === count ? last.size : chunk)) throw new Error("Truncated game part");
        return blob.slice(pos, pos + n);
      }));
      start += n;
      size -= n;
    }
    return new Blob(await Promise.all(pieces));
  }

  const expand = clickteamQueue(12);
  async function read(name) {
    const {path, start, method, compressed, size} = assets.get(name);
    const local = new DataView(await (await slice(start, 30)).arrayBuffer());
    if (local.getUint32(0,true) !== 0x04034b50 || local.getUint16(8,true) !== method) {
      throw new Error("Invalid ZIP entry");
    }
    const n = local.getUint16(26,true);
    const extra = local.getUint16(28,true);
    const file = await slice(start + 30, n + extra + compressed);
    if (await file.slice(0,n).text() !== path) throw new Error("Invalid asset path");
    const payload = file.slice(n + extra);
    return expand(async () => {
      const data = method === 0 ? payload :
        await new Response(payload.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
      if (data.size !== size) throw new Error("Incomplete file " + name);
      const types = {png:"image/png", mp3:"audio/mpeg", ogg:"audio/ogg", wav:"audio/wav"};
      return data.slice(0,size,types[name.split(".").pop()] || "application/octet-stream");
    });
  }
  return {assets, read};
}

async function attachClickteamFiles({ assets, read, accepts = name => assets.has(name) }, fail) {
  const urls = new Map();
  const ready = new Map();
  const get = name => {
    if (!urls.has(name)) {
      urls.set(name, read(name).then(blob => {
        const url = URL.createObjectURL(blob);
        ready.set(name,url);
        return url;
      }));
    }
    return urls.get(name);
  };
  function nameOf(value) {
    if (typeof value !== "string" || !value.startsWith("resources/")) return;
    const name = value.slice(10);
    return accepts(name) ? name : undefined;
  }
  await Promise.all(Array.from(assets.keys()).filter(name => /\.cc(?:h|\d+)$/i.test(name)).map(get));

  // Index requests have to keep the runtime's MIME override. They already
  // have URLs by now. Asynchronous sound requests can wait for decoding.
  const NativeRequest = window.XMLHttpRequest;
  const pending = new WeakMap();
  window.XMLHttpRequest = class extends NativeRequest {
    open(method, url, ...args) {
      pending.delete(this);
      const name = method === "GET" && nameOf(url);
      if (name && ready.has(name)) url = ready.get(name);
      else if (name && args[0] !== false) pending.set(this, get(name));
      return super.open(method,url,...args);
    }
    send(body) {
      const file = pending.get(this);
      if (!file) return super.send(body);
      file.then(url => {
        if (pending.get(this) !== file) return;
        pending.delete(this);
        const type = this.responseType;
        super.open("GET", url, true);
        this.responseType = type;
        super.send(body);
      }).catch(fail);
    }
    abort() {
      pending.delete(this);
      super.abort();
    }
  };

  for (const type of [HTMLImageElement, HTMLMediaElement]) {
    const descriptor = Object.getOwnPropertyDescriptor(type.prototype, "src");
    const waiting = new WeakMap();
    Object.defineProperty(type.prototype, "src", {
      ...descriptor,
      set(value) {
        waiting.delete(this);
        const name = nameOf(value);
        if (!name) return descriptor.set.call(this,value);
        if (ready.has(name)) return descriptor.set.call(this,ready.get(name));
        waiting.set(this, name);
        get(name).then(url => {
          if (waiting.get(this) === name) {
            waiting.delete(this);
            descriptor.set.call(this,url);
          }
        }).catch(fail);
      }
    });
  }
}

async function launchClickteam({parts, entry, opening, runtime = "Runtime.js"}) {
  const style = document.createElement("style");
  style.textContent = `
    html, body { margin:0; height:100%; overflow:hidden; background:#080a0e; }
    #MMFCanvas { display:block; touch-action:none; }
    #progress-container { position:fixed; top:50%; left:50%; transform:translate(-50%,-50%);
      z-index:10; min-width:min(250px,70%); padding:16px; border-radius:12px;
      color:#fff; background:#181f2e; font:16px system-ui,sans-serif; text-align:center; }
    #progress-container button { font:inherit; font-weight:700; background:#c4ff35;
      color:#151a20; border:0; border-radius:8px; padding:10px 16px; cursor:pointer; }
  `;
  document.head.append(style);
  // The runtime swallows the default touch event, including its focus
  // behavior. A tap after a toolbar action should resume the game.
  document.getElementById("MMFCanvas").addEventListener("pointerdown", () => {
    if (!document.hasFocus()) window.focus();
  });
  const panel = document.getElementById("progress-container");
  let failed = false;
  function fail(error) {
    if (failed) return;
    failed = true;
    console.error("TurboGames could not open a game file", error);
    panel.hidden = false;
    panel.style.display = "block";
    panel.setAttribute("role","alert");
    panel.textContent = "A game file could not load. ";
    const button = document.createElement("button");
    button.textContent = "Retry";
    button.addEventListener("click", () => location.reload());
    panel.append(button);
  }
  function script(src) {
    return new Promise((resolve,reject) => {
      const node = document.createElement("script");
      node.src = src;
      node.onload = resolve;
      node.onerror = () => reject(new Error("Could not load " + src));
      document.head.append(node);
    });
  }
  const count = Number(parts);
  const download = clickteamFiles(document.baseURI, bytes => {
    if (!panel.hidden && !failed) {
      panel.textContent = "Opening game… " + Math.ceil(bytes / 1048576) + " MB";
    }
  }, parts ? 4 : 8);
  const part = number => download("resources.zip.part" + number);
  async function prepare() {
    if (!parts) {
      const resources = await indexClickteamResources(entry, download, !navigator.connection?.saveData);
      return attachClickteamFiles(resources, fail);
    }
    // A failed directory part must not trigger a full download.
    await part(count);
    let archive;
    try {
      new DecompressionStream("deflate-raw");
      archive = await indexClickteam(count, part);
      if (!archive.assets.has(entry)) throw new Error("Unknown game index");
      // The old runtime queues just a few images at a time. Overlap
      // downloads for the opening scene, respecting reduced data settings.
      if (opening && !navigator.connection?.saveData) {
        for (const n of opening.split(",").map(Number)) {
          if (Number.isInteger(n) && n > 0 && n < count) {
            part(n).catch(() => {}); // Surface the error only if the game requests it.
          }
        }
      }
    } catch (e) {
      // Same packages on older browsers or a changed ZIP layout.
      console.info("Using the full ZIP reader", e.message);
      await script("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js");
      const all = await Promise.all(Array.from({length:count}, (_,i) => part(i+1)));
      const zip = await JSZip.loadAsync(new Blob(all));
      const assets = new Map();
      zip.forEach((path,file) => {
        if (!file.dir) assets.set(path.replace(/^resources\//, ""),file);
      });
      if (!assets.has(entry)) throw new Error("Missing game index");
      archive = { assets, read: name => assets.get(name).async("blob") };
    }
    await attachClickteamFiles(archive, fail);
  }
  try {
    await Promise.all([script(runtime), prepare()]);
    panel.hidden = true;
    panel.style.display = "none";
    if (entry === "john.cch" && canvasNonce) {
      // This title calls the old prefixed fullscreen API on every scene
      // change. Only the player can expand without losing the touch keys.
      document.getElementById("MMFCanvas").requestFullScreen = () => {};
      const note = document.createElement("div");
      note.style.cssText = "position:fixed;z-index:3;top:6px;left:50%;transform:translateX(-50%);padding:6px 10px;border-radius:7px;background:#101827e8;color:white;white-space:nowrap;font:600 clamp(11px,3vw,15px) system-ui;pointer-events:none";
      note.textContent = matchMedia("(pointer: coarse)").matches
        ? "Hold Start on the setup screen"
        : "Hold A to start · Z to confirm · X to go back";
      document.body.append(note);
      function dismiss(event) {
        if (event.code === "KeyA" && !event.repeat) {
          note.textContent = matchMedia("(pointer: coarse)").matches
            ? "On blue, tap Start twice · Z selects"
            : "On blue, press A twice · Z selects";
        }
        if (event.code !== "KeyZ" && event.code !== "KeyX") return;
        note.remove();
        window.removeEventListener("keydown",dismiss);
      }
      window.addEventListener("keydown",dismiss);
    }
    new Runtime("MMFCanvas", "resources/" + entry);
  } catch (error) { fail(error); }
}

// Only accept keys from the parent of this particular player session.
const canvasNonce = window.__TURBOGAMES_COMPAT_NONCE__;
if (canvasNonce) {
  window.addEventListener("message", event => {
    const input = event.data;
    if (event.source !== parent || input?.nonce !== canvasNonce ||
        input.type !== "turbogames:canvas-key" || typeof input.down !== "boolean") return;
    const {key, down} = input;
    const named = {Enter:13, Control:17, Shift:16, ArrowLeft:37, ArrowRight:39, ArrowUp:38, ArrowDown:40};
    const letter = typeof key === "string" && /^[wasdrzx]$/.test(key);
    if (!letter && !Object.hasOwn(named,key)) return;
    const keyCode = letter ? key.toUpperCase().charCodeAt(0) : named[key];
    const code = letter ? "Key" + key.toUpperCase() : key;
    document.getElementById("MMFCanvas").dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", {
      key, code, keyCode, which:keyCode, bubbles:true, cancelable:true,
      shiftKey:key === "Shift" && down, ctrlKey:key === "Control" && down
    }));
  });
}
if (document.currentScript?.dataset.entry) launchClickteam(document.currentScript.dataset);
