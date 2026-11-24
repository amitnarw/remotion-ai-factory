import { test } from "node:test";
import assert from "node:assert/strict";
import type { ShotSpec } from "../../generator/spec.schema";
import {
  allCuts,
  cuesFor,
  cutsInSpan,
  MAX_CUTS,
  rigFor,
  shotBounds,
  shotIndexAt,
  shotMidpoints,
  spansFor,
  type Cue,
} from "./cuts";

const cues = (...at: number[]): Cue[] => at.map((a) => ({ at: a }));

test("a stage with no measured lines stays one shot", () => {
  assert.deepEqual(cutsInSpan(0, 15, []), []);
  assert.deepEqual(shotBounds(0, 15, []), [{ from: 0, to: 15 }]);
});

test("each spoken line after the hook starts a new shot", () => {
  // 15 s, three lines: the hook keeps shot 1, then a cut on each line.
  const cuts = cutsInSpan(0, 15, cues(3.4, 5.6, 7.8));
  assert.deepEqual(cuts, [3.4, 5.6, 7.8]);
  assert.deepEqual(shotBounds(0, 15, cuts), [
    { from: 0, to: 3.4 },
    { from: 3.4, to: 5.6 },
    { from: 5.6, to: 7.8 },
    { from: 7.8, to: 15 },
  ]);
});

test("a cut too close to the edge, or to the cut before it, is dropped", () => {
  // 0.4 s into the film is not a shot; 14.8 s leaves no room to land; 5.0 s is
  // only 0.2 s after 4.8 s and would flicker.
  assert.deepEqual(cutsInSpan(0, 15, cues(0.4, 4.8, 5.0, 14.8)), [4.8]);
  // A stage shorter than the minimum shot plus tail never cuts.
  assert.deepEqual(cutsInSpan(0, 1.2, cues(0.9)), []);
});

test("a stage never takes more than the maximum shots", () => {
  const many = cues(...Array.from({ length: 20 }, (_, i) => 1 + i));
  assert.equal(cutsInSpan(0, 30, many).length, MAX_CUTS);
});

test("cuts do not cross a stage boundary", () => {
  const spans = [
    { stage: "interior", from: 0, to: 6 },
    { stage: "city", from: 6, to: 15 },
  ];
  const all = allCuts(spans, cues(3.2, 7.5, 10.2, 5.99));
  assert.deepEqual(all, [3.2, 7.5, 10.2]);
  // A cue at the very end of a span belongs to the next stage's building, not
  // to a cut in the stage that just ended.
  assert.deepEqual(cutsInSpan(0, 6, cues(5.99)), []);
});

test("the shot index changes exactly on the cut", () => {
  const cuts = [3.4, 5.6];
  assert.equal(shotIndexAt(cuts, 0), 0);
  assert.equal(shotIndexAt(cuts, 3.399), 0);
  assert.equal(shotIndexAt(cuts, 3.4), 1);
  assert.equal(shotIndexAt(cuts, 5.599), 1);
  assert.equal(shotIndexAt(cuts, 5.6), 2);
  assert.equal(shotIndexAt(cuts, 99), 2);
});

test("rigs are reused in order when there are more shots than framings", () => {
  assert.equal(rigFor(0, 3), 0);
  assert.equal(rigFor(2, 3), 2);
  assert.equal(rigFor(3, 3), 0);
  assert.equal(rigFor(0, 0), 0);
});

test("one still per shot lands in the middle of each shot", () => {
  const spans = [{ stage: "interior", from: 0, to: 15 }];
  const mids = shotMidpoints(spans, cues(3.4, 5.6, 7.8));
  assert.deepEqual(
    mids.map((m) => Number(m.toFixed(2))),
    [1.7, 4.5, 6.7, 11.4],
  );
});

type StorySpec = Pick<ShotSpec, "story">;

test("the hook is not a cue; the spoken lines are", () => {
  const spec = {
    story: {
      hook: "What if?",
      beats: [
        { id: "b1", from: 3.4, say: "One", see: "x", lines: [{ who: "narrator", text: "One", at: 3.5, dur: 1.2 }] },
        { id: "b2", from: 5.6, say: "Two", see: "x", lines: [] },
      ],
    },
  } as unknown as StorySpec;
  assert.deepEqual(cuesFor(spec), [{ at: 3.5, dur: 1.2 }, { at: 5.6 }]);
});

test("spans follow the catalog rule: one span, or the named sequence", () => {
  const one = { animation: { stage: "sea" }, scenes: [{ from: 0, to: 15 }] } as unknown as Parameters<typeof spansFor>[0];
  assert.deepEqual(spansFor(one), [{ stage: "sea", from: 0, to: 15 }]);
  const many = {
    animation: { stage: "sea", stages: [{ stage: "sea", from: 0, to: 7 }, { stage: "city", from: 7, to: 15 }] },
    scenes: [{ from: 0, to: 15 }],
  } as unknown as Parameters<typeof spansFor>[0];
  assert.deepEqual(spansFor(many), [
    { stage: "sea", from: 0, to: 7 },
    { stage: "city", from: 7, to: 15 },
  ]);
  const data = { data: { kind: "depth" } } as unknown as Parameters<typeof spansFor>[0];
  assert.deepEqual(spansFor(data), []);
});
