import { contactShadow, getContactShadowMaterial } from "../../engine/surfaceFinish.js";
import * as T from "three";
import { tuneSupermarketMaterials, loadBakedMaps } from "../../engine/lightingManager.js";
import {
  PRODUCT_BOX_TRIANGLES,
  buildProductTextureAtlas,
  computeAspectBoxDimensions,
  createInstancedProductBoxMaterial,
  createSharedProductBoxGeometry,
  toPackagingSideColor,
} from "../products/productBox.js";
import { allocateRacksToCategories } from "./storeLayoutAllocator.js";
import { buildDynamicStoreSignage, buildShelfPriceLabels, createTextSignTexture } from "./dynamicSignage.js";
import { buildStoreEnvironmentalDetails } from "./storeDetails.js";
import { buildMerchandisingCollections } from "../../services/merchandising.service.js";
import { allocatePromotionalPlacements, buildPromotionalSignage } from "./promotionalRackManager.js";
import { createDigitalDisplayBoards } from "./digitalDisplays.js";
import { buildExteriorProps } from "./exteriorProps.js";
import { buildNeighborhoodBackground } from "./neighborhoodBackground.js";
import { createStoreSurroundings } from "./surroundings.js";
import {
  computeStockingGrid,
  PRODUCT_DENSITY_PRESETS,
  DEFAULT_PRODUCT_DENSITY,
  normalizeProductDensity,
} from "./shelfPlacementSpec.js";

export const SPATIAL_CHUNK_CONFIG = {
  chunkSize: 5.0,
  fixtureChunkSize: 10.0,
  lod0Dist: 1.5,
  lod0ScreenEnter: 0.16,
  lod0ScreenExit: 0.12,
  lod1Dist: 9.0,
  hysteresis: 0.6,
};

const TROLLEY_SCALE = 0.9;

const ANIMATED_FIXTURE_PREFIXES = [
  "DairyFridge_Door_",
  "Freezer_Lid_",
  "BakeryCounter_Door_",
];

export function isAnimatedOrInteractiveFixtureNode(obj) {
  const n = obj?.name || "";
  if (ANIMATED_FIXTURE_PREFIXES.some((p) => n.startsWith(p))) return true;
  if (/Conveyor|Wheel|Steer/i.test(n)) return true;
  return false;
}

/**
 * Loads the Blender-exported Market Lane architectural shell, dynamic fixture
 * layout from /models/layout.json, InstancedMesh product stock, and interactive trolley.
 * Supports incremental department loading (e.g. GROCERIES first, then remaining).
 */
