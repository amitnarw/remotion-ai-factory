import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LEMO_CATALOG, findStyle, isUsableStyle } from "./catalog";
import { buildScenePlan } from "./plan";
import { putLemoPlan } from "./plan-store";
import { routeBeats } from "./router";
import type { ShotSpec } from "../../generator/spec.schema";

type Beat = { id: string; from: number; to: number; say?: string; see?: string };

function makeSpec(
  beats: Beat[],
  settings: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): ShotSpec {
  return {
    id: "lemo-plan-test",
    title: "Lemo Plan Test",
    fps: 30,
    width: 1080,
    height: 1920,
    hook: { text: "Forty metres down" },
    settings: { format: "9:16", method: "lemo", quality: "final", ...settings },
    story: { characters: [], beats },
    scenes: [{ scene: "demo", from: 0, to: 12 }],
    ...extra,
  } as unknown as ShotSpec;
}

const THREE: Beat[] = [
  { id: "b1", from: 0, to: 4, say: "Forty metres down, the light begins to fade." },
  { id: "b2", from: 4, to: 8, say: "Revenue grew by eighteen percent." },
  { id: "b3", from: 8, to: 12, say: "The camera finds the cutaway." },
];

/** Figures, so a data medium is allowed to run (router.ts). */
const DATA = {
  kind: "bars",
  unit: "m",
  items: [
    { label: "Reef", value: 40 },
    { label: "Diver", value: 332 },
    { label: "Titanic", value: 3800 },
  ],
};

function planOf(spec: ShotSpec) {
  return buildScenePlan(spec, routeBeats(spec));
}

test("the plan is deterministic", () => {
  const a = planOf(makeSpec(THREE));
  const b = planOf(makeSpec(THREE));
  assert.deepEqual(a, b);
});

test("one row per beat, with the display-safe catalogue data", () => {
  const plan = planOf(makeSpec(THREE));
  assert.equal(plan.scenes.length, 3);
  assert.deepEqual(
    plan.scenes.map((s) => s.beatId),
    ["b1", "b2", "b3"],
  );
  for (const scene of plan.scenes) {
    assert.ok(isUsableStyle(scene.style));
    assert.equal(scene.name, findStyle(scene.style)?.name);
    assert.ok(scene.motion.length > 10);
    assert.ok(scene.reason.length > 5);
    assert.equal(scene.overridden, false);
    assert.equal(scene.folded, false);
  }
  assert.equal(plan.scenes[0]!.text, THREE[0]!.say);
  assert.equal(plan.forced, false);
  assert.equal(plan.overridesApplied, 0);
  assert.ok(plan.autoK >= plan.styleCount);
});

test("a beat override changes only that beat", () => {
  const base = planOf(makeSpec(THREE));
  const chosen = findStyle("risograph");
  assert.ok(chosen);
  const edited = planOf(
    makeSpec(THREE, { lemoPlan: [{ beatId: "b2", style: "risograph" }] }),
  );
  assert.equal(edited.scenes[1]!.style, "risograph");
  assert.equal(edited.scenes[1]!.medium, chosen.medium);
  assert.equal(edited.scenes[1]!.overridden, true);
  assert.equal(edited.overridesApplied, 1);
  assert.deepEqual(edited.scenes[0], base.scenes[0]);
  assert.deepEqual(edited.scenes[2], base.scenes[2]);
});

test("a medium-only override picks that medium's first usable style", () => {
  const plan = planOf(makeSpec(THREE, { lemoPlan: [{ beatId: "b1", medium: "chart" }] }, { data: DATA }));
  const expected = LEMO_CATALOG.groups.find((g) => g.medium === "chart")!.styles[0]!;
  assert.equal(plan.scenes[0]!.style, expected.slug);
  assert.equal(plan.scenes[0]!.medium, "chart");
});

test("an unknown beat is an error naming the beat", () => {
  assert.throws(
    () => planOf(makeSpec(THREE, { lemoPlan: [{ beatId: "nope", style: "risograph" }] })),
    /beat "nope"/,
  );
});

test("an unknown or unsupported style is an error that names only the slug", () => {
  for (const slug of ["no-such-style", "comic-history"]) {
    assert.throws(
      () => planOf(makeSpec(THREE, { lemoPlan: [{ beatId: "b1", style: slug }] })),
      (err: Error) => {
        assert.match(err.message, new RegExp(`"${slug}"`));
        // Never leak the pack's unsupported copy (legal rule).
        assert.doesNotMatch(err.message, /image generator|offline only/);
        return true;
      },
    );
  }
});

test("a style must belong to the medium it is paired with", () => {
  assert.throws(
    () => planOf(makeSpec(THREE, { lemoPlan: [{ beatId: "b2", medium: "chart", style: "risograph" }] })),
    /belongs to medium "print", not "chart"/,
  );
});

