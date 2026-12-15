import {
  addCartItem,
  expandCartToProductIds,
  getCartLineDetails,
  normalizeCartItems,
  removeCartItem,
  resolveProductOffer,
  updateCartItemQuantity,
} from "../services/cart.service.js";
import { readPending } from "../api/checkoutApi.js";

const TROLLEY_STORAGE_KEY = "market.trolley";

export function loadInitialCartItems(catalogById) {
  try {
    const pending = readPending();
    const raw =
      pending?.cartItems ||
      pending?.items ||
      JSON.parse(sessionStorage.getItem(TROLLEY_STORAGE_KEY) || "[]");
    return normalizeCartItems(raw, catalogById);
  } catch {
    return [];
  }
}

export function persistCartItems(items = []) {
  try {
    sessionStorage.setItem(TROLLEY_STORAGE_KEY, JSON.stringify(items));
  } catch {}
}

export function clearPersistedCartItems() {
  try {
    sessionStorage.removeItem(TROLLEY_STORAGE_KEY);
  } catch {}
}

export function computeCartSummary(cartItems = [], catalogById, defaultCurrency = "USD") {
  let total = 0;
  let totalCount = 0;
  for (const item of cartItems) {
    const qty = item.quantity || 1;
    totalCount += qty;
    const p = catalogById?.get(item.productId);
    if (!p) continue;
    const offer = resolveProductOffer(p, {
      variantId: item.variantId,
      countryId: item.countryId,
      defaultCurrency,
    });
    total += offer.price * qty;
  }
  return { total, totalCount };
}

export {
  addCartItem,
  expandCartToProductIds,
  getCartLineDetails,
  removeCartItem,
  updateCartItemQuantity,
};
