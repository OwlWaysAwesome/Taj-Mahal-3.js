import * as THREE from 'three';
import { attachYamunaMist, type AtmosphereFogUniforms } from '../atmosphere/mistShader';
import type { PbrTextureSet, TajPbrAssetPack } from '../materials/PbrAssetPack';
import { GeometryCollector } from './geomUtils';

export interface FoliageCardSystem {
  cypressMaterial: THREE.MeshStandardMaterial;
  hedgeMaterial: THREE.MeshStandardMaterial;
  hedgeDepthMaterial: THREE.MeshDepthMaterial;
  treelineMaterial: THREE.MeshStandardMaterial;
  cypressGeometry: THREE.BufferGeometry;
  hedgeSegmentGeometry: THREE.BufferGeometry;
  treelineCrownGeometry: THREE.BufferGeometry;
  dispose(): void;
}

/**
 * Builds ONE tightly-trimmed, organically ruffled columnar Agra Mediterranean Cypress
 * (matching Reference Photo 1's iconic dense velvety dark-emerald pillars!) anchored cleanly
 * at y = 0.0m with a slender woody trunk stem. Textured in world/local space with our
 * Stageblock-compiled photographic `foliage_canopy` PBR albedo, Scharr leaf normals, and ARM!
 */
function buildSculptedPhotographicCypressGeometry(): THREE.BufferGeometry {
  const c = new GeometryCollector();
  let s = 421719;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Slender woody cypress trunk stem touching local y = 0.0m (0 floating in Stageblock audit!)
  c.addCylinder(0.11, 0.16, 0.78, 8, 0, 0.39, 0, 0);

  // 16 overlapping finely ruffled organic conifer foliage tiers rising smoothly from y = 0.56m to 5.65m
  const tiers = 16;
  for (let t = 0; t < tiers; t++) {
    const frac = t / (tiers - 1);
    const y = 0.58 + frac * 4.98;
    // Authentic rounded-columnar Agra cypress silhouette (Photo 1: full upright pillar, softly domed crown!)
    const profileR =
      frac < 0.14
        ? THREE.MathUtils.lerp(0.42, 0.64, frac / 0.14)
        : 0.66 * Math.pow(1.0 - (frac - 0.14) * 0.64, 0.50);
    const lobeH = 0.62 * (1.0 - frac * 0.28);

    const sphere = new THREE.SphereGeometry(1.0, 14, 10);
    const pos = sphere.getAttribute('position');
    const ox = (rand() - 0.5) * 0.06;
    const oz = (rand() - 0.5) * 0.06;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const a = Math.atan2(vz, vx);
      // Multi-frequency organic conifer foliage cluster ruffling (zero smooth eggshell or flat billboard planes!)
      const ruffle =
        0.88 +
        0.13 * Math.sin(a * 6.0 + t * 2.3) * Math.cos(vy * 3.2 + t) +
        0.07 * Math.cos(a * 11.0 - vy * 5.0 + t * 1.7) +
        0.04 * Math.sin(a * 17.0 + vy * 7.0);
      pos.setXYZ(i, vx * profileR * ruffle + ox, vy * lobeH + y, vz * profileR * ruffle + oz);
    }
    sphere.computeVertexNormals();
    c.add(sphere, 1);
  }

  return c.build(true);
}

/**
 * Builds ONE broad, organic rounded Agra neem / banyan / tamarind background tree crown
 * out of 6 overlapping softly ruffled canopy domes (ZERO flat boxy hedge silhouettes!)
 * for natural hazy horizon framing flanking the Charbagh enclosure & Yamuna bank.
 */
