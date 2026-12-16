import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createAssetManager } from "../engine/assetManager.js";

function makeFakeGltfScene() {
  const root = new T.Group();
  const geo = new T.BoxGeometry(1, 2, 0.5);
  const mat = new T.MeshStandardMaterial({ color: "#b58b62" });
  const body = new T.Mesh(geo, mat);
  body.name = "ShelfBody";
  const door = new T.Mesh(geo, mat);
  door.name = "DairyFridge_Door_Left";
  root.add(body, door);
  return { scene: root, geo, mat };
}

test("createAssetManager fetches & parses each unique GLB once, deduplicates concurrent calls, and shares geometry/material", async () => {
  let fetchCalls = 0;
  let parseCalls = 0;
  const { scene, geo, mat } = makeFakeGltfScene();

  const assets = createAssetManager({
    fetchFn: async () => {
      fetchCalls++;
      await new Promise((r) => setTimeout(r, 15));
      return {
        ok: true,
        status: 200,
        headers: { get: () => "model/gltf-binary" },
        arrayBuffer: async () => new ArrayBuffer(8),
      };
    },
    parseGLTF: async () => {
      parseCalls++;
      return { scene };
    },
  });

  // Concurrent requests for same URL must share 1 fetch and 1 parse
  const [a, b, c] = await Promise.all([
    assets.tryLoadGLB("/models/fixtures/bakery-shelf-wood.glb"),
    assets.tryLoadGLB("/models/fixtures/bakery-shelf-wood.glb"),
    assets.cloneCachedGLB("/models/fixtures/bakery-shelf-wood.glb"),
  ]);

  assert.equal(fetchCalls, 1);
  assert.equal(parseCalls, 1);
  assert.equal(a, b);
  assert.ok(c);

  // Subsequent clones hit cache with zero extra network/parse calls
  const d = await assets.cloneCachedGLB("/models/fixtures/bakery-shelf-wood.glb");
  const e = await assets.cloneCachedGLB("/models/fixtures/bakery-shelf-wood.glb");
  assert.equal(fetchCalls, 1);
  assert.equal(parseCalls, 1);

  // Independent transforms, shared geometry & material
  c.position.set(1, 0, 2);
  d.position.set(-3, 0, 4);
  c.getObjectByName("DairyFridge_Door_Left").rotation.y = 1.2;
  assert.notEqual(c.position.x, d.position.x);
  assert.equal(d.getObjectByName("DairyFridge_Door_Left").rotation.y, 0);
  assert.equal(c.getObjectByName("ShelfBody").geometry, geo);
  assert.equal(d.getObjectByName("ShelfBody").geometry, geo);
  assert.equal(e.getObjectByName("ShelfBody").material, mat);

  const st = assets.getStats();
  assert.equal(st.networkRequests, 1);
  assert.equal(st.parseCount, 1);
  assert.equal(st.dedupedHits, 2);
  assert.equal(st.cacheHits, 2);
  assert.equal(st.cachedGLBs, 1);

  let geoDisposed = false;
  let matDisposed = false;
  geo.dispose = () => { geoDisposed = true; };
  mat.dispose = () => { matDisposed = true; };
  assets.dispose();
  assert.equal(geoDisposed, true);
  assert.equal(matDisposed, true);
  assert.equal(assets.getStats().cachedGLBs, 0);
});

test("createAssetManager allows failed GLB requests to be retried", async () => {
  let attempt = 0;
  const { scene } = makeFakeGltfScene();
  const prevErr = console.error;
  console.error = () => {};

  try {
    const assets = createAssetManager({
      fetchFn: async () => {
        attempt++;
        if (attempt === 1) {
          return {
            ok: false,
            status: 503,
            statusText: "Service Unavailable",
            headers: { get: () => "text/plain" },
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => "model/gltf-binary" },
          arrayBuffer: async () => new ArrayBuffer(8),
        };
      },
      parseGLTF: async () => ({ scene }),
    });

    const first = await assets.tryLoadGLB("/models/fixtures/wall-rack.glb");
    assert.equal(first, null);
    assert.equal(assets.getLoadErrors().length, 1);

    const retry = await assets.tryLoadGLB("/models/fixtures/wall-rack.glb");
    assert.ok(retry?.scene);
    assert.equal(assets.getLoadErrors().length, 0);
    assert.equal(assets.getStats().failedRequests, 1);
    assert.equal(assets.getStats().networkRequests, 2);

    assets.dispose();
  } finally {
    console.error = prevErr;
  }
});
