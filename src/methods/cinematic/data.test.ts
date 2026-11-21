/**
 * src/methods/cinematic/data.test.ts — direction selection for method D.
 *
 * The rule under test: a planned story's beats time the reviewed coast shots;
 * a data film still uses the deep stage; a bad explicit block never reaches
 * the renderer (it is reported and the coast demo is used).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ShotSpec } from "../../generator/spec.schema";
import { cinematicDataFor } from "./data";
import { cinematicDemoSpec, DEMO_SECONDS } from "./demo";
import { SAFE_BOX } from "./frame";
import { beatBlock, beatShotList, COAST_SHOT_NAMES, type BeatLike } from "./scene/beat-shots";
import { coastBlock } from "./scene/coast-shots";
import { coversDuration, type CinematicBlock } from "./spec";

function storySpec(
  beats: BeatLike[],
  opts: { seconds?: number; width?: number; height?: number; title?: string } = {},
): ShotSpec {
  const seconds = opts.seconds ?? 30;
  return {
    id: "cinematic-story-test",
    title: opts.title ?? "The Tide Comes In",
    fps: 30,
    width: opts.width ?? 1080,
    height: opts.height ?? 1920,
    settings: { format: "9:16", method: "cinematic", quality: "final" },
    story: {
      characters: [],
      beats: beats.map((b) => ({
        id: b.id,
        from: b.from,
        to: b.to,
        pace: b.pace,
        say: `line ${b.id}`,
      })),
    },
    hook: { text: "The tide comes in.", keywordHighlight: [], t: 0, duration: 3 },
    events: [],
    captions: [],
    scenes: [{ scene: "coast", kit: "ocean", from: 0, to: seconds }],
  } as unknown as ShotSpec;
}

/** Nine beats, first at ~6 s (the pipeline's hook), as a real planned spec. */
function nineBeats(seconds: number): BeatLike[] {
  return Array.from({ length: 9 }, (_, i) => ({
    id: `b${i + 1}`,
    from: 6 + i * ((seconds - 8) / 9),
    to: 6 + (i + 1) * ((seconds - 8) / 9),
    pace: i < 3 ? "quick" : i < 6 ? "normal" : "linger",
  }));
}

for (const seconds of [12, 30, 60]) {
  test(`beat shots fill ${seconds}s with the three reviewed names`, () => {
    const shots = beatShotList(nineBeats(seconds), seconds);
    assert.deepEqual(
      shots.map((s) => s.name),
      [...COAST_SHOT_NAMES],
    );
    assert.equal(shots[0].from, 0);
    assert.equal(shots[shots.length - 1].to, seconds);
    for (let i = 1; i < shots.length; i++) {
      assert.equal(shots[i].from, shots[i - 1].to);
      assert.equal(shots[i].transition, "dissolve");
    }
    const block = beatBlock(nineBeats(seconds), seconds);
    assert.equal(coversDuration(block, seconds, 1e-3), true);
  });
}

test("beat timings move the cuts away from the default coast rhythm", () => {
  const duration = 30;
  const beats = nineBeats(duration);
  const shots = beatShotList(beats, duration);
  const coast = coastBlock(duration).shots;
  // Beats 4 and 7 start the second and third groups.
  assert.equal(shots[1].from, Math.round(beats[3].from! * 1000) / 1000);
  assert.equal(shots[2].from, Math.round(beats[6].from! * 1000) / 1000);
  assert.notEqual(shots[1].from, coast[1].from);
});

test("the middle action follows the pace of the beats it covers", () => {
  const quick = [
    { id: "a", from: 2, to: 5, pace: "quick" as const },
    { id: "b", from: 5, to: 9, pace: "quick" as const },
    { id: "c", from: 9, to: 14, pace: "quick" as const },
    { id: "d", from: 14, to: 20, pace: "quick" as const },
    { id: "e", from: 20, to: 26, pace: "quick" as const },
  ];
  const linger = [
    { id: "a", from: 2, to: 5, pace: "linger" as const },
    { id: "b", from: 5, to: 9, pace: "linger" as const },
    { id: "c", from: 9, to: 14, pace: "linger" as const },
    { id: "d", from: 14, to: 20, pace: "linger" as const },
    { id: "e", from: 20, to: 26, pace: "linger" as const },
  ];
  assert.equal(beatShotList(quick, 30)[1].action, "lift");
  assert.equal(beatShotList(linger, 30)[1].action, "rest");
});

