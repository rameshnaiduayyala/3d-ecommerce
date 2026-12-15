import * as T from "three";

const clamp01 = (value) => Math.max(0, Math.min(1, Number(value) || 0));

/** Small, file-free soundscape that starts only after a shopper gesture. */
export function createStoreAudio(cam) {
  let listener = null;
  let ctx = null;
  let master = null;
  let sfxBus = null;
  let musicBus = null;
  let insideBus = null;
  let outsideBus = null;
  let rollGain = null;
  let noiseBuffer = null;
  let started = false;
  let disposed = false;
  let muted = false;
  let inside = false;
  let checkoutDistance = Infinity;
  let sfxVolume = 0.7;
  let musicVolume = 0.25;
  let stepToggle = false;
  let lastDoorTime = -Infinity;
  let lastStepTime = -Infinity;
  let lastRollTarget = 0;
  let ambienceTimer = null;
  let musicTimer = null;
  const loops = [];

  function applyGains() {
    if (!ctx) return;
    const now = ctx.currentTime;
    master.gain.setTargetAtTime(muted || document.hidden ? 0 : 0.68, now, 0.04);
    sfxBus.gain.setTargetAtTime(sfxVolume, now, 0.04);
    musicBus.gain.setTargetAtTime(musicVolume * (inside ? 1 : 0.03), now, 0.1);
    insideBus.gain.setTargetAtTime(inside ? 1 : 0.025, now, 0.5);
    outsideBus.gain.setTargetAtTime(inside ? 0.035 : 1, now, 0.5);
  }

  function makeNoiseBuffer() {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function loopNoise(output, type, frequency, q, volume) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(output);
    source.start();
    loops.push(source);
    return gain;
  }

  function loopHum(output, frequency, volume) {
    const oscillator = ctx.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    oscillator.connect(gain).connect(output);
    oscillator.start();
    loops.push(oscillator);
  }

  function tone(frequency, duration, volume, type = "sine", delay = 0, output = sfxBus) {
    if (!started || muted || sfxVolume <= 0.01 || !ctx) return;
    const at = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + Math.min(0.008, duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(gain).connect(output);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(at);
    oscillator.stop(at + duration + 0.01);
  }

  function noiseBurst({ duration = 0.12, volume = 0.05, frequency = 500, type = "bandpass", q = 0.8, delay = 0, output = sfxBus } = {}) {
    if (!started || muted || sfxVolume <= 0.01 || !ctx) return;
    const at = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + Math.min(0.018, duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter).connect(gain).connect(output);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    source.start(at, Math.random() * 1.5);
    source.stop(at + duration + 0.01);
  }

  function playScanner(volume = 0.11, output = sfxBus) {
    tone(1460, 0.085, volume, "square", 0, output);
    tone(1730, 0.055, volume * 0.35, "sine", 0.018, output);
  }

  function scheduleDistantCheckout() {
    if (disposed) return;
    if (started && inside && !muted && checkoutDistance < 18) {
      const distanceGain = Math.max(0.12, 1 - checkoutDistance / 20);
      playScanner(0.018 * distanceGain, insideBus);
      if (Math.random() < 0.22) {
        noiseBurst({ duration: 0.07, volume: 0.012 * distanceGain, frequency: 800, delay: 0.24, output: insideBus });
      }
    }
    ambienceTimer = setTimeout(scheduleDistantCheckout, 5500 + Math.random() * 10500);
  }

  function scheduleMusicPad() {
    if (!started || muted || musicVolume <= 0.01 || document.hidden) return;
    const chords = [
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
      [164.81, 220.0, 261.63],
      [174.61, 220.0, 293.66],
    ];
    const chord = chords[Math.floor(ctx.currentTime / 8) % chords.length];
    const at = ctx.currentTime;
    for (const frequency of chord) {
      const oscillator = ctx.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(0.012, at + 1.6);
      gain.gain.linearRampToValueAtTime(0.0001, at + 7.6);
      oscillator.connect(gain).connect(musicBus);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(at);
      oscillator.stop(at + 7.7);
    }
  }

  function ensureStarted() {
    if (disposed) return;
    if (started) {
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return;
    }
    try {
      listener = new T.AudioListener();
      cam?.add?.(listener);
      ctx = listener.context;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      master = ctx.createGain();
      sfxBus = ctx.createGain();
      musicBus = ctx.createGain();
      insideBus = ctx.createGain();
      outsideBus = ctx.createGain();
      master.connect(ctx.destination);
      sfxBus.connect(master);
      musicBus.connect(master);
      insideBus.connect(sfxBus);
      outsideBus.connect(sfxBus);
      noiseBuffer = makeNoiseBuffer();

      // Air-conditioning, refrigerator motor, and low indistinct shop activity.
      loopNoise(insideBus, "lowpass", 260, 0.5, 0.05);
      const murmur = loopNoise(insideBus, "bandpass", 680, 0.45, 0.018);
      const murmurLfo = ctx.createOscillator();
      murmurLfo.frequency.value = 0.21;
      const murmurDepth = ctx.createGain();
      murmurDepth.gain.value = 0.008;
      murmurLfo.connect(murmurDepth).connect(murmur.gain);
      murmurLfo.start();
      loops.push(murmurLfo);
      loopHum(insideBus, 58, 0.006);
      loopHum(insideBus, 116, 0.002);
      // Open-air plaza ambience outside the entrance.
      loopNoise(outsideBus, "lowpass", 520, 0.5, 0.04);
      // Rolling wheels are a separate loop so they stop with movement.
      rollGain = loopNoise(sfxBus, "bandpass", 420, 0.85, 0);

      started = true;
      applyGains();
      scheduleMusicPad();
      musicTimer = setInterval(scheduleMusicPad, 7800);
      ambienceTimer = setTimeout(scheduleDistantCheckout, 6000 + Math.random() * 6000);
      document.addEventListener("visibilitychange", applyGains);
    } catch {
      // Audio can be unavailable in headless browsers or restricted contexts.
      if (ambienceTimer) clearTimeout(ambienceTimer);
      if (musicTimer) clearInterval(musicTimer);
      for (const source of loops.splice(0)) {
        try { source.stop(); } catch { /* already stopped */ }
        source.disconnect();
      }
      master?.disconnect();
      listener?.gain?.disconnect();
      if (listener) cam?.remove?.(listener);
      listener = null;
      ctx = null;
      master = null;
      started = false;
    }
  }

  function playPickup() {
    ensureStarted();
    noiseBurst({ duration: 0.12, volume: 0.07, frequency: 1150 });
    tone(155, 0.085, 0.045, "sine", 0.055);
  }

  function playReturn() {
    ensureStarted();
    noiseBurst({ duration: 0.1, volume: 0.045, frequency: 900 });
    tone(125, 0.085, 0.055, "sine", 0.035);
  }

  function playDoor(distance = 0) {
    if (!started || !ctx || ctx.currentTime - lastDoorTime < 0.65) return;
    lastDoorTime = ctx.currentTime;
    const gain = Math.max(0.15, 1 - distance / 14);
    noiseBurst({ duration: 0.33, volume: 0.05 * gain, frequency: 650, q: 0.5 });
    tone(880, 0.1, 0.055 * gain, "sine", 0.06);
    tone(1175, 0.14, 0.04 * gain, "sine", 0.13);
  }

  function dispose() {
    disposed = true;
    if (ambienceTimer) clearTimeout(ambienceTimer);
    if (musicTimer) clearInterval(musicTimer);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", applyGains);
    }
    for (const source of loops) {
      try { source.stop(); } catch { /* already stopped */ }
      source.disconnect();
    }
    master?.disconnect();
    listener?.gain?.disconnect();
    if (listener) cam?.remove?.(listener);
  }

  return {
    unlock: ensureStarted,
    setEnvironment({ inside: nextInside = false, checkoutDistance: nextDistance = Infinity } = {}) {
      const changed = inside !== nextInside;
      inside = nextInside;
      checkoutDistance = nextDistance;
      if (changed && started) applyGains();
    },
    setMoving(isMoving, speedNorm = 1) {
      if (!rollGain || !ctx) return;
      const target = isMoving ? 0.025 + 0.018 * clamp01(speedNorm) : 0;
      if (Math.abs(target - lastRollTarget) < 0.003) return;
      lastRollTarget = target;
      rollGain.gain.cancelScheduledValues(ctx.currentTime);
      rollGain.gain.setTargetAtTime(target, ctx.currentTime, 0.07);
    },
    playFootstep(speedNorm = 0.7) {
      if (!started || !ctx || ctx.currentTime - lastStepTime < 0.24) return;
      lastStepTime = ctx.currentTime;
      stepToggle = !stepToggle;
      const strength = Math.max(0.4, clamp01(speedNorm));
      noiseBurst({ duration: 0.09, volume: 0.095 * strength, frequency: inside ? 190 : 125, q: 0.7 });
      tone(stepToggle ? 92 : 104, 0.065, 0.018 * strength);
    },
    playPickup,
    playPick: playPickup,
    playReturn,
    playDoor,
    playScanner: () => { ensureStarted(); playScanner(); },
    playClick() {
      ensureStarted();
      noiseBurst({ duration: 0.025, volume: 0.045, frequency: 1700, q: 1.2 });
    },
    playSuccess() {
      ensureStarted();
      tone(523.25, 0.12, 0.09, "triangle");
      tone(659.25, 0.12, 0.09, "triangle", 0.1);
      tone(783.99, 0.18, 0.09, "triangle", 0.2);
    },
    setMuted(next) { muted = !!next; if (started) applyGains(); },
    setSfxVolume(value) { sfxVolume = clamp01(value); if (started) applyGains(); },
    setMusicVolume(value) { musicVolume = clamp01(value); if (started) applyGains(); },
    getVolumes: () => ({ muted, sfxVolume, musicVolume, started }),
    dispose,
  };
}
