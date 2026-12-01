export type Judgement = "marvelous" | "perfect" | "great" | "good" | "okay" | "miss";

/** Modeled after Quaver's default judgement timing windows (ms of allowed error). */
export const JUDGEMENT_WINDOWS_MS: Record<Exclude<Judgement, "miss">, number> = {
  marvelous: 18,
  perfect: 43,
  great: 76,
  good: 106,
  okay: 127,
};

export const MISS_WINDOW_MS = 164;

/**
 * Quaver keeps score and accuracy on two separate weight tables (see
 * Quaver.API ScoreProcessorKeys.JudgementScoreWeighting /
 * JudgementAccuracyWeighting) — they are NOT the same numbers. Score uses
 * these directly; accuracy is intentionally punishing (negative Okay/Miss).
 */
export const JUDGEMENT_SCORE_WEIGHT: Record<Judgement, number> = {
  marvelous: 100,
  perfect: 50,
  great: 25,
  good: 10,
  okay: 5,
  miss: 0,
};

export const JUDGEMENT_ACCURACY_WEIGHT: Record<Judgement, number> = {
  marvelous: 100,
  perfect: 98.25,
  great: 65,
  good: 25,
  okay: -100,
  miss: -50,
};

/** Quaver's score multiplier ramps up every 10 consecutive non-broken hits, capped at index 15. */
export const MULTIPLIER_COUNT_TO_INCREASE_INDEX = 10;
export const MULTIPLIER_MAX_INDEX = 15;
export const MAX_MULTIPLIER_COUNT = MULTIPLIER_MAX_INDEX * MULTIPLIER_COUNT_TO_INCREASE_INDEX;

/**
 * Mirrors ScoreProcessorKeys.CalculateSummedScore(): the score you'd get if every
 * judgement in the chart were a Marvelous, used as the denominator so Score always
 * tops out at 1,000,000.
 */
export function calculateSummedScore(totalJudgements: number): number {
  let summedScore = 0;
  for (let i = 1; i <= totalJudgements && i < MAX_MULTIPLIER_COUNT; i++) {
    summedScore += JUDGEMENT_SCORE_WEIGHT.marvelous + MULTIPLIER_COUNT_TO_INCREASE_INDEX * Math.floor(i / MULTIPLIER_COUNT_TO_INCREASE_INDEX);
  }
  if (totalJudgements >= MAX_MULTIPLIER_COUNT) {
    summedScore += (totalJudgements - (MAX_MULTIPLIER_COUNT - 1)) * (JUDGEMENT_SCORE_WEIGHT.marvelous + MAX_MULTIPLIER_COUNT);
  }
  return summedScore;
}

/** Mirrors ScoreProcessorKeys.CalculateAccuracy(): clamped to 0 before scaling back up to a percentage. */
export function calculateAccuracy(counts: Record<Judgement, number>): number {
  const totalJudgements = Object.values(counts).reduce((a, b) => a + b, 0);
  if (totalJudgements === 0) return 100;

  const weighted = (Object.entries(counts) as [Judgement, number][]).reduce(
    (sum, [judgement, count]) => sum + JUDGEMENT_ACCURACY_WEIGHT[judgement] * count,
    0,
  );

  return Math.max(weighted / (totalJudgements * JUDGEMENT_ACCURACY_WEIGHT.marvelous), 0) * JUDGEMENT_ACCURACY_WEIGHT.marvelous;
}

export const JUDGEMENT_COLOR: Record<Judgement, string> = {
  marvelous: "#facc15",
  perfect: "#60a5fa",
  great: "#34d399",
  good: "#a3e635",
  okay: "#fb923c",
  miss: "#f87171",
};

export function classify(deltaMs: number): Judgement {
  const abs = Math.abs(deltaMs);
  if (abs <= JUDGEMENT_WINDOWS_MS.marvelous) return "marvelous";
  if (abs <= JUDGEMENT_WINDOWS_MS.perfect) return "perfect";
  if (abs <= JUDGEMENT_WINDOWS_MS.great) return "great";
  if (abs <= JUDGEMENT_WINDOWS_MS.good) return "good";
  if (abs <= JUDGEMENT_WINDOWS_MS.okay) return "okay";
  return "miss";
}

/**
 * Long note releases in Quaver get a 1.5x-widened window (ScoreProcessorKeys.
 * WindowReleaseMultiplier) and can never land on "Okay" — Default* judgement
 * settings round anything past Great, in or out of the release window, up to
 * Good (JudgementWindows.LNMissJudgement). Landing outside the widened Okay
 * window (a release way too early or way too late) is a Miss.
 */
export const RELEASE_WINDOW_MULTIPLIER = 1.5;

export function classifyRelease(deltaMs: number): Judgement {
  const abs = Math.abs(deltaMs);
  if (abs <= JUDGEMENT_WINDOWS_MS.marvelous * RELEASE_WINDOW_MULTIPLIER) return "marvelous";
  if (abs <= JUDGEMENT_WINDOWS_MS.perfect * RELEASE_WINDOW_MULTIPLIER) return "perfect";
  if (abs <= JUDGEMENT_WINDOWS_MS.great * RELEASE_WINDOW_MULTIPLIER) return "great";
  if (abs <= JUDGEMENT_WINDOWS_MS.okay * RELEASE_WINDOW_MULTIPLIER) return "good";
  return "miss";
}

export function emptyJudgeCounts(): Record<Judgement, number> {
  return { marvelous: 0, perfect: 0, great: 0, good: 0, okay: 0, miss: 0 };
}
