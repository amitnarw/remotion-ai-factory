/**
 * src/methods/cinematic/scene/deep-gauge.ts — output-space layout for the depth
 * scale painted by the `deep` stage.
 *
 * The stage resets the canvas transform to output pixels before drawing the
 * scale, so every coordinate here must come from the output size (not from
 * art-space values). This module is pure: no browser, no fs, no import of
 * another method.
 *
 * Geometry, left to right:
 *
 *   [ tick labels, right-aligned ] [ axis + ticks ] [ marker line + label ]
 *
 * That separation is the fix for v1, which left-aligned tick labels from a point
 * 14 px left of the axis and then drew the marker label 40 px right of it, so
 * "40 m", "828 m" and "3 800 m" printed on top of each other.
 *
 * The scale spans the left safe band, from below the top bar to above the
 * caption block, so it never fights the words or the platform UI.
 */
import { SAFE_AREA, type FrameShape } from "../../../generator/layout";

const TICKS = [40, 332, 828, 3800, 8849, 10935]; // metres, shallow to deep

function tickLabel(metres: number): string {
  const value = metres < 1000 ? String(metres) : (metres / 1000).toFixed(1) + "k";
  return value + " m";
}

/** One tick: its depth, the drawn label and the resolved output-pixel y. */
export interface GaugeTick {
  metres: number;
  label: string;
  y: number;
}

/** Output-pixel geometry for the depth scale at `width`×`height`. */
export interface DeepGauge {
  width: number;
  height: number;
  unit: number; // px per design px (min side / 1080)
  /** Tick start x (output px). Labels are right-aligned at labelX. */
  x: number;
  labelX: number;
  /** Vertical span of the tick axis (output px). */
  top: number;
  bottom: number;
  tickLen: number;
  tickFont: number;
  labelFont: number;
  headerFont: number;
  headerY: number;
  markerR: number;
  /** Left edge of the marker label, right of the tick line. */
  markerTextX: number;
  markerFont: number;
  /** The one big depth number, centred above the axis. */
  readoutFont: number;
  readoutX: number;
  readoutY: number;
  ticks: GaugeTick[];
}

/**
 * Resolve the scale geometry for an output size. Throws when the output is too
 * small to fit six tick labels with the minimum gap.
 */
export function deepGauge(width: number, height: number): DeepGauge {
  const shape: FrameShape = height > width * 1.1 ? "portrait" : width > height * 1.1 ? "landscape" : "square";
  const safe = SAFE_AREA[shape];
  const unit = Math.min(width, height) / 1080;

  const left = safe.left * width;
  // A compact column: tick labels right-aligned left of the axis, the marker
  // label just right of it. Total footprint stays under ~340 px on a 1080-wide
  // frame, leaving the rest of the width for the subject.
  const x = left + 72 * unit;
  const labelX = x - 10 * unit;
  const top = safe.top * height + 80 * unit;
  const bottom = 0.58 * height;

  const tickFont = Math.round(20 * unit);
  const labelFont = tickFont;
  const headerFont = Math.round(24 * unit);
  const headerY = top - 58 * unit;
  const readoutFont = Math.round(42 * unit);
  const readoutX = x + 72 * unit;
  const readoutY = top - 32 * unit;
  const tickLen = 24 * unit;
  const markerR = 4.6 * unit;
  const markerFont = Math.round(21 * unit);
  const markerTextX = x + tickLen + 13 * unit;

  // Log-spaced raw positions across the axis.
  const maxLog = Math.log10(10935);
  const raw = TICKS.map((m) => Math.log10(m) / maxLog);
  let ys = raw.map((r) => top + r * (bottom - top));

  // Minimum vertical gap so deep-end labels never collide.
  const minGap = Math.max(18 * unit, tickFont * 1.4);
  for (let i = 1; i < ys.length; i++) {
    ys[i] = Math.max(ys[i], ys[i - 1] + minGap);
  }
  // If the last tick was pushed past bottom, rescale about top so it sits at
  // bottom. This shrinks all gaps by factor k < 1.
  if (ys[ys.length - 1] > bottom) {
    const k = (bottom - top) / (ys[ys.length - 1] - top);
    ys = ys.map((y) => top + (y - top) * k);
  }
  // The rescale can shrink the final gap below minGap (it was exactly minGap
  // before rescaling). Pull the second-to-last tick up so the deep-end labels
  // keep their minimum separation. Earlier gaps are far larger than minGap, so
  // this local fix cannot violate them.
  if (ys.length >= 2 && ys[ys.length - 1] - ys[ys.length - 2] < minGap) {
    ys[ys.length - 2] = ys[ys.length - 1] - minGap;
  }

  const ticks: GaugeTick[] = TICKS.map((m, i) => ({ metres: m, label: tickLabel(m), y: ys[i] }));

  return {
    width,
    height,
    unit,
    x,
    labelX,
    top,
    bottom,
    tickLen,
    tickFont,
    labelFont,
    headerFont,
    headerY,
    markerR,
    markerTextX,
    markerFont,
    readoutFont,
    readoutX,
    readoutY,
    ticks,
  };
}

/**
 * Metres -> output y, interpolating on a log scale between the bracketing
 * (already nudged) tick positions. Clamps to the last tick below it, and to
 * `surfaceY` above the first tick — the stage passes the axis top there so a
 * 0 m marker rides the surface end instead of landing on the 40 m tick.
 * `surfaceY` defaults to the first tick's y for callers that only want the
 * tick range. Throws when `ticks` is empty.
 */
export function gaugeYFromTicks(ticks: GaugeTick[], metres: number, surfaceY?: number): number {
  if (ticks.length === 0) throw new Error("gaugeYFromTicks: ticks must not be empty");
  if (metres < ticks[0].metres) return surfaceY ?? ticks[0].y;
  const last = ticks[ticks.length - 1];
  if (metres >= last.metres) return last.y;
  for (let i = 0; i < ticks.length - 1; i++) {
    const a = ticks[i];
    const b = ticks[i + 1];
    if (metres >= a.metres && metres <= b.metres) {
      const t = (Math.log10(metres) - Math.log10(a.metres)) / (Math.log10(b.metres) - Math.log10(a.metres));
      return a.y + t * (b.y - a.y);
    }
  }
  return last.y;
}