function buildDistantTreelineCrownGeometry(): THREE.BufferGeometry {
  const c = new GeometryCollector();
  let s = 778123;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Broad woody trunk base anchored at local y = 0
  c.addCylinder(0.45, 0.72, 2.8, 7, 0, 1.4, 0, 0);

  const lobes: Array<[number, number, number, number, number]> = [
    [0.0, 5.2, 0.0, 4.4, 3.2],
    [-2.5, 4.4, 1.2, 3.3, 2.5],
    [2.6, 4.5, -0.9, 3.4, 2.6],
    [0.4, 4.3, 2.5, 3.1, 2.4],
    [-0.8, 4.6, -2.4, 3.2, 2.5],
    [0.2, 6.8, 0.2, 3.0, 2.2],
  ];

  for (let l = 0; l < lobes.length; l++) {
    const [cx, cy, cz, rx, ry] = lobes[l];
    const sphere = new THREE.SphereGeometry(1.0, 12, 8);
    const pos = sphere.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const a = Math.atan2(vz, vx);
      const ruffle =
        0.90 +
        0.12 * Math.sin(a * 5.0 + l * 1.9) * Math.cos(vy * 3.0 + l) +
        0.06 * Math.cos(a * 9.0 + vy * 4.5);
      pos.setXYZ(i, vx * rx * ruffle + cx + (rand() - 0.5) * 0.08, vy * ry * ruffle + cy, vz * rx * ruffle + cz);
    }
    sphere.computeVertexNormals();
    c.add(sphere, 1);
  }

  return c.build(true);
}

/**
 * Builds ONE 3.0m clipped Mughal boxwood hedge border module using our photographic
 * `mughal_boxwood_hedge.webp` cutout card (`v in [0..0.78]` solid dense foliage, `[0.78..1.0]` feathery leafy top!).
 */
function buildHedgeCardSegmentGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    nVec: [number, number, number],
    uRep = 1,
    vMin = 0,
    vMax = 1,
  ) => {
    const pts = [p0, p1, p2, p3];
    const tcs: Array<[number, number]> = [
      [0, vMin],
      [uRep, vMin],
      [uRep, vMax],
      [0, vMax],
    ];
    for (let i = 0; i < 4; i++) {
      positions.push(pts[i][0], pts[i][1], pts[i][2]);
      normals.push(nVec[0], nVec[1], nVec[2]);
      uvs.push(tcs[i][0], tcs[i][1]);
    }
    indices.push(vertOffset, vertOffset + 1, vertOffset + 2);
    indices.push(vertOffset, vertOffset + 2, vertOffset + 3);
    vertOffset += 4;
  };

  const hw = 0.30;
  const h = 0.48;
  const hTop = 0.58;
  const hl = 1.50;

  pushQuad([-hw, h, -hl], [hw, h, -hl], [hw, h, hl], [-hw, h, hl], [0, 1, 0], 3.0, 0.08, 0.66);
  pushQuad([-hw * 0.90, h * 0.78, -hl], [hw * 0.90, h * 0.78, -hl], [hw * 0.90, h * 0.78, hl], [-hw * 0.90, h * 0.78, hl], [0, 1, 0], 3.0, 0.12, 0.68);
  pushQuad([0, h * 0.45, -hl], [0, h * 0.45, hl], [0, hTop + 0.03, hl], [0, hTop + 0.03, -hl], [0.2, 0.98, 0], 3.0, 0.35, 1.0);
  pushQuad([-hw, 0, -hl], [-hw, 0, hl], [-hw * 0.94, hTop, hl], [-hw * 0.94, hTop, -hl], [-0.82, 0.57, 0], 3.0, 0.0, 1.0);
  pushQuad([hw, 0, hl], [hw, 0, -hl], [hw * 0.94, hTop, -hl], [hw * 0.94, hTop, hl], [0.82, 0.57, 0], 3.0, 0.0, 1.0);
  pushQuad([-hw * 0.56, 0, -hl], [hw * 0.56, 0, hl], [hw * 0.50, hTop, hl], [-hw * 0.50, hTop, -hl], [0.35, 0.94, 0], 3.0, 0.0, 1.0);
  pushQuad([hw * 0.56, 0, -hl], [-hw * 0.56, 0, hl], [-hw * 0.50, hTop, hl], [hw * 0.50, hTop, -hl], [-0.35, 0.94, 0], 3.0, 0.0, 1.0);
  pushQuad([-hw, 0, hl], [hw, 0, hl], [hw * 0.94, hTop, hl], [-hw * 0.94, hTop, hl], [0, 0.55, 0.84], 0.8, 0.0, 1.0);
  pushQuad([hw, 0, -hl], [-hw, 0, -hl], [-hw * 0.94, hTop, -hl], [hw * 0.94, hTop, -hl], [0, 0.55, -0.84], 0.8, 0.0, 1.0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a triplanar-mapped photographic PBR volumetric conifer/canopy material using our
 * Stageblock-compiled `foliage_canopy` (diffuse + Scharr leaf normal + ARM AO/roughness),
 * woody bark base, wind sway, backlit sun rim translucency, and Yamuna mist!
 */
function buildVolumetricPhotographicCanopyMaterial(
  name: string,
  canopyPbr: PbrTextureSet,
  fogUniforms: AtmosphereFogUniforms,
  opts: {
    swayHeight: number;
    swayAmp: number;
    uvScale: number;
    barkCutY: number;
    pigmentMult: [number, number, number];
    translucency: number;
  },
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name,
    color: new THREE.Color('#ffffff'),
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.34,
  });

  mat.customProgramCacheKey = () => `taj_vol_foliage_p5_${name}_v1`;
  const [pmR, pmG, pmB] = opts.pigmentMult;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVfTime = fogUniforms.uAtmoTime;
    shader.uniforms.uVfSunDir = fogUniforms.uAtmoSunDir;
    shader.uniforms.uVfSunCol = fogUniforms.uAtmoSunScatterColor;
    shader.uniforms.uVfNight = fogUniforms.uAtmoNightFactor;
    shader.uniforms.uVfDiff = { value: canopyPbr.diff };
    shader.uniforms.uVfNor = { value: canopyPbr.nor };
    shader.uniforms.uVfArm = { value: canopyPbr.arm };
    shader.uniforms.uVfSwayH = { value: opts.swayHeight };
    shader.uniforms.uVfSwayAmp = { value: opts.swayAmp };
    shader.uniforms.uVfUvScale = { value: opts.uvScale };
    shader.uniforms.uVfBarkY = { value: opts.barkCutY };
    shader.uniforms.uVfTrans = { value: opts.translucency };
    shader.uniforms.uVfPigment = { value: new THREE.Vector3(pmR, pmG, pmB) };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
