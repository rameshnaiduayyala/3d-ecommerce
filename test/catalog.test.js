import test from "node:test";
import assert from "node:assert/strict";
import { parseCatalog } from "../utils/currency.js";

const sample = {
  departments: [
    { id: "new", name: "Seasonal" },
    { id: "empty", name: "Upcoming" },
  ],
  products: Array.from({ length: 17 }, (_, i) => ({
    id: "sku-" + i,
    departmentId: "new",
    name: "Seasonal item " + i,
    price: 1.25,
  })),
};

test("parseCatalog preserves product IDs and normalizes defaults", () => {
  const catalog = parseCatalog(sample);
  assert.equal(catalog.products.length, 17);
  assert.equal(catalog.byId.get("sku-16").model, "box");
});

test("empty catalogs and invalid foreign keys are handled explicitly", () => {
  const empty = parseCatalog({ products: [], departments: [] });
  assert.deepEqual(empty.products, []);
  assert.throws(
    () => parseCatalog({ ...sample, departments: [] }),
    /Unknown department/,
  );
  assert.throws(
    () =>
      parseCatalog({
        ...sample,
        products: [sample.products[0], sample.products[0]],
      }),
    /Duplicate product/,
  );
});
