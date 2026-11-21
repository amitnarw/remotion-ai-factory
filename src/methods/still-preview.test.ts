/**
 * src/methods/still-preview.test.ts — the one seam allowed to know both
 * previewable methods. It must accept B and D, reject the rest readably, and
 * route each method to its own preview rule.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ShotSpec } from "../generator/spec.schema";
import { cinematicDemoSpec } from "./cinematic/demo";
import { stillMethodProblem, stillTimeFor } from "./still-preview";

function depthSpec(method: "animation" | "cinematic"): ShotSpec {
  return {
    ...cinematicDemoSpec(),
    settings: { format: "9:16", method, quality: "final" },
    data: {
      kind: "depth",
      items: [
        { label: "40 m", value: 40, art: "diver" },
        { label: "828 m", value: 828, art: "tower" },
      ],
    },
  } as unknown as ShotSpec;
}

test("both previewable methods pass the method gate", () => {
  assert.equal(stillMethodProblem(depthSpec("animation")), null);
  assert.equal(stillMethodProblem(depthSpec("cinematic")), null);
});

test("a method with no preview is named in the rejection", () => {
  for (const method of ["factory", "lemo"] as const) {
    const spec = { ...depthSpec("animation"), settings: { format: "9:16", method } } as ShotSpec;
    const problem = stillMethodProblem(spec);
    assert.ok(problem);
    assert.match(problem, new RegExp(method));
    assert.match(problem, /only renders animation and cinematic/);
  }
});

test("the dispatcher sends each method to its own rule", () => {
  const animation = stillTimeFor(depthSpec("animation"), 1);
  assert.ok(!("error" in animation));
  assert.match(animation.note, /828 m/);
  const cinematic = stillTimeFor(depthSpec("cinematic"), 1);
  assert.ok(!("error" in cinematic));
  assert.match(cinematic.note, /828 m/);
});
