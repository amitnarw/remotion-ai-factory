/**
 * scripts/method-check.ts — the full method-B gate in one command.
 *
 * 1. Reads spec (demo or output/<id>/spec.json)
 * 2. Derives + synthesises voice when narration is enabled
 * 3. Resolves audio spine (music, beds, SFX, voice gains)
 * 4. Renders stills — visual gate
 * 5. Renders silent animation MP4
 * 6. Muxes resolved soundtrack (-c:v copy), masters (-14 LUFS / -1 dBTP)
 * 7. Writes probes.json + audio-report.json + spec.resolved.json
 *
 * Nothing is played; sound is judged by measurement only.
 *
 * Usage:
 *   npx tsx scripts/method-check.ts --demo depth
 *   npx tsx scripts/method-check.ts --run demo-depth-animation --at 1.5,5,9,13,17,21,25,28.5
 *   npx tsx scripts/method-check.ts --demo depth --skip-clip
 */
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { sceneDataFor } from "../src/methods/animation";
import { renderAnimation, stillsAnimation } from "../src/methods/animation/renderer";
import { muxSoundtrack } from "../src/generator/render/soundtrack";
import { masterAudio, MASTER_LUFS, MASTER_TRUE_PEAK } from "../src/generator/audio-master";
import { resolveAudio } from "../src/generator/audio-resolve";
import { runTtsStage, deriveLines, disposeTtsWorkers, type TtsAudioConfig } from "../src/generator/tts";
import { measureLoudness, runFfmpeg } from "../src/generator/ffmpeg";
import type { ShotSpec } from "../src/generator/spec.schema";
import { canReassemble, reassemble } from "../src/generator/pipeline/run";
import { demoFromArgs, stillTimesForArgs } from "./method-demo";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

const run = arg("run");
const secondsArg = arg("seconds");
const scale = Number(arg("scale", "1")) || 1;
const workers = Number(arg("workers", "3")) || 3;
const timesArg = arg("at") ?? stillTimesForArgs(process.argv);
const skipStills = process.argv.includes("--skip-stills");
const skipClip = process.argv.includes("--skip-clip");

const rows: { check: string; value: string; ok: boolean }[] = [];

function loadSpec(): ShotSpec {
  if (run) {
    const file = join("output", run, "spec.json");
    if (!existsSync(file)) {
      console.error(`no spec at ${file}`);
      process.exit(1);
    }
    return JSON.parse(readFileSync(file, "utf8")) as ShotSpec;
  }
  return demoFromArgs(process.argv);
}

/**
 * A pipeline run's spec.json is what the plan wrote, not what the finished
 * film renders: the product re-times it from the measured voice before a
 * render. Do the same here (no model calls) so the gate judges the film a
 * viewer would actually get, captions and voice windows included.
 */
async function specForRun(): Promise<{ spec: ShotSpec; specDir?: string }> {
  const planned = loadSpec();
  if (!run) return { spec: planned };
  const specDir = join("output", run);
  if (!canReassemble(run)) return { spec: planned, specDir };
  console.log("[check] re-timing the run from the measured voice (no model calls)");
  const re = await reassemble(run, "render");
  for (const w of re.warnings) console.warn(`[check] warning: ${w}`);
  return { spec: re.spec, specDir };
}

function probeStream(file: string): { stream: string; dims: string; fps: string; codec: string; durSec: number } {
  const probe = runFfmpeg(["-hide_banner", "-i", file]);
  const audio = /Stream #\d+:\d+.*Audio: (\w+)[^\n]*?(\d+) Hz, (stereo|mono)/.exec(probe.stderr);
  const dims = /, (\d{2,5})x(\d{2,5})[,\s[]/.exec(probe.stderr);
  const fpsMatch = /([\d.]+) fps/.exec(probe.stderr);
  const codec = /Video:\s*([a-z0-9]+)/i.exec(probe.stderr);
  const durMatch = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(probe.stderr);
  return {
    stream: audio ? `${audio[1].toUpperCase()} ${audio[2]} Hz ${audio[3]}` : "none",
    dims: dims ? `${dims[1]}x${dims[2]}` : "unknown",
    fps: fpsMatch?.[1] ?? "?",
    codec: codec?.[1] ?? "?",
    durSec: durMatch ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]) : 0,
  };
}

