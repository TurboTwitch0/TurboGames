# TurboGames Game Health

Generated: 2026-12-26T19:32:00.734Z

## Scope

This report covers all 3169 catalog entries. 35 entries have a recorded browser check in this report. The other 3133 entries stay **untested** until a real check records evidence.

1 entries are marked unavailable from the existing catalog source record without a new browser check. All other status values come from measured browser checks.

A game is **working** only when the correct game opened and input confirmed gameplay started. A canvas alone is not enough.

## Status summary

| Status | Entries |
| --- | ---: |
| Working | 28 |
| Partially working | 5 |
| Slow loading | 1 |
| Incompatible device | 0 |
| Unavailable | 2 |
| Untested | 3133 |

Tested entries: 35 (1.1% of the catalog). Tested entries with known issues: 13.

## Method

| Topic | Rule |
| --- | --- |
| browser | Playwright Chromium in a fresh context. No game requests are mocked. |
| startup | Milliseconds from opening the game link until the player page and the game surface are ready. |
| download | Sum of Content-Length for successful responses during the check. Incomplete when some responses did not declare a length. |
| gameplay | Working requires the correct game in the player and an input-driven change or a started emulator game surface. A canvas alone is not enough. |
| controller | Supported only for titles in the existing Big Screen verified controller library (native controller data or tested key bridge). Others stay untested. |
| batches | Checks run one game at a time with a cooldown between games and bounded timeouts. |

## Tested games

