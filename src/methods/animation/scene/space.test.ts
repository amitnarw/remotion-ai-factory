import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { SURFACE_LOOKS, spaceRig } from "./space";

const DURATION = 14;
const TIMES = [0, 1.2, 3, 6.5, 9, 12.5, 14];

/** Where a sphere lands in a 9:16 frame: centre and radius as fractions of the frame. */
function project(t: number, centre: (rig: ReturnType<typeof spaceRig>) => THREE.Vector3, radius: number) {
  const rig = spaceRig(t, DURATION);
  const cam = new THREE.PerspectiveCamera(36, 9 / 16, 1, 3000);
  cam.position.copy(rig.camera);
  cam.lookAt(rig.target);
  cam.updateMatrixWorld(true);
  const c = centre(rig);
  const p = c.clone().project(cam);
  const dist = c.distanceTo(rig.camera);
  const r = Math.tan(Math.asin(radius / dist)) / Math.tan((36 / 2) * (Math.PI / 180));
  return { x: p.x, top: (1 - p.y) / 2, h: r / 2, w: r / (16 / 9) };
}

test("the planet stays in the upper two thirds and the moon stays in frame, all film long", () => {
  for (const t of TIMES) {
    const planet = project(t, (r) => r.planet, 8);
    assert.ok(planet.top + planet.h < 0.58, `planet bottom at ${planet.top + planet.h} (t=${t})`);
    assert.ok(planet.x - planet.w * 2 > -1.05 && planet.x + planet.w * 2 < 1, `planet clipped sideways (t=${t})`);
    const moon = project(t, (r) => r.moon, 2.9);
    assert.ok(moon.top + moon.h < 0.5, `moon reaches the caption band (t=${t})`);
    assert.ok(moon.x + moon.w * 2 < 1, `moon clipped at the right edge (t=${t})`);
  }
});

test("the stage moves: the camera orbits and pushes, the moon drifts, the sun swings", () => {
  const a = spaceRig(0, DURATION);
  const b = spaceRig(DURATION, DURATION);
  assert.ok(a.camera.distanceTo(b.camera) > 20, "orbit");
  assert.ok(a.camera.length() - b.camera.length() > 10, "push");
  assert.ok(a.moon.distanceTo(b.moon) > 1, "moon drift");
  assert.ok(a.sun.angleTo(b.sun) > 0.2, "terminator shift");
});

test("the rig is a pure function of t", () => {
  const a = spaceRig(5.25, DURATION);
  const b = spaceRig(5.25, DURATION);
  assert.deepEqual(a.camera.toArray(), b.camera.toArray());
  assert.deepEqual(a.moon.toArray(), b.moon.toArray());
});

test("the sun lights the planet from the side: a lit limb and a shadow side both face the camera", () => {
  for (const t of TIMES) {
    const rig = spaceRig(t, DURATION);
    const phase = rig.sun.angleTo(rig.camera.clone().normalize());
    assert.ok(phase > 0.6 && phase < 2.2, `phase ${phase} at t=${t}`);
  }
});

test("the rock shader hook finds the line it replaces", () => {
  assert.ok(THREE.ShaderChunk.lights_physical_pars_fragment.includes("vec3 irradiance = dotNL * directLight.color;"));
});

test("every surface look is a pair of colours the relief can be painted in", () => {
  for (const look of Object.values(SURFACE_LOOKS)) {
    assert.ok(look.plains > 0 && look.plains < 1);
    for (let c = 0; c < 3; c++) assert.ok(look.light[c] > look.dark[c] * 0.9);
  }
});
