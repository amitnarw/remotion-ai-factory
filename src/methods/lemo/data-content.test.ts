import { test } from "node:test";
import assert from "node:assert/strict";
import { dataContentFor, formatDatum, sourceOf } from "./data-content";
import { routeBeats } from "./router";
import type { ShotSpec } from "../../generator/spec.schema";

const BLOCK = {
  kind: "depth",
  title: "How deep is the ocean?",
  unit: "m",
  source: "NOAA · Guinness World Records · PADI",
  items: [
    { label: "Recreational dive limit", value: 40 },
    { label: "Deepest scuba dive", value: 332 },
    { label: "Burj Khalifa", value: 828 },
    { label: "Titanic wreck", value: 3800 },
    { label: "Mount Everest", value: 8849 },
    { label: "Challenger Deep", value: 10935 },
  ],
} as unknown as ShotSpec["data"];

function specWith(block = BLOCK): ShotSpec {
  return {
    id: "data-spine-test",
    title: "How deep is the ocean?",
    fps: 30,
    width: 1080,
    height: 1920,
    data: block,
    settings: { format: "9:16", method: "lemo", quality: "final" },
    story: { characters: [], beats: [] },
    scenes: [],
  } as unknown as ShotSpec;
}

test("chart points carry exactly the spec's values, in order", () => {
  const c = dataContentFor("chart", BLOCK) as {
    points: Array<{ value: number; label: string }>;
  };
  assert.deepEqual(
    c.points.map((p) => p.value),
    [40, 332, 828, 3800, 8849, 10935],
  );
  // The label prints the cited number too, so the on-screen figure is the
  // spec's value, not an invented one.
  assert.match(c.points[5]!.label, /10,935 m/);
  assert.match(c.points[5]!.label, /Challenger Deep/);
});

test("bars data keeps the spec's order (no depth sorting)", () => {
  const block = BLOCK!;
  const bars = { ...block, kind: "bars", items: [...block.items].reverse() } as unknown as ShotSpec["data"];
  const c = dataContentFor("chart", bars) as { type: string; points: Array<{ value: number }> };
  assert.equal(c.type, "bar");
  assert.deepEqual(
    c.points.map((p) => p.value),
    [10935, 8849, 3800, 828, 332, 40],
  );
});

test("diagram nodes carry the cited numbers, edges follow them", () => {
  const c = dataContentFor("diagram", BLOCK) as {
    nodes: Array<{ id: string; label: string }>;
    edges: Array<{ from: string; to: string }>;
  };
  assert.equal(c.nodes.length, 6);
  assert.equal(c.edges.length, 5);
  assert.match(c.nodes[0]!.label, /40 m/);
  assert.match(c.nodes[3]!.label, /3,800 m/);
});

test("document panels carry the number and the spec's note", () => {
  const c = dataContentFor("document", BLOCK) as {
    items: Array<{ title: string; body: string }>;
  };
  assert.equal(c.items.length, 4); // renderer supports up to four panels
  assert.equal(c.items[0]!.title, "Recreational dive limit");
  assert.match(c.items[0]!.body, /40 m/);
});

test("non-data mediums return null so the router keeps their demo content", () => {
  for (const medium of ["type-only", "film-stock", "painting", "sketch", "print", "3d-object", "light-abstract"]) {
    assert.equal(dataContentFor(medium, BLOCK), null, medium);
  }
  assert.equal(dataContentFor("chart", undefined), null);
});

test("formatDatum and sourceOf use only spec data", () => {
  const block = BLOCK!;
  assert.equal(formatDatum(block.items[5]!, "m"), "10,935 m");
  assert.equal(sourceOf(BLOCK), "NOAA · Guinness World Records · PADI");
  assert.equal(sourceOf(undefined), undefined);
});

test("routeBeats: a chart beat in a data film never shows the old demo numbers", () => {
  const spec = {
    ...specWith(),
    story: {
      characters: [],
      beats: [{ id: "c1", from: 0, to: 6, say: "a number", see: "a chart" }],
    },
    settings: { format: "9:16", method: "lemo", quality: "final", lemoStyleMode: "forced", lemoStyle: "dataviz" },
  } as unknown as ShotSpec;
  const plan = routeBeats(spec);
  assert.equal(plan.segments.length, 1);
  const content = plan.segments[0]!.content as { points: Array<{ value: number }> };
  const values = content.points.map((p) => p.value);
  assert.deepEqual(values, [40, 332, 828, 3800, 8849, 10935]);
  // The old demo series (10, 18, 14, 26, 32) must be gone.
  assert.ok(!values.includes(10) && !values.includes(32), "hardcoded demo series leaked into a data film");
});
