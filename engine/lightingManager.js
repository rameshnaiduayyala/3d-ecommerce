import { finishFloor } from "./surfaceFinish.js";
import { createAdaptiveQualityController } from "./adaptiveQuality.js";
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
  return "balanced";
}

let _extAsphaltTex = null;
let _extConcreteTex = null;
let _wallNormalTex = null;
let _wallRoughTex = null;
let _ceilingPbr = null;
let _powderPbr = null;

function getWallNormalTex() {
  if (typeof document === "undefined" || !document.createElement) return null;
  if (_wallNormalTex) return _wallNormalTex;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(256, 256);
  let seed = 2049;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 256 * 256 * 4; i += 4) {
    img.data[i] = 128 + (rnd() - 0.5) * 16;
    img.data[i + 1] = 128 + (rnd() - 0.5) * 16;
    img.data[i + 2] = 255;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.NoColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(8, 5);
  tex.needsUpdate = true;
  _wallNormalTex = tex;
  return tex;
}

function getWallRoughTex() {
  if (typeof document === "undefined" || !document.createElement) return null;
  if (_wallRoughTex) return _wallRoughTex;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(256, 256);
  let seed = 3191;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const patch = Math.sin(x * 0.049) * Math.cos(y * 0.049) * 10;
      const v = Math.max(165, Math.min(228, Math.round(196 + patch + (rnd() - 0.5) * 18)));
      img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.NoColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(6, 4);
  tex.needsUpdate = true;
  _wallRoughTex = tex;
  return tex;
}

function getCeilingTilePbrMaps() {
  if (typeof document === "undefined" || !document.createElement) return null;
  if (_ceilingPbr) return _ceilingPbr;
  const S = 256;
  const cAlb = document.createElement("canvas");
  const cNrm = document.createElement("canvas");
  const cRgh = document.createElement("canvas");
  cAlb.width = cAlb.height = cNrm.width = cNrm.height = cRgh.width = cRgh.height = S;
  const ctxA = cAlb.getContext("2d");
  const ctxN = cNrm.getContext("2d");
  const ctxR = cRgh.getContext("2d");
  if (!ctxA || !ctxN || !ctxR) return null;
  const pA = ctxA.createImageData(S, S);
  const pN = ctxN.createImageData(S, S);
  const pR = ctxR.createImageData(S, S);
  let seed = 4099;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const border = x < 4 || y < 4 || x > S - 5 || y > S - 5;
      const pinhole = !border && ((x * 7 + y * 13) % 29 === 0) && rnd() > 0.35;
      const noise = (rnd() - 0.5) * 10;
      const a = border ? 182 : pinhole ? 158 : 210 + noise;
      pA.data[i] = a;
      pA.data[i + 1] = a + 2;
      pA.data[i + 2] = a + 4;
      pA.data[i + 3] = 255;

      let nx = 128 + noise * 1.4;
      let ny = 128 + (rnd() - 0.5) * 14;
      if (x === 4) nx = 160;
      else if (x === S - 5) nx = 96;
      if (y === 4) ny = 160;
      else if (y === S - 5) ny = 96;
      pN.data[i] = nx;
      pN.data[i + 1] = ny;
      pN.data[i + 2] = 255;
      pN.data[i + 3] = 255;

      const r = border ? 168 : pinhole ? 235 : Math.min(238, Math.max(195, 216 + noise));
      pR.data[i] = pR.data[i + 1] = pR.data[i + 2] = r;
      pR.data[i + 3] = 255;
    }
  }
  ctxA.putImageData(pA, 0, 0);
  ctxN.putImageData(pN, 0, 0);
  ctxR.putImageData(pR, 0, 0);
  const map = new T.CanvasTexture(cAlb);
  map.colorSpace = T.SRGBColorSpace;
  const normalMap = new T.CanvasTexture(cNrm);
  normalMap.colorSpace = T.NoColorSpace;
  const roughnessMap = new T.CanvasTexture(cRgh);
  roughnessMap.colorSpace = T.NoColorSpace;
  for (const t of [map, normalMap, roughnessMap]) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(16, 16);
    t.needsUpdate = true;
  }
  _ceilingPbr = { map, normalMap, roughnessMap };
  return _ceilingPbr;
}

