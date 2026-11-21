/**
 * src/methods/cinematic/still-time.test.ts — the editor's preview time for
 * method D. A depth film points at a stop's mid-hold; a story points at its
 * first shot's mid-hold (not t=0, which is the fade-in).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ShotSpec } from "../../generator/spec.schema";
import { cinematicDemoSpec } from "./demo";
import { cinematicStillTime } from "./still-time";

function depthSpec(): ShotSpec {
  return {
    ...cinematicDemoSpec(),
    title: "How deep is the ocean?",
    data: {
      kind: "depth",
      items: [
        { label: "40 m", value: 40, art: "diver" },
        { label: "332 m", value: 332, art: "lamp" },
        { label: "828 m", value: 828, art: "tower" },
        { label: "10 935 m", value: 10935, art: "trench" },
      ],
    },
  } as unknown as ShotSpec;
}

function storySpec(): ShotSpec {
  return {
    ...cinematicDemoSpec({ seconds: 30 }),
    title: "The Tide Comes In",
    story: {
      characters: [],
      beats: Array.from({ length: 6 }, (_, i) => ({
        id: `b${i + 1}`,
        from: 6 + i * 4,
        to: 6 + (i + 1) * 4,
        say: `line ${i + 1}`,
      })),
    },
  } as unknown as ShotSpec;
}

test("a deep stop previews the middle of its hold", () => {
  const got = cinematicStillTime(depthSpec(), 1);
  assert.ok(!("error" in got), "expected a time");
  assert.ok(got.at > 0 && got.at < 12);
  assert.match(got.note, /332 m/);
  assert.match(got.note, /mid-hold/);
});

test("a stop that is not there is refused with the count", () => {
  const got = cinematicStillTime(depthSpec(), 9);
  assert.ok("error" in got);
  assert.match(got.error, /out of range/);
  assert.match(got.error, /4 stops/);
});

test("a story previews its first shot, not the black fade-in frame", () => {
  const got = cinematicStillTime(storySpec());
  assert.ok(!("error" in got));
  assert.ok(got.at > 1, `expected a mid-hold above 1 s, got ${got.at}`);
  assert.match(got.note, /mid-hold/);
});

test("an explicit time wins, and a negative one is refused", () => {
  const at = cinematicStillTime(storySpec(), undefined, 7.25);
  assert.ok(!("error" in at));
  assert.equal(at.at, 7.25);
  const bad = cinematicStillTime(storySpec(), undefined, -1);
  assert.ok("error" in bad);
});

test("a story has no depth stops to preview", () => {
  const got = cinematicStillTime(storySpec(), 2);
  assert.ok("error" in got);
  assert.match(got.error, /no depth stops/);
});
