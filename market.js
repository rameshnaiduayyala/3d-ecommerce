import {contactShadow} from "./scene/surfaceFinish.js";
import {money} from "./catalog.js";
import * as T from "three";
import { planStore } from "./scene/layout.js";
import { v, pi, group, stock, batch } from "./scene/models.js";
import { createNavigation } from "./scene/navigation.js";
import { loadBlenderStore } from "./scene/blenderStore.js";
import { createShopper, createTrolley } from "./scene/shopper.js";
import { createCharacterController } from "./scene/characterController.js";
import { createDoorController } from "./scene/doorController.js";
import { firstPersonControls } from "./scene/firstPerson.js";
import { createAssetManager, applyProductMaterialOverrides } from "./scene/assets.js";
import { setupCinematicLighting } from "./scene/lighting.js";
import { createStoreAudio } from "./scene/audio.js";

export const MOVEMENT_CONFIG = {
  walkSpeed: 1.4,
  fastSpeed: 2.2,
  backwardSpeed: 0.9,
  trolleySpeed: 1.2,
  standingHeight: 1.65,
  crouchHeight: 1.15,
  acceleration: 5.0,
  deceleration: 7.0,
  reachDistance: 2.9,
};

export function createMarket(host, ui, catalog) {
  const goods = catalog.products,
    layout = planStore(catalog.departments);
  const assets = createAssetManager();

  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0, 0);
  host.append(renderer.domElement);

  const scene = new T.Scene(),
    set = group(scene),
    cam = new T.PerspectiveCamera(72, 1, 0.035, 90);
  scene.background = new T.Color("#a2c3da");
  scene.fog = null;

  const audio = createStoreAudio(cam);
  const doorController = createDoorController({
    onPlayDoorSound: () => audio.playDoor(),
  });
  let lighting = null;
  setupCinematicLighting({ renderer, scene, assets, quality: ui.initialQuality || "auto" }).then(
    (l) => {
      lighting = l;
      ui.onQuality?.(ui.initialQuality === "auto" || !ui.initialQuality ? l.activeTier : ui.initialQuality);
    },
  );

  let productManifestCache = null;
  assets.loadJSON("/models/products/product-asset-manifest.json").then((m) => {
    productManifestCache = m;
  });

  // Asynchronous, cached offscreen thumbnail pipeline using actual textured product GLBs
  const imgs = Object.create(null);
  async function generateProductThumbnails() {
    const manifest =
      productManifestCache ||
      (await assets.loadJSON("/models/products/product-asset-manifest.json"));
    if (!manifest?.products) return;

    const mini = new T.Scene();
    mini.add(new T.HemisphereLight(0xfff9ee, 0x9aa694, 2.2));
    const key = new T.DirectionalLight(0xfff0d6, 2.0);
    key.position.set(1.5, 2.5, 2.2);
    mini.add(key);
    const tc = new T.OrthographicCamera(-0.28, 0.28, 0.28, -0.28, 0.01, 10);
    const box = new T.Box3();
    const size = new T.Vector3();
    const center = new T.Vector3();

    const prevW = renderer.domElement.width;
    const prevH = renderer.domElement.height;

    for (const p of goods) {
      if (p.image) {
        imgs[p.id] = p.image;
        continue;
      }
      const meta = manifest.products[p.id];
      const lod0Url = meta?.lods?.lod0 || meta?.asset;
      if (!lod0Url) continue;
      const gltf = await assets.cloneCachedGLB(lod0Url);
      if (!gltf) continue;

      applyProductMaterialOverrides(gltf, meta, assets.loadTexture);
      if (meta.scale) gltf.scale.set(...meta.scale);
      mini.add(gltf);
      box.setFromObject(gltf);
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z, 0.12);
      const half = maxDim * 0.72;
      tc.left = -half; tc.right = half; tc.top = half; tc.bottom = -half;
      tc.updateProjectionMatrix();
      tc.position.set(center.x + maxDim * 1.4, center.y + maxDim * 0.9, center.z + maxDim * 1.8);
      tc.lookAt(center);

      renderer.setSize(100, 100, false);
      renderer.render(mini, tc);
      imgs[p.id] = renderer.domElement.toDataURL();
      mini.remove(gltf);
      await new Promise((r) => setTimeout(r, 0));
    }
    if (prevW && prevH) renderer.setSize(prevW, prevH, false);
    ui.setImages({ ...imgs });
  }
  generateProductThumbnails();

  const blocks = [],
    targets = Object.create(null),
    hits = [],
    physical = [],
    checkouts = [],
    inventory = Object.create(null);
  const solid = (x, z, w, d) => blocks.push({ x, z, w, d });

  let ex = 0,
    ez = 24.87,
    updateDoors = () => false,
    updateSpatialChunks = () => {},
    pickProduct = () => null,
    setProductInstanceTaken = () => {},
    consumeReserve = () => false,
    returnReserve = () => {},
    getStockSummary = () => null,
    getChunkStats = () => null,
    setStoreProductDensity = (d) => d,
    getStoreProductDensity = () => "MEDIUM",
    shelfDebugGroup = null;

  const storeBounds = {
    minX: -5.85,
    maxX: 5.85,
    minZ: -7.85,
    maxZ: 12.8,
    doorZMin: 7.7,
    doorZMax: 8.3,
    doorHalfWidth: 1.15,
  };
  let isExpressStore = true;
  let trolleyStationPos = { x: 3.8, z: 9.2 };

  // Subtle outline box around currently targeted product
  const outlineBox = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)),
    new T.LineBasicMaterial({
      color: "#ffb86c",
      transparent: true,
      opacity: 0.9,
    }),
  );
  outlineBox.visible = false;
  scene.add(outlineBox);

  let basketCleared=false;
  const takenStack = Object.create(null);

  function spawnPickupMesh(id, pos) {
    const meta = productManifestCache?.products?.[id];
    const lod0Url = meta?.lods?.lod0 || meta?.asset;
    const cached = lod0Url ? assets.tryLoadGLB(lod0Url) : null;
    const holder = new T.Group();
    holder.position.copy(pos);
    scene.add(holder);
    // Use cached GLB synchronously if already resolved, else fallback to stock()
    const fallback = stock(holder, catalog.byId.get(id), 0, 0, 0, 0.78);
    if (cached && typeof cached.then === "function") {
      cached.then((gltf) => {
        if (!gltf?.scene || !holder.parent) return;
        const clone = gltf.scene.clone(true);
        clone.scale.set(...meta.scale);
        applyProductMaterialOverrides(clone, meta, assets.loadTexture);
        fallback.visible = false;
        holder.add(clone);
      });
    }
    return holder;
  }

  function takeStock(id) {
    const available = inventory[id],
      hand = arms[0].getWorldPosition(new T.Vector3());
    available.sort(
      (a, b) =>
        b.position.distanceToSquared(hand) - a.position.distanceToSquared(hand),
    );
    const item = available.pop();
    let replenished = false;
    if (item.batch || item.userData?.batch) {
      setProductInstanceTaken(item, true);
      replenished = !!consumeReserve(id);
      if (replenished) {
        // Replenish front-facing slot from virtual reserve while keeping logical stock consistent
        setProductInstanceTaken(item, false);
        available.push(item);
      }
    } else if (item.userData?.instances) {
      const zeroMat = new T.Matrix4().makeScale(0, 0, 0);
      item.userData.savedMatrices = item.userData.instances.map(({ m, i }) => {
        const mat = new T.Matrix4();
        m.getMatrixAt(i, mat);
        m.setMatrixAt(i, zeroMat);
        m.instanceMatrix.needsUpdate = true;
        return { m, i, mat };
      });
    }
    (takenStack[id] ??= []).push({ item, replenished });
    return item.position.clone();
  }

  function restoreStock(id) {
    const entry = takenStack[id]?.pop();
    if (!entry) return;
    const item = entry.item || entry;
    const replenished = !!entry.replenished;
    if (item.batch || item.userData?.batch) {
      if (replenished) {
        returnReserve(id);
      } else {
        setProductInstanceTaken(item, false);
        (inventory[id] ??= []).push(item);
      }
      return;
    } else if (item.userData?.savedMatrices) {
      for (const { m, i, mat } of item.userData.savedMatrices) {
        m.setMatrixAt(i, mat);
        m.instanceMatrix.needsUpdate = true;
      }
      delete item.userData.savedMatrices;
    }
    (inventory[id] ??= []).push(item);
  }

  // Start outside the automatic sliding glass entrance doors on the exterior plaza
  const rig = group(scene, ex, 0, 10.5);
  rig.rotation.y = pi;
  const shopper = createShopper(rig);
  const { arms } = shopper;
  const { cart, wheels } = createTrolley(rig);
  let riggedCharacter = null;
  let trolleyHandleL = null;
  let trolleyHandleR = null;
  let trolleySteerPivots = [];
  let frontSteerAngle = 0;

  createCharacterController({
    rig,
    assets,
    onMissingAsset: (info) => {
      assets.recordFallback("shopperRig", info.reason || "Missing /assets/characters/shopper_rigged.glb");
    },
  }).then((ctrl) => {
    if (ctrl) {
      riggedCharacter = ctrl;
      shopper.setCameraMode("fpp"); // keep legacy procedural body hidden in TPP when rigged GLB is active
    }
  });

  const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const deptParam = urlParams ? urlParams.get("dept") : null;
  const densityParam = urlParams ? urlParams.get("density") : null;
  const layoutParam = urlParams ? urlParams.get("layout") : null;
  const refCamParam = urlParams ? urlParams.get("refcam") : null;
  const departmentsFilter = deptParam
    ? deptParam.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean)
    : null;

  loadBlenderStore({
    scene,
    set,
    assets,
    catalog,
    solid,
    targets,
    hits,
    inventory,
    checkouts,
    rig,
    doorController,
    departmentsFilter,
    productDensity: densityParam || "MEDIUM",
    layoutUrl: layoutParam === "large" ? "/models/layout.json" : "/models/layout-express.json",
    onProgress: (info) => ui.onLoadProgress?.(info),
    onShellReady: (shellInfo) => {
      ex = shellInfo.ex;
      ez = shellInfo.ez;
      updateDoors = shellInfo.updateDoors;
      isExpressStore = !!shellInfo.isExpressStore;
      if (shellInfo.trolleyStation) trolleyStationPos = shellInfo.trolleyStation;
      if (isExpressStore) {
        Object.assign(storeBounds, {
          minX: -5.85,
          maxX: 5.85,
          minZ: -7.85,
          maxZ: 12.8,
          doorZMin: ez - 0.3,
          doorZMax: ez + 0.3,
          doorHalfWidth: 1.15,
        });
      } else {
        Object.assign(storeBounds, {
          minX: -19.5,
          maxX: 19.5,
          minZ: -24.5,
          maxZ: 34.5,
          doorZMin: 24.5,
          doorZMax: 25.2,
          doorHalfWidth: 1.45,
        });
      }
    },
    onTrolleyLoaded: (trolleyGltf, trolleyWheels, steerPivots = []) => {
      for (const ch of [...cart.children]) ch.visible = false;
      cart.add(trolleyGltf);
      contactShadow(cart,0,.012,.4,.99,1.55);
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
      if (res?.shelfDebugGroup) shelfDebugGroup = res.shelfDebugGroup;
      if (res?.updateSpatialChunks) updateSpatialChunks = res.updateSpatialChunks;
      if (res?.pickProduct) pickProduct = res.pickProduct;
      if (res?.setProductInstanceTaken) setProductInstanceTaken = res.setProductInstanceTaken;
      if (res?.consumeReserve) consumeReserve = res.consumeReserve;
      if (res?.returnReserve) returnReserve = res.returnReserve;
      if (res?.getStockSummary) getStockSummary = res.getStockSummary;
      if (res?.getChunkStats) getChunkStats = res.getChunkStats;
      if (res?.setProductDensity) setStoreProductDensity = res.setProductDensity;
      if (res?.getProductDensity) getStoreProductDensity = res.getProductDensity;
      updateSpatialChunks(cam, focusedPlacementId);
      if(!basketCleared)for(const id of ui.initialBasket||[]){
        if(inventory[id]?.length)takeStock(id);
        const mesh=spawnPickupMesh(id,v(0,0,0));cart.add(mesh);
        mesh.position.set((physical.length%2-.5)*.22,.48+Math.floor(physical.length/6)*.12,.42+((Math.floor(physical.length/2)%3)-1)*.13);physical.push({id,mesh})
      }
      if (res?.warnings?.length) {
        ui.say(`${res.warnings.length} asset warning(s) — check console`);
        console.warn("Market Lane asset warnings:", res.warnings);
      }
      if (res?.deptCenters) {
        const revMap = {
          PRODUCE: "produce",
          GROCERIES: "grocery",
          BAKERY: "bakery",
          DAIRY: "dairy",
          FROZEN: "frozen",
          BEVERAGES: "beverages",
          SNACKS: "snacks",
          PERSONAL_CARE: "personal-care",
          HOUSEHOLD: "household",
        };
        for (const [mId, vec] of res.deptCenters.entries()) {
          const cId = revMap[mId];
          if (cId) destinations.set(cId, vec);
        }
      }
    })
    .catch((err) => {
      const msg = err?.message || "Unexpected error loading 3D assets";
      ui.onLoadError?.(msg);
      console.error(err);
    });

  let path = [],
    shoppingListQueue = [],
    laneSession = null,
    job = null,
    last = performance.now(),
    frame = 0,
    walkTime = 0,
    paused = false,
    cameraMode = "fpp",
    camBlend = 0,
    trolleyAttached = true,
    bobEnabled = true,
    doorsWereOpen = false,
    doorsHaveClearance = false,
    velX = 0,
    velZ = 0;

  const canvas = renderer.domElement;

  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    renderer.setSize(w, h, false);
    lighting?.resize(w, h);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const { canStand, moveWithSlide, findPath, nearestWalkable } = createNavigation({
    layout,
    ex,
    blocks,
    bounds: storeBounds,
  });

  // Dynamic 3D POS billing monitor screen texture
  const posCanvas = document.createElement("canvas");
  posCanvas.width = 512;
  posCanvas.height = 320;
  const posCtx = posCanvas.getContext("2d");
  const posTexture = new T.CanvasTexture(posCanvas);
  posTexture.colorSpace = T.SRGBColorSpace;

  function drawPOSMonitor(itemName = "READY TO SCAN", itemPrice = "", runningTotal = 0, count = 0) {
    posCtx.fillStyle = "#0e222a";
    posCtx.fillRect(0, 0, 512, 320);
    posCtx.fillStyle = "#1f4232";
    posCtx.fillRect(0, 0, 512, 58);
    posCtx.fillStyle = "#ffe2a8";
    posCtx.font = "bold 26px sans-serif";
    posCtx.fillText("MARKET LANE · POS", 22, 38);
    posCtx.fillStyle = "#e8f0ec";
    posCtx.font = "bold 28px sans-serif";
    posCtx.fillText(itemName.slice(0, 26), 22, 122);
    posCtx.fillStyle = "#9fd4b6";
    posCtx.font = "24px monospace";
    posCtx.fillText(itemPrice ? `Item: ${itemPrice}` : "Place items on belt", 22, 168);
    posCtx.fillStyle = "#ffffff";
    posCtx.font = "bold 32px monospace";
    posCtx.fillText(`TOTAL: ${money(runningTotal)} (${count})`, 22, 268);
    posTexture.needsUpdate = true;

  }
  function endLane(){
    if(!laneSession)return;
    for(const item of laneSession.saved){
      cart.attach(item.mesh);item.mesh.position.copy(item.position);item.mesh.quaternion.copy(item.rotation);
    }
    laneSession.screen.removeFromParent();laneSession.screen.geometry.dispose();laneSession.screen.material.dispose();
    laneSession=null;path=[];updateRouteArrows();
  }
  function startLane(id,ids,onScan,onReady,onError){
    const counter=checkouts.find(c=>c.id===id);
    if(!counter||job||laneSession||!trolleyAttached)throw Error("Bring your trolley to an available checkout lane.");
    if(ids.length!==physical.length || ids.some((id,i)=>physical[i].id!==id))throw Error("Your trolley is still synchronizing. Try again.");
    if(!route(counter.point))throw Error("This checkout lane is unreachable. Choose another lane.");
    shoppingListQueue=[];input.reset();input.releaseLock();audio.unlock();
    const screen=new T.Mesh(new T.PlaneGeometry(.86,.54),new T.MeshBasicMaterial({map:posTexture,side:T.DoubleSide}));
    counter.station.add(screen);screen.position.set(.3,1.44,-.29);screen.rotation.y=-Math.PI/2;
    const point=(x,y,z)=>counter.station.localToWorld(v(x,y,z));
    laneSession={counter,screen,onScan,onReady,onError,phase:"walking",index:0,total:0,time:0,
      saved:physical.map(({mesh,id})=>({mesh,id,position:mesh.position.clone(),rotation:mesh.quaternion.clone()})),
      belt:point(0,.91,.89),scanner:point(0,.91,-.33),bag:point(0,.92,-.89)};
    drawPOSMonitor();
  }
  function advanceLane(dt){
    const ls=laneSession;if(!ls)return;
    if(ls.phase==="walking"){
      if(path.length)return;
      if(rig.position.distanceTo(ls.counter.point)>2.5){ls.onError("Could not reach this lane.");return}
      ls.phase="scanning";
    }
    if(ls.phase!=="scanning")return;
    const item=ls.saved[ls.index];if(!item)return;
    if(ls.time===0){scene.attach(item.mesh);ls.start=item.mesh.position.clone()}
    const prev=ls.time;ls.time+=dt;
    if(ls.time<.6){const f=ls.time/.6;item.mesh.position.lerpVectors(ls.start,ls.belt,f);item.mesh.position.y+=Math.sin(Math.PI*f)*.27}
    else if(ls.time<1.45)item.mesh.position.lerpVectors(ls.belt,ls.scanner,(ls.time-.6)/.85);
    else {
      const end=ls.bag.clone();end.x+=(ls.index%2-.5)*.19;end.y+=Math.floor(ls.index/2)*.055;
      item.mesh.position.lerpVectors(ls.scanner,end,Math.min(1,(ls.time-1.45)/.4));
      if(prev<1.45){const p=catalog.byId.get(item.id);ls.total+=Math.round(p.price*100);audio.playScan();drawPOSMonitor(p.name,money(p.price),ls.total/100,ls.index+1);ls.onScan(ls.index+1,p.name,ls.total/100)}
    }
    if(ls.time>=1.85){ls.index++;ls.time=0;if(ls.index===ls.saved.length){ls.phase="review";ls.onReady()}}
  }
  const arrowShape = new T.Shape();
  arrowShape.moveTo(0, 0.16);
  arrowShape.lineTo(0.13, -0.06);
  arrowShape.lineTo(0.05, -0.06);
  arrowShape.lineTo(0.05, -0.14);
  arrowShape.lineTo(-0.05, -0.14);
  arrowShape.lineTo(-0.05, -0.06);
  arrowShape.lineTo(-0.13, -0.06);
  arrowShape.closePath();
  const arrowGeo = new T.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-pi / 2);
  const arrowMat = new T.MeshBasicMaterial({
    color: "#ffd07b",
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const MAX_ARROWS = 64;
  const routeArrows = new T.InstancedMesh(arrowGeo, arrowMat, MAX_ARROWS);
  routeArrows.count = 0;
  routeArrows.frustumCulled = false;
  scene.add(routeArrows);
  const arrowDummy = new T.Object3D();

  function updateRouteArrows() {
    if (!path.length) {
      routeArrows.count = 0;
      return;
    }
    let idx = 0;
    let prev = rig.position;
    for (let i = 0; i < path.length && idx < MAX_ARROWS; i += 2) {
      const pt = path[i];
      const dx = pt.x - prev.x;
      const dz = pt.z - prev.z;
      if (Math.hypot(dx, dz) < 0.35) continue;
      arrowDummy.position.set(pt.x, 0.025, pt.z);
      arrowDummy.rotation.set(0, Math.atan2(dx, dz), 0);
      arrowDummy.updateMatrix();
      routeArrows.setMatrixAt(idx++, arrowDummy.matrix);
      prev = pt;
    }
    routeArrows.count = idx;
    routeArrows.instanceMatrix.needsUpdate = true;
  }

  function route(goal) {
    const safeGoal = nearestWalkable(goal.x, goal.z);
    const next = findPath(rig.position, safeGoal);
    path = next || [];
    updateRouteArrows();
    return next !== null;
  }

  function collect(id) {
    if (job) return;
    audio.unlock();
    if (!inventory[id]?.length) {
      ui.say("This product is sold out");
      return;
    }
    const t = targets[id];
    if (!route(t.approach)) {
      path = [];
      ui.say("Move closer to this aisle");
      return;
    }
    job = { id, stage: "walk", elapsed: 0 };
    ui.setBusy(true);
    ui.onInspect(null);
    outlineBox.visible = false;
    ui.say("Collecting " + catalog.byId.get(id).name.toLowerCase());
  }

  const destinations = new Map();
  for (const bay of layout.bays)
    if (!destinations.has(bay.department.id))
      destinations.set(bay.department.id, v(bay.x, 0, bay.z + 1.6));

  function locationName() {
    if (isExpressStore) {
      if (rig.position.z > 8.6) return "Store entrance plaza";
      if (rig.position.z > 6.8 && Math.abs(rig.position.x) < 2.2) return "Store entrance";
      if (rig.position.z > 2.2 && rig.position.x < -1.5) return "Checkout lane";
      if (rig.position.z < -5.2 && rig.position.x < 0.0) return "Dairy aisle";
      if (rig.position.z < -5.2 && rig.position.x >= 0.0) return "Frozen Foods aisle";
      if (rig.position.x > 1.8 && rig.position.z > 2.8) return "Produce aisle";
      if (rig.position.x > 3.2 && rig.position.z > -1.0) return "Bakery aisle";
      if (rig.position.x > 3.2) return "Beverages aisle";
      if (rig.position.x < -3.2 && rig.position.z > -1.8) return "Household aisle";
      if (rig.position.x < -3.2) return "Grocery aisle";
      if (rig.position.x > 0.0 && rig.position.z > -4.2 && rig.position.z < 0.0) return "Snacks aisle";
      if (rig.position.x <= 0.0 && rig.position.z > -4.2 && rig.position.z < 0.0) return "Grocery aisle";
      return "Market floor";
    }
    if (rig.position.z > 25.5) return "Store entrance plaza";
    if (rig.position.z > 22.0 && Math.abs(rig.position.x) < 4.5) return "Store entrance";
    if (rig.position.z > 18.0 && rig.position.x < -7.0) return "Checkout lanes";
    if (rig.position.z < -19.5 && rig.position.x > 0.0) return "Dairy aisle";
    if (rig.position.z < -19.5 && rig.position.x <= 0.0) return "Frozen Foods aisle";
    if (rig.position.x > 7.0 && rig.position.z > 11.0) return "Produce aisle";
    if (rig.position.x > 7.0 && rig.position.z > -2.5) return "Bakery aisle";
    if (rig.position.x > 7.0) return "Beverages aisle";
    if (rig.position.x < -7.0 && rig.position.z > 0.5) return "Personal Care aisle";
    if (rig.position.x < -7.0) return "Household aisle";
    if (rig.position.x > 2.0 && rig.position.z > -1.0 && rig.position.z < 12.5) return "Snacks aisle";
    if (rig.position.x < -2.0 && rig.position.z > -15.5 && rig.position.z < 12.5) return "Grocery aisle";
    return "Market floor";
  }

  let current = "Store entrance";
  const updateLocation = () => {
    const l = locationName();
    if (l !== current) {
      current = l;
      ui.setLocation(l);
      const dept = catalog.departments.find((d) => l.startsWith(d.name));
      if (dept) assets.preloadDepartment(dept.id, dept.products);
    }
  };

  let focused = null;
  let focusedPlacementId = null;
  let focusedDoor = null;

  const input = firstPersonControls(canvas, {
    initialYaw: pi,
    allowJump: false,
    hasTarget: () => !!(focused || focusedDoor),
    onCapture: ui.onCapture,
    onCaptureError: () =>
      ui.say("Right-drag to look around. Cursor lock is unavailable."),
    canMove: () => !paused && !job && !laneSession,
    interact: () => {
      audio.unlock();
      if (!paused && !job) {
        if (focused) collect(focused);
        else if (focusedDoor) doorController.toggleDoor(focusedDoor);
        else {
          const hw = cart.localToWorld(v(0, 0, -0.43));
          if (!trolleyAttached && rig.position.distanceTo(hw) <= 1.9) {
            rig.attach(cart);
            cart.position.set(0, 0, 0.43);
            cart.rotation.set(0, 0, 0);
            trolleyAttached = true;
            shopper.setPushing(true);
            ui.say("Trolley attached");
          } else if (trolleyAttached) {
            scene.attach(cart);
            trolleyAttached = false;
            shopper.setPushing(false);
            ui.say("Trolley parked");
          }
        }
      }
    },
    inspect: () => {
      if (!paused && focused && !job) ui.onOpenInspector?.(focused);
    },
    cancelRoute: () => {if(!laneSession)path=[];},
  });

  const ray = new T.Raycaster(),
    camRay = new T.Raycaster(),
    upAxis = v(0, 1, 0);
  let eyeHeight = MOVEMENT_CONFIG.standingHeight;

  function cameraUpdate(dt, speedNorm) {
    const targetBlend = cameraMode === "tpp" ? 1 : 0;
    camBlend += (targetBlend - camBlend) * (1 - Math.exp(-10 * dt));

    const bobAmp = bobEnabled
      ? (trolleyAttached ? 0.006 : 0.012) * Math.min(1, speedNorm)
      : 0;
    const bob = bobAmp * Math.sin(walkTime);

    const yaw = input.yaw;
    const pitch = input.pitch;
    const cosP = Math.cos(pitch),
      sinP = Math.sin(pitch),
      sinY = Math.sin(yaw),
      cosY = Math.cos(yaw);

    // First-person eye position (slightly behind rig center so trolley/hands stay framed)
    const fppPos = rig.localToWorld(v(0, eyeHeight + bob, -0.32));

    // Third-person orbit position (~3.0m behind and above shopper)
    const tppPivot = v(rig.position.x, eyeHeight + bob + 0.15, rig.position.z);
    const lookDir = v(sinY * cosP, sinP, cosY * cosP);
    const tppDesired = tppPivot.clone().addScaledVector(lookDir, -3.0);
    tppDesired.y = Math.max(0.35, tppDesired.y + 0.45);
    tppDesired.x = Math.max(-19.2, Math.min(19.2, tppDesired.x));
    tppDesired.z = Math.max(-24.2, Math.min(34.2, tppDesired.z));

    let tppPos = tppDesired;
    const camVec = tppDesired.clone().sub(tppPivot);
    const camLen = camVec.length();
    if (camLen > 0.01) {
      camRay.set(tppPivot, camVec.normalize());
      let maxDist = camLen;
      for (const b of blocks) {
        const occluder = new T.Box3(
          v(b.x - b.w / 2, 0, b.z - b.d / 2),
          v(b.x + b.w / 2, 1.9, b.z + b.d / 2),
        );
        const hitPt = camRay.ray.intersectBox(occluder, new T.Vector3());
        if (hitPt) {
          const d = hitPt.distanceTo(tppPivot) - 0.2;
          if (d < maxDist) maxDist = Math.max(0.35, d);
        }
      }
      tppPos = tppPivot.clone().addScaledVector(camRay.ray.direction, maxDist);
    }

    cam.position.lerpVectors(fppPos, tppPos, camBlend);
    cam.rotation.order = "YXZ";
    cam.rotation.set(pitch, yaw - pi, 0, "YXZ");

    cam.updateMatrixWorld();
    let hit = null;
    let doorHit = null;
    let id = null;
    let targetPlacement = null;

    if (!job && !paused) {
      ray.setFromCamera(input.pointer, cam);
      ray.far = MOVEMENT_CONFIG.reachDistance + camBlend * 3.0;
      const picked = pickProduct(ray, cam.position, rig.position, MOVEMENT_CONFIG.reachDistance);
      if (picked) {
        hit = picked;
        targetPlacement = picked.placement;
        id = targetPlacement.id;
      } else if (hits.length) {
        const legacyHit = ray.intersectObjects(hits, false)[0];
        if (legacyHit && legacyHit.point.distanceTo(rig.position) <= MOVEMENT_CONFIG.reachDistance) {
          hit = legacyHit;
          targetPlacement = legacyHit.object.userData;
          id = targetPlacement.id;
        }
      }
      doorHit = ray.intersectObjects(doorController.doorHits, false)[0] || null;
    }

    if (
      id &&
      targetPlacement?.doorGroupId &&
      !doorController.isGroupAccessible(targetPlacement.doorGroupId)
    ) {
      id = null;
    }
    if (
      id &&
      blocks.some((b) => {
        const occluder = new T.Box3(
          v(b.x - b.w / 2, 0, b.z - b.d / 2),
          v(b.x + b.w / 2, 1.9, b.z + b.d / 2),
        );
        const point = ray.ray.intersectBox(occluder, new T.Vector3());
        return point && point.distanceTo(cam.position) + 0.17 < hit.distance;
      })
    )
      id = null;

    focusedDoor =
      !id &&
      !job &&
      !paused &&
      doorHit &&
      doorHit.point.distanceTo(rig.position) <= MOVEMENT_CONFIG.reachDistance
        ? doorHit.object.userData.doorId
        : null;

    if (id !== focused) {
      focused = id;
      ui.onInspect(id);
    }
    focusedPlacementId = id && hit?.placement ? hit.placement.placementId : null;
    if (id && hit) {
      const boxPos = hit.placement ? hit.placement.position : hit.object.position;
      const boxScale = hit.placement ? hit.placement.scale : hit.object.scale;
      outlineBox.position.copy(boxPos);
      outlineBox.scale.copy(boxScale).addScalar(0.025);
      outlineBox.visible = true;
    } else {
      outlineBox.visible = false;
    }
  }

  function steerToward(targetAngle, dt, rate = 4.2) {
    const diff = Math.atan2(
      Math.sin(targetAngle - rig.rotation.y),
      Math.cos(targetAngle - rig.rotation.y),
    );
    const step = diff * Math.min(1, dt * rate);
    const nextYaw = rig.rotation.y + step;
    if (
      canStand(rig.position.x, rig.position.z, nextYaw, {
        withTrolley: trolleyAttached,
        doorsOpen: doorsHaveClearance,
      })
    ) {
      rig.rotation.y = nextYaw;
    }
  }

  function stepVelocity(currentV, targetV, dt) {
    const rate =
      Math.abs(targetV) > Math.abs(currentV)
        ? MOVEMENT_CONFIG.acceleration
        : MOVEMENT_CONFIG.deceleration;
    const diff = targetV - currentV;
    const maxStep = rate * dt;
    if (Math.abs(diff) <= maxStep) return targetV;
    return currentV + Math.sign(diff) * maxStep;
  }

  const perfTiming = {
    avgTickMs: 0,
    avgSimMs: 0,
    avgCamRayMs: 0,
    avgRenderMs: 0,
  };

  function tick(now) {
    const tickStart = performance.now();
    const dt = Math.min(0.045, (now - last) / 1000);
    last = now;
    input.update(dt);

    doorController.update(dt, rig.position);
    doorsHaveClearance = updateDoors(rig.position, dt);
    const doorNear = Math.hypot(rig.position.x - ex, rig.position.z - ez) < 3.1;
    if (doorNear !== doorsWereOpen) {
      doorsWereOpen = doorNear;
      if (doorNear) audio.playDoor();
    }

    let speedMag = 0;

    if (!paused && path.length) {
      const manual = input.movement();
      if (!laneSession && (Math.abs(manual.x) > 0.05 || Math.abs(manual.z) > 0.05)) {
        // Manual keyboard/touch movement immediately overrides automatic navigation
        path = [];
        shoppingListQueue = [];
        updateRouteArrows();
      } else {
        const target = path[0],
          d = target.clone().sub(rig.position),
          dist = d.length();
        if (dist < 0.08) {
          path.shift();
          updateRouteArrows();
          if (!path.length && shoppingListQueue.length) {
            const nextStop = shoppingListQueue.shift();
            if (nextStop) {
              ui.say(`Arrived near ${nextStop.name} (${shoppingListQueue.length} stops left)`);
              route(nextStop.approach);
            }
          }
        } else {
          const autoSpeed = trolleyAttached
            ? MOVEMENT_CONFIG.trolleySpeed
            : MOVEMENT_CONFIG.walkSpeed;
          const step = Math.min(dist, autoSpeed * dt);
          const moveDx = (d.x / dist) * step;
          const moveDz = (d.z / dist) * step;
          rig.position.x += moveDx;
          rig.position.z += moveDz;
          const targetYaw = Math.atan2(d.x, d.z);
          steerToward(targetYaw, dt, 8);
          input.setYaw(rig.rotation.y);
          speedMag = autoSpeed;
        }
      }
      velX = 0;
      velZ = 0;
    } else if (!paused && !job) {
      const { x, z } = input.movement();
      // Restrict lateral strafing when pushing a trolley
      const lat = trolleyAttached ? x * 0.35 : x;
      const forwardInput = -z;

      let maxSpeed = MOVEMENT_CONFIG.walkSpeed;
      if (trolleyAttached) {
        maxSpeed = input.fast
          ? Math.min(MOVEMENT_CONFIG.fastSpeed, 1.75)
          : MOVEMENT_CONFIG.trolleySpeed;
      } else if (input.fast) {
        maxSpeed = MOVEMENT_CONFIG.fastSpeed;
      }
      if (forwardInput < -0.1) {
        maxSpeed = Math.min(maxSpeed, MOVEMENT_CONFIG.backwardSpeed);
      }
      if (input.crouched) maxSpeed *= 0.65;

      const desiredWorld = v(-lat, 0, forwardInput)
        .applyAxisAngle(upAxis, input.yaw)
        .multiplyScalar(maxSpeed);

      velX = stepVelocity(velX, desiredWorld.x, dt);
      velZ = stepVelocity(velZ, desiredWorld.z, dt);
      speedMag = Math.hypot(velX, velZ);

      // Keep camera look direction independent from trolley steering when pushing
      if (trolleyAttached) {
        const steerTarget = Math.atan2(
          Math.sin(input.yaw - rig.rotation.y),
          Math.cos(input.yaw - rig.rotation.y),
        );
        const targetSwivel = Math.max(-0.42, Math.min(0.42, steerTarget * 0.65 - lat * 0.35));
        frontSteerAngle += (targetSwivel - frontSteerAngle) * Math.min(1, dt * 10);
        for (const sp of trolleySteerPivots) sp.rotation.y = frontSteerAngle;
        if (speedMag > 0.05) {
          const moveYaw = forwardInput >= -0.1 ? input.yaw : rig.rotation.y;
          steerToward(moveYaw, dt, 4.2);
        }
      } else {
        steerToward(input.yaw, dt, 16);
      }

      if (speedMag > 0.005) {
        const prevX = rig.position.x,
          prevZ = rig.position.z;
        moveWithSlide(rig.position, velX * dt, velZ * dt, rig.rotation.y, {
          withTrolley: trolleyAttached,
          doorsOpen: doorsHaveClearance,
        });
        const actualDist = Math.hypot(
          rig.position.x - prevX,
          rig.position.z - prevZ,
        );
        speedMag = actualDist / Math.max(dt, 0.001);
        if (actualDist < 1e-4) {
          velX *= 0.5;
          velZ *= 0.5;
        }
      }
    } else {
      velX = 0;
      velZ = 0;
    }

    const moving = speedMag > 0.08;
    if (moving) {
      walkTime += dt * (4.5 + speedMag * 2.4);
      updateLocation();
      if (trolleyAttached) {
        const wheelSpin = (speedMag * dt) / 0.06;
        for (const w of wheels) w.rotation.x += wheelSpin;
      }
    }
    audio.setMoving(moving && trolleyAttached && !paused);

    let reach = 0;
    const bend = input.crouched && !job ? 1 : 0;

    if (!paused && job && !path.length) {
      const t = targets[job.id];
      job.elapsed += dt;
      if (job.stage === "walk") {
        const targetYaw = Math.atan2(
          t.point.x - rig.position.x,
          t.point.z - rig.position.z,
        );
        steerToward(targetYaw, dt, 9);
        reach = Math.min(1, job.elapsed / 0.35);
        if (job.elapsed > 0.39) {
          job.start = takeStock(job.id);
          job.mesh = spawnPickupMesh(job.id, job.start);
          audio.playPickup();
          job.elapsed = 0;
          job.stage = "carry";
        }
      } else if (job.stage === "carry") {
        const f = Math.min(1, job.elapsed / 0.76),
          dest = cart.localToWorld(v(0, 1.37, 0));
        job.mesh.position.lerpVectors(job.start, dest, f);
        job.mesh.position.y += Math.sin(f * pi) * 0.36;
        reach = 1 - f;
        if (f === 1) {
          cart.attach(job.mesh);
          job.mesh.rotation.set(0, 0.48 * physical.length, 0);
          job.mesh.position.x = ((physical.length % 2) - 0.5) * 0.22;
          job.mesh.position.z =
            0.42 + ((Math.floor(physical.length / 2) % 3) - 1) * 0.13;
          job.vy = 0;
          job.stage = "drop";
          job.elapsed = 0;
        }
      } else {
        job.vy -= 9.81 * dt;
        job.mesh.position.y += job.vy * dt;
        const base =
          0.48 + Math.min(0.32, Math.floor(physical.length / 6) * 0.12);
        if (job.mesh.position.y <= base) {
          job.mesh.position.y = base;
          job.vy *= -0.21;
          if (Math.abs(job.vy) < 0.25) {
            physical.push({ id: job.id, mesh: job.mesh });
            ui.onCollect(job.id);
            job = null;
            ui.setBusy(false);
          }
        }
      }
    }

    advanceLane(dt);
    const headYawOffset = Math.atan2(
      Math.sin(input.yaw - rig.rotation.y),
      Math.cos(input.yaw - rig.rotation.y),
    );
    if (riggedCharacter) {
      let reachStage = null;
      let reachTargetWorld = null;
      if (job?.stage === "walk") {
        const pt = targets[job.id]?.point;
        reachStage = pt ? (pt.y > 1.35 ? "high" : pt.y < 0.55 ? "bend" : "middle") : "middle";
        reachTargetWorld = pt || null;
      } else if (job?.stage === "carry" || job?.stage === "drop") {
        reachStage = "place";
        reachTargetWorld = cart.localToWorld(v(0, 0.95, 0));
      }
      riggedCharacter.update({
        dt,
        speedMag,
        walkSpeed: MOVEMENT_CONFIG.walkSpeed,
        yawDelta: headYawOffset,
        pushing: trolleyAttached,
        reachStage,
        reachTargetWorld,
        bend,
        inspecting: paused && !!focused,
        cameraMode,
        trolleyHandles:
          trolleyHandleL && trolleyHandleR
            ? {
                left: trolleyHandleL.getWorldPosition(new T.Vector3()),
                right: trolleyHandleR.getWorldPosition(new T.Vector3()),
              }
            : null,
      });
    } else {
      shopper.updatePose({
        moving,
        walkTime,
        pitch: input.pitch,
        yawOffset: headYawOffset,
        reach,
        bend,
        pushing: trolleyAttached,
      });
    }

    if (!paused) {
      const targetHeight =
        input.crouched && !job
          ? MOVEMENT_CONFIG.crouchHeight
          : MOVEMENT_CONFIG.standingHeight;
      eyeHeight += (targetHeight - eyeHeight) * (1 - Math.exp(-12 * dt));
    }

    const camStart = performance.now();
    cameraUpdate(dt, speedMag / MOVEMENT_CONFIG.walkSpeed);
    const camMs = performance.now() - camStart;
    if(laneSession && laneSession.phase!=="walking"){
      const station=laneSession.counter.station;
      cam.position.copy(station.localToWorld(v(-2.05,1.85,1.55)));cam.lookAt(station.localToWorld(v(0,.95,-.05)));
    }
    if (refCamParam === "1") {
      cam.position.set(0.0, 1.65, 11.5);
      cam.lookAt(0.0, 1.45, -1.0);
      cam.updateMatrixWorld(true);
    }
    updateSpatialChunks(cam, focusedPlacementId);
    const renderStart = performance.now();
    if (lighting) lighting.render(scene, cam);
    else renderer.render(scene, cam);
    const renderMs = performance.now() - renderStart;
    const tickMs = performance.now() - tickStart;
    const simMs = Math.max(0, tickMs - camMs - renderMs);
    perfTiming.avgTickMs = perfTiming.avgTickMs ? perfTiming.avgTickMs * 0.9 + tickMs * 0.1 : tickMs;
    perfTiming.avgSimMs = perfTiming.avgSimMs ? perfTiming.avgSimMs * 0.9 + simMs * 0.1 : simMs;
    perfTiming.avgCamRayMs = perfTiming.avgCamRayMs ? perfTiming.avgCamRayMs * 0.9 + camMs * 0.1 : camMs;
    perfTiming.avgRenderMs = perfTiming.avgRenderMs ? perfTiming.avgRenderMs * 0.9 + renderMs * 0.1 : renderMs;
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);

  const api = {
    collect(id) {
      input.reset();
      collect(id);
    },
    visit(d) {
      shoppingListQueue = [];
      if (!job && destinations.has(d)) route(destinations.get(d));
    },
    visitProduct(id) {
      shoppingListQueue = [];
      const t = targets[id];
      if (!job && t) route(t.approach);
    },
    visitList(productIds) {
      if (job || !productIds?.length) return;
      const remaining = productIds
        .map((id) => ({ id, name: catalog.byId.get(id)?.name || id, approach: targets[id]?.approach }))
        .filter((s) => !!s.approach);
      if (!remaining.length) return;
      const ordered = [];
      let cur = rig.position.clone();
      while (remaining.length) {
        remaining.sort((a, b) => a.approach.distanceToSquared(cur) - b.approach.distanceToSquared(cur));
        const next = remaining.shift();
        ordered.push(next);
        cur = next.approach;
      }
      const first = ordered.shift();
      shoppingListQueue = ordered;
      route(first.approach);
      ui.say(`Navigating shopping list (${ordered.length + 1} stops)`);
    },
    getProductLocations() {
      const out = Object.create(null);
      for (const [id, t] of Object.entries(targets)) {
        out[id] = { rackId: t.rackId, slotName: t.slotName, departmentId: t.departmentId };
      }
      return out;
    },
    visitPoint(x, z) {
      if (!job) route(v(x, 0, z));
    },
    visitCheckout() {
      if (!job && checkouts.length) route(checkouts[0].point);
    },
    setCameraMode(mode) {
      cameraMode = mode === "tpp" ? "tpp" : "fpp";
      shopper.setCameraMode(cameraMode);
    },
    toggleTrolley() {
      if (job) return trolleyAttached;
      if (trolleyAttached) {
        scene.attach(cart);
        trolleyAttached = false;
        shopper.setPushing(false);
        ui.say("Trolley parked");
      } else {
        const handleWorld = cart.localToWorld(v(0, 0, -0.43));
        if (rig.position.distanceTo(handleWorld) <= 1.8) {
          rig.attach(cart);
          cart.position.set(0, 0, 0.43);
          cart.rotation.set(0, 0, 0);
          trolleyAttached = true;
          shopper.setPushing(true);
          ui.say("Trolley attached");
        } else {
          ui.say("Walk closer to your trolley to grab the handle");
        }
      }
      return trolleyAttached;
    },
    setHeadBob(enabled) {
      bobEnabled = !!enabled;
    },
    setSensitivity(val) {
      input.setSensitivity(val);
    },
    setJoystick(x, z) {
      input.setJoystick(x, z);
    },
    requestLock() {
      input.requestLock();
    },
    setQuality(q) {
      return lighting?.setQuality(q);
    },
    getProductDensity() {
      return getStoreProductDensity();
    },
    setProductDensity(preset) {
      const next = setStoreProductDensity(preset);
      focusedPlacementId = null;
      updateSpatialChunks(cam, null);
      return next;
    },
    setMuted(m) {
      audio.setMuted(m);
    },
    lanes:()=>checkouts.map((c,i)=>({id:c.id,name:"Counter "+(i+1)})),
    startLane,endLane,
    getFocusedId: () => focused,
    getMapSnapshot() {
      return {
        x: rig.position.x,
        z: rig.position.z,
        yaw: rig.rotation.y,
        back: storeBounds.minZ,
        bounds: storeBounds,
        entrance: { x: ex, z: ez },
        trolleyStation: trolleyStationPos,
        path: path.map((p) => ({ x: p.x, z: p.z })),
        departments: [...destinations.entries()].map(([id, vec]) => ({
          id,
          x: vec.x,
          z: vec.z,
        })),
        bays: blocks
          .filter((b) => b.w < 10 && b.d < 10)
          .map((b) => ({
            x: b.x,
            z: b.z,
            w: b.w,
            d: b.d,
          })),
        checkouts: checkouts.map((c) => ({ x: c.point.x, z: c.point.z })),
      };
    },
    pause(value) {
      paused = value;
      input.reset();
      if (value) input.releaseLock();
    },
    step: (key) => input.press(key),
    release: (key) => input.release(key),
    interact() {
      audio.unlock();
      if (focused && !job) collect(focused);
    },
    remove(id) {
      const i = physical.findIndex((p) => p.id === id);
      if (i >= 0) physical.splice(i, 1)[0].mesh.removeFromParent();
      restoreStock(id);
    },
    clear() {
      basketCleared=true;
      physical.splice(0).forEach((p) => p.mesh.removeFromParent());
    },
    getRenderDebug() {
      const base = lighting?.getDebugParams?.() ?? {
        exposure: renderer.toneMappingExposure,
        envIntensity: scene.environmentIntensity,
        ambientIntensity: 0.91,
        shadows: renderer.shadowMap.enabled,
      };
      return {
        ...base,
        calls: base.mainCalls ?? renderer.info.render.calls,
        triangles: base.mainTriangles ?? renderer.info.render.triangles,
        textures: renderer.info.memory.textures,
        geometries: renderer.info.memory.geometries,
        cpuTickMs: +perfTiming.avgTickMs.toFixed(2),
        cpuSimMs: +perfTiming.avgSimMs.toFixed(2),
        cpuCamRayMs: +perfTiming.avgCamRayMs.toFixed(2),
        cpuRenderMs: +perfTiming.avgRenderMs.toFixed(2),
        chunkStats: getChunkStats(),
        stockSummary: getStockSummary(),
        productDensity: getStoreProductDensity(),
        fallbacks: assets.getFallbacks(),
      };
    },
    setRenderDebug(params) {
      lighting?.setDebugParams?.(params);
      if (typeof params?.productDensity === "string") {
        api.setProductDensity(params.productDensity);
      }
      if (typeof params?.shelfDebug === "boolean" && shelfDebugGroup) {
        shelfDebugGroup.visible = params.shelfDebug;
      }
    },
    setShelfDebug(visible) {
      if (shelfDebugGroup) shelfDebugGroup.visible = !!visible;
      return !!shelfDebugGroup?.visible;
    },
    getSceneAudit() {
      cam.updateMatrixWorld(true);
      const frustum = new T.Frustum();
      const projScreen = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreen);
      const box = new T.Box3();
      const seenTextures = new Set();
      const seenGeometries = new Set();
      const seenTransparentMats = new Set();

      let totalSceneObjects = 0;
      let totalMeshes = 0;
      let instancedMeshCount = 0;
      let totalProductInstances = 0;
      let visibleMeshes = 0;
      let transparentMeshes = 0;
      let totalSceneTris = 0;
      let visibleSceneTris = 0;
      let shadowCasterMeshes = 0;
      let shadowCasterTris = 0;
      let hiddenMeshes = 0;
      let fixtureCount = 0;
      let fixtureMeshes = 0;
      let fixtureTris = 0;

      const isObjVisible = (obj) => {
        let cur = obj;
        while (cur) {
          if (!cur.visible) return false;
          cur = cur.parent;
        }
        return true;
      };

      const fixtureGroup = scene.getObjectByName("MarketLane_Fixtures");
      if (fixtureGroup) {
        fixtureCount = fixtureGroup.children.length;
        fixtureGroup.traverse((o) => {
          if (o.isMesh && o.geometry && isObjVisible(o)) {
            fixtureMeshes++;
            const g = o.geometry;
            const tri = g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
            fixtureTris += tri * (o.isInstancedMesh ? o.count : 1);
          }
        });
      }
      const fixtureChunkGroup = scene.getObjectByName("MarketLane_FixtureChunks");
      if (fixtureChunkGroup) {
        fixtureChunkGroup.traverse((o) => {
          if (o.isMesh && o.geometry && isObjVisible(o)) {
            fixtureMeshes++;
            const g = o.geometry;
            const tri = g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
            fixtureTris += tri * (o.isInstancedMesh ? o.count : 1);
          }
        });
      }

      scene.traverse((obj) => {
        totalSceneObjects++;
        if (!obj.isMesh || !obj.geometry) return;
        totalMeshes++;
        seenGeometries.add(obj.geometry.uuid);

        const g = obj.geometry;
        const baseTris = g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
        const count = obj.isInstancedMesh ? obj.count : 1;
        const tris = baseTris * count;

        if (obj.isInstancedMesh) {
          instancedMeshCount++;
          totalProductInstances += count;
        }

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        let hasTransparent = false;
        let matVisible = false;
        for (const m of mats) {
          if (!m) continue;
          if (m.visible !== false) matVisible = true;
          if (m.transparent) {
            hasTransparent = true;
            seenTransparentMats.add(m.uuid);
          }
          for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "lightMap", "emissiveMap"]) {
            if (m[k]?.isTexture) seenTextures.add(m[k]);
          }
        }

        const vis = isObjVisible(obj) && matVisible;
        if (hasTransparent && vis) transparentMeshes++;
        if (!vis) hiddenMeshes++;
        totalSceneTris += tris;
        if (obj.castShadow && vis) {
          shadowCasterMeshes++;
          shadowCasterTris += tris;
        }

        if (vis) {
          box.setFromObject(obj);
          if (frustum.intersectsBox(box)) {
            visibleMeshes++;
            visibleSceneTris += tris;
          }
        }
      });

      let estTextureBytes = 0;
      for (const tex of seenTextures) {
        const img = tex.image;
        const w = img?.width || img?.videoWidth || 0;
        const h = img?.height || img?.videoHeight || 0;
        if (w && h) estTextureBytes += w * h * 4 * 1.33; // RGBA8 + mipmaps estimate
      }

      const gl = renderer.getContext();
      const dbgInfo = gl.getExtension("WEBGL_debug_renderer_info");
      const size = new T.Vector2();
      renderer.getSize(size);

      return {
        hardware: {
          gpuVendor: dbgInfo ? gl.getParameter(dbgInfo.UNMASKED_VENDOR_WEBGL) : "unavailable",
          gpuRenderer: dbgInfo ? gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) : "unavailable",
          isWebGL2: renderer.capabilities.isWebGL2,
          maxTextureSize: renderer.capabilities.maxTextureSize,
          cores: navigator.hardwareConcurrency || null,
          deviceMemoryGB: navigator.deviceMemory || null,
          windowDpr: window.devicePixelRatio || 1,
          rendererDpr: renderer.getPixelRatio(),
          viewportCss: `${size.x}x${size.y}`,
          drawingBufferPx: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`,
        },
        scene: {
          totalSceneObjects,
          totalMeshes,
          hiddenMeshes,
          visibleMeshes,
          instancedMeshCount,
          totalProductInstances,
          fixtureCount,
          fixtureMeshes,
          fixtureTris: Math.round(fixtureTris),
          raycastHitProxies: hits.length,
          doorHitMeshes: doorController.doorHits.length,
          collisionBlocks: blocks.length,
          totalSceneTris: Math.round(totalSceneTris),
          visibleSceneTris: Math.round(visibleSceneTris),
          shadowCasterMeshes,
          shadowCasterTris: Math.round(shadowCasterTris),
          transparentMeshes,
          transparentMaterials: seenTransparentMats.size,
          uniqueGeometriesInScene: seenGeometries.size,
          rendererMemoryGeometries: renderer.info.memory.geometries,
          rendererMemoryTextures: renderer.info.memory.textures,
          sceneTexturesFound: seenTextures.size,
          estTextureMemoryMB: +(estTextureBytes / (1024 * 1024)).toFixed(2),
        },
      };
    },
    getAssetTelemetry() {
      cam.updateMatrixWorld(true);
      const frustum = new T.Frustum();
      const projScreen = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreen);
      const box = new T.Box3();

      const isObjVisible = (obj) => {
        let cur = obj;
        while (cur) {
          if (!cur.visible) return false;
          cur = cur.parent;
        }
        return true;
      };

      const findAssetMeta = (obj) => {
        let cur = obj;
        while (cur) {
          if (cur.userData?.assetUrl) {
            return {
              url: cur.userData.assetUrl,
              category: cur.userData.assetCategory || "other",
              rootUuid: cur.uuid,
            };
          }
          cur = cur.parent;
        }
        return {
          url: `procedural:${obj.name || "unnamed"}`,
          category: "procedural",
          rootUuid: obj.uuid,
        };
      };

      const byAsset = new Map();
      let totalVisibleTris = 0;
      let totalFrustumTris = 0;
      let totalEstDrawCalls = 0;
      let totalFrustumDrawCalls = 0;
      let instancedBatchCount = 0;
      let raycastProxyCount = 0;
      let contactShadowCount = 0;

      scene.traverse((obj) => {
        totalSceneObjects++;
        if (!obj.isMesh || !obj.geometry) return;
        const meta = findAssetMeta(obj);
        if (meta.url === "procedural:productRaycastProxy") raycastProxyCount++;
        if (meta.url === "procedural:contactShadow") contactShadowCount++;

        let entry = byAsset.get(meta.url);
        if (!entry) {
          entry = {
            filename: meta.url,
            category: meta.category,
            roots: new Set(),
            firstRootUuid: null,
            firstRootMeshCount: 0,
            firstRootVerts: 0,
            firstRootTris: 0,
            materials: new Set(),
            totalSubmeshes: 0,
            visibleSubmeshes: 0,
            hiddenSubmeshes: 0,
            instancedBatches: 0,
            runtimeInstances: 0,
            totalTriangles: 0,
            estDrawCalls: 0,
            frustumTriangles: 0,
            frustumDrawCalls: 0,
            frustumCulledEnabled: 0,
            castShadowCount: 0,
          };
          byAsset.set(meta.url, entry);
        }

        if (!entry.firstRootUuid) entry.firstRootUuid = meta.rootUuid;
        entry.roots.add(meta.rootUuid);

        const g = obj.geometry;
        const verts = g.attributes.position?.count || 0;
        const baseTris = g.index ? Math.floor(g.index.count / 3) : Math.floor(verts / 3);
        const count = obj.isInstancedMesh ? obj.count : 1;

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        let matVisible = false;
        for (const m of mats) {
          if (!m) continue;
          entry.materials.add(m.name || m.uuid);
          if (m.visible !== false) matVisible = true;
        }

        const vis = isObjVisible(obj) && matVisible;
        entry.totalSubmeshes++;
        if (vis) entry.visibleSubmeshes++;
        else entry.hiddenSubmeshes++;

        if (obj.frustumCulled) entry.frustumCulledEnabled++;
        if (obj.castShadow && vis) entry.castShadowCount++;

        if (meta.rootUuid === entry.firstRootUuid) {
          entry.firstRootMeshCount++;
          entry.firstRootVerts += verts;
          entry.firstRootTris += baseTris;
        }

        if (obj.isInstancedMesh) {
          entry.instancedBatches++;
          instancedBatchCount++;
          // For product InstancedMeshes, count instances from the first submesh of each product batch
          if (!entry.productBatchKeys) entry.productBatchKeys = new Set();
          const pKey = obj.userData.productId || obj.uuid;
          if (!entry.productBatchKeys.has(pKey)) {
            entry.productBatchKeys.add(pKey);
            entry.runtimeInstances += count;
          }
        }

        if (vis) {
          const tris = baseTris * count;
          entry.totalTriangles += tris;
          entry.estDrawCalls += 1;
          totalVisibleTris += tris;
          totalEstDrawCalls += 1;

          let inFrustum = true;
          if (obj.frustumCulled) {
            box.setFromObject(obj);
            inFrustum = frustum.intersectsBox(box);
          }
          if (inFrustum) {
            entry.frustumTriangles += tris;
            entry.frustumDrawCalls += 1;
            totalFrustumTris += tris;
            totalFrustumDrawCalls += 1;
          }
        }
      });

      const assetsList = [...byAsset.values()].map((e) => {
        const instances = e.instancedBatches > 0 ? e.runtimeInstances : e.roots.size;
        return {
          filename: e.filename,
          category: e.category,
          meshCount: e.firstRootMeshCount,
          materialCount: e.materials.size,
          vertexCount: e.firstRootVerts,
          triangleCount: e.firstRootTris,
          runtimeInstances: instances,
          totalTriangles: Math.round(e.totalTriangles),
          estDrawCalls: e.estDrawCalls,
          frustumTriangles: Math.round(e.frustumTriangles),
          frustumDrawCalls: e.frustumDrawCalls,
          visibilityConfig: {
            visibleSubmeshes: e.visibleSubmeshes,
            hiddenSubmeshes: e.hiddenSubmeshes,
            frustumCulled: `${e.frustumCulledEnabled}/${e.totalSubmeshes}`,
            instancedBatches: e.instancedBatches,
            castShadow: e.castShadowCount,
          },
        };
      });

      assetsList.sort((a, b) => b.totalTriangles - a.totalTriangles || b.estDrawCalls - a.estDrawCalls);

      return {
        summary: {
          uniqueAssets: assetsList.length,
          totalVisibleTris: Math.round(totalVisibleTris),
          totalFrustumTris: Math.round(totalFrustumTris),
          totalEstDrawCalls,
          totalFrustumDrawCalls,
          instancedBatchCount,
          raycastProxyCount,
          contactShadowCount,
        },
        top20: assetsList.slice(0, 20),
        allAssets: assetsList,
      };
    },
    dispose() {
      endLane();posTexture.dispose();
      cancelAnimationFrame(frame);
      ro.disconnect();
      input.dispose();
      audio.dispose();
      lighting?.dispose();
      assets.dispose();
      renderer.dispose();
      canvas.remove();
      if (import.meta.env?.DEV && window.__MARKET_API__ === api) {
        delete window.__MARKET_API__;
      }
    },
  };
  if (import.meta.env?.DEV) {
    window.__MARKET_API__ = api;
  }
  return api;
}
