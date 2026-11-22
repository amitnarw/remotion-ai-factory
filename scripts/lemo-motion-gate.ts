/**
 * scripts/lemo-motion-gate.ts — does each lemo medium actually move?
 *
 * A picture can pass the stills probe (right size, no bars, a real image) and
 * still be a frozen frame. This gate samples four moments of a 4 s clip and
 * measures motion between neighbours:
 *
 *   - changed-pixel share: how much of the frame changed (codec noise ignored
 *     by a per-channel difference floor);
 *   - change bbox: where those changes were; a zero/tiny box is a flicker or
 *     noise, not a moving picture;
 *   - luminance-centroid shift: whether the light itself moved, which catches
 *     slow pans and drifting lights that change few pixels.
 *
 * A pair of samples counts as moving when the changed share is wide enough
 * (and the changed pixels are spread out) or the light centroid moved. Every
 * one of the three 1 s spans must move; one static span fails the clip.
 *
 * Usage:
 *   npx tsx scripts/lemo-motion-gate.ts                 # all 10 mediums
 *   npx tsx scripts/lemo-motion-gate.ts --medium chart
 *   npx tsx scripts/lemo-motion-gate.ts --video output/demo-depth-lemo/video.mp4
 *   npx tsx scripts/lemo-motion-gate.ts --spec output/<run>/spec.json
 *   ... --out build/lemo-motion-gate/report-control.json   # any report path
 *
 * The negative control is the current static demo:
 *   npx tsx scripts/lemo-motion-gate.ts --video output/demo-depth-lemo/video.mp4
 * and it must FAIL (exit 1). The constants below were calibrated on it and on
 * the ten medium clips; they are frozen, with the numbers in the report.
 *
 * Writes build/lemo-motion-gate/report.json. Pictures only; no audio.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { lemoDataFor } from "../src/methods/lemo";
import { renderLemo } from "../src/methods/lemo/renderer";
import { LEMO_CATALOG } from "../src/methods/lemo/catalog";
import type { ShotSpec } from "../src/generator/spec.schema";
import { arg, lemoGateSpec, packForMedium } from "./lemo-demo";

/**
 * A full ffmpeg. The Remotion compositor build (src/generator/ffmpeg.ts) is
 * stripped of the rawvideo muxer, so motion sampling cannot use it; fall back
 * to it only if no real install exists (and then say so loudly).
 */
const FFMPEG_CANDIDATES = [
  process.env.LEMO_FFMPEG,
  process.env.FFMPEG_PATH,
  "C:\\Users\\Narwal\\AppData\\Local\\Programs\\Open Design\\resources\\app\\node_modules\\@ffmpeg-installer\\win32-x64\\ffmpeg.exe",
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
  "/usr/bin/ffmpeg",
].filter(Boolean) as string[];
const FFMPEG = FFMPEG_CANDIDATES.find((p) => p === "ffmpeg" || existsSync(p)) ?? "ffmpeg";

const ROOT = "build/lemo-motion-gate";
const SAMPLES = [0.5, 1.5, 2.5, 3.5] as const;
const CLIP_SECONDS = 4;

/** Metrics run on a small RGB frame: fast, and normalised for the report. */
const METRIC_WIDTH = 270;
const METRIC_HEIGHT = 480;

/**
 * FROZEN THRESHOLDS, calibrated 2026-11-22 on this machine.
 *
 * Negative control, output/demo-depth-lemo/video.mp4 (the old static film):
 * spans 1 and 2 changed 0.00% of pixels (bbox 0.0%, centroid 0.02-0.03%),
 * span 3 caught the end of a cross-fade at 0.95% / 11.5% bbox. Only 1 of 3
 * spans moved, so the clip FAILS — which also shows why all three spans must
 * move: a single transition is not a moving picture.
 *
 * Ten native 4 s medium clips: eight passed with a weakest span of 0.71%
 * changed / 20% bbox (painting), 1.00% (sketch), 1.35% (document), 2.63%
 * (type-only), 4.45% (3d-object). chart/dataviz and print/risograph are the
 * current failures: after their reveal they hold a still frame for 1-2 s
 * (0.01-0.02% changed, centroid 0.19-0.03%), which is exactly what this gate
 * is for. Do not lower these floors to make them pass: the amounts are far
 * above the control's codec noise and below every genuinely moving clip.
 */
