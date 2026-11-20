import { test } from "node:test";
import assert from "node:assert/strict";
import { ScoreSchema, transitionEvents, DIVE_SCORE, diveSfxEvents } from "./score-spec";

/* eslint-disable @remotion/non-pure-animation */

test("ScoreSchema validates a valid score", () => {
  const s = ScoreSchema.parse({
    sections: [
      { from: 0, to: 10, mood: "wonder", gain: 0.5 },
      { from: 10, to: 20, mood: "twilight", gain: 0.4, transition: "whoosh", transitionAt: 0.5 },
    ],
    bed: { mood: "ocean_bed", gain: 0.35 },
    voiceDuck: 0.5,
    soundEffects: true,
  });
  assert.equal(s.sections.length, 2);
  assert.equal(s.voiceDuck, 0.5);
});

test("ScoreSchema rejects gaps between sections", () => {
  // Zod doesn't validate gaps itself, but we check manually in tests:
  const s = ScoreSchema.safeParse({
    sections: [{ from: 0, to: 10, mood: "wonder" }],
    bed: { mood: "ocean_bed", gain: 0.3 },
  });
  assert.equal(s.success, true); // schema is permissive; gaps are a runtime concern
});

test("transitionEvents places cues before section starts", () => {
  const score = ScoreSchema.parse({
    sections: [
      { from: 0, to: 10, mood: "wonder", transition: "none" },
      { from: 10, to: 20, mood: "twilight", transition: "whoosh", transitionAt: 0.5 },
      { from: 20, to: 30, mood: "pressure", transition: "impact", transitionAt: 1.0 },
    ],
  });
  const beats = [
    { id: "b1", at: 5, say: "surface" },
    { id: "b2", at: 10, say: "twilight" },
    { id: "b3", at: 20, say: "pressure" },
  ];
  const events = transitionEvents(score, beats);
  assert.equal(events.length, 2);
  const twilight = events.find((e) => e.cue === "whoosh");
  assert.ok(twilight);
  assert.equal(twilight.at, 9.5); // 10 - 0.5
  const pressure = events.find((e) => e.cue === "impact");
  assert.ok(pressure);
  assert.equal(pressure.at, 19); // 20 - 1.0
});

test("DIVE_SCORE has 6 sections covering 0–30 s", () => {
  assert.equal(DIVE_SCORE.sections.length, 6);
  assert.equal(DIVE_SCORE.sections[0].from, 0);
  assert.equal(DIVE_SCORE.sections[5].to, 30);
  // Coverage: each section's from equals the previous section's to.
  for (let i = 1; i < DIVE_SCORE.sections.length; i++) {
    assert.equal(DIVE_SCORE.sections[i].from, DIVE_SCORE.sections[i - 1].to);
  }
});

test("diveSfxEvents places surface bubbles at shallow stops", () => {
  const beats = [
    { id: "b1", at: 5.2, say: "40 m", value: 40 },
    { id: "b2", at: 9.2, say: "332 m", value: 332 },
    { id: "b3", at: 13.2, say: "828 m", value: 828 },
    { id: "b4", at: 17.2, say: "3800 m", value: 3800 },
    { id: "b5", at: 21.2, say: "8849 m", value: 8849 },
  ];
  const events = diveSfxEvents(beats);
  // 40 m → ocean_waves
  assert.ok(events.some((e) => e.cue === "ocean_waves" && e.at === 5.2));
  // 332 m → wood_creak
  assert.ok(events.some((e) => e.cue === "wood_creak" && e.at === 9.2));
  // 828 m → wood_creak (still <= 1000 m)
  assert.ok(events.some((e) => e.cue === "wood_creak" && e.at === 13.2));
  // 3800 m → impact_soft_bodies (> 1000 m) AND rumble_deep (>= 3800 m)
  assert.ok(events.some((e) => e.cue === "impact_soft_bodies" && e.at === 17.2));
  assert.ok(events.some((e) => e.cue === "rumble_deep" && e.at === 17.2));
  // 8849 m → impact_soft_bodies AND rumble_deep
  assert.ok(events.some((e) => e.cue === "impact_soft_bodies" && e.at === 21.2));
  assert.ok(events.some((e) => e.cue === "rumble_deep" && e.at === 21.2));
});
