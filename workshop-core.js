/* TurboGames Workshop — pure level rules, validation, sharing and storage helpers.
   Shared by the browser pages and the Node tests. No DOM or storage access here.
   Only data is handled: imported levels are never executed. */
(function attachWorkshopCore(root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TurboWorkshopCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildWorkshopCore() {
  "use strict";

  const SCHEMA = 1;
  const CODE_PREFIX = "w1.";
  const GAME_ID = "sokoban";
  const NAME_MAX = 40;
  const LIMITS = Object.freeze({ colsMin: 4, colsMax: 14, rowsMin: 4, rowsMax: 14, cellsMax: 196 });
  const DRAFT_LIMIT = 20;
  const LEVEL_LIMIT = 100;
  const MAX_MOVES = 100000;
  const ALLOWED_CHARS = Object.freeze(["#", " ", "@", "$", ".", "*", "+"]);
  const CHAR_SET = /^[# @$.*+]+$/;
  const ID_RE = /^w-[a-z0-9-]{4,40}$/;
  const CODE_BODY_RE = /^[A-Za-z0-9_-]+$/;
  const TILES = Object.freeze({
    wall: "#", floor: " ", player: "@", crate: "$", goal: ".", crateOnGoal: "*", playerOnGoal: "+"
  });
  const TOOLS = Object.freeze([
    { id: "wall", label: "Wall", char: "#", hint: "Blocks movement and pushes." },
    { id: "floor", label: "Floor", char: " ", hint: "Empty floor. Clears the tile." },
    { id: "crate", label: "Crate", char: "$", hint: "Push it onto a goal." },
    { id: "goal", label: "Goal", char: ".", hint: "A crate must finish here." },
    { id: "player", label: "Player", char: "@", hint: "Start tile. Only one is allowed." }
  ]);
  const DIFFICULTIES = Object.freeze([
    { id: "easy", label: "Easy", note: "1–2 crates. A quick warm-up." },
    { id: "medium", label: "Medium", note: "2–3 crates. Needs a small plan." },
    { id: "hard", label: "Hard", note: "3–4 crates. Think ahead." },
    { id: "expert", label: "Expert", note: "4 or more crates. A real puzzle." }
  ]);
  const DIFFICULTY_IDS = Object.freeze(DIFFICULTIES.map(item => item.id));
  const profileKey = logical => (typeof window !== "undefined" && window.TurboProfiles?.key) ? window.TurboProfiles.key(logical) : "turbogames:" + logical;
  const KEYS = Object.freeze({
    drafts: profileKey("workshop:drafts"),
    levels: profileKey("workshop:levels"),
    prefs: profileKey("workshop:prefs")
  });
  /* Additional original puzzle games can register here later. Each game keeps
     its own validator, level format and play page. Sokoban Warehouse is first. */
  const GAMES = Object.freeze({
    sokoban: Object.freeze({
      id: "sokoban",
      title: "Sokoban Warehouse",
      tag: "Push puzzle",
      controls: "Arrow keys, WASD, or the on-screen pad move the player. Z or Undo steps back. R restarts.",
      playPage: "workshop-play.html",
      tileLegend: "Walls block. Push crates onto goals. You cannot pull."
    })
  });

  /* ---------- Original example levels ---------- */
  const EXAMPLES = Object.freeze([
    Object.freeze({
      id: "example-opening-shift", name: "Opening Shift", difficulty: "easy",
      tip: "Push the crate in a straight line toward the goal.",
      rows: Object.freeze(["########", "#      #", "# @$  .#", "#      #", "#      #", "########"])
    }),
    Object.freeze({
      id: "example-two-to-go", name: "Two to Go", difficulty: "easy",
      tip: "Finish the top crate first. There is a clear path to the lower one.",
      rows: Object.freeze(["########", "#  .   #", "#  $   #", "#  @   #", "#     ##", "#  $ . #", "########"])
    }),
    Object.freeze({
      id: "example-corner-office", name: "Corner Office", difficulty: "medium",
      tip: "Walk around the centre wall to reach the right side.",
      rows: Object.freeze(["#########", "#   #   #", "# . # . #", "# $ @ $ #", "#   #   #", "#       #", "#########"])
    }),
    Object.freeze({
      id: "example-cross-dock", name: "Cross Dock", difficulty: "medium",
      tip: "Swap the two crates across the bay. The centre post is in your way.",
      rows: Object.freeze(["##########", "#        #", "#  $  .  #", "#  @     #", "#     #  #", "#  .  $  #", "#        #", "##########"])
    }),
    Object.freeze({
      id: "example-night-freight", name: "Night Freight", difficulty: "hard",
      tip: "Clear the top crates first, then work the lower pair around the pillars.",
      rows: Object.freeze(["##########", "#   #    #", "# . # .  #", "# $ # $  #", "#   @    #", "#  ###   #", "#  $  $  #", "# .    . #", "##########"])
    })
  ]);

  /* ---------- Interactive tutorial ---------- */
  const TUTORIAL = Object.freeze([
    Object.freeze({
      id: "move", title: "Move the keeper", rule: "moved",
      text: "Move the keeper with the arrow keys, the W A S D keys, or the on-screen pad.",
      tip: "Every push starts with a walk. Try one step in any direction.",
      rows: Object.freeze(["#####", "#   #", "# @ #", "#   #", "#####"])
    }),
    Object.freeze({
      id: "push", title: "Push a crate", rule: "pushed",
      text: "Walk into a crate to push it one tile. You can only push, never pull.",
      tip: "Stand to the left of the crate and step right.",
      rows: Object.freeze(["######", "#    #", "# @$ #", "#    #", "######"])
    }),
    Object.freeze({
      id: "goal", title: "Fill the goal", rule: "solved",
      text: "Push the crate onto the glowing goal. When every goal holds a crate, the floor is solved.",
      tip: "Walk below the crate and push it up, then walk around the right side and push it left.",
      rows: Object.freeze(["######", "# .  #", "# @$ #", "#    #", "######"])
    }),
    Object.freeze({
      id: "undo", title: "Undo a mistake", rule: "push-then-undo",
      text: "Push the crate once. Then press Undo to step back.",
      tip: "Undo reverses one move, including its push.",
      rows: Object.freeze(["#######", "# .   #", "#  $  #", "#  @  #", "#     #", "#######"])
    }),
    Object.freeze({
      id: "wall", title: "Build a wall", rule: "editor-wall",
      text: "In the editor you place tiles yourself. Pick the Wall tool and tap the marked tile.",
      tip: "In the full editor you can also drag a tool onto the grid.",
      rows: Object.freeze(["#####", "#   #", "#   #", "#   #", "#####"]),
      target: Object.freeze({ x: 1, y: 1 })
    })
  ]);

  /* ---------- Text and small helpers ---------- */
  function clampInt(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, Math.floor(n)));
  }
  function cleanText(value, max) {
    return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max == null ? NAME_MAX : max);
  }
  function makeId(prefix, rng) {
    const random = typeof rng === "function" ? rng : Math.random;
    const rand = Math.floor(random() * 36 ** 6).toString(36).padStart(6, "0");
    return `${prefix || "w"}-${Date.now().toString(36)}-${rand}`;
  }
  function isPlainObject(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }
  function formatDate(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    try {
      return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch { return date.toISOString().slice(0, 16).replace("T", " "); }
  }
  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }
  function difficultyOf(id) {
    return DIFFICULTIES.find(item => item.id === id) || DIFFICULTIES[0];
  }
  function toolOf(id) {
    return TOOLS.find(item => item.id === id) || TOOLS[1];
  }

  /* ---------- Rows and tiles ---------- */
  function normalizeRows(rows) {
    if (!Array.isArray(rows)) return null;
    if (rows.length < LIMITS.rowsMin || rows.length > LIMITS.rowsMax) return null;
    const out = [];
    let cols = -1;
    for (const row of rows) {
      if (typeof row !== "string") return null;
      if (row.length < LIMITS.colsMin || row.length > LIMITS.colsMax) return null;
      if (!CHAR_SET.test(row)) return null;
      if (cols === -1) cols = row.length;
      else if (row.length !== cols) return null;
      out.push(row);
    }
    return out;
  }
  function blankTemplate(cols, rowsCount) {
    const w = clampInt(cols == null ? 9 : cols, LIMITS.colsMin, LIMITS.colsMax);
    const h = clampInt(rowsCount == null ? 7 : rowsCount, LIMITS.rowsMin, LIMITS.rowsMax);
    const out = [];
    for (let y = 0; y < h; y += 1) {
      if (y === 0 || y === h - 1) { out.push("#".repeat(w)); continue; }
      let row = "#" + " ".repeat(w - 2) + "#";
      if (y === Math.floor(h / 2)) {
        const px = Math.floor(w / 2);
        row = row.slice(0, px) + "@" + row.slice(px + 1);
      }
      out.push(row);
    }
    return out;
  }
  function countTiles(rows) {
    const out = { walls: 0, floors: 0, crates: 0, goals: 0, players: 0, cratesOnGoal: 0 };
    const list = normalizeRows(rows);
    if (!list) return out;
    for (const row of list) {
      for (const ch of row) {
        if (ch === "#") out.walls += 1;
        else out.floors += 1;
        if (ch === "$" || ch === "*") out.crates += 1;
        if (ch === "." || ch === "*" || ch === "+") out.goals += 1;
        if (ch === "@" || ch === "+") out.players += 1;
        if (ch === "*") out.cratesOnGoal += 1;
      }
    }
    return out;
  }
  /* Apply an editor tool to one cell. Returns a new rows array, or null when nothing changes. */
  function applyToolToRows(rows, x, y, toolId) {
    const list = normalizeRows(rows);
    if (!list) return null;
    if (!Number.isInteger(x) || !Number.isInteger(y) || y < 0 || y >= list.length || x < 0 || x >= list[0].length) return null;
    const tool = toolOf(toolId);
    const grid = list.map(row => row.split(""));
    const ch = grid[y][x];
    let next = ch;
    const isWall = ch === "#";
    const hasCrate = ch === "$" || ch === "*";
    const hasGoal = ch === "." || ch === "*" || ch === "+";
    const hasPlayer = ch === "@" || ch === "+";
    if (tool.id === "wall") {
      next = "#";
    } else if (tool.id === "floor") {
      next = " ";
    } else if (tool.id === "crate") {
      next = hasGoal ? "*" : "$";
    } else if (tool.id === "goal") {
      next = hasCrate ? "*" : hasPlayer ? "+" : ".";
    } else if (tool.id === "player") {
      if (hasCrate) next = " "; else next = hasGoal ? "+" : "@";
      if (tool.id === "player") {
        for (let yy = 0; yy < grid.length; yy += 1) {
          for (let xx = 0; xx < grid[0].length; xx += 1) {
            if (yy === y && xx === x) continue;
            if (grid[yy][xx] === "@") grid[yy][xx] = " ";
            else if (grid[yy][xx] === "+") grid[yy][xx] = ".";
          }
        }
      }
    }
    if (ch === next) return null;
    grid[y][x] = next;
    return grid.map(row => row.join(""));
  }
  function resizeRows(rows, cols, rowsCount) {
    const list = normalizeRows(rows);
    const w = clampInt(cols, LIMITS.colsMin, LIMITS.colsMax);
    const h = clampInt(rowsCount, LIMITS.rowsMin, LIMITS.rowsMax);
    const out = [];
    for (let y = 0; y < h; y += 1) {
      let line = "";
      for (let x = 0; x < w; x += 1) {
        const ch = list && y < list.length && x < list[0].length ? list[y][x] : " ";
        line += ch;
      }
      out.push(line);
    }
    return out;
  }
  function clearRows(rows) {
    const list = normalizeRows(rows);
    if (!list) return null;
    return list.map(row => " ".repeat(row.length));
  }

  /* ---------- Validation ---------- */
  function validateEditor(input) {
    const data = input && typeof input === "object" ? input : {};
    const issues = [];
    const name = cleanText(data.name, NAME_MAX);
    if (!name) issues.push({ code: "name", message: "Add a level name." });
    const rows = normalizeRows(data.rows);
    if (!rows) {
      issues.push({ code: "grid", message: `The grid must be ${LIMITS.colsMin}–${LIMITS.colsMax} columns and ${LIMITS.rowsMin}–${LIMITS.rowsMax} rows, with only wall, floor, crate, goal and player tiles.` });
      return { ok: false, issues, name, rows: null };
    }
    const height = rows.length, width = rows[0].length;
    const tiles = countTiles(rows);
    if (tiles.players === 0) issues.push({ code: "player", message: "Place one player start tile." });
    else if (tiles.players > 1) issues.push({ code: "player", message: `Use only one player start tile. Found ${tiles.players}.` });
    if (tiles.crates === 0) issues.push({ code: "crates", message: "Add at least one crate." });
    if (tiles.goals === 0) issues.push({ code: "goals", message: "Add at least one goal." });
    if (tiles.crates > 0 && tiles.goals > 0 && tiles.crates !== tiles.goals) {
      issues.push({ code: "counts", message: `Each crate needs a goal. Crates: ${tiles.crates}, goals: ${tiles.goals}.` });
    }
    if (tiles.crates > 0 && tiles.crates === tiles.goals && tiles.crates === tiles.cratesOnGoal) {
      issues.push({ code: "solved", message: "At least one crate must start off a goal, or the floor is already solved." });
    }
    if (tiles.players === 1) {
      let start = null;
      for (let y = 0; y < height && !start; y += 1) {
        for (let x = 0; x < width; x += 1) {
          if (rows[y][x] === "@" || rows[y][x] === "+") { start = { x, y }; break; }
        }
      }
      const seen = Array.from({ length: height }, () => new Array(width).fill(false));
      const queue = [start];
      seen[start.y][start.x] = true;
      while (queue.length) {
        const cur = queue.shift();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cur.x + dx, ny = cur.y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          if (seen[ny][nx] || rows[ny][nx] === "#") continue;
          seen[ny][nx] = true;
          queue.push({ x: nx, y: ny });
        }
      }
      let closedOff = false;
      for (let y = 0; y < height && !closedOff; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const ch = rows[y][x];
          if ((ch === "$" || ch === "*" || ch === "." || ch === "+") && !seen[y][x]) { closedOff = true; break; }
        }
      }
      if (closedOff) issues.push({ code: "reach", message: "Some crates or goals are closed off from the player by walls." });
    }
    return { ok: issues.length === 0, issues, name, rows };
  }

  function validateLevel(raw) {
    const fail = issues => ({ ok: false, issues, level: null });
    if (!isPlainObject(raw)) return fail([{ code: "data", message: "The level data is not valid." }]);
    const issues = [];
    if (raw.game !== GAME_ID) issues.push({ code: "game", message: "This level is not for Sokoban Warehouse." });
    if (!DIFFICULTY_IDS.includes(raw.difficulty)) issues.push({ code: "difficulty", message: "Choose a difficulty." });
    const editor = validateEditor({ name: raw.name, rows: raw.rows });
    const all = issues.concat(editor.issues);
    if (all.length || !editor.rows) return fail(all);
    const now = Date.now();
    const created = Number(raw.createdAt);
    const updated = Number(raw.updatedAt);
    const moves = Number(raw.bestMoves);
    const bestMoves = Number.isFinite(moves) && moves >= 1 ? Math.min(MAX_MOVES, Math.floor(moves)) : 0;
    const playtested = raw.playtested === true && bestMoves >= 1;
    const level = {
      v: SCHEMA,
      id: typeof raw.id === "string" && ID_RE.test(raw.id) ? raw.id : makeId("w"),
      game: GAME_ID,
      name: editor.name,
      difficulty: raw.difficulty,
      rows: editor.rows.slice(),
      playtested,
      bestMoves: playtested ? bestMoves : 0,
      createdAt: Number.isFinite(created) && created > 0 ? Math.floor(created) : now,
      updatedAt: Number.isFinite(updated) && updated > 0 ? Math.floor(updated) : now
    };
    if (level.updatedAt < level.createdAt) level.updatedAt = level.createdAt;
    return { ok: true, issues: [], level };
  }

  /* ---------- Storage normalizers (drafts, collection, prefs) ---------- */
  function normalizeDrafts(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
      if (!isPlainObject(item)) continue;
      const rows = normalizeRows(item.rows);
      if (!rows) continue;
      const updated = Number(item.updatedAt);
      const created = Number(item.createdAt);
      const moves = Number(item.bestMoves);
      const bestMoves = Number.isFinite(moves) && moves >= 1 ? Math.min(MAX_MOVES, Math.floor(moves)) : 0;
      const playtested = item.playtested === true && bestMoves >= 1;
      const draft = {
        v: SCHEMA,
        id: typeof item.id === "string" && ID_RE.test(item.id) ? item.id : makeId("w"),
        editingId: typeof item.editingId === "string" && ID_RE.test(item.editingId) ? item.editingId : "",
        game: GAME_ID,
        name: cleanText(item.name, NAME_MAX),
        difficulty: DIFFICULTY_IDS.includes(item.difficulty) ? item.difficulty : "easy",
        rows,
        playtested,
        bestMoves: playtested ? bestMoves : 0,
        createdAt: Number.isFinite(created) && created > 0 ? Math.floor(created) : Date.now(),
        updatedAt: Number.isFinite(updated) && updated > 0 ? Math.floor(updated) : Date.now()
      };
      if (seen.has(draft.id)) continue;
      seen.add(draft.id);
      out.push(draft);
      if (out.length >= DRAFT_LIMIT) break;
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  function normalizeLevels(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
      const check = validateLevel(item);
      if (!check.ok) continue;
      if (seen.has(check.level.id)) continue;
      seen.add(check.level.id);
      out.push(check.level);
      if (out.length >= LEVEL_LIMIT) break;
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  function blankPrefs() { return { tutorialDone: false }; }
  function normalizePrefs(raw) {
    return { tutorialDone: !!(isPlainObject(raw) && raw.tutorialDone === true) };
  }
  function createLevel(input) {
    const data = isPlainObject(input) ? input : {};
    const now = Date.now();
    return validateLevel({ ...data, id: makeId("w"), game: GAME_ID, createdAt: data.createdAt || now, updatedAt: now });
  }
  function duplicateLevel(level, now) {
    const check = validateLevel(level);
    if (!check.ok) return null;
    const clean = check.level;
    const stamp = Number(now) || Date.now();
    const base = cleanText(clean.name, NAME_MAX - 5) || "Level";
    return validateLevel({
      v: SCHEMA, id: makeId("w"), game: GAME_ID, name: `${base} copy`, difficulty: clean.difficulty,
      rows: clean.rows.slice(), playtested: false, bestMoves: 0, createdAt: stamp, updatedAt: stamp
    }).level;
  }
  function applyPlaytest(subject, result, now) {
    const data = isPlainObject(subject) ? subject : {};
    const res = result && typeof result === "object" ? result : {};
    const solved = res.solved === true;
    const moves = clampInt(res.moves, 0, MAX_MOVES);
    const prevTested = data.playtested === true && Number(data.bestMoves) >= 1;
    const prevBest = Number(data.bestMoves) >= 1 ? Math.min(MAX_MOVES, Math.floor(Number(data.bestMoves))) : 0;
    const passed = solved && moves >= 1;
    return {
      ...data,
      playtested: prevTested || passed,
      bestMoves: passed ? (prevBest ? Math.min(prevBest, moves) : moves) : prevBest,
      updatedAt: Number(now) || Date.now()
    };
  }

  /* ---------- Base64url, codes and links ---------- */
  function toBase64Url(bytes) {
    if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function fromBase64Url(text) {
    try {
      if (typeof Buffer !== "undefined") {
        const binary = Buffer.from(String(text).replace(/-/g, "+").replace(/_/g, "/"), "base64");
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary[i];
        return bytes;
      }
      const padded = String(text).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
      const raw = atob(padded);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
      return bytes;
    } catch { return null; }
  }
  function utf8Encode(text) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text);
    const bytes = [];
    const encoded = unescape(encodeURIComponent(text));
    for (let i = 0; i < encoded.length; i += 1) bytes.push(encoded.charCodeAt(i));
    return new Uint8Array(bytes);
  }
  function utf8Decode(bytes) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(binary));
  }

  function canShare(level) {
    const check = validateLevel(level);
    if (!check.ok) {
      const first = check.issues[0];
      return { ok: false, level: null, reason: first ? first.message : "Fix the validation issues before you share." };
    }
    if (check.level.playtested !== true) {
      return { ok: false, level: check.level, reason: "Playtest and solve this level before you share it." };
    }
    return { ok: true, level: check.level, reason: "" };
  }
  function encodeLevel(level) {
    const check = canShare(level);
    if (!check.ok) throw new Error(check.reason);
    const clean = check.level;
    const payload = {
      v: SCHEMA,
      game: GAME_ID,
      name: clean.name,
      difficulty: clean.difficulty,
      rows: clean.rows,
      playtested: true,
      bestMoves: clean.bestMoves,
      createdAt: clean.createdAt
    };
    return CODE_PREFIX + toBase64Url(utf8Encode(JSON.stringify(payload)));
  }
  function levelUrl(baseHref, code) {
    let base;
    try { base = new URL(String(baseHref || "workshop.html")); } catch { base = new URL("https://turbogames.vercel.app/workshop.html"); }
    base.search = "";
    base.hash = "l=" + code;
    return base.href;
  }
  function extractCode(text) {
    let value = String(text == null ? "" : text).trim();
    const hashIndex = value.indexOf("#l=");
    if (hashIndex !== -1) value = value.slice(hashIndex + 3);
    else if (value.startsWith("#")) value = value.slice(1);
    if (value.startsWith("l=")) value = value.slice(2);
    try { value = decodeURIComponent(value); } catch { /* Keep the raw text. */ }
    return value;
  }
  function decodeLevelCode(code) {
    const fail = reason => ({ ok: false, reason, level: null });
    if (typeof code !== "string") return fail("No level code was found.");
    const text = extractCode(code);
    if (!text.startsWith(CODE_PREFIX)) return fail("This level link is not valid.");
    const body = text.slice(CODE_PREFIX.length);
    if (!body || body.length > 16000 || !CODE_BODY_RE.test(body)) return fail("This level link is damaged or too long.");
    const bytes = fromBase64Url(body);
    if (!bytes || bytes.length > 12000) return fail("This level link is damaged or too long.");
    let raw;
    try { raw = JSON.parse(utf8Decode(bytes)); } catch { return fail("The level link does not contain valid data."); }
    if (!isPlainObject(raw)) return fail("The level link does not contain valid data.");
    if (raw.v !== SCHEMA) return fail("This level link uses a version that is not supported.");
    if (raw.game !== GAME_ID) return fail("This level link is for a game that is not supported.");
    if (raw.playtested !== true) return fail("This shared level has not been playtested.");
    const bestMoves = Number(raw.bestMoves);
    if (!Number.isInteger(bestMoves) || bestMoves < 1 || bestMoves > MAX_MOVES) return fail("The shared level data is not valid.");
    const created = Number(raw.createdAt);
    const now = Date.now();
    const check = validateLevel({
      v: SCHEMA, id: makeId("w"), game: GAME_ID, name: raw.name, difficulty: raw.difficulty, rows: raw.rows,
      playtested: true, bestMoves, createdAt: Number.isFinite(created) && created > 0 ? created : now, updatedAt: now
    });
    if (!check.ok) return fail(check.issues[0] ? check.issues[0].message : "The shared level data is not valid.");
    return { ok: true, level: check.level, reason: "" };
  }
  function shareText(level) {
    const check = canShare(level);
    if (!check.ok) return "TurboGames Workshop level";
    const clean = check.level;
    return `TurboGames Workshop: ${clean.name} · ${difficultyOf(clean.difficulty).label} Sokoban Warehouse level`;
  }

  /* ---------- Import and export (data only, never code) ---------- */
  function exportLevelText(level) {
    const check = validateLevel(level);
    if (!check.ok) throw new Error(check.issues[0] ? check.issues[0].message : "This level is not valid.");
    const clean = check.level;
    return JSON.stringify({
      format: "turbogames-workshop",
      version: 1,
      game: GAME_ID,
      name: clean.name,
      difficulty: clean.difficulty,
      rows: clean.rows,
      playtested: clean.playtested,
      bestMoves: clean.bestMoves,
      createdAt: clean.createdAt
    }, null, 2);
  }
  function importLevelText(text) {
    const fail = reason => ({ ok: false, reason, level: null, source: "" });
    if (typeof text !== "string") return fail("Paste level data or choose a level file.");
    const trimmed = text.trim();
    if (!trimmed) return fail("Paste level data or choose a level file.");
    if (trimmed.length > 20000) return fail("The level data is too large.");
    if (trimmed.includes(CODE_PREFIX) && /^(?:https?:\/\/|\S*#l=|\S*[?&]l=)?.*w1\./.test(trimmed) && !trimmed.startsWith("{")) {
      const decoded = decodeLevelCode(trimmed);
      if (!decoded.ok) return fail(decoded.reason);
      return {
        ok: true, source: "link", reason: "",
        level: { ...decoded.level, id: makeId("w"), playtested: false, bestMoves: 0 }
      };
    }
    let raw;
    try { raw = JSON.parse(trimmed); } catch { return fail("The level data is not valid JSON."); }
    if (!isPlainObject(raw)) return fail("The level data is not valid.");
    if (raw.format !== "turbogames-workshop" || raw.version !== 1) return fail("This is not a TurboGames Workshop level file.");
    const created = Number(raw.createdAt);
    const now = Date.now();
    const check = validateLevel({
      v: SCHEMA, id: makeId("w"), game: raw.game, name: raw.name, difficulty: raw.difficulty, rows: raw.rows,
      playtested: false, bestMoves: 0,
      createdAt: Number.isFinite(created) && created > 0 ? created : now, updatedAt: now
    });
    if (!check.ok) return fail(check.issues[0] ? check.issues[0].message : "The level data is not valid.");
    return { ok: true, source: "file", reason: "", level: check.level };
  }

  /* ---------- Sokoban game engine (playtest, shared play, tutorial) ---------- */
  function parseBoard(rows) {
    const list = normalizeRows(rows);
    if (!list) return null;
    const height = list.length, width = list[0].length;
    const walls = [], goals = [], crates = [];
    let player = null;
    for (let y = 0; y < height; y += 1) {
      walls[y] = []; goals[y] = []; crates[y] = [];
      for (let x = 0; x < width; x += 1) {
        const ch = list[y][x];
        walls[y][x] = ch === "#";
        goals[y][x] = ch === "." || ch === "*" || ch === "+";
        crates[y][x] = ch === "$" || ch === "*";
        if (ch === "@" || ch === "+") player = { x, y };
      }
    }
    if (!player) return null;
    return { width, height, walls, goals, crates, player };
  }
  function createGame(rows) {
    const board = parseBoard(rows);
    if (!board) return null;
    const state = {
      width: board.width,
      height: board.height,
      walls: board.walls,
      goals: board.goals,
      crates: board.crates,
      player: { ...board.player },
      start: { player: { ...board.player }, crates: board.crates.map(row => row.slice()) },
      moves: 0,
      pushes: 0,
      solved: false,
      history: []
    };
    state.solved = isSolved(state);
    return state;
  }
  function isSolved(state) {
    if (!state) return false;
    let total = 0;
    for (let y = 0; y < state.height; y += 1) {
      for (let x = 0; x < state.width; x += 1) {
        if (!state.crates[y][x]) continue;
        total += 1;
        if (!state.goals[y][x]) return false;
      }
    }
    return total > 0;
  }
  function snapshot(state) {
    return {
      player: { ...state.player },
      crates: state.crates.map(row => row.slice()),
      moves: state.moves,
      pushes: state.pushes,
      solved: state.solved
    };
  }
  function stepGame(state, dx, dy) {
    if (!state || state.solved) return { moved: false, pushed: false, solved: state ? state.solved : false };
    if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([mx, my]) => mx === dx && my === dy)) {
      return { moved: false, pushed: false, solved: false };
    }
    const nx = state.player.x + dx, ny = state.player.y + dy;
    if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) return { moved: false, pushed: false, solved: false };
    if (state.walls[ny][nx]) return { moved: false, pushed: false, solved: false };
    let pushed = false;
    if (state.crates[ny][nx]) {
      const bx = nx + dx, by = ny + dy;
      if (bx < 0 || by < 0 || bx >= state.width || by >= state.height) return { moved: false, pushed: false, solved: false };
      if (state.walls[by][bx] || state.crates[by][bx]) return { moved: false, pushed: false, solved: false };
      const snap = snapshot(state);
      state.history.push(snap);
      if (state.history.length > 1000) state.history.shift();
      state.crates[ny][nx] = false;
      state.crates[by][bx] = true;
      pushed = true;
    } else {
      const snap = snapshot(state);
      state.history.push(snap);
      if (state.history.length > 1000) state.history.shift();
    }
    state.player = { x: nx, y: ny };
    state.moves += 1;
    if (pushed) state.pushes += 1;
    state.solved = isSolved(state);
    return { moved: true, pushed, solved: state.solved };
  }
  function undoGame(state) {
    if (!state || !state.history.length) return false;
    const snap = state.history.pop();
    state.player = { ...snap.player };
    state.crates = snap.crates.map(row => row.slice());
    state.moves = snap.moves;
    state.pushes = snap.pushes;
    state.solved = snap.solved;
    return true;
  }
  function resetGame(state) {
    if (!state) return false;
    state.player = { ...state.start.player };
    state.crates = state.start.crates.map(row => row.slice());
    state.moves = 0;
    state.pushes = 0;
    state.solved = isSolved(state);
    state.history = [];
    return true;
  }
  function stateToRows(state) {
    if (!state) return null;
    const out = [];
    for (let y = 0; y < state.height; y += 1) {
      let line = "";
      for (let x = 0; x < state.width; x += 1) {
        const wall = state.walls[y][x];
        const goal = state.goals[y][x];
        const crate = state.crates[y][x];
        const player = state.player.x === x && state.player.y === y;
        if (wall) line += "#";
        else if (crate) line += goal ? "*" : "$";
        else if (player) line += goal ? "+" : "@";
        else if (goal) line += ".";
        else line += " ";
      }
      out.push(line);
    }
    return out;
  }

  return Object.freeze({
    SCHEMA, CODE_PREFIX, GAME_ID, NAME_MAX, LIMITS, DRAFT_LIMIT, LEVEL_LIMIT, MAX_MOVES,
    ALLOWED_CHARS, TILES, TOOLS, DIFFICULTIES, DIFFICULTY_IDS, KEYS, GAMES, GAME_IDS: Object.freeze(Object.keys(GAMES)),
    EXAMPLES, TUTORIAL,
    clampInt, cleanText, makeId, isPlainObject, formatDate, formatTime, difficultyOf, toolOf,
    normalizeRows, blankTemplate, countTiles, applyToolToRows, resizeRows, clearRows,
    validateEditor, validateLevel,
    normalizeDrafts, normalizeLevels, blankPrefs, normalizePrefs, createLevel, duplicateLevel, applyPlaytest,
    canShare, encodeLevel, levelUrl, decodeLevelCode, shareText, exportLevelText, importLevelText, extractCode,
    parseBoard, createGame, isSolved, stepGame, undoGame, resetGame, stateToRows
  });
});
