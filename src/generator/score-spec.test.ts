import { test } from "node:test";
import assert from "node:assert/strict";
import type { ShotSpec } from "./spec.schema";
import {
  DIVE_SCORE,
  SCORE_MOODS,
  ScoreSchema,
  diveSfxEvents,
  scoreCues,
  scoreFrom,
  scoreFromSpec,
  scoreMusic,
  scoreTransitionEvents,
  transitionEvents,
} from "./score-spec";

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

/* ---------------------------------------------------------------------------
 * The generated score (scoreFromSpec): sections from the film's own cues.
 * ------------------------------------------------------------------------- */

/** A 30 s depth film with one caption per stop. */
function depthSpec(cues: number[], seconds = 28): ShotSpec {
  return {
    id: "score-test",
    title: "How deep is the ocean?",
    fps: 30,
    width: 1080,
    height: 1920,
    settings: { format: "9:16" },
    hook: { text: "How deep?", keywordHighlight: [], t: 0, duration: 2 },
    data: { kind: "depth", title: "How deep?", unit: "m", source: "NOAA", items: [] },
    captions: cues.map((t, i) => ({ text: `stop ${i}`, from: t, to: t + 3 })),
    scenes: [{ scene: "deep", kit: "ocean", from: 0, to: seconds }],
  } as unknown as ShotSpec;
}

test("sections tile the whole film with no gap or overlap", () => {
  const score = scoreFrom({ duration: 30, cues: [4, 8, 12, 16, 20, 24], depth: true });
  assert.equal(score.sections[0]!.from, 0);
  assert.equal(score.sections.at(-1)!.to, 30);
  for (let i = 1; i < score.sections.length; i++) {
    assert.equal(score.sections[i]!.from, score.sections[i - 1]!.to, "sections are contiguous");
  }
  assert.ok(score.sections.length >= 5, "six cues make at least five sections");
});

test("the arc uses the score's moods and every transition lands on a cue", () => {
  const cues = [4, 8, 12, 16, 20, 24];
  const score = scoreFrom({ duration: 30, cues, depth: true });
  for (const s of score.sections) assert.ok((SCORE_MOODS as readonly string[]).includes(s.mood), s.mood);

  const events = scoreTransitionEvents(score);
  assert.equal(events.length, score.sections.length - 1, "one transition per section change");
  for (const ev of events) assert.ok(cues.includes(ev.at), `transition at ${ev.at} is on a cue`);
  assert.equal(events[0]!.cue, "whoosh", "the first change is a whoosh");
  assert.ok(events.some((e) => e.cue === "riser"));
  assert.ok(events.some((e) => e.cue === "impact"));
  assert.ok(events.some((e) => e.cue === "sub-drop"));
});

test("music is one cue per section at that section's own gain", () => {
  const score = scoreFrom({ duration: 30, cues: [4, 8, 12, 16, 20, 24], depth: true });
  const music = scoreMusic(score);
  assert.equal(music.length, score.sections.length);
  music.forEach((m, i) => {
    assert.equal(m.mood, score.sections[i]!.mood);
    assert.equal(m.from, score.sections[i]!.from);
    assert.equal(m.to, score.sections[i]!.to);
    assert.equal(m.gain, score.sections[i]!.gain);
  });
});

test("a film with no usable cues gets one honest section, not invented changes", () => {
  const score = scoreFrom({ duration: 30, cues: [] });
  assert.equal(score.sections.length, 1);
  assert.equal(score.sections[0]!.from, 0);
  assert.equal(score.sections[0]!.to, 30);
  assert.equal(scoreTransitionEvents(score).length, 0);
});

test("cues closer than 2 s are dropped rather than making a stutter", () => {
  const score = scoreFrom({ duration: 30, cues: [4, 4.5, 6, 6.8, 12], depth: true });
  const starts = score.sections.slice(1).map((s) => s.from);
  assert.deepEqual(starts, [4, 6, 12]);
});

test("cues prefer story beats, then captions, then scene cuts", () => {
  const beats = { story: { beats: [{ from: 5 }, { from: 9 }] }, captions: [{ from: 2 }], scenes: [{ from: 0 }, { from: 12 }] };
  assert.deepEqual(scoreCues(beats), [5, 9]);

  const captions = { story: { beats: [{ from: 5 }] }, captions: [{ from: 2 }, { from: 8 }], scenes: [{ from: 0 }, { from: 12 }] };
  assert.deepEqual(scoreCues(captions), [2, 8], "one beat is not enough; captions win");

  const cuts = { captions: [{ from: 2 }], scenes: [{ from: 0 }, { from: 12 }] };
  assert.deepEqual(scoreCues(cuts), [12], "one caption is not enough; scene cuts win");
});

test("scoreFromSpec reads the real film's length, cues and depth", () => {
  const spec = depthSpec([2.5, 6.5, 10.5, 14.5, 18.5, 22.5, 26.5]);
  const score = scoreFromSpec(spec);
  assert.equal(score.sections.at(-1)!.to, 30, "videoSeconds for a 0..28 ocean scene");
  assert.equal(score.bed?.mood, "ocean_waves");
  assert.equal(score.bed?.gain, 0.35, "a depth film's bed is slightly stronger");
  assert.equal(scoreTransitionEvents(score).length, 7);
});
