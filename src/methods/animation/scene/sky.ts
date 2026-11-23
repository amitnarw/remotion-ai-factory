/**
 * scene/sky.ts — the `sky` stage: one endless day, seen from a low hill.
 *
 * Built for *Endless Day*: the sun crosses the upper frame but never sets. The
 * horizon is a layered ridge, the ground is a calm meadow, and cloud banks
 * drift across the light. The lower quarter stays dark and quiet because that
 * is where captions land.
 *
 * Same rules as the sea stage: the sky is a sphere, the sun is a soft sprite
 * stack (never a clipped white disc), and every value is a function of t. No
 * Math.random; all texture noise comes from the seeded rng in kit.ts.
 */
import * as THREE from "three";
import { keys, radialGlow, rng, skySphere } from "./kit";

export interface BuiltSkyScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
}

const FOV = 38;
const CAM = { x: 0.4, y: 3.1, z: 0 };

/** A soft, lumpy cloud bank. Painted once; the planes only move. */
function cloudTexture(seed: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const r = rng(seed);
  x.clearRect(0, 0, w, h);
  // A wide base glow, then stacked puffs so the edge is never a hard oval.
  const base = x.createRadialGradient(w / 2, h * 0.62, 10, w / 2, h * 0.62, w * 0.42);
  base.addColorStop(0, "rgba(255,248,236,0.55)");
  base.addColorStop(0.55, "rgba(255,244,226,0.3)");
  base.addColorStop(1, "rgba(255,240,220,0)");
  x.fillStyle = base;
  x.fillRect(0, 0, w, h);
  for (let i = 0; i < 34; i++) {
    const px = w * (0.12 + r() * 0.76);
    const py = h * (0.36 + r() * 0.34);
    const rr = 18 + r() * 54;
    const g = x.createRadialGradient(px, py, 0, px, py, rr);
    g.addColorStop(0, `rgba(255,251,242,${0.32 + r() * 0.38})`);
    g.addColorStop(1, "rgba(255,246,232,0)");
    x.fillStyle = g;
    x.beginPath();
    x.arc(px, py, rr, 0, Math.PI * 2);
    x.fill();
  }
  // Fade every edge to zero so a moving plane never shows a straight seam.
  x.globalCompositeOperation = "destination-in";
  x.save();
  x.translate(w / 2, h / 2);
  x.scale(2, 1);
  const mask = x.createRadialGradient(0, 0, 0, 0, 0, h * 0.5);
  mask.addColorStop(0, "rgba(0,0,0,1)");
  mask.addColorStop(0.7, "rgba(0,0,0,0.85)");
  mask.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = mask;
  x.fillRect(-w / 2, -h / 2, w, h);
  x.restore();
  x.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * A seamless grass field. `paintTexture` in the kit is not tileable, and this
 * stage repeats its ground 30x, so a non-tiling texture would draw its own
 * rectangular seams across the near field. Every blob is drawn nine times
 * (with wrap offsets) so the tiles join.
 */
function grassTexture(o: {
  base: string;
  tints: string[];
  seed: number;
  speck: number;
  size: number;
}): THREE.CanvasTexture {
  const n = o.size;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d")!;
  const r = rng(o.seed);
  x.fillStyle = o.base;
  x.fillRect(0, 0, n, n);
  const wrapped = (px: number, py: number, radius: number, paint: (cx: number, cy: number) => void) => {
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) paint(px + ox * n, py + oy * n);
    }
  };
  for (let i = 0; i < 340; i++) {
    const tint = o.tints[Math.floor(r() * o.tints.length)];
    const px = r() * n;
    const py = r() * n;
    const rr = (8 + r() * 52) * (n / 512);
    const alpha = 0.3 + r() * 0.35;
    wrapped(px, py, rr, (cx, cy) => {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, rr);
      g.addColorStop(0, tint);
      g.addColorStop(1, tint.replace(/[\d.]+\)$/, "0)"));
      x.globalAlpha = alpha;
      x.fillStyle = g;
      x.beginPath();
      x.arc(cx, cy, rr, 0, Math.PI * 2);
      x.fill();
    });
  }
  x.globalAlpha = 1;
  for (let i = 0; i < o.speck; i++) {
    x.fillStyle = r() > 0.5 ? "rgba(96,84,66,0.12)" : "rgba(255,250,238,0.16)";
    const px = r() * n;
    const py = r() * n;
    wrapped(px, py, 0, (cx, cy) => x.fillRect(cx, cy, 2, 2));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** The sun's disc: a solid core with a two-step soft rim, not just a glow. */
function discTexture(): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,254,248,1)");
  g.addColorStop(0.55, "rgba(255,251,235,1)");
  g.addColorStop(0.66, "rgba(255,246,218,0.92)");
  g.addColorStop(0.78, "rgba(255,238,198,0.4)");
  g.addColorStop(0.9, "rgba(255,236,196,0.12)");
  g.addColorStop(1, "rgba(255,236,196,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * The crest profile, 0..1 of a ridge's height, at u across the ridge. The ridge
 * mesh and the trees standing on it read the same function, so a tree's base is
 * always on the crest instead of floating over it.
 */
function crest(u: number, seed: number): number {
  const r = rng(seed);
  const phase = r() * Math.PI * 2;
  const phase2 = r() * Math.PI * 2;
  // Two slow sines (a broad hill) plus a small seeded ripple (the crest).
  const broad = 0.55 + 0.31 * Math.sin(u * Math.PI * 2.1 + phase);
  const ripple = 0.14 * Math.sin(u * Math.PI * 7.3 + phase2) + 0.06 * Math.sin(u * Math.PI * 17 + phase);
  return Math.max(0, broad + ripple);
}

/** A filled ridge silhouette: x across, y up from the horizon. */
function ridge(o: {
  width: number;
  height: number;
  seed: number;
  color: string;
  z: number;
  opacity?: number;
}): THREE.Mesh {
  const n = 90;
  const shape = new THREE.Shape();
  shape.moveTo(-o.width / 2, 0);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    shape.lineTo(-o.width / 2 + u * o.width, o.height * crest(u, o.seed));
  }
  shape.lineTo(o.width / 2, 0);
  shape.closePath();
  const mesh = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({
      color: o.color,
      transparent: o.opacity !== undefined,
      opacity: o.opacity ?? 1,
      depthWrite: o.opacity === undefined,
      toneMapped: false,
      fog: false,
    }),
  );
  mesh.position.set(0, 0, o.z);
  return mesh;
}

