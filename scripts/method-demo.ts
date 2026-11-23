/**
 * scripts/method-demo.ts — keyless demo specs for method B's gates.
 *
 * `sea` is the art-direction reference (one boat, no data). `depth` is the
 * data film: one continuous dive, six real depths, captions, no API keys.
 *
 * Every number in `depth` is checkable:
 *   40 m      PADI recreational depth limit (open water)
 *   332 m     Ahmed Gabr, deepest scuba dive, 2014 (Guinness World Records)
 *   828 m     Burj Khalifa, total height
 *   3 800 m   RMS Titanic wreck site
 *   8 849 m   Mount Everest, 2020 joint China–Nepal survey
 *   10 935 m  Challenger Deep, NOAA
 *   3 700 m   mean ocean depth, NOAA
 *
 * The caption windows come from the same depthPlan the picture uses, so the
 * words and the counter are always on the same number.
 */
import { depthPlan, type DepthBlock } from "../src/methods/animation/depth-plan";
import type { ShotSpec } from "../src/generator/spec.schema";

const base = {
  id: "demo",
  fps: 30,
  width: 1080,
  height: 1920,
  palette: "pastelDay",
  events: [],
} as const;

export function seaDemo(): ShotSpec {
  return {
    ...base,
    title: "What if the oceans vanished for ten seconds?",
    // The stage is named, not inferred: this demo is the coast and says so.
    animation: { stage: "sea", why: "the story is set on the water" },
    hook: { text: "What if the oceans vanished?", keywordHighlight: [], t: 0, duration: 2.5 },
    // The gate renders this exactly as a wizard plan does: no spec.data, one
    // look, narration on. The windows are wide enough for a spoken line of
    // each length, so the gate's voice-window check is a real check here.
    captions: [
      { text: "Right now, the sea looks calm.", from: 0.5, to: 4.8, keyword: ["calm"] },
      { text: "But 71% of the planet is water.", from: 5.0, to: 9.3, keyword: ["71%"] },
      { text: "What happens if it drains away?", from: 9.5, to: 13.6 },
    ],
    scenes: [
      { scene: "beach", kit: "ocean", from: 0, to: 4 },
      { scene: "sea", kit: "ocean", from: 4, to: 8 },
      { scene: "boat", kit: "ocean", from: 8, to: 12 },
    ],
    // Real audio through the shared resolver, so a keyless gate is not silent:
    // a score, the sea bed, and two cues the story calls for.
    audio: {
      // KittenTTS 2 is the CPU batch engine: the gate can synthesise these four
      // lines on a machine that cannot load VoxCPM2's ~6 GB model, and the
      // spine being tested (mux + master) is the same for either engine.
      narration: { enabled: true, engine: "kitten2", voice: "Bruno" },
      music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
      ambient: [{ tag: "ocean_waves", from: 0, to: 14, vol: 0.5, fadeIn: 1, fadeOut: 2.5 }],
    },
    events: [
      { t: 0.1, name: "hook", targets: [], sfx: [{ tag: "ocean_splash" }] },
      { t: 9.6, name: "drain", targets: [], sfx: [{ tag: "rumble_deep" }] },
    ],
    settings: { format: "9:16", quality: "final" },
  } as unknown as ShotSpec;
}

/** `--demo sky`: the incident story staged honestly — a sun that never sets. */
export function skyDemo(): ShotSpec {
  return {
    ...base,
    id: "demo-sky",
    title: "What if the sun never set?",
    animation: { stage: "sky", why: "the story is the daylight itself" },
    hook: { text: "What if the sun never set?", keywordHighlight: [], t: 0, duration: 2.5 },
    // Same spine as the sea demo: narration, a score, a bed and two cues.
    captions: [
      { text: "The sun would stop going down.", from: 0.5, to: 4.8, keyword: ["stop"] },
      { text: "One afternoon, forever.", from: 5.0, to: 9.2, keyword: ["forever"] },
      { text: "No night. No rest. No reset.", from: 9.4, to: 13.6 },
    ],
    scenes: [
      { scene: "dawn", kit: "countryside", from: 0, to: 4 },
      { scene: "noon", kit: "countryside", from: 4, to: 8 },
      { scene: "dusk", kit: "countryside", from: 8, to: 12 },
    ],
    audio: {
      narration: { enabled: true, engine: "kitten2", voice: "Bruno" },
      music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
      ambient: [{ tag: "wind_city", from: 0, to: 14, vol: 0.35, fadeIn: 1, fadeOut: 2.5 }],
    },
    events: [
      { t: 0.1, name: "hook", targets: [], sfx: [{ tag: "whoosh_dissolve" }] },
      { t: 9.5, name: "dusk", targets: [], sfx: [{ tag: "bell" }] },
    ],
    settings: { format: "9:16", quality: "final" },
  } as unknown as ShotSpec;
}

