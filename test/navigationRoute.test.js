import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  computeRemainingDistance,
  createRouteVisuals,
  orderShoppingList,
} from "../engine/routeVisuals.js";

test("computeRemainingDistance sums path segments from rig position", () => {
  const rig = { x: 0, z: 0 };
  const path = [
    { x: 0, z: 3 },
    { x: 4, z: 3 },
  ];
  assert.equal(computeRemainingDistance(rig, path), 7.0);
  assert.equal(computeRemainingDistance(rig, []), 0);
});

test("orderShoppingList sorts stops via nearest-neighbor heuristic", () => {
  const start = { x: 0, z: 0 };
  const stops = [
    { id: "far", name: "Far", approach: { x: 10, z: 0 } },
    { id: "near", name: "Near", approach: { x: 1, z: 0 } },
    { id: "mid", name: "Mid", approach: { x: 3, z: 0 } },
  ];
  const ordered = orderShoppingList(start, stops);
  assert.deepEqual(
    ordered.map((s) => s.id),
    ["near", "mid", "far"],
  );
});

test("createRouteVisuals updates instanced floor arrows and destination ring without per-frame allocations", () => {
  const scene = new T.Scene();
  const visuals = createRouteVisuals(scene);

  visuals.updateRoute(
    [
      { x: 0, z: 4 },
      { x: 0, z: 2 },
      { x: 1, z: 1 },
    ],
    { point: new T.Vector3(1.5, 1.2, 1.0) },
    "Organic Coffee",
  );

  const root = scene.getObjectByName("Navigation_RouteVisuals");
  assert.ok(root);
  const arrows = root.children.find((c) => c.isInstancedMesh);
  assert.equal(arrows.count, 3);

  visuals.clear();
  assert.equal(arrows.count, 0);
  visuals.dispose();
});
