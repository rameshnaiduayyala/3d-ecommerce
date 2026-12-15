import * as T from "three";
import { money } from "../../utils/currency.js";

const textureCache = new Map();
const materialCache = new Map();

function fitTextFont(ctx, text, maxWidth, startPx, minPx = 14, weight = 700) {
  let size = startPx;
  while (size > minPx) {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    if (typeof ctx.measureText !== "function") break;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  return size;
}

function drawFittedText(ctx, text, x, y, maxWidth, startPx, minPx = 14, weight = 700) {
  const str = String(text || "").trim();
  if (!str || typeof ctx.fillText !== "function") return;
  fitTextFont(ctx, str, maxWidth, startPx, minPx, weight);
  if (typeof ctx.measureText === "function" && ctx.measureText(str).width > maxWidth) {
    // Soft ellipsis only if still wider than maxWidth at minPx
    let trimmed = str;
    while (trimmed.length > 4 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    ctx.fillText(`${trimmed}…`, x, y, maxWidth);
  } else {
    ctx.fillText(str, x, y, maxWidth);
  }
}

export function createTextSignTexture(
  title,
  subtitle = "",
  {
    bg = "#171c22",
    fg = "#f7f5ef",
    accent = "#d8ad48",
    badge = "",
    width = 512,
    height = 128,
    flipY = true,
  } = {},
) {
  if (typeof document === "undefined" || !document.createElement) return null;
  const fy = Boolean(flipY);
  const cacheKey = `${width}x${height}|${bg}|${fg}|${accent}|${badge}|${title}|${subtitle}|fy:${fy ? 1 : 0}`;
  if (textureCache.has(cacheKey)) return textureCache.get(cacheKey);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Charcoal / clean background + subtle top/bottom architectural accent
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, height - 6, width, 6);

  const padX = Math.round(width * 0.06);
  const maxTextW = width - padX * 2;

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (badge) {
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.round(height * 0.16)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    if (typeof ctx.fillText === "function") {
      ctx.fillText(String(badge).toUpperCase(), width / 2, height * 0.22, maxTextW);
    }
    ctx.fillStyle = fg;
    drawFittedText(ctx, String(title || "").toUpperCase(), width / 2, height * 0.49, maxTextW, Math.round(height * 0.28), 16, 700);
    if (subtitle) {
      ctx.fillStyle = "#cfd5dc";
      drawFittedText(ctx, subtitle, width / 2, height * 0.77, maxTextW, Math.round(height * 0.18), 12, 500);
    }
  } else if (subtitle) {
    ctx.fillStyle = fg;
    drawFittedText(ctx, String(title || "").toUpperCase(), width / 2, height * 0.36, maxTextW, Math.round(height * 0.30), 16, 700);
    ctx.fillStyle = accent;
    drawFittedText(ctx, subtitle, width / 2, height * 0.72, maxTextW, Math.round(height * 0.19), 13, 600);
  } else {
    ctx.fillStyle = fg;
    drawFittedText(ctx, String(title || "").toUpperCase(), width / 2, height * 0.48, maxTextW, Math.round(height * 0.36), 18, 700);
  }

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.flipY = fy;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  textureCache.set(cacheKey, tex);
  return tex;
}

function getCachedSignMaterial(key, tex, { emissive = false, doubleSide = true } = {}) {
  const matKey = `${key}|em:${emissive ? 1 : 0}|ds:${doubleSide ? 1 : 0}`;
  if (materialCache.has(matKey)) return materialCache.get(matKey);
  const mat = emissive
    ? new T.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new T.Color("#ffffff"),
        emissiveIntensity: 0.48,
        roughness: 0.42,
        metalness: 0.1,
        side: doubleSide ? T.DoubleSide : T.FrontSide,
      })
    : new T.MeshBasicMaterial({
        map: tex,
        side: doubleSide ? T.DoubleSide : T.FrontSide,
      });
  materialCache.set(matKey, mat);
  return mat;
}

