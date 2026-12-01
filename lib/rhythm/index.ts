import { searchOsuMania4K } from "./osu";
import { searchQuaverMapsets } from "./quaver";
import type { MapSource, SourceSearchResult, UnifiedMapset } from "./types";

export type { MapSource, MapsetStatus, UnifiedMapset } from "./types";

export interface CombinedSearchResult {
  mapsets: UnifiedMapset[];
  errors: Partial<Record<MapSource, string>>;
}

// Search results barely change minute to minute, and the Maps page re-runs the default search on every
// visit, so keep recent results around rather than hitting both APIs again.
const SEARCH_CACHE_TTL_MS = 5 * 60_000;
const SEARCH_CACHE_MAX_ENTRIES = 100;

const searchCache = new Map<string, { expiresAt: number; result: Promise<SourceSearchResult> }>();

/** Caches successful results only, and shares an in-flight request between identical concurrent searches. */
function cachedSearch(source: MapSource, query: string, page: number): Promise<SourceSearchResult> {
  const key = `${source}:${page}:${query.trim()}`;
  const now = Date.now();

  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > now) return cached.result;
  searchCache.delete(key);

  const result = source === "osu" ? searchOsuMania4K(query, page) : searchQuaverMapsets(query, page);
  const entry = { expiresAt: now + SEARCH_CACHE_TTL_MS, result };
  searchCache.set(key, entry);

  // Both search functions resolve (never reject) with `error` set on failure; don't keep those around.
  result.then((r) => {
    if (r.error && searchCache.get(key) === entry) searchCache.delete(key);
  });

  // Map iterates in insertion order, so the first key is the oldest.
  while (searchCache.size > SEARCH_CACHE_MAX_ENTRIES) {
    searchCache.delete(searchCache.keys().next().value!);
  }

  return result;
}

/** Searches both osu! and Quaver for 4K mapsets and merges the results. */
export async function search4KMapsets(
  query: string,
  page: number,
  sources: MapSource[] = ["osu", "quaver"],
): Promise<CombinedSearchResult> {
  const tasks = sources.map(async (source) => {
    const result = await cachedSearch(source, query, page);
    return { source, result };
  });

  const settled = await Promise.all(tasks);

  const mapsets: UnifiedMapset[] = [];
  const errors: Partial<Record<MapSource, string>> = {};

  for (const { source, result } of settled) {
    mapsets.push(...result.mapsets);
    if (result.error) errors[source] = result.error;
  }

  return { mapsets, errors };
}
