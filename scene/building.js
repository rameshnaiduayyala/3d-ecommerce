import * as T from "three";
import { v, geo, box, label } from "./models.js";
import { tiledFloor } from "./floor.js";
import { createEntrance } from "./entrance.js";
import { furnishBay } from "./fixtures.js";
import { solidWall } from "./walls.js";
import { furnishInterior } from "./interior.js";
export function buildStore({ set, scene, solid, targets, hits, layout }) {
  const { extension, back, bays } = layout;
  tiledFloor(set, layout);
  solidWall(set, { x: 0, z: back - 0.08, length: 12.3 });
  solidWall(set, {
    x: -6.06,
    z: -extension / 2,
    length: 8.25 + extension,
    angle: Math.PI / 2,
    windows: true,
  });
  label(set, "MARKET  LANE", -0.8, 2.71, back + 0.12, 4.65, 0.62);
  function identify(id, x, y, z, w, h, d, approach) {
    const proxy = new T.Mesh(
      geo.box,
      new T.MeshBasicMaterial({ visible: false }),
    );
    proxy.position.set(x, y, z);
    proxy.scale.set(w, h, d);
    proxy.userData.id = id;
    scene.add(proxy);
    hits.push(proxy);
    targets[id] = {
      point: v(x, y, z + 0.3),
      approach: v(approach[0], 0, approach[1]),
    };
  }
  const fixture = { set, solid, identify };
  for (const bay of bays) furnishBay(fixture, bay);
  const { ex, ez } = createEntrance(set, solid);
  for (const [cx, width] of [
    [-2.78, 6.36],
    [4.83, 2.34],
  ]) {
    box(set, "#aab9a2", cx, 0.19, 4.03, width, 0.38, 0.18);
    box(set, "#d8c3a1", cx, 0.4, 4.03, width + 0.03, 0.065, 0.23);
  }
  box(set, "#aab9a2", 6, 0.19, 0.02, 0.18, 0.38, 8.16);
  box(set, "#d8c3a1", 6, 0.4, 0.02, 0.23, 0.065, 8.2);
  furnishInterior(set, scene, layout);
  return { ex, ez };
}
