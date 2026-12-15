import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createSharedProductBoxGeometry } from "../features/products/productBox.js";
import { pickProductFromChunks } from "../features/store/productPicking.js";
import { firstPersonControls } from "../engine/controlsManager.js";

function makeChunkSetup() {
  const geo = createSharedProductBoxGeometry();
  const im = new T.InstancedMesh(geo, new T.MeshStandardMaterial(), 2);
  const dummy = new T.Object3D();

  const placements = [
    { id: "sku-near", pos: new T.Vector3(0, 1.0, -2.0), taken: false },
    { id: "sku-far", pos: new T.Vector3(0, 1.0, -8.5), taken: false },
  ];

  placements.forEach((p, idx) => {
    dummy.position.copy(p.pos);
    dummy.scale.set(0.2, 0.28, 0.08);
    dummy.updateMatrix();
    im.setMatrixAt(idx, dummy.matrix);
  });
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingBox();
  im.computeBoundingSphere();
  im.updateMatrixWorld(true);

  const batch = {
    activeInstances: 2,
    lod0: [],
    lod1: [im],
    lod2: [],
    placements,
  };
  im.userData.batch = batch;

  const chunk = {
    visibleInFrustum: true,
    activeInstances: 2,
    boundingBox: im.boundingBox.clone(),
    batches: [batch],
  };

  return { chunk, placements };
}

test("pickProductFromChunks picks visible products with Vector3 camPos and numeric maxReach fallback", () => {
  const { chunk, placements } = makeChunkSetup();
  const cam = new T.PerspectiveCamera(68, 16 / 9, 0.035, 90);
  cam.position.set(0, 1.14, 0);
  cam.lookAt(0, 1.14, -2.0);
  cam.updateMatrixWorld(true);

  const ray = new T.Raycaster();
  ray.setFromCamera(new T.Vector2(0, 0), cam);

  const rigPos = new T.Vector3(0, 0, 0);
  const hit = pickProductFromChunks({
    raycaster: ray,
    chunkList: [chunk],
    camPosOrMaxDist: cam.position.clone(),
    rigPos,
    maxReachDist: 6.0,
  });
  assert.equal(hit?.placement?.id, "sku-near");

  // Fallback signature (raycaster, maxReachDist, rigPos) must still enforce reach without NaN
  placements[0].taken = true;
  const farHitRejected = pickProductFromChunks({
    raycaster: ray,
    chunkList: [chunk],
    camPosOrMaxDist: 6.0,
    rigPos,
  });
  assert.equal(farHitRejected, null);

  const farHitAllowed = pickProductFromChunks({
    raycaster: ray,
    chunkList: [chunk],
    camPosOrMaxDist: 10.0,
    rigPos,
  });
  assert.equal(farHitAllowed?.placement?.id, "sku-far");
});

function createFakeEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, event) {
      for (const fn of listeners.get(type) || []) fn(event);
    },
  };
}

test("firstPersonControls keeps camera steady when hovering mouse to aim and refreshes target on click", () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;

  const docTarget = createFakeEventTarget();
  const winTarget = createFakeEventTarget();
  globalThis.document = {
    pointerLockElement: null,
    hidden: false,
    addEventListener: (t, f) => docTarget.addEventListener(t, f),
    exitPointerLock: () => {},
  };
  globalThis.window = {
    addEventListener: (t, f) => winTarget.addEventListener(t, f),
  };

  try {
    const canvasTarget = createFakeEventTarget();
    const canvas = {
      tabIndex: 0,
      setAttribute: () => {},
      focus: () => {},
      setPointerCapture: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 500 }),
      addEventListener: (t, f) => canvasTarget.addEventListener(t, f),
      requestPointerLock: () => {},
    };

    let targeted = false;
    let inspectCount = 0;
    let refreshCount = 0;

    const controls = firstPersonControls(canvas, {
      initialYaw: Math.PI,
      canMove: () => true,
      interact: () => {},
      inspect: () => {
        inspectCount += 1;
      },
      refreshTarget: () => {
        refreshCount += 1;
        targeted = controls.pointer.x > 0.3;
      },
      hasTarget: () => targeted,
    });

    const initialYaw = controls.yaw;
    const initialPitch = controls.pitch;

    // Hover mouse over canvas: pointer updates, camera must NOT swing away
    canvasTarget.dispatch("pointermove", { pointerType: "mouse", clientX: 250, clientY: 250 });
    canvasTarget.dispatch("pointermove", { pointerType: "mouse", clientX: 750, clientY: 125 });
    controls.update(0.1);

    assert.equal(controls.yaw, initialYaw);
    assert.equal(controls.pitch, initialPitch);
    assert.ok(Math.abs(controls.pointer.x - 0.5) < 1e-6);
    assert.ok(Math.abs(controls.pointer.y - 0.5) < 1e-6);

    // Clicking on a product synchronously refreshes target and triggers inspect
    canvasTarget.dispatch("pointerdown", {
      pointerType: "mouse",
      button: 0,
      clientX: 750,
      clientY: 125,
    });
    assert.equal(refreshCount, 1);
    assert.equal(inspectCount, 1);

    controls.dispose();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});
