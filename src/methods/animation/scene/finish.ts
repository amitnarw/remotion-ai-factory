/**
 * scene/finish.ts — the shared photographic finish for story stages.
 *
 * The 3D art was signed off flat: no bloom on the melt, no grain, no vignette,
 * and tone mapping straight to the canvas. This pass keeps the same geometry
 * and the same cameras but finishes the frame the way a lens would: a little
 * bloom where the lava clips, a soft vignette, and fine grain that breaks the
 * "plastic render" look.
 *
 * Everything derives from t, so a frame is still a pure function of its time.
 * Captions are a DOM layer and never go through this pass, so they stay crisp.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

export interface FinishOptions {
  /** Bloom strength on the brightest pixels (lava, sun, lights). 0 turns it off. */
  bloom: number;
  /** Bloom spread, 0-1. */
  bloomRadius: number;
  /** Luminance above which bloom starts, 0-1. */
  bloomThreshold: number;
  /** Corner darkening, 0-1. */
  vignette: number;
  /** Grain amplitude in display units, 0-0.1. */
  grain: number;
  /** Tone-mapping exposure. */
  exposure: number;
}

export const DEFAULT_FINISH: FinishOptions = {
  bloom: 0.3,
  bloomRadius: 0.6,
  bloomThreshold: 0.95,
  vignette: 0.55,
  grain: 0.018,
  exposure: 0.95,
};

/** Vignette + grain in display space, after tone mapping. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    vignette: { value: 0.55 },
    grain: { value: 0.018 },
    time: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float vignette;
    uniform float grain;
    uniform float time;
    varying vec2 vUv;

    // Deterministic hash: the same t and pixel give the same grain every run.
    float hash(vec2 p) {
      p = fract(p * vec2(443.897, 441.423));
      p += dot(p, p.yx + 19.19);
      return fract((p.x + p.y) * p.x);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = texel.rgb;

      // A soft, slightly oblong vignette: more at the corners than the edges.
      vec2 d = (vUv - 0.5) * vec2(1.0, 0.82);
      float v = smoothstep(0.78, 0.18, length(d));
      c *= mix(1.0, v, vignette);

      // Fine grain, a touch stronger in the shadows so the flat walls breathe.
      float luma = dot(c, vec3(0.299, 0.587, 0.114));
      float n = hash(vUv * vec2(1280.0, 2272.0) + vec2(time * 61.7, time * 37.3)) - 0.5;
      c += n * grain * mix(1.25, 0.7, luma);

      gl_FragColor = vec4(c, texel.a);
    }
  `,
};

export interface Finish {
  render: (scene: THREE.Scene, camera: THREE.Camera, t: number) => void;
  setSize: (width: number, height: number) => void;
}

export function createFinish(
  renderer: THREE.WebGLRenderer,
  width: number,
  height: number,
  opts: Partial<FinishOptions> = {},
): Finish {
  const o = { ...DEFAULT_FINISH, ...opts };
  const composer = new EffectComposer(renderer);
  composer.setSize(width, height);
  const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), o.bloom, o.bloomRadius, o.bloomThreshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  grade.uniforms.vignette!.value = o.vignette;
  grade.uniforms.grain!.value = o.grain;
  composer.addPass(grade);

  return {
    render: (scene, camera, t) => {
      renderer.toneMappingExposure = o.exposure;
      renderPass.scene = scene;
      renderPass.camera = camera;
      grade.uniforms.time!.value = t;
      composer.render();
    },
    setSize: (w, h) => {
      composer.setSize(w, h);
      bloom.setSize?.(w, h);
    },
  };
}
