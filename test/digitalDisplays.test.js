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
          cta: { type: "category", categoryId: "cat-2" },
        },
      ],
    },
  });
  assert.equal(settings.heroBanners.length, 1);
  assert.equal(settings.heroBanners[0].categoryId, "cat-2");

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
  // Child category CTA resolves to root department cat-1 for valid in-store navigation
  assert.equal(banners[0].categoryId, "cat-1");
  assert.equal(banners[2].categoryId, "cat-1");
});

test("createDigitalDisplayBoards mounts entrance & optional checkout, preserves aspect ratio, caches textures, and pauses when not visible", () => {
  const set = new T.Group();
  const emptyDisplays = createDigitalDisplayBoards({ set, storeSettings: null, categoryTree: [] });
  assert.equal(emptyDisplays.root.visible, false);
  assert.equal(emptyDisplays.screens.length, 0);

  const cache = createRefCountedTextureCache();
  const fakeAssets = {
    loadTexture(url, { onLoad } = {}) {
      const tex = new T.Texture();
      tex.name = url;
      tex.image = url.includes("1.webp") ? { width: 1200, height: 1200 } : { width: 1920, height: 1080 };
      onLoad?.(tex);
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
    checkoutPosition: [-3.8, 0, 4.2],
    assets: fakeAssets,
    textureCache: cache,
    rotationIntervalSec: 5.0,
  });

  // 1 main entrance + 1 optional checkout display
  assert.equal(displays.screens.length, 2);
  assert.equal(displays.screens[0].name, "DigitalDisplay_Entrance_Screen");
  assert.equal(displays.screens[1].name, "DigitalDisplay_Checkout_Screen");
  assert.equal(cache.getStats().activeTextures, 2);

  // Entrance screen preserves 1:1 image aspect ratio cleanly within its slim maxH budget (0.81 x 0.81)
  assert.ok(Math.abs(displays.screens[0].scale.x - displays.screens[0].scale.y) < 0.001);
  assert.equal(displays.getBannerAction(displays.screens[0]).productId, "p-1");

  // Off-screen camera pauses rotation updates cleanly
  const camAway = new T.PerspectiveCamera(60, 1.5, 0.1, 100);
  camAway.position.set(0, 1.65, 9.0);
  camAway.lookAt(0, 1.65, 20.0);
  camAway.updateMatrixWorld();
  displays.update(6.0, camAway);
  displays.update(0.4, camAway);
  assert.equal(displays.getBannerAction(displays.screens[0]).productId, "p-1");

  // Camera facing entrance screen resumes banner rotation after 5s + fade
  displays.update(5.1);
  displays.update(0.3);
  assert.equal(displays.getBannerAction(displays.screens[0]).categoryId, "c-2");
  displays.update(0.3);

  displays.dispose();
  assert.equal(cache.getStats().activeTextures, 0);
});

test("createDigitalDisplayBoards mounts selected department displays above racks with mounting hardware", () => {
  const set = new T.Group();
  const cache = createRefCountedTextureCache();
  const fakeAssets = {
    loadTexture(url) {
      const tex = new T.Texture();
      tex.name = url;
      tex.image = { width: 1600, height: 900 };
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
    ["LEFT_W_01", { departmentId: "dept-groceries", position: [-5.68, 0, -4.8], rotation: [0, Math.PI / 2, 0] }],
  ]);
  const displays = createDigitalDisplayBoards({
    set,
    categoryTree: tree,
    rackAssignments,
    assets: fakeAssets,
    textureCache: cache,
  });

  // 1 entrance board + 1 department board (no checkoutPosition => checkout board omitted)
  assert.equal(displays.screens.length, 2);
  const deptScreen = displays.screens[1];
  assert.equal(deptScreen.name, "DigitalDisplay_Dept_dept-groceries_Screen");
  assert.equal(displays.getBannerAction(deptScreen).categoryId, "dept-groceries");
  // Verify physical mounting bracket hardware exists on department display
  assert.ok(displays.root.getObjectByName("DigitalDisplay_Dept_dept-groceries_WallArm"));
  assert.ok(displays.root.getObjectByName("DigitalDisplay_Entrance_CeilingRod_1"));
  displays.dispose();
});
