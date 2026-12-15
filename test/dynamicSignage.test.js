import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { buildDynamicStoreSignage, buildShelfPriceLabels, createTextSignTexture } from "../features/store/dynamicSignage.js";

function withMockCanvas(fn) {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") return {};
      return {
        width: 0,
        height: 0,
        getContext() {
          return {
            fillStyle: "",
            font: "",
            textAlign: "",
            textBaseline: "",
            fillRect() {},
            measureText(str) {
              return { width: String(str).length * 20 };
            },
            fillText() {},
            beginPath() {},
            moveTo() {},
            lineTo() {},
            stroke() {},
          };
        },
      };
    },
  };
  try {
    return fn();
  } finally {
    globalThis.document = prevDoc;
  }
}

test("buildDynamicStoreSignage builds storefront, entrance/exit, suspended department blades, and cached rack headers", () => {
  withMockCanvas(() => {
    const rackAssignments = new Map([
      [
        "GONDOLA_L_01",
        {
          rackId: "GONDOLA_L_01",
          departmentId: "dept-elec",
          departmentName: "Consumer Electronics & Smart Home",
          sectionId: "sec-audio",
          sectionName: "Wireless Noise-Cancelling Headphones & Speakers",
          position: [-1.7, 0, -3.4],
          rotation: [0, Math.PI / 2, 0],
        },
      ],
      [
        "GONDOLA_L_02",
        {
          rackId: "GONDOLA_L_02",
          departmentId: "dept-elec",
          departmentName: "Consumer Electronics & Smart Home",
          sectionId: "sec-audio",
          sectionName: "Wireless Noise-Cancelling Headphones & Speakers",
          position: [-1.7, 0, -2.2],
          rotation: [0, Math.PI / 2, 0],
        },
      ],
    ]);

    const group = buildDynamicStoreSignage({
      storeSettings: { storeName: "Vanom", storeTagline: "Modern Retail" },
      rackAssignments,
      isExpressStore: true,
    });

    assert.ok(group.getObjectByName("Dynamic_Storefront_Sign"));
    assert.ok(group.getObjectByName("Dynamic_Entrance_Sign"));
    assert.ok(group.getObjectByName("Dynamic_Exit_Sign"));
    assert.ok(group.getObjectByName("Dynamic_SuspendedDept_dept-elec"));

    const r1 = group.getObjectByName("Dynamic_RackSign_GONDOLA_L_01");
    const r2 = group.getObjectByName("Dynamic_RackSign_GONDOLA_L_02");
    assert.ok(r1 && r2);
    // Identical department + section reuses cached material
    const texUpright = createTextSignTexture("FEATURED PRODUCTS", "CURATED PICKS", { flipY: true });
    const texGltf = createTextSignTexture("FEATURED PRODUCTS", "CURATED PICKS", { flipY: false });
    assert.equal(texUpright.flipY, true);
    assert.equal(texGltf.flipY, false);
    assert.notEqual(texUpright, texGltf);
    assert.equal(r1.material, r2.material);
  });
});

test("buildShelfPriceLabels creates and caches shelf price label materials", () => {
  withMockCanvas(() => {
    const quat = new T.Quaternion();
    const labels = buildShelfPriceLabels([
      {
        productId: "p-1",
        name: "Organic Matcha Green Tea",
        price: 18.5,
        currency: "USD",
        pos: new T.Vector3(0, 1.2, 0),
        quat,
      },
      {
        productId: "p-1",
        name: "Organic Matcha Green Tea",
        price: 18.5,
        currency: "USD",
        pos: new T.Vector3(0.2, 1.2, 0),
        quat,
      },
      {
        productId: "p-offer",
        name: "Olive Oil Reserve",
        price: 9.0,
        oldPrice: 12.0,
        isSpecialOffer: true,
        labelFwdOffset: 0.102,
        labelYOffset: -0.012,
        currency: "USD",
        pos: new T.Vector3(0.4, 1.2, 0),
        quat,
      },
    ]);
    assert.equal(labels.children.length, 3);
    assert.equal(labels.children[0].material, labels.children[1].material);
    assert.ok(Math.abs(labels.children[2].position.z - 0.102) < 1e-4);
    assert.ok(Math.abs(labels.children[2].position.y - 1.188) < 1e-4);
  });
});
