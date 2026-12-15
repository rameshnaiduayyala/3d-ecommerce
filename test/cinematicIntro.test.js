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
  assert.equal(getIntroSceneTitle(0.05), "Aerial Overview");
  assert.equal(getIntroSceneTitle(0.25), "Storefront");
  assert.equal(getIntroSceneTitle(0.45), "Entrance");
  assert.equal(getIntroSceneTitle(0.60), "Store Interior");
  assert.equal(getIntroSceneTitle(0.80), "Billing & Trolley");
  assert.equal(getIntroSceneTitle(0.95), "Start Shopping");
});

test("createCinematicIntro plays 16s sequence, triggers door opening, supports skip, and respects reduced-motion", () => {
  const cam = new T.PerspectiveCamera();
  const rig = new T.Group();
  rig.position.set(0, 0, 9);
  let doorUpdates = 0;
  const states = [];

  const intro = createCinematicIntro({
    cam,
    rig,
    doorController: { update: () => { doorUpdates += 1; } },
    getReducedMotion: () => false,
    onStateChange: (s) => states.push(s),
    durationSec: 16.0,
  });

  assert.equal(intro.start({ force: true, ex: 0, ez: 8 }), true);
  assert.equal(intro.isActive(), true);

  // Advance to entrance scene (t = 7s -> rawU = 0.4375)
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
