import * as T from "three";

/**
 * Lightweight Web Audio procedural & positional audio engine.
 * Starts cleanly on first user gesture and requires zero external audio files.
 */
export function createStoreAudio(cam) {
  const listener = new T.AudioListener();
  cam.add(listener);

  let ctx = null;
  let master = null;
  let ambientGain = null;
  let rollGain = null;
  let muted = false;
  let started = false;

  function ensureStarted() {
    if (started) {
      if (ctx?.state === "suspended") ctx.resume().catch(() => {});
      return;
    }
    try {
      ctx = listener.context;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.45;
      master.connect(ctx.destination);

      // Subtle store HVAC / refrigerator ambient hum
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      ambientGain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.value = 64;
      filter.type = "lowpass";
      filter.frequency.value = 140;
      ambientGain.gain.value = 0.035;
      osc.connect(filter);
      filter.connect(ambientGain);
      ambientGain.connect(master);
      osc.start();

      // Subtle trolley wheel rolling noise
      const bufSize = ctx.sampleRate * 1.5;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;
      const rollFilter = ctx.createBiquadFilter();
      rollFilter.type = "bandpass";
      rollFilter.frequency.value = 260;
      rollFilter.Q.value = 1.8;
      rollGain = ctx.createGain();
      rollGain.gain.value = 0;
      noise.connect(rollFilter);
      rollFilter.connect(rollGain);
      rollGain.connect(master);
      noise.start();

      started = true;
    } catch {
      // AudioContext unavailable in headless/restricted environments
    }
  }

  function tone(freq, duration = 0.11, volume = 0.18, type = "sine") {
    if (muted || !ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + duration);
  }

  return {
    unlock: ensureStarted,
    setMoving(isMoving) {
      if (!rollGain || !ctx) return;
      rollGain.gain.setTargetAtTime(isMoving && !muted ? 0.045 : 0, ctx.currentTime, 0.08);
    },
    playPickup() {
      ensureStarted();
      tone(587.33, 0.09, 0.16, "triangle");
      setTimeout(() => tone(880, 0.12, 0.14, "triangle"), 60);
    },
    playScan() {
      ensureStarted();
      tone(1680, 0.085, 0.2, "square");
    },
    playDoor() {
      if (muted || !ctx || !master) return;
      tone(180, 0.22, 0.05, "sine");
    },
    setMuted(next) {
      muted = next;
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.45, ctx.currentTime, 0.05);
    },
    dispose() {
      cam.remove(listener);
    },
  };
}
