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
import { conifer, gradientTexture, keys, radialGlow, rng, seamlessTexture, skySphere } from "./kit";

export interface BuiltSkyScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
  /** Place (and lazily create) the camera for shot N. */
  placeShot?: (shot: number, t: number) => THREE.PerspectiveCamera;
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
 * A seamless grass field. The stage repeats its ground 30x, so a non-tiling
 * texture would draw its own rectangular seams across the near field; the kit's
 * `seamlessTexture` wraps every blob.
 */
function grassTexture(o: {
  base: string;
  tints: string[];
  seed: number;
  speck: number;
  size: number;
}): THREE.CanvasTexture {
  return seamlessTexture(o);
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

/**
 * A broadleaf silhouette: a short trunk under overlapping crowns. The upper
 * crowns catch the low sun, so the crown is two tones rather than one flat cut
 * out — at meadow distance the outline carries the tree, but the lit top stops
 * it reading as a paper shape.
 */
function broadleaf(h: number, mat: THREE.Material, bark: THREE.Material = mat): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.PlaneGeometry(0.042 * h, 0.5 * h), bark);
  trunk.position.y = 0.25 * h;
  group.add(trunk);
  const crowns: [number, number, number][] = [
    [0, 0.72, 0.26],
    [-0.16, 0.63, 0.2],
    [0.16, 0.65, 0.19],
    [0.04, 0.83, 0.18],
    [-0.08, 0.56, 0.17],
    [0.12, 0.52, 0.15],
  ];
  const lit = sunward(mat, 1.16);
  for (const [x, y, r] of crowns) {
    const crown = new THREE.Mesh(new THREE.CircleGeometry(r * h, 18), y > 0.68 ? lit : mat);
    crown.position.set(x * h, y * h, 0);
    group.add(crown);
  }
  return group;
}

/** A copy of a flat colour, lifted toward the light. */
function sunward(mat: THREE.Material, k: number): THREE.Material {
  const lifted = mat.clone() as THREE.MeshBasicMaterial;
  lifted.color.multiplyScalar(k);
  return lifted;
}

/** A low bush: three overlapping crowns at ground level. */
function shrub(h: number, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const crowns: [number, number, number][] = [
    [-0.22, 0.3, 0.42],
    [0.2, 0.28, 0.38],
    [0, 0.4, 0.46],
  ];
  const lit = sunward(mat, 1.18);
  for (const [x, y, r] of crowns) {
    const crown = new THREE.Mesh(new THREE.CircleGeometry(r * h, 16), y > 0.36 ? lit : mat);
    crown.position.set(x * h, y * h, 0);
    group.add(crown);
  }
  return group;
}

/**
 * Large soft cloud shadows for the meadow. Blobs are drawn nine times with
 * wrap offsets, so the plane can be tiled and still drift without a seam.
 */
