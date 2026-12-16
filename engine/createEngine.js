import * as T from "three";
import { MOVEMENT_CONFIG } from "../config/movement.js";
import { createSceneManager } from "./sceneManager.js";
import { createRendererManager } from "./rendererManager.js";
import { createCameraManager } from "./cameraManager.js";
import { setupCinematicLighting, tuneSupermarketMaterials } from "./lightingManager.js";
import { createAssetManager } from "./assetManager.js";
import { firstPersonControls } from "./controlsManager.js";
import { createCollisionManager } from "./collisionManager.js";
import { createNavigationManager } from "./navigationManager.js";
import { createPerformanceMonitor } from "./performanceMonitor.js";
import { computeRemainingDistance, createRouteVisuals, orderShoppingList } from "./routeVisuals.js";
import { contactShadow } from "./surfaceFinish.js";
import { createDoorController } from "./doorController.js";
import { disposeObject3D } from "./disposal.js";
import { loadBlenderStore } from "../features/store/storeLoader.js";
import { createShopper, createTrolley } from "../features/trolley/trolleyModel.js";
import { createStoreAudio } from "../features/store/storeAudio.js";
import {
  computeAspectBoxDimensions,
  createSharedProductBoxGeometry,
  createSingleProductBoxMesh,
  getProductImageUrl,
} from "../features/products/productBox.js";
import { createPickupAnimator } from "../features/products/pickupAnimator.js";

import { createCheckoutMonitorManager } from "../features/checkout/checkoutMonitorManager.js";
import { createCinematicIntro } from "../features/intro/CinematicIntro.js";
import { createInitProfiler } from "./initProfiler.js";

