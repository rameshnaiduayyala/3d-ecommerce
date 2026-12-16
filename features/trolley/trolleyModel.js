import * as T from "three";
import {
  createValidatedCylinderGeometry,
  createValidatedSphereGeometry,
  validateObject3DGeometries,
} from "../../engine/geometryValidation.js";

const pi = Math.PI;
const UP_AXIS = new T.Vector3(0, 1, 0);
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const group = (parent, x = 0, y = 0, z = 0, name = "") => {
  const g = new T.Group();
  if (name) g.name = name;
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
};
const _matCache = new Map();
function _mat(color, rough = 0.6, metal = 0.05) {
  const key = `${color}|${rough}|${metal}`;
  if (!_matCache.has(key)) {
    _matCache.set(key, new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  }
  return _matCache.get(key);
}
function _place(parent, geo, color, x = 0, y = 0, z = 0, rough = 0.6, metal = 0.05) {
  const m = new T.Mesh(geo, _mat(color, rough, metal));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

const unitSphereGeo = createValidatedSphereGeometry(0.5, 16, 12, "trolleyModel:unitSphere");
const unitCylinderGeo = createValidatedCylinderGeometry(0.5, 0.5, 1, 16, 1, false, 0, Math.PI * 2, "trolleyModel:unitCylinder");

function box(p, c, x = 0, y = 0, z = 0, w = 0.1, h = 0.1, d = 0.1, m = 0.05) {
  return _place(p, new T.BoxGeometry(w, h, d), c, x, y, z, 0.6, m);
}

function ball(p, c, x = 0, y = 0, z = 0, sx = 0.1, sy = 0.1, sz = 0.1, m = 0.05) {
  const mesh = _place(p, unitSphereGeo, c, x, y, z, 0.6, m);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

function tube(p, c, x = 0, y = 0, z = 0, sx = 0.1, sy = 0.1, sz = 0.1, rx = 0, ry = 0, rz = 0, r = 0.5, m = 0.25) {
  const mesh = _place(p, unitCylinderGeo, c, x, y, z, r, m);
  mesh.scale.set(sx, sy, sz);
  mesh.rotation.set(rx, ry, rz);
  return mesh;
}

function rod(p, c, a, b, thickness = 0.02, r = 0.4, m = 0.6) {
  const dir = new T.Vector3().subVectors(b, a);
  const len = dir.length();
  if (!Number.isFinite(len) || len <= 1e-5 || !Number.isFinite(thickness) || thickness <= 0) {
    throw new RangeError(`[trolleyModel:rod] Invalid rod endpoints/thickness: len=${len}, thickness=${thickness}`);
  }
  const mid = new T.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const mesh = _place(p, unitCylinderGeo, c, mid.x, mid.y, mid.z, r, m);
  mesh.scale.set(thickness, len, thickness);
  mesh.quaternion.setFromUnitVectors(UP_AXIS, dir.normalize());
  return mesh;
}

/**
 * Analytic 2-bone IK solver in the sagittal (Y-Z) plane for natural arm
 * placement on trolley handles or shelf product pickup targets.
 */
function solveTwoBoneIK(upperLen, lowerLen, dy, dz) {
  const dist = Math.max(0.12, Math.min(upperLen + lowerLen - 0.01, Math.hypot(dy, dz)));
  const baseAngle = Math.atan2(dz, -dy);
  const cosShoulder =
    (upperLen * upperLen + dist * dist - lowerLen * lowerLen) /
    (2 * upperLen * dist);
  const shoulderOffset = Math.acos(Math.max(-1, Math.min(1, cosShoulder)));
  const cosElbow =
    (upperLen * upperLen + lowerLen * lowerLen - dist * dist) /
    (2 * upperLen * lowerLen);
  const elbowAngle = Math.acos(Math.max(-1, Math.min(1, cosElbow)));
  return {
    shoulderX: -(baseAngle + shoulderOffset * 0.55),
    elbowX: -(pi - elbowAngle),
  };
}

export function createShopper(rig) {
  const person = group(rig, 0, 0, -0.43),
    hips = group(person, 0, 0.87, 0),
    legs = [];
  const skin = "#bc805c",
    hair = "#493b31",
    shirt = "#df7850",
    pants = "#3c5961";

  ball(hips, pants, 0, 0, 0, 0.45, 0.29, 0.31);
  for (const side of [-1, 1]) {
    const leg = group(hips, side * 0.126, -0.035, 0);
    legs.push(leg);
    rod(leg, pants, v(0, 0, 0), v(0, -0.39, 0.025), 0.106);
    rod(leg, "#425d63", v(0, -0.33, 0.025), v(0, -0.71, -0.02), 0.084);
    ball(leg, "#f3ecdb", 0, -0.745, 0.045, 0.2, 0.14, 0.33);
    box(leg, "#acaa96", 0, -0.797, 0.042, 0.2, 0.054, 0.29);
  }

  const body = group(hips, 0, 0.08, 0);
  ball(body, shirt, 0, 0.26, 0, 0.55, 0.65, 0.365);

  const head = group(body, 0, 0.595, 0);
  tube(head, skin, 0, 0, 0, 0.17, 0.18, 0.17);
  ball(head, skin, 0, 0.225, 0, 0.377, 0.46, 0.37);
  ball(head, hair, 0, 0.345, -0.025, 0.397, 0.285, 0.38);
  ball(head, hair, -0.152, 0.255, -0.01, 0.09, 0.23, 0.22);
  ball(head, hair, 0, 0.205, -0.145, 0.32, 0.25, 0.124);
  ball(head, skin, 0, 0.225, 0.178, 0.081, 0.09, 0.071);
  for (const side of [-1, 1]) {
    ball(head, skin, side * 0.184, 0.215, -0.006, 0.064, 0.096, 0.06);
    ball(head, hair, side * 0.079, 0.261, 0.162, 0.028, 0.026, 0.024);
  }

  // Articulated 2-bone arms for IK hand placement on trolley & shelf reach
  const arms = [];
  const upperLen = 0.28,
    lowerLen = 0.27;
  for (const side of [-1, 1]) {
    const arm = group(body, side * 0.24, 0.47, 0.02);
    rod(arm, shirt, v(0, 0, 0), v(0, -upperLen, 0), 0.095);
    const forearm = group(arm, 0, -upperLen, 0);
    rod(forearm, skin, v(0, 0, 0), v(0, -lowerLen, 0), 0.062);
    const hand = group(forearm, 0, -lowerLen, 0);
    ball(hand, skin, 0, -0.02, 0.02, 0.11, 0.09, 0.13);
    arms.push({ arm, forearm, hand, side });
  }

  person.visible = false;

  // First-person hands resting on the trolley handle
  const fpHands = group(rig, 0, 0, 0);
  for (const side of [-1, 1]) {
    const x = side * 0.245;
    rod(fpHands, "#48684f", v(side * 0.34, 0.88, -0.39), v(x, 1.1, -0.065), 0.075);
    rod(fpHands, "#789378", v(x, 1.077, -0.092), v(x, 1.111, -0.048), 0.079);
    ball(fpHands, skin, x, 1.156, -0.006, 0.127, 0.1, 0.133, 0.18);
    for (let i = 0; i < 4; i++)
      ball(fpHands, skin, x + (i - 1.5) * 0.026, 1.147, 0.039, 0.032, 0.078, 0.052, 0.28);
    ball(fpHands, skin, x - side * 0.055, 1.146, -0.026, 0.052, 0.065, 0.089, 0.28);
  }

  let currentMode = "fpp";
  let isPushing = true;
  let motionBlend = 0;
  let crouchBlend = 0;

  function syncHandsVisibility() {
    const isThird = currentMode === "tpp";
    person.visible = isThird;
    // Do not render procedural cartoon hands in first-person view without an authorized rigged hand asset
    fpHands.visible = false;
  }

  function setCameraMode(mode) {
    currentMode = mode;
    syncHandsVisibility();
  }

  function setPushing(pushing) {
    isPushing = pushing;
    syncHandsVisibility();
  }

  function updatePose({
    dt = 1 / 60,
    moving,
    walkTime,
    speedNorm = 0,
    pitch = 0,
    yawOffset = 0,
    reach = 0,
    bend = 0,
    pushing = true,
  }) {
    if (pushing !== isPushing) setPushing(pushing);
    const blend = 1 - Math.exp(-10 * Math.max(0, dt));
    motionBlend += ((moving ? Math.min(1, speedNorm * 1.5) : 0) - motionBlend) * blend;
    crouchBlend += (bend - crouchBlend) * blend;
    legs.forEach(
      (l, i) => (l.rotation.x = Math.sin(walkTime + i * pi) * 0.36 * motionBlend),
    );
    hips.position.y =
      0.87 + Math.abs(Math.sin(walkTime)) * 0.024 * motionBlend - crouchBlend * 0.14;
    body.rotation.x = crouchBlend * 0.35;
    head.rotation.x += (Math.max(-0.45, Math.min(0.45, -pitch * 0.55)) - head.rotation.x) * blend;
    const yawDelta = Math.atan2(Math.sin(yawOffset - person.rotation.y), Math.cos(yawOffset - person.rotation.y));
    person.rotation.y += yawDelta * blend;
    head.rotation.y = 0;

    // IK placement: default target is the trolley handlebar (dy ≈ -0.27, dz ≈ +0.42 from shoulder)
    const handleDy = -0.27 + bend * 0.08;
    const handleDz = 0.42;
    const handleIK = solveTwoBoneIK(upperLen, lowerLen, handleDy, handleDz);

    // Right arm (arms[0]) blends toward shelf reach target during product pickup
    const reachDy = -0.05 - bend * 0.25;
    const reachDz = 0.52;
    const reachIK = solveTwoBoneIK(upperLen, lowerLen, reachDy, reachDz);

    arms.forEach(({ arm, forearm }, idx) => {
      if (idx === 0 && reach > 0.001) {
        arm.rotation.x = handleIK.shoulderX * (1 - reach) + reachIK.shoulderX * reach;
        forearm.rotation.x = handleIK.elbowX * (1 - reach) + reachIK.elbowX * reach;
      } else if (pushing) {
        arm.rotation.x = handleIK.shoulderX;
        forearm.rotation.x = handleIK.elbowX;
      } else {
        const swing = Math.sin(walkTime + idx * pi) * 0.28 * motionBlend;
        arm.rotation.x = swing;
        forearm.rotation.x = -0.15;
      }
    });
  }

  validateObject3DGeometries(person, "createShopper:person");
  validateObject3DGeometries(fpHands, "createShopper:fpHands");

  return {
    hips,
    legs,
    arms: arms.map((a) => a.hand),
    head,
    setCameraMode,
    setPushing,
    updatePose,
  };
}

export function createTrolley(rig) {
  const green = "#2b5240";
  const cart = group(rig, 0, 0, 0.43),
    wire = "#a7b3a9",
    rail = "#5e7066";
  const wheels = [];
  for (const x of [-0.275, 0.275])
    for (const z of [-0.31, 0.32]) {
      const w = group(cart, x, 0.13, z);
      wheels.push(w);
      tube(w, "#3b4640", 0, 0, 0, 0.185, 0.085, 0.185, 0, 0, pi / 2);
      tube(w, "#b7b8a7", 0, 0, 0, 0.091, 0.09, 0.091, 0, 0, pi / 2);
      rod(cart, rail, v(x, 0.15, z), v(x, 0.37, z), 0.025);
    }
  for (const side of [-1, 1]) {
    rod(cart, rail, v(side * 0.29, 0.27, 0.36), v(side * 0.29, 0.27, -0.35), 0.026);
    rod(cart, rail, v(side * 0.29, 0.27, 0.34), v(side * 0.32, 0.98, -0.39), 0.032);
    rod(cart, rail, v(side * 0.3, 0.65, -0.32), v(side * 0.33, 1.15, -0.42), 0.025);
  }
  function rim(y, w, depth) {
    const corners = [v(-w, y, -depth), v(w, y, -depth), v(w, y, depth), v(-w, y, depth)];
    corners.forEach((a, i) => rod(cart, wire, a, corners[(i + 1) % 4], 0.016));
  }
  box(cart, "#a8b1a4", 0, 0.59, 0, 0.53, 0.035, 0.62);
  for (let j = 0; j < 5; j++) rim(0.6 + j * 0.092, 0.264 + j * 0.017, 0.31 + j * 0.019);
  for (let i = 0; i <= 8; i++) {
    const f = i / 4 - 1;
    for (const s of [-1, 1]) {
      rod(cart, wire, v(f * 0.264, 0.6, s * 0.31), v(f * 0.332, 0.974, s * 0.386), 0.009);
      rod(cart, wire, v(s * 0.264, 0.6, f * 0.31), v(s * 0.332, 0.974, f * 0.386), 0.009);
    }
  }
  rod(cart, green, v(-0.35, 1.15, -0.42), v(0.35, 1.15, -0.42), 0.043);
  validateObject3DGeometries(cart, "createTrolley:cart");
  return { cart, wheels };
}
