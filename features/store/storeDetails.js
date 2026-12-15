import * as T from "three";
import { createTextSignTexture } from "./dynamicSignage.js";

function makeCanvasTex(width, height, drawFn, { repeat = null, srgb = true } = {}) {
  if (typeof document === "undefined" || !document.createElement) return null;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  drawFn(ctx, width, height);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  if (repeat) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createClockTexture() {
  return makeCanvasTex(256, 256, (ctx, W, H) => {
    const cx = W * 0.5;
    const cy = H * 0.5;
    const r = W * 0.45;
    ctx.fillStyle = "#f4f2ec";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Hour & minute ticks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const inner = i % 3 === 0 ? r * 0.76 : r * 0.82;
      const outer = r * 0.92;
      ctx.strokeStyle = "#1f242b";
      ctx.lineWidth = i % 3 === 0 ? 4.5 : 2.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }

    // Minimal analog hands (10:10 architectural staging)
    ctx.lineCap = "round";
    ctx.strokeStyle = "#171b21";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - r * 0.46, cy - r * 0.24);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * 0.62, cy - r * 0.34);
    ctx.stroke();

    ctx.strokeStyle = "#c0392b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * 0.14, cy + r * 0.72);
    ctx.stroke();

    ctx.fillStyle = "#171b21";
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function createWelcomeMatTextures(storeName = "Vanom") {
  const map = makeCanvasTex(512, 256, (ctx, W, H) => {
    ctx.fillStyle = "#22262c";
    ctx.fillRect(0, 0, W, H);
    // Ribbed charcoal commercial coir texture
    for (let y = 0; y < H; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? "#2a2f37" : "#1d2026";
      ctx.fillRect(0, y, W, 3);
    }
    ctx.strokeStyle = "#8a7545";
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, W - 36, H - 36);

    ctx.fillStyle = "#cfc6b2";
    ctx.font = "700 22px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (typeof ctx.fillText === "function") {
      ctx.fillText(`WELCOME TO ${String(storeName || "VANOM").toUpperCase()}`, W * 0.5, H * 0.5, W - 80);
    }
  });
  return { map };
}

function createEmergencyExitTexture(label = "EXIT", arrow = "") {
  return makeCanvasTex(256, 96, (ctx, W, H) => {
    ctx.fillStyle = "#145c36";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#d9f5e3";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, W - 8, H - 8);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 34px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const text = arrow ? `${label} ${arrow}` : label;
    if (typeof ctx.fillText === "function") {
      ctx.fillText(text, W * 0.5, H * 0.5, W - 24);
    }
  });
}

function createPlantFoliageTexture() {
  return makeCanvasTex(256, 256, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const leaves = [
      { cx: 128, cy: 136, rx: 22, ry: 95, rot: 0.0, col: "#3d6241" },
      { cx: 92, cy: 142, rx: 20, ry: 82, rot: -0.34, col: "#4a734b" },
      { cx: 164, cy: 142, rx: 20, ry: 82, rot: 0.34, col: "#355739" },
      { cx: 66, cy: 160, rx: 18, ry: 68, rot: -0.62, col: "#547f53" },
      { cx: 190, cy: 160, rx: 18, ry: 68, rot: 0.62, col: "#456c47" },
    ];
    for (const lf of leaves) {
      ctx.save();
      ctx.translate(lf.cx, lf.cy);
      ctx.rotate(lf.rot);
      ctx.fillStyle = lf.col;
      ctx.beginPath();
      ctx.ellipse(0, 0, lf.rx, lf.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#6e996b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -lf.ry * 0.85);
      ctx.lineTo(0, lf.ry * 0.85);
      ctx.stroke();
      ctx.restore();
    }
  });
}

/**
 * Adds final lightweight, realistic retail environmental details to the compact supermarket:
 * CCTV cameras, ceiling smoke detectors & sprinklers, fire extinguishers, emergency exit signs,
 * wall clock, entrance EAS security gates, basket collection stand, welcome mat, indoor plants,
 * and small customer information signs.
 */
