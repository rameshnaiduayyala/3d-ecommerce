import * as T from "three";

const _tmpBoxHit = new T.Vector3();

/**
 * Raycasts spatially chunked product InstancedMeshes with distance and
 * signature-compatible (Vector3 camPos or numeric maxReachDist) guards.
 */
export function pickProductFromChunks({
  raycaster,
  chunkList,
  camPosOrMaxDist,
  rigPos = null,
  maxReachDist = undefined,
  pickStats = null,
  pickBoxHitTmp = _tmpBoxHit,
}) {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const hasCamVec =
    camPosOrMaxDist &&
    typeof camPosOrMaxDist === "object" &&
    Number.isFinite(camPosOrMaxDist.x) &&
    Number.isFinite(camPosOrMaxDist.y) &&
    Number.isFinite(camPosOrMaxDist.z);
  const camPos = hasCamVec ? camPosOrMaxDist : null;
  const actualRigPos = rigPos || null;
  const resolvedReach = hasCamVec
    ? maxReachDist
    : typeof camPosOrMaxDist === "number"
      ? camPosOrMaxDist
      : maxReachDist;

  const candidateMeshes = [];
  let candidateChunks = 0;

  for (let i = 0; i < chunkList.length; i++) {
    const chunk = chunkList[i];
    if (!chunk.visibleInFrustum || chunk.activeInstances <= 0) continue;
    if (chunk.boundingBox.isEmpty()) continue;
    if (
      camPos &&
      Number.isFinite(raycaster.far) &&
      chunk.boundingBox.distanceToPoint(camPos) > raycaster.far
    ) {
      continue;
    }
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

  if (pickStats) {
    pickStats.candidateChunks = candidateChunks;
    pickStats.candidateMeshes = candidateMeshes.length;
  }

  if (!candidateMeshes.length) {
    if (pickStats) {
      pickStats.lastPickMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    }
    return null;
  }

  const intersections = raycaster.intersectObjects(candidateMeshes, false);
  for (let i = 0; i < intersections.length; i++) {
    const hit = intersections[i];
    if (hit.instanceId === undefined) continue;
    const batch = hit.object.userData?.batch;
    const placement = batch?.placements?.[hit.instanceId];
    if (!placement || placement.taken) continue;
    if (
      actualRigPos &&
      Number.isFinite(resolvedReach) &&
      hit.point.distanceTo(actualRigPos) > resolvedReach
    ) {
      continue;
    }
    if (pickStats) {
      pickStats.lastPickMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    }
    return {
      placement,
      point: hit.point,
      distance: hit.distance,
      instanceId: hit.instanceId,
      object: hit.object,
    };
  }

  if (pickStats) {
    pickStats.lastPickMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
  }
  return null;
}
