import * as T from "three";
import { createTextSignTexture } from "./dynamicSignage.js";

/**
 * Allocates non-empty promotional collections onto existing central gondola/rack
 * endcaps without adding new racks or duplicating API requests.
 */
export function allocatePromotionalPlacements({
  collections = [],
  rackAssignments = null,
} = {}) {
  if (!Array.isArray(collections) || !collections.length || !rackAssignments?.size) {
    return [];
  }

  const candidateRacks = [];
  for (const info of rackAssignments.values()) {
    if (!info || !Array.isArray(info.position)) continue;
    // Prefer central gondolas or visible racks
    candidateRacks.push(info);
  }
  candidateRacks.sort((a, b) => {
    const aGondola = String(a.rackId || "").includes("GOND") ? 0 : 1;
    const bGondola = String(b.rackId || "").includes("GOND") ? 0 : 1;
    return aGondola - bGondola;
  });

  const allocations = [];
  const usedRackIds = new Set();

  for (const col of collections) {
    if (!col?.products?.length) continue;
    const rack = candidateRacks.find((r) => !usedRackIds.has(r.rackId));
    if (!rack) break;
    usedRackIds.add(rack.rackId);
    allocations.push({
      collectionId: col.id,
      title: col.title,
      badge: col.badge,
      accent: col.accent,
      rackId: rack.rackId,
      position: rack.position,
      rotation: rack.rotation || [0, 0, 0],
      products: col.products,
    });
  }

  return allocations;
}

/**
 * Builds cached promotional header plaques for allocated endcap/rack sections.
 */
export function buildPromotionalSignage(promoAllocations = []) {
  const group = new T.Group();
  group.name = "MarketLane_PromotionalSignage";
  if (!Array.isArray(promoAllocations) || !promoAllocations.length) return group;

  const plaqueGeo = new T.PlaneGeometry(0.92, 0.20);

  for (const alloc of promoAllocations) {
    const tex = createTextSignTexture(alloc.title, `${alloc.products.length} ITEMS`, {
      badge: alloc.badge,
      bg: "#161b22",
      fg: "#faf8ef",
      accent: alloc.accent || "#d8ad48",
      width: 512,
      height: 128,
    });
    if (!tex) continue;

    const mat = new T.MeshBasicMaterial({ map: tex, side: T.FrontSide });
    const rackGroup = new T.Group();
    rackGroup.name = `Promo_Sign_${alloc.collectionId}`;
    const [px, , pz] = alloc.position;
    rackGroup.position.set(px, 2.42, pz);
    if (Array.isArray(alloc.rotation)) {
      rackGroup.rotation.y = alloc.rotation[1] || 0;
    }

    const front = new T.Mesh(plaqueGeo, mat);
    front.position.z = 0.004;
    const back = new T.Mesh(plaqueGeo, mat);
    back.position.z = -0.004;
    back.rotation.y = Math.PI;
    rackGroup.add(front, back);
    group.add(rackGroup);
  }

  return group;
}
