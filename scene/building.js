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

  // Back wall
  solidWall(set, { x: 0, z: back - 0.08, length: 15.2, height: 4.1 });
  // Left wall with daylight windows
  solidWall(set, {
    x: -7.52,
    z: -extension / 2,
    length: 8.6 + extension,
    angle: Math.PI / 2,
    height: 4.1,
    windows: true,
  });
  // Right wall
  solidWall(set, {
    x: 7.52,
    z: -extension / 2,
    length: 8.6 + extension,
    angle: -Math.PI / 2,
    height: 4.1,
    windows: true,
  });

  label(set, "MARKET  LANE", -0.8, 3.05, back + 0.14, 5.2, 0.65, "#1f4232", "#fff6de");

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

  const { ex, ez, updateDoors, checkouts } = createEntrance(set, scene, solid);

  // Front glass curtain-wall storefront flanking the automatic entrance doors
  for (const [cx, width] of [
    [-3.5, 8.0],
    [5.5, 4.0],
  ]) {
    box(set, "#a7b3a1", cx, 0.22, 4.28, width, 0.44, 0.18);
    box(set, "#49544e", cx, 3.92, 4.28, width, 0.32, 0.2);
    const glass = new T.Mesh(
      new T.BoxGeometry(width - 0.12, 3.25, 0.04),
      new T.MeshPhysicalMaterial({
        color: "#cbe2dc",
        transparent: true,
        opacity: 0.35,
        roughness: 0.08,
      }),
    );
    glass.position.set(cx, 2.08, 4.28);
    scene.add(glass);
  }

  furnishInterior(set, scene, solid, layout);

  return { ex, ez, updateDoors, checkouts };
}
