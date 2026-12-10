/**
 * Zero-asset procedural Web Audio soundscape with authentic 26-second Taj Mahal Dome Reverb:
 * - Outdoors: warm Agra breeze, distance-coupled reflecting pool water murmur, and time-of-day
 *   coupled morning birdsong / evening crickets.
 * - Indoors (Hasht-Bihisht Octagonal Chamber): renders a 26-second stereo exponential dome
 *   impulse response via OfflineAudioContext into a live ConvolverNode, smoothly crossfading
 *   outdoor ambience into hushed marble-chamber air while footsteps and subtle harmonic chimes
 *   echo hauntingly beneath the 24.5m vaulted inner dome.
 */
export interface SpatialAudioState {
  interiorFactor: number; // 0 = outdoors, 1 = inside Hasht-Bihisht tomb chamber
  poolProximity: number; // 0 = far from water, 1 = beside reflecting pool / Hawz
  walkSpeed: number; // m/s horizontal walk speed for subtle marble footsteps
}

export interface AmbientAudioHandle {
  isEnabled(): boolean;
  toggle(): Promise<boolean>;
  setTimeOfDay(t: number): void;
  updateSpatial(state: SpatialAudioState, dt: number): void;
  dispose(): void;
}

const DOME_REVERB_SECONDS = 26.0;

/**
 * Renders a genuine 26-second stereo marble-dome impulse response using OfflineAudioContext
 * (early octagonal wall reflections + dual-band exponential late tail with warm stone damping).
 */
async function renderTajDomeImpulseResponse(sampleRate: number): Promise<AudioBuffer> {
  const length = Math.floor(sampleRate * DOME_REVERB_SECONDS);
  const offline = new OfflineAudioContext(2, length, sampleRate);

  // Build deterministic dry impulse excitation buffer (early octagonal reflections + stereo diffuse tail)
  const rawBuf = offline.createBuffer(2, length, sampleRate);
  const left = rawBuf.getChannelData(0);
  const right = rawBuf.getChannelData(1);

  let s = 163201;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2.0 - 1.0;
  };

  // 1) Crisp early marble reflections matching 20.7m octagon span & 24.5m dome bounce
  const earlyTaps: Array<[number, number, number]> = [
    [0.017, 0.52, 0.36],
    [0.031, 0.38, 0.50],
    [0.048, 0.44, 0.42],
    [0.069, 0.35, 0.46],
    [0.094, 0.40, 0.34],
    [0.132, 0.36, 0.38],
    [0.178, 0.28, 0.31],
  ];
  for (const [sec, ampL, ampR] of earlyTaps) {
    const idx = Math.floor(sec * sampleRate);
    if (idx < length) {
      left[idx] += ampL;
      right[idx] += ampR;
    }
  }

  // 2) Long velvet 26-second exponential decay tail (RT60 ~ 25-28s inside real Agra marble chamber!)
  const invRate = 1.0 / sampleRate;
  const tauMain = 4.65; // e^(-26 / 4.65) ~ -48 dB tail over 26 seconds
  const tauSparkle = 1.85;
  let lpL = 0;
  let lpR = 0;

  for (let i = Math.floor(0.025 * sampleRate); i < length; i++) {
    const t = i * invRate;
    const attack = Math.min(1.0, (t - 0.025) / 0.14);
    const envSlow = Math.exp(-t / tauMain) * attack;
    const envFast = Math.exp(-t / tauSparkle) * attack;

    const wL = rand();
    const wR = rand();
    // Frequency-dependent marble air absorption: low resonant dome fundamentals linger longest
    lpL = lpL * 0.86 + wL * 0.14;
    lpR = lpR * 0.86 + wR * 0.14;

    left[i] += (lpL * envSlow * 0.58 + wL * envFast * 0.10) * 0.55;
    right[i] += (lpR * envSlow * 0.58 + wR * envFast * 0.10) * 0.55;
  }

  const src = offline.createBufferSource();
  src.buffer = rawBuf;

  // Warm marble dome modal resonance filter (~340 Hz body + gentle high shelf rolloff)
  const domeBody = offline.createBiquadFilter();
  domeBody.type = 'peaking';
  domeBody.frequency.value = 340;
  domeBody.Q.value = 1.2;
  domeBody.gain.value = 3.5;

  const stoneAirDamp = offline.createBiquadFilter();
  stoneAirDamp.type = 'lowpass';
  stoneAirDamp.frequency.value = 3400;
  stoneAirDamp.Q.value = 0.55;

  src.connect(domeBody);
  domeBody.connect(stoneAirDamp);
  stoneAirDamp.connect(offline.destination);
  src.start(0);

  return offline.startRendering();
}