attribute float aTag;
uniform float uVfTime;
uniform float uVfSwayH;
uniform float uVfSwayAmp;
varying vec3 vVfWorldPos;
varying vec3 vVfLocalPos;
varying vec3 vVfWorldNormal;
varying float vVfTag;
varying float vVfHFrac;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
vVfTag = aTag;
vVfLocalPos = position;
vVfHFrac = clamp( position.y / max( uVfSwayH, 0.5 ), 0.0, 1.0 );
{
  float phase = 0.0;
  #ifdef USE_INSTANCING
    phase = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.29;
  #endif
  float gust = sin( uVfTime * 1.15 + phase ) * 0.72 + sin( uVfTime * 2.4 + phase * 1.8 + position.y * 0.7 ) * 0.28;
  float bend = vVfHFrac * vVfHFrac * uVfSwayAmp;
  transformed.x += gust * bend;
  transformed.z += cos( uVfTime * 0.92 + phase * 1.3 ) * bend * 0.55;
}`,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `#include <worldpos_vertex>
{
  vec4 vfWp = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    vfWp = instanceMatrix * vfWp;
  #endif
  vVfWorldPos = ( modelMatrix * vfWp ).xyz;

  vec3 vfOn = objectNormal;
  #ifdef USE_INSTANCING
    mat3 vfIm = mat3( instanceMatrix );
    vfOn = vfIm * vfOn;
  #endif
  vVfWorldNormal = normalize( mat3( modelMatrix ) * vfOn );
}`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform vec3 uVfSunDir;
uniform vec3 uVfSunCol;
uniform float uVfNight;
uniform sampler2D uVfDiff;
uniform sampler2D uVfNor;
uniform sampler2D uVfArm;
uniform float uVfUvScale;
uniform float uVfBarkY;
uniform float uVfTrans;
uniform vec3 uVfPigment;
varying vec3 vVfWorldPos;
varying vec3 vVfLocalPos;
varying vec3 vVfWorldNormal;
varying float vVfTag;
varying float vVfHFrac;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
vec2 vfUv = vec2( 0.0 );
vec3 vfArm = vec3( 1.0, 0.88, 0.0 );
{
  vec3 wn = normalize( vVfWorldNormal );
  vec3 absN = abs( wn );
  // Triplanar-selected photographic conifer needle UV (zero pole pinch, crisp leaf grain at every angle!)
  vec2 planar = absN.y > 0.70
    ? vVfWorldPos.xz
    : ( absN.x > absN.z ? vec2( vVfWorldPos.z, vVfWorldPos.y ) : vec2( vVfWorldPos.x, vVfWorldPos.y ) );
  vfUv = planar * uVfUvScale;

  if ( vVfTag < 0.5 || vVfLocalPos.y < uVfBarkY ) {
    // Dark weathered cypress / neem bark trunk stem at base
    diffuseColor.rgb = vec3( 0.13, 0.09, 0.065 );
  } else {
    vec3 leafTex = texture2D( uVfDiff, vfUv ).rgb;
    vfArm = texture2D( uVfArm, vfUv ).rgb;
    // Deep organic foliage canopy AO: dark sheltered underside & lower skirt, sunlit olive-emerald crown!
    float heightAo = mix( 0.50, 1.08, smoothstep( 0.05, 0.85, vVfHFrac ) );
    float skyExp = mix( 0.62, 1.08, clamp( wn.y * 0.5 + 0.5, 0.0, 1.0 ) );
    float leafAo = mix( 0.52, 1.05, vfArm.r );
    diffuseColor.rgb *= leafTex * uVfPigment * heightAo * skyExp * leafAo;
  }
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
{
  roughnessFactor = clamp( mix( 0.78, 0.96, vfArm.g ), 0.74, 0.98 );
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
{
  if ( vVfTag >= 0.5 && vVfLocalPos.y >= uVfBarkY ) {
    vec3 wn = normalize( vVfWorldNormal );
    vec3 absN = abs( wn );
    vec3 mapN = texture2D( uVfNor, vfUv ).xyz * 2.0 - 1.0;
    float camD = length( cameraPosition - vVfWorldPos );
    float nFade = mix( 0.45, 1.0, 1.0 - smoothstep( 25.0, 180.0, camD ) );
    mapN.xy *= 1.35 * nFade;
    vec3 tW;
    vec3 bW;
    if ( absN.y > 0.70 ) {
      tW = vec3( 1.0, 0.0, 0.0 );
      bW = vec3( 0.0, 0.0, -sign( wn.y ) );
    } else if ( absN.x > absN.z ) {
      tW = vec3( 0.0, 0.0, -sign( wn.x ) );
      bW = vec3( 0.0, 1.0, 0.0 );
    } else {
      tW = vec3( sign( wn.z ), 0.0, 0.0 );
      bW = vec3( 0.0, 1.0, 0.0 );
    }
    vec3 pertW = normalize( tW * mapN.x + bW * mapN.y + wn * max( mapN.z, 0.1 ) );
    vec3 pertV = normalize( ( viewMatrix * vec4( pertW, 0.0 ) ).xyz );
    normal = normalize( mix( normal, pertV, 0.85 * nFade ) );
  }
}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
{
  if ( vVfTag >= 0.5 && vVfLocalPos.y >= uVfBarkY ) {
    // Subtle grazing sunlit needle rim translucency (natural botanical glow, zero neon!)
    vec3 V = normalize( cameraPosition - vVfWorldPos );
    vec3 L = normalize( uVfSunDir );
    float backDot = pow( clamp( dot( V, -L ), 0.0, 1.0 ), 3.2 );
    float rim = pow( 1.0 - clamp( abs( dot( normalize( vVfWorldNormal ), V ) ), 0.0, 1.0 ), 2.2 );
    float dayVis = ( 1.0 - uVfNight ) * smoothstep( 0.02, 0.16, L.y );
    vec3 sssTint = vec3( 0.18, 0.28, 0.06 ) * uVfSunCol;
    reflectedLight.directDiffuse += sssTint * ( backDot * 0.55 + rim * 0.22 ) * uVfTrans * dayVis * ( 0.35 + 0.65 * vVfHFrac );
  }
}`,
      );
  };

  attachYamunaMist(mat, fogUniforms);
  return mat;
}

