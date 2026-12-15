import { resolveCountryOffer } from "../mappers/product.mapper.js";
import { getProductImageUrl } from "../features/products/productBox.js";

export function getActiveVariants(product) {
  if (!product || !Array.isArray(product.variants)) return [];
  return product.variants.filter((v) => v && v.isActive !== false);
}

export function isVariableProduct(product) {
  if (!product) return false;
  return product.type === "VARIABLE" || getActiveVariants(product).length > 0;
}

/**
 * Resolves the effective variant, country offer, price, currency, and stock
 * for a SIMPLE or VARIABLE product.
 * For VARIABLE products, uses variants[].countries[].
 */
export function resolveProductOffer(
  product,
  { variantId = null, countryId = null, defaultCurrency = "USD" } = {},
) {
  if (!product) {
    return {
      variant: null,
      activeVariants: [],
      countries: [],
      selectedCountry: null,
      price: 0,
      currency: defaultCurrency,
      stock: 0,
      inStock: false,
      sku: "",
      requiresVariantSelection: false,
    };
  }

  const activeVariants = getActiveVariants(product);
  const variable = product.type === "VARIABLE" || activeVariants.length > 0;
  const variant = variable
    ? activeVariants.find((v) => v.id === variantId) || null
    : null;

  const countries = variant
    ? Array.isArray(variant.countries)
      ? variant.countries
      : []
    : Array.isArray(product.countries)
      ? product.countries
      : [];

  const selectedCountry = resolveCountryOffer(countries, {
    country: countryId,
    currency: !countryId ? product.currency || defaultCurrency : null,
  });

  const baseAvail = variant?.availability || product.availability || {};
  const stock = selectedCountry
    ? Number(selectedCountry.stock ?? 0)
    : Number(baseAvail.stock ?? product.stock ?? 0);
  const price = selectedCountry
    ? Number(selectedCountry.price ?? 0)
    : Number(baseAvail.price ?? product.price ?? product.basePrice ?? 0);
  const currency =
    selectedCountry?.currency ||
    baseAvail.currency ||
    product.currency ||
    defaultCurrency;
  const inStock = selectedCountry
    ? selectedCountry.isAvailable !== false && stock > 0
    : (baseAvail.inStock ?? product.inStock ?? stock > 0) && stock > 0;

  return {
    variant,
    activeVariants,
    countries,
    selectedCountry,
    price,
    currency,
    stock,
    inStock,
    sku: variant?.sku || product.sku || product.barcode || product.id,
    requiresVariantSelection: variable && !variant,
  };
}

export function getCartLineKey(item) {
  return `${item.productId}::${item.variantId || ""}::${item.countryId || ""}`;
}

export function normalizeCartItems(rawItems = [], catalogById = null) {
  if (!Array.isArray(rawItems)) return [];
  const merged = new Map();

  for (const raw of rawItems) {
    const productId = typeof raw === "string" ? raw : raw?.productId;
    if (!productId) continue;
    if (catalogById && !catalogById.has(productId)) continue;

    const variantId = typeof raw === "string" ? null : (raw?.variantId ?? null);
    const countryId = typeof raw === "string" ? null : (raw?.countryId ?? null);
    const quantity = Math.max(1, Math.floor(Number(typeof raw === "string" ? 1 : raw?.quantity) || 1));

    const item = { productId, variantId, countryId, quantity };
    const key = getCartLineKey(item);
    const existing = merged.get(key);
    if (existing) {
      existing.quantity += quantity;
    } else {
      merged.set(key, item);
    }
  }

  return [...merged.values()];
}

export function getTotalQuantityInCart(cartItems = [], productId, variantId = null, countryId = null) {
  let total = 0;
  for (const item of cartItems) {
    if (item.productId !== productId) continue;
    if (variantId !== undefined && variantId !== null && item.variantId !== variantId) continue;
    if (countryId !== undefined && countryId !== null && item.countryId !== countryId) continue;
    total += item.quantity || 1;
  }
  return total;
}

