import { test } from "node:test";
import assert from "node:assert/strict";
import { DataItemSchema } from "../../generator/spec.schema";
import { applyPose, POSE_LEFT_X, POSE_RIGHT_X } from "./depth-plan";
import { stillMethodProblem, stillTimeFor } from "../still-preview";
import type { ShotSpec } from "../../generator/spec.schema";

/**
 * Phase C1: per-stop composition is a pure layout transform. These tests pin
 * the promise that an item without a pose draws exactly where it did before,
 * so the six already-approved demo stops cannot drift.
 */

const frame = { x: 0.35, y: -12.5, scale: 0.7 };

test("no pose places the object exactly where the stage always did", () => {
  assert.deepEqual(applyPose(frame), { ...frame, overflow: false });
  assert.deepEqual(applyPose(frame, {}), { ...frame, overflow: false });
});

test("left and right move x to that third; y never moves", () => {
  const left = applyPose(frame, { side: "left" });
  const right = applyPose(frame, { side: "right" });
  assert.equal(left.x, POSE_LEFT_X);
  assert.equal(right.x, POSE_RIGHT_X);
  assert.equal(left.y, frame.y);
  assert.equal(right.y, frame.y);
  // centre keeps the stage's own x (the old alternating left/right placement)
  assert.equal(applyPose(frame, { side: "centre" }).x, frame.x);
});

test("scale multiplies the layout scale, clamped to 0.5-2", () => {
  assert.equal(applyPose(frame, { scale: 1.5, overflow: true }).scale, frame.scale * 1.5);
  assert.equal(applyPose(frame, { scale: 5, overflow: true }).scale, frame.scale * 2);
  assert.equal(applyPose(frame, { scale: 0.01, overflow: true }).scale, frame.scale * 0.5);
});

test("without overflow the fitted scale is a ceiling; with it the plate may grow", () => {
  const wanted = frame.scale * 1.35;
  const fitted = applyPose(frame, { scale: 1.35 });
  const overflow = applyPose(frame, { scale: 1.35, overflow: true });
  assert.equal(fitted.scale, frame.scale);
  assert.equal(fitted.overflow, false);
  assert.equal(overflow.scale, wanted);
  assert.equal(overflow.overflow, true);
  // A smaller pose still fits, so overflow changes nothing but the flag.
  assert.equal(applyPose(frame, { scale: 0.8 }).scale, frame.scale * 0.8);
});

test("the pose schema accepts the editor's values and refuses a bad side or size", () => {
  const item = { label: "Burj Khalifa", value: 828, pose: { side: "right", scale: 1.35, overflow: true } };
  assert.doesNotThrow(() => DataItemSchema.parse(item));
  assert.equal(DataItemSchema.parse({ label: "x", value: 1 }).pose, undefined);
  for (const side of ["middle", "RIGHT", "leftish"]) {
    assert.equal(DataItemSchema.safeParse({ label: "x", value: 1, pose: { side } }).success, false, side);
  }
  for (const scale of [0.49, 0, -1, 2.01]) {
    assert.equal(DataItemSchema.safeParse({ label: "x", value: 1, pose: { scale } }).success, false, String(scale));
  }
});

const depthSpec = {
  id: "demo",
  fps: 30,
  width: 1080,
  height: 1920,
  title: "How deep is the ocean?",
  scenes: [{ scene: "deep", kit: "ocean", from: 0, to: 28 }],
  data: {
    kind: "depth",
    unit: "m",
    source: "NOAA",
    items: [
      { label: "Dive limit", value: 40, art: "diver" },
      { label: "Burj Khalifa", value: 828, art: "tower" },
      { label: "Trench", value: 10935, art: "trench" },
    ],
  },
  settings: { format: "9:16", method: "animation" },
} as unknown as ShotSpec;

test("a stop previews the middle of its hold, named for the panel", () => {
  const got = stillTimeFor(depthSpec, 1);
  assert.ok(!("error" in got));
  assert.ok(got.at > 0 && got.at < 30);
  assert.match(got.note, /Burj Khalifa/);
  assert.match(got.note, /mid-hold/);
});

test("a still time is refused for a stop that is not there, or a non-animation method", () => {
  assert.ok("error" in stillTimeFor(depthSpec, 9));
  assert.match(stillMethodProblem(depthSpec) ?? "", /^$/);
  const factory = { ...depthSpec, settings: { format: "9:16" } } as ShotSpec;
  assert.match(stillMethodProblem(factory) ?? "", /only renders animation/);
});
