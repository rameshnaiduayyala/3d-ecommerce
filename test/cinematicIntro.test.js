import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { buildIntroCameraPaths, getIntroSceneTitle } from "../features/intro/cameraPaths.js";
import { createCinematicIntro } from "../features/intro/CinematicIntro.js";

test("buildIntroCameraPaths builds smooth CatmullRomCurve3 paths across all 6 scenes", () => {
  const { posCurve, lookCurve } = buildIntroCameraPaths({
    ex: 0,
    ez: 8,
    checkoutPos: new T.Vector3(-3, 0, 5),
    playerPos: new T.Vector3(0, 0, 9),
    playerYaw: Math.PI,
  });

  assert.ok(posCurve instanceof T.CatmullRomCurve3);
  assert.ok(lookCurve instanceof T.CatmullRomCurve3);
  assert.equal(getIntroSceneTitle(0.05), "Our Store");
  assert.equal(getIntroSceneTitle(0.25), "Reverse Reveal");
  assert.equal(getIntroSceneTitle(0.42), "Surrounding Environment");
  assert.equal(getIntroSceneTitle(0.55), "Store Entrance");
  assert.equal(getIntroSceneTitle(0.75), "Store Interior");
  assert.equal(getIntroSceneTitle(0.95), "Start Shopping");
});

test("createCinematicIntro faces storefront at frame 0, triggers door opening, supports skip, and respects reduced-motion", () => {
  const cam = new T.PerspectiveCamera();
  const rig = new T.Group();
  rig.position.set(0, 0, 10.5);
  let doorUpdates = 0;
  const states = [];

  const intro = createCinematicIntro({
    cam,
    rig,
    doorController: { update: () => { doorUpdates += 1; } },
    getReducedMotion: () => false,
    onStateChange: (s) => states.push(s),
    durationSec: 20.0,
  });

  assert.equal(intro.start({ force: true, ex: 0, ez: 8 }), true);
  assert.equal(intro.isActive(), true);
  // Frame 0 camera must already be in front of storefront looking -Z toward the store
  assert.ok(cam.position.z > 8);
  const fwd0 = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  assert.ok(fwd0.z < -0.5);

  // During exterior reverse dolly (t = 4s), camera must STILL look -Z toward the store (no 180 flip!)
  intro.update(4.0);
  const fwd2 = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  assert.ok(fwd2.z < -0.5, `Expected fwd2.z < -0.5, got ${fwd2.z}`);

  // Advance to entrance (t = 7s more -> 11s -> rawU = 0.55)
  intro.update(7.0);
  assert.ok(doorUpdates > 0);
  assert.equal(intro.isActive(), true);

  // Skip finishes immediately
  intro.skip();
  assert.equal(intro.isActive(), false);
  assert.equal(states[states.length - 1].active, false);

  // Reduced motion prevents auto-start
  const reduced = createCinematicIntro({
    cam,
    rig,
    getReducedMotion: () => true,
  });
  assert.equal(reduced.start(), false);
  assert.equal(reduced.isActive(), false);
});
