/**
 * scene/depth.ts — the data-film stage: one continuous dive.
 *
 * The camera falls down a water column and the depth counter climbs with it.
 * Each stop is a real comparison at its real depth (a diver, the Titanic, the
 * trench floor), so the numbers carry the film and the camera has somewhere to
 * go. Data comes from spec.data (kind "depth"); the picture is method B's.
 *
 * Two things make it a film rather than a slide: light and life. Every prop is
 * a lit material, so its edges catch the key light and it reads as an object
 * instead of a cut-out. The water is not empty — schools cross the beam,
 * jellyfish pulse in the twilight, a whale passes overhead, bubbles rise past
 * the lens, and marine snow thickens as the light goes.
 *
 * The life follows the real zones: fish and jellyfish in the sunlit and
 * twilight layers, sparse pale fish lower down, amphipod-sized specks on the
 * hadal floor. Nothing is placed where it could not live.
 *
 * Scale is honest where it can be and labelled where it cannot: 1 unit = 50 m
 * to 1 000 m, then 1 unit = 250 m below, because a true-scale trench would sit
 * 10 935 units away and nothing would be visible. The HUD says so at the elbow,
 * and says that the reference objects are drawn out of scale too — their real
 * size is in each stop's own note.
 *
 * Everything is a function of t: the same frame number always looks the same.
 */
import * as THREE from "three";
import { applyPose, depthPlan, toWorld, type DepthBlock, type Stop } from "../depth-plan";
import { ease, radialGlow, seg } from "./kit";

export type { DepthBlock, DepthItem, Stop } from "../depth-plan";
export { toWorld, depthPlan } from "../depth-plan";

export interface BuiltDepth {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
}

const FOV = 46;

/** Deterministic 0..1 from an integer (no Math.random anywhere in the scene). */
function hash01(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  x = (x ^ (x >>> 13)) >>> 0;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

type AnyMat = THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | THREE.PointsMaterial;

/** A lit material. Form comes from the lights, not from a flat fill. */
function lit(
  color: string,
  o: {
    rough?: number;
    metal?: number;
    opacity?: number;
    emissive?: string;
    emissiveIntensity?: number;
    vertexColors?: boolean;
    flat?: boolean;
  } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: o.rough ?? 0.8,
    metalness: o.metal ?? 0.04,
    transparent: true,
    opacity: o.opacity ?? 1,
    emissive: new THREE.Color(o.emissive ?? "#000000"),
    emissiveIntensity: o.emissiveIntensity ?? 1,
    vertexColors: o.vertexColors ?? false,
    flatShading: o.flat ?? false,
    depthWrite: true,
    side: THREE.FrontSide,
  });
}

/* -------------------------------------------------------------------- plates */

/**
 * A drawn plate: a canvas painting on a plane. Organic subjects (a person, a
 * ship, a whale) read better as an illustration at 540p than as a low-poly
 * model — and a data film is allowed to be graphic. The canvas is painted with
 * its own shading, then tinted by depth so it sits in the water.
 */
function plate(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void, tint: THREE.Color | number = 1): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  draw(x);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  if (typeof tint === "number") mat.color.setScalar(tint);
  else mat.color.copy(tint);
  return new THREE.Mesh(new THREE.PlaneGeometry(1, h / w), mat);
}

/**
 * The colour a painted object takes at a given depth: white in the sunlight,
 * then a deepening blue as the water absorbs it. Multiplying the painting by
 * this is what stops a deep prop looking pasted on.
 */
function depthTint(depth: number): THREE.Color {
  const k = Math.pow(Math.max(0, Math.min(1, depth / 4200)), 0.55);
  return new THREE.Color(1, 1, 1).lerp(new THREE.Color(0.14, 0.23, 0.3), k);
}

function roundRect(x: CanvasRenderingContext2D, px: number, py: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  x.beginPath();
  x.moveTo(px + rr, py);
  x.arcTo(px + w, py, px + w, py + h, rr);
  x.arcTo(px + w, py + h, px, py + h, rr);
  x.arcTo(px, py + h, px, py, rr);
  x.arcTo(px, py, px + w, py, rr);
  x.closePath();
}

function fillRound(x: CanvasRenderingContext2D, px: number, py: number, w: number, h: number, r: number, fill: string): void {
  roundRect(x, px, py, w, h, r);
  x.fillStyle = fill;
  x.fill();
}

/** A limb: a thick rounded stroke along a path. */
function limb(x: CanvasRenderingContext2D, pts: [number, number][], width: number, color: string): void {
  x.strokeStyle = color;
  x.lineWidth = width;
  x.lineCap = "round";
  x.lineJoin = "round";
  x.beginPath();
  x.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) x.lineTo(pts[i][0], pts[i][1]);
  x.stroke();
}

/* ------------------------------------------------------------------ objects */

/** A bubble: a thin bright rim, almost empty inside. */
function bubbleTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, "rgba(226,250,255,0.10)");
  g.addColorStop(0.66, "rgba(226,250,255,0.05)");
  g.addColorStop(0.84, "rgba(240,253,255,0.85)");
  g.addColorStop(1, "rgba(240,253,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft caustic light on the underside of the surface. */
function causticTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d")!;
  x.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 46; i++) {
    const px = hash01(i * 13 + 1) * 256;
    const py = hash01(i * 13 + 2) * 256;
    const r = 8 + hash01(i * 13 + 3) * 34;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, `rgba(226,250,255,${0.10 + hash01(i * 13 + 4) * 0.14})`);
    g.addColorStop(1, "rgba(226,250,255,0)");
    x.fillStyle = g;
    x.beginPath();
    x.ellipse(px, py, r, r * (0.5 + hash01(i * 13 + 5) * 0.5), hash01(i * 13 + 6) * 3, 0, Math.PI * 2);
    x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Soft diagonal beams for the sunlit layer, painted into one texture so no
 *  plane edge can ever show as a band. */
function godRayTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 1024;
  const x = c.getContext("2d")!;
  for (let i = 0; i < 8; i++) {
    const cx = 30 + i * 64 + (hash01(i * 11 + 1) - 0.5) * 44;
    const w = 24 + hash01(i * 11 + 2) * 64;
    const a = 0.08 + hash01(i * 11 + 3) * 0.2;
    x.save();
    x.translate(cx, 512);
    x.rotate(-0.12 + hash01(i * 11 + 4) * 0.07);
    const g = x.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, "rgba(220,248,255,0)");
    g.addColorStop(0.5, `rgba(230,251,255,${a})`);
    g.addColorStop(1, "rgba(220,248,255,0)");
    x.fillStyle = g;
    x.fillRect(-w / 2, -620, w, 1240);
    x.restore();
  }
  const fade = x.createLinearGradient(0, 0, 0, 1024);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(0.22, "rgba(0,0,0,0)");
  fade.addColorStop(0.72, "rgba(0,0,0,0)");
  fade.addColorStop(1, "rgba(0,0,0,1)");
  x.globalCompositeOperation = "destination-out";
  x.fillStyle = fade;
  x.fillRect(0, 0, 512, 1024);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * A scuba diver, side on, with a torch. Drawn rather than modelled: at 540p
 * the outline, the mask and the lamp are what sell a person underwater, and a
 * painted plate keeps all three crisp.
 */