/** `--demo landscape`: the tallest-mountain premise, staged as high ground. */
export function landscapeDemo(): ShotSpec {
  return {
    ...base,
    id: "demo-landscape",
    title: "How tall can a mountain grow?",
    animation: { stage: "landscape", why: "the story is height and scale on land" },
    hook: { text: "How tall can a mountain grow?", keywordHighlight: [], t: 0, duration: 2.5 },
    captions: [
      { text: "Every year, mountains grow.", from: 0.5, to: 4.8, keyword: ["grow"] },
      { text: "But nothing grows forever.", from: 5.0, to: 9.2, keyword: ["forever"] },
      { text: "Gravity sets the ceiling.", from: 9.4, to: 13.6 },
    ],
    scenes: [
      { scene: "aside", kit: "countryside", from: 0, to: 4 },
      { scene: "push", kit: "countryside", from: 4, to: 8 },
      { scene: "peak", kit: "countryside", from: 8, to: 12 },
    ],
    audio: {
      narration: { enabled: true, engine: "kitten2", voice: "Bruno" },
      music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
      ambient: [{ tag: "countryside_wind", from: 0, to: 14, vol: 0.38, fadeIn: 1, fadeOut: 2.5 }],
    },
    events: [
      { t: 0.1, name: "hook", targets: [], sfx: [{ tag: "whoosh_dissolve" }] },
      { t: 9.5, name: "peak", targets: [], sfx: [{ tag: "bell" }] },
    ],
    settings: { format: "9:16", quality: "final" },
  } as unknown as ShotSpec;
}

/** `--demo interior`: the volcano premise, staged as one enclosed chamber. */
export function interiorDemo(): ShotSpec {
  return {
    ...base,
    id: "demo-interior",
    title: "What happens inside a volcano?",
    animation: { stage: "interior", why: "the story is what the inside of the mountain is doing" },
    hook: { text: "What happens inside a volcano?", keywordHighlight: [], t: 0, duration: 2.5 },
    captions: [
      { text: "Below the surface, rock turns to liquid.", from: 0.5, to: 4.8, keyword: ["liquid"] },
      { text: "The chamber breathes in heat.", from: 5.0, to: 9.2, keyword: ["heat"] },
      { text: "One crack is all it takes.", from: 9.4, to: 13.6 },
    ],
    scenes: [
      { scene: "mouth", kit: "countryside", from: 0, to: 4 },
      { scene: "chamber", kit: "countryside", from: 4, to: 8 },
      { scene: "crack", kit: "countryside", from: 8, to: 12 },
    ],
    audio: {
      narration: { enabled: true, engine: "kitten2", voice: "Bruno" },
      music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
      ambient: [{ tag: "engine_hum", from: 0, to: 14, vol: 0.35, fadeIn: 1, fadeOut: 2.5 }],
    },
    events: [
      { t: 0.1, name: "hook", targets: [], sfx: [{ tag: "whoosh_dissolve" }] },
      { t: 9.5, name: "crack", targets: [], sfx: [{ tag: "rumble_deep" }] },
    ],
    settings: { format: "9:16", quality: "final" },
  } as unknown as ShotSpec;
}

/** `--demo multistage`: the same story, two environments, one hard cut. */
export function multistageDemo(): ShotSpec {
  return {
    ...base,
    id: "demo-multistage",
    title: "The day the city woke up",
    animation: {
      stage: "sky",
      why: "a day that ends over a city: the sky first, then the skyline",
      stages: [
        { stage: "sky", from: 0, to: 6 },
        { stage: "city", from: 6, to: 12 },
      ],
    },
    hook: { text: "The day the city woke up", keywordHighlight: [], t: 0, duration: 2.5 },
    captions: [
      { text: "The day begins with a held sun.", from: 0.5, to: 4.8, keyword: ["held"] },
      { text: "Then the skyline takes over.", from: 5.0, to: 9.2, keyword: ["skyline"] },
      { text: "The city was awake all along.", from: 9.4, to: 13.6 },
    ],
    scenes: [
      { scene: "day", kit: "countryside", from: 0, to: 6 },
      { scene: "night", kit: "countryside", from: 6, to: 12 },
    ],
    audio: {
      narration: { enabled: true, engine: "kitten2", voice: "Bruno" },
      music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
      ambient: [{ tag: "engine_hum", from: 0, to: 14, vol: 0.35, fadeIn: 1, fadeOut: 2.5 }],
    },
    events: [
      { t: 0.1, name: "hook", targets: [], sfx: [{ tag: "whoosh_dissolve" }] },
      { t: 7, name: "cut", targets: [], sfx: [{ tag: "whoosh_dissolve" }] },
    ],
    settings: { format: "9:16", quality: "final" },
  } as unknown as ShotSpec;
}

