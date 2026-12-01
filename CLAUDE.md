@AGENTS.md

# Package manager

Use `nub` (not `npm`) for installing dependencies and running scripts in this repo — `nub install`, `nub run dev`, etc. It's a pnpm-compatible Node toolkit already available on this machine at `~/.hermes/node/bin/nub` (on PATH). `npm install` here hits a persistent local arborist bug unrelated to this project's dependencies.

# Gameplay accuracy standard

Any gameplay mechanic with a real-game equivalent (judgement windows, scoring, health, scroll speed scale, etc.) must match actual osu!mania or Quaver behavior — verify against their wiki/source before changing, don't invent numbers. Note which source you followed in a comment.

- Judgement windows (`lib/game/judgement.ts`) follow Quaver's official "Standard" preset: Marvelous ±18ms, Perfect ±43ms, Great ±76ms, Good ±106ms, Okay ±127ms, Miss ±164ms. Confirmed accurate as of 2026-09-16.
- Score and accuracy (`lib/game/judgement.ts`, `app/play/PlayGame.tsx`) mirror Quaver.API's `ScoreProcessorKeys`: separate score weights (Marv 100/Perf 50/Great 25/Good 10/Okay 5/Miss 0) vs. accuracy weights (Marv 100/Perf 98.25/Great 65/Good 25/Okay -100/Miss -50), a 0-15 combo multiplier index that ramps up every 10 hits (Good hits knock it back by 10, Miss by 20), and `Score = 1,000,000 * scoreCount / summedScore`. Verified against `Quaver/Quaver.API` source as of 2026-09-22.
- Long note releases (`classifyRelease` in `lib/game/judgement.ts`, used by `judgeRelease` in `app/play/PlayGame.tsx`) mirror `ScoreProcessorKeys.CalculateScore`'s release path: all tap windows widen ×1.5, "Okay" is never a valid release judgement (rounds up to Good, matching default `LNMissJudgement`), and a release outside the widened Okay window is a Miss. Missing an LN head entirely (never pressed, or pressed in the outer Miss band) costs two judgement slots, matching `HitObjectInfo.JudgementCount` counting an LN as head+tail. Verified against `Quaver/Quaver.API` source as of 2026-09-23.
- Scroll speed (`pixelsPerMs` in `app/play/PlayGame.tsx`) mirrors Quaver's `TimingGroupControllerKeys.ScrollSpeed`: `pixels = elapsedMs * (rawScrollSpeed / 10) / 20`, computed in Quaver's fixed 1366x768 virtual resolution (`Wobble`'s `WindowManager.BaseResolution`) and scaled onto our fixed 640px canvas via `height / 768`, so a given scroll speed setting produces the same note-travel time as it would in Quaver regardless of screen size. Verified against `Quaver/Quaver`'s `TimingGroupControllerKeys.cs`, `ScrollGroupControllerKeys.cs`, `NoteControllerKeys.cs` and `Quaver/Wobble`'s `WindowManager.cs` as of 2026-09-23.
- osu!mania's hit windows are NOT a fixed preset — they're computed per-beatmap from Overall Difficulty (OD), e.g. ScoreV2 PERFECT = `22.4 − 0.6×OD` (OD≤5) or `24.9 − 1.1×OD` (OD≥5). A single hardcoded window set can't represent osu!mania accurately; if osu!-sourced real charts are ever added, judgement windows need to be computed from that map's OD rather than reusing the Quaver constants.

## Modules

<!-- kit:modules start: managed by Kit's scripts. Change a module's snippet in Kit, not here. -->
<!-- kit:modules end -->
