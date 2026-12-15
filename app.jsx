import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { loadCatalog, setDefaultCurrency } from "./catalog.js";
import { createCatalogStore } from "./store/catalogStore.js";
import { StoreExperience } from "./StoreExperience.jsx";

const sharedCatalogStore = createCatalogStore();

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
      .then(([data, settings, tree]) => {
        if (controller.signal.aborted) return;
        if (settings?.defaultCurrency) setDefaultCurrency(settings.defaultCurrency);
        if (settings?.storeName && typeof document !== "undefined") {
          document.title = settings.storeName;
        }
        setStoreSettings(settings);
        setCategoryTree(Array.isArray(tree) ? tree : []);
        setCatalog(data);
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
