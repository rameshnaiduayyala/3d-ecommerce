import test from "node:test";
import assert from "node:assert/strict";
import { parseCatalog } from "../catalog.js";
import { planStore } from "../scene/layout.js";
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
test("additional facings allocate reachable rack rows and preserve product IDs", () => {
  const catalog = parseCatalog(sample),
    layout = planStore(catalog.departments);
  assert.deepEqual(
    layout.bays.flatMap((b) => b.products.map((p) => p.id)),
    sample.products.map((p) => p.id),
  );
  assert.ok(
    layout.bays.every((b) => b.products.length <= 4 && b.z > layout.back),
  );
  assert.ok(layout.extension > 0);
  assert.equal(layout.bays.at(-1).department.id, "empty");
  assert.equal(catalog.byId.get("sku-16").model, "box");
});
test("empty catalogs and invalid foreign keys are handled explicitly", () => {
  assert.deepEqual(
    planStore(parseCatalog({ products: [], departments: [] }).departments).bays,
    [],
  );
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
    /Duplicate/,
  );
});
