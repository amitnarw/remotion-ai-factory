/**
 * src/methods/lemo/mediums/film-stock.ts - medium "film-stock".
 *
 * A full-bleed 9:16 frame that reads as shot footage rather than a slide:
 * a graded sky and horizon, a light source with halation, gate weave, film
 * grain, dust and the odd scratch. The pack number picks one of six subjects
 * (orb, figure, skyline, seascape, structure, eclipse) and one of three
 * three framings; the slug picks the grade and one of six treatments (news package,
 * CRT, silent, montage, cartoon, countdown). Everything is deterministic from
 * t, the pack number and the slug.
 *
 * No letterbox: the stills gate rejects black edges, so the frame is always
 * full-bleed and the 16:9 feel comes from composition, not bars.
 *
 * The draw function is inlined into scene.js via Function.toString(), so it
 * may reference only its parameters and the scene globals (RNG, hash,
 * stylePalette, housePalette, houseGrain, houseTempo). Local helpers live
 * inside draw. Every size scales with w / 1080, so a 540-wide gate still and
 * a 1080-wide film frame show the same composition.
 */
import { registerMedium } from "../renderer";
import type { LemoPack } from "../packs";

export interface FilmStockContent {
  /** Big in-film title, top third. */
  title: string;
  /** One line under it. */
  subtitle?: string;
  /** Lower strap, news-package style. */
  strap?: string;
  /** Stable per-segment seed for texture. */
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
  const c = content as FilmStockContent | undefined;
  if (!c) return;

  const S = w / 1080;
  const pal = style ? stylePalette(style.slug) : housePalette();
  const slug = style ? style.slug : "";
  const h1 = style ? hash(slug) : 0.5;
  const h2 = style ? hash(slug, 11) : 0.5;
  const seed = (c.seed ?? 1) >>> 0;
  const num = style ? style.num : 1;

  // Structural traits: horizon height, where the light sits, its size, the
  // number of ground bands, the title anchor/case and the leak corner.
  const horizonY = h * (0.46 + (num % 3) * 0.065);
  const sunCol = (num + Math.floor(h2 * 2)) % 3;
  const sunRow = Math.floor(num / 2) % 3;
  const sunK = 0.11 + (Math.floor(num / 3) % 3) * 0.028;
  const bandCount = 2 + (num % 3);
  const titleAnchor = Math.floor(num / 2) % 3;
  const titleCase = num % 3;
  const leakMode = num % 4;

  // Composition traits. The pack number picks one of nine subjects (orb,
  // figure, skyline, seascape, structure, eclipse, ridges, window, grid) and one of three framings
  // (wide, medium, close). Some packs carry a second light source. Together
  // with the grade and the slug treatments these make the shelf read as a
  // set of different shots rather than one orb in seventeen colour grades.
  const scene = num % 9;
  const frame = Math.floor(num / 6) % 3;
  const lights = 1 + (Math.floor(num / 3) % 2);

  // Camera: starts slightly wide, settles, then keeps a slow push through the
  // hold. The exit relaxes the push so the frame is still alive at the cut.
  const IN = clamp(0.42 + duration * 0.03, 0.4, 0.7);
  const OUT = clamp(0.26 + duration * 0.02, 0.25, 0.45);
  const enter = easeInOutCubic(clamp(t / IN, 0, 1));
  const exit = easeInOutCubic(clamp((duration - t) / OUT, 0, 1));
  const push = clamp((t - IN * 0.3) / Math.max(0.8, duration), 0, 1);
  const frameK = frame === 0 ? 0.9 : frame === 2 ? 1.16 : 1.0;
  const cam =
    lerp(1.07, 1.0, enter) * lerp(1.0, 1.05, push) * lerp(1.0, 0.99, 1 - exit) * frameK;
  const panX = Math.sin(t * 0.2) * 7 * S + (1 - enter) * 10 * S;
  const panY = Math.cos(t * 0.16) * 3 * S + (1 - exit) * -6 * S;

  const isNews = /news|telestrator|investigation|caption/.test(slug);
  const isCrt = /ascii|crt|backrooms/.test(slug);
  const isSilent = /silent|scratch/.test(slug);
  const isMontage = /kino|city-symphony|double/.test(slug);
  const isToon = /toon|cel-anime|rubber|scifi/.test(slug);
  const isCountdown = /countdown/.test(slug);

