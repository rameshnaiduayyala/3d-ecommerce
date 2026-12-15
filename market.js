import * as T from "three";
import { planStore } from "./scene/layout.js";
import { v, pi, group, stock, batch } from "./scene/models.js";
import { createNavigation } from "./scene/navigation.js";
import { buildStore } from "./scene/building.js";
import { createShopper, createTrolley } from "./scene/shopper.js";
import { firstPersonControls } from "./scene/firstPerson.js";
import { createAssetManager } from "./scene/assets.js";
import { setupCinematicLighting } from "./scene/lighting.js";
import { createNPCs } from "./scene/npcs.js";
import { createStoreAudio } from "./scene/audio.js";

export function createMarket(host, ui, catalog) {
  const goods = catalog.products,
    layout = planStore(catalog.departments);
  const assets = createAssetManager();

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0, 0);
  host.append(renderer.domElement);

  const scene = new T.Scene(),
    set = group(scene),
    cam = new T.PerspectiveCamera(72, 1, 0.035, 90);
  scene.background = new T.Color("#c9dce0");
  scene.fog = new T.FogExp2("#dde4db", 0.015);

  const audio = createStoreAudio(cam);
  let lighting = null;
  setupCinematicLighting({ renderer, scene, assets, quality: "auto" }).then((l) => {
    lighting = l;
    ui.onQuality?.(l.activeTier);
  });

  // Render crisp 100x100 product thumbnails for UI panels
  const imgs = Object.create(null);
  renderer.setSize(100, 100, false);
  for (const p of goods) {
    const mini = new T.Scene();
    mini.add(new T.HemisphereLight(0xfff9ee, 0x9aa694, 2.2));
    const key = new T.DirectionalLight(0xfff0d6, 2.0);
    key.position.set(1.5, 2.5, 2.2);
    mini.add(key);
    const thumb = stock(mini, p, 0, 0, 0);
    if (["orange", "tomato", "roll"].includes(p.model)) {
      thumb.position.x = -0.08;
      stock(mini, p, 0.16, 0, 0.09, 0.84);
    }
    const tc = new T.OrthographicCamera(-0.39, 0.39, 0.39, -0.39, 0.01, 10);
    tc.position.set(0.7, 0.7, 1.2);
    tc.lookAt(0.02, p.model === "milk" ? 0.3 : 0.15, 0);
    renderer.render(mini, tc);
    imgs[p.id] = renderer.domElement.toDataURL();
  }
  ui.setImages(imgs);

  const blocks = [],
    targets = Object.create(null),
    hits = [],
    physical = [];
  const solid = (x, z, w, d) => blocks.push({ x, z, w, d });
  const { ex, ez, updateDoors, checkouts } = buildStore({
    set,
    scene,
    solid,
    targets,
    hits,
    layout,
  });
  batch(set);

  const npcs = createNPCs(scene, layout);

  const inventory = Object.create(null);
  set.traverse((item) => {
    if (item.userData.instances)
      (inventory[item.userData.stockId] ??= []).push(item);
  });

  function takeStock(id) {
    const available = inventory[id],
      hand = arms[0].getWorldPosition(new T.Vector3());
    available.sort(
      (a, b) =>
        b.position.distanceToSquared(hand) - a.position.distanceToSquared(hand),
    );
    const item = available.pop();
    for (const { m, i } of item.userData.instances) {
      m.setMatrixAt(i, new T.Matrix4().makeScale(0, 0, 0));
      m.instanceMatrix.needsUpdate = true;
    }
    return item.position.clone();
  }

  const shadow = new T.Mesh(
    new T.PlaneGeometry(100, 100),
    new T.ShadowMaterial({ opacity: 0.16 }),
  );
  shadow.rotation.x = -pi / 2;
  shadow.position.y = -0.004;
  shadow.receiveShadow = true;
  scene.add(shadow);

  // Start just outside the automatic sliding glass entrance doors on the apron
  const rig = group(scene, ex, 0, 5.4);
  rig.rotation.y = pi;
  const shopper = createShopper(rig);
  const { arms } = shopper;
  const { cart, wheels } = createTrolley(rig);

  let path = [],
    job = null,
    last = performance.now(),
    frame = 0,
    walkTime = 0,
    paused = false,
    cameraMode = "fpp",
    doorsWereOpen = false;
  const canvas = renderer.domElement;

  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const { walkable, findPath } = createNavigation({ layout, ex, blocks });
  function route(goal) {
    const next = findPath(rig.position, goal);
    path = next || [];
    return next !== null;
  }

  function collect(id) {
    if (job) return;
    audio.unlock();
    if (!inventory[id]?.length) {
      ui.say("This product is sold out");
      return;
    }
    const t = targets[id];
    if (!route(t.approach)) {
      path = [];
      ui.say("Move closer to this aisle");
      return;
    }
    job = { id, stage: "walk", elapsed: 0 };
    ui.setBusy(true);
    ui.onInspect(null);
    ui.say("Collecting " + catalog.byId.get(id).name.toLowerCase());
  }

  const destinations = new Map();
  for (const bay of layout.bays)
    if (!destinations.has(bay.department.id))
      destinations.set(bay.department.id, v(bay.x, 0, bay.z + 1.6));

  function locationName() {
    if (rig.position.z > 5.8) return "Parking lot";
    if (rig.position.z > 4.25) return "Store entrance";
    if (rig.position.z > 1.2 && rig.position.x < -1.0) return "Checkout lanes";
    let distance = 1.75,
      location = "Market floor";
    for (const bay of layout.bays) {
      const d = Math.hypot(
        Math.max(0, Math.abs(rig.position.x - bay.x) - bay.width / 2),
        rig.position.z - bay.z - 1.47,
      );
      if (d < distance) {
        distance = d;
        location = bay.department.name + " aisle";
      }
    }
    return location;
  }

  let current = "Store entrance";
  const updateLocation = () => {
    const l = locationName();
    if (l !== current) {
      current = l;
      ui.setLocation(l);
      const dept = catalog.departments.find((d) => l.startsWith(d.name));
      if (dept) assets.preloadDepartment(dept.id, dept.products);
    }
  };

  const input = firstPersonControls(canvas, {
    allowJump: false,
    onCapture: ui.onCapture,
    onCaptureError: () => ui.say("Mouse look is active. Cursor lock is unavailable."),
    canMove: () => !paused && !job,
    interact: () => {
      audio.unlock();
      if (!paused && focused && !job) collect(focused);
    },
    cancelRoute: () => (path = []),
  });

  let focused = null;
  const ray = new T.Raycaster(),
    camRay = new T.Raycaster(),
    upAxis = v(0, 1, 0);
  let eyeHeight = 1.62,
    jumpHeight = 0,
    verticalSpeed = 0;

  function cameraUpdate(moving) {
    const bob = moving ? 0.012 * Math.sin(walkTime) : 0;
    if (cameraMode === "tpp") {
      const yaw = rig.rotation.y,
        cosP = Math.cos(input.pitch),
        sinP = Math.sin(input.pitch),
        sinY = Math.sin(yaw),
        cosY = Math.cos(yaw);
      const shoulder = v(
        rig.position.x - cosY * 0.26,
        eyeHeight + jumpHeight + bob + 0.12,
        rig.position.z + sinY * 0.26,
      );
      const lookDir = v(sinY * cosP, sinP, cosY * cosP);
      const desired = shoulder.clone().addScaledVector(lookDir, -1.35);
      desired.x = Math.max(-7.1, Math.min(7.1, desired.x));
      desired.y = Math.max(0.28, desired.y);
      desired.z = Math.max(layout.back + 0.15, desired.z);
      const camVec = desired.clone().sub(shoulder);
      const camLen = camVec.length();
      if (camLen > 0.01) {
        camRay.set(shoulder, camVec.normalize());
        let maxDist = camLen;
        for (const b of blocks) {
          const occluder = new T.Box3(
            v(b.x - b.w / 2, 0, b.z - b.d / 2),
            v(b.x + b.w / 2, 1.85, b.z + b.d / 2),
          );
          const hitPt = camRay.ray.intersectBox(occluder, new T.Vector3());
          if (hitPt) {
            const d = hitPt.distanceTo(shoulder) - 0.18;
            if (d < maxDist) maxDist = Math.max(0.25, d);
          }
        }
        cam.position.copy(shoulder).addScaledVector(camRay.ray.direction, maxDist);
      } else {
        cam.position.copy(desired);
      }
      cam.rotation.order = "YXZ";
      cam.rotation.set(input.pitch, yaw - pi, 0, "YXZ");
    } else {
      cam.position.copy(
        rig.localToWorld(v(0, eyeHeight + jumpHeight + bob, -0.52)),
      );
      cam.rotation.order = "YXZ";
      cam.rotation.set(input.pitch, rig.rotation.y - pi, 0, "YXZ");
    }

    cam.updateMatrixWorld();
    ray.setFromCamera(input.pointer, cam);
    ray.far = cameraMode === "tpp" ? 4.5 : 3.0;
    const hit = ray.intersectObjects(hits, false)[0];
    let id =
      hit && hit.point.distanceTo(rig.position) <= 3.1
        ? hit.object.userData.id
        : null;
    if (
      id &&
      blocks.some((b) => {
        const occluder = new T.Box3(
          v(b.x - b.w / 2, 0, b.z - b.d / 2),
          v(b.x + b.w / 2, 1.85, b.z + b.d / 2),
        );
        const point = ray.ray.intersectBox(occluder, new T.Vector3());
        return point && point.distanceTo(cam.position) + 0.17 < hit.distance;
      })
    )
      id = null;
    if (job || paused) id = null;
    if (id !== focused) {
      focused = id;
      ui.onInspect(id);
    }
  }

  function face(dx, dz, dt) {
    const a = Math.atan2(dx, dz),
      d = Math.atan2(
        Math.sin(a - rig.rotation.y),
        Math.cos(a - rig.rotation.y),
      );
    rig.rotation.y += d * Math.min(1, dt * 12);
  }

  function tick(now) {
    const dt = Math.min(0.045, (now - last) / 1000);
    last = now;
    let moving = false;

    if (!paused && path.length) {
      const target = path[0],
        d = target.clone().sub(rig.position),
        dist = d.length();
      if (dist < 0.035) path.shift();
      else {
        d.multiplyScalar(Math.min(1, (2.45 * dt) / dist));
        rig.position.add(d);
        face(d.x, d.z, dt);
        moving = true;
      }
    } else if (!paused && !job) {
      const nextYaw = rig.rotation.y + input.consumeTurn();
      const p = rig.position;
      if (walkable(p.x, p.z, nextYaw)) rig.rotation.y = nextYaw;
      const { x, z } = input.movement();
      const delta = v(-x, 0, -z)
        .applyAxisAngle(upAxis, rig.rotation.y)
        .multiplyScalar(dt * input.speed);
      if (walkable(p.x + delta.x, p.z, rig.rotation.y)) {
        p.x += delta.x;
        moving = !!delta.x;
      }
      if (walkable(p.x, p.z + delta.z, rig.rotation.y)) {
        p.z += delta.z;
        moving = moving || !!delta.z;
      }
    }

    if (moving) {
      walkTime += dt * 9;
      updateLocation();
      for (const w of wheels) w.rotation.x += dt * 13;
    }
    audio.setMoving(moving && !paused);

    // Automatic sliding glass doors
    updateDoors(rig.position, dt);
    const doorNear = Math.hypot(rig.position.x - ex, rig.position.z - ez) < 2.9;
    if (doorNear !== doorsWereOpen) {
      doorsWereOpen = doorNear;
      if (doorNear) audio.playDoor();
    }

    // NPC updates
    if (!paused) npcs.update(dt);

    let reach = 0;
    const bend = input.crouched && !job ? 1 : 0;

    if (!paused && job && !path.length) {
      const t = targets[job.id];
      job.elapsed += dt;
      if (job.stage === "walk") {
        face(t.point.x - rig.position.x, t.point.z - rig.position.z, dt);
        reach = Math.min(1, job.elapsed / 0.35);
        if (job.elapsed > 0.39) {
          job.start = takeStock(job.id);
          job.mesh = stock(
            scene,
            catalog.byId.get(job.id),
            ...job.start.toArray(),
            0.74,
          );
          audio.playPickup();
          job.elapsed = 0;
          job.stage = "carry";
        }
      } else if (job.stage === "carry") {
        const f = Math.min(1, job.elapsed / 0.76),
          dest = cart.localToWorld(v(0, 1.37, 0));
        job.mesh.position.lerpVectors(job.start, dest, f);
        job.mesh.position.y += Math.sin(f * pi) * 0.36;
        reach = 1 - f;
        if (f === 1) {
          cart.attach(job.mesh);
          job.mesh.rotation.set(0, 0.48 * physical.length, 0);
          job.mesh.position.x = ((physical.length % 2) - 0.5) * 0.23;
          job.mesh.position.z = ((Math.floor(physical.length / 2) % 3) - 1) * 0.17;
          job.vy = 0;
          job.stage = "drop";
          job.elapsed = 0;
        }
      } else {
        job.vy -= 9.81 * dt;
        job.mesh.position.y += job.vy * dt;
        const base = 0.61 + Math.min(0.29, Math.floor(physical.length / 6) * 0.13);
        if (job.mesh.position.y <= base) {
          job.mesh.position.y = base;
          job.vy *= -0.21;
          if (Math.abs(job.vy) < 0.25) {
            physical.push({ id: job.id, mesh: job.mesh });
            ui.onCollect(job.id);
            job = null;
            ui.setBusy(false);
          }
        }
      }
    }

    shopper.updatePose({ moving, walkTime, pitch: input.pitch, reach, bend });

    if (!paused) {
      if (input.consumeJump() && !job && jumpHeight === 0) verticalSpeed = 3.4;
      verticalSpeed -= 9.81 * dt;
      jumpHeight = Math.max(0, jumpHeight + verticalSpeed * dt);
      if (jumpHeight === 0) verticalSpeed = 0;
      const targetHeight = input.crouched && !job ? 1.18 : 1.62;
      eyeHeight += (targetHeight - eyeHeight) * (1 - Math.exp(-12 * dt));
    }

    cameraUpdate(moving);
    renderer.render(scene, cam);
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);

  return {
    collect(id) {
      input.reset();
      collect(id);
    },
    visit(d) {
      if (!job && destinations.has(d)) route(destinations.get(d));
    },
    visitPoint(x, z) {
      if (!job) route(v(x, 0, z));
    },
    visitCheckout() {
      if (!job && checkouts.length) route(checkouts[0].point);
    },
    setCameraMode(mode) {
      cameraMode = mode === "tpp" ? "tpp" : "fpp";
      shopper.setCameraMode(cameraMode);
    },
    setQuality(q) {
      return lighting?.setQuality(q);
    },
    setMuted(m) {
      audio.setMuted(m);
    },
    playScan() {
      audio.playScan();
    },
    getFocusedId: () => focused,
    getMapSnapshot() {
      return {
        x: rig.position.x,
        z: rig.position.z,
        yaw: rig.rotation.y,
        back: layout.back,
        bays: layout.bays.map((b) => ({
          x: b.x,
          z: b.z,
          w: b.width,
          name: b.department.name,
          id: b.department.id,
        })),
        checkouts: checkouts.map((c) => ({ x: c.point.x, z: c.point.z })),
      };
    },
    pause(value) {
      paused = value;
      input.reset();
      if (value && document.pointerLockElement === canvas)
        document.exitPointerLock();
    },
    step: (key) => input.press(key),
    release: (key) => input.release(key),
    interact() {
      audio.unlock();
      if (focused && !job) collect(focused);
    },
    remove(id) {
      const i = physical.findIndex((p) => p.id === id);
      if (i >= 0) physical.splice(i, 1)[0].mesh.removeFromParent();
    },
    clear() {
      physical.splice(0).forEach((p) => p.mesh.removeFromParent());
    },
    dispose() {
      cancelAnimationFrame(frame);
      ro.disconnect();
      input.dispose();
      audio.dispose();
      lighting?.dispose();
      assets.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
