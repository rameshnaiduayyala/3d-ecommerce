import { useEffect } from "react";

export function useKeyboardShortcuts({
  disabled,
  panel,
  open,
  worldRef,
  onToggleCamera,
  onToggleTrolley,
  onToggleDebug,
}) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (disabled) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "F3") {
        e.preventDefault();
        onToggleDebug?.();
        return;
      }
      if (e.code === "Escape") {
        if (panel) open("");
        return;
      }
      if (e.code === "KeyM") open(panel === "directory" ? "" : "directory");
      if (e.code === "KeyB") open(panel === "trolley" ? "" : "trolley");
      if (e.code === "KeyH") open(panel === "controls" ? "" : "controls");
      if (e.code === "KeyE" && !panel) worldRef.current?.interact?.();
      if (e.code === "KeyF" && !panel) worldRef.current?.inspect?.();
      if (e.code === "KeyV") onToggleCamera?.();
      if (e.code === "KeyG") onToggleTrolley?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [disabled, panel, open, worldRef, onToggleCamera, onToggleTrolley, onToggleDebug]);
}
