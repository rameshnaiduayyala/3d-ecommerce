import * as T from "three";
import { v, box, ball, tube, rod, group, label } from "./models.js";

export function createEntrance(set, scene, solid, ex = 2.0, ez = 4.28) {
  const green = "#234a39",
    aluminum = "#4a5552",
    chrome = "#c7d0cc";

  // Storefront structural columns & illuminated MARKET LANE fascia
  for (const side of [-1, 1]) {
    const x = ex + side * 1.48;
    solid(x, ez, 0.22, 0.24);
    box(set, aluminum, x, 1.45, ez, 0.18, 2.9, 0.22);
    box(set, "#d9c29c", x, 0.16, ez, 0.28, 0.32, 0.28);
  }
  // Illuminated header canopy
  box(set, green, ex, 2.96, ez, 3.3, 0.48, 0.34);
  label(set, "MARKET  LANE", ex, 2.96, ez + 0.18, 2.8, 0.32, "#193a2b", "#fff7df");

  // Subtle exterior canopy soffit light strip
  const canopyGlow = new T.Mesh(
    new T.BoxGeometry(2.9, 0.04, 0.14),
    new T.MeshBasicMaterial({ color: "#fff2cc" }),
  );
  canopyGlow.position.set(ex, 2.71, ez + 0.22);
  scene.add(canopyGlow);

  // Automatic sliding glass entrance doors (animated dynamically in market.js)
  const glassMat = new T.MeshPhysicalMaterial({
    color: "#c8e3dc",
    transparent: true,
    opacity: 0.42,
    roughness: 0.08,
    metalness: 0.05,
    reflectivity: 0.9,
  });
  const frameMat = new T.MeshStandardMaterial({
    color: aluminum,
    roughness: 0.35,
    metalness: 0.65,
  });

  function makeDoorPanel(side) {
    const door = new T.Group();
    door.position.set(ex + side * 0.66, 0, ez);
    const glass = new T.Mesh(new T.BoxGeometry(1.28, 2.52, 0.03), glassMat);
    glass.position.y = 1.32;
    door.add(glass);
    const topRail = new T.Mesh(new T.BoxGeometry(1.32, 0.1, 0.06), frameMat);
    topRail.position.y = 2.6;
    const botRail = new T.Mesh(new T.BoxGeometry(1.32, 0.12, 0.06), frameMat);
    botRail.position.y = 0.06;
    door.add(topRail, botRail);
    scene.add(door);
    return door;
  }
  const leftDoor = makeDoorPanel(-1);
  const rightDoor = makeDoorPanel(1);

  // Welcome floor mat
  box(set, "#35443d", ex, 0.008, ez - 0.15, 2.2, 0.016, 0.95);

  // Trolley collection station near entrance (left side)
  const bayX = -4.6,
    bayZ = 3.25;
  box(set, aluminum, bayX, 0.45, bayZ - 0.7, 1.5, 0.9, 0.06);
  box(set, aluminum, bayX, 0.45, bayZ + 0.7, 1.5, 0.9, 0.06);
  label(set, "TROLLEYS", bayX, 1.18, bayZ - 0.7, 1.2, 0.24, "#234a39", "#fff5db");
  for (let k = 0; k < 3; k++) {
    const tx = bayX - 0.35 + k * 0.35;
    box(set, chrome, tx, 0.56, bayZ, 0.48, 0.36, 0.62);
    rod(set, green, v(tx - 0.24, 0.95, bayZ - 0.32), v(tx + 0.24, 0.95, bayZ - 0.32), 0.025);
  }
  solid(bayX, bayZ, 1.6, 1.5);

  // Checkout counters near front-left / center-left
  const checkouts = [];
  for (let c = 0; c < 2; c++) {
    const cx = -4.3 + c * 2.55,
      cz = 1.65;
    // Counter cabinet + conveyor belt + POS monitor + scanner arch
    box(set, "#2d4c3e", cx, 0.45, cz, 0.88, 0.9, 2.05);
    box(set, "#24282b", cx, 0.91, cz + 0.15, 0.54, 0.04, 1.4);
    box(set, "#dfe5e1", cx + 0.22, 0.92, cz - 0.48, 0.34, 0.06, 0.52);
    // POS screen
    box(set, "#1c2226", cx - 0.22, 1.24, cz - 0.4, 0.36, 0.26, 0.04, -0.2);
    rod(set, chrome, v(cx - 0.22, 0.9, cz - 0.4), v(cx - 0.22, 1.16, cz - 0.4), 0.022);
    // Barcode scanner window with subtle red laser line
    box(set, "#161a1d", cx, 0.93, cz - 0.35, 0.28, 0.03, 0.22);
    box(set, "#e0463a", cx, 0.95, cz - 0.35, 0.2, 0.008, 0.01);
    label(set, "LANE " + (c + 1), cx, 1.62, cz - 0.75, 0.65, 0.2, "#234a39", "#fff4d6");
    rod(set, chrome, v(cx, 0.9, cz - 0.75), v(cx, 1.52, cz - 0.75), 0.018);
    solid(cx, cz, 0.98, 2.15);
    checkouts.push({ id: "lane-" + (c + 1), point: v(cx + 0.85, 0, cz), scanner: v(cx, 0.95, cz - 0.35) });
  }

  // Outdoor streetlamps & planters
  for (const lx of [-5.2, 5.2]) {
    rod(set, aluminum, v(lx, 0, 6.0), v(lx, 4.1, 6.0), 0.07);
    box(set, aluminum, lx, 4.1, 6.35, 0.24, 0.1, 0.75);
    const bulb = new T.Mesh(
      new T.BoxGeometry(0.2, 0.04, 0.45),
      new T.MeshBasicMaterial({ color: "#fff5d6" }),
    );
    bulb.position.set(lx, 4.04, 6.45);
    scene.add(bulb);
    solid(lx, 6.0, 0.3, 0.3);
  }

  function plant(x, z, s) {
    const p = group(set, x, 0, z);
    p.scale.setScalar(s);
    tube(p, "#bd7958", 0, 0.27, 0, 0.6, 0.53, 0.6);
    tube(p, "#d19670", 0, 0.52, 0, 0.68, 0.12, 0.68);
    tube(p, "#64573e", 0, 0.59, 0, 0.55, 0.03, 0.55);
    for (let i = 0; i < 14; i++) {
      const t = i * 2.4,
        r = 0.22 + Math.sin(i) * 0.08;
      rod(p, "#557253", v(0, 0.56, 0), v(Math.cos(t) * r, 0.93 + (i % 4) * 0.11, Math.sin(t) * r), 0.013);
      ball(
        p,
        ["#648750", "#729455", "#4d754b"][i % 3],
        Math.cos(t) * r,
        0.95 + (i % 4) * 0.11,
        Math.sin(t) * r,
        0.16,
        0.51,
        0.22,
        Math.sin(t) * 0.57,
        t,
        Math.cos(t) * 0.61,
      );
    }
    solid(x, z, 0.6 * s, 0.6 * s);
  }
  plant(-6.1, 4.65, 1.1);
  plant(4.5, 4.65, 1.05);

  let openAmount = 0;
  function updateDoors(playerPos, dt) {
    const d = Math.hypot(playerPos.x - ex, playerPos.z - ez);
    const targetOpen = d < 3.1 ? 1.05 : 0;
    const speed = 1 - Math.exp(-8 * dt);
    openAmount += (targetOpen - openAmount) * speed;
    leftDoor.position.x = ex - 0.66 - openAmount;
    rightDoor.position.x = ex + 0.66 + openAmount;
    return openAmount > 0.65;
  }

  return { ex, ez, updateDoors, checkouts };
}
