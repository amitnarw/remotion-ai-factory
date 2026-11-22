/**
 * scripts/lemo-clip.ts — encode a short silent clip from method C (lemo).
 *
 * This is the renderer gate: it proves the browser -> PNG -> ffmpeg chain
 * works for lemo before anyone renders a full film. The silent clip is all
 * lemo produces; audio is added by the shared spine.
 *
 * Usage:
 *   npx tsx scripts/lemo-clip.ts --demo --seconds 4 [--scale 0.5] [--workers 3]
 *   npx tsx scripts/lemo-clip.ts --run <id> [--seconds 6]
 *
 * Writes build/lemo-clip/<slug>.mp4 (silent) and prints frames + seconds.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lemoDataFor } from "../src/methods/lemo";
import { renderLemo } from "../src/methods/lemo/renderer";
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
  // Phase 4: force one medium or style so the clip proves that renderer.
  spec = lemoGateSpec({ style: arg("style"), medium: arg("medium") });
}

const data = lemoDataFor(spec);
const seconds = Math.max(1, Number(arg("seconds", "4")) || 4);
const scale = Number(arg("scale", "1")) || 1;
const workers = Number(arg("workers", "3")) || 3;
const slug = (
  arg("style") ??
  data.segments[0]?.style ??
  spec.title
)
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/(^-|-$)/g, "");

const out = join("build", "lemo-clip", `${slug}.mp4`);
for (const s of data.segments) {
  console.log(`[clip] ${s.from.toFixed(2)}-${s.to.toFixed(2)}s · ${s.medium} · ${s.style}`);
}

async function main() {
  const result = await renderLemo({
    data: { ...data, duration: seconds },
    workDir: join("build", "lemo-clip", "work"),
    out,
    scale,
    workers,
    log: (line: string) => console.log(line),
  });
  console.log(
    `[clip] ${result.frames} frames · ${result.width}x${result.height} · ${result.seconds.toFixed(1)} s render -> ${result.path}`,
  );
}

void main();
