/**
 * src/methods/cinematic/data.ts — the pure bridge from a ShotSpec to the
 * cinematic stage's inputs.
 *
 * A video spec owns the film's length and shape; this module turns those into
 * the page's contract:
 *
 *   window.VIDEO  { width, height, fps, duration, scale }
 *   window.BEATS  { title, duration, fps, cues, fadeIn, fadeOut }
 *   window.SHOTS  [{ name, from, to, focus, action, transition, ... }]
 *   window.FRAME  frameFor(width, height)  (the global cover-crop window)
 *
 * Duration comes from videoFrames() — the same helper method B uses, so a
 * branded spec's bumpers are included exactly as they are for any method.
 * Pure: no browser and no fs, so tests and CLIs can call it.
 */
import { videoFrames } from "../../compositions/brand/length";
import { resolveCaptionStyle } from "../../generator/caption-style";
import type { ShotSpec } from "../../generator/spec.schema";
import { frameFor, type Frame } from "./frame";
import { coastBlock } from "./scene/coast-shots";
import { deepBlock } from "./scene/deep-shots";
import type { CinematicBlock } from "./spec";

/** The beats object the page gets as window.BEATS (the kit's `B`). */
export interface CinematicBeats {
  title: string;
  /** Seconds. */
  duration: number;
  fps: number;
  cues: Record<string, number>;
  fadeIn?: number;
  fadeOut?: number;
}

/** Everything one rendered film needs. Width/height are un-scaled output pixels. */
export interface CinematicData {
  title: string;
  width: number;
  height: number;
  fps: number;
  /** Seconds. */
  duration: number;
  frames: number;
  block: CinematicBlock;
  beats: CinematicBeats;
  /** The default (centre) crop for the output shape. */
  frame: Frame;
  /** Shared captions (same spec.captions, same CaptionLook as factory/B/D). */
  captions: Array<{ text: string; sub?: string; from: number; to: number; keyword?: string[]; style?: "bold" | "serif-italic" }>;
  captionLook: import("../../generator/caption-style").CaptionLook;
  captionsEnabled: boolean;
}

/**
 * The film's direction. `block` lets the demo and tests pass a hand-written
 * shot list; the product path derives the v1 coast block from the duration,
 * or the `deep` block when the spec carries `data.kind === "depth"`.
 */
export function cinematicDataFor(spec: ShotSpec, block?: CinematicBlock): CinematicData {
  const fps = spec.fps ?? 30;
  const frames = videoFrames(spec, fps);
  const duration = frames / fps;
  const width = Math.round(spec.width ?? 1080);
  const height = Math.round(spec.height ?? 1920);
  const direction = block ?? (spec.data?.kind === "depth"
    ? deepBlock(spec.data.items, duration, spec.title)
    : coastBlock(duration, spec.title));
  const cues = direction.cues ?? {};
  return {
    title: spec.title,
    width,
    height,
    fps,
    duration,
    frames,
    block: direction,
    beats: {
      title: spec.title,
      duration,
      fps,
      cues,
      fadeIn: direction.fadeIn,
      fadeOut: direction.fadeOut,
    },
    frame: frameFor(width, height),
    captions: (spec.captions ?? []).map((c) => ({
      text: c.text,
      sub: c.sub,
      from: c.from,
      to: c.to,
      keyword: c.keyword,
      style: c.style,
    })),
    captionLook: resolveCaptionStyle(spec.settings?.captions),
    captionsEnabled: spec.settings?.captions?.enabled !== false,
  };
}
