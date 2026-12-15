import * as T from "three";
import { createRefCountedTextureCache } from "../../engine/textureCache.js";
import { disposeObject3D } from "../../engine/disposal.js";
import { resolveTextureUrl } from "../../utils/url.js";

const CEILING_HEIGHT = 3.78;
const SCREEN_BASE_COLOR = 0xcfd4dc;
const SCREEN_EMISSIVE_INTENSITY = 0.56;
const MIN_ASPECT = 0.65;
const MAX_ASPECT = 2.45;
const BEZEL_T = 0.018;
const CHASSIS_D = 0.022;

function clampAspect(aspect) {
  if (!Number.isFinite(aspect) || aspect <= 0) return 16 / 9;
  return Math.max(MIN_ASPECT, Math.min(MAX_ASPECT, aspect));
}

function fitSizeToAspect(maxW, maxH, aspect) {
  const a = clampAspect(aspect);
  let w = maxW;
  let h = w / a;
  if (h > maxH) {
    h = maxH;
    w = h * a;
  }
  return [w, h];
}

/**
 * Collects digital signage banners from live VanomShop /store metadata.heroBanners
 * and active categoryTree categoryBannerImage / categoryBannerImages without
 * hardcoding any promotional content. Maps child categories back to their root
 * department when needed for valid in-store aisle navigation.
 */
