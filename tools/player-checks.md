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
node tools/touch-repairs-check.cjs
node tools/emulator-start-check.cjs
node tools/emulator-recovery-check.cjs
node tools/flash-stage-check.cjs
TURBO_FLASH_LOW=1 node tools/flash-stage-check.cjs
TURBO_PHONE=1 node tools/gamemaker-start-check.cjs clkirbysoftandwet clmindwave
TURBO_PHONE=1 TURBO_INTERRUPT=1 TURBO_GAMEMAKER_DELAY=850 node tools/gamemaker-start-check.cjs clnubbysnumberfactory clundertaleyellow
games="clshotout4 clmountainbikeracer clthrowapotatoagain clbabychiccoadventure clsuperoliverworld clsoccerrandomgood cltankpixel clzombierush"
node tools/html5-start-check.cjs $games
TURBO_PHONE=1 node tools/html5-start-check.cjs $games
TURBO_CHECK_ALL=1 node tools/subway-start-check.cjs
node tools/loading-recovery-check.cjs
```

Basketball Stars must score in two-player mode, count down at normal speed, display the final score and accept the next action. The first run starts a rematch. The second returns to the menu.

Leaf Blower Revolution must change its on-screen leaf count during play and show the field again after a full Chromium restart. The test closes the rewards panel if it appears. It decodes the main save and backup independently in Node and compares their full contents, sizes and timestamps with the files the game reads after restart.

The touch checks drag pieces in Block Blast, place and buy cards in Creature Card Idle, unlock level 2 in Super Santa Kicker and aim a photo in We Become What We Behold after rotating the screen. Each game runs in a fresh browser context. The first three checks reload the page to verify saved progress.

The emulator checks cover desktop and touch input, including a Super Nintendo launch that checks for duplicate downloads of the emulator and game. Set `TURBO_LARGE_GAMES=1` to include large downloads in the library checks.

The GameMaker phone checks use a landscape Pixel 7 browser profile. They verify startup, the game canvas, the hidden log panel and entering and leaving fullscreen. The second command delays the setup script and interrupts the first request for part two. Only the interrupted file should download twice. To check gameplay in Nubby’s Number Factory, start a round, drag down to aim and release. Confirm the ball hits pegs and the score changes. Cancel a second gesture and check that the ball stays put until the next launch.

The Flash checks load seven movies with the default preset and Ultra Low. The second run confirms that Ruffle uses the Canvas renderer for the selected 2D games and keeps its usual renderer selection for Peggle. Both runs check movie dimensions and preload requests. Run, Peggle and Flappy Bird also go through rotation and fullscreen checks.

The Subway Surfers check alternates between desktop and phone viewports. It verifies Unity startup and the four numbered parts for each city. The recovery check interrupts two Monaco parts, verifies only those parts retry and checks for uncaught errors. Both checks leave any profile or advertising choices untouched.

## Connection loss and media

```sh
TURBO_IDLE_OUTAGE=1 node tools/connection-recovery-check.cjs
node tools/offline-restart-check.cjs
TURBO_IDLE_OUTAGE=1 TURBO_ARTIFACT_DIR="$(mktemp -d)" node tools/offline-restart-check.cjs
TURBO_REPORT_PATH="$TURBO_ARTIFACT_DIR/boots.json" node tools/offline-boot-check.cjs
node tools/proxy-interaction-check.cjs
node tools/proxy-media-check.cjs
TURBO_PHONE=1 TURBO_BROWSER=webkit node tools/proxy-media-check.cjs
TURBO_PHONE=1 TURBO_BROWSER=firefox node tools/proxy-media-check.cjs
```

The connection test cuts sockets for the test browser alone, including service worker traffic. It also tests browser offline and online events, a missed notification, a saved link, manual retry and play during an outage. The idle case can take over 90 seconds. Media checks use a temporary page in the player and exercise playback, seeking and completion using direct files, routed files and an injected gateway error.

The restart check closes the entire browser twice, once before opening a shared play link and once before returning to the offline home. It checks four moves, including the saved board, Saved and Recent after reconnection. Use the hosted HTTPS target with `TURBO_BROWSER=firefox` or `TURBO_BROWSER=webkit` because these engines can bypass a proxy for loopback addresses.

With `TURBO_IDLE_OUTAGE=1`, the restart test leaves routing off and cuts access while the game is open. The browser still reports that it is online. This test waits for the normal 90-second connection check, plays a turn offline and checks automatic recovery after the second restart. It requires five saved moves.

### Disconnect a Linux network interface

The optional interface check needs Linux with unprivileged user and network namespaces enabled, virtual Ethernet support, `unshare`, `setpriv` and `ip`. Run it as an ordinary user. It only accepts the two production origins above. The setup creates a private network for the browser, with a virtual Ethernet link to an HTTPS tunnel for that origin. It drops the setup capabilities before starting the browser. Host network settings stay unchanged.

```sh
export TURBO_TEST_URL=https://turbogames.vercel.app/
TURBO_ARTIFACT_DIR="$(mktemp -d)" node tools/offline-interface-check.cjs
TURBO_ARTIFACT_DIR="$(mktemp -d)" TURBO_MINUTES=0.18 node tools/offline-interface-check.cjs --wake
```

The first command taps a tile in Glow Circuit, takes the interface down, taps again and quits the browser. Two cold starts check the shared link and offline home. The test restores the interface during play and checks automatic recovery. All five moves must be saved. It records native browser events and checks that the operating system returns `ENETUNREACH` while disconnected.

The second command freezes a background Chromium tab and disconnects it immediately before waking it. The test resumes the paused game, takes a turn offline, reconnects and reopens the saved board. Use `TURBO_MINUTES=15`, `30` or `120` to test longer suspensions. The JSON reports distinguish the browser's network events from the application's status.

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
