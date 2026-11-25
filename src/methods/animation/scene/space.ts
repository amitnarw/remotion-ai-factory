/**
 * scene/space.ts — the `space` stage: one orbital view of a world left alone.
 *
 * Built for *What if the Moon disappeared?* and any story whose subject is a
 * world seen from space. Earth hangs in the upper two thirds under one hard
 * sun, blue ocean and white weather turning through both the lit limb and the
 * shadow side. The moon of that world is gone: what is left of it is a ring of
 * rubble that crosses the frame, and the frame around the subject is full — a
 * painted galaxy band, a crowded star field with a few bright spiked stars, and
 * rubble passing the lens. The lower third stays dark, because that is where
 * captions land.
 *
 * Same rules as the other stages: no screen-space backdrop, nothing from the
 * lit side crosses the caption band, and every value is a function of t. No
 * Math.random; the surface comes from a seeded hash and the kit's seeded rng.
 */
import * as THREE from "three";
import { ease, keys, lerp, rng } from "./kit";

export interface BuiltSpaceScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
  /** Place (and lazily create) the camera for shot N. */
  placeShot?: (shot: number, t: number) => THREE.PerspectiveCamera;
}

const FOV = 36;
const PLANET_R = 8;

type RGB = [number, number, number];

/**
 * A rocky surface is a palette and a share of dark plains; the relief (craters,
 * ridges, grain) is the same for every world. `moon` is what the stage draws;
 * `rust` reads as a dry red planet from the same code.
 */
export interface SurfaceLook {
  light: RGB;
  dark: RGB;
  plains: number;
}
export const SURFACE_LOOKS: Record<"moon" | "rust", SurfaceLook> = {
  moon: { light: [0.5, 0.49, 0.47], dark: [0.15, 0.15, 0.17], plains: 0.5 },
  rust: { light: [0.62, 0.34, 0.2], dark: [0.28, 0.14, 0.1], plains: 0.3 },
};

// ---- the rig: every position the stage needs, as a pure function of t --------

export interface SpaceRig {
  camera: THREE.Vector3;
  target: THREE.Vector3;
  planet: THREE.Vector3;
  moon: THREE.Vector3;
  sun: THREE.Vector3;
  spin: number;
}

const toRad = Math.PI / 180;

/**
 * Three moves: an orbit around the planet (azimuth and a slow rise), a push in
 * (distance), and the orbit of the missing moon, kept because a debris ring is
 * placed on it. The orbit also moves the sun across the disc, which is the
 * terminator shifting.
 */
export function spaceRig(t: number, duration: number): SpaceRig {
  const d = Math.max(1, duration);
  const az = keys(t, [[0, -15 * toRad], [d, 13 * toRad]], ease.inOut);
  const el = keys(t, [[0, 3 * toRad], [d * 0.6, 8 * toRad], [d, 6 * toRad]], ease.inOut);
  const dist = keys(t, [[0, 82], [d * 0.55, 72], [d, 66]], ease.inOut);
  const planet = new THREE.Vector3(0, 0, 0);
  const camera = new THREE.Vector3(
    Math.sin(az) * Math.cos(el) * dist,
    Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist,
  );

  // Aim below and to the right of the planet, so it rides in the upper left.
  const fwd = planet.clone().sub(camera).normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const target = planet.clone().addScaledVector(up, -dist * 0.118).addScaledVector(right, dist * 0.04);

  // The sun sits to the left and a little high; it swings round as time passes.
  const sunAz = lerp(70, 96, d > 0 ? t / d : 0) * toRad;
  const sunEl = 16 * toRad;
  const sun = new THREE.Vector3(
    -Math.sin(sunAz) * Math.cos(sunEl),
    Math.sin(sunEl),
    Math.cos(sunAz) * Math.cos(sunEl),
  );

  // Where the moon used to be: a tilted ring the debris follows.
  const ang = 2.34 - 0.14 * (t / d) + az;
  const ring = 15.5;
  const flat = new THREE.Vector3(Math.sin(ang) * ring, 0, Math.cos(ang) * ring);
  const moon = flat.applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.34).add(planet);
  return { camera, target, planet, moon, sun, spin: t * 0.035 };
}

// ---- noise: a hash on the sphere, so a surface has no seam and no pinched pole

function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1103515245) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (v: number) => v * v * (3 - 2 * v);

function vnoise(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const fz = smooth(z - iz);
  const c = (dx: number, dy: number, dz: number) => hash3(ix + dx, iy + dy, iz + dz, seed);
  const x00 = lerp(c(0, 0, 0), c(1, 0, 0), fx);
  const x10 = lerp(c(0, 1, 0), c(1, 1, 0), fx);
  const x01 = lerp(c(0, 0, 1), c(1, 0, 1), fx);
  const x11 = lerp(c(0, 1, 1), c(1, 1, 1), fx);
  return lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz);
}

function fbm(x: number, y: number, z: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * f, y * f, z * f, seed + i * 31);
    amp *= 0.5;
    f *= 2.03;
  }
  return sum;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const step = (a: number, b: number, v: number) => smooth(clamp((v - a) / (b - a)));

/**
 * The colour map and the relief map of one world, painted once. Craters are
 * placed with the seeded rng (many small, few large) and cut into the height
 * field with a bowl, a raised rim and a skirt of ejecta; the bump map then lets
 * the sun write every one of them near the terminator.
 */
