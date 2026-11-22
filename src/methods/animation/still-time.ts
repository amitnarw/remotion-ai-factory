/**
 * still-time.ts — where a still-preview request points in a method-B film.
 *
 * Pure: the server route (server/film.ts) and the editor both need the same
 * answer, and it must be testable without a browser. A data film previews a
 * stop's mid-hold (the moment the plate and the cited number are both up);
 * anything else defaults to the first frame with a note saying so.
 *
 * Method D has its own rule in cinematic/still-time.ts; the dispatcher that
 * chooses between them is src/methods/still-preview.ts (a method may not import
 * another method).
 */
import { videoSeconds, type ShotSpec } from "../../generator/spec.schema";
import { depthPlan } from "./depth-plan";
import { barsPlan } from "./bars-plan";

export interface StillTime {
  at: number;
  /** What this moment is, for the panel to show beside the still. */
  note: string;
}

/**
 * The second to render. An explicit `at` wins; a data film's `item` (its stop
 * index) lands on the middle of that stop's hold; a data film with no item
 * previews its first stop; everything else previews 0 with a note.
 */
export function stillTimeFor(spec: ShotSpec, item?: number, at?: number): StillTime | { error: string } {
  if (at !== undefined) {
    if (!Number.isFinite(at) || at < 0) return { error: "at must be a finite time in seconds" };
    return { at, note: `still at ${at.toFixed(2)}s` };
  }
  if (spec.data?.kind === "depth") {
    const plan = depthPlan(spec.data, videoSeconds(spec));
    const pick = item ?? 0;
    if (!Number.isInteger(pick) || pick < 0 || pick >= plan.stops.length) {
      return { error: `stop ${pick} is out of range (the film has ${plan.stops.length} stops)` };
    }
    const stop = plan.stops[pick];
    const mid = (stop.at + stop.to) / 2;
    return { at: mid, note: `${stop.item.label} · mid-hold ${mid.toFixed(2)}s` };
  }
  if (spec.data?.kind === "bars") {
    const plan = barsPlan(spec.data, videoSeconds(spec));
    const pick = item ?? 0;
    if (!Number.isInteger(pick) || pick < 0 || pick >= plan.stops.length) {
      return { error: `bar ${pick} is out of range (the film has ${plan.stops.length} bars)` };
    }
    const stop = plan.stops[pick];
    const mid = (stop.at + stop.to) / 2;
    return { at: mid, note: `${stop.item.label} · mid-hold ${mid.toFixed(2)}s` };
  }
  if (item !== undefined) return { error: "this video has no data items to preview" };
  return { at: 0, note: "not a data film: previewing the first frame" };
}
