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
      }}
    >
      <style>{`
        @keyframes cinemaBeatOne {
          0% { opacity: 0; transform: translateY(10px) scale(0.985); letter-spacing: 0.28em; }
          16% { opacity: 1; transform: translateY(0) scale(1); letter-spacing: 0.14em; }
          82% { opacity: 1; transform: translateY(0) scale(1); }
          100% { opacity: 0; transform: translateY(-8px) scale(1.01); }
        }
        @keyframes cinemaBeatTwo {
          0% { opacity: 0; transform: translateY(10px) scale(0.985); }
          18% { opacity: 1; transform: translateY(0) scale(1); }
          84% { opacity: 1; transform: translateY(0) scale(1); }
          100% { opacity: 0; transform: translateY(-6px); }
        }
        @keyframes cinemaProgress {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
      `}</style>

      {/* Top cinema letterbox bar */}
      <div
        style={{
          height: "clamp(46px, 7vh, 68px)",
          background: "linear-gradient(180deg, rgba(8,10,14,0.96) 0%, rgba(8,10,14,0.82) 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 clamp(16px, 3vw, 36px)",
          borderBottom: "1px solid rgba(216,173,72,0.18)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#faf8ef" }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: "#d8ad48",
              boxShadow: "0 0 8px rgba(216,173,72,0.7)",
            }}
          />
          <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.22em", textTransform: "uppercase", opacity: 0.9 }}>
            {storeName}
          </span>
        </div>

        <button
          type="button"
          onClick={onSkip}
          style={{
            pointerEvents: "auto",
            background: "rgba(255, 255, 255, 0.08)",
            color: "#faf8ef",
            border: "1px solid rgba(250, 248, 239, 0.28)",
            borderRadius: 999,
            padding: "7px 16px",
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: "0.06em",
            cursor: "pointer",
          }}
        >
          Skip Intro →
        </button>
      </div>

      {/* Center cinematic title beats */}
      <div style={{ position: "relative", display: "grid", placeItems: "center", flex: 1 }}>
        {/* Beat 1: Developer Credit */}
        <div
          style={{
            position: "absolute",
            textAlign: "center",
            color: "#faf8ef",
            animation: "cinemaBeatOne 5.2s cubic-bezier(0.22, 1, 0.36, 1) 0.4s both",
            textShadow: "0 4px 24px rgba(0,0,0,0.75)",
            padding: "0 20px",
          }}
        >
          <div
            style={{
              fontSize: 12,
              letterSpacing: "0.34em",
              textTransform: "uppercase",
              color: "#d8ad48",
              fontWeight: 500,
              fontFamily: '"Cormorant Garamond", "Playfair Display", Georgia, serif',
            }}
          >
            DESIGNED &amp; DEVELOPED
          </div>
          <div
            style={{
              width: 64,
              height: 1,
              background: "linear-gradient(90deg, transparent, #d8ad48, transparent)",
              margin: "10px auto 12px",
            }}
          />
          <div
            style={{
              fontSize: "clamp(28px, 4.2vw, 48px)",
              fontWeight: 600,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              fontFamily: '"Cinzel", "Playfair Display", Georgia, serif',
            }}
          >
            {APP_CREDITS.developerName}
          </div>
        </div>

        {/* Beat 2: Store Branding Reveal */}
        <div
          style={{
            position: "absolute",
            textAlign: "center",
            color: "#faf8ef",
            animation: "cinemaBeatTwo 6.0s cubic-bezier(0.22, 1, 0.36, 1) 5.8s both",
            textShadow: "0 4px 24px rgba(0,0,0,0.75)",
            padding: "0 20px",
          }}
        >
          <div style={{ fontSize: 11, letterSpacing: "0.32em", textTransform: "uppercase", opacity: 0.78 }}>
            WELCOME TO
          </div>
          <div
            style={{
              fontSize: "clamp(30px, 4.6vw, 52px)",
              fontWeight: 600,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              fontFamily: '"Cinzel", "Playfair Display", Georgia, serif',
              marginTop: 6,
            }}
          >
            {storeName}
          </div>
          {storeTagline ? (
            <div style={{ fontSize: 14, opacity: 0.85, marginTop: 6, letterSpacing: "0.08em" }}>
              {storeTagline}
            </div>
          ) : null}
        </div>
      </div>

      {/* Bottom cinema letterbox bar */}
      <div
        style={{
          height: "clamp(44px, 6.5vh, 62px)",
          background: "linear-gradient(0deg, rgba(8,10,14,0.96) 0%, rgba(8,10,14,0.82) 100%)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 clamp(16px, 3vw, 36px)",
          borderTop: "1px solid rgba(255,255,255,0.08)",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 2,
            background: "#d8ad48",
            transformOrigin: "left center",
            animation: "cinemaProgress 20.0s linear 0s forwards",
            opacity: 0.85,
          }}
        />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#faf8ef" }}>
          <div style={{ fontSize: 11, letterSpacing: "0.22em", textTransform: "uppercase", opacity: 0.82 }}>
            {sceneTitle || "Store Tour"}
          </div>
          <div style={{ fontSize: 11, letterSpacing: "0.08em", opacity: 0.62 }}>
            Developed by {APP_CREDITS.developerName} · Press Esc to skip
          </div>
        </div>
      </div>
    </div>
  );
}
