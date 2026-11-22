/**
 * src/methods/cinematic/still-time.ts — where a still-preview request points
 * in a method-D (cinematic) film.
 *
 * Pure: the server route and the editor need the same answer, and it must be
 * testable without a browser. A depth film previews a stop's mid-hold (the
 * moment the painted subject and the cited number are both up); a story film
 * previews its first shot's mid-hold (t=0 is the fade-in, which is black).
 *
 * Direction comes from `cinematicDataFor`, so the preview points at the same
 * shot list the render will use (a beat-timed story included).
 */
import type { ShotSpec } from "../../generator/spec.schema";
import { cinematicDataFor } from "./data";

export interface StillTime {
  at: number;
  /** What this moment is, for the panel to show beside the still. */
  note: string;
}

/** The second a cinematic still preview should render. */
export function cinematicStillTime(
  spec: ShotSpec,
  item?: number,
  at?: number,
): StillTime | { error: string } {
  if (at !== undefined) {
    if (!Number.isFinite(at) || at < 0) return { error: "at must be a finite time in seconds" };
    return { at, note: `still at ${at.toFixed(2)}s` };
  }
  const data = cinematicDataFor(spec);
  if (spec.data?.kind === "depth") {
    const sorted = [...spec.data.items].sort((a, b) => a.value - b.value);
    const pick = item ?? 0;
    if (!Number.isInteger(pick) || pick < 0 || pick >= sorted.length) {
      return { error: `stop ${pick} is out of range (the film has ${sorted.length} stops)` };
    }
    const shot = data.block.shots.find((s) => s.name === `stop-${pick + 1}`);
    if (!shot) return { error: `the deep stage has no shot for stop ${pick}` };
    const mid = (shot.from + shot.to) / 2;
    return { at: mid, note: `${sorted[pick].label} · mid-hold ${mid.toFixed(2)}s` };
  }
  if (spec.data?.kind === "bars") {
    const bars = spec.data.items;
    const pick = item ?? 0;
    if (!Number.isInteger(pick) || pick < 0 || pick >= bars.length) {
      return { error: `bar ${pick} is out of range (the film has ${bars.length} bars)` };
    }
    const shot = data.block.shots.find((s) => s.name === `bar-${pick + 1}`);
    if (!shot) return { error: `the bars stage has no shot for bar ${pick}` };
    const mid = (shot.from + shot.to) / 2;
    return { at: mid, note: `${bars[pick].label} · mid-hold ${mid.toFixed(2)}s` };
  }
  if (item !== undefined) return { error: "this video has no depth stops to preview" };
  const shot = data.block.shots[0];
  const mid = (shot.from + shot.to) / 2;
  return { at: mid, note: `${shot.name} · mid-hold ${mid.toFixed(2)}s` };
}
