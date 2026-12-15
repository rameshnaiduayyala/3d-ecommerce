import * as T from "three";

const DEFAULT_BOX_COLOR = "#dcd8ce";
const STAGE_SPLIT = 0.44;

/**
 * Pooled pickup and return animator for 12-triangle product boxes.
 * Supports smooth two-stage transitions (shelf -> customer -> trolley and
 * trolley -> customer -> shelf), reuses pooled temporary box meshes, prevents
 * duplicate in-flight pickups, and respects reduced-motion preferences.
 */
export function createPickupAnimator({
  scene,
  sharedGeo,
  getReducedMotion = null,
  maxPoolSize = 16,
  acquireMesh = null,
  releaseMesh = null,
} = {}) {
  const pool = [];
  const active = [];
  const activePickupIds = new Set();

  const _tmpMidPos = new T.Vector3();
  const _tmpEndPos = new T.Vector3();
  const _tmpMidQuat = new T.Quaternion();
  const _tmpEndQuat = new T.Quaternion();
  const _defaultScale = new T.Vector3(0.18, 0.24, 0.08);
  const _defaultQuat = new T.Quaternion();

  function isReducedMotion() {
    if (typeof getReducedMotion === "function" && getReducedMotion()) return true;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  }

  function acquirePooledBox(id, product, texture) {
    if (typeof acquireMesh === "function") {
      const customMesh = acquireMesh(id, product, texture);
      return { mesh: customMesh, custom: true };
    }
    let entry = pool.pop();
    if (!entry) {
      const sideMat = new T.MeshStandardMaterial({
        color: DEFAULT_BOX_COLOR,
        roughness: 0.72,
        metalness: 0.02,
      });
      const frontMat = new T.MeshStandardMaterial({
        color: 0xffffff,
        map: null,
        roughness: 0.72,
        metalness: 0.02,
      });
      const mesh = new T.Mesh(sharedGeo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]);
      mesh.name = "Pooled_PickupBox";
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.visible = false;
      scene?.add?.(mesh);
      entry = { mesh, sideMat, frontMat, custom: false };
    }

    const baseColor = product?.color || DEFAULT_BOX_COLOR;
    entry.sideMat.color.set(baseColor);
    entry.frontMat.map = texture || null;
    entry.frontMat.color.set(texture ? 0xffffff : baseColor);
    entry.frontMat.needsUpdate = true;
    entry.mesh.visible = true;
    return entry;
  }

  function releasePooledBox(entry, id, recycle = true) {
    if (!entry) return;
    if (entry.custom) {
      if (recycle && typeof releaseMesh === "function") {
        releaseMesh(id, entry.mesh);
      }
      return;
    }
    entry.mesh.visible = false;
    entry.frontMat.map = null;
    if (pool.length < maxPoolSize) {
      pool.push(entry);
    } else {
      entry.mesh.removeFromParent();
      entry.sideMat.dispose();
      entry.frontMat.dispose();
    }
  }

  function startAnimation({
    kind,
    id,
    product = null,
    texture = null,
    mesh = null,
    startPos,
    startQuat = null,
    startScale = null,
    midPos = null,
    midQuat = null,
    endPos,
    endQuat = null,
    endScale = null,
    getMidWorldPose = null,
    getEndWorldPos = null,
    getEndWorldQuat = null,
    duration = 0.56,
    arcHeight = 0.14,
    keepMeshOnComplete = false,
    onComplete = null,
  }) {
    if (kind === "pickup" && activePickupIds.has(id)) {
      return { started: false, duplicate: true, immediate: false };
    }

    let completed = false;
    const finishOnce = (targetMesh) => {
      if (completed) return;
      completed = true;
      onComplete?.(targetMesh);
    };

    if (isReducedMotion() || !startPos) {
      const immediateEntry = mesh ? { mesh, custom: true } : acquirePooledBox(id, product, texture);
      const finalPos = getEndWorldPos ? getEndWorldPos(_tmpEndPos) : endPos || startPos;
      if (finalPos && immediateEntry.mesh) immediateEntry.mesh.position.copy(finalPos);
      if (endQuat && immediateEntry.mesh) immediateEntry.mesh.quaternion.copy(endQuat);
      if (endScale && immediateEntry.mesh) immediateEntry.mesh.scale.copy(endScale);
      finishOnce(immediateEntry.mesh);
      if (!keepMeshOnComplete) {
        releasePooledBox(immediateEntry, id, true);
      }
      return { started: true, duplicate: false, immediate: true, mesh: immediateEntry.mesh };
    }

    const pooled = mesh ? { mesh, custom: true } : acquirePooledBox(id, product, texture);
    if (pooled.mesh && pooled.mesh.parent !== scene && scene) {
      scene.add(pooled.mesh);
    }

    const sPos = startPos.clone();
    const sQuat = (startQuat || _defaultQuat).clone();
    const sScale = (startScale || pooled.mesh?.scale || _defaultScale).clone();
    const ePos = (endPos || startPos).clone();
    const eQuat = (endQuat || sQuat).clone();
    const eScale = (endScale || sScale).clone();
    const fallbackMid = sPos.clone().lerp(ePos, 0.45);
    fallbackMid.y += 0.22;
    const mPos = (midPos || fallbackMid).clone();
    const mQuat = (midQuat || sQuat).clone();

    if (pooled.mesh) {
      pooled.mesh.visible = true;
      pooled.mesh.position.copy(sPos);
      pooled.mesh.quaternion.copy(sQuat);
      pooled.mesh.scale.copy(sScale);
    }

    if (kind === "pickup") activePickupIds.add(id);

    active.push({
      kind,
      id,
      pooled,
      startPos: sPos,
      startQuat: sQuat,
      startScale: sScale,
      midPos: mPos,
      midQuat: mQuat,
      endPos: ePos,
      endQuat: eQuat,
      endScale: eScale,
      getMidWorldPose,
      getEndWorldPos,
      getEndWorldQuat,
      t: 0,
      duration: Math.max(0.08, duration),
      arcHeight,
      keepMeshOnComplete,
      finishOnce,
    });

    return { started: true, duplicate: false, immediate: false, mesh: pooled.mesh };
  }

  function startPickup(opts) {
    return startAnimation({ ...opts, kind: "pickup" });
  }

  function startReturn(opts) {
    return startAnimation({
      ...opts,
      kind: "return",
      duration: opts?.duration ?? 0.5,
      keepMeshOnComplete: false,
    });
  }

  function cancelByMesh(mesh) {
    const idx = active.findIndex((a) => a.pooled?.mesh === mesh);
    if (idx < 0) return null;
    const [a] = active.splice(idx, 1);
    if (a.kind === "pickup") activePickupIds.delete(a.id);
    return {
      id: a.id,
      kind: a.kind,
      mesh: a.pooled.mesh,
      pos: a.pooled.mesh.position.clone(),
      quat: a.pooled.mesh.quaternion.clone(),
      scale: a.pooled.mesh.scale.clone(),
    };
  }

  function cancelByProduct(id) {
    const idx = active.findIndex((a) => a.id === id);
    if (idx < 0) return null;
    return cancelByMesh(active[idx].pooled?.mesh);
  }

  function update(dt) {
    if (!active.length) return;
    const step = Math.max(0, dt);

    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i];
      a.t += step;
      const u = Math.min(1, a.t / a.duration);

      const targetPos = a.getEndWorldPos ? a.getEndWorldPos(_tmpEndPos) : a.endPos;
      const targetQuat = a.getEndWorldQuat ? a.getEndWorldQuat(_tmpEndQuat) : a.endQuat;

      if (a.getMidWorldPose) {
        a.getMidWorldPose(_tmpMidPos, _tmpMidQuat);
      } else {
        _tmpMidPos.copy(a.midPos);
        _tmpMidQuat.copy(a.midQuat);
      }

      if (u <= STAGE_SPLIT) {
        const s = u / STAGE_SPLIT;
        const ease1 = 1 - Math.pow(1 - s, 3);
        a.pooled.mesh.position.lerpVectors(a.startPos, _tmpMidPos, ease1);
        a.pooled.mesh.position.y += Math.sin(s * Math.PI) * (a.arcHeight * 0.45);
        a.pooled.mesh.quaternion.copy(a.startQuat).slerp(_tmpMidQuat, ease1);
      } else {
        const s = (u - STAGE_SPLIT) / (1 - STAGE_SPLIT);
        const ease2 = s * s * (3 - 2 * s);
        a.pooled.mesh.position.lerpVectors(_tmpMidPos, targetPos, ease2);
        a.pooled.mesh.position.y += Math.sin(s * Math.PI) * a.arcHeight;
        a.pooled.mesh.quaternion.copy(_tmpMidQuat).slerp(targetQuat, ease2);
      }

      const globalEase = 1 - Math.pow(1 - u, 3);
      a.pooled.mesh.scale.lerpVectors(a.startScale, a.endScale, globalEase);

      if (u >= 1) {
        if (a.kind === "pickup") activePickupIds.delete(a.id);
        active.splice(i, 1);
        const completedMesh = a.pooled.mesh;
        if (!a.keepMeshOnComplete) {
          releasePooledBox(a.pooled, a.id, true);
        }
        a.finishOnce(completedMesh);
      }
    }
  }

  function isPickingUp(id) {
    return activePickupIds.has(id);
  }

  function getStats() {
    return {
      activeCount: active.length,
      pooledIdleCount: pool.length,
      totalPoolBoxes: pool.length + active.length,
    };
  }

  function dispose() {
    for (const a of active.splice(0)) {
      releasePooledBox(a.pooled, a.id, true);
    }
    activePickupIds.clear();
    for (const entry of pool.splice(0)) {
      entry.mesh.removeFromParent();
      entry.sideMat.dispose();
      entry.frontMat.dispose();
    }
  }

  return {
    startPickup,
    startReturn,
    cancelByMesh,
    cancelByProduct,
    update,
    isPickingUp,
    getStats,
    dispose,
  };
}
