# Market Lane

A fullscreen first-person grocery store built with React and Three.js. Run `npm install` and `npm run dev` locally. Use `npm run build` for production.

Move the mouse over the scene to look around immediately, and use WASD to walk or strafe. Press L for optional cursor lock and continuous turns. Hold Shift to sprint, press C to toggle crouch, and press Space to jump. Aim at a product and press F, E, or left click to collect. Tab opens the trolley during mouse capture. Esc releases the cursor. B opens the trolley, M opens the aisle guide, and Alt + Enter toggles fullscreen. Touch players can use the movement pad, drag to look, and tap Collect.

## Connect a catalog API

The app fetches `public/catalog.json` by default. To use your API, set this variable in `.env.local`, then restart Vite or rebuild for deployment.

```dotenv
VITE_CATALOG_URL=/api/catalog
```

Return both arrays in a single JSON response. For example:

```json
{
  "departments": [
    { "id": "drinks", "name": "Drinks", "fixture": "chiller" }
  ],
  "products": [
    {
      "id": "sku-104",
      "departmentId": "drinks",
      "name": "Cold brew",
      "unit": "250 ml",
      "price": 3.75,
      "model": "can",
      "color": "#c7aa78"
    }
  ]
}
```

- Department and product IDs are stable, nonempty strings unique within each array. Display names can change independently. Each product references a department ID and has a numeric, nonnegative price in US dollars.
- Fixture options are `shelf`, `wood`, `bins`, and `chiller`. The default is a shelf.
- Product model options are `box`, `can`, `tomato`, `orange`, `bread`, `roll`, `milk`, and `yogurt`. New or omitted model names use a box printed with the product name. Unit and color are optional.
- Array order determines department and product placement. Each rack holds up to four distinct products. Additional products get another rack, and more rows extend the building and walkable floor. Empty departments keep a signed aisle.
- Catalog loading, validation, and retry live at the application boundary. The scene uses one catalog snapshot for a shopping session. The trolley persists for the browser tab. The checkout service validates inventory and writes confirmed orders to SQLite.

## Reusable components

| Responsibility | Implementation |
| --- | --- |
| Fetch, validate and index the catalog | `catalog.js` |
| Mount the experience with a parsed catalog | `StoreExperience.jsx` |
| Dialog, aisle guide, trolley, HUD and touch controls | Individual modules in `components/` |
| Assign departments and product facings to rack positions | `scene/layout.js` |
| Build solid and glazed wall sections | `scene/walls.js` |
| Build the floor, entrance and store shell | `scene/floor.js`, `scene/entrance.js`, `scene/building.js` |
| Create a shelf or crate stand and stock it from a bay | `scene/fixtures.js` |
| Shared 3D geometry and product models | `scene/models.js` |
| Shopper, trolley, first-person controls and aisle routing | `scene/shopper.js`, `scene/firstPerson.js`, `scene/navigation.js` |

Run `node --test` for the catalog and layout regression checks.

## Checkout service

Use Node 24 or newer. Development and preview servers mount the same-origin backend at `/api/checkout`. For a separate deployment, run `npm run checkout` and route `/api/checkout/*` to that process. A static-only deployment needs a reachable backend. Set `VITE_CHECKOUT_API_URL` to the API base when it is hosted elsewhere.

The counter flow uses the trolley snapshot in item order, including repeated SKUs. Leaving the counter before placing an order returns the products to the trolley. Quick Checkout opens the same delivery, quote and payment flow directly.

| Setting | Purpose |
| --- | --- |
| `CHECKOUT_CATALOG` | Server-owned catalog file, default `public/catalog.json`. Prices come from this file. Each product may specify an integer `stock` for the initial inventory seed. The sample default is 24 units per SKU. Existing database counts persist across restarts. |
| `CHECKOUT_DB` | Durable SQLite file, default `.checkout-data/orders.sqlite`. Use persistent storage outside the public web root in deployment. |
| `CHECKOUT_TAX_BPS` | Merchant-configured tax rate in basis points on the discounted subtotal, default zero. Configure it for your service area. |
| `CHECKOUT_PROMOS` | JSON mapping of uppercase promo codes to discount basis points, for example `{"MARKET10":1000}`. |
| `CHECKOUT_COD` | Cash on delivery is enabled by default. Set to `false` to disable it. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Server-only merchant credentials for hosted online payments. Use test credentials for sandbox transactions. |
| `VITE_STORE_CURRENCY` | USD by default. For UPI, configure INR on both the frontend and backend and supply INR catalog prices. This setting selects the denomination and performs no exchange-rate conversion. Rebuild the frontend after changing it. |

After delivery details are submitted, the server quotes stock, prices, discounts and taxes in integer minor units. Placing the order rechecks that quote. COD order creation and stock deduction are atomic. For online payment, the server reserves stock and creates a hosted Razorpay payment link with a unique reference and a 20-minute expiry. The browser never receives the merchant secret or collects card details. Confirmed paid status, currency, full amount, and the reference are checked with the provider before an order receipt is committed. Pending links are reconciled on status checks and periodically while the backend runs. Cancellation or expiry releases stock after provider confirmation. The browser reuses the attempt token to recover from an interrupted response.

Hosted payment availability depends on the configured merchant account. [Razorpay payment-link reference](https://razorpay.com/docs/api/payments/payment-links/create-standard/)
