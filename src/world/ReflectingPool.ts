import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { setStageblockMeta } from '@stageblock/layout';
import { WATER_LEVEL } from '../materials/TajMaterials';
import { HAWZ_CENTER_Z } from './CharbaghGardens';
import { YAMUNA_MIST_DECLS, type AtmosphereFogUniforms } from '../atmosphere/mistShader';
import type { TimeOfDaySample } from '../atmosphere/SkyAtmosphere';

export interface ReflectingPoolHandle {
  mesh: Reflector;
  setQualityScale(scale: number, throttleFrames?: number): void;
  syncAtmosphere(sample: TimeOfDaySample): void;
  hasRenderedReflection(): boolean;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/**
 * Builds one planar XY rectangle (before Reflector's -90° X rotation) with exact
 * distance-to-marble-edge attribute `aEdgeDist` (in meters) for subtle turquoise
 * shallow edge tinting and meniscus grounding.
 */
function buildWaterRect(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  segX: number,
  segZ: number,
): THREE.BufferGeometry {
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  // Reflector lies in local XY and is rotated -PI/2 around X:
  // worldX = localX, worldY = WATER_LEVEL, worldZ = -localY -> so localY = -worldZ!
  const plane = new THREE.PlaneGeometry(w, d, segX, segZ);
  plane.translate(cx, -cz, 0);
  const nonIndexed = plane.index ? plane.toNonIndexed() : plane;
  if (plane.index) plane.dispose();

  const pos = nonIndexed.getAttribute('position');
  const edgeDist = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i);
    const wz = -pos.getY(i);
    const dx = Math.min(Math.abs(wx - minX), Math.abs(maxX - wx));
    const dz = Math.min(Math.abs(wz - minZ), Math.abs(maxZ - wz));
    edgeDist[i] = Math.min(dx, dz);
  }
  nonIndexed.setAttribute('aEdgeDist', new THREE.Float32BufferAttribute(edgeDist, 1));
  return nonIndexed;
}

