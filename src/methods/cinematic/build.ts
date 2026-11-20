/**
 * src/methods/cinematic/build.ts — one self-contained film.html from the kit.
 *
 * The kit is plain scripts and globals, so building is a concatenation, not a
 * bundle:
 *
 *   vendor/00_core.js … vendor/04_kit.js
 *   vendor/90_design.js
 *   scene/*.js                    (the stage: 20_coast.js)
 *   vendor/99_main.js             (last: it starts the page and sets __ready)
 *
 * Before the kit, one inline script injects the page contract:
 *   window.VIDEO  {width,height,fps,duration,scale}
 *   window.BEATS  the beat sheet (the kit's `B`)
 *   window.SHOTS  the shot list, including each shot's focus
 *   window.FRAME  the cover-crop window for this output size (frame.ts)
 *
 * Every literal that could contain "</script" is escaped, so a scene string can
 * never close the tag early. There is no audio element and no audio code: the
 * shared audio spine muxes the silent MP4 later (docs/factory/26-cinematic.md).
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { frameFor, type Frame } from "./frame";
import type { CinematicShot } from "./spec";

const HERE = import.meta.dirname;
const VENDOR = join(HERE, "vendor");
const SCENE = join(HERE, "scene");
const MAIN = "99_main.js";

export interface CinematicBuildOptions {
  /** Where film.html is written: output/<run>/cinematic. */
  outDir: string;
  title: string;
  /** Final output pixels (the renderer has already applied --scale). */
  width: number;
  height: number;
  fps: number;
  /** Seconds. */
  duration: number;
  shots: CinematicShot[];
  cues?: Record<string, number>;
  fadeIn?: number;
  fadeOut?: number;
}

export interface CinematicBuildResult {
  path: string;
  html: string;
  frame: Frame;
}

function scriptFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".js"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The concatenated kit + stage, in the only order that works. */
export function cinematicScript(): string {
  const vendor = scriptFiles(VENDOR);
  if (!vendor.includes(MAIN)) {
    throw new Error(`build: vendor/${MAIN} is missing (found ${vendor.join(", ")})`);
  }
  const before = vendor.filter((f) => f !== MAIN);
  const scene = scriptFiles(SCENE);
  const files = [...before, ...scene, MAIN];

  const body = files
    .map((f) => {
      const dir = f === MAIN || before.includes(f) ? VENDOR : SCENE;
      const src = readFileSync(join(dir, f), "utf8").replace(/^'use strict';\s*/, "");
      return `// ===== ${f}\n${src}`;
    })
    .join("\n");
  return `'use strict';\n${body}`;
}

/** HTML for a finished film. Pure: reads the vendored files, touches no disk. */
export function composeCinematicHtml(o: CinematicBuildOptions): string {
  const frame = frameFor(o.width, o.height);
  const video = {
    width: o.width,
    height: o.height,
    fps: o.fps,
    duration: o.duration,
    scale: frame.scale,
  };
  const beats = {
    title: o.title,
    duration: o.duration,
    fps: o.fps,
    cues: o.cues ?? {},
    ...(o.fadeIn !== undefined ? { fadeIn: o.fadeIn } : {}),
    ...(o.fadeOut !== undefined ? { fadeOut: o.fadeOut } : {}),
  };

  const escape = (s: string) => s.replace(/<\/script/gi, "<\\/script");
  const data = escape(
    `window.VIDEO=${JSON.stringify(video)};` +
      `window.BEATS=${JSON.stringify(beats)};` +
      `window.SHOTS=${JSON.stringify(o.shots)};` +
      `window.FRAME=${JSON.stringify(frame)};`,
  );
  const kit = escape(cinematicScript());

  const canvasW = Math.round(o.width);
  const canvasH = Math.round(o.height);
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${o.title.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] ?? c)}</title>
<link rel="icon" href="data:,">
<style>html,body{margin:0;height:100%;background:#07060a;overflow:hidden}
canvas{display:block;width:100vw;height:100vh;object-fit:contain;cursor:pointer}
#ui{position:fixed;left:12px;bottom:10px;font:12px/1.4 system-ui,sans-serif;color:#bbb;text-shadow:0 1px 2px #000;user-select:none}</style></head>
<body><canvas id="c" width="${canvasW}" height="${canvasH}"></canvas><div id="ui"></div>
<script>${data}</script>
<script>${kit}</script></body></html>`;
}

/** Compose and write `<outDir>/film.html`. */
export function buildCinematic(o: CinematicBuildOptions): CinematicBuildResult {
  const html = composeCinematicHtml(o);
  mkdirSync(o.outDir, { recursive: true });
  const path = join(o.outDir, "film.html");
  writeFileSync(path, html);
  return { path, html, frame: frameFor(o.width, o.height) };
}
