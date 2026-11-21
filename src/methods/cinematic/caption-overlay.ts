/**
 * src/methods/cinematic/caption-overlay.ts — canvas-drawn captions for method D.
 *
 * The cinematic renderer grabs the canvas only (not the whole page), so
 * captions must be painted on the canvas itself, via the `window.overlay(g, t)`
 * hook that 99_main.js already calls. This module generates a self-contained
 * overlay script: it finds the active caption at time `t`, resets the canvas
 * transform to output-pixel space, and draws the text with the same resolved
 * caption layout the factory and method B use.
 *
 * All geometry comes from captionLayout() in src/shared/captions/layout.ts,
 * so the canvas overlay and the DOM overlay share one resolved look and one
 * placement. The canvas adds the parts CSS handles natively: a real outline
 * stroke (textOutline "outline" strength) and a soft drop shadow ("soft"
 * strength), per-word fonts for highlighted words, and the sub line.
 *
 * Pure: no DOM, no fs. Returns a string that build.ts injects into film.html.
 */

import { type CaptionLook } from "../../generator/caption-style";
import { captionLayout } from "../../shared/captions/layout";

export interface SceneCaption {
  text: string;
  sub?: string;
  from: number;
  to: number;
  keyword?: string[];
  style?: "bold" | "serif-italic";
}

/** Caption layout, pre-computed at build time for the output size. */
interface Plate {
  text: string;
  subText: string | undefined;
  sub: { size: number; gap: number; opacity: number; letterSpacing: number; weight: number } | null;
  from: number;
  to: number;
  keyword: string[];
  fontSize: number;
  lineHeight: number;
  centreY: number;
  marginX: number;
  family: string;
  weight: number;
  italic: boolean;
  uppercase: boolean;
  color: string;
  highlight: string;
  shadow: { strength: "outline" | "soft"; px: number } | null;
  background: { fill: string; radius: number; padX: number; padY: number } | null;
  animation: CaptionLook["animation"];
}

