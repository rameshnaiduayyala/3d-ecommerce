/**
 * Estimates GPU texture memory in bytes (RGBA8 + ~33% mipmap overhead when mipmaps are enabled).
 */
export function estimateTextureBytes(width = 0, height = 0, { mipmaps = true, bytesPerPixel = 4 } = {}) {
  const base = Math.max(0, width) * Math.max(0, height) * bytesPerPixel;
  return mipmaps ? Math.round(base * 1.333) : base;
}

/**
 * Reference-counted texture cache that prevents premature disposal of shared
 * textures and safely disposes GPU resources when refCount reaches zero.
 */
export function createRefCountedTextureCache() {
  const entries = new Map();

  function acquire(key, createFn, meta = {}) {
    if (!key) return null;
    const existing = entries.get(key);
    if (existing) {
      existing.refCount += 1;
      return existing.texture;
    }
    const texture = typeof createFn === "function" ? createFn() : null;
    if (!texture) return null;
    const w = meta.width ?? texture.image?.width ?? 0;
    const h = meta.height ?? texture.image?.height ?? 0;
    entries.set(key, {
      texture,
      refCount: 1,
      bytes: estimateTextureBytes(w, h, { mipmaps: meta.mipmaps !== false }),
    });
    return texture;
  }

  function release(key) {
    const existing = entries.get(key);
    if (!existing) return false;
    existing.refCount -= 1;
    if (existing.refCount <= 0) {
      existing.texture?.dispose?.();
      entries.delete(key);
      return true;
    }
    return false;
  }

  function getRefCount(key) {
    return entries.get(key)?.refCount ?? 0;
  }

  function getStats() {
    let totalBytes = 0;
    let totalRefs = 0;
    for (const e of entries.values()) {
      totalBytes += e.bytes;
      totalRefs += e.refCount;
    }
    return {
      activeTextures: entries.size,
      totalRefs,
      estimatedBytes: totalBytes,
      estimatedMB: +(totalBytes / (1024 * 1024)).toFixed(2),
    };
  }

  function clear() {
    for (const e of entries.values()) {
      e.texture?.dispose?.();
    }
    entries.clear();
  }

  return { acquire, release, getRefCount, getStats, clear };
}
