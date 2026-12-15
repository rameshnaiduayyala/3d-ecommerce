import * as T from "three";

export const CHARACTER_STATES = [
  "idle",
  "walk",
  "turn",
  "trolley_push",
  "reach_high",
  "reach_middle",
  "bend_down",
  "product_inspect",
  "product_place",
];

const CLIP_ALIASES = {
  idle: ["idle", "Idle", "standing"],
  walk: ["walk", "Walk", "walking"],
  turn: ["turn", "Turn", "turn_left", "turn_right"],
  trolley_push: ["trolley_push", "push_trolley", "PushTrolley", "walk"],
  reach_high: ["reach_high", "reach", "ReachHigh"],
  reach_middle: ["reach_middle", "reach", "ReachMiddle"],
  bend_down: ["bend_down", "bend", "crouch", "BendDown"],
  product_inspect: ["product_inspect", "inspect", "ProductInspect", "idle"],
  product_place: ["product_place", "place", "pickup", "ProductPlace"],
};

function findBone(root, candidates) {
  let found = null;
  root.traverse((obj) => {
    if (found || !obj.isBone) return;
    const lower = obj.name.toLowerCase();
    if (candidates.some((c) => lower.includes(c))) found = obj;
  });
  return found;
}

/**
 * Production THREE.AnimationMixer state machine + 2-bone arm IK controller
 * for a commercially licensed rigged humanoid GLB (/assets/characters/shopper_rigged.glb).
 */
export async function createCharacterController({
  rig,
  assets,
  url = "/assets/characters/shopper_rigged.glb",
  onMissingAsset,
}) {
  const gltf = await assets.tryLoadGLB(url);
  if (!gltf) {
    const missingInfo = {
      url,
      requiredClips: CHARACTER_STATES,
      reason:
        "External rigged humanoid GLB not found. Provide a commercially licensed rigged human GLB with idle, walk, turn, trolley_push, reach_high, reach_middle, bend_down, product_inspect, and product_place animations.",
    };
    onMissingAsset?.(missingInfo);
    return null;
  }

  const model = gltf.scene;
  model.name = "HumanShopper_Rigged";
  model.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  rig.add(model);

  const mixer = new T.AnimationMixer(model);
  const actions = new Map();

  for (const state of CHARACTER_STATES) {
    const aliases = CLIP_ALIASES[state] || [state];
    const clip = gltf.animations?.find((c) =>
      aliases.some((a) => c.name.toLowerCase() === a.toLowerCase()),
    );
    if (clip) {
      actions.set(state, mixer.clipAction(clip));
    }
  }

  // Locate arm bones for runtime IK toward trolley handles & product targets
  const bones = {
    leftShoulder: findBone(model, ["leftarm", "upperarm_l", "arm_l"]),
    leftForearm: findBone(model, ["leftforearm", "forearm_l", "lowerarm_l"]),
    leftHand: findBone(model, ["lefthand", "hand_l"]),
    rightShoulder: findBone(model, ["rightarm", "upperarm_r", "arm_r"]),
    rightForearm: findBone(model, ["rightforearm", "forearm_r", "lowerarm_r"]),
    rightHand: findBone(model, ["righthand", "hand_r"]),
    head: findBone(model, ["head"]),
  };

  let currentState = "idle";
  if (actions.has("idle")) {
    actions.get("idle").play();
  }

  function transitionTo(nextState, fadeDuration = 0.2) {
    if (nextState === currentState || !actions.has(nextState)) return;
    const prev = actions.get(currentState);
    const next = actions.get(nextState);
    next.reset().setEffectiveWeight(1).play();
    if (prev) prev.crossFadeTo(next, fadeDuration, true);
    currentState = nextState;
  }

  const tmpTarget = new T.Vector3();
  const tmpShoulder = new T.Vector3();

  function aimArmToward(shoulderBone, forearmBone, worldTarget, weight) {
    if (!shoulderBone || !worldTarget || weight <= 0.01) return;
    shoulderBone.getWorldPosition(tmpShoulder);
    tmpTarget.copy(worldTarget).sub(tmpShoulder);
    const dist = tmpTarget.length();
    if (dist < 0.05) return;
    const pitch = Math.atan2(tmpTarget.y, Math.hypot(tmpTarget.x, tmpTarget.z));
    shoulderBone.rotation.x = T.MathUtils.lerp(shoulderBone.rotation.x, -pitch * 0.65, weight);
    if (forearmBone) {
      forearmBone.rotation.x = T.MathUtils.lerp(forearmBone.rotation.x, -0.45 * weight, weight);
    }
  }

  function update({
    dt,
    speedMag = 0,
    walkSpeed = 1.4,
    yawDelta = 0,
    pushing = true,
    reachStage = null,
    reachTargetWorld = null,
    bend = 0,
    inspecting = false,
    cameraMode = "fpp",
    trolleyHandles = null,
  }) {
    // Prevent body/camera clipping in first-person mode
    model.visible = cameraMode === "tpp";
    if (!model.visible) return;

    // Select animation state
    let nextState = "idle";
    if (inspecting) nextState = "product_inspect";
    else if (reachStage === "high") nextState = "reach_high";
    else if (reachStage === "middle") nextState = "reach_middle";
    else if (reachStage === "place") nextState = "product_place";
    else if (bend > 0.5) nextState = "bend_down";
    else if (speedMag > 0.08) nextState = pushing ? "trolley_push" : "walk";
    else if (Math.abs(yawDelta) > 0.8) nextState = "turn";

    transitionTo(nextState, 0.2);

    // Synchronize walking animation playback speed with actual movement velocity
    const activeAction = actions.get(currentState);
    if (activeAction && (currentState === "walk" || currentState === "trolley_push")) {
      activeAction.timeScale = Math.max(0.4, speedMag / Math.max(0.2, walkSpeed));
    } else if (activeAction) {
      activeAction.timeScale = 1.0;
    }

    mixer.update(dt);

    // Apply runtime IK for trolley handle attachment or product reach
    if (reachTargetWorld && (reachStage === "high" || reachStage === "middle" || reachStage === "place")) {
      aimArmToward(bones.rightShoulder, bones.rightForearm, reachTargetWorld, 0.85);
    } else if (pushing && trolleyHandles) {
      aimArmToward(bones.leftShoulder, bones.leftForearm, trolleyHandles.left, 0.75);
      aimArmToward(bones.rightShoulder, bones.rightForearm, trolleyHandles.right, 0.75);
    }
  }

  return {
    model,
    mixer,
    update,
    dispose: () => {
      mixer.stopAllAction();
      model.removeFromParent();
    },
  };
}
