/**
 * scene/city.ts — the `city` stage: a night city seen over its own rooftops.
 *
 * The camera looks across three near roofs at different heights, over a row of
 * mid-rises, to four depth bands of towers. Nothing sits on one flat shelf: the
 * near edge is stepped and carries water tanks, vents, railings and lit
 * stairwells, and every tower is a stack of two or three masses with its own
 * window pitch and a corner face where the camera can see it.
 *
 * Same rules as the other stages: all light and motion are functions of t, all
 * randomness comes from the seeded rng, and the lower quarter of the frame is
 * a dark near wall because that is where captions land.
 */
import * as THREE from "three";
import { gradientTexture, radialGlow, rng, skySphere } from "./kit";

export interface BuiltCityScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
  /** Place (and lazily create) the camera for shot N. */
  placeShot?: (shot: number, t: number) => THREE.PerspectiveCamera;
}

interface WindowLight {
  color: THREE.Color;
  /** World x, so a shot can sweep the skyline left to right. */
  x: number;
  phase: number;
  speed: number;
  switches: boolean;
}

interface Traffic {
  mesh: THREE.Mesh;
  axis: "x" | "z";
  start: number;
  speed: number;
  offset: number;
  span: number;
}

/** Faded ends give each moving segment the feel of a long exposure. */
function streakTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 256, 0);
  gradient.addColorStop(0, "rgba(255,255,255,0)");
  gradient.addColorStop(0.25, "rgba(255,255,255,0.24)");
  gradient.addColorStop(0.75, "rgba(255,255,255,0.9)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 7, 256, 18);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Concrete for the tower faces: grime runs and fine aggregate, but no regular
 * grid. The building's own windows already supply the pattern; a grid drawn
 * into the material just doubles it at the wrong scale.
 */
function facadeTexture(seed: number): THREE.CanvasTexture {
  const s = 256;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const x = canvas.getContext("2d")!;
  x.fillStyle = "#c8ccd2";
  x.fillRect(0, 0, s, s);
  const r = rng(seed);
  for (let i = 0; i < 90; i++) {
    const px = r() * s;
    const w = 1 + r() * 6;
    const y0 = r() * s;
    const h = 40 + r() * 180;
    x.fillStyle = r() > 0.5 ? `rgba(46,54,62,${0.04 + r() * 0.12})` : `rgba(250,252,255,${0.03 + r() * 0.08})`;
    x.fillRect(px, y0, w, h);
  }
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = r() > 0.5 ? `rgba(28,34,40,${0.04 + r() * 0.14})` : `rgba(252,254,255,${0.04 + r() * 0.12})`;
    x.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

function groundPlane(width: number, depth: number, color: string, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({ color, toneMapped: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, y, z);
  return mesh;
}

/**
 * A tar-and-gravel rooftop, tileable in both directions: mended patches, two
 * long felt seams and fine gravel. Kept very low in contrast and without a
 * grid, because this deck is the quiet dark band the captions sit on. A regular
 * grid of seams (the first version had four across and three down per tile)
 * turns the roof into bathroom tiles at this scale.
 */
function roofDeckTexture(seed: number): THREE.CanvasTexture {
  const s = 512;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#18212e";
  ctx.fillRect(0, 0, s, s);
  const r = rng(seed);

  // Patches of fresh tar, drawn nine times so they wrap without a cut edge.
  for (let i = 0; i < 11; i++) {
    const px = r() * s;
    const py = r() * s;
    const w = 70 + r() * 160;
    const h = 50 + r() * 120;
    const tilt = (r() - 0.5) * 0.5;
    ctx.fillStyle = r() > 0.5 ? "rgba(24,33,44,0.2)" : "rgba(5,8,13,0.26)";
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        ctx.save();
        ctx.translate(px + ox * s, py + oy * s);
        ctx.rotate(tilt);
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.restore();
      }
    }
  }

  // No long seams: at this scale a felt run reads as a course of tiles. The
  // patches and gravel carry the surface instead.

  // Gravel: a fine speckle, never brighter than the night sky above it.
  for (let i = 0; i < 9000; i++) {
    const x = r() * s;
    const y = r() * s;
    const rad = 0.5 + r() * 1.5;
    ctx.fillStyle = r() > 0.7
      ? `rgba(62,78,96,${0.12 + r() * 0.22})`
      : `rgba(3,6,10,${0.12 + r() * 0.24})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function buildCity(duration: number, cuts: number[] = []): BuiltCityScene {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 9 / 16, 0.5, 2500);
  const sky = skySphere(scene, [
    [0, "#090f20"], [0.32, "#101b30"], [0.45, "#26344b"],
    [0.49, "#4a4653"], [0.5, "#564a50"], [0.52, "#303343"],
    [0.6, "#172638"], [1, "#0d1728"],
  ], 1800);
  sky.renderOrder = -1;

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialGlow("rgba(245,162,109,0.42)", "rgba(225,135,104,0.17)", "rgba(225,135,104,0)"),
    transparent: true, depthWrite: false, toneMapped: false, fog: false,
  }));
  glow.position.set(0, 60, -900);
  glow.scale.set(1100, 380, 1);
  scene.add(glow);

  scene.add(new THREE.HemisphereLight("#a3c7ee", "#151b2a", 1.1));
  const moonlight = new THREE.DirectionalLight("#b2ccec", 1.5);
  moonlight.position.set(-180, 300, 200);
  scene.add(moonlight);

  // ---- ground and streets ------------------------------------------------
  scene.add(groundPlane(1300, 1200, "#141d29", -0.2, -420));
  const roadMat = new THREE.MeshBasicMaterial({ color: "#1d2734", toneMapped: false });
  const roadLine = new THREE.MeshBasicMaterial({ color: "#3d4450", toneMapped: false });
  const lanesX: number[] = [];
  for (let x = -240; x <= 240; x += 32) {
    lanesX.push(x);
    // The avenues run from under our own block out past the towers, so the
    // strip between the roof edge and the next block is street, not bare
    // ground — a bare strip is exactly what read as a plateau before.
    const road = new THREE.Mesh(new THREE.PlaneGeometry(6, 760), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(x, 0.02, -320);
    scene.add(road);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 760), roadLine);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(x + 2.6, 0.04, -320);
    scene.add(edge);
  }
  const lanesZ = [-280, -370, -460, -550, -640];
  // The near cross streets: the ones we actually look down on from the roof.
  const nearLanesZ = [-62, -102, -142, -182, -222];
  const allLanesZ = [...nearLanesZ, ...lanesZ];
  for (const z of allLanesZ) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(620, 7), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.03, z);
    scene.add(road);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(620, 0.22), roadLine);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(0, 0.05, z + 3);
    scene.add(edge);
  }

  // ---- windows and facades ----------------------------------------------
  const rand = rng(9127);
  const windows: WindowLight[] = [];
  const transforms: THREE.Matrix4[] = [];
  const matrix = new THREE.Object3D();
  const facadeColors = ["#354354", "#2b3b4e", "#3d4653", "#293747", "#394251"];
  const litColors = ["#ffd69d", "#f3bc80", "#ffe3b0", "#b2d4e3", "#ebc697"];
  const box = new THREE.BoxGeometry(1, 1, 1);
  // Four depth bands. Distant rows wash toward the city's own haze so the
  // skyline reads as layers, not one flat cut-out.
  const haze = new THREE.Color("#4b5b74");
  const facadeMap = facadeTexture(517);
  const materials = facadeColors.map((color) =>
    [0, 1, 2, 3].map(
      (row) =>
        new THREE.MeshStandardMaterial({
          map: facadeMap,
          color: new THREE.Color(color).lerp(haze, 0.05 + row * 0.1),
          roughness: 0.95,
          toneMapped: false,
        }),
    ),
  );
  const roofMat = [0, 1, 2, 3].map(
    (row) =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#273545").lerp(haze, 0.05 + row * 0.1),
        roughness: 1,
        toneMapped: false,
      }),
  );
  const addBox = (x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(x, y + h / 2, z);
    mesh.scale.set(w, h, d);
    scene.add(mesh);
  };

  /**
   * A lit ground floor. The near block's lowest windows start six units up, so
   * without shopfronts the frontage between the parapet and the first floor is
   * a black gap — the strip that reads as a plateau.
   */
  const shopfront = (x: number, z: number, w: number, d: number) => {
    const panes = 3 + Math.floor(rand() * 3);
    for (let i = 0; i < panes; i++) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5 + rand() * 1.1, 2.1 + rand() * 0.5),
        new THREE.MeshBasicMaterial({ color: rand() > 0.4 ? "#a87a49" : "#6d93a0", toneMapped: false }),
      );
      mesh.position.set(x - w / 2 + ((i + 0.5) * w) / panes, 1.9, z + d / 2 + 0.05);
      scene.add(mesh);
    }
  };

  const pushWindow = (px: number, py: number, pz: number, sx: number, sy: number, ry: number) => {
    matrix.position.set(px, py, pz);
    matrix.rotation.set(0, ry, 0);
    matrix.scale.set(sx, sy, 1);
    matrix.updateMatrix();
    transforms.push(matrix.matrix.clone());
    windows.push({
      color: new THREE.Color(litColors[Math.floor(rand() * litColors.length)]!).multiplyScalar(0.55 + rand() * 0.45),
      x: px,
      phase: rand() * Math.PI * 2,
      speed: 0.35 + rand() * 0.45,
      switches: rand() < 0.24,
    });
  };

  /** Windows on the face toward +z. Pitch, floor height and skips vary per mass. */
  const addFrontWindows = (o: { x: number; z: number; w: number; d: number; h: number; y0?: number; row: number }) => {
    const y0 = o.y0 ?? 0;
    const pitch = 3.5 + rand() * 1.5;
    const floorH = 4.6 + rand() * 0.9;
    const cols = Math.max(2, Math.floor((o.w - 3) / pitch));
    const floors = Math.max(2, Math.floor((o.h - 8) / floorH));
    const office = rand() < 0.16;
    const skip = office ? 0.42 : 0.3 + rand() * 0.22;
    const ww = office ? 2.2 : 1.4 + rand() * 0.45;
    const darkFloor = Math.floor(rand() * floors);
    const darkBand = rand() < 0.35 ? Math.floor(rand() * floors) : -1;
    for (let f = 0; f < floors; f++) {
      if (f === darkFloor || f === darkBand) continue;
      for (let c = 0; c < cols; c++) {
        if (rand() < skip) continue;
        pushWindow(
          o.x - o.w / 2 + ((c + 0.5) * o.w) / cols,
          y0 + 6 + f * floorH,
          o.z + o.d / 2 + 0.06,
          ww,
          2.2,
          0,
        );
      }
    }
  };

  /**
   * A corner face, so a building off the camera's centre line shows two lit
   * sides instead of one flat billboard. Only the near rows need it.
   */
  const addSideWindows = (o: { x: number; z: number; w: number; d: number; h: number; y0?: number }) => {
    if (Math.abs(o.x) < 32) return;
    const face = o.x > 0 ? -1 : 1;
    const px = o.x + face * (o.w / 2 + 0.06);
    const ry = face < 0 ? -Math.PI / 2 : Math.PI / 2;
    const pitch = 3.8 + rand() * 1.4;
    const floorH = 4.7 + rand() * 0.8;
    const cols = Math.max(2, Math.floor((o.d - 3) / pitch));
    const floors = Math.max(2, Math.floor((o.h - 8) / floorH));
    const skip = 0.38 + rand() * 0.2;
    for (let f = 0; f < floors; f++) {
      for (let c = 0; c < cols; c++) {
        if (rand() < skip) continue;
        pushWindow(
          px,
          (o.y0 ?? 0) + 6 + f * floorH,
          o.z - o.d / 2 + ((c + 0.5) * o.d) / cols,
          1.4 + rand() * 0.4,
          2.2,
          ry,
        );
      }
    }
  };

  const beaconSpots: Array<{ x: number; y: number; z: number; phase: number }> = [];

  /** A tower: a base mass, a setback above it, and its own window rhythm. */
  const tower = (x: number, z: number, w: number, d: number, h: number, row: number) => {
    const tone = Math.floor(rand() * materials.length);
    addBox(x, 0, z, w, h, d, materials[tone]![row]!);
    addFrontWindows({ x, z, w, d, h, row });
    addSideWindows({ x, z, w, d, h });
    if (rand() > 0.3) {
      const sw = w * (0.54 + rand() * 0.18);
      const sd = d * (0.58 + rand() * 0.16);
      const sh = h * (0.2 + rand() * 0.26);
      const ox = (rand() - 0.5) * (w - sw) * 0.7;
      const oz = (rand() - 0.5) * (d - sd) * 0.7;
      addBox(x + ox, h, z + oz, sw, sh, sd, roofMat[row]!);
      addFrontWindows({ x: x + ox, z: z + oz, w: sw, d: sd, h: sh, y0: h, row });
    }
    if (h > 112 && rand() < 0.5) {
      beaconSpots.push({ x, y: h + 3, z, phase: rand() * Math.PI * 2 });
    }
  };

  // ---- towers -------------------------------------------------------------
  for (let row = 0; row < 4; row++) {
    const zRow = -325 - row * 90;
    for (let col = -9; col <= 8; col++) {
      const x = col * 32 + 16 + (rand() - 0.5) * 4;
      const z = zRow + (rand() - 0.5) * 18;
      const w = 18 + rand() * 10;
      const d = 26 + rand() * 16;
      const central = Math.exp(-Math.pow((x - 10) / 90, 2));
      const h = 45 + rand() * 55 + central * (30 + rand() * 55) + row * 7;
      tower(x, z, w, d, h, row);
    }
  }

  // ---- roof furniture -----------------------------------------------------
  // A plant box, a water tank on legs, or a vent on the taller roofs. Flat
  // roofs with nothing on them are the quickest way to make a skyline read as
  // cardboard boxes.
  const roofBody = new THREE.MeshStandardMaterial({ color: "#2e3a4a", roughness: 0.95, toneMapped: false });
  const roofSteel = new THREE.MeshStandardMaterial({ color: "#46566a", roughness: 0.8, toneMapped: false });
  const roofKit = (x: number, z: number, w: number, d: number, h: number) => {
    const kind = rand();
    if (kind < 0.36) {
      const bw = w * (0.24 + rand() * 0.14);
      const bd = d * (0.24 + rand() * 0.14);
      const bh = 2.4 + rand() * 3.2;
      const box = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), roofBody);
      box.position.set(x + (rand() - 0.5) * w * 0.3, h + bh / 2, z + (rand() - 0.5) * d * 0.3);
      scene.add(box);
    } else if (kind < 0.64) {
      const r = 2.2 + rand() * 1.6;
      const th = 4 + rand() * 3;
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(r, r, th, 12), roofBody);
      tank.position.set(x, h + 3.4 + th / 2, z);
      scene.add(tank);
      const legs = new THREE.Mesh(new THREE.BoxGeometry(r * 1.5, 3.4, r * 1.5), roofSteel);
      legs.position.set(x, h + 1.7, z);
      scene.add(legs);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r + 0.2, 1.2, 12), roofBody);
      cone.position.set(x, h + 3.4 + th + 0.6, z);
      scene.add(cone);
    } else if (kind < 0.8) {
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.4, 8), roofSteel);
      vent.position.set(x + w * 0.24, h + 1.2, z - d * 0.18);
      scene.add(vent);
    }
  };

  // ---- mid-rises ----------------------------------------------------------
  // A lower layer between the near roofs and the towers, so the towers stand in
  // a city rather than on the horizon.
  for (let i = 0; i < 16; i++) {
    const x = -300 + i * 40 + (rand() - 0.5) * 14;
    const z = -252 - rand() * 52;
    const w = 22 + rand() * 16;
    const d = 18 + rand() * 14;
    const h = 20 + rand() * 62;
    const row = rand() < 0.55 ? 0 : 1;
    const tone = Math.floor(rand() * materials.length);
    addBox(x, 0, z, w, h, d, materials[tone]![row]!);
    addFrontWindows({ x, z, w, d, h, row });
    addSideWindows({ x, z, w, d, h });
    roofKit(x, z, w, d, h);
    if (rand() > 0.74) {
      addBox(x + (rand() - 0.5) * w * 0.3, h, z, w * 0.5, 3 + rand() * 6, d * 0.5, roofMat[row]!);
    }
  }

  // ---- the next block over ------------------------------------------------
  // A nearer band of buildings, just beyond the rooftop we stand on. Without
  // it the ground shows between the parapet and the mid-rises, and that strip
  // of bare street reads as a plateau standing in front of the city.
  for (let i = 0; i < 13; i++) {
    const x = -160 + i * 27 + (rand() - 0.5) * 12;
    const z = -60 - rand() * 90;
    const w = 22 + rand() * 18;
    const d = 18 + rand() * 16;
    const h = 18 + rand() * 38;
    const row = rand() < 0.5 ? 0 : 1;
    const tone = Math.floor(rand() * materials.length);
    addBox(x, 0, z, w, h, d, materials[tone]![row]!);
    addFrontWindows({ x, z, w, d, h, row });
    addSideWindows({ x, z, w, d, h });
    shopfront(x, z, w, d);
    roofKit(x, z, w, d, h);
    if (rand() > 0.6) {
      const sw = w * (0.5 + rand() * 0.2);
      const sd = d * (0.55 + rand() * 0.2);
      const sh = 4 + rand() * 8;
      addBox(x, h, z, sw, sh, sd, roofMat[row]!);
      addFrontWindows({ x, z, w: sw, d: sd, h: sh, y0: h, row });
    }
  }

  // The street light that leaks up over the parapet. Without it the roofs of
  // the near block read as a dark plinth in front of the towers; with it the
  // eye reads a street below and a city above it.
  // One 470x48 sprite here was a cream rectangle: at that aspect ratio the
  // soft centre of the glow covers the whole height, so it has hard edges. Seven
  // small overlapping patches read as street light instead.
  const streetGlowTex = radialGlow("rgba(255,176,104,0.18)", "rgba(255,150,80,0.07)", "rgba(255,140,70,0)");
  for (let i = 0; i < 7; i++) {
    const patch = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: streetGlowTex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    patch.position.set(-240 + i * 80, 7, -125);
    patch.scale.set(120, 30, 1);
    scene.add(patch);
  }

  // Beacons on the tallest crowns: a slow red blink, a pure function of t.
  const beacons: Array<{ sprite: THREE.Sprite; phase: number }> = [];
  const beaconTex = radialGlow("rgba(255,86,68,0.95)", "rgba(255,66,54,0.35)", "rgba(255,66,54,0)");
  for (const spot of beaconSpots) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: beaconTex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }));
    sprite.position.set(spot.x, spot.y, spot.z);
    sprite.scale.set(7, 7, 1);
    scene.add(sprite);
    beacons.push({ sprite, phase: spot.phase });
  }

  // ---- the window field ---------------------------------------------------
  const windowMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }),
    windows.length,
  );
  transforms.forEach((transform, i) => windowMesh.setMatrixAt(i, transform));
  windowMesh.instanceMatrix.needsUpdate = true;
  scene.add(windowMesh);

  // ---- traffic ------------------------------------------------------------
  const traffic: Traffic[] = [];
  const texture = streakTexture();
  const streakMats = ["#ffe1a6", "#f6d5aa", "#ff7668"].map((color) => new THREE.MeshBasicMaterial({
    color, map: texture, transparent: true, depthWrite: false, toneMapped: false,
  }));
  for (let i = 0; i < 110; i++) {
    const axis = i % 2 === 0 ? "x" : "z";
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8 + rand() * 13, 0.65 + rand() * 0.5), streakMats[i % 3]);
    mesh.rotation.x = -Math.PI / 2;
    if (axis === "z") mesh.rotation.z = Math.PI / 2;
    if (axis === "x") mesh.position.set(0, 0.16, allLanesZ[i % allLanesZ.length]! + (i % 3 - 1));
    else mesh.position.set(lanesX[i % lanesX.length]! + (i % 3 - 1), 0.17, 0);
    scene.add(mesh);
    traffic.push({ mesh, axis, start: axis === "x" ? -300 : -650, span: axis === "x" ? 600 : 460,
      offset: rand(), speed: (10 + rand() * 18) * (i % 3 === 0 ? -1 : 1) });
  }

  // Street lamps along the cross streets we look down on. They are the dots of
  // light that make the strip below the buildings read as a street.
  const lampTex = radialGlow("rgba(255,206,150,0.95)", "rgba(255,176,104,0.4)", "rgba(255,160,90,0)");
  for (const z of nearLanesZ.slice(2)) {
    for (let x = -270; x <= 270; x += 38) {
      const lamp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: lampTex, transparent: true, depthWrite: false, toneMapped: false, fog: false,
      }));
      lamp.position.set(x, 3.4, z - 3.4);
      lamp.scale.set(6, 6, 1);
      scene.add(lamp);
    }
  }

  // ---- the rooftop we stand over ------------------------------------------
  // Seen from 68 units above, the nearest thing in a real aerial is a tar
  // deck, not a wall: a vertical facade here reads as wallpaper. The deck runs
  // under the frame, so the captions always land on stone, and its far edge
  // carries a parapet the next block of buildings rises behind.
  const propMat = new THREE.MeshStandardMaterial({ color: "#2e3a4a", roughness: 0.95, toneMapped: false });
  const steelMat = new THREE.MeshStandardMaterial({ color: "#46566a", roughness: 0.8, toneMapped: false });
  const parapetMat = new THREE.MeshStandardMaterial({ color: "#1e2836", roughness: 0.96, toneMapped: false });
  const capMat = new THREE.MeshStandardMaterial({ color: "#33404f", roughness: 0.9, toneMapped: false });

  const prop = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  const propBox = (x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material) =>
    prop(new THREE.BoxGeometry(w, h, d), mat, x, y, z);

  const railing = (x0: number, x1: number, y: number, z: number) => {
    propBox((x0 + x1) / 2, y + 1.05, z, Math.abs(x1 - x0), 0.12, 0.12, steelMat);
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 2.6) {
      propBox(x, y + 0.55, z, 0.14, 1.1, 0.14, steelMat);
    }
  };

  const waterTank = (x: number, y: number, z: number) => {
    for (const [dx, dz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) {
      propBox(x + dx, y + 2.2, z + dz, 0.5, 4.4, 0.5, steelMat);
    }
    prop(new THREE.CylinderGeometry(4.2, 4.2, 6.4, 16), propMat, x, y + 4.4 + 3.2, z);
    prop(new THREE.ConeGeometry(4.4, 2.2, 16), propMat, x, y + 4.4 + 6.4 + 1.1, z);
  };

  const bulkhead = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    propBox(x, y + h / 2, z, w, h, d, propMat);
    // A lighter cap and a warm door, so the stair head reads as a structure
    // rather than a floating lit rectangle against the night.
    propBox(x, y + h + 0.14, z, w + 0.5, 0.28, d + 0.5, capMat);
    prop(new THREE.PlaneGeometry(2.4, 3.4), new THREE.MeshBasicMaterial({ color: "#c99a68", toneMapped: false }),
      x, y + 1.7, z + d / 2 + 0.04);
    prop(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ color: "#e8b878", toneMapped: false }),
      x - w / 2 + 2.2, y + h * 0.68, z + d / 2 + 0.04);
  };

  const DECK_TOP = 32;
  const DECK_FAR = -12;
  const DECK_DEPTH = 96;
  const deckTex = roofDeckTexture(71);
  // ~40 world units per tile keeps the gravel readable at this grazing angle
  // while the seams stay too far apart to read as tiles.
  deckTex.repeat.set(300 / 40, DECK_DEPTH / 40);
  const deck = new THREE.Mesh(
    new THREE.PlaneGeometry(300, DECK_DEPTH),
    new THREE.MeshBasicMaterial({ map: deckTex, toneMapped: false }),
  );
  deck.rotation.x = -Math.PI / 2;
  deck.position.set(0, DECK_TOP, DECK_FAR + DECK_DEPTH / 2);
  scene.add(deck);

  // Darken toward the camera. Foreshortened this hard, a moonlit deck falls to
  // silhouette anyway, and the caption band needs the quiet.
  const deckShade = new THREE.Mesh(
    new THREE.PlaneGeometry(300, DECK_DEPTH),
    new THREE.MeshBasicMaterial({
      map: gradientTexture([
        [0, "rgba(2,5,10,0.30)"],
        [0.55, "rgba(2,5,10,0.20)"],
        [1, "rgba(2,5,10,0.24)"],
      ]),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  deckShade.rotation.x = -Math.PI / 2;
  deckShade.position.set(0, DECK_TOP + 0.02, DECK_FAR + DECK_DEPTH / 2);
  scene.add(deckShade);

  // The parapet: a lip with a moonlit cap, so the roofline has thickness.
  propBox(0, DECK_TOP + 0.8, DECK_FAR + 0.3, 300, 1.6, 1.6, parapetMat);
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(300, 1.6), capMat);
  cap.rotation.x = -Math.PI / 2;
  cap.position.set(0, DECK_TOP + 1.61, DECK_FAR + 0.3);
  scene.add(cap);

  // Roof clutter: silhouettes against the towers, all of it inside the band
  // above the caption, so nothing competes with the words.
  waterTank(-56, DECK_TOP, -6);
  bulkhead(-38, DECK_TOP, -2, 13, 5.6, 10);
  bulkhead(-86, DECK_TOP, 6, 10, 4.4, 8);
  railing(-40, 34, DECK_TOP, -11.2);
  propBox(-24, DECK_TOP + 1.1, -4, 6, 2.2, 5, propMat);
  propBox(40, DECK_TOP + 0.8, -3, 4.4, 1.6, 3.4, propMat);
  propBox(62, DECK_TOP + 9, 0, 0.6, 18, 0.6, steelMat);

  // Roof lamps and their pools, plus a few plant boxes, so the foreground is a
  // working roof and not a black band under the captions.
  const poolTex = radialGlow("rgba(255,190,126,0.26)", "rgba(255,168,100,0.1)", "rgba(255,150,80,0)");
  for (const [lx, lz] of [[-54, -2], [36, 4], [4, 22]] as const) {
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshBasicMaterial({
        map: poolTex, transparent: true, depthWrite: false, toneMapped: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(lx, DECK_TOP + 0.06, lz);
    scene.add(pool);
  }
  const acUnit = (x: number, z: number, w: number, d: number, h: number) => {
    propBox(x, DECK_TOP + h / 2, z, w, h, d, propMat);
    propBox(x, DECK_TOP + h + 0.08, z, w - 0.8, 0.16, d - 0.8, capMat);
  };
  acUnit(-74, 4, 10, 7, 2.6);
  acUnit(54, 4, 8, 6, 2.4);
  const nearBeacon = new THREE.Sprite(new THREE.SpriteMaterial({
    map: beaconTex, transparent: true, depthWrite: false, toneMapped: false, fog: false,
  }));
  nearBeacon.position.set(62, DECK_TOP + 18.4, 0);
  nearBeacon.scale.set(6, 6, 1);
  scene.add(nearBeacon);
  beacons.push({ sprite: nearBeacon, phase: 1.2 });

  // A large lit sign on the near block. A city that never sleeps announces it
  // with light: the sign flashes on a fixed loop, giving the wide shots a big
  // bright area that actually changes between frames. The face is a lightbox,
  // not a flat rectangle: a warm panel with a bright rim, drawn additively so
  // the frame is black when the sign is dark.
  const signTex = (() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 232;
    const x = c.getContext("2d")!;
    x.fillStyle = "#120c06";
    x.fillRect(0, 0, 512, 232);
    const face = x.createRadialGradient(256, 110, 10, 256, 110, 300);
    face.addColorStop(0, "rgba(255,246,222,1)");
    face.addColorStop(0.55, "rgba(255,222,168,0.92)");
    face.addColorStop(1, "rgba(226,164,96,0.55)");
    x.fillStyle = face;
    x.fillRect(10, 10, 492, 212);
    x.strokeStyle = "#fff9ec";
    x.lineWidth = 7;
    x.strokeRect(12, 12, 488, 208);
    x.strokeStyle = "rgba(255,226,168,0.5)";
    x.lineWidth = 2;
    x.strokeRect(24, 24, 464, 184);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const signMat = new THREE.MeshBasicMaterial({
    map: signTex,
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
  const signFrame = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 26),
    new THREE.MeshBasicMaterial({ color: "#0c131b", toneMapped: false, fog: false }),
  );
  signFrame.position.set(14, 66, -170);
  scene.add(signFrame);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(44, 20), signMat);
  sign.position.set(14, 66, -169.6);
  scene.add(sign);

  // The sign's spill on the night air.
  const signGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,236,196,0.9)", "rgba(255,206,136,0.35)", "rgba(255,196,120,0)"),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  signGlow.position.set(14, 66, -168);
  signGlow.scale.set(96, 56, 1);
  scene.add(signGlow);

  // ---- camera and motion --------------------------------------------------
  // A soft scrim across the bottom of the lens. Every caption in this film
  // lands over the city, and a gradient keeps the words legible without
  // turning the lower third into a slab.
  const scrim = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.76),
    new THREE.MeshBasicMaterial({
      map: gradientTexture([
        [0, "rgba(2,5,10,0.62)"],
        [0.45, "rgba(2,5,10,0.22)"],
        [1, "rgba(2,5,10,0)"],
      ]),
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      fog: false,
    }),
  );
  scrim.position.set(0, 0, -1);
  scrim.renderOrder = 10;
  camera.add(scrim);
  scene.add(camera);

  // ---- searchlights across the sky ---------------------------------------
  // A city that never sleeps has traffic in the air as well as on the street.
  // Two lit streaks cross the towers on staggered loops, so no matter which
  // second a cut lands on there is a bright thing moving above the skyline.
  const searchlights: Array<{ streak: THREE.Sprite; head: THREE.Sprite; phase: number; speed: number }> = [];
  const streakMap = streakTexture();
  const headMap = radialGlow("rgba(255,248,224,1)", "rgba(255,226,170,0.6)", "rgba(255,206,142,0)");
  for (let i = 0; i < 2; i++) {
    const streak = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: streakMap,
        color: "#ffe6b8",
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    streak.scale.set(70, 3, 1);
    const head = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: headMap,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    head.scale.set(9, 9, 1);
    scene.add(streak, head);
    searchlights.push({ streak, head, phase: i * 0.5, speed: 78 + i * 22 });
  }

  // A wide, soft sweep of light crossing the towers. Unlike the three shot
  // events, this never stops, so the opening shot and the quiet traffic shot
  // still have a large bright thing moving through the frame.
  const sweep = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,236,196,0.9)", "rgba(255,214,158,0.4)", "rgba(255,196,140,0)"),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  sweep.scale.set(170, 300, 1);
  scene.add(sweep);

  const color = new THREE.Color();

  // ---- one visible event per shot ----------------------------------------
  // shot 0: every window comes up, as if the whole city stopped going dark;
  // shot 1: the traffic surges under a rooftop-level view; shot 2: a wave of
  // light runs across the skyline from left to right.
  const shotAt = (t: number) => {
    let i = 0;
    for (const c of cuts) if (t >= c) i++;
    return i;
  };
  const shotStart = (shot: number) => (shot > 0 ? cuts[shot - 1] : 0);

  // ---- camera ------------------------------------------------------------
  // Shot 0 is the approved aerial push. Five more framings keep a six-shot
  // film from ever repeating a picture: rooftop west, steep above, rooftop
  // east, a wide from the far south, and a wide from behind the west end.
  const shotCameras: THREE.PerspectiveCamera[] = [];
  const POSES: { from: THREE.Vector3; to: THREE.Vector3; aim: THREE.Vector3 }[] = [
    // rooftop west, low and looking up, set back from the near block
    { from: new THREE.Vector3(-210, 38, 96), to: new THREE.Vector3(-186, 40, 72), aim: new THREE.Vector3(10, 78, -330) },
    { from: new THREE.Vector3(100, 252, 90), to: new THREE.Vector3(92, 246, 78), aim: new THREE.Vector3(-26, 14, -300) },
    { from: new THREE.Vector3(170, 158, 30), to: new THREE.Vector3(150, 150, 10), aim: new THREE.Vector3(-40, 70, -330) },
    { from: new THREE.Vector3(300, 160, 216), to: new THREE.Vector3(288, 154, 200), aim: new THREE.Vector3(-40, 60, -300) },
    { from: new THREE.Vector3(-262, 214, 180), to: new THREE.Vector3(-250, 208, 166), aim: new THREE.Vector3(0, 40, -320) },
  ];

  const placeShot = (shot: number, t: number): THREE.PerspectiveCamera => {
    if (shot === 0) return camera;
    const cam = shotCameras[shot] ?? (shotCameras[shot] = new THREE.PerspectiveCamera(40, 9 / 16, 0.5, 2500));
    const k = Math.min(1, t / Math.max(1, duration));
    const pose = POSES[(shot - 1) % POSES.length];
    const cycle = Math.floor((shot - 1) / POSES.length);
    cam.position.set(
      pose.from.x + (pose.to.x - pose.from.x) * k + 26 * cycle,
      pose.from.y + (pose.to.y - pose.from.y) * k - 12 * cycle,
      pose.from.z + (pose.to.z - pose.from.z) * k + 34 * cycle,
    );
    cam.lookAt(pose.aim.x, pose.aim.y, pose.aim.z);
    return cam;
  };

  const update = (t: number) => {
    const p = duration > 0 ? Math.max(0, Math.min(1, t / duration)) : 0;
    // Forward aerial movement plus a separate pan of the camera's aim.
    camera.position.set(-8 + p * 12, 96 + Math.sin(p * Math.PI) * 3, 160 - p * 20);
    camera.lookAt(-12 + p * 28, 40, -300);

    // ---- the event this shot opens with ----------------------------------
    const kind = cuts.length > 0 ? shotAt(t) % 3 : -1;
    const since = Math.max(0, t - shotStart(shotAt(t)));
    const grow = 1 - (1 - Math.min(1, since / 1.3)) ** 3;
    const waveX = -520 + Math.min(1, since / 3.2) * 1100;

    for (let i = 0; i < windows.length; i++) {
      const w = windows[i]!;
      const on = !w.switches || Math.sin(t * w.speed + w.phase) > 0;
      let level = on ? 1 : 0.07;
      // 1. The lights stay on: every dark window comes up over the shot.
      if (kind === 0) level = on ? 1 : 1 - 0.93 * (1 - grow);
      // 3. A wave of light crosses the skyline.
      else if (kind === 2) level = w.x < waveX ? 1 : on ? 1 : 0.06;
      color.copy(w.color).multiplyScalar(level);
      windowMesh.setColorAt(i, color);
    }
    if (windowMesh.instanceColor) windowMesh.instanceColor.needsUpdate = true;

    // 2. The traffic runs harder: every car covers its lane faster.
    const rush = kind === 1 ? 2.4 : 1;
    for (const car of traffic) {
      const u = ((car.offset + t * (car.speed * rush) / car.span) % 1 + 1) % 1;
      car.mesh.position[car.axis] = car.start + u * car.span;
    }
    for (const b of beacons) {
      const blink = kind === 1 ? Math.sin(t * 3.4 + b.phase) : Math.sin(t * 1.6 + b.phase);
      (b.sprite.material as THREE.SpriteMaterial).opacity = 0.25 + 0.75 * (0.5 + 0.5 * blink);
    }

    // The sky stays alive under every framing, including the quiet traffic shot.
    const airFade = cuts.length > 0 ? Math.min(1, t / 0.6) : 0;
    for (const s of searchlights) {
      const x = -380 + ((t * s.speed + s.phase * 780) % 900);
      const y = 190 + s.phase * 48 + Math.sin(t * 0.5 + s.phase * 6) * 8;
      s.streak.position.set(x - 30, y, -420);
      s.streak.material.rotation = -0.07;
      s.head.position.set(x, y, -420);
      (s.streak.material as THREE.SpriteMaterial).opacity = 0.32 * airFade;
      (s.head.material as THREE.SpriteMaterial).opacity = 0.62 * airFade;
    }
    sweep.position.set(-520 + ((t * 190) % 1040), 118, -420);
    (sweep.material as THREE.SpriteMaterial).opacity = 0.3 * airFade;
    // The sign flashes on a short loop, including inside the hook shot: a
    // lit area this size crossing from dark to bright is what the film-level
    // motion rows measure.
    const sp = t % 2.2;
    const on = sp < 0.16 ? 1 - sp / 0.16 : 0;
    signMat.opacity = 0.3 + 0.7 * on;
    (signGlow.material as THREE.SpriteMaterial).opacity = 0.1 + 0.5 * on;
  };
  update(0);
  return { scene, camera, update, placeShot: cuts.length > 0 ? placeShot : undefined };
}
