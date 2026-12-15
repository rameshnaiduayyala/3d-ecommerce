import * as T from "three";
import { v, pi, box, ball, tube, rod, group } from "./models.js";

function buildNpcMesh({ shirt, pants, hair, staff = false }) {
  const root = new T.Group();
  const hips = group(root, 0, 0.87, 0);
  const skin = "#c58a66";
  const legs = [];

  ball(hips, pants, 0, 0, 0, 0.42, 0.27, 0.29);
  for (const side of [-1, 1]) {
    const leg = group(hips, side * 0.12, -0.03, 0);
    legs.push(leg);
    rod(leg, pants, v(0, 0, 0), v(0, -0.72, 0), 0.088);
    box(leg, "#343a3d", 0, -0.78, 0.04, 0.18, 0.06, 0.27);
  }
  const body = group(hips, 0, 0.08, 0);
  ball(body, shirt, 0, 0.26, 0, 0.5, 0.62, 0.34);
  if (staff) {
    box(body, "#234a39", 0, 0.2, 0.16, 0.36, 0.52, 0.04);
  }
  tube(body, skin, 0, 0.6, 0, 0.16, 0.16, 0.16);
  ball(body, skin, 0, 0.81, 0, 0.35, 0.42, 0.35);
  ball(body, hair, 0, 0.92, -0.02, 0.37, 0.26, 0.36);

  const arms = [];
  for (const side of [-1, 1]) {
    const arm = group(body, side * 0.24, 0.45, 0);
    arms.push(arm);
    rod(arm, shirt, v(0, 0, 0), v(0, -0.24, 0), 0.075);
    rod(arm, skin, v(0, -0.24, 0), v(0, -0.48, 0), 0.055);
  }
  return { root, hips, legs, arms };
}

export function createNPCs(scene, layout) {
  const minZ = layout.back + 1.4;
  const maxZ = 2.9;

  const configs = [
    {
      shirt: "#5b7fa6",
      pants: "#2f3e46",
      hair: "#2b211b",
      waypoints: [v(0.2, 0, 2.6), v(0.2, 0, minZ + 1.2), v(-0.4, 0, minZ + 1.2), v(-0.4, 0, 2.6)],
      speed: 1.05,
    },
    {
      shirt: "#b86b52",
      pants: "#3a3f44",
      hair: "#5a3d2b",
      waypoints: [v(0.6, 0, -1.2), v(5.6, 0, -1.2), v(5.6, 0, 2.2), v(0.6, 0, 2.2)],
      speed: 0.92,
    },
    {
      shirt: "#e6e2d5",
      pants: "#22382c",
      hair: "#1f1b18",
      staff: true,
      waypoints: [v(-3.4, 0, 1.65), v(-3.4, 0, 2.4), v(-1.7, 0, 2.4), v(-1.7, 0, 1.65)],
      speed: 0.78,
    },
  ];

  const npcs = configs.map((cfg) => {
    const mesh = buildNpcMesh(cfg);
    mesh.root.position.copy(cfg.waypoints[0]);
    scene.add(mesh.root);
    return {
      ...cfg,
      ...mesh,
      index: 1,
      idle: 0,
      phase: Math.random() * 6,
    };
  });

  function update(dt) {
    for (const npc of npcs) {
      if (npc.idle > 0) {
        npc.idle -= dt;
        npc.legs.forEach((l) => (l.rotation.x *= 0.85));
        npc.arms.forEach((a) => (a.rotation.x *= 0.85));
        continue;
      }
      const target = npc.waypoints[npc.index];
      const dx = target.x - npc.root.position.x;
      const dz = target.z - npc.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.12) {
        npc.index = (npc.index + 1) % npc.waypoints.length;
        npc.idle = 1.2 + Math.random() * 1.8;
        continue;
      }
      const step = Math.min(dist, npc.speed * dt);
      npc.root.position.x += (dx / dist) * step;
      npc.root.position.z += (dz / dist) * step;
      const desiredYaw = Math.atan2(dx, dz);
      const diff = Math.atan2(
        Math.sin(desiredYaw - npc.root.rotation.y),
        Math.cos(desiredYaw - npc.root.rotation.y),
      );
      npc.root.rotation.y += diff * Math.min(1, dt * 6);

      npc.phase += dt * 7.5;
      npc.legs.forEach((l, i) => (l.rotation.x = Math.sin(npc.phase + i * pi) * 0.35));
      npc.arms.forEach((a, i) => (a.rotation.x = -Math.sin(npc.phase + i * pi) * 0.25));
      npc.hips.position.y = 0.87 + Math.abs(Math.sin(npc.phase)) * 0.02;
    }
  }

  return { update };
}
