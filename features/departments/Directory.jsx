import React, { useState } from "react";
import { money } from "../../utils/currency.js";
import { Icon } from "../../components/Icon.jsx";

export function Directory({
  departments,
  images,
  visit,
  visitProduct,
  visitList,
  productLocations = {},
  collect,
  inspect,
  busy,
}) {
  const [query, setQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [shoppingList, setShoppingList] = useState([]);

  const toggleListItem = (id) => {
    setShoppingList((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const q = query.trim().toLowerCase();
  const visibleDepartments = departments
    .filter((d) => deptFilter === "all" || d.id === deptFilter)
    .map((d) => ({
      ...d,
      products: d.products.filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.brand || "").toLowerCase().includes(q) ||
          (p.category || "").toLowerCase().includes(q) ||
          (p.model || "").toLowerCase().includes(q) ||
          d.name.toLowerCase().includes(q) ||
          p.unit.toLowerCase().includes(q),
      ),
    }))
    .filter((d) => !q || d.products.length > 0);

  return (
    <>
      <div className="directoryTools">
        <input
          type="search"
          className="searchInput"
          placeholder="Search name, brand, category, or department…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search products"
        />
        {visitList && shoppingList.length > 0 && (
          <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
            <button
              className="action"
              disabled={busy}
              onClick={() => visitList(shoppingList)}
            >
              Navigate shopping list ({shoppingList.length} stops)
            </button>
            <button
              className="pill"
              onClick={() => setShoppingList([])}
            >
              Clear
            </button>
          </div>
        )}
        <div className="deptPills">
          <button
            className={deptFilter === "all" ? "pill active" : "pill"}
            onClick={() => setDeptFilter("all")}
          >
            All ({departments.length})
          </button>
          {departments.map((d) => (
            <button
              key={d.id}
              className={deptFilter === d.id ? "pill active" : "pill"}
              onClick={() => setDeptFilter(d.id)}
            >
              {d.name}
            </button>
          ))}
        </div>
      </div>

      {!visibleDepartments.length && (
        <p>No matching products or departments found.</p>
      )}
      {visibleDepartments.map((d) => (
        <section className="department" key={d.id}>
          <header>
            <h3>{d.name}</h3>
            <button disabled={busy} onClick={() => visit(d.id)}>
              Walk here <Icon n="arrow" />
            </button>
          </header>
          {!d.products.length && <p>No products in this department yet.</p>}
          {d.products.map((p) => {
            const loc = productLocations[p.id];
            const inList = shoppingList.includes(p.id);
            return (
              <div className="item" key={p.id}>
                <img src={images[p.id]} alt="" />
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {p.unit} · {money(p.price)}
                    {loc?.rackId ? ` · ${loc.rackId}` : ""}
                  </small>
                </div>
                {visitProduct && (
                  <button
                    disabled={busy}
                    title="Walk to product"
                    onClick={() => visitProduct(p.id)}
                  >
                    Go
                  </button>
                )}
                {visitList && (
                  <button
                    className={inList ? "pill active" : "pill"}
                    title="Add to shopping list route"
                    onClick={() => toggleListItem(p.id)}
                  >
                    {inList ? "✓" : "List"}
                  </button>
                )}
                {inspect && (
                  <button
                    disabled={busy}
                    aria-label={"Inspect " + p.name}
                    title="Inspect 3D product"
                    onClick={() => inspect(p.id)}
                  >
                    3D
                  </button>
                )}
                <button
                  disabled={busy}
                  aria-label={"Collect " + p.name}
                  onClick={() => collect(p.id)}
                >
                  +
                </button>
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}
