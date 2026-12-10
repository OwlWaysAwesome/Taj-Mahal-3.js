import * as THREE from 'three';
import { fitShadowFrustum } from '@stageblock/layout';
import type { StageHandle } from '../stageblock/stage';
import {
  createAtmosphereFogUniforms,
  type AtmosphereFogUniforms,
} from './mistShader';

export interface TimeOfDaySample {
  t: number;
  phaseLabel: string;
  sunDirection: THREE.Vector3;
  moonDirection: THREE.Vector3;
  primaryLightDirection: THREE.Vector3;
  sunElevationDeg: number;
  nightFactor: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
  fogColor: THREE.Color;
  sunScatterColor: THREE.Color;
  mistColor: THREE.Color;
  fogDensity: number;
  mistStrength: number;
  envIntensity: number;
  exposure: number;
  waterDeepColor: THREE.Color;
  waterShallowColor: THREE.Color;
  waterReflectionTint: THREE.Color;
  sanctumLightIntensity: number;
}

export interface SkyAtmosphereHandle {
  readonly fogUniforms: AtmosphereFogUniforms;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly sanctumLight: THREE.PointLight;
  readonly skyMesh: THREE.Mesh;
  readonly state: TimeOfDaySample;
  getTimeOfDay(): number;
  setTimeOfDay(t: number, opts?: { immediateIbl?: boolean; deferIbl?: boolean }): void;
  setLutResolution(width: number, height: number): void;
  fitShadows(targets: THREE.Object3D[]): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

// Physical atmospheric constants (meters)
const R_EARTH = 6360e3;
const R_ATMO = 6420e3;
const H_RAYLEIGH = 8000.0;
const H_MIE = 1200.0;
const BETA_R: [number, number, number] = [5.802e-6, 13.558e-6, 33.1e-6];
const BETA_OZONE: [number, number, number] = [0.65e-6, 1.881e-6, 0.085e-6];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function raySphereIntersect(
  originY: number,
  dirY: number,
  radius: number,
): number {
  // Origin is (0, originY, 0), sphere centered at (0, 0, 0)
  const b = 2.0 * originY * dirY;
  const c = originY * originY - radius * radius;
  const disc = b * b - 4.0 * c;
  if (disc < 0) return 0;
  return (-b + Math.sqrt(disc)) * 0.5;
}

function ozoneDensityAtAltitude(h: number): number {
  return Math.max(0.0, 1.0 - Math.abs(h - 25000.0) / 15000.0);
}

/**
 * CPU mirror of the GPU single-scattering Rayleigh + Mie + Ozone integrator.
 * Ensures DirectionalLight, HemisphereLight, Yamuna mist, and water tints
 * derive from the exact same physical scattering math as the Sky LUT.
 */
function evaluatePhysicalSky(
  dir: THREE.Vector3,
  sunDir: THREE.Vector3,
  mieScale: number,
  sunRadiance: number,
  nightFactor: number,
  moonDir: THREE.Vector3,
  out: THREE.Color,
): THREE.Color {
  const d = dir.clone().normalize();
  const s = sunDir.clone().normalize();
  const viewY = Math.max(d.y, 0.015);
  const eyeY = R_EARTH + 170.0; // Agra elevation ~170 m

  const rayLen = raySphereIntersect(eyeY, viewY, R_ATMO);
  const steps = 10;
  const ds = rayLen / steps;

  const betaM = 19.5e-6 * mieScale;
  const betaMExt = betaM * 1.12;

  let odR = 0;
  let odM = 0;
  let odO = 0;
  let sumR0 = 0;
  let sumR1 = 0;
  let sumR2 = 0;
  let sumM0 = 0;
  let sumM1 = 0;
  let sumM2 = 0;

  const mu = d.dot(s);
  const phaseR = (3.0 / (16.0 * Math.PI)) * (1.0 + mu * mu);
  const g = 0.77;
  const g2 = g * g;
  const phaseM =
    (3.0 / (8.0 * Math.PI)) *
    ((1.0 - g2) * (1.0 + mu * mu)) /
    ((2.0 + g2) * Math.pow(Math.max(1.0 + g2 - 2.0 * g * mu, 0.001), 1.5));

  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * ds;
    const px = d.x * t;
    const py = eyeY + viewY * t;
    const pz = d.z * t;
    const r = Math.hypot(px, py, pz);
    const h = Math.max(0, r - R_EARTH);

    const hr = Math.exp(-h / H_RAYLEIGH) * ds;
    const hm = Math.exp(-h / H_MIE) * ds;
    const ho = ozoneDensityAtAltitude(h) * ds;

    odR += hr;
    odM += hm;
    odO += ho;

    // Optical depth to sun (4-step quadrature)
    const sunSin = Math.max(s.y, -0.14);
    const sunRayLen = raySphereIntersect(r, Math.max(sunSin, 0.025), R_ATMO);
    const sSteps = 4;
    const sds = sunRayLen / sSteps;
    let sodR = 0;
    let sodM = 0;
    let sodO = 0;
    for (let j = 0; j < sSteps; j++) {
      const st = (j + 0.5) * sds;
      const sh = Math.max(0, Math.hypot(px + s.x * st, py + Math.max(s.y, 0.025) * st, pz + s.z * st) - R_EARTH);
      sodR += Math.exp(-sh / H_RAYLEIGH) * sds;
      sodM += Math.exp(-sh / H_MIE) * sds;
      sodO += ozoneDensityAtAltitude(sh) * sds;
    }

    const sunFade = smoothstep(-0.12, 0.04, s.y);
    const tau0 = BETA_R[0] * (odR + sodR) + betaMExt * (odM + sodM) + BETA_OZONE[0] * (odO + sodO);
    const tau1 = BETA_R[1] * (odR + sodR) + betaMExt * (odM + sodM) + BETA_OZONE[1] * (odO + sodO);
    const tau2 = BETA_R[2] * (odR + sodR) + betaMExt * (odM + sodM) + BETA_OZONE[2] * (odO + sodO);

    const tr0 = Math.exp(-tau0) * sunFade;
    const tr1 = Math.exp(-tau1) * sunFade;
    const tr2 = Math.exp(-tau2) * sunFade;

    sumR0 += hr * tr0;
    sumR1 += hr * tr1;
    sumR2 += hr * tr2;
    sumM0 += hm * tr0;
    sumM1 += hm * tr1;
    sumM2 += hm * tr2;
  }

