(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TurboProxyDestinations = api;
})(typeof window === "object" ? window : null, function () {
  "use strict";

  // Only these HTTPS origins can use the TurboGames proxy gateway.
  // Keep this list short. Hosts are matched exactly; subdomains are not
  // included unless they are listed here too.
  const destinations = Object.freeze([
    Object.freeze({
      id: "jsdelivr",
      name: "jsDelivr",
      host: "cdn.jsdelivr.net",
      purpose: "Game engines, libraries and game assets",
      probe: "https://cdn.jsdelivr.net/npm/jquery@3.7.1/package.json",
      limitMb: 16
    }),
    Object.freeze({
      id: "github-raw",
      name: "GitHub Raw",
      host: "raw.githubusercontent.com",
      purpose: "Public game data and source files",
      probe: "https://raw.githubusercontent.com/github/gitignore/main/README.md",
      limitMb: 12
    }),
    Object.freeze({
      id: "githack-raw",
      name: "RawCDN",
      host: "rawcdn.githack.com",
      purpose: "Public game builds hosted on GitHub",
      probe: null,
      limitMb: 12
    }),
    Object.freeze({
      id: "githack-bb",
      name: "BB CDN",
      host: "bbcdn.githack.com",
      purpose: "Public game builds hosted on GitHub",
      probe: null,
      limitMb: 12
    }),
    Object.freeze({
      id: "cdnjs",
      name: "cdnjs",
      host: "cdnjs.cloudflare.com",
      purpose: "JavaScript and CSS libraries",
      probe: "https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js",
      limitMb: 8
    }),
    Object.freeze({
      id: "jquery",
      name: "jQuery CDN",
      host: "code.jquery.com",
      purpose: "jQuery releases for classic games",
      probe: "https://code.jquery.com/jquery-3.7.1.min.js",
      limitMb: 4
    }),
    Object.freeze({
      id: "unpkg",
      name: "unpkg",
      host: "unpkg.com",
      purpose: "Browser packages from npm",
      probe: "https://unpkg.com/react@18.2.0/package.json",
      limitMb: 12
    }),
    Object.freeze({
      id: "turbowarp",
      name: "TurboWarp Extensions",
      host: "extensions.turbowarp.org",
      purpose: "Scratch extensions for TurboWarp games",
      probe: "https://extensions.turbowarp.org/lab/text.js",
      limitMb: 4
    })
  ]);

  const byHost = new Map(destinations.map(destination => [destination.host, destination]));
  const byId = new Map(destinations.map(destination => [destination.id, destination]));

  return Object.freeze({ destinations, byHost, byId });
});
