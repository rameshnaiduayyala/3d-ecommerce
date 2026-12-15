import test from "node:test";
import assert from "node:assert/strict";
import { ENV } from "../config/env.js";
import { apiClient } from "../api/apiClient.js";
import { ApiError, normalizeApiError } from "../api/apiError.js";
import { API_ROUTES, getStore, getCategoryTree, getProducts } from "../api/endpoints.js";

test("ENV configures base URL and timeout without secrets", () => {
  assert.equal(ENV.apiBaseUrl, "https://api.vanomshop.com/api/v1");
  assert.equal(ENV.apiTimeoutMs, 10000);
  assert.equal(apiClient.defaults.baseURL, "https://api.vanomshop.com/api/v1");
  assert.equal(apiClient.defaults.timeout, 10000);
});

test("apiClient unwraps standard response envelope and rejects success: false", async () => {
  const prevAdapter = apiClient.defaults.adapter;
  try {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === API_ROUTES.STORE) {
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: { success: true, message: "Store loaded", data: { id: "s1" }, meta: { version: 1 } },
        };
      }
      if (config.url === API_ROUTES.CATEGORIES_TREE) {
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: { success: true, message: "OK", data: [{ id: "c1", children: [] }] },
        };
      }
      return {
        status: 200,
        statusText: "OK",
        headers: {},
        config,
        data: { success: false, message: "Out of range", meta: { page: 99 } },
      };
    };

    const storeRes = await getStore();
    assert.deepEqual(storeRes, {
      success: true,
      message: "Store loaded",
      data: { id: "s1" },
      meta: { version: 1 },
    });

    const catRes = await getCategoryTree();
    assert.equal(catRes.data.length, 1);
    assert.equal(catRes.meta, null);

    await assert.rejects(
      () => getProducts({ params: { page: 99 } }),
      (err) => err instanceof ApiError && err.message === "Out of range" && err.details?.page === 99,
    );
  } finally {
    apiClient.defaults.adapter = prevAdapter;
  }
});

test("normalizeApiError handles cancellation, HTTP errors, and timeouts", () => {
  const canceled = normalizeApiError({ code: "ERR_CANCELED", name: "CanceledError" });
  assert.equal(canceled.isCancelled, true);
  assert.equal(canceled.code, "REQUEST_CANCELED");

  const httpErr = normalizeApiError({ response: { status: 404, data: { message: "Not found" } } });
  assert.equal(httpErr.status, 404);
  assert.equal(httpErr.code, "HTTP_404");
  assert.equal(httpErr.message, "Not found");

  const timeoutErr = normalizeApiError({ code: "ECONNABORTED" });
  assert.equal(timeoutErr.code, "REQUEST_TIMEOUT");
});
