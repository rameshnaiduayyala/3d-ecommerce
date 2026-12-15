import * as T from "three";
const v = (x, y, z) => new T.Vector3(x, y, z),
  pi = Math.PI;
const geo = {
  box: new T.BoxGeometry(1, 1, 1),
  ball: new T.SphereGeometry(0.5, 14, 10),
  tube: new T.CylinderGeometry(0.5, 0.5, 1, 16),
  cone: new T.ConeGeometry(0.5, 1, 12),
};
const clay = new T.MeshStandardMaterial({ roughness: 0.62, metalness: 0.04, envMapIntensity: 0.9 });
// Grain follows the fixtures, speckled terrazzo finish follows floor tiles,
// and subtle contact AO darkens lower shelf/floor seams.
clay.onBeforeCompile = (shader) => {
  shader.vertexShader =
    "varying vec3 fixturePoint;\n" +
    shader.vertexShader.replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nfixturePoint=(instanceMatrix * vec4(transformed,1.0)).xyz;",
    );
  shader.fragmentShader =
    "varying vec3 fixturePoint;\n" +
    shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
 float grain=sin(fixturePoint.y*613.0+sin(fixturePoint.x*5.8+fixturePoint.z*8.0)*2.8);
 float timber=step(diffuseColor.g*1.22,diffuseColor.r)*step(diffuseColor.b*1.65,diffuseColor.g);
 float fleck=fract(sin(dot(floor(fixturePoint.xz*150.0),vec2(12.9898,78.233)))*43758.545);
 diffuseColor.rgb*=1.0+grain*.054*timber;
 if(fixturePoint.y<.001 && fixturePoint.y>-.09)diffuseColor.rgb*=.94+.065*fleck;
 float ao=smoothstep(-0.02,0.22,fixturePoint.y);
 diffuseColor.rgb*=mix(0.88,1.0,ao);
 `,
    )
    .replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
 if(fixturePoint.y<.001 && fixturePoint.y>-.09)roughnessFactor=0.22;
 `,
    );
};
const colors = new Map();
function material(c) {
  if (!colors.has(c))
    colors.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.7 }));
  return colors.get(c);
}
function shape(p, g, c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
  const m = new T.Mesh(geo[g], material(c));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.rotation.set(rx, ry, rz);
  m.castShadow = m.receiveShadow = true;
  p.add(m);
  return m;
}
const box = (p, ...a) => shape(p, "box", ...a),
  ball = (p, ...a) => shape(p, "ball", ...a),
  tube = (p, ...a) => shape(p, "tube", ...a);
function rod(p, c, a, b, r) {
  const d = b.clone().sub(a),
    m = tube(
      p,
      c,
      ...a.clone().add(b).multiplyScalar(0.5).toArray(),
      r * 2,
      d.length(),
      r * 2,
    );
  m.quaternion.setFromUnitVectors(v(0, 1, 0), d.normalize());
  return m;
}
function group(p, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  p.add(g);
  g.position.set(x, y, z);
  return g;
}
const printedFaces = new Map(),
  faceGeometry = new T.PlaneGeometry(1, 1);
