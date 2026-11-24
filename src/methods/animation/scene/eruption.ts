/**
 * The two parts of an eruption that are not the fountain: the column of ash
 * that leaves the lake, and the rock that comes off the wall and lands in it.
 *
 * Both are loops rather than one-shot animations, because a shot can start at
 * any point in the film: whichever second the editor cuts to, something must
 * already be happening. Everything is keyed off `t` with fixed seeds, so two
 * renders of the same film are identical frame for frame.
 */
import * as THREE from "three";
import { clamp01, radialGlow, rng } from "./kit";

export interface AshColumn {
  object: THREE.Group;
  /** `heat` 0..1 swells the column when the melt surges. */
  update(t: number, heat?: number): void;
}

/** A soft, grainy blob: the silhouette of one parcel of ash. */
function ashPuff(seed: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d")!;
  const r = rng(seed);
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  // Pale: the material's colour and opacity decide how dark the ash is. A dark
  // texture multiplied by a dark colour and an opacity left nothing visible.
  g.addColorStop(0, "rgba(236,226,216,0.9)");
  g.addColorStop(0.45, "rgba(214,202,192,0.55)");
  g.addColorStop(1, "rgba(190,178,170,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  // Ragged edges: without them the puffs read as clean circles.
  x.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 22; i++) {
    const a = r() * Math.PI * 2;
    const rad = size * (0.34 + r() * 0.22);
    const br = 8 + r() * 22;
    const px = size / 2 + Math.cos(a) * rad;
    const py = size / 2 + Math.sin(a) * rad;
    const hole = x.createRadialGradient(px, py, 0, px, py, br);
    hole.addColorStop(0, "rgba(0,0,0,0.85)");
    hole.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = hole;
    x.beginPath();
    x.arc(px, py, br, 0, Math.PI * 2);
    x.fill();
  }
  x.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * A column of ash leaving the melt: parcels rise, drift with the heat, and
 * spread as they cool. They loop on staggered phases so the column is never
 * empty, and each one fades in and out rather than popping.
 */
export function makeAshColumn(o: { centre: { x: number; z: number }; ceiling: number }): AshColumn {
  const object = new THREE.Group();
  const COUNT = 22;
  const seed = rng(4409);
  const tex = ashPuff(313);
  const parcels: {
    sprite: THREE.Sprite;
    phase: number;
    speed: number;
    angle: number;
    spin: number;
    size: number;
    drift: number;
  }[] = [];
  for (let i = 0; i < COUNT; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
        map: tex,
        color: "#ffffff",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: true,
      }),
    );
    object.add(sprite);
    parcels.push({
      sprite,
      phase: seed(),
      speed: 0.055 + seed() * 0.03,
      angle: seed() * Math.PI * 2,
      spin: (seed() - 0.5) * 0.7,
      size: 20 + seed() * 26,
      drift: 0.55 + seed() * 0.9,
    });
  }

  const update = (t: number, heat = 0) => {
    for (const p of parcels) {
      // Each parcel takes ~1/0.055 s to climb the chamber, then starts again.
      const age = (t * p.speed + p.phase) % 1;
      const rise = age * (o.ceiling * 0.78);
      const spread = 0.35 + age * 1.15;
      const a = p.angle + t * 0.06 * p.spin;
      p.sprite.position.set(
        o.centre.x + Math.cos(a) * (8 + age * 26) + age * 26 * p.drift,
        18 + rise,
        o.centre.z + Math.sin(a) * (8 + age * 22) - age * 14 * p.drift,
      );
      const s = p.size * spread * (1 + heat * 0.22);
      p.sprite.scale.set(s, s * 0.9, 1);
      // Lit from below by the melt, cooling as it climbs: a column of one flat
      // grey read as a fog bank hanging in the dark.
      const warm = Math.max(0, 1 - age / 0.32);
      p.sprite.material.color.setRGB(0.22 + 0.44 * warm, 0.19 + 0.32 * warm, 0.17 + 0.18 * warm);
      // Fade in over the first tenth, out over the last third.
      const fade = Math.min(1, age / 0.12) * (1 - clamp01((age - 0.55) / 0.45));
      p.sprite.material.opacity = (0.24 + heat * 0.1) * fade;
    }
  };
  update(0);
  return { object, update };
}

export interface Rockfall {
  object: THREE.Group;
  update(t: number): void;
  /** 0..1, how hard the picture should shake from an impact at `t`. */
  shakeAt(t: number): number;
}

