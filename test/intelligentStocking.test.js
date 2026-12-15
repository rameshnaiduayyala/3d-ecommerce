import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { computeStockingGrid, classifyFixtureStockingProfile } from "../scene/shelfPlacementSpec.js";
import { loadBlenderStore } from "../scene/blenderStore.js";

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

function makeProductMeshGltf(trisPerInstance) {
  // Build a non-indexed BufferGeometry with exact triangle count
  const positions = new Float32Array(trisPerInstance * 3 * 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(positions, 3));
  geo.computeBoundingBox();
  const mat = new T.MeshStandardMaterial({ name: "Mat_ProdLabel" });
  const mesh = new T.Mesh(geo, mat);
  const scene = new T.Group();
  scene.add(mesh);
  return { scene };
}

function makeStockingTestAssets() {
  const shellGltf = { scene: new T.Group() };
  const makeFixtureWithSlots = (slotCount) => {
    const g = new T.Group();
    const body = new T.Mesh(new T.BoxGeometry(1, 2, 0.6), new T.MeshStandardMaterial({ name: "Mat_MetalFrame" }));
    g.add(body);
    for (let i = 0; i < slotCount; i++) {
      const slot = new T.Object3D();
      slot.name = `Slot_Front_0${i + 1}`;
      slot.position.set(-0.3 + i * 0.6, 0.8, 0.2);
      g.add(slot);
    }
    return { scene: g };
  };

  const layout = {
    shellAssetUrl: "/models/shell.glb",
    interactiveAssets: { trolley: "/models/trolley.glb" },
    objects: [
      {
        objectId: "GONDOLA_01",
        departmentId: "GROCERIES",
        assetUrl: "/models/fixtures/gondola-double.glb",
        position: [2, 0, 2],
        rotation: [0, 0, 0],
        collisionBounds: { center: [2, 0, 2], size: [1.2, 2, 0.6] },
      },
      {
        objectId: "PRODUCE_01",
        departmentId: "PRODUCE",
        assetUrl: "/models/fixtures/produce-bin-wood.glb",
        position: [12, 0, 12],
        rotation: [0, 0, 0],
        collisionBounds: { center: [12, 0, 12], size: [1.2, 1, 0.8] },
      },
      {
        objectId: "DAIRY_01",
        departmentId: "DAIRY",
        assetUrl: "/models/fixtures/dairy-fridge.glb",
        position: [-12, 0, 22],
        rotation: [0, 0, 0],
        collisionBounds: { center: [-12, 0, 22], size: [1.5, 2, 0.8] },
      },
    ],
  };

  const prodManifest = {
    products: {
      beans: {
        targetDimensions: [0.08, 0.12, 0.08],
        scale: [1, 1, 1],
        lods: {
          lod0: "/models/products/lod0/can.glb",
          lod1: "/models/products/lod1/can.glb",
          lod2: "/models/products/lod2/can.glb",
        },
      },
      apple: {
        targetDimensions: [0.18, 0.11, 0.14],
        scale: [1, 1, 1],
        lods: {
          lod0: "/models/products/lod0/apple.glb",
          lod1: "/models/products/lod1/apple.glb",
          lod2: "/models/products/lod2/apple.glb",
        },
      },
      milk: {
        targetDimensions: [0.08, 0.23, 0.08],
        scale: [1, 1, 1],
        lods: {
          lod0: "/models/products/lod0/milk.glb",
          lod1: "/models/products/lod1/milk.glb",
          lod2: "/models/products/lod2/milk.glb",
        },
      },
    },
  };

  const glbMap = {
    "/models/shell.glb": shellGltf,
    "/models/trolley.glb": { scene: new T.Group() },
    "/models/fixtures/gondola-double.glb": makeFixtureWithSlots(2),
    "/models/fixtures/produce-bin-wood.glb": makeFixtureWithSlots(1),
    "/models/fixtures/dairy-fridge.glb": makeFixtureWithSlots(1),
    "/models/products/lod0/can.glb": makeProductMeshGltf(100),
    "/models/products/lod1/can.glb": makeProductMeshGltf(40),
    "/models/products/lod2/can.glb": makeProductMeshGltf(12),
    "/models/products/lod0/apple.glb": makeProductMeshGltf(80),
    "/models/products/lod1/apple.glb": makeProductMeshGltf(30),
    "/models/products/lod2/apple.glb": makeProductMeshGltf(10),
    "/models/products/lod0/milk.glb": makeProductMeshGltf(90),
    "/models/products/lod1/milk.glb": makeProductMeshGltf(36),
    "/models/products/lod2/milk.glb": makeProductMeshGltf(10),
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
      const gltf = glbMap[url];
      if (!gltf) return null;
      const clone = gltf.scene.clone(true);
      clone.traverse((obj) => {
        if (obj.name.startsWith("Slot_")) obj.visible = false;
      });
      return clone;
    },
    loadTexture() {
      return null;
    },
  };
}

