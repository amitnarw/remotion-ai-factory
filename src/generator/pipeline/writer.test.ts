import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { SettingsSchema } from "../spec.schema";
import { resetFixtureCounters } from "./llm";
import { beatCountFor, reviseStory, wordsPerBeat, writeStory } from "./writer";

const models = { writer: { provider: "ollama", model: "fixture" } };
function fixtures(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "writer-fixtures-"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

test("beat count follows length and format: one thought per six seconds", () => {
  assert.equal(beatCountFor(SettingsSchema.parse({ format: "9:16", targetDuration: 15 })), 3);
  assert.equal(beatCountFor(SettingsSchema.parse({ format: "9:16", targetDuration: 20 })), 3);
  assert.equal(beatCountFor(SettingsSchema.parse({ format: "9:16", targetDuration: 35 })), 6);
  assert.equal(beatCountFor(SettingsSchema.parse({ format: "9:16", targetDuration: 60 })), 10);
  assert.equal(beatCountFor(SettingsSchema.parse({ format: "16:9", targetDuration: 120 })), 20);
  assert.equal(beatCountFor(SettingsSchema.parse({ format: "9:16" })), 5); // 30 s default
  // A very short film still gets a story, not one line.
  assert.equal(beatCountFor(SettingsSchema.parse({ format: "9:16", targetDuration: 8 })), 2);
});

const messy = `<think>Let me plan...</think>
Here is the story:
\`\`\`json
{
  "Title": "Money Doubles",
  "question": "What if your money doubled every three seconds?",
  "tone": "Upbeat",
  "cast": [{"name": "Ana", "sex": "Female", "ageGroup": "Adult", "description": "baker"}],
  "scenes": [
    {"narration": "Your wallet feels heavier than it did a second ago.", "visual": "A wallet on a café table", "tempo": "quick", "keyword": "heavier"},
    {"narration": "Three seconds later, it bursts open with notes.", "visual": "Notes spill across the table", "dialogue": [{"speaker": "Ana", "line": "Is that yours?"}], "emphasis": "bursts"},
    {"vo": "Within a minute you could buy the whole street.", "camera": "Wide shot of the street, shops glowing", "pace": "linger", "stress": "street"},
    {"narration": "By lunch, banks run out of room for you.", "visual": "Bank vault doors straining", "stress": "banks"},
    {"narration": "Prices everywhere jump to keep up.", "visual": "Shop signs flipping to huge prices", "stress": "prices"},
  ]
}
\`\`\``;

test("a messy writer reply becomes clean beats with code-assigned ids", async () => {
  resetFixtureCounters();
  process.env.FACTORY_LLM_FIXTURES = fixtures({ "writer-1.txt": messy });
  const story = await writeStory({
    premise: "What if money doubled every 3 seconds?",
    settings: SettingsSchema.parse({ format: "9:16", targetDuration: 18 }),
    voice: { narration: true, characters: true },
    models,
  });
  assert.equal(story.title, "Money Doubles");
  assert.equal(story.mood, "upbeat");
  assert.equal(story.beats.length, 4); // 18 s wants 3; a 5-beat reply keeps up to 4
  assert.deepEqual(story.beats.map((b) => b.id), ["b1", "b2", "b3", "b4"]);
  assert.equal(story.beats[2].pace, "linger");
  assert.equal(story.beats[1].lines[0].who, "Ana");
  assert.equal(story.characters[0].gender, "female");
  delete process.env.FACTORY_LLM_FIXTURES;
});

test("with character voices off, dialogue and characters are dropped", async () => {
  resetFixtureCounters();
  process.env.FACTORY_LLM_FIXTURES = fixtures({ "writer-1.txt": messy });
  const story = await writeStory({
    premise: "What if money doubled every 3 seconds?",
    settings: SettingsSchema.parse({ format: "9:16", targetDuration: 18 }),
    voice: { narration: true, characters: false },
    models,
  });
  assert.equal(story.characters.length, 0);
  assert.ok(story.beats.every((b) => b.lines.length === 0));
  delete process.env.FACTORY_LLM_FIXTURES;
});

test("too few beats forces a re-ask", async () => {
  resetFixtureCounters();
  const two = '{"title":"Tiny story","hook":"What if?","mood":"epic","characters":[],"beats":[{"say":"one two three four five six","see":"a street"},{"say":"one two three four five six","see":"a road"},{"say":"seven eight nine ten eleven","see":"a sky"}]}';
  process.env.FACTORY_LLM_FIXTURES = fixtures({ "writer-1.txt": two, "writer-2.txt": messy });
  const story = await writeStory({
    premise: "p",
    // 36 s -> 6 beats wanted; 3 is too few (< 4), the 5-beat reply is enough.
    settings: SettingsSchema.parse({ format: "9:16", targetDuration: 36 }),
    voice: { narration: true, characters: false },
    models,
  });
  assert.equal(story.beats.length, 5);
  delete process.env.FACTORY_LLM_FIXTURES;
});

test("revise changes only the named beats", async () => {
  resetFixtureCounters();
  process.env.FACTORY_LLM_FIXTURES = fixtures({ "writer-revise-1.txt": '{"edits":[{"beat":"B2","say":"Shorter line now."}]}' });
  const base = {
    title: "T", hook: "What if?", mood: "epic", characters: [],
    beats: [
      { id: "b1", say: "First line stays exactly as it is.", lines: [], see: "x", pace: "normal" as const, stress: "" },
      { id: "b2", say: "Second line is far too long and needs to be cut down a lot.", lines: [], see: "y", pace: "normal" as const, stress: "" },
    ],
  };
  const out = await reviseStory({ story: base, wordDelta: -6, models });
  assert.equal(out.beats[0].say, base.beats[0].say);
  assert.equal(out.beats[1].say, "Shorter line now.");
  delete process.env.FACTORY_LLM_FIXTURES;
});

test("telegram narration gets one rewrite that names the findings", async () => {
  resetFixtureCounters();
  const bad =
    '{"title":"Heat","hook":"What if you fell into a volcano?","mood":"epic","characters":[],"beats":[' +
    '{"say":"Heat burns skin.","see":"lava","pace":"quick","stress":"skin"},' +
    '{"say":"Gas chokes lungs.","see":"gas","pace":"quick","stress":"gas"},' +
    '{"say":"Stone swallows whole.","see":"rock","pace":"quick","stress":"stone"}]}';
  const fixed =
    '{"edits":[' +
    '{"beat":"b1","say":"The air is hot enough to melt lead before you reach the lava."},' +
    '{"beat":"b2","say":"There is no oxygen down here, so the gas got there first."},' +
    '{"beat":"b3","say":"And the rock above you weighs more than the mountain above it."}]}';
  process.env.FACTORY_LLM_FIXTURES = fixtures({ "writer-1.txt": bad, "writer-voice-1.txt": fixed });
  const story = await writeStory({
    premise: "What if you fell into a volcano?",
    settings: SettingsSchema.parse({ format: "9:16", targetDuration: 15 }),
    voice: { narration: true, characters: false },
    models,
  });
  assert.equal(story.beats.length, 3);
  assert.match(story.beats[0].say, /^The air is hot enough/);
  assert.match(story.beats[1].say, /^There is no oxygen/);
  delete process.env.FACTORY_LLM_FIXTURES;
});

test("a script that is still a list after one rewrite fails the plan", async () => {
  resetFixtureCounters();
  const bad =
    '{"title":"Heat","hook":"What if you fell into a volcano?","mood":"epic","characters":[],"beats":[' +
    '{"say":"Heat burns skin.","see":"lava","pace":"quick","stress":"skin"},' +
    '{"say":"Gas chokes lungs.","see":"gas","pace":"quick","stress":"gas"},' +
    '{"say":"Stone swallows whole.","see":"rock","pace":"quick","stress":"stone"}]}';
  const stillBad = '{"edits":[{"beat":"b1","say":"Skin melts fast."},{"beat":"b2","say":"Gas kills you."}]}';
  process.env.FACTORY_LLM_FIXTURES = fixtures({ "writer-1.txt": bad, "writer-voice-1.txt": stillBad });
  await assert.rejects(
    writeStory({
      premise: "What if you fell into a volcano?",
      settings: SettingsSchema.parse({ format: "9:16", targetDuration: 15 }),
      voice: { narration: true, characters: false },
      models,
    }),
    /still reads like a list after one rewrite.*TELEGRAM/,
  );
  delete process.env.FACTORY_LLM_FIXTURES;
});

test("words per beat fit the time a beat gets at the voice's speed", () => {
  // 3 lines at 15 s and 5 at 30 s: long enough to be a sentence a person says.
  assert.deepEqual(wordsPerBeat(SettingsSchema.parse({ format: "9:16", targetDuration: 15 })), [6, 8]);
  assert.deepEqual(wordsPerBeat(SettingsSchema.parse({ format: "9:16", targetDuration: 30 })), [9, 13]);
  assert.deepEqual(wordsPerBeat(SettingsSchema.parse({ format: "16:9", targetDuration: 60 })), [9, 14]);
  // A faster voice gets more words in the same time.
  const fast = wordsPerBeat(SettingsSchema.parse({ format: "9:16", targetDuration: 25 }), 3);
  assert.ok(fast[1] > 7);
});
