import React, { useEffect, useRef } from "react";
import * as T from "three";
import { createSharedProductBoxGeometry, createSingleProductBoxMesh, getProductImageUrl } from "./productBox.js";
import { disposeObject3D } from "../../engine/disposal.js";
import { resolveTextureUrl } from "../../utils/url.js";

export function ProductBoxPreview({ product }) {
  const hostRef = useRef(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !product) return;

    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 280, host.clientHeight || 220);
    renderer.outputColorSpace = T.SRGBColorSpace;
    host.append(renderer.domElement);

    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(42, (host.clientWidth || 280) / (host.clientHeight || 220), 0.05, 10);
    cam.position.set(0.28, 0.22, 0.42);
    cam.lookAt(0, 0.11, 0);

    scene.add(new T.HemisphereLight(0xf6f8fb, 0xbab4a8, 1.15));
    const key = new T.DirectionalLight(0xfff8ef, 1.35);
    key.position.set(1.2, 2.0, 1.5);
    scene.add(key);

    const geo = createSharedProductBoxGeometry();
    const loader = new T.TextureLoader();
    loader.setCrossOrigin("anonymous");
    const imgUrl = resolveTextureUrl(getProductImageUrl(product));
    const tex = imgUrl ? loader.load(imgUrl) : null;
    if (tex) {
      tex.colorSpace = T.SRGBColorSpace;
      tex.flipY = true;
    }

    const box = createSingleProductBoxMesh(product, geo, tex);
    box.scale.set(0.18, 0.25, 0.075);
    scene.add(box);

    let raf = 0;
    let last = performance.now();
    function tick(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      box.rotation.y += dt * 0.65;
      renderer.render(scene, cam);
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      disposeObject3D(box);
      geo.dispose();
      tex?.dispose?.();
      renderer.domElement.remove();
      renderer.forceContextLoss?.();
      renderer.dispose();
    };
  }, [product]);

  return (
    <div
      ref={hostRef}
      style={{ width: "100%", height: "100%", minHeight: 200 }}
      aria-label={`3D box preview for ${product?.name || "product"}`}
    />
  );
}
