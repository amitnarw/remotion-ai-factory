// scene.js globals injected by buildSceneJs at runtime (not compile time).
// Medium draw functions are inlined via Function.toString() and reference these.
//
// IMPORTANT: esbuild's keepNames wraps any function declared inside a draw
// with __name(...), which does not exist in scene.js. A draw function must
// therefore declare no functions, arrows or callbacks of its own; use these
// globals (or plain expressions) instead.
declare function RNG(seed: number): () => number;
declare function hash(s: string, seed?: number): number;
declare function stylePalette(slug: string): { bg: string; text: string; accent: string; ink: string };
declare function housePalette(): { bg: string; text: string; accent: string; ink: string };
declare function houseGrain(): number;
declare function houseTempo(): number;
declare function clamp(v: number, lo: number, hi: number): number;
declare function lerp(a: number, b: number, t: number): number;
declare function seg(t: number, a: number, b: number): number;
declare function easeInOutCubic(x: number): number;