function diverPlate(tint: THREE.Color | number): THREE.Group {
  const g = new THREE.Group();
  const suit = "#2c5560";
  const suitDark = "#1d3f49";
  const edge = "rgba(186,232,244,0.6)";
  const m = plate(
    900,
    420,
    (x) => {
      // Swim diagonally, head down and to the right: a descending diver.
      x.save();
      x.translate(450, 210);
      x.rotate(-0.3);
      x.translate(-450, -210);

      // The torch beam, behind everything.
      const beam = x.createLinearGradient(640, 0, 880, 0);
      beam.addColorStop(0, "rgba(208,246,255,0.34)");
      beam.addColorStop(0.7, "rgba(198,242,255,0.1)");
      beam.addColorStop(1, "rgba(198,242,255,0)");
      x.fillStyle = beam;
      x.beginPath();
      x.moveTo(646, 196);
      x.lineTo(884, 104);
      x.lineTo(884, 300);
      x.closePath();
      x.fill();

      const outlined = (draw: () => void, fill: string, width = 4) => {
        x.save();
        draw();
        x.strokeStyle = edge;
        x.lineWidth = width;
        x.stroke();
        x.fillStyle = fill;
        x.fill();
        x.restore();
      };

      // Far leg and fin.
      limb(x, [[340, 224], [250, 246], [200, 240]], 28, suitDark);
      x.fillStyle = suitDark;
      x.beginPath();
      x.moveTo(204, 222);
      x.quadraticCurveTo(140, 208, 112, 214);
      x.quadraticCurveTo(104, 236, 126, 252);
      x.quadraticCurveTo(170, 258, 208, 258);
      x.closePath();
      x.fill();

      // Far arm, trailing.
      limb(x, [[486, 216], [540, 244], [570, 250]], 22, suitDark);

      // Tank on the back.
      outlined(() => roundRect(x, 330, 138, 170, 50, 24), "#a7bfca");
      x.fillStyle = "#cfe1e9";
      roundRect(x, 340, 146, 150, 16, 8);
      x.fill();
      for (const bx of [366, 450]) {
        x.fillStyle = "#16333d";
        x.fillRect(bx, 138, 11, 50);
      }
      outlined(() => roundRect(x, 470, 130, 26, 16, 6), "#8fa8b3", 3);
      x.strokeStyle = "#8fa8b3";
      x.lineWidth = 5;
      x.beginPath();
      x.moveTo(490, 142);
      x.quadraticCurveTo(520, 166, 524, 186);
      x.stroke();

      // Torso.
      outlined(() => {
        x.beginPath();
        x.moveTo(352, 210);
        x.quadraticCurveTo(348, 176, 386, 170);
        x.lineTo(486, 164);
        x.quadraticCurveTo(516, 166, 516, 196);
        x.quadraticCurveTo(514, 232, 480, 236);
        x.lineTo(382, 240);
        x.quadraticCurveTo(350, 238, 352, 210);
        x.closePath();
      }, suit, 5);
      x.strokeStyle = "rgba(150,214,228,0.45)";
      x.lineWidth = 6;
      x.beginPath();
      x.moveTo(366, 178);
      x.lineTo(500, 172);
      x.stroke();

      // Near leg and fin.
      limb(x, [[360, 236], [264, 262], [214, 256]], 30, suit);
      x.fillStyle = suit;
      x.beginPath();
      x.moveTo(220, 238);
      x.quadraticCurveTo(150, 232, 118, 242);
      x.quadraticCurveTo(112, 266, 138, 280);
      x.quadraticCurveTo(184, 282, 224, 274);
      x.closePath();
      x.fill();
      x.strokeStyle = edge;
      x.lineWidth = 4;
      x.stroke();

      // Head and hood.
      x.fillStyle = suit;
      x.beginPath();
      x.arc(548, 194, 40, 0, Math.PI * 2);
      x.fill();
      x.strokeStyle = edge;
      x.lineWidth = 5;
      x.stroke();
      limb(x, [[516, 200], [532, 197]], 34, suit);

      // Mask: dark frame, bright lens, a glint.
      fillRound(x, 520, 174, 74, 44, 12, "#0b2430");
      fillRound(x, 530, 182, 52, 28, 8, "#c2f2fd");
      x.strokeStyle = "rgba(255,255,255,0.85)";
      x.lineWidth = 4;
      x.beginPath();
      x.moveTo(538, 190);
      x.lineTo(562, 190);
      x.stroke();

      // Regulator and hose.
      x.fillStyle = "#0b2430";
      x.beginPath();
      x.arc(538, 226, 10, 0, Math.PI * 2);
      x.fill();
      x.strokeStyle = "#0b2430";
      x.lineWidth = 6;
      x.beginPath();
      x.moveTo(538, 226);
      x.quadraticCurveTo(522, 208, 512, 194);
      x.stroke();

      // Near arm and torch.
      limb(x, [[508, 210], [576, 232], [620, 242]], 25, suit);
      x.fillStyle = suit;
      x.beginPath();
      x.arc(626, 244, 15, 0, Math.PI * 2);
      x.fill();
      fillRound(x, 624, 234, 38, 19, 7, "#0b2430");
      fillRound(x, 656, 238, 9, 12, 4, "#ecfeff");

      // Bubbles from the regulator.
      for (const [bx, by, br] of [
        [566, 156, 8],
        [582, 136, 6],
        [570, 118, 5],
        [590, 104, 4],
      ] as const) {
        x.strokeStyle = "rgba(214,248,255,0.6)";
        x.lineWidth = 2.5;
        x.beginPath();
        x.arc(bx, by, br, 0, Math.PI * 2);
        x.stroke();
      }
      x.restore();
    },
    tint,
  );
  m.scale.setScalar(1.8);
  g.add(m);
  return g;
}

/**
 * Burj Khalifa, drawn in profile. The building is 828 m tall and about 60 m
 * across at its base, so it is a needle — fourteen times taller than it is
 * wide. What makes it recognisable is the stepped silhouette: the body steps
 * in three times, and the top quarter of the height is a tapering spire. A
 * stack of prisms read as a rocket, so the plate leans on those steps, a lit
 * left face and a dark right face.
 */
function tower(tint: THREE.Color | number): THREE.Group {
  const g = new THREE.Group();
  const m = plate(
    140,
    1400,
    (x) => {
      const cx = 70;
      // Half-width at each change of tier, bottom to top. 1400 px for 828 m
      // works out at ~1.7 px per metre, so a 60 m base is a 51 px half-width.
      const up: [number, number][] = [
        [18, 1400], // podium, half 52
        [18, 1350],
        [21, 1350], // main body, half 49
        [29, 905], // half 41
        [34, 905], // setback 1, half 36
        [39, 705], // half 31
        [44, 705], // setback 2, half 26
        [50, 520], // half 20
        [53, 520], // setback 3, half 17
        [55, 409], // top of the body, half 15
        [52, 409], // the spire's collar steps out a touch
        [55, 392],
        [57, 300], // half 13
        [62, 175], // half 8
        [67, 60], // half 3
        [69.5, 14], // the tip
      ];
      x.beginPath();
      x.moveTo(up[0][0], up[0][1]);
      for (let i = 1; i < up.length; i++) x.lineTo(up[i][0], up[i][1]);
      for (let i = up.length - 1; i >= 0; i--) x.lineTo(2 * cx - up[i][0], up[i][1]);
      x.closePath();

      // Left face lit, right face in shadow: a cross-section gradient.
      const face = x.createLinearGradient(28, 0, 112, 0);
      face.addColorStop(0, "#b9cdd8");
      face.addColorStop(0.34, "#96aebb");
      face.addColorStop(0.74, "#718e9e");
      face.addColorStop(1, "#4e6b7a");
      x.fillStyle = face;
      x.fill();

      // Everything below is clipped to the silhouette.
      x.save();
      x.clip();

      // Floors. At 540 px tall on screen these are a texture, not lines: a
      // fine band every 7 px, with mullions breaking it into windows.
      x.fillStyle = "rgba(58,90,104,0.13)";
      for (let y = 424; y < 1400; y += 7) x.fillRect(0, y, 140, 1.4);
      x.fillStyle = "rgba(52,84,98,0.10)";
      for (let px = 0; px < 140; px += 6) x.fillRect(px, 420, 1, 985);
      // The three creases where the Y-plan's wings meet: soft dark seams that
      // give the flat plate the tower's faceted body.
      for (const cx2 of [58, 70, 82]) {
        const crease = x.createLinearGradient(cx2 - 6, 0, cx2 + 6, 0);
        crease.addColorStop(0, "rgba(20,50,64,0)");
        crease.addColorStop(0.5, "rgba(20,50,64,0.22)");
        crease.addColorStop(1, "rgba(20,50,64,0)");
        x.fillStyle = crease;
        x.fillRect(cx2 - 6, 430, 12, 970);
      }
      // A scatter of lit windows; the tower is a landmark, so it is working.
      for (let i = 0; i < 150; i++) {
        const wx = 22 + hash01(i * 13 + 1) * 96;
        const wy = 440 + hash01(i * 13 + 2) * 930;
        x.fillStyle = hash01(i * 13 + 4) > 0.5 ? "rgba(255,236,198,0.6)" : "rgba(226,247,255,0.42)";
        x.fillRect(wx, wy, 2.2, 1.6);
      }
      // Deep shadow inside the right third, and a bright left edge.
      const shade = x.createLinearGradient(cx, 0, 112, 0);
      shade.addColorStop(0, "rgba(9,32,44,0)");
      shade.addColorStop(1, "rgba(7,26,38,0.5)");
      x.fillStyle = shade;
      x.fillRect(cx, 0, 140, 1400);
      const glow = x.createLinearGradient(20, 0, 36, 0);
      glow.addColorStop(0, "rgba(242,253,255,0.7)");
      glow.addColorStop(1, "rgba(242,253,255,0)");
      x.fillStyle = glow;
      x.fillRect(18, 409, 18, 991);
      x.restore();

      // The ledges: three lit step plates, the strongest read in the shape.
      const ledges: [number, number][] = [
        [1350, 50],
        [905, 37],
        [705, 27],
        [520, 18],
        [409, 16],
      ];
      for (const [y, half] of ledges) {
        // The ledge's top face catches the light; its underside is in shadow.
        x.fillStyle = "rgba(240,252,255,0.62)";
        x.fillRect(cx - half - 1.5, y, half * 2 + 3, 2.6);
        x.fillStyle = "rgba(12,36,50,0.35)";
        x.fillRect(cx - half, y + 2.6, half * 2, 2.2);
      }
      // The spire is a bare mast: one lit edge and a dark counter-edge.
      x.strokeStyle = "rgba(240,253,255,0.55)";
      x.lineWidth = 1.4;
      x.beginPath();
      x.moveTo(54, 396);
      x.lineTo(68.5, 16);
      x.stroke();
      x.strokeStyle = "rgba(16,46,60,0.5)";
      x.beginPath();
      x.moveTo(56.5, 396);
      x.lineTo(70, 16);
      x.stroke();
    },
    tint,
  );
  // The plate is 1 wide and 10 tall (1400 / 140), so 0.41 makes the tower
  // 0.41 wide and 4.1 tall in world units. With the camera pitched down it
  // fills 42 % of the frame height — about as tall as it can be without the
  // spire clipping the top edge.
  m.scale.setScalar(0.41);
  g.add(m);
  return g;
}

