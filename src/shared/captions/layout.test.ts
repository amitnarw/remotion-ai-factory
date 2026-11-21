import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCaptionStyle } from "../../generator/caption-style";
import { captionLayout, easeOutBack, markKeywords, type SceneCaption } from "./layout";

const baseLook = resolveCaptionStyle(undefined); // "bar" preset on 1080-wide design

function caption(text: string, from: number, to: number, keyword?: string[], style?: "bold" | "serif-italic"): SceneCaption {
  return { text, from, to, keyword, style };
}

test("easeOutBack overshoots then settles at 1", () => {
  assert.ok(Math.abs(easeOutBack(0)) < 1e-10);
  assert.ok(Math.abs(easeOutBack(1) - 1) < 1e-10);
  assert.ok(easeOutBack(0.5) > 1);
});

test("markKeywords matches case-insensitively and strips punctuation", () => {
  const r = markKeywords("Hello, world!", ["world"]);
  assert.equal(r.length, 2);
  assert.equal(r[0].hit, false);
  assert.equal(r[1].hit, true);

  const r2 = markKeywords("Testing 123", ["test"]);
  assert.equal(r2[0].hit, true); // substring match after stripping non-alnum

  const r3 = markKeywords("hello", ["hello there"]);
  assert.equal(r3[0].hit, false); // multi-word key cannot match a single word
});

test("1080x1920 default bar layout", () => {
  const L = captionLayout(caption("A diver can reach 40 metres.", 3, 7, ["40"]), baseLook, 1080, 1920);
  assert.equal(L.width, 1080);
  assert.equal(L.height, 1920);
  assert.equal(L.scale, 1.84);
  assert.equal(L.fontSize, 69.92);
  assert.ok(Math.abs(L.lineHeight - 1.2 * 69.92) < 1e-9);
  assert.ok(Math.abs(L.centreY - 1257.6) < 1e-9); // 65.5% of 1920
  assert.equal(L.marginX, 192.24); // 17.8% of 1080
  assert.equal(L.family, "'Playfair Display', Georgia, serif");
  assert.equal(L.weight, 400);
  assert.equal(L.italic, true);
  assert.equal(L.uppercase, false);
  assert.equal(L.text, "A diver can reach 40 metres.");
  assert.equal(L.color, "#ffffff");
  assert.equal(L.highlight, "#d4af37");
  assert.deepEqual(L.shadow, { strength: "soft", px: 1.84 });
  assert.equal(L.background, null);
  assert.equal(L.animation, "fade");
  assert.equal(L.sub, null);
});

test("1920x1080 landscape layout", () => {
  const L = captionLayout(caption("x", 0, 1), baseLook, 1920, 1080);
  assert.equal(L.scale, 1.3);
  assert.equal(L.fontSize, 49.4);
  assert.equal(L.centreY, 799.2); // 74% of 1080
  assert.equal(L.marginX, 96); // 5% of 1920
});

test("1080x1350 portrait layout", () => {
  const L = captionLayout(caption("x", 0, 1), baseLook, 1080, 1350);
  assert.equal(L.scale, 1.84);
  assert.equal(L.fontSize, 69.92);
  assert.equal(L.centreY, 884.25); // 65.5% of 1350
});

test("serif-italic override forces weight 400, italic, serif family", () => {
  const shorts = resolveCaptionStyle({ preset: "shorts" }); // weight 800, inter
  const L = captionLayout(caption("x", 0, 1, [], "serif-italic"), shorts, 1080, 1920);
  assert.equal(L.weight, 400);
  assert.equal(L.italic, true);
  assert.equal(L.uppercase, false);
  assert.equal(L.family, "Georgia, 'Times New Roman', serif");
});

test("shadow: bold + no background -> outline", () => {
  const bold = resolveCaptionStyle({ preset: "shorts", shadow: true, background: "none" });
  const L = captionLayout(caption("x", 0, 1), bold, 1080, 1920);
  assert.deepEqual(L.shadow, { strength: "outline", px: 1.84 });
});

test("shadow: shadow false -> null", () => {
  const noShadow = resolveCaptionStyle({ shadow: false });
  const L = captionLayout(caption("x", 0, 1), noShadow, 1080, 1920);
  assert.equal(L.shadow, null);
});

test("background: box -> fill, radius, padding", () => {
  const box = resolveCaptionStyle({ preset: "clean" }); // background box, opacity 0.55
  const L = captionLayout(caption("x", 0, 1), box, 1080, 1920);
  assert.equal(L.background!.fill, "rgba(0, 0, 0, 0.55)");
  assert.equal(L.background!.radius, 12 * 1.84);
  assert.equal(L.background!.padX, 24 * 1.84);
  assert.equal(L.background!.padY, 10 * 1.84);
});

test("sub line metrics", () => {
  const withSub = captionLayout({ text: "x", sub: "Mean", from: 0, to: 1 } as SceneCaption, baseLook, 1080, 1920);
  assert.equal(withSub.sub!.size, 20 * 1.84);
  assert.equal(withSub.sub!.gap, 8 * 1.84);
  assert.equal(withSub.sub!.opacity, 0.85);
  assert.equal(withSub.sub!.letterSpacing, 0.3);
  assert.equal(withSub.sub!.weight, 600);
});
