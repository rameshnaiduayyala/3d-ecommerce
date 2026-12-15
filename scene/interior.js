import { glazedBay } from "./walls.js";
import * as T from "three";
import { box, ball, tube, rod, v, group, label } from "./models.js";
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
    new T.MeshStandardMaterial({ map: tex, roughness: 0.89 }),
  );
  mesh.position.set(x, y, z);
  mesh.rotation.y = angle;
  parent.add(mesh);
  return mesh;
}
function producePoster(set, x, y, z, w, h, angle) {
  print(
    set,
    w,
    h,
    x,
    y,
    z,
    (c, W, H) => {
      c.fillStyle = "#eee9cc";
      c.fillRect(0, 0, W, H);
      c.fillStyle = "#224734";
      c.font = "bold 34px Arial";
      c.fillText("M A R K E T   L A N E", 55, 72);
      c.font = "italic bold 188px Georgia";
      c.fillText("Farm", 45, H * 0.33);
      c.fillText("fresh.", 45, H * 0.52);
      const fruit = (x, y, r) => {
        c.fillStyle = "#dc5632";
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.fill();
        c.fillStyle = "#b63d29";
        c.beginPath();
        c.ellipse(x + r * 0.45, y + r * 0.32, r * 0.3, r * 0.52, 0.36, 0, 7);
        c.fill();
        c.fillStyle = "#355b39";
        for (let j = 0; j < 5; j++) {
          let a = j * 1.25;
          c.save();
          c.translate(x, y - r * 0.74);
          c.rotate(a);
          c.beginPath();
          c.ellipse(0, -r * 0.2, r * 0.085, r * 0.27, 0, 0, 7);
          c.fill();
          c.restore();
        }
      };
      fruit(W * 0.73, H * 0.69, W * 0.247);
      fruit(W * 0.34, H * 0.79, W * 0.235);
    },
    angle,
  );
}
function pendant(set, x, z) {
  rod(set, "#413e35", v(x, 3.77, z), v(x, 3.04, z), 0.013);
  tube(set, "#313e35", x, 3.04, z, 0.095, 0.14, 0.095);
  const hood = new T.Mesh(
    new T.ConeGeometry(0.23, 0.18, 32),
    new T.MeshStandardMaterial({ color: "#31513f", roughness: 0.45 }),
  );
  hood.position.set(x, 2.91, z);
  set.add(hood);
  const diffuser = new T.Mesh(
    new T.CylinderGeometry(0.205, 0.205, 0.015, 32),
    new T.MeshBasicMaterial({ color: "#fff1c8" }),
  );
  diffuser.position.set(x, 2.817, z);
  set.add(diffuser);
}
function aisleSign(set, x, z, number, name) {
  const y = 2.63,
    w = 1.3,
    h = 0.42;
  for (const offset of [-0.48, 0.48])
    rod(
      set,
      "#514c3d",
      v(x + offset, y + 0.2, z),
      v(x + offset, 3.73, z),
      0.009,
    );
  box(set, "#334735", x, y, z, w, h, 0.052);
  print(set, w, h, x, y, z + 0.028, (c, W, H) => {
    c.fillStyle = "#244639";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#e6a05b";
    c.fillRect(28, 30, 105, H - 60);
    c.fillStyle = "#283e2e";
    c.font = "bold 65px Arial";
    c.fillText(number, 41, H * 0.58);
    c.fillStyle = "#fcf5d9";
    c.font = "bold 94px Arial";
    c.fillText(name, 172, H * 0.62, W - 195);
  });
}
export function furnishInterior(set, scene, { extension, bays }) {
  const roof = box(
    scene,
    "#d5ccb9",
    0,
    3.79,
    -extension / 2,
    12.38,
    0.12,
    8.36 + extension,
  );
  roof.castShadow = false;
  for (let z = -3.9 - extension; z < 4.15; z += 1.34) {
    box(set, "#a5896c", 0, 3.68, z, 12.16, 0.14, 0.12);
    box(set, "#c7b299", 0, 3.59, z, 12.18, 0.045, 0.15);
  }
  for (const x of [-4.55, -0.53, 4.65])
    for (let z = 1.45; z >= -2.5 - extension; z -= 3.85) pendant(set, x, z);
  for (const x of [-2.5, 2.45]) {
    box(set, "#ded6c3", x, 3.57, -0.45, 0.13, 0.07, 5.7);
    box(set, "#fff6d6", x, 3.52, -0.45, 0.085, 0.03, 5.65);
  }
  for (const [x, z, w, a] of [
    [-2.79, 4.08, 6.4, 0],
    [4.82, 4.08, 2.35, 0],
  ])
    glazedBay(set, x, z, w, a);
  box(set, "#c7bda4", 1.9, 3.21, 4.1, 3.12, 1.1, 0.14);
  for (let z = 2.04; z > -4 - extension; z -= 4)
    glazedBay(set, 6.04, z, 4.06, Math.PI / 2);
  producePoster(set, -4.62, 2.16, -3.93 - extension, 2.27, 2.15, 0);
  for (const bay of bays)
    aisleSign(
      set,
      bay.x,
      bay.z + 0.33,
      String(bay.number).padStart(2, "0"),
      bay.department.name,
    );
  // The landscape stays visible through the windows when the shopper turns around.
  box(set, "#b9b59e", 0, -0.6, 0, 95, 0.12, 95);
  for (let i = 0; i < 14; i++) {
    const t = (i * Math.PI) / 7,
      r = 11 + (i % 3),
      x = Math.sin(t) * r,
      z = Math.cos(t) * r;
    box(set, "#7e6950", x, 0.84, z, 0.29, 2.8, 0.28);
    ball(
      set,
      ["#849676", "#93a27e", "#78896c"][i % 3],
      x,
      2.37,
      z,
      2.8,
      3.1,
      2.55,
    );
  }
}
