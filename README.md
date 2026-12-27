# TurboGames

## TurboGames Plus

`upgrade.js`, `upgrade.css`, `profile-core.js`, `passport-core.js`, `offline-core.js`, `offline.css`, `sw.js`, `manifest.webmanifest`, `proxy-destinations.js` and `api/proxy.js` add a second layer of features without changing the catalog, saves, favorites, recent history or the player:

- **Collections:** create, rename and delete playlists, add games from any card or the player, shuffle play, and share a collection with a `?list=` link. All data stays in this browser.
- **Discovery:** a daily pick with a play streak, Continue playing, Recommended for you, Trending now, and a Play with friends shelf with All / Online / Same device / Co-op filters. The Surprise me picker works from the hero, ribbon, catalog, Hub or the `R` key.
- **Search and filters:** live search suggestions with keyboard navigation, plus More filters (players, where a game runs, download size and platform) that combine with the existing tabs, genres and search. Sort by Most played by you, Newest first or Shuffle.
- **Stats and achievements:** play count, playtime, a 7-day chart, most-played titles and 77 achievements (including six offline achievements and ten new arcade milestones) stay in local storage. Open a game to start tracking.
- **Arcade Passport:** optional, free progression with XP, levels, level progress bars, daily missions, weekly missions, level rewards, badges, trophies, profile frames, theme accents, player titles, completion percentages and personal milestones. Rewards use a claim ledger so they never pay twice. Game launches and active playtime give a small capped XP amount. The Passport is part of backup, import and recovery, and reward sounds can be switched off.
- **My Arcade and local profiles:** `profile-core.js` keeps up to 12 separate local profiles on one device, with no account and no server. The default profile keeps the existing `turbogames:` keys so old data, tests and backups stay valid; other profiles use `turbogames:p:<id>:` keys, so favorites, recent history, saves, records, collections, notes, stats, achievements, Arcade Passport progress, challenge and party history, Workshop levels, offline scores and My Arcade settings stay separate. My Arcade opens from the header dashboard icon, the footer, the Hub card, the `M` key or `?panel=arcade`. It shows 18 reorderable and hideable sections: Continue playing, Recently played, Favorite games, Personal collections, XP & level, Recently unlocked achievements, Daily & weekly challenges, Personal high scores, Most-played games, Favorite game categories, Playtime statistics, Seven-day & monthly activity, Completed games, Unfinished games with progress, Recommended for you, Offline games, Saved challenge links, and Game notes & ratings. Each section uses stored data only: completed games need an explicit completion achievement, unfinished games need a saved record, high scores need a stored best score, and recommendations exclude played games; new profiles show honest empty states. The profile editor changes name, line avatar and color, applies unlocked cosmetic frames and titles, and picks up to 3 unlocked achievements for the showcase. Profiles can be exported one at a time or all together as safe JSON files. Import always creates a new profile and never overwrites the current player; Undo removes the imported profile and restores the previous one. Library backup and recovery include the My Arcade layout, showcase and saved challenge links. Device settings such as the theme, performance preset, proxy, touch layout and offline downloads stay shared. Run `node --test tools/profile-core.test.cjs` for profile keys, export/import and recovery rules, and `node tools/my-arcade-check.cjs` for real play, profile switching, refresh, export/import/undo, backup, recovery, completed-game fixture and mobile checks.
- **Personalization:** eight color themes, a custom accent color, comfortable or compact grid, smooth or calm motion, background glow, Discover or Library first layout, and homepage section order and hiding. The look is applied before first paint.
- **Performance Center:** the Hub card, footer button or `?panel=performance` opens presets (Balanced, High Performance, Battery Saver, Ultra Low and custom) with 12 settings: animations, background effects, particles, image quality, reduced motion, game preloading, data saver, memory caching, frame limit, game graphics, background pause and audio performance. A movable overlay shows measured FPS, frame time, page and game load times, and JS heap memory only when the browser reports it. The benchmark measures real frame timing and browser-provided facts; it never invents missing CPU, memory or network facts. Settings apply before first paint, save in `localStorage`, migrate older Themes preferences, and reach supported original arcade games (frame cap, canvas resolution, particle limits and background pause). Games without support keep their normal behaviour.
- **Save Manager:** the Hub card, footer Saves button or `?panel=saves` opens a local Save Manager for browser-bridge game saves (Godot user files, TurboGames originals and arcade originals). It lists saved games with last played and last saved dates and sizes, make manual checkpoints (up to 8 per game, 2 MB total) and 3 Save Manager slots per game, exports/imports single game saves and full library backups (version 4 includes a `saves` section), shows restore previews and compatibility notes, keeps 3 automatic recovery points before imports, restores and deletes, summarizes storage use, quarantines damaged data and keeps raw copies. Older version 1–3 backups import as before and leave current game saves untouched. Emulator battery saves and save states and Eaglercraft 26.2 native IndexedDB worlds are not included.
- **Offline Games:** the topbar Online / Offline / Syncing pill, footer Offline button, Hub card or `?panel=offline` opens the Offline Games panel. It lists 72 self-contained first-party originals (22 arcade originals, Little Match, Orbit Breaker and 48 `tgo-` originals) with per-game size estimates, search, a dedicated offline library, Download all compatible games, a sequential download queue, pause and resume with partial-file reuse, failure recovery with Retry, storage management (usage bar, low-space warning, persistent storage request, clear unfinished downloads and Remove all downloads), individual update notifications with Update all, automatic outdated and damaged-file detection with Repair, offline high scores, six offline achievements and offline home search. The page switches to the offline library when internet is unavailable. Saves, high scores and achievements stay in local storage and sync when the connection returns; removing a download or all downloads never deletes game progress. A versioned service worker (`sw.js`) caches only allowlisted first-party files from this origin, in versioned caches built by `offline-core.js`, and every game release uses a content fingerprint. It never caches proxy or API responses, third-party ROMs, emulator or Flash files, third-party games, credentials or personal data. New downloads and updates save to a staging cache first; paused, failed or interrupted jobs keep their staged files, the working copy stays intact until every new file is saved and checked, and old files are deleted only after the new registry entry is written. The worker imports rules with a versioned URL, loads shell and navigation requests network-first, bypasses unknown future paths, and installs and validates the new shell before taking over; an open tab shows a Reload now notice when new app files are ready. Run `node --test tools/offline-core.test.cjs` for allowlist, fingerprint, manifest, queue, score and storage rules; `node tools/build-offline-manifest.cjs --check` verifies the release manifest; `node tools/offline-upgrade-check.cjs` runs queue, pause/resume, failure, update, repair, low-storage, reconnect and worker-handoff browser checks against a local fault-injection server; and `node tools/offline-boot-check.cjs` downloads all 72 games and boots each one after closing the site and cutting the network. Browser checks use headless Chromium with browser-emulated offline mode, not physical devices. After changing a game file or shell file, run `node tools/build-offline-manifest.cjs` and bump `SHELL_VERSION` in `offline-core.js` together with `SW_VERSION` in `sw.js`.
- **Turbo Hub, backup and shortcuts:** the header Hub button opens every tool, exports or imports a JSON backup, and lists keyboard shortcuts.
- **Proxies:** the footer, ribbon and Hub open a dedicated Proxies panel. The `/api/proxy` Vercel function relays only approved HTTPS game-resource hosts from `proxy-destinations.js`. It allows GET and HEAD only, keeps no credentials or cookies, follows safe redirects only (including Bitbucket raw files for BB CDN builds), blocks private-network hosts and active file types, limits file size, time and request rate, sends `nosniff`, sandbox CSP and no-store on errors, and returns 403 for other hosts. Sandboxed game frames send cross-site `Sec-Fetch-Site`, so cross-site subresource modes (`script`, `style`, `image`, `font`, `media`, `empty`) with no foreign `Origin` or `Referer` are allowed; documents, navigations and other sites stay blocked. The panel shows gateway status, routing state, the next automatic check, a per-destination status (`Working` only after a real file read is verified), response times, last success time, typed load counts, copyable diagnostic report, troubleshooting, a URL checker and mobile controls. Tests use a real ranged GET that checks status, MIME type and file bytes; the client reuses saved destination results for 10 minutes, the gateway caches probe results for 30 seconds, and failed tests or fallbacks start visible retry cooldowns. Gateway metadata is revalidated automatically before it goes stale: a healthy check refreshes every 5 minutes, a failed check retries with backoff from 30 seconds up to 2 minutes (honoring `Retry-After`), and `online`, `offline`, `visibilitychange`, `focus` and game start trigger checks when needed. Routing pauses clearly when the gateway check is due, stale, offline, checking or unavailable; the player and Proxies panel show the pause and recover automatically, and a game started during a pause loads directly with a restart notice after recovery. Routing preference and results are saved in `localStorage`. When routing is on, approved classic `script`, `link`, `img`, `media` and `source` resources load through the gateway; a failed proxied script writes its direct script once at the same parser position (preserving order), and failed styles/media restore their direct address. Successful proxy loads are counted once per resource by type (`script`, `style`, `image`, `audio`, `video`, `font`, `other`), with duplicate bootstrap events ignored. Deferred, module, async, nomodule scripts, local games and same-origin storage games stay direct. When the gateway is offline or its state is stale, games load directly. Run `node --test tools/proxy-core.test.cjs tools/proxy-gateway.test.cjs` for client-rule, URL, state, probe, redirect, security-header, oversize, timeout, rate-limit and cross-site policy checks against local fixtures.

