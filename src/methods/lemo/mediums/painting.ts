/**
 * src/methods/lemo/mediums/painting.ts - medium "painting".
 *
 * A painted frame on paper or canvas: a washed sky, layered hills, a low sun
 * and visible brush strokes, then paper tooth and fibre. The style pack picks
 * the surface and one treatment: watercolour wash (default), stained glass,
 * papercut, shadow puppet, paper lantern, gilded illumination or ukiyoe.
 *
 * Full-bleed 9:16. No bars, and the edge of the paper is never black (the
 * stills gate checks the edge band). Everything is deterministic in t and the
 * slug; every size scales with w / 1080.
 *
 * Inlined via Function.toString(): no local functions or arrows - scene.js
 * globals only (RNG, hash, stylePalette, housePalette, clamp, lerp).
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface PaintingContent {
  /** Short title set into the paint, top third. */
  title: string;
  /** One supporting line. */
  line?: string;
  /** Stable per-segment seed. */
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
  const c = content as PaintingContent | undefined;
  if (!c) return;

  const S = w / 1080;
  const pal = style ? stylePalette(style.slug) : housePalette();
  const slug = style ? style.slug : "";
  const seed = (c.seed ?? 1) >>> 0;
  const num = style ? style.num : 9;

  // Composition traits: horizon band, sun presence/placement, ridge count,
  // paper tone, vignette and title anchor. Material still comes from the slug.
  const horizonMode = num % 4;
  const sunMode = Math.floor(num / 2) % 3;
  const ridgeCount = 2 + (Math.floor(num / 3) % 3);
  const ridgeAmp = 0.022 + hash(slug, 5) * 0.045;
  const paperTone = num % 5;
  const vigMode = Math.floor(num / 4) % 2;
  const titleMode = num % 3;

  const IN = clamp(0.44 + duration * 0.03, 0.4, 0.7);
  const OUT = clamp(0.26 + duration * 0.02, 0.25, 0.45);
  const enter = easeInOutCubic(clamp(t / IN, 0, 1));
  const exit = easeInOutCubic(clamp((duration - t) / OUT, 0, 1));
  const artAlpha = enter * (0.55 + 0.45 * exit);

  const isDark = /ink-wash|shadow|stained|lantern/.test(slug);
  const isStained = /stained/.test(slug);
  const isCut = /papercut/.test(slug);
  const isShadow = /shadow/.test(slug);
  const isLantern = /lantern/.test(slug);
  const isGilded = /gilded/.test(slug);
  const isUkiyoe = /ukiyoe/.test(slug);
  const isSketch = /urban-sketch/.test(slug);
  const isCrayon = /crayon|colored-pencil/.test(slug);
  const isImpasto = /impasto/.test(slug);

  const paperLight =
    paperTone === 1 ? "#e7ddc9" : paperTone === 2 ? "#f0e6cf" : paperTone === 3 ? "#e9e2d2" : paperTone === 4 ? "#efe2c8" : "#ece0c6";
  const paper = isDark ? "#1a1512" : isCrayon ? "#f2e8d8" : paperLight;
  const ink = isDark ? pal.text : pal.ink;
  const accent = pal.accent;

  // Paper / canvas ground.
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);

  // Mottling: broad, low-contrast blotches so the sheet is never flat.
  const rng = RNG(seed ^ 0x7a11);
  for (let i = 0; i < 24; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = (0.06 + rng() * 0.16) * w;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, isDark ? "rgba(255,235,200,0.035)" : "rgba(120,90,50,0.045)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Camera: the painted sheet pushes in and drifts for the whole segment, so
  // the hold is a moving artwork rather than a finished still. Everything from
  // the washes to the last brush stroke lives inside this transform.
  const push = 1 + 0.012 * enter + 0.08 * clamp((t - IN) / Math.max(0.8, duration - IN), 0, 1);
  ctx.save();
  ctx.globalAlpha = artAlpha;
  ctx.translate(
    w / 2 + Math.sin(t * 0.45) * 9 * S,
    h / 2 + Math.cos(t * 0.33) * 6 * S + (1 - exit) * -h * 0.02,
  );
  ctx.scale(push, push);
  ctx.translate(-w / 2, -h / 2);

  // Washes: three soft colour fields, placed by the slug. They bloom open
  // through the entrance and breathe slowly on the hold.
  for (let i = 0; i < 3; i++) {
    const bloom = 0.8 + 0.2 * enter + 0.04 * Math.sin(t * 0.8 + i);
    const x = w * (0.15 + hash(`${slug}:w${i}`, 3) * 0.7) + Math.sin(t * 0.5 + i) * 12 * S;
    const y = h * (0.18 + hash(`${slug}:w${i}`, 9) * 0.42) + Math.cos(t * 0.4 + i) * 8 * S;
    const r = w * (0.26 + hash(`${slug}:w${i}`, 13) * 0.22) * bloom;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    ctx.globalAlpha = (isDark ? 0.10 : 0.16) * (0.45 + 0.55 * enter) * (0.9 + 0.1 * Math.sin(t * 1.1 + i));
    g.addColorStop(0, i === 0 ? accent : i === 1 ? pal.text : pal.ink);
    g.addColorStop(0.65, i === 0 ? accent : pal.text);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // Hills: 2-4 layered ridges, horizon set by the pack, slow parallax.
  const horizon = h * (0.36 + horizonMode * 0.12);
  const ridgeStep = h * 0.22 / ridgeCount;
  for (let layer = 0; layer < ridgeCount; layer++) {
    ctx.save();
    ctx.translate(
      Math.sin(t * 1.15 + layer * 0.7) * (14 + layer * 12) * S,
      (1 - enter) * h * 0.09 + (1 - exit) * -h * 0.025,
    );
    const y0 = horizon + layer * ridgeStep;
    ctx.beginPath();
    ctx.moveTo(-8 * S, h + 8 * S);
    ctx.lineTo(-8 * S, y0);
    for (let x = 0; x <= w; x += w / 24) {
      const n =
        Math.sin(x / w * 5.5 + layer * 1.7 + t * 0.05) * h * ridgeAmp +
        Math.sin(x / w * 11 + layer) * h * 0.018;
      ctx.lineTo(x, y0 + n);
    }
    ctx.lineTo(w + 8 * S, h + 8 * S);
    ctx.closePath();
    const layerAlpha = (0.22 + layer * 0.14) * (1 + 0.18 * Math.sin(t * 1.3 + layer * 1.7));
    ctx.globalAlpha = isDark ? 0.5 : clamp(layerAlpha, 0.08, 0.8);
    const darkTones = ["#241d18", "#2f241b", "#3a2b1f", "#453322"];
    ctx.fillStyle = layer === 0 ? accent : layer === ridgeCount - 1 ? pal.ink : pal.text;
    if (isDark) ctx.fillStyle = darkTones[layer % 4]!;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // The sun: present on two of three packs, small-high or large-low, with a
  // wet pigment edge. Its absence is a composition axis of its own.
  const sunP = easeInOutCubic(clamp((t - 0.12) / 0.6, 0, 1));
  const sx = w * (0.18 + hash(slug, 11) * 0.64) + Math.sin(t * 0.85) * 15 * S;
  const sy =
    sunMode === 2
      ? horizon - h * 0.055
      : h * (0.27 + hash(slug, 17) * 0.09) + Math.cos(t * 0.7) * 10 * S;
  const sr = (sunMode === 2 ? w * 0.13 : w * 0.07) * (0.5 + 0.5 * sunP);
  if (sunMode > 0) {
    ctx.globalAlpha = (isDark ? 0.85 : 0.7) * sunP;
    ctx.fillStyle = isUkiyoe ? "#e8d9b8" : accent;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.18 * sunP;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 1.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (isStained) {
    // Leading: dark curves, bright arches.
    ctx.fillStyle = "#120d0a";
    ctx.fillRect(0, 0, w, h);
    const cols = ["#7a1f1f", "#1f3d7a", "#c9a227", "#2c6b3a", "#6a2a6a"];
    const rng2 = RNG(seed ^ 0x51a3);
    for (let i = 0; i < 9; i++) {
      const x = (i / 9) * w;
      const bw = w / 9 - 6 * S;
      const bh = h * (0.42 + rng2() * 0.34);
      const y = h * 0.16 + rng2() * h * 0.12;
      ctx.fillStyle = cols[i % cols.length]!;
      ctx.beginPath();
      ctx.moveTo(x + 3 * S, y + bh);
      ctx.lineTo(x + 3 * S, y + bw * 0.5);
      ctx.quadraticCurveTo(x + bw * 0.5, y - bw * 0.2, x + bw - 3 * S, y + bw * 0.5);
      ctx.lineTo(x + bw - 3 * S, y + bh);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = "#0b0806";
    ctx.lineWidth = 7 * S;
    for (let i = 0; i <= 9; i++) {
      const x = (i / 9) * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, h * 0.16 * i);
      ctx.lineTo(w, h * 0.16 * i);
      ctx.stroke();
    }
  } else if (isCut) {
    // Papercut: hard red ridges with cream highlights and drop shadows.
    const cut = ["#8f1f1f", "#b33030", "#d34a3a"];
    for (let layer = 0; layer < 3; layer++) {
      const y0 = horizon - h * 0.02 + layer * h * 0.07;
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, y0 + 8 * S);
      for (let x = 0; x <= w; x += w / 16) {
        ctx.lineTo(x, y0 + 8 * S + Math.sin(x / w * 6 + layer * 2) * h * 0.035);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = cut[layer]!;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, y0);
      for (let x = 0; x <= w; x += w / 16) {
        ctx.lineTo(x, y0 + Math.sin(x / w * 6 + layer * 2) * h * 0.035);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (isShadow) {
    // Shadow puppet: amber screen, black silhouettes.
    ctx.fillStyle = "#e0a25c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,240,200,0.35)";
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#120c08";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.7);
    ctx.quadraticCurveTo(w * 0.3, h * 0.58, w * 0.55, h * 0.72);
    ctx.quadraticCurveTo(w * 0.8, h * 0.84, w, h * 0.7);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    // A bird on a reed.
    ctx.strokeStyle = "#120c08";
    ctx.lineWidth = 5 * S;
    ctx.beginPath();
    ctx.moveTo(w * 0.62, h * 0.72);
    ctx.quadraticCurveTo(w * 0.66, h * 0.6, w * 0.64, h * 0.52);
    ctx.stroke();
    ctx.fillStyle = "#120c08";
    ctx.beginPath();
    ctx.ellipse(w * 0.64, h * 0.5, w * 0.05, w * 0.028, -0.25, 0, Math.PI * 2);
    ctx.fill();
  } else if (isLantern) {
    // Paper lanterns: warm orbs over a dark room.
    ctx.fillStyle = "#17110c";
    ctx.fillRect(0, 0, w, h);
    const rng3 = RNG(seed ^ 0x1a17);
    for (let i = 0; i < 11; i++) {
      const x = w * (0.08 + rng3() * 0.84);
      const y = h * (0.1 + rng3() * 0.62);
      const r = w * (0.035 + rng3() * 0.055);
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
      glow.addColorStop(0, "rgba(255,190,110,0.55)");
      glow.addColorStop(0.4, "rgba(230,130,60,0.18)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - r * 3.4, y - r * 3.4, r * 6.8, r * 6.8);
      ctx.fillStyle = "#f0b36a";
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 1.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c46b2a";
      ctx.fillRect(x - r * 0.5, y - r * 1.16, r, 2 * S);
      ctx.fillRect(x - r * 0.5, y + r * 1.12, r, 2 * S);
    }
  } else if (isGilded) {
    // Illumination: deep blue leaf, gold stars and a gold rule.
    ctx.fillStyle = "#12224a";
    ctx.fillRect(0, 0, w, h);
    const rng4 = RNG(seed ^ 0x90d1);
    for (let i = 0; i < 70; i++) {
      const x = rng4() * w;
      const y = rng4() * h * 0.75;
      const r = (0.8 + rng4() * 2.4) * S;
      ctx.fillStyle = "rgba(218,178,80,0.85)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#d6b25a";
    ctx.lineWidth = 9 * S;
    ctx.strokeRect(w * 0.05, h * 0.04, w * 0.9, h * 0.92);
    ctx.lineWidth = 2 * S;
    ctx.strokeRect(w * 0.07, h * 0.055, w * 0.86, h * 0.89);
  } else if (isUkiyoe) {
    // Flat bands, a great wave and foam.
    ctx.fillStyle = "#dfd3b4";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#2c4f6b";
    ctx.fillRect(0, horizon, w, h - horizon);
    for (let i = 0; i < 5; i++) {
      ctx.strokeStyle = "rgba(240,235,215,0.5)";
      ctx.lineWidth = 3 * S;
      ctx.beginPath();
      ctx.arc(w * 0.18, h * 0.82, w * (0.2 + i * 0.09), Math.PI * 1.1, Math.PI * 1.85);
      ctx.stroke();
    }
    const rng5 = RNG(seed ^ 0x0ea5);
    ctx.fillStyle = "rgba(245,240,225,0.9)";
    for (let i = 0; i < 60; i++) {
      const a = rng5() * Math.PI * 2;
      const r = w * (0.08 + rng5() * 0.34);
      ctx.beginPath();
      ctx.arc(w * 0.18 + Math.cos(a) * r, h * 0.82 + Math.sin(a) * r * 0.4, (1 + rng5() * 2.4) * S, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cloud shadow and a light break: two broad bands drift across the sheet
  // through the hold. One reads on light paper, the other on dark grounds, so
  // the painting keeps a large-scale movement after the entrance.
  const cloudX = w * (((t * 0.14) % 1.4) - 0.2);
  const cloudW = w * 0.5;
  const cloudG = ctx.createLinearGradient(cloudX - cloudW / 2, 0, cloudX + cloudW / 2, 0);
  cloudG.addColorStop(0, "rgba(40,28,18,0)");
  cloudG.addColorStop(0.5, "rgba(40,28,18,0.10)");
  cloudG.addColorStop(1, "rgba(40,28,18,0)");
  ctx.fillStyle = cloudG;
  ctx.fillRect(cloudX - cloudW / 2, 0, cloudW, h);
  const breakX = cloudX - w * 0.32;
  const breakG = ctx.createLinearGradient(breakX - cloudW / 2, 0, breakX + cloudW / 2, 0);
  breakG.addColorStop(0, "rgba(255,240,210,0)");
  breakG.addColorStop(0.5, "rgba(255,240,210,0.09)");
  breakG.addColorStop(1, "rgba(255,240,210,0)");
  ctx.fillStyle = breakG;
  ctx.fillRect(breakX - cloudW / 2, 0, cloudW, h);

  // Brush strokes: short, opaque marks along the ridge line. They draw on
  // progressively, in reading order, so the surface is painted rather than
  // revealed.
  const drawP = easeInOutCubic(clamp((t - 0.18) / Math.max(0.9, duration * 0.4), 0, 1));
  const strokes = isImpasto ? 130 : isCrayon ? 110 : isSketch ? 60 : 78;
  const brush = RNG(seed ^ 0x2b7e);
  for (let i = 0; i < strokes; i++) {
    const x = brush() * w;
    const y = horizon - h * 0.12 + brush() * h * 0.34;
    const sp = clamp((drawP - (i / Math.max(1, strokes)) * 0.75) / 0.3, 0, 1);
    if (sp <= 0) continue;
    const len = (8 + brush() * 34) * S * sp;
    const ang = -0.5 + brush() * 1.0;
    ctx.globalAlpha = (0.08 + brush() * (isImpasto ? 0.34 : 0.2)) * sp;
    ctx.strokeStyle = i % 5 === 0 ? ink : i % 3 === 0 ? pal.text : accent;
    ctx.lineWidth = (isImpasto ? 5 : isCrayon ? 3.2 : 2.2) * S * (0.6 + brush() * 0.9);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(ang) * len * 0.5,
      y + Math.sin(ang) * len * 0.5 - 2 * S * sp,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
    );
    ctx.stroke();
    if (isImpasto) {
      ctx.globalAlpha = 0.18 * sp;
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = 1.2 * S;
      ctx.beginPath();
      ctx.moveTo(x, y - 1.5 * S);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len - 1.5 * S);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.lineCap = "butt";
  ctx.restore();

  // Paper tooth: fine grain and a few fibres.
  const grain = RNG(seed ^ (Math.floor(t * 10) % 9973));
  for (let i = 0; i < 2200; i++) {
    const g = grain() * 30;
    ctx.fillStyle = isDark
      ? `rgba(255,235,200,${(g / 255) * 0.05})`
      : `rgba(90,60,30,${(g / 255) * 0.05})`;
    ctx.fillRect(grain() * w, grain() * h, 1.3 * S, 1.3 * S);
  }
  for (let i = 0; i < 22; i++) {
    ctx.strokeStyle = isDark ? "rgba(255,235,200,0.04)" : "rgba(100,70,40,0.05)";
    ctx.lineWidth = 0.8 * S;
    const fx = grain() * w;
    const fy = grain() * h;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + 10 * S + grain() * 20 * S, fy + (grain() - 0.5) * 8 * S);
    ctx.stroke();
  }

  // Very soft vignette; the edge stays paper-bright.
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.4, w * 0.5, h * 0.48, w * 1.1);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, isDark ? `rgba(0,0,0,${vigMode ? 0.2 : 0.1})` : `rgba(60,40,20,${vigMode ? 0.14 : 0.06})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // Type: top-left, top-right, or bottom-left, with a hairline rule.
  const typeP = easeInOutCubic(clamp((t - 0.5) / 0.55, 0, 1));
  const titleX = titleMode === 1 ? w * 0.9 : w * 0.1;
  const titleY = titleMode === 2 ? h * 0.86 : h * 0.1;
  const titleInk = isDark || isGilded || isShadow ? "#f4ead6" : "#231a12";
  ctx.save();
  ctx.globalAlpha = artAlpha * typeP;
  ctx.translate((1 - typeP) * -14 * S, (1 - exit) * -12 * S);
  ctx.textAlign = titleMode === 1 ? "right" : "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = titleInk;
  ctx.font = `italic ${46 * S}px Georgia, serif`;
  const title = c.title.length > 28 ? c.title.slice(0, 27) + "…" : c.title;
  ctx.fillText(title, titleX, titleY);
  ctx.fillStyle = isDark || isGilded || isShadow ? "rgba(244,234,214,0.65)" : "rgba(35,26,18,0.65)";
  ctx.fillRect(titleX - (titleMode === 1 ? w * 0.2 : 0), titleY + 58 * S, w * 0.2 * typeP, 1.5 * S);
  if (c.line) {
    ctx.font = `${20 * S}px Georgia, serif`;
    const line = c.line.length > 46 ? c.line.slice(0, 45) + "…" : c.line;
    ctx.fillText(line, titleX, titleY + 70 * S);
  }
  ctx.restore();
}

registerMedium({
  id: "painting",
  draw,
});
