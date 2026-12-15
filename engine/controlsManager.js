const MAX_PITCH = (75 * Math.PI) / 180;

export function firstPersonControls(
  canvas,
  {
    initialYaw = Math.PI,
    canMove,
    interact,
    inspect,
    cancelRoute,
    onCapture,
    onCaptureError,
    hasTarget = () => false,
    refreshTarget,
    allowJump = false,
  },
) {
  const keyboard = new Set();
  const touchKeys = new Set();
  const events = new AbortController();
  const options = { signal: events.signal };

  let targetYaw = initialYaw;
  let targetPitch = -0.12;
  let yaw = initialYaw;
  let pitch = -0.12;
  let sensitivity = 0.0022;
  const damping = 30;

  let crouched = false;
  let jump = false;
  let touchDrag = null;
  let rightDrag = null;
  let lastMouse = null;
  const joystick = { x: 0, z: 0 };
  const pointer = { x: 0, y: 0 };

  const captured = () => document.pointerLockElement === canvas;

  function setPointer(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function reset() {
    keyboard.clear();
    touchKeys.clear();
    joystick.x = 0;
    joystick.z = 0;
    jump = false;
    touchDrag = null;
    rightDrag = null;
    lastMouse = null;
  }

  function look(dx, dy, scale = 1) {
    if (!canMove() || (!dx && !dy)) return;
    const clampedX = Math.max(-240, Math.min(240, dx));
    const clampedY = Math.max(-240, Math.min(240, dy));
    targetYaw -= clampedX * sensitivity * scale;
    targetPitch = Math.max(
      -MAX_PITCH,
      Math.min(MAX_PITCH, targetPitch - clampedY * sensitivity * scale),
    );
  }

  function requestLock() {
    if (captured()) return;
    try {
      if (!canvas.requestPointerLock) {
        onCaptureError?.();
        return;
      }
      canvas.requestPointerLock()?.catch(() => onCaptureError?.());
    } catch {
      onCaptureError?.();
    }
  }

  function releaseLock() {
    if (captured()) document.exitPointerLock();
  }

  function held(code) {
    return keyboard.has(code);
  }

  canvas.tabIndex = 0;
  canvas.setAttribute(
    "aria-label",
    "3D supermarket viewport. Click to lock mouse or right-drag to look around.",
  );

  canvas.addEventListener("contextmenu", (e) => e.preventDefault(), options);

  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!canMove()) return;
      canvas.focus();
      if (e.pointerType === "mouse") {
        if (!captured()) {
          setPointer(e);
          refreshTarget?.();
        }
        if (e.button === 2) {
          rightDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
          canvas.setPointerCapture(e.pointerId);
          return;
        }
        if (e.button === 0) {
          if (hasTarget()) {
            inspect?.();
          } else if (captured()) {
            interact();
          } else {
            requestLock();
          }
        }
        return;
      }
      // Touch: right-side drag rotates camera
      touchDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
      canvas.setPointerCapture(e.pointerId);
    },
    options,
  );

  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "mouse") {
        if (captured()) return;
        setPointer(e);
        if (rightDrag && rightDrag.id === e.pointerId) {
          const dx = e.clientX - rightDrag.x;
          const dy = e.clientY - rightDrag.y;
          rightDrag.x = e.clientX;
          rightDrag.y = e.clientY;
          look(dx, dy);
        }
        lastMouse = { x: e.clientX, y: e.clientY };
        return;
      }
      if (!touchDrag || touchDrag.id !== e.pointerId) return;
      const dx = e.clientX - touchDrag.x;
      const dy = e.clientY - touchDrag.y;
      touchDrag.x = e.clientX;
      touchDrag.y = e.clientY;
      touchDrag.distance += Math.hypot(dx, dy);
      look(dx, dy);
    },
    options,
  );

  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (rightDrag && rightDrag.id === e.pointerId) {
        rightDrag = null;
        return;
      }
      if (!touchDrag || touchDrag.id !== e.pointerId) return;
      const tapped = touchDrag.distance < 6;
      touchDrag = null;
      if (tapped) {
        setPointer(e);
        refreshTarget?.();
        if (hasTarget()) inspect?.();
        else interact();
      }
    },
    options,
  );

  document.addEventListener(
    "mousemove",
    (e) => {
      if (captured()) look(e.movementX, e.movementY, 1);
    },
    options,
  );

  document.addEventListener(
    "pointerlockchange",
    () => {
      reset();
      if (captured()) {
        pointer.x = 0;
        pointer.y = 0;
      }
      onCapture?.(captured());
    },
    options,
  );

  canvas.addEventListener("pointercancel", reset, options);
  canvas.addEventListener("pointerleave", () => { lastMouse = null; }, options);

  window.addEventListener(
    "keydown",
    (e) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target.closest?.("input,textarea,select,[contenteditable=true]")
      )
        return;

      if (e.code === "Escape") {
        cancelRoute?.();
        releaseLock();
        return;
      }

      if (!canMove()) return;

      if (
        [
          "KeyW",
          "KeyS",
          "KeyA",
          "KeyD",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
          "ShiftLeft",
          "ShiftRight",
        ].includes(e.code)
      ) {
        e.preventDefault();
        if (
          e.code !== "ArrowLeft" &&
          e.code !== "ArrowRight" &&
          e.code !== "ShiftLeft" &&
          e.code !== "ShiftRight"
        ) {
          cancelRoute?.();
        }
        keyboard.add(e.code);
      } else if (e.code === "KeyE" && !e.repeat) {
        e.preventDefault();
        interact();
      } else if (e.code === "KeyF" && !e.repeat) {
        e.preventDefault();
        inspect?.();
      } else if (e.code === "KeyC" && !e.repeat) {
        cancelRoute?.();
        crouched = !crouched;
      } else if (
        allowJump &&
        e.code === "Space" &&
        !e.target.closest?.("button,a")
      ) {
        e.preventDefault();
        if (!e.repeat) {
          cancelRoute?.();
          jump = true;
          crouched = false;
        }
      }
    },
    options,
  );

  window.addEventListener("keyup", (e) => keyboard.delete(e.code), options);
  window.addEventListener("blur", reset, options);
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) reset();
    },
    options,
  );

  function update(dt) {
    if (canMove()) {
      const turnDir = (held("ArrowLeft") ? 1 : 0) - (held("ArrowRight") ? 1 : 0);
      if (turnDir !== 0) targetYaw += turnDir * 2.1 * dt;
    }
    const factor = 1 - Math.exp(-damping * dt);
    yaw += (targetYaw - yaw) * factor;
    pitch += (targetPitch - pitch) * factor;
  }

  return {
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    get crouched() {
      return crouched;
    },
    get fast() {
      return !crouched && (held("ShiftLeft") || held("ShiftRight"));
    },
    get pointer() {
      return captured() ? { x: 0, y: 0 } : pointer;
    },
    get captured() {
      return captured();
    },
    setSensitivity(val) {
      sensitivity = Math.max(0.0006, Math.min(0.008, val));
    },
    setYaw(nextYaw) {
      yaw = nextYaw;
      targetYaw = nextYaw;
    },
    setJoystick(x, z) {
      if (Math.hypot(x, z) > 0.05) cancelRoute?.();
      joystick.x = x;
      joystick.z = z;
    },
    press(key) {
      if (canMove()) {
        cancelRoute?.();
        touchKeys.add(key);
      }
    },
    release(key) {
      touchKeys.delete(key);
    },
    consumeJump() {
      const value = jump;
      jump = false;
      return value;
    },
    movement() {
      const kx =
        (held("KeyD") || touchKeys.has("d") ? 1 : 0) -
        (held("KeyA") || touchKeys.has("a") ? 1 : 0);
      const kz =
        (held("KeyS") || held("ArrowDown") || touchKeys.has("s") ? 1 : 0) -
        (held("KeyW") || held("ArrowUp") || touchKeys.has("w") ? 1 : 0);
      let x = kx + joystick.x;
      let z = kz + joystick.z;
      const len = Math.hypot(x, z);
      if (len > 1) {
        x /= len;
        z /= len;
      }
      return { x, z };
    },
    requestLock,
    releaseLock,
    update,
    reset,
    dispose() {
      events.abort();
      releaseLock();
    },
  };
}