  let rCol = (sumR0 * BETA_R[0] * phaseR + sumM0 * betaM * phaseM) * sunRadiance;
  let gCol = (sumR1 * BETA_R[1] * phaseR + sumM1 * betaM * phaseM) * sunRadiance;
  let bCol = (sumR2 * BETA_R[2] * phaseR + sumM2 * betaM * phaseM) * sunRadiance;

  // Multi-scattering warm twilight/ozone bounce approximation + silvery lunar sky floor
  const elevT = smoothstep(0.0, 0.45, Math.max(d.y, 0));
  const moonCos = Math.max(d.dot(moonDir), 0.0);
  const moonGlow = Math.pow(moonCos, 10.0) * 0.16 + Math.pow(1.0 - elevT, 3.0) * 0.032;
  const nightBaseR = lerp(0.032, 0.011, elevT) + moonGlow * 0.62;
  const nightBaseG = lerp(0.052, 0.022, elevT) + moonGlow * 0.78;
  const nightBaseB = lerp(0.105, 0.056, elevT) + moonGlow * 1.15;

  rCol += nightBaseR * (0.28 + 0.72 * nightFactor);
  gCol += nightBaseG * (0.28 + 0.72 * nightFactor);
  bCol += nightBaseB * (0.28 + 0.72 * nightFactor);

  return out.setRGB(Math.max(0, rCol), Math.max(0, gCol), Math.max(0, bCol), THREE.LinearSRGBColorSpace);
}

function evaluateSunTransmittance(sunDir: THREE.Vector3, mieScale: number, out: THREE.Color): THREE.Color {
  const sinEl = Math.max(sunDir.y, 0.018);
  const eyeY = R_EARTH + 170.0;
  const rayLen = raySphereIntersect(eyeY, sinEl, R_ATMO);
  const steps = 8;
  const ds = rayLen / steps;
  const betaMExt = 19.5e-6 * mieScale * 1.12;

  let odR = 0;
  let odM = 0;
  let odO = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * ds;
    const h = Math.max(0, Math.hypot(sunDir.x * t, eyeY + sinEl * t, sunDir.z * t) - R_EARTH);
    odR += Math.exp(-h / H_RAYLEIGH) * ds;
    odM += Math.exp(-h / H_MIE) * ds;
    odO += ozoneDensityAtAltitude(h) * ds;
  }

  const tr0 = Math.exp(-(BETA_R[0] * odR + betaMExt * odM + BETA_OZONE[0] * odO));
  const tr1 = Math.exp(-(BETA_R[1] * odR + betaMExt * odM + BETA_OZONE[1] * odO));
  const tr2 = Math.exp(-(BETA_R[2] * odR + betaMExt * odM + BETA_OZONE[2] * odO));
  const maxC = Math.max(tr0, tr1, tr2, 0.001);
  return out.setRGB(tr0 / maxC, tr1 / maxC, tr2 / maxC, THREE.LinearSRGBColorSpace);
}

const SKY_LUT_BAKE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

