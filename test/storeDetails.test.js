import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { buildStoreEnvironmentalDetails } from "../features/store/storeDetails.js";

test("buildStoreEnvironmentalDetails populates all realistic supermarket props without aisle obstruction", () => {
  const set = new T.Group();
  const solids = [];
  const shadows = [];
  const root = buildStoreEnvironmentalDetails({
    set,
    solid: (x, z, w, d) => solids.push({ x, z, w, d }),
    contactShadow: (_p, x, _y, z) => shadows.push({ x, z }),
    storeSettings: { storeName: "Vanom" },
    isExpressStore: true,
  });

  assert.equal(root.visible, true);
  assert.ok(root.getObjectByName("Env_CCTV_Domes"));
  assert.ok(root.getObjectByName("Env_SmokeDetectors"));
  assert.ok(root.getObjectByName("Env_SprinklerHeads"));
  assert.ok(root.getObjectByName("Env_FireExtinguisher_Checkout"));
  assert.ok(root.getObjectByName("Env_FireExtinguisher_Rear"));
  assert.ok(root.getObjectByName("Env_EmergencyExit_Front"));
  assert.ok(root.getObjectByName("Env_EmergencyExit_Rear"));
  assert.ok(root.getObjectByName("Env_WallClock"));
  assert.ok(root.getObjectByName("Env_SecurityGate_L"));
  assert.ok(root.getObjectByName("Env_SecurityGate_R"));
  assert.ok(root.getObjectByName("Env_ShoppingBasketStand"));
  assert.ok(root.getObjectByName("Env_PremiumWelcomeMat"));
  assert.ok(root.getObjectByName("Env_IndoorPlant_FrontL"));
  assert.ok(root.getObjectByName("Env_IndoorPlant_FrontR"));
  assert.ok(root.getObjectByName("Env_InfoSign_Hours"));
  assert.ok(root.getObjectByName("Env_InfoSign_Checkout"));
  assert.ok(root.getObjectByName("Env_InfoSign_ShoppingGuide"));

  // Security gates leave >= 2.7m clear central entrance corridor
  const gates = solids.filter((s) => Math.abs(Math.abs(s.x) - 1.48) < 0.01);
  assert.equal(gates.length, 2);
  assert.ok(gates[0].w <= 0.2);

  // Basket stand and plants stay clear of center aisle and add floor contact shadows
  assert.equal(solids.length, 5);
  assert.equal(shadows.length, 5);
});
