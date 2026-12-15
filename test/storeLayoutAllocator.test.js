import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { allocateRacksToCategories } from "../scene/storeLayoutAllocator.js";
import { money, setDefaultCurrency } from "../catalog.js";

test("allocateRacksToCategories maps active root & child categories, includes showOnHome:false, and handles empty & direct-product parents", () => {
  const layout = JSON.parse(fs.readFileSync("public/models/layout-express.json", "utf8"));
  const tree = [
    {
      id: "root-groc",
      name: "Groceries & Daily Needs",
      slug: "groceries",
      isActive: true,
      showOnHome: false, // Must NOT be excluded
      sortOrder: 1,
      count: 40,
      directCount: 5,
      children: [
        { id: "child-spices", name: "Spices & Masalas", slug: "spices", isActive: true, sortOrder: 1, count: 20 },
        { id: "child-oils", name: "Cooking Oils", slug: "oils", isActive: true, sortOrder: 2, count: 15 },
      ],
    },
    {
      id: "root-empty",
      name: "Seasonal Coming Soon",
      slug: "seasonal",
      isActive: true,
      showOnHome: true,
      sortOrder: 2,
      count: 0,
      directCount: 0,
      children: [],
    },
    {
      id: "root-inactive",
      name: "Archived",
      slug: "archived",
      isActive: false,
      sortOrder: 3,
      count: 10,
      children: [],
    },
  ];

  const alloc = allocateRacksToCategories(tree, layout.objects);
  // 2 active roots (inactive excluded, showOnHome:false included)
  assert.equal(alloc.departments.length, 2);
  assert.equal(alloc.departments[0].id, "root-groc");
  assert.equal(alloc.departments[1].id, "root-empty");

  // 22 shopping racks assigned (CHECKOUT_01 excluded)
  assert.equal(alloc.rackAssignments.size, 22);
  assert.equal(alloc.rackAssignments.has("CHECKOUT_01"), false);
  assert.equal(alloc.unassignedRacks.length, 0);

  // Parent with directCount > 0 has its direct section + 2 child sections
  assert.equal(alloc.departments[0].sections.length, 3);
  assert.equal(alloc.departments[0].sections[0].isDirectParent, true);

  // Empty category still gets 1 rack assigned cleanly with isEmptyCategory: true
  assert.equal(alloc.departments[1].racks.length, 1);
  assert.equal(alloc.departments[1].racks[0].isEmptyCategory, true);
});

test("setDefaultCurrency updates money() formatting dynamically", () => {
  setDefaultCurrency("INR");
  assert.match(money(100), /₹|INR/);
  setDefaultCurrency("USD");
  assert.match(money(100), /\$/);
});
