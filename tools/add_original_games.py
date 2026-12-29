#!/usr/bin/env python3
"""Add the original TurboGames Arcade games, covers and catalog metadata."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATE = "2026-12-18"
GAMES = [
    ("snake-arena", "Snake Arena", ["arcade", "action"], "Grow the longest snake by eating fruit while dodging walls and your own tail. Each fruit makes the snake a little faster.", "Arrow keys, WASD, or the on-screen pad to turn. Eat fruit and avoid walls and your tail."),
    ("pong-duel", "Pong Duel", ["arcade", "sports", "multiplayer"], "A fast two-player paddle duel with a computer fallback for player two. First paddle to seven points takes the match.", "Player 1: W / S. Player 2: Up / Down arrows or drag the right half. First to 7 wins."),
    ("brick-breaker-blitz", "Brick Breaker Blitz", ["arcade", "action"], "Bounce the ball off your paddle to smash every brick on the board. Clear the wall to unlock a faster, bigger level.", "Move the paddle with mouse, touch, A / D or arrows. Space launches the ball."),
    ("star-defenders", "Star Defenders", ["arcade", "action"], "Defend the bottom of the screen from descending waves of invaders. Every wave moves faster and shoots more often.", "Move with A / D or arrows. Shoot with Space or Z. Click or touch the game to fire."),
    ("rock-blaster", "Rock Blaster", ["arcade", "action"], "Pilot a tiny ship through a wrapping asteroid field. Big rocks split into smaller pieces when you shoot them.", "Rotate with Left / Right or A / D. Thrust with Up or W. Shoot with Space or Z."),
    ("jetpack-ascent", "Jetpack Ascent", ["arcade", "action"], "Boost a jetpack rider through narrow gaps between towers. The towers close in as your score climbs.", "Press Space, Up, W, or tap the screen to boost upward. Fly through the gaps."),
    ("frogger-crossing", "Frogger Crossing", ["arcade", "action"], "Guide a frog across busy traffic lanes and a river full of moving logs. Each safe crossing speeds up the traffic.", "Arrow keys, WASD, or the on-screen pad move the frog one square. Reach the top bank."),
    ("fruit-slice", "Fruit Slice", ["arcade", "action"], "Swipe through flying fruit for combo points and steer clear of the bombs. Three dropped fruit end the round.", "Drag or swipe across fruit to slice it. Do not slice the bombs or drop fruit."),
    ("whack-a-mole", "Whack-a-Mole", ["arcade", "action"], "Tap the moles as they pop out of nine holes before the clock runs out. Moles get quicker as the round goes on.", "Click or tap a mole when it pops up. You have 30 seconds."),
    ("lunar-lander", "Lunar Lander", ["arcade", "action"], "Guide a lander down to the green pad with limited fuel. Land gently and upright to score a touchdown bonus.", "Left / Right rotate, Up or Space thrusts. Land slowly and upright on the flat pad."),
    ("tank-duel", "Tank Duel", ["action", "multiplayer", "arcade"], "Two tanks face off around a small arena of cover blocks. Each hit resets the round; first tank to three hits wins.", "Player 1: A / D rotate, W / S drive, Space fires. Player 2: arrows drive and Enter fires."),
    ("zombie-survival", "Zombie Survival", ["horror", "action"], "Hold off an endless horde of zombies in the dark. Waves grow larger and faster while you move, aim and shoot.", "Move with WASD or arrows. Aim with the mouse and click, or press Space to auto-aim and fire."),
    ("dungeon-escape", "Dungeon Escape", ["horror", "adventure", "puzzle"], "Explore a haunted maze, collect every key and reach the glowing exit. Every move lets the spirits step closer.", "Arrow keys or WASD move one square. Collect all keys, then reach the glowing exit."),
    ("dark-maze", "Dark Maze", ["horror", "adventure"], "Search a pitch-black labyrinth for five lanterns with only a small circle of light. Shadows patrol the halls.", "Move with WASD or arrows. Find five lanterns, then return to the green exit at the start."),
    ("match-three", "Match Three Gems", ["puzzle", "arcade"], "Swap neighbouring gems to line up three or more of a kind. Cascades multiply your score before the timer runs out.", "Click a gem then an adjacent gem to swap. Match three or more in 75 seconds."),
    ("tic-tac-toe", "Tic-Tac-Toe", ["puzzle", "multiplayer"], "Classic three-in-a-row against a computer that plays a perfect game. Try to force a draw or catch a mistake.", "Click or tap an empty square to place X. The computer plays O."),
    ("connect-four", "Connect Four", ["puzzle", "multiplayer", "strategy"], "Drop discs into a seven-column grid and connect four in any direction. The computer blocks threats and takes open wins.", "Click or tap a column to drop a red disc. The computer plays yellow."),
    ("memory-match", "Memory Match", ["puzzle"], "Turn over cards two at a time and remember where each symbol hides. Clear all eight pairs in as few moves as possible.", "Click or tap two cards to turn them over. Match all eight pairs."),
    ("minesweeper", "Minesweeper", ["puzzle", "strategy"], "Reveal a nine-by-nine field without touching a mine. Numbers show how many mines sit in the neighbouring squares.", "Click to reveal. Right-click, long-press, or press F on a selected square to flag."),
    ("lights-out", "Lights Out", ["puzzle", "strategy"], "Click a light to toggle it and its neighbours until the whole board goes dark. Every solved board starts a larger puzzle.", "Click a light to toggle it and its neighbours. Turn every light off."),
    ("simon-says", "Simon Says", ["puzzle"], "Watch a growing sequence of coloured pads and repeat it from memory. Each round adds one more step.", "Watch the pads flash, then click or tap them in the same order."),
    ("mini-sudoku", "Mini Sudoku 4×4", ["puzzle", "strategy"], "A compact four-by-four Sudoku you can finish in a few minutes. Every row, column and box needs the digits one to four.", "Click a square, then click a number or press 1-4. Fill every row, column and 2x2 box."),
    ("battleship", "Battleship Grid", ["strategy", "puzzle"], "Hunt down three hidden enemy ships on an eight-by-eight grid while protecting your own fleet. Hit markers show where shots land.", "Click a square on the enemy grid to fire. Sink all three ships first."),
    ("checkers", "Checkers Classic", ["strategy", "puzzle", "multiplayer"], "Move red pieces diagonally and jump over the computer's dark pieces. Captures are mandatory and kings move both ways.", "Click a red piece, then a highlighted square. Jumps capture. Crown kings at the top row."),
    ("top-down-racer", "Top-Down Racer", ["racing", "action"], "Race counter-clockwise around a ring circuit, hitting four checkpoints each lap. Three laps, with a best-lap time to beat.", "Up accelerates, Down brakes, Left / Right steer. Pass all four checkpoints for three laps."),
    ("lane-rush", "Lane Rush", ["racing", "action"], "Weave between four lanes of traffic as the road gets faster. Every car you pass adds score; one touch ends the run.", "Left / Right, A / D, tap a side of the road, or use the pad to switch lanes."),
    ("stunt-rider", "Stunt Rider", ["racing", "action"], "Jump a dirt bike over rocks and grab stars along the track. Use a double jump to clear the bigger obstacles.", "Press Space, Up, W, or tap to jump. Press again in the air for a double jump."),
    ("penalty-kick", "Penalty Kick", ["sports", "arcade"], "Aim and power up five penalty kicks against a diving goalkeeper. Pick your corner carefully to beat the keeper.", "Click, tap, or press Space to lock aim, then click again to set power and shoot."),
    ("hoops-shot", "Hoops Shot", ["sports", "arcade"], "Sink as many baskets as you can in sixty seconds while the hoop slides across the court. Angle and power both matter.", "Click to lock the angle, then click again to set power. Score in 60 seconds."),
    ("air-hockey", "Air Hockey Duel", ["sports", "multiplayer", "arcade"], "A quick two-player air hockey match with a computer fallback on the right mallet. First mallet to seven goals wins.", "P1: W / S or drag left. P2: Up / Down arrows or drag right. First to 7 wins."),
    ("darts-3000", "Darts 3000", ["sports", "arcade"], "Throw twelve darts at a ringed target where every band has a different value. Bullseyes score fifty points.", "Click or tap the board to throw. Closer to the centre scores more."),
    ("rhythm-tap", "Rhythm Tap", ["rhythm", "arcade"], "Tap falling notes in four lanes as they cross the line. Stay accurate to build a combo and raise your score.", "Press D, F, J, K when notes reach the line, or tap a lane on a touch screen."),
    ("sokoban", "Sokoban Warehouse", ["puzzle", "strategy"], "Push every wooden crate onto a glowing target in a compact warehouse. Two floors, with a move counter to beat.", "Arrow keys, WASD, or the on-screen pad move the player. Push crates onto targets. Press R to restart."),
    ("sliding-fifteen", "Sliding Fifteen", ["puzzle"], "Slide numbered tiles around a four-by-four tray until one through fifteen sit in order. Every shuffle is solvable.", "Click or tap a tile next to the empty space, or use arrow keys. Put numbers 1 to 15 in order."),
    ("code-breaker", "Code Breaker", ["puzzle", "strategy"], "Deduce a secret four-colour code in ten guesses. White and hollow pegs show exact and misplaced colours.", "Tap a colour or press 1-4 to add it. Enter or Submit checks the guess. Backspace removes one pebble."),
    ("peg-solitaire", "Peg Solitaire", ["puzzle"], "Jump pegs over their neighbours on a classic cross board. Clear the board down to a single peg.", "Click a peg, then click a hole two spaces away to jump over a neighbour."),
    ("word-hunt", "Word Hunt", ["puzzle"], "Find four hidden words in a grid of letters before the list fills up. Words can run in any straight direction.", "Drag across adjacent letters, horizontally, vertically or diagonally, to highlight each word."),
    ("block-cascade", "Block Cascade", ["puzzle", "arcade"], "Stack falling tetrominoes and clear full rows before the blocks reach the top. Speed rises as the floor clears.", "Left / Right move, Up rotates, Down soft drops, and Space or Z hard drops."),
    ("bomber-grid", "Bomber Grid", ["action", "arcade"], "Trap and blast creeping enemies in a brick warehouse using timed bombs. Clear every enemy to open the next floor.", "Arrow keys, WASD, or the pad move one square. Space, Enter, or BOMB places a bomb."),
    ("sky-shield", "Sky Shield", ["action", "arcade"], "Defend five cities from falling missiles with timed interceptor blasts. Waves grow larger and faster.", "Move the pointer to aim and click or press Space to launch an interceptor."),
    ("neon-pinball", "Neon Pinball", ["arcade", "action"], "Keep a glowing ball alive between two flippers, bounce off bumpers and rack up points with three balls.", "Left / A or tap the left half for the left flipper. Right / D or tap the right half for the right flipper. Space launches."),
    ("tower-stack", "Tower Stack", ["arcade", "action"], "Drop moving blocks onto a growing skyscraper and trim the overhang. Perfect alignments keep your tower wide.", "Press Space, click, tap, or use DROP to place the moving block."),
    ("mini-putt", "Mini Putt", ["sports", "arcade"], "Putt a golf ball around three small obstacle courses and sink it in the cup with as few strokes as you can.", "Press, drag, or tap where you want the ball to go and release. Longer aim lines hit harder."),
    ("bowling", "Ten Pin Bowling", ["sports", "arcade"], "Aim, charge and release a bowling ball down the lane at a ten-pin rack. Five frames, two rolls each.", "Move the pointer to aim, hold click or touch to charge power, then release to bowl."),
    ("bullseye-archery", "Bullseye Archery", ["sports"], "Shoot five arrows at a moving target in the wind. Hold longer to add power and aim for the golden centre.", "Aim with the pointer or finger, hold to charge power, then release to shoot."),
    ("alpine-slalom", "Alpine Slalom", ["racing", "sports"], "Steer a skier down a speeding snow slope, pass through each pair of flag gates and dodge the pine trees.", "Left / Right, A / D, or the on-screen pad steer the skier."),
    ("nitro-drag", "Nitro Drag", ["racing", "action"], "Launch at the green light and shift gears near the sweet spot on the rev gauge to finish a quarter mile fast.", "Press Space, click, tap, or SHIFT at green to launch, then shift again near the green line."),
    ("mancala", "Mancala", ["puzzle", "strategy"], "Sow stones around fourteen pits and collect them in your store. Capture your opponent's side and finish with the most stones.", "Click or tap one of your six bottom pits to sow the stones."),
]

def game_bundles():
    """Find each game's registration so launchers only load their own code."""
    bundles = {}
    for path in sorted((ROOT / "library-source/original-arcade").glob("games-*.js")):
        source = path.read_text(encoding="utf-8")
        for game in re.findall(r'TGO\.def\(\{\s*id:\s*"([a-z0-9-]+)"', source):
            if game in bundles:
                raise ValueError(f"Duplicate game registration for {game}")
            bundles[game] = path.name
    missing = {game[0] for game in GAMES} - bundles.keys()
    if missing:
        raise ValueError(f"No game script found for {sorted(missing)}")
    return bundles


