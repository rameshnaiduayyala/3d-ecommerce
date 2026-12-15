import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const materialCache = new Map();
function material(color, roughness = 0.85, metalness = 0) {
  const key = `${color}|${roughness}|${metalness}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new T.MeshStandardMaterial({ color, roughness, metalness }));
  }
  return materialCache.get(key);
}

function box(parent, name, width, height, depth, x, y, z, mat) {
  const mesh = new T.Mesh(new T.BoxGeometry(width, height, depth), mat);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.castShadow = height > 0.25 && !name.startsWith("Neighbor_");
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function surfaceTexture(base, fleck) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  let seed = 27;
  for (let i = 0; i < 1000; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = seed & 127;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const y = seed & 127;
    ctx.fillStyle = fleck;
    ctx.fillRect(x, y, 1, 1);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(14, 5);
  texture.anisotropy = 4;
  return texture;
}

function tree(parent, x, z) {
  const trunk = material("#655747");
  const foliage = material("#3f684d");
  const darkFoliage = material("#315840");
  const stem = new T.Mesh(new T.CylinderGeometry(0.09, 0.13, 1.9, 7), trunk);
  stem.position.set(x, 1, z);
  stem.castShadow = true;
  parent.add(stem);
  const crownGeo = new T.IcosahedronGeometry(1, 1);
  for (const [dx, dy, dz, scale, mat] of [
    [0, 2.45, 0, 0.9, foliage],
    [-0.48, 2.2, 0.06, 0.58, darkFoliage],
    [0.44, 2.14, -0.12, 0.63, foliage],
  ]) {
    const crown = new T.Mesh(crownGeo, mat);
    crown.position.set(x + dx, dy, z + dz);
    crown.scale.setScalar(scale);
    crown.castShadow = true;
    parent.add(crown);
  }
}

function neighbor(parent, x, z, width, height, color) {
  const wall = material(color);
  const stone = material("#c5c3b9");
  const frame = material("#34444a", 0.48, 0.35);
  const glass = material("#71949b", 0.24, 0.18);
  box(parent, "Neighbor_Building", width, height, 7, x, height / 2, z, wall);
  box(parent, "Neighbor_RoofEdge", width + 0.28, 0.18, 7.25, x, height + 0.03, z, stone);
  const front = z - 3.53;
  box(parent, "Neighbor_Shopfront", width - 1, 2.15, 0.055, x, 1.35, front, frame);
  box(parent, "Neighbor_ShopGlass", width - 1.2, 1.85, 0.065, x, 1.35, front - 0.045, glass);
  box(parent, "Neighbor_SignBand", width - 0.5, 0.48, 0.11, x, 2.64, front - 0.06, frame);
  for (let row = 0; row < Math.max(1, Math.floor((height - 3.5) / 1.55)); row++) {
    for (let col = -1; col <= 1; col++) {
      const wx = x + col * (width / 3.8);
      const wy = 3.8 + row * 1.55;
      box(parent, "Neighbor_WindowFrame", 0.95, 1.12, 0.085, wx, wy, front - 0.055, frame);
      box(parent, "Neighbor_WindowGlass", 0.79, 0.96, 0.09, wx, wy, front - 0.11, glass);
      box(parent, "Neighbor_WindowSill", 1.1, 0.08, 0.19, wx, wy - 0.59, front - 0.12, stone);
    }
  }
}

/** Lightweight, reusable streetscape beyond the shopper's navigable store plot. */
export function createStoreSurroundings({ entrance }) {
  const group = new T.Group();
  group.name = "Store_Surrounding_Block";
  group.position.set(entrance.x, 0, entrance.z);

  const pavementTexture = surfaceTexture("#a4a6a1", "rgba(48,55,53,.13)");
  const asphaltTexture = surfaceTexture("#41484a", "rgba(190,192,186,.12)");
  const pavement = new T.MeshStandardMaterial({ color: "#ffffff", map: pavementTexture, roughness: 0.94 });
  const asphalt = new T.MeshStandardMaterial({ color: "#ffffff", map: asphaltTexture, roughness: 0.98 });
  const line = material("#dfd8c8");
  const curb = material("#9a9e98");

  // Existing Blender pavement ends around z +5; this continues it into a street.
  box(group, "Public_Sidewalk", 80, 0.08, 3.6, 0, -0.07, 6.15, pavement);
  box(group, "Street_Curb", 80, 0.18, 0.2, 0, -0.08, 7.95, curb);
  box(group, "Two_Lane_Road", 80, 0.07, 10, 0, -0.16, 13.05, asphalt);
  box(group, "Opposite_Curb", 80, 0.18, 0.2, 0, -0.08, 18.15, curb);
  box(group, "Opposite_Sidewalk", 80, 0.08, 3, 0, -0.07, 19.7, pavement);

  for (let x = -36; x <= 36; x += 6) {
    box(group, "Road_Center_Dash", 2.8, 0.012, 0.08, x, -0.113, 13.05, line);
  }
  for (let x = -1.8; x <= 1.8; x += 0.6) {
    box(group, "Pedestrian_Crossing", 0.32, 0.012, 3.5, x, -0.113, 9.7, line);
  }

  neighbor(group, -16.2, 2.8, 8.2, 7.3, "#b5a99a");
  neighbor(group, 16.2, 2.5, 8.3, 6.4, "#aeb6b0");
  neighbor(group, -15, 26, 9, 8.2, "#b6afa2");
  neighbor(group, -4.8, 26, 8.4, 6.9, "#a5b3b0");
  neighbor(group, 5.2, 26, 8.8, 7.7, "#c1b4a5");
  neighbor(group, 15.5, 26, 8.8, 6.8, "#aeb8b2");

  for (const x of [-11, 10.5]) tree(group, x, 6.1);
  for (const x of [-19, -6, 7, 19]) tree(group, x, 19.3);

  const postMat = material("#384546", 0.42, 0.45);
  const lampMat = new T.MeshStandardMaterial({ color: "#eee7d4", emissive: "#fff0c8", emissiveIntensity: 0.8 });
  for (const x of [-12, 12]) {
    box(group, "Streetlight_Post", 0.09, 4.1, 0.09, x, 2.05, 6.85, postMat);
    box(group, "Streetlight_Arm", 0.72, 0.08, 0.08, x + 0.31, 4.08, 6.85, postMat);
    box(group, "Streetlight_Lamp", 0.48, 0.045, 0.13, x + 0.5, 4.01, 6.85, lampMat);
  }

  // Bake repeated static boxes into material batches to keep the backdrop cheap.
  const batches = new Map();
  for (const mesh of [...group.children]) {
    if (!mesh.isMesh || mesh.geometry.type !== "BoxGeometry") continue;
    mesh.updateMatrix();
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrix);
    const batch = batches.get(mesh.material) || { geometries: [], shadow: false };
    batch.geometries.push(geometry);
    batch.shadow ||= mesh.castShadow;
    batches.set(mesh.material, batch);
    group.remove(mesh);
    mesh.geometry.dispose();
  }
  for (const [mat, batch] of batches) {
    const geometry = mergeGeometries(batch.geometries, false);
    for (const part of batch.geometries) part.dispose();
    if (!geometry) continue;
    const mesh = new T.Mesh(geometry, mat);
    mesh.name = "Streetscape_Batch";
    mesh.castShadow = batch.shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
