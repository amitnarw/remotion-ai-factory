/**
 * src/methods/cinematic/spec.ts — the cinematic method's own scene description.
 *
 * Pure: zod only, no renderer and no fs, so the demo, the shot-list builder and
 * the tests can all validate the same object. This is deliberately NOT part of
 * src/generator/spec.schema.ts: a video spec is shared content (words, timing,
 * audio), while this block is method D's picture direction — which stage, where
 * each shot looks, what the wind does, how shots hand over.
 *
 * Two stages: "coast" (the v1 demo) and "deep" (data films such as the ocean
 * depth film). A block fills the film's whole duration with contiguous shots;
 * every shot carries a focus point in the 1920×1080 art space (frame.ts
 * cover-crops around it).
 */
import { z } from "zod";
import { ART_H, ART_W } from "./frame";

export const CINEMATIC_STAGES = ["coast", "deep", "bars"] as const;
export type CinematicStage = (typeof CINEMATIC_STAGES)[number];

/** A point in art space, typed so a typo is a validation error, not a crop bug. */
export const CinematicFocusSchema = z.object({
  x: z.number().min(0).max(ART_W).describe("art-space x, 0..1920"),
  y: z.number().min(0).max(ART_H).describe("art-space y, 0..1080"),
});
export type CinematicFocus = z.infer<typeof CinematicFocusSchema>;

/** What the subject is doing in a shot. The stage maps these to keyframes. */
export const CINEMATIC_ACTIONS = ["rest", "lean", "lift", "tumble"] as const;
export const CinematicActionSchema = z.enum(CINEMATIC_ACTIONS);
export type CinematicAction = z.infer<typeof CinematicActionSchema>;

/** How a shot arrives from the previous one. */
export const CINEMATIC_TRANSITIONS = ["cut", "dissolve", "dip"] as const;
export const CinematicTransitionSchema = z.enum(CINEMATIC_TRANSITIONS);
export type CinematicTransition = z.infer<typeof CinematicTransitionSchema>;

export const CinematicShotSchema = z
  .object({
    /** Stable id; the stage matches its shot() calls to this by name. */
    name: z.string().min(1),
    /** Seconds, global film time. */
    from: z.number().min(0),
    /** Seconds, global film time; must be after `from`. */
    to: z.number().min(0),
    /** Framing: wide, medium, close (a hint for the stage). */
    framing: z.enum(["wide", "medium", "close"]).optional(),
    /** The art-space point the cover-crop should keep in view. */
    focus: CinematicFocusSchema,
    /** What the subject does; the stage chooses key poses from it. */
    action: CinematicActionSchema,
    /** Optional subject hint (e.g. "diver", "tower", "ship", "mountain", "trench").
     *  The stage uses it to pick the painted silhouette; unknown motifs are ignored. */
    motif: z.string().min(1).optional(),
    /** How this shot arrives. Default cut. */
    transition: CinematicTransitionSchema.default("cut"), // eslint-disable-line @remotion/non-pure-animation
    /** Optional window for the transition, in seconds (default per type). */
    transitionSeconds: z.number().min(0).max(2).optional(),
  })
  .refine((s) => s.to > s.from, {
    message: "shot.to must be greater than shot.from",
    path: ["to"],
  });
export type CinematicShot = z.infer<typeof CinematicShotSchema>;

/** Named times the stage and its sound cues share (seconds). */
export const CinematicCuesSchema = z.record(z.string(), z.number().min(0));

export const CinematicBlockSchema = z
  .object({
    kind: z.literal("cinematic").default("cinematic"),
    /** Which stage draws it. v1: one reviewed stage. */
    scene: z.enum(CINEMATIC_STAGES).default("coast"),
    title: z.string().optional(),
    /** Filled by the builder if absent; kept optional so a hand-written block
     *  can describe only its shots. The stage fills the remaining duration. */
    duration: z.number().positive().optional(),
    shots: z.array(CinematicShotSchema).min(1),
    cues: CinematicCuesSchema.optional(),
    /** Film-finish fade, seconds. The stage has defaults. */
    fadeIn: z.number().min(0).max(3).optional(),
    fadeOut: z.number().min(0).max(3).optional(),
  })
  .superRefine((b, ctx) => {
    let prev: CinematicShot | undefined;
    for (const [i, s] of b.shots.entries()) {
      if (prev && s.from < prev.to - 1e-6) {
        ctx.addIssue({
          code: "custom",
          path: ["shots", i, "from"],
          message: `shot "${s.name}" starts at ${s.from}s, before "${prev.name}" ends at ${prev.to}s`,
        });
      }
      prev = s;
    }
    if (b.duration !== undefined) {
      const last = b.shots[b.shots.length - 1];
      if (Math.abs(last.to - b.duration) > 1e-3) {
        ctx.addIssue({
          code: "custom",
          path: ["shots", b.shots.length - 1, "to"],
          message: `shots end at ${last.to}s but duration is ${b.duration}s`,
        });
      }
    }
  });
export type CinematicBlock = z.infer<typeof CinematicBlockSchema>;

/** Parse and return a block, or throw with Zod's readable path. */
export function parseCinematicBlock(input: unknown): CinematicBlock {
  return CinematicBlockSchema.parse(input);
}

/** The shot covering `t`, or the last shot when t is past the end. */
export function cinematicShotAt(block: CinematicBlock, t: number): CinematicShot {
  const found = block.shots.find((s) => t >= s.from && t < s.to);
  return found ?? block.shots[block.shots.length - 1];
}

/**
 * True when the shots cover [0, duration] with no hole. Gaps are allowed by
 * the schema (a block may describe a section), but a whole film must pass this.
 */
export function coversDuration(block: CinematicBlock, duration: number, eps = 1e-6): boolean {
  if (block.shots.length === 0) return false;
  if (Math.abs(block.shots[0].from) > eps) return false;
  for (let i = 1; i < block.shots.length; i++) {
    if (Math.abs(block.shots[i].from - block.shots[i - 1].to) > eps) return false;
  }
  return Math.abs(block.shots[block.shots.length - 1].to - duration) <= eps;
}
