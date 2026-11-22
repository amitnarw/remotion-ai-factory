/**
 * src/methods/lemo/mediums/sketch.ts - medium "sketch".
 *
 * A hand drawing on a board. The pack slug chooses one of seven compositions
 * (vertical measured shaft, wide horizontal ruler, cross-section, map/plan,
 * layered notes, one-line contour, stick figure); the pack number chooses the
 * title anchor, note placement, stroke weight and framing device. The board
 * and the hand still come from the style slug: chalkboard, whiteboard, marker
 * paper, iPad sketch, one-line, sketchnote and stick-explainer.
 *
 * Motion: the stroke draws in, then the hand keeps travelling the measurement,
 * a camera push creeps over the whole sheet and an inspection light sweeps
 * across the board for the rest of the hold.
 *
 * Full-bleed 9:16; every size scales with w / 1080. Pure in t and duration.
 *
 * Inlined via Function.toString(): no local functions or arrows - scene.js
 * globals only (RNG, hash, stylePalette, housePalette, clamp, lerp).
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface SketchContent {
  title: string;
  line?: string;
  /** Handwritten note pinned to the shaft. */
  note?: string;
  seed?: number;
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
  const c = content as SketchContent | undefined;
  if (!c) return;

  const S = w / 1080;
  const slug = style ? style.slug : "";
  const h1 = style ? hash(slug) : 0.4;
  const seed = (c.seed ?? 1) >>> 0;
  const num = style ? style.num : 14;

  const isChalk = /chalkboard/.test(slug);
  const isBoard = /whiteboard/.test(slug);
  const isPaper = /marker-paper/.test(slug);
  const isIpad = /ipad/.test(slug);
  const isOneLine = /one-line/.test(slug);
  const isNote = /sketchnote/.test(slug);
  const isStick = /stick-explainer/.test(slug);

  // Structural traits. The drawing layout follows the pack slug, so the seven
  // sketch styles are seven different compositions (shaft, ruler,
  // cross-section, map, notes, contour, figure) rather than three panels
  // recycled in different board colours.
  let layout = 0;
  if (isStick) layout = 6;
  else if (isBoard) layout = 0;
  else if (isIpad) layout = 1;
  else if (isChalk) layout = 2;
  else if (isPaper) layout = 3;
  else if (isNote) layout = 4;
  else if (isOneLine) layout = 5;
  const titleAnchor = Math.floor(num / 3) % 3;
  const noteMode = Math.floor(num / 2) % 3;
  const frameMode = (num * 2 + 1) % 3;
  const weightK = 0.85 + (num % 3) * 0.22;
  const wob = (2.4 + h1 * 1.6) * S;

  const IN = clamp(0.44 + duration * 0.03, 0.4, 0.7);
  const OUT = clamp(0.26 + duration * 0.02, 0.25, 0.45);
  const enter = easeInOutCubic(clamp(t / IN, 0, 1));
  const exit = easeInOutCubic(clamp((duration - t) / OUT, 0, 1));
  const alpha = enter * (0.55 + 0.45 * exit);

  // Board and ink.
  const board = isChalk ? "#2b3b35" : isPaper ? "#f4ecd9" : isIpad ? "#fbfbfd" : "#f7f7f3";
  const ink = isChalk ? "rgba(238,240,230,0.9)" : "#23262b";
  const accent = isChalk ? "rgba(190,230,205,0.9)" : isPaper ? "#c2521e" : "#2f6fb0";
  const subtle = isChalk ? "rgba(238,240,230,0.35)" : "rgba(35,38,43,0.32)";

  ctx.fillStyle = board;
  ctx.fillRect(0, 0, w, h);

  // Camera push: a slow creep towards the drawing, so every hold keeps a
  // large-scale change even after the last stroke lands.
  const zoom = 1.008 + 0.026 * clamp(t / Math.max(0.001, duration), 0, 1);
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.scale(zoom, zoom);
  ctx.translate(-w * 0.5, -h * 0.5);

  // Board furniture.
  if (isIpad) {
    ctx.strokeStyle = "rgba(60,90,130,0.07)";
    ctx.lineWidth = 1 * S;
    for (let x = 0; x < w; x += w / 18) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += w / 18) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(w * 0.3, h * 0.045, w * 0.4, 40 * S);
    ctx.strokeStyle = "rgba(35,38,43,0.18)";
    ctx.lineWidth = 1.5 * S;
    ctx.strokeRect(w * 0.3, h * 0.045, w * 0.4, 40 * S);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = ["#23262b", "#2f6fb0", "#c2521e", "#3f8f5f", "#8a63b8"][i]!;
      ctx.beginPath();
      ctx.arc(w * (0.36 + i * 0.07), h * 0.045 + 20 * S, 7 * S, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (isBoard) {
    const sheen = ctx.createLinearGradient(0, 0, w * 0.6, h * 0.4);
    sheen.addColorStop(0, "rgba(255,255,255,0.7)");
    sheen.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h * 0.5);
    ctx.fillStyle = "#d9d9d2";
    ctx.fillRect(0, h - 34 * S, w, 34 * S);
    ctx.fillStyle = "#b9b9b0";
    ctx.fillRect(0, h - 34 * S, w, 4 * S);
  } else if (isPaper) {
    const fib = RNG(seed ^ 0x11c3);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(120,90,50,${fib() * 0.05})`;
      ctx.fillRect(fib() * w, fib() * h, 2 * S, 1 * S);
    }
  }

  // Framing: a hand-ruled inner border, or four taped corners. Chalk keeps
  // its wooden frame instead.
  if (!isChalk && frameMode === 1) {
    const m = w * 0.045;
    ctx.strokeStyle = subtle;
    ctx.lineWidth = 1.6 * S * weightK;
    for (let side = 0; side < 4; side++) {
      ctx.beginPath();
      for (let i = 0; i <= 20; i++) {
        const f = i / 20;
        const jx = Math.sin(i * 1.7 + side) * 1.6 * S;
        const jy = Math.cos(i * 1.3 + side * 2) * 1.6 * S;
        let px = 0;
        let py = 0;
        if (side === 0) {
          px = m + (w - 2 * m) * f;
          py = m + jx;
        } else if (side === 1) {
          px = w - m + jy;
          py = m + (h - 2 * m) * f;
        } else if (side === 2) {
          px = w - m - (w - 2 * m) * f;
          py = h - m + jx;
        } else {
          px = m + jy;
          py = h - m - (h - 2 * m) * f;
        }
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (!isChalk && frameMode === 2) {
    const tw = w * 0.16;
    const th = w * 0.05;
    for (let k = 0; k < 4; k++) {
      const tx = k % 2 === 0 ? w * 0.03 : w * 0.97 - tw;
      const ty = k < 2 ? h * 0.02 : h * 0.98 - th;
      ctx.save();
      ctx.translate(tx + tw / 2, ty + th / 2);
      ctx.rotate((k % 2 === 0 ? -1 : 1) * 0.16);
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = isPaper ? "rgba(214,196,160,0.7)" : "rgba(210,210,200,0.55)";
      ctx.fillRect(-tw / 2, -th / 2, tw, th);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // Drawing progress: strokes land over the entrance, then hold.
  const drawP = easeInOutCubic(clamp((t - 0.1) / Math.max(1.0, duration * 0.36), 0, 1));
  const lw = 3.2 * S * weightK;
  const surfY =
    layout === 1 ? h * 0.62 : layout === 2 ? h * 0.34 : layout === 3 ? h * 0.3 : layout === 4 ? h * 0.26 : layout === 5 ? h * 0.4 : h * 0.33;
  const botY = h * 0.63;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";

  // Wobble amplitude is reused by every hand-drawn run.
  // (No local functions: all runs are loops with inline projection.)

  // Layout 0 and 2 share a surface line; layout 1 uses a full ruler.
  if (layout === 1) {
    // Ruler: two long lines with ticks above and a dimension rule below.
    for (let pass = 0; pass < 2; pass++) {
      const p = clamp((drawP - pass * 0.05) / 0.6, 0, 1);
      if (p <= 0) continue;
      ctx.strokeStyle = pass === 0 ? ink : subtle;
      ctx.lineWidth = pass === 0 ? lw : 1.6 * S * weightK;
      ctx.beginPath();
      const upto = Math.floor(60 * p);
      for (let i = 0; i <= upto; i++) {
        const x = w * 0.06 + (w * 0.88 * i) / 60;
        const y = surfY + pass * 7 * S + Math.sin(i * 0.5 + pass * 2) * wob * 0.7;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = subtle;
    ctx.lineWidth = 1.8 * S;
    for (let i = 0; i <= 12; i++) {
      const tp = clamp((drawP - 0.18 - i * 0.01) / 0.25, 0, 1);
      if (tp <= 0) continue;
      const x = w * 0.06 + (w * 0.88 * i) / 12;
      const len = (i % 3 === 0 ? 26 : 13) * S * tp;
      ctx.beginPath();
      ctx.moveTo(x, surfY - 3 * S);
      ctx.lineTo(x + Math.sin(i) * 1.5 * S, surfY - 3 * S - len);
      ctx.stroke();
    }
    // Dimension rule under the ruler.
    const dimP = easeInOutCubic(clamp((drawP - 0.32) / 0.45, 0, 1));
    if (dimP > 0) {
      const dy = surfY + 74 * S;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.6 * S * weightK;
      ctx.beginPath();
      ctx.moveTo(w * 0.16, dy);
      ctx.lineTo(w * 0.16 + (w * 0.68 * dimP), dy + Math.sin(dimP * 6) * 1.5 * S);
      ctx.stroke();
      const headP = easeInOutCubic(clamp((dimP - 0.9) / 0.1, 0, 1));
      if (headP > 0) {
        const ex = w * 0.84;
        ctx.beginPath();
        ctx.moveTo(ex - 12 * S * headP, dy - 7 * S);
        ctx.lineTo(ex, dy);
        ctx.lineTo(ex - 12 * S * headP, dy + 7 * S);
        ctx.stroke();
      }
      for (let e = 0; e < 2; e++) {
        const ex = e === 0 ? w * 0.16 : w * 0.84;
        ctx.beginPath();
        ctx.moveTo(ex, dy - 12 * S);
        ctx.lineTo(ex, dy + 10 * S);
        ctx.stroke();
      }
    }
  } else if (layout === 0) {
    // Surface line: two wobbly passes, then waving grass ticks.
    for (let pass = 0; pass < 2; pass++) {
      const p = clamp((drawP - pass * 0.06) / 0.55, 0, 1);
      if (p <= 0) continue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = lw;
      ctx.beginPath();
      const upto = Math.floor(48 * p);
      for (let i = 0; i <= upto; i++) {
        const x = (i / 48) * w;
        const y = surfY + pass * 5 * S + Math.sin(i * 0.6 + pass * 2) * wob;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.save();
    ctx.globalAlpha = ctx.globalAlpha * 0.6;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8 * S;
    for (let i = 0; i < 9; i++) {
      const tp = clamp((drawP - 0.12 - i * 0.015) / 0.25, 0, 1);
      if (tp <= 0) continue;
      const x = w * (0.06 + i * 0.11);
      ctx.beginPath();
      ctx.moveTo(x, surfY - 9 * S);
      ctx.quadraticCurveTo(x + 6 * S * tp, surfY - (9 + 9 * tp) * S, x + 13 * S * tp, surfY - 8 * S);
      ctx.stroke();
    }
    ctx.restore();
  } else if (layout === 2) {
    // Cross-section: layered strata, hatch fills and a measured borehole.
    const layerY = [0.26, 0.38, 0.5, 0.62, 0.74];
    for (let L = 0; L < layerY.length; L++) {
      const lp = clamp((drawP - L * 0.09) / 0.5, 0, 1);
      if (lp <= 0) continue;
      const y = h * layerY[L]!;
      ctx.strokeStyle = L === 1 ? accent : ink;
      ctx.lineWidth = (L === 1 ? 3.4 : 2.4) * S * weightK;
      ctx.beginPath();
      const upto = Math.floor(46 * lp);
      for (let i = 0; i <= upto; i++) {
        const x = w * 0.08 + (w * 0.84 * i) / 46;
        const yy = y + Math.sin(i * 0.55 + L * 1.7) * wob * 0.8;
        if (i === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
      ctx.strokeStyle = subtle;
      ctx.lineWidth = 1.4 * S;
      const hc = Math.floor(10 * lp);
      for (let i = 0; i < hc; i++) {
        const x = w * (0.1 + i * 0.084);
        ctx.beginPath();
        ctx.moveTo(x, y + 5 * S);
        ctx.lineTo(x - 6 * S, y + 15 * S);
        ctx.stroke();
      }
    }
    const bp = easeInOutCubic(clamp((drawP - 0.3) / 0.5, 0, 1));
    if (bp > 0) {
      const bx = w * 0.62;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.8 * S * weightK;
      ctx.beginPath();
      const upto = Math.floor(26 * bp);
      for (let i = 1; i <= upto; i++) {
        const f = i / 26;
        ctx.lineTo(bx + Math.sin(f * 18) * wob, lerp(h * 0.2, h * 0.78, f));
      }
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const y = h * (0.24 + i * 0.1);
        ctx.beginPath();
        ctx.moveTo(bx - 8 * S, y);
        ctx.lineTo(bx + 8 * S, y);
        ctx.stroke();
      }
    }
  } else if (layout === 3) {
    // Map / plan: a grid, a plotted boundary, a route with nodes.
    ctx.strokeStyle = subtle;
    ctx.lineWidth = 1 * S;
    for (let i = 0; i <= 8; i++) {
      const x = w * (0.1 + i * 0.1);
      ctx.beginPath();
      ctx.moveTo(x, h * 0.24);
      ctx.lineTo(x, h * 0.7);
      ctx.stroke();
    }
    for (let i = 0; i <= 6; i++) {
      const y = h * (0.24 + i * 0.076);
      ctx.beginPath();
      ctx.moveTo(w * 0.1, y);
      ctx.lineTo(w * 0.9, y);
      ctx.stroke();
    }
    const pp = clamp((drawP - 0.18) / 0.5, 0, 1);
    if (pp > 0) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6 * S * weightK;
      ctx.beginPath();
      const upto = Math.floor(56 * pp);
      for (let i = 0; i <= upto; i++) {
        const a = (i / 56) * Math.PI * 2;
        const x = w * (0.5 + Math.cos(a) * (0.28 + Math.sin(a * 3) * 0.05));
        const y = h * (0.47 + Math.sin(a) * (0.18 + Math.cos(a * 2) * 0.03));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    const rp = clamp((drawP - 0.35) / 0.5, 0, 1);
    if (rp > 0) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3 * S * weightK;
      ctx.beginPath();
      const upto = Math.floor(40 * rp);
      for (let i = 0; i <= upto; i++) {
        const f = i / 40;
        const x = w * (0.2 + 0.6 * f);
        const y = h * (0.47 + Math.sin(f * 7) * 0.09);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const f = (i + 0.5) / 4;
        const x = w * (0.2 + 0.6 * f);
        const y = h * (0.47 + Math.sin(f * 7) * 0.09);
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(x, y, 6 * S, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (layout === 4) {
    // Layered notes: three offset cards with ruled lines and a connector.
    for (let k = 0; k < 3; k++) {
      const kp = clamp((drawP - 0.1 - k * 0.12) / 0.45, 0, 1);
      if (kp <= 0) continue;
      const x = w * (0.14 + k * 0.04);
      const y = h * (0.28 + k * 0.13);
      const cw = w * 0.62;
      const ch = h * 0.1;
      ctx.save();
      ctx.globalAlpha = ctx.globalAlpha * kp;
      ctx.strokeStyle = k === 1 ? accent : ink;
      ctx.lineWidth = 2.2 * S * weightK;
      ctx.strokeRect(x, y, cw * kp, ch);
      ctx.strokeStyle = subtle;
      ctx.lineWidth = 1.2 * S;
      for (let row = 0; row < 3; row++) {
        ctx.beginPath();
        ctx.moveTo(x + 12 * S, y + 18 * S + row * 15 * S);
        ctx.lineTo(x + 12 * S + (cw - 30 * S) * kp * (row === 2 ? 0.6 : 1), y + 18 * S + row * 15 * S);
        ctx.stroke();
      }
      ctx.restore();
    }
    const cp = easeInOutCubic(clamp((drawP - 0.5) / 0.4, 0, 1));
    if (cp > 0) {
      const cx = w * 0.82;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.8 * S * weightK;
      ctx.beginPath();
      ctx.moveTo(cx, h * 0.3);
      ctx.lineTo(cx + Math.sin(cp * 8) * wob, lerp(h * 0.3, h * 0.66, cp));
      ctx.stroke();
      const ay = h * 0.66;
      ctx.beginPath();
      ctx.moveTo(cx - 8 * S * cp, ay - 10 * S);
      ctx.lineTo(cx, ay);
      ctx.lineTo(cx + 8 * S * cp, ay - 10 * S);
      ctx.stroke();
    }
  } else if (layout === 5) {
    // One-line: a single unbroken contour that loops around the subject.
    const cp = clamp((drawP - 0.1) / 0.7, 0, 1);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6 * S;
    ctx.beginPath();
    const upto = Math.floor(160 * cp);
    for (let i = 0; i <= upto; i++) {
      const a = (i / 160) * Math.PI * 2;
      const rad = 1 + Math.sin(a * 3 + h1 * 5) * 0.18;
      const x = w * 0.5 + Math.cos(a) * w * 0.34 * rad + Math.sin(a * 5) * wob;
      const y = h * 0.46 + Math.sin(a * 2) * h * 0.2 * rad + Math.cos(a * 4) * wob;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else {
    // Stick-explainer: a ground line, a height measure and a baseline bracket.
    const gp = clamp((drawP - 0.12) / 0.5, 0, 1);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6 * S * weightK;
    ctx.beginPath();
    const upto = Math.floor(44 * gp);
    for (let i = 0; i <= upto; i++) {
      const x = w * 0.06 + (w * 0.88 * i) / 44;
      const y = h * 0.6 + Math.sin(i * 0.5) * wob * 0.7;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    const mp = easeInOutCubic(clamp((drawP - 0.3) / 0.5, 0, 1));
    if (mp > 0) {
      const mx = w * 0.3;
      const ay = h * 0.6 - h * 0.34 * mp;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.6 * S * weightK;
      ctx.beginPath();
      ctx.moveTo(mx, h * 0.6);
      ctx.lineTo(mx, ay);
      ctx.moveTo(mx - 8 * S * mp, ay + 10 * S);
      ctx.lineTo(mx, ay);
      ctx.lineTo(mx + 8 * S * mp, ay + 10 * S);
      ctx.stroke();
    }
  }

  // Subjects: the disc sits differently in each composition; the notes layout
  // has no disc at all (its cards are the subject).
  const r = (layout === 5 ? w * 0.07 : w * 0.058) * (isOneLine ? 0.92 : 1);
  const subX: number[] = [];
  const subY: number[] = [];
  if (layout === 0) {
    subX.push(w * 0.5);
    subY.push(botY - r * 1.1);
  } else if (layout === 1) {
    subX.push(w * 0.5);
    subY.push(h * 0.4);
  } else if (layout === 2) {
    subX.push(w * 0.5);
    subY.push(h * 0.31);
  } else if (layout === 3) {
    subX.push(w * 0.84);
    subY.push(h * 0.78);
  } else if (layout === 5) {
    subX.push(w * 0.5);
    subY.push(h * 0.46);
  } else if (layout === 6) {
    subX.push(w * 0.7);
    subY.push(h * 0.42);
  }
  const subN = subX.length;
  for (let s = 0; s < subN; s++) {
    const cx = subX[s]!;
    const cy = subY[s]!;
    const rr = r * (1 + Math.sin(t * 0.8 + s * 1.7) * 0.008);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.1 * S * weightK;
    const discP = clamp((drawP - 0.45 - s * 0.07) / 0.34, 0, 1);
    if (discP <= 0) continue;
    for (let pass = 0; pass < 2; pass++) {
      const p = clamp((discP - pass * 0.08) / 0.92, 0, 1);
      if (p <= 0) continue;
      ctx.beginPath();
      const upto = Math.floor(40 * p);
      for (let i = 0; i <= upto; i++) {
        const a = (i / 40) * Math.PI * 2;
        const rad = rr * (1 + Math.sin(i * 0.9 + pass * 1.4 + h1 * 4) * 0.014);
        const x = cx + Math.cos(a) * rad + Math.sin(i * 0.5) * wob * 0.5;
        const y = cy + Math.sin(a) * rad + Math.cos(i * 0.6) * wob * 0.5;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    if (!isOneLine) {
      const hp = clamp((drawP - 0.66 - s * 0.05) / 0.26, 0, 1);
      if (hp > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, rr * 0.94, 0, Math.PI * 2);
        ctx.clip();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8 * S;
        ctx.globalAlpha = ctx.globalAlpha * 0.75;
        const dir = layout === 2 && s === 1 ? -1 : 1;
        const step = rr * 0.32;
        for (let i = -6; i <= 6; i++) {
          const f = clamp((hp - ((i + 6) / 13) * 0.4) / 0.6, 0, 1);
          if (f <= 0) continue;
          ctx.beginPath();
          ctx.moveTo(cx - rr, cy + i * step);
          ctx.lineTo(cx - rr + 2 * rr * f, cy + i * step - 11 * S * f * dir);
          ctx.stroke();
        }
        if (layout === 2 && s === 1) {
          for (let i = -6; i <= 6; i++) {
            const f = clamp((hp - ((i + 6) / 13) * 0.4) / 0.6, 0, 1);
            if (f <= 0) continue;
            ctx.beginPath();
            ctx.moveTo(cx - rr, cy + i * step);
            ctx.lineTo(cx - rr + 2 * rr * f, cy + i * step + 11 * S * f);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }
  }

  // Layout furniture: shaft + measure, or leader. The other five layouts draw
  // their own subject above.
  if (layout === 0) {
    for (let side = 0; side < (isOneLine ? 0 : 2); side++) {
      const p = clamp((drawP - 0.3 - side * 0.05) / 0.42, 0, 1);
      if (p <= 0) continue;
      const x = side === 0 ? w * 0.4 : w * 0.6;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.8 * S * weightK;
      ctx.beginPath();
      const upto = Math.floor(40 * p);
      for (let i = 0; i <= upto; i++) {
        const y = surfY + ((botY - surfY) * i) / 40;
        const xx = x + Math.sin(i * 0.7 + side * 1.7 + h1 * 6) * wob;
        if (i === 0) ctx.moveTo(xx, y);
        else ctx.lineTo(xx, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = subtle;
    ctx.lineWidth = 1.8 * S;
    const tickCount = Math.floor(3 * clamp((drawP - 0.46) / 0.3, 0, 1));
    for (let i = 1; i <= tickCount; i++) {
      const y = surfY + ((botY - surfY) * i) / 5;
      ctx.beginPath();
      ctx.moveTo(w * 0.4 + 7 * S, y + Math.sin(i * 1.3) * 1.5 * S);
      ctx.lineTo(w * 0.6 - 7 * S, y + Math.sin(i * 1.3 + 1) * 1.5 * S);
      ctx.stroke();
    }
    // Dimension arrow down the left margin.
    const arrowP = easeInOutCubic(clamp((t - 0.5) / Math.max(0.85, duration * 0.3), 0, 1));
    const y0 = surfY + 20 * S;
    const y1 = subY[0]! - r - 18 * S;
    if (arrowP > 0) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.8 * S * weightK;
      ctx.beginPath();
      ctx.moveTo(w * 0.18, y0);
      const steps = 20;
      const upto = Math.floor(steps * arrowP);
      for (let i = 1; i <= upto; i++) {
        const f = i / steps;
        ctx.lineTo(w * 0.18 + Math.sin(f * 20) * wob, lerp(y0, y1, f));
      }
      ctx.stroke();
      const headP = easeInOutCubic(clamp((arrowP - 0.88) / 0.12, 0, 1));
      if (headP > 0) {
        ctx.beginPath();
        ctx.moveTo(w * 0.18 - 9 * S * headP, y1 - 12 * S);
        ctx.lineTo(w * 0.18, y1 + 2 * S);
        ctx.lineTo(w * 0.18 + 9 * S * headP, y1 - 12 * S);
        ctx.stroke();
      }
    }
  } else if (layout === 1) {
    // Leader from the disc down to the ruler, with a matching arrowhead.
    const leadP = easeInOutCubic(clamp((drawP - 0.34) / 0.36, 0, 1));
    if (leadP > 0) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.6 * S * weightK;
      const yTop = subY[0]! + r + 8 * S;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, yTop);
      const upto = Math.floor(18 * leadP);
      for (let i = 1; i <= upto; i++) {
        const f = i / 18;
        ctx.lineTo(w * 0.5 + Math.sin(f * 16) * wob, lerp(yTop, surfY - 6 * S, f));
      }
      ctx.stroke();
      const headP = easeInOutCubic(clamp((leadP - 0.86) / 0.14, 0, 1));
      if (headP > 0) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5 - 8 * S * headP, surfY - 20 * S);
        ctx.lineTo(w * 0.5, surfY - 5 * S);
        ctx.lineTo(w * 0.5 + 8 * S * headP, surfY - 20 * S);
        ctx.stroke();
      }
    }
  }

  // Hand: draw-in travel, then a continuous pass along the measure. Trail
  // dots make the direction readable on a still-looking drawing.
  let handX0 = 0;
  let handY0 = 0;
  let handX1 = 0;
  let handY1 = 0;
  if (layout === 0) {
    handX0 = w * 0.18;
    handY0 = surfY + 20 * S;
    handX1 = w * 0.18;
    handY1 = subY[0]! - r - 18 * S;
  } else if (layout === 1) {
    handX0 = w * 0.16;
    handY0 = surfY + 74 * S;
    handX1 = w * 0.84;
    handY1 = surfY + 74 * S;
  } else if (layout === 2) {
    handX0 = w * 0.1;
    handY0 = h * 0.44;
    handX1 = w * 0.52;
    handY1 = h * 0.44;
  } else if (layout === 3) {
    handX0 = w * 0.2;
    handY0 = h * 0.56;
    handX1 = w * 0.8;
    handY1 = h * 0.38;
  } else if (layout === 4) {
    handX0 = w * 0.82;
    handY0 = h * 0.3;
    handX1 = w * 0.82;
    handY1 = h * 0.66;
  } else if (layout === 5) {
    handX0 = w * 0.5;
    handY0 = h * 0.3;
    handX1 = w * 0.5;
    handY1 = h * 0.62;
  } else {
    handX0 = w * 0.3;
    handY0 = h * 0.6;
    handX1 = w * 0.78;
    handY1 = h * 0.6;
  }
  const handFree =
    drawP < 1 ? drawP : 1 - Math.abs(1 - 2 * (((t * 0.16 + h1) % 1)));
  for (let k = 3; k >= 0; k--) {
    const f = clamp(handFree - k * 0.035, 0, 1);
    const hx = lerp(handX0, handX1, f) + Math.sin(f * 18) * wob * 0.7;
    const hy = lerp(handY0, handY1, f) + Math.cos(f * 15) * wob * 0.4;
    ctx.fillStyle = accent;
    if (k === 0) {
      ctx.globalAlpha = alpha * 0.28;
      ctx.beginPath();
      ctx.arc(hx, hy, 10 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(hx, hy, Math.max(3 * S, 4.5 * S), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.globalAlpha = alpha * (0.2 - k * 0.05);
      ctx.beginPath();
      ctx.arc(hx, hy, (4.5 - k * 0.8) * S, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = alpha;

  // Style furniture: sketchnote boxes and a stick figure.
  const decoP = easeInOutCubic(clamp((drawP - 0.62) / 0.34, 0, 1));
  if (layout === 4 && decoP > 0) {
    ctx.save();
    ctx.globalAlpha = alpha * decoP;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2 * S * weightK;
    const bx = titleAnchor === 2 ? w * 0.06 : w * 0.62;
    ctx.strokeRect(bx, h * 0.075, w * 0.3, 82 * S);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const rr = i % 2 === 0 ? 22 * S : 9 * S;
      const x = (titleAnchor === 2 ? w * 0.12 : w * 0.9) + Math.cos(a) * rr;
      const y = h * 0.2 + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = alpha;
  }

  if (layout === 6 && decoP > 0) {
    const fx = w * 0.78;
    const fy = h * 0.6;
    ctx.save();
    ctx.globalAlpha = alpha * decoP;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.1 * S * weightK;
    ctx.beginPath();
    ctx.arc(fx, fy - 100 * S, 17 * S, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(fx, fy - 83 * S);
    ctx.lineTo(fx, fy - 36 * S);
    ctx.moveTo(fx, fy - 70 * S);
    ctx.lineTo(fx - 20 * S, fy - 52 * S);
    ctx.moveTo(fx, fy - 70 * S);
    ctx.lineTo(fx + 20 * S, fy - 44 * S);
    ctx.moveTo(fx, fy - 36 * S);
    ctx.lineTo(fx - 9 * S, fy - 10 * S);
    ctx.moveTo(fx, fy - 36 * S);
    ctx.lineTo(fx + 9 * S, fy - 10 * S);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = alpha;
  }

  // Type: three anchors, then a note in one of three places.
  const typeP = easeInOutCubic(clamp((t - 0.7) / 0.5, 0, 1));
  if (typeP > 0) {
    const titleX = titleAnchor === 2 ? w * 0.93 : w * 0.075;
    const titleY = titleAnchor === 1 ? h * 0.86 : h * 0.095;
    ctx.save();
    ctx.globalAlpha = alpha * typeP;
    ctx.translate(0, (1 - typeP) * 16 * S);
    ctx.rotate(-0.012);
    ctx.fillStyle = ink;
    ctx.font = `${isPaper || isChalk ? "italic " : ""}bold ${50 * S}px Georgia, serif`;
    ctx.textAlign = titleAnchor === 2 ? "right" : "left";
    ctx.textBaseline = "top";
    ctx.fillText(c.title.length > 26 ? c.title.slice(0, 25) + "…" : c.title, titleX, titleY);
    if (c.line) {
      ctx.fillStyle = isChalk ? "rgba(238,240,230,0.66)" : "rgba(35,38,43,0.66)";
      ctx.font = `italic ${22 * S}px Georgia, serif`;
      ctx.fillText(c.line.length > 44 ? c.line.slice(0, 43) + "…" : c.line, titleX, titleY + 64 * S);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.8 * S * weightK;
    ctx.beginPath();
    ctx.moveTo(titleX, titleY + 57 * S);
    const upto = Math.floor(12 * typeP);
    for (let i = 1; i <= upto; i++) {
      const f = i / 12;
      ctx.lineTo(titleX + (titleAnchor === 2 ? -1 : 1) * w * 0.19 * f, titleY + 57 * S + Math.sin(i) * 2 * S);
    }
    ctx.stroke();
    ctx.restore();
  }

  if (c.note && typeP > 0.3) {
    const noteP = easeInOutCubic(clamp((typeP - 0.3) / 0.7, 0, 1));
    ctx.save();
    ctx.globalAlpha = alpha * noteP;
    if (noteMode === 1) {
      // Rotated into the right margin.
      ctx.translate(w * 0.945, h * 0.56);
      ctx.rotate(Math.PI / 2);
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = accent;
      ctx.font = `italic ${24 * S}px Georgia, serif`;
      ctx.fillText(c.note.slice(0, 26), 0, 0);
    } else if (noteMode === 2) {
      // Bottom caption with a hand leader.
      const ny = h * 0.925;
      ctx.strokeStyle = subtle;
      ctx.lineWidth = 1.6 * S;
      ctx.beginPath();
      ctx.moveTo(w * 0.075, ny - 14 * S);
      ctx.lineTo(w * 0.075 + w * 0.26 * noteP, ny - 14 * S + Math.sin(noteP * 4) * 1.5 * S);
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.font = `italic ${24 * S}px Georgia, serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(c.note.slice(0, 26), w * 0.075, ny);
    } else {
      // Under the title.
      ctx.translate(w * 0.078, h * 0.19);
      ctx.rotate(-0.02);
      ctx.fillStyle = accent;
      ctx.font = `italic ${25 * S}px Georgia, serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(c.note.slice(0, 26), 0, 0);
    }
    ctx.restore();
  }

  ctx.restore(); // globalAlpha save
  ctx.restore(); // camera zoom

  // Inspection light: a wide band crosses the sheet once per hold. It is a
  // light change, not grain, so it reads across the whole board.
  const bandX = w * (((t / Math.max(0.001, duration)) * 1.6 - 0.3));
  const bandW = w * 0.55;
  const bandG = ctx.createLinearGradient(bandX - bandW / 2, 0, bandX + bandW / 2, 0);
  const bandCol = isChalk ? "255,255,255" : "22,26,34";
  bandG.addColorStop(0, `rgba(${bandCol},0)`);
  bandG.addColorStop(0.5, `rgba(${bandCol},${isChalk ? 0.17 : 0.15})`);
  bandG.addColorStop(1, `rgba(${bandCol},0)`);
  ctx.fillStyle = bandG;
  ctx.fillRect(bandX - bandW / 2, 0, bandW, h);

  // Chalk dust over everything, and a finger-smudge vignette.
  if (isChalk) {
    const dust = RNG(seed ^ (Math.floor(t * 10) % 9973));
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = "rgba(255,255,255," + String((dust() * 18) / 255) + ")";
      ctx.fillRect(dust() * w, dust() * h, 1.4 * S, 1.4 * S);
    }
    ctx.strokeStyle = "rgba(140,110,70,0.9)";
    ctx.lineWidth = 14 * S;
    ctx.strokeRect(0, 0, w, h);
  }
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.45, w * 0.5, h * 0.5, w * 1.1);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, isChalk ? "rgba(0,0,0,0.22)" : "rgba(60,45,25,0.07)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

registerMedium({
  id: "sketch",
  draw,
});
