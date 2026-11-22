/**
 * src/methods/cinematic/scene/bars-shots.ts — the shot list for method D's
 * `bars` stage: a painted bar chart of the spec's cited numbers.
 *
 * Pure and testable: no browser, no renderer, no import of another method.
 * The timing shape mirrors deep-shots (3 s hook, even windows, 3 s close) but
 * this module re-implements it locally — method D never borrows from method B.
 * Bars keep the spec's order: a bars film may be in any order.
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

export interface BarsItem {
  label: string;
  value: number;
  note?: string;
}

/** The value carried by a shot, in art space, for the stage to paint. */
export interface BarsCue {
  name: string;
  value: number;
  label: string;
}

/**
 * One shot per cited bar plus a hook and a column close, contiguous from 0 to
 * `duration`. Each stop shot's `motif` is `bar:<value>` so the stage can draw
 * the number from the spec — never from a literal in the stage file.
 */
export function barsShotList(items: BarsItem[], duration: number): CinematicShot[] {
  if (!Number.isFinite(duration) || duration < 6) {
    throw new Error(`barsShotList: duration must be at least 6 s, got ${String(duration)}`);
  }
  const hookEnd = Math.min(HOOK, duration * 0.12);
  const closeAt = Math.max(hookEnd + 1, duration - CLOSE);
  const per = (closeAt - hookEnd) / Math.max(1, items.length);

  const shots: CinematicShot[] = [
    {
      name: "surface",
      from: 0,
      to: round3(hookEnd),
      framing: "wide",
      focus: { x: 960, y: 470 },
      action: "rest",
      motif: "hook",
      transition: "cut",
    },
  ];
  let prev = round3(hookEnd);
  items.forEach((item, i) => {
    const from = round3(prev);
    const to = round3(from + per);
    prev = to;
    shots.push({
      name: `bar-${i + 1}`,
      from,
      to,
      framing: "medium",
      // The focus stays inside the vertical-safe box (x 660-1260, y 120-960)
      // so the 9:16 cover-crop keeps the chart and its number.
      focus: { x: 960, y: 470 },
      action: "lift",
      motif: `bar:${item.value}`,
      transition: i === 0 ? "cut" : "dissolve",
      transitionSeconds: i === 0 ? undefined : 0.35,
    });
  });
  shots.push({
    name: "column",
    from: round3(prev),
    to: round3(duration),
    framing: "wide",
    focus: { x: 960, y: 470 },
    action: "rest",
    motif: "column",
    transition: "dissolve",
    transitionSeconds: 0.5,
  });
  return shots;
}

/** The values the stage paints, keyed by shot name, straight from the spec. */
export function barsCues(items: BarsItem[]): BarsCue[] {
  return items.map((item, i) => ({
    name: `bar-${i + 1}`,
    value: item.value,
    label: item.label,
  }));
}

/** The complete, validated block. `items` are the spec's data.items. */
export function barsBlock(
  items: BarsItem[],
  duration: number,
  title = "How deep is the ocean?",
): CinematicBlock {
  const shots = barsShotList(items, duration);
  return CinematicBlockSchema.parse({
    kind: "cinematic",
    scene: "bars",
    title,
    duration: round3(duration),
    shots,
    cues: Object.fromEntries(barsCues(items).map((c) => [`value-${c.name}`, c.value])),
    fadeIn: 0.8,
    fadeOut: 1.2,
  }) as CinematicBlock;
}

/** True when the block covers the film exactly. */
export function barsCover(block: CinematicBlock, duration: number): boolean {
  return coversDuration(block, duration, 1e-3);
}
