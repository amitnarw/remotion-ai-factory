/**
 * The editor round trip for method B.
 *
 * A film's shot cuts are derived from the measured start of each spoken line
 * (src/methods/animation/cuts.ts), never baked in at a fixed second. That is
 * only worth saying if it survives the thing the editor actually does: rewrite
 * a line, reassemble the film, re-time the voice. This test runs that chain -
 * the same `applyEdits` then `reassemble` the server's edit route runs - and
 * checks the line start, the derived cut and the animation's stage spans all
 * move to the new timing together.
 *
 * No model calls and no voice engine: plan-mode timing estimates the rewritten
 * line from the calibrated speech model, which is what the editor's fast
 * preview shows before the background measurement lands.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { SettingsSchema } from "../spec.schema";
import type { AudioConfig } from "./voice";
import { DirectorSchema, normalizeDirector } from "./director";
import { runDir, setOutputDir } from "./manifest";
import { reassemble } from "./run";
import { applyEdits, type Film } from "../film/edits";
import { allCuts, cuesFor, spansFor } from "../../methods/animation/cuts";
import { sceneDataFor } from "../../methods/animation";

const ID = "test-animation-cuts";
const ROOT = mkdtempSync(join(tmpdir(), "animation-cuts-"));
setOutputDir(ROOT);

const AUDIO: AudioConfig = {
  narration: { enabled: true, engine: "kitten2", voice: "Bruno" },
  dialogs: { enabled: true, engine: "kitten2" },
};

/** A three-beat sea film: three spoken lines, so three cuts inside one stage. */
function stages() {
  const story = {
    title: "The sea pulls back",
    hook: "What if you woke up and the sea was gone?",
    mood: "eerie",
    characters: [],
    beats: [
      { id: "b1", say: "The water pulls back six metres.", lines: [], see: "empty harbour", pace: "normal", stress: "water" },
      { id: "b2", say: "Boats fall over on the mud.", lines: [], see: "boats on their sides", pace: "normal", stress: "boats" },
      { id: "b3", say: "Then the land itself starts to rise.", lines: [], see: "a lifted coast", pace: "linger", stress: "land" },
    ],
  };
  const direction = DirectorSchema.parse(
    normalizeDirector({
      stage: "sea",
      stageWhy: "one shoreline, the tide gone out",
      scenes: [
        { start: "b1", kit: "street-block", time: "afternoon" },
        { start: "b2", kit: "street-block", time: "afternoon" },
        { start: "b3", kit: "street-block", time: "afternoon" },
      ],
    }),
  );
  const sound = { music: [{ start: "b1", mood: "eerie" }], beds: [], hits: [] };
  const plan = {
    premise: "What if the tide stopped coming in?",
    settings: SettingsSchema.parse({ format: "9:16", targetDuration: 15, method: "animation" }),
    audio: AUDIO,
    models: {},
  };
  return { story, direction, sound, plan };
}

/** Write the four stage files, as the plan and `saveFilm` do. */
function writeStages(film: Film) {
  const dir = runDir(ID);
  mkdirSync(dir, { recursive: true });
  for (const s of ["story", "direction", "sound", "plan"] as const) {
    writeFileSync(join(dir, `${s}.json`), JSON.stringify(film[s], null, 2));
  }
}

test("an edited line moves the shot cut and the stage spans with it", async () => {
  try {
    const film = stages() as Film;
    writeStages(film);

    // ---- before the edit ------------------------------------------------
    const before = await reassemble(ID, "plan");
    assert.equal(before.spec.animation?.stage, "sea", "the plan's stage reaches the spec");
    assert.ok(before.spec.animation?.stages?.length === 1, "a one-stage film is one span");

    const cuesBefore = cuesFor(before.spec);
    assert.equal(cuesBefore.length, 3, "one cue per spoken beat (the hook is not a cue)");
    const linesBefore = (before.spec.story?.beats ?? []).map((b) => b.lines?.[0]);
    assert.deepEqual(cuesBefore.map((c) => c.at), linesBefore.map((l) => l?.at), "the cue IS the measured line start");

    const spansBefore = spansFor(before.spec);
    const cutsBefore = allCuts(spansBefore, cuesBefore);
    assert.equal(cutsBefore.length, 3, "each line cuts to the next shot");
    assert.deepEqual(sceneDataFor(before.spec).cues, cuesBefore.map((c) => c.at), "the renderer hears the same cuts");

    // ---- the edit: rewrite one line, longer than it was ------------------
    const edited = applyEdits(film, [
      {
        op: "set",
        path: "story.beats[b2].say",
        value: "The tide leaves a wide grey plain, and every boat in the bay lies on its side in the mud.",
      },
    ]);
    assert.equal(edited.redo, "voice", "a rewritten line has to be re-voiced");
    writeStages(edited.film);

    const after = await reassemble(ID, "plan");
    const lineAfter = after.spec.story?.beats?.[1].lines?.[0];
    assert.equal(lineAfter?.text, edited.film.story.beats[1].say, "the edited words reached the spec");

    const cuesAfter = cuesFor(after.spec);
    assert.equal(cuesAfter.length, 3, "still one cue per line");
    assert.deepEqual(
      cuesAfter.map((c) => c.at),
      (after.spec.story?.beats ?? []).map((b) => b.lines?.[0]?.at),
      "each cue is the new measured line start",
    );
    assert.ok(cuesAfter[2].at > cuesBefore[2].at, "the last line starts later than it did");

    const spansAfter = spansFor(after.spec);
    assert.ok(
      (spansAfter[0].to ?? 0) > (spansBefore[0].to ?? 0) + 1,
      `the stage span grows with the film (${spansBefore[0].to}s -> ${spansAfter[0].to}s)`,
    );

    const cutsAfter = allCuts(spansAfter, cuesAfter);
    assert.deepEqual(cutsAfter, cuesAfter.map((c) => c.at), "every cut is still the measured line start");
    assert.deepEqual(sceneDataFor(after.spec).cues, cuesAfter.map((c) => c.at), "the renderer follows the edit");
    assert.notDeepEqual(cutsAfter, cutsBefore, "the cuts moved");

    // The span end and the last cut are in the same order as before: nothing
    // is left baked at the old second.
    assert.ok(cutsAfter[cutsAfter.length - 1] < (spansAfter[0]?.to ?? 0) - 0.5, "the last shot has room to land");
  } finally {
    rmSync(runDir(ID), { recursive: true, force: true });
    rmSync(join(process.cwd(), "output", `${ID}-voice`), { recursive: true, force: true });
    rmSync(join(process.cwd(), "public", "voice", ID), { recursive: true, force: true });
  }
});