interface Fall {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  dur: number;
  spin: THREE.Vector3;
  puff: THREE.Sprite;
  dust: THREE.Sprite;
}

/**
 * Slabs break off the far wall and fall into the melt. A slab accelerates,
 * tumbles, and lands with a dust burst and a ring of spatter; the schedule
 * repeats every `cycle` seconds, offset per slab, so a cut always lands on one.
 */
export function makeRockfall(o: {
  centre: { x: number; z: number };
  radius: number;
  cycle?: number;
  /** Rock colours, shared with the stage's walls. */
  material?: THREE.Material;
}): Rockfall {
  const object = new THREE.Group();
  const cycle = o.cycle ?? 5.6;
  const seed = rng(7717);
  const mat =
    o.material ??
    new THREE.MeshStandardMaterial({ color: "#3a2c24", roughness: 0.95, metalness: 0.02, flatShading: true });
  const soft = radialGlow("rgba(120,96,84,0.5)", "rgba(88,70,62,0.26)", "rgba(60,48,44,0)");
  const falls: Fall[] = [];
  const COUNT = 6;
  for (let i = 0; i < COUNT; i++) {
    const a = -1.15 + (i / (COUNT - 1)) * 2.3; // across the far wall
    const r = o.radius * (0.15 + seed() * 0.5);
    const from = new THREE.Vector3(
      o.centre.x + Math.sin(a) * (o.radius * 1.5),
      128 + seed() * 74,
      o.centre.z - Math.cos(a) * (o.radius * 1.5),
    );
    const to = new THREE.Vector3(o.centre.x + Math.sin(a) * r, 4, o.centre.z - Math.cos(a) * r * 0.7);
    const size = 4.4 + seed() * 5.2;
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), mat);
    mesh.castShadow = true;
    mesh.visible = false;
    object.add(mesh);
    const puff = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: soft,
        color: "#8a7364",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    puff.visible = false;
    object.add(puff);
    const dust = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: ashPuff(900 + i),
        color: "#4a3a32",
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    dust.visible = false;
    object.add(dust);
    falls.push({
      mesh,
      from,
      to,
      start: (i / COUNT) * cycle + seed() * 0.6,
      dur: 0.95 + seed() * 0.45,
      spin: new THREE.Vector3(seed() * 3, seed() * 3, seed() * 3),
      puff,
      dust,
    });
  }

  const update = (t: number) => {
    for (const f of falls) {
      // The slab's own progress inside the current cycle.
      const local = ((t - f.start) % cycle + cycle) % cycle;
      const k = local / f.dur;
      if (k >= 0 && k <= 1) {
        // Gravity: the last third of the fall covers most of the height.
        const g = k * k;
        f.mesh.visible = true;
        f.mesh.position.set(
          f.from.x + (f.to.x - f.from.x) * k,
          f.from.y + (f.to.y - f.from.y) * g,
          f.from.z + (f.to.z - f.from.z) * k,
        );
        f.mesh.rotation.set(f.spin.x * k * 2.2, f.spin.y * k * 2.2, f.spin.z * k * 2.2);
      } else {
        f.mesh.visible = false;
      }
      // The splash and dust live for 0.9 s after the landing.
      const after = local - f.dur;
      if (after >= 0 && after < 0.9) {
        const k2 = after / 0.9;
        f.puff.visible = true;
        f.puff.position.set(f.to.x, 8, f.to.z);
        const s = 40 + k2 * 150;
        f.puff.scale.set(s, s * 0.62, 1);
        f.puff.material.opacity = 0.62 * (1 - k2) ** 1.6;
        f.dust.visible = true;
        f.dust.position.set(f.to.x + 8 * k2, 18 + 56 * k2, f.to.z - 6 * k2);
        f.dust.scale.set(58 + k2 * 110, 48 + k2 * 90, 1);
        f.dust.material.opacity = 0.4 * (1 - k2);
      } else {
        f.puff.visible = false;
        f.dust.visible = false;
      }
    }
  };

  const shakeAt = (t: number) => {
    let most = 0;
    for (const f of falls) {
      const local = ((t - f.start) % cycle + cycle) % cycle;
      const after = local - f.dur;
      if (after >= 0 && after < 0.5) most = Math.max(most, (1 - after / 0.5) ** 2);
    }
    return most;
  };

  update(0);
  return { object, update, shakeAt };
}
