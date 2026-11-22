/**
 * src/methods/lemo/renderer.ts — method C's 2D canvas renderer.
 *
 * Same three standard pieces as method B's renderer, but for flat 2D canvas
 * (no Three.js, no esbuild bundle — the drawing code is inlined):
 *
 *   1. Write one self-contained film.html with all medium drawing code.
 *   2. Serve it on localhost (Chrome refuses ES modules over file://).
 *   3. Playwright drives installed Chrome, stepping window.renderAt(t)
 *      frame by frame and piping PNGs into ffmpeg.
 *
 * Determinism: every frame derives from t alone. All scatter uses seeded
 * RNG/hash, so the same spec always produces identical frames.
 *
 * Isolation: this directory imports nothing from factory, animation or
 * cinematic. It reads only src/shared/captions/overlay.ts (shared captions)
 * and src/methods/lemo/* (its own packs and media).
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import type { CaptionLook } from "../../generator/caption-style";
import { captionCentrePct, captionScale, centredTextMargin } from "../../generator/layout";
import type { SceneCaption } from "../../shared/captions/overlay";
import type { LemoPack } from "./packs";
import { LEMO_PACKS } from "./packs";

export interface LemoSceneData {
  title: string;
  fps: number;
  /** Seconds. */
  duration: number;
  width: number;
  height: number;
  /** One segment per beat: medium, style pack, and medium-specific content. */
  segments: LemoSegment[];
  /** Shared captions (same spec.captions, same CaptionLook as factory/B/D). */
  captions?: SceneCaption[];
  captionLook?: CaptionLook;
  captionsEnabled?: boolean;
}

export interface LemoSegment {
  /** Seconds, ascending, no gaps. */
  from: number;
  /** Seconds, exclusive end. */
  to: number;
  /** Medium id: "type-only" | "chart" | "diagram" | "document" | … */
  medium: string;
  /** Style pack slug (treatment applied on top of the medium). */
  style: string;
  /** Medium-specific content to render. */
  content: unknown;
}

/** A medium renderer draws one 2D frame at time t (seconds within its segment). */
export interface MediumRenderer {
  id: string;
  /**
   * Draw frame at time t (0 <= t <= duration). Pure in t: duration is passed
   * in so the medium can time an entrance, a hold and an exit across the
   * segment instead of guessing a fixed hold length.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    t: number,
    w: number,
    h: number,
    content: unknown,
    style: LemoPack | null,
    duration: number,
  ): void;
  /** Optional expensive precompute (deterministic, runs once per segment). */
  prep?(content: unknown, duration: number): unknown;
}

/** Registered medium renderers. */
export const MEDIUMS: Record<string, MediumRenderer> = {};

/** Register a medium renderer. */
export function registerMedium(renderer: MediumRenderer): void {
  MEDIUMS[renderer.id] = renderer;
}

/** Get a registered medium renderer, or null when unknown. */
export function getMedium(id: string): MediumRenderer | null {
  return MEDIUMS[id] ?? null;
}

export interface RenderOptions {
  data: LemoSceneData;
  workDir: string;
  out: string;
  scale?: number;
  workers?: number;
  log?: (line: string) => void;
  onProgress?: (done: number, total: number) => void;
}

export interface RenderResult {
  path: string;
  frames: number;
  seconds: number;
  width: number;
  height: number;
}

/** A full ffmpeg: Remotion's bundled build is stripped, so never use it here. */
const FFMPEG_CANDIDATES = [
  process.env.LEMO_FFMPEG,
  "C:\\Users\\Narwal\\AppData\\Local\\Programs\\Open Design\\resources\\app\\node_modules\\@ffmpeg-installer\\win32-x64\\ffmpeg.exe",
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
  "/usr/bin/ffmpeg",
].filter(Boolean) as string[];

let cachedFfmpeg: string | null = null;

function ffmpegBin(): string {
  if (cachedFfmpeg) return cachedFfmpeg;
  cachedFfmpeg = "ffmpeg";
  for (const c of FFMPEG_CANDIDATES) {
    if (c !== "ffmpeg" && existsSync(c)) {
      cachedFfmpeg = c;
      break;
    }
  }
  return cachedFfmpeg;
}

