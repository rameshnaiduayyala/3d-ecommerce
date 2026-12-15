import * as T from "three";
import { getCartLineDetails } from "../../stores/cartStore.js";
import { disposeObject3D } from "../../engine/disposal.js";
import { createCheckoutTriggerZone } from "./checkoutTriggerZone.js";
import { createCheckoutScreenTexture } from "./checkoutScreenTexture.js";
import { createCheckoutFloorMarker } from "./checkoutFloorMarker.js";

/**
 * Manages the in-scene billing counter monitor, proximity trigger zone,
 * live cart rendering, and subtle standby-to-active screen transition.
 */
export function createCheckoutMonitorManager({
  set,
  checkouts = [],
  storeName = "Market Lane",
  catalog = null,
  defaultCurrency = "USD",
  getCartItems = () => [],
} = {}) {
  const primaryCheckout = checkouts[0] || null;
  if (!primaryCheckout) {
    return {
      update() {},
      refreshCart() {},
      isActive: () => false,
      dispose() {},
    };
  }

  const counterPos = primaryCheckout.station?.position || primaryCheckout.point;
  const triggerCenter = primaryCheckout.station
    ? primaryCheckout.station.localToWorld(new T.Vector3(1.28, 0, 0.45))
    : primaryCheckout.point || counterPos;

  const triggerZone = createCheckoutTriggerZone({
    center: triggerCenter,
    radius: 2.4,
    exitDelaySec: 1.2,
  });
  const floorMarker = createCheckoutFloorMarker({ set, center: triggerCenter });

  const screenTex = createCheckoutScreenTexture({ width: 768, height: 512 });

  const standbyColor = new T.Color("#000000");
  const activeColor = new T.Color("#ffffff");
  const screenMat = new T.MeshBasicMaterial({
    color: standbyColor.clone(),
    map: screenTex.texture || null,
  });

  for (const name of [
    "Checkout_CustomerMonitorBase",
    "Checkout_CustomerMonitorPole",
    "Checkout_CustomerMonitorBezel",
    "Checkout_Monitor_Screen",
  ]) {
    const oldDisplayPart = primaryCheckout.station?.getObjectByName?.(name);
    if (oldDisplayPart) oldDisplayPart.visible = false;
  }

  let root = null;
  let screenMesh = null;

  root = new T.Group();
  root.name = "Checkout_BillingMonitor_OuterSide";
  root.position.set(counterPos.x + 0.43, 1.22, counterPos.z + 0.45);
  root.rotation.y = Math.PI / 2;
  set?.add?.(root);

  const standMat = new T.MeshStandardMaterial({
    color: "#1b2028",
    roughness: 0.42,
    metalness: 0.65,
  });

  const poleMesh = new T.Mesh(new T.CylinderGeometry(0.025, 0.032, 0.34, 8), standMat);
  poleMesh.position.y = -0.17;
  root.add(poleMesh);

  const bezelMesh = new T.Mesh(new T.BoxGeometry(0.76, 0.52, 0.035), standMat);
  bezelMesh.position.y = 0.12;
  root.add(bezelMesh);

  screenMesh = new T.Mesh(new T.PlaneGeometry(0.7, 0.46), screenMat);
  screenMesh.name = "Checkout_BillingMonitor_Screen";
  screenMesh.position.set(0, 0.12, 0.02);
  root.add(screenMesh);

  let brightness = 0;

  function renderCurrentState() {
    const active = triggerZone.isActive();
    const cartItems = getCartItems() || [];
    const detailsList = getCartLineDetails(cartItems, catalog?.byId, defaultCurrency);
    let subtotal = 0;
    let totalCount = 0;
    const lines = [];

    for (const details of detailsList) {
      const qty = Math.max(1, Number(details.quantity || 1));
      totalCount += qty;
      subtotal += details.lineTotal;
      lines.push({
        productName: details.product?.name || details.productName || "Item",
        variantName: details.variant?.name || details.variantName || null,
        quantity: qty,
        unitPrice: details.unitPrice,
        lineTotal: details.lineTotal,
      });
    }

    screenTex.render({
      active,
      storeName,
      items: lines,
      subtotal,
      totalCount,
      currency: defaultCurrency,
    });
  }

  renderCurrentState();

  function update(dt, playerPos, trolleyPos = null) {
    const { active, entered, exited } = triggerZone.update(dt, playerPos, trolleyPos);
    if (entered || exited) {
      renderCurrentState();
    }
    floorMarker.update(active);

    const target = active ? 1 : 0;
    if (Math.abs(brightness - target) > 0.005) {
      brightness += (target - brightness) * Math.min(1, dt * 8);
      screenMat.color.lerpColors(standbyColor, activeColor, brightness);
    }
  }

  function refreshCart() {
    renderCurrentState();
  }

  function dispose() {
    screenTex.dispose();
    if (root) {
      disposeObject3D(root);
      root.removeFromParent();
    } else {
      screenMat.dispose();
    }
    floorMarker.dispose();
  }

  return {
    root,
    screenMesh,
    floorMarker,
    update,
    refreshCart,
    isActive: () => triggerZone.isActive(),
    dispose,
  };
}