/**
 * A distant conifer, drawn as three stacked triangles of one colour. At ridge
 * distance the trunk is not visible, so none is drawn — the silhouette is the
 * whole point. `h` is the tree's height in world units.
 */
function conifer(h: number, color: string): THREE.Mesh {
  const shape = new THREE.Shape();
  const tiers: [number, number, number][] = [
    [0.34, 0, 0.46],
    [0.27, 0.3, 0.72],
    [0.18, 0.56, 1],
  ];
  for (const [half, base, top] of tiers) {
    shape.moveTo(-half * h, base * h);
    shape.lineTo(half * h, base * h);
    shape.lineTo(0, top * h);
    shape.closePath();
  }
  return new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false }),
  );
}

/**
 * A stand of trees on a ridge's crest. `spread` is the u range they occupy, so
 * the same ridge can carry a close clump and a far one without hard-coding x.
 */
function stand(o: {
  width: number;
  height: number;
  seed: number;
  z: number;
  color: string;
  trees: [number, number][];
}): THREE.Group {
  const group = new THREE.Group();
  for (const [u, h] of o.trees) {
    const tree = conifer(h, o.color);
    tree.position.set(-o.width / 2 + u * o.width, o.height * crest(u, o.seed), 0);
    group.add(tree);
  }
  group.position.set(0, 0, o.z);
  return group;
}

