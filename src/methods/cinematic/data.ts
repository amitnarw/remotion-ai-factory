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
 * Direction is chosen in this order, and every candidate is validated before
 * it is used: an explicit block, then a `data.kind === "depth"` data film,
 * then a planned story's beats, then the reviewed coast demo. A candidate that
 * fails the schema or does not cover the film is reported in `warnings` and
 * the next one is tried — a bad block may never crash or blank a render.
 *
 * Duration comes from videoFrames() — the same helper method B uses, so a
 * branded spec's bumpers are included exactly as they are for any method.
 * Pure: no browser and no fs, so tests and CLIs can call it.
 */
import { videoFrames } from "../../compositions/brand/length";
import { resolveCaptionStyle } from "../../generator/caption-style";
import type { ShotSpec } from "../../generator/spec.schema";
import { frameFor, type Frame } from "./frame";
import { beatBlock } from "./scene/beat-shots";
import { coastBlock } from "./scene/coast-shots";
import { deepBlock } from "./scene/deep-shots";
import { barsBlock } from "./scene/bars-shots";
import { CinematicBlockSchema, coversDuration, type CinematicBlock } from "./spec";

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
  /** Direction candidates that were rejected before the fallback; empty when clean. */
  warnings: string[];
  /** Cited bar values for the `bars` stage. The stage draws only from these. */
  bars?: Array<{ label: string; value: number }>;
}

/**
 * Parse and check one candidate. Returns null (and records why) instead of
 * throwing, so the caller can fall through to the next source of direction.
 */
function validated(
  make: () => CinematicBlock,
  duration: number,
  label: string,
  warnings: string[],
): CinematicBlock | null {
  try {
    const block = CinematicBlockSchema.parse(make());
    if (!coversDuration(block, duration, 1e-3)) {
      const first = block.shots[0]?.from;
      const last = block.shots[block.shots.length - 1]?.to;
      throw new Error(`shots cover ${String(first)}..${String(last)}s, not 0..${duration}s`);
    }
    return block;
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    warnings.push(`${label}: ${why} — using the reviewed coast demo instead`);
    return null;
  }
}

/**
 * The film's direction. `block` lets the demo and tests pass a hand-written
 * shot list; the product path derives a deep block for a data film, a
 * beat-timed coast block for a planned story, or the coast demo otherwise.
 */
export function cinematicDataFor(spec: ShotSpec, block?: CinematicBlock): CinematicData {
  const fps = spec.fps ?? 30;
  const frames = videoFrames(spec, fps);
  const duration = frames / fps;
  const width = Math.round(spec.width ?? 1080);
  const height = Math.round(spec.height ?? 1920);

  const warnings: string[] = [];
  let direction: CinematicBlock | null = null;

  if (block) {
    direction = validated(() => block, duration, "explicit cinematic block", warnings);
  }
  if (!direction && spec.data?.kind === "depth") {
    direction = validated(
      () => deepBlock(spec.data!.items, duration, spec.title),
      duration,
      "deep block",
      warnings,
    );
  }
  if (!direction && spec.data?.kind === "bars") {
    direction = validated(
      () => barsBlock(spec.data!.items, duration, spec.title),
      duration,
      "bars block",
      warnings,
    );
  }
  const storyBeats = spec.story?.beats ?? [];
  if (!direction && storyBeats.length > 0) {
    direction = validated(
      () => beatBlock(storyBeats, duration, spec.title),
      duration,
      "beat-directed block",
      warnings,
    );
  }
  if (!direction) direction = coastBlock(duration, spec.title);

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
    warnings,
    ...(spec.data?.kind === "bars"
      ? { bars: spec.data.items.map((it) => ({ label: it.label, value: it.value })) }
      : {}),
  };
}
