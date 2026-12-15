import * as T from "three";

/**
 * Invisible proximity trigger zone near the billing counter.
 * Activates immediately when player or trolley enters, and returns to
 * standby after a short configurable exit delay.
 */
export function createCheckoutTriggerZone({
  center = new T.Vector3(0, 0, 0),
  radius = 2.4,
  exitDelaySec = 1.2,
} = {}) {
  const zoneCenter = center.clone();
  let active = false;
  let exitTimer = 0;

  function isInside(pos) {
    if (!pos) return false;
    const dx = pos.x - zoneCenter.x;
    const dz = pos.z - zoneCenter.z;
    return dx * dx + dz * dz <= radius * radius && Math.abs(pos.y - zoneCenter.y) <= 2.5;
  }

  function update(dt, playerPos, trolleyPos = null) {
    const inside = isInside(playerPos) || isInside(trolleyPos);
    const prev = active;

    if (inside) {
      active = true;
      exitTimer = 0;
    } else if (active) {
      exitTimer += Math.max(0, dt);
      if (exitTimer >= exitDelaySec) {
        active = false;
        exitTimer = 0;
      }
    }

    return {
      active,
      entered: !prev && active,
      exited: prev && !active,
    };
  }

  function setCenter(nextCenter) {
    if (nextCenter) zoneCenter.copy(nextCenter);
  }

  return {
    update,
    setCenter,
    isActive: () => active,
    getCenter: () => zoneCenter,
  };
}
