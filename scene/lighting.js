import * as T from "three";

/**
 * Generates a procedural equirectangular studio/supermarket environment map
 * when no external HDRI file is supplied, giving realistic IBL reflections on
 * polished floors, glass doors, chillers, and chrome trolleys.
 */
export function buildProceduralEnvMap(renderer) {
  const pmrem = new T.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new T.Scene();
  envScene.background = new T.Color("#cfdbe0");

  // Warm overhead linear LED strips reflected in glossy surfaces
  const stripMat = new T.MeshBasicMaterial({ color: new T.Color(2.4, 2.32, 2.15) });
  for (let z = -10; z <= 10; z += 4) {
    for (let x = -6; x <= 6; x += 6) {
      const strip = new T.Mesh(new T.PlaneGeometry(3.2, 0.35), stripMat);
      strip.position.set(x, 6, z);
      strip.rotation.x = Math.PI / 2;
      envScene.add(strip);
    }
  }
  // Daylight sky dome tint + warm ground bounce
  const sky = new T.Mesh(
    new T.SphereGeometry(20, 16, 12),
    new T.MeshBasicMaterial({ color: "#dfeaf0", side: T.BackSide }),
  );
  envScene.add(sky);

  const ground = new T.Mesh(
    new T.PlaneGeometry(40, 40),
    new T.MeshBasicMaterial({ color: "#b6ab96" }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -4;
  envScene.add(ground);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

export function detectDefaultQuality() {
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
  if (coarse || cores <= 4) return "medium";
  return "high";
}

export function applyGraphicsQuality(renderer, sun, quality = "auto") {
  const tier = quality === "auto" ? detectDefaultQuality() : quality;
  const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;

  if (tier === "low") {
    renderer.setPixelRatio(Math.min(dpr, 1));
    renderer.shadowMap.enabled = false;
  } else if (tier === "medium") {
    renderer.setPixelRatio(Math.min(dpr, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    if (sun) {
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  } else {
    renderer.setPixelRatio(Math.min(dpr, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    if (sun) {
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  }
  return tier;
}

export async function setupCinematicLighting({ renderer, scene, assets, quality = "auto" }) {
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = T.SRGBColorSpace;

  // Try external HDRI from manifest first, fall back to procedural PMREM
  let envTex = null;
  if (assets?.manifest?.environment?.storeHdri?.url) {
    const hdr = await assets.tryLoadHDRI(assets.manifest.environment.storeHdri.url);
    if (hdr) {
      const pmrem = new T.PMREMGenerator(renderer);
      envTex = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose();
      pmrem.dispose();
    }
  }
  if (!envTex) envTex = buildProceduralEnvMap(renderer);
  scene.environment = envTex;
  scene.environmentIntensity = 0.72;

  const hemi = new T.HemisphereLight(0xfff9ee, 0x9aa694, 1.15);
  scene.add(hemi);

  const sun = new T.DirectionalLight(0xfff0d6, 2.0);
  sun.position.set(15, 22, 35);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -26,
    right: 26,
    top: 32,
    bottom: -32,
    near: 0.5,
    far: 85,
  });
  sun.shadow.normalBias = 0.025;
  sun.shadow.bias = -0.0002;
  sun.shadow.radius = 2.5;
  scene.add(sun);

  // Browser-optimized zone accent lights from /models/lighting-strategy.json
  const strat = await assets?.loadJSON?.("/models/lighting-strategy.json");
  if (strat?.dynamicLights) {
    for (const dl of strat.dynamicLights) {
      if (dl.type === "PointLight") {
        const pt = new T.PointLight(dl.color, dl.intensity, dl.distance, dl.decay);
        pt.position.set(...dl.position);
        scene.add(pt);
      }
    }
  }

  // Cool sky fill from storefront glazing
  const fill = new T.DirectionalLight(0xdbeeff, 0.75);
  fill.position.set(6, 7, 10);
  scene.add(fill);

  // Subtle interior overhead ambient fill
  const interiorFill = new T.DirectionalLight(0xfff5e4, 0.55);
  interiorFill.position.set(0, 8, -10);
  scene.add(interiorFill);

  const activeTier = applyGraphicsQuality(renderer, sun, quality);

  return {
    sun,
    activeTier,
    setQuality: (next) => applyGraphicsQuality(renderer, sun, next),
    dispose: () => {
      envTex?.dispose();
    },
  };
}
