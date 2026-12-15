import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createPickupAnimator } from "../features/products/pickupAnimator.js";

test("createPickupAnimator animates smoothly from shelf toward customer then trolley, and supports reverse return with pooling", () => {
  const scene = new T.Scene();
  const sharedGeo = new T.BoxGeometry(1, 1, 1);
  let reduced = false;
  const anim = createPickupAnimator({
    scene,
    sharedGeo,
    getReducedMotion: () => reduced,
  });

  const shelfPos = new T.Vector3(-1.5, 1.1, -2.0);
  const midCustomerPos = new T.Vector3(-0.3, 1.45, -1.1);
  const trolleyPos = new T.Vector3(0.0, 0.55, -0.8);
  const startQuat = new T.Quaternion();
  const midQuat = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI * 0.5);
  const endQuat = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);

  let completes = 0;
  const res1 = anim.startPickup({
    id: "sku-1",
    product: { color: "#c29b61" },
    startPos: shelfPos,
    startQuat,
    midPos: midCustomerPos,
    midQuat,
    endPos: trolleyPos,
    endQuat,
    duration: 0.5,
    onComplete: () => {
      completes += 1;
    },
  });

  assert.equal(res1.started, true);
  assert.equal(res1.duplicate, false);
  assert.equal(anim.isPickingUp("sku-1"), true);

  // Prevent duplicate pickup while in flight
  const dup = anim.startPickup({
    id: "sku-1",
    startPos: shelfPos,
    endPos: trolleyPos,
    onComplete: () => {
      completes += 1;
    },
  });
  assert.equal(dup.started, false);
  assert.equal(dup.duplicate, true);

  // Stage 1 (~25%): moves toward customer waypoint
  anim.update(0.15);
  assert.ok(res1.mesh.position.distanceTo(midCustomerPos) < shelfPos.distanceTo(midCustomerPos));

  // Complete flight -> enters trolley once, returns mesh to pool
  anim.update(0.4);
  assert.equal(completes, 1);
  assert.equal(anim.isPickingUp("sku-1"), false);
  assert.equal(anim.getStats().pooledIdleCount, 1);

  // Reverse return reuses the same pooled mesh back to shelf
  let returned = 0;
  const retRes = anim.startReturn({
    id: "sku-1",
    startPos: trolleyPos,
    midPos: midCustomerPos,
    endPos: shelfPos,
    duration: 0.4,
    onComplete: () => {
      returned += 1;
    },
  });
  assert.equal(retRes.started, true);
  assert.equal(anim.getStats().totalPoolBoxes, 1);
  anim.update(0.5);
  assert.equal(returned, 1);
  assert.equal(anim.getStats().pooledIdleCount, 1);

  // Respect reduced-motion settings cleanly
  reduced = true;
  let immCount = 0;
  const imm = anim.startPickup({
    id: "sku-2",
    startPos: shelfPos,
    endPos: trolleyPos,
    onComplete: () => {
      immCount += 1;
    },
  });
  assert.equal(imm.immediate, true);
  assert.equal(immCount, 1);
  assert.equal(anim.isPickingUp("sku-2"), false);

  anim.dispose();
  sharedGeo.dispose();
});
