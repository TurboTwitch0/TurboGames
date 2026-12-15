// Jet Rush uses a legacy Unity build that sends four one-sample FMOD banks
// directly to decodeAudioData. Repackage their original packets without
// transcoding. Leave every unrelated or unrecognized input to the browser.
(() => {
  "use strict";
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context?.prototype.decodeAudioData) return;
  const decode = Context.prototype.decodeAudioData;
  const bytes = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
  // Xiph libvorbis 1.3.7, stereo, 44100 Hz, quality 9. See README.md.
  const identification = bytes("AXZvcmJpcwAAAAACRKwAAAAAAAAA4gQAAAAAALgB");
  const headers = bytes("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WowxNudkLCWl1mKMsTnnnGuttRZjrc0551xrKbYYa23OOad7bDHWWGtzzjmfW4utxloLADB5cACASrBxhpWks8LR4EJDVgIAuQEAjFKMMeacc84555xzzkmlGHPOOQghhBBCCCGUSjHmnHMQQgghhBBCKBlzzjkHIYQQQgghhFBK6ZxzEEIIIYQQQgihlNI55yCEEEIIIYQQQimlc85BCCGEEEIIIYRSSgghhBBCCCGEEEIIpZRSQgghhBBCCCGEEEoppYQQQgghhBBCCCGUUkoJIYQQQgghhBBCKKWUEkIIIYQQQgglhFBKKaWUEEIIoYQQQgihlFJKKSGEUkopIYQQQimllFJCKKGEEEIIIZRSSimllBJCKSGEEEIIpZRSSimllFJCCCGEEEoppZRSSimlhFBCCCGUUkoppZRSQiglhBJCKKWUUkoppYRQQgghhFBKKaWUUkoJIYQSQgihAACgAwcAgAAjKi3ETjOuPAJHFDJMQIWGrAQA0gIAAEOstdZaa6211lprDVLWWmuttdZaa621RilrrbXWWmuttdZaa6m11lprrbXWWmuttdZaa6211lprrbXWWmuttdZaa6211lprrbXWWmuttdZaa6211lprrbXWWmuttdZaa6211lprrbXWWmuttdZaa6211lprrbXWWmuttdZaa6211lprrbXWWmuttdZaa6211lprrbXWWmuttdZaa6211lprrbXWWksppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUgHYBRsOgNETRhJSZxlWGnHjCRgikEJDVgIAaQEAgDGMMeYYdBBKSSmlCiHnIIROQiqtxRZjhJBzEEIoJaXWYosxeA5CCCGU0lJsMcZYPAchhBBSai3GGGMMsoVQSikptdZijLUW2UIopZSUWosx1lqDMaaUklJqrdVYY6zFGBNKSKm11mLMtdZifKwlpdRijLHGWGsxxrYUUoktxlhrjbUYYYxqrcVYY62x1lqMMcKVFmKKtdZacy1GCGNzizHWWGuuuRZhjNG5lVpqjbHWWosvxhhha6w1xlprzsUYI4SwtbYaa80112KMMcYIH2OstdbcczHGGGOEkDHGGmvOuQCA3AgHAMQFIwmpswwrjbjxBAwRSKEhqwCAGACAIQCEYrIBAIAJDgAAAVawK7O0aqO4qZO86IPAJ3TEZmTIpVTM5ETQIzXUYiXYoRXc4AVgoSErAQAyAADEWc05x5wr5KS12GosFVIOUooxdsgg5STFWjJkEIPUYuoUMohBaql0DBkEJcZUOoUMg1xjK6FjDlqrsaUSOggAAIAgAMBAhMwEAgVQYCADAA4QEqQAgMICQ8dwERCQS8goMCgcE85Jpw0AQBAiM0QiYjFITKgGiorpAGBxgSEfADI0NtIuLqDLABd0cdeBEIIQhCAWB1BAAg5OuOGJNzzhBifoFJU6EAAAAAAACAB4AABINoCIaGbmODo8PkBCREZISkxOUFJUBAAAAAAAEAA+AACSFSAimpk5jg6PD5AQkRGSEpMTlBSVAABAAAEAAAAAEEAAAgICAAAAAAABAAAAAgI=");
  const comment = new Uint8Array([3,118,111,114,98,105,115,0,0,0,0,0,0,0,0,1]);
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    let v = n << 24;
    for (let i = 0; i < 8; i++) v = (v << 1) ^ (v < 0 ? 0x04c11db7 : 0);
    return v;
  });

  function unpack(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 100 || buffer.byteLength > 256 * 1024) return;
    const bank = new DataView(buffer);
    const word = i => bank.getUint32(i, true);
    if (word(0) !== 0x35425346 || word(4) !== 1 || word(8) !== 1 || word(24) !== 15) return;
    // One stereo sample at offset zero, Vorbis metadata and matching codebooks.
    if (word(60) !== 49 || word(68) !== 0x16000020 || word(72) !== 0x6d39bf3e) return;
    let offset = 60 + word(12) + word(16);
    const end = offset + word(20);
    const frames = word(64) >>> 2;
    if (offset < 76 || end > buffer.byteLength || !frames) return;

    const output = new Uint8Array(buffer.byteLength * 2 + 8192);
    const view = new DataView(output.buffer);
    let cursor = 0, sequence = 0;
    const packets = [], lengths = [];
    function add(packet) {
      for (let i = packet.length; i >= 255; i -= 255) lengths.push(255);
      lengths.push(packet.length % 255);
      packets.push(packet);
    }
    function page(flags, samples) {
      const start = cursor;
      output.set([79,103,103,83,0,flags], start); // OggS
      view.setUint32(start + 6, samples, true);
      view.setUint32(start + 14, 1, true);
      view.setUint32(start + 18, sequence++, true);
      output[start + 26] = lengths.length;
      output.set(lengths, start + 27);
      cursor += 27 + lengths.length;
      for (const packet of packets) {
        output.set(packet, cursor);
        cursor += packet.length;
      }
      let crc = 0;
      for (let i = start; i < cursor; i++) crc = (crc << 8) ^ crcTable[(crc >>> 24) ^ output[i]];
      view.setUint32(start + 22, crc, true);
      packets.length = lengths.length = 0;
    }
    add(identification);
    page(2, 0);
    add(comment);
    add(headers);
    page(0, 0);
    let previous = 0, samples = 0;
    while (offset + 2 <= end) {
      const n = bank.getUint16(offset, true);
      offset += 2;
      if (!n) break;
      if (offset + n > end || n > 16000 || (bank.getUint8(offset) & 1)) return;
      if (lengths.length + Math.floor(n / 255) + 1 > 255) page(0, samples);
      // This setup uses 256 and 2048 sample blocks, with one mode bit.
      const block = bank.getUint8(offset) & 2 ? 2048 : 256;
      if (previous) samples += (previous + block) / 4;
      previous = block;
      add(new Uint8Array(buffer, offset, n));
      offset += n;
    }
    if (!packets.length || samples < frames || samples - frames > 2048) return;
    page(4, frames);
    return output.buffer.slice(0, cursor);
  }

  Context.prototype.decodeAudioData = function (buffer, ...callbacks) {
    return decode.call(this, unpack(buffer) || buffer, ...callbacks);
  };
})();
