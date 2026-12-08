# Daily TurboGames refresh

Checked at: 2026-12-08T00:38:47.111124+00:00

Result: **attention**.

| Check | Result |
| --- | --- |
| Existing catalog entries | 3099 |
| Local catalog/source/image problems | 0 |
| Required launcher resource problems | 0 |
| Inline JavaScript syntax failures | 0 |
| Fresh remote URL checks | 3521 / 3521 |
| Remote URLs requiring attention | 232 |
| Remote URLs deferred or skipped | 0 |

The existing catalog and local artwork mappings are rebuilt. No new games are imported.
Remote failures are reported for review and do not automatically remove a game or replace its code.

Local structure, JavaScript parsing and HTTP availability are source health checks, not complete gameplay tests.
Full reports are attached to the GitHub Actions run as the daily-refresh-reports artifact.

## Remote issues (sample)

- library-source/emulated/pokemon/clPokeEmeraldRogueEX.html: connection-error
- library-source/emulated/pokemon/clHoennsLastWish.html: connection-error
- library-source/emulated/pokemon/clpokepurered.html: http-error (HTTP 403)
- library-source/emulated/gba/clshantaegb.html: http-error (HTTP 403)
- library-source/emulated/pokemon/clpoketoomanytypes2.html: connection-error
- library-source/emulated/arcade/cldbz2.html: http-error (HTTP 403)
- library-source/emulated/arcade/cldefenderarcade.html: http-error (HTTP 403)
- library-source/emulated/arcade/clneodrift.html: http-error (HTTP 403)
- library-source/emulated/nes/clfamidash2alpha.html: http-error (HTTP 403)
- library-source/emulated/snes/clmegamanandbass.html: http-error (HTTP 403)
- library-source/emulated/snes/clstarfoxsfx2.html: http-error (HTTP 403)
- library-source/html5-games/claquaparkio.html: http-error (HTTP 403)
- library-source/html5-games/clminicrossword.html: http-error (HTTP 403)
- library-source/html5-games/clcuttherope.html: http-error (HTTP 404)
- library-source/flash/cltrollfacequest2.html: http-error (HTTP 403)
- library-source/flash/cltrollfacequest7.html: http-error (HTTP 403)
- library-source/html5-games/clbartblast.html: http-error (HTTP 403)
- library-source/html5-games/clwaterworks.html: http-error (HTTP 403)
- library-source/html5-games/cldeadplate.html: http-error (HTTP 403)
- library-source/html5-games/cldeadplate.html: http-error (HTTP 403)
- library-source/html5-games/clhumanexpenditureprogram.html: http-error (HTTP 403)
- library-source/html5-games/clwebfishing.html: http-error (HTTP 403)
- library-source/html5-games/clbaconmaydie.html: http-error (HTTP 404)
- library-source/html5-games/clslicemaster.html: http-error (HTTP 403)
- library-source/html5-games/clarcadevolley.html: http-error (HTTP 403)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/clcreaturecardidle.html: http-error (HTTP 404)
- library-source/html5-games/cldandysworldclicker.html: http-error (HTTP 403)
- library-source/html5-games/clbigflappytowertinysquare.html: http-error (HTTP 403)
