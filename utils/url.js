/**
 * Resolves external asset URLs through the Vite dev proxy when running locally
 * so CORS-restricted CDN hosts (e.g. assets.raphaedgeai.com) can load into WebGL textures.
 */
export function resolveTextureUrl(url) {
  if (!url || typeof url !== "string") return url;
  const trimmed = url.trim();
  const isDev = typeof import.meta !== "undefined" && Boolean(import.meta.env?.DEV);
  if (typeof window !== "undefined" && isDev) {
    if (trimmed.startsWith("https://assets.raphaedgeai.com/")) {
      return trimmed.replace("https://assets.raphaedgeai.com", "/raphaedgeai-assets");
    }
  }
  return trimmed;
}
