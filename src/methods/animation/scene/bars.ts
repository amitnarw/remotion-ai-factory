/**
 * src/methods/animation/scene/bars.ts — method B's `bars` stage.
 *
 * An editorial chart, not a 3D demo. Six cited numbers, one per row: a small
 * label, a bar on a shared square-root scale, and the exact value printed at
 * the end of the bar. No plates, no borders, no scan beam — the frame stays
 * quiet so the cited numbers and the caption can both be read at phone size.
 *
 * Every pixel is a function of t: a row arrives on its cue from barsPlan, its
 * bar grows once, and its value appears when the bar lands. Nothing is
 * animated by a clock.
 */
import * as THREE from "three";
import { barsPlan, barGrowth, isClose, type BarsBlock } from "../bars-plan";
import { gradientTexture, seg } from "./kit";

export interface BuiltBars {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
}

const FOV = 30;
/** World height of the frame at z = 0; width follows the 9:16 aspect. */
const FRAME_H = 10;
const CAM_Z = FRAME_H / 2 / Math.tan((FOV * Math.PI) / 360);
/** Half the 9:16 frame width at z = 0. */
const HALF_W = (FRAME_H / 2) * (9 / 16);

const BAR_START = -2.55;
const MAX_LEN = 4.15;
const BAR_H = 0.18;
const ROW_TOP = 3.42;
const ROW_PITCH = 0.82;

const INK = "#f2ede2";
const LABEL = "#c9dde2";
const MUTED = "#7fa8b4";
const ACCENT = "#f2b544";

const easeOut = (v: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, v)), 3);

/**
 * A transparent text plane. The shadow does the contrast work a plate used to
 * do; there is no fill and no stroke, so a number never looks like a button.
 */
