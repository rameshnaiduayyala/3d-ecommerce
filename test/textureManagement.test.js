import test from "node:test";
import assert from "node:assert/strict";
import { createRefCountedTextureCache, estimateTextureBytes } from "../engine/textureCache.js";
import { buildProductTextureAtlas, PRODUCT_BOX_TRIANGLES } from "../features/products/productBox.js";

test("createRefCountedTextureCache tracks refCount, estimates GPU memory, and disposes only at zero", () => {
  const cache = createRefCountedTextureCache();
  let disposedCount = 0;
  const fakeTex = {
    image: { width: 1024, height: 1024 },
    dispose() {
      disposedCount += 1;
    },
  };

  const t1 = cache.acquire("atlas:0", () => fakeTex);
  const t2 = cache.acquire("atlas:0", () => fakeTex);
  assert.equal(t1, t2);
  assert.equal(cache.getRefCount("atlas:0"), 2);

  const stats = cache.getStats();
  assert.equal(stats.activeTextures, 1);
  assert.equal(stats.estimatedBytes, estimateTextureBytes(1024, 1024, { mipmaps: true }));

  assert.equal(cache.release("atlas:0"), false);
  assert.equal(disposedCount, 0);
  assert.equal(cache.release("atlas:0"), true);
  assert.equal(disposedCount, 1);
  assert.equal(cache.getStats().activeTextures, 0);
});

test("buildProductTextureAtlas bounds page size, deduplicates URLs, preserves aspect, and limits concurrency", async () => {
  assert.equal(PRODUCT_BOX_TRIANGLES, 12);

  let active = 0;
  let maxObservedConcurrency = 0;

  const products = [
    { id: "p1", primaryImage: "https://cdn.example/a.jpg", color: "#ffffff" },
    { id: "p2", primaryImage: "https://cdn.example/a.jpg", color: "#ffffff" }, // duplicate
    { id: "p3", primaryImage: "https://cdn.example/b.jpg", color: "#ffffff" },
    { id: "p4", primaryImage: "https://cdn.example/c.jpg", color: "#ffffff" },
    { id: "p5", primaryImage: "https://cdn.example/d.jpg", color: "#ffffff" },
    { id: "p6", primaryImage: "https://cdn.example/e.jpg", color: "#ffffff" },
    { id: "p7", primaryImage: "https://cdn.example/f.jpg", color: "#ffffff" },
  ];

  const atlas = await buildProductTextureAtlas(products, {
    cellSize: 128,
    maxPageSize: 256, // max 4 cells per page -> 6 unique URLs need 2 pages!
    maxConcurrency: 2,
    async imageLoader(url) {
      active += 1;
      maxObservedConcurrency = Math.max(maxObservedConcurrency, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return { naturalWidth: url.endsWith("a.jpg") ? 400 : 200, naturalHeight: 400 };
    },
  });

  assert.ok(maxObservedConcurrency <= 2, `Expected concurrency <= 2, got ${maxObservedConcurrency}`);
  assert.equal(atlas.uniqueImageCount, 6);
  assert.equal(atlas.duplicateCount, 1);
  assert.equal(atlas.pageCount, 2);
  assert.deepEqual(atlas.uvRectById.get("p1"), atlas.uvRectById.get("p2"));
  assert.equal(atlas.pageIndexById.get("p1"), atlas.pageIndexById.get("p2"));
  assert.equal(atlas.aspectById.get("p1"), 1.0);
  assert.equal(atlas.aspectById.get("p3"), 0.5);
  assert.ok(atlas.estimatedBytes > 0);
});
