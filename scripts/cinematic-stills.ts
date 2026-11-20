/**
 * scripts/cinematic-stills.ts — the stills gate for method D (cinematic).
 *
 * Renders a handful of moments from a cinematic-method scene as PNGs, before
 * anyone pays for a full clip. Each still is probed for size and letterbox:
 * a 9:16 output shows a 607.5×1080 slice of the 1920×1080 art, never a bar.
 *
 * Usage:
 *   npx tsx scripts/cinematic-stills.ts --run <id> [--at 1,4,7] [--scale 0.5]
 *   npx tsx scripts/cinematic-stills.ts --demo    [--at 1,4,7] [--scale 0.5]
 *
 * Writes build/cinematic-stills/stills/*.png plus a probes.json sidecar.
 * Nothing is played, no audio is read.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cinematicDataFor } from "../src/methods/cinematic/data";
import { stillsCinematic, probePasses } from "../src/methods/cinematic/renderer";
import type { ShotSpec } from "../src/generator/spec.schema";
import { cinematicDemoSpec } from "../src/methods/cinematic/demo";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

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
  spec = cinematicDemoSpec();
}

const times = (arg("at") ?? "1,4,7").split(",").map(Number).filter((n) => Number.isFinite(n));
const scale = Number(arg("scale", "1")) || 1;

const data = cinematicDataFor(spec);
console.log(
  `[cinematic-stills] ${spec.title} · ${data.width}x${data.height} · ${data.duration.toFixed(2)}s · ` +
    `scale ${scale} · ${times.length} still(s)`,
);

async function main() {
  const workDir = "build/cinematic-stills";
  mkdirSync(workDir, { recursive: true });
  const result = await stillsCinematic({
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
    `[cinematic-stills] ${result.files.length} still(s) in ${workDir}/stills/ — ` +
      `all pass: ${allPass}. Probes: ${probesPath}`,
  );
  if (!allPass) {
    console.error("[cinematic-stills] GATE FAIL: a still failed the no-letterbox / picture probe");
    process.exit(1);
  }
}

void main();
