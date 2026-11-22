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
  "The deepest dive ever: 332 metres.",
  "That is one Burj Khalifa, head down.",
  "The Titanic rests at 3,800 metres.",
  "Mount Everest still has 2 km to go.",
  "Challenger Deep: 10,935 m.",
];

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
    captions: ITEMS.map((it, i) => ({
      text: LINES[i]!,
      from: 3 + i * 4.1 + 0.3,
      to: 3 + (i + 1) * 4.1 - 0.2,
      keyword: [it.value.toLocaleString("en-US")],
    })),
    audio: {
      narration: { enabled: true, engine: "voxcpm2", voice: "narrator-calm" },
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
