import { test } from "node:test";
import assert from "node:assert/strict";
import {
  segmentPlan,
  segmentHash,
  segmentId,
} from "./segments";
import type { SceneData } from "./renderer";
import type { DepthBlock } from "./depth-plan";

// Note: maxStylesFor is in router.ts, not segments.ts. This test file
// tests segmentPlan and segmentHash only.

function makeSceneData(overrides: {
  duration?: number;
  fps?: number;
  width?: number;
  height?: number;
  captions?: Array<{ text: string; from: number; to: number; style?: string }>;
}): SceneData {
  return {
    title: "Test",
    fps: overrides.fps ?? 30,
    duration: overrides.duration ?? 30,
    width: overrides.width ?? 1080,
    height: overrides.height ?? 1920,
    recipe: "depth",
    captions: overrides.captions ?? [],
    captionLook: { font: "serif", size: 32, weight: 400, color: "#fff", position: 67, offsetPct: 0 },
    captionsEnabled: true,
  } as unknown as SceneData;
}

function makeDepthBlock(): DepthBlock {
  return {
    kind: "depth",
    items: [
      { label: "Recreational dive limit", value: 40, unit: "m", note: "PADI", art: "diver" },
      { label: "Burj Khalifa", value: 828, unit: "m", note: "Tallest building", art: "tower" },
      { label: "Mount Everest", value: 8849, unit: "m", note: "Summit", art: "mountain" },
    ],
  };
}

test("segmentPlan splits a depth film into stop-aligned segments", () => {
  const spec = makeSceneData({ duration: 30 });
  const block = makeDepthBlock();
  const { segments, duration } = segmentPlan(spec, block);
  assert.equal(duration, 30);
  assert.ok(segments.length >= 3, `expected at least 3 segments, got ${segments.length}`);
  // Segments should cover the full duration with no gaps.
  let covered = 0;
  for (const s of segments) {
    covered += s.to - s.from;
  }
  assert.equal(covered, 30);
});

test("segmentPlan first segment starts at 0", () => {
  const spec = makeSceneData({ duration: 30 });
  const block = makeDepthBlock();
  const { segments } = segmentPlan(spec, block);
  assert.equal(segments[0].from, 0);
});

test("segmentHash is deterministic", () => {
  const spec = makeSceneData({ duration: 30 });
  const block = makeDepthBlock();
  const h1 = segmentHash(spec, block, 0, 0, 5);
  const h2 = segmentHash(spec, block, 0, 0, 5);
  assert.equal(h1, h2);
  assert.equal(h1.length, 16);
});

test("segmentHash changes when pose changes", () => {
  const spec = makeSceneData({ duration: 30 });
  const block = makeDepthBlock();
  const h1 = segmentHash(spec, block, 1, 5, 10); // Burj Khalifa stop
  const blockWithPose: DepthBlock = {
    ...block,
    items: block.items.map((item) =>
      item.label === "Burj Khalifa" ? { ...item, pose: { side: "right", scale: 1.35, overflow: true } } : item,
    ),
  };
  const h2 = segmentHash(spec, blockWithPose, 1, 5, 10);
  assert.notEqual(h1, h2, "pose change should change the segment hash");
});

test("segmentHash changes when timing changes", () => {
  const spec = makeSceneData({ duration: 30 });
  const block = makeDepthBlock();
  const h1 = segmentHash(spec, block, 0, 0, 5);
  const h2 = segmentHash(spec, block, 0, 0, 6); // different end time
  assert.notEqual(h1, h2, "timing change should change the segment hash");
});

test("segmentHash includes captions in the window", () => {
  const spec = makeSceneData({
    duration: 30,
    captions: [{ text: "Hello world", from: 2, to: 4, style: "bold" }],
  });
  const block = makeDepthBlock();
  const h1 = segmentHash(spec, block, 0, 0, 5);
  const specNoCaption = makeSceneData({ duration: 30 });
  const h2 = segmentHash(specNoCaption, block, 0, 0, 5);
  assert.notEqual(h1, h2, "caption change should change the segment hash");
});

test("segmentHash does not include captions outside the window", () => {
  const spec = makeSceneData({
    duration: 30,
    captions: [{ text: "Far away", from: 20, to: 22, style: "bold" }],
  });
  const block = makeDepthBlock();
  const h1 = segmentHash(spec, block, 0, 0, 5);
  const specNoCaption = makeSceneData({ duration: 30 });
  const h2 = segmentHash(specNoCaption, block, 0, 0, 5);
  assert.equal(h1, h2, "caption outside window should not change segment hash");
});

test("editing one stop's pose changes exactly that stop's hash", () => {
  const spec = makeSceneData({ duration: 30 });
  const block = makeDepthBlock();
  const { segments } = segmentPlan(spec, block);
  const edited: DepthBlock = {
    ...block,
    items: block.items.map((item) =>
      item.label === "Burj Khalifa" ? { ...item, pose: { side: "left", scale: 1.0 } } : item,
    ),
  };
  const changed = segments
    .map((s, i) =>
      segmentHash(spec, block, s.stopIndex, s.from, s.to) ===
      segmentHash(spec, edited, s.stopIndex, s.from, s.to)
        ? -1
        : i,
    )
    .filter((i) => i >= 0);
  assert.deepEqual(changed, [1], "only the edited stop's segment should miss the cache");
});

test("segment ids are stable and zero-padded", () => {
  assert.equal(segmentId(0), "seg-00");
  assert.equal(segmentId(7), "seg-07");
  assert.equal(segmentId(12), "seg-12");
});
