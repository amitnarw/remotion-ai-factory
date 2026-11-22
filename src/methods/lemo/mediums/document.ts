/**
 * src/methods/lemo/mediums/document.ts — medium "document".
 *
 * Draws document panels on a desk. The pack number picks the sheet layout
 * (single hero / stacked stack / split columns / 2x2 grid), the ground (dark
 * desk vs light page), the header treatment (kicker, top bar, side spine) and
 * the accent device (edge bar, top rule, corner tab). The key line keeps a
 * marker highlight. A slow camera push and a wide reading-light sweep keep the
 * hold moving. Pure in t and duration: identical inputs always produce
 * identical frames. The draw function is inlined into scene.js and may only
 * reference its parameters and scene.js globals.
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

function draw(
  ctx: CanvasRenderingContext2D,
  t: number,
  w: number,
  h: number,
  content: unknown,
  style: LemoPack | null,
  duration: number,
): void {
  const c = content as DocumentContent | undefined;
  if (!c || c.items.length === 0) return;

  const pal = style ? stylePalette(style.slug) : housePalette();
  const S = w / 1080;
  const num = style ? style.num : 67;

  // Structure: four sheet layouts, two grounds, three headers, three accents.
  const layout = num % 4;
  const lightGround = num % 2 === 1;
  const header = Math.floor(num / 3) % 3;
  const accent = Math.floor(num / 2) % 3;
  const panels = layout === 0 ? 1 : layout === 1 ? 3 : layout === 2 ? 2 : 4;

  const IN = clamp(0.44 + duration * 0.03, 0.4, 0.7);
  const OUT = clamp(0.26 + duration * 0.02, 0.25, 0.45);
  const enter = easeInOutCubic(clamp(t / IN, 0, 1));
  const exit = easeInOutCubic(clamp((duration - t) / OUT, 0, 1));
  const alpha = enter * (0.55 + 0.45 * exit);

  const desk = lightGround ? "#e9e2d2" : pal.bg;
  const deskInk = lightGround ? "#26211a" : pal.text;
  const panel = lightGround ? "#fbf8f0" : "#f7f3ec";
  const panelInk = "#26211a";
  const hair = lightGround ? "rgba(38,33,26,0.16)" : "rgba(0,0,0,0.12)";

  // Desk and grain stay full-bleed.
  ctx.fillStyle = desk;
  ctx.fillRect(0, 0, w, h);

  const rng = RNG(0x1a1410 ^ (Math.floor(t * 10) % 1000));
  for (let i = 0; i < 500; i++) {
    const g = rng() * 18;
    ctx.fillStyle = lightGround
      ? `rgba(40,30,15,${g / 255 * 0.05})`
      : `rgba(255,255,255,${g / 255 * 0.04})`;
    ctx.fillRect(rng() * w, rng() * h, 1, 1);
  }

  // Reading-light sweep: two broad bands travel across the desk through the
  // hold. They change a wide area on either ground, so the gate sees motion
  // at 270x480 rather than a drifting hairline.
  const sweepX = w * (((t * 0.19) % 1.3) - 0.15);
  const bandW = w * 0.34;
  const darkBand = ctx.createLinearGradient(sweepX - bandW / 2, 0, sweepX + bandW / 2, 0);
  darkBand.addColorStop(0, "rgba(0,0,0,0)");
  darkBand.addColorStop(0.5, "rgba(0,0,0,0.11)");
  darkBand.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = darkBand;
  ctx.fillRect(sweepX - bandW / 2, 0, bandW, h);
  const brightX = sweepX - w * 0.28;
  const lightBand = ctx.createLinearGradient(brightX - bandW / 2, 0, brightX + bandW / 2, 0);
  lightBand.addColorStop(0, "rgba(255,255,255,0)");
  lightBand.addColorStop(0.5, "rgba(255,255,255,0.10)");
  lightBand.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = lightBand;
  ctx.fillRect(brightX - bandW / 2, 0, bandW, h);

  // Camera: a slow push over the whole sheet.
  const cam = 1.006 + 0.032 * clamp(t / Math.max(0.5, duration), 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(w / 2, h / 2);
  ctx.scale(cam, cam);
  ctx.translate(-w / 2, -h / 2);

  // Header: kicker, top bar, or a full-height side spine.
  const spineW = header === 2 ? w * 0.12 : 0;
  if (header === 1) {
    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, 0, w, h * 0.09);
    if (c.title) {
      ctx.fillStyle = "#191510";
      ctx.font = `bold ${28 * S}px Arial, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(c.title.slice(0, 44), w * 0.06, h * 0.045);
    }
  } else if (header === 2) {
    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, 0, spineW, h);
    ctx.save();
    ctx.translate(spineW * 0.62, h * 0.92);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#191510";
    ctx.font = `bold ${26 * S}px Arial, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText((c.title ?? "DOCUMENT").slice(0, 34), 0, 0);
    ctx.restore();
  } else if (c.title) {
    const tp = easeInOutCubic(clamp((t - 0.02) / 0.5, 0, 1));
    ctx.globalAlpha = alpha * tp;
    ctx.fillStyle = deskInk;
    ctx.font = `bold ${28 * S}px Georgia, serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(c.title.slice(0, 44), w * 0.07, h * 0.075);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(w * 0.07, h * 0.086, w * 0.2 * tp, 3 * S);
    ctx.globalAlpha = alpha;
  }

  // Panel rectangles, one per layout. Arrays keep the draw free of callbacks.
  const leftM = spineW + w * 0.06;
  const rightM = w * 0.06;
  const topM = header === 1 ? h * 0.135 : h * 0.12;
  const botM = h * 0.08;
  const availW = w - leftM - rightM;
  const availH = h - topM - botM;
  const gap = w * 0.025;
  const pxs: number[] = [0, 0, 0, 0];
  const pys: number[] = [0, 0, 0, 0];
  const pws: number[] = [0, 0, 0, 0];
  const phs: number[] = [0, 0, 0, 0];
  if (layout === 0) {
    pxs[0] = leftM + availW * 0.05;
    pys[0] = topM + availH * 0.05;
    pws[0] = availW * 0.9;
    phs[0] = availH * 0.84;
  } else if (layout === 1) {
    const rowH = (availH - gap * 2) / 3;
    for (let i = 0; i < 3; i++) {
      pxs[i] = leftM + (i % 2 === 0 ? 0 : gap);
      pys[i] = topM + i * (rowH + gap);
      pws[i] = availW - gap;
      phs[i] = rowH;
    }
  } else if (layout === 2) {
    pxs[0] = leftM;
    pys[0] = topM;
    pws[0] = availW * 0.56;
    phs[0] = availH;
    pxs[1] = leftM + availW * 0.6;
    pys[1] = topM + availH * 0.12;
    pws[1] = availW * 0.4;
    phs[1] = availH * 0.82;
  } else {
    const cw = (availW - gap) / 2;
    const ch = (availH - gap) / 2;
    for (let i = 0; i < 4; i++) {
      pxs[i] = leftM + (i % 2) * (cw + gap);
      pys[i] = topM + Math.floor(i / 2) * (ch + gap);
      pws[i] = cw;
      phs[i] = ch;
    }
  }

  const tags = ["OBSERVATION", "EVIDENCE", "DETAIL", "NOTE"];
  const stagger = Math.min(0.16, 0.7 / Math.max(1, panels));
  const base = c.items[0]!;
  const bodyWords = (base.body || "No body copy").split(" ");

  for (let i = 0; i < panels; i++) {
    const item = c.items[i % c.items.length]!;
    const px = pxs[i]!;
    const py = pys[i]!;
    const pw = pws[i]!;
    const ph = phs[i]!;
    const p = easeInOutCubic(clamp((t - 0.1 - i * stagger) / 0.55, 0, 1));
    if (p <= 0) continue;
    const settle = 1 - Math.pow(1 - p, 3);
    const dir = i % 2 === 0 ? 1 : -1;
    const dx = dir * 60 * S * (1 - settle) + Math.sin(t * 1.05 + i) * 4 * S;
    const dy = 30 * S * (1 - settle) + Math.cos(t * 0.9 + i) * 3 * S;

    ctx.save();
    ctx.globalAlpha = alpha * p;
    ctx.translate(px + dx, py + dy);
    ctx.rotate(dir * 0.028 * (1 - settle));

    ctx.fillStyle = "rgba(0,0,0,0.26)";
    ctx.fillRect(7 * S, 8 * S, pw, ph);
    ctx.fillStyle = panel;
    ctx.fillRect(0, 0, pw, ph);

    // Accent device: left edge bar, top rule, or corner tab.
    if (accent === 0) {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(0, 0, 7 * S, ph);
    } else if (accent === 1) {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(0, 0, pw, 6 * S);
    } else {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(pw - 54 * S, 0, 54 * S, 34 * S);
      ctx.fillStyle = panelInk;
      ctx.font = `bold ${15 * S}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i + 1).padStart(2, "0"), pw - 27 * S, 17 * S);
    }

    // Card copy: tag, title, rule, key-line highlight, body lines.
    const inset = accent === 0 ? 20 * S : 14 * S;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = lightGround ? "rgba(38,33,26,0.6)" : "rgba(38,33,26,0.55)";
    ctx.font = `${12 * S}px monospace`;
    ctx.fillText(tags[i % tags.length]!, inset, 12 * S);

    const title = i === 0 ? item.title : (bodyWords.slice(i * 2, i * 2 + 3).join(" ") || item.title);
    ctx.fillStyle = panelInk;
    ctx.font = `bold ${(layout === 0 ? 34 : 22) * S}px Georgia, serif`;
    ctx.fillText(title.slice(0, 34), inset, 32 * S);
    const tw = ctx.measureText(title.slice(0, 34)).width;
    const ruleP = easeInOutCubic(clamp((t - 0.42 - i * 0.14) / 0.45, 0, 1));
    ctx.fillStyle = pal.accent;
    ctx.fillRect(inset, 62 * S, Math.min(tw, pw - inset * 2) * ruleP, 2 * S);

    // Body, clipped inside the card.
    ctx.save();
    ctx.beginPath();
    ctx.rect(inset, 74 * S, pw - inset * 2, ph - 84 * S);
    ctx.clip();
    ctx.fillStyle = panelInk;
    ctx.font = `${14 * S}px Georgia, serif`;
    const keyP = easeInOutCubic(clamp((t - 0.6 - i * 0.14) / 0.5, 0, 1));
    if (i === 0 && keyP > 0) {
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha = alpha * p * 0.26 * (0.6 + 0.4 * Math.sin(t * 1.7));
      ctx.fillRect(inset - 4 * S, 76 * S, (pw - inset * 2 + 8 * S) * keyP, 20 * S);
      ctx.globalAlpha = alpha * p;
      ctx.fillStyle = panelInk;
    }
    const charW = Math.max(8, Math.floor((pw - inset * 2) / (7.4 * S)));
    let cursor = i === 0 ? 0 : (i * 53) % Math.max(1, base.body.length);
    const lineH = 20 * S;
    const maxLines = Math.max(1, Math.floor((ph - 84 * S) / lineH));
    for (let li = 0; li < maxLines; li++) {
      if (cursor >= base.body.length) break;
      let line = base.body.slice(cursor, cursor + charW);
      if (li === 0 && i > 0) line = line.toUpperCase();
      ctx.fillText(line, inset, 78 * S + li * lineH);
      cursor += charW;
    }
    ctx.restore();

    // Footer hairline and a page number.
    ctx.fillStyle = hair;
    ctx.fillRect(inset, ph - 20 * S, pw - inset * 2, 1 * S);
    ctx.fillStyle = "rgba(38,33,26,0.5)";
    ctx.font = `${11 * S}px monospace`;
    ctx.textAlign = "right";
    ctx.fillText(String(i + 1).padStart(2, "0") + "/" + String(panels).padStart(2, "0"), pw - inset, ph - 16 * S);

    ctx.restore();
  }

  ctx.restore();
}

registerMedium({
  id: "document",
  draw,
});
