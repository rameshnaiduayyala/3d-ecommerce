import { getStore } from "../api/endpoints.js";
import { ApiError } from "../api/apiError.js";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export const storeService = {
  async getSettings({ signal } = {}) {
    const res = await getStore({ signal });
    if (!isPlainObject(res?.data)) {
      throw new ApiError({
        message: "Malformed store settings response: expected an object",
        code: "MALFORMED_RESPONSE",
        details: res,
      });
    }
    return res.data;
  },
};
