/**
 * src/methods/lemo/mediums/chart.ts — medium "chart".
 *
 * Draws a data chart. The pack number picks the structure (series form,
 * inset, second series, grid density, annotation), so the six chart styles
 * are different drawings rather than one drawing in six hues. A slow camera
 * push and a wide scan column keep every span of the hold moving. Pure in t
 * and duration: identical inputs always produce identical frames. The draw
 * function is inlined into scene.js and may only reference its parameters and
 * scene.js globals.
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

function draw(
  ctx: CanvasRenderingContext2D,
  t: number,
  w: number,
  h: number,
  content: unknown,
  style: LemoPack | null,
  duration: number,
): void {
  const c = content as ChartContent | undefined;
  if (!c || c.points.length === 0) return;

  const pal = style ? stylePalette(style.slug) : housePalette();
  const S = w / 1080;

  // Structure: the pack number, not the palette, decides the drawing.
  const num = style ? style.num : 94;
  const form = style ? num % 4 : c.type === "bar" ? 1 : c.type === "dot" ? 2 : 0;
  const dual = style ? Math.floor(num / 4) % 3 : 0;
  const layout = style ? Math.floor(num / 2) % 3 : 0;
  const horiz = style ? num % 6 === 3 : false;
  const labelMode = style ? Math.floor(num / 3) % 3 : 0;
  const gridMode = style ? num % 3 : 1;
  const annot = style ? Math.floor(num / 5) % 3 : 0;

  // Duration sets the rhythm: an entrance, a long hold and a short exit.
  const IN = clamp(0.42 + duration * 0.03, 0.4, 0.7);
  const OUT = clamp(0.26 + duration * 0.02, 0.25, 0.45);
  const enter = easeInOutCubic(clamp(t / IN, 0, 1));
  const exit = easeInOutCubic(clamp((duration - t) / OUT, 0, 1));
  const alpha = enter * (0.5 + 0.5 * exit);
  const lift = (1 - enter) * h * 0.022 - (1 - exit) * h * 0.018;

  // Background and grain are full-bleed; only the plot group moves.
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  const rng = RNG(0x6a1b9a ^ (Math.floor(t * 10) % 1000));
  for (let i = 0; i < 300; i++) {
    const g = rng() * 14;
    ctx.fillStyle = `rgba(255,255,255,${g / 255 * 0.05})`;
    ctx.fillRect(rng() * w, rng() * h, 1, 1);
  }

  // Three inset frames: tall page chart, square figure, low wide band.
  const top = h * (layout === 1 ? 0.22 : layout === 2 ? 0.4 : 0.18) + lift;
  const bottom = h * (layout === 1 ? 0.68 : layout === 2 ? 0.88 : 0.82) + lift;
  const left = w * (layout === 1 ? 0.16 : layout === 2 ? 0.07 : 0.09);
  const right = w * (layout === 1 ? 0.84 : layout === 2 ? 0.93 : 0.91);
  const plotW = right - left;
  const plotH = bottom - top;

  let vMin = c.points[0].value;
  let vMax = c.points[0].value;
  for (const p of c.points) {
    if (p.value < vMin) vMin = p.value;
    if (p.value > vMax) vMax = p.value;
  }
  const vRange = vMax - vMin || 1;
  const n = c.points.length;

  // Camera: a slow push through the whole hold. Every span moves a wide band
  // of the plot, which survives downscaling to the gate's 270x480 frame.
  const cam = 1.008 + 0.032 * clamp(t / Math.max(0.5, duration), 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(w / 2, h / 2);
  ctx.scale(cam, cam);
  ctx.translate(-w / 2, -h / 2);

  // Axes draw on from the origin.
  const axisP = easeInOutCubic(clamp((t - 0.04) / (IN * 0.85), 0, 1));
  ctx.strokeStyle = "rgba(255,255,255,0.42)";
  ctx.lineWidth = 1.6 * S;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(left, bottom - (bottom - top) * axisP);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(left + plotW * axisP, bottom);
  ctx.stroke();

  // Grid: none, horizontal rules, or a full metric grid.
  const gridP = easeInOutCubic(clamp((t - 0.02) / (IN * 0.9), 0, 1));
  if (gridMode > 0) {
    const rows = gridMode === 1 ? 4 : 7;
    ctx.strokeStyle = "rgba(255,255,255,0.085)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= rows; i++) {
      const y = bottom - (i / rows) * plotH;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(left + plotW * gridP, y);
      ctx.stroke();
    }
    if (gridMode === 2) {
      for (let i = 1; i < n; i++) {
        const x = left + (i / Math.max(1, n - 1)) * plotW;
        ctx.beginPath();
        ctx.moveTo(x, bottom);
        ctx.lineTo(x, bottom - plotH * gridP);
        ctx.stroke();
      }
    }
  }

  // Title placement follows the inset frame.
  if (c.title) {
    const titleP = easeInOutCubic(clamp((t - 0.02) / 0.45, 0, 1));
    ctx.globalAlpha = alpha * titleP;
    ctx.fillStyle = pal.text;
    ctx.font = `bold ${(layout === 1 ? 30 : 24) * S}px Georgia, serif`;
    ctx.textAlign = layout === 1 ? "center" : "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(
      c.title,
      layout === 1 ? w * 0.5 : left - (1 - titleP) * 18 * S,
      top - (layout === 1 ? 34 : 20) * S,
    );
    ctx.globalAlpha = alpha;
  }

  // The data reveals over the first part of the hold. Bars stagger; lines
  // trace; the second series trails the first.
  const span = clamp(duration * 0.42, 1.0, 2.4);
  const dataP = easeInOutCubic(clamp((t - IN * 0.6) / span, 0, 1));
  const traced = dataP * (n - 1);
  const base = horiz ? left : bottom;

  // Point coordinates, precomputed in place: the draw may contain no local
  // functions, so no coordinate callbacks live here. pxs/pys are screen
  // coordinates for both orientations.
  const pxs: number[] = [];
  const pys: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = (c.points[i]!.value - vMin) / vRange;
    pxs.push(horiz ? left + f * plotW : left + (i / Math.max(1, n - 1)) * plotW);
    pys.push(horiz ? bottom - (i / Math.max(1, n - 1)) * plotH : bottom - f * plotH);
  }

  if (form === 1) {
    // Bars: vertical or horizontal, with a second series as a paired bar.
    if (horiz) {
      const slot = plotH / n;
      const barH = slot * (dual > 0 ? 0.28 : 0.56);
      for (let i = 0; i < n; i++) {
        const bp = easeInOutCubic(clamp((t - 0.18 - i * 0.09) / 0.5, 0, 1));
        if (bp <= 0) continue;
        const p = c.points[i]!;
        const cy = bottom - (i + 0.5) * slot;
        const len = ((p.value - vMin) / vRange) * plotW * bp;
        ctx.fillStyle = pal.accent;
        ctx.fillRect(left, cy - barH / 2, len, barH);
        if (dual > 0) {
          const v2 = vMin + vRange * (0.18 + 0.68 * (1 - (p.value - vMin) / vRange));
          ctx.fillStyle = pal.text;
          ctx.fillRect(left, cy + barH * 0.7, ((v2 - vMin) / vRange) * plotW * bp, barH * 0.7);
        }
      }
    } else {
      const slot = plotW / n;
      const barW = slot * (dual > 0 ? 0.28 : 0.58);
      for (let i = 0; i < n; i++) {
        const bp = easeInOutCubic(clamp((t - 0.18 - i * 0.09) / 0.5, 0, 1));
        if (bp <= 0) continue;
        const p = c.points[i]!;
        const cx = left + (i + 0.5) * slot;
        const bh = ((p.value - vMin) / vRange) * plotH * bp;
        ctx.fillStyle = pal.accent;
        ctx.fillRect(cx - (dual > 0 ? barW : barW / 2), bottom - bh, barW, bh);
        if (dual > 0) {
          const v2 = vMin + vRange * (0.18 + 0.68 * (1 - (p.value - vMin) / vRange));
          ctx.fillStyle = pal.text;
          ctx.fillRect(
            cx + (dual > 0 ? 0 : -barW / 2),
            bottom - ((v2 - vMin) / vRange) * plotH * bp,
            barW * 0.62,
            ((v2 - vMin) / vRange) * plotH * bp,
          );
        }
        const lp = easeInOutCubic(clamp((bp - 0.68) / 0.32, 0, 1));
        if (lp > 0 && labelMode < 2) {
          ctx.globalAlpha = alpha * lp;
          ctx.fillStyle = pal.text;
          ctx.font = `${12 * S}px monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(p.label ?? String(p.value), cx, bottom - bh - 7 * S);
          ctx.globalAlpha = alpha;
        }
      }
    }
  } else if (form === 2) {
    // Scatter/lollipop: stems to the baseline, then dots.
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1.4 * S;
    for (let i = 0; i < n; i++) {
      const dp = easeInOutCubic(clamp((t - 0.12 - i * 0.1) / 0.42, 0, 1));
      if (dp <= 0) continue;
      const x = pxs[i]!;
      const y = pys[i]!;
      ctx.beginPath();
      if (horiz) {
        ctx.moveTo(left, y);
        ctx.lineTo(lerp(left, x, dp), y);
      } else {
        ctx.moveTo(x, bottom);
        ctx.lineTo(x, lerp(bottom, y, dp));
      }
      ctx.stroke();
    }
    for (let i = 0; i < n; i++) {
      const dp = easeInOutCubic(clamp((t - 0.14 - i * 0.1) / 0.42, 0, 1));
      if (dp <= 0) continue;
      const p = c.points[i]!;
      const x = pxs[i]!;
      const y = pys[i]!;
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(x, y, (dual > 0 ? 6 : 4.6) * S * dp, 0, Math.PI * 2);
      ctx.fill();
      if (dual > 0) {
        const f2 = 0.2 + 0.7 * (1 - (p.value - vMin) / vRange);
        const x2 = horiz ? left + f2 * plotW : x;
        const y2 = horiz ? y : bottom - f2 * plotH;
        ctx.strokeStyle = pal.text;
        ctx.lineWidth = 2 * S;
        ctx.beginPath();
        ctx.arc(x2, y2, 5.4 * S * dp, 0, Math.PI * 2);
        ctx.stroke();
      }
      const lp = clamp((traced - i - 0.3) / 0.4, 0, 1);
      if (lp > 0 && labelMode === 0) {
        ctx.globalAlpha = alpha * lp;
        ctx.fillStyle = pal.text;
        ctx.font = `${12 * S}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(p.label ?? String(p.value), x, y - 10 * S);
        ctx.globalAlpha = alpha;
      }
    }
  } else {
    // Line or stepped line; a filled area under the trace is a second axis.
    const filled = form === 3 || dual === 2;
    if (filled) {
      ctx.beginPath();
      ctx.moveTo(pxs[0]!, base);
      for (let i = 0; i <= Math.floor(traced); i++) {
        ctx.lineTo(pxs[i]!, pys[i]!);
      }
      if (Math.floor(traced) < n - 1) {
        const i0 = Math.max(0, Math.floor(traced));
        ctx.lineTo(
          lerp(pxs[i0]!, pxs[i0 + 1]!, traced - i0),
          lerp(pys[i0]!, pys[i0 + 1]!, traced - i0),
        );
      }
      ctx.lineTo(pxs[Math.min(n - 1, Math.floor(traced))]!, base);
      ctx.closePath();
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha = alpha * 0.16;
      ctx.fill();
      ctx.globalAlpha = alpha;
    }
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = (form === 3 ? 3.2 : 2.6) * S;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    let lastX = pxs[0]!;
    let lastY = pys[0]!;
    ctx.moveTo(lastX, lastY);
    for (let i = 1; i <= Math.floor(traced); i++) {
      const x = pxs[i]!;
      const y = pys[i]!;
      if (form === 3) {
        ctx.lineTo(x, lastY);
        ctx.lineTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
      lastX = x;
      lastY = y;
    }
    if (Math.floor(traced) < n - 1) {
      const i0 = Math.max(0, Math.floor(traced));
      const x1 = pxs[i0 + 1]!;
      const y1 = pys[i0 + 1]!;
      const f = traced - i0;
      if (form === 3) {
        ctx.lineTo(x1, lastY);
        ctx.lineTo(x1, lerp(lastY, y1, f));
      } else {
        ctx.lineTo(lerp(lastX, x1, f), lerp(lastY, y1, f));
      }
    }
    ctx.stroke();
    if (dual > 0) {
      ctx.strokeStyle = pal.text;
      ctx.lineWidth = 1.8 * S;
      ctx.setLineDash([7 * S, 8 * S]);
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const p = c.points[i]!;
        const f2 = 0.2 + 0.7 * (1 - (p.value - vMin) / vRange);
        const x = horiz ? left + f2 * plotW : pxs[i]!;
        const y = horiz ? pys[i]! : bottom - f2 * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (let i = 0; i < n; i++) {
      if (traced < i + 0.2) continue;
      const p = c.points[i]!;
      const x = pxs[i]!;
      const y = pys[i]!;
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(x, y, 3.4 * S, 0, Math.PI * 2);
      ctx.fill();
      const lp = clamp((traced - i - 0.2) / 0.45, 0, 1);
      if (lp > 0 && labelMode < 2) {
        ctx.globalAlpha = alpha * lp;
        ctx.fillStyle = pal.text;
        ctx.font = `${12 * S}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = horiz ? "middle" : "bottom";
        ctx.fillText(
          p.label ?? String(p.value),
          horiz ? x + 12 * S : x,
          horiz ? y : y - 10 * S,
        );
        ctx.globalAlpha = alpha;
      }
    }
  }

  // Axis categories for the sparse label mode: small ticks, no values.
  if (labelMode > 0) {
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = `${11 * S}px monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i < n; i++) {
      const p = c.points[i]!;
      if (horiz) {
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(p.label ?? String(i + 1), left - 10 * S, pys[i]!);
      } else {
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(p.label ?? String(i + 1), pxs[i]!, bottom + 8 * S);
      }
    }
  }

  // Scan column: a full-height band sweeping the plot, plus a hot cursor line
  // and a marker riding the series. This is the motion that survives the
  // 270x480 decode; it changes a wide vertical strip every frame.
  const sweep = 0.5 - 0.5 * Math.cos((t - IN * 0.4) * 1.35);
  const colW = Math.max(plotW / n, 36 * S);
  const scanX = horiz ? bottom : left + sweep * plotW;
  const scanY = bottom - sweep * plotH;
  if (horiz) {
    const band = ctx.createLinearGradient(0, scanY - colW, 0, scanY + colW);
    band.addColorStop(0, "rgba(255,255,255,0)");
    band.addColorStop(0.5, "rgba(255,255,255,0.13)");
    band.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = band;
    ctx.fillRect(left, scanY - colW, plotW, colW * 2);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(left, scanY - 1 * S, plotW, 2 * S);
  } else {
    const band = ctx.createLinearGradient(scanX - colW, 0, scanX + colW, 0);
    band.addColorStop(0, "rgba(255,255,255,0)");
    band.addColorStop(0.5, "rgba(255,255,255,0.13)");
    band.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = band;
    ctx.fillRect(scanX - colW, top, colW * 2, plotH);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(scanX - 1 * S, top, 2 * S, plotH);
  }
  if (dataP > 0.1) {
    const fi = (horiz ? 1 - sweep : sweep) * (n - 1);
    const i0 = Math.min(n - 1, Math.max(0, Math.floor(fi)));
    const i1 = Math.min(n - 1, i0 + 1);
    const f = fi - i0;
    const v = lerp(c.points[i0]!.value, c.points[i1]!.value, f);
    const vf = (v - vMin) / vRange;
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(
      horiz ? left + vf * plotW : scanX,
      horiz ? scanY : bottom - vf * plotH,
      5 * S,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Annotation device: end marker, bracket, or a callout on the peak.
  if (annot === 0 && dataP > 0.9) {
    const x = pxs[n - 1]!;
    const y = pys[n - 1]!;
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 1.4 * S;
    ctx.beginPath();
    ctx.arc(x, y, 10 * S, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(x, y, 12 * S, 0, Math.PI * 2);
    ctx.globalAlpha = alpha * 0.18;
    ctx.fill();
    ctx.globalAlpha = alpha;
  } else if (annot === 1 && dataP > 0.9 && n > 2) {
    const i = n - 2;
    const a0x = pxs[i]!;
    const a0y = pys[i]!;
    const a1x = pxs[i + 1]!;
    const a1y = pys[i + 1]!;
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 1.6 * S;
    ctx.beginPath();
    if (horiz) {
      // Arm reaches past the two bar ends, ticks stacked on the category axis.
      const bar = Math.max(a0x, a1x) + 22 * S;
      ctx.moveTo(bar, a0y);
      ctx.lineTo(bar + 14 * S, a0y);
      ctx.moveTo(bar, a1y);
      ctx.lineTo(bar + 14 * S, a1y);
      ctx.moveTo(bar, a0y);
      ctx.lineTo(bar, a1y);
    } else {
      // Bracket sits above the last two points.
      const top = Math.min(a0y, a1y) - 24 * S;
      ctx.moveTo(a0x, top);
      ctx.lineTo(a0x, top + 14 * S);
      ctx.moveTo(a1x, top);
      ctx.lineTo(a1x, top + 14 * S);
      ctx.moveTo(a0x, top);
      ctx.lineTo(a1x, top);
    }
    ctx.stroke();
  } else if (annot === 2 && dataP > 0.9) {
    let peak = 0;
    for (let i = 1; i < n; i++) if (c.points[i]!.value > c.points[peak]!.value) peak = i;
    const p = c.points[peak]!;
    const x = pxs[peak]!;
    const y = pys[peak]!;
    ctx.fillStyle = pal.text;
    ctx.font = `bold ${14 * S}px monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(String(p.value), x + 14 * S, y - 22 * S);
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 1.2 * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 12 * S, y - 22 * S);
    ctx.stroke();
  }

  ctx.restore();
}

registerMedium({
  id: "chart",
  draw,
});
