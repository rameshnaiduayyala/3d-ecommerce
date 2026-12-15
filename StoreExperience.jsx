import React, { useState, useRef, useEffect } from "react";

import { StoreHUD } from "./components/StoreHUD.jsx";
import { Dialog } from "./components/Dialog.jsx";
import { Trolley } from "./components/Trolley.jsx";
import { Directory } from "./components/Directory.jsx";
import { ProductInspector } from "./components/ProductInspector.jsx";

import { money } from "./catalog.js";
import { createMarket } from "./market.js";
import "./style.css";

const QUALITY_CYCLE = ["auto", "ultra", "high", "medium", "low"];

export function StoreExperience({ catalog }) {
  // A replacement catalog starts a new scene and trolley together.
  const [session, setSession] = useState({ catalog, version: 0 });
  if (session.catalog !== catalog)
    setSession({ catalog, version: session.version + 1 });
  return <ShoppingSession key={session.version} catalog={catalog} />;
}

function ShoppingSession({ catalog }) {
  const goods = catalog.products;
  const host = useRef(null),
    world = useRef(null),
    shell = useRef(null),
    timer = useRef(null);
  const [basket, setBasket] = useState([]),
    [location, setLocation] = useState("Store entrance"),
    [focused, setFocus] = useState(null),
    [busy, setBusy] = useState(false),
    [captured, setCaptured] = useState(false),
    [images, setImages] = useState({}),
    [panel, setPanel] = useState(""),
    [inspectedId, setInspectedId] = useState(null),
    [scannedCount, setScannedCount] = useState(0),
    [cameraMode, setCameraMode] = useState("fpp"),
    [trolleyAttached, setTrolleyAttached] = useState(true),
    [headBob, setHeadBob] = useState(true),
    [sensitivity, setSensitivity] = useState(0.0022),
    [quality, setQuality] = useState("auto"),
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

  useEffect(() => {
    try {
      world.current = createMarket(
        host.current,
        {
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
            setBasket((b) => [...b, id]);
            say("Added to your trolley");
          },
        },
        catalog,
      );
    } catch (e) {
      setError("Enable WebGL in your browser to enter the store.");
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
  }, [panel]);

  const total = basket.reduce(
      (s, id) => s + goods.find((p) => p.id === id).price,
      0,
    ),
    product = goods.find((p) => p.id === focused),
    inspectedProduct = goods.find((p) => p.id === inspectedId),
    inspectedDept = inspectedProduct
      ? catalog.departments.find((d) => d.id === inspectedProduct.departmentId)
      : null;

  return (
    <main className="experience" ref={shell}>
      <div className={"world" + (product ? " target" : "")} ref={host} />
      <div className="shade" />
      {(loadState.active || loadState.error) && (
        <div className="loadingOverlay" role="status" aria-live="polite">
          <div className="loadingCard">
            <div className="loadingBrand">MARKET LANE</div>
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
      <StoreHUD
        count={basket.length}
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
        }}
      />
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
              {...{ goods, basket, images, busy }}
              remove={(id) => {
                world.current.remove(id);
                setBasket((b) => {
                  const next = [...b];
                  next.splice(next.indexOf(id), 1);
                  return next;
                });
              }}
              checkout={() => open("checkout")}
              counterCheckout={() => {
                world.current.visitCheckout();
                setScannedCount(0);
                open("scanner");
              }}
            />
          )}
          {panel === "inspect" && (
            <ProductInspector
              product={inspectedProduct}
              department={inspectedDept}
              busy={busy}
              inBasketCount={basket.filter((id) => id === inspectedId).length}
              onAdd={(id) => {
                open("");
                world.current.collect(id);
              }}
              onReturn={(id) => {
                if (basket.includes(id)) {
                  world.current.remove(id);
                  setBasket((b) => {
                    const next = [...b];
                    next.splice(next.indexOf(id), 1);
                    return next;
                  });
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
          {panel === "scanner" && (
            <div className="scannerBox">
              <p>
                Scan each item across the checkout barcode reader (
                {scannedCount} / {basket.length} scanned).
              </p>
              <div className="scannerList">
                {basket.map((id, idx) => {
                  const item = goods.find((p) => p.id === id);
                  const done = idx < scannedCount;
                  return (
                    <div
                      key={idx}
                      className={"scanRow " + (done ? "scanned" : "")}
                    >
                      <span>{item.name}</span>
                      <small>{item.barcode}</small>
                      <b>{done ? money(item.price) : "Pending"}</b>
                    </div>
                  );
                })}
              </div>
              {scannedCount < basket.length ? (
                <button
                  className="action"
                  onClick={() => {
                    world.current?.playScan();
                    setScannedCount((n) => n + 1);
                  }}
                >
                  Scan next item (
                  {goods.find((p) => p.id === basket[scannedCount])?.name})
                </button>
              ) : (
                <button className="action" onClick={() => open("checkout")}>
                  Proceed to review order · {money(total)}
                </button>
              )}
            </div>
          )}
          {panel === "checkout" && (
            <>
              <p>{basket.length} items in your virtual order.</p>
              <div className="subtotal">
                Order total <b>{money(total)}</b>
              </div>
              <button
                className="action"
                onClick={() => {
                  world.current.clear();
                  setBasket([]);
                  open("done");
                }}
              >
                Finish shopping
              </button>
            </>
          )}
          {panel === "done" && (
            <>
              <p>Your virtual order is complete.</p>
              <button className="action" onClick={() => open("")}>
                Return to the store
              </button>
            </>
          )}
        </Dialog>
      )}
    </main>
  );
}
