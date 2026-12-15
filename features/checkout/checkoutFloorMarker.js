import * as T from "three";

/** A lightweight floor decal marking the checkout interaction spot. */
export function createCheckoutFloorMarker({ set, center } = {}) {
  if (!set || !center) return { update() {}, dispose() {} };

  const root = new T.Group();
  root.name = "Checkout_FloorMarker";
  root.position.set(center.x, 0, center.z);
  set.add(root);

  const diskMat = new T.MeshBasicMaterial({
    color: "#12231f",
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const disk = new T.Mesh(new T.CircleGeometry(0.62, 48), diskMat);
  disk.rotation.x = -Math.PI / 2;
  disk.position.y = 0.018;
  root.add(disk);

  const ringMat = new T.MeshBasicMaterial({
    color: "#e9aa42",
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const ring = new T.Mesh(new T.RingGeometry(0.55, 0.64, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.026;
  root.add(ring);

  let labelTexture = null;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#12231fee";
      ctx.beginPath();
      ctx.roundRect(12, 12, 488, 104, 28);
      ctx.fill();
      ctx.strokeStyle = "#e9aa42";
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff7e5";
      ctx.font = "800 38px system-ui, sans-serif";
      ctx.fillText("BILLING", 256, 48);
      ctx.fillStyle = "#f1bf65";
      ctx.font = "600 21px system-ui, sans-serif";
      ctx.fillText("STEP HERE  ·  CLICK SCREEN FOR CART", 256, 84);
      labelTexture = new T.CanvasTexture(canvas);
      labelTexture.colorSpace = T.SRGBColorSpace;
      labelTexture.anisotropy = 4;
      const label = new T.Mesh(
        new T.PlaneGeometry(1.08, 0.27),
        new T.MeshBasicMaterial({
          map: labelTexture,
          transparent: true,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      );
      label.name = "Checkout_FloorMarker_Label";
      label.rotation.x = -Math.PI / 2;
      label.position.set(0, 0.032, 0);
      root.add(label);
    }
  }

  function update(active) {
    ringMat.color.set(active ? "#65e6b2" : "#e9aa42");
    ringMat.opacity = active ? 1 : 0.82;
    diskMat.color.set(active ? "#10352d" : "#12231f");
  }

  function dispose() {
    root.traverse((obj) => {
      obj.geometry?.dispose?.();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of materials) {
        if (!material) continue;
        if (material.map === labelTexture) material.map = null;
        material.dispose();
      }
    });
    labelTexture?.dispose();
    root.removeFromParent();
  }

  return { root, update, dispose };
}
