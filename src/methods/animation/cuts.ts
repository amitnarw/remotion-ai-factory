/**
 * cuts.ts — where a method-B stage cuts to its next shot.
 *
 * Pure and shared: the browser scene (scene/main.ts) uses it to pick a camera
 * per frame, and the gate (scripts/method-check.ts) uses it to render one still
 * per shot and to test that each cut actually jumps. Because the cuts come from
 * the measured start of each spoken line, rewriting a line in the editor moves
 * the cut with it - nothing here is ever baked in at a fixed second.
 *
 * The hook is not a spoken beat, so it keeps the opening framing until the
 * first line starts; that is the one composition the picture review praised.
 */
import type { ShotSpec } from "../../generator/spec.schema";
import { stageSpans } from "./stages";

export interface Cue {
  /** Seconds, the measured start of a spoken line. */
  at: number;
  /** Seconds, the measured length (optional; only the start places a cut). */
  dur?: number;
}

export interface Span {
  stage: string;
  from: number;
  to: number;
}

/** A shot must last at least this long before another cut may land. */
export const MIN_SHOT = 0.8;
/** No cut this close to the end of a stage: the last shot needs room to land. */
export const MIN_TAIL = 0.6;
/** Two lines this close together share one shot rather than flicker. */
const MIN_GAP = 0.45;
/** A stage never needs more than this many shots; longer films reuse rigs. */
export const MAX_CUTS = 6;

/**
 * The cuts inside one stage span, in absolute seconds, sorted. A stage with no
 * usable cue stays one shot, which is what an archived spec and a data film do.
 */
export function cutsInSpan(from: number, to: number, cues: Cue[]): number[] {
  if (!Number.isFinite(from) || !Number.isFinite(to) || to - from < MIN_SHOT + MIN_TAIL) return [];
  const times = cues
    .map((c) => c.at)
    .filter((at) => Number.isFinite(at))
    .sort((a, b) => a - b);
  const cuts: number[] = [];
  for (const at of times) {
    if (at < from + MIN_SHOT || at > to - MIN_TAIL) continue;
    if (cuts.length && at - cuts[cuts.length - 1] < MIN_GAP) continue;
    cuts.push(at);
    if (cuts.length >= MAX_CUTS) break;
  }
  return cuts;
}

/** The shot windows of one span, gap-free, starting at the span's first frame. */
export function shotBounds(from: number, to: number, cuts: number[]): { from: number; to: number }[] {
  const edges = [from, ...cuts.filter((c) => c > from && c < to), to];
  const out: { from: number; to: number }[] = [];
  for (let i = 0; i < edges.length - 1; i++) out.push({ from: edges[i], to: edges[i + 1] });
  return out;
}

/** The shot that owns a second, as an index into shotBounds. */
export function shotIndexAt(cuts: number[], t: number): number {
  let index = 0;
  for (const cut of cuts) if (t >= cut) index++;
  return Math.max(0, Math.min(index, cuts.length));
}

/** Which camera rig a shot uses: rigs are reused in order when there are more
 *  shots than framings, so a long film never needs an unbounded rig list. */
export function rigFor(shot: number, rigs: number): number {
  if (rigs <= 0) return 0;
  return shot % rigs;
}

/** The stage spans a spec renders, the same rule scene/main.ts uses. */
export function spansFor(spec: Pick<ShotSpec, "data" | "animation" | "scenes">): Span[] {
  return stageSpans(spec);
}

/** Every placed cut in the film, absolute seconds, in order. */
export function allCuts(spans: Span[], cues: Cue[]): number[] {
  return spans
    .slice()
    .sort((a, b) => a.from - b.from)
    .flatMap((s) => cutsInSpan(s.from, s.to, cues));
}

/** One still per shot: the middle of each shot window, stage by stage. */
export function shotMidpoints(spans: Span[], cues: Cue[]): number[] {
  return spans
    .slice()
    .sort((a, b) => a.from - b.from)
    .flatMap((s) => {
      const cuts = cutsInSpan(s.from, s.to, cues);
      return shotBounds(s.from, s.to, cuts).map((b) => (b.from + b.to) / 2);
    });
}

/** The measured spoken lines of a spec, hook excluded (the hook is a caption,
 *  not a beat, and keeps the opening framing). */
export function cuesFor(spec: Pick<ShotSpec, "story">): Cue[] {
  const beats = spec.story?.beats ?? [];
  const cues: Cue[] = [];
  for (const b of beats) {
    const line = (b.lines ?? []).find((l) => l.at !== undefined);
    if (line?.at !== undefined) {
      cues.push({ at: line.at, dur: line.dur });
      continue;
    }
    // Older specs carry the beat window but not the line start: the beat's own
    // start is the best available answer, and the cut still follows an edit.
    if (b.from !== undefined) cues.push({ at: b.from });
  }
  return cues;
}
