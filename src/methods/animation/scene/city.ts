/** A night city: layered towers, independently lit windows and moving traffic. */
import * as THREE from "three";
import { radialGlow, rng, skySphere } from "./kit";

export interface BuiltCityScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (t: number) => void;
}

interface WindowLight {
  color: THREE.Color;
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
 * The near wall that masks the bottom of the city: dark stone with a vertical
 * gradient and faint floor seams, so the caption band reads as a building and
 * not as a flat letterbox.
 */
function nearWallTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#18222e");
  g.addColorStop(0.35, "#111a24");
  g.addColorStop(1, "#080d14");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = rng(4231);
  for (let i = 0; i < 90; i++) {
    const px = r() * w;
    const py = r() * h;
    const rr = 20 + r() * 80;
    const light = r() > 0.5;
    // Draw each tint at the wrapped offsets too, so the 4x repeat has no tile edge.
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const cx = px + ox * w;
        const cy = py + oy * h;
        const tint = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr);
        tint.addColorStop(0, light ? "rgba(52,68,86,0.1)" : "rgba(4,7,11,0.3)");
        tint.addColorStop(1, "rgba(8,12,18,0)");
        ctx.fillStyle = tint;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Faint floor seams, so the wall has scale.
  for (let i = 0; i < 5; i++) {
    const y = h * (0.16 + i * 0.11);
    ctx.fillStyle = i % 2 ? "rgba(74,94,114,0.05)" : "rgba(3,6,10,0.16)";
    ctx.fillRect(0, y, w, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function buildCity(duration: number): BuiltCityScene {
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

  // Streets sit between the towers. The near roof masks the bottom of the city,
  // so neither windows nor moving headlights can enter the caption band.
  scene.add(groundPlane(1300, 900, "#151e2a", -0.2, -430));
  const roadMat = new THREE.MeshBasicMaterial({ color: "#202b38", toneMapped: false });
  const roadLine = new THREE.MeshBasicMaterial({ color: "#535057", toneMapped: false });
  const lanesX: number[] = [];
  for (let x = -240; x <= 240; x += 32) {
    lanesX.push(x);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(6, 520), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(x, 0.02, -405);
    scene.add(road);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 520), roadLine);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(x + 2.6, 0.04, -405);
    scene.add(edge);
  }
  const lanesZ = [-280, -370, -460, -550, -640];
  for (const z of lanesZ) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(620, 7), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.03, z);
    scene.add(road);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(620, 0.22), roadLine);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(0, 0.05, z + 3);
    scene.add(edge);
  }

  // An elevated approach makes the grid legible from this aerial viewpoint;
  // the lower streets remain among the buildings behind it.
  scene.add(groundPlane(1000, 90, "#222f3d", 34, -215));
  for (const z of [-195, -215, -235]) {
    const street = new THREE.Mesh(new THREE.PlaneGeometry(1000, 7), roadMat);
    street.rotation.x = -Math.PI / 2;
    street.position.set(0, 34.05, z);
    scene.add(street);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(1000, 0.25), roadLine);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(0, 34.08, z + 3.1);
    scene.add(edge);
  }
  for (let x = -300; x <= 300; x += 32) {
    const cross = new THREE.Mesh(new THREE.PlaneGeometry(6, 90), roadMat);
    cross.rotation.x = -Math.PI / 2;
    cross.position.set(x, 34.06, -215);
    scene.add(cross);
  }

  // All windows are in one instanced mesh, with an individual seeded colour
  // and a small subset changing state as a pure function of the requested time.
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
  const materials = facadeColors.map((color) =>
    [0, 1, 2, 3].map(
      (row) =>
        new THREE.MeshStandardMaterial({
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

  for (let row = 0; row < 4; row++) {
    const z = -325 - row * 90;
    for (let col = -8; col <= 7; col++) {
      const x = col * 32 + 16 + (rand() - 0.5) * 3;
      const width = 19 + rand() * 7;
      const depth = 28 + rand() * 17;
      const central = Math.exp(-Math.pow((x - 10) / 90, 2));
      const height = 45 + rand() * 55 + central * (30 + rand() * 55) + row * 7;
      const material = materials[Math.floor(rand() * materials.length)][row];
      addBox(x, 0, z, width, height, depth, material);
      // Stepped crowns and occasional aerials break the otherwise repeated roofline.
      if (rand() > 0.46) addBox(x, height, z, width * 0.65, 4 + rand() * 7, depth * 0.68, roofMat[row]);
      if (rand() > 0.84) addBox(x + width * 0.15, height + 6, z, 0.55, 11 + rand() * 12, 0.55, roofMat[row]);
      const cols = Math.floor(width / 3.8);
      const floors = Math.floor((height - 8) / 5);
      for (let floor = 0; floor < floors; floor++) {
        for (let c = 0; c < cols; c++) {
          if (rand() < 0.38) continue;
          matrix.position.set(x - width / 2 + (c + 0.5) * width / cols, 5 + floor * 5, z + depth / 2 + 0.06);
          matrix.scale.set(1.65, 2.3, 1);
          matrix.updateMatrix();
          transforms.push(matrix.matrix.clone());
          windows.push({
            color: new THREE.Color(litColors[Math.floor(rand() * litColors.length)]).multiplyScalar(0.55 + rand() * 0.45),
            phase: rand() * Math.PI * 2,
            speed: 0.35 + rand() * 0.45,
            switches: rand() < 0.24,
          });
        }
      }
    }
  }
  const windowMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }),
    windows.length,
  );
  transforms.forEach((transform, i) => windowMesh.setMatrixAt(i, transform));
  windowMesh.instanceMatrix.needsUpdate = true;
  scene.add(windowMesh);

  const traffic: Traffic[] = [];
  const texture = streakTexture();
  const streakMats = ["#ffe1a6", "#f6d5aa", "#ff7668"].map((color) => new THREE.MeshBasicMaterial({
    color, map: texture, transparent: true, depthWrite: false, toneMapped: false,
  }));
  for (let i = 0; i < 95; i++) {
    const axis = i % 2 === 0 ? "x" : "z";
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8 + rand() * 13, 0.65 + rand() * 0.5), streakMats[i % 3]);
    mesh.rotation.x = -Math.PI / 2;
    if (axis === "z") mesh.rotation.z = Math.PI / 2;
    if (axis === "x") mesh.position.set(0, 0.16, lanesZ[i % lanesZ.length] + (i % 3 - 1));
    else mesh.position.set(lanesX[i % lanesX.length] + (i % 3 - 1), 0.17, 0);
    scene.add(mesh);
    traffic.push({ mesh, axis, start: axis === "x" ? -300 : -650, span: axis === "x" ? 600 : 460,
      offset: rand(), speed: (10 + rand() * 18) * (i % 3 === 0 ? -1 : 1) });
  }
  for (let i = 0; i < 55; i++) {
    const axis = i % 3 === 0 ? "z" : "x";
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(18 + rand() * 18, 1.4), streakMats[i % 3]);
    mesh.rotation.x = -Math.PI / 2;
    if (axis === "z") {
      mesh.rotation.z = Math.PI / 2;
      mesh.position.set(-288 + (i % 19) * 32, 34.2, 0);
    } else {
      mesh.position.set(0, 34.2, [-195, -215, -235][i % 3] + (i % 2 ? 1 : -1));
    }
    scene.add(mesh);
    traffic.push({ mesh, axis, start: axis === "x" ? -300 : -255, span: axis === "x" ? 600 : 80,
      offset: rand(), speed: (12 + rand() * 15) * (i % 2 ? -1 : 1) });
  }

  // A near building masks the bottom of the city, so neither windows nor
  // moving headlights can enter the caption band. Its stone is textured and
  // dark; the parapet catches a little of the city's light.
  const wallTex = nearWallTexture();
  wallTex.repeat.set(4, 1);
  const roof = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 400),
    new THREE.MeshBasicMaterial({ map: wallTex, toneMapped: false }),
  );
  roof.position.set(0, -160, -130); // upper edge y=40
  scene.add(roof);
  const parapet = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1.2),
    new THREE.MeshBasicMaterial({ color: "#2c3b4c", toneMapped: false }),
  );
  parapet.position.set(0, 40, -129.9);
  scene.add(parapet);

  const color = new THREE.Color();
  const update = (t: number) => {
    const p = duration > 0 ? Math.max(0, Math.min(1, t / duration)) : 0;
    // Forward aerial movement plus a separate pan of the camera's aim.
    camera.position.set(-8 + p * 12, 100 + Math.sin(p * Math.PI) * 3, 170 - p * 45);
    camera.lookAt(-12 + p * 28, 40, -300);
    for (let i = 0; i < windows.length; i++) {
      const w = windows[i];
      const on = !w.switches || Math.sin(t * w.speed + w.phase) > 0;
      color.copy(w.color).multiplyScalar(on ? 1 : 0.07);
      windowMesh.setColorAt(i, color);
    }
    if (windowMesh.instanceColor) windowMesh.instanceColor.needsUpdate = true;
    for (const car of traffic) {
      const u = ((car.offset + t * car.speed / car.span) % 1 + 1) % 1;
      car.mesh.position[car.axis] = car.start + u * car.span;
    }
  };
  update(0);
  return { scene, camera, update };
}
