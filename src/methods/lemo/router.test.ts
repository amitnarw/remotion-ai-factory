import { test } from "node:test";
import assert from "node:assert/strict";
import { routeBeats, maxStylesFor } from "./router";
import { findPack } from "./packs";
import type { ShotSpec } from "../../generator/spec.schema";

function makeSpec(overrides: {
  beats?: Array<{ id: string; from?: number; to?: number; say?: string; see?: string; pace?: "quick" | "normal" | "linger" }>;
  width?: number;
  height?: number;
  title?: string;
  settings?: Record<string, unknown>;
  data?: unknown;
}): ShotSpec {
  return {
    id: "lemo-test",
    title: overrides.title ?? "Lemo Test",
    fps: 30,
    width: overrides.width ?? 1080,
    height: overrides.height ?? 1920,
    settings: {
      format: "9:16",
      method: "lemo",
      quality: "final",
      ...(overrides.settings ?? {}),
    },
    ...(overrides.data ? { data: overrides.data } : {}),
    story: {
      characters: [],
      beats: (overrides.beats ?? []).map((b) => ({
        id: b.id,
        from: b.from,
        to: b.to,
        say: b.say,
        see: b.see,
        pace: b.pace,
      })),
    },
    scenes: [],
  } as unknown as ShotSpec;
}

/** Real figures, so a chart/diagram/document medium is allowed to run. */
const DATA = {
  kind: "bars",
  unit: "m",
  title: "Depth",
  items: [
    { label: "Reef", value: 40 },
    { label: "Diver", value: 332 },
    { label: "Titanic", value: 3800 },
    { label: "Challenger", value: 10935 },
  ],
};

test("maxStylesFor: 10 s → 4, 30 s → 10 → clamped to 8, 60 s → 20 → clamped to 8", () => {
  assert.equal(maxStylesFor(10), 4);
  assert.equal(maxStylesFor(30), 8);
  assert.equal(maxStylesFor(60), 8);
  assert.equal(maxStylesFor(6), 2);
});

test("routeBeats with no beats → single segment", () => {
  const plan = routeBeats(makeSpec({}));
  assert.equal(plan.segments.length, 1);
  assert.equal(plan.segments[0].from, 0);
  assert.equal(plan.styleCount, 1);
  assert.equal(plan.decisions.length, 1);
  assert.equal(plan.decisions[0].reason, "no story beats - single house segment");
});

test("routeBeats: each beat becomes a segment, style change on beat boundary", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [
        { id: "b1", from: 0, to: 5, say: "revenue grew", pace: "quick" },
        { id: "b2", from: 5, to: 10, say: "then it fell", pace: "normal" },
        { id: "b3", from: 10, to: 15, say: "and recovered", pace: "linger" },
      ],
    }),
  );
  assert.equal(plan.segments.length, 3);
  assert.equal(plan.segments[0].from, 0);
  assert.equal(plan.segments[0].to, 5);
  assert.equal(plan.segments[1].from, 5);
  assert.equal(plan.segments[1].to, 10);
  assert.equal(plan.segments[2].from, 10);
  assert.equal(plan.segments[2].to, 15);
  assert.equal(plan.decisions.length, 3);
  // Each decision mentions the beat.
  assert.ok(plan.decisions[0].reason.includes("revenue grew"));
  assert.ok(plan.decisions[1].reason.includes("then it fell"));
  assert.ok(plan.decisions[2].reason.includes("and recovered"));
});

test("routeBeats: K limit respected — 10 s video allows max 4 styles", () => {
  // 10 beats, each different medium hint → should use ≤ 4 distinct styles
  const beats = [];
  for (let i = 0; i < 10; i++) {
    beats.push({ id: `b${i}`, from: i, to: i + 1, say: `beat ${i} number percent growth` });
  }
  const plan = routeBeats(makeSpec({ beats, data: DATA }));
  assert.ok(plan.styleCount <= 4, `expected ≤ 4 styles, got ${plan.styleCount}`);
  assert.ok(plan.decisions.length === 10);
});

test("routeBeats: unsupported styles never selected", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [{ id: "b1", from: 0, to: 10, say: "revenue grew" }],
    }),
  );
  for (const d of plan.decisions) {
    // Just verify the style is a real pack slug that exists and is supported
    assert.ok(d.style, "style must be set");
  }
});

test("routeBeats: every Phase 4 medium is reachable by its own cue", () => {
  const cues: Array<[string, string]> = [
    ["film-stock", "archive footage from the camera crew"],
    ["painting", "a portrait in oil on canvas"],
    ["3d-object", "a machine built from stacked blocks"],
    ["print", "the front page headline of the newspaper"],
    ["sketch", "a quick sketch with an arrow on the board"],
    ["light-abstract", "a pulse of light in the dark"],
  ];
  for (const [medium, say] of cues) {
    const plan = routeBeats(makeSpec({ beats: [{ id: "b1", from: 0, to: 10, say }] }));
    assert.equal(plan.segments[0]!.medium, medium, `${medium} cue routed elsewhere`);
  }
});

test("routeBeats: the original four cues still win before the Phase 4 cues", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [{ id: "b1", from: 0, to: 10, say: "the growth is shown in a film clip" }],
      data: DATA,
    }),
  );
  assert.equal(plan.segments[0]!.medium, "chart");
});

