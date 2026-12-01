import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseQuaFile, type ParsedQuaChart } from "./quaParser";

export interface LibraryDifficulty {
  id: string;
  difficultyName: string;
  creator: string;
}

export interface LibraryMapsetEntry {
  mapsetKey: string;
  title: string;
  artist: string;
  difficulties: LibraryDifficulty[];
}

/** Expands a leading `%VAR%` (the natural way to write a path on Windows, e.g. `%AppData%\Quaver\Songs`).
 * Windows env var names are case-insensitive, so match case-insensitively against process.env. */
function expandEnvVars(dir: string): string {
  return dir.replace(/%([^%]+)%/g, (match, name: string) => {
    const key = Object.keys(process.env).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? (process.env[key] ?? match) : match;
  });
}

/** Node's fs never expands `~` or `%VAR%` the way a shell would, so do it ourselves for paths typed into the UI. */
export function expandHome(dir: string): string {
  const expanded = expandEnvVars(dir);
  if (expanded === "~") return os.homedir();
  if (expanded.startsWith("~/") || expanded.startsWith("~\\")) return path.join(os.homedir(), expanded.slice(2));
  return expanded;
}

function collectQuaFiles(dir: string, depth: number, out: string[]) {
  if (depth < 0) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectQuaFiles(full, depth - 1, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".qua")) {
      out.push(full);
    }
  }
}

type QuaMeta = Pick<ParsedQuaChart, "title" | "artist" | "creator" | "difficultyName" | "audioFile">;

interface MetaCacheEntry {
  mtimeMs: number;
  size: number;
  /** null caches "not a playable 4K chart" too, so 7K maps aren't re-parsed on every scan. */
  meta: QuaMeta | null;
}

// Bump when QuaMeta's shape or parseQuaFile's acceptance rules change, so stale entries get dropped.
const META_CACHE_VERSION = 1;

function metaCachePath() {
  return path.join(os.homedir(), ".rhythm-map-search", "quaver-library-cache.json");
}

let metaCache: Map<string, MetaCacheEntry> | null = null;

/** Lazily loads the on-disk cache, so app restarts don't re-parse every chart in a large Songs folder. */
function getMetaCache(): Map<string, MetaCacheEntry> {
  if (metaCache) return metaCache;
  metaCache = new Map();
  try {
    const raw = JSON.parse(fs.readFileSync(metaCachePath(), "utf-8")) as {
      version: number;
      entries: Record<string, MetaCacheEntry>;
    };
    if (raw.version === META_CACHE_VERSION) metaCache = new Map(Object.entries(raw.entries));
  } catch {
    // Missing or corrupt cache just means a full (slow) scan this time.
  }
  return metaCache;
}

function saveMetaCache() {
  try {
    fs.mkdirSync(path.dirname(metaCachePath()), { recursive: true });
    fs.writeFileSync(
      metaCachePath(),
      JSON.stringify({ version: META_CACHE_VERSION, entries: Object.fromEntries(getMetaCache()) }),
    );
  } catch {
    // Best-effort: the in-memory cache still works for this session.
  }
}

/**
 * Returns a .qua file's header metadata, only re-parsing the (large, slow to YAML-parse) file when its
 * mtime or size changed. Returns undefined if the file can't be read, null if it isn't a 4K chart.
 */
function readQuaMeta(quaPath: string): { meta: QuaMeta | null; changed: boolean } | undefined {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(quaPath);
  } catch {
    return undefined;
  }

  const cache = getMetaCache();
  const cached = cache.get(quaPath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return { meta: cached.meta, changed: false };
  }

  let text: string;
  try {
    text = fs.readFileSync(quaPath, "utf-8");
  } catch {
    return undefined;
  }

  const parsed = parseQuaFile(text);
  const meta: QuaMeta | null = parsed && {
    title: parsed.title,
    artist: parsed.artist,
    creator: parsed.creator,
    difficultyName: parsed.difficultyName,
    audioFile: parsed.audioFile,
  };
  cache.set(quaPath, { mtimeMs: stat.mtimeMs, size: stat.size, meta });
  return { meta, changed: true };
}

/** Scans a local Quaver install's Songs folder for already-downloaded 4K maps, grouped by mapset with every difficulty listed. */
export function scanQuaverLibrary(rootDir: string): LibraryMapsetEntry[] {
  const quaFiles: string[] = [];
  const resolvedRoot = expandHome(rootDir);
  collectQuaFiles(resolvedRoot, 4, quaFiles);

  const mapsets = new Map<string, LibraryMapsetEntry>();
  let cacheDirty = false;

  for (const quaPath of quaFiles) {
    const result = readQuaMeta(quaPath);
    if (!result) continue;
    if (result.changed) cacheDirty = true;

    const { meta } = result;
    if (!meta) continue;

    const mapsetKey = `${meta.title}::${meta.artist}`;
    let mapset = mapsets.get(mapsetKey);
    if (!mapset) {
      mapset = { mapsetKey, title: meta.title, artist: meta.artist, difficulties: [] };
      mapsets.set(mapsetKey, mapset);
    }

    mapset.difficulties.push({
      id: Buffer.from(quaPath).toString("base64url"),
      difficultyName: meta.difficultyName,
      creator: meta.creator,
    });
  }

  // Drop entries for charts under this root that were deleted since the last scan.
  const cache = getMetaCache();
  const seen = new Set(quaFiles);
  const rootPrefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
  for (const cachedPath of cache.keys()) {
    if (cachedPath.startsWith(rootPrefix) && !seen.has(cachedPath)) {
      cache.delete(cachedPath);
      cacheDirty = true;
    }
  }

  if (cacheDirty) saveMetaCache();

  return Array.from(mapsets.values());
}

