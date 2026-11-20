// scene.js globals injected by buildSceneJs at runtime (not compile time).
// Medium draw functions are inlined via Function.toString() and reference these.
declare function RNG(seed: number): () => number;
declare function hash(s: string, seed?: number): number;
declare function stylePalette(slug: string): { bg: string; text: string; accent: string; ink: string };
declare function housePalette(): { bg: string; text: string; accent: string; ink: string };
declare function houseGrain(): number;
declare function houseTempo(): number;
