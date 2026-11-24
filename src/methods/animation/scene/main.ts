/**
 * scene/main.ts — the browser entry for method B.
 *
 * The renderer (../renderer.ts) bundles this with three, serves it, and calls
 * window.renderAt(t) once per frame. All state is derived from t, so the same
 * frame number always produces the same pixels.
 *
 * Captions live in a DOM layer above the canvas (src/shared/captions/overlay.ts),
 * drawn with the
 * spec's own CaptionLook — the same words and the same look the factory uses,
 * captured in the same screenshot as the 3D frame. A data film adds its own
 * readout (./depth-hud.ts) one layer below.
 */
import * as THREE from "three";
import { captionFontFaceCss, CAPTION_FACES, CAPTION_FONT_FAMILY } from "../../../generator/caption-fonts";
import { buildDepth, type DepthBlock } from "./depth";
import { mountDepthHud } from "./depth-hud";
import { mountCaptions, type SceneCaption } from "../../../shared/captions/overlay";
import { buildSea } from "./sea";
import { buildSky } from "./sky";
import { buildLandscape } from "./landscape";
import { buildInterior } from "./interior";
import { buildSpace } from "./space";
import { buildCity } from "./city";
import { buildBars } from "./bars";
import type { BarsBlock } from "../bars-plan";
import { cutsInSpan, shotIndexAt, type Span } from "../cuts";
import { createFinish, type FinishOptions } from "./finish";

interface SceneData {
  title: string;
  fps: number;
  duration: number;
  width: number;
  height: number;
  recipe: string;
  stages?: { stage: string; from: number; to: number }[];
  /** Measured spoken-line starts, absolute seconds (the hook is not a cue).
   *  Each one cuts to the next shot, so an edit in the editor moves the cut. */
  cues?: number[];
  data?: DepthBlock;
  captions?: SceneCaption[];
  captionLook?: Parameters<typeof mountCaptions>[1];
  captionPlateFont?: Parameters<typeof mountCaptions>[2];
  captionsEnabled?: boolean;
  /** Photographic finish for story stages; absent keeps the flat signed-off look. */
  finish?: Partial<FinishOptions> & { shadows?: boolean };
}

interface RendererWindow extends Window {
  __SCENE_DATA__: SceneData;
  __ready?: boolean;
  renderAt: (t: number) => void;
}

const w = window as unknown as RendererWindow;
const data = w.__SCENE_DATA__;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.setClearColor("#0d2634");
document.body.appendChild(renderer.domElement);

// Story stages get the lens finish (bloom, vignette, grain); the data films
// (depth, bars) keep the flat look their sign-off was based on.
const finish =
  data.recipe === "depth" || data.recipe === "bars"
    ? null
    : createFinish(renderer, window.innerWidth, window.innerHeight, data.finish ?? {});
if (finish && data.finish?.shadows) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

interface BuiltStage {
  scene: THREE.Scene;
  /** The single rig, used as-is by a stage that has not been cut into shots. */
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
  /** Optional: place (and lazily create) the camera for shot N of this stage.
   *  Absent means the stage stays one shot on `camera`. */
  placeShot?: (shot: number, t: number) => THREE.PerspectiveCamera;
}

function buildStage(recipe: string, duration: number, cuts: number[] = []): BuiltStage {
  if (recipe === "depth") {
    if (!data.data) throw new Error('animation: recipe "depth" needs spec.data (kind "depth") — see docs/factory/23-visual-methods.md Phase 3b');
    return buildDepth(duration, data.data);
  }
  if (recipe === "bars") {
    if (!data.data) throw new Error('animation: recipe "bars" needs spec.data (kind "bars")');
    return buildBars(duration, data.data as BarsBlock);
  }
  if (recipe === "sea") return buildSea(duration, cuts);
  if (recipe === "sky") return buildSky(duration, cuts);
  if (recipe === "landscape") return buildLandscape(duration, cuts);
  if (recipe === "interior") return buildInterior(duration, cuts);
  if (recipe === "space") return buildSpace(duration, cuts);
  if (recipe === "city") return buildCity(duration, cuts);
  throw new Error(`animation: unknown recipe "${recipe}" (have sea, sky, landscape, interior, space, city, depth, bars)`);
}

/** The stage spans the plan chose. A one-stage film is one span over the whole
 *  film, exactly as before spans existed, so approved art does not move. */
const spans: Span[] = (data.stages?.length ? data.stages : [{ stage: data.recipe, from: 0, to: data.duration }])
  .slice()
  .sort((a, b) => a.from - b.from);

const cues = data.cues ?? [];

// Each stage is one environment, built once. A multi-stage film hard-cuts
// between them: captions and audio stay global, and no stage is blended.
// Inside a span, each measured line starts a new shot (../cuts.ts).
const stages = spans.map((span) => {
  const cuts = cutsInSpan(span.from, span.to, cues.map((at) => ({ at })));
  return {
    span,
    cuts,
    built: buildStage(
      span.stage,
      spans.length === 1 ? data.duration : span.to - span.from,
      cuts.map((c) => c - span.from),
    ),
  };
});
for (const s of stages) {
  s.built.camera.aspect = window.innerWidth / window.innerHeight;
  s.built.camera.updateProjectionMatrix();
}

/** The span that owns this second; the last one holds after its end. */
function stageAt(t: number): number {
  for (let i = 0; i < spans.length; i++) if (t < spans[i].to) return i;
  return spans.length - 1;
}

// Captions: shared content, drawn over the canvas with the shared look.
const fonts = document.createElement("style");
fonts.textContent = captionFontFaceCss("./");
document.head.appendChild(fonts);

const captions = data.captionsEnabled === false ? [] : (data.captions ?? []);
const layer = data.captionLook ? mountCaptions(captions, data.captionLook, data.captionPlateFont) : null;
const hud = data.recipe === "depth" && data.data ? mountDepthHud(data.data, data.duration) : null;

w.renderAt = (t: number) => {
  const i = stageAt(t);
  const active = stages[i];
  const local = t - active.span.from;
  active.built.update(local);
  let camera = active.built.camera;
  if (active.built.placeShot) {
    // The cut is a hard cut: no blend, no fade. Stage-local cuts pick the shot.
    const shot = shotIndexAt(active.cuts.map((c) => c - active.span.from), local);
    camera = active.built.placeShot(shot, local);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  if (finish) finish.render(active.built.scene, camera, t);
  else renderer.render(active.built.scene, camera);
  hud?.update(t);
  layer?.update(t);
};

// Render frame 0 before announcing readiness, so a screenshot taken the moment
// after __ready is never a blank canvas. Wait for the caption face first, then
// repaint so frame 0 carries the real font, not a fallback.
w.renderAt(0);

async function waitForFonts(): Promise<void> {
  if (!data.captionLook) return;
  const family = CAPTION_FONT_FAMILY[data.captionLook.font] ?? "Georgia";
  const faces = CAPTION_FACES.filter((f) => f.family === family);
  await Promise.allSettled(faces.map((f) => document.fonts.load(`${f.style ?? "normal"} ${f.weight} 40px "${f.family}"`)));
  await document.fonts.ready;
}

void waitForFonts().finally(() => {
  w.renderAt(0);
  w.__ready = true;
});
