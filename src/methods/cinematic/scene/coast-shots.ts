/**
 * src/methods/cinematic/scene/coast-shots.ts — the v1 demo shot list.
 *
 * Three shots, the template's own story (a straw hat on a fence post is
 * carried off by the wind), re-staged for the vertical-safe box:
 *
 *   hillside-wide   the coast hillside, the hat small on the last post
 *   the-post        medium: the gust rocks the hat, then it lets go
 *   into-the-sky    the hat tumbles up past the cloud
 *
 * Every shot's focus is inside SAFE_BOX (x 660–1260, y 120–960) so the 9:16
 * cover-crop keeps the subject, and every shot's subject is drawn near that
 * focus by scene/20_coast.js. The list stretches to any duration: the three
 * weights are fixed, the times are not.
 *
 * Pure and testable: no browser, no renderer.
 */
import {
  CinematicBlockSchema,
  coversDuration,
  type CinematicBlock,
  type CinematicShot,
} from "../spec";

/** Fixed proportions, so a 6 s teaser and a 30 s film have the same rhythm. */
const WEIGHTS = [0.35, 0.35, 0.3] as const;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Three contiguous shots covering [0, duration]. Focus points sit on the
 * vertical-safe centre line (x = 960) and step upward as the hat climbs.
 */
export function coastShotList(duration: number): CinematicShot[] {
  if (!Number.isFinite(duration) || duration < 1) {
    throw new Error(`coastShotList: duration must be at least 1 s, got ${String(duration)}`);
  }
  const a = round3(duration * WEIGHTS[0]);
  const b = round3(duration * (WEIGHTS[0] + WEIGHTS[1]));
  const end = round3(duration);

  const shots: CinematicShot[] = [
    {
      name: "hillside-wide",
      from: 0,
      to: a,
      framing: "wide",
      focus: { x: 960, y: 560 },
      action: "rest",
      transition: "cut",
    },
    {
      name: "the-post",
      from: a,
      to: b,
      framing: "medium",
      focus: { x: 960, y: 500 },
      action: "lift",
      transition: "dissolve",
      transitionSeconds: 0.5,
    },
    {
      name: "into-the-sky",
      from: b,
      to: end,
      framing: "wide",
      focus: { x: 960, y: 400 },
      action: "tumble",
      transition: "dissolve",
      transitionSeconds: 0.6,
    },
  ];
  return shots;
}

/**
 * Named times the stage and its sound cues share. The gust window lies inside
 * the middle shot for every duration, because the weights are fixed.
 */
export function coastCues(duration: number): Record<string, number> {
  const cue = (fraction: number) => round3(duration * fraction);
  return {
    "first-breeze": cue(0.08),
    gust: cue(0.4),
    rock: cue(0.44),
    lift: cue(0.5),
    gone: cue(0.6),
    "sky-tumble": cue(0.8),
  };
}

/** The complete, validated block the demo and the stage use. */
export function coastBlock(duration: number, title = "The Straw Hat"): CinematicBlock {
  const shots = coastShotList(duration);
  const block = CinematicBlockSchema.parse({
    kind: "cinematic",
    scene: "coast",
    title,
    duration: round3(duration),
    shots,
    cues: coastCues(duration),
  });
  if (!coversDuration(block, duration, 1e-3)) {
    throw new Error(`coastBlock: shots do not cover 0..${duration}s without gaps`);
  }
  return block;
}

/** The block for a given film duration; convenience for callers that only know seconds. */
export function coastBlockFor(seconds: number): CinematicBlock {
  return coastBlock(seconds);
}
