export function createCollisionManager({ bounds, blocks = [], ex = 0 } = {}) {
  function pointClear(x, z, r, doorsOpen = true) {
    const minX = bounds?.minX ?? -12;
    const maxX = bounds?.maxX ?? 12;
    const minZ = bounds?.minZ ?? -12;
    const maxZ = bounds?.maxZ ?? 12;
    const doorZMin = bounds?.doorZMin ?? 999;
    const doorZMax = bounds?.doorZMax ?? 999;
    const doorHalfWidth = bounds?.doorHalfWidth ?? 1.5;

    if (x < minX + r || x > maxX - r || z < minZ + r || z > maxZ - r) {
      return false;
    }
    if (z > doorZMin - r && z < doorZMax + r) {
      if (Math.abs(x - ex) > doorHalfWidth - r) return false;
      if (!doorsOpen) return false;
    }
    return !blocks.some(
      (b) => Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r,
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
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    return trolleyBounds.every(([lx, lz, r]) =>
      pointClear(x + lx * cos + lz * sin, z - lx * sin + lz * cos, r, doorsOpen),
    );
  }

  function canStand(x, z, yaw, withTrolley = true, doorsOpen = true) {
    return (
      canPlaceShopper(x, z, doorsOpen) &&
      (!withTrolley || canPlaceTrolley(x, z, yaw, doorsOpen))
    );
  }

  function addBlock(x, z, w, d) {
    blocks.push({ x, z, w, d });
  }

  return { pointClear, canPlaceShopper, canPlaceTrolley, canStand, addBlock, bounds };
}