/** The full ffmpeg the renderer uses. Callers that decode MP4s must use it
 *  too: Remotion's bundled binary has no decoders. */
export function lemoFfmpeg(): string {
  return ffmpegBin();
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
};

/** Serve one directory on 127.0.0.1:<ephemeral port>. */
async function serve(root: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer(async (req, res) => {
    try {
      const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
      const file = resolve(root, rel === "/" ? "film.html" : rel.replace(/^\/+/, ""));
      if (!file.startsWith(resolve(root))) {
        res.writeHead(403).end("forbidden");
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

const HTML = `<!doctype html>
<html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style>
<link rel="icon" href="data:,">
</head><body>
<canvas id="c"></canvas>
<div id="ui"></div>
<script>window.__SCENE_DATA__ = __DATA__;</script>
<script type="module" src="./scene.js"></script>
</body></html>`;

/** Build film.html + scene.js into workDir. No esbuild: scene.js is inline JS. */
export function prepare(workDir: string, data: LemoSceneData, sceneJs: string, scale = 1): string {
  const width = Math.round(data.width * scale);
  const height = Math.round(data.height * scale);
  const scaledData = { ...data, width, height };
  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, "scene.js"), sceneJs);
  const html = HTML.replace("__DATA__", JSON.stringify(scaledData))
    .replace('<canvas id="c"></canvas>', `<canvas id="c" width="${width}" height="${height}"></canvas>`);
  writeFileSync(join(workDir, "film.html"), html);
  return join(workDir, "film.html");
}

async function openPage(browser: Browser, url: string, width: number, height: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error("[lemo] page error:", e.message));
  page.on("console", (m) => console.log(`[lemo page] ${m.type()}:`, m.text()));
  await page.goto(url);
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true, null, {
    timeout: 120_000,
  });
  return page;
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let ferr = "";
    p.stderr.on("data", (d) => {
      ferr += String(d);
      if (ferr.length > 8000) ferr = ferr.slice(-8000);
    });
    p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`${cmd} exited ${code}\n${ferr}`))));
  });
}

/** Render [0, duration) seconds of silent MP4, one segment per beat. */
export async function renderLemo(opts: RenderOptions): Promise<RenderResult> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const { data } = opts;
  const width = Math.round(data.width * (opts.scale ?? 1));
  const height = Math.round(data.height * (opts.scale ?? 1));
  const fps = data.fps;
  const frames = Math.round(data.duration * fps);
  const workers = Math.max(1, Math.min(opts.workers ?? 3, frames));

  const workDir = opts.workDir;
  rmSync(join(workDir, "frames"), { recursive: true, force: true });
  mkdirSync(join(workDir, "frames"), { recursive: true });

  // Build scene.js: register all mediums, then renderAt(t) picks the active
  // segment and calls its medium's draw function.
  const scaledData = { ...data, width, height };
  const sceneJs = buildSceneJs(scaledData);
  prepare(workDir, scaledData, sceneJs, 1);
  const site = await serve(workDir);
  const t0 = Date.now();
  log(`[lemo] ${frames} frames at ${width}x${height}, ${fps} fps, ${workers} workers`);

  const browser = await chromium.launch({ channel: "chrome", args: [] });
  let done = 0;
  try {
    const per = Math.ceil(frames / workers);
    const segments: string[] = [];
    await Promise.all(
      Array.from({ length: workers }, (_, w) => w).map(async (w) => {
        const first = w * per;
        const last = Math.min(frames, first + per);
        if (first >= last) return;
        const seg = join(workDir, "frames", `seg${w}.mp4`);
        segments[w] = seg;
        const ff = spawn(
          ffmpegBin(),
          [
            "-y", "-loglevel", "error",
            "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18",
            "-pix_fmt", "yuv420p", "-r", String(fps), seg,
          ],
          { stdio: ["pipe", "ignore", "pipe"] },
        );
        let ferr = "";
        ff.stderr.on("data", (d) => {
          ferr += String(d);
          if (ferr.length > 4000) ferr = ferr.slice(-4000);
        });
        const closed = new Promise<void>((ok, fail) =>
          ff.on("close", (c) => (c === 0 ? ok() : fail(new Error(`ffmpeg worker ${w} exited ${c}\n${ferr}`)))),
        );
        const page = await openPage(browser, site.url, width, height);
        for (let f = first; f < last; f++) {
          await page.evaluate((t) => (window as unknown as { renderAt: (t: number) => void }).renderAt(t), f / fps);
          const png = await page.screenshot({ type: "png" });
          if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once("drain", r));
          opts.onProgress?.(++done, frames);
        }
        ff.stdin.end();
        await closed;
        await page.close();
      }),
    );

    const list = join(workDir, "frames", "list.txt");
    writeFileSync(list, segments.filter(Boolean).map((s) => `file '${resolve(s)}'`).join("\n"));
    mkdirSync(dirname(opts.out), { recursive: true });
    await run(ffmpegBin(), [
      "-y", "-loglevel", "error",
      "-f", "concat", "-safe", "0", "-i", list,
      "-c", "copy", "-an", "-movflags", "+faststart", opts.out,
    ]);
    const seconds = (Date.now() - t0) / 1000;
    log(`[lemo] done in ${seconds.toFixed(0)} s -> ${opts.out}`);
    return { path: opts.out, frames, seconds, width, height };
  } finally {
    await browser.close();
    await site.close();
  }
}

