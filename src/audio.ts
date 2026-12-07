/**
 * Procedural zero-asset Web Audio API soundscape for The Taj Mahal (Agra):
 * - Outdoors: warm Agra breeze, spatialized Al-Kawthar reflecting pool water murmur,
 *   and occasional distant daytime morning birdsong.
 * - Indoors (real Taj Mahal acoustic signature): procedurally synthesized 27-second
 *   stereo exponential dome impulse response inside a ConvolverNode, with smooth
 *   threshold crossfade, soft stone footsteps, and quiet echoing harmonic chimes.
 * Cleanly structured for both live AudioContext playback and OfflineAudioContext export.
 */

function createPinkNoiseBuffer(ctx: BaseAudioContext, seconds = 4): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
      b6 = white * 0.115926;
    }
  }
  return buf;
}

/**
 * Synthesizes the iconic ~27-second stereo reverberation impulse response
 * of the Taj Mahal's 24.5m tall Makrana marble octagonal dome chamber.
 */
function createTajDomeImpulseResponse(ctx: BaseAudioContext, durationSec = 27.0): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * durationSec);
  const ir = ctx.createBuffer(2, len, sr);

  // Early discrete octagonal marble wall & dome apex reflection taps (in seconds)
  const earlyTaps = [0.032, 0.058, 0.089, 0.124, 0.168, 0.215, 0.274, 0.34];

  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let lpState = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // Smooth ~27s RT60 exponential envelope (attenuating -60 dB around t = 26..28s)
      const env = Math.exp(-t * 0.255);
      // Slight fade-in over first 18ms for silky diffuse marble bloom
      const onset = Math.min(t / 0.018, 1.0);
      const white = Math.random() * 2 - 1;
      // Progressive high-frequency marble absorption as tail decays
      const cutoff = 0.18 * Math.exp(-t * 0.09) + 0.035;
      lpState += (white - lpState) * cutoff;
      data[i] = lpState * env * onset * 0.62;
    }

    // Stamp crisp early octagonal stone reflections (slightly stereo-offset per channel)
    for (let k = 0; k < earlyTaps.length; k++) {
      const idx = Math.floor((earlyTaps[k] + ch * 0.0045 * (k % 2 === 0 ? 1 : -1)) * sr);
      if (idx > 0 && idx < len) {
        data[idx] += (0.28 / (1 + k * 0.45)) * (k % 2 === 0 ? 1 : -1);
      }
    }
  }
  return ir;
}

