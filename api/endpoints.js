import { apiClient } from "./apiClient.js";

export const API_ROUTES = Object.freeze({
  STORE: "/store",
  CATEGORIES_TREE: "/categories/tree",
  PRODUCTS: "/products",
});

export function getStore({ signal, params } = {}) {
  return apiClient.get(API_ROUTES.STORE, { signal, params });
}

export function getCategoryTree({ signal, params } = {}) {
  return apiClient.get(API_ROUTES.CATEGORIES_TREE, { signal, params });
}

export function getProducts({ signal, params } = {}) {
  return apiClient.get(API_ROUTES.PRODUCTS, { signal, params });
}

export const storeApi = Object.freeze({
  getStore,
  getCategoryTree,
  getProducts,
});
