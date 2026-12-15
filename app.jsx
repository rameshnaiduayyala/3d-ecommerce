import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { loadCatalog } from "./catalog.js";
import { StoreExperience } from "./StoreExperience.jsx";

function CatalogStore({ url }) {
  const [catalog, setCatalog] = useState(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    loadCatalog(url, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCatalog(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [url, attempt]);
  if (catalog) return <StoreExperience catalog={catalog} />;
  return (
    <main className="catalogStatus">
      <section>
        <h1>Market Lane</h1>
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
