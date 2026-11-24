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
import { makeAshColumn, makeRockfall } from "./eruption";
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
 * Cracked lava: a warped Voronoi field whose cell edges are the glowing seams
 * between dark crust plates.
 *
 * Two things stop it reading as a jigsaw. The domain warp runs through several
 * harmonics, so the seams bend and fork instead of running straight along a
 * lattice; and every pixel inside a plate is mottled, so a plate is a surface
 * rather than a flat fill. Hot spots and dark rafted islands break the grid
 * further, and thin veins cross the crust.
 *
 * Cell seeds sit on a jittered 9×9 lattice and every neighbour lookup wraps, so
 * the map tiles seamlessly; `update` scrolls it and the crust convects.
 */
function lavaTexture(seed: number): THREE.CanvasTexture {
  const n = 512;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d")!;
  const r = rng(seed);
  const cells = 9;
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
  const seamWidth = 19;
  const TAU = Math.PI * 2;
  for (let y = 0; y < n; y++) {
    for (let gx = 0; gx < n; gx++) {
      // Periodic domain warp in several harmonics: the cracks meander, fork
      // and rejoin, so no seam runs along a straight cell edge.
      const wx0 =
        gx +
        21 * Math.sin((TAU * 2 * y) / n) +
        11 * Math.sin((TAU * 3 * gx) / n + 1.3) +
        6 * Math.sin((TAU * 6 * y) / n + 0.9) +
        2.5 * Math.sin((TAU * 11 * gx) / n + 2.4);
      const wy0 =
        y +
        21 * Math.sin((TAU * 2 * gx) / n + 0.6) +
        11 * Math.sin((TAU * 3 * y) / n + 2.2) +
        6 * Math.sin((TAU * 6 * gx) / n + 2.7) +
        2.5 * Math.sin((TAU * 11 * y) / n + 1.1);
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
        0.9 +
        0.1 * Math.sin((TAU * 3 * gx) / n + 0.7) +
        0.08 * Math.sin((TAU * 2 * y) / n + 2.1) +
        0.05 * Math.sin((TAU * 5 * (gx + y)) / n);
      const i = (y * n + gx) * 4;
      let rr: number;
      let gg: number;
      let bb: number;
      if (edge < seamWidth) {
        // The channel: white-hot down the middle of the crack, orange and then
        // deep red as it cools toward the plates on either side.
        const f = edge / seamWidth;
        const core = Math.pow(1 - f, 1.5);
        rr = (150 + 105 * core) * hs;
        gg = (72 + 158 * core) * hs;
        bb = (16 + 96 * Math.pow(core, 2.6)) * hs;
      } else {
        // Cooled crust: dark basalt, warmed by the channel beside it. The
        // mottle is what stops a plate reading as one flat cut-out.
        const rim = Math.max(0, 1 - (edge - seamWidth) / 30);
        const core = 1 - Math.min(1, d1 / (cell * 0.9));
        const mottle =
          0.8 +
          0.2 * Math.sin((TAU * 8 * gx) / n + h * 7) * Math.sin((TAU * 6 * y) / n + h * 4);
        const base = (0.5 + 0.5 * h) * mottle * hs;
        rr = Math.min(255, (24 + 30 * core + 12 * h) * base) + 156 * rim * rim;
        gg = Math.min(255, (12 + 13 * core + 5 * h) * base) + 52 * rim * rim;
        bb = Math.min(255, (7 + 6 * core) * base) + 14 * rim * rim;
        const grain = (r() - 0.5) * 8;
        rr += grain;
        gg += grain * 0.6;
        bb += grain * 0.4;
      }
      data[i] = Math.max(0, Math.min(255, rr));
      data[i + 1] = Math.max(0, Math.min(255, gg));
      data[i + 2] = Math.max(0, Math.min(255, bb));
      data[i + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  // Hot spots: places where a plate has broken open and the melt shows through.
  for (let i = 0; i < 9; i++) {
    const bx = r() * n;
    const by = r() * n;
    const br = 14 + r() * 34;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const g = x.createRadialGradient(bx + ox * n, by + oy * n, 0, bx + ox * n, by + oy * n, br);
        g.addColorStop(0, "rgba(255,178,74,0.62)");
        g.addColorStop(0.45, "rgba(255,112,26,0.32)");
        g.addColorStop(1, "rgba(200,40,0,0)");
        x.fillStyle = g;
        x.beginPath();
        x.arc(bx + ox * n, by + oy * n, br, 0, Math.PI * 2);
        x.fill();
      }
    }
  }
  // Cooled islands: plates that have rafted together and gone dark. They break
  // up the lattice the Voronoi field would otherwise show.
  for (let i = 0; i < 7; i++) {
    const bx = r() * n;
    const by = r() * n;
    const br = 16 + r() * 44;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const g = x.createRadialGradient(bx + ox * n, by + oy * n, 0, bx + ox * n, by + oy * n, br);
        g.addColorStop(0, "rgba(24,14,10,0.55)");
        g.addColorStop(0.6, "rgba(28,16,12,0.3)");
        g.addColorStop(1, "rgba(30,18,12,0)");
        x.fillStyle = g;
        x.beginPath();
        x.arc(bx + ox * n, by + oy * n, br, 0, Math.PI * 2);
        x.fill();
      }
    }
  }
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
  // Thin secondary veins across the crust. The points are chosen once and the
  // polyline is drawn on every wrap copy, so the veins tile with the map.
  for (let i = 0; i < 24; i++) {
    let vx = r() * n;
    let vy = r() * n;
    const pts: [number, number][] = [[vx, vy]];
    const segs = 3 + Math.floor(r() * 5);
    for (let s = 0; s < segs; s++) {
      vx += (r() - 0.5) * 46;
      vy += (r() - 0.5) * 46;
      pts.push([vx, vy]);
    }
    x.strokeStyle = `rgba(255,112,28,${(0.14 + r() * 0.18).toFixed(3)})`;
    x.lineWidth = 0.8 + r() * 1.2;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        x.beginPath();
        pts.forEach(([sx, sy], k) => {
          const px = sx + ox * n;
          const py = sy + oy * n;
          if (k === 0) x.moveTo(px, py);
          else x.lineTo(px, py);
        });
        x.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  // The lake's UVs are in world units, so one tile spans ~74 units: about
  // sixteen crust plates across the pool, close enough to read as lava rather
  // than as a handful of cut-outs.
  tex.repeat.set(1 / 74, 1 / 74);
  tex.anisotropy = 8;
  return tex;
}

