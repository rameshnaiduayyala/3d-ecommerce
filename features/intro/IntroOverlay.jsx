import React from "react";
import { APP_CREDITS } from "../../config/credits.js";

export function IntroOverlay({ storeName = "Vanom", storeTagline = "", sceneTitle = "", onSkip }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 40,
        pointerEvents: "none",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "clamp(16px, 3vw, 32px)",
        background:
          "linear-gradient(180deg, rgba(12,16,20,0.42) 0%, rgba(12,16,20,0) 24%, rgba(12,16,20,0) 72%, rgba(12,16,20,0.52) 100%)",
      }}
    >
      <style>{`
        @keyframes introCreditFade {
          0% { opacity: 0; transform: translateY(6px); }
          15% { opacity: 1; transform: translateY(0); }
          85% { opacity: 1; transform: translateY(0); }
          100% { opacity: 0; transform: translateY(-4px); }
        }
      `}</style>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
        <div style={{ color: "#faf8ef" }}>
          <div
            style={{
              fontSize: "clamp(20px, 3vw, 32px)",
              fontWeight: 700,
              letterSpacing: "0.02em",
              textShadow: "0 2px 12px rgba(0,0,0,0.45)",
            }}
          >
            {storeName}
          </div>
          {storeTagline ? (
            <div style={{ fontSize: 13, opacity: 0.85, marginTop: 2 }}>{storeTagline}</div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onSkip}
          style={{
            pointerEvents: "auto",
            background: "rgba(20, 24, 30, 0.78)",
            color: "#faf8ef",
            border: "1px solid rgba(250, 248, 239, 0.28)",
            borderRadius: 999,
            padding: "9px 18px",
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            backdropFilter: "blur(8px)",
          }}
        >
          Skip Intro →
        </button>
      </div>

      <div
        style={{
          alignSelf: "center",
          textAlign: "center",
          color: "#faf8ef",
          animation: "introCreditFade 6.5s ease-in-out 1.2s both",
          textShadow: "0 2px 14px rgba(0,0,0,0.55)",
        }}
      >
        <div style={{ fontSize: 11, letterSpacing: "0.24em", textTransform: "uppercase", opacity: 0.78 }}>
          DESIGNED &amp; DEVELOPED BY
        </div>
        <div style={{ fontSize: "clamp(18px, 2.4vw, 26px)", fontWeight: 600, letterSpacing: "0.04em", marginTop: 6 }}>
          {APP_CREDITS.developerName}
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", color: "#faf8ef" }}>
        <div style={{ fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", opacity: 0.82 }}>
          {sceneTitle || "Store Tour"}
        </div>
        <div style={{ fontSize: 12, opacity: 0.68 }}>Press Esc or click Skip Intro</div>
      </div>
    </div>
  );
}
