/**
 * src/methods/cinematic/scene/deep-shots.test.ts — the deep shot list covers
 * [0, duration] without gaps, mirrors the animation film's stop seconds, and
 * keeps every focus inside the safe box.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { deepBlock, deepShotList, deepCues } from "./deep-shots";
import { coversDuration, type CinematicBlock } from "../spec";

const ITEMS = [
  { label: "Recreational dive limit", value: 40 },
  { label: "Deepest scuba dive", value: 332 },
  { label: "Burj Khalifa", value: 828 },
  { label: "Titanic wreck", value: 3800 },
  { label: "Mount Everest", value: 8849 },
  { label: "Challenger Deep", value: 10935 },
];

test("deepShotList covers 0..duration without gaps", () => {
  for (const duration of [6, 12, 30, 60]) {
    const shots = deepShotList(ITEMS, duration);
    const block = { kind: "cinematic", scene: "deep", shots, duration } as CinematicBlock;
    assert.ok(coversDuration(block, duration), `covers ${duration}s`);
    assert.equal(shots[0].from, 0);
    assert.equal(shots[shots.length - 1].to, duration);
  }
});

test("deepShotList stops match depthPlan seconds at 30 s", () => {
  const shots = deepShotList(ITEMS, 30);
  const stops = shots.filter((s) => s.name.startsWith("stop-"));
  assert.equal(stops.length, 6);
  // hook is 3 s, close is 3 s, per-stop = (27-3)/6 = 4 s
  assert.equal(stops[0].from, 3);
  assert.equal(stops[0].to, 7);
  assert.equal(stops[1].from, 7);
  assert.equal(stops[5].from, 23);
  assert.equal(stops[5].to, 27);
  const surface = shots.find((s) => s.name === "surface");
  assert.ok(surface);
  assert.equal(surface.from, 0);
  assert.equal(surface.to, 3);
  const column = shots.find((s) => s.name === "column");
  assert.ok(column);
  assert.equal(column.from, 27);
  assert.equal(column.to, 30);
});

test("every focus is inside the safe box", () => {
  const shots = deepShotList(ITEMS, 30);
  for (const s of shots) {
    assert.ok(s.focus.x >= 660 && s.focus.x <= 1260, `${s.name} focus.x ${s.focus.x}`);
    assert.ok(s.focus.y >= 120 && s.focus.y <= 960, `${s.name} focus.y ${s.focus.y}`);
  }
});

test("deepBlock validates and matches duration", () => {
  const block = deepBlock(ITEMS, 30);
  assert.equal(block.scene, "deep");
  assert.equal(block.duration, 30);
  assert.ok(coversDuration(block, 30));
});

test("deepCues places stop cues inside their shots", () => {
  const cues = deepCues(ITEMS, 30);
  assert.equal(cues.splash, 0.1);
  assert.equal(cues.stop.length, 6);
  assert.ok(cues.stop[0] > 3 && cues.stop[0] < 7);
  assert.ok(cues.resolve > 27 && cues.resolve < 30);
});
