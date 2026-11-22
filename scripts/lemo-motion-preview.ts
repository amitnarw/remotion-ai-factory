/**
 * scripts/lemo-motion-preview.ts - proof that method C's mediums actually move.
 *
 * The stills gate answers "is there a picture?"; this gate answers "does the
 * picture change between 0.5 s and 3.5 s?". For every medium it renders a 4 s
 * 1080x1920 clip and measures the canvas in-page (same page the clip uses) at
 * 0.5, 1.5, 2.5 and 3.5 s with getImageData, then decodes the encoded MP4 at
 * two moments to show the motion survives compression.
 *
 * The negative control is the archived showcase output/demo-depth-lemo/video.mp4
 * (one frozen picture per beat and hard cuts between them). If that file cannot
 * be decoded the script keeps the pre-motion readings captured from it, marked
 * frozen, so the comparison never silently disappears.
 *
 * Usage:
 *   npx tsx scripts/lemo-motion-preview.ts                # all mediums
 *   npx tsx scripts/lemo-motion-preview.ts --medium chart # one medium
 *
 * Writes build/lemo-motion/report.json, <medium>.mp4 and 3 sample PNGs per
 * medium. Prints a compact table. Pictures only: no audio is read or written.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lemoDataFor } from "../src/methods/lemo";
import { lemoFfmpeg, motionLemo, renderLemo, type MotionPair } from "../src/methods/lemo/renderer";
import { LEMO_USABLE } from "../src/methods/lemo/packs";
import { arg, lemoGateSpec, packForMedium } from "./lemo-demo";

const CLIP_SECONDS = 4;
const WIDTH = 1080;
const HEIGHT = 1920;
const SCALE = 1;
const WORKERS = 3;
const WINDOWS = [
  [0.5, 1.5],
  [1.5, 2.5],
  [2.5, 3.5],
];
const SAMPLE_TIMES = [0.5, 2, 3.5];
const root = "build/lemo-motion";
const controlFile = join("output", "demo-depth-lemo", "video.mp4");

const only = arg("medium");
const mediums = [...new Set(LEMO_USABLE.map((p) => p.medium))]
  .filter((m) => !only || m === only)
  .sort();

if (mediums.length === 0) {
  console.error(`[lemo-motion] no medium matches --medium ${only}`);
  process.exit(1);
}

/** One grayscale frame from an MP4, at the renderer's own full resolution. */
function decodeGray(file: string, t: number): Buffer {
  const r = spawnSync(
    lemoFfmpeg(),
    [
      "-v", "error",
      "-ss", String(t),
      "-i", file,
      "-frames:v", "1",
      "-vf", `scale=${WIDTH}:${HEIGHT}`,
      "-f", "rawvideo", "-pix_fmt", "gray", "-",
    ],
    { maxBuffer: WIDTH * HEIGHT * 4 + 1024 * 1024 },
  );
  if (r.status !== 0) {
    const err = r.stderr ? String(r.stderr).trim().slice(-400) : "no stderr";
    throw new Error(`ffmpeg could not decode ${file} at ${t}s: ${err}`);
  }
  if (!r.stdout || r.stdout.length < WIDTH * HEIGHT) {
    throw new Error(`ffmpeg returned ${r.stdout?.length ?? 0} bytes for ${file} at ${t}s`);
  }
  return r.stdout.subarray(0, WIDTH * HEIGHT);
}

