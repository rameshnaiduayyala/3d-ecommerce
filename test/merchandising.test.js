import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { mapProduct } from "../mappers/product.mapper.js";
import { buildMerchandisingCollections } from "../services/merchandising.service.js";
import { allocatePromotionalPlacements, buildPromotionalSignage } from "../features/store/promotionalRackManager.js";

test("buildMerchandisingCollections builds deduplicated collections from API flags and hides empty ones", () => {
  const p1 = mapProduct({ id: "p1", name: "Organic Tea", isFeatured: true, isNew: true });
  const p2 = mapProduct({ id: "p2", name: "Spice Mix", isBestSeller: true, countries: [{ currency: "USD", price: 8, oldPrice: 12, stock: 5 }] });
  const p1Dup = mapProduct({ id: "p1", name: "Organic Tea", isFeatured: true, isNew: true });

  const collections = buildMerchandisingCollections([p1, p2, p1Dup]);
  const ids = collections.map((c) => c.id);

  assert.deepEqual(ids, ["featured", "best-sellers", "new-arrivals", "special-offers"]);
  assert.equal(ids.includes("trending"), false);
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

test("layout-express.json promotionalZones maintain aisle clearance and do not overlap fixtures or entrance", () => {
  const layout = JSON.parse(fs.readFileSync(path.resolve("public/models/layout-express.json"), "utf8"));
  const zones = layout.promotionalZones || [];
  assert.equal(zones.length, 5);
  assert.deepEqual(zones.map((z) => z.id), ["featured", "trending", "best-sellers", "new-arrivals", "special-offers"]);

  const toAabb = (x, z, w, d) => ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  const overlaps = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

  const entranceDoorClearZone = toAabb(0, 7.2, 3.2, 1.6);
  const fixtureBoxes = layout.objects.map((o) => ({
    id: o.objectId,
    box: toAabb(o.collisionBounds.center[0], o.collisionBounds.center[2], o.collisionBounds.size[0], o.collisionBounds.size[2]),
  }));

  const promoBoxes = zones.map((z) => ({
    id: z.rackId,
    box: toAabb(z.position[0], z.position[2], z.collisionSize[0], z.collisionSize[1]),
  }));

  for (const p of promoBoxes) {
    assert.equal(overlaps(p.box, entranceDoorClearZone), false, `${p.id} must not block entrance`);
    for (const f of fixtureBoxes) {
      assert.equal(overlaps(p.box, f.box), false, `${p.id} must not overlap ${f.id}`);
    }
  }
  for (let i = 0; i < promoBoxes.length; i++) {
    for (let j = i + 1; j < promoBoxes.length; j++) {
      assert.equal(overlaps(promoBoxes[i].box, promoBoxes[j].box), false, `${promoBoxes[i].id} overlaps ${promoBoxes[j].id}`);
    }
  }

  // Verify exact retail placement requirements (featured right of entrance, checkout left, front/rear gondola endcaps)
  const byId = Object.fromEntries(zones.map((z) => [z.id, z]));
  const checkout = layout.objects.find((o) => o.departmentId === "CHECKOUT");
  assert.ok(checkout && checkout.position[0] < -2.5, "Billing desk stays on left side");
  assert.ok(byId.featured.position[0] > 1.5 && byId.featured.position[2] > 4.0, "Featured sits on right side of entrance");
  assert.ok(Math.abs(byId.trending.position[0]) === 1.7 && byId.trending.position[2] < -4.0, "Trending sits on rear gondola end");
  assert.ok(Math.abs(byId["best-sellers"].position[0]) === 1.7 && byId["best-sellers"].position[2] < -4.0, "Best Sellers sits on rear gondola end");
  assert.ok(Math.abs(byId["special-offers"].position[0]) === 1.7 && byId["special-offers"].position[2] > 0.8, "Special Offers sits on front gondola end");
  assert.ok(Math.abs(byId["new-arrivals"].position[0]) === 1.7 && byId["new-arrivals"].position[2] > 0.8, "New Arrivals sits on front gondola end");

  // Rear aisle clearance between rear wall racks and rear gondola endcaps (> 2.5m for trolley turning)
  const rearWallMaxZ = Math.max(
    ...layout.objects.filter((o) => o.objectId.startsWith("REAR_W_")).map((o) => o.collisionBounds.center[2] + o.collisionBounds.size[2] / 2),
  );
  const rearEndcapMinZ = Math.min(byId.trending.position[2] - byId.trending.collisionSize[1] / 2, byId["best-sellers"].position[2] - byId["best-sellers"].collisionSize[1] / 2);
  assert.ok(rearEndcapMinZ - rearWallMaxZ >= 2.5, `Expected >= 2.5m rear aisle clearance, got ${(rearEndcapMinZ - rearWallMaxZ).toFixed(2)}m`);
});