test("computeStockingGrid applies fixture-specific rules and non-overlapping spacing", () => {
  assert.equal(classifyFixtureStockingProfile({ fixtureAssetUrl: "/models/fixtures/gondola-double.glb" }), "gondola-shelf");
  assert.equal(classifyFixtureStockingProfile({ fixtureAssetUrl: "/models/fixtures/produce-bin-wood.glb" }), "produce-bin");
  assert.equal(classifyFixtureStockingProfile({ fixtureAssetUrl: "/models/fixtures/dairy-fridge.glb" }), "refrigerated-glass");

  const gondola = computeStockingGrid([0.08, 0.12, 0.08], { fixtureAssetUrl: "/models/fixtures/gondola-double.glb" });
  assert.equal(gondola.facings, 2);
  assert.equal(gondola.depthRows, 2);
  assert.equal(gondola.physicalDepthRows, 1);
  assert.equal(gondola.reserveDepthRows, 1);
  assert.ok(gondola.facingStep >= 0.08 + 0.025);

  const wideProduct = computeStockingGrid([0.24, 0.12, 0.14], { fixtureAssetUrl: "/models/fixtures/gondola-double.glb" });
  assert.equal(wideProduct.facings, 1);
  assert.ok(wideProduct.facingStep >= 0.24 + 0.025);

  const produce = computeStockingGrid([0.08, 0.12, 0.08], { fixtureAssetUrl: "/models/fixtures/produce-bin-wood.glb" });
  assert.equal(produce.physicalDepthRows, 2);
  assert.equal(produce.reserveDepthRows, 0);

  const fridge = computeStockingGrid([0.08, 0.23, 0.08], { fixtureAssetUrl: "/models/fixtures/dairy-fridge.glb" });
  assert.equal(fridge.physicalDepthRows, 2);
  assert.equal(fridge.reserveDepthRows, 0);
});

