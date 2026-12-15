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
- Catalog loading, validation, and retry live at the application boundary. The scene uses one catalog snapshot for a shopping session. Trolley contents, shelf depletion, and checkout are local to that session.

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
