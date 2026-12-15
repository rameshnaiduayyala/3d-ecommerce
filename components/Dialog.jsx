import React, { useRef, useEffect } from "react";
import { Icon } from "./Icon.jsx";
export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <section className="sheet">
        <header>
          <h2>{title}</h2>
          <button className="square" aria-label="Close" onClick={onClose}>
            <Icon n="cross" />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
