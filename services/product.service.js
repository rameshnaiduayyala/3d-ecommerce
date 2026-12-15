import { getProducts } from "../api/endpoints.js";
import { ApiError } from "../api/apiError.js";

export const productService = {
  async getByCategory({ categoryId, page = 1, limit = 20, signal } = {}) {
    if (typeof categoryId !== "string" || !categoryId.trim()) {
      throw new ApiError({
        message: "categoryId is required",
        code: "INVALID_ARGUMENT",
      });
    }
    const safePage = Number.isInteger(page) && page > 0 ? page : 1;
    const safeLimit = Number.isInteger(limit) && limit > 0 ? limit : 20;

    const res = await getProducts({
      signal,
      params: {
        categoryId: categoryId.trim(),
        page: safePage,
        limit: safeLimit,
      },
    });

    if (!Array.isArray(res?.data)) {
      throw new ApiError({
        message: "Malformed products response: expected an array",
        code: "MALFORMED_RESPONSE",
        details: res,
      });
    }

    const meta = res.meta && typeof res.meta === "object" ? res.meta : {};
    return {
      items: res.data,
      meta: {
        page: meta.page ?? safePage,
        limit: meta.limit ?? safeLimit,
        total: meta.total ?? res.data.length,
        totalPages: meta.totalPages ?? 1,
        nextCursor: meta.nextCursor ?? null,
      },
    };
  },
};
