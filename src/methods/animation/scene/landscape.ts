/**
 * scene/landscape.ts — the `landscape` stage: high ground, one aerial pass.
 *
 * Built for "how tall can a mountain grow?": a dominant snow peak behind a
 * near shoulder, two lower summits, haze in the valley, and a dark foreground
 * slope that carries the caption band.
 *
 * The terrain is one displaced plane whose height is a pure sum of Gaussians
 * (each with radial ribs so a summit is not a smooth dome) plus a seeded wave
 * base. Colours are per-vertex by height and slope: snow on top, rock below it,
 * alpine grass at the base. Every animated value is a function of t.
 *
 * Composition is fixed by numbers, not eyeballed: the camera sits on a shoulder
 * at y 118 and looks slightly up, so the peak lands in the upper third, the
 * valley haze sits across the middle, and the near slope fills the bottom.
 */
import * as THREE from "three";
import { makeLandslide } from "./landslide";
import { conifer, keys, radialGlow, rng, seamlessTexture, skySphere } from "./kit";

export interface BuiltLandscapeScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
  /** Place (and lazily create) the camera for shot N. The renderer picks the
   *  shot from the measured line starts and hard-cuts between them. */
  placeShot?: (shot: number, t: number) => THREE.PerspectiveCamera;
}

const FOV = 40;
const CONSTRAINT = { start: { x: 0, y: 132, z: 250 }, end: { x: 14, y: 142, z: 180 } };

interface Cone {
  x: number;
  z: number;
  h: number;
  sx: number;
  sz: number;
}

const CONES: Cone[] = [
  // The summit: tall, narrow, with a lower spire on its right to break the
  // triangle. The two lower ranges behind it carry the horizon.
  { x: 30, z: -520, h: 268, sx: 78, sz: 92 },
  { x: 66, z: -556, h: 122, sx: 32, sz: 34 },
  { x: -230, z: -640, h: 132, sx: 120, sz: 110 },
  { x: 285, z: -760, h: 120, sx: 108, sz: 98 },
  // Spurs on the face: a single Gaussian is a dune, not a mountain. These
  // break the silhouette and give the snow something to sit on.
  { x: -108, z: -472, h: 152, sx: 46, sz: 58 },
  { x: 142, z: -492, h: 168, sx: 54, sz: 64 },
  { x: -64, z: -606, h: 116, sx: 74, sz: 70 },
  // The shoulder the camera stands on: its near face is the caption band, and
  // it is kept low enough that the valley haze stays visible behind it.
  { x: 10, z: -150, h: 66, sx: 250, sz: 120 },
];

/** The terrain height at world (x, z). Pure and deterministic. */
function heightAt(x: number, z: number): number {
  let h = 0;
  for (const c of CONES) {
    const dx = x - c.x;
    const dz = z - c.z;
    // A Gaussian keeps the flanks rounded; the |x| term sharpens the summit so
    // a peak is a peak and not a dune. The two are blended, not added.
    const quad = (dx * dx) / (2 * c.sx * c.sx) + (dz * dz) / (2 * c.sz * c.sz);
    const cone = Math.abs(dx) / c.sx + Math.abs(dz) / c.sz;
    // Radial flutes make a ridgeline instead of a symmetrical cone. The angle
    // is stable at the summit, so the flutes meet at a point rather than
    // spinning around it.
    const rib = Math.sin(Math.atan2(dz, dx) * 6 + c.x * 0.05) * Math.exp(-quad * 0.9);
    h += c.h * (Math.exp(-(quad * 0.55 + cone * 0.45)) + 0.13 * rib);
  }
  // A slow wave base keeps the valley from being a flat shelf, and the crag
  // term only bites high up, so the near shoulder stays smooth.
  h += 14 * Math.sin(x * 0.006 + 1.2) + 10 * Math.sin(z * 0.008 + 0.4) + 6 * Math.sin((x - z) * 0.011);
  const crag = 15 * Math.sin(x * 0.055 + 0.7) * Math.cos(z * 0.048 - 0.3)
    + 9 * Math.sin(x * 0.115 - z * 0.095)
    + 4.6 * Math.sin(x * 0.23 + z * 0.19);
  h += crag * Math.min(1.5, h / 110);
  return Math.max(0, h);
}

