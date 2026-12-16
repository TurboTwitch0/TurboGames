# Existing game core snapshots

These files are dependencies of existing catalog entries, copied from the exact
sources already used by their launchers. Hosting the core locally removes those
startup requests to outside CDNs. It adds no new game or replacement identity.

- `2048/`: the existing ovolve/2048-AI fork, its JavaScript, styles and fonts.
  Its MIT license is retained in `LICENSE.txt`. Creator credits and links remain
  in the launcher. Legacy third-party analytics and the Tweet widget are not
  needed to play and are not loaded by the local launcher.
- `hextris/`: the existing pinned Hextris distribution with its dependencies.
  Two missing control SVGs and the GPL license come from the original Hextris
  project. The existing game code and creator links are retained.
- `block-blast/`: the same existing Block Blast Puzzle1.1 Unity build, loader,
  compressed framework/WebAssembly/data and template assets. About10.3MB total;
  WebGL support and enough memory are still required. No game code was replaced.
- `bloons/`, `run/`: the same SWF files referenced by the original catalog
  launchers. Their game content and credits are unchanged. Flash still loads the
  shared local Ruffle runtime; first use and the game's own preloader can take
  longer than loading the small launcher page.
- `howler/` supplies the missing Howler audio library for both Brawl Stars
  launchers. Version 2.2.4 comes from the official npm release, with the MIT
  license in `LICENSE.md`.

Each directory's `PROVENANCE.json` records exact URLs, sizes and SHA-256 hashes.
Source artwork, game and trademark rights remain with their creators; these
snapshots do not assert new ownership or a new license over either SWF.

`node tools/runtime-reliability-check.cjs` tests the real isolated player with
outside game hosts blocked: actual tile moves in 2048, start/rotate/pause in
Hextris, and local SWF/Ruffle activation. The local Block Blast build is also checked for successful Unity initialization
with all outside hosts blocked. Settled Flash menu screenshots were
also reviewed; runtime metadata alone is not a full game playthrough.

## Jet Rush audio compatibility

`jet-vorbis.js` remuxes the four single-sample FMOD banks that the legacy
Unity loader sends to Web Audio. The browser receives the original Vorbis
packets inside an Ogg stream. No audio clips are stored in the script.
The identification and setup packets were generated locally with libvorbis
1.3.7, distributed under the terms in `libvorbis-LICENSE.txt`. To reproduce
them, take the first and third Vorbis packets from the following output.

```sh
ffmpeg -f lavfi -i anullsrc=r=44100:cl=stereo -t 0.02 -c:a libvorbis -q:a 9 -threads 1 -f ogg sample.ogg
```

The setup packet is 3,908 bytes with CRC32 `6d39bf3e`. Only banks with the
matching setup ID, version, channel count and sample rate are handled.

## Construct 2 dependencies

These legacy exports expect the version of jQuery they shipped with. The
isolated player loads the original upstream builds on demand. The outer site
does not execute them. Keep the license next to each matching build.

- [jQuery 2.1.1](https://code.jquery.com/jquery-2.1.1.min.js) uses the MIT license in `jquery/jquery-2.1.1-license.txt`.
- [jQuery 3.4.1](https://code.jquery.com/jquery-3.4.1.min.js) uses the MIT license in `jquery/jquery-3.4.1-license.txt`.

## Godot audio

The file `godot/index.audio.worklet.js` is the unmodified
[Godot 4.3 web audio processor](https://github.com/godotengine/godot/blob/4.3-stable/platform/web/js/libs/audio.worklet.js).
Its MIT license is included in the file. The Double Barrel Sniper export
is missing this dependency. Only the processor uses the local base URL.
The engine, data and artwork still load from their original source.
