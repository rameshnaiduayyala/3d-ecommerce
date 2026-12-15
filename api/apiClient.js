import axios from "axios";
import { ENV } from "../config/env.js";
import { ApiError, normalizeApiError } from "./apiError.js";

export const apiClient = axios.create({
  baseURL: ENV.apiBaseUrl,
  timeout: ENV.apiTimeoutMs,
  headers: {
    Accept: "application/json",
  },
});

apiClient.interceptors.response.use(
  (response) => {
    const payload = response.data;
    if (payload && typeof payload === "object" && "success" in payload) {
      if (payload.success === false) {
        return Promise.reject(
          new ApiError({
            message: payload.message || "API request was unsuccessful",
            status: response.status,
            code: payload.code || "API_FAILURE",
            details: payload.meta ?? null,
          }),
        );
      }
      return {
        success: true,
        message: payload.message ?? "",
        data: payload.data,
        meta: payload.meta ?? null,
      };
    }
    return {
      success: true,
      message: "",
      data: payload,
      meta: null,
    };
  },
  (error) => Promise.reject(normalizeApiError(error)),
);

export function request(config) {
  return apiClient.request(config);
}