PALETTES = [
    ("#0b1b2b", "#0e5b66", "#d6ff64"), ("#160b24", "#55238a", "#ff8fd8"), ("#0a1b16", "#126b52", "#8cff98"),
    ("#1c0e12", "#7b2735", "#ffb86b"), ("#101426", "#273d7a", "#6ee7f2"), ("#1a1307", "#805a18", "#ffe66d"),
    ("#0d1620", "#1f4a66", "#ffb86b"), ("#1c0b1a", "#7a2554", "#ffd0e4"), ("#111a0c", "#3f6b22", "#d6ff64"),
    ("#0a1322", "#2b4f8a", "#c7d4e6"), ("#160c0c", "#6b2b2b", "#ff8fb3"), ("#0a1710", "#1f5a35", "#8cff98"),
    ("#0d0f1a", "#3a356b", "#b7a6ff"), ("#070a12", "#1d2a45", "#ffe66d"), ("#140d24", "#5a2e8a", "#ff8fd8"),
    ("#0c1524", "#1a4f7a", "#d6ff64"), ("#0f1422", "#31539a", "#ffe66d"), ("#1a1024", "#6b3d8a", "#ffd0e4"),
    ("#0f151c", "#31526b", "#6ee7f2"), ("#181208", "#7a5a17", "#ffe66d"), ("#101322", "#4b3c8a", "#8cff98"),
    ("#101a0e", "#3e6d2d", "#d6ff64"), ("#0b1622", "#1f5b80", "#ffb86b"), ("#1a0d12", "#742c3e", "#ff8fb3"),
    ("#11131c", "#3a4b7a", "#d6ff64"), ("#121a0f", "#3d6a29", "#ffe66d"), ("#1c1108", "#7b4a1b", "#ffb86b"),
    ("#0d1b14", "#1f6b4a", "#d6ff64"), ("#1a0f05", "#8a4a15", "#ffd36b"), ("#091722", "#1a5a7a", "#6ee7f2"),
    ("#180b17", "#6b254f", "#ffd0e4"), ("#0b1020", "#3a2b8a", "#8cff98"),
]


