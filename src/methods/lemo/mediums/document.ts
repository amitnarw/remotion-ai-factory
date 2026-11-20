/**
 * src/methods/lemo/mediums/document.ts — medium "document".
 *
 * Draws document items on a light-table surface: each item has a title,
 * body text and a polaroid-style card that drifts into place. Pure in t,
 * deterministic scatter from seeded RNG/hash. The draw function is inlined
 * into scene.js and may only reference its parameters and scene.js globals.
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface DocumentContent {
  items: Array<{ title: string; body: string; x: number; y: number; w: number; h: number }>;
  title?: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function draw(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, content: unknown, style: LemoPack | null): void {
  const c = content as DocumentContent | undefined;
  if (!c || c.items.length === 0) return;

  const pal = style ? stylePalette(style.slug) : housePalette();

  // Background: light-table cream.
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  // Grain: paper tooth.
  const rng = RNG(0x1a1410 ^ (Math.floor(t * 10) % 1000));
  for (let i = 0; i < 500; i++) {
    const g = rng() * 18;
    ctx.fillStyle = `rgba(255,255,255,${g / 255 * 0.04})`;
    ctx.fillRect(rng() * w, rng() * h, 1, 1);
  }

  const hold = houseTempo();
  const phase = t % hold;
  const cardInterval = 0.4;
  const nVisible = Math.min(c.items.length, Math.floor(phase / cardInterval) + 1);

  for (let i = 0; i < nVisible; i++) {
    const item = c.items[i];
    const cardProgress = clamp((phase - i * cardInterval) / 0.6, 0, 1);
    const alpha = cardProgress;
    if (alpha <= 0) continue;

    const cx = item.x * w;
    const cy = item.y * h;
    const cw = item.w * w;
    const ch = item.h * h;
    const drift = Math.sin(t * 0.5 + i) * 4 * (1 - alpha);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx + drift, cy);

    // Card shadow.
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(6, 6, cw, ch);

    // Card face (polaroid white).
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw, ch);

    // Title.
    ctx.fillStyle = pal.ink;
    ctx.font = `bold 16px Georgia, serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(item.title, 10, 10);

    // Body.
    ctx.fillStyle = pal.ink;
    ctx.font = `12px Georgia, serif`;
    const lines = Math.floor((ch - 30) / 16);
    const body = item.body;
    let charIdx = 0;
    for (let li = 0; li < lines && charIdx < body.length; li++) {
      const line = body.slice(charIdx, charIdx + Math.floor(cw / 7));
      ctx.fillText(line, 10, 30 + li * 16);
      charIdx += line.length;
    }

    ctx.restore();
  }

  // Title.
  if (c.title) {
    ctx.fillStyle = pal.text;
    ctx.font = `bold 26px Georgia, serif`;
    ctx.textAlign = "left";
    ctx.fillText(c.title, w * 0.08, h * 0.06);
  }
}

registerMedium({
  id: "document",
  draw,
});
