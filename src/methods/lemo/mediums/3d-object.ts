/**
 * src/methods/lemo/mediums/3d-object.ts - medium "3d-object".
 *
 * An isometric diorama on a studio floor: extruded blocks, contact shadows,
 * a slow orbit and a depth-sorted painter's pass. Pack style changes the
 * material story: toy bricks get studs, glass gets translucency and
 * highlights, picture books get inked edges, Memphis gets confetti, game
 * shows get spotlight cones, pixel RPG gets a chunky outline, lowpoly gets a
 * water plane.
 *
 * Projection convention, used everywhere below:
 *   screenX = cx + (rx - rz) * 0.866 * unit
 *   screenY = cy - (y - (rx + rz) * 0.5) * unit
 * so +y is up the frame and +x/+z come towards the viewer.
 *
 * Full-bleed 9:16; every size scales with w / 1080. Pure in t and the slug.
 *
 * Inlined via Function.toString(): no local functions or arrows. The blocks
 * are sorted with a plain insertion sort so the draw needs no callback.
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface ObjectContent {
  title: string;
  label?: string;
  /** Boxes in a unit diorama; y is the centre of the box. */
  blocks: Array<{ x: number; y: number; z: number; w: number; h: number; d: number; tone: number }>;
  seed?: number;
}

