/**
 * scripts/cinematic-clip.ts — encode a short silent clip from method D.
 *
 * This is the renderer gate, not a product path: it proves the browser ->
 * canvas -> ffmpeg -> MP4 chain on this machine before anyone renders a full
 * cinematic film. The clip is silent by design; the shared spine adds sound.
 *
 * Usage:
 *   npx tsx scripts/cinematic-clip.ts [--demo] [--to 4]
 *   npx tsx scripts/cinematic-clip.ts --run <id> --width 1920 --height 1080 --to 4
 *
 * Flags: --out <file>, --width/--height/--fps, --from/--to (seconds),
 * --scale, --workers, --run. Writes an H.264 MP4 and verifies its stream.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cinematicDataFor } from "../src/methods/cinematic/data";
import { cinematicDemoSpec } from "../src/methods/cinematic/demo";
import { ffmpegBin, renderCinematic } from "../src/methods/cinematic/renderer";
import type { ShotSpec } from "../src/generator/spec.schema";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}

/** Run ffmpeg and return stderr (ffmpeg reports everything useful there). */
function capture(args: string[]): Promise<string> {
  return new Promise((ok, fail) => {
    const p = spawn(ffmpegBin(), args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => {
      err += String(d);
    });
    p.on("close", () => ok(err));
    p.on("error", fail);
  });
}

interface VideoFacts {
  width?: number;
  height?: number;
  fps?: number;
  seconds?: number;
  frames?: number;
  audio: boolean;
  videoCodec?: string;
}

/** Read the encoded file back: size, fps, duration, decoded frame count, audio. */
async function probeVideo(file: string): Promise<VideoFacts> {
  const info = await capture(["-hide_banner", "-i", file]);
  // Match stream dimensions like "Video: h264..., yuv420p, 540x960 [SAR 1:1 DAR 9:16]"
  // Avoid matching the filename path (e.g. .../the-straw-hat-1080x1920.mp4).
  const dims = info.match(/, (\d{2,5})x(\d{2,5}) \[/);
  const fps = info.match(/([\d.]+) fps/);
  const dur = info.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  const codec = info.match(/Video:\s*([a-z0-9]+)/i);
  const decode = await capture(["-hide_banner", "-i", file, "-map", "0:v:0", "-f", "null", "-"]);
  const frameMatches = [...decode.matchAll(/frame=\s*(\d+)/g)];
  return {
    width: dims ? Number(dims[1]) : undefined,
    height: dims ? Number(dims[2]) : undefined,
    fps: fps ? Number(fps[1]) : undefined,
    seconds: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : undefined,
    frames: frameMatches.length ? Number(frameMatches[frameMatches.length - 1][1]) : undefined,
    audio: /Stream #\d+:\d+.*Audio:/.test(info),
    videoCodec: codec ? codec[1] : undefined,
  };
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
const workers = Number(arg("workers", "3")) || 3;
const data = cinematicDataFor({ ...spec, width, height, fps });
const from = Math.max(0, Number(arg("from", "0")) || 0);
const seconds = Number(arg("seconds", "4")) || 4;
const to = Math.min(data.duration, Number(arg("to", String(from + seconds))) || from + seconds);
const slug = spec.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const out = arg("out") ?? join("build", "cinematic-clip", `${slug}-${width}x${height}.mp4`);

console.log(
  `[cinematic-clip] ${spec.title} · ${width * scale}x${height * scale} · ${from.toFixed(2)}–${to.toFixed(2)} s · ` +
    `${fps} fps · ${workers} worker(s)`,
);

async function main() {
  const result = await renderCinematic({
    data,
    workDir: join(dirname(out), "work"),
    out,
    scale,
    workers,
    from,
    to,
    log: (line: string) => console.log(line),
  });

  const facts = await probeVideo(out);
  const expected = Math.round(to * fps) - Math.round(from * fps);
  const checks: [string, boolean, string][] = [
    ["width", facts.width === result.width, `${facts.width} (wanted ${result.width})`],
    ["height", facts.height === result.height, `${facts.height} (wanted ${result.height})`],
    ["fps", facts.fps !== undefined && Math.abs(facts.fps - fps) < 0.05, `${facts.fps} (wanted ${fps}; ffmpeg prints 29.99 for 30)`],
    ["frames", facts.frames === expected, `${facts.frames} (wanted ${expected})`],
    ["codec", facts.videoCodec === "h264", String(facts.videoCodec)],
    ["silent", facts.audio === false, facts.audio ? "has an audio stream" : "no audio stream"],
  ];
  for (const [name, ok, detail] of checks) {
    console.log(`[cinematic-clip] ${ok ? "PASS" : "FAIL"} ${name}: ${detail}`);
  }
  console.log(
    `[cinematic-clip] ${result.frames} frames · ${result.width}x${result.height} · ` +
      `${result.seconds.toFixed(1)} s render · ${(facts.seconds ?? 0).toFixed(2)} s video -> ${result.path}`,
  );
  if (checks.some(([, ok]) => !ok)) {
    console.error("[cinematic-clip] GATE FAIL: the encoded stream does not match the request");
    process.exit(1);
  }
}

void main();