/**
 * A droplet thrown out of the melt: a soft vertical dash, so a point reads as
 * motion-blurred lava rather than a glowing dot.
 */
function sparkTexture(): THREE.CanvasTexture {
  const w = 32;
  const h = 96;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, "rgba(255,246,214,1)");
  g.addColorStop(0.4, "rgba(255,186,84,0.75)");
  g.addColorStop(1, "rgba(255,110,26,0)");
  x.fillStyle = g;
  x.save();
  x.translate(w / 2, h / 2);
  x.scale(0.42, 1);
  x.translate(-w / 2, -h / 2);
  x.fillRect(0, 0, w, h);
  x.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * A thrown droplet of melt: a narrow glow that is taller than it is wide, so a
 * jet reads as motion rather than as a smoke column.
 */
function jetTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, "rgba(255,250,226,1)");
  g.addColorStop(0.3, "rgba(255,206,124,0.9)");
  g.addColorStop(0.65, "rgba(255,138,40,0.45)");
  g.addColorStop(1, "rgba(255,96,16,0)");
  x.fillStyle = g;
  x.save();
  x.translate(w / 2, h / 2);
  x.scale(1, 2.4);
  x.translate(-w / 2, -h / 2);
  x.beginPath();
  x.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
  x.fill();
  x.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * The crest of a wave crossing the melt: a soft bright band with transparent
 * middle and rim, so an expanding disc reads as a surge rather than a hoop.
 */
