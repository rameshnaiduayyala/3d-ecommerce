import * as T from "three";

function createFacadeWindowTexture() {
  if (typeof document === "undefined" || !document.createElement) return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#2b333d";
  ctx.fillRect(0, 0, 256, 128);

  // Clean glass panes with subtle sky reflection gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "#7ea2ba");
  grad.addColorStop(1, "#3b4c5c");
  ctx.fillStyle = grad;
  for (const wx of [10, 72, 134, 196]) {
    ctx.fillRect(wx, 12, 50, 92);
  }
  // Entrance door frame
  ctx.fillStyle = "#1c2229";
  ctx.fillRect(132, 10, 54, 118);
  ctx.fillStyle = "#628298";
  ctx.fillRect(138, 16, 42, 108);

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds lightweight decorative neighboring commercial buildings, distant trees,
 * and a landscape ground skirt around the Vanom supermarket, with automatic
 * interior culling when the player is inside away from the front windows.
 */
export function buildNeighborhoodBackground(set) {
  const root = new T.Group();
  root.name = "MarketLane_Neighborhood";
  set?.add?.(root);

  const matLandscape = new T.MeshStandardMaterial({ color: "#76846e", roughness: 0.94, metalness: 0.0 });
  const matRooftop = new T.MeshStandardMaterial({ color: "#5c6168", roughness: 0.85, metalness: 0.1 });
  const matHvac = new T.MeshStandardMaterial({ color: "#8e949c", roughness: 0.55, metalness: 0.45 });
  const matFoliage = new T.MeshStandardMaterial({ color: "#4b6e42", roughness: 0.85 });
  const matTrunk = new T.MeshStandardMaterial({ color: "#5c4634", roughness: 0.9 });

  const winTex = createFacadeWindowTexture();
  const matWindow = new T.MeshStandardMaterial({
    color: winTex ? 0xffffff : "#4f687a",
    map: winTex || null,
    roughness: 0.18,
    metalness: 0.2,
  });

  // Outer landscape ground skirt (below asphalt/footpath)
  const ground = new T.Mesh(new T.PlaneGeometry(140, 140), matLandscape);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  root.add(ground);

  const buildings = [
    { name: "Neighbor_Shop_Left", x: -16.5, z: 0.0, w: 10.5, d: 12.0, h: 4.5, color: "#c2bdb2" },
    { name: "Neighbor_Shop_Right", x: 16.5, z: -0.5, w: 10.5, d: 12.0, h: 5.0, color: "#a8afb8" },
    { name: "Neighbor_Plaza_Rear", x: -17.5, z: -15.0, w: 13.0, d: 9.0, h: 6.2, color: "#b6b2aa" },
  ];

  const facadeGeo = new T.PlaneGeometry(8.2, 2.8);
  const hvacGeo = new T.BoxGeometry(1.4, 0.7, 1.1);

  for (const b of buildings) {
    const grp = new T.Group();
    grp.name = b.name;
    grp.position.set(b.x, 0, b.z);

    const wallMat = new T.MeshStandardMaterial({ color: b.color, roughness: 0.82, metalness: 0.04 });
    const body = new T.Mesh(new T.BoxGeometry(b.w, b.h, b.d), wallMat);
    body.position.y = b.h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    const roof = new T.Mesh(new T.BoxGeometry(b.w + 0.2, 0.18, b.d + 0.2), matRooftop);
    roof.position.y = b.h + 0.09;
    grp.add(roof);

    const hvac = new T.Mesh(hvacGeo, matHvac);
    hvac.position.set(b.w * 0.15, b.h + 0.52, -b.d * 0.1);
    grp.add(hvac);

    const facade = new T.Mesh(facadeGeo, matWindow);
    facade.position.set(0, 1.6, b.d * 0.5 + 0.02);
    grp.add(facade);

    root.add(grp);
  }

  // Distant perimeter trees (InstancedMesh)
  const treeCoords = [
    [-22, 10], [-24, 2], [-22, -7],
    [22, 10], [24, 1], [22, -8],
    [-10, -18], [0, -19], [10, -18],
  ];
  const trunkInst = new T.InstancedMesh(new T.CylinderGeometry(0.14, 0.2, 1.8, 6), matTrunk, treeCoords.length);
  const crownInst = new T.InstancedMesh(new T.IcosahedronGeometry(1.35, 1), matFoliage, treeCoords.length);
  const dummy = new T.Object3D();

  treeCoords.forEach(([tx, tz], i) => {
    dummy.position.set(tx, 0.9, tz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 2.5, tz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(1, 1.15, 1);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
  });
  root.add(trunkInst, crownInst);

  function updateVisibility(playerZ) {
    // Hide distant neighborhood geometry when player is deep inside the store
    root.visible = playerZ >= 4.2;
  }

  return { root, updateVisibility };
}
