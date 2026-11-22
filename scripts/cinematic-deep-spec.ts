/**
 * scripts/cinematic-deep-spec.ts — write the spec for the cinematic "How deep
 * is the ocean" film.
 *
 * Builds a ShotSpec with data.kind === "depth" so data.ts selects the `deep`
 * stage, narration enabled (voxcpm2 / narrator-calm), captions derived from
 * the deep block, and the shared audio spine (music, two beds, SFX events).
 *
 * The spec is run through validateSpec() so bad fields fail loudly instead of
 * being silently dropped by an `as unknown as ShotSpec` cast.
 *
 * Usage:
 *   npx tsx scripts/cinematic-deep-spec.ts [--seconds 30] [--width 1080] [--height 1920] [--fps 30]
 *   npx tsx scripts/cinematic-deep-spec.ts --run demo-depth-cinematic
 *
 * Writes output/<id>/spec.json. Nothing is rendered; the render step comes
 * next (cinematic-check.ts).
 */

import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { deepCues } from "../src/methods/cinematic/scene/deep-shots";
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
    { label: "Burj Khalifa", value: 828, art: "tower", note: "The tallest building, end to end" },
    { label: "Titanic wreck", value: 3800, art: "ship", note: "North Atlantic, 3 800 m down" },
    { label: "Mount Everest", value: 8849, art: "mountain", note: "The summit, from the sea floor" },
    { label: "Challenger Deep", value: 10935, art: "trench", note: "The deepest point on Earth" },
  ],
};

const LINES = [
  "A diver can reach 40 metres.",
  "The deepest dive ever: 332 m.",
  "That is one Burj Khalifa, head down.",
  "Titanic rests at 3,800 m.",
  "Everest would still have 2 km to go.",
  "Nearly 11 km down.",
];

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

const run = arg("run");
const seconds = Number(arg("seconds", "30")) || 30;
const width = Number(arg("width", "1080")) || 1080;
const height = Number(arg("height", "1920")) || 1920;
const fps = Number(arg("fps", "30")) || 30;

const id = run ?? "demo-depth-cinematic";
const videoDir = join("output", id);
mkdirSync(videoDir, { recursive: true });

const plan = depthPlan(DEPTH_BLOCK, seconds);
const cues = deepCues(DEPTH_BLOCK.items, seconds);
const closeAt = plan.closeAt;

// Caption windows: one per stop plus the close. Windows span the full stop
// (minus small margins) so voice lines always fit inside their caption.
// The hook voice plays without a caption (matches the animation film's pattern:
// hook text is spoken, not captioned).
const captions: Array<{ text: string; from: number; to: number; keyword?: string[] }> = [];
const KEYWORDS: string[][] = [
  ["40"],
  ["332"],
  ["Burj"],
  ["3,800"],
  ["Everest"],
  ["11"],
];
DEPTH_BLOCK.items.sort((a, b) => a.value - b.value).forEach((item, i) => {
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

// Top-level events: this is what resolveAudio() and CompositionAudio read.
// Every tag either matches the library or has a public/sfx/<tag>.wav synth
// fallback, so no cue can crash the render with a missing file.
const sfxCues = [
  { t: cues.splash, name: "surface-splash", tag: "splash", gain: 1 },
  { t: cues.stop[0], name: "stop-40-bubbles", tag: "underwater_bubbles", gain: 0.30 },
  { t: cues.stop[1], name: "stop-332-lamp", tag: "ocean_splash", gain: 0.22 },
  { t: cues.stop[2], name: "stop-828-tower", tag: "interior_door_creak", gain: 0.35 },
  { t: cues.stop[3], name: "stop-3800-ship", tag: "ocean_ship_horn", gain: 0.50 },
  { t: cues.stop[4], name: "stop-8849-current", tag: "underwater_bubbles", gain: 0.18 },
  { t: cues.stop[5], name: "stop-10935-trench", tag: "impact_soft_bodies", gain: 0.45 },
  { t: cues.resolve, name: "resolve", tag: "ocean_waves", gain: 0.30 },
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
  settings: { format: "9:16", method: "cinematic", quality: "final" },
  hook: { text: "How deep does it go?", keywordHighlight: [], t: 0, duration: 2.5 },
  data: DEPTH_BLOCK,
  scenes: [{ scene: "deep", kit: "ocean", from: 0, to: seconds - 2 }],
  events,
  captions,
  audio: {
    narration: { enabled: true, engine: "voxcpm2", voice: "narrator-calm" },
    // The film's own cues drive the score: one music section per stop, a bed,
    // and a designed transition on each stop (audio-resolve.ts).
    scored: true,
    music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
    ambient: [
      { tag: "ocean_waves", from: 0, to: 4.5, vol: 0.5, fadeOut: 2.5 },
      { tag: "rumble_deep", from: 3, to: seconds, vol: 0.4, fadeIn: 3, fadeOut: 2.5 },
    ],
  },
};

// Validate through the real schema: bad fields fail loudly here rather than
// being silently stripped downstream. The schema overrides width/height from
// settings.format, so the requested size must match a supported format.
const shape =
  width === 1920 && height === 1080 ? "16:9" :
  width === 1080 && height === 1080 ? "1:1" :
  width === 1080 && height === 1920 ? "9:16" : null;
if (!shape) {
  throw new Error(`unsupported output ${width}x${height}; use 1080x1920, 1920x1080 or 1080x1080`);
}
const dims = formatDims(shape);
const validated = validateSpec({
  ...spec,
  width: dims.width,
  height: dims.height,
  settings: { ...spec.settings, format: shape },
});

writeFileSync(join(videoDir, "spec.json"), JSON.stringify(validated, null, 2));
console.log(`[cinematic-deep-spec] wrote ${join(videoDir, "spec.json")}`);
console.log(`    ${seconds} s · ${width}x${height} · ${fps} fps · ${captions.length} captions · narration: voxcpm2/narrator-calm`);
