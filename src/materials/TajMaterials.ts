import * as THREE from 'three';
import { applySurfaceWeathering } from '../stageblock/weathering';
import { attachYamunaMist, type AtmosphereFogUniforms } from '../atmosphere/mistShader';
import { createOrnamentAtlas, type OrnamentAtlasTextures } from './OrnamentTextures';
import type { TajPbrAssetPack } from './PbrAssetPack';

export const WATER_LEVEL = 0.08;

export interface TajMaterialPalette {
  marble: THREE.MeshStandardMaterial;
  wetMarble: THREE.MeshStandardMaterial;
  sandstone: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshStandardMaterial;
  jaliScreen: THREE.MeshStandardMaterial;
  jaliDepthMaterial: THREE.MeshDepthMaterial;
  gardenTerrain: THREE.MeshStandardMaterial;
  cypressFoliage: THREE.MeshStandardMaterial;
  ornamentAtlas: OrnamentAtlasTextures;
  dispose(): void;
}

const PROCEDURAL_NOISE_LIB = /* glsl */ `
float tmHash21( vec2 p ) {
  p = fract( p * vec2( 234.34, 435.345 ) );
  p += dot( p, p + 34.23 );
  return fract( p.x * p.y );
}

float tmHash31( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.yzx + 33.33 );
  return fract( ( p.x + p.y ) * p.z );
}

vec3 tmHash33( vec3 p ) {
  p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yxz + 33.33 );
  return fract( ( p.xxy + p.yxx ) * p.zyx );
}

float tmNoise2( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float a = tmHash21( i );
  float b = tmHash21( i + vec2( 1.0, 0.0 ) );
  float c = tmHash21( i + vec2( 0.0, 1.0 ) );
  float d = tmHash21( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}

float tmFbm2( vec2 p ) {
  mat2 rot = mat2( 0.80, -0.60, 0.60, 0.80 );
  float v = 0.0;
  float a = 0.5;
  v += a * tmNoise2( p ); p = rot * p * 2.04 + vec2( 13.7, 29.1 ); a *= 0.5;
  v += a * tmNoise2( p ); p = rot * p * 2.02 + vec2( 5.3, 17.9 ); a *= 0.5;
  v += a * tmNoise2( p ); p = rot * p * 2.01 + vec2( 11.4, 7.2 ); a *= 0.5;
  v += a * tmNoise2( p );
  return v / 0.9375;
}

float tmNoise3( vec3 p ) {
  vec3 i = floor( p );
  vec3 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float n000 = tmHash31( i + vec3( 0.0, 0.0, 0.0 ) );
  float n100 = tmHash31( i + vec3( 1.0, 0.0, 0.0 ) );
  float n010 = tmHash31( i + vec3( 0.0, 1.0, 0.0 ) );
  float n110 = tmHash31( i + vec3( 1.0, 1.0, 0.0 ) );
  float n001 = tmHash31( i + vec3( 0.0, 0.0, 1.0 ) );
  float n101 = tmHash31( i + vec3( 1.0, 0.0, 1.0 ) );
  float n011 = tmHash31( i + vec3( 0.0, 1.0, 1.0 ) );
  float n111 = tmHash31( i + vec3( 1.0, 1.0, 1.0 ) );
  float nx00 = mix( n000, n100, f.x );
  float nx10 = mix( n010, n110, f.x );
  float nx01 = mix( n001, n101, f.x );
  float nx11 = mix( n011, n111, f.x );
  float nxy0 = mix( nx00, nx10, f.y );
  float nxy1 = mix( nx01, nx11, f.y );
  return mix( nxy0, nxy1, f.z );
}

float tmFbm3( vec3 p ) {
  float v = 0.0;
  float a = 0.5;
  v += a * tmNoise3( p ); p = p * 2.03 + vec3( 17.1, 31.7, 11.3 ); a *= 0.5;
  v += a * tmNoise3( p ); p = p * 2.01 + vec3( 7.3, 19.4, 23.9 ); a *= 0.5;
  v += a * tmNoise3( p );
  return v / 0.875;
}

// 3D Worley cellular noise for Agra red sandstone sedimentary grain & quartz pits
float tmWorley3( vec3 p ) {
  vec3 i = floor( p );
  vec3 f = fract( p );
  float minD = 1.0;
  for ( int z = -1; z <= 1; z++ ) {
    for ( int y = -1; y <= 1; y++ ) {
      for ( int x = -1; x <= 1; x++ ) {
        vec3 nb = vec3( float( x ), float( y ), float( z ) );
        vec3 pt = tmHash33( i + nb );
        vec3 diff = nb + pt - f;
        minD = min( minD, dot( diff, diff ) );
      }
    }
  }
  return sqrt( minD );
}

// Running-bond coursed ashlar grid returning (cellX, cellY, minEdgeDistM, mortarMask)
// Plus signed bevel normal gradient in outGrad!
vec4 tmAshlarGridBevel( vec2 p, vec2 blockSize, float mortarW, out vec2 bevelGrad ) {
  vec2 q = p / blockSize;
  float row = floor( q.y );
  q.x += mod( row, 2.0 ) * 0.5;
  vec2 cell = floor( q );
  vec2 f = fract( q );
  vec2 distL = f * blockSize;
  vec2 distR = ( 1.0 - f ) * blockSize;
  vec2 dEdge = min( distL, distR );
  float minEdge = min( dEdge.x, dEdge.y );
  float mortar = 1.0 - smoothstep( mortarW * 0.38, mortarW * 1.35, minEdge );

  // Analytical beveled stone edge slope around the 2.8cm chamfer margin of each marble slab
  float bevelW = mortarW * 2.6;
  float gx = 0.0;
  if ( distL.x < bevelW ) gx = smoothstep( bevelW, mortarW * 0.4, distL.x );
  else if ( distR.x < bevelW ) gx = -smoothstep( bevelW, mortarW * 0.4, distR.x );
  float gy = 0.0;
  if ( distL.y < bevelW ) gy = smoothstep( bevelW, mortarW * 0.4, distL.y );
  else if ( distR.y < bevelW ) gy = -smoothstep( bevelW, mortarW * 0.4, distR.y );
  bevelGrad = vec2( gx, gy );

  return vec4( cell, minEdge, mortar );
}

// Derivative-based tangent frame (works cleanly on merged geometry without vertex tangents)
mat3 tmCotangentFrame( vec3 N, vec3 p, vec2 uv ) {
  vec3 dp1 = dFdx( p );
  vec3 dp2 = dFdy( p );
  vec2 duv1 = dFdx( uv );
  vec2 duv2 = dFdy( uv );
  vec3 dp2perp = cross( dp2, N );
  vec3 dp1perp = cross( N, dp1 );
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt( max( dot( T, T ), dot( B, B ) ) + 1e-8 );
  return mat3( T * invmax, B * invmax, N );
}
`;

// Shared analytical 8-pointed Mughal Star & Octagonal Lattice Jali SDF (used by both color & shadow depth shaders!)
const ANALYTICAL_JALI_SDF_GLSL = /* glsl */ `
// Returns signed stone solidity in [0..1] (1 = solid carved marble strut, 0 = pierced open void)
// and outputs analytical bevel slope gradient in bevelXY for crisp normal perturbation!
float tmEvalMughalJali( vec2 uv, vec2 tileRepeat, out vec2 bevelXY ) {
  // Solid outer border rails framing each octagonal screen panel
  vec2 bDist = min( uv, 1.0 - uv );
  float outerFrame = max(
    smoothstep( 0.075, 0.055, bDist.x ),
    smoothstep( 0.095, 0.070, bDist.y )
  );
  // Decorative pointed arch hood along top of each screen panel
  float archX = abs( uv.x - 0.5 ) * 2.0;
  float archY = 0.90 - 0.14 * archX * archX;
  float topSpandrel = smoothstep( archY - 0.02, archY + 0.015, uv.y );

  // Repeating 8-pointed Mughal Khatam star & octagonal trellis cell
  vec2 p = fract( uv * tileRepeat ) - 0.5;
  vec2 ap = abs( p );

  // 8-fold symmetry fold into octant
  vec2 q = ap.x > ap.y ? ap : ap.yx;
  // Rotated 45-degree square for 8-pointed star
  vec2 r45 = vec2( ap.x + ap.y, abs( ap.x - ap.y ) ) * 0.70710678;

  // Star ring radius & octagonal frame struts
  float dSquare = max( ap.x, ap.y ) - 0.34;
  float dRotSq = max( r45.x, r45.y ) - 0.34;
  float starRing = abs( min( dSquare, dRotSq ) );
  float outerOct = abs( max( max( ap.x, ap.y ), ( ap.x + ap.y ) * 0.70710678 ) - 0.485 );
  float diagBars = min( abs( ap.x - ap.y ), min( ap.x, ap.y ) );
  float centerMedallion = abs( length( ap ) - 0.12 );

  // Distance to nearest marble lattice rib
  float dStrut = min( min( starRing, outerOct ), min( diagBars * 1.15, centerMedallion ) );
  // Clean rib half-width ~ 0.044 gives ~55% open sunlit lace piercing!
  float ribW = 0.046;
  float lattice = 1.0 - smoothstep( ribW - 0.009, ribW + 0.009, dStrut );

  // Compute approximate bevel gradient pointing away from cutout center
  vec2 dir = normalize( p + vec2( 1e-5 ) );
  float bevelBand = smoothstep( ribW + 0.005, ribW - 0.025, dStrut ) * smoothstep( 0.0, 0.022, dStrut );
  bevelXY = dir * bevelBand * 0.45;

  return clamp( max( lattice, max( outerFrame, topSpandrel ) ), 0.0, 1.0 );
}
`;

