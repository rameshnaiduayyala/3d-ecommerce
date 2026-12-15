import React from "react";
import { money } from "../catalog.js";
import { Icon } from "./Icon.jsx";

export function Trolley({
  goods,
  basket,
  images,
  busy,
  remove,
  checkout,
  counterCheckout,
}) {
  const items = goods.filter((p) => basket.includes(p.id));
  const total = basket.reduce(
    (s, id) => s + goods.find((p) => p.id === id).price,
    0,
  );
  return (
    <>
      {!items.length && (
        <p>Your trolley is empty. Walk up to a shelf and collect a product.</p>
      )}
      {items.map((p) => {
        const count = basket.filter((id) => id === p.id).length;
        return (
          <div className="item" key={p.id}>
            <img src={images[p.id]} alt="" />
            <div>
              <strong>{p.name}</strong>
              <small>
                {count} × {money(p.price)}
              </small>
            </div>
            <button
              disabled={busy}
              aria-label={"Remove " + p.name}
              onClick={() => remove(p.id)}
            >
              −
            </button>
          </div>
        );
      })}
      <div className="subtotal">
        Subtotal <b>{money(total)}</b>
      </div>
      <div className="checkoutActions">
        <button
          className="action"
          disabled={!items.length || busy}
          onClick={counterCheckout}
        >
          Scan at Counter <Icon n="arrow" />
        </button>
        <button
          className="action secondary"
          disabled={!items.length || busy}
          onClick={checkout}
        >
          Quick Checkout
        </button>
      </div>
    </>
  );
}
