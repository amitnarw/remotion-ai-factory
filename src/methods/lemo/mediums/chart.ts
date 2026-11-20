/**
 * src/methods/lemo/mediums/chart.ts — medium "chart".
 *
 * Draws a data chart: line, bar or dot series. Pure in t, deterministic
 * scatter from seeded RNG/hash. The draw function is inlined into scene.js
 * and may only reference its parameters and scene.js globals.
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface ChartContent {
  type: "line" | "bar" | "dot";
  points: Array<{ x: number; y: number; label?: string; value: number }>;
  title?: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function draw(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, content: unknown, style: LemoPack | null): void {
  const c = content as ChartContent | undefined;
  if (!c || c.points.length === 0) return;

  const pal = style ? stylePalette(style.slug) : housePalette();

  // Background.
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  // Grain.
  const rng = RNG(0x6a1b9a ^ (Math.floor(t * 10) % 1000));
  for (let i = 0; i < 300; i++) {
    const g = rng() * 14;
    ctx.fillStyle = `rgba(255,255,255,${g / 255 * 0.05})`;
    ctx.fillRect(rng() * w, rng() * h, 1, 1);
  }

  // Axis area (lower third).
  const top = h * 0.18;
  const bottom = h * 0.82;
  const left = w * 0.08;
  const right = w * 0.92;

  // Find value range.
  let vMin = c.points[0].value;
  let vMax = c.points[0].value;
  for (const p of c.points) {
    if (p.value < vMin) vMin = p.value;
    if (p.value > vMax) vMax = p.value;
  }
  const vRange = vMax - vMin || 1;

  // Animate drawing progress: 0..1 over the segment.
  const progress = clamp(t / 2.5, 0, 1); // 2.5s to draw the chart
  const n = Math.floor(c.points.length * progress);

  // Draw grid lines.
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = bottom - (i / 4) * (bottom - top);
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }

  // Draw the series.
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (c.type === "bar") {
    const barW = (right - left) / c.points.length * 0.6;
    for (let i = 0; i < n; i++) {
      const p = c.points[i];
      const bx = left + (i + 0.5) * ((right - left) / c.points.length) - barW / 2;
      const by = bottom - ((p.value - vMin) / vRange) * (bottom - top);
      ctx.fillStyle = pal.accent;
      ctx.fillRect(bx, by, barW, bottom - by);
    }
  } else if (c.type === "dot") {
    for (let i = 0; i < n; i++) {
      const p = c.points[i];
      const x = left + (i / Math.max(1, c.points.length - 1)) * (right - left);
      const y = bottom - ((p.value - vMin) / vRange) * (bottom - top);
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // line
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const p = c.points[i];
      const x = left + (i / Math.max(1, c.points.length - 1)) * (right - left);
      const y = bottom - ((p.value - vMin) / vRange) * (bottom - top);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Title.
  if (c.title) {
    ctx.fillStyle = pal.text;
    ctx.font = `bold 24px Georgia, serif`;
    ctx.textAlign = "left";
    ctx.fillText(c.title, left, top - 10);
  }
}

registerMedium({
  id: "chart",
  draw,
});
