# TurboGames game health report

Generated: 2026-12-21T04:01:02.514Z

## Scope

Real-browser evidence for the 77 entries listed here, including 57 restored emulator titles, 12 sampled FNF mods, 8 named priority/verified titles and Basketball Stars. This is not a full playthrough of all 3,166 catalog entries.

## Summary

- Catalog entries: 3166
- Tested entries in this report: 77
- Restored emulators passing: 57/57
- Priority/named titles tested: 8
- FNF mods sampled: 12
- Local audit: 0 catalog problems, 0 syntax failures, 0 missing local source files, 0 missing images, 2,960 catalog cover files present.

Real-browser tests. Headless SwiftShader is slow and jsDelivr may rate-limit parallel pages; isolated retests separate real faults from load noise. Opening a menu is not counted as full gameplay. Logs/screenshots were session evidence and are not stored in this repository.

## Priority, named and verified games

| Game | Loading | Actual gameplay status | Errors | Repair status |
|---|---|---|---|---|
| Friday Night Funkin: Aethos | PASS | PASS - options, freeplay, track select and song audio playback | Only Permissions Policy accelerometer console notice; 0 page errors; 0 failed files | No new repair; existing asset-recovery/track fix still passes aethos-check |
| Dead Plate | PASS - splash, title and Scene_Map map 2 | Title -> New Game -> Scene_Map reached. Headless WebGL ran ~7 fps, so the 100-frame black intro filter and intro screens need a long wait; full playthrough not completed. | Before repair: SyntaxError "Invalid or unexpected token" from upstream js/plugins/volume%20setting.js, and false loading-error banner. After repair: 0 errors, 0 failed requests, 0 bad responses. | FIXED in launcher: removed the invalid "volume setting" plugin entry (a Ruby RGSS3 script in an RPG Maker MV JS plugin slot). Remaining 31 plugins load. Volume-control settings from that plugin are absent because it never ran as JavaScript. |
| Cold Front | PASS - Scene_Title and Scene_Map map 4 | Title -> New Game -> WARNING screen -> CONTROLS screen. Actual movement after the scripted intro was not reached before the timed test ended. | 0 page errors; 0 failed requests; 0 bad responses | None needed |
| Human Expenditure Program | PASS - logo -> title -> Scene_Map map 1 | Reached map 1 with the opening dialogue visible and advancing on Enter; manual-save notice shown because saves are temporary. | 0 page errors; 0 failed requests; 0 bad responses | None needed |
| Saihate Station | PASS - language select -> title map 95 -> load screen | English language option clicked successfully; title map and file screen open. New Game play was not reached because the default menu selection was Load. | 0 page errors; 0 failed requests; 0 bad responses | None needed |
| Eaglercraft 26.2 | PASS after repair - EPK assets (24,292 resources) -> Starting Minecraft | PASS loading to Edit Profile screen; profile screen and render start confirmed. Full world play not completed. | Before repair: CORS block/ERR_FAILED on eagler-inline-payload://assets.epk, then AggregateError from WebAssembly type conversion while reading the in-memory IndexedDB shim. After repair: only empty menu-music soundEvent warning; 0 failed requests. | FIXED: added XMLHttpRequest bridge for embedded inline payload URLs in the launcher, and gave only this self-contained local launcher native IndexedDB (same-origin sandbox) plus matching nonce-authenticated message handling in app.js. |
| Eaglercraft Lite | PASS - slow first boot (~80 s in headless Chromium) | Loading reached modpack startup and Edit Profile screen; Forge mod registered warnings and missing textures are non-fatal. | Initial asset predicate warnings, Forge item migration warnings, missing texture/config messages; no failed requests | None needed |
| Basketball Stars | PASS | PASS - full two-player match, results screen and running rematch | None in final run | No new repair |

## FNF mod sample

| Game | Loading | Gameplay | Errors |
|---|---|---|---|
| Friday Night Funkin | PASS | Reached title/menu screen; full song not completed in this sample | Only accelerometer console notice |
| Friday Night Funkin’ VS A.G.O.T.I | PASS | Isolated retest reached warning screen; parallel run was slow/black while loading | Missing upstream font files 404; fallback fonts loaded; isolated retest had 0 page errors |
| Friday Night Funkin- Below The Depths | PASS | Isolated retest reached warning screen (PsychEngine loaded) | Transient 404/ORB under parallel load; isolated retest loaded PsychEngine and warning screen; only /cdn-cgi/rum? 405 from jsDelivr |
| Friday Night Funkin B-Sides | PASS | Reached title/menu screen; full song not completed in this sample | Only accelerometer console notice |
| Friday Night Funkin' - V.S Chara | PASS | Isolated retest reached flashing-lights warning screen | Unpinned @latest source can rate-limit; transient 403 dropdown_mark.png and minified page error in parallel run; isolated retest 0 page errors |
| FNF: Late Night City Tales | PASS | HaxeFlixel loading screen shown | Fonts 404/403 and gf.json 403 in parallel run; fallback fonts loaded |
| Friday Night Funkin VS Impostor: Desolation | PASS | Reached title/menu screen; full song not completed in this sample | Only accelerometer console notice |
| Friday Night Funkin': Vs. Sonic.Exe 3.0/4.0 | PASS | Reached title/menu screen; full song not completed in this sample | Only accelerometer console notice |
| Friday Night Funkin vs. Tricky | PASS | Ad screen has working Skip ad; after click reached Madness title screen | Font file 404s; fallback fonts loaded |
| Friday Night Funkin vs. Whitty | PASS | Reached title/menu screen; full song not completed in this sample | Only accelerometer console notice |
| Friday Night Funkin vs. Zardy | PASS | Reached title/menu screen; full song not completed in this sample | Only accelerometer console notice |
| Friday Night Funkin; Godot Web-Port | PASS | Reached Options / Gameplay menu | ffmpeg GDExtension not available for web.wasm32 (non-fatal for menu) |

