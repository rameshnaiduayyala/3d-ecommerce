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

/**
 * Builds lightweight, instanced commercial exterior props (static parked cars,
 * low-poly trees in planters, streetlights, bench, waste bins, trolley shelter,
 * and parking signs) without blocking the entrance or zebra crossing.
 */
export function buildExteriorProps(set) {
  const root = new T.Group();
  root.name = "MarketLane_ExteriorProps";
  set?.add?.(root);

  const dummy = new T.Object3D();

  // Shared materials
  const matSteel = new T.MeshStandardMaterial({ color: "#3d434c", roughness: 0.4, metalness: 0.68 });
  const matLightSteel = new T.MeshStandardMaterial({ color: "#aeb4bc", roughness: 0.32, metalness: 0.78 });
  const matPlanter = new T.MeshStandardMaterial({ color: "#6e6b65", roughness: 0.85, metalness: 0.05 });
  const matTrunk = new T.MeshStandardMaterial({ color: "#5c4634", roughness: 0.88 });
  const matFoliage = new T.MeshStandardMaterial({ color: "#446b3c", roughness: 0.82 });
  const matWood = new T.MeshStandardMaterial({ color: "#9e7348", roughness: 0.62 });
  const matRubber = new T.MeshStandardMaterial({ color: "#191c21", roughness: 0.88 });
  const matGlass = new T.MeshStandardMaterial({ color: "#273542", roughness: 0.14, metalness: 0.25 });
  const matShelterRoof = new T.MeshStandardMaterial({
    color: "#9ec4d4",
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.42,
  });

  // 1. Five Low-Poly Trees + Planters (InstancedMesh)
  const treePositions = [
    [-9.6, 11.4],
    [-6.4, 11.4],
    [-3.2, 11.4],
    [6.4, 11.4],
    [9.6, 11.4],
  ];
  const planterGeo = new T.BoxGeometry(0.95, 0.48, 0.95);
  const trunkGeo = new T.CylinderGeometry(0.09, 0.12, 1.35, 7);
  const crownGeo = new T.IcosahedronGeometry(0.82, 1);

  const planterInst = new T.InstancedMesh(planterGeo, matPlanter, treePositions.length);
  const trunkInst = new T.InstancedMesh(trunkGeo, matTrunk, treePositions.length);
  const crownInst = new T.InstancedMesh(crownGeo, matFoliage, treePositions.length);
  planterInst.receiveShadow = true;
  trunkInst.castShadow = true;
  crownInst.castShadow = true;

  treePositions.forEach(([x, z], i) => {
    dummy.position.set(x, 0.24, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    planterInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 1.05, z);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 2.05, z);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.set(1, 1.12, 1);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
  });
  root.add(planterInst, trunkInst, crownInst);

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
    emissiveIntensity: 0.85,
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

  // 7. Two Static Parked Cars (shared wheel/body geometries)
  const carBodyGeo = new T.BoxGeometry(1.78, 0.56, 4.15);
  const carCabinGeo = new T.BoxGeometry(1.54, 0.48, 2.15);
  const carWheelGeo = new T.CylinderGeometry(0.32, 0.32, 0.22, 12);
  carWheelGeo.rotateZ(Math.PI / 2);

  const carConfigs = [
    { x: -7.8, z: 14.9, yaw: 0.04, color: "#324a66" },
    { x: 7.8, z: 14.9, yaw: -0.05, color: "#9da4ad" },
  ];

  for (let i = 0; i < carConfigs.length; i++) {
    const cfg = carConfigs[i];
    const car = new T.Group();
    car.name = `Ext_ParkedCar_${i + 1}`;
    car.position.set(cfg.x, 0, cfg.z);
    car.rotation.y = cfg.yaw;

    const paintMat = new T.MeshStandardMaterial({ color: cfg.color, roughness: 0.28, metalness: 0.65 });
    const body = new T.Mesh(carBodyGeo, paintMat);
    body.position.y = 0.54;
    body.castShadow = true;
    const cabin = new T.Mesh(carCabinGeo, matGlass);
    cabin.position.set(0, 1.04, -0.15);
    cabin.castShadow = true;
    car.add(body, cabin);

    for (const [wx, wz] of [[-0.86, 1.28], [0.86, 1.28], [-0.86, -1.28], [0.86, -1.28]]) {
      const wheel = new T.Mesh(carWheelGeo, matRubber);
      wheel.position.set(wx, 0.32, wz);
      car.add(wheel);
    }
    root.add(car);
  }

  return root;
}
