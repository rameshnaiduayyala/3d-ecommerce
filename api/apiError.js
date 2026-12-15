import axios from "axios";

export class ApiError extends Error {
  constructor({
    message = "An unexpected API error occurred",
    status = null,
    code = "API_ERROR",
    details = null,
    isCancelled = false,
    originalError = null,
  } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.isCancelled = isCancelled;
    this.originalError = originalError;
  }
}

export function normalizeApiError(error) {
  if (error instanceof ApiError) return error;

  if (
    axios.isCancel(error) ||
    error?.code === "ERR_CANCELED" ||
    error?.name === "AbortError" ||
    error?.name === "CanceledError"
  ) {
    return new ApiError({
      message: "Request cancelled",
      status: null,
      code: "REQUEST_CANCELED",
      isCancelled: true,
      originalError: error,
    });
  }

  if (error?.response) {
    const { status, data } = error.response;
    const msg =
      (typeof data?.message === "string" && data.message.trim()) ||
      error.message ||
      `Request failed with status ${status}`;
    return new ApiError({
      message: msg,
      status,
      code: data?.code || `HTTP_${status}`,
      details: data?.meta ?? data?.errors ?? null,
      originalError: error,
    });
  }

  if (error?.code === "ECONNABORTED") {
    return new ApiError({
      message: "Request timed out",
      status: null,
      code: "REQUEST_TIMEOUT",
      originalError: error,
    });
  }

  return new ApiError({
    message: error?.message || "Network error",
    status: null,
    code: error?.code || "NETWORK_ERROR",
    originalError: error,
  });
}
