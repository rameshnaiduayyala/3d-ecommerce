import React, { useState, useRef, useEffect } from "react";

import { StoreHUD } from "./components/StoreHUD.jsx";
import { Dialog } from "./components/Dialog.jsx";
import { Trolley } from "./components/Trolley.jsx";
import { Directory } from "./components/Directory.jsx";

import { money } from "./catalog.js";
import { createMarket } from "./market.js";
import "./style.css";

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
    [captured,setCaptured]=useState(false),
    [images, setImages] = useState({}),
    [panel, setPanel] = useState(""),
    [notice, setNotice] = useState(""),
    [full, setFull] = useState(false),
    [error, setError] = useState("");
  function say(s) {
    setNotice(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 2100);
  }
  useEffect(() => {
    try {
      world.current = createMarket(
        host.current,
        {
          onCapture:setCaptured,
          setImages,
          setLocation,
          setBusy,
          onInspect: setFocus,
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
    const fullscreen = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      world.current?.dispose();
      clearTimeout(timer.current);
      document.removeEventListener("fullscreenchange", fullscreen);
    };
  }, []);
  function open(p) {
    world.current?.pause(!!p);
    setPanel(p);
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
      if(e.repeat||e.ctrlKey||e.metaKey)return;
      if(!panel && e.altKey && e.code==="Enter"){e.preventDefault();fullscreen();return;}
      if(e.altKey||panel)return;
      if(e.code==="Tab" && document.pointerLockElement===host.current?.querySelector("canvas")){e.preventDefault();open("trolley");return;}
      if (e.code === "KeyB") open("trolley");
      if (e.code === "KeyM") open("directory");
      if (e.code === "KeyH") open("controls");

    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [panel]);
  const total = basket.reduce(
      (s, id) => s + goods.find((p) => p.id === id).price,
      0,
    ),
    product = goods.find((p) => p.id === focused);
  return (
    <main className="experience" ref={shell}>
      <div className={"world" + (product ? " target" : "")} ref={host} />
      <div className="shade" />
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
        }}
      />
      {panel && (
        <Dialog
          title={
            {
              controls: "Store controls",
              directory: "Aisle guide",
              trolley: "Your trolley",
              checkout: "Review order",
              done: "Shopping complete",
            }[panel]
          }
          onClose={() => open("")}
        >
          {panel === "controls" && (
            <div className="instructions">
              <p>
                Walk with your trolley and point the mouse at a product to pick
                it up.
              </p>
              {[
                ["W A S D / ↑ ↓ ← →", "Walk"],
                ["Move mouse / drag on touch", "Look around"],
                ["Hold Shift", "Sprint"],
                ["C", "Toggle crouch"],
                ["Space", "Jump"],
                ["L", "Toggle cursor lock for continuous turns"],
                ["Esc", "Release mouse or close panel"],
                ["F / E / left click", "Collect targeted product"],
                ["Tab (mouse captured)", "Open trolley"],
                ["B / M", "Trolley / aisle guide"],
                ["Alt + Enter", "Toggle fullscreen"],
                ["Q / R", "Turn left / right"],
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
            />
          )}
          {panel === "directory" && (
            <Directory
              departments={catalog.departments}
              {...{ images, busy }}
              visit={(d) => {
                open("");
                world.current.visit(d);
              }}
              collect={(id) => {
                open("");
                world.current.collect(id);
              }}
            />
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
