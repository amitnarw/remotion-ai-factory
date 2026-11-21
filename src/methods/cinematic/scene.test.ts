import { test } from "node:test";
import assert from "node:assert/strict";
import { cinematicDataFor } from "./data";
import { cinematicDemoSpec, DEMO_SECONDS } from "./demo";
import { SAFE_BOX } from "./frame";
import { coastBlock, coastCues, coastShotList } from "./scene/coast-shots";
import { CinematicBlockSchema, cinematicShotAt, coversDuration } from "./spec";

for (const duration of [3, 6, 12, 30, 60]) {
  test(`coast shots fill ${duration}s with no gaps or overlaps`, () => {
    const block = coastBlock(duration);
    assert.deepEqual(
      block.shots.map((s) => s.name),
      ["hillside-wide", "the-post", "into-the-sky"],
    );
    assert.equal(block.shots[0].from, 0);
    assert.equal(block.shots[block.shots.length - 1].to, duration);
    assert.equal(coversDuration(block, duration, 1e-3), true);
    for (let i = 1; i < block.shots.length; i++) {
      assert.ok(block.shots[i].from >= block.shots[i - 1].to - 1e-9);
      assert.equal(block.shots[i].transition, "dissolve");
    }
  });
}

test("every focus is inside the vertical-safe box", () => {
  for (const duration of [3, 12, 60]) {
    for (const s of coastShotList(duration)) {
      assert.ok(s.focus.x >= SAFE_BOX.x0 && s.focus.x <= SAFE_BOX.x1, `${s.name} x ${s.focus.x}`);
      assert.ok(s.focus.y >= SAFE_BOX.y0 && s.focus.y <= SAFE_BOX.y1, `${s.name} y ${s.focus.y}`);
    }
  }
});

test("the cue window for the gust lies inside the middle shot", () => {
  for (const duration of [3, 12, 30]) {
    const [a, b] = coastShotList(duration);
    const cues = coastCues(duration);
    for (const name of ["gust", "rock", "lift", "gone"]) {
      assert.ok(cues[name] > a.from && cues[name] < b.to, `${name} at ${cues[name]}s in [${a.from}, ${b.to}]`);
    }
    assert.ok(cues["first-breeze"] >= 0 && cues["first-breeze"] < a.to);
    assert.ok(cues["sky-tumble"] > b.from);
  }
});

test("the block parses and shot lookup is clamped at the end", () => {
  const block = CinematicBlockSchema.parse(coastBlock(6));
  assert.equal(cinematicShotAt(block, 0).name, "hillside-wide");
  assert.equal(cinematicShotAt(block, 2.9).name, "the-post");
  assert.equal(cinematicShotAt(block, 99).name, "into-the-sky");
});

test("a block with a hole fails coverage; an overlap fails validation", () => {
  const block = coastBlock(12);
  const gap = { ...block, shots: block.shots.map((s, i) => (i === 1 ? { ...s, from: s.from + 0.5 } : s)) };
  // A partial block may describe a section, so the schema allows a hole; a
  // whole film must still prove it covers the duration.
  assert.equal(CinematicBlockSchema.safeParse(gap).success, true);
  assert.equal(coversDuration(gap, 12), false);
  const overlap = { ...block, shots: block.shots.map((s, i) => (i === 2 ? { ...s, from: s.from - 1 } : s)) };
  assert.equal(CinematicBlockSchema.safeParse(overlap).success, false);
});

test("a focus outside the art space is rejected", () => {
  const block = coastBlock(6);
  const bad = { ...block, shots: block.shots.map((s) => ({ ...s, focus: { x: 2200, y: 500 } })) };
  assert.equal(CinematicBlockSchema.safeParse(bad).success, false);
});

test("cinematicDataFor derives size, frames and duration from the spec", () => {
  const spec = cinematicDemoSpec({ width: 1080, height: 1920, fps: 30 });
  const data = cinematicDataFor(spec);
  assert.equal(data.width, 1080);
  assert.equal(data.height, 1920);
  assert.equal(data.fps, 30);
  assert.equal(data.duration, DEMO_SECONDS);
  assert.equal(data.frames, DEMO_SECONDS * 30);
  assert.equal(data.block.shots.length, 3);
  assert.equal(data.frame.vw, 607.5);
  assert.equal(data.frame.x0, 656.25);
  assert.equal(coversDuration(data.block, data.duration, 1e-3), true);
});
