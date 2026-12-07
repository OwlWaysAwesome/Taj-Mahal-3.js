import * as THREE from 'three';
import { AtmosphereUniforms } from './atmosphere';
import { WORLD } from './config';
import {
  OrnamentPipelineBundle,
  createOrnamentPipeline,
  injectParallaxOcclusionMapping,
} from './ornamentPipeline';

// Shared GLSL procedural noise, Worley cellular grain, razor-fine 2-3mm ashlar hairlines, and Yamuna river mist
const WORLD_NOISE_GLSL = /* glsl */ `
  float wHash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  vec3 wHash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  float wNoise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(wHash31(i + vec3(0,0,0)), wHash31(i + vec3(1,0,0)), f.x),
        mix(wHash31(i + vec3(0,1,0)), wHash31(i + vec3(1,1,0)), f.x),
        f.y
      ),
      mix(
        mix(wHash31(i + vec3(0,0,1)), wHash31(i + vec3(1,0,1)), f.x),
        mix(wHash31(i + vec3(0,1,1)), wHash31(i + vec3(1,1,1)), f.x),
        f.y
      ),
      f.z
    );
  }

  float wFbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * wNoise3(p);
      p = p * 2.03 + vec3(13.1, 7.7, 5.3);
      a *= 0.5;
    }
    return v;
  }

  float wWorley3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float minD = 1.0;
    for (int z = -1; z <= 1; z++) {
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          vec3 nb = vec3(float(x), float(y), float(z));
          vec3 rnd = wHash33(i + nb);
          vec3 diff = nb + rnd - f;
          minD = min(minD, dot(diff, diff));
        }
      }
    }
    return sqrt(minD);
  }

  // Razor-fine 2-3mm recessed hairline ashlar marble slab evaluator (ZERO dark bathroom-tile grout!)
  // Returns: x = hairline seam mask [0..1], y = per-block random hash, z = bevel dU, w = bevel dV
  vec4 evalAshlarGrid(vec3 wp, vec3 wn, float blockW, float blockH, float seamWidthMeters) {
    vec3 awn = abs(wn);
    vec2 uv;
    float isHorizontal = step(0.75, awn.y);
    if (isHorizontal > 0.5) {
      uv = vec2(wp.x / blockW, wp.z / blockW);
    } else if (awn.z >= awn.x) {
      uv = vec2(wp.x / blockW, wp.y / blockH);
    } else {
      uv = vec2(wp.z / blockW, wp.y / blockH);
    }

    float row = floor(uv.y);
    float uShift = uv.x + (1.0 - isHorizontal) * 0.5 * mod(row, 2.0);
    vec2 cell = vec2(floor(uShift), row);
    vec2 f = fract(vec2(uShift, uv.y));

    float blockHash = wHash31(vec3(cell, floor((wp.x + wp.y + wp.z) * 0.05)));

    // 2.5mm physical hairline seam normalized by block dimension
    float jW = seamWidthMeters / blockW;
    float jH = seamWidthMeters / (isHorizontal > 0.5 ? blockW : blockH);

    float edgeU = min(f.x, 1.0 - f.x);
    float edgeV = min(f.y, 1.0 - f.y);

    float mortarU = 1.0 - smoothstep(jW * 0.25, jW * 1.4, edgeU);
    float mortarV = 1.0 - smoothstep(jH * 0.25, jH * 1.4, edgeV);
    float mortar = clamp(max(mortarU, mortarV), 0.0, 1.0);

    // Subtle analytical recessed bevel normal dip along the 2-3mm hairline seam
    float bevelW = jW * 3.2;
    float bevelH = jH * 3.2;
    float sU = (1.0 - smoothstep(0.0, bevelW, f.x)) - (1.0 - smoothstep(0.0, bevelW, 1.0 - f.x));
    float sV = (1.0 - smoothstep(0.0, bevelH, f.y)) - (1.0 - smoothstep(0.0, bevelH, 1.0 - f.y));

    return vec4(mortar, blockHash, sU, sV);
  }

  // Photographic aerial perspective:
  // Keeps foreground monument & Charbagh gardens (z = 0..175m) crystal-clear with high midtone contrast,
  // while lush Yamuna river mist builds BEHIND the northern plinth (z < -20m) and in the far distance!
  vec3 applyYamunaMist(
    vec3 color,
    vec3 worldPos,
    vec3 camPos,
    vec3 mistColor,
    float mistDensity,
    float heightFalloff,
    vec3 sunDir,
    vec3 sunColor,
    float nightFactor
  ) {
    vec3 diff = worldPos - camPos;
    float dist = length(diff);
    vec3 rayDir = diff / max(dist, 0.0001);

    // Zero river fog inside the closed marble tomb chamber
    float insideTomb = step(abs(worldPos.x), 15.5) * step(abs(worldPos.z), 21.0) * step(6.2, worldPos.y) * step(worldPos.y, 32.0);

    float avgH = max((worldPos.y + camPos.y) * 0.5, -6.0);
    // Keep foreground (z > -15m, dist < 190m) super crisp; ramp Yamuna river mist richly behind plinth (z < -20m)!
    float behindPlinth = smoothstep(-10.0, -68.0, worldPos.z);
    float farHorizon = smoothstep(140.0, 420.0, dist);
    float fgScale = mix(0.24, 1.0, max(behindPlinth, farHorizon));
    float riverBoost = 1.0 + behindPlinth * 3.6;

    float heightFactor = exp(-max(avgH + 2.0, 0.0) * heightFalloff);
    float optical = dist * mistDensity * fgScale * (0.45 + 0.55 * heightFactor) * riverBoost * (1.0 - insideTomb * 0.95);
    float fogAmt = clamp(1.0 - exp(-optical), 0.0, 0.94);

    float sunAlign = max(dot(rayDir, normalize(sunDir)), 0.0);
    vec3 scatterTint = mistColor + sunColor * pow(sunAlign, 6.0) * 0.24 * (1.0 - nightFactor);

    return mix(color, scatterTint, fogAmt);
  }
`;

// Analytical Mughal Pierced Marble Jali Lattice SDF (8-pointed star & octagonal interlocking screen)
const JALI_LATTICE_GLSL = /* glsl */ `
  float evalJaliApertureSdf(vec2 uvMeters, float tileScale) {
    vec2 p = fract(uvMeters / tileScale) - 0.5;
    vec2 ap = abs(p);

    float outerBar = max(ap.x, ap.y);
    vec2 rot45 = vec2(p.x + p.y, p.y - p.x) * 0.70710678;
    vec2 ar = abs(rot45);
    float octRing = abs(max(max(ap.x, ap.y), max(ar.x, ar.y)) - 0.31);
    float starRing = abs(min(max(ap.x, ap.y), max(ar.x, ar.y)) - 0.145);
    float spokeCard = min(ap.x, ap.y);
    float spokeDiag = min(ar.x, ar.y);

    float stoneMask = min(
      min(0.5 - outerBar, octRing),
      min(starRing, min(spokeCard, spokeDiag) + 0.018)
    );
    return stoneMask - 0.068;
  }
`;