/**
 * An ocean liner of 1912, drawn in profile: black hull with a white sheer
 * strake, white superstructure, four buff funnels with black tops, two masts.
 * The four evenly spaced funnels are the Titanic's signature.
 */
function shipPlate(tint: THREE.Color | number): THREE.Group {
  const g = new THREE.Group();
  const m = plate(
    1200,
    280,
    (x) => {
      // Hull.
      x.beginPath();
      x.moveTo(96, 150);
      x.lineTo(1030, 150);
      x.quadraticCurveTo(1088, 156, 1060, 192);
      x.quadraticCurveTo(1036, 230, 980, 240);
      x.lineTo(176, 242);
      x.quadraticCurveTo(100, 236, 96, 150);
      x.closePath();
      x.fillStyle = "#1b2b34";
      x.fill();

      // Sheer strake along the deck, and a faint plate line.
      x.beginPath();
      x.moveTo(98, 150);
      x.lineTo(1032, 150);
      x.lineTo(1028, 164);
      x.lineTo(100, 166);
      x.closePath();
      x.fillStyle = "#dbe8ee";
      x.fill();
      x.strokeStyle = "rgba(120,150,165,0.25)";
      x.lineWidth = 1.5;
      for (const py of [186, 208, 226]) {
        x.beginPath();
        x.moveTo(130, py);
        x.lineTo(1010, py - 4);
        x.stroke();
      }

      // Portholes, two rows.
      for (let px = 190; px < 990; px += 32) {
        for (const py of [184, 204]) {
          x.fillStyle = "rgba(8,22,28,0.9)";
          x.beginPath();
          x.arc(px, py, 4, 0, Math.PI * 2);
          x.fill();
          x.strokeStyle = "rgba(200,226,236,0.55)";
          x.lineWidth = 1.2;
          x.stroke();
        }
      }

      // Superstructure: two white decks, then the bridge.
      fillRound(x, 206, 112, 764, 40, 3, "#e9f1f5");
      fillRound(x, 276, 78, 540, 36, 3, "#eef5f8");
      fillRound(x, 816, 82, 150, 30, 3, "#e9f1f5");

      // Window rows.
      x.fillStyle = "#27424e";
      for (let px = 220; px < 950; px += 26) x.fillRect(px, 124, 12, 14);
      for (let px = 292; px < 802; px += 24) x.fillRect(px, 88, 11, 13);

      // Lifeboats along the boat deck.
      for (let px = 236; px < 800; px += 92) {
        x.fillStyle = "#dfeaef";
        x.beginPath();
        x.ellipse(px, 106, 26, 7, 0, 0, Math.PI * 2);
        x.fill();
      }

      // Four funnels: buff, black at the top, raked aft.
      for (let i = 0; i < 4; i++) {
        const cx = 430 + i * 108;
        x.beginPath();
        x.moveTo(cx - 30, 112);
        x.lineTo(cx - 26, 24);
        x.lineTo(cx + 26, 24);
        x.lineTo(cx + 30, 112);
        x.closePath();
        x.fillStyle = "#c9a476";
        x.fill();
        x.beginPath();
        x.moveTo(cx - 26, 24);
        x.lineTo(cx - 26, 44);
        x.lineTo(cx + 26, 44);
        x.lineTo(cx + 26, 24);
        x.closePath();
        x.fillStyle = "#101c22";
        x.fill();
        // A steam pipe up the front face.
        x.fillStyle = "rgba(40,60,66,0.5)";
        x.fillRect(cx - 34, 40, 5, 72);
      }

      // Masts with yards and rigging.
      for (const mx of [250, 980]) {
        x.strokeStyle = "#23343c";
        x.lineWidth = 3.5;
        x.beginPath();
        x.moveTo(mx, 150);
        x.lineTo(mx, 14);
        x.stroke();
        x.lineWidth = 2;
        for (const [wy, ww] of [
          [72, 58],
          [46, 40],
        ] as const) {
          x.beginPath();
          x.moveTo(mx - ww, wy);
          x.lineTo(mx + ww, wy);
          x.stroke();
        }
      }
      x.strokeStyle = "rgba(190,214,224,0.28)";
      x.lineWidth = 1.2;
      for (const [ax, ay, bx, by] of [
        [250, 14, 1030, 150],
        [980, 14, 110, 150],
        [250, 46, 980, 46],
      ] as const) {
        x.beginPath();
        x.moveTo(ax, ay);
        x.lineTo(bx, by);
        x.stroke();
      }

      // A rim of light along the deck.
      x.strokeStyle = "rgba(240,252,255,0.5)";
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(100, 150);
      x.lineTo(1030, 150);
      x.stroke();
    },
    tint,
  );
  m.scale.setScalar(3.5);
  g.add(m);
  return g;
}

