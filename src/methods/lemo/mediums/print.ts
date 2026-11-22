/**
 * src/methods/lemo/mediums/print.ts - medium "print".
 *
 * A printed poster: cream stock, a full-width ink plate in the middle of the
 * page, a paper-coloured disc punched out of it, registration mark, edition
 * line and press grain. Pack style picks the process: engraving (fine
 * hatching), woodcut (bold gouged cuts), halftone (dot screen), risograph
 * (offset misregistration), silkscreen (flat spot colour), pop art (Ben-Day
 * dots and hard outline), vintage collage (torn paper), printed-long-take
 * (a proof strip of four frames).
 *
 * Full-bleed 9:16; the stock runs to all four sides, so no bars and the edge
 * band is always paper. Every size scales with w / 1080; pure in t and slug.
 *
 * Inlined via Function.toString(): no local functions or arrows - scene.js
 * globals only (RNG, hash, stylePalette, housePalette, clamp, lerp).
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface PrintContent {
  /** Headline block, upper third. */
  title: string;
  /** Standfirst under it. */
  line?: string;
  /** Figure printed in the plate's disc, e.g. "40 m". */
  figure?: string;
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
): void {
  const c = content as PrintContent | undefined;
  if (!c) return;

  const S = w / 1080;
  const pal = style ? stylePalette(style.slug) : housePalette();
  const slug = style ? style.slug : "";
  const h1 = style ? hash(slug) : 0.4;
  const seed = (c.seed ?? 1) >>> 0;

  const isEngraving = /engraving/.test(slug);
  const isWoodcut = /woodcut/.test(slug);
  const isHalftone = /halftone/.test(slug);
  const isRiso = /risograph/.test(slug);
  const isSilk = /silkscreen/.test(slug);
  const isPop = /pop-art/.test(slug);
  const isCollage = /collage/.test(slug);
  const isStrip = /long-take/.test(slug);

  const paper = isRiso ? "#efeae0" : isSilk || isPop ? "#f2eee2" : "#efe6d2";
  const ink = isRiso ? "#241f2e" : "#1c1a16";
  const spot = isPop ? "#e0443c" : isSilk ? pal.accent : pal.ink;

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);

  // Laid stock: fine fibres and slow pulp blotches, never a flat field.
  const pulp = RNG(seed ^ 0x1f3a);
  for (let i = 0; i < 18; i++) {
    const x = pulp() * w;
    const y = pulp() * h;
    const r = (0.08 + pulp() * 0.2) * w;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(120,95,55,0.05)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // The plate: a full-width band of ink across the middle of the page.
  const bx = w * 0.05;
  const bw = w * 0.9;
  const by = h * 0.245;
  const bh = h * 0.375;
  const dy = by + bh / 2;
  const dr = w * 0.155;

  if (isStrip) {
    // Proof strip: four frames with a sprocket margin, printed on the band.
    ctx.fillStyle = "rgba(28,26,22,0.9)";
    ctx.fillRect(bx - 6 * S, by - 6 * S, bw + 12 * S, bh + 12 * S);
    const fh = bh / 4 - 8 * S;
    for (let i = 0; i < 4; i++) {
      const y = by + i * (fh + 8 * S);
      ctx.fillStyle = paper;
      ctx.fillRect(bx, y, bw, fh);
      const g = RNG(seed ^ (i * 977));
      for (let k = 0; k < 8; k++) {
        const bhh = fh * (0.2 + g() * 0.6);
        ctx.fillStyle = `rgba(28,26,22,${0.4 + g() * 0.5})`;
        ctx.fillRect(bx + g() * bw * 0.9, y + fh - bhh, w * (0.015 + g() * 0.05), bhh);
      }
    }
  } else {
    ctx.fillStyle = isPop ? "#f7d34a" : isSilk ? spot : ink;
    ctx.fillRect(bx, by, bw, bh);

    if (isEngraving) {
      // Parallel hatching, curving with the form, cut out in cream.
      ctx.strokeStyle = "rgba(239,230,210,0.42)";
      ctx.lineWidth = 1.1 * S;
      for (let i = -26; i <= 26; i++) {
        ctx.beginPath();
        for (let x = bx; x <= bx + bw; x += bw / 36) {
          const y = dy + i * 7.2 * S + Math.sin(x * 0.009 + i * 0.35) * 13 * S;
          if (x === bx) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (isWoodcut) {
      // Gouge marks: short cream cuts out of the block.
      const g = RNG(seed ^ 0x77b1);
      ctx.strokeStyle = "rgba(239,230,210,0.62)";
      ctx.lineCap = "round";
      for (let i = 0; i < 120; i++) {
        ctx.lineWidth = (1.4 + g() * 4) * S;
        const x = bx + g() * bw;
        const y = by + g() * bh;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (g() - 0.5) * 70 * S, y + (g() - 0.5) * 26 * S);
        ctx.stroke();
      }
      ctx.lineCap = "butt";
    } else if (isHalftone) {
      // Dot screen: density ramps across the band.
      const cell = 9 * S;
      for (let y = by; y < by + bh; y += cell) {
        for (let x = bx; x < bx + bw; x += cell) {
          const ramp = (y - by) / bh;
          const k = clamp(0.85 - Math.abs(x - (bx + bw / 2)) / (bw * 0.9) + ramp * 0.25, 0, 1);
          if (k <= 0.04) continue;
          ctx.fillStyle = `rgba(239,230,210,${0.15 + k * 0.7})`;
          ctx.beginPath();
          ctx.arc(x, y, cell * 0.5 * k, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (isRiso) {
      // Second pass, visibly out of register, multiplied over the first.
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = "#3b74b8";
      ctx.fillRect(bx + 12 * S, by + 9 * S, bw, bh);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#d9548a";
      ctx.fillRect(bx + bw * 0.52, by + bh * 0.28, bw * 0.34, bh * 0.4);
      const g = RNG(seed ^ 0x2c19);
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = `rgba(239,234,224,${g() * 0.14})`;
        ctx.fillRect(bx + g() * bw, by + g() * bh, 1.8 * S, 1.8 * S);
      }
    } else if (isSilk) {
      // A second flat colour block and a squeegee streak.
      ctx.fillStyle = "rgba(239,230,210,0.9)";
      ctx.fillRect(bx, by + bh * 0.6, bw, bh * 0.4);
      ctx.fillStyle = spot;
      ctx.fillRect(bx + bw * 0.08, by + bh * 0.66, bw * 0.4, bh * 0.26);
      ctx.fillStyle = "rgba(28,26,22,0.10)";
      for (let i = 0; i < 5; i++) ctx.fillRect(bx, by + bh * (0.1 + i * 0.17), bw, 2 * S);
    } else if (isPop) {
      // Ben-Day field inside the band.
      const cell = 13 * S;
      for (let y = by; y < by + bh; y += cell) {
        for (let x = bx; x < bx + bw; x += cell) {
          const ox = Math.floor(x / cell) % 2 === 0 ? cell / 2 : 0;
          const oy = Math.floor(y / cell) % 2 === 0 ? cell / 2 : 0;
          ctx.fillStyle = "rgba(28,26,22,0.5)";
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, 4.2 * S, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (isCollage) {
      // Torn strips laid inside the band.
      const g = RNG(seed ^ 0x5cd3);
      for (let i = 0; i < 12; i++) {
        const y = by + g() * bh * 0.9;
        const sh = bh * (0.08 + g() * 0.18);
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.fillRect(bx + 3 * S, y + 4 * S, bw, sh);
        ctx.fillStyle = i % 2 ? "#d9c9a8" : "#cfd8d2";
        ctx.fillRect(bx, y, bw, sh);
        ctx.fillStyle = "rgba(255,255,255,0.4)";
        ctx.fillRect(bx, y, bw, 2 * S);
      }
    }

    // Paper disc on the plate, ringed in ink.
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.arc(w * 0.5, dy, dr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isPop ? ink : "rgba(28,26,22,0.75)";
    ctx.lineWidth = 5 * S;
    ctx.beginPath();
    ctx.arc(w * 0.5, dy, dr + 3 * S, 0, Math.PI * 2);
    ctx.stroke();

    // Inside the disc: the figure if we have one, else engraved rings.
    if (c.figure) {
      ctx.fillStyle = isPop ? "#e0443c" : ink;
      ctx.font = `bold ${Math.min(120 * S, dr * 0.92)}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(c.figure.slice(0, 6), w * 0.5, dy + 4 * S);
    } else {
      ctx.strokeStyle = isPop ? ink : ink;
      for (let i = 0; i < 5; i++) {
        ctx.lineWidth = (1.5 + i * 0.4) * S;
        ctx.globalAlpha = 0.5 - i * 0.07;
        ctx.beginPath();
        ctx.arc(w * 0.5, dy, dr * (0.2 + i * 0.16), Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(w * 0.5, dy - dr * 0.18, dr * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ink wear on the plate: a few paper specks where the screen clogged.
    const wear = RNG(seed ^ 0x7d21);
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(239,230,210,${0.1 + wear() * 0.22})`;
      ctx.beginPath();
      ctx.arc(bx + wear() * bw, by + wear() * bh, (0.8 + wear() * 2.4) * S, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Registration mark and edition line, on the paper below the plate.
  ctx.strokeStyle = "rgba(28,26,22,0.55)";
  ctx.lineWidth = 1.4 * S;
  ctx.beginPath();
  ctx.arc(w * 0.1, h * 0.75, 12 * S, 0, Math.PI * 2);
  ctx.moveTo(w * 0.1 - 21 * S, h * 0.75);
  ctx.lineTo(w * 0.1 + 21 * S, h * 0.75);
  ctx.moveTo(w * 0.1, h * 0.75 - 21 * S);
  ctx.lineTo(w * 0.1, h * 0.75 + 21 * S);
  ctx.stroke();
  ctx.fillStyle = "rgba(28,26,22,0.55)";
  ctx.font = `${14 * S}px monospace`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(`ED. ${String(1 + (seed % 90)).padStart(2, "0")}/90  ·  ${String(Math.floor(h1 * 9) + 1)}-COLOUR`, w * 0.92, h * 0.75);

  // Press grain and the odd ink speck, changing at print speed (12 fps).
  const grain = RNG(seed ^ (Math.floor(t * 12) % 9967));
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = `rgba(60,45,25,${((grain() * 24) / 255) * 0.09})`;
    ctx.fillRect(grain() * w, grain() * h, 1.4 * S, 1.4 * S);
  }
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = `rgba(28,26,22,${0.12 + grain() * 0.28})`;
    ctx.beginPath();
    ctx.arc(grain() * w, grain() * h, (0.8 + grain() * 2) * S, 0, Math.PI * 2);
    ctx.fill();
  }

  // Headline and standfirst in the top third, on clean stock.
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = ink;
  ctx.font = `bold ${56 * S}px Georgia, serif`;
  const title = c.title.length > 24 ? c.title.slice(0, 23) + "…" : c.title;
  ctx.fillText(title, w * 0.08, h * 0.085);
  if (c.line) {
    ctx.fillStyle = "rgba(28,26,22,0.72)";
    ctx.font = `${22 * S}px Georgia, serif`;
    const line = c.line.length > 44 ? c.line.slice(0, 43) + "…" : c.line;
    ctx.fillText(line, w * 0.08, h * 0.085 + 72 * S);
  }
  ctx.fillStyle = isSilk ? spot : "rgba(28,26,22,0.65)";
  ctx.fillRect(w * 0.08, h * 0.085 + 62 * S, w * 0.16, 3 * S);

  // A faint press vignette: ink sits a little heavier at the edges.
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.35, w * 0.5, h * 0.5, w * 1.05);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(60,45,25,0.12)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

registerMedium({
  id: "print",
  draw,
});
