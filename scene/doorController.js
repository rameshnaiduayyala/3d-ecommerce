import * as T from "three";

/**
 * Reusable interaction controller for automatic entrance sliding doors,
 * hinged dairy refrigerator glass doors, sliding freezer lids, and bakery
 * display doors.
 */
export function createDoorController({ onPlayDoorSound } = {}) {
  const doors = new Map();
  const groups = new Map();
  const doorHits = [];

  function registerDoor({
    id,
    groupId,
    mesh,
    mode = "slide", // "slide" | "hinge"
    axis = "x",
    openDelta = 1.0,
    openSpeed = 5.5,
    closeSpeed = 4.0,
    autoProximity = 0, // >0 for automatic entrance doors
  }) {
    const basePos = mesh.position.clone();
    const baseRot = mesh.rotation.clone();
    const entry = {
      id,
      groupId,
      mesh,
      mode,
      axis,
      openDelta,
      openSpeed,
      closeSpeed,
      autoProximity,
      targetOpen: 0,
      openAmount: 0,
      basePos,
      baseRot,
    };
    doors.set(id, entry);
    if (!groups.has(groupId)) groups.set(groupId, []);
    groups.get(groupId).push(entry);

    mesh.traverse((ch) => {
      if (ch.isMesh) {
        ch.userData.doorId = id;
        doorHits.push(ch);
      }
    });
    return entry;
  }

  function registerFixtureDoors(fixtureObj, fixtureId, deptId, scene) {
    let hasDoors = false;
    const worldPos = new T.Vector3();
    fixtureObj.getWorldPosition(worldPos);

    fixtureObj.traverse((ch) => {
      const n = ch.name;
      if (n.startsWith("DairyFridge_Door_")) {
        hasDoors = true;
        const isLeft = n.endsWith("_Left");
        registerDoor({
          id: `${fixtureId}_${n}`,
          groupId: fixtureId,
          mesh: ch,
          mode: "hinge",
          axis: "y",
          openDelta: isLeft ? 1.45 : -1.45,
          openSpeed: 4.8,
          closeSpeed: 3.6,
        });
      } else if (n.startsWith("Freezer_Lid_")) {
        hasDoors = true;
        const isLeft = n.endsWith("_Left");
        registerDoor({
          id: `${fixtureId}_${n}`,
          groupId: fixtureId,
          mesh: ch,
          mode: "slide",
          axis: "x",
          openDelta: isLeft ? 0.68 : -0.68,
          openSpeed: 5.2,
          closeSpeed: 4.2,
        });
      } else if (n.startsWith("BakeryCounter_Door_")) {
        hasDoors = true;
        const isLeft = n.endsWith("_Left");
        registerDoor({
          id: `${fixtureId}_${n}`,
          groupId: fixtureId,
          mesh: ch,
          mode: "slide",
          axis: "x",
          openDelta: isLeft ? 0.62 : -0.62,
          openSpeed: 5.2,
          closeSpeed: 4.2,
        });
      }
    });

    // Add subtle internal refrigerator lighting for Dairy & Beverage chillers
    if (deptId === "DAIRY" && scene) {
      const fridgeLight = new T.PointLight(0xe6f5ff, 3.2, 2.8, 1.8);
      fridgeLight.position.set(worldPos.x, 1.55, worldPos.z);
      scene.add(fridgeLight);
    }

    return hasDoors ? fixtureId : null;
  }

  function toggleDoor(doorId) {
    const d = doors.get(doorId);
    if (!d) return false;
    d.targetOpen = d.targetOpen > 0.5 ? 0 : 1;
    onPlayDoorSound?.();
    return true;
  }

  function isGroupAccessible(groupId) {
    if (!groupId) return true;
    const list = groups.get(groupId);
    if (!list?.length) return true;
    return list.some((d) => d.openAmount >= 0.65);
  }

  const tmpDoorWorld = new T.Vector3();

  function update(dt, shopperPos) {
    for (const d of doors.values()) {
      if (d.autoProximity > 0 && shopperPos) {
        d.mesh.getWorldPosition(tmpDoorWorld);
        const dist = Math.hypot(shopperPos.x - tmpDoorWorld.x, shopperPos.z - tmpDoorWorld.z);
        const nextTarget = dist < d.autoProximity ? 1 : 0;
        if (nextTarget !== d.targetOpen && nextTarget === 1) {
          onPlayDoorSound?.();
        }
        d.targetOpen = nextTarget;
      }

      // Prevent hinged doors from clipping into the shopper when opening
      if (d.mode === "hinge" && d.targetOpen > d.openAmount && shopperPos) {
        d.mesh.getWorldPosition(tmpDoorWorld);
        const dist = Math.hypot(shopperPos.x - tmpDoorWorld.x, shopperPos.z - tmpDoorWorld.z);
        if (dist < 0.62) continue;
      }

      const speed = d.targetOpen > d.openAmount ? d.openSpeed : d.closeSpeed;
      d.openAmount += (d.targetOpen - d.openAmount) * Math.min(1, dt * speed);

      if (d.mode === "slide") {
        d.mesh.position[d.axis] = d.basePos[d.axis] + d.openDelta * d.openAmount;
      } else if (d.mode === "hinge") {
        d.mesh.rotation[d.axis] = d.baseRot[d.axis] + d.openDelta * d.openAmount;
      }
    }
  }

  return {
    doorHits,
    registerDoor,
    registerFixtureDoors,
    toggleDoor,
    isGroupAccessible,
    update,
  };
}
