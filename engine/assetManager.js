import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { resolveTextureUrl } from "../utils/url.js";
import { disposeObject3D } from "./disposal.js";

/**
 * Reusable Asset Manifest for the store foundation.
 * Retains environment HDRIs, reusable commercial fixtures, and interactive trolley/checkout models.
 */
export const ASSET_MANIFEST = {
  environment: {
    storeHdri: {
      url: "/assets/hdri/supermarket_interior_1k.hdr",
      type: "hdr",
      fallback: "procedural-pmrem",
      description: "Interior supermarket equirectangular HDRI for reflections and IBL",
    },
    outdoorHdri: {
      url: "/assets/hdri/outdoor_daylight_1k.hdr",
      type: "hdr",
      fallback: "procedural-pmrem",
      description: "Natural outdoor daylight equirectangular HDRI for exterior reflections",
    },
  },
  interactive: {
    trolley: {
      url: "/models/interactive/shopping-trolley.glb",
      type: "glb",
      fallback: "procedural",
      description: "Chrome & polymer supermarket shopping trolley with rotating wheels",
    },
  },
  fixtures: {
    gondolaDouble: { url: "/models/fixtures/gondola-double.glb", type: "glb" },
    wallRack: { url: "/models/fixtures/wall-rack.glb", type: "glb" },
    bakeryShelfWood: { url: "/models/fixtures/bakery-shelf-wood.glb", type: "glb" },
    refrigeratedUnit: { url: "/models/fixtures/refrigerated-unit.glb", type: "glb" },
    featuredDisplay: { url: "/models/fixtures/featured-display.glb", type: "glb" },
    trendingEndcap: { url: "/models/fixtures/trending-endcap.glb", type: "glb" },
    bestSellersEndcap: { url: "/models/fixtures/bestsellers-endcap.glb", type: "glb" },
    checkoutCounter: { url: "/models/fixtures/checkout-counter.glb", type: "glb" },
  },
  architecture: {
    exterior: { url: "/models/architecture/market-lane-exterior.glb", type: "glb" },
  },
};

