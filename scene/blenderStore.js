import * as T from "three";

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
 * layout manifest, InstancedMesh product stock, and interactive trolley.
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
  onShellReady,
  onTrolleyLoaded,
}) {
  // 1. Load 40m x 50m Architectural Shell
  const shell = await assets.cloneCachedGLB(assets.manifest.architecture.shell.url);
  if (!shell) return null;

  shell.name = "MarketLane_Shell";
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
      boxTmp.getSize(sizeTmp);
      boxTmp.getCenter(centerTmp);
      solid(centerTmp.x, centerTmp.z, sizeTmp.x, sizeTmp.z);
    }
  });

  if (rig) {
    rig.position.set(playerSpawnPos.x, 0, playerSpawnPos.z);
  }

  let doorOpenAmount = 0;
  function updateDoors(pos, dt) {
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

  // 2. Load Layout Manifest & Position All 58 Department Fixtures
  const [layoutManifest, productManifest] = await Promise.all([
    assets.loadJSON("/models/layout-manifest.json"),
    assets.loadJSON("/models/products/product-asset-manifest.json"),
  ]);

  if (!layoutManifest?.fixtures?.length) return { updateDoors };

  // Pre-warm unique fixture GLBs in parallel
  const uniqueAssets = [...new Set(layoutManifest.fixtures.map((f) => f.asset))];
  await Promise.all(uniqueAssets.map((url) => assets.tryLoadGLB(url)));

  const deptSlots = Object.create(null);
  const deptCenters = new Map();
  const fixtureGroup = new T.Group();
  fixtureGroup.name = "MarketLane_Fixtures";
  set.add(fixtureGroup);

  for (const item of layoutManifest.fixtures) {
    const inst = await assets.cloneCachedGLB(item.asset);
    if (!inst) continue;

    inst.name = item.rackId;
    inst.position.set(item.position[0], item.position[1], item.position[2]);
    inst.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
    fixtureGroup.add(inst);
    inst.updateMatrixWorld(true);

    // Register fixture collision footprint (rotated around Y)
    const [cw, , cd] = item.collisionDimensions;
    const rotY = item.rotation[1];
    const isRot90 = Math.abs(Math.abs(rotY) - Math.PI / 2) < 0.2;
    const bw = isRot90 ? cd : cw;
    const bd = isRot90 ? cw : cd;
    solid(item.position[0], item.position[2], bw, bd);

    // Track department center & checkout positions
    if (!deptCenters.has(item.departmentId)) {
      deptCenters.set(
        item.departmentId,
        new T.Vector3(item.position[0], 0, item.position[2] + (bd / 2 + 1.1)),
      );
    }
    if (item.departmentId === "CHECKOUT") {
      checkouts.push({
        point: new T.Vector3(item.position[0] - 0.85, 0, item.position[2] + 0.45),
      });
    }

    // Collect named Slot_* anchors for dynamic product placement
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
          rackPos: new T.Vector3(...item.position),
        });
      }
    });
  }

  // 3. Populate Products via InstancedMesh + Raycast Proxies
  if (productManifest?.products) {
    const uniqueProdAssets = [
      ...new Set(Object.values(productManifest.products).map((p) => p.asset)),
    ];
    await Promise.all(uniqueProdAssets.map((url) => assets.tryLoadGLB(url)));

    const hitGeo = new T.BoxGeometry(1, 1, 1);
    const hitMat = new T.MeshBasicMaterial({ visible: false });
    const dummy = new T.Object3D();

    // Group products by department
    for (const dept of catalog.departments) {
      const mDeptId = DEPT_MAP[dept.id] || dept.id.toUpperCase();
      const slots = deptSlots[mDeptId] || [];
      if (!slots.length || !dept.products.length) continue;

      for (let pIdx = 0; pIdx < dept.products.length; pIdx++) {
        const prod = dept.products[pIdx];
        const meta = productManifest.products[prod.id];
        if (!meta) continue;
        const gltf = await assets.tryLoadGLB(meta.asset);
        if (!gltf) continue;

        // Collect all sub-meshes of the base product GLB for InstancedMesh rendering
        const subMeshes = [];
        gltf.scene.traverse((m) => {
          if (m.isMesh) subMeshes.push(m);
        });
        if (!subMeshes.length) continue;

        // Assign slots round-robin to products in this department
        const assigned = slots.filter((_, idx) => idx % dept.products.length === pIdx);
        if (!assigned.length) assigned.push(slots[pIdx % slots.length]);

        const instancedMeshes = subMeshes.map((sm) => {
          const mat = sm.material.clone();
          if (mat.color && meta.tintColor) {
            mat.color.lerp(new T.Color(meta.tintColor), 0.55);
          }
          const im = new T.InstancedMesh(sm.geometry, mat, assigned.length);
          im.castShadow = true;
          im.receiveShadow = true;
          set.add(im);
          return im;
        });

        for (let i = 0; i < assigned.length; i++) {
          const slot = assigned[i];
          dummy.position.copy(slot.pos);
          dummy.quaternion.copy(slot.quat);
          dummy.scale.set(meta.scale[0], meta.scale[1], meta.scale[2]);
          dummy.updateMatrix();
          for (const im of instancedMeshes) {
            im.setMatrixAt(i, dummy.matrix);
          }

          // Raycast hit proxy & inventory entry
          const [tw, th, td] = meta.targetDimensions;
          const proxy = new T.Mesh(hitGeo, hitMat);
          proxy.position.set(slot.pos.x, slot.pos.y + th * 0.5, slot.pos.z);
          proxy.scale.set(Math.max(tw, 0.14), Math.max(th, 0.14), Math.max(td, 0.14));
          proxy.userData.id = prod.id;
          proxy.userData.stockId = prod.id;
          proxy.userData.instances = instancedMeshes.map((im) => ({ m: im, i }));
          scene.add(proxy);
          hits.push(proxy);
          (inventory[prod.id] ??= []).push(proxy);

          if (!targets[prod.id]) {
            const approachDir = new T.Vector3(0, 0, 1).applyQuaternion(slot.quat);
            targets[prod.id] = {
              point: new T.Vector3(slot.pos.x, slot.pos.y + th * 0.5, slot.pos.z),
              approach: new T.Vector3(
                slot.pos.x + approachDir.x * 1.15,
                0,
                slot.pos.z + approachDir.z * 1.15,
              ),
            };
          }
        }
        for (const im of instancedMeshes) {
          im.instanceMatrix.needsUpdate = true;
        }
      }
    }
  }

  // 4. Upgrade Interactive Shopping Trolley with Blender GLB
  const trolleyGltf = await assets.cloneCachedGLB(assets.manifest.architecture.trolley.url);
  if (trolleyGltf) {
    const trolleyWheels = [];
    trolleyGltf.traverse((obj) => {
      if (obj.name.startsWith("Trolley_Wheel_") && obj.isMesh) {
        trolleyWheels.push(obj);
      }
    });
    // Blender trolley faces +Y (which maps to -Z in glTF), rotate PI around Y to face +Z rig forward
    trolleyGltf.rotation.y = Math.PI;
    trolleyGltf.position.set(0, 0, 0.42);
    onTrolleyLoaded?.(trolleyGltf, trolleyWheels);
  }

  return { updateDoors, deptCenters };
}
