// The exported renderer creates one empty frame for measuring sanitized
// SVGs. Opaque frames can't read that frame's document. Redirect just these
// measurements to the same geometry-only helper used in the direct exports.
function measureScratchSprites() {
  const parent = document.body;
  const append = parent.appendChild;
  const own = Object.getOwnPropertyDescriptor(parent, "appendChild");
  function restore() {
    if (parent.appendChild !== add) return;
    if (own) Object.defineProperty(parent, "appendChild", own);
    else delete parent.appendChild;
  }
  function add(node) {
    const element = append.call(this, node);
    if (!(node instanceof HTMLIFrameElement) || node.className !== "scratch-svg-renderer-sandbox"
        || node.hasAttribute("src") || node.hasAttribute("srcdoc")) return element;
    restore();
    if (node.contentDocument) return element;
    const body = document.createDocumentFragment();
    body.appendChild = function (span) {
      const svg = span.firstElementChild;
      if (svg?.localName === "svg") svg.getBBox = () => turboScratchBounds(svg);
      return Node.prototype.appendChild.call(this, span);
    };
    // Ignore the renderer's blank document template. Keep all source markup detached.
    Object.defineProperty(node, "contentDocument", {
      value: { body, open() {}, write() {}, close() {} }
    });
    return element;
  }
  parent.appendChild = add;
  return restore;
}

// Music and narration can use hundreds of MB of memory. The Scratch bank
// needs duration and id up front, but only needs PCM while a track plays.
// Effects, volume and playback still go through Scratch's own sound player.
function scratchAudioTrack(sound, id, decode) {
  let output;
  let rate = 1;
  let player;
  let decoding;
  let current;
  let release;

  function end(play) {
    if (play !== current) return;
    current = null;
    play.resolve();
    scheduleRelease();
  }

  // A looping track can restart immediately without decoding again.
  function scheduleRelease() {
    clearTimeout(release);
    release = setTimeout(() => {
      player?.dispose();
      player = null;
    }, 5000);
  }

  return {
    id,
    buffer: { sampleRate: sound.rate, length: sound.sampleCount, duration: sound.sampleCount / sound.rate },
    get isPlaying() { return !!current && !current.suspended; },
    connect(chain) { output = chain; },
    setPlaybackRate(value) {
      rate = value;
      player?.setPlaybackRate(rate);
    },
    play() {
      this.stop();
      clearTimeout(release);
      const play = current = {};
      play.finished = new Promise(resolve => { play.resolve = resolve; });
      const start = voice => {
        if (current !== play || play.suspended) return;
        player = voice;
        voice.connect(output);
        voice.setPlaybackRate(rate);
        voice.play();
        voice.finished().then(() => { if (!play.suspended) end(play); });
      };
      if (player) return start(player);
      decoding ||= decode().then(voice => {
        if (!current || current.suspended) voice.dispose();
        return voice;
      }).finally(() => { decoding = null; });
      decoding.then(start).catch(error => {
        console.warn("Audio track could not start", error);
        end(play);
      });
    },
    finished() { return current?.finished || Promise.resolve(); },
    // Some exports mute a repeating track by switching the scene. Leave
    // its wait pending so a silent loop cannot fetch the track again.
    suspend() {
      if (!current || current.suspended) return;
      current.suspended = true;
      player?.stop();
      scheduleRelease();
    },
    stop() {
      if (!current) return;
      player?.stop();
      end(current);
    },
    dispose() {
      this.stop();
      clearTimeout(release);
      player?.dispose();
      player = null;
    }
  };
}

// A project can reference one sound or sprite dozens of times. Share the
// in-flight request while returning a private byte array for each decoder.
function shareScratchAssets(storage) {
  const tool = storage.webHelper?.assetTool;
  if (!tool?.get) return () => {};
  const get = tool.get;
  const pending = new Map();
  // Bound parallel transfers so the renderer can process completed sprites
  // while the rest of the project is still downloading.
  const queue = [];
  let active = 0;
  async function read(request) {
    if (active < 36) active++;
    else await new Promise(resolve => queue.push(resolve));
    try { return await get.call(tool, request); }
    finally {
      if (queue.length) queue.shift()();
      else active--;
    }
  }
  tool.get = function (request) {
    if (!request?.url) return get.call(this, request);
    let entry = pending.get(request.url);
    if (!entry) {
      entry = { readers: 0, result: read(request).finally(() => pending.delete(request.url)) };
      pending.set(request.url, entry);
    }
    entry.readers++;
    return entry.result.then(bytes => entry.readers > 1 && bytes ? bytes.slice() : bytes);
  };
  return () => { tool.get = get; };
}

// Long tracks account for most of this project's decoded audio. Let Scratch
// register their metadata now and ask the same storage backend for the sound
// only when the game chooses that track.
function deferScratchAudio(scaffolding, data, sources) {
  const engine = scaffolding.vm?.runtime?.audioEngine;
  const storage = scaffolding.storage;
  if (!sources || !engine?.decodeSoundPlayer || !storage?.createAsset) return () => {};
  let project;
  try { project = JSON.parse(new TextDecoder().decode(data)); }
  catch { return () => {}; } // Other export formats still use the normal loader.
  const sounds = project?.targets?.filter(target => sources.includes(target.name))
    .flatMap(target => target.sounds || []);
  if (!sounds) return () => {};
  const tracks = new Set(sounds
    .filter(sound => sound.rate && sound.sampleCount / sound.rate >= 4)
    .map(sound => sound.assetId));
  const load = storage.load;
  const decode = engine.decodeSoundPlayer;
  const type = storage.AssetType.Sound;
  let track = 0;
  storage.load = function (kind, id, format) {
    if (kind !== type || !tracks.has(id)) return load.apply(this, arguments);
    return Promise.resolve(storage.createAsset(type, format, new Uint8Array(), id, false));
  };
  engine.decodeSoundPlayer = function (sound) {
    if (!tracks.has(sound.assetId)) return decode.call(this, sound);
    return Promise.resolve(scratchAudioTrack(sound, "music-" + ++track, async () => {
      const asset = await load.call(storage, type, sound.assetId, sound.dataFormat);
      return decode.call(engine, { ...sound, asset, data: asset.data });
    }));
  };
  return () => {
    storage.load = load;
    engine.decodeSoundPlayer = decode;
  };
}

async function loadScratchProject(scaffolding, data, sources) {
  const restoreAudio = deferScratchAudio(scaffolding, data, sources);
  const restoreStorage = shareScratchAssets(scaffolding.storage);
  const restoreBounds = measureScratchSprites();
  try { return await scaffolding.loadProject(data); }
  finally {
    restoreBounds();
    restoreStorage();
    restoreAudio();
  }
}
