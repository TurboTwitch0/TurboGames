# Daily TurboGames refresh

Checked at: 2026-12-11T04:33:09.012951+00:00

Result: **attention**.

| Check | Result |
| --- | --- |
| Existing catalog entries | 3099 |
| Local catalog/source/image problems | 0 |
| Required launcher resource problems | 0 |
| Inline JavaScript syntax failures | 0 |
| Fresh remote URL checks | 3521 / 3521 |
| Remote URLs requiring attention | 255 |
| Remote URLs deferred or skipped | 0 |

The existing catalog and local artwork mappings are rebuilt. No new games are imported.
Remote failures are reported for review and do not automatically remove a game or replace its code.

Local structure, JavaScript parsing and HTTP availability are source health checks, not complete gameplay tests.
Full reports are attached to the GitHub Actions run as the daily-refresh-reports artifact.

## Remote issues (sample)

- library-source/emulated/psx/clwipeout2097.html: connection-error
- library-source/emulated/nds/clpokeblack.html: connection-error
- library-source/html5-games/clnetattack.html: connection-error
- library-source/html5-games/clbottlecracks.html: connection-error
- library-source/html5-games/clstickdefenders.html: connection-error
- library-source/html5-games/clgolfbattle.html: http-error (HTTP 400)
- library-source/html5-games/claftertheweek.html: http-error (HTTP 404)
- library-source/html5-games/clalienskyinvasion.html: http-error (HTTP 404)
- library-source/html5-games/clalienskyinvasion.html: http-error (HTTP 404)
- library-source/html5-games/clkartbros.html: http-error (HTTP 404)
- library-source/html5-games/clblumgirocket.html: http-error (HTTP 400)
- library-source/html5-games/clfallguys.html: http-error (HTTP 400)
- library-source/html5-games/clgorescriptclassic.html: http-error (HTTP 403)
- library-source/html5-games/clgorescriptclassic.html: http-error (HTTP 403)
- library-source/html5-games/clleapandavoid2.html: http-error (HTTP 403)
- library-source/html5-games/clzombierush.html: http-error (HTTP 403)
- library-source/html5-games/clBrawlstars.html: http-error (HTTP 404)
- library-source/emulated/nes/cldemonblade.html: http-error (HTTP 404)
- library-source/emulated/nes/clHighSpeed.html: http-error (HTTP 404)
- library-source/emulated/nes/cljamesbondjr.html: http-error (HTTP 404)
- library-source/emulated/nes/clTheLoneRanger.html: http-error (HTTP 404)
- library-source/emulated/gba/clmmbn3b.html: http-error (HTTP 404)
- library-source/emulated/gba/clmmbn3w.html: http-error (HTTP 404)
- library-source/emulated/gba/clmmbn4bm.html: http-error (HTTP 404)
- library-source/emulated/gba/clmmbn4rs.html: http-error (HTTP 404)
- library-source/emulated/nes/clskateordie.html: http-error (HTTP 404)
- library-source/emulated/nes/clspyhunter.html: http-error (HTTP 404)
- library-source/emulated/nes/clastynax.html: http-error (HTTP 404)
- library-source/emulated/nes/clburgertime.html: http-error (HTTP 404)
- library-source/emulated/arcade/clsimpsonsarcade.html: http-error (HTTP 404)
