import { box, group } from "./models.js";
export function glazedBay(set, x, z, w, angle) {
  const window = group(set, x, 0, z);
  window.rotation.y = angle;
  box(window, "#b5aa8a", 0, 0.54, 0, w, 1.08, 0.14);
  box(window, "#647460", 0, 1.08, 0, w, 0.085, 0.19);
  for (const xx of [-w / 2, 0, w / 2])
    box(window, "#424d41", xx, 2.17, 0, 0.066, 2.14, 0.09);
  box(window, "#424d41", 0, 2.72, 0, w, 0.05, 0.09);
  box(window, "#c3baa6", 0, 3.48, 0, w, 0.51, 0.15);
}
export function solidWall(
  set,
  { x, z, length, angle = 0, height = 3.74, windows = false },
) {
  const wall = group(set, x, 0, z);
  wall.rotation.y = angle;
  box(wall, "#eee4cb", 0, height / 2, 0, length, height, 0.18);
  box(wall, "#355d49", 0, 0.43, 0.11, length, 0.86, 0.08);
  box(wall, "#355d49", 0, 3.34, 0, length, 0.15, 0.27);
  const count = Math.max(1, Math.floor(length / 2.3));
  for (let i = 0; i < count; i++) {
    const xx = ((i + 0.5) * length) / count - length / 2;
    if (windows) {
      const w = (length / count) * 0.83;
      box(wall, "#79998c", xx, 2, 0.13, w, 1.84, 0.12);
      box(wall, "#bfd7c9", xx, 2, 0.21, w - 0.14, 1.59, 0.06);
      box(wall, "#355d49", xx, 2, 0.26, 0.055, 1.6, 0.05);
      box(wall, "#355d49", xx, 2.22, 0.26, w - 0.14, 0.055, 0.05);
      box(wall, "#c59359", xx, 1.08, 0.22, w + 0.1, 0.09, 0.3);
    } else box(wall, "#d5c5a9", xx, 1.98, 0.1, 0.05, 2.4, 0.06);
  }
  return wall;
}