export interface TajMaterials {
  makranaMarble: THREE.MeshPhysicalMaterial;
  marbleCarved: THREE.MeshPhysicalMaterial;
  monolithMarble: THREE.MeshPhysicalMaterial;
  pietraDura: THREE.MeshStandardMaterial;
  redSandstone: THREE.MeshStandardMaterial;
  buffSandstone: THREE.MeshStandardMaterial;
  gildedBrass: THREE.MeshStandardMaterial;
  darkBronze: THREE.MeshStandardMaterial;
  darkRecess: THREE.MeshStandardMaterial;
  gardenLawn: THREE.MeshStandardMaterial;
  cypressFoliage: THREE.MeshStandardMaterial;
  cypressDepthMaterial: THREE.MeshDepthMaterial;
  cypressTrunk: THREE.MeshStandardMaterial;
  hedgeFoliage: THREE.MeshStandardMaterial;
  bronzeGrate: THREE.MeshStandardMaterial;
  birdSilhouette: THREE.MeshStandardMaterial;
  poolBasin: THREE.MeshStandardMaterial;
  calligraphyBand: THREE.MeshPhysicalMaterial;
  pietraDado: THREE.MeshPhysicalMaterial;
  pietraSpandrel: THREE.MeshPhysicalMaterial;
  muqarnasVault: THREE.MeshPhysicalMaterial;
  parapetFrieze: THREE.MeshPhysicalMaterial;
  chevronPillar: THREE.MeshPhysicalMaterial;
  interiorFloor: THREE.MeshPhysicalMaterial;
  jaliScreen: THREE.MeshPhysicalMaterial;
  jaliDepthMaterial: THREE.MeshDepthMaterial;
  windowDiffuser: THREE.MeshStandardMaterial;
  sanctuaryLampGlow: THREE.MeshStandardMaterial;
  fountainSheetTexture: THREE.CanvasTexture;
  dispose: () => void;
}

type MaterialKind =
  | 'makrana'
  | 'carved'
  | 'monolith'
  | 'pietra'
  | 'sandstone'
  | 'buff'
  | 'brass'
  | 'recess'
  | 'lawn'
  | 'cypress'
  | 'trunk'
  | 'hedge'
  | 'grate'
  | 'basin'
  | 'ornament';