/** `--demo space`: the Moon story, staged as one orbital view. */
export function spaceDemo(): ShotSpec {
  return {
    ...base,
    id: "demo-space",
    title: "What if the Moon disappeared?",
    animation: { stage: "space", why: "the story is a planet and its moon seen from orbit" },
    hook: { text: "What if the Moon disappeared?", keywordHighlight: [], t: 0, duration: 2.5 },
    captions: [
      { text: "The Moon is drifting away.", from: 0.5, to: 4.8, keyword: ["drifting"] },
      { text: "It was never ours to keep.", from: 5.0, to: 9.2, keyword: ["never"] },
      { text: "One night, the sky goes quiet.", from: 9.4, to: 13.6, keyword: ["quiet"] },
    ],
    scenes: [
      { scene: "orbit", kit: "countryside", from: 0, to: 4 },
      { scene: "drift", kit: "countryside", from: 4, to: 8 },
      { scene: "quiet", kit: "countryside", from: 8, to: 12 },
    ],
    audio: {
      narration: { enabled: true, engine: "kitten2", voice: "Bruno" },
      music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
      ambient: [{ tag: "space_cosmic_wind", from: 0, to: 14, vol: 0.35, fadeIn: 1, fadeOut: 2.5 }],
    },
    events: [
      { t: 0.1, name: "hook", targets: [], sfx: [{ tag: "whoosh_dissolve" }] },
      { t: 9.5, name: "quiet", targets: [], sfx: [{ tag: "rumble_deep" }] },
    ],
    settings: { format: "9:16", quality: "final" },
  } as unknown as ShotSpec;
}

/** `--demo city`: a skyline that stays awake after dark. */
export function cityDemo(): ShotSpec {
  return {
    ...base,
    id: "demo-city",
    title: "A city that never sleeps",
    animation: { stage: "city", why: "the story is a city alive at night" },
    hook: { text: "A city that never sleeps.", keywordHighlight: [], t: 0, duration: 2.5 },
    captions: [
      { text: "The city never really sleeps.", from: 0.5, to: 4.8, keyword: ["sleeps"] },
      { text: "Windows stay lit all night.", from: 5.0, to: 9.2, keyword: ["lit"] },
      { text: "Somewhere, a street never empties.", from: 9.4, to: 13.6 },
    ],
    scenes: [
      { scene: "skyline", kit: "countryside", from: 0, to: 4 },
      { scene: "windows", kit: "countryside", from: 4, to: 8 },
      { scene: "traffic", kit: "countryside", from: 8, to: 12 },
    ],
    audio: {
      narration: { enabled: true, engine: "kitten2", voice: "Bruno" },
      music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
      ambient: [{ tag: "wind_city", from: 0, to: 14, vol: 0.32, fadeIn: 1, fadeOut: 2.5 }],
    },
    events: [
      { t: 0.1, name: "hook", targets: [], sfx: [{ tag: "whoosh_dissolve" }] },
      { t: 9.5, name: "traffic", targets: [], sfx: [{ tag: "city_horn" }] },
    ],
    settings: { format: "9:16", quality: "final" },
  } as unknown as ShotSpec;
}

