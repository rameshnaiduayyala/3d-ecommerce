import React, { useEffect, useRef } from "react";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { applyProductMaterialOverrides } from "../scene/assets.js";
import { stock } from "../scene/models.js";
import { money } from "../catalog.js";

export function ProductInspector({ product, department, onAdd, onReturn, busy, inBasketCount = 0 }) {
  const mountRef = useRef(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el || !product) return;

    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth || 320, el.clientHeight || 240);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    el.innerHTML = "";
    el.append(renderer.domElement);

    const scene = new T.Scene();
    scene.add(new T.HemisphereLight(0xfff9ee, 0x7c8a78, 2.2));
    const key = new T.DirectionalLight(0xfff2db, 2.4);
    key.position.set(1.8, 2.6, 2.4);
    scene.add(key);

    const cam = new T.PerspectiveCamera(42, (el.clientWidth || 320) / (el.clientHeight || 240), 0.05, 20);
    let dist = 0.88;
    let rotY = 0.45;
    let rotX = 0.22;

    const pivot = new T.Group();
    const mesh = stock(pivot, product, 0, -0.18, 0, 1.0);
    scene.add(pivot);

    // Upgrade preview mesh with Blender GLB from product-asset-manifest.json when available
    let disposed = false;
    fetch("/models/products/product-asset-manifest.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((man) => {
        const meta = man?.products?.[product.id];
        const lod0Url = meta?.lods?.lod0 || meta?.asset;
        if (!lod0Url || disposed) return;
        new GLTFLoader().load(lod0Url, (gltf) => {
          if (disposed) return;
          const glbRoot = gltf.scene;
          glbRoot.scale.set(...meta.scale);
          glbRoot.position.set(0, -meta.targetDimensions[1] * 0.5, 0);
          const texLoader = new T.TextureLoader();
          applyProductMaterialOverrides(glbRoot, meta, (url, opts) => {
            const t = texLoader.load(url);
            t.colorSpace = opts.colorSpace;
            t.flipY = opts.flipY;
            return t;
          });
          mesh.visible = false;
          pivot.add(glbRoot);
        });
      })
      .catch(() => {});

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let pinchDist = 0;
    const activeTouches = new Map();
    const dom = renderer.domElement;

    const onDown = (e) => {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size === 2) {
        const pts = [...activeTouches.values()];
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        dragging = false;
        return;
      }
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e) => {
      if (activeTouches.has(e.pointerId)) {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (activeTouches.size === 2) {
        const pts = [...activeTouches.values()];
        const nextDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchDist > 0) {
          dist = Math.max(0.5, Math.min(1.5, dist - (nextDist - pinchDist) * 0.004));
        }
        pinchDist = nextDist;
        return;
      }
      if (!dragging) return;
      rotY += (e.clientX - lastX) * 0.012;
      rotX = Math.max(-0.8, Math.min(0.8, rotX + (e.clientY - lastY) * 0.01));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = (e) => {
      activeTouches.delete(e.pointerId);
      if (activeTouches.size < 2) pinchDist = 0;
      if (activeTouches.size === 0) dragging = false;
    };
    const onWheel = (e) => {
      e.preventDefault();
      dist = Math.max(0.5, Math.min(1.5, dist + e.deltaY * 0.001));
    };

    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    let frame = 0;
    const renderLoop = () => {
      if (!dragging && activeTouches.size === 0) rotY += 0.006;
      pivot.rotation.set(rotX, rotY, 0);
      cam.position.set(0, 0.05, dist);
      cam.lookAt(0, 0, 0);
      renderer.render(scene, cam);
      frame = requestAnimationFrame(renderLoop);
    };
    frame = requestAnimationFrame(renderLoop);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      dom.removeEventListener("wheel", onWheel);
      renderer.dispose();
      mesh.clear?.();
    };
  }, [product]);

  if (!product) return null;
  const dimsText = product.dims
    ? `${Math.round(product.dims[0] * 100)} × ${Math.round(product.dims[1] * 100)} × ${Math.round(product.dims[2] * 100)} cm`
    : "Standard shelf pack";

  return (
    <div className="inspector">
      <div className="inspectorCanvas" ref={mountRef} title="Drag to rotate · Scroll to zoom" />
      <p className="inspectorHint">Drag to rotate 360° · Scroll to zoom</p>
      <div className="inspectorMeta">
        <div>
          <small>{department?.name || "Department"}</small>
          <h3>{product.name}</h3>
        </div>
        <strong className="inspectorPrice">{money(product.price)}</strong>
      </div>
      <dl className="inspectorSpecs">
        <div>
          <dt>Pack size</dt>
          <dd>{product.unit || "1 unit"}</dd>
        </div>
        <div>
          <dt>Dimensions</dt>
          <dd>{dimsText}</dd>
        </div>
        <div>
          <dt>Barcode</dt>
          <dd>{product.barcode}</dd>
        </div>
        {inBasketCount > 0 && (
          <div>
            <dt>In trolley</dt>
            <dd>{inBasketCount}</dd>
          </div>
        )}
        {product.description && (
          <div>
            <dt>Description</dt>
            <dd>{product.description}</dd>
          </div>
        )}
        {product.ingredients && (
          <div>
            <dt>Ingredients</dt>
            <dd>{product.ingredients}</dd>
          </div>
        )}
        {product.nutrition && (
          <div>
            <dt>Nutrition</dt>
            <dd>{typeof product.nutrition === "string" ? product.nutrition : JSON.stringify(product.nutrition)}</dd>
          </div>
        )}
      </dl>
      <div className="inspectorActions" style={{ display: "flex", gap: "10px" }}>
        <button className="action" disabled={busy} onClick={() => onAdd(product.id)}>
          Add to trolley · {money(product.price)}
        </button>
        {onReturn && (
          <button
            className="action secondary"
            disabled={busy}
            onClick={() => onReturn(product.id)}
          >
            Return to shelf
          </button>
        )}
      </div>
    </div>
  );
}