export async function loadBlenderStore({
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
  doorController = null,
  departmentsFilter = null,
  productDensity = DEFAULT_PRODUCT_DENSITY,
  layoutUrl = "/models/layout-express.json",
  storeSettings = null,
  categoryTree = null,
  onProgress,
  onShellReady,
  onTrolleyLoaded,
}) {
  const warnings = [];
  const report = (progress, stage, error = "") => {
    onProgress?.({ progress, stage, warnings: [...warnings], error });
  };

  report(5, "Loading layout manifest & architectural shell...");

  const [layoutData] = await Promise.all([
    assets.loadJSON(layoutUrl),
  ]);

  if (!layoutData?.objects?.length) {
    const msg = `Missing or invalid ${layoutUrl}`;
    report(100, "Failed to load layout", msg);
    return { error: msg };
  }

  const isExpressStore = Boolean(layoutData.dimensions?.width && layoutData.dimensions.width <= 15);
  const bakedMaps = await loadBakedMaps(
    assets,
    isExpressStore ? "/assets/lightmaps/lightmap-manifest-express.json" : "/assets/lightmaps/lightmap-manifest.json",
  );

  // 1. Load 40m x 50m Architectural Shell
  const shellUrl = layoutData.shellAssetUrl || assets.manifest.architecture.shell.url;
  const shell = await assets.cloneCachedGLB(shellUrl);
  if (!shell) {
    const detail = assets.getLoadError?.(shellUrl);
    const msg = `Failed to load architectural shell GLB: ${shellUrl}${detail ? ` — ${detail}` : ""}`;
    report(100, "Failed to load shell", msg);
    return { error: msg };
  }

  shell.name = "MarketLane_Shell";
  shell.userData.assetUrl = shellUrl;
  shell.userData.assetCategory = "architecture";
  tuneSupermarketMaterials(shell, bakedMaps);
  set.add(shell);
  shell.updateMatrixWorld(true);

  // Load modular exterior surroundings (road, parking, footpath, bollards, trolley bay)
  const extUrl = "/models/architecture/market-lane-exterior.glb";
  const extGltf = await assets.tryLoadGLB(extUrl);
  if (extGltf?.scene) {
    const ext = extGltf.scene.clone(true);
    ext.name = "MarketLane_Exterior";
    ext.userData.assetUrl = extUrl;
    ext.userData.assetCategory = "architecture";
    ext.traverse((o) => {
      if (o.isMesh) {
        o.receiveShadow = true;
        o.castShadow = /Bollard|Corral/i.test(o.name);
      }
    });
    tuneSupermarketMaterials(ext, bakedMaps);
    set.add(ext);
    buildExteriorProps(set);
  }
  const neighborhood = buildNeighborhoodBackground(set);

  let doorLeft = null;
  let doorRight = null;
  let doorLeftClosedX = -0.75;
  let doorRightClosedX = 0.75;
  let entrancePos = new T.Vector3(0, 0, 24.87);
  let playerSpawnPos = new T.Vector3(0, 0, 31.5);

  const boxTmp = new T.Box3();
  const sizeTmp = new T.Vector3();
  const centerTmp = new T.Vector3();

  shell.traverse((obj) => {
    if (obj.name === "Entrance_Door_Left") {
      doorLeft = obj;
      doorLeftClosedX = obj.position.x;
    } else if (obj.name === "Entrance_Door_Right") {
      doorRight = obj;
      doorRightClosedX = obj.position.x;
    } else if (obj.name === "Entrance_Navigation_Point" || obj.name === "Entrance_Trigger") {
      obj.getWorldPosition(entrancePos);
      obj.visible = false;
    } else if (obj.name === "Player_Spawn") {
      obj.getWorldPosition(playerSpawnPos);
      obj.visible = false;
    } else if (storeSettings?.storeName && (obj.name === "Sign_MarketLane_Text" || obj.name === "Sign_Express_Text")) {
      obj.visible = false;
    } else if (isExpressStore && (obj.name === "Entrance_Floor_Mat" || obj.name === "Entrance_Mat_Trim")) {
      obj.visible = false;
    } else if (obj.name.startsWith("COL_") && obj.isMesh) {
      obj.visible = false;
      boxTmp.setFromObject(obj);
      // Overhead lintels clear the shopper and trolley. Project only body-height obstacles onto the navigation plane.
      if(boxTmp.min.y>2.1 || boxTmp.max.y<.05)return;
      boxTmp.getSize(sizeTmp);
      boxTmp.getCenter(centerTmp);
      solid(centerTmp.x, centerTmp.z, sizeTmp.x, sizeTmp.z);
    }
  });

  if (rig) {
    rig.position.set(playerSpawnPos.x, 0, playerSpawnPos.z);
  }

  if (isExpressStore) set.add(createStoreSurroundings({ entrance: entrancePos }));

  const doorOpenDelta = isExpressStore ? 1.15 : 1.35;
  let doorOpenAmount = 0;
  if (doorController && doorLeft && doorRight) {
    doorController.registerDoor({
      id: "Entrance_Door_Left",
      groupId: "ENTRANCE",
      mesh: doorLeft,
      mode: "slide",
      axis: "x",
      openDelta: -doorOpenDelta,
      openSpeed: 6.5,
      closeSpeed: 4.5,
      autoProximity: 3.4,
    });
    doorController.registerDoor({
      id: "Entrance_Door_Right",
      groupId: "ENTRANCE",
      mesh: doorRight,
      mode: "slide",
      axis: "x",
      openDelta: doorOpenDelta,
      openSpeed: 6.5,
      closeSpeed: 4.5,
      autoProximity: 3.4,
    });
  }

  function updateDoors(pos, dt) {
    if (doorController && doorLeft && doorRight) {
      return doorController.isGroupAccessible("ENTRANCE");
    }
    const dist = Math.hypot(pos.x - entrancePos.x, pos.z - entrancePos.z);
    const targetOpen = dist < 3.4 ? 1 : 0;
    doorOpenAmount += (targetOpen - doorOpenAmount) * Math.min(1, dt * 6.5);
    if (doorLeft) doorLeft.position.x = doorLeftClosedX - doorOpenAmount * doorOpenDelta;
    if (doorRight) doorRight.position.x = doorRightClosedX + doorOpenAmount * doorOpenDelta;
    return doorOpenAmount > 0.75;
  }

  const trolleyStation = layoutData.trolleyStation || { x: 6.9, z: 26.75 };

  onShellReady?.({
    ex: entrancePos.x,
    ez: entrancePos.z,
    updateDoors,
    playerSpawnPos,
    dimensions: layoutData.dimensions || { width: 40, depth: 50, height: 5 },
    trolleyStation,
    isExpressStore,
  });

  // 2. Filter & Incrementally Load Department Fixtures (GROCERIES first, then rest)
  const targetObjects = departmentsFilter
    ? layoutData.objects.filter((o) => departmentsFilter.includes(o.departmentId))
    : layoutData.objects;

  const groceryFirst = targetObjects.filter((o) => o.departmentId === "GROCERIES");
  const remainingObjs = targetObjects.filter((o) => o.departmentId !== "GROCERIES");
  const orderedBatches = [
    ...(groceryFirst.length
      ? [{ label: "Loading Groceries department fixtures...", items: groceryFirst, pct: 35 }]
      : []),
    ...(remainingObjs.length
      ? [{ label: "Loading remaining department fixtures...", items: remainingObjs, pct: 65 }]
      : []),
  ];

  const deptSlots = Object.create(null);
  const deptCenters = new Map();
  const fixtureGroup = new T.Group();
  fixtureGroup.name = "MarketLane_Fixtures";
  set.add(fixtureGroup);

  const fixtureChunkRoot = new T.Group();
  fixtureChunkRoot.name = "MarketLane_FixtureChunks";
  set.add(fixtureChunkRoot);
  const fixtureChunks = new Map();
  const fixtureChunkList = [];
  const fixtureBatches = new Map();
  const fixtureStats = {
    totalFixtures: 0,
    instancedFixtures: 0,
    uninstancedFixtures: 0,
    originalStaticMeshes: 0,
    instancedBatches: 0,
    gondolaOriginalMeshes: 0,
    gondolaInstancedBatches: 0,
    interactivePreservedMeshes: 0,
    fixtureChunks: 0,
  };

  function getOrCreateFixtureChunk(cx, cz) {
    const key = `${cx},${cz}`;
    let chunk = fixtureChunks.get(key);
    if (!chunk) {
      const group = new T.Group();
      group.name = `FixtureChunk_${cx}_${cz}`;
      fixtureChunkRoot.add(group);
      chunk = {
        key,
        cx,
        cz,
        group,
        boundingBox: new T.Box3(),
        boundingSphere: new T.Sphere(),
        visibleInFrustum: true,
      };
      fixtureChunks.set(key, chunk);
      fixtureChunkList.push(chunk);
    }
    return chunk;
  }

  function collectStaticFixtureMeshes(root, fixtureUrl, itemPos) {
    const fcs = SPATIAL_CHUNK_CONFIG.fixtureChunkSize;
    const cx = Math.floor(itemPos[0] / fcs);
    const cz = Math.floor(itemPos[2] / fcs);
    const chunkKey = `${cx},${cz}`;
    const isGondola = fixtureUrl.includes("gondola-double");

    const visit = (obj) => {
      if (isAnimatedOrInteractiveFixtureNode(obj)) {
        obj.traverse((ch) => {
          if (ch.isMesh && ch.visible) fixtureStats.interactivePreservedMeshes++;
        });
        return;
      }
      if (obj.isMesh && obj.visible && obj.geometry && obj.material) {
        const matKey = Array.isArray(obj.material)
          ? obj.material.map((m) => m.uuid).join(",")
          : obj.material.uuid;
        const csFlag = obj.castShadow ? 1 : 0;
        const rsFlag = obj.receiveShadow ? 1 : 0;
        const batchKey = `${fixtureUrl}|${chunkKey}|${obj.geometry.uuid}|${matKey}|cs:${csFlag}|rs:${rsFlag}`;

        let batch = fixtureBatches.get(batchKey);
        if (!batch) {
          batch = {
            assetUrl: fixtureUrl,
            cx,
            cz,
            chunkKey,
            geometry: obj.geometry,
            material: obj.material,
            castShadow: !!obj.castShadow,
            receiveShadow: !!obj.receiveShadow,
            isGondola,
            matrices: [],
          };
          fixtureBatches.set(batchKey, batch);
        }
        batch.matrices.push(obj.matrixWorld.clone());
        fixtureStats.originalStaticMeshes++;
        if (isGondola) fixtureStats.gondolaOriginalMeshes++;

        // Hide original static mesh so no duplicate geometry renders
        obj.visible = false;
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.userData.instancedReplaced = true;
      }
      for (let i = 0; i < obj.children.length; i++) {
        visit(obj.children[i]);
      }
    };

    visit(root);
  }

  for (const batch of orderedBatches) {
    report(batch.pct, batch.label);
    const uniqueAssets = [...new Set(batch.items.map((f) => f.assetUrl))];
    await Promise.all(
      uniqueAssets.map(async (url) => {
        const loaded = await assets.tryLoadGLB(url);
        if (!loaded) {
          const detail = assets.getLoadError?.(url);
          warnings.push(`Missing or invalid fixture GLB: ${url}${detail ? ` (${detail})` : ""}`);
        }
      }),
    );

    for (const item of batch.items) {
      const fixtureUrl = item.assetUrl;
      const inst = await assets.cloneCachedGLB(fixtureUrl);
      if (!inst) continue;

      inst.name = item.objectId;
      inst.userData.assetUrl = fixtureUrl;
      inst.userData.assetCategory = "fixture";
      tuneSupermarketMaterials(inst);
      // Selective shadow casting: only major structural fixture meshes cast dynamic shadows;
      // small shelves, brackets, and price strips rely on baked/contact shadows.
      inst.traverse((ch) => {
        if (!ch.isMesh) return;
        const n = ch.name || "";
        const isMajor = /Frame|Cabinet|Body|EndPanels|WoodBox|Tub|Base/i.test(n);
        if (!isMajor) ch.castShadow = false;
      });
      inst.position.set(...item.position);
      inst.rotation.set(...item.rotation);
      if (item.scale) inst.scale.set(...item.scale);
      fixtureGroup.add(inst);
      inst.updateMatrixWorld(true);

      // Register fixture collision bounds
      const [bw, , bd] = item.collisionBounds.size;
      const [cx, , cz] = item.collisionBounds.center;
      solid(cx, cz, bw, bd);
      contactShadow(set,cx,.012,cz,bw+.76,bd+.76);

      if (!deptCenters.has(item.departmentId)) {
        deptCenters.set(
          item.departmentId,
          new T.Vector3(item.position[0], 0, item.position[2] + (bd / 2 + 1.1)),
        );
      }
      if (item.departmentId === "CHECKOUT") {
        checkouts.push({
          id:item.objectId, station:inst, point:inst.localToWorld(new T.Vector3(-1.35,0,.45)),
        });
      }

      // Register interactive doors/lids & internal fridge lighting
      const doorGroupId = doorController?.registerFixtureDoors(
        inst,
        item.objectId,
        item.departmentId,
        scene,
      );

      // Collect product placement anchors from instanced fixture
      const fixtureForward = new T.Vector3(0, 0, 1).applyQuaternion(inst.quaternion);
      fixtureForward.y = 0;
      if (fixtureForward.lengthSq() > 1e-6) fixtureForward.normalize();
      const isDoubleGondola = fixtureUrl.includes("gondola-double");
      const flipY180 = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);

      inst.traverse((ch) => {
        if (ch.name.startsWith("Slot_")) {
          ch.visible = false;
          const wPos = new T.Vector3();
          const wQuat = new T.Quaternion();
          ch.getWorldPosition(wPos);
          ch.getWorldQuaternion(wQuat);

          const slotFwd = new T.Vector3(0, 0, 1).applyQuaternion(wQuat);
          slotFwd.y = 0;
          if (isDoubleGondola) {
            const outward = new T.Vector3(wPos.x - inst.position.x, 0, wPos.z - inst.position.z);
            if (outward.lengthSq() > 1e-6 && slotFwd.dot(outward) < 0) {
              wQuat.multiply(flipY180);
            }
          } else if (fixtureForward.lengthSq() > 1e-6 && slotFwd.dot(fixtureForward) < 0) {
            wQuat.multiply(flipY180);
          }

          (deptSlots[item.departmentId] ??= []).push({
            pos: wPos,
            quat: wQuat,
            doorGroupId,
            rackId: item.objectId,
            slotName: ch.name,
            fixtureAssetUrl: fixtureUrl,
            departmentId: item.departmentId,
          });
        }
      });

      // Batch compatible static fixture primitives into spatially chunked InstancedMeshes
      fixtureStats.totalFixtures++;
      if (item.departmentId === "CHECKOUT") {
        fixtureStats.uninstancedFixtures++;
        inst.traverse((ch) => {
          if (ch.isMesh && ch.visible) fixtureStats.interactivePreservedMeshes++;
        });
      } else {
        fixtureStats.instancedFixtures++;
        collectStaticFixtureMeshes(inst, fixtureUrl, item.position);
      }
    }
  }

  // Finalize static fixture InstancedMesh batches by spatial chunk
  for (const batch of fixtureBatches.values()) {
    const chunk = getOrCreateFixtureChunk(batch.cx, batch.cz);
    const im = new T.InstancedMesh(batch.geometry, batch.material, batch.matrices.length);
    im.userData.assetUrl = batch.assetUrl;
    im.userData.assetCategory = "fixture";
    im.userData.fixtureBatch = true;
    im.castShadow = batch.castShadow;
    im.receiveShadow = batch.receiveShadow;
    im.frustumCulled = true;
    for (let i = 0; i < batch.matrices.length; i++) {
      im.setMatrixAt(i, batch.matrices[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingBox();
    im.computeBoundingSphere();
    chunk.group.add(im);
    if (im.boundingBox && !im.boundingBox.isEmpty()) {
      chunk.boundingBox.union(im.boundingBox);
    }
    fixtureStats.instancedBatches++;
    if (batch.isGondola) fixtureStats.gondolaInstancedBatches++;
  }
  for (const chunk of fixtureChunkList) {
    if (!chunk.boundingBox.isEmpty()) {
      chunk.boundingBox.getBoundingSphere(chunk.boundingSphere);
    }
  }
  fixtureStats.fixtureChunks = fixtureChunkList.length;

  const rackAllocation = Array.isArray(categoryTree) && categoryTree.length > 0
    ? allocateRacksToCategories(categoryTree, layoutData.objects)
    : null;
  if (rackAllocation?.rackAssignments?.size) {
    const remappedSlots = Object.create(null);
    for (const [origDeptId, slots] of Object.entries(deptSlots)) {
      for (const s of slots) {
        const assigned = rackAllocation.rackAssignments.get(s.rackId);
        const targetDeptId = assigned ? assigned.departmentId : origDeptId;
        (remappedSlots[targetDeptId] ??= []).push({
          ...s,
          departmentId: targetDeptId,
          sectionId: assigned?.sectionId || targetDeptId,
        });
      }
    }
    for (const k of Object.keys(deptSlots)) delete deptSlots[k];
    Object.assign(deptSlots, remappedSlots);

    deptCenters.clear();
    for (const assigned of rackAllocation.rackAssignments.values()) {
      if (!deptCenters.has(assigned.departmentId) && Array.isArray(assigned.position)) {
        deptCenters.set(
          assigned.departmentId,
          new T.Vector3(assigned.position[0], 0, assigned.position[2] + 1.4),
        );
      }
    }
  }

  // 3. Populate Products via Spatially Chunked InstancedMesh (5m x 5m chunks, LOD0/LOD1/LOD2) + Raycast Proxies
  report(78, "Populating spatially chunked instanced products...");
  const allSlotRecords = [];
  const allBoundRecords = [];
  const spatialChunks = new Map();
  const chunkList = [];
  const ZERO_MATRIX = new T.Matrix4().makeScale(0, 0, 0);
  const chunkFrustum = new T.Frustum();
  const chunkProjScreen = new T.Matrix4();
  const chunkGroupRoot = new T.Group();
  chunkGroupRoot.name = "MarketLane_ProductChunks";
  set.add(chunkGroupRoot);

  function getOrCreateChunk(cx, cz) {
    const key = `${cx},${cz}`;
    let chunk = spatialChunks.get(key);
    if (!chunk) {
      const cs = SPATIAL_CHUNK_CONFIG.chunkSize;
      const group = new T.Group();
      group.name = `ProductChunk_${cx}_${cz}`;
      chunkGroupRoot.add(group);
      chunk = {
        key,
        cx,
        cz,
        center: new T.Vector3((cx + 0.5) * cs, 1.2, (cz + 0.5) * cs),
        group,
        boundingBox: new T.Box3(),
        boundingSphere: new T.Sphere(),
        batches: [],
        currentLod: 2,
        visibleInFrustum: true,
        totalInstances: 0,
        activeInstances: 0,
        lod0Count: 0,
      };
      spatialChunks.set(key, chunk);
      chunkList.push(chunk);
    }
    return chunk;
  }

  const virtualReserve = Object.create(null);
  const physicalStockByProduct = Object.create(null);
  const initialStockSummary = {
    logicalStockCount: 0,
    physicalStockCount: 0,
    virtualReserveCount: 0,
  };

  function consumeReserve(prodId) {
    if ((virtualReserve[prodId] || 0) > 0) {
      virtualReserve[prodId] -= 1;
      return true;
    }
    return false;
  }

  function returnReserve(prodId) {
    virtualReserve[prodId] = (virtualReserve[prodId] || 0) + 1;
  }

  function getStockSummary() {
    let physicalStockCount = 0;
    let virtualReserveCount = 0;
    for (const v of Object.values(physicalStockByProduct)) physicalStockCount += v;
    for (const v of Object.values(virtualReserve)) virtualReserveCount += v;
    return {
      logicalStockCount: physicalStockCount + virtualReserveCount,
      physicalStockCount,
      virtualReserveCount,
      initialLogicalStockCount: initialStockSummary.logicalStockCount,
      initialPhysicalStockCount: initialStockSummary.physicalStockCount,
      initialVirtualReserveCount: initialStockSummary.virtualReserveCount,
    };
  }

  function setPlacementLod0(target, enableLod0) {
    if (!target?.batch || target.instanceIndex === undefined) return;
    if (!!target.inLod0 === !!enableLod0) return;
    const { batch, instanceIndex, matrix, chunk, taken } = target;
    target.inLod0 = !!enableLod0;
    const delta = enableLod0 ? 1 : -1;
    batch.lod0Count = Math.max(0, (batch.lod0Count || 0) + delta);
    if (chunk) chunk.lod0Count = Math.max(0, (chunk.lod0Count || 0) + delta);

    const lod0Mat = enableLod0 && !taken ? matrix : ZERO_MATRIX;
    const baseMat = !enableLod0 && !taken ? matrix : ZERO_MATRIX;
    for (const im of batch.lod0) {
      im.setMatrixAt(instanceIndex, lod0Mat);
      im.instanceMatrix.needsUpdate = true;
      im.visible = batch.lod0Count > 0;
    }
    for (const imList of [batch.lod1, batch.lod2]) {
      for (const im of imList) {
        im.setMatrixAt(instanceIndex, baseMat);
        im.instanceMatrix.needsUpdate = true;
      }
    }
  }

  function setProductInstanceTaken(placement, taken) {
    const target = placement?.userData || placement;
    const { batch, chunk, id } = target;
    if (!batch || target.instanceIndex === undefined) return;
    if (!!target.taken === !!taken) return;
    if (taken && target.inLod0) {
      setPlacementLod0(target, false);
    }

    target.taken = !!taken;

    if (taken) {
      const idx = target.instanceIndex;
      const lastIdx = batch.activeInstances - 1;
      if (idx < lastIdx) {
        const swapped = batch.placements[lastIdx];
        batch.placements[idx] = swapped;
        batch.placements[lastIdx] = target;
        swapped.instanceIndex = idx;
        target.instanceIndex = lastIdx;
        const swappedBaseMat = swapped.inLod0 ? ZERO_MATRIX : swapped.matrix;
        for (const imList of [batch.lod1, batch.lod2]) {
          for (const im of imList) {
            im.setMatrixAt(idx, swappedBaseMat);
          }
        }
        if (batch.uvAttr && swapped.uvRect && target.uvRect) {
          const uArr = batch.uvAttr.array;
          for (let k = 0; k < 4; k++) {
            const tmp = uArr[idx * 4 + k];
            uArr[idx * 4 + k] = uArr[lastIdx * 4 + k];
            uArr[lastIdx * 4 + k] = tmp;
          }
          batch.uvAttr.needsUpdate = true;
        }
        if (batch.colorAttr && swapped.sideColor && target.sideColor) {
          const cArr = batch.colorAttr.array;
          for (let k = 0; k < 3; k++) {
            const tmp = cArr[idx * 3 + k];
            cArr[idx * 3 + k] = cArr[lastIdx * 3 + k];
            cArr[lastIdx * 3 + k] = tmp;
          }
          batch.colorAttr.needsUpdate = true;
        }
        if (swapped.inLod0) {
          for (const im of batch.lod0) {
            im.setMatrixAt(idx, swapped.matrix);
            im.setMatrixAt(lastIdx, ZERO_MATRIX);
            im.instanceMatrix.needsUpdate = true;
          }
        }
      }
      batch.activeInstances = Math.max(0, batch.activeInstances - 1);
      if (chunk) chunk.activeInstances = Math.max(0, chunk.activeInstances - 1);
      for (const imList of [batch.lod1, batch.lod2]) {
        for (const im of imList) {
          im.count = batch.activeInstances;
          im.instanceMatrix.needsUpdate = true;
          if (batch.activeInstances === 0) im.visible = false;
        }
      }
    } else {
      const insertIdx = batch.activeInstances;
      const idx = target.instanceIndex;
      if (idx !== insertIdx) {
        const other = batch.placements[insertIdx];
        batch.placements[insertIdx] = target;
        batch.placements[idx] = other;
        target.instanceIndex = insertIdx;
        other.instanceIndex = idx;
        if (batch.uvAttr) {
          const uArr = batch.uvAttr.array;
          for (let k = 0; k < 4; k++) {
            const tmp = uArr[insertIdx * 4 + k];
            uArr[insertIdx * 4 + k] = uArr[idx * 4 + k];
            uArr[idx * 4 + k] = tmp;
          }
          batch.uvAttr.needsUpdate = true;
        }
        if (batch.colorAttr) {
          const cArr = batch.colorAttr.array;
          for (let k = 0; k < 3; k++) {
            const tmp = cArr[insertIdx * 3 + k];
            cArr[insertIdx * 3 + k] = cArr[idx * 3 + k];
            cArr[idx * 3 + k] = tmp;
          }
          batch.colorAttr.needsUpdate = true;
        }
      }
      batch.activeInstances += 1;
      if (chunk) chunk.activeInstances += 1;
      for (const im of batch.lod0) {
        im.setMatrixAt(insertIdx, ZERO_MATRIX);
        im.instanceMatrix.needsUpdate = true;
      }
      const show1 = chunk ? (chunk.currentLod === 1 || !batch.lod2.length) && batch.lod1.length > 0 : true;
      const show2 = chunk ? chunk.currentLod === 2 && batch.lod2.length > 0 : true;
      for (const im of batch.lod1) {
        im.count = batch.activeInstances;
        im.setMatrixAt(insertIdx, target.matrix);
        im.instanceMatrix.needsUpdate = true;
        im.visible = show1;
      }
      for (const im of batch.lod2) {
        im.count = batch.activeInstances;
        im.setMatrixAt(insertIdx, target.matrix);
        im.instanceMatrix.needsUpdate = true;
        im.visible = show2;
      }
    }

    if (id) {
      physicalStockByProduct[id] = Math.max(0, (physicalStockByProduct[id] || 0) + (taken ? -1 : 1));
    }
  }

  const pickStats = {
    candidateChunks: 0,
    candidateMeshes: 0,
    lastPickMs: 0,
    proxyMeshCount: 0,
  };
  const pickBoxHitTmp = new T.Vector3();

  function pickProduct(raycaster, camPos, rigPos, maxReachDist) {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const candidateMeshes = [];
    let candidateChunks = 0;

    for (let i = 0; i < chunkList.length; i++) {
      const chunk = chunkList[i];
      if (!chunk.visibleInFrustum || chunk.activeInstances <= 0) continue;
      if (chunk.boundingBox.isEmpty()) continue;
      if (chunk.boundingBox.distanceToPoint(camPos) > raycaster.far) continue;
      if (!raycaster.ray.intersectsBox(chunk.boundingBox, pickBoxHitTmp)) continue;

      candidateChunks++;
      for (let b = 0; b < chunk.batches.length; b++) {
        const batch = chunk.batches[b];
        if (batch.activeInstances <= 0) continue;
        for (const imList of [batch.lod0, batch.lod1, batch.lod2]) {
          for (let m = 0; m < imList.length; m++) {
            if (imList[m].visible) candidateMeshes.push(imList[m]);
          }
        }
      }
    }

    pickStats.candidateChunks = candidateChunks;
    pickStats.candidateMeshes = candidateMeshes.length;

    if (!candidateMeshes.length) {
      pickStats.lastPickMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      return null;
    }

    const intersections = raycaster.intersectObjects(candidateMeshes, false);
    for (let i = 0; i < intersections.length; i++) {
      const hit = intersections[i];
      if (hit.instanceId === undefined) continue;
      const batch = hit.object.userData?.batch;
      const placement = batch?.placements?.[hit.instanceId];
      if (!placement || placement.taken) continue;
      if (rigPos && hit.point.distanceTo(rigPos) > maxReachDist) continue;
      pickStats.lastPickMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      return {
        placement,
        point: hit.point,
        distance: hit.distance,
        instanceId: hit.instanceId,
        object: hit.object,
      };
    }

    pickStats.lastPickMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return null;
  }

  function updateSpatialChunks(cam, focusedPlacementId = null) {
    if (!cam) return;
    cam.updateMatrixWorld(true);
    chunkProjScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    chunkFrustum.setFromProjectionMatrix(chunkProjScreen);

    for (let i = 0; i < fixtureChunkList.length; i++) {
      const fChunk = fixtureChunkList[i];
      const inFrustum = !fChunk.boundingBox.isEmpty() && chunkFrustum.intersectsBox(fChunk.boundingBox);
      fChunk.visibleInFrustum = inFrustum;
      fChunk.group.visible = inFrustum;
    }

    if (!chunkList.length) return;

    const { lod0Dist, lod0ScreenEnter, lod0ScreenExit, lod1Dist, hysteresis } = SPATIAL_CHUNK_CONFIG;
    const camPos = cam.position;
    const tanHalfFov = Math.tan(T.MathUtils.degToRad((cam.fov || 60) * 0.5));

    for (let i = 0; i < chunkList.length; i++) {
      const chunk = chunkList[i];
      const inFrustum = !chunk.boundingBox.isEmpty() && chunkFrustum.intersectsBox(chunk.boundingBox);
      chunk.visibleInFrustum = inFrustum;
      chunk.group.visible = inFrustum;
      if (!inFrustum) continue;

      const dist = chunk.boundingBox.distanceToPoint(camPos);
      // Chunk-level LOD only switches between LOD1 (nearby) and LOD2 (distant), avoiding whole-chunk LOD0
      let nextLod = chunk.currentLod;
      if (chunk.currentLod === 1) {
        if (dist > lod1Dist + hysteresis) nextLod = 2;
      } else {
        if (dist < lod1Dist - hysteresis) nextLod = 1;
      }

      if (nextLod !== chunk.currentLod) {
        chunk.currentLod = nextLod;
        for (let b = 0; b < chunk.batches.length; b++) {
          const batch = chunk.batches[b];
          const hasLod1 = batch.lod1.length > 0;
          const hasLod2 = batch.lod2.length > 0;
          const show1 = (nextLod === 1 || !hasLod2) && hasLod1;
          const show2 = nextLod === 2 && hasLod2;
          for (const im of batch.lod1) im.visible = show1;
          for (const im of batch.lod2) im.visible = show2;
        }
      }

      // Selective per-product LOD0 activation based on projected screen-space size, tight distance, or active inspection
      if (dist <= lod0Dist + hysteresis || chunk.lod0Count > 0) {
        for (let b = 0; b < chunk.batches.length; b++) {
          const batch = chunk.batches[b];
          if (!batch.lod0.length) continue;
          const placements = batch.placements;
          for (let pIdx = 0; pIdx < placements.length; pIdx++) {
            const p = placements[pIdx];
            if (p.taken) {
              if (p.inLod0) setPlacementLod0(p, false);
              continue;
            }
            const pDist = p.position.distanceTo(camPos);
            const screenFrac = pDist > 0.001 ? p.projSize / (2 * pDist * tanHalfFov) : 1;
            const isFocused = !!focusedPlacementId && p.placementId === focusedPlacementId;
            let wantLod0 = p.inLod0;
            if (p.inLod0) {
              if (!isFocused && (pDist > lod0Dist + hysteresis * 0.5 || screenFrac < lod0ScreenExit)) {
                wantLod0 = false;
              }
            } else if (isFocused || (pDist <= lod0Dist && screenFrac >= lod0ScreenEnter)) {
              wantLod0 = true;
            }
            if (wantLod0 !== p.inLod0) {
              setPlacementLod0(p, wantLod0);
            }
          }
        }
      }
    }
  }

  function getChunkStats() {
    let visibleChunks = 0;
    let culledChunks = 0;
    let visibleProductInstances = 0;
    let submittedProductInstances = 0;
    let submittedTriangleCount = 0;
    let lod0Count = 0;
    let lod1Count = 0;
    let lod2Count = 0;
    let lod0Chunks = 0;
    let lod1Chunks = 0;
    let lod2Chunks = 0;

    for (let i = 0; i < chunkList.length; i++) {
      const c = chunkList[i];
      if (c.visibleInFrustum) {
        visibleChunks++;
        visibleProductInstances += c.activeInstances;
        submittedProductInstances += c.activeInstances;
        const chunkLod0 = c.lod0Count || 0;
        const chunkBase = Math.max(0, c.activeInstances - chunkLod0);
        if (chunkLod0 > 0) {
          lod0Chunks++;
          lod0Count += chunkLod0;
        }
        for (let b = 0; b < c.batches.length; b++) {
          const batch = c.batches[b];
          if (batch.activeInstances <= 0) continue;
          const bLod0 = batch.lod0Count || 0;
          const bBase = Math.max(0, batch.activeInstances - bLod0);
          const baseTriPerInst =
            c.currentLod === 2 && batch.lod2.length
              ? batch.trisLod2
              : batch.lod1.length
                ? batch.trisLod1
                : batch.trisLod0 || batch.trisLod2 || 0;
          submittedTriangleCount += bLod0 * (batch.trisLod0 || baseTriPerInst) + bBase * baseTriPerInst;
        }
        if (c.currentLod === 1) {
          lod1Chunks++;
          lod1Count += chunkBase;
        } else {
          lod2Chunks++;
          lod2Count += chunkBase;
        }
      } else {
        culledChunks++;
      }
    }

    const stockSummary = getStockSummary();

    return {
      chunkSize: SPATIAL_CHUNK_CONFIG.chunkSize,
      totalChunks: chunkList.length,
      visibleChunks,
      culledChunks,
      visibleProductInstances,
      submittedProductInstances,
      submittedTriangleCount,
      logicalStockCount: stockSummary.logicalStockCount,
      physicalStockCount: stockSummary.physicalStockCount,
      virtualReserveCount: stockSummary.virtualReserveCount,
      initialLogicalStockCount: stockSummary.initialLogicalStockCount,
      initialPhysicalStockCount: stockSummary.initialPhysicalStockCount,
      initialVirtualReserveCount: stockSummary.initialVirtualReserveCount,
      lod0Count,
      lod1Count,
      lod2Count,
      lod0Chunks,
      lod1Chunks,
      lod2Chunks,
      productDensity: currentProductDensity,
      pickStats: { ...pickStats },
      fixtureStats: { ...fixtureStats },
    };
  }

  let currentProductDensity = normalizeProductDensity(productDensity);
  const preparedProducts = [];
  let setProductDensity = () => currentProductDensity;
  const getProductDensity = () => currentProductDensity;

  const activeDepts = (catalog.departments || []).filter((dept) => {
    const mDeptId = deptSlots[dept.id]?.length ? dept.id : dept.id.toUpperCase();
    return (!departmentsFilter || departmentsFilter.includes(mDeptId)) && (deptSlots[mDeptId]?.length || 0) > 0 && (dept.products?.length || 0) > 0;
  });

  if (activeDepts.length) {
    const allCatalogProducts = activeDepts.flatMap((d) => d.products);
    const atlas = await buildProductTextureAtlas(allCatalogProducts);
    const sharedBoxGeo = createSharedProductBoxGeometry();
    const sharedBoxMats = atlas.pageTextures.map((tex) => createInstancedProductBoxMaterial(tex));

    const dummy = new T.Object3D();

    for (const dept of activeDepts) {
      const mDeptId = deptSlots[dept.id]?.length ? dept.id : dept.id.toUpperCase();
      const slots = deptSlots[mDeptId] || [];

      // Group slots by rackId + side (Front/Back) + shelf level so each shelf stocks one coherent category
      const shelfGroups = new Map();
      for (const s of slots) {
        allSlotRecords.push(s);
        const side = s.slotName.startsWith("Slot_Back_") ? "B" : "F";
        const key = `${s.rackId}_${side}_${Math.round(s.pos.y * 8)}`;
        if (!shelfGroups.has(key)) shelfGroups.set(key, []);
        shelfGroups.get(key).push(s);
      }

      // Group department products by their exact categoryId so each category owns dedicated shelves/racks
      const productsByCat = new Map();
      for (let pIdx = 0; pIdx < dept.products.length; pIdx++) {
        const p = dept.products[pIdx];
        const cid = p.categoryId || dept.id;
        if (!productsByCat.has(cid)) productsByCat.set(cid, []);
        productsByCat.get(cid).push(pIdx);
      }
      const catKeys = [...productsByCat.keys()];
      const catProductCursors = Object.create(null);
      const groupKeys = [...shelfGroups.keys()];
      const prodSlots = Array.from({ length: dept.products.length }, () => []);

      groupKeys.forEach((key, gIdx) => {
        const groupSlots = shelfGroups.get(key);
        const sectionId = groupSlots[0]?.sectionId;
        const targetCat =
          sectionId && productsByCat.has(sectionId)
            ? sectionId
            : catKeys[gIdx % catKeys.length];
        const catProdIndices = productsByCat.get(targetCat) || [gIdx % dept.products.length];
        const cursor = catProductCursors[targetCat] || 0;
        const pIdx = catProdIndices[cursor % catProdIndices.length];
        catProductCursors[targetCat] = cursor + 1;
        prodSlots[pIdx].push(...groupSlots);
      });

      const rightVec = new T.Vector3();
      const fwdVec = new T.Vector3();
      const jitterQuat = new T.Quaternion();
      const upAxis = new T.Vector3(0, 1, 0);

      for (let pIdx = 0; pIdx < dept.products.length; pIdx++) {
        const prod = dept.products[pIdx];
        const assigned = prodSlots[pIdx];
        if (!assigned.length) assigned.push(slots[pIdx % slots.length]);

        const baseDims = prod.dims || [0.14, 0.18, 0.08];
        const aspect = atlas.aspectById.get(prod.id) ?? null;
        const dims = computeAspectBoxDimensions(baseDims, aspect);
        const [tw, th, td] = dims;
        const baseGrid = computeStockingGrid(dims);
        const uvRect = atlas.uvRectById.get(prod.id) || [0, 0, 1, 1];
        const pageIndex = atlas.pageIndexById.get(prod.id) ?? 0;
        const sideColor = atlas.sideColorById.get(prod.id) || [0.85, 0.83, 0.78];

        // Precompute full logical stocking candidates grouped by shelf level
        const fullCandidates = [];
        for (let sIdx = 0; sIdx < assigned.length; sIdx++) {
          const slot = assigned[sIdx];
          const side = slot.slotName.startsWith("Slot_Back_") ? "B" : "F";
          const shelfKey = `${slot.rackId}_${side}_${Math.round(slot.pos.y * 8)}`;
          const grid = computeStockingGrid(dims, {
            fixtureAssetUrl: slot.fixtureAssetUrl,
            departmentId: slot.departmentId,
            slotName: slot.slotName,
          });
          rightVec.set(1, 0, 0).applyQuaternion(slot.quat);
          fwdVec.set(0, 0, 1).applyQuaternion(slot.quat);
          for (let f = 0; f < grid.facings; f++) {
            const xOff = (f - (grid.facings - 1) * 0.5) * grid.facingStep;
            for (let d = 0; d < grid.depthRows; d++) {
              const zOff = -d * grid.depthStep;
              const seed = (sIdx * 31 + f * 7 + d * 13) % 17;
              const jx = ((seed % 3) - 1) * 0.0008;
              const jz = 0;
              const jYaw = ((seed % 3) - 1) * 0.003;
              const pos = slot.pos.clone()
                .addScaledVector(rightVec, xOff + jx)
                .addScaledVector(fwdVec, zOff + jz);
              jitterQuat.setFromAxisAngle(upAxis, jYaw);
              const quat = slot.quat.clone().multiply(jitterQuat);
              dummy.position.set(pos.x, pos.y, pos.z);
              dummy.quaternion.copy(quat);
              dummy.scale.set(tw, th, td);
              dummy.updateMatrix();
              fullCandidates.push({
                prod,
                mDeptId,
                dims,
                uvRect,
                pageIndex,
                sideColor,
                slot,
                shelfKey,
                fixtureProfile: grid.fixtureProfile,
                isFrontRow: d === 0,
                isPhysicalByProfile: d < grid.physicalDepthRows,
                facingIndex: f,
                depthIndex: d,
                pos,
                quat,
                matrix: dummy.matrix.clone(),
                placementId: `${prod.id}|${slot.rackId}|${slot.slotName}|f${f}|d${d}`,
              });
            }
          }
        }

        preparedProducts.push({
          prod,
          mDeptId,
          baseGrid,
          fullCandidates,
        });
      }
    }

    const mountedPromoIds = new Set();
    const promoDisplays = [];

    // Shared helper to load and dynamically populate promotional displays (Featured / Trending / Best Sellers / New / Offers)
    async function mountPromotionalDisplay({
      id: zoneId,
      flagKey,
      glbUrl,
      rackId,
      position,
      rotY,
      collisionSize,
      shadowSize,
      signMeshName,
      title,
      subtitle,
      accent,
      slotPrefix,
      shelfPrefix,
      fixtureProfile,
    }) {
      const eligible = preparedProducts.filter(
        (e) => e.prod?.[flagKey] && e.prod?.availability?.isAvailable !== false,
      );
      if (!eligible.length || !isExpressStore) return;

      const gltf = await assets.tryLoadGLB(glbUrl);
      if (!gltf?.scene) return;
      if (zoneId) mountedPromoIds.add(zoneId);

      const inst = gltf.scene.clone(true);
      inst.name = rackId;
      inst.userData.assetUrl = glbUrl;
      inst.userData.assetCategory = "fixture";
      inst.position.set(position[0], position[1], position[2]);
      inst.rotation.set(0, rotY, 0);
      inst.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
        if (o.name === signMeshName && o.isMesh) {
          const signTex = createTextSignTexture(title, subtitle, {
            bg: "#13171d",
            fg: "#faf8ef",
            accent,
            width: 1024,
            height: 224,
            // GLB sign meshes use glTF top-left UV origin (V=0 top, V=1 bottom)
            flipY: false,
          });
          if (signTex) {
            o.material = new T.MeshPhysicalMaterial({
              name: `${rackId}_HeaderAcrylicSign`,
              map: signTex,
              emissiveMap: signTex,
              emissive: new T.Color("#ffffff"),
              emissiveIntensity: 0.34,
              roughness: 0.22,
              metalness: 0.04,
              clearcoat: 0.65,
              clearcoatRoughness: 0.14,
              envMapIntensity: 0.72,
            });
          }
        } else if (
          o.isMesh &&
          o.material &&
          accent &&
          /GoldAccent|GoldTrim|HeaderYellowBar/.test(o.name)
        ) {
          o.material = o.material.clone();
          o.material.color?.set?.(accent);
          o.material.needsUpdate = true;
        }
      });

      tuneSupermarketMaterials(inst, bakedMaps);
      set.add(inst);
      inst.updateMatrixWorld(true);
      contactShadow(set, position[0], 0.012, position[2], shadowSize[0], shadowSize[1], rotY);
      solid(position[0], position[2], collisionSize[0], collisionSize[1]);
      promoDisplays.push({
        id: zoneId || rackId,
        rackId,
        title,
        accent,
        x: position[0],
        z: position[2],
        w: collisionSize[0],
        d: collisionSize[1],
        rotY,
      });

      const forwardVec = new T.Vector3(0, 0, 1).applyQuaternion(inst.quaternion).setY(0).normalize();
      const flipY180 = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);
      const promoSlots = [];
      inst.traverse((ch) => {
        if (ch.name.startsWith(slotPrefix)) {
          ch.visible = false;
          const wPos = new T.Vector3();
          const wQuat = new T.Quaternion();
          ch.getWorldPosition(wPos);
          ch.getWorldQuaternion(wQuat);
          const sFwd = new T.Vector3(0, 0, 1).applyQuaternion(wQuat).setY(0);
          if (sFwd.dot(forwardVec) < 0) wQuat.multiply(flipY180);
          promoSlots.push({
            pos: wPos,
            quat: wQuat,
            rackId,
            slotName: ch.name,
            fixtureAssetUrl: glbUrl,
            departmentId: shelfPrefix,
          });
        }
      });
      promoSlots.sort((a, b) => a.slotName.localeCompare(b.slotName));

      // Fill all shelf levels evenly using genuine eligible API products grouped in consecutive facings
      const rightVecPromo = new T.Vector3();
      const fwdVecPromo = new T.Vector3();
      const totalSlots = promoSlots.length;
      const numEligible = eligible.length;
      const basePerEntry = Math.floor(totalSlots / numEligible);
      const remainderEntries = totalSlots % numEligible;
      let slotCursor = 0;

      for (let eIdx = 0; eIdx < numEligible && slotCursor < totalSlots; eIdx++) {
        const entry = eligible[eIdx];
        const allocatedSlots = Math.max(1, basePerEntry + (eIdx < remainderEntries ? 1 : 0));
        const { prod, mDeptId } = entry;
        const uvRect = atlas.uvRectById.get(prod.id) || [0, 0, 1, 1];
        const pageIndex = atlas.pageIndexById.get(prod.id) ?? 0;
        const sideColor = atlas.sideColorById.get(prod.id) || toPackagingSideColor(prod.color);
        const aspect = atlas.aspectById.get(prod.id) ?? null;
        const dims = computeAspectBoxDimensions(prod.dims, aspect);
        const [tw, th, td] = dims;
        const doubleFacing = tw <= 0.145 && (prod.stock ?? 2) >= 2;

        for (let k = 0; k < allocatedSlots && slotCursor < totalSlots; k++) {
          const slot = promoSlots[slotCursor++];
          const shelfLevel = slot.slotName.match(/S0\d/)?.[0] || "S01";
          const labelFwdOffset =
            fixtureProfile === "featured-display" && shelfLevel !== "S01" ? 0.112 : 0.102;
          rightVecPromo.set(1, 0, 0).applyQuaternion(slot.quat);
          fwdVecPromo.set(0, 0, 1).applyQuaternion(slot.quat);

          const facingOffsets = doubleFacing ? [-(tw * 0.5 + 0.008), +(tw * 0.5 + 0.008)] : [0];
          for (let fIdx = 0; fIdx < facingOffsets.length; fIdx++) {
            const boxPos = slot.pos
              .clone()
              .addScaledVector(rightVecPromo, facingOffsets[fIdx])
              .addScaledVector(fwdVecPromo, 0.012);
            dummy.position.copy(boxPos);
            dummy.quaternion.copy(slot.quat);
            dummy.scale.set(tw, th, td);
            dummy.updateMatrix();
            entry.fullCandidates.push({
              prod,
              mDeptId,
              dims,
              uvRect,
              pageIndex,
              sideColor,
              slot,
              shelfKey: `${shelfPrefix}_${shelfLevel}`,
              fixtureProfile,
              isFrontRow: true,
              isPhysicalByProfile: true,
              isPromo: true,
              isSpecialOffer: shelfPrefix === "SPECIAL_OFFERS",
              labelFwdOffset,
              labelYOffset: -0.012,
              facingIndex: fIdx,
              depthIndex: 0,
              pos: boxPos,
              quat: slot.quat.clone(),
              matrix: dummy.matrix.clone(),
              placementId: `${prod.id}|${slot.rackId}|${slot.slotName}|${shelfPrefix.toLowerCase()}${k}_${fIdx}`,
            });
          }
        }
      }
    }

    const promoZones = Array.isArray(layoutData.promotionalZones) ? layoutData.promotionalZones : [];
    for (const zone of promoZones) {
      await mountPromotionalDisplay(zone);
    }

    function sampleEvenly(arr, count) {
      if (count >= arr.length) return arr;
      if (count <= 0) return [];
      if (count === 1) return [arr[Math.floor(arr.length * 0.5)]];
      const out = [];
      const last = arr.length - 1;
      for (let i = 0; i < count; i++) {
        out.push(arr[Math.round((i * last) / (count - 1))]);
      }
      return out;
    }

    function populateProductsForDensity(densityKey) {
      currentProductDensity = normalizeProductDensity(densityKey);
      const preset = PRODUCT_DENSITY_PRESETS[currentProductDensity];

      for (const ch of [...chunkGroupRoot.children]) {
        chunkGroupRoot.remove(ch);
      }
      spatialChunks.clear();
      chunkList.length = 0;
      for (const k of Object.keys(inventory)) delete inventory[k];
      for (const k of Object.keys(virtualReserve)) delete virtualReserve[k];
      for (const k of Object.keys(physicalStockByProduct)) delete physicalStockByProduct[k];
      initialStockSummary.logicalStockCount = 0;
      initialStockSummary.physicalStockCount = 0;
      initialStockSummary.virtualReserveCount = 0;
      allBoundRecords.length = 0;

      // Pass 1: select per-shelf physical candidates according to preset & fixture profile
      const shelfSelections = [];
      let totalSelectedBeforeBudget = 0;

      for (const entry of preparedProducts) {
        const { fullCandidates } = entry;
        initialStockSummary.logicalStockCount += fullCandidates.length;

        if (preset.id === "FULL") {
          shelfSelections.push({ entry, selected: fullCandidates });
          totalSelectedBeforeBudget += fullCandidates.length;
          continue;
        }

        const byShelf = new Map();
        for (const c of fullCandidates) {
          if (!byShelf.has(c.shelfKey)) byShelf.set(c.shelfKey, []);
          byShelf.get(c.shelfKey).push(c);
        }

        const entryShelves = [];
        for (const [shelfKey, candidates] of byShelf.entries()) {
          const isDisplayFixture =
            candidates[0]?.fixtureProfile === "produce-bin" ||
            candidates[0]?.fixtureProfile === "refrigerated-glass";
          const isApiStore = Array.isArray(categoryTree) && categoryTree.length > 0;
          const maxFacingsForProduct = isApiStore
            ? Math.min(2, preset.defaultFacings)
            : preset.defaultFacings;
          const eligible = candidates.filter((c) => {
            if (isDisplayFixture) {
              if (!preset.allowExtraDepth && !c.isFrontRow) return false;
              return c.isPhysicalByProfile;
            }
            if (!c.isFrontRow) return false;
            return c.facingIndex < maxFacingsForProduct;
          });
          const pool = eligible.length ? eligible : [candidates[0]];
          const shelfCap = isApiStore
            ? Math.min(pool.length, 2)
            : isDisplayFixture && preset.allowExtraDepth
              ? Math.min(pool.length, Math.max(preset.maxPerShelfLevel, 6))
              : Math.min(pool.length, preset.maxPerShelfLevel);
          const picked = sampleEvenly(pool, shelfCap);
          entryShelves.push({ shelfKey, isDisplayFixture, picked });
          totalSelectedBeforeBudget += picked.length;
        }
        shelfSelections.push({ entry, entryShelves });
      }

      const scaleRatio =
        preset.targetPhysical < Infinity && totalSelectedBeforeBudget > preset.targetPhysical
          ? preset.targetPhysical / totalSelectedBeforeBudget
          : 1;

      // Bucket ALL chosen products into 5m x 5m spatial chunks (1 InstancedMesh draw call per chunk!)
      const chunkBuckets = new Map();
      const cs = SPATIAL_CHUNK_CONFIG.chunkSize;

      const priceLabelRecords = [];
      const seenPriceLabels = new Set();
      const promoShadowItems = [];

      for (const item of shelfSelections) {
        const { entry } = item;
        const { prod, fullCandidates } = entry;

        let chosen;
        if (preset.id === "FULL") {
          chosen = item.selected;
        } else {
          chosen = [];
          for (const sh of item.entryShelves) {
            if (scaleRatio < 1) {
              const keep = Math.max(1, Math.round(sh.picked.length * scaleRatio));
              chosen.push(...sampleEvenly(sh.picked, keep));
            } else {
              chosen.push(...sh.picked);
            }
          }
        }

        const reserveCount = Math.max(0, fullCandidates.length - chosen.length);
        virtualReserve[prod.id] = reserveCount;
        initialStockSummary.virtualReserveCount += reserveCount;
        initialStockSummary.physicalStockCount += chosen.length;
        physicalStockByProduct[prod.id] = chosen.length;

        for (const c of chosen) {
          const cx = Math.floor(c.pos.x / cs);
          const cz = Math.floor(c.pos.z / cs);
          const pIdx = c.pageIndex ?? 0;
          const cKey = `${cx},${cz}|p:${pIdx}`;
          if (!chunkBuckets.has(cKey)) chunkBuckets.set(cKey, { cx, cz, pageIndex: pIdx, items: [] });
          chunkBuckets.get(cKey).items.push(c);

          if (c.isFrontRow) promoShadowItems.push(c);

          const labelKey = `${c.slot.rackId}_${c.shelfKey}_${prod.id}`;
          if (!seenPriceLabels.has(labelKey)) {
            seenPriceLabels.add(labelKey);
            priceLabelRecords.push({
              productId: prod.id,
              name: prod.name,
              price: prod.price,
              oldPrice: prod.oldPrice ?? prod.availability?.oldPrice ?? null,
              isNew: Boolean(prod.isNew),
              isBestSeller: Boolean(prod.isBestSeller),
              isSpecialOffer: Boolean(c.isSpecialOffer),
              labelFwdOffset: c.labelFwdOffset,
              labelYOffset: c.labelYOffset,
              currency: prod.currency || storeSettings?.defaultCurrency || "USD",
              pos: c.pos,
              quat: c.quat,
            });
          }
        }
      }

      for (const { cx, cz, pageIndex, items } of chunkBuckets.values()) {
        const chunk = getOrCreateChunk(cx, cz);
        chunk.currentLod = 1;
        const chunkGeo = sharedBoxGeo.clone();
        const uvArray = new Float32Array(items.length * 4);
        const colorArray = new Float32Array(items.length * 3);
        for (let i = 0; i < items.length; i++) {
          const u = items[i].uvRect;
          uvArray[i * 4] = u[0];
          uvArray[i * 4 + 1] = u[1];
          uvArray[i * 4 + 2] = u[2];
          uvArray[i * 4 + 3] = u[3];
          const sc = items[i].sideColor;
          colorArray[i * 3] = sc[0];
          colorArray[i * 3 + 1] = sc[1];
          colorArray[i * 3 + 2] = sc[2];
        }
        const uvAttr = new T.InstancedBufferAttribute(uvArray, 4);
        const colorAttr = new T.InstancedBufferAttribute(colorArray, 3);
        chunkGeo.setAttribute("aUvRect", uvAttr);
        chunkGeo.setAttribute("aSideColor", colorAttr);

        const im = new T.InstancedMesh(chunkGeo, sharedBoxMats[pageIndex] || sharedBoxMats[0], items.length);
        im.userData.assetUrl = "procedural:productBoxAtlas";
        im.userData.assetCategory = "product";
        im.userData.productId = `chunk_${cx}_${cz}`;
        im.castShadow = false;
        im.receiveShadow = true;
        im.frustumCulled = true;
        im.visible = true;
        for (let i = 0; i < items.length; i++) {
          im.setMatrixAt(i, items[i].matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingBox();
        im.computeBoundingSphere();
        chunk.group.add(im);

        const placements = [];
        const batch = {
          prodId: `chunk_${cx}_${cz}`,
          lod0: [],
          lod1: [im],
          lod2: [],
          uvAttr,
          colorAttr,
          placements,
          trisLod0: PRODUCT_BOX_TRIANGLES,
          trisLod1: PRODUCT_BOX_TRIANGLES,
          trisLod2: PRODUCT_BOX_TRIANGLES,
          lod0Count: 0,
          totalInstances: items.length,
          activeInstances: items.length,
        };
        im.userData.batch = batch;
        chunk.batches.push(batch);
        chunk.totalInstances += items.length;
        chunk.activeInstances += items.length;
        if (im.boundingBox) chunk.boundingBox.union(im.boundingBox);

        for (let i = 0; i < items.length; i++) {
          const { prod, mDeptId, dims, uvRect, sideColor, slot, pos, quat, matrix, placementId } = items[i];
          const [tw, th, td] = dims;
          allBoundRecords.push({
            pos: new T.Vector3(pos.x, pos.y, pos.z),
            quat: quat.clone(),
            w: tw,
            h: th,
            d: td,
          });

          const boxW = Math.max(tw, 0.14);
          const boxH = Math.max(th, 0.14);
          const boxD = Math.max(td, 0.14);
          const placement = {
            id: prod.id,
            stockId: prod.id,
            placementId,
            position: new T.Vector3(pos.x, pos.y + th * 0.5, pos.z),
            quat: quat.clone(),
            scale: new T.Vector3(boxW, boxH, boxD),
            bounds: new T.Box3(
              new T.Vector3(pos.x - boxW * 0.5, pos.y, pos.z - boxD * 0.5),
              new T.Vector3(pos.x + boxW * 0.5, pos.y + boxH, pos.z + boxD * 0.5),
            ),
            doorGroupId: slot.doorGroupId || null,
            chunk,
            batch,
            instanceIndex: i,
            matrix,
            uvRect,
            sideColor,
            projSize: Math.max(tw, th, td),
            inLod0: false,
            taken: false,
          };
          placements.push(placement);
          (inventory[prod.id] ??= []).push(placement);

          if (!targets[prod.id]) {
            const approachDir = new T.Vector3(0, 0, 1).applyQuaternion(slot.quat);
            targets[prod.id] = {
              point: new T.Vector3(pos.x, pos.y + th * 0.5, pos.z),
              approach: new T.Vector3(
                pos.x + approachDir.x * 1.15,
                0,
                pos.z + approachDir.z * 1.15,
              ),
              rackId: slot.rackId,
              slotName: slot.slotName,
              departmentId: mDeptId,
            };
          }
        }
      }

      for (const chunk of chunkList) {
        if (!chunk.boundingBox.isEmpty()) {
          chunk.boundingBox.getBoundingSphere(chunk.boundingSphere);
        }
      }

      const prevLabels = set.getObjectByName("MarketLane_DynamicPriceLabels");
      if (prevLabels) set.remove(prevLabels);
      if (priceLabelRecords.length) {
        set.add(buildShelfPriceLabels(priceLabelRecords));
      }

      const prevPromoShadows = set.getObjectByName("MarketLane_PromoProductContactShadows");
      if (prevPromoShadows) set.remove(prevPromoShadows);
      if (promoShadowItems.length && typeof document !== "undefined") {
        const sGeo = new T.PlaneGeometry(1, 1);
        sGeo.rotateX(-Math.PI / 2);
        const sMat = getContactShadowMaterial();
        const shadowMesh = new T.InstancedMesh(sGeo, sMat, promoShadowItems.length);
        shadowMesh.name = "MarketLane_PromoProductContactShadows";
        shadowMesh.userData.assetUrl = "procedural:promoProductShadow";
        shadowMesh.userData.assetCategory = "procedural";
        for (let i = 0; i < promoShadowItems.length; i++) {
          const c = promoShadowItems[i];
          dummy.position.set(c.pos.x, c.pos.y + 0.0018, c.pos.z);
          dummy.quaternion.copy(c.quat);
          dummy.scale.set(c.dims[0] * 1.18, 1, c.dims[2] * 1.28);
          dummy.updateMatrix();
          shadowMesh.setMatrixAt(i, dummy.matrix);
        }
        shadowMesh.instanceMatrix.needsUpdate = true;
        shadowMesh.computeBoundingBox();
        shadowMesh.computeBoundingSphere();
        set.add(shadowMesh);
      }
    }

    populateProductsForDensity(currentProductDensity);
    setProductDensity = (nextDensity) => {
      const normalized = normalizeProductDensity(nextDensity);
      if (normalized !== currentProductDensity) {
        populateProductsForDensity(normalized);
      }
      return currentProductDensity;
    };
  }

  if (storeSettings?.storeName || rackAllocation?.rackAssignments?.size) {
    const dynamicSignage = buildDynamicStoreSignage({
      storeSettings,
      rackAssignments: rackAllocation?.rackAssignments || null,
      isExpressStore,
    });
    set.add(dynamicSignage);
  }

  buildStoreEnvironmentalDetails({
    set,
    solid,
    contactShadow,
    storeSettings,
    isExpressStore,
  });

  // 4. Load Interactive Shopping Trolley & Populate Trolley_Station with Parked Trolleys
  report(94, "Loading interactive shopping trolley...");
  const trolleyUrl = layoutData.interactiveAssets?.trolley || assets.manifest.architecture.trolley.url;
  const trolleyGltf = await assets.cloneCachedGLB(trolleyUrl);
  if (trolleyGltf) {
    trolleyGltf.userData.assetUrl = trolleyUrl;
    trolleyGltf.userData.assetCategory = "interactive";
    tuneSupermarketMaterials(trolleyGltf);
    const trolleyWheels = [];
    const trolleySteerPivots = [];
    trolleyGltf.traverse((obj) => {
      if (obj.name.startsWith("Trolley_Wheel_") && obj.isMesh) {
        trolleyWheels.push(obj);
      } else if (obj.name.startsWith("Trolley_Steer_")) {
        trolleySteerPivots.push(obj);
      }
    });
    trolleyGltf.rotation.y = Math.PI;
    trolleyGltf.position.set(0, 0, 0.42);
    trolleyGltf.scale.setScalar(TROLLEY_SCALE);
    const trolleyBounds = new T.Box3().setFromObject(trolleyGltf);
    const trolleySize = trolleyBounds.getSize(new T.Vector3());
    const trolleyCenter = trolleyBounds.getCenter(new T.Vector3());
    onTrolleyLoaded?.(trolleyGltf, trolleyWheels, trolleySteerPivots, {
      halfWidth: trolleySize.x / 2 + 0.04,
      halfLength: trolleySize.z / 2 + 0.04,
      centerZ: trolleyCenter.z,
    });

    // Populate Trolley_Station corral with parked trolleys
    const stationGroup = new T.Group();
    stationGroup.name = "Parked_Trolleys";
    set.add(stationGroup);
    const parkedCount = isExpressStore ? 2 : 4;
    for (let i = 0; i < parkedCount; i++) {
      const parked = await assets.cloneCachedGLB(trolleyUrl);
      if (!parked) break;
      parked.userData.assetUrl = trolleyUrl;
      parked.userData.assetCategory = "interactive";
      tuneSupermarketMaterials(parked);
      parked.name = `Parked_Trolley_${String(i + 1).padStart(2, "0")}`;
      parked.scale.setScalar(TROLLEY_SCALE);
      parked.position.set(trolleyStation.x, 0, trolleyStation.z - 0.5 + i * 0.46);
      stationGroup.add(parked);
    }
    solid(trolleyStation.x, trolleyStation.z, 1.2, isExpressStore ? 1.5 : 2.2);
  } else {
    const detail = assets.getLoadError?.(trolleyUrl);
    warnings.push(`Missing or invalid trolley GLB: ${trolleyUrl}${detail ? ` (${detail})` : ""}`);
  }

  const digitalDisplays = createDigitalDisplayBoards({
    set,
    storeSettings,
    categoryTree,
    rackAssignments: rackAllocation?.rackAssignments || null,
    assets,
  });

  const merchandisingCollections = buildMerchandisingCollections(catalog?.products || []);
  const unmountedCollections = merchandisingCollections.filter((c) => !mountedPromoIds.has(c.id));
  const promoAllocations = allocatePromotionalPlacements({
    collections: unmountedCollections,
    rackAssignments: rackAllocation?.rackAssignments || null,
  });
  if (promoAllocations.length) {
    set.add(buildPromotionalSignage(promoAllocations));
  }

  report(100, "Store ready");
  return {
    updateDoors,
    updateSpatialChunks,
    pickProduct,
    setProductInstanceTaken,
    consumeReserve,
    returnReserve,
    getStockSummary,
    getChunkStats,
    setProductDensity,
    getProductDensity,
    rackAllocation,
    merchandisingCollections,
    promoAllocations,
    promoDisplays,
    deptCenters,
    digitalDisplays,
    neighborhood,
    warnings,
  };
}
