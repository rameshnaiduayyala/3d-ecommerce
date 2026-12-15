import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { loadBlenderStore } from "../scene/blenderStore.js";
import { DEFAULT_PRODUCT_DENSITY, PRODUCT_DENSITY_PRESETS } from "../scene/shelfPlacementSpec.js";

function withCanvasStub(fn) {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop() {} }),
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
        fillRect() {},
        fillStyle: "",
      }),
    }),
  };
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (prevDoc === undefined) delete globalThis.document;
      else globalThis.document = prevDoc;
    });
}

function makeTriGltf(tris) {
  const positions = new Float32Array(tris * 3 * 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(positions, 3));
  geo.computeBoundingBox();
  const mat = new T.MeshStandardMaterial({ name: "Mat_ProdLabel" });
  const scene = new T.Group();
  scene.add(new T.Mesh(geo, mat));
  return { scene };
}

function makeStoreScaleAssets() {
  // Build a realistic 140-fixture-scale layout (~6,100 Slot_* anchors -> ~24,400 FULL instances)
  const makeFixture = (slotsPerShelf, levels) => {
    const g = new T.Group();
    for (let lv = 0; lv < levels; lv++) {
      for (let s = 0; s < slotsPerShelf; s++) {
        const front = new T.Object3D();
        front.name = `Slot_Front_${lv}_${s}`;
        front.position.set(-0.5 + s * 0.2, 0.3 + lv * 0.35, 0.2);
        g.add(front);
      }
    }
    return { scene: g };
  };

  const objects = [];
  // 100 gondolas with 6x10 = 60 slots each -> 6,000 slots * 4 = 24,000 FULL instances
  for (let i = 0; i < 100; i++) {
    const row = Math.floor(i / 10);
    const col = i % 10;
    objects.push({
      objectId: `GONDOLA_${i}`,
      departmentId: "GROCERIES",
      assetUrl: "/models/fixtures/gondola-double.glb",
      position: [-15 + row * 3.2, 0, -15 + col * 3.0],
      rotation: [0, 0, 0],
      collisionBounds: { center: [-15 + row * 3.2, 0, -15 + col * 3.0], size: [1.2, 2, 0.6] },
    });
  }
  // 5 produce bins + 5 dairy fridges (20 slots each -> 400 FULL instances)
  for (let i = 0; i < 5; i++) {
    objects.push({
      objectId: `PRODUCE_${i}`,
      departmentId: "PRODUCE",
      assetUrl: "/models/fixtures/produce-bin-wood.glb",
      position: [16, 0, -10 + i * 3],
      rotation: [0, 0, 0],
      collisionBounds: { center: [16, 0, -10 + i * 3], size: [1.2, 1, 0.8] },
    });
    objects.push({
      objectId: `DAIRY_${i}`,
      departmentId: "DAIRY",
      assetUrl: "/models/fixtures/dairy-fridge.glb",
      position: [-16, 0, -10 + i * 3],
      rotation: [0, 0, 0],
      collisionBounds: { center: [-16, 0, -10 + i * 3], size: [1.5, 2, 0.8] },
    });
  }

  const layout = {
    shellAssetUrl: "/models/shell.glb",
    interactiveAssets: { trolley: "/models/trolley.glb" },
    objects,
  };

  const prodManifest = {
    products: {
      beans: {
        targetDimensions: [0.08, 0.12, 0.08],
        scale: [1, 1, 1],
        lods: { lod0: "/models/p0.glb", lod1: "/models/p1.glb", lod2: "/models/p2.glb" },
      },
      apple: {
        targetDimensions: [0.12, 0.1, 0.12],
        scale: [1, 1, 1],
        lods: { lod0: "/models/p0.glb", lod1: "/models/p1.glb", lod2: "/models/p2.glb" },
      },
      milk: {
        targetDimensions: [0.08, 0.23, 0.08],
        scale: [1, 1, 1],
        lods: { lod0: "/models/p0.glb", lod1: "/models/p1.glb", lod2: "/models/p2.glb" },
      },
    },
  };

  const glbMap = {
    "/models/shell.glb": { scene: new T.Group() },
    "/models/trolley.glb": { scene: new T.Group() },
    "/models/fixtures/gondola-double.glb": makeFixture(6, 10),
    "/models/fixtures/produce-bin-wood.glb": makeFixture(5, 2),
    "/models/fixtures/dairy-fridge.glb": makeFixture(5, 2),
    "/models/p0.glb": makeTriGltf(400),
    "/models/p1.glb": makeTriGltf(60),
    "/models/p2.glb": makeTriGltf(12),
  };

  return {
    manifest: {
      architecture: {
        shell: { url: "/models/shell.glb" },
        trolley: { url: "/models/trolley.glb" },
      },
    },
    async loadJSON(url) {
      if (url === "/models/layout.json") return layout;
      if (url === "/models/products/product-asset-manifest.json") return prodManifest;
      return null;
    },
    async tryLoadGLB(url) {
      return glbMap[url] || null;
    },
    async cloneCachedGLB(url) {
      return glbMap[url] ? glbMap[url].scene.clone(true) : null;
    },
    loadTexture() {
      return null;
    },
  };
}

