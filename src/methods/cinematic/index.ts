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
 */
import { METHOD_INFO, type MethodImpl } from "../types";

export const cinematicMethod: MethodImpl = {
  id: "cinematic",
  summary: METHOD_INFO.cinematic.summary,
  available: METHOD_INFO.cinematic.available,

  async render(): Promise<never> {
    throw new Error(
      "method 'cinematic' is not built yet — see docs/factory/26-cinematic.md. " +
        "Use --method factory for now.",
    );
  },
};