async function main() {
  const loaded = await specForRun();
  const spec = loaded.spec;
  const data = sceneDataFor(spec);
  const seconds = Math.max(1, Number(secondsArg ?? String(data.duration)) || data.duration);
  const times = timesArg
    .split(",")
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0);
  const id = spec.id;
  const outDir = loaded.specDir ?? join("build", "method-check", id);
  const out = join(outDir, "video.mp4");
  mkdirSync(outDir, { recursive: true });
  console.log(`[check] ${data.recipe} · ${data.width}x${data.height} · ${seconds}s · ${workers} workers · id=${id}`);

  // 1. Voice
  const ttsAudio: TtsAudioConfig = {
    narration: spec.audio?.narration,
    dialogs: spec.audio?.dialogs,
  };
  const lines = spec.audio?.narration?.enabled ? deriveLines(spec, ttsAudio) : [];
  // A re-timed run already carries its measured voice files.
  if (lines.length > 0 && !(spec.audio?.voiceFiles?.length)) {
    console.log(`[voice] ${lines.length} line(s) to synthesise`);
    const manifest = await runTtsStage(spec, ttsAudio, id);
    if (manifest) {
      spec.audio = spec.audio ?? {};
      spec.audio.voiceFiles = manifest.lines.map((l) => ({ ...l, kind: "narration" as const }));
      console.log(`[voice] done — ${manifest.lines.length} line(s)`);
    }
  }

  // 2. Resolve audio
  const resolved = resolveAudio(spec, id);
  const mixSpec = resolved.spec;
  const ar = resolved.report;
  console.log(
    `[audio] sfx ${ar.sfxLibrary} library / ${ar.sfxSynth} synth · beds ${ar.ambientLibrary} library / ${ar.ambientSynth} synth · ` +
      `music ${ar.music.map((m) => (m.file ? m.mood : `${m.mood} (none found)`)).join(", ") || "none"} · cuts ${ar.transitions} · voice ${ar.voiceLines}`,
  );

  // 3. Stills
  if (!skipStills) {
    const started = Date.now();
    const files = await stillsAnimation({ data, workDir: join(outDir, "stills-work"), times, scale });
    console.log(`[check] stills ${files.length} in ${((Date.now() - started) / 1000).toFixed(1)} s -> ${join(outDir, "stills-work", "stills")}/`);
    for (const [i, t] of times.entries()) {
      rows.push({ check: `still ${t.toFixed(2)}s`, value: files[i] ? "ok" : "missing", ok: !!files[i] });
    }
  }

  if (skipClip) {
    console.log("[check] clip skipped");
    writeFileSync(join(outDir, "probes.json"), JSON.stringify({ checks: rows }, null, 2));
    return;
  }

  // 4. Render silent
  const render = await renderAnimation({
    data: { ...data, duration: seconds },
    workDir: join(outDir, "work"),
    out,
    scale,
    workers,
  });
  console.log(`[check] clip ${render.frames} frames in ${render.seconds.toFixed(1)} s -> ${render.path}`);

  // 5. Mux resolved soundtrack
  const mux = await muxSoundtrack(mixSpec, id, out, {
    quality: mixSpec.settings?.quality,
    log: (line) => console.log(line),
  });
  console.log(`[mux] ${mux.reused ? "reused" : "rendered"} in ${mux.seconds.toFixed(1)}s`);
  writeFileSync(join(outDir, "spec.resolved.json"), JSON.stringify(mixSpec, null, 2));

  // 6. Master
  const master = masterAudio(out);
  console.log(
    `[master] ${master.applied ? `${master.before?.lufs?.toFixed(1)} -> ${master.after?.lufs?.toFixed(1)} LUFS, ${master.after?.truePeakDb?.toFixed(1)} dBTP` : `skipped (${master.reason})`}`,
  );

  // 7. Verify
  const loud = measureLoudness(out);
  const ps = probeStream(out);
  const sizeMb = statSync(out).size / 1e6;
  const durationOk = Math.abs(ps.durSec - seconds) <= 1 / 30 + 0.01;
  const fpsOk = Math.abs(Number(ps.fps) - data.fps) < 0.05;
  const lufsOk = loud.lufs !== null && Math.abs(loud.lufs - MASTER_LUFS) <= 1;
  const peakOk = loud.truePeakDb !== null && loud.truePeakDb <= MASTER_TRUE_PEAK;

  rows.push({ check: "duration", value: `${ps.durSec.toFixed(2)} s (asked ${seconds.toFixed(2)} s)`, ok: durationOk });
  rows.push({ check: "picture", value: `${ps.dims} @ ${ps.fps} fps`, ok: fpsOk && ps.dims === `${render.width}x${render.height}` });
  rows.push({ check: "codec", value: ps.codec, ok: ps.codec === "h264" });
  rows.push({ check: "audio stream", value: ps.stream, ok: ps.stream !== "none" });
  rows.push({ check: "integrated", value: loud.lufs === null ? "unmeasurable" : `${loud.lufs.toFixed(1)} LUFS (target ${MASTER_LUFS})`, ok: lufsOk });
  rows.push({ check: "true peak", value: loud.truePeakDb === null ? "unmeasurable" : `${loud.truePeakDb.toFixed(1)} dBTP (ceiling ${MASTER_TRUE_PEAK})`, ok: peakOk });
  rows.push({ check: "size", value: `${sizeMb.toFixed(2)} MB`, ok: sizeMb > 0.1 });

  const mixCues = (mixSpec.events ?? []).flatMap((e) => e.sfx ?? []);
  const mixCueCount = mixCues.length;
  const mixResolved = ar.sfxLibrary + ar.sfxSynth;
  const mixBeds = mixSpec.audio?.ambient ?? [];
  const mixBedResolved = mixBeds.filter((b) => !!b.file || existsSync(join("public", "sfx", `${b.tag}.wav`))).length;
  const mixMusic = mixSpec.audio?.music ?? [];
  const mixMusicResolved = mixMusic.filter((m) => !!m.file).length;
  rows.push({ check: "sfx cues", value: `${mixResolved}/${mixCueCount} resolved (${ar.sfxLibrary} library, ${ar.sfxSynth} synth, ${ar.dropped} dropped)`, ok: mixCueCount > 0 && mixResolved === mixCueCount && ar.dropped === 0 });
  rows.push({ check: "beds", value: `${mixBedResolved}/${mixBeds.length} playable`, ok: mixBeds.length > 0 && mixBedResolved === mixBeds.length });
  rows.push({ check: "music", value: mixMusic.map((m) => (m.file ? m.mood : `${m.mood} MISSING`)).join(", ") || "none", ok: mixMusic.length > 0 && mixMusicResolved === mixMusic.length });

  const voiceFiles = spec.audio?.voiceFiles ?? [];
  let voiceOk = voiceFiles.length > 0;
  const voiceRows: string[] = [];
  for (const vf of voiceFiles) {
    if (vf.id === "hook") continue;
    const end = vf.at + (vf.dur ?? 0);
    const cap = spec.captions?.find((c) => c.from <= vf.at + 0.01 && c.to + 0.01 >= end);
    const slack = cap ? cap.to - end : NaN;
    voiceRows.push(`${vf.id} ${vf.at.toFixed(2)}+${(vf.dur ?? 0).toFixed(2)}<${cap ? cap.to.toFixed(2) : "none"} slack ${Number.isFinite(slack) ? slack.toFixed(2) : "n/a"}`);
    if (!cap || end > seconds + 1 / data.fps) voiceOk = false;
  }
  rows.push({ check: "voice windows", value: `${voiceFiles.length} line(s), hook excluded · ${voiceRows.join(" · ")}`, ok: voiceOk });

  const widthCol = Math.max(...rows.map((r) => r.check.length));
  console.log("[check] ------------------------------------------------------------");
  for (const r of rows) console.log(`[check] ${r.ok ? "PASS" : "FAIL"}  ${r.check.padEnd(widthCol)}  ${r.value}`);
  const failed = rows.filter((r) => !r.ok);
  console.log(`[check] ${failed.length === 0 ? "all checks passed" : `${failed.length} check(s) failed`} -> ${out}`);

  writeFileSync(join(outDir, "probes.json"), JSON.stringify({ width: data.width, height: data.height, duration: seconds, fps: data.fps, checks: rows }, null, 2));
  writeFileSync(
    join(outDir, "audio-report.json"),
    JSON.stringify(
      {
        ...ar,
        muxed: {
          events: (mixSpec.events ?? []).map((e) => ({ t: e.t, name: e.name, sfx: (e.sfx ?? []).map((c) => ({ tag: c.tag, file: c.file ?? null, gain: c.gain ?? null })) })),
          beds: (mixSpec.audio?.ambient ?? []).map((b) => ({ tag: b.tag, file: b.file ?? null, gain: b.gain ?? null })),
          music: (mixSpec.audio?.music ?? []).map((m) => ({ mood: m.mood, file: m.file ?? null, gain: m.gain ?? null })),
        },
        master: { before: master.before, after: master.after },
      },
      null,
      2,
    ),
  );

  if (failed.length > 0) process.exitCode = 1;
}

void main().finally(() => {
  // The persistent TTS worker holds piped stdio; without this the gate writes
  // probes.json and then hangs until it is killed.
  disposeTtsWorkers();
});
