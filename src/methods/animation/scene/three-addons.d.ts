/**
 * Minimal typings for the three.js addons we use. `three` ships no .d.ts for
 * `examples/jsm`, and the browser bundle only needs the shape, so each class is
 * declared with the members the scene touches.
 */
declare module "three/addons/postprocessing/EffectComposer.js" {
  import type { WebGLRenderer, WebGLRenderTarget } from "three";
  export class EffectComposer {
    constructor(renderer: WebGLRenderer, renderTarget?: WebGLRenderTarget);
    addPass(pass: unknown): void;
    render(deltaTime?: number): void;
    setSize(width: number, height: number): void;
    setPixelRatio(ratio: number): void;
    dispose(): void;
  }
}

declare module "three/addons/postprocessing/RenderPass.js" {
  import type { Camera, Scene } from "three";
  export class RenderPass {
    constructor(scene: Scene, camera: Camera);
    scene: Scene;
    camera: Camera;
  }
}

declare module "three/addons/postprocessing/UnrealBloomPass.js" {
  import type { Vector2 } from "three";
  export class UnrealBloomPass {
    constructor(resolution: Vector2, strength: number, radius: number, threshold: number);
    strength: number;
    radius: number;
    threshold: number;
    setSize(width: number, height: number): void;
  }
}

declare module "three/addons/postprocessing/OutputPass.js" {
  export class OutputPass {
    constructor();
  }
}

declare module "three/addons/postprocessing/ShaderPass.js" {
  import type { ShaderMaterial } from "three";
  export class ShaderPass {
    constructor(shader: unknown, textureID?: string);
    uniforms: Record<string, { value: unknown }>;
    material: ShaderMaterial;
  }
}
