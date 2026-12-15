import test from "node:test";
import assert from "node:assert/strict";
import { createStoreAudio } from "../features/store/storeAudio.js";

test("createStoreAudio starts inactive until user gesture and clamps independent SFX & music volumes", () => {
  const mockCam = { add() {}, remove() {} };
  const audio = createStoreAudio(mockCam);

  // Must not auto-start before user interaction
  assert.equal(audio.getVolumes().started, false);

  audio.setSfxVolume(1.5);
  audio.setMusicVolume(-0.2);
  assert.equal(audio.getVolumes().sfxVolume, 1);
  assert.equal(audio.getVolumes().musicVolume, 0);

  audio.setSfxVolume(0.65);
  audio.setMusicVolume(0.3);
  audio.setMuted(true);
  assert.deepEqual(audio.getVolumes(), {
    muted: true,
    sfxVolume: 0.65,
    musicVolume: 0.3,
    started: false,
  });

  // Safe no-op calls in headless environment
  audio.setEnvironment({ inside: true });
  audio.setMoving(true, 0.8);
  audio.playFootstep(0.8);
  audio.playDoor(2.5);
  audio.dispose();
});
