import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import type { MapManifest, MapSourceKind, MapSummary } from "./mapTypes";

export function mapsRoot() {
  return path.join(os.homedir(), ".rhythm-map-search", "maps");
}

/** Path to a map's folder, without creating it. */
function mapPath(source: MapSourceKind, id: string | number) {
  return path.join(mapsRoot(), source, String(id));
}

export function mapDir(source: MapSourceKind, id: string | number) {
  const dir = mapPath(source, id);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function manifestPath(source: MapSourceKind, id: string | number) {
  return path.join(mapPath(source, id), "manifest.json");
}

export function readManifest(source: MapSourceKind, id: string | number): MapManifest | null {
  const p = manifestPath(source, id);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf-8")) as MapManifest;
  } catch {
    return null;
  }
}

export function writeManifest(manifest: MapManifest) {
  mapDir(manifest.source, manifest.id);
  fs.writeFileSync(manifestPath(manifest.source, manifest.id), JSON.stringify(manifest));
}

/** Returns the downloaded audio file for a map, or null if the map (or its audio) isn't downloaded. */
export function findAudioFile(source: MapSourceKind, id: string | number): string | null {
  if (!fs.existsSync(manifestPath(source, id))) return null;
  const dir = mapPath(source, id);
  const audioFile = fs.readdirSync(dir).find((f) => f.startsWith("audio."));
  return audioFile ? path.join(dir, audioFile) : null;
}

// Manifests embed every note, so they're large; cache just the summary fields, keyed by manifest mtime.
const summaryCache = new Map<string, { mtimeMs: number; summary: MapSummary }>();

function readSummary(source: MapSourceKind, id: string): MapSummary | null {
  const p = manifestPath(source, id);
  let mtimeMs: number;
  try {
    mtimeMs = fs.statSync(p).mtimeMs;
  } catch {
    return null;
  }

  const cached = summaryCache.get(p);
  if (cached && cached.mtimeMs === mtimeMs) return cached.summary;

  const manifest = readManifest(source, id);
  if (!manifest) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { notes, ...summary } = manifest;
  summaryCache.set(p, { mtimeMs, summary });
  return summary;
}

/** Lists every map previously downloaded through this app (not the local Quaver library), without note data. */
export function listDownloadedMaps(): MapSummary[] {
  const sources: MapSourceKind[] = ["osu", "quaver"];
  const maps: MapSummary[] = [];

  for (const source of sources) {
    const sourceDir = path.join(mapsRoot(), source);
    if (!fs.existsSync(sourceDir)) continue;

    for (const id of fs.readdirSync(sourceDir)) {
      const summary = readSummary(source, id);
      if (summary) maps.push(summary);
    }
  }

  return maps;
}
