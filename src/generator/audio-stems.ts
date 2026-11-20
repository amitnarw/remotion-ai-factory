/**
 * src/generator/audio-stems.ts — Phase S: stem management for cinematic sound.
 *
 * Separates the final mix into measurable stems (music / ambience / SFX /
 * voice) so each layer can be verified independently. The master pass still
 * produces one final MP4 at -14 LUFS / -1 dBTP.
 *
 * Pure where possible; fs only for reading stem files.
 */
import { existsSync } from "fs";
import { measureLoudness, runFfmpeg } from "./ffmpeg";

/** One stem: a separate audio file with its own loudness target. */
export interface Stem {
  /** "music" | "ambience" | "sfx" | "voice". */
  kind: "music" | "ambience" | "sfx" | "voice";
  /** Path to the stem WAV/AAC file. */
  file: string;
  /** Target loudness in LUFS for this stem in the final mix. */
  targetLufs: number;
  /** Relative gain applied when mixing (0..1). */
  gain: number;
  /** Whether this stem ducks under voice. */
  ducksUnderVoice: boolean;
}

/** Target loudness per stem (LUFS). These sum to a balanced mix before master. */
export const STEM_TARGETS: Record<Stem["kind"], { lufs: number; gain: number; ducks: boolean }> = {
  music: { lufs: -23, gain: 0.5, ducks: true },
  ambience: { lufs: -26, gain: 0.4, ducks: false },
  sfx: { lufs: -20, gain: 0.7, ducks: false },
  voice: { lufs: -16, gain: 1.0, ducks: false },
};

/** The full stem spec for a video: one file per stem kind. */
export interface StemSpec {
  music?: string;
  ambience?: string;
  sfx?: string;
  voice?: string;
}

/** Measure one stem's loudness. */
export async function measureStem(file: string): Promise<{ lufs: number | null; truePeakDb: number | null; hasAudio: boolean }> {
  if (!existsSync(file)) return { lufs: null, truePeakDb: null, hasAudio: false };
  const m = measureLoudness(file);
  return { lufs: m.lufs, truePeakDb: m.truePeakDb, hasAudio: m.hasAudio ?? false };
}

/** Mix stems into one WAV with per-stem gains, then return the mixed file. */
export async function mixStems(spec: StemSpec, outWav: string, log?: (line: string) => void): Promise<void> {
  const l = log ?? ((line: string) => console.log(line));
  const inputs: string[] = [];
  const filters: string[] = [];
  let inputIdx = 0;

  const addStem = (kind: Stem["kind"], file?: string) => {
    if (!file || !existsSync(file)) return;
    const t = STEM_TARGETS[kind];
    const gainDb = 20 * Math.log10(Math.max(0.01, t.gain));
    inputs.push(file);
    filters.push(`[${inputIdx}:a]volume=${gainDb}dB[a${inputIdx}]`);
    inputIdx++;
  };

  addStem("voice", spec.voice);
  addStem("music", spec.music);
  addStem("ambience", spec.ambience);
  addStem("sfx", spec.sfx);

  if (inputs.length === 0) throw new Error("mixStems: no stem files provided");

  const filter = filters.join(";") + `;`;
  // Sum all stem outputs.
  const sumInputs = inputs.map((_, i) => `[a${i}]`).join("");
  const amix = `${sumInputs}amix=inputs=${inputs.length}:duration=longest:normalize=0[aout]`;

  const args = [
    "-hide_banner", "-loglevel", "error", "-y",
    ...inputs.flatMap((f) => ["-i", f]),
    "-filter_complex", filter + amix,
    "-map", "[aout]",
    "-ar", "48000", "-c:a", "pcm_s24le",
    outWav,
  ];
  const r = runFfmpeg(args);
  if (!r.ok) throw new Error(`mixStems: ffmpeg failed: ${(r.stderr ?? "").slice(-800)}`);
  l(`[stems] mixed ${inputs.length} stem(s) -> ${outWav}`);
}

/** Verify each stem is present and within 3 LU of its target. */
export async function verifyStems(spec: StemSpec): Promise<{ ok: boolean; report: Record<string, { lufs: number | null; target: number; within: boolean }> }> {
  const report: Record<string, { lufs: number | null; target: number; within: boolean }> = {};
  let ok = true;

  const kinds: Stem["kind"][] = ["voice", "music", "ambience", "sfx"];
  for (const kind of kinds) {
    const file = spec[kind];
    const target = STEM_TARGETS[kind].lufs;
    if (!file) {
      report[kind] = { lufs: null, target, within: true }; // optional stem
      continue;
    }
    const m = await measureStem(file);
    const within = m.lufs !== null && Math.abs(m.lufs - target) <= 3;
    report[kind] = { lufs: m.lufs, target, within };
    if (!within) ok = false;
  }

  return { ok, report };
}
