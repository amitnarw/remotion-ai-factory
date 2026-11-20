/**
 * src/methods/cinematic/demo.ts — the keyless demo spec for method D's gates.
 *
 * It is a normal ShotSpec, so the same data path runs in the product and in
 * the CLIs: videoFrames(spec) gives the duration, spec.width/height give the
 * shape, and the method fills that duration with scene/coast-shots.ts.
 *
 * `story` is present (empty) only so videoSeconds() ends at the scene's own
 * last second instead of adding the schema's 2 s tail; the demo is exactly
 * DEMO_SECONDS long.
 */
import type { ShotSpec } from "../../generator/spec.schema";

export const DEMO_SECONDS = 12;

export interface DemoOverrides {
  width?: number;
  height?: number;
  fps?: number;
  seconds?: number;
}

export function cinematicDemoSpec(o: DemoOverrides = {}): ShotSpec {
  const seconds = o.seconds ?? DEMO_SECONDS;
  const spec: ShotSpec = {
    id: "cinematic-demo",
    title: "The Straw Hat",
    fps: o.fps ?? 30,
    width: o.width ?? 1080,
    height: o.height ?? 1920,
    palette: "pastelDay",
    settings: { format: "9:16", method: "cinematic", quality: "final" },
    story: { characters: [], beats: [] },
    hook: { text: "The wind takes what it wants.", keywordHighlight: [], t: 0, duration: 2.5 },
    events: [],
    captions: [],
    scenes: [{ scene: "coast", kit: "ocean", from: 0, to: seconds }],
  } as unknown as ShotSpec;
  return spec;
}