/** Resolves a library map id to its .qua path, refusing anything outside `rootDir`. */
function resolveLibraryQuaPath(id: string, rootDir: string) {
  const quaPath = Buffer.from(id, "base64url").toString("utf-8");
  const resolvedRoot = path.resolve(expandHome(rootDir));
  const resolvedQua = path.resolve(quaPath);

  if (!resolvedQua.startsWith(resolvedRoot + path.sep)) return null;
  if (!fs.existsSync(resolvedQua)) return null;
  return resolvedQua;
}

/** Resolves a library map id back to its parsed chart and audio file, refusing anything outside `rootDir`. */
export function resolveLibraryMap(id: string, rootDir: string) {
  const resolvedQua = resolveLibraryQuaPath(id, rootDir);
  if (!resolvedQua) return null;

  const text = fs.readFileSync(resolvedQua, "utf-8");
  const parsed = parseQuaFile(text);
  if (!parsed) return null;

  const audioPath = path.join(path.dirname(resolvedQua), parsed.audioFile);
  if (!fs.existsSync(audioPath)) return null;

  return { parsed, audioPath };
}

/**
 * Like resolveLibraryMap, but only needs the cached header metadata rather than a full chart parse.
 * The audio route gets hit repeatedly (once per Range request), so this keeps those requests cheap.
 */
export function resolveLibraryAudio(id: string, rootDir: string) {
  const resolvedQua = resolveLibraryQuaPath(id, rootDir);
  if (!resolvedQua) return null;

  const meta = readQuaMeta(resolvedQua)?.meta;
  if (!meta) return null;

  const audioPath = path.join(path.dirname(resolvedQua), meta.audioFile);
  if (!fs.existsSync(audioPath)) return null;

  return audioPath;
}

/** Steam install roots to look in, most likely first. Quaver ships on Steam only (Windows and Linux). */
function steamRoots(): string[] {
  const home = os.homedir();
  if (process.platform === "win32") {
    const roots: string[] = [];
    try {
      // Steam records where it's installed; this covers installs outside Program Files.
      const out = execFileSync("reg", ["query", String.raw`HKCU\Software\Valve\Steam`, "/v", "SteamPath"], {
        encoding: "utf8",
        windowsHide: true,
      });
      const match = out.match(/SteamPath\s+REG_SZ\s+(.+)/);
      if (match) roots.push(path.normalize(match[1].trim()));
    } catch {
      // No registry key: Steam isn't installed, or was installed some unusual way.
    }
    roots.push(String.raw`C:\Program Files (x86)\Steam`, String.raw`C:\Program Files\Steam`);
    return roots;
  }
  if (process.platform === "darwin") return [path.join(home, "Library", "Application Support", "Steam")];
  return [
    path.join(home, ".local", "share", "Steam"),
    path.join(home, ".steam", "steam"),
    path.join(home, ".var", "app", "com.valvesoftware.Steam", ".local", "share", "Steam"),
  ];
}

/** Every Steam library folder, including extra drives listed in steamapps/libraryfolders.vdf. */
function steamLibraries(): string[] {
  const libraries = new Set<string>();
  for (const root of steamRoots()) {
    if (!fs.existsSync(root)) continue;
    libraries.add(root);
    try {
      const vdf = fs.readFileSync(path.join(root, "steamapps", "libraryfolders.vdf"), "utf-8");
      for (const [, raw] of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libraries.add(path.normalize(raw.replace(/\\\\/g, "\\")));
    } catch {
      // Older Steam installs, or none: the root itself is still a library.
    }
  }
  return [...libraries];
}

/**
 * Quaver's Songs folder is `<game dir>/Songs` unless quaver.cfg's `SongDirectory` points elsewhere
 * (Quaver.Shared/Config/ConfigManager.cs: `_songDirectory = _gameDirectory + "/Songs"`, and the cfg
 * value only wins when that directory exists). On Steam the game dir is `steamapps/common/Quaver`.
 */
function songsDirForInstall(gameDir: string): string | null {
  try {
    const cfg = fs.readFileSync(path.join(gameDir, "quaver.cfg"), "utf-8");
    const configured = cfg.match(/^\s*SongDirectory\s*=\s*(.+?)\s*$/m)?.[1];
    if (configured && fs.existsSync(configured)) return configured;
  } catch {
    // No cfg yet (game never launched) — fall through to the default.
  }
  const defaultDir = path.join(gameDir, "Songs");
  return fs.existsSync(defaultDir) ? defaultDir : null;
}

/** Finds the local Quaver install's Songs folder, or null if Quaver isn't installed through Steam. */
export function findQuaverSongsDir(): string | null {
  for (const library of steamLibraries()) {
    const songs = songsDirForInstall(path.join(library, "steamapps", "common", "Quaver"));
    if (songs) return songs;
  }
  return null;
}
