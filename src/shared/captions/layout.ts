/**
 * src/shared/captions/layout.ts — pure caption layout shared by every canvas
 * caption backend.
 *
 * Both method B (DOM layer above the canvas) and method D (canvas-drawn via
 * the `window.overlay(g, t)` hook) draw the same spec.captions with the same
 * resolved CaptionLook. This module is the single source of the geometry and
 * the resolved style, so the two backends can never drift:
 *
 *   - font size, position and side margin come from captionScale /
 *     captionCentrePct / centredTextMargin in generator/layout.ts;
 *   - the serif-italic narration plate overrides font/italic/weight exactly
 *     as mountCaptions does;
 *   - shadow strength / px, background fill / radius / padding, sub-line
 *     metrics and animation are resolved here once.
 *
 * Pure: no DOM, no fs, no browser. Returns values in output pixels.
 *
 * The DOM overlay turns these into CSS; the canvas overlay turns them into
 * 2D context calls. Both must produce the same placed text.
 */
import { FONT_STACKS, hexToRgba, type CaptionLook } from "../../generator/caption-style";
import { captionCentrePct, captionScale, centredTextMargin } from "../../generator/layout";

export interface SceneCaption {
  text: string;
  sub?: string;
  from: number;
  to: number;
  keyword?: string[];
  style?: "bold" | "serif-italic";
}

/** Ease-out with a small overshoot: a caption "pops" into place. */
export function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function markKeywords(text: string, keywords: string[] | undefined): Array<{ word: string; hit: boolean }> {
  const keys = (keywords ?? []).map((k) => k.toLowerCase()).filter(Boolean);
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ({
      word,
      hit: keys.some((k) => word.toLowerCase().replace(/[^a-z0-9]/g, "").includes(k.replace(/[^a-z0-9]/g, ""))),
    }));
}

/** Resolved caption geometry and style for one caption at one output size. */
export interface CaptionLayout {
  width: number;        // output px
  height: number;       // output px
  scale: number;        // px per design px (captionScale)
  fontSize: number;     // px
  lineHeight: number;   // 1.2 * fontSize, px
  centreY: number;      // px, centre of the caption block
  marginX: number;      // px, side margin (each side)
  /** The CaptionLook with the serif-italic override already applied. */
  look: CaptionLook;
  family: string;       // FONT_STACKS[look.font]
  weight: number;       // 400 for archivo-black, else look.weight
  italic: boolean;
  uppercase: boolean;
  /** Uppercased when look.uppercase; the string that is actually measured/drawn. */
  text: string;
  color: string;
  highlight: string;
  /** null when look.shadow is false. px is the frame's text scale (== scale). */
  shadow: { strength: "outline" | "soft"; px: number } | null;
  /** null when background is "none". padX/padY are the CSS padding halves. */
  background: { fill: string; radius: number; padX: number; padY: number } | null;
  animation: CaptionLook["animation"];
  sub: {
    size: number;    // 20 * scale
    gap: number;     // 8 * scale
    opacity: number; // 0.85
    letterSpacing: number; // 0.3
    weight: number;  // 600
  } | null;
}

/**
 * Resolve the layout for caption `c` under `look` at output `width`×`height`.
 * `plateFont` is the serif face used for serif-italic captions (defaults to
 * "serif", which resolves to Georgia via FONT_STACKS).
 */
export function captionLayout(
  c: SceneCaption,
  look: CaptionLook,
  width: number,
  height: number,
  plateFont: CaptionLook["font"] = "serif",
): CaptionLayout {
  const scale = captionScale(width, height);

  // Serif-italic narration plate keeps its own look, exactly as mountCaptions.
  const l: CaptionLook =
    c.style === "serif-italic"
      ? { ...look, font: plateFont, italic: true, uppercase: false, weight: 400 }
      : look;

  const family = FONT_STACKS[l.font] ?? "Georgia, serif";
  const weight = l.font === "archivo-black" ? 400 : l.weight;
  const text = l.uppercase ? c.text.toUpperCase() : c.text;

  const centrePct = captionCentrePct(l.position, width, height) + l.offsetPct;
  const margin = centredTextMargin(width, height) * 100; // %, matches overlay CSS

  const shadow: { strength: "outline" | "soft"; px: number } | null = l.shadow
    ? { strength: l.weight >= 700 && l.background === "none" ? "outline" : "soft", px: scale }
    : null;

  const background =
    l.background === "none"
      ? null
      : {
          fill: hexToRgba(l.backgroundColor, l.backgroundOpacity),
          radius: l.background === "pill" ? 999 : 12 * scale,
          padX: 24 * scale,
          padY: 10 * scale,
        };

  return {
    width,
    height,
    scale,
    fontSize: l.size * scale,
    lineHeight: 1.2 * l.size * scale,
    centreY: (centrePct / 100) * height,
    marginX: (margin / 100) * width,
    look: l,
    family,
    weight,
    italic: l.italic,
    uppercase: l.uppercase,
    text,
    color: l.color,
    highlight: l.highlight,
    shadow,
    background,
    animation: l.animation,
    sub: c.sub
      ? {
          size: 20 * scale,
          gap: 8 * scale,
          opacity: 0.85,
          letterSpacing: 0.3,
          weight: 600,
        }
      : null,
  };
}

/** Split caption text into words, flagging keyword matches. */
export { markKeywords };
