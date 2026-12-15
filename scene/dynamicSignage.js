import * as T from "three";

function createTextSignTexture(title, subtitle = "", { bg = "#171c22", fg = "#f7f5ef", accent = "#d8ad48", width = 512, height = 128 } = {}) {
  if (typeof document === "undefined" || !document.createElement) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, height - 6, width, 6);

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (subtitle) {
    ctx.font = "700 38px system-ui, -apple-system, sans-serif";
    ctx.fillText(String(title || "").toUpperCase().slice(0, 26), width / 2, height * 0.38);
    ctx.fillStyle = accent;
    ctx.font = "600 22px system-ui, -apple-system, sans-serif";
    ctx.fillText(String(subtitle || "").slice(0, 34), width / 2, height * 0.72);
  } else {
    ctx.font = "700 46px system-ui, -apple-system, sans-serif";
    ctx.fillText(String(title || "").toUpperCase().slice(0, 22), width / 2, height * 0.48);
  }

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates dynamic Three.js signage for:
 * 1. Exterior storefront fascia (from live /store storeName + storeTagline)
 * 2. Department & child-section rack headers (from /categories/tree allocation)
 */
export function buildDynamicStoreSignage({ storeSettings = null, rackAssignments = null, isExpressStore = true } = {}) {
  const group = new T.Group();
  group.name = "MarketLane_DynamicSignage";

  // 1. Dynamic Exterior Storefront Sign (updates storeName without Blender re-export)
  if (storeSettings?.storeName) {
    const tex = createTextSignTexture(
      storeSettings.storeName,
      storeSettings.storeTagline || "",
      { width: 1024, height: 192 },
    );
    if (tex) {
      const signGeo = isExpressStore ? new T.PlaneGeometry(4.8, 0.58) : new T.PlaneGeometry(7.2, 0.9);
      const signMat = new T.MeshBasicMaterial({ map: tex });
      const signMesh = new T.Mesh(signGeo, signMat);
      signMesh.name = "Dynamic_Storefront_Sign";
      if (isExpressStore) {
        signMesh.position.set(0, 3.26, 8.175);
      } else {
        signMesh.position.set(0, 4.3, 25.2);
      }
      group.add(signMesh);
    }
  }

  // 2. Dynamic Shelf / Department Section Signage (1 compact plaque per allocated rack)
  if (rackAssignments && rackAssignments.size > 0) {
    const signGeo = new T.PlaneGeometry(0.76, 0.18);
    const seen = new Map();
    for (const info of rackAssignments.values()) {
      const labelKey = `${info.departmentName}|${info.sectionName}`;
      let mat = seen.get(labelKey);
      if (!mat) {
        const tex = createTextSignTexture(info.departmentName, info.sectionName, {
          bg: "#1e242c",
          fg: "#faf8ef",
          accent: "#e2b857",
          width: 512,
          height: 128,
        });
        if (!tex) continue;
        mat = new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide });
        seen.set(labelKey, mat);
      }
      const plaque = new T.Mesh(signGeo, mat);
      plaque.name = `Dynamic_RackSign_${info.rackId}`;
      const [px, , pz] = info.position || [0, 0, 0];
      plaque.position.set(px, 2.26, pz);
      group.add(plaque);
    }
  }

  return group;
}
