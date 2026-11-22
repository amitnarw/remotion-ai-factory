/**
 * scripts/lemo-stills.ts — the stills gate for method C (lemo).
 *
 * Renders a handful of moments from a lemo-method scene as PNGs, before
 * anyone pays for a full clip. Each still is probed for size and letterbox:
 * a 9:16 output shows a 607.5×1080 slice of the art, never a bar.
 *
 * Usage:
 *   npx tsx scripts/lemo-stills.ts --run <id> [--at 1,4,7] [--scale 0.5]
 *   npx tsx scripts/lemo-stills.ts --demo    [--at 1,4,7] [--scale 0.5]
 *
 * Writes build/lemo-stills/stills/*.png plus a probes.json sidecar.
 * Nothing is played, no audio is read.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lemoDataFor } from "../src/methods/lemo";
import { stillsLemo, probePasses } from "../src/methods/lemo/renderer";
import type { ShotSpec } from "../src/generator/spec.schema";
import { arg, lemoGateSpec } from "./lemo-demo";

const run = arg("run");
let spec: ShotSpec;
if (run) {
  const file = join("output", run, "spec.json");
  if (!existsSync(file)) {
    console.error(`no spec at ${file}`);
    process.exit(1);
  }
  spec = JSON.parse(readFileSync(file, "utf8")) as ShotSpec;
} else {
  // Phase 4: one medium at a time. --medium <id> picks its canonical pack;
  // --style <slug> forces an exact style (useful for a single-pack check).
  spec = lemoGateSpec({ style: arg("style"), medium: arg("medium") });
}

const times = (arg("at") ?? "1,3,5").split(",").map(Number).filter((n) => Number.isFinite(n));
const scale = Number(arg("scale", "1")) || 1;

const data = lemoDataFor(spec);
for (const s of data.segments) {
  console.log(`[lemo-stills] ${s.from.toFixed(2)}-${s.to.toFixed(2)}s · ${s.medium} · ${s.style}`);
}
console.log(
  `[lemo-stills] ${spec.title} · ${data.width}x${data.height} · ${data.duration.toFixed(2)}s · ` +
    `scale ${scale} · ${times.length} still(s)`,
);

async function main() {
  const workDir = "build/lemo-stills";
  mkdirSync(workDir, { recursive: true });
  const result = await stillsLemo({
    data,
    workDir,
    times,
    scale,
    log: (line: string) => console.log(line),
  });

  const pass = result.probes.map((p) => probePasses(p, result.width, result.height));
  const probesPath = join(workDir, "probes.json");
  writeFileSync(
    probesPath,
    JSON.stringify(
      result.probes.map((p, i) => ({
        time: times[i] ?? 0,
        file: result.files[i],
        width: p.width,
        height: p.height,
        passes: probePasses(p, result.width, result.height),
        edgeMean: Number(p.edgeMean.toFixed(1)),
        edgeBlack: Number((p.edgeBlack * 100).toFixed(2)),
        frameStd: Number(p.frameStd.toFixed(1)),
      })),
      null,
      2,
    ),
  );

  const allPass = pass.every(Boolean);
  console.log(
    `[lemo-stills] ${result.files.length} still(s) in ${workDir}/stills/ — ` +
      `all pass: ${allPass}. Probes: ${probesPath}`,
  );
  if (!allPass) {
    console.error("[lemo-stills] GATE FAIL: a still failed the no-letterbox / picture probe");
    process.exit(1);
  }
}

void main();
