# Daily TurboGames refresh

Checked at: 2026-11-29T19:26:59.822626+00:00

Result: **attention**.

| Check | Result |
| --- | --- |
| Existing catalog entries | 3099 |
| Local catalog/source/image problems | 0 |
| Required launcher resource problems | 0 |
| Inline JavaScript syntax failures | 0 |
| Fresh remote URL checks | 3522 / 3522 |
| Remote URLs requiring attention | 193 |
| Remote URLs deferred or skipped | 0 |

The existing catalog and local artwork mappings are rebuilt. No new games are imported.
Remote failures are reported for review and do not automatically remove a game or replace its code.

Local structure, JavaScript parsing and HTTP availability are source health checks, not complete gameplay tests.
Full reports are attached to the GitHub Actions run as the daily-refresh-reports artifact.

## Remote issues (sample)

- library-source/emulated/snes/clkillerinstinct.html: http-error (HTTP 403)
- library-source/emulated/pokemon/clpokemonroaringred.html: http-error (HTTP 403)
- library-source/html5-games/clgeometryvibes.html: http-error (HTTP 403)
- library-source/html5-games/clhl2doom.html: http-error (HTTP 403)
- library-source/html5-games/clvaportrails.html: http-error (HTTP 403)
- library-source/html5-games/clbioevil4.html: http-error (HTTP 403)
- library-source/emulated/gba/clgrimacebirthday.html: http-error (HTTP 403)
- library-source/html5-games/clHiNoHomo.html: http-error (HTTP 403)
- library-source/html5-games/clvampiresurvivors.html: http-error (HTTP 403)
- library-source/html5-games/cljustaplatformer.html: http-error (HTTP 403)
- library-source/emulated/gba/clklonoaheroes.html: http-error (HTTP 403)
- library-source/emulated/pokemon/clheartandsoul1.2.1.html: http-error (HTTP 403)
- library-source/emulated/pokemon/clpokeeliteredux.html: http-error (HTTP 403)
- library-source/emulated/pokemon/clPokeThetaEmeraldEX.html: http-error (HTTP 403)
- library-source/emulated/gba/clsmbdx.html: http-error (HTTP 403)
- library-source/emulated/segaMD/clsonic2returnofshadow.html: http-error (HTTP 403)
- library-source/emulated/segaMD/clkidchameleon.html: http-error (HTTP 403)
- library-source/emulated/segaMD/clknuckleschaotix.html: http-error (HTTP 403)
- library-source/emulated/segaGG/clsonicdrift.html: http-error (HTTP 403)
- library-source/emulated/arcade/clcontraarcade.html: http-error (HTTP 403)
- library-source/emulated/arcade/clStreetFighter2Arcade.html: http-error (HTTP 403)
- library-source/emulated/arcade/clSSF2Arcade.html: http-error (HTTP 403)
- library-source/emulated/arcade/clsuperstreetfighter2turbojp.html: http-error (HTTP 403)
- library-source/emulated/arcade/clXMenVSStreetFighter.html: http-error (HTTP 403)
- library-source/emulated/n64/clsupermariostarroadretooled.html: http-error (HTTP 403)
- library-source/emulated/n64/clsupermariostarroad.html: http-error (HTTP 403)
- library-source/emulated/n64/cltetris64.html: http-error (HTTP 403)
- library-source/emulated/nes/clfamidashAlbum1.2.8.html: http-error (HTTP 403)
- library-source/emulated/nes/clfamidashBSides1.2.8.html: http-error (HTTP 403)
- library-source/emulated/nes/clmachrider.html: http-error (HTTP 403)
