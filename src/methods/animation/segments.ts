/**
 * src/methods/animation/segments.ts — segmented re-render for method B.
 *
 * A data film splits into one segment per stop window. Each segment is hashed
 * from the spec slice that affects it (the stop's item, pose, and neighbouring
 * timing), so an edit re-renders only the changed stop and copies everything
 * else with `-c copy`. Target: under 60 s per composition edit instead of
 * ~144 s for a full 30 s film.
 *
 * Layout on disk (output/<run>/animation/):
 *   manifest.json   spec hash, code version, segment list, audio hash
 *   segments/
 *     seg-00.mp4    stop-aligned, silent, H.264
 *     seg-01.mp4
 *     ...
 *   joined.mp4      concat of segments (silent)
 *
 * Isolation: this module imports only depth-plan.ts and renderer.ts (both
 * animation). It imports nothing from factory, lemo or cinematic.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { depthPlan, type DepthBlock } from "./depth-plan";
import { renderAnimation, type SceneData, ffmpegBin } from "./renderer";

export interface SegmentEntry {
  /** Zero-padded index, e.g. "seg-00". */
  id: string;
  /** Segment start time in seconds. */
  from: number;
  /** Segment end time in seconds (exclusive). */
  to: number;
  /** Which stop this segment covers (index into depthPlan.stops). */
  stopIndex: number | null;
  /** Hash of the spec slice that affects this segment. */
  hash: string;
  /** Rendered file path. */
  file: string;
}

export interface Manifest {
  specHash: string;
  codeVersion: string;
  fps: number;
  width: number;
  height: number;
  duration: number;
  segments: SegmentEntry[];
  audioHash: string | null;
}

/** Code version: bump this when the stage or renderer changes in a way that
 *  invalidates all cached segments. */
const CODE_VERSION = "1";

/** Hash a spec slice plus constant strings. */
function hashSlice(...parts: (string | number | undefined | null)[]): string {
  return createHash("sha256")
    .update(parts.map((p) => String(p ?? "")).join("\0"))
    .digest("hex")
    .slice(0, 16);
}

/** Split a data film into stop-aligned segments. */
export function segmentPlan(
  spec: SceneData,
  block: DepthBlock,
): { segments: Array<{ from: number; to: number; stopIndex: number | null }>; duration: number } {
  const plan = depthPlan(block, spec.duration);
  const stops = plan.stops;

  const segs: Array<{ from: number; to: number; stopIndex: number | null }> = [];
  let prevTo = 0;

  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    // Segment covers from the previous stop's end to this stop's end.
    // The first segment starts at 0 (after the hook).
    const from = i === 0 ? 0 : stops[i - 1].to;
    const to = s.to;
    segs.push({ from, to, stopIndex: i });
    prevTo = to;
  }

  // Tail segment from last stop end to duration.
  if (stops.length && prevTo < spec.duration - 1e-6) {
    segs.push({ from: prevTo, to: spec.duration, stopIndex: null });
  } else if (!stops.length) {
    segs.push({ from: 0, to: spec.duration, stopIndex: null });
  }

  return { segments: segs, duration: spec.duration };
}

/** Compute the hash for one segment from the spec slice that affects it. */
export function segmentHash(
  spec: SceneData,
  block: DepthBlock,
  stopIndex: number | null,
  from: number,
  to: number,
): string {
  const plan = depthPlan(block, spec.duration);

  // The slice that can change this segment's pixels:
  // - the stop's item + pose (the prop being edited)
  // - the stop's timing window
  // - neighbouring stops' timing (because segment boundaries move)
  // - captions in this window (shared content, but they overlay this segment)
  const stop = stopIndex !== null ? plan.stops[stopIndex] : null;
  const captionSlices = (spec.captions ?? [])
    .filter((c) => c.from >= from - 1 && c.to <= to + 1)
    .map((c) => `${c.from}-${c.to}:${c.text}:${c.style}`);

  return hashSlice(
    CODE_VERSION,
    spec.fps,
    spec.width,
    spec.height,
    stop ? stop.item.label : null,
    stop ? stop.item.value : null,
    stop ? JSON.stringify(stop.item.pose) : null,
    stop ? stop.from : null,
    stop ? stop.to : null,
    from,
    to,
    captionSlices.join("|"),
  );
}

/** The manifest path for a run. */
export function manifestPath(runDir: string): string {
  return join(runDir, "animation", "manifest.json");
}

/** Read the manifest if it exists. */
export function readManifest(runDir: string): Manifest | null {
  const p = manifestPath(runDir);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8")) as Manifest;
  } catch {
    return null;
  }
}

/** Write the manifest. */
export function writeManifest(runDir: string, manifest: Manifest): void {
  mkdirSync(join(runDir, "animation"), { recursive: true });
  writeFileSync(manifestPath(runDir), JSON.stringify(manifest, null, 2));
}

/** Where one segment file lives. */
export function segmentFile(runDir: string, id: string): string {
  return join(runDir, "animation", "segments", `${id}.mp4`);
}

/** Render one segment (a frame range) into its own MP4. */
export async function renderSegment(
  spec: SceneData,
  runDir: string,
  from: number,
  to: number,
  workers?: number,
  log?: (line: string) => void,
): Promise<{ path: string; frames: number; seconds: number }> {
  const id = `seg-${String(Math.floor(from * 1000)).padStart(4, "0")}`;
  const out = segmentFile(runDir, id);
  mkdirSync(join(runDir, "animation", "segments"), { recursive: true });

  const result = await renderAnimation({
    data: spec,
    workDir: join(runDir, "animation", "work", id),
    out,
    scale: 1,
    from,
    to,
    workers,
    log,
  });
  return { path: out, frames: result.frames, seconds: result.seconds };
}

/** Concatenate segment MP4s into one silent file with -c copy (no re-encode). */
export function spliceSegments(files: string[], out: string): Promise<void> {
  return new Promise((ok, fail) => {
    mkdirSync(dirname(out), { recursive: true });
    const list = join(dirname(out), "splice-list.txt");
    writeFileSync(
      list,
      files.map((f) => `file '${resolve(f)}'`).join("\n"),
    );
    const ff = spawn(
      ffmpegBin(),
      ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-an", out],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    let err = "";
    ff.stderr.on("data", (d) => (err += String(d)));
    ff.on("close", (c) => (c === 0 ? ok() : fail(new Error(`splice failed: ${c} ${err}`))));
  });
}