/**
 * Builds the alphaTest photographic boxwood hedge card material with wind sway & Yamuna mist.
 */
function buildHedgeCardMaterial(
  map: THREE.Texture,
  alphaTest: number,
  fogUniforms: AtmosphereFogUniforms,
): { material: THREE.MeshStandardMaterial; depthMaterial: THREE.MeshDepthMaterial } {
  const mat = new THREE.MeshStandardMaterial({
    name: 'TajMughalHedge',
    map,
    alphaTest,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.38,
  });

  mat.customProgramCacheKey = () => 'taj_mughal_hedge_card_p5_v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFcTime = fogUniforms.uAtmoTime;
    shader.uniforms.uFcSunDir = fogUniforms.uAtmoSunDir;
    shader.uniforms.uFcSunCol = fogUniforms.uAtmoSunScatterColor;
    shader.uniforms.uFcNight = fogUniforms.uAtmoNightFactor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform float uFcTime;
varying vec3 vFcWorldPos;
varying float vFcHeightFrac;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
vFcHeightFrac = clamp( position.y / 0.58, 0.0, 1.0 );
{
  float phase = 0.0;
  #ifdef USE_INSTANCING
    phase = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.29;
  #endif
  transformed.x += sin( uFcTime * 1.18 + phase ) * vFcHeightFrac * 0.012;
}`,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `#include <worldpos_vertex>
{
  vec4 fcWp = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    fcWp = instanceMatrix * fcWp;
  #endif
  vFcWorldPos = ( modelMatrix * fcWp ).xyz;
}`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform vec3 uFcSunDir;
uniform vec3 uFcSunCol;
uniform float uFcNight;
varying vec3 vFcWorldPos;
varying float vFcHeightFrac;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
{
  float verticalAo = mix( 0.48, 1.02, smoothstep( 0.0, 0.76, vFcHeightFrac ) );
  diffuseColor.rgb *= verticalAo * vec3( 0.72, 0.80, 0.62 );
}`,
      );
  };

  attachYamunaMist(mat, fogUniforms);

  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map,
    alphaTest,
    side: THREE.DoubleSide,
  });

  return { material: mat, depthMaterial };
}

