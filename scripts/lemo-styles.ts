/**
 * scripts/lemo-styles.ts — render the browse sheet's assets.
 *
 * One 540×960 still per usable lemo pack (rendered at 1080×1920, then
 * downscaled so fixed-pixel canvas type keeps its intended size), plus an
 * optional 2 s 540×960 loop for the tile preview.
 *
 * The full 96-pack run is an integration step, not a smoke test:
 *
 *   npx tsx scripts/lemo-styles.ts                 # one style per medium (smoke)
 *   npx tsx scripts/lemo-styles.ts --medium chart  # one medium's shelf
 *   npx tsx scripts/lemo-styles.ts --slug risograph,watercolor
 *   npx tsx scripts/lemo-styles.ts --all           # the 96 usable packs
 *   npx tsx scripts/lemo-styles.ts --all --loop    # also 2 s clips
 *   flags: --force (re-render), --workers <n>, --limit <n>
 *
 * Output: build/lemo-styles/stills/<slug>.png, optional loops/<slug>.mp4,
 * and an incremental manifest.json (slug, medium, name, path, mtime, size).
 * Nothing here plays audio, calls a model or renders a full film.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import {
  LEMO_CATALOG,
  findStyle,
  mediumLabel,
  stylesForMedium,
  type LemoStyleInfo,
} from "../src/methods/lemo/catalog";
import { renderLemo, stillsLemo, probePasses } from "../src/methods/lemo/renderer";
import {
  STYLE_LOOP_DIR,
  STYLE_MANIFEST_PATH,
  STYLE_PREVIEW,
  STYLE_PREVIEW_ROOT,
  STYLE_STILL_DIR,
  STYLE_WORK_DIR,
  stylePreviewData,
  type StyleManifest,
} from "../src/methods/lemo/preview";
import { arg } from "./lemo-demo";

// Register every medium renderer. The script never renders a film; this import
// exists only so buildSceneJs can find the draw functions for each medium.
import "../src/methods/lemo";

/**
 * A full ffmpeg. The Remotion compositor build can decode/scale stills, but
 * the renderer's comment warns it is stripped for encoding — so prefer a real
 * install, and fall back to the bundled binary only for the scale step.
 */
const FFMPEG_CANDIDATES = [
  process.env.LEMO_FFMPEG,
  process.env.FFMPEG_PATH,
  "C:\\Users\\Narwal\\AppData\\Local\\Programs\\Open Design\\resources\\app\\node_modules\\@ffmpeg-installer\\win32-x64\\ffmpeg.exe",
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
  "/usr/bin/ffmpeg",
  join(process.cwd(), "node_modules", "@remotion", `compositor-${process.platform === "win32" ? "win32-x64-msvc" : `${process.platform}-${process.arch}`}`, process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"),
].filter(Boolean) as string[];

const FFMPEG = FFMPEG_CANDIDATES.find((p) => p === "ffmpeg" || existsSync(p)) ?? "ffmpeg";

function runFfmpeg(args: string[], what: string): void {
  const r = spawnSync(FFMPEG, args, { encoding: "utf8" });
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  if (r.status !== 0) {
    throw new Error(`${what}: ffmpeg exited ${r.status}\n${(r.stderr ?? "").slice(-1200)}`);
  }
}

function stemOf(slug: string): string {
  return `${STYLE_STILL_DIR}/${slug}.png`;
}

function loopOf(slug: string): string {
  return `${STYLE_LOOP_DIR}/${slug}.mp4`;
}

/** Downscale a rendered PNG to the sheet size. */
function downscaleStill(src: string, slug: string): string {
  const out = stemOf(slug);
  mkdirSync(dirname(out), { recursive: true });
  runFfmpeg(
    [
      "-y", "-loglevel", "error",
      "-i", src,
      "-vf", `scale=${STYLE_PREVIEW.width}:${STYLE_PREVIEW.height}:flags=lanczos`,
      "-frames:v", "1",
      out,
    ],
    `downscale ${slug}`,
  );
  return out;
}

/** Downscale a 2 s native clip to the sheet size. */
function downscaleLoop(src: string, slug: string): string {
  const out = loopOf(slug);
  mkdirSync(dirname(out), { recursive: true });
  runFfmpeg(
    [
      "-y", "-loglevel", "error",
      "-i", src,
      "-vf", `scale=${STYLE_PREVIEW.width}:${STYLE_PREVIEW.height}:flags=lanczos`,
      "-c:v", "libx264", "-preset", "medium", "-crf", "20",
      "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart",
      out,
    ],
    `downscale loop ${slug}`,
  );
  return out;
}

function fileStats(path: string): { mtime: string; size: number } {
  const s = statSync(path);
  return { mtime: s.mtime.toISOString(), size: s.size };
}

function readManifest(): StyleManifest | null {
  if (!existsSync(STYLE_MANIFEST_PATH)) return null;
  try {
    const parsed = JSON.parse(readFileSync(STYLE_MANIFEST_PATH, "utf8")) as StyleManifest;
    if (parsed?.version !== 1 || !Array.isArray(parsed.styles)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Resolve the requested packs without ever naming pack copy in an error. */
function selectTargets(): { targets: LemoStyleInfo[]; why: string } {
  const slugArg = arg("slug");
  const mediumArg = arg("medium");
  const all = process.argv.includes("--all");

  if (slugArg) {
    const slugs = slugArg.split(",").map((s) => s.trim()).filter(Boolean);
    const targets: LemoStyleInfo[] = [];
    for (const slug of slugs) {
      const style = findStyle(slug);
      if (!style) {
        throw new Error(`unknown or unavailable style "${slug}" - see the catalogue for usable ids`);
      }
      targets.push(style);
    }
    return { targets, why: `--slug (${targets.length})` };
  }

  if (mediumArg) {
    const targets = stylesForMedium(mediumArg);
    if (targets.length === 0) {
      const mediums = LEMO_CATALOG.groups.map((g) => g.medium).join(", ");
      throw new Error(`unknown medium "${mediumArg}" - usable mediums: ${mediums}`);
    }
    return { targets, why: `--medium ${mediumArg} (${targets.length})` };
  }

  if (all) return { targets: LEMO_CATALOG.styles, why: "--all (96)" };

  // Default: the smoke selection. One style per medium exercises every
  // renderer without paying for the full sheet.
  const targets = LEMO_CATALOG.groups.map((g) => g.styles[0]).filter(Boolean);
  return { targets, why: `smoke: one per medium (${targets.length}); pass --all for the full 96` };
}

/** Run `worker` over `items` with at most `workers` in flight. */
async function pool<T>(items: T[], workers: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(workers, items.length)) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      await worker(items[i]!);
    }
  });
  await Promise.all(lanes);
}

