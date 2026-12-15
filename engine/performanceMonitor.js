export function createPerformanceMonitor() {
  const timing = {
    avgTickMs: 0,
    avgSimMs: 0,
    avgCamRayMs: 0,
    avgRenderMs: 0,
  };

  const ema = (prev, val) => (prev ? prev * 0.9 + val * 0.1 : val);

  function record({ tickMs, simMs, camRayMs, renderMs }) {
    if (tickMs != null) timing.avgTickMs = ema(timing.avgTickMs, tickMs);
    if (simMs != null) timing.avgSimMs = ema(timing.avgSimMs, simMs);
    if (camRayMs != null) timing.avgCamRayMs = ema(timing.avgCamRayMs, camRayMs);
    if (renderMs != null) timing.avgRenderMs = ema(timing.avgRenderMs, renderMs);
  }

  function getSnapshot(renderer, lighting) {
    const base = lighting?.getDebugParams?.() ?? {
      exposure: renderer.toneMappingExposure,
      shadows: renderer.shadowMap.enabled,
    };
    return {
      ...base,
      calls: base.mainCalls ?? renderer.info.render.calls,
      triangles: base.mainTriangles ?? renderer.info.render.triangles,
      textures: renderer.info.memory.textures,
      geometries: renderer.info.memory.geometries,
      cpuTickMs: +timing.avgTickMs.toFixed(2),
      cpuSimMs: +timing.avgSimMs.toFixed(2),
      cpuCamRayMs: +timing.avgCamRayMs.toFixed(2),
      cpuRenderMs: +timing.avgRenderMs.toFixed(2),
    };
  }

  return { record, getSnapshot };
}