test("density presets hit target physical budgets while preserving logical stock and catalog availability", async () => {
  assert.equal(DEFAULT_PRODUCT_DENSITY, "MEDIUM");

  await withCanvasStub(async () => {
    const scene = new T.Scene();
    const set = new T.Group();
    scene.add(set);

    const inventory = Object.create(null);
    const res = await loadBlenderStore({
      scene,
      set,
      assets: makeStoreScaleAssets(),
      catalog: {
        departments: [
          { id: "grocery", products: [{ id: "beans" }] },
          { id: "produce", products: [{ id: "apple" }] },
          { id: "dairy", products: [{ id: "milk" }] },
        ],
      },
      solid: () => {},
      targets: Object.create(null),
      hits: [],
      inventory,
      checkouts: [],
      rig: new T.Group(),
    });

    assert.equal(res.getProductDensity(), "MEDIUM");

    const cam = new T.PerspectiveCamera(60, 1.6, 0.1, 100);
    cam.position.set(0, 1.6, 10);
    cam.lookAt(0, 1.2, -10);
    cam.updateMatrixWorld(true);

    const results = {};
    for (const preset of ["MINIMAL", "LOW", "MEDIUM", "HIGH", "FULL"]) {
      res.setProductDensity(preset);
      res.updateSpatialChunks(cam);
      const s = res.getChunkStats();
      results[preset] = {
        physical: s.physicalStockCount,
        reserve: s.virtualReserveCount,
        logical: s.logicalStockCount,
        visible: s.visibleProductInstances,
        tris: s.submittedTriangleCount,
        lod0: s.lod0Count,
        lod1: s.lod1Count,
        lod2: s.lod2Count,
      };
      // Every product remains stocked in inventory
      assert.ok(inventory.beans.length > 0);
      assert.ok(inventory.apple.length > 0);
      assert.ok(inventory.milk.length > 0);
      // Logical stock invariant holds across all presets
      assert.equal(s.logicalStockCount, s.physicalStockCount + s.virtualReserveCount);
      assert.equal(s.lod0Count, 0, `${preset}: no whole-chunk LOD0 in aisle view`);
    }

    // Logical stock is identical across all presets
    const fullLogical = results.FULL.logical;
    assert.equal(fullLogical, 24400);
    for (const preset of ["MINIMAL", "LOW", "MEDIUM", "HIGH"]) {
      assert.equal(results[preset].logical, fullLogical);
      const target = PRODUCT_DENSITY_PRESETS[preset].targetPhysical;
      assert.ok(
        Math.abs(results[preset].physical - target) <= target * 0.25,
        `${preset} physical (${results[preset].physical}) should be near target (${target})`,
      );
    }

    // Monotonic ordering: MINIMAL < LOW < MEDIUM < HIGH < FULL
    assert.ok(results.MINIMAL.physical < results.LOW.physical);
    assert.ok(results.LOW.physical < results.MEDIUM.physical);
    assert.ok(results.MEDIUM.physical < results.HIGH.physical);
    assert.ok(results.HIGH.physical < results.FULL.physical);
  });
});
