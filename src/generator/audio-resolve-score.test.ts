/**
 * src/generator/audio-resolve-score.test.ts — a scored film's cues reach the mix.
 *
 * The score is opt-in (`audio.scored`). When it is on, music is one section
 * per cue, each transition is a real playable sound on that cue, and the bed
 * is filled in. When it is off, the resolver behaves exactly as before.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveAudio } from "./audio-resolve";
import { validateSpec } from "./spec.schema";

const CUES = [2.5, 6.5, 10.5, 14.5, 18.5, 22.5, 26.5];

function scoredSpec(extra: Record<string, unknown> = {}) {
  return validateSpec({
    id: "score-mix",
    title: "How deep is the ocean?",
    fps: 30,
    hook: { text: "How deep?", t: 0, duration: 2 },
    captions: CUES.map((t, i) => ({ text: `stop ${i}`, from: t, to: t + 3 })),
    scenes: [{ scene: "deep", kit: "ocean", from: 0, to: 28 }],
    events: [{ t: 1, name: "hook", sfx: [] }],
    audio: { scored: true, ...extra },
  });
}

test("scored: one music section per cue and a designed transition on each", () => {
  const { spec: out, report } = resolveAudio(scoredSpec(), "score-mix");
  const designed = report.score?.transitions ?? [];
  assert.equal(report.score?.sections, CUES.length + 1);
  assert.equal(designed.length, CUES.length);
  assert.equal(designed.filter((t) => t.onBeat).length, CUES.length, "every transition is on a cue");
  assert.equal(report.transitions, CUES.length);
  assert.equal(out.audio?.transitions?.length, CUES.length);
  assert.equal(out.audio?.music?.length, CUES.length + 1);
  for (const tr of out.audio?.transitions ?? []) {
    assert.ok(tr.file, `transition at ${tr.t} has a playable file`);
    assert.ok((tr.gain ?? 0) > 0);
  }
});

test("scored: the score's bed is added when the film has no beds", () => {
  const { spec: out } = resolveAudio(scoredSpec(), "score-bed");
  const bed = (out.audio?.ambient ?? []).find((b) => b.tag === "ocean_waves");
  assert.ok(bed, "the score's ocean bed is present");
  assert.equal(bed?.from, 0);
});

test("scored: a curated bed of the same tag is not doubled", () => {
  const { spec: out } = resolveAudio(
    scoredSpec({ ambient: [{ tag: "ocean_waves", from: 0, to: 8, vol: 0.5 }] }),
    "score-bed-own",
  );
  assert.equal((out.audio?.ambient ?? []).filter((b) => b.tag === "ocean_waves").length, 1);
});

test("scored with sound effects off: the design is reported but nothing plays", () => {
  const { spec: out, report } = resolveAudio(scoredSpec({ soundEffects: false }), "score-off");
  assert.equal((report.score?.transitions ?? []).length, CUES.length, "the design is still reported");
  assert.equal(out.audio?.transitions?.length, 0);
});

test("unscored: no score report and the old music/scene-cut path", () => {
  const spec = validateSpec({
    id: "unscored",
    title: "Unscored",
    hook: { text: "What if?", t: 0, duration: 2 },
    scenes: [
      { scene: "street", kit: "street-block", from: 0, to: 4, look: { timeOfDay: "afternoon" } },
      { scene: "plaza", kit: "street-block", from: 4, to: 8, look: { timeOfDay: "afternoon" } },
    ],
    events: [{ t: 1, name: "hook", sfx: [] }],
    audio: { soundEffects: true },
  });
  const { report } = resolveAudio(spec, "unscored");
  assert.equal(report.score, undefined);
});
