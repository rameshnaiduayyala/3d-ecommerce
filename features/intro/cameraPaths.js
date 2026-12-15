import * as T from "three";

export const INTRO_SCENES = [
  { start: 0.0, end: 0.20, title: "Aerial Overview" },
  { start: 0.20, end: 0.38, title: "Storefront" },
  { start: 0.38, end: 0.52, title: "Entrance" },
  { start: 0.52, end: 0.74, title: "Store Interior" },
  { start: 0.74, end: 0.88, title: "Billing & Trolley" },
  { start: 0.88, end: 1.01, title: "Start Shopping" },
];

export function getIntroSceneTitle(u) {
  for (const s of INTRO_SCENES) {
    if (u >= s.start && u < s.end) return s.title;
  }
  return INTRO_SCENES[0].title;
}

/**
 * Builds collision-free CatmullRomCurve3 camera position and look-at target paths
 * for the 6-scene store introduction.
 */
export function buildIntroCameraPaths({
  ex = 0,
  ez = 8.0,
  checkoutPos = null,
  playerPos = new T.Vector3(0, 0, 9.0),
  playerYaw = Math.PI,
} = {}) {
  const cx = checkoutPos?.x ?? -3.2;
  const cz = checkoutPos?.z ?? 5.0;
  const px = playerPos?.x ?? ex;
  const py = (playerPos?.y ?? 0) + 1.65;
  const pz = playerPos?.z ?? ez + 1.0;

  const posPoints = [
    new T.Vector3(ex - 11.5, 8.8, ez + 16.5), // Drone Aerial: wide high establishing sweep
    new T.Vector3(ex + 8.5, 6.4, ez + 15.0),  // Drone Orbit: sweep across parking & neighborhood
    new T.Vector3(ex + 4.2, 2.8, ez + 7.2),   // Drone Swoop: descend to storefront & Vanom sign
    new T.Vector3(ex, 1.76, ez + 3.2),        // Drone Approach: align with automatic glass doors
    new T.Vector3(ex, 1.74, ez - 1.8),        // Drone Entry: glide smoothly through open doors
    new T.Vector3(ex + 0.6, 2.25, ez - 6.8),  // Drone Interior: elevated aisle flythrough
    new T.Vector3(ex - 0.9, 2.15, ez - 11.2), // Drone Rear Sweep: showcase racks & digital displays
    new T.Vector3(cx + 1.9, 1.85, cz + 2.0),  // Drone Checkout: bank toward billing desk & monitor
    new T.Vector3(px, py, pz),                // Drone Settle: return to player eye height
  ];

  const lookPoints = [
    new T.Vector3(ex, 1.8, ez - 1.5),         // Wide store & surroundings
    new T.Vector3(ex, 2.2, ez + 1.5),         // Storefront & plaza
    new T.Vector3(ex, 2.9, ez + 0.2),         // Vanom exterior sign
    new T.Vector3(ex, 1.68, ez - 3.5),        // Entrance doors
    new T.Vector3(ex, 1.55, ez - 8.5),        // Central aisle & shelves
    new T.Vector3(ex, 1.55, ez - 14.5),       // Rear wall & digital boards
    new T.Vector3(cx, 1.28, cz),              // Pivot to checkout
    new T.Vector3(cx, 1.20, cz),              // Billing monitor & desk
    new T.Vector3(px - Math.sin(playerYaw) * 4, py, pz - Math.cos(playerYaw) * 4),
  ];

  const posCurve = new T.CatmullRomCurve3(posPoints, false, "centripetal", 0.5);
  const lookCurve = new T.CatmullRomCurve3(lookPoints, false, "centripetal", 0.5);

  return { posCurve, lookCurve };
}
