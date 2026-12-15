let currentCurrency = import.meta.env?.VITE_STORE_CURRENCY || "USD";
export function setDefaultCurrency(code) {
  if (typeof code === "string" && code.trim()) {
    currentCurrency = code.trim().toUpperCase();
  }
}
export const money = (value, currencyCode = currentCurrency) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currencyCode || currentCurrency }).format(value);
function requireText(value, field) {
  if (typeof value !== "string" || !value.trim())
    throw new Error("Catalog requires a nonempty " + field);
  return value.trim();
}
function records(rows, kind, normalize) {
  if (!Array.isArray(rows)) throw new Error("Expected an array of " + kind);
  const ids = new Set();
  return rows.map((row) => {
    const id = requireText(row?.id, kind + " ID");
    if (ids.has(id)) throw new Error("Duplicate " + kind + " ID " + id);
    ids.add(id);
    return normalize({
      ...row,
      id,
      name: requireText(row.name, kind + " name"),
    });
  });
}
const VALID_FIXTURES = [
  "bins",
  "wood",
  "chiller",
  "shelf",
  "freezer",
  "gondola",
  "promo",
];
export function parseCatalog(data) {
  const departments = records(data?.departments, "departments", (d) => ({
    ...d,
    fixture: VALID_FIXTURES.includes(d.fixture) ? d.fixture : "shelf",
  }));
  const byDepartment = new Map(departments.map((d) => [d.id, []]));
  const products = records(data?.products, "products", (p) => {
    if (!byDepartment.has(p.departmentId))
      throw new Error("Unknown department for " + p.id);
    if (!Number.isFinite(p.price) || p.price < 0)
      throw new Error("Invalid price for " + p.id);
    const product = {
      ...p,
      model: typeof p.model === "string" ? p.model : "box",
      unit: typeof p.unit === "string" ? p.unit : "",
      dims: Array.isArray(p.dims) && p.dims.length === 3 ? p.dims : null,
      barcode:
        typeof p.barcode === "string"
          ? p.barcode
          : "890" + String(Math.abs(p.id.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7)) % 1000000000).padStart(9, "0"),
    };
    byDepartment.get(p.departmentId).push(product);
    return product;
  });
  return {
    products,
    departments: departments.map((d) => ({
      ...d,
      products: byDepartment.get(d.id),
    })),
    byId: new Map(products.map((p) => [p.id, p])),
  };
}
export async function loadCatalog(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok)
    throw new Error("Catalog request failed (" + response.status + ")");
  return parseCatalog(await response.json());
}
