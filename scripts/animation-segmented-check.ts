/**
 * scripts/animation-segmented-check.ts — the C2 measurement, for real.
 *
 * Method B's data film is rendered in per-stop segments with a manifest cache.
 * This script proves the promise instead of asserting it:
 *
 *   1. render the depth demo from an empty cache (baseline);
 *   2. edit one stop's pose;
 *   3. re-render into the same run directory and time it;
 *   4. compare every frame outside the re-rendered segments, byte for byte,
 *      and confirm the edited window did change.
 *
 * Usage:
 *   npx tsx scripts/animation-segmented-check.ts [--run <dir>]
 *
 * `--run` defaults to build/segment-gate. The directory is wiped first so the
 * baseline is a genuine cold render.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { FFMPEG } from "../src/generator/ffmpeg";
import type { ShotSpec } from "../src/generator/spec.schema";
import { sceneDataFor } from "../src/methods/animation";
import { segmentHash, segmentPlan, renderSegmentedFilm } from "../src/methods/animation/segments";
import { depthDemo } from "./method-demo";

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};

/**
 * SHA-256 of every decoded frame, at full resolution.
 *
 * The bundled ffmpeg has no `rawvideo` or `framemd5` muxer, so frames are
 * decoded to PNG (`image2pipe`) and split on PNG chunks; the hash covers the
 * whole encoded PNG, which is deterministic for identical pixels. Decoded
 * identity is the honest claim: the container may differ, the picture may not.
 */
function frameHashes(file: string): Promise<string[]> {
  const PNG_SIG = Buffer.from("89504e470d0a1a0a", "hex");
  return new Promise((ok, fail) => {
    const hashes: string[] = [];
    let buf: Buffer = Buffer.alloc(0);
    let scanning = false;
    const ff = spawn(FFMPEG, [
      "-v", "error",
      "-i", file,
      "-map", "0:v:0",
      "-f", "image2pipe",
      "-vcodec", "png",
      "-",
    ]);
    let err = "";
    ff.stderr.on("data", (d) => (err += String(d)));
    ff.stdout.on("data", (chunk: Buffer) => {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      if (scanning) return;
      scanning = true;
      try {
        for (;;) {
          if (buf.length < 8) break;
          if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error("lost PNG frame boundary");
          let pos = 8;
          let end = -1;
          while (pos + 12 <= buf.length) {
            const len = buf.readUInt32BE(pos);
            const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
            const next = pos + 12 + len;
            if (next > buf.length) break;
            if (type === "IEND") {
              end = next;
              break;
            }
            pos = next;
          }
          if (end < 0) break;
          hashes.push(createHash("sha256").update(buf.subarray(0, end)).digest("hex"));
          buf = buf.subarray(end);
        }
      } finally {
        scanning = false;
      }
    });
    ff.on("close", (code) => {
      if (code !== 0) return fail(new Error(`decoding ${file} failed: ${code} ${err.slice(0, 300)}`));
      if (buf.length !== 0) return fail(new Error(`decoding ${file} left ${buf.length} trailing bytes`));
      ok(hashes);
    });
  });
}

function human(seconds: number): string {
  return seconds < 60 ? `${seconds.toFixed(1)} s` : `${Math.floor(seconds / 60)} m ${(seconds % 60).toFixed(0)} s`;
}

/** Move the Burj stop to the left and shrink it: a real composition edit. */
function editBurjPose(spec: ShotSpec): ShotSpec {
  const next = JSON.parse(JSON.stringify(spec)) as ShotSpec;
  const item = next.data?.items?.find((i) => i.label === "Burj Khalifa");
  if (!item) throw new Error("the depth demo has no Burj Khalifa stop to edit");
  item.pose = { side: "left", scale: 1.0, overflow: true };
  return next;
}

