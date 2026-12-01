export type MapSourceKind = "osu" | "quaver" | "quaver-local";

export interface MapManifest {
  source: MapSourceKind;
  id: string;
  title: string;
  artist: string;
  bpm: number;
  lengthMs: number;
  notes: { time: number; lane: number; endTime?: number }[];
  audioUrl: string;
}

/** A manifest minus its note data, for listings that don't need to load the chart. */
export type MapSummary = Omit<MapManifest, "notes">;
