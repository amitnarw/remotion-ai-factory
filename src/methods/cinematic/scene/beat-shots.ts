/* eslint-disable @remotion/non-pure-animation -- pure shot-list data; this module is not a React animation */
/**
 * src/methods/cinematic/scene/beat-shots.ts — direction for a planned story.
 *
 * A planned spec carries `story.beats` (the AI's narration beats, in seconds).
 * The reviewed `coast` stage, however, registers exactly three shots by name:
 *
 *   hillside-wide   the coast hillside, the hat small on the last post
 *   the-post        medium: the gust rocks the hat, then it lets go
 *   into-the-sky    the hat tumbles up past the cloud
 *
 * `shot()` in vendor/00_core.js ignores any name it does not know, so a block
 * that invents one shot per beat would render black. Instead this module times
 * the three reviewed shots from the beats: the beat list is split into three
 * contiguous groups and each group's first beat starts its shot. The opening
 * shot absorbs the hook (beats usually begin after it) and the closing shot
 * absorbs the tail, so the block still covers [0, duration] exactly.
 *
 * The action for the middle shot comes from the pace of the beats it covers.
 * (The coast stage's drawings do not read `action` yet; the next stage can.)
 *
 * Pure and testable: no browser, no renderer, no import of another method.
 */
import { SAFE_BOX } from "../frame";
import {
  CinematicBlockSchema,
  coversDuration,
  type CinematicBlock,
  type CinematicAction,
  type CinematicShot,
} from "../spec";

/** The minimum a beat needs for this module; a full story beat is accepted. */
export interface BeatLike {
  id: string;
  /** Seconds, global film time. Absent on a beat that was never timed. */
  from?: number;
  to?: number;
  pace?: "quick" | "normal" | "linger";
}

/** The three names the coast stage registers, in story order. */
export const COAST_SHOT_NAMES = ["hillside-wide", "the-post", "into-the-sky"] as const;

/** Reviewed focus points, all inside SAFE_BOX (x 660–1260, y 120–960). */
const FOCUS = [
  { x: 960, y: 560 },
  { x: 960, y: 500 },
  { x: 960, y: 400 },
] as const;

/** Used when the beats cannot place two usable cuts. */
const FALLBACK_WEIGHTS = [0.35, 0.35, 0.3] as const;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface TimedBeat {
  from: number;
  to: number;
  pace?: BeatLike["pace"];
}

/**
 * Beats that can place a cut: finite times, positive length, clipped to the
 * film. Untimed beats are not errors (an early pipeline can leave them blank);
 * they simply do not steer the picture.
 */
function timedBeats(beats: BeatLike[], duration: number): TimedBeat[] {
  const out: TimedBeat[] = [];
  for (const b of beats) {
    if (!Number.isFinite(b.from) || !Number.isFinite(b.to)) continue;
    const from = clamp(b.from as number, 0, duration);
    const to = clamp(b.to as number, 0, duration);
    if (to <= from) continue;
    out.push({ from, to, pace: b.pace });
  }
  return out.sort((a, b) => a.from - b.from);
}

/**
 * Two cut points taken from the first beat of each beat group, kept inside the
 * middle of the film so no shot can collapse to nothing. Null when the beats
 * cannot place both cuts (then the caller uses the reviewed default rhythm).
 */
function cutsFor(beats: TimedBeat[], duration: number): [number, number] | null {
  if (beats.length < 2) return null;
  const i1 = clamp(Math.floor(beats.length / 3), 0, beats.length - 1);
  const i2 = clamp(Math.floor((2 * beats.length) / 3), i1 + 1, beats.length - 1);
  const lo = duration * 0.15;
  const hi = duration * 0.85;
  const c1 = round3(clamp(beats[i1].from, lo, hi));
  const c2 = round3(clamp(beats[i2].from, lo, hi));
  if (c2 - c1 < 0.3) return null;
  return [c1, c2];
}

