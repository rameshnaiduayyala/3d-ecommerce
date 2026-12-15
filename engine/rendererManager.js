import * as T from "three";

export function createRendererManager(host, { onResize } = {}) {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0, 0);
  host.append(renderer.domElement);

  function resize() {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    onResize?.(w, h);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  function dispose() {
    ro.disconnect();
    renderer.domElement.remove();
    renderer.forceContextLoss?.();
    renderer.dispose();
  }

  return { renderer, canvas: renderer.domElement, resize, dispose };
}
