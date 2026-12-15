import * as T from "three";
import { MOVEMENT_CONFIG } from "../config/movement.js";

export function createCameraManager({ defaultFov = 68 } = {}) {
  const cam = new T.PerspectiveCamera(defaultFov, 1, 0.035, 90);
  let cameraMode = "fpp";
  let camBlend = 0;
  let walkTime = 0;

  const eyeOffset = new T.Vector3();
  const thirdPersonOffset = new T.Vector3();
  const camTarget = new T.Vector3();
  const forwardVec = new T.Vector3();
  const upAxis = new T.Vector3(0, 1, 0);

  function setAspect(w, h) {
    cam.aspect = (w || 1) / (h || 1);
    cam.updateProjectionMatrix();
  }

  function setFov(nextFov) {
    const clamped = Math.max(55, Math.min(85, Number(nextFov) || 68));
    cam.fov = clamped;
    cam.updateProjectionMatrix();
    return clamped;
  }

  function getFov() {
    return cam.fov;
  }

  function setMode(mode) {
    cameraMode = mode === "tpp" ? "tpp" : "fpp";
    return cameraMode;
  }

  function getMode() {
    return cameraMode;
  }

  function getBlend() {
    return camBlend;
  }

  function update(dt, { rig, pitch, crouch, moving, trolleyAttached, speedNorm, bobEnabled }) {
    if (moving) walkTime += dt * (4.6 + speedNorm * 3.8);
    const targetBlend = cameraMode === "tpp" ? 1 : 0;
    camBlend += (targetBlend - camBlend) * (1 - Math.exp(-9 * dt));

    const baseEyeH = crouch ? MOVEMENT_CONFIG.crouchHeight : MOVEMENT_CONFIG.standingHeight;
    const bobAmp =
      bobEnabled && moving && camBlend < 0.5
        ? (trolleyAttached ? 0.005 : 0.010) * Math.min(1, speedNorm)
        : 0;
    const bobY = Math.sin(walkTime * 2) * bobAmp;
    const bobX = Math.cos(walkTime) * bobAmp * 0.45;

    eyeOffset.set(bobX, baseEyeH + bobY, trolleyAttached ? -0.1 : 0).applyAxisAngle(
      upAxis,
      rig.rotation.y,
    );
    thirdPersonOffset
      .set(0, baseEyeH + 0.58, -1.72)
      .applyAxisAngle(upAxis, rig.rotation.y);

    cam.position.copy(rig.position).add(eyeOffset.lerp(thirdPersonOffset, camBlend));
    forwardVec
      .set(0, Math.sin(pitch), Math.cos(pitch))
      .applyAxisAngle(upAxis, rig.rotation.y);

    if (camBlend > 0.05) {
      camTarget
        .copy(rig.position)
        .add(eyeOffset.set(0, 1.38 + Math.sin(pitch) * 1.4, 0))
        .addScaledVector(forwardVec, 3.2);
      cam.lookAt(camTarget);
    } else {
      camTarget.copy(cam.position).add(forwardVec);
      cam.lookAt(camTarget);
    }

    return walkTime;
  }

  return { cam, setAspect, setFov, getFov, setMode, getMode, getBlend, update };
}