## Restored emulators (57/57 passing)

All listed emulators passed real browser startup: frames advanced, the screen changed from black, inputs changed state, save state saved and loaded, and no recovery screen appeared.

| Game | Core | Result |
|---|---|---|
| Mega Man - Battle Chip Challenge | gba | PASS |
| Megamanbn5tc | gba | PASS |
| Megamanbn6cf | gba | PASS |
| Megamanbn5tp | gba | PASS |
| Mmbn3b | gba | PASS |
| Megamanbn6cg | gba | PASS |
| Mega Man Battle Network 4 - Blue Moon | gba | PASS |
| Mega Man Battle Network 3 - White Version | gba | PASS |
| Mega Man Battle Network 4 - Red Sun | gba | PASS |
| Mega Man Star Force 2 - Zerker x Ninja | nds | PASS |
| Mega Man Star Force 2 - Zerker x Saurian | nds | PASS |
| Mega Man Star Force 3 - Black Ace | nds | PASS |
| Mega Man Star Force - Dragon | nds | PASS |
| Mega Man Star Force 3 - Red Joker | nds | PASS |
| Mmsfl | nds | PASS |
| Astynax | nes | PASS |
| BurgerTime | nes | PASS |
| Mega Man Star Force - Pegasus | nds | PASS |
| Demon Blade | nes | PASS |
| High Speed | nes | PASS |
| James Bond Jr | nes | PASS |
| Popeye | nes | PASS |
| Skate or Die | nes | PASS |
| Solstice | nes | PASS |
| Spy Hunter | nes | PASS |
| The Lone Ranger | nes | PASS |
| Snow Bros - Nick and Tom | segaMD | PASS |
| Outrun | segaMD | PASS |
| The Jungle Book | snes | PASS |
| Astyanax | nes | PASS |
| Maui Mallard in Cold Shadow | snes | PASS |
| Mega Man Battle Network 5 - Team Colonel | gba | PASS |
| Mega Man Battle Network 5 - Team Protoman | gba | PASS |
| Mega Man Battle Network 6 - Cybeast Falzar | gba | PASS |
| Mega Man Battle Network 6 - Cybeast Gregar | gba | PASS |
| Pokemon A Walk In The Forest Version | mgba | PASS |
| Pokemon Acko’s Mach Bike Challenge | other | PASS |
| Pokemon Inkwell Version | other | PASS |
| Pokémon Lime | other | PASS |
| Pokemon: Moemon Emerald Vanilla+ (v1.1.0) | mgba | PASS |
| Pokémon Peach | other | PASS |
| Pokemon Trade & Stache (v1.1) | other | PASS |
| Pokémon Snowy White | other | PASS |
| Pokemon TWO (v1.1) | other | PASS |
| Theimmortalnes | nes | PASS |
| The Immortal | nes | PASS |
| Simpsons Arcade | arcade | PASS |
| Inkwell (v1.04) | pokemon | PASS |
| Acko's mach bike challenge (v1.0) | pokemon | PASS |
| A walk in the forest (v1.0) | mgba | PASS |
| Pokémon two (v1.1) | pokemon | PASS |
| Moemon emerald vanilla+ (v1.1.0) | mgba | PASS |
| Pokémon trade&'stache (v1.1) | pokemon | PASS |
| Lime | pokemon | PASS |
| Peach | pokemon | PASS |
| Pokémon Rose Gold | pokemon | PASS |
| Snowwhite | pokemon | PASS |

## Automated checks used for these repairs

- `tools/repair-regressions-check.cjs` asserts Dead Plate reaches Scene_Map with zero script errors and no false banner, and Eaglercraft 26.2 loads its embedded EPK assets and reaches its game screen.
- `tools/aethos-check.cjs` asserts the FNF Aethos options, freeplay, track audio and stage image.
- `tools/basketball-stars-check.cjs` asserts a full two-player match, results and rematch.
- Restored emulator batch verified all 57 entries with frames, screen changes, inputs and save state.

## Known remaining issues

- 2 catalog entries remain unavailable because their original sources are gone: clGeometryDashWave.html and clsolarsandbox.html. No unrelated game was substituted.
- clslitherio.html: external offlineClient.js and c2runtime.js on preview.editmysite.com fail with net::ERR_BLOCKED_BY_ORB; runtime stops with cr_createRuntime is not defined.
- Eaglercraft/WASM clients clmodernclient.html and clebclient.html report "JSPI is not enabled!" in Chromium; clmodernclientv2.html is incomplete (from earlier audit, not changed here).
- Online title Crazy Crash Landing (cldubstep) stops at external "Are you not a robot?" CAPTCHA.
- Daily remote audit (2026-12-20): 3,258 reachable of 3,358 checked URL groups; 92 HTTP errors and 8 connection errors remain (100 issue groups) listed in reports/daily-status.json.
- FNF Godot web port logs a missing FFmpeg GDExtension warning; sample reached its Options menu only.
- showcase-check is a baseline failure at 390px because upgrade.css hides .hero-showcase at max-width 760; not changed.
- Several long-running engine checks failed only under heavy parallel load or need an external fixture (Godot clkillover, engine clgolfbattle, Construct2 clchickenwar/clfireblob, Playables clparkingrush, Scratch clbloonsTD6scratch, archive rabbit-hole, file-player-check old unavailable expectation, check-unity-compat fixture server). Treat them as open follow-ups, not confirmed app faults.
- Headless SwiftShader runs some WebGL/RPG Maker scenes very slowly (Dead Plate intro ~7 fps), so timed tests can stop before the end of long scripted intros.
