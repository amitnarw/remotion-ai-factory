import { test } from "node:test";
import assert from "node:assert/strict";
import { barsPlan, barGrowth, isClose, type BarsBlock } from "./bars-plan";

const BLOCK: BarsBlock = {
  kind: "bars",
  title: "How deep is the ocean?",
  unit: "m",
  items: [
    { label: "Dive limit", value: 40 },
    { label: "Scuba record", value: 332 },
    { label: "Burj Khalifa", value: 828 },
    { label: "Titanic", value: 3800 },
    { label: "Everest", value: 8849 },
    { label: "Challenger Deep", value: 10935 },
  ],
};

test("barsPlan keeps the spec's order and scales every height from the max", () => {
  const p = barsPlan(BLOCK, 30);
  assert.deepEqual(p.stops.map((s) => s.item.value), [40, 332, 828, 3800, 8849, 10935]);
  assert.equal(p.stops[0]!.height, 40 / 10935);
  assert.equal(p.stops[5]!.height, 1);
});

test("barsPlan keeps a bar film in any order (no descending rule)", () => {
  const reversed = { ...BLOCK, items: [...BLOCK.items].reverse() };
  const p = barsPlan(reversed, 30);
  assert.deepEqual(p.stops.map((s) => s.item.value), [10935, 8849, 3800, 828, 332, 40]);
});

test("each bar grows from 0 to 1 by its own cue and never overshoots", () => {
  const stop = barsPlan(BLOCK, 30).stops[2]!;
  assert.equal(barGrowth(stop.from - 0.1, stop), 0);
  assert.equal(barGrowth(stop.from, stop), 0);
  assert.ok(barGrowth((stop.from + stop.at) / 2, stop) > 0 && barGrowth((stop.from + stop.at) / 2, stop) < 1);
  assert.equal(barGrowth(stop.at, stop), 1);
  assert.equal(barGrowth(stop.to + 5, stop), 1);
});

test("display strings are the cited numbers with thousands separators", () => {
  const p = barsPlan(BLOCK, 30);
  assert.equal(p.stops[5]!.display, "10,935 m");
  assert.equal(p.stops[0]!.display, "40 m");
});

test("stops are contiguous and the close lands after them", () => {
  const p = barsPlan(BLOCK, 30);
  assert.equal(p.stops[0]!.from, p.hookEnd);
  for (let i = 1; i < p.stops.length; i++) {
    assert.ok(Math.abs(p.stops[i]!.from - p.stops[i - 1]!.to) < 1e-9);
  }
  assert.ok(Math.abs(p.stops[p.stops.length - 1]!.to - p.closeAt) < 1e-9);
  assert.equal(isClose(p.hookEnd, p), false);
  assert.equal(isClose(p.closeAt + 0.1, p), true);
});