test("untimed or unusable beats fall back to the reviewed rhythm", () => {
  const shots = beatShotList([{ id: "a" }, { id: "b", from: 4 }], 30);
  assert.equal(shots[1].from, 10.5);
  assert.equal(shots[2].from, 21);
});

test("every beat-split focus stays inside the 9:16 safe box", () => {
  const beatSets: BeatLike[][] = [
    [],
    [{ id: "a", from: 1, to: 2 }],
    [{ id: "a", from: 1, to: 4 }, { id: "b", from: 4, to: 9 }],
    nineBeats(30),
    Array.from({ length: 20 }, (_, i) => ({ id: `b${i}`, from: i * 1.3, to: (i + 1) * 1.3 })),
  ];
  for (const beats of beatSets) {
    for (const s of beatShotList(beats, 30)) {
      assert.ok(s.focus.x >= SAFE_BOX.x0 && s.focus.x <= SAFE_BOX.x1, `${s.name} x ${s.focus.x}`);
      assert.ok(s.focus.y >= SAFE_BOX.y0 && s.focus.y <= SAFE_BOX.y1, `${s.name} y ${s.focus.y}`);
    }
  }
});

test("beatBlock cues land inside the middle shot", () => {
  const shots = beatShotList(nineBeats(30), 30);
  const block = beatBlock(nineBeats(30), 30);
  const [a, b] = shots.slice(1);
  for (const name of ["gust", "rock", "lift", "gone"]) {
    const t = block.cues![name];
    assert.ok(t > a.from && t < b.to, `${name} at ${t}s in [${a.from}, ${b.to}]`);
  }
  assert.ok(block.cues!["sky-tumble"] >= shots[2].from - 1e-9);
  assert.ok(block.cues!["sky-tumble"] < shots[2].to);
});

test("a planned story is directed by its beats, not the default rhythm", () => {
  const spec = storySpec(nineBeats(30), { seconds: 30 });
  const data = cinematicDataFor(spec);
  assert.equal(data.block.scene, "coast");
  assert.deepEqual(data.warnings, []);
  assert.equal(coversDuration(data.block, data.duration, 1e-3), true);
  assert.equal(data.block.shots[1].from, Math.round(nineBeats(30)[3].from! * 1000) / 1000);
  assert.equal(data.block.shots[1].from === 10.5, false);
});

test("a data film still uses the deep stage", () => {
  const spec = {
    ...cinematicDemoSpec(),
    title: "How deep is the ocean?",
    data: {
      kind: "depth",
      items: [
        { label: "40 m", value: 40, art: "diver" },
        { label: "332 m", value: 332, art: "lamp" },
        { label: "10 935 m", value: 10935, art: "trench" },
      ],
    },
  } as unknown as ShotSpec;
  const data = cinematicDataFor(spec);
  assert.equal(data.block.scene, "deep");
  assert.deepEqual(data.warnings, []);
  assert.equal(coversDuration(data.block, data.duration, 1e-3), true);
});

test("a block that does not cover the film is reported and replaced", () => {
  const spec = storySpec(nineBeats(30), { seconds: 30 });
  const short = coastBlock(6) as CinematicBlock; // ends at 6 s, spec is 30 s
  const data = cinematicDataFor(spec, short);
  assert.equal(data.warnings.length, 1);
  assert.match(data.warnings[0], /explicit cinematic block/);
  assert.match(data.warnings[0], /0\.\.30s/);
  assert.equal(coversDuration(data.block, data.duration, 1e-3), true);
});

test("a block that fails the schema is reported and replaced", () => {
  const spec = storySpec(nineBeats(30), { seconds: 30 });
  const bad = { shots: [{ name: "x", from: 0, to: 30, focus: { x: 9000, y: 0 }, action: "rest" }] } as unknown as CinematicBlock;
  const data = cinematicDataFor(spec, bad);
  assert.equal(data.warnings.length, 1);
  assert.match(data.warnings[0], /explicit cinematic block/);
  assert.equal(data.block.scene, "coast");
});

test("an empty story keeps the reviewed coast demo", () => {
  const spec = cinematicDemoSpec();
  const data = cinematicDataFor(spec);
  assert.deepEqual(data.warnings, []);
  assert.equal(data.block.shots[1].from, Math.round(DEMO_SECONDS * 0.35 * 1000) / 1000);
});
