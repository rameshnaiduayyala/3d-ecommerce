import * as T from "three";
import { createRefCountedTextureCache } from "../../engine/textureCache.js";
import { disposeObject3D } from "../../engine/disposal.js";
import { resolveTextureUrl } from "../../utils/url.js";

/**
 * Collects digital display banners from live VanomShop /store metadata.heroBanners
 * and active categoryTree categoryBannerImage / categoryBannerImages without
 * hardcoding any promotional content.
 */
export function collectDisplayBanners({ storeSettings = null, categoryTree = [] } = {}) {
  const banners = [];
  const seenUrls = new Set();

  for (const hb of storeSettings?.heroBanners || []) {
    if (!hb?.imageUrl || seenUrls.has(hb.imageUrl)) continue;
    seenUrls.add(hb.imageUrl);
    banners.push({
      id: hb.id,
      imageUrl: hb.imageUrl,
      title: hb.title || storeSettings?.storeName || "",
      ctaType: hb.ctaType || (hb.productId ? "product" : hb.categoryId ? "category" : null),
      categoryId: hb.categoryId || null,
      productId: hb.productId || null,
    });
  }

  function visitCategory(node, rootDeptId) {
    if (!node || node.isActive === false) return;
    const deptId = rootDeptId || node.id;
    const urls = [];
    if (typeof node.categoryBannerImage === "string" && node.categoryBannerImage.trim()) {
      urls.push(node.categoryBannerImage.trim());
    }
    if (Array.isArray(node.categoryBannerImages)) {
      for (const u of node.categoryBannerImages) {
        if (typeof u === "string" && u.trim()) urls.push(u.trim());
      }
    }
    for (const url of urls) {
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      banners.push({
        id: `cat-banner-${node.id}`,
        imageUrl: url,
        title: node.name || "",
        ctaType: "category",
        categoryId: deptId,
        productId: null,
      });
    }
    for (const ch of node.children || []) visitCategory(ch, deptId);
  }

  for (const root of Array.isArray(categoryTree) ? categoryTree : []) {
    visitCategory(root, root?.id);
  }

  return banners;
}

function createFallbackBannerTexture(title) {
  if (typeof document === "undefined" || !document.createElement) return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#171c22";
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#d8ad48";
  ctx.fillRect(0, 244, 512, 12);
  ctx.fillStyle = "#faf8ef";
  ctx.font = "700 28px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(title || "FEATURED").toUpperCase(), 256, 128, 460);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function acquireBannerTexture(banner, { assets, textureCache, acquiredKeys, onError }) {
  const key = `banner:${banner.imageUrl}`;
  const tex = textureCache.acquire(
    key,
    () => {
      if (assets?.loadTexture) {
        return assets.loadTexture(banner.imageUrl, {
          colorSpace: T.SRGBColorSpace,
          flipY: true,
          onError,
        });
      }
      const loader = new T.TextureLoader();
      loader.setCrossOrigin("anonymous");
      const t = loader.load(resolveTextureUrl(banner.imageUrl), undefined, undefined, () => onError?.(banner.imageUrl));
      t.colorSpace = T.SRGBColorSpace;
      t.flipY = true;
      return t;
    },
    { width: 1024, height: 512, mipmaps: true },
  );
  if (tex) acquiredKeys.push(key);
  return tex;
}

/**
 * Builds lightweight rectangular digital advertising display boards inside the
 * compact store, caching banner textures and rotating banners on a timer.
 */
