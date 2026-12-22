# Original Arcade Games: Improvement Report

All 48 `tgo-*` games and the shared `library-source/original-arcade/core.js` engine were reviewed and upgraded.
Game ids, titles, genres, catalog entries, covers and links are unchanged. Existing best-score keys (`turbo-original-best:<id>`) still load and display.

## Shared engine improvements

- Start menu with real mode choices for every game and a short interactive tutorial list.
- Original sound effects made with the Web Audio API, with a mute button (saved between visits).
- Particle effects, floating score text and screen shake helpers.
- Personal best saving kept compatible with old scores. Per-mode bests and play/win stats are stored too.
- Better end screen: score, best, "New best!", win or loss title, Play again and Change mode.
- Pause overlay with Resume and Restart. `P` pauses, `R` restarts, `P` on the menu/keyboard `Enter` starts.
- Mobile controls now support several action buttons per game. HUD has Mode, Pause, Restart, Mute and Fullscreen buttons.
- Auto-pause when the tab is hidden and a safer touch/pointer flow.

## How each game was improved

### Arcade action
- **Snake Arena**: Classic, Portal Walls and Practice modes. Golden fruit, combo bonus, input queue that prevents reverse crashes, speed ramp, effects and sound.
- **Pong Duel**: CPU, Hard CPU and local 2-player modes. Paddle-angle spin, faster rallies, clear first-to-7 win, drag controls for both halves.
- **Brick Breaker Blitz**: Campaign with 6 patterned levels and a win, Endless and Practice modes. Armoured bricks, four power-ups, multi-ball and clean lives/restart.
- **Star Defenders**: 10-wave campaign with bosses, endless Arcade and Blitz modes. Diving and armoured enemies, aimed shots, shield/rapid/triple power-ups.
- **Rock Blaster**: Classic, Shield Runner and Speed Swarm modes. Warp jump, flying saucer enemy, triple-shot and shield pickups, splitting rocks and waves.
- **Jetpack Ascent**: Classic, Practice and Rush modes. Coins through gaps, checkpoints, moving gaps and hold-to-boost physics with particles.
- **Frogger Crossing**: Classic, Rush and Practice modes. Lives, attempt timer, faster traffic, corrected car/log collision and multi-bank win goal.
- **Fruit Slice**: Classic, Zen and Rush modes. Sliced halves, golden fruit, combos, bombs, splash particles and lives.
- **Whack-a-Mole**: Classic 30s, Marathon 60s and Perfection modes. Multiple moles, golden moles, bombs with penalties, streak bonus and hammer cursor.
- **Lunar Lander**: Cadet, Classic and Storm modes. Three landing pads, three attempts, moving pad and wind in Storm, thrust particles and refuelling.
- **Tank Duel**: CPU, Commander CPU and 2-player modes. Better AI, round reset, obstacles fixed, shield/rapid pickups, best-of rounds and effects.
- **Zombie Survival**: 8-wave campaign, Endless and Blitz modes. Walker/runner/brute zombies, medkit/rapid/spread pickups and real wave progression.
- **Dungeon Escape**: Classic, Relaxed and Hunted modes. Fixed key/exit logic, five floors, spirit speed variants and safer spawns.
- **Dark Maze**: Explorer, Classic and Nightmare modes. Floor goals with a win, lanterns widen the light, shadow speed/count variants.

