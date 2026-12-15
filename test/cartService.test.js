import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeHtml } from "../utils/sanitizeHtml.js";
import {
  addCartItem,
  createCartCheckoutService,
  normalizeCartItems,
  removeCartItem,
  resolveProductOffer,
  updateCartItemQuantity,
} from "../services/cart.service.js";
import { mapProduct } from "../mappers/product.mapper.js";

test("sanitizeHtml strips scripts, iframes, event handlers, and javascript URLs while keeping safe formatting", () => {
  const dirty =
    '<p onclick="alert(1)">Fresh <strong>organic</strong> tea</p>' +
    '<script>alert("xss")</script>' +
    '<iframe src="https://evil.example"></iframe>' +
    '<a href="javascript:alert(1)">Bad link</a>' +
    '<a href="https://vanomshop.com/info" onmouseover="steal()">Learn more</a>';

  const clean = sanitizeHtml(dirty);
  assert.equal(clean.includes("<script"), false);
  assert.equal(clean.includes("<iframe"), false);
  assert.equal(clean.includes("onclick"), false);
  assert.equal(clean.includes("onmouseover"), false);
  assert.equal(clean.includes("javascript:"), false);
  assert.equal(clean.includes("<p>Fresh <strong>organic</strong> tea</p>"), true);
  assert.equal(clean.includes('<a href="https://vanomshop.com/info" target="_blank" rel="noopener noreferrer">Learn more</a>'), true);
});

test("VARIABLE product requires valid active variant and uses variants[].countries[] for price and stock", () => {
  const variableProduct = mapProduct({
    id: "prod-var-1",
    name: "Premium Matcha",
    sku: "MAT-001",
    type: "VARIABLE",
    description: "<p>Ceremonial grade</p>",
    images: [{ id: "img1", url: "https://cdn.example/matcha.png", sortOrder: 0 }],
    countries: [
      { id: "c1", countryId: "us", country: "United States", currency: "USD", price: 10, stock: 99, isAvailable: true },
    ],
    variants: [
      {
        id: "var-50g",
        productId: "prod-var-1",
        sku: "MAT-50",
        name: "50g Tin",
        isActive: true,
        countries: [
          { id: "vc1", countryId: "us", country: "United States", currency: "USD", price: 24, stock: 3, isAvailable: true },
          { id: "vc2", countryId: "ae", country: "UAE", currency: "AED", price: 88, stock: 5, isAvailable: true },
        ],
      },
      {
        id: "var-inactive",
        productId: "prod-var-1",
        sku: "MAT-OLD",
        name: "Old Tin",
        isActive: false,
        countries: [
          { id: "vc3", countryId: "us", country: "United States", currency: "USD", price: 15, stock: 10, isAvailable: true },
        ],
      },
    ],
  });

  // Missing variant must be rejected for VARIABLE product
  const noVariantRes = addCartItem([], {
    product: variableProduct,
    variantId: null,
    countryId: "us",
    quantity: 1,
  });
  assert.equal(noVariantRes.ok, false);
  assert.match(noVariantRes.error, /variant/i);

  // Inactive variant must be rejected
  const inactiveRes = addCartItem([], {
    product: variableProduct,
    variantId: "var-inactive",
    countryId: "us",
    quantity: 1,
  });
  assert.equal(inactiveRes.ok, false);

  // Valid variant + country resolves variants[].countries[] price & stock
  const aeOffer = resolveProductOffer(variableProduct, {
    variantId: "var-50g",
    countryId: "ae",
  });
  assert.equal(aeOffer.price, 88);
  assert.equal(aeOffer.currency, "AED");
  assert.equal(aeOffer.stock, 5);
  assert.equal(aeOffer.sku, "MAT-50");

  // Add 2 units for US (stock = 3)
  const add1 = addCartItem([], {
    product: variableProduct,
    variantId: "var-50g",
    countryId: "us",
    quantity: 2,
  });
  assert.equal(add1.ok, true);
  assert.deepEqual(add1.items, [
    { productId: "prod-var-1", variantId: "var-50g", countryId: "us", quantity: 2 },
  ]);

  // Adding 2 more exceeds US stock (3)
  const addOver = addCartItem(add1.items, {
    product: variableProduct,
    variantId: "var-50g",
    countryId: "us",
    quantity: 2,
  });
  assert.equal(addOver.ok, false);
  assert.match(addOver.error, /1 more unit/i);

  // Adding 1 more succeeds (2 + 1 = 3)
  const addExact = addCartItem(add1.items, {
    product: variableProduct,
    variantId: "var-50g",
    countryId: "us",
    quantity: 1,
  });
  assert.equal(addExact.ok, true);
  assert.equal(addExact.items[0].quantity, 3);

  // updateCartItemQuantity respects stock and removeCartItem decrements
  const overUpdate = updateCartItemQuantity(addExact.items, {
    product: variableProduct,
    variantId: "var-50g",
    countryId: "us",
    quantity: 4,
  });
  assert.equal(overUpdate.ok, false);

  const afterRemove = removeCartItem(addExact.items, {
    productId: "prod-var-1",
    variantId: "var-50g",
    countryId: "us",
    quantity: 1,
  });
  assert.equal(afterRemove[0].quantity, 2);
});

test("normalizeCartItems handles legacy string IDs and createCartCheckoutService delegates cleanly", async () => {
  const byId = new Map([["p1", { id: "p1", name: "Item 1" }]]);
  const normalized = normalizeCartItems(["p1", "missing", { productId: "p1", variantId: null, countryId: "us", quantity: 2 }], byId);
  assert.deepEqual(normalized, [
    { productId: "p1", variantId: null, countryId: null, quantity: 1 },
    { productId: "p1", variantId: null, countryId: "us", quantity: 2 },
  ]);

  const calls = [];
  const svc = createCartCheckoutService(async (action, body) => {
    calls.push({ action, body });
    return { ok: true };
  });
  await svc.validateOrder({
    cartItems: [{ productId: "p1", variantId: "v1", countryId: "us", quantity: 2 }],
    promoCode: "SAVE10",
    deliveryAddress: { country: "US" },
  });
  assert.equal(calls[0].action, "validate");
  assert.deepEqual(calls[0].body.items, ["p1", "p1"]);
  assert.equal(calls[0].body.cartItems[0].variantId, "v1");
});
