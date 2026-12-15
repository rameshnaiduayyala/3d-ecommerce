import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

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
    checkout: {
      url: "/models/interactive/checkout-station.glb",
      type: "glb",
      fallback: "procedural",
      description: "Interactive checkout counter with conveyor belt, scanner, and POS",
    },
  },
  fixtures: {
    gondolaDouble: { url: "/models/fixtures/gondola-double.glb", type: "glb" },
    wallRack: { url: "/models/fixtures/wall-rack.glb", type: "glb" },
    produceBinWood: { url: "/models/fixtures/produce-bin-wood.glb", type: "glb" },
    produceStandAngled: { url: "/models/fixtures/produce-stand-angled.glb", type: "glb" },
    bakeryShelfWood: { url: "/models/fixtures/bakery-shelf-wood.glb", type: "glb" },
    bakeryCounterGlass: { url: "/models/fixtures/bakery-counter-glass.glb", type: "glb" },
    dairyFridge: { url: "/models/fixtures/dairy-fridge.glb", type: "glb" },
    beverageChiller: { url: "/models/fixtures/beverage-chiller.glb", type: "glb" },
    chestFreezer: { url: "/models/fixtures/chest-freezer.glb", type: "glb" },
    endcapPromo: { url: "/models/fixtures/endcap-promo.glb", type: "glb" },
    palletDisplay: { url: "/models/fixtures/pallet-display.glb", type: "glb" },
    pegboardRack: { url: "/models/fixtures/pegboard-rack.glb", type: "glb" },
    checkoutCounter: { url: "/models/fixtures/checkout-counter.glb", type: "glb" },
  },
};

export function createAssetManager({ dracoPath = null } = {}) {
  const gltfCache = new Map();
  const gltfMetaCache = new Map();
  const loadErrors = new Map();
  const texCache = new Map();
  const fallbacks = new Map();
  const gltfLoader = new GLTFLoader();
  const texLoader = new T.TextureLoader();
  texLoader.setCrossOrigin("anonymous");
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

  function loadTexture(url, { colorSpace = T.SRGBColorSpace, flipY = false, channel = 0 } = {}) {
    if (!url) return null;
    const cacheKey = `${url}|${colorSpace}|${flipY}|${channel}`;
    if (texCache.has(cacheKey)) return texCache.get(cacheKey);
    const tex = texLoader.load(url);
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
    try {
      await dracoReady;
      const res = await fetch(url, { method: "HEAD", cache: "no-cache" });
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || contentType.includes("text/html")) {
        const reason = !res.ok
          ? `HTTP ${res.status} ${res.statusText || ""}`.trim()
          : `Unexpected content-type "${contentType}" (asset missing or SPA fallback)`;
        loadErrors.set(url, reason);
        gltfCache.set(url, null);
        console.error(`[Missing GLB] ${url}: ${reason}`);
        return null;
      }

      const sig = `${res.headers.get("etag") || ""}|${res.headers.get("last-modified") || ""}|${res.headers.get("content-length") || ""}`;
      if (gltfCache.has(url) && gltfMetaCache.get(url) === sig) {
        return gltfCache.get(url);
      }

      const gltf = await gltfLoader.loadAsync(url);
      gltf.scene.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      loadErrors.delete(url);
      gltfCache.set(url, gltf);
      gltfMetaCache.set(url, sig);
      return gltf;
    } catch (err) {
      const reason = err?.message || String(err);
      loadErrors.set(url, reason);
      gltfCache.set(url, null);
      console.error(`[GLB Load Error] ${url}: ${reason}`, err);
      return null;
    }
  }

  async function tryLoadHDRI(url) {
    try {
      const res = await fetch(url, { method: "HEAD" });
      if (!res.ok || res.headers.get("content-type")?.includes("text/html")) return null;
      const tex = await rgbeLoader.loadAsync(url);
      tex.mapping = T.EquirectangularReflectionMapping;
      return tex;
    } catch {
      return null;
    }
  }

  const jsonCache = new Map();

  async function loadJSON(url) {
    if (jsonCache.has(url)) return jsonCache.get(url);
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      jsonCache.set(url, data);
      return data;
    } catch {
      return null;
    }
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

  function dispose() {
    draco?.dispose();
    for (const tex of texCache.values()) tex.dispose();
    texCache.clear();
    gltfCache.clear();
    gltfMetaCache.clear();
    loadErrors.clear();
    jsonCache.clear();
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
    loadJSON,
    tryLoadHDRI,
    dispose,
  };
}