export class AgraSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private outdoorGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private indoorAirGain: GainNode | null = null;
  private reverbInput: GainNode | null = null;
  private enabled = false;
  private currentInteriorBlend = 0;
  private currentTimeOfDay = 0.14;
  private nextBirdTime = 0;
  private nextChimeTime = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    if (!this.ctx) {
      this.initGraph();
    }
    if (!this.ctx || !this.masterGain) return false;

    this.enabled = !this.enabled;
    if (this.enabled && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.enabled ? 0.32 : 0.0001, now, 0.35);
    return this.enabled;
  }

  private initGraph(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    this.masterGain = master;

    const noiseBuf = createPinkNoiseBuffer(ctx, 4.0);

    // --- OUTDOOR MIX BUS ---
    const outdoor = ctx.createGain();
    outdoor.gain.value = 1.0;
    outdoor.connect(master);
    this.outdoorGain = outdoor;

    // 1. Soft warm Agra courtyard breeze
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 300;
    windFilter.Q.value = 1.35;
    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.11;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 120;
    windLfo.connect(windLfoGain).connect(windFilter.frequency);
    windLfo.start();
    const windGain = ctx.createGain();
    windGain.gain.value = 0.45;
    windSrc.connect(windFilter).connect(windGain).connect(outdoor);
    windSrc.start();

    // 2. Spatialized Al-Kawthar reflecting pool water murmur
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = noiseBuf;
    waterSrc.loop = true;
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 1380;
    waterFilter.Q.value = 0.9;
    const waterGain = ctx.createGain();
    waterGain.gain.value = 0.16;
    waterSrc.connect(waterFilter).connect(waterGain).connect(outdoor);
    waterSrc.start();
    this.waterGain = waterGain;

    // --- INDOOR HASHT-BIHISHT CHAMBER BUS + 27-SECOND DOME REVERB ---
    const indoorAir = ctx.createGain();
    indoorAir.gain.value = 0.0001;
    indoorAir.connect(master);
    this.indoorAirGain = indoorAir;

    // Hushed low marble-chamber room tone
    const roomSrc = ctx.createBufferSource();
    roomSrc.buffer = noiseBuf;
    roomSrc.loop = true;
    const roomFilter = ctx.createBiquadFilter();
    roomFilter.type = 'lowpass';
    roomFilter.frequency.value = 210;
    const roomGain = ctx.createGain();
    roomGain.gain.value = 0.34;
    roomSrc.connect(roomFilter).connect(roomGain).connect(indoorAir);
    roomSrc.start();

    // Synthesized 27-second stereo exponential dome impulse response ConvolverNode
    const convolver = ctx.createConvolver();
    convolver.buffer = createTajDomeImpulseResponse(ctx, 27.0);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0.72;

    const reverbInput = ctx.createGain();
    reverbInput.gain.value = 1.0;
    reverbInput.connect(convolver).connect(reverbWet).connect(master);
    this.reverbInput = reverbInput;

    this.nextBirdTime = ctx.currentTime + 2.0;
    this.nextChimeTime = ctx.currentTime + 3.5;
  }

  /**
   * Updates outdoor-to-indoor acoustic crossfade, water proximity, birdsong, and echoing chamber chimes.
   */
  public updateSpatial(
    camX: number,
    camZ: number,
    interiorBlend: number,
    timeOfDay: number
  ): void {
    this.currentInteriorBlend = interiorBlend;
    this.currentTimeOfDay = timeOfDay;
    if (!this.ctx || !this.enabled || !this.outdoorGain || !this.indoorAirGain || !this.waterGain) return;

    const now = this.ctx.currentTime;

    // Smooth crossfade outdoor gardens <-> hushed marble dome chamber
    this.outdoorGain.gain.setTargetAtTime(Math.max(1.0 - interiorBlend * 0.92, 0.06), now, 0.25);
    this.indoorAirGain.gain.setTargetAtTime(Math.max(interiorBlend * 0.85, 0.0001), now, 0.25);

    // Water-channel proximity boost near Al-Kawthar pool (z in [50, 156], |x| < 18)
    const distPoolX = Math.max(Math.abs(camX) - 4.0, 0);
    const distPoolZ = camZ < 50 ? 50 - camZ : camZ > 156 ? camZ - 156 : 0;
    const poolDist = Math.hypot(distPoolX, distPoolZ);
    const waterProx = Math.exp(-poolDist * 0.045);
    this.waterGain.gain.setTargetAtTime(0.05 + waterProx * 0.26, now, 0.2);

    // Occasional distant Agra morning/afternoon birdsong outdoors
    if (interiorBlend < 0.35 && timeOfDay < 0.78 && now >= this.nextBirdTime) {
      this.triggerDistantBird(now);
      this.nextBirdTime = now + 4.5 + Math.random() * 6.5;
    }

    // Occasional soft meditative harmonic chime inside the tomb echoing for ~27 seconds!
    if (interiorBlend > 0.55 && now >= this.nextChimeTime) {
      this.triggerDomeHarmonicChime(now);
      this.nextChimeTime = now + 9.0 + Math.random() * 8.0;
    }
  }

  /**
   * Triggers a soft stone footstep tap; when inside the marble dome chamber it excites
   * the 27-second ConvolverNode reverb tail!
   */
  public triggerFootstep(): void {
    if (!this.ctx || !this.enabled || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = this.currentInteriorBlend > 0.4 ? 195 + Math.random() * 35 : 130 + Math.random() * 25;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.045);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(this.currentInteriorBlend > 0.4 ? 0.065 : 0.032, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

    osc.connect(env);
    env.connect(this.masterGain);
    if (this.reverbInput && this.currentInteriorBlend > 0.25) {
      const send = this.ctx.createGain();
      send.gain.value = this.currentInteriorBlend * 0.65;
      env.connect(send).connect(this.reverbInput);
    }

    osc.start(now);
    osc.stop(now + 0.08);
  }

  private triggerDistantBird(now: number): void {
    if (!this.ctx || !this.outdoorGain) return;
    const chirps = 2 + Math.floor(Math.random() * 2);
    const basePitch = 2100 + Math.random() * 1100;
    for (let i = 0; i < chirps; i++) {
      const t0 = now + i * 0.16;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(basePitch, t0);
      osc.frequency.exponentialRampToValueAtTime(basePitch * 1.28, t0 + 0.055);
      osc.frequency.exponentialRampToValueAtTime(basePitch * 0.92, t0 + 0.12);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.018, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);

      osc.connect(g).connect(this.outdoorGain);
      osc.start(t0);
      osc.stop(t0 + 0.15);
    }
  }

  private triggerDomeHarmonicChime(now: number): void {
    if (!this.ctx || !this.reverbInput) return;
    // Soft Hindustani pentatonic resonant pitches (C3, G3, D4, E4, A4)
    const notes = [130.81, 196.0, 293.66, 329.63, 440.0];
    const freq = notes[Math.floor(Math.random() * notes.length)];

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);

    osc.connect(g).connect(this.reverbInput);
    osc.start(now);
    osc.stop(now + 1.5);
  }

  /**
   * OfflineAudioContext export helper (structured cleanly for deterministic video rendering).
   */
  public async renderOfflineAmbience(durationSec: number, isInterior = false): Promise<AudioBuffer> {
    const sampleRate = 48000;
    const offline = new OfflineAudioContext(2, Math.floor(sampleRate * durationSec), sampleRate);
    const noiseBuf = createPinkNoiseBuffer(offline, Math.min(durationSec, 4.0));

    const src = offline.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const filter = offline.createBiquadFilter();
    filter.type = isInterior ? 'lowpass' : 'bandpass';
    filter.frequency.value = isInterior ? 220 : 320;

    const gain = offline.createGain();
    gain.gain.value = 0.25;
    src.connect(filter).connect(gain);

    if (isInterior) {
      const conv = offline.createConvolver();
      conv.buffer = createTajDomeImpulseResponse(offline, Math.min(27.0, durationSec));
      gain.connect(conv).connect(offline.destination);
    } else {
      gain.connect(offline.destination);
    }
    src.start(0);
    return offline.startRendering();
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
