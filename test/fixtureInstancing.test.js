import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { loadBlenderStore, isAnimatedOrInteractiveFixtureNode } from "../scene/blenderStore.js";
import { createDoorController } from "../scene/doorController.js";

function makeMockGltf(buildFn) {
  const scene = new T.Group();
  buildFn(scene);
  return { scene };
}

function makeFixtureAssets() {
  const sharedGeoA = new T.BoxGeometry(1, 2, 0.5);
  const sharedGeoB = new T.BoxGeometry(0.9, 0.04, 0.4);
  const sharedMatMain = new T.MeshStandardMaterial({ name: "Mat_Gondola", color: 0xcccccc });
  const sharedMatGlass = new T.MeshStandardMaterial({ name: "Mat_DisplayGlass", color: 0xaecacd });

  const shellGltf = makeMockGltf((g) => {
    const wall = new T.Mesh(new T.PlaneGeometry(40, 50), new T.MeshStandardMaterial({ name: "Mat_ShellWall" }));
    g.add(wall);
  });

  const gondolaGltf = makeMockGltf((g) => {
    const frame = new T.Mesh(sharedGeoA, sharedMatMain);
    frame.name = "Gondola_Frame";
    const shelf1 = new T.Mesh(sharedGeoB, sharedMatMain);
    shelf1.name = "Shelf_01";
    shelf1.position.set(0, 0.6, 0.2);
    const slot = new T.Object3D();
    slot.name = "Slot_Front_01";
    slot.position.set(0, 0.62, 0.25);
    g.add(frame, shelf1, slot);
  });

  const fridgeGltf = makeMockGltf((g) => {
    const cabinet = new T.Mesh(sharedGeoA, sharedMatMain);
    cabinet.name = "Fridge_Cabinet";
    const door = new T.Group();
    door.name = "DairyFridge_Door_Left";
    door.position.set(-0.4, 1.0, 0.3);
    const doorGlass = new T.Mesh(sharedGeoB, sharedMatGlass);
    doorGlass.name = "Door_Glass";
    door.add(doorGlass);
    const slot = new T.Object3D();
    slot.name = "Slot_Front_01";
    slot.position.set(0, 0.8, 0.1);
    g.add(cabinet, door, slot);
  });

  const checkoutGltf = makeMockGltf((g) => {
    const counter = new T.Mesh(sharedGeoA, sharedMatMain);
    counter.name = "Checkout_Body";
    const conveyor = new T.Mesh(sharedGeoB, sharedMatMain);
    conveyor.name = "Checkout_Conveyor";
    g.add(counter, conveyor);
  });

  const layout = {
    shellAssetUrl: "/models/shell.glb",
    interactiveAssets: {
      checkoutStation: "/models/interactive/checkout-station.glb",
      trolley: "/models/interactive/trolley.glb",
    },
    objects: [
      // 4 gondolas in chunk (0, 0)
      ...Array.from({ length: 4 }, (_, i) => ({
        objectId: `GONDOLA_A_${i}`,
        departmentId: "GROCERIES",
        assetUrl: "/models/fixtures/gondola-double.glb",
        position: [1 + i * 1.2, 0, 2],
        rotation: [0, 0, 0],
        collisionBounds: { center: [1 + i * 1.2, 0, 2], size: [1, 2, 0.6] },
      })),
      // 2 gondolas in chunk (1, 1)
      ...Array.from({ length: 2 }, (_, i) => ({
        objectId: `GONDOLA_B_${i}`,
        departmentId: "GROCERIES",
        assetUrl: "/models/fixtures/gondola-double.glb",
        position: [12 + i * 1.2, 0, 12],
        rotation: [0, Math.PI * 0.5, 0],
        collisionBounds: { center: [12 + i * 1.2, 0, 12], size: [1, 2, 0.6] },
      })),
      // 2 dairy fridges with animated doors
      ...Array.from({ length: 2 }, (_, i) => ({
        objectId: `DAIRY_${i}`,
        departmentId: "DAIRY",
        assetUrl: "/models/fixtures/dairy-fridge.glb",
        position: [2 + i * 1.6, 0, 5],
        rotation: [0, 0, 0],
        collisionBounds: { center: [2 + i * 1.6, 0, 5], size: [1.4, 2, 0.8] },
      })),
      // 1 checkout station (kept un-instanced)
      {
        objectId: "CHECKOUT_01",
        departmentId: "CHECKOUT",
        assetUrl: "/models/fixtures/checkout-counter.glb",
        position: [-5, 0, 15],
        rotation: [0, 0, 0],
        collisionBounds: { center: [-5, 0, 15], size: [1.5, 1, 2.5] },
      },
    ],
  };

  const glbMap = {
    "/models/shell.glb": shellGltf,
    "/models/fixtures/gondola-double.glb": gondolaGltf,
    "/models/fixtures/dairy-fridge.glb": fridgeGltf,
    "/models/interactive/checkout-station.glb": checkoutGltf,
    "/models/interactive/trolley.glb": makeMockGltf(() => {}),
  };

  return {
    manifest: {
      architecture: {
        shell: { url: "/models/shell.glb" },
        trolley: { url: "/models/interactive/trolley.glb" },
      },
    },
    async loadJSON(url) {
      if (url === "/models/layout.json") return layout;
      if (url === "/models/products/product-asset-manifest.json") return null;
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
        if (obj.name.startsWith("Slot_")) {
          obj.visible = false;
        } else if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      return clone;
    },
    loadTexture() {
      return null;
    },
  };
}

