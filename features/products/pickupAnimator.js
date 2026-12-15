import * as T from "three";

const DEFAULT_BOX_COLOR = "#dcd8ce";

/**
 * Pooled pickup and return animator for 12-triangle product boxes.
 * Reuses temporary box meshes, supports smooth position/rotation/scale
 * interpolation, prevents duplicate in-flight pickups, and respects
 * reduced-motion preferences.
 */
export function createPickupAnimator({
  scene,
  sharedGeo,
  getReducedMotion = null,
  maxPoolSize = 12,
} = {}) {
  const pool = [];
  const active = [];
  const activePickupIds = new Set();

  const _tmpEndPos = new T.Vector3();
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

  function acquirePooledBox(product, texture) {
    let entry = pool.pop();
    if (!entry) {
      const sideMat = new T.MeshStandardMaterial({
        color: DEFAULT_BOX_COLOR,
        roughness: 0.55,
        metalness: 0.04,
      });
      const frontMat = new T.MeshStandardMaterial({
        color: 0xffffff,
        map: null,
        roughness: 0.44,
        metalness: 0.04,
      });
      const mesh = new T.Mesh(sharedGeo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]);
      mesh.name = "Pooled_PickupBox";
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.visible = false;
      scene?.add?.(mesh);
      entry = { mesh, sideMat, frontMat };
    }

    const baseColor = product?.color || DEFAULT_BOX_COLOR;
    entry.sideMat.color.set(baseColor);
    entry.frontMat.map = texture || null;
    entry.frontMat.color.set(texture ? 0xffffff : baseColor);
    entry.frontMat.needsUpdate = true;
    entry.mesh.visible = true;
    return entry;
  }

  function releasePooledBox(entry) {
    if (!entry) return;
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
    product,
    texture,
    startPos,
    startQuat,
    startScale,
    endPos,
    endQuat,
    endScale,
    getEndWorldPos = null,
    getEndWorldQuat = null,
    duration = 0.34,
    arcHeight = 0.16,
    onComplete = null,
  }) {
    if (kind === "pickup" && activePickupIds.has(id)) {
      return { started: false, duplicate: true, immediate: false };
    }

    if (isReducedMotion() || !startPos) {
      onComplete?.();
      return { started: true, duplicate: false, immediate: true };
    }

    const pooled = acquirePooledBox(product, texture);
    const sPos = startPos.clone();
    const sQuat = (startQuat || _defaultQuat).clone();
    const sScale = (startScale || _defaultScale).clone();
    const ePos = (endPos || startPos).clone();
    const eQuat = (endQuat || _defaultQuat).clone();
    const eScale = (endScale || sScale).clone();

    pooled.mesh.position.copy(sPos);
    pooled.mesh.quaternion.copy(sQuat);
    pooled.mesh.scale.copy(sScale);

    if (kind === "pickup") activePickupIds.add(id);

    active.push({
      kind,
      id,
      pooled,
      startPos: sPos,
      startQuat: sQuat,
      startScale: sScale,
      endPos: ePos,
      endQuat: eQuat,
      endScale: eScale,
      getEndWorldPos,
      getEndWorldQuat,
      t: 0,
      duration: Math.max(0.05, duration),
      arcHeight,
      onComplete,
    });

    return { started: true, duplicate: false, immediate: false };
  }

  function startPickup(opts) {
    return startAnimation({ ...opts, kind: "pickup" });
  }

  function startReturn(opts) {
    return startAnimation({ ...opts, kind: "return", duration: opts?.duration ?? 0.3 });
  }

  function update(dt) {
    if (!active.length) return;
    const step = Math.max(0, dt);

    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i];
      a.t += step;
      const u = Math.min(1, a.t / a.duration);
      const ease = 1 - Math.pow(1 - u, 3);

      const targetPos = a.getEndWorldPos ? a.getEndWorldPos(_tmpEndPos) : a.endPos;
      const targetQuat = a.getEndWorldQuat ? a.getEndWorldQuat(_tmpEndQuat) : a.endQuat;

      a.pooled.mesh.position.lerpVectors(a.startPos, targetPos, ease);
      a.pooled.mesh.position.y += Math.sin(u * Math.PI) * a.arcHeight;
      a.pooled.mesh.quaternion.copy(a.startQuat).slerp(targetQuat, ease);
      a.pooled.mesh.scale.lerpVectors(a.startScale, a.endScale, ease);

      if (u >= 1) {
        releasePooledBox(a.pooled);
        if (a.kind === "pickup") activePickupIds.delete(a.id);
        active.splice(i, 1);
        a.onComplete?.();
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
      releasePooledBox(a.pooled);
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
    update,
    isPickingUp,
    getStats,
    dispose,
  };
}
