import {contactShadow} from "./surfaceFinish.js";
import * as T from "three";
import { tuneSupermarketMaterials, loadBakedMaps } from "./lighting.js";
import { computeStockingGrid, createShelfPlacementDebugOverlay } from "./shelfPlacementSpec.js";

const DEPT_MAP = {
  produce: "PRODUCE",
  grocery: "GROCERIES",
  bakery: "BAKERY",
  dairy: "DAIRY",
  frozen: "FROZEN",
  beverages: "BEVERAGES",
  snacks: "SNACKS",
  "personal-care": "PERSONAL_CARE",
  household: "HOUSEHOLD",
};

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
  onProgress,
  onShellReady,
  onTrolleyLoaded,
}) {
  const warnings = [];
  const report = (progress, stage, error = "") => {
    onProgress?.({ progress, stage, warnings: [...warnings], error });
  };

  report(5, "Loading layout manifest & architectural shell...");

  const [layoutData, productManifest, bakedMaps] = await Promise.all([
    assets.loadJSON("/models/layout.json"),
    assets.loadJSON("/models/products/product-asset-manifest.json"),
    loadBakedMaps(assets),
  ]);

  if (!layoutData?.objects?.length) {
    const msg = "Missing or invalid /models/layout.json";
    report(100, "Failed to load layout", msg);
    return { error: msg };
  }

  // 1. Load 40m x 50m Architectural Shell
  const shellUrl = layoutData.shellAssetUrl || assets.manifest.architecture.shell.url;
  const shell = await assets.cloneCachedGLB(shellUrl);
  if (!shell) {
    const msg = `Failed to load architectural shell GLB: ${shellUrl}`;
    report(100, "Failed to load shell", msg);
    return { error: msg };
  }

  shell.name = "MarketLane_Shell";
  tuneSupermarketMaterials(shell, bakedMaps);
  set.add(shell);
  shell.updateMatrixWorld(true);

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

  let doorOpenAmount = 0;
  if (doorController && doorLeft && doorRight) {
    doorController.registerDoor({
      id: "Entrance_Door_Left",
      groupId: "ENTRANCE",
      mesh: doorLeft,
      mode: "slide",
      axis: "x",
      openDelta: -1.35,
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
      openDelta: 1.35,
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
    if (doorLeft) doorLeft.position.x = doorLeftClosedX - doorOpenAmount * 1.35;
    if (doorRight) doorRight.position.x = doorRightClosedX + doorOpenAmount * 1.35;
    return doorOpenAmount > 0.75;
  }

  onShellReady?.({
    ex: entrancePos.x,
    ez: entrancePos.z,
    updateDoors,
    playerSpawnPos,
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

  for (const batch of orderedBatches) {
    report(batch.pct, batch.label);
    const uniqueAssets = [...new Set(batch.items.map((f) => f.assetUrl))];
    await Promise.all(
      uniqueAssets.map(async (url) => {
        const loaded = await assets.tryLoadGLB(url);
        if (!loaded) warnings.push(`Missing or invalid fixture GLB: ${url}`);
      }),
    );

    for (const item of batch.items) {
      const inst = (item.departmentId==="CHECKOUT" && await assets.cloneCachedGLB(layoutData.interactiveAssets?.checkoutStation || "/models/interactive/checkout-station.glb")) || await assets.cloneCachedGLB(item.assetUrl);
      if (!inst) continue;

      inst.name = item.objectId;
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
      inst.traverse((ch) => {
        if (ch.name.startsWith("Slot_")) {
          ch.visible = false;
          const wPos = new T.Vector3();
          const wQuat = new T.Quaternion();
          ch.getWorldPosition(wPos);
          ch.getWorldQuaternion(wQuat);
          (deptSlots[item.departmentId] ??= []).push({
            pos: wPos,
            quat: wQuat,
            doorGroupId,
            rackId: item.objectId,
            slotName: ch.name,
          });
        }
      });
    }
  }

  // 3. Populate Products via InstancedMesh + Raycast Proxies
  report(78, "Populating instanced products on shelves...");
  const allSlotRecords = [];
  const allBoundRecords = [];
  if (productManifest?.products) {
    const uniqueProdAssets = [
      ...new Set(Object.values(productManifest.products).map((p) => p.asset)),
    ];
    await Promise.all(
      uniqueProdAssets.map(async (url) => {
        const loaded = await assets.tryLoadGLB(url);
        if (!loaded) warnings.push(`Missing or invalid product GLB: ${url}`);
      }),
    );

    const hitGeo = new T.BoxGeometry(1, 1, 1);
    const hitMat = new T.MeshBasicMaterial({ visible: false });
    const dummy = new T.Object3D();
    const getPackagingTex = (url) =>
      assets.loadTexture(url, { colorSpace: T.SRGBColorSpace, flipY: false });

    for (const dept of catalog.departments) {
      const mDeptId = DEPT_MAP[dept.id] || dept.id.toUpperCase();
      if (departmentsFilter && !departmentsFilter.includes(mDeptId)) continue;
      const slots = deptSlots[mDeptId] || [];
      if (!slots.length || !dept.products.length) continue;

      // Group slots by rackId + side (Front/Back) + shelf level so each shelf level stocks coherent products
      const shelfGroups = new Map();
      for (const s of slots) {
        allSlotRecords.push(s);
        const side = s.slotName.startsWith("Slot_Back_") ? "B" : "F";
        const key = `${s.rackId}_${side}_${Math.round(s.pos.y * 8)}`;
        if (!shelfGroups.has(key)) shelfGroups.set(key, []);
        shelfGroups.get(key).push(s);
      }
      const groupKeys = [...shelfGroups.keys()];
      const prodSlots = Array.from({ length: dept.products.length }, () => []);
      groupKeys.forEach((key, gIdx) => {
        const pIdx = gIdx % dept.products.length;
        prodSlots[pIdx].push(...shelfGroups.get(key));
      });

      const rightVec = new T.Vector3();
      const fwdVec = new T.Vector3();
      const jitterQuat = new T.Quaternion();
      const upAxis = new T.Vector3(0, 1, 0);

      for (let pIdx = 0; pIdx < dept.products.length; pIdx++) {
        const prod = dept.products[pIdx];
        const meta = productManifest.products[prod.id];
        if (!meta) continue;
        const gltf = await assets.tryLoadGLB(meta.asset);
        if (!gltf) continue;

        const subMeshes = [];
        gltf.scene.traverse((m) => {
          if (m.isMesh) subMeshes.push(m);
        });
        if (!subMeshes.length) continue;

        const assigned = prodSlots[pIdx];
        if (!assigned.length) assigned.push(slots[pIdx % slots.length]);

        const { tw, th, td, facingStep, depthStep, facings, depthRows } =
          computeStockingGrid(meta.targetDimensions);
        // Normalize product bottom-center origin so even GLBs with minY > 0 rest flush on shelf
        let baseMinY = Infinity;
        for (const sm of subMeshes) {
          if (!sm.geometry.boundingBox) sm.geometry.computeBoundingBox();
          if (sm.geometry.boundingBox && sm.geometry.boundingBox.min.y < baseMinY) {
            baseMinY = sm.geometry.boundingBox.min.y;
          }
        }
        const yOriginOffset = Number.isFinite(baseMinY) ? -baseMinY * meta.scale[1] : 0;
        const placements = [];

        for (let sIdx = 0; sIdx < assigned.length; sIdx++) {
          const slot = assigned[sIdx];
          rightVec.set(1, 0, 0).applyQuaternion(slot.quat);
          fwdVec.set(0, 0, 1).applyQuaternion(slot.quat);
          for (let f = 0; f < facings; f++) {
            const xOff = (f - (facings - 1) * 0.5) * facingStep;
            for (let d = 0; d < depthRows; d++) {
              const zOff = -d * depthStep;
              const seed = (sIdx * 31 + f * 7 + d * 13) % 17;
              const jx = ((seed % 5) - 2) * 0.003;
              const jz = (((seed >> 2) % 5) - 2) * 0.003;
              const jYaw = ((seed % 7) - 3) * 0.015;
              const pos = slot.pos.clone()
                .addScaledVector(rightVec, xOff + jx)
                .addScaledVector(fwdVec, zOff + jz);
              jitterQuat.setFromAxisAngle(upAxis, jYaw);
              const quat = slot.quat.clone().multiply(jitterQuat);
              placements.push({ slot, pos, quat });
            }
          }
        }

        const hasLabelMat = subMeshes.some((sm) => sm.material?.name === "Mat_ProdLabel");
        const pkgTex = getPackagingTex(meta.packagingTexture);
        const roughTex = meta.roughnessMap
          ? assets.loadTexture(meta.roughnessMap, { colorSpace: T.NoColorSpace, flipY: false })
          : null;
        const instancedMeshes = subMeshes.map((sm) => {
          const mat = sm.material.clone();
          const isLabel = !hasLabelMat || mat.name === "Mat_ProdLabel";
          if (isLabel && pkgTex) {
            mat.map = pkgTex;
            mat.color.setHex(0xffffff);
            if (roughTex) {
              mat.roughnessMap = roughTex;
              mat.roughness = 1.0;
            }
            mat.needsUpdate = true;
          } else if (!pkgTex && isLabel && mat.color && meta.tintColor) {
            mat.color.lerp(new T.Color(meta.tintColor), 0.55);
          }
          const im = new T.InstancedMesh(sm.geometry, mat, placements.length);
          // Stationary shelf products receive shadows without casting into the sun shadow map
          im.castShadow = false;
          im.receiveShadow = true;
          set.add(im);
          return im;
        });

        for (let i = 0; i < placements.length; i++) {
          const { slot, pos, quat } = placements[i];
          dummy.position.set(pos.x, pos.y + yOriginOffset, pos.z);
          dummy.quaternion.copy(quat);
          dummy.scale.set(meta.scale[0], meta.scale[1], meta.scale[2]);
          dummy.updateMatrix();
          for (const im of instancedMeshes) {
            im.setMatrixAt(i, dummy.matrix);
          }

          allBoundRecords.push({
            pos: new T.Vector3(pos.x, pos.y, pos.z),
            quat: quat.clone(),
            w: tw,
            h: th,
            d: td,
          });

          const proxy = new T.Mesh(hitGeo, hitMat);
          proxy.position.set(pos.x, pos.y + th * 0.5, pos.z);
          proxy.quaternion.copy(quat);
          proxy.scale.set(Math.max(tw, 0.14), Math.max(th, 0.14), Math.max(td, 0.14));
          proxy.userData.id = prod.id;
          proxy.userData.stockId = prod.id;
          proxy.userData.doorGroupId = slot.doorGroupId || null;
          proxy.userData.instances = instancedMeshes.map((im) => ({ m: im, i }));
          scene.add(proxy);
          hits.push(proxy);
          (inventory[prod.id] ??= []).push(proxy);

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
        for (const im of instancedMeshes) {
          im.instanceMatrix.needsUpdate = true;
        }
      }
    }
  } else {
    warnings.push("Missing /models/products/product-asset-manifest.json");
  }

  // 4. Load Interactive Shopping Trolley & Populate Trolley_Station with Parked Trolleys
  report(94, "Loading interactive shopping trolley...");
  const trolleyUrl = layoutData.interactiveAssets?.trolley || assets.manifest.architecture.trolley.url;
  const trolleyGltf = await assets.cloneCachedGLB(trolleyUrl);
  if (trolleyGltf) {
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
    onTrolleyLoaded?.(trolleyGltf, trolleyWheels, trolleySteerPivots);

    // Populate Trolley_Station corral with 4 nested parked trolleys
    const stationGroup = new T.Group();
    stationGroup.name = "Parked_Trolleys";
    set.add(stationGroup);
    for (let i = 0; i < 4; i++) {
      const parked = await assets.cloneCachedGLB(trolleyUrl);
      if (!parked) break;
      tuneSupermarketMaterials(parked);
      parked.name = `Parked_Trolley_${String(i + 1).padStart(2, "0")}`;
      parked.position.set(6.9, 0, 26.0 + i * 0.46);
      stationGroup.add(parked);
    }
    solid(6.9, 26.75, 1.2, 2.2);
  } else {
    warnings.push(`Missing or invalid trolley GLB: ${trolleyUrl}`);
  }

  const shelfDebugGroup = createShelfPlacementDebugOverlay(allSlotRecords, allBoundRecords);
  scene.add(shelfDebugGroup);

  report(100, "Market Lane ready");
  return { updateDoors, deptCenters, warnings, shelfDebugGroup };
}
