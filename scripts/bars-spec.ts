/**
 * scripts/bars-spec.ts — write keyless `bars` specs for all three methods.
 *
 * A bars film uses the same cited numbers as the depth film, but the spec's
 * `kind` is "bars": the values need not descend, and every renderer must draw
 * them as a chart rather than silently falling back to a shoreline. This is
 * the fixture the Phase 5 gates render and measure.
 *
 *   npx tsx scripts/bars-spec.ts
 *
 * Writes:
 *   output/demo-depth-bars-animation/spec.json
 *   output/demo-depth-bars-cinematic/spec.json
 *   output/demo-depth-bars-lemo/spec.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatDims, validateSpec } from "../src/generator/spec.schema";
import type { ShotSpec } from "../src/generator/spec.schema";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

// VoxCPM2 is the product default; kitten2 is the fallback for machines where it
// cannot load (~6 GB free needed). The gate records which engine it measured.
const ENGINE = arg("engine", "voxcpm2") === "kitten2" ? "kitten2" : "voxcpm2";
const VOICE = arg("voice", ENGINE === "kitten2" ? "Bruno" : "narrator-calm") ?? "narrator-calm";

const SOURCE = "NOAA · Guinness World Records · PADI";
const ITEMS = [
  { label: "Recreational dive limit", value: 40, note: "PADI open-water limit" },
  { label: "Deepest scuba dive", value: 332, note: "Ahmed Gabr, 2014" },
  { label: "Burj Khalifa", value: 828, note: "The tallest building, end to end" },
  { label: "Titanic wreck", value: 3800, note: "North Atlantic" },
  { label: "Mount Everest", value: 8849, note: "2020 China-Nepal survey" },
  { label: "Challenger Deep", value: 10935, note: "NOAA" },
];
const LINES = [
  "A diver can reach 40 metres.",
  "Record dive: 332 m.",
  "One Burj Khalifa, head down.",
  "Titanic: 3,800 m down.",
  "Everest: still 2 km to go.",
  "Challenger Deep: 11 km.",
];
// The word a caption highlights. It must appear in the caption text; the chart
// itself always prints the exact cited value from `ITEMS`.
const KEYWORDS = [["40"], ["332"], ["Burj"], ["3,800"], ["Everest"], ["11"]];

function spec(id: string, method: string): ShotSpec {
  const dims = formatDims("9:16");
  const raw = {
    id,
    title: "How deep is the ocean?",
    fps: 30,
    width: dims.width,
    height: dims.height,
    settings: { format: "9:16", method, quality: "final" },
    data: { kind: "bars", title: "How deep is the ocean?", unit: "m", source: SOURCE, items: ITEMS },
    hook: { text: "How deep does it go?", keywordHighlight: [], t: 0, duration: 2.5 },
    story: {
      characters: [],
      beats: ITEMS.map((it, i) => ({
        id: `b${i + 1}`,
        from: 3 + i * 4.1,
        to: 3 + (i + 1) * 4.1,
        say: it.label,
        see: "a chart of the number",
      })),
    },
    scenes: [{ scene: "data", kit: "ocean", from: 0, to: 27 }],
    events: ITEMS.map((it, i) => ({
      t: 3 + i * 4.1,
      name: `bar-${i + 1}-${it.value}`,
      sfx: [{ tag: i === ITEMS.length - 1 ? "impact_soft_bodies" : "underwater_bubbles", gain: 0.3 }],
      ...(i === ITEMS.length - 1 ? { impact: true } : {}),
    })),
    captions: ITEMS.map((_, i) => ({
      text: LINES[i]!,
      // Start on the beat so the line has the whole 4.1 s slot: Kitten2's
      // measured lines for the longer numbers overran a 3.6 s window.
      from: 3 + i * 4.1,
      // The last slot is clipped by the film's length; the voice still ends
      // inside it.
      to: Math.min(27, 3 + (i + 1) * 4.1 - 0.2),
      keyword: KEYWORDS[i]!,
    })),
    audio: {
      narration: { enabled: true, engine: ENGINE, voice: VOICE },
      scored: true,
      music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
      ambient: [{ tag: "rumble_deep", from: 3, to: 27, vol: 0.4, fadeIn: 3, fadeOut: 2.5 }],
    },
  };
  return validateSpec(raw as unknown as ShotSpec);
}

for (const method of ["animation", "cinematic", "lemo"]) {
  const id = `demo-depth-bars-${method}`;
  const dir = join("output", id);
  mkdirSync(dir, { recursive: true });
  const validated = spec(id, method);
  writeFileSync(join(dir, "spec.json"), JSON.stringify(validated, null, 2));
  console.log(`[bars-spec] ${id} · ${validated.data?.items.length} cited values · ${dir}`);
}
