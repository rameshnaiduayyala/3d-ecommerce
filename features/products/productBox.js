import * as T from "three";

export const PRODUCT_BOX_TRIANGLES = 12;

const imagePromiseCache = new Map();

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
  const bw = baseDims?.[0] ?? 0.14;
  const bh = baseDims?.[1] ?? 0.18;
  const bd = baseDims?.[2] ?? 0.08;
  if (!Number.isFinite(imageAspect) || imageAspect <= 0) {
    return [bw, bh, bd];
  }
  // Preserve exact image aspect ratio (w / h === imageAspect) within shelf height budget
  let h = bh;
  let w = h * imageAspect;
  if (w > 0.24) {
    w = 0.24;
    h = w / imageAspect;
  } else if (w < 0.07) {
    w = 0.07;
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
 * Creates a shared MeshStandardMaterial for instanced product boxes using a single
 * texture atlas (`aUvRect` = [u0, v0, uScale, vScale]) on the +Z front face and
 * matching packaging/neutral color (`aSideColor`) on the remaining 5 faces.
 */
export function createInstancedProductBoxMaterial(atlasTexture) {
  const mat = new T.MeshStandardMaterial({
    map: atlasTexture,
    roughness: 0.48,
    metalness: 0.04,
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
        diffuseColor.rgb *= mix(0.76, 1.0, smoothstep(0.0, 0.08, vLocalY));`,
      );
  };
  mat.customProgramCacheKey = () => "MarketLane_ProductBoxAtlas_v1";
  return mat;
}

/**
 * Loads an HTMLImageElement safely with CORS and caching; returns null in headless/Node environments.
 */
function loadHtmlImage(url) {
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
    img.src = url;
  });
  imagePromiseCache.set(url, p);
  return p;
}

/**
 * Softens a hex color slightly for clean neutral packaging side faces.
 */
export function toPackagingSideColor(hex) {
  const c = new T.Color(hex || "#e8e4da");
  return [c.r, c.g, c.b];
}

/**
 * Packs all catalog product images into a single shared CanvasTexture atlas
 * while preserving each image's original aspect ratio without stretching.
 */
export async function buildProductTextureAtlas(products = []) {
  const count = Math.max(1, products.length);
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const cellSize = 256;
  const pad = 4;
  const atlasW = cols * cellSize;
  const atlasH = rows * cellSize;

  const uvRectById = new Map();
  const aspectById = new Map();
  const sideColorById = new Map();

  const images = await Promise.all(
    products.map((p) => loadHtmlImage(getProductImageUrl(p))),
  );

  let canvas = null;
  let ctx = null;
  if (typeof document !== "undefined" && document.createElement) {
    canvas = document.createElement("canvas");
    canvas.width = atlasW;
    canvas.height = atlasH;
    ctx = canvas.getContext?.("2d") || null;
  }

  if (ctx) {
    ctx.fillStyle = "#f4f2ec";
    ctx.fillRect(0, 0, atlasW, atlasH);
  }

  const inner = cellSize - pad * 2;
  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    const img = images[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cellX = col * cellSize;
    const cellY = row * cellSize;

    sideColorById.set(p.id, toPackagingSideColor(p.color));

    let drawX = cellX + pad;
    let drawY = cellY + pad;
    let drawW = inner;
    let drawH = inner;
    let aspect = null;

    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      aspect = img.naturalWidth / img.naturalHeight;
      aspectById.set(p.id, aspect);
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
        ctx.fillStyle = p.color || "#f4f2ec";
        ctx.fillRect(cellX, cellY, cellSize, cellSize);
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
      }
    } else if (ctx) {
      // Missing-image fallback card with product name
      ctx.fillStyle = p.color || "#e4e0d6";
      ctx.fillRect(cellX + pad, cellY + pad, inner, inner);
      ctx.fillStyle = "#2b3036";
      ctx.font = "600 22px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (typeof ctx.fillText === "function") {
        ctx.fillText(String(p.name || p.id || "Product").slice(0, 16), cellX + cellSize * 0.5, cellY + cellSize * 0.5);
      }
    }

    // Canvas Y=0 is top; Three.js Texture (flipY=true) has V=1 at top
    const u0 = drawX / atlasW;
    const uScale = drawW / atlasW;
    const vScale = drawH / atlasH;
    const v0 = 1.0 - (drawY + drawH) / atlasH;
    uvRectById.set(p.id, [u0, v0, uScale, vScale]);
  }

  let atlasTexture = null;
  if (canvas && ctx) {
    atlasTexture = new T.CanvasTexture(canvas);
    atlasTexture.colorSpace = T.SRGBColorSpace;
    atlasTexture.flipY = true;
    atlasTexture.anisotropy = 8;
    atlasTexture.minFilter = T.LinearMipmapLinearFilter;
    atlasTexture.magFilter = T.LinearFilter;
    atlasTexture.needsUpdate = true;
  }

  return {
    atlasTexture,
    uvRectById,
    aspectById,
    sideColorById,
    cellCount: products.length,
  };
}

/**
 * Creates a lightweight 12-triangle 3D box mesh for held/trolley/inspector products
 * with the product's image on the +Z front face and matching packaging color on other faces.
 */
export function createSingleProductBoxMesh(product, sharedGeo, texture = null) {
  const sideMat = new T.MeshStandardMaterial({
    color: product?.color || "#dcd8ce",
    roughness: 0.55,
    metalness: 0.04,
  });
  const frontMat = new T.MeshStandardMaterial({
    color: texture ? 0xffffff : (product?.color || "#dcd8ce"),
    map: texture || null,
    roughness: 0.44,
    metalness: 0.04,
  });
  // BoxGeometry group 4 is the +Z front face
  const mats = [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat];
  const mesh = new T.Mesh(sharedGeo, mats);
  const [w, h, d] = computeAspectBoxDimensions(product?.dims, null);
  mesh.scale.set(w, h, d);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}
