import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const DIST_DIR = path.join(ROOT, "dist");

// Extensions natively supported by Three.js GLTFLoader in this app without external decoders.
const SUPPORTED_REQUIRED_EXTENSIONS = new Set(["KHR_texture_transform"]);

function walkGlbs(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkGlbs(full));
    else if (entry.name.toLowerCase().endsWith(".glb")) out.push(full);
  }
  return out;
}

function sha256(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

export function parseGlbHeaderAndJson(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 20) throw new Error("File too small to be a valid GLB");
  const magic = buf.toString("utf8", 0, 4);
  if (magic !== "glTF") throw new Error(`Invalid GLB magic "${magic}"`);
  const version = buf.readUInt32LE(4);
  if (version !== 2) throw new Error(`Unsupported glTF version ${version}`);
  const totalLength = buf.readUInt32LE(8);
  if (totalLength !== buf.length) {
    throw new Error(`GLB length mismatch (header=${totalLength}, actual=${buf.length})`);
  }
  const jsonLen = buf.readUInt32LE(12);
  const chunkType = buf.toString("utf8", 16, 20);
  if (chunkType !== "JSON") throw new Error(`Expected JSON chunk, got "${chunkType}"`);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString("utf8"));
  return gltf;
}

export function collectManifestGlbUrls() {
  const urls = new Set();
  for (const layoutFile of ["layout.json", "layout-express.json"]) {
    const layoutPath = path.join(PUBLIC_DIR, "models", layoutFile);
    if (fs.existsSync(layoutPath)) {
      const layout = JSON.parse(fs.readFileSync(layoutPath, "utf8"));
      if (layout.shellAssetUrl) urls.add(layout.shellAssetUrl);
      if (layout.interactiveAssets) {
        for (const u of Object.values(layout.interactiveAssets)) {
          if (typeof u === "string" && u.endsWith(".glb")) urls.add(u);
        }
      }
      for (const obj of layout.objects || []) {
        if (obj.assetUrl) urls.add(obj.assetUrl);
      }
    }
  }

  const prodManifestPath = path.join(PUBLIC_DIR, "models", "products", "product-asset-manifest.json");
  if (fs.existsSync(prodManifestPath)) {
    const pm = JSON.parse(fs.readFileSync(prodManifestPath, "utf8"));
    for (const p of Object.values(pm.products || {})) {
      if (p.asset) urls.add(p.asset);
      if (p.lods) {
        for (const u of Object.values(p.lods)) {
          if (typeof u === "string" && u.endsWith(".glb")) urls.add(u);
        }
      }
    }
  }
  return [...urls].sort();
}

export function validateAssets({ checkDist = fs.existsSync(DIST_DIR) } = {}) {
  const errors = [];
  const glbs = walkGlbs(path.join(PUBLIC_DIR, "models"));
  if (glbs.length === 0) errors.push("No GLB files found in public/models");

  const extensionsRequiredCounts = {};
  const extensionsUsedCounts = {};

  for (const filePath of glbs) {
    const rel = path.relative(PUBLIC_DIR, filePath).replaceAll("\\", "/");
    let gltf;
    try {
      gltf = parseGlbHeaderAndJson(filePath);
    } catch (err) {
      errors.push(`${rel}: ${err.message}`);
      continue;
    }

    for (const ext of gltf.extensionsRequired || []) {
      extensionsRequiredCounts[ext] = (extensionsRequiredCounts[ext] || 0) + 1;
      if (!SUPPORTED_REQUIRED_EXTENSIONS.has(ext)) {
        errors.push(`${rel}: unsupported required extension "${ext}" (no runtime decoder configured)`);
      }
    }
    for (const ext of gltf.extensionsUsed || []) {
      extensionsUsedCounts[ext] = (extensionsUsedCounts[ext] || 0) + 1;
    }

    if (checkDist) {
      const distPath = path.join(DIST_DIR, rel);
      if (!fs.existsSync(distPath)) {
        errors.push(`dist/${rel}: missing from production dist/ build`);
      } else if (sha256(filePath) !== sha256(distPath)) {
        errors.push(`dist/${rel}: hash mismatch with public/${rel} (stale dist asset)`);
      }
    }
  }

  const manifestUrls = collectManifestGlbUrls();
  for (const url of manifestUrls) {
    const rel = url.replace(/^\//, "");
    const pubPath = path.join(PUBLIC_DIR, rel);
    if (!fs.existsSync(pubPath)) {
      errors.push(`Manifest reference missing in public/: ${url}`);
    }
  }

  return {
    ok: errors.length === 0,
    glbCount: glbs.length,
    manifestUrlCount: manifestUrls.length,
    checkedDist: checkDist,
    extensionsRequiredCounts,
    extensionsUsedCounts,
    errors,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = validateAssets();
  console.log(
    `Validated ${result.glbCount} GLBs and ${result.manifestUrlCount} manifest references` +
      (result.checkedDist ? " (with dist/ parity)" : " (dist/ not present)"),
  );
  console.log("extensionsRequired:", result.extensionsRequiredCounts);
  console.log("extensionsUsed:", result.extensionsUsedCounts);
  if (!result.ok) {
    console.error("Asset validation FAILED:");
    for (const err of result.errors) console.error(" -", err);
    process.exit(1);
  }
  console.log("Asset validation PASSED.");
}
