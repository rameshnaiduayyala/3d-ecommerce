const keys = {
  KeyW: "w", KeyS: "s", KeyA: "a", KeyD: "d",
  ArrowUp: "w", ArrowDown: "s", ArrowLeft: "a", ArrowRight: "d",
  ShiftLeft: "sprint", ShiftRight: "sprint",
};

export function firstPersonControls(canvas, { canMove, interact, cancelRoute, onCapture, onCaptureError, allowJump = false }) {
  const keyboard = new Set(), touch = new Set();
  const events = new AbortController(), options = {signal: events.signal};
  let turn = 0, pitch = -.17, crouched = false, jump = false, drag = null, lastMouse = null;
  const pointer = { x: 0, y: 0 };
  const captured = () => document.pointerLockElement === canvas;

  function setPointer(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function reset() {
    keyboard.clear(); touch.clear(); turn = 0; jump = false; crouched = false; drag = null; lastMouse = null;
  }
  function look(dx, dy, sensitivity = .0026) {
    if (!canMove() || (!dx && !dy)) return;
    cancelRoute();
    turn -= dx * sensitivity;
    pitch = Math.max(-1.35, Math.min(1.35, pitch - dy * sensitivity));
  }
  function press(key) {
    if (canMove()) { cancelRoute(); touch.add(key); }
  }
  function held(action) {
    return touch.has(action) || [...keyboard].some(code => keys[code] === action);
  }

  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "First-person store. Move the mouse to look around.");
  canvas.addEventListener("pointerdown", e => {
    if (!canMove() || e.button !== 0) return;
    canvas.focus();
    if (!captured()) setPointer(e);
    if (e.pointerType === "mouse") { interact(); return; }
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY, distance:0 };
    canvas.setPointerCapture(e.pointerId);
  }, options);
  canvas.addEventListener("pointermove", e => {
    if (captured()) return;
    if (e.pointerType === "mouse") {
      setPointer(e);
      if (lastMouse) look(e.clientX - lastMouse.x, e.clientY - lastMouse.y, .0055);
      lastMouse = { x: e.clientX, y: e.clientY };
      return;
    }
    if (drag?.id !== e.pointerId) return;
    const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    drag.x=e.clientX; drag.y=e.clientY; drag.distance+=Math.hypot(dx,dy);
    look(dx,dy);
  }, options);
  canvas.addEventListener("pointerup", e => {
    if(drag?.id!==e.pointerId) return;
    const tapped=drag.distance<5; drag=null;
    if (tapped) interact();
  }, options);
  document.addEventListener("mousemove", e => { if(captured())look(e.movementX,e.movementY); }, options);
  document.addEventListener("pointerlockchange", () => {reset();pointer.x=0;pointer.y=0;onCapture?.(captured());}, options);
  canvas.addEventListener("pointercancel", reset, options);
  canvas.addEventListener("pointerleave", () => { lastMouse = null; }, options);
  window.addEventListener("keydown", e => {
    if(!canMove() || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input,textarea,select,[contenteditable=true]"))return;
    if(e.code === "KeyL" && !e.repeat) {
      if(captured()) document.exitPointerLock();
      else {
        try {
          if (!canvas.requestPointerLock) { onCaptureError?.(); return; }
          canvas.requestPointerLock()?.catch(() => onCaptureError?.());
        } catch { onCaptureError?.(); }
      }
      return;
    }
    if(e.code in keys){
      e.preventDefault();cancelRoute();keyboard.add(e.code);
    } else if(e.code==="KeyE" || e.code==="KeyF"){
      e.preventDefault();if(!e.repeat)interact();
    } else if(e.code==="KeyC"){
      if(!e.repeat){cancelRoute();crouched=!crouched;}
    } else if(allowJump && e.code==="Space" && !e.target.closest?.("button,a")){
      e.preventDefault();if(!e.repeat){cancelRoute();jump=true;crouched=false;}
    } else if(e.code==="KeyQ" || e.code==="KeyR")look(e.code==="KeyQ"?-22:22,0);
  }, options);
  window.addEventListener("keyup", e => keyboard.delete(e.code), options);
  window.addEventListener("blur", reset, options);
  return {
    get pitch(){return pitch;},
    get crouched(){return crouched;},
    get pointer(){return captured()?{x:0,y:0}:pointer;},
    get speed(){return crouched?1.15:held("sprint")?3.65:2.15;},
    consumeJump(){const value=jump;jump=false;return value;},
    press, release:key=>touch.delete(key), reset,
    consumeTurn(){const value=turn;turn=0;return value;},
    movement(){
      const x=Number(held("d"))-Number(held("a")), z=Number(held("s"))-Number(held("w"));
      const length=Math.hypot(x,z)||1;
      return {x:x/length,z:z/length};
    },
    dispose(){events.abort();if(captured())document.exitPointerLock();}
  };
}