/** One rocky peak: a cone displaced into ridges, with a snow line. */
function peakGeometry(radius: number, height: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 40, 8, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const rock = new THREE.Color("#334a59");
  const rockDark = new THREE.Color("#1b2d38");
  const snow = new THREE.Color("#dfeef6");
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const f = (y + height / 2) / height; // 0 base, 1 apex
    const ang = Math.atan2(z, x);
    // Ridges down the faces, keyed on the angle so the seam still lines up.
    const ridge = 1 + 0.13 * Math.sin(ang * 5 + seed) + 0.07 * Math.sin(ang * 11 + seed * 2.3);
    const cell = Math.round(x * 17) * 31 + Math.round(z * 19) * 17 + Math.round(y * 23);
    const jitter = 0.93 + 0.14 * hash01(cell + seed * 97);
    x *= ridge * jitter;
    z *= ridge * jitter;
    y += (hash01(cell + 7 + seed * 13) - 0.5) * height * 0.05 * (1 - f);
    pos.setXYZ(i, x, y, z);
    const snowLine = 0.78 + 0.07 * Math.sin(ang * 7 + seed);
    const c = f > snowLine ? snow : f > 0.42 ? rock : rockDark;
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Everest: the main ridge plus two shoulders, faceted rock and snow. */
function mountain(skin: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  const main = new THREE.Mesh(peakGeometry(1.55, 3.3, 1.7), skin);
  main.position.y = 0.15;
  g.add(main);
  const west = new THREE.Mesh(peakGeometry(0.95, 1.9, 4.1), skin);
  west.position.set(-1.15, -0.7, 0.25);
  g.add(west);
  const east = new THREE.Mesh(peakGeometry(0.85, 1.55, 6.3), skin);
  east.position.set(1.1, -0.85, -0.15);
  g.add(east);
  return g;
}

/**
 * The trench floor, painted with its own light: dark in the middle, fading to
 * nothing at the rim, so the seabed dissolves into the water instead of ending
 * on a visible horizon line.
 */
function floorTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(256, 256, 20, 256, 256, 250);
  g.addColorStop(0, "rgba(42,74,84,0.98)");
  g.addColorStop(0.4, "rgba(28,56,66,0.9)");
  g.addColorStop(0.72, "rgba(12,34,44,0.55)");
  g.addColorStop(1, "rgba(4,16,24,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 512);
  // Sediment: fine grain and a few coarser patches.
  for (let i = 0; i < 900; i++) {
    const px = hash01(i * 5 + 1) * 512;
    const py = hash01(i * 5 + 2) * 512;
    const d = Math.hypot(px - 256, py - 256) / 256;
    if (d > 1) continue;
    x.fillStyle = `rgba(150,196,206,${(1 - d) * 0.11})`;
    x.fillRect(px, py, 2, 2);
  }
  for (let i = 0; i < 60; i++) {
    const px = hash01(i * 11 + 3) * 512;
    const py = hash01(i * 11 + 4) * 512;
    const r = 10 + hash01(i * 11 + 5) * 40;
    const d = Math.hypot(px - 256, py - 256) / 256;
    if (d > 0.9) continue;
    x.fillStyle = `rgba(70,110,124,${(1 - d) * 0.12})`;
    x.beginPath();
    x.ellipse(px, py, r, r * 0.5, 0, 0, Math.PI * 2);
    x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * A patch of seabed under something that rests on the bottom. The texture
 * fades to nothing at the rim, so the patch has no visible edge: it dissolves
 * into the water in every direction but down.
 */
function seabedPatch(width: number, tint: THREE.Color | number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: floorTexture(),
    transparent: true,
    opacity: 0.85,
    toneMapped: false,
  });
  if (typeof tint === "number") mat.color.setScalar(tint);
  else mat.color.copy(tint);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width), mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** A pool of light on the seabed under the submersible's lamp. */function lampPoolTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(128, 128, 6, 128, 128, 126);
  g.addColorStop(0, "rgba(198,236,245,0.5)");
  g.addColorStop(0.35, "rgba(160,212,228,0.24)");
  g.addColorStop(0.7, "rgba(120,180,200,0.08)");
  g.addColorStop(1, "rgba(120,180,200,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The trench floor: a painted seabed, boulders, and a bathyscaphe above it. */
function trench(): THREE.Group {
  const g = new THREE.Group();

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 70),
    new THREE.MeshBasicMaterial({ map: floorTexture(), transparent: true, toneMapped: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -10;
  g.add(floor);

  // The lamp's pool on the sediment, so the seabed is lit by the sub and not
  // by nothing.
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 12),
    new THREE.MeshBasicMaterial({
      map: lampPoolTexture(),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(1.2, 0.03, -9);
  g.add(pool);

  // Boulders: low-poly, lit by the sub, sitting on the sediment.
  for (let i = 0; i < 16; i++) {
    const r = 0.16 + hash01(i * 7 + 1) * 0.38;
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), lit("#3a5661", { rough: 0.95, flat: true }));
    const z = -8 - hash01(i * 7 + 3) * 12;
    rock.position.set((hash01(i * 7 + 2) - 0.5) * 26, r * 0.18, z);
    rock.rotation.set(hash01(i * 7 + 4) * 3, hash01(i * 7 + 5) * 3, 0);
    rock.scale.y = 0.3 + hash01(i * 7 + 6) * 0.22;
    g.add(rock);
  }

  // Amphipods: the scavengers that actually live at hadal depths. A scatter
  // of pale specks over the sediment is what a trench floor looks like.
  {
    const n = 70;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (hash01(i * 29 + 1) - 0.5) * 16;
      pos[i * 3 + 1] = 0.1 + hash01(i * 29 + 2) * 1.1;
      pos[i * 3 + 2] = -2 - hash01(i * 29 + 3) * 13;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: "#e2f7fb",
      size: 0.15,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      map: radialGlow("rgba(246,255,255,1)", "rgba(214,244,252,0.4)", "rgba(200,240,250,0)"),
    });
    g.add(new THREE.Points(geo, mat));
  }

  // The bathyscaphe: a petrol float over a steel gondola, drawn in profile.
  // (A 3D sphere read as a snowman; the real shape is a float and a ball.)
  const sub = plate(
    600,
    220,
    (x) => {
      // The float: steel grey-blue, dark underneath, one bright top edge.
      fillRound(x, 108, 38, 386, 88, 44, "#8ea9b7");
      fillRound(x, 114, 42, 374, 34, 17, "#b3c9d3");
      fillRound(x, 122, 44, 358, 12, 6, "#dceaf0");
      x.strokeStyle = "rgba(44,74,88,0.4)";
      x.lineWidth = 2;
      for (let rx = 150; rx < 490; rx += 30) {
        x.beginPath();
        x.moveTo(rx, 44);
        x.lineTo(rx, 122);
        x.stroke();
      }
      // Conning tower on top.
      fillRound(x, 250, 10, 92, 34, 8, "#7e9aa8");
      fillRound(x, 262, 13, 68, 8, 4, "#d6e6ed");

      // Struts down to the gondola.
      x.strokeStyle = "#a9c0ca";
      x.lineWidth = 7;
      for (const sx of [268, 392]) {
        x.beginPath();
        x.moveTo(sx, 124);
        x.lineTo(sx + (sx < 330 ? 22 : -22), 152);
        x.stroke();
      }

      // The gondola: a steel ball, dark underneath, with two viewports.
      x.fillStyle = "#b9cdd6";
      x.beginPath();
      x.arc(330, 166, 54, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#7f9aa7";
      x.beginPath();
      x.arc(330, 166, 54, 0.1 * Math.PI, 0.9 * Math.PI);
      x.fill();
      x.fillStyle = "#0a2028";
      x.beginPath();
      x.arc(356, 160, 15, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#c9f2ff";
      x.beginPath();
      x.arc(352, 156, 5, 0, Math.PI * 2);
      x.fill();
      x.strokeStyle = "rgba(238,248,252,0.8)";
      x.lineWidth = 3;
      x.beginPath();
      x.arc(330, 166, 54, 0, Math.PI * 2);
      x.stroke();

      // The lamp and its cone.
      const beam = x.createLinearGradient(404, 0, 590, 0);
      beam.addColorStop(0, "rgba(208,246,255,0.28)");
      beam.addColorStop(1, "rgba(208,246,255,0)");
      x.fillStyle = beam;
      x.beginPath();
      x.moveTo(404, 176);
      x.lineTo(590, 138);
      x.lineTo(590, 214);
      x.closePath();
      x.fill();
      fillRound(x, 392, 168, 20, 16, 5, "#162c34");
      fillRound(x, 408, 172, 7, 9, 3, "#e8fdff");
    },
    0.92,
  );
  sub.scale.setScalar(2.2);
  sub.position.set(0.55, 2.5, -7.6);
  sub.rotation.y = -0.12;
  g.add(sub);
  return g;
}

/**
 * A humpback whale seen from the side, in the distance. In the twilight zone
 * there is still a little light from above, so the whale is not a black shape:
 * its back is a pale grey-blue, its belly near-white, and the light rims its
 * top edge. That contrast — dark above, pale below — is what reads as a whale
 * rather than a fish.
 */
function whalePlate(tint: THREE.Color | number): THREE.Group {
  const g = new THREE.Group();
  const m = plate(
    900,
    240,
    (x) => {
      // Body: a blunt knobbly head on the right, tapering to the tail stock.
      const body = new Path2D();
      body.moveTo(796, 118);
      body.quadraticCurveTo(786, 74, 720, 62);
      body.quadraticCurveTo(560, 46, 400, 70);
      body.quadraticCurveTo(286, 86, 214, 108);
      body.quadraticCurveTo(250, 138, 360, 148);
      body.quadraticCurveTo(520, 162, 680, 150);
      body.quadraticCurveTo(770, 142, 796, 118);
      const fill = x.createLinearGradient(0, 46, 0, 162);
      fill.addColorStop(0, "#7f9aa6");
      fill.addColorStop(0.42, "#5f7d8b");
      fill.addColorStop(0.74, "#93aeb8");
      fill.addColorStop(1, "#c3d5da");
      x.globalAlpha = 0.95;
      x.fillStyle = fill;
      x.fill(body);

      // Flukes: two lobes sweeping up and down off the tail stock.
      x.fillStyle = "#6d8996";
      x.beginPath();
      x.moveTo(222, 106);
      x.quadraticCurveTo(158, 60, 104, 44);
      x.quadraticCurveTo(88, 66, 132, 98);
      x.lineTo(196, 118);
      x.closePath();
      x.fill();
      x.beginPath();
      x.moveTo(222, 118);
      x.quadraticCurveTo(156, 168, 102, 186);
      x.quadraticCurveTo(86, 162, 132, 134);
      x.lineTo(198, 116);
      x.closePath();
      x.fill();

      // The humpback's give-away: a very long pectoral fin, white underneath.
      x.beginPath();
      x.moveTo(566, 138);
      x.quadraticCurveTo(470, 208, 356, 224);
      x.quadraticCurveTo(414, 178, 512, 130);
      x.closePath();
      x.fillStyle = "#b9cdd5";
      x.fill();

      // A small dorsal fin set well back.
      x.fillStyle = "#5f7d8b";
      x.beginPath();
      x.moveTo(392, 74);
      x.quadraticCurveTo(378, 44, 352, 36);
      x.quadraticCurveTo(366, 62, 370, 78);
      x.closePath();
      x.fill();

      // The light from above rims the back; the throat grooves shade the chin.
      x.strokeStyle = "rgba(226,248,255,0.55)";
      x.lineWidth = 3;
      x.beginPath();
      x.moveTo(786, 112);
      x.quadraticCurveTo(760, 72, 712, 63);
      x.quadraticCurveTo(560, 48, 404, 71);
      x.quadraticCurveTo(300, 86, 232, 106);
      x.stroke();
      x.strokeStyle = "rgba(30,58,72,0.35)";
      x.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        x.beginPath();
        x.moveTo(700 + i * 16, 140);
        x.quadraticCurveTo(740 + i * 12, 150, 782 - i * 6, 124 + i * 3);
        x.stroke();
      }

      // A few barnacles, so the flank is not a flat wash.
      for (let i = 0; i < 26; i++) {
        x.fillStyle = `rgba(214,232,238,${0.18 + hash01(i * 7 + 2) * 0.25})`;
        x.beginPath();
        x.arc(300 + hash01(i * 7 + 1) * 400, 82 + hash01(i * 7 + 3) * 40, 1.6 + hash01(i * 7 + 4) * 2.6, 0, Math.PI * 2);
        x.fill();
      }
    },
    tint,
  );
  m.scale.setScalar(3.4);
  g.add(m);
  return g;
}

/**
 * A jellyfish. A jelly has no colour of its own — what you see is light it
 * makes and light passing through it — so it is drawn with unlit, additive
 * materials: a glassy bell, a bright rim, a lit core, and long trailing
 * tentacles. Lit materials made it look like a grey mushroom.
 */
function jelly(core: string, rim: string): THREE.Group {
  const g = new THREE.Group();
  const glass = new THREE.MeshBasicMaterial({
    color: core,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.42, 26, 16, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  bell.scale.y = 0.82;
  g.add(bell);

  // A brighter rim picks out the bell's edge, which is what the eye sees.
  const rimMat = new THREE.MeshBasicMaterial({
    color: rim,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const skirt = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.016, 6, 30), rimMat);
  skirt.rotation.x = Math.PI / 2;
  skirt.position.y = -0.01;
  g.add(skirt);

  // Eight fine tentacles, curving as they trail.
  const strandMat = new THREE.MeshBasicMaterial({ color: rim, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = 0.3;
    const sway = Math.sin(i * 2.3) * 0.1;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * r, -0.02, Math.sin(a) * r),
      new THREE.Vector3(Math.cos(a) * (r + 0.05) + sway, -0.4, Math.sin(a) * (r + 0.05)),
      new THREE.Vector3(Math.cos(a) * (r + 0.01) - sway, -0.82, Math.sin(a) * (r + 0.01)),
      new THREE.Vector3(Math.cos(a) * (r + 0.16) + sway * 2, -1.18, Math.sin(a) * (r + 0.16)),
    ]);
    const tent = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0085, 4, false), strandMat);
    g.add(tent);
  }

  // Four broader oral arms in the middle.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.06, -0.02, Math.sin(a) * 0.06),
      new THREE.Vector3(Math.cos(a) * 0.16, -0.26, Math.sin(a) * 0.16),
      new THREE.Vector3(Math.cos(a) * 0.1, -0.48, Math.sin(a) * 0.1),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.026, 5, false), strandMat));
  }

  // The core: a soft hot centre and a wide halo.
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.9),
    new THREE.MeshBasicMaterial({
      map: radialGlow("rgba(255,232,244,0.4)", "rgba(244,196,224,0.11)", "rgba(244,196,224,0)"),
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  halo.position.set(0, 0.05, 0.02);
  g.add(halo);
  const centre = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 12, 9),
    new THREE.MeshBasicMaterial({ color: "#fff1f7", transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  centre.position.y = 0.06;
  g.add(centre);
  g.userData.bell = bell;
  return g;
}

/**
 * A fish, side on, as a flat silhouette: the shape is the whole point at this
 * size. A cone read as a paper dart; a forked tail and a rounded back read as
 * a fish even when it is only a few pixels long.
 */
function fishGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0.26, 0);
  s.quadraticCurveTo(0.2, 0.075, 0.06, 0.082);
  s.quadraticCurveTo(-0.08, 0.078, -0.15, 0.026);
  s.lineTo(-0.27, 0.095);
  s.quadraticCurveTo(-0.22, 0, -0.27, -0.095);
  s.lineTo(-0.15, -0.026);
  s.quadraticCurveTo(-0.08, -0.078, 0.06, -0.082);
  s.quadraticCurveTo(0.2, -0.075, 0.26, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 8 });
  geo.translate(0, 0, -0.015);
  return geo;
}

