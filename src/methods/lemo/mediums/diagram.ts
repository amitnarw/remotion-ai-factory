/**
 * src/methods/lemo/mediums/diagram.ts — medium "diagram".
 *
 * Draws a node-edge diagram: nodes appear one at a time, edges connect them.
 * Pure in t, deterministic scatter from seeded RNG/hash. The draw function
 * is inlined into scene.js and may only reference its parameters and scene.js
 * globals.
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface DiagramContent {
  nodes: Array<{ id: string; x: number; y: number; label?: string }>;
  edges: Array<{ from: string; to: string }>;
  title?: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function draw(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, content: unknown, style: LemoPack | null): void {
  const c = content as DiagramContent | undefined;
  if (!c || c.nodes.length === 0) return;

  const pal = style ? stylePalette(style.slug) : housePalette();

  // Background.
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  // Grain.
  const rng = RNG(0x4a3a2e ^ (Math.floor(t * 10) % 1000));
  for (let i = 0; i < 300; i++) {
    const g = rng() * 14;
    ctx.fillStyle = `rgba(255,255,255,${g / 255 * 0.05})`;
    ctx.fillRect(rng() * w, rng() * h, 1, 1);
  }

  // Index nodes by id.
  const byId = new Map<string, { x: number; y: number }>();
  for (const n of c.nodes) byId.set(n.id, { x: n.x, y: n.y });

  // Animate nodes appearing: each node fades in over 0.5s, spaced 0.3s apart.
  const hold = houseTempo();
  const phase = t % hold;
  const nodeInterval = 0.3;
  const nVisible = Math.min(c.nodes.length, Math.floor(phase / nodeInterval) + 1);

  // Draw edges first (behind nodes).
  ctx.strokeStyle = `rgba(255,255,255,0.15)`;
  ctx.lineWidth = 1.5;
  for (const e of c.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
    ctx.stroke();
  }

  // Draw nodes.
  for (let i = 0; i < nVisible; i++) {
    const n = c.nodes[i];
    const nodeProgress = clamp((phase - i * nodeInterval) / 0.5, 0, 1);
    const alpha = nodeProgress;
    if (alpha <= 0) continue;

    const x = n.x * w;
    const y = n.y * h;
    const radius = 14 * alpha;

    // Node circle.
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Node label.
    if (n.label && radius > 8) {
      ctx.fillStyle = pal.bg;
      ctx.font = `bold 14px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(n.label, x, y);
    }
  }

  // Title.
  if (c.title) {
    ctx.fillStyle = pal.text;
    ctx.font = `bold 24px Georgia, serif`;
    ctx.textAlign = "left";
    ctx.fillText(c.title, w * 0.08, h * 0.08);
  }
}

registerMedium({
  id: "diagram",
  draw,
});
