import * as T from "three";
import { createRefCountedTextureCache, estimateTextureBytes } from "../../engine/textureCache.js";
import { resolveTextureUrl } from "../../utils/url.js";

export const PRODUCT_BOX_TRIANGLES = 12;

export const SHELF_TEXTURE_CONFIG = {
  cellSize: 256,
  maxPageSize: 2048,
  pad: 2,
  maxConcurrency: 12,
};

const imagePromiseCache = new Map();
export const productTextureCache = createRefCountedTextureCache();

/**
 * Returns the authorized product image URL for a catalog SKU (supports API primaryImage or local asset).
 */
export function getProductImageUrl(productOrId) {
  if (productOrId && typeof productOrId === "object") {
    if (typeof productOrId.primaryImage === "string" && productOrId.primaryImage.trim()) {
      return productOrId.primaryImage.trim();
    }
    if (typeof productOrId.image === "string" && productOrId.image.trim()) {
      return productOrId.image.trim();
    }
    const id = productOrId.id;
    return id ? `/assets/textures/products/${id}.png` : "";
  }
  return productOrId ? `/assets/textures/products/${productOrId}.png` : "";
}

/**
 * Computes aspect-preserving box dimensions (w, h, d) from base target dims and image aspect.
 */
export function computeAspectBoxDimensions(baseDims, imageAspect = null) {
  const bw = baseDims?.[0] ?? 0.20;
  const bh = baseDims?.[1] ?? 0.28;
  const bd = baseDims?.[2] ?? 0.075;
  if (!Number.isFinite(imageAspect) || imageAspect <= 0) {
    return [bw, bh, bd];
  }
  let h = bh;
  let w = h * imageAspect;
  if (w > 0.26) {
    w = 0.26;
    h = w / imageAspect;
  } else if (w < 0.14) {
    w = 0.14;
    h = w / imageAspect;
  }
  return [w, h, bd];
}

/**
 * Creates a shared 12-triangle BoxGeometry with bottom-center origin (minY = 0)
 * and an `aIsFront` vertex attribute (1.0 on +Z front face, 0.0 elsewhere).
 */
export function createSharedProductBoxGeometry() {
  const geo = new T.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const norm = geo.attributes.normal;
  const isFront = new Float32Array(norm.count);
  for (let i = 0; i < norm.count; i++) {
    isFront[i] = norm.getZ(i) > 0.5 ? 1.0 : 0.0;
  }
  geo.setAttribute("aIsFront", new T.BufferAttribute(isFront, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Creates a shared MeshStandardMaterial for instanced product boxes using a bounded
 * texture atlas page (`aUvRect` = [u0, v0, uScale, vScale]) on the +Z front face,
 * matching packaging color (`aSideColor`) on the remaining 5 faces, and subtle
 * bottom-edge contact shadow shading.
 */
export function createInstancedProductBoxMaterial(atlasTexture) {
  const mat = new T.MeshStandardMaterial({
    map: atlasTexture,
    roughness: 0.78,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aIsFront;
        attribute vec4 aUvRect;
        attribute vec3 aSideColor;
        varying float vIsFront;
        varying vec4 vUvRect;
        varying vec3 vSideColor;
        varying float vLocalY;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vIsFront = aIsFront;
        vUvRect = aUvRect;
        vSideColor = aSideColor;
        vLocalY = position.y;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vIsFront;
        varying vec4 vUvRect;
        varying vec3 vSideColor;
        varying float vLocalY;`,
      )
      .replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
          if (vIsFront > 0.5) {
            vec2 atlasUv = vMapUv * vUvRect.zw + vUvRect.xy;
            vec4 sampledDiffuseColor = texture2D( map, atlasUv );
            diffuseColor *= sampledDiffuseColor;
          } else {
            diffuseColor.rgb *= vSideColor;
          }
        #else
          diffuseColor.rgb *= vSideColor;
        #endif
        diffuseColor.rgb *= mix(0.68, 1.0, smoothstep(0.0, 0.09, vLocalY));`,
      );
  };
  mat.customProgramCacheKey = () => "MarketLane_ProductBoxAtlas_v2";
  return mat;
}

/**
 * Loads and decodes an HTMLImageElement safely with CORS and caching.
 */
export function loadHtmlImage(url, loaderFn = null) {
  if (loaderFn) return loaderFn(url);
  if (typeof Image === "undefined" || !url) return Promise.resolve(null);
  if (imagePromiseCache.has(url)) return imagePromiseCache.get(url);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 8000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = resolveTextureUrl(url);
  });
  imagePromiseCache.set(url, p);
  return p;
}

/**
 * Runs async tasks with a bounded concurrency limit to avoid decoding spikes.
 */
export async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const limit = Math.max(1, Math.min(concurrency || 6, items.length || 1));

  async function runner() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runner()));
  return results;
}