function objectFor(
  art: string | undefined,
  mats: { rock: THREE.MeshStandardMaterial },
  tint: THREE.Color | number,
): THREE.Group {
  switch ((art ?? "").toLowerCase()) {
    case "diver":
      return diverPlate(tint);
    case "tower":
    case "building":
      return tower(tint);
    case "ship":
    case "wreck":
      return shipPlate(tint);
    case "mountain":
    case "peak":
      return mountain(mats.rock);
    case "trench":
      return trench();
    default:
      return diverPlate(tint);
  }
}

/** Put the group's origin at the middle of its bounds, so it is placed by its centre. */
function recenter(group: THREE.Group): void {
  const box = new THREE.Box3().setFromObject(group);
  const c = box.getCenter(new THREE.Vector3());
  for (const child of group.children) child.position.sub(c);
}

/**
 * How each reference object is framed. `scale` is chosen for the frame, not
 * for the world: these are markers. `lift` places the centre above the view
 * centre so the object sits in the top half, clear of the captions.
 */
const LAYOUT: Record<string, { scale: number; lift: number; yaw: number; tilt?: number }> = {
  diver: { scale: 1.05, lift: 1.0, yaw: 0.3 },
  tower: { scale: 1, lift: 1.32, yaw: 0.6 },
  ship: { scale: 0.68, lift: 0.82, yaw: 0.5, tilt: -0.13 },
  mountain: { scale: 0.7, lift: 1.5, yaw: 0.22 },
  trench: { scale: 1, lift: -5.0, yaw: 0 },
};

