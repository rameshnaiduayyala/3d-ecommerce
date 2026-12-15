import { v } from "./models.js";

export function createNavigation({ layout, ex, blocks, bounds }) {
  function pointClear(x, z, r, doorsOpen = true) {
    const minX = bounds?.minX ?? -7.25;
    const maxX = bounds?.maxX ?? 7.25;
    const minZ = bounds?.minZ ?? layout.back + 0.12;
    const maxZ = bounds?.maxZ ?? 12.2;
    const doorZMin = bounds?.doorZMin ?? 4.06;
    const doorZMax = bounds?.doorZMax ?? 4.52;
    const doorHalfWidth = bounds?.doorHalfWidth ?? 1.24;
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

  // A* grid search keeps the shopper and trolley within walkable aisles.
  function findPath(start, goal) {
    const step = bounds ? 0.45 : 0.23,
      cell = (n) => Math.round(n / step),
      key = (x, z) => x + "," + z;
    const sx = cell(start.x),
      sz = cell(start.z),
      gx = cell(goal.x),
      gz = cell(goal.z);

    const open = [[sx, sz, 0, Math.hypot(goal.x - sx * step, goal.z - sz * step)]];
    const gScore = new Map([[key(sx, sz), 0]]);
    const parents = new Map([[key(sx, sz), null]]);
    const closed = new Set();

    let best = [sx, sz],
      bestD = Math.hypot(sx * step - goal.x, sz * step - goal.z);
    let iters = 0;

    while (open.length && iters++ < 10000) {
      let bestIdx = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i][3] < open[bestIdx][3]) bestIdx = i;
      }
      const [x, z, g] = open.splice(bestIdx, 1)[0];
      const ck = key(x, z);
      if (closed.has(ck)) continue;
      closed.add(ck);

      const dist = Math.hypot(x * step - goal.x, z * step - goal.z);
      if (dist < bestD) {
        best = [x, z];
        bestD = dist;
      }
      if (dist < step * 0.9 || (x === gx && z === gz)) break;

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
          closed.has(k) ||
          !walkable(a * step, b * step) ||
          (i &&
            j &&
            (!walkable(x * step, b * step) || !walkable(a * step, z * step)))
        )
          continue;
        const ng = g + (i && j ? 1.414 : 1);
        if (ng < (gScore.get(k) ?? Infinity)) {
          gScore.set(k, ng);
          parents.set(k, [x, z]);
          const h = Math.hypot(a * step - goal.x, b * step - goal.z) / step;
          open.push([a, b, ng, ng + h]);
        }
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
    return bestD < Math.max(0.75, step * 1.6) ? points : null;
  }

  function nearestWalkable(x, z) {
    if (walkable(x, z)) return v(x, 0, z);
    for (let r = 0.4; r <= 3.2; r += 0.4) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const nx = x + Math.cos(ang) * r;
        const nz = z + Math.sin(ang) * r;
        if (walkable(nx, nz)) return v(nx, 0, nz);
      }
    }
    return v(x, 0, z);
  }

  return {
    walkable,
    canPlaceShopper,
    canPlaceTrolley,
    canStand,
    moveWithSlide,
    findPath,
    nearestWalkable,
  };
}