export function createAssetManager({
  dracoPath = null,
  fetchFn = typeof fetch === "function" ? fetch.bind(globalThis) : null,
  parseGLTF = null,
} = {}) {
  const gltfCache = new Map();
  const inflightGltf = new Map();
  const loadErrors = new Map();
  const texCache = new Map();
  const fallbacks = new Map();
  const gltfLoader = new GLTFLoader();
  const texLoader = new T.TextureLoader();
  texLoader.setCrossOrigin("anonymous");
  const stats = {
    networkRequests: 0,
    cacheHits: 0,
    dedupedHits: 0,
    parseCount: 0,
    totalParseMs: 0,
    failedRequests: 0,
  };
  let draco = null;
  let dracoReady = Promise.resolve();
  if (dracoPath) {
    dracoReady = import("three/examples/jsm/loaders/DRACOLoader.js").then(({ DRACOLoader }) => {
      draco = new DRACOLoader();
      draco.setDecoderPath(dracoPath);
      gltfLoader.setDRACOLoader(draco);
    });
  }

  const rgbeLoader = new HDRLoader();

  function recordFallback(key, reason) {
    if (!fallbacks.has(key)) {
      fallbacks.set(key, reason);
      if (import.meta.env?.DEV) {
        console.warn(`[Asset Fallback] ${key}: ${reason}`);
      }
    }
  }

  function getFallbacks() {
    return [...fallbacks.entries()].map(([key, reason]) => ({ key, reason }));
  }

  function loadTexture(url, { colorSpace = T.SRGBColorSpace, flipY = false, channel = 0, onError = null } = {}) {
    if (!url) return null;
    const resolvedUrl = resolveTextureUrl(url);
    const cacheKey = `${resolvedUrl}|${colorSpace}|${flipY}|${channel}`;
    if (texCache.has(cacheKey)) return texCache.get(cacheKey);
    const tex = texLoader.load(
      resolvedUrl,
      undefined,
      undefined,
      () => {
        onError?.(url);
      },
    );
    tex.colorSpace = colorSpace;
    tex.flipY = flipY;
    tex.channel = channel;
    texCache.set(cacheKey, tex);
    return tex;
  }

  function getLoadError(url) {
    return loadErrors.get(url) || null;
  }

  function getLoadErrors() {
    return [...loadErrors.entries()].map(([url, error]) => ({ url, error }));
  }

  async function tryLoadGLB(url) {
    if (!url) return null;
    if (gltfCache.has(url)) {
      stats.cacheHits++;
      return gltfCache.get(url);
    }
    if (inflightGltf.has(url)) {
      stats.dedupedHits++;
      return inflightGltf.get(url);
    }

    const promise = (async () => {
      try {
        await dracoReady;
        if (!fetchFn) {
          throw new Error("Fetch API unavailable for GLB loading");
        }
        stats.networkRequests++;
        const res = await fetchFn(url);
        const contentType = res.headers?.get?.("content-type") || "";
        if (!res.ok || contentType.includes("text/html")) {
          const reason = !res.ok
            ? `HTTP ${res.status} ${res.statusText || ""}`.trim()
            : `Unexpected content-type "${contentType}" (asset missing or SPA fallback)`;
          throw new Error(reason);
        }

        const buffer = await res.arrayBuffer();
        const slashIdx = url.lastIndexOf("/");
        const resourcePath = slashIdx >= 0 ? url.slice(0, slashIdx + 1) : "";
        const tParse0 = typeof performance !== "undefined" ? performance.now() : Date.now();
        const gltf = parseGLTF
          ? await parseGLTF(buffer, resourcePath, url)
          : await gltfLoader.parseAsync(buffer, resourcePath);
        const tParse1 = typeof performance !== "undefined" ? performance.now() : Date.now();
        stats.parseCount++;
        stats.totalParseMs += Math.max(0, tParse1 - tParse0);

        if (!gltf?.scene) {
          throw new Error("Parsed GLB does not contain a scene");
        }
        gltf.scene.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        loadErrors.delete(url);
        gltfCache.set(url, gltf);
        return gltf;
      } catch (err) {
        stats.failedRequests++;
        const reason = err?.message || String(err);
        loadErrors.set(url, reason);
        gltfCache.delete(url);
        console.error(`[GLB Load Error] ${url}: ${reason}`, err);
        return null;
      } finally {
        inflightGltf.delete(url);
      }
    })();

    inflightGltf.set(url, promise);
    return promise;
  }

  const hdriCache = new Map();
  const inflightHdri = new Map();

  async function tryLoadHDRI(url) {
    if (!url) return null;
    if (hdriCache.has(url)) return hdriCache.get(url);
    if (inflightHdri.has(url)) return inflightHdri.get(url);
    const p = (async () => {
      try {
        if (!fetchFn) return null;
        const res = await fetchFn(url);
        if (!res.ok || res.headers?.get?.("content-type")?.includes("text/html")) return null;
        const buf = await res.arrayBuffer();
        const parsed = rgbeLoader.parse(buf);
        const tex = new T.DataTexture(
          parsed.data,
          parsed.width,
          parsed.height,
          T.RGBAFormat,
          parsed.type,
        );
        tex.mapping = T.EquirectangularReflectionMapping;
        tex.magFilter = T.LinearFilter;
        tex.minFilter = T.LinearFilter;
        tex.needsUpdate = true;
        hdriCache.set(url, tex);
        return tex;
      } catch {
        return null;
      } finally {
        inflightHdri.delete(url);
      }
    })();
    inflightHdri.set(url, p);
    return p;
  }

  const jsonCache = new Map();
  const inflightJson = new Map();

  async function loadJSON(url) {
    if (!url) return null;
    if (jsonCache.has(url)) return jsonCache.get(url);
    if (inflightJson.has(url)) return inflightJson.get(url);
    const p = (async () => {
      try {
        if (!fetchFn) return null;
        const res = await fetchFn(url);
        if (!res.ok) return null;
        const data = await res.json();
        jsonCache.set(url, data);
        return data;
      } catch {
        return null;
      } finally {
        inflightJson.delete(url);
      }
    })();
    inflightJson.set(url, p);
    return p;
  }

  const HIDDEN_PREFIXES = [
    "COL_",
    "Nav_",
    "Slot_",
    "Trolley_Basket_Slot_",
    "Trolley_Handle_Anchor_",
    "Trolley_Steer_",
    "Character_",
  ];
  const HIDDEN_NAMES = new Set([
    "Entrance_Trigger",
    "Player_Spawn",
    "Entrance_Navigation_Point",
  ]);

  function isHelperMarker(name) {
    if (!name) return false;
    if (HIDDEN_NAMES.has(name)) return true;
    return HIDDEN_PREFIXES.some((p) => name.startsWith(p));
  }

  async function cloneCachedGLB(url) {
    const gltf = await tryLoadGLB(url);
    if (!gltf) return null;
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if (isHelperMarker(obj.name)) {
        obj.visible = false;
        obj.castShadow = false;
        obj.receiveShadow = false;
      } else if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return clone;
  }

  function getStats() {
    return {
      ...stats,
      cachedGLBs: gltfCache.size,
      cachedTextures: texCache.size,
    };
  }

  function dispose() {
    draco?.dispose();
    for (const tex of texCache.values()) tex.dispose();
    texCache.clear();
    for (const hdr of hdriCache.values()) hdr?.dispose?.();
    hdriCache.clear();
    inflightHdri.clear();
    for (const gltf of gltfCache.values()) {
      if (gltf?.scene) disposeObject3D(gltf.scene);
    }
    gltfCache.clear();
    inflightGltf.clear();
    loadErrors.clear();
    jsonCache.clear();
    inflightJson.clear();
    fallbacks.clear();
  }

  return {
    manifest: ASSET_MANIFEST,
    tryLoadGLB,
    cloneCachedGLB,
    loadTexture,
    recordFallback,
    getFallbacks,
    getLoadError,
    getLoadErrors,
    getStats,
    loadJSON,
    tryLoadHDRI,
    dispose,
  };
}
