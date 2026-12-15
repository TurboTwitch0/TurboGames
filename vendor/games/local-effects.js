/* Small original synthesized cues for two builds whose sound banks are
   missing. The game's own audio engine still handles playback, gain and mute. */
(() => {
  "use strict";
  const pack = document.currentScript.dataset.effects;
  const craft = pack === "craft";
  if (!craft && pack !== "arcade") return;
  const directory = craft ? "sounds/" : "html5game/";
  const missing = craft
    ? /^(?:achieve[1-6]|dirt[1-6]|hand[1-6]|metal[1-6]|whoosh[1-6]|wood[1-6]|explosion)\.mp3$/
    : /^snd_(?:background|bite|block|boom|break|dry_fire[23]?|bubbles[123]|buzz|click|coin|coin_drop2?|fail_xylo|fanfare|fu|kaching|machine|pop|propeller|punch|rawr(?:[12]|_stronger)|shield|shot|door_close|swing[123]|swords|tap|thud|whoosh|win|blaster|camera|door_open|saw)\.(?:ogg|mp3)$/;
  const rate = 22050;
  const tau = 2 * Math.PI;
  const cache = new Map();

  function wav(samples) {
    const data = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(data);
    const label = (index, text) => {
      for (let i = 0; i < text.length; i++) view.setUint8(index + i, text.charCodeAt(i));
    };
    label(0, "RIFF");
    view.setUint32(4, data.byteLength - 8, true);
    label(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    label(36, "data");
    view.setUint32(40, data.byteLength - 44, true);
    for (let i = 0; i < samples.length; i++) {
      view.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
    }
    return new Blob([data], { type: "audio/wav" });
  }

  function render(name) {
    const variant = Number(name.slice(-1)) || 1;
    const pitch = 1 + (variant - 1) * .055;
    const score = [];
    let length = 0;
    function note(start, duration, from, to, volume, noise = 0) {
      score.push({ start, duration, from, to, volume, noise });
      length = Math.max(length, start + duration);
    }
    if (name === "background") {
      // Eight bars with a restrained bass line and off-beat keys.
      const step = .24;
      length = 64 * step;
      [110, 146.83, 130.81, 164.81, 110, 146.83, 196, 164.81].forEach((root, bar) => {
        const t = bar * step * 8;
        for (const beat of [0, 4]) {
          note(t + step * beat, .15, 115, 42, .13);
          note(t + step * beat, .41, root, root, .10);
          note(t + step * (beat + 2), .09, 210, 141, .041, .75);
        }
        for (const [beat, interval] of [[1, 2], [3.5, 3], [6, bar % 2 ? 3 : 4]]) {
          note(t + beat * step, .37, root * interval, root * interval, .061);
          note(t + beat * step, .2, root * interval * 2, root * interval * 2, .017);
        }
      });
    } else if (/^(achieve|win|fanfare|kaching|fail)/.test(name)) {
      const notes = name === "fail_xylo" ? [523, 392, 311, 196] : [392, 494, 587, 784];
      notes.forEach((f, i) => note(i * .079, .24, f * pitch, f * pitch, .24));
    } else if (/^(metal|coin|block|shield|swords)/.test(name)) {
      const f = (/^coin/.test(name) ? 1175 : 642) * pitch;
      note(0, .15, f, f, .28);
      note(.012, .22, f * 1.51, f * 1.51, .13);
      if (/^coin/.test(name)) note(.063, .2, f * 1.33, f * 1.33, .21);
    } else if (/^(bubbles|pop|click|tap|camera)/.test(name)) {
      note(0, .067, 318 * pitch, 1060 * pitch, .29, .06);
    } else if (/^(whoosh|swing|fu)/.test(name)) {
      note(0, .17, 782 * pitch, 157, .18, .82);
    } else if (/^(wood|dirt|hand|door_)/.test(name)) {
      const f = /^wood/.test(name) ? 357 : /^hand/.test(name) ? 224 : 136;
      note(0, .107, f * pitch, f * pitch * .48, .32, .26);
      note(.019, .075, f * pitch * 1.48, f, .11, .31);
    } else if (/^(boom|explosion|break|rawr)/.test(name)) {
      note(0, .42, 151 * pitch, 49, .42, .47);
      note(0, .26, 92, 56, .21);
    } else if (/^(buzz|propeller|saw|machine)/.test(name)) {
      for (let i = 0; i < 5; i++) note(i * .055, .07, 185, 108, .25, .18);
    } else {
      note(0, .113, 239 * pitch, 73, .4, .22);
    }
    const samples = new Float32Array(Math.ceil(length * rate));
    let seed = 379 * variant;
    for (const { start, duration, from, to, volume, noise } of score) {
      const offset = Math.floor(start * rate);
      const count = Math.floor(duration * rate);
      let phase = 0, filtered = 0;
      for (let i = 0; i < count; i++) {
        const progress = i / count;
        const decay = (1 - progress) ** 3;
        phase += tau / rate * (to + decay * (from - to));
        if (noise) {
          seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
          filtered = .52 * filtered + .48 * (seed / 2147483648 - 1);
        }
        const sample = Math.sin(phase) * (1 - noise) + filtered * noise;
        samples[offset + i] += sample * volume * decay * Math.min(1, i / 75);
      }
    }
    return wav(samples);
  }

  function localSound(input) {
    let url, base;
    try {
      base = new URL(directory, document.baseURI);
      url = new URL(input, document.baseURI);
    } catch { return null; }
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
    const file = url.pathname.slice(base.pathname.length);
    if (!missing.test(file)) return null;
    const name = file.replace(/^snd_/, "").replace(/\.[^.]+$/, "");
    if (!cache.has(name)) cache.set(name, URL.createObjectURL(render(name)));
    return cache.get(name);
  }

  // Both games load clips via XHR. Limit the change to this frame, the
  // original audio directory and the exact missing filenames above.
  window.XMLHttpRequest = class extends window.XMLHttpRequest {
    open(method, url, ...options) {
      if (method === "GET") url = localSound(url) || url;
      return super.open(method, url, ...options);
    }
  };
})();
