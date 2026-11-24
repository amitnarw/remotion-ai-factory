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
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { sceneDataFor } from "../src/methods/animation";
import { ffmpegBin, renderAnimation, stillsAnimation } from "../src/methods/animation/renderer";
import { allCuts, cuesFor, shotBounds, shotMidpoints, spansFor } from "../src/methods/animation/cuts";
import { muxSoundtrack } from "../src/generator/render/soundtrack";
import { masterAudio, MASTER_LUFS, MASTER_TRUE_PEAK } from "../src/generator/audio-master";
import { resolveAudio } from "../src/generator/audio-resolve";
import { runTtsStage, deriveLines, disposeTtsWorkers, type TtsAudioConfig } from "../src/generator/tts";
import { measureLoudness, runFfmpeg } from "../src/generator/ffmpeg";
import type { ShotSpec } from "../src/generator/spec.schema";
import { canReassemble, reassemble } from "../src/generator/pipeline/run";
import { demoFromArgs, stillTimesForArgs } from "./method-demo";
import { checkVoiceWindows } from "./voice-windows";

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
/** One still per shot, taken from the measured line starts (story films only). */
const perShot = process.argv.includes("--per-shot");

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

/** A PNG as a small grayscale raster, read through the render's own ffmpeg. */
function grayRaster(file: string, n: number): number[] {
  const r = spawnSync(
    ffmpegBin(),
    ["-v", "error", "-i", file, "-vf", `scale=${n}:${n}:flags=area,format=gray`, "-frames:v", "1", "-f", "rawvideo", "-"],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  if (r.status !== 0) throw new Error(`ffmpeg could not read ${file}: ${String(r.stderr ?? "").slice(0, 200)}`);
  return Array.from(r.stdout as Buffer);
}

/** Mean absolute difference of two rasters, 0–255. */
function rasterDiff(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs(a[i] - b[i]);
  return sum / n;
}

/** The rendered clip as small grayscale frames, decoded at its own frame rate. */
function clipRasters(file: string, fps: number, n: number): number[][] {
  const r = spawnSync(
    ffmpegBin(),
    ["-v", "error", "-i", file, "-vf", `fps=${fps},scale=${n}:${n}:flags=area,format=gray`, "-f", "rawvideo", "-"],
    { maxBuffer: 512 * 1024 * 1024 },
  );
  if (r.status !== 0) return [];
  const buf = r.stdout as Buffer;
  const size = n * n;
  const frames: number[][] = [];
  for (let o = 0; o + size <= buf.length; o += size) frames.push(Array.from(buf.subarray(o, o + size)));
  return frames;
}

/**
 * The largest change in any 8x8 block. A dolly moves the whole frame a little
 * and never lifts one block far; an event does. This is the measure the hero
 * rows want, because a mean over the frame buries a fountain in a wide shot.
 */
function blockStep(a: number[], b: number[], n: number, block = 8): number {
  let best = 0;
  for (let by = 0; by < n; by += block) {
    for (let bx = 0; bx < n; bx += block) {
      let s = 0;
      for (let y = by; y < by + block; y++) {
        for (let x = bx; x < bx + block; x++) s += Math.abs(a[y * n + x]! - b[y * n + x]!);
      }
      const m = s / (block * block);
      if (m > best) best = m;
    }
  }
  return best;
}

/**
 * Detail in the outer ring of the frame: the largest block standard deviation
 * among the eight blocks around the centre. A subject floating in black scores
 * near zero; a lit place with a floor, walls and something above the horizon
 * scores in the tens.
 */
function outerDetail(frame: number[], n: number): number {
  const b = Math.floor(n / 3);
  let best = 0;
  for (let by = 0; by < 3; by++) {
    for (let bx = 0; bx < 3; bx++) {
      if (bx === 1 && by === 1) continue;
      let sum = 0;
      let sum2 = 0;
      let k = 0;
      for (let y = by * b; y < (by + 1) * b; y++) {
        for (let x = bx * b; x < (bx + 1) * b; x++) {
          const v = frame[y * n + x]!;
          sum += v;
          sum2 += v * v;
          k++;
        }
      }
      const mean = sum / k;
      const std = Math.sqrt(Math.max(0, sum2 / k - mean * mean));
      if (std > best) best = std;
    }
  }
  return best;
}

/**
 * Picture rows that need the finished film, not stills: every shot has to move
 * under its own power (a dolly alone never cracks a threshold), the hero event
 * has to change a real part of the frame, and every shot has to contain a
 * place, not a subject on black. Calibrated on two renders of this film:
 * a dolly-only wide shot reached 6/255 in one 8x8 block, so 12 is a floor a
 * camera move alone cannot cross; the old, less eventful film still passed
 * 30+, so the event row measures the event, not the art pass.
 */
const HERO_MOTION_MIN = 12;
const EVENT_AMPLITUDE_MIN = 30;
const WORLD_DETAIL_MIN = 7;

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

  // 3. Stills, and the two picture rows that need them: a hard cut at every
  //    measured line start, and framings that are actually different.
  const spans = spansFor(spec);
  const cues = cuesFor(spec);
  const cuts = allCuts(spans, cues);
  const shotStillTimes = perShot && spans.length ? shotMidpoints(spans, cues) : times;
  // For each cut, the two frames before it (the motion inside the shot) and the
  // first frame after it (the new shot). A hard cut jumps; a camera move drifts.
  const probeTimes = cuts.flatMap((c) => [c - 2 / data.fps, c - 1 / data.fps, c + 1 / data.fps]);

  if (!skipStills) {
    const started = Date.now();
    const allTimes = [...shotStillTimes, ...probeTimes].filter((t) => Number.isFinite(t) && t >= 0 && t <= seconds + 0.001);
    const files = await stillsAnimation({ data: { ...data, duration: seconds }, workDir: join(outDir, "stills-work"), times: allTimes, scale });
    const fileAt = new Map<number, string>();
    for (const [i, t] of allTimes.entries()) fileAt.set(t, files[i]!);
    console.log(`[check] stills ${files.length} in ${((Date.now() - started) / 1000).toFixed(1)} s -> ${join(outDir, "stills-work", "stills")}/`);
    for (const [i, t] of shotStillTimes.entries()) {
      rows.push({ check: `still ${t.toFixed(2)}s`, value: files[i] ? "ok" : "missing", ok: !!files[i] });
    }

    if (perShot && shotStillTimes.length >= 2) {
      const rasters = shotStillTimes.map((t) => grayRaster(fileAt.get(t)!, 32));
      let min = Infinity;
      let pair = "";
      for (let i = 0; i < rasters.length; i++) {
        for (let j = i + 1; j < rasters.length; j++) {
          const d = rasterDiff(rasters[i], rasters[j]);
          if (d < min) {
            min = d;
            pair = `${i + 1}/${j + 1}`;
          }
        }
      }
      // Same threshold the picture review implies: two shots that differ by a
      // few levels are the same composition.
      const ok = min >= 10;
      rows.push({ check: "shots", value: `${rasters.length} distinct (min ${min.toFixed(1)}/255 between shots ${pair}, needs 10)`, ok });
    }

    if (cuts.length > 0) {
      let passed = 0;
      const notes: string[] = [];
      for (const c of cuts) {
        const a = files[allTimes.indexOf(c - 2 / data.fps)];
        const b = files[allTimes.indexOf(c - 1 / data.fps)];
        const d = files[allTimes.indexOf(c + 1 / data.fps)];
        if (!a || !b || !d) continue;
        const drift = rasterDiff(grayRaster(a, 64), grayRaster(b, 64));
        const jump = rasterDiff(grayRaster(b, 64), grayRaster(d, 64));
        // Calibrated: a hard cut is at least 8/255 and at least 2.5x the frame
        // step inside the shot it leaves. A dolly never reaches either.
        const ok = jump >= 8 && jump >= Math.max(0.5, drift) * 2.5;
        if (ok) passed++;
        notes.push(`${c.toFixed(2)}s ${jump.toFixed(0)}/${drift.toFixed(0)}`);
      }
      rows.push({
        check: "cuts",
        value: `${passed}/${cuts.length} hard (jump/drift per cut: ${notes.join(", ")})`,
        ok: passed === cuts.length,
      });
    } else if (spans.length > 0 && cues.length >= 2) {
      // A story film with lines but no cut is the defect itself: the gate says so.
      rows.push({ check: "cuts", value: `0 placed from ${cues.length} line starts`, ok: false });
    } else {
      rows.push({ check: "cuts", value: "single shot (no measured lines)", ok: true });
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

  // 8. The film itself. Stills cannot show whether anything happens inside a
  //    shot, so decode the finished clip to small frames and measure it: motion
  //    inside every shot, a peak the hero event has to reach, and detail in the
  //    outer ring of every shot (a subject on black scores near zero).
  const film = clipRasters(out, data.fps, 64);
  if (film.length >= 2 && spans.length > 0) {
    const shotWindows = spans
      .slice()
      .sort((a, b) => a.from - b.from)
      .flatMap((s) => shotBounds(s.from, s.to, cuts.filter((c) => c > s.from && c < s.to)));
    const peaks = shotWindows.map((w) => {
      const i0 = Math.max(1, Math.ceil((w.from + 2 / data.fps) * data.fps));
      const i1 = Math.min(film.length - 1, Math.floor((w.to - 2 / data.fps) * data.fps));
      let peak = 0;
      for (let i = i0; i <= i1; i++) peak = Math.max(peak, blockStep(film[i - 1]!, film[i]!, 64));
      return peak;
    });
    const minPeak = Math.min(...peaks);
    const maxStep = peaks.reduce((a, b) => Math.max(a, b), 0);
    const details = shotWindows.map((w) => {
      const i = Math.min(film.length - 1, Math.max(0, Math.round(((w.from + w.to) / 2) * data.fps)));
      return outerDetail(film[i]!, 64);
    });
    const minDetail = Math.min(...details);
    rows.push({
      check: "hero motion",
      value: `${peaks.map((p) => p.toFixed(1)).join("/")} per shot (needs ${HERO_MOTION_MIN} each)`,
      ok: minPeak >= HERO_MOTION_MIN,
    });
    rows.push({
      check: "event amplitude",
      value: `peak ${maxStep.toFixed(1)}/255 (needs ${EVENT_AMPLITUDE_MIN})`,
      ok: maxStep >= EVENT_AMPLITUDE_MIN,
    });
    rows.push({
      check: "world present",
      value: `${details.map((d) => d.toFixed(1)).join("/")} outer detail per shot (needs ${WORLD_DETAIL_MIN} each)`,
      ok: minDetail >= WORLD_DETAIL_MIN,
    });
  } else {
    rows.push({ check: "hero motion", value: "no clip decoded", ok: false });
  }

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
  const voice = checkVoiceWindows(voiceFiles, spec.captions, seconds, data.fps);
  rows.push({
    check: "voice windows",
    value: `${voiceFiles.length} line(s), hook excluded · ${voice.rows.join(" · ")}`,
    ok: voice.ok,
  });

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