function getPowderCoatPbrMaps() {
  if (typeof document === "undefined" || !document.createElement) return null;
  if (_powderPbr) return _powderPbr;
  const S = 256;
  const cNrm = document.createElement("canvas");
  const cRgh = document.createElement("canvas");
  cNrm.width = cNrm.height = cRgh.width = cRgh.height = S;
  const ctxN = cNrm.getContext("2d");
  const ctxR = cRgh.getContext("2d");
  if (!ctxN || !ctxR) return null;
  const pN = ctxN.createImageData(S, S);
  const pR = ctxR.createImageData(S, S);
  let seed = 8821;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < S * S * 4; i += 4) {
    const n1 = rnd() - 0.5;
    const n2 = rnd() - 0.5;
    pN.data[i] = Math.round(128 + n1 * 18);
    pN.data[i + 1] = Math.round(128 + n2 * 18);
    pN.data[i + 2] = 255;
    pN.data[i + 3] = 255;
    const r = Math.max(92, Math.min(136, Math.round(114 + n1 * 22)));
    pR.data[i] = pR.data[i + 1] = pR.data[i + 2] = r;
    pR.data[i + 3] = 255;
  }
  ctxN.putImageData(pN, 0, 0);
  ctxR.putImageData(pR, 0, 0);
  const normalMap = new T.CanvasTexture(cNrm);
  normalMap.colorSpace = T.NoColorSpace;
  const roughnessMap = new T.CanvasTexture(cRgh);
  roughnessMap.colorSpace = T.NoColorSpace;
  for (const t of [normalMap, roughnessMap]) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(3, 3);
    t.needsUpdate = true;
  }
  _powderPbr = { normalMap, roughnessMap };
  return _powderPbr;
}
function getExtNoiseTex(kind) {
  if (typeof document === "undefined" || !document.createElement) return null;
  if (kind === "asphalt" && _extAsphaltTex) return _extAsphaltTex;
  if (kind === "concrete" && _extConcreteTex) return _extConcreteTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(128, 128);
  let seed = kind === "asphalt" ? 1337 : 7331;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const base = kind === "asphalt" ? 48 : 158;
  const spread = kind === "asphalt" ? 18 : 20;
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const idx = (y * 128 + x) * 4;
      const seam = kind === "concrete" && (x % 64 < 2 || y % 64 < 2) ? -14 : 0;
      const v = Math.max(0, Math.min(255, base + (rnd() - 0.5) * spread + seam));
      img.data[idx] = v;
      img.data[idx + 1] = v + (kind === "concrete" ? 1 : 0);
      img.data[idx + 2] = v + (kind === "asphalt" ? 4 : -2);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(kind === "asphalt" ? 10 : 8, kind === "asphalt" ? 6 : 4);
  tex.needsUpdate = true;
  if (kind === "asphalt") _extAsphaltTex = tex;
  else _extConcreteTex = tex;
  return tex;
}

/**
 * Refines PBR material properties on imported Blender GLBs for realistic
 * commercial supermarket appearance (glass, polished floor, metal, plastic, wood).
 */
