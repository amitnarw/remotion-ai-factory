/**
 * src/methods/lemo/mediums/film-stock.ts - medium "film-stock".
 *
 * A full-bleed 9:16 frame that reads as shot footage rather than a slide:
 * a graded sky and horizon, a subject disc with halation, gate weave, film
 * grain, dust and the odd scratch. The style pack picks the grade and one of
 * six treatments (news package, CRT, silent, montage, cartoon, countdown);
 * everything else is deterministic from t and the slug.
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
): void {
  const c = content as FilmStockContent | undefined;
  if (!c) return;

  const S = w / 1080;
  const pal = style ? stylePalette(style.slug) : housePalette();
  const slug = style ? style.slug : "";
  const h1 = style ? hash(slug) : 0.5;
  const h2 = style ? hash(slug, 11) : 0.5;
  const seed = (c.seed ?? 1) >>> 0;

  const isNews = /news|telestrator|investigation|caption/.test(slug);
  const isCrt = /ascii|crt|backrooms/.test(slug);
  const isSilent = /silent|scratch/.test(slug);
  const isMontage = /kino|city-symphony|double/.test(slug);
  const isToon = /toon|cel-anime|rubber|scifi/.test(slug);
  const isCountdown = /countdown/.test(slug);

  // Grade: warm sepia, cold cyan or faded magenta. The style's own palette
  // supplies the accent; the grade supplies the rest.
  const tone = h1 < 0.34 ? "sepia" : h1 < 0.67 ? "cyan" : "magenta";
  const ink = tone === "sepia" ? "#2a1a0e" : tone === "cyan" ? "#0c2028" : "#241226";
  const sky = tone === "sepia" ? "#3a2414" : tone === "cyan" ? "#123039" : "#30142c";
  const glow = tone === "sepia" ? "#e8b667" : tone === "cyan" ? "#7fd7e6" : "#e58ac8";
  const paper = tone === "sepia" ? "#f4e5c8" : tone === "cyan" ? "#dff6fa" : "#f6dcee";

  // The whole scene (not the vignette) weaves by a pixel or two, per frame.
  const wx = (hash(`${slug}:${t.toFixed(2)}`, 3) - 0.5) * 3 * S;
  const wy = (hash(`${slug}:${t.toFixed(2)}`, 5) - 0.5) * 2 * S;

  ctx.save();
  ctx.translate(wx, wy);

  // Sky and ground.
  ctx.fillStyle = ink;
  ctx.fillRect(-4 * S, -4 * S, w + 8 * S, h + 8 * S);
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  grad.addColorStop(0, sky);
  grad.addColorStop(0.62, ink);
  grad.addColorStop(1, ink);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // The subject: a low sun/moon with halation. Position varies by style.
  const sx = w * (0.28 + h2 * 0.44);
  const sy = h * (0.34 + (isCrt ? 0.1 : 0));
  const sr = w * (0.13 + h2 * 0.05);
  const halo = ctx.createRadialGradient(sx, sy, sr * 0.3, sx, sy, sr * 3.2);
  halo.addColorStop(0, `${glow}55`);
  halo.addColorStop(0.45, `${glow}18`);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(sx - sr * 3.2, sy - sr * 3.2, sr * 6.4, sr * 6.4);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();

  // Horizon and three ground bands.
  const horizon = h * 0.56;
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(0, horizon, w, h - horizon);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.03 + i * 0.012})`;
    ctx.fillRect(0, horizon + (h - horizon) * (0.2 + i * 0.24), w, 1.5 * S);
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
        ctx.fillRect(bx, horizon - bh, bw, bh);
        ctx.fillStyle = `rgba(255,220,160,${0.25 + rng() * 0.35})`;
        for (let k = 0; k < 4; k++) {
          if (rng() > 0.45) ctx.fillRect(bx + 4 * S + k * bw * 0.2, horizon - bh + 8 * S + k * 7 * S, 2 * S, 2 * S);
        }
      }
    }
  } else if (isToon) {
    // Flat cartoon sky, speed lines and a simple character.
    const cx = w * 0.5;
    const cy = h * 0.62;
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 2 * S;
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + t * 0.15;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * w * 0.22, cy + Math.sin(a) * w * 0.22);
      ctx.lineTo(cx + Math.cos(a) * w * 0.7, cy + Math.sin(a) * w * 0.7);
      ctx.stroke();
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.1, w * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.arc(cx, cy - w * 0.14, w * 0.085, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(cx - w * 0.028, cy - w * 0.16, w * 0.009, 0, Math.PI * 2);
    ctx.arc(cx + w * 0.028, cy - w * 0.16, w * 0.009, 0, Math.PI * 2);
    ctx.fill();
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

  // Halation leak from the top corner.
  const leak = ctx.createRadialGradient(w * 1.05, -h * 0.05, 0, w * 1.05, -h * 0.05, w * 0.7);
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
  // Dust and a hairline scratch, changing at 8 fps like real stock.
  const dust = RNG(seed ^ (Math.floor(t * 8) % 4093));
  for (let i = 0; i < 26; i++) {
    const x = dust() * w;
    const y = dust() * h;
    const r = (0.6 + dust() * 2.2) * S;
    ctx.fillStyle = `rgba(255,255,255,${0.12 + dust() * 0.2})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fillRect(dust() * w, 0, 1 * S, h);

  // Vignette: soft, never black at the edge (the gate checks the edge band).
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.3, w * 0.5, h * 0.46, w * 1.05);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // In-film type, top third, clear of the shared caption band (65.5%).
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = pal.text;
  ctx.font = `${isToon ? "bold" : "italic"} ${(isToon ? 44 : 52) * S}px Georgia, serif`;
  const title = c.title.length > 26 ? c.title.slice(0, 25) + "…" : c.title;
  ctx.fillText(title, w * 0.08, h * 0.12);
  if (c.subtitle) {
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = `${22 * S}px Georgia, serif`;
    const sub = c.subtitle.length > 40 ? c.subtitle.slice(0, 39) + "…" : c.subtitle;
    ctx.fillText(sub, w * 0.08, h * 0.12 + 62 * S);
  }
  // Flicker: a couple of percent, never a blank frame.
  ctx.fillStyle = `rgba(0,0,0,${(0.02 + 0.03 * hash(`${slug}:f${Math.floor(t * 12)}`)) * (1 - clamp(t, 0, 1) * 0.4)})`;
  ctx.fillRect(0, 0, w, h);
}

registerMedium({
  id: "film-stock",
  draw,
});
