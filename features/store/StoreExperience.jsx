import React, { useEffect, useRef, useState } from "react";
import { QUALITY_CYCLE } from "../../config/movement.js";
import { createEngine } from "../../engine/createEngine.js";
import {
  loadSavedInspectedId,
  loadSavedQuality,
  persistInspectedId,
  persistQuality,
} from "../../stores/appStore.js";
import { useCart } from "../../hooks/useCart.js";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts.js";
import { StoreHUD } from "../../components/StoreHUD.jsx";
import { IntroOverlay } from "../intro/IntroOverlay.jsx";
import { APP_CREDITS } from "../../config/credits.js";
import { Dialog } from "../../components/Dialog.jsx";
import { Trolley } from "../trolley/Trolley.jsx";
import { Directory } from "../departments/Directory.jsx";
import { ProductInspector } from "../products/ProductInspector.jsx";
import "../../style.css";

export function StoreExperience({ catalog, storeSettings = null, categoryTree = [] }) {
  const [session, setSession] = useState({ catalog, version: 0 });
  if (session.catalog !== catalog) {
    setSession({ catalog, version: session.version + 1 });
  }
  return (
    <ShoppingSession
      key={session.version}
      catalog={catalog}
      storeSettings={storeSettings}
      categoryTree={categoryTree}
    />
  );
}

