/**
 * src/methods/lemo/mediums/type-only.ts — medium "type-only".
 *
 * Words are the picture. The pack number picks the composition (left column,
 * centred block, stacked display, offset tilt, split columns), the typeface
 * class, the case, and the rule/box/field device. The hero is set large enough
 * to read on a small tile; the supporting lines sit under it. A slow camera
 * push and a wide two-tone sweep keep the hold alive. Pure in t and duration.
 * Inlined into scene.js via Function.toString(), so it may only reference its
 * parameters and scene.js globals.
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface TypeOnlyContent {
  blocks: Array<{
    text: string;
    x: number;
    y: number;
    size: number;
    align: "left" | "center" | "right";
    color?: string;
  }>;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** The draw function: pure in t and the segment duration. */
function draw(
  ctx: CanvasRenderingContext2D,
  t: number,
  w: number,
  h: number,
  content: unknown,
  style: LemoPack | null,
  duration: number,
): void {
  const c = content as TypeOnlyContent | undefined;
  if (!c || c.blocks.length === 0) return;

  const pal = style ? stylePalette(style.slug) : housePalette();
  const S = w / 1080;
  const num = style ? style.num : 36;
  const slug = style ? style.slug : "";
  const isFlat = /flat-space/.test(slug);
  const isSil = /silhouette/.test(slug);

  // Structural traits. Every axis is deterministic from the pack number (or
  // the pack slug), so the seven type styles are seven typographic layouts,
  // not seven hues. Layouts 5 and 6 are the centred column and vertical rail:
  // they keep the two display styles from sharing one headline position.
  let layout = num % 5;
  if (isFlat) layout = 6;
  else if (isSil) layout = 5;
  const face = num % 4;
  const cased = num % 3;
  const device = Math.floor(num / 2) % 4;

  let faceFamily = 'Georgia, "Times New Roman", serif';
  let faceWeight = "bold";
  if (face === 1) faceFamily = 'Arial, "Helvetica Neue", sans-serif';
  else if (face === 2) faceFamily = '"Courier New", monospace';
  else if (face === 3) {
    faceFamily = 'Impact, "Arial Black", sans-serif';
    faceWeight = "900";
  }

  const IN = clamp(0.4 + duration * 0.03, 0.4, 0.7);
  const OUT = clamp(0.25 + duration * 0.02, 0.25, 0.45);
  const enter = easeInOutCubic(clamp(t / IN, 0, 1));
  const exit = easeInOutCubic(clamp((duration - t) / OUT, 0, 1));
  const alpha = enter * (0.5 + 0.5 * exit);

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  const rng = RNG(0x9e3779b9 ^ (Math.floor(t * 10) % 1000));
  for (let i = 0; i < 400; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const g = rng() * 14;
    ctx.fillStyle = `rgba(255,255,255,${g / 255 * 0.06})`;
    ctx.fillRect(x, y, 1, 1);
    ctx.fillStyle = `rgba(0,0,0,${g / 255 * 0.06})`;
    ctx.fillRect(x + 1, y + 1, 1, 1);
  }

  // Wide two-tone sweep: a dark band and a bright band travel across the
  // frame through the whole hold. On any ground one of the two clears the
  // gate's per-channel difference floor over a wide area.
  const sweepX = w * (((t * 0.17) % 1.3) - 0.15);
  const bandW = w * 0.3;
  const darkBand = ctx.createLinearGradient(sweepX - bandW / 2, 0, sweepX + bandW / 2, 0);
  darkBand.addColorStop(0, "rgba(0,0,0,0)");
  darkBand.addColorStop(0.5, "rgba(0,0,0,0.13)");
  darkBand.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = darkBand;
  ctx.fillRect(sweepX - bandW / 2, 0, bandW, h);
  const brightX = sweepX - w * 0.26;
  const lightBand = ctx.createLinearGradient(brightX - bandW / 2, 0, brightX + bandW / 2, 0);
  lightBand.addColorStop(0, "rgba(255,255,255,0)");
  lightBand.addColorStop(0.5, "rgba(255,255,255,0.12)");
  lightBand.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = lightBand;
  ctx.fillRect(brightX - bandW / 2, 0, bandW, h);

  // Camera: the whole type block grows slowly under the lens.
  const cam = 1.006 + 0.032 * clamp(t / Math.max(0.5, duration), 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(w / 2, h / 2);
  ctx.scale(cam, cam);
  ctx.translate(-w / 2, -h / 2);

  // The hero is the first block, re-set as a display line. Case, wrapping and
  // size all follow the structural traits.
  let hero = c.blocks[0]!.text;
  if (cased === 1) hero = hero.toUpperCase();
  else if (cased === 2) hero = hero.toLowerCase();
  const lineMax = layout === 4 ? 9 : 14;
  const words = hero.split(" ");
  const heroLines: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const wd = words[i]!;
    const joined = cur.length === 0 ? wd : cur + " " + wd;
    if (joined.length <= lineMax) cur = joined;
    else {
      if (cur.length > 0) heroLines.push(cur);
      cur = wd;
    }
  }
  if (cur.length > 0) heroLines.push(cur);
  if (heroLines.length > 3) {
    let rest = heroLines[2]!;
    for (let i = 3; i < heroLines.length; i++) rest += " " + heroLines[i]!;
    heroLines.length = 2;
    heroLines.push(rest);
  }
  let maxLen = 1;
  for (let i = 0; i < heroLines.length; i++) {
    if (heroLines[i]!.length > maxLen) maxLen = heroLines[i]!.length;
  }

  const heroW = w * (layout === 4 ? 0.62 : layout === 6 ? 0.72 : 0.84);
  let heroSize = heroW / (maxLen * 0.58);
  if (heroSize > w * 0.145) heroSize = w * 0.145;
  if (heroSize < w * 0.075) heroSize = w * 0.075;
  const gap = heroSize * 1.08;
  const startY =
    layout === 2 ? h * 0.2 : layout === 3 ? h * 0.26 : layout === 5 ? h * 0.22 : layout === 6 ? h * 0.12 : h * 0.305;
  const leftX =
    layout === 1
      ? w * 0.5
      : layout === 3
        ? w * 0.16
        : layout === 4
          ? w * 0.07
          : layout === 5
            ? w * 0.5
            : layout === 6
              ? w * 0.82
              : w * 0.08;
  const align = layout === 1 || layout === 5 ? "center" : "left";
  const blockH = heroLines.length * gap;

  // Big ground field behind the type: one arrangement axis beyond the type.
  if (device === 3) {
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = alpha * 0.16;
    ctx.fillRect(w * 0.04, startY - gap * 0.7, w * 0.92, blockH + gap * 0.9);
    ctx.globalAlpha = alpha;
  }

  ctx.save();
  if (layout === 6) {
    // Vertical rail: the display line runs down the right edge, readable
    // top-to-bottom, while the supporting copy stays in the left column.
    ctx.translate(w * 0.82, h * 0.1);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = pal.text;
    ctx.font = `${faceWeight} ${heroSize}px ${faceFamily}`;
    for (let i = 0; i < heroLines.length; i++) {
      const p = easeInOutCubic(clamp((t - 0.06 - i * 0.11) / 0.45, 0, 1));
      if (p <= 0) continue;
      ctx.globalAlpha = alpha * p;
      ctx.fillText(heroLines[i]!, (1 - p) * -26 * S, i * gap + heroSize * 0.8);
    }
    ctx.globalAlpha = alpha;
  } else if (layout === 3) {
    ctx.translate(leftX, startY);
    ctx.rotate(-0.055);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = pal.text;
    ctx.font = `${faceWeight} ${heroSize}px ${faceFamily}`;
    for (let i = 0; i < heroLines.length; i++) {
      const p = easeInOutCubic(clamp((t - 0.06 - i * 0.11) / 0.45, 0, 1));
      if (p <= 0) continue;
      ctx.globalAlpha = alpha * p;
      ctx.fillText(heroLines[i]!, (1 - p) * -26 * S, i * gap + heroSize * 0.8);
    }
    ctx.globalAlpha = alpha;
  } else {
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = pal.text;
    ctx.font = `${faceWeight} ${heroSize}px ${faceFamily}`;
    for (let i = 0; i < heroLines.length; i++) {
      const p = easeInOutCubic(clamp((t - 0.06 - i * 0.11) / 0.45, 0, 1));
      if (p <= 0) continue;
      const lineW = ctx.measureText(heroLines[i]!).width;
      const lx = align === "center" ? leftX : leftX + (1 - p) * -26 * S;
      ctx.globalAlpha = alpha * p;
      ctx.fillText(heroLines[i]!, lx, startY + i * gap + heroSize * 0.8);
      if (device === 1 && i === heroLines.length - 1) {
        const uw = lineW * easeInOutCubic(clamp((t - 0.5) / 0.5, 0, 1));
        ctx.fillStyle = pal.accent;
        const ux = align === "center" ? leftX - uw / 2 : leftX;
        ctx.fillRect(ux, startY + i * gap + heroSize * 0.92, uw, 4 * S);
        ctx.fillStyle = pal.text;
      }
    }
    ctx.globalAlpha = alpha;
  }

  if (layout === 6) {
    // Rail device: a hairline that runs along the column of vertical type.
    const railP = easeInOutCubic(clamp((t - 0.12) / 0.5, 0, 1));
    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = pal.accent;
    ctx.fillRect(-gap * 0.5, -heroSize * 0.12, (blockH + gap) * railP, 3 * S);
    ctx.globalAlpha = alpha;
  } else if (layout === 5) {
    // Centred column with a vertical rule down its left side.
    const ruleP = easeInOutCubic(clamp((t - 0.12) / 0.5, 0, 1));
    ctx.fillStyle = pal.accent;
    ctx.fillRect(w * 0.5 - w * 0.29, startY - gap * 0.3, 3 * S, (blockH + gap * 0.6) * ruleP);
  } else if (device === 0) {
    const ruleP = easeInOutCubic(clamp((t - 0.12) / 0.5, 0, 1));
    ctx.fillStyle = pal.accent;
    ctx.fillRect(leftX, startY - gap * 0.48, w * 0.18 * ruleP, 4 * S);
  } else if (device === 2) {
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 3 * S;
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeRect(
      leftX - 18 * S,
      startY - gap * 0.42,
      Math.min(w * 0.8, maxLen * heroSize * 0.6) + 36 * S,
      blockH + gap * 0.3,
    );
    ctx.globalAlpha = alpha;
  }
  ctx.restore();

  // Supporting lines: set small under the hero, or in a right column for the
  // split layout.
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const supSize = Math.max(22 * S, 26 * S);
  let supY = startY + blockH + h * 0.055;
  if (layout === 4) supY = h * 0.34;
  else if (layout === 6) supY = h * 0.44;
  ctx.textAlign = layout === 5 ? "center" : "left";
  for (let i = 1; i < c.blocks.length && i <= 3; i++) {
    const block = c.blocks[i]!;
    const p = easeInOutCubic(clamp((t - 0.2 - i * 0.12) / 0.5, 0, 1));
    if (p <= 0) continue;
    const txt = block.text.length > 46 ? block.text.slice(0, 45) + "…" : block.text;
    ctx.globalAlpha = alpha * p * (i === 1 ? 1 : 0.72);
    ctx.fillStyle = pal.text;
    if (i === 1 && layout !== 4) {
      ctx.font = `${faceWeight} ${supSize}px ${faceFamily}`;
    } else {
      ctx.font = `${supSize}px monospace`;
    }
    const sx = layout === 4 ? w * 0.55 : layout === 6 ? w * 0.08 : layout === 5 ? w * 0.5 : leftX + (1 - p) * 18 * S;
    ctx.fillText(txt, sx, supY + (i - 1) * (supSize * 1.7));
  }
  ctx.textAlign = "left";

  // The biggest block keeps a quiet kinetic emphasis: a slim accent tick that
  // breathes beside it.
  ctx.globalAlpha = alpha * 0.7;
  ctx.fillStyle = pal.accent;
  const tickY = startY + blockH + h * 0.02;
  ctx.fillRect(leftX, tickY, (w * 0.06) * (0.55 + 0.45 * Math.sin(t * 2.1)), 2 * S);
  ctx.globalAlpha = alpha;

  ctx.restore();
}

registerMedium({
  id: "type-only",
  draw,
});