| Game | ID | Engine | Status | Last verified | Startup | Download | Correct game | Gameplay | Keyboard | Mobile | Controller | Saves | Fullscreen | Known issues |
| --- | --- | --- | --- | --- | ---: | ---: | --- | --- | --- | --- | --- | --- | --- | --- |
| Ace Attorney: Investigations -  Miles Edgeworth | `library-source/emulated/nds/claceattorneymilesedgeworth.html` | EmulatorJS (Nintendo DS) | Working | 2026-12-26 | 1251 ms | 61.9 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Advance Wars | `library-source/emulated/gba/cladvancewars.html` | EmulatorJS (Game Boy Advance) | Working | 2026-12-26 | 1090 ms | 8.5 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Aladdin | `library-source/emulated/snes/claladdinsnes.html` | EmulatorJS (SNES) | Working | 2026-12-26 | 982 ms | 8.7 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Beat Harbor | `beat-harbor` | TurboGames original (HTML5) | Working | 2026-12-26 | 648 ms | 371 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Bloons | `library-source/flash/clbloons.html` | Flash (Ruffle) | Working | 2026-12-26 | 982 ms | 14.1 MB | Yes | Yes | Not detected | Supported | Untested | Supported | Supported | Page error: console: Failed to load resource: net::ERR_CONNECTION_REFUSED; Request failed: core.swf?mv=7&fv=8&v=undefined&swfid=7d26fcdc&l=10301&f=_lev (net::ERR_CONNECTION_REFUSED) |
| Coastline Rally | `coastline-rally` | TurboGames original (HTML5) | Working | 2026-12-26 | 717 ms | 378 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Crazy Cattle 3D | `library-source/html5-games/clcrazycattle3d.html` | Godot | Working | 2026-12-26 | 4849 ms | 38.5 MB | Yes | Yes | Not detected | Untested | Untested | Supported | Supported | Page error: console: ERROR: Cannot open file 'user://crazysavefile.tres'.; Page error: console: ERROR: Failed loading resource: user://crazysavefile.tres. Make sure resources have been imported by opening the project in the edi; Page error: console: ERROR: Error loading resource: 'user://crazysavefile.tres'.; Page error: console: ERROR: Playback can only happen when a node is inside the scene tree |
| Crazy Chicken 3D | `library-source/html5-games/clcrazychicken3D.html` | Godot | Working | 2026-12-26 | 6021 ms | 36.5 MB | Yes | Yes | Not detected | Supported | Untested | Supported | Supported | Mobile check: Page error: console: ERROR: Playback can only happen when a node is inside the scene tree; Mobile check: Page error: console: ERROR: Condition "!is_inside_tree()" is true. Returning: false |
| Dunk Shot | `library-source/html5-games/cldunkshot.html` | Construct | Working | 2026-12-26 | 562 ms | At least 1.2 MB | Yes | Yes | Not detected | Untested | Untested | Not detected | Supported | None recorded |
| F-zero X | `library-source/emulated/n64/clfzerox.html` | EmulatorJS (Nintendo 64) | Working | 2026-12-26 | 1143 ms | 88.4 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| FNAF 4 | `library-source/html5-games/clFNAF4.html` | Clickteam | Working | 2026-12-26 | 691 ms | 74.1 MB | Yes | Yes | Supported | Untested | Untested | Supported | Supported | HTTP 404: /gh/bubblfan/fnaf@latest/4/null |
| Friday Night Crunchin' | `library-source/html5-games/clfnfcrunchin.html` | OpenFL | Working | 2026-12-26 | 1335 ms | 77.6 MB | Yes | Yes | Not detected | Supported | Untested | Supported | Supported | None recorded |
| Galaga 88 | `library-source/emulated/arcade/clgalaga88.html` | EmulatorJS (Arcade) | Working | 2026-12-26 | 591 ms | 43.3 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Getting Over It (Scratch) | `library-source/html5-games/clgettingoverit.html` | Scratch | Working | 2026-12-26 | 4617 ms | 11.9 MB | Yes | Yes | Not detected | Supported | Untested | Not detected | Supported | None recorded |
| Glow Circuit | `glow-circuit` | TurboGames original (HTML5) | Working | 2026-12-26 | 874 ms | 360 KB | Yes | Yes | Not detected | Untested | Supported | Supported | Supported | None recorded |
| Gravity Garden | `gravity-garden` | TurboGames original (HTML5) | Working | 2026-12-26 | 379 ms | 383 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Harbor Rescue | `harbor-rescue` | TurboGames original (HTML5) | Working | 2026-12-26 | 527 ms | 404 KB | Yes | Yes | Supported | Limited | Untested | Not detected | Supported | Mobile check: Gameplay not confirmed: The screen changed by itself, but pointer/touch and keyboard input did not confirm an input-driven change. |
| Lantern Depths | `lantern-depths` | TurboGames original (HTML5) | Working | 2026-12-26 | 998 ms | 401 KB | Yes | Yes | Not detected | Untested | Untested | Supported | Supported | None recorded |
| Luma Relay | `luma-relay` | TurboGames original (HTML5) | Working | 2026-12-26 | 491 ms | 384 KB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Orbit Breaker | `orbit-breaker` | TurboGames original (HTML5) | Working | 2026-12-26 | 410 ms | 337 KB | Yes | Yes | Not detected | Supported | Untested | Not detected | Supported | None recorded |
| Pocket Putt | `pocket-putt` | TurboGames original (HTML5) | Working | 2026-12-26 | 924 ms | 371 KB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Pulsar Hockey | `pulsar-hockey` | TurboGames original (HTML5) | Working | 2026-12-26 | 607 ms | 362 KB | Yes | Yes | Supported | Limited | Supported | Not detected | Supported | Mobile check: Gameplay not confirmed: The screen changed by itself, but pointer/touch and keyboard input did not confirm an input-driven change. |
| Skyline Sprint | `skyline-sprint` | TurboGames original (HTML5) | Working | 2026-12-26 | 858 ms | 365 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Slenderman: The 8 Pages | `library-source/html5-games/clslenderman.html` | Unity WebGL | Working | 2026-12-26 | 13955 ms | 100.2 MB | Yes | Yes | Not detected | Untested | Untested | Not detected | Supported | None recorded |
| Stack Shift | `stack-shift` | TurboGames original (HTML5) | Working | 2026-12-26 | 946 ms | 370 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Switchyard Express | `switchyard-express` | TurboGames original (HTML5) | Working | 2026-12-26 | 1238 ms | 401 KB | Yes | Yes | Supported | Untested | Untested | Not detected | Supported | None recorded |
| Tetris | `library-source/emulated/nes/cltetris.html` | EmulatorJS (NES) | Working | 2026-12-26 | 491 ms | 6.1 MB | Yes | Yes | Supported | Supported | Supported | Supported | Supported | None recorded |
| Townscraper | `library-source/html5-games/cltownscraper.html` | Unity WebGL | Working | 2026-12-26 | 1480 ms | At least 80.3 MB | Yes | Yes | Not detected | Untested | Untested | Supported | Supported | None recorded |
| 20 Small Mazes | `library-source/html5-games/cl20smallmazes.html` | Godot | Partially working | 2026-12-26 | 8693 ms | 32.5 MB | Yes | No | Untested | Untested | Untested | Untested | Untested | Gameplay not confirmed: The check hit its time limit before gameplay input probes finished.; The browser check hit its time limit during later probes; some compatibility fields may be incomplete. |
| Cheese Chompers 3D | `library-source/html5-games/clcheesechompers3d.html` | Unity WebGL | Partially working | 2026-12-26 | 4461 ms | 203.8 MB | Yes | No | Untested | Untested | Untested | Untested | Untested | Gameplay not confirmed: input did not confirm gameplay.; The browser check hit its time limit during later probes; some compatibility fields may be incomplete. |
| EB Client | `library-source/html5-games/clebclient.html` | HTML5 | Partially working | 2026-12-26 | 4122 ms | 36.5 MB | Yes | No | Not detected | Untested | Untested | Supported | Supported | Gameplay not confirmed: A launcher countdown was skipped and one later screen change was seen, but gameplay was not confirmed. |
| Kart Bros | `library-source/html5-games/clkartbros.html` | Unity WebGL | Partially working | 2026-12-26 | 758 ms | 82.5 MB | Yes | No | Not detected | Untested | Untested | Not detected | Supported | Gameplay not confirmed: No input-driven change was detected after pointer/touch and keyboard probes.; Page error: console: Invalid update type: Default; Page error: console: Failed to load resource: net::ERR_CERT_COMMON_NAME_INVALID; Request failed: ping?t=3.099 (net::ERR_CERT_COMMON_NAME_INVALID); Request failed: ping?t=3.1 (net::ERR_CERT_COMMON_NAME_INVALID) |
| Subway Surfers: New orleans | `library-source/html5-games/clsubwaysurfersneworeleans.html` | HTML5 | Partially working | 2026-12-26 | 4829 ms | 79.2 MB | Yes | No | Not detected | Untested | Untested | Not detected | Not detected | Gameplay not confirmed: No input-driven change was detected after pointer/touch and keyboard probes.; The browser check hit its time limit during later probes; some compatibility fields may be incomplete.; Page error: Event; HTTP 404: torus-bold-webfont.woff2; Request failed: 1-small.jpg (net::ERR_BLOCKED_BY_ORB); Request failed: 1-small.png (net::ERR_BLOCKED_BY_ORB); Request failed: 1.jpg (net::ERR_BLOCKED_BY_ORB) |
| Kirby ~ Soft and Wet | `library-source/html5-games/clkirbysoftandwet.html` | GameMaker | Slow loading | 2026-12-26 | Not measured | 280.4 MB | No | No | Untested | Untested | Untested | Untested | Untested | The game was still loading after 20 seconds. |
| Also Geometry Dash Wave | `library-source/html5-games/clGeometryDashWave.html` | Unity WebGL | Unavailable | 2026-12-26 | Not measured | 193 KB | No | No | Untested | Untested | Untested | Untested | Untested | Game source unavailable: This title needs a new source — The original game files were removed from public hosting. No working copy of this version was found. |

