import React, { useEffect, useMemo, useRef, useState } from "react";
import * as T from "three";
import {
  computeAspectBoxDimensions,
  createSharedProductBoxGeometry,
  createSingleProductBoxMesh,
  getProductImageUrl,
} from "../scene/productBox.js";
import {
  getActiveVariants,
  getTotalQuantityInCart,
  isVariableProduct,
  resolveProductOffer,
} from "../services/cart.service.js";
import { sanitizeHtml } from "../utils/sanitizeHtml.js";

function formatOfferPrice(price, currency = "USD") {
  const num = Number(price ?? 0);
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
    }).format(num);
  } catch {
    return `${currency || "USD"} ${num.toFixed(2)}`;
  }
}

export function ProductInspector({
  product,
  department,
  cartItems = [],
  storeSettings = null,
  onAdd,
  onReturn,
  busy,
}) {
  const mountRef = useRef(null);

  const activeVariants = useMemo(() => getActiveVariants(product), [product]);
  const variable = useMemo(() => isVariableProduct(product), [product]);
  const galleryImages = useMemo(() => {
    if (!product) return [];
    const urls = Array.isArray(product.images)
      ? product.images.map((im) => im?.url).filter(Boolean)
      : [];
    const primary = getProductImageUrl(product);
    if (!urls.length && primary) return [primary];
    return [...new Set(urls)];
  }, [product]);

  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState(() =>
    variable ? activeVariants[0]?.id ?? null : null,
  );
  const [selectedCountryId, setSelectedCountryId] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [validationError, setValidationError] = useState("");

  // Reset/re-validate selection when product changes while preserving valid selections across reloads
  useEffect(() => {
    if (!product) return;
    setSelectedImageIdx((idx) => (idx < galleryImages.length ? idx : 0));
    setSelectedVariantId((prev) => {
      if (!variable) return null;
      if (prev && activeVariants.some((v) => v.id === prev)) return prev;
      const firstInStock = activeVariants.find((v) => v.availability?.inStock);
      return (firstInStock || activeVariants[0])?.id ?? null;
    });
    setValidationError("");
  }, [product?.id, variable, activeVariants.length, galleryImages.length]);

  const defaultCurrency = storeSettings?.defaultCurrency || product?.currency || "USD";

  const offer = useMemo(
    () =>
      resolveProductOffer(product, {
        variantId: selectedVariantId,
        countryId: selectedCountryId,
        defaultCurrency,
      }),
    [product, selectedVariantId, selectedCountryId, defaultCurrency],
  );

  // Sync selectedCountryId to resolved country when variant/product changes
  useEffect(() => {
    if (!product) return;
    const resolvedId =
      offer.selectedCountry?.countryId ?? offer.selectedCountry?.id ?? null;
    if (
      selectedCountryId &&
      offer.countries.some(
        (c) => (c.countryId ?? c.id) === selectedCountryId,
      )
    ) {
      return;
    }
    if (resolvedId !== selectedCountryId) {
      setSelectedCountryId(resolvedId);
    }
  }, [product?.id, offer.selectedCountry, offer.countries, selectedCountryId]);

  const activeImageUrl = galleryImages[selectedImageIdx] || getProductImageUrl(product);

  const resolvedVariantId = offer.variant?.id ?? null;
  const resolvedCountryId =
    offer.selectedCountry?.countryId ?? offer.selectedCountry?.id ?? selectedCountryId ?? null;

  const inTrolleyForSelection = useMemo(
    () =>
      product
        ? getTotalQuantityInCart(cartItems, product.id, resolvedVariantId, resolvedCountryId)
        : 0,
    [cartItems, product, resolvedVariantId, resolvedCountryId],
  );

  const inTrolleyTotal = useMemo(
    () => (product ? getTotalQuantityInCart(cartItems, product.id) : 0),
    [cartItems, product],
  );

  const maxAddable = Math.max(0, (offer.stock || 0) - inTrolleyForSelection);

  useEffect(() => {
    setQuantity((q) => {
      if (maxAddable <= 0) return 1;
      return Math.max(1, Math.min(maxAddable, q));
    });
  }, [maxAddable, product?.id, resolvedVariantId, resolvedCountryId]);

  const sanitizedDescription = useMemo(
    () => sanitizeHtml(product?.description || ""),
    [product?.description],
  );

  useEffect(() => {
    const el = mountRef.current;
    if (!el || !product) return;

    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth || 320, el.clientHeight || 240);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    el.innerHTML = "";
    el.append(renderer.domElement);

    const scene = new T.Scene();
    scene.add(new T.HemisphereLight(0xfff9ee, 0x7c8a78, 2.2));
    const key = new T.DirectionalLight(0xfff2db, 2.4);
    key.position.set(1.8, 2.6, 2.4);
    scene.add(key);

    const cam = new T.PerspectiveCamera(
      42,
      (el.clientWidth || 320) / (el.clientHeight || 240),
      0.05,
      20,
    );
    let dist = 0.62;
    let rotY = 0.38;
    let rotX = 0.18;

    const pivot = new T.Group();
    const sharedGeo = createSharedProductBoxGeometry();
    let disposed = false;
    const texLoader = new T.TextureLoader();
    texLoader.setCrossOrigin("anonymous");
    const tex = texLoader.load(activeImageUrl, (loadedTex) => {
      if (disposed) return;
      const img = loadedTex.image;
      if (img?.width && img?.height) {
        const [w, h, d] = computeAspectBoxDimensions(product.dims, img.width / img.height);
        boxMesh.scale.set(w, h, d);
        boxMesh.position.y = -h * 0.5;
      }
    });
    tex.colorSpace = T.SRGBColorSpace;
    tex.flipY = true;
    const boxMesh = createSingleProductBoxMesh(product, sharedGeo, tex);
    boxMesh.position.y = -(product.dims?.[1] ?? 0.18) * 0.5;
    pivot.add(boxMesh);
    scene.add(pivot);

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let pinchDist = 0;
    const activeTouches = new Map();
    const dom = renderer.domElement;

    const onDown = (e) => {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size === 2) {
        const pts = [...activeTouches.values()];
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        dragging = false;
        return;
      }
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e) => {
      if (activeTouches.has(e.pointerId)) {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (activeTouches.size === 2) {
        const pts = [...activeTouches.values()];
        const nextDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchDist > 0) {
          dist = Math.max(0.5, Math.min(1.5, dist - (nextDist - pinchDist) * 0.004));
        }
        pinchDist = nextDist;
        return;
      }
      if (!dragging) return;
      rotY += (e.clientX - lastX) * 0.012;
      rotX = Math.max(-0.8, Math.min(0.8, rotX + (e.clientY - lastY) * 0.01));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = (e) => {
      activeTouches.delete(e.pointerId);
      if (activeTouches.size < 2) pinchDist = 0;
      if (activeTouches.size === 0) dragging = false;
    };
    const onWheel = (e) => {
      e.preventDefault();
      dist = Math.max(0.5, Math.min(1.5, dist + e.deltaY * 0.001));
    };

    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    let frame = 0;
    const renderLoop = () => {
      if (!dragging && activeTouches.size === 0) rotY += 0.006;
      pivot.rotation.set(rotX, rotY, 0);
      cam.position.set(0, 0.05, dist);
      cam.lookAt(0, 0, 0);
      renderer.render(scene, cam);
      frame = requestAnimationFrame(renderLoop);
    };
    frame = requestAnimationFrame(renderLoop);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      dom.removeEventListener("wheel", onWheel);
      renderer.dispose();
      pivot.clear?.();
    };
  }, [product, activeImageUrl]);

  if (!product) return null;

  const canAdd =
    !busy &&
    !offer.requiresVariantSelection &&
    offer.inStock &&
    maxAddable > 0 &&
    quantity >= 1 &&
    quantity <= maxAddable;

  function handleAddClick() {
    if (offer.requiresVariantSelection) {
      setValidationError("Please select an active variant before adding to trolley.");
      return;
    }
    if (!offer.inStock || maxAddable <= 0) {
      setValidationError("This selection is currently out of stock.");
      return;
    }
    if (quantity < 1 || quantity > maxAddable) {
      setValidationError(`Choose a quantity between 1 and ${maxAddable}.`);
      return;
    }
    setValidationError("");
    onAdd?.({
      productId: product.id,
      variantId: resolvedVariantId,
      countryId: resolvedCountryId,
      quantity,
    });
  }

  return (
    <div className="inspector">
      <div className="inspectorCanvas" ref={mountRef} title="Drag to rotate · Scroll to zoom" />
      <p className="inspectorHint">Drag to rotate 360° · Scroll to zoom</p>

      {galleryImages.length > 1 && (
        <div
          className="inspectorGallery"
          style={{ display: "flex", gap: 8, overflowX: "auto", padding: "6px 0" }}
        >
          {galleryImages.map((url, idx) => (
            <button
              key={url}
              type="button"
              onClick={() => setSelectedImageIdx(idx)}
              style={{
                border: idx === selectedImageIdx ? "2px solid #2b6cb0" : "1px solid #cbd5e1",
                borderRadius: 6,
                padding: 2,
                background: "#fff",
                cursor: "pointer",
                flex: "0 0 auto",
              }}
              aria-label={`View image ${idx + 1}`}
            >
              <img
                src={url}
                alt={`${product.name} ${idx + 1}`}
                style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 4, display: "block" }}
              />
            </button>
          ))}
        </div>
      )}

      <div className="inspectorMeta">
        <div>
          <small>{department?.name || "Department"}</small>
          <h3>{product.name}</h3>
        </div>
        <strong className="inspectorPrice">
          {formatOfferPrice(offer.price, offer.currency)}
        </strong>
      </div>

      {variable && (
        <div className="inspectorSection" style={{ margin: "10px 0" }}>
          <strong style={{ display: "block", fontSize: 13, marginBottom: 6 }}>
            Available Variants
          </strong>
          {activeVariants.length === 0 ? (
            <p role="alert" style={{ color: "#b91c1c", fontSize: 13 }}>
              No active variants available for this product.
            </p>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {activeVariants.map((v) => {
                const selected = v.id === selectedVariantId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setSelectedVariantId(v.id);
                      setValidationError("");
                    }}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 6,
                      border: selected ? "2px solid #2b6cb0" : "1px solid #cbd5e1",
                      background: selected ? "#ebf4ff" : "#f8fafc",
                      color: "#0f172a",
                      cursor: "pointer",
                      fontSize: 13,
                      fontWeight: selected ? 600 : 400,
                    }}
                  >
                    {v.name || v.sku || v.id}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {offer.countries.length > 0 && (
        <div className="inspectorSection" style={{ margin: "10px 0" }}>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13 }}>
            <strong>Country</strong>
            <select
              value={resolvedCountryId || ""}
              onChange={(e) => {
                setSelectedCountryId(e.target.value);
                setValidationError("");
              }}
              style={{ padding: "5px 8px", borderRadius: 6, border: "1px solid #cbd5e1" }}
            >
              {offer.countries.map((c) => {
                const cid = c.countryId ?? c.id ?? "";
                return (
                  <option key={cid || c.country} value={cid}>
                    {c.country || cid} ({c.currency || offer.currency})
                  </option>
                );
              })}
            </select>
          </label>
        </div>
      )}

      <dl className="inspectorSpecs">
        <div>
          <dt>SKU</dt>
          <dd>{offer.sku || "N/A"}</dd>
        </div>
        <div>
          <dt>Country</dt>
          <dd>{offer.selectedCountry?.country || offer.selectedCountry?.countryId || "Default"}</dd>
        </div>
        <div>
          <dt>Currency</dt>
          <dd>{offer.currency}</dd>
        </div>
        <div>
          <dt>Available stock</dt>
          <dd>{offer.inStock ? `${offer.stock} in stock` : "Out of stock"}</dd>
        </div>
        {inTrolleyTotal > 0 && (
          <div>
            <dt>In trolley</dt>
            <dd>
              {inTrolleyForSelection}
              {inTrolleyTotal !== inTrolleyForSelection ? ` (${inTrolleyTotal} total)` : ""}
            </dd>
          </div>
        )}
      </dl>

      {sanitizedDescription && (
        <div className="inspectorDescription" style={{ margin: "10px 0", fontSize: 13, lineHeight: 1.45 }}>
          <strong style={{ display: "block", marginBottom: 4 }}>Description</strong>
          <div dangerouslySetInnerHTML={{ __html: sanitizedDescription }} />
        </div>
      )}

      <div
        className="inspectorQuantity"
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "10px 0" }}
      >
        <strong style={{ fontSize: 13 }}>Quantity</strong>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            disabled={quantity <= 1 || maxAddable <= 0}
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            style={{ width: 28, height: 28 }}
            aria-label="Decrease quantity"
          >
            −
          </button>
          <input
            type="number"
            min={1}
            max={Math.max(1, maxAddable)}
            value={quantity}
            disabled={maxAddable <= 0}
            onChange={(e) => {
              const val = Math.floor(Number(e.target.value) || 1);
              setQuantity(Math.max(1, Math.min(Math.max(1, maxAddable), val)));
            }}
            style={{ width: 52, textAlign: "center", padding: "3px 4px" }}
            aria-label="Quantity"
          />
          <button
            type="button"
            disabled={quantity >= maxAddable || maxAddable <= 0}
            onClick={() => setQuantity((q) => Math.min(maxAddable, q + 1))}
            style={{ width: 28, height: 28 }}
            aria-label="Increase quantity"
          >
            +
          </button>
        </div>
      </div>

      {validationError && (
        <p role="alert" style={{ color: "#b91c1c", fontSize: 13, margin: "6px 0" }}>
          {validationError}
        </p>
      )}

      <div className="inspectorActions" style={{ display: "flex", gap: "10px" }}>
        <button className="action" disabled={!canAdd} onClick={handleAddClick}>
          {offer.requiresVariantSelection
            ? "Select a variant"
            : !offer.inStock || maxAddable <= 0
              ? "Out of stock"
              : `Add ${quantity} · ${formatOfferPrice(offer.price * quantity, offer.currency)}`}
        </button>
        {onReturn && inTrolleyTotal > 0 && (
          <button
            className="action secondary"
            disabled={busy}
            onClick={() =>
              onReturn({
                productId: product.id,
                variantId: resolvedVariantId,
                countryId: resolvedCountryId,
              })
            }
          >
            Return 1 to shelf
          </button>
        )}
      </div>
    </div>
  );
}
