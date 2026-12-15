import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

/**
 * Reusable Asset Manifest for Market Lane.
 * Any entry marked `fallback: "procedural"` uses high-detail procedural PBR
 * geometry and canvas textures until an external GLB/HDR file is placed at `url`.
 */
export function tuneProductPbrMaterial(mat, meta = null, hasRoughnessMap = false) {
  if (!mat) return;
  const n = mat.name || "";
  if (n === "Mat_ProdCanMetal") {
    mat.metalness = 0.9;
    mat.roughness = 0.28;
  } else if (n === "Mat_ProdClearPET" || n === "Mat_ProdPlasticCap") {
    mat.metalness = 0.0;
    mat.roughness = 0.16;
  } else if (n === "Mat_ProdGreenGlass" || n === "Mat_ProdClearGlass") {
    mat.metalness = 0.0;
    mat.roughness = 0.08;
    if ("ior" in mat) mat.ior = 1.5;
  } else if (n === "Mat_ProdCardboard") {
    mat.metalness = 0.0;
    mat.roughness = 0.65;
  } else if (n === "Mat_ProdPouch") {
    mat.metalness = 0.18;
    mat.roughness = 0.34;
  } else if (n === "Mat_ProdWovenBag") {
    mat.metalness = 0.0;
    mat.roughness = 0.72;
  } else if (n === "Mat_ProdOrange" || n === "Mat_ProdTomato") {
    mat.metalness = 0.0;
    mat.roughness = 0.42;
  } else if (n === "Mat_ProdStemGreen") {
    mat.metalness = 0.0;
    mat.roughness = 0.68;
  } else if (n === "Mat_ProdLabel" && !hasRoughnessMap) {
    const asset = String(meta?.asset || "");
    if (asset.includes("snack-pouch")) {
      mat.metalness = 0.14;
      mat.roughness = 0.32;
    } else if (asset.includes("product-box") || asset.includes("milk-carton")) {
      mat.metalness = 0.0;
      mat.roughness = 0.56;
    } else if (
      asset.includes("food-can") ||
      asset.includes("beverage-can") ||
      asset.includes("glass-bottle") ||
      asset.includes("plastic-bottle") ||
      asset.includes("jar")
    ) {
      mat.metalness = 0.04;
      mat.roughness = 0.34;
    }
  }
}

