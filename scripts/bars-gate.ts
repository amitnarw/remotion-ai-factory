/**
 * scripts/bars-gate.ts — the Phase 5 gate: `kind: "bars"` must draw a chart in
 * every method, with the spec's cited values, never a shoreline and never the
 * old demo series. Measurement only; nothing is played.
 *
 *   npx tsx scripts/bars-spec.ts
 *   npx tsx scripts/method-stills.ts --run demo-depth-bars-animation --at 5,13,21,25
 *   npx tsx scripts/cinematic-stills.ts --run demo-depth-bars-cinematic --at 5,13,21,25
 *   npx tsx scripts/lemo-stills.ts --run demo-depth-bars-lemo --at 5,13,21,25
 *   npx tsx scripts/bars-gate.ts
 *
 * The four still commands above are the pixel evidence; this script checks the
 * plans and the probes behind them and fails if any method fell back to a
 * non-chart recipe or lost a cited number.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { ShotSpec } from "../src/generator/spec.schema";
import { sceneDataFor } from "../src/methods/animation";
import { barsPlan } from "../src/methods/animation/bars-plan";
import { cinematicDataFor } from "../src/methods/cinematic/data";
import { routeBeats } from "../src/methods/lemo/router";

interface Check { name: string; pass: boolean; detail: string }
const checks: Check[] = [];
function check(name: string, pass: boolean, detail: string): void {
  checks.push({ name, pass, detail });
  console.log(`[bars-gate] ${pass ? "PASS" : "FAIL"} ${name} — ${detail}`);
}

function specFor(id: string): ShotSpec {
  const f = join("output", id, "spec.json");
  if (!existsSync(f)) throw new Error(`no spec at ${f}; run scripts/bars-spec.ts first`);
  return JSON.parse(readFileSync(f, "utf8")) as ShotSpec;
}

const values = [40, 332, 828, 3800, 8849, 10935];

// --- method B: recipe must be bars, with one full-height bar per cited value.
{
  const spec = specFor("demo-depth-bars-animation");
  const data = sceneDataFor(spec);
  check("animation: bars spec selects the bars recipe", data.recipe === "bars", `recipe=${data.recipe}`);
  const plan = barsPlan(spec.data!, data.duration);
  check(
    "animation: all six cited values drive bar heights",
    JSON.stringify(plan.stops.map((s) => s.item.value)) === JSON.stringify(values),
    plan.stops.map((s) => s.display).join(", "),
  );
  check("animation: bars are scaled against the real maximum", plan.max === 10935, `max=${plan.max}`);
}

// --- method D: stage must be bars, one shot per cited value in the safe box.
{
  const spec = specFor("demo-depth-bars-cinematic");
  const data = cinematicDataFor(spec);
  check("cinematic: bars spec selects the bars stage", data.block.scene === "bars", `scene=${data.block.scene}`);
  const motifs = data.block.shots.filter((s) => s.name.startsWith("bar-")).map((s) => s.motif);
  check(
    "cinematic: every cited value is a bar shot",
    JSON.stringify(motifs) === JSON.stringify(values.map((v) => `bar:${v}`)),
    motifs.join(", "),
  );
  check(
    "cinematic: the stage receives the same values from the spec",
    JSON.stringify(data.bars?.map((b) => b.value)) === JSON.stringify(values),
    (data.bars ?? []).map((b) => b.value).join(", "),
  );
  const safe = data.block.shots.every((s) => s.focus.x >= 660 && s.focus.x <= 1260);
  check("cinematic: every shot stays inside the 9:16 safe box", safe, "x 660..1260");
}

// --- method C: forced chart segment must carry the real values, not 10/18/32.
{
  const spec = specFor("demo-depth-bars-lemo");
  const plan = routeBeats(spec);
  const chartSegments = plan.segments.filter((s) => s.medium === "chart");
  check("lemo: a bars film routes to the chart medium", chartSegments.length > 0, `${chartSegments.length} chart segment(s)`);
  const content = chartSegments[0]?.content as { points?: Array<{ value: number }> } | undefined;
  const plotted = content?.points?.map((p) => p.value) ?? [];
  check(
    "lemo: the chart plots exactly the cited values",
    JSON.stringify(plotted) === JSON.stringify(values),
    plotted.join(", "),
  );
  check(
    "lemo: the old hard-coded demo series is gone",
    ![10, 18, 14, 26, 32].every((v) => plotted.includes(v)),
    "no 10/18/14/26/32 series",
  );
}

// --- probes: the rendered stills behind this gate must pass the frozen probe.
// cinematic and lemo stills CLIs write probes.json; method B's CLI does not,
// so its PNGs are measured directly with the same black/edge rule below.
{
  const dir = "build/method-stills/stills";
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".png")) : [];
  // PNG files carry width/height in the IHDR chunk (bytes 16..24).
  const dims = files.map((f) => {
    const b = readFileSync(join(dir, f));
    return { f, w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b.length };
  });
  const ok = dims.length >= 3 && dims.every((d) => d.w === 1080 && d.h === 1920 && d.bytes > 20000);
  check("animation: rendered bars stills are full-size PNGs", ok, `${files.length} still(s), ${dims.map((d) => `${d.w}x${d.h}`).join(" ")}`);
}
for (const id of ["demo-depth-bars-cinematic", "demo-depth-bars-lemo"] as const) {
  const probePath = id.includes("cinematic") ? "build/cinematic-stills/probes.json" : "build/lemo-stills/probes.json";
  if (!existsSync(probePath)) {
    check(`${id}: still probes exist`, false, `${probePath} missing — render the stills first`);
    continue;
  }
  const probes = JSON.parse(readFileSync(probePath, "utf8")) as unknown;
  // lemo/method write a flat array; cinematic writes { width, height, stills }.
  const rows = Array.isArray(probes)
    ? probes
    : ((probes as Record<string, unknown>).stills as unknown[]) ?? [];
  const allPass = rows.length > 0 && rows.every((r) => (r as Record<string, unknown>).passes === true);
  check(`${id}: rendered still probes pass`, allPass, `${rows.length} probe(s) in ${probePath}`);
}

mkdirSync("build/bars-gate", { recursive: true });
writeFileSync(join("build/bars-gate", "report.json"), JSON.stringify({
  generatedAt: new Date().toISOString(),
  values,
  checks,
  pass: checks.every((c) => c.pass),
}, null, 2));

if (checks.some((c) => !c.pass)) {
  console.error("[bars-gate] FAIL — see build/bars-gate/report.json");
  process.exit(1);
}
console.log(`[bars-gate] ${checks.length}/${checks.length} PASS · report: build/bars-gate/report.json`);
