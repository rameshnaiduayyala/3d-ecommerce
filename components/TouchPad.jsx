import React, { useRef, useState } from "react";

export function TouchPad({ world, open, onToggleCamera, onInspect, hasProduct }) {
  const padRef = useRef(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const dragId = useRef(null);

  function updateStick(e) {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    world.current?.setJoystick(dx / maxR, dy / maxR);
  }

  function releaseStick() {
    dragId.current = null;
    setKnob({ x: 0, y: 0 });
    world.current?.setJoystick(0, 0);
  }

  return (
    <div className="mobileControls">
      <div
        ref={padRef}
        className="joystick"
        aria-label="Movement joystick"
        onPointerDown={(e) => {
          dragId.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateStick(e);
        }}
        onPointerMove={(e) => {
          if (dragId.current === e.pointerId) updateStick(e);
        }}
        onPointerUp={(e) => {
          if (dragId.current === e.pointerId) releaseStick();
        }}
        onPointerCancel={releaseStick}
        onLostPointerCapture={releaseStick}
      >
        <div
          className="joystickKnob"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      <div className="mobileActions">
        <button
          className="glass"
          disabled={!hasProduct}
          onClick={() => world.current?.interact()}
        >
          Interact
        </button>
        <button
          className="glass"
          disabled={!hasProduct}
          onClick={onInspect}
        >
          Inspect
        </button>
        <button className="glass" onClick={() => open("trolley")}>
          Trolley
        </button>
        <button className="glass" onClick={onToggleCamera}>
          Camera
        </button>
      </div>
    </div>
  );
}
