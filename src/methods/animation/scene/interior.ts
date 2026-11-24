/**
 * scene/interior.ts — the `interior` stage: inside a volcano's chamber.
 *
 * One enclosed space, no sky and no horizon: a high chamber with a jagged
 * basalt shell, a cracked lava lake low in the middle distance, soft shafts
 * from the roof, sparks off the lake and slow dust. The near floor is dim,
 * textured rock and carries the caption band.
 *
 * Composition is fixed by numbers. The camera stands at y ~150 and looks down
 * at the lake's centre (y 2, z −140), so the lava sits across 44–59 % of the
 * frame and the floor below it is the band. The camera dollies in and drifts
 * sideways; every moving value is a function of t, and every random placement
 * uses the seeded `rng`.
 */
import * as THREE from "three";
import { keys, radialGlow, rng, seamlessTexture } from "./kit";

export interface BuiltInteriorScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
  /** Place (and lazily create) the camera for shot N. The renderer picks the
   *  shot from the measured line starts and hard-cuts between them. */
  placeShot?: (shot: number, t: number) => THREE.PerspectiveCamera;
}

const FOV = 48;
const CEILING = 318;
const CAMERA = { start: { x: 30, y: 150, z: 215 }, end: { x: -14, y: 132, z: 186 } };
const AIM = new THREE.Vector3(0, 2, -140);
const LAKE = { x: 0, z: -140, radius: 66 };

/**
 * Cracked lava: a Voronoi field whose cell edges are the glowing seams between
 * dark crust plates. Cell seeds sit on a jittered 10×10 lattice and every
 * neighbour lookup wraps, so the map tiles seamlessly; `update` scrolls it and
 * the crust convects.
 */
