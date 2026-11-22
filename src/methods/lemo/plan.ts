/**
 * src/methods/lemo/plan.ts — the storyboard the user checks before a render.
 *
 * The router decides medium + style per beat; this module turns that decision
 * (and the renderer's final segments) into one row per beat: when, what is
 * said, which medium and style, why, and what moves. It adds no choices of its
 * own: it only reports routeBeats() plus any per-beat overrides that were
 * already applied there.
 *
 * Overrides live in settings.lemoPlan and are resolved by
 * catalog.ts/resolvePlanOverrides (so the drawing router and this view agree).
 * Rules:
 *   - forced mode wins: overrides are ignored for the whole video;
 *   - an override changes only its own beat;
 *   - K is an automatic-routing cap. Explicit choices may exceed K; that is a
 *     person's decision, not an error (see ScenePlan.aboveAutoK).
 */
import type { ShotSpec } from "../../generator/spec.schema";
import { findStyle } from "./catalog";
import { maxStylesFor, type RouteDecision, type RoutePlan } from "./router";

/** One row of the storyboard. */
export interface ScenePlanScene {
  beatId: string;
  /** Seconds, from the story beat. */
  from: number;
  to: number;
  /** What is said in this beat (or what it shows when there are no words). */
  text: string;
  medium: string;
  style: string;
  /** English style name from the catalogue. */
  name: string;
  /** Why the router chose it, or that the user chose it. */
  reason: string;
  /** A short, medium-specific motion description. */
  motion: string;
  /** True when settings.lemoPlan set this beat. */
  overridden: boolean;
  /** True when the beat is under the 1.2 s minimum and folded into a neighbour. */
  folded: boolean;
}

export interface ScenePlan {
  scenes: ScenePlanScene[];
  /** Distinct styles actually drawn, after overrides. */
  styleCount: number;
  /** The automatic cap for this duration (K). */
  autoK: number;
  /** Explicit overrides pushed the style count above K. Allowed by design. */
  aboveAutoK: boolean;
  /** Forced mode: one style for every beat, overrides ignored. */
  forced: boolean;
  duration: number;
  /** How many beats the user overrode. */
  overridesApplied: number;
}

interface TimedBeat {
  id: string;
  from: number;
  to: number;
  say?: string;
  see?: string;
}

/** Motion copy we own (never the library's style notes). */
const MOTION: Record<string, string> = {
  "type-only": "Words set, build and shift on the beat.",
  chart: "The plot draws itself, then a marker walks the line.",
  diagram: "Nodes appear in order, then the links connect them.",
  document: "Panels, labels and screens reveal in sequence.",
  "film-stock": "A cut sequence with a slow camera drift and grain.",
  painting: "Brush strokes build the image from ground to detail.",
  "3d-object": "The camera orbits the model while pieces settle.",
  print: "Ink layers register one over the other.",
  sketch: "Lines sketch on, then the note underlines itself.",
  "light-abstract": "Lines of light trace the frame and fade.",
};

export function motionFor(medium: string): string {
  return MOTION[medium] ?? "The picture moves with the beat.";
}

/** The beats the router times: positive length, in start order. */
function timedBeats(spec: ShotSpec): TimedBeat[] {
  return (spec.story?.beats ?? [])
    .map((b) => ({
      id: b.id,
      from: Number(b.from ?? 0),
      to: Number(b.to ?? 0),
      say: b.say,
      see: b.see,
    }))
    .filter((b) => b.to > b.from)
    .sort((a, b) => a.from - b.from);
}

function durationOf(spec: ShotSpec, route: RoutePlan): number {
  const fromBeats = (spec.story?.beats ?? []).reduce((m, b) => Math.max(m, Number(b.to ?? 0)), 0);
  const fromSegments = route.segments.reduce((m, s) => Math.max(m, s.to), 0);
  return Math.max(fromBeats, fromSegments);
}

/** The segment covering a beat's midpoint: what the renderer actually draws. */
function segmentAt(route: RoutePlan, mid: number) {
  return (
    route.segments.find((s) => mid >= s.from && mid < s.to) ??
    route.segments.find((s) => mid >= s.from && mid <= s.to) ??
    null
  );
}

function sceneOf(
  beat: TimedBeat,
  decision: RouteDecision | undefined,
  route: RoutePlan,
  overrides: Set<string>,
): ScenePlanScene {
  const mid = (beat.from + beat.to) / 2;
  const segment = segmentAt(route, mid);
  // The segment is render truth; the decision is the router's audit trail.
  // A short beat may have been folded away (no segment of its own).
  const medium = segment?.medium ?? decision?.medium ?? "type-only";
  const style = segment?.style ?? decision?.style ?? "";
  const name = findStyle(style)?.name ?? style;
  const baseReason = decision?.reason ?? `beat "${beat.say ?? beat.id}" -> ${medium} + ${style}`;
  const reason = segment
    ? baseReason
    : `${baseReason}; under 1.2 s, folded into the previous scene`;
  return {
    beatId: beat.id,
    from: beat.from,
    to: beat.to,
    text: (beat.say ?? beat.see ?? "").trim() || "(no words)",
    medium,
    style,
    name,
    reason,
    motion: motionFor(medium),
    overridden: overrides.has(beat.id),
    folded: !segment,
  };
}

/**
 * Build the storyboard from a routed plan. Callers pass `routeBeats(spec)` as
 * the route, so the view and the renderer read the same decisions.
 */
export function buildScenePlan(spec: ShotSpec, route: RoutePlan): ScenePlan {
  const forced = spec.settings?.lemoStyleMode === "forced";
  const overrides = new Set((spec.settings?.lemoPlan ?? []).map((o) => o.beatId));
  const duration = durationOf(spec, route);
  const autoK = maxStylesFor(duration);
  const beats = timedBeats(spec);

  let scenes: ScenePlanScene[];
  if (beats.length === 0) {
    // No story beats: the router makes one whole-video segment.
    const decision = route.decisions[0];
    const segment = route.segments[0];
    const medium = segment?.medium ?? decision?.medium ?? "type-only";
    const style = segment?.style ?? decision?.style ?? "";
    scenes = [
      {
        beatId: "whole-video",
        from: segment?.from ?? 0,
        to: segment?.to ?? duration,
        text: (spec.hook?.text ?? spec.title ?? "").trim() || "(whole video)",
        medium,
        style,
        name: findStyle(style)?.name ?? style,
        reason: decision?.reason ?? "no story beats - single house segment",
        motion: motionFor(medium),
        overridden: false,
        folded: false,
      },
    ];
  } else {
    scenes = beats.map((beat, i) => sceneOf(beat, route.decisions[i], route, overrides));
  }

  const styleCount = new Set(scenes.map((s) => s.style)).size;
  return {
    scenes,
    styleCount,
    autoK,
    aboveAutoK: styleCount > autoK,
    forced,
    duration,
    overridesApplied: forced ? 0 : scenes.filter((s) => s.overridden).length,
  };
}