function shadeTexture(seed: number): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const x = c.getContext("2d")!;
  const r = rng(seed);
  for (let i = 0; i < 12; i++) {
    const px = r() * s;
    const py = r() * s;
    const rad = 52 + r() * 128;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const g = x.createRadialGradient(px + ox * s, py + oy * s, 0, px + ox * s, py + oy * s, rad);
        g.addColorStop(0, "rgba(22, 33, 21, 0.5)");
        g.addColorStop(1, "rgba(22, 33, 21, 0)");
        x.fillStyle = g;
        x.fillRect(px + ox * s - rad, py + oy * s - rad, rad * 2, rad * 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Big irregular patches of dry and dark grass for the near field, tileable. */
function fieldTexture(seed: number): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const x = c.getContext("2d")!;
  const r = rng(seed);
  const tones = [
    "rgba(126, 128, 82, 0.34)",
    "rgba(73, 86, 55, 0.36)",
    "rgba(150, 143, 94, 0.26)",
    "rgba(96, 108, 69, 0.3)",
  ];
  for (let i = 0; i < 34; i++) {
    const px = r() * s;
    const py = r() * s;
    const rad = 26 + r() * 88;
    const tone = tones[i % tones.length]!;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const cx = px + ox * s;
        const cy = py + oy * s;
        const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, tone);
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        x.fillStyle = g;
        x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** A trodden path: dirt down the middle, fading to nothing at both edges. */
function pathTexture(): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const x = c.getContext("2d")!;
  const r = rng(83);
  x.fillStyle = "#8a7d63";
  x.fillRect(0, 0, s, s);
  for (let i = 0; i < 90; i++) {
    const px = r() * s;
    const py = r() * s;
    const rad = 5 + r() * 26;
    const tone = r() > 0.5 ? "rgba(112, 101, 79, 0.5)" : "rgba(158, 146, 116, 0.4)";
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const cx = px + ox * s;
        const cy = py + oy * s;
        const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, tone);
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        x.fillStyle = g;
        x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
    }
  }
  // Soft edges across the path (u), so it never shows a cut line.
  x.globalCompositeOperation = "destination-in";
  const fade = x.createLinearGradient(0, 0, s, 0);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(0.18, "rgba(0,0,0,0.85)");
  fade.addColorStop(0.82, "rgba(0,0,0,0.85)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = fade;
  x.fillRect(0, 0, s, s);
  x.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** One tuft of tall grass: three thin blades sharing a base. */
function tuft(h: number, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const lean = (i - 1) * 0.13;
    const shape = new THREE.Shape();
    shape.moveTo(-0.05, 0);
    shape.lineTo(lean, h * (0.75 + i * 0.12));
    shape.lineTo(0.055, 0);
    shape.closePath();
    group.add(new THREE.Mesh(new THREE.ShapeGeometry(shape), mat));
  }
  return group;
}