/**
 * Softens a hex color slightly for clean neutral packaging side faces.
 */
export function toPackagingSideColor(hex) {
  const c = new T.Color(hex || "#ddd6c8");
  return [c.r, c.g, c.b];
}

const backFaceTextureCache = new Map();
const imageAnalysisCache = new Map();
let _trimScratchCanvas = null;
let _trimScratchCtx = null;

function getTrimScratchContext(w, h) {
  if (typeof document === "undefined" || !document.createElement) return null;
  if (!_trimScratchCanvas) {
    _trimScratchCanvas = document.createElement("canvas");
    _trimScratchCtx = _trimScratchCanvas.getContext?.("2d", { willReadFrequently: true }) || null;
  }
  if (_trimScratchCanvas.width !== w) _trimScratchCanvas.width = w;
  if (_trimScratchCanvas.height !== h) _trimScratchCanvas.height = h;
  return _trimScratchCtx;
}

/**
 * Detects and trims outer whitespace safely and extracts a dominant packaging color
 * from the product image without cropping important product details.
 */
export function analyzeAndTrimImage(img, fallbackColor = "#ddd6c8") {
  const nw = img?.naturalWidth || img?.width || 0;
  const nh = img?.naturalHeight || img?.height || 0;
  if (!nw || !nh) {
    return { sx: 0, sy: 0, sw: nw, sh: nh, aspect: 1, dominantHex: fallbackColor };
  }
  const cacheKey = img?.src ? `${img.src}|${nw}x${nh}` : null;
  if (cacheKey && imageAnalysisCache.has(cacheKey)) {
    return imageAnalysisCache.get(cacheKey);
  }

  let sx = 0;
  let sy = 0;
  let sw = nw;
  let sh = nh;
  let dominantHex = fallbackColor;

  if (typeof document !== "undefined" && document.createElement) {
    try {
      const sampleMax = 48;
      const scale = Math.min(1, sampleMax / Math.max(nw, nh));
      const w = Math.max(8, Math.round(nw * scale));
      const h = Math.max(8, Math.round(nh * scale));
      const ctx = getTrimScratchContext(w, h);
      if (ctx) {
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        let minX = w, minY = h, maxX = -1, maxY = -1;
        let rSum = 0, gSum = 0, bSum = 0, count = 0;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            const isBg = a < 24 || (r > 238 && g > 238 && b > 238);
            if (!isBg) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
              // Exclude very dark shadows/black text from dominant packaging hue
              if (r + g + b > 60 && r + g + b < 700) {
                rSum += r;
                gSum += g;
                bSum += b;
                count += 1;
              }
            }
          }
        }

        if (maxX > minX && maxY > minY) {
          const boxW = maxX - minX + 1;
          const boxH = maxY - minY + 1;
          if (boxW >= w * 0.18 && boxH >= h * 0.18) {
            const padPx = 1;
            const tx0 = Math.max(0, minX - padPx) / w;
            const ty0 = Math.max(0, minY - padPx) / h;
            const tx1 = Math.min(w, maxX + 1 + padPx) / w;
            const ty1 = Math.min(h, maxY + 1 + padPx) / h;
            sx = Math.floor(tx0 * nw);
            sy = Math.floor(ty0 * nh);
            sw = Math.max(1, Math.ceil((tx1 - tx0) * nw));
            sh = Math.max(1, Math.ceil((ty1 - ty0) * nh));
          }
        }

        if (count > 8) {
          const avgR = Math.round(rSum / count);
          const avgG = Math.round(gSum / count);
          const avgB = Math.round(bSum / count);
          // Blend slightly with warm matte cardboard for cohesive retail look
          const mr = Math.round(avgR * 0.78 + 221 * 0.22);
          const mg = Math.round(avgG * 0.78 + 214 * 0.22);
          const mb = Math.round(avgB * 0.78 + 200 * 0.22);
          dominantHex = `#${((1 << 24) + (mr << 16) + (mg << 8) + mb).toString(16).slice(1)}`;
        }
      }
    } catch {
      // Fallback safely on tainted/unreadable canvas
    }
  }

  const result = {
    sx,
    sy,
    sw,
    sh,
    aspect: sw / Math.max(1, sh),
    dominantHex,
  };
  if (cacheKey) imageAnalysisCache.set(cacheKey, result);
  return result;
}

