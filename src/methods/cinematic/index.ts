/**
 * src/methods/cinematic/index.ts — method D: hand-drawn cinematic animation.
 *
 * Adapted, with permission, from the "cinematic" skill template
 * (see NOTICE.md). A 2D canvas kit: tapered ink lines, cel shading and
 * painted watercolour/gouache plates, driven by window.renderAt(t).
 *
 * The kit is authored in a 1920×1080 art space. src/methods/cinematic/frame.ts
 * cover-crops that art to any requested canvas, so the method supports 9:16,
 * 16:9, 1:1 and 4:5 without letterboxing.
 *
 * Isolation: this directory imports neither factory, animation nor lemo, and
 * none of them import it. src/methods/isolation.test.ts enforces that.
 *
 * Status: available. The deep stage passed the stills / determinism / clip gate
 * in docs/factory/26-cinematic.md § Evidence; the coast stage shares the shell.
 */
import { METHOD_INFO, type MethodContext, type MethodImpl, type MethodResult } from "../types";
import { renderCinematic } from "./renderer";
import { cinematicDataFor } from "./data";

export const cinematicMethod: MethodImpl = {
  id: "cinematic",
  summary: METHOD_INFO.cinematic.summary,
  available: METHOD_INFO.cinematic.available,

  async render(ctx: MethodContext): Promise<MethodResult> {
    const data = cinematicDataFor(ctx.spec);
    for (const warning of data.warnings) (ctx.log ?? console.warn)(`[cinematic] ${warning}`);
    const r = await renderCinematic({
      data,
      workDir: `${ctx.runDir}/cinematic`,
      out: ctx.out,
      scale: ctx.quality === "draft" ? 0.5 : 1,
      log: ctx.log,
      onProgress: ctx.onProgress,
    });
    return {
      path: r.path,
      frames: r.frames,
      method: "cinematic",
      meta: {
        shots: data.block.shots.length,
        renderSeconds: r.seconds,
        width: r.width,
        height: r.height,
      },
    };
  },
};