Run `node tools/dev-server.cjs` to serve the site and the proxy locally on port 3000. The existing catalog tools and tests are unchanged. `api/proxy.js` is deployed by Vercel from the `api` folder; no build step or new account is needed.

TurboGames is a static, searchable library with **3,179 games and apps**, square cover images, category tabs, and an isolated fullscreen player. No package install or build step is needed.

[Realmz.io](https://turbogames.vercel.app/?play=realmz-io) has a local, script-free introduction and a link to the official multiplayer game by FuturePear Studios. The link opens in a separate tab so the game can run on its own site. Saved, Recent and shared links point back to its TurboGames page. Test with `node tools/official-launch-check.cjs` and set `TURBO_CHECK_PUBLISHER=1` to include the live site handoff.

**Online** cards point to a game that opens in its own tab. Bridge Race and both original Bank Robbery listings open on CrazyGames, Dreadhead Parkour, Monkey Mart and Ant Art Tycoon open on Poki, Thirty Dollar Website opens the original soundboard, and Cell to Singularity opens on its developer’s site. The Tank Trouble card opens the current browser edition because its Flash file is unavailable. IntelliSphere opens the browser build on stylemistake’s itch.io page. Granny Online opens Granny vs Grandpa Online on Yandex Games after the old Unity file host disappeared. YoHoHo.io links to its own site, Make Sure It’s Closed to the creator’s itch.io page and the Prismarine client to its project site. TurboGames keeps the same catalog links, Saved and Recent. Game progress on another site belongs to that site. BFDI Branches has a separately labeled desktop demo because its browser files are unavailable.

Run `node tools/online-launch-check.cjs` to check the pages and external destinations. Run `node tools/official-launch-check.cjs` for the Realmz.io link, library controls and sandbox. Run `node tools/multiplayer-links-check.cjs` for the seven online games in New games, with `TURBO_CHECK_PUBLISHER=1` to open each destination from a touch screen. All three commands use the local site on port 8002 by default or `TURBO_TEST_URL` for a hosted release.

## Ten new arcade originals

Ten more self-contained original games are listed under New games and in their genre tabs. Each has an original illustrated SVG cover, keyboard and touch controls, pause and restart through the shared arcade shell, saved Sound and Music settings, local progress or bests, its own procedural music and sound effects, and an Arcade Passport achievement. All ten work offline in the Offline Games panel.

* **Neon Drift Championship** has three top-down circuits, drift physics, saved ghost laps, credits and nine garage upgrades. Hold Up or W for gas, steer with Left/Right or A/D, and hold Space to drift. Touch players hold GAS, steer and DRIFT together.
* **Sky Courier** has nine delivery contracts with wind, hazards, fuel cans and narrow runways. Hold Up or W to climb and Down or S to dive. Land gently on the orange strip for up to three stars.
* **Tower Fortress** has three fortresses with twelve waves each, three tower types and branching specialist upgrades. Tap a pad, build Bolt, Frost or Cannon towers, pick Path A or Path B, then send the next wave.
* **Island Architect** is a relaxing three-island building game with resources, timed production, five building actions and water reclamation. Select a tile and build a Cabin, Sawmill, Quarry or Farm, or reclaim water to grow the island.
* **Gravity Switch** has twelve physics platform levels. Move, jump and flip gravity to collect shards, avoid spikes and reach each portal. Keyboard: Space or Up to jump, Shift or G to flip. Touch: hold Left/Right and tap Jump or Flip.
* **Circuit Builder** has 36 generated circuit boards. Draw wires from power sources to every bulb, branch paths within the wire budget, and use Undo, Hint, Erase or Reset. Hints guarantee every level stays solvable.
* **Turbo Table Tennis** has three computer opponents and local two-player matches, with spin, angled returns and win-by-two scoring to seven. Player 1 uses W/S, Player 2 uses Up/Down, and Space or Enter serves. Touch players drag each half of the table.
* **Space Salvage** has three unlockable sectors with inertial flight, oxygen timers, hull hazards, cargo banking and four upgrade tracks. Thrust with WASD or arrows, or drag on the canvas. Dock at the station to bank cargo.
* **Dungeon Forge** is a seeded procedural dungeon adventure with enemies, weapon and stat boons, saved runs, permanent Forge upgrades and boss fights every third floor. Move with WASD or arrows or drag, and press Space or J or tap Attack.
* **Turbo Arena** has four original fighters, Shield, Rapid and Speed power-ups, and three modes: Star Rush, Ring Out and Ball Blitz. Play against the CPU or with two local players using keyboard or split touch controls.

Run `node --test tools/neon-drift-championship.test.cjs tools/sky-courier.test.cjs tools/tower-fortress.test.cjs tools/island-architect.test.cjs tools/gravity-switch.test.cjs tools/circuit-builder.test.cjs tools/turbo-table-tennis.test.cjs tools/space-salvage.test.cjs tools/dungeon-forge.test.cjs tools/turbo-arena.test.cjs` for the game rules. Run `node tools/new-arcade-games-check.cjs` for the browser checks inside the real catalog and isolated player.

## New games

[New games](https://turbogames.vercel.app/?view=new) includes seven online multiplayer titles, Slope on Y8, two creative sandboxes and nine local arcade games with no remote dependencies. Each local game supports touch and keyboard, pause, mute and per-game progress. Press P to pause and resume.

* **Sandspiel** and **Orb.Farm** open the original simulations in a new tab. Draw with falling sand and water or grow an aquatic ecosystem.
* **Online multiplayer** includes Realmz.io, Bonk.io, skribbl.io, Splix.io, GoBattle.io, Hexanaut.io and Gartic.io. Each entry shows a local cover and a button to the game’s own site.
* **Slope** opens on Y8 and can be played as a guest. The existing **Slope Plus** listing opens the creator’s edition on itch.io. Use A and D or the arrow keys in either version.
* **Coastline Rally** has three top-down time trials. Hold Up or W for gas and use Left and Right or A and D to steer. Release the gas to slow down. Touch players can hold Gas and either arrow together. Each course keeps its own best time and ghost car.
* **Gravity Garden** has 12 spaceflight puzzles and a sandbox with three starting skies. Aim by dragging or use the arrows, then launch with Space. In the sandbox, tap to add an orbiting body or drag to give it speed. Solar Sandbox remains listed with a separate link to try Gravity Garden.
* **Luma Relay** has 15 co-op platform stages. Collect the three sparks and bring both robots to their matching beacons. Play solo with the arrows and E to switch pilots, or share a keyboard using A W D and the arrows. Touch players can use both sets of buttons at once. Press H or tap the question mark for stage hints. The game remembers your stage and best times for solo and co-op.
* **Beat Harbor** has three original tracks with 198 notes. Tap the lanes, use D F J K or press the arrow keys. Hold long notes until their tails pass the line. The Timing menu adjusts input latency. Each song keeps its own best score, accuracy and streak.
* **Stack Shift** has a timed 20-floor sprint and an endless tower. Tap, press Space or use the down arrow to drop a floor. Three perfect drops repair the narrow side. Each speed saves its own endless tower and records.
* **Pocket Putt** has 18 holes across three courses. Pull back and release to putt, or use the arrow keys for angle and power and Space to shoot. H suggests a shot and Z undoes one. The scorecard, current ball position and completed holes survive a reload.
* **Pulsar Hockey** supports a solo opponent and local two-player matches. Use WASD and the arrow keys or drag each side of the table independently. The first player to five wins.
* **Skyline Sprint** has three time trials. Use the arrows or drag to steer, collect charge and boost through the next gate. The game saves the best time on each course.
* **Glow Circuit** has 36 levels. Tap tiles or use the arrow keys and Space to connect all lights. H provides a hint and Z undoes a move. The game resumes your current board.

Use `node --test tools/arcade-games.test.cjs tools/luma-relay.test.cjs tools/gravity-garden.test.cjs tools/coastline-rally.test.cjs` to test game rules, saves and routes through every Luma Relay stage. Run `node tools/coastline-rally-check.cjs` to complete a lap, race a ghost and test two-finger steering. Run `node tools/gravity-garden-check.cjs` to fly two missions, rotate the phone and reload a saved sandbox. Run `node tools/luma-relay-check.cjs` for the two-player keyboard and touch tests. With the site running locally, `node tools/local-arcade-check.cjs` checks controls inside the player. `node tools/beat-harbor-check.cjs` plays a complete song, verifies score persistence after a reload and checks touch timing in portrait and landscape.

[Multiplayer](https://turbogames.vercel.app/?genre=multiplayer) groups online games and local matches on one device. On a phone, open Filters to select it. Type `online`, `local` or `co-op` to narrow the list. The catalog uses explicit multiplayer tags so a title ending in .io alone does not qualify.

## Reliability and loading

Kart Bros runs Quick Play in the site player. Use the arrow keys or WASD to steer and Space to use a power-up. On a phone, drag left or right on the track to steer. Its four build files download together with progress and a retry for an interrupted part. Publisher-specific tags run only on the publisher’s domain. Run `node tools/split-unity-check.cjs clkartbros` to check the launcher.

In Mari0, use A and D to move, Space to jump and Shift to run. Select two players with the right arrow before pressing Enter. The second player uses the arrow keys, J to jump and K to run when no controller is connected. On a touchscreen, use Start and the on-screen controls, then tap the level to place a portal. Run `node tools/mari0-check.cjs` for real two-player and phone input checks.

Melee opens the web port in a separate tab. It requires WebGPU and your own US 1.02 disc image in ISO or GCM format.

Run `node tools/basketball-stars-check.cjs` for a full local two-player match from the catalog. It checks the final score, follows Next to team selection, starts another match and waits for the new clock to run. Set `TURBO_RETURN_TO_MENU=1` to check the Back button instead. Use `TURBO_TEST_URL` to choose a test site and `TURBO_ARTIFACT_DIR` for screenshots.

Opening a game starts the page and its shared support downloads together. For embedded games, the player keeps the local storage scripts in memory for this tab. The catalog build also identifies the shared download helper and the local arcade games’ styles and controls. Only same-origin assets with the expected content type are reused, and code runs inside each isolated frame with that game’s own saves. If the save bridge fails to load, the player offers a retry before play begins.

All split-file loaders share `vendor/games/source-recovery.js`: multipart EmulatorJS, split Unity, Godot and GameMaker builds, Leaf Blower Revolution, and custom fetch-based `.partN` launchers. A temporary status (408, 425, 429, 500, 502, 503 or 504), connection drop or slow response gets up to four bounded attempts per source with backoff, jitter and `Retry-After`; a rate-limit wait longer than 30 seconds is reported instead of sleeping silently. Downloads resume with byte ranges when the host allows them, while raw GitHub parts restart only that part. The helper rejects empty, oversized, HTML, wrongly sized and wrong-archive files, uses an approved identical alternate only for pinned jsDelivr and raw GitHub copies of the same revision, waits up to 60 seconds for internet to return, and uses one connection on 2G or Data Saver. The visible panel shows the stage, real downloaded and total sizes (or no total when the size is unknown), a real progress bar, Cancel download, one Retry per failed file and Retry download. Completed parts stay in memory, so a retry requests only missing files. Leaf Blower keeps this panel outside its runner’s loading overlay so it stays visible. Game page downloads still time out after 60 seconds and slow launches still offer retry, cancel and new-tab actions. Run `node --test tools/loading-recovery.test.cjs` for controlled 403, 404, 410, 408, 425, 429, 500, 502, 503 and 504 responses, resume, timeout, cancel, offline, corrupt-file and alternate fixtures; run `node tools/loading-recovery-check.cjs` for the browser panels and real Godot, Leaf Blower part 3 and fetch-launcher flows.

The 23 Construct 2 exports use local copies of their original jQuery versions. Run `node tools/construct2-check.cjs` to check the actual engine advances, each page gets the intended library in its isolated frame and the outer site stays independent. Pass launcher stems such as `cldunkshot clovofixed` for a smaller run or set `TURBO_TOUCH=1` for a landscape phone viewport.

Eight launchers with long chains of classic scripts opt in to ordered retries via `data-turbo-ordered` on their asset base. One failed script can retry once before its dependents run, up to six retries per launch. If a required script is still missing, the player stops that launch and offers Try again. Mr. Mine also retries dropped images in place to keep its progress counter accurate. Run `node tools/ordered-scripts-check.cjs` locally to check the request order and the restart path.

The player retries failed OpenFL image, level and audio downloads once, up to six files per launch. When jsDelivr rejects a file, the player can request it from the same public GitHub path and revision. Only public game assets qualify. Writes and credentialed requests are excluded. A failed retry goes back to the original loader. Run `node tools/openfl-recovery-check.cjs` to interrupt requests in Friday Night Crunchin’ and FNF After The Week. It checks the returned audio bytes, music playback and error reporting after a persistent failure.

Wednesday's Infidelity uses a film grain image 12,432 pixels tall. On smaller GPUs its launcher reduces the uploaded copy to prevent an opaque black screen while keeping the original positions and animation frames. To verify, open Freeplay, choose the first collection and play Wistfulness. Check that the stage and arrows are visible, then pause and resume with Enter.

Use `node tools/aethos-check.cjs` to open Options, return to Freeplay and verify the stage image, both audio files and actual song playback in Aethos.

Run `node tools/startup-recovery-check.cjs` to test interrupted launches and switching between games. `node tools/godot-recovery-check.cjs` checks the one-time engine script retry against a controlled outage and then starts the real game.

Keyboard focus moves to a ready game on first load, restart or fullscreen entry if you have not moved to another control. Enter starts supported emulators from their Play screen. Shift+Tab returns to the player toolbar from the beginning of a game’s tab order. Press Escape in Orbit Breaker, Little Match or one of the local arcade games to return to your collection. Other games keep their own menu shortcuts.

The grid loads cover art near the viewport and on keyboard focus. It uses
native lazy loading when IntersectionObserver is unavailable. Search builds
its index in small idle batches while the search box has focus. Pressing
Enter applies the current query immediately. Run `node tools/cover-loading-check.cjs`
to check scrolling, Show more, keyboard access and the fallback cover. The
performance check accepts a comparison commit in `TURBO_BASELINE_REF`.

Game links and embeds wait to build the hidden game grid, showcase and Recent shelf until the player closes. The current library selection and saved state still apply when returning.

On Nintendo DS games, click or tap the lower screen to use the stylus. Drag on the screen to draw or stir. On phones, tap the gamepad icon beside the emulator menu to hide or show the controls. The emulator keeps your choice for that game. The Cooking Mama series, WarioWare Touched, Kirby Mass Attack and Bejeweled Twist start with the buttons hidden. Use the emulator’s Save State or Export Save control to keep your progress.

The original host removed both Flash listings of Bejeweled Twist. Each offers **Play DS edition** without changing the original address or merging saves. Choosing it changes the player link and Recent entry to the Nintendo DS edition. Run `node tools/nds-input-check.cjs` to check both Flash links, mouse and phone input, the DS name screen, the lower confirmation button and return to the collection.

For arcade cabinets, press V to insert a coin and Enter to start. Touch players use Select and Start. On wide phones these buttons sit below the joystick, with Fast and Slow on the opposite side. `node tools/cabinet-controls-check.cjs` checks the display ratio and controls on Q*bert, Journey and both Space Invaders ’95 entries.

OutRun uses R for gas and X to shift. The phone pad includes both pedals and the gear selector. On Ms. Pac-Man / Galaga, use two credits and Start for Ms. Pac-Man or four credits and the Galaga button (2 on a keyboard) for Galaga. For NBA Jam Tournament Edition, press Start at the initial settings warning, then insert two credits and start again.

Mario Paint selects the SNES Mouse by default. Point the glove at Mario and click to start. On a phone, slide your finger to move, tap to click, or hold for a moment and drag to draw. Run `node tools/snes-mouse-check.cjs` to enter the paint screen and check the stroke and release with real touch input.

The standard EmulatorJS Play screen uses the existing local cover and displays keyboard or touch guidance. Supported launchers preload the engine scripts and CSS together unless Data Saver is on. The game file is requested after Play on these launchers. A fresh in-memory EmulatorJS 4.2.0 session can skip checking for an old cartridge download. For supported cartridge systems the game file and engine core load together when memory and connection settings allow. Touch devices default to an on-screen pad when the launcher has no explicit settings. The menu opens from its own button and leaves Start and Select clear at launch. Existing preferences take priority.

For supported EmulatorJS downloads, a temporary failure gets one retry at the original address before the emulator tries a different core version. If the emulator reports a network or version failure, the player offers Try again. Run `node tools/emulator-recovery-check.cjs` to test interrupted script, core and cartridge requests and retry a failed launch.

Multi-part emulator launchers keep the original file names, part numbers and archive types. The loader fetches up to three parts at a time, one at a time on Data Saver and 2G connections, and reassembles them in order. Each part has a row with its real state and size, and a temporary failure gets up to four bounded attempts per source with Range resume. If a part still fails, its row has Retry, Retry download keeps completed files in memory and only requests missing parts, and Cancel stops transfers without discarding them. Closing or restarting the game clears memory. See `reports/emulator-source-check.json` for additional links that returned 404 on both a metadata request and a file request.

Run `node tools/emulator-download-check.cjs` to check console and arcade downloads, touch controls, missing-source handling and a local interrupted-download retry. Run `node tools/emulator-resume-check.cjs` for simulated connection resets and service outages in the real game frame.

Run `node tools/emulator-start-check.cjs` to exercise NES Tetris with keyboard and touch, rotate the viewport and check that Saved and Recent appear when the player closes. The same check covers the three historical HTML entries that use EmulatorJS. It starts Glory Hunters and verifies that the two larger downloads wait for Play. Set `TURBO_LARGE_GAMES=1` to download both archives and start the games as well (about 680 MB total).

Jet Rush needs a normal HTTP document URL to parse its domain. Its isolated page includes the save bridge and a compatibility script for four sound clips. Run `node tools/jet-rush-check.cjs` to test flight, rotation, sound decoding, the results screen and a restart on desktop and touch layouts.

**Start here** offers a curated set of existing games with their core files hosted on TurboGames. It combines the existing Orbit Breaker and Little Match with localized classics. Flash still downloads the shared Ruffle emulator on first use; local hosting does not make every game instant.

The compatibility layer fixes modern Unity's relative StreamingAssets resolution inside an opaque player and treats a denied optional Cache API as unavailable, allowing the loader's normal HTTP fallback. It preserves the sandbox and per-game saves. Failed startup scripts report a short, nonblocking message without exposing query values, error text, or stack traces to the parent.

Flash launchers with a literal movie URL start downloading the SWF alongside Ruffle. Content-hashed Ruffle bundles are cacheable for a year. The player fits older stages to the space available on phones, in landscape and in fullscreen. Run `node tools/flash-stage-check.cjs` against the development server on port 8002 to check six movies, or set `TURBO_FLASH_FULL=1` for the full group of restored launchers. The test checks dimensions, metadata and duplicate requests. Checking play still requires game input.

Split Unity builds in `library-source/html5-games` can load `unity-parts.js` before the asset base with `data-turbo-local`. The helper uses a connection-aware queue of up to four requests, resumes partial parts, checks each response and assembles files in order. Connection drops and temporary errors get bounded retries with approved identical alternates, while the shared panel shows stages, real sizes, Cancel and per-file Retry. A failed loader script in a split build retries once while the other files finish downloading. Run `node tools/unity-input-check.cjs --interrupt` to interrupt the loader and test the Dig Out of Prison tutorial and mouse control in a browser. Permanent failures keep completed parts in the panel for Retry and report that the game needs a restart. Run `node --test tools/unity-parts.test.cjs` to exercise assembly and failed downloads.

GameMaker launchers use `startGameMakerBuild` to load split files while preloading the scripts. The setup script and optional worker must run before the engine. Only game and audio files listed by the launcher use the assembled blobs. Downloads use the shared panel, bounded retries, resume, Cancel and per-file Retry. Leaf Blower Revolution uses the same helper for its three `game.unx` parts with one worker and a retry wrapper for `runner.js`. Test these games with `node tools/gamemaker-start-check.cjs`. Set `TURBO_INTERRUPT=1 TURBO_GAMEMAKER_DELAY=1850 TURBO_CHECK_ALL=1` for all nine games with a delayed setup script, a dropped download and a fullscreen round trip. `node tools/loading-recovery-check.cjs` also interrupts real Leaf Blower `game.unx.part3` with HTTP 503 and `Retry-After: 2` on loopback and confirms the retry starts the game.

The same file exports `startGodotBuild` for Godot games with split or relocated files. The `path` field identifies the download, and the optional `name` field identifies the original name the engine requests. Only those exact asset URLs are served from the assembled files during startup. The wrapper restores the original fetch function even when startup fails. Keep the base URL at the game's asset directory so that Godot can load its audio processors.

20 Small Mazes (all three slots), Tower Wizard, Let It Consume, Crazy Cattle 3D, Crazy Chicken 3D and Super Liquid Soccer use an isolated Godot filesystem. In a sandbox without native IndexedDB, the player restores only the listed settings and progress files through its normal per-game save. It skips logs and shader caches and leaves unreadable or oversized saves intact. To support another export, confirm the file names in a running game, add a profile in `vendor/games/godot-saves.js`, set `data-turbo-userfs` on the launcher’s `head` and rebuild the catalog. Run `node tools/tower-wizard-save-check.cjs` and `node tools/godot-settings-check.cjs` to test progress and settings across fresh tabs.

On a phone, Super Liquid Soccer adds a thumbstick, action buttons and Pause during play. The gamepad button hides the controls, and leaving play or rotating the screen releases held actions. Desktop launches skip the touch script. Run `node tools/soccer-touch-check.cjs` to exercise simultaneous movement and sprint, the pause menu and phone rotation.

Run `node tools/godot-start-check.cjs` for representative launches or pass launcher names such as `cllittlerunmo` and `clfused240`. `TURBO_INTERRUPT=1 node tools/godot-start-check.cjs cl20smallmazes clcavecrawler` disconnects the first download per game and verifies a single retry. The delayed-engine check in `tools/godot-recovery-check.cjs` covers the old startup race. `TURBO_CHECK_ALL=1` includes the large Godot games and can download several gigabytes. Solar Sandbox retains its cover and URL with a notice because the developer ended web support. The player skips the abandoned build.

`startSplitUnity` accepts a loader path, file descriptors for data and code, and the original Unity configuration. Set `count` on a descriptor for numbered pieces and `pad` for zeros before each number. A path may contain `{part}` when numbering precedes an extension. Omit `count` for an ordinary file. The loader and assets start together. The optional `hostReady` promise lets profile setup run alongside downloads and finish before engine startup. The player releases the temporary file URLs after initialization. Use `node tools/split-unity-check.cjs` to check the real game files, an edit and restart in Townscraper, and phone rotation in Ages of Conflict. `TURBO_CHECK_ALL=1` runs the full group and downloads considerably more data.

Games in `srcdoc` frames sometimes reload their own page after changing a setting. TurboGames checks the active frame and nonce, flushes pending saves and restarts the frame with current storage. The browser stays on the same player link. Run `node tools/launch-feedback-check.cjs` for the storage, focus and history checks.

Run `node tools/arcade-runtime-check.cjs` to exercise Cookie Clicker language selection and save restoration, two-player Tag controls, audio decoding in Grindcraft and Bacon May Die, Crazy Cattle 3D worklets, the first drive in Escape Road 2 and startup of Seek's Cool Deltarune. Set `TURBO_ARTIFACT_DIR` to save screenshots. The two missing sound banks use original synthesized cues in `vendor/games/local-effects.js`. The browser still plays them through each game's audio controls.

Run `node tools/engine-start-check.cjs` to exercise real launches, including a Golf Battle shot with an Android user agent and movement in N-gon. `TURBO_DELAY_LOADER=1` holds the Jailbreak Obby loader until after the five-second fallback. `TURBO_CHECK_ALL=1` includes the additional Unity launchers. Both use the same live game files. A reported engine start confirms initialization, and the check reports the remaining external host warning for Wave Dash separately.

The Unity startup helper coordinates the game loader, external host callback and timeout. It also supports split files numbered before the extension and preloads the largest assets in five launchers while waiting for their host. Rolling Sky uses a single split build. Red vs. Blue and Steal A Brainrot wait for their complete data before starting.

Planet Life uses the player’s per-game save store directly. Run `node tools/planet-life-check.cjs --phone` to complete the intro, recruit Burger, scroll to the workshop and build it with earned wood. The check opens a new tab and verifies that Continue restores both the workshop and wood production. Omit `--phone` for mouse input.

Getting Over It (Scratch) and BTD6 (scratch) measure sprite geometry without granting same-origin access to the game. Their loader shares duplicate downloads, limits simultaneous requests and waits until a long music track or narration clip plays to fetch and decode it. The launchers still depend on the original asset host. Run `node tools/scratch-player-check.cjs` to swing the hammer and play a round on Monkey Meadow. Allow time for the larger BTD6 download. Pass `clgettingoverit` or `clbloonsTD6scratch` to check just one game.

Thirteen Clickteam games, including the Five Nights at Freddy’s series and The End of Disney, now read the archive directory before loading scene assets. The engine can start without a separate size check for each file. On touchscreens, use the keyboard icon to hide or show the extra keys. Run `node tools/clickteam-player-check.cjs` for a phone playthrough into Night 1 of FNAF 4 and The End of Disney, including the camera map, save data and a fullscreen transition.

Geometry Dash Wave and Rabbit Hole read sprites and sounds from the original split project archives. On hosts with HTTP range support, the player reads the ZIP directory and requests small sections as needed. Static servers that ignore ranges can serve whole parts. Browsers without raw DEFLATE support use the original JSZip path. The loader keeps the game’s native progress and save providers. Run `node tools/archive-player-check.cjs` to switch courses and verify music, menu returns and a Rabbit Hole setting across tabs. Run `node tools/archive-player-check.cjs wave --phone` to check the course controls with touch.

Run `node tools/isolated-games-check.cjs` to check representative Construct, Scratch and rhythm games for a visible canvas, sandbox isolation and a working per-game storage connection.

The player also navigates directly for small launchers that need a normal HTTP document URL. The catalog build checks for both local save scripts before any remote asset base. The same sandbox restrictions apply to both launch paths. In a frame where Chromium denies service worker access, optional offline support detects an unavailable API. The two Scratch Geometry Dash exports use a local SVG geometry helper that creates no nested frame and loads no external artwork.

Large prepared HTML games navigate directly in a fresh isolated iframe. The same nonce-scoped save bridge initializes before their original scripts and confirms when the prepared document has parsed. This clears the loading screen as the title's remaining assets load. A failed native navigation offers Retry and stays out of Recent. The browser requests the game document once, without waiting for an extra availability check. Native startup times out after two minutes. Other game page downloads time out after 60 seconds. Slow launches offer cancel and new-tab actions. The size hint describes the game page, and additional assets can be much larger. One legacy parent-call wrapper retains its existing launch path.

The catalog includes generated genre hints, while the search index is built only when needed. Original artwork and credits are preserved; `tools/optimize_covers.py` creates smaller 384px WebP previews with content/recipe hashes. `tools/build_catalog.py` validates each preview against its original source hash and falls back to the original when stale. Eleven additional covers now use verified publisher/creator art or a reviewed title-menu capture. Remaining illustrations are still identified as illustrations.

Focused checks: `node tools/loading-recovery-check.cjs`, `node tools/runtime-reliability-check.cjs`, `node tools/native-launch-check.cjs`, and `node tools/launch-feedback-check.cjs`. They distinguish actual game input/menu checks from controlled error/storage fixtures. `node tools/performance-check.cjs` compares six fresh local phone-sized Chromium contexts at 4× CPU slowdown against commit `e792405`; those measurements are not real Chromebook/network timings or complete-catalog playthroughs. See the corresponding reports in `reports/` and the exact localized-source provenance in `vendor/games/`.

## Brand and launch assets

The original **Find your next play** identity uses shared tokens in `brand.css`, native SVG icons, and logo assets in `assets/brand/`. The landing page previews the existing Orbit Breaker game; its Play and Save actions use the same player and library as the catalog. Loading, recovery, empty collections, mobile browsing, and the Google Sites helper share the same visual system. Motion respects the device's reduced-motion setting.

The homepage pairs a large featured preview with selectable thumbnails for Orbit Breaker, Little Match, and 2048. Each selection shows its own description, controls, and position. Select a thumbnail, use Previous/Next or the named selectors, or swipe horizontally on touch screens. When the preview has focus, Left/Right, Home/End, and Enter are available. Play, Save, and Browse Games follow the selected title. The default Popular view starts with a handpicked mix of games. Collection cards keep Save below their square covers.

The homepage shortcuts focus the full catalog search, open Saved, and open Recent. They show the current catalog size and browser-local library counts. Run `node tools/restored-home-check.cjs` for these actions, featured metadata, game launch history, and phone and embed behavior.

Persistent **Saved** and **Recent** shortcuts keep the browser-local library reachable from the sticky header, including on phones. Desktop collection views use a category sidebar with actual catalog counts; smaller screens and Google Sites retain horizontally scrollable categories. The shared library updates across tabs. Navigation styles live in `library.css`.

The exportable [brand and launch kit](outputs/turbogames-brand-kit/README.md) includes a [downloadable ZIP](outputs/turbogames-brand-kit/TurboGames-brand-kit.zip), a visual style guide, SVG/PNG logos, 1200×630 landscape artwork, 1080×1350 portrait artwork, actual desktop/mobile captures, and launch copy. Its [asset manifest](outputs/turbogames-brand-kit/asset-manifest.json) lists public download URLs, dimensions, and SHA-256 hashes. Product screenshots and existing game artwork retain their source attribution; promotion copy describes browser-local libraries and varying title availability accurately.

Regenerate the kit with `python3 tools/export_brand_kit.py --capture-url http://127.0.0.1:8002/` while the local server runs. Run `node tools/brand-check.cjs` for focused keyboard, preview, favorite synchronization, loading/recovery, reduced-motion, and narrow-layout checks in addition to the discovery checks below.

For the latest showcase-only export delta, use `--showcase-only --baseline-commit 0adee80` with that generator command. The [showcase update manifest](outputs/turbogames-brand-kit/showcase-update.json) lists changed public exports and checksums, including the current mobile stage preview. `node tools/showcase-check.cjs` validates manual selection, selected actions, keyboard/touch, reduced motion, and narrow/embedded layouts.

## Find a title and return to it

**Play by category** adds Action, Adventure & RPG, Arcade, Puzzle & Strategy,
Racing, Sports, Horror, and Rhythm alongside the existing collection tabs.
Categories combine with search, Saved/Recent, source type, sorting, and availability.
Their counts reflect the current collection and other filters. Share or bookmark
`/?view=all&genre=racing` to reopen the category. **All genres** includes every
catalog title, including titles without a confident genre classification.
The maintained rules and explicit metadata support live in `game-categories.js`;
the daily catalog refresh retains this separate classification layer.
Run `node --test tools/category-model.test.cjs` for classification regressions.

Search within a category or choose **All** to search the full catalog. Search tolerates punctuation and accents, supports multiple words, and keeps the query when switching categories. The collection can be sorted by title or filtered to hide entries with missing sources.

Recommended results prioritize complete title matches such as **Slope** before variants such as **Slope 3**. Press **Enter** in the search field to jump to the first result. Activate that result to open the game.

Search also matches the catalog's actual genre metadata and labels, so a query such as `puzzle` finds classified games even when the word is absent from their titles. The Arcade, Racing, and Puzzle shortcuts apply their real genre filters; Mario remains a title search. The index is still built lazily.

On phone-sized screens, **Filters** opens a native sheet containing the existing category, sort, and missing-source controls. Changes apply immediately, and **Show titles** returns to the collection. Reset inside the sheet preserves the current search and source collection. Desktop layouts keep the same controls inline. Resizing moves the actual controls, retains their values, and restores keyboard focus; no duplicate inputs or separate mobile state are created.

**Pick for me** previews a random title from the current results before opening anything. Play, Save, and Another pick use the same catalog and library; another pick avoids repeating the current title when alternatives exist. Known missing sources are excluded, but this is not a compatibility or gameplay guarantee. Changing a filter dismisses the old preview. Discovery shortcuts browse the full catalog while preserving sorting and source filters.

Active search, availability, and sorting chips can be removed independently. A scoped search offers **Search all titles** without losing the query or other filters. The search field also has a keyboard-accessible clear button. On returning to the homepage, **Jump back in** surfaces up to three recently opened titles with their existing covers and links to the full Recent collection. No account, cloud sync, or new game is added.

Use the heart on a card to keep it in **Saved**. **Recent** lists the last 24 successfully opened game pages. These lists stay in the current browser profile; no account is required. If browser storage is blocked or full, the current tab keeps its latest game saves and library changes until it closes.

Favorite edits re-read and merge the storage visible to each tab. Web Locks coordinate cooperating tabs where available, but cross-tab preservation remains best effort even with locks. A failed favorite write stays in the current tab and is retried with its next favorite edit. Keyboard Unsave keeps focus on the nearest remaining card, and **Show more** focuses the first newly revealed title without collapsing a previously loaded Saved collection.

If Saved or Recent contains unreadable JSON or an unexpected format, its original browser-storage value is preserved for recovery. Changes to that collection remain in the current tab; the other collection can still save normally. Reload after repairing the stored collection to use the repaired data.

Recent opens also re-read the shared list under a separate Web Lock where available. A failed Recent write stays visible in its tab and merges into that tab's next successful Recent save. Browsers that deny locks use a best-effort merge; simultaneous writes from older versions remain outside this coordination. Run `node --test tools/recent-library.test.cjs` for the five synthetic storage/locking regressions. These checks do not execute games or replace rendered-browser verification.

Collection filters are preserved in the URL, such as `/?view=games&q=mario&sort=title-asc`. A game opens at `/?play=orbit-breaker`, so it can be bookmarked or linked from the TurboUniverse hub. Browser Back returns to the collection, Forward reopens the game, and closing a direct game link clears its play parameter. Closing the player restores the originating control, retains loaded catalog pages, and offers the nearest remaining title or Browse all if a Saved title was removed. Native keyboard and history scrolling is immediate so the returning control stays visible. Modified Home and Start here links retain the browser’s normal new-tab/window behavior. Failed game-page downloads offer a retry; known missing sources explain the problem and offer a return to browsing.

The existing player has a **Save for later** heart and a **Share** panel. Shared links contain the current title only, without the user's collection search or embed settings. Copy keeps keyboard focus in place while the browser clipboard responds. If copying fails while Copy or the link has focus, the link is selected for manual copying. If you have moved to another control, Share shows the manual instructions and leaves your focus there. Escape closes Share before closing the game. Phone controls use two rows so the title and six 44px controls fit; landscape switches to a compact toolbar. Fullscreen labels follow the actual browser state. Player styles live in `player-tools.css`.

Run `node tools/ui-check.cjs` and `node tools/discovery-check.cjs` against the local development server on port 8002 to check discovery, browser navigation, game storage, fullscreen, Google Sites embedding, and mobile layout. Set `TURBO_TEST_URL` to check another deployment.

Run `node tools/quick-play-check.cjs` for the focused recent shelf, scoped preview, favorites, filter controls, quick searches, focus recovery, keyboard/touch, reduced-motion, and narrow/embedded layout checks. Its report is `reports/quick-play-check.json` by default.

Run `node tools/library-navigation-check.cjs` and `node tools/player-tools-check.cjs` for the persistent library shortcuts, real category counts, cross-tab updates, player favorites, native/manual link copying, fullscreen state, focus recovery, and phone/landscape layout checks. Both support `TURBO_TEST_URL` and `TURBO_REPORT_PATH` for checking a deployment without changing committed local reports.

## Connected feature quality pass

The connected features share one set of names, line icons, dialog focus handling and mobile controls. Party Cup, Challenge a Friend, Workshop, Big Screen Mode, Controller setup, Offline Games, Save Manager and Proxies have checked journeys for empty states, invalid input, persistence after reload and 44px mobile controls with 16px fields. Collection create and rename forms show inline errors instead of failing silently, the Proxy URL checker shows a visible message for empty or malformed input, and re-rendering Passport, Themes, profile settings or touch-control settings keeps scroll position and keyboard focus. Profile avatars, Passport rewards, missions, achievements and challenge cards use line glyphs in the UI while stored profile and reward emoji values stay unchanged, so existing data and backups still load. Hub, menu and footer use the same feature names. Touch controls keep their edit, resize, hide, show, reset and per-game persistence behaviour.

Run `node tools/quality-pass-check.cjs` for the shared journeys (Hub, profile, achievements, Passport, Themes, Collections, Search and mobile touch controls), `node tools/feature-ui-audit.cjs` for Proxy Dashboard, Offline Games and Save Manager, `node tools/party-cup-browser-check.cjs`, `node tools/workshop-browser-check.cjs` and `node tools/challenge-browser-check.cjs` for the standalone feature pages, `node tools/bigscreen-controller-check.cjs` for Big Screen and controller setup, and `node tools/performance-center-check.cjs` for Performance Center. These browser checks use headless Chromium with emulated viewports, touch and controller input, not physical phones, controllers or non-Chromium browsers. `node tools/my-arcade-check.cjs` covers My Arcade and local profiles against a running server or `TURBO_TEST_URL`.

## Mobile and touch upgrade

Phones and tablets get a bottom navigation bar on tall screens, a menu sheet with swipe-to-close, and touch-friendly sheets for Turbo Hub, Collections, Offline Games, Save Manager, Proxies, Profile and achievements, and Themes. The menu includes Controller setup. On portrait phones the search field takes a full row with a 16px input, and the collection filters wrap inside their card on tablets.

Player chrome uses a compact portrait toolbar or a single row in short landscape. Save notices stay inside the toolbar without covering the game. Games show an elapsed loading clock with tips, and use an in-page fullscreen fallback when the browser blocks the Fullscreen API. Touch controls keep 44px targets in portrait, landscape and fullscreen, accept multiple fingers, and stay hidden for games with native touch controls. Profile edits confirm and stay saved; Offline Games has search and paging.

Party Cup, Challenge, Workshop, Workshop play and Game Health use 44px controls and 16px fields across phone, landscape and tablet widths. Existing catalog entries, artwork and saves are preserved.

All 22 first-party arcade menus keep their action buttons visible with 44px targets at 320x568, 568x320 and 844x390. Run `node tools/arcade-menu-check.cjs` to check every arcade menu at those sizes. Run `node tools/responsive-regression-check.cjs` for the desktop header from 1101 to 1600px, phone first-load layout shift, phone featured controls and scoped search suggestions, and `node tools/showcase-check.cjs` for the featured stage, swipe and reduced-motion journeys. Keep check reports out of the repository with `TURBO_REPORT_PATH=out/<name>.json` when needed.

Run `node tools/mobile-upgrade-check.cjs` for menu and sheet gestures, tool sheets, loading, controller setup, fullscreen fallback, and layout sweeps at 320x568, 360x800, 390x844, 430x932, 560x320, 667x375, 844x390, 768x1024 and 1024x768. Set `TURBO_BROWSER=firefox` to run the same checks in Firefox. Tests use emulated mobile viewports and touch input in a headless browser, not physical devices. `node tools/mobile-player-check.cjs` covers real touch gameplay with browser-emulated multi-touch, saved touch layouts, fullscreen controls and native-touch games.

Run `node tools/return-navigation-check.cjs` for player-close/Back/Forward focus, later catalog pages, empty Saved recovery, featured and quick-pick return controls, modified links, and phone layouts.

Run `node tools/offline-upgrade-check.cjs` for the offline library, download queue, pause/resume with staged-file reuse, failed-download retry, update interruption, damaged-cache repair, low-storage preflight, injected quota failure, reconnect sync, save-safe removal and service-worker release handoff. It starts its own local test server with deterministic fault injection; offline phases use `context.setOffline(true)` plus a test-server transport blackout because this Chromium build allows service-worker network fetches to bypass browser-context offline emulation. `node tools/offline-boot-check.cjs` downloads all 72 first-party originals, closes the site, cuts the network and reopens and boots every installed game in headless Chromium; with no `TURBO_TEST_URL` it uses a local test server with the same transport blackout, and `TURBO_TEST_URL=https://turbogames.vercel.app/ node tools/offline-boot-check.cjs` targets a hosted release. Both write JSON evidence to `reports/`.

Run `node tools/library-recovery-check.cjs` for unreadable Saved/Recent preservation, usable tab-local changes, independent collections, and recovery after reload. It uses only synthetic library values and the existing local starter titles.

Run `node tools/library-state-check.cjs` for keyboard focus after Unsave and Show more, stale and simultaneous tab edits, rapid clicks, and recovery when storage or Web Locks are denied. It also checks tab-local favorites when storage is fully blocked and focus visibility at 320px.

Run `node tools/genre-search-check.cjs` and `node tools/mobile-filter-check.cjs` for genre-aware matching, real category shortcuts, the phone filter sheet, single-control DOM restoration, touch/keyboard focus, and the first visible Starter row. These checks also support `TURBO_TEST_URL` and `TURBO_REPORT_PATH`.

## Daily GitHub refresh

The [Daily catalog refresh workflow](https://github.com/TurboTwitch0/TurboGames/actions/workflows/daily-refresh.yml) runs every day at 11:23 UTC (morning in Central Time). It checks the existing library and rebuilds the catalog using the local artwork mappings. It does not import new games.

Each run validates local game files and cover images, scans launcher resources, parses inline JavaScript, and makes fresh checks of external script/frame/asset URLs. Remote checks have a ten minute budget and rotate their starting point daily; deferred URLs are counted in the report. Network reachability and syntax checks do not confirm complete gameplay.

The workflow commits the refreshed catalog and a compact [daily status report](reports/daily-status.md) to main. Full reports are available in the run's **daily-refresh-reports** artifact for 14 days. Failed remote URLs are reported for review; no game code is automatically replaced. Invalid local sources or syntax errors fail the run before its commit.

To refresh now, open **GitHub → Actions → Daily catalog refresh → Run workflow**. The workflow uses the repository's built-in GitHub token; no extra service or paid account is needed. Commits use a normal push, so a conflicting change to main is preserved and the refresh can be rerun.

To run the same checks locally:

    python3 tools/daily_refresh.py

Use --offline for local checks only, or --remote-limit 20 for a small remote smoke check. Python 3.10+ and Node.js 22+ are required by the refresh tools.

## Google Sites

Start with **[GOOGLE-SITES.md](GOOGLE-SITES.md)**. Host the extracted TurboGames folder on an HTTPS static website host, open **google-sites.html**, and paste your hosted address to generate the Google Sites embed code. Google Sites embeds the hosted arcade; it cannot host the ZIP itself.

## Run locally

From this folder:

```sh
python3 tools/dev-server.py --port 8000
```

Open <http://127.0.0.1:8000>. This server includes the CORS headers needed by isolated players loading local split game assets. The supplied `_headers` file provides those headers on Netlify.

Most browser checks look for the site on port 8002. Run the shared player and proxy test server on that port with:

```sh
PORT=8002 node tools/dev-server.cjs
```

Open <http://127.0.0.1:8002>. Set `TURBO_TEST_URL` to test another deployment.

## Deploy from GitHub to Netlify

Import `TurboTwitch0/TurboGames` into Netlify using branch `main`. Leave the build command empty and set the publish directory to `.`. The repository root already contains `index.html` and `netlify.toml`; no nested TurboGames folder is needed for a GitHub deployment.

Keep `_headers` in the published root. It includes the Ruffle WASM CORS fix required by the isolated Flash player. Uploading to GitHub alone does not update a manually deployed Netlify site; connect the existing Netlify project to this repository to enable automatic deployments.

## Advertising

An optional, labeled AdSense display placement is prepared but disabled. See **MONETIZATION.md** for account approval, public ad IDs, consent requirements and activation. No advertising revenue is active until those steps are complete.

## HTML5 player checks

MotoX3M and Omega Nugget Clicker use their original builds directly in the
isolated game player. Omega Nugget Clicker and Nightcat Survival share a
guest adapter with separate local progress. Tower Blocks opens its existing
Google Apps Script page in a new tab because the host's nested frames cannot
initialize inside the isolated player.

Run `node tools/html5-start-check.cjs clmotox3mm clomeganuggetclicker clspacebarclicker clplinko`
to drive the bike, test both clickers' saved upgrades and drop a ball.
Use `TURBO_PHONE=1` with the first two for landscape touch controls.
Run `node tools/online-launch-check.cjs cltowerblocks` to play a move on the hosted game.

The 25 launchers using `vendor/games/playables-host.js` report local readiness,
follow tab visibility and store game progress in their own TurboGames save.
The adapter explicitly runs outside the original host environment. It has
no remote account, leaderboards or ad service. A score stays on this device.

Run `node tools/playables-check.cjs` on port 8002 or set `TURBO_TEST_URL`.
The browser parks two cars and reloads Parking Rush, breaks a rack in
two-player 8 Ball Classic, advances in Crossy Road and scores a basket in
Basketball FRVR. Run `node --test tools/playables-host.test.cjs` to check
local storage, readiness, pause and audio events offline.

Run `node tools/html5-start-check.cjs` with the local site on port 8002. It
uses fresh Chromium contexts, checks both Brawl Stars launchers for audio
and Unity initialization, eats candies in the original Candy Box launcher,
and checks that Construct games start their workers and display a canvas.
Set `TURBO_CHECK_ALL=1` for the extended set or `TURBO_TEST_URL` for a
deployed site. The test uses the real downloads and requires network access.
A visible canvas alone does not verify every level or control.

## Game health

Open `health.html` for the Game Health dashboard. It loads only its own
`health.css`, `health.js` and generated `game-health-data.js`; the homepage
keeps just a footer link and Hub card and never loads health assets.

Each tested title records its engine, last verified date, startup time,
measurable download size, correct-game and gameplay checks, keyboard, mobile
and controller compatibility, saves, fullscreen, known issues and evidence.
Statuses are separate: working, partially working, slow loading, incompatible
device, unavailable and untested. Working requires a correct game and an
input-driven change or EmulatorJS start with frame progress; a canvas alone
never counts. Untested catalog entries stay visible and are never counted as
working.

Rebuild the report and dashboard data from the raw checks:

    node tools/build-health.cjs

Run a manageable, sequential browser audit with a cooldown between games:

    node tools/game-health-audit.cjs --ids pulsar-hockey,clbloons --timeout 20000 --cooldown 1200
    node tools/game-health-audit.cjs --device mobile --limit 10 --timeout 16000
    node tools/game-health-audit.cjs --list --engine "Unity WebGL"

Use `--build` to regenerate reports after a batch and `--retest` to replace
earlier runs. Raw evidence is saved to `reports/game-health-raw.json`; the
generated files are `reports/game-health.json`, `reports/game-health.md` and
`game-health-data.js`. The daily catalog refresh workflow also rebuilds these
files, so new catalog entries appear in the dashboard without a manual step.
The `tools/health-core.test.cjs` check fails when the committed dashboard does
not cover every current catalog entry.

Run `node --test tools/health-core.test.cjs` and
`node tools/health-dashboard-check.cjs` (with the local site on port 8002 or
`TURBO_TEST_URL`) to check the rules and the dashboard.

## Images and repaired sources

Generic covers now use crisp, genre-themed vector artwork with larger, wrapped
game titles. Existing source artwork stays intact. Missing images receive a
title-specific cover instead of the same generic fallback. Letterboxed Potty
Racers thumbnails use tighter framing, and the first four grid covers load eagerly.
`cover-art.js` keeps the vector treatment separate from the generated catalog.
Run `node --test tools/cover-art.test.cjs tools/category-model.test.cjs` to check it.

Every catalog entry has a local image: sourced artwork where available and original illustrated covers for other titles. Attribution and repeatable import scripts are described in **ARTWORK.md**.

The update repairs hundreds of launcher bugs, replaces missing files from verified sources, and includes local Ruffle 0.7.1. Detailed evidence and remaining limitations from that update are in **reports/FINAL-STATUS.md** and the adjacent repair manifests. Reports in `reports/` are dated snapshots; for current catalog flags and measured checks, use `catalog.js` and the Game Health dashboard.

Some launchers still need assets from third-party hosts. Entries with confirmed missing or blocked core game files have a **Needs source** badge and show a recovery message before opening the player. They remain in the collection with their original IDs and source paths. Evidence from the November review is recorded in **reports/unavailable-game-sources.json** and **reports/confirmed-source-repairs-2026-11-01.json**. Current availability flags live in `catalog.js`; the daily artwork rebuild preserves them. Older snapshot files can list entries that later received a working source. Optional scripts, legacy-only files, and transient network failures are reviewed separately.

Supported emulator entries with missing files offer **Play your copy**. Select a compatible file you have the right to use. The picker runs inside the isolated player. It checks the file type locally and loads EmulatorJS 4.2.3 from its CDN after you choose a file. Your file and its name stay on your device. Export progress before closing, as restarting clears the file and the temporary session. Existing saves and Recent stay unchanged. `node tools/file-player-check.cjs` uses an original NES test pattern to check keyboard and touch input, requests, storage and reload.

LocalStorage and cookies are saved separately for each game. IndexedDB compatibility in isolated game frames is temporary: use the game's **Save State / Export Save** controls to retain emulator progress across closing the game.
