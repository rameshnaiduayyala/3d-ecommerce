import { box, stock, label } from "./models.js";

function shelfUnit({
  set,
  solid,
  x,
  z,
  w,
  d,
  levels,
  frame,
  board,
  backColor,
  doubleSided = false,
}) {
  solid(x, z, w, d);
  for (const sx of [-w / 2 + 0.04, w / 2 - 0.04])
    box(set, frame, x + sx, 0.96, z, 0.055, 1.92, d);
  box(set, frame, x, 0.06, z, w, 0.12, d);
  box(set, backColor, x, 0.97, z - (doubleSided ? 0 : d / 2 - 0.03), w - 0.06, 1.84, 0.045);
  for (const y of levels) {
    box(set, board, x, y, z, w - 0.05, 0.048, d);
    // Price-tag rail strip
    box(set, "#2b4d3c", x, y - 0.005, z + d / 2 + 0.006, w - 0.06, 0.028, 0.012);
  }
}

function produceBins({ set, solid, x, z, w, d }) {
  solid(x, z, w, d);
  const wood = "#c7935b",
    dark = "#8e6238";
  box(set, dark, x, 0.34, z, w - 0.08, 0.68, d - 0.08);
  box(set, wood, x, 0.72, z, w, 0.12, d);
  box(set, "#4d3c28", x, 0.79, z, w - 0.12, 0.04, d - 0.12);
}

function freezerIsland({ set, solid, x, z, w, d }) {
  solid(x, z, w, d);
  box(set, "#dce3e0", x, 0.45, z, w, 0.9, d);
  box(set, "#2d4c3e", x, 0.14, z, w + 0.02, 0.16, d + 0.02);
  // Frosted glass top rim & interior ice tray
  box(set, "#bfe1e6", x, 0.91, z, w - 0.1, 0.04, d - 0.1);
  box(set, "#eef7fa", x, 0.78, z, w - 0.14, 0.08, d - 0.14);
}

function chillerCabinet({ set, solid, x, z, w, d, levels }) {
  solid(x, z, w, d);
  box(set, "#dce3df", x, 1.05, z, w, 2.1, d);
  box(set, "#f0f7f8", x, 1.04, z + 0.04, w - 0.12, 1.85, d - 0.08);
  box(set, "#2d5140", x, 2.04, z + d / 2 + 0.02, w, 0.16, 0.06);
  for (const y of levels) {
    box(set, "#cfe0e2", x, y, z + 0.04, w - 0.14, 0.036, d - 0.1);
  }
}

export function furnishBay({ set, solid, identify }, bay) {
  const { department, products, x, z, width: w, number } = bay;
  const fixture = department.fixture;
  const d = fixture === "bins" || fixture === "freezer" ? 0.92 : 0.76;

  let levels = [0.42, 0.9, 1.38];
  if (fixture === "bins") {
    produceBins({ set, solid, x, z, w, d });
    levels = [0.81];
  } else if (fixture === "freezer") {
    freezerIsland({ set, solid, x, z, w, d });
    levels = [0.82];
  } else if (fixture === "chiller") {
    chillerCabinet({ set, solid, x, z, w, d, levels });
  } else if (fixture === "wood") {
    shelfUnit({
      set,
      solid,
      x,
      z,
      w,
      d,
      levels,
      frame: "#7b5635",
      board: "#c69258",
      backColor: "#ab7a47",
    });
  } else if (fixture === "gondola") {
    shelfUnit({
      set,
      solid,
      x,
      z,
      w,
      d,
      levels,
      frame: "#3e4d46",
      board: "#eae5d6",
      backColor: "#d5d1c3",
      doubleSided: true,
    });
  } else {
    shelfUnit({
      set,
      solid,
      x,
      z,
      w,
      d,
      levels,
      frame: "#375a47",
      board: "#d8c19e",
      backColor: "#e6ddca",
    });
  }

  // Promotional end-cap pedestal on the inner aisle end
  const endX = x + (x < 0 ? w / 2 + 0.36 : -w / 2 - 0.36);
  box(set, "#2b4d3c", endX, 0.45, z, 0.56, 0.9, 0.62);
  box(set, "#e6a05b", endX, 0.92, z, 0.6, 0.05, 0.66);
  solid(endX, z, 0.6, 0.66);

  label(
    set,
    "AISLE " + number + " · " + department.name.toUpperCase(),
    x,
    fixture === "bins" || fixture === "freezer" ? 1.15 : 2.15,
    z + d / 2 + 0.03,
    Math.min(w - 0.3, 2.8),
    0.26,
    "#1f4232",
    "#fff6de",
  );

  if (!products.length) return;
  const facing = (w - 0.24) / Math.max(1, products.length);
  products.forEach((product, idx) => {
    const center = x - (w - 0.24) / 2 + (idx + 0.5) * facing;
    for (const y of levels) {
      const cols = Math.max(2, Math.floor(facing / 0.34));
      for (let c = 0; c < cols; c++) {
        const px = center - ((cols - 1) * 0.28) / 2 + c * 0.28;
        stock(set, product, px, y + 0.025, z + 0.14, 0.72);
        if (d > 0.7) stock(set, product, px, y + 0.025, z - 0.12, 0.72);
      }
      label(
        set,
        product.name.slice(0, 14) + "  $" + product.price.toFixed(2),
        center,
        y - 0.005,
        z + d / 2 + 0.015,
        Math.min(facing - 0.06, 0.85),
        0.068,
        "#fff7e2",
        "#1f372a",
      );
    }
    const height = levels.at(-1) + 0.55;
    identify(
      product.id,
      center,
      height / 2,
      z,
      facing * 0.98,
      height,
      d + 0.06,
      [center, z + d / 2 + 0.98],
    );
  });
}
