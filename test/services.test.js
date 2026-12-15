import test from "node:test";
import assert from "node:assert/strict";
import { apiClient } from "../api/apiClient.js";
import { ApiError } from "../api/apiError.js";
import { storeService } from "../services/store.service.js";
import { categoryService } from "../services/category.service.js";
import { productService } from "../services/product.service.js";

test("services return normalized data and preserve pagination metadata", async () => {
  const prevAdapter = apiClient.defaults.adapter;
  try {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/store") {
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true, message: "OK", data: { storeName: "Shombo LLC", defaultCurrency: "USD" } },
        };
      }
      if (config.url === "/categories/tree") {
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true, message: "OK", data: [{ id: "cat-1", name: "Spices", children: [] }] },
        };
      }
      if (config.url === "/products") {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            message: "OK",
            data: [{ id: "p1", name: "Cumin" }],
            meta: { page: 1, limit: 20, total: 45, totalPages: 3, nextCursor: "cur-2" },
          },
        };
      }
      throw new Error("Unexpected URL: " + config.url);
    };

    const settings = await storeService.getSettings();
    assert.equal(settings.storeName, "Shombo LLC");

    const tree = await categoryService.getTree();
    assert.equal(tree.length, 1);
    assert.equal(tree[0].id, "cat-1");

    const prods = await productService.getByCategory({
      categoryId: "cmvtw1jw7001l081r7y0xqi7s",
      page: 1,
      limit: 20,
    });
    assert.equal(prods.items.length, 1);
    assert.deepEqual(prods.meta, {
      page: 1,
      limit: 20,
      total: 45,
      totalPages: 3,
      nextCursor: "cur-2",
    });
  } finally {
    apiClient.defaults.adapter = prevAdapter;
  }
});

test("services handle malformed responses, HTTP failures, unsuccessful envelopes, and AbortSignal cancellation", async () => {
  const prevAdapter = apiClient.defaults.adapter;
  try {
    // 1. Malformed store response (array instead of object)
    apiClient.defaults.adapter = async (config) => ({
      status: 200,
      headers: {},
      config,
      data: { success: true, data: ["not-an-object"] },
    });
    await assert.rejects(
      () => storeService.getSettings(),
      (err) => err instanceof ApiError && err.code === "MALFORMED_RESPONSE",
    );

    // 2. Malformed category tree response (object instead of array)
    apiClient.defaults.adapter = async (config) => ({
      status: 200,
      headers: {},
      config,
      data: { success: true, data: { invalid: true } },
    });
    await assert.rejects(
      () => categoryService.getTree(),
      (err) => err instanceof ApiError && err.code === "MALFORMED_RESPONSE",
    );

    // 3. Invalid categoryId argument
    await assert.rejects(
      () => productService.getByCategory({ categoryId: "" }),
      (err) => err instanceof ApiError && err.code === "INVALID_ARGUMENT",
    );

    // 4. Unsuccessful envelope
    apiClient.defaults.adapter = async (config) => ({
      status: 200,
      headers: {},
      config,
      data: { success: false, message: "Backend rejected" },
    });
    await assert.rejects(
      () => productService.getByCategory({ categoryId: "cat-1" }),
      (err) => err instanceof ApiError && err.message === "Backend rejected",
    );

    // 5. HTTP 500 error
    apiClient.defaults.adapter = async (config) => {
      const err = new Error("Internal Server Error");
      err.response = { status: 500, data: { message: "Server down" } };
      throw err;
    };
    await assert.rejects(
      () => storeService.getSettings(),
      (err) => err instanceof ApiError && err.status === 500 && err.message === "Server down",
    );

    // 6. AbortSignal cancellation
    const ac = new AbortController();
    apiClient.defaults.adapter = async (config) => {
      if (config.signal?.aborted) {
        const cancelErr = new Error("canceled");
        cancelErr.code = "ERR_CANCELED";
        cancelErr.name = "CanceledError";
        throw cancelErr;
      }
      return { status: 200, headers: {}, config, data: { success: true, data: [] } };
    };
    ac.abort();
    await assert.rejects(
      () => productService.getByCategory({ categoryId: "cat-1", signal: ac.signal }),
      (err) => err instanceof ApiError && err.isCancelled === true && err.code === "REQUEST_CANCELED",
    );
  } finally {
    apiClient.defaults.adapter = prevAdapter;
  }
});
