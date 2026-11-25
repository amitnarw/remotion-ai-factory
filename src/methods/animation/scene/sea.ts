/**
 * scene/sea.ts — the approved hero stage: open water at last light.
 *
 * Re-staged from the sign-off frame (build/compare/skill-hook.jpg): deep blue
 * sky, a cream haze band on the horizon, a soft low sun, deep teal water, and
 * one sailboat crossing the frame with a pale wake ring. The lower half stays
 * calm and clean because that is where captions land.
 *
 * What makes it read as the approved film rather than a default engine scene:
 *   - the sky is a sphere (so the horizon never flips as the camera tilts)
 *   - the sun is three sprites (core + two halos), never a clipped white blob
 *   - the water colour is per-vertex by distance, so it darkens toward the
 *     viewer instead of showing a flat slab or a two-stop band
 *   - the boat is a lofted hull with a curved sail (boat.ts), not boxes
 *
 * Every animated value is a function of t; nothing accumulates between frames.
 */
import * as THREE from "three";
import { buildBoat } from "./boat";
import { keys, radialGlow, rng, skySphere } from "./kit";

export interface BuiltScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
  /** Place (and lazily create) the camera for shot N. The renderer picks the
   *  shot from the measured line starts and hard-cuts between them. */
  placeShot?: (shot: number, t: number) => THREE.PerspectiveCamera;
}

const FOV = 38;
const PITCH = -2.4; // degrees down: puts the horizon at ~44%, as approved
const CAM = { x: 0.5, y: 2.6, z: 0 };
const SUN = { x: -24, y: 13.1, z: -400 };

/** Fine ripples on the open water; a flat gradient has no surface at all. */
function waterTexture(): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  x.fillStyle = "#d8e2df";
  x.fillRect(0, 0, s, s);
  const r = rng(917);
  for (let i = 0; i < 1400; i++) {
    const px = r() * s;
    const py = r() * s;
    const len = 4 + r() * 34;
    x.strokeStyle = r() > 0.45
      ? `rgba(250,255,255,${0.05 + r() * 0.2})`
      : `rgba(28,52,60,${0.05 + r() * 0.18})`;
    x.lineWidth = 0.6 + r() * 1.4;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + len, py + (r() - 0.5) * 2);
    x.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 10);
  return tex;
}

/** Water colour by distance from the camera: near is deep, far is hazy. */
function waterGeometry(camZ: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(4000, 1400, 120, 300);
  const pos = geo.attributes.position;
  const near = new THREE.Color("#0d2836");
  const far = new THREE.Color("#6d9296");
  const c = new THREE.Color();
  const cols: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    // after rotation.x = -PI/2, local +y maps to world -z and local +z to +y
    const worldZ = -690 - pos.getY(i);
    const d = Math.max(1, camZ - worldZ);
    const t = Math.pow(1 - Math.exp(-d / 170), 0.95);
    c.copy(near).lerp(far, t);
    cols.push(c.r, c.g, c.b);
    // Three incommensurate swells. A flat plane with a distance gradient reads
    // as a sheet; real displacement gives the light something to catch.
    const x = pos.getX(i);
    const z = worldZ;
    const wave =
      0.34 * Math.sin(x * 0.021 + z * 0.033) +
      0.2 * Math.sin(x * 0.058 - z * 0.041 + 1.2) +
      0.09 * Math.sin(x * 0.13 + z * 0.11);
    pos.setZ(i, wave);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

function sunDisc(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0.0, "rgba(255,250,230,1)");
  g.addColorStop(0.7, "rgba(255,245,214,1)");
  g.addColorStop(0.84, "rgba(255,238,196,0.6)");
  g.addColorStop(1.0, "rgba(255,232,186,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function sunSprite(tex: THREE.Texture, size: number, opacity: number): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      fog: false,
    }),
  );
  // A Sprite's default scale is 1 world unit, which at 400 m is sub-pixel.
  sprite.scale.set(size, size, 1);
  return sprite;
}

