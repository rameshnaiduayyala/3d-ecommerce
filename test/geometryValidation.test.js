import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  createValidatedCylinderGeometry,
  createValidatedSphereGeometry,
  validateObject3DGeometries,
} from "../engine/geometryValidation.js";
import { createShopper, createTrolley } from "../features/trolley/trolleyModel.js";
import { buildExteriorProps } from "../features/store/exteriorProps.js";
import { buildNeighborhoodBackground } from "../features/store/neighborhoodBackground.js";
import { createStoreSurroundings } from "../features/store/surroundings.js";
import { buildStoreEnvironmentalDetails } from "../features/store/storeDetails.js";

test("createValidatedCylinderGeometry and createValidatedSphereGeometry reject invalid parameters", () => {
  assert.throws(() => createValidatedCylinderGeometry(NaN, 0.5, 1, 16), RangeError);
  assert.throws(() => createValidatedCylinderGeometry(-0.1, 0.5, 1, 16), RangeError);
  assert.throws(() => createValidatedCylinderGeometry(0.5, 0.5, 0, 16), RangeError);
  assert.throws(() => createValidatedCylinderGeometry(0.5, 0.5, 1, 2), RangeError);
  assert.throws(() => createValidatedSphereGeometry("#3c5961", 16, 12), RangeError);
  assert.throws(() => createValidatedSphereGeometry(0, 16, 12), RangeError);

  const cyl = createValidatedCylinderGeometry(0.25, 0.25, 1.2, 16);
  assert.ok(Number.isFinite(cyl.boundingSphere.radius) && cyl.boundingSphere.radius > 0);
  cyl.dispose();
});

test("createTrolley, createShopper, and all procedural store builders produce finite attributes and valid bounding spheres", () => {
  const prevErr = console.error;
  const consoleErrors = [];
  console.error = (...args) => {
    consoleErrors.push(args.map(String).join(" "));
  };

  try {
    const rig = new T.Group();
    rig.name = "PlayerRig";
    const trolley = createTrolley(rig);
    const shopper = createShopper(rig);
    assert.ok(trolley.wheels.length === 4);
    assert.ok(shopper.arms.length === 2);

    const rigIssues = validateObject3DGeometries(rig, "rig", { force: true });
    assert.deepEqual(rigIssues, []);

    const extIssues = validateObject3DGeometries(buildExteriorProps(), "exteriorProps", { force: true });
    assert.deepEqual(extIssues, []);

    const nbrIssues = validateObject3DGeometries(buildNeighborhoodBackground(), "neighborhood", { force: true });
    assert.deepEqual(nbrIssues, []);

    const surrIssues = validateObject3DGeometries(
      createStoreSurroundings({ entrance: { x: 0, z: 8 } }),
      "surroundings",
      { force: true },
    );
    assert.deepEqual(surrIssues, []);

    const detailsSet = new T.Group();
    buildStoreEnvironmentalDetails({
      set: detailsSet,
      solid: () => {},
      contactShadow: () => {},
      storeSettings: null,
      isExpressStore: true,
    });
    const detailsIssues = validateObject3DGeometries(detailsSet, "storeDetails", { force: true });
    assert.deepEqual(detailsIssues, []);

    assert.deepEqual(consoleErrors, []);
  } finally {
    console.error = prevErr;
  }
});
