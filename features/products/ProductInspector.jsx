import React, { useEffect, useMemo, useState } from "react";
import { getProductImageUrl } from "./productBox.js";
import {
  getActiveVariants,
  getTotalQuantityInCart,
  isVariableProduct,
  resolveProductOffer,
} from "../../services/cart.service.js";
import { sanitizeHtml } from "../../utils/sanitizeHtml.js";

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

  useEffect(() => {
    if (!product) return;
    const resolvedId =
      offer.selectedCountry?.countryId ?? offer.selectedCountry?.id ?? null;
    if (
      selectedCountryId &&
      offer.countries.some((c) => (c.countryId ?? c.id) === selectedCountryId)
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
    <div className="inspector inspectorWideLayout">
      <div className="inspectorMediaCol">
        <div className="inspectorImageStage">
          {activeImageUrl ? (
            <img
              src={activeImageUrl}
              alt={product.name}
              style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
            />
          ) : (
            <div style={{ color: "#64748b", fontSize: 14 }}>No product image available</div>
          )}
        </div>

        {galleryImages.length > 1 && (
          <div
            className="inspectorGallery"
            style={{ display: "flex", gap: 8, overflowX: "auto", padding: "8px 0 0", alignItems: "center" }}
          >
            {galleryImages.map((url, idx) => (
              <button
                key={url}
                type="button"
                onClick={() => setSelectedImageIdx(idx)}
                style={{
                  border: idx === selectedImageIdx ? "2px solid #1e293b" : "1px solid #cbd5e1",
                  borderRadius: 8,
                  padding: 3,
                  background: "#fff",
                  cursor: "pointer",
                  flex: "0 0 auto",
                }}
                aria-label={`View image ${idx + 1}`}
              >
                <img
                  src={url}
                  alt={`${product.name} ${idx + 1}`}
                  style={{ width: 60, height: 60, objectFit: "contain", borderRadius: 4, display: "block" }}
                />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="inspectorDetailsCol">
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
          <div className="inspectorSection" style={{ margin: "12px 0" }}>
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
                        padding: "6px 12px",
                        borderRadius: 6,
                        border: selected ? "2px solid #1e293b" : "1px solid #cbd5e1",
                        background: selected ? "#e2e8f0" : "#f8fafc",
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
                style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff" }}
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
          <div className="inspectorDescription" style={{ margin: "10px 0", fontSize: 13, lineHeight: 1.5 }}>
            <strong style={{ display: "block", marginBottom: 4 }}>Description</strong>
            <div dangerouslySetInnerHTML={{ __html: sanitizedDescription }} />
          </div>
        )}

        <div
          className="inspectorQuantity"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "12px 0" }}
        >
          <strong style={{ fontSize: 13 }}>Quantity</strong>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              disabled={quantity <= 1 || maxAddable <= 0}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              style={{ width: 30, height: 30 }}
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
              style={{ width: 54, textAlign: "center", padding: "4px 6px" }}
              aria-label="Quantity"
            />
            <button
              type="button"
              disabled={quantity >= maxAddable || maxAddable <= 0}
              onClick={() => setQuantity((q) => Math.min(maxAddable, q + 1))}
              style={{ width: 30, height: 30 }}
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

        <div className="inspectorActions" style={{ display: "flex", gap: "10px", marginTop: 12 }}>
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
              Return 1
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
