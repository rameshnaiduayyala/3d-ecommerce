import test from "node:test";
import assert from "node:assert/strict";
import { mapStoreSettings } from "../mappers/store.mapper.js";
import { mapCategoryTree } from "../mappers/category.mapper.js";
import { mapProduct } from "../mappers/product.mapper.js";
import { createCatalogStore } from "../stores/catalogStore.js";

test("mapStoreSettings extracts public store fields", () => {
  const mapped = mapStoreSettings({
    storeName: "Shombo LLC",
    storeTagline: "Fresh Groceries",
    logoUrl: "https://cdn.example.com/logo.png",
    defaultCurrency: "USD",
    isMaintenanceMode: false,
    maintenanceMessage: null,
    email: "internal@example.com",
  });
  assert.deepEqual(mapped, {
    storeName: "Shombo LLC",
    storeTagline: "Fresh Groceries",
    logoUrl: "https://cdn.example.com/logo.png",
    defaultCurrency: "USD",
    isMaintenanceMode: false,
    maintenanceMessage: null,
    heroBanners: [],
  });
});

test("mapCategoryTree maps and sorts categories recursively", () => {
  const tree = mapCategoryTree([
    {
      id: "cat-b",
      name: "Beverages",
      slug: "beverages",
      parentId: null,
      sortOrder: 2,
      isActive: true,
      count: 10,
      directCount: 2,
      imageUrl: "https://img/bev.png",
      children: [],
    },
    {
      id: "cat-a",
      name: "Groceries",
      slug: "groceries",
      parentId: null,
      sortOrder: 1,
      isActive: true,
      count: 20,
      directCount: 0,
      imageUrl: "https://img/groc.png",
      children: [
        { id: "sub-2", name: "Oils", slug: "oils", parentId: "cat-a", sortOrder: 2, count: 5, directCount: 5 },
        { id: "sub-1", name: "Spices", slug: "spices", parentId: "cat-a", sortOrder: 1, count: 15, directCount: 15 },
      ],
    },
  ]);

  assert.equal(tree[0].id, "cat-a");
  assert.equal(tree[1].id, "cat-b");
  assert.equal(tree[0].children[0].id, "sub-1");
  assert.equal(tree[0].children[1].id, "sub-2");
});

test("mapProduct sorts images, resolves country stock/price without global fallback, filters inactive variants, and strips costPrice", () => {
  const raw = {
    id: "prod-1",
    categoryId: "cat-spices",
    name: "Cumin Powder",
    slug: "cumin-powder",
    sku: "VAN-001",
    type: "VARIABLE",
    basePrice: "18",
    costPrice: "7.50",
    stock: 999, // Global stock must be ignored when countries[] is present
    images: [
      { id: "i2", url: "https://img/second.webp", sortOrder: 2 },
      { id: "i0", url: "https://img/primary.webp", sortOrder: 0 },
      { id: "i1", url: "https://img/first.webp", sortOrder: 1 },
    ],
    countries: [
      { id: "c-us", countryId: "us", country: "United States", currency: "USD", price: "18", oldPrice: "25", stock: 0, isAvailable: true },
      { id: "c-ca", countryId: "ca", country: "Canada", currency: "CAD", price: "24", oldPrice: "32", stock: 50, isAvailable: true },
    ],
    variants: [
      {
        id: "v-active",
        productId: "prod-1",
        sku: "VAN-001-V1",
        name: "400g",
        costPrice: "4.00",
        stock: 500,
        isActive: true,
        countries: [
          { id: "vc-us", countryId: "us", country: "United States", currency: "USD", price: "35", oldPrice: "50", stock: 60, isAvailable: true },
        ],
      },
      {
        id: "v-inactive",
        productId: "prod-1",
        sku: "VAN-001-V2",
        name: "Old Pack",
        isActive: false,
        countries: [],
      },
    ],
  };

  const usMapped = mapProduct(raw, { country: "United States", currency: "USD" });
  assert.equal(usMapped.primaryImage, "https://img/primary.webp");
  assert.equal("costPrice" in usMapped, false);
  // US country stock is 0 even though global stock is 999!
  assert.equal(usMapped.availability.stock, 0);
  assert.equal(usMapped.availability.inStock, false);
  assert.equal(usMapped.availability.price, 18);
  assert.equal(usMapped.availability.currency, "USD");
  // Only active variants preserved, costPrice stripped, variant country stock used (60, not 500)
  assert.equal(usMapped.variants.length, 1);
  assert.equal("costPrice" in usMapped.variants[0], false);
  assert.equal(usMapped.variants[0].availability.stock, 60);
  assert.equal(usMapped.variants[0].availability.price, 35);
});

test("CatalogStore deduplicates concurrent requests, caches by category, and tracks loading/error states", async () => {
  let storeCalls = 0;
  let catCalls = 0;
  let prodCalls = 0;

  const store = createCatalogStore({
    storeService: {
      async getSettings() {
        storeCalls++;
        return { storeName: "Shombo LLC", defaultCurrency: "USD" };
      },
    },
    categoryService: {
      async getTree() {
        catCalls++;
        return [{ id: "c1", name: "Spices", slug: "spices", sortOrder: 1, children: [] }];
      },
    },
    productService: {
      async getByCategory({ categoryId }) {
        prodCalls++;
        if (categoryId === "bad") throw new Error("Category failed");
        return {
          items: [{ id: "p1", name: "Cumin", countries: [{ country: "United States", currency: "USD", price: "10", stock: 5 }] }],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1, nextCursor: null },
        };
      },
    },
  });

  // Concurrent deduplication
  await Promise.all([store.loadStore(), store.loadStore()]);
  await Promise.all([store.loadCategories(), store.loadCategories()]);
  await Promise.all([
    store.loadCategoryProducts({ categoryId: "c1", page: 1, limit: 20 }),
    store.loadCategoryProducts({ categoryId: "c1", page: 1, limit: 20 }),
  ]);

  assert.equal(storeCalls, 1);
  assert.equal(catCalls, 1);
  assert.equal(prodCalls, 1);

  // Cached hit on subsequent call
  const cached = await store.loadCategoryProducts({ categoryId: "c1", page: 1, limit: 20 });
  assert.equal(cached.items.length, 1);
  assert.equal(prodCalls, 1);

  // Error state tracking
  await assert.rejects(() => store.loadCategoryProducts({ categoryId: "bad" }), /Category failed/);
  const badState = store.getCategoryProductsState("bad");
  assert.equal(badState.loading, false);
  assert.equal(badState.error?.message, "Category failed");
});
