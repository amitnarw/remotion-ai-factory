/**
 * src/methods/lemo/preview.ts — the scene data behind one style's thumbnail.
 *
 * The browse sheet needs a picture per style without inventing content per
 * pack. This builds a short, one-segment scene for a style using the same
 * medium renderer and the same beat-content builder the router uses, so a
 * preview is honest: it is what that style does to that medium.
 *
 * Pure in its inputs (no fs, no browser); the callers render it.
 */
import type { LemoSceneData } from "./renderer";
import { STYLE_ID_RE, type LemoStyleInfo } from "./catalog";
import { findPack } from "./packs";
import { demoContentFor } from "./router";

/** The thumbnail and loop sizes agreed for the sheet (half of 1080×1920). */
export const PREVIEW_WIDTH = 540;
export const PREVIEW_HEIGHT = 960;

/** Render options shared by the script and the server's lazy cache. */
export const STYLE_PREVIEW = {
  /** Native render size: full resolution, then downscaled (fonts stay correct). */
  renderWidth: 1080,
  renderHeight: 1920,
  width: PREVIEW_WIDTH,
  height: PREVIEW_HEIGHT,
  fps: 30,
  seconds: 4,
  /** A thumbnail shows the finished drawing, not the entrance. */
  stillAt: 2.6,
  loopSeconds: 2,
} as const;

/**
 * Where the style sheet's files live. The build script writes them and the
 * server reads them; both import these paths so they cannot drift apart.
 * build/ is gitignored.
 */
export const STYLE_PREVIEW_ROOT = "build/lemo-styles";
export const STYLE_STILL_DIR = `${STYLE_PREVIEW_ROOT}/stills`;
export const STYLE_LOOP_DIR = `${STYLE_PREVIEW_ROOT}/loops`;
export const STYLE_WORK_DIR = `${STYLE_PREVIEW_ROOT}/work`;
export const STYLE_MANIFEST_PATH = `${STYLE_PREVIEW_ROOT}/manifest.json`;

/** One rendered thumbnail. Paths are repo-relative, not URLs. */
export interface StyleStillEntry {
  slug: string;
  medium: string;
  name: string;
  still: string;
  /** ISO timestamp of the still file. */
  mtime: string;
  /** Bytes. */
  size: number;
}

/** One optional 2 s clip. */
export interface StyleLoopEntry {
  slug: string;
  loop: string;
  mtime: string;
  size: number;
}

/** The incremental manifest `scripts/lemo-styles.ts` maintains. */
export interface StyleManifest {
  version: 1;
  width: number;
  height: number;
  generatedAt: string;
  /** One entry per available still. */
  styles: StyleStillEntry[];
  /** Clips that exist; absent slugs simply have no clip yet. */
  loops: Record<string, StyleLoopEntry>;
}

/**
 * Repo-relative path of one style asset. The slug is re-validated here so a
 * path can never be built from a caller that skipped `resolveStyleParam`.
 * Throws: the message names the id only.
 */
export function styleAssetPath(kind: "still" | "loop", slug: string): string {
  if (!STYLE_ID_RE.test(slug)) throw new Error(`invalid style id "${slug.slice(0, 80)}"`);
  return kind === "still" ? `${STYLE_STILL_DIR}/${slug}.png` : `${STYLE_LOOP_DIR}/${slug}.mp4`;
}

/** One sample line, the same for every style, so the sheet compares treatments. */
const SAMPLE_SAY = "Forty metres down, the light begins to fade.";
const SAMPLE_SEE = "A labelled cutaway of the water column.";

export interface StylePreviewOptions {
  /** Segment length in seconds. Default 4 s; pass 2 s for a loop. */
  seconds?: number;
  width?: number;
  height?: number;
  fps?: number;
}

/** A one-segment scene that shows exactly this style on its own medium. */
export function stylePreviewData(
  style: LemoStyleInfo,
  opts: StylePreviewOptions = {},
): LemoSceneData {
  const pack = findPack(style.slug);
  if (!pack || !pack.supported) {
    throw new Error(`lemo: style "${style.slug}" is not usable`);
  }
  const width = opts.width ?? STYLE_PREVIEW.renderWidth;
  const height = opts.height ?? STYLE_PREVIEW.renderHeight;
  const fps = opts.fps ?? STYLE_PREVIEW.fps;
  const seconds = Math.max(1, opts.seconds ?? STYLE_PREVIEW.seconds);
  return {
    title: "Lemo style preview",
    fps,
    duration: seconds,
    width,
    height,
    segments: [
      {
        from: 0,
        to: seconds,
        medium: style.medium,
        style: style.slug,
        content: demoContentFor(
          style.medium,
          width,
          height,
          0,
          seconds,
          { say: SAMPLE_SAY, see: SAMPLE_SEE },
          "Lemo style preview",
        ),
      },
    ],
  };
}
