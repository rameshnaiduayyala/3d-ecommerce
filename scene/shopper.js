import {
  v,
  pi,
  geo,
  box,
  ball,
  tube,
  rod,
  group,
  stock,
  label,
  batch,
  lights,
} from "./models.js";
export function createShopper(rig) {
  const person = group(rig, 0, 0, -0.43),
    hips = group(person, 0, 0.87, 0),
    legs = [];
  const skin = "#bc805c",
    hair = "#493b31",
    shirt = "#df7850",
    pants = "#3c5961";
  ball(hips, pants, 0, 0, 0, 0.45, 0.29, 0.31);
  for (let side of [-1, 1]) {
    let leg = group(hips, side * 0.126, -0.035, 0);
    legs.push(leg);
    rod(leg, pants, v(0, 0, 0), v(0, -0.39, 0.025), 0.106);
    rod(leg, "#425d63", v(0, -0.33, 0.025), v(0, -0.71, -0.02), 0.084);
    ball(leg, "#f3ecdb", 0, -0.745, 0.045, 0.2, 0.14, 0.33);
    box(leg, "#acaa96", 0, -0.797, 0.042, 0.2, 0.054, 0.29);
  }
  const body = group(hips, 0, 0.08, 0);
  ball(body, shirt, 0, 0.26, 0, 0.55, 0.65, 0.365);
  tube(body, skin, 0, 0.595, 0, 0.17, 0.18, 0.17);
  ball(body, skin, 0, 0.82, 0, 0.377, 0.46, 0.37);
  ball(body, hair, 0, 0.94, -0.025, 0.397, 0.285, 0.38);
  ball(body, hair, -0.152, 0.85, -0.01, 0.09, 0.23, 0.22);
  ball(body, hair, 0, 0.8, -0.145, 0.32, 0.25, 0.124);
  ball(body, skin, 0, 0.82, 0.178, 0.081, 0.09, 0.071);
  for (let side of [-1, 1]) {
    ball(body, skin, side * 0.184, 0.81, -0.006, 0.064, 0.096, 0.06);
    ball(body, hair, side * 0.079, 0.856, 0.162, 0.028, 0.026, 0.024);
  }
  const arms = [];
  for (let side of [-1, 1]) {
    let arm = group(body, side * 0.228, 0.47, 0.024);
    arms.push(arm);
    rod(arm, shirt, v(0, 0, 0), v(side * 0.046, -0.17, 0.055), 0.105);
    rod(
      arm,
      skin,
      v(side * 0.046, -0.15, 0.055),
      v(side * 0.045, -0.31, 0.155),
      0.068,
    );
    rod(
      arm,
      skin,
      v(side * 0.045, -0.31, 0.15),
      v(side * 0.026, -0.28, 0.45),
      0.054,
    );
    ball(arm, skin, side * 0.026, -0.28, 0.45, 0.125, 0.098, 0.133);
  }
  person.visible = false;
  // Hands in the shopper's own field of view rest on the trolley handle.
  for (const side of [-1, 1]) {
    const x = side * 0.245;
    rod(rig, "#48684f", v(side * 0.34, 0.88, -0.39), v(x, 1.1, -0.065), 0.075);
    rod(rig, "#789378", v(x, 1.077, -0.092), v(x, 1.111, -0.048), 0.079);
    ball(rig, skin, x, 1.156, -0.006, 0.127, 0.1, 0.133, 0.18);
    for (let i = 0; i < 4; i++)
      ball(
        rig,
        skin,
        x + (i - 1.5) * 0.026,
        1.147,
        0.039,
        0.032,
        0.078,
        0.052,
        0.28,
      );
    ball(rig, skin, x - side * 0.055, 1.146, -0.026, 0.052, 0.065, 0.089, 0.28);
  }
  return { hips, legs, arms };
}
export function createTrolley(rig) {
  const green = "#355d49";
  const cart = group(rig, 0, 0, 0.43),
    wire = "#9da99f",
    rail = "#697c70";
  const wheels = [];
  for (const x of [-0.275, 0.275])
    for (const z of [-0.31, 0.32]) {
      let w = group(cart, x, 0.13, z);
      wheels.push(w);
      tube(w, "#47564e", 0, 0, 0, 0.185, 0.085, 0.185, 0, 0, pi / 2);
      tube(w, "#b7b8a7", 0, 0, 0, 0.091, 0.09, 0.091, 0, 0, pi / 2);
      rod(cart, rail, v(x, 0.15, z), v(x, 0.37, z), 0.025);
    }
  for (let side of [-1, 1]) {
    rod(
      cart,
      rail,
      v(side * 0.29, 0.27, 0.36),
      v(side * 0.29, 0.27, -0.35),
      0.026,
    );
    rod(
      cart,
      rail,
      v(side * 0.29, 0.27, 0.34),
      v(side * 0.32, 0.98, -0.39),
      0.032,
    );
    rod(
      cart,
      rail,
      v(side * 0.3, 0.65, -0.32),
      v(side * 0.33, 1.15, -0.42),
      0.025,
    );
  }
  function rim(y, w, depth) {
    const corners = [
      v(-w, y, -depth),
      v(w, y, -depth),
      v(w, y, depth),
      v(-w, y, depth),
    ];
    corners.forEach((a, i) => rod(cart, wire, a, corners[(i + 1) % 4], 0.016));
  }
  box(cart, "#a8b1a4", 0, 0.59, 0, 0.53, 0.035, 0.62);
  for (let j = 0; j < 5; j++)
    rim(0.6 + j * 0.092, 0.264 + j * 0.017, 0.31 + j * 0.019);
  for (let i = 0; i <= 8; i++) {
    const f = i / 4 - 1;
    for (let s of [-1, 1]) {
      rod(
        cart,
        wire,
        v(f * 0.264, 0.6, s * 0.31),
        v(f * 0.332, 0.974, s * 0.386),
        0.009,
      );
      rod(
        cart,
        wire,
        v(s * 0.264, 0.6, f * 0.31),
        v(s * 0.332, 0.974, f * 0.386),
        0.009,
      );
    }
  }
  rod(cart, green, v(-0.35, 1.15, -0.42), v(0.35, 1.15, -0.42), 0.043);
  return { cart, wheels };
}
