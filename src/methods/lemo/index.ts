/**
 * src/methods/lemo/index.ts — method C: the 99-style library.
 *
 * Phase 5: the render path. Each segment uses one of the 12 medium renderers
 * (type-only, chart, diagram, document, …) with one style pack as treatment.
 * The renderer draws 2D canvas frames; the shared audio spine muxes sound.
 *
 * Isolation: this file imports only packs.ts and renderer.ts (both lemo).
 * It imports neither factory, animation nor cinematic. The medium modules
 * import registerMedium from renderer.ts — no cross-method imports.
 */
import { videoFrames } from "../../compositions/brand/length";
import { resolveCaptionStyle } from "../../generator/caption-style";
import type { ShotSpec } from "../../generator/spec.schema";
import { METHOD_INFO, type MethodContext, type MethodImpl, type MethodResult } from "../types";
import { renderLemo, type LemoSceneData, type LemoSegment } from "./renderer";
import { findPack } from "./packs";

// Import every medium so its registerMedium() call runs and it lands in
// MEDIUMS. Order doesn't matter; the registry is a flat map.
import "./mediums/type-only";
import "./mediums/chart";
import "./mediums/diagram";
import "./mediums/document";

/** Turn a spec into lemo scene data. Phase 5: one demo segment per medium;
 * Phase 6's router replaces this with beat-aligned style choices. */
function lemoDataFor(spec: ShotSpec): LemoSceneData {
  const fps = spec.fps ?? 30;
  const frames = videoFrames(spec, fps);
  const duration = frames / fps;
  const width = Math.round(spec.width ?? 1080);
  const height = Math.round(spec.height ?? 1920);

  // Demo segments: cycle through the four built media, each with a usable
  // style from its medium. The router (Phase 6) decides per beat.
  const demoStyles: Record<string, string> = {
    "type-only": "art-deco",
    chart: "swiss-motion",
    diagram: "blueprint",
    document: "archive-lighttable",
  };

  const segmentDur = duration / 4;
  const segments: LemoSegment[] = ["type-only", "chart", "diagram", "document"].map((medium, i) => {
    const styleSlug = demoStyles[medium];
    const pack = findPack(styleSlug);
    if (!pack || !pack.supported) {
      throw new Error(`lemo demo style "${styleSlug}" is not a supported pack`);
    }
    return {
      from: i * segmentDur,
      to: (i + 1) * segmentDur,
      medium,
      style: styleSlug,
      content: demoContent(medium, width, height),
    };
  });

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

function demoContent(medium: string, w: number, h: number): unknown {
  switch (medium) {
    case "type-only":
      return {
        blocks: [
          { text: "Lemo", x: w * 0.1, y: h * 0.4, size: 64, align: "left" },
          { text: "the 99-style library", x: w * 0.1, y: h * 0.52, size: 28, align: "left" },
        ],
      };
    case "chart":
      return {
        type: "line",
        title: "Growth over time",
        points: [
          { x: 0, y: 0, value: 10 },
          { x: 1, y: 0, value: 18 },
          { x: 2, y: 0, value: 14 },
          { x: 3, y: 0, value: 26 },
          { x: 4, y: 0, value: 32 },
        ],
      };
    case "diagram":
      return {
        title: "System overview",
        nodes: [
          { id: "a", x: 0.2, y: 0.3, label: "Source" },
          { id: "b", x: 0.5, y: 0.3, label: "Process" },
          { id: "c", x: 0.8, y: 0.3, label: "Sink" },
        ],
        edges: [
          { from: "a", to: "b" },
          { from: "b", to: "c" },
        ],
      };
    case "document":
      return {
        title: "Field notes",
        items: [
          {
            title: "Observation 1",
            body: "The pattern repeats every third beat, with a pause at the turn.",
            x: 0.1,
            y: 0.3,
            w: 0.35,
            h: 0.25,
          },
        ],
      };
    default:
      return null;
  }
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
