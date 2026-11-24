/**
 * scene/space.ts — the `space` stage: one orbital view of a planet and its moon.
 *
 * Built for *What if the Moon disappeared?* and any story whose subject is a
 * rocky world seen from space. A cratered planet hangs in the upper two thirds
 * under one hard sun, so both the lit limb and the shadow side show; a smaller
 * companion drifts beside it; the stars turn behind. The lower third is dark
 * space, because that is where captions land.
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
const MOON_R = 2.9;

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
 * (distance), and the moon's own drift. The orbit also moves the sun across the
 * disc, which is the terminator shifting.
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

  // The moon circles on a tilted ring and stays on the far side of the lit limb.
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
          db = lerp(-0.07, 0.12, wall);
        } else {
          dh = rimH * Math.exp(-(q - 1) * 2.6);
          db = 0.12 * Math.exp(-(q - 1) * 3.2) * Math.min(1, rad * 14);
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

/** A layer of fixed stars on a far sphere; the whole group turns slowly. */
function stars(o: { count: number; seed: number; size: number; opacity: number; band: number }): THREE.Points {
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
    map: starSprite(),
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

/** The caption band: the bottom of the frame sinks into the dark, whatever turns behind. */
function captionShade(): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "rgba(2,3,8,0)");
  g.addColorStop(0.56, "rgba(2,3,8,0)");
  g.addColorStop(0.7, "rgba(2,3,8,0.6)");
  g.addColorStop(1, "rgba(2,3,8,0.82)");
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

