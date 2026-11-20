/**
 * src/methods/cinematic/frame.ts — how 1920×1080 art fills any output frame.
 *
 * The kit draws in a fixed 1920×1080 art space (vendor/00_core.js). Every
 * output shape is served by cover-cropping that art, never letterboxing:
 *
 *   scale = max(W / 1920, H / 1080)        pixels per art unit
 *   vw    = W / scale                     art units visible across
 *   vh    = H / scale                     art units visible down
 *   x0    = clamp(focusX − vw/2, 0, 1920 − vw)
 *   y0    = clamp(focusY − vh/2, 0, 1080 − vh)
 *
 * The canvas transform is then translate(−x0·scale, −y0·scale) · scale(scale),
 * i.e. setTransform(scale, 0, 0, scale, −x0·scale, −y0·scale). Because
 * scale = max(...), vw ≤ 1920 and vh ≤ 1080, so there is always art under every
 * output pixel. A 16:9 output shows the whole art; 9:16 shows a 607.5×1080
 * window, 1:1 shows 1080×1080, 4:5 shows 864×1080 and 4K is the same window as
 * 1080p at twice the pixel density.
 *
 * Pure: no DOM, no fs. Both build.ts (to inject window.FRAME) and the tests use
 * it, and vendor/00_core.js implements the same formula for per-shot focus.
 */

export const ART_W = 1920;
export const ART_H = 1080;

/** A point in 1920×1080 art coordinates that the crop should centre on. */
export interface Focus {
  x: number;
  y: number;
}

/** The visible art window and the scale that maps it to output pixels. */
export interface Frame {
  /** Output pixels per art unit. */
  scale: number;
  /** Visible art width in art units (≤ ART_W). */
  vw: number;
  /** Visible art height in art units (≤ ART_H). */
  vh: number;
  /** Left edge of the visible window in art space [0, ART_W − vw]. */
  x0: number;
  /** Top edge of the visible window in art space [0, ART_H − vh]. */
  y0: number;
  /** The art space size, repeated so a caller need not import the constants. */
  artW: number;
  artH: number;
}

/** The composition's safe box: the subject lives here so every crop keeps it. */
export const SAFE_BOX = { x0: 660, x1: 1260, y0: 120, y1: 960 } as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function assertSize(name: string, v: number): void {
  if (!Number.isFinite(v) || v <= 0) {
    throw new Error(`frameFor: ${name} must be a positive number, got ${String(v)}`);
  }
}

/**
 * The cover-crop window for an output of `outW`×`outH` pixels.
 *
 * `focus` is where the window is centred in art space; it defaults to the
 * centre of the art (which is also the centre of SAFE_BOX). The result clamps
 * at the art's edges, so a focus near a corner slides the window to the edge
 * instead of showing empty space.
 */
export function frameFor(outW: number, outH: number, focus: Partial<Focus> = {}): Frame {
  assertSize("outW", outW);
  assertSize("outH", outH);
  const scale = Math.max(outW / ART_W, outH / ART_H);
  const vw = outW / scale;
  const vh = outH / scale;
  const fx = Number.isFinite(focus.x) ? (focus.x as number) : ART_W / 2;
  const fy = Number.isFinite(focus.y) ? (focus.y as number) : ART_H / 2;
  const x0 = vw >= ART_W ? 0 : clamp(fx - vw / 2, 0, ART_W - vw);
  const y0 = vh >= ART_H ? 0 : clamp(fy - vh / 2, 0, ART_H - vh);
  return { scale, vw, vh, x0, y0, artW: ART_W, artH: ART_H };
}

/**
 * The default focus for an output shape: the centre of the safe box, which is
 * the centre of the art. Kept separate so a future stage can bias upward for
 * portraits without changing frameFor's contract.
 */
export function focusForAspect(outW: number, outH: number): Focus {
  assertSize("outW", outW);
  assertSize("outH", outH);
  const frame = frameFor(outW, outH);
  return { x: frame.x0 + frame.vw / 2, y: frame.y0 + frame.vh / 2 };
}

/** Where an art-space point lands in output pixels. Handy for tests and probes. */
export function artToScreen(frame: Frame, x: number, y: number): { x: number; y: number } {
  return { x: (x - frame.x0) * frame.scale, y: (y - frame.y0) * frame.scale };
}

/** True when the whole safe box is visible in this frame. */
export function safeBoxVisible(frame: Frame): boolean {
  return (
    frame.x0 <= SAFE_BOX.x0 &&
    frame.x0 + frame.vw >= SAFE_BOX.x1 &&
    frame.y0 <= SAFE_BOX.y0 &&
    frame.y0 + frame.vh >= SAFE_BOX.y1
  );
}