## Known issues and next steps

- **Bloons** (Working): Page error: console: Failed to load resource: net::ERR_CONNECTION_REFUSED; Request failed: core.swf?mv=7&fv=8&v=undefined&swfid=7d26fcdc&l=10301&f=_lev (net::ERR_CONNECTION_REFUSED)
- **20 Small Mazes** (Partially working): Gameplay not confirmed: The check hit its time limit before gameplay input probes finished.; The browser check hit its time limit during later probes; some compatibility fields may be incomplete.
- **Cheese Chompers 3D** (Partially working): Gameplay not confirmed: input did not confirm gameplay.; The browser check hit its time limit during later probes; some compatibility fields may be incomplete.
- **Crazy Cattle 3D** (Working): Page error: console: ERROR: Cannot open file 'user://crazysavefile.tres'.; Page error: console: ERROR: Failed loading resource: user://crazysavefile.tres. Make sure resources have been imported by opening the project in the edi; Page error: console: ERROR: Error loading resource: 'user://crazysavefile.tres'.; Page error: console: ERROR: Playback can only happen when a node is inside the scene tree
- **Crazy Chicken 3D** (Working): Mobile check: Page error: console: ERROR: Playback can only happen when a node is inside the scene tree; Mobile check: Page error: console: ERROR: Condition "!is_inside_tree()" is true. Returning: false
- **FNAF 4** (Working): HTTP 404: /gh/bubblfan/fnaf@latest/4/null
- **Also Geometry Dash Wave** (Unavailable): Game source unavailable: This title needs a new source — The original game files were removed from public hosting. No working copy of this version was found.
- **Kart Bros** (Partially working): Gameplay not confirmed: No input-driven change was detected after pointer/touch and keyboard probes.; Page error: console: Invalid update type: Default; Page error: console: Failed to load resource: net::ERR_CERT_COMMON_NAME_INVALID; Request failed: ping?t=3.099 (net::ERR_CERT_COMMON_NAME_INVALID); Request failed: ping?t=3.1 (net::ERR_CERT_COMMON_NAME_INVALID)
- **Kirby ~ Soft and Wet** (Slow loading): The game was still loading after 20 seconds.
- **Subway Surfers: New orleans** (Partially working): Gameplay not confirmed: No input-driven change was detected after pointer/touch and keyboard probes.; The browser check hit its time limit during later probes; some compatibility fields may be incomplete.; Page error: Event; HTTP 404: torus-bold-webfont.woff2; Request failed: 1-small.jpg (net::ERR_BLOCKED_BY_ORB); Request failed: 1-small.png (net::ERR_BLOCKED_BY_ORB); Request failed: 1.jpg (net::ERR_BLOCKED_BY_ORB)
- **EB Client** (Partially working): Gameplay not confirmed: A launcher countdown was skipped and one later screen change was seen, but gameplay was not confirmed.
- **Pulsar Hockey** (Working): Mobile check: Gameplay not confirmed: The screen changed by itself, but pointer/touch and keyboard input did not confirm an input-driven change.
- **Harbor Rescue** (Working): Mobile check: Gameplay not confirmed: The screen changed by itself, but pointer/touch and keyboard input did not confirm an input-driven change.

## Run more checks

Start the local server on port 8002, then run a small batch:

```sh
node tools/game-health-audit.cjs --limit 8 --device desktop --cooldown 1500 --build
node tools/game-health-audit.cjs --limit 5 --device mobile --cooldown 1500 --build
```

Use `--ids id1,id2` for named entries. The audit saves each result after every game and keeps every catalog entry.
