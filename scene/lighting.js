import {finishFloor} from "./surfaceFinish.js";
import * as T from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * Generates a procedural equirectangular supermarket environment map
 * when no external HDRI file is supplied, giving realistic IBL reflections on
 * polished porcelain floors, glass doors, chillers, and chrome trolleys.
 */
export function buildProceduralEnvMap(renderer) {
  const pmrem = new T.PMREMGenerator(renderer);


  const envScene = new T.Scene();
  envScene.background = new T.Color("#d4dfe4");

  // Realistic commercial overhead linear LED strips reflected in glossy surfaces
  const stripMat = new T.MeshBasicMaterial({ color: new T.Color(1.4, 1.46, 1.52) });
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
    new T.MeshBasicMaterial({ color: "#b7cad9", side: T.BackSide }),
  );
  envScene.add(sky);

  const ground = new T.Mesh(
    new T.PlaneGeometry(60, 60),
    new T.MeshBasicMaterial({ color: "#615f59" }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -4;
  envScene.add(ground);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envScene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});
  return rt;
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
    if(["Mat_PorcelainTile","Mat_ExteriorPavement"].includes(obj.material.name))finishFloor(obj,obj.material.name==="Mat_ExteriorPavement");
    // The exported canopy frame is a solid bevelled slab wrapped around the
    // glass. Keep its perimeter and let the existing pane show through.
    if(obj.name==="Entrance_Canopy_Frame"){
      const cutout=shader=>{
        shader.vertexShader="varying vec2 frameXZ;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n frameXZ=position.xz;");
        shader.fragmentShader="varying vec2 frameXZ;\n"+shader.fragmentShader.replace("#include <clipping_planes_fragment>","#include <clipping_planes_fragment>\n if(abs(frameXZ.x)<4.35 && abs(frameXZ.y+.05)<1.45)discard;");
      };
      obj.material=obj.material.clone();obj.material.onBeforeCompile=cutout;
      obj.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});obj.customDepthMaterial.onBeforeCompile=cutout;
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat.isMeshStandardMaterial && !mat.isMeshPhysicalMaterial) continue;
      const name = mat.name || "";

      if (name === "Mat_ArchitecturalGlass" || name === "Mat_DisplayGlass") {
        mat.transparent=true;mat.opacity=name==="Mat_ArchitecturalGlass"?.105:.16;
        mat.color.set("#aecacd");mat.roughness=.13;mat.metalness=.08;mat.envMapIntensity=.7;
        mat.depthWrite=false;obj.castShadow=false;
      } else if(name.startsWith("Mat_LED_")){
        mat.emissiveIntensity=name.includes("Warm")?1.8:1.45;
      } else if(name==="Mat_PorcelainTile" || name==="Mat_ExteriorPavement"){
        if(name==="Mat_PorcelainTile" && obj.geometry?.attributes?.uv1){
          if(bakedMaps?.floorAO){
            mat.aoMap=bakedMaps.floorAO;
            mat.aoMapIntensity=bakedMaps.aoMapIntensity ?? 0.75;
          }
          if(bakedMaps?.floorLightmap){
            mat.lightMap=bakedMaps.floorLightmap;
            mat.lightMapIntensity=bakedMaps.lightMapIntensity ?? 0.85;
          }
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
    
    for (const l of zoneLights) l.visible = false;
  } else if (tier === "medium") {
    renderer.setPixelRatio(Math.min(dpr, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    
    for (const l of zoneLights) l.visible = true;
    if (sun) {
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  } else if (tier === "ultra") {
    renderer.setPixelRatio(Math.min(dpr, 2.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    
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
    renderer.shadowMap.type = T.PCFShadowMap;
    
    for (const l of zoneLights) l.visible = true;
    if (sun) {
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  }
  return tier;
}

export async function loadBakedMaps(assets) {
  const manifest = await assets?.loadJSON?.("/assets/lightmaps/lightmap-manifest.json");
  const entry = manifest?.assets?.Floor_PorcelainTiles;
  if (!entry) return null;
  const loader = new T.TextureLoader();
  const loadTex = (url, colorSpace) =>
    new Promise((resolve) => {
      if (!url) return resolve(null);
      loader.load(
        url,
        (tex) => {
          tex.channel = entry.uvChannel ?? 1;
          tex.flipY = false;
          tex.colorSpace = colorSpace;
          resolve(tex);
        },
        undefined,
        () => resolve(null),
      );
    });
  const [floorAO, floorLightmap] = await Promise.all([
    loadTex(entry.aoMap, T.NoColorSpace),
    loadTex(entry.lightMap, T.SRGBColorSpace),
  ]);
  return {
    floorAO,
    floorLightmap,
    aoMapIntensity: entry.aoMapIntensity ?? 0.75,
    lightMapIntensity: entry.lightMapIntensity ?? 0.85,
  };
}

export async function setupCinematicLighting({ renderer, scene, assets, quality = "auto" }) {
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = T.SRGBColorSpace;

  let envTarget = null;
  let outdoorEnvTarget = null;
  const pmrem = new T.PMREMGenerator(renderer);
  if (assets?.manifest?.environment?.storeHdri?.url) {
    const hdr = await assets.tryLoadHDRI(assets.manifest.environment.storeHdri.url);
    if (hdr) {
      envTarget = pmrem.fromEquirectangular(hdr);
      hdr.dispose();
    }
  }
  if (assets?.manifest?.environment?.outdoorHdri?.url) {
    const outHdr = await assets.tryLoadHDRI(assets.manifest.environment.outdoorHdri.url);
    if (outHdr) {
      outdoorEnvTarget = pmrem.fromEquirectangular(outHdr);
      outHdr.dispose();
    }
  }
  pmrem.dispose();
  if (!envTarget) envTarget=buildProceduralEnvMap(renderer);
  scene.environment=envTarget.texture;
  scene.environmentIntensity=.48;

  const hemi = new T.HemisphereLight(0xe3efff, 0xaba598, .91);
  scene.add(hemi);

  const sun = new T.DirectionalLight(0xffedcf, 1.65);
  sun.position.set(-16, 24, 27);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -26,
    right: 26,
    top: 32,
    bottom: -32,
    near: 0.5,
    far: 90,
  });
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.0002;
  sun.shadow.radius = 2.5;
  scene.add(sun);

  // Load baked lightmaps & AO maps for static architecture (UV channel 1)
  const bakedMaps = await loadBakedMaps(assets);

  // Browser-optimized zone accent lights from /models/lighting-strategy.json
  // Reduced intensity when baked indirect lightmap is active to avoid double-lighting
  const zoneLights = [];
  const zoneScale = bakedMaps?.floorLightmap ? 0.35 : 0.64;
  const strat = await assets?.loadJSON?.("/models/lighting-strategy.json");
  if (strat?.dynamicLights) {
    for (const dl of strat.dynamicLights) {
      if (dl.type === "PointLight") {
        const pt = new T.PointLight(dl.color, dl.intensity * zoneScale, dl.distance, 2);
        pt.position.set(...dl.position);
        scene.add(pt);
        zoneLights.push(pt);
      }
    }
  }

  let selectedMode = quality;
  let activeTier=applyGraphicsQuality(renderer,sun,quality,{zoneLights,scene});

  let composer = null;
  let renderPass = null;
  let gtaoPass = null;
  let bloomPass = null;
  let smaaPass = null;
  let outputPass = null;
  let postFailed = false;
  let postFallbackReason = "";
  let slowFrames = 0;
  let lastRenderTime = performance.now();
  let avgFrameMs = 16.7;
  const sizeVec = new T.Vector2();

  function ensureComposer(cam) {
    if (composer || postFailed) return composer;
    try {
      renderer.getSize(sizeVec);
      const w = Math.max(1, sizeVec.x);
      const h = Math.max(1, sizeVec.y);
      const rt = new T.WebGLRenderTarget(w, h, {
        type: T.HalfFloatType,
        samples: renderer.capabilities.isWebGL2 ? 4 : 0,
      });
      composer = new EffectComposer(renderer, rt);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);

      renderPass = new RenderPass(scene, cam);
      composer.addPass(renderPass);

      gtaoPass = new GTAOPass(scene, cam, w, h);
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.blendIntensity = 0.42;
      gtaoPass.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.0, scale: 1.0, samples: 12 });
      composer.addPass(gtaoPass);

      bloomPass = new UnrealBloomPass(new T.Vector2(w, h), 0.15, 0.3, 1.08);
      composer.addPass(bloomPass);

      smaaPass = new SMAAPass(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
      smaaPass.enabled = activeTier === "ultra";
      composer.addPass(smaaPass);

      outputPass = new OutputPass();
      composer.addPass(outputPass);
      return composer;
    } catch (err) {
      postFailed = true;
      postFallbackReason = `EffectComposer init failed: ${err?.message || err}`;
      console.warn(postFallbackReason);
      composer = null;
      return null;
    }
  }

  function syncComposerQuality(tier) {
    if (!composer) return;
    const usePost = (tier === "high" || tier === "ultra") && !postFailed;
    if (gtaoPass) gtaoPass.enabled = usePost;
    if (bloomPass) {
      bloomPass.enabled = usePost;
      bloomPass.strength = tier === "ultra" ? 0.18 : 0.14;
    }
    if (smaaPass) smaaPass.enabled = tier === "ultra";
  }

  function getActivePostPasses() {
    if ((activeTier !== "high" && activeTier !== "ultra") || postFailed || !composer) {
      return ["DirectRender"];
    }
    const passes = ["RenderPass"];
    if (gtaoPass?.enabled) passes.push("GTAOPass");
    if (bloomPass?.enabled) passes.push("UnrealBloomPass");
    if (smaaPass?.enabled) passes.push("SMAAPass");
    if (outputPass) passes.push("OutputPass");
    return passes;
  }

  return {
    sun,
    hemi,
    zoneLights,
    get activeTier(){return activeTier},
    get selectedMode(){return selectedMode},
    setQuality(next){
      selectedMode = next;
      activeTier=applyGraphicsQuality(renderer,sun,next,{zoneLights,scene});
      slowFrames = 0;
      if (next === "high" || next === "ultra") {
        if (postFallbackReason.startsWith("AUTO")) {
          postFailed = false;
          postFallbackReason = "";
        }
      }
      if (composer) {
        composer.setPixelRatio(renderer.getPixelRatio());
        syncComposerQuality(activeTier);
      }
      return activeTier;
    },
    getDebugParams(){
      const activeLights = (hemi.visible ? 1 : 0) + (sun.visible ? 1 : 0) + zoneLights.filter((l) => l.visible).length;
      return {
        selectedMode,
        activeTier,
        exposure: renderer.toneMappingExposure,
        envIntensity: scene.environmentIntensity,
        ambientIntensity: hemi.intensity,
        shadows: renderer.shadowMap.enabled,
        shadowMapSize: sun?.shadow?.mapSize ? `${sun.shadow.mapSize.x}x${sun.shadow.mapSize.y}` : "off",
        activeLights,
        postPasses: getActivePostPasses(),
        postFallbackReason,
        frameMs: +avgFrameMs.toFixed(1),
        fps: Math.round(1000 / Math.max(1, avgFrameMs)),
      };
    },
    setDebugParams({ exposure, envIntensity, ambientIntensity, shadows } = {}){
      if (typeof exposure === "number") renderer.toneMappingExposure = exposure;
      if (typeof envIntensity === "number") scene.environmentIntensity = envIntensity;
      if (typeof ambientIntensity === "number") hemi.intensity = ambientIntensity;
      if (typeof shadows === "boolean") renderer.shadowMap.enabled = shadows;
    },
    resize(w, h){
      if (!composer || !w || !h) return;
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    },
    render(sc,cam){
      const now = performance.now();
      const frameMs = now - lastRenderTime;
      lastRenderTime = now;
      if (frameMs > 0 && frameMs < 500) {
        avgFrameMs = avgFrameMs * 0.9 + frameMs * 0.1;
      }

      const usePost = (activeTier === "high" || activeTier === "ultra") && !postFailed;
      if (usePost && selectedMode === "auto") {
        if (frameMs > 55 && frameMs < 500) {
          slowFrames++;
          if (slowFrames > 60) {
            postFailed = true;
            postFallbackReason = `AUTO fallback: frame time ${frameMs.toFixed(0)}ms > 55ms`;
            console.warn(postFallbackReason);
          }
        } else {
          slowFrames = Math.max(0, slowFrames - 1);
        }
      }

      if (usePost && !postFailed) {
        const comp = ensureComposer(cam);
        if (comp) {
          if (renderPass) renderPass.camera = cam;
          if (gtaoPass) gtaoPass.camera = cam;
          syncComposerQuality(activeTier);
          comp.render();
          return;
        }
      }
      renderer.render(sc,cam);
    },
    dispose(){composer?.dispose();envTarget.dispose();outdoorEnvTarget?.dispose();bakedMaps?.floorAO?.dispose();bakedMaps?.floorLightmap?.dispose();},
  };
}
