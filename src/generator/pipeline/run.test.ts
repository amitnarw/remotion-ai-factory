import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { SettingsSchema, validateSpec } from "../spec.schema";
import { parseCounterValue } from "./assemble";
import { matchesStress } from "./captions";
import { resetFixtureCounters } from "./llm";
import { runDir, readRun, setOutputDir } from "./manifest";
import { approvedSettings, mergeAudio, planUses3dLibrary, reassemble, runPlan } from "./run";
import { matchSound, soundVocabulary } from "./sound";
import { resolveTtsPython } from "../tts-python";

const FIXTURES = join(process.cwd(), "test-fixtures", "pipeline", "money-doubles");
const ID = "fixture-test-money-doubles";

// The run folders go to a temp folder, not output/.
setOutputDir(mkdtempSync(join(tmpdir(), "run-test-")));

/** The voice files the plan published for a run (tts.ts keeps them under output/ and public/). */
function removeVoiceFiles(id: string) {
  rmSync(join(process.cwd(), "output", `${id}-voice`), { recursive: true, force: true });
  rmSync(join(process.cwd(), "output", `${id}-voice.json`), { force: true });
  rmSync(join(process.cwd(), "public", "voice", id), { recursive: true, force: true });
}

test("counter values: plain numbers only", () => {
  assert.equal(parseCounterValue("1,000"), 1000);
  assert.equal(parseCounterValue("2x"), 2);
  assert.equal(parseCounterValue("$5"), 5);
  assert.equal(parseCounterValue("50%"), 50);
  assert.equal(parseCounterValue("10^30"), null);
  assert.equal(parseCounterValue("infinity"), null);
  assert.equal(parseCounterValue("99999999999"), null); // too long for the HUD
});

test("stress words survive a rewrite", () => {
  assert.ok(matchesStress("burst.", "bursting"));
  assert.ok(matchesStress("Coins,", "coin"));
  assert.ok(!matchesStress("a", "and"));
});

test("whoosh prefers the whoosh sound over other names containing it", () => {
  assert.equal(matchSound("whoosh", soundVocabulary()), "whoosh_dissolve");
});

test("the fixture pipeline plans a valid video and saves every stage", async () => {
  resetFixtureCounters();
  process.env.FACTORY_LLM_FIXTURES = FIXTURES;
  try {
    const audio = JSON.parse(readFileSync(join(FIXTURES, "audio.json"), "utf8"));
    const { spec, report } = await runPlan({
      id: ID,
      premise: "What if money doubled every 3 seconds?",
      settings: SettingsSchema.parse({ format: "9:16", targetDuration: 25 }),
      audio,
    });
    assert.doesNotThrow(() => validateSpec(spec));
    for (const f of ["story", "voice", "timeline", "direction", "sound", "plan"]) {
      assert.ok(existsSync(join(runDir(ID), `${f}.json`)), `${f}.json saved`);
    }
    assert.ok(Math.abs(report.duration - 25) / 25 <= 0.1 || report.duration <= 25 * 1.4, `length ${report.duration} within 10% of 25 (or honestly over, capped at 40%)`);
    // The plan-time length is a PREDICTION from the machine-calibrated speech
    // model (overhead + words/s from the voice cache), which drifts as the
    // cache changes; the render measures the real durations and re-times, and
    // the render-based milestone enforces the ±10% rule on the real MP4. The
    // assert above only catches a runaway plan.
    assert.equal(report.revised, true);
    assert.equal(spec.scenes[0].kit, "street-block");
    assert.equal(spec.scenes[1].kit, "space");
    const values = spec.statPanel!.beats.map((b) => b.value);
    assert.deepEqual(values, ["1", "2", "1048576"], "unshowable counter values are dropped, not mangled");
    assert.ok(spec.captions.some((c) => c.speaker === "Ana"));
    assert.equal(spec.story?.characters[0].voice !== undefined, true);

    // Approved edits survive a reassemble: a same-length story line keeps the
    // timing (same estimate → same windows) and a caption text edit sticks.
    const edited = JSON.parse(JSON.stringify(spec)) as typeof spec;
    const withSay = edited.story!.beats.filter((b) => b.say != null);
    assert.ok(withSay.length > 0, "a beat with a say exists");
    const beat = withSay[0];
    const words = (beat.say ?? "").trim().split(/\s+/);
    words[words.length - 1] = "now"; // same word count → same estimate → same caption windows
    beat.say = words.join(" ");
    edited.captions[0].text = `[edited] ${edited.captions[0].text}`;
    const again = await reassemble(ID, "plan", undefined, edited);
    assert.doesNotThrow(() => validateSpec(again.spec));
    assert.ok(again.warnings.some((w) => /story line\(s\) updated/.test(w)), "the adopted story edit is announced");
    assert.ok(again.spec.captions[0].text.startsWith("[edited]"), "the approved caption text kept its window");
    assert.equal(again.spec.story!.beats.find((b) => b.say === beat.say) !== undefined, true, "the approved story text adopted");
    const saved = JSON.parse(readFileSync(join(runDir(ID), "story.json"), "utf8")) as { beats: Array<{ say: string }> };
    assert.ok(saved.beats.some((b) => b.say === beat.say), "the story edit persisted to the stage file");

    // The approved spec's look settings (quality, caption style) reach the
    // rebuilt spec and the plan's stage file; its format does not (warned).
    const restyled = JSON.parse(JSON.stringify(again.spec)) as typeof spec;
    restyled.settings = { ...restyled.settings!, quality: "draft", captions: { preset: "neon" }, format: "16:9" };
    const styled = await reassemble(ID, "plan", undefined, validateSpec(restyled));
    assert.equal(styled.spec.settings?.quality, "draft", "the approved quality is rendered");
    assert.deepEqual(styled.spec.settings?.captions, { preset: "neon" }, "the approved caption style is rendered");
    assert.equal(styled.spec.settings?.format, "9:16", "the planned format is kept");
    assert.equal(styled.spec.width, 1080);
    assert.ok(styled.warnings.some((w) => /format \(16:9\) differs/.test(w)), "the ignored format change is announced");
    const savedPlan = JSON.parse(readFileSync(join(runDir(ID), "plan.json"), "utf8")) as { settings: { quality: string } };
    assert.equal(savedPlan.settings.quality, "draft", "the approved look settings persist for later rebuilds");

    // Rebuilding from the saved files (no model calls) gives the same video length.
    if (!resolveTtsPython("kitten2")) {
      const re = await reassemble(ID, "plan");
      assert.equal(Math.max(...re.spec.scenes.map((s) => s.to)), Math.max(...again.spec.scenes.map((s) => s.to)));
    }
  } finally {
    delete process.env.FACTORY_LLM_FIXTURES;
    rmSync(runDir(ID), { recursive: true, force: true });
    removeVoiceFiles(ID);
  }
});

