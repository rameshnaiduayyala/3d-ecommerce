import * as T from "three";

function createPlasterTexture(baseRgb, spread = 14) {
  if (typeof document === "undefined" || !document.createElement) return null;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(128, 128);
  let seed = 9187;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const idx = (y * 128 + x) * 4;
      const seam = x % 64 === 0 || y % 64 === 0 ? -12 : 0;
      const d = (rnd() - 0.5) * spread + seam;
      img.data[idx] = Math.max(0, Math.min(255, baseRgb[0] + d));
      img.data[idx + 1] = Math.max(0, Math.min(255, baseRgb[1] + d));
      img.data[idx + 2] = Math.max(0, Math.min(255, baseRgb[2] + d));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.needsUpdate = true;
  return tex;
}

function createFacadeWindowTexture() {
  if (typeof document === "undefined" || !document.createElement) return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  // Charcoal aluminum storefront frame
  ctx.fillStyle = "#242a32";
  ctx.fillRect(0, 0, 512, 192);

  // Commercial glazing with subtle sky/interior reflection gradient + mullions
  const grad = ctx.createLinearGradient(0, 0, 0, 192);
  grad.addColorStop(0, "#7ea0b8");
  grad.addColorStop(0.55, "#4f6678");
  grad.addColorStop(1, "#2a343e");

  for (const wx of [14, 138, 262, 386]) {
    ctx.fillStyle = grad;
    ctx.fillRect(wx, 14, 112, 162);
    // Thin aluminum horizontal transom bar
    ctx.fillStyle = "#2b323b";
    ctx.fillRect(wx, 54, 112, 6);
  }
  // Entrance glass double door frame
  ctx.fillStyle = "#181d23";
  ctx.fillRect(256, 10, 124, 182);
  ctx.fillStyle = grad;
  ctx.fillRect(264, 18, 52, 166);
  ctx.fillRect(320, 18, 52, 166);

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

  const matLandscape = new T.MeshStandardMaterial({ color: "#6c7a62", roughness: 0.94, metalness: 0.0 });
  const matRooftop = new T.MeshStandardMaterial({ color: "#50555c", roughness: 0.85, metalness: 0.12 });
  const matTrim = new T.MeshStandardMaterial({ color: "#2d333b", roughness: 0.45, metalness: 0.55 });
  const matHvac = new T.MeshStandardMaterial({ color: "#90969e", roughness: 0.55, metalness: 0.45 });
  const matFoliage = new T.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85, envMapIntensity: 0.25 });
  const matTrunk = new T.MeshStandardMaterial({ color: "#68523f", roughness: 0.9 });

  const winTex = createFacadeWindowTexture();
  const matWindow = new T.MeshPhysicalMaterial({
    color: winTex ? 0xffffff : "#4f687a",
    map: winTex || null,
    roughness: 0.12,
    metalness: 0.22,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.05,
  });

  // Outer landscape ground skirt (below asphalt/footpath)
  const ground = new T.Mesh(new T.PlaneGeometry(140, 140), matLandscape);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  root.add(ground);

  const buildings = [
    { name: "Neighbor_Shop_Left", x: -16.5, z: 0.0, w: 10.5, d: 12.0, h: 4.5, rgb: [219, 213, 202] },
    { name: "Neighbor_Shop_Right", x: 16.5, z: -0.5, w: 10.5, d: 12.0, h: 5.0, rgb: [204, 209, 214] },
    { name: "Neighbor_Plaza_Rear", x: -17.5, z: -15.0, w: 13.0, d: 9.0, h: 6.2, rgb: [224, 217, 204] },
  ];

  const facadeGeo = new T.PlaneGeometry(8.4, 2.9);
  const hvacGeo = new T.BoxGeometry(1.4, 0.7, 1.1);

  for (const b of buildings) {
    const grp = new T.Group();
    grp.name = b.name;
    grp.position.set(b.x, 0, b.z);

    const plasterTex = createPlasterTexture(b.rgb, 14);
    const wallMat = new T.MeshStandardMaterial({
      color: plasterTex ? 0xffffff : `rgb(${b.rgb.join(",")})`,
      map: plasterTex || null,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.28,
    });

    const body = new T.Mesh(new T.BoxGeometry(b.w, b.h, b.d), wallMat);
    body.position.y = b.h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    const roof = new T.Mesh(new T.BoxGeometry(b.w + 0.22, 0.18, b.d + 0.22), matRooftop);
    roof.position.y = b.h + 0.09;
    grp.add(roof);

    // Architectural charcoal fascia canopy band above storefront windows
    const fascia = new T.Mesh(new T.BoxGeometry(b.w + 0.06, 0.22, 0.45), matTrim);
    fascia.position.set(0, 3.25, b.d * 0.5 + 0.18);
    grp.add(fascia);

    const hvac = new T.Mesh(hvacGeo, matHvac);
    hvac.position.set(b.w * 0.15, b.h + 0.52, -b.d * 0.1);
    grp.add(hvac);

    const facade = new T.Mesh(facadeGeo, matWindow);
    facade.position.set(0, 1.55, b.d * 0.5 + 0.02);
    grp.add(facade);

    root.add(grp);
  }

  // Distant perimeter trees with natural sage/olive variation (InstancedMesh)
  const treeCoords = [
    [-22, 10], [-24, 2], [-22, -7],
    [22, 10], [24, 1], [22, -8],
    [-10, -18], [0, -19], [10, -18],
  ];
  const shades = ["#546947", "#4c5f40", "#617552", "#5a6f4b"];
  const trunkInst = new T.InstancedMesh(new T.CylinderGeometry(0.14, 0.2, 1.8, 6), matTrunk, treeCoords.length);
  const crownInst = new T.InstancedMesh(new T.IcosahedronGeometry(1.35, 1), matFoliage, treeCoords.length);
  const dummy = new T.Object3D();
  const cTmp = new T.Color();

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
    crownInst.setColorAt(i, cTmp.set(shades[i % shades.length]));
  });
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  root.add(trunkInst, crownInst);

  function updateVisibility(playerZ) {
    // Hide distant neighborhood geometry when player is deep inside the store
    root.visible = playerZ >= 4.2;
  }

  return { root, updateVisibility };
}