export function buildStoreEnvironmentalDetails({
  set,
  solid = null,
  contactShadow = null,
  storeSettings = null,
  isExpressStore = true,
} = {}) {
  const root = new T.Group();
  root.name = "MarketLane_EnvironmentalDetails";
  if (!isExpressStore) {
    root.visible = false;
    set?.add?.(root);
    return root;
  }

  // Shared materials (optimized draw state reuse)
  const brushedSteelMat = new T.MeshStandardMaterial({ color: "#8e96a0", roughness: 0.34, metalness: 0.82 });
  const darkMetalMat = new T.MeshStandardMaterial({ color: "#22272f", roughness: 0.38, metalness: 0.72 });
  const whiteTrimMat = new T.MeshStandardMaterial({ color: "#d5d9df", roughness: 0.42, metalness: 0.16 });
  const cctvDomeMat = new T.MeshPhysicalMaterial({
    color: "#14181f",
    roughness: 0.12,
    metalness: 0.1,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
  });
  const extRedMat = new T.MeshStandardMaterial({ color: "#b6241d", roughness: 0.32, metalness: 0.28 });
  const brassMat = new T.MeshStandardMaterial({ color: "#c99f3f", roughness: 0.3, metalness: 0.86 });
  const ceramicMat = new T.MeshStandardMaterial({ color: "#2c3138", roughness: 0.76, metalness: 0.05 });
  const soilMat = new T.MeshStandardMaterial({ color: "#2e241c", roughness: 0.94, metalness: 0.0 });
  const basketMat = new T.MeshStandardMaterial({ color: "#252b34", roughness: 0.48, metalness: 0.12 });
  const gateAcrylicMat = new T.MeshPhysicalMaterial({
    color: "#c9d6e0",
    transparent: true,
    opacity: 0.32,
    roughness: 0.12,
    metalness: 0.05,
  });

  const dummy = new T.Object3D();

  // 1. Additional Ceiling CCTV Domes (complementing existing right-entrance dome at [4.65, 3.44, 6.55])
  const cctvPositions = [
    [-4.4, 3.51, 5.2],
    [-4.6, 3.51, -5.8],
    [4.6, 3.51, -5.8],
  ];
  const cctvMountGeo = new T.CylinderGeometry(0.068, 0.075, 0.05, 14);
  const cctvDomeGeo = new T.SphereGeometry(0.058, 14, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  const cctvMountIM = new T.InstancedMesh(cctvMountGeo, whiteTrimMat, cctvPositions.length);
  const cctvDomeIM = new T.InstancedMesh(cctvDomeGeo, cctvDomeMat, cctvPositions.length);
  cctvMountIM.name = "Env_CCTV_Mounts";
  cctvDomeIM.name = "Env_CCTV_Domes";
  cctvPositions.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cctvMountIM.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, y - 0.015, z);
    dummy.updateMatrix();
    cctvDomeIM.setMatrixAt(i, dummy.matrix);
  });
  root.add(cctvMountIM, cctvDomeIM);

  // 2. Ceiling Smoke Detectors & Fire Sprinklers (complementing existing center detector & 4 sprinklers)
  const detectorCoords = [
    [0, 3.53, 5.2],
    [0, 3.53, -5.4],
  ];
  const detGeo = new T.CylinderGeometry(0.065, 0.072, 0.032, 14);
  const detIM = new T.InstancedMesh(detGeo, whiteTrimMat, detectorCoords.length);
  detIM.name = "Env_SmokeDetectors";
  detectorCoords.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    detIM.setMatrixAt(i, dummy.matrix);
  });
  root.add(detIM);

  const sprinklerCoords = [
    [-3.4, 3.53, -5.5],
    [3.4, 3.53, -5.5],
    [-3.4, 3.53, 5.5],
    [3.4, 3.53, 5.5],
    [-2.2, 3.53, 0.0],
    [2.2, 3.53, 0.0],
  ];
  const sprMountGeo = new T.CylinderGeometry(0.032, 0.036, 0.016, 10);
  const sprHeadGeo = new T.CylinderGeometry(0.01, 0.014, 0.034, 8);
  const sprMountIM = new T.InstancedMesh(sprMountGeo, brushedSteelMat, sprinklerCoords.length);
  const sprHeadIM = new T.InstancedMesh(sprHeadGeo, brassMat, sprinklerCoords.length);
  sprMountIM.name = "Env_SprinklerMounts";
  sprHeadIM.name = "Env_SprinklerHeads";
  sprinklerCoords.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sprMountIM.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, y - 0.022, z);
    dummy.updateMatrix();
    sprHeadIM.setMatrixAt(i, dummy.matrix);
  });
  root.add(sprMountIM, sprHeadIM);

  // 3. Fire Extinguishers (wall-mounted in clear perimeter bays)
  const extCylGeo = new T.CylinderGeometry(0.072, 0.072, 0.44, 14);
  const extCapGeo = new T.CylinderGeometry(0.022, 0.048, 0.06, 12);
  const extBracketGeo = new T.BoxGeometry(0.04, 0.36, 0.03);
  const extHoseGeo = new T.CylinderGeometry(0.009, 0.009, 0.32, 6);
  const extSignGeo = new T.PlaneGeometry(0.18, 0.22);
  const extSignTex = createTextSignTexture("FIRE", "EXTINGUISHER", {
    bg: "#a81f1a",
    fg: "#ffffff",
    accent: "#ffffff",
    width: 256,
    height: 256,
  });
  const extSignMat = extSignTex
    ? new T.MeshStandardMaterial({ map: extSignTex, roughness: 0.45 })
    : extRedMat;

  const extinguisherSpots = [
    { name: "Env_FireExtinguisher_Checkout", pos: [-5.88, 0.96, 6.25], rotY: Math.PI / 2 },
    { name: "Env_FireExtinguisher_Rear", pos: [5.88, 0.96, -6.2], rotY: -Math.PI / 2 },
  ];
  for (const cfg of extinguisherSpots) {
    const g = new T.Group();
    g.name = cfg.name;
    g.position.set(...cfg.pos);
    g.rotation.y = cfg.rotY;

    const bracket = new T.Mesh(extBracketGeo, darkMetalMat);
    bracket.position.z = -0.06;
    const body = new T.Mesh(extCylGeo, extRedMat);
    const valve = new T.Mesh(extCapGeo, brassMat);
    valve.position.y = 0.25;
    const hose = new T.Mesh(extHoseGeo, darkMetalMat);
    hose.position.set(0.065, 0.04, 0.02);
    hose.rotation.z = -0.14;
    const sign = new T.Mesh(extSignGeo, extSignMat);
    sign.position.set(0, 0.62, -0.075);

    g.add(bracket, body, valve, hose, sign);
    root.add(g);
  }

  // 4. Emergency Exit Signs (illuminated green architectural exit signs)
  const exitHousingGeo = new T.BoxGeometry(0.54, 0.20, 0.045);
  const exitFaceGeo = new T.PlaneGeometry(0.50, 0.17);
  const exitConfigs = [
    { name: "Env_EmergencyExit_Front", pos: [0, 2.86, 7.88], rotY: Math.PI, label: "EXIT", arrow: "" },
    { name: "Env_EmergencyExit_Rear", pos: [0, 2.92, -7.88], rotY: 0, label: "EXIT", arrow: "→" },
  ];
  for (const cfg of exitConfigs) {
    const tex = createEmergencyExitTexture(cfg.label, cfg.arrow);
    const faceMat = tex
      ? new T.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: new T.Color("#d9ffea"),
          emissiveIntensity: 0.44,
          roughness: 0.3,
        })
      : new T.MeshStandardMaterial({ color: "#197244", emissive: "#197244", emissiveIntensity: 0.35 });
    const g = new T.Group();
    g.name = cfg.name;
    g.position.set(...cfg.pos);
    g.rotation.y = cfg.rotY;
    const housing = new T.Mesh(exitHousingGeo, darkMetalMat);
    const face = new T.Mesh(exitFaceGeo, faceMat);
    face.position.z = 0.024;
    g.add(housing, face);
    root.add(g);
  }

  // 5. Wall Clock above left checkout wall
  const clockGroup = new T.Group();
  clockGroup.name = "Env_WallClock";
  clockGroup.position.set(-5.93, 2.78, 4.2);
  clockGroup.rotation.y = Math.PI / 2;
  const clockCase = new T.Mesh(new T.CylinderGeometry(0.21, 0.22, 0.04, 24), darkMetalMat);
  clockCase.rotation.x = Math.PI / 2;
  const clockTex = createClockTexture();
  const clockFaceMat = clockTex
    ? new T.MeshStandardMaterial({ map: clockTex, roughness: 0.4 })
    : whiteTrimMat;
  const clockFace = new T.Mesh(new T.CircleGeometry(0.19, 24), clockFaceMat);
  clockFace.position.z = 0.022;
  clockGroup.add(clockCase, clockFace);
  root.add(clockGroup);

  // 6. Entrance Security Gates (EAS Pedestals flanking entrance cleanly, 2.82m center clearance)
  const gateFramePostGeo = new T.BoxGeometry(0.055, 1.50, 0.055);
  const gateTopBarGeo = new T.BoxGeometry(0.055, 0.055, 0.36);
  const gateBasePlateGeo = new T.BoxGeometry(0.11, 0.03, 0.40);
  const gatePanelGeo = new T.BoxGeometry(0.016, 1.42, 0.25);
  const gateLedMat = new T.MeshStandardMaterial({
    color: "#38b87c",
    emissive: new T.Color("#38b87c"),
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });

  for (const [name, gx] of [
    ["Env_SecurityGate_L", -1.48],
    ["Env_SecurityGate_R", 1.48],
  ]) {
    const gate = new T.Group();
    gate.name = name;
    gate.position.set(gx, 0, 7.25);

    const base = new T.Mesh(gateBasePlateGeo, darkMetalMat);
    base.position.y = 0.015;
    const postF = new T.Mesh(gateFramePostGeo, brushedSteelMat);
    postF.position.set(0, 0.76, 0.15);
    const postB = new T.Mesh(gateFramePostGeo, brushedSteelMat);
    postB.position.set(0, 0.76, -0.15);
    const topBar = new T.Mesh(gateTopBarGeo, brushedSteelMat);
    topBar.position.set(0, 1.51, 0);
    const panel = new T.Mesh(gatePanelGeo, gateAcrylicMat);
    panel.position.set(0, 0.74, 0);
    const statusCap = new T.Mesh(new T.BoxGeometry(0.03, 0.012, 0.08), gateLedMat);
    statusCap.position.set(0, 1.54, 0);

    gate.add(base, postF, postB, topBar, panel, statusCap);
    root.add(gate);
    contactShadow?.(root, gx, 0.012, 7.25, 0.38, 0.62);
    solid?.(gx, 7.25, 0.14, 0.42);
  }

  // 7. Shopping Basket Collection Stand (right entrance corner, clear of Featured & aisle)
  const basketStandPos = [4.65, 0, 6.85];
  const basketGroup = new T.Group();
  basketGroup.name = "Env_ShoppingBasketStand";
  basketGroup.position.set(...basketStandPos);
  basketGroup.rotation.y = -0.35;

  const standPlinth = new T.Mesh(new T.BoxGeometry(0.42, 0.06, 0.34), darkMetalMat);
  standPlinth.position.y = 0.03;
  const poleBack = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 1.05, 8), brushedSteelMat);
  poleBack.position.set(0, 0.54, -0.14);
  basketGroup.add(standPlinth, poleBack);

  const basketBodyGeo = new T.BoxGeometry(0.36, 0.14, 0.26);
  const basketRimGeo = new T.BoxGeometry(0.38, 0.02, 0.28);
  const stackCount = 6;
  const basketIM = new T.InstancedMesh(basketBodyGeo, basketMat, stackCount);
  const rimIM = new T.InstancedMesh(basketRimGeo, darkMetalMat, stackCount);
  for (let i = 0; i < stackCount; i++) {
    const by = 0.13 + i * 0.068;
    dummy.position.set(0, by, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    basketIM.setMatrixAt(i, dummy.matrix);
    dummy.position.set(0, by + 0.072, 0);
    dummy.updateMatrix();
    rimIM.setMatrixAt(i, dummy.matrix);
  }
  basketGroup.add(basketIM, rimIM);

  const basketSignTex = createTextSignTexture("HAND BASKETS", "EXPRESS SHOPPING", {
    bg: "#171c22",
    fg: "#faf8ef",
    accent: "#d8ad48",
    width: 384,
    height: 112,
  });
  const basketSignMat = basketSignTex
    ? new T.MeshStandardMaterial({ map: basketSignTex, roughness: 0.38 })
    : darkMetalMat;
  const basketSignBack = new T.Mesh(new T.BoxGeometry(0.38, 0.13, 0.014), darkMetalMat);
  basketSignBack.position.set(0, 1.04, -0.134);
  const basketSign = new T.Mesh(new T.PlaneGeometry(0.36, 0.11), basketSignMat);
  basketSign.position.set(0, 1.04, -0.125);
  basketGroup.add(basketSignBack, basketSign);
  root.add(basketGroup);
  contactShadow?.(root, basketStandPos[0], 0.012, basketStandPos[2], 0.65, 0.56, -0.35);
  solid?.(basketStandPos[0], basketStandPos[2], 0.48, 0.48);

  // 8. Premium Welcome Mat (replaces flat shell floor mat cleanly at entrance threshold)
  const matGroup = new T.Group();
  matGroup.name = "Env_PremiumWelcomeMat";
  matGroup.position.set(0, 0.006, 7.38);
  const matBevel = new T.Mesh(new T.BoxGeometry(2.40, 0.012, 1.42), darkMetalMat);
  const { map: matTex } = createWelcomeMatTextures(storeSettings?.storeName || "Vanom");
  const matSurfaceMat = new T.MeshStandardMaterial({
    color: matTex ? "#ffffff" : "#252930",
    map: matTex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const matTop = new T.Mesh(new T.PlaneGeometry(2.28, 1.30), matSurfaceMat);
  matTop.rotation.x = -Math.PI / 2;
  matTop.position.y = 0.007;
  matGroup.add(matBevel, matTop);
  root.add(matGroup);

  // 9. Indoor Plants (2 compact front-corner planters, well clear of doors & racks)
  const foliageTex = createPlantFoliageTexture();
  const foliageMat = foliageTex
    ? new T.MeshStandardMaterial({
        map: foliageTex,
        alphaTest: 0.32,
        transparent: false,
        roughness: 0.72,
        metalness: 0.02,
        side: T.DoubleSide,
      })
    : new T.MeshStandardMaterial({ color: "#3d6241", roughness: 0.78, side: T.DoubleSide });

  const potGeo = new T.CylinderGeometry(0.22, 0.17, 0.42, 14);
  const soilGeo = new T.CylinderGeometry(0.20, 0.20, 0.02, 12);
  const leafCardGeo = new T.PlaneGeometry(0.56, 0.72);
  for (const [name, px, pz] of [
    ["Env_IndoorPlant_FrontL", -5.35, 7.25],
    ["Env_IndoorPlant_FrontR", 5.35, 7.25],
  ]) {
    const pg = new T.Group();
    pg.name = name;
    pg.position.set(px, 0, pz);

    const pot = new T.Mesh(potGeo, ceramicMat);
    pot.position.y = 0.21;
    const soil = new T.Mesh(soilGeo, soilMat);
    soil.position.y = 0.415;

    for (let a = 0; a < 3; a++) {
      const card = new T.Mesh(leafCardGeo, foliageMat);
      card.position.y = 0.72;
      card.rotation.y = (a * Math.PI) / 3;
      pg.add(card);
    }
    pg.add(pot, soil);
    root.add(pg);
    contactShadow?.(root, px, 0.012, pz, 0.64, 0.64);
    solid?.(px, pz, 0.48, 0.48);
  }

  // 10. Small Customer Information Signs (wall-mounted at comfortable eye height, zero walkway clutter)
  const infoFrameGeo = new T.BoxGeometry(0.46, 0.28, 0.018);
  const infoFaceGeo = new T.PlaneGeometry(0.42, 0.24);
  const infoConfigs = [
    {
      name: "Env_InfoSign_Hours",
      pos: [-5.93, 1.58, 5.45],
      rotY: Math.PI / 2,
      title: "STORE HOURS",
      subtitle: "OPEN DAILY 7 AM - 11 PM",
      badge: "CUSTOMER INFO",
    },
    {
      name: "Env_InfoSign_Checkout",
      pos: [-5.93, 1.58, 3.05],
      rotY: Math.PI / 2,
      title: "EXPRESS CHECKOUT",
      subtitle: "VIEW LIVE CART ON MONITOR",
      badge: "SELF SERVICE",
    },
    {
      name: "Env_InfoSign_ShoppingGuide",
      pos: [5.55, 1.58, 7.82],
      rotY: Math.PI,
      title: "SHOPPING GUIDE",
      subtitle: "TAP ITEM TO INSPECT OR PICK",
      badge: "WELCOME",
    },
  ];
  for (const cfg of infoConfigs) {
    const tex = createTextSignTexture(cfg.title, cfg.subtitle, {
      badge: cfg.badge,
      bg: "#161b22",
      fg: "#faf8ef",
      accent: "#d8ad48",
      width: 512,
      height: 280,
    });
    const faceMat = tex
      ? new T.MeshStandardMaterial({ map: tex, roughness: 0.32, metalness: 0.05 })
      : darkMetalMat;
    const g = new T.Group();
    g.name = cfg.name;
    g.position.set(...cfg.pos);
    g.rotation.y = cfg.rotY;
    const frame = new T.Mesh(infoFrameGeo, darkMetalMat);
    const face = new T.Mesh(infoFaceGeo, faceMat);
    face.position.z = 0.011;
    g.add(frame, face);
    root.add(g);
  }

  set?.add?.(root);
  return root;
}
