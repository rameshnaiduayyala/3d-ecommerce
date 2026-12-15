import React from "react";
export function TouchPad({ world }) {
  return (
    <div className="touchpad" aria-label="Movement controls">
      {[
        ["w", "↑", "forward"],
        ["a", "←", "left"],
        ["s", "↓", "back"],
        ["d", "→", "right"],
      ].map(([k, s, label]) => (
        <button
          key={k}
          className={k}
          aria-label={"Walk " + label}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            world.current?.step(k);
          }}
          onPointerUp={() => world.current?.release(k)}
          onLostPointerCapture={() => world.current?.release(k)}
        >
          {s}
        </button>
      ))}
    </div>
  );
}
