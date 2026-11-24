/**
 * The mountain's hero event: rock and ice break off the summit face, tumble
 * into the valley and throw up dust. It runs on its own clock so whichever
 * second a cut lands on, the world is already moving; the only exception is
 * frame zero, which stays exactly as the signed-off opening was.
 *
 * Everything is seeded and keyed off t: two renders of the same film are
 * identical frame for frame.
 */
import * as THREE from "three";
import { radialGlow, rng, seamlessTexture } from "./kit";

export interface Landslide {
  object: THREE.Group;
  update(t: number): void;
  /** 0..1, how hard the lens shakes after an impact at `t`. */
  shakeAt(t: number): number;
}

interface Fall {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  dur: number;
  spin: THREE.Vector3;
  dust: THREE.Sprite;
  trail: THREE.Sprite;
  size: number;
  snow: boolean;
}

/**
 * @param summit world-space crest the debris leaves
 * @param ground height of the valley under a given (x, z)
 * @param cycle seconds between repeats; short enough that every shot sees one
 */
export function makeLandslide(o: {
  summit: { x: number; y: number; z: number };
  ground: (x: number, z: number) => number;
  cycle?: number;
}): Landslide {
  const cycle = o.cycle ?? 4.4;
  const object = new THREE.Group();
  const seed = rng(5519);
  const snowTex = radialGlow("rgba(248,252,255,0.92)", "rgba(226,236,242,0.5)", "rgba(214,228,236,0)");
  const dustTex = radialGlow("rgba(206,212,214,0.85)", "rgba(186,194,200,0.45)", "rgba(174,184,192,0)");
  const rockTex = seamlessTexture({
    base: "#7b7f84",
    tints: ["rgba(220,226,230,0.4)", "rgba(36,40,44,0.42)", "rgba(128,132,138,0.3)"],
    seed: 887,
    speck: 700,
    size: 256,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    map: rockTex,
    color: "#a6aab0",
    roughness: 0.96,
    metalness: 0,
    flatShading: true,
  });
  const iceMat = new THREE.MeshStandardMaterial({
    color: "#dfe9ee",
    roughness: 0.72,
    metalness: 0,
    flatShading: true,
  });

  const falls: Fall[] = [];
  const COUNT = 18;
  for (let i = 0; i < COUNT; i++) {
    const snow = i % 3 === 0;
    const a = -0.9 + (i / (COUNT - 1)) * 1.8;
    const x = o.summit.x + Math.sin(a) * (28 + seed() * 45);
    const z = o.summit.z + 18 + seed() * 46;
    const landX = x + (seed() - 0.35) * 90;
    const landZ = z + 70 + seed() * 110;
    const size = (snow ? 2.6 : 3.4) + seed() * (snow ? 3.4 : 5);
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), snow ? iceMat : rockMat);
    mesh.visible = false;
    object.add(mesh);
    const dust = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: snow ? snowTex : dustTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: true,
      }),
    );
    dust.visible = false;
    object.add(dust);
    const trail = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: snow ? snowTex : dustTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: true,
      }),
    );
    trail.visible = false;
    object.add(trail);
    falls.push({
      mesh,
      from: new THREE.Vector3(x, o.summit.y - seed() * 40, z),
      to: new THREE.Vector3(landX, o.ground(landX, landZ) + size * 0.4, landZ),
      start: (i / COUNT) * cycle + seed() * 0.8,
      dur: 0.95 + seed() * 0.5,
      spin: new THREE.Vector3(seed() * 4, seed() * 4, seed() * 4),
      dust,
      trail,
      size,
      snow,
    });
  }

  const update = (t: number) => {
    // The opening frame is the signed-off one: nothing has started falling yet.
    const fade = Math.min(1, t / 0.45);
    for (const f of falls) {
      const local = ((t - f.start) % cycle + cycle) % cycle;
      const k = local / f.dur;
      if (k >= 0 && k <= 1 && fade > 0) {
        // Gravity: the last third of the drop covers most of the height.
        const g = k * k;
        f.mesh.visible = true;
        f.mesh.position.set(
          f.from.x + (f.to.x - f.from.x) * k,
          f.from.y + (f.to.y - f.from.y) * g,
          f.from.z + (f.to.z - f.from.z) * k,
        );
        f.mesh.rotation.set(f.spin.x * k * 2.4, f.spin.y * k * 2.4, f.spin.z * k * 2.4);
        // A chip of rock drags a small plume behind it: without this the debris
        // reads as dice hung in the air rather than material in motion.
        f.trail.visible = true;
        f.trail.position.copy(f.mesh.position);
        f.trail.position.y -= f.size * 1.6;
        const ts = 16 + 34 * k;
        f.trail.scale.set(ts, ts * 0.8, 1);
        f.trail.material.opacity = 0.32 * (1 - k * 0.5);
      } else {
        f.mesh.visible = false;
        f.trail.visible = false;
      }
      const after = local - f.dur;
      if (after >= 0 && after < 1.15 && fade > 0) {
        const p = after / 1.15;
        f.dust.visible = true;
        f.dust.position.set(f.to.x + 14 * p, f.to.y + 12 + 34 * p, f.to.z - 8 * p);
        const s = (f.snow ? 74 : 52) + p * (f.snow ? 170 : 130);
        f.dust.scale.set(s, s * 0.72, 1);
        f.dust.material.opacity = (f.snow ? 0.65 : 0.5) * (1 - p) ** 1.5;
      } else {
        f.dust.visible = false;
      }
    }
  };

  const shakeAt = (t: number) => {
    let most = 0;
    for (const f of falls) {
      const local = ((t - f.start) % cycle + cycle) % cycle;
      const after = local - f.dur;
      if (after >= 0 && after < 0.45) most = Math.max(most, (1 - after / 0.45) ** 2);
    }
    return most;
  };

  update(0);
  return { object, update, shakeAt };
}
