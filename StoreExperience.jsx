import {Checkout} from "./components/Checkout.jsx";
import {readPending} from "./scene/checkoutApi.js";
import React, { useState, useRef, useEffect } from "react";

import { StoreHUD } from "./components/StoreHUD.jsx";
import { Dialog } from "./components/Dialog.jsx";
import { Trolley } from "./components/Trolley.jsx";
import { Directory } from "./components/Directory.jsx";
import { ProductInspector } from "./components/ProductInspector.jsx";

import { money } from "./catalog.js";
import { createMarket } from "./market.js";
import {
  addCartItem,
  expandCartToProductIds,
  isVariableProduct,
  normalizeCartItems,
  removeCartItem,
  resolveProductOffer,
  updateCartItemQuantity,
} from "./services/cart.service.js";
import "./style.css";

const QUALITY_CYCLE = ["auto", "balanced", "ultra", "high", "medium", "low"];

export function StoreExperience({ catalog, storeSettings = null, categoryTree = [] }) {
  // A replacement catalog starts a new scene and trolley together.
  const [session, setSession] = useState({ catalog, version: 0 });
  if (session.catalog !== catalog)
    setSession({ catalog, version: session.version + 1 });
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
  const goods = catalog.products;
  const host = useRef(null),
    world = useRef(null),
    shell = useRef(null),
    timer = useRef(null);
  const defaultCurrency = storeSettings?.defaultCurrency || "USD";
  const [basket, setBasket] = useState(() => {
    try {
      const pending = readPending();
      const raw = pending?.cartItems || pending?.items || JSON.parse(sessionStorage.getItem("market.trolley") || "[]");
      return normalizeCartItems(raw, catalog.byId);
    } catch {
      return [];
    }
  }),
    [location, setLocation] = useState("Store entrance"),
    [focused, setFocus] = useState(null),
    [busy, setBusy] = useState(false),
    [captured, setCaptured] = useState(false),
    [images, setImages] = useState({}),
    [panel, setPanel] = useState(""),
    [inspectedId, setInspectedId] = useState(() => {
      try {
        const savedId = sessionStorage.getItem("market.inspectedProductId");
        return savedId && catalog.byId.has(savedId) ? savedId : null;
      } catch {
        return null;
      }
    }),
    [checkoutMode,setCheckoutMode]=useState(readPending()?"quick":""),
    [cameraMode, setCameraMode] = useState("fpp"),
    [trolleyAttached, setTrolleyAttached] = useState(true),
    [headBob, setHeadBob] = useState(true),
    [sensitivity, setSensitivity] = useState(0.0022),
    [quality, setQuality] = useState(() => {
      try {
        const saved = localStorage.getItem("market.quality");
        return QUALITY_CYCLE.includes(saved) ? saved : "auto";
      } catch {
        return "auto";
      }
    }),
    [muted, setMuted] = useState(false),
    [notice, setNotice] = useState(""),
    [full, setFull] = useState(false),
    [error, setError] = useState(""),
    [loadState, setLoadState] = useState({
      active: true,
      progress: 0,
      stage: "Initializing Market Lane...",
      warnings: [],
      error: "",
    });

  useEffect(() => {
    try {
      if (inspectedId) sessionStorage.setItem("market.inspectedProductId", inspectedId);
      else sessionStorage.removeItem("market.inspectedProductId");
    } catch {}
  }, [inspectedId]);
  useEffect(()=>{sessionStorage.setItem("market.trolley",JSON.stringify(basket))},[basket]);
  function beginCheckout(mode){setPanel("");world.current?.pause(true);setCheckoutMode(mode)}
  function say(s) {
    setNotice(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 2100);
  }

  function open(p) {
    if(checkoutMode)return;
    world.current?.pause(!!p);
    setPanel(p);
  }

  function inspectProduct(id) {
    if (!id) return;
    setInspectedId(id);
    open("inspect");
  }

  useEffect(()=>{try{localStorage.setItem("market.quality", quality)}catch{}},[quality]);
  useEffect(() => {
    try {
      world.current = createMarket(
        host.current,
        {
          initialQuality: quality,
          initialBasket: expandCartToProductIds(basket),
          storeSettings,
          categoryTree,
          onCapture: setCaptured,
          onQuality: (tier) => setQuality(tier),
          setImages,
          setLocation,
          setBusy,
          onInspect: setFocus,
          onOpenInspector: inspectProduct,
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
          onCollect: (id) => {
            const prod = catalog.byId.get(id);
            if (!prod) return;
            if (isVariableProduct(prod)) {
              world.current?.remove?.(id);
              say("Select a variant before adding to your trolley");
              inspectProduct(id);
              return;
            }
            setBasket((b) => {
              const res = addCartItem(b, { product: prod, quantity: 1, defaultCurrency });
              if (!res.ok) {
                world.current?.remove?.(id);
                say(res.error);
                return b;
              }
              say("Added to your trolley");
              return res.items;
            });
          },
        },
        catalog,
      );
    } catch (e) {
      setError("Enable WebGL in your browser to enter the store.");
      console.error(e);
    }
    if(readPending())world.current?.pause(true);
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
      say("Graphics quality: " + next);
      return next;
    });
  }

  function toggleMute() {
    setMuted((prev) => {
      const next = !prev;
      world.current?.setMuted(next);
      return next;
    });
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (shell.current.requestFullscreen)
        await shell.current.requestFullscreen();
      else say("Your browser is using its full-page view");
    } catch {
      say("Fullscreen is unavailable in this browser");
    }
  }

  useEffect(() => {
    function shortcut(e) {
      if(checkoutMode)return;
      if (
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.target.closest?.("input,textarea,select,[contenteditable=true]")
      )
        return;
      if (!panel && e.altKey && e.code === "Enter") {
        e.preventDefault();
        fullscreen();
        return;
      }
      if (e.code === "Escape" && panel) {
        open("");
        return;
      }
      if (e.altKey) return;
      if (e.code === "KeyB") {
        open(panel === "trolley" ? "" : "trolley");
        return;
      }
      if (e.code === "KeyM") {
        open(panel === "directory" ? "" : "directory");
        return;
      }
      if (panel) return;
      if (
        e.code === "Tab" &&
        document.pointerLockElement === host.current?.querySelector("canvas")
      ) {
        e.preventDefault();
        open("trolley");
        return;
      }
      if (e.code === "KeyH") open("controls");
      if (e.code === "KeyV") toggleCamera();
      if (e.code === "KeyG") toggleTrolley();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [panel,checkoutMode]);

  const total = basket.reduce((s, item) => {
      const p = catalog.byId.get(item.productId);
      if (!p) return s;
      const offer = resolveProductOffer(p, {
        variantId: item.variantId,
        countryId: item.countryId,
        defaultCurrency,
      });
      return s + offer.price * (item.quantity || 1);
    }, 0),
    totalBasketCount = basket.reduce((s, item) => s + (item.quantity || 1), 0),
    product = goods.find((p) => p.id === focused),
    inspectedProduct = goods.find((p) => p.id === inspectedId),
    inspectedDept = inspectedProduct
      ? catalog.departments.find((d) => d.id === inspectedProduct.departmentId)
      : null;

  const [debugOpen, setDebugOpen] = useState(false);
  const [assetAuditOpen, setAssetAuditOpen] = useState(false);
  const [assetTelemetry, setAssetTelemetry] = useState(null);
  const [renderDebug, setRenderDebug] = useState({
    exposure: 1.0,
    envIntensity: 0.48,
    ambientIntensity: 0.91,
    shadows: true,
  });

  function refreshDebugTelemetry() {
    if (world.current?.getRenderDebug) {
      setRenderDebug(world.current.getRenderDebug());
    }
    if (world.current?.getAssetTelemetry) {
      setAssetTelemetry(world.current.getAssetTelemetry());
    }
  }

  function updateRenderDebug(patch) {
    setRenderDebug((prev) => {
      const next = { ...prev, ...patch };
      world.current?.setRenderDebug?.(next);
      return next;
    });
  }

  return (
    <main className="experience" ref={shell}>
      <div className={"world" + (product ? " target" : "")} ref={host} />
      {import.meta.env.DEV && !loadState.active && (
        <div
          style={{
            position: "absolute",
            top: 72,
            right: 16,
            zIndex: 40,
            background: "rgba(18, 26, 23, 0.85)",
            color: "#faf8ef",
            padding: "8px 10px",
            borderRadius: 8,
            fontSize: 12,
            minWidth: 210,
            pointerEvents: "auto",
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (!debugOpen) {
                refreshDebugTelemetry();
              }
              setDebugOpen((v) => !v);
            }}
            style={{ width: "100%", justifyContent: "space-between", background: "transparent", padding: 0 }}
          >
            <span>Render Debug</span>
            <span>{debugOpen ? "−" : "+"}</span>
          </button>
          {debugOpen && (
            <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
              <label style={{ display: "grid", gap: 2 }}>
                <span>Exposure: {renderDebug.exposure.toFixed(2)}</span>
                <input
                  type="range"
                  min="0.4"
                  max="2.2"
                  step="0.05"
                  value={renderDebug.exposure}
                  onChange={(e) => updateRenderDebug({ exposure: parseFloat(e.target.value) })}
                />
              </label>
              <label style={{ display: "grid", gap: 2 }}>
                <span>Env Intensity: {renderDebug.envIntensity.toFixed(2)}</span>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.05"
                  value={renderDebug.envIntensity}
                  onChange={(e) => updateRenderDebug({ envIntensity: parseFloat(e.target.value) })}
                />
              </label>
              <label style={{ display: "grid", gap: 2 }}>
                <span>Ambient: {renderDebug.ambientIntensity.toFixed(2)}</span>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.05"
                  value={renderDebug.ambientIntensity}
                  onChange={(e) => updateRenderDebug({ ambientIntensity: parseFloat(e.target.value) })}
                />
              </label>
              <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span>Product Density</span>
                <select
                  value={renderDebug.productDensity || "MEDIUM"}
                  onChange={(e) => {
                    updateRenderDebug({ productDensity: e.target.value });
                    refreshDebugTelemetry();
                  }}
                  style={{ fontSize: 11, background: "rgba(0,0,0,0.5)", color: "#faf8ef", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 4, padding: "2px 4px" }}
                >
                  <option value="MINIMAL">Minimal (~1,000)</option>
                  <option value="LOW">Low (~2,000)</option>
                  <option value="MEDIUM">Medium (~3,000)</option>
                  <option value="HIGH">High (~5,000)</option>
                  <option value="FULL">Full (Original)</option>
                </select>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={renderDebug.shadows}
                  onChange={(e) => updateRenderDebug({ shadows: e.target.checked })}
                />
                <span>Shadows</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={!!renderDebug.shelfDebug}
                  onChange={(e) => updateRenderDebug({ shelfDebug: e.target.checked })}
                />
                <span>Shelf Anchors &amp; Bounds</span>
              </label>
              {renderDebug.calls !== undefined && (
                <div style={{ borderTop: "1px solid rgba(255,255,255,0.15)", paddingTop: 6, fontSize: 11, opacity: 0.9 }}>
                  <div>Mode: {String(renderDebug.selectedMode || quality).toUpperCase()} → {String(renderDebug.activeTier || "").toUpperCase()}</div>
                  <div>FPS: {renderDebug.fps} ({renderDebug.frameMs}ms{renderDebug.gpuMs != null ? ` | GPU ${renderDebug.gpuMs}ms` : ""})</div>
                  <div>Main: {renderDebug.calls} calls | {renderDebug.triangles?.toLocaleString?.() ?? renderDebug.triangles} tris{renderDebug.passMs ? ` (${renderDebug.passMs.main?.toFixed?.(1) ?? 0}ms)` : ""}</div>
                  <div>Shadow: {renderDebug.shadowCalls ?? 0} calls | {(renderDebug.shadowTriangles ?? 0).toLocaleString()} tris{renderDebug.passMs ? ` (${renderDebug.passMs.shadow?.toFixed?.(1) ?? 0}ms)` : ""}</div>
                  <div>GTAO: {renderDebug.gtaoCalls ?? 0} calls | {(renderDebug.gtaoTriangles ?? 0).toLocaleString()} tris{renderDebug.passMs ? ` (${renderDebug.passMs.gtao?.toFixed?.(1) ?? 0}ms)` : ""}</div>
                  <div>Post: {renderDebug.postCalls ?? 0} calls | {(renderDebug.postTriangles ?? 0).toLocaleString()} tris</div>
                  <div>Lights: {renderDebug.activeLights} | Shadow: {renderDebug.shadows ? renderDebug.shadowMapSize : "off"}</div>
                  <div>Textures: {renderDebug.textures} | Geos: {renderDebug.geometries}</div>
                  {renderDebug.chunkStats && (
                    <div style={{ borderTop: "1px solid rgba(255,255,255,0.12)", marginTop: 4, paddingTop: 4 }}>
                      <div>Chunks ({renderDebug.chunkStats.chunkSize}m): {renderDebug.chunkStats.totalChunks} total | {renderDebug.chunkStats.visibleChunks} vis | {renderDebug.chunkStats.culledChunks} culled</div>
                      <div>Prod Inst: {renderDebug.chunkStats.visibleProductInstances?.toLocaleString()} vis | {renderDebug.chunkStats.submittedProductInstances?.toLocaleString()} submitted | {(renderDebug.chunkStats.submittedTriangleCount ?? 0).toLocaleString()} tris</div>
                      <div>Stock: {(renderDebug.chunkStats.logicalStockCount ?? 0).toLocaleString()} logical | {(renderDebug.chunkStats.physicalStockCount ?? 0).toLocaleString()} physical | {(renderDebug.chunkStats.virtualReserveCount ?? 0).toLocaleString()} reserve</div>
                      <div>LODs: L0 {renderDebug.chunkStats.lod0Count?.toLocaleString()} ({renderDebug.chunkStats.lod0Chunks}c) | L1 {renderDebug.chunkStats.lod1Count?.toLocaleString()} ({renderDebug.chunkStats.lod1Chunks}c) | L2 {renderDebug.chunkStats.lod2Count?.toLocaleString()} ({renderDebug.chunkStats.lod2Chunks}c)</div>
                      {renderDebug.chunkStats.pickStats && (
                        <div>Picking: {renderDebug.chunkStats.pickStats.candidateChunks} chunks | {renderDebug.chunkStats.pickStats.candidateMeshes} meshes | {renderDebug.chunkStats.pickStats.lastPickMs.toFixed(2)}ms | {renderDebug.chunkStats.pickStats.proxyMeshCount} proxies</div>
                      )}
                      {renderDebug.chunkStats.fixtureStats && (
                        <div>Fixtures: {renderDebug.chunkStats.fixtureStats.instancedBatches} batches ({renderDebug.chunkStats.fixtureStats.fixtureChunks}c) from {renderDebug.chunkStats.fixtureStats.originalStaticMeshes} meshes | Gondolas: {renderDebug.chunkStats.fixtureStats.gondolaInstancedBatches} from {renderDebug.chunkStats.fixtureStats.gondolaOriginalMeshes}</div>
                      )}
                    </div>
                  )}
                  <div>Passes: {renderDebug.postPasses?.join(", ")}</div>
                  {renderDebug.postFallbackReason && (
                    <div style={{ color: "#ff7b72", marginTop: 2 }}>Post fallback: {renderDebug.postFallbackReason}</div>
                  )}
                  <div>Fallbacks: {renderDebug.fallbacks?.length || 0}</div>
                  {renderDebug.fallbacks?.map((f) => (
                    <div key={f.key} style={{ color: "#ffb86c", marginTop: 2 }}>• {f.key}</div>
                  ))}
                  <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                    <button
                      type="button"
                      onClick={refreshDebugTelemetry}
                      style={{ fontSize: 10, padding: "2px 6px", background: "rgba(255,255,255,0.12)", color: "#faf8ef", borderRadius: 4 }}
                    >
                      Refresh Stats
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assetTelemetry) refreshDebugTelemetry();
                        setAssetAuditOpen((v) => !v);
                      }}
                      style={{ fontSize: 10, padding: "2px 6px", background: "rgba(255,255,255,0.12)", color: "#faf8ef", borderRadius: 4 }}
                    >
                      {assetAuditOpen ? "Hide Asset Audit" : "Asset Audit (Top 20)"}
                    </button>
                  </div>
                  {assetAuditOpen && assetTelemetry && (
                    <div style={{ marginTop: 6, borderTop: "1px solid rgba(255,255,255,0.15)", paddingTop: 6, maxHeight: 300, overflowY: "auto", minWidth: 340 }}>
                      <div style={{ fontWeight: 600, marginBottom: 4 }}>
                        Scene: {assetTelemetry.summary.totalVisibleTris.toLocaleString()} tris ({assetTelemetry.summary.totalEstDrawCalls} calls) | Frustum: {assetTelemetry.summary.totalFrustumTris.toLocaleString()} tris ({assetTelemetry.summary.totalFrustumDrawCalls} calls)
                      </div>
                      <div style={{ opacity: 0.8, marginBottom: 4 }}>
                        InstancedBatches: {assetTelemetry.summary.instancedBatchCount} | HitProxies: {assetTelemetry.summary.raycastProxyCount.toLocaleString()} | ContactShadows: {assetTelemetry.summary.contactShadowCount}
                      </div>
                      {assetTelemetry.top20.map((a, idx) => (
                        <div key={a.filename} style={{ borderTop: "1px solid rgba(255,255,255,0.08)", padding: "3px 0", fontSize: 10 }}>
                          <div style={{ fontWeight: 600, color: idx < 3 ? "#ff7b72" : "#faf8ef" }}>
                            {idx + 1}. {a.filename.split("/").pop()} ({a.category})
                          </div>
                          <div>
                            Meshes: {a.meshCount} | Mats: {a.materialCount} | Verts: {a.vertexCount.toLocaleString()} | Tris: {a.triangleCount.toLocaleString()}
                          </div>
                          <div>
                            Inst: {a.runtimeInstances.toLocaleString()} | TotalTris: {a.totalTriangles.toLocaleString()} | Calls: {a.estDrawCalls} (frustum: {a.frustumDrawCalls})
                          </div>
                          <div style={{ opacity: 0.75 }}>
                            Vis: {a.visibilityConfig.visibleSubmeshes}/{a.visibilityConfig.visibleSubmeshes + a.visibilityConfig.hiddenSubmeshes} | Cull: {a.visibilityConfig.frustumCulled} | {a.visibilityConfig.instancedBatches > 0 ? `Instanced(${a.visibilityConfig.instancedBatches})` : "Cloned"} | Shadow: {a.visibilityConfig.castShadow}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {(loadState.active || loadState.error) && (
        <div className="loadingOverlay" role="status" aria-live="polite">
          <div className="loadingCard">
            <div className="loadingBrand">{(storeSettings?.storeName || "Market Lane").toUpperCase()}</div>
            <div className="loadingStage">{loadState.error || loadState.stage}</div>
            {!loadState.error && (
              <div className="loadingBarTrack">
                <div
                  className="loadingBarFill"
                  style={{ width: `${Math.min(100, Math.max(4, loadState.progress))}%` }}
                />
              </div>
            )}
            {loadState.warnings?.length > 0 && (
              <div className="loadingWarnings">
                {loadState.warnings.slice(0, 3).map((w, idx) => (
                  <div key={idx}>{w}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {!checkoutMode && <StoreHUD
        count={totalBasketCount}
        {...{
          total,
          open,
          full,
          fullscreen,
          captured,
          product,
          error,
          notice,
          panel,
          world,
          location,
          cameraMode,
          onToggleCamera: toggleCamera,
          trolleyAttached,
          onToggleTrolley: toggleTrolley,
          quality,
          onCycleQuality: cycleQuality,
          muted,
          onToggleMute: toggleMute,
          onInspectProduct: inspectProduct,
          storeSettings,
        }}
      />}
      {checkoutMode && <Checkout mode={checkoutMode} basket={basket} world={world} onSuccess={()=>{world.current.clear();setBasket([]);sessionStorage.removeItem("market.trolley")}} onClose={()=>{setCheckoutMode("");world.current?.pause(false)}}/>}
      {panel && (
        <Dialog
          title={
            {
              controls: "Controls & settings",
              directory: "Search & aisle guide",
              trolley: "Your trolley",
              inspect: "Inspect product",
              scanner: "Checkout counter",
              checkout: "Review order",
              done: "Shopping complete",
            }[panel]
          }
          onClose={() => open("")}
        >
          {panel === "controls" && (
            <div className="instructions">
              <div className="settingsGroup">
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
                ["E / Left click", "Collect targeted product"],
                ["F", "Inspect targeted product in 3D"],
                ["B / M", "Toggle trolley / store map & search"],
                ["Esc", "Release mouse / cancel navigation"],
              ].map(([a, b]) => (
                <div key={a}>
                  <kbd>{a}</kbd>
                  <span>{b}</span>
                </div>
              ))}
            </div>
          )}
          {panel === "trolley" && (
            <Trolley
              catalogById={catalog.byId}
              basket={basket}
              images={images}
              busy={busy}
              defaultCurrency={defaultCurrency}
              remove={(line) => {
                world.current?.remove?.(line.productId);
                setBasket((b) =>
                  removeCartItem(b, {
                    productId: line.productId,
                    variantId: line.variantId,
                    countryId: line.countryId,
                    quantity: 1,
                  }),
                );
              }}
              updateQuantity={(line, nextQty) => {
                const prod = catalog.byId.get(line.productId);
                if (!prod) return;
                const diff = nextQty - line.quantity;
                const res = updateCartItemQuantity(basket, {
                  product: prod,
                  variantId: line.variantId,
                  countryId: line.countryId,
                  quantity: nextQty,
                  defaultCurrency,
                });
                if (!res.ok) {
                  say(res.error);
                  return;
                }
                if (diff > 0) world.current?.addTrolleyUnits?.(line.productId, diff);
                setBasket(res.items);
              }}
              checkout={()=>beginCheckout("quick")}
              counterCheckout={()=>beginCheckout("counter")}
            />
          )}
          {panel === "inspect" && (
            <ProductInspector
              product={inspectedProduct}
              department={inspectedDept}
              cartItems={basket}
              storeSettings={storeSettings}
              busy={busy}
              onAdd={({ productId, variantId, countryId, quantity }) => {
                const prod = catalog.byId.get(productId);
                const res = addCartItem(basket, {
                  product: prod,
                  variantId,
                  countryId,
                  quantity,
                  defaultCurrency,
                });
                if (!res.ok) {
                  say(res.error);
                  return;
                }
                setBasket(res.items);
                world.current?.addTrolleyUnits?.(productId, quantity);
                say(`Added ${quantity} to your trolley`);
                open("");
              }}
              onReturn={({ productId, variantId, countryId }) => {
                const hasItem = basket.some(
                  (it) =>
                    it.productId === productId &&
                    (variantId == null || it.variantId === variantId) &&
                    (countryId == null || it.countryId === countryId),
                );
                if (hasItem) {
                  world.current?.remove?.(productId);
                  setBasket((b) =>
                    removeCartItem(b, { productId, variantId, countryId, quantity: 1 }),
                  );
                  say("Returned to shelf");
                }
                open("");
              }}
            />
          )}
          {panel === "directory" && (
            <Directory
              departments={catalog.departments}
              {...{ images, busy }}
              productLocations={world.current?.getProductLocations?.() || {}}
              visit={(d) => {
                open("");
                world.current.visit(d);
              }}
              visitProduct={(id) => {
                open("");
                world.current.visitProduct(id);
              }}
              visitList={(ids) => {
                open("");
                world.current.visitList(ids);
              }}
              inspect={(id) => inspectProduct(id)}
              collect={(id) => {
                open("");
                world.current.collect(id);
              }}
            />
          )}
        </Dialog>
      )}
    </main>
  );
}
