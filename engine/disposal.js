export function disposeMaterial(mat) {
  if (!mat) return;
  const list = Array.isArray(mat) ? mat : [mat];
  for (const m of list) {
    if (!m) continue;
    for (const val of Object.values(m)) {
      if (val && typeof val === "object" && val.isTexture && typeof val.dispose === "function") {
        val.dispose();
      }
    }
    m.dispose?.();
  }
}

export function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === "function") {
      obj.geometry.dispose();
    }
    if (obj.material) {
      disposeMaterial(obj.material);
    }
  });
}