export function buildSpace(duration: number, cuts: number[] = []): BuiltSpaceScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#02030a");

  const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 1, 3000);
  scene.add(camera);
  camera.add(captionShade());

  // ---- the stars ---------------------------------------------------------
  const sky = new THREE.Group();
  sky.add(stars({ count: 14000, seed: 11, size: 3, opacity: 0.8, band: 0.45 }));
  const mid = stars({ count: 3000, seed: 23, size: 4.4, opacity: 0.9, band: 0.25 });
  const bright = stars({ count: 380, seed: 37, size: 7, opacity: 1, band: 0.1 });
  sky.add(mid, bright);
  sky.rotation.z = 0.35;
  scene.add(sky);

  // ---- the planet --------------------------------------------------------
  const look = SURFACE_LOOKS.moon;
  const worldTex = surface({ look, seed: 5, width: 2048, craters: 2600, biggest: 0.3 });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(PLANET_R, 160, 112), rockMaterial(worldTex.map, worldTex.bump, 3));
  planet.rotation.z = 0.28;
  const planetPivot = new THREE.Group();
  planetPivot.add(planet);
  scene.add(planetPivot);

  // ---- its companion -----------------------------------------------------
  const moonTex = surface({
    look: { light: [0.56, 0.53, 0.49], dark: [0.24, 0.23, 0.23], plains: 0.34 },
    seed: 19,
    width: 1024,
    craters: 700,
    biggest: 0.34,
  });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(MOON_R, 96, 64), rockMaterial(moonTex.map, moonTex.bump, 2.2));
  scene.add(moon);

  // A debris belt around the world. Without it the planet and the moon are two
  // spheres in a black frame; with it there is a place around them, and the
  // rocks move under every shot.
  const BELT = 240;
  const belt = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: "#8a8e96", roughness: 1, flatShading: true }),
    BELT,
  );
  const beltSeed = rng(7919);
  const rockObj = new THREE.Object3D();
  const rocks: Array<{ radius: number; angle: number; height: number; size: number; speed: number }> = [];
  for (let i = 0; i < BELT; i++) {
    rocks.push({
      radius: 12 + beltSeed() * 13,
      angle: beltSeed() * Math.PI * 2,
      height: (beltSeed() - 0.5) * 4.2,
      size: 0.055 + beltSeed() * 0.19,
      speed: 0.035 + beltSeed() * 0.05,
    });
  }
  scene.add(belt);

  // ---- light: one hard sun, and only a trace of ashen fill ---------------
  const sun = new THREE.DirectionalLight("#fff4e4", 2.2);
  sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);
  const ashen = new THREE.HemisphereLight("#6c7690", "#10131c", 0.6);
  scene.add(ashen);

  // ---- one visible event per shot ----------------------------------------
  // shot 0: meteors streak across the field of stars; shot 1: the moon drifts
  // in and its lit rim flares; shot 2: the sun swings, and the planet's
  // day-night line sweeps visibly across the disc. All are dark at t=0.
  const shotAt = (t: number) => {
    let i = 0;
    for (const c of cuts) if (t >= c) i++;
    return i;
  };
  const shotStart = (shot: number) => (shot > 0 ? cuts[shot - 1] : 0);

  const meteorTex = starSprite();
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
    m.scale.set(9, 0.7, 1);
    m.material.rotation = -0.38;
    m.visible = false;
    scene.add(m);
    meteors.push(m);
  }

  const moonGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: starSprite(),
      color: "#fff2dc",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  );
  moonGlow.scale.set(16, 16, 1);
  moonGlow.visible = false;
  scene.add(moonGlow);

  const flare = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: starSprite(),
      color: "#fff6e2",
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  flare.scale.set(30, 30, 1);
  scene.add(flare);

  // ---- camera ------------------------------------------------------------
  // One framing per shot, so no two shots of a film are the same picture:
  // shot 0 is the approved orbit, shot 1 a close pass by the moon, shot 2 from
  // beneath the planet, shot 3 a far wide with both bodies in frame, shot 4
  // from the sun side into the shadowed limb, shot 5 from high above the ring.
  // A longer film reuses a framing from further out, never the same place.
  const shotCameras: THREE.PerspectiveCamera[] = [];
  const POSES: { from: THREE.Vector3; to: THREE.Vector3; aim: THREE.Vector3 }[] = [
    { from: new THREE.Vector3(8, -31, 31), to: new THREE.Vector3(6, -27, 25), aim: new THREE.Vector3(0, 4, 0) },
    { from: new THREE.Vector3(-36, 13, 64), to: new THREE.Vector3(-31, 12, 58), aim: new THREE.Vector3(0, 1, 0) },
    { from: new THREE.Vector3(-58, 7, 8), to: new THREE.Vector3(-50, 6.4, 7), aim: new THREE.Vector3(0, 0, 0) },
    { from: new THREE.Vector3(4, 47, 27), to: new THREE.Vector3(3, 42, 23), aim: new THREE.Vector3(0, 0, 0) },
  ];
  const placeShot = (shot: number, t: number): THREE.PerspectiveCamera => {
    if (shot === 0) {
      const rig = spaceRig(t, duration);
      camera.position.copy(rig.camera);
      camera.lookAt(rig.target);
      return camera;
    }
    const cam = shotCameras[shot] ?? (shotCameras[shot] = new THREE.PerspectiveCamera(FOV, 9 / 16, 1, 3000));
    if (shot === 1) {
      // The close pass has to follow the moon; it does.
      const rig = spaceRig(t, duration);
      cam.position.copy(rig.moon).add(new THREE.Vector3(3.4, 2.6, 8.2));
      cam.lookAt(rig.moon);
      return cam;
    }
    const k = Math.min(1, t / Math.max(1, duration));
    const pose = POSES[(shot - 2) % POSES.length];
    const cycle = Math.floor((shot - 2) / POSES.length);
    cam.position.set(
      pose.from.x + (pose.to.x - pose.from.x) * k + 18 * cycle,
      pose.from.y + (pose.to.y - pose.from.y) * k - 9 * cycle,
      pose.from.z + (pose.to.z - pose.from.z) * k + 14 * cycle,
    );
    cam.lookAt(pose.aim.x, pose.aim.y, pose.aim.z);
    return cam;
  };

  const update = (t: number) => {
    const rig = spaceRig(t, duration);
    camera.position.copy(rig.camera);
    camera.lookAt(rig.target);

    // ---- the event this shot opens with ----------------------------------
    const kind = cuts.length > 0 ? shotAt(t) % 3 : -1;
    const since = Math.max(0, t - shotStart(shotAt(t)));
    const grow = 1 - (1 - Math.min(1, since / 1.4)) ** 3;

    let sunDir = rig.sun.clone();
    if (kind === 2) sunDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.4 * grow);
    sun.position.copy(sunDir).multiplyScalar(200);
    planet.rotation.y = rig.spin;
    moon.position.copy(rig.moon);
    moon.rotation.y = t * 0.06;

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

    // A flare at the sun's shoulder brightens under every framing, and swells
    // in the shot where the terminator swings.
    flare.position.copy(sunDir).multiplyScalar(110);
    const fp = 1 - (t % 2.8) / 2.8;
    flare.scale.setScalar(30 + 22 * fp + (kind === 2 ? 26 * grow : 0));
    (flare.material as THREE.SpriteMaterial).opacity = 0.28 + 0.36 * fp + (kind === 2 ? 0.3 * grow : 0);

    // 1. Meteors: three streaks cross the upper sky on their own phase, in the
    //    opening shot's frame.
    const meteorOn = kind === 0;
    for (const [i, m] of meteors.entries()) {
      m.visible = meteorOn;
      if (!meteorOn) continue;
      const p = (t * 0.5 + i * 0.37) % 1;
      m.position.set(
        camera.position.x - 16 + p * 30 + i * 2,
        camera.position.y + 13 - p * 11,
        camera.position.z - 24,
      );
      (m.material as THREE.SpriteMaterial).opacity = 0.85 * Math.sin(Math.PI * p) * Math.min(1, grow * 2);
      m.material.rotation = -0.5;
    }

    // 2. The moon drifts closer and its lit rim flares.
    const moonOn = kind === 1;
    moon.scale.setScalar(moonOn ? 1 + 0.45 * grow : 1);
    moonGlow.visible = moonOn;
    if (moonOn) {
      moonGlow.position.copy(rig.moon);
      moonGlow.scale.setScalar(MOON_R * 3.1 * (1 + 0.4 * grow));
      (moonGlow.material as THREE.SpriteMaterial).opacity = 0.55 * grow;
    }

    // The stars turn slowly and breathe a little, so the field is never still.
    sky.rotation.y = t * 0.006;
    sky.rotation.x = Math.sin(t * 0.05) * 0.03;
    (bright.material as THREE.PointsMaterial).opacity = 0.82 + 0.18 * Math.sin(t * 1.7);
    (mid.material as THREE.PointsMaterial).opacity = 0.86 + 0.1 * Math.sin(t * 0.9 + 1.3);
  };
  update(0);

  return { scene, camera, update, placeShot: cuts.length > 0 ? placeShot : undefined };
}