/**
 * Generates and caches a clean matte cardboard back-face texture with product name, brand, and SKU.
 */
export function createBackFaceTexture(product, bgHex = "#ddd6c8") {
  if (typeof document === "undefined" || !document.createElement) return null;
  const key = `${product?.id || "item"}|${bgHex}|${product?.sku || ""}`;
  if (backFaceTextureCache.has(key)) return backFaceTextureCache.get(key);

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 384);

  // Subtle nutrition/label card on back
  ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
  ctx.fillRect(20, 28, 216, 328);

  const brand = product?.brand || product?.departmentName || "";
  const name = product?.name || "Product";
  const sku = product?.sku || product?.id || "";

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  if (brand) {
    ctx.fillStyle = "#5c646d";
    ctx.font = "700 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(String(brand).toUpperCase().slice(0, 24), 34, 46, 188);
  }

  ctx.fillStyle = "#181c22";
  ctx.font = "700 20px system-ui, -apple-system, sans-serif";
  const words = String(name).split(/\s+/);
  let line = "";
  let y = brand ? 74 : 50;
  for (const w of words) {
    const testLine = line ? `${line} ${w}` : w;
    if (ctx.measureText(testLine).width > 188 && line) {
      ctx.fillText(line, 34, y, 188);
      line = w;
      y += 26;
      if (y > 190) break;
    } else {
      line = testLine;
    }
  }
  if (line && y <= 190) ctx.fillText(line, 34, y, 188);

  if (sku) {
    ctx.fillStyle = "#5c646d";
    ctx.font = "600 13px monospace";
    ctx.fillText(`SKU: ${String(sku).slice(0, 22)}`, 34, 316, 188);
  }

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  backFaceTextureCache.set(key, tex);
  return tex;
}

/**
 * Packs product images into bounded CanvasTexture atlas pages (max 1024x1024 by default),
 * deduplicating identical image URLs, limiting concurrent loading/decoding, preserving
 * aspect ratios, and preventing mipmap/linear atlas bleeding via padding + half-texel inset.
 */
