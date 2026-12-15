import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

/**
 * Reusable Asset Manifest for Market Lane.
 * Any entry marked `fallback: "procedural"` uses high-detail procedural PBR
 * geometry and canvas textures until an external GLB/HDR file is placed at `url`.
 */
export const ASSET_MANIFEST = {
  environment: {
    storeHdri: {
      url: "/assets/hdri/supermarket_interior_1k.hdr",
      type: "hdr",
      fallback: "procedural-pmrem",
      description: "Interior supermarket equirectangular HDRI for reflections and IBL",
    },
  },
  architecture: {
    slidingDoorModule: {
      url: "/assets/architecture/sliding_glass_doors.glb",
      type: "glb",
      fallback: "procedural",
      description: "Automatic dual-panel sliding glass entrance doors with aluminum frame",
    },
    gondolaRack: {
      url: "/assets/fixtures/gondola_double.glb",
      type: "glb",
      fallback: "procedural",
      description: "Double-sided steel supermarket gondola shelving unit",
    },
    chillerCabinet: {
      url: "/assets/fixtures/chiller_glass_door.glb",
      type: "glb",
      fallback: "procedural",
      description: "Refrigerated dairy & beverage glass-door cabinet",
    },
    freezerIsland: {
      url: "/assets/fixtures/freezer_island.glb",
      type: "glb",
      fallback: "procedural",
      description: "Frozen foods glass-top chest freezer island",
    },
    checkoutCounter: {
      url: "/assets/fixtures/checkout_counter.glb",
      type: "glb",
      fallback: "procedural",
      description: "POS checkout counter with conveyor belt and barcode scanner",
    },
    trolley: {
      url: "/assets/props/shopping_trolley.glb",
      type: "glb",
      fallback: "procedural",
      description: "Chrome & polymer supermarket shopping trolley",
    },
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
    // Department-keyed optional GLB overrides; falls back to PBR packaging models.
    box: { url: "/assets/products/packaged_box.glb", type: "glb", fallback: "procedural" },
    can: { url: "/assets/products/tin_can.glb", type: "glb", fallback: "procedural" },
    bottle: { url: "/assets/products/beverage_bottle.glb", type: "glb", fallback: "procedural" },
    milk: { url: "/assets/products/milk_carton.glb", type: "glb", fallback: "procedural" },
    bread: { url: "/assets/products/artisan_bread.glb", type: "glb", fallback: "procedural" },
    tomato: { url: "/assets/products/vine_tomatoes.glb", type: "glb", fallback: "procedural" },
    orange: { url: "/assets/products/navel_oranges.glb", type: "glb", fallback: "procedural" },
  },
};

export function createAssetManager({ dracoPath = "/draco/" } = {}) {
  const gltfCache = new Map();
  const gltfLoader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(dracoPath);
  gltfLoader.setDRACOLoader(draco);

  const rgbeLoader = new RGBELoader();
  const loadedDepartments = new Set();

  async function tryLoadGLB(url) {
    if (gltfCache.has(url)) return gltfCache.get(url);
    try {
      const res = await fetch(url, { method: "HEAD" });
      if (!res.ok) {
        gltfCache.set(url, null);
        return null;
      }
      const gltf = await gltfLoader.loadAsync(url);
      gltf.scene.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      gltfCache.set(url, gltf);
      return gltf;
    } catch {
      gltfCache.set(url, null);
      return null;
    }
  }

  async function tryLoadHDRI(url) {
    try {
      const res = await fetch(url, { method: "HEAD" });
      if (!res.ok) return null;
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
    const models = [...new Set(products.map((p) => p.model).filter(Boolean))];
    await Promise.all(
      models.map((m) => {
        const entry = ASSET_MANIFEST.products[m];
        return entry?.url ? tryLoadGLB(entry.url) : Promise.resolve(null);
      }),
    );
  }

  function createLOD(highDetail, lowDetail, switchDistance = 8) {
    const lod = new T.LOD();
    lod.addLevel(highDetail, 0);
    if (lowDetail) lod.addLevel(lowDetail, switchDistance);
    return lod;
  }

  function dispose() {
    draco.dispose();
    gltfCache.clear();
  }

  return {
    manifest: ASSET_MANIFEST,
    tryLoadGLB,
    tryLoadHDRI,
    preloadDepartment,
    createLOD,
    dispose,
  };
}
