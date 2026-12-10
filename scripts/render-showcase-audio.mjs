import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, '.world-check');
const RAW_WAV = path.join(OUT_DIR, 'taj-showcase-audio-raw.wav');
const MASTER_WAV = path.join(OUT_DIR, 'taj-showcase-audio-master.wav');

const SR = 48000;
const LOOP_DUR = 44.0;
const LOOP_SAMPLES = Math.round(SR * LOOP_DUR);
// Extra tail rendered past 44.0s and folded cleanly back into 0.0..tail for a 100% mathematically seamless loop!
const TAIL_SEC = 8.0;
const TOTAL_SAMPLES = Math.round(SR * (LOOP_DUR + TAIL_SEC));

const NOTE = {
  Cs2: 69.2957,
  Gs2: 103.8262,
  Cs3: 138.5913,
  Ds3: 155.5635,
  F3: 174.6141,
  Gs3: 207.6523,
  As3: 233.0819,
  Cs4: 277.1826,
  Ds4: 311.1270,
  F4: 349.2282,
  Gs4: 415.3047,
  As4: 466.1638,
  Cs5: 554.3653,
  Ds5: 622.2540,
  F5: 698.4565,
  Gs5: 830.6094,
};

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}
function smooth01(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}
function winEnv(t, t0, t1, t2, t3) {
  if (t <= t0 || t >= t3) return 0;
  return smooth01((t - t0) / Math.max(0.001, t1 - t0)) * (1 - smooth01((t - t2) / Math.max(0.001, t3 - t2)));
}
function seededRand(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addSantoor(dryL, dryR, wetL, wetR, timeSec, freq, amp, pan = 0, decay = 2.8, send = 0.68) {
  const start = Math.floor(timeSec * SR);
  const len = Math.min(TOTAL_SAMPLES - start, Math.floor(SR * (decay * 2.4)));
  if (start < 0 || len <= 0) return;
  const panL = Math.cos(((pan + 1) * Math.PI) / 4);
  const panR = Math.sin(((pan + 1) * Math.PI) / 4);
  const w0 = (2 * Math.PI * freq) / SR;
  for (let i = 0; i < len; i++) {
    const dt = i / SR;
    const attack = Math.min(1, dt / 0.005);
    const e1 = Math.exp(-dt / decay);
    const e2 = Math.exp(-dt / (decay * 0.42));
    const s =
      (Math.sin(w0 * i) * e1 * 0.56 +
        Math.sin(w0 * 1.0018 * i + 0.35) * e1 * 0.28 +
        Math.sin(w0 * 2.001 * i) * e2 * 0.24 +
        Math.sin(w0 * 3.003 * i) * Math.exp(-dt / (decay * 0.18)) * 0.10) *
      attack *
      amp;
    const idx = start + i;
    dryL[idx] += s * panL * (1 - send * 0.35);
    dryR[idx] += s * panR * (1 - send * 0.35);
    wetL[idx] += s * panL * send;
    wetR[idx] += s * panR * send;
  }
}

function addDomeChime(dryL, dryR, domeL, domeR, timeSec, freq, amp) {
  const start = Math.floor(timeSec * SR);
  const len = Math.min(TOTAL_SAMPLES - start, Math.floor(SR * 7.5));
  if (start < 0 || len <= 0) return;
  const partials = [
    [1.0, 1.0, 5.4],
    [2.0, 0.40, 3.6],
    [2.756, 0.22, 2.3],
    [3.0, 0.16, 2.8],
    [4.07, 0.08, 1.3],
  ];
  for (let i = 0; i < len; i++) {
    const dt = i / SR;
    const att = Math.min(1, dt / 0.015);
    let v = 0;
    for (const [r, g, tau] of partials) {
      v += Math.sin(2 * Math.PI * freq * r * dt) * g * Math.exp(-dt / tau);
    }
    const s = v * att * amp;
    const idx = start + i;
    dryL[idx] += s * 0.38;
    dryR[idx] += s * 0.38;
    domeL[idx] += s * 0.92;
    domeR[idx] += s * 0.92;
  }
}

function addBird(wetL, wetR, timeSec, baseFreq, amp, pan) {
  const start = Math.floor(timeSec * SR);
  const len = Math.min(TOTAL_SAMPLES - start, Math.floor(SR * 0.26));
  if (start < 0 || len <= 0) return;
  const panL = Math.cos(((pan + 1) * Math.PI) / 4);
  const panR = Math.sin(((pan + 1) * Math.PI) / 4);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.sin(u * Math.PI) * Math.sin(Math.min(1, u * 2.4) * Math.PI * 0.5);
    const f = baseFreq * (1 + 0.16 * Math.sin(u * Math.PI * 2.1) - 0.10 * u);
    ph += (2 * Math.PI * f) / SR;
    const s = Math.sin(ph) * env * amp;
    wetL[start + i] += s * panL;
    wetR[start + i] += s * panR;
  }
}

