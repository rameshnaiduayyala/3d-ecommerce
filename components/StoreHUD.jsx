import React from "react";
import { Icon } from "./Icon.jsx";
import { TouchPad } from "./TouchPad.jsx";
import { money } from "../catalog.js";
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
}) {
  return (
    <>
      <header className="hudTop">
        <div className="identity">
          <span className="logo">
            <Icon n="store" />
          </span>
          <div>
            <strong>
              Market Lane<span>.</span>
            </strong>
            <small>VIRTUAL MARKET</small>
          </div>
        </div>
        <div className="toolbar">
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
            onClick={fullscreen}
            aria-label={full ? "Exit fullscreen" : "Enter fullscreen"}
            title={full ? "Exit fullscreen (Alt + Enter)" : "Fullscreen (Alt + Enter)"}
          >
            <Icon n="expand" />
          </button>
        </div>
      </header>
      {error && <p className="context">{error}</p>}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {product && !panel && (
        <button className="context" onClick={() => world.current?.interact()}>
          <kbd>F</kbd> Collect {product.name} <b>{money(product.price)}</b>
        </button>
      )}
      <div className="hudBottom">
        <section className="location">
          <small>
            <span /> CURRENT LOCATION
          </small>
          <h1>{location}</h1>
          <button className="directory" onClick={() => open("directory")}>
            <Icon n="guide" /> Aisle guide <Icon n="arrow" />
          </button>
        </section>
        <div className="bindings">
          <span>
            <kbd>WASD</kbd> Move
          </span>
          <i />
          <span>
            <Icon n="mouse" /> {captured ? "Mouse locked" : "Mouse look"}
          </span>
          <i />
          <span>
            <kbd>E</kbd> Collect
          </span>
        </div>
        <TouchPad world={world} />
        <button className="help glass" onClick={() => open("controls")}>
          <Icon n="help" /> Controls
        </button>
      </div>
    </>
  );
}
