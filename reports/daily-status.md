# Daily TurboGames refresh

Checked at: 2027-01-01T18:57:55.437524+00:00

Result: **attention**.

| Check | Result |
| --- | --- |
| Existing catalog entries | 3179 |
| Local catalog/source/image problems | 0 |
| Required launcher resource problems | 0 |
| Inline JavaScript syntax failures | 0 |
| Fresh remote URL checks | 3285 / 3285 |
| Remote URLs requiring attention | 8 |
| Remote URLs deferred or skipped | 0 |

The existing catalog and local artwork mappings are rebuilt. No new games are imported.
Remote failures are reported for review and do not automatically remove a game or replace its code.

Local structure, JavaScript parsing and HTTP availability are source health checks, not complete gameplay tests.
Full reports are attached to the GitHub Actions run as the daily-refresh-reports artifact.

## Remote issues (sample)

- library-source/emulated/arcade/clsnkvscapcom.html: connection-error
- library-source/emulated/nds/cladvancewarsdualstrike (1).html: connection-error
- library-source/emulated/dos/cltouhou.html: http-error (HTTP 403)
- library-source/emulated/psx/clgta.html: connection-error
- library-source/emulated/psx/clwipeout2097.html: connection-error
- library-source/emulated/nds/clpokeblack.html: connection-error
- library-source/html5-games/clnetattack.html: connection-error
- library-source/html5-games/clbottlecracks.html: connection-error
