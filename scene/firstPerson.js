export function firstPersonControls(
  canvas,
  { canMove, interact, cancelRoute },
) {
  const held = new Set(),
    events = new AbortController(),
    options = { signal: events.signal };
  let turn = 0,
    pitch = -0.17,
    drag = null;
  const aliases = {
    arrowup: "w",
    arrowdown: "s",
    arrowleft: "a",
    arrowright: "d",
  };
  function press(key) {
    if (canMove()) {
      cancelRoute();
      held.add(aliases[key] || key);
    }
  }
  function release(key) {
    held.delete(aliases[key] || key);
  }
  function reset() {
    held.clear();
    turn = 0;
    drag = null;
  }
  function look(x, y) {
    if (!canMove()) return;
    cancelRoute();
    turn -= x * 0.003;
    pitch = Math.max(-1.14, Math.min(0.94, pitch - y * 0.0026));
  }
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "First-person grocery store");
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!canMove()) return;
      if (document.pointerLockElement === canvas) {
        interact();
        return;
      }
      canvas.focus();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
      canvas.setPointerCapture(e.pointerId);
    },
    options,
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (
        document.pointerLockElement === canvas ||
        !drag ||
        drag.id !== e.pointerId
      )
        return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.distance += Math.hypot(dx, dy);
      look(dx, dy);
    },
    options,
  );
  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (drag.distance < 5) {
        if (document.pointerLockElement === canvas || e.pointerType === "touch")
          interact();
        else canvas.requestPointerLock?.()?.catch(() => {});
      }
      drag = null;
    },
    options,
  );
  document.addEventListener(
    "mousemove",
    (e) => {
      if (document.pointerLockElement === canvas)
        look(e.movementX, e.movementY);
    },
    options,
  );
  document.addEventListener("pointerlockchange", reset, options);
  canvas.addEventListener("pointercancel", reset, options);
  window.addEventListener(
    "keydown",
    (e) => {
      if (!canMove() || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (["w", "a", "s", "d", ...Object.keys(aliases)].includes(key)) {
        e.preventDefault();
        press(key);
      }
      if (key === "e" && !e.repeat) {
        e.preventDefault();
        interact();
      }
      if (key === "q" || key === "r") {
        look(key === "q" ? -22 : 22, 0);
      }
    },
    options,
  );
  window.addEventListener(
    "keyup",
    (e) => release(e.key.toLowerCase()),
    options,
  );
  window.addEventListener("blur", reset, options);
  return {
    get pitch() {
      return pitch;
    },
    press,
    release,
    reset,
    consumeTurn() {
      const delta = turn;
      turn = 0;
      return delta;
    },
    movement() {
      const x = Number(held.has("d")) - Number(held.has("a")),
        z = Number(held.has("s")) - Number(held.has("w")),
        length = Math.hypot(x, z) || 1;
      return { x: x / length, z: z / length };
    },
    dispose() {
      events.abort();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    },
  };
}
