# TurboGames Game Health

Generated: 2026-12-30T05:11:11.256Z

## Scope

This report covers all 3179 catalog entries. 120 entries have a recorded browser check in this report. The other 3058 entries stay **untested** until a real check records evidence.

1 entries are marked unavailable from the existing catalog source record without a new browser check. All other status values come from measured browser checks.

A game is **working** only when the correct game opened and input confirmed gameplay started. A canvas alone is not enough.

## Status summary

| Status | Entries |
| --- | ---: |
| Working | 119 |
| Partially working | 1 |
| Slow loading | 0 |
| Incompatible device | 0 |
| Unavailable | 1 |
| Untested | 3058 |

Tested entries: 120 (3.8% of the catalog). Tested entries with known issues: 15.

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
| 20 Small Mazes | `library-source/html5-games/cl20smallmazes.html` | Godot | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Supported | Untested | None recorded |
| Ace Attorney: Investigations -  Miles Edgeworth | `library-source/emulated/nds/claceattorneymilesedgeworth.html` | EmulatorJS (Nintendo DS) | Working | 2026-12-26 | 1251 ms | 61.9 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Advance Wars | `library-source/emulated/gba/cladvancewars.html` | EmulatorJS (Game Boy Advance) | Working | 2026-12-26 | 1090 ms | 8.5 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Air Hockey Duel | `library-source/html5-games/tgo-air-hockey.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Aladdin | `library-source/emulated/snes/claladdinsnes.html` | EmulatorJS (SNES) | Working | 2026-12-26 | 982 ms | 8.7 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Alpine Slalom | `library-source/html5-games/tgo-alpine-slalom.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Also Geometry Dash Wave | `library-source/html5-games/clGeometryDashWave.html` | Unity WebGL | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Supported | Untested | Supported | Untested | None recorded |
| Ancient Sins | `library-source/html5-games/clancientsins.html` | Unity WebGL | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| Baby Chicco Adventure | `library-source/html5-games/clbabychiccoadventure.html` | Construct | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| Basketball Stars | `library-source/html5-games/clbasketballstars.html` | HTML5 | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| Battleship Grid | `library-source/html5-games/tgo-battleship.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Beat Harbor | `beat-harbor` | TurboGames original (HTML5) | Working | 2026-12-26 | 648 ms | 371 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Block Blast | `library-source/html5-games/clblockblast.html` | Unity WebGL | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Supported | Untested | None recorded |
| Block Cascade | `library-source/html5-games/tgo-block-cascade.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Bloons | `library-source/flash/clbloons.html` | Flash (Ruffle) | Working | 2026-12-26 | 982 ms | 14.1 MB | Yes | Yes | Not detected | Supported | Untested | Supported | Supported | Page error: console: Failed to load resource: net::ERR_CONNECTION_REFUSED; Request failed: core.swf?mv=7&fv=8&v=undefined&swfid=7d26fcdc&l=10301&f=_lev (net::ERR_CONNECTION_REFUSED) |
| Boba Simulator | `library-source/html5-games/clbobasimulator.html` | Godot | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | Rendering can be slow on software graphics. |
| Bomber Grid | `library-source/html5-games/tgo-bomber-grid.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Brick Breaker Blitz | `library-source/html5-games/tgo-brick-breaker-blitz.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Bullseye Archery | `library-source/html5-games/tgo-bullseye-archery.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Checkers Classic | `library-source/html5-games/tgo-checkers.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Cheese Chompers 3D | `library-source/html5-games/clcheesechompers3d.html` | Unity WebGL | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | The Unity build logged a NullReferenceException during this session. The single-player round still started. |
| Clash Of Vikings | `library-source/html5-games/clclashofvikings.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Untested | Untested | None recorded |
| Cleaglercraftmagic | `library-source/html5-games/Cleaglercraftmagic.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Supported | Untested | Loading the modpack can take several minutes with software graphics. Some optional mod textures are missing. |
| Coastline Rally | `coastline-rally` | TurboGames original (HTML5) | Working | 2026-12-26 | 717 ms | 378 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Code Breaker | `library-source/html5-games/tgo-code-breaker.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Cold Pines | `library-source/html5-games/clcoldpines.html` | Godot | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | Very slow on software graphics. The Godot build reports missing collision nodes on doors and drawers. Interactions with those objects remain unverified. |
| Connect Four | `library-source/html5-games/tgo-connect-four.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Crazy Cattle 3D | `library-source/html5-games/clcrazycattle3d.html` | Godot | Working | 2026-12-26 | 4849 ms | 38.5 MB | Yes | Yes | Not detected | Untested | Untested | Supported | Supported | Page error: console: ERROR: Cannot open file 'user://crazysavefile.tres'.; Page error: console: ERROR: Failed loading resource: user://crazysavefile.tres. Make sure resources have been imported by opening the project in the edi; Page error: console: ERROR: Error loading resource: 'user://crazysavefile.tres'.; Page error: console: ERROR: Playback can only happen when a node is inside the scene tree |
| Crazy Chicken 3D | `library-source/html5-games/clcrazychicken3D.html` | Godot | Working | 2026-12-26 | 6021 ms | 36.5 MB | Yes | Yes | Not detected | Supported | Untested | Supported | Supported | Mobile check: Page error: console: ERROR: Playback can only happen when a node is inside the scene tree; Mobile check: Page error: console: ERROR: Condition "!is_inside_tree()" is true. Returning: false |
| Creature Card Idle | `library-source/html5-games/clcreaturecardidle.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Supported | Untested | None recorded |
| Dark Maze | `library-source/html5-games/tgo-dark-maze.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Darts 3000 | `library-source/html5-games/tgo-darts-3000.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Doge Miner 2 | `library-source/html5-games/cldogeminer2.html` | HTML5 | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Supported | Untested | None recorded |
| Dungeon Escape | `library-source/html5-games/tgo-dungeon-escape.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Dunk Shot | `library-source/html5-games/cldunkshot.html` | Construct | Working | 2026-12-26 | 562 ms | At least 1.2 MB | Yes | Yes | Not detected | Untested | Untested | Not detected | Supported | None recorded |
| EB Client | `library-source/html5-games/clebclient.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Supported | Untested | None recorded |
| F-zero X | `library-source/emulated/n64/clfzerox.html` | EmulatorJS (Nintendo 64) | Working | 2026-12-26 | 1143 ms | 88.4 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Flappy Bird | `library-source/flash/clflappybird.html` | Flash (Ruffle) | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| FNAF 4 | `library-source/html5-games/clFNAF4.html` | Clickteam | Working | 2026-12-26 | 691 ms | 74.1 MB | Yes | Yes | Supported | Untested | Untested | Supported | Supported | HTTP 404: /gh/bubblfan/fnaf@latest/4/null |
| Friday Night Crunchin' | `library-source/html5-games/clfnfcrunchin.html` | OpenFL | Working | 2026-12-26 | 1335 ms | 77.6 MB | Yes | Yes | Not detected | Supported | Untested | Supported | Supported | None recorded |
| Frogger Crossing | `library-source/html5-games/tgo-frogger-crossing.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Fruit Slice | `library-source/html5-games/tgo-fruit-slice.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Galaga 88 | `library-source/emulated/arcade/clgalaga88.html` | EmulatorJS (Arcade) | Working | 2026-12-26 | 591 ms | 43.3 MB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Getting Over It (Scratch) | `library-source/html5-games/clgettingoverit.html` | Scratch | Working | 2026-12-26 | 4617 ms | 11.9 MB | Yes | Yes | Not detected | Supported | Untested | Not detected | Supported | None recorded |
| Glow Circuit | `glow-circuit` | TurboGames original (HTML5) | Working | 2026-12-26 | 874 ms | 360 KB | Yes | Yes | Not detected | Untested | Supported | Supported | Supported | None recorded |
| Gravity Garden | `gravity-garden` | TurboGames original (HTML5) | Working | 2026-12-26 | 379 ms | 383 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Harbor Rescue | `harbor-rescue` | TurboGames original (HTML5) | Working | 2026-12-26 | 527 ms | 404 KB | Yes | Yes | Supported | Limited | Untested | Not detected | Supported | Mobile check: Gameplay not confirmed: The screen changed by itself, but pointer/touch and keyboard input did not confirm an input-driven change. |
| Hoops Shot | `library-source/html5-games/tgo-hoops-shot.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Jetpack Ascent | `library-source/html5-games/tgo-jetpack-ascent.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Jetski Race | `library-source/html5-games/cljetskiracing.html` | Unity WebGL | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Untested | Untested | None recorded |
| Kanye Zone | `library-source/html5-games/clkanyezone.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Untested | Untested | None recorded |
| Kart Bros | `library-source/html5-games/clkartbros.html` | Unity WebGL | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| Kirby ~ Soft and Wet | `library-source/html5-games/clkirbysoftandwet.html` | GameMaker | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Supported | Untested | None recorded |
| Lane Rush | `library-source/html5-games/tgo-lane-rush.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Lantern Depths | `lantern-depths` | TurboGames original (HTML5) | Working | 2026-12-26 | 998 ms | 401 KB | Yes | Yes | Not detected | Untested | Untested | Supported | Supported | None recorded |
| Leaf Blower Revolution | `library-source/html5-games/clleafblower.html` | GameMaker | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Supported | Untested | None recorded |
| Level Up - Mario Minigames Mayhem | `library-source/html5-games/cllummm.html` | Unity WebGL | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Supported | Untested | None recorded |
| Lights Out | `library-source/html5-games/tgo-lights-out.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Luma Relay | `luma-relay` | TurboGames original (HTML5) | Working | 2026-12-26 | 491 ms | 384 KB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Lunar Lander | `library-source/html5-games/tgo-lunar-lander.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Mancala | `library-source/html5-games/tgo-mancala.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Match Three Gems | `library-source/html5-games/tgo-match-three.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Mega Man 5 | `library-source/emulated/gba/clmegaman5gb.html` | EmulatorJS (Game Boy Advance) | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Supported | Untested | Untested | None recorded |
| Memory Match | `library-source/html5-games/tgo-memory-match.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Minesweeper | `library-source/html5-games/tgo-minesweeper.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Mini Putt | `library-source/html5-games/tgo-mini-putt.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Mini Sudoku 4×4 | `library-source/html5-games/tgo-mini-sudoku.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Modern Client | `library-source/html5-games/clmodernclient.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Supported | Untested | Requires WebAssembly JSPI. World saves can be temporary in the player. Export important worlds before closing.; Startup can be slow with software graphics. Some optional sounds are missing. |
| Modern Client (v2) | `library-source/html5-games/clmodernclientv2.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Supported | Untested | The profile screen can take several minutes to appear. Use a current browser with WebAssembly JSPI.; Startup can be slow with software graphics. Some optional sounds are missing. |
| Mountain Bike Racer | `library-source/html5-games/clmountainbikeracer.html` | Construct | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| NBA Jam Tournament Edition | `library-source/emulated/arcade/clnbajamte.html` | EmulatorJS (Arcade) | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Supported | Untested | Untested | None recorded |
| NBA Jam Tournament Edition | `library-source/emulated/snes/clnbajamte.html` | EmulatorJS (SNES) | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Supported | Untested | Untested | None recorded |
| Neon Pinball | `library-source/html5-games/tgo-neon-pinball.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Nitro Drag | `library-source/html5-games/tgo-nitro-drag.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Noob Miner | `library-source/html5-games/clnoobminer.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| Nubby’s Number Factory | `library-source/html5-games/clnubbysnumberfactory.html` | GameMaker | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Untested | Untested | Mobile check: The publisher’s sound effects file is missing on this mirror. Some effects may be silent. |
| Orbit Breaker | `orbit-breaker` | TurboGames original (HTML5) | Working | 2026-12-26 | 410 ms | 337 KB | Yes | Yes | Not detected | Supported | Untested | Not detected | Supported | None recorded |
| Peg Solitaire | `library-source/html5-games/tgo-peg-solitaire.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Penalty Kick | `library-source/html5-games/tgo-penalty-kick.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Pocket Putt | `pocket-putt` | TurboGames original (HTML5) | Working | 2026-12-26 | 924 ms | 371 KB | Yes | Yes | Supported | Untested | Supported | Supported | Supported | None recorded |
| Pong Duel | `library-source/html5-games/tgo-pong-duel.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Pulsar Hockey | `pulsar-hockey` | TurboGames original (HTML5) | Working | 2026-12-26 | 607 ms | 362 KB | Yes | Yes | Supported | Limited | Supported | Not detected | Supported | Mobile check: Gameplay not confirmed: The screen changed by itself, but pointer/touch and keyboard input did not confirm an input-driven change. |
| Reflex Client | `library-source/html5-games/clreflexclient.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Supported | Untested | Requires WebAssembly JSPI. The welcome screen can take several minutes to appear.; Startup can be slow with software graphics. Some optional sounds are missing. |
| Retro Ping Pong | `library-source/html5-games/clretropingpong.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Untested | Untested | None recorded |
| Rhythm Tap | `library-source/html5-games/tgo-rhythm-tap.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Rock Blaster | `library-source/html5-games/tgo-rock-blaster.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Shot Out 4 | `library-source/html5-games/clshotout4.html` | Construct | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Supported | Untested | Untested | Untested | None recorded |
| Simon Says | `library-source/html5-games/tgo-simon-says.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Sky Shield | `library-source/html5-games/tgo-sky-shield.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Skyline Sprint | `skyline-sprint` | TurboGames original (HTML5) | Working | 2026-12-26 | 858 ms | 365 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Slenderman: The 8 Pages | `library-source/html5-games/clslenderman.html` | Unity WebGL | Working | 2026-12-26 | 13955 ms | 100.2 MB | Yes | Yes | Not detected | Untested | Untested | Not detected | Supported | None recorded |
| Sliding Fifteen | `library-source/html5-games/tgo-sliding-fifteen.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Snake Arena | `library-source/html5-games/tgo-snake-arena.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Soccer Random | `library-source/html5-games/clsoccerrandomgood.html` | Construct | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Supported | Untested | Untested | Untested | None recorded |
| Soda Simulator | `library-source/html5-games/clsodasimulator.html` | Godot | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| Sokoban Warehouse | `library-source/html5-games/tgo-sokoban.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Stack Shift | `stack-shift` | TurboGames original (HTML5) | Working | 2026-12-26 | 946 ms | 370 KB | Yes | Yes | Supported | Untested | Supported | Not detected | Supported | None recorded |
| Star Defenders | `library-source/html5-games/tgo-star-defenders.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Stickman Hook | `library-source/html5-games/clstickmanhook.html` | HTML5 | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Stunt Rider | `library-source/html5-games/tgo-stunt-rider.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Super Oliver World | `library-source/html5-games/clsuperoliverworld.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| Super Santa Kicker | `library-source/html5-games/clsupersantakicker.html` | Phaser (HTML5) | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Supported | Untested | None recorded |
| Switchyard Express | `switchyard-express` | TurboGames original (HTML5) | Working | 2026-12-26 | 1238 ms | 401 KB | Yes | Yes | Supported | Untested | Untested | Not detected | Supported | None recorded |
| Tank Duel | `library-source/html5-games/tgo-tank-duel.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Tank Pixel | `library-source/html5-games/cltankpixel.html` | HTML5 | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Supported | Untested | Untested | Untested | None recorded |
| Tempestarcade | `library-source/emulated/arcade/cltempestarcade.html` | EmulatorJS (Arcade) | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Supported | Untested | Untested | None recorded |
| Ten Pin Bowling | `library-source/html5-games/tgo-bowling.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Tetris | `library-source/emulated/nes/cltetris.html` | EmulatorJS (NES) | Working | 2026-12-26 | 491 ms | 6.1 MB | Yes | Yes | Supported | Supported | Supported | Supported | Supported | None recorded |
| This is the Only Level | `library-source/flash/clthisistheonlylevel.html` | Flash (Ruffle) | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Supported | Untested | Untested | Untested | Untested | None recorded |
| Throw a Potato Again | `library-source/html5-games/clthrowapotatoagain.html` | Construct | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Tic-Tac-Toe | `library-source/html5-games/tgo-tic-tac-toe.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Tiny Fishing | `library-source/html5-games/cltinyfishing.html` | GameMaker | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Supported | Untested | None recorded |
| Top-Down Racer | `library-source/html5-games/tgo-top-down-racer.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Tower Stack | `library-source/html5-games/tgo-tower-stack.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Townscraper | `library-source/html5-games/cltownscraper.html` | Unity WebGL | Working | 2026-12-26 | 1480 ms | At least 80.3 MB | Yes | Yes | Not detected | Untested | Untested | Supported | Supported | None recorded |
| We Become What We Behold | `library-source/html5-games/clwebecomewhatwebehold.html` | RPG Maker | Working | 2026-12-30 | Not measured | Not measured | Yes | Yes | Untested | Supported | Untested | Untested | Untested | None recorded |
| Whack-a-Mole | `library-source/html5-games/tgo-whack-a-mole.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Word Hunt | `library-source/html5-games/tgo-word-hunt.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Zombie Survival | `library-source/html5-games/tgo-zombie-survival.html` | TurboGames original (HTML5) | Working | 2026-12-29 | Not measured | Not measured | Yes | Yes | Untested | Untested | Untested | Untested | Untested | None recorded |
| Subway Surfers: New orleans | `library-source/html5-games/clsubwaysurfersneworeleans.html` | Unity WebGL | Partially working | 2026-12-30 | Not measured | Not measured | Yes | No | Untested | Untested | Untested | Untested | Untested | This edition asks for advertising consent in the game. Play beyond the prompt was not verified. |

