# Daily TurboGames refresh

Checked at: 2026-12-29T18:57:18.789558+00:00

Result: **attention**.

| Check | Result |
| --- | --- |
| Existing catalog entries | 3179 |
| Local catalog/source/image problems | 0 |
| Required launcher resource problems | 0 |
| Inline JavaScript syntax failures | 0 |
| Fresh remote URL checks | 3306 / 3306 |
| Remote URLs requiring attention | 14 |
| Remote URLs deferred or skipped | 0 |

The existing catalog and local artwork mappings are rebuilt. No new games are imported.
Remote failures are reported for review and do not automatically remove a game or replace its code.

Local structure, JavaScript parsing and HTTP availability are source health checks, not complete gameplay tests.
Full reports are attached to the GitHub Actions run as the daily-refresh-reports artifact.

## Remote issues (sample)

- library-source/html5-games/clblockblast.html: http-error (HTTP 404)
- library-source/html5-games/clclashofvikings.html: http-error (HTTP 403)
- library-source/html5-games/clsupersantakicker.html: http-error (HTTP 404)
- library-source/html5-games/clkanyezone.html: connection-error
- library-source/emulated/psx/clgta.html: connection-error
- library-source/emulated/psx/clwipeout2097.html: connection-error
- library-source/emulated/nds/clpokeblack.html: connection-error
- library-source/emulated/psx/clbushidoblade.html: connection-error
- library-source/html5-games/clnetattack.html: connection-error
- library-source/html5-games/clbottlecracks.html: connection-error
- library-source/emulated/pokemon/clpokeremnantsofwah.html: connection-error
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