function enhanceMaterial<T extends THREE.MeshStandardMaterial>(
  mat: T,
  kind: MaterialKind,
  atmo: AtmosphereUniforms,
  pomOpts?: { heightMap: THREE.Texture; scale: number; cacheSuffix: string }
): T {
  mat.customProgramCacheKey = () => `taj_p5_${kind}${pomOpts ? '_' + pomOpts.cacheSuffix : ''}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = atmo.uSunDir;
    shader.uniforms.uSunColor = atmo.uSunColor;
    shader.uniforms.uMistColor = atmo.uMistColor;
    shader.uniforms.uMistDensity = atmo.uMistDensity;
    shader.uniforms.uMistHeightFalloff = atmo.uMistHeightFalloff;
    shader.uniforms.uNightFactor = atmo.uNightFactor;
    shader.uniforms.uWaterLevel = atmo.uWaterLevel;
    shader.uniforms.uTime = atmo.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying vec3 vTajWorldPos;
        varying vec3 vTajWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        kind === 'cypress'
          ? `#include <begin_vertex>
            float swayWeight = smoothstep(0.4, 7.5, position.y);
            vec4 instWorld = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              instWorld = instanceMatrix * instWorld;
            #endif
            float phase = instWorld.x * 0.37 + instWorld.z * 0.23;
            transformed.x += sin(uTime * 1.45 + phase) * 0.08 * swayWeight;
            transformed.z += cos(uTime * 1.15 + phase * 1.3) * 0.05 * swayWeight;`
          : `#include <begin_vertex>`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 tajWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          tajWp = instanceMatrix * tajWp;
        #endif
        tajWp = modelMatrix * tajWp;
        vTajWorldPos = tajWp.xyz;
        vec3 tajWn = objectNormal;
        #ifdef USE_INSTANCING
          tajWn = mat3(instanceMatrix) * tajWn;
        #endif
        vTajWorldNormal = normalize(mat3(modelMatrix) * tajWn);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uMistColor;
        uniform float uMistDensity;
        uniform float uMistHeightFalloff;
        uniform float uNightFactor;
        uniform float uWaterLevel;
        uniform float uTime;
        varying vec3 vTajWorldPos;
        varying vec3 vTajWorldNormal;
        ${WORLD_NOISE_GLSL}`
      );

    let colorPatch = '';
    let roughnessPatch = '';
    let normalPatch = '';

    if (kind === 'makrana' || kind === 'carved' || kind === 'monolith') {
      const isCarved = kind === 'carved';
      const isMonolith = kind === 'monolith';
      colorPatch = /* glsl */ `
        vec3 wp = vTajWorldPos;
        vec3 wn = normalize(vTajWorldNormal);

        // 1. Razor-fine 2.5mm hairline ashlar seams on masonry (ZERO seams on sculpted cenotaph monoliths!)
        vec4 ashlar = evalAshlarGrid(wp, wn, 1.15, 0.68, 0.0032);
        float mortarMask = ${isMonolith ? '0.0' : 'ashlar.x'};
        float blockHash = ${isMonolith ? '0.5' : 'ashlar.y'};

        // 2. Domain-warped grey-gold Makrana calcite mineral veins
        vec3 blockOffset = vec3(blockHash * 7.3, blockHash * 3.9, blockHash * 5.1);
        float warp1 = wFbm3((wp + blockOffset) * 0.28);
        float warp2 = wFbm3((wp + blockOffset) * 0.72 + vec3(warp1 * 2.2));
        float veinArg = (wp.x * 0.45 + wp.y * 0.72 + wp.z * 0.36) + warp1 * 3.6 + warp2 * 1.8;
        float veinRidge = 1.0 - abs(sin(veinArg * 2.1));
        float fineVein = pow(clamp(veinRidge, 0.0, 1.0), 4.8);
        float broadVein = smoothstep(0.28, 0.78, warp2);
        float microGrain = wNoise3(wp * 5.8);

        // Clamped linear Makrana ivory albedo with authentic aged Agra stone variation (kills smooth clay-ball look!)
        vec3 warmIvory = vec3(0.824, 0.790, 0.736);
        vec3 coolPearl = vec3(0.728, 0.734, 0.746);
        vec3 sandOchre = vec3(0.778, 0.716, 0.626);
        float macroCloud = wFbm3(wp * 0.085);
        vec3 baseSlab = mix(coolPearl, warmIvory, 0.30 + blockHash * 0.70);
        baseSlab = mix(baseSlab, sandOchre, smoothstep(0.46, 0.84, macroCloud) * 0.36);

        // Pass 6: Staggered Spherical/Cylindrical Coursed Ashlar Blocks on the Monumental Outer Dome!
        // Matches Reference Photos image_758d75.jpg & image_75903b.jpg (~0.90m tall courses, staggered slabs)
        float domeSeam = 0.0;
        float onMainDome = smoothstep(43.2, 45.4, wp.y) * smoothstep(16.2, 13.4, length(wp.xz));
        if (onMainDome > 0.01) {
          float dAng = atan(wp.z, wp.x);
          float courseH = 0.88;
          float dRing = floor((wp.y - 44.6) / courseH);
          float dRad = max(length(wp.xz), 0.35);
          float dCols = max(floor((dRad * 6.28318) / 1.38), 6.0);
          float uCoord = (dAng / 6.28318 + 0.5) * dCols + mod(dRing, 2.0) * 0.5;
          float dCol = floor(uCoord);

          float dHash = wHash31(vec3(dCol, dRing, 17.3));
          float dHash2 = wHash31(vec3(dCol * 0.73, dRing * 0.81, 31.7));
          float dCloud = wFbm3(wp * 0.14);

          vec3 domeCream = vec3(0.842, 0.812, 0.758);
          vec3 domeOchre = vec3(0.768, 0.672, 0.548);
          vec3 domeIvory = vec3(0.778, 0.742, 0.680);
          vec3 domeCool = vec3(0.642, 0.646, 0.656);

          vec3 domePatch = mix(domeCool, domeCream, dHash);
          domePatch = mix(domePatch, domeIvory, smoothstep(0.22, 0.78, dHash2) * 0.58);
          domePatch = mix(domePatch, domeOchre, smoothstep(0.35, 0.82, dCloud * 0.50 + dHash2 * 0.50) * 0.74);

          // Crisp staggered stone block hairline joints around each dome course
          float ringFrac = fract((wp.y - 44.6) / courseH);
          float colFrac = fract(uCoord);
          float seamH = 1.0 - smoothstep(0.018, 0.062, min(ringFrac, 1.0 - ringFrac));
          float seamV = 1.0 - smoothstep(0.018, 0.058, min(colFrac, 1.0 - colFrac));
          domeSeam = max(seamH, seamV) * onMainDome;
          domePatch *= 1.0 - domeSeam * 0.145;
          baseSlab = mix(baseSlab, domePatch, onMainDome * 0.98);
        }

        // Subtle crevice shading on the 32-petal carved inverted lotus collar (y in 63.8..66.9m) so petals read crisply!
        float onLotus = smoothstep(63.6, 64.2, wp.y) * smoothstep(67.2, 66.6, wp.y) * smoothstep(6.2, 4.6, length(wp.xz));
        if (onLotus > 0.01 && ${isCarved ? 'true' : 'false'}) {
          float lAng = atan(wp.z, wp.x);
          float petalRidge = 0.5 + 0.5 * cos(lAng * 32.0);
          float beadBand = exp(-pow((wp.y - 64.18) / 0.24, 2.0));
          baseSlab *= mix(1.0, 0.76 + 0.30 * petalRidge - beadBand * 0.16, onLotus);
        }

        vec3 goldCalcite = vec3(0.742, 0.690, 0.608);
        vec3 greyCalcite = vec3(0.660, 0.668, 0.684);
        vec3 col = mix(baseSlab, goldCalcite, broadVein * 0.30);
        col = mix(col, greyCalcite, fineVein * 0.24);
        col *= 0.96 + 0.07 * microGrain;
        col = clamp(col, vec3(0.580), vec3(0.842));

        // Subtle recessed hairline seam darkening (NEVER dark grey bathroom grout!)
        col *= 1.0 - mortarMask * ${isCarved ? '0.092' : '0.078'} * (1.0 - onMainDome * 0.85);

        ${isCarved ? `
          float reliefShade = wFbm3(wp * 1.8);
          col *= 0.91 + 0.12 * reliefShade;
        ` : ''}

        // 3. Contact grounding AO, strong underside crevice darkening (chhajjas/iwans) & rainwater streaking under cornices
        float groundAo = smoothstep(0.0, 0.75, wp.y);
        float terraceAo = smoothstep(0.0, 0.82, abs(wp.y - ${WORLD.PLINTH_HEIGHT.toFixed(2)}));
        float contactAo = mix(0.72, 1.0, min(groundAo, terraceAo));
        float undersideAo = mix(1.0, 0.64, smoothstep(-0.12, -0.78, wn.y));
        float streakNoise = wFbm3(vec3(wp.x * 2.1, wp.y * 0.16, wp.z * 2.1));
        float underCornice =
          exp(-abs(wp.y - 6.1) * 1.35) +
          exp(-abs(wp.y - 17.2) * 1.15) +
          exp(-abs(wp.y - 28.0) * 1.05) +
          exp(-abs(wp.y - 39.8) * 0.95) +
          exp(-abs(wp.y - 44.5) * 0.9);
        float rainStreak = clamp(underCornice, 0.0, 1.0) * smoothstep(0.42, 0.80, streakNoise) * (1.0 - abs(wn.y));
        col *= contactAo * undersideAo * mix(1.0, 0.82, rainStreak) * mix(0.90, 1.0, smoothstep(0.0, 2.2, wp.y));

        // Subtle foot-traffic step wear along central path of the South Ceremonial Stairway
        float onStairPath = smoothstep(3.6, 1.4, abs(wp.x)) * smoothstep(51.5, 49.5, wp.z) * smoothstep(37.5, 39.5, wp.z) * smoothstep(0.65, 0.92, wn.y);
        col *= mix(1.0, 0.955, onStairPath);

        // 4. Darkened glossy wet marble rim margin along every stone edge touching pool water
        float inPoolCorridor = smoothstep(14.5, 11.5, abs(wp.x)) * smoothstep(49.5, 50.6, wp.z) * smoothstep(157.5, 155.8, wp.z);
        float nearInnerRim = smoothstep(4.55, 3.85, abs(wp.x)) + smoothstep(6.1, 5.2, max(abs(wp.x), abs(wp.z - ${WORLD.TANK_CENTER_Z.toFixed(1)})));
        float wetNoise = wNoise3(wp * 4.5) * 0.06;
        float distAboveWater = wp.y - uWaterLevel;
        float wetMask = inPoolCorridor * clamp(nearInnerRim, 0.0, 1.0) * (1.0 - smoothstep(0.04, 0.25 + wetNoise, distAboveWater)) * smoothstep(-0.45, -0.04, distAboveWater);
        col *= mix(1.0, 0.54, wetMask);

        diffuseColor.rgb = col;
      `;

      roughnessPatch = /* glsl */ `
        vec3 rWp = vTajWorldPos;
        vec3 rWn = normalize(vTajWorldNormal);
        float rMacro = wFbm3(rWp * 0.28);
        float rMicro = wNoise3(rWp * 4.2);

        float lowerTouch = 1.0 - smoothstep(1.8, 12.0, rWp.y);
        float terracePolish = smoothstep(0.75, 0.95, abs(rWn.y)) * smoothstep(1.2, 0.0, abs(rWp.y - ${WORLD.PLINTH_HEIGHT.toFixed(2)}));
        float upperWeather = smoothstep(14.0, 38.0, rWp.y);
        float zoneR = mix(0.36, 0.25, max(lowerTouch * 0.75, terracePolish));
        zoneR = mix(zoneR, ${isCarved ? '0.60' : '0.55'}, upperWeather);

        float stairStepWear = smoothstep(3.6, 1.4, abs(rWp.x)) * smoothstep(51.5, 49.5, rWp.z) * smoothstep(37.5, 39.5, rWp.z) * smoothstep(0.65, 0.92, rWn.y);
        // Per-block roughness breakup across every exterior ashlar slab (0.22 - 0.58)
        vec4 rAsh = evalAshlarGrid(rWp, rWn, 1.15, 0.68, 0.0032);
        float blockRoughShift = (rAsh.y - 0.5) * 0.14;
        float baseR = clamp(${isMonolith ? '0.28' : 'zoneR'} + blockRoughShift + (rMacro - 0.5) * 0.16 + (rMicro - 0.5) * 0.08, 0.22, 0.62);
        baseR = mix(baseR, 0.18, stairStepWear * 0.65);

        float inPoolR = smoothstep(14.5, 11.5, abs(rWp.x)) * smoothstep(49.5, 50.6, rWp.z) * smoothstep(157.5, 155.8, rWp.z);
        float nearRimR = smoothstep(4.55, 3.85, abs(rWp.x)) + smoothstep(6.1, 5.2, max(abs(rWp.x), abs(rWp.z - ${WORLD.TANK_CENTER_Z.toFixed(1)})));
        float wDistR = rWp.y - uWaterLevel;
        float wetR = inPoolR * clamp(nearRimR, 0.0, 1.0) * (1.0 - smoothstep(0.04, 0.26, wDistR)) * smoothstep(-0.45, -0.04, wDistR);
        roughnessFactor = mix(baseR, 0.09, wetR);
      `;

      normalPatch = /* glsl */ `
        {
          vec3 wnN = normalize(vTajWorldNormal);
          vec4 aN = evalAshlarGrid(vTajWorldPos, wnN, 1.15, 0.68, 0.0032);
          vec3 awnN = abs(wnN);
          vec3 tanU = awnN.y > 0.75 ? vec3(1.0, 0.0, 0.0) : (awnN.z >= awnN.x ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0));
          vec3 tanV = awnN.y > 0.75 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
          vec3 bevelW = tanU * aN.z + tanV * aN.w;
          // Cylindrical/spherical dome block course normal beveling on the outer dome (y > 44m)
          float onDomeN = smoothstep(43.2, 45.4, vTajWorldPos.y) * smoothstep(16.2, 13.4, length(vTajWorldPos.xz));
          if (onDomeN > 0.01) {
            float dRingFrac = fract((vTajWorldPos.y - 44.6) / 0.88);
            float dSlopeY = (1.0 - smoothstep(0.0, 0.08, dRingFrac)) - (1.0 - smoothstep(0.0, 0.08, 1.0 - dRingFrac));
            bevelW = mix(bevelW, vec3(0.0, dSlopeY * 1.45, 0.0), onDomeN);
          }
          vec3 bevelV = (viewMatrix * vec4(bevelW, 0.0)).xyz;

          vec3 pN = vTajWorldPos * ${isCarved ? '2.8' : '2.4'};
          float eps = 0.04;
          float nC = wNoise3(pN);
          vec3 gradW = vec3(
            wNoise3(pN + vec3(eps, 0.0, 0.0)) - nC,
            wNoise3(pN + vec3(0.0, eps, 0.0)) - nC,
            wNoise3(pN + vec3(0.0, 0.0, eps)) - nC
          ) / eps;
          vec3 gradV = (viewMatrix * vec4(gradW, 0.0)).xyz;
          vec3 combined = (gradV - normal * dot(gradV, normal)) * ${isCarved ? '0.022' : '0.011'}
                        + (bevelV - normal * dot(bevelV, normal)) * ${isMonolith ? '0.0' : '0.13'};
          normal = normalize(normal - combined);
        }
      `;
    } else if (kind === 'sandstone') {
      colorPatch = /* glsl */ `
        vec3 wp = vTajWorldPos;
        vec3 wn = normalize(vTajWorldNormal);
        float strata = wFbm3(vec3(wp.x * 0.14, wp.y * 0.85, wp.z * 0.14));
        float worley = wWorley3(wp * 2.8);
        float fineGrain = wNoise3(wp * 8.5);
        vec4 ashlarS = evalAshlarGrid(wp, wn, 1.15, 0.56, 0.008);
        float mortarS = ashlarS.x;
        float blockS = ashlarS.y;

        vec3 deepCrimson = vec3(0.145, 0.038, 0.030);
        vec3 terracotta = vec3(0.265, 0.078, 0.048);
        vec3 warmOchre = vec3(0.35, 0.142, 0.076);
        vec3 chalkyDust = vec3(0.42, 0.33, 0.27);

        vec3 col = mix(deepCrimson, terracotta, clamp(strata * 0.78 + blockS * 0.32, 0.0, 1.0));
        col = mix(col, warmOchre, smoothstep(0.54, 0.88, strata) * 0.50);
        col *= 0.88 + 0.22 * worley;
        col *= 0.94 + 0.12 * fineGrain;

        float edgeWear = clamp((abs(ashlarS.z) + abs(ashlarS.w)) * 0.55 + smoothstep(0.65, 0.95, wn.y) * 0.32, 0.0, 1.0);
        col = mix(col, chalkyDust, edgeWear * smoothstep(0.35, 0.75, worley) * 0.25);
        col = mix(col, vec3(0.36, 0.28, 0.22), mortarS * 0.30);
        col *= mix(0.62, 1.0, smoothstep(0.0, 0.95, wp.y));

        // Aggressive photographic silhouette darkening inside the Great Gate vaulted archway (z in [157.5, 179.5])
        float insideGate = smoothstep(157.4, 159.4, wp.z) * smoothstep(179.6, 177.2, wp.z) * smoothstep(12.2, 6.2, abs(wp.x));
        col *= mix(1.0, 0.14, insideGate);
        diffuseColor.rgb = col;
      `;
      roughnessPatch = /* glsl */ `
        float wR = wWorley3(vTajWorldPos * 2.6);
        float rS = wFbm3(vTajWorldPos * 0.6);
        roughnessFactor = clamp(0.78 + (rS - 0.5) * 0.18 + (wR - 0.5) * 0.12, 0.64, 0.94);
      `;
      normalPatch = /* glsl */ `
        {
          vec3 wnS = normalize(vTajWorldNormal);
          vec4 aS = evalAshlarGrid(vTajWorldPos, wnS, 1.15, 0.56, 0.008);
          vec3 awnS = abs(wnS);
          vec3 tanU = awnS.y > 0.75 ? vec3(1.0, 0.0, 0.0) : (awnS.z >= awnS.x ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0));
          vec3 tanV = awnS.y > 0.75 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
          vec3 bevelV = (viewMatrix * vec4(tanU * aS.z + tanV * aS.w, 0.0)).xyz;

          vec3 pN = vTajWorldPos * 3.8;
          float eps = 0.04;
          float nC = wNoise3(pN);
          vec3 gradW = vec3(
            wNoise3(pN + vec3(eps, 0.0, 0.0)) - nC,
            wNoise3(pN + vec3(0.0, eps, 0.0)) - nC,
            wNoise3(pN + vec3(0.0, 0.0, eps)) - nC
          ) / eps;
          vec3 gradV = (viewMatrix * vec4(gradW, 0.0)).xyz;
          vec3 combined = (gradV - normal * dot(gradV, normal)) * 0.068
                        + (bevelV - normal * dot(bevelV, normal)) * 0.24;
          normal = normalize(normal - combined);
        }
      `;
    } else if (kind === 'buff') {
      colorPatch = /* glsl */ `
        vec3 wp = vTajWorldPos;
        float m = wFbm3(wp * 0.18);
        vec4 ashlarB = evalAshlarGrid(wp, normalize(vTajWorldNormal), 1.25, 1.25, 0.006);
        float checker = mod(floor(wp.x / 1.25) + floor(wp.z / 1.25), 2.0);
        vec3 c1 = vec3(0.54, 0.45, 0.36);
        vec3 c2 = vec3(0.46, 0.37, 0.29);
        vec3 col = mix(c1, c2, checker * 0.35 + (m - 0.5) * 0.25 + (ashlarB.y - 0.5) * 0.12);
        col *= 1.0 - ashlarB.x * 0.14;
        // Deep shadowed floor inside the Great Gate portal for true silhouette framing
        float insideGateFloor = smoothstep(157.2, 159.8, wp.z) * smoothstep(179.6, 177.0, wp.z) * smoothstep(12.0, 5.8, abs(wp.x));
        col *= mix(1.0, 0.16, insideGateFloor);
        diffuseColor.rgb = col;
      `;
      roughnessPatch = /* glsl */ `
        float rB = wFbm3(vTajWorldPos * 0.5);
        roughnessFactor = clamp(0.56 + (rB - 0.5) * 0.24, 0.36, 0.78);
      `;
    } else if (kind === 'pietra') {
      colorPatch = /* glsl */ `
        float m = wNoise3(vTajWorldPos * 2.5);
        diffuseColor.rgb = mix(vec3(0.055, 0.058, 0.068), vec3(0.11, 0.105, 0.11), m);
      `;
      roughnessPatch = /* glsl */ `
        roughnessFactor = clamp(0.16 + wNoise3(vTajWorldPos * 3.0) * 0.12, 0.12, 0.34);
      `;
    } else if (kind === 'brass') {
      colorPatch = /* glsl */ `
        // Authentic dark weathered Mughal bronze / aged gilded kalasha finial (matching image_758d75.jpg & image_75903b.jpg!)
        float patina = wFbm3(vTajWorldPos * 1.8);
        vec3 agedGold = vec3(0.46, 0.34, 0.16);
        vec3 darkWeatheredBronze = vec3(0.18, 0.14, 0.09);
        diffuseColor.rgb = mix(agedGold, darkWeatheredBronze, 0.36 + patina * 0.48);
      `;
      roughnessPatch = /* glsl */ `
        roughnessFactor = clamp(0.24 + wFbm3(vTajWorldPos * 2.2) * 0.20, 0.18, 0.46);
      `;
    } else if (kind === 'recess') {
      colorPatch = /* glsl */ `
        // Deep shadowed iwan cavity backing + subtle warm golden 2400K sanctuary lamp glow spilling softly
        // inside the arched South doorway vestibule (z in [10..23], |x| < 3.2) so the portal feels alive & sacred!
        vec3 wp = vTajWorldPos;
        float n = wNoise3(wp * 2.5);
        vec3 baseDark = mix(vec3(0.015, 0.016, 0.024), vec3(0.032, 0.028, 0.036), n);
        float inSouthSanctuary = smoothstep(3.2, 0.4, abs(wp.x)) * smoothstep(23.2, 14.0, wp.z) * smoothstep(8.0, 12.0, wp.z) * smoothstep(16.0, 8.2, wp.y);
        float hearthFalloff = exp(-length(vec2(wp.x * 0.65, (wp.y - 10.6) * 0.45)) * 0.52);
        vec3 warmSanctuaryBounce = vec3(0.32, 0.145, 0.048) * hearthFalloff * inSouthSanctuary;
        diffuseColor.rgb = baseDark + warmSanctuaryBounce;
      `;
    } else if (kind === 'lawn') {
      colorPatch = /* glsl */ `
        vec3 wp = vTajWorldPos;
        float m1 = wFbm3(wp * 0.06);
        float m2 = wFbm3(wp * 0.45);
        float blade = wNoise3(wp * 6.5);
        float stripe = 0.5 + 0.5 * sin(wp.x * 0.85);
        vec3 deepGrass = vec3(0.056, 0.118, 0.042);
        vec3 sunlitGrass = vec3(0.118, 0.192, 0.064);
        vec3 dryTip = vec3(0.17, 0.165, 0.075);
        vec3 col = mix(deepGrass, sunlitGrass, m1 * 0.75 + stripe * 0.16);
        col = mix(col, dryTip, smoothstep(0.62, 0.92, m2) * 0.30);
        col *= 0.88 + 0.22 * blade;

        // Pass 7: Geometric Mughal Charbagh Blooming Flowerbed Parterres (0 extra draw calls!)
        // Runs delicately inside the manicured lawn borders flanking the walkways & central lotus tank!
        float inCharbagh = step(52.0, wp.z) * step(wp.z, 155.0) * step(11.3, abs(wp.x)) * step(abs(wp.x), 108.0);
        float alongPoolBed = smoothstep(11.3, 11.7, abs(wp.x)) * smoothstep(14.6, 14.1, abs(wp.x)) * smoothstep(5.8, 6.4, abs(wp.z - ${WORLD.TANK_CENTER_Z.toFixed(1)}));
        float alongCrossBed = smoothstep(5.9, 6.4, abs(wp.z - ${WORLD.TANK_CENTER_Z.toFixed(1)})) * smoothstep(9.2, 8.7, abs(wp.z - ${WORLD.TANK_CENTER_Z.toFixed(1)}));
        float bedMask = clamp(max(alongPoolBed, alongCrossBed), 0.0, 1.0) * inCharbagh;
        if (bedMask > 0.01) {
          float soil = wFbm3(wp * 3.8);
          float bloomCell = wNoise3(wp * 9.5);
          float bloomFine = wNoise3(wp * 22.0 + vec3(4.2, 0.0, 7.1));
          vec3 darkFoliageBed = mix(vec3(0.032, 0.068, 0.028), vec3(0.062, 0.105, 0.038), soil);
          // Warm Mughal crimson roses, golden marigolds & pale jasmine clusters!
          vec3 roseCol = vec3(0.46, 0.095, 0.105);
          vec3 marigoldCol = vec3(0.62, 0.34, 0.055);
          vec3 jasmineCol = vec3(0.66, 0.62, 0.54);
          vec3 blossom = mix(roseCol, marigoldCol, smoothstep(0.32, 0.68, wNoise3(wp * 1.4)));
          blossom = mix(blossom, jasmineCol, smoothstep(0.74, 0.88, wNoise3(wp * 2.2 + 9.0)) * 0.7);
          float flowerDot = smoothstep(0.56, 0.80, bloomCell * 0.55 + bloomFine * 0.45);
          vec3 bedCol = mix(darkFoliageBed, blossom, flowerDot * 0.82);
          col = mix(col, bedCol, bedMask * 0.92);
        }

        float edgeAo = smoothstep(9.5, 11.4, abs(wp.x));
        col *= mix(0.68, 1.0, edgeAo);
        diffuseColor.rgb = col;
      `;
      roughnessPatch = /* glsl */ `
        roughnessFactor = clamp(0.84 + wNoise3(vTajWorldPos * 3.0) * 0.12, 0.78, 0.96);
      `;
    } else if (kind === 'cypress') {
      colorPatch = /* glsl */ `
        vec3 wp = vTajWorldPos;
        float n = wFbm3(wp * 1.1);
        float fine = wNoise3(wp * 6.0);
        vec3 tint = mix(vec3(0.58, 0.74, 0.56), vec3(1.06, 1.10, 0.88), n * 0.75 + fine * 0.25);
        tint *= mix(0.54, 1.16, smoothstep(0.5, 7.6, wp.y));
        diffuseColor.rgb *= tint;
      `;
      roughnessPatch = /* glsl */ `
        roughnessFactor = clamp(0.72 + wNoise3(vTajWorldPos * 3.8) * 0.18, 0.62, 0.90);
      `;
    } else if (kind === 'hedge') {
      colorPatch = /* glsl */ `
        vec3 wp = vTajWorldPos;
        float leaf = wFbm3(wp * 4.5);
        float micro = wNoise3(wp * 14.0);
        vec3 deepBox = vec3(0.030, 0.076, 0.032);
        vec3 brightBox = vec3(0.082, 0.155, 0.058);
        vec3 col = mix(deepBox, brightBox, leaf * 0.68 + micro * 0.32);
        col *= mix(0.52, 1.12, smoothstep(0.05, 0.65, wp.y));
        diffuseColor.rgb = col;
      `;
      roughnessPatch = /* glsl */ `
        roughnessFactor = clamp(0.76 + wNoise3(vTajWorldPos * 9.0) * 0.16, 0.68, 0.94);
      `;
    } else if (kind === 'grate') {
      colorPatch = /* glsl */ `
        vec3 wp = vTajWorldPos;
        float slot = step(0.42, fract(wp.z * 9.0));
        float patina = wNoise3(wp * 8.0);
        vec3 bronzeBar = mix(vec3(0.11, 0.085, 0.055), vec3(0.19, 0.14, 0.08), patina);
        vec3 darkChannel = vec3(0.012, 0.018, 0.020);
        diffuseColor.rgb = mix(darkChannel, bronzeBar, slot);
      `;
      roughnessPatch = /* glsl */ `
        roughnessFactor = clamp(0.32 + wNoise3(vTajWorldPos * 7.0) * 0.25, 0.24, 0.62);
      `;
    } else if (kind === 'basin') {
      colorPatch = /* glsl */ `
        float n = wFbm3(vTajWorldPos * 0.8);
        diffuseColor.rgb = mix(vec3(0.018, 0.048, 0.056), vec3(0.032, 0.072, 0.078), n);
      `;
    }

    if (colorPatch) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${colorPatch}`
      );
    }

    if (roughnessPatch) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        ${roughnessPatch}`
      );
    }

    if (normalPatch) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        ${normalPatch}`
      );
    }

    if (pomOpts) {
      injectParallaxOcclusionMapping(shader, pomOpts.heightMap, pomOpts.scale);
    }

    let extraLighting = '';
    if (kind === 'makrana' || kind === 'carved' || kind === 'monolith' || kind === 'ornament') {
      extraLighting = /* glsl */ `
        {
          vec3 Vdir = normalize(cameraPosition - vTajWorldPos);
          vec3 Ldir = normalize(uSunDir);
          float lowSun = exp(-max(Ldir.y, 0.0) * 4.2) * smoothstep(-0.08, 0.06, Ldir.y);
          float backScatter = pow(clamp(dot(Vdir, -Ldir), 0.0, 1.0), 3.0);
          float grazing = pow(1.0 - max(dot(normalize(vTajWorldNormal), Vdir), 0.0), 3.0);
          // Attenuate exterior solar translucency inside the closed tomb chamber
          float outMask = 1.0 - step(abs(vTajWorldPos.x), 15.5) * step(abs(vTajWorldPos.z), 21.0) * step(6.2, vTajWorldPos.y) * step(vTajWorldPos.y, 32.0);
          gl_FragColor.rgb += vec3(0.28, 0.16, 0.09) * uSunColor * (backScatter * 0.52 + grazing * 0.18) * lowSun * (1.0 - uNightFactor) * outMask;
        }
      `;
    } else if (kind === 'cypress' || kind === 'hedge') {
      extraLighting = /* glsl */ `
        vec3 Vdir = normalize(cameraPosition - vTajWorldPos);
        vec3 Ldir = normalize(uSunDir);
        float backLit = pow(clamp(dot(Vdir, -Ldir), 0.0, 1.0), 2.8);
        float rimLit = pow(1.0 - max(dot(normalize(vTajWorldNormal), Vdir), 0.0), 2.4) * max(dot(normalize(vTajWorldNormal), Ldir) * 0.5 + 0.5, 0.0);
        gl_FragColor.rgb += vec3(0.22, 0.28, 0.07) * uSunColor * (backLit * 0.75 + rimLit * 0.28) * ${kind === 'cypress' ? '1.0' : '0.45'} * (1.0 - uNightFactor);
      `;
    } else if (kind === 'sandstone' || kind === 'buff') {
      // Kill direct sun bleed inside the shadowed Great Gate tunnel so silhouette contrast stays rock-solid
      extraLighting = /* glsl */ `
        {
          float inGateTunnel = smoothstep(157.6, 159.6, vTajWorldPos.z) * smoothstep(179.4, 177.2, vTajWorldPos.z) * smoothstep(11.6, 6.2, abs(vTajWorldPos.x));
          gl_FragColor.rgb *= mix(1.0, 0.55, inGateTunnel);
        }
      `;
    }

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `${extraLighting}
      gl_FragColor.rgb = applyYamunaMist(
        gl_FragColor.rgb,
        vTajWorldPos,
        cameraPosition,
        uMistColor,
        uMistDensity,
        uMistHeightFalloff,
        uSunDir,
        uSunColor,
        uNightFactor
      );
      #include <dithering_fragment>`
    );
  };

  return mat;
}