export function buildSky(duration: number): BuiltSkyScene {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#cdd9c8", 130, 720);

  const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.1, 2000);
  camera.position.set(CAM.x, CAM.y, CAM.z);

  // ---- sky ---------------------------------------------------------------
  const sky = skySphere(
    scene,
    [
      [0.0, "#3c6f95"],
      [0.3, "#4f83ab"],
      [0.43, "#7faabf"],
      [0.475, "#d8d6b6"],
      [0.49, "#f0d8a8"],
      [0.5, "#f6e3b6"],
      [0.515, "#e8d3a6"],
      [0.53, "#b8c9c0"],
      [0.56, "#8fb8c8"],
      [0.6, "#6ba3c4"],
      [0.68, "#4f8bb8"],
      [0.78, "#3f7bab"],
      [1.0, "#2f6392"],
    ],
    900,
  );
  sky.renderOrder = -1;

  // ---- the sun, holding above the ridge --------------------------------
  const sun = new THREE.Group();
  const core = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: discTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  core.scale.set(26, 26, 1);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,249,228,0.85)", "rgba(255,242,204,0.42)", "rgba(255,236,190,0)"),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  halo.scale.set(62, 62, 1);
  const bloom = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,238,200,0.4)", "rgba(255,234,196,0.2)", "rgba(255,236,196,0)"),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  bloom.scale.set(150, 150, 1);
  sun.add(bloom, halo, core);
  sun.position.set(-34, 56, -330);
  scene.add(sun);

  // The light's footprint on the horizon: a wide, low glow that sits behind the
  // ridges, so it brightens the haze without painting a band over the hills.
  const horizonGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,238,196,0.55)", "rgba(255,232,188,0.24)", "rgba(255,236,196,0)"),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  horizonGlow.scale.set(520, 190, 1);
  horizonGlow.position.set(-24, 10, -700);
  scene.add(horizonGlow);

  // ---- horizon ridges ----------------------------------------------------
  // Haze first: the farthest layer is only a shade off the sky, so it reads as
  // distance rather than as a pale plate with a hard bottom edge.
  const farRidge = ridge({ width: 1900, height: 40, seed: 11, color: "#c2cdc2", z: -760, opacity: 0.9 });
  const hazeRidge = ridge({ width: 1700, height: 34, seed: 17, color: "#a2b2a5", z: -680, opacity: 0.9 });
  const treeRidge = ridge({ width: 1500, height: 30, seed: 29, color: "#5c7060", z: -540 });
  const midHill = ridge({ width: 1200, height: 20, seed: 53, color: "#47573f", z: -360 });
  const lowHill = ridge({ width: 900, height: 8, seed: 71, color: "#3c4a35", z: -220 });
  scene.add(farRidge, hazeRidge, treeRidge, midHill, lowHill);

  // Trees on the middle hill: the scale cue that says this is a hill and not a
  // wall. They sit on the crest, so a nearer ridge can pass in front of them.
  const trees = stand({
    width: 1200,
    height: 20,
    seed: 53,
    z: -359,
    color: "#2f3c31",
    trees: [
      [0.455, 13],
      [0.475, 10],
      [0.5, 15],
      [0.53, 11],
      [0.55, 8],
    ],
  });
  scene.add(trees);

  // ---- ground ------------------------------------------------------------
  const groundTex = grassTexture({
    base: "#5d6a4c",
    tints: ["rgba(126,141,94,0.6)", "rgba(78,91,62,0.62)", "rgba(157,158,112,0.36)", "rgba(60,72,51,0.5)"],
    seed: 7,
    speck: 1400,
    size: 1024,
  });
  groundTex.repeat.set(12, 12);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600, 1, 1),
    new THREE.MeshBasicMaterial({ map: groundTex, toneMapped: false, fog: true }),
  );
  ground.rotation.x = -Math.PI / 2;
  // Far enough back to pass behind every ridge, so no ridge stands on a seam.
  ground.position.set(0, 0, -700);
  scene.add(ground);

  // The near field is only ~20 units of the ground plane, so one shared texture
  // tile would cover the whole lower half in a single flat colour. This plane
  // repeats 30x over 420 units and carries the grass detail the camera can
  // actually resolve, at a touch less light because the caption band sits on it.
  const nearTex = grassTexture({
    base: "#55613f",
    tints: ["rgba(112,126,80,0.5)", "rgba(72,84,56,0.55)", "rgba(140,143,98,0.34)"],
    seed: 23,
    speck: 2600,
    size: 1024,
  });
  nearTex.repeat.set(30, 30);
  const nearGround = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 170, 1, 1),
    new THREE.MeshBasicMaterial({ map: nearTex, toneMapped: false, fog: true }),
  );
  nearGround.rotation.x = -Math.PI / 2;
  nearGround.position.set(0, 0.004, -52);
  scene.add(nearGround);

  // Raking shadow bands: the low sun lies across the meadow in long streaks, so
  // the near field is not one flat green slab. They drift a little slower than
  // the camera, which is what gives the meadow its parallax.
  const bands: Array<{ mesh: THREE.Mesh; x: number; speed: number }> = [];
  const bandMat = new THREE.MeshBasicMaterial({
    color: "#2e3a2b",
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  for (let i = 0; i < 7; i++) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(520, 7 + i * 3), bandMat.clone());
    // Nearer streaks are wider and a touch darker, as perspective would make them.
    (mesh.material as THREE.MeshBasicMaterial).opacity = 0.1 + i * 0.014;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(-120 + i * 45, 0.01 + i * 0.001, -110 - i * 42);
    scene.add(mesh);
    bands.push({ mesh, x: mesh.position.x, speed: 0.18 + i * 0.05 });
  }

  // A darker near field for the caption band: no bright texture under the words.
  const apronMat = new THREE.MeshBasicMaterial({ color: "#3f4a37", transparent: true, opacity: 0.55, toneMapped: false, fog: false });
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(600, 120), apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.02, -60);
  scene.add(apron);

  // ---- clouds ------------------------------------------------------------
  // Every bank sits beyond the sun (z −410 … −540), so the sun always draws in
  // front of the cloud it is nearest to. Earlier the sun sat inside the bank and
  // vanished behind it.
  const layers: Array<{ mesh: THREE.Mesh; x: number; speed: number }> = [];
  const bank = cloudTexture(41);
  const cloudRows = [
    { x: -46, y: 74, z: -430, scale: 1.15, opacity: 0.45, speed: 1.2 },
    { x: 48, y: 54, z: -470, scale: 0.9, opacity: 0.5, speed: 2.1 },
    { x: 8, y: 96, z: -520, scale: 1.5, opacity: 0.3, speed: 0.85 },
    { x: -22, y: 42, z: -410, scale: 0.6, opacity: 0.55, speed: 2.7 },
    { x: 70, y: 66, z: -450, scale: 0.95, opacity: 0.4, speed: 1.6 },
  ];
  for (const row of cloudRows) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(76 * row.scale, 30 * row.scale),
      new THREE.MeshBasicMaterial({
        map: bank,
        transparent: true,
        opacity: row.opacity,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    mesh.position.set(row.x, row.y, row.z);
    scene.add(mesh);
    layers.push({ mesh, x: row.x, speed: row.speed });
  }

  // ---- camera ------------------------------------------------------------
  const pitch = -2.0;
  const yawX = Math.sin((pitch * Math.PI) / 180);
  const look = (cam: THREE.PerspectiveCamera) => {
    cam.lookAt(cam.position.x, cam.position.y + yawX * 90, cam.position.z - 90);
  };
  look(camera);

  const update = (t: number) => {
    // Two deliberate moves: a lateral drift and a slow crane up. The horizon
    // stays fixed in frame, as in the sea stage.
    const drift = keys(t, [
      [0, -0.9],
      [duration * 0.55, 0.4],
      [duration, 1.1],
    ], (x) => x);
    const crane = keys(t, [
      [0, 0],
      [duration * 0.5, 0.34],
      [duration, 0.14],
    ], (x) => x);
    camera.position.set(CAM.x + drift, CAM.y + crane, CAM.z);
    look(camera);

    // The sun arcs slowly and never dips below the ridge: the endless day.
    const progress = duration > 0 ? t / duration : 0;
    const sunX = -30 + progress * 58;
    sun.position.set(sunX, 50 + Math.sin(progress * Math.PI) * 7, -330);
    const coreSize = 26 + Math.sin(t * 0.55) * 0.8;
    core.scale.set(coreSize, coreSize, 1);
    const haloSize = 62 + Math.sin(t * 0.4 + 0.6) * 4;
    halo.scale.set(haloSize, haloSize, 1);
    horizonGlow.position.x = sunX * 0.8;

    for (const c of layers) {
      c.mesh.position.x = c.x + t * c.speed;
    }
    for (const b of bands) {
      b.mesh.position.x = b.x + t * b.speed;
    }

    // A faint breathing in the ground light keeps the lower band alive without
    // putting a bright object where the captions land.
    apronMat.opacity = 0.5 + 0.05 * Math.sin(t * 0.7);
  };
  update(0);

  return { scene, camera, update };
}
