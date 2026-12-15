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

  // Footprint measured from shopping-trolley.glb, including its offset from the shopper.
  let trolleyHalfWidth = 0.36;
  let trolleyHalfLength = 0.53;
  let trolleyForwardOffset = 0.43;

  function setTrolleyFootprint({ halfWidth, halfLength, forwardOffset }) {
    trolleyHalfWidth = halfWidth;
    trolleyHalfLength = halfLength;
    trolleyForwardOffset = forwardOffset;
  }

  function canPlaceShopper(x, z, doorsOpen = true) {
    return pointClear(x, z, 0.38, doorsOpen);
  }

  function canPlaceTrolley(x, z, yaw, doorsOpen = true) {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const centerX = x + trolleyForwardOffset * sin;
    const centerZ = z + trolleyForwardOffset * cos;
    const axisX = [cos, -sin];
    const axisZ = [sin, cos];
    const halfX = Math.abs(cos) * trolleyHalfWidth + Math.abs(sin) * trolleyHalfLength;
    const halfZ = Math.abs(sin) * trolleyHalfWidth + Math.abs(cos) * trolleyHalfLength;
    const minX = bounds?.minX ?? -12;
    const maxX = bounds?.maxX ?? 12;
    const minZ = bounds?.minZ ?? -12;
    const maxZ = bounds?.maxZ ?? 12;

    if (
      centerX - halfX < minX ||
      centerX + halfX > maxX ||
      centerZ - halfZ < minZ ||
      centerZ + halfZ > maxZ
    ) {
      return false;
    }

    const doorZMin = bounds?.doorZMin ?? Infinity;
    const doorZMax = bounds?.doorZMax ?? -Infinity;
    const doorHalfWidth = bounds?.doorHalfWidth ?? 1.5;
    const overlapsDoor = centerZ + halfZ > doorZMin && centerZ - halfZ < doorZMax;
    if (overlapsDoor) {
      if (!doorsOpen || Math.abs(centerX - ex) + halfX > doorHalfWidth) return false;
    }

    const axes = [
      [1, 0],
      [0, 1],
      axisX,
      axisZ,
    ];
    return !blocks.some((block) => {
      const dx = block.x - centerX;
      const dz = block.z - centerZ;
      return axes.every(([ax, az]) => {
        const distance = Math.abs(dx * ax + dz * az);
        const blockRadius =
          (block.w / 2) * Math.abs(ax) + (block.d / 2) * Math.abs(az);
        const trolleyRadius =
          trolleyHalfWidth * Math.abs(axisX[0] * ax + axisX[1] * az) +
          trolleyHalfLength * Math.abs(axisZ[0] * ax + axisZ[1] * az);
        return distance < blockRadius + trolleyRadius;
      });
    });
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

  return { pointClear, canPlaceShopper, canPlaceTrolley, canStand, addBlock, setTrolleyFootprint, bounds };
}