const SKY_LUT_BAKE_FRAG = /* glsl */ `
precision highp float;

uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform float uMieScale;
uniform float uSunRadiance;
uniform float uNightFactor;
uniform float uDawnPinkBoost;
uniform float uDuskGoldBoost;

varying vec2 vUv;

const float PI = 3.14159265359;
const float R_EARTH = 6360e3;
const float R_ATMO = 6420e3;
const float H_R = 8000.0;
const float H_M = 1200.0;
const vec3 BETA_R = vec3( 5.802e-6, 13.558e-6, 33.1e-6 );
const vec3 BETA_O = vec3( 0.650e-6, 1.881e-6, 0.085e-6 );

float raySphereDist( float r, float mu, float radius ) {
  float b = 2.0 * r * mu;
  float c = r * r - radius * radius;
  float d = max( b * b - 4.0 * c, 0.0 );
  return 0.5 * ( -b + sqrt( d ) );
}

float ozoneDensity( float h ) {
  return max( 0.0, 1.0 - abs( h - 25000.0 ) / 15000.0 );
}

vec3 computeOpticalDepth( vec3 p, vec3 dir, float rayLen ) {
  const int STEPS = 6;
  float ds = rayLen / float( STEPS );
  vec3 od = vec3( 0.0 );
  for ( int i = 0; i < STEPS; i++ ) {
    vec3 q = p + dir * ( ( float( i ) + 0.5 ) * ds );
    float h = max( length( q ) - R_EARTH, 0.0 );
    od.x += exp( -h / H_R ) * ds;
    od.y += exp( -h / H_M ) * ds;
    od.z += ozoneDensity( h ) * ds;
  }
  return od;
}

void main() {
  // Non-linear elevation mapping concentrates texels cleanly near the horizon
  float az = vUv.x * 2.0 * PI;
  float v = vUv.y * 2.0 - 1.0;
  float elevSin = sign( v ) * v * v;
  float elev = asin( clamp( elevSin, -0.9999, 0.9999 ) );
  float cosEl = cos( elev );
  vec3 dir = normalize( vec3( sin( az ) * cosEl, sin( elev ), cos( az ) * cosEl ) );

  vec3 sunDir = normalize( uSunDir );
  vec3 moonDir = normalize( uMoonDir );
  float betaM = 19.5e-6 * uMieScale;
  float betaMExt = betaM * 1.12;

  float viewY = max( dir.y, 0.012 );
  vec3 viewDirSafe = normalize( vec3( dir.x, viewY, dir.z ) );
  vec3 eyePos = vec3( 0.0, R_EARTH + 170.0, 0.0 );

  float rayLen = raySphereDist( eyePos.y, viewDirSafe.y, R_ATMO );
  const int VIEW_STEPS = 14;
  float ds = rayLen / float( VIEW_STEPS );

  float mu = dot( viewDirSafe, sunDir );
  float phaseR = ( 3.0 / ( 16.0 * PI ) ) * ( 1.0 + mu * mu );
  float g = 0.77;
  float g2 = g * g;
  float phaseM = ( 3.0 / ( 8.0 * PI ) ) * ( ( 1.0 - g2 ) * ( 1.0 + mu * mu ) ) /
                 ( ( 2.0 + g2 ) * pow( max( 1.0 + g2 - 2.0 * g * mu, 0.001 ), 1.5 ) );

  vec3 odView = vec3( 0.0 );
  vec3 sumR = vec3( 0.0 );
  vec3 sumM = vec3( 0.0 );

  vec3 sunDirSafe = normalize( vec3( sunDir.x, max( sunDir.y, 0.022 ), sunDir.z ) );
  float sunVis = smoothstep( -0.11, 0.035, sunDir.y );

  for ( int i = 0; i < VIEW_STEPS; i++ ) {
    float t = ( float( i ) + 0.5 ) * ds;
    vec3 p = eyePos + viewDirSafe * t;
    float r = length( p );
    float h = max( r - R_EARTH, 0.0 );

    float hr = exp( -h / H_R ) * ds;
    float hm = exp( -h / H_M ) * ds;
    float ho = ozoneDensity( h ) * ds;
    odView += vec3( hr, hm, ho );

    float sunDist = raySphereDist( r, max( dot( normalize( p ), sunDirSafe ), 0.02 ), R_ATMO );
    vec3 odSun = computeOpticalDepth( p, sunDirSafe, sunDist );
    vec3 tot = odView + odSun;

    vec3 tau = BETA_R * tot.x + vec3( betaMExt ) * tot.y + BETA_O * tot.z;
    vec3 trans = exp( -tau ) * sunVis;

    sumR += hr * trans;
    sumM += hm * trans;
  }

  vec3 col = ( sumR * BETA_R * phaseR + sumM * betaM * phaseM ) * uSunRadiance;

  // Authentic Agra Belt of Venus / pink-rose dawn horizon & warm golden dusk multi-scatter
  float elevClamped = clamp( max( dir.y, 0.0 ), 0.0, 1.0 );
  float horizonBand = pow( 1.0 - elevClamped, 4.2 );
  float zenithBand = smoothstep( 0.08, 0.58, elevClamped );
  float sunAzAlign = 0.5 + 0.5 * dot( normalize( dir.xz + vec2( 1e-5, 0.0 ) ), normalize( sunDir.xz + vec2( 1e-5, 0.0 ) ) );

  // Crisp Rayleigh cobalt-cerulean sky depth so upper sky never washes out to grey
  float dayVis = ( 1.0 - uNightFactor ) * smoothstep( -0.02, 0.14, sunDir.y );
  vec3 ceruleanZenith = mix( vec3( 0.09, 0.25, 0.64 ), vec3( 0.05, 0.19, 0.58 ), zenithBand );
  col = mix( col, max( col, ceruleanZenith * 1.15 ), zenithBand * dayVis * 0.52 );

  // Blue-Pink Agra Dawn: ozone violet-blue zenith + luminous Belt-of-Venus blush-pink rose horizon behind the Taj!
  float dawnHorizon = pow( 1.0 - elevClamped, 2.9 );
  vec3 dawnZenith = vec3( 0.11, 0.15, 0.44 );
  col = mix( col, dawnZenith, zenithBand * uDawnPinkBoost * 0.72 );
  col += vec3( 1.12, 0.46, 0.62 ) * dawnHorizon * ( 0.62 + 0.38 * sunAzAlign ) * uDawnPinkBoost * 1.18;
  col += vec3( 1.14, 0.64, 0.54 ) * pow( 1.0 - elevClamped, 6.2 ) * ( 0.38 + 0.62 * pow( sunAzAlign, 1.4 ) ) * uDawnPinkBoost * 0.92;

  // Warm Golden Dusk: deep cobalt twilight zenith + glowing honey-apricot solar horizon
  vec3 duskZenith = vec3( 0.06, 0.15, 0.44 );
  col = mix( col, duskZenith, zenithBand * uDuskGoldBoost * 0.58 );
  col += vec3( 1.08, 0.48, 0.16 ) * horizonBand * ( 0.25 + 0.75 * pow( sunAzAlign, 1.6 ) ) * uDuskGoldBoost * 1.15;
  col += vec3( 0.78, 0.34, 0.42 ) * horizonBand * ( 1.0 - sunAzAlign ) * uDuskGoldBoost * 0.38;

  // Silvery Agra moonlit sky & Rayleigh twilight floor
  float elevT = smoothstep( 0.0, 0.48, elevClamped );
  float moonCos = max( dot( dir, moonDir ), 0.0 );
  float moonHalo = pow( moonCos, 14.0 ) * 0.28 + pow( moonCos, 120.0 ) * 0.85;
  vec3 nightSky = mix( vec3( 0.048, 0.082, 0.165 ), vec3( 0.008, 0.020, 0.056 ), elevT );
  nightSky += vec3( 0.56, 0.72, 1.0 ) * moonHalo;
  col += nightSky * ( 0.18 + 0.82 * uNightFactor );

  // Ground hemisphere reflection tint below horizon (so PMREM ground bounce is realistic)
  if ( dir.y < 0.0 ) {
    float gT = smoothstep( 0.0, -0.25, dir.y );
    vec3 groundTint = mix( vec3( 0.24, 0.20, 0.17 ), vec3( 0.015, 0.022, 0.042 ), uNightFactor );
    col = mix( col, groundTint * ( 0.5 + 0.75 * max( sunDir.y, 0.0 ) ), gT );
  }

  gl_FragColor = vec4( max( col, vec3( 0.0 ) ), 1.0 );
}
`;