export function collectDisplayBanners({ storeSettings = null, categoryTree = [] } = {}) {
  const banners = [];
  const seenUrls = new Set();
  const rootDeptById = new Map();

  function indexHierarchy(node, rootDeptId) {
    if (!node || node.isActive === false) return;
    const deptId = rootDeptId || node.id;
    if (node.id && deptId) rootDeptById.set(node.id, deptId);
    for (const ch of node.children || []) indexHierarchy(ch, deptId);
  }
  for (const root of Array.isArray(categoryTree) ? categoryTree : []) {
    indexHierarchy(root, root?.id);
  }

  for (const hb of storeSettings?.heroBanners || []) {
    const imgUrl = hb?.imageUrl || hb?.image;
    if (!imgUrl || seenUrls.has(imgUrl)) continue;
    seenUrls.add(imgUrl);
    const productId = hb.selectedProductId || hb.productId || null;
    const rawCategoryId = hb.selectedCategoryId || hb.categoryId || null;
    const resolvedDeptId = rawCategoryId ? rootDeptById.get(rawCategoryId) || rawCategoryId : null;
    const linkType = hb.linkType || hb.ctaType || (productId ? "product" : resolvedDeptId ? "category" : null);
    banners.push({
      id: hb.id,
      source: "hero",
      imageUrl: imgUrl,
      title: hb.title || storeSettings?.storeName || "",
      ctaType: linkType,
      linkType,
      ctaLink: hb.ctaLink || null,
      selectedProductId: productId,
      selectedCategoryId: rawCategoryId,
      categoryId: resolvedDeptId,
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
        source: "category",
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
  canvas.height = 288;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#171c22";
  ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = "#d8ad48";
  ctx.fillRect(0, 278, 512, 10);
  ctx.fillStyle = "#faf8ef";
  ctx.font = "700 26px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (typeof ctx.fillText === "function") {
    ctx.fillText(String(title || "FEATURED").toUpperCase(), 256, 144, 460);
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
  const categoryId = banner.categoryId || banner.selectedCategoryId || null;

  if (productId && (!targets || targets[productId])) {
    return { valid: true, type: "product", productId, categoryId, title: banner.title || "Product" };
  }
  if (categoryId && (!destinations || destinations.has(categoryId))) {
    return { valid: true, type: "category", productId: null, categoryId, title: banner.title || "Department" };
  }
  return { valid: false, type: banner.linkType || banner.ctaType || null, productId, categoryId, title: banner.title || "Featured" };
}

function selectDepartmentPlacements(banners, rackAssignments, maxDepartmentScreens) {
  if (!rackAssignments || rackAssignments.size === 0 || maxDepartmentScreens <= 0) return [];

  const deptGroups = new Map();
  for (const info of rackAssignments.values()) {
    if (!info?.departmentId || !Array.isArray(info.position)) continue;
    if (!deptGroups.has(info.departmentId)) {
      deptGroups.set(info.departmentId, []);
    }
    deptGroups.get(info.departmentId).push(info);
  }

  const ranked = [];
  for (const [deptId, racks] of deptGroups.entries()) {
    const catBannerIndices = [];
    for (let i = 0; i < banners.length; i++) {
      if (banners[i].categoryId === deptId && banners[i].id.startsWith("cat-banner-")) {
        catBannerIndices.push(i);
      }
    }
    if (!catBannerIndices.length) continue;

    // Prefer non-empty departments and departments with more racks
    const nonEmptyCount = racks.filter((r) => !r.isEmptyCategory).length;
    ranked.push({
      deptId,
      racks,
      catBannerIndices,
      score: nonEmptyCount * 100 + racks.length * 10 + catBannerIndices.length,
    });
  }

  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, maxDepartmentScreens);
}

function resolveRackDisplayPose(racks) {
  // Compute department centroid so ceiling screens avoid Dynamic_SuspendedDept_* (at centroid, y=3.08)
  const centroid = racks.reduce(
    (acc, r) => [acc[0] + r.position[0], acc[1] + r.position[2]],
    [0, 0],
  );
  const cx = centroid[0] / racks.length;
  const cz = centroid[1] / racks.length;

  const isWallRack = (r) => {
    const [px, , pz] = r.position;
    return Math.abs(px) >= 4.9 || pz <= -6.9;
  };

  // Prefer wall-mounted cantilever screens over perimeter racks (no aisle visual clutter)
  const wallRacks = racks.filter(isWallRack);
  if (wallRacks.length > 0) {
    const pick = wallRacks[Math.floor(wallRacks.length / 2)];
    const [px, , pz] = pick.position;
    const rotY = Array.isArray(pick.rotation) ? pick.rotation[1] || 0 : 0;
    const fwdX = Math.sin(rotY);
    const fwdZ = Math.cos(rotY);
    return {
      mountType: "wall",
      pos: [px + fwdX * 0.02, 2.66, pz + fwdZ * 0.02],
      wallMountDepth: 0.34,
      rotY,
      tiltX: 0.07,
    };
  }

  // Gondola-only department: choose rack farthest from department centroid blade sign and face center aisle
  let pick = racks[0];
  let bestDist = -1;
  for (const r of racks) {
    const d = Math.hypot(r.position[0] - cx, r.position[2] - cz);
    if (d > bestDist) {
      bestDist = d;
      pick = r;
    }
  }
  const [px, , pz] = pick.position;
  // Face toward the main central aisle (+Z when near front end, or toward x=0 center lane)
  const rotY = pz >= 0 ? 0 : px < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
  return {
    mountType: "ceiling",
    pos: [px, 2.60, pz],
    rotY,
    tiltX: 0.06,
  };
}

/**
 * Centralized Enterprise Digital Signage Manager.
 * Places one slim main entrance display, optional checkout lane display, and
 * selected department displays above relevant racks without overlap or glare.
 */
export function createDigitalSignageManager({
  set,
  storeSettings = null,
  categoryTree = [],
  rackAssignments = null,
  checkoutPosition = null,
  includeCheckoutDisplay = Boolean(checkoutPosition),
  maxDepartmentScreens = 4,
  isExpressStore = true,
  assets = null,
  textureCache = createRefCountedTextureCache(),
  rotationIntervalSec = 6.5,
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
  const bannerAspects = new Array(banners.length).fill(null);

  const boards = [];
  const screens = [];

  // Shared modular frame & mounting hardware geometries and materials
  const unitPlaneGeo = new T.PlaneGeometry(1, 1);
  const unitBoxGeo = new T.BoxGeometry(1, 1, 1);
  const unitCylGeo = new T.CylinderGeometry(1, 1, 1, 10);

  const frameMat = new T.MeshStandardMaterial({
    color: "#1b2028",
    roughness: 0.34,
    metalness: 0.72,
  });
  const backHousingMat = new T.MeshStandardMaterial({
    color: "#14181e",
    roughness: 0.52,
    metalness: 0.45,
  });
  const bracketMat = new T.MeshStandardMaterial({
    color: "#2b323b",
    roughness: 0.36,
    metalness: 0.78,
  });
  const ledMat = new T.MeshStandardMaterial({
    color: "#36b37e",
    emissive: new T.Color("#36b37e"),
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });

  function updateBoardGeometryForAspect(board, aspect) {
    const [fitW, fitH] = fitSizeToAspect(board.maxW, board.maxH, aspect);
    if (
      Math.abs(board.fitW - fitW) < 0.002 &&
      Math.abs(board.fitH - fitH) < 0.002
    ) {
      return;
    }
    board.fitW = fitW;
    board.fitH = fitH;

    board.screenMesh.scale.set(fitW, fitH, 1);
    board.backPanel.scale.set(fitW + BEZEL_T * 1.4, fitH + BEZEL_T * 1.4, CHASSIS_D * 0.65);
    board.backPanel.position.z = -CHASSIS_D * 0.45;

    const halfW = fitW * 0.5;
    const halfH = fitH * 0.5;
    const outerW = fitW + BEZEL_T * 2;

    board.bezelTop.scale.set(outerW, BEZEL_T, CHASSIS_D);
    board.bezelTop.position.set(0, halfH + BEZEL_T * 0.5, 0);

    board.bezelBottom.scale.set(outerW, BEZEL_T, CHASSIS_D);
    board.bezelBottom.position.set(0, -(halfH + BEZEL_T * 0.5), 0);

    board.bezelLeft.scale.set(BEZEL_T, fitH, CHASSIS_D);
    board.bezelLeft.position.set(-(halfW + BEZEL_T * 0.5), 0, 0);

    board.bezelRight.scale.set(BEZEL_T, fitH, CHASSIS_D);
    board.bezelRight.position.set(halfW + BEZEL_T * 0.5, 0, 0);

    board.statusLed.position.set(halfW - 0.03, -(halfH + BEZEL_T * 0.5), CHASSIS_D * 0.52);

    if (board.mountType === "ceiling" && board.rods?.length === 2) {
      const topAttachY = halfH + BEZEL_T;
      const ceilingDelta = Math.max(0.28, CEILING_HEIGHT - board.worldY - topAttachY);
      const rodX = Math.min(0.42, fitW * 0.32);
      for (let i = 0; i < 2; i++) {
        const sign = i === 0 ? -1 : 1;
        board.rods[i].scale.set(0.0085, ceilingDelta, 0.0085);
        board.rods[i].position.set(sign * rodX, topAttachY + ceilingDelta * 0.5, -CHASSIS_D * 0.35);
        board.rosettes[i].scale.set(0.028, 0.012, 0.028);
        board.rosettes[i].position.set(sign * rodX, topAttachY + ceilingDelta - 0.006, -CHASSIS_D * 0.35);
      }
      board.vesaBar.scale.set(Math.min(0.76, fitW * 0.68), 0.035, 0.014);
      board.vesaBar.position.set(0, Math.max(0, halfH * 0.35), -CHASSIS_D * 0.85);
    }
  }

  function syncTextureAspect(idx, tex) {
    const w = tex?.image?.naturalWidth || tex?.image?.width || 0;
    const h = tex?.image?.naturalHeight || tex?.image?.height || 0;
    if (w > 0 && h > 0) {
      const aspect = clampAspect(w / h);
      bannerAspects[idx] = aspect;
      for (const board of boards) {
        if (board.screenMesh.userData.bannerIndex === idx) {
          updateBoardGeometryForAspect(board, aspect);
        }
      }
    }
  }

  function handleBannerError(idx, banner) {
    const fb = createFallbackBannerTexture(banner.title);
    if (!fb) return;
    fallbackTextures.push(fb);
    bannerByTextureIdx.set(idx, fb);
    bannerAspects[idx] = 16 / 9;
    for (const board of boards) {
      if (board.screenMesh.userData.bannerIndex === idx) {
        board.screenMat.map = fb;
        board.screenMat.emissiveMap = fb;
        board.screenMat.needsUpdate = true;
        updateBoardGeometryForAspect(board, 16 / 9);
      }
    }
  }

  let nextLoadIdx = 0;
  function loadSingleBanner(idx) {
    if (bannerTextures[idx]) return bannerTextures[idx];
    const b = banners[idx];
    if (!b) return null;
    const key = `banner:${b.imageUrl}`;
    const tex = textureCache.acquire(
      key,
      () => {
        if (assets?.loadTexture) {
          return assets.loadTexture(b.imageUrl, {
            colorSpace: T.SRGBColorSpace,
            flipY: true,
            onLoad: (loaded) => syncTextureAspect(idx, loaded),
            onError: () => handleBannerError(idx, b),
          });
        }
        const loader = new T.TextureLoader();
        loader.setCrossOrigin("anonymous");
        const t = loader.load(
          resolveTextureUrl(b.imageUrl),
          (loaded) => syncTextureAspect(idx, loaded),
          undefined,
          () => handleBannerError(idx, b),
        );
        t.colorSpace = T.SRGBColorSpace;
        t.flipY = true;
        return t;
      },
      { width: 1024, height: 576, mipmaps: true },
    );
    if (tex) {
      acquiredKeys.push(key);
      syncTextureAspect(idx, tex);
    }
    bannerTextures[idx] = tex;
    return tex;
  }

  function buildDisplayUnit({ name, pos, rotY = 0, tiltX = 0.06, maxW, maxH, mountType = "ceiling", wallMountDepth = 0.22, initialIdx = 0, pool = null }) {
    const boardGroup = new T.Group();
    boardGroup.name = name;
    boardGroup.position.set(pos[0], pos[1], pos[2]);
    boardGroup.rotation.y = rotY;

    const screenTilt = new T.Group();
    screenTilt.rotation.x = tiltX;
    boardGroup.add(screenTilt);

    const initialTex = bannerByTextureIdx.get(initialIdx) || bannerTextures[initialIdx] || null;
    const screenMat = new T.MeshStandardMaterial({
      color: new T.Color(SCREEN_BASE_COLOR),
      map: initialTex,
      emissive: new T.Color("#ffffff"),
      emissiveMap: initialTex,
      emissiveIntensity: initialTex ? SCREEN_EMISSIVE_INTENSITY : 0.10,
      roughness: 0.24,
      metalness: 0.04,
      envMapIntensity: 0.35,
    });

    const screenMesh = new T.Mesh(unitPlaneGeo, screenMat);
    screenMesh.name = `${name}_Screen`;
    screenMesh.position.z = CHASSIS_D * 0.18;
    screenMesh.userData.bannerIndex = initialIdx;
    screenTilt.add(screenMesh);

    const backPanel = new T.Mesh(unitBoxGeo, backHousingMat);
    backPanel.name = `${name}_Housing`;
    screenTilt.add(backPanel);

    const bezelTop = new T.Mesh(unitBoxGeo, frameMat);
    const bezelBottom = new T.Mesh(unitBoxGeo, frameMat);
    const bezelLeft = new T.Mesh(unitBoxGeo, frameMat);
    const bezelRight = new T.Mesh(unitBoxGeo, frameMat);
    const statusLed = new T.Mesh(unitBoxGeo, ledMat);
    statusLed.scale.set(0.012, 0.005, 0.003);
    screenTilt.add(bezelTop, bezelBottom, bezelLeft, bezelRight, statusLed);

    const vesaBar = new T.Mesh(unitBoxGeo, bracketMat);
    vesaBar.name = `${name}_VesaBar`;
    boardGroup.add(vesaBar);

    const rods = [];
    const rosettes = [];
    if (mountType === "ceiling") {
      for (let i = 0; i < 2; i++) {
        const rod = new T.Mesh(unitCylGeo, bracketMat);
        rod.name = `${name}_CeilingRod_${i + 1}`;
        const rosette = new T.Mesh(unitCylGeo, frameMat);
        rosette.name = `${name}_CeilingFlange_${i + 1}`;
        boardGroup.add(rod, rosette);
        rods.push(rod);
        rosettes.push(rosette);
      }
    } else if (mountType === "wall") {
      vesaBar.scale.set(0.42, 0.045, 0.016);
      vesaBar.position.set(0, 0, -0.024);

      const wallArm = new T.Mesh(unitBoxGeo, bracketMat);
      wallArm.name = `${name}_WallArm`;
      wallArm.scale.set(0.055, 0.045, wallMountDepth);
      wallArm.position.set(0, 0, -(wallMountDepth * 0.5 + 0.02));

      const wallPlate = new T.Mesh(unitBoxGeo, frameMat);
      wallPlate.name = `${name}_WallPlate`;
      wallPlate.scale.set(0.18, 0.22, 0.018);
      wallPlate.position.set(0, 0, -(wallMountDepth + 0.025));

      boardGroup.add(wallArm, wallPlate);
    }

    const board = {
      group: boardGroup,
      screenMesh,
      screenMat,
      backPanel,
      bezelTop,
      bezelBottom,
      bezelLeft,
      bezelRight,
      statusLed,
      vesaBar,
      rods,
      rosettes,
      mountType,
      worldY: pos[1],
      maxW,
      maxH,
      fitW: 0,
      fitH: 0,
      offset: initialIdx,
      pool,
      isVisible: true,
    };

    const initialAspect = bannerAspects[initialIdx] || (16 / 9);
    updateBoardGeometryForAspect(board, initialAspect);

    root.add(boardGroup);
    boards.push(board);
    screens.push(screenMesh);
    return board;
  }

  // Hero banner indices (preferred for entrance & checkout promotional displays)
  const heroIndices = [];
  for (let i = 0; i < banners.length; i++) {
    if (banners[i].source === "hero") heroIndices.push(i);
  }
  const promoPool = heroIndices.length ? heroIndices : banners.map((_, i) => i);

  // Pre-seed initial promo textures cleanly within concurrency budget
  const immediateCount = Math.min(promoPool.length, Math.max(2, maxConcurrency));
  for (let i = 0; i < immediateCount; i++) {
    loadSingleBanner(promoPool[i]);
  }
  nextLoadIdx = 0;

  // 1. One main promotional screen near the entrance (slim ceiling drop facing entering shopper)
  const entranceZ = isExpressStore ? 6.25 : 22.8;
  const entranceY = isExpressStore ? 2.74 : 3.25;
  buildDisplayUnit({
    name: "DigitalDisplay_Entrance",
    pos: [0, entranceY, entranceZ],
    rotY: 0,
    tiltX: 0.07,
    maxW: isExpressStore ? 1.44 : 2.1,
    maxH: isExpressStore ? 0.81 : 1.18,
    mountType: "ceiling",
    initialIdx: promoPool[0],
    pool: promoPool.length > 1 ? promoPool : null,
  });

  // 2. Selected department screens above relevant racks (max 4 to prevent ceiling clutter)
  const selectedDepts = selectDepartmentPlacements(banners, rackAssignments, maxDepartmentScreens);
  for (const dept of selectedDepts) {
    for (const idx of dept.catBannerIndices) {
      if (!bannerTextures[idx]) loadSingleBanner(idx);
    }
    const pose = resolveRackDisplayPose(dept.racks);
    buildDisplayUnit({
      name: `DigitalDisplay_Dept_${dept.deptId}`,
      pos: pose.pos,
      rotY: pose.rotY,
      tiltX: pose.tiltX,
      maxW: pose.mountType === "wall" ? 1.04 : 0.96,
      maxH: pose.mountType === "wall" ? 0.58 : 0.54,
      mountType: pose.mountType,
      wallMountDepth: pose.wallMountDepth || 0.22,
      initialIdx: dept.catBannerIndices[0],
      pool: dept.catBannerIndices.length > 1 ? dept.catBannerIndices : null,
    });
  }

  // 3. One optional promotional screen near the checkout desk
  if (includeCheckoutDisplay && banners.length > 0) {
    const cx = Array.isArray(checkoutPosition) ? checkoutPosition[0] : -3.8;
    const cz = Array.isArray(checkoutPosition) ? checkoutPosition[2] : 4.2;
    const wallX = isExpressStore ? -5.78 : cx - 1.95;
    const ckStart = promoPool[promoPool.length > 1 ? 1 : 0];
    if (!bannerTextures[ckStart]) loadSingleBanner(ckStart);
    buildDisplayUnit({
      name: "DigitalDisplay_Checkout",
      pos: [wallX, 2.32, cz],
      rotY: Math.PI * 0.5,
      tiltX: 0.05,
      maxW: 1.02,
      maxH: 0.58,
      mountType: "wall",
      initialIdx: ckStart,
      pool: promoPool.length > 1 ? promoPool : null,
    });
  }

  function pumpTextureQueue() {
    let batch = 0;
    while (nextLoadIdx < banners.length && batch < maxConcurrency) {
      const idx = nextLoadIdx++;
      if (!bannerTextures[idx]) {
        loadSingleBanner(idx);
        batch += 1;
      }
    }
  }

  // Reusable frustum & vector temporaries (zero per-frame heap allocation)
  const _projScreenMatrix = new T.Matrix4();
  const _frustum = new T.Frustum();
  const _screenWorldPos = new T.Vector3();
  const _screenFwd = new T.Vector3();
  const _screenToCam = new T.Vector3();
  const _screenQuat = new T.Quaternion();
  const MAX_ACTIVE_DIST_SQ = 22 * 22;

  function evaluateScreenVisibility(camera) {
    if (!camera || !camera.projectionMatrix || !camera.matrixWorldInverse) {
      for (const b of boards) b.isVisible = true;
      return true;
    }
    camera.updateMatrixWorld();
    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);

    let anyVisible = false;
    for (const b of boards) {
      b.screenMesh.getWorldPosition(_screenWorldPos);
      const distSq = _screenWorldPos.distanceToSquared(camera.position);
      if (distSq > MAX_ACTIVE_DIST_SQ) {
        b.isVisible = false;
        continue;
      }
      b.screenMesh.getWorldQuaternion(_screenQuat);
      _screenFwd.set(0, 0, 1).applyQuaternion(_screenQuat);
      _screenToCam.subVectors(camera.position, _screenWorldPos).normalize();
      const facingCamera = _screenFwd.dot(_screenToCam) > -0.18;
      b.isVisible = facingCamera && _frustum.intersectsObject(b.screenMesh);
      if (b.isVisible) anyVisible = true;
    }
    return anyVisible;
  }

  let elapsed = 0;
  let stepIndex = 0;
  let fadeTimer = 0;
  let fading = false;
  let swappedInFade = false;

  function applyNextBanner() {
    stepIndex += 1;
    for (const b of boards) {
      if (!b.isVisible || !b.pool || b.pool.length <= 1) continue;
      const idx = b.pool[(stepIndex + (b.group.name.endsWith("Checkout") ? 1 : 0)) % b.pool.length];
      if (!bannerTextures[idx]) loadSingleBanner(idx);
      const tex = bannerByTextureIdx.get(idx) || bannerTextures[idx] || null;
      b.screenMesh.userData.bannerIndex = idx;
      b.screenMat.map = tex;
      b.screenMat.emissiveMap = tex;
      b.screenMat.needsUpdate = true;
      syncTextureAspect(idx, tex);
      if (bannerAspects[idx]) {
        updateBoardGeometryForAspect(b, bannerAspects[idx]);
      }
    }
  }

  function update(dt, camera = null) {
    if (!root.visible || (typeof document !== "undefined" && document.hidden)) return;
    if (!evaluateScreenVisibility(camera)) return;
    if (nextLoadIdx < banners.length) pumpTextureQueue();

    const hasRotatableBoard = boards.some((b) => b.isVisible && b.pool && b.pool.length > 1);
    if (!hasRotatableBoard) return;

    if (fading) {
      fadeTimer += Math.max(0, dt);
      const half = fadeDurationSec * 0.5;
      if (!swappedInFade && fadeTimer >= half) {
        swappedInFade = true;
        applyNextBanner();
      }
      const level = fadeTimer < half
        ? 1.0 - 0.68 * (fadeTimer / Math.max(0.01, half))
        : 0.32 + 0.68 * Math.min(1, (fadeTimer - half) / Math.max(0.01, half));
      const baseR = ((SCREEN_BASE_COLOR >> 16) & 0xff) / 255;
      const baseG = ((SCREEN_BASE_COLOR >> 8) & 0xff) / 255;
      const baseB = (SCREEN_BASE_COLOR & 0xff) / 255;
      for (const b of boards) {
        if (!b.isVisible || !b.pool || b.pool.length <= 1) continue;
        b.screenMat.color.setRGB(baseR * level, baseG * level, baseB * level);
        b.screenMat.emissiveIntensity = SCREEN_EMISSIVE_INTENSITY * level;
      }
      if (fadeTimer >= fadeDurationSec) {
        fading = false;
        fadeTimer = 0;
        swappedInFade = false;
        for (const b of boards) {
          b.screenMat.color.setHex(SCREEN_BASE_COLOR);
          b.screenMat.emissiveIntensity = b.screenMat.map ? SCREEN_EMISSIVE_INTENSITY : 0.10;
        }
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
      categoryId: validated?.categoryId ?? b.categoryId,
      productId: validated?.productId ?? b.productId,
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