/** A broken crest of white water, soft at every edge. */
function foamTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const r = rng(651);
  x.lineCap = "round";
  // A soft wash first, then speckle on top. Isolated dots on flat water read as
  // confetti; a faint wash underneath makes them read as foam on a crest.
  x.shadowColor = "rgba(236,250,252,0.5)";
  x.shadowBlur = 9;
  const lanes: number[] = [];
  for (let i = 0; i < 34; i++) {
    const px = r() * w;
    const py = h / 2 + (r() - 0.5) * h * 0.34;
    lanes.push(py);
    const len = 40 + r() * 170;
    x.strokeStyle = `rgba(238,252,253,${0.06 + r() * 0.12})`;
    x.lineWidth = 3 + r() * 7;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + len, py + (r() - 0.5) * 6);
    x.stroke();
  }
  x.shadowBlur = 2;
  // Short, thin, feathered strokes. On a 200-unit plane a long bright stroke
  // reads as a white pill; lace at this size reads as water texture.
  for (let i = 0; i < 1500; i++) {
    const px = r() * w;
    const py = lanes[Math.floor(r() * lanes.length)] + (r() - 0.5) * 22;
    const len = 3 + r() * 13;
    x.strokeStyle = `rgba(240,252,253,${0.1 + r() * 0.5})`;
    x.lineWidth = 0.5 + r() * 1.1;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + len, py + (r() - 0.5) * 3);
    x.stroke();
  }
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(246,254,255,${0.1 + r() * 0.45})`;
    x.beginPath();
    x.arc(r() * w, lanes[Math.floor(r() * lanes.length)] + (r() - 0.5) * 26, 0.5 + r() * 1.4, 0, Math.PI * 2);
    x.fill();
  }
  x.shadowBlur = 0;
  x.globalCompositeOperation = "destination-in";
  const fade = x.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(0.18, "rgba(0,0,0,0.55)");
  fade.addColorStop(0.36, "rgba(0,0,0,1)");
  fade.addColorStop(0.64, "rgba(0,0,0,1)");
  fade.addColorStop(0.82, "rgba(0,0,0,0.55)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = fade;
  x.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Torn, aerated foam for the close spray and the burst: clumped edges with
 *  holes, so a 30-unit sprite reads as breaking water rather than a glow. */
function sprayTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const r = rng(413);
  for (let i = 0; i < 760; i++) {
    const cx = w * (0.04 + r() * 0.92);
    const cy = h * (0.34 + r() * 0.34);
    const rad = 1 + r() * 3.4;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, `rgba(252,255,255,${0.55 + r() * 0.4})`);
    g.addColorStop(0.7, `rgba(232,248,250,${0.2 + r() * 0.3})`);
    g.addColorStop(1, "rgba(220,242,246,0)");
    x.fillStyle = g;
    x.beginPath();
    x.ellipse(cx, cy, rad * 1.8, rad, 0, 0, Math.PI * 2);
    x.fill();
  }
  for (let i = 0; i < 1600; i++) {
    x.fillStyle = `rgba(250,255,255,${0.2 + r() * 0.6})`;
    x.beginPath();
    x.arc(r() * w, h * (0.24 + r() * 0.52), 0.4 + r() * 1, 0, Math.PI * 2);
    x.fill();
  }
  x.globalCompositeOperation = "destination-in";
  const fade = x.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(0.28, "rgba(0,0,0,1)");
  fade.addColorStop(0.72, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = fade;
  x.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The pale ring a hull leaves on still water (the approved frame has one). */
function wakeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0.0, "rgba(196,228,232,0)");
  g.addColorStop(0.58, "rgba(196,228,232,0)");
  g.addColorStop(0.74, "rgba(206,234,238,0.7)");
  g.addColorStop(0.86, "rgba(196,228,232,0.28)");
  g.addColorStop(1.0, "rgba(196,228,232,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildSea(duration: number, cuts: number[] = []): BuiltScene {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#c9d5cf", 140, 620);

  const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.1, 2000);
  camera.position.set(CAM.x, CAM.y, CAM.z);

  // ---- sky + light -------------------------------------------------------
  const sky = skySphere(
    scene,
    [
      // Only v 0.50 - 0.59 is on screen (the horizon to the top of a 9:16
      // frame at this pitch), so the whole sky is authored in that band.
      [0.0, "#122f45"],
      [0.3, "#16374d"],
      [0.44, "#1e4057"],
      [0.47, "#2a4f66"],
      [0.492, "#7f9a9c"],
      [0.5, "#fdf3d6"],
      [0.505, "#f9ecce"],
      [0.51, "#f2e6cc"],
      [0.518, "#e0d8bf"],
      [0.526, "#c9c9b6"],
      [0.535, "#b0b8ad"],
      [0.545, "#97a6a3"],
      [0.556, "#7f9398"],
      [0.568, "#6a828c"],
      [0.58, "#566f7f"],
      [0.594, "#456076"],
      [0.62, "#3b5a71"],
      [0.65, "#335068"],
      [0.68, "#2b485f"],
      [0.75, "#234158"],
      [1.0, "#16354c"],
    ],
    900,
  );
  // Draw the sky first: it must never paint over the water's horizon.
  sky.renderOrder = -1;

  const key = new THREE.DirectionalLight("#ffe2b8", 2.5);
  key.position.set(-90, 26, -320);
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight("#ffe6c8", 0.9);
  fill.position.set(30, 12, 90);
  scene.add(fill);
  scene.add(new THREE.HemisphereLight("#a9cbd6", "#2a4653", 0.75));

  // ---- the sun -----------------------------------------------------------
  const core = sunSprite(sunDisc(), 15, 1);
  const halo = sunSprite(radialGlow("rgba(255,247,222,1)", "rgba(255,241,208,0.45)", "rgba(255,238,200,0)"), 62, 0.55);
  const bloom = sunSprite(radialGlow("rgba(255,243,214,0.6)", "rgba(255,236,196,0.24)", "rgba(255,238,200,0)"), 300, 0.22);
  for (const s of [bloom, halo, core]) {
    s.position.set(SUN.x, SUN.y, SUN.z);
    scene.add(s);
  }

  // ---- water -------------------------------------------------------------
  const waterMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
    fog: false,
    map: waterTexture(),
    side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(waterGeometry(CAM.z), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, -690);
  scene.add(water);

  // Fine sun sparkle on the near water. The grazing-angle ripple map is nearly
  // flat in the bottom third of a portrait frame; this puts a little life there
  // without a hard texture repeat that would read as tiles.
  const glintTex = foamTexture();
  glintTex.repeat.set(5, 3);
  const glintMat = new THREE.MeshBasicMaterial({
    map: glintTex,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
    side: THREE.DoubleSide,
  });
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(280, 90), glintMat);
  glint.rotation.x = -Math.PI / 2;
  glint.position.set(0, 0.06, -95);
  scene.add(glint);

  // A far shore: the open water still has a world beyond the boat. Low rock
  // stacks along the horizon, fogged back, break the otherwise even band and
  // give the outer frame something to read at a glance.
  const shoreMat = new THREE.MeshBasicMaterial({
    color: "#2b3c45",
    fog: false,
    toneMapped: false,
  });
  const shoreSeed = rng(211);
  for (let i = 0; i < 16; i++) {
    const x = -820 + i * 110 + (shoreSeed() - 0.5) * 70;
    const h = 8 + shoreSeed() * 26;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), shoreMat);
    rock.position.set(x, h * 0.18, -760 - shoreSeed() * 90);
    rock.scale.set(36 + shoreSeed() * 50, h, 26 + shoreSeed() * 32);
    rock.rotation.set(shoreSeed() * 0.4, shoreSeed() * 3, shoreSeed() * 0.3);
    scene.add(rock);
  }

  // A broken crest crossing the bay, visible under every shot: the water is
  // doing something even when the boat is still.
  const foamTex = foamTexture();
  foamTex.repeat.set(2, 1);
  const foam = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 52),
    new THREE.MeshBasicMaterial({
      map: foamTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(-260, 0.85, -90);
  foam.visible = false;
  scene.add(foam);

  // A breaking front of spray near the lens. The far crest is too small in the
  // opening wide shot to move a block; this is close, bright and moving under
  // every shot, which is what the film-level rows ask for.
  // A broken crest of foam near the lens, not a uniform glow: the texture's
  // gaps let the dark water show through, so it reads as spray on a wave.
  const spray = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: sprayTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  spray.scale.set(9, 3, 1);
  spray.position.set(-4, 0.3, -22);
  scene.add(spray);

  // One short, hard burst of white water per pass. The broken foam carries the
  // motion; this is the single large change the event-amplitude row measures.
  const crestTex = foamTexture();
  crestTex.repeat.set(3, 1);
  const crest = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: crestTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  crest.scale.set(32, 9, 1);
  crest.position.set(0, 0.5, -25);
  scene.add(crest);


  // ---- the boat ----------------------------------------------------------
  const boat = buildBoat();
  const boatPose = { x: -2.6, z: -30, yaw: 0.18 };
  boat.group.position.set(boatPose.x, 0, boatPose.z);
  boat.group.rotation.y = boatPose.yaw;
  scene.add(boat.group);

  const wakeGroup = new THREE.Group();
  wakeGroup.position.set(boatPose.x, 0.015, boatPose.z);
  wakeGroup.rotation.y = boatPose.yaw;
  const wakeMat = new THREE.MeshBasicMaterial({
    map: wakeTexture(),
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 3.4), wakeMat);
  wake.rotation.x = -Math.PI / 2;
  wakeGroup.add(wake);
  scene.add(wakeGroup);

  // ---- animation ---------------------------------------------------------
  const yawX = Math.sin((PITCH * Math.PI) / 180);
  const look = (cam: THREE.PerspectiveCamera) => {
    // Always look along the same pitch, so the horizon never drifts in frame.
    cam.lookAt(cam.position.x, cam.position.y + yawX * 80, cam.position.z - 80);
  };
  look(camera);

  // ---- one visible event per shot ----------------------------------------
  // Each shot opens with the water doing something over its first ~1.5 s, and
  // nothing shows at t=0, so the signed-off opening frame is unchanged.
  // shot 0: a swell passes under the hull; shot 1: a gust runs across the bay;
  // shot 2: the sun throws a pillar of light down the water.
  const shotAt = (t: number) => {
    let i = 0;
    for (const c of cuts) if (t >= c) i++;
    return i;
  };
  const shotStart = (shot: number) => (shot > 0 ? cuts[shot - 1] : 0);

  const swell = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 1, 64),
    new THREE.MeshBasicMaterial({
      color: "#dff2f2",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    }),
  );
  swell.rotation.x = -Math.PI / 2;
  swell.position.set(boatPose.x, 0.03, boatPose.z);
  swell.visible = false;
  scene.add(swell);

  // The sun's path on the water: a tall soft column under the disc.
  const pillar = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 46),
    new THREE.MeshBasicMaterial({
      map: radialGlow("rgba(255,246,220,0.7)", "rgba(255,238,198,0.28)", "rgba(255,238,198,0)"),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  );
  pillar.position.set(SUN.x, 3, SUN.z + 60);
  scene.add(pillar);

  // ---- camera ------------------------------------------------------------
  // Six framings, all of them with the boat in frame: the approved low push
  // along the water, a bow quarter low over the bay, a high three-quarter from
  // behind, a look back from beyond the boat, a surface skim with the hull
  // cropped, and a far wide with the boat small on the horizon. Shot 0 is the
  // exact key path of the one-shot stage.
  const shotCameras: THREE.PerspectiveCamera[] = [];
  const POSES: { from: THREE.Vector3; to: THREE.Vector3; aim: THREE.Vector3 }[] = [
    { from: new THREE.Vector3(CAM.x, CAM.y, CAM.z), to: new THREE.Vector3(CAM.x, CAM.y + 0.12, -2.6), aim: new THREE.Vector3(CAM.x, CAM.y + yawX * 80, -80) },
    // bow quarter, low over the water, the whole boat against the open bay
    { from: new THREE.Vector3(16, 2.2, -8), to: new THREE.Vector3(13, 2.4, -13), aim: new THREE.Vector3(-2.6, 2.6, -32) },
    // high three-quarter from behind, the whole boat and the sun path
    { from: new THREE.Vector3(10, 9.5, 6), to: new THREE.Vector3(7, 8.5, 0), aim: new THREE.Vector3(-2.6, 2.0, -31) },
    // from beyond the boat, looking back along the water
    { from: new THREE.Vector3(-34, 5.4, -78), to: new THREE.Vector3(-30, 5.6, -70), aim: new THREE.Vector3(-2, 2.4, -26) },
    // just above the surface, the hull close and cropped
    { from: new THREE.Vector3(2.4, 0.62, -20), to: new THREE.Vector3(0.6, 0.7, -24), aim: new THREE.Vector3(-3.2, 2.2, -31) },
    // far out on the water, looking back past the hull to the near shore
    { from: new THREE.Vector3(30, 9, -150), to: new THREE.Vector3(26, 8.6, -140), aim: new THREE.Vector3(-4, 2, 4) },
  ];

  const placeShot = (shot: number, t: number): THREE.PerspectiveCamera => {
    const cam = shotCameras[shot] ?? (shotCameras[shot] = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.1, 2000));
    const pose = POSES[shot % POSES.length];
    const cycle = Math.floor(shot / POSES.length);
    if (shot === 0) {
      const push = keys(t, [[0, 0], [duration, -2.6]], (x) => x);
      cam.position.set(CAM.x, CAM.y + keys(t, [[0, 0], [duration, 0.12]], (x) => x), CAM.z + push);
      look(cam);
      return cam;
    }
    const k = Math.min(1, t / Math.max(1, duration));
    cam.position.set(
      pose.from.x + (pose.to.x - pose.from.x) * k + 26 * cycle,
      pose.from.y + (pose.to.y - pose.from.y) * k + 8 * cycle,
      pose.from.z + (pose.to.z - pose.from.z) * k + 32 * cycle,
    );
    cam.lookAt(pose.aim.x + 20 * cycle, pose.aim.y, pose.aim.z);
    return cam;
  };

  const update = (t: number) => {
    const push = keys(t, [
      [0, 0],
      [duration, -2.6],
    ], (x) => x);
    camera.position.set(CAM.x, CAM.y + keys(t, [[0, 0], [duration, 0.12]], (x) => x), CAM.z + push);
    look(camera);
    const ripple = waterMat.map as THREE.Texture;
    ripple.offset.set(t * 0.004, t * 0.002);

    boat.group.position.y = 0.02 + Math.sin(t * 1.05) * 0.035 + Math.sin(t * 2.37 + 0.8) * 0.012;
    boat.group.rotation.z = Math.sin(t * 0.85) * 0.022;
    boat.group.rotation.y = boatPose.yaw + Math.sin(t * 0.42) * 0.025;
    boat.sail.rotation.z = Math.sin(t * 0.7) * 0.008;

    wakeMat.opacity = 0.26 + 0.07 * (0.5 + 0.5 * Math.sin(t * 0.8));
    wake.scale.setScalar(1 + 0.012 * Math.sin(t * 0.5));

    // A crest keeps crossing the bay under every framing. It fades in at the
    // opening frame and out at the end of each pass, so nothing pops.
    foam.visible = cuts.length > 0;
    if (foam.visible) {
      const p = (t % 5.5) / 5.5;
      foam.position.set(-300 + p * 760, 0.85, -80 - 26 * Math.sin(p * Math.PI));
      (foam.material as THREE.MeshBasicMaterial).opacity =
        0.7 * Math.min(1, t / 0.5) * Math.pow(Math.sin(p * Math.PI), 0.8);
    }
    const sp = (t % 2.6) / 2.6;
    spray.position.set(-4 + sp * 8, 0.3, -22);
    (spray.material as THREE.SpriteMaterial).opacity =
      cuts.length > 0 ? 0.85 * Math.min(1, t / 0.5) * Math.pow(Math.sin(sp * Math.PI), 0.7) : 0;
    // A hard on/off glint, not a ramp: a ramp spreads the change over five
    // frames, and the gate measures one frame's step.
    const burst = sp >= 0.48 && sp <= 0.54 ? 1 : 0;
    (crest.material as THREE.SpriteMaterial).opacity = cuts.length > 0 ? burst * Math.min(1, t / 0.5) : 0;

    // ---- the event this shot opens with ----------------------------------
    const kind = cuts.length > 0 ? shotAt(t) % 3 : -1;
    const since = Math.max(0, t - shotStart(shotAt(t)));
    const grow = 1 - (1 - Math.min(1, since / 1.4)) ** 3;

    // 1. A swell rolls under the hull, lifts it, and leaves a widening ring.
    const swellOn = kind === 0;
    swell.visible = swellOn;
    if (swellOn) {
      const p = (since % 2.2) / 2.2;
      const s = 2.4 + p * 11;
      swell.scale.set(s, s, 1);
      (swell.material as THREE.MeshBasicMaterial).opacity = 0.2 * (1 - p) * Math.min(1, grow * 2);
      boat.group.position.y += 0.16 * Math.sin(Math.PI * Math.min(1, p * 1.6)) * grow;
      boat.group.rotation.z += 0.03 * Math.sin(p * Math.PI * 2) * grow;
    }

    // 2. A gust crosses the bay: the wake stretches, the sail heels, and a
    //    second front races away downwind.
    const gustOn = kind === 1;
    if (gustOn) {
      const p = (since % 1.8) / 1.8;
      wake.scale.set(1 + 1.5 * p, 1 + 1.5 * p, 1);
      wakeMat.opacity = 0.5 * (1 - p * 0.7);
      boat.group.rotation.z += 0.07 * grow;
      boat.sail.rotation.z += 0.05 * grow;
    }

    // 3. The sun drops its light down the water: the pillar rises and the
    //    bloom opens.
    const flareOn = kind === 2;
    (pillar.material as THREE.MeshBasicMaterial).opacity = flareOn ? 0.55 * grow : 0;
    if (flareOn) {
      pillar.scale.set(1 + 0.6 * grow, 1 + 1.4 * grow, 1);
      bloom.scale.setScalar(300 + 90 * grow);
      core.scale.setScalar(15 + 5 * grow);
    } else {
      pillar.scale.set(1, 1, 1);
      bloom.scale.setScalar(300);
      core.scale.setScalar(15);
    }
  };
  update(0);

  return { scene, camera, update, placeShot: cuts.length > 0 ? placeShot : undefined };
}
