/**
 * scripts/cinematic-stills.ts — the stills gate for method D (cinematic).
 *
 * Renders a handful of moments from a cinematic film as PNGs, before anyone
 * pays for a full clip. Each still is probed for its exact pixel size and for
 * letterbox bars: a 9:16 output shows a 607.5×1080 slice of the 1920×1080 art,
 * never a bar. The SHA-256 of every file is printed so determinism is a diff,
 * not an opinion.
 *
 * Usage:
 *   npx tsx scripts/cinematic-stills.ts [--demo] [--at 1,4,7] [--scale 1]
 *   npx tsx scripts/cinematic-stills.ts --run <id> [--width 1920 --height 1080]
 *
 * Flags: --out <dir> (default build/cinematic-stills), --width/--height/--fps,
 * --from/--to (clip window, unused by stills), --scale, --workers, --run.
 * Writes <out>/stills/*.png + <out>/probes.json. Nothing is played, no audio is read.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cinematicDataFor } from "../src/methods/cinematic/data";
import { cinematicDemoSpec } from "../src/methods/cinematic/demo";
import { probePasses, stillsCinematic } from "../src/methods/cinematic/renderer";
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
  spec = cinematicDemoSpec();
}

const width = Number(arg("width", String(spec.width))) || spec.width;
const height = Number(arg("height", String(spec.height))) || spec.height;
const fps = Number(arg("fps", String(spec.fps))) || spec.fps;
const scale = Number(arg("scale", "1")) || 1;
const outDir = arg("out") ?? "build/cinematic-stills";

const data = cinematicDataFor({ ...spec, width, height, fps });
const defaultTimes = data.block.shots.map((s) => Number(((s.from + s.to) / 2).toFixed(2)));
const times = (arg("at") ?? defaultTimes.join(","))
  .split(",")
  .map(Number)
  .filter((n) => Number.isFinite(n) && n >= 0);

const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

console.log(
  `[cinematic-stills] ${spec.title} · ${data.width}x${data.height} · ${data.duration.toFixed(2)}s · ` +
    `scale ${scale} · ${times.length} still(s)`,
);

async function main() {
  mkdirSync(outDir, { recursive: true });
  const result = await stillsCinematic({
    data,
    workDir: outDir,
    times,
    scale,
    log: (line: string) => console.log(line),
  });

  const rows = result.probes.map((p, i) => {
    const passes = probePasses(p, result.width, result.height);
    return {
      time: times[i] ?? 0,
      file: result.files[i],
      width: p.width,
      height: p.height,
      passes,
      edgeMean: Number(p.edgeMean.toFixed(1)),
      edgeBlackPercent: Number((p.edgeBlack * 100).toFixed(2)),
      sidesBlackPercent: {
        top: Number((p.sides.top * 100).toFixed(2)),
        right: Number((p.sides.right * 100).toFixed(2)),
        bottom: Number((p.sides.bottom * 100).toFixed(2)),
        left: Number((p.sides.left * 100).toFixed(2)),
      },
      frameStd: Number(p.frameStd.toFixed(1)),
      sha256: sha(result.files[i]),
    };
  });
  const probesPath = join(outDir, "probes.json");
  writeFileSync(probesPath, JSON.stringify({ width: result.width, height: result.height, stills: rows }, null, 2));

  for (const r of rows) {
    console.log(
      `[cinematic-stills] ${r.width}x${r.height} t=${r.time.toFixed(2)}s ` +
        `edge ${r.edgeMean} black ${r.edgeBlackPercent}% std ${r.frameStd} ` +
        `${r.passes ? "PASS" : "FAIL"} sha256 ${r.sha256.slice(0, 16)}…`,
    );
  }
  const allPass = rows.every((r) => r.passes);
  console.log(
    `[cinematic-stills] ${rows.length} still(s) in ${join(outDir, "stills")} — all pass: ${allPass}. Probes: ${probesPath}`,
  );
  if (!allPass) {
    console.error("[cinematic-stills] GATE FAIL: a still failed the size / no-letterbox / picture probe");
    process.exit(1);
  }
}

void main();