  // Grade: warm sepia, cold cyan or faded magenta. The style's own palette
  // supplies the accent; the grade supplies the rest.
  const toneIdx = (Math.floor(h1 * 3) + num) % 3;
  const tone = toneIdx === 0 ? "sepia" : toneIdx === 1 ? "cyan" : "magenta";
  const ink = tone === "sepia" ? "#2a1a0e" : tone === "cyan" ? "#0c2028" : "#241226";
  const sky = tone === "sepia" ? "#3a2414" : tone === "cyan" ? "#123039" : "#30142c";
  const glow = tone === "sepia" ? "#e8b667" : tone === "cyan" ? "#7fd7e6" : "#e58ac8";
  const paper = tone === "sepia" ? "#f4e5c8" : tone === "cyan" ? "#dff6fa" : "#f6dcee";

  // The whole scene (not the vignette) weaves by a pixel or two, per frame.
  const wx = (hash(`${slug}:${t.toFixed(2)}`, 3) - 0.5) * 3 * S;
  const wy = (hash(`${slug}:${t.toFixed(2)}`, 5) - 0.5) * 2 * S;

  ctx.save();
  ctx.translate(wx + panX + w / 2, wy + panY + h / 2);
  ctx.scale(cam, cam);
  ctx.translate(-w / 2, -h / 2);

  // Sky and ground. Overscan so the push never reveals a border.
  ctx.fillStyle = ink;
  ctx.fillRect(-w * 0.15, -h * 0.15, w * 1.3, h * 1.3);
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  grad.addColorStop(0, sky);
  grad.addColorStop(0.62, ink);
  grad.addColorStop(1, ink);
  ctx.fillStyle = grad;
  ctx.fillRect(-w * 0.1, -h * 0.1, w * 1.2, h * 1.2);