const DIFF_LEVEL = 24; // 0-255; below this a channel change is codec noise
const MIN_CHANGED_SHARE = 0.004; // 0.4% of pixels must visibly change...
const MIN_BBOX_AREA = 0.01; // ...and their box must cover 1% of the frame...
const MIN_CENTROID_SHIFT = 0.004; // ...or the luminance centroid moved 0.4% of the frame
const PAIRS_REQUIRED_MOVING = 3; // all three 1 s spans

interface FrameMetrics {
  luma: Float32Array;
  rgb: Buffer;
}

interface PairMetrics {
  from: number;
  to: number;
  changedShare: number;
  bboxArea: number;
  bbox: { x: number; y: number; w: number; h: number };
  centroidShift: number;
  moving: boolean;
  why: string;
}

function ffmpegSample(video: string, t: number): Buffer {
  const r = spawnSync(
    FFMPEG,
    [
      "-v", "error",
      "-i", video,
      "-ss", String(t),
      "-frames:v", "1",
      "-vf", `scale=${METRIC_WIDTH}:${METRIC_HEIGHT}:flags=area`,
      "-f", "rawvideo",
      "-pix_fmt", "rgb24",
      "-",
    ],
    { maxBuffer: METRIC_WIDTH * METRIC_HEIGHT * 3 * 2, timeout: 120_000 },
  );
  if (r.status !== 0 || !r.stdout || r.stdout.length < METRIC_WIDTH * METRIC_HEIGHT * 3) {
    throw new Error(
      `could not sample ${basename(video)} at ${t}s: ${(r.stderr ?? "").toString().slice(-500)}`,
    );
  }
  return r.stdout;
}

function decode(rgb: Buffer): FrameMetrics {
  const n = METRIC_WIDTH * METRIC_HEIGHT;
  const luma = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    luma[i] = 0.2126 * rgb[i * 3]! + 0.7152 * rgb[i * 3 + 1]! + 0.0722 * rgb[i * 3 + 2]!;
  }
  return { luma, rgb };
}

function centroid(luma: Float32Array): { x: number; y: number; weight: number } {
  let sx = 0;
  let sy = 0;
  let sw = 0;
  for (let y = 0; y < METRIC_HEIGHT; y++) {
    for (let x = 0; x < METRIC_WIDTH; x++) {
      const v = luma[y * METRIC_WIDTH + x]!;
      sx += x * v;
      sy += y * v;
      sw += v;
    }
  }
  if (sw <= 1e-6) return { x: 0.5, y: 0.5, weight: 0 };
  return { x: sx / sw / METRIC_WIDTH, y: sy / sw / METRIC_HEIGHT, weight: sw };
}

