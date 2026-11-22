import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LEMO_CATALOG,
  LEMO_MEDIUMS,
  findStyle,
  isUsableStyle,
  mediumLabel,
  resolveStyleParam,
  stylesForMedium,
} from "./catalog";
import { LEMO_USABLE } from "./packs";

test("the catalogue lists exactly the 96 usable packs, on ten mediums", () => {
  assert.equal(LEMO_CATALOG.counts.styles, 96);
  assert.equal(LEMO_CATALOG.counts.mediums, 10);
  assert.equal(LEMO_CATALOG.styles.length, LEMO_USABLE.length);
  assert.deepEqual(
    LEMO_CATALOG.groups.map((g) => g.medium),
    [...LEMO_MEDIUMS],
  );
});

test("per-medium counts add up to 96 and match the group shelves", () => {
  const sum = Object.values(LEMO_CATALOG.counts.byMedium).reduce((a, b) => a + b, 0);
  assert.equal(sum, 96);
  for (const group of LEMO_CATALOG.groups) {
    assert.equal(group.styles.length, LEMO_CATALOG.counts.byMedium[group.medium]);
    assert.equal(stylesForMedium(group.medium).length, group.styles.length);
  }
});

test("slugs are unique and every style is usable and on its group's medium", () => {
  const slugs = LEMO_CATALOG.styles.map((s) => s.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const group of LEMO_CATALOG.groups) {
    for (const style of group.styles) {
      assert.equal(style.medium, group.medium);
      assert.equal(style.supported, true);
      assert.equal(isUsableStyle(style.slug), true);
    }
  }
});

test("a style exposes display-safe metadata only", () => {
  const style = findStyle("risograph");
  assert.ok(style);
  assert.deepEqual(Object.keys(style).sort(), [
    "category",
    "medium",
    "name",
    "slug",
    "supported",
  ]);
  assert.equal(style.name, "Risograph Print");
  assert.equal(style.medium, "print");
  // The three image-generator packs are never browsable.
  assert.equal(findStyle("comic-history"), undefined);
  assert.equal(isUsableStyle("comic-history"), false);
});

test("medium labels fall back to the id rather than inventing copy", () => {
  assert.equal(mediumLabel("chart"), "Charts & Data");
  assert.equal(mediumLabel("not-a-medium"), "not-a-medium");
});

test("route validation rejects traversal and names only the slug", () => {
  const traversal = resolveStyleParam("../secret");
  assert.equal(traversal.ok, false);
  if (!traversal.ok) {
    assert.equal(traversal.status, 400);
    assert.match(traversal.error, /\.\.\/secret/);
  }
  const dotted = resolveStyleParam("risograph.png");
  assert.equal(dotted.ok, false);
  if (!dotted.ok) assert.equal(dotted.status, 400);
});

test("route validation: unknown and unsupported slugs are 404", () => {
  for (const slug of ["no-such-style", "comic-history"]) {
    const result = resolveStyleParam(slug);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 404);
      assert.match(result.error, new RegExp(`"${slug}"`));
      // The error must not leak unsupported copy from the pack.
      assert.doesNotMatch(result.error, /image generator|offline only/);
    }
  }
});

test("route validation: a usable slug resolves to its display-safe style", () => {
  const result = resolveStyleParam("risograph");
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.style.name, "Risograph Print");
});
