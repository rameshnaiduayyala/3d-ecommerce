import * as T from "three";

/**
 * Shared Shelf Placement Specification (Blender Z-up <-> Three.js Y-up).
 *
 * Conventions:
 * 1. Product origin: bottom-center (minY = 0 in Three.js Y-up, minZ = 0 in Blender Z-up).
 *    Product front label faces +Z in Three.js (-Y in Blender Z-up).
 * 2. Fixture Slot_* anchors: direct/descendant Empty nodes in fixture local space,
 *    positioned on the top surface of the shelf/tray/deck at the primary front row.
 *    Anchor +Z in Three.js (-Y in Blender Z-up) points outward toward the shopping aisle.
 * 3. Multi-facing & depth rows:
 *    - Lateral facings offset along anchor local +X (rightVec).
 *    - Depth rows offset along anchor local -Z (-fwdVec), deeper into the shelf.
 */
export const SHELF_PLACEMENT_SPEC = {
  anchorPrefix: "Slot_",
  productOrigin: "bottom-center",
  blenderForwardAxis: "-Y",
  threeForwardAxis: "+Z",
  facingGap: 0.025,
  minFacingStep: 0.12,
  maxFacingWidthThreshold: 0.16,
  depthGap: 0.025,
  minDepthStep: 0.12,
  maxDepthThreshold: 0.18,
};

export const PRODUCT_DENSITY_PRESETS = {
  MINIMAL: {
    id: "MINIMAL",
    label: "Minimal (~1,000)",
    targetPhysical: 1000,
    maxPerShelfLevel: 2,
    defaultFacings: 1,
    allowExtraDepth: false,
  },
  LOW: {
    id: "LOW",
    label: "Low (~2,000)",
    targetPhysical: 2000,
    maxPerShelfLevel: 4,
    defaultFacings: 1,
    allowExtraDepth: false,
  },
  MEDIUM: {
    id: "MEDIUM",
    label: "Medium (~3,000)",
    targetPhysical: 3000,
    maxPerShelfLevel: 5,
    defaultFacings: 1,
    allowExtraDepth: true,
  },
  HIGH: {
    id: "HIGH",
    label: "High (~5,000)",
    targetPhysical: 5000,
    maxPerShelfLevel: 6,
    defaultFacings: 2,
    allowExtraDepth: true,
  },
  FULL: {
    id: "FULL",
    label: "Full (Original)",
    targetPhysical: Infinity,
    maxPerShelfLevel: Infinity,
    defaultFacings: 2,
    allowExtraDepth: true,
  },
};

export const DEFAULT_PRODUCT_DENSITY = "MEDIUM";

export function normalizeProductDensity(preset) {
  const key = String(preset || DEFAULT_PRODUCT_DENSITY).toUpperCase();
  return PRODUCT_DENSITY_PRESETS[key] ? key : DEFAULT_PRODUCT_DENSITY;
}

export const FIXTURE_STOCKING_PROFILES = {
  "produce-bin": {
    maxPhysicalDepthRows: 2,
    preserveDepth: true,
  },
  "refrigerated-glass": {
    maxPhysicalDepthRows: 2,
    preserveDepth: true,
  },
  "gondola-shelf": {
    maxPhysicalDepthRows: 1,
    preserveDepth: false,
  },
};

/**
 * Classifies a fixture slot into a stocking profile so open produce bins and
 * transparent refrigerators retain visible depth while ordinary gondola shelves
 * render only visible front-facing rows and track rear stock virtually.
 */
export function classifyFixtureStockingProfile({ fixtureAssetUrl = "", departmentId = "" } = {}) {
  const url = String(fixtureAssetUrl).toLowerCase();
  const dept = String(departmentId).toUpperCase();
  if (
    url.includes("produce-bin") ||
    url.includes("produce-stand") ||
    url.includes("pallet-display") ||
    dept === "PRODUCE"
  ) {
    return "produce-bin";
  }
  if (
    url.includes("dairy-fridge") ||
    url.includes("beverage-chiller") ||
    url.includes("bakery-counter-glass") ||
    url.includes("chest-freezer") ||
    dept === "DAIRY" ||
    dept === "FROZEN"
  ) {
    return "refrigerated-glass";
  }
  return "gondola-shelf";
}

/**
 * Computes shelf placement offsets and facing/depth counts from product dimensions
 * and fixture stocking rules.
 */
