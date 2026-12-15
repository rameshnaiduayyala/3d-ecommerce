import * as T from "three";

function createSignTexture(title, bg = "#1c3f6e", fg = "#ffffff") {
  if (typeof document === "undefined" || !document.createElement) return null;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 112, 112);
  ctx.fillStyle = fg;
  ctx.font = "800 64px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (typeof ctx.fillText === "function") ctx.fillText(title, 64, 68);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createOrganicNoiseTexture(baseRgb, spread, size = 128, repeat = 2, verticalStretch = false) {
  if (typeof document === "undefined" || !document.createElement) return null;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  let seed = 4819;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const streak = verticalStretch ? Math.sin(x * 0.65) * spread * 0.45 : 0;
      const d = (rnd() - 0.5) * spread + streak;
      img.data[idx] = Math.max(0, Math.min(255, baseRgb[0] + d));
      img.data[idx + 1] = Math.max(0, Math.min(255, baseRgb[1] + d * 0.95));
      img.data[idx + 2] = Math.max(0, Math.min(255, baseRgb[2] + d * 0.85));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds lightweight, instanced commercial exterior props (static parked cars,
 * low-poly trees in stone planters, streetlights, bench, waste bins, trolley shelter,
 * and parking signs) with realistic materials and natural colors.
 */