export function addCartItem(
  cartItems = [],
  { product, variantId = null, countryId = null, quantity = 1, defaultCurrency = "USD" } = {},
) {
  if (!product) {
    return { ok: false, error: "Product not found.", items: cartItems };
  }

  const qty = Math.floor(Number(quantity) || 0);
  if (qty < 1) {
    return { ok: false, error: "Quantity must be at least 1.", items: cartItems };
  }

  const offer = resolveProductOffer(product, { variantId, countryId, defaultCurrency });
  if (offer.requiresVariantSelection) {
    return { ok: false, error: "Please select an active variant before adding to trolley.", items: cartItems };
  }

  if (!offer.inStock || offer.stock <= 0) {
    return { ok: false, error: "This selection is out of stock.", items: cartItems };
  }

  const resolvedVariantId = offer.variant?.id ?? null;
  const resolvedCountryId =
    offer.selectedCountry?.countryId ?? offer.selectedCountry?.id ?? countryId ?? null;

  const existingQty = getTotalQuantityInCart(
    cartItems,
    product.id,
    resolvedVariantId,
    resolvedCountryId,
  );

  if (existingQty + qty > offer.stock) {
    const remaining = Math.max(0, offer.stock - existingQty);
    return {
      ok: false,
      error:
        remaining > 0
          ? `Only ${remaining} more unit(s) available in stock.`
          : `Maximum available stock (${offer.stock}) already in trolley.`,
      items: cartItems,
    };
  }

  const next = cartItems.map((it) => ({ ...it }));
  const newItem = {
    productId: product.id,
    variantId: resolvedVariantId,
    countryId: resolvedCountryId,
    quantity: qty,
  };
  const key = getCartLineKey(newItem);
  const idx = next.findIndex((it) => getCartLineKey(it) === key);
  if (idx >= 0) {
    next[idx].quantity += qty;
  } else {
    next.push(newItem);
  }

  return { ok: true, error: "", items: next, addedItem: newItem, offer };
}

export function removeCartItem(
  cartItems = [],
  { productId, variantId = null, countryId = null, quantity = 1, removeAll = false } = {},
) {
  const next = [];
  let removed = false;
  for (const item of cartItems) {
    const sameProduct = item.productId === productId;
    const sameVariant = variantId === undefined || variantId === null ? true : item.variantId === variantId;
    const sameCountry = countryId === undefined || countryId === null ? true : item.countryId === countryId;

    if (!removed && sameProduct && sameVariant && sameCountry) {
      removed = true;
      if (removeAll) continue;
      const remaining = (item.quantity || 1) - Math.max(1, Number(quantity) || 1);
      if (remaining > 0) {
        next.push({ ...item, quantity: remaining });
      }
    } else {
      next.push({ ...item });
    }
  }
  return next;
}

export function updateCartItemQuantity(
  cartItems = [],
  { product, variantId = null, countryId = null, quantity, defaultCurrency = "USD" } = {},
) {
  if (!product) {
    return { ok: false, error: "Product not found.", items: cartItems };
  }
  const qty = Math.floor(Number(quantity) || 0);
  if (qty <= 0) {
    return {
      ok: true,
      error: "",
      items: removeCartItem(cartItems, { productId: product.id, variantId, countryId, removeAll: true }),
    };
  }
  const offer = resolveProductOffer(product, { variantId, countryId, defaultCurrency });
  if (qty > offer.stock) {
    return {
      ok: false,
      error: `Only ${offer.stock} unit(s) available in stock.`,
      items: cartItems,
    };
  }
  const targetKey = getCartLineKey({ productId: product.id, variantId, countryId });
  const next = cartItems.map((it) =>
    getCartLineKey(it) === targetKey ? { ...it, quantity: qty } : { ...it },
  );
  return { ok: true, error: "", items: next };
}

export function expandCartToProductIds(cartItems = []) {
  const ids = [];
  for (const item of cartItems) {
    const count = Math.max(1, Number(item.quantity) || 1);
    for (let i = 0; i < count; i++) ids.push(item.productId);
  }
  return ids;
}

export function getCartLineDetails(cartItems = [], catalogById, defaultCurrency = "USD") {
  return cartItems
    .map((item) => {
      const product = catalogById?.get(item.productId);
      if (!product) return null;
      const offer = resolveProductOffer(product, {
        variantId: item.variantId,
        countryId: item.countryId,
        defaultCurrency,
      });
      return {
        ...item,
        key: getCartLineKey(item),
        product,
        name: product.name,
        variantName: offer.variant?.name || "",
        countryName: offer.selectedCountry?.country || item.countryId || "",
        sku: offer.sku,
        price: offer.price,
        currency: offer.currency,
        stock: offer.stock,
        image: getProductImageUrl(product),
      };
    })
    .filter(Boolean);
}

/**
 * Keeps checkout integration behind a separate cart/checkout service boundary
 * without inventing unprovided backend cart/auth/order/payment endpoints.
 */
export function createCartCheckoutService(requestFn = null) {
  const call = (action, body) => {
    if (typeof requestFn !== "function") {
      return Promise.reject(new Error("Checkout is not configured yet."));
    }
    return requestFn(action, body);
  };
  return {
    validateOrder({ cartItems = [], promoCode = "", deliveryAddress = {} }) {
      return call("validate", {
        items: expandCartToProductIds(cartItems),
        cartItems,
        promoCode,
        deliveryAddress,
      });
    },
    submitOrder({ cartItems = [], promoCode = "", deliveryAddress = {}, paymentMethod, quoteKey, attemptId }) {
      return call("orders", {
        items: expandCartToProductIds(cartItems),
        cartItems,
        promoCode,
        deliveryAddress,
        paymentMethod,
        quoteKey,
        attemptId,
      });
    },
    checkStatus(action, attemptId) {
      return call(action, { attemptId });
    },
  };
}
