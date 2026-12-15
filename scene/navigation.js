import { v } from "./models.js";
export function createNavigation({ layout, ex, blocks }) {
  function pointClear(x, z, r) {
    if (
      x < -5.89 + r ||
      x > 5.93 - r ||
      z < layout.back + 0.09 + r ||
      z > 5.82 - r
    )
      return false;
    if (z > 4.06 - r && z < 4.52 + r && Math.abs(x - ex) > 1.24 - r)
      return false;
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
  function walkable(x, z, yaw) {
    if (!pointClear(x, z, 0.43)) return false;
    if (yaw === undefined) return true;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    return trolleyBounds.every(([lx, lz, r]) =>
      pointClear(x + lx * cos + lz * sin, z - lx * sin + lz * cos, r),
    );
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
        let a = x + i,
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
    let points = [],
      node = best;
    while (node) {
      points.push(v(node[0] * step, 0, node[1] * step));
      node = parents.get(key(...node));
    }
    points.reverse();
    points.shift();
    return bestD < 0.52 ? points : null;
  }
  return { walkable, findPath };
}
