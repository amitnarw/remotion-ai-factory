import { test } from "node:test";
import assert from "node:assert/strict";
import { LEMO_PACKS, LEMO_USABLE } from "./packs";
import { MEDIUMS } from "./renderer";
import "./index";

/**
 * esbuild's keepNames wraps any function declared inside a draw with
 * __name(...), which does not exist in scene.js. A draw may therefore contain
 * no function declaration, function expression or arrow of its own. The
 * wrapper is visible in Function.toString(), so the gate is mechanical.
 */
test("every medium draw inlines cleanly (no local functions, no __name)", () => {
  for (const m of Object.values(MEDIUMS)) {
    const src = m.draw.toString();
    assert.ok(!src.includes("__name"), `${m.id} inlines a local function (__name)`);
    assert.ok(!src.includes("=>"), `${m.id} inlines an arrow function`);
  }
});

/**
 * Duration is part of the draw contract, not a scene global: the renderer
 * passes the segment's own length so entrance, hold and exit fit every beat.
 * A draw that drops the parameter would silently fall back to a fixed hold.
 */
test("every medium draws with the segment duration as its 7th argument", () => {
  for (const m of Object.values(MEDIUMS)) {
    assert.equal(m.draw.length, 7, `${m.id} does not accept the segment duration`);
  }
});

test("the library is still 99 packs over 10 mediums, 96 usable", () => {
  assert.equal(LEMO_PACKS.length, 99);
  assert.equal(LEMO_USABLE.length, 96);
  assert.deepEqual(
    [...new Set(LEMO_PACKS.map((p) => p.medium))].sort(),
    [
      "3d-object",
      "chart",
      "diagram",
      "document",
      "film-stock",
      "light-abstract",
      "painting",
      "print",
      "sketch",
      "type-only",
    ],
  );
});