/** The same four readings the in-page motion probe reports, from raw bytes. */
function pairFromBytes(a: Buffer, b: Buffer, from: number, to: number): MotionPair {
  const n = WIDTH * HEIGHT;
  const centroid = (frame: Buffer): [number, number] => {
    let sx = 0;
    let sy = 0;
    let sw = 0;
    for (let p = 0; p < n; p++) {
      const v = frame[p] ?? 0;
      sx += (p % WIDTH) * v;
      sy += Math.floor(p / WIDTH) * v;
      sw += v;
    }
    return [sx / Math.max(1, sw), sy / Math.max(1, sw)];
  };
  const c0 = centroid(a);
  const c1 = centroid(b);
  let changed = 0;
  let sum = 0;
  let minX = WIDTH;
  let minY = HEIGHT;
  let maxX = -1;
  let maxY = -1;
  for (let p = 0; p < n; p++) {
    const d = Math.abs((a[p] ?? 0) - (b[p] ?? 0));
    sum += d;
    if (d >= 10) {
      changed++;
      const x = p % WIDTH;
      const y = Math.floor(p / WIDTH);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const bbox = maxX < 0 ? 0 : (maxX - minX + 1) * (maxY - minY + 1);
  return {
    from,
    to,
    changedShare: changed / n,
    bboxAreaPct: (bbox / n) * 100,
    centroidShiftPx: Math.hypot(c1[0] - c0[0], c1[1] - c0[1]),
    meanAbsLuma: sum / n,
  };
}

/**
 * Pre-motion readings from output/demo-depth-lemo/video.mp4, decoded at
 * 1080x1920 before this gate existed. Used only when the archived file can no
 * longer be decoded, so the control row never degenerates into "unknown".
 * The third window crosses the showcase's hard cut at 3 s, which is why it
 * changes; the two mid-hold windows are the actual static baseline.
 */
const FROZEN_CONTROL: MotionPair[] = [
  { from: 0.5, to: 1.5, changedShare: 0.001, bboxAreaPct: 37.3, centroidShiftPx: 0.3, meanAbsLuma: 0.4 },
  { from: 1.5, to: 2.5, changedShare: 0.0, bboxAreaPct: 0.0, centroidShiftPx: 0.4, meanAbsLuma: 0.3 },
  { from: 2.5, to: 3.5, changedShare: 0.092, bboxAreaPct: 37.1, centroidShiftPx: 3.6, meanAbsLuma: 3.0 },
];

interface Control {
  source: string;
  frozen: boolean;
  note: string;
  pairs: MotionPair[];
}

/** Decode the archived showcase, or fall back to the frozen readings above. */
function measureControl(): Control {
  const note =
    "Archived showcase (one frozen picture per beat). Window 2.5-3.5 crosses its hard cut at 3 s, " +
    "so the two mid-hold windows are the static baseline.";
  if (!existsSync(controlFile)) {
    return { source: controlFile, frozen: true, note: `${note} File missing.`, pairs: FROZEN_CONTROL };
  }
  try {
    const frames = [0.5, 1.5, 2.5, 3.5].map((t) => decodeGray(controlFile, t));
    const pairs: MotionPair[] = [];
    for (let k = 1; k < frames.length; k++) {
      const from = [0.5, 1.5, 2.5][k - 1]!;
      const to = [1.5, 2.5, 3.5][k - 1]!;
      pairs.push(pairFromBytes(frames[k - 1]!, frames[k]!, from, to));
    }
    return { source: controlFile, frozen: false, note, pairs };
  } catch (err) {
    return {
      source: controlFile,
      frozen: true,
      note: `${note} Decode failed (${(err as Error).message}); frozen readings kept.`,
      pairs: FROZEN_CONTROL,
    };
  }
}

const pct = (v: number): string => `${(v * 100).toFixed(1)}%`;
const cell = (p: MotionPair): string =>
  `${(p.changedShare * 100).toFixed(1).padStart(4)}% ${p.centroidShiftPx.toFixed(1).padStart(5)}px`;

console.log(
  `[lemo-motion] ${mediums.length} medium(s), ${CLIP_SECONDS}s @ ${WIDTH}x${HEIGHT}, ` +
    `windows ${WINDOWS.map((w) => w.join("->")).join(", ")}`,
);

interface Row {
  medium: string;
  style: string;
  samples: string[];
  inPage: MotionPair[];
  clip: { path: string; bytes: number; diff: MotionPair };
  ratio: number;
}

async function main() {
  const control = measureControl();
  const staticMax = Math.max(
    control.pairs[0]!.changedShare,
    control.pairs[1]!.changedShare,
    1e-4,
  );
  const rows: Row[] = [];

  for (const medium of mediums) {
    const pack = packForMedium(medium);
    const spec = lemoGateSpec({ medium, seconds: CLIP_SECONDS });
    const data = lemoDataFor(spec);
    const dir = join(root, medium);
    const motionDir = join(dir, "motion");
    const clipDir = join(dir, "clip");
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(motionDir, { recursive: true });
    mkdirSync(clipDir, { recursive: true });

    const res = await motionLemo({
      data,
      workDir: motionDir,
      times: WINDOWS.flatMap((w) => w).filter((t, i, all) => all.indexOf(t) === i),
      sampleTimes: SAMPLE_TIMES,
      scale: SCALE,
      log: () => {},
    });

    const mp4 = join(dir, `${pack.slug}.mp4`);
    await renderLemo({
      data: { ...data, duration: CLIP_SECONDS },
      workDir: clipDir,
      out: mp4,
      scale: SCALE,
      workers: WORKERS,
      log: () => {},
    });

    // The encoded clip must still differ between an early and a late frame.
    const early = decodeGray(mp4, 0.5);
    const late = decodeGray(mp4, 3.5);
    const diff = pairFromBytes(early, late, 0.5, 3.5);

    const minChanged = Math.min(...res.pairs.map((p) => p.changedShare));
    rows.push({
      medium,
      style: pack.slug,
      samples: res.samples,
      inPage: res.pairs,
      clip: { path: mp4, bytes: statSync(mp4).size, diff },
      ratio: minChanged / staticMax,
    });

    console.log(
      `[lemo-motion] ${medium} (${pack.slug}) ` +
        res.pairs.map((p) => `${p.from}-${p.to}s ${pct(p.changedShare)}`).join(" · ") +
        ` · clip ${pct(diff.changedShare)}`,
    );
  }

  const report = {
    generated: new Date().toISOString(),
    clip: { seconds: CLIP_SECONDS, fps: 30, width: WIDTH, height: HEIGHT, scale: SCALE, workers: WORKERS },
    windows: WINDOWS,
    sampleTimes: SAMPLE_TIMES,
    control,
    mediums: rows,
  };
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "report.json"), JSON.stringify(report, null, 2));

  console.log("");
  console.log("medium           0.5-1.5s            1.5-2.5s            2.5-3.5s           clip 0.5-3.5s    vs static");
  for (const r of rows) {
    const [a, b, c] = r.inPage;
    console.log(
      `${r.medium.padEnd(16)} ${cell(a!).padEnd(19)} ${cell(b!).padEnd(19)} ${cell(c!).padEnd(18)} ` +
        `${pct(r.clip.diff.changedShare).padStart(6)}          ${r.ratio.toFixed(0)}x`,
    );
  }
  const c0 = control.pairs[0]!;
  const c1 = control.pairs[1]!;
  const c2 = control.pairs[2]!;
  console.log("");
  console.log(
    `control (${control.frozen ? "frozen" : "decoded"}) ` +
      `${cell(c0)} · ${cell(c1)} · ${cell(c2)}  <- archived showcase`,
  );
  console.log(
    `[lemo-motion] static baseline ${pct(staticMax)} changed; more is better. ` +
      `report -> ${join(root, "report.json")}`,
  );

  if (rows.some((r) => r.ratio < 10)) {
    console.error("[lemo-motion] a medium moves less than 10x the archived static hold");
    process.exitCode = 1;
  }
}

void main();
