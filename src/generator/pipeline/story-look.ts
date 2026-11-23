/**
 * src/generator/pipeline/story-look.ts — how each method wants the story to
 * describe what the camera sees.
 *
 * The writer and the script reader both tell the model what is "filmable".
 * Before this module that sentence always described the factory's stylised
 * low-poly 3D world, so a Cinematic or Lemo plan asked for rooms, kits and
 * props its renderer does not draw. The sentence now follows the chosen
 * method; the default (factory) is the exact text of before, so every existing
 * prompt is byte-identical.
 *
 * The director's opening sentence follows the same map. Its inventory below
 * still uses the factory's shared staging vocabulary (kits, scenes, shots):
 * that structure is what assemble() writes into spec.scenes, and the non-factory
 * methods ignore the parts they do not draw.
 */
import type { MethodId } from "../spec.schema";

export interface StoryLook {
  /** The clause after "what the camera shows, ..." and before "At most 20 words." */
  sees: string;
  /** The director's first sentence. */
  director: string;
}

const LOOKS: Record<MethodId, StoryLook> = {
  factory: {
    sees: "filmable in a stylised low-poly 3D world: a city street, space with planets, the ocean, countryside, a forest, a river, a room",
    director: `You are the film director of short "what if" videos made in a stylised low-poly 3D world.`,
  },
  animation: {
    sees: "filmable as a hand-coded 3D film with a real camera: terrain, water, sky, weather, machines, structures",
    director: `You are the film director of short "what if" videos made as hand-coded 3D films with a real camera.`,
  },
  lemo: {
    sees: "drawn by a library of graphic styles (type, charts, diagrams, collage, flat shapes): clear, concrete images, not a 3D set",
    director: `You are the film director of short "what if" videos drawn by a library of graphic styles (type, charts, diagrams, collage, flat shapes).`,
  },
  cinematic: {
    sees: "filmable as a hand-drawn 2D film (ink line, cel shading, painted plates): coasts, open water, skies, horizons, a ship, weather",
    director: `You are the film director of short "what if" videos drawn as a hand-drawn 2D film (ink line, cel shading, painted plates).`,
  },
};

/** The look for a method; absent means factory, so old specs and tests are unchanged. */
export function storyLook(method: MethodId | undefined): StoryLook {
  return LOOKS[method ?? "factory"];
}

/** The writer's shared rule for "see". */
export function seeRule(method: MethodId | undefined): string {
  return `"see" is what the camera shows, ${storyLook(method).sees}. At most 20 words.`;
}

/** The script reader's "see" bullet, before its "repeat the direction" clause. */
export function readerSeeRule(method: MethodId | undefined): string {
  return `- "see" for every beat: what the camera shows, ${storyLook(method).sees}. At most 20 words.`;
}