export function tuneSupermarketMaterials(root, bakedMaps = null) {
  if (!root) return;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    if(["Mat_PorcelainTile","Mat_CommercialFloor","Mat_ExteriorPavement"].includes(obj.material.name))finishFloor(obj,obj.material.name==="Mat_ExteriorPavement");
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
        mat.transparent=true;mat.opacity=name==="Mat_ArchitecturalGlass"?.14:.17;
        mat.color.set("#9ec4d4");mat.roughness=.08;mat.metalness=.10;mat.envMapIntensity=1.15;
        mat.depthWrite=false;obj.castShadow=false;
      } else if(name.startsWith("Mat_LED_") || name === "Mat_LinearLED"){
        mat.emissive?.set?.("#f6f8fc");
        mat.emissiveIntensity=name.includes("Warm")?1.8:1.85;
      } else if(name === "Ext_Asphalt" || name === "Ext_FootpathConcrete" || name === "Ext_EntrancePlaza" || name === "Ext_CurbStone"){
        const isAsphalt = name === "Ext_Asphalt";
        const tex = getExtNoiseTex(isAsphalt ? "asphalt" : "concrete");
        if (tex && !mat.map) {
          if (obj.geometry?.attributes?.position && !obj.geometry.attributes.uv) {
            const pos = obj.geometry.attributes.position;
            const uv = new Float32Array(pos.count * 2);
            for (let i = 0; i < pos.count; i++) {
              uv[i * 2] = pos.getX(i) / 3.0;
              uv[i * 2 + 1] = pos.getZ(i) / 3.0;
            }
            obj.geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
          }
          mat.map = tex;
          mat.color.set(name === "Ext_EntrancePlaza" ? "#e8e2d6" : name === "Ext_CurbStone" ? "#b8bcc2" : "#ffffff");
        }
        mat.roughness = isAsphalt ? 0.90 : 0.84;
        mat.metalness = 0.02;
        mat.envMapIntensity = 0.22;
        mat.needsUpdate = true;
      } else if(name.includes("Wall") || name.includes("Ceiling") || name.includes("Acoustic") || name.includes("Plaster")){
        const isCeiling = name.includes("Ceiling") || name.includes("Acoustic");
        mat.envMapIntensity = isCeiling ? 0.24 : 0.30;
        if (isCeiling) {
          const cp = getCeilingTilePbrMaps();
          if (cp) {
            if (!mat.map && name === "Mat_AcousticTile") {
              mat.map = cp.map;
              mat.color.set("#e2e5ea");
            } else {
              mat.color.multiplyScalar(Math.min(1.0, 0.84 / Math.max(0.01, mat.color.r, mat.color.g, mat.color.b)));
            }
            if (!mat.normalMap) {
              mat.normalMap = cp.normalMap;
              mat.normalScale?.set?.(0.24, 0.24);
            }
            if (!mat.roughnessMap) {
              mat.roughnessMap = cp.roughnessMap;
              mat.roughness = 1.0;
            }
          }
        } else {
          mat.roughness = 1.0;
          const nTex = getWallNormalTex();
          const rTex = getWallRoughTex();
          if (nTex && !mat.normalMap) {
            mat.normalMap = nTex;
            mat.normalScale?.set?.(0.20, 0.20);
          }
          if (rTex && !mat.roughnessMap) mat.roughnessMap = rTex;
          if (name === "Mat_InteriorWall") {
            mat.color.set("#d8dce0");
          }
        }
        if (obj.geometry?.attributes?.uv1) {
          if (bakedMaps?.archAO) {
            mat.aoMap = bakedMaps.archAO;
            mat.aoMapIntensity = bakedMaps.archAoMapIntensity ?? 0.68;
          }
          if (bakedMaps?.archLightmap) {
            mat.lightMap = bakedMaps.archLightmap;
            mat.lightMapIntensity = bakedMaps.archLightMapIntensity ?? 0.85;
          }
        }
      } else if(name.endsWith("HeaderAcrylicSign")){
        mat.envMapIntensity = 0.72;
      } else if(name.startsWith("Feat_") || name.startsWith("Trend_") || name.startsWith("Best_")){
        const isBareMetal = name.includes("Support") || name.includes("Bracket") || name.includes("Gold");
        mat.envMapIntensity = isBareMetal ? 0.86 : 0.42;
        if (!mat.userData._rackAoApplied) {
          mat.userData._rackAoApplied = true;
          mat.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader
              .replace("#include <common>", "#include <common>\nvarying vec3 vRackLocalPos;\nvarying vec3 vRackLocalNorm;")
              .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRackLocalPos = position;\nvRackLocalNorm = normal;");
            shader.fragmentShader = shader.fragmentShader
              .replace("#include <common>", "#include <common>\nvarying vec3 vRackLocalPos;\nvarying vec3 vRackLocalNorm;")
              .replace(
                "#include <dithering_fragment>",
                `float undersideAo = vRackLocalNorm.y < -0.5 ? 0.90 : 1.0;
                float baseAo = mix(0.92, 1.0, smoothstep(0.0, 0.22, vRackLocalPos.y));
                gl_FragColor.rgb *= undersideAo * baseAo;
                #include <dithering_fragment>`,
              );
          };
          mat.customProgramCacheKey = () => "MarketLane_PromoRackAO_v1";
        }
      } else if(name.startsWith("Gondola_") || name.startsWith("Wall_") || name.startsWith("Rack_")){
        const pc = getPowderCoatPbrMaps();
        if (pc) {
          if (!mat.normalMap) {
            mat.normalMap = pc.normalMap;
            mat.normalScale?.set?.(0.22, 0.22);
          }
          if (!mat.roughnessMap) {
            mat.roughnessMap = pc.roughnessMap;
            mat.roughness = 1.0;
          }
        }
        // Prevent pure white blowouts on commercial racks
        const peakCol = Math.max(mat.color.r, mat.color.g, mat.color.b);
        if (peakCol > 0.78) mat.color.multiplyScalar(0.78 / peakCol);
        mat.envMapIntensity = 0.44;
        if (!mat.userData._rackAoApplied) {
          mat.userData._rackAoApplied = true;
          mat.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader
              .replace("#include <common>", "#include <common>\nvarying vec3 vRackLocalPos;\nvarying vec3 vRackLocalNorm;")
              .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRackLocalPos = position;\nvRackLocalNorm = normal;");
            shader.fragmentShader = shader.fragmentShader
              .replace("#include <common>", "#include <common>\nvarying vec3 vRackLocalPos;\nvarying vec3 vRackLocalNorm;")
              .replace(
                "#include <dithering_fragment>",
                `float undersideAo = vRackLocalNorm.y < -0.5 ? 0.68 : 1.0;
                float cornerAo = mix(0.80, 1.0, smoothstep(0.0, 0.24, abs(vRackLocalPos.z)));
                float baseAo = mix(0.78, 1.0, smoothstep(0.0, 0.26, vRackLocalPos.y));
                gl_FragColor.rgb *= undersideAo * cornerAo * baseAo;
                #include <dithering_fragment>`,
              );
          };
          mat.customProgramCacheKey = () => "MarketLane_RackAO_v1";
          mat.needsUpdate = true;
        }
      } else if(name==="Mat_PorcelainTile" || name==="Mat_CommercialFloor" || name==="Mat_ExteriorPavement"){
        if((name==="Mat_PorcelainTile" || name==="Mat_CommercialFloor") && obj.geometry?.attributes?.uv1){
          if(bakedMaps?.floorAO){
            mat.aoMap=bakedMaps.floorAO;
            mat.aoMapIntensity=bakedMaps.aoMapIntensity ?? 0.78;
          }
          if(bakedMaps?.floorLightmap){
            mat.lightMap=bakedMaps.floorLightmap;
            mat.lightMapIntensity=bakedMaps.lightMapIntensity ?? 0.90;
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
    renderer.setPixelRatio(Math.min(dpr, 1.25));
    renderer.shadowMap.enabled = false;

    for (const l of zoneLights) l.visible = true;
  } else if (tier === "balanced") {
    renderer.setPixelRatio(Math.min(dpr, 1.5));
    renderer.shadowMap.enabled = false;

    for (const l of zoneLights) l.visible = true;
  } else if (tier === "ultra") {
    renderer.setPixelRatio(Math.min(dpr, 2.0));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;

    for (const l of zoneLights) l.visible = true;
    if (sun) {
      const maxTex = Math.min(2048, renderer.capabilities?.maxTextureSize || 2048);
      sun.shadow.mapSize.set(maxTex, maxTex);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  } else {
    // high
    renderer.setPixelRatio(Math.min(dpr, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;

    for (const l of zoneLights) l.visible = true;
    if (sun) {
      sun.shadow.mapSize.set(1536, 1536);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  }
  return tier;
}

export async function loadBakedMaps(assets, manifestUrl = "/assets/lightmaps/lightmap-manifest.json") {
  const manifest = await assets?.loadJSON?.(manifestUrl);
  const entry = manifest?.assets?.Floor_PorcelainTiles || manifest?.assets?.Floor_Commercial;
  const archEntry = manifest?.assets?.Arch_Interior || null;
  if (!entry && !archEntry) return null;
  const loader = new T.TextureLoader();
  const loadTex = (url, colorSpace, uvChannel = 1) =>
    new Promise((resolve) => {
      if (!url) return resolve(null);
      loader.load(
        url,
        (tex) => {
          tex.channel = uvChannel;
          tex.flipY = false;
          tex.colorSpace = colorSpace;
          resolve(tex);
        },
        undefined,
        () => resolve(null),
      );
    });
  const [floorAO, floorLightmap, archAO, archLightmap] = await Promise.all([
    loadTex(entry?.aoMap, T.NoColorSpace, entry?.uvChannel ?? 1),
    loadTex(entry?.lightMap, T.SRGBColorSpace, entry?.uvChannel ?? 1),
    loadTex(archEntry?.aoMap, T.NoColorSpace, archEntry?.uvChannel ?? 1),
    loadTex(archEntry?.lightMap, T.SRGBColorSpace, archEntry?.uvChannel ?? 1),
  ]);
  return {
    floorAO,
    floorLightmap,
    aoMapIntensity: entry?.aoMapIntensity ?? 0.78,
    lightMapIntensity: entry?.lightMapIntensity ?? 0.92,
    archAO,
    archLightmap,
    archAoMapIntensity: archEntry?.aoMapIntensity ?? 0.68,
    archLightMapIntensity: archEntry?.lightMapIntensity ?? 0.85,
  };
}

export async function setupCinematicLighting({ renderer, scene, assets, quality = "auto", bakedMapsUrl = null, lightingStrategyUrl = null }) {
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.outputColorSpace = T.SRGBColorSpace;
  // Render shadow map once per frame (prevents GTAOPass's override render from duplicating shadow passes)
  renderer.shadowMap.autoUpdate = false;

  let disposed = false;
  let envTarget = buildProceduralEnvMap(renderer);
  let outdoorEnvTarget = null;
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.54;

  // Upgrade to 1K HDRIs asynchronously in parallel without blocking initial store render
  const storeHdriUrl = assets?.manifest?.environment?.storeHdri?.url;
  const outdoorHdriUrl = assets?.manifest?.environment?.outdoorHdri?.url;
  if (storeHdriUrl || outdoorHdriUrl) {
    Promise.all([
      storeHdriUrl ? assets.tryLoadHDRI(storeHdriUrl) : Promise.resolve(null),
      outdoorHdriUrl ? assets.tryLoadHDRI(outdoorHdriUrl) : Promise.resolve(null),
    ])
      .then(([hdr, outHdr]) => {
        if (disposed || (!hdr && !outHdr)) return;
        const pmrem = new T.PMREMGenerator(renderer);
        if (hdr) {
          const nextEnv = pmrem.fromEquirectangular(hdr);
          hdr.dispose();
          const prevEnv = envTarget;
          envTarget = nextEnv;
          if (scene.environment === prevEnv.texture) {
            scene.environment = envTarget.texture;
          }
          prevEnv.dispose();
        }
        if (outHdr) {
          const nextOut = pmrem.fromEquirectangular(outHdr);
          outHdr.dispose();
          outdoorEnvTarget?.dispose();
          outdoorEnvTarget = nextOut;
        }
        pmrem.dispose();
      })
      .catch(() => {});
  }

  const hemi = new T.HemisphereLight(0xf3f6fa, 0x919498, 0.54);
  scene.add(hemi);

  const sun = new T.DirectionalLight(0xfff7ec, 1.48);
  sun.position.set(-6, 12, 14);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -16,
    right: 16,
    top: 18,
    bottom: -18,
    near: 0.5,
    far: 75,
  });
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.0002;
  sun.shadow.radius = 2.5;
  scene.add(sun);

  const bakedMaps = bakedMapsUrl ? await loadBakedMaps(assets, bakedMapsUrl) : null;

  const zoneLights = [];
  const zoneScale = bakedMaps?.floorLightmap ? 0.35 : 0.64;
  const strat = lightingStrategyUrl ? await assets?.loadJSON?.(lightingStrategyUrl) : null;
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
  let activeTier = applyGraphicsQuality(renderer, sun, quality, { zoneLights, scene });
  const baseDpr = renderer.getPixelRatio();
  const adaptive = createAdaptiveQualityController({
    initialMode: quality,
    initialLevelIndex: activeTier === "medium" ? 1 : 2,
  });
  let shadowFrameCounter = 0;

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

  // Feature overrides for independent benchmarking (null = follow active tier)
  const featureOverrides = {
    gtao: null,
    bloom: null,
    smaa: null,
  };

  // GPU timer query (EXT_disjoint_timer_query_webgl2) when supported
  const gl = renderer.getContext();
  const gpuTimerExt = renderer.capabilities.isWebGL2
    ? gl.getExtension("EXT_disjoint_timer_query_webgl2")
    : null;
  let pendingGpuQuery = null;
  let avgGpuMs = null;

  // Accurate per-frame pass telemetry (prevents EffectComposer's OutputPass from overwriting scene stats)
  const frameStats = {
    mainCalls: 0,
    mainTriangles: 0,
    shadowCalls: 0,
    shadowTriangles: 0,
    postCalls: 0,
    postTriangles: 0,
    gtaoCalls: 0,
    gtaoTriangles: 0,
    totalCalls: 0,
    totalTriangles: 0,
    passMs: { shadow: 0, main: 0, gtao: 0, bloom: 0, smaa: 0, output: 0 },
  };

  const origShadowRender = renderer.shadowMap.render.bind(renderer.shadowMap);
  renderer.shadowMap.render = function (...args) {
    const beforeCalls = renderer.info.render.calls;
    const beforeTris = renderer.info.render.triangles;
    const t0 = performance.now();
    const res = origShadowRender(...args);
    frameStats.passMs.shadow += performance.now() - t0;
    frameStats.shadowCalls += renderer.info.render.calls - beforeCalls;
    frameStats.shadowTriangles += renderer.info.render.triangles - beforeTris;
    return res;
  };

  function instrumentPass(pass, key) {
    const origRender = pass.render.bind(pass);
    pass.render = function (...args) {
      if (!pass.enabled) return;
      const beforeCalls = renderer.info.render.calls;
      const beforeTris = renderer.info.render.triangles;
      const beforeShadowCalls = frameStats.shadowCalls;
      const beforeShadowTris = frameStats.shadowTriangles;
      const t0 = performance.now();
      const res = origRender(...args);
      const dt = performance.now() - t0;
      const dCalls = renderer.info.render.calls - beforeCalls;
      const dTris = renderer.info.render.triangles - beforeTris;
      if (key === "main") {
        const sCalls = frameStats.shadowCalls - beforeShadowCalls;
        const sTris = frameStats.shadowTriangles - beforeShadowTris;
        frameStats.mainCalls = Math.max(0, dCalls - sCalls);
        frameStats.mainTriangles = Math.max(0, dTris - sTris);
        frameStats.passMs.main = Math.max(0, dt - frameStats.passMs.shadow);
      } else {
        frameStats.postCalls += dCalls;
        frameStats.postTriangles += dTris;
        frameStats.passMs[key] = (frameStats.passMs[key] || 0) + dt;
        if (key === "gtao") {
          frameStats.gtaoCalls = dCalls;
          frameStats.gtaoTriangles = dTris;
        }
      }
      return res;
    };
    return pass;
  }

  function ensureComposer(cam) {
    if (composer || postFailed) return composer;
    try {
      renderer.getSize(sizeVec);
      const w = Math.max(1, sizeVec.x);
      const h = Math.max(1, sizeVec.y);
      const maxSamples = renderer.capabilities.isWebGL2
        ? Math.min(4, renderer.capabilities.maxSamples || 2)
        : 0;
      const rt = new T.WebGLRenderTarget(w, h, {
        type: T.HalfFloatType,
        samples: activeTier === "ultra" ? maxSamples : Math.min(2, maxSamples),
      });
      composer = new EffectComposer(renderer, rt);
      composer.setPixelRatio(renderer.getPixelRatio());

      // Half-resolution GTAOPass (0.5x width/height = 25% pixel count for G-buffer, AO & denoise)
      const aoScale = 0.5;
      const aoW = Math.max(1, Math.round(w * renderer.getPixelRatio() * aoScale));
      const aoH = Math.max(1, Math.round(h * renderer.getPixelRatio() * aoScale));
      gtaoPass = new GTAOPass(scene, cam, aoW, aoH, undefined, {
        radius: 0.35,
        distanceExponent: 1.5,
        thickness: 1.0,
        scale: 1.0,
        samples: activeTier === "ultra" ? 8 : 4,
      }, {
        rings: activeTier === "ultra" ? 2 : 1,
        samples: activeTier === "ultra" ? 12 : 8,
      });
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.blendIntensity = activeTier === "ultra" ? 0.44 : 0.38;
      const origGtaoSetSize = gtaoPass.setSize.bind(gtaoPass);
      gtaoPass.setSize = (gw, gh) => {
        origGtaoSetSize(
          Math.max(1, Math.round(gw * aoScale)),
          Math.max(1, Math.round(gh * aoScale)),
        );
      };
      instrumentPass(gtaoPass, "gtao");

      renderPass = instrumentPass(new RenderPass(scene, cam), "main");
      composer.addPass(renderPass);
      composer.addPass(gtaoPass);

      bloomPass = instrumentPass(new UnrealBloomPass(new T.Vector2(w, h), 0.08, 0.25, 1.12), "bloom");
      composer.addPass(bloomPass);

      smaaPass = instrumentPass(new SMAAPass(w * renderer.getPixelRatio(), h * renderer.getPixelRatio()), "smaa");
      smaaPass.enabled = false;
      composer.addPass(smaaPass);

      outputPass = instrumentPass(new OutputPass(), "output");
      composer.addPass(outputPass);
      composer.setSize(w, h);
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
    if (gtaoPass) {
      gtaoPass.enabled = featureOverrides.gtao !== null ? featureOverrides.gtao : usePost;
      gtaoPass.blendIntensity = tier === "ultra" ? 0.44 : 0.38;
      gtaoPass.updateGtaoMaterial({ samples: tier === "ultra" ? 8 : 4 });
      gtaoPass.updatePdMaterial({
        rings: tier === "ultra" ? 2 : 1,
        samples: tier === "ultra" ? 12 : 8,
      });
    }
    if (bloomPass) {
      bloomPass.enabled = featureOverrides.bloom !== null ? featureOverrides.bloom : tier === "ultra";
      bloomPass.strength = tier === "ultra" ? 0.09 : 0.06;
    }
    if (smaaPass) smaaPass.enabled = featureOverrides.smaa !== null ? featureOverrides.smaa : false;
  }

  function getActivePostPasses() {
    const anyOverride = featureOverrides.gtao || featureOverrides.bloom || featureOverrides.smaa;
    if (((activeTier !== "high" && activeTier !== "ultra") && !anyOverride) || postFailed || !composer) {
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
      adaptive.setMode(next, performance.now());
      activeTier=applyGraphicsQuality(renderer,sun,next,{zoneLights,scene});
      const st = adaptive.getState();
      const targetDpr = Math.min(typeof devicePixelRatio === "number" ? devicePixelRatio : 1, 2.0) * st.renderScale;
      renderer.setPixelRatio(targetDpr);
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
      const adaptState = adaptive.getState();
      return {
        selectedMode,
        activeTier,
        renderScale: adaptState.renderScale,
        shadowUpdateInterval: adaptState.shadowUpdateInterval,
        lastDecision: adaptState.lastDecision,
        dpr: renderer.getPixelRatio(),
        exposure: renderer.toneMappingExposure,
        envIntensity: scene.environmentIntensity,
        ambientIntensity: hemi.intensity,
        shadows: renderer.shadowMap.enabled,
        shadowMapSize: sun?.shadow?.mapSize ? `${sun.shadow.mapSize.x}x${sun.shadow.mapSize.y}` : "off",
        activeLights,
        postPasses: getActivePostPasses(),
        postFallbackReason,
        frameMs: +avgFrameMs.toFixed(1),
        gpuMs: avgGpuMs !== null ? +avgGpuMs.toFixed(2) : null,
        fps: Math.round(1000 / Math.max(1, avgFrameMs)),
        mainCalls: frameStats.mainCalls,
        mainTriangles: frameStats.mainTriangles,
        shadowCalls: frameStats.shadowCalls,
        shadowTriangles: frameStats.shadowTriangles,
        postCalls: frameStats.postCalls,
        postTriangles: frameStats.postTriangles,
        gtaoCalls: frameStats.gtaoCalls,
        gtaoTriangles: frameStats.gtaoTriangles,
        totalCalls: frameStats.totalCalls,
        totalTriangles: frameStats.totalTriangles,
        passMs: { ...frameStats.passMs },
      };
    },
    setDebugParams({ exposure, envIntensity, ambientIntensity, shadows, gtao, bloom, smaa, dpr } = {}){
      if (typeof exposure === "number") renderer.toneMappingExposure = exposure;
      if (typeof envIntensity === "number") scene.environmentIntensity = envIntensity;
      if (typeof ambientIntensity === "number") hemi.intensity = ambientIntensity;
      if (typeof shadows === "boolean") renderer.shadowMap.enabled = shadows;
      if (gtao === null || typeof gtao === "boolean") featureOverrides.gtao = gtao;
      if (bloom === null || typeof bloom === "boolean") featureOverrides.bloom = bloom;
      if (smaa === null || typeof smaa === "boolean") featureOverrides.smaa = smaa;
      if (typeof dpr === "number" && dpr > 0) {
        renderer.setPixelRatio(dpr);
        if (composer) composer.setPixelRatio(dpr);
      }
      if (composer) syncComposerQuality(activeTier);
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
        const adaptRes = adaptive.recordFrame(frameMs, now);
        if (adaptRes.changed && selectedMode === "auto") {
          activeTier = applyGraphicsQuality(renderer, sun, adaptRes.level.tier, { zoneLights, scene });
          const nextDpr = Math.max(0.5, baseDpr * adaptRes.level.renderScale);
          renderer.setPixelRatio(nextDpr);
          if (composer) {
            composer.setPixelRatio(nextDpr);
            syncComposerQuality(activeTier);
          }
        }
      }

      // Poll pending GPU timer query from previous frame(s)
      if (gpuTimerExt && pendingGpuQuery) {
        const available = gl.getQueryParameter(pendingGpuQuery, gl.QUERY_RESULT_AVAILABLE);
        const disjoint = gl.getParameter(gpuTimerExt.GPU_DISJOINT_EXT);
        if (available && !disjoint) {
          const ns = gl.getQueryParameter(pendingGpuQuery, gl.QUERY_RESULT);
          const ms = ns / 1e6;
          if (ms > 0 && ms < 500) {
            avgGpuMs = avgGpuMs === null ? ms : avgGpuMs * 0.9 + ms * 0.1;
          }
          gl.deleteQuery(pendingGpuQuery);
          pendingGpuQuery = null;
        } else if (disjoint) {
          gl.deleteQuery(pendingGpuQuery);
          pendingGpuQuery = null;
        }
      }

      let startedGpuQuery = null;
      if (gpuTimerExt && !pendingGpuQuery) {
        startedGpuQuery = gl.createQuery();
        gl.beginQuery(gpuTimerExt.TIME_ELAPSED_EXT, startedGpuQuery);
      }

      // Reset per-frame pass telemetry and disable autoReset so post-processing passes
      // do not overwrite main scene and shadow pass counts.
      frameStats.mainCalls = 0;
      frameStats.mainTriangles = 0;
      frameStats.shadowCalls = 0;
      frameStats.shadowTriangles = 0;
      frameStats.postCalls = 0;
      frameStats.postTriangles = 0;
      frameStats.gtaoCalls = 0;
      frameStats.gtaoTriangles = 0;
      frameStats.passMs.shadow = 0;
      frameStats.passMs.main = 0;
      frameStats.passMs.gtao = 0;
      frameStats.passMs.bloom = 0;
      frameStats.passMs.smaa = 0;
      frameStats.passMs.output = 0;

      const prevAutoReset = renderer.info.autoReset;
      renderer.info.autoReset = false;
      renderer.info.reset();
      const adaptState = adaptive.getState();
      if (renderer.shadowMap.enabled && adaptState.shadowUpdateInterval > 0) {
        if (shadowFrameCounter++ % adaptState.shadowUpdateInterval === 0) {
          renderer.shadowMap.needsUpdate = true;
        }
      }

      const anyPostOverride =
        featureOverrides.gtao === true ||
        featureOverrides.bloom === true ||
        featureOverrides.smaa === true;
      const allPostDisabled =
        featureOverrides.gtao === false &&
        featureOverrides.bloom === false &&
        featureOverrides.smaa === false;
      const usePost =
        (((activeTier === "high" || activeTier === "ultra") && !allPostDisabled) || anyPostOverride) &&
        !postFailed;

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

      let renderedWithComposer = false;
      if (usePost && !postFailed) {
        const comp = ensureComposer(cam);
        if (comp) {
          if (renderPass) renderPass.camera = cam;
          if (gtaoPass) gtaoPass.camera = cam;
          syncComposerQuality(activeTier);
          comp.render();
          renderedWithComposer = true;
        }
      }
      if (!renderedWithComposer) {
        const t0 = performance.now();
        renderer.render(sc, cam);
        const dt = performance.now() - t0;
        frameStats.mainCalls = Math.max(0, renderer.info.render.calls - frameStats.shadowCalls);
        frameStats.mainTriangles = Math.max(0, renderer.info.render.triangles - frameStats.shadowTriangles);
        frameStats.passMs.main = Math.max(0, dt - frameStats.passMs.shadow);
      }

      frameStats.totalCalls = renderer.info.render.calls;
      frameStats.totalTriangles = renderer.info.render.triangles;
      renderer.info.autoReset = prevAutoReset;

      if (startedGpuQuery) {
        gl.endQuery(gpuTimerExt.TIME_ELAPSED_EXT);
        pendingGpuQuery = startedGpuQuery;
      }
    },
    dispose(){disposed=true;composer?.dispose();envTarget?.dispose();outdoorEnvTarget?.dispose();bakedMaps?.floorAO?.dispose();bakedMaps?.floorLightmap?.dispose();bakedMaps?.archAO?.dispose();bakedMaps?.archLightmap?.dispose();},
  };
}
