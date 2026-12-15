import * as T from "three";

export function createNavigationManager({ collision }) {
  const { canStand, bounds } = collision;

  function moveWithSlide(rig, dx, dz, withTrolley = true, doorsOpen = true) {
    const yaw = rig.rotation.y;
    const x = rig.position.x;
    const z = rig.position.z;
    const checkTrolley = withTrolley && canStand(x, z, yaw, true, doorsOpen);
    if (canStand(x + dx, z + dz, yaw, checkTrolley, doorsOpen)) {
      rig.position.x = x + dx;
      rig.position.z = z + dz;
      return true;
    }
    let moved = false;
    if (Math.abs(dx) > 1e-5 && canStand(x + dx, z, yaw, checkTrolley, doorsOpen)) {
      rig.position.x = x + dx;
      moved = true;
    }
    if (Math.abs(dz) > 1e-5 && canStand(rig.position.x, z + dz, yaw, checkTrolley, doorsOpen)) {
      rig.position.z = z + dz;
      moved = true;
    }
    return moved;
  }

  const step = 0.55;
  const cols = Math.floor(((bounds?.maxX ?? 12) - (bounds?.minX ?? -12)) / step) + 1;
  const rows = Math.floor(((bounds?.maxZ ?? 12) - (bounds?.minZ ?? -12)) / step) + 1;
  const minX = bounds?.minX ?? -12;
  const minZ = bounds?.minZ ?? -12;

  const toGrid = (wx, wz) => [
    Math.max(0, Math.min(cols - 1, Math.round((wx - minX) / step))),
    Math.max(0, Math.min(rows - 1, Math.round((wz - minZ) / step))),
  ];

  const toWorld = (gx, gz) => new T.Vector3(minX + gx * step, 0, minZ + gz * step);

  function gridClear(gx, gz, withTrolley = true, doorsOpen = true) {
    if (gx < 0 || gx >= cols || gz < 0 || gz >= rows) return false;
    const w = toWorld(gx, gz);
    return canStand(w.x, w.z, 0, withTrolley, doorsOpen);
  }

  function nearestWalkable(pt, withTrolley = true, doorsOpen = true) {
    const [sx, sz] = toGrid(pt.x, pt.z);
    for (let rad = 0; rad <= 8; rad++) {
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (Math.abs(dx) !== rad && Math.abs(dz) !== rad) continue;
          if (gridClear(sx + dx, sz + dz, withTrolley, doorsOpen)) {
            return toWorld(sx + dx, sz + dz);
          }
        }
      }
    }
    return null;
  }

  function findPath(start, goal, withTrolley = true, doorsOpen = true) {
    const sPt = canStand(start.x, start.z, 0, withTrolley, doorsOpen)
      ? start
      : nearestWalkable(start, withTrolley, doorsOpen);
    const gPt = canStand(goal.x, goal.z, 0, withTrolley, doorsOpen)
      ? goal
      : nearestWalkable(goal, withTrolley, doorsOpen);
    if (!sPt || !gPt) return null;

    const [sx, sz] = toGrid(sPt.x, sPt.z);
    const [gx, gz] = toGrid(gPt.x, gPt.z);
    const key = (x, z) => x + z * cols;
    const startKey = key(sx, sz);
    const goalKey = key(gx, gz);

    const open = new Set([startKey]);
    const came = new Map();
    const gScore = new Map([[startKey, 0]]);
    const fScore = new Map([[startKey, Math.hypot(gx - sx, gz - sz)]]);

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [-1, 1, 1.414],
      [1, -1, 1.414],
      [-1, -1, 1.414],
    ];

    let iters = 0;
    while (open.size && iters++ < 6000) {
      let cur = -1;
      let bestF = Infinity;
      for (const k of open) {
        const f = fScore.get(k) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          cur = k;
        }
      }
      if (cur === goalKey) {
        const pts = [];
        let k = cur;
        while (came.has(k)) {
          const cx = k % cols;
          const cz = Math.floor(k / cols);
          pts.push(toWorld(cx, cz));
          k = came.get(k);
        }
        pts.reverse();
        return pts;
      }
      open.delete(cur);
      const cx = cur % cols;
      const cz = Math.floor(cur / cols);
      for (const [dx, dz, cost] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!gridClear(nx, nz, withTrolley, doorsOpen)) continue;
        if (dx && dz && (!gridClear(cx + dx, cz, withTrolley, doorsOpen) || !gridClear(cx, cz + dz, withTrolley, doorsOpen))) {
          continue;
        }
        const nk = key(nx, nz);
        const tent = (gScore.get(cur) ?? Infinity) + cost;
        if (tent < (gScore.get(nk) ?? Infinity)) {
          came.set(nk, cur);
          gScore.set(nk, tent);
          fScore.set(nk, tent + Math.hypot(gx - nx, gz - nz));
          open.add(nk);
        }
      }
    }
    return null;
  }

  return { moveWithSlide, findPath, nearestWalkable };
}
