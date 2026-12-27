/* TurboGames Offline Games: pure rules for the offline game list, trusted
   resource allowlist, versioned caches, registry checks and storage totals.
   No DOM and no browser storage here. Runs in pages, service workers and Node. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TurboOfflineCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* Bump SHELL_VERSION when a shell file or the service worker changes. */
  const SHELL_VERSION = "2026-12-27.5";
  const REGISTRY_CACHE = "tg-offline-registry";
  const REGISTRY_KEYS = Object.freeze({ shell: "/__tg_offline__/shell", games: "/__tg_offline__/games" });
  const GAME_CACHE_PREFIX = "tg-offline-game-";
  const STAGE_CACHE_PREFIX = "tg-offline-stage-";
  const SHELL_CACHE_PREFIX = "tg-offline-shell-";
  const MAX_VERSION_LENGTH = 24;
  const MAX_FILE_BYTES = 16 * 1024 * 1024;

  /* First-party app files cached once and shared by every offline game.
     No proxy, no ads network, no third-party game host and no personal data. */
  const SHELL_FILES = Object.freeze([
    "/index.html",
    "/offline.css",
    "/brand.css",
    "/styles.css",
    "/library.css",
    "/player-tools.css",
    "/upgrade.css",
    "/performance.css",
    "/bigscreen.css",
    "/catalog.js",
    "/game-categories.js",
    "/cover-art.js",
    "/source-recovery.js",
    "/performance-core.js",
    "/vendor/games/source-recovery.js",
    "/profile-core.js",
    "/app.js",
    "/proxy-destinations.js",
    "/passport-core.js",
    "/save-core.js",
    "/offline-core.js",
    "/offline-manifest.json",
    "/proxy-core.js",
    "/upgrade.js",
    "/bigscreen.js",
    "/ads-config.js",
    "/ads.js",
    "/manifest.webmanifest",
    "/player-compat.js",
    "/vendor/indexeddb/indexeddb.js",
    "/vendor/games/tap-buttons.js",
    "/games/arcade/arcade.css",
    "/games/arcade/arcade.js",
    "/library-source/original-arcade/core.js",
    "/library-source/original-arcade/games-action2.js",
    "/library-source/original-arcade/games-arcade.js",
    "/library-source/original-arcade/games-extra.js",
    "/library-source/original-arcade/games-puzzle1.js",
    "/library-source/original-arcade/games-puzzle2.js",
    "/library-source/original-arcade/games-racing.js",
    "/library-source/original-arcade/games-sports.js",
    "/assets/brand/turbogames-mark.svg",
    "/assets/brand/orbit-preview.webp",
    "/assets/fallback-cover.svg",
    "/outputs/turbogames-brand-kit/turbogames-mark.png"
  ]);

  const KIND_LABELS = Object.freeze({
    arcade: "TurboGames arcade original",
    original: "TurboGames original"
  });

  /* Only these files can be stored for offline use: the shell list above plus
     the exact file list of each supported original game. */
  const OFFLINE_GAMES = [
    {"id":"pulsar-hockey","title":"Pulsar Hockey","kind":"arcade","version":"f713fb92cc250","files":["/games/pulsar-hockey.html","/games/arcade/pulsar-hockey.js","/assets/covers/arcade/pulsar-hockey.svg"],"bytes":17553},
    {"id":"skyline-sprint","title":"Skyline Sprint","kind":"arcade","version":"f4a1dd3444032","files":["/games/skyline-sprint.html","/games/arcade/skyline-sprint.js","/assets/covers/arcade/skyline-sprint.svg"],"bytes":20863},
    {"id":"glow-circuit","title":"Glow Circuit","kind":"arcade","version":"f4e62c37eb0cd","files":["/games/glow-circuit.html","/games/arcade/glow-circuit.js","/assets/covers/arcade/glow-circuit.svg"],"bytes":14674},
    {"id":"pocket-putt","title":"Pocket Putt","kind":"arcade","version":"f71f1fa30065c","files":["/games/pocket-putt.html","/games/arcade/pocket-putt.js","/assets/covers/arcade/pocket-putt.svg"],"bytes":26563},
    {"id":"stack-shift","title":"Stack Shift","kind":"arcade","version":"f7f28a718a13a","files":["/games/stack-shift.html","/games/arcade/stack-shift.js","/assets/covers/arcade/stack-shift.svg"],"bytes":26133},
    {"id":"beat-harbor","title":"Beat Harbor","kind":"arcade","version":"f626036667f0c","files":["/games/beat-harbor.html","/games/arcade/beat-harbor.js","/assets/covers/arcade/beat-harbor.svg"],"bytes":27568},
    {"id":"luma-relay","title":"Luma Relay","kind":"arcade","version":"fa50d672d9a09","files":["/games/luma-relay.html","/games/arcade/luma-relay.js","/assets/covers/arcade/luma-relay.svg"],"bytes":42262},
    {"id":"gravity-garden","title":"Gravity Garden","kind":"arcade","version":"f526a729eda1c","files":["/games/gravity-garden.html","/games/arcade/gravity-garden.js","/assets/covers/arcade/gravity-garden.svg"],"bytes":39151},
    {"id":"coastline-rally","title":"Coastline Rally","kind":"arcade","version":"ffce21a3670ef","files":["/games/coastline-rally.html","/games/arcade/coastline-rally.js","/assets/covers/arcade/coastline-rally.svg"],"bytes":36348},
    {"id":"switchyard-express","title":"Switchyard Express","kind":"arcade","version":"f4429a742c220","files":["/games/switchyard-express.html","/games/arcade/switchyard-express.js","/assets/covers/arcade/switchyard-express.svg"],"bytes":61969},
    {"id":"lantern-depths","title":"Lantern Depths","kind":"arcade","version":"f0bbe77f468d9","files":["/games/lantern-depths.html","/games/arcade/lantern-depths.js","/assets/covers/arcade/lantern-depths.svg"],"bytes":62656},
    {"id":"harbor-rescue","title":"Harbor Rescue","kind":"arcade","version":"fada2ba32497d","files":["/games/harbor-rescue.html","/games/arcade/harbor-rescue.js","/assets/covers/arcade/harbor-rescue.svg"],"bytes":66556},
    {"id":"neon-drift-championship","title":"Neon Drift Championship","kind":"arcade","version":"ff6c48bf9bcfa","files":["/games/neon-drift-championship.html","/games/arcade/neon-drift-championship.js","/assets/covers/arcade/neon-drift-championship.svg"],"bytes":46948},
    {"id":"sky-courier","title":"Sky Courier","kind":"arcade","version":"f49e3cf9f79ef","files":["/games/sky-courier.html","/games/arcade/sky-courier.js","/assets/covers/arcade/sky-courier.svg"],"bytes":58282},
    {"id":"tower-fortress","title":"Tower Fortress","kind":"arcade","version":"f10e91322b967","files":["/games/tower-fortress.html","/games/arcade/tower-fortress.js","/assets/covers/arcade/tower-fortress.svg"],"bytes":47758},
    {"id":"island-architect","title":"Island Architect","kind":"arcade","version":"f231e80da8bca","files":["/games/island-architect.html","/games/arcade/island-architect.js","/assets/covers/arcade/island-architect.svg"],"bytes":43987},
    {"id":"gravity-switch","title":"Gravity Switch","kind":"arcade","version":"fe21a570d00a2","files":["/games/gravity-switch.html","/games/arcade/gravity-switch.js","/assets/covers/arcade/gravity-switch.svg"],"bytes":48198},
    {"id":"circuit-builder","title":"Circuit Builder","kind":"arcade","version":"f7e89c1233359","files":["/games/circuit-builder.html","/games/arcade/circuit-builder.js","/assets/covers/arcade/circuit-builder.svg"],"bytes":51665},
    {"id":"turbo-table-tennis","title":"Turbo Table Tennis","kind":"arcade","version":"f176ca4a28043","files":["/games/turbo-table-tennis.html","/games/arcade/turbo-table-tennis.js","/assets/covers/arcade/turbo-table-tennis.svg"],"bytes":37547},
    {"id":"space-salvage","title":"Space Salvage","kind":"arcade","version":"ffaab469c0a16","files":["/games/space-salvage.html","/games/arcade/space-salvage.js","/assets/covers/arcade/space-salvage.svg"],"bytes":54349},
    {"id":"dungeon-forge","title":"Dungeon Forge","kind":"arcade","version":"f4abb007591eb","files":["/games/dungeon-forge.html","/games/arcade/dungeon-forge.js","/assets/covers/arcade/dungeon-forge.svg"],"bytes":52040},
    {"id":"turbo-arena","title":"Turbo Arena","kind":"arcade","version":"fa6bd23af6e70","files":["/games/turbo-arena.html","/games/arcade/turbo-arena.js","/assets/covers/arcade/turbo-arena.svg"],"bytes":58970},
    {"id":"little-match","title":"Little Match","kind":"original","version":"fbe903625bc51","files":["/games/little-match.html","/assets/covers/thumbs/99fd0e540ea68b93da58ccbb.webp"],"bytes":12315},
    {"id":"orbit-breaker","title":"Orbit Breaker","kind":"original","version":"f900898d8b6d9","files":["/games/orbit-breaker.html","/assets/covers/thumbs/93518c08bde7d15005ce7147.webp"],"bytes":13905},
    {"id":"library-source/html5-games/tgo-snake-arena.html","title":"Snake Arena","kind":"original","version":"f34b3ddd7b2e3","files":["/library-source/html5-games/tgo-snake-arena.html","/assets/covers/arcade/tgo-snake-arena.svg"],"bytes":2345},
    {"id":"library-source/html5-games/tgo-pong-duel.html","title":"Pong Duel","kind":"original","version":"f6faecbecee23","files":["/library-source/html5-games/tgo-pong-duel.html","/assets/covers/arcade/tgo-pong-duel.svg"],"bytes":2337},
    {"id":"library-source/html5-games/tgo-brick-breaker-blitz.html","title":"Brick Breaker Blitz","kind":"original","version":"f021688b1ab58","files":["/library-source/html5-games/tgo-brick-breaker-blitz.html","/assets/covers/arcade/tgo-brick-breaker-blitz.svg"],"bytes":2377},
    {"id":"library-source/html5-games/tgo-star-defenders.html","title":"Star Defenders","kind":"original","version":"f32c3ff8cd98f","files":["/library-source/html5-games/tgo-star-defenders.html","/assets/covers/arcade/tgo-star-defenders.svg"],"bytes":2357},
    {"id":"library-source/html5-games/tgo-rock-blaster.html","title":"Rock Blaster","kind":"original","version":"fa74df6a39e82","files":["/library-source/html5-games/tgo-rock-blaster.html","/assets/covers/arcade/tgo-rock-blaster.svg"],"bytes":2349},
    {"id":"library-source/html5-games/tgo-jetpack-ascent.html","title":"Jetpack Ascent","kind":"original","version":"fee6a7a416213","files":["/library-source/html5-games/tgo-jetpack-ascent.html","/assets/covers/arcade/tgo-jetpack-ascent.svg"],"bytes":2357},
    {"id":"library-source/html5-games/tgo-frogger-crossing.html","title":"Frogger Crossing","kind":"original","version":"f3f2ce901e70d","files":["/library-source/html5-games/tgo-frogger-crossing.html","/assets/covers/arcade/tgo-frogger-crossing.svg"],"bytes":2365},
    {"id":"library-source/html5-games/tgo-fruit-slice.html","title":"Fruit Slice","kind":"original","version":"f33fe56dc021e","files":["/library-source/html5-games/tgo-fruit-slice.html","/assets/covers/arcade/tgo-fruit-slice.svg"],"bytes":2345},
    {"id":"library-source/html5-games/tgo-whack-a-mole.html","title":"Whack-a-Mole","kind":"original","version":"f1a208992704c","files":["/library-source/html5-games/tgo-whack-a-mole.html","/assets/covers/arcade/tgo-whack-a-mole.svg"],"bytes":2203},
    {"id":"library-source/html5-games/tgo-lunar-lander.html","title":"Lunar Lander","kind":"original","version":"f1377ab05661e","files":["/library-source/html5-games/tgo-lunar-lander.html","/assets/covers/arcade/tgo-lunar-lander.svg"],"bytes":2349},
    {"id":"library-source/html5-games/tgo-tank-duel.html","title":"Tank Duel","kind":"original","version":"fa467927ea961","files":["/library-source/html5-games/tgo-tank-duel.html","/assets/covers/arcade/tgo-tank-duel.svg"],"bytes":2337},
    {"id":"library-source/html5-games/tgo-zombie-survival.html","title":"Zombie Survival","kind":"original","version":"f13d6e3c70cd1","files":["/library-source/html5-games/tgo-zombie-survival.html","/assets/covers/arcade/tgo-zombie-survival.svg"],"bytes":2260},
    {"id":"library-source/html5-games/tgo-dungeon-escape.html","title":"Dungeon Escape","kind":"original","version":"f6a552d01294d","files":["/library-source/html5-games/tgo-dungeon-escape.html","/assets/covers/arcade/tgo-dungeon-escape.svg"],"bytes":2256},
    {"id":"library-source/html5-games/tgo-dark-maze.html","title":"Dark Maze","kind":"original","version":"f5cae53c95b81","files":["/library-source/html5-games/tgo-dark-maze.html","/assets/covers/arcade/tgo-dark-maze.svg"],"bytes":2236},
    {"id":"library-source/html5-games/tgo-match-three.html","title":"Match Three Gems","kind":"original","version":"f97bd61f7a48a","files":["/library-source/html5-games/tgo-match-three.html","/assets/covers/arcade/tgo-match-three.svg"],"bytes":3309},
    {"id":"library-source/html5-games/tgo-tic-tac-toe.html","title":"Tic-Tac-Toe","kind":"original","version":"f1402edfb11d8","files":["/library-source/html5-games/tgo-tic-tac-toe.html","/assets/covers/arcade/tgo-tic-tac-toe.svg"],"bytes":3148},
    {"id":"library-source/html5-games/tgo-connect-four.html","title":"Connect Four","kind":"original","version":"f8b77181f9031","files":["/library-source/html5-games/tgo-connect-four.html","/assets/covers/arcade/tgo-connect-four.svg"],"bytes":3298},
    {"id":"library-source/html5-games/tgo-memory-match.html","title":"Memory Match","kind":"original","version":"f176aee6111b9","files":["/library-source/html5-games/tgo-memory-match.html","/assets/covers/arcade/tgo-memory-match.svg"],"bytes":3298},
    {"id":"library-source/html5-games/tgo-minesweeper.html","title":"Minesweeper","kind":"original","version":"f194b77e36836","files":["/library-source/html5-games/tgo-minesweeper.html","/assets/covers/arcade/tgo-minesweeper.svg"],"bytes":3148},
    {"id":"library-source/html5-games/tgo-lights-out.html","title":"Lights Out","kind":"original","version":"fa67881e3501e","files":["/library-source/html5-games/tgo-lights-out.html","/assets/covers/arcade/tgo-lights-out.svg"],"bytes":3290},
    {"id":"library-source/html5-games/tgo-simon-says.html","title":"Simon Says","kind":"original","version":"fa0167256fd29","files":["/library-source/html5-games/tgo-simon-says.html","/assets/covers/arcade/tgo-simon-says.svg"],"bytes":3290},
    {"id":"library-source/html5-games/tgo-mini-sudoku.html","title":"Mini Sudoku 4×4","kind":"original","version":"fa781f8d6ae09","files":["/library-source/html5-games/tgo-mini-sudoku.html","/assets/covers/arcade/tgo-mini-sudoku.svg"],"bytes":3304},
    {"id":"library-source/html5-games/tgo-battleship.html","title":"Battleship Grid","kind":"original","version":"f31fad610574f","files":["/library-source/html5-games/tgo-battleship.html","/assets/covers/arcade/tgo-battleship.svg"],"bytes":3305},
    {"id":"library-source/html5-games/tgo-checkers.html","title":"Checkers Classic","kind":"original","version":"fe89e78269006","files":["/library-source/html5-games/tgo-checkers.html","/assets/covers/arcade/tgo-checkers.svg"],"bytes":3306},
    {"id":"library-source/html5-games/tgo-top-down-racer.html","title":"Top-Down Racer","kind":"original","version":"f6d8c7b9f958d","files":["/library-source/html5-games/tgo-top-down-racer.html","/assets/covers/arcade/tgo-top-down-racer.svg"],"bytes":2400},
    {"id":"library-source/html5-games/tgo-lane-rush.html","title":"Lane Rush","kind":"original","version":"f61f484313267","files":["/library-source/html5-games/tgo-lane-rush.html","/assets/covers/arcade/tgo-lane-rush.svg"],"bytes":2380},
    {"id":"library-source/html5-games/tgo-stunt-rider.html","title":"Stunt Rider","kind":"original","version":"fc59f36be0638","files":["/library-source/html5-games/tgo-stunt-rider.html","/assets/covers/arcade/tgo-stunt-rider.svg"],"bytes":2388},
    {"id":"library-source/html5-games/tgo-penalty-kick.html","title":"Penalty Kick","kind":"original","version":"ff9ba2a078671","files":["/library-source/html5-games/tgo-penalty-kick.html","/assets/covers/arcade/tgo-penalty-kick.svg"],"bytes":2069},
    {"id":"library-source/html5-games/tgo-hoops-shot.html","title":"Hoops Shot","kind":"original","version":"f8ac760551c85","files":["/library-source/html5-games/tgo-hoops-shot.html","/assets/covers/arcade/tgo-hoops-shot.svg"],"bytes":2061},
    {"id":"library-source/html5-games/tgo-air-hockey.html","title":"Air Hockey Duel","kind":"original","version":"ff958264e01fb","files":["/library-source/html5-games/tgo-air-hockey.html","/assets/covers/arcade/tgo-air-hockey.svg"],"bytes":2071},
    {"id":"library-source/html5-games/tgo-darts-3000.html","title":"Darts 3000","kind":"original","version":"fa1be7a8326e5","files":["/library-source/html5-games/tgo-darts-3000.html","/assets/covers/arcade/tgo-darts-3000.svg"],"bytes":2061},
    {"id":"library-source/html5-games/tgo-rhythm-tap.html","title":"Rhythm Tap","kind":"original","version":"ff01a5617552d","files":["/library-source/html5-games/tgo-rhythm-tap.html","/assets/covers/arcade/tgo-rhythm-tap.svg"],"bytes":2536},
    {"id":"library-source/html5-games/tgo-sokoban.html","title":"Sokoban Warehouse","kind":"original","version":"f87ca406d8912","files":["/library-source/html5-games/tgo-sokoban.html","/assets/covers/arcade/tgo-sokoban.svg"],"bytes":3308},
    {"id":"library-source/html5-games/tgo-sliding-fifteen.html","title":"Sliding Fifteen","kind":"original","version":"f41e4fe4bb1d2","files":["/library-source/html5-games/tgo-sliding-fifteen.html","/assets/covers/arcade/tgo-sliding-fifteen.svg"],"bytes":3310},
    {"id":"library-source/html5-games/tgo-code-breaker.html","title":"Code Breaker","kind":"original","version":"fbd3e9cd3e6de","files":["/library-source/html5-games/tgo-code-breaker.html","/assets/covers/arcade/tgo-code-breaker.svg"],"bytes":3298},
    {"id":"library-source/html5-games/tgo-peg-solitaire.html","title":"Peg Solitaire","kind":"original","version":"fa619be955671","files":["/library-source/html5-games/tgo-peg-solitaire.html","/assets/covers/arcade/tgo-peg-solitaire.svg"],"bytes":3302},
    {"id":"library-source/html5-games/tgo-word-hunt.html","title":"Word Hunt","kind":"original","version":"fcef956238a15","files":["/library-source/html5-games/tgo-word-hunt.html","/assets/covers/arcade/tgo-word-hunt.svg"],"bytes":3286},
    {"id":"library-source/html5-games/tgo-block-cascade.html","title":"Block Cascade","kind":"original","version":"ff911ccad70bf","files":["/library-source/html5-games/tgo-block-cascade.html","/assets/covers/arcade/tgo-block-cascade.svg"],"bytes":3302},
    {"id":"library-source/html5-games/tgo-bomber-grid.html","title":"Bomber Grid","kind":"original","version":"fc5f27300c4bc","files":["/library-source/html5-games/tgo-bomber-grid.html","/assets/covers/arcade/tgo-bomber-grid.svg"],"bytes":2345},
    {"id":"library-source/html5-games/tgo-sky-shield.html","title":"Sky Shield","kind":"original","version":"f621213b21290","files":["/library-source/html5-games/tgo-sky-shield.html","/assets/covers/arcade/tgo-sky-shield.svg"],"bytes":2341},
    {"id":"library-source/html5-games/tgo-neon-pinball.html","title":"Neon Pinball","kind":"original","version":"fe8ac10f402ee","files":["/library-source/html5-games/tgo-neon-pinball.html","/assets/covers/arcade/tgo-neon-pinball.svg"],"bytes":2349},
    {"id":"library-source/html5-games/tgo-tower-stack.html","title":"Tower Stack","kind":"original","version":"f853fb51bd973","files":["/library-source/html5-games/tgo-tower-stack.html","/assets/covers/arcade/tgo-tower-stack.svg"],"bytes":2345},
    {"id":"library-source/html5-games/tgo-mini-putt.html","title":"Mini Putt","kind":"original","version":"f585d50d4dea0","files":["/library-source/html5-games/tgo-mini-putt.html","/assets/covers/arcade/tgo-mini-putt.svg"],"bytes":2057},
    {"id":"library-source/html5-games/tgo-bowling.html","title":"Ten Pin Bowling","kind":"original","version":"fd23541cc60d9","files":["/library-source/html5-games/tgo-bowling.html","/assets/covers/arcade/tgo-bowling.svg"],"bytes":2065},
    {"id":"library-source/html5-games/tgo-bullseye-archery.html","title":"Bullseye Archery","kind":"original","version":"fd1d4dd9ebab8","files":["/library-source/html5-games/tgo-bullseye-archery.html","/assets/covers/arcade/tgo-bullseye-archery.svg"],"bytes":2085},
    {"id":"library-source/html5-games/tgo-alpine-slalom.html","title":"Alpine Slalom","kind":"original","version":"f78e26240b010","files":["/library-source/html5-games/tgo-alpine-slalom.html","/assets/covers/arcade/tgo-alpine-slalom.svg"],"bytes":2396},
    {"id":"library-source/html5-games/tgo-nitro-drag.html","title":"Nitro Drag","kind":"original","version":"f83be5b15c749","files":["/library-source/html5-games/tgo-nitro-drag.html","/assets/covers/arcade/tgo-nitro-drag.svg"],"bytes":2384},
    {"id":"library-source/html5-games/tgo-mancala.html","title":"Mancala","kind":"original","version":"f645177cadced","files":["/library-source/html5-games/tgo-mancala.html","/assets/covers/arcade/tgo-mancala.svg"],"bytes":3132}
  ];

  const GAMES = Object.freeze(OFFLINE_GAMES.map(game => Object.freeze({
    id: game.id,
    title: game.title,
    kind: game.kind,
    version: game.version,
    bytes: game.bytes,
    files: Object.freeze(game.files.slice())
  })));
  const BY_ID = new Map(GAMES.map(game => [game.id, game]));
  const SHELL_SET = new Set(SHELL_FILES);
  const ALLOWED = new Set(SHELL_FILES);
  for (const game of GAMES) for (const file of game.files) ALLOWED.add(file);

  function formatBytes(bytes) {
    const value = Math.max(0, Math.floor(Number(bytes) || 0));
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10240 ? 1 : 0)} KB`;
    return `${(value / (1024 * 1024)).toFixed(value < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  }
  function safeCachePart(text) {
    const value = String(text ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
    return value || "item";
  }
  function cacheNameFor(id, version) {
    return `${GAME_CACHE_PREFIX}${safeCachePart(id)}-v${safeCachePart(version)}`;
  }
  function stageCacheName(id, version) {
    return `${STAGE_CACHE_PREFIX}${safeCachePart(id)}-v${safeCachePart(version)}`;
  }
  function shellCacheName(version = SHELL_VERSION) {
    return `${SHELL_CACHE_PREFIX}${safeCachePart(version)}`;
  }
  function isValidVersion(value) {
    return typeof value === "string" && value.length > 0 && value.length <= MAX_VERSION_LENGTH && /^[A-Za-z0-9._-]+$/.test(value);
  }
  function cleanPath(value) {
    if (typeof value !== "string" || !value.startsWith("/") || value.length > 300) return null;
    if (/[\s\\?#%]/.test(value) || value.includes("//")) return null;
    const parts = value.split("/").slice(1);
    for (const part of parts) if (!part || part === "." || part === "..") return null;
    return value;
  }
  /* True only for an allowlisted first-party path. Query strings, hashes,
     encoded tricks, parent folders, proxy paths and other origins fail. */
  function isTrustedResource(path) {
    const clean = cleanPath(path);
    return Boolean(clean && ALLOWED.has(clean));
  }
  function isTrustedGameFile(game, path) {
    return Boolean(game && Array.isArray(game.files) && game.files.includes(path) && isTrustedResource(path));
  }
  function gameById(id) {
    return BY_ID.get(id) || null;
  }
  function listGames() {
    return GAMES;
  }
  function kindLabel(kind) {
    return KIND_LABELS[kind] || "TurboGames original";
  }
  function sameFileSet(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    const set = new Set(a);
    return b.every(item => set.has(item));
  }
  function compareVersions(a, b) {
    const left = String(a ?? "").split(/[^0-9A-Za-z]+/).filter(Boolean);
    const right = String(b ?? "").split(/[^0-9A-Za-z]+/).filter(Boolean);
    const length = Math.max(left.length, right.length);
    for (let index = 0; index < length; index += 1) {
      const l = left[index] ?? "0";
      const r = right[index] ?? "0";
      const ln = /^\d+$/.test(l) ? Number(l) : NaN;
      const rn = /^\d+$/.test(r) ? Number(r) : NaN;
      if (Number.isFinite(ln) && Number.isFinite(rn)) {
        if (ln !== rn) return ln < rn ? -1 : 1;
      } else if (l !== r) return l < r ? -1 : 1;
    }
    return 0;
  }
  /* available: no offline copy. ready: copy matches the current release.
     update: copy is older, incomplete or points at a different cache. */
  function installedStatus(game, entry) {
    if (!game) return "available";
    if (!entry || typeof entry !== "object" || typeof entry.version !== "string") return "available";
    if (entry.cache !== cacheNameFor(game.id, entry.version)) return "update";
    if (entry.id !== game.id) return "update";
    const paths = Array.isArray(entry.files) ? entry.files.map(file => file && file.path) : [];
    if (!sameFileSet(paths, game.files)) return "update";
    /* Versions are content fingerprints. Any different version means the
       offline copy is not the current release, even when its file list is
       the same. */
    return entry.version === game.version ? "ready" : "update";
  }
  function makeInstalledEntry(game, fileList, now, previous) {
    if (!game) return null;
    const files = [];
    let total = 0;
    for (const file of Array.isArray(fileList) ? fileList : []) {
      const path = cleanPath(file && file.path);
      if (!path || !isTrustedGameFile(game, path)) return null;
      const bytes = Math.max(0, Math.floor(Number(file.bytes) || 0));
      if (bytes > MAX_FILE_BYTES) return null;
      files.push({ path, bytes });
      total += bytes;
    }
    const paths = files.map(file => file.path);
    if (!sameFileSet(paths, game.files)) return null;
    const stamp = Math.max(0, Math.floor(Number(now) || Date.now()));
    return {
      id: game.id, version: game.version, cache: cacheNameFor(game.id, game.version),
      files, bytes: total,
      installedAt: previous && Number.isFinite(previous.installedAt) ? previous.installedAt : stamp,
      updatedAt: stamp
    };
  }
  function normalizeGameEntry(raw, game) {
    if (!raw || typeof raw !== "object" || !game || raw.id !== game.id) return null;
    if (!isValidVersion(raw.version)) return null;
    const cache = cacheNameFor(game.id, raw.version);
    if (raw.cache !== cache) return null;
    const files = [];
    let total = 0;
    for (const file of Array.isArray(raw.files) ? raw.files.slice(0, 64) : []) {
      if (!file || typeof file !== "object") return null;
      const path = cleanPath(file.path);
      if (!path || !isTrustedGameFile(game, path)) return null;
      const bytes = Math.max(0, Math.floor(Number(file.bytes) || 0));
      if (!Number.isFinite(bytes) || bytes > MAX_FILE_BYTES) return null;
      files.push({ path, bytes });
      total += bytes;
    }
    if (!sameFileSet(files.map(file => file.path), game.files)) return null;
    const stamp = Number.isFinite(raw.installedAt) ? Math.max(0, Math.floor(raw.installedAt)) : 0;
    return {
      id: game.id, version: raw.version, cache, files, bytes: total,
      installedAt: stamp || (Number.isFinite(raw.updatedAt) ? Math.floor(raw.updatedAt) : 0),
      updatedAt: Number.isFinite(raw.updatedAt) ? Math.max(0, Math.floor(raw.updatedAt)) : (stamp || 0)
    };
  }
  function normalizeRegistry(raw) {
    const registry = { version: 1, games: {} };
    if (!raw || typeof raw !== "object" || !raw.games || typeof raw.games !== "object") return registry;
    for (const id of Object.keys(raw.games).slice(0, 500)) {
      const game = BY_ID.get(id);
      if (!game) continue;
      const entry = normalizeGameEntry(raw.games[id], game);
      if (entry) registry.games[id] = entry;
    }
    return registry;
  }
  function normalizeShell(raw) {
    if (!raw || typeof raw !== "object" || !isValidVersion(raw.version)) return null;
    const cache = shellCacheName(raw.version);
    if (raw.cache !== cache) return null;
    const files = [];
    let total = 0;
    for (const file of Array.isArray(raw.files) ? raw.files.slice(0, SHELL_FILES.length + 8) : []) {
      if (!file || typeof file !== "object") return null;
      const path = cleanPath(file.path);
      if (!path || !SHELL_SET.has(path)) return null;
      const bytes = Math.max(0, Math.floor(Number(file.bytes) || 0));
      if (!Number.isFinite(bytes) || bytes > MAX_FILE_BYTES) return null;
      files.push({ path, bytes });
      total += bytes;
    }
    if (!files.length) return null;
    return {
      version: raw.version, cache, files, bytes: total,
      savedAt: Number.isFinite(raw.savedAt) ? Math.max(0, Math.floor(raw.savedAt)) : 0
    };
  }
  /* A release manifest can only change version and size for an already
     allowlisted game. New paths need a new page and service worker release. */
  function targetGame(game, release) {
    if (!game || !release || typeof release !== "object") return game || null;
    if (release.id !== game.id || !isValidVersion(release.version)) return null;
    if (!Array.isArray(release.files) || !sameFileSet(release.files, game.files)) return null;
    for (const file of release.files) if (!isTrustedGameFile(game, file)) return null;
    const bytes = Math.max(0, Math.floor(Number(release.bytes) || 0));
    if (!Number.isFinite(bytes) || bytes > MAX_FILE_BYTES * 8) return null;
    return { id: game.id, title: game.title, kind: game.kind, version: release.version, bytes, files: game.files.slice() };
  }
  function normalizeManifest(raw) {
    const clean = { version: 1, shell: "", games: {} };
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.version !== 1) return clean;
    if (isValidVersion(raw.shell)) clean.shell = raw.shell;
    if (!Array.isArray(raw.games)) return clean;
    for (const item of raw.games.slice(0, 500)) {
      if (!item || typeof item !== "object") continue;
      const game = BY_ID.get(item.id);
      if (!game) continue;
      const target = targetGame(game, { id: item.id, version: item.version, bytes: item.bytes, files: item.files });
      if (target) clean.games[game.id] = { version: target.version, bytes: target.bytes, files: target.files };
    }
    return clean;
  }
  /* Download batch plan: all missing games and all outdated copies, with
     exact byte estimates. Registry entries are validated first. */
  function downloadPlan(games, registry) {
    const entries = registry && registry.games ? registry.games : {};
    const list = Array.isArray(games) ? games : GAMES;
    const missing = [], updates = [];
    let missingBytes = 0, updateBytes = 0;
    for (const game of list) {
      if (!game) continue;
      const status = installedStatus(game, entries[game.id] || null);
      if (status === "available") { missing.push(game.id); missingBytes += game.bytes; }
      else if (status === "update") { updates.push(game.id); updateBytes += game.bytes; }
    }
    return { missing, updates, missingBytes, updateBytes, totalBytes: missingBytes + updateBytes };
  }
  /* Saved game progress stays in the parent's per-game save record. This
     extracts real best scores that the first-party games wrote there. */
  function extractGameScore(gameId, rawSave) {
    let save = rawSave;
    if (typeof save === "string") { try { save = JSON.parse(save); } catch { return null; } }
    if (!save || typeof save !== "object" || Array.isArray(save)) return null;
    let best = 0, label = "Best score";
    const readNumber = value => {
      if (typeof value === "number" && Number.isFinite(value)) return value;
      if (typeof value === "string" && /^\s*\d+(?:\.\d+)?\s*$/.test(value)) return Number(value);
      return NaN;
    };
    const readJson = value => {
      if (typeof value !== "string") return value;
      try { return JSON.parse(value); } catch { return value; }
    };
    const offer = (value, source) => {
      const number = readNumber(value);
      if (Number.isFinite(number) && number > best && number <= 1e12) best = number;
    };
    for (const [key, rawValue] of Object.entries(save).slice(0, 2000)) {
      if (typeof rawValue !== "string" || rawValue.length > 2 * 1024 * 1024) continue;
      const value = readJson(rawValue);
      if (typeof key === "string" && key.startsWith("turbo-original-stats:")) {
        if (value && typeof value === "object" && !Array.isArray(value)) offer(value.bestScore);
        continue;
      }
      if (typeof key === "string" && key.startsWith("turbo-original-best:")) { offer(value); continue; }
      const shortKey = typeof key === "string" && gameId && key.startsWith(gameId + ":") ? key.slice(gameId.length + 1) : key;
      if (typeof shortKey !== "string") continue;
      if (/^(?:best|high)[-_ ]?score$|^highscore$|^hiscore$/i.test(shortKey)) { offer(value); continue; }
      if (/^(?:score|bestpoints|topscore)$/i.test(shortKey)) { offer(value); continue; }
      if (Array.isArray(value)) {
        for (const entry of value.slice(0, 100)) {
          if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
          for (const field of ["bestScore", "highScore", "highscore", "score", "points"]) {
            if (Object.prototype.hasOwnProperty.call(entry, field)) offer(entry[field]);
          }
        }
        continue;
      }
      if (value && typeof value === "object" && !Array.isArray(value)) {
        if (/best|high|record|stats/i.test(shortKey)) {
          const recordLike = /record/i.test(shortKey);
          const fields = recordLike ? ["bestScore", "highScore", "highscore"] : ["bestScore", "highScore", "highscore", "best", "score", "points"];
          for (const field of fields) {
            if (Object.prototype.hasOwnProperty.call(value, field)) offer(value[field]);
          }
        }
      }
    }
    if (best <= 0) return null;
    return { score: Math.floor(best), label };
  }
  function normalizeQueue(raw, knownIds) {
    const known = new Set(Array.isArray(knownIds) ? knownIds : GAMES.map(game => game.id));
    const result = [];
    const seen = new Set();
    if (!Array.isArray(raw)) return result;
    for (const item of raw.slice(0, 500)) {
      if (!item || typeof item !== "object") continue;
      const id = typeof item.id === "string" ? item.id : "";
      if (!known.has(id) || seen.has(id)) continue;
      seen.add(id);
      const action = item.action === "update" ? "update" : "download";
      let state = ["queued", "paused", "failed"].includes(item.state) ? item.state : "paused";
      let reason = typeof item.reason === "string" ? item.reason.slice(0, 40) : "";
      if (["running", "downloading", "verifying"].includes(item.state)) { state = "paused"; reason = "interrupted"; }
      const addedAt = Number.isFinite(Number(item.addedAt)) ? Math.max(0, Math.floor(Number(item.addedAt))) : 0;
      const updatedAt = Number.isFinite(Number(item.updatedAt)) ? Math.max(0, Math.floor(Number(item.updatedAt))) : addedAt;
      const percent = Math.max(0, Math.min(100, Math.round(Number(item.percent) || 0)));
      const bytes = Math.max(0, Math.floor(Number(item.bytes) || 0));
      const totalBytes = Math.max(0, Math.floor(Number(item.totalBytes) || 0));
      result.push({
        id, action, state, reason,
        error: typeof item.error === "string" ? item.error.slice(0, 180) : "",
        addedAt, updatedAt: Math.max(addedAt, updatedAt),
        attempts: Math.max(0, Math.min(20, Math.floor(Number(item.attempts) || 0))),
        percent, bytes, totalBytes
      });
    }
    return result;
  }
  function normalizeScores(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [id, item] of Object.entries(raw).slice(0, 500)) {
      if (!BY_ID.has(id) || !item || typeof item !== "object") continue;
      const score = Math.floor(Number(item.score));
      if (!Number.isFinite(score) || score <= 0 || score > 1e12) continue;
      out[id] = {
        score,
        label: typeof item.label === "string" ? item.label.slice(0, 40) : "Best score",
        at: Number.isFinite(Number(item.at)) ? Math.max(0, Math.floor(Number(item.at))) : 0,
        offline: item.offline === true
      };
    }
    return out;
  }
  function normalizeOfflineMetrics(raw) {
    const out = { everInstalled: {}, offlinePlays: 0, offlineScores: {}, offlineSyncs: 0 };
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    if (raw.everInstalled && typeof raw.everInstalled === "object" && !Array.isArray(raw.everInstalled)) {
      for (const id of Object.keys(raw.everInstalled).slice(0, 500)) if (BY_ID.has(id)) out.everInstalled[id] = true;
    }
    out.offlinePlays = Math.max(0, Math.min(1000000, Math.floor(Number(raw.offlinePlays) || 0)));
    out.offlineSyncs = Math.max(0, Math.min(100000, Math.floor(Number(raw.offlineSyncs) || 0)));
    if (raw.offlineScores && typeof raw.offlineScores === "object" && !Array.isArray(raw.offlineScores)) {
      for (const [id, at] of Object.entries(raw.offlineScores).slice(0, 500)) {
        if (BY_ID.has(id) && Number.isFinite(Number(at))) out.offlineScores[id] = Math.max(0, Math.floor(Number(at)));
      }
    }
    return out;
  }
  function normalizeJournal(raw) {
    const out = { pending: {}, pendingPlay: false, lastSync: 0 };
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    out.pendingPlay = raw.pendingPlay === true;
    out.lastSync = Number.isFinite(Number(raw.lastSync)) ? Math.max(0, Math.floor(Number(raw.lastSync))) : 0;
    if (raw.pending && typeof raw.pending === "object" && !Array.isArray(raw.pending)) {
      for (const [id, entry] of Object.entries(raw.pending).slice(0, 500)) {
        if (!BY_ID.has(id)) continue;
        const at = Number.isFinite(Number(entry && entry.at)) ? Math.max(0, Math.floor(Number(entry.at))) : 0;
        out.pending[id] = { at, reason: typeof entry?.reason === "string" ? entry.reason.slice(0, 40) : "save" };
      }
    }
    return out;
  }
  function storageStatus(estimate, pendingBytes = 0) {
    const usage = Math.max(0, Math.floor(Number(estimate && estimate.usage) || 0));
    const quota = Math.max(0, Math.floor(Number(estimate && estimate.quota) || 0));
    const free = quota > 0 ? Math.max(0, quota - usage) : null;
    const ratio = quota > 0 ? Math.min(1, usage / quota) : 0;
    const needed = Math.max(0, Math.floor(Number(pendingBytes) || 0));
    const margin = 64 * 1024;
    return {
      usage, quota, free, ratio,
      low: quota > 0 && (ratio >= 0.85 || free < 8 * 1024 * 1024),
      canFit: free === null ? true : free >= needed + margin
    };
  }
  function summarizeStorage(registry, shell) {
    const clean = registry && registry.games ? registry : normalizeRegistry(registry);
    let installedCount = 0, gameBytes = 0;
    const updates = [];
    for (const [id, entry] of Object.entries(clean.games)) {
      const game = BY_ID.get(id);
      if (!game) continue;
      installedCount += 1;
      gameBytes += entry.bytes;
      if (installedStatus(game, entry) === "update") updates.push(id);
    }
    const shellClean = normalizeShell(shell);
    const shellBytes = shellClean ? shellClean.bytes : 0;
    return {
      installedCount, updates, gameBytes, shellBytes, totalBytes: gameBytes + shellBytes,
      shellVersion: shellClean ? shellClean.version : ""
    };
  }

  return Object.freeze({
    SHELL_VERSION, REGISTRY_CACHE, REGISTRY_KEYS, GAME_CACHE_PREFIX, STAGE_CACHE_PREFIX, SHELL_CACHE_PREFIX,
    MAX_VERSION_LENGTH, MAX_FILE_BYTES, SHELL_FILES, GAMES, KIND_LABELS,
    formatBytes, safeCachePart, cacheNameFor, stageCacheName, shellCacheName, isValidVersion,
    isTrustedResource, isTrustedGameFile, gameById, listGames, kindLabel, sameFileSet,
    compareVersions, installedStatus, makeInstalledEntry, normalizeGameEntry,
    normalizeRegistry, normalizeShell, summarizeStorage,
    targetGame, normalizeManifest, downloadPlan, extractGameScore, normalizeQueue,
    normalizeScores, normalizeOfflineMetrics, normalizeJournal, storageStatus
  });
});
