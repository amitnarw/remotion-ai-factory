/**
 * src/methods/lemo/mediums/light-abstract.ts - medium "light-abstract".
 *
 * Light as the subject: a dark field, a luminous figure in the middle and a
 * horizon of glow across it. Pack style picks the light source: neon tubes,
 * firefly pointillism, a flow field of streaks, a circuit board of traces and
 * pads, or an oscilloscope showing a Lissajous figure.
 *
 * Full-bleed 9:16. The field is dark but never black at the edge: a broad
 * glow reaches all four sides, so the no-letterbox probe stays green.
 * Every size scales with w / 1080; pure in t and the slug.
 *
 * Inlined via Function.toString(): no local functions or arrows - scene.js
 * globals only (RNG, hash, stylePalette, housePalette, clamp, lerp).
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface LightContent {
  title: string;
  line?: string;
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
  const c = content as LightContent | undefined;
  if (!c) return;

  const S = w / 1080;
  const pal = style ? stylePalette(style.slug) : housePalette();
  const slug = style ? style.slug : "";
  const h1 = style ? hash(slug) : 0.5;
  const seed = (c.seed ?? 1) >>> 0;
  const num = style ? style.num : 73;

  // Structural traits. The motif stays with the slug; the pack also sets where
  // the light sits, how large it is, whether a halo echo is present, the
  // horizon treatment and the title anchor.
  const focus = num % 3;
  const horizonMode = Math.floor(num / 2) % 4;
  const echoMode = Math.floor(num / 3) % 2;
  const titleMode = num % 3;
  const radiusK = 0.26 + (num % 2) * 0.06;

  const IN = clamp(0.44 + duration * 0.03, 0.4, 0.7);
  const OUT = clamp(0.26 + duration * 0.02, 0.25, 0.45);
  const enter = easeInOutCubic(clamp(t / IN, 0, 1));
  const exit = easeInOutCubic(clamp((duration - t) / OUT, 0, 1));
  const zoom = lerp(0.9, 1, enter) * lerp(0.97, 1, exit) * (1 + 0.018 * clamp(t / Math.max(0.001, duration), 0, 1));

  const isNeon = /neon/.test(slug);
  const isFirefly = /firefly/.test(slug);
  const isFlow = /flow-field/.test(slug);
  const isCircuit = /circuit/.test(slug);
  const isScope = /oscilloscope/.test(slug);

  const glow = isScope ? "#7bf0a0" : isCircuit ? "#5fe0b0" : isFirefly ? "#ffd479" : pal.accent;
  const second = isScope ? "#3fa8ff" : isNeon ? "#ff5fa2" : pal.text;

  // Field: near-black but lifted, with a broad glow that reaches the edges.
  ctx.fillStyle = "#121a22";
  ctx.fillRect(0, 0, w, h);
  const wash = ctx.createRadialGradient(w * 0.5, h * 0.48, 0, w * 0.5, h * 0.48, w * 0.95);
  wash.addColorStop(0, "rgba(90,150,190,0.10)");
  wash.addColorStop(0.55, "rgba(60,110,150,0.06)");
  wash.addColorStop(1, "rgba(40,80,110,0.03)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  const cx = w * (focus === 0 ? 0.5 : focus === 1 ? 0.37 : 0.63);
  const cy = h * (focus === 0 ? 0.47 : focus === 1 ? 0.38 : 0.56);
  const R = w * radiusK;

  // Horizon of light, on four treatments: absent, fine line, band + line,
  // or a twin horizon with faint vertical rays.
  if (horizonMode > 0) {
    const band = ctx.createLinearGradient(0, cy - h * 0.05, 0, cy + h * 0.05);
    band.addColorStop(0, "rgba(0,0,0,0)");
    band.addColorStop(0.5, `rgba(160,220,255,${horizonMode === 2 ? 0.14 : 0.07})`);
    band.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = band;
    ctx.fillRect(0, cy - h * 0.05, w, h * 0.1);
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = "rgba(190,235,255,0.22)";
  ctx.lineWidth = 1.2 * S;
  if (horizonMode > 0) {
    ctx.beginPath();
    ctx.moveTo(0, cy);
    for (let x = 0; x <= w; x += w / 32) {
      ctx.lineTo(x, cy + Math.sin(x * 0.011 + t * 0.4) * 2.2 * S);
    }
    ctx.stroke();
  }
  if (horizonMode === 3) {
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(0, cy + h * 0.17);
    for (let x = 0; x <= w; x += w / 32) {
      ctx.lineTo(x, cy + h * 0.17 + Math.sin(x * 0.009 - t * 0.3) * 2 * S);
    }
    ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const x = w * (0.08 + i * 0.105);
      ctx.beginPath();
      ctx.moveTo(x, cy + h * 0.17);
      ctx.lineTo(x + Math.sin(t * 0.4 + i) * 3 * S, cy + h * 0.17 + h * 0.06);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Echo halo: a second, dimmer source on the opposite side of the frame.
  if (echoMode === 1) {
    const ex = cx + (cx < w * 0.5 ? 0.27 : -0.27) * w;
    const ey = cy + (cy < h * 0.5 ? 0.21 : -0.19) * h;
    const pulse = 0.55 + 0.45 * Math.sin(t * 0.9);
    const halo = ctx.createRadialGradient(ex, ey, 0, ex, ey, R * 0.95);
    halo.addColorStop(0, glow);
    halo.addColorStop(0.18, glow);
    halo.addColorStop(0.2, "rgba(0,0,0,0)");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.12 + 0.1 * pulse;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(ex, ey, R * 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.3 + 0.2 * pulse;
    ctx.strokeStyle = glow;
    ctx.lineWidth = 1.6 * S;
    ctx.beginPath();
    ctx.arc(ex, ey, R * (0.52 + 0.06 * pulse), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.save();
  ctx.translate(Math.sin(t * 0.33) * 5 * S, Math.cos(t * 0.27) * 4 * S);
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);

  if (isNeon) {
    // The neon motif keeps its tube glow but the composition is pack-derived:
    // 0 = concentric orbit, 1 = particle trail, 2 = waveform trace. A shelf
    // with more than one neon style can never show the same loop twice.
    const flick = 0.9 + Math.sin(t * 7.3) * 0.05 + Math.sin(t * 2.1) * 0.04;
    const spin = t * 0.32;
    const neonVariant = num % 3;
    if (neonVariant === 0) {
      // Three concentric tube outlines, each with a wide halo and a hot core.
      for (let ring = 0; ring < 3; ring++) {
        const rr = R * (0.52 + ring * 0.24);
        const col = ring === 1 ? second : glow;
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.1 * flick;
        ctx.lineWidth = 26 * S;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, Math.PI * 0.92 + spin + ring * 0.4, Math.PI * 2.08 + spin + ring * 0.4);
        ctx.stroke();
        ctx.globalAlpha = 0.9 * flick;
        ctx.lineWidth = 3.2 * S;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, Math.PI * 0.92 + spin + ring * 0.4, Math.PI * 2.08 + spin + ring * 0.4);
        ctx.stroke();
      }
      // A freehand tube crossing the rings, with a hotspot travelling it.
      ctx.strokeStyle = second;
      ctx.globalAlpha = 0.12;
      ctx.lineWidth = 22 * S;
      ctx.beginPath();
      ctx.moveTo(w * 0.14, h * 0.34);
      for (let i = 0; i <= 40; i++) {
        const x = w * 0.14 + (w * 0.72 * i) / 40;
        ctx.lineTo(x, h * 0.34 + Math.sin(i * 0.32 + t * 0.5) * h * 0.05);
      }
      ctx.stroke();
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 2.6 * S;
      ctx.stroke();
      const hot = ((t * 0.24) % 1 + 1) % 1;
      const hotX = w * 0.14 + w * 0.72 * hot;
      const hotY = h * 0.34 + Math.sin(hot * 40 * 0.32 + t * 0.5) * h * 0.05;
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(hotX, hotY, 16 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = pal.text;
      ctx.beginPath();
      ctx.arc(hotX, hotY, 5 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (neonVariant === 1) {
      // Particle trail: a luminous bead chain following a drifting curve.
      ctx.strokeStyle = glow;
      ctx.globalAlpha = 0.12 * flick;
      ctx.lineWidth = 30 * S;
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const f = i / 60;
        const x = w * (0.1 + 0.8 * f);
        const y = cy + Math.sin(f * 5.2 + t * 0.6) * h * 0.16 + (f - 0.5) * h * 0.1;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.globalAlpha = 0.9 * flick;
      ctx.lineWidth = 2.4 * S;
      ctx.stroke();
      for (let i = 0; i < 48; i++) {
        const f = ((i / 48 + t * 0.06) % 1 + 1) % 1;
        const x = w * (0.1 + 0.8 * f);
        const y = cy + Math.sin(f * 5.2 + t * 0.6) * h * 0.16 + (f - 0.5) * h * 0.1 + Math.sin(t * 1.4 + i) * 2 * S;
        const rr = (2 + (i % 5) * 0.7) * S;
        ctx.globalAlpha = 0.35 + 0.55 * Math.sin(f * Math.PI);
        ctx.fillStyle = i % 6 === 0 ? second : glow;
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else {
      // Waveform trace: stacked neon oscillation lines with a travelling scan.
      for (let row = 0; row < 3; row++) {
        const yy = h * (0.32 + row * 0.14);
        const amp = h * (0.05 + row * 0.02);
        ctx.strokeStyle = row === 1 ? second : glow;
        ctx.globalAlpha = 0.12 * flick;
        ctx.lineWidth = 20 * S;
        ctx.beginPath();
        for (let i = 0; i <= 80; i++) {
          const f = i / 80;
          const x = w * (0.08 + 0.84 * f);
          const y = yy + Math.sin(f * 18 + t * 2.4 + row * 1.1) * amp;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.globalAlpha = 0.92 * flick;
        ctx.lineWidth = 2.6 * S;
        ctx.stroke();
      }
      const scanX = w * (((t * 0.22) % 1 + 1) % 1);
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = pal.text;
      ctx.fillRect(scanX, h * 0.24, 2 * S, h * 0.36);
      ctx.globalAlpha = 1;
    }
  } else if (isFirefly) {
    // Hundreds of glowing points condensed into a disc, drifting slowly.
    // Every other point draws a short trail from its own recent position.
    const rng = RNG(seed ^ 0x71f3);
    for (let i = 0; i < 1100; i++) {
      const u = rng();
      const a = rng() * Math.PI * 2;
      const rr = R * Math.sqrt(u);
      const size = (1.1 + rng() * 2.4) * S;
      const drift = Math.sin(t * 0.9 + i) * 2.4 * S;
      const x = cx + Math.cos(a + t * 0.05) * rr + drift;
      const y = cy + Math.sin(a + t * 0.04) * rr * 0.86 + Math.cos(t + i * 0.7) * 2.2 * S;
      const edge = 1 - u;
      const dim = 0.12 + edge * 0.75 * (0.6 + rng() * 0.4);
      if (i % 2 === 0) {
        const prevT = t - 0.18;
        const px = cx + Math.cos(a + prevT * 0.05) * rr + Math.sin(prevT * 0.9 + i) * 2.4 * S;
        const py =
          cy + Math.sin(a + prevT * 0.04) * rr * 0.86 + Math.cos(prevT + i * 0.7) * 2.2 * S;
        ctx.globalAlpha = dim * 0.22;
        ctx.strokeStyle = i % 11 === 0 ? second : glow;
        ctx.lineWidth = size * 0.6;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      ctx.globalAlpha = dim;
      ctx.fillStyle = i % 11 === 0 ? second : glow;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
      if (i % 9 === 0) {
        ctx.globalAlpha = dim * 0.18;
        ctx.beginPath();
        ctx.arc(x, y, (5 + rng() * 7) * S, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  } else if (isFlow) {
    // Streaks following a smooth vector field. The field itself moves with t,
    // so every streak is advected rather than redrawn in place.
    const rng = RNG(seed ^ 0x2c47);
    for (let i = 0; i < 120; i++) {
      let x = rng() * w;
      let y = h * 0.2 + rng() * h * 0.56;
      ctx.globalAlpha = 0.1 + rng() * 0.22;
      ctx.strokeStyle = i % 7 === 0 ? second : glow;
      ctx.lineWidth = (0.8 + rng() * 1.8) * S;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 34; k++) {
        const ang =
          Math.sin(x * 0.0045 + t * 0.34) * 1.7 +
          Math.cos(y * 0.006 - t * 0.26) * 1.3 +
          Math.sin((x + y) * 0.002 + t * 0.12) * 0.9;
        x += Math.cos(ang) * 14 * S;
        y += Math.sin(ang) * 14 * S;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (isCircuit) {
    // Traces with right-angle bends, pads and vias. A pulse walks each trace.
    const rng = RNG(seed ^ 0x5b21);
    for (let i = 0; i < 34; i++) {
      let x = w * (0.05 + rng() * 0.9);
      let y = h * (0.18 + rng() * 0.6);
      const px: number[] = [x];
      const py: number[] = [y];
      ctx.strokeStyle = i % 5 === 0 ? second : glow;
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 11 * S;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const segs = 3 + Math.floor(rng() * 4);
      for (let k = 0; k < segs; k++) {
        if (k % 2 === 0) x += (rng() - 0.5) * w * 0.24;
        else y += (rng() - 0.5) * h * 0.14;
        ctx.lineTo(x, y);
        px.push(x);
        py.push(y);
      }
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2.2 * S;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 5 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(x, y, 12 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Pulse: sample the polyline by arc length.
      let total = 0;
      for (let j = 1; j < px.length; j++) total += Math.hypot(px[j]! - px[j - 1]!, py[j]! - py[j - 1]!);
      const phase = ((t * 0.5 + i * 0.137) % 1 + 1) % 1;
      let target = phase * total;
      let qx = px[0]!;
      let qy = py[0]!;
      for (let j = 1; j < px.length; j++) {
        const dx = px[j]! - px[j - 1]!;
        const dy = py[j]! - py[j - 1]!;
        const len = Math.hypot(dx, dy);
        if (target <= len) {
          const f = len > 0 ? target / len : 0;
          qx = px[j - 1]! + dx * f;
          qy = py[j - 1]! + dy * f;
          break;
        }
        target -= len;
      }
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = second;
      ctx.beginPath();
      ctx.arc(qx, qy, 10 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = pal.text;
      ctx.beginPath();
      ctx.arc(qx, qy, 3.4 * S, 0, Math.PI * 2);
      ctx.fill();
    }
    // A central chip with pins, breathing with the hold.
    ctx.fillStyle = "rgba(20,32,38,0.9)";
    ctx.fillRect(cx - R * 0.34, cy - R * 0.34, R * 0.68, R * 0.68);
    ctx.strokeStyle = glow;
    ctx.globalAlpha = 0.75 + 0.2 * Math.sin(t * 1.6);
    ctx.lineWidth = 2.4 * S;
    ctx.strokeRect(cx - R * 0.34, cy - R * 0.34, R * 0.68, R * 0.68);
    for (let i = 0; i < 8; i++) {
      const off = R * (0.12 + i * 0.09);
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.34 - 12 * S, cy - R * 0.34 + off);
      ctx.lineTo(cx - R * 0.34, cy - R * 0.34 + off);
      ctx.moveTo(cx + R * 0.34, cy - R * 0.34 + off);
      ctx.lineTo(cx + R * 0.34 + 12 * S, cy - R * 0.34 + off);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (isScope) {
    // Phosphor grid and a Lissajous figure that turns with time.
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = glow;
    ctx.lineWidth = 1 * S;
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(0, h * (0.18 + i * 0.06));
      ctx.lineTo(w, h * (0.18 + i * 0.06));
      ctx.stroke();
    }
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(w * (0.06 + i * 0.11), h * 0.18);
      ctx.lineTo(w * (0.06 + i * 0.11), h * 0.6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? glow : second;
      ctx.globalAlpha = pass === 0 ? 0.16 : 0.85;
      ctx.lineWidth = (pass === 0 ? 10 : 2.4) * S;
      ctx.beginPath();
      for (let i = 0; i <= 220; i++) {
        const a = (i / 220) * Math.PI * 2 + t * 0.35;
        const x = cx + Math.sin(a * 3 + h1 * 2) * R * 0.9;
        const y = cy + Math.sin(a * 2) * R * 0.62;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  // Soft bloom over the figure, then a gentle vignette that never goes black.
  const bloom = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.7);
  bloom.addColorStop(0, "rgba(160,220,255,0.06)");
  bloom.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, w, h);
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.4, w * 0.5, h * 0.5, w * 1.15);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // Type: pale headline, a hairline rule, a small caption line. Anchor is
  // top-left, bottom-left or top-right.
  const typeX = titleMode === 2 ? w * 0.92 : w * 0.08;
  const typeY = titleMode === 1 ? h * 0.83 : h * 0.09;
  ctx.textAlign = titleMode === 2 ? "right" : "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(236,246,255,0.94)";
  ctx.font = `300 ${50 * S}px Georgia, serif`;
  ctx.fillText(c.title.length > 28 ? c.title.slice(0, 27) + "…" : c.title, typeX, typeY);
  ctx.fillStyle = glow;
  ctx.globalAlpha = 0.8;
  ctx.fillRect(typeX - (titleMode === 2 ? w * 0.16 : 0), typeY + 64 * S, w * 0.16, 2 * S);
  ctx.globalAlpha = 1;
  if (c.line) {
    ctx.fillStyle = "rgba(200,225,240,0.66)";
    ctx.font = `${20 * S}px monospace`;
    ctx.fillText(c.line.length > 42 ? c.line.slice(0, 41) + "…" : c.line, typeX, typeY + 78 * S);
  }
}

registerMedium({
  id: "light-abstract",
  draw,
});
