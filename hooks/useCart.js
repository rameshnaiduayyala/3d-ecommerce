import { useEffect, useState } from "react";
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

  useEffect(() => {
    persistCartItems(basket);
  }, [basket]);

  const { total, totalCount } = computeCartSummary(basket, catalogById, defaultCurrency);

  function addItem({ productId, variantId = null, countryId = null, quantity = 1 }) {
    const prod = catalogById?.get(productId);
    const res = addCartItem(basket, { product: prod, variantId, countryId, quantity, defaultCurrency });
    if (!res.ok) {
      say?.(res.error);
      return false;
    }
    setBasket(res.items);
    worldRef.current?.addTrolleyUnits?.(productId, quantity);
    say?.(`Added ${quantity} to your trolley`);
    return true;
  }

  function handle3DCollect(id) {
    const prod = catalogById?.get(id);
    if (!prod) return;
    if (isVariableProduct(prod)) {
      worldRef.current?.remove?.(id);
      say?.("Select a variant before adding to your trolley");
      onInspectVariable?.(id);
      return;
    }
    setBasket((prev) => {
      const res = addCartItem(prev, { product: prod, quantity: 1, defaultCurrency });
      if (!res.ok) {
        worldRef.current?.remove?.(id);
        say?.(res.error);
        return prev;
      }
      say?.("Added to your trolley");
      return res.items;
    });
  }

  function removeItem({ productId, variantId = null, countryId = null, quantity = 1 }) {
    worldRef.current?.remove?.(productId);
    setBasket((prev) => removeCartItem(prev, { productId, variantId, countryId, quantity }));
  }

  function setItemQuantity(line, nextQty) {
    const prod = catalogById?.get(line.productId);
    if (!prod) return;
    const diff = nextQty - line.quantity;
    const res = updateCartItemQuantity(basket, {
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
    if (diff > 0) worldRef.current?.addTrolleyUnits?.(line.productId, diff);
    setBasket(res.items);
  }

  function clearCart() {
    worldRef.current?.clear?.();
    setBasket([]);
    clearPersistedCartItems();
  }

  return {
    basket,
    total,
    totalCount,
    initialBasketIds: expandCartToProductIds(basket),
    addItem,
    handle3DCollect,
    removeItem,
    setItemQuantity,
    clearCart,
  };
}
