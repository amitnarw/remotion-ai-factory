/**
 * scripts/lemo-demo.ts - keyless specs for lemo's per-medium gate.
 *
 * Phase 4 gate: every medium gets three stills and one 4 s clip through the
 * real router. A forced style is the only honest way to guarantee a medium is
 * exercised (auto routing is tested separately), so the demo spec sets
 * lemoStyleMode "forced" and lemoStyle to the requested slug.
 *
 * Nothing here calls a model or reads audio. The picture is deterministic.
 */
import { findPack, LEMO_PACKS, type LemoPack } from "../src/methods/lemo/packs";
import type { ShotSpec } from "../src/generator/spec.schema";

/** `--name value`, or the fallback. */
export function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

/** The canonical pack for a medium: first usable pack by library number. */
export function packForMedium(medium: string): LemoPack {
  const packs = LEMO_PACKS.filter((p) => p.supported && p.medium === medium).sort(
    (a, b) => a.num - b.num,
  );
  if (packs.length === 0) {
    throw new Error(`lemo: no usable style packs for medium "${medium}"`);
  }
  return packs[0]!;
}

/**
 * A 6 s, 9:16, one-beat spec that forces one style. The beat has real words
 * and a real caption so the stills exercise text, not just a background.
 */
export function lemoGateSpec(
  opts: { style?: string; medium?: string; seconds?: number } = {},
): ShotSpec {
  const seconds = Math.max(2, opts.seconds ?? 6);
  const style = opts.style ?? (opts.medium ? packForMedium(opts.medium).slug : "art-deco");
  const pack = findPack(style);
  if (!pack) {
    throw new Error(`lemo: unknown style "${style}" - see npm run method:list`);
  }
  return {
    id: "demo-lemo",
    title: `Lemo gate - ${pack.medium}`,
    fps: 30,
    width: 1080,
    height: 1920,
    settings: {
      format: "9:16",
      method: "lemo",
      quality: "final",
      lemoStyleMode: "forced",
      lemoStyle: style,
      // The gate forces a data medium on a one-beat spec with no figures; the
      // sample figures are evidence content, not a product path (router.ts).
      lemoSampleContent: true,
    },
    story: {
      characters: [],
      beats: [
        {
          id: "b1",
          from: 0,
          to: seconds,
          say: "Forty metres down, the light begins to fade.",
          see: "A labelled cutaway of the water column.",
          pace: "normal",
        },
      ],
    },
    captions: [{ text: "40 metres down", from: 0.4, to: Math.max(1.2, seconds - 0.4) }],
    scenes: [{ scene: "demo", from: 0, to: seconds }],
  } as unknown as ShotSpec;
}
