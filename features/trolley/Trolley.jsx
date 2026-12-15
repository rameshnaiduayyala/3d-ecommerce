import React from "react";
import { getCartLineDetails } from "../../services/cart.service.js";
import { Icon } from "../../components/Icon.jsx";

function formatMoney(value, currency = "USD") {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
    }).format(Number(value ?? 0));
  } catch {
    return `${currency || "USD"} ${Number(value ?? 0).toFixed(2)}`;
  }
}

export function Trolley({
  catalogById,
  basket,
  images,
  busy,
  defaultCurrency = "USD",
  remove,
  updateQuantity,
  checkout,
  counterCheckout,
}) {
  const lines = getCartLineDetails(basket, catalogById, defaultCurrency);
  const total = lines.reduce((s, line) => s + line.price * line.quantity, 0);
  const currency = lines[0]?.currency || defaultCurrency;

  return (
    <>
      {!lines.length && (
        <p>Your trolley is empty. Walk up to a shelf and collect a product.</p>
      )}
      {lines.map((line) => (
        <div className="item" key={line.key}>
          <img src={line.image || images[line.productId]} alt="" />
          <div>
            <strong>{line.name}</strong>
            <small>
              {[
                line.variantName,
                line.countryName,
                line.sku ? `SKU: ${line.sku}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <small>
              {line.quantity} × {formatMoney(line.price, line.currency)} · Stock: {line.stock}
            </small>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button
              disabled={busy}
              aria-label={"Remove " + line.name}
              onClick={() => remove(line)}
            >
              −
            </button>
            {updateQuantity && (
              <button
                disabled={busy || line.quantity >= line.stock}
                aria-label={"Add " + line.name}
                onClick={() => updateQuantity(line, line.quantity + 1)}
              >
                +
              </button>
            )}
          </div>
        </div>
      ))}
      <div className="subtotal">
        Subtotal <b>{formatMoney(total, currency)}</b>
      </div>
      <div className="checkoutActions">
        <button
          className="action"
          disabled={!lines.length || busy}
          onClick={counterCheckout}
        >
          Scan at Counter <Icon n="arrow" />
        </button>
        <button
          className="action secondary"
          disabled={!lines.length || busy}
          onClick={checkout}
        >
          Quick Checkout
        </button>
      </div>
    </>
  );
}