export function captionOverlayScript(
  captionsJson: string,
  lookJson: string,
  width: number,
  height: number,
  plateFont: CaptionLook["font"] = "serif",
): string {
  const look = JSON.parse(lookJson) as CaptionLook | null;
  const captions: SceneCaption[] = captionsJson ? JSON.parse(captionsJson) : [];

  // Build one plate per caption at build time: all geometry resolved here, so
  // the generated script only needs to measure runs and paint.
  const plates: Plate[] = look
    ? captions.map((c) => {
        const L = captionLayout(c, look, width, height, plateFont);
        return {
          text: L.text,
          subText: c.sub,
          sub: L.sub
            ? {
                size: L.sub.size,
                gap: L.sub.gap,
                opacity: L.sub.opacity,
                letterSpacing: L.sub.letterSpacing,
                weight: L.sub.weight,
              }
            : null,
          from: c.from,
          to: c.to,
          keyword: c.keyword ?? [],
          fontSize: L.fontSize,
          lineHeight: L.lineHeight,
          centreY: L.centreY,
          marginX: L.marginX,
          family: L.family,
          weight: L.weight,
          italic: L.italic,
          uppercase: L.uppercase,
          color: L.color,
          highlight: L.highlight,
          shadow: L.shadow,
          background: L.background,
          animation: L.animation,
        };
      })
    : [];

  const platesJson = JSON.stringify(plates);

  return `// ===== captions (canvas overlay, same look as factory/B) =====
const CAPTION_PLATES = ${platesJson};
const CAPTION_PLATE_FONT = ${JSON.stringify(plateFont)};
let captionActive = -1;

function captionWidth(g, text, font) {
  const prev = g.font;
  g.font = font;
  const w = g.measureText(text).width;
  g.font = prev;
  return w;
}

function easeOutBack(x) {
  const c1 = 1.70158; const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function markKeywords(text, keywords) {
  const keys = (keywords ?? []).map((k) => k.toLowerCase()).filter(Boolean);
  return text.split(/\\s+/).filter(Boolean).map((word) => ({
    word,
    hit: keys.some((k) => word.toLowerCase().replace(/[^a-z0-9]/g, "").includes(k.replace(/[^a-z0-9]/g, ""))),
  }));
}

function clearShadow(g) {
  g.shadowColor = "transparent";
  g.shadowBlur = 0;
  g.shadowOffsetX = 0;
  g.shadowOffsetY = 0;
}

function regularFont(L, s) {
  return (L.italic ? "italic " : "") + String(L.weight) + " " + s + "px " + L.family;
}
function highlightFont(L, s) {
  return (L.italic ? "italic " : "") + "900 " + s + "px " + L.family;
}

/** Measure every word at size s, carrying the font it must be painted with. */
function measureWords(g, L, s) {
  const rf = regularFont(L, s);
  const hf = highlightFont(L, s);
  const words = markKeywords(L.text, L.keyword).map(({ word, hit }) => {
    const font = hit ? hf : rf;
    return { word, hit, font, w: captionWidth(g, word, font) };
  });
  return { words, spaceW: captionWidth(g, " ", rf) };
}

/** Greedy line breaking into at most maxLines lines. */
function breakLines(words, spaceW, maxW, maxLines) {
  const lines = [];
  let cur = [];
  let w = 0;
  for (const m of words) {
    const add = cur.length ? spaceW + m.w : m.w;
    if (cur.length && w + add > maxW && lines.length < maxLines - 1) {
      lines.push({ words: cur, w });
      cur = [m];
      w = m.w;
    } else {
      cur.push(m);
      w += add;
    }
  }
  if (cur.length) lines.push({ words: cur, w });
  return lines;
}

function roundedBox(g, x0, y0, x1, y1, r) {
  g.beginPath();
  g.moveTo(x0 + r, y0);
  g.lineTo(x1 - r, y0);
  g.quadraticCurveTo(x1, y0, x1, y0 + r);
  g.lineTo(x1, y1 - r);
  g.quadraticCurveTo(x1, y1, x1 - r, y1);
  g.lineTo(x0 + r, y1);
  g.quadraticCurveTo(x0, y1, x0, y1 - r);
  g.lineTo(x0, y0 + r);
  g.quadraticCurveTo(x0, y0, x0 + r, y0);
  g.fill();
}

function drawCaption(g, plate, local, w, h) {
  const L = plate;
  if (!L) return;

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0); // output-pixel space
  g.globalAlpha = 1;
  g.textBaseline = "middle";
  g.textAlign = "left";

  const maxW = Math.max(160, w - L.marginX * 2);
  const maxLines = 2;

  // Break the words into lines first, then shrink only while a line still
  // overflows. Wrapping beats shrinking: a long sentence stays readable.
  let s = L.fontSize;
  let words, spaceW, lines;
  for (;;) {
    ({ words, spaceW } = measureWords(g, L, s));
    lines = breakLines(words, spaceW, maxW, maxLines);
    const widest = lines.reduce((m, l) => Math.max(m, l.w), 0);
    if (widest <= maxW || s <= 20) break;
    s *= 0.95;
  }

  const lineH = (L.lineHeight * s) / L.fontSize;
  const blockH = lineH * Math.max(1, lines.length);
  const widest = lines.reduce((m, l) => Math.max(m, l.w), 0);
  const cx = w / 2;
  const cy = L.centreY;

  // background
  if (L.background) {
    const sc = s / L.fontSize;
    const padX = L.background.padX * sc;
    const padY = L.background.padY * sc;
    g.fillStyle = L.background.fill;
    const r = Math.min(L.background.radius * sc, padY);
    roundedBox(
      g,
      cx - widest / 2 - padX,
      cy - blockH / 2 - padY,
      cx + widest / 2 + padX,
      cy + blockH / 2 + padY,
      r,
    );
  }

  // enter animation
  const enter = Math.min(1, local / 0.25);
  let opacity = enter;
  if (L.animation === "none") opacity = 1;

  g.translate(cx, cy);
  if (L.animation === "pop") {
    const sc = 0.7 + 0.3 * easeOutBack(enter);
    g.scale(sc, sc);
  } else if (L.animation === "slide-up") {
    g.translate(0, (1 - enter) * 40 * (s / 38));
  }
  g.globalAlpha = opacity;

  const firstY = -blockH / 2 + lineH / 2;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const y = firstY + li * lineH;
    let x = -line.w / 2;
    for (const m of line.words) {
      // Paint with the font the word was measured with. Without this the run
      // inherits whatever font the stage left on the context (the depth gauge's
      // 15 px label font), which is what made every caption a row of specks.
      g.font = m.font;
      g.fillStyle = m.hit ? L.highlight : L.color;

      if (L.shadow) {
        if (L.shadow.strength === "outline") {
          g.strokeStyle = "rgba(0,0,0,0.85)";
          g.lineWidth = 4.8 * (s / 38);
          g.lineJoin = "round";
          g.strokeText(m.word, x, y);
          g.shadowColor = "rgba(0,0,0,0.5)";
          g.shadowBlur = 10 * (s / 38);
          g.shadowOffsetY = 3 * (s / 38);
        } else {
          g.shadowColor = "rgba(0,0,0,0.55)";
          g.shadowBlur = 6 * (s / 38);
          g.shadowOffsetY = 2 * (s / 38);
        }
        g.fillText(m.word, x, y);
        clearShadow(g);
      } else {
        g.fillText(m.word, x, y);
      }

      x += m.w + spaceW;
    }
  }

  if (L.sub) {
    const subSize = (L.sub.size * s) / L.fontSize;
    g.fillStyle = L.color;
    g.globalAlpha = opacity * L.sub.opacity;
    g.font = "600 " + subSize + "px " + L.family;
    g.fillText(L.subText, -widest / 2, blockH / 2 + L.sub.gap + subSize / 2);
  }

  g.restore();
}

window.overlay = function (g, t) {
  let index = -1;
  for (let i = 0; i < CAPTION_PLATES.length; i++) {
    if (t >= CAPTION_PLATES[i].from && t <= CAPTION_PLATES[i].to) { index = i; break; }
  }
  if (index === captionActive && captionActive >= 0) {
    const p = CAPTION_PLATES[captionActive];
    drawCaption(g, p, Math.max(0, t - p.from), g.canvas.width, g.canvas.height);
    return;
  }
  captionActive = index;
  if (captionActive < 0) return;
  const p = CAPTION_PLATES[captionActive];
  drawCaption(g, p, Math.max(0, t - p.from), g.canvas.width, g.canvas.height);
};
`;
}
