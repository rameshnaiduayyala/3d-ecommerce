import { getCategoryTree } from "../api/endpoints.js";
import { ApiError } from "../api/apiError.js";

export const categoryService = {
  async getTree({ signal } = {}) {
    const res = await getCategoryTree({ signal });
    if (!Array.isArray(res?.data)) {
      throw new ApiError({
        message: "Malformed category tree response: expected an array",
        code: "MALFORMED_RESPONSE",
        details: res,
      });
    }
    return res.data;
  },
};
