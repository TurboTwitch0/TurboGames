/* Refresh offline game fingerprints and write offline-manifest.json.
   Run after changing files of a supported offline game or the shell version:
     node tools/build-offline-manifest.cjs
   Use --check to fail when the files are out of date. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const root = path.join(__dirname, "..");
const corePath = path.join(root, "offline-core.js");
const manifestPath = path.join(root, "offline-manifest.json");
const checkOnly = process.argv.includes("--check");

function hashGame(game) {
  const hash = crypto.createHash("sha256");
  let bytes = 0;
  for (const file of game.files) {
    const disk = path.join(root, file.slice(1));
    if (!fs.existsSync(disk)) throw new Error(`Missing offline game file: ${file}`);
    const data = fs.readFileSync(disk);
    bytes += data.length;
    hash.update(file);
    hash.update("\0");
    hash.update(data);
    hash.update("\0");
  }
  return { version: "f" + hash.digest("hex").slice(0, 12), bytes };
}

function main() {
  const source = fs.readFileSync(corePath, "utf8").replace(/\r\n/g, "\n");
  const updated = [];
  const games = [];
  const lines = source.split("\n");
  let changed = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const match = line.match(/^(\s*)(\{"id":"(?:[^"\\]|\\.)+".*\})(,?)$/);
    if (!match) continue;
    const game = JSON.parse(match[2]);
    if (!game || !Array.isArray(game.files) || typeof game.title !== "string") continue;
    const fresh = hashGame(game);
    const next = { id: game.id, title: game.title, kind: game.kind, version: fresh.version, files: game.files, bytes: fresh.bytes };
    const serialized = JSON.stringify(next);
    if (serialized !== match[2]) changed = true;
    lines[index] = `${match[1]}${serialized}${match[3]}`;
    games.push(next);
    updated.push({ id: next.id, title: next.title, version: next.version, bytes: next.bytes, files: next.files });
  }
  if (updated.length < 10) throw new Error("Could not read the offline game list from offline-core.js");
  const shellMatch = source.match(/const SHELL_VERSION = "([^"]+)";/);
  if (!shellMatch) throw new Error("Missing SHELL_VERSION");
  const manifest = { version: 1, shell: shellMatch[1], games: updated };
  const manifestText = JSON.stringify(manifest, null, 2) + "\n";
  const currentManifest = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, "utf8") : "";
  const manifestChanged = currentManifest !== manifestText;
  if (checkOnly) {
    if (changed || manifestChanged) {
      console.error("Offline manifest or game versions are out of date. Run node tools/build-offline-manifest.cjs");
      process.exit(1);
    }
    console.log(`Offline manifest is current: ${updated.length} games, shell ${manifest.shell}.`);
    return;
  }
  if (changed) fs.writeFileSync(corePath, lines.join("\n"));
  if (manifestChanged) fs.writeFileSync(manifestPath, manifestText);
  console.log(`Offline manifest ${manifestChanged || changed ? "updated" : "already current"}: ${updated.length} games, shell ${manifest.shell}.`);
}

main();