export function createDigitalDisplayBoards({
  set,
  storeSettings = null,
  categoryTree = [],
  rackAssignments = null,
  assets = null,
  textureCache = createRefCountedTextureCache(),
  rotationIntervalSec = 6.0,
} = {}) {
  const banners = collectDisplayBanners({ storeSettings, categoryTree });
  const root = new T.Group();
  root.name = "Store_DigitalDisplays";
  set?.add?.(root);

  if (!banners.length) {
    root.visible = false;
    return {
      root,
      banners: [],
      screens: [],
      update() {},
      getBannerAction: () => null,
      dispose() {
        root.removeFromParent();
      },
    };
  }

  const acquiredKeys = [];
  const fallbackTextures = [];
  const bannerByTextureIdx = new Map();

  const bannerTextures = banners.map((b, idx) => {
    const tex = acquireBannerTexture(b, {
      assets,
      textureCache,
      acquiredKeys,
      onError: () => {
        const fb = createFallbackBannerTexture(b.title);
        if (!fb) return;
        fallbackTextures.push(fb);
        bannerByTextureIdx.set(idx, fb);
        for (const board of boards) {
          if (board.screenMesh.userData.bannerIndex === idx) {
            board.screenMat.map = fb;
            board.screenMat.needsUpdate = true;
          }
        }
      },
    });
    return tex;
  });

  const frameGeo = new T.BoxGeometry(1.94, 1.04, 0.05);
  const frameMat = new T.MeshStandardMaterial({
    color: "#1a1f26",
    roughness: 0.4,
    metalness: 0.65,
  });
  const screenGeo = new T.PlaneGeometry(1.84, 0.94);

  const placements = [
    { name: "DigitalDisplay_Entrance", pos: [-4.4, 1.92, 6.95], rotY: 0.42, startOffset: 0 },
    { name: "DigitalDisplay_EntranceRight", pos: [4.4, 1.92, 6.95], rotY: -0.42, startOffset: Math.min(2, banners.length - 1) },
    { name: "DigitalDisplay_Rear", pos: [0, 2.65, -7.82], rotY: 0, startOffset: Math.min(1, banners.length - 1) },
  ];

  const boards = [];
  const screens = [];

  for (const cfg of placements) {
    const boardGroup = new T.Group();
    boardGroup.name = cfg.name;
    boardGroup.position.set(...cfg.pos);
    boardGroup.rotation.y = cfg.rotY;

    const frameMesh = new T.Mesh(frameGeo, frameMat);
    boardGroup.add(frameMesh);

    const screenMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      map: bannerTextures[cfg.startOffset] || null,
    });
    const screenMesh = new T.Mesh(screenGeo, screenMat);
    screenMesh.name = `${cfg.name}_Screen`;
    screenMesh.position.z = 0.028;
    screenMesh.userData.bannerIndex = cfg.startOffset;
    boardGroup.add(screenMesh);

    root.add(boardGroup);
    boards.push({ screenMesh, screenMat, offset: cfg.startOffset, pool: null });
    screens.push(screenMesh);
  }

  // Per-department categoryBannerImage display boards mounted above assigned departments
  if (rackAssignments && rackAssignments.size > 0) {
    const deptCoords = new Map();
    for (const info of rackAssignments.values()) {
      if (!info?.departmentId || !Array.isArray(info.position)) continue;
      if (!deptCoords.has(info.departmentId)) {
        deptCoords.set(info.departmentId, []);
      }
      deptCoords.get(info.departmentId).push(info.position);
    }

    const deptFrameGeo = new T.BoxGeometry(1.42, 0.76, 0.04);
    const deptScreenGeo = new T.PlaneGeometry(1.34, 0.68);

    for (const [deptId, positions] of deptCoords.entries()) {
      const catBannerIndices = [];
      for (let i = 0; i < banners.length; i++) {
        if (banners[i].categoryId === deptId && banners[i].id.startsWith("cat-banner-")) {
          catBannerIndices.push(i);
        }
      }
      if (!catBannerIndices.length) continue;

      const sum = positions.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]);
      const cx = sum[0] / positions.length;
      const cz = sum[2] / positions.length;

      const boardGroup = new T.Group();
      boardGroup.name = `DigitalDisplay_Dept_${deptId}`;
      boardGroup.position.set(cx, 2.52, cz);

      const frameMesh = new T.Mesh(deptFrameGeo, frameMat);
      boardGroup.add(frameMesh);

      const initialIdx = catBannerIndices[0];
      const screenMat = new T.MeshBasicMaterial({
        color: 0xffffff,
        map: bannerTextures[initialIdx] || null,
        side: T.DoubleSide,
      });
      const screenMesh = new T.Mesh(deptScreenGeo, screenMat);
      screenMesh.name = `DigitalDisplay_Dept_${deptId}_Screen`;
      screenMesh.position.z = 0.024;
      screenMesh.userData.bannerIndex = initialIdx;
      boardGroup.add(screenMesh);

      root.add(boardGroup);
      boards.push({ screenMesh, screenMat, offset: 0, pool: catBannerIndices });
      screens.push(screenMesh);
    }
  }

  let elapsed = 0;
  let stepIndex = 0;

  function update(dt) {
    if (banners.length <= 1) return;
    elapsed += dt;
    if (elapsed >= rotationIntervalSec) {
      elapsed %= rotationIntervalSec;
      stepIndex += 1;
      for (const b of boards) {
        const idx = b.pool
          ? b.pool[stepIndex % b.pool.length]
          : (stepIndex + b.offset) % banners.length;
        b.screenMesh.userData.bannerIndex = idx;
        b.screenMat.map = bannerByTextureIdx.get(idx) || bannerTextures[idx] || null;
        b.screenMat.needsUpdate = true;
      }
    }
  }

  function getBannerAction(screenMesh) {
    const idx = screenMesh?.userData?.bannerIndex;
    if (typeof idx !== "number" || !banners[idx]) return null;
    const b = banners[idx];
    return {
      title: b.title || "Featured",
      ctaType: b.ctaType,
      categoryId: b.categoryId,
      productId: b.productId,
    };
  }

  function dispose() {
    for (const k of acquiredKeys) textureCache.release(k);
    for (const fb of fallbackTextures) fb.dispose();
    disposeObject3D(root);
    root.removeFromParent();
  }

  return { root, banners, screens, update, getBannerAction, dispose };
}
