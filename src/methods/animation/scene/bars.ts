/**
 * src/methods/animation/scene/bars.ts — method B's `bars` stage.
 *
 * A real 3D bar chart of the spec's cited values. Written against three.js and
 * the clean-room kit (23-visual-methods.md §13); no factory, lemo or cinematic
 * code. Every pixel is a function of t: bars rise on their own cue, a scanner
 * sweeps the row, the camera drifts in, and the number above each bar is drawn
 * from the same BarsPlan the height comes from. Nothing is animated by a clock.
 */
import * as THREE from "three";
import { barsPlan, barGrowth, isClose, type BarsBlock } from "../bars-plan";
import { ease, gradientTexture, paintTexture, seg } from "./kit";

export interface BuiltBars {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
}

const FOV = 42;
/** Smooth cubic ease-out (the kit exports only linear/inOut/out/in). */
const easeOut = (v: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, v)), 3);

/** A canvas number plate, re-used as a texture. Deterministic, no font load. */
function numberPlate(text: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const x = c.getContext("2d")!;
  x.clearRect(0, 0, c.width, c.height);
  x.fillStyle = "rgba(9,22,30,0.78)";
  x.fillRect(0, 0, c.width, c.height);
  x.strokeStyle = accent;
  x.lineWidth = 6;
  x.strokeRect(3, 3, c.width - 6, c.height - 6);
  x.fillStyle = "#f2ede2";
  // Fit the whole string: shrink the face instead of cutting the label off.
  const safe = text.slice(0, 34);
  let size = 58;
  x.font = `bold ${size}px Arial, sans-serif`;
  while (x.measureText(safe).width > c.width - 36 && size > 20) {
    size -= 2;
    x.font = `bold ${size}px Arial, sans-serif`;
  }
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(safe, c.width / 2, c.height / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Build the whole bar stage for one spec data block. */
export function buildBars(duration: number, block: BarsBlock): BuiltBars {
  const plan = barsPlan(block, duration);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0b2430");
  scene.fog = new THREE.Fog("#0b2430", 26, 60);

  const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.1, 100);
  // The 9:16 frame is narrow: at FOV 42 the view is ~6.7 world units wide at
  // z=15.5, too small for a six-bar row. Pull back so the whole row and the
  // number plates fit with margin on every side.
  camera.position.set(0, 0.9, 22);
  camera.lookAt(0, 0.2, 0);

  // Studio rig: a cool key above, a warm rim from the side, and a soft floor.
  scene.add(new THREE.HemisphereLight("#d8f2ff", "#12323a", 1.15));
  const key = new THREE.DirectionalLight("#fff3d8", 2.0);
  key.position.set(-6, 10, 8);
  scene.add(key);
  const rim = new THREE.DirectionalLight("#5fd0e6", 0.75);
  rim.position.set(7, 3, -4);
  scene.add(rim);

  // A painted backdrop, not a flat colour: the kit's own mottled texture.
  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 26),
    new THREE.MeshBasicMaterial({ map: gradientTexture([[0, "#123a49"], [0.55, "#0e2f3c"], [1, "#081c26"]]) }),
  );
  back.position.set(0, 2, -12);
  scene.add(back);

  // A linear chart is honest but unreadable here: 40 m and 332 m are both a
  // sliver next to 10,935 m, so five of six bars sat in the caption band as
  // flat tiles. Heights use the square root of the value (order preserved,
  // exact numbers on the plates) and the title states the scale.
  const maxH = 3.8;
  const base = -1.3;
  const heightOf = (stop: (typeof plan.stops)[number]) => Math.max(0.35, Math.sqrt(stop.height) * maxH);

  const floorTex = paintTexture({ base: "#14313a", tints: ["#1c4550", "#0e2730", "#25535c"], seed: 91, speck: 700 });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 44),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.94, metalness: 0.02 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, base, 8);
  scene.add(floor);

  const n = Math.max(1, plan.stops.length);
  const pitch = 1.18;
  const rowW = (n - 1) * pitch;
  const accents = ["#f2b544", "#4fc4d8", "#e06d55", "#9dd870", "#b98ce0", "#f28fae"];
  const bars: Array<{ mesh: THREE.Mesh; plate: THREE.Sprite; stop: (typeof plan.stops)[number] }> = [];

  plan.stops.forEach((stop, i) => {
    const x = -rowW / 2 + i * pitch;
    const h = heightOf(stop);
    const colour = accents[i % accents.length]!;
    const mat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.55, metalness: 0.12 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1, 0.92), mat);
    mesh.position.set(x, base + h / 2, 0);
    mesh.scale.y = 0.001; // grows in update()
    scene.add(mesh);

    const plate = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: numberPlate(stop.display, colour), transparent: true, depthTest: false }),
    );
    plate.scale.set(1.5, 0.38, 1);
    plate.position.set(x, base + h + 0.42, 0.1);
    plate.visible = false;
    scene.add(plate);
    bars.push({ mesh, plate, stop });
  });

  // A wide scan column travelling across the row: large-area motion that
  // survives downscaling, and a visual "reading" of the bars.
  // A narrow light bar, not a wide sheet: a broad plane read as a wall at 9:16.
  const scan = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 6.4),
    new THREE.MeshBasicMaterial({ color: "#8ff0ff", transparent: true, opacity: 0.14, depthWrite: false }),
  );
  scan.position.set(-rowW / 2 - 2, -0.2, 1.2);
  scene.add(scan);

  const titleTex = numberPlate(block.title ?? "Data", "#f2b544");
  const title = new THREE.Sprite(new THREE.SpriteMaterial({ map: titleTex, transparent: true, depthTest: false }));
  title.scale.set(3.2, 0.8, 1);
  title.position.set(0, 4.3, 0);
  title.visible = false;
  scene.add(title);

  // The scale note, so the square-root heights are stated on screen rather than
  // implied. Same reveal as the title.
  const scaleTex = numberPlate("square-root scale", "#4fc4d8");
  const scale = new THREE.Sprite(new THREE.SpriteMaterial({ map: scaleTex, transparent: true, depthTest: false }));
  scale.scale.set(1.9, 0.48, 1);
  scale.position.set(0, 3.55, 0);
  scale.visible = false;
  scene.add(scale);

  const update = (t: number) => {
    // Slow camera push across the whole hold.
    const p = Math.min(1, t / Math.max(0.5, duration));
    camera.position.z = 22 - 1.6 * easeOut(p);
    camera.position.x = -0.25 + 0.5 * easeOut(p);
    camera.lookAt(0, 0.2, 0);

    for (let i = 0; i < bars.length; i++) {
      const b = bars[i]!;
      const g = easeOut(barGrowth(t, b.stop));
      const h = heightOf(b.stop);
      b.mesh.scale.y = Math.max(0.001, h * g);
      b.mesh.visible = g > 0.001;
      b.mesh.position.y = base + (h * g) / 2;
      b.plate.visible = t >= b.stop.at - 0.05;
      const pop = seg(t, b.stop.at - 0.05, b.stop.at + 0.3);
      b.plate.position.y = base + h + 0.42 + 0.12 * (1 - easeOut(pop));
    }

    const sweep = ease.inOut(seg(t, 0.4, Math.max(1.2, duration - 0.6)));
    scan.position.x = -rowW / 2 - 2 + sweep * (rowW + 4);
    scan.material.opacity = 0.16 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, p)));

    title.visible = t >= plan.hookEnd - 0.3;
    const tp = seg(t, plan.hookEnd - 0.3, plan.hookEnd + 0.4);
    title.material.opacity = 0.55 + 0.45 * ease.out(tp);
    scale.visible = title.visible;
    scale.material.opacity = title.material.opacity;

    // The close washes the row down and lets the captions own the frame.
    if (isClose(t, plan)) {
      const k = seg(t, plan.closeAt, Math.min(duration, plan.closeAt + 1.1));
      for (const b of bars) {
        const bm = b.mesh.material as THREE.MeshStandardMaterial;
        bm.opacity = 1 - 0.75 * k;
        bm.transparent = k > 0;
        (b.plate.material as THREE.SpriteMaterial).opacity = 1 - k;
      }
    }
  };

  update(0);
  return { scene, camera, update };
}
