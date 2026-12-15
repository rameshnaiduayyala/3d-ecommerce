import * as T from "three";
import { createRefCountedTextureCache } from "../../engine/textureCache.js";
import { disposeObject3D } from "../../engine/disposal.js";
import { resolveTextureUrl } from "../../utils/url.js";

/**
 * Collects digital signage banners from live VanomShop /store metadata.heroBanners
 * and active categoryTree categoryBannerImage / categoryBannerImages without
 * hardcoding any promotional content.
 */
export function collectDisplayBanners({ storeSettings = null, categoryTree = [] } = {}) {
  const banners = [];
  const seenUrls = new Set();

  for (const hb of storeSettings?.heroBanners || []) {
    const imgUrl = hb?.imageUrl || hb?.image;
    if (!imgUrl || seenUrls.has(imgUrl)) continue;
    seenUrls.add(imgUrl);
    const productId = hb.selectedProductId || hb.productId || null;
    const categoryId = hb.selectedCategoryId || hb.categoryId || null;
    const linkType = hb.linkType || hb.ctaType || (productId ? "product" : categoryId ? "category" : null);
    banners.push({
      id: hb.id,
      imageUrl: imgUrl,
      title: hb.title || storeSettings?.storeName || "",
      ctaType: linkType,
      linkType,
      ctaLink: hb.ctaLink || null,
      selectedProductId: productId,
      selectedCategoryId: categoryId,
      categoryId,
      productId,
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
        linkType: "category",
        ctaLink: node.slug ? `/products?category=${node.slug}` : null,
        selectedProductId: null,
        selectedCategoryId: deptId,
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
  if (typeof ctx.fillText === "function") {
    ctx.fillText(String(title || "FEATURED").toUpperCase(), 256, 128, 460);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Validates a banner CTA target against live store targets and department destinations.
 */
export function validateBannerTarget(banner, { targets = null, destinations = null } = {}) {
  if (!banner) return null;
  const productId = banner.selectedProductId || banner.productId || null;
  const categoryId = banner.selectedCategoryId || banner.categoryId || null;

  if (productId && (!targets || targets[productId])) {
    return { valid: true, type: "product", productId, categoryId, title: banner.title || "Product" };
  }
  if (categoryId && (!destinations || destinations.has(categoryId))) {
    return { valid: true, type: "category", productId: null, categoryId, title: banner.title || "Department" };
  }
  return { valid: false, type: banner.linkType || banner.ctaType || null, productId, categoryId, title: banner.title || "Featured" };
}

/**
 * Centralized Enterprise Digital Signage Manager.
 * Handles bounded concurrent texture loading, texture caching, lightweight
 * fade transitions, visibility-aware rotation pausing, and validated CTA routing.
 */
export function createDigitalSignageManager({
  set,
  storeSettings = null,
  categoryTree = [],
  rackAssignments = null,
  assets = null,
  textureCache = createRefCountedTextureCache(),
  rotationIntervalSec = 6.0,
  fadeDurationSec = 0.45,
  maxConcurrency = 3,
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
  const bannerTextures = new Array(banners.length).fill(null);

  const boards = [];
  const screens = [];

  function handleBannerError(idx, banner) {
    const fb = createFallbackBannerTexture(banner.title);
    if (!fb) return;
    fallbackTextures.push(fb);
    bannerByTextureIdx.set(idx, fb);
    for (const board of boards) {
      if (board.screenMesh.userData.bannerIndex === idx) {
        board.screenMat.map = fb;
        board.screenMat.needsUpdate = true;
      }
    }
  }

  // Bounded concurrent texture loading queue
  let nextLoadIdx = 0;
  function loadSingleBanner(idx) {
    const b = banners[idx];
    const key = `banner:${b.imageUrl}`;
    const tex = textureCache.acquire(
      key,
      () => {
        if (assets?.loadTexture) {
          return assets.loadTexture(b.imageUrl, {
            colorSpace: T.SRGBColorSpace,
            flipY: true,
            onError: () => handleBannerError(idx, b),
          });
        }
        const loader = new T.TextureLoader();
        loader.setCrossOrigin("anonymous");
        const t = loader.load(
          resolveTextureUrl(b.imageUrl),
          undefined,
          undefined,
          () => handleBannerError(idx, b),
        );
        t.colorSpace = T.SRGBColorSpace;
        t.flipY = true;
        return t;
      },
      { width: 1024, height: 512, mipmaps: true },
    );
    if (tex) acquiredKeys.push(key);
    bannerTextures[idx] = tex;
    return tex;
  }

  // Load initial visible slots synchronously, queue remaining slots within concurrency limit
  const immediateCount = Math.min(banners.length, Math.max(3, maxConcurrency));
  for (let i = 0; i < immediateCount; i++) {
    loadSingleBanner(i);
  }
  nextLoadIdx = immediateCount;

  function pumpTextureQueue() {
    let batch = 0;
    while (nextLoadIdx < banners.length && batch < maxConcurrency) {
      const idx = nextLoadIdx++;
      loadSingleBanner(idx);
      batch += 1;
    }
  }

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

  // Department-specific categoryBannerImage displays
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
          if (!bannerTextures[i]) loadSingleBanner(i);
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
  let fadeTimer = 0;
  let fading = false;
  let swappedInFade = false;

  function applyNextBanner() {
    stepIndex += 1;
    for (const b of boards) {
      const idx = b.pool
        ? b.pool[stepIndex % b.pool.length]
        : (stepIndex + b.offset) % banners.length;
      if (!bannerTextures[idx]) loadSingleBanner(idx);
      b.screenMesh.userData.bannerIndex = idx;
      b.screenMat.map = bannerByTextureIdx.get(idx) || bannerTextures[idx] || null;
      b.screenMat.needsUpdate = true;
    }
  }

  function update(dt) {
    if (!root.visible || (typeof document !== "undefined" && document.hidden)) return;
    if (nextLoadIdx < banners.length) pumpTextureQueue();
    if (banners.length <= 1) return;

    if (fading) {
      fadeTimer += Math.max(0, dt);
      const half = fadeDurationSec * 0.5;
      if (!swappedInFade && fadeTimer >= half) {
        swappedInFade = true;
        applyNextBanner();
      }
      const level = fadeTimer < half
        ? 1.0 - 0.72 * (fadeTimer / Math.max(0.01, half))
        : 0.28 + 0.72 * Math.min(1, (fadeTimer - half) / Math.max(0.01, half));
      for (const b of boards) {
        b.screenMat.color.setRGB(level, level, level);
      }
      if (fadeTimer >= fadeDurationSec) {
        fading = false;
        fadeTimer = 0;
        swappedInFade = false;
        for (const b of boards) b.screenMat.color.setRGB(1, 1, 1);
      }
      return;
    }

    elapsed += Math.max(0, dt);
    if (elapsed >= rotationIntervalSec) {
      elapsed %= rotationIntervalSec;
      fading = true;
      fadeTimer = 0;
      swappedInFade = false;
    }
  }

  function getBannerAction(screenMesh, validationContext = null) {
    const idx = screenMesh?.userData?.bannerIndex;
    if (typeof idx !== "number" || !banners[idx]) return null;
    const b = banners[idx];
    const validated = validationContext ? validateBannerTarget(b, validationContext) : null;
    return {
      title: b.title || "Featured",
      ctaType: b.ctaType,
      linkType: b.linkType,
      ctaLink: b.ctaLink,
      categoryId: b.categoryId,
      productId: b.productId,
      valid: validated ? validated.valid : true,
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

export const createDigitalDisplayBoards = createDigitalSignageManager;
