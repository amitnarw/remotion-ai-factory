/**
 * src/methods/still-preview.ts — the editor's still-preview seam.
 *
 * The server must not know how each method finds a preview time, and a method
 * must not import another method (src/methods/isolation.test.ts). This file is
 * the one place allowed to import both: it dispatches to method B's rule or
 * method D's, and keeps the readable rejection for methods that cannot preview.
 */
import type { ShotSpec } from "../generator/spec.schema";
import { stillTimeFor as animationStillTime, type StillTime } from "./animation/still-time";
import { cinematicStillTime } from "./cinematic/still-time";

export type { StillTime };

/** Why a still cannot be rendered for this spec, or null when it can. */
export function stillMethodProblem(spec: Pick<ShotSpec, "settings">): string | null {
  const method = spec.settings?.method ?? "factory";
  if (method === "animation" || method === "cinematic") return null;
  return `the still preview only renders animation and cinematic films (this one uses "${method}")`;
}

/** The second to render, in the spec's own time base. */
export function stillTimeFor(
  spec: ShotSpec,
  item?: number,
  at?: number,
): StillTime | { error: string } {
  const method = spec.settings?.method ?? "factory";
  if (method === "cinematic") return cinematicStillTime(spec, item, at);
  return animationStillTime(spec, item, at);
}
