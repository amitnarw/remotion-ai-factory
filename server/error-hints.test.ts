// Run: npx tsx --test server/error-hints.test.ts (npm test covers server/ too).
import { test } from "node:test";
import assert from "node:assert/strict";
import { actionable, keyUrlFor } from "./error-hints";

test("a VoxCPM2 native crash explains the memory cost and how to retry", () => {
  // The exact shape the TTS stage now reports after a worker died.
  const hint = actionable(
    "TTS stage failed for voxcpm2: the engine process exited with 3221225477 (0xC0000005, access violation)",
  );
  assert.match(hint.fix, /5\.6 GB/);
  assert.match(hint.fix, /6 GB/);
  assert.match(hint.fix, /Try again/);
  // The original message is kept, so the dashboard can still show the detail.
  assert.match(hint.message, /3221225477/);
});

test("the older wording (no duration summary) is covered too", () => {
  const hint = actionable("TTS stage failed for voxcpm2: no duration summary (0 of 9 line(s) finished)");
  assert.match(hint.fix, /Try again/);
});

test("VoxCPM2 refusing to load for low memory keeps its own numbers and the retry step", () => {
  // scripts/story-tts.py checks free RAM/commit before it loads the model and
  // reports this line instead of letting Windows kill the process.
  const hint = actionable(
    "voxcpm2 worker exited with code 1: not enough free memory to load VoxCPM2: RAM 2.1 GB free (needs 6.0). The load peaks at about 5.9 GB. Close other apps (browser tabs, editors) and try again.",
  );
  assert.match(hint.fix, /6 GB of RAM/);
  assert.match(hint.fix, /Try again/);
  // There is no fallback engine: the fix is memory, not Kitten.
  assert.doesNotMatch(hint.fix, /Kitten/i);
  // The engine's own measurement survives into the dashboard text.
  assert.match(hint.message, /RAM 2\.1 GB free/);
});

test("a bare access violation gets the generic crash hint", () => {
  const hint = actionable("the process exited with 3221225477");
  assert.match(hint.fix, /0xC0000005/);
  assert.match(hint.fix, /Try again/);
});

test("a normal error is not mistaken for a crash", () => {
  const hint = actionable("invalid api key");
  assert.match(hint.fix, /API key/);
  assert.doesNotMatch(hint.fix, /0xC0000005/);
});

test("key URLs point at the provider's console", () => {
  assert.equal(keyUrlFor("openai"), "platform.openai.com/api-keys");
  assert.equal(keyUrlFor("nope"), "your provider's console");
  assert.equal(keyUrlFor(undefined), "your provider's console");
});

test("an animation refusal names the other methods", () => {
  const hint = actionable("animation: no stage was chosen; the stages it can draw are sea (Coast). Choose Factory, Cinematic or Lemo for this story.");
  assert.match(hint.fix, /Factory, Cinematic or Lemo/);
  // It must not be mistaken for a provider/schema failure.
  assert.doesNotMatch(hint.fix, /API key|Fetch models/);
});
