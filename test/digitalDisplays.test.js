import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { mapStoreSettings } from "../mappers/store.mapper.js";
import { mapCategoryTree } from "../mappers/category.mapper.js";
import { collectDisplayBanners, createDigitalDisplayBoards } from "../features/store/digitalDisplays.js";
import { createRefCountedTextureCache } from "../engine/textureCache.js";

test("mapStoreSettings & mapCategoryTree extract heroBanners and categoryBannerImage(s)", () => {
  const settings = mapStoreSettings({
    storeName: "Vanom",
    metadata: {
      heroBanners: [
        {
          id: "hb-1",
          imageUrl: "https://cdn.example/hero1.webp",
          title: "Fresh Produce",
          cta: { type: "category", categoryId: "cat-1" },
        },
      ],
    },
  });
  assert.equal(settings.heroBanners.length, 1);
  assert.equal(settings.heroBanners[0].categoryId, "cat-1");

  const tree = mapCategoryTree([
    {
      id: "cat-1",
      name: "Groceries & Daily Needs",
      categoryBannerImage: "https://assets.raphaedgeai.com/categoriesbanners/d410ef7f.webp",
      children: [
        {
          id: "cat-2",
          name: "Spices & Masalas",
          categoryBannerImage: null,
          categoryBannerImages: ["https://cdn.example/spices.webp"],
        },
      ],
    },
  ]);

  assert.equal(tree[0].categoryBannerImage, "https://assets.raphaedgeai.com/categoriesbanners/d410ef7f.webp");
  assert.deepEqual(tree[0].children[0].categoryBannerImages, ["https://cdn.example/spices.webp"]);

  const banners = collectDisplayBanners({ storeSettings: settings, categoryTree: tree });
  assert.equal(banners.length, 3);
  assert.equal(banners[2].categoryId, "cat-1");
});

test("createDigitalDisplayBoards hides when empty, caches textures, rotates banners, and exposes CTA", () => {
  const set = new T.Group();
  const emptyDisplays = createDigitalDisplayBoards({ set, storeSettings: null, categoryTree: [] });
  assert.equal(emptyDisplays.root.visible, false);
  assert.equal(emptyDisplays.screens.length, 0);

  const cache = createRefCountedTextureCache();
  const fakeAssets = {
    loadTexture(url) {
      const tex = new T.Texture();
      tex.name = url;
      return tex;
    },
  };
  const displays = createDigitalDisplayBoards({
    set,
    storeSettings: {
      storeName: "Vanom",
      heroBanners: [
        { id: "b1", imageUrl: "https://cdn.example/1.webp", title: "Tea", ctaType: "product", productId: "p-1" },
        { id: "b2", imageUrl: "https://cdn.example/2.webp", title: "Snacks", ctaType: "category", categoryId: "c-2" },
      ],
    },
    assets: fakeAssets,
    textureCache: cache,
    rotationIntervalSec: 5.0,
  });

  assert.equal(displays.screens.length, 3);
  assert.equal(cache.getStats().activeTextures, 2);
  assert.equal(displays.getBannerAction(displays.screens[0]).productId, "p-1");

  // Rotate after 5 seconds + 0.45s fade transition
  displays.update(5.1);
  displays.update(0.3);
  assert.equal(displays.getBannerAction(displays.screens[0]).categoryId, "c-2");
  displays.update(0.3);

  displays.dispose();
  assert.equal(cache.getStats().activeTextures, 0);
});

test("createDigitalDisplayBoards mounts per-department categoryBannerImage displays when rackAssignments exist", () => {
  const set = new T.Group();
  const cache = createRefCountedTextureCache();
  const fakeAssets = {
    loadTexture(url) {
      const tex = new T.Texture();
      tex.name = url;
      return tex;
    },
  };
  const tree = mapCategoryTree([
    {
      id: "dept-groceries",
      name: "Groceries & Daily Needs",
      categoryBannerImage: "https://assets.raphaedgeai.com/categoriesbanners/d410ef7f.webp",
      categoryBannerImages: [
        "https://assets.raphaedgeai.com/categoriesbanners/d410ef7f.webp",
        "https://assets.raphaedgeai.com/categoriesbanners/0c6c7ea5.webp",
      ],
    },
  ]);
  const rackAssignments = new Map([
    ["RACK_01", { departmentId: "dept-groceries", position: [-2.0, 0, -3.0] }],
  ]);
  const displays = createDigitalDisplayBoards({
    set,
    categoryTree: tree,
    rackAssignments,
    assets: fakeAssets,
    textureCache: cache,
  });

  // 3 main boards + 1 department board
  assert.equal(displays.screens.length, 4);
  const deptScreen = displays.screens[3];
  assert.equal(deptScreen.name, "DigitalDisplay_Dept_dept-groceries_Screen");
  assert.equal(displays.getBannerAction(deptScreen).categoryId, "dept-groceries");
  displays.dispose();
});