function collectMaterials(group: THREE.Object3D): AnyMat[] {
  const mats: AnyMat[] = [];
  group.traverse((o) => {
    const m = (o as THREE.Mesh).material as AnyMat | undefined;
    if (m && !mats.includes(m)) mats.push(m);
  });
  return mats;
}

/** The camera's eye sits this far above a stop's depth; it looks this far below. */
const CAM_UP = 0.7;
const LOOK_DOWN = 2.2;
/** Where the view centre lands at the object plane (z = -9.5). */
const PLANE_Z = -9.5;
const CENTRE_DY = CAM_UP + 0.95 * (-LOOK_DOWN - CAM_UP);

interface School {
  mesh: THREE.InstancedMesh;
  mat: THREE.MeshBasicMaterial;
  offsets: Float32Array;
  count: number;
  from: number;
  to: number;
  y: number;
  z: number;
  size: number;
  speed: number;
  dir: number;
  phase: number;
  travel: number;
  cx: number;
}

interface Jelly {
  group: THREE.Group;
  mats: THREE.Material[];
  from: number;
  to: number;
  y: number;
  z: number;
  phase: number;
  depth: number;
  size: number;
}

export function buildDepth(duration: number, block: DepthBlock): BuiltDepth {
  const plan = depthPlan(block, duration);
  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2("#0c3444", 0.012);
  scene.fog = fog;
  scene.background = new THREE.Color("#0b2f3f");

  const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.05, 260);

  // ---- light --------------------------------------------------------------
  // Down here the only light comes from above, and from us. A hemisphere
  // gives the water's own blue fill; a dim key from the surface keeps tops
  // readable; and a lamp on the camera is what actually finds the objects —
  // bright in the middle, falling off to black, the way deep footage looks.
  const hemi = new THREE.HemisphereLight("#cdf2ff", "#06222c", 0.95);
  scene.add(hemi);
  const key = new THREE.DirectionalLight("#eafcff", 1.5);
  key.position.set(-5, 9, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight("#79d6ea", 0.7);
  rim.position.set(6, -2, 4);
  scene.add(rim);

  scene.add(camera);
  const lamp = new THREE.SpotLight("#e9fbff", 90, 55, 0.62, 0.85, 1.5);
  lamp.position.set(0, 0.15, 0);
  lamp.target.position.set(0, -0.6, -10);
  camera.add(lamp);
  camera.add(lamp.target);

  // ---- the water around the camera ---------------------------------------
  // A vertical gradient on a plane that follows the camera: lighter above,
  // darker below. It is not a sky (no horizon to flip) — it is the light in
  // the column, and its tint darkens as the camera falls.
  const grad = (() => {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 512;
    const x = c.getContext("2d")!;
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "#2c8fa4");
    g.addColorStop(0.22, "#1f7186");
    g.addColorStop(0.46, "#155a6b");
    g.addColorStop(0.68, "#0d3d4b");
    g.addColorStop(0.86, "#072833");
    g.addColorStop(1, "#03161e");
    x.fillStyle = g;
    x.fillRect(0, 0, 4, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const columnMat = new THREE.MeshBasicMaterial({ map: grad, depthWrite: false, depthTest: false, fog: false, toneMapped: false });
  const column = new THREE.Mesh(new THREE.PlaneGeometry(220, 170), columnMat);
  column.position.set(0, 0, -48);
  column.renderOrder = -2;
  scene.add(column);

  // ---- caustics just under the surface ------------------------------------
  const causticTex = causticTexture();
  causticTex.repeat.set(2, 2);
  const caustics = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 60),
    new THREE.MeshBasicMaterial({ map: causticTex, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
  );
  caustics.position.set(0, 10, -30);
  scene.add(caustics);

  // ---- god rays in the sunlit layer ---------------------------------------
  const rayTex = godRayTexture();
  const rays: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(66 + i * 14, 110),
      new THREE.MeshBasicMaterial({ map: rayTex, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
    );
    m.position.set(i === 0 ? -8 : 10, 24, -26 - i * 5);
    m.rotation.z = i === 0 ? 0.07 : -0.05;
    m.renderOrder = -1;
    scene.add(m);
    rays.push(m);
  }

  // ---- the light overhead ------------------------------------------------
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(64, 18),
    new THREE.MeshBasicMaterial({
      map: radialGlow("rgba(232,252,255,0.95)", "rgba(178,236,250,0.45)", "rgba(150,220,238,0)"),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    }),
  );
  surface.position.set(0, 4, -20);
  scene.add(surface);

  // ---- the boat we came from ---------------------------------------------
  const hullMat = lit("#0a2b36", { rough: 0.9 });
  const hull = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 1.3), hullMat);
  deck.position.y = 0.52;
  hull.add(deck);
  for (const side of [-1, 1]) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 0.8), hullMat);
    plank.rotation.x = side * 0.62;
    plank.position.z = side * 0.38;
    hull.add(plank);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 2.6, 6), hullMat);
  mast.position.set(-0.4, 1.9, 0);
  hull.add(mast);
  hull.position.set(0.8, 1.3, -11);
  hull.scale.setScalar(0.75);
  hull.rotation.y = 0.5;
  scene.add(hull);

  // ---- marine snow --------------------------------------------------------
  // The water is never empty: it is full of drifting organic matter that the
  // lamp catches. This is what makes the frame feel like water rather than
  // blue card.
  const SNOW = 2600;
  const snowGeo = new THREE.BufferGeometry();
  const snowPos = new Float32Array(SNOW * 3);
  const snowSeed = new Float32Array(SNOW);
  for (let i = 0; i < SNOW; i++) {
    snowPos[i * 3] = (hash01(i * 3 + 1) - 0.5) * 34;
    snowPos[i * 3 + 1] = (hash01(i * 3 + 2) - 0.5) * 36;
    snowPos[i * 3 + 2] = -2 - hash01(i * 3 + 3) * 30;
    snowSeed[i] = hash01(i * 3 + 4);
  }
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    color: "#d8f4fb",
    size: 0.075,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    toneMapped: false,
    map: radialGlow("rgba(244,254,255,0.95)", "rgba(214,242,250,0.3)", "rgba(214,242,250,0)"),
  });
  const snow = new THREE.Points(snowGeo, snowMat);
  scene.add(snow);

  // ---- bubbles ------------------------------------------------------------
  // Two systems so they are not all the same size: small fizz everywhere, and
  // bigger, slower bubbles that read as a breath.
  const bubTex = bubbleTexture();
  const bubbleSets = [
    { count: 190, size: 0.085, opacity: 0.62, speed: 1.25, spread: 0.3 },
    { count: 70, size: 0.17, opacity: 0.42, speed: 0.85, spread: 0.12 },
  ].map((cfg, sIdx) => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(cfg.count * 3);
    const seed = new Float32Array(cfg.count);
    for (let i = 0; i < cfg.count; i++) {
      pos[i * 3] = (hash01(sIdx * 977 + i * 5 + 1) - 0.5) * 15;
      pos[i * 3 + 1] = (hash01(sIdx * 977 + i * 5 + 2) - 0.5) * 24;
      pos[i * 3 + 2] = -2.5 - hash01(sIdx * 977 + i * 5 + 3) * 17;
      seed[i] = hash01(sIdx * 977 + i * 5 + 4);
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: bubTex,
      size: cfg.size,
      transparent: true,
      opacity: cfg.opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    const points = new THREE.Points(geo, mat);
    scene.add(points);
    return { geo, mat, pos, seed, cfg };
  });

  // A breath from each diver: a small cluster that rises with the stop.
  const breaths: { points: THREE.Points; mat: THREE.PointsMaterial; geo: THREE.BufferGeometry; base: THREE.Vector3; stop: Stop }[] = [];

  // ---- fish schools -------------------------------------------------------
  // Four schools, one per layer the camera crosses, plus a distant school in
  // each of the upper two so the water has depth rather than one flat wall of
  // fish. Fish stop below ~4 000 m, so none is placed under the Titanic; the
  // midnight school is lanternfish, the last fish that live that deep.
  const fishGeo = fishGeometry();
  const schools: School[] = [
    { depth: 44, count: 150, size: 0.4, speed: 0.5, dir: 1, z: -26, phase: 0.0, from: 2.9, to: 7.4, color: "#eaf7fa", cx: 2.8, travel: 1.3 },
    { depth: 62, count: 70, size: 0.34, speed: -0.32, dir: -1, z: -38, phase: 1.7, from: 2.9, to: 7.4, color: "#c3e0e8", cx: 4.2, travel: 1.6 },
    { depth: 360, count: 110, size: 0.38, speed: -0.42, dir: -1, z: -27, phase: 2.6, from: 7.4, to: 11.4, color: "#d3edf2", cx: 2.2, travel: 1.4 },
    { depth: 900, count: 65, size: 0.34, speed: 0.3, dir: 1, z: -28, phase: 4.1, from: 11.4, to: 15.4, color: "#a9d4dc", cx: -2.0, travel: 1.2 },
    { depth: 3000, count: 38, size: 0.3, speed: -0.22, dir: -1, z: -30, phase: 0.9, from: 15.4, to: 19.4, color: "#8fbcc4", cx: 1.6, travel: 1.0 },
  ].map((cfg, si) => {
    const mat = new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.85, toneMapped: false });
    const mesh = new THREE.InstancedMesh(fishGeo, mat, cfg.count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const offsets = new Float32Array(cfg.count * 4);
    for (let i = 0; i < cfg.count; i++) {
      offsets[i * 4 + 0] = (hash01(si * 313 + i * 7 + 1) - 0.5) * 4.4;
      offsets[i * 4 + 1] = (hash01(si * 313 + i * 7 + 2) - 0.5) * 1.7;
      offsets[i * 4 + 2] = (hash01(si * 313 + i * 7 + 3) - 0.5) * 3.4;
      offsets[i * 4 + 3] = hash01(si * 313 + i * 7 + 4) * Math.PI * 2;
    }
    scene.add(mesh);
    return {
      mesh,
      mat,
      offsets,
      count: cfg.count,
      from: cfg.from,
      to: cfg.to,
      y: -toWorld(cfg.depth) + CENTRE_DY,
      z: cfg.z,
      size: cfg.size,
      speed: cfg.speed,
      dir: cfg.dir,
      phase: cfg.phase,
      travel: cfg.travel,
      cx: cfg.cx,
    };
  });

  // ---- jellyfish (twilight only: they cannot live in the midnight zone) ----
  // Each jelly sits at its own real depth and is only lit while the camera is
  // passing that depth, so it rises into frame, passes, and falls away behind
  // us. That keeps them out of the caption band and honest about where they
  // live.
  const jellies: Jelly[] = [
    { depth: 360, from: 6.8, to: 11.6, z: -12, phase: 0.4 },
    { depth: 640, from: 10.4, to: 14.2, z: -13, phase: 2.1 },
    { depth: 900, from: 12.6, to: 16.2, z: -14, phase: 4.0 },
  ].map((cfg, ji) => {
    const group = jelly(ji === 1 ? "#ff9fcd" : ji === 0 ? "#9fd8ee" : "#c9b6f2", ji === 1 ? "#ffd0e4" : ji === 0 ? "#d6f2ff" : "#e3d6ff");
    group.position.set(ji % 2 === 0 ? 1.7 : -1.9, -toWorld(cfg.depth) + CENTRE_DY + 1.9, cfg.z);
    const size = 0.62 + (ji % 3) * 0.16;
    group.scale.setScalar(size);
    scene.add(group);
    const mats = collectMaterials(group);
    for (const m of mats) m.userData.baseOpacity = m.opacity;
    return { group, mats, from: cfg.from, to: cfg.to, y: group.position.y, z: cfg.z, phase: cfg.phase, depth: cfg.depth, size };
  });

  // ---- the whale (twilight: a beaked whale's record is 2 992 m) -----------
  const whaleGroup = whalePlate(0.95);
  whaleGroup.scale.setScalar(1.0);
  whaleGroup.position.set(-7.2, -toWorld(800) + CENTRE_DY - 1.9, -29);
  whaleGroup.rotation.y = 0.35;
  scene.add(whaleGroup);
  const whaleMat = (whaleGroup.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
  const whaleFrom = 11.6;
  const whaleTo = 15.2;

  // ---- the stops ----------------------------------------------------------
  // Each stop sits in the upper half of the frame (the captions own the
  // bottom), where the camera is looking when it lands.
  const objects: {
    group: THREE.Group;
    stop: Stop;
    mats: AnyMat[];
    scale: number;
    y: number;
    yaw: number;
    tilt: number;
  }[] = [];
  const rockMat = lit("#ffffff", { rough: 0.95, vertexColors: true, flat: true });

  for (const [i, stop] of plan.stops.entries()) {
    const art = (stop.item.art ?? "").toLowerCase();
    const layout = LAYOUT[art] ?? LAYOUT.diver;
    // Drawn plates are unlit, so they are tinted by their own depth: bright
    // near the surface, sunk into the blue further down.
    const tint = depthTint(stop.item.value);
    const group = objectFor(art, { rock: rockMat }, tint);
    if (art !== "trench") recenter(group);
    const y = art === "trench" ? -toWorld(stop.item.value) + layout.lift : -toWorld(stop.item.value) + CENTRE_DY + layout.lift;
    // The editor's per-stop pose moves/scales the plate at the layout step.
    // No pose: the exact frame (x, y, scale) the stage placed before C1.
    const posed = applyPose({ x: i % 2 === 0 ? 0.35 : -0.4, y, scale: layout.scale }, stop.item.pose);
    group.scale.setScalar(posed.scale);
    group.position.set(posed.x, posed.y, PLANE_Z);
    group.rotation.y = layout.yaw;
    group.rotation.z = layout.tilt ?? 0;
    if (art === "trench") group.position.z = -6;
    scene.add(group);
    const mats = collectMaterials(group);
    for (const m of mats) m.userData.baseOpacity = m.opacity;
    objects.push({ group, stop, mats, scale: posed.scale, y: posed.y, yaw: layout.yaw, tilt: layout.tilt ?? 0 });

    // The wreck and the mountain rest on something; without a floor they hang
    // in the water like stickers. The patch sits at their lowest point and
    // fades with them.
    if (art === "ship" || art === "mountain") {
      const box = new THREE.Box3().setFromObject(group);
      const bed = seabedPatch(art === "ship" ? 22 : 40, tint);
      const bedY = box.min.y + 0.02;
      bed.position.set(group.position.x * 0.5, bedY, PLANE_Z - 1);
      scene.add(bed);
      const bedMats = collectMaterials(bed);
      for (const m of bedMats) m.userData.baseOpacity = m.opacity;
      objects.push({ group: bed as unknown as THREE.Group, stop, mats: bedMats, scale: 1, y: bedY, yaw: 0, tilt: 0 });
    }

    // A diver breathes: a handful of bubbles leaving the regulator.
    if (art === "diver") {
      const count = 26;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      const mat = new THREE.PointsMaterial({
        map: bubTex,
        size: 0.1,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      });
      const points = new THREE.Points(geo, mat);
      points.position.set(group.position.x + 0.47 * posed.scale, posed.y, PLANE_Z + 0.2);
      scene.add(points);
      breaths.push({ points, mat, geo, base: points.position.clone(), stop });
    }
  }

  // ---- the camera path ----------------------------------------------------
  const dummy = new THREE.Object3D();
  const update = (t: number) => {
    const depth = plan.depthAt(t);
    const y = -toWorld(depth);

    // A slow drift on x and a small settle at each stop keeps it a camera,
    // not a lift.
    const settle = Math.sin(t * 0.7) * 0.05;
    camera.position.set(Math.sin(t * 0.24) * 0.3, y + CAM_UP + settle, 0);
    camera.lookAt(0.1, y - LOOK_DOWN, -10);

    // The backdrop follows the camera; it never shows a horizon to flip.
    column.position.set(camera.position.x, camera.position.y, -48);

    // Light falls off: the column tints down, fog thickens, shafts fade.
    const light = Math.exp(-depth / 520);
    columnMat.color.setScalar(0.3 + 0.7 * light);
    fog.color.set("#0c3444").lerp(new THREE.Color("#02101a"), 1 - light);
    fog.density = 0.008 + 0.02 * (1 - light);
    (scene.background as THREE.Color).set("#0b2f3f").lerp(new THREE.Color("#010a12"), 1 - light);
    for (const [i, m] of rays.entries()) {
      m.position.set(camera.position.x + (i === 0 ? -8 : 10), camera.position.y + 2, -26 - i * 5);
      m.rotation.z = (i === 0 ? 0.07 : -0.05) + Math.sin(t * 0.18 + i) * 0.012;
      (m.material as THREE.MeshBasicMaterial).opacity = 0.44 * Math.pow(light, 1.25);
    }
    surface.position.set(camera.position.x, camera.position.y + 3.6, -20);
    (surface.material as THREE.MeshBasicMaterial).opacity = 0.9 * Math.exp(-depth / 55) * (0.9 + 0.1 * Math.sin(t * 0.9));

    // Caustics ride just under the surface and drift.
    caustics.position.set(camera.position.x, camera.position.y + 5.5, -30);
    causticTex.offset.set(t * 0.012, t * 0.02);
    (caustics.material as THREE.MeshBasicMaterial).opacity = 0.3 * Math.exp(-depth / 260);

    // The hull stays on the surface and fades out well before the first stop.
    hull.position.y = 1.15 + Math.sin(t * 1.1) * 0.07;
    hull.rotation.z = Math.sin(t * 0.8) * 0.02;
    hullMat.opacity = 0.92 * Math.max(0, 1 - depth / 26);
    hull.visible = hullMat.opacity > 0.02;

    // Marine snow drifts up as the camera falls past it.
    const pos = snowGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < SNOW; i++) {
      let yy = snowPos[i * 3 + 1] + t * (0.35 + snowSeed[i] * 0.6);
      if (yy > 23) yy -= 46;
      pos.setY(i, yy);
    }
    pos.needsUpdate = true;
    snowMat.opacity = 0.3 + 0.42 * light;
    snow.position.set(camera.position.x, camera.position.y, 0);

    // Bubbles rise past the lens; deeper, only the big ones are lit.
    for (const set of bubbleSets) {
      const attr = set.geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < set.cfg.count; i++) {
        const base = set.pos[i * 3 + 1];
        let yy = base + t * set.cfg.speed * (0.7 + set.seed[i] * 0.6);
        const span = 24;
        yy = (((yy + span / 2) % span) + span) % span - span / 2;
        attr.setY(i, yy);
        attr.setX(i, set.pos[i * 3] + Math.sin(t * 1.6 + set.seed[i] * 9) * set.cfg.spread);
      }
      attr.needsUpdate = true;
      set.mat.opacity = set.cfg.opacity * (0.4 + 0.6 * light);
      set.geo.boundingSphere = null;
    }

    // Schools: one lateral pass, fish jittering around their slot.
    for (const s of schools) {
      const live = t > s.from - 0.6 && t < s.to + 0.6;
      s.mesh.visible = live;
      if (!live) continue;
      const fade = seg(t, s.from - 0.6, s.from + 0.8) * (1 - seg(t, s.to - 0.8, s.to + 0.6));
      s.mat.opacity = 0.9 * fade * (0.55 + 0.45 * light);
      // Drift back and forth around the frame centre instead of swimming past
      // it: a school that has already left the shot is a school nobody sees.
      const head = s.cx + Math.sin((t - s.from) * s.speed + s.phase) * s.travel;
      for (let i = 0; i < s.count; i++) {
        const dx = s.offsets[i * 4 + 0];
        const dy = s.offsets[i * 4 + 1];
        const dz = s.offsets[i * 4 + 2];
        const phase = s.offsets[i * 4 + 3];
        const x = head + dx;
        dummy.position.set(x, s.y + dy + Math.sin(t * 1.6 + phase) * 0.09, s.z + dz);
        dummy.rotation.set(Math.sin(t * 1.3 + phase) * 0.1, s.dir > 0 ? 0 : Math.PI, Math.sin(t * 3.4 + phase) * 0.2);
        dummy.scale.setScalar(s.size);
        dummy.updateMatrix();
        s.mesh.setMatrixAt(i, dummy.matrix);
      }
      s.mesh.instanceMatrix.needsUpdate = true;
    }

    // Jellyfish pulse and drift up a little. Each is only lit while the
    // camera is passing its depth, so it enters and leaves the frame instead
    // of hanging over the captions.
    for (const j of jellies) {
      const near = 1 - seg(Math.abs(depth - j.depth), 80, 140);
      const live = t > j.from - 0.7 && t < j.to + 0.7 && near > 0.01;
      j.group.visible = live;
      if (!live) continue;
      const fade = seg(t, j.from - 0.7, j.from + 1.0) * (1 - seg(t, j.to - 1.0, j.to + 0.7)) * near;
      for (const m of j.mats) m.opacity = (m.userData.baseOpacity as number) * fade * (0.55 + 0.45 * light);
      const pulse = Math.sin(t * 1.5 + j.phase);
      j.group.position.y = j.y + Math.sin(t * 0.5 + j.phase) * 0.12;
      j.group.scale.setScalar(j.size * (1 + pulse * 0.06));
      j.group.rotation.y = Math.sin(t * 0.24 + j.phase) * 0.3;
      const bell = j.group.userData.bell as THREE.Mesh | undefined;
      if (bell) bell.scale.y = 0.82 + pulse * 0.1;
    }

    // The whale crosses the beam once, tail beating.
    {
      const live = t > whaleFrom - 1 && t < whaleTo + 1;
      whaleGroup.visible = live;
      if (live) {
        const f = seg(t, whaleFrom, whaleTo);
        whaleGroup.position.x = -7.2 + f * 4.8;
        whaleGroup.position.y = -toWorld(800) + CENTRE_DY - 1.9 + Math.sin(t * 0.6) * 0.25;
        whaleGroup.rotation.y = 0.35 + Math.sin(t * 0.8) * 0.05;
        whaleGroup.rotation.z = Math.sin(t * 1.4) * 0.03;
        const fade = seg(t, whaleFrom - 1, whaleFrom + 0.5) * (1 - seg(t, whaleTo - 0.5, whaleTo + 1));
        whaleMat.opacity = 0.85 * fade;
      }
    }

    // Each stop fades in over the descent and out before the next fall.
    for (const { group, stop, mats, scale, y: baseY, yaw, tilt } of objects) {
      const inT = seg(t, stop.from, stop.from + 1.2);
      const outT = seg(t, stop.to - 0.45, stop.to + 0.15);
      const a = inT * (1 - outT);
      for (const m of mats) m.opacity = (m.userData.baseOpacity as number) * a;
      group.visible = a > 0.01;
      group.position.y = baseY + Math.sin(t * 0.9 + stop.at) * 0.04;
      group.scale.setScalar(scale * (0.96 + 0.04 * ease.out(inT)));
      group.rotation.y = yaw + Math.sin(t * 0.3 + stop.at) * 0.05;
      group.rotation.z = tilt;
    }

    // Bubbles from the diver's regulator: a slow, short column.
    for (const b of breaths) {
      const live = t > b.stop.from + 0.9 && t < b.stop.to;
      b.points.visible = live;
      if (!live) continue;
      const age = t - (b.stop.from + 0.9);
      b.mat.opacity = 0.5 * seg(t, b.stop.from + 0.9, b.stop.from + 1.7) * (1 - seg(t, b.stop.to - 0.4, b.stop.to));
      const attr = b.geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const seed = hash01(i * 31 + 5);
        const life = (((age * 0.55 + seed) % 1) + 1) % 1;
        attr.setXYZ(i, Math.sin(i * 2.1 + age) * 0.08 + life * 0.1, life * 1.5, Math.sin(i * 1.7 + age * 0.8) * 0.06);
      }
      attr.needsUpdate = true;
      (b.geo as THREE.BufferGeometry).computeBoundingSphere?.();
      b.points.position.set(b.base.x + Math.sin(t * 0.9) * 0.05, b.base.y, b.base.z);
    }
  };

  update(0);
  return { scene, camera, update };
}
