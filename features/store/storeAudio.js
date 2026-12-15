import * as T from "three";

/**
 * Lightweight Web Audio procedural & distance-aware supermarket ambience engine.
 * Starts strictly on first user gesture and requires zero external audio files.
 */
export function createStoreAudio(cam) {
  let listener = null;

  let ctx = null;
  let master = null;
  let sfxBus = null;
  let musicBus = null;
  let ambientGain = null;
  let rollGain = null;
  let muted = false;
  let started = false;
  let sfxVolume = 0.7;
  let musicVolume = 0.25;
  let insideFactor = 0.45;
  let musicTimer = null;
  let stepToggle = 0;

  function applyGains() {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.setTargetAtTime(muted ? 0 : 0.65, now, 0.05);
    if (sfxBus) sfxBus.gain.setTargetAtTime(sfxVolume, now, 0.05);
    if (musicBus) musicBus.gain.setTargetAtTime(musicVolume * 0.14, now, 0.08);
    if (ambientGain) ambientGain.gain.setTargetAtTime(0.028 * insideFactor, now, 0.2);
  }

  function scheduleMusicPad() {
    if (!ctx || !musicBus || muted || musicVolume <= 0.01) return;
    const chords = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0],  // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0],  // G6
    ];
    const chord = chords[Math.floor(ctx.currentTime / 6) % chords.length];
    const now = ctx.currentTime;
    for (const freq of chord) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 1.6);
      g.gain.linearRampToValueAtTime(0.0001, now + 5.8);
      osc.connect(g);
      g.connect(musicBus);
      osc.start(now);
      osc.stop(now + 5.9);
    }
  }

  function ensureStarted() {
    if (started) {
      if (ctx?.state === "suspended") ctx.resume().catch(() => {});
      return;
    }
    try {
      if (!listener && typeof window !== "undefined") {
        listener = new T.AudioListener();
        cam?.add?.(listener);
      }
      ctx = listener?.context;
      if (!ctx) return;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});

      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.65;
      master.connect(ctx.destination);

      sfxBus = ctx.createGain();
      sfxBus.gain.value = sfxVolume;
      sfxBus.connect(master);

      musicBus = ctx.createGain();
      musicBus.gain.value = musicVolume * 0.14;
      const musicFilter = ctx.createBiquadFilter();
      musicFilter.type = "lowpass";
      musicFilter.frequency.value = 900;
      musicFilter.connect(musicBus);
      musicBus.connect(master);

      // Quiet commercial air-conditioning airflow + subtle 64Hz hum
      const hvacBufSize = ctx.sampleRate * 2;
      const hvacBuf = ctx.createBuffer(1, hvacBufSize, ctx.sampleRate);
      const hvacData = hvacBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < hvacBufSize; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.04 * white) / 1.04;
        hvacData[i] = lastOut * 2.2;
      }
      const hvacSrc = ctx.createBufferSource();
      hvacSrc.buffer = hvacBuf;
      hvacSrc.loop = true;
      const hvacFilter = ctx.createBiquadFilter();
      hvacFilter.type = "lowpass";
      hvacFilter.frequency.value = 320;
      ambientGain = ctx.createGain();
      ambientGain.gain.value = 0.028 * insideFactor;
      hvacSrc.connect(hvacFilter);
      hvacFilter.connect(ambientGain);
      ambientGain.connect(sfxBus);
      hvacSrc.start();

      // Trolley wheel rolling noise
      const rollBufSize = ctx.sampleRate * 1.5;
      const rollBuf = ctx.createBuffer(1, rollBufSize, ctx.sampleRate);
      const rollData = rollBuf.getChannelData(0);
      for (let i = 0; i < rollBufSize; i++) rollData[i] = Math.random() * 2 - 1;
      const rollSrc = ctx.createBufferSource();
      rollSrc.buffer = rollBuf;
      rollSrc.loop = true;
      const rollFilter = ctx.createBiquadFilter();
      rollFilter.type = "bandpass";
      rollFilter.frequency.value = 240;
      rollFilter.Q.value = 1.6;
      rollGain = ctx.createGain();
      rollGain.gain.value = 0;
      rollSrc.connect(rollFilter);
      rollFilter.connect(rollGain);
      rollGain.connect(sfxBus);
      rollSrc.start();

      started = true;
      scheduleMusicPad();
      musicTimer = setInterval(scheduleMusicPad, 5600);
    } catch {
      // AudioContext unavailable in headless/restricted environments
    }
  }

  function tone(freq, duration = 0.11, volume = 0.14, type = "sine") {
    if (muted || !ctx || !sfxBus || sfxVolume <= 0.01) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(sfxBus);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playPickup() {
    ensureStarted();
    tone(587.33, 0.08, 0.11, "triangle");
    setTimeout(() => tone(880, 0.1, 0.09, "triangle"), 55);
  }

  function playReturn() {
    ensureStarted();
    tone(740, 0.07, 0.08, "triangle");
    setTimeout(() => tone(523.25, 0.09, 0.07, "triangle"), 50);
  }

  function playClick() {
    ensureStarted();
    tone(980, 0.025, 0.08, "sine", 0);
  }

  function playSuccess() {
    ensureStarted();
    tone(523.25, 0.08, 0.14, "triangle", 0);
    tone(659.25, 0.08, 0.14, "triangle", 0.06);
    tone(783.99, 0.12, 0.14, "triangle", 0.12);
  }

  return {
    unlock: ensureStarted,
    setEnvironment({ inside = true } = {}) {
      insideFactor = inside ? 1.0 : 0.42;
      if (ambientGain && ctx) {
        ambientGain.gain.setTargetAtTime(0.028 * insideFactor, ctx.currentTime, 0.25);
      }
    },
    setMoving(isMoving, speedNorm = 1) {
      if (!rollGain || !ctx) return;
      const target = isMoving && !muted ? Math.min(0.045, 0.02 + 0.025 * speedNorm) : 0;
      rollGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
    },
    playFootstep(speedNorm = 0.7) {
      if (muted || !started || !ctx || !sfxBus || sfxVolume <= 0.01) return;
      stepToggle = 1 - stepToggle;
      const freq = stepToggle ? 118 : 132;
      tone(freq, 0.045, 0.028 * Math.max(0.4, Math.min(1, speedNorm)), "triangle");
    },
    playPickup,
    playPick: playPickup,
    playReturn,
    playClick,
    playSuccess,
    playDoor(distance = 0) {
      ensureStarted();
      if (muted || !ctx || !sfxBus) return;
      const atten = Math.max(0.2, 1 - distance / 14);
      tone(523.25, 0.07, 0.12 * atten, "triangle", 0);
      tone(659.25, 0.11, 0.10 * atten, "triangle", 0.06);
      tone(150, 0.22, 0.08 * atten, "sine", 0.02);
    },
    setMuted(next) {
      muted = !!next;
      applyGains();
    },
    setSfxVolume(val) {
      sfxVolume = Math.max(0, Math.min(1, Number(val) ?? 0.7));
      applyGains();
    },
    setMusicVolume(val) {
      musicVolume = Math.max(0, Math.min(1, Number(val) ?? 0.25));
      applyGains();
    },
    getVolumes() {
      function playClick() {
    ensureStarted();
    tone(980, 0.025, 0.08, "sine", 0);
  }

  function playSuccess() {
    ensureStarted();
    tone(523.25, 0.08, 0.14, "triangle", 0);
    tone(659.25, 0.08, 0.14, "triangle", 0.06);
    tone(783.99, 0.12, 0.14, "triangle", 0.12);
  }

  return { muted, sfxVolume, musicVolume, started };
    },
    dispose() {
      if (musicTimer) clearInterval(musicTimer);
      if (listener) cam?.remove?.(listener);
    },
  };
}
