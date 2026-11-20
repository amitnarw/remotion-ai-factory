/**
 * scripts/method-check.ts — the whole method-B gate in one command.
 *
 * The three separate gates (stills, clip, mux) each answer one question, and
 * every authoring loop re-ran them by hand. This runs all of them in the right
 * order and prints the checks that actually rejected a cut before: duration,
 * audio stream, integrated loudness, true peak, file size. One command, one
 * verdict — see docs/factory/24-animation-cookbook.md §12.
 *
 * Usage:
 *   npx tsx scripts/method-check.ts --demo depth
 *   npx tsx scripts/method-check.ts --demo depth --seconds 30 --workers 3
 *   npx tsx scripts/method-check.ts --run <id> --at 2,5,8 [--scale 0.5]
 *   npx tsx scripts/method-check.ts --demo depth --skip-clip   (stills only)
 *
 * Writes build/method-stills/stills/*.png and build/method-clip/<slug>.mp4.
 * Nothing is played; sound is judged by measurement only.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { sceneDataFor } from "../src/methods/animation";
import { renderAnimation, stillsAnimation } from "../src/methods/animation/renderer";
import { muxSoundtrack } from "../src/generator/render/soundtrack";
import { masterAudio, MASTER_LUFS } from "../src/generator/audio-master";
import { measureLoudness, runFfmpeg } from "../src/generator/ffmpeg";
import type { ShotSpec } from "../src/generator/spec.schema";
import { demoFromArgs, stillTimesForArgs } from "./method-demo";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

const run = arg("run");
let spec: ShotSpec;
if (run) {
  const file = join("output", run, "spec.json");
  if (!existsSync(file)) {
    console.error(`no spec at ${file}`);
    process.exit(1);
  }
  spec = JSON.parse(readFileSync(file, "utf8")) as ShotSpec;
} else {
  spec = demoFromArgs(process.argv);
}

const data = sceneDataFor(spec);
const seconds = Math.max(1, Number(arg("seconds", String(data.duration))) || data.duration);
const scale = Number(arg("scale", "1")) || 1;
const workers = Number(arg("workers", "3")) || 3;
const times = (arg("at") ?? stillTimesForArgs(process.argv)).split(",").map(Number).filter((n) => Number.isFinite(n));
const skipStills = process.argv.includes("--skip-stills");
const skipClip = process.argv.includes("--skip-clip");
const slug = spec.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const out = join("build", "method-clip", `${slug}.mp4`);

const rows: { check: string; value: string; ok: boolean }[] = [];

function streamInfo(file: string): string {
  const probe = runFfmpeg(["-hide_banner", "-i", file]);
  const audio = /Stream #\d+:\d+.*Audio: (\w+)[^\n]*?(\d+) Hz, (stereo|mono)/.exec(probe.stderr);
  return audio ? `${audio[1].toUpperCase()} ${audio[2]} Hz ${audio[3]}` : "none";
}

async function main() {
  console.log(`[check] ${data.recipe} · ${data.width}x${data.height} · ${seconds}s · ${workers} workers`);

  if (!skipStills) {
    const started = Date.now();
    const files = await stillsAnimation({ data, workDir: "build/method-stills", times, scale });
    console.log(`[check] stills ${files.length} in ${((Date.now() - started) / 1000).toFixed(1)} s -> build/method-stills/stills/`);
  }

  if (skipClip) {
    console.log("[check] clip skipped");
    return;
  }

  const render = await renderAnimation({
    data: { ...data, duration: seconds },
    workDir: join("build", "method-clip", "work"),
    out,
    scale,
    workers,
  });
  console.log(`[check] clip ${render.frames} frames in ${render.seconds.toFixed(1)} s -> ${render.path}`);

  const id = arg("id", spec.id) ?? spec.id;
  const mux = await muxSoundtrack(spec, id, out, { log: (line) => console.log(line) });
  console.log(`[check] mux ${mux.reused ? "reused" : "rendered"}`);
  const master = masterAudio(out);
  console.log(
    `[check] master ${master.applied ? `${master.before?.lufs?.toFixed(1)} -> ${master.after?.lufs?.toFixed(1)} LUFS` : `skipped (${master.reason})`}`,
  );

  const loud = measureLoudness(out);
  const stream = streamInfo(out);
  const sizeMb = statSync(out).size / 1e6;
  const durationOk = Math.abs(loud.durSec - seconds) <= 1 / 30 + 0.01;
  const lufsOk = loud.lufs !== null && Math.abs(loud.lufs - MASTER_LUFS) <= 1;
  const peakOk = loud.truePeakDb !== null && loud.truePeakDb <= -1;

  rows.push({ check: "duration", value: `${loud.durSec.toFixed(2)} s (asked ${seconds.toFixed(2)} s)`, ok: durationOk });
  rows.push({ check: "picture", value: `${render.width}x${render.height} @ ${data.fps} fps`, ok: render.frames > 0 });
  rows.push({ check: "audio stream", value: stream, ok: stream !== "none" });
  rows.push({ check: "integrated", value: loud.lufs === null ? "unmeasurable" : `${loud.lufs.toFixed(1)} LUFS (target ${MASTER_LUFS})`, ok: lufsOk });
  rows.push({ check: "true peak", value: loud.truePeakDb === null ? "unmeasurable" : `${loud.truePeakDb.toFixed(1)} dBTP (ceiling -1)`, ok: peakOk });
  rows.push({ check: "size", value: `${sizeMb.toFixed(2)} MB`, ok: sizeMb > 0.1 });

  const width = Math.max(...rows.map((r) => r.check.length));
  console.log("[check] ------------------------------------------------------------");
  for (const r of rows) console.log(`[check] ${r.ok ? "PASS" : "FAIL"}  ${r.check.padEnd(width)}  ${r.value}`);
  const failed = rows.filter((r) => !r.ok);
  console.log(`[check] ${failed.length === 0 ? "all checks passed" : `${failed.length} check(s) failed`} -> ${out}`);
  if (failed.length > 0) process.exitCode = 1;
}

void main();
