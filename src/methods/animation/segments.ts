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

/** The stable name of segment `index` in a run (also its manifest key). */
export function segmentId(index: number): string {
  return `seg-${String(index).padStart(2, "0")}`;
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
  /** Manifest name; defaults to the start time (stable for one-off calls). */
  name?: string,
): Promise<{ path: string; frames: number; seconds: number }> {
  const id = name ?? `seg-${String(Math.floor(from * 1000)).padStart(4, "0")}`;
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

export interface SegmentedResult {
  path: string;
  frames: number;
  /** Seconds actually spent rendering (cache hits cost nothing). */
  renderSeconds: number;
  /** How many segments were copied from the previous run. */
  reused: number;
  segments: SegmentEntry[];
  width: number;
  height: number;
}

/**
 * Render a data film with per-stop segmented re-render.
 *
 * The manifest is a **segment cache**, not a whole-spec cache: a pose edit
 * changes one stop's hash, so only that stop's segment (and any segment whose
 * boundary moved) is re-rendered; every other segment is reused and the final
 * file is spliced with `-c copy` (no re-encode, so reused frames stay
 * byte-identical). A change of fps, size, duration, code version or segment
 * count invalidates the whole cache.
 */
export async function renderSegmentedFilm(opts: {
  data: SceneData;
  runDir: string;
  out: string;
  scale?: number;
  log?: (line: string) => void;
}): Promise<SegmentedResult> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const { data, runDir, out } = opts;
  const block = data.data as DepthBlock;
  const { segments: segPlans, duration } = segmentPlan(data, block);
  const scale = opts.scale ?? 1;
  const width = Math.round(data.width * scale);
  const height = Math.round(data.height * scale);

  const specHash = hashSlice(JSON.stringify(data));
  const existing = readManifest(runDir);
  const reusable =
    !!existing &&
    existing.codeVersion === CODE_VERSION &&
    existing.fps === data.fps &&
    existing.width === width &&
    existing.height === height &&
    existing.duration === duration &&
    existing.segments.length === segPlans.length;

  const segmentEntries: SegmentEntry[] = [];
  const filesToSplice: string[] = [];
  let renderSeconds = 0;
  let reused = 0;

  for (const [i, sp] of segPlans.entries()) {
    const id = segmentId(i);
    const file = segmentFile(runDir, id);
    const hash = segmentHash(data, block, sp.stopIndex, sp.from, sp.to);
    const cached = reusable && existing!.segments[i]?.id === id && existing!.segments[i]?.hash === hash && existsSync(file);

    if (cached) {
      segmentEntries.push({ ...existing!.segments[i]!, file });
      filesToSplice.push(file);
      reused += 1;
      log(`[animation] segment ${id} (${sp.from.toFixed(2)}–${sp.to.toFixed(2)} s) cached`);
    } else {
      const r = await renderSegment(data, runDir, sp.from, sp.to, undefined, log, id);
      renderSeconds += r.seconds;
      segmentEntries.push({
        id,
        from: sp.from,
        to: sp.to,
        stopIndex: sp.stopIndex,
        hash,
        file: r.path,
      });
      filesToSplice.push(r.path);
      log(
        `[animation] segment ${id} (${sp.from.toFixed(2)}–${sp.to.toFixed(2)} s) rendered in ${r.seconds.toFixed(0)} s`,
      );
    }
  }

  await spliceSegments(filesToSplice, out);

  const manifest: Manifest = {
    specHash,
    codeVersion: CODE_VERSION,
    fps: data.fps,
    width,
    height,
    duration,
    segments: segmentEntries,
    audioHash: null,
  };
  writeManifest(runDir, manifest);

  log(`[animation] spliced ${filesToSplice.length} segment(s) -> ${out}`);

  return {
    path: out,
    frames: Math.round(duration * data.fps),
    renderSeconds,
    reused,
    segments: segmentEntries,
    width,
    height,
  };
}
