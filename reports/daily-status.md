# Daily TurboGames refresh

Checked at: 2026-12-26T16:57:11.888209+00:00

Result: **attention**.

| Check | Result |
| --- | --- |
| Existing catalog entries | 3169 |
| Local catalog/source/image problems | 0 |
| Required launcher resource problems | 0 |
| Inline JavaScript syntax failures | 0 |
| Fresh remote URL checks | 3343 / 3343 |
| Remote URLs requiring attention | 97 |
| Remote URLs deferred or skipped | 0 |

The existing catalog and local artwork mappings are rebuilt. No new games are imported.
Remote failures are reported for review and do not automatically remove a game or replace its code.

Local structure, JavaScript parsing and HTTP availability are source health checks, not complete gameplay tests.
Full reports are attached to the GitHub Actions run as the daily-refresh-reports artifact.

## Remote issues (sample)

- library-source/html5-games/clsupercold.html: connection-error
- library-source/html5-games/Vs. Among Us Skeld Symphony.html: http-error (HTTP 400)
- library-source/html5-games/Vs. Among Us Skeld Symphony.html: http-error (HTTP 404)
- library-source/html5-games/clcamilla.html: http-error (HTTP 404)
- library-source/html5-games/clcamilla.html: http-error (HTTP 404)
- library-source/html5-games/clLSE.html: http-error (HTTP 404)
- library-source/html5-games/clLSE.html: http-error (HTTP 404)
- library-source/html5-games/clanemonesfall.html: http-error (HTTP 404)
- library-source/html5-games/clanemonesfall.html: http-error (HTTP 404)
- library-source/html5-games/clmonsterswing.html: http-error (HTTP 404)
- library-source/html5-games/clmonsterswing.html: http-error (HTTP 404)
- library-source/html5-games/clbill.html: http-error (HTTP 404)
- library-source/html5-games/clbill.html: http-error (HTTP 404)
- library-source/html5-games/clsayorisnotebook.html: http-error (HTTP 404)
- library-source/html5-games/clsayorisnotebook.html: http-error (HTTP 404)
- library-source/html5-games/clshaggy.html: http-error (HTTP 403)
- library-source/html5-games/clshaggy.html: http-error (HTTP 404)
- library-source/html5-games/clshaggy.html: http-error (HTTP 404)
- library-source/html5-games/clsilver.html: http-error (HTTP 404)
- library-source/html5-games/clsilver.html: http-error (HTTP 404)
- library-source/html5-games/clmegacd.html: http-error (HTTP 404)
- library-source/html5-games/clmegacd.html: http-error (HTTP 404)
- library-source/html5-games/claftertheweek.html: http-error (HTTP 400)
- library-source/html5-games/claftertheweek.html: http-error (HTTP 404)
- library-source/html5-games/clfnfrottensmoothie.html: http-error (HTTP 403)
- library-source/html5-games/clfnfstridentcrisis.html: http-error (HTTP 400)
- library-source/html5-games/clfnfstridentcrisis.html: http-error (HTTP 404)
- library-source/html5-games/cldogeminer2.html: http-error (HTTP 404)
- library-source/html5-games/clblockblast.html: http-error (HTTP 404)
- library-source/html5-games/clcrazycars.html: http-error (HTTP 404)
