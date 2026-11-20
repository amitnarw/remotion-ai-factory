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
  // Demo spec: 10 seconds, 9:16, method lemo.
  spec = {
    id: "lemo-demo",
    title: "Lemo Demo",
    fps: 30,
    width: 1080,
    height: 1920,
    settings: { format: "9:16", method: "lemo", quality: "final" },
    story: { characters: [], beats: [] },
    scenes: [{ scene: "demo", from: 0, to: 10 }],
  } as unknown as ShotSpec;
}

const data = lemoDataFor(spec);
const seconds = Math.max(1, Number(arg("seconds", "4")) || 4);
const scale = Number(arg("scale", "1")) || 1;
const workers = Number(arg("workers", "3")) || 3;
const slug = spec.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const out = join("build", "lemo-clip", `${slug}.mp4`);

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
