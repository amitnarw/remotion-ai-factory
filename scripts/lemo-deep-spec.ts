/**
 * scripts/lemo-deep-spec.ts — write the spec for the lemo "How deep is the
 * ocean" showcase (Phase 4).
 *
 * Same depth topic and the same cited numbers as the cinematic film, but the
 * picture is method C: seven beats, each one worded so the lemo router reaches
 * a different medium (sketch, print, 3d-object, film-stock, painting,
 * light-abstract, chart). The showcase's job is to prove the medium library
 * works as a film, not just as isolated stills.
 *
 * Real numbers:
 *   40 m      PADI recreational dive limit (open water)
 *   332 m     Ahmed Gabr, deepest scuba dive, 2014 (Guinness World Records)
 *   828 m     Burj Khalifa, total height
 *   3 800 m   RMS Titanic wreck site
 *   8 849 m   Mount Everest, 2020 joint China-Nepal survey
 *   10 935 m  Challenger Deep, NOAA
 *   3 700 m   mean ocean depth, NOAA
 *
 * Usage:
 *   npx tsx scripts/lemo-deep-spec.ts [--seconds 30]
 *
 * Writes output/demo-depth-lemo/spec.json. Nothing is rendered.
 */
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { formatDims, validateSpec, videoSeconds } from "../src/generator/spec.schema";
import { routeBeats } from "../src/methods/lemo/router";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

const seconds = Number(arg("seconds", "30")) || 30;
const id = "demo-depth-lemo";

/** The seven beats, worded to cue the medium in the `see` column.
 *  `say` is the art's own short label; the caption below carries the spoken
 *  sentence, so the film never prints the same line twice. */
const BEATS = [
  {
    id: "b1",
    from: 3.0,
    to: 6.5,
    say: "The dive limit",
    see: "A sketch of the diver.",
  },
  {
    id: "b2",
    from: 6.5,
    to: 10.1,
    say: "332 metres",
    see: "A printed newspaper headline.",
  },
  {
    id: "b3",
    from: 10.1,
    to: 13.6,
    say: "One Burj Khalifa",
    see: "A block model of the tower.",
  },
  {
    id: "b4",
    from: 13.6,
    to: 17.1,
    say: "The Titanic",
    see: "Archive footage of the wreck.",
  },
  {
    id: "b5",
    from: 17.1,
    to: 20.7,
    say: "Mount Everest",
    see: "A painted canvas of the summit.",
  },
  {
    id: "b6",
    from: 20.7,
    to: 26.2,
    say: "Challenger Deep",
    see: "A single point of light in the dark.",
  },
  {
    id: "b7",
    from: 26.2,
    to: 29.5,
    say: "3,700 metres",
    see: "The average depth of the ocean.",
  },
];

/** The spoken line for each stop: the fact, the citation, in one sentence. */
const LINES = [
  "A diver can reach 40 metres.",
  "The deepest dive ever: 332 metres.",
  "That is one Burj Khalifa, held head down.",
  "The Titanic rests at 3,800 metres.",
  "Mount Everest still has 2 km to go.",
  "Challenger Deep: 10,935 metres.",
  "3.7 km.",
];

/** Captions carry the spoken line, one per stop. */
const CAPTIONS = BEATS.map((b, i) => ({
  text: LINES[i]!,
  from: b.from,
  to: b.to,
  keyword: [LINES[i]!.match(/\d[\d,.]*/)?.[0]?.replace(/,$/, "") ?? ""].filter(Boolean),
}));

// SFX sit on the film's own beats. Every tag resolves from the library, so a
// keyless run is never silent and no cue can crash the mux.
const EVENTS = [
  { t: 0.8, name: "surface-splash", tag: "splash", gain: 1 },
  { t: BEATS[0].from, name: "stop-40-bubbles", tag: "underwater_bubbles", gain: 0.3 },
  { t: BEATS[1].from, name: "stop-332-pressure", tag: "ocean_splash", gain: 0.22 },
  { t: BEATS[2].from, name: "stop-828-tower", tag: "interior_door_creak", gain: 0.35 },
  { t: BEATS[3].from, name: "stop-3800-ship", tag: "ocean_ship_horn", gain: 0.5 },
  { t: BEATS[4].from, name: "stop-8849-current", tag: "underwater_bubbles", gain: 0.18 },
  { t: BEATS[5].from, name: "stop-10935-trench", tag: "impact_soft_bodies", gain: 0.45, impact: true },
  { t: BEATS[6].from, name: "close-mean-depth", tag: "ocean_waves", gain: 0.3 },
];

const spec = {
  id,
  title: "How deep is the ocean?",
  fps: 30,
  width: 1080,
  height: 1920,
  settings: { format: "9:16", method: "lemo", quality: "final" },
  hook: { text: "How deep does it go?", keywordHighlight: [], t: 0, duration: 2.5 },
  data: {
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
  },
  story: { characters: [], beats: BEATS },
  scenes: [{ scene: "demo", kit: "ocean", from: 0, to: seconds }],
  events: EVENTS.map((e) => ({
    t: e.t,
    name: e.name,
    sfx: [{ tag: e.tag, gain: e.gain }],
    ...(e.impact ? { impact: true } : {}),
  })),
  captions: CAPTIONS,
  audio: {
    narration: { enabled: true, engine: "voxcpm2", voice: "narrator-calm" },
    scored: true,
    music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
    ambient: [
      { tag: "ocean_waves", from: 0, to: 4.5, vol: 0.5, fadeOut: 2.5 },
      { tag: "rumble_deep", from: 3, to: seconds, vol: 0.4, fadeIn: 3, fadeOut: 2.5 },
    ],
  },
};

const dims = formatDims("9:16");
const validated = validateSpec({ ...spec, width: dims.width, height: dims.height });
const dir = join("output", id);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "spec.json"), JSON.stringify(validated, null, 2));

// Print the routing now: a showcase that quietly used one medium would still
// render, so the mediums are asserted here, before the expensive step.
const plan = routeBeats(validated);
const mediums = plan.segments.map((s) => `${s.medium}:${s.style}`);
const distinct = [...new Set(plan.segments.map((s) => s.medium))];
console.log(`[lemo-deep-spec] wrote ${join(dir, "spec.json")}`);
console.log(
  `    ${videoSeconds(validated)} s · ${validated.width}x${validated.height} · ${validated.fps} fps · ` +
    `${validated.captions.length} captions · narration: voxcpm2/narrator-calm`,
);
console.log(`    ${distinct.length} mediums: ${mediums.join(" · ")}`);
if (distinct.length < 3) {
  console.error(`[lemo-deep-spec] FAIL - the showcase needs at least 3 mediums, got ${distinct.length}`);
  process.exit(1);
}