function buildAlKawtharWaterGeometry(): THREE.BufferGeometry {
  const rects = [
    // North Reflecting Channel (leading from Hawz toward plinth stairs)
    buildWaterRect(-2.98, 2.98, 60.2, 97.6, 8, 24),
    // South Reflecting Channel (leading from Great Gate to Hawz)
    buildWaterRect(-2.98, 2.98, 114.4, 153.2, 8, 24),
    // Raised Marble Hawz Central Square Lotus Basin
    buildWaterRect(-5.42, 5.42, HAWZ_CENTER_Z - 5.42, HAWZ_CENTER_Z + 5.42, 12, 12),
    // West Cross Channel
    buildWaterRect(-64.0, -8.35, HAWZ_CENTER_Z - 2.45, HAWZ_CENTER_Z + 2.45, 16, 4),
    // East Cross Channel
    buildWaterRect(8.35, 64.0, HAWZ_CENTER_Z - 2.45, HAWZ_CENTER_Z + 2.45, 16, 4),
  ];

  const merged = mergeGeometries(rects, false);
  for (const r of rects) r.dispose();
  if (!merged) {
    throw new Error('ReflectingPool: failed to merge Al-Kawthar water channels');
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export function createReflectingPool(
  fogUniforms: AtmosphereFogUniforms,
  opts: { initialScale?: number } = {},
): ReflectingPoolHandle {
  const geometry = buildAlKawtharWaterGeometry();

  let reflectionScale = THREE.MathUtils.clamp(opts.initialScale ?? 0.5, 0.2, 1.0);
  let throttleEveryN = 1;
  let frameCounter = 0;
  let renderedOnce = false;

  const baseW = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280;
  const baseH = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720;
  let curW = THREE.MathUtils.clamp(Math.round(baseW * reflectionScale), 160, 1024);
  let curH = THREE.MathUtils.clamp(Math.round(baseH * reflectionScale), 120, 1024);

  const shaderDef = {
    name: 'TajAlKawtharPlanarPoolShader',
    uniforms: {
      color: { value: new THREE.Color('#f4f6f8') },
      tDiffuse: { value: null as THREE.Texture | null },
      textureMatrix: { value: new THREE.Matrix4() },
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color('#0c2e38') },
      uShallowColor: { value: new THREE.Color('#1f7077') },
      uSunDir: { value: new THREE.Vector3(0.4, 0.35, 0.7).normalize() },
      uSunColor: { value: new THREE.Color('#ffda9e') },
      uSunSpecScale: { value: 1.4 },
      uAtmoFogColor: fogUniforms.uAtmoFogColor,
      uAtmoSunScatterColor: fogUniforms.uAtmoSunScatterColor,
      uAtmoMistColor: fogUniforms.uAtmoMistColor,
      uAtmoSunDir: fogUniforms.uAtmoSunDir,
      uAtmoFogDensity: fogUniforms.uAtmoFogDensity,
      uAtmoMistBaseY: fogUniforms.uAtmoMistBaseY,
      uAtmoMistFalloff: fogUniforms.uAtmoMistFalloff,
      uAtmoMistStrength: fogUniforms.uAtmoMistStrength,
      uAtmoTime: fogUniforms.uAtmoTime,
      uAtmoNightFactor: fogUniforms.uAtmoNightFactor,
    },
    vertexShader: /* glsl */ `
      attribute float aEdgeDist;
      uniform mat4 textureMatrix;

      varying vec4 vReflectUv;
      varying vec3 vWorldPos;
      varying float vEdgeDist;

      void main() {
        vEdgeDist = aEdgeDist;
        vReflectUv = textureMatrix * vec4( position, 1.0 );
        vec4 wp = modelMatrix * vec4( position, 1.0 );
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform sampler2D tDiffuse;
      uniform vec3 color;
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunSpecScale;

      varying vec4 vReflectUv;
      varying vec3 vWorldPos;
      varying float vEdgeDist;

      ${YAMUNA_MIST_DECLS}

      float wHash21( vec2 p ) {
        p = fract( p * vec2( 123.34, 456.21 ) );
        p += dot( p, p + 45.32 );
        return fract( p.x * p.y );
      }

      float wNoise2( vec2 p ) {
        vec2 i = floor( p );
        vec2 f = fract( p );
        f = f * f * ( 3.0 - 2.0 * f );
        float a = wHash21( i );
        float b = wHash21( i + vec2( 1.0, 0.0 ) );
        float c = wHash21( i + vec2( 0.0, 1.0 ) );
        float d = wHash21( i + vec2( 1.0, 1.0 ) );
        return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
      }

      // Exact concentric droplet-landing micro-ripples around a fountain nozzle (matches ballistic landing ring!)
      vec2 fountainSplashGrad( vec2 p, vec2 nozzleXZ, float splashR, float t, float seed, out float splashFoam ) {
        vec2 d = p - nozzleXZ;
        float r = length( d );
        splashFoam = 0.0;
        if ( r > splashR + 1.55 ) return vec2( 0.0 );
        vec2 rDir = d / max( r, 0.001 );

        // Primary droplet-impact landing ring ripples expanding both outward and inward from splashR
        float ringDist = abs( r - splashR );
        float env = exp( -ringDist * 2.55 ) * smoothstep( 0.06, 0.18, r );
        float wave1 = cos( ringDist * 22.0 - t * 6.8 + seed ) * 0.024;
        float wave2 = cos( r * 14.5 - t * 4.4 + seed * 1.7 ) * 0.014 * exp( -r * 1.65 );

        // Delicate organic micro-splash foam ring broken up by fine water noise (zero painted radial daisy spokes!)
        float landBand = exp( -pow( ( r - splashR ) * 8.5, 2.0 ) );
        float noiseBreak = wNoise2( p * 7.5 + vec2( t * 1.4, -t * 1.1 ) );
        float collarBand = exp( -pow( ( r - 0.16 ) * 14.0, 2.0 ) ) * 0.35;
        splashFoam = ( landBand * smoothstep( 0.28, 0.85, noiseBreak ) + collarBand ) * 0.42;

        return rDir * ( wave1 * env + wave2 );
      }

      // Gentle animated Agra breeze capillary ripples + exact Al-Kawthar & Hawz fountain impact ripples
      vec2 capillaryRippleGrad( vec2 p, float t, out float splashFoam ) {
        splashFoam = 0.0;
        // Low-frequency wind gust mask leaves calm mirror pools between ripples
        float breezePatch = 0.38 + 0.62 * wNoise2( p * 0.14 + vec2( t * 0.06, -t * 0.04 ) );
        float warp = ( wNoise2( p * 0.42 + vec2( t * 0.09, -t * 0.07 ) ) - 0.5 ) * 2.1;
        vec2 g = vec2( 0.0 );

        vec2 d1 = vec2( 0.94, 0.34 );
        g += d1 * cos( dot( p, d1 ) * 2.15 + t * 1.05 + warp ) * 0.0085;

        vec2 d2 = vec2( -0.28, 0.96 );
        g += d2 * cos( dot( p, d2 ) * 3.65 - t * 1.32 + warp * 0.8 ) * 0.0060;

        vec2 d3 = vec2( 0.62, -0.78 );
        g += d3 * cos( dot( p, d3 ) * 6.40 + t * 1.72 - warp * 0.5 ) * 0.0038;

        vec2 d4 = vec2( -0.84, -0.54 );
        g += d4 * cos( dot( p, d4 ) * 10.8 - t * 2.08 ) * 0.0022;

        g *= breezePatch;

        // Exact North & South channel fountain droplet landing rings (x = 0, step 4.35m)
        if ( abs( p.x ) < 2.6 ) {
          if ( p.y > 60.5 && p.y < 97.5 ) {
            float idx = clamp( floor( ( p.y - 63.5 ) / 4.35 + 0.5 ), 0.0, 7.0 );
            float nz = 63.5 + idx * 4.35;
            float f = 0.0;
            g += fountainSplashGrad( p, vec2( 0.0, nz ), 0.58, t, idx * 1.9, f );
            splashFoam = max( splashFoam, f );
          } else if ( p.y > 114.5 && p.y < 153.0 ) {
            float idx = clamp( floor( ( p.y - 117.5 ) / 4.35 + 0.5 ), 0.0, 7.0 );
            float nz = 117.5 + idx * 4.35;
            float f = 0.0;
            g += fountainSplashGrad( p, vec2( 0.0, nz ), 0.58, t, idx * 2.3 + 4.1, f );
            splashFoam = max( splashFoam, f );
          }
        }

        // Exact 5 Hawz lotus tank fountains (center grand jet + 4 corner jets around z = 106.0)
        if ( abs( p.y - 106.0 ) < 5.8 && abs( p.x ) < 5.8 ) {
          float f0 = 0.0;
          g += fountainSplashGrad( p, vec2( 0.0, 106.0 ), 0.88, t, 0.7, f0 );
          splashFoam = max( splashFoam, f0 * 1.15 );

          // Nearest Hawz corner fountain by quadrant symmetry!
          vec2 cornerPos = vec2( p.x >= 0.0 ? 3.4 : -3.4, p.y >= 106.0 ? 109.4 : 102.6 );
          float f1 = 0.0;
          g += fountainSplashGrad( p, cornerPos, 0.56, t, cornerPos.x * 0.7 + cornerPos.y * 0.3, f1 );
          splashFoam = max( splashFoam, f1 );
        }

        return g;
      }

      float shallowCaustics( vec2 p, float t ) {
        mat2 r1 = mat2( 0.80, -0.60, 0.60, 0.80 );
        vec2 w = vec2( wNoise2( p * 0.9 + t * 0.14 ), wNoise2( r1 * p * 1.1 - t * 0.11 ) ) - 0.5;
        float n1 = 1.0 - abs( wNoise2( p * 1.35 + w * 1.1 + t * 0.16 ) * 2.0 - 1.0 );
        float n2 = 1.0 - abs( wNoise2( r1 * p * 1.85 - w * 0.9 - t * 0.13 ) * 2.0 - 1.0 );
        return pow( clamp( n1 * n2, 0.0001, 1.0 ), 3.0 );
      }

      float sanitize( float x ) {
        bool bad = !( x >= 0.0 || x < 0.0 ) || !( x > -65000.0 && x < 65000.0 );
        return bad ? 0.0 : clamp( x, 0.0, 20.0 );
      }

      void main() {
        float t = uTime * 0.85;
        float splashFoam = 0.0;
        vec2 grad = capillaryRippleGrad( vWorldPos.xz, t, splashFoam );
        // Dampen ripples right beside marble curbs for clean crisp waterline contact
        float edgeCalm = smoothstep( 0.0, 0.35, vEdgeDist );
        vec3 N = normalize( vec3( -grad.x * ( 0.45 + 0.55 * edgeCalm ), 1.0, -grad.y * ( 0.45 + 0.55 * edgeCalm ) ) );

        vec3 toCam = cameraPosition - vWorldPos;
        float camDist = max( length( toCam ), 0.0001 );
        vec3 V = toCam / camDist;

        // Perspective-safe half-res planar reflection lookup with gentle grazing-weighted distortion
        float safeW = max( abs( vReflectUv.w ), 0.0001 );
        vec2 baseUv = vReflectUv.xy / safeW;
        float distAtten = clamp( 1.0 / ( 1.0 + camDist * 0.015 ), 0.18, 1.0 );
        float steepDamp = mix( 1.0, 0.30, smoothstep( 0.42, 0.95, clamp( V.y, 0.0, 1.0 ) ) );
        vec2 reflUv = clamp( baseUv + N.xz * 0.048 * distAtten * steepDamp, vec2( 0.002 ), vec2( 0.998 ) );

        vec3 rawRefl = texture2D( tDiffuse, reflUv ).rgb;
        vec3 reflCol = vec3( sanitize( rawRefl.r ), sanitize( rawRefl.g ), sanitize( rawRefl.b ) );

        // Shallow-turquoise depth tint near stone curbs + dark tranquil channel center + faint submerged caustics
        float shallowMask = 1.0 - smoothstep( 0.05, 1.45, vEdgeDist );
        vec3 waterBody = mix( uDeepColor, uShallowColor, 0.18 + shallowMask * 0.62 );
        float caustic = shallowCaustics( vWorldPos.xz * 0.9, t );
        waterBody += uShallowColor * caustic * ( 0.12 + 0.24 * shallowMask ) * ( 1.0 - uAtmoNightFactor * 0.78 );

        // Subtle dark contact meniscus shadow where water touches marble pool rim (0..10cm)
        float meniscus = smoothstep( 0.0, 0.11, vEdgeDist );
        waterBody *= mix( 0.62, 1.0, meniscus );

        // Physical Schlick Fresnel (F0 calibrated for dark-lined marble mirror reflecting pool)
        float ndotv = clamp( dot( N, V ), 0.0001, 1.0 );
        float fresnel = mix( 0.16, 0.95, pow( clamp( 1.0 - ndotv, 0.0, 1.0 ), 3.8 ) );

        vec3 col = mix( waterBody, reflCol * color, fresnel );

        // Coupled crisp solar / lunar specular shimmer on ripples (grazing peaks sparkle delicately under selective bloom!)
        vec3 L = normalize( uSunDir );
        vec3 H = normalize( L + V );
        float ndoth = clamp( dot( N, H ), 0.0001, 1.0 );
        float sunSpec = pow( ndoth, 300.0 ) * uSunSpecScale * step( 0.02, L.y );
        col += uSunColor * sunSpec;

        // Subtle realistic droplet-impact shimmer where fountain water arcs meet the reflecting pool
        vec3 splashTint = mix( vec3( 0.84, 0.89, 0.94 ), uSunColor * 1.10, 0.42 * ( 1.0 - uAtmoNightFactor ) );
        col = mix( col, splashTint, clamp( splashFoam * 0.26, 0.0, 0.26 ) );

        // Coupled distance + height Yamuna aerial mist
        col = applyYamunaAerialMist( col, vWorldPos, cameraPosition );

        gl_FragColor = vec4( max( col, vec3( 0.0 ) ), 1.0 );
      }
    `,
  };

  const reflector = new Reflector(geometry, {
    color: 0xffffff,
    textureWidth: curW,
    textureHeight: curH,
    clipBias: 0.003,
    shader: shaderDef,
    multisample: 0,
  });

  // Wire live shared atmosphere uniforms (UniformsUtils.clone breaks object references, so rebind!)
  const mat = reflector.material as THREE.ShaderMaterial;
  mat.toneMapped = false;
  mat.fog = false;
  mat.uniforms.uAtmoFogColor = fogUniforms.uAtmoFogColor;
  mat.uniforms.uAtmoSunScatterColor = fogUniforms.uAtmoSunScatterColor;
  mat.uniforms.uAtmoMistColor = fogUniforms.uAtmoMistColor;
  mat.uniforms.uAtmoSunDir = fogUniforms.uAtmoSunDir;
  mat.uniforms.uAtmoFogDensity = fogUniforms.uAtmoFogDensity;
  mat.uniforms.uAtmoMistBaseY = fogUniforms.uAtmoMistBaseY;
  mat.uniforms.uAtmoMistFalloff = fogUniforms.uAtmoMistFalloff;
  mat.uniforms.uAtmoMistStrength = fogUniforms.uAtmoMistStrength;
  mat.uniforms.uAtmoTime = fogUniforms.uAtmoTime;
  mat.uniforms.uAtmoNightFactor = fogUniforms.uAtmoNightFactor;

  const rawOnBeforeRender = reflector.onBeforeRender;
  const tmpSize = new THREE.Vector2();

  reflector.onBeforeRender = function (
    this: THREE.Object3D,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    geom: THREE.BufferGeometry,
    material: THREE.Material,
    group: THREE.Group,
  ) {
    // Skip planar reflection pass during Stageblock ?lens=sheet, GTAO/clay overrideMaterial, or ortho passes
    if (
      scene.userData.__stageblockSheetPass === true ||
      scene.overrideMaterial !== null ||
      !(camera as THREE.PerspectiveCamera).isPerspectiveCamera
    ) {
      return;
    }

    if (throttleEveryN > 1) {
      const shouldRender = !renderedOnce || frameCounter % throttleEveryN === 0;
      frameCounter++;
      if (!shouldRender) return;
    }

    renderer.getSize(tmpSize);
    const targetW = THREE.MathUtils.clamp(Math.round(tmpSize.x * reflectionScale), 160, 1024);
    const targetH = THREE.MathUtils.clamp(Math.round(tmpSize.y * reflectionScale), 120, 1024);
    if (Math.abs(targetW - curW) > 16 || Math.abs(targetH - curH) > 16) {
      curW = targetW;
      curH = targetH;
      reflector.getRenderTarget().setSize(curW, curH);
    }

    rawOnBeforeRender.call(this, renderer, scene, camera, geom, material, group);
    renderedOnce = true;
  };

  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = WATER_LEVEL;
  reflector.name = 'al_kawthar_reflecting_pool';
  reflector.castShadow = false;
  reflector.receiveShadow = false;
  setStageblockMeta(reflector, {
    role: 'water',
    allowFloat: true,
    allowOverlap: true,
  });

  function setQualityScale(scale: number, throttleFrames = 1): void {
    reflectionScale = THREE.MathUtils.clamp(scale, 0.2, 1.0);
    throttleEveryN = Math.max(1, Math.round(throttleFrames));
  }

  function syncAtmosphere(sample: TimeOfDaySample): void {
    mat.uniforms.uDeepColor.value.copy(sample.waterDeepColor);
    mat.uniforms.uShallowColor.value.copy(sample.waterShallowColor);
    mat.uniforms.color.value.copy(sample.waterReflectionTint);
    mat.uniforms.uSunDir.value.copy(sample.primaryLightDirection);
    mat.uniforms.uSunColor.value.copy(sample.sunColor);
    mat.uniforms.uSunSpecScale.value = THREE.MathUtils.lerp(1.55, 0.72, sample.nightFactor);
  }

  return {
    mesh: reflector,
    setQualityScale,
    syncAtmosphere,
    hasRenderedReflection: () => renderedOnce,
    update(_dt: number, elapsed: number) {
      mat.uniforms.uTime.value = elapsed;
    },
    dispose() {
      geometry.dispose();
      reflector.dispose();
    },
  };
}
