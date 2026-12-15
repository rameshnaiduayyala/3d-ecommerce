import * as T from "three";
import { disposeObject3D } from "./disposal.js";

/**
 * Computes total remaining walking distance (in meters) from rigPos along path waypoints.
 */
export function computeRemainingDistance(rigPos, path = []) {
  if (!rigPos || !Array.isArray(path) || path.length === 0) return 0;
  let total = Math.hypot(path[0].x - rigPos.x, path[0].z - rigPos.z);
  for (let i = 0; i < path.length - 1; i++) {
    total += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
  }
  return +total.toFixed(1);
}

/**
 * Orders shopping-list stops via nearest-neighbor heuristic starting from startPos.
 */
export function orderShoppingList(startPos, items = []) {
  const remaining = items.filter((it) => it && it.approach);
  const ordered = [];
  let cur = { x: startPos?.x ?? 0, z: startPos?.z ?? 0 };
  while (remaining.length > 0) {
    remaining.sort((a, b) => {
      const da = (a.approach.x - cur.x) ** 2 + (a.approach.z - cur.z) ** 2;
      const db = (b.approach.x - cur.x) ** 2 + (b.approach.z - cur.z) ** 2;
      return da - db;
    });
    const next = remaining.shift();
    ordered.push(next);
    cur = next.approach;
  }
  return ordered;
}

function createDestinationBadgeTexture(label) {
  if (typeof document === "undefined" || !document.createElement) return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;

  ctx.fillStyle = "rgba(18, 22, 28, 0.92)";
  ctx.fillRect(0, 0, 512, 112);
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(0, 104, 512, 8);

  ctx.fillStyle = "#faf8ef";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 32px system-ui, -apple-system, sans-serif";
  if (typeof ctx.fillText === "function") {
    ctx.fillText(String(label || "").slice(0, 28), 256, 54, 468);
  }

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight GPU-batched floor navigation path (1 InstancedMesh for directional
 * floor arrows + 1 destination ring highlight + 1 destination product badge).
 */
export function createRouteVisuals(scene) {
  const root = new T.Group();
  root.name = "Navigation_RouteVisuals";
  scene?.add?.(root);

  const MAX_ARROWS = 64;
  // Flat triangular directional chevron pointing +Z
  const arrowShape = new T.Shape();
  arrowShape.moveTo(0, 0.16);
  arrowShape.lineTo(0.11, -0.09);
  arrowShape.lineTo(0, -0.02);
  arrowShape.lineTo(-0.11, -0.09);
  arrowShape.closePath();

  const arrowGeo = new T.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(Math.PI / 2);
  const arrowMat = new T.MeshBasicMaterial({
    color: "#f59e0b",
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const arrowMesh = new T.InstancedMesh(arrowGeo, arrowMat, MAX_ARROWS);
  arrowMesh.count = 0;
  arrowMesh.frustumCulled = false;
  root.add(arrowMesh);

  const ringGeo = new T.RingGeometry(0.28, 0.36, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new T.MeshBasicMaterial({
    color: "#f59e0b",
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const destRing = new T.Mesh(ringGeo, ringMat);
  destRing.visible = false;
  root.add(destRing);

  const badgeGeo = new T.PlaneGeometry(0.68, 0.15);
  const badgeMat = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const destBadge = new T.Mesh(badgeGeo, badgeMat);
  destBadge.visible = false;
  root.add(destBadge);

  const dummy = new T.Object3D();
  let currentBadgeLabel = "";

  function updateRoute(path = [], target = null, productName = "") {
    if (!path || path.length === 0) {
      arrowMesh.count = 0;
      destRing.visible = false;
      destBadge.visible = false;
      return;
    }

    // Place directional arrows at ~0.65m intervals along the path
    let count = 0;
    for (let i = 0; i < path.length && count < MAX_ARROWS; i++) {
      const curr = path[i];
      const next = path[i + 1] || (target?.point ? { x: target.point.x, z: target.point.z } : null);
      const yaw = next ? Math.atan2(next.x - curr.x, next.z - curr.z) : 0;
      dummy.position.set(curr.x, 0.022, curr.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      arrowMesh.setMatrixAt(count++, dummy.matrix);
    }
    arrowMesh.count = count;
    arrowMesh.instanceMatrix.needsUpdate = true;

    const ringPos = target?.point || path[path.length - 1];
    destRing.position.set(ringPos.x, 0.025, ringPos.z);
    destRing.visible = true;

    if (productName) {
      if (productName !== currentBadgeLabel) {
        currentBadgeLabel = productName;
        badgeMat.map?.dispose?.();
        badgeMat.map = createDestinationBadgeTexture(productName);
        badgeMat.needsUpdate = true;
      }
      if (badgeMat.map) {
        const badgePos = target?.point || ringPos;
        destBadge.position.set(badgePos.x, (badgePos.y ?? 1.2) + 0.36, badgePos.z);
        destBadge.visible = true;
      }
    } else {
      destBadge.visible = false;
    }
  }

  function animate(nowMs, cam) {
    if (destRing.visible) {
      ringMat.opacity = 0.6 + 0.25 * Math.sin(nowMs * 0.005);
    }
    if (destBadge.visible && cam) {
      destBadge.lookAt(cam.position.x, destBadge.position.y, cam.position.z);
    }
  }

  function clear() {
    arrowMesh.count = 0;
    destRing.visible = false;
    destBadge.visible = false;
  }

  function dispose() {
    disposeObject3D(root);
    root.removeFromParent();
  }

  return { updateRoute, animate, clear, dispose };
}