/** Snow / rock / grass by height, with a noisy snowline and slope-aware snow. */
function colorAt(x: number, z: number, h: number, normalY: number, seed: number): THREE.Color {
  const r = rng(seed)();
  const grass = new THREE.Color("#263a20");
  const rock = new THREE.Color("#51565e");
  const snow = new THREE.Color("#f4f7f8");
  const c = new THREE.Color();
  // Steep faces hold less snow: the slope term carries the snowline up a cliff.
  // Only the top of the massif stays white; the rest is exposed rock, which is
  // what gives the peak scale and keeps it from reading as a white dune.
  const snowline = 164 + (r - 0.5) * 26 + (1 - normalY) * 34;
  if (h > snowline) {
    c.copy(rock).lerp(snow, Math.min(1, (h - snowline) / 16));
  } else if (h > 40) {
    c.copy(grass).lerp(rock, Math.min(1, (h - 40) / 56));
  } else {
    c.copy(grass).multiplyScalar(0.78 + r * 0.26);
  }
  // Bands of darker rock run down the face, following the flutes.
  if (h > 40) c.multiplyScalar(0.82 + 0.18 * Math.abs(Math.sin(x * 0.045 + z * 0.012)));
  c.multiplyScalar(0.94 + r * 0.1);
  return c;
}