function surface(o: {
  look: SurfaceLook;
  seed: number;
  width: number;
  craters: number;
  biggest: number;
}): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const w = o.width;
  const h = w / 2;
  const height = new Float32Array(w * h);
  const bright = new Float32Array(w * h);
  const plains = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const lat = Math.PI / 2 - ((y + 0.5) / h) * Math.PI;
    const cl = Math.cos(lat);
    const sl = Math.sin(lat);
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2;
      const px = cl * Math.cos(lon);
      const py = sl;
      const pz = cl * Math.sin(lon);
      const i = y * w + x;
      const cont = fbm(px * 1.7 + 9, py * 1.7, pz * 1.7, o.seed, 4);
      const mare = step(o.look.plains + 0.05, o.look.plains - 0.07, cont);
      const rough = fbm(px * 9, py * 9, pz * 9, o.seed + 77, 5);
      height[i] = lerp(rough * 0.22 + cont * 0.2, 0.12 + rough * 0.05, mare * 0.85);
      plains[i] = mare;
      bright[i] = (rough - 0.5) * 0.3;
    }
  }

  const r = rng(o.seed * 13 + 5);
  for (let n = 0; n < o.craters; n++) {
    const lon0 = r() * Math.PI * 2;
    const lat0 = Math.asin(r() * 2 - 1);
    const rad = 0.012 + o.biggest * Math.pow(r(), 4);
    const depth = 0.1 + 0.55 * Math.min(1, rad * 5);
    const reach = rad * 2.6;
    const y0 = Math.max(0, Math.floor((0.5 - (lat0 + reach) / Math.PI) * h));
    const y1 = Math.min(h - 1, Math.ceil((0.5 - (lat0 - reach) / Math.PI) * h));
    const c0 = Math.cos(lat0);
    const s0 = Math.sin(lat0);
    for (let y = y0; y <= y1; y++) {
      const lat = Math.PI / 2 - ((y + 0.5) / h) * Math.PI;
      const cl = Math.cos(lat);
      const sl = Math.sin(lat);
      const span = Math.min(w / 2, Math.ceil((reach / Math.max(0.05, cl)) * (w / (Math.PI * 2))));
      const xc = Math.round((lon0 / (Math.PI * 2)) * w);
      for (let dx = -span; dx <= span; dx++) {
        const x = (((xc + dx) % w) + w) % w;
        const lon = ((x + 0.5) / w) * Math.PI * 2;
        const cosA = clamp(s0 * sl + c0 * cl * Math.cos(lon - lon0), -1, 1);
        const q = Math.acos(cosA) / rad;
        if (q > 2.6) continue;
        const i = y * w + x;
        // One continuous profile: a bowl rising to a sharp rim, then a skirt of
        // ejecta that fades out. A step at the rim would draw a thin ring.
        const rimH = depth * 0.3;
        let dh: number;
        let db: number;
        if (q < 1) {
          const wall = Math.pow(q, 3);
          dh = lerp(-depth, rimH, wall);
          db = lerp(-0.06, 0.08, wall);
        } else {
          dh = rimH * Math.exp(-(q - 1) * 2.6);
          db = 0.08 * Math.exp(-(q - 1) * 3.2) * Math.min(1, rad * 14);
        }
        height[i] += dh;
        bright[i] += db;
        plains[i] = Math.max(0, plains[i] - (q < 1 ? 0.15 : 0));
      }
    }
  }

  const colour = document.createElement("canvas");
  const relief = document.createElement("canvas");
  colour.width = relief.width = w;
  colour.height = relief.height = h;
  const cx = colour.getContext("2d")!;
  const rx = relief.getContext("2d")!;
  const ci = cx.createImageData(w, h);
  const ri = rx.createImageData(w, h);
  const { light, dark } = o.look;
  // Spread the 8-bit relief over the usual range, not the deepest crater, or
  // the gentle ground would be quantised into visible steps at the terminator.
  let mean = 0;
  for (let i = 0; i < height.length; i++) mean += height[i];
  mean /= height.length;
  let variance = 0;
  for (let i = 0; i < height.length; i++) variance += (height[i] - mean) ** 2;
  const spread = 5 * Math.sqrt(variance / height.length);
  for (let i = 0; i < height.length; i++) {
    const m = plains[i];
    const k = 1 + bright[i];
    const hn = 0.5 + (height[i] - mean) / spread;
    for (let c = 0; c < 3; c++) {
      const v = lerp(light[c], dark[c], m) * k;
      // Linear albedo to sRGB bytes.
      ci.data[i * 4 + c] = Math.round(255 * Math.pow(clamp(v), 1 / 2.2));
    }
    ci.data[i * 4 + 3] = 255;
    const g = Math.round(255 * clamp(hn));
    ri.data[i * 4] = ri.data[i * 4 + 1] = ri.data[i * 4 + 2] = g;
    ri.data[i * 4 + 3] = 255;
  }
  cx.putImageData(ci, 0, 0);
  rx.putImageData(ri, 0, 0);

  const map = new THREE.CanvasTexture(colour);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(relief);
  bump.wrapS = THREE.RepeatWrapping;
  bump.anisotropy = 8;
  return { map, bump };
}

/**
 * A rough, airless body: Lambert falloff is too soft for rock with no air, so
 * the light is shaped to a short ramp. The terminator reads as an edge, and the
 * relief still shows as the surface turns away from the sun.
 */
function rockMaterial(map: THREE.Texture, bump: THREE.Texture, bumpScale: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_physical_pars_fragment>",
      THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        "vec3 irradiance = dotNL * directLight.color;",
        "vec3 irradiance = ( 0.4 * dotNL + 0.6 * smoothstep( 0.0, 0.24, dotNL ) ) * directLight.color;",
      ),
    );
  };
  return mat;
}

/**
 * Earth: the subject of this film. One equirectangular map carries the ocean
 * (shelf to abyss), the continents (forest through grass to desert), and the ice
 * caps; a second map holds the low relief of the land so the sun still writes
 * texture across the day side. There are no craters here — the Moon is the thing
 * that is missing, and the only rubble is the ring of its remains.
 */
