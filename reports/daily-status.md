# Daily TurboGames refresh

Checked at: 2026-12-15T08:48:13.169748+00:00

Result: **attention**.

| Check | Result |
| --- | --- |
| Existing catalog entries | 3099 |
| Local catalog/source/image problems | 0 |
| Required launcher resource problems | 0 |
| Inline JavaScript syntax failures | 0 |
| Fresh remote URL checks | 3521 / 3521 |
| Remote URLs requiring attention | 238 |
| Remote URLs deferred or skipped | 0 |

The existing catalog and local artwork mappings are rebuilt. No new games are imported.
Remote failures are reported for review and do not automatically remove a game or replace its code.

Local structure, JavaScript parsing and HTTP availability are source health checks, not complete gameplay tests.
Full reports are attached to the GitHub Actions run as the daily-refresh-reports artifact.

## Remote issues (sample)

- library-source/emulated/gba/clakumanorgaiden.html: http-error (HTTP 403)
- library-source/flash/clmcfpsfbhd.html: http-error (HTTP 403)
- library-source/html5-games/clplangman.html: http-error (HTTP 403)
- library-source/html5-games/clsonic1mobile.html: http-error (HTTP 403)
- library-source/emulated/arcade/clsnkvscapcom.html: connection-error
- library-source/emulated/gba/clfinalfantasylegend2.html: http-error (HTTP 403)
- library-source/emulated/pokemon/clpokeemeraldrto6.html: http-error (HTTP 403)
- library-source/emulated/segaMD/clpuyopuyo.html: http-error (HTTP 403)
- library-source/emulated/arcade/clVSSMB.html: http-error (HTTP 403)
- library-source/emulated/arcade/clasteroidsarcade.html: http-error (HTTP 403)
- library-source/emulated/arcade/clCrystalCastles.html: http-error (HTTP 403)
- library-source/emulated/n64/clb3313unabandonedA2.html: connection-error
- library-source/emulated/n64/clpilotwings64.html: http-error (HTTP 403)
- library-source/emulated/nes/clballoonfight.html: http-error (HTTP 403)
- library-source/emulated/nes/clclucluland.html: http-error (HTTP 403)
- library-source/emulated/nes/clmachrider.html: http-error (HTTP 403)
- library-source/emulated/nes/clprowrestling.html: http-error (HTTP 403)
- library-source/emulated/nes/clslalomnes.html: http-error (HTTP 403)
- library-source/emulated/segaMD/clgoldenaxe2.html: http-error (HTTP 403)
- library-source/emulated/arcade/cldonkeykong.html: http-error (HTTP 403)
- library-source/emulated/arcade/clshadowdancer.html: http-error (HTTP 403)
- library-source/emulated/arcade/cltmnt2arc.html: http-error (HTTP 403)
- library-source/html5-games/clcuttherope.html: http-error (HTTP 404)
- library-source/flash/cltrollfacequest12.html: http-error (HTTP 403)
- library-source/flash/cltrollfacequest6.html: http-error (HTTP 403)
- library-source/html5-games/clwaterworks.html: http-error (HTTP 403)
- library-source/html5-games/clbloodmoney.html: http-error (HTTP 403)
- library-source/html5-games/clbaconmaydie.html: http-error (HTTP 404)
- library-source/html5-games/clstickdefenders.html: http-error (HTTP 403)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
