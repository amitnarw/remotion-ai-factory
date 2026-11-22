/**
 * src/methods/cinematic/renderer.ts — method D's browser → PNG → ffmpeg chain.
 *
 * The kit is plain scripts, so there is no esbuild step: build.ts concatenates
 * the vendored kit and the stage into one film.html, a throwaway localhost
 * server serves it (Chrome refuses module CORS over file://, and a same-origin
 * page keeps the canvas clean), and playwright-core drives the installed Chrome.
 *
 * Each worker steps window.renderAt(f / fps), reads the canvas with
 * toDataURL, and pipes the bytes into its own ffmpeg segment. Segments are
 * concatenated without re-encoding, and the result is a silent H.264 MP4: the
 * shared audio spine muxes sound later (docs/factory/26-cinematic.md).
 *
 * Determinism: the stage derives every frame from t alone (vendor/00_core.js
 * rule) and all scatter comes from seeded RNG/hash. Stills mode is the check.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { buildCinematic } from "./build";
import type { CinematicData } from "./data";

export interface RenderOptions {
  data: CinematicData;
  /** Where build output, frame segments and stills live: output/<run>/cinematic. */
  workDir: string;
  /** The silent MP4 to write. */
  out: string;
  /** 1 = final, 0.5 = draft (half size, same composition). */
  scale?: number;
  workers?: number;
  /** Seconds, inclusive start. Default 0. */
  from?: number;
  /** Seconds, exclusive end. Default data.duration. */
  to?: number;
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

/** A flat measurement of one rendered canvas, used by the stills gate. */
export interface FrameProbe {
  width: number;
  height: number;
  /** Mean luma 0..255 along a thin border band. A letterbox bar pulls this down. */
  edgeMean: number;
  /** Share of border pixels that are essentially black (luma < 8). */
  edgeBlack: number;
  /** Per-side black share; a bar shows up as ~1 on one side. */
  sides: { top: number; right: number; bottom: number; left: number };
  /** Standard deviation of sampled luma over the whole frame. Flat fills fail. */
  frameStd: number;
  /** Mean sampled luma over the whole frame. */
  frameMean: number;
}

/** A full ffmpeg: Remotion's bundled build is stripped, so never use it here. */
const FFMPEG_CANDIDATES = [
  process.env.CINEMATIC_FFMPEG,
  "C:\\Users\\Narwal\\AppData\\Local\\Programs\\Open Design\\resources\\app\\node_modules\\@ffmpeg-installer\\win32-x64\\ffmpeg.exe",
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
  "/usr/bin/ffmpeg",
].filter(Boolean) as string[];

let cachedFfmpeg: string | null = null;

/** The ffmpeg to run: $CINEMATIC_FFMPEG, a known local build, or PATH. */
export function ffmpegBin(): string {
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

/** 2D canvas needs no GPU flags; the env var exists for odd machines. */
function chromeArgs(): string[] {
  const extra = process.env.CINEMATIC_CHROME_ARGS ? process.env.CINEMATIC_CHROME_ARGS.split(/\s+/) : [];
  // Pin the display profile: without it Chrome converts the canvas through the
  // monitor profile on some readbacks, shifting green/blue by one LSB.
  return [...extra, "--force-color-profile=srgb"];
}

async function openPage(browser: Browser, url: string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error("[cinematic] page error:", e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.error("[cinematic] console:", m.text());
  });
  await page.goto(`${url}film.html?render=1`);
  // Canvas text silently falls back to Georgia/Inter while a face is still
  // loading, so the first frame that draws text changes between runs. Load
  // every declared face before any frame is grabbed.
  await page.evaluate(async () => {
    await Promise.all(
      Array.from(document.fonts).map((f) => f.load().catch(() => undefined)),
    );
    await document.fonts.ready;
  });
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true, null, {
    timeout: 120_000,
  });
  // Chrome's canvas readback path settles over its first reads, and the frame
  // after each step is a fraction different (about one LSB in green/blue), so
  // the same moment captured as the first, second or third grab did not hash
  // identically. Draw, read back (both toDataURL and getImageData, the two
  // paths the renderer uses) and discard two frames first; every later grab
  // then starts from the settled state.
  await page.evaluate(() => {
    const w = window as unknown as { renderAt: (t: number) => void };
    const c = document.getElementById("c") as HTMLCanvasElement;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    for (let i = 0; i < 2; i++) {
      w.renderAt(0);
      c.toDataURL("image/png");
      g.getImageData(0, 0, c.width, c.height);
    }
  });
  return page;
}