function earthSurface(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const w = 2048;
  const h = 1024;
  const height = new Float32Array(w * h);
  const colour = document.createElement("canvas");
  const relief = document.createElement("canvas");
  colour.width = relief.width = w;
  colour.height = relief.height = h;
  const cx = colour.getContext("2d")!;
  const rx = relief.getContext("2d")!;
  const ci = cx.createImageData(w, h);
  const ri = rx.createImageData(w, h);

  // Albedo in linear light. The ocean is a dark blue and the land a much
  // brighter olive-to-sand, so the two never share a value: the first read at
  // 1080 px has to be "water and continents", not a brown-and-blue marble.
  const deep: RGB = [0.008, 0.035, 0.105];
  const shelf: RGB = [0.018, 0.078, 0.13];
  const forest: RGB = [0.055, 0.115, 0.045];
  const grass: RGB = [0.115, 0.155, 0.06];
  const sand: RGB = [0.24, 0.185, 0.105];
  const highland: RGB = [0.115, 0.095, 0.08];
  const snow: RGB = [0.5, 0.55, 0.62];
  const cloud: RGB = [0.56, 0.61, 0.68];

  for (let y = 0; y < h; y++) {
    const lat = Math.PI / 2 - ((y + 0.5) / h) * Math.PI;
    const cl = Math.cos(lat);
    const sl = Math.sin(lat);
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2;
      const px = cl * Math.cos(lon);
      const py = sl;
      const pz = cl * Math.sin(lon);
      const i = y * w + x;

      // Continents: one broad field, its coast frayed by a finer one.
      const cont = fbm(px * 1.72 + 4, py * 1.72, pz * 1.72, 61, 4);
      const coast = fbm(px * 5.9 - 3, py * 5.9 + 7, pz * 5.9, 83, 3);
      const fray = fbm(px * 17.3 + 29, py * 17.3 - 13, pz * 17.3, 199, 2);
      const field = cont + (coast - 0.5) * 0.3 + (fray - 0.5) * 0.07;
      const land = step(0.472, 0.506, field);

      // The sea deepens away from the shelf, so every coast has a soft pale
      // edge before it turns to the abyss. Nothing here is flat blue.
      const depth = clamp((0.47 - field) / 0.03);
      let r = lerp(shelf[0], deep[0], depth);
      let g = lerp(shelf[1], deep[1], depth);
      let b = lerp(shelf[2], deep[2], depth);
      // Long drift lines: the water has currents, not a gradient.
      const drift = fbm(px * 3.6 + 9, py * 12.5, pz * 3.6, 151, 3);
      const swirl = 0.9 + 0.2 * (drift - 0.5) * 2;
      r *= swirl;
      g *= swirl;
      b *= swirl;

      if (land > 0) {
        // Dry belts near the tropics, wet tropics and temperate zones, so the
        // land is not one flat green. The palette is muted: olive, brown-green,
        // dust. No pure yellow, no pure green.
        const moist = fbm(px * 2.7 + 17, py * 2.7, pz * 2.7, 97, 4);
        const dry =
          clamp((0.5 - moist) * 1.6 + Math.max(0, 0.42 - Math.abs(Math.abs(lat) - 0.42)) * 0.55) *
          0.82;
        const wet = clamp((moist - 0.55) * 2.6);
        let lr = lerp(grass[0], sand[0], dry);
        let lg = lerp(grass[1], sand[1], dry);
        let lb = lerp(grass[2], sand[2], dry);
        lr = lerp(lr, forest[0], wet);
        lg = lerp(lg, forest[1], wet);
        lb = lerp(lb, forest[2], wet);
        // Darker highlands lift a few masses out of the lowlands.
        const high = step(0.58, 0.8, cont) * 0.5;
        lr = lerp(lr, highland[0], high);
        lg = lerp(lg, highland[1], high);
        lb = lerp(lb, highland[2], high);
        const shade = 0.86 + 0.26 * (coast - 0.5);
        const grain = 0.9 + 0.2 * (fbm(px * 14 + 41, py * 14, pz * 14, 179, 3) - 0.5) * 2;
        r = lerp(r, lr * shade * grain, land);
        g = lerp(g, lg * shade * grain, land);
        b = lerp(b, lb * shade * grain, land);
        height[i] = land * (0.3 + 0.6 * coast) + 0.04;
      } else {
        height[i] = 0.03 + 0.05 * coast;
      }

      // Ice: latitude decides, noise softens the edge so it is not a drawn line.
      // Small caps, not continents of white.
      const cap = step(0.955, 0.99, Math.abs(lat) / (Math.PI / 2) + (coast - 0.5) * 0.03);
      r = lerp(r, snow[0], cap);
      g = lerp(g, snow[1], cap);
      b = lerp(b, snow[2], cap);

      // Weather painted into the ground map, not on a separate shell: the sun
      // lights cloud and ocean with one shader, so the night side never shows
      // a grey sheet floating over black water. Two scales - broad fronts and
      // fine filaments - with the current field drifting them into streaks.
      const band = fbm(px * 2.4 + 23, py * 5.4 + 3, pz * 2.4, 241, 4);
      const fine = fbm(px * 8.6 - 11, py * 8.6 + 5, pz * 8.6, 257, 3);
      const fronts = band + (drift - 0.5) * 0.34 + (fine - 0.5) * 0.24;
      const cover = step(0.545, 0.7, fronts);
      const dense = cover * (0.42 + 0.34 * step(0.55, 0.75, fine));
      r = lerp(r, cloud[0], dense);
      g = lerp(g, cloud[1], dense);
      b = lerp(b, cloud[2], dense);

      const o = i * 4;
      ci.data[o] = Math.round(255 * Math.pow(clamp(r), 1 / 2.2));
      ci.data[o + 1] = Math.round(255 * Math.pow(clamp(g), 1 / 2.2));
      ci.data[o + 2] = Math.round(255 * Math.pow(clamp(b), 1 / 2.2));
      ci.data[o + 3] = 255;
      const g8 = Math.round(255 * clamp(height[i]));
      ri.data[o] = ri.data[o + 1] = ri.data[o + 2] = g8;
      ri.data[o + 3] = 255;
    }
  }
  cx.putImageData(ci, 0, 0);
  rx.putImageData(ri, 0, 0);

  const map = new THREE.CanvasTexture(colour);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(relief);
  bump.wrapS = THREE.RepeatWrapping;
  bump.anisotropy = 8;
  return { map, bump };
}

