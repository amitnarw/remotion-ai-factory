/**
 * src/methods/cinematic/scene/deep-shots.ts — the shot list for method D's
 * `deep` stage: a painted descent through the ocean's real depths.
 *
 * Pure and testable: no browser, no renderer, no import of another method.
 * The timings mirror `src/methods/animation/depth-plan.ts` (3 s hook, even
 * stop windows, 3 s close) so the cinematic film and the animation film hit
 * the same numbers on the same seconds — but this module re-implements that
 * math locally: method D never borrows from method B.
 *
 * Shots are contiguous and cover [0, duration] for any duration >= 6 s:
 *
 *   surface     the hook — light from above, first bubbles
 *   stop i      one painted subject per cited depth (diver, lamp, tower,
 *               ship, mountain, trench)
 *   column      the close — the whole water column, mean-depth line at 3.7 km
 *
 * Every shot's focus sits inside the vertical-safe box (x 660–1260, y 120–960)
 * so the 9:16 cover-crop keeps the subject, and the stage draws each subject
 * near its focus.
 */

import {
  CinematicBlockSchema,
  coversDuration,
  type CinematicBlock,
  type CinematicShot,
} from "../spec";

const HOOK = 3;
const CLOSE = 3;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** One cue time shared by the stage and its sound cues (seconds). */
interface CueTimes {
  /** First surface contact — a splash under the hook. */
  splash: number;
  /** Per-stop cue (keyed by stop index): bubbles, creak or pressure hit. */
  stop: number[];
  /** The close card appears. */
  resolve: number;
}

/** The painted subject for each stop: motif, art-space focus and cue offset. */
const SUBJECTS: Array<{
  /** Motif the stage paints (diver / lamp / tower / ship / mountain / trench). */
  motif: string;
  /** Focus point in 1920x1080 art space, inside the safe box. */
  focus: { x: number; y: number };
  /** Seconds after the stop's start at which its SFX cue lands. */
  cue: number;
  /** Transition into this shot. */
  transition: "cut" | "dissolve" | "dip";
  /** Seconds of transition (default per type). */
  transitionSeconds?: number;
}> = [
  // The crop centres each focus, so a subject drawn at art 960 lands at output
  // x 640 with focus 904 — right of the depth scale (which ends near 340) and
  // clear of the right edge. Every stop draws at 960 and keeps that focus.
  { motif: "diver", focus: { x: 904, y: 430 }, cue: 0.3, transition: "dissolve", transitionSeconds: 0.4 },
  { motif: "lamp", focus: { x: 904, y: 430 }, cue: 0.3, transition: "dissolve", transitionSeconds: 0.4 },
  { motif: "tower", focus: { x: 904, y: 410 }, cue: 0.3, transition: "dissolve", transitionSeconds: 0.5 },
  { motif: "ship", focus: { x: 904, y: 430 }, cue: 0.2, transition: "dip", transitionSeconds: 0.6 },
  { motif: "mountain", focus: { x: 904, y: 410 }, cue: 0.3, transition: "dissolve", transitionSeconds: 0.5 },
  { motif: "trench", focus: { x: 960, y: 450 }, cue: 0.1, transition: "dissolve", transitionSeconds: 0.6 },
];

/** Map a data item to its painted subject by position in the sorted list. */
function subjectFor(index: number): typeof SUBJECTS[number] {
  return SUBJECTS[index] ?? SUBJECTS[SUBJECTS.length - 1];
}

/**
 * One shot per stop plus the surface hook and the column close, all
 * contiguous from 0 to `duration`. The stop weights are fixed proportions of
 * the hook-to-close span, so a 6 s teaser and a 30 s film share one rhythm.
 */
export function deepShotList(
  items: Array<{ label: string; value: number; art?: string }>,
  duration: number,
): CinematicShot[] {
  if (!Number.isFinite(duration) || duration < 6) {
    throw new Error(`deepShotList: duration must be at least 6 s, got ${String(duration)}`);
  }
  const sorted = [...items].sort((a, b) => a.value - b.value);
  const hookEnd = Math.min(HOOK, duration * 0.12);
  const closeAt = Math.max(hookEnd + 1, duration - CLOSE);
  const per = (closeAt - hookEnd) / Math.max(1, sorted.length);

  const shots: CinematicShot[] = [
    {
      name: "surface",
      from: 0,
      to: round3(hookEnd),
      framing: "wide",
      focus: { x: 960, y: 470 },
      action: "rest",
      motif: "surface",
      transition: "cut",
    },
  ];

  let prev = round3(hookEnd);
  sorted.forEach((item, i) => {
    const subj = subjectFor(i);
    const from = round3(prev);
    const to = round3(from + per);
    prev = to;
    shots.push({
      name: `stop-${i + 1}`,
      from,
      to,
      framing: i % 2 === 0 ? "medium" : "wide",
      focus: subj.focus,
      action: "rest",
      motif: subj.motif,
      transition: subj.transition,
      ...(subj.transitionSeconds !== undefined ? { transitionSeconds: subj.transitionSeconds } : {}),
    });
  });

  shots.push({
    name: "column",
    from: round3(prev),
    to: round3(duration),
    framing: "wide",
    focus: { x: 960, y: 500 },
    action: "rest",
    motif: "column",
    transition: "dissolve",
    transitionSeconds: 0.6,
  });
  return shots;
}

/** Named times the stage and its sound cues share (seconds). */
export function deepCues(items: Array<{ value: number }>, duration: number): CueTimes {
  const sorted = [...items].sort((a, b) => a.value - b.value);
  const hookEnd = Math.min(HOOK, duration * 0.12);
  const closeAt = Math.max(hookEnd + 1, duration - CLOSE);
  const per = (closeAt - hookEnd) / Math.max(1, sorted.length);
  /** The stop cue lands inside its shot, at the subject's cue offset. */
  const stop = sorted.map((_item, i) => {
    const subj = subjectFor(i);
    return round3(hookEnd + i * per + subj.cue);
  });
  return {
    splash: round3(0.1),
    stop,
    /** The close card fades in. */
    resolve: round3(closeAt + 0.7),
  };
}

/** The complete, validated block. `items` are the spec's data.items. */
export function deepBlock(
  items: Array<{ label: string; value: number; art?: string }>,
  duration: number,
  title = "How deep is the ocean?",
): CinematicBlock {
  const shots = deepShotList(items, duration);
  const cues = deepCues(items, duration);
  const block = CinematicBlockSchema.parse({
    kind: "cinematic",
    scene: "deep",
    title,
    duration: round3(duration),
    shots,
    cues: {
      splash: cues.splash,
      ...Object.fromEntries(cues.stop.map((t, i) => [`stop-${i + 1}`, t])),
      resolve: cues.resolve,
    },
  });
  if (!coversDuration(block, duration, 1e-3)) {
    throw new Error(`deepBlock: shots do not cover 0..${duration}s without gaps`);
  }
  return block;
}