function applyStereoReverb(inL, inR, outL, outR, decaySeconds, damp = 0.26) {
  const combsL = [1553, 1811, 2089, 2417, 2803, 3187];
  const combsR = [1601, 1867, 2141, 2473, 2861, 3251];
  const runCh = (input, delays, target) => {
    const sum = new Float32Array(TOTAL_SAMPLES);
    for (const d of delays) {
      const buf = new Float32Array(d);
      const fb = Math.pow(0.001, d / (SR * decaySeconds));
      let idx = 0;
      let lp = 0;
      for (let i = 0; i < TOTAL_SAMPLES; i++) {
        const y = buf[idx];
        lp = y * (1 - damp) + lp * damp;
        buf[idx] = input[i] + lp * fb;
        sum[i] += y;
        idx++;
        if (idx >= d) idx = 0;
      }
    }
    let cur = sum;
    for (const ap of [
      { d: 347, g: 0.55 },
      { d: 521, g: 0.50 },
    ]) {
      const next = new Float32Array(TOTAL_SAMPLES);
      const buf = new Float32Array(ap.d);
      let idx = 0;
      for (let i = 0; i < TOTAL_SAMPLES; i++) {
        const x = cur[i];
        const b = buf[idx];
        next[i] = -x * ap.g + b;
        buf[idx] = x + b * ap.g;
        idx++;
        if (idx >= ap.d) idx = 0;
      }
      cur = next;
    }
    const norm = 1 / Math.sqrt(delays.length);
    for (let i = 0; i < TOTAL_SAMPLES; i++) target[i] += cur[i] * norm;
  };
  runCh(inL, combsL, outL);
  runCh(inR, combsR, outR);
}

