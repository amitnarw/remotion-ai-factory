import { test } from "node:test";
import assert from "node:assert/strict";
import { barsBlock, barsShotList, barsCues, barsCover } from "./bars-shots";

const ITEMS = [
  { label: "Dive limit", value: 40 },
  { label: "Scuba record", value: 332 },
  { label: "Challenger Deep", value: 10935 },
];

test("bars shots keep the spec order and carry each number in motif", () => {
  const shots = barsShotList(ITEMS, 20);
  assert.equal(shots[0]!.name, "surface");
  assert.deepEqual(
    shots.filter((s) => s.name.startsWith("bar-")).map((s) => s.motif),
    ["bar:40", "bar:332", "bar:10935"],
  );
  assert.equal(shots[shots.length - 1]!.name, "column");
});

test("bar shots are contiguous and inside the vertical-safe box", () => {
  const shots = barsShotList(ITEMS, 20);
  assert.equal(shots[0]!.from, 0);
  assert.equal(shots[shots.length - 1]!.to, 20);
  for (let i = 1; i < shots.length; i++) {
    assert.ok(Math.abs(shots[i]!.from - shots[i - 1]!.to) < 1e-6);
  }
  for (const s of shots) {
    assert.ok(s.focus.x >= 660 && s.focus.x <= 1260, `${s.name} focus.x outside safe box`);
    assert.ok(s.focus.y >= 120 && s.focus.y <= 960, `${s.name} focus.y outside safe box`);
  }
});

test("cues carry the cited values with their labels", () => {
  assert.deepEqual(barsCues(ITEMS), [
    { name: "bar-1", value: 40, label: "Dive limit" },
    { name: "bar-2", value: 332, label: "Scuba record" },
    { name: "bar-3", value: 10935, label: "Challenger Deep" },
  ]);
});

test("barsBlock validates and covers the film", () => {
  const block = barsBlock(ITEMS, 20, "How deep?");
  assert.equal(block.scene, "bars");
  assert.equal(block.title, "How deep?");
  assert.equal(barsCover(block, 20), true);
  assert.equal(barsCover(block, 21), false);
});

test("a bars film keeps any order: no depth descent rule", () => {
  const reversed = [...ITEMS].reverse();
  const shots = barsShotList(reversed, 20);
  assert.deepEqual(
    shots.filter((s) => s.name.startsWith("bar-")).map((s) => s.motif),
    ["bar:10935", "bar:332", "bar:40"],
  );
});
