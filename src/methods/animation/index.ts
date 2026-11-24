/**
 * src/methods/animation/index.ts — method B: the hand-coded 3D film.
 *
 * It owns its whole picture: renderer, scenes, palette, decorative type. It
 * uses the repo's voice, music, SFX and subtitles like every other method, and
 * imports no factory stage and no lemo pack.
 *
 * The source animation skill has no licence, so the renderer and kit are a
 * clean-room reimplementation (see renderer.ts and scene/kit.ts).
 *
 * Status: the renderer and the reviewed stages are built. The method is not
 * selectable while its stage library grows: a story is only drawn when the
 * plan names a stage from `stages.ts`, and there is no fallback. See
 * docs/factory/23-visual-methods.md §15.13.
 */
import { videoFrames } from "../../compositions/brand/length";
import { resolveCaptionStyle } from "../../generator/caption-style";
import type { ShotSpec } from "../../generator/spec.schema";
import { METHOD_INFO, type MethodContext, type MethodImpl, type MethodResult } from "../types";
import { renderAnimation, type SceneData } from "./renderer";
import { renderSegmentedFilm } from "./segments";
import { cuesFor } from "./cuts";
import { stageFor, stageProblem, stageSpans } from "./stages";

export function sceneDataFor(spec: ShotSpec): SceneData {
  // Every span is checked before a frame is counted: a film that names one
  // stage the catalog does not have is refused whole, never partly drawn.
  const problem = stageProblem(spec);
  if (problem) throw new Error(`${problem}; nothing was rendered`);
  const stage = stageFor(spec);
  if (!stage) throw new Error(stageProblem(spec) ?? "animation: this spec has no stage");
  const fps = spec.fps ?? 30;
  const frames = videoFrames(spec, fps);
  return {
    title: spec.title,
    fps,
    duration: frames / fps,
    width: spec.width ?? 1080,
    height: spec.height ?? 1920,
    recipe: stage.id,
    stages: stageSpans(spec),
    // The measured start of each spoken line cuts to the next shot. The hook
    // is not a beat, so it keeps the opening framing.
    cues: cuesFor(spec)
      .map((c) => c.at)
      .sort((a, b) => a - b),
    palette: spec.palette ? [spec.palette] : undefined,
    data: spec.data,
    // Scene times are seconds (spec.schema videoSeconds), unlike events and
    // captions which are frames. Never divide these by fps.
    beats: (spec.scenes ?? []).map((s) => ({ from: s.from, to: s.to, label: s.scene })),
    // Captions are shared content: same words, same resolved look, same
    // layout helpers as the factory. Method B only chooses how they are drawn.
    captions: (spec.captions ?? []).map((c) => ({
      text: c.text,
      sub: c.sub,
      from: c.from,
      to: c.to,
      keyword: c.keyword,
      style: c.style,
    })),
    captionLook: resolveCaptionStyle(spec.settings?.captions),
    captionsEnabled: spec.settings?.captions?.enabled !== false,
    // The chamber is lit from the melt, so its geometry needs real shadows.
    // Other stages keep their signed-off lighting until they are re-reviewed.
    finish: stage.id === "interior" ? { shadows: true } : undefined,
  };
}

export const animationMethod: MethodImpl = {
  id: "animation",
  summary: METHOD_INFO.animation.summary,
  available: METHOD_INFO.animation.available,

  async render(ctx: MethodContext): Promise<MethodResult> {
    const data = sceneDataFor(ctx.spec);

    // Data films (depth block) use segmented re-render: only changed stops
    // are re-rendered; everything else is copied with -c copy.
    if (data.data?.kind === "depth") {
      return renderSegmented(ctx, data);
    }

    const r = await renderAnimation({
      data,
      workDir: `${ctx.runDir}/animation`,
      out: ctx.out,
      scale: ctx.quality === "draft" ? 0.5 : 1,
      log: ctx.log,
      onProgress: ctx.onProgress,
    });
    return {
      path: r.path,
      frames: r.frames,
      method: "animation",
      meta: {
        recipe: data.recipe,
        renderSeconds: r.seconds,
        width: r.width,
        height: r.height,
        segmented: false,
      },
    };
  },
};

/** Render a data film with per-stop segmented re-render. */
async function renderSegmented(
  ctx: MethodContext,
  data: SceneData,
): Promise<MethodResult> {
  const r = await renderSegmentedFilm({
    data,
    runDir: ctx.runDir,
    out: ctx.out,
    scale: ctx.quality === "draft" ? 0.5 : 1,
    log: ctx.log,
  });
  return {
    path: r.path,
    frames: r.frames,
    method: "animation",
    meta: {
      recipe: data.recipe,
      renderSeconds: r.renderSeconds,
      width: r.width,
      height: r.height,
      segmented: true,
      segments: r.segments.length,
      reusedSegments: r.reused,
    },
  };
}
