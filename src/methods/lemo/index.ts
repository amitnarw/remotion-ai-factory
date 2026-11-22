/**
 * src/methods/lemo/index.ts â€” method C: the 99-style library.
 *
 * Phase 5: the render path. Each segment uses one of the 12 medium renderers
 * (type-only, chart, diagram, document, â€¦) with one style pack as treatment.
 * The renderer draws 2D canvas frames; the shared audio spine muxes sound.
 *
 * Isolation: this file imports only packs.ts and renderer.ts (both lemo).
 * It imports neither factory, animation nor cinematic. The medium modules
 * import registerMedium from renderer.ts â€” no cross-method imports.
 */
import { videoFrames } from "../../compositions/brand/length";
import { resolveCaptionStyle } from "../../generator/caption-style";
import type { ShotSpec } from "../../generator/spec.schema";
import { METHOD_INFO, type MethodContext, type MethodImpl, type MethodResult } from "../types";
import { getMedium, renderLemo, type LemoSceneData, type LemoSegment } from "./renderer";
import { routeBeats } from "./router";

// Import every medium so its registerMedium() call runs and it lands in
// MEDIUMS. Order doesn't matter; the registry is a flat map.
import "./mediums/type-only";
import "./mediums/chart";
import "./mediums/diagram";
import "./mediums/document";
import "./mediums/film-stock";
import "./mediums/painting";
import "./mediums/3d-object";
import "./mediums/print";
import "./mediums/sketch";
import "./mediums/light-abstract";

/** Turn a spec into lemo scene data. Phase 6: the router decides per beat
 *  which medium and style to use; demo content fills each segment. */
function lemoDataFor(spec: ShotSpec): LemoSceneData {
  const fps = spec.fps ?? 30;
  const frames = videoFrames(spec, fps);
  const duration = frames / fps;
  const width = Math.round(spec.width ?? 1080);
  const height = Math.round(spec.height ?? 1920);

  const plan = routeBeats(spec);
  for (const s of plan.segments) {
    if (!getMedium(s.medium)) {
      throw new Error(
        `lemo: no renderer for medium "${s.medium}" (style "${s.style}") - ` +
          `docs/factory/23-visual-methods.md Phase 5 lists the mediums this method can draw`,
      );
    }
  }

  // The router decides medium + style + beat-aware content. Phase 7 replaces
  // the demo content with story-specific art; the segments are already real.
  const segments: LemoSegment[] = plan.segments;

  return {
    title: spec.title,
    fps,
    duration,
    width,
    height,
    segments,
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
  };
}


const lemoMethod: MethodImpl = {
  id: "lemo",
  summary: METHOD_INFO.lemo.summary,
  available: METHOD_INFO.lemo.available,

  async render(ctx: MethodContext): Promise<MethodResult> {
    const data = lemoDataFor(ctx.spec);
    const r = await renderLemo({
      data,
      workDir: `${ctx.runDir}/lemo`,
      out: ctx.out,
      scale: ctx.quality === "draft" ? 0.5 : 1,
      log: ctx.log,
      onProgress: ctx.onProgress,
    });
    return {
      path: r.path,
      frames: r.frames,
      method: "lemo",
      meta: {
        mediums: data.segments.map((s) => s.medium).join(","),
        renderSeconds: r.seconds,
        width: r.width,
        height: r.height,
      },
    };
  },
};

export { lemoDataFor, lemoMethod };
