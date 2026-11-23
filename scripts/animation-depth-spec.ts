/**
 * scripts/animation-depth-spec.ts — write the spec for the Method B
 * "How deep is the ocean?" animation film.
 *
 * Builds a schema-validated ShotSpec with data.kind === "depth" so
 * sceneDataFor/method B selects the Three.js depth dive, with narration
 * (voxcpm2 / narrator-calm by default; `--engine kitten2 --voice Bruno` on a
 * machine where VoxCPM2 cannot load), captions derived from depthPlan, and the
 * shared audio spine (music, two beds, SFX events).
 *
 * Usage:
 *   npx tsx scripts/animation-depth-spec.ts [--seconds 30] [--width 1080] [--height 1920] [--fps 30]
 *   npx tsx scripts/animation-depth-spec.ts --run demo-depth-animation
 *   npx tsx scripts/animation-depth-spec.ts --engine kitten2 --voice Bruno
 *
 * Writes output/<id>/spec.json. Render with method-check/method-clip.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { depthPlan, type DepthBlock } from "../src/methods/animation/depth-plan";
import { formatDims, validateSpec } from "../src/generator/spec.schema";

const DEPTH_BLOCK: DepthBlock = {
  kind: "depth",
  title: "How deep is the ocean?",
  unit: "m",
  source: "NOAA · Guinness World Records · PADI",
  items: [
    { label: "Recreational dive limit", value: 40, art: "diver", note: "PADI open-water limit" },
    { label: "Deepest scuba dive", value: 332, art: "diver", note: "Ahmed Gabr, 2014" },
    { label: "Burj Khalifa", value: 828, art: "tower", note: "The tallest building, end to end", pose: { side: "right", scale: 1.35, overflow: true } },
    { label: "Titanic wreck", value: 3800, art: "ship", note: "North Atlantic, 3 800 m down" },
    { label: "Mount Everest", value: 8849, art: "mountain", note: "The summit, from the sea floor", pose: { side: "left", scale: 1.25, overflow: true } },
    { label: "Challenger Deep", value: 10935, art: "trench", note: "The deepest point on Earth" },
  ],
};

const LINES = [
  "A diver can reach 40 metres.",
  "Deepest dive: 332 m.",
  "That is one Burj Khalifa, head down.",
  "It rests at 3,800 m.",
  "Everest would still have 2 km to go.",
  "Nearly 11 km down.",
];

const KEYWORDS: string[][] = [["40"], ["332"], ["Burj"], ["3,800"], ["Everest"], ["11"]];

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

const run = arg("run");
const seconds = Number(arg("seconds", "30")) || 30;
const width = Number(arg("width", "1080")) || 1080;
const height = Number(arg("height", "1920")) || 1920;
const fps = Number(arg("fps", "30")) || 30;
// VoxCPM2 is the product default; kitten2 is the fallback for machines where
// VoxCPM2 cannot load (it needs ~6 GB free). The gate records which engine it
// measured.
const engine = arg("engine", "voxcpm2") === "kitten2" ? "kitten2" : "voxcpm2";
const voice = arg("voice", engine === "kitten2" ? "Bruno" : "narrator-calm") ?? "narrator-calm";

const id = run ?? "demo-depth-animation";
const videoDir = join("output", id);
mkdirSync(videoDir, { recursive: true });

const plan = depthPlan(DEPTH_BLOCK, seconds);
const closeAt = plan.closeAt;

const captions: Array<{ text: string; from: number; to: number; keyword?: string[] }> = [];
DEPTH_BLOCK.items
  .slice()
  .sort((a, b) => a.value - b.value)
  .forEach((_, i) => {
    const stop = plan.stops[i];
    captions.push({
      text: LINES[i],
      from: stop.from,
      to: stop.to,
      keyword: KEYWORDS[i],
    });
  });
captions.push({
  text: "3.7 km.",
  from: closeAt,
  to: seconds,
  keyword: ["3.7"],
});

// Top-level SFX events aligned to depthPlan stop arrivals. Times match the
// animation plan's stop windows (hook 0-3, then 6 equal stops, then close).
const sfxCues = [
  { t: 0.1, name: "surface-splash", tag: "splash", gain: 1 },
  { t: plan.stops[0].at, name: "stop-40-bubbles", tag: "underwater_bubbles", gain: 0.3 },
  { t: plan.stops[1].at, name: "stop-332-lamp", tag: "ocean_splash", gain: 0.22 },
  { t: plan.stops[2].at, name: "stop-828-tower", tag: "interior_door_creak", gain: 0.35 },
  { t: plan.stops[3].at, name: "stop-3800-ship", tag: "ocean_ship_horn", gain: 0.5 },
  { t: plan.stops[4].at, name: "stop-8849-current", tag: "underwater_bubbles", gain: 0.18 },
  { t: plan.stops[5].at, name: "stop-10935-trench", tag: "impact_soft_bodies", gain: 0.45 },
  { t: closeAt + 0.7, name: "resolve", tag: "ocean_waves", gain: 0.3 },
];
const events = sfxCues.map((c) => ({
  t: c.t,
  name: c.name,
  sfx: [{ tag: c.tag, gain: c.gain }],
  ...(c.name === "stop-10935-trench" ? { impact: true } : {}),
}));

const spec = {
  id,
  title: "How deep is the ocean?",
  fps,
  width,
  height,
  settings: { format: "9:16", method: "animation", quality: "final" },
  hook: { text: "How deep does the ocean go?", keywordHighlight: [], t: 0, duration: 2.5 },
  data: DEPTH_BLOCK,
  scenes: [{ scene: "deep", kit: "ocean", from: 0, to: 28 }],
  events,
  captions,
  audio: {
    narration: { enabled: true, engine, voice },
    music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
    ambient: [
      { tag: "ocean_waves", from: 0, to: 4.5, vol: 0.5, fadeOut: 2.5 },
      { tag: "rumble_deep", from: 3, to: seconds, vol: 0.4, fadeIn: 3, fadeOut: 2.5 },
    ],
  },
};

const shape =
  width === 1920 && height === 1080
    ? "16:9"
    : width === 1080 && height === 1080
      ? "1:1"
      : width === 1080 && height === 1920
        ? "9:16"
        : null;
if (!shape) throw new Error(`unsupported output ${width}x${height}; use 1080x1920, 1920x1080 or 1080x1080`);
const dims = formatDims(shape);
const validated = validateSpec({
  ...spec,
  width: dims.width,
  height: dims.height,
  settings: { ...spec.settings, format: shape },
});

writeFileSync(join(videoDir, "spec.json"), JSON.stringify(validated, null, 2));
console.log(`[animation-depth-spec] wrote ${join(videoDir, "spec.json")}`);
console.log(
  `    ${seconds} s · ${width}x${height} · ${fps} fps · ${captions.length} captions · narration: ${engine}/${voice}`,
);
