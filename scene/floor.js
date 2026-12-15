import { box } from "./models.js";
export function tiledFloor(set, { extension = 0 } = {}) {
  box(
    set,
    "#909f8e",
    0,
    -0.43,
    0.65 - extension / 2,
    12.5,
    0.45,
    10.5 + extension,
  );
  box(
    set,
    "#d6cbb4",
    0,
    -0.175,
    0.65 - extension / 2,
    12.48,
    0.15,
    10.48 + extension,
  );
  for (let i = 0; i < 12; i++)
    for (let j = -extension; j < 8; j++)
      box(
        set,
        ["#e7dfc8", "#dfd8c3", "#eee6d1"][Math.abs(i * 13 + j * 7) % 3],
        i - 5.5,
        -0.055,
        j - 3.5,
        0.987,
        0.1,
        0.987,
      );
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 2; j++)
      box(set, "#c4c6b5", i - 5.5, -0.058, 4.48 + j * 0.95, 0.983, 0.1, 0.935);
}
