/**
 * The story look: the sentence the writer, the script reader and the director
 * use for "what the camera sees". Factory keeps the text of before; the other
 * three methods stop claiming a low-poly 3D world they do not draw.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadChannel } from "../ai/channels";
import { writerSystem } from "./writer";
import { readerSeeRule, seeRule, storyLook } from "./story-look";

const FACTORY_SEES =
  "filmable in a stylised low-poly 3D world: a city street, space with planets, the ocean, countryside, a forest, a river, a room";

test("factory (and an absent method) keeps the exact sentence of before", () => {
  assert.equal(storyLook(undefined).sees, FACTORY_SEES);
  assert.equal(storyLook("factory").sees, FACTORY_SEES);
  assert.equal(
    storyLook(undefined).director,
    `You are the film director of short "what if" videos made in a stylised low-poly 3D world.`,
  );
  assert.equal(seeRule(undefined), `"see" is what the camera shows, ${FACTORY_SEES}. At most 20 words.`);
  assert.ok(writerSystem(loadChannel()).includes(FACTORY_SEES), "the default writer prompt is unchanged");
});

test("every non-factory method stops asking for a low-poly world", () => {
  for (const method of ["animation", "lemo", "cinematic"] as const) {
    const look = storyLook(method);
    assert.doesNotMatch(look.sees, /low-poly|3D world/, method);
    assert.ok(look.sees.length > 30, `${method} has a real look sentence`);
    assert.doesNotMatch(writerSystem(loadChannel(), method), /low-poly/, `${method} writer prompt`);
    assert.doesNotMatch(readerSeeRule(method), /low-poly/, `${method} reader prompt`);
  }
});

test("each method's look is distinct", () => {
  const sees = new Set(["factory", "animation", "lemo", "cinematic"].map((m) => storyLook(m as never).sees));
  assert.equal(sees.size, 4);
});
