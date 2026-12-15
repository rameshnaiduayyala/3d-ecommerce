import * as T from "three";

// One metre of surface per tile. The Blender geometry stays unchanged apart
// from UVs on the two untextured, horizontal surfaces.
function tilePbrMaps(pavement) {
  if (typeof document === "undefined" || !document.createElement) return {};
  const size = 256;
  const cAlb = document.createElement("canvas");
  const cNrm = document.createElement("canvas");
  const cRgh = document.createElement("canvas");
  cAlb.width = cAlb.height = cNrm.width = cNrm.height = cRgh.width = cRgh.height = size;

  const ctxA = cAlb.getContext("2d");
  const ctxN = cNrm.getContext("2d");
  const ctxR = cRgh.getContext("2d");
  const pA = ctxA.createImageData(size, size);
  const pN = ctxN.createImageData(size, size);
  const pR = ctxR.createImageData(size, size);

  let seed = 327;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = (y * size + x) * 4;
      const seamX = pavement ? (x + (y >= 128 ? 128 : 0)) % 256 : x % 128;
      const seamY = y % 128;
      const seam = seamX < 3 || seamY < 3;
      const base = pavement ? 150 : 187;
      const noise = random() - 0.5;
      const value = base + (pavement ? 16 : 5) * noise + (seam ? (pavement ? -34 : -22) : 0) + ((x >> 7) ^ (y >> 7)) * 3;

      pA.data[index] = value + 4;
      pA.data[index + 1] = value + 2;
      pA.data[index + 2] = value - 3;
      pA.data[index + 3] = 255;

      // Normal map: subtle grout bevel + micro stone grain
      let nx = 128 + noise * (pavement ? 22 : 6);
      let ny = 128 + (random() - 0.5) * (pavement ? 22 : 6);
      if (seamX === 0) nx = 96;
      else if (seamX === 2) nx = 160;
      if (seamY === 0) ny = 96;
      else if (seamY === 2) ny = 160;
      pN.data[index] = nx;
      pN.data[index + 1] = ny;
      pN.data[index + 2] = 255;
      pN.data[index + 3] = 255;

      // Roughness map: subtle honed commercial porcelain variation (0.29-0.37) and matte grout (0.89)
      const rVal = seam
        ? 226
        : pavement
          ? 220 + noise * 24
          : 78 + noise * 16 + ((x >> 7) ^ (y >> 7)) * 7;
      pR.data[index] = rVal;
      pR.data[index + 1] = rVal;
      pR.data[index + 2] = rVal;
      pR.data[index + 3] = 255;
    }
  }

  ctxA.putImageData(pA, 0, 0);
  ctxN.putImageData(pN, 0, 0);
  ctxR.putImageData(pR, 0, 0);

  const map = new T.CanvasTexture(cAlb);
  map.colorSpace = T.SRGBColorSpace;
  const normalMap = new T.CanvasTexture(cNrm);
  normalMap.colorSpace = T.NoColorSpace;
  const roughnessMap = new T.CanvasTexture(cRgh);
  roughnessMap.colorSpace = T.NoColorSpace;

  for (const t of [map, normalMap, roughnessMap]) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
  }
  return { map, normalMap, roughnessMap };
}

export function finishFloor(mesh, pavement) {
  const material = mesh.material;
  if (material.map) return;
  const geometry = mesh.geometry.clone();
  const position = geometry.attributes.position;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = position.getX(i) / (pavement ? 2.4 : 1.6);
    uv[i * 2 + 1] = position.getZ(i) / (pavement ? 2.4 : 1.6);
  }
  geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
  mesh.geometry = geometry;

  const { map, normalMap, roughnessMap } = tilePbrMaps(pavement);
  if (map) material.map = map;
  if (normalMap) {
    material.normalMap = normalMap;
    material.normalScale?.set?.(pavement ? 0.45 : 0.25, pavement ? 0.45 : 0.25);
  }
  if (roughnessMap) material.roughnessMap = roughnessMap;
  material.color.set(pavement ? 0xffffff : 0xf4f5f6);
  material.roughness = 1.0;
  material.metalness = pavement ? 0 : 0.04;
  if (material.isMeshPhysicalMaterial) {
    material.clearcoat = pavement ? 0.0 : 0.14;
    material.clearcoatRoughness = 0.36;
  }
  material.envMapIntensity = pavement ? 0.24 : 0.66;
  material.needsUpdate = true;
}

let contactMaterial;
let contactGeo;
export function getContactShadowMaterial() {
  if (!contactMaterial) {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const ctx = c.getContext("2d");
    const data = ctx.createImageData(96, 96);
    for (let j = 0; j < 96; j++) {
      for (let i = 0; i < 96; i++) {
        const dx = Math.max(0, (Math.abs((i + 0.5) / 48 - 1) - 0.51) / 0.49);
        const dz = Math.max(0, (Math.abs((j + 0.5) / 48 - 1) - 0.51) / 0.49);
        data.data[(j * 96 + i) * 4 + 3] = Math.round(75 * Math.max(0, 1 - Math.hypot(dx, dz)) ** 2);
      }
    }
    ctx.putImageData(data, 0, 0);
    contactMaterial = new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      toneMapped: false,
    });
  }
  return contactMaterial;
}

export function contactShadow(parent, x, y, z, width, depth, rotY = 0) {
  const mat = getContactShadowMaterial();
  if (!contactGeo) contactGeo = new T.PlaneGeometry(1, 1);
  const shadow = new T.Mesh(contactGeo, mat);
  shadow.userData.assetUrl = "procedural:contactShadow";
  shadow.userData.assetCategory = "procedural";
  shadow.position.set(x, y, z);
  shadow.scale.set(width, depth, 1);
  shadow.rotation.order = "YXZ";
  shadow.rotation.y = rotY;
  shadow.rotation.x = -Math.PI / 2;
  parent.add(shadow);
}