function injectVertexTagAndWorld(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      /* glsl */ `#include <common>
attribute float aTag;
varying float vTmTag;
varying vec3 vTmWorldPos;
varying vec3 vTmWorldNormal;
varying vec2 vTmUv;`,
    )
    .replace(
      '#include <uv_vertex>',
      /* glsl */ `#include <uv_vertex>
vTmTag = aTag;
vTmUv = uv;`,
    )
    .replace(
      '#include <worldpos_vertex>',
      /* glsl */ `#include <worldpos_vertex>
{
  vec4 tmWp = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    tmWp = batchingMatrix * tmWp;
  #endif
  #ifdef USE_INSTANCING
    tmWp = instanceMatrix * tmWp;
  #endif
  tmWp = modelMatrix * tmWp;
  vTmWorldPos = tmWp.xyz;

  vec3 tmOn = objectNormal;
  #ifdef USE_INSTANCING
    mat3 tmIm = mat3( instanceMatrix );
    tmOn /= max( vec3( dot( tmIm[0], tmIm[0] ), dot( tmIm[1], tmIm[1] ), dot( tmIm[2], tmIm[2] ) ), vec3( 1e-6 ) );
    tmOn = tmIm * tmOn;
  #endif
  mat3 tmMm = mat3( modelMatrix );
  vec3 tmWn = tmMm * ( tmOn / max( vec3( dot( tmMm[0], tmMm[0] ), dot( tmMm[1], tmMm[1] ), dot( tmMm[2], tmMm[2] ) ), vec3( 1e-6 ) ) );
  vTmWorldNormal = normalize( tmWn );
}`,
    );
}

