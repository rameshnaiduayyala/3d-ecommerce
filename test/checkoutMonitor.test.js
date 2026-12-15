import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createCheckoutTriggerZone } from "../features/checkout/checkoutTriggerZone.js";
import { createCheckoutMonitorManager } from "../features/checkout/checkoutMonitorManager.js";

test("createCheckoutTriggerZone activates on entry and returns to standby after exit delay", () => {
  const zone = createCheckoutTriggerZone({
    center: new T.Vector3(2, 0, 5),
    radius: 2.0,
    exitDelaySec: 1.0,
  });

  // Outside
  let state = zone.update(0.1, new T.Vector3(10, 0, 10));
  assert.equal(state.active, false);

  // Player enters
  state = zone.update(0.1, new T.Vector3(2.5, 0, 5.2));
  assert.equal(state.active, true);
  assert.equal(state.entered, true);

  // Player exits, still within delay
  state = zone.update(0.5, new T.Vector3(10, 0, 10));
  assert.equal(state.active, true);
  assert.equal(state.exited, false);

  // Delay elapses -> returns to standby
  state = zone.update(0.6, new T.Vector3(10, 0, 10));
  assert.equal(state.active, false);
  assert.equal(state.exited, true);
});

test("createCheckoutMonitorManager switches standby/active and updates from cart store", () => {
  const set = new T.Group();
  const station = new T.Group();
  station.position.set(3, 0, 5);
  const checkouts = [{ id: "CHECKOUT_01", station, point: new T.Vector3(2, 0, 5.5) }];

  let cartItems = [{ productId: "p-1", quantity: 2 }];
  const catalog = {
    byId: new Map([
      ["p-1", { id: "p-1", name: "Organic Tea", price: 4.5, currency: "USD" }],
    ]),
  };

  const mgr = createCheckoutMonitorManager({
    set,
    checkouts,
    storeName: "Vanom",
    catalog,
    defaultCurrency: "USD",
    getCartItems: () => cartItems,
  });

  assert.equal(mgr.isActive(), false);
  mgr.update(0.1, new T.Vector3(2.1, 0, 5.5));
  assert.equal(mgr.isActive(), true);

  cartItems = [{ productId: "p-1", quantity: 3 }];
  mgr.refreshCart();
  assert.equal(mgr.isActive(), true);

  mgr.dispose();
});