/** quick beats push the picture, linger beats hold it, normal beats lean. */
function actionFromPace(beats: TimedBeat[]): CinematicAction {
  const count = { quick: 0, normal: 0, linger: 0 };
  for (const b of beats) if (b.pace) count[b.pace]++;
  if (count.quick > count.normal && count.quick > count.linger) return "lift";
  if (count.linger > count.normal && count.linger > count.quick) return "rest";
  return "lean";
}

/**
 * Three contiguous shots covering [0, duration]. Times follow the story's
 * beats; names and focus stay on the reviewed coast stage so the art renders.
 */
export function beatShotList(beats: BeatLike[], duration: number): CinematicShot[] {
  if (!Number.isFinite(duration) || duration < 1) {
    throw new Error(`beatShotList: duration must be at least 1 s, got ${String(duration)}`);
  }
  const timed = timedBeats(beats, duration);
  const cuts = cutsFor(timed, duration);
  const [a, b] = cuts ?? [
    round3(duration * FALLBACK_WEIGHTS[0]),
    round3(duration * (FALLBACK_WEIGHTS[0] + FALLBACK_WEIGHTS[1])),
  ];
  const middleBeats = timed.filter((x) => x.from < b && x.to > a);

  return [
    {
      name: COAST_SHOT_NAMES[0],
      from: 0,
      to: a,
      framing: "wide",
      focus: { ...FOCUS[0] },
      action: "rest",
      transition: "cut",
    },
    {
      name: COAST_SHOT_NAMES[1],
      from: a,
      to: b,
      framing: "medium",
      focus: { ...FOCUS[1] },
      action: actionFromPace(middleBeats),
      transition: "dissolve",
      transitionSeconds: 0.5,
    },
    {
      name: COAST_SHOT_NAMES[2],
      from: b,
      to: round3(duration),
      framing: "wide",
      focus: { ...FOCUS[2] },
      action: "tumble",
      transition: "dissolve",
      transitionSeconds: 0.6,
    },
  ];
}

/**
 * Cue times relative to the beats' shot windows. The names are the coast
 * stage's own (it animates the hat's gust and launch from them); the times
 * land inside the middle shot for any beat split.
 */
export function beatCues(
  shots: CinematicShot[],
  duration: number,
): Record<string, number> {
  const [first, mid, last] = shots;
  const span = mid.to - mid.from;
  const lastSpan = last.to - last.from;
  return {
    "first-breeze": round3(first.to * 0.23),
    gust: round3(mid.from + 0.14 * span),
    rock: round3(mid.from + 0.26 * span),
    lift: round3(mid.from + 0.43 * span),
    gone: round3(mid.from + 0.71 * span),
    "sky-tumble": round3(last.from + 0.33 * lastSpan),
    /** Kept explicit so a reader can see the film's length agrees. */
    end: round3(duration),
  };
}

/** The complete, validated block for a story spec. */
export function beatBlock(
  beats: BeatLike[],
  duration: number,
  title = "A Short Film",
): CinematicBlock {
  if (beats.length === 0) {
    throw new Error("beatBlock: needs at least one story beat");
  }
  const shots = beatShotList(beats, duration);
  const block = CinematicBlockSchema.parse({
    kind: "cinematic",
    scene: "coast",
    title,
    duration: round3(duration),
    shots,
    cues: beatCues(shots, duration),
  });
  if (!coversDuration(block, duration, 1e-3)) {
    throw new Error(`beatBlock: shots do not cover 0..${duration}s without gaps`);
  }
  // Every focus must survive the 9:16 crop, or the subject is painted offscreen.
  for (const s of block.shots) {
    if (
      s.focus.x < SAFE_BOX.x0 ||
      s.focus.x > SAFE_BOX.x1 ||
      s.focus.y < SAFE_BOX.y0 ||
      s.focus.y > SAFE_BOX.y1
    ) {
      throw new Error(`beatBlock: shot "${s.name}" focus (${s.focus.x}, ${s.focus.y}) is outside the safe box`);
    }
  }
  return block;
}
