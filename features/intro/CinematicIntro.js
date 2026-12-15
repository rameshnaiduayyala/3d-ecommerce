import * as T from "three";
import { buildIntroCameraPaths, getIntroSceneTitle } from "./cameraPaths.js";

function isReducedMotionPreferred(getReducedMotion) {
  if (typeof getReducedMotion === "function" && getReducedMotion()) return true;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return false;
}

/**
 * Manages the 18-second 6-scene cinematic store introduction.
 * Independent from catalog, cart, and movement controls.
 */
export function createCinematicIntro({
  cam,
  rig,
  doorController = null,
  getReducedMotion = null,
  onStateChange = null,
  durationSec = 18.0,
} = {}) {
  let hasPlayed = false;
  let active = false;
  let elapsed = 0;
  let lastSceneTitle = "";
  let curves = null;
  let doorTriggerPos = new T.Vector3(0, 0, 8.2);

  const _pos = new T.Vector3();
  const _look = new T.Vector3();
  const _lookHelper = new T.Object3D();

  function finish() {
    if (!active) return;
    active = false;
    lastSceneTitle = "";
    hasPlayed = true;
    onStateChange?.({ active: false, progress: 1, sceneTitle: "" });
  }

  function start({
    force = false,
    ex = 0,
    ez = 8.0,
    checkoutPos = null,
    playerPos = rig?.position,
    playerYaw = rig?.rotation?.y ?? Math.PI,
  } = {}) {
    if (!force && (hasPlayed || isReducedMotionPreferred(getReducedMotion))) {
      hasPlayed = true;
      onStateChange?.({ active: false, progress: 1, sceneTitle: "" });
      return false;
    }

    curves = buildIntroCameraPaths({
      ex,
      ez,
      checkoutPos,
      playerPos,
      playerYaw,
    });
    doorTriggerPos.set(ex, 0, ez + 0.2);
    elapsed = 0;
    active = true;
    lastSceneTitle = getIntroSceneTitle(0);
    onStateChange?.({ active: true, progress: 0, sceneTitle: lastSceneTitle });
    return true;
  }

  function skip() {
    finish();
  }

  function update(dt) {
    if (!active || !cam || !curves) return false;
    elapsed += Math.max(0, dt);
    const rawU = Math.min(1, elapsed / durationSec);
    // Gentle ease-in-out at start and end
    const u = rawU * rawU * (3 - 2 * rawU);

    curves.posCurve.getPointAt(u, _pos);
    curves.lookCurve.getPointAt(u, _look);

    cam.position.copy(_pos);
    _lookHelper.position.copy(_pos);
    _lookHelper.lookAt(_look);
    cam.quaternion.slerp(_lookHelper.quaternion, Math.min(1, dt * 8 + 0.25));
    // Subtle drone banking roll that levels out smoothly before first-person handoff
    const bankEnv = Math.sin(rawU * Math.PI);
    cam.rotateZ(Math.sin(rawU * Math.PI * 3.0) * 0.025 * bankEnv);

    // Open automatic sliding entrance doors before passing through in Scene 3
    if (rawU >= 0.32 && rawU <= 0.60) {
      doorController?.update?.(dt, doorTriggerPos);
    }

    const sceneTitle = getIntroSceneTitle(rawU);
    if (sceneTitle !== lastSceneTitle) {
      lastSceneTitle = sceneTitle;
      onStateChange?.({ active: true, progress: rawU, sceneTitle });
    }

    if (rawU >= 1) {
      finish();
    }
    return true;
  }

  return {
    start,
    skip,
    update,
    isActive: () => active,
    dispose: () => {
      active = false;
      curves = null;
    },
  };
}
