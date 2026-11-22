/**
 * src/methods/lemo/mediums/3d-object.ts - medium "3d-object".
 *
 * An isometric diorama on a studio floor: extruded blocks, contact shadows,
 * a slow orbit and a depth-sorted painter's pass. The pack number picks the
 * arrangement (row / cluster / stack / ring), the block count (3-6), the
 * camera angle, the lighting (spot / soft / rim), the floor (none / grid /
 * water) and the title anchor. Materials still follow the style slug (studs,
 * glass, inked book edges, pixel outlines, crayon).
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
  duration: number,
): void {
  const c = content as ObjectContent | undefined;
  if (!c || !c.blocks || c.blocks.length === 0) return;

  const S = w / 1080;
  const pal = style ? stylePalette(style.slug) : housePalette();
  const slug = style ? style.slug : "";
  const h1 = style ? hash(slug) : 0.5;
  const seed = (c.seed ?? 1) >>> 0;
  const num = style ? style.num : 58;

  // Structural traits.
  const arrange = num % 4;
  const count = 3 + (num % 4);
  const camMode = Math.floor(num / 3) % 3;
  const lightMode = Math.floor(num / 2) % 3;
  const floorMode = num % 3;
  const titleMode = Math.floor(num / 3) % 3;

  const IN = clamp(0.42 + duration * 0.03, 0.4, 0.7);
  const OUT = clamp(0.26 + duration * 0.02, 0.25, 0.45);
  const enter = easeInOutCubic(clamp(t / IN, 0, 1));
  const exit = easeInOutCubic(clamp((duration - t) / OUT, 0, 1));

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

  if (lightMode === 0) {
    const spot = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.95);
    spot.addColorStop(0, "rgba(255,255,255,0.16)");
    spot.addColorStop(0.55, "rgba(255,255,255,0.07)");
    spot.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);
  } else if (lightMode === 1) {
    const soft = ctx.createLinearGradient(0, 0, w, h);
    soft.addColorStop(0, "rgba(255,255,255,0.11)");
    soft.addColorStop(0.5, "rgba(255,255,255,0.03)");
    soft.addColorStop(1, "rgba(0,0,0,0.12)");
    ctx.fillStyle = soft;
    ctx.fillRect(0, 0, w, h);
  } else {
    const rim = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.18, w * 0.5, h * 0.45, w * 0.95);
    rim.addColorStop(0, "rgba(0,0,0,0.16)");
    rim.addColorStop(0.62, "rgba(0,0,0,0.02)");
    rim.addColorStop(1, "rgba(255,255,255,0.2)");
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, w, h);
  }

  // Camera: orbit plus a small float, with the angle nudged by the pack.
  const ang = 0.34 + camMode * 0.12 + t * 0.11;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const unit = Math.min(w * 0.4, h * 0.23) * lerp(0.9, 1, enter) * lerp(0.97, 1, exit);
  const cx = w * 0.5 + Math.sin(t * 0.33) * 6 * S;
  const cy = h * (camMode === 2 ? 0.36 : camMode === 1 ? 0.47 : 0.42) + Math.cos(t * 0.27) * 4 * S + (1 - exit) * h * 0.015;
  const floorY = -0.62;
  const blockAlpha = enter * (0.55 + 0.45 * exit);

  // Derive the block set: count, arrangement and dimensions.
  const bx: number[] = [];
  const by: number[] = [];
  const bz: number[] = [];
  const bw: number[] = [];
  const bh: number[] = [];
  const bd: number[] = [];
  const bt: number[] = [];
  for (let i = 0; i < count; i++) {
    const src = c.blocks[i % c.blocks.length]!;
    let nx = 0;
    let nz = 0;
    let ny = 0;
    if (arrange === 0) {
      nx = (i - (count - 1) / 2) * 0.62;
      nz = 0;
    } else if (arrange === 1) {
      const gridX = [-0.48, 0.48, -0.36, 0.36, -0.56, 0.56];
      const gridZ = [-0.34, -0.34, 0.42, 0.42, 0.08, 0.08];
      nx = gridX[i % 6]!;
      nz = gridZ[i % 6]!;
    } else if (arrange === 2) {
      nx = 0;
      nz = 0;
      ny = i * 0.6;
    } else {
      const ra = (i / count) * Math.PI * 2 + 0.4;
      nx = Math.cos(ra) * 0.78;
      nz = Math.sin(ra) * 0.78;
    }
    const nw = src.w * (arrange === 2 ? 0.94 : 1);
    const nh = src.h * (0.85 + (i % 3) * 0.12);
    const nd = src.d * (arrange === 2 ? 0.94 : 1);
    bw.push(nw);
    bh.push(nh);
    bd.push(nd);
    bx.push(nx);
    by.push(floorY + nh / 2 + ny);
    bz.push(nz);
    bt.push(src.tone);
  }

  // Floor grid on the y = floorY plane, if this style keeps one.
  if (floorMode > 0) {
    ctx.strokeStyle = floorMode === 2 ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.075)";
    ctx.lineWidth = 1 * S;
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.42;
      const xa1 = a * ca - -1.7 * sa;
      const za1 = a * sa + -1.7 * ca;
      const xa2 = a * ca - 1.7 * sa;
      const za2 = a * sa + 1.7 * ca;
      ctx.beginPath();
      ctx.moveTo(cx + (xa1 - za1) * 0.866 * unit, cy - (floorY - (xa1 + za1) * 0.5) * unit);
      ctx.lineTo(cx + (xa2 - za2) * 0.866 * unit, cy - (floorY - (xa2 + za2) * 0.5) * unit);
      ctx.stroke();
      const xb1 = -1.7 * ca - a * sa;
      const zb1 = -1.7 * sa + a * ca;
      const xb2 = 1.7 * ca - a * sa;
      const zb2 = 1.7 * sa + a * ca;
      ctx.beginPath();
      ctx.moveTo(cx + (xb1 - zb1) * 0.866 * unit, cy - (floorY - (xb1 + zb1) * 0.5) * unit);
      ctx.lineTo(cx + (xb2 - zb2) * 0.866 * unit, cy - (floorY - (xb2 + zb2) * 0.5) * unit);
      ctx.stroke();
    }
  }

  // Depth sort: rotated x + z, ascending (far to near).
  const order: number[] = [];
  for (let i = 0; i < count; i++) order.push(i);
  for (let i = 1; i < order.length; i++) {
    const k = order[i]!;
    const dk = bx[k]! * ca + bz[k]! * sa;
    let j = i - 1;
    while (j >= 0) {
      if (bx[order[j]!]! * ca + bz[order[j]!]! * sa <= dk) break;
      order[j + 1] = order[j]!;
      j--;
    }
    order[j + 1] = k;
  }

  // Pass 1: contact shadows on the floor.
  for (const idx of order) {
    const bp = easeInOutCubic(clamp((t - 0.08 - idx * 0.1) / 0.55, 0, 1));
    if (bp <= 0) continue;
    const rx = bx[idx]! * ca - bz[idx]! * sa;
    const rz = bx[idx]! * sa + bz[idx]! * ca;
    const baseX = cx + (rx - rz) * 0.866 * unit;
    const baseY = cy - (floorY - (rx + rz) * 0.5) * unit;
    const shadow = ctx.createRadialGradient(baseX, baseY, 0, baseX, baseY, bw[idx]! * unit * 0.95);
    shadow.addColorStop(0, "rgba(0,0,0,0.55)");
    shadow.addColorStop(0.45, "rgba(0,0,0,0.3)");
    shadow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = blockAlpha * bp;
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(
      baseX,
      baseY + 3 * S,
      bw[idx]! * unit * 0.95 * (0.7 + 0.3 * bp),
      bw[idx]! * unit * 0.34 * (0.7 + 0.3 * bp),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Pass 2: bodies, far to near. Each body is one material shaded by face.
  for (const idx of order) {
    const bp = easeInOutCubic(clamp((t - 0.08 - idx * 0.1) / 0.55, 0, 1));
    if (bp <= 0) continue;
    const byy = by[idx]! + (1 - bp) * 1.0 + Math.sin(t * 0.9 + idx) * 0.012;
    const fa = blockAlpha * bp;
    const hw = bw[idx]! / 2;
    const hh = bh[idx]! / 2;
    const hd = bd[idx]! / 2;

    // Projected corners, bit 0 = +x, bit 1 = +z, bit 2 = +y.
    const px: number[] = [];
    const py: number[] = [];
    for (let corner = 0; corner < 8; corner++) {
      const lx = bx[idx]! + (corner & 1 ? hw : -hw);
      const lz = bz[idx]! + (corner & 2 ? hd : -hd);
      const ly = corner & 4 ? hh : -hh;
      const arx = lx * ca - lz * sa;
      const arz = lx * sa + lz * ca;
      px.push(cx + (arx - arz) * 0.866 * unit);
      py.push(cy - (byy + ly - (arx + arz) * 0.5) * unit);
    }
    const tone = bt[idx]! % 3;
    const material = tone === 0 ? pal.accent : tone === 1 ? pal.text : pal.ink;
    const shadeL = 0.12 + 0.12 * (0.5 + 0.5 * Math.cos(ang));
    const shadeR = 0.12 + 0.12 * (0.5 + 0.5 * Math.cos(ang + Math.PI));

    ctx.globalAlpha = fa * (isGlass ? 0.6 : isCrayon ? 0.94 : 1);
    // Left face (x = +hw): 1,5,7,3
    ctx.fillStyle = material;
    ctx.beginPath();
    ctx.moveTo(px[1]!, py[1]!);
    ctx.lineTo(px[5]!, py[5]!);
    ctx.lineTo(px[7]!, py[7]!);
    ctx.lineTo(px[3]!, py[3]!);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(0,0,0,${shadeL.toFixed(3)})`;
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
    ctx.fillStyle = `rgba(0,0,0,${shadeR.toFixed(3)})`;
    ctx.fill();
    // Top face (y = +hh): 4,5,7,6
    ctx.fillStyle = material;
    ctx.globalAlpha = fa * (isGlass ? 0.7 : isCrayon ? 0.94 : 1);
    ctx.beginPath();
    ctx.moveTo(px[4]!, py[4]!);
    ctx.lineTo(px[5]!, py[5]!);
    ctx.lineTo(px[7]!, py[7]!);
    ctx.lineTo(px[6]!, py[6]!);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = fa;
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
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      for (let s = 0; s < 4; s++) {
        const u = s === 0 || s === 3 ? 0.28 : 0.72;
        const v = s < 2 ? 0.28 : 0.72;
        const ex = lerp(px[4]!, px[5]!, u);
        const ey = lerp(py[4]!, py[5]!, u);
        const fx = lerp(px[6]!, px[7]!, u);
        const fy = lerp(py[6]!, py[7]!, u);
        ctx.beginPath();
        ctx.arc(lerp(ex, fx, v), lerp(ey, fy, v), Math.max(1.5 * S, Math.min(11 * S, bw[idx]! * unit * 0.11)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (isPixel) {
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
    }
  }

  ctx.globalAlpha = 1;

  // Style-specific flourishes.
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
  if (isIsland || floorMode === 2) {
    const water = ctx.createLinearGradient(0, h * 0.56, 0, h);
    water.addColorStop(0, "rgba(80,150,180,0.16)");
    water.addColorStop(1, "rgba(20,60,90,0.3)");
    ctx.fillStyle = water;
    ctx.fillRect(0, h * 0.56, w, h * 0.44);
  }

  // Grain: very light, so the flat faces stay clean.
  const grain = RNG(seed ^ (Math.floor(t * 10) % 9967));
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = `rgba(255,255,255,${((grain() * 16) / 255) * 0.05})`;
    ctx.fillRect(grain() * w, grain() * h, 1.2 * S, 1.2 * S);
  }

  // Type: three anchors.
  const typeP = easeInOutCubic(clamp((t - 0.25) / 0.5, 0, 1));
  ctx.save();
  ctx.globalAlpha = typeP * (0.55 + 0.45 * exit);
  ctx.translate((1 - typeP) * -18 * S, (1 - enter) * 16 * S);
  ctx.textAlign = titleMode === 1 ? "right" : "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = pal.text;
  ctx.font = `${48 * S}px Georgia, serif`;
  const title = c.title.length > 28 ? c.title.slice(0, 27) + "…" : c.title;
  const titleX = titleMode === 1 ? w * 0.92 : w * 0.08;
  const titleY = titleMode === 2 ? h * 0.82 : h * 0.08;
  ctx.fillText(title, titleX, titleY);
  if (c.label) {
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = `${20 * S}px monospace`;
    ctx.fillText(c.label.toUpperCase(), titleX, titleY + 60 * S);
  }
  ctx.restore();
  ctx.fillStyle = `rgba(0,0,0,${0.02 + h1 * 0.02})`;
  ctx.fillRect(0, 0, w, h);
}

registerMedium({
  id: "3d-object",
  draw,
});