export function createEngine(host, ui, catalog) {
  const initProfiler = createInitProfiler("storeInit");
  initProfiler.start("totalStoreInitMs");
  const goods = catalog.products || [];
  const assets = createAssetManager();
  const sceneMgr = createSceneManager();
  const { scene, root: set } = sceneMgr;
  const cameraMgr = createCameraManager();
  const { cam } = cameraMgr;
  const perfMonitor = createPerformanceMonitor();

  let lighting = null;
  const rendererMgr = createRendererManager(host, {
    onResize: (w, h) => {
      lighting?.resize(w, h);
      cameraMgr.setAspect(w, h);
    },
  });
  const { renderer, canvas } = rendererMgr;

  const audio = createStoreAudio(cam);
  const doorController = createDoorController({
    onPlayDoorSound: () => audio.playDoor(Math.hypot(rig.position.x - ex, rig.position.z - ez)),
  });
  const unlockAudioOnce = () => audio.unlock();
  canvas.addEventListener("pointerdown", unlockAudioOnce, { once: true });
  window.addEventListener("keydown", unlockAudioOnce, { once: true });

  initProfiler.start("lightingInitMs");
  setupCinematicLighting({ renderer, scene, assets, quality: ui.initialQuality || "auto" }).then(
    (l) => {
      lighting = l;
      initProfiler.end("lightingInitMs");
      ui.onQuality?.(ui.initialQuality === "auto" || !ui.initialQuality ? l.activeTier : ui.initialQuality);
    },
  );

  const imgs = Object.create(null);
  for (const p of goods) imgs[p.id] = getProductImageUrl(p);
  ui.setImages?.({ ...imgs });

  const blocks = [];
  const targets = Object.create(null);
  const hits = [];
  const physical = [];
  const checkouts = [];
  const inventory = Object.create(null);
  const takenStack = Object.create(null);

  let ex = 0;
  let ez = 8.0;
  let updateDoors = () => false;
  let updateSpatialChunks = () => {};
  let pickProduct = () => null;
  let setProductInstanceTaken = () => {};
  let consumeReserve = () => false;
  let returnReserve = () => {};
  let getStockSummary = () => null;
  let getChunkStats = () => null;
  let digitalDisplays = null;
  let promoDisplays = [];
  let neighborhood = null;
  let checkoutMonitor = null;
  const _trolleyWorldPos = new T.Vector3();
  let doorsWereOpen = false;
  let doorsHaveClearance = false;

  const storeBounds = {
    minX: -5.85,
    maxX: 5.85,
    minZ: -7.85,
    maxZ: 12.8,
    doorZMin: 7.7,
    doorZMax: 8.3,
    doorHalfWidth: 1.15,
  };
  let trolleyStationPos = { x: 3.8, z: 9.2 };

  initProfiler.start("collisionAndNavMs");
  const collision = createCollisionManager({ bounds: storeBounds, blocks, ex });
  const navigation = createNavigationManager({ collision });
  initProfiler.end("collisionAndNavMs");

  const outlineBox = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)),
    new T.LineBasicMaterial({ color: "#ffb86c", transparent: true, opacity: 0.9 }),
  );
  outlineBox.raycast = () => {};
  outlineBox.visible = false;
  scene.add(outlineBox);

  const rig = new T.Group();
  rig.position.set(0, 0, 10.5);
  rig.rotation.y = Math.PI;
  scene.add(rig);

  let reducedMotionEnabled = !!ui.reducedMotion;
  const cinematicIntro = createCinematicIntro({
    cam,
    rig,
    doorController,
    getReducedMotion: () => reducedMotionEnabled,
    onStateChange: (st) => ui.onIntroChange?.(st),
    onExposureUpdate: (exp) => lighting?.setDebugParams?.({ exposure: exp }),
  });

  function skipIntro() {
    cinematicIntro.skip();
  }

  const onIntroEsc = (e) => {
    if (cinematicIntro.isActive() && e.code === "Escape") {
      cinematicIntro.skip();
    }
  };
  window.addEventListener("keydown", onIntroEsc);

  const shopper = createShopper(rig);
  const { arms } = shopper;
  const { cart, wheels } = createTrolley(rig);
  let trolleyHandleL = null;
  let trolleyHandleR = null;
  let trolleySteerPivots = [];
  let frontSteerAngle = 0;

  const sharedBoxGeo = createSharedProductBoxGeometry();

  function spawnPickupMesh(id, pos) {
    const product = catalog.byId?.get(id);
    const holder = new T.Group();
    if (pos) holder.position.copy(pos);
    scene.add(holder);
    const tex = assets.loadTexture(getProductImageUrl(product || id), { colorSpace: T.SRGBColorSpace, flipY: true });
    const mesh = createSingleProductBoxMesh(product, sharedBoxGeo, tex);
    const aspect = tex?.image?.width && tex?.image?.height ? tex.image.width / tex.image.height : 1;
    const [w, h, d] = computeAspectBoxDimensions(product?.dims, aspect);
    mesh.scale.set(Math.min(w, 0.22), Math.min(h, 0.26), Math.min(d, 0.14));
    holder.add(mesh);
    return holder;
  }

  function takeStock(id, preferPos = null) {
    const available = inventory[id];
    if (!available?.length) return null;
    const refPos = preferPos || arms[0].getWorldPosition(new T.Vector3());
    available.sort((a, b) => b.position.distanceToSquared(refPos) - a.position.distanceToSquared(refPos));
    const item = available.pop();
    const pos = item.position?.clone() || null;
    const quat = item.quat?.clone() || null;
    let replenished = false;
    if (item.batch || item.userData?.batch) {
      setProductInstanceTaken(item, true);
      replenished = !!consumeReserve(id);
      if (replenished) {
        setProductInstanceTaken(item, false);
        available.push(item);
      }
    }
    (takenStack[id] ??= []).push({ item, replenished });
    return { item, replenished, pos, quat };
  }

  function restoreStock(id) {
    const stack = takenStack[id];
    const entry = stack?.length ? stack.pop() : null;
    if (!entry) return;
    const { item, replenished } = entry;
    if (item.batch || item.userData?.batch) {
      if (replenished) returnReserve(id);
      else {
        setProductInstanceTaken(item, false);
        (inventory[id] ??= []).push(item);
      }
    }
  }

  const productMeshPool = new Map();
  const _tmpCamPos = new T.Vector3();
  const _tmpCamFwd = new T.Vector3();
  const _tmpCamRight = new T.Vector3();
  const _tmpWorldUp = new T.Vector3(0, 1, 0);
  const _tmpCartQuat = new T.Quaternion();
  const _tmpTiltEuler = new T.Euler();

  function obtainProductMesh(id) {
    const pool = productMeshPool.get(id);
    return pool?.length ? pool.pop() : spawnPickupMesh(id, new T.Vector3());
  }
  function recycleProductMesh(id, mesh) {
    if (!mesh) return;
    mesh.removeFromParent();
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    const pool = productMeshPool.get(id) || [];
    if (pool.length < 8) {
      pool.push(mesh);
      productMeshPool.set(id, pool);
    } else {
      disposeObject3D(mesh);
    }
  }

  const pickupAnimator = createPickupAnimator({
    scene,
    sharedGeo: sharedBoxGeo,
    getReducedMotion: () => reducedMotionEnabled || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches),
    acquireMesh: (id) => obtainProductMesh(id),
    releaseMesh: (id, mesh) => recycleProductMesh(id, mesh),
  });

  function computeCustomerWayPose(outPos, outQuat) {
    cam.getWorldPosition(_tmpCamPos);
    cam.getWorldDirection(_tmpCamFwd);
    _tmpCamRight.crossVectors(_tmpCamFwd, _tmpWorldUp).normalize();
    outPos
      .copy(_tmpCamPos)
      .addScaledVector(_tmpCamFwd, 0.56)
      .addScaledVector(_tmpCamRight, 0.14);
    outPos.y -= 0.16;
    const faceYaw = Math.atan2(-_tmpCamFwd.x, -_tmpCamFwd.z);
    _tmpTiltEuler.set(0.08, faceYaw, -0.04, "YXZ");
    outQuat.setFromEuler(_tmpTiltEuler);
  }

  function addTrolleyUnits(id, count = 1, startWorldPose = null, { animate = false } = {}) {
    const isVec = startWorldPose instanceof T.Vector3;
    const explicitPos = isVec ? startWorldPose : startWorldPose?.pos || null;
    const explicitQuat = !isVec && startWorldPose?.quat ? startWorldPose.quat : null;
    for (let n = 0; n < count; n++) {
      const taken = inventory[id]?.length ? takeStock(id, explicitPos) : null;
      const mesh = obtainProductMesh(id);
      const endPos = new T.Vector3(
        ((physical.length % 2) - 0.5) * 0.22,
        0.48 + Math.floor(physical.length / 6) * 0.12,
        0.42 + ((Math.floor(physical.length / 2) % 3) - 1) * 0.13,
      );
      const slotPos = taken?.pos || explicitPos || targets[id]?.point?.clone() || null;
      const slotQuat = taken?.quat || explicitQuat || null;
      physical.push({ id, mesh, slotPos, slotQuat });
      const shouldAnimate = (animate || Boolean(explicitPos)) && n === 0 && Boolean(slotPos);
      if (shouldAnimate) {
        const res = pickupAnimator.startPickup({
          id,
          mesh,
          startPos: slotPos,
          startQuat: slotQuat,
          getMidWorldPose: computeCustomerWayPose,
          endPos,
          getEndWorldPos: (out) => {
            cart.updateMatrixWorld(true);
            return out.copy(endPos).applyMatrix4(cart.matrixWorld);
          },
          getEndWorldQuat: (out) => cart.getWorldQuaternion(_tmpCartQuat),
          duration: 0.54,
          arcHeight: 0.14,
          keepMeshOnComplete: true,
          onComplete: (doneMesh) => {
            if (!doneMesh) return;
            cart.attach(doneMesh);
            doneMesh.position.copy(endPos);
            doneMesh.rotation.set(0, 0, 0);
          },
        });
        if (!res.started) {
          cart.add(mesh);
          mesh.position.copy(endPos);
        }
      } else {
        cart.add(mesh);
        mesh.position.copy(endPos);
      }
    }
  }

  const destinations = new Map();

  loadBlenderStore({
    scene,
    set,
    assets,
    catalog,
    solid: collision.addBlock,
    targets,
    hits,
    inventory,
    checkouts,
    rig,
    doorController,
    initProfiler,
    productDensity: "MEDIUM",
    layoutUrl: "/models/layout-express.json",
    storeSettings: ui.storeSettings || null,
    categoryTree: ui.categoryTree || null,
    onProgress: (info) => ui.onLoadProgress?.(info),
    onShellReady: (shellInfo) => {
      ex = shellInfo.ex;
      ez = shellInfo.ez;
      updateDoors = shellInfo.updateDoors;
      if (shellInfo.trolleyStation) trolleyStationPos = shellInfo.trolleyStation;
      Object.assign(storeBounds, {
        minX: -5.85,
        maxX: 5.85,
        minZ: -7.85,
        maxZ: 12.8,
        doorZMin: ez - 0.3,
        doorZMax: ez + 0.3,
        doorHalfWidth: 1.15,
      });
    },
    onTrolleyLoaded: (trolleyGltf, trolleyWheels, steerPivots = [], footprint) => {
      for (const ch of [...cart.children]) ch.visible = false;
      cart.add(trolleyGltf);
      collision.setTrolleyFootprint({
        halfWidth: footprint.halfWidth,
        halfLength: footprint.halfLength,
        forwardOffset: cart.position.z + footprint.centerZ,
      });
      contactShadow(cart, 0, 0.012, 0.4, 0.99, 1.55);
      wheels.splice(0, wheels.length, ...trolleyWheels);
      trolleySteerPivots = steerPivots;
      trolleyGltf.traverse((o) => {
        if (o.name === "Trolley_Handle_Anchor_L") trolleyHandleL = o;
        if (o.name === "Trolley_Handle_Anchor_R") trolleyHandleR = o;
      });
    },
  })
    .then((res) => {
      if (res?.error) {
        ui.onLoadError?.(res.error);
        return;
      }
      if (res?.updateSpatialChunks) updateSpatialChunks = res.updateSpatialChunks;
      if (res?.pickProduct) pickProduct = res.pickProduct;
      if (res?.setProductInstanceTaken) setProductInstanceTaken = res.setProductInstanceTaken;
      if (res?.consumeReserve) consumeReserve = res.consumeReserve;
      if (res?.returnReserve) returnReserve = res.returnReserve;
      if (res?.getStockSummary) getStockSummary = res.getStockSummary;
      if (res?.getChunkStats) getChunkStats = res.getChunkStats;
      if (res?.digitalDisplays) digitalDisplays = res.digitalDisplays;
      if (Array.isArray(res?.promoDisplays)) promoDisplays = res.promoDisplays;
      if (res?.neighborhood) neighborhood = res.neighborhood;
      checkoutMonitor = createCheckoutMonitorManager({
        set,
        checkouts,
        storeName: ui.storeSettings?.storeName || "Market Lane",
        catalog,
        defaultCurrency: ui.storeSettings?.defaultCurrency || "USD",
        getCartItems: ui.getCartItems || (() => physical.map((p) => ({ productId: p.id, quantity: 1 }))),
      });
      if (res?.deptCenters) {
        for (const [deptId, vec] of res.deptCenters.entries()) {
          destinations.set(deptId, vec);
        }
      }
      updateSpatialChunks(cam, focusedPlacementId);
      ui.setLocation?.(currentLoc);
      for (const id of ui.initialBasket || []) addTrolleyUnits(id, 1);
      initProfiler.start("cinematicIntroStartMs");
      cinematicIntro.start({
        ex,
        ez,
        checkoutPos: checkouts[0]?.point || null,
        playerPos: rig.position,
        playerYaw: rig.rotation.y,
      });
      initProfiler.end("cinematicIntroStartMs");
      initProfiler.end("totalStoreInitMs");
      initProfiler.set("glbParseMs", assets.getStats?.()?.totalParseMs || 0);
    })
    .catch((err) => {
      ui.onLoadError?.(err?.message || "Unexpected error loading compact store");
      console.error(err);
    });

  let paused = false;
  let trolleyAttached = true;
  let bobEnabled = true;
  let velX = 0;
  let velZ = 0;
  let path = [];
  let job = null;
  let shoppingListQueue = [];
  let activeNavTarget = null;
  let activeNavLabel = "";
  let lastReportedDist = -1;
  let autoWalkActive = false;
  let focused = null;
  let focusedPlacement = null;
  let focusedPlacementId = null;
  let focusedDoor = null;
  let focusedBanner = null;
  let focusedMonitor = null;
  let lastPickDebug = { hitId: null, doorBlocked: false, dist: null };
  const _tmpPickCamPos = new T.Vector3();
  const _tmpApproachDir = new T.Vector3();
  let frame = 0;
  let firstFrameRecorded = false;
  let last = performance.now();
  let tabHidden = typeof document !== "undefined" ? document.hidden : false;

  const routeVisuals = createRouteVisuals(scene);

  function notifyNavState(force = false) {
    if (!path.length) {
      if (force || lastReportedDist !== 0) {
        lastReportedDist = 0;
        ui.onNavigationChange?.(null);
      }
      return;
    }
    const dist = computeRemainingDistance(rig.position, path);
    if (force || Math.abs(dist - lastReportedDist) >= 0.2) {
      lastReportedDist = dist;
      ui.onNavigationChange?.({
        active: true,
        label: activeNavLabel || "Destination",
        distance: dist,
        queueRemaining: shoppingListQueue.length,
      });
    }
  }

  function startRouteTo(goalPos, targetInfo, label, autoWalk = true) {
    const p = navigation.findPath(rig.position, goalPos, trolleyAttached, doorsHaveClearance);
    if (!p || !p.length) {
      ui.say?.("Destination is currently unreachable");
      return false;
    }
    path = p;
    autoWalkActive = autoWalk;
    activeNavTarget = targetInfo || { point: goalPos };
    activeNavLabel = label || "Destination";
    routeVisuals.updateRoute(path, activeNavTarget, activeNavLabel);
    notifyNavState(true);
    return true;
  }

  function cancelNavigation() {
    path = [];
    job = null;
    autoWalkActive = false;
    shoppingListQueue = [];
    activeNavTarget = null;
    activeNavLabel = "";
    routeVisuals.clear();
    ui.setBusy?.(false);
    notifyNavState(true);
  }

  function advanceShoppingList() {
    if (!shoppingListQueue.length) return false;
    const next = shoppingListQueue.shift();
    const ok = startRouteTo(
      next.approach,
      { point: next.point || next.approach },
      next.name,
      true,
    );
    if (ok) {
      ui.say?.(`Next stop: ${next.name} (${shoppingListQueue.length} remaining)`);
    }
    return ok;
  }

  const onVisibilityChange = () => {
    tabHidden = typeof document !== "undefined" ? document.hidden : false;
    if (!tabHidden) {
      last = performance.now();
    } else {
      audio.setMoving(false, 0);
    }
  };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  const ray = new T.Raycaster();
  const centerNdc = new T.Vector2(0, 0);

  function collect(id) {
    if (job || pickupAnimator.isPickingUp(id)) return;
    audio.unlock();
    const validation = ui.onBeforeCollect?.(id);
    if (validation && !validation.ok) return;
    if (!inventory[id]?.length) {
      ui.say?.("This product is sold out");
      return;
    }
    const targeted = focusedPlacement?.id === id ? focusedPlacement : null;
    const t = targets[id];
    const targetPoint = targeted?.position || t?.point;
    const targetApproach = targeted?.approach || t?.approach || targetPoint;
    if (!targetPoint) return;
    if (rig.position.distanceTo(targetPoint) <= MOVEMENT_CONFIG.reachDistance) {
      addTrolleyUnits(
        id,
        1,
        targeted ? { pos: targeted.position, quat: targeted.quat } : { pos: targetPoint },
        { animate: true },
      );
      audio.playPick?.();
      ui.onCollect?.(id);
      if (shoppingListQueue.length && shoppingListQueue[0]?.id === id) {
        shoppingListQueue.shift();
      }
      if (activeNavTarget?.productId === id) {
        path = [];
        routeVisuals.clear();
        notifyNavState(true);
        advanceShoppingList();
      }
      return;
    }
    const p = navigation.findPath(rig.position, targetApproach, trolleyAttached, doorsHaveClearance);
    if (!p) {
      ui.say?.("Move closer to this aisle");
      return;
    }
    path = p;
    job = { id, target: { point: targetPoint, approach: targetApproach } };
    ui.setBusy?.(true);
    ui.onInspect?.(null);
    focusedPlacement = null;
    outlineBox.visible = false;
    ui.say?.(`Walking to ${catalog.byId?.get(id)?.name || "product"}`);
  }

  function clearFocusedProduct() {
    if (focused !== null) {
      focused = null;
      ui.onInspect?.(null);
    }
    focusedPlacement = null;
    focusedPlacementId = null;
    outlineBox.visible = false;
  }

  function updatePointerFocus() {
    if (paused || job || cinematicIntro.isActive()) {
      focusedDoor = null;
      focusedBanner = null;
      focusedMonitor = null;
      clearFocusedProduct();
      return;
    }
    cam.updateMatrixWorld(true);
    ray.setFromCamera(input.pointer, cam);
    const doorHit = doorController.doorHits.length
      ? ray.intersectObjects(doorController.doorHits, false)[0] || null
      : null;
    focusedDoor = doorHit && doorHit.distance <= 3.0 ? doorHit.object : null;

    const bannerHit = digitalDisplays?.screens?.length
      ? ray.intersectObjects(digitalDisplays.screens, false)[0] || null
      : null;
    focusedBanner = bannerHit && bannerHit.distance <= 8.0 ? bannerHit.object : null;

    const monitorHit = checkoutMonitor?.screenMesh
      ? ray.intersectObject(checkoutMonitor.screenMesh, false)[0] || null
      : null;
    focusedMonitor = monitorHit && monitorHit.distance <= 3.5 ? monitorHit.object : null;

    cam.getWorldPosition(_tmpPickCamPos);
    const hit = pickProduct(
      ray,
      _tmpPickCamPos,
      rig.position,
      Math.max(MOVEMENT_CONFIG.reachDistance, 6.0),
    );
    const doorAccessible = !hit?.placement?.doorGroupId || doorController.isGroupAccessible(hit.placement.doorGroupId);
    lastPickDebug = {
      hitId: hit?.placement?.id || null,
      doorBlocked: Boolean(hit?.placement && !doorAccessible),
      dist: hit ? Number(hit.distance.toFixed(2)) : null,
      pointerX: Number(input.pointer.x.toFixed(2)),
      pointerY: Number(input.pointer.y.toFixed(2)),
    };
    if (hit?.placement && doorAccessible) {
      const pl = hit.placement;
      if (focused !== pl.id) {
        focused = pl.id;
        ui.onInspect?.(pl.id);
      }
      focusedPlacementId = pl.placementId;
      _tmpApproachDir.set(0, 0, 1).applyQuaternion(pl.quat).setY(0);
      if (_tmpApproachDir.lengthSq() > 1e-6) {
        _tmpApproachDir.normalize();
      } else {
        _tmpApproachDir.subVectors(rig.position, pl.position).setY(0).normalize();
      }
      focusedPlacement = {
        id: pl.id,
        position: pl.position.clone(),
        quat: pl.quat.clone(),
        approach: new T.Vector3(
          pl.position.x + _tmpApproachDir.x * 1.15,
          0,
          pl.position.z + _tmpApproachDir.z * 1.15,
        ),
      };
      outlineBox.visible = true;
      outlineBox.position.copy(pl.position);
      outlineBox.quaternion.copy(pl.quat);
      outlineBox.scale.copy(pl.scale).multiplyScalar(1.06);
    } else {
      clearFocusedProduct();
    }
  }

  const input = firstPersonControls(canvas, {
    initialYaw: Math.PI,
    canMove: () => !paused && !cinematicIntro.isActive(),
    interact: () => {
      audio.unlock();
      if (focused && !job) collect(focused);
      else if (focusedDoor) doorController.toggleDoor(focusedDoor);
      else if (focusedBanner) activateBanner(focusedBanner);
      else if (focusedMonitor) {
        audio.playClick();
        ui.onOpenCart?.();
      }
    },
    inspect: () => {
      if (!paused && !job) {
        if (focused) ui.onOpenInspector?.(focused);
        else if (focusedDoor) doorController.toggleDoor(focusedDoor);
        else if (focusedBanner) activateBanner(focusedBanner);
        else if (focusedMonitor) {
          audio.playClick();
          ui.onOpenCart?.();
        }
      }
    },
    cancelRoute: () => {
      autoWalkActive = false;
      job = null;
      ui.setBusy?.(false);
    },
    onCapture: ui.onCapture,
    refreshTarget: updatePointerFocus,
    hasTarget: () => !!focused || !!focusedDoor || !!focusedBanner || !!focusedMonitor,
  });

  function activateBanner(screenMesh) {
    const action = digitalDisplays?.getBannerAction(screenMesh, { targets, destinations });
    if (!action || action.valid === false) return;
    if (action.productId && targets[action.productId]) {
      const t = targets[action.productId];
      startRouteTo(t.approach, { point: t.point, productId: action.productId }, action.title, true);
    } else if (action.categoryId && destinations.has(action.categoryId)) {
      const pt = destinations.get(action.categoryId);
      startRouteTo(pt, { point: pt }, action.title || "Department", true);
    }
  }

  function toggleTrolley() {
    if (job) return trolleyAttached;
    if (trolleyAttached) {
      trolleyAttached = false;
      scene.attach(cart);
      ui.say?.("Trolley parked");
    } else {
      const hw = new T.Vector3();
      cart.getWorldPosition(hw);
      if (rig.position.distanceTo(hw) <= 1.9 && collision.canStand(rig.position.x, rig.position.z, rig.rotation.y, true, doorsHaveClearance)) {
        rig.attach(cart);
        cart.position.set(0, 0, 0.43);
        cart.rotation.set(0, 0, 0);
        trolleyAttached = true;
        ui.say?.("Trolley attached");
      } else {
        ui.say?.(rig.position.distanceTo(hw) > 1.9
          ? "Walk closer to your trolley to grab the handle"
          : "Move away from the shelf before attaching the trolley");
      }
    }
    return trolleyAttached;
  }

  function locationName() {
    if (rig.position.z > 8.6) return "Store entrance plaza";
    if (rig.position.z > 6.8 && Math.abs(rig.position.x) < 2.2) return "Store entrance";
    if (rig.position.z > 2.2 && rig.position.x < -1.5) return "Checkout lane";
    if (rig.position.z < -5.2) return "Chilled & Frozen rear wall";
    return "Compact Store floor";
  }

  let currentLoc = "Store entrance plaza";
  let prevYaw = rig.rotation.y;
  let lastStepIndex = 0;
  const _handleLVec = new T.Vector3();
  const _handleRVec = new T.Vector3();

  function turnBodyToward(targetYaw, dt) {
    const delta = Math.atan2(Math.sin(targetYaw - rig.rotation.y), Math.cos(targetYaw - rig.rotation.y));
    const maxTurn = (trolleyAttached ? 5.5 : 10) * dt;
    const nextYaw = rig.rotation.y + Math.max(-maxTurn, Math.min(maxTurn, delta));
    if (!trolleyAttached || collision.canStand(rig.position.x, rig.position.z, nextYaw, true, doorsHaveClearance)) {
      rig.rotation.y = nextYaw;
    }
  }

  function tick(now) {
    if (tabHidden) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const tSim0 = performance.now();

    // Advance smooth shelf -> customer -> trolley and reverse return product animations
    pickupAnimator.update(dt);

    let moving = false;
    let speedNorm = 0;

    const doorsOpen = updateDoors(rig.position, dt);
    if (doorsOpen !== doorsWereOpen) {
      doorsWereOpen = doorsOpen;
      audio.playDoor(Math.hypot(rig.position.x - ex, rig.position.z - ez));
    }
    doorsHaveClearance = doorsOpen || rig.position.z < ez - 0.35;
    const checkoutPoint = checkouts[0]?.point;
    audio.setEnvironment({
      inside: rig.position.z < ez,
      checkoutDistance: checkoutPoint
        ? Math.hypot(rig.position.x - checkoutPoint.x, rig.position.z - checkoutPoint.z)
        : Infinity,
    });

    if (!paused) {
      input.update(dt);
      if (path.length && autoWalkActive) {
        const nextPt = path[0];
        const dx = nextPt.x - rig.position.x;
        const dz = nextPt.z - rig.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.25) {
          path.shift();
          routeVisuals.updateRoute(path, activeNavTarget, activeNavLabel);
          notifyNavState(true);
          if (!path.length) {
            autoWalkActive = false;
            if (job) {
              const doneId = job.id;
              job = null;
              ui.setBusy?.(false);
              const validation = ui.onBeforeCollect?.(doneId);
              if ((!validation || validation.ok) && !pickupAnimator.isPickingUp(doneId) && inventory[doneId]?.length) {
                addTrolleyUnits(doneId, 1, null, { animate: true });
                audio.playPick?.();
                ui.onCollect?.(doneId);
              }
            }
            if (shoppingListQueue.length) {
              advanceShoppingList();
            }
          }
        } else {
          const autoSpeed = trolleyAttached ? MOVEMENT_CONFIG.trolleySpeed : MOVEMENT_CONFIG.walkSpeed;
          const step = Math.min(dist, autoSpeed * dt);
          const routeYaw = Math.atan2(dx, dz);
          turnBodyToward(routeYaw, dt);
          input.setYaw(routeYaw);
          navigation.moveWithSlide(rig, (dx / dist) * step, (dz / dist) * step, trolleyAttached, doorsHaveClearance);
          moving = true;
          speedNorm = autoSpeed / MOVEMENT_CONFIG.fastSpeed;
          notifyNavState(false);
        }
      } else {
        turnBodyToward(input.yaw, dt);
        const { x, z } = input.movement();
        const fwd = -z;
        const sprint = input.fast;
        const targetSpeed = input.crouched
          ? MOVEMENT_CONFIG.crouchSpeed
          : sprint
            ? MOVEMENT_CONFIG.fastSpeed
            : fwd < 0
              ? MOVEMENT_CONFIG.backwardSpeed
              : trolleyAttached
                ? MOVEMENT_CONFIG.trolleySpeed
                : MOVEMENT_CONFIG.walkSpeed;

        const lat = trolleyAttached ? x * 0.35 : x;
        const hasInput = Math.abs(lat) > 0.01 || Math.abs(fwd) > 0.01;
        const desiredX = hasInput
          ? (Math.sin(input.yaw) * fwd - Math.cos(input.yaw) * lat) * targetSpeed
          : 0;
        const desiredZ = hasInput
          ? (Math.cos(input.yaw) * fwd + Math.sin(input.yaw) * lat) * targetSpeed
          : 0;

        const accel = hasInput ? MOVEMENT_CONFIG.acceleration : MOVEMENT_CONFIG.deceleration;
        const blend = Math.min(1, accel * dt);
        velX += (desiredX - velX) * blend;
        velZ += (desiredZ - velZ) * blend;
        const curSpeed = Math.hypot(velX, velZ);

        if (curSpeed > 0.02) {
          if (navigation.moveWithSlide(rig, velX * dt, velZ * dt, trolleyAttached, doorsHaveClearance)) {
            moving = true;
            speedNorm = curSpeed / MOVEMENT_CONFIG.fastSpeed;
          } else {
            velX *= 0.25;
            velZ *= 0.25;
          }
        }
        // Trim passed floor-guide waypoints when walking manually
        if (path.length) {
          while (path.length && Math.hypot(path[0].x - rig.position.x, path[0].z - rig.position.z) < 0.65) {
            path.shift();
            routeVisuals.updateRoute(path, activeNavTarget, activeNavLabel);
          }
          notifyNavState(!path.length);
          if (!path.length && shoppingListQueue.length) {
            advanceShoppingList();
          }
        }
        const yawDelta = (rig.rotation.y - prevYaw) / Math.max(dt, 0.001);
        prevYaw = rig.rotation.y;
        const targetSteer = trolleyAttached
          ? Math.max(-0.45, Math.min(0.45, -lat * 0.35 + yawDelta * 0.12))
          : 0;
        frontSteerAngle += (targetSteer - frontSteerAngle) * (1 - Math.exp(-10 * dt));
        for (const sp of trolleySteerPivots) sp.rotation.y = frontSteerAngle;
        if (trolleyAttached && moving) {
          const wheelAngleDelta = (curSpeed * dt) / 0.06;
          for (const w of wheels) w.rotation.x += wheelAngleDelta;
        }
      }

      doorController.update(dt, rig.position);
      const loc = locationName();
      if (loc !== currentLoc) {
        currentLoc = loc;
        ui.setLocation?.(loc);
      }
    }

    const introPlaying = cinematicIntro.update(dt);
    const walkTime = introPlaying
      ? 0
      : cameraMgr.update(dt, {
          rig,
          viewYaw: input.yaw,
          pitch: input.pitch,
          crouch: input.crouched,
          moving,
          trolleyAttached,
          speedNorm,
          bobEnabled,
          cameraClear: (x, z, r) => collision.pointClear(x, z, r, doorsHaveClearance),
        });
    audio.setMoving(moving && trolleyAttached && !paused, speedNorm);
    if (moving && !paused) {
      const stepIdx = Math.floor(walkTime / Math.PI);
      if (stepIdx !== lastStepIndex) {
        lastStepIndex = stepIdx;
        audio.playFootstep(speedNorm);
      }
    }

    const blend = cameraMgr.getBlend();
    shopper.updatePose({
      dt,
      moving,
      walkTime,
      speedNorm,
      pitch: input.pitch,
      yawOffset: Math.atan2(Math.sin(input.yaw - rig.rotation.y), Math.cos(input.yaw - rig.rotation.y)),
      bend: input.crouched ? 1 : 0,
      pushing: trolleyAttached,
    });
    if (blend > 0.01 && trolleyHandleL && trolleyHandleR) {
      trolleyHandleL.getWorldPosition(_handleLVec);
      trolleyHandleR.getWorldPosition(_handleRVec);
    }

    updateSpatialChunks(cam, focusedPlacementId);

    const tRay0 = performance.now();
    updatePointerFocus();
    const tRay1 = performance.now();

    routeVisuals.animate(now, cam);
    digitalDisplays?.update(dt);
    neighborhood?.updateVisibility(rig.position.z);
    if (checkoutMonitor) {
      cart.getWorldPosition(_trolleyWorldPos);
      checkoutMonitor.update(dt, rig.position, _trolleyWorldPos);
    }

    const tSim1 = performance.now();
    const tRen0 = performance.now();
    if (!firstFrameRecorded) {
      firstFrameRecorded = true;
      initProfiler.start("firstFrameRenderMs");
      if (lighting) lighting.render(scene, cam);
      else renderer.render(scene, cam);
      initProfiler.end("firstFrameRenderMs");
    } else {
      if (lighting) lighting.render(scene, cam);
      else renderer.render(scene, cam);
    }
    const tRen1 = performance.now();

    perfMonitor.record({
      tickMs: tRen1 - tSim0,
      simMs: tSim1 - tSim0,
      camRayMs: tRay1 - tRay0,
      renderMs: tRen1 - tRen0,
    });
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);

  return {
    pause(on) {
      paused = on;
      if (on) input.releaseLock();
    },
    move: (x, z) => input.setJoystick(x, z),
    press: (k) => input.press(k),
    release: (k) => input.release(k),
    requestLock: () => input.requestLock(),
    skipIntro,
    replayIntro() {
      cinematicIntro.start({
        force: true,
        ex,
        ez,
        checkoutPos: checkouts[0]?.point || null,
        playerPos: rig.position,
        playerYaw: rig.rotation.y,
      });
    },
    setCameraMode: (mode) => {
      const next = cameraMgr.setMode(mode);
      shopper.setCameraMode(next);
      return next;
    },
    setFov: (fov) => cameraMgr.setFov(fov),
    toggleTrolley,
    setSensitivity: (s) => input.setSensitivity(s),
    setHeadBob: (b) => {
      bobEnabled = !!b;
    },
    setQuality: (tier) => lighting?.setQuality(tier),
    setAudioMuted: (m) => audio.setMuted(m),
    setSfxVolume: (v) => audio.setSfxVolume(v),
    setMusicVolume: (v) => audio.setMusicVolume(v),
    interact() {
      audio.unlock();
      if (focused && !job) collect(focused);
    },
    inspect() {
      if (!paused && focused && !job) ui.onOpenInspector?.(focused);
    },
    collect,
    addTrolleyUnits,
    refreshCheckoutMonitor: () => checkoutMonitor?.refreshCart(),
    remove(id) {
      let i = -1;
      for (let k = physical.length - 1; k >= 0; k--) {
        if (physical[k].id === id) {
          i = k;
          break;
        }
      }
      if (i >= 0) {
        const [removed] = physical.splice(i, 1);
        audio.playReturn();
        const cancelled = pickupAnimator.cancelByMesh(removed.mesh);
        const startPos = cancelled ? cancelled.pos : removed.mesh.getWorldPosition(new T.Vector3());
        const startQuat = cancelled ? cancelled.quat : removed.mesh.getWorldQuaternion(new T.Quaternion());
        if (removed.mesh.parent && removed.mesh.parent !== scene) {
          scene.attach(removed.mesh);
        }
        const targetPos = removed.slotPos || inventory[id]?.[0]?.position || targets[id]?.point;
        const targetQuat = removed.slotQuat || null;
        if (targetPos) {
          pickupAnimator.startReturn({
            id,
            mesh: removed.mesh,
            startPos,
            startQuat,
            getMidWorldPose: computeCustomerWayPose,
            endPos: targetPos,
            endQuat: targetQuat,
            duration: 0.48,
            onComplete: () => restoreStock(id),
          });
        } else {
          recycleProductMesh(id, removed.mesh);
          restoreStock(id);
        }
      }
    },
    clear() {
      for (const p of physical.splice(0)) {
        pickupAnimator.cancelByMesh(p.mesh);
        p.mesh.removeFromParent();
        disposeObject3D(p.mesh);
      }
    },
    visit(d) {
      shoppingListQueue = [];
      if (!job && destinations.has(d)) {
        const pt = destinations.get(d);
        startRouteTo(pt, { point: pt }, "Department", true);
      }
    },
    visitProduct(id) {
      shoppingListQueue = [];
      const t = targets[id];
      const prod = catalog.byId?.get(id);
      if (!job && t) {
        startRouteTo(t.approach, { point: t.point, productId: id }, prod?.name || "Product", true);
      }
    },
    visitList(ids) {
      if (job || !ids?.length) return;
      const stops = ids
        .map((id) => ({
          id,
          name: catalog.byId?.get(id)?.name || id,
          approach: targets[id]?.approach,
          point: targets[id]?.point,
        }))
        .filter((s) => !!s.approach);
      if (!stops.length) return;
      const ordered = orderShoppingList(rig.position, stops);
      const first = ordered.shift();
      shoppingListQueue = ordered;
      startRouteTo(first.approach, { point: first.point, productId: first.id }, first.name, true);
      ui.say?.(`Shopping list: ${ordered.length + 1} stop(s)`);
    },
    cancelNavigation,
    visitPoint(x, z) {
      shoppingListQueue = [];
      const pt = new T.Vector3(x, 0, z);
      startRouteTo(pt, { point: pt }, "Waypoint", true);
    },
    getProductLocations() {
      const out = Object.create(null);
      for (const [id, t] of Object.entries(targets)) {
        out[id] = { rackId: t.rackId, slotName: t.slotName, departmentId: t.departmentId };
      }
      return out;
    },
    lanes: () => checkouts.map((c, i) => ({ id: c.id, name: "Counter " + (i + 1) })),
    getMapSnapshot: () => ({
      x: rig.position.x,
      z: rig.position.z,
      yaw: rig.rotation.y,
      back: storeBounds.minZ,
      bounds: storeBounds,
      bays: blocks,
      promoDisplays,
      checkouts: checkouts.map((c) => ({ x: c.point.x, z: c.point.z })),
      entrance: { x: ex, z: ez },
      trolleyStation: trolleyStationPos,
      path: path.map((p) => ({ x: p.x, z: p.z })),
    }),
    getRenderDebug: () => ({
      ...perfMonitor.getSnapshot(renderer, lighting),
      chunkStats: getChunkStats(),
      pickDebug: lastPickDebug,
      initTimings: initProfiler.snapshot(),
      assetStats: assets.getStats?.() || null,
      stockSummary: getStockSummary(),
      fallbacks: assets.getFallbacks(),
    }),
    setRenderDebug: (params) => lighting?.setDebugParams?.(params),
    getAssetTelemetry: () => ({
      loadErrors: assets.getLoadErrors(),
      fallbacks: assets.getFallbacks(),
      stats: assets.getStats?.() || null,
    }),
    dispose() {
      cancelAnimationFrame(frame);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      canvas.removeEventListener("pointerdown", unlockAudioOnce);
      window.removeEventListener("keydown", unlockAudioOnce);
      window.removeEventListener("keydown", onIntroEsc);
      cinematicIntro.dispose();
      pickupAnimator.dispose();
      for (const pool of productMeshPool.values()) {
        for (const m of pool) disposeObject3D(m);
      }
      productMeshPool.clear();
      input.dispose();
      audio.dispose();
      lighting?.dispose?.();
      assets.dispose();
      routeVisuals.dispose();
      digitalDisplays?.dispose();
      checkoutMonitor?.dispose();
      sharedBoxGeo.dispose();
      sceneMgr.dispose();
      rendererMgr.dispose();
    },
  };
}