function buildMakranaMarbleMaterial(
  fogUniforms: AtmosphereFogUniforms,
  atlas: OrnamentAtlasTextures,
  pbrPack: TajPbrAssetPack,
  opts: { wetMargin?: boolean } = {},
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name: opts.wetMargin ? 'TajWetMakranaMarble' : 'TajMakranaMarble',
    color: new THREE.Color('#ffffff'), // Base Makrana linear albedo calibrated in GLSL
    roughness: 0.36,
    metalness: 0.0,
    envMapIntensity: 0.85,
  });

  // Apply Stageblock weathering FIRST so our chained onBeforeCompile injects
  // photographic PBR Makrana marble BEFORE macroVariation, wet heightBand, and SpecularAA!
  applySurfaceWeathering(mat, {
    macroVariation: { scale: 0.045, strength: 0.075, roughnessJitter: 0.06 },
    ...(opts.wetMargin
      ? {
          heightBand: {
            level: WATER_LEVEL,
            height: 0.23,
            falloff: 0.065,
            tint: '#1a1c1e',
            roughness: 0.09,
            darken: 0.56,
            tintStrength: 0.26,
          },
          specularAA: { strength: 0.85, wetRoughnessFloor: 0.09 },
        }
      : {
          specularAA: { strength: 0.75 },
        }),
  });

  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  const tagKey = opts.wetMargin ? 'taj_makrana_pass4_pbr_wet_v1' : 'taj_makrana_pass4_pbr_v1';
  mat.customProgramCacheKey = () => `${prevKey()}|${tagKey}`;

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(mat, shader, renderer);
    shader.uniforms.uTmNight = fogUniforms.uAtmoNightFactor;
    shader.uniforms.uTmSunDir = fogUniforms.uAtmoSunDir;
    shader.uniforms.uTmSunCol = fogUniforms.uAtmoSunScatterColor;
    // Pass 4 Stageblock-compiled Nano Banana photographic PBR textures (11 custom samplers total -> <=14 units!)
    shader.uniforms.uMarbleDiff = { value: pbrPack.makranaMarble.diff };
    shader.uniforms.uMarbleNor = { value: pbrPack.makranaMarble.nor };
    shader.uniforms.uMarbleArm = { value: pbrPack.makranaMarble.arm };
    shader.uniforms.uPietraDiff = { value: pbrPack.pietraDura.diff };
    shader.uniforms.uPietraNor = { value: pbrPack.pietraDura.nor };
    shader.uniforms.uCalligDiff = { value: pbrPack.thuluthCalligraphy.diff };
    shader.uniforms.uCalligNor = { value: pbrPack.thuluthCalligraphy.nor };
    shader.uniforms.uDadoDiff = { value: pbrPack.marbleDadoRelief.diff };
    shader.uniforms.uDadoNor = { value: pbrPack.marbleDadoRelief.nor };
    // Crisp architectural trim atlas for Chevron colonnettes (tag 3) & Trefoil parapet friezes (tag 5)
    shader.uniforms.uOrnAlbedo = { value: atlas.albedoMap };
    shader.uniforms.uOrnNormal = { value: atlas.normalMap };
    injectVertexTagAndWorld(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform float uTmNight;
uniform vec3 uTmSunDir;
uniform vec3 uTmSunCol;
uniform sampler2D uMarbleDiff;
uniform sampler2D uMarbleNor;
uniform sampler2D uMarbleArm;
uniform sampler2D uPietraDiff;
uniform sampler2D uPietraNor;
uniform sampler2D uCalligDiff;
uniform sampler2D uCalligNor;
uniform sampler2D uDadoDiff;
uniform sampler2D uDadoNor;
uniform sampler2D uOrnAlbedo;
uniform sampler2D uOrnNormal;
varying float vTmTag;
varying vec3 vTmWorldPos;
varying vec3 vTmWorldNormal;
varying vec2 vTmUv;
${PROCEDURAL_NOISE_LIB}

// Maps trim tags (3 = Chevron colonnette, 5 = Parapet frieze) into procedural trim atlas
bool tmGetTrimAtlasUv( float tag, vec2 u, out vec2 atlasUv ) {
  if ( abs( tag - 3.0 ) < 0.2 ) {
    atlasUv = vec2( fract( u.x * 2.0 ) * 0.242 + 0.004, fract( u.y * 3.0 ) * 0.492 + 0.004 );
    return true;
  }
  if ( abs( tag - 5.0 ) < 0.2 ) {
    atlasUv = vec2( fract( u.x * 5.0 ) * 0.242 + 0.254, clamp( u.y, 0.01, 0.99 ) * 0.490 + 0.005 );
    return true;
  }
  atlasUv = vec2( 0.0 );
  return false;
}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
vec2 tmMarbleUv = vec2( 0.0 );
vec3 tmMarbleArm = vec3( 1.0, 0.38, 0.0 );
float tmPbrInlayMask = 0.0;
vec2 tmTrimAtlasUv = vec2( 0.0 );
bool tmHasTrimAtlas = false;
float stairFootTraffic = 0.0;
{
  vec3 wp = vTmWorldPos;
  vec3 wn = normalize( vTmWorldNormal );
  vec3 absN = abs( wn );

  // Triplanar-selected 2D wall coordinate aligned to 3x4 running-bond Makrana ashlar (3.30m x 2.60m per tile = 1.10m x 0.65m blocks!)
  vec2 wallCoord = absN.y > 0.72
    ? wp.xz
    : ( absN.x > absN.z ? vec2( wp.z, wp.y ) : vec2( wp.x, wp.y ) );
  tmMarbleUv = wallCoord / vec2( 3.30, 2.60 );

  // Sample photographic Nano Banana Stageblock-compiled Makrana marble albedo + ARM (AO in R, Roughness in G)
  vec3 texMarble = texture2D( uMarbleDiff, tmMarbleUv ).rgb;
  tmMarbleArm = texture2D( uMarbleArm, tmMarbleUv ).rgb;

  // Anti-tiling macro ivory/cool-pearl variation + Pass 5 distance-persistent aged Makrana weathering patina!
  // Keeps the dome, drum, plinth & minarets reading as 370-year-old real stone at 130..200m (never smooth plastic clay!)
  vec2 blockId = floor( wallCoord / vec2( 1.10, 0.65 ) );
  float slabJitter = tmHash21( blockId + vec2( floor( wp.y * 0.2 ), 3.17 ) );
  float macroWarmth = tmFbm2( wallCoord * 0.085 );
  float macroPatina = tmFbm3( wp * 0.14 + vec3( 4.2, 1.7, 9.3 ) );
  float midMottle = tmFbm3( wp * 0.42 + vec3( 11.1, 3.4, 2.8 ) );
  float camD = length( cameraPosition - wp );
  float farBoost = smoothstep( 28.0, 110.0, camD );

  vec3 toneShift = mix( vec3( 0.945, 0.950, 0.968 ), vec3( 1.038, 1.004, 0.955 ), clamp( slabJitter * 0.50 + macroWarmth * 0.50, 0.0, 1.0 ) );
  // Authentic Agra limestone-ochre & weathered grey mineral mottling visible at wide/hero distances (Photo 1!)
  vec3 weatheredOchre = vec3( 0.97, 0.92, 0.83 );
  vec3 weatheredGrey = vec3( 0.81, 0.81, 0.80 );
  vec3 macroTint = mix( weatheredGrey, weatheredOchre, smoothstep( 0.30, 0.72, macroPatina ) );
  toneShift *= mix( vec3( 1.0 ), macroTint, 0.34 + 0.36 * farBoost );
  toneShift *= mix( 0.92, 1.05, midMottle );

  // Calibrate photographic Makrana marble into physically realistic linear range (never blows out to #ffffff!)
  vec3 marbleCol = texMarble * toneShift * 0.95;
  marbleCol = min( marbleCol, vec3( 0.84 ) );
  // Subtle photographic mortar AO grounding from ARM red channel (boosted subtly at mid-far distance so courses still read!)
  marbleCol *= mix( mix( 0.85, 0.78, farBoost ), 1.0, tmMarbleArm.r );

  // Curved Onion Dome & Chhatri Dome spherical ashlar coursing + natural monsoon crown aging (Photo 1!)
  float onMainDome = smoothstep( 43.2, 45.2, wp.y ) * ( 1.0 - smoothstep( 12.6, 15.0, length( wp.xz ) ) );
  if ( onMainDome > 0.01 ) {
    float domeAng = atan( wp.z, wp.x );
    float courseY = fract( wp.y / 0.82 );
    float courseRow = floor( wp.y / 0.82 );
    float courseX = fract( domeAng * ( 18.0 / 6.28318 ) + mod( courseRow, 2.0 ) * 0.5 );
    float dJointY = 1.0 - smoothstep( 0.015, 0.06, min( courseY, 1.0 - courseY ) );
    float dJointX = 1.0 - smoothstep( 0.012, 0.05, min( courseX, 1.0 - courseX ) );
    float domeBlockSeed = tmHash21( vec2( floor( domeAng * ( 18.0 / 6.28318 ) + mod( courseRow, 2.0 ) * 0.5 ), courseRow ) );
    float domeWeath = tmFbm3( wp * 0.24 + vec3( 0.0, 2.5, 0.0 ) );
    vec3 domeBlockTint = mix( vec3( 0.88, 0.87, 0.85 ), vec3( 1.04, 0.99, 0.92 ), domeBlockSeed * 0.6 + domeWeath * 0.4 );
    // Slight warm Agra mineral aging band around upper dome crown & rain-wash vertical streaks
    float verticalWash = tmFbm2( vec2( domeAng * 5.5, wp.y * 0.08 ) );
    domeBlockTint *= mix( 0.88, 1.02, verticalWash );
    marbleCol = mix( marbleCol, marbleCol * domeBlockTint * ( 1.0 - clamp( dJointY * 0.16 + dJointX * 0.10, 0.0, 0.22 ) ), onMainDome );
  }

  // Subtle vertical rainwater mineral streaking descending under cornices (y = 6.35, 31.1, 39.2)
  float verticalWall = 1.0 - smoothstep( 0.35, 0.75, absN.y );
  float streakNoise = tmFbm2( vec2( ( wp.x + wp.z ) * 1.9, wp.y * 0.24 ) );
  float underPlinthCornice = smoothstep( 6.45, 5.95, wp.y ) * smoothstep( 3.2, 5.9, wp.y );
  float underMainCornice = smoothstep( 31.3, 30.6, wp.y ) * smoothstep( 26.5, 30.5, wp.y );
  float underPishtaqCornice = smoothstep( 39.4, 38.6, wp.y ) * smoothstep( 35.0, 38.5, wp.y );
  float rainZone = clamp( underPlinthCornice + underMainCornice + underPishtaqCornice, 0.0, 1.0 ) * verticalWall;
  float streakMask = rainZone * smoothstep( 0.44, 0.78, streakNoise );
  marbleCol = mix( marbleCol, marbleCol * vec3( 0.82, 0.79, 0.73 ), streakMask * 0.48 );

  // Analytical architectural cavity AO: underside overhangs (balconies, chhatri eaves, cornices) + plinth blind-arch recesses!
  float undersideAo = mix( 1.0, 0.62, smoothstep( -0.15, -0.78, wn.y ) );
  float plinthRecess =
    smoothstep( 0.50, 0.90, wp.y ) * ( 1.0 - smoothstep( 5.65, 6.25, wp.y ) ) *
    smoothstep( 46.55, 46.80, max( abs( wp.x ), abs( wp.z ) ) ) *
    ( 1.0 - smoothstep( 47.08, 47.25, max( abs( wp.x ), abs( wp.z ) ) ) );
  float plinthHeadShadow = plinthRecess * smoothstep( 3.4, 5.4, wp.y );
  marbleCol *= undersideAo * mix( 1.0, 0.78, plinthRecess * 0.65 + plinthHeadShadow * 0.55 );

  // Procedural vertical contact AO at ground (y=0), plinth terrace (y=6.7), roof (y=31.5), and stair risers
  float aoGround = smoothstep( 0.0, 0.95, abs( wp.y ) );
  float aoTerrace = smoothstep( 0.0, 0.78, abs( wp.y - 6.70 ) );
  float aoRoof = smoothstep( 0.0, 0.62, abs( wp.y - 31.50 ) );
  float jointAo = mix( 0.70, 1.0, min( aoGround, min( aoTerrace, aoRoof ) ) );
  marbleCol *= jointAo;

  // Barefoot stone step wear & riser contact grounding along the ceremonial South plinth stairway
  float onSouthStairs =
    ( 1.0 - smoothstep( 4.1, 4.9, abs( wp.x ) ) ) *
    smoothstep( 47.2, 47.6, wp.z ) *
    ( 1.0 - smoothstep( 59.1, 59.6, wp.z ) ) *
    smoothstep( 0.05, 0.25, wp.y ) *
    ( 1.0 - smoothstep( 6.65, 6.85, wp.y ) );
  if ( onSouthStairs > 0.005 ) {
    float centerPath = exp( -wp.x * wp.x * 0.14 );
    float stepPhase = fract( max( wp.y - 0.14, 0.0 ) / 0.2733 );
    float riserCrevice = smoothstep( 0.0, 0.24, stepPhase );
    float edgeScuff = smoothstep( 0.78, 0.98, stepPhase );
    stairFootTraffic = onSouthStairs * centerPath * smoothstep( 0.65, 0.90, absN.y );
    marbleCol = mix( marbleCol, marbleCol * vec3( 0.97, 0.94, 0.89 ), stairFootTraffic * 0.55 );
    marbleCol *= mix( 0.80, 1.0, riserCrevice * ( 1.0 - edgeScuff * 0.14 * centerPath ) );
  }

  float tag = floor( vTmTag + 0.5 );

  // Tag 1: Photographic Nano Banana Pietra Dura (Parchin Kari) Floral Arch Spandrel
  //        Strictly confined to front/back facade spandrel inset box (above springline, zero extruded-rim smearing!)
  if ( abs( tag - 1.0 ) < 0.2 && vTmUv.x >= -0.1 ) {
    // Authentic Shahjahani architecture (Photos 3 & 4): serene veined marble piers below springline (v < 0.44),
    // crisp inlaid slate hairline frame around the upper spandrel floral arabesque panel!
    float inU = smoothstep( 0.045, 0.062, vTmUv.x ) * ( 1.0 - smoothstep( 0.938, 0.955, vTmUv.x ) );
    float inV = smoothstep( 0.43, 0.455, vTmUv.y ) * ( 1.0 - smoothstep( 0.945, 0.962, vTmUv.y ) );
    float spandrelBox = inU * inV;

    // Fine inlaid dark-slate framing pinstripe bordering the spandrel inset rectangle
    float dBoxX = min( abs( vTmUv.x - 0.052 ), abs( vTmUv.x - 0.948 ) );
    float dBoxY = min( abs( vTmUv.y - 0.442 ), abs( vTmUv.y - 0.954 ) );
    float onFrameX = smoothstep( 0.008, 0.003, dBoxX ) * smoothstep( 0.435, 0.445, vTmUv.y ) * ( 1.0 - smoothstep( 0.952, 0.962, vTmUv.y ) );
    float onFrameY = smoothstep( 0.008, 0.003, dBoxY ) * smoothstep( 0.045, 0.055, vTmUv.x ) * ( 1.0 - smoothstep( 0.945, 0.955, vTmUv.x ) );
    float frameLine = clamp( max( onFrameX, onFrameY ), 0.0, 1.0 );

    if ( spandrelBox > 0.01 ) {
      // Map the upper spandrel rectangle cleanly across the dense Pietra Dura arabesque plate
      vec2 spUv = vec2(
        clamp( ( vTmUv.x - 0.052 ) / 0.896, 0.004, 0.996 ),
        clamp( ( vTmUv.y - 0.442 ) / 0.512, 0.004, 0.996 ) * 0.68 + 0.16
      );
      vec3 pAlb = texture2D( uPietraDiff, spUv ).rgb * 0.94;
      float stoneDiff = length( vec3( 0.79, 0.76, 0.70 ) - pAlb );
      tmPbrInlayMask = smoothstep( 0.11, 0.34, stoneDiff ) * spandrelBox;
      // Gently restrain floral saturation/value so serene luminous white Makrana marble leads from wide/hero distance!
      vec3 refinedPietra = mix( marbleCol, min( pAlb, vec3( 0.835 ) ), 0.78 );
      float mortarDip = mix( 0.90, 1.0, tmMarbleArm.r );
      marbleCol = mix( marbleCol, refinedPietra * mix( mortarDip, 1.0, tmPbrInlayMask ), spandrelBox );
    }
    marbleCol = mix( marbleCol, vec3( 0.14, 0.13, 0.12 ), frameLine * 0.75 );
    tmPbrInlayMask = max( tmPbrInlayMask, frameLine * 0.8 );
    marbleCol *= jointAo;
  }
  // Tag 2: Photographic Nano Banana Black-Marble Thuluth Calligraphy Jamb & Frieze
  else if ( abs( tag - 2.0 ) < 0.2 ) {
    vec2 cUv = vec2( clamp( vTmUv.x, 0.003, 0.997 ), vTmUv.y * 3.5 );
    vec3 cAlb = texture2D( uCalligDiff, cUv ).rgb * 0.94;
    float cLuma = dot( cAlb, vec3( 0.333 ) );
    tmPbrInlayMask = smoothstep( 0.52, 0.20, cLuma );
    marbleCol = min( cAlb, vec3( 0.83 ) ) * jointAo;
  }
  // Tag 9: Photographic Nano Banana Sculpted White Marble Floral Dado Bas-Relief Panel!
  else if ( abs( tag - 9.0 ) < 0.2 ) {
    vec2 dUv = clamp( vTmUv, vec2( 0.003 ), vec2( 0.997 ) );
    vec3 dAlb = texture2D( uDadoDiff, dUv ).rgb * 0.95;
    // Outer border Pietra Dura gemstones glint slightly glossier than carved marble petals
    vec2 bDist = min( dUv, 1.0 - dUv );
    float onBorder = 1.0 - smoothstep( 0.105, 0.13, min( bDist.x, bDist.y ) );
    float stoneDiff = length( vec3( 0.79, 0.76, 0.70 ) - dAlb );
    tmPbrInlayMask = onBorder * smoothstep( 0.12, 0.32, stoneDiff );
    marbleCol = min( dAlb, vec3( 0.84 ) );
  }
  // Tags 3 & 5: Chevron Herringbone Colonnettes & Trefoil Parapet Merlon Friezes
  else if ( tmGetTrimAtlasUv( tag, vTmUv, tmTrimAtlasUv ) ) {
    tmHasTrimAtlas = true;
    vec3 ornAlb = texture2D( uOrnAlbedo, tmTrimAtlasUv ).rgb;
    float inlayAmount = clamp( length( vec3( 1.0 ) - ornAlb ) * 2.2, 0.0, 1.0 );
    tmPbrInlayMask = inlayAmount;
    marbleCol = mix( marbleCol * ornAlb, ornAlb * 0.86, inlayAmount * 0.72 );
  }
  // Tag 4: Exterior Recessed Mughal Jali Lattice Screen Window / Door
  else if ( abs( tag - 4.0 ) < 0.2 ) {
    vec2 g = fract( vTmUv * vec2( 7.0, 10.0 ) ) - 0.5;
    float mullion = smoothstep( 0.36, 0.44, max( abs( g.x ), abs( g.y ) ) );
    float diag = smoothstep( 0.42, 0.50, abs( g.x ) + abs( g.y ) );
    float frame = smoothstep( 0.06, 0.02, min( min( vTmUv.x, 1.0 - vTmUv.x ), min( vTmUv.y, 1.0 - vTmUv.y ) ) );
    float stoneGrid = clamp( max( frame, max( mullion, diag * 0.75 ) ), 0.0, 1.0 );
    vec3 cavityDark = vec3( 0.038, 0.034, 0.033 );
    vec3 screenStone = marbleCol * 0.72;
    marbleCol = mix( cavityDark, screenStone, stoneGrid );
  }
  // Tag 6: Upper Courtyard Geometric Marble & Slate Paving Slabs
  else if ( abs( tag - 6.0 ) < 0.2 ) {
    vec2 tile = wp.xz / 2.2;
    vec2 tCell = floor( tile );
    vec2 tF = fract( tile );
    float checker = mod( tCell.x + tCell.y, 2.0 );
    float tEdge = min( min( tF.x, 1.0 - tF.x ), min( tF.y, 1.0 - tF.y ) );
    float grout = 1.0 - smoothstep( 0.008, 0.024, tEdge );
    float borderStripe = 1.0 - smoothstep( 0.05, 0.08, tEdge );
    vec3 slabA = marbleCol * 0.98;
    vec3 slabB = marbleCol * vec3( 0.88, 0.87, 0.85 );
    marbleCol = mix( slabA, slabB, checker * 0.52 );
    marbleCol = mix( marbleCol, vec3( 0.34, 0.33, 0.32 ), borderStripe * 0.24 + grout * 0.44 );
  }
  // Tag 7: Weathered Dark Slate / Inlaid Mortar Band Rings (subtle fine architectural joints, never cartoonish charcoal stripes!)
  else if ( abs( tag - 7.0 ) < 0.2 ) {
    float grain = tmFbm3( wp * 2.2 );
    marbleCol = vec3( 0.165, 0.158, 0.154 ) * ( 0.82 + 0.36 * grain );
  }
  // Tag 8: Deep Recessed Pishtaq & Iwan Ribbed Half-Dome Vault Soffits & Chhatri Interiors (rich dark architectural shadow contrast!)
  else if ( abs( tag - 8.0 ) < 0.2 ) {
    float rib = smoothstep( 0.07, 0.02, abs( fract( vTmUv.x * 6.0 ) - 0.5 ) );
    float panelRing = smoothstep( 0.06, 0.02, abs( fract( vTmUv.y * 4.0 ) - 0.5 ) );
    float cavityAo = mix( 0.38, 0.84, smoothstep( 0.0, 0.88, vTmUv.y ) );
    marbleCol *= cavityAo;
    marbleCol *= ( 1.0 - clamp( rib + panelRing * 0.65, 0.0, 1.0 ) * 0.24 );
  }
  // Tag 10: Interior Hasht-Bihisht Inlaid Marble 8-Pointed Star (Khatam) Chamber Floor!
  else if ( abs( tag - 10.0 ) < 0.2 ) {
    vec2 fp = wp.xz;
    float r = length( fp );
    float ang = atan( fp.y, fp.x );
    float octR = r * cos( mod( ang + 0.392699, 0.785398 ) - 0.392699 );
    float ring1 = smoothstep( 0.055, 0.02, abs( octR - 4.75 ) );
    float ring2 = smoothstep( 0.065, 0.02, abs( octR - 8.20 ) );
    float ring3 = smoothstep( 0.065, 0.02, abs( octR - 10.65 ) );
    vec2 tp = fract( fp / 1.65 ) - 0.5;
    vec2 atp = abs( tp );
    float dOct = max( max( atp.x, atp.y ), ( atp.x + atp.y ) * 0.70710678 );
    float tileGrout = 1.0 - smoothstep( 0.015, 0.032, abs( dOct - 0.44 ) );
    float starFill = 1.0 - smoothstep( 0.14, 0.165, max( min( atp.x, atp.y ), ( atp.x + atp.y ) * 0.52 ) );
    float diagStar = smoothstep( 0.028, 0.010, abs( abs( atp.x - atp.y ) ) ) * smoothstep( 0.44, 0.26, dOct );

    vec3 floorBase = marbleCol * mix( vec3( 0.98, 0.96, 0.92 ), vec3( 0.88, 0.84, 0.79 ), smoothstep( 0.30, 0.44, dOct ) );
    vec3 slateInlay = vec3( 0.16, 0.155, 0.165 );
    vec3 jasperInlay = vec3( 0.48, 0.24, 0.15 );
    floorBase = mix( floorBase, slateInlay, clamp( ring1 + ring2 + ring3 + tileGrout * 0.65 + diagStar * 0.35, 0.0, 0.88 ) );
    floorBase = mix( floorBase, jasperInlay, starFill * 0.68 * smoothstep( 4.9, 5.4, octR ) );
    marbleCol = floorBase;
  }

  diffuseColor.rgb = marbleCol;
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
{
  vec3 wp = vTmWorldPos;
  vec3 wn = normalize( vTmWorldNormal );
  vec3 absN = abs( wn );
  float microRough = tmFbm3( wp * 1.9 );

  // Combine Stageblock-compiled Makrana ARM roughness (tmMarbleArm.g) with architectural height weathering!
  // Higher sun-weathered upper marble & dome sit genuinely matte-satin (0.48..0.68) so grazing sun never reads glossy/plastic!
  float upperWeather = smoothstep( 16.0, 42.0, wp.y );
  float touchPolish = max( 1.0 - smoothstep( 1.2, 3.2, wp.y ), smoothstep( 6.4, 6.8, wp.y ) * ( 1.0 - smoothstep( 8.2, 10.6, wp.y ) ) );
  float horizPolish = smoothstep( 0.75, 0.95, absN.y ) * smoothstep( 6.2, 6.8, wp.y ) * ( 1.0 - smoothstep( 7.2, 8.0, wp.y ) );
  float heightRough = mix( 0.38, 0.64, upperWeather );
  heightRough = mix( heightRough, 0.28, clamp( touchPolish * 0.75 + horizPolish * 0.85, 0.0, 1.0 ) );
  float macroRoughMottle = ( tmFbm3( wp * 0.22 ) - 0.5 ) * 0.14;
  roughnessFactor = clamp( mix( heightRough, tmMarbleArm.g, 0.48 ) + ( microRough - 0.5 ) * 0.08 + macroRoughMottle, 0.20, 0.86 );

  // Barefoot marble burnishing down the center of the South ceremonial stair treads
  roughnessFactor = clamp( roughnessFactor - stairFootTraffic * 0.09, 0.16, 0.84 );

  float tag = floor( vTmTag + 0.5 );
  // Semi-precious Pietra Dura / Thuluth / Chevron / Dado inlays drop to crisp ~0.14 glossy sheen!
  if ( tmPbrInlayMask > 0.01 ) {
    roughnessFactor = mix( roughnessFactor, 0.14, tmPbrInlayMask * 0.88 );
  }
  if ( abs( tag - 4.0 ) < 0.2 ) {
    roughnessFactor = 0.78;
  } else if ( abs( tag - 6.0 ) < 0.2 ) {
    roughnessFactor = clamp( 0.24 + tmMarbleArm.g * 0.22, 0.20, 0.44 );
  } else if ( abs( tag - 7.0 ) < 0.2 ) {
    roughnessFactor = 0.36;
  } else if ( abs( tag - 10.0 ) < 0.2 ) {
    roughnessFactor = clamp( 0.19 + tmMarbleArm.g * 0.18, 0.16, 0.34 );
  }
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
{
  vec3 wp = vTmWorldPos;
  vec3 wn = normalize( vTmWorldNormal );
  vec3 absN = abs( wn );
  float camD = length( cameraPosition - wp );
  // Keep stone normal breakup active softly even at Hero/Wide distance (120..200m) instead of dropping to 0.0 smooth clay!
  float distFade = mix( 0.28, 1.0, 1.0 - smoothstep( 22.0, 175.0, camD ) );
  float tag = floor( vTmTag + 0.5 );

  // 1) Photographic Stageblock Scharr normal map for world-space Makrana ashlar (analytical seam-free TBN!)
  if ( distFade > 0.02 ) {
    vec3 mNor = texture2D( uMarbleNor, tmMarbleUv ).xyz * 2.0 - 1.0;
    float baseStrength = ( abs( tag - 1.0 ) < 0.2 || abs( tag - 2.0 ) < 0.2 || abs( tag - 9.0 ) < 0.2 ) ? 0.25 : 0.85;
    mNor.xy *= baseStrength * distFade;
    vec3 tW;
    vec3 bW;
    if ( absN.y > 0.72 ) {
      tW = vec3( 1.0, 0.0, 0.0 );
      bW = vec3( 0.0, 0.0, -sign( wn.y ) );
    } else if ( absN.x > absN.z ) {
      tW = vec3( 0.0, 0.0, -sign( wn.x ) );
      bW = vec3( 0.0, 1.0, 0.0 );
    } else {
      tW = vec3( sign( wn.z ), 0.0, 0.0 );
      bW = vec3( 0.0, 1.0, 0.0 );
    }
    vec3 pertW = normalize( tW * mNor.x + bW * mNor.y + wn * max( mNor.z, 0.1 ) );
    vec3 pertV = normalize( ( viewMatrix * vec4( pertW, 0.0 ) ).xyz );
    normal = normalize( mix( normal, pertV, 0.82 * distFade ) );

    // 2) Tag-specific photographic Scharr relief normal maps (Pietra Dura, Thuluth, Carved Floral Dado, Chevron/Parapet)
    if ( abs( tag - 1.0 ) < 0.2 && vTmUv.x >= -0.1 && vTmUv.y > 0.43 ) {
      vec2 spUv = vec2(
        clamp( ( vTmUv.x - 0.052 ) / 0.896, 0.004, 0.996 ),
        clamp( ( vTmUv.y - 0.442 ) / 0.512, 0.004, 0.996 ) * 0.68 + 0.16
      );
      vec3 mapN = texture2D( uPietraNor, spUv ).xyz * 2.0 - 1.0;
      mapN.xy *= 0.80 * distFade;
      mat3 tbn = tmCotangentFrame( normal, -vViewPosition, spUv );
      normal = normalize( tbn * normalize( mapN ) );
    } else if ( abs( tag - 2.0 ) < 0.2 ) {
      vec2 cUv = vec2( clamp( vTmUv.x, 0.003, 0.997 ), vTmUv.y * 3.5 );
      vec3 mapN = texture2D( uCalligNor, cUv ).xyz * 2.0 - 1.0;
      mapN.xy *= 0.90 * distFade;
      mat3 tbn = tmCotangentFrame( normal, -vViewPosition, cUv );
      normal = normalize( tbn * normalize( mapN ) );
    } else if ( abs( tag - 9.0 ) < 0.2 ) {
      vec2 dUv = clamp( vTmUv, vec2( 0.003 ), vec2( 0.997 ) );
      vec3 mapN = texture2D( uDadoNor, dUv ).xyz * 2.0 - 1.0;
      mapN.xy *= 1.18 * distFade;
      mat3 tbn = tmCotangentFrame( normal, -vViewPosition, dUv );
      normal = normalize( tbn * normalize( mapN ) );
    } else if ( tmHasTrimAtlas ) {
      vec3 mapN = texture2D( uOrnNormal, tmTrimAtlasUv ).xyz * 2.0 - 1.0;
      mapN.xy *= 0.85 * distFade;
      mat3 tbn = tmCotangentFrame( normal, -vViewPosition, tmTrimAtlasUv );
      normal = normalize( tbn * normalize( mapN ) );
    }
  }
}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
{
  // Pass 2: Subtle grazing warm Makrana marble subsurface translucency at low dawn / dusk sun angles!
  vec3 V = normalize( cameraPosition - vTmWorldPos );
  vec3 L = normalize( uTmSunDir );
  float lowSunMask = smoothstep( 0.02, 0.14, L.y ) * ( 1.0 - smoothstep( 0.22, 0.56, L.y ) ) * ( 1.0 - uTmNight );
  float backGlow = pow( clamp( dot( V, -L ), 0.0, 1.0 ), 3.0 );
  float rimFactor = pow( 1.0 - clamp( abs( dot( normalize( vTmWorldNormal ), V ) ), 0.0, 1.0 ), 2.2 );
  float exteriorMask = smoothstep( 10.5, 16.0, length( vTmWorldPos.xz ) );
  vec3 warmTranslucency = vec3( 1.0, 0.74, 0.52 ) * uTmSunCol * ( backGlow * 0.18 + rimFactor * 0.09 ) * lowSunMask * exteriorMask;
  reflectedLight.directDiffuse += warmTranslucency * diffuseColor.rgb;
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
{
  // Subtle warm oil-lamp glow peeking through exterior jali lattice windows during dusk & moonlight
  float tag = floor( vTmTag + 0.5 );
  if ( abs( tag - 4.0 ) < 0.2 && uTmNight > 0.02 ) {
    vec2 g = fract( vTmUv * vec2( 7.0, 10.0 ) ) - 0.5;
    float opening = 1.0 - smoothstep( 0.30, 0.40, max( abs( g.x ), abs( g.y ) ) );
    float centerGlow = smoothstep( 14.0, 2.0, length( vTmWorldPos.xz - vec2( 0.0, 22.0 ) ) );
    totalEmissiveRadiance += vec3( 1.35, 0.48, 0.12 ) * opening * uTmNight * ( 0.35 + 0.85 * centerGlow );
  }
}`,
      );
  };

  attachYamunaMist(mat, fogUniforms);
  return mat;
}

function buildRedSandstoneMaterial(
  fogUniforms: AtmosphereFogUniforms,
  pbrPack: TajPbrAssetPack,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name: 'TajAgraRedSandstone',
    color: new THREE.Color('#ffffff'),
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.62,
  });

  applySurfaceWeathering(mat, {
    macroVariation: { scale: 0.068, strength: 0.12, roughnessJitter: 0.08 },
    specularAA: { strength: 0.8 },
  });

  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${prevKey()}|taj_red_sandstone_pass4_pbr_v1`;

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(mat, shader, renderer);
    shader.uniforms.uSandDiff = { value: pbrPack.agraSandstone.diff };
    shader.uniforms.uSandNor = { value: pbrPack.agraSandstone.nor };
    shader.uniforms.uSandArm = { value: pbrPack.agraSandstone.arm };
    injectVertexTagAndWorld(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D uSandDiff;
uniform sampler2D uSandNor;
uniform sampler2D uSandArm;
varying float vTmTag;
varying vec3 vTmWorldPos;
varying vec3 vTmWorldNormal;
varying vec2 vTmUv;
${PROCEDURAL_NOISE_LIB}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
vec2 tmSandUv = vec2( 0.0 );
vec3 tmSandArm = vec3( 1.0, 0.78, 0.0 );
float tmWalkDiamond = 0.0;
{
  vec3 wp = vTmWorldPos;
  vec3 wn = normalize( vTmWorldNormal );
  vec3 absN = abs( wn );
  vec2 proj = absN.y > 0.72
    ? wp.xz
    : ( absN.x > absN.z ? vec2( wp.z, wp.y ) : vec2( wp.x, wp.y ) );

  float tag = floor( vTmTag + 0.5 );

  // Tag 1: Crisp White Makrana Marble Inlay Borders & 11 Cupolas on Great Gate / Mosque / Jawab
  if ( abs( tag - 1.0 ) < 0.2 ) {
    float v = tmFbm3( wp * 0.95 );
    diffuseColor.rgb = clamp( vec3( 0.77, 0.75, 0.71 ) * ( 0.95 + 0.10 * v ), vec3( 0.72 ), vec3( 0.82 ) );
  }
  // Tag 3: Agra Red Sandstone Geometric Garden Walkway Paving with Photographic Stone & Marble Diamond Inlays
  else if ( abs( tag - 3.0 ) < 0.2 ) {
    tmSandUv = wp.xz / vec2( 3.55, 2.55 );
    vec3 sandTex = texture2D( uSandDiff, tmSandUv ).rgb;
    tmSandArm = texture2D( uSandArm, tmSandUv ).rgb;
    // Anti-tiling macro iron-oxide patina variation across walkways
    float macro = tmFbm2( wp.xz * 0.11 );
    vec3 stone = sandTex * mix( vec3( 0.82, 0.78, 0.76 ), vec3( 1.08, 0.98, 0.92 ), macro );
    stone *= mix( 0.82, 1.0, tmSandArm.r );
    // Subtle weathered Agra marble diamond walkway inlay (worn limestone, never harsh bright vector stripes!)
    vec2 fGrid = fract( wp.xz / 4.4 ) - 0.5;
    float diamondRaw = smoothstep( 0.036, 0.018, abs( abs( fGrid.x ) + abs( fGrid.y ) - 0.34 ) );
    float wear = 0.65 + 0.35 * tmFbm2( wp.xz * 1.4 );
    tmWalkDiamond = diamondRaw * wear;
    vec3 wornTrim = vec3( 0.58, 0.54, 0.49 ) * ( 0.88 + 0.22 * macro );
    stone = mix( stone, wornTrim, tmWalkDiamond * 0.36 );
    diffuseColor.rgb = stone;
  }
  // Tag 0 & 2: Monumental Photographic Agra Red Sandstone Ashlar (Great Gate, Mosque, Jawab & Walls)
  else {
    tmSandUv = proj / vec2( 3.90, 2.32 );
    vec3 sandTex = texture2D( uSandDiff, tmSandUv ).rgb;
    tmSandArm = texture2D( uSandArm, tmSandUv ).rgb;
    float macro = tmFbm2( proj * 0.095 );
    vec3 col = sandTex * mix( vec3( 0.80, 0.74, 0.72 ), vec3( 1.10, 1.00, 0.94 ), macro );
    col *= mix( 0.84, 1.0, tmSandArm.r );
    // Base contact darkening at ground
    col *= mix( 0.70, 1.0, smoothstep( 0.0, 0.95, abs( wp.y ) ) );
    if ( abs( tag - 2.0 ) < 0.2 ) {
      col *= 0.54;
    }
    diffuseColor.rgb = col;
  }
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
{
  float tag = floor( vTmTag + 0.5 );
  float n = tmFbm3( vTmWorldPos * 2.2 );
  if ( abs( tag - 1.0 ) < 0.2 ) {
    roughnessFactor = clamp( 0.26 + n * 0.18, 0.20, 0.50 );
  } else if ( abs( tag - 3.0 ) < 0.2 ) {
    float r = clamp( tmSandArm.g * 0.88 + n * 0.10, 0.46, 0.95 );
    roughnessFactor = mix( r, 0.28, tmWalkDiamond * 0.85 );
  } else {
    roughnessFactor = clamp( tmSandArm.g + n * 0.08, 0.58, 0.96 );
  }
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
{
  vec3 wp = vTmWorldPos;
  vec3 wn = normalize( vTmWorldNormal );
  vec3 absN = abs( wn );
  float tag = floor( vTmTag + 0.5 );
  float distFade = 1.0 - smoothstep( 18.0, 115.0, length( cameraPosition - wp ) );

  if ( abs( tag - 1.0 ) >= 0.2 && distFade > 0.02 ) {
    vec3 sNor = texture2D( uSandNor, tmSandUv ).xyz * 2.0 - 1.0;
    sNor.xy *= 0.92 * distFade;
    vec3 tW;
    vec3 bW;
    if ( absN.y > 0.72 ) {
      tW = vec3( 1.0, 0.0, 0.0 );
      bW = vec3( 0.0, 0.0, -sign( wn.y ) );
    } else if ( absN.x > absN.z ) {
      tW = vec3( 0.0, 0.0, -sign( wn.x ) );
      bW = vec3( 0.0, 1.0, 0.0 );
    } else {
      tW = vec3( sign( wn.z ), 0.0, 0.0 );
      bW = vec3( 0.0, 1.0, 0.0 );
    }
    vec3 pertW = normalize( tW * sNor.x + bW * sNor.y + wn * max( sNor.z, 0.1 ) );
    vec3 pertV = normalize( ( viewMatrix * vec4( pertW, 0.0 ) ).xyz );
    normal = normalize( mix( normal, pertV, 0.80 * distFade ) );
  }
}`,
      );
  };

  attachYamunaMist(mat, fogUniforms);
  return mat;
}

/**
 * Analytical Pierced Marble Jali Screen Material (alphaTest cutout + beveled normals + matching shadow depth material!)
 * Projects crisp sunlit geometric lace shadows across the Hasht-Bihisht tomb floor & cenotaphs!
 */
function buildJaliScreenMaterials(): {
  jaliScreen: THREE.MeshStandardMaterial;
  jaliDepthMaterial: THREE.MeshDepthMaterial;
} {
  const jaliScreen = new THREE.MeshStandardMaterial({
    name: 'TajAnalyticalJaliScreen',
    color: new THREE.Color('#e0d8cb'),
    roughness: 0.34,
    metalness: 0.0,
    side: THREE.DoubleSide,
    alphaTest: 0.48,
    envMapIntensity: 0.85,
  });

  jaliScreen.customProgramCacheKey = () => 'taj_analytical_jali_v1';

  jaliScreen.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec2 vJaliUv;
varying vec3 vJaliWorldPos;
varying vec3 vJaliWorldNormal;`,
      )
      .replace(
        '#include <uv_vertex>',
        /* glsl */ `#include <uv_vertex>
vJaliUv = uv;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `#include <worldpos_vertex>
vJaliWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vJaliWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec2 vJaliUv;
varying vec3 vJaliWorldPos;
varying vec3 vJaliWorldNormal;
${PROCEDURAL_NOISE_LIB}
${ANALYTICAL_JALI_SDF_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
vec2 jaliBevel = vec2( 0.0 );
{
  float solid = tmEvalMughalJali( vJaliUv, vec2( 4.0, 5.0 ), jaliBevel );
  if ( solid < 0.48 ) discard;

  // Fine veined cream Makrana marble with subtle Pietra Dura onyx border inlay along screen frame
  float vein = tmFbm3( vJaliWorldPos * 2.2 );
  vec3 marble = mix( vec3( 0.75, 0.73, 0.69 ), vec3( 0.82, 0.79, 0.74 ), vein );
  vec2 bDist = min( vJaliUv, 1.0 - vJaliUv );
  float pinStripe = smoothstep( 0.050, 0.042, min( bDist.x, bDist.y ) ) - smoothstep( 0.036, 0.028, min( bDist.x, bDist.y ) );
  marble = mix( marble, vec3( 0.14, 0.13, 0.14 ), pinStripe * 0.75 );
  // Subtle warm edge sheen highlighting carved lattice bevels
  marble *= ( 0.92 + 0.12 * length( jaliBevel ) );
  diffuseColor.rgb = marble;
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
{
  mat3 tbn = tmCotangentFrame( normal, -vViewPosition, vJaliUv );
  vec3 bevelN = normalize( vec3( jaliBevel.x * 1.4, jaliBevel.y * 1.4, 1.0 ) );
  normal = normalize( tbn * bevelN );
}`,
      );
  };

  // Matching custom depth material so Three.js shadow maps cut out the exact same geometric Mughal lace pattern!
  const jaliDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  jaliDepthMaterial.customProgramCacheKey = () => 'taj_analytical_jali_depth_v1';
  jaliDepthMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec2 vJaliUv;`,
      )
      .replace(
        '#include <uv_vertex>',
        /* glsl */ `#include <uv_vertex>
vJaliUv = uv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec2 vJaliUv;
${ANALYTICAL_JALI_SDF_GLSL}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `#include <clipping_planes_fragment>
{
  vec2 dummyBevel;
  float solid = tmEvalMughalJali( vJaliUv, vec2( 4.0, 5.0 ), dummyBevel );
  if ( solid < 0.48 ) discard;
}`,
      );
  };

  return { jaliScreen, jaliDepthMaterial };
}

function buildGildedBrassMaterial(fogUniforms: AtmosphereFogUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name: 'TajGildedBrass',
    color: new THREE.Color('#ecc360'),
    metalness: 0.96,
    roughness: 0.16,
    envMapIntensity: 1.55,
  });

  applySurfaceWeathering(mat, {
    macroVariation: { scale: 0.8, strength: 0.10, roughnessJitter: 0.10 },
    specularAA: { strength: 0.55 },
  });
  attachYamunaMist(mat, fogUniforms);
  return mat;
}

function buildAntiqueBronzeMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name: 'TajSanctuaryBronze',
    color: new THREE.Color('#5c4427'),
    metalness: 0.88,
    roughness: 0.34,
    envMapIntensity: 1.1,
  });
  applySurfaceWeathering(mat, {
    macroVariation: { scale: 2.4, strength: 0.14, roughnessJitter: 0.14 },
    specularAA: { strength: 0.6 },
  });
  return mat;
}

function buildLampGlowMaterial(): THREE.MeshStandardMaterial {
  // AgX-calibrated warm 2400K oil sanctuary flame core (drives restrained selective HDR bloom > 1.08!)
  return new THREE.MeshStandardMaterial({
    name: 'TajSanctuaryLampGlow',
    color: new THREE.Color('#ff8a28'),
    emissive: new THREE.Color('#ff7218'),
    emissiveIntensity: 2.85,
    roughness: 0.22,
    metalness: 0.0,
  });
}

function buildGardenTerrainMaterial(fogUniforms: AtmosphereFogUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name: 'TajCharbaghTerrain',
    color: new THREE.Color('#3b5d24'),
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });

  mat.customProgramCacheKey = () => 'taj_charbagh_terrain_v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTmTime = fogUniforms.uAtmoTime;
    shader.uniforms.uTmSunDir = fogUniforms.uAtmoSunDir;
    injectVertexTagAndWorld(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform float uTmTime;
uniform vec3 uTmSunDir;
varying float vTmTag;
varying vec3 vTmWorldPos;
varying vec3 vTmWorldNormal;
varying vec2 vTmUv;
${PROCEDURAL_NOISE_LIB}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
{
  vec3 wp = vTmWorldPos;
  float tag = floor( vTmTag + 0.5 );

  if ( abs( tag - 0.0 ) < 0.2 ) {
    float macro = tmFbm2( wp.xz * 0.075 );
    float patchDry = tmFbm2( wp.xz * 0.28 + vec2( 7.2, 13.4 ) );
    float tufts = tmFbm2( wp.xz * 1.85 );
    float fineBlade = tmNoise2( wp.xz * 16.0 );
    float mowStripe = 0.94 + 0.06 * sin( wp.x * 0.95 );
    // Photo 1 authentic rich Charbagh emerald turf with organic dry clover patches & dark border contact AO!
    vec3 deepGrass = vec3( 0.085, 0.19, 0.035 );
    vec3 sunlitGrass = vec3( 0.22, 0.39, 0.065 );
    vec3 dryTip = vec3( 0.31, 0.36, 0.11 );
    vec3 col = mix( deepGrass, sunlitGrass, clamp( macro * 0.58 + tufts * 0.42, 0.0, 1.0 ) );
    col = mix( col, dryTip, smoothstep( 0.62, 0.88, patchDry ) * 0.34 );
    col *= ( 0.82 + 0.32 * fineBlade ) * mowStripe;
    // Soft grounded shadow darkening right alongside boxwood hedge borders & cypress avenue edges!
    float nearWalkHedge = 1.0 - smoothstep( 0.1, 2.2, abs( abs( wp.x ) - 9.42 ) );
    float nearCrossHedge = 1.0 - smoothstep( 0.1, 2.0, abs( abs( wp.z - 106.0 ) - 7.92 ) );
    float nearNorthApron = 1.0 - smoothstep( 0.1, 2.2, abs( wp.z - 60.85 ) );
    float borderShadow = clamp( max( nearWalkHedge, max( nearCrossHedge, nearNorthApron ) ), 0.0, 1.0 );
    col *= mix( 1.0, 0.56, borderShadow * 0.72 );
    diffuseColor.rgb = col;
  } else if ( abs( tag - 1.0 ) < 0.2 ) {
    float n1 = tmFbm2( wp.xz * 0.055 );
    float n2 = tmFbm2( wp.xz * 0.45 );
    vec3 wetSilt = vec3( 0.24, 0.20, 0.16 );
    vec3 dryBank = vec3( 0.46, 0.38, 0.28 );
    vec3 scrub = vec3( 0.25, 0.31, 0.17 );
    float hWet = smoothstep( -3.8, -2.4, wp.y );
    vec3 col = mix( wetSilt, dryBank, hWet );
    col = mix( col, scrub, smoothstep( 0.45, 0.78, n1 ) * hWet * 0.55 );
    col *= ( 0.88 + 0.24 * n2 );
    diffuseColor.rgb = col;
  } else {
    float w1 = tmFbm2( wp.xz * 0.09 + vec2( uTmTime * 0.06, -uTmTime * 0.02 ) );
    float w2 = tmFbm2( wp.xz * 0.28 - vec2( uTmTime * 0.08, uTmTime * 0.03 ) );
    vec3 riverDeep = vec3( 0.10, 0.16, 0.20 );
    vec3 riverSheen = vec3( 0.22, 0.29, 0.33 );
    diffuseColor.rgb = mix( riverDeep, riverSheen, clamp( w1 * 0.6 + w2 * 0.4, 0.0, 1.0 ) );
  }
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
{
  float tag = floor( vTmTag + 0.5 );
  float n = tmFbm2( vTmWorldPos.xz * 0.9 );
  if ( abs( tag - 2.0 ) < 0.2 ) {
    roughnessFactor = clamp( 0.14 + n * 0.12, 0.10, 0.30 );
  } else if ( abs( tag - 1.0 ) < 0.2 ) {
    float wet = 1.0 - smoothstep( -3.8, -2.6, vTmWorldPos.y );
    roughnessFactor = mix( 0.86, 0.22, wet );
  } else {
    roughnessFactor = clamp( 0.84 + n * 0.14, 0.78, 0.98 );
  }
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
{
  float tag = floor( vTmTag + 0.5 );
  if ( abs( tag - 0.0 ) < 0.2 ) {
    // Organic grass tuft micro-normal breakup so turf never looks like a flat plastic tabletop!
    vec2 p = vTmWorldPos.xz * 3.8;
    float g0 = tmNoise2( p );
    float gx = tmNoise2( p + vec2( 0.12, 0.0 ) );
    float gz = tmNoise2( p + vec2( 0.0, 0.12 ) );
    vec3 pertW = normalize( vec3( ( g0 - gx ) * 1.4, 1.0, ( g0 - gz ) * 1.4 ) );
    vec3 pertV = normalize( ( viewMatrix * vec4( pertW, 0.0 ) ).xyz );
    float fade = 1.0 - smoothstep( 25.0, 150.0, length( cameraPosition - vTmWorldPos ) );
    normal = normalize( mix( normal, pertV, 0.48 * fade ) );
  }
}`,
      );
  };

  attachYamunaMist(mat, fogUniforms);
  return mat;
}

function buildCypressFoliageMaterial(fogUniforms: AtmosphereFogUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name: 'TajCypressFoliage',
    color: new THREE.Color('#27431b'),
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });

  mat.customProgramCacheKey = () => 'taj_cypress_foliage_v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTmTime = fogUniforms.uAtmoTime;
    shader.uniforms.uTmSunDir = fogUniforms.uAtmoSunDir;
    shader.uniforms.uTmSunCol = fogUniforms.uAtmoSunScatterColor;
    shader.uniforms.uTmNight = fogUniforms.uAtmoNightFactor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform float uTmTime;
varying vec3 vCyWorldPos;
varying vec3 vCyLocalPos;
varying vec3 vCyWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
vCyLocalPos = position;
{
  float swayHeight = clamp( position.y / 6.5, 0.0, 1.0 );
  float phase = 0.0;
  #ifdef USE_INSTANCING
    phase = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.29;
  #endif
  float breeze = sin( uTmTime * 1.15 + phase ) * 0.09 + sin( uTmTime * 2.4 + phase * 1.7 ) * 0.03;
  transformed.x += breeze * swayHeight * swayHeight;
  transformed.z += cos( uTmTime * 0.95 + phase ) * 0.05 * swayHeight * swayHeight;
}`,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `#include <worldpos_vertex>
{
  vec4 cyWp = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    cyWp = instanceMatrix * cyWp;
  #endif
  vCyWorldPos = ( modelMatrix * cyWp ).xyz;

  vec3 cyOn = objectNormal;
  #ifdef USE_INSTANCING
    mat3 cyIm = mat3( instanceMatrix );
    cyOn = cyIm * cyOn;
  #endif
  vCyWorldNormal = normalize( mat3( modelMatrix ) * cyOn );
}`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform vec3 uTmSunDir;
uniform vec3 uTmSunCol;
uniform float uTmNight;
varying vec3 vCyWorldPos;
varying vec3 vCyLocalPos;
varying vec3 vCyWorldNormal;
${PROCEDURAL_NOISE_LIB}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
{
  float needles = tmFbm3( vCyWorldPos * 3.8 );
  float fine = tmNoise3( vCyWorldPos * 12.5 );
  float hGrad = smoothstep( 0.0, 5.2, vCyLocalPos.y );
  vec3 darkCore = vec3( 0.09, 0.16, 0.06 );
  vec3 warmTip = vec3( 0.22, 0.34, 0.11 );
  vec3 col = mix( darkCore, warmTip, clamp( needles * 0.65 + hGrad * 0.35, 0.0, 1.0 ) );
  col *= ( 0.78 + 0.36 * fine );
  if ( vCyLocalPos.y < 0.42 ) {
    col = mix( vec3( 0.16, 0.11, 0.08 ), col, smoothstep( 0.18, 0.42, vCyLocalPos.y ) );
  }
  diffuseColor.rgb *= ( col / vec3( 0.15, 0.26, 0.10 ) ) * 0.72;
}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
{
  vec3 V = normalize( cameraPosition - vCyWorldPos );
  vec3 L = normalize( uTmSunDir );
  float backLight = pow( clamp( dot( V, -L ), 0.0, 1.0 ), 3.0 );
  float rim = pow( 1.0 - clamp( abs( dot( normalize( vCyWorldNormal ), V ) ), 0.0, 1.0 ), 2.0 );
  float dayVis = ( 1.0 - uTmNight ) * smoothstep( 0.02, 0.18, L.y );
  reflectedLight.directDiffuse += vec3( 0.18, 0.28, 0.07 ) * uTmSunCol * ( backLight * 0.55 + rim * 0.18 ) * dayVis;
}`,
      );
  };

  attachYamunaMist(mat, fogUniforms);
  return mat;
}

export function createTajMaterials(
  fogUniforms: AtmosphereFogUniforms,
  pbrPack: TajPbrAssetPack,
): TajMaterialPalette {
  const ornamentAtlas = createOrnamentAtlas();
  const marble = buildMakranaMarbleMaterial(fogUniforms, ornamentAtlas, pbrPack, { wetMargin: false });
  const wetMarble = buildMakranaMarbleMaterial(fogUniforms, ornamentAtlas, pbrPack, { wetMargin: true });
  const sandstone = buildRedSandstoneMaterial(fogUniforms, pbrPack);
  const brass = buildGildedBrassMaterial(fogUniforms);
  const bronze = buildAntiqueBronzeMaterial();
  const lampGlow = buildLampGlowMaterial();
  const { jaliScreen, jaliDepthMaterial } = buildJaliScreenMaterials();
  const gardenTerrain = buildGardenTerrainMaterial(fogUniforms);
  const cypressFoliage = buildCypressFoliageMaterial(fogUniforms);

  return {
    marble,
    wetMarble,
    sandstone,
    brass,
    bronze,
    lampGlow,
    jaliScreen,
    jaliDepthMaterial,
    gardenTerrain,
    cypressFoliage,
    ornamentAtlas,
    dispose() {
      marble.dispose();
      wetMarble.dispose();
      sandstone.dispose();
      brass.dispose();
      bronze.dispose();
      lampGlow.dispose();
      jaliScreen.dispose();
      jaliDepthMaterial.dispose();
      gardenTerrain.dispose();
      cypressFoliage.dispose();
      ornamentAtlas.dispose();
    },
  };
}
