import * as T from "three";
import { box, tube, rod, v } from "./models.js";

function print(parent, w, h, x, y, z, paint, angle = 0) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = Math.round((1024 * h) / w);
  const ctx = c.getContext("2d");
  paint(ctx, c.width, c.height);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshStandardMaterial({ map: tex, roughness: 0.85 }),
  );
  mesh.position.set(x, y, z);
  mesh.rotation.y = angle;
  parent.add(mesh);
  return mesh;
}

function aisleSign(set, x, z, number, name) {
  const y = 2.85,
    w = 1.45,
    h = 0.44;
  for (const offset of [-0.52, 0.52])
    rod(set, "#4d554e", v(x + offset, y + 0.22, z), v(x + offset, 4.05, z), 0.01);
  box(set, "#243b30", x, y, z, w, h, 0.055);
  print(set, w, h, x, y, z + 0.03, (c, W, H) => {
    c.fillStyle = "#1f3f31";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#e6a05b";
    c.fillRect(28, 30, 110, H - 60);
    c.fillStyle = "#1c3326";
    c.font = "bold 66px Arial";
    c.fillText(number, 46, H * 0.58);
    c.fillStyle = "#fcf5d9";
    c.font = "bold 90px Arial";
    c.fillText(name, 178, H * 0.62, W - 200);
  });
}

function cctvDome(set, x, y, z) {
  tube(set, "#282e2c", x, y, z, 0.14, 0.06, 0.14);
  const dome = new T.Mesh(
    new T.SphereGeometry(0.065, 12, 8),
    new T.MeshStandardMaterial({ color: "#15191a", roughness: 0.15, metalness: 0.4 }),
  );
  dome.position.set(x, y - 0.04, z);
  set.add(dome);
}

export function furnishInterior(set, scene, solid, { extension, bays }) {
  const roof = box(
    scene,
    "#dcd5c5",
    0,
    4.12,
    -extension / 2,
    15.3,
    0.14,
    8.8 + extension,
  );
  roof.castShadow = false;

  // Structural columns along left & right walls
  for (let z = -3.8 - extension; z <= 3.6; z += 3.8) {
    for (const px of [-7.25, 7.25]) {
      box(set, "#b8b3a4", px, 2.02, z, 0.32, 4.04, 0.32);
      solid(px, z, 0.36, 0.36);
    }
  }

  // Exposed HVAC ventilation ducts
  for (const dx of [-3.6, 3.6]) {
    box(set, "#a7b1b5", dx, 3.85, -extension / 2, 0.48, 0.32, 8.2 + extension);
  }

  // Linear LED ceiling light panels
  const ledMat = new T.MeshBasicMaterial({ color: "#fff8e8" });
  for (let z = -3.4 - extension; z <= 3.4; z += 2.2) {
    for (const lx of [-3.15, 0, 3.25]) {
      box(set, "#49524e", lx, 3.98, z, 0.18, 0.05, 1.35);
      const diffuser = new T.Mesh(new T.BoxGeometry(0.14, 0.02, 1.3), ledMat);
      diffuser.position.set(lx, 3.95, z);
      scene.add(diffuser);
    }
  }

  // CCTV cameras at key corners
  cctvDome(set, -6.9, 3.7, 3.9);
  cctvDome(set, 6.9, 3.7, 3.9);
  cctvDome(set, 0, 3.95, -2.5);

  // Hanging department aisle signs
  for (const bay of bays) {
    aisleSign(set, bay.x, bay.z + 0.55, String(bay.number), bay.department.name);
  }
}