export function buildExteriorProps(set) {
  const root = new T.Group();
  root.name = "MarketLane_ExteriorProps";
  set?.add?.(root);

  const dummy = new T.Object3D();

  const foliageTex = createOrganicNoiseTexture([225, 232, 215], 38, 128, 2);
  const barkTex = createOrganicNoiseTexture([112, 88, 66], 28, 128, 2, true);
  const planterTex = createOrganicNoiseTexture([154, 149, 140], 22, 128, 2);
  const woodTex = createOrganicNoiseTexture([170, 124, 78], 20, 128, 2, true);

  // Shared materials
  const matSteel = new T.MeshStandardMaterial({ color: "#3d434c", roughness: 0.42, metalness: 0.68, envMapIntensity: 0.5 });
  const matLightSteel = new T.MeshStandardMaterial({ color: "#b6bcc4", roughness: 0.30, metalness: 0.78, envMapIntensity: 0.65 });
  const matPlanter = new T.MeshStandardMaterial({
    color: "#ffffff",
    map: planterTex || null,
    roughness: 0.86,
    metalness: 0.04,
  });
  if (!planterTex) matPlanter.color.set("#8f8a81");

  const matSoil = new T.MeshStandardMaterial({ color: "#3a3128", roughness: 0.95 });
  const matTrunk = new T.MeshStandardMaterial({
    color: "#ffffff",
    map: barkTex || null,
    roughness: 0.90,
  });
  if (!barkTex) matTrunk.color.set("#6e5642");

  const matFoliage = new T.MeshStandardMaterial({
    color: "#ffffff",
    map: foliageTex || null,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });

  const matWood = new T.MeshStandardMaterial({
    color: "#ffffff",
    map: woodTex || null,
    roughness: 0.64,
  });
  if (!woodTex) matWood.color.set("#a67a4e");

  const matRubber = new T.MeshStandardMaterial({ color: "#191c21", roughness: 0.88, metalness: 0.04 });
  const matGlass = new T.MeshPhysicalMaterial({
    color: "#1e2c38",
    roughness: 0.08,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.1,
  });
  const matShelterRoof = new T.MeshStandardMaterial({
    color: "#9ec4d4",
    roughness: 0.14,
    metalness: 0.12,
    transparent: true,
    opacity: 0.40,
  });

  // 1. Five Low-Poly Trees + Stone Planters with Soil (InstancedMesh)
  const treePositions = [
    [-9.6, 11.4],
    [-6.4, 11.4],
    [-3.2, 11.4],
    [6.4, 11.4],
    [9.6, 11.4],
  ];
  const foliageShades = ["#59704a", "#4e6441", "#647a54", "#546947", "#5e744e"];

  const planterGeo = new T.BoxGeometry(0.95, 0.48, 0.95);
  const soilGeo = new T.BoxGeometry(0.84, 0.04, 0.84);
  const trunkGeo = new T.CylinderGeometry(0.09, 0.12, 1.35, 7);
  const crownGeo = new T.IcosahedronGeometry(0.84, 1);

  const planterInst = new T.InstancedMesh(planterGeo, matPlanter, treePositions.length);
  const soilInst = new T.InstancedMesh(soilGeo, matSoil, treePositions.length);
  const trunkInst = new T.InstancedMesh(trunkGeo, matTrunk, treePositions.length);
  const crownInst = new T.InstancedMesh(crownGeo, matFoliage, treePositions.length);
  planterInst.receiveShadow = true;
  planterInst.castShadow = true;
  trunkInst.castShadow = true;
  crownInst.castShadow = true;

  const shadeColor = new T.Color();
  treePositions.forEach(([x, z], i) => {
    dummy.position.set(x, 0.24, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    planterInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 0.47, z);
    dummy.updateMatrix();
    soilInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 1.08, z);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 2.08, z);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.set(1.04, 1.14, 1.04);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
    crownInst.setColorAt(i, shadeColor.set(foliageShades[i % foliageShades.length]));
  });
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  root.add(planterInst, soilInst, trunkInst, crownInst);

  // 2. Four Streetlights (InstancedMesh)
  const lightPositions = [
    [-9.8, 12.2],
    [-3.6, 12.2],
    [3.6, 12.2],
    [9.8, 12.2],
  ];
  const poleGeo = new T.CylinderGeometry(0.055, 0.075, 4.4, 8);
  const armGeo = new T.BoxGeometry(0.10, 0.08, 0.95);
  const lampGeo = new T.BoxGeometry(0.28, 0.06, 0.42);
  const matLamp = new T.MeshStandardMaterial({
    color: "#f4f6fa",
    emissive: new T.Color("#f4f6fa"),
    emissiveIntensity: 0.75,
  });

  const poleInst = new T.InstancedMesh(poleGeo, matSteel, lightPositions.length);
  const armInst = new T.InstancedMesh(armGeo, matSteel, lightPositions.length);
  const lampInst = new T.InstancedMesh(lampGeo, matLamp, lightPositions.length);
  poleInst.castShadow = true;

  lightPositions.forEach(([x, z], i) => {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(x, 2.2, z);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 4.38, z + 0.42);
    dummy.updateMatrix();
    armInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 4.33, z + 0.78);
    dummy.updateMatrix();
    lampInst.setMatrixAt(i, dummy.matrix);
  });
  root.add(poleInst, armInst, lampInst);

  // 3. Two Waste Bins (InstancedMesh)
  const binPositions = [
    [-2.75, 8.75],
    [2.75, 8.75],
  ];
  const binGeo = new T.CylinderGeometry(0.22, 0.20, 0.76, 10);
  const binInst = new T.InstancedMesh(binGeo, matSteel, binPositions.length);
  binInst.castShadow = true;
  binPositions.forEach(([x, z], i) => {
    dummy.position.set(x, 0.42, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    binInst.setMatrixAt(i, dummy.matrix);
  });
  root.add(binInst);

  // 4. One Outdoor Bench (left of entrance)
  const bench = new T.Group();
  bench.name = "Ext_Bench";
  bench.position.set(-3.8, 0.04, 8.9);
  const seat = new T.Mesh(new T.BoxGeometry(1.55, 0.06, 0.48), matWood);
  seat.position.y = 0.44;
  seat.castShadow = true;
  const back = new T.Mesh(new T.BoxGeometry(1.55, 0.36, 0.05), matWood);
  back.position.set(0, 0.72, -0.22);
  back.rotation.x = -0.15;
  for (const lx of [-0.66, 0.66]) {
    const leg = new T.Mesh(new T.BoxGeometry(0.06, 0.44, 0.44), matSteel);
    leg.position.set(lx, 0.22, 0);
    bench.add(leg);
  }
  bench.add(seat, back);
  root.add(bench);

  // 5. Shopping Trolley Shelter over (3.8, 9.2)
  const shelter = new T.Group();
  shelter.name = "Ext_TrolleyShelter";
  shelter.position.set(3.8, 0.04, 9.2);
  for (const [px, pz] of [[-0.72, -0.78], [0.72, -0.78], [-0.72, 0.78], [0.72, 0.78]]) {
    const post = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, 2.05, 8), matLightSteel);
    post.position.set(px, 1.02, pz);
    shelter.add(post);
  }
  const roof = new T.Mesh(new T.BoxGeometry(1.62, 0.04, 1.85), matShelterRoof);
  roof.position.y = 2.06;
  roof.rotation.x = 0.06;
  shelter.add(roof);
  root.add(shelter);

  // 6. Subtle Parking Signs ('P')
  const signTex = createSignTexture("P");
  if (signTex) {
    const signMat = new T.MeshBasicMaterial({ map: signTex });
    const signGeo = new T.PlaneGeometry(0.42, 0.42);
    const postGeo = new T.CylinderGeometry(0.025, 0.025, 2.1, 6);
    for (const sx of [-6.5, 6.5]) {
      const post = new T.Mesh(postGeo, matLightSteel);
      post.position.set(sx, 1.05, 12.6);
      const plate = new T.Mesh(signGeo, signMat);
      plate.position.set(sx, 2.1, 12.63);
      root.add(post, plate);
    }
  }

  // 7. Two Static Parked Cars (clearcoat metallic paint, alloy rims, trim)
  const carBodyGeo = new T.BoxGeometry(1.78, 0.54, 4.18);
  const carCabinGeo = new T.BoxGeometry(1.52, 0.48, 2.10);
  const carWheelGeo = new T.CylinderGeometry(0.32, 0.32, 0.22, 14);
  carWheelGeo.rotateZ(Math.PI / 2);
  const carRimGeo = new T.CylinderGeometry(0.18, 0.18, 0.23, 10);
  carRimGeo.rotateZ(Math.PI / 2);
  const headLightGeo = new T.BoxGeometry(1.58, 0.10, 0.04);
  const matHeadLight = new T.MeshStandardMaterial({ color: "#eef2f6", emissive: "#fff8e8", emissiveIntensity: 0.35 });
  const matTailLight = new T.MeshStandardMaterial({ color: "#9c1b1b", emissive: "#7a1212", emissiveIntensity: 0.3 });

  const carConfigs = [
    { x: -7.8, z: 14.9, yaw: 0.04, color: "#2d3b4a" },
    { x: 7.8, z: 14.9, yaw: -0.05, color: "#aeb4bc" },
  ];

  for (let i = 0; i < carConfigs.length; i++) {
    const cfg = carConfigs[i];
    const car = new T.Group();
    car.name = `Ext_ParkedCar_${i + 1}`;
    car.position.set(cfg.x, 0, cfg.z);
    car.rotation.y = cfg.yaw;

    const paintMat = new T.MeshPhysicalMaterial({
      color: cfg.color,
      roughness: 0.22,
      metalness: 0.65,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.95,
    });
    const body = new T.Mesh(carBodyGeo, paintMat);
    body.position.y = 0.54;
    body.castShadow = true;
    const cabin = new T.Mesh(carCabinGeo, matGlass);
    cabin.position.set(0, 1.04, -0.14);
    cabin.castShadow = true;

    const headlights = new T.Mesh(headLightGeo, matHeadLight);
    headlights.position.set(0, 0.58, -2.09);
    const taillights = new T.Mesh(headLightGeo, matTailLight);
    taillights.position.set(0, 0.60, 2.09);
    car.add(body, cabin, headlights, taillights);

    for (const [wx, wz] of [[-0.86, 1.28], [0.86, 1.28], [-0.86, -1.28], [0.86, -1.28]]) {
      const wheel = new T.Mesh(carWheelGeo, matRubber);
      wheel.position.set(wx, 0.32, wz);
      const rim = new T.Mesh(carRimGeo, matLightSteel);
      rim.position.set(wx, 0.32, wz);
      car.add(wheel, rim);
    }
    root.add(car);
  }

  return root;
}