export function createAmbientAudio(): AmbientAudioHandle {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let outdoorGain: GainNode | null = null;
  let indoorAirGain: GainNode | null = null;
  let windFilter: BiquadFilterNode | null = null;
  let fountainGain: GainNode | null = null;
  let domeConvolver: ConvolverNode | null = null;
  let domeWetGain: GainNode | null = null;

  let enabled = false;
  let initializing = false;
  let currentT = 0.72;
  let currentInterior = 0;
  let stepAccumulator = 0;
  let chirpTimer: number | null = null;
  let chimeTimer: number | null = null;

  function createNoiseBuffer(audioCtx: AudioContext, pink: boolean): AudioBuffer {
    const length = audioCtx.sampleRate * 4;
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (pink) {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;
      } else {
        data[i] = white * 0.18;
      }
    }
    return buffer;
  }

  function triggerMarbleFootstep(): void {
    if (!enabled || !ctx || !domeConvolver || !masterGain || currentInterior < 0.25) return;
    const now = ctx.currentTime;

    // Soft cushioned marble tap impulse (subdued heel resonance + faint stone click)
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const baseFreq = 145 + Math.random() * 35;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.055);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.055 * currentInterior, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

    const dryTap = ctx.createGain();
    dryTap.gain.value = 0.35;
    const sendReverb = ctx.createGain();
    sendReverb.gain.value = 0.85;

    osc.connect(env);
    env.connect(dryTap);
    dryTap.connect(masterGain);
    env.connect(sendReverb);
    sendReverb.connect(domeConvolver);

    osc.start(now);
    osc.stop(now + 0.08);
  }

  function scheduleOutdoorChirp(): void {
    if (!enabled || !ctx || !outdoorGain) return;
    const delayMs = 2400 + Math.random() * 5200;
    chirpTimer = window.setTimeout(() => {
      if (!enabled || !ctx || !outdoorGain) return;
      if (currentInterior < 0.7) {
        const now = ctx.currentTime;
        const isNight = currentT > 0.78;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isNight ? 'sine' : 'triangle';

        if (isNight) {
          const freq = 3650 + Math.random() * 480;
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(0.018, now + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        } else {
          const baseF = 1850 + Math.random() * 900;
          osc.frequency.setValueAtTime(baseF, now);
          osc.frequency.exponentialRampToValueAtTime(baseF * 1.28, now + 0.09);
          osc.frequency.exponentialRampToValueAtTime(baseF * 0.94, now + 0.22);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(0.024, now + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
        }

        osc.connect(gain);
        gain.connect(outdoorGain);
        osc.start(now);
        osc.stop(now + 0.32);
      }
      scheduleOutdoorChirp();
    }, delayMs);
  }

  function scheduleDomeHarmonicChime(): void {
    if (!enabled || !ctx || !domeConvolver) return;
    const delayMs = 8500 + Math.random() * 6500;
    chimeTimer = window.setTimeout(() => {
      if (!enabled || !ctx || !domeConvolver) return;
      if (currentInterior > 0.35) {
        const now = ctx.currentTime;
        // Reverent Mughal raga drone intervals (Sa, Pa, high Sa, Ga) echoing in the 26s dome!
        const notes = [220.0, 293.66, 329.63, 440.0, 554.37];
        const freq = notes[Math.floor(Math.random() * notes.length)];

        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        osc.type = 'sine';
        overtone.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        overtone.frequency.setValueAtTime(freq * 1.5, now);

        const gain = ctx.createGain();
        const peak = 0.028 * currentInterior;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.28);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

        const overGain = ctx.createGain();
        overGain.gain.value = 0.28;

        osc.connect(gain);
        overtone.connect(overGain);
        overGain.connect(gain);
        gain.connect(domeConvolver);

        osc.start(now);
        overtone.start(now);
        osc.stop(now + 1.9);
        overtone.stop(now + 1.9);
      }
      scheduleDomeHarmonicChime();
    }, delayMs);
  }

  async function initGraph(): Promise<void> {
    if (ctx || initializing) return;
    initializing = true;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();

      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.0001;
      masterGain.connect(audioCtx.destination);

      // Outdoor master bus
      outdoorGain = audioCtx.createGain();
      outdoorGain.gain.value = 1.0 - currentInterior * 0.88;
      outdoorGain.connect(masterGain);

      // Layer 1: Gentle Agra outdoor breeze
      const breezeSrc = audioCtx.createBufferSource();
      breezeSrc.buffer = createNoiseBuffer(audioCtx, true);
      breezeSrc.loop = true;

      windFilter = audioCtx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 340;
      windFilter.Q.value = 1.4;

      const lfo = audioCtx.createOscillator();
      lfo.frequency.value = 0.11;
      const lfoGain = audioCtx.createGain();
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain);
      lfoGain.connect(windFilter.frequency);
      lfo.start();

      const breezeGain = audioCtx.createGain();
      breezeGain.gain.value = 0.42;
      breezeSrc.connect(windFilter);
      windFilter.connect(breezeGain);
      breezeGain.connect(outdoorGain);
      breezeSrc.start();

      // Layer 2: Reflecting pool water-channel murmur (scales gently near Al-Kawthar pool!)
      const waterSrc = audioCtx.createBufferSource();
      waterSrc.buffer = createNoiseBuffer(audioCtx, false);
      waterSrc.loop = true;

      const waterFilter = audioCtx.createBiquadFilter();
      waterFilter.type = 'bandpass';
      waterFilter.frequency.value = 1850;
      waterFilter.Q.value = 0.75;

      fountainGain = audioCtx.createGain();
      fountainGain.gain.value = 0.055;
      waterSrc.connect(waterFilter);
      waterFilter.connect(fountainGain);
      fountainGain.connect(outdoorGain);
      waterSrc.start();

      // Layer 3: Hushed reverberant marble-chamber air tone
      const chamberAirSrc = audioCtx.createBufferSource();
      chamberAirSrc.buffer = createNoiseBuffer(audioCtx, true);
      chamberAirSrc.loop = true;

      const chamberFilter = audioCtx.createBiquadFilter();
      chamberFilter.type = 'lowpass';
      chamberFilter.frequency.value = 260;

      indoorAirGain = audioCtx.createGain();
      indoorAirGain.gain.value = 0.0001;
      chamberAirSrc.connect(chamberFilter);
      chamberFilter.connect(indoorAirGain);
      indoorAirGain.connect(masterGain);
      chamberAirSrc.start();

      // Layer 4: Authentic 26-second Taj Mahal Dome Stereo ConvolverNode Reverb!
      const irBuffer = await renderTajDomeImpulseResponse(audioCtx.sampleRate);
      domeConvolver = audioCtx.createConvolver();
      domeConvolver.buffer = irBuffer;
      domeConvolver.normalize = true;

      domeWetGain = audioCtx.createGain();
      domeWetGain.gain.value = 0.85;
      domeConvolver.connect(domeWetGain);
      domeWetGain.connect(masterGain);

      ctx = audioCtx;
    } finally {
      initializing = false;
    }
  }

  async function toggle(): Promise<boolean> {
    await initGraph();
    if (!ctx || !masterGain) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    enabled = !enabled;
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(masterGain.gain.value, now);
    masterGain.gain.linearRampToValueAtTime(enabled ? 0.58 : 0.0001, now + 0.45);
    if (enabled) {
      scheduleOutdoorChirp();
      scheduleDomeHarmonicChime();
    } else {
      if (chirpTimer !== null) {
        window.clearTimeout(chirpTimer);
        chirpTimer = null;
      }
      if (chimeTimer !== null) {
        window.clearTimeout(chimeTimer);
        chimeTimer = null;
      }
    }
    return enabled;
  }

  function setTimeOfDay(t: number): void {
    currentT = t;
    if (windFilter && ctx) {
      windFilter.frequency.setTargetAtTime(t > 0.78 ? 240 : 350, ctx.currentTime, 0.3);
    }
  }

  function updateSpatial(state: SpatialAudioState, dt: number): void {
    currentInterior = state.interiorFactor;
    if (!ctx || !enabled) return;

    const now = ctx.currentTime;
    if (outdoorGain) {
      // Smoothly attenuate outdoor breeze & birds as player steps through shadowed mausoleum threshold
      const targetOut = 1.0 - state.interiorFactor * 0.92;
      outdoorGain.gain.setTargetAtTime(targetOut, now, 0.25);
    }
    if (indoorAirGain) {
      const targetIn = state.interiorFactor * 0.36;
      indoorAirGain.gain.setTargetAtTime(targetIn, now, 0.3);
    }
    if (fountainGain) {
      const basePool = currentT > 0.8 ? 0.032 : 0.048;
      const targetPool = basePool + state.poolProximity * 0.095;
      fountainGain.gain.setTargetAtTime(targetPool, now, 0.25);
    }

    // Trigger subtle reverberant marble footsteps when walking inside the chamber!
    if (state.interiorFactor > 0.25 && state.walkSpeed > 0.6) {
      stepAccumulator += dt * Math.min(state.walkSpeed * 0.34, 2.3);
      if (stepAccumulator >= 1.0) {
        stepAccumulator -= 1.0;
        triggerMarbleFootstep();
      }
    } else {
      stepAccumulator = 0.65;
    }
  }

  return {
    isEnabled: () => enabled,
    toggle,
    setTimeOfDay,
    updateSpatial,
    dispose() {
      if (chirpTimer !== null) {
        window.clearTimeout(chirpTimer);
        chirpTimer = null;
      }
      if (chimeTimer !== null) {
        window.clearTimeout(chimeTimer);
        chimeTimer = null;
      }
      if (ctx) {
        void ctx.close();
        ctx = null;
      }
    },
  };
}
