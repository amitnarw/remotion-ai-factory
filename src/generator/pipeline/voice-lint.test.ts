import { test } from "node:test";
import assert from "node:assert/strict";
import { voiceFindings, type VoiceLine, type VoiceRule, type VoiceSettings } from "./voice-lint";

function lines(...texts: string[]): VoiceLine[] {
  return texts.map((text, i) => ({ id: `b${i + 1}`, text }));
}

function rules(ls: VoiceLine[], settings?: VoiceSettings): VoiceRule[] {
  return voiceFindings(ls, settings).map((f) => f.rule);
}

function fired(ls: VoiceLine[], rule: VoiceRule, settings?: VoiceSettings): boolean {
  return rules(ls, settings).includes(rule);
}

// The three scripts the review called "telegram narration".
const lava = lines(
  "Drop.",
  "Heat burns skin.",
  "Gas chokes lungs.",
  "Pressure crushes chest.",
  "Stone swallows whole.",
);
const night = lines(
  "The light stays.",
  "Plants never sleep.",
  "Shadows never form.",
  "Sweat never dries.",
  "We forget night.",
);
const rising = lines(
  "It keeps rising.",
  "It breaches stratosphere.",
  "Gravity fails.",
  "Peak reaches moon.",
  "Then touches star.",
);

test("the lava script is caught as telegram declarations", () => {
  const out = voiceFindings(lava, { targetDuration: 15 });
  const got = out.map((f) => f.rule);
  assert.ok(got.includes("TELEGRAM"));
  assert.ok(got.includes("PARALLEL_OPENERS"));
  assert.ok(got.includes("UNIFORM_LENGTH"));
  assert.ok(got.includes("NO_CAUSE"));
  // The one-word opener is named on the line itself.
  assert.ok(out.some((f) => f.rule === "TELEGRAM" && f.beat === "b1"));
});

test("the night script is caught as repeated absolutes", () => {
  const got = rules(night, { targetDuration: 15 });
  assert.ok(got.includes("TELEGRAM"));
  assert.ok(got.includes("PARALLEL_OPENERS"));
  assert.ok(got.includes("ABSOLUTE_REPEAT"));
  assert.ok(got.includes("UNIFORM_LENGTH"));
  assert.ok(got.includes("NO_CAUSE"));
});

test("the rising script is caught as dangling pronouns", () => {
  const got = rules(rising, { targetDuration: 15 });
  assert.ok(got.includes("TELEGRAM"));
  assert.ok(got.includes("DANGLING_PRONOUN"));
  assert.ok(got.includes("UNIFORM_LENGTH"));
  assert.ok(got.includes("NO_CAUSE"));
});

test("the clean three-line example reads like a person and returns nothing", () => {
  const clean = lines(
    "The air is hot enough to melt lead before you reach the lava.",
    "There is no oxygen down here, so the gas got there first.",
    "And the rock above you weighs more than the mountain it sits under.",
  );
  assert.deepEqual(voiceFindings(clean), []);
});

test("a short film with three-word lines does not fire TELEGRAM", () => {
  const short = lines("Go now please.", "Run away quickly.");
  assert.ok(!fired(short, "TELEGRAM", { targetDuration: 10 }));
  assert.deepEqual(voiceFindings(short, { targetDuration: 10 }), []);
});

test("a very short film still rejects a two-word line", () => {
  const shorter = lines("Go now.", "Run away quickly.");
  assert.ok(fired(shorter, "TELEGRAM", { targetDuration: 10 }));
});

test("TELEGRAM fires when the mean is under six words", () => {
  const even = lines(
    "Sunlight warms the stone floor.",
    "Dust drifts across the room.",
    "A kettle sings beside you.",
    "Rain taps against the glass.",
    "Evening settles over the hill.",
  );
  const out = voiceFindings(even, { targetDuration: 20 });
  const telegram = out.filter((f) => f.rule === "TELEGRAM");
  assert.ok(telegram.some((f) => f.detail.includes("average")));
});

test("PARALLEL_OPENERS fires when three lines share a first word", () => {
  const same = lines(
    "Light falls on the wet street.",
    "Light bends around the glass tower.",
    "Light paints the far wall.",
  );
  const out = voiceFindings(same);
  assert.ok(out.some((f) => f.rule === "PARALLEL_OPENERS" && f.detail.includes('open with "light"')));
});

test("PARALLEL_OPENERS fires on three same-length lines with no join", () => {
  const flat = lines(
    "Morning light fills the quiet room.",
    "Dust drifts slowly across the floor.",
    "Steam rises from the copper kettle.",
    "Rain taps gently on the window.",
  );
  const out = voiceFindings(flat);
  assert.ok(out.some((f) => f.rule === "PARALLEL_OPENERS" && f.detail.includes("in a row")));
});

test("ABSOLUTE_REPEAT fires when the same absolute lands twice", () => {
  const absolutes = lines(
    "We never see the sun from this cellar.",
    "The tide never rests along this shore.",
  );
  assert.deepEqual(rules(absolutes), ["ABSOLUTE_REPEAT"]);
});

test("AI_PHRASE fires on the model's tells", () => {
  const phrase = lines("This storm is not just a little rain.");
  assert.deepEqual(rules(phrase), ["AI_PHRASE"]);
});

test("UNIFORM_LENGTH fires when every line is the same size", () => {
  const uniform = lines(
    "Morning light is faster than the dawn.",
    "Dust drifts slowly across the wooden floor.",
    "Steam rises, then curls above the kettle.",
    "Rain taps faster on the window glass.",
    "Evening settles softly over the far hill.",
  );
  assert.deepEqual(rules(uniform), ["UNIFORM_LENGTH"]);
});

test("DANGLING_PRONOUN fires on two consecutive pronoun openers", () => {
  const pronouns = lines(
    "It keeps rising through the cold cloud.",
    "It breaches the thin air above us.",
  );
  assert.deepEqual(rules(pronouns), ["DANGLING_PRONOUN"]);
});

test("NO_CAUSE fires on a list with no argument", () => {
  const listing = lines(
    "A lamp glows on the wooden table.",
    "Warm light pools across the floorboards.",
    "Someone left a cup beside the door.",
    "Shadows lean against the far wall.",
    "Quiet fills the empty little room.",
  );
  assert.ok(fired(listing, "NO_CAUSE"));
});

test("a clean five-line varied script returns nothing", () => {
  const varied = lines(
    "A stone the size of a bus lands beside your feet.",
    "The ground shakes twice, and dust finds you.",
    "You run, but the wall of ash is faster than any car.",
    "Under the bridge, the air turns thick enough to drink.",
    "Then the sky goes the colour of an old bruise.",
  );
  assert.deepEqual(voiceFindings(varied), []);
});