function printedPackage(g, product) {
  const { name: word, unit: weight } = product,
    sub = product.model === "can" ? "CANNED GOODS" : "MARKET PANTRY",
    color = product.color || "#b97542",
    paper = product.color || "#ead3a2",
    ink = "#263e31",
    can = product.model === "can",
    id = JSON.stringify([word, weight, color, can]);
  if (can) {
    tube(g, color, 0, 0.194, 0, 0.24, 0.388, 0.24);
    tube(g, "#b9b8a4", 0, 0.39, 0, 0.248, 0.016, 0.248);
    tube(g, "#afaf9d", 0, 0.009, 0, 0.249, 0.018, 0.249);
  } else box(g, color, 0, 0.207, 0, 0.276, 0.412, 0.219);
  if (!printedFaces.has(id)) {
    const c = document.createElement("canvas");
    c.width = 192;
    c.height = 288;
    const ctx = c.getContext("2d");
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 192, 288);
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.font = "bold 11px Arial";
    ctx.fillText("M A R K E T   L A N E", 96, 25);
    ctx.lineWidth = 2;
    ctx.strokeStyle = ink;
    ctx.strokeRect(9, 9, 174, 270);
    ctx.font = "bold 36px Georgia";
    ctx.fillText(word, 96, 82, 160);
    ctx.font = "bold 12px Arial";
    ctx.fillText(sub, 96, 104);
    ctx.save();
    ctx.translate(96, 176);
    ctx.rotate(-0.3);
    for (let j = -2; j < 3; j++) {
      ctx.beginPath();
      ctx.ellipse(j * 14, Math.abs(j) * 5, 8, 30, 0.42, 0, 7);
      ctx.fill();
    }
    ctx.restore();
    ctx.font = "bold 14px Arial";
    ctx.fillText(weight, 96, 253);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    printedFaces.set(
      id,
      new T.MeshStandardMaterial({ map: tex, roughness: 0.82 }),
    );
  }
  const face = new T.Mesh(faceGeometry, printedFaces.get(id));
  face.position.set(0, can ? 0.195 : 0.207, can ? 0.122 : 0.111);
  face.scale.set(can ? 0.17 : 0.27, can ? 0.31 : 0.4, 1);
  g.add(face);
}
function stock(p, product, x, y, z, s = 1) {
  const id = product.model;
  const g = group(p, x, y, z);
  g.scale.setScalar(s);
  g.userData.stockId = product.id;
  if (!["tomato", "orange", "roll", "bread", "milk", "yogurt", "tub", "bottle", "bag"].includes(id))
    printedPackage(g, product);
  else if (id === "bottle") {
    const col = product.color || "#3a788b";
    tube(g, col, 0, 0.16, 0, 0.17, 0.32, 0.17);
    tube(g, col, 0, 0.36, 0, 0.08, 0.1, 0.08);
    tube(g, "#f2efe4", 0, 0.43, 0, 0.086, 0.04, 0.086);
    tube(g, "#fff8e8", 0, 0.17, 0, 0.174, 0.14, 0.174);
  } else if (id === "bag") {
    const col = product.color || "#c95b3c";
    box(g, col, 0, 0.21, 0, 0.28, 0.4, 0.11);
    box(g, "#f5ecd7", 0, 0.22, 0.058, 0.22, 0.22, 0.008);
    box(g, col, 0, 0.42, 0, 0.29, 0.025, 0.03);
  } else if (id === "tomato" || id === "orange") {
    const tom = id === "tomato";
    ball(
      g,
      product.color || (tom ? "#ce4026" : "#f19a2e"),
      0,
      0.13,
      0,
      0.31,
      0.27,
      0.3,
    );
    for (let i = 0; i < 3; i++)
      ball(g, "#4d7134", 0, 0.263, 0, 0.13, 0.025, 0.048, 0, (i * pi) / 3, 0);
    rod(g, "#496437", v(0, 0.26, 0), v(0.016, 0.305, 0), 0.012);
  } else if (id === "bread" || id === "roll") {
    const loaf = id === "bread";
    ball(
      g,
      loaf ? "#ae612d" : "#d29041",
      0,
      0.135,
      0,
      loaf ? 0.54 : 0.33,
      0.28,
      0.31,
    );
    ball(g, "#daa056", 0, 0.17, 0, loaf ? 0.51 : 0.31, 0.23, 0.295);
    for (let i = -1; i < 2; i++)
      ball(
        g,
        "#f4ce88",
        i * (loaf ? 0.122 : 0.07),
        0.272 - Math.abs(i) * 0.016,
        0,
        0.032,
        0.024,
        0.147,
        0,
        -0.36,
        0,
      );
  } else if (id === "milk") {
    box(g, "#f8efdc", 0, 0.24, 0, 0.25, 0.48, 0.23);
    box(g, "#74a0a9", 0, 0.16, 0, 0.254, 0.16, 0.234);
    box(g, "#e7e3ca", 0, 0.51, 0, 0.25, 0.105, 0.18);
    box(g, "#598694", 0, 0.577, 0, 0.25, 0.044, 0.05);
    ball(g, "#fff8dc", 0, 0.3, 0.119, 0.11, 0.1, 0.014);
  } else {
    tube(g, "#e7e7cf", 0, 0.13, 0, 0.3, 0.26, 0.3);
    tube(g, "#92ae72", 0, 0.13, 0, 0.305, 0.12, 0.305);
    tube(g, "#eaead7", 0, 0.275, 0, 0.34, 0.035, 0.34);
  }
  return g;
}
function label(
  p,
  txt,
  x,
  y,
  z,
  w,
  h,
  bg = "#2d5744",
  fg = "#fff5db",
  angle = 0,
) {
  const cv = document.createElement("canvas");
  cv.width = 768;
  cv.height = 128;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 768, 128);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 77px Arial";
  ctx.fillText(txt, 384, 69, 720);
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  const m = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide }),
  );
  p.add(m);
  m.position.set(x, y, z);
  m.rotation.y = angle;
  return m;
}
function batch(root) {
  root.updateMatrixWorld(true);
  const batches = new Map(),
    remove = [];
  root.traverse((o) => {
    if (
      !o.isMesh ||
      (!Object.values(geo).includes(o.geometry) && o.geometry !== faceGeometry)
    )
      return;
    const key = o.geometry === faceGeometry ? o.material : o.geometry;
    const a = batches.get(key) || [];
    a.push([o.matrixWorld.clone(), o.material.color, o.parent]);
    batches.set(key, a);
    remove.push(o);
  });
  remove.forEach((o) => o.removeFromParent());
  for (const [key, instances] of batches) {
    const geometry = key.isMaterial ? faceGeometry : key;
    const m = new T.InstancedMesh(
      geometry,
      key.isMaterial ? key : clay,
      instances.length,
    );
    instances.forEach(([mat, c, parent], i) => {
      m.setMatrixAt(i, mat);
      m.setColorAt(i, c);
      if (parent.userData.stockId)
        (parent.userData.instances ??= []).push({ m, i });
    });
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
}
function lights(scene) {
  scene.add(new T.HemisphereLight(0xfffbec, 0xbac5ae, 2));
  const sun = new T.DirectionalLight(0xffe7bf, 2.6);
  sun.position.set(-6, 13, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -12,
    right: 12,
    top: 12,
    bottom: -12,
    near: 0.1,
    far: 50,
  });
  sun.shadow.normalBias = 0.025;
  sun.shadow.bias = -0.00025;
  sun.shadow.radius = 3;
  scene.add(sun);
  const fill = new T.DirectionalLight(0xe4f1ff, 0.85);
  fill.position.set(4, 6, -5);
  scene.add(fill);
}

export { v, pi, geo, box, ball, tube, rod, group, stock, label, batch, lights };