/** Render one time and read the canvas back as base64 (no page chrome in the shot). */
async function grab(page: Page, t: number, type: "image/png" | "image/jpeg"): Promise<Buffer> {
  const data = await page.evaluate(
    ([time, mime]) => {
      const w = window as unknown as { renderAt: (t: number) => void };
      w.renderAt(time);
      const c = document.getElementById("c") as HTMLCanvasElement;
      return c.toDataURL(mime, 0.95);
    },
    [t, type] as const,
  );
  return Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
}

/**
 * Measure the canvas currently on screen: output size, edge darkness (a
 * letterbox bar is exactly black) and whole-frame variance (a flat fill is 0).
 */
export async function probeCanvas(page: Page): Promise<FrameProbe> {
  return page.evaluate(() => {
    const c = document.getElementById("c") as HTMLCanvasElement;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    const w = c.width;
    const h = c.height;
    const img = g.getImageData(0, 0, w, h).data;
    const band = Math.max(1, Math.round(Math.min(w, h) * 0.004));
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
        const i = (y * w + x) * 4;
        const v = 0.2126 * img[i] + 0.7152 * img[i + 1] + 0.0722 * img[i + 2];
        edgeN++;
        edgeSum += v;
        if (v < 8) edgeBlack++;
        const bins = [isTop ? "top" : null, isRight ? "right" : null, isBottom ? "bottom" : null, isLeft ? "left" : null];
        for (const k of bins) {
          if (!k) continue;
          const b = side[k as keyof typeof side];
          b[0]++;
          if (v < 8) b[1]++;
        }
      }
    }
    let n = 0;
    let sum = 0;
    let sum2 = 0;
    const stride = Math.max(1, Math.floor((w * h) / 250_000));
    for (let p = 0; p < w * h; p += stride) {
      const i = p * 4;
      const v = 0.2126 * img[i] + 0.7152 * img[i + 1] + 0.0722 * img[i + 2];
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
  });
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => {
      err += String(d);
      if (err.length > 8000) err = err.slice(-8000);
    });
    p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`${cmd} exited ${code}\n${err}`))));
  });
}

function effectiveSize(data: CinematicData, scale: number): { width: number; height: number } {
  const width = Math.round(data.width * scale);
  const height = Math.round(data.height * scale);
  if (width % 2 !== 0 || height % 2 !== 0) {
    throw new Error(
      `cinematic: output ${width}x${height} has an odd side; H.264 yuv420p needs even pixels. ` +
        `Use an even --width/--height or --scale.`,
    );
  }
  return { width, height };
}

/** Write film.html for these options (also used by the stills CLI directly). */
export function writeFilm(data: CinematicData, workDir: string, scale = 1): string {
  const { width, height } = effectiveSize(data, scale);
  return buildCinematic({
    outDir: workDir,
    scene: data.block.scene,
    title: data.title,
    width,
    height,
    fps: data.fps,
    duration: data.duration,
    shots: data.block.shots,
    cues: data.beats.cues,
    fadeIn: data.beats.fadeIn,
    fadeOut: data.beats.fadeOut,
    captions: data.captions,
    captionLook: data.captionLook,
    bars: data.bars,
  }).path;
}

