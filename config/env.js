const DEFAULT_API_BASE_URL = "https://api.vanomshop.com/api/v1";
const DEFAULT_API_TIMEOUT_MS = 10000;

function readEnv(key) {
  if (typeof import.meta !== "undefined" && import.meta.env && key in import.meta.env) {
    return import.meta.env[key];
  }
  if (typeof process !== "undefined" && process.env && key in process.env) {
    return process.env[key];
  }
  return undefined;
}

function normalizeBaseUrl(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  const url = value || DEFAULT_API_BASE_URL;
  return url.replace(/\/+$/, "");
}

function normalizeTimeout(raw) {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_API_TIMEOUT_MS;
}

export const ENV = Object.freeze({
  apiBaseUrl: normalizeBaseUrl(readEnv("VITE_API_BASE_URL")),
  apiTimeoutMs: normalizeTimeout(readEnv("VITE_API_TIMEOUT_MS")),
  isDev: Boolean(readEnv("DEV")),
});