export async function buildProductTextureAtlas(
  products = [],
  {
    cellSize = SHELF_TEXTURE_CONFIG.cellSize,
    maxPageSize = SHELF_TEXTURE_CONFIG.maxPageSize,
    pad = SHELF_TEXTURE_CONFIG.pad,
    maxConcurrency = SHELF_TEXTURE_CONFIG.maxConcurrency,
    imageLoader = null,
    textureCache = productTextureCache,
  } = {},
) {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const colsPerPage = Math.max(1, Math.floor(maxPageSize / cellSize));
  const cellsPerPage = colsPerPage * colsPerPage;

  // Deduplicate identical image URLs so duplicate images share a single atlas cell
  const uniqueCells = [];
  const keyToCellIdx = new Map();
  const productCellIdx = new Array(products.length);

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    const url = getProductImageUrl(p);
    const dedupeKey = url ? `url:${url}` : `missing:${p.id}`;
    let cIdx = keyToCellIdx.get(dedupeKey);
    if (cIdx === undefined) {
      cIdx = uniqueCells.length;
      keyToCellIdx.set(dedupeKey, cIdx);
      uniqueCells.push({ dedupeKey, url, sampleProduct: p });
    }
    productCellIdx[i] = cIdx;
  }

  const images = await runWithConcurrency(
    uniqueCells,
    maxConcurrency,
    (cell) => (cell.url ? loadHtmlImage(cell.url, imageLoader) : Promise.resolve(null)),
  );

  const pageCount = Math.max(1, Math.ceil(Math.max(1, uniqueCells.length) / cellsPerPage));
  const pageDims = [];
  const pageCanvases = [];
  const pageContexts = [];

  for (let page = 0; page < pageCount; page++) {
    const remaining = Math.max(1, uniqueCells.length - page * cellsPerPage);
    const countOnPage = Math.min(cellsPerPage, remaining);
    const cols = pageCount > 1 ? colsPerPage : Math.min(colsPerPage, Math.ceil(Math.sqrt(countOnPage)));
    const rows = Math.ceil(countOnPage / cols);
    const pageW = cols * cellSize;
    const pageH = rows * cellSize;
    pageDims.push({ cols, rows, pageW, pageH });

    let canvas = null;
    let ctx = null;
    if (typeof document !== "undefined" && document.createElement) {
      canvas = document.createElement("canvas");
      canvas.width = pageW;
      canvas.height = pageH;
      ctx = canvas.getContext?.("2d") || null;
      if (ctx) {
        ctx.fillStyle = "#f4f2ec";
        ctx.fillRect(0, 0, pageW, pageH);
      }
    }
    pageCanvases.push(canvas);
    pageContexts.push(ctx);
  }

  const inner = cellSize - pad * 2;
  const cellMeta = new Array(uniqueCells.length);

  for (let cIdx = 0; cIdx < uniqueCells.length; cIdx++) {
    const pageIndex = Math.floor(cIdx / cellsPerPage);
    const localIdx = cIdx % cellsPerPage;
    const { cols, pageW, pageH } = pageDims[pageIndex];
    const col = localIdx % cols;
    const row = Math.floor(localIdx / cols);
    const cellX = col * cellSize;
    const cellY = row * cellSize;
    const ctx = pageContexts[pageIndex];
    const p = uniqueCells[cIdx].sampleProduct;
    const img = images[cIdx];

    let drawX = cellX + pad;
    let drawY = cellY + pad;
    let drawW = inner;
    let drawH = inner;
    let aspect = null;
    let dominantHex = p.color || "#ddd6c8";

    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const analyzed = analyzeAndTrimImage(img, dominantHex);
      aspect = analyzed.aspect;
      dominantHex = analyzed.dominantHex;
      if (aspect >= 1) {
        drawW = inner;
        drawH = inner / aspect;
        drawY = cellY + pad + (inner - drawH) * 0.5;
      } else {
        drawH = inner;
        drawW = inner * aspect;
        drawX = cellX + pad + (inner - drawW) * 0.5;
      }
      if (ctx) {
        ctx.fillStyle = dominantHex;
        ctx.fillRect(cellX, cellY, cellSize, cellSize);
        ctx.drawImage(img, analyzed.sx, analyzed.sy, analyzed.sw, analyzed.sh, drawX, drawY, drawW, drawH);
      }
    } else if (ctx) {
      ctx.fillStyle = dominantHex;
      ctx.fillRect(cellX + pad, cellY + pad, inner, inner);
      ctx.fillStyle = "#2b3036";
      ctx.font = `600 ${Math.max(12, Math.round(cellSize * 0.11))}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (typeof ctx.fillText === "function") {
        ctx.fillText(String(p.name || p.id || "Product").slice(0, 16), cellX + cellSize * 0.5, cellY + cellSize * 0.5);
      }
    }

    // Half-texel inset prevents linear filtering / mipmap bleeding from adjacent cells
    const halfU = 0.5 / pageW;
    const halfV = 0.5 / pageH;
    const u0 = drawX / pageW + halfU;
    const uScale = Math.max(0.0001, drawW / pageW - halfU * 2);
    const vScale = Math.max(0.0001, drawH / pageH - halfV * 2);
    const v0 = 1.0 - (drawY + drawH) / pageH + halfV;
    cellMeta[cIdx] = {
      pageIndex,
      uvRect: [u0, v0, uScale, vScale],
      aspect,
      dominantHex,
    };
  }

  const pageTextures = [];
  const acquiredKeys = [];
  let estimatedBytes = 0;

  for (let page = 0; page < pageCount; page++) {
    const { pageW, pageH } = pageDims[page];
    estimatedBytes += estimateTextureBytes(pageW, pageH, { mipmaps: true });
    const canvas = pageCanvases[page];
    const ctx = pageContexts[page];
    if (canvas && ctx) {
      const cacheKey = `atlas:${page}:${pageW}x${pageH}:${uniqueCells.length}:${Date.now()}`;
      const tex = textureCache.acquire(
        cacheKey,
        () => {
          const t = new T.CanvasTexture(canvas);
          t.colorSpace = T.SRGBColorSpace;
          t.flipY = true;
          t.anisotropy = 8;
          t.minFilter = T.LinearMipmapLinearFilter;
          t.magFilter = T.LinearFilter;
          t.needsUpdate = true;
          return t;
        },
        { width: pageW, height: pageH, mipmaps: true },
      );
      pageTextures.push(tex);
      acquiredKeys.push(cacheKey);
    } else {
      pageTextures.push(null);
    }
  }

  const uvRectById = new Map();
  const aspectById = new Map();
  const sideColorById = new Map();
  const pageIndexById = new Map();

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    const meta = cellMeta[productCellIdx[i]];
    uvRectById.set(p.id, meta.uvRect);
    pageIndexById.set(p.id, meta.pageIndex);
    if (meta.aspect != null) aspectById.set(p.id, meta.aspect);
    sideColorById.set(p.id, toPackagingSideColor(meta.dominantHex || p.color));
    if (meta.dominantHex) p.dominantColor = meta.dominantHex;
  }

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    pageTextures,
    atlasTexture: pageTextures[0] || null,
    pageDims,
    pageIndexById,
    uvRectById,
    aspectById,
    sideColorById,
    cellCount: uniqueCells.length,
    productCount: products.length,
    uniqueImageCount: uniqueCells.length,
    duplicateCount: Math.max(0, products.length - uniqueCells.length),
    pageCount,
    shelfCellSize: cellSize,
    estimatedBytes,
    estimatedMB: +(estimatedBytes / (1024 * 1024)).toFixed(2),
    loadDurationMs: +(t1 - t0).toFixed(1),
    dispose() {
      for (const key of acquiredKeys) textureCache.release(key);
    },
  };
}

/**
 * Creates a lightweight 12-triangle 3D box mesh for held/trolley products.
 */
export function createSingleProductBoxMesh(product, sharedGeo, texture = null, backTexture = null) {
  const bgHex = product?.dominantColor || product?.color || "#ddd6c8";
  const sideMat = new T.MeshStandardMaterial({
    color: bgHex,
    roughness: 0.78,
    metalness: 0.02,
  });
  const frontMat = new T.MeshStandardMaterial({
    color: texture ? 0xffffff : bgHex,
    map: texture || null,
    roughness: 0.65,
    metalness: 0.02,
  });
  const backTex = backTexture || createBackFaceTexture(product, bgHex);
  const backMat = backTex
    ? new T.MeshStandardMaterial({
        color: 0xffffff,
        map: backTex,
        roughness: 0.78,
        metalness: 0.02,
      })
    : sideMat;
  const mats = [sideMat, sideMat, sideMat, sideMat, frontMat, backMat];
  const mesh = new T.Mesh(sharedGeo, mats);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}