export function computeStockingGrid(targetDimensions, fixtureContext = null) {
  const [tw, th, td] = targetDimensions;
  const facingStep = Math.max(tw + SHELF_PLACEMENT_SPEC.facingGap, SHELF_PLACEMENT_SPEC.minFacingStep);
  const depthStep = Math.max(td + SHELF_PLACEMENT_SPEC.depthGap, SHELF_PLACEMENT_SPEC.minDepthStep);
  const facings = tw < SHELF_PLACEMENT_SPEC.maxFacingWidthThreshold ? 2 : 1;
  const depthRows = td < SHELF_PLACEMENT_SPEC.maxDepthThreshold ? 2 : 1;
  const fixtureProfile = classifyFixtureStockingProfile(fixtureContext || {});
  const profileCfg = FIXTURE_STOCKING_PROFILES[fixtureProfile] || FIXTURE_STOCKING_PROFILES["gondola-shelf"];
  const physicalDepthRows = Math.min(depthRows, profileCfg.maxPhysicalDepthRows);
  const reserveDepthRows = Math.max(0, depthRows - physicalDepthRows);
  return {
    tw,
    th,
    td,
    facingStep,
    depthStep,
    facings,
    depthRows,
    physicalDepthRows,
    reserveDepthRows,
    fixtureProfile,
  };
}

/**
 * Builds a lightweight LineSegments + InstancedMesh debug overlay showing:
 * - Cyan points/crosses at every Slot_* anchor
 * - Green facing-direction vectors (+Z in anchor space)
 * - Amber wireframe product bounds
 */
export function createShelfPlacementDebugOverlay(slotRecords = [], boundRecords = []) {
  const group = new T.Group();
  group.name = "Shelf_Placement_Debug";
  group.visible = false;

  // 1. Anchor positions + facing direction arrows
  const arrowVerts = [];
  const crossSize = 0.035;
  const arrowLen = 0.22;
  const fwd = new T.Vector3();
  const right = new T.Vector3();

  for (const s of slotRecords) {
    const p = s.pos;
    fwd.set(0, 0, 1).applyQuaternion(s.quat).normalize();
    right.set(1, 0, 0).applyQuaternion(s.quat).normalize();

    // Anchor cross on shelf surface
    arrowVerts.push(
      p.x - right.x * crossSize, p.y + 0.004, p.z - right.z * crossSize,
      p.x + right.x * crossSize, p.y + 0.004, p.z + right.z * crossSize,
      p.x, p.y + 0.004, p.z,
      p.x, p.y + 0.06, p.z,
    );

    // Facing direction arrow
    const tipX = p.x + fwd.x * arrowLen;
    const tipY = p.y + 0.04;
    const tipZ = p.z + fwd.z * arrowLen;
    arrowVerts.push(
      p.x, p.y + 0.04, p.z,
      tipX, tipY, tipZ,
      tipX, tipY, tipZ,
      tipX - fwd.x * 0.04 + right.x * 0.025, tipY, tipZ - fwd.z * 0.04 + right.z * 0.025,
      tipX, tipY, tipZ,
      tipX - fwd.x * 0.04 - right.x * 0.025, tipY, tipZ - fwd.z * 0.04 - right.z * 0.025,
    );
  }

  if (arrowVerts.length) {
    const arrowGeo = new T.BufferGeometry();
    arrowGeo.setAttribute("position", new T.Float32BufferAttribute(arrowVerts, 3));
    const arrowMat = new T.LineBasicMaterial({ color: 0x22ff88, depthTest: true });
    const arrows = new T.LineSegments(arrowGeo, arrowMat);
    arrows.name = "Debug_Slot_Anchors_And_Facing";
    group.add(arrows);
  }

  // 2. Product bounds wireframes (batched into a single LineSegments for fast rendering)
  const boxVerts = [];
  const corners = Array.from({ length: 8 }, () => new T.Vector3());
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  for (const b of boundRecords) {
    const hx = b.w * 0.5;
    const hy = b.h;
    const hz = b.d * 0.5;
    corners[0].set(-hx, 0, -hz);
    corners[1].set(hx, 0, -hz);
    corners[2].set(hx, 0, hz);
    corners[3].set(-hx, 0, hz);
    corners[4].set(-hx, hy, -hz);
    corners[5].set(hx, hy, -hz);
    corners[6].set(hx, hy, hz);
    corners[7].set(-hx, hy, hz);

    for (const c of corners) {
      c.applyQuaternion(b.quat).add(b.pos);
    }
    for (const [a, c] of edges) {
      boxVerts.push(
        corners[a].x, corners[a].y, corners[a].z,
        corners[c].x, corners[c].y, corners[c].z,
      );
    }
  }

  if (boxVerts.length) {
    const boxGeo = new T.BufferGeometry();
    boxGeo.setAttribute("position", new T.Float32BufferAttribute(boxVerts, 3));
    const boxMat = new T.LineBasicMaterial({ color: 0xffb833, depthTest: true });
    const boxes = new T.LineSegments(boxGeo, boxMat);
    boxes.name = "Debug_Product_Bounds";
    group.add(boxes);
  }

  return group;
}
