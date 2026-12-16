/**
 * Lightweight startup stage profiler backed by performance.mark / performance.measure.
 */
const globalStages = Object.create(null);

export function recordGlobalInitStage(name, durationMs) {
  if (!name || !Number.isFinite(durationMs)) return;
  globalStages[name] = Number(durationMs.toFixed(1));
}

export function getGlobalInitStages() {
  return { ...globalStages };
}

export function createInitProfiler(prefix = "vanom") {
  const activeMarks = new Map();
  const stages = Object.create(null);
  const canPerf =
    typeof performance !== "undefined" &&
    typeof performance.mark === "function" &&
    typeof performance.measure === "function";

  function now() {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  function start(stage) {
    const startMark = `${prefix}:${stage}:start`;
    activeMarks.set(stage, { startMark, t0: now() });
    if (canPerf) {
      try {
        performance.mark(startMark);
      } catch {
        // Ignore duplicate or unsupported mark errors
      }
    }
  }

  function end(stage) {
    const rec = activeMarks.get(stage);
    if (!rec) return 0;
    activeMarks.delete(stage);
    let dur = Math.max(0, now() - rec.t0);
    if (canPerf) {
      const endMark = `${prefix}:${stage}:end`;
      const measureName = `${prefix}:${stage}`;
      try {
        performance.mark(endMark);
        const entry = performance.measure(measureName, rec.startMark, endMark);
        if (entry && Number.isFinite(entry.duration)) {
          dur = Math.max(0, entry.duration);
        }
      } catch {
        // Fallback to high-res timestamp delta
      }
    }
    stages[stage] = Number(dur.toFixed(1));
    return stages[stage];
  }

  function set(stage, ms) {
    if (Number.isFinite(ms)) stages[stage] = Number(ms.toFixed(1));
  }

  function snapshot() {
    return {
      ...globalStages,
      ...stages,
    };
  }

  return { start, end, set, snapshot };
}