function textPlane(
  text: string,
  o: { height: number; color: string; weight?: number; family?: string; align?: "left" | "right" | "center" },
): THREE.Mesh {
  const px = 96;
  const pad = 16;
  const font = `${o.weight ?? 500} ${px}px ${o.family ?? "Arial, Helvetica, sans-serif"}`;
  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = font;
  const width = Math.ceil(measure.measureText(text).width) + pad * 2;
  const height = Math.ceil(px * 1.5);

  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const x = c.getContext("2d")!;
  x.font = font;
  x.textBaseline = "middle";
  x.textAlign = "left";
  x.shadowColor = "rgba(0, 0, 0, 0.6)";
  x.shadowBlur = 14;
  x.shadowOffsetY = 4;
  x.fillStyle = o.color;
  x.fillText(text, pad, height / 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const h = o.height;
  const w = (h * c.width) / c.height;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.userData.w = w;
  if (o.align === "right") mesh.userData.anchorRight = true;
  if (o.align === "center") mesh.userData.anchorCenter = true;
  return mesh;
}

function placeText(mesh: THREE.Mesh, x: number, y: number, z = 0.03) {
  const w = mesh.userData.w as number;
  const off = mesh.userData.anchorRight ? -w / 2 : mesh.userData.anchorCenter ? 0 : w / 2;
  mesh.position.set(x + off, y, z);
}

/** Build the whole bar stage for one spec data block. */
export function buildBars(duration: number, block: BarsBlock): BuiltBars {
  const plan = barsPlan(block, duration);
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.1, 100);
  camera.position.set(0, 0, CAM_Z);
  camera.lookAt(0, 0, 0);

  // One clean field, a touch lighter at the top so the frame has air.
  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(HALF_W * 2 + 4, FRAME_H + 4),
    new THREE.MeshBasicMaterial({
      map: gradientTexture([
        [0, "#123a49"],
        [0.55, "#0d2c38"],
        [1, "#071a23"],
      ]),
      toneMapped: false,
    }),
  );
  back.position.set(0, 0, -2);
  scene.add(back);

  // A quiet axis at the bar start, and the title block.
  const axisTop = ROW_TOP + 0.36;
  const axisBottom = ROW_TOP - ROW_PITCH * (plan.stops.length - 1) - 0.32;
  const axis = new THREE.Mesh(
    new THREE.PlaneGeometry(0.012, axisTop - axisBottom),
    new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.16, toneMapped: false }),
  );
  axis.position.set(BAR_START - 0.07, (axisTop + axisBottom) / 2, 0.01);
  scene.add(axis);

  const kicker = textPlane("CITED VALUES", { height: 0.14, color: MUTED, weight: 700 });
  placeText(kicker, BAR_START, 4.56);
  scene.add(kicker);

  const title = textPlane(block.title ?? "A number compared", { height: 0.36, color: INK, weight: 700 });
  placeText(title, BAR_START, 4.16);
  scene.add(title);

  const note = textPlane("square-root scale", { height: 0.13, color: MUTED, weight: 500 });
  placeText(note, BAR_START, 3.86);
  scene.add(note);

  // The citation, small, at the quiet bottom-left of the frame.
  const source = block.source
    ? textPlane(`Source: ${block.source}`, { height: 0.115, color: MUTED, weight: 400 })
    : null;
  if (source) {
    placeText(source, BAR_START, -4.45);
    scene.add(source);
  }

  const rows: Array<{
    stop: (typeof plan.stops)[number];
    label: THREE.Mesh;
    value: THREE.Mesh;
    fill: THREE.Mesh;
    track: THREE.Mesh;
  }> = [];

  plan.stops.forEach((stop, i) => {
    const y = ROW_TOP - i * ROW_PITCH;
    const len = Math.max(0.18, Math.sqrt(stop.height) * MAX_LEN);

    const track = new THREE.Mesh(
      new THREE.PlaneGeometry(MAX_LEN, BAR_H),
      new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.07, depthWrite: false, toneMapped: false }),
    );
    track.position.set(BAR_START + MAX_LEN / 2, y, 0);
    scene.add(track);

    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(1, BAR_H),
      new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }),
    );
    fill.position.set(BAR_START, y, 0.005);
    scene.add(fill);

    const label = textPlane(stop.item.label, { height: 0.15, color: LABEL, weight: 500 });
    placeText(label, BAR_START, y + 0.21);
    scene.add(label);

    const value = textPlane(stop.display, { height: 0.2, color: INK, weight: 700 });
    placeText(value, BAR_START + len + 0.12, y);
    scene.add(value);

    rows.push({ stop, label, value, fill, track });
  });

  const setOpacity = (mesh: THREE.Mesh, v: number) => {
    (mesh.material as THREE.MeshBasicMaterial).opacity = v;
  };

  const update = (t: number) => {
    // A very slow push, so the chart is not a still image.
    const p = duration > 0 ? Math.min(1, t / duration) : 0;
    camera.position.z = CAM_Z - 0.35 * easeOut(p);
    camera.position.x = 0.04 * (easeOut(p) - 0.5);
    camera.lookAt(0, 0, 0);

    const titleIn = seg(t, plan.hookEnd - 0.4, plan.hookEnd + 0.2);
    setOpacity(kicker, 0.55 * titleIn);
    setOpacity(title, titleIn);
    setOpacity(note, 0.75 * titleIn);

    const dim = isClose(t, plan) ? 0.55 : 1;

    for (const row of rows) {
      const g = easeOut(barGrowth(t, row.stop));
      const landed = t >= row.stop.at;
      const len = Math.max(0.18, Math.sqrt(row.stop.height) * MAX_LEN);
      const w = Math.max(0.001, len * g);
      row.fill.scale.x = w;
      row.fill.position.x = BAR_START + w / 2;

      const labelIn = seg(t, row.stop.from - 0.35, row.stop.from + 0.1);
      setOpacity(row.label, labelIn * dim);
      row.label.visible = labelIn > 0.001;
      setOpacity(row.fill, (landed ? 1 : 0.55 + 0.35 * g) * dim);
      setOpacity(row.track, 0.07 * labelIn);

      const valueIn = seg(t, row.stop.at - 0.02, row.stop.at + 0.22);
      setOpacity(row.value, valueIn * dim);
      row.value.visible = valueIn > 0.001;
    }
  };

  update(0);
  return { scene, camera, update };
}