/** The thin blue limb: air hugging the edge of the disc and thinning into space. */
function atmosphere(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      glow: { value: new THREE.Color("#a9cbff") },
      sun: { value: new THREE.Vector3(1, 0, 0) },
      radius: { value: PLANET_R },
    },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vP = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 glow;
      uniform vec3 sun;
      uniform float radius;
      varying vec3 vP;
      void main() {
        // The height of the air along this ray, measured from the planet's
        // edge: the shell's own surface is one radius for every fragment, so
        // the ray's closest approach is what tells the limb from open space.
        vec3 rd = normalize(vP - cameraPosition);
        float b = length(cross(cameraPosition, rd));
        float h = clamp((b - radius) / (radius * 0.3), 0.0, 1.0);
        // Nothing in front of the disc: the halo starts just inside the
        // silhouette and fades out before the shell ends, so there is no
        // drawn hoop and no dark seam at the edge.
        float outside = smoothstep(0.9, 0.995, b / radius);
        float air = pow(1.0 - h, 2.6) * exp(-h * 0.8) * outside;
        // Only the day limb glows; the night side keeps a trace of air.
        float lit = smoothstep(0.06, 0.48, dot(normalize(vP), normalize(sun)));
        float k = air * (0.05 + 0.95 * lit);
        gl_FragColor = vec4(glow * k * 0.85, k * 0.38);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(PLANET_R * 1.18, 96, 64), mat);
}

/** A soft round point, so a star is a dot with a falloff and never a square. */
function starSprite(): THREE.CanvasTexture {
  const s = 64;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.28, "rgba(255,255,255,0.75)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * The brightest stars in a photograph: a hot core, a soft halo and the four
 * diffraction spikes a lens writes. The spikes are what make a few pixels of
 * light read as a star at full size, and as structure in a small raster.
 */
function spikeSprite(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  const m = s / 2;
  const halo = x.createRadialGradient(m, m, 0, m, m, m);
  halo.addColorStop(0, "rgba(255,255,255,1)");
  halo.addColorStop(0.07, "rgba(255,251,241,0.92)");
  halo.addColorStop(0.18, "rgba(208,225,255,0.32)");
  halo.addColorStop(0.5, "rgba(140,175,255,0.06)");
  halo.addColorStop(1, "rgba(120,160,255,0)");
  x.fillStyle = halo;
  x.fillRect(0, 0, s, s);
  const spikes: [number, number, number][] = [
    [0, m * 0.98, 1.7],
    [Math.PI / 2, m * 0.72, 1.5],
    [Math.PI / 4, m * 0.36, 1.1],
    [-Math.PI / 4, m * 0.36, 1.1],
  ];
  for (const [ang, len, width] of spikes) {
    for (const dir of [1, -1]) {
      const ex = m + Math.cos(ang) * len * dir;
      const ey = m + Math.sin(ang) * len * dir;
      const g = x.createLinearGradient(m, m, ex, ey);
      g.addColorStop(0, "rgba(255,255,255,0.95)");
      g.addColorStop(0.35, "rgba(214,231,255,0.22)");
      g.addColorStop(1, "rgba(180,205,255,0)");
      x.strokeStyle = g;
      x.lineWidth = width;
      x.beginPath();
      x.moveTo(m, m);
      x.lineTo(ex, ey);
      x.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * The sky behind everything: a painted band of galaxy, not a gradient. A sphere
 * so the camera can turn, with fbm clouds, brighter knots, and a dark dust lane
 * down the middle of the band. Values stay low, so it never competes with the
 * planet, but the band has real edges for the eye to land on.
 */
function galaxyDome(): THREE.Mesh {
  const w = 768;
  const h = 384;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const img = x.createImageData(w, h);
  const bandN = new THREE.Vector3(-0.4, 0.62, 0.68).normalize();
  for (let j = 0; j < h; j++) {
    const lat = Math.PI / 2 - ((j + 0.5) / h) * Math.PI;
    const cl = Math.cos(lat);
    const sl = Math.sin(lat);
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w) * Math.PI * 2;
      const px = cl * Math.cos(lon);
      const py = sl;
      const pz = cl * Math.sin(lon);
      const d = Math.abs(px * bandN.x + py * bandN.y + pz * bandN.z);
      const band = Math.exp(-(d * d) / 0.02);
      const cloud = fbm(px * 3.2 + 13, py * 3.2, pz * 3.2, 211, 5);
      const wisp = fbm(px * 9.5, py * 9.5 - 4, pz * 9.5, 307, 4);
      const knots = Math.max(0, cloud - 0.56) / 0.44;
      let lum = band * (0.16 + 1.25 * cloud * cloud * (0.3 + 0.95 * wisp));
      lum += band * knots * knots * 1.5 * wisp;
      // A dark lane down the spine of the band, lighter where it is dusty.
      lum *= 1 - 0.72 * Math.exp(-(d * d) / 0.0026) * (0.3 + 0.7 * (1 - wisp));
      const hue = clamp((cloud - 0.4) / 0.4);
      const o = (j * w + i) * 4;
      img.data[o] = Math.round(clampRgb(4 + lum * (28 + 44 * hue)));
      img.data[o + 1] = Math.round(clampRgb(6 + lum * (34 + 16 * hue)));
      img.data[o + 2] = Math.round(clampRgb(15 + lum * (74 + 6 * hue)));
      img.data[o + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1200, 48, 32),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false }),
  );
  mesh.renderOrder = -10;
  return mesh;
}

const clampRgb = (v: number) => Math.min(255, Math.max(0, v));

/** A layer of fixed stars on a far sphere; the whole group turns slowly. */
function stars(o: {
  count: number;
  seed: number;
  size: number;
  opacity: number;
  band: number;
  map?: THREE.Texture;
}): THREE.Points {
  const r = rng(o.seed);
  const pos = new Float32Array(o.count * 3);
  const col = new Float32Array(o.count * 3);
  const tints: RGB[] = [
    [1, 1, 1],
    [0.8, 0.88, 1],
    [1, 0.93, 0.8],
    [0.92, 0.95, 1],
  ];
  for (let i = 0; i < o.count; i++) {
    // Some stars gather along a tilted band, as a galaxy's disc would.
    let y = r() * 2 - 1;
    const theta = r() * Math.PI * 2;
    if (r() < o.band) y = (r() + r() + r() - 1.5) * 0.28;
    const ring = Math.sqrt(1 - y * y);
    let x = Math.cos(theta) * ring;
    let z = Math.sin(theta) * ring;
    let yy = y;
    // Tilt the band so it crosses the sky on a diagonal.
    const tilt = 0.9;
    const ty = yy * Math.cos(tilt) - z * Math.sin(tilt);
    const tz = yy * Math.sin(tilt) + z * Math.cos(tilt);
    yy = ty;
    z = tz;
    x *= 700;
    yy *= 700;
    z *= 700;
    pos[i * 3] = x;
    pos[i * 3 + 1] = yy;
    pos[i * 3 + 2] = z;
    const tint = tints[Math.floor(r() * tints.length)];
    const b = 0.45 + r() * 0.55;
    col[i * 3] = tint[0] * b;
    col[i * 3 + 1] = tint[1] * b;
    col[i * 3 + 2] = tint[2] * b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    map: o.map ?? starSprite(),
    size: o.size,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: o.opacity,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

const RING_IN = 17;
const RING_OUT = 21.5;

/**
 * What is left of the Moon: a thin, faint lane of dust, not a Saturn shelf. The
 * band is deliberately almost transparent — where it crosses the disc the eye
 * should barely notice it — and the rubble instances are what carry the orbit.
 */
function ringDisc(): THREE.Mesh {
  const n = 256;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d")!;
  const img = x.createImageData(n, n);
  const inner = RING_IN / RING_OUT;
  for (let j = 0; j < n; j++) {
    const v = ((j + 0.5) / n) * 2 - 1;
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * 2 - 1;
      const o = (j * n + i) * 4;
      const rad = Math.hypot(u, v);
      const t = (rad - inner) / (1 - inner);
      let a = 0;
      if (t > 0 && t < 1) {
        const edge = step(0, 0.24, t) * step(1, 0.76, t);
        const density = 0.38 + 0.62 * fbm(u * 4.6 + 5, v * 4.6, 7.3, 403, 3);
        a = edge * density * 0.032;
      }
      img.data[o] = 120;
      img.data[o + 1] = 130;
      img.data[o + 2] = 154;
      img.data[o + 3] = Math.round(255 * Math.min(0.032, a));
    }
  }
  x.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(RING_IN, RING_OUT, 192, 6),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** The sparkle between the rocks: dust held in the same thin plane. */
function ringDust(): THREE.Points {
  const n = 1500;
  const r = rng(4801);
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const rad = 17.2 + Math.pow(r(), 0.8) * 4.6;
    const ang = r() * Math.PI * 2;
    pos[i * 3] = Math.cos(ang) * rad;
    pos[i * 3 + 1] = (r() + r() - 1) * 0.18;
    pos[i * 3 + 2] = Math.sin(ang) * rad;
    const v = (0.35 + r() * 0.5) * (0.7 + 0.3 * Math.sin(rad * 2.2 + 0.6));
    col[i * 3] = 0.72 * v;
    col[i * 3 + 1] = 0.78 * v;
    col[i * 3 + 2] = 0.92 * v;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    map: starSprite(),
    size: 1.7,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

/** The caption band: the bottom of the frame sinks into the dark, whatever turns behind. */
function captionShade(): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "rgba(2,3,8,0)");
  g.addColorStop(0.62, "rgba(2,3,8,0)");
  g.addColorStop(0.78, "rgba(2,3,8,0.34)");
  g.addColorStop(1, "rgba(2,3,8,0.56)");
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const height = 2 * Math.tan((FOV / 2) * toRad);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(height * 3, height),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }),
  );
  mesh.position.set(0, 0, -1);
  mesh.renderOrder = 20;
  return mesh;
}