function createJaliMaterials(atmo: AtmosphereUniforms): {
  jaliScreen: THREE.MeshPhysicalMaterial;
  jaliDepthMaterial: THREE.MeshDepthMaterial;
} {
  const tileMeters = 0.56;

  const jaliScreen = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.22,
    clearcoatRoughness: 0.36,
    side: THREE.DoubleSide,
    envMapIntensity: 0.72,
  });

  jaliScreen.customProgramCacheKey = () => 'taj_p4_jali_screen';
  jaliScreen.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = atmo.uSunDir;
    shader.uniforms.uSunColor = atmo.uSunColor;
    shader.uniforms.uNightFactor = atmo.uNightFactor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vJaliWorldPos;
        varying vec2 vJaliUv;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vJaliUv = uv;
        vJaliWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec3 vJaliWorldPos;
        varying vec2 vJaliUv;
        ${WORLD_NOISE_GLSL}
        ${JALI_LATTICE_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float jSdf = evalJaliApertureSdf(vJaliUv, ${tileMeters.toFixed(2)});
        if (jSdf > 0.0) discard;

        float vein = wFbm3(vJaliWorldPos * 1.6);
        vec3 col = mix(vec3(0.75, 0.725, 0.685), vec3(0.81, 0.78, 0.73), vein);
        // Stronger carved edge bevel darkening & rim highlight simulating 8cm thick stone mullions
        float edgeDist = clamp(-jSdf / 0.055, 0.0, 1.0);
        col *= mix(0.72, 1.0, smoothstep(0.0, 0.42, edgeDist));
        diffuseColor.rgb = col;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float eps = 0.004;
          float d0 = evalJaliApertureSdf(vJaliUv, ${tileMeters.toFixed(2)});
          float dX = evalJaliApertureSdf(vJaliUv + vec2(eps, 0.0), ${tileMeters.toFixed(2)}) - d0;
          float dY = evalJaliApertureSdf(vJaliUv + vec2(0.0, eps), ${tileMeters.toFixed(2)}) - d0;
          float bevelWeight = smoothstep(-0.048, 0.0, d0);
          vec3 dPosX = dFdx(vJaliWorldPos);
          vec3 dPosY = dFdy(vJaliWorldPos);
          vec3 tX = normalize(dPosX + vec3(1e-5));
          vec3 tY = normalize(dPosY + vec3(1e-5));
          vec3 bevV = (viewMatrix * vec4(tX * dX + tY * dY, 0.0)).xyz;
          normal = normalize(normal + bevV * bevelWeight * 28.0);
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `{
          vec3 V = normalize(cameraPosition - vJaliWorldPos);
          vec3 L = normalize(uSunDir);
          float trans = pow(clamp(dot(V, -L), 0.0, 1.0), 2.5);
          gl_FragColor.rgb += vec3(0.22, 0.14, 0.08) * uSunColor * trans * 0.35 * (1.0 - uNightFactor);
        }
        #include <dithering_fragment>`
      );
  };

  const jaliDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  jaliDepthMaterial.customProgramCacheKey = () => 'taj_p4_jali_depth';
  jaliDepthMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vJaliDepthUv;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vJaliDepthUv = uv;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vJaliDepthUv;
        ${JALI_LATTICE_GLSL}`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if (evalJaliApertureSdf(vJaliDepthUv, ${tileMeters.toFixed(2)}) > 0.0) discard;`
      );
  };

  return { jaliScreen, jaliDepthMaterial };
}

