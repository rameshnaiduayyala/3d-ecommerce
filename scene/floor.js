import { box } from "./models.js";

export function tiledFloor(set, { extension = 0 } = {}) {
  // Structural sub-slab
  box(
    set,
    "#8e998b",
    0,
    -0.43,
    0.2 - extension / 2,
    15.4,
    0.45,
    11.4 + extension,
  );
  // Polished interior terrazzo/porcelain floor tiles (15m wide x store depth)
  const depth = Math.ceil(8.4 + extension);
  for (let i = -7; i <= 7; i++) {
    for (let j = -Math.ceil(extension) - 4; j <= 4; j++) {
      box(
        set,
        ["#e9e2cf", "#e1dac7", "#efe8d6"][Math.abs(i * 13 + j * 7) % 3],
        i,
        -0.055,
        j - 0.1,
        0.988,
        0.1,
        0.988,
      );
    }
  }
  // Entrance sidewalk apron (concrete pavers)
  for (let i = -7; i <= 7; i++) {
    for (let j = 0; j < 2; j++) {
      box(set, "#c9c8ba", i, -0.058, 4.78 + j * 0.98, 0.985, 0.1, 0.95);
    }
  }
  // Sidewalk curb
  box(set, "#b3b2a4", 0, -0.03, 6.25, 16.5, 0.08, 0.18);

  // Outdoor asphalt parking area
  box(set, "#35393e", 0, -0.09, 10.4, 22, 0.08, 8.2);
  // Painted white parking bay lines & wheel stops
  for (let x = -7.5; x <= 7.5; x += 2.5) {
    box(set, "#ebece6", x, -0.047, 9.6, 0.09, 0.01, 4.4);
    if (x < 7.5) {
      box(set, "#d8cf9e", x + 1.25, 0.03, 7.6, 1.55, 0.1, 0.16);
    }
  }
}