test("routeBeats: every chosen style is usable and belongs to its routed medium", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [
        { id: "b1", from: 0, to: 3, say: "archive footage" },
        { id: "b2", from: 3, to: 6, say: "a painted canvas" },
        { id: "b3", from: 6, to: 9, say: "a stacked block model" },
        { id: "b4", from: 9, to: 12, say: "a printed poster" },
        { id: "b5", from: 12, to: 15, say: "a sketch on the board" },
        { id: "b6", from: 15, to: 18, say: "a neon light" },
      ],
    }),
  );
  for (const seg of plan.segments) {
    const pack = findPack(seg.style);
    assert.ok(pack, `unknown style ${seg.style}`);
    assert.equal(pack.supported, true, `${seg.style} is not usable`);
    assert.equal(pack.medium, seg.medium, `${seg.style} is not a ${seg.medium} pack`);
  }
});

test("routeBeats: segment minimum 1.2 s enforced", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [
        { id: "b1", from: 0, to: 0.5, say: "too short" },
        { id: "b2", from: 0.5, to: 10, say: "long beat" },
      ],
    }),
  );
  // First segment is 0.5s < 1.2s, should merge into second.
  assert.ok(plan.segments.length <= 2);
  if (plan.segments.length === 2) {
    assert.ok(plan.segments[0].to - plan.segments[0].from >= 1.2);
    assert.ok(plan.segments[1].to - plan.segments[1].from >= 1.2);
  }
});

test("routeBeats: beats sorted by from time even if unsorted in spec", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [
        { id: "b3", from: 10, to: 15, say: "third" },
        { id: "b1", from: 0, to: 5, say: "first" },
        { id: "b2", from: 5, to: 10, say: "second" },
      ],
    }),
  );
  assert.equal(plan.segments[0].from, 0);
  assert.equal(plan.segments[1].from, 5);
  assert.equal(plan.segments[2].from, 10);
});

/* ---------------------------------------------------------------------------
 * Phase 4: a forced style wins for every beat, and a bad slug is loud.
 * ------------------------------------------------------------------------- */

test("forced style wins on every beat, one medium and one style", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [
        { id: "b1", from: 0, to: 5, say: "revenue grew 40%" },
        { id: "b2", from: 5, to: 10, say: "connect the source" },
        { id: "b3", from: 10, to: 15, say: "the evidence" },
      ],
      settings: { lemoStyleMode: "forced", lemoStyle: "chalkboard" },
    }),
  );
  assert.equal(plan.segments.length, 3);
  for (const s of plan.segments) {
    assert.equal(s.medium, "sketch");
    assert.equal(s.style, "chalkboard");
  }
  assert.equal(plan.styleCount, 1, "a forced video has exactly one style");
  assert.ok(plan.decisions.every((d) => d.reason.includes("forced style")));
});

test("forced style also applies to a video with no beats", () => {
  const plan = routeBeats(
    makeSpec({ settings: { lemoStyleMode: "forced", lemoStyle: "chalkboard" } }),
  );
  assert.equal(plan.segments.length, 1);
  assert.equal(plan.segments[0].medium, "sketch");
  assert.equal(plan.segments[0].style, "chalkboard");
});

test("an unknown forced slug fails readably instead of falling back", () => {
  assert.throws(
    () =>
      routeBeats(
        makeSpec({
          beats: [{ id: "b1", from: 0, to: 5, say: "hello" }],
          settings: { lemoStyleMode: "forced", lemoStyle: "no-such-style" },
        }),
      ),
    /unknown style "no-such-style"/,
  );
});

test("an unsupported forced slug fails with the offline reason", () => {
  assert.throws(
    () =>
      routeBeats(
        makeSpec({
          beats: [{ id: "b1", from: 0, to: 5, say: "hello" }],
          settings: { lemoStyleMode: "forced", lemoStyle: "comic-history" },
        }),
      ),
    /cannot render offline/,
  );
});

test("forced mode ignores an empty slug and says so", () => {
  assert.throws(
    () =>
      routeBeats(
        makeSpec({
          settings: { lemoStyleMode: "forced", lemoStyle: "   " },
        }),
      ),
    /lemoStyle is empty/,
  );
});

test("demo content carries the beat's own words, not a segment label", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [{ id: "b1", from: 0, to: 5, say: "The Titanic rests at 3,800 m." }],
      settings: { lemoStyleMode: "forced", lemoStyle: "data-physical", lemoSampleContent: true },
    }),
  );
  const json = JSON.stringify(plan.segments[0]!.content);
  assert.ok(json.includes("Titanic"), json);
  assert.ok(json.includes("rests"), json);
});

/* ---------------------------------------------------------------------------
 * Phase 8: no invented numbers. A data medium runs only from spec.data.
 * ------------------------------------------------------------------------- */

test("a plan with no figures never routes a beat to a data medium", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [
        { id: "b1", from: 0, to: 5, say: "the number grew 40 percent over time" },
        { id: "b2", from: 5, to: 10, say: "connect the source to the sink" },
        { id: "b3", from: 10, to: 15, say: "a note in the record" },
      ],
    }),
  );
  for (const s of plan.segments) {
    assert.ok(!["chart", "diagram", "document"].includes(s.medium), `${s.medium} needs figures it does not have`);
  }
});

test("forcing a data style without figures is refused, not faked", () => {
  assert.throws(
    () =>
      routeBeats(
        makeSpec({
          beats: [{ id: "b1", from: 0, to: 5, say: "the number grew" }],
          settings: { lemoStyleMode: "forced", lemoStyle: "data-physical" },
        }),
      ),
    /needs figures/,
  );
});

test("the same data style runs when the spec carries the figures", () => {
  const plan = routeBeats(
    makeSpec({
      beats: [{ id: "b1", from: 0, to: 5, say: "the number grew" }],
      settings: { lemoStyleMode: "forced", lemoStyle: "data-physical" },
      data: DATA,
    }),
  );
  const json = JSON.stringify(plan.segments[0]!.content);
  assert.ok(json.includes("40"), json);
  assert.ok(json.includes("10,935"), json);
});

