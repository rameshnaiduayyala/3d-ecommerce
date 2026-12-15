import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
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

function makeBoxGltf(w = 0.2, h = 0.25, d = 0.2) {
  const geo = new T.BoxGeometry(w, h, d);
  geo.translate(0, h * 0.5, 0); // bottom-center origin
  geo.computeBoundingBox();
  const mat = new T.MeshStandardMaterial({ name: "Mat_ProdLabel" });
  const mesh = new T.Mesh(geo, mat);
  const scene = new T.Group();
  scene.add(mesh);
  return { scene };
}

function makeAssets() {
  const layout = {
    shellAssetUrl: "/models/shell.glb",
    interactiveAssets: { trolley: "/models/trolley.glb" },
    objects: [
      {
        objectId: "GONDOLA_NEAR",
        departmentId: "GROCERIES",
        assetUrl: "/models/fixtures/gondola-double.glb",
        position: [2, 0, 2],
        rotation: [0, 0, 0],
        collisionBounds: { center: [2, 0, 2], size: [1.2, 2, 0.6] },
      },
      {
        objectId: "GONDOLA_FAR",
        departmentId: "SNACKS",
        assetUrl: "/models/fixtures/gondola-double.glb",
        position: [22, 0, 22],
        rotation: [0, 0, 0],
        collisionBounds: { center: [22, 0, 22], size: [1.2, 2, 0.6] },
      },
    ],
  };

  const makeFixture = () => {
    const g = new T.Group();
    const slot = new T.Object3D();
    slot.name = "Slot_Front_01";
    slot.position.set(0, 1.0, 0);
    g.add(slot);
    return { scene: g };
  };

  const prodManifest = {
    products: {
      pasta: {
        targetDimensions: [0.2, 0.25, 0.2],
        scale: [1, 1, 1],
        lods: {
          lod0: "/models/products/lod0/box.glb",
          lod1: "/models/products/lod1/box.glb",
          lod2: "/models/products/lod2/box.glb",
        },
      },
      chips: {
        targetDimensions: [0.2, 0.25, 0.2],
        scale: [1, 1, 1],
        lods: {
          lod0: "/models/products/lod0/box.glb",
          lod1: "/models/products/lod1/box.glb",
          lod2: "/models/products/lod2/box.glb",
        },
      },
    },
  };

  const glbMap = {
    "/models/shell.glb": { scene: new T.Group() },
    "/models/trolley.glb": { scene: new T.Group() },
    "/models/fixtures/gondola-double.glb": makeFixture(),
    "/models/products/lod0/box.glb": makeBoxGltf(),
    "/models/products/lod1/box.glb": makeBoxGltf(),
    "/models/products/lod2/box.glb": makeBoxGltf(),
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

test("chunk-based InstancedMesh picking eliminates proxy meshes and respects visibility, LOD, reach, and taken state", async () => {
  await withCanvasStub(async () => {
    const scene = new T.Scene();
    const set = new T.Group();
    scene.add(set);

    const hits = [];
    const inventory = Object.create(null);
    const targets = Object.create(null);

    const res = await loadBlenderStore({
      scene,
      set,
      assets: makeAssets(),
      catalog: {
        departments: [
          { id: "grocery", products: [{ id: "pasta", dims: [0.2, 0.25, 0.2] }] },
          { id: "snacks", products: [{ id: "chips", dims: [0.2, 0.25, 0.2] }] },
        ],
      },
      solid: () => {},
      targets,
      hits,
      inventory,
      checkouts: [],
      rig: new T.Group(),
    });

    // Zero per-product raycast proxy meshes in hits or scene
    assert.equal(hits.length, 0);
    let proxyCountInScene = 0;
    scene.traverse((o) => {
      if (o.userData?.assetCategory === "proxy") proxyCountInScene++;
    });
    assert.equal(proxyCountInScene, 0);

    // Camera looking directly at pasta at (2, 1.12, 2) from (2, 1.12, 3.5) -> LOD 0
    const cam = new T.PerspectiveCamera(60, 1.5, 0.1, 100);
    cam.position.set(2, 1.12, 3.5);
    cam.lookAt(2, 1.12, 2);
    cam.updateMatrixWorld(true);
    res.updateSpatialChunks(cam);

    const ray = new T.Raycaster();
    ray.far = 3.0;
    ray.setFromCamera(new T.Vector2(0, 0), cam);

    const rigPos = new T.Vector3(2, 0, 3.2);
    const picked = res.pickProduct(ray, cam.position, rigPos, 2.75);
    assert.ok(picked, "should pick pasta via InstancedMesh");
    assert.equal(picked.placement.id, "pasta");
    const expectedPlacementId = picked.placement.placementId;

    const stats = res.getChunkStats();
    assert.equal(stats.pickStats.proxyMeshCount, 0);
    assert.equal(stats.pickStats.candidateChunks, 1); // Only GONDOLA_NEAR chunk, not GONDOLA_FAR
    assert.equal(stats.pickStats.candidateMeshes, 1); // Only active LOD 0 InstancedMesh

    // Out-of-reach check: rig is 10m away
    const farPicked = res.pickProduct(ray, cam.position, new T.Vector3(2, 0, 12), 2.75);
    assert.equal(farPicked, null);

    // LOD transition to LOD 1 (~5m away) preserves placementId
    cam.position.set(2, 1.12, 7.0);
    cam.lookAt(2, 1.12, 2);
    cam.updateMatrixWorld(true);
    res.updateSpatialChunks(cam);
    ray.far = 7.0;
    ray.setFromCamera(new T.Vector2(0, 0), cam);
    const lod1Picked = res.pickProduct(ray, cam.position, new T.Vector3(2, 0, 5.5), 6.0);
    assert.ok(lod1Picked);
    assert.equal(lod1Picked.placement.placementId, expectedPlacementId);

    // Collected (taken) product cannot be picked
    res.setProductInstanceTaken(lod1Picked.placement, true);
    const afterTakenPicked = res.pickProduct(ray, cam.position, new T.Vector3(2, 0, 5.5), 6.0);
    assert.equal(afterTakenPicked, null);

    // Returned product can be picked again
    res.setProductInstanceTaken(lod1Picked.placement, false);
    const afterReturnPicked = res.pickProduct(ray, cam.position, new T.Vector3(2, 0, 5.5), 6.0);
    assert.ok(afterReturnPicked);
    assert.equal(afterReturnPicked.placement.placementId, expectedPlacementId);
  });
});