/** Build the scene.js bundle: medium registrations + renderAt(t). */
function buildSceneJs(data: LemoSceneData): string {
  // Collect the packs actually used in segments, so style lookups work.
  const usedSlugs = [...new Set(data.segments.map((s) => s.style))];
  const packsJson = JSON.stringify(usedSlugs.map((slug) => findPackBySlug(slug)));
  const segmentsJson = JSON.stringify(data.segments);
  const captionsJson = JSON.stringify(data.captions ?? []);
  const look = data.captionLook
    ? {
        ...data.captionLook,
        // Same placement and size as the shared overlay (captionLayout):
        // the position is a name, not a number, so resolve it here in Node.
        centerPct:
          captionCentrePct(data.captionLook.position, data.width, data.height) +
          data.captionLook.offsetPct,
        scale: captionScale(data.width, data.height),
        marginPct: centredTextMargin(data.width, data.height) * 100,
      }
    : null;
  const captionLookJson = JSON.stringify(look);

  // Inline each medium's drawing code as a string, then register it.
  // Each draw function gets a unique name (draw_<mediumId>) so they don't
  // collide when inlined into the same script scope. Hyphens become
  // underscores so the name is a valid JS identifier. Each is registered via
  // registerMedium() so renderAt can look it up by medium id.
  const mediumCode = Object.values(MEDIUMS)
    .map((m) => {
      const name = `draw_${m.id.replace(/-/g, "_")}`;
      const src = m.draw
        .toString()
        .replace(/function draw\(/, `function ${name}(`)
        .replace(`id: "${m.id}", draw`, `id: "${m.id}", draw: ${name}`);
      return `// ===== medium:${m.id} =====\n${src}\nregisterMedium({ id: "${m.id}", draw: ${name} });\n`;
    })
    .join("\n");

  const lines: string[] = [];
  const w = (s: string) => lines.push(s);
  w("'use strict';");
  w("");
  w("// ===== infrastructure =====");
  w("const MEDIUMS = {};");
  w("function registerMedium(r) { MEDIUMS[r.id] = r; }");
  w("");
  w("// ===== medium registrations =====");
  w(mediumCode);
  w("");
  w("// ===== scene data =====");
  w(`const DATA = ${JSON.stringify({
    title: data.title,
    fps: data.fps,
    duration: data.duration,
    width: data.width,
    height: data.height,
  })};`);
  w(`const SEGMENTS = ${segmentsJson};`);
  w(`const CAPTIONS = ${captionsJson};`);
  w(`const CAPTION_LOOK = ${captionLookJson};`);
  w(`const PACKS = ${packsJson};`);
  w("");
  w("// ===== helpers =====");
  w("function seg(t, a, b) { return Math.max(0, Math.min(1, (t - a) / Math.max(1e-6, b - a))); }");
  w("function easeInOutCubic(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }");
  w("function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }");
  w("function lerp(a, b, t) { return a + (b - a) * t; }");
  w("");
  w("// Seeded LCG: same seed -> same sequence, deterministic across runs.");
  w("let RNG_STATE = 0x243f6a88;");
  w("function RNG(seed) { RNG_STATE = (RNG_STATE * 1664525 + seed + 1013904223) >>> 0; return () => { RNG_STATE = (RNG_STATE * 1664525 + 1013904223) >>> 0; return RNG_STATE / 0xffffffff; }; }");
  w("function hash(s, seed = 0) { let h = seed ^ 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0; } return h / 0xffffffff; }");
  w("");
  w("// ===== style guide (house look shared across all lemo styles in one video) =====");
  w("function housePalette() {");
  w('  // One palette per video: deep warm background, near-white text, copper accent.');
  w('  return { bg: "#1a1410", text: "#f7f3ec", accent: "#b4683d", ink: "#4a3a2e" };');
  w("}");
  w("function houseGrain() { return 0.04; } // noise opacity");
  w("function houseTempo() { return 3.2; } // seconds per hold beat");
  w("");
  w("// Style-specific palette override: deterministic from slug.");
  w("function stylePalette(slug) {");
  w("  const h = hash(slug || \"default\");");
  w("  const hue = Math.floor(h * 360);");
  w("  return {");
  w('    bg: "hsl(" + hue + ", 14%, 10%)",');
  w('    text: "hsl(" + ((hue + 180) % 360) + ", 72%, 90%)",');
  w('    accent: "hsl(" + ((hue + 90) % 360) + ", 58%, 58%)",');
  w('    ink: "hsl(" + ((hue + 60) % 360) + ", 40%, 30%)"');
  w("  };");
  w("}");
  w("");
  w("// Look up a pack by slug from the injected list.");
  w("function findPackBySlugInScene(slug) {");
  w("  for (const p of PACKS) if (p.slug === slug) return p;");
  w("  return null;");
  w("}");
  w("");
  w("// ===== captions (shared overlay, same as factory/B/D) =====");
  w("let captionRoot = null;");
  w("let captionScrim = null;");
  w("let captionOuter = null;");
  w("let captionBlock = null;");
  w("let captionActive = -1;");
  w("");
  w("function mountCaptions() {");
  w("  const root = document.createElement('div');");
  w("  root.id = 'lemo-captions';");
  w("  Object.assign(root.style, { position: 'fixed', inset: '0', overflow: 'hidden', pointerEvents: 'none', zIndex: '20' });");
  w("  const scrim = document.createElement('div');");
  w("  scrim.id = 'lemo-caption-scrim';");
  w("  Object.assign(scrim.style, { position: 'fixed', left: '0', right: '0', pointerEvents: 'none', zIndex: '19', display: 'none' });");
  w("  const outer = document.createElement('div');");
  w("  Object.assign(outer.style, { position: 'absolute', display: 'flex', justifyContent: 'center' });");
  w("  const block = document.createElement('div');");
  w("  Object.assign(block.style, { maxWidth: '100%', textAlign: 'center' });");
  w("  outer.appendChild(block);");
  w("  root.appendChild(outer);");
  w("  document.body.appendChild(scrim);");
  w("  document.body.appendChild(root);");
  w("  captionRoot = root;");
  w("  captionScrim = scrim;");
  w("  captionOuter = outer;");
  w("  captionBlock = block;");
  w("}");
  w("");
  w("function updateCaptions(t) {");
  w("  const index = CAPTIONS.findIndex((c) => t >= c.from && t <= c.to);");
  w("  if (index === captionActive) {");
  w("    if (captionActive >= 0) {");
  w("      const local = Math.max(0, t - CAPTIONS[captionActive].from);");
  w("      const enter = Math.min(1, local / 0.25);");
  w("      captionBlock.style.opacity = String(enter);");
  w("      captionBlock.style.transform = 'translateY(-50%)';");
  w("    }");
  w("    return;");
  w("  }");
  w("  captionActive = index;");
  w("  if (captionActive < 0) {");
  w("    captionRoot.style.display = 'none';");
  w("    captionScrim.style.display = 'none';");
  w("    captionBlock.textContent = '';");
  w("    return;");
  w("  }");
  w("  const c = CAPTIONS[captionActive];");
  w("  captionRoot.style.display = 'block';");
  w("  captionBlock.textContent = '';");
  w("  for (const [i, w] of c.text.split(/\\s+/).filter(Boolean).entries()) {");
  w("    if (i > 0) captionBlock.appendChild(document.createTextNode(' '));");
  w("    const span = document.createElement('span');");
  w("    span.textContent = w;");
  w("    captionBlock.appendChild(span);");
  w("  }");
  w("  const l = CAPTION_LOOK;");
  w("  Object.assign(captionBlock.style, {");
  w("    fontFamily: 'Georgia, serif',");
  w("    fontWeight: String(l?.weight ?? 400),");
  w("    fontStyle: l?.italic ? 'italic' : 'normal',");
  w("    textTransform: l?.uppercase ? 'uppercase' : 'none',");
  w("    fontSize: (l?.size ?? 38) * (l?.scale ?? 1) + 'px',");
  w("    lineHeight: '1.2',");
  w("    color: l?.color ?? '#ffffff',");
  w("    textShadow: l?.shadow ? '0 1px 3px rgba(0,0,0,0.7)' : 'none',");
  w("  });");
  w("  Object.assign(captionOuter.style, {");
  w("    top: (l?.centerPct ?? 67) + '%',");
  w("    left: (l?.marginPct ?? 4) + '%',");
  w("    right: (l?.marginPct ?? 4) + '%',");
  w("  });");
  w("  const cp = l?.centerPct ?? 67;");
  w("  Object.assign(captionScrim.style, {");
  w("    display: 'block',");
  w("    top: Math.max(0, cp - 12) + '%',");
  w("    height: '24%',");
  w("    background: 'linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.26) 45%, rgba(0,0,0,0.26) 55%, rgba(0,0,0,0))',");
  w("  });");
  w("  const local = Math.max(0, t - c.from);");
  w("  const enter = Math.min(1, local / 0.25);");
  w("  captionBlock.style.opacity = String(enter);");
  w("  captionBlock.style.transform = 'translateY(-50%)';");
  w("}");
  w("");
  w("// ===== render loop =====");
  w("function segmentAt(t) {");
  w("  for (const s of SEGMENTS) {");
  w("    if (t >= s.from && t < s.to) return s;");
  w("  }");
  w("  return SEGMENTS[SEGMENTS.length - 1];");
  w("}");
  w("");
  w("function drawSegment(g, s, t) {");
  w("  // Every segment draw starts from the same seed, so a frame's texture");
  w("  // does not depend on whether a transition drew an outgoing segment first.");
  w("  RNG_STATE = 0x243f6a88;");
  w("  const renderer = MEDIUMS[s.medium ?? \"type-only\"];");
  w("  if (!renderer) return;");
  w("  const style = findPackBySlugInScene(s.style ?? \"art-deco\");");
  w("  const duration = Math.max(0.001, s.to - s.from);");
  w("  renderer.draw(g, t, DATA.width, DATA.height, s.content, style ?? null, duration);");
  w("}");
  w("");
  w("const TRANSITION = 0.4; // seconds of designed overlap at every boundary");
  w("let transCanvas = null;");
  w("");
  w("function renderAt(t) {");
  w("  const canvas = document.getElementById('c');");
  w("  const g = canvas?.getContext('2d');");
  w("  if (!g) return;");
  w("  g.setTransform(1, 0, 0, 1, 0, 0);");
  w("  g.globalAlpha = 1;");
  w("  g.globalCompositeOperation = 'source-over';");
  w("  g.fillStyle = '#000';");
  w("  g.fillRect(0, 0, DATA.width, DATA.height);");
  w("");
  w("  // Every frame starts from the same RNG seed, so renderAt(t) is a pure");
  w("  // function of t even when the page is scrubbed out of order.");
  w("  RNG_STATE = 0x243f6a88;");
  w("");
  w("  const s = segmentAt(t);");
  w("  const localT = t - s.from;");
  w("  const index = SEGMENTS.indexOf(s);");
  w("  if (index > 0 && localT < TRANSITION) {");
  w("    // Cross-dissolve with a small directional drift. The outgoing segment");
  w("    // is drawn at the end of its own life; the incoming one is painted to");
  w("    // an offscreen canvas so the dissolve alpha survives a medium's own");
  w("    // globalAlpha changes. Two segment draws at most, never a black frame.");
  w("    const p = easeInOutCubic(clamp(localT / TRANSITION, 0, 1));");
  w("    const prev = SEGMENTS[index - 1];");
  w("    drawSegment(g, prev, prev.to - prev.from);");
  w("    if (!transCanvas) {");
  w("      transCanvas = document.createElement('canvas');");
  w("      transCanvas.width = DATA.width;");
  w("      transCanvas.height = DATA.height;");
  w("    }");
  w("    const tg = transCanvas.getContext('2d');");
  w("    tg.setTransform(1, 0, 0, 1, 0, 0);");
  w("    tg.globalAlpha = 1;");
  w("    tg.globalCompositeOperation = 'source-over';");
  w("    tg.clearRect(0, 0, DATA.width, DATA.height);");
  w("    drawSegment(tg, s, localT);");
  w("    g.save();");
  w("    g.globalAlpha = p;");
  w("    g.translate((1 - p) * (index % 2 === 0 ? -1 : 1) * DATA.width * 0.018, 0);");
  w("    g.drawImage(transCanvas, 0, 0);");
  w("    g.restore();");
  w("  } else {");
  w("    drawSegment(g, s, localT);");
  w("  }");
  w("");
  w("  updateCaptions(t);");
  w("}");
  w("");
  w("window.VIDEO = { width: DATA.width, height: DATA.height, fps: DATA.fps, duration: DATA.duration };");
  w("window.__ready = true;");
  w("window.renderAt = renderAt;");
  w("if (typeof mountCaptions === 'function') mountCaptions();");
  w("");
  return lines.join("\n");
}

/** A flat measurement of one rendered canvas, used by the stills gate. */
export interface FrameProbe {
  width: number;
  height: number;
  edgeMean: number;
  edgeBlack: number;
  sides: { top: number; right: number; bottom: number; left: number };
  frameStd: number;
  frameMean: number;
}

export interface StillsOptions {
  data: LemoSceneData;
  workDir: string;
  times: number[];
  scale?: number;
  log?: (line: string) => void;
}

export interface StillsResult {
  width: number;
  height: number;
  files: string[];
  probes: FrameProbe[];
}

/** PNG stills plus a programmatic no-letterbox probe for each. */
export async function stillsLemo(opts: StillsOptions): Promise<StillsResult> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const scale = opts.scale ?? 1;
  const { data } = opts;
  const width = Math.round(data.width * scale);
  const height = Math.round(data.height * scale);
  const scaledData = { ...data, width, height };

  const workDir = opts.workDir;
  mkdirSync(workDir, { recursive: true });
  const sceneJs = buildSceneJs(scaledData);
  prepare(workDir, scaledData, sceneJs, 1);
  const site = await serve(workDir);
  const browser = await chromium.launch({ channel: "chrome", args: [] });
  try {
    const page = await openPage(browser, site.url, width, height);
    const outDir = join(workDir, "stills");
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    const files: string[] = [];
    const probes: FrameProbe[] = [];
    for (const [i, t] of opts.times.entries()) {
      const at = Math.max(0, Math.min(t, Math.max(0, data.duration - 1e-6)));
      await page.evaluate(`window.renderAt(${at})`);
      const png = await page.screenshot({ type: "png" });
      const file = join(outDir, `s${String(i).padStart(2, "0")}_${at.toFixed(2)}s.png`);
      writeFileSync(file, png);
      const probe = await probeCanvas(page);
      files.push(file);
      probes.push(probe);
      log(
        `[lemo] still ${at.toFixed(2)}s ${probe.width}x${probe.height} ` +
          `edge mean ${probe.edgeMean.toFixed(1)} black ${(probe.edgeBlack * 100).toFixed(2)}% ` +
          `frame std ${probe.frameStd.toFixed(1)} -> ${file}`,
      );
    }
    return { width, height, files, probes };
  } finally {
    await browser.close();
    await site.close();
  }
}