async function main(): Promise<void> {
  const runRoot = arg("--run", join("build", "segment-gate"));
  const runDir = join(runRoot, "run");
  const baseline = join(runRoot, "baseline.mp4");
  const edited = join(runRoot, "edited.mp4");
  const reuse = process.argv.includes("--reuse");
  if (!reuse) rmSync(runRoot, { recursive: true, force: true });
  mkdirSync(runRoot, { recursive: true });

  const spec = depthDemo();
  const data = sceneDataFor(spec);
  const block = data.data!;
  const plan = segmentPlan(data, block);

  console.log(`[c2] film ${data.duration} s · ${plan.segments.length} segment(s)`);

  let coldWall = 0;
  let editWall = 0;
  let first: Awaited<ReturnType<typeof renderSegmentedFilm>> | null = null;
  let second: Awaited<ReturnType<typeof renderSegmentedFilm>> | null = null;
  let manifestBefore: { segments: unknown[] } = { segments: [] };

  if (reuse) {
    console.log("[c2] --reuse: keeping the existing baseline.mp4 / edited.mp4");
  } else {
    // 1. Cold baseline.
    const coldStart = Date.now();
    first = await renderSegmentedFilm({
      data,
      runDir,
      out: baseline,
      scale: 1,
      log: (l) => console.log(l),
    });
    coldWall = (Date.now() - coldStart) / 1000;
    if (first.reused !== 0) throw new Error(`cold render reused ${first.reused} segment(s); the cache was not empty`);
    copyFileSync(baseline, join(runRoot, "baseline-joined.mp4"));
    manifestBefore = JSON.parse(readFileSync(join(runDir, "animation", "manifest.json"), "utf8"));

    // 2–3. One pose edit, re-rendered into the same cache.
    const editStart = Date.now();
    second = await renderSegmentedFilm({
      data: sceneDataFor(editBurjPose(spec)),
      runDir,
      out: edited,
      scale: 1,
      log: (l) => console.log(l),
    });
    editWall = (Date.now() - editStart) / 1000;
  }

  // Which segments changed? The cache key is the hash, so this is the truth.
  const editedSpec = editBurjPose(spec);
  const editedData = sceneDataFor(editedSpec);
  writeFileSync(join(runRoot, "baseline-spec.json"), JSON.stringify(spec, null, 2));
  writeFileSync(join(runRoot, "edited-spec.json"), JSON.stringify(editedSpec, null, 2));
  const changed: number[] = [];
  for (const [i, sp] of plan.segments.entries()) {
    const before = segmentHash(data, block, sp.stopIndex, sp.from, sp.to);
    const after = segmentHash(editedData, editedData.data!, sp.stopIndex, sp.from, sp.to);
    if (before !== after) changed.push(i);
  }

  // 4. Frame identity outside every re-rendered segment.
  const a = await frameHashes(baseline);
  const b = await frameHashes(edited);
  if (a.length !== b.length) throw new Error(`frame count moved: ${a.length} -> ${b.length}`);
  const fps = data.fps;
  const inside = (t: number) =>
    changed.some((i) => {
      const s = plan.segments[i]!;
      return t >= s.from - 1e-9 && t < s.to - 1e-9;
    });
  let compared = 0;
  let differOutside = 0;
  let differInside = 0;
  for (let f = 0; f < a.length; f++) {
    const t = f / fps;
    if (inside(t)) {
      if (a[f] !== b[f]) differInside += 1;
    } else {
      compared += 1;
      if (a[f] !== b[f]) differOutside += 1;
    }
  }

  const windows = changed.map((i) => {
    const s = plan.segments[i]!;
    return `${s.from.toFixed(2)}–${s.to.toFixed(2)} s`;
  });

  const coldDraw = first?.renderSeconds ?? NaN;
  const editDraw = second?.renderSeconds ?? NaN;
  const reused = second?.reused ?? NaN;
  const rows: Array<[string, string, boolean]> = [
    ["cold render", `${human(coldWall)} wall · ${coldDraw.toFixed(1)} s drawing · ${plan.segments.length}/${plan.segments.length} rendered`, !reuse],
    ["pose edit", `${human(editWall)} wall · ${editDraw.toFixed(1)} s drawing · ${reused}/${plan.segments.length} reused`, !reuse && editWall < 60],
    ["changed segments", `${changed.length}/${plan.segments.length} (${windows.join(", ") || "none"})`, changed.length >= 1 && changed.length <= 2],
    ["frames outside window", `${compared} compared · ${differOutside} different`, differOutside === 0],
    ["frames inside window", `${a.length - compared} compared · ${differInside} different`, differInside > 0],
  ];

  console.log("");
  console.log("[c2] Result");
  for (const [name, value, ok] of rows) console.log(`[c2] ${ok ? "PASS" : "FAIL"} ${name}: ${value}`);

  const report = {
    at: new Date().toISOString(),
    filmSeconds: data.duration,
    segments: plan.segments.length,
    coldWallSeconds: Number(coldWall.toFixed(2)),
    coldDrawSeconds: Number(coldDraw.toFixed(2)),
    editWallSeconds: Number(editWall.toFixed(2)),
    editDrawSeconds: Number(editDraw.toFixed(2)),
    reusedSegments: reused,
    changedSegments: changed,
    windows,
    framesComparedOutside: compared,
    framesDifferentOutside: differOutside,
    framesComparedInside: a.length - compared,
    framesDifferentInside: differInside,
    manifestSegmentsBefore: manifestBefore.segments.length,
    manifestSegmentsAfter: second?.segments.length ?? plan.segments.length,
    pass: rows.every(([, , ok]) => ok),
    files: { baseline, edited },
  };
  writeFileSync(join(runRoot, "report.json"), JSON.stringify(report, null, 2));
  console.log(`[c2] report -> ${join(runRoot, "report.json")}`);
  if (!report.pass) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`[c2] ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
});