test("forced mode wins: overrides are ignored", () => {
  const plan = planOf(
    makeSpec(THREE, {
      lemoStyleMode: "forced",
      lemoStyle: "risograph",
      // Invalid on purpose: forced mode must not even look at it.
      lemoPlan: [{ beatId: "not-a-beat", style: "not-a-style" }],
    }),
  );
  assert.equal(plan.forced, true);
  assert.equal(plan.overridesApplied, 0);
  assert.ok(plan.scenes.every((s) => s.style === "risograph"));
});

test("explicit overrides may exceed K; K caps automatic variety only", () => {
  // 9 beats × 3 s = 27 s -> ceil(27/3) = 9, clamped to K = 8.
  const beats: Beat[] = Array.from({ length: 9 }, (_, i) => ({
    id: `b${i + 1}`,
    from: i * 3,
    to: (i + 1) * 3,
    say: `Beat ${i + 1}`,
  }));
  const styles = LEMO_CATALOG.groups.slice(0, 9).map((g) => g.styles[0]!);
  const plan = planOf(
    makeSpec(
      beats,
      { lemoPlan: beats.map((b, i) => ({ beatId: b.id, style: styles[i]!.slug })) },
      { data: DATA },
    ),
  );
  assert.equal(plan.autoK, 8);
  assert.equal(plan.styleCount, 9);
  assert.equal(plan.aboveAutoK, true);
  assert.deepEqual(
    plan.scenes.map((s) => s.style),
    styles.map((s) => s.slug),
  );
});

test("no story beats -> one whole-video row", () => {
  const plan = planOf(makeSpec([]));
  assert.equal(plan.scenes.length, 1);
  assert.equal(plan.scenes[0]!.beatId, "whole-video");
  assert.equal(plan.scenes[0]!.text, "Forty metres down");
  assert.ok(isUsableStyle(plan.scenes[0]!.style));
});

/* ------------------------------------------------------------------ */
/*  PUT /api/lemo/plan/:specId — the write path's validation           */
/* ------------------------------------------------------------------ */

/** A real spec.json in a temp dir; always cleaned up. */
function withSpecFile(fn: (file: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "lemo-plan-put-"));
  try {
    const file = join(dir, "spec.json");
    writeFileSync(file, JSON.stringify(makeSpec(THREE), null, 2));
    fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function assertRejectedUnchanged(file: string, body: unknown, pattern: RegExp): void {
  const before = readFileSync(file);
  const result = putLemoPlan(file, body);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 400);
    assert.match(result.error, pattern);
  }
  assert.deepEqual(readFileSync(file), before, "a rejected body must not touch spec.json");
}

test("PUT: an object instead of an array is 400 and writes nothing", () => {
  withSpecFile((file) => {
    assertRejectedUnchanged(file, { overrides: { beatId: "b1", style: "risograph" } }, /overrides/);
  });
});

test("PUT: a string instead of an array is 400 and writes nothing", () => {
  withSpecFile((file) => {
    assertRejectedUnchanged(file, { overrides: "b1" }, /overrides/);
  });
});

test("PUT: 33 overrides is 400 and writes nothing", () => {
  withSpecFile((file) => {
    const overrides = Array.from({ length: 33 }, () => ({ beatId: "b1", style: "risograph" }));
    assertRejectedUnchanged(file, { overrides }, /at most 32/);
  });
});

test("PUT: a non-string beatId is 400 and writes nothing", () => {
  withSpecFile((file) => {
    assertRejectedUnchanged(file, { overrides: [{ beatId: 42, style: "risograph" }] }, /text beatId/);
  });
});

test("PUT: an unknown style is 400, names only the slug, and writes nothing", () => {
  withSpecFile((file) => {
    assertRejectedUnchanged(file, { overrides: [{ beatId: "b1", style: "comic-history" }] }, /"comic-history"/);
  });
});

test("PUT: a valid body persists, the renderer reads it, and [] clears it", () => {
  withSpecFile((file) => {
    const saved = putLemoPlan(file, {
      overrides: [{ beatId: "b2", medium: "print", style: "risograph" }],
    });
    assert.equal(saved.ok, true);

    const afterSave = JSON.parse(readFileSync(file, "utf8")) as ShotSpec;
    assert.deepEqual(afterSave.settings?.lemoPlan, [
      { beatId: "b2", medium: "print", style: "risograph" },
    ]);
    assert.equal(routeBeats(afterSave).decisions[1]!.style, "risograph");

    const cleared = putLemoPlan(file, { overrides: [] });
    assert.equal(cleared.ok, true);
    const afterClear = JSON.parse(readFileSync(file, "utf8")) as ShotSpec;
    assert.equal(afterClear.settings?.lemoPlan, undefined);
    assert.ok(!("lemoPlan" in (afterClear.settings ?? {})));
    assert.notEqual(routeBeats(afterClear).decisions[1]!.style, "risograph");
  });
});