export function createTajMaterials(atmo: AtmosphereUniforms): TajMaterials {
  const ornaments: OrnamentPipelineBundle = createOrnamentPipeline();

  // Honed satin Makrana marble with subtle clearcoat catching curved sunlit highlights!
  const makranaMarble = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.24,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.85,
    }),
    'makrana',
    atmo
  );

  const marbleCarved = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.44,
      metalness: 0.02,
      clearcoat: 0.18,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.78,
    }),
    'carved',
    atmo
  );

  // Seamless monolithic honed marble for sculpted cenotaphs & benches (zero tile lines!)
  const monolithMarble = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.28,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.82,
    }),
    'monolith',
    atmo
  );

  const pietraDura = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.2,
      metalness: 0.05,
      envMapIntensity: 0.9,
    }),
    'pietra',
    atmo
  );

  const redSandstone = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.45,
    }),
    'sandstone',
    atmo
  );

  const buffSandstone = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.0,
      envMapIntensity: 0.55,
    }),
    'buff',
    atmo
  );

  const gildedBrass = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.2,
      metalness: 0.94,
      envMapIntensity: 1.35,
    }),
    'brass',
    atmo
  );

  const darkBronze = new THREE.MeshStandardMaterial({
    color: 0x1c1610,
    roughness: 0.38,
    metalness: 0.86,
    envMapIntensity: 0.75,
  });

  const darkRecess = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.1,
    }),
    'recess',
    atmo
  );

  const gardenLawn = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.35,
    }),
    'lawn',
    atmo
  );

  // Organic feathery cypress foliage cards with baked core-to-tip vertex-color AO + crisp alphaTest shadow depth!
  const cypressFoliage = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ornaments.cypressSprig,
      alphaTest: 0.38,
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.42,
    }),
    'cypress',
    atmo
  );

  const cypressDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: ornaments.cypressSprig,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
  });

  const cypressTrunk = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x33251c,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.2,
    }),
    'trunk',
    atmo
  );

  const hedgeFoliage = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.36,
    }),
    'hedge',
    atmo
  );

  const bronzeGrate = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.76,
      envMapIntensity: 0.9,
    }),
    'grate',
    atmo
  );

  const birdSilhouette = new THREE.MeshStandardMaterial({
    color: 0x1d1b20,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  birdSilhouette.customProgramCacheKey = () => 'taj_p4_birds';
  birdSilhouette.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = atmo.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float wingSpan = abs(transformed.x);
        float instPhase = 0.0;
        #ifdef USE_INSTANCING
          instPhase = instanceMatrix[3][0] * 0.41 + instanceMatrix[3][2] * 0.29;
        #endif
        float flap = sin(uTime * 5.2 + instPhase) * wingSpan * 0.42;
        transformed.y += flap;`
      );
  };

  const poolBasin = enhanceMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.0,
      envMapIntensity: 0.3,
    }),
    'basin',
    atmo
  );

  // Pass 5: 8-step Parallax Occlusion Mapped (POM) Shahjahani Ornament Materials
  const calligraphyBand = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      map: ornaments.calligraphy.albedo,
      normalMap: ornaments.calligraphy.normal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: ornaments.calligraphy.roughness,
      roughness: 1.0,
      metalness: 0.03,
      clearcoat: 0.22,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.88,
    }),
    'ornament',
    atmo,
    { heightMap: ornaments.calligraphy.height, scale: 0.016, cacheSuffix: 'callig' }
  );

  const pietraDado = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      map: ornaments.dadoWallPanel.albedo,
      normalMap: ornaments.dadoWallPanel.normal,
      normalScale: new THREE.Vector2(1.65, 1.65),
      roughnessMap: ornaments.dadoWallPanel.roughness,
      roughness: 1.0,
      metalness: 0.02,
      clearcoat: 0.2,
      clearcoatRoughness: 0.36,
      envMapIntensity: 0.9,
    }),
    'ornament',
    atmo,
    { heightMap: ornaments.dadoWallPanel.height, scale: 0.028, cacheSuffix: 'dado' }
  );

  const pietraSpandrel = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      map: ornaments.spandrel.albedo,
      normalMap: ornaments.spandrel.normal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: ornaments.spandrel.roughness,
      roughness: 1.0,
      metalness: 0.02,
      clearcoat: 0.24,
      clearcoatRoughness: 0.3,
      envMapIntensity: 0.9,
    }),
    'ornament',
    atmo,
    { heightMap: ornaments.spandrel.height, scale: 0.018, cacheSuffix: 'spandrel' }
  );

  const muqarnasVault = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      map: ornaments.muqarnasVault.albedo,
      normalMap: ornaments.muqarnasVault.normal,
      normalScale: new THREE.Vector2(1.75, 1.75),
      roughnessMap: ornaments.muqarnasVault.roughness,
      roughness: 1.0,
      metalness: 0.02,
      clearcoat: 0.14,
      clearcoatRoughness: 0.44,
      envMapIntensity: 0.78,
    }),
    'ornament',
    atmo,
    { heightMap: ornaments.muqarnasVault.height, scale: 0.036, cacheSuffix: 'muqarnas' }
  );

  const parapetFrieze = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      map: ornaments.parapetFrieze.albedo,
      normalMap: ornaments.parapetFrieze.normal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: ornaments.parapetFrieze.roughness,
      roughness: 1.0,
      metalness: 0.02,
      clearcoat: 0.18,
      clearcoatRoughness: 0.36,
      envMapIntensity: 0.85,
    }),
    'ornament',
    atmo,
    { heightMap: ornaments.parapetFrieze.height, scale: 0.015, cacheSuffix: 'parapet' }
  );

  const chevronPillar = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      map: ornaments.guldastaChevron.albedo,
      normalMap: ornaments.guldastaChevron.normal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: ornaments.guldastaChevron.roughness,
      roughness: 1.0,
      metalness: 0.04,
      clearcoat: 0.22,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.9,
    }),
    'ornament',
    atmo,
    { heightMap: ornaments.guldastaChevron.height, scale: 0.014, cacheSuffix: 'chevron' }
  );

  const interiorFloor = enhanceMaterial(
    new THREE.MeshPhysicalMaterial({
      map: ornaments.floorStar.albedo,
      normalMap: ornaments.floorStar.normal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: ornaments.floorStar.roughness,
      roughness: 1.0,
      metalness: 0.03,
      clearcoat: 0.32,
      clearcoatRoughness: 0.26,
      envMapIntensity: 0.95,
    }),
    'ornament',
    atmo,
    { heightMap: ornaments.floorStar.height, scale: 0.01, cacheSuffix: 'floor' }
  );

  const { jaliScreen, jaliDepthMaterial } = createJaliMaterials(atmo);

  // Reference Photo 3: Soft luminous daylight diffuser glass behind tall two-story interior outer Jali windows
  const windowDiffuser = new THREE.MeshStandardMaterial({
    color: 0xe8edf5,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  windowDiffuser.customProgramCacheKey = () => 'taj_p5_window_diffuser';
  windowDiffuser.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyHorizon = atmo.uSkyHorizon;
    shader.uniforms.uSunColor = atmo.uSunColor;
    shader.uniforms.uNightFactor = atmo.uNightFactor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vDiffUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvDiffUv = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSkyHorizon;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec2 vDiffUv;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Soft luminous daylight sky glow behind multi-pane stone jali grid (brighter near arch top!)
        float archGrad = 0.72 + 0.38 * smoothstep(0.0, 1.0, vDiffUv.y);
        vec3 dayGlow = mix(uSkyHorizon, uSunColor * 0.95 + vec3(0.35), 0.38) * 1.45 * archGrad;
        vec3 nightGlow = vec3(0.04, 0.06, 0.11) * archGrad;
        totalEmissiveRadiance += mix(dayGlow, nightGlow, uNightFactor);`
      );
  };

  const sanctuaryLampGlow = new THREE.MeshStandardMaterial({
    color: 0xffc670,
    emissive: new THREE.Color('#ff8e28'),
    emissiveIntensity: 2.05,
    roughness: 0.25,
    metalness: 0.1,
  });

  const all: THREE.Material[] = [
    makranaMarble,
    marbleCarved,
    monolithMarble,
    pietraDura,
    redSandstone,
    buffSandstone,
    gildedBrass,
    darkBronze,
    darkRecess,
    gardenLawn,
    cypressFoliage,
    cypressDepthMaterial,
    cypressTrunk,
    hedgeFoliage,
    bronzeGrate,
    birdSilhouette,
    poolBasin,
    calligraphyBand,
    pietraDado,
    pietraSpandrel,
    muqarnasVault,
    parapetFrieze,
    chevronPillar,
    interiorFloor,
    jaliScreen,
    jaliDepthMaterial,
    windowDiffuser,
    sanctuaryLampGlow,
  ];

  return {
    makranaMarble,
    marbleCarved,
    monolithMarble,
    pietraDura,
    redSandstone,
    buffSandstone,
    gildedBrass,
    darkBronze,
    darkRecess,
    gardenLawn,
    cypressFoliage,
    cypressDepthMaterial,
    cypressTrunk,
    hedgeFoliage,
    bronzeGrate,
    birdSilhouette,
    poolBasin,
    calligraphyBand,
    pietraDado,
    pietraSpandrel,
    muqarnasVault,
    parapetFrieze,
    chevronPillar,
    interiorFloor,
    jaliScreen,
    jaliDepthMaterial,
    windowDiffuser,
    sanctuaryLampGlow,
    fountainSheetTexture: ornaments.fountainSheet,
    dispose: () => {
      ornaments.dispose();
      for (const m of all) m.dispose();
    },
  };
}
