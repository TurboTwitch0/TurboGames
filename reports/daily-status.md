# Daily TurboGames refresh

Checked at: 2026-12-23T17:59:09.132523+00:00

Result: **attention**.

| Check | Result |
| --- | --- |
| Existing catalog entries | 3169 |
| Local catalog/source/image problems | 0 |
| Required launcher resource problems | 0 |
| Inline JavaScript syntax failures | 0 |
| Fresh remote URL checks | 3343 / 3343 |
| Remote URLs requiring attention | 52 |
| Remote URLs deferred or skipped | 0 |

The existing catalog and local artwork mappings are rebuilt. No new games are imported.
Remote failures are reported for review and do not automatically remove a game or replace its code.

Local structure, JavaScript parsing and HTTP availability are source health checks, not complete gameplay tests.
Full reports are attached to the GitHub Actions run as the daily-refresh-reports artifact.

## Remote issues (sample)

- library-source/html5-games/cldogeminer2.html: http-error (HTTP 404)
- library-source/html5-games/clblockblast.html: http-error (HTTP 404)
- library-source/html5-games/clcrazycars.html: http-error (HTTP 404)
- library-source/html5-games/clcrazycars.html: http-error (HTTP 404)
- library-source/html5-games/clclashofvikings.html: http-error (HTTP 403)
- library-source/html5-games/clsupersantakicker.html: http-error (HTTP 404)
- library-source/html5-games/clkanyezone.html: connection-error
- library-source/emulated/psx/clgta.html: connection-error
- library-source/emulated/psx/clwipeout2097.html: connection-error
- library-source/emulated/psx/clfinalfantasyVII.html: connection-error
- library-source/emulated/psx/clfinalfantasyVIId2.html: connection-error
- library-source/emulated/nds/clpokeblack.html: connection-error
- library-source/html5-games/clnetattack.html: connection-error
- library-source/html5-games/clbottlecracks.html: connection-error
- library-source/emulated/n64/clturokdinosaurhunter.html: http-error (HTTP 403)
- library-source/emulated/snes/clsuperbomberman5.html: http-error (HTTP 403)
- library-source/emulated/bootleg/clkartfighter.html: http-error (HTTP 403)
- library-source/html5-games/clstickmanhook.html: http-error (HTTP 400)
- library-source/html5-games/clstickmanhook.html: http-error (HTTP 404)
- library-source/html5-games/clultrakill.html: http-error (HTTP 404)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/cljetrush.html: http-error (HTTP 400)
- library-source/html5-games/cljetrush.html: http-error (HTTP 404)
- library-source/html5-games/cljetrush.html: http-error (HTTP 404)
- library-source/html5-games/cldtm.html: http-error (HTTP 404)
- library-source/html5-games/cldtm.html: http-error (HTTP 404)
- library-source/html5-games/Vs. Among Us Skeld Symphony.html: http-error (HTTP 400)
- library-source/html5-games/Vs. Among Us Skeld Symphony.html: http-error (HTTP 404)
