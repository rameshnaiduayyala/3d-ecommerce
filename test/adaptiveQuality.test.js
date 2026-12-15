import test from "node:test";
import assert from "node:assert/strict";
import { createAdaptiveQualityController } from "../engine/adaptiveQuality.js";

test("adaptive quality downgrades and upgrades with hysteresis and cooldown", () => {
  const ctrl = createAdaptiveQualityController({
    initialMode: "auto",
    initialLevelIndex: 2, // balanced
    cooldownMs: 4000,
    downgradeFramesRequired: 10,
    upgradeFramesRequired: 15,
  });

  // Feed 30 slow frames (32ms ~ 31 FPS) starting at t=5000 -> should downgrade once to medium (0.85x)
  let downgraded = false;
  for (let i = 0; i < 30; i++) {
    const res = ctrl.recordFrame(32, 5000 + i * 32);
    if (res.changed) downgraded = true;
  }
  assert.equal(downgraded, true);
  assert.equal(ctrl.getState().tier, "medium");
  assert.equal(ctrl.getState().renderScale, 0.85);
  assert.match(ctrl.getState().lastDecision, /Auto downgrade -> medium/);

  // Immediate slow frames during 4000ms cooldown must NOT trigger another downgrade
  for (let i = 0; i < 15; i++) {
    const res = ctrl.recordFrame(35, 6200 + i * 35);
    assert.equal(res.changed, false);
  }
  assert.equal(ctrl.getState().tier, "medium");

  // Feed fast frames (14ms ~ 71 FPS) after cooldown -> should upgrade back to balanced (100%)
  let upgraded = false;
  for (let i = 0; i < 40; i++) {
    const res = ctrl.recordFrame(14, 11000 + i * 16);
    if (res.changed) upgraded = true;
  }
  assert.equal(upgraded, true);
  assert.equal(ctrl.getState().tier, "balanced");
  assert.equal(ctrl.getState().renderScale, 1.0);
});

test("manual graphics presets are preserved and never overridden by adaptive quality", () => {
  const ctrl = createAdaptiveQualityController({
    initialMode: "high",
    downgradeFramesRequired: 5,
  });
  for (let i = 0; i < 40; i++) {
    const res = ctrl.recordFrame(45, 10000 + i * 45);
    assert.equal(res.changed, false);
  }
  assert.equal(ctrl.getState().mode, "high");
  assert.equal(ctrl.getState().tier, "high");
  assert.match(ctrl.getState().lastDecision, /Manual preset: high/);
});