/** A falling star: a tapered streak with a hot head, never a soft beam. */
function streakSprite(): THREE.CanvasTexture {
  const w = 256;
  const h = 48;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const y = h / 2;
  // The tail: a long triangle that narrows away from the head.
  const g = x.createLinearGradient(6, 0, 214, 0);
  g.addColorStop(0, "rgba(190,215,255,0)");
  g.addColorStop(0.55, "rgba(226,238,255,0.22)");
  g.addColorStop(1, "rgba(255,250,238,0.95)");
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(4, y);
  x.lineTo(210, y - 5.5);
  x.lineTo(222, y);
  x.lineTo(210, y + 5.5);
  x.closePath();
  x.fill();
  // The head: a hot core with a short halo.
  const head = x.createRadialGradient(214, y, 0, 214, y, 22);
  head.addColorStop(0, "rgba(255,255,255,1)");
  head.addColorStop(0.22, "rgba(255,248,228,0.8)");
  head.addColorStop(1, "rgba(255,232,196,0)");
  x.fillStyle = head;
  x.fillRect(186, y - 22, 56, 44);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * An impact: a wide white-hot core, a warm halo and a handful of uneven spikes.
 * It is the one thing in the film that turns on in a single frame, so the core
 * has to be broad enough to read as burning rock rather than a lamp switching
 * on, and the spikes have to be short enough not to read as a lens flare.
 */
function impactSprite(): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  const m = s / 2;
  const halo = x.createRadialGradient(m, m, 0, m, m, m);
  halo.addColorStop(0, "rgba(255,255,255,1)");
  halo.addColorStop(0.18, "rgba(255,253,244,1)");
  halo.addColorStop(0.3, "rgba(255,234,186,0.62)");
  halo.addColorStop(0.46, "rgba(255,198,132,0.2)");
  halo.addColorStop(0.7, "rgba(226,152,96,0.05)");
  halo.addColorStop(1, "rgba(150,110,80,0)");
  x.fillStyle = halo;
  x.fillRect(0, 0, s, s);
  const r = rng(6421);
  x.globalCompositeOperation = "lighter";
  for (let i = 0; i < 11; i++) {
    const ang = (i / 11) * Math.PI * 2 + r() * 0.2;
    const len = m * (0.3 + r() * 0.32);
    const g = x.createLinearGradient(m, m, m + Math.cos(ang) * len, m + Math.sin(ang) * len);
    g.addColorStop(0, "rgba(255,250,230,0.85)");
    g.addColorStop(0.5, "rgba(255,220,160,0.2)");
    g.addColorStop(1, "rgba(255,206,140,0)");
    x.strokeStyle = g;
    x.lineWidth = 1.2 + r() * 2;
    x.beginPath();
    x.moveTo(m + Math.cos(ang) * m * 0.16, m + Math.sin(ang) * m * 0.16);
    x.lineTo(m + Math.cos(ang) * len, m + Math.sin(ang) * len);
    x.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The shock of an impact: a soft ring that widens and fades. */
function shockSprite(): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  const m = s / 2;
  const g = x.createRadialGradient(m, m, m * 0.62, m, m, m);
  g.addColorStop(0, "rgba(255,236,196,0)");
  g.addColorStop(0.55, "rgba(255,240,210,0.35)");
  g.addColorStop(0.8, "rgba(255,246,224,0.7)");
  g.addColorStop(1, "rgba(255,240,205,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * The one bright light low in the frame: a far star with a soft halo, hung in
 * the camera's own space so it is there in every wide shot. It is not a lens
 * flare and it is not the sun that lights the planet — it is the reason the
 * lower third is a sky with a light in it, not a field of dots.
 */
/** A small sun: a white-hot disc with a warm bloom, not a ball of brown haze. */
function sunSprite(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  const m = s / 2;
  const g = x.createRadialGradient(m, m, 0, m, m, m);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.22, "rgba(255,252,242,1)");
  g.addColorStop(0.42, "rgba(255,236,200,0.5)");
  g.addColorStop(0.62, "rgba(255,220,178,0.12)");
  g.addColorStop(1, "rgba(255,210,164,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function farStar(): THREE.Group {
  const g = new THREE.Group();
  const sprite = (map: THREE.Texture, color: string, opacity: number, size: number) => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map,
        color,
        transparent: true,
        opacity,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      }),
    );
    s.scale.setScalar(size);
    return s;
  };
  // A very faint wash that lifts the black in the lower frame, and the sun
  // itself with its own bloom.
  const wash = sprite(starSprite(), "#c6d9f7", 0.04, 0.5);
  const disc = sprite(sunSprite(), "#ffffff", 1, 0.038);
  g.add(wash, disc);
  g.position.set(-0.115, -0.2, -1.02);
  g.renderOrder = 12;
  return g;
}