def cover_svg(title, genres, hue_idx):
    bg, mid, accent = PALETTES[hue_idx % len(PALETTES)]
    genre = genres[0]
    if genre == "racing":
        art = f'''<path d="M140 480L330 200h70L480 480Z" fill="#1a2430"/><path d="M300 480L372 215h30L440 480Z" fill="#2c3a4d"/>
        <path d="M150 470L325 235M465 470L410 250" stroke="{accent}" stroke-width="6" stroke-dasharray="22 18"/>
        <rect x="300" y="70" width="120" height="90" fill="{accent}"/><g fill="{bg}">{"".join(f'<rect x="{300+i*30}" y="{70+j*30}" width="30" height="20"/>' for i in range(4) for j in range(3) if (i+j)%2==0)}</g>'''
    elif genre == "sports":
        art = f'''<circle cx="240" cy="250" r="112" fill="{accent}"/><circle cx="240" cy="250" r="112" fill="none" stroke="{bg}" stroke-width="7"/>
        <path d="M130 250h220M240 140c-46 68-46 152 0 220M240 140c46 68 46 152 0 220" fill="none" stroke="{bg}" stroke-width="7"/>'''
    elif genre == "horror":
        art = f'''<circle cx="330" cy="150" r="78" fill="{accent}" opacity=".88"/><circle cx="300" cy="132" r="72" fill="{bg}"/>
        <path d="M0 480V330l70-90 55 70 70-110 80 105 75-65 90 95v145Z" fill="#070b12"/>
        <g fill="{accent}"><rect x="180" y="318" width="26" height="14" rx="5"/><rect x="230" y="318" width="26" height="14" rx="5"/><rect x="360" y="340" width="22" height="12" rx="5"/><rect x="402" y="340" width="22" height="12" rx="5"/></g>'''
    elif genre == "rhythm":
        bars = "".join(f'<rect x="{76+i*48}" y="{390-h}" width="30" height="{h}" rx="8" fill="{accent}" opacity="{0.55+0.45*((i*7)%5)/4:.2f}"/>' for i, h in enumerate([90, 180, 130, 240, 160, 280, 200, 120]))
        art = bars + f'<path d="M70 420h340" stroke="{accent}" stroke-width="5" opacity=".6"/>'
    elif genre in ("puzzle", "strategy"):
        cells = ["◆", "▲", "●", "■", "★", "◆", "●", "▲", "■"]
        art = "".join(f'<rect x="{118+(i%3)*82}" y="{128+(i//3)*82}" width="68" height="68" rx="15" fill="{accent if i in (0,4,8) else mid}" opacity="{1 if i in (0,4,8) else .85}"/><text x="{152+(i%3)*82}" y="{175+(i//3)*82}" font-size="34" text-anchor="middle" fill="{bg}">{cells[i]}</text>' for i in range(9))
    elif genre == "adventure":
        art = f'''<path d="M240 110l118 68v136l-118 68-118-68V178Z" fill="{mid}" stroke="{accent}" stroke-width="8"/>
        <path d="M198 250h84M240 208v84" stroke="{accent}" stroke-width="12" stroke-linecap="round"/>'''
    else:
        art = f'''<circle cx="240" cy="245" r="128" fill="none" stroke="{accent}" stroke-width="12" opacity=".8"/>
        <circle cx="240" cy="245" r="76" fill="none" stroke="{accent}" stroke-width="7" opacity=".55"/>
        <path d="M240 78v92M240 320v92M74 245h92M314 245h92" stroke="{accent}" stroke-width="9" stroke-linecap="round"/>
        <circle cx="240" cy="245" r="18" fill="{accent}"/>
        <rect x="88" y="86" width="30" height="30" rx="6" fill="{accent}" opacity=".8"/><rect x="362" y="372" width="36" height="36" rx="8" fill="{accent}" opacity=".7"/>'''
    lines = title.split(" ")
    if len(lines) > 2 and len(title) > 15:
        mid_line = len(lines) // 2
        lines = [" ".join(lines[:mid_line]), " ".join(lines[mid_line:])]
    title_svg = "".join(f'<text x="240" y="{438 + i*30}" font-family="Trebuchet MS, Segoe UI, sans-serif" font-weight="800" font-size="{28 if len(line) > 13 else 32}" text-anchor="middle" fill="#f6f8fc">{line}</text>' for i, line in enumerate(lines[:2]))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" role="img" aria-label="{title} original arcade cover">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{bg}"/><stop offset="1" stop-color="{mid}"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".38" r=".6"><stop stop-color="{accent}" stop-opacity=".28"/><stop offset="1" stop-color="{accent}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="480" height="480" fill="url(#bg)"/><rect width="480" height="480" fill="url(#glow)"/>
  <g opacity=".14" fill="{accent}"><circle cx="56" cy="62" r="5"/><circle cx="424" cy="92" r="4"/><circle cx="72" cy="396" r="4"/><circle cx="410" cy="402" r="6"/></g>
  {art}
  <rect x="18" y="18" width="444" height="444" rx="26" fill="none" stroke="#ffffff22" stroke-width="2"/>
  {title_svg}
</svg>'''


def main():
    raw = (ROOT / "catalog.js").read_text(encoding="utf-8")
    prefix, body = raw.split("=", 1)
    items = json.loads(body.strip().rstrip(";"))
    original = len(items)
    by_id = {item["id"]: item for item in items}
    covers_dir = ROOT / "assets/covers/arcade"
    covers_dir.mkdir(parents=True, exist_ok=True)
    art_path = ROOT / "artwork.json"
    artwork = json.loads(art_path.read_text(encoding="utf-8"))
    added = 0
    bundles = game_bundles()
    for idx, (gid, title, genres, desc, controls) in enumerate(GAMES):
        item_id = f"library-source/html5-games/tgo-{gid}.html"
        wrapper = ROOT / "library-source/html5-games" / f"tgo-{gid}.html"
        scripts = "".join(f'<script src="{name}"></script>' for name in ("core.js", bundles[gid]))
        wrapper.write_text(f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>{title} · TurboGames Original</title>
  <base href="../../library-source/original-arcade/">
</head>
<body>
  <script>window.ORIGINAL_GAME={json.dumps(gid)};</script>
  {scripts}
</body>
</html>
''', encoding="utf-8")
        cover_rel = f"assets/covers/arcade/tgo-{gid}.svg"
        (ROOT / cover_rel).write_text(cover_svg(title, genres, idx), encoding="utf-8")
        if item_id in by_id:
            continue
        clean_genres = list(dict.fromkeys({"strategy": "puzzle", "memory": "puzzle"}.get(g, g) for g in genres))
        tags = ["original", "turbo original", "html5", "touch", "local"] + genres + [gid.replace("-", " ")]
        tags = list(dict.fromkeys(tags))
        item = {
            "id": item_id,
            "title": title,
            "category": "games",
            "tags": tags,
            "art": "default",
            "source": item_id,
            "featured": False,
            "isNew": True,
            "genres": clean_genres,
            "genreHints": clean_genres,
            "image": cover_rel,
            "imageType": "arcade-illustration",
            "addedAt": DATE,
            "updatedAt": DATE,
            "description": desc,
            "controls": controls,
        }
        items.append(item)
        by_id[item_id] = item
        artwork[item_id] = {
            "image": cover_rel,
            "type": "arcade-illustration",
            "source": item_id,
            "attribution": "Original cover art created for TurboGames.",
            "captureType": "illustration",
        }
        added += 1
    repaired = [
        "clangrybirdsonline", "clclassof09", "clcoldfront", "cldeadplate", "cldogeminer",
        "clhumanexpenditureprogram", "cljellymario", "clminicrossword", "clminiflips",
        "clmonstertracks", "clmotox3m2", "cloddbotout", "clsaihatestation",
        "clmotox3mpoolparty", "cldriftboss", "cldoodlejumpgoober", "clstickmanhook",
    ]
    touched = 0
    for slug in repaired:
        item = by_id.get(f"library-source/html5-games/{slug}.html")
        if item:
            item["updatedAt"] = DATE
            touched += 1
    (ROOT / "catalog.js").write_text(prefix + "=" + json.dumps(items, ensure_ascii=False, separators=(",", ":")) + ";", encoding="utf-8")
    art_path.write_text(json.dumps(artwork, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"catalog {original} -> {len(items)} (+{added}); updated {touched} repaired entries; artwork {len(artwork)}")


if __name__ == "__main__":
    main()
