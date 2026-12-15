function toNumber(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function mapCountryEntry(raw = {}) {
  return {
    id: raw.id ?? null,
    countryId: raw.countryId ?? null,
    country: raw.country ?? null,
    currency: raw.currency ?? null,
    price: toNumber(raw.price, 0),
    oldPrice: toNumber(raw.oldPrice, null),
    stock: toNumber(raw.stock, 0),
    isAvailable: raw.isAvailable !== false,
  };
}

export function resolveCountryOffer(countries = [], { country = null, currency = null } = {}) {
  if (!Array.isArray(countries) || countries.length === 0) return null;
  let match = null;
  if (country) {
    const cLower = String(country).toLowerCase();
    match = countries.find(
      (c) =>
        String(c.country || "").toLowerCase() === cLower ||
        String(c.countryId || "").toLowerCase() === cLower,
    );
  }
  if (!match && currency) {
    const curUpper = String(currency).toUpperCase();
    match = countries.find((c) => String(c.currency || "").toUpperCase() === curUpper);
  }
  if (!match) {
    match = countries.find((c) => c.isAvailable !== false) || countries[0];
  }
  return match;
}

function mapVariant(raw = {}, options = {}) {
  const countries = Array.isArray(raw.countries) ? raw.countries.map(mapCountryEntry) : [];
  const offer = resolveCountryOffer(countries, options);
  // Never use global variant stock when country-specific stock is available
  const stock = offer ? offer.stock : toNumber(raw.stock, 0);
  const price = offer ? offer.price : toNumber(raw.price, 0);
  const currency = offer?.currency ?? options.currency ?? "USD";
  const isAvailable = offer ? offer.isAvailable && stock > 0 : stock > 0;

  return {
    id: raw.id ?? "",
    productId: raw.productId ?? "",
    sku: raw.sku ?? "",
    name: raw.name ?? "",
    attributes: raw.attributes ?? {},
    isActive: raw.isActive !== false,
    countries,
    availability: {
      inStock: isAvailable,
      isAvailable,
      stock,
      price,
      oldPrice: offer?.oldPrice ?? null,
      currency,
      country: offer?.country ?? null,
      countryId: offer?.countryId ?? null,
    },
  };
}

export function mapProduct(raw = {}, options = {}) {
  const sortedImages = Array.isArray(raw.images)
    ? [...raw.images]
        .sort((a, b) => (a?.sortOrder ?? 0) - (b?.sortOrder ?? 0))
        .map((img) => ({
          id: img.id ?? null,
          url: img.url ?? null,
          sortOrder: img.sortOrder ?? 0,
        }))
        .filter((img) => Boolean(img.url))
    : [];

  const countries = Array.isArray(raw.countries) ? raw.countries.map(mapCountryEntry) : [];
  const rawVariants = Array.isArray(raw.variants) ? raw.variants : [];
  const variants =
    raw.type === "VARIABLE" || rawVariants.length > 0
      ? rawVariants.filter((v) => v?.isActive !== false).map((v) => mapVariant(v, options))
      : [];

  const offer = resolveCountryOffer(countries, options);
  const basePrice = toNumber(raw.basePrice, offer?.price ?? 0);

  // Never use global stock when country-specific stock is available
  let stock;
  let price;
  let oldPrice;
  let currency;
  let country;
  let countryId;
  let isAvailable;

  if (offer) {
    stock = offer.stock;
    price = offer.price;
    oldPrice = offer.oldPrice;
    currency = offer.currency ?? options.currency ?? "USD";
    country = offer.country;
    countryId = offer.countryId;
    isAvailable = offer.isAvailable && stock > 0;
  } else if (variants.length > 0) {
    const firstVar = variants.find((v) => v.availability.inStock) || variants[0];
    stock = variants.reduce((sum, v) => sum + (v.availability.stock || 0), 0);
    price = firstVar.availability.price;
    oldPrice = firstVar.availability.oldPrice;
    currency = firstVar.availability.currency;
    country = firstVar.availability.country;
    countryId = firstVar.availability.countryId;
    isAvailable = variants.some((v) => v.availability.inStock);
  } else {
    stock = toNumber(raw.stock, 0);
    price = basePrice;
    oldPrice = null;
    currency = options.currency ?? "USD";
    country = null;
    countryId = null;
    isAvailable = raw.isActive !== false && stock > 0;
  }

  return {
    id: raw.id ?? "",
    categoryId: raw.categoryId ?? raw.category?.id ?? null,
    name: raw.name ?? "",
    slug: raw.slug ?? "",
    sku: raw.sku ?? "",
    description: raw.description ?? "",
    type: raw.type ?? "SIMPLE",
    brand: raw.brand ?? null,
    isFeatured: Boolean(raw.isFeatured),
    isTrending: Boolean(raw.isTrending),
    isBestSeller: Boolean(raw.isBestSeller),
    isNew: Boolean(raw.isNew),
    hasDiscount: Boolean(oldPrice != null && oldPrice > price && price > 0),
    images: sortedImages,
    primaryImage: sortedImages[0]?.url ?? null,
    basePrice,
    variants,
    countries,
    availability: {
      inStock: isAvailable,
      isAvailable,
      stock,
      price,
      oldPrice,
      currency,
      country,
      countryId,
    },
  };
}

export function mapProducts(rawList = [], options = {}) {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((p) => mapProduct(p, options));
}