export function applyProductMaterialOverrides(root, meta, loadTextureFn) {
  if (!root || !meta) return;
  const hasLabelMat = (() => {
    let found = false;
    root.traverse((m) => {
      if (m.isMesh && m.material?.name === "Mat_ProdLabel") found = true;
    });
    return found;
  })();

  const pkgTex = meta.packagingTexture
    ? loadTextureFn(meta.packagingTexture, { colorSpace: T.SRGBColorSpace, flipY: false })
    : null;
  const roughTex = meta.roughnessMap
    ? loadTextureFn(meta.roughnessMap, { colorSpace: T.NoColorSpace, flipY: false })
    : null;

  root.traverse((m) => {
    if (!m.isMesh || !m.material) return;
    const matName = m.material.name || "";
    const isLabel = !hasLabelMat || matName === "Mat_ProdLabel";
    m.material = m.material.clone();
    if (isLabel && pkgTex) {
      m.material.map = pkgTex;
      m.material.color.setHex(0xffffff);
      if (roughTex) {
        m.material.roughnessMap = roughTex;
        m.material.roughness = 1.0;
      }
      tuneProductPbrMaterial(m.material, meta, !!roughTex);
      m.material.needsUpdate = true;
    } else if (!pkgTex && m.material.color && meta.tintColor && isLabel) {
      m.material.color.lerp(new T.Color(meta.tintColor), 0.55);
      tuneProductPbrMaterial(m.material, meta, false);
      m.material.needsUpdate = true;
    } else {
      tuneProductPbrMaterial(m.material, meta, false);
      m.material.needsUpdate = true;
    }
  });
}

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
  architecture: {
    shell: {
      url: "/models/architecture/market-lane-shell.glb",
      type: "glb",
      fallback: "procedural",
      description: "40m x 50m Market Lane architectural shell, ceiling, signage, and entrance",
    },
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
  characters: {
    shopperRig: {
      url: "/assets/characters/shopper_rigged.glb",
      type: "glb",
      fallback: "procedural-rig",
      description: "Rigged human shopper skeleton (Mixamo/ReadyPlayerMe compatible)",
    },
    npcShopper: {
      url: "/assets/characters/npc_shopper.glb",
      type: "glb",
      fallback: "procedural-rig",
      description: "NPC shopper character with walk & idle clips",
    },
    npcStaff: {
      url: "/assets/characters/npc_staff.glb",
      type: "glb",
      fallback: "procedural-rig",
      description: "Store associate character in Market Lane uniform",
    },
  },
  products: {
    box: { url: "/models/products/product-box.glb", type: "glb", fallback: "procedural" },
    can: { url: "/models/products/beverage-can.glb", type: "glb", fallback: "procedural" },
    bottle: { url: "/models/products/plastic-bottle.glb", type: "glb", fallback: "procedural" },
    "olive-oil": { url: "/models/products/glass-bottle.glb", type: "glb", fallback: "procedural" },
    milk: { url: "/models/products/milk-carton.glb", type: "glb", fallback: "procedural" },
    bread: { url: "/models/products/bread-loaf.glb", type: "glb", fallback: "procedural" },
    roll: { url: "/models/products/bread-loaf.glb", type: "glb", fallback: "procedural" },
    tomato: { url: "/models/products/vegetable-produce.glb", type: "glb", fallback: "procedural" },
    orange: { url: "/models/products/fruit-produce.glb", type: "glb", fallback: "procedural" },
    tub: { url: "/models/products/jar.glb", type: "glb", fallback: "procedural" },
    bag: { url: "/models/products/snack-pouch.glb", type: "glb", fallback: "procedural" },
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

  const rgbeLoader = new RGBELoader();
  const loadedDepartments = new Set();

  function recordFallback(key, reason) {
    if (!fallbacks.has(key)) {
      fallbacks.set(key, reason);
      if (import.meta.env?.DEV) {
        console.warn(`[MarketLane Asset Fallback] ${key}: ${reason}`);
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
        console.error(`[MarketLane Missing GLB] ${url}: ${reason}`);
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
      console.error(`[MarketLane GLB Load Error] ${url}: ${reason}`, err);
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

  /**
   * Department-wise progressive asset preload.
   * Resolves immediately for procedural fallbacks while warming external GLB cache.
   */
  async function preloadDepartment(departmentId, products = []) {
    if (loadedDepartments.has(departmentId)) return;
    loadedDepartments.add(departmentId);
    for (const p of products) {
      const url = p?.primaryImage || p?.image || (p?.id ? `/assets/textures/products/${p.id}.png` : null);
      if (url) {
        loadTexture(url, {
          colorSpace: T.SRGBColorSpace,
          flipY: true,
        });
      }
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
    "MarketLane_EnvelopeGuide",
    "MarketLane_Origin_Datum",
    "MarketLane_CeilingDatum_5m",
  ]);

  function isHelperMarker(name) {
    if (!name) return false;
    if (HIDDEN_NAMES.has(name)) return true;
    return HIDDEN_PREFIXES.some((p) => name.startsWith(p));
  }

  async function cloneCachedGLB(url) {
    const gltf = await tryLoadGLB(url);
    if (!gltf) return null;
    // Clone scene hierarchy while sharing BufferGeometry & Material instances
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

  function createLOD(highDetail, lowDetail, switchDistance = 12) {
    const lod = new T.LOD();
    lod.addLevel(highDetail, 0);
    if (lowDetail) lod.addLevel(lowDetail, switchDistance);
    return lod;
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
    preloadDepartment,
    createLOD,
    dispose,
  };
}
