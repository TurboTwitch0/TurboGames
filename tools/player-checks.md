# Player and offline checks

Run from the checkout you want to verify. The browser scripts use Node.js and Playwright with the corresponding browser installed. For a system Chromium executable set `CHROME_EXE`. Firefox and WebKit require Playwright-compatible builds. Set `TURBO_BROWSER_PATH` for a custom build of either.

Run the local checks before testing a release.

```sh
node --test --test-concurrency=1 tools/*.test.cjs
python3 -m unittest discover -s tools -p 'test_*.py'
node tools/build-offline-manifest.cjs --check
node --experimental-vm-modules tools/check-scripts.cjs --strict --output "$(mktemp)"
```

## Choose the site

Start the local player with `PORT=8002 node tools/dev-server.cjs`. In a second terminal, choose one target and a new output folder. On a public site, use the checkout matching the deployed release for file comparisons.

```sh
export TURBO_TEST_URL=http://127.0.0.1:8002/
# export TURBO_TEST_URL=https://turbogames.vercel.app/
# export TURBO_TEST_URL=https://turbouniversegames.vercel.app/
export TURBO_ARTIFACT_DIR="$(mktemp -d)"
```

The tests use disposable browser profiles. They do not change production data. Give each run its own report path or screenshot folder when repeating it.

## Play and resume

```sh
node tools/basketball-stars-check.cjs
TURBO_RETURN_TO_MENU=1 TURBO_ARTIFACT_DIR="$(mktemp -d)" node tools/basketball-stars-check.cjs
node tools/leaf-blower-check.cjs
TURBO_ROUTING=off TURBO_ARTIFACT_DIR="$(mktemp -d)" node tools/leaf-blower-check.cjs
node tools/original-controls-check.cjs
```

Basketball Stars must score in two-player mode, count down at normal speed, display the final score and accept the next action. The first run starts a rematch. The second returns to the menu. Leaf Blower Revolution must accept input, create a save and backup, then read the saved state after quitting and reopening Chromium.

## Connection loss and media

```sh
TURBO_IDLE_OUTAGE=1 node tools/connection-recovery-check.cjs
node tools/offline-restart-check.cjs
TURBO_REPORT_PATH="$TURBO_ARTIFACT_DIR/boots.json" node tools/offline-boot-check.cjs
node tools/proxy-interaction-check.cjs
node tools/proxy-media-check.cjs
TURBO_PHONE=1 TURBO_BROWSER=webkit node tools/proxy-media-check.cjs
TURBO_PHONE=1 TURBO_BROWSER=firefox node tools/proxy-media-check.cjs
```

The connection test cuts sockets for the test browser alone, including service worker traffic. It also tests browser offline and online events, a missed notification, a saved link, manual retry and play during an outage. The idle case can take over 90 seconds. Media checks use a temporary page in the player and exercise playback, seeking and completion using direct files, routed files and an injected gateway error.

The restart check closes the entire browser twice, once before opening a shared play link and once before returning to the offline home. It checks four moves, including the saved board, Saved and Recent after reconnection. Use the hosted HTTPS target with `TURBO_BROWSER=firefox` or `TURBO_BROWSER=webkit` because these engines can bypass a proxy for loopback addresses.

The boot check starts its own local server when `TURBO_TEST_URL` is unset. It verifies all downloadable files before testing offline starts. A successful start verifies rendering. The gameplay checks above exercise controls and progress.

## Offline updates and recovery

```sh
(
  set -e
  for engine in chromium firefox webkit
  do
    TURBO_BROWSER="$engine" TURBO_REPORT_PATH="$TURBO_ARTIFACT_DIR/$engine.json" node tools/offline-upgrade-check.cjs
  done
)
```

This suite always uses a private local server. It can drop requests, serve a changed byte and hold an update halfway through. Tests check the previous game and saved progress, resumed downloads, storage limits and the service worker upgrade. WebKit tests that reopen pages use disposable disk profiles because closing a private tab can discard stored files. The same-tab tests use private contexts. WebKit reopens pages during a server outage while the browser still reports a connection. Set `TURBO_SILENT_REOPEN=1` to exercise that case on other engines.

## Elapsed time

```sh
TURBO_MINUTES=120 node tools/player-endurance-check.cjs
TURBO_MINUTES=120 node tools/player-suspension-check.cjs
TURBO_CUT_ON_WAKE=1 TURBO_MINUTES=120 TURBO_REPORT_PATH="$TURBO_ARTIFACT_DIR/wake.json" node tools/player-suspension-check.cjs
```

Each command takes the specified time on a real clock, plus setup and verification. The first keeps a tab visible through multiple games. The others freeze the background tab, record timer ticks and check routing on wake. The final run disconnects a running game before bringing it back into view. Use 15 or 30 minutes to check shorter intervals. Inspect the final pass status and elapsed time in each JSON file.

Phone viewports and simulated touch gestures cannot establish behavior on a physical phone. For a hardware check, use an ordinary browser profile, save a move in a downloaded game such as Glow Circuit, close the tab, turn off both Wi-Fi and cellular data and reopen its shared link. Play another turn, restore connectivity and check the board, Saved and Recent. Record the phone model, browser version and steps separately from emulated results.
