import * as THREE from 'three';

export interface AtmosphereFogUniforms {
  uAtmoFogColor: { value: THREE.Color };
  uAtmoSunScatterColor: { value: THREE.Color };
  uAtmoMistColor: { value: THREE.Color };
  uAtmoSunDir: { value: THREE.Vector3 };
  uAtmoFogDensity: { value: number };
  uAtmoMistBaseY: { value: number };
  uAtmoMistFalloff: { value: number };
  uAtmoMistStrength: { value: number };
  uAtmoTime: { value: number };
  uAtmoNightFactor: { value: number };
}

export function createAtmosphereFogUniforms(): AtmosphereFogUniforms {
  return {
    uAtmoFogColor: { value: new THREE.Color('#c8d4e0') },
    uAtmoSunScatterColor: { value: new THREE.Color('#ffcf9c') },
    uAtmoMistColor: { value: new THREE.Color('#dbe3eb') },
    uAtmoSunDir: { value: new THREE.Vector3(0.5, 0.4, -0.7).normalize() },
    uAtmoFogDensity: { value: 0.00145 },
    uAtmoMistBaseY: { value: -2.0 },
    uAtmoMistFalloff: { value: 0.085 },
    uAtmoMistStrength: { value: 0.48 },
    uAtmoTime: { value: 0 },
    uAtmoNightFactor: { value: 0 },
  };
}

export const YAMUNA_MIST_DECLS = /* glsl */ `
uniform vec3 uAtmoFogColor;
uniform vec3 uAtmoSunScatterColor;
uniform vec3 uAtmoMistColor;
uniform vec3 uAtmoSunDir;
uniform float uAtmoFogDensity;
uniform float uAtmoMistBaseY;
uniform float uAtmoMistFalloff;
uniform float uAtmoMistStrength;
uniform float uAtmoTime;
uniform float uAtmoNightFactor;

vec3 applyYamunaAerialMist( vec3 col, vec3 worldPos, vec3 camPos ) {
  vec3 toFrag = worldPos - camPos;
  float dist = length( toFrag );
  vec3 viewDir = toFrag / max( dist, 0.0001 );

  // Pass 5: Clean aerial haze onset (zero milky veil over Hero at 100..170m, rich atmospheric depth beyond!)
  float aeroDist = max( dist - 108.0, 0.0 );
  float distFog = 1.0 - exp( -pow( aeroDist * uAtmoFogDensity * 0.62, 1.22 ) );

  // Height-stratified exponential mist hugging the Yamuna River basin & distant Agra treeline
  float relH = max( worldPos.y - uAtmoMistBaseY, 0.0 );
  float heightDensity = exp( -relH * uAtmoMistFalloff );

  // Strong Yamuna River basin mist strictly behind the northern plinth (z < -36m) & outer garden perimeter
  float northRiverMask = smoothstep( -32.0, -78.0, worldPos.z );
  float outerPerimeterMask = smoothstep( 128.0, 175.0, length( worldPos.xz ) );
  float farMask = clamp( max( northRiverMask, outerPerimeterMask ), 0.0, 1.0 );
  float lowPlainsMask = smoothstep( 22.0, -3.5, worldPos.y );

  // Subtle slow drifting river mist billows
  float drift = 0.88 + 0.12 * sin( worldPos.x * 0.032 + uAtmoTime * 0.14 ) * cos( worldPos.z * 0.028 - uAtmoTime * 0.09 );
  float riverDistFactor = 1.0 - exp( -max( dist - 55.0, 0.0 ) * ( uAtmoFogDensity * ( 0.55 + 2.8 * farMask ) ) );
  float mistFactor = clamp( riverDistFactor * heightDensity * ( 0.06 + 0.94 * farMask * lowPlainsMask ) * uAtmoMistStrength * drift, 0.0, 0.88 );

  float totalFog = clamp( max( distFog, mistFactor ), 0.0, 0.94 );

  // Directional Mie sun forward-scattering warms mist toward the sun
  float sunAlign = max( dot( viewDir, normalize( uAtmoSunDir ) ), 0.0 );
  float mieGlow = pow( sunAlign, 5.5 ) * ( 1.0 - uAtmoNightFactor * 0.72 );
  vec3 baseFog = mix( uAtmoFogColor, uAtmoMistColor, clamp( mistFactor * 1.4, 0.0, 1.0 ) );
  vec3 fogCol = mix( baseFog, uAtmoSunScatterColor, clamp( mieGlow * 0.55, 0.0, 0.65 ) );

  return mix( col, fogCol, totalFog );
}
`;

/**
 * Injects coupled distance + height exponential Yamuna river mist into any Three.js
 * MeshStandardMaterial or MeshPhysicalMaterial via chained onBeforeCompile.
 */
export function attachYamunaMist<T extends THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>(
  material: T,
  fogUniforms: AtmosphereFogUniforms,
): T {
  const prevOnBeforeCompile = material.onBeforeCompile;
  const hasPrevKey =
    material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const prevKey = hasPrevKey ? material.customProgramCacheKey.bind(material) : null;

  material.customProgramCacheKey = () => {
    const base = prevKey ? prevKey() : '';
    return base ? `${base}|yamuna_mist_v1` : 'yamuna_mist_v1';
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(material, shader, renderer);
    }

    for (const [key, uniform] of Object.entries(fogUniforms)) {
      shader.uniforms[key] = uniform;
    }

    if (!shader.vertexShader.includes('vAtmoWorldPos')) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
varying vec3 vAtmoWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `#include <worldpos_vertex>
{
  vec4 atmoWp = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    atmoWp = batchingMatrix * atmoWp;
  #endif
  #ifdef USE_INSTANCING
    atmoWp = instanceMatrix * atmoWp;
  #endif
  vAtmoWorldPos = ( modelMatrix * atmoWp ).xyz;
}`,
        );
    }

    if (!shader.fragmentShader.includes('applyYamunaAerialMist')) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
varying vec3 vAtmoWorldPos;
${YAMUNA_MIST_DECLS}`,
        )
        .replace(
          '#include <fog_fragment>',
          /* glsl */ `gl_FragColor.rgb = applyYamunaAerialMist( gl_FragColor.rgb, vAtmoWorldPos, cameraPosition );`,
        );
    }
  };

  material.fog = false;
  material.needsUpdate = true;
  return material;
}