  // Light source and halation. The pack sets where it sits and how big it is;
  // some packs carry a dimmer second source. Its position is also the anchor
  // for whichever subject the scene trait selects below.
  const baseX = w * (0.26 + sunCol * 0.24) + (h2 - 0.5) * w * 0.05 + Math.sin(t * 0.22) * 8 * S;
  const baseY = h * (0.26 + sunRow * 0.075) + (isCrt ? h * 0.1 : 0) + Math.cos(t * 0.17) * 3 * S;
  const sr = w * sunK * (1 + frame * 0.26) * lerp(0.82, 1, enter);
  const sx = scene === 5 ? w * (0.4 + sunCol * 0.08) : baseX;
  const sy = scene === 2 ? horizonY - sr * 0.5 : scene === 3 ? horizonY - sr * 0.35 : scene === 5 ? h * (0.42 + sunRow * 0.04) : baseY;
  const breath = 1 + 0.06 * Math.sin(t * 1.5);
  const haloR = sr * 3.2 * breath;
  const halo = ctx.createRadialGradient(sx, sy, sr * 0.3, sx, sy, haloR);
  halo.addColorStop(0, `${glow}55`);
  halo.addColorStop(0.45, `${glow}18`);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(sx - haloR, sy - haloR, haloR * 2, haloR * 2);
  if (lights === 2) {
    const s2x = w - sx;
    const s2y = sy + h * 0.13;
    const h2r = sr * 0.5;
    const halo2 = ctx.createRadialGradient(s2x, s2y, 0, s2x, s2y, h2r * 3);
    halo2.addColorStop(0, `${glow}38`);
    halo2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo2;
    ctx.fillRect(s2x - h2r * 3, s2y - h2r * 3, h2r * 6, h2r * 6);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(s2x, s2y, h2r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Scene 0: the classic low sun / moon with halation.
  if (scene === 0) {
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    if (frame === 2) {
      ctx.strokeStyle = `${glow}44`;
      ctx.lineWidth = 2 * S;
      ctx.beginPath();
      ctx.arc(sx, sy, sr * 1.45, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (scene === 1) {
    // Scene 1: a lone figure on a ridge, back-lit by a lower sun.
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 0.82, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 3 * S;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    for (let x = 0; x <= w; x += w / 24) ctx.lineTo(x, horizonY + Math.sin(x * 0.01 + t * 0.1) * 4 * S);
    ctx.stroke();
    const fh = Math.max(h * (0.14 + frame * 0.03), sr * 1.5);
    const fx = sx + (sunCol - 1) * w * 0.04;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(fx, horizonY - fh * 0.88, fh * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(fx - fh * 0.08, horizonY - fh * 0.76, fh * 0.16, fh * 0.42);
    ctx.strokeStyle = ink;
    ctx.lineWidth = fh * 0.055;
    ctx.beginPath();
    ctx.moveTo(fx - fh * 0.05, horizonY - fh * 0.34);
    ctx.lineTo(fx - fh * 0.11, horizonY);
    ctx.moveTo(fx + fh * 0.05, horizonY - fh * 0.34);
    ctx.lineTo(fx + fh * 0.11, horizonY);
    ctx.moveTo(fx - fh * 0.09, horizonY - fh * 0.7);
    ctx.lineTo(fx - fh * 0.22, horizonY - fh * 0.5);
    ctx.moveTo(fx + fh * 0.09, horizonY - fh * 0.7);
    ctx.lineTo(fx + fh * 0.22, horizonY - fh * 0.52);
    ctx.stroke();
  } else if (scene === 2) {
    // Scene 2: a low sun behind a skyline of lit windows.
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 0.7, 0, Math.PI * 2);
    ctx.fill();
    const rng = RNG(seed ^ 0x3d21);
    const count = 9 + frame * 3;
    for (let i = 0; i < count; i++) {
      const bw = w * (0.045 + rng() * 0.06);
      const bh = h * (0.08 + rng() * 0.22);
      const bx = (i / count) * w + (rng() - 0.5) * w * 0.02;
      ctx.fillStyle = ink;
      ctx.fillRect(bx, horizonY - bh, bw, bh);
      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.35 + rng() * 0.4;
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 2; col++) {
          if (rng() > 0.4)
            ctx.fillRect(bx + bw * (0.2 + col * 0.35), horizonY - bh + bh * (0.2 + row * 0.22), bw * 0.14, bh * 0.06);
        }
      }
      ctx.globalAlpha = 1;
    }
  } else if (scene === 3) {
    // Scene 3: a sea horizon, a reflection column and a distant boat.
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 0.75, 0, Math.PI * 2);
    ctx.fill();
    const refl = ctx.createLinearGradient(sx, sy, sx, h);
    refl.addColorStop(0, `${glow}55`);
    refl.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = refl;
    const rw = sr * (0.5 + 0.1 * Math.sin(t * 1.1));
    ctx.fillRect(sx - rw, sy, rw * 2, h - sy);
    ctx.strokeStyle = `${glow}44`;
    ctx.lineWidth = 2 * S;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(w, horizonY);
    ctx.moveTo(0, horizonY + h * 0.12);
    ctx.lineTo(w, horizonY + h * 0.12);
    ctx.stroke();
    const bx = w * (0.7 + 0.04 * Math.sin(t * 0.3));
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(bx - w * 0.05, horizonY + h * 0.1);
    ctx.lineTo(bx + w * 0.05, horizonY + h * 0.1);
    ctx.lineTo(bx + w * 0.03, horizonY + h * 0.12);
    ctx.lineTo(bx - w * 0.03, horizonY + h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(bx - 1.5 * S, horizonY + h * 0.04, 3 * S, h * 0.06);
  } else if (scene === 4) {
    // Scene 4: radial light beams behind a silhouetted tower.
    ctx.fillStyle = glow;
    ctx.globalAlpha = 0.06;
    for (let i = 0; i < 7; i++) {
      const a0 = (i / 7) * Math.PI * 2 + t * 0.05;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a0) * w, sy + Math.sin(a0) * h);
      ctx.lineTo(sx + Math.cos(a0 + 0.12) * w, sy + Math.sin(a0 + 0.12) * h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const tx = w * 0.5;
    ctx.fillStyle = ink;
    ctx.fillRect(tx - w * 0.06, horizonY - h * 0.42, w * 0.12, h * 0.42);
    ctx.beginPath();
    ctx.moveTo(tx - w * 0.1, horizonY - h * 0.42);
    ctx.lineTo(tx, horizonY - h * 0.56);
    ctx.lineTo(tx + w * 0.1, horizonY - h * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = glow;
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < 4; i++) ctx.fillRect(tx - w * 0.05, horizonY - h * 0.38 + i * h * 0.08, w * 0.1, 2 * S);
    ctx.globalAlpha = 1;
  } else if (scene === 5) {
    // Scene 5: close framing - a large eclipse ring with sparse stars.
    const er = w * (0.18 + frame * 0.05);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(sx + er * 0.12, sy - er * 0.08, er * 0.82, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `${glow}66`;
    ctx.lineWidth = 3 * S;
    ctx.beginPath();
    ctx.arc(sx, sy, er * 1.18, 0, Math.PI * 2);
    ctx.stroke();
    const srng = RNG(seed ^ 0x6a11);
    for (let i = 0; i < 24; i++) {
      ctx.globalAlpha = 0.2 + srng() * 0.5;
      ctx.fillStyle = paper;
      ctx.fillRect(srng() * w, srng() * horizonY * 0.9, 1.6 * S, 1.6 * S);
    }
    ctx.globalAlpha = 1;
  } else if (scene === 6) {
    // Scene 6: layered mountain ridges with a low sun and mist bands.
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 0.72, 0, Math.PI * 2);
    ctx.fill();
    for (let L = 0; L < 4; L++) {
      const baseY = horizonY + h * (0.02 + L * 0.09);
      const amp = h * (0.12 - L * 0.02);
      ctx.fillStyle = L < 2 ? "rgba(0,0,0,0.42)" : ink;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 20) {
        const y =
          baseY -
          (Math.abs(Math.sin(x * 0.006 + L * 1.3)) * 0.7 + Math.abs(Math.sin(x * 0.013 + L * 2.1)) * 0.3) * amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `rgba(200,220,235,${0.05 - L * 0.008})`;
      ctx.fillRect(0, baseY, w, h * 0.03);
    }
  } else if (scene === 7) {
    // Scene 7: an architectural window frames the light; interior floor.
    const wx0 = w * 0.18;
    const wy0 = h * 0.2;
    const ww = w * 0.64;
    const wh = h * 0.52;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 0.9, 0, Math.PI * 2);
    ctx.fill();
    const lg = ctx.createLinearGradient(0, wy0, 0, wy0 + wh);
    lg.addColorStop(0, `${glow}33`);
    lg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = lg;
    ctx.fillRect(wx0, wy0, ww, wh);
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, w, wy0);
    ctx.fillRect(0, wy0 + wh, w, h - wy0 - wh);
    ctx.fillRect(0, wy0, wx0, wh);
    ctx.fillRect(wx0 + ww, wy0, w - wx0 - ww, wh);
    const mw = w * 0.018;
    ctx.fillRect(wx0 + ww / 2 - mw / 2, wy0, mw, wh);
    ctx.fillRect(wx0, wy0 + wh * 0.55, ww, mw);
    ctx.fillStyle = glow;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(wx0, wy0 + wh, ww, 3 * S);
    ctx.globalAlpha = 1;
  } else {
    // Scene 8: a receding perspective grid toward a bright vanishing point.
    const vpx = sx;
    const vpy = horizonY;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(vpx, vpy, sr * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `${glow}55`;
    ctx.lineWidth = 1.4 * S;
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(vpx + i * w * 0.03, vpy);
      ctx.lineTo(vpx + i * w * 0.22, h);
      ctx.stroke();
    }
    for (let i = 1; i <= 9; i++) {
      const f = i / 9;
      const y = vpy + (h - vpy) * f * f;
      ctx.globalAlpha = 0.3 + f * 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Horizon and two to four ground bands.
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(0, horizonY, w, h - horizonY);
  for (let i = 0; i < bandCount; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.03 + i * 0.012})`;
    ctx.fillRect(0, horizonY + (h - horizonY) * (0.2 + i * 0.24), w, 1.5 * S);
  }

  if (isNews) {
    // News package: strap, timecode, ticker.
    const strapY = h * 0.84;
    ctx.globalAlpha = 0.87;
    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, strapY, w * 0.78, 46 * S);
    ctx.globalAlpha = 1;
    ctx.fillStyle = paper;
    ctx.font = `bold ${26 * S}px Georgia, serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText((c.strap ?? c.title).slice(0, 30), 24 * S, strapY + 23 * S);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, strapY + 46 * S, w, 22 * S);
    ctx.fillStyle = glow;
    ctx.font = `bold ${13 * S}px monospace`;
    ctx.fillText("LIVE  ·  00:" + String(Math.floor(t)).padStart(2, "0"), 24 * S, strapY + 57 * S);
    // Timecode top right.
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.textAlign = "right";
    ctx.font = `${13 * S}px monospace`;
    ctx.fillText(
      `00:00:${String(Math.floor(t)).padStart(2, "0")}:${String(Math.floor((t % 1) * 24)).padStart(2, "0")}`,
      w - 24 * S,
      h * 0.035,
    );
  } else if (isCountdown) {
    // Countdown leader: ring, sweep and a number.
    const cx = w * 0.5;
    const cy = h * 0.44;
    const r = w * 0.31;
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2 * S;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = glow;
    ctx.lineWidth = 6 * S;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (1 - (t % 1)) * Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.5 * S;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();
    ctx.fillStyle = paper;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold ${150 * S}px Georgia, serif`;
    ctx.fillText(String(Math.max(1, 5 - Math.floor(t))), cx, cy + 6 * S);
  } else if (isCrt) {
    // Scanlines, phosphor bars and a blocky readout.
    for (let y = 0; y < h; y += 4 * S) {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(0, y, w, 1.6 * S);
    }
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgba(0,255,170,0.05)";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(120,255,200,0.75)";
    ctx.font = `bold ${15 * S}px monospace`;
    ctx.textAlign = "left";
    ctx.fillText("CH 03  ·  SIGNAL LOCK", 26 * S, h * 0.08);
    ctx.fillText("REC ● " + String(Math.floor(t * 10)).padStart(4, "0"), 26 * S, h * 0.08 + 22 * S);
  } else if (isMontage) {
    // Vertical panels with offset crops - a montage strip.
    for (let i = 1; i < 3; i++) {
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect((w * i) / 3 - 1.5 * S, 0, 3 * S, h);
    }
    if (/city-symphony/.test(slug)) {
      const rng = RNG(seed ^ 0x51ed);
      for (let i = 0; i < 14; i++) {
        const bw = (0.04 + rng() * 0.07) * w;
        const bh = (0.06 + rng() * 0.22) * h;
        const bx = rng() * (w - bw);
        ctx.fillStyle = `rgba(0,0,0,${0.25 + rng() * 0.3})`;
        ctx.fillRect(bx, horizonY - bh, bw, bh);
        ctx.fillStyle = `rgba(255,220,160,${0.25 + rng() * 0.35})`;
        for (let k = 0; k < 4; k++) {
          if (rng() > 0.45)
            ctx.fillRect(bx + 4 * S + k * bw * 0.2, horizonY - bh + 8 * S + k * 7 * S, 2 * S, 2 * S);
        }
      }
    }
  } else if (isToon) {
    // Cartoon treatment: hard speed lines and a flat colour band. The subject
    // itself comes from the scene trait, so the four toon packs are no longer
    // the same character drawn in four different inks.
    const cx = w * (0.3 + frame * 0.2);
    const cy = h * (0.5 + (scene % 2) * 0.1);
    const lines = 12 + frame * 4;
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2 * S;
    for (let i = 0; i < lines; i++) {
      const a = (i / lines) * Math.PI * 2 + t * 0.12;
      const dir = scene % 2 === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * w * (0.18 + frame * 0.04), cy + Math.sin(a) * h * 0.14);
      ctx.lineTo(cx + Math.cos(a) * w * 0.62, cy + Math.sin(a) * h * 0.46 * dir);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, horizonY + h * 0.04, w, h * 0.1);
    ctx.globalAlpha = 1;
  }

  // Silent-film / scratch texture: heavier scratches and a soft round mask.
  if (isSilent) {
    const rng = RNG(seed ^ 0x2f1d);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1 * S;
    for (let i = 0; i < 7; i++) {
      const x = rng() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rng() - 0.5) * 6 * S, h);
      ctx.stroke();
    }
  }

  // Halation leak, from one corner chosen by the pack.
  const lx = leakMode % 2 === 0 ? w * 1.05 : -w * 0.05;
  const ly = leakMode < 2 ? -h * 0.05 : h * 1.05;
  const leak = ctx.createRadialGradient(lx, ly, 0, lx, ly, w * 0.7);
  leak.addColorStop(0, "rgba(255,190,120,0.22)");
  leak.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = leak;
  ctx.fillRect(0, 0, w, h);

  ctx.restore();

  // Film grain: seeded per frame, fine and low contrast.
  const grain = RNG(seed ^ (Math.floor(t * 18) % 9971));
  const amount = 0.035 + h2 * 0.035;
  for (let i = 0; i < 2600; i++) {
    const g = grain() * 26;
    ctx.fillStyle = `rgba(255,255,255,${(g / 255) * amount})`;
    ctx.fillRect(grain() * w, grain() * h, 1.2 * S, 1.2 * S);
  }
  // Dust crosses the gate through the hold; a hairline scratch drifts too.
  // The particles persist with the segment (stable seed), so their travel is
  // real motion rather than a new random field every frame.
  const dust = RNG(seed ^ 0x77d1);
  for (let i = 0; i < 30; i++) {
    const baseX = dust() * w;
    const y = dust() * h;
    const speed = (14 + dust() * 46) * S;
    const r = (0.6 + dust() * 2.2) * S;
    const x = ((baseX + t * speed) % (w + 80 * S)) - 40 * S;
    ctx.fillStyle = `rgba(255,255,255,${0.10 + dust() * 0.2})`;
    ctx.beginPath();
    ctx.arc(x, y + Math.sin(t * 0.8 + i) * 2 * S, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const scratchBase = (seed % 97) / 97;
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fillRect((scratchBase * w + t * 7 * S) % w, 0, 1 * S, h);

  // Vignette: soft, never black at the edge (the gate checks the edge band).
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.3, w * 0.5, h * 0.46, w * 1.05);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // In-film type: three anchors and three type treatments, clear of the
  // shared caption band (65.5%) and the news strap.
  const typeP = easeInOutCubic(clamp((t - 0.18) / 0.55, 0, 1));
  const tAlign = titleAnchor === 2 ? "center" : titleAnchor === 1 ? "right" : "left";
  const tx = titleAnchor === 2 ? w * 0.5 : titleAnchor === 1 ? w * 0.92 : w * 0.08;
  const ty = titleAnchor === 2 ? h * 0.73 : h * 0.12;
  ctx.save();
  ctx.globalAlpha = typeP * (0.55 + 0.45 * exit);
  ctx.translate((1 - typeP) * (titleAnchor === 1 ? 20 : -20) * S, (1 - typeP) * 18 * S + (1 - exit) * -14 * S);
  ctx.textAlign = tAlign;
  ctx.textBaseline = "top";
  ctx.fillStyle = pal.text;
  const face = titleCase === 2 ? "bold" : isToon || titleCase === 1 ? "bold" : "italic";
  const family = titleCase === 2 ? "Helvetica, Arial, sans-serif" : "Georgia, serif";
  ctx.font = `${face} ${(isToon ? 44 : titleCase === 1 ? 47 : 52) * S}px ${family}`;
  let title = c.title.length > 26 ? c.title.slice(0, 25) + "…" : c.title;
  if (titleCase > 0) title = title.toUpperCase();
  if (titleCase === 2) {
    ctx.fillStyle = pal.accent;
    const barX = titleAnchor === 2 ? tx - 24 * S : titleAnchor === 1 ? tx - 48 * S : tx;
    ctx.fillRect(barX, ty - 12 * S, 48 * S, 3 * S);
    ctx.fillStyle = pal.text;
  }
  ctx.fillText(title, tx, ty);
  if (c.subtitle) {
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = `${22 * S}px Georgia, serif`;
    const sub = c.subtitle.length > 40 ? c.subtitle.slice(0, 39) + "…" : c.subtitle;
    ctx.fillText(sub, tx, ty + 62 * S);
  }
  ctx.restore();
  // Flicker: a couple of percent, never a blank frame.
  ctx.fillStyle = `rgba(0,0,0,${(0.02 + 0.03 * hash(`${slug}:f${Math.floor(t * 12)}`)) * (1 - clamp(t, 0, 1) * 0.4)})`;
  ctx.fillRect(0, 0, w, h);
}

registerMedium({
  id: "film-stock",
  draw,
});
