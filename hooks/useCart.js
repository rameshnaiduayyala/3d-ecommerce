import { useEffect, useRef, useState } from "react";
import {
  addCartItem,
  clearPersistedCartItems,
  computeCartSummary,
  expandCartToProductIds,
  loadInitialCartItems,
  persistCartItems,
  removeCartItem,
  updateCartItemQuantity,
} from "../stores/cartStore.js";
import { isVariableProduct } from "../services/cart.service.js";

export function useCart({ catalogById, defaultCurrency = "USD", worldRef, say, onInspectVariable }) {
  const [basket, setBasket] = useState(() => loadInitialCartItems(catalogById));
  const basketRef = useRef(basket);
  basketRef.current = basket;

  useEffect(() => {
    persistCartItems(basket);
  }, [basket]);

  const { total, totalCount } = computeCartSummary(basket, catalogById, defaultCurrency);

  function addItem({ productId, variantId = null, countryId = null, quantity = 1 }) {
    const prod = catalogById?.get(productId);
    const res = addCartItem(basketRef.current, { product: prod, variantId, countryId, quantity, defaultCurrency });
    if (!res.ok) {
      say?.(res.error);
      return false;
    }
    basketRef.current = res.items;
    setBasket(res.items);
    worldRef.current?.addTrolleyUnits?.(productId, quantity, null, { animate: true });
    say?.(`Added ${quantity} to your trolley`);
    return true;
  }

  function validate3DCollect(id) {
    const prod = catalogById?.get(id);
    if (!prod) return { ok: false, reason: "missing" };
    if (isVariableProduct(prod)) {
      say?.("Select a variant before adding to your trolley");
      onInspectVariable?.(id);
      return { ok: false, requiresVariant: true };
    }
    const dryRun = addCartItem(basketRef.current, { product: prod, quantity: 1, defaultCurrency });
    if (!dryRun.ok) {
      say?.(dryRun.error);
      return { ok: false, error: dryRun.error };
    }
    return { ok: true };
  }

  function handle3DCollect(id) {
    const prod = catalogById?.get(id);
    if (!prod) return false;
    if (isVariableProduct(prod)) {
      say?.("Select a variant before adding to your trolley");
      onInspectVariable?.(id);
      return false;
    }
    let added = false;
    setBasket((prev) => {
      const res = addCartItem(prev, { product: prod, quantity: 1, defaultCurrency });
      if (!res.ok) {
        say?.(res.error);
        return prev;
      }
      added = true;
      basketRef.current = res.items;
      say?.("Added to your trolley");
      return res.items;
    });
    return added;
  }

  function removeItem({ productId, variantId = null, countryId = null, quantity = 1 }) {
    worldRef.current?.remove?.(productId);
    setBasket((prev) => {
      const next = removeCartItem(prev, { productId, variantId, countryId, quantity });
      basketRef.current = next;
      return next;
    });
  }

  function setItemQuantity(line, nextQty) {
    const prod = catalogById?.get(line.productId);
    if (!prod) return;
    const diff = nextQty - line.quantity;
    const res = updateCartItemQuantity(basketRef.current, {
      product: prod,
      variantId: line.variantId,
      countryId: line.countryId,
      quantity: nextQty,
      defaultCurrency,
    });
    if (!res.ok) {
      say?.(res.error);
      return;
    }
    basketRef.current = res.items;
    if (diff > 0) worldRef.current?.addTrolleyUnits?.(line.productId, diff, null, { animate: true });
    else if (diff < 0) {
      for (let k = 0; k < Math.abs(diff); k++) {
        worldRef.current?.remove?.(line.productId);
      }
    }
    setBasket(res.items);
  }

  function clearCart() {
    worldRef.current?.clear?.();
    basketRef.current = [];
    setBasket([]);
    clearPersistedCartItems();
  }

  return {
    basket,
    total,
    totalCount,
    initialBasketIds: expandCartToProductIds(basket),
    addItem,
    validate3DCollect,
    handle3DCollect,
    removeItem,
    setItemQuantity,
    clearCart,
  };
}
