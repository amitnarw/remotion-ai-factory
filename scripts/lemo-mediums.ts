/**
 * scripts/lemo-mediums.ts — the whole-medium gate for method C (lemo).
 *
 * Phase 4 gate: every medium that a usable style pack maps to must render,
 * pass the no-letterbox probe, and be deterministic. For each medium this
 * renders three stills twice at 1080x1920 and a 4 s clip twice, hashes the
 * PNG bytes and a decoded clip frame, and fails on any difference.
 *
 * Usage:
 *   npx tsx scripts/lemo-mediums.ts            # all mediums
 *   npx tsx scripts/lemo-mediums.ts --medium painting
 *
 * Writes build/lemo-mediums/report.json plus the two passes' files.
 * Pictures only: no audio is read or written.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lemoDataFor } from "../src/methods/lemo";
import { probePasses, renderLemo, stillsLemo } from "../src/methods/lemo/renderer";
import { LEMO_USABLE } from "../src/methods/lemo/packs";
import { FFMPEG } from "../src/generator/ffmpeg";
import { arg, lemoGateSpec, packForMedium } from "./lemo-demo";

const times = [1, 3, 5];
const seconds = 4;
const root = "build/lemo-mediums";

const only = arg("medium");
const mediums = [...new Set(LEMO_USABLE.map((p) => p.medium))]
  .filter((m) => !only || m === only)
  .sort();

/** 16 hex chars of a file's bytes: enough to catch drift, short enough to read. */
function hashFile(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
}

console.log(`[lemo-mediums] ${mediums.length} medium(s): ${mediums.join(", ")}`);

async function main() {
  const rows: Array<Record<string, unknown>> = [];
  let failures = 0;

  for (const medium of mediums) {
    const pack = packForMedium(medium);
    const spec = lemoGateSpec({ medium });
    const data = lemoDataFor(spec);

    // --- stills, two passes -------------------------------------------------
    const stillHashes: string[][] = [];
    let stillsOk = true;
    let probeLine = "";
    for (const pass of ["a", "b"]) {
      const workDir = join(root, `${medium}-${pass}`);
      rmSync(workDir, { recursive: true, force: true });
      mkdirSync(workDir, { recursive: true });
      const res = await stillsLemo({
        data,
        workDir,
        times,
        scale: 1,
        log: () => {},
      });
      stillHashes.push(res.files.map(hashFile));
      const passes = res.probes.map((p) => probePasses(p, res.width, res.height));
      if (pass === "a") {
        const p = res.probes[0]!;
        probeLine =
          `edge mean ${p.edgeMean.toFixed(1)}, ` +
          `${(p.edgeBlack * 100).toFixed(2)}% black, std ${p.frameStd.toFixed(1)}`;
      }
      if (!passes.every(Boolean)) stillsOk = false;
    }
    const stillsSame = stillHashes[0]!.every((h, i) => h === stillHashes[1]![i]);

    // --- clip, two passes, compare a decoded frame --------------------------
    const clipHashes: string[] = [];
    for (const pass of ["a", "b"]) {
      const dir = join(root, `${medium}-clip-${pass}`);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      const mp4 = join(dir, `${pack.slug}.mp4`);
      await renderLemo({
        data: { ...data, duration: seconds },
        workDir: join(dir, "work"),
        out: mp4,
        scale: 0.5,
        workers: 3,
        log: () => {},
      });
      const png = join(dir, "frame-2s.png");
      execFileSync(
        FFMPEG,
        ["-y", "-v", "error", "-ss", "2", "-i", mp4, "-frames:v", "1", png],
        { timeout: 120000 },
      );
      clipHashes.push(hashFile(png));
    }
    const clipSame = clipHashes[0] === clipHashes[1];

    const ok = stillsOk && stillsSame && clipSame;
    if (!ok) failures++;

    console.log(
      `[lemo-mediums] ${ok ? "PASS" : "FAIL"} ${medium} (${pack.slug}) · ` +
        `stills ${stillsSame ? "same" : "DRIFT"} · clip ${clipSame ? "same" : "DRIFT"} · ${probeLine}`,
    );

    rows.push({
      medium,
      style: pack.slug,
      width: data.width,
      height: data.height,
      stills: { times, hashes: stillHashes, deterministic: stillsSame, probesPass: stillsOk },
      clip: { seconds, frameAt: 2, hashes: clipHashes, deterministic: clipSame },
      pass: ok,
    });
  }

  const report = {
    at: new Date().toISOString().slice(0, 19),
    mediums: mediums.length,
    failures,
    pass: failures === 0,
    rows,
  };
  mkdirSync(root, { recursive: true });
  const reportPath = join(root, "report.json");
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(
    `[lemo-mediums] ${mediums.length - failures}/${mediums.length} mediums pass · report: ${reportPath}`,
  );
  if (failures > 0) process.exit(1);
}

void main();
