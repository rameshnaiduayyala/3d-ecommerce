import { storeService as defaultStoreService } from "../services/store.service.js";
import { categoryService as defaultCategoryService } from "../services/category.service.js";
import { productService as defaultProductService } from "../services/product.service.js";
import { mapStoreSettings } from "../mappers/store.mapper.js";
import { mapCategoryTree } from "../mappers/category.mapper.js";
import { mapProducts } from "../mappers/product.mapper.js";

function indexCategoryTree(nodes, map = new Map()) {
  for (const node of nodes) {
    map.set(node.id, node);
    if (node.children?.length) indexCategoryTree(node.children, map);
  }
  return map;
}

export function createCatalogStore({
  storeService = defaultStoreService,
  categoryService = defaultCategoryService,
  productService = defaultProductService,
  country = "United States",
  currency = "USD",
} = {}) {
  const listeners = new Set();

  const state = {
    store: { data: null, loading: false, error: null },
    categories: { tree: [], byId: new Map(), loading: false, error: null },
    productsByCategory: new Map(),
  };

  let inflightStore = null;
  let inflightCategories = null;
  const inflightProducts = new Map();

  function notify() {
    for (const fn of listeners) fn(state);
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  async function loadStore({ force = false, signal } = {}) {
    if (!force && state.store.data) return state.store.data;
    if (inflightStore) return inflightStore;

    state.store = { ...state.store, loading: true, error: null };
    notify();

    inflightStore = storeService
      .getSettings({ signal })
      .then((raw) => {
        const mapped = mapStoreSettings(raw);
        state.store = { data: mapped, loading: false, error: null };
        notify();
        return mapped;
      })
      .catch((err) => {
        if (!err?.isCancelled) {
          state.store = { ...state.store, loading: false, error: err };
          notify();
        } else {
          state.store = { ...state.store, loading: false };
          notify();
        }
        throw err;
      })
      .finally(() => {
        inflightStore = null;
      });

    return inflightStore;
  }

  async function loadCategories({ force = false, signal } = {}) {
    if (!force && state.categories.tree.length > 0) return state.categories.tree;
    if (inflightCategories) return inflightCategories;

    state.categories = { ...state.categories, loading: true, error: null };
    notify();

    inflightCategories = categoryService
      .getTree({ signal })
      .then((rawTree) => {
        const tree = mapCategoryTree(rawTree);
        const byId = indexCategoryTree(tree);
        state.categories = { tree, byId, loading: false, error: null };
        notify();
        return tree;
      })
      .catch((err) => {
        state.categories = {
          ...state.categories,
          loading: false,
          error: err?.isCancelled ? state.categories.error : err,
        };
        notify();
        throw err;
      })
      .finally(() => {
        inflightCategories = null;
      });

    return inflightCategories;
  }

  async function loadCategoryProducts({ categoryId, page = 1, limit = 20, force = false, signal } = {}) {
    const cacheEntry = state.productsByCategory.get(categoryId);
    if (!force && cacheEntry && !cacheEntry.loading && cacheEntry.items.length > 0 && cacheEntry.meta?.page === page) {
      return { items: cacheEntry.items, meta: cacheEntry.meta };
    }

    const reqKey = `${categoryId}:${page}:${limit}`;
    if (inflightProducts.has(reqKey)) {
      return inflightProducts.get(reqKey);
    }

    state.productsByCategory.set(categoryId, {
      items: cacheEntry?.items ?? [],
      meta: cacheEntry?.meta ?? null,
      loading: true,
      error: null,
    });
    notify();

    const promise = productService
      .getByCategory({ categoryId, page, limit, signal })
      .then(({ items, meta }) => {
        const mapped = mapProducts(items, { country, currency });
        state.productsByCategory.set(categoryId, {
          items: mapped,
          meta,
          loading: false,
          error: null,
        });
        notify();
        return { items: mapped, meta };
      })
      .catch((err) => {
        const prev = state.productsByCategory.get(categoryId);
        state.productsByCategory.set(categoryId, {
          items: prev?.items ?? [],
          meta: prev?.meta ?? null,
          loading: false,
          error: err?.isCancelled ? prev?.error ?? null : err,
        });
        notify();
        throw err;
      })
      .finally(() => {
        inflightProducts.delete(reqKey);
      });

    inflightProducts.set(reqKey, promise);
    return promise;
  }

  function invalidateCategory(categoryId) {
    state.productsByCategory.delete(categoryId);
    notify();
  }

  function getCategoryProductsState(categoryId) {
    return (
      state.productsByCategory.get(categoryId) || {
        items: [],
        meta: null,
        loading: false,
        error: null,
      }
    );
  }

  return {
    getState: () => state,
    subscribe,
    loadStore,
    loadCategories,
    loadCategoryProducts,
    getCategoryProductsState,
    invalidateCategory,
  };
}