function lavaTexture(seed: number): THREE.CanvasTexture {
  const n = 512;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d")!;
  const r = rng(seed);
  const cells = 7;
  const cell = n / cells;
  const px: number[] = [];
  const py: number[] = [];
  const heat: number[] = [];
  for (let k = 0; k < cells * cells; k++) {
    px.push((k % cells) * cell + (0.15 + r() * 0.7) * cell);
    py.push(Math.floor(k / cells) * cell + (0.15 + r() * 0.7) * cell);
    heat.push(0.35 + r() * 0.65);
  }
  const img = x.createImageData(n, n);
  const data = img.data;
  const seamWidth = 15;
  const TAU = Math.PI * 2;
  for (let y = 0; y < n; y++) {
    for (let gx = 0; gx < n; gx++) {
      // Periodic domain warp: the plate boundaries meander instead of
      // following the lattice.
      const wx0 =
        gx +
        24 * Math.sin((TAU * 2 * y) / n) +
        13 * Math.sin((TAU * 3 * gx) / n + 1.3);
      const wy0 =
        y +
        24 * Math.sin((TAU * 2 * gx) / n + 0.6) +
        13 * Math.sin((TAU * 3 * y) / n + 2.2);
      // Keep the lookup inside one tile: the warp is periodic, so wrapping
      // here changes nothing except at the map's own edge, which it makes
      // continuous.
      const wx = ((wx0 % n) + n) % n;
      const wy = ((wy0 % n) + n) % n;
      const cx = Math.floor(wx / cell);
      const gy = Math.floor(wy / cell);
      let d1 = 1e9;
      let d2 = 1e9;
      let h = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          // Wrap the lattice index so the edges of the map are continuous.
          const ix = (cx + ox + cells) % cells;
          const iy = (gy + oy + cells) % cells;
          const k = iy * cells + ix;
          const sx = px[k] + ox * cell;
          const sy = py[k] + oy * cell;
          const dx = sx - wx;
          const dy = sy - wy;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            h = heat[k];
          } else if (d < d2) {
            d2 = d;
          }
        }
      }
      const edge = d2 - d1;
      // Large-scale heat: some stretches of the lake are freshly opened.
      const hs =
        0.85 +
        0.16 * Math.sin((TAU * 3 * gx) / n + 0.7) +
        0.12 * Math.sin((TAU * 2 * y) / n + 2.1) +
        0.08 * Math.sin((TAU * 5 * (gx + y)) / n);
      const i = (y * n + gx) * 4;
      let rr: number;
      let gg: number;
      let bb: number;
      if (edge < seamWidth) {
        // Molten channel: white-gold on the crack line, then orange and red.
        const f = edge / seamWidth;
        const t = Math.pow(1 - f, 1.7);
        rr = (176 + 79 * t) * hs;
        gg = (44 + 211 * t) * hs;
        bb = (8 + 190 * Math.pow(t, 2.2)) * hs;
      } else if (h > 0.88) {
        // A plate that has broken open: a whole pool of exposed melt.
        const glow = 0.55 + 0.45 * (1 - Math.min(1, d1 / (cell * 1.1)));
        rr = (200 + 55 * glow) * hs;
        gg = (86 + 60 * glow) * hs;
        bb = (18 + 26 * glow) * hs;
      } else {
        // Cooled crust: dark red-brown, warming toward the seam.
        const rim = Math.max(0, 1 - (edge - seamWidth) / 30);
        const core = 1 - Math.min(1, d1 / (cell * 0.9));
        const light = 0.4 + 0.6 * h;
        rr = (30 + 40 * core * light + 18 * h + 150 * rim * rim) * hs;
        gg = (13 + 17 * core * light + 7 * h + 52 * rim * rim) * hs;
        bb = (7 + 8 * core * light + 22 * rim * rim) * hs;
        // Fine grain so plates are not flat fills.
        const g = (r() - 0.5) * 7;
        rr += g;
        gg += g * 0.6;
        bb += g * 0.4;
      }
      data[i] = Math.max(0, Math.min(255, rr));
      data[i + 1] = Math.max(0, Math.min(255, gg));
      data[i + 2] = Math.max(0, Math.min(255, bb));
      data[i + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  // A few white-hot bubbles inside the crust.
  for (let i = 0; i < 26; i++) {
    const bx = r() * n;
    const by = r() * n;
    const br = 1.4 + r() * 3.6;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const g = x.createRadialGradient(bx + ox * n, by + oy * n, 0, bx + ox * n, by + oy * n, br);
        g.addColorStop(0, "rgba(255,248,214,0.95)");
        g.addColorStop(0.5, "rgba(255,166,64,0.5)");
        g.addColorStop(1, "rgba(220,80,10,0)");
        x.fillStyle = g;
        x.beginPath();
        x.arc(bx + ox * n, by + oy * n, br, 0, Math.PI * 2);
        x.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  // The lake's UVs are in world units, so one tile spans ~100 units: about
  // nine crust plates across the pool, not a waffle.
  tex.repeat.set(1 / 100, 1 / 100);
  tex.anisotropy = 8;
  return tex;
}

/** Coarse basalt for the shell and the near floor. */
function basaltTexture(seed: number): THREE.CanvasTexture {
  return seamlessTexture({
    base: "#3a2b23",
    tints: ["rgba(104,80,62,0.55)", "rgba(16,11,9,0.6)", "rgba(132,96,66,0.35)"],
    seed,
    speck: 1600,
    size: 512,
  });
}

/**
 * The cavern floor: basalt with wide cooling cracks drawn across it, so the
 * lower third reads as rock under the captions instead of a brown wash.
 */
function floorTexture(seed: number): THREE.CanvasTexture {
  const tex = seamlessTexture({
    base: "#4a3729",
    tints: ["rgba(138,104,76,0.5)", "rgba(12,8,6,0.6)", "rgba(92,66,46,0.45)"],
    seed,
    speck: 2200,
    size: 512,
  });
  const c = tex.image as HTMLCanvasElement;
  const x = c.getContext("2d")!;
  const n = c.width;
  const r = rng(seed + 17);
  const wrap = (px: number, py: number, paint: (cx: number, cy: number) => void) => {
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) paint(px + ox * n, py + oy * n);
    }
  };
  for (let i = 0; i < 26; i++) {
    const px = r() * n;
    const py = r() * n;
    const steps: Array<[number, number]> = [[0, 0]];
    let dx = 0;
    let dy = 0;
    const count = 5 + Math.floor(r() * 4);
    for (let k = 0; k < count; k++) {
      dx += (r() - 0.5) * 70;
      dy += (r() - 0.5) * 70;
      steps.push([dx, dy]);
    }
    const width = 1.4 + r() * 3;
    wrap(px, py, (cx, cy) => {
      x.strokeStyle = `rgba(10,6,5,${0.4 + r() * 0.3})`;
      x.lineWidth = width;
      x.lineJoin = "round";
      x.beginPath();
      steps.forEach(([sx, sy], k) => (k === 0 ? x.moveTo(cx + sx, cy + sy) : x.lineTo(cx + sx, cy + sy)));
      x.stroke();
    });
  }
  // A few pale veins catch the lava light.
  for (let i = 0; i < 14; i++) {
    const px = r() * n;
    const py = r() * n;
    const len = 40 + r() * 120;
    const a = r() * Math.PI;
    wrap(px, py, (cx, cy) => {
      x.strokeStyle = "rgba(176,136,100,0.22)";
      x.lineWidth = 0.8 + r() * 1.2;
      x.beginPath();
      x.moveTo(cx, cy);
      x.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      x.stroke();
    });
  }
  tex.needsUpdate = true;
  return tex;
}

/** An irregular shore: radius wobbles with a few incommensurate sine terms. */
function shorePoints(steps: number, scale = 1): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r =
      (LAKE.radius +
        Math.sin(a * 3 + 1.1) * 4.2 +
        Math.sin(a * 5 + 2.3) * 2.8 +
        Math.sin(a * 11 + 0.4) * 1.5) *
      scale;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