export function buildSpace(duration: number, cuts: number[] = []): BuiltSpaceScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#02030a");

  const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 1, 3000);
  scene.add(camera);
  camera.add(captionShade());
  // One far light, shared by whichever camera is live this shot.
  const distant = farStar();
  camera.add(distant);

  // ---- the sky -----------------------------------------------------------
  const sky = new THREE.Group();
  sky.add(galaxyDome());
  sky.add(stars({ count: 14000, seed: 11, size: 4, opacity: 0.85, band: 0.45 }));
  sky.add(stars({ count: 9000, seed: 17, size: 2.6, opacity: 0.7, band: 0.92 }));
  const mid = stars({ count: 3000, seed: 23, size: 5, opacity: 0.9, band: 0.25 });
  const bright = stars({ count: 2200, seed: 37, size: 14, opacity: 0.95, band: 0.5, map: spikeSprite() });
  sky.add(mid, bright);
  sky.rotation.z = 0.35;
  scene.add(sky);

  // ---- the planet --------------------------------------------------------
  // Earth, seen from orbit: the film's subject, not a body to mistake for the
  // Moon. The ground, the weather and the air are three shells that share one
  // spin axis, so the day-night line sweeps clouds and ocean together.
  const worldTex = earthSurface();
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(PLANET_R, 160, 112),
    new THREE.MeshStandardMaterial({
      map: worldTex.map,
      bumpMap: worldTex.bump,
      bumpScale: 0.7,
      roughness: 0.92,
      metalness: 0,
    }),
  );
  const air = atmosphere();
  const planetPivot = new THREE.Group();
  planetPivot.rotation.z = 0.22;
  planetPivot.add(planet, air);

  // The planet moves inside one group, so the beat where the world tilts can
  // lean the whole system — the disc, the ring and the dust — without tearing
  // the ring off the equator.
  const system = new THREE.Group();
  system.add(planetPivot);
  scene.add(system);

  // ---- the debris ring: what is left of the moon -------------------------
  // Not a Saturn shelf. One faint lane of dust, and a few dozen separate
  // fragments on the old lunar orbit — most of them on the near side, so the
  // rubble reads low in the frame, and only a handful crossing the disc.
  const BELT = 56;
  const rockTex = surface({ look: SURFACE_LOOKS.moon, seed: 13, width: 256, craters: 90, biggest: 0.24 });
  // The sun is tuned for Earth's albedo; the rubble is scaled back so a fragment
  // near the lens is a dark chip against the ring, not a white boulder.
  const beltMat = rockMaterial(rockTex.map, rockTex.bump, 0.4);
  beltMat.color.set("#747a86");
  beltMat.flatShading = true;
  const belt = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), beltMat, BELT);
  const beltSeed = rng(7919);
  const rockObj = new THREE.Object3D();
  const rocks: Array<{ radius: number; angle: number; height: number; size: number; speed: number }> = [];
  for (let i = 0; i < BELT; i++) {
    const near = beltSeed() < 0.72;
    const stray = i % 9 === 5;
    const big = i % 9 === 1;
    // The strays are the old orbit's outside edge: a handful of chips well
    // beyond the dust lane, so the lower frame has lit rubble in it.
    const radius = stray ? 25.5 + beltSeed() * 8.5 : 17.3 + Math.pow(beltSeed(), 1.2) * 6.2;
    let size: number;
    if (stray) {
      size = 0.28 + beltSeed() * 0.4;
    } else if (big) {
      size = 0.46 + beltSeed() * 0.4;
    } else {
      size = 0.16 + Math.pow(beltSeed(), 2) * 0.3;
    }
    rocks.push({
      radius,
      angle: near ? (0.08 + beltSeed() * 0.84) * Math.PI : beltSeed() * Math.PI * 2,
      height: (beltSeed() + beltSeed() - 1) * 0.5,
      size,
      speed: 0.04 + beltSeed() * 0.05,
    });
  }
  const dust = ringDust();
  const ringPlane = new THREE.Group();
  ringPlane.rotation.x = 0.11;
  ringPlane.add(belt, ringDisc(), dust);
  system.add(ringPlane);
  belt.frustumCulled = false;

  // ---- light: one hard sun, and only a trace of ashen fill ---------------
  const sun = new THREE.DirectionalLight("#fff8ee", 3.35);
  sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);
  // A trace of ashen fill keeps the night side a dark ocean rather than a
  // hole cut out of the frame.
  const ashen = new THREE.HemisphereLight("#6f7b98", "#121a28", 0.95);
  scene.add(ashen);

  // ---- one visible event per shot ----------------------------------------
  // shot 0: meteors streak across the field of stars; shot 1: the belt at half
  // the distance, rubble crossing behind the lens; shot 2: the sun swings, the
  // whole system leans, and the day-night line sweeps the disc. Under every one
  // of them a piece of the moon strikes the world and flares for a heartbeat.

  const shotAt = (t: number) => {
    let i = 0;
    for (const c of cuts) if (t >= c) i++;
    return i;
  };
  const shotStart = (shot: number) => (shot > 0 ? cuts[shot - 1]! : 0);
  const shotEnd = (shot: number) => (shot < cuts.length ? cuts[shot]! : duration);

  const meteorTex = streakSprite();
  const meteors: THREE.Sprite[] = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: meteorTex,
        color: "#ffffff",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    m.scale.set(3, 0.36, 1);
    m.visible = false;
    scene.add(m);
    meteors.push(m);
  }

  const impact = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: impactSprite(),
      color: "#fff2d4",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  );
  impact.visible = false;
  scene.add(impact);

  const shock = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: shockSprite(),
      color: "#ffe6b8",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  );
  shock.visible = false;
  scene.add(shock);

  // ---- camera ------------------------------------------------------------
  // One framing per shot, so no two shots of a film are the same picture: the
  // opening orbit, a close pass over the sea, the whole disc turning, and a high
  // pass above the ring where its far side leaves the planet in a dark gap. A
  // longer film reuses a framing from further out, never the same place.
  const shotCameras: THREE.PerspectiveCamera[] = [];
  const POSES: { from: THREE.Vector3; to: THREE.Vector3; aim: THREE.Vector3 }[] = [
    // The whole Earth, taken from the day side: the disc is almost fully lit, so
    // the turn of the world is the subject and this frame is not another dark
    // half-disc like the shots on either side of it.
    { from: new THREE.Vector3(-36, 16, 24), to: new THREE.Vector3(-33, 14, 22), aim: new THREE.Vector3(0, 0.4, 0) },
    { from: new THREE.Vector3(-21, 26, 40), to: new THREE.Vector3(-24, 24, 36), aim: new THREE.Vector3(0, 0.5, 0) },
    { from: new THREE.Vector3(54, 12, -20), to: new THREE.Vector3(48, 11, -18), aim: new THREE.Vector3(0, 1, 0) },
    { from: new THREE.Vector3(30, 20, 60), to: new THREE.Vector3(26, 18, 52), aim: new THREE.Vector3(0, 2, 0) },
  ];
  const makeShotCamera = (shot: number) => {
    const cam = new THREE.PerspectiveCamera(FOV, 9 / 16, 1, 3000);
    cam.add(captionShade());
    // A camera's children only draw when the camera is part of the graph.
    scene.add(cam);
    shotCameras[shot] = cam;
    return cam;
  };
  const probeCam = new THREE.PerspectiveCamera(FOV, 9 / 16, 1, 3000);

  const poseFor = (shot: number, t: number, cam: THREE.PerspectiveCamera): THREE.PerspectiveCamera => {
    if (shot === 0) {
      const rig = spaceRig(t, duration);
      cam.position.copy(rig.camera);
      cam.lookAt(rig.target);
    } else if (shot === 1) {
      // Half the opening orbit: the disc fills the upper half and the belt
      // crosses the frame almost edge-on, so the ring reads as a line of rock.
      const rig = spaceRig(t, duration);
      const k = Math.min(1, Math.max(0, (t - shotStart(1)) / Math.max(0.5, shotEnd(1) - shotStart(1))));
      // Swing the pass a little toward the sun, so this is the bright sea in the
      // film rather than the third dark globe in a row.
      const pos = rig.camera.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.55);
      cam.position.copy(pos).multiplyScalar(0.66 - 0.03 * k);
      // Aim below the disc so the sea fills the lower frame and the limb rides
      // high: this shot is a surface, not another centred globe.
      cam.lookAt(0, -1.2, 0);
    } else {
      const k = Math.min(1, Math.max(0, (t - shotStart(shot)) / Math.max(1, shotEnd(shot) - shotStart(shot))));
      const pose = POSES[(shot - 2) % POSES.length]!;
      const cycle = Math.floor((shot - 2) / POSES.length);
      cam.position.set(
        pose.from.x + (pose.to.x - pose.from.x) * k + 18 * cycle,
        pose.from.y + (pose.to.y - pose.from.y) * k - 9 * cycle,
        pose.from.z + (pose.to.z - pose.from.z) * k + 14 * cycle,
      );
      cam.lookAt(pose.aim.x, pose.aim.y, pose.aim.z);
    }
    cam.updateMatrixWorld();
    return cam;
  };

  const placeShot = (shot: number, t: number): THREE.PerspectiveCamera => {
    const cam = shot === 0 ? camera : shotCameras[shot] ?? makeShotCamera(shot);
    return poseFor(shot, t, cam);
  };

  // Where a strike lands: on the near side of the planet, pushed toward the
  // shadow so the flare reads against rock the sun has already left. Solved
  // once per shot from the pose at the middle of the shot, so the spot sits on
  // the surface instead of sliding across it.
  const FLASH_AT = 0.62;
  const spots: Array<{ pos: THREE.Vector3; dir: THREE.Vector3; dist: number } | undefined> = [];
  const spotFor = (shot: number) => {
    const cached = spots[shot];
    if (cached) return cached;
    const mid = (shotStart(shot) + shotEnd(shot)) / 2;
    poseFor(shot, mid, probeCam);
    const rig = spaceRig(mid, duration);
    const toCam = probeCam.position.clone().sub(rig.planet).normalize();
    // Just past the day-night line, and high enough on the disc that the strike
    // lands on the planet rather than on the ring that crosses in front of it.
    const n = toCam.clone().addScaledVector(rig.sun, -0.45);
    n.y += 0.45;
    n.normalize();
    const pos = n.clone().multiplyScalar(PLANET_R * 0.99);
    const spot = { pos, dir: n, dist: probeCam.position.distanceTo(pos) };
    spots[shot] = spot;
    return spot;
  };

  const update = (t: number) => {
    const shot = cuts.length > 0 ? shotAt(t) : 0;
    const cam = poseFor(shot, t, shot === 0 ? camera : shotCameras[shot] ?? makeShotCamera(shot));
    const rig = spaceRig(t, duration);
    const since = Math.max(0, t - shotStart(shot));
    const kind = cuts.length > 0 ? shot % 3 : -1;
    const grow = 1 - (1 - Math.min(1, since / 1.4)) ** 3;

    // The far light hangs off the live camera. It is skipped in the close pass,
    // where the lower frame is ocean rather than sky.
    if (distant.parent !== cam) cam.add(distant);
    distant.visible = shot !== 1;
    distant.position.set(-0.118, -0.205, -1.02);

    let sunDir = rig.sun.clone();
    if (kind === 2) sunDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.4 * grow);
    sun.position.copy(sunDir).multiplyScalar(200);
    (air.material as THREE.ShaderMaterial).uniforms.sun!.value.copy(sunDir);
    planet.rotation.y = rig.spin;

    // The beat where the world leans: the whole system turns a few degrees
    // against the frame, so the limb and the ring visibly tip.
    system.rotation.z = kind === 2 ? 0.06 * ease.inOut(Math.min(1, since / 2)) : 0;

    // The belt turns on its own clock, so every shot opens on moving rock.
    for (let i = 0; i < BELT; i++) {
      const r = rocks[i]!;
      const a = r.angle + t * r.speed;
      rockObj.position.set(Math.cos(a) * r.radius, r.height, Math.sin(a) * r.radius);
      rockObj.scale.setScalar(r.size);
      rockObj.rotation.set(a, a * 1.3, a * 0.7);
      rockObj.updateMatrix();
      belt.setMatrixAt(i, rockObj.matrix);
    }
    belt.instanceMatrix.needsUpdate = true;
    dust.rotation.y = t * 0.16;

    // ---- the strike this shot carries --------------------------------------
    const spot = spotFor(shot);
    const age = since - FLASH_AT;
    const hard = age >= 0 ? (age < 0.09 ? 1 : Math.exp(-(age - 0.09) * 5)) : 0;
    const size = 0.1 * 2 * spot.dist * Math.tan((FOV / 2) * toRad);
    impact.visible = hard > 0.004;
    if (impact.visible) {
      impact.position.copy(spot.pos).addScaledVector(spot.dir, size * 0.36);
      impact.scale.setScalar(size * (1 + 0.8 * Math.min(1, Math.max(0, age) * 2.2)));
      (impact.material as THREE.SpriteMaterial).opacity = hard;
    }
    shock.visible = age >= 0 && age < 0.9;
    if (shock.visible) {
      const k = Math.min(1, age / 0.9);
      shock.position.copy(spot.pos).addScaledVector(spot.dir, size * (0.36 + 0.3 * k));
      shock.scale.setScalar(size * (0.55 + 1.3 * k));
      (shock.material as THREE.SpriteMaterial).opacity = 0.34 * (1 - k);
    }

    // 1. Meteors: three streaks cross the upper sky on their own phase, in the
    //    opening shot's frame. Placed in the live camera's space, so a cut
    //    never leaves them behind.
    const meteorOn = kind === 0;
    for (const [i, m] of meteors.entries()) {
      m.visible = meteorOn;
      if (!meteorOn) continue;
      const period = 2.1 + i * 0.6;
      const p = ((t + i * 1.13) % period) / period;
      const half = 30 * Math.tan((FOV / 2) * toRad);
      m.position
        .set(lerp(-0.95, 0.95, p) * half * (9 / 16), (0.62 - i * 0.16 - p * 0.42) * half, -30)
        .applyMatrix4(cam.matrixWorld);
      m.scale.set(3.2, 0.24, 1);
      (m.material as THREE.SpriteMaterial).opacity = 0.92 * Math.sin(Math.PI * p) * Math.min(1, grow * 2);
      m.material.rotation = -0.42;
    }

    // The stars turn slowly and breathe a little, so the field is never still.
    sky.rotation.y = t * 0.006;
    sky.rotation.x = Math.sin(t * 0.05) * 0.03;
    (bright.material as THREE.PointsMaterial).opacity = 0.85 + 0.15 * Math.sin(t * 1.7);
    (mid.material as THREE.PointsMaterial).opacity = 0.86 + 0.1 * Math.sin(t * 0.9 + 1.3);
  };
  update(0);

  return { scene, camera, update, placeShot: cuts.length > 0 ? placeShot : undefined };
}
