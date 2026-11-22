/**
 * src/methods/lemo/mediums/sketch.ts - medium "sketch".
 *
 * A hand drawing on a board: a surface line, a measured shaft cut into the
 * page, ticks, arrows and a hatched subject, all drawn with deliberately
 * wobbly strokes. Pack style picks the board and the hand: chalkboard (chalk
 * and dust), whiteboard (squeaky marker, tray), marker paper, iPad sketch
 * (grid, toolbar), one-line (a single continuous outline, no fills),
 * sketchnote (boxes and doodles) and stick-explainer (a figure at the
 * surface).
 *
 * Full-bleed 9:16; every size scales with w / 1080. Pure in t and the slug.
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
): void {
  const c = content as SketchContent | undefined;
  if (!c) return;

  const S = w / 1080;
  const slug = style ? style.slug : "";
  const h1 = style ? hash(slug) : 0.4;
  const seed = (c.seed ?? 1) >>> 0;
  const wob = 2.4 * S + h1 * 1.6 * S;

  const isChalk = /chalkboard/.test(slug);
  const isBoard = /whiteboard/.test(slug);
  const isPaper = /marker-paper/.test(slug);
  const isIpad = /ipad/.test(slug);
  const isOneLine = /one-line/.test(slug);
  const isNote = /sketchnote/.test(slug);
  const isStick = /stick-explainer/.test(slug);

  // Board and ink.
  const board = isChalk ? "#2b3b35" : isPaper ? "#f4ecd9" : isIpad ? "#fbfbfd" : "#f7f7f3";
  const ink = isChalk ? "rgba(238,240,230,0.9)" : "#23262b";
  const accent = isChalk ? "rgba(190,230,205,0.9)" : isPaper ? "#c2521e" : "#2f6fb0";
  const subtle = isChalk ? "rgba(238,240,230,0.35)" : "rgba(35,38,43,0.32)";

  ctx.fillStyle = board;
  ctx.fillRect(0, 0, w, h);

  if (isIpad) {
    // Faint grid and a floating toolbar, so the surface reads as a screen.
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
  } else if (isChalk) {
    // Chalk dust: soft pale smudges and a haze over the board.
    const dust = RNG(seed ^ 0x4a2f);
    for (let i = 0; i < 40; i++) {
      const x = dust() * w;
      const y = dust() * h;
      const r = (10 + dust() * 70) * S;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,255,255,0.045)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.strokeStyle = "rgba(140,110,70,0.9)";
    ctx.lineWidth = 14 * S;
    ctx.strokeRect(0, 0, w, h);
  } else if (isBoard) {
    // Marker tray and a faint sheen across the top.
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    const sheen = ctx.createLinearGradient(0, 0, w * 0.6, h * 0.4);
    sheen.addColorStop(0, "rgba(255,255,255,0.75)");
    sheen.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h * 0.5);
    ctx.fillStyle = "#d9d9d2";
    ctx.fillRect(0, h - 34 * S, w, 34 * S);
    ctx.fillStyle = "#b9b9b0";
    ctx.fillRect(0, h - 34 * S, w, 4 * S);
  } else if (isPaper) {
    // Warm stock with a few fibres.
    const fib = RNG(seed ^ 0x11c3);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(120,90,50,${fib() * 0.05})`;
      ctx.fillRect(fib() * w, fib() * h, 2 * S, 1 * S);
    }
  }

  // Layout: a surface line and a measured shaft cut down the page.
  const surfY = h * 0.34;
  const botY = h * 0.6;
  const sx0 = w * 0.4;
  const sx1 = w * 0.6;

  // Surface: two wobbly strokes plus wave ticks.
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.4 * S;
  ctx.lineCap = "round";
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const x = (i / 48) * w;
      const y = surfY + pass * 5 * S + Math.sin(i * 0.6 + pass * 2) * wob;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2 * S;
  for (let i = 0; i < 9; i++) {
    const x = w * (0.06 + i * 0.11);
    ctx.beginPath();
    ctx.moveTo(x, surfY - 9 * S);
    ctx.quadraticCurveTo(x + 6 * S, surfY - 18 * S, x + 13 * S, surfY - 8 * S);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // The shaft: two wobbly verticals (one-line supplies its own), ticks.
  ctx.lineWidth = 3 * S;
  for (let side = 0; side < (isOneLine ? 0 : 2); side++) {
    const x = side === 0 ? sx0 : sx1;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const y = surfY + ((botY - surfY) * i) / 40;
      const xx = x + Math.sin(i * 0.7 + side * 1.7 + h1 * 6) * wob;
      if (i === 0) ctx.moveTo(xx, y);
      else ctx.lineTo(xx, y);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = subtle;
  ctx.lineWidth = 2 * S;
  for (let i = 1; i <= 3; i++) {
    const y = surfY + ((botY - surfY) * i) / 5;
    ctx.beginPath();
    ctx.moveTo(sx0 + 6 * S, y + Math.sin(i * 1.3) * 1.5 * S);
    ctx.lineTo(sx1 - 6 * S, y + Math.sin(i * 1.3 + 1) * 1.5 * S);
    ctx.stroke();
  }

  // The subject at the bottom of the shaft: a hatched disc.
  const cx = w * 0.5;
  const r = w * 0.052;
  const cy = botY - r - 8 * S;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.2 * S;
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const rr = r * (1 + Math.sin(i * 0.9 + pass * 1.4 + h1 * 4) * 0.012);
      const x = cx + Math.cos(a) * rr + Math.sin(i * 0.5) * wob * 0.5;
      const y = cy + Math.sin(a) * rr + Math.cos(i * 0.6) * wob * 0.5;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  if (!isOneLine) {
    // Hatching inside the disc.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.94, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8 * S;
    ctx.globalAlpha = 0.75;
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - r, cy + i * 7 * S);
      ctx.lineTo(cx + r, cy + i * 7 * S - 10 * S);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // A measured arrow from the surface down to the subject.
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3 * S;
  ctx.beginPath();
  ctx.moveTo(w * 0.2, surfY + 18 * S);
  for (let i = 0; i <= 20; i++) {
    const y = surfY + 18 * S + ((cy - 22 * S - surfY - 18 * S) * i) / 20;
    ctx.lineTo(w * 0.2 + Math.sin(i * 0.8) * wob, y);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.2 - 9 * S, cy - 34 * S);
  ctx.lineTo(w * 0.2, cy - 20 * S);
  ctx.lineTo(w * 0.2 + 9 * S, cy - 34 * S);
  ctx.stroke();

  if (isOneLine) {
    // One continuous line joining surface, shaft and disc.
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3 * S;
    ctx.beginPath();
    ctx.moveTo(w * 0.06, surfY - 14 * S);
    for (let i = 0; i <= 34; i++) {
      const x = w * 0.06 + ((sx0 - w * 0.06) * i) / 34;
      ctx.lineTo(x, surfY - 14 * S + Math.sin(i * 0.8) * wob * 1.6);
    }
    for (let i = 0; i <= 24; i++) {
      ctx.lineTo(sx0 + Math.sin(i * 0.6) * wob, surfY + ((cy - surfY) * i) / 24);
    }
    ctx.quadraticCurveTo(sx0 + 26 * S, cy + 28 * S, cx - r, cy);
    for (let i = 0; i <= 26; i++) {
      const a = Math.PI + (i / 26) * Math.PI * 2;
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.moveTo(sx1, cy);
    for (let i = 0; i <= 24; i++) {
      ctx.lineTo(sx1 + Math.sin(i * 0.7) * wob, cy + ((surfY - cy) * i) / 24);
    }
    for (let i = 0; i <= 34; i++) {
      const x = sx1 + ((w * 0.94 - sx1) * i) / 34;
      ctx.lineTo(x, surfY - 14 * S + Math.sin(i * 0.7 + 2) * wob * 1.6);
    }
    ctx.stroke();
  }

  if (isNote) {
    // Sketchnote furniture: a box round the title, a star and a cloud.
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.4 * S;
    ctx.strokeRect(w * 0.07, h * 0.075, w * 0.72, 108 * S);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const rr = i % 2 === 0 ? 26 * S : 11 * S;
      const x = w * 0.85 + Math.cos(a) * rr;
      const y = h * 0.115 + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w * 0.82, h * 0.66, 40 * S, Math.PI, Math.PI * 1.9);
    ctx.stroke();
  }

  if (isStick) {
    // A stick figure standing on the surface, pointing down.
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.2 * S;
    ctx.beginPath();
    ctx.arc(w * 0.78, surfY - 96 * S, 17 * S, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * 0.78, surfY - 79 * S);
    ctx.lineTo(w * 0.78, surfY - 34 * S);
    ctx.moveTo(w * 0.78, surfY - 66 * S);
    ctx.lineTo(w * 0.72, surfY - 48 * S);
    ctx.moveTo(w * 0.78, surfY - 66 * S);
    ctx.lineTo(w * 0.84, surfY - 42 * S);
    ctx.moveTo(w * 0.78, surfY - 34 * S);
    ctx.lineTo(w * 0.73, surfY - 10 * S);
    ctx.moveTo(w * 0.78, surfY - 34 * S);
    ctx.lineTo(w * 0.83, surfY - 10 * S);
    ctx.stroke();
  }

  // Handwritten note, written under the title with the same hand tilt.
  if (c.note) {
    ctx.save();
    ctx.translate(w * 0.078, h * 0.185);
    ctx.rotate(-0.02);
    ctx.fillStyle = accent;
    ctx.font = `italic ${25 * S}px Georgia, serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(c.note.slice(0, 26), 0, 0);
    ctx.restore();
  }

  // Title and line, written at the top with a slight hand tilt.
  ctx.save();
  ctx.translate(w * 0.075, h * 0.105);
  ctx.rotate(-0.012);
  ctx.fillStyle = ink;
  ctx.font = `${isPaper || isChalk ? "italic " : ""}bold ${50 * S}px Georgia, serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(c.title.length > 26 ? c.title.slice(0, 25) + "…" : c.title, 0, 0);
  if (c.line) {
    ctx.fillStyle = isChalk ? "rgba(238,240,230,0.66)" : "rgba(35,38,43,0.66)";
    ctx.font = `italic ${22 * S}px Georgia, serif`;
    ctx.fillText(c.line.length > 44 ? c.line.slice(0, 43) + "…" : c.line, 0, 66 * S);
  }
  // Underline in the accent, hand-drawn.
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3 * S;
  ctx.beginPath();
  ctx.moveTo(0, 58 * S);
  for (let i = 0; i <= 12; i++) ctx.lineTo((w * 0.19 * i) / 12, 58 * S + Math.sin(i) * 2 * S);
  ctx.stroke();
  ctx.restore();

  // Chalk dust over everything, and a finger-smudge vignette.
  if (isChalk) {
    const dust = RNG(seed ^ (Math.floor(t * 10) % 9973));
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = `rgba(255,255,255,${(dust() * 18) / 255})`;
      ctx.fillRect(dust() * w, dust() * h, 1.4 * S, 1.4 * S);
    }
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
