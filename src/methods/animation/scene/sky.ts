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
  g.addColorStop(0.4, "rgba(255,252,240,1)");
  g.addColorStop(0.52, "rgba(255,248,224,0.82)");
  g.addColorStop(0.64, "rgba(255,242,208,0.45)");
  g.addColorStop(0.78, "rgba(255,238,198,0.16)");
  g.addColorStop(0.9, "rgba(255,236,196,0.05)");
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

/**
 * A cumulonimbus tower: cauliflower puffs under a flat anvil, painted with hard
 * edges. The silhouette is the point — a soft gradient would sink into the sky
 * and leave the frame edges empty — so the body is solid, with one lit rim on
 * the sunward side and a darker base to keep it from reading as a paper shape.
 */
function stormTexture(o: { seed: number; rim: string; body: string; shade: string }): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const r = rng(o.seed);

  // The silhouette is a curve, not a pile of circles. Forty stacked discs read
  // as a bubble tower with notches punched through it. The skyline is instead a
  // union of broad, rounded lobes — cumulus tops — sampled as one continuous
  // edge, so the bank reads as a single mass with soft shoulders.
  const humps: Array<[number, number, number]> = [];
  for (let i = 0; i < 11; i++) {
    const c0 = 0.03 + (i / 10) * 0.94 + (r() - 0.5) * 0.04;
    const s = 0.07 + r() * 0.09;
    const a = 0.55 + r() * 0.45;
    humps.push([c0, s, a]);
  }
  const N = 260;
  let peak = 0;
  const raw: number[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    let s = 0;
    // The top of the bank is the envelope of its lobes, not their sum: summing
    // makes cusps and spikes, which read as a mountain ridge. The envelope keeps
    // every lobe round.
    for (const [c0, wdt, a] of humps) s = Math.max(s, a * Math.exp(-(((u - c0) / wdt) ** 2)));
    raw.push(s);
    peak = Math.max(peak, s);
  }
  // Flatten the peaks and smooth the joins until the skyline is a broad, lumpy
  // shoulder line rather than a row of cones.
  let shape = raw.map((v) => (v / peak) ** 0.5);
  for (let pass = 0; pass < 5; pass++) {
    const out = shape.slice();
    for (let i = 0; i <= N; i++) {
      let s = 0;
      let n = 0;
      for (let k = -6; k <= 6; k++) {
        s += shape[Math.min(N, Math.max(0, i + k))]!;
        n++;
      }
      out[i] = s / n;
    }
    shape = out;
  }
  // Taper to nothing at the plane's edges, so the rectangle never shows, and
  // normalise the peak so the bank always reaches the top of its own frame.
  const top = (i: number) => {
    const u = i / N;
    const win = Math.sin(Math.PI * u) ** 0.5;
    const fine = 0.008 * Math.sin(u * Math.PI * 29 + 1.1);
    return (1 - (shape[i]! * 0.72 + fine) * win) * h;
  };

  const outline = () => {
    x.beginPath();
    x.moveTo(-8, h + 8);
    x.lineTo(-8, top(0));
    for (let i = 1; i <= N; i++) x.lineTo((i / N) * w, top(i));
    x.lineTo(w + 8, h + 8);
    x.closePath();
  };

  outline();
  const mass = x.createLinearGradient(0, h * 0.06, 0, h);
  mass.addColorStop(0, o.rim);
  mass.addColorStop(0.22, o.body);
  mass.addColorStop(1, o.shade);
  x.fillStyle = mass;
  x.fill();

  // Everything below is clipped to the silhouette, so no light leaks onto sky.
  x.globalCompositeOperation = "source-atop";

  // Lit crown: the sun is behind the bank, so the top edge carries the light and
  // the body falls away into storm grey.
  const crown = x.createLinearGradient(0, h * 0.06, 0, h * 0.5);
  crown.addColorStop(0, "rgba(198, 212, 232, 0.34)");
  crown.addColorStop(1, "rgba(198, 212, 232, 0)");
  x.fillStyle = crown;
  x.fillRect(0, 0, w, h * 0.5);

  // Soft troughs: broad, low-contrast pockets that give the mass volume.
  for (let i = 0; i < 8; i++) {
    const px = (0.16 + r() * 0.68) * w;
    const py = (0.26 + r() * 0.5) * h;
    const pr = (0.11 + r() * 0.13) * w;
    const g = x.createRadialGradient(px, py, 0, px, py, pr);
    g.addColorStop(0, "rgba(10, 15, 22, 0.26)");
    g.addColorStop(1, "rgba(10, 15, 22, 0)");
    x.fillStyle = g;
    x.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  // A thin rim of light along the very top of the edge, clipped in half by the
  // silhouette so it lines the cloud instead of outlining it.
  outline();
  x.clip();
  x.globalCompositeOperation = "source-atop";
  x.strokeStyle = "rgba(206, 220, 238, 0.34)";
  x.lineWidth = 7;
  x.beginPath();
  for (let i = 0; i <= N; i++) {
    if (i === 0) x.moveTo(0, top(0));
    else x.lineTo((i / N) * w, top(i));
  }
  x.stroke();
  x.strokeStyle = "rgba(206, 220, 238, 0.12)";
  x.lineWidth = 22;
  x.stroke();

  const base = x.createLinearGradient(0, h * 0.64, 0, h);
  base.addColorStop(0, "rgba(8, 12, 18, 0)");
  base.addColorStop(1, "rgba(8, 12, 18, 0.6)");
  x.fillStyle = base;
  x.fillRect(0, h * 0.64, w, h * 0.36);
  x.globalCompositeOperation = "source-over";

  // The cloud base dissolves into the haze instead of ending on the plane's
  // straight bottom edge, which otherwise draws a dark bar across the meadow.
  x.globalCompositeOperation = "destination-in";
  const foot = x.createLinearGradient(0, 0, 0, h);
  foot.addColorStop(0, "rgba(0,0,0,1)");
  foot.addColorStop(0.84, "rgba(0,0,0,1)");
  foot.addColorStop(0.95, "rgba(0,0,0,0)");
  x.fillStyle = foot;
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "source-over";

  // A hard cut-out edge is what made the bank read as a mountain. Clouds have a
  // soft, slightly translucent rim, so the finished texture gets one small blur:
  // enough to feather the silhouette, not enough to lose the modelling.
  const soft = document.createElement("canvas");
  soft.width = w;
  soft.height = h;
  const sx = soft.getContext("2d")!;
  sx.filter = "blur(4px)";
  sx.drawImage(c, 0, 0);

  const tex = new THREE.CanvasTexture(soft);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A jagged strike: a bright trunk with a fork, glowing at the edges. */
function boltTexture(seed: number): THREE.CanvasTexture {
  const w = 192;
  const h = 512;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const r = rng(seed);
  const pts: [number, number][] = [[w * 0.5, -4]];
  let px = w * 0.5;
  for (let i = 1; i <= 11; i++) {
    px += (r() - 0.5) * 44;
    pts.push([Math.max(12, Math.min(w - 12, px)), (i / 11) * (h + 8)]);
  }
  x.lineCap = "round";
  x.lineJoin = "round";
  const trunk = (lw: number, col: string, blur: number) => {
    x.strokeStyle = col;
    x.lineWidth = lw;
    x.shadowColor = col;
    x.shadowBlur = blur;
    x.beginPath();
    x.moveTo(pts[0]![0], pts[0]![1]);
    for (const [bx, by] of pts.slice(1)) x.lineTo(bx, by);
    x.stroke();
  };
  trunk(22, "rgba(132, 170, 244, 0.3)", 26);
  trunk(9, "rgba(208, 228, 255, 0.65)", 14);
  trunk(4, "rgba(255, 255, 255, 1)", 4);
  const [bx, by] = pts[4]!;
  x.strokeStyle = "rgba(228, 240, 255, 0.8)";
  x.lineWidth = 4;
  x.shadowBlur = 8;
  x.shadowColor = "rgba(200, 222, 255, 0.9)";
  x.beginPath();
  x.moveTo(bx, by);
  x.lineTo(bx - 46, by + 42);
  x.lineTo(bx - 64, by + 96);
  x.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A rain curtain: soft vertical bands with fine falling streaks, base faded. */
function rainTexture(seed: number): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const r = rng(seed);
  for (let i = 0; i < 5; i++) {
    const bx = (i + 0.5) * (w / 5) + (r() - 0.5) * 18;
    const bw = 14 + r() * 26;
    const g = x.createLinearGradient(bx - bw, 0, bx + bw, 0);
    g.addColorStop(0, "rgba(48, 62, 80, 0)");
    g.addColorStop(0.5, `rgba(48, 62, 80, ${0.4 + r() * 0.28})`);
    g.addColorStop(1, "rgba(48, 62, 80, 0)");
    x.fillStyle = g;
    x.fillRect(bx - bw, 0, bw * 2, h);
  }
  x.strokeStyle = "rgba(88, 104, 124, 0.34)";
  x.lineWidth = 1.5;
  for (let i = 0; i < 170; i++) {
    const sx = r() * w;
    const sy = r() * h;
    const len = 8 + r() * 26;
    x.beginPath();
    x.moveTo(sx, sy);
    x.lineTo(sx + (r() - 0.5) * 3, sy + len);
    x.stroke();
  }
  x.globalCompositeOperation = "destination-in";
  const fade = x.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(0.2, "rgba(0,0,0,0.85)");
  fade.addColorStop(0.72, "rgba(0,0,0,0.7)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = fade;
  x.fillRect(0, 0, w, h);
  // And across, so the curtain has no vertical seam where the plane ends.
  const side = x.createLinearGradient(0, 0, w, 0);
  side.addColorStop(0, "rgba(0,0,0,0)");
  side.addColorStop(0.2, "rgba(0,0,0,1)");
  side.addColorStop(0.8, "rgba(0,0,0,1)");
  side.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = side;
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  core.scale.set(22, 22, 1);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,249,228,0.6)", "rgba(255,242,204,0.26)", "rgba(255,236,190,0)"),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  halo.scale.set(44, 44, 1);
  // The outer bloom used to be 150 units wide at 330 — two thirds of the frame
  // height — and it wrapped the whole upper picture in an off-white wash. Kept
  // broad enough to hold the light, dim enough that the sky still has a value.
  const bloom = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,240,208,0.2)", "rgba(255,234,196,0.08)", "rgba(255,236,196,0)"),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  bloom.scale.set(104, 104, 1);
  sun.add(bloom, halo, core);
  sun.position.set(-34, 56, -330);
  scene.add(sun);

  // The light's footprint on the horizon: a wide, low glow that sits behind the
  // ridges, so it brightens the haze without painting a band over the hills.
  const horizonGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(255,238,196,0.42)", "rgba(255,232,188,0.16)", "rgba(255,236,196,0)"),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  horizonGlow.scale.set(470, 160, 1);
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
  // Every bank sits beyond the sun and beyond the storm wall, so both always
  // draw in front of the cloud nearest to them, never inside it.
  const layers: Array<{ mesh: THREE.Mesh; x: number; speed: number }> = [];
  const bank = cloudTexture(41);
  // The bright banks stay on the sun's side, and behind the wall: a half-alpha
  // white plane drifting in front of a dark tower turns its edge into a pale
  // pancake, and the meadow's gust event slides these banks a long way.
  const cloudRows = [
    { x: -58, y: 84, z: -620, scale: 1.25, opacity: 0.42, speed: 1.2 },
    { x: -168, y: 58, z: -650, scale: 1.05, opacity: 0.45, speed: 2.1 },
    { x: -16, y: 112, z: -690, scale: 1.5, opacity: 0.28, speed: 0.85 },
    { x: -112, y: 42, z: -600, scale: 0.8, opacity: 0.5, speed: 2.7 },
    { x: -232, y: 78, z: -640, scale: 1.0, opacity: 0.34, speed: 1.6 },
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
    new THREE.PlaneGeometry(132, 52),
    new THREE.MeshBasicMaterial({
      map: cloudTexture(63),
      color: "#c2c8c2",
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

  // ---- the storm that never clears ----------------------------------------
  // A wall of cumulonimbus towers on the sunward side of the sky: dark, crisp
  // silhouettes, so the frame has a world at its edges instead of a gradient.
  // The wall is a group, so a shot can push it closer without redrawing it, and
  // the last beat ("a giant storm never stops") simply stands nearer to it.
  const stormWall = new THREE.Group();
  scene.add(stormWall);
  const stone = { rim: "#4a5563", body: "#2b3441", shade: "#161c24" };
  const towers: Array<[number, number, number, number, number]> = [
    // x, z, width, height, seed — wide and low: a shelf on the horizon, not a
    // row of peaks, so the bank reads as weather rather than as mountains.
    [96, -520, 168, 92, 901],
    [252, -548, 196, 118, 907],
    [396, -532, 168, 86, 911],
    [520, -562, 180, 104, 917],
    [-190, -570, 150, 56, 923],
    [-320, -592, 158, 48, 929],
  ];
  const towerMats: THREE.Material[] = [];
  for (const [x, z, w, h, seed] of towers) {
    const mat = new THREE.MeshBasicMaterial({
      map: stormTexture({ seed, ...stone }),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, h * 0.34, z);
    stormWall.add(mesh);
    towerMats.push(mat);
  }

  // Rain hanging out of the wall: soft curtains, drawn in front of the towers so
  // the storm has weather under it rather than a clean cut-out edge.
  const rainTex = rainTexture(57);
  const rainRows: Array<{ x: number; z: number; w: number; h: number; phase: number }> = [
    { x: 86, z: -488, w: 78, h: 76, phase: 0.0 },
    { x: 214, z: -502, w: 104, h: 100, phase: 1.7 },
    { x: 342, z: -486, w: 86, h: 82, phase: 3.1 },
    { x: 462, z: -510, w: 104, h: 96, phase: 4.6 },
    { x: -186, z: -546, w: 72, h: 56, phase: 2.3 },
  ];
  const rain: Array<{ mesh: THREE.Mesh; phase: number; x: number; baseY: number }> = [];
  for (const row of rainRows) {
    const mat = new THREE.MeshBasicMaterial({
      map: rainTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(row.w, row.h), mat);
    mesh.position.set(row.x, row.h * 0.5 - 30, row.z);
    stormWall.add(mesh);
    rain.push({ mesh, phase: row.phase, x: row.x, baseY: row.h * 0.5 - 30 });
  }

  // Lightning: a bolt and a fork, plus a soft wash that lights the whole frame.
  // The wash is placed in front of the lens every frame, because a strike that
  // lands off-screen still has to light the picture.
  const boltTex = boltTexture(211);
  const bolt = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: boltTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  bolt.scale.set(46, 250, 1);
  bolt.position.set(70, 40, 6);
  stormWall.add(bolt);
  const fork = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: boltTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  fork.scale.set(24, 132, 1);
  stormWall.add(fork);
  const wash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(232,242,255,0.95)", "rgba(186,210,248,0.5)", "rgba(150,180,230,0)"),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      fog: false,
    }),
  );
  wash.scale.set(150, 150, 1);
  wash.renderOrder = 30;
  scene.add(wash);
  // A small internal flicker, so the bank is alive between the big strikes.
  const ember = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialGlow("rgba(216,232,255,0.9)", "rgba(170,198,240,0.45)", "rgba(140,170,220,0)"),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  ember.scale.set(96, 96, 1);
  ember.position.set(150, 86, 4);
  stormWall.add(ember);

  // One strike inside every shot, plus a second in the last. Hard on, stepped
  // off: a hard on/off change in a large bright element is what the film needs,
  // and a smooth fade would neither read as lightning nor register as an event.
  const STRIKES: Array<{ at: number; x: number; y: number }> = [
    { at: 1.32, x: 70, y: 44 },
    { at: 4.24, x: 58, y: 62 },
    { at: 7.86, x: 54, y: 42 },
    { at: 11.48, x: 104, y: 52 },
    { at: 13.52, x: 148, y: 36 },
  ];

  // A cold cast over the storm shots: the dark half of the story is a colour
  // fact, not just a line of narration. It faces the lens, below the captions.
  const cold = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.MeshBasicMaterial({
      color: "#12202c",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      fog: false,
    }),
  );
  cold.renderOrder = 25;
  cold.visible = false;
  scene.add(cold);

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
    // from behind the near copse, pulled back so the copse frames the meadow
    // instead of filling the lens with a wall of cones
    { from: new THREE.Vector3(-27, 11.5, -58), to: new THREE.Vector3(-23, 11.0, -66), aim: new THREE.Vector3(14, 26, -330) },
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

  const WORLD_UP = new THREE.Vector3(0, 1, 0);
  const vFwd = new THREE.Vector3();
  const vRight = new THREE.Vector3();
  const vUp = new THREE.Vector3();
  const vStrike = new THREE.Vector3();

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
    const coreSize = 22 + Math.sin(t * 0.55) * 0.7;
    core.scale.set(coreSize, coreSize, 1);
    const haloSize = 44 + Math.sin(t * 0.4 + 0.6) * 3;
    halo.scale.set(haloSize, haloSize, 1);
    horizonGlow.position.x = sunX * 0.8;

    // ---- the event this shot opens with ----------------------------------
    const shot = shotAt(t);
    const kind = cuts.length > 0 ? shot % 3 : -1;
    const since = Math.max(0, t - shotStart(shot));
    const grow = 1 - (1 - Math.min(1, since / 1.4)) ** 3;

    // 1. A cloud bank crosses the sun in the opening shot: the light drops, then
    //    returns. Later shots borrow the same rig index, but the veil in front of
    //    the storm would wash the whole dark half out, so it stays in shot 0.
    const veilOn = kind === 0 && shot === 0;
    veil.visible = veilOn;
    if (veilOn) {
      const p = Math.min(1, since / 5);
      veil.position.x = sunX + 74 - p * 150;
      (veil.material as THREE.MeshBasicMaterial).opacity = 0.7 * Math.min(1, grow * 2);
      const dim = 1 - 0.5 * Math.max(0, 1 - Math.abs(veil.position.x - sunX) / 40);
      (core.material as THREE.SpriteMaterial).opacity = dim;
      (halo.material as THREE.SpriteMaterial).opacity = 0.55 * dim;
      horizonGlow.material.opacity = 0.75 * dim;
    } else {
      (core.material as THREE.SpriteMaterial).opacity = 1;
      (halo.material as THREE.SpriteMaterial).opacity = 1;
      horizonGlow.material.opacity = 1;
    }

    // In the last shot the sun sits inside the storm. Left at full strength its
    // halo paints a hard white hole in the cloud; dimmed, it is light behind
    // the bank, which is the read the line wants.
    if (shot === 3) {
      (core.material as THREE.SpriteMaterial).opacity *= 0.45;
      (halo.material as THREE.SpriteMaterial).opacity *= 0.4;
      (bloom.material as THREE.SpriteMaterial).opacity = 0.55;
    } else {
      (bloom.material as THREE.SpriteMaterial).opacity = 1;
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

    // ---- the storm that never clears --------------------------------------
    // The wall sits on the sunward side of the sky and each shot pushes it a
    // little closer, so the cold half has a dark mass over it and the last beat
    // stands under the storm. It fades in at the opening frame, so the approved
    // first frame is untouched.
    stormWall.position.set(
      shot === 2 ? -40 : shot === 3 ? -55 : 0,
      0,
      shot === 2 ? 95 : shot === 3 ? 130 : 0,
    );
    const wallOn = Math.min(1, t / 0.9);
    for (const mat of towerMats) (mat as THREE.MeshBasicMaterial).opacity = 0.94 * wallOn;
    for (const r of rain) {
      (r.mesh.material as THREE.MeshBasicMaterial).opacity =
        0.5 * wallOn * (0.78 + 0.22 * Math.sin(t * 0.9 + r.phase));
      r.mesh.position.x = r.x + Math.sin(t * 0.22 + r.phase) * 6;
      r.mesh.position.y = r.baseY + Math.sin(t * 0.35 + r.phase) * 0.8;
    }

    // The lens the flash and the cold cast are placed against this frame. The
    // update runs before main.ts picks the shot camera, so ask for it here.
    const cam = cuts.length > 0 ? placeShot(shot, t) : camera;

    // Lightning: one strike inside every shot. Hard on, stepped off — a bolt is
    // a hard change, and a ramp would read as a lamp, not as weather.
    let strike: { at: number; x: number; y: number } | null = null;
    let step = 0;
    for (const s of STRIKES) {
      const d = t - s.at;
      if (d < 0 || d >= 0.117) continue;
      const k = d < 0.05 ? 1 : d < 0.084 ? 0.4 : 0.15;
      if (k >= step) {
        strike = s;
        step = k;
      }
    }
    (bolt.material as THREE.SpriteMaterial).opacity = strike ? step : 0;
    (fork.material as THREE.SpriteMaterial).opacity = strike ? step * 0.5 : 0;
    (wash.material as THREE.SpriteMaterial).opacity = strike ? step * 0.34 : 0;
    if (strike) {
      bolt.position.set(strike.x, strike.y, 6);
      fork.position.set(strike.x - 30, strike.y + 10, 4);
      // The wash has to light the whole lens, not just the corner the bolt is in.
      // Pushed all the way to the strike it slid off the frame and the flash
      // barely registered, so it is held near centre with only a small bias
      // toward the bolt — the eye still lands where the light is coming from.
      bolt.getWorldPosition(vStrike);
      cam.getWorldDirection(vFwd);
      vRight.crossVectors(vFwd, WORLD_UP);
      if (vRight.lengthSq() < 1e-6) vRight.set(1, 0, 0);
      vRight.normalize();
      vUp.crossVectors(vRight, vFwd).normalize();
      vStrike.sub(cam.position);
      const along = Math.max(20, vStrike.dot(vFwd));
      const halfH = along * Math.tan((FOV / 2) * (Math.PI / 180));
      const nx = Math.max(-0.55, Math.min(0.55, vStrike.dot(vRight) / (halfH * (cam.aspect || 9 / 16))));
      const ny = Math.max(-0.55, Math.min(0.55, vStrike.dot(vUp) / halfH));
      wash.position
        .copy(cam.position)
        .addScaledVector(vFwd, 90)
        .addScaledVector(vRight, nx * halfH * 0.5)
        .addScaledVector(vUp, ny * halfH * 0.5);
    }

    // The cold cast: a cool wash over the two storm shots, flat across the lens.
    cam.getWorldDirection(vFwd);
    const coldOn = shot === 2 ? 0.16 : shot === 3 ? 0.08 : 0;
    cold.visible = coldOn > 0;
    (cold.material as THREE.MeshBasicMaterial).opacity = coldOn;
    cold.position.copy(cam.position).addScaledVector(vFwd, 70);
    cold.quaternion.copy(cam.quaternion);

    // A small flicker inside the bank between the big strikes: the storm never
    // stops, and no shot is ever a still frame.
    const spark = t % 2.35;
    (ember.material as THREE.SpriteMaterial).opacity = wallOn > 0.6 && spark > 1.36 && spark < 1.4 ? 0.22 : 0;

    // A faint breathing in the ground light keeps the lower band alive without
    // putting a bright object where the captions land.
    apronMat.opacity = 0.92 + 0.06 * Math.sin(t * 0.7);
    if (gust > 0) apronMat.opacity += 0.03 * gust;
  };
  update(0);

  return { scene, camera, update, placeShot: cuts.length > 0 ? placeShot : undefined };
}
