function normalizeHeroBanner(raw = {}, index = 0) {
  const imageUrl =
    (typeof raw.imageUrl === "string" && raw.imageUrl.trim()) ||
    (typeof raw.image === "string" && raw.image.trim()) ||
    (typeof raw.url === "string" && raw.url.trim()) ||
    "";
  if (!imageUrl) return null;

  const cta = raw.cta && typeof raw.cta === "object" ? raw.cta : raw;
  const categoryId = cta.categoryId ?? raw.categoryId ?? null;
  const productId = cta.productId ?? raw.productId ?? null;
  const ctaType =
    cta.type ??
    raw.ctaType ??
    (productId ? "product" : categoryId ? "category" : null);

  return {
    id: raw.id ?? `hero-${index}`,
    imageUrl,
    title: raw.title ?? cta.label ?? "",
    subtitle: raw.subtitle ?? "",
    ctaType,
    categoryId,
    productId,
    slug: cta.slug ?? raw.slug ?? null,
  };
}

export function mapStoreSettings(raw = {}) {
  const rawBanners = Array.isArray(raw?.metadata?.heroBanners)
    ? raw.metadata.heroBanners
    : Array.isArray(raw?.heroBanners)
      ? raw.heroBanners
      : [];

  return {
    storeName: raw?.storeName ?? "",
    storeTagline: raw?.storeTagline ?? null,
    logoUrl: raw?.logoUrl ?? null,
    defaultCurrency: raw?.defaultCurrency ?? "USD",
    isMaintenanceMode: Boolean(raw?.isMaintenanceMode),
    maintenanceMessage: raw?.maintenanceMessage ?? null,
    heroBanners: rawBanners.map(normalizeHeroBanner).filter(Boolean),
  };
}
