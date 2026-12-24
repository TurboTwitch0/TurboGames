(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TurboProxyDestinations = api;
})(typeof window === "object" ? window : null, function () {
  "use strict";

  // Only these HTTPS origins can use the TurboGames proxy gateway.
  // Hosts are matched exactly. Each entry also lists the game-resource
  // extensions that may pass through, so the gateway cannot relay pages.
  const SCRIPT = ["js", "mjs", "cjs"];
  const STYLE = ["css"];
  const IMAGE = ["png", "jpg", "jpeg", "webp", "gif", "avif", "ico", "bmp"];
  const FONT = ["woff", "woff2", "ttf", "otf", "eot"];
  const AUDIO = ["mp3", "ogg", "wav", "m4a", "aac", "flac", "opus"];
  const VIDEO = ["mp4", "webm", "ogv", "m4v"];
  const DATA = ["json", "wasm", "bin", "data", "atlas", "pck", "unityweb", "mem", "br", "txt"];
  const ROM = ["zip", "nes", "sfc", "smc", "md", "gen", "gba", "gb", "gbc", "7z"];
  const ALL = Object.freeze([...new Set([...SCRIPT, ...STYLE, ...IMAGE, ...FONT, ...AUDIO, ...VIDEO, ...DATA, ...ROM])]);

  const destinations = Object.freeze([
    Object.freeze({
      id: "jsdelivr", name: "jsDelivr", host: "cdn.jsdelivr.net",
      purpose: "Game engines, libraries and game assets",
      probe: "https://cdn.jsdelivr.net/npm/jquery@3.7.1/package.json",
      limitMb: 16, extensions: ALL
    }),
    Object.freeze({
      id: "github-raw", name: "GitHub Raw", host: "raw.githubusercontent.com",
      purpose: "Public game data and source files",
      probe: "https://raw.githubusercontent.com/jquery/jquery/main/package.json",
      limitMb: 10, extensions: ALL
    }),
    Object.freeze({
      id: "githack-raw", name: "RawCDN", host: "rawcdn.githack.com",
      purpose: "Public game builds hosted on GitHub",
      probe: "https://rawcdn.githack.com/jquery/jquery/3.7.1/package.json",
      limitMb: 10, extensions: ALL
    }),
    Object.freeze({
      id: "githack-bb", name: "BB CDN", host: "bbcdn.githack.com",
      purpose: "Public game builds hosted on Bitbucket",
      probe: "https://bbcdn.githack.com/pedrorijo91/hello-slick/raw/HEAD/LICENSE",
      limitMb: 10, extensions: ALL
    }),
    Object.freeze({
      id: "cdnjs", name: "cdnjs", host: "cdnjs.cloudflare.com",
      purpose: "JavaScript and CSS libraries",
      probe: "https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js",
      limitMb: 6, extensions: ALL
    }),
    Object.freeze({
      id: "jquery", name: "jQuery CDN", host: "code.jquery.com",
      purpose: "jQuery releases for classic games",
      probe: "https://code.jquery.com/jquery-3.7.1.min.js",
      limitMb: 4, extensions: ALL
    }),
    Object.freeze({
      id: "unpkg", name: "unpkg", host: "unpkg.com",
      purpose: "Browser packages from npm",
      probe: "https://unpkg.com/react@18.2.0/package.json",
      limitMb: 10, extensions: ALL
    }),
    Object.freeze({
      id: "archive-org", name: "Internet Archive", host: "archive.org",
      purpose: "Public archive game files",
      probe: "https://archive.org/download/simpsons_mame/simpsons.zip",
      limitMb: 4, extensions: ALL
    }),
    Object.freeze({
      id: "turbowarp", name: "TurboWarp Extensions", host: "extensions.turbowarp.org",
      purpose: "Scratch extensions for TurboWarp games",
      probe: "https://extensions.turbowarp.org/lab/text.js",
      limitMb: 4, extensions: ALL
    })
  ]);

  const byHost = new Map(destinations.map(destination => [destination.host, destination]));
  const byId = new Map(destinations.map(destination => [destination.id, destination]));

  return Object.freeze({ destinations, byHost, byId, extensions: ALL });
});