/** A bird: two short strokes, drawn dark, so a flock reads at distance. */
function birdTexture(): THREE.CanvasTexture {
  const s = 64;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  x.strokeStyle = "rgba(32,39,33,0.92)";
  x.lineWidth = 5;
  x.lineCap = "round";
  x.beginPath();
  x.moveTo(6, 40);
  x.quadraticCurveTo(20, 22, 32, 36);
  x.quadraticCurveTo(44, 22, 58, 40);
  x.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildSky(duration: number, cuts: number[] = []): BuiltSkyScene {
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
      [0.43, 9],
      [0.455, 13],
      [0.475, 10],
      [0.5, 15],
      [0.53, 11],
      [0.55, 8],
      [0.575, 12],
      [0.6, 7],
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
  nearTex.repeat.set(72, 29);
  const nearGround = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 170, 1, 1),
    new THREE.MeshBasicMaterial({ map: nearTex, toneMapped: false, fog: true }),
  );
  nearGround.rotation.x = -Math.PI / 2;
  nearGround.position.set(0, 0.004, -52);
  scene.add(nearGround);

  // Patches of dry and dark grass break the near field into irregular ground
  // instead of one evenly painted tile.
  const patchTex = fieldTexture(31);
  patchTex.repeat.set(5, 2.4);
  const patches = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 170),
    new THREE.MeshBasicMaterial({ map: patchTex, transparent: true, depthWrite: false, toneMapped: false, fog: true }),
  );
  patches.rotation.x = -Math.PI / 2;
  patches.position.set(0, 0.007, -52);
  scene.add(patches);

  // ---- planting ----------------------------------------------------------
  // Three bands give the meadow scale: a copse cropped by the near frame,
  // scattered field trees in the middle distance, and a hedgerow along the far
  // edge that joins the ridge. Heights, tones, species and placement all come
  // from seeded rng, so no two trees are clones.
  const leaf = {
    near: new THREE.MeshBasicMaterial({ color: "#2f3d2b", toneMapped: false, fog: false }),
    mid: new THREE.MeshBasicMaterial({ color: "#3b4a33", toneMapped: false, fog: false }),
    far: new THREE.MeshBasicMaterial({ color: "#55654a", toneMapped: false, fog: false }),
    hedge: new THREE.MeshBasicMaterial({ color: "#5f7052", toneMapped: false, fog: false }),
    bark: new THREE.MeshBasicMaterial({ color: "#2a3224", toneMapped: false, fog: false }),
  };
  const plant = rng(211);

  // Near copse: two clumps just inside the frame edges, receding with the lens,
  // so the meadow opens in the middle instead of being walled in. A few are
  // cropped by the edge; undergrowth hides their feet.
  const copse: Array<[number, number, number, boolean]> = [
    [-9.0, -55, 6.4, false], [-10.6, -64, 7.8, true], [-12.0, -73, 5.8, false],
    [-13.6, -82, 8.4, true], [-15.2, -92, 7.0, false],
    [10.0, -56, 6.0, false], [11.5, -66, 7.6, true], [13.0, -76, 6.4, false],
    [14.7, -86, 8.2, true], [16.4, -95, 7.0, false],
  ];
  for (const [x, z, h, conif] of copse) {
    const mat = plant() > 0.55 ? leaf.near : leaf.mid;
    const tree = conif ? conifer(h, "#2c3a2b") : broadleaf(h, mat, leaf.bark);
    tree.position.set(x, 0, z);
    scene.add(tree);
  }
  for (const [x, z] of [[-8.2, -51], [-9.8, -60], [9.4, -52], [10.8, -62], [-11.4, -70]]) {
    const bush = shrub(0.9 + plant() * 1.1, leaf.mid);
    bush.position.set(x, 0, z);
    scene.add(bush);
  }

  // Field trees between the copse and the hedgerow: a few stand in the open
  // middle distance, where a treeless meadow would look empty.
  const field: Array<[number, number, number, boolean]> = [
    [-5.5, -112, 4.4, false], [9.5, -122, 3.8, false], [-1.5, -134, 5.0, true],
    [8.5, -146, 4.2, false], [-10.0, -158, 5.6, false], [2.5, -170, 4.6, false],
  ];
  for (const [x, z, h, conif] of field) {
    const tree = conif ? conifer(h, "#3a4a34") : broadleaf(h, leaf.mid, leaf.bark);
    tree.position.set(x, 0, z);
    scene.add(tree);
    if (plant() > 0.5) {
      const bush = shrub(0.8 + plant() * 0.8, leaf.mid);
      bush.position.set(x + 1.4 + plant(), 0, z);
      scene.add(bush);
    }
  }

  // A hedgerow along the far edge of the meadow, with occasional taller trees.
  const hedge = rng(307);
  for (let x = -46; x <= 46; x += 2.6 + hedge() * 1.5) {
    const h = 1.4 + hedge() * 1.9;
    const bush = shrub(h, hedge() > 0.72 ? leaf.hedge : leaf.far);
    bush.position.set(x + (hedge() - 0.5) * 2.2, 0, -212 - hedge() * 8);
    scene.add(bush);
    if (hedge() > 0.82) {
      const tree = broadleaf(4.5 + hedge() * 3, leaf.hedge, leaf.bark);
      tree.position.set(x, 0, -214 - hedge() * 6);
      scene.add(tree);
    }
  }

  // A trodden path from the near frame to the hedgerow: one ribbon with soft
  // edges, so the field has a direction and a human scale.
  const pathTex = pathTexture();
  pathTex.repeat.set(1, 10);
  const SEGS = 70;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= SEGS; i++) {
    const u = i / SEGS;
    const z = -8 - u * 200;
    const x = -3 + Math.sin(u * Math.PI * 0.92) * 4.6 + u * 4.2;
    const w = 1.6 + u * 5.2;
    pos.push(x - w / 2, 0.014, z, x + w / 2, 0.014, z);
    uv.push(0, u, 1, u);
    if (i < SEGS) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const pathGeo = new THREE.BufferGeometry();
  pathGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  pathGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  pathGeo.setIndex(idx);
  const path = new THREE.Mesh(
    pathGeo,
    new THREE.MeshBasicMaterial({ map: pathTex, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false, fog: true }),
  );
  scene.add(path);

  // Tall grass tufts along the near verges, kept off the path itself.
  const tuftMat = new THREE.MeshBasicMaterial({ color: "#44503a", toneMapped: false, fog: true });
  const tufts = rng(409);
  let placed = 0;
  for (let attempt = 0; attempt < 120 && placed < 44; attempt++) {
    const z = -16 - tufts() * 28;
    const u = (-8 - z) / 200;
    const half = Math.abs(z) * Math.tan((10.95 * Math.PI) / 180);
    const x = (tufts() * 2 - 1) * half * 0.94;
    const pathX = -3 + Math.sin(u * Math.PI * 0.92) * 4.6 + u * 4.2;
    const pathW = 1.6 + u * 5.2;
    if (Math.abs(x - pathX) < pathW / 2 + 0.25) continue;
    const grass = tuft(0.3 + tufts() * 0.35 + (Math.abs(z) / 42) * 0.35, tuftMat);
    grass.position.set(x, 0.012, z);
    grass.rotation.y = tufts() * Math.PI;
    scene.add(grass);
    placed++;
  }

  // Foreground verge: fuller clumps close to the lens. The bottom quarter of
  // the frame otherwise shows one stretched texture tile, and that empty green
  // wash is what made the meadow read as a field with five trees in it.
  const verge = rng(521);
  const vergeMat = new THREE.MeshBasicMaterial({ color: "#3e4a33", toneMapped: false, fog: false });
  const vergeMatDry = new THREE.MeshBasicMaterial({ color: "#4d5739", toneMapped: false, fog: false });
  for (let i = 0; i < 64; i++) {
    const z = -8.5 - verge() * 17;
    const half = Math.abs(z) * Math.tan((10.95 * Math.PI) / 180);
    const x = (verge() * 2 - 1) * half * 1.06;
    const u = (-8 - z) / 200;
    const pathX = -3 + Math.sin(u * Math.PI * 0.92) * 4.6 + u * 4.2;
    const pathW = 1.6 + u * 5.2;
    if (Math.abs(x - pathX) < pathW / 2 + 0.2) continue;
    const edge = Math.abs(x) > half * 0.62;
    const h = 0.3 + verge() * 0.34 + (edge ? 0.24 : 0);
    const mat = verge() > 0.68 ? vergeMatDry : vergeMat;
    for (let k = 0; k < 3; k++) {
      const blade = tuft(h * (0.72 + verge() * 0.52), mat);
      blade.position.set(x + (verge() - 0.5) * 0.55, 0.06, z + (verge() - 0.5) * 0.45);
      blade.rotation.y = verge() * Math.PI;
      scene.add(blade);
    }
  }

  // A few stones at the path edges: small foreground detail that also shows
  // the path is worn ground and not a painted stripe.
  const rockMat = new THREE.MeshBasicMaterial({ color: "#4f5647", toneMapped: false, fog: true });
  const stones: Array<[number, number, number]> = [
    [-4.2, -31, 0.24], [3.4, -38, 0.18], [-5.6, -47, 0.3], [4.6, -57, 0.22],
  ];
  for (const [x, z, r] of stones) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat);
    rock.position.set(x, r * 0.26, z);
    rock.scale.set(1.4, 0.5, 1.1);
    rock.rotation.y = x * 1.7;
    scene.add(rock);
  }

  // Cloud shadows drifting over the meadow: broad, soft and irregular, so the
  // light never falls in straight mowing stripes.
  const shadows: Array<{ mesh: THREE.Mesh; x: number; speed: number }> = [];
  const shadowRows = [
    { seed: 3, x: -44, z: -62, w: 250, d: 150, speed: 0.26, opacity: 0.5 },
    { seed: 9, x: 58, z: -132, w: 330, d: 190, speed: 0.15, opacity: 0.4 },
    { seed: 15, x: -10, z: -24, w: 190, d: 90, speed: 0.34, opacity: 0.22 },
  ];
  for (const row of shadowRows) {
    const tex = shadeTexture(row.seed);
    tex.repeat.set(2, 1.3);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(row.w, row.d),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: row.opacity,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(row.x, 0.05, row.z);
    scene.add(mesh);
    shadows.push({ mesh, x: row.x, speed: row.speed });
  }

  // A darker near field for the caption band: a gradient, so the ground detail
  // survives just above the words instead of a flat dark slab.
  const apronMat = new THREE.MeshBasicMaterial({
    map: gradientTexture([
      [0, "rgba(34, 42, 30, 0.6)"],
      [0.5, "rgba(34, 42, 30, 0.3)"],
      [1, "rgba(34, 42, 30, 0)"],
    ]),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(600, 150), apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.03, -73);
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

  // ---- one visible event per shot ----------------------------------------
  // shot 0: a cloud bank slides across the sun and the meadow dims; shot 1: a
  // flock crosses the sky; shot 2: a gust drags the cloud shadows across the
  // meadow. Nothing shows at t=0, so the approved first frame is unchanged.
  const shotAt = (t: number) => {
    let i = 0;
    for (const c of cuts) if (t >= c) i++;
    return i;
  };
  const shotStart = (shot: number) => (shot > 0 ? cuts[shot - 1] : 0);

  const veil = new THREE.Mesh(
    new THREE.PlaneGeometry(150, 60),
    new THREE.MeshBasicMaterial({
      map: cloudTexture(63),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  veil.position.set(10, 58, -318);
  veil.visible = false;
  scene.add(veil);

  // The storm front that never clears: a broad dark bank crossing the sky on a
  // fixed loop, with a flash inside it. Unlike the three shot events this never
  // stops, so every second of the film has a large thing moving.
  const storm = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 100),
    new THREE.MeshBasicMaterial({
      map: cloudTexture(91),
      color: "#222b35",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  storm.position.set(-220, 92, -360);
  scene.add(storm);
  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(246,250,255,1)", "rgba(206,226,255,0.65)", "rgba(186,212,255,0)"),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  flash.scale.set(16, 62, 1);
  scene.add(flash);

  const birdTex = birdTexture();
  const flock: THREE.Sprite[] = [];
  const flockSeed = rng(619);
  for (let i = 0; i < 11; i++) {
    const bird = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: birdTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    bird.scale.set(2.2, 1.4, 1);
    bird.visible = false;
    const row = i % 4;
    bird.position.set(-40 + flockSeed() * 30, 40 + row * 4 + flockSeed() * 3, -240 - row * 18);
    scene.add(bird);
    flock.push(bird);
  }

  // ---- camera ------------------------------------------------------------
  // Shot 0 is the approved lateral drift and crane. Shot 1 looks up the meadow
  // into the sun; shot 2 is a high view down the path to the horizon.
  const shotCameras: THREE.PerspectiveCamera[] = [];
  const POSES: { from: THREE.Vector3; to: THREE.Vector3; aim: THREE.Vector3 }[] = [
    { from: new THREE.Vector3(CAM.x, CAM.y, CAM.z), to: new THREE.Vector3(CAM.x + 1.1, CAM.y + 0.14, CAM.z), aim: new THREE.Vector3(CAM.x + 0.7, CAM.y + yawX * 90, -90) },
    // low in the meadow, the sun in the upper frame
    { from: new THREE.Vector3(3.2, 1.3, -5.5), to: new THREE.Vector3(4.4, 1.5, -8), aim: new THREE.Vector3(-22, 58, -330) },
    // high on the hill, down the path to the far ridge
    { from: new THREE.Vector3(24, 21, -6), to: new THREE.Vector3(20, 19.5, -12), aim: new THREE.Vector3(-8, 4, -260) },
    // from behind the near copse, across the open meadow
    { from: new THREE.Vector3(-17, 4.6, -34), to: new THREE.Vector3(-14, 4.8, -40), aim: new THREE.Vector3(22, 20, -300) },
    // high and wide from the left, the whole meadow under the sun
    { from: new THREE.Vector3(-38, 44, -18), to: new THREE.Vector3(-32, 40, -26), aim: new THREE.Vector3(12, 2, -290) },
    // low on the path, looking up the rise into the light
    { from: new THREE.Vector3(1.4, 1.0, -13), to: new THREE.Vector3(0.6, 1.1, -16), aim: new THREE.Vector3(-10, 30, -280) },
  ];

  const placeShot = (shot: number, t: number): THREE.PerspectiveCamera => {
    const cam = shotCameras[shot] ?? (shotCameras[shot] = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.1, 2000));
    const pose = POSES[shot % POSES.length];
    const cycle = Math.floor(shot / POSES.length);
    if (shot === 0) {
      const drift = keys(t, [[0, -0.9], [duration * 0.55, 0.4], [duration, 1.1]], (x) => x);
      const crane = keys(t, [[0, 0], [duration * 0.5, 0.34], [duration, 0.14]], (x) => x);
      cam.position.set(CAM.x + drift, CAM.y + crane, CAM.z);
      look(cam);
      return cam;
    }
    const k = Math.min(1, t / Math.max(1, duration));
    cam.position.set(
      pose.from.x + (pose.to.x - pose.from.x) * k + 16 * cycle,
      pose.from.y + (pose.to.y - pose.from.y) * k + 6 * cycle,
      pose.from.z + (pose.to.z - pose.from.z) * k + 22 * cycle,
    );
    cam.lookAt(pose.aim.x - 14 * cycle, pose.aim.y, pose.aim.z);
    return cam;
  };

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

    // ---- the event this shot opens with ----------------------------------
    const kind = cuts.length > 0 ? shotAt(t) % 3 : -1;
    const since = Math.max(0, t - shotStart(shotAt(t)));
    const grow = 1 - (1 - Math.min(1, since / 1.4)) ** 3;

    // 1. A cloud bank crosses the sun: the light drops, then returns.
    const veilOn = kind === 0;
    veil.visible = veilOn;
    if (veilOn) {
      const p = Math.min(1, since / 5);
      veil.position.x = sunX + 74 - p * 150;
      (veil.material as THREE.MeshBasicMaterial).opacity = 0.85 * Math.min(1, grow * 2);
      const dim = 1 - 0.5 * Math.max(0, 1 - Math.abs(veil.position.x - sunX) / 40);
      (core.material as THREE.SpriteMaterial).opacity = dim;
      (halo.material as THREE.SpriteMaterial).opacity = 0.55 * dim;
      horizonGlow.material.opacity = 0.75 * dim;
    } else {
      (core.material as THREE.SpriteMaterial).opacity = 1;
      (halo.material as THREE.SpriteMaterial).opacity = 1;
      horizonGlow.material.opacity = 1;
    }

    // 2. A flock crosses the sky, rising as it goes.
    const flockOn = kind === 1;
    for (const [i, bird] of flock.entries()) {
      bird.visible = flockOn;
      if (!flockOn) continue;
      const p = Math.min(1, since / 6);
      bird.position.set(
        -54 + p * 118 + (i % 4) * 2.6 + Math.sin(i * 2.1) * 2,
        34 + p * 16 + Math.floor(i / 4) * 3.2 + Math.sin(t * 2.6 + i) * 0.5,
        bird.position.z,
      );
      (bird.material as THREE.SpriteMaterial).opacity = 0.9 * Math.min(1, grow * 2) * (1 - Math.pow(p, 3));
      bird.scale.set(2.2 + Math.sin(t * 7 + i) * 0.35, 1.4, 1);
    }

    // 3. A gust: the cloud shadows race across the meadow, and the grasses
    //    lean with them.
    const gust = kind === 2 ? Math.min(1, since / 1.2) : 0;
    const rush = kind === 2 ? 5 : 1;
    for (const c of layers) {
      c.mesh.position.x = c.x + t * c.speed * rush;
    }
    for (const s of shadows) {
      s.mesh.position.x = s.x + t * s.speed * rush;
    }

    // The storm crosses every shot. It fades in at the opening frame and out at
    // the end of each pass, and the flash is a short spike inside the bank.
    const sp = (t % 6.5) / 6.5;
    const stormOn = cuts.length > 0 ? Math.min(1, t / 0.6) : 0;
    storm.position.x = -220 + sp * 540;
    (storm.material as THREE.MeshBasicMaterial).opacity =
      0.78 * stormOn * Math.pow(Math.sin(sp * Math.PI), 0.55);
    flash.position.set(storm.position.x + 24, 78, -355);
    const fp = (sp * 3) % 1;
    (flash.material as THREE.SpriteMaterial).opacity = stormOn && fp < 0.09 ? 0.9 * (1 - fp / 0.09) : 0;

    // A faint breathing in the ground light keeps the lower band alive without
    // putting a bright object where the captions land.
    apronMat.opacity = 0.92 + 0.06 * Math.sin(t * 0.7);
    if (gust > 0) apronMat.opacity += 0.03 * gust;
  };
  update(0);

  return { scene, camera, update, placeShot: cuts.length > 0 ? placeShot : undefined };
}
