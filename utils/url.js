/**
 * Resolves external asset URLs through the local Vite dev proxy or Vercel rewrite
 * (/raphaedgeai-assets) so CORS-restricted CDN hosts load cleanly into WebGL textures.
 */
export function resolveTextureUrl(url) {
  if (!url || typeof url !== "string") return url;
  const trimmed = url.trim();
  if (typeof window !== "undefined") {
    if (trimmed.startsWith("https://assets.raphaedgeai.com/")) {
      return trimmed.replace("https://assets.raphaedgeai.com", "/raphaedgeai-assets");
    }
  }
  return trimmed;
}