test("isAnimatedOrInteractiveFixtureNode identifies doors, lids, conveyors, and wheels", () => {
  assert.equal(isAnimatedOrInteractiveFixtureNode({ name: "DairyFridge_Door_Left" }), true);
  assert.equal(isAnimatedOrInteractiveFixtureNode({ name: "Freezer_Lid_Right" }), true);
  assert.equal(isAnimatedOrInteractiveFixtureNode({ name: "BakeryCounter_Door_Left" }), true);
  assert.equal(isAnimatedOrInteractiveFixtureNode({ name: "Checkout_Conveyor" }), true);
  assert.equal(isAnimatedOrInteractiveFixtureNode({ name: "Trolley_Wheel_FL" }), true);
  assert.equal(isAnimatedOrInteractiveFixtureNode({ name: "Gondola_Frame" }), false);
});

test("static fixture instancing batches static meshes by chunk and shadow settings while preserving doors, slots, and collisions", async () => {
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
  try {
  const scene = new T.Scene();
  const set = new T.Group();
  scene.add(set);

  const collisions = [];
  const checkouts = [];
  const targets = Object.create(null);
  const inventory = Object.create(null);
  const hits = [];
  const doorController = createDoorController();

  const res = await loadBlenderStore({
    scene,
    set,
    assets: makeFixtureAssets(),
    catalog: { departments: [] },
    solid: (x, z, w, d) => collisions.push({ x, z, w, d }),
    targets,
    hits,
    inventory,
    checkouts,
    rig: new T.Group(),
    doorController,
  });

  const stats = res.getChunkStats();
  assert.ok(stats.fixtureStats);
  // 6 gondolas + 2 fridges = 8 instanced fixtures; 1 checkout = uninstanced
  assert.equal(stats.fixtureStats.totalFixtures, 9);
  assert.equal(stats.fixtureStats.instancedFixtures, 8);
  assert.equal(stats.fixtureStats.uninstancedFixtures, 1);
  // 6 gondolas * 2 primitives = 12 original meshes -> batched into 2 chunks * 2 primitives = 4 batches
  assert.equal(stats.fixtureStats.gondolaOriginalMeshes, 12);
  assert.equal(stats.fixtureStats.gondolaInstancedBatches, 4);
  // 2 fridges * 1 static cabinet mesh = 2 original meshes -> 1 batch in chunk (0,0)
  // Total batches = 4 (gondolas) + 1 (fridge cabinets) = 5
  assert.equal(stats.fixtureStats.instancedBatches, 5);
  // 2 fridge doors + 2 checkout meshes = 4 interactive preserved meshes
  assert.equal(stats.fixtureStats.interactivePreservedMeshes, 4);

  // Verify original static meshes are hidden and no duplicate static geometry is visible
  const fixtureGroup = scene.getObjectByName("MarketLane_Fixtures");
  assert.equal(fixtureGroup.children.length, 9);
  let visibleInFixtureGroup = 0;
  fixtureGroup.traverse((o) => {
    if (o.isMesh && o.visible) visibleInFixtureGroup++;
  });
  // Only the 2 dairy fridge door glass meshes + 2 checkout meshes should remain visible
  assert.equal(visibleInFixtureGroup, 4);

  // Verify InstancedMeshes in MarketLane_FixtureChunks have valid bounding boxes/spheres
  const chunkRoot = scene.getObjectByName("MarketLane_FixtureChunks");
  assert.ok(chunkRoot);
  let instancedCount = 0;
  chunkRoot.traverse((o) => {
    if (o.isInstancedMesh) {
      instancedCount++;
      assert.ok(o.boundingBox && !o.boundingBox.isEmpty());
      assert.ok(o.boundingSphere && o.boundingSphere.radius > 0);
    }
  });
  assert.equal(instancedCount, 5);

  // Verify collisions and checkouts are preserved (9 fixtures + 1 trolley station)
  assert.equal(collisions.length, 10);
  assert.equal(checkouts.length, 1);
  assert.equal(checkouts[0].id, "CHECKOUT_01");

  // Verify animated doors are registered and toggleable
  assert.equal(doorController.doorHits.length, 2);
  assert.equal(doorController.toggleDoor("DAIRY_0_DairyFridge_Door_Left"), true);

  // Verify frustum culling updates fixture chunks without error
  const cam = new T.PerspectiveCamera(60, 1.6, 0.1, 100);
  cam.position.set(2, 1.6, 6);
  cam.lookAt(2, 1, 2);
  cam.updateMatrixWorld(true);
  res.updateSpatialChunks(cam);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