## Known issues and next steps

- **Bloons** (Working): Page error: console: Failed to load resource: net::ERR_CONNECTION_REFUSED; Request failed: core.swf?mv=7&fv=8&v=undefined&swfid=7d26fcdc&l=10301&f=_lev (net::ERR_CONNECTION_REFUSED)
- **Boba Simulator** (Working): Rendering can be slow on software graphics.
- **Cheese Chompers 3D** (Working): The Unity build logged a NullReferenceException during this session. The single-player round still started.
- **Cold Pines** (Working): Very slow on software graphics. The Godot build reports missing collision nodes on doors and drawers. Interactions with those objects remain unverified.
- **Crazy Cattle 3D** (Working): Page error: console: ERROR: Cannot open file 'user://crazysavefile.tres'.; Page error: console: ERROR: Failed loading resource: user://crazysavefile.tres. Make sure resources have been imported by opening the project in the edi; Page error: console: ERROR: Error loading resource: 'user://crazysavefile.tres'.; Page error: console: ERROR: Playback can only happen when a node is inside the scene tree
- **Crazy Chicken 3D** (Working): Mobile check: Page error: console: ERROR: Playback can only happen when a node is inside the scene tree; Mobile check: Page error: console: ERROR: Condition "!is_inside_tree()" is true. Returning: false
- **FNAF 4** (Working): HTTP 404: /gh/bubblfan/fnaf@latest/4/null
- **Nubby’s Number Factory** (Working): Mobile check: The publisher’s sound effects file is missing on this mirror. Some effects may be silent.
- **Subway Surfers: New orleans** (Partially working): This edition asks for advertising consent in the game. Play beyond the prompt was not verified.
- **Cleaglercraftmagic** (Working): Loading the modpack can take several minutes with software graphics. Some optional mod textures are missing.
- **Modern Client** (Working): Requires WebAssembly JSPI. World saves can be temporary in the player. Export important worlds before closing.; Startup can be slow with software graphics. Some optional sounds are missing.
- **Modern Client (v2)** (Working): The profile screen can take several minutes to appear. Use a current browser with WebAssembly JSPI.; Startup can be slow with software graphics. Some optional sounds are missing.
- **Reflex Client** (Working): Requires WebAssembly JSPI. The welcome screen can take several minutes to appear.; Startup can be slow with software graphics. Some optional sounds are missing.
- **Pulsar Hockey** (Working): Mobile check: Gameplay not confirmed: The screen changed by itself, but pointer/touch and keyboard input did not confirm an input-driven change.
- **Harbor Rescue** (Working): Mobile check: Gameplay not confirmed: The screen changed by itself, but pointer/touch and keyboard input did not confirm an input-driven change.

## Run more checks

Start the local server on port 8002, then run a small batch:

```sh
node tools/game-health-audit.cjs --limit 8 --device desktop --cooldown 1500 --build
node tools/game-health-audit.cjs --limit 5 --device mobile --cooldown 1500 --build
```

Use `--ids id1,id2` for named entries. The audit saves each result after every game and keeps every catalog entry.
