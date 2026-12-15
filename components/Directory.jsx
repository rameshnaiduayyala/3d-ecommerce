import React from "react";
import { money } from "../catalog.js";
import { Icon } from "./Icon.jsx";
export function Directory({ departments, images, visit, collect, busy }) {
  return (
    <>
      {!departments.length && <p>No departments are available yet.</p>}
      {departments.map((d) => (
        <section className="department" key={d.id}>
          <header>
            <h3>{d.name}</h3>
            <button disabled={busy} onClick={() => visit(d.id)}>
              Walk here <Icon n="arrow" />
            </button>
          </header>
          {!d.products.length && <p>No products in this department yet.</p>}
          {d.products.map((p) => (
            <div className="item" key={p.id}>
              <img src={images[p.id]} alt="" />
              <div>
                <strong>{p.name}</strong>
                <small>
                  {p.unit} · {money(p.price)}
                </small>
              </div>
              <button
                disabled={busy}
                aria-label={"Collect " + p.name}
                onClick={() => collect(p.id)}
              >
                +
              </button>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
