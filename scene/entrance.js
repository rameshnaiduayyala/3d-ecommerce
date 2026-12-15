import { v, pi, box, ball, tube, rod, group, label } from "./models.js";
export function createEntrance(set, solid, ex = 1.9, ez = 4.28) {
  const pine = "#c59359",
    green = "#355d49",
    edge = "#986a42";
  // Street-facing entrance with striped canvas canopy, steps and planters.
  for (let side of [-1, 1]) {
    let x = ex + side * 1.42;
    solid(x, ez, 0.17, 0.2);
    box(set, green, x, 1.22, ez, 0.16, 2.44, 0.18);
    box(set, "#dfbe8f", x, 0.15, ez, 0.24, 0.3, 0.25);
  }
  box(set, green, ex, 2.46, ez, 3.06, 0.38, 0.25);
  label(set, "MARKET  LANE", ex, 2.46, ez + 0.131, 2.59, 0.27);
  for (let i = 0; i < 13; i++) {
    let x = ex - 1.46 + i * 0.244,
      c = i % 2 ? "#f4e6c7" : "#db7954";
    box(set, c, x, 2.22, ez + 0.34, 0.247, 0.08, 0.83, 0.19);
    box(set, c, x, 2.07, ez + 0.747, 0.247, 0.18, 0.05);
    ball(set, c, x, 1.981, ez + 0.747, 0.246, 0.13, 0.054);
  }
  box(set, "#a59069", ex, 0.006, ez - 0.14, 2.08, 0.016, 0.8);
  for (let i = 0; i < 12; i++)
    box(
      set,
      "#b5a27e",
      ex - 0.97 + i * 0.176,
      0.018,
      ez - 0.14,
      0.027,
      0.012,
      0.73,
    );
  function plant(x, z, s) {
    const p = group(set, x, 0, z);
    p.scale.setScalar(s);
    tube(p, "#bd7958", 0, 0.27, 0, 0.6, 0.53, 0.6);
    tube(p, "#d19670", 0, 0.52, 0, 0.68, 0.12, 0.68);
    tube(p, "#64573e", 0, 0.59, 0, 0.55, 0.03, 0.55);
    for (let i = 0; i < 17; i++) {
      let t = i * 2.4,
        r = 0.22 + Math.sin(i) * 0.08;
      rod(
        p,
        "#557253",
        v(0, 0.56, 0),
        v(Math.cos(t) * r, 0.93 + (i % 4) * 0.11, Math.sin(t) * r),
        0.013,
      );
      ball(
        p,
        ["#648750", "#729455", "#4d754b"][i % 3],
        Math.cos(t) * r,
        0.95 + (i % 4) * 0.11,
        Math.sin(t) * r,
        0.16,
        0.51,
        0.22,
        Math.sin(t) * 0.57,
        t,
        Math.cos(t) * 0.61,
      );
    }
    solid(x, z, 0.6 * s, 0.6 * s);
  }
  plant(-5.4, 3.39, 1.16);
  plant(4.15, 4.65, 0.95);
  plant(-5.12, -3.3, 0.9);
  // Sidewalk sandwich board and a second side of the entrance.
  const board = group(set, -0.33, 0, 4.77);
  board.rotation.y = 0.16;
  box(board, pine, 0, 0.65, 0, 0.84, 1.22, 0.11, -0.13);
  box(board, green, 0, 0.68, 0.078, 0.7, 0.97, 0.035, -0.13);
  label(board, "OPEN", 0, 0.82, 0.09, 0.61, 0.23);
  for (let j = 0; j < 3; j++)
    box(
      board,
      "#e5dab4",
      0,
      0.6 - j * 0.085,
      0.105,
      0.38 - j * 0.048,
      0.018,
      0.02,
    );
  for (let x of [-0.36, 0.36])
    rod(board, edge, v(x, 0, -0.4), v(x, 1.18, 0), 0.042);
  solid(-0.33, 4.77, 0.85, 0.44);
  return { ex, ez };
}