function writeStereoWav16(filePath, left, right, count) {
  const byteLength = count * 4;
  const buf = Buffer.alloc(44 + byteLength);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + byteLength, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(byteLength, 40);
  let off = 44;
  for (let i = 0; i < count; i++) {
    const sl = Math.tanh(left[i] * 0.90);
    const sr = Math.tanh(right[i] * 0.90);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sl * 32000))), off);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sr * 32000))), off + 2);
    off += 4;
  }
  return fs.writeFile(filePath, buf);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const rand = seededRand(1653);

  const dryL = new Float32Array(TOTAL_SAMPLES);
  const dryR = new Float32Array(TOTAL_SAMPLES);
  const hallWetL = new Float32Array(TOTAL_SAMPLES);
  const hallWetR = new Float32Array(TOTAL_SAMPLES);
  const domeWetL = new Float32Array(TOTAL_SAMPLES);
  const domeWetR = new Float32Array(TOTAL_SAMPLES);

  // 1) Continuous seamless-phase warm Raag Bhupali harmonic drone (exact integer cycles over 44.0s for zero loop seam!)
  const droneNotes = [NOTE.Cs2, NOTE.Gs2, NOTE.Cs3, NOTE.Gs3];
  for (let nIdx = 0; nIdx < droneNotes.length; nIdx++) {
    // Quantize frequency to exact integer cycles per 44.0s loop!
    const exactFreq = Math.round(droneNotes[nIdx] * LOOP_DUR) / LOOP_DUR;
    const pan = ((nIdx / (droneNotes.length - 1)) * 2 - 1) * 0.55;
    const panL = Math.cos(((pan + 1) * Math.PI) / 4);
    const panR = Math.sin(((pan + 1) * Math.PI) / 4);
    const amp = 0.048 / Math.sqrt(droneNotes.length);
    for (let i = 0; i < LOOP_SAMPLES; i++) {
      const t = i / SR;
      const breath = 0.85 + 0.15 * Math.sin((2 * Math.PI * 2 * t) / LOOP_DUR + nIdx);
      const ph = 2 * Math.PI * exactFreq * t;
      const s = (Math.sin(ph) * 0.65 + Math.sin(ph * 2) * 0.22 + Math.sin(ph * 3) * 0.06) * breath * amp;
      dryL[i] += s * panL * 0.55;
      dryR[i] += s * panR * 0.55;
      hallWetL[i] += s * panL * 0.45;
      hallWetR[i] += s * panR * 0.45;
    }
  }

  // 2) Expressive Golden-Hour Bowed String Swells tailored to our 5 camera movements
  const swells = [
    // Shot 1 (0..11s): Great Gate glide over reflecting pool
    { t0: 0.4, t1: 3.2, t2: 8.5, t3: 11.6, notes: [NOTE.Cs3, NOTE.F3, NOTE.Gs3, NOTE.Cs4], amp: 0.11 },
    // Shot 2 (12..21s): Hushed inside Hasht-Bihisht chamber (soft floating fifths)
    { t0: 12.2, t1: 14.5, t2: 19.2, t3: 21.8, notes: [NOTE.Cs3, NOTE.Gs3, NOTE.Cs4], amp: 0.075 },
    // Shot 3-4 (22..38.5s): Soaring radiant 360° golden-hour drone orbit!
    { t0: 21.8, t1: 25.0, t2: 35.5, t3: 39.2, notes: [NOTE.Cs2, NOTE.Gs2, NOTE.Cs3, NOTE.F3, NOTE.Gs3, NOTE.Ds4, NOTE.F4, NOTE.Cs5], amp: 0.165 },
    // Shot 5 (38.5..44s): Warm peaceful Great Gate return
    { t0: 38.6, t1: 40.5, t2: 42.6, t3: 44.0, notes: [NOTE.Cs3, NOTE.Gs3, NOTE.F4], amp: 0.09 },
  ];
  for (const sw of swells) {
    const start = Math.floor(sw.t0 * SR);
    const end = Math.min(LOOP_SAMPLES, Math.ceil(sw.t3 * SR));
    const pAmp = sw.amp / Math.sqrt(sw.notes.length);
    for (let k = 0; k < sw.notes.length; k++) {
      const f = sw.notes[k];
      const pan = sw.notes.length > 1 ? ((k / (sw.notes.length - 1)) * 2 - 1) * 0.65 : 0;
      const panL = Math.cos(((pan + 1) * Math.PI) / 4);
      const panR = Math.sin(((pan + 1) * Math.PI) / 4);
      const p0 = rand() * Math.PI * 2;
      let ph1 = p0;
      let ph2 = p0 + 1.1;
      const dtInv = (2 * Math.PI) / SR;
      for (let i = start; i < end; i++) {
        const t = i / SR;
        const env = winEnv(t, sw.t0, sw.t1, sw.t2, sw.t3);
        if (env <= 0.0001) continue;
        const vib = 1 + Math.sin(t * (4.4 + (k % 3) * 0.4) * 2 * Math.PI + p0) * (f > 180 ? 0.0026 : 0.0012);
        ph1 += f * vib * dtInv;
        ph2 += f * 1.0023 * vib * dtInv;
        const s =
          (Math.sin(ph1) * 0.56 + Math.sin(ph2) * 0.34 + Math.sin(ph1 * 2) * 0.16 + Math.sin(ph2 * 3) * 0.06) *
          env *
          pAmp;
        dryL[i] += s * panL * 0.55;
        dryR[i] += s * panR * 0.55;
        hallWetL[i] += s * panL * 0.52;
        hallWetR[i] += s * panR * 0.52;
      }
    }
  }

  // 3) Delicate Santoor motifs + Signature 14.5s Taj Mahal Dome Chime right on entering Hasht-Bihisht (12.4s)!
  const motifs = [
    [1.2, NOTE.Cs4, 0.11, -0.35, 3.0],
    [2.6, NOTE.Gs4, 0.11, 0.35, 3.2],
    [4.4, NOTE.F4, 0.10, -0.20, 3.0],
    [6.3, NOTE.Cs5, 0.12, 0.25, 3.4],
    [8.2, NOTE.Gs4, 0.10, -0.30, 3.0],
    // Exterior Pietra Dura macro & 360° golden orbit
    [22.4, NOTE.Gs4, 0.11, -0.40, 3.0],
    [23.8, NOTE.Cs5, 0.12, 0.30, 3.2],
    [25.6, NOTE.Ds5, 0.11, -0.25, 3.2],
    [27.8, NOTE.F5, 0.13, 0.35, 3.6],
    [30.5, NOTE.Gs5, 0.12, -0.20, 3.8],
    [32.6, NOTE.Cs5, 0.13, 0.0, 4.0], // North Yamuna riverfront mist highlight!
    [35.2, NOTE.Gs4, 0.11, 0.30, 3.4],
    [37.2, NOTE.F4, 0.10, -0.35, 3.2],
    [40.4, NOTE.Cs4, 0.11, 0.15, 3.4],
    [42.2, NOTE.Gs4, 0.09, -0.15, 3.2],
  ];
  for (const [ts, f, amp, pan, dec] of motifs) {
    addSantoor(dryL, dryR, hallWetL, hallWetR, ts, f, amp, pan, dec, 0.68);
  }

  // Inside Hasht-Bihisht chamber (12.0 -> 21.5s): real spatial dome echo!
  addDomeChime(dryL, dryR, domeWetL, domeWetR, 12.6, NOTE.Cs5, 0.14);
  addDomeChime(dryL, dryR, domeWetL, domeWetR, 15.8, NOTE.Gs4, 0.105);
  addDomeChime(dryL, dryR, domeWetL, domeWetR, 18.6, NOTE.Cs4, 0.095);

  // Subtle distant Agra golden-hour birdsong outdoors
  for (const [ts, f, amp, pan] of [
    [2.0, 3420, 0.015, -0.55],
    [5.8, 3680, 0.013, 0.50],
    [29.5, 3260, 0.014, -0.48],
    [34.0, 3550, 0.013, 0.58],
    [41.2, 3380, 0.014, -0.42],
  ]) {
    addBird(hallWetL, hallWetR, ts, f, amp, pan);
  }

  // 4) Spatial Agra Breeze + Al-Kawthar Fountain Water Murmur (hushes seamlessly as camera glides into chamber at 11..21.5s!)
  let bL = 0, bR = 0, wL = 0, wR = 0, wHpL = 0, wHpR = 0;
  for (let i = 0; i < LOOP_SAMPLES; i++) {
    const t = i / SR;
    const nL = rand() * 2 - 1;
    const nR = rand() * 2 - 1;

    // Crossfade out smoothly as camera crosses South Pishtaq threshold (10.5..12.6s) and back out (21.2..22.2s)
    const indoorMask = winEnv(t, 10.6, 12.5, 21.1, 22.0);
    const outdoorGain = 1 - indoorMask;

    // Periodic envelope at loop boundary for seamless noise wrap!
    const loopEdge = smooth01(t / 0.8) * (1 - smooth01((t - (LOOP_DUR - 0.8)) / 0.8));

    // Gentle Agra golden-hour breeze
    bL = bL * 0.968 + nL * 0.032;
    bR = bR * 0.968 + nR * 0.032;
    const windGain = outdoorGain * (0.72 + 0.28 * Math.sin((2 * Math.PI * 3 * t) / LOOP_DUR)) * 0.034;
    dryL[i] += bL * windGain * (0.4 + 0.6 * loopEdge);
    dryR[i] += bR * windGain * (0.4 + 0.6 * loopEdge);

    // Sparkling Al-Kawthar reflecting pool & fountain murmur when gliding near water (0..8.5s & 39..44s!)
    const nearPool =
      Math.max(
        1 - smooth01((t - 6.5) / 2.8),
        smooth01((t - 38.8) / 1.4),
      ) * outdoorGain;
    if (nearPool > 0.001) {
      wL = wL * 0.82 + nL * 0.18;
      wR = wR * 0.82 + nR * 0.18;
      wHpL = wHpL * 0.94 + wL * 0.06;
      wHpR = wHpR * 0.94 + wR * 0.06;
      const spL = (wL - wHpL) * 0.048 * nearPool;
      const spR = (wR - wHpR) * 0.048 * nearPool;
      dryL[i] += spL;
      dryR[i] += spR;
      hallWetL[i] += spL * 0.30;
      hallWetR[i] += spR * 0.30;
    }
  }

  // 5) Stereo Cinema Reverb + 14.5s Taj Mahal Dome Reverb -> Fold tail [44.0..52.0s] back onto [0.0..8.0s] for ZERO-SEAM LOOP!
  const fullL = new Float32Array(dryL);
  const fullR = new Float32Array(dryR);
  applyStereoReverb(hallWetL, hallWetR, fullL, fullR, 4.2, 0.28);
  applyStereoReverb(domeWetL, domeWetR, fullL, fullR, 14.5, 0.18);

  const loopL = new Float32Array(LOOP_SAMPLES);
  const loopR = new Float32Array(LOOP_SAMPLES);
  for (let i = 0; i < LOOP_SAMPLES; i++) {
    loopL[i] = fullL[i];
    loopR[i] = fullR[i];
  }
  const tailSamples = TOTAL_SAMPLES - LOOP_SAMPLES;
  for (let i = 0; i < tailSamples; i++) {
    const fade = 1 - smooth01(i / tailSamples);
    loopL[i] += fullL[LOOP_SAMPLES + i] * fade;
    loopR[i] += fullR[LOOP_SAMPLES + i] * fade;
  }

  await writeStereoWav16(RAW_WAV, loopL, loopR, LOOP_SAMPLES);
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      RAW_WAV,
      '-af',
      'highpass=f=28,equalizer=f=240:t=q:w=1.2:g=1.2,equalizer=f=6500:t=q:w=1.5:g=1.4,loudnorm=I=-14:TP=-1.5:LRA=11',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-c:a',
      'pcm_s16le',
      MASTER_WAV,
    ],
    { stdio: 'pipe' },
  );
  console.log(`[render-showcase-audio] Mastered 44.0s seamless looping spatial audio: ${MASTER_WAV}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