test("intelligent stocking supports pickup, reserve replenishment, return, out-of-stock, chunk unload/reload, and LOD transitions", async () => {
  await withCanvasStub(async () => {
    const scene = new T.Scene();
    const set = new T.Group();
    scene.add(set);

    const inventory = Object.create(null);
    const hits = [];
    const targets = Object.create(null);

    const res = await loadBlenderStore({
      scene,
      set,
      assets: makeStockingTestAssets(),
      catalog: {
        departments: [
          { id: "grocery", products: [{ id: "beans" }] },
          { id: "produce", products: [{ id: "apple" }] },
          { id: "dairy", products: [{ id: "milk" }] },
        ],
      },
      solid: () => {},
      targets,
      hits,
      inventory,
      checkouts: [],
      rig: new T.Group(),
      productDensity: "HIGH",
    });

    // Initial counts:
    // beans (gondola, 2 slots, 2 facings, 2 logical depth): 4 physical + 4 virtual reserve = 8 logical
    // apple (produce, 1 slot, 1 facing, 2 logical depth): 2 physical + 0 reserve = 2 logical
    // milk (dairy, 1 slot, 2 facings, 2 logical depth): 4 physical + 0 reserve = 4 logical
    let stats = res.getChunkStats();
    assert.equal(stats.logicalStockCount, 14);
    assert.equal(stats.physicalStockCount, 10);
    assert.equal(stats.virtualReserveCount, 4);
    assert.equal(inventory.beans.length, 4);
    assert.equal(inventory.apple.length, 2);
    assert.equal(inventory.milk.length, 4);

    // Verify stable placement IDs
    const beanIds = inventory.beans.map((p) => p.placementId);
    assert.equal(new Set(beanIds).size, 4);
    assert.ok(beanIds.every((id) => id.startsWith("beans|GONDOLA_01|")));

    // Helper simulating market.js takeStock / restoreStock
    const takenStack = [];
    const pickupBean = () => {
      const item = inventory.beans.pop();
      if (!item) return null;
      res.setProductInstanceTaken(item, true);
      const replenished = res.consumeReserve("beans");
      if (replenished) {
        res.setProductInstanceTaken(item, false);
        inventory.beans.push(item);
      }
      takenStack.push({ item, replenished });
      return item;
    };
    const returnBean = () => {
      const entry = takenStack.pop();
      if (!entry) return;
      if (entry.replenished) {
        res.returnReserve("beans");
      } else {
        res.setProductInstanceTaken(entry.item, false);
        inventory.beans.push(entry.item);
      }
    };

    // 1. Pickup 4 beans -> all 4 replenished from virtual reserve
    for (let i = 0; i < 4; i++) pickupBean();
    stats = res.getChunkStats();
    assert.equal(stats.virtualReserveCount, 0);
    assert.equal(stats.physicalStockCount, 10);
    assert.equal(stats.logicalStockCount, 10);
    assert.equal(inventory.beans.length, 4);

    // 2. Pickup remaining 4 beans -> reserve is 0, physical facings go empty (out-of-stock)
    for (let i = 0; i < 4; i++) {
      const takenItem = pickupBean();
      assert.equal(takenItem.taken, true);
    }
    stats = res.getChunkStats();
    assert.equal(stats.virtualReserveCount, 0);
    assert.equal(stats.physicalStockCount, 6); // only 2 apple + 4 milk remain
    assert.equal(stats.logicalStockCount, 6);
    assert.equal(inventory.beans.length, 0);
    assert.equal(pickupBean(), null); // Out of stock!

    // 3. Return 1 bean (unreplenished) -> physical facing reappears
    returnBean();
    stats = res.getChunkStats();
    assert.equal(stats.physicalStockCount, 7);
    assert.equal(stats.virtualReserveCount, 0);
    assert.equal(inventory.beans.length, 1);

    // Return remaining 7 beans -> 3 physical + 4 reserve restored
    for (let i = 0; i < 7; i++) returnBean();
    stats = res.getChunkStats();
    assert.equal(stats.physicalStockCount, 10);
    assert.equal(stats.virtualReserveCount, 4);
    assert.equal(stats.logicalStockCount, 14);

    // 4. Chunk unload/reload & LOD transitions preserve taken state and placementIds
    // Take 1 bean permanently (consume all 4 reserve + 1 physical = 5 pickups)
    for (let i = 0; i < 5; i++) pickupBean();
    assert.equal(res.getChunkStats().physicalStockCount, 9);

    const cam = new T.PerspectiveCamera(60, 1.5, 0.1, 100);
    // Look away from all chunks (chunk unload)
    cam.position.set(0, 1.6, 50);
    cam.lookAt(0, 1.6, 100);
    cam.updateMatrixWorld(true);
    res.updateSpatialChunks(cam);
    let culledStats = res.getChunkStats();
    assert.equal(culledStats.visibleChunks, 0);
    assert.equal(culledStats.visibleProductInstances, 0);
    assert.equal(culledStats.submittedTriangleCount, 0);
    assert.equal(culledStats.physicalStockCount, 9);

    // Look directly at gondola (2, 0.8, 2) at close range (1.02m) -> chunk defaults to LOD 1 (no whole-chunk LOD0)
    cam.position.set(2, 1.0, 3.0);
    cam.lookAt(2, 0.8, 2);
    cam.updateMatrixWorld(true);
    res.updateSpatialChunks(cam);
    const nearStats = res.getChunkStats();
    assert.equal(nearStats.lod0Count, 0);
    assert.equal(nearStats.lod1Count, 3);
    assert.equal(nearStats.submittedTriangleCount, 3 * 40);

    // Actively inspecting 1 specific bean promotes ONLY that bean to LOD 0
    const inspectedId = inventory.beans[0].placementId;
    res.updateSpatialChunks(cam, inspectedId);
    const inspectedStats = res.getChunkStats();
    assert.equal(inspectedStats.lod0Count, 1);
    assert.equal(inspectedStats.lod1Count, 2);
    assert.equal(inspectedStats.submittedTriangleCount, 1 * 100 + 2 * 40);

    // Move back to LOD 1 distance (~5m) without active inspection -> all 3 in LOD 1
    cam.position.set(2, 1.0, 7.0);
    cam.lookAt(2, 0.8, 2);
    cam.updateMatrixWorld(true);
    res.updateSpatialChunks(cam, null);
    const lod1Stats = res.getChunkStats();
    assert.equal(lod1Stats.lod0Count, 0);
    assert.equal(lod1Stats.lod1Count, 3);
    assert.equal(lod1Stats.submittedTriangleCount, 3 * 40);

    // Move back to LOD 2 distance (~15m)
    cam.position.set(2, 1.0, 17.0);
    cam.lookAt(2, 0.8, 2);
    cam.updateMatrixWorld(true);
    res.updateSpatialChunks(cam);
    const lod2Stats = res.getChunkStats();
    assert.equal(lod2Stats.lod2Count, 3);
    assert.equal(lod2Stats.submittedTriangleCount, 3 * 12);

    // Placement IDs remained unchanged throughout
    assert.deepEqual(inventory.beans.map((p) => p.placementId).sort(), beanIds.slice(0, 3).sort());
  });
});