/**
 * Generates dynamic Three.js retail signage from VanomShop API data:
 * 1. Illuminated exterior storefront branding (/store)
 * 2. Entrance & Exit signage
 * 3. Suspended overhead department signs with aisle numbers
 * 4. Modern rack headers & category section labels
 */
export function buildDynamicStoreSignage({ storeSettings = null, rackAssignments = null, isExpressStore = true } = {}) {
  const group = new T.Group();
  group.name = "MarketLane_DynamicSignage";

  // 1. Illuminated Exterior Storefront Branding
  const storefrontTitle = storeSettings?.storeName || "Vanom";
  {
    const tex = createTextSignTexture(
      storefrontTitle,
      storeSettings?.storeTagline || "",
      { bg: "#14181e", fg: "#faf8ef", accent: "#d8ad48", width: 1024, height: 192 },
    );
    if (tex) {
      const signGeo = isExpressStore ? new T.PlaneGeometry(5.0, 0.68) : new T.PlaneGeometry(7.2, 0.9);
      const signMat = getCachedSignMaterial(`storefront|${storefrontTitle}|${storeSettings?.storeTagline || ""}`, tex, {
        emissive: true,
        doubleSide: false,
      });
      const signMesh = new T.Mesh(signGeo, signMat);
      signMesh.name = "Dynamic_Storefront_Sign";
      signMesh.position.set(0, isExpressStore ? 3.28 : 4.3, isExpressStore ? 8.48 : 25.2);
      group.add(signMesh);
    }
  }

  // 2. Entrance & Exit Signage
  const doorSignGeo = new T.PlaneGeometry(0.84, 0.18);
  const entranceTex = createTextSignTexture("ENTRANCE", "WELCOME", {
    bg: "#161b22",
    fg: "#faf8ef",
    accent: "#49b675",
    width: 512,
    height: 112,
  });
  if (entranceTex) {
    const entMesh = new T.Mesh(doorSignGeo, getCachedSignMaterial("entrance", entranceTex, { emissive: true, doubleSide: false }));
    entMesh.name = "Dynamic_Entrance_Sign";
    entMesh.position.set(0, 2.58, isExpressStore ? 8.135 : 25.15);
    group.add(entMesh);
  }
  const exitTex = createTextSignTexture("EXIT", "THANK YOU FOR SHOPPING", {
    bg: "#161b22",
    fg: "#faf8ef",
    accent: "#d8ad48",
    width: 512,
    height: 112,
  });
  if (exitTex) {
    const exitMesh = new T.Mesh(doorSignGeo, getCachedSignMaterial("exit", exitTex, { emissive: true, doubleSide: false }));
    exitMesh.name = "Dynamic_Exit_Sign";
    exitMesh.position.set(0, 2.58, isExpressStore ? 7.86 : 24.6);
    exitMesh.rotation.y = Math.PI;
    group.add(exitMesh);
  }

  // 3. Suspended Department Signs + Aisle Numbers + Rack Headers & Category Labels
  if (rackAssignments && rackAssignments.size > 0) {
    const rackHeaderGeo = new T.PlaneGeometry(0.84, 0.16);
    const deptBladeGeo = new T.PlaneGeometry(1.36, 0.28);
    const rodGeo = new T.CylinderGeometry(0.006, 0.006, 0.44, 6);
    const rodMat = new T.MeshStandardMaterial({ color: "#22272e", roughness: 0.4, metalness: 0.75 });

    // Assign stable sequential aisle numbers per unique department
    const deptGroups = new Map();
    let aisleCounter = 1;
    for (const info of rackAssignments.values()) {
      const deptKey = info.departmentId || info.departmentName;
      if (!deptGroups.has(deptKey)) {
        deptGroups.set(deptKey, {
          aisleNumber: String(aisleCounter++).padStart(2, "0"),
          departmentName: info.departmentName || "Department",
          positions: [],
        });
      }
      if (Array.isArray(info.position)) {
        deptGroups.get(deptKey).positions.push(info.position);
      }
    }

    // Create 1 overhead suspended blade sign per department
    for (const [deptKey, deptInfo] of deptGroups.entries()) {
      if (!deptInfo.positions.length) continue;
      const sum = deptInfo.positions.reduce(
        (acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]],
        [0, 0, 0],
      );
      const cx = sum[0] / deptInfo.positions.length;
      const cz = sum[2] / deptInfo.positions.length;
      const bladeTex = createTextSignTexture(deptInfo.departmentName, "", {
        badge: `AISLE ${deptInfo.aisleNumber}`,
        bg: "#171c22",
        fg: "#faf8ef",
        accent: "#d8ad48",
        width: 640,
        height: 160,
      });
      if (!bladeTex) continue;
      const bladeMat = getCachedSignMaterial(`dept_blade|${deptKey}|${deptInfo.aisleNumber}`, bladeTex, {
        emissive: true,
        doubleSide: false,
      });
      const bladeGroup = new T.Group();
      bladeGroup.name = `Dynamic_SuspendedDept_${deptKey}`;
      bladeGroup.position.set(cx, 3.08, cz);
      const bladeFront = new T.Mesh(deptBladeGeo, bladeMat);
      bladeFront.position.z = 0.004;
      const bladeBack = new T.Mesh(deptBladeGeo, bladeMat);
      bladeBack.position.z = -0.004;
      bladeBack.rotation.y = Math.PI;
      bladeGroup.add(bladeFront, bladeBack);
      group.add(bladeGroup);

      for (const rx of [-0.52, 0.52]) {
        const rod = new T.Mesh(rodGeo, rodMat);
        rod.position.set(cx + rx, 3.38, cz);
        group.add(rod);
      }
    }

    // Create rack header & category section label per allocated rack
    for (const info of rackAssignments.values()) {
      const deptKey = info.departmentId || info.departmentName;
      const aisleNo = deptGroups.get(deptKey)?.aisleNumber || "01";
      const headerTitle = info.sectionName || info.departmentName || "Section";
      const headerSub = `AISLE ${aisleNo} · ${info.departmentName || ""}`;
      const labelKey = `rack|${aisleNo}|${info.departmentName}|${headerTitle}`;
      const tex = createTextSignTexture(headerTitle, headerSub, {
        bg: "#1b2027",
        fg: "#faf8ef",
        accent: "#d8ad48",
        width: 512,
        height: 112,
      });
      if (!tex) continue;
      const mat = getCachedSignMaterial(labelKey, tex, { emissive: false, doubleSide: false });
      const plaqueGroup = new T.Group();
      plaqueGroup.name = `Dynamic_RackSign_${info.rackId}`;
      const [px, , pz] = info.position || [0, 0, 0];
      plaqueGroup.position.set(px, 2.20, pz);
      if (Array.isArray(info.rotation)) {
        plaqueGroup.rotation.y = info.rotation[1] || 0;
      }
      const pFront = new T.Mesh(rackHeaderGeo, mat);
      pFront.position.z = 0.004;
      const pBack = new T.Mesh(rackHeaderGeo, mat);
      pBack.position.z = -0.004;
      pBack.rotation.y = Math.PI;
      plaqueGroup.add(pFront, pBack);
      group.add(plaqueGroup);
    }
  }

  return group;
}

