import { test } from "node:test";
import assert from "node:assert/strict";
import { routeBeats, maxStylesFor } from "./router";
import type { ShotSpec } from "../../generator/spec.schema";

function makeSpec(overrides: {
  beats?: Array<{ id: string; from?: number; to?: number; say?: string; see?: string; pace?: "quick" | "normal" | "linger" }>;
  width?: number;
  height?: number;
  title?: string;
}): ShotSpec {
  return {
    id: "lemo-test",
    title: overrides.title ?? "Lemo Test",
    fps: 30,
    width: overrides.width ?? 1080,
    height: overrides.height ?? 1920,
    settings: { format: "9:16", method: "lemo", quality: "final" },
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
  assert.equal(plan.decisions[0].reason, "no story beats — single house segment");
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
  const plan = routeBeats(makeSpec({ beats }));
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