const DEPTH_BLOCK: DepthBlock = {
  kind: "depth",
  title: "How deep is the ocean?",
  unit: "m",
  source: "NOAA · Guinness World Records · PADI",
  items: [
    { label: "Recreational dive limit", value: 40, art: "diver", note: "PADI open-water limit" },
    { label: "Deepest scuba dive", value: 332, art: "diver", note: "Ahmed Gabr, 2014" },
    // Per-stop composition (Phase C1): the tower reads as 828 m tall on the
    // right, Everest as 8 849 m on the left, both allowed past the frame's
    // fitted height. Values and notes are unchanged; only the framing moves.
    { label: "Burj Khalifa", value: 828, art: "tower", note: "The tallest building, end to end", pose: { side: "right", scale: 1.35, overflow: true } },
    { label: "Titanic wreck", value: 3800, art: "ship", note: "North Atlantic, 3 800 m down" },
    { label: "Mount Everest", value: 8849, art: "mountain", note: "The summit, from the sea floor", pose: { side: "left", scale: 1.25, overflow: true } },
    { label: "Challenger Deep", value: 10935, art: "trench", note: "The deepest point on Earth" },
  ],
};

/** The words for each stop, in the stops' own (ascending) order. */
const LINES = [
  "A diver can reach 40 metres.",
  "The deepest dive ever: 332 m.",
  "That is one Burj Khalifa, head down.",
  "The Titanic rests at 3,800 m.",
  "Everest would still have 2 km to go.",
  "Challenger Deep: 10,935 m.",
];
const KEYWORDS = [["40"], ["332"], ["Burj"], ["3,800"], ["2 km"], ["10,935"]];

/** Seconds of film: 28 s of story plus the schema's 2 s tail. */
const DURATION = 30;

export function depthDemo(): ShotSpec {
  const plan = depthPlan(DEPTH_BLOCK, DURATION);
  return {
    ...base,
    id: "demo-depth",
    title: "How deep is the ocean?",
    animation: { stage: "depth", why: "one descending scale, told by the data block" },
    hook: { text: "How deep does it go?", keywordHighlight: [], t: 0, duration: 2.5 },
    data: DEPTH_BLOCK,
    scenes: [{ scene: "deep", kit: "ocean", from: 0, to: 28 }],
    // The demo carries real audio through the shared resolver: an ambient
    // score, the surface heard from below for the first seconds, and a low
    // abyssal tone once the light is gone. A keyless run is not silent.
    audio: {
      music: [{ mood: "ambient", from: 0, to: null, loop: true, fadeIn: 1.5, fadeOut: 2 }],
      ambient: [
        { tag: "ocean_waves", from: 0, to: 4.5, vol: 0.5, fadeOut: 2.5 },
        { tag: "rumble_deep", from: 3, to: 28, vol: 0.4, fadeIn: 3, fadeOut: 2.5 },
      ],
    },
    captions: [
      { text: "The ocean is deeper than it looks.", from: 0.4, to: plan.hookEnd - 0.4 },
      ...plan.stops.map((stop, i) => ({
        text: LINES[i],
        from: stop.from + 0.25,
        to: stop.to - 0.2,
        keyword: KEYWORDS[i],
      })),
      { text: "On average, the ocean is 3.7 km deep.", from: plan.closeAt + 0.7, to: DURATION - 0.4, keyword: ["3.7"] },
    ],
    settings: { format: "9:16", quality: "final" },
  } as unknown as ShotSpec;
}

/** `--demo` / `--demo depth|sky|landscape`: the argument is the kind, not a flag value. */
export function demoFromArgs(argv: string[]): ShotSpec {
  const i = argv.indexOf("--demo");
  const kind = i >= 0 ? argv[i + 1] : undefined;
  if (kind === "depth") return depthDemo();
  if (kind === "sky") return skyDemo();
  if (kind === "landscape") return landscapeDemo();
  if (kind === "interior") return interiorDemo();
  if (kind === "space") return spaceDemo();
  if (kind === "city") return cityDemo();
  if (kind === "multistage") return multistageDemo();
  return seaDemo();
}

/**
 * The moments worth looking at for each demo, so the gates do not have to
 * hard-code stage-specific times. Depth: one still per stop, mid-hold. Sky:
 * early, middle and late in the endless day. Landscape: the wide pass, the
 * push, and the peak.
 */
export function stillTimesForArgs(argv: string[]): string {
  const i = argv.indexOf("--demo");
  const kind = i >= 0 ? argv[i + 1] : undefined;
  if (kind === "depth") return "6.5,10.5,14.5,18.6,22.6,26.6";
  if (kind === "sky") return "1.2,6.5,12.5";
  if (kind === "landscape") return "1.2,6.5,12.5";
  if (kind === "interior") return "1.2,6.5,12.5";
  if (kind === "space") return "1.2,6.5,12.5";
  if (kind === "city") return "1.2,6.5,12.5";
  if (kind === "multistage") return "1.2,5.8,8.5";
  return "1.2,4.2,7.6";
}