function compare(a: FrameMetrics, b: FrameMetrics, from: number, to: number): PairMetrics {
  const n = METRIC_WIDTH * METRIC_HEIGHT;
  let changed = 0;
  let minX = METRIC_WIDTH;
  let minY = METRIC_HEIGHT;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < METRIC_HEIGHT; y++) {
    for (let x = 0; x < METRIC_WIDTH; x++) {
      const i = y * METRIC_WIDTH + x;
      const dr = Math.abs(a.rgb[i * 3]! - b.rgb[i * 3]!);
      const dg = Math.abs(a.rgb[i * 3 + 1]! - b.rgb[i * 3 + 1]!);
      const db = Math.abs(a.rgb[i * 3 + 2]! - b.rgb[i * 3 + 2]!);
      if (Math.max(dr, dg, db) <= DIFF_LEVEL) continue;
      changed++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const changedShare = changed / n;
  const bbox =
    changed === 0
      ? { x: 0, y: 0, w: 0, h: 0 }
      : {
          x: minX / METRIC_WIDTH,
          y: minY / METRIC_HEIGHT,
          w: (maxX - minX + 1) / METRIC_WIDTH,
          h: (maxY - minY + 1) / METRIC_HEIGHT,
        };
  const bboxArea = bbox.w * bbox.h;

  const ca = centroid(a.luma);
  const cb = centroid(b.luma);
  const centroidShift = Math.hypot(cb.x - ca.x, cb.y - ca.y);

  const wideEnough = changedShare >= MIN_CHANGED_SHARE && bboxArea >= MIN_BBOX_AREA;
  const lightMoved = centroidShift >= MIN_CENTROID_SHIFT;
  const moving = wideEnough || lightMoved;
  const why = moving
    ? wideEnough
      ? "pixels changed across the frame"
      : "the light centroid moved"
    : "static (no wide pixel change and no light shift)";
  return { from, to, changedShare, bboxArea, bbox, centroidShift, moving, why };
}

function sampleClip(video: string): { frames: Array<{ t: number; metrics: FrameMetrics }>; pairs: PairMetrics[] } {
  const decoded = SAMPLES.map((t) => ({ t, metrics: decode(ffmpegSample(video, t)) }));
  const pairs: PairMetrics[] = [];
  for (let i = 1; i < decoded.length; i++) {
    pairs.push(compare(decoded[i - 1]!.metrics, decoded[i]!.metrics, decoded[i - 1]!.t, decoded[i]!.t));
  }
  return { frames: decoded.map((f) => ({ t: f.t, metrics: f.metrics })), pairs };
}

function verdictOf(pairs: PairMetrics[]): { pass: boolean; moving: number } {
  const moving = pairs.filter((p) => p.moving).length;
  return { pass: moving >= PAIRS_REQUIRED_MOVING, moving };
}

async function renderMediumClip(medium: string): Promise<{ clip: string; slug: string }> {
  const pack = packForMedium(medium);
  // A native 4 s beat: the style's motion arc is timed to the clip, so the
  // gate tests a real short scene rather than the opening of a longer one.
  const spec = lemoGateSpec({ medium, seconds: CLIP_SECONDS });
  const data = lemoDataFor(spec);
  const dir = join(ROOT, "media", medium);
  mkdirSync(dir, { recursive: true });
  const clip = join(dir, `${pack.slug}.mp4`);
  await renderLemo({
    data,
    workDir: join(dir, "work"),
    out: clip,
    scale: 0.5,
    workers: 3,
    log: () => {},
  });
  return { clip, slug: pack.slug };
}

async function renderSpecClip(specPath: string): Promise<{ clip: string; slug: string; id: string }> {
  const spec = JSON.parse(readFileSync(specPath, "utf8")) as ShotSpec;
  const data = lemoDataFor(spec);
  const dir = join(ROOT, "spec", spec.id);
  mkdirSync(dir, { recursive: true });
  const clip = join(dir, `${spec.id}.mp4`);
  await renderLemo({
    data: { ...data, duration: CLIP_SECONDS },
    workDir: join(dir, "work"),
    out: clip,
    scale: 0.5,
    workers: 3,
    log: () => {},
  });
  return { clip, slug: data.segments[0]?.style ?? "spec", id: spec.id };
}

function pct(n: number, places = 2): string {
  return `${(n * 100).toFixed(places)}%`;
}

async function main(): Promise<void> {
  mkdirSync(ROOT, { recursive: true });
  const video = arg("video");
  const specPath = arg("spec");
  const only = arg("medium");
  const workers = Math.max(1, Number(arg("workers", "1")) || 1);

  type Job = { id: string; medium: string; slug: string; clip: string };
  const jobs: Job[] = [];

  if (video) {
    if (!existsSync(video)) throw new Error(`no video at "${video}"`);
    jobs.push({ id: basename(video), medium: "existing clip", slug: basename(video), clip: video });
  } else if (specPath) {
    if (!existsSync(specPath)) throw new Error(`no spec at "${specPath}"`);
    const r = await renderSpecClip(specPath);
    jobs.push({ id: r.id, medium: "spec", slug: r.slug, clip: r.clip });
  } else {
    const mediums = [...new Set(LEMO_CATALOG.styles.map((s) => s.medium))].filter(
      (m) => !only || m === only,
    );
    console.log(`[lemo-motion-gate] rendering ${mediums.length} clip(s): ${mediums.join(", ")}`);
    // Sequential by default: each render already uses its own Chrome workers.
    for (let i = 0; i < mediums.length; i += workers) {
      const batch = mediums.slice(i, i + workers);
      const rendered = await Promise.all(batch.map((m) => renderMediumClip(m)));
      rendered.forEach((r, j) => jobs.push({ id: batch[j]!, medium: batch[j]!, slug: r.slug, clip: r.clip }));
      console.log(`[lemo-motion-gate] rendered ${Math.min(i + workers, mediums.length)}/${mediums.length}`);
    }
  }

  const rows = jobs.map((job) => {
    const { frames, pairs } = sampleClip(job.clip);
    const verdict = verdictOf(pairs);
    return {
      ...job,
      clip: job.clip.replace(/\\/g, "/"),
      samples: frames.map((f) => ({ t: f.t })),
      pairs,
      motion: verdict.pass,
      movingPairs: verdict.moving,
    };
  });

  const failures = rows.filter((r) => !r.motion);
  const report = {
    generatedAt: new Date().toISOString(),
    clipSeconds: CLIP_SECONDS,
    sampleTimes: [...SAMPLES],
    metricFrame: { width: METRIC_WIDTH, height: METRIC_HEIGHT },
    thresholds: {
      diffLevel: DIFF_LEVEL,
      minChangedShare: MIN_CHANGED_SHARE,
      minBboxArea: MIN_BBOX_AREA,
      minCentroidShift: MIN_CENTROID_SHIFT,
      pairsRequiredMoving: PAIRS_REQUIRED_MOVING,
    },
    rows,
    summary: { clips: rows.length, passing: rows.length - failures.length, failing: failures.length },
  };
  const reportPath = resolve(arg("out") ?? join(ROOT, "report.json"));
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log("");
  console.log("medium/style                 changed                bbox    centroid   verdict");
  for (const row of rows) {
    const worst = row.pairs.reduce(
      (w, p) => ({
        changed: Math.min(w.changed, p.changedShare),
        bbox: Math.min(w.bbox, p.bboxArea),
        shift: Math.min(w.shift, p.centroidShift),
      }),
      { changed: 1, bbox: 1, shift: 1 },
    );
    console.log(
      `${(row.medium + "/" + row.slug).padEnd(28)} ` +
        `${pct(worst.changed).padStart(7)} min ` +
        `${pct(worst.bbox, 1).padStart(7)} ` +
        `${pct(worst.shift, 2).padStart(8)}   ` +
        `${row.motion ? "PASS" : "FAIL (static)"}`,
    );
  }
  console.log("");
  console.log(
    `[lemo-motion-gate] ${report.summary.passing}/${report.summary.clips} pass, ` +
      `${report.summary.failing} fail. Report: ${resolve(reportPath)}`,
  );
  if (failures.length > 0) {
    console.error(`[lemo-motion-gate] STATIC: ${failures.map((f) => `${f.medium}/${f.slug}`).join(", ")}`);
    process.exit(1);
  }
}

void main().catch((err) => {
  console.error(`[lemo-motion-gate] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
