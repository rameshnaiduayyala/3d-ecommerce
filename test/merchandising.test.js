import test from "node:test";
import assert from "node:assert/strict";
import { mapProduct } from "../mappers/product.mapper.js";
import { buildMerchandisingCollections } from "../services/merchandising.service.js";
import { allocatePromotionalPlacements, buildPromotionalSignage } from "../features/store/promotionalRackManager.js";

test("buildMerchandisingCollections builds deduplicated collections from API flags and hides empty ones", () => {
  const p1 = mapProduct({ id: "p1", name: "Organic Tea", isFeatured: true, isNew: true });
  const p2 = mapProduct({ id: "p2", name: "Spice Mix", isBestSeller: true });
  const p1Dup = mapProduct({ id: "p1", name: "Organic Tea", isFeatured: true, isNew: true });

  const collections = buildMerchandisingCollections([p1, p2, p1Dup]);
  const ids = collections.map((c) => c.id);

  assert.deepEqual(ids, ["featured", "best-sellers", "new-arrivals"]);
  // Trending is empty -> omitted
  assert.equal(ids.includes("trending"), false);
  // Deduplicated
  assert.equal(collections[0].products.length, 1);
});

test("allocatePromotionalPlacements & buildPromotionalSignage allocate active collections to existing racks", () => {
  const p1 = mapProduct({ id: "p1", name: "Organic Tea", isFeatured: true });
  const p2 = mapProduct({ id: "p2", name: "Mango Juice", isTrending: true });
  const collections = buildMerchandisingCollections([p1, p2]);

  const rackAssignments = new Map([
    ["GOND_01", { rackId: "GOND_01", position: [-1.5, 0, -1.0], rotation: [0, 0, 0] }],
    ["WALL_01", { rackId: "WALL_01", position: [-5.4, 0, -2.0], rotation: [0, Math.PI / 2, 0] }],
  ]);

  const allocations = allocatePromotionalPlacements({ collections, rackAssignments });
  assert.equal(allocations.length, 2);
  assert.equal(allocations[0].rackId, "GOND_01");
  assert.equal(allocations[1].rackId, "WALL_01");

  const signage = buildPromotionalSignage(allocations);
  assert.equal(signage.name, "MarketLane_PromotionalSignage");
});
