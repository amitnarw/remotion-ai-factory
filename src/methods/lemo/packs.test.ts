import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LEMO_PACKS,
  LEMO_USABLE,
  LEMO_UNSUPPORTED,
  findPack,
  validatePacks,
} from "./packs";

test("99 packs ingested from lemo-opuscar", () => {
  assert.equal(LEMO_PACKS.length, 99);
});

test("96 usable, 3 unsupported (image generator)", () => {
  assert.equal(LEMO_USABLE.length, 96);
  assert.equal(LEMO_UNSUPPORTED.length, 3);
  assert.deepEqual(
    LEMO_UNSUPPORTED.map((p) => p.slug).sort(),
    ["comic-history", "manga-panels", "text-flash-cuts"],
  );
});

test("every usable pack has no unsupported reason", () => {
  for (const p of LEMO_USABLE) {
    assert.equal(p.supported, true);
    assert.equal(p.unsupportedReason, undefined);
  }
});

test("every unsupported pack needs image generation", () => {
  for (const p of LEMO_UNSUPPORTED) {
    assert.equal(p.supported, false);
    assert.equal(p.needsImageGen, true);
    assert.ok(p.unsupportedReason);
  }
});

test("findPack returns the right pack", () => {
  const r = findPack("risograph");
  assert.ok(r);
  assert.equal(r.slug, "risograph");
  assert.equal(r.supported, true);
  assert.equal(findPack("does-not-exist"), undefined);
});

test("validatePacks passes", () => {
  const v = validatePacks();
  assert.equal(v.ok, true, `pack validation problems: ${v.problems.join(", ")}`);
});
