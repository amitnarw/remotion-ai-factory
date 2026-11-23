/**
 * src/methods/animation/stages.ts — the closed catalog of stages method B can
 * draw, and the only place a stage is chosen.
 *
 * There is no fallback. A data film is identified by its block
 * (`spec.data.kind`); any other film must name a stage from this catalog in
 * `spec.animation.stage`. If neither is true, the plan is refused before a
 * picture is made. The old `recipeFor` returned `sea` for every unmatched
 * story, which is how "Endless Day" became a boat on a beach; see
 * docs/factory/23-visual-methods.md §15.13.
 *
 * Pure: no renderer, no fs, no three.js. The plan prompt, the UI review and
 * the renderer all read this one list.
 */
import type { ShotSpec } from "../../generator/spec.schema";

export interface StageInfo {
  /** Equals the renderer's recipe id. */
  id: string;
  /** Shown in the review banner and the plan prompt. */
  label: string;
  /** One line: what the stage draws. */
  summary: string;
  /** When a story calls for it, in the planner's words. */
  examples: string;
  /** Data films are chosen by their block, not by the planner. */
  needsData?: "depth" | "bars";
}

/**
 * The stages that exist and have passed their stills + gate checks. A stage is
 * added here only when it is ready; unbuilt ideas never appear in a prompt.
 */
export const ANIMATION_STAGES: readonly StageInfo[] = [
  {
    id: "sea",
    label: "Coast",
    summary: "One shoreline at any time of day: water, a low sun, one boat, a slow camera.",
    examples: "the sea, a beach, a shore, a harbour, a tide, a boat on open water",
  },
  {
    id: "sky",
    label: "Sky",
    summary: "One endless day over a low ridge: a sun that holds above the horizon, drifting cloud banks, a calm meadow.",
    examples: "the sun, daylight, clouds, a day that never ends, a sunrise or sunset held still",
  },
  {
    id: "landscape",
    label: "High ground",
    summary: "One aerial pass over a mountain range: a snow peak, haze layers, and a dark valley below.",
    examples: "a mountain, a peak, ice, a desert, a valley, height and scale, an aerial view of land",
  },
  {
    id: "interior",
    label: "Interior",
    summary: "One enclosed chamber: a lava lake, rock walls, light shafts through the roof, embers and dust.",
    examples: "inside a volcano, a cave, a chamber, molten rock, heat and pressure under the ground",
  },
  {
    id: "space",
    label: "Space",
    summary: "One orbital view of a planet and its moon: stars, a hard terminator, a slow orbit.",
    examples: "the Moon, a planet, orbit, astronomy, a night sky seen from space",
  },
  {
    id: "city",
    label: "City",
    summary: "One skyline at night: lit windows, a street grid, traffic streaks, a slow aerial pass.",
    examples: "a city, skyscrapers, a skyline at night, traffic, infrastructure, a place that never sleeps",
  },
  {
    id: "depth",
    label: "Ocean depth",
    summary: "One continuous dive from the surface to the sea floor, with a counter and a stop card.",
    examples: "how deep something is, measured as one descending scale",
    needsData: "depth",
  },
  {
    id: "bars",
    label: "Bar chart",
    summary: "A staged comparison of a few numbers, drawn as bars with a shared scale.",
    examples: "how two or more numbers compare side by side",
    needsData: "bars",
  },
];

const BY_ID = new Map(ANIMATION_STAGES.map((s) => [s.id, s]));

/** The stages a story film may name. Data films are chosen by their block. */
export function storyStages(): StageInfo[] {
  return ANIMATION_STAGES.filter((s) => !s.needsData);
}

/** One stage by id, or undefined when it is not in the catalog. */
export function stageInfo(id: string | undefined): StageInfo | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/**
 * Whether an id is a stage a story film may name; null when it is fine.
 * Shared by the director (plan time) and `stageProblem` (render time), so the
 * two can never disagree about the catalog.
 */
export function storyStageProblem(id: string | undefined): string | null {
  const ids = storyStages()
    .map((s) => `${s.id} (${s.label})`)
    .join(", ");
  if (!id) return `no stage was chosen; the stages it can draw are ${ids}`;
  const info = BY_ID.get(id);
  if (!info) return `"${id}" is not a stage; the stages it can draw are ${ids}`;
  if (info.needsData) return `the "${info.id}" stage needs a spec.data block of kind "${info.needsData}"`;
  return null;
}

/** The stage a spec will render, or null when none was chosen or it is invalid. */
export function stageFor(spec: Pick<ShotSpec, "data" | "animation">): StageInfo | null {
  // A data block is a composition, not a subject: it names its own stage.
  if (spec.data) return stageInfo(spec.data.kind) ?? null;
  const named = stageInfo(spec.animation?.stage);
  if (!named) return null;
  // A data stage cannot be borrowed for a story film.
  if (named.needsData) return null;
  return named;
}

/**
 * Why this spec cannot be staged, in words the plan can show; null when it can.
 * Called at plan time, before the render, and again by the renderer.
 */
export function stageProblem(spec: Pick<ShotSpec, "data" | "animation">): string | null {
  if (spec.data) {
    return stageInfo(spec.data.kind)
      ? null
      : `animation: the data kind "${spec.data.kind}" has no stage`;
  }
  const problem = storyStageProblem(spec.animation?.stage);
  return problem ? `animation: ${problem}` : null;
}