export function createFoliageCardSystem(
  fogUniforms: AtmosphereFogUniforms,
  pbrPack: TajPbrAssetPack,
): FoliageCardSystem {
  const cypressMaterial = buildVolumetricPhotographicCanopyMaterial(
    'TajCypressVolumetric',
    pbrPack.foliageCanopy,
    fogUniforms,
    {
      swayHeight: 5.7,
      swayAmp: 0.09,
      uvScale: 0.82,
      barkCutY: 0.50,
      pigmentMult: [0.68, 0.78, 0.52],
      translucency: 0.55,
    },
  );

  const treelineMaterial = buildVolumetricPhotographicCanopyMaterial(
    'TajAgraTreelineVolumetric',
    pbrPack.foliageCanopy,
    fogUniforms,
    {
      swayHeight: 8.5,
      swayAmp: 0.07,
      uvScale: 0.34,
      barkCutY: 1.8,
      pigmentMult: [0.66, 0.74, 0.54],
      translucency: 0.35,
    },
  );

  const { material: hedgeMaterial, depthMaterial: hedgeDepthMaterial } = buildHedgeCardMaterial(
    pbrPack.hedgeCard,
    pbrPack.hedgeAlphaTest,
    fogUniforms,
  );

  const cypressGeometry = buildSculptedPhotographicCypressGeometry();
  const hedgeSegmentGeometry = buildHedgeCardSegmentGeometry();
  const treelineCrownGeometry = buildDistantTreelineCrownGeometry();

  return {
    cypressMaterial,
    hedgeMaterial,
    hedgeDepthMaterial,
    treelineMaterial,
    cypressGeometry,
    hedgeSegmentGeometry,
    treelineCrownGeometry,
    dispose() {
      cypressMaterial.dispose();
      hedgeMaterial.dispose();
      hedgeDepthMaterial.dispose();
      treelineMaterial.dispose();
      cypressGeometry.dispose();
      hedgeSegmentGeometry.dispose();
      treelineCrownGeometry.dispose();
    },
  };
}