function ShoppingSession({ catalog, storeSettings = null, categoryTree = [] }) {
  const goods = catalog.products || [];
  const host = useRef(null);
  const world = useRef(null);
  const shell = useRef(null);
  const timer = useRef(null);

  const defaultCurrency = storeSettings?.defaultCurrency || "USD";

  const [location, setLocation] = useState("Store entrance plaza");
  const [focused, setFocus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [captured, setCaptured] = useState(false);
  const [images, setImages] = useState({});
  const [panel, setPanel] = useState("");
  const [inspectedId, setInspectedId] = useState(() => loadSavedInspectedId(catalog.byId));
  const [cameraMode, setCameraMode] = useState("fpp");
  const [trolleyAttached, setTrolleyAttached] = useState(true);
  const [headBob, setHeadBob] = useState(true);
  const [fov, setFov] = useState(68);
  const [sensitivity, setSensitivity] = useState(0.0022);
  const [quality, setQuality] = useState(loadSavedQuality);
  const [muted, setMuted] = useState(false);
  const [sfxVolume, setSfxVolume] = useState(0.7);
  const [musicVolume, setMusicVolume] = useState(0.25);
  const [notice, setNotice] = useState("");
  const [navState, setNavState] = useState(null);
  const [full, setFull] = useState(false);
  const [introActive, setIntroActive] = useState(false);
  const [introSceneTitle, setIntroSceneTitle] = useState("");
  const [error, setError] = useState("");
  const [loadState, setLoadState] = useState({
    active: true,
    progress: 0,
    stage: "Initializing 3D foundation...",
    warnings: [],
    error: "",
  });

  const [debugOpen, setDebugOpen] = useState(false);
  const [renderDebug, setRenderDebug] = useState({
    exposure: 1.0,
    envIntensity: 0.48,
    ambientIntensity: 0.91,
    shadows: true,
  });

  function say(s) {
    setNotice(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 2100);
  }

  function open(p) {
    world.current?.pause(!!p);
    setPanel(p);
  }

  function inspectProduct(id) {
    if (!id) return;
    setInspectedId(id);
    open("inspect");
  }

  const cart = useCart({
    catalogById: catalog.byId,
    defaultCurrency,
    worldRef: world,
    say,
    onInspectVariable: inspectProduct,
  });

  useEffect(() => {
    persistInspectedId(inspectedId);
  }, [inspectedId]);

  useEffect(() => {
    persistQuality(quality);
  }, [quality]);

  useEffect(() => {
    try {
      world.current = createEngine(
        host.current,
        {
          initialQuality: quality,
          initialBasket: cart.initialBasketIds,
          storeSettings,
          categoryTree,
          onCapture: setCaptured,
          onIntroChange: (st) => {
            if (typeof st === "object" && st !== null) {
              setIntroActive(!!st.active);
              setIntroSceneTitle(st.sceneTitle || "");
            } else {
              setIntroActive(!!st);
            }
          },
          onQuality: (tier) => setQuality(tier),
          setImages,
          setLocation,
          setBusy,
          onInspect: setFocus,
          onOpenInspector: inspectProduct,
          onOpenCart: () => open("trolley"),
          onNavigationChange: setNavState,
          onBeforeCollect: (id) => cart.validate3DCollect(id),
          onCollect: cart.handle3DCollect,
          onLoadProgress: (info) =>
            setLoadState({
              active: info.progress < 100 && !info.error,
              progress: info.progress,
              stage: info.stage,
              warnings: info.warnings || [],
              error: info.error || "",
            }),
          onLoadError: (msg) => {
            setError(msg);
            setLoadState((prev) => ({ ...prev, active: false, error: msg }));
          },
          say,
        },
        catalog,
      );
    } catch (e) {
      setError("Enable WebGL in your browser to enter the 3D scene.");
      console.error(e);
    }
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      world.current?.dispose();
      clearTimeout(timer.current);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, []);

  function toggleCamera() {
    setCameraMode((prev) => {
      const next = prev === "fpp" ? "tpp" : "fpp";
      world.current?.setCameraMode(next);
      say(next === "tpp" ? "Third-person view" : "First-person view");
      return next;
    });
  }

  function toggleTrolley() {
    const next = world.current?.toggleTrolley();
    if (typeof next === "boolean") setTrolleyAttached(next);
  }

  function cycleQuality() {
    setQuality((prev) => {
      const idx = QUALITY_CYCLE.indexOf(prev);
      const next = QUALITY_CYCLE[(idx + 1) % QUALITY_CYCLE.length];
      world.current?.setQuality(next);
      say(`Graphics: ${next.toUpperCase()}`);
      return next;
    });
  }

  function toggleMute() {
    setMuted((prev) => {
      const next = !prev;
      world.current?.setAudioMuted(next);
      say(next ? "Audio muted" : "Audio enabled");
      return next;
    });
  }

  useKeyboardShortcuts({
    disabled: false,
    panel,
    open,
    worldRef: world,
    onToggleCamera: toggleCamera,
    onToggleTrolley: toggleTrolley,
    onToggleDebug: () => setDebugOpen((v) => !v),
  });

  useEffect(() => {
    if (!debugOpen) return;
    const refresh = () => {
      if (world.current?.getRenderDebug) setRenderDebug(world.current.getRenderDebug());
    };
    refresh();
    const id = setInterval(refresh, 400);
    return () => clearInterval(id);
  }, [debugOpen]);

  function updateRenderDebug(patch) {
    setRenderDebug((prev) => {
      const next = { ...prev, ...patch };
      world.current?.setRenderDebug?.(patch);
      return next;
    });
  }

  const product = goods.find((p) => p.id === focused);
  const inspectedProduct = goods.find((p) => p.id === inspectedId);
  const inspectedDept = inspectedProduct
    ? catalog.departments.find((d) => d.id === inspectedProduct.departmentId)
    : null;

  return (
    <main className="experience" ref={shell}>
      <div className={"world" + (product ? " target" : "")} ref={host} />
      {loadState.active && !error && (
        <div className="loadingOverlay" role="status" aria-live="polite">
          <div className="loadingCard">
            <div className="loadingBrand">{storeSettings?.storeName || "STORE"}</div>
            <p className="loadingStage">{loadState.stage}</p>
            <div className="loadingBarTrack">
              <div className="loadingBarFill" style={{ width: `${Math.max(4, loadState.progress)}%` }} />
            </div>
            <small style={{ display: "block", marginTop: 8, opacity: 0.75 }}>{Math.round(loadState.progress)}%</small>
            <small style={{ display: "block", marginTop: 12, opacity: 0.6, fontSize: 11, letterSpacing: "0.08em" }}>
              Crafted by {APP_CREDITS.brandCredit}
            </small>
          </div>
        </div>
      )}
      {introActive && !loadState.active && (
        <IntroOverlay
          storeName={storeSettings?.storeName || "Vanom"}
          storeTagline={storeSettings?.storeTagline || ""}
          sceneTitle={introSceneTitle}
          onSkip={() => world.current?.skipIntro?.()}
        />
      )}
      {error && (
        <div className="error">
          <p>{error}</p>
        </div>
      )}
      {debugOpen && (
        <aside className="renderDebug" style={{ position: "fixed", top: 70, right: 16, zIndex: 40, background: "rgba(18,22,26,0.92)", color: "#faf8ef", padding: "12px 14px", borderRadius: 10, width: 250, fontSize: 12, boxShadow: "0 10px 28px rgba(0,0,0,0.35)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <strong>Render Debug (F3)</strong>
            <button onClick={() => setDebugOpen(false)} style={{ background: "none", border: "none", color: "#faf8ef", cursor: "pointer", fontSize: 15 }}>×</button>
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            <label>
              <span>Exposure: {Number(renderDebug.exposure || 1).toFixed(2)}</span>
              <input type="range" min="0.6" max="1.6" step="0.05" value={renderDebug.exposure ?? 1.0} onChange={(e) => updateRenderDebug({ exposure: parseFloat(e.target.value) })} />
            </label>
            <label>
              <span>Env IBL: {Number(renderDebug.envIntensity || 0.48).toFixed(2)}</span>
              <input type="range" min="0" max="1.2" step="0.04" value={renderDebug.envIntensity ?? 0.48} onChange={(e) => updateRenderDebug({ envIntensity: parseFloat(e.target.value) })} />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={!!renderDebug.shadows} onChange={(e) => updateRenderDebug({ shadows: e.target.checked })} />
              <span>Shadows</span>
            </label>
            {renderDebug.calls !== undefined && (
              <div style={{ borderTop: "1px solid rgba(255,255,255,0.15)", paddingTop: 6, fontSize: 11, opacity: 0.9, display: "grid", gap: 3 }}>
                <div>FPS: {renderDebug.fps ?? "—"} ({renderDebug.frameMs ?? "—"}ms)</div>
                <div>Scale: {Math.round((renderDebug.renderScale ?? 1) * 100)}% | DPR: {Number(renderDebug.dpr ?? 1).toFixed(2)}</div>
                <div>Tier: {String(renderDebug.activeTier || quality).toUpperCase()} ({String(renderDebug.selectedMode || quality).toUpperCase()})</div>
                {renderDebug.lastDecision && (
                  <div style={{ opacity: 0.8 }}>{renderDebug.lastDecision}</div>
                )}
                <div>Main: {renderDebug.calls} calls | {renderDebug.triangles?.toLocaleString?.() ?? renderDebug.triangles} tris</div>
                <div>Textures: {renderDebug.textures} | Geos: {renderDebug.geometries}</div>
                {renderDebug.pickDebug && (
                  <div>
                    Pick: c={renderDebug.chunkStats?.pickStats?.candidateChunks ?? 0} m={renderDebug.chunkStats?.pickStats?.candidateMeshes ?? 0} hit={renderDebug.pickDebug.hitId || "none"} d={renderDebug.pickDebug.dist ?? "—"}
                  </div>
                )}
                {renderDebug.initTimings && (
                  <div style={{ borderTop: "1px solid rgba(255,255,255,0.12)", paddingTop: 4, fontSize: 10, lineHeight: 1.35 }}>
                    Init: total={renderDebug.initTimings.totalStoreInitMs ?? "—"}ms | api={renderDebug.initTimings.apiSettingsAndCategoriesMs ?? "—"}+{renderDebug.initTimings.apiCategoryProductsMs ?? "—"}ms | shell={renderDebug.initTimings.shellAndExteriorMs ?? "—"}ms | fix={renderDebug.initTimings.fixturesLoadMs ?? "—"}+{renderDebug.initTimings.fixturesCloneAndInstanceMs ?? "—"}ms | atlas={renderDebug.initTimings.productAtlasMs ?? "—"}ms | place={renderDebug.initTimings.productPlacementMs ?? "—"}ms | glbParse={renderDebug.initTimings.glbParseMs ?? "—"}ms | frame1={renderDebug.initTimings.firstFrameRenderMs ?? "—"}ms
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
      {!introActive && <StoreHUD
        count={cart.totalCount}
        total={cart.total}
        open={open}
        full={full}
        fullscreen={() =>
          document.fullscreenElement
            ? document.exitFullscreen()
            : shell.current.requestFullscreen?.().catch(() => {})
        }
        location={location}
        navState={navState}
        captured={captured}
        product={product}
        notice={notice}
        busy={busy}
        world={world}
        onToggleCamera={toggleCamera}
        onInspectProduct={inspectProduct}
        storeSettings={storeSettings}
      />}
      {panel && (
        <Dialog
          wide={panel === "inspect"}
          title={
            {
              controls: "Controls & settings",
              directory: "Search & aisle guide",
              trolley: "Your trolley",
              inspect: "Inspect product",
            }[panel] || "Store"
          }
          onClose={() => open("")}
        >
          {panel === "controls" && (
            <div className="instructions">
              <div className="settingsGroup">
                <div className="settingRow" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="action secondary" onClick={toggleTrolley}>
                    {trolleyAttached ? "Park Trolley (G)" : "Grab Trolley (G)"}
                  </button>
                  <button className="action secondary" onClick={toggleCamera}>
                    Camera: {cameraMode === "tpp" ? "3rd Person (V)" : "1st Person (V)"}
                  </button>
                  <button className="action secondary" onClick={cycleQuality}>
                    Graphics: {quality.toUpperCase()}
                  </button>
                  <button className="action secondary" onClick={toggleMute}>
                    Audio: {muted ? "Muted" : "On"}
                  </button>
                </div>
                <label className="settingRow">
                  <span>Sound effects ({Math.round(sfxVolume * 100)}%)</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={sfxVolume}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setSfxVolume(val);
                      world.current?.setSfxVolume?.(val);
                    }}
                  />
                </label>
                <label className="settingRow">
                  <span>Ambient music ({Math.round(musicVolume * 100)}%)</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={musicVolume}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setMusicVolume(val);
                      world.current?.setMusicVolume?.(val);
                    }}
                  />
                </label>
                <label className="settingRow">
                  <span>Mouse sensitivity</span>
                  <input
                    type="range"
                    min="0.0008"
                    max="0.005"
                    step="0.0002"
                    value={sensitivity}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setSensitivity(val);
                      world.current?.setSensitivity(val);
                    }}
                  />
                </label>
                <label className="settingRow">
                  <span>Field of view ({fov}°)</span>
                  <input
                    type="range"
                    min="55"
                    max="85"
                    step="1"
                    value={fov}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setFov(val);
                      world.current?.setFov?.(val);
                    }}
                  />
                </label>
                <label className="settingRow">
                  <span>Walking camera bob</span>
                  <input
                    type="checkbox"
                    checked={headBob}
                    onChange={(e) => {
                      setHeadBob(e.target.checked);
                      world.current?.setHeadBob(e.target.checked);
                    }}
                  />
                </label>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4 }}>
                  <span>Store Introduction</span>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      world.current?.replayIntro?.();
                    }}
                  >
                    Replay Store Tour
                  </button>
                </div>
              </div>
              {[
                ["W / ↑, S / ↓", "Walk forward / backward"],
                ["A / D", "Strafe left / right"],
                ["← / →", "Rotate camera left / right"],
                ["Click viewport / Right-drag", "Lock mouse / orbit look"],
                ["Shift", "Fast walk"],
                ["C", "Toggle crouch"],
                ["V", "Switch 1st / 3rd person camera"],
                ["G", "Attach / park trolley"],
                ["B / M", "Toggle trolley / store guide"],
                ["Esc", "Release mouse"],
              ].map(([a, b]) => (
                <div key={a}>
                  <kbd>{a}</kbd>
                  <span>{b}</span>
                </div>
              ))}
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,0.12)", display: "grid", gap: 4, fontSize: 12 }}>
                <strong style={{ fontSize: 13, marginBottom: 2 }}>About</strong>
                <div><span style={{ opacity: 0.7 }}>Application:</span> {APP_CREDITS.applicationName}</div>
                <div><span style={{ opacity: 0.7 }}>Developed by:</span> {APP_CREDITS.developerName}</div>
                <div><span style={{ opacity: 0.7 }}>Concept, Architecture &amp; Creation:</span> {APP_CREDITS.brandCredit}</div>
                <div><span style={{ opacity: 0.7 }}>Technologies:</span> {APP_CREDITS.technologies}</div>
                {(APP_CREDITS.portfolioUrl || APP_CREDITS.contactUrl) && (
                  <div style={{ display: "flex", gap: 12, marginTop: 4 }}>
                    {APP_CREDITS.portfolioUrl && (
                      <a href={APP_CREDITS.portfolioUrl} target="_blank" rel="noreferrer" style={{ color: "#d8ad48" }}>
                        Portfolio
                      </a>
                    )}
                    {APP_CREDITS.contactUrl && (
                      <a href={APP_CREDITS.contactUrl} target="_blank" rel="noreferrer" style={{ color: "#d8ad48" }}>
                        Contact
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          {panel === "trolley" && (
            <Trolley
              catalogById={catalog.byId}
              basket={cart.basket}
              images={images}
              busy={busy}
              defaultCurrency={defaultCurrency}
              remove={cart.removeItem}
              updateQuantity={cart.setItemQuantity}
            />
          )}
          {panel === "inspect" && (
            <ProductInspector
              product={inspectedProduct}
              department={inspectedDept}
              cartItems={cart.basket}
              storeSettings={storeSettings}
              busy={busy}
              onAdd={(selection) => {
                if (cart.addItem(selection)) open("");
              }}
              onReturn={(selection) => {
                cart.removeItem({ ...selection, quantity: 1 });
                say("Returned to shelf");
                open("");
              }}
            />
          )}
          {panel === "directory" && (
            <Directory
              departments={catalog.departments}
              images={images}
              busy={busy}
              productLocations={world.current?.getProductLocations?.() || {}}
              visit={(d) => {
                open("");
                world.current?.visit?.(d);
              }}
              visitProduct={(id) => {
                open("");
                world.current?.visitProduct?.(id);
              }}
              visitList={(ids) => {
                open("");
                world.current?.visitList?.(ids);
              }}
              inspect={(id) => inspectProduct(id)}
              collect={(id) => {
                open("");
                world.current?.collect?.(id);
              }}
            />
          )}
        </Dialog>
      )}
    </main>
  );
}
