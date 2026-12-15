import * as T from "three";

export const INTRO_SCENES = [
  { start: 0.0, end: 0.15, title: "Our Store" },
  { start: 0.15, end: 0.35, title: "Reverse Reveal" },
  { start: 0.35, end: 0.50, title: "Surrounding Environment" },
  { start: 0.50, end: 0.65, title: "Store Entrance" },
  { start: 0.65, end: 0.85, title: "Store Interior" },
  { start: 0.85, end: 1.01, title: "Start Shopping" },
];

export function getIntroSceneTitle(u) {
  for (const s of INTRO_SCENES) {
    if (u >= s.start && u < s.end) return s.title;
  }
  return INTRO_SCENES[0].title;
}

/**
 * Builds separate smooth CatmullRomCurve3 camera-position and look-at target paths
 * derived from the storefront anchor and outward normal:
 * OUR STORE -> SURROUNDING ENVIRONMENT -> STORE ENTRANCE -> STORE INTERIOR -> START SHOPPING.
 */
export function buildIntroCameraPaths({
  ex = 0,
  ez = 8.0,
  outward = new T.Vector3(0, 0, 1),
  checkoutPos = null,
  playerPos = new T.Vector3(0, 0, 10.5),
  playerYaw = Math.PI,
} = {}) {
  const out = outward.clone().setY(0).normalize();
  const right = new T.Vector3(out.z, 0, -out.x).normalize();

  const cx = checkoutPos?.x ?? -3.8;
  const cz = checkoutPos?.z ?? 4.2;
  const px = playerPos?.x ?? ex;
  const py = (playerPos?.y ?? 0) + 1.65;
  const pz = playerPos?.z ?? ez + 2.5;

  const anchor = (lat, h, fwd) =>
    new T.Vector3(ex, h, ez)
      .addScaledVector(right, lat)
      .addScaledVector(out, fwd);

  const posPoints = [
    anchor(0.0, 2.65, 5.0),     // 1. Start directly facing our Vanom storefront & branding
    anchor(0.0, 3.85, 9.8),     // 2. Slowly move backward & upward
    anchor(-4.8, 6.20, 15.6),   // 3. Reveal complete store building, parking, trees & roads
    anchor(4.2, 5.20, 14.4),    // 4. Gentle partial aerial arc keeping store centered
    anchor(0.6, 2.15, 4.8),     // 5. Smoothly descend and approach entrance
    anchor(0.0, 1.76, -2.2),    // 6. Enter through automatic glass doors
    anchor(0.45, 1.88, -6.2),   // 7. Interior flythrough: glide down center aisle looking left
    anchor(-0.45, 1.85, -9.8),  // 8. Interior rear sweep: glide & pan right across racks
    anchor(-1.1, 1.74, -2.8),   // 9. Glide past billing desk & customer monitor
    new T.Vector3(px, py, pz),  // 10. Transition naturally to first-person player spawn
  ];

  // Keep look-at locked on our store throughout the exterior reveal, then sweep left & right inside across racks
  const lookPoints = [
    anchor(0.0, 2.70, 0.0),     // 1. Locked onto Vanom storefront & sign
    anchor(0.0, 2.40, 0.0),     // 2. Storefront focus
    anchor(0.0, 2.05, -0.5),    // 3. Store building + surroundings behind
    anchor(0.0, 2.05, -0.5),    // 4. Store building focus (never facing away)
    anchor(0.0, 1.72, -1.5),    // 5. Entrance doors
    anchor(-2.6, 1.48, -6.2),   // 6. Smooth drone gimbal pan LEFT across wall racks & gondola
    anchor(2.8, 1.50, -9.6),    // 7. Smooth drone gimbal pan RIGHT across wooden racks & rear displays
    anchor(-0.5, 1.45, -13.0),  // 8. Rear shelves overview
    new T.Vector3(cx, 1.25, cz),// 9. Billing desk & customer monitor
    // Note: cameraManager uses forwardVec = (sin(yaw), 0, cos(yaw)), so at yaw = PI this points -Z (into store)
    new T.Vector3(px + Math.sin(playerYaw) * 4, py, pz + Math.cos(playerYaw) * 4),
  ];

  const posCurve = new T.CatmullRomCurve3(posPoints, false, "centripetal", 0.5);
  const lookCurve = new T.CatmullRomCurve3(lookPoints, false, "centripetal", 0.5);

  return { posCurve, lookCurve };
}