### Puzzle and strategy
- **Match Three Gems**: 75s Rush, 20 Moves and Relaxed modes. Safe board generation, deadlock reshuffle, cascades, line-clear gem, particles and sound.
- **Tic-Tac-Toe**: Smart CPU, Easy CPU, Perfect CPU (alpha-beta minimax) and local 2-player modes. Winning-line highlight, records saved and round score.
- **Connect Four**: CPU, Hard CPU and 2-player modes. Smarter AI with win/block/planning, winning-line highlight, column preview and saved records.
- **Memory Match**: 4×4 Classic, Quick 4×3 and Timed Challenge modes. Streak bonus, star rating, best moves/time saving and flip effects.
- **Minesweeper**: Easy 9×9, Medium 12×10 and Hard 14×10. First-click safe zone, flood reveal, chord opening, flag modes, timer and best time.
- **Lights Out**: Classic, Blitz and Giant 6×6 modes. Solvable boards only, move limit, timer bonuses, keyboard cursor and solved-board effects.
- **Simon Says**: Classic, Speed and Practice/Zen modes. Three lives, per-pad tones, speed ramp, keyboard alternatives and longest-sequence scoring.
- **Mini Sudoku 4×4**: Easy, Hard and 6×6 modes. Unique-solution puzzles, conflict highlight, clear/hint buttons, mistake limit and best time saved.
- **Battleship Grid**: Easy, Classic and Admiral CPU modes. Smarter hunt/target AI, fleet objects, sunk detection, accuracy and fleet status.
- **Checkers Classic**: Easy, Normal, Hard CPU and local 2-player modes. Depth-limited AI, mandatory captures, chain jumps, promotion and move hints.
- **Sokoban Warehouse**: Classic, Moves and Time Attack modes. Seven floors, undo, move limits, timers and completion flow.
- **Sliding Fifteen**: 3×3, 4×4 and 5×5 modes. Solvable shuffles, move count, win state and Play again.
- **Code Breaker**: Classic (4 colours), Expert (6 colours) and Blitz (8 tries). Accurate black/white pegs and keyboard/button controls.
- **Peg Solitaire**: English Cross, Small Square and European boards. Legal-target hints, undo and accurate jump rules.
- **Word Hunt**: Classic, Blitz 60s and Marathon modes. Larger word bank, hints with cooldown, combo scoring and diagonal/wrap-free selection.
- **Block Cascade**: Classic, Sprint 40 lines and Marathon 100 lines. Next piece, ghost piece, lock delay, line-clear effects and mobile buttons.
- **Bomber Grid**: Adventure and Hardcore modes. Lives, upgrade pickups, smarter enemy avoidance, clearer blasts and effects.
- **Sky Shield**: Normal 8 waves, Hard 12 waves and Endless modes. More cities, missile scaling, blast radius feedback and wave goals.
- **Neon Pinball**: 3-ball, 5-ball and Turbo 90s modes. Multiball, extra ball, ball save, flipper physics and drain detection.
- **Tower Stack**: Normal, Hard and Zen modes. Three lives, combo announcements, shrinking blocks, speed ramp, debris particles and sound.
- **Mini Putt**: Three 9-hole courses (Mint Coast, Sunset Dunes, Neon Peaks). Par scoring, sand, water, boost pads and moving hazards.
- **Bullseye Archery**: 5-arrow, 10-arrow and Storm modes. Strong wind, faster target, ring scoring, gold streak bonus and best score.
- **Ten Pin Bowling**: 5-frame and 10-frame games with targets. Full pin physics, strikes/spares with bonus scoring, tenth-frame rules and saved best.
- **Alpine Slalom**: Classic, Practice and Hard modes. Gate sequence and clean-pass detection, trees, streak scoring, speed ramp and 15/20-gate win goal.
- **Nitro Drag**: Rookie, Pro and Ace modes. Green-light launch window, RPM shift zones, rival time, reaction bonus, saved best ET and effects.
- **Mancala**: Casual CPU, Sharp CPU (look-ahead) and local 2-player modes. Correct capture/extra-turn rules, last-move highlight, saved record.

### Racing, sports and rhythm
- **Top-Down Racer**: 3 Laps, 5 Laps and Time Trial modes. Ordered checkpoints and correct laps, AI rivals, nitro pickups, skid marks and saved best lap.
- **Lane Rush**: City, Rush and Endless modes. Near-miss bonuses, coins, nitro, oil slicks and fixed score updates.
- **Stunt Rider**: Endless, 60s and Trick Attack modes. Air spins with flip bonuses, ramps, double jump and saved best distance.
- **Penalty Kick**: 5 kicks, 10 kicks and Sudden Death modes. Moving aim reticle, power bar, keeper AI, post hits and saved streak.
- **Hoops Shot**: 60s, 30s and Endless (3 misses) modes. Moving hoop, 3-point long shots, swish/combo bonuses and trajectory guide.
- **Air Hockey Duel**: CPU, Hard CPU and 2-player modes. Mallet momentum physics, fixed goals/serves and correct winner text.
- **Darts 3000**: 12-dart, 9-dart and Moving Board modes. Full single/double/triple rings, bulls, aim crosshair, saved best and win target.
- **Rhythm Tap**: Normal, Fast and Endless modes. Beat charts, Perfect/Good/Miss judging, combo multiplier, lane tones and summary.
- **Penalty Kick, Hoops Shot, Air Hockey, Darts, Rhythm Tap**: all have tutorials, sound effects, particle feedback, pause/restart and saved records.

## Checks run

- Headless rule smoke test: all 48 games × 3 modes (144 modes), 2,600 frames each with random input, restart checks, no runtime errors.
- `node --check` on all 8 shared/game files: passed.
- Browser player checks on all 48 games: start menu, mode buttons, tutorial list, game start, no page errors.
- Full rounds played in the website player:
  - Snake Arena: legacy best 42 preserved, lose by wall, Play again, Restart, score reset.
  - Darts 3000: complete 12-dart round (300 points), best saved, Play again reset.
  - Ten Pin Bowling: complete 5-frame round, best score saved.
  - Nitro Drag: complete quarter-mile run, win overlay, best ET saved.
  - Tic-Tac-Toe: win overlay via core win path, best saved, Play again reset.
  - Air Hockey: Pause/Resume test.
- Mobile viewport 390×844: menu fits, HUD fits, game starts and responds.
- Game ids, titles and genres match the previous commit.

## Limits

- Controller hardware was not part of this task; the games keep keyboard and touch controls.
- Local preview proxy blocked game scripts in the sandboxed player, so full player checks locally used an added `allow-same-origin` flag; production strict-sandbox checks are done after deploy.
- Balance values were tuned from automated runs, not long human play sessions.