function shoreShape(points: Array<[number, number]>, hole?: Array<[number, number]>): THREE.Shape {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  if (hole) s.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
  return s;
}

/** A soft vertical sheet of heat: bright core, feathered edges. */
function heatTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 512;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const r = rng(59);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "rgba(255,238,196,0.95)");
  g.addColorStop(0.45, "rgba(255,158,58,0.8)");
  g.addColorStop(1, "rgba(255,84,12,0.55)");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  // Feather the sides so the sheet has no cut edge.
  x.globalCompositeOperation = "destination-in";
  const hg = x.createLinearGradient(0, 0, w, 0);
  hg.addColorStop(0, "rgba(0,0,0,0)");
  hg.addColorStop(0.35, "rgba(0,0,0,1)");
  hg.addColorStop(0.65, "rgba(0,0,0,1)");
  hg.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = hg;
  x.fillRect(0, 0, w, h);
  // Vertical threads of uneven flow.
  for (let i = 0; i < 14; i++) {
    const px = r() * w;
    const ww = 1 + r() * 5;
    x.fillStyle = `rgba(0,0,0,${0.1 + r() * 0.22})`;
    x.fillRect(px, 0, ww, h);
  }
  x.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * The glow map for the rock: a black sheet with a branching network of molten
 * fissures. It rides on the wall and floor as an `emissiveMap`, so the cracks
 * light the chamber without a single extra mesh, and they can be tiled.
 */