function surgeTexture(): THREE.CanvasTexture {
  const n = 256;
  const mid = n / 2;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d")!;
  const r = rng(881);
  // A continuous faint band, so the crest still reads as one wave.
  const g = x.createRadialGradient(mid, mid, 0, mid, mid, mid);
  g.addColorStop(0, "rgba(255,120,30,0)");
  g.addColorStop(0.45, "rgba(255,130,36,0.04)");
  g.addColorStop(0.68, "rgba(255,150,48,0.16)");
  g.addColorStop(0.82, "rgba(255,206,140,0.46)");
  g.addColorStop(0.93, "rgba(255,140,44,0.2)");
  g.addColorStop(1, "rgba(255,110,26,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, n, n);
  // Broken froth thrown ahead of the wave. Without it an expanding disc reads
  // as a hoop someone drew on the melt.
  x.lineCap = "round";
  let ang = 0;
  while (ang < Math.PI * 2) {
    const span = 0.04 + r() * 0.2;
    const rad = mid * (0.8 + r() * 0.07);
    const w = mid * (0.006 + r() * 0.018);
    x.strokeStyle = `rgba(255,${190 + Math.round(r() * 50)},${118 + Math.round(r() * 70)},${0.2 + r() * 0.4})`;
    x.lineWidth = w;
    x.beginPath();
    x.arc(mid, mid, rad, ang, ang + span);
    x.stroke();
    ang += span + 0.012 + r() * 0.11;
  }
  // Droplets flung clear of the crest.
  for (let i = 0; i < 90; i++) {
    const a = r() * Math.PI * 2;
    const rad = mid * (0.72 + r() * 0.26);
    const s = 0.6 + r() * 2.2;
    x.fillStyle = `rgba(255,220,170,${0.15 + r() * 0.4})`;
    x.beginPath();
    x.arc(mid + Math.cos(a) * rad, mid + Math.sin(a) * rad, s, 0, Math.PI * 2);
    x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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
    cone.castShadow = false;
    cone.receiveShadow = true;
    stalactites.add(cone);
  };
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + stal() * 0.35;
    const rad = 125 + stal() * 110;
    const sx = Math.cos(a) * rad;
    const sz = Math.sin(a) * rad - 40;
    // Only over the far half of the chamber. A cone hanging anywhere near a
    // camera position sits between the lens and the lake, and a 100-unit cone
    // two metres from the lens is a grey wall, not a stalactite.
    if (sz > -170) continue;
    dropStalactite(sx, sz, 70 + stal() * 70, 7 + stal() * 6);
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
    // Emissive carries the melt, but it is a lit surface: a standard material
    // with a broad specular response lets the key light lay a moving sheen
    // across the crust. A basic material read as a glowing printed sheet.
    new THREE.MeshStandardMaterial({
      map: lava,
      emissiveMap: lava,
      emissive: "#ffffff",
      emissiveIntensity: 1.55,
      color: "#0a0605",
      roughness: 0.52,
      metalness: 0.02,
    }),
  );
  lake.position.set(LAKE.x, 2, LAKE.z);
  lake.receiveShadow = true;
  scene.add(lake);

  // The melt's own light, added on top of the lit surface. A standard material
  // alone is tone-mapped, which pulls the seams down to dull red; this layer
  // keeps them hot enough for the finish pass to bloom, while the layer below
  // still answers the lights.
  const lakeGlow = new THREE.Mesh(
    lakeGeo,
    new THREE.MeshBasicMaterial({
      map: lava,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  lakeGlow.position.set(LAKE.x, 2.5, LAKE.z);
  scene.add(lakeGlow);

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
      opacity: 0.04,
      toneMapped: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  rim.position.set(LAKE.x, 2.6, LAKE.z);
  scene.add(rim);

  // The pool used to carry a wide additive glow sprite. Seen at a grazing
  // angle it read as a horizontal smear across the frame, and the finish pass
  // already blooms the seams themselves, so it is gone.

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
  // Two additive cones hung here once. A 318-unit cone with a 44-unit radius
  // is a spike, not a shaft: close to a low camera it cut the frame in half
  // with a hard-edged wedge. The wall cracks and the heat fall carry the
  // atmosphere instead.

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
    // Nothing near the two low lenses: at close range a dark block there reads
    // as a black polygon sitting on the picture, not as rock for scale.
    if (b.position.z > -100) continue;
    if (Math.hypot(b.position.x + 104, b.position.z + 54) < 84) continue;
    if (Math.hypot(b.position.x + 110, b.position.z + 57) < 84) continue;
    if (Math.hypot(b.position.x - 96, b.position.z + 26) < 84) continue;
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
    color: "#584434",
    emissive: "#2a140c",
    emissiveIntensity: 1.15,
    roughness: 0.97,
    metalness: 0,
    flatShading: true,
    fog: true,
  });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const z = 46 + rimSeed() * 76;
      const x = side * (44 + rimSeed() * 26);
      // Taller at the outside, so the cluster slopes down toward the melt.
      const edge = 1 - i / 6;
      const h = 12 + rimSeed() * 20 + edge * 28;
      const w = 12 + rimSeed() * 18;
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
  const ridgeMat = new THREE.MeshStandardMaterial({
    map: rock,
    bumpMap: rock,
    bumpScale: 1.8,
    color: "#705748",
    emissive: "#2a170e",
    emissiveIntensity: 0.55,
    roughness: 0.96,
    metalness: 0.02,
    fog: true,
    flatShading: true,
  });
  const ridgeSeed = rng(577);
  for (let i = 0; i < 17; i++) {
    const x = -300 + (i / 16) * 600 + (ridgeSeed() - 0.5) * 30;
    const h = 38 + ridgeSeed() * 78;
    const w = 22 + ridgeSeed() * 40;
    // Further back and lower than the first pass: from a low camera a 170-unit
    // cone 160 units away filled half the frame as a flat grey wedge.
    const z = -300 + ridgeSeed() * 40;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), ridgeMat);
    m.position.set(x, h * 0.42 - 8, z);
    m.scale.set(w, h, w * 0.85);
    m.rotation.set(ridgeSeed() * 0.6, ridgeSeed() * 3, ridgeSeed() * 0.5);
    m.castShadow = false;
    m.receiveShadow = true;
    scene.add(m);
  }

  // ---- light -------------------------------------------------------------
  // Warm key from the lake, a dim fill from behind the lens, a cool rim from
  // the roof so the chamber is not one hue. Decay 0: three.js r155+ uses
  // physical falloff, and a candela-scale point light in a 300-unit cave
  // lights nothing inside the frame.
  const key = new THREE.PointLight("#ff7a2a", 1.45, 900, 0);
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
  const near = new THREE.PointLight("#ff9a50", 0.55, 900, 0);
  near.position.set(0, 150, 150);
  scene.add(near);
  // Cool sky over warm floor: the roof reads as cold rock against the melt.
  scene.add(new THREE.HemisphereLight("#6a6478", "#391d10", 1.5));
  // A little ambient keeps the far rock off pure black. Without it the walls
  // carry only their cracks and the chamber reads as a pond in the void.
  scene.add(new THREE.AmbientLight("#402a20", 0.55));
  const rimLight = new THREE.DirectionalLight("#8fa6c6", 1.1);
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
    map: sparkTexture(),
    color: "#ffd6a0",
    size: 5.2,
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

  // The fountain's body: thrown streaks, not dots. A point sprite is always
  // round on screen, so each jet is a tall glow quad that stretches with its
  // speed - at the foot and at the crest it is a streak, at the apex a bubble.
  const JETS = 34;
  const jetTex = jetTexture();
  const jetGroup = new THREE.Group();
  const jets: {
    sprite: THREE.Sprite;
    angle: number;
    phase: number;
    speed: number;
    spread: number;
    height: number;
  }[] = [];
  const jetSeed = rng(211);
  for (let i = 0; i < JETS; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: jetTex,
        color: "#ffd9a8",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      }),
    );
    jetGroup.add(sprite);
    jets.push({
      sprite,
      angle: jetSeed() * Math.PI * 2,
      phase: jetSeed(),
      speed: 0.8 + jetSeed() * 0.55,
      spread: 0.35 + jetSeed() * 0.55,
      height: 0.55 + jetSeed() * 0.45,
    });
  }
  jetGroup.visible = false;
  scene.add(jetGroup);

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
  splash.position.set(LAKE.x + 8, 26, LAKE.z + 4);
  splash.scale.set(30, 20, 1);
  scene.add(splash);

  // The fountain's foot: a bright ring flat on the melt, so the jet has a thing
  // to rise out of instead of hanging over the crust as a cloud of sparks.
  const impact = new THREE.Mesh(
    new THREE.CircleGeometry(1, 64),
    new THREE.MeshBasicMaterial({
      map: surgeTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    }),
  );
  impact.rotation.x = -Math.PI / 2;
  impact.position.set(LAKE.x + 8, 3, LAKE.z + 4);
  impact.visible = false;
  scene.add(impact);

  // The fountain's body: a tall heat sheet at the emitter, so the column has
  // mass between the droplets instead of reading as loose sparks.
  const column = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: heatTexture(),
      color: "#ffb060",
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  column.position.set(LAKE.x + 8, 52, LAKE.z + 4);
  column.scale.set(26, 96, 1);
  column.visible = false;
  scene.add(column);

  // 3. The melt surges: a wave of heat crosses the lake and the key flares.
  const ring = new THREE.Mesh(
    new THREE.CircleGeometry(1, 96),
    new THREE.MeshBasicMaterial({
      map: surgeTexture(),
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

  // 4. The chamber keeps working whether or not a shot is centred on it: ash
  //    climbs out of the melt, and slabs come off the far wall into it. Both
  //    loop on their own phase, so every shot opens on something moving.
  const ash = makeAshColumn({ centre: { x: LAKE.x, z: LAKE.z }, ceiling: CEILING });
  scene.add(ash.object);
  const rocks = makeRockfall({ centre: { x: LAKE.x, z: LAKE.z }, radius: LAKE.radius });
  scene.add(rocks.object);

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
    // 2. low on the right bank, the wall and the falling heat above the melt
    { from: new THREE.Vector3(96, 24, -26), to: new THREE.Vector3(78, 21, -56), aim: new THREE.Vector3(-20, 40, -200) },
    // 3. low from the left bank, across the melt toward the falling heat
    { from: new THREE.Vector3(-128, 44, -66), to: new THREE.Vector3(-104, 38, -96), aim: new THREE.Vector3(10, 16, -176) },
    // 4. down at the waterline on the left, the fountain centred and the ash
    //    climbing out of frame
    { from: new THREE.Vector3(-116, 22, -44), to: new THREE.Vector3(-104, 19, -70), aim: new THREE.Vector3(8, 44, -150) },
    // 5. side-on from the left wall, the lake seen edge to edge
    { from: new THREE.Vector3(-214, 54, -118), to: new THREE.Vector3(-172, 62, -172), aim: new THREE.Vector3(30, 16, -140) },
    // 6. close over the melt, the far wall behind it
    { from: new THREE.Vector3(132, 120, 76), to: new THREE.Vector3(114, 104, 46), aim: new THREE.Vector3(-10, 18, -160) },
  ];

  /** A landing moves the lens: the picture reacts instead of gliding past it. */
  const shakeCamera = (cam: THREE.PerspectiveCamera, t: number) => {
    const shake = rocks.shakeAt(t);
    if (shake <= 0) return;
    cam.position.x += Math.sin(t * 61.3) * 3.4 * shake;
    cam.position.y += Math.sin(t * 53.1 + 1.7) * 2.6 * shake;
    cam.position.z += Math.sin(t * 47.7 + 0.6) * 1.8 * shake;
  };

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
      shakeCamera(cam, t);
      cam.lookAt(AIM);
      return cam;
    }
    const k = Math.min(1, t / Math.max(1, duration));
    cam.position.set(
      pose.from.x + (pose.to.x - pose.from.x) * k + 34 * cycle,
      pose.from.y + (pose.to.y - pose.from.y) * k + 18 * cycle,
      pose.from.z + (pose.to.z - pose.from.z) * k - 44 * cycle,
    );
    shakeCamera(cam, t);
    cam.lookAt(pose.aim.x - 30 * cycle, pose.aim.y, pose.aim.z);
    return cam;
  };

  const update = (t: number) => {
    // Lava convects: the map scrolls and the key flickers.
    lava.offset.x = (t * 0.008) % 1;
    lava.offset.y = (t * 0.004) % 1;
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
        ? [{ x: LAKE.x + 8, z: LAKE.z + 4, delay: 0, peak: 46, spread: 12 }]
        : kind === 1
          ? [-46, 0, 46].map((dx, i) => ({ x: LAKE.x + dx, z: LAKE.z - 34, delay: i * 0.22, peak: 32, spread: 10 }))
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
      // The streaks: each jet's arc, stretched along its own velocity.
      jetGroup.visible = true;
      for (let i = 0; i < JETS; i++) {
        const j = jets[i]!;
        const e = emitters[i % emitters.length]!;
        const sinceE = Math.max(0, since - e.delay);
        const age = (sinceE * j.speed + j.phase) % 1;
        const h = e.peak * 4 * age * (1 - age);
        const r = e.spread * j.spread * age;
        const jm = j.sprite.material;
        j.sprite.position.set(e.x + Math.cos(j.angle) * r, 8 + h, e.z + Math.sin(j.angle) * r);
        // Fast at the foot and at the crest, slow at the apex: the streak is
        // longest where the melt is moving most.
        const fast = Math.abs(1 - 2 * age);
        const len = (16 + 30 * j.height) * (0.45 + 0.9 * fast);
        j.sprite.scale.set(1.8 + 1.5 * j.height, len, 1);
        jm.opacity = (0.2 + 0.3 * fast) * grow * Math.min(1, age / 0.05);
      }
      splash.visible = true;
      // The glow belongs at the jet's foot, not at the middle of the lake.
      const foot = emitters[0]!;
      splash.position.set(foot.x, 26, foot.z);
      (splash.material as THREE.SpriteMaterial).opacity = 0.3 * grow;
      // A bright ring at the jet's foot, growing as the spray spreads.
      impact.visible = true;
      impact.position.set(foot.x, 3, foot.z);
      const is = 6 + 20 * Math.min(1, since / 0.7);
      impact.scale.set(is, is, 1);
      (impact.material as THREE.MeshBasicMaterial).opacity = 0.24 * grow;
      column.visible = kind === 0;
      if (column.visible) {
        column.position.set(emitters[0]!.x, 52, emitters[0]!.z);
        (column.material as THREE.SpriteMaterial).opacity = 0.34 * grow;
      }
    } else {
      splash.visible = false;
      column.visible = false;
      impact.visible = false;
      jetGroup.visible = false;
    }

    // 2. The melt surges: the pool's own light swells, a wave crosses it, and
    //    the key flares.
    ring.visible = kind === 2;
    const surge = kind === 2 ? grow : 0;
    if (kind === 2) {
      const p = (since % 1.6) / 1.6;
      // CircleGeometry radius 1, so the scale is the wave's radius in units.
      const s = 24 + 44 * p;
      ring.scale.set(s, s, 1);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - p) ** 1.2;
    }
    if (surge > 0) {
      key.intensity += 1.1 * surge;
    }

    // The world keeps working in every shot, cut or not.
    rocks.update(t);
    ash.update(t, surge);
  };
  update(0);

  return {
    scene,
    camera,
    update,
    placeShot: cuts.length > 0 ? placeShot : undefined,
  };
}