/** One pairwise motion reading between two rendered moments. */
export interface MotionPair {
  from: number;
  to: number;
  /** Share of pixels whose luma changed by at least 10 (0..1). */
  changedShare: number;
  /** Bounding box of those pixels as a percentage of the frame. */
  bboxAreaPct: number;
  /** Euclidean shift of the luma-weighted centroid, in pixels. */
  centroidShiftPx: number;
  /** Mean absolute luma difference over every pixel. */
  meanAbsLuma: number;
}

export interface MotionOptions {
  data: LemoSceneData;
  workDir: string;
  /** Points in time to compare, in ascending order. */
  times: number[];
  /** Moments to save as PNG evidence. */
  sampleTimes?: number[];
  scale?: number;
  log?: (line: string) => void;
}

export interface MotionResult {
  width: number;
  height: number;
  pairs: MotionPair[];
  samples: string[];
}

/**
 * Render the scene at each time and measure change between consecutive
 * frames in-page with getImageData. This is the motion gate's evidence, not a
 * visual judgement: every number comes from the same canvas the clip renders.
 */
export async function motionLemo(opts: MotionOptions): Promise<MotionResult> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const scale = opts.scale ?? 1;
  const { data } = opts;
  const width = Math.round(data.width * scale);
  const height = Math.round(data.height * scale);
  const scaledData = { ...data, width, height };

  const workDir = opts.workDir;
  mkdirSync(workDir, { recursive: true });
  const sceneJs = buildSceneJs(scaledData);
  prepare(workDir, scaledData, sceneJs, 1);
  const site = await serve(workDir);
  const browser = await chromium.launch({ channel: "chrome", args: [] });
  try {
    const page = await openPage(browser, site.url, width, height);
    // Evaluated as a string: esbuild's keepNames would wrap a callback's local
    // helpers in __name(), which the page does not define (same constraint as
    // the inlined draws).
    const pairs = (await page.evaluate(`(() => {
      const times = ${JSON.stringify(opts.times)};
      const canvas = document.getElementById("c");
      const g = canvas.getContext("2d");
      if (!g) return [];
      const w = canvas.width;
      const h = canvas.height;
      const frames = [];
      for (const t of times) {
        window.renderAt(t);
        frames.push(g.getImageData(0, 0, w, h).data);
      }
      const luma = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      const centroids = [];
      for (const frame of frames) {
        let sx = 0;
        let sy = 0;
        let sw = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const v = luma(frame, (y * w + x) * 4);
            sx += x * v;
            sy += y * v;
            sw += v;
          }
        }
        centroids.push([sx / Math.max(1, sw), sy / Math.max(1, sw)]);
      }
      const out = [];
      for (let k = 1; k < frames.length; k++) {
        const a = frames[k - 1];
        const b = frames[k];
        let changed = 0;
        let sum = 0;
        let minX = w;
        let minY = h;
        let maxX = -1;
        let maxY = -1;
        for (let p = 0; p < w * h; p++) {
          const i = p * 4;
          const d = Math.abs(luma(a, i) - luma(b, i));
          sum += d;
          if (d >= 10) {
            changed++;
            const x = p % w;
            const y = (p - x) / w;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
        const c0 = centroids[k - 1];
        const c1 = centroids[k];
        const bbox = maxX < 0 ? 0 : (maxX - minX + 1) * (maxY - minY + 1);
        out.push({
          from: times[k - 1],
          to: times[k],
          changedShare: changed / (w * h),
          bboxAreaPct: (bbox / (w * h)) * 100,
          centroidShiftPx: Math.hypot(c1[0] - c0[0], c1[1] - c0[1]),
          meanAbsLuma: sum / (w * h),
        });
      }
      return out;
    })()`)) as MotionPair[];

    const outDir = join(workDir, "samples");
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    const samples: string[] = [];
    for (const [i, t] of (opts.sampleTimes ?? []).entries()) {
      await page.evaluate(`window.renderAt(${t})`);
      const png = await page.screenshot({ type: "png" });
      const file = join(outDir, `sample${i}_${t.toFixed(2)}s.png`);
      writeFileSync(file, png);
      samples.push(file);
    }
    for (const p of pairs) {
      log(
        `[lemo] motion ${p.from.toFixed(1)}->${p.to.toFixed(1)}s ` +
          `changed ${(p.changedShare * 100).toFixed(1)}% bbox ${p.bboxAreaPct.toFixed(1)}% ` +
          `centroid ${p.centroidShiftPx.toFixed(1)}px mean ${p.meanAbsLuma.toFixed(1)}`,
      );
    }
    return { width, height, pairs, samples };
  } finally {
    await browser.close();
    await site.close();
  }
}