function draw(
  ctx: CanvasRenderingContext2D,
  t: number,
  w: number,
  h: number,
  content: unknown,
  style: LemoPack | null,
): void {
  const c = content as ObjectContent | undefined;
  if (!c || !c.blocks || c.blocks.length === 0) return;

  const S = w / 1080;
  const pal = style ? stylePalette(style.slug) : housePalette();
  const slug = style ? style.slug : "";
  const h1 = style ? hash(slug) : 0.5;
  const seed = (c.seed ?? 1) >>> 0;

  const isToy = /brick-toy/.test(slug);
  const isGlass = /glass-product/.test(slug);
  const isBook = /picture-book|paper-popup/.test(slug);
  const isPixel = /pixel-rpg|microgame/.test(slug);
  const isMemphis = /memphis/.test(slug);
  const isGame = /game-show/.test(slug);
  const isIsland = /lowpoly|tilt-shift|hd-2d/.test(slug);
  const isCrayon = /crayon/.test(slug);

  // Studio background: a soft vertical wash, never a black frame.
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, pal.bg);
  bg.addColorStop(0.6, pal.bg);
  bg.addColorStop(1, pal.ink);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const spot = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.95);
  spot.addColorStop(0, "rgba(255,255,255,0.16)");
  spot.addColorStop(0.55, "rgba(255,255,255,0.07)");
  spot.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, w, h);

  // Camera: slow orbit, fixed centre, one unit size for the whole scene.
  const ang = 0.42 + t * 0.02;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const unit = Math.min(w * 0.42, h * 0.24);
  const cx = w * 0.5;
  const cy = h * 0.42;
  const floorY = -0.6;

  // Floor grid on the y = -0.6 plane: four lines each way, in world units.
  ctx.strokeStyle = "rgba(255,255,255,0.075)";
  ctx.lineWidth = 1 * S;
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.42;
    // x = a, z from -1.7 to 1.7
    const xa1 = a * ca - -1.7 * sa;
    const za1 = a * sa + -1.7 * ca;
    const xa2 = a * ca - 1.7 * sa;
    const za2 = a * sa + 1.7 * ca;
    ctx.beginPath();
    ctx.moveTo(
      cx + (xa1 - za1) * 0.866 * unit,
      cy - (floorY - (xa1 + za1) * 0.5) * unit,
    );
    ctx.lineTo(
      cx + (xa2 - za2) * 0.866 * unit,
      cy - (floorY - (xa2 + za2) * 0.5) * unit,
    );
    ctx.stroke();
    // z = a, x from -1.7 to 1.7
    const xb1 = -1.7 * ca - a * sa;
    const zb1 = -1.7 * sa + a * ca;
    const xb2 = 1.7 * ca - a * sa;
    const zb2 = 1.7 * sa + a * ca;
    ctx.beginPath();
    ctx.moveTo(
      cx + (xb1 - zb1) * 0.866 * unit,
      cy - (floorY - (xb1 + zb1) * 0.5) * unit,
    );
    ctx.lineTo(
      cx + (xb2 - zb2) * 0.866 * unit,
      cy - (floorY - (xb2 + zb2) * 0.5) * unit,
    );
    ctx.stroke();
  }

  // Depth sort: rotated x + z, ascending (far to near).
  const order: number[] = [];
  for (let i = 0; i < c.blocks.length; i++) order.push(i);
  for (let i = 1; i < order.length; i++) {
    const k = order[i]!;
    const bk = c.blocks[k]!;
    const dk = bk.x * ca + bk.z * sa;
    let j = i - 1;
    while (j >= 0) {
      const bj = c.blocks[order[j]!]!;
      if (bj.x * ca + bj.z * sa <= dk) break;
      order[j + 1] = order[j]!;
      j--;
    }
    order[j + 1] = k;
  }

  // Pass 1: every contact shadow on the floor, so no shadow lands on a body.
  for (const idx of order) {
    const b = c.blocks[idx]!;
    const rx = b.x * ca - b.z * sa;
    const rz = b.x * sa + b.z * ca;
    const baseX = cx + (rx - rz) * 0.866 * unit;
    const baseY = cy - (b.y - b.h / 2 - (rx + rz) * 0.5) * unit;
    const shadow = ctx.createRadialGradient(baseX, baseY, 0, baseX, baseY, b.w * unit * 0.95);
    shadow.addColorStop(0, "rgba(0,0,0,0.55)");
    shadow.addColorStop(0.45, "rgba(0,0,0,0.3)");
    shadow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(baseX, baseY + 3 * S, b.w * unit * 0.95, b.w * unit * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pass 2: bodies, far to near. Each body is one material shaded by face.
  for (const idx of order) {
    const b = c.blocks[idx]!;
    const hw = b.w / 2;
    const hh = b.h / 2;
    const hd = b.d / 2;

    // Projected corners, bit 0 = +x, bit 1 = +z, bit 2 = +y.
    const px: number[] = [];
    const py: number[] = [];
    for (let corner = 0; corner < 8; corner++) {
      const lx = b.x + (corner & 1 ? hw : -hw);
      const lz = b.z + (corner & 2 ? hd : -hd);
      const ly = corner & 4 ? hh : -hh;
      const arx = lx * ca - lz * sa;
      const arz = lx * sa + lz * ca;
      px.push(cx + (arx - arz) * 0.866 * unit);
      py.push(cy - (b.y + ly - (arx + arz) * 0.5) * unit);
    }
    // Corner ids: 0(-x,-z,-y) 1(+x,-z,-y) 2(-x,+z,-y) 3(+x,+z,-y)
    //             4(-x,-z,+y) 5(+x,-z,+y) 6(-x,+z,+y) 7(+x,+z,+y)
    const tone = b.tone % 3;
    const material = tone === 0 ? pal.accent : tone === 1 ? pal.text : pal.ink;

    ctx.globalAlpha = isGlass ? 0.6 : isCrayon ? 0.94 : 1;
    // Only the three camera-facing faces are drawn: x = +hw, z = +hd, y = +hh.
    // Left face (x = +hw): 1,5,7,3
    ctx.fillStyle = material;
    ctx.beginPath();
    ctx.moveTo(px[1]!, py[1]!);
    ctx.lineTo(px[5]!, py[5]!);
    ctx.lineTo(px[7]!, py[7]!);
    ctx.lineTo(px[3]!, py[3]!);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.20)";
    ctx.fill();
    // Right face (z = +hd): 2,3,7,6
    ctx.fillStyle = material;
    ctx.beginPath();
    ctx.moveTo(px[2]!, py[2]!);
    ctx.lineTo(px[3]!, py[3]!);
    ctx.lineTo(px[7]!, py[7]!);
    ctx.lineTo(px[6]!, py[6]!);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.38)";
    ctx.fill();
    // Top face (y = +hh): 4,5,7,6
    ctx.fillStyle = material;
    ctx.globalAlpha = isGlass ? 0.7 : isCrayon ? 0.94 : 1;
    ctx.beginPath();
    ctx.moveTo(px[4]!, py[4]!);
    ctx.lineTo(px[5]!, py[5]!);
    ctx.lineTo(px[7]!, py[7]!);
    ctx.lineTo(px[6]!, py[6]!);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    // A hairline edge keeps adjacent tones from melting together.
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1 * S;
    ctx.stroke();

    if (isBook) {
      ctx.strokeStyle = "rgba(25,18,12,0.55)";
      ctx.lineWidth = 2 * S;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath();
      ctx.moveTo(px[4]!, py[4]!);
      ctx.lineTo(px[7]!, py[7]!);
      ctx.stroke();
    }
    if (isGlass) {
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 2 * S;
      ctx.beginPath();
      ctx.moveTo(px[4]!, py[4]!);
      ctx.lineTo(px[5]!, py[5]!);
      ctx.stroke();
    }
    if (isToy) {
      // Four studs, placed by bilinear interpolation across the top face.
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      for (let s = 0; s < 4; s++) {
        const u = s === 0 || s === 3 ? 0.28 : 0.72;
        const v = s < 2 ? 0.28 : 0.72;
        const ex = lerp(px[4]!, px[5]!, u);
        const ey = lerp(py[4]!, py[5]!, u);
        const fx = lerp(px[6]!, px[7]!, u);
        const fy = lerp(py[6]!, py[7]!, u);
        ctx.beginPath();
        ctx.arc(lerp(ex, fx, v), lerp(ey, fy, v), Math.max(1.5 * S, Math.min(11 * S, b.w * unit * 0.11)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (isPixel) {
      // Chunky outline on the three visible faces, so the block reads as a box.
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.lineWidth = 3 * S;
      ctx.beginPath();
      ctx.moveTo(px[4]!, py[4]!);
      ctx.lineTo(px[5]!, py[5]!);
      ctx.lineTo(px[7]!, py[7]!);
      ctx.lineTo(px[6]!, py[6]!);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px[1]!, py[1]!);
      ctx.lineTo(px[5]!, py[5]!);
      ctx.lineTo(px[7]!, py[7]!);
      ctx.lineTo(px[3]!, py[3]!);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px[2]!, py[2]!);
      ctx.lineTo(px[3]!, py[3]!);
      ctx.lineTo(px[7]!, py[7]!);
      ctx.lineTo(px[6]!, py[6]!);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Memphis confetti and game-show light cones sit around the diorama.
  if (isMemphis) {
    const rng = RNG(seed ^ 0x3e11);
    for (let i = 0; i < 26; i++) {
      const x = rng() * w;
      const y = rng() * h * 0.8;
      const r = (3 + rng() * 7) * S;
      ctx.fillStyle = [pal.accent, pal.text, "#ff6b6b", "#4ecdc4"][i % 4]!;
      if (i % 3 === 0) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, r * 1.6, r * 0.8);
      }
    }
  }
  if (isGame) {
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 3; i++) {
      const x = w * (0.2 + i * 0.3);
      const cone = ctx.createLinearGradient(x, 0, x, h * 0.72);
      cone.addColorStop(0, "rgba(255,220,150,0.18)");
      cone.addColorStop(1, "rgba(255,220,150,0)");
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x - w * 0.09, h * 0.72);
      ctx.lineTo(x + w * 0.09, h * 0.72);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }
  if (isIsland) {
    const water = ctx.createLinearGradient(0, h * 0.56, 0, h);
    water.addColorStop(0, "rgba(80,150,180,0.20)");
    water.addColorStop(1, "rgba(20,60,90,0.32)");
    ctx.fillStyle = water;
    ctx.fillRect(0, h * 0.56, w, h * 0.44);
  }

  // Grain: very light, so the flat faces stay clean.
  const grain = RNG(seed ^ (Math.floor(t * 10) % 9967));
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = `rgba(255,255,255,${((grain() * 16) / 255) * 0.05})`;
    ctx.fillRect(grain() * w, grain() * h, 1.2 * S, 1.2 * S);
  }

  // Type.
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = pal.text;
  ctx.font = `${48 * S}px Georgia, serif`;
  const title = c.title.length > 28 ? c.title.slice(0, 27) + "…" : c.title;
  ctx.fillText(title, w * 0.08, h * 0.08);
  if (c.label) {
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = `${20 * S}px monospace`;
    ctx.fillText(c.label.toUpperCase(), w * 0.08, h * 0.08 + 60 * S);
  }
  ctx.fillStyle = `rgba(0,0,0,${0.02 + h1 * 0.02})`;
  ctx.fillRect(0, 0, w, h);
}

registerMedium({
  id: "3d-object",
  draw,
});
