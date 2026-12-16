# Daily TurboGames refresh

Checked at: 2026-12-16T05:07:00.690066+00:00

Result: **attention**.

| Check | Result |
| --- | --- |
| Existing catalog entries | 3118 |
| Local catalog/source/image problems | 0 |
| Required launcher resource problems | 0 |
| Inline JavaScript syntax failures | 0 |
| Fresh remote URL checks | 3374 / 3374 |
| Remote URLs requiring attention | 119 |
| Remote URLs deferred or skipped | 0 |

The existing catalog and local artwork mappings are rebuilt. No new games are imported.
Remote failures are reported for review and do not automatically remove a game or replace its code.

Local structure, JavaScript parsing and HTTP availability are source health checks, not complete gameplay tests.
Full reports are attached to the GitHub Actions run as the daily-refresh-reports artifact.

## Remote issues (sample)

- library-source/emulated/arcade/cldoubledragon.html: http-error (HTTP 403)
- library-source/emulated/arcade/clOutrunArcade.html: http-error (HTTP 403)
- library-source/emulated/n64/clnflblitz2000.html: http-error (HTTP 403)
- library-source/emulated/bootleg/cl115in1.html: http-error (HTTP 403)
- library-source/emulated/nes/clpinballnes.html: http-error (HTTP 403)
- library-source/emulated/segaMD/claofgenesis (1).html: http-error (HTTP 403)
- library-source/emulated/segaMD/clgoldenaxe2.html: http-error (HTTP 403)
- library-source/html5-games/clwaterworks.html: http-error (HTTP 403)
- library-source/html5-games/clultrakill.html: http-error (HTTP 400)
- library-source/html5-games/clultrakill.html: http-error (HTTP 404)
- library-source/html5-games/clultrakill.html: http-error (HTTP 404)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 403)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/clgrey-box-testing.html: http-error (HTTP 403)
- library-source/html5-games/clsuperonionboy2.html: http-error (HTTP 403)
- library-source/emulated/arcade/clmortalkombat3a.html: connection-error
- library-source/html5-games/clfnfmarioport.html: http-error (HTTP 403)
- library-source/html5-games/cljetrush.html: http-error (HTTP 400)
- library-source/emulated/pokemon/clpokeunovaemerald.html: http-error (HTTP 403)
- library-source/html5-games/cljetrush.html: http-error (HTTP 404)
- library-source/html5-games/cljetrush.html: http-error (HTTP 404)
- library-source/emulated/pokemon/clA Walk in The Forest (v1.0).html: http-error (HTTP 404)
- library-source/emulated/pokemon/clMoemon Emerald Vanilla+ (v1.1.0).html: http-error (HTTP 404)
- library-source/emulated/arcade/clmegamanfighters.html: http-error (HTTP 403)
- library-source/html5-games/Vs. Among Us Skeld Symphony.html: http-error (HTTP 400)
- library-source/html5-games/Vs. Among Us Skeld Symphony.html: http-error (HTTP 404)
- library-source/emulated/gba/clmegamanbattlechipchallenge.html: http-error (HTTP 404)
- library-source/emulated/gba/clmegamanbn5tc.html: http-error (HTTP 404)
- library-source/emulated/gba/clmegamanbn5tp.html: http-error (HTTP 404)
