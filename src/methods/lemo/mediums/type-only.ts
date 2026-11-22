/**
 * src/methods/lemo/mediums/type-only.ts — medium "type-only".
 *
 * Draws text blocks on a treated background: the style's palette sets the
 * background and text colour, the house grain adds texture, and the house
 * tempo sets the hold duration. Pure in t: every frame at segment time t
 * looks the same, all scatter from seeded RNG/hash.
 *
 * The draw function is inlined into scene.js via Function.toString(), so it
 * may only reference its parameters and globals defined in scene.js
 * (RNG, hash, stylePalette, housePalette, houseGrain, houseTempo).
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

/** The draw function: pure in t. Every frame at segment time t looks the same. */
function draw(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, content: unknown, style: LemoPack | null): void {
  const c = content as TypeOnlyContent | undefined;
  if (!c) return;

  // Style palette: deterministic from slug; house palette as fallback.
  const pal = style ? stylePalette(style.slug) : housePalette();

  // Background: house palette base, tinted by the style's accent.
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  // Grain overlay: fine noise at low opacity, deterministic per frame.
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

  // Each text block fades in once and stays for the rest of the segment.
  // (The old version re-faded every house tempo, leaving the screen blank for
  // most of each cycle - a still taken at t=1 s or t=3 s showed only grain.)
  for (const [i, block] of c.blocks.entries()) {
    const enter = clamp((t - i * 0.25) / 0.45, 0, 1);
    if (enter <= 0) continue;

    ctx.save();
    ctx.globalAlpha = enter;
    ctx.translate(block.x, block.y);
    if (block.align === "center") ctx.textAlign = "center";
    else if (block.align === "right") ctx.textAlign = "right";
    else ctx.textAlign = "left";
    ctx.font = `bold ${block.size}px Georgia, serif`;
    ctx.fillStyle = block.color ?? pal.text;
    ctx.fillText(block.text, 0, 0);
    ctx.restore();
  }
}

registerMedium({
  id: "type-only",
  draw,
});