/** Measure the canvas currently on screen: output size, edge darkness (a
 * letterbox bar is exactly black) and whole-frame variance (a flat fill is 0). */
async function probeCanvas(page: Page): Promise<FrameProbe> {
  return page.evaluate(
    `(() => {
      const c = document.getElementById("c");
      const g = c.getContext("2d");
      const w = c.width;
      const h = c.height;
      const img = g.getImageData(0, 0, w, h).data;
      const luma = (i) => 0.2126 * img[i] + 0.7152 * img[i + 1] + 0.0722 * img[i + 2];
      const band = Math.max(1, Math.round(Math.min(w, h) * 0.004));
      const sideNames = ["top", "right", "bottom", "left"];
      const side = { top: [0, 0], right: [0, 0], bottom: [0, 0], left: [0, 0] };
      let edgeN = 0;
      let edgeSum = 0;
      let edgeBlack = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const isTop = y < band;
          const isBottom = y >= h - band;
          const isLeft = x < band;
          const isRight = x >= w - band;
          if (!isTop && !isBottom && !isLeft && !isRight) continue;
          const v = luma((y * w + x) * 4);
          edgeN++;
          edgeSum += v;
          if (v < 8) edgeBlack++;
          let bi = 0;
          if (isTop) { const b = side[sideNames[bi]]; b[0]++; if (v < 8) b[1]++; }
          bi++;
          if (isRight) { const b = side[sideNames[bi]]; b[0]++; if (v < 8) b[1]++; }
          bi++;
          if (isBottom) { const b = side[sideNames[bi]]; b[0]++; if (v < 8) b[1]++; }
          bi++;
          if (isLeft) { const b = side[sideNames[bi]]; b[0]++; if (v < 8) b[1]++; }
        }
      }
      let n = 0;
      let sum = 0;
      let sum2 = 0;
      const stride = Math.max(1, Math.floor((w * h) / 250000));
      for (let p = 0; p < w * h; p += stride) {
        const v = luma(p * 4);
        n++;
        sum += v;
        sum2 += v * v;
      }
      const mean = sum / Math.max(1, n);
      return {
        width: w,
        height: h,
        edgeMean: edgeSum / Math.max(1, edgeN),
        edgeBlack: edgeBlack / Math.max(1, edgeN),
        sides: {
          top: side.top[1] / Math.max(1, side.top[0]),
          right: side.right[1] / Math.max(1, side.right[0]),
          bottom: side.bottom[1] / Math.max(1, side.bottom[0]),
          left: side.left[1] / Math.max(1, side.left[0]),
        },
        frameStd: Math.sqrt(Math.max(0, sum2 / Math.max(1, n) - mean * mean)),
        frameMean: mean,
      };
    })()`,
  );
}

/** True when a probe passes the gate: right size, no bars, and a picture. */
export function probePasses(p: FrameProbe, width: number, height: number): boolean {
  return (
    p.width === width &&
    p.height === height &&
    p.edgeMean > 12 &&
    p.edgeBlack < 0.1 &&
    Math.max(p.sides.top, p.sides.right, p.sides.bottom, p.sides.left) < 0.5 &&
    p.frameStd > 2
  );
}

/** Look up a pack by slug from the TS-side registry (for the injected PACKS list). */
function findPackBySlug(
  slug: string,
): { slug: string; name: string; category: string; medium: string; num: number } | null {
  const p = LEMO_PACKS.find((x) => x.slug === slug);
  if (!p) return null;
  // num and medium are structural hints for the renderers (layout, arrangement,
  // topology). They are catalogue integers, not protected pack copy.
  return { slug: p.slug, name: p.name, category: p.category, medium: p.medium, num: p.num };
}
