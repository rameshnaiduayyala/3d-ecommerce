import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { loadCatalog, setDefaultCurrency } from "./catalog.js";
import { createCatalogStore } from "./store/catalogStore.js";
import { StoreExperience } from "./StoreExperience.jsx";

const sharedCatalogStore = createCatalogStore();

function collectFetchableCategoryIds(tree = []) {
  const ids = [];
  for (const root of tree) {
    if (!root || root.isActive === false) continue;
    const activeChildren = (root.children || []).filter((c) => c && c.isActive !== false);
    if (activeChildren.length === 0 || (root.directCount ?? 0) > 0) {
      if ((root.count ?? 0) > 0 || (root.directCount ?? 0) > 0) ids.push(root.id);
    }
    for (const ch of activeChildren) {
      if ((ch.count ?? 0) > 0) ids.push(ch.id);
    }
  }
  return [...new Set(ids)];
}

function buildApiCatalog(categoryTree = [], productsByCat = new Map(), fallbackCurrency = "USD") {
  const activeRoots = categoryTree.filter((r) => r && r.isActive !== false);
  const departments = [];
  const allProducts = [];
  const seenProdIds = new Set();

  for (const root of activeRoots) {
    const deptProducts = [];
    const catIds = [root.id, ...(root.children || []).filter((c) => c && c.isActive !== false).map((c) => c.id)];
    for (const cid of catIds) {
      const entry = productsByCat.get(cid);
      for (const p of entry?.items || []) {
        if (seenProdIds.has(p.id)) continue;
        seenProdIds.add(p.id);
        const normalized = {
          id: p.id,
          name: p.name,
          slug: p.slug,
          sku: p.sku,
          description: p.description || "",
          type: p.type || "SIMPLE",
          departmentId: root.id,
          categoryId: p.categoryId || cid,
          price: p.availability?.price ?? p.basePrice ?? 0,
          currency: p.availability?.currency ?? fallbackCurrency,
          stock: p.availability?.stock ?? 0,
          inStock: p.availability?.inStock ?? true,
          country: p.availability?.country ?? null,
          countryId: p.availability?.countryId ?? null,
          countries: p.countries || [],
          availability: p.availability || null,
          unit: p.variants?.[0]?.name || "",
          color: "#e8e4da",
          images: p.images || [],
          image: p.primaryImage || null,
          primaryImage: p.primaryImage || null,
          variants: p.variants || [],
          barcode: p.sku || p.id,
          dims: [0.14, 0.18, 0.08],
        };
        deptProducts.push(normalized);
        allProducts.push(normalized);
      }
    }
    departments.push({
      id: root.id,
      name: root.name,
      slug: root.slug,
      products: deptProducts,
    });
  }

  return {
    products: allProducts,
    departments,
    byId: new Map(allProducts.map((p) => [p.id, p])),
  };
}

function CatalogStore({ url }) {
  const [catalog, setCatalog] = useState(null),
    [storeSettings, setStoreSettings] = useState(null),
    [categoryTree, setCategoryTree] = useState([]),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    Promise.all([
      loadCatalog(url, controller.signal),
      sharedCatalogStore.loadStore({ signal: controller.signal }).catch(() => null),
      sharedCatalogStore.loadCategories({ signal: controller.signal }).catch(() => []),
    ])
      .then(async ([localCatalog, settings, tree]) => {
        if (controller.signal.aborted) return;
        if (settings?.defaultCurrency) setDefaultCurrency(settings.defaultCurrency);
        if (settings?.storeName && typeof document !== "undefined") {
          document.title = settings.storeName;
        }
        setStoreSettings(settings);
        const safeTree = Array.isArray(tree) ? tree : [];
        setCategoryTree(safeTree);

        // Load real VanomShop products by categoryId when category tree is available
        let finalCatalog = localCatalog;
        if (safeTree.length > 0 && !settings?.isMaintenanceMode) {
          const catIds = collectFetchableCategoryIds(safeTree);
          await Promise.all(
            catIds.map((categoryId) =>
              sharedCatalogStore.loadCategoryProducts({ categoryId, limit: 20, signal: controller.signal }).catch(() => null),
            ),
          );
          if (controller.signal.aborted) return;
          const apiCatalog = buildApiCatalog(
            safeTree,
            sharedCatalogStore.getState().productsByCategory,
            settings?.defaultCurrency || "USD",
          );
          if (apiCatalog.products.length > 0) {
            finalCatalog = apiCatalog;
          }
        }
        setCatalog(finalCatalog);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [url, attempt]);

  if (storeSettings?.isMaintenanceMode) {
    return (
      <main className="catalogStatus">
        <section>
          {storeSettings.logoUrl && (
            <img
              src={storeSettings.logoUrl}
              alt={storeSettings.storeName || "Store logo"}
              style={{ maxHeight: 48, marginBottom: 12, objectFit: "contain" }}
            />
          )}
          <h1>{storeSettings.storeName || "Store"}</h1>
          <p role="status">
            {storeSettings.maintenanceMessage || "We are currently performing scheduled maintenance. Please check back soon."}
          </p>
        </section>
      </main>
    );
  }

  if (catalog) {
    return (
      <StoreExperience
        catalog={catalog}
        storeSettings={storeSettings}
        categoryTree={categoryTree}
      />
    );
  }
  return (
    <main className="catalogStatus">
      <section>
        <h1>{storeSettings?.storeName || "Loading Store"}</h1>
        {error ? (
          <>
            <p role="alert">Couldn’t load the store catalog. {error}</p>
            <button className="action" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </>
        ) : (
          <p role="status">Opening the store…</p>
        )}
      </section>
    </main>
  );
}
const url =
  import.meta.env.VITE_CATALOG_URL || import.meta.env.BASE_URL + "catalog.json";
createRoot(document.getElementById("root")).render(
  <CatalogStore key={url} url={url} />,
);