export function buildLandscape(duration: number, cuts: number[] = []): BuiltLandscapeScene {
  const scene = new THREE.Scene();
  // Haze sits far away so the summit stays crisp and only the valley softens.
  scene.fog = new THREE.Fog("#c3d0d5", 650, 1700);

  const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.5, 3000);
  camera.position.set(CONSTRAINT.start.x, CONSTRAINT.start.y, CONSTRAINT.start.z);

  // ---- sky ---------------------------------------------------------------
  const sky = skySphere(
    scene,
    [
      [0.0, "#3f7096"],
      [0.26, "#5b8dae"],
      [0.4, "#8fb2c4"],
      [0.46, "#c9d7d6"],
      [0.49, "#e8e6d6"],
      [0.5, "#f2e8cc"],
      [0.51, "#e2e4d6"],
      [0.54, "#bcd0d2"],
      [0.6, "#9bbcc8"],
      [0.7, "#7ea6bd"],
      [1.0, "#4d7ea0"],
    ],
    2400,
  );
  sky.renderOrder = -1;

  // ---- light -------------------------------------------------------------
  // From the camera's left and well above, so the face we see is modelled and
  // the snow reads white instead of flat grey.
  const key = new THREE.DirectionalLight("#fff0d8", 3);
  key.position.set(-420, 560, 420);
  scene.add(key, key.target);
  scene.add(new THREE.HemisphereLight("#d6e8f6", "#232a20", 1.3));

  // ---- the sun, low at the left, in front of the range --------------------
  const sun = new THREE.Group();
  const core = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,253,246,1)", "rgba(255,246,220,0.75)", "rgba(255,236,196,0)"),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  core.scale.set(34, 34, 1);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,242,212,0.5)", "rgba(255,236,198,0.24)", "rgba(255,232,192,0)"),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  halo.scale.set(150, 150, 1);
  sun.add(halo, core);
  sun.position.set(-190, 330, -820);
  scene.add(sun);

  // ---- terrain -----------------------------------------------------------
  const geo = new THREE.PlaneGeometry(2000, 2200, 240, 260);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -430);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  }
  geo.computeVertexNormals();
  const normal = geo.attributes.normal;
  const colors: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(colorAt(pos.getX(i), pos.getZ(i), pos.getY(i), normal.getY(i), 4000 + i));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));

  // One repeating grain over the whole range, so a 50-unit triangle is never a
  // flat facet. The texture is neutral: the colour still comes from the vertex
  // attribute, which is what makes snow read as snow and rock as rock.
  const grain = seamlessTexture({
    base: "#deded9",
    tints: ["rgba(250,250,248,0.5)", "rgba(150,154,154,0.35)", "rgba(84,88,90,0.26)"],
    seed: 61,
    speck: 2400,
    size: 512,
  });
  grain.repeat.set(54, 54);
  const terrain = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true, map: grain, toneMapped: false, fog: true }),
  );
  scene.add(terrain);

  // A conifer crest on the shoulder. At 350 units a tree is ~2 degrees tall:
  // enough to give the near slope a scale, small enough to stay a silhouette.
  const trees = new THREE.Group();
  const spots: [number, number, number][] = [
    [-118, -156, 13],
    [-86, -142, 16],
    [-54, -128, 12],
    [-18, -120, 17],
    [22, -126, 13],
    [58, -140, 15],
    [96, -158, 11],
    [134, -182, 14],
  ];
  for (const [x, z, h] of spots) {
    const tree = conifer(h, "#1e2a20");
    tree.position.set(x, heightAt(x, z) - 1, z);
    trees.add(tree);
  }
  // A scatter down the valley gives the peak a scale: without a second stand
  // the snow is a shape and not a place somebody could stand in.
  const treeSeed = rng(733);
  for (let i = 0; i < 26; i++) {
    const x = -270 + treeSeed() * 540;
    const z = -350 + treeSeed() * 150;
    const h = 9 + treeSeed() * 8;
    const tree = conifer(h, treeSeed() > 0.5 ? "#1e2a20" : "#253228");
    tree.position.set(x, heightAt(x, z) - 1, z);
    trees.add(tree);
  }
  scene.add(trees);

  // No far silhouette plate: its flat base showed as a pale strip wherever the
  // terrain in front dipped. Depth comes from the fog and the two lower summits.

  // ---- valley haze -------------------------------------------------------
  // Sprites, not planes: a plane has corners, and the first render drew two
  // grey rectangles across the range. A radial sprite fades out on every edge.
  const mistTexture = radialGlow("rgba(232,240,240,0.85)", "rgba(226,236,238,0.4)", "rgba(226,236,238,0)");
  const mist: Array<{ sprite: THREE.Sprite; x: number; y: number; speed: number; base: number }> = [];
  const mistRows = [
    { x: -60, y: 74, z: -430, w: 1400, h: 130, speed: 1.6, opacity: 0.62 },
    { x: 120, y: 98, z: -570, w: 1500, h: 150, speed: 1.1, opacity: 0.52 },
    { x: -230, y: 58, z: -360, w: 1000, h: 100, speed: 2.2, opacity: 0.58 },
  ];
  for (const row of mistRows) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: mistTexture,
        transparent: true,
        opacity: row.opacity,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    sprite.scale.set(row.w, row.h, 1);
    sprite.position.set(row.x, row.y, row.z);
    scene.add(sprite);
    mist.push({ sprite, x: row.x, y: row.y, speed: row.speed, base: row.opacity });
  }

  // ---- high cloud --------------------------------------------------------
  // Mist fills the valley; these sit above the crest, so the sky is a place as
  // well as a gradient. Soft sprites drift, never showing a rectangular edge.
  const cloudTex = radialGlow("rgba(250,252,252,0.5)", "rgba(234,242,246,0.24)", "rgba(224,234,240,0)");
  const cloudSeed = rng(191);
  const clouds: Array<{ sprite: THREE.Sprite; x: number; speed: number }> = [];
  for (let i = 0; i < 6; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: cloudTex,
        transparent: true,
        opacity: 0.55 + cloudSeed() * 0.2,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    const x = -520 + i * 190 + (cloudSeed() - 0.5) * 90;
    sprite.position.set(x, 300 + cloudSeed() * 100, -380 - cloudSeed() * 130);
    sprite.scale.set(400 + cloudSeed() * 260, 90 + cloudSeed() * 70, 1);
    scene.add(sprite);
    clouds.push({ sprite, x, speed: 0.6 + cloudSeed() * 0.9 });
  }

  // ---- one visible event per shot ----------------------------------------
  // Each shot opens with the world doing something over its first ~1.5 s, and
  // nothing is visible at t=0, so the signed-off opening frame is unchanged.
  // shot 0: snow blows off the summit; shot 1: the valley haze lifts; shot 2:
  // the ridge itself grows a new spire, and it stays for the rest of the film.
  const shotAt = (t: number) => {
    let i = 0;
    for (const c of cuts) if (t >= c) i++;
    return i;
  };
  const shotStart = (shot: number) => (shot > 0 ? cuts[shot - 1] : 0);
  const growthAt = (t: number) => {
    if (cuts.length === 0) return 0;
    const shot = shotAt(t);
    if (shot < 2) return 0;
    if (shot > 2) return 1;
    return Math.min(1, Math.max(0, t - shotStart(shot)) / 1.4);
  };

  const PLUME = 90;
  const plumeGeo = new THREE.BufferGeometry();
  const plumePos = new Float32Array(PLUME * 3);
  plumeGeo.setAttribute("position", new THREE.BufferAttribute(plumePos, 3));
  const plumeMat = new THREE.PointsMaterial({
    map: radialGlow("rgba(255,255,255,0.95)", "rgba(255,255,255,0.45)", "rgba(255,255,255,0)"),
    color: "#ffffff",
    size: 13,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const plume = new THREE.Points(plumeGeo, plumeMat);
  plume.frustumCulled = false;
  plume.visible = false;
  scene.add(plume);
  const plumeSeed = rng(29);
  const plumePhase: number[] = [];
  const plumeSide: number[] = [];
  const plumeRise: number[] = [];
  for (let i = 0; i < PLUME; i++) {
    plumePhase.push(plumeSeed());
    plumeSide.push((plumeSeed() - 0.5) * 46);
    plumeRise.push(0.6 + plumeSeed() * 0.9);
  }

  // A soft cloud of snow riding out on the wind, so the crest event has mass
  // between the individual flakes.
  const blow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(250,253,255,0.75)", "rgba(232,242,248,0.36)", "rgba(220,234,242,0)"),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  blow.position.set(80, 288, -520);
  blow.visible = false;
  scene.add(blow);

  // The mountain grows by lifting its own summit: a smooth bump added to the
  // terrain's base height, so the new rock keeps the peak's colour and the
  // opening frame is untouched (growth is 0 until the third shot).
  const baseY: number[] = [];
  for (let i = 0; i < pos.count; i++) baseY.push(pos.getY(i));
  let lastGrowth = 0;
  const applyGrowth = (g: number) => {
    if (Math.abs(g - lastGrowth) < 0.005) return;
    lastGrowth = g;
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - 30;
      const dz = pos.getZ(i) + 520;
      const bump = 104 * Math.exp(-((dx * dx) / (2 * 90 * 90) + (dz * dz) / (2 * 105 * 105)));
      pos.setY(i, baseY[i] + bump * g);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };

  // Rock and ice break off the face and land in the valley throughout the
  // film. It is a loop, so a cut never lands on a frozen mountain.
  const slide = makeLandslide({ summit: { x: 30, y: 268, z: -520 }, ground: heightAt });
  scene.add(slide.object);
  const shakeCamera = (cam: THREE.PerspectiveCamera, t: number) => {
    if (cuts.length === 0) return;
    const s = slide.shakeAt(t);
    if (s <= 0) return;
    cam.position.x += Math.sin(t * 57.3) * 2.1 * s;
    cam.position.y += Math.sin(t * 49.1 + 1.3) * 1.6 * s;
  };

  // ---- camera ------------------------------------------------------------
  // Three framings: the approved aerial pass, a low look up from the valley,
  // and a high pass from the right. Shot 0 is the exact key path of the
  // one-shot stage; later shots step sideways if a film needs a fourth.
  const aim = new THREE.Vector3(20, 124, -500);
  const look = (cam: THREE.PerspectiveCamera, at: THREE.Vector3) => cam.lookAt(at);
  const shotCameras: THREE.PerspectiveCamera[] = [];
  const POSES: { from: THREE.Vector3; to: THREE.Vector3; aim: THREE.Vector3 }[] = [
    { from: new THREE.Vector3(CONSTRAINT.start.x, CONSTRAINT.start.y, CONSTRAINT.start.z), to: new THREE.Vector3(CONSTRAINT.end.x, CONSTRAINT.end.y, CONSTRAINT.end.z), aim: aim.clone() },
    // three-quarter from the west, far enough back to hold the whole ridge
    { from: new THREE.Vector3(-560, 210, 100), to: new THREE.Vector3(-520, 206, 52), aim: new THREE.Vector3(30, 150, -520) },
    // high from the east, the growing summit against the sky and far range
    { from: new THREE.Vector3(250, 330, 430), to: new THREE.Vector3(210, 320, 390), aim: new THREE.Vector3(30, 180, -520) },
    // three-quarter from the east valley, the face rising out of the haze
    { from: new THREE.Vector3(560, 250, 160), to: new THREE.Vector3(510, 244, 108), aim: new THREE.Vector3(30, 230, -520) },
    // far and high from the south, the whole ridge under the sky
    { from: new THREE.Vector3(40, 470, 470), to: new THREE.Vector3(32, 440, 430), aim: new THREE.Vector3(25, 120, -480) },
    // from the west, level with the snow line, the ridge across the frame
    { from: new THREE.Vector3(-620, 260, 180), to: new THREE.Vector3(-590, 255, 140), aim: new THREE.Vector3(25, 150, -470) },
  ];

  const placeShot = (shot: number, t: number): THREE.PerspectiveCamera => {
    const cam = shotCameras[shot] ?? (shotCameras[shot] = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.5, 3000));
    if (shot === 0) {
      const p = duration > 0 ? t / duration : 0;
      cam.position.set(
        keys(t, [[0, CONSTRAINT.start.x], [duration, CONSTRAINT.end.x]], (x) => x),
        keys(t, [[0, CONSTRAINT.start.y], [duration * 0.55, 152], [duration, CONSTRAINT.end.y]], (x) => x),
        keys(t, [[0, CONSTRAINT.start.z], [duration, CONSTRAINT.end.z]], (x) => x),
      );
      look(cam, aim);
      shakeCamera(cam, t);
      void p;
      return cam;
    }
    const pose = POSES[shot % POSES.length];
    const cycle = Math.floor(shot / POSES.length);
    const k = Math.min(1, t / Math.max(1, duration));
    cam.position.set(
      pose.from.x + (pose.to.x - pose.from.x) * k + 140 * cycle,
      pose.from.y + (pose.to.y - pose.from.y) * k + 80 * cycle,
      pose.from.z + (pose.to.z - pose.from.z) * k - 190 * cycle,
    );
    look(cam, new THREE.Vector3(pose.aim.x - 30 * cycle, pose.aim.y, pose.aim.z));
    shakeCamera(cam, t);
    return cam;
  };

  const update = (t: number) => {
    // One continuous aerial pass: push in, lift a little, drift right. The
    // camera itself is chosen per shot; this pass keeps the world alive.
    camera.position.set(
      keys(t, [[0, CONSTRAINT.start.x], [duration, CONSTRAINT.end.x]], (x) => x),
      keys(t, [[0, CONSTRAINT.start.y], [duration * 0.55, 152], [duration, CONSTRAINT.end.y]], (x) => x),
      keys(t, [[0, CONSTRAINT.start.z], [duration, CONSTRAINT.end.z]], (x) => x),
    );
    look(camera, aim);
    shakeCamera(camera, t);

    core.scale.setScalar(34 + Math.sin(t * 0.4) * 1.2);
    halo.scale.setScalar(150 + Math.sin(t * 0.3 + 0.8) * 8);
    for (const cloud of clouds) cloud.sprite.position.x = cloud.x + Math.sin(t * 0.021 + cloud.speed) * 90 + t * cloud.speed * 1.5;

    // ---- the event this shot opens with ----------------------------------
    const kind = cuts.length > 0 ? shotAt(t) % 3 : -1;
    const since = Math.max(0, t - shotStart(shotAt(t)));
    const grow = 1 - (1 - Math.min(1, since / 1.4)) ** 3;

    // 1. Snow blows off the summit and streams to the right.
    plume.visible = kind === 0;
    if (kind === 0) {
      const LIFE = 1.6;
      for (let i = 0; i < PLUME; i++) {
        const age = ((since * plumeRise[i] + plumePhase[i] * LIFE) % LIFE) / LIFE;
        plumePos[i * 3] = 30 + plumeSide[i] + age * 150;
        plumePos[i * 3 + 1] = 268 + age * 46 + Math.sin(age * 6 + i) * 4;
        plumePos[i * 3 + 2] = -520 + Math.sin(i + age * 3) * 10;
      }
      plumeGeo.attributes.position.needsUpdate = true;
      plumeMat.opacity = 0.85 * Math.min(1, grow * 1.6);
      blow.visible = true;
      const bs = 50 + 120 * grow;
      blow.scale.set(bs, bs * 0.45, 1);
      blow.position.set(80 + grow * 90, 288, -520);
      (blow.material as THREE.SpriteMaterial).opacity = 0.45 * grow;
    } else {
      blow.visible = false;
    }

    // 2. The valley haze lifts and thins, opening the floor of the range.
    const lift = kind === 1 ? grow : 0;
    for (const m of mist) {
      // Haze drifts across the valley; the sprite edge is soft, so it can move
      // a long way without showing an edge.
      m.sprite.position.x = m.x + Math.sin(t * 0.08 + m.speed) * 60 + t * m.speed * 0.6;
      m.sprite.position.y = m.y + lift * 80;
      (m.sprite.material as THREE.SpriteMaterial).opacity =
        m.base * (0.85 + 0.15 * Math.sin(t * 0.25 + m.speed)) * (1 - 0.45 * lift);
    }

    // 3. The ridge grows: the summit rises over the first part of its shot and
    //    stays up for the rest of the film.
    applyGrowth(growthAt(t));

    // Rockfall keeps happening under every framing, including the quiet ones.
    if (cuts.length > 0) {
      slide.object.visible = true;
      slide.update(t);
    } else {
      slide.object.visible = false;
    }

    // A slow shimmer on the whole range: the light changes, the geometry does not.
    key.intensity = 3 + Math.sin(t * 0.22) * 0.12;
  };
  update(0);

  return { scene, camera, update, placeShot: cuts.length > 0 ? placeShot : undefined };
}
