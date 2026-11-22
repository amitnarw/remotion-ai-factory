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
import { mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { frameFor, type Frame } from "./frame";
import { deepGauge } from "./scene/deep-gauge";
import type { CinematicShot, CinematicStage } from "./spec";
import { captionOverlayScript } from "./caption-overlay";
import { captionFontFaceCss } from "../../generator/caption-fonts";

const HERE = import.meta.dirname;
const VENDOR = join(HERE, "vendor");
const SCENE = join(HERE, "scene");
const MAIN = "99_main.js";

export interface CinematicBuildOptions {
  /** Where film.html is written: output/<run>/cinematic. */
  outDir: string;
  /** Which stage to bundle. Only this stage's file is concatenated. */
  scene: CinematicStage;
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
  /** Shared captions (same spec.captions, same CaptionLook). */
  captions?: Array<{ text: string; sub?: string; from: number; to: number; keyword?: string[]; style?: string }>;
  /** Resolved caption look. */
  captionLook?: { position: string; offsetPct: number; font: string; weight: number; italic: boolean; size: number; uppercase: boolean; color: string; highlight: string; shadow: boolean; background: string; backgroundColor: string; backgroundOpacity: number; animation: string };
  /** Cited bar values for the `bars` stage; the stage draws only from these. */
  bars?: Array<{ label: string; value: number }>;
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

/**
 * The one stage file each scene id draws with. Bundling every file in
 * scene/ used to concatenate both stages, and because 20_coast.js registers
 * its shots first, a "deep" film rendered the straw-hat coast demo. Only the
 * selected stage is bundled now.
 */
const STAGE_FILES: Record<CinematicStage, string> = {
  coast: "20_coast.js",
  deep: "21_deep.js",
  bars: "22_bars.js",
};

/** The concatenated kit + the selected stage, in the only order that works. */
export function cinematicScript(scene: CinematicStage): string {
  const vendor = scriptFiles(VENDOR);
  if (!vendor.includes(MAIN)) {
    throw new Error(`build: vendor/${MAIN} is missing (found ${vendor.join(", ")})`);
  }
  const before = vendor.filter((f) => f !== MAIN && (scene === "coast" || f !== "90_design.js"));
  const stage = STAGE_FILES[scene];
  if (!stage) {
    throw new Error(`build: unknown cinematic stage "${scene}" (have ${Object.keys(STAGE_FILES).join(", ")})`);
  }
  if (!existsSync(join(SCENE, stage))) {
    throw new Error(`build: scene/${stage} is missing for stage "${scene}"`);
  }
  const files = [...before, stage, MAIN];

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
      `window.CAPTIONS=${JSON.stringify(o.captions ?? [])};` +
      `window.CAPTION_LOOK=${JSON.stringify(o.captionLook ?? null)};` +
      // The gauge is deep-stage geometry only. It must stay before FRAME:
      // build.test.ts slices the FRAME JSON to the next `;</script>`.
      (o.scene === "deep" ? `window.DEEP_GAUGE=${JSON.stringify(deepGauge(o.width, o.height))};` : "") +
      // Bar values come only from the spec's data.items (never a literal in
      // the stage file). Shots carry their own number in `motif: bar:<value>`.
      (o.scene === "bars" ? `window.BAR_VALUES=${JSON.stringify(o.bars ?? [])};` : "") +
      `window.FRAME=${JSON.stringify(frame)};`,
  );
  const kit = escape(cinematicScript(o.scene));
  const overlay = captionOverlayScript(
    JSON.stringify(o.captions ?? []),
    JSON.stringify(o.captionLook ?? null),
    o.width,
    o.height,
  );
  const fontCss = captionFontFaceCss("./");

  const canvasW = Math.round(o.width);
  const canvasH = Math.round(o.height);
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${o.title.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] ?? c)}</title>
<link rel="icon" href="data:,">
<style>html,body{margin:0;height:100%;background:#07060a;overflow:hidden}
canvas{display:block;width:100vw;height:100vh;object-fit:contain;cursor:pointer}
#ui{position:fixed;left:12px;bottom:10px;font:12px/1.4 system-ui,sans-serif;color:#bbb;text-shadow:0 1px 2px #000;user-select:none}</style>
<style>${fontCss}</style></head>
<body><canvas id="c" width="${canvasW}" height="${canvasH}"></canvas><div id="ui"></div>
<script>${data}</script>
<script>${kit}</script>
<script>${escape(overlay)}</script></body></html>`;
}

/** Compose and write `<outDir>/film.html`. */
export function buildCinematic(o: CinematicBuildOptions): CinematicBuildResult {
  const html = composeCinematicHtml(o);
  mkdirSync(o.outDir, { recursive: true });
  const path = join(o.outDir, "film.html");
  writeFileSync(path, html);
  // Caption fonts travel with the bundle so the overlay draws in the right face.
  const srcFonts = join(process.cwd(), "public", "fonts");
  const dstFonts = join(o.outDir, "fonts");
  if (existsSync(srcFonts)) {
    mkdirSync(dstFonts, { recursive: true });
    for (const name of readdirSync(srcFonts)) {
      copyFileSync(join(srcFonts, name), join(dstFonts, name));
    }
  }
  return { path, html, frame: frameFor(o.width, o.height) };
}
