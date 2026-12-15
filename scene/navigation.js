import { v } from "./models.js";

export function createNavigation({ layout, ex, blocks, bounds }) {
  const minX = bounds?.minX ?? -7.25;
  const maxX = bounds?.maxX ?? 7.25;
  const minZ = bounds?.minZ ?? layout.back + 0.12;
  const maxZ = bounds?.maxZ ?? 12.2;
  const doorZMin = bounds?.doorZMin ?? 4.06;
  const doorZMax = bounds?.doorZMax ?? 4.52;
  const doorHalfWidth = bounds?.doorHalfWidth ?? 1.24;

  function pointClear(x, z, r, doorsOpen = true) {
    if (
      x < minX + r ||
      x > maxX - r ||
      z < minZ + r ||
      z > maxZ - r
    )
      return false;
    if (z > doorZMin - r && z < doorZMax + r) {
      if (Math.abs(x - ex) > doorHalfWidth - r) return false;
      if (!doorsOpen) return false;
    }
    return !blocks.some(
      (b) =>
        Math.abs(x - b.x) < b.w / 2 + r &&
        Math.abs(z - b.z) < b.d / 2 + r,
    );
  }

  const trolleyBounds = [
    [0, 0.43, 0.35],
    [-0.33, 0.82, 0.06],
    [0, 0.82, 0.06],
    [0.33, 0.82, 0.06],
  ];

  function canPlaceShopper(x, z, doorsOpen = true) {
    return pointClear(x, z, 0.38, doorsOpen);
  }

  function canPlaceTrolley(x, z, yaw, doorsOpen = true) {
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    return trolleyBounds.every(([lx, lz, r]) =>
      pointClear(x + lx * cos + lz * sin, z - lx * sin + lz * cos, r, doorsOpen),
    );
  }

  function walkable(x, z, yaw, doorsOpen = true) {
    if (!pointClear(x, z, 0.43, doorsOpen)) return false;
    if (yaw === undefined) return true;
    return canPlaceTrolley(x, z, yaw, doorsOpen);
  }

  function canStand(x, z, yaw, { withTrolley = true, doorsOpen = true } = {}) {
    if (!canPlaceShopper(x, z, doorsOpen)) return false;
    if (withTrolley && !canPlaceTrolley(x, z, yaw, doorsOpen)) return false;
    return true;
  }

  /**
   * Smooth wall/rack sliding with corner-nudge assistance so the shopper
   * and trolley glide cleanly along fixtures without snagging.
   */
  function moveWithSlide(pos, dx, dz, yaw, opts) {
    if (canStand(pos.x + dx, pos.z + dz, yaw, opts)) {
      pos.x += dx;
      pos.z += dz;
      return true;
    }
    let moved = false;
    if (Math.abs(dx) > 1e-5 && canStand(pos.x + dx, pos.z, yaw, opts)) {
      pos.x += dx;
      moved = true;
    } else if (Math.abs(dx) > 1e-5) {
      for (const nudge of [0.025, -0.025]) {
        if (canStand(pos.x + dx, pos.z + nudge, yaw, opts)) {
          pos.x += dx;
          pos.z += nudge;
          moved = true;
          break;
        }
      }
    }
    if (Math.abs(dz) > 1e-5 && canStand(pos.x, pos.z + dz, yaw, opts)) {
      pos.z += dz;
      moved = true;
    } else if (Math.abs(dz) > 1e-5) {
      for (const nudge of [0.025, -0.025]) {
        if (canStand(pos.x + nudge, pos.z + dz, yaw, opts)) {
          pos.x += nudge;
          pos.z += dz;
          moved = true;
          break;
        }
      }
    }
    return moved;
  }

  // Grid search keeps the shopper and trolley within walkable aisles.
  function findPath(start, goal) {
    const step = 0.23,
      cell = (n) => Math.round(n / step),
      key = (x, z) => x + "," + z;
    const sx = cell(start.x),
      sz = cell(start.z),
      queue = [[sx, sz]],
      parents = new Map([[key(sx, sz), null]]);
    let best = queue[0],
      bestD = Infinity;
    for (let n = 0; n < queue.length; n++) {
      const [x, z] = queue[n],
        dist = Math.hypot(x * step - goal.x, z * step - goal.z);
      if (dist < bestD) {
        best = [x, z];
        bestD = dist;
      }
      if (dist < 0.17) break;
      for (const [i, j] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ]) {
        const a = x + i,
          b = z + j,
          k = key(a, b);
        if (
          parents.has(k) ||
          !walkable(a * step, b * step) ||
          (i &&
            j &&
            (!walkable(x * step, b * step) || !walkable(a * step, z * step)))
        )
          continue;
        parents.set(k, [x, z]);
        queue.push([a, b]);
      }
    }
    const points = [];
    let node = best;
    while (node) {
      points.push(v(node[0] * step, 0, node[1] * step));
      node = parents.get(key(...node));
    }
    points.reverse();
    points.shift();
    return bestD < 0.52 ? points : null;
  }

  return {
    walkable,
    canPlaceShopper,
    canPlaceTrolley,
    canStand,
    moveWithSlide,
    findPath,
  };
}
