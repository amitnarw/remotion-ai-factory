/**
 * scripts/lemo-check.ts — the full method-C gate for the depth showcase.
 *
 * Mirrors scripts/cinematic-check.ts, but on the lemo path:
 *
 * 1. Reads output/<id>/spec.json (written by lemo-deep-spec.ts)
 * 2. Derives + synthesises voice (voxcpm2 / narrator-calm), voice before resolveAudio
 * 3. Resolves the shared audio spine (score, music, beds, SFX, voice gains)
 * 4. Renders stills at the film's own beats — probes size / no-letterbox / picture
 * 5. Renders the silent lemo MP4 (three segments, three mediums at least)
 * 6. Muxes the soundtrack (-c:v copy, no picture re-encode)
 * 7. Masters audio (≈ −14 LUFS, ≤ −1 dBTP)
 * 8. Prints a PASS/FAIL table and writes probes.json + audio-report.json
 *
 * Sound is judged by measurement only; nothing is played.
 *
 * Usage:
 *   npx tsx scripts/lemo-check.ts --run demo-depth-lemo
 *   npx tsx scripts/lemo-check.ts --run demo-depth-lemo --skip-clip
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runFfmpeg, measureLoudness } from "../src/generator/ffmpeg";
import { masterAudio, MASTER_LUFS, MASTER_TRUE_PEAK } from "../src/generator/audio-master";
import { resolveAudio } from "../src/generator/audio-resolve";
import { runTtsStage, deriveLines, disposeTtsWorkers, type TtsAudioConfig } from "../src/generator/tts";
import { lemoDataFor } from "../src/methods/lemo";
import { renderLemo, stillsLemo, probePasses } from "../src/methods/lemo/renderer";
import { muxSoundtrack } from "../src/generator/render/soundtrack";
import type { ShotSpec } from "../src/generator/spec.schema";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

const run = arg("run");
if (!run) {
  console.error("usage: npx tsx scripts/lemo-check.ts --run <id>");
  process.exit(1);
}
const skipClip = process.argv.includes("--skip-clip");
const skipStills = process.argv.includes("--skip-stills");
const scale = Number(arg("scale", "1")) || 1;
const workers = Number(arg("workers", "3")) || 3;
const atArg = arg("at");

const specFile = join("output", run, "spec.json");
if (!existsSync(specFile)) {
  console.error(`no spec at ${specFile} — run lemo-deep-spec.ts first`);
  process.exit(1);
}
const spec = JSON.parse(readFileSync(specFile, "utf8")) as ShotSpec;
const data = lemoDataFor(spec);
const seconds = data.duration;
const id = spec.id;
const videoDir = join("output", id);
const out = join(videoDir, "video.mp4");

const rows: { check: string; value: string; ok: boolean }[] = [];

async function main() {
  const mediums = [...new Set(data.segments.map((s) => s.medium))];
  console.log(
    `[lemo-check] ${id} · ${data.width}x${data.height} · ${seconds.toFixed(2)}s · ${data.fps} fps · ` +
      `${data.segments.length} segments · ${mediums.length} mediums (${mediums.join(", ")})`,
  );

  // --- 1. Voice: hook + captions, synthesised before the mix ---
  const ttsAudio: TtsAudioConfig = {
    narration: spec.audio?.narration ?? { enabled: true, engine: "voxcpm2", voice: "narrator-calm" },
    dialogs: spec.audio?.dialogs,
  };
  const lines = deriveLines(spec, ttsAudio);
  console.log(`[voice] ${lines.length} line(s) to synthesise`);
  let manifest: { lines: Array<{ id: string; file: string; at: number; dur?: number }> } | null = null;
  if (lines.length > 0) {
    manifest = await runTtsStage(spec, ttsAudio, id);
    if (manifest) {
      spec.audio = spec.audio ?? {};
      spec.audio.voiceFiles = manifest.lines.map((l) => ({ ...l, kind: "narration" as const }));
      console.log(`[voice] done — ${manifest.lines.length} line(s)`);
    }
  }

  // --- 2. Resolve audio: score sections, music, beds, SFX, voice gains ---
  const resolved = resolveAudio(spec, id);
  const mixSpec = resolved.spec;
  const ar = resolved.report;
  console.log(
    `[audio] sfx ${ar.sfxLibrary} library / ${ar.sfxSynth} synth · beds ${ar.ambientLibrary} library / ${ar.ambientSynth} synth · ` +
      `music ${ar.music.map((m) => (m.file ? m.mood : `${m.mood} (none found)`)).join(", ") || "none"} · cuts ${ar.transitions} · voice ${ar.voiceLines}`,
  );

  // --- 3. Stills gate: one per segment, mid-window unless --at says otherwise ---
  if (!skipStills) {
    const stillTimes =
      atArg !== undefined
        ? atArg.split(",").map(Number).filter((n) => Number.isFinite(n) && n >= 0)
        : data.segments.map((s) => Number(((s.from + s.to) / 2).toFixed(2)));
    const result = await stillsLemo({
      data,
      workDir: join(videoDir, "lemo-stills"),
      times: stillTimes,
      scale,
      log: (line) => console.log(line),
    });
    const passes = result.probes.map((p) => probePasses(p, result.width, result.height));
    for (const [i, p] of result.probes.entries()) {
      rows.push({
        check: `still ${stillTimes[i]?.toFixed(2)}s`,
        value: `${p.width}x${p.height} edge ${p.edgeMean.toFixed(1)} black ${(p.edgeBlack * 100).toFixed(2)}% std ${p.frameStd.toFixed(1)}`,
        ok: passes[i] === true,
      });
    }
    console.log(`[lemo-check] stills ${result.files.length} -> ${join(videoDir, "lemo-stills", "stills")}`);
  }

  if (skipClip) {
    report();
    return;
  }

  // --- 4. Render silent lemo MP4 ---
  const render = await renderLemo({
    data,
    workDir: join(videoDir, "lemo-work"),
    out,
    scale,
    workers,
    log: (line) => console.log(line),
  });
  console.log(`[lemo-check] clip ${render.frames} frames in ${render.seconds.toFixed(1)} s -> ${render.path}`);

  // --- 5. Mux the shared soundtrack, then master it once ---
  const mux = await muxSoundtrack(mixSpec, id, out, {
    quality: mixSpec.settings?.quality,
    log: (line) => console.log(line),
    stems: true,
  });
  console.log(`[mux] ${mux.reused ? "reused" : "rendered"} in ${mux.seconds.toFixed(1)}s`);
  writeFileSync(join(videoDir, "spec.resolved.json"), JSON.stringify(mixSpec, null, 2));

  const master = masterAudio(out);
  console.log(
    `[master] ${master.applied ? `${master.before?.lufs?.toFixed(1)} -> ${master.after?.lufs?.toFixed(1)} LUFS, ${master.after?.truePeakDb?.toFixed(1)} dBTP` : `skipped (${master.reason})`}`,
  );
  writeFileSync(
    join(videoDir, "audio-report.json"),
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

  // --- 6. Verify the finished file ---
  const loud = measureLoudness(out);
  const probe = runFfmpeg(["-hide_banner", "-i", out]);
  const dims = probe.stderr.match(/, (\d{2,5})x(\d{2,5})\s*(?:,|\[)/);
  const fpsMatch = probe.stderr.match(/([\d.]+) fps/);
  const durMatch = probe.stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  const audioStreams = probe.stderr.match(/Stream #\d+:\d+.*Audio:/g) ?? [];
  const videoCodec = probe.stderr.match(/Video:\s*([a-z0-9]+)/i);
  const sizeMb = statSync(out).size / 1e6;

  const durSec = durMatch ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]) : 0;
  const durationOk = Math.abs(durSec - seconds) <= 1 / 30 + 0.01;
  const fpsOk = fpsMatch ? Math.abs(Number(fpsMatch[1]) - data.fps) < 0.05 : false;
  const dimsOk = dims ? `${dims[1]}x${dims[2]}` === `${render.width}x${render.height}` : false;
  const lufsOk = loud.lufs !== null && Math.abs(loud.lufs - MASTER_LUFS) <= 1;
  const peakOk = loud.truePeakDb !== null && loud.truePeakDb <= MASTER_TRUE_PEAK;

  rows.push({ check: "duration", value: `${durSec.toFixed(2)} s (asked ${seconds.toFixed(2)} s)`, ok: durationOk });
  rows.push({ check: "picture", value: `${dims?.[1]}x${dims?.[2]} @ ${fpsMatch?.[1]} fps`, ok: dimsOk && fpsOk });
  rows.push({ check: "codec", value: String(videoCodec?.[1]), ok: videoCodec?.[1] === "h264" });
  rows.push({
    check: "audio streams",
    value: `${audioStreams.length} (need exactly one)`,
    ok: audioStreams.length === 1,
  });
  rows.push({ check: "integrated", value: loud.lufs === null ? "unmeasurable" : `${loud.lufs.toFixed(1)} LUFS (target ${MASTER_LUFS})`, ok: lufsOk });
  rows.push({ check: "true peak", value: loud.truePeakDb === null ? "unmeasurable" : `${loud.truePeakDb.toFixed(1)} dBTP (ceiling ${MASTER_TRUE_PEAK})`, ok: peakOk });
  rows.push({ check: "size", value: `${sizeMb.toFixed(2)} MB`, ok: sizeMb > 0.1 });

  // What the muxed track was actually given.
  const mixCues = (mixSpec.events ?? []).flatMap((e) => e.sfx ?? []);
  const mixCueCount = mixCues.length;
  const mixResolved = ar.sfxLibrary + ar.sfxSynth;
  const mixBeds = mixSpec.audio?.ambient ?? [];
  const mixBedResolved = mixBeds.filter((b) => !!b.file || existsSync(join("public", "sfx", `${b.tag}.wav`))).length;
  const mixMusic = mixSpec.audio?.music ?? [];
  const mixMusicResolved = mixMusic.filter((m) => !!m.file).length;

  rows.push({
    check: "sfx cues",
    value: `${mixResolved}/${mixCueCount} resolved (${ar.sfxLibrary} library, ${ar.sfxSynth} synth, ${ar.dropped} dropped)`,
    ok: mixCueCount === 8 && mixResolved === 8 && ar.dropped === 0,
  });
  rows.push({
    check: "beds",
    value: `${mixBedResolved}/${mixBeds.length} playable`,
    ok: mixBeds.length === 2 && mixBedResolved === 2,
  });
  rows.push({
    check: "music",
    value: mixMusic.map((m) => (m.file ? m.mood : `${m.mood} MISSING`)).join(", ") || "none",
    ok: mixMusic.length > 0 && mixMusicResolved === mixMusic.length,
  });

  // The score must follow the film's own beats: one section per cue, one
  // designed transition per section change, every one on its cue.
  const designed = ar.score?.transitions ?? [];
  const onBeat = designed.filter((t) => t.onBeat).length;
  rows.push({
    check: "score transitions",
    value: ar.score
      ? `${ar.score.sections} sections · ${designed.length} designed · ${onBeat} on a cue · ${designed.map((t) => `${t.cue}@${t.t.toFixed(1)}`).join(" ")}`
      : "no score (audio.scored is not set)",
    ok: !!ar.score && designed.length >= 4 && onBeat === designed.length,
  });

  // The four stem layers, each at its design loudness and measured.
  const stems = mux.stems;
  rows.push({
    check: "stems",
    value: stems
      ? stems.layers.map((l) => `${l.layer} ${l.lufs === null ? "SILENT" : l.lufs.toFixed(1)}/${l.target}${l.within ? "" : " OFF"}`).join(" · ")
      : "not rendered",
    ok: !!stems?.ok,
  });

  // The showcase's own bar: at least three mediums and no black frame.
  rows.push({
    check: "mediums",
    value: `${mediums.length}: ${mediums.join(", ")}`,
    ok: mediums.length >= 3,
  });

  // Voice lines fit inside their captions.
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

  report();
}

function report() {
  const width = Math.max(...rows.map((r) => r.check.length));
  console.log("[lemo-check] ------------------------------------------------------------");
  for (const r of rows) console.log(`[lemo-check] ${r.ok ? "PASS" : "FAIL"}  ${r.check.padEnd(width)}  ${r.value}`);
  const failed = rows.filter((r) => !r.ok);
  console.log(`[lemo-check] ${failed.length === 0 ? "all checks passed" : `${failed.length} check(s) failed`} -> ${out}`);
  writeFileSync(
    join(videoDir, "probes.json"),
    JSON.stringify(
      {
        width: data.width,
        height: data.height,
        duration: seconds,
        fps: data.fps,
        segments: data.segments.map((s) => ({ from: s.from, to: s.to, medium: s.medium, style: s.style })),
        checks: rows,
      },
      null,
      2,
    ),
  );
  if (failed.length > 0) process.exitCode = 1;
}

void main().finally(() => {
  // Same reason as method-check: the persistent TTS worker outlives the gate.
  disposeTtsWorkers();
});