/** Render [from, to) seconds of silent MP4. */
export async function renderCinematic(opts: RenderOptions): Promise<RenderResult> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const scale = opts.scale ?? 1;
  const { width, height } = effectiveSize(opts.data, scale);
  const fps = opts.data.fps;
  const from = Math.max(0, Math.min(opts.from ?? 0, opts.data.duration));
  const to = Math.max(from, Math.min(opts.to ?? opts.data.duration, opts.data.duration));
  const f0 = Math.round(from * fps);
  const f1 = Math.round(to * fps);
  const frames = Math.max(1, f1 - f0);
  const workers = Math.max(1, Math.min(opts.workers ?? 3, frames));

  const workDir = opts.workDir;
  rmSync(join(workDir, "frames"), { recursive: true, force: true });
  mkdirSync(join(workDir, "frames"), { recursive: true });
  writeFilm(opts.data, workDir, scale);
  const site = await serve(workDir);
  const t0 = Date.now();
  log(`[cinematic] ${frames} frames (${from.toFixed(2)}–${to.toFixed(2)} s) at ${width}x${height}, ${fps} fps, ${workers} workers`);

  const browser = await chromium.launch({ channel: "chrome", args: chromeArgs() });
  let done = 0;
  try {
    const per = Math.ceil(frames / workers);
    const segments: string[] = [];
    await Promise.all(
      Array.from({ length: workers }, (_, w) => w).map(async (w) => {
        const first = f0 + w * per;
        const last = Math.min(f1, first + per);
        if (first >= last) return;
        const seg = join(workDir, "frames", `seg${w}.mp4`);
        segments[w] = seg;
        const ff = spawn(
          ffmpegBin(),
          [
            "-y", "-loglevel", "error",
            "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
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
        const page = await openPage(browser, site.url);
        for (let f = first; f < last; f++) {
          const jpg = await grab(page, f / fps, "image/jpeg");
          if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once("drain", r));
          const n = ++done;
          opts.onProgress?.(n, frames);
          if (n % Math.max(1, Math.round(fps * 5)) === 0 || n === frames) {
            const s = (Date.now() - t0) / 1000;
            log(`[cinematic] ${n}/${frames} frames, ${s.toFixed(0)} s`);
          }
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
    log(`[cinematic] done in ${seconds.toFixed(0)} s -> ${opts.out}`);
    return { path: opts.out, frames, seconds, width, height };
  } finally {
    await browser.close();
    await site.close();
  }
}

export interface StillsOptions {
  data: CinematicData;
  workDir: string;
  /** Seconds to capture. */
  times: number[];
  scale?: number;
  log?: (line: string) => void;
}

export interface StillsResult {
  width: number;
  height: number;
  files: string[];
  /** One probe per still, in the same order. */
  probes: FrameProbe[];
}

/** PNG stills plus a programmatic no-letterbox probe for each. */
export async function stillsCinematic(opts: StillsOptions): Promise<StillsResult> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const scale = opts.scale ?? 1;
  const { width, height } = effectiveSize(opts.data, scale);
  const workDir = opts.workDir;
  mkdirSync(workDir, { recursive: true });
  writeFilm(opts.data, workDir, scale);
  const site = await serve(workDir);
  const browser = await chromium.launch({ channel: "chrome", args: chromeArgs() });
  try {
    const page = await openPage(browser, site.url);
    const outDir = join(workDir, "stills");
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    const files: string[] = [];
    const probes: FrameProbe[] = [];
    for (const [i, t] of opts.times.entries()) {
      const at = Math.max(0, Math.min(t, Math.max(0, opts.data.duration - 1e-6)));
      const png = await grab(page, at, "image/png");
      const file = join(outDir, `s${String(i).padStart(2, "0")}_${at.toFixed(2)}s.png`);
      writeFileSync(file, png);
      const probe = await probeCanvas(page);
      files.push(file);
      probes.push(probe);
      log(
        `[cinematic] still ${at.toFixed(2)}s ${probe.width}x${probe.height} ` +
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
