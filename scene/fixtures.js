import { box, label, stock } from "./models.js";
const pine = "#c59359",
  edge = "#986a42",
  green = "#355d49";
// The fixture supplies its shelf heights and depth. Product identity belongs to the catalog.
export function createShelf(
  set,
  { x, z, width, levels, depth, fixture, name },
) {
  const cold = fixture === "chiller",
    frame = cold ? green : edge,
    board = cold ? "#c9d5c5" : pine;
  const top = levels.at(-1) + 0.55;
  box(
    set,
    cold ? "#486859" : "#ae8b64",
    x,
    top / 2,
    z - depth * 0.44,
    width,
    top,
    0.12,
  );
  box(set, frame, x, 0.12, z, width, 0.23, depth);
  for (const side of [-1, 1]) {
    const end = x + side * (width / 2 - 0.04);
    box(set, frame, end, top / 2, z - depth * 0.44, 0.085, top, 0.12);
    if (fixture === "wood")
      box(set, edge, end, top * 0.4, z + depth * 0.43, 0.075, top * 0.8, 0.075);
    if (cold) box(set, green, end, top / 2, z, 0.12, top, depth);
  }
  for (const y of levels) {
    box(set, board, x, y, z, width, 0.105, depth);
    box(
      set,
      cold ? "#698278" : fixture === "wood" ? "#e6c491" : green,
      x,
      y,
      z + depth / 2,
      width,
      0.08,
      0.04,
    );
  }
  box(set, green, x, top + 0.05, z - depth * 0.42, width, 0.24, 0.13);
  label(
    set,
    name.toUpperCase(),
    x,
    top + 0.05,
    z - depth * 0.42 + 0.07,
    width * 0.78,
    0.17,
  );
}
export function createCrateStand(set, { x, z, width, name }) {
  box(set, edge, x, 0.46, z, width, 0.88, 1.42);
  for (let i = 0; i < 17; i++)
    box(
      set,
      i % 3 ? pine : "#b38351",
      x - width / 2 + ((i + 0.5) * width) / 17,
      0.46,
      z + 0.72,
      width / 17 - 0.02,
      0.8,
      0.045,
    );
  for (const side of [-1, 1])
    box(set, pine, x, 0.93, z + side * 0.72, width + 0.04, 0.16, 0.08);
  for (let i = 0; i <= 4; i++)
    box(set, pine, x - width / 2 + (i * width) / 4, 1.02, z, 0.05, 0.18, 1.4);
  label(set, name.toUpperCase(), x, 0.52, z + 0.75, width * 0.61, 0.33);
}
export function furnishBay({ set, solid, identify }, bay) {
  const { x, z, width, products, department } = bay,
    { name, fixture } = department;
  const bins = fixture === "bins",
    depth = bins ? 1.48 : fixture === "chiller" ? 1.2 : 1.05;
  const levels = bins
    ? [0.9]
    : fixture === "chiller"
      ? [0.28, 0.95, 1.62]
      : [0.22, 0.82, 1.42];
  solid(x, z, width, depth);
  if (bins) createCrateStand(set, { x, z, width, name });
  else createShelf(set, { x, z, width, levels, depth, fixture, name });
  const facing = width / Math.max(products.length, 1);
  products.forEach((product, index) => {
    const center = x - width / 2 + facing * (index + 0.5),
      columns = Math.max(
        1,
        Math.floor(facing / (product.model === "bread" ? 0.49 : 0.33)),
      );
    for (const y of levels) {
      for (let col = 0; col < columns; col++) {
        const xx = center - facing / 2 + ((col + 0.5) * facing) / columns;
        for (let row = 0; row < (bins ? 4 : 2); row++)
          stock(
            set,
            product,
            xx,
            y + 0.066,
            z + (bins ? 0.46 : 0.23) - row * 0.31,
            0.88,
          );
      }
      if (!bins)
        label(
          set,
          product.price.toFixed(2),
          center,
          y,
          z + depth / 2 + 0.024,
          0.21,
          0.07,
          "#fff2c9",
          "#304530",
        );
    }
    const height = levels.at(-1) + 0.55;
    identify(
      product.id,
      center,
      height / 2,
      z,
      facing * 0.99,
      height,
      depth + 0.04,
      [center, z + depth / 2 + 0.94],
    );
  });
}
