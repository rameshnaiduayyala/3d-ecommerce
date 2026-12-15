import React from "react";
import { Icon } from "./Icon.jsx";
import { TouchPad } from "./TouchPad.jsx";
import { MiniMap } from "./MiniMap.jsx";
import { money } from "../utils/currency.js";

export function StoreHUD({
  count,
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
  onToggleCamera,
  onInspectProduct,
  storeSettings = null,
}) {
  const brandName = storeSettings?.storeName || "Store";
  const brandTagline = storeSettings?.storeTagline || "VIRTUAL SUPERMARKET";
  return (
    <>
      <header className="hudTop">
        <div className="identity">
          <span className="logo">
            {storeSettings?.logoUrl ? (
              <img
                src={storeSettings.logoUrl}
                alt={brandName}
                style={{ width: 22, height: 22, objectFit: "contain", borderRadius: 4 }}
              />
            ) : (
              <Icon n="store" />
            )}
          </span>
          <div>
            <strong>
              {brandName}<span>.</span>
            </strong>
            <small>{brandTagline}</small>
          </div>
        </div>
        <div className="toolbar">
          {!captured && !panel && (
            <button
              className="glass enterBtn"
              onClick={() => world.current?.requestLock()}
              title="Lock mouse cursor for first-person look (Esc to release)"
            >
              Enter Store
            </button>
          )}
          <button className="directory" onClick={() => open("directory")}>
            <Icon n="guide" /> Aisles
          </button>
          <button
            className="cartButton"
            onClick={() => open("trolley")}
            aria-label={"Open trolley, " + count + " items"}
          >
            <Icon n="cart" />
            <span>Trolley</span>
            <b>{count}</b>
            <em>{money(total)}</em>
          </button>
          <button
            className="glass square"
            onClick={() => open("controls")}
            aria-label="Controls and settings"
            title="Controls & Settings (H)"
          >
            <Icon n="help" />
          </button>
          <button
            className="glass square"
            onClick={fullscreen}
            aria-label={full ? "Exit fullscreen" : "Enter fullscreen"}
            title={full ? "Exit fullscreen (Alt + Enter)" : "Fullscreen (Alt + Enter)"}
          >
            <Icon n="expand" />
          </button>
        </div>
      </header>
      {captured && !panel && (
        <div
          className={"crosshair " + (product ? "target" : "")}
          aria-hidden="true"
        />
      )}
      {error && <p className="context">{error}</p>}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {product && !panel && (
        <div className="contextGroup">
          <button className="context" onClick={() => world.current?.interact()}>
            <kbd>E</kbd> Collect {product.name} <b>{money(product.price)}</b>
          </button>
          <button
            className="context inspectBtn"
            onClick={() => onInspectProduct(product.id)}
          >
            <kbd>Click</kbd> View Details
          </button>
        </div>
      )}
      <div className="hudBottom">
        <section className="location">
          <small>
            <span /> {location}
          </small>
        </section>
        <TouchPad
          world={world}
          open={open}
          onToggleCamera={onToggleCamera}
          hasProduct={!!product}
          onInspect={() => product && onInspectProduct(product.id)}
        />
        <div className="hudRight">
          <MiniMap world={world} />
        </div>
      </div>
    </>
  );
}
