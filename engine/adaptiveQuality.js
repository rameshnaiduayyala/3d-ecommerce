export const ADAPTIVE_LEVELS = [
  { id: "low", tier: "low", renderScale: 0.72, shadowUpdateInterval: 0, postEnabled: false },
  { id: "medium", tier: "medium", renderScale: 0.85, shadowUpdateInterval: 4, postEnabled: false },
  { id: "balanced", tier: "balanced", renderScale: 1.0, shadowUpdateInterval: 2, postEnabled: false },
  { id: "high", tier: "high", renderScale: 1.0, shadowUpdateInterval: 1, postEnabled: true },
];

export function createAdaptiveQualityController({
  initialMode = "auto",
  initialLevelIndex = 2,
  cooldownMs = 4000,
  downgradeFrameMs = 22.0,
  upgradeFrameMs = 17.5,
  downgradeFramesRequired = 45,
  upgradeFramesRequired = 90,
} = {}) {
  let mode = initialMode || "auto";
  let levelIndex = Math.max(0, Math.min(ADAPTIVE_LEVELS.length - 1, initialLevelIndex));
  let avgFrameMs = 16.7;
  let slowStreak = 0;
  let fastStreak = 0;
  let lastChangeAt = -Infinity;
  let lastDecision =
    mode === "auto"
      ? `Auto initial: ${ADAPTIVE_LEVELS[levelIndex].tier} (${Math.round(ADAPTIVE_LEVELS[levelIndex].renderScale * 100)}%)`
      : `Manual preset: ${mode}`;

  function setMode(nextMode, now = 0) {
    mode = nextMode || "auto";
    slowStreak = 0;
    fastStreak = 0;
    lastChangeAt = now;
    if (mode === "auto") {
      lastDecision = `Auto active: ${ADAPTIVE_LEVELS[levelIndex].tier} (${Math.round(ADAPTIVE_LEVELS[levelIndex].renderScale * 100)}%)`;
    } else {
      lastDecision = `Manual preset: ${mode}`;
    }
  }

  function recordFrame(frameMs, now = 0) {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs >= 500) {
      return { changed: false, level: ADAPTIVE_LEVELS[levelIndex] };
    }
    avgFrameMs = avgFrameMs * 0.9 + frameMs * 0.1;

    if (mode !== "auto") {
      return { changed: false, level: ADAPTIVE_LEVELS[levelIndex] };
    }

    if (avgFrameMs > downgradeFrameMs) {
      slowStreak++;
      fastStreak = 0;
    } else if (avgFrameMs < upgradeFrameMs) {
      fastStreak++;
      slowStreak = 0;
    } else {
      // Hysteresis deadband: decay streaks without switching
      slowStreak = Math.max(0, slowStreak - 1);
      fastStreak = Math.max(0, fastStreak - 1);
    }

    const inCooldown = now - lastChangeAt < cooldownMs;
    if (inCooldown) {
      slowStreak = 0;
      fastStreak = 0;
      return { changed: false, level: ADAPTIVE_LEVELS[levelIndex] };
    }

    const fps = Math.round(1000 / Math.max(1, avgFrameMs));

    if (slowStreak >= downgradeFramesRequired && levelIndex > 0) {
      levelIndex -= 1;
      slowStreak = 0;
      fastStreak = 0;
      lastChangeAt = now;
      const lvl = ADAPTIVE_LEVELS[levelIndex];
      lastDecision = `Auto downgrade -> ${lvl.tier} (${Math.round(lvl.renderScale * 100)}%) at ${fps} FPS`;
      return { changed: true, level: lvl };
    }

    // Cap auto upgrades at balanced (index 2) to keep default preset fast without expensive post-processing
    if (fastStreak >= upgradeFramesRequired && levelIndex < 2) {
      levelIndex += 1;
      slowStreak = 0;
      fastStreak = 0;
      lastChangeAt = now;
      const lvl = ADAPTIVE_LEVELS[levelIndex];
      lastDecision = `Auto upgrade -> ${lvl.tier} (${Math.round(lvl.renderScale * 100)}%) at ${fps} FPS`;
      return { changed: true, level: lvl };
    }

    return { changed: false, level: ADAPTIVE_LEVELS[levelIndex] };
  }

  function getState() {
    const lvl = ADAPTIVE_LEVELS[levelIndex];
    return {
      mode,
      levelIndex,
      tier: mode === "auto" ? lvl.tier : mode,
      renderScale: mode === "auto" ? lvl.renderScale : 1.0,
      shadowUpdateInterval: mode === "auto" ? lvl.shadowUpdateInterval : 1,
      postEnabled: mode === "auto" ? lvl.postEnabled : mode === "high" || mode === "ultra",
      avgFrameMs: +avgFrameMs.toFixed(1),
      fps: Math.round(1000 / Math.max(1, avgFrameMs)),
      lastDecision,
    };
  }

  return { setMode, recordFrame, getState };
}