test("only the factory plan lists needs and matches the 3D library", () => {
  assert.equal(planUses3dLibrary(undefined), true, "absent method means factory");
  assert.equal(planUses3dLibrary("factory"), true);
  for (const m of ["animation", "lemo", "cinematic"] as const) {
    assert.equal(planUses3dLibrary(m), false, `${m} draws its own picture and must not shop the low-poly library`);
  }
});

test("a cinematic plan skips the breakdown, the match and gate 2", async () => {
  resetFixtureCounters();
  process.env.FACTORY_LLM_FIXTURES = FIXTURES;
  const id = "fixture-test-method-cinematic";
  try {
    const audio = JSON.parse(readFileSync(join(FIXTURES, "audio.json"), "utf8"));
    await runPlan({
      id,
      premise: "What if money doubled every 3 seconds?",
      settings: SettingsSchema.parse({ format: "9:16", targetDuration: 25, method: "cinematic" }),
      audio,
    });
    const run = readRun(id);
    assert.equal(run?.stages.breakdown.state, "skipped", "the breakdown is not run for a method that does not use it");
    assert.equal(run?.stages.match.state, "skipped", "the library match is not run either");
    assert.equal(existsSync(join(runDir(id), "needs.json")), false, "no needs file, so no shopping list");
    assert.equal(existsSync(join(runDir(id), "shopping.json")), false, "gate 2 never opens");
  } finally {
    delete process.env.FACTORY_LLM_FIXTURES;
    rmSync(runDir(id), { recursive: true, force: true });
    removeVoiceFiles(id);
  }
});

test("an approved spec's look settings override the plan's; timeline settings stay planned", () => {
  const plan = SettingsSchema.parse({ format: "9:16", targetDuration: 25, sceneCount: 3, critic: true, captions: { preset: "clean" } });
  const approved = SettingsSchema.parse({ format: "9:16", targetDuration: 25, sceneCount: 3, quality: "draft", captions: { preset: "neon", uppercase: true } });
  const a = approvedSettings(plan, approved);
  assert.equal(a.settings.quality, "draft");
  assert.deepEqual(a.settings.captions, { preset: "neon", uppercase: true });
  assert.equal(a.settings.critic, undefined, "a flag the approved spec leaves out is unset");
  assert.deepEqual(a.warnings, []);
  const b = approvedSettings(plan, { ...approved, format: "16:9", targetDuration: 60, sceneCount: 5 });
  assert.equal(b.settings.format, "9:16");
  assert.equal(b.settings.targetDuration, 25);
  assert.equal(b.settings.sceneCount, 3);
  assert.equal(b.settings.quality, "draft");
  assert.equal(b.warnings.length, 3, b.warnings.join(" | "));
  assert.equal(approvedSettings(plan, undefined).settings, plan, "no approved spec: the plan's settings");
});

test("a character recast in the review keeps its voice when the approval sends voice settings", () => {
  const plan = { narration: { enabled: true, engine: "kitten2" as const }, dialogs: { enabled: true, engine: "kitten2" as const, voices: { Ana: "Luna" } } };
  const approval = { narration: { enabled: true, engine: "kitten2" as const, voice: "Hugo" }, dialogs: { enabled: true, engine: "kitten2" as const, defaultVoice: "Rosie" } };
  const merged = mergeAudio(plan, approval);
  assert.equal(merged.narration?.voice, "Hugo");
  assert.deepEqual(merged.dialogs?.voices, { Ana: "Luna" });
  // A different character engine drops the Kitten presets.
  assert.equal(mergeAudio(plan, { ...approval, dialogs: { enabled: true, engine: "voxcpm2" } }).dialogs?.voices, undefined);
  assert.equal(mergeAudio(plan, undefined), plan);
});