function createDigitalPriceLabelTexture(rec) {
  if (typeof document === "undefined" || !document.createElement) return null;
  const price = Number(rec.price ?? 0);
  const oldPrice = rec.oldPrice != null ? Number(rec.oldPrice) : null;
  const hasDiscount = Number.isFinite(oldPrice) && oldPrice > price && price > 0;
  const pctOff = hasDiscount ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;
  const savings = hasDiscount ? oldPrice - price : 0;
  const badge = hasDiscount && pctOff >= 1
    ? `SAVE ${pctOff}%`
    : hasDiscount
      ? "SPECIAL OFFER"
      : rec.isBestSeller
        ? "BEST SELLER"
        : rec.isNew
          ? "NEW"
          : "";
  const badgeColor = hasDiscount ? "#b93822" : rec.isBestSeller ? "#b87c18" : "#1d6f42";
  const key = `esl|${rec.productId ?? rec.id ?? ""}|${price}|${oldPrice ?? ""}|${rec.currency || ""}|${badge}|${rec.isSpecialOffer ? 1 : 0}|${rec.name || ""}`;
  if (textureCache.has(key)) return { key, tex: textureCache.get(key) };

  const width = 256;
  const height = 88;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Yellow supermarket price label (with crimson border highlight on Special Offers)
  ctx.fillStyle = hasDiscount && rec.isSpecialOffer ? "#b93822" : "#e6dfd2";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = hasDiscount ? "#fff3b0" : "#f7dc4f";
  ctx.fillRect(4, 4, width - 8, height - 8);

  if (badge) {
    ctx.fillStyle = badgeColor;
    ctx.fillRect(4, 4, 108, 22);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (typeof ctx.fillText === "function") ctx.fillText(badge, 58, 15, 100);
  }

  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  if (hasDiscount) {
    ctx.fillStyle = "#5c646d";
    ctx.font = "600 13px system-ui, -apple-system, sans-serif";
    const oldStr = money(oldPrice, rec.currency);
    if (typeof ctx.fillText === "function") ctx.fillText(oldStr, width - 10, 15, 92);
    if (typeof ctx.measureText === "function" && typeof ctx.moveTo === "function") {
      const tw = Math.min(92, ctx.measureText(oldStr).width);
      ctx.strokeStyle = "#b93822";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(width - 10 - tw, 15);
      ctx.lineTo(width - 10, 15);
      ctx.stroke();
    }
    if (savings > 0) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#9c2614";
      ctx.font = "700 11px system-ui, -apple-system, sans-serif";
      if (typeof ctx.fillText === "function") {
        ctx.fillText(`SAVE ${money(savings, rec.currency)}`, 10, 39, 104);
      }
      ctx.textAlign = "right";
    }
  }

  ctx.fillStyle = "#14181f";
  ctx.font = "800 28px system-ui, -apple-system, sans-serif";
  if (typeof ctx.fillText === "function") {
    ctx.fillText(money(price, rec.currency), width - 10, 42, width - 118);
  }

  ctx.textAlign = "left";
  ctx.fillStyle = "#3a4048";
  drawFittedText(ctx, String(rec.name || ""), 10, 70, width - 20, 15, 11, 600);

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return { key, tex };
}

/**
 * Generates lightweight cached digital shelf-edge price label plaques for stocked shelf levels.
 */
export function buildShelfPriceLabels(priceLabelRecords = []) {
  const group = new T.Group();
  group.name = "MarketLane_DynamicPriceLabels";
  if (!priceLabelRecords.length || typeof document === "undefined") return group;

  const geo = new T.PlaneGeometry(0.12, 0.04);
  const fwd = new T.Vector3();

  for (const rec of priceLabelRecords) {
    const built = createDigitalPriceLabelTexture(rec);
    if (!built?.tex) continue;
    const mat = getCachedSignMaterial(built.key, built.tex, { emissive: false, doubleSide: false });
    const label = new T.Mesh(geo, mat);
    fwd.set(0, 0, 1).applyQuaternion(rec.quat).normalize();
    label.position.copy(rec.pos).addScaledVector(fwd, rec.labelFwdOffset ?? 0.065);
    label.position.y += rec.labelYOffset ?? -0.018;
    label.quaternion.copy(rec.quat);
    group.add(label);
  }
  return group;
}