const SKY_DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SKY_DOME_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D uSkyLut;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunColor;
uniform float uSunDiscIntensity;
uniform float uNightFactor;
uniform float uTime;

varying vec3 vDir;

const float PI = 3.14159265359;

float hash31( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.yzx + 33.33 );
  return fract( ( p.x + p.y ) * p.z );
}

vec2 dirToLutUv( vec3 d ) {
  float az = atan( d.x, d.z );
  if ( az < 0.0 ) az += 2.0 * PI;
  float u = az / ( 2.0 * PI );
  float s = clamp( d.y, -0.9999, 0.9999 );
  float v = 0.5 + 0.5 * sign( s ) * sqrt( abs( s ) );
  return vec2( u, clamp( v, 0.002, 0.998 ) );
}

void main() {
  vec3 dir = normalize( vDir );
  vec3 col = texture2D( uSkyLut, dirToLutUv( dir ) ).rgb;

  // Crisp analytical solar disc
  vec3 sunDir = normalize( uSunDir );
  float sunCos = dot( dir, sunDir );
  float sunDisc = smoothstep( 0.99945, 0.99982, sunCos ) * step( -0.02, dir.y );
  float sunCorona = pow( max( sunCos, 0.0 ), 420.0 ) * 0.65 * step( -0.02, dir.y );
  col += uSunColor * ( sunDisc * uSunDiscIntensity + sunCorona * ( 1.0 - uNightFactor ) );

  // Silvery full moon disc + subtle maria + delicate starfield at night
  if ( uNightFactor > 0.05 && dir.y > -0.02 ) {
    vec3 moonDir = normalize( uMoonDir );
    float moonCos = dot( dir, moonDir );
    float moonDisc = smoothstep( 0.99925, 0.99962, moonCos );
    if ( moonDisc > 0.001 ) {
      // Subtle lunar surface variation
      float maria = 0.84 + 0.16 * sin( dir.x * 180.0 + dir.z * 90.0 ) * cos( dir.y * 160.0 );
      col += vec3( 2.4, 2.65, 3.1 ) * moonDisc * maria * uNightFactor;
    }

    // Crisp twinkling stars above horizon haze
    if ( dir.y > 0.06 ) {
      vec3 cell = floor( dir * 320.0 );
      float h = hash31( cell );
      if ( h > 0.9968 ) {
        vec3 center = normalize( cell + 0.5 );
        float dStar = length( dir - center ) * 320.0;
        float star = smoothstep( 0.36, 0.04, dStar );
        float twinkle = 0.72 + 0.28 * sin( uTime * ( 1.8 + fract( h * 73.1 ) * 2.5 ) + h * 100.0 );
        float horizFade = smoothstep( 0.06, 0.28, dir.y );
        vec3 starTint = mix( vec3( 0.85, 0.91, 1.0 ), vec3( 1.0, 0.94, 0.82 ), fract( h * 19.3 ) );
        col += starTint * star * twinkle * horizFade * uNightFactor * 1.15;
      }
    }
  }

  gl_FragColor = vec4( max( col, vec3( 0.0 ) ), 1.0 );
}
`;

function computeTimeOfDayState(tRaw: number, target: TimeOfDaySample): TimeOfDaySample {
  const t = clamp01(tRaw);
  target.t = t;

  // Sun arc across Agra sky:
  // t=0.00 Dawn (East-Southeast, el=7.5°), t=0.35 High Sun (South-Southeast, el=48°),
  // t=0.72 Warm Golden Dusk (West-Southwest, el=8.5°), t=1.00 Silvery Moonlight (sun el=-22°)
  let sunAzDeg: number;
  let sunElDeg: number;

  if (t <= 0.35) {
    const k = t / 0.35;
    sunAzDeg = lerp(74, 24, smoothstep(0, 1, k));
    sunElDeg = lerp(7.5, 48.0, Math.pow(k, 0.82));
  } else if (t <= 0.72) {
    const k = (t - 0.35) / 0.37;
    sunAzDeg = lerp(24, -68, smoothstep(0, 1, k));
    sunElDeg = lerp(48.0, 8.8, Math.pow(k, 1.15));
  } else {
    const k = (t - 0.72) / 0.28;
    sunAzDeg = lerp(-68, -104, k);
    sunElDeg = lerp(8.8, -22.0, smoothstep(0, 1, k));
  }

  // Note: North is -Z, South is +Z, East is +X, West is -X.
  // Azimuth 0° = South (+Z), +90° = East (+X), -90° = West (-X).
  const azRad = THREE.MathUtils.degToRad(sunAzDeg);
  const elRad = THREE.MathUtils.degToRad(sunElDeg);
  target.sunDirection
    .set(Math.sin(azRad) * Math.cos(elRad), Math.sin(elRad), Math.cos(azRad) * Math.cos(elRad))
    .normalize();
  target.sunElevationDeg = sunElDeg;

  // Full moon rises gracefully in the East-Southeast for silvery moonlight on the South/East marble facade
  const moonAzRad = THREE.MathUtils.degToRad(lerp(62, 34, smoothstep(0.72, 1.0, t)));
  const moonElRad = THREE.MathUtils.degToRad(lerp(18, 36, smoothstep(0.72, 1.0, t)));
  target.moonDirection
    .set(
      Math.sin(moonAzRad) * Math.cos(moonElRad),
      Math.sin(moonElRad),
      Math.cos(moonAzRad) * Math.cos(moonElRad),
    )
    .normalize();

  const nightFactor = smoothstep(0.76, 0.94, t);
  target.nightFactor = nightFactor;

  if (t < 0.16) target.phaseLabel = 'Agra Dawn';
  else if (t < 0.56) target.phaseLabel = 'High Sun';
  else if (t < 0.82) target.phaseLabel = 'Golden Dusk';
  else target.phaseLabel = 'Moonlight';

  const dawnWeight = Math.exp(-Math.pow((t - 0.02) / 0.14, 2));
  const duskWeight = Math.exp(-Math.pow((t - 0.72) / 0.13, 2));
  const mieScale = lerp(0.88, 1.48, clamp01(dawnWeight * 0.85 + duskWeight * 1.05));
  const sunRadiance = lerp(17.5, 22.0, smoothstep(6, 42, sunElDeg));

  // Primary directional light transitions smoothly from physical sun to silvery moon
  const sunTrans = evaluateSunTransmittance(target.sunDirection, mieScale, new THREE.Color());
  const daySunColor = sunTrans.clone();
  // Enrich dawn with unmistakable Agra blush-rose warmth and dusk with honey-amber gold
  daySunColor.lerp(new THREE.Color('#ff9ea4'), dawnWeight * 0.54);
  daySunColor.lerp(new THREE.Color('#ff9a40'), duskWeight * 0.46);

  const moonColor = new THREE.Color('#b6d0f8');
  if (nightFactor < 0.5) {
    target.primaryLightDirection.copy(target.sunDirection);
    if (target.primaryLightDirection.y < 0.13) {
      target.primaryLightDirection.y = 0.13;
      target.primaryLightDirection.normalize();
    }
  } else {
    target.primaryLightDirection.copy(target.moonDirection);
  }

  const sunCrossFade = 1.0 - smoothstep(0.76, 0.86, t);
  const moonCrossFade = smoothstep(0.84, 0.96, t);
  target.sunColor.copy(daySunColor).lerp(moonColor, smoothstep(0.78, 0.90, t));

  const daySunIntensity = lerp(3.75, 4.65, smoothstep(7, 45, sunElDeg));
  target.sunIntensity = daySunIntensity * sunCrossFade + 1.45 * moonCrossFade;

  // Sample exact sky LUT points to couple HemisphereLight & Yamuna mist
  const zenithSample = evaluatePhysicalSky(
    new THREE.Vector3(0, 1, 0),
    target.sunDirection,
    mieScale,
    sunRadiance,
    nightFactor,
    target.moonDirection,
    new THREE.Color(),
  );
  const northHorizon = evaluatePhysicalSky(
    new THREE.Vector3(0, 0.055, -1).normalize(),
    target.sunDirection,
    mieScale,
    sunRadiance,
    nightFactor,
    target.moonDirection,
    new THREE.Color(),
  );
  const solarHorizon = evaluatePhysicalSky(
    new THREE.Vector3(target.sunDirection.x, 0.06, target.sunDirection.z).normalize(),
    target.sunDirection,
    mieScale,
    sunRadiance,
    nightFactor,
    target.moonDirection,
    new THREE.Color(),
  );

  // Normalize sky samples into clean linear lighting bands (cool cobalt/lavender sky shadows vs warm sunlit faces!)
  target.hemiSkyColor
    .copy(zenithSample)
    .lerp(northHorizon, 0.32)
    .lerp(new THREE.Color('#5a8ee6'), (1 - nightFactor) * 0.38)
    .lerp(new THREE.Color('#c882b4'), dawnWeight * 0.44)
    .lerp(new THREE.Color('#4262a2'), duskWeight * 0.38)
    .lerp(new THREE.Color('#3a5894'), nightFactor * 0.72);

  // Warm marble/sandstone bounce from sunlit Agra courtyard
  target.hemiGroundColor
    .set('#6d5c4c')
    .lerp(new THREE.Color('#8e635a'), dawnWeight * 0.52)
    .lerp(new THREE.Color('#8a5838'), duskWeight * 0.58)
    .lerp(new THREE.Color('#131c30'), nightFactor);

  // Crisp photographic key-to-fill contrast: deeper cool sky shadows vs bright sunlit Makrana marble!
  target.hemiIntensity = lerp(0.32, 0.44, smoothstep(8, 45, sunElDeg)) * (1 - nightFactor * 0.50);

  // Coupled distance + height Yamuna river mist colors
  target.fogColor
    .copy(northHorizon)
    .multiplyScalar(lerp(0.82, 0.65, smoothstep(10, 46, sunElDeg)))
    .lerp(new THREE.Color('#e0a0b4'), dawnWeight * 0.48)
    .lerp(new THREE.Color('#d69a74'), duskWeight * 0.42)
    .lerp(new THREE.Color('#13223e'), nightFactor * 0.88);

  target.sunScatterColor
    .copy(solarHorizon)
    .lerp(new THREE.Color('#ffad88'), dawnWeight * 0.52)
    .lerp(new THREE.Color('#ffa64c'), duskWeight * 0.62)
    .lerp(new THREE.Color('#48689e'), nightFactor * 0.85);

  target.mistColor
    .copy(target.fogColor)
    .lerp(new THREE.Color('#f4c8d8'), dawnWeight * 0.45)
    .lerp(new THREE.Color('#ecc8a8'), duskWeight * 0.36)
    .lerp(new THREE.Color('#243b64'), nightFactor * 0.84);

  target.fogDensity = lerp(0.0012, 0.00195, clamp01(dawnWeight * 0.9 + duskWeight * 0.65 + nightFactor * 0.55));
  target.mistStrength = lerp(0.42, 0.78, clamp01(dawnWeight * 0.95 + duskWeight * 0.55 + nightFactor * 0.48));

  target.envIntensity = lerp(0.46, 0.60, smoothstep(8, 45, sunElDeg)) * (1 - nightFactor * 0.45);
  target.exposure = lerp(0.98, 1.03, dawnWeight * 0.4 + duskWeight * 0.4) * lerp(1.0, 1.08, nightFactor);

  // Water turquoise body & reflection tint coupled to time of day
  target.waterDeepColor
    .set('#0b2c36')
    .lerp(new THREE.Color('#192840'), dawnWeight * 0.55)
    .lerp(new THREE.Color('#162336'), duskWeight * 0.45)
    .lerp(new THREE.Color('#071224'), nightFactor * 0.88);

  target.waterShallowColor
    .set('#1f747b')
    .lerp(new THREE.Color('#3a5c72'), dawnWeight * 0.5)
    .lerp(new THREE.Color('#42666b'), duskWeight * 0.45)
    .lerp(new THREE.Color('#132c46'), nightFactor * 0.88);

  target.waterReflectionTint
    .set('#f4f6f8')
    .lerp(new THREE.Color('#ffd8e0'), dawnWeight * 0.16)
    .lerp(new THREE.Color('#ffe0bc'), duskWeight * 0.18)
    .lerp(new THREE.Color('#c2dafc'), nightFactor * 0.35);

  // Gentle warm inner-sanctum oil lamp glow at dusk & moonlight (restrained so arch stays sculpted, never neon red)
  target.sanctumLightIntensity = smoothstep(0.72, 0.95, t) * 7.5;

  return target;
}

export function createSkyAtmosphere(
  stage: StageHandle,
  opts: {
    initialT?: number;
    shadowMapSize?: number;
    lutWidth?: number;
    lutHeight?: number;
  } = {},
): SkyAtmosphereHandle {
  const fogUniforms = createAtmosphereFogUniforms();
  let lutW = opts.lutWidth ?? 256;
  let lutH = opts.lutHeight ?? 128;

  let lutTarget = new THREE.WebGLRenderTarget(lutW, lutH, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const lutUniforms = {
    uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
    uMoonDir: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
    uMieScale: { value: 1.0 },
    uSunRadiance: { value: 20.0 },
    uNightFactor: { value: 0.0 },
    uDawnPinkBoost: { value: 0.0 },
    uDuskGoldBoost: { value: 0.0 },
  };

  const lutGeo = new THREE.BufferGeometry();
  lutGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  lutGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const lutMat = new THREE.ShaderMaterial({
    name: 'TajSkyLutBake',
    uniforms: lutUniforms,
    vertexShader: SKY_LUT_BAKE_VERT,
    fragmentShader: SKY_LUT_BAKE_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const lutScene = new THREE.Scene();
  const lutQuad = new THREE.Mesh(lutGeo, lutMat);
  lutQuad.frustumCulled = false;
  lutScene.add(lutQuad);
  const lutCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const skyUniforms = {
    uSkyLut: { value: lutTarget.texture },
    uSunDir: { value: new THREE.Vector3() },
    uMoonDir: { value: new THREE.Vector3() },
    uSunColor: { value: new THREE.Color('#fff2dc') },
    uSunDiscIntensity: { value: 6.5 },
    uNightFactor: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const skyGeo = new THREE.SphereGeometry(680, 48, 28);
  const skyMat = new THREE.ShaderMaterial({
    name: 'TajPhysicalSkyDome',
    uniforms: skyUniforms,
    vertexShader: SKY_DOME_VERT,
    fragmentShader: SKY_DOME_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'taj_sky_dome';
  skyMesh.frustumCulled = false;
  skyMesh.castShadow = false;
  skyMesh.receiveShadow = false;
  skyMesh.userData.stageblock = {
    role: 'atmosphere',
    allowFloat: true,
    allowOverlap: true,
  };
  stage.scene.add(skyMesh);

  // Live PMREM environment probe baked from our physical sky LUT dome
  const pmremGenerator = new THREE.PMREMGenerator(stage.renderer);
  pmremGenerator.compileCubemapShader();
  const iblScene = new THREE.Scene();
  const iblSphereGeo = new THREE.SphereGeometry(12, 32, 20);
  const iblMesh = new THREE.Mesh(iblSphereGeo, skyMat);
  iblScene.add(iblMesh);
  let envRT: THREE.WebGLRenderTarget | null = null;

  // 1 Primary Shadow-Casting Directional Light (Sun / Moon)
  const shadowSize = opts.shadowMapSize ?? 2048;
  const sunLight = new THREE.DirectionalLight('#fff2df', 3.2);
  sunLight.name = 'taj_primary_sun';
  sunLight.castShadow = stage.renderer.shadowMap.enabled;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 380;
  sunLight.shadow.camera.left = -88;
  sunLight.shadow.camera.right = 88;
  sunLight.shadow.camera.top = 88;
  sunLight.shadow.camera.bottom = -88;
  sunLight.shadow.bias = -0.00028;
  sunLight.shadow.normalBias = 0.048;
  sunLight.shadow.radius = 2.2;
  stage.scene.add(sunLight);
  stage.scene.add(sunLight.target);

  // Sky-LUT-sampled HemisphereLight
  const hemiLight = new THREE.HemisphereLight('#8cb8e8', '#7a6856', 0.72);
  hemiLight.name = 'taj_sky_hemi';
  stage.scene.add(hemiLight);

  // Subtle warm oil-lamp sanctum accent inside central pishtaq (active dusk -> moonlight)
  const sanctumLight = new THREE.PointLight('#ff9a42', 0, 22, 2.0);
  sanctumLight.name = 'taj_sanctum_lamp';
  sanctumLight.position.set(0, 12.2, 24.4);
  sanctumLight.castShadow = false;
  stage.scene.add(sanctumLight);

  const state: TimeOfDaySample = {
    t: opts.initialT ?? 0.72,
    phaseLabel: 'Golden Dusk',
    sunDirection: new THREE.Vector3(),
    moonDirection: new THREE.Vector3(),
    primaryLightDirection: new THREE.Vector3(),
    sunElevationDeg: 10,
    nightFactor: 0,
    sunColor: new THREE.Color(),
    sunIntensity: 3.0,
    hemiSkyColor: new THREE.Color(),
    hemiGroundColor: new THREE.Color(),
    hemiIntensity: 0.65,
    fogColor: new THREE.Color(),
    sunScatterColor: new THREE.Color(),
    mistColor: new THREE.Color(),
    fogDensity: 0.0015,
    mistStrength: 0.5,
    envIntensity: 0.85,
    exposure: 1.02,
    waterDeepColor: new THREE.Color(),
    waterShallowColor: new THREE.Color(),
    waterReflectionTint: new THREE.Color(),
    sanctumLightIntensity: 0,
  };

  let shadowTargets: THREE.Object3D[] = [];
  let pendingIblBake = false;
  let iblCooldown = 0;
  let disposed = false;

  function bakeSkyLut(): void {
    const prevTarget = stage.renderer.getRenderTarget();
    const prevAutoClear = stage.renderer.autoClear;
    stage.renderer.autoClear = true;
    stage.renderer.setRenderTarget(lutTarget);
    stage.renderer.render(lutScene, lutCam);
    stage.renderer.setRenderTarget(prevTarget);
    stage.renderer.autoClear = prevAutoClear;
  }

  function bakePmrem(): void {
    if (disposed) return;
    const prevTarget = stage.renderer.getRenderTarget();
    const nextEnv = pmremGenerator.fromScene(iblScene, 0.04);
    stage.renderer.setRenderTarget(prevTarget);
    const oldEnv = envRT;
    envRT = nextEnv;
    stage.scene.environment = envRT.texture;
    if (oldEnv) oldEnv.dispose();
  }

  function applyState(immediateIbl: boolean, deferIbl = true): void {
    const t = state.t;
    const dawnWeight = Math.exp(-Math.pow((t - 0.02) / 0.14, 2));
    const duskWeight = Math.exp(-Math.pow((t - 0.72) / 0.13, 2));
    const mieScale = lerp(0.88, 1.48, clamp01(dawnWeight * 0.85 + duskWeight * 1.05));
    const sunRadiance = lerp(17.5, 22.0, smoothstep(6, 42, state.sunElevationDeg));

    lutUniforms.uSunDir.value.copy(state.sunDirection);
    lutUniforms.uMoonDir.value.copy(state.moonDirection);
    lutUniforms.uMieScale.value = mieScale;
    lutUniforms.uSunRadiance.value = sunRadiance;
    lutUniforms.uNightFactor.value = state.nightFactor;
    lutUniforms.uDawnPinkBoost.value = dawnWeight * 0.55;
    lutUniforms.uDuskGoldBoost.value = duskWeight * 0.62;

    skyUniforms.uSunDir.value.copy(state.sunDirection);
    skyUniforms.uMoonDir.value.copy(state.moonDirection);
    skyUniforms.uSunColor.value.copy(state.sunColor);
    skyUniforms.uSunDiscIntensity.value = lerp(7.5, 11.0, smoothstep(8, 45, state.sunElevationDeg)) * (1 - state.nightFactor);
    skyUniforms.uNightFactor.value = state.nightFactor;

    bakeSkyLut();

    // Update lights
    sunLight.color.copy(state.sunColor);
    sunLight.intensity = state.sunIntensity;
    sunLight.position.copy(state.primaryLightDirection).multiplyScalar(175);
    sunLight.target.position.set(0, 10, 20);
    sunLight.target.updateMatrixWorld();

    if (shadowTargets.length > 0) {
      fitShadowFrustum(sunLight, shadowTargets, {
        padding: 4.5,
        nearMargin: 6.0,
        farMargin: 12.0,
        texelSnap: true,
      });
    }

    hemiLight.color.copy(state.hemiSkyColor);
    hemiLight.groundColor.copy(state.hemiGroundColor);
    hemiLight.intensity = state.hemiIntensity;

    sanctumLight.intensity = state.sanctumLightIntensity;

    // Update shared Yamuna mist uniforms & renderer exposure
    fogUniforms.uAtmoFogColor.value.copy(state.fogColor);
    fogUniforms.uAtmoSunScatterColor.value.copy(state.sunScatterColor);
    fogUniforms.uAtmoMistColor.value.copy(state.mistColor);
    fogUniforms.uAtmoSunDir.value.copy(state.primaryLightDirection);
    fogUniforms.uAtmoFogDensity.value = state.fogDensity;
    fogUniforms.uAtmoMistStrength.value = state.mistStrength;
    fogUniforms.uAtmoNightFactor.value = state.nightFactor;

    stage.renderer.toneMappingExposure = state.exposure;
    stage.scene.environmentIntensity = state.envIntensity;

    if (immediateIbl) {
      bakePmrem();
      pendingIblBake = false;
      iblCooldown = 0.08;
    } else if (deferIbl) {
      pendingIblBake = true;
    }
  }

  function setTimeOfDay(t: number, setOpts?: { immediateIbl?: boolean; deferIbl?: boolean }): void {
    computeTimeOfDayState(t, state);
    applyState(Boolean(setOpts?.immediateIbl), setOpts?.deferIbl ?? true);
  }

  function setLutResolution(width: number, height: number): void {
    const w = Math.max(64, Math.round(width));
    const h = Math.max(32, Math.round(height));
    if (w === lutW && h === lutH) return;
    lutW = w;
    lutH = h;
    const oldTarget = lutTarget;
    lutTarget = new THREE.WebGLRenderTarget(lutW, lutH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    });
    skyUniforms.uSkyLut.value = lutTarget.texture;
    oldTarget.dispose();
    bakeSkyLut();
    bakePmrem();
  }

  function fitShadows(targets: THREE.Object3D[]): void {
    shadowTargets = targets;
    if (targets.length > 0) {
      fitShadowFrustum(sunLight, targets, {
        padding: 4.5,
        nearMargin: 6.0,
        farMargin: 12.0,
        texelSnap: true,
      });
    }
  }

  function update(dt: number, elapsed: number): void {
    skyUniforms.uTime.value = elapsed;
    fogUniforms.uAtmoTime.value = elapsed;
    skyMesh.position.copy(stage.camera.position);

    if (pendingIblBake) {
      iblCooldown -= dt;
      if (iblCooldown <= 0) {
        bakePmrem();
        pendingIblBake = false;
        iblCooldown = 0.1;
      }
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    stage.scene.remove(skyMesh);
    stage.scene.remove(sunLight);
    stage.scene.remove(sunLight.target);
    stage.scene.remove(hemiLight);
    stage.scene.remove(sanctumLight);
    if (envRT) {
      if (stage.scene.environment === envRT.texture) stage.scene.environment = null;
      envRT.dispose();
      envRT = null;
    }
    lutTarget.dispose();
    lutGeo.dispose();
    lutMat.dispose();
    skyGeo.dispose();
    skyMat.dispose();
    iblSphereGeo.dispose();
    pmremGenerator.dispose();
    sunLight.dispose();
    hemiLight.dispose();
    sanctumLight.dispose();
  }

  // Initial synchronous sky LUT + PMREM bake
  computeTimeOfDayState(opts.initialT ?? 0.72, state);
  applyState(true);

  return {
    fogUniforms,
    sunLight,
    hemiLight,
    sanctumLight,
    skyMesh,
    state,
    getTimeOfDay: () => state.t,
    setTimeOfDay,
    setLutResolution,
    fitShadows,
    update,
    dispose,
  };
}
