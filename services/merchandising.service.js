export const MERCH_COLLECTION_DEFS = [
  { id: "featured", flag: "isFeatured", title: "Featured Products", badge: "FEATURED", accent: "#d8ad48" },
  { id: "trending", flag: "isTrending", title: "Trending Now", badge: "TRENDING", accent: "#d9534f" },
  { id: "best-sellers", flag: "isBestSeller", title: "Best Sellers", badge: "BEST SELLER", accent: "#e08e26" },
  { id: "new-arrivals", flag: "isNew", title: "New Arrivals", badge: "NEW", accent: "#2e8b57" },
  { id: "special-offers", flag: "hasDiscount", title: "Special Offers", badge: "OFFER", accent: "#c0392b" },
];

/**
 * Builds deduplicated merchandising collections from existing catalog products
 * using real API flags without inventing rankings or hardcoding items.
 * Empty collections are omitted automatically.
 */
export function buildMerchandisingCollections(products = []) {
  if (!Array.isArray(products) || !products.length) return [];

  const collections = [];
  for (const def of MERCH_COLLECTION_DEFS) {
    const seenIds = new Set();
    const items = [];
    for (const prod of products) {
      if (!prod || !prod.id || seenIds.has(prod.id)) continue;
      if (prod[def.flag]) {
        seenIds.add(prod.id);
        items.push(prod);
      }
    }
    if (items.length > 0) {
      collections.push({
        id: def.id,
        flag: def.flag,
        title: def.title,
        badge: def.badge,
        accent: def.accent,
        products: items,
      });
    }
  }
  return collections;
}
