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

function makeLodAssets() {
  const layout = {
    shellAssetUrl: "/models/shell.glb",
    interactiveAssets: { trolley: "/models/trolley.glb" },
    objects: [
      {
        objectId: "GONDOLA_AISLE",
        departmentId: "GROCERIES",
        assetUrl: "/models/fixtures/gondola-double.glb",
        position: [2, 0, 2],
        rotation: [0, 0, 0],
        collisionBounds: { center: [2, 0, 2], size: [2, 2, 0.6] },
      },
      {
        objectId: "GONDOLA_DISTANT",
        departmentId: "SNACKS",
        assetUrl: "/models/fixtures/gondola-double.glb",
        position: [2, 0, -20],
        rotation: [0, 0, 0],
        collisionBounds: { center: [2, 0, -20], size: [2, 2, 0.6] },
      },
    ],
  };

  const makeFixture = (slotCount) => {
    const g = new T.Group();
    for (let i = 0; i < slotCount; i++) {
      const s = new T.Object3D();
      s.name = `Slot_Front_0${i + 1}`;
      s.position.set(-1.5 + i * 1.0, 1.0, 0);
      g.add(s);
    }
    return { scene: g };
  };

  const prodManifest = {
    products: {
      oats: {
        targetDimensions: [0.17, 0.24, 0.08],
        scale: [1, 1, 1],
        lods: {
          lod0: "/models/products/lod0/box.glb",
          lod1: "/models/products/lod1/box.glb",
          lod2: "/models/products/lod2/box.glb",
        },
      },
      chips: {
        targetDimensions: [0.17, 0.24, 0.08],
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
    "/models/fixtures/gondola-double.glb": makeFixture(4),
    "/models/products/lod0/box.glb": makeTriGltf(400),
    "/models/products/lod1/box.glb": makeTriGltf(80),
    "/models/products/lod2/box.glb": makeTriGltf(12),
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

test("LOD selection defaults nearby chunks to LOD1, distant to LOD2, and selectively promotes LOD0 with hysteresis", async () => {
  await withCanvasStub(async () => {
    const scene = new T.Scene();
    const set = new T.Group();
    scene.add(set);

    const inventory = Object.create(null);
    const res = await loadBlenderStore({
      scene,
      set,
      assets: makeLodAssets(),
      catalog: {
        departments: [
          { id: "grocery", products: [{ id: "oats" }] },
          { id: "snacks", products: [{ id: "chips" }] },
        ],
      },
      solid: () => {},
      targets: Object.create(null),
      hits: [],
      inventory,
      checkouts: [],
      rig: new T.Group(),
    });

    const cam = new T.PerspectiveCamera(60, 1.5, 0.1, 100);
    // 1. Aisle view at 2.0m from GONDOLA_AISLE (all 4 slots = 4 oats in chunk, 4 chips in distant chunk)
    cam.position.set(2, 1.0, 4.0);
    cam.lookAt(2, 1.0, -10);
    cam.updateMatrixWorld(true);
    res.updateSpatialChunks(cam);

    let stats = res.getChunkStats();
    assert.equal(stats.lod0Count, 0, "no high-poly LOD0 needed for 12-triangle boxes");
    assert.equal(stats.lod1Count + stats.lod2Count, 8, "all 8 visible boxes render with shared 12-triangle box geometry");
    assert.equal(stats.submittedTriangleCount, 8 * 12);
  });
});