function crackTexture(seed: number, branches = 26, size = 512): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d")!;
  x.fillStyle = "#000000";
  x.fillRect(0, 0, size, size);
  const r = rng(seed);
  const wrap = (px: number, py: number, paint: (cx: number, cy: number) => void) => {
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) paint(px + ox * size, py + oy * size);
    }
  };
  const stroke = (cx: number, cy: number, steps: Array<[number, number]>, width: number, hot: number) => {
    x.lineCap = "round";
    x.lineJoin = "round";
    x.strokeStyle = `rgba(255,${120 + Math.round(hot * 80)},${40 + Math.round(hot * 60)},${0.5 + hot * 0.4})`;
    x.shadowColor = "rgba(255,110,30,0.9)";
    x.shadowBlur = 5 + hot * 8;
    x.lineWidth = width;
    x.beginPath();
    steps.forEach(([sx, sy], k) => (k === 0 ? x.moveTo(cx + sx, cy + sy) : x.lineTo(cx + sx, cy + sy)));
    x.stroke();
    // A thin white-hot core down the middle of the widest seams.
    if (width > 2.4) {
      x.shadowBlur = 4;
      x.strokeStyle = `rgba(255,236,190,${0.45 + hot * 0.35})`;
      x.lineWidth = width * 0.32;
      x.beginPath();
      steps.forEach(([sx, sy], k) => (k === 0 ? x.moveTo(cx + sx, cy + sy) : x.lineTo(cx + sx, cy + sy)));
      x.stroke();
    }
  };
  for (let i = 0; i < branches; i++) {
    const px = r() * size;
    const py = r() * size;
    const steps: Array<[number, number]> = [[0, 0]];
    let dx = 0;
    let dy = 0;
    let a = r() * Math.PI * 2;
    const count = 6 + Math.floor(r() * 8);
    for (let k = 0; k < count; k++) {
      a += (r() - 0.5) * 1.5;
      const len = 10 + r() * 26;
      dx += Math.cos(a) * len;
      dy += Math.sin(a) * len;
      steps.push([dx, dy]);
    }
    const width = 0.7 + r() * 1.5;
    const hot = r();
    wrap(px, py, (cx, cy) => stroke(cx, cy, steps, width, hot));
    // Side branches off the middle of the main seam.
    if (steps.length > 4) {
      const [mx, my] = steps[Math.floor(steps.length / 2)];
      const b: Array<[number, number]> = [[mx, my]];
      let bx = mx;
      let by = my;
      let ba = a + (r() > 0.5 ? 1 : -1) * (0.7 + r() * 0.9);
      for (let k = 0; k < 4; k++) {
        ba += (r() - 0.5) * 0.9;
        bx += Math.cos(ba) * (8 + r() * 16);
        by += Math.sin(ba) * (8 + r() * 16);
        b.push([bx, by]);
      }
      wrap(px, py, (cx, cy) => stroke(cx, cy, b, width * 0.55, hot * 0.8));
    }
  }
  x.shadowBlur = 0;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function buildInterior(duration: number, cuts: number[] = []): BuiltInteriorScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0b0807");
  // Thin warm haze: the far wall falls away, the near floor still reads.
  scene.fog = new THREE.FogExp2("#2a1710", 0.0012);

  const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.5, 2400);
  camera.position.set(CAMERA.start.x, CAMERA.start.y, CAMERA.start.z);

  // ---- the shell ---------------------------------------------------------
  const rock = basaltTexture(71);
  const wallCracks = crackTexture(173, 30);
  wallCracks.repeat.set(5, 3);
  const shellGeo = new THREE.CylinderGeometry(280, 310, CEILING, 112, 30, true);
  shellGeo.translate(0, CEILING / 2, 0);
  const sp = shellGeo.attributes.position;
  const sr = rng(907);
  for (let i = 0; i < sp.count; i++) {
    const px = sp.getX(i);
    const pz = sp.getZ(i);
    const py = sp.getY(i);
    const ang = Math.atan2(pz, px);
    const n =
      Math.sin(ang * 6 + py * 0.024) * 10 +
      Math.sin(ang * 11 - py * 0.05) * 6 +
      Math.sin(py * 0.08 + ang * 2) * 4 +
      (sr() - 0.5) * 3;
    const rad = Math.hypot(px, pz);
    const scale = 1 + n / Math.max(1, rad);
    sp.setX(i, px * scale);
    sp.setZ(i, pz * scale);
  }
  shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(
    shellGeo,
    new THREE.MeshStandardMaterial({
      map: rock,
      bumpMap: rock,
      bumpScale: 3.2,
      emissiveMap: wallCracks,
      emissive: "#ff7a24",
      emissiveIntensity: 0.18,
      color: "#6b5648",
      roughness: 0.94,
      metalness: 0.02,
      side: THREE.BackSide,
      fog: true,
    }),
  );
  shell.receiveShadow = true;
  scene.add(shell);

  // A large floor: no edge can show at the bottom of the frame.
  const floorGeo = new THREE.PlaneGeometry(900, 900);
  floorGeo.rotateX(-Math.PI / 2);
  // Mostly dark albedo: the near floor is lit by a distant lake, so its own
  // colour has to carry the rock texture under the captions.
  const floorTex = floorTexture(41);
  const floorCracks = crackTexture(211, 16);
  floorCracks.repeat.set(9, 9);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    bumpMap: floorTex,
    bumpScale: 2.2,
    color: "#b09a80",
    emissiveMap: floorCracks,
    emissive: "#ff5a1a",
    emissiveIntensity: 0.22,
    roughness: 0.88,
    metalness: 0.02,
    fog: true,
  });
  const floorMap = floorMat.map as THREE.Texture;
  floorMap.repeat.set(14, 14);
  // A 14x map on a 900-unit plane is viewed at a grazing angle, and without
  // anisotropy the mip levels switch in hard horizontal bands.
  floorMap.anisotropy = 16;
  floorMap.needsUpdate = true;
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = 0;
  floor.receiveShadow = true;
  scene.add(floor);

  // A ceiling closes the top, so no sky or gap shows anywhere.
  const ceilGeo = new THREE.CircleGeometry(330, 72);
  ceilGeo.rotateX(Math.PI / 2);
  const ceil = new THREE.Mesh(ceilGeo, new THREE.MeshBasicMaterial({ color: "#100b09", fog: true }));
  ceil.position.y = CEILING - 1;
  scene.add(ceil);

  // Stalactites hang from the roof. The far ring gives the chamber its teeth;
  // two near ones frame the top of the picture without crossing the lake.
  const stalactites = new THREE.Group();
  const stal = rng(131);
  const dropStalactite = (x: number, z: number, h: number, w: number) => {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(w, h, 7),
      new THREE.MeshStandardMaterial({
        map: rock,
        bumpMap: rock,
        bumpScale: 1.4,
        color: "#4b3a30",
        emissive: "#1b100c",
        roughness: 0.95,
        metalness: 0.01,
        flatShading: true,
        fog: true,
      }),
    );
    cone.rotation.x = Math.PI; // apex down
    cone.position.set(x, CEILING - h / 2, z);
    cone.castShadow = true;
    cone.receiveShadow = true;
    stalactites.add(cone);
  };
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + stal() * 0.35;
    const rad = 105 + stal() * 120;
    dropStalactite(Math.cos(a) * rad, Math.sin(a) * rad - 40, 100 + stal() * 90, 7 + stal() * 6);
  }
  dropStalactite(-84, -206, 190, 9);
  dropStalactite(-18, -232, 210, 8);
  dropStalactite(58, -214, 176, 10);
  dropStalactite(112, -196, 152, 7);
  dropStalactite(146, -210, 168, 8);
  scene.add(stalactites);

  // ---- the lava lake -----------------------------------------------------
  const lava = lavaTexture(17);
  const lakeShape = shoreShape(shorePoints(96));
  const lakeGeo = new THREE.ShapeGeometry(lakeShape, 4);
  lakeGeo.rotateX(-Math.PI / 2);
  const lake = new THREE.Mesh(
    lakeGeo,
    new THREE.MeshBasicMaterial({ map: lava, toneMapped: false, fog: false, side: THREE.DoubleSide }),
  );
  lake.position.set(LAKE.x, 2, LAKE.z);
  scene.add(lake);

  // A hot shore line where the crust meets the rock.
  const rimGeo = new THREE.ShapeGeometry(
    shoreShape(shorePoints(96, 1.035), shorePoints(96, 1.004)),
    4,
  );
  rimGeo.rotateX(-Math.PI / 2);
  const rim = new THREE.Mesh(
    rimGeo,
    new THREE.MeshBasicMaterial({
      color: "#ff8a2e",
      transparent: true,
      opacity: 0.42,
      toneMapped: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  rim.position.set(LAKE.x, 2.6, LAKE.z);
  scene.add(rim);

  // The pool's own bloom, kept in the middle third. A camera-facing quad sinks
  // through the floor if it is centred on the melt, and the floor's depth test
  // then slices it with a dead-straight line across the frame: keep it above
  // the rock, low enough to hug the surface.
  const bloom = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,220,150,0.85)", "rgba(255,118,26,0.38)", "rgba(255,80,10,0)"),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  );
  bloom.scale.set(210, 46, 1);
  bloom.position.set(LAKE.x, 30, LAKE.z - 10);
  scene.add(bloom);

  // ---- the wall's own heat -----------------------------------------------
  // A fall of melt down the back wall, fed from a vent high above, plus two
  // thin fissures. They fill the empty upper third and say where the lake's
  // heat comes from.
  const heat = heatTexture();
  const heatMat = (opacity: number) =>
    new THREE.MeshBasicMaterial({
      map: heat,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(16, 170), heatMat(0.9));
  const fallMat = fall.material as THREE.MeshBasicMaterial;
  fall.position.set(66, 84, -246);
  fall.rotation.z = -0.035;
  scene.add(fall);
  const fissure = (x: number, y: number, z: number, w: number, h: number, opacity: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), heatMat(opacity));
    m.position.set(x, y, z);
    scene.add(m);
  };
  fissure(-104, 128, -242, 8, 150, 0.5);
  fissure(-14, 162, -256, 5, 110, 0.32);
  fissure(146, 96, -226, 4, 92, 0.26);

  // ---- soft shafts through the roof -------------------------------------
  const shaftMat = new THREE.MeshBasicMaterial({
    color: "#ffd2a0",
    transparent: true,
    opacity: 0.03,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  const shaft = (x: number, z: number, top: number, w: number) => {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(w, top, 28, 1, true), shaftMat.clone());
    mesh.position.set(x, top / 2, z);
    scene.add(mesh);
  };
  shaft(-96, -150, CEILING, 44);
  shaft(104, -196, CEILING, 30);

  // ---- shore rubble ------------------------------------------------------
  // Blocks around the waterline and a few out on the floor give it scale.
  const rubbleMat = new THREE.MeshLambertMaterial({
    map: rock,
    color: "#6a5442",
    emissive: "#241811",
    fog: true,
  });
  const rub = rng(311);
  const rubble = new THREE.Group();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rub() * 0.2;
    const rad = LAKE.radius + 10 + rub() * 38;
    const s = 1.8 + rub() * 2.8;
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rubbleMat);
    b.position.set(LAKE.x + Math.cos(a) * rad, s * 0.42, LAKE.z + Math.sin(a) * rad * 0.9);
    b.rotation.set(rub() * 3, rub() * 3, rub() * 3);
    b.scale.y = 0.55 + rub() * 0.4;
    b.castShadow = true;
    b.receiveShadow = true;
    rubble.add(b);
  }
  for (let i = 0; i < 7; i++) {
    const s = 2 + rub() * 3;
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rubbleMat);
    b.position.set(-170 + rub() * 340, s * 0.4, -70 + rub() * 110);
    b.rotation.set(rub() * 3, rub() * 3, rub() * 3);
    b.scale.y = 0.5 + rub() * 0.4;
    b.castShadow = true;
    b.receiveShadow = true;
    rubble.add(b);
  }
  scene.add(rubble);

  // Two near shoulders of broken rock, just inside the lens: they close the
  // lower corners and give the chamber a foreground scale, while the middle of
  // the frame stays open on the melt. The lens is a 48-degree 9:16, so they sit
  // close and low rather than on a wide arc.
  const rimSeed = rng(613);
  const rimMat = new THREE.MeshStandardMaterial({
    color: "#4d3b2e",
    emissive: "#150c07",
    emissiveIntensity: 1,
    roughness: 0.97,
    metalness: 0,
    flatShading: true,
    fog: true,
  });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const z = 46 + rimSeed() * 76;
      const x = side * (30 + rimSeed() * 20);
      // Taller at the outside, so the cluster slopes down toward the melt.
      const edge = 1 - i / 6;
      const h = 16 + rimSeed() * 26 + edge * 34;
      const w = 14 + rimSeed() * 20;
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rimMat);
      b.position.set(x, h * 0.34, z);
      b.scale.set(w, h, w * 0.85);
      b.rotation.set(rimSeed() * 3, rimSeed() * 3, rimSeed() * 3);
      b.castShadow = true;
      b.receiveShadow = true;
      scene.add(b);
    }
  }

  // ---- the far side ------------------------------------------------------
  // Broken basalt columns across the back of the chamber. They give the wall
  // above the water a silhouette instead of leaving it as flat dark.
  const ridgeMat = new THREE.MeshLambertMaterial({
    color: "#2a1e18",
    emissive: "#1a110c",
    fog: true,
    flatShading: true,
  });
  const ridgeSeed = rng(577);
  for (let i = 0; i < 13; i++) {
    const x = -270 + (i / 12) * 540 + (ridgeSeed() - 0.5) * 34;
    const h = 44 + ridgeSeed() * 128;
    const w = 26 + ridgeSeed() * 54;
    const z = -252 + ridgeSeed() * 36;
    const m = new THREE.Mesh(new THREE.ConeGeometry(w, h, 5 + Math.floor(ridgeSeed() * 3)), ridgeMat);
    m.position.set(x, h / 2 - 8, z);
    m.rotation.y = ridgeSeed() * Math.PI;
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
  }

  // ---- light -------------------------------------------------------------
  // Warm key from the lake, a dim fill from behind the lens, a cool rim from
  // the roof so the chamber is not one hue. Decay 0: three.js r155+ uses
  // physical falloff, and a candela-scale point light in a 300-unit cave
  // lights nothing inside the frame.
  const key = new THREE.PointLight("#ff7a2a", 1.15, 900, 0);
  key.position.set(LAKE.x, 34, LAKE.z);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 4;
  key.shadow.camera.far = 1600;
  // A scene this large needs normal bias, not depth bias: depth bias thins the
  // contact shadows and leaves hard acne bands across the floor.
  key.shadow.bias = 0;
  key.shadow.normalBias = 2.2;
  key.shadow.radius = 4;
  scene.add(key);
  const near = new THREE.PointLight("#ff9a50", 0.8, 900, 0);
  near.position.set(0, 110, 130);
  scene.add(near);
  // Cool sky over warm floor: the roof reads as cold rock against the melt.
  scene.add(new THREE.HemisphereLight("#6a6478", "#391d10", 1.5));
  const rimLight = new THREE.DirectionalLight("#8fa6c6", 1.7);
  rimLight.position.set(220, 320, 160);
  scene.add(rimLight);
  const spot = new THREE.SpotLight("#ffd9a8", 2, 1400, 0.3, 0.7, 0);
  spot.position.set(-96, CEILING, -150);
  spot.target.position.set(-52, 2, -168);
  scene.add(spot, spot.target);

  // ---- sparks and dust ---------------------------------------------------
  const soft = radialGlow("rgba(255,236,204,1)", "rgba(255,190,120,0.5)", "rgba(255,150,60,0)");
  const emberSeed = rng(83);
  const emberBase: number[] = [];
  const emberPhase: number[] = [];
  const emberCount = 150;
  for (let i = 0; i < emberCount; i++) {
    const a = emberSeed() * Math.PI * 2;
    const rad = Math.sqrt(emberSeed()) * LAKE.radius * 0.92;
    emberBase.push(Math.cos(a) * rad, 3, Math.sin(a) * rad);
    emberPhase.push(emberSeed() * 60);
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute("position", new THREE.Float32BufferAttribute(emberBase.slice(), 3));
  const embers = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({
      map: soft,
      color: "#ffb35c",
      size: 1.6,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  );
  embers.position.set(LAKE.x, 0, LAKE.z);
  scene.add(embers);

  const dustSeed = rng(29);
  const dustPos: number[] = [];
  for (let i = 0; i < 200; i++) {
    dustPos.push(-180 + dustSeed() * 360, 10 + dustSeed() * 200, -240 + dustSeed() * 320);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.Float32BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ map: soft, color: "#d8bda2", size: 1.6, transparent: true, opacity: 0.26, depthWrite: false, fog: true }),
  );
  scene.add(dust);

  // ---- one visible event per shot ----------------------------------------
  // The film was rejected because only the camera moved. Each shot now opens
  // with something happening in the world, over its first ~1.5 s, and is dark
  // in the other shots - so the first frame, the opening the review liked, is
  // unchanged. A stage with no measured line starts stays one shot, exactly as
  // it rendered before.
  const shotAt = (t: number) => {
    let i = 0;
    for (const c of cuts) if (t >= c) i++;
    return i;
  };
  const shotStart = (shot: number) => (shot > 0 ? cuts[shot - 1] : 0);

  // 1. A spray of melt thrown up out of the lake: droplets on their own short
  //    arcs, so it reads as lava, not as a beam of light.
  const SPRAY = 280;
  const sprayGeo = new THREE.BufferGeometry();
  const sprayPos = new Float32Array(SPRAY * 3);
  sprayGeo.setAttribute("position", new THREE.BufferAttribute(sprayPos, 3));
  const sprayMat = new THREE.PointsMaterial({
    map: soft,
    color: "#ffc178",
    size: 3.0,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const spray = new THREE.Points(sprayGeo, sprayMat);
  spray.frustumCulled = false;
  spray.visible = false;
  scene.add(spray);
  const spraySeed = rng(97);
  const sprayPhase: number[] = [];
  const sprayAngle: number[] = [];
  const spraySpeed: number[] = [];
  for (let i = 0; i < SPRAY; i++) {
    sprayPhase.push(spraySeed());
    sprayAngle.push(spraySeed() * Math.PI * 2);
    spraySpeed.push(0.7 + spraySeed() * 0.9);
  }

  // A hot glow at the base: the fountain's splash, reused as the rockfall's
  // impact, since the two events never share a shot.
  const splash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: soft,
      color: "#ffb266",
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  splash.position.set(LAKE.x + 8, 30, LAKE.z + 4);
  splash.scale.set(64, 44, 1);
  scene.add(splash);

  // The fountain's body: a tall heat sheet at the emitter, so the column has
  // mass between the droplets instead of reading as loose sparks.
  const column = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: heatTexture(),
      color: "#ff9a44",
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  column.position.set(LAKE.x + 8, 114, LAKE.z + 4);
  column.scale.set(58, 214, 1);
  column.visible = false;
  scene.add(column);

  // 3. The melt surges: a wave of heat crosses the lake and the key flares.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(22, 30, 64),
    new THREE.MeshBasicMaterial({
      color: "#ffd08a",
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(LAKE.x, 2.8, LAKE.z);
  ring.visible = false;
  scene.add(ring);

  // ---- camera ------------------------------------------------------------
  // Six framings of the same chamber. Shot 1 is the approved opening dolly,
  // unchanged. Each later framing looks at the lava from a different place and
  // height, so a six-shot film never shows the same picture twice; a seventh
  // shot steps sideways. The measured line starts pick the shot; the renderer
  // hard-cuts between them.
  const shotCameras: THREE.PerspectiveCamera[] = [];
  const POSES: { from: THREE.Vector3; to: THREE.Vector3; aim: THREE.Vector3 }[] = [
    // 1. the approved wide from above, dollying in
    {
      from: new THREE.Vector3(CAMERA.start.x, CAMERA.start.y, CAMERA.start.z),
      to: new THREE.Vector3(CAMERA.end.x, CAMERA.end.y, CAMERA.end.z),
      aim: AIM.clone(),
    },
    // 2. low over the near shore, the melt filling the frame, the far wall gone
    { from: new THREE.Vector3(44, 28, -66), to: new THREE.Vector3(30, 24, -84), aim: new THREE.Vector3(0, 2, -150) },
    // 3. reverse from the far ledge, back across the lake to the near shore
    { from: new THREE.Vector3(104, 88, -186), to: new THREE.Vector3(86, 80, -196), aim: new THREE.Vector3(0, 4, -110) },
    // 4. high crane above the lake, looking down into it
    { from: new THREE.Vector3(164, 212, -46), to: new THREE.Vector3(124, 186, -18), aim: new THREE.Vector3(0, 0, -150) },
    // 5. side-on from the left wall, the lake seen edge to edge
    { from: new THREE.Vector3(-214, 54, -118), to: new THREE.Vector3(-172, 62, -172), aim: new THREE.Vector3(30, 16, -140) },
    // 6. close over the melt, the far wall behind it
    { from: new THREE.Vector3(132, 120, 76), to: new THREE.Vector3(114, 104, 46), aim: new THREE.Vector3(-10, 18, -160) },
  ];

  const placeShot = (shot: number, t: number): THREE.PerspectiveCamera => {
    const cam = shotCameras[shot] ?? (shotCameras[shot] = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.5, 2400));
    const pose = POSES[shot % POSES.length];
    const cycle = Math.floor(shot / POSES.length);
    if (shot === 0) {
      // The signed-off opening: the exact key path of the one-shot stage.
      cam.position.set(
        keys(t, [[0, CAMERA.start.x], [duration * 0.6, CAMERA.end.x + 2], [duration, CAMERA.end.x]], (v) => v),
        keys(t, [[0, CAMERA.start.y], [duration * 0.55, 142], [duration, CAMERA.end.y]], (v) => v),
        keys(t, [[0, CAMERA.start.z], [duration, CAMERA.end.z]], (v) => v),
      );
      cam.lookAt(AIM);
      return cam;
    }
    const k = Math.min(1, t / Math.max(1, duration));
    cam.position.set(
      pose.from.x + (pose.to.x - pose.from.x) * k + 34 * cycle,
      pose.from.y + (pose.to.y - pose.from.y) * k + 18 * cycle,
      pose.from.z + (pose.to.z - pose.from.z) * k - 44 * cycle,
    );
    cam.lookAt(pose.aim.x - 30 * cycle, pose.aim.y, pose.aim.z);
    return cam;
  };

  const update = (t: number) => {
    // Lava convects: the map scrolls, the bloom breathes, the key flickers.
    lava.offset.x = (t * 0.008) % 1;
    lava.offset.y = (t * 0.004) % 1;
    bloom.scale.set(210 + Math.sin(t * 0.7) * 7, 46 + Math.sin(t * 0.55 + 1) * 3, 1);
    key.intensity = 1.15 + Math.sin(t * 1.7) * 0.08 + Math.sin(t * 4.3) * 0.04;
    fallMat.opacity = 0.9 + Math.sin(t * 1.1) * 0.05 + Math.sin(t * 3.7) * 0.02;

    // Sparks rise and loop; dust drifts slowly.
    const attr = emberGeo.attributes.position;
    for (let i = 0; i < emberCount; i++) {
      const phase = (t * 3.2 + emberPhase[i]) % 56;
      attr.setY(i, 3 + phase);
      attr.setX(i, emberBase[i * 3] + Math.sin(t * 0.5 + i) * 2.2);
      attr.setZ(i, emberBase[i * 3 + 2] + Math.cos(t * 0.4 + i * 0.7) * 2.2);
    }
    attr.needsUpdate = true;
    dust.rotation.y = t * 0.005;

    // ---- the event this shot opens with ----------------------------------
    // kind cycles by shot: 0 one fountain, 1 three bursts along the melt,
    // 2 a surge across the whole pool.
    const kind = cuts.length > 0 ? shotAt(t) % 3 : -1;
    const since = Math.max(0, t - shotStart(shotAt(t)));
    const grow = 1 - (1 - Math.min(1, since / 1.4)) ** 3;

    // 1. Spray: droplets rise on short parabolic arcs and fall back. Shot 0 is
    //    one column out of the lake's middle; shot 1 is three shorter bursts in
    //    a line along the melt, so the event reads from the low pass and from
    //    above alike.
    const emitters =
      kind === 0
        ? [{ x: LAKE.x + 8, z: LAKE.z + 4, delay: 0, peak: 170, spread: 22 }]
        : kind === 1
          ? [-46, 0, 46].map((dx, i) => ({ x: LAKE.x + dx, z: LAKE.z - 34, delay: i * 0.22, peak: 60, spread: 24 }))
          : [];
    spray.visible = emitters.length > 0;
    if (emitters.length > 0) {
      const LIFE = 1.5;
      for (let i = 0; i < SPRAY; i++) {
        const e = emitters[i % emitters.length];
        const sinceE = Math.max(0, since - e.delay);
        const age = ((sinceE * spraySpeed[i] + sprayPhase[i] * LIFE) % LIFE) / LIFE;
        const h = e.peak * 4 * age * (1 - age);
        const r = e.spread * age;
        sprayPos[i * 3] = e.x + Math.cos(sprayAngle[i]) * r;
        sprayPos[i * 3 + 1] = 6 + h;
        sprayPos[i * 3 + 2] = e.z + Math.sin(sprayAngle[i]) * r;
      }
      sprayGeo.attributes.position.needsUpdate = true;
      sprayMat.opacity = 0.95 * Math.min(1, grow * 1.6);
      splash.visible = true;
      (splash.material as THREE.SpriteMaterial).opacity = 0.7 * grow;
      column.visible = kind === 0;
      if (column.visible) {
        column.position.set(emitters[0]!.x, 114, emitters[0]!.z);
        (column.material as THREE.SpriteMaterial).opacity = 0.4 * grow;
      }
    } else {
      splash.visible = false;
      column.visible = false;
    }

    // 2. The melt surges: the pool's own light swells, a wave crosses it, and
    //    the key flares.
    ring.visible = kind === 2;
    const surge = kind === 2 ? grow : 0;
    if (kind === 2) {
      const p = (since % 1.6) / 1.6;
      const s = 0.45 + 2.1 * p;
      ring.scale.set(s, s, 1);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - p);
    }
    if (surge > 0) {
      bloom.scale.multiplyScalar(1 + 0.28 * surge);
      key.intensity += 1.1 * surge;
    }
  };
  update(0);

  return {
    scene,
    camera,
    update,
    placeShot: cuts.length > 0 ? placeShot : undefined,
  };
}
