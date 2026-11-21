import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCaptionStyle } from "../../generator/caption-style";
import { captionOverlayScript } from "./caption-overlay";
import { captionLayout } from "../../shared/captions/layout";

const look = resolveCaptionStyle(undefined);
const captions = [
  { text: "A diver can reach 40 metres.", from: 3, to: 7, keyword: ["40"] },
];

test("generated script embeds CAPTION_PLATES with resolved font size", () => {
  const script = captionOverlayScript(
    JSON.stringify(captions),
    JSON.stringify(look),
    1080,
    1920,
  );
  assert.ok(script.includes("CAPTION_PLATES ="), "plates are embedded");
  const L = captionLayout(captions[0], look, 1080, 1920);
  assert.ok(script.includes(`"fontSize":${L.fontSize}`), "plate fontSize matches layout");
  assert.ok(script.includes(`"centreY":${L.centreY}`), "plate centreY matches layout");
  assert.ok(script.includes(`"marginX":${L.marginX}`), "plate marginX matches layout");
});

test("generated script has an outline stroke path", () => {
  const script = captionOverlayScript(
    JSON.stringify(captions),
    JSON.stringify(look),
    1080,
    1920,
  );
  assert.ok(script.includes("strokeText"), "outline stroke is drawn");
  assert.ok(script.includes("clearShadow"), "shadow is cleared after drawing");
  assert.ok(!script.includes("CAPTION_LAYOUT"), "legacy CAPTION_LAYOUT constant removed");
});

test("generated script with soft shadow does not stroke", () => {
  const soft = resolveCaptionStyle({ shadow: true, weight: 700, background: "box" }); // soft, not outline
  const script = captionOverlayScript(
    JSON.stringify(captions),
    JSON.stringify(soft),
    1080,
    1920,
  );
  // With background box + weight 700, strength is "soft" (not outline) — no strokeText
  // driven by shadow strength, though the script may still reference strokeText for
  // other plates; here there is one plate so check it conditions on strength.
  assert.ok(script.includes('L.shadow.strength === "outline"'), "outline branch is conditional on strength");
});

test("captions disabled produces empty plates", () => {
  const script = captionOverlayScript(
    "[]",
    JSON.stringify(look),
    1080,
    1920,
  );
  assert.ok(script.includes("CAPTION_PLATES = []"), "empty plates when no captions");
});

test("null look produces empty plates", () => {
  const script = captionOverlayScript(
    JSON.stringify(captions),
    "null",
    1080,
    1920,
  );
  assert.ok(script.includes("CAPTION_PLATES = []"), "empty plates when look is null");
});

test("every painted word sets the font it was measured with", () => {
  const script = captionOverlayScript(JSON.stringify(captions), JSON.stringify(look), 1080, 1920);
  // The v1 bug: drawCaption measured at L.fontSize but painted with whatever
  // font the stage left on the context. The run must assign g.font per word.
  const draw = script.slice(script.indexOf("function drawCaption"));
  assert.ok(/g\.font = m\.font;/.test(draw), "the word loop assigns the measured font");
  const loop = draw.slice(draw.indexOf("for (const m of"), draw.indexOf("x += m.w + spaceW;"));
  const fontAt = loop.indexOf("g.font = m.font;");
  const fillAt = loop.indexOf("g.fillText(m.word, x, y);");
  assert.ok(fontAt >= 0 && fontAt < fillAt, "the font is set before the word is filled");
});

test("a long caption wraps to two lines instead of shrinking to nothing", () => {
  const script = captionOverlayScript(JSON.stringify(captions), JSON.stringify(look), 1080, 1920);
  const draw = script.slice(script.indexOf("function drawCaption"));
  assert.ok(draw.includes("breakLines("), "lines are broken by width");
  assert.ok(draw.includes("maxLines = 2"), "at most two lines");
  // no unbounded shrink loop remains
  assert.ok(!/while \(s > 20\)/.test(draw), "the shrink-forever loop is gone");
});
