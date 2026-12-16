import * as T from "three";

const IS_DEV = Boolean(import.meta?.env?.DEV);

/**
 * Validates and constructs a CylinderGeometry with explicit parameter checks.
 */
export function createValidatedCylinderGeometry(
  radiusTop,
  radiusBottom,
  height,
  radialSegments = 16,
  heightSegments = 1,
  openEnded = false,
  thetaStart = 0,
  thetaLength = Math.PI * 2,
  context = "CylinderGeometry",
) {
  if (!Number.isFinite(radiusTop) || radiusTop < 0) {
    throw new RangeError(`[${context}] Invalid radiusTop: ${radiusTop}`);
  }
  if (!Number.isFinite(radiusBottom) || radiusBottom < 0) {
    throw new RangeError(`[${context}] Invalid radiusBottom: ${radiusBottom}`);
  }
  if (!Number.isFinite(height) || height <= 0) {
    throw new RangeError(`[${context}] Invalid height: ${height}`);
  }
  if (!Number.isInteger(radialSegments) || radialSegments < 3) {
    throw new RangeError(`[${context}] Invalid radialSegments: ${radialSegments}`);
  }
  if (!Number.isInteger(heightSegments) || heightSegments < 1) {
    throw new RangeError(`[${context}] Invalid heightSegments: ${heightSegments}`);
  }
  if (!Number.isFinite(thetaStart) || !Number.isFinite(thetaLength) || thetaLength <= 0) {
    throw new RangeError(`[${context}] Invalid angular parameters: ${thetaStart}, ${thetaLength}`);
  }
  const geo = new T.CylinderGeometry(
    radiusTop,
    radiusBottom,
    height,
    radialSegments,
    heightSegments,
    openEnded,
    thetaStart,
    thetaLength,
  );
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Validates and constructs a SphereGeometry with explicit parameter checks.
 */
export function createValidatedSphereGeometry(
  radius,
  widthSegments = 16,
  heightSegments = 12,
  context = "SphereGeometry",
) {
  if (!Number.isFinite(radius) || radius <= 0) {
    throw new RangeError(`[${context}] Invalid radius: ${radius}`);
  }
  if (!Number.isInteger(widthSegments) || widthSegments < 3) {
    throw new RangeError(`[${context}] Invalid widthSegments: ${widthSegments}`);
  }
  if (!Number.isInteger(heightSegments) || heightSegments < 2) {
    throw new RangeError(`[${context}] Invalid heightSegments: ${heightSegments}`);
  }
  const geo = new T.SphereGeometry(radius, widthSegments, heightSegments);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Validates position, normal, and uv attributes and bounding volumes on a BufferGeometry.
 * Returns an array of issue objects (empty when completely valid).
 */
export function inspectGeometryAttributes(geo) {
  const issues = [];
  if (!geo?.attributes?.position) {
    issues.push({ attribute: "position", vertexIndex: -1, reason: "missing position attribute" });
    return issues;
  }
  for (const attrName of ["position", "normal", "uv"]) {
    const attr = geo.attributes[attrName];
    if (!attr?.array) continue;
    const arr = attr.array;
    const itemSize = attr.itemSize || 1;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) {
        issues.push({
          attribute: attrName,
          vertexIndex: Math.floor(i / itemSize),
          value: arr[i],
        });
        break;
      }
    }
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const bs = geo.boundingSphere;
  if (!bs || !Number.isFinite(bs.radius) || !Number.isFinite(bs.center.x) || !Number.isFinite(bs.center.y) || !Number.isFinite(bs.center.z)) {
    issues.push({ attribute: "boundingSphere", vertexIndex: -1, reason: "invalid boundingSphere" });
  }
  return issues;
}

/**
 * Development-only scene/object geometry validator (runs once at construction time, never per frame).
 */
export function validateObject3DGeometries(root, sourceLabel = "Object3D", { force = false } = {}) {
  if ((!IS_DEV && !force) || !root?.traverse) return [];
  const reports = [];
  root.traverse((obj) => {
    if (!obj.geometry) return;
    const issues = inspectGeometryAttributes(obj.geometry);
    if (issues.length) {
      const report = {
        sourceLabel,
        objectName: obj.name || "(unnamed)",
        parentName: obj.parent?.name || "(root)",
        geometryType: obj.geometry.type,
        geometryUuid: obj.geometry.uuid,
        parameters: obj.geometry.parameters || null,
        issues,
      };
      reports.push(report);
      console.error("[Geometry Validation Error]", report);
    }
  });
  return reports;
}