async function main(): Promise<void> {
  const { targets, why } = selectTargets();
  const force = process.argv.includes("--force");
  const wantLoops = process.argv.includes("--loop");
  const workers = Math.max(1, Math.min(Number(arg("workers", "2")) || 2, 8));
  const limit = Number(arg("limit", "0")) || 0;
  const selected = limit > 0 ? targets.slice(0, limit) : targets;

  mkdirSync(STYLE_PREVIEW_ROOT, { recursive: true });
  mkdirSync(STYLE_STILL_DIR, { recursive: true });
  if (wantLoops) mkdirSync(STYLE_LOOP_DIR, { recursive: true });

  const previous = readManifest();
  const manifest: StyleManifest = {
    version: 1,
    width: STYLE_PREVIEW.width,
    height: STYLE_PREVIEW.height,
    generatedAt: new Date().toISOString(),
    styles: previous?.styles ?? [],
    loops: previous?.loops ?? {},
  };
  const styles = new Map(manifest.styles.map((s) => [s.slug, s]));

  console.log(
    `[lemo-styles] ${selected.length} style(s) from ${why} · ${STYLE_PREVIEW.width}x${STYLE_PREVIEW.height} · ` +
      `${workers} worker(s)${wantLoops ? " · loops" : ""}${force ? " · force" : ""}`,
  );

  let done = 0;
  const failures: string[] = [];

  await pool(selected, workers, async (style) => {
    const label = `[${++done}/${selected.length}] ${style.slug} (${mediumLabel(style.medium)})`;
    const workDir = `${STYLE_WORK_DIR}/${style.slug}`;
    try {
      if (!force && existsSync(stemOf(style.slug))) {
        console.log(`${label} · still exists, skip`);
      } else {
        const data = stylePreviewData(style, { seconds: Math.max(STYLE_PREVIEW.seconds, STYLE_PREVIEW.stillAt + 0.5) });
        const result = await stillsLemo({
          data,
          workDir,
          times: [STYLE_PREVIEW.stillAt],
          scale: 1,
          log: (line) => console.log(`${label} · ${line}`),
        });
        const probe = result.probes[0];
        const native = result.files[0];
        if (!probe || !native) throw new Error("renderer returned no still");
        if (!probePasses(probe, result.width, result.height)) {
          throw new Error(
            `gate fail: ${probe.width}x${probe.height} edgeMean ${probe.edgeMean.toFixed(1)} ` +
              `edgeBlack ${(probe.edgeBlack * 100).toFixed(2)}% frameStd ${probe.frameStd.toFixed(1)}`,
          );
        }
        const out = downscaleStill(native, style.slug);
        styles.set(style.slug, {
          slug: style.slug,
          medium: style.medium,
          name: style.name,
          still: out,
          ...fileStats(out),
        });
        console.log(`${label} · still -> ${out}`);
      }

      if (wantLoops && (force || !existsSync(loopOf(style.slug)))) {
        const native = `${workDir}/loop-native.mp4`;
        await renderLemo({
          data: stylePreviewData(style, { seconds: STYLE_PREVIEW.loopSeconds }),
          workDir: `${workDir}/loop`,
          out: native,
          scale: 1,
          workers: 2,
          log: (line) => console.log(`${label} · ${line}`),
        });
        const out = downscaleLoop(native, style.slug);
        manifest.loops[style.slug] = { slug: style.slug, loop: out, ...fileStats(out) };
        console.log(`${label} · loop -> ${out}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failures.push(`${style.slug}: ${message}`);
      console.error(`${label} · FAILED: ${message}`);
    }
  });

  // Keep only entries whose files still exist, so a cleaned build/
  // never leaves a manifest pointing at missing assets.
  manifest.styles = [...styles.values()]
    .filter((s) => existsSync(s.still))
    .sort((a, b) => a.medium.localeCompare(b.medium) || a.slug.localeCompare(b.slug));
  manifest.loops = Object.fromEntries(
    Object.entries(manifest.loops).filter(([, l]) => existsSync(l.loop)),
  );
  manifest.generatedAt = new Date().toISOString();
  mkdirSync(dirname(STYLE_MANIFEST_PATH), { recursive: true });
  writeFileSync(STYLE_MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);

  const stillCount = manifest.styles.length;
  const loopCount = Object.keys(manifest.loops).length;
  console.log(
    `[lemo-styles] ${stillCount} still(s), ${loopCount} loop(s). Manifest: ${resolve(STYLE_MANIFEST_PATH)}`,
  );
  if (failures.length > 0) {
    console.error(`[lemo-styles] ${failures.length} failure(s):`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
}

void main().catch((err) => {
  console.error(`[lemo-styles] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
