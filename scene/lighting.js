import * as T from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * Generates a procedural equirectangular supermarket environment map
 * when no external HDRI file is supplied, giving realistic IBL reflections on
 * polished porcelain floors, glass doors, chillers, and chrome trolleys.
 */
export function buildProceduralEnvMap(renderer) {
  const pmrem = new T.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new T.Scene();
  envScene.background = new T.Color("#d4dfe4");

  // Realistic commercial overhead linear LED strips reflected in glossy surfaces
  const stripMat = new T.MeshBasicMaterial({ color: new T.Color(2.1, 2.15, 2.2) });
  for (let z = -20; z <= 20; z += 8) {
    for (let x = -13; x <= 13; x += 6.5) {
      const strip = new T.Mesh(new T.PlaneGeometry(0.35, 4.2), stripMat);
      strip.position.set(x, 6, z);
      strip.rotation.x = Math.PI / 2;
      envScene.add(strip);
    }
  }

  const sky = new T.Mesh(
    new T.SphereGeometry(28, 16, 12),
    new T.MeshBasicMaterial({ color: "#e6eef2", side: T.BackSide }),
  );
  envScene.add(sky);

  const ground = new T.Mesh(
    new T.PlaneGeometry(60, 60),
    new T.MeshBasicMaterial({ color: "#b8b4aa" }),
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

/**
 * Refines PBR material properties on imported Blender GLBs for realistic
 * commercial supermarket appearance (glass, polished floor, metal, plastic, wood).
 */
export function tuneSupermarketMaterials(root, bakedMaps = null) {
  if (!root) return;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat.isMeshStandardMaterial && !mat.isMeshPhysicalMaterial) continue;
      const name = mat.name || "";

      if (name.includes("Glass") || obj.name.includes("Glass")) {
        mat.transparent = true;
        mat.opacity = 0.28;
        mat.roughness = 0.04;
        mat.metalness = 0.05;
        mat.envMapIntensity = 1.35;
        mat.depthWrite = false;
      } else if (name.includes("PorcelainTile")) {
        mat.roughness = 0.11;
        mat.metalness = 0.04;
        mat.envMapIntensity = 1.15;
        if (bakedMaps?.floorAO) {
          mat.aoMap = bakedMaps.floorAO;
          mat.aoMapIntensity = 0.65;
        }
      } else if (name.includes("Brushed") || name.includes("Aluminum") || name.includes("Steel") || name.includes("Metal")) {
        mat.envMapIntensity = 1.1;
      } else if (name.includes("Wood") || name.includes("Pine")) {
        mat.envMapIntensity = 0.75;
      } else {
        mat.envMapIntensity = 0.85;
      }
      mat.needsUpdate = true;
    }
  });
}

export function applyGraphicsQuality(renderer, sun, quality = "auto", extras = {}) {
  const tier = quality === "auto" ? detectDefaultQuality() : quality;
  const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;
  const { zoneLights = [], scene } = extras;

  if (tier === "low") {
    renderer.setPixelRatio(Math.min(dpr, 1));
    renderer.shadowMap.enabled = false;
    if (scene) scene.environmentIntensity = 0.5;
    for (const l of zoneLights) l.visible = false;
  } else if (tier === "medium") {
    renderer.setPixelRatio(Math.min(dpr, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    if (scene) scene.environmentIntensity = 0.65;
    for (const l of zoneLights) l.visible = true;
    if (sun) {
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  } else if (tier === "ultra") {
    renderer.setPixelRatio(Math.min(dpr, 2.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    if (scene) scene.environmentIntensity = 0.85;
    for (const l of zoneLights) l.visible = true;
    if (sun) {
      const maxTex = Math.min(4096, renderer.capabilities?.maxTextureSize || 2048);
      sun.shadow.mapSize.set(maxTex, maxTex);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  } else {
    // high
    renderer.setPixelRatio(Math.min(dpr, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    if (scene) scene.environmentIntensity = 0.75;
    for (const l of zoneLights) l.visible = true;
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
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = T.SRGBColorSpace;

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

  const hemi = new T.HemisphereLight(0xf6f9ff, 0x7e827d, 1.05);
  scene.add(hemi);

  const sun = new T.DirectionalLight(0xfff5e6, 1.85);
  sun.position.set(15, 24, 34);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -26,
    right: 26,
    top: 32,
    bottom: -32,
    near: 0.5,
    far: 90,
  });
  sun.shadow.normalBias = 0.025;
  sun.shadow.bias = -0.0002;
  sun.shadow.radius = 2.5;
  scene.add(sun);

  // Browser-optimized zone accent lights from /models/lighting-strategy.json
  const zoneLights = [];
  const strat = await assets?.loadJSON?.("/models/lighting-strategy.json");
  if (strat?.dynamicLights) {
    for (const dl of strat.dynamicLights) {
      if (dl.type === "PointLight") {
        const pt = new T.PointLight(dl.color, dl.intensity, dl.distance, dl.decay);
        pt.position.set(...dl.position);
        scene.add(pt);
        zoneLights.push(pt);
      }
    }
  }

  // Subtle interior fill
  const fill = new T.DirectionalLight(0xeef5ff, 0.55);
  fill.position.set(-10, 12, -12);
  scene.add(fill);

  // Subtle selective bloom composer (active only on High and Ultra desktop tiers)
  let composer = null;
  let bloomPass = null;
  let renderPass = null;
  let activeTier = applyGraphicsQuality(renderer, sun, quality, { zoneLights, scene });

  function ensureComposer(cam) {
    if (composer) return;
    const size = renderer.getSize(new T.Vector2());
    composer = new EffectComposer(renderer);
    renderPass = new RenderPass(scene, cam);
    bloomPass = new UnrealBloomPass(new T.Vector2(size.x, size.y), 0.16, 0.35, 0.94);
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
  }

  return {
    sun,
    get activeTier() {
      return activeTier;
    },
    setQuality: (next) => {
      activeTier = applyGraphicsQuality(renderer, sun, next, { zoneLights, scene });
      return activeTier;
    },
    resize: (w, h) => {
      if (composer && w > 0 && h > 0) {
        composer.setSize(w, h);
        bloomPass?.setSize(w, h);
      }
    },
    render: (sc, cam) => {
      const useBloom = activeTier === "high" || activeTier === "ultra";
      if (useBloom) {
        ensureComposer(cam);
        if (renderPass) renderPass.camera = cam;
        composer.render();
      } else {
        renderer.render(sc, cam);
      }
    },
    dispose: () => {
      composer?.dispose();
      envTex?.dispose();
    },
  };
}
