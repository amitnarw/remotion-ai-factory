/**
 * src/generator/render/stems.ts — the four measurable layers of the mix.
 *
 * The soundtrack is one WAV (soundtrack.ts). To check it layer by layer, the
 * same resolved spec is rendered four more times with `layer` set, so each
 * stem plays exactly the cues, gains and ducking the full mix gives it. Each
 * stem is then brought to its design loudness (audio-stems.ts STEM_TARGETS)
 * and verified within 3 LU. These files are for measurement, not for the
 * master: the final MP4 is still mastered from the one full mix.
 *
 * Stems are cached per layer, keyed off the soundtrack key plus the layer, so
 * a re-run reuses them and any spec or file edit invalidates them.
 */
import { createHash } from "crypto";
import { existsSync, mkdirSync } from "fs";
import { join } from "path";
import { measureLoudness, runFfmpeg } from "../ffmpeg";
import { STEM_TARGETS, verifyStems, type StemSpec } from "../audio-stems";
import type { ShotSpec } from "../spec.schema";
import { renderAudioTrack } from "./audio";
import type { BrowserPool } from "./browser";

/** The four layers every mix is checked in. */
export const STEM_LAYERS = ["music", "ambience", "sfx", "voice"] as const;
export type StemLayer = (typeof STEM_LAYERS)[number];

export interface StemLayerReport {
  layer: StemLayer;
  /** Normalised stem this report measured. */
  file: string;
  /** Loudness of the layer as the full mix plays it. */
  rawLufs: number | null;
  /** Loudness after the corrective gain, the number compared to target. */
  lufs: number | null;
  truePeakDb: number | null;
  target: number;
  /** Gain applied to bring the layer to its target. */
  gainDb: number;
  within: boolean;
}

export interface StemsResult {
  ok: boolean;
  layers: StemLayerReport[];
  seconds: number;
}

/**
 * Render, normalise and verify the four stems of a resolved spec.
 * `baseKey` is the soundtrack cache key; each stem folds its layer into it.
 */
export async function renderStems(opts: {
  spec: ShotSpec;
  id: string;
  serveUrl: string;
  pool: BrowserPool;
  durationInFrames: number;
  baseKey: string;
  log: (line: string) => void;
}): Promise<StemsResult> {
  const t0 = Date.now();
  const root = process.cwd();
  const dir = join(root, "output", opts.id, "stems");
  mkdirSync(dir, { recursive: true });

  const layers: StemLayerReport[] = [];
  const files: StemSpec = {};

  for (const layer of STEM_LAYERS) {
    const key = createHash("sha1").update(`${opts.baseKey}|stem|${layer}`).digest("hex");
    const chunks = join(dir, "chunks", layer);
    mkdirSync(chunks, { recursive: true });
    const rendered = await renderAudioTrack({
      dir: chunks,
      key,
      serveUrl: opts.serveUrl,
      inputProps: { spec: opts.spec, layer },
      pool: opts.pool,
      durationInFrames: opts.durationInFrames,
      log: opts.log,
    });

    const raw = measureLoudness(rendered.file);
    const target = STEM_TARGETS[layer].lufs;
    const file = join(dir, `${layer}.wav`);
    if (raw.lufs !== null) {
      // Loudnorm, not plain gain: a ducked music section can sit tens of LU
      // below the mix, and a flat boost would clip its peaks. loudnorm's
      // limiter keeps the stem uncut while still landing on its target.
      const r = runFfmpeg([
        "-hide_banner", "-loglevel", "error", "-y",
        "-i", rendered.file,
        "-af", `loudnorm=I=${target}:TP=-1:LRA=11`,
        "-ar", "48000", "-c:a", "pcm_s24le",
        file,
      ]);
      if (!r.ok || !existsSync(file)) {
        throw new Error(`renderStems: normalising the ${layer} stem failed: ${(r.stderr ?? "").slice(-400)}`);
      }
    }
    files[layer] = file;
    const after = measureLoudness(file);
    layers.push({
      layer,
      file,
      rawLufs: raw.lufs,
      lufs: after.lufs,
      truePeakDb: after.truePeakDb,
      target,
      gainDb: raw.lufs !== null && after.lufs !== null ? Number((after.lufs - raw.lufs).toFixed(2)) : 0,
      within: false, // filled from verifyStems below
    });
    opts.log(`[stems] ${layer}: ${raw.lufs === null ? "silent" : `${raw.lufs.toFixed(1)} -> ${after.lufs?.toFixed(1) ?? "?"} LUFS`} (target ${target})`);
  }

  const verified = await verifyStems(files);
  for (const l of layers) {
    if (l.lufs !== null && verified.report[l.layer]) l.within = verified.report[l.layer]!.within;
  }
  // A layer with no sound is a gap, not an optional stem.
  const ok = layers.every((l) => l.lufs !== null && l.within) && verified.ok;
  return { ok, layers, seconds: (Date.now() - t0) / 1000 };
}
