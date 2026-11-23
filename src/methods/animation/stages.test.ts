import { test } from "node:test";
import assert from "node:assert/strict";
import type { ShotSpec } from "../../generator/spec.schema";
import { sceneDataFor } from ".";
import { ANIMATION_STAGES, stageFor, stageInfo, stageProblem, storyStages } from "./stages";

type StageSpec = Pick<ShotSpec, "data" | "animation" | "scenes">;

/** The catalog functions only read these fields; the rest is not needed. */
function spec(fields: {
  data?: { kind: "depth" | "bars" };
  animation?: { stage?: string; why?: string; stages?: { stage: string; from: number; to: number }[] };
  scenes?: { from: number; to: number }[];
}): StageSpec {
  return fields as unknown as StageSpec;
}

test("a multi-stage film must cover its scenes with no gap or overlap", () => {
  const scenes = [{ from: 0, to: 6 }, { from: 6, to: 12 }];
  const ok = spec({ animation: { stage: "sky", stages: [{ stage: "sky", from: 0, to: 6 }, { stage: "city", from: 6, to: 12 }] }, scenes });
  assert.equal(stageProblem(ok), null);
  assert.equal(stageFor(ok)?.id, "sky");
  const gap = spec({ animation: { stage: "sky", stages: [{ stage: "sky", from: 0, to: 5 }, { stage: "city", from: 6, to: 12 }] }, scenes });
  assert.match(stageProblem(gap) ?? "", /leaves a gap/);
  const overlap = spec({ animation: { stage: "sky", stages: [{ stage: "sky", from: 0, to: 7 }, { stage: "city", from: 6, to: 12 }] }, scenes });
  assert.match(stageProblem(overlap) ?? "", /overlaps/);
  const late = spec({ animation: { stage: "sky", stages: [{ stage: "sky", from: 1, to: 12 }] }, scenes });
  assert.match(stageProblem(late) ?? "", /start at 0s/);
  const bad = spec({ animation: { stage: "sky", stages: [{ stage: "sky", from: 0, to: 6 }, { stage: "forest", from: 6, to: 12 }] }, scenes });
  assert.match(stageProblem(bad) ?? "", /"forest" is not a stage/);
  const past = spec({ animation: { stage: "sky", stages: [{ stage: "sky", from: 0, to: 13 }] }, scenes });
  assert.match(stageProblem(past) ?? "", /runs past the last scene/);
});

test("a data block names its own stage, every time", () => {
  assert.equal(stageFor(spec({ data: { kind: "depth" } }))?.id, "depth");
  assert.equal(stageFor(spec({ data: { kind: "bars" } }))?.id, "bars");
  // A data film never borrows a story stage, even when one is also named.
  assert.equal(stageFor(spec({ data: { kind: "depth" }, animation: { stage: "sea" } }))?.id, "depth");
  assert.equal(stageProblem(spec({ data: { kind: "depth" } })), null);
});

test("a story film renders the stage its plan named", () => {
  assert.equal(stageFor(spec({ animation: { stage: "sea", why: "the story is set on a coast" } }))?.id, "sea");
  assert.equal(stageProblem(spec({ animation: { stage: "sea" } })), null);
  for (const id of ["sky", "landscape", "interior", "space", "city"]) {
    assert.equal(stageFor(spec({ animation: { stage: id } }))?.id, id);
    assert.equal(stageProblem(spec({ animation: { stage: id } })), null);
  }
});

test("an unmatched story has no stage: the Endless Day regression", () => {
  // The incident: a story with no data and no coastal cue used to become the
  // sea for its whole length. Now it has no stage until the plan names one.
  const endless = spec({});
  assert.equal(stageFor(endless), null);
  const problem = stageProblem(endless);
  assert.ok(problem, "the spec must be refused");
  assert.match(problem!, /no stage was chosen/);
  assert.match(problem!, /sea/);
});

test("an unknown stage id is refused, not guessed", () => {
  const s = spec({ animation: { stage: "forest" } });
  assert.equal(stageFor(s), null);
  assert.match(stageProblem(s) ?? "", /"forest" is not a stage/);
});

test("a data-only stage cannot be used for a story film", () => {
  const s = spec({ animation: { stage: "depth" } });
  assert.equal(stageFor(s), null);
  assert.match(stageProblem(s) ?? "", /needs a spec\.data block of kind "depth"/);
});

test("the planner is offered story stages only; data films choose themselves", () => {
  const ids = storyStages().map((s) => s.id);
  assert.deepEqual(ids, ["sea", "sky", "landscape", "interior", "space", "city"]);
  assert.ok(!ids.includes("depth"));
  assert.ok(!ids.includes("bars"));
  // Every catalog entry is lookup-able by its id.
  for (const s of ANIMATION_STAGES) assert.equal(stageInfo(s.id)?.id, s.id);
});

test("sceneDataFor refuses before it counts a frame, and uses the chosen stage", () => {
  const bare = { id: "x", title: "x", scenes: [{ from: 0, to: 10 }] } as unknown as ShotSpec;
  assert.throws(() => sceneDataFor(bare), /no stage was chosen/);
  const sea = { ...bare, animation: { stage: "sea" } } as unknown as ShotSpec;
  assert.equal(sceneDataFor(sea).recipe, "sea");
  const city = { ...bare, animation: { stage: "city" } } as unknown as ShotSpec;
  assert.equal(sceneDataFor(city).recipe, "city");
});

test("sceneDataFor carries the whole sequence to the renderer", () => {
  const two = {
    id: "x",
    title: "x",
    scenes: [{ from: 0, to: 6 }, { from: 6, to: 12 }],
    animation: { stage: "sky", why: "a day, then a city", stages: [{ stage: "sky", from: 0, to: 6 }, { stage: "city", from: 6, to: 12 }] },
  } as unknown as ShotSpec;
  const data = sceneDataFor(two);
  assert.equal(data.recipe, "sky");
  assert.deepEqual(data.stages, [{ stage: "sky", from: 0, to: 6 }, { stage: "city", from: 6, to: 12 }]);
});
