import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import type { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import './style.css';
import { createStage, attachDirectorLens } from './stageblock/index';
import { createSkyAtmosphere } from './atmosphere/SkyAtmosphere';
import { createTajMaterials } from './materials/TajMaterials';
import { loadTajPbrAssets } from './materials/PbrAssetPack';
import { buildTajMonument } from './world/TajMonument';
import { buildInteriorChamber } from './world/InteriorChamber';
import { buildCharbaghGardens, HAWZ_CENTER_Z } from './world/CharbaghGardens';
import { createReflectingPool } from './world/ReflectingPool';
import {
  createExplorerController,
  type CameraPresetId,
  type ExplorerMode,
} from './controls/ExplorerController';
import { createAmbientAudio } from './audio/AmbientAudio';
import { createMinimalHud } from './ui/MinimalHud';
import { createShowcaseLoopController, type TajShowcaseController } from './film/ShowcaseLoop';

declare global {
  interface Window {
    __WORLD_READY__?: boolean;
    __TAJ_SHOWCASE__?: {
      duration: number;
      fps: number;
      setTime: (sec: number) => void;
    };
    __TAJ_DEBUG__?: {
      getMetrics: () => {
        gpu: string;
        sceneCalls: number;
        totalCalls: number;
        triangles: number;
        fps: number;
        frameMs: number;
        quality: number;
        timeOfDay: number;
        interiorFactor: number;
        exposure: number;
        reflectionRendered: boolean;
      };
      setTimeOfDay: (t: number) => void;
      setPreset: (id: CameraPresetId) => void;
      setQuality: (q: number) => void;
    };
  }
}

window.__WORLD_READY__ = false;

const params = new URLSearchParams(window.location.search);

function parseCameraPreset(): CameraPresetId | null {
  const raw = params.get('cam')?.toLowerCase();
  if (
    raw === 'wide' ||
    raw === 'hero' ||
    raw === 'closeup' ||
    raw === 'seam' ||
    raw === 'interior' ||
    raw === 'detail'
  ) {
    return raw;
  }
  return null;
}

function parseQuality(): number {
  const raw = params.get('q');
  if (raw !== null) {
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 0 && n <= 3) return n;
  }
  return 3;
}

function parseTimeOfDay(): number {
  const raw = params.get('t');
  if (raw !== null) {
    const n = Number(raw);
    if (Number.isFinite(n)) return THREE.MathUtils.clamp(n, 0, 1);
  }
  return 0.72;
}

const camParam = parseCameraPreset();
const demoParam = params.has('demo') && params.get('demo') !== '0' && params.get('demo') !== 'false';
const demoStartU = (() => {
  const raw = params.get('demoU');
  if (raw !== null) {
    const n = Number(raw);
    if (Number.isFinite(n)) return THREE.MathUtils.clamp(n, 0, 0.999);
  }
  return undefined;
})();
const debugParam = params.has('debug') && params.get('debug') !== '0' && params.get('debug') !== 'false';
const showcaseParam = params.has('showcase') && params.get('showcase') !== '0' && params.get('showcase') !== 'false';
const showcasePlayParam = params.has('play') && params.get('play') !== '0' && params.get('play') !== 'false';
const offlineCaptureMode = showcaseParam;
const lensParam = params.get('lens');
let qualityTier = parseQuality();
const initialT = parseTimeOfDay();

const container = document.getElementById('app') ?? document.body;

/**
 * Pass 3 Final Photographic Optical Pass (runs after AgX OutputPass):
 * - Subtle luma-weighted silver-halide film grain (0.018 at q>=2)
 * - Delicate natural 35mm optical lens vignette
 * - Microscopic peripheral lateral chromatic aberration (tack-sharp center, real-glass corners!)
 */
const TajOpticalShader = {
  name: 'TajPhotographicOpticalShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrainStrength: { value: 0.018 },
    uVignetteStrength: { value: 0.21 },
    uChromaStrength: { value: 0.00085 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrainStrength;
    uniform float uVignetteStrength;
    uniform float uChromaStrength;
    varying vec2 vUv;

    float optHash12( vec2 p ) {
      vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
      p3 += dot( p3, p3.yzx + 33.33 );
      return fract( ( p3.x + p3.y ) * p3.z );
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot( centered, centered ) * 4.0; // 0 at center -> 2.0 at far corners

      // 1) Microscopic radial edge chromatic aberration (zero blur at image center!)
      vec3 col;
      if ( uChromaStrength > 0.00001 ) {
        vec2 caOffset = centered * ( r2 * uChromaStrength );
        float rCh = texture2D( tDiffuse, clamp( vUv + caOffset, 0.001, 0.999 ) ).r;
        float gCh = texture2D( tDiffuse, vUv ).g;
        float bCh = texture2D( tDiffuse, clamp( vUv - caOffset, 0.001, 0.999 ) ).b;
        col = vec3( rCh, gCh, bCh );
      } else {
        col = texture2D( tDiffuse, vUv ).rgb;
      }

      // 2) Delicate natural lens vignette
      if ( uVignetteStrength > 0.001 ) {
        float vig = 1.0 - smoothstep( 0.34, 1.52, r2 ) * uVignetteStrength;
        col *= vig;
      }

      // 3) Subtle luma-weighted photographic film grain (midtones textured, shadows clean, highlights crisp)
      if ( uGrainStrength > 0.0001 ) {
        float frameSeed = floor( uTime * 24.0 ) * 0.173;
        float n1 = optHash12( gl_FragCoord.xy + vec2( frameSeed * 131.0, frameSeed * 71.0 ) );
        float n2 = optHash12( gl_FragCoord.xy * 1.13 - vec2( frameSeed * 53.0, frameSeed * 197.0 ) );
        float grain = ( n1 + n2 ) - 1.0; // triangular PDF centered at 0 for organic silver-halide feel
        float luma = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
        float lumaWeight = mix( 0.42, 1.0, 4.0 * luma * ( 1.0 - luma ) );
        col += grain * uGrainStrength * lumaWeight;
      }

      gl_FragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
    }
  `,
};

async function boot(): Promise<void> {
// 1) Boot Stageblock WebGL2 + AgX HDR + GTAO + Selective HDR Bloom (1.08 threshold, 0.25 strength)
const stage = createStage({
  container,
  fov: 40,
  near: 0.2,
  far: 1500,
  exposure: 1.02,
  maxDpr: offlineCaptureMode ? 1 : qualityTier >= 3 ? 2 : qualityTier === 2 ? 1.5 : 1,
  gtao: true,
  gtaoScale: 0.5,
  bloom: true,
  bloomThreshold: 1.08,
  bloomStrength: 0.25,
  bloomRadius: 0.42,
  shadows: true,
  toneMapping: THREE.AgXToneMapping,
});

// Append Pass 3 Final Photographic Optical Pass right after AgX OutputPass!
const opticalPass = new ShaderPass(TajOpticalShader);
stage.composer.addPass(opticalPass);

function readGpuString(): string {
  try {
    const gl = stage.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    }
    return String(gl.getParameter(gl.RENDERER));
  } catch {
    return 'WebGL2';
  }
}
const gpuString = readGpuString();

// 2) Physical single-scattering Sky LUT (Rayleigh + Mie + Ozone) + PMREM + coupled lighting + Yamuna mist
const atmosphere = createSkyAtmosphere(stage, {
  initialT,
  shadowMapSize: qualityTier >= 2 ? 2048 : 1024,
  lutWidth: qualityTier >= 2 ? 256 : 128,
  lutHeight: qualityTier >= 2 ? 128 : 64,
});

// 3) Load Stageblock-compiled Nano Banana Photographic PBR & Foliage Card Manifests (3.89 MB WebP)
const pbrPack = await loadTajPbrAssets(stage.renderer.capabilities.getMaxAnisotropy());
const materials = createTajMaterials(atmosphere.fogUniforms, pbrPack);

// 4) Build Shahjahani Taj Mahal monument, Hasht-Bihisht Interior Chamber, and Charbagh Gardens
const monument = buildTajMonument(materials);
stage.scene.add(monument.group);

const interior = buildInteriorChamber(materials);
stage.scene.add(interior.group);

const gardens = buildCharbaghGardens(materials, atmosphere.fogUniforms, pbrPack);
stage.scene.add(gardens.group);

// 5) Build Real Half-Res Planar Reflection Pool (Al-Kawthar + Hawz)
const pool = createReflectingPool(atmosphere.fogUniforms, {
  initialScale: qualityTier >= 2 ? 0.5 : qualityTier === 1 ? 0.35 : 0.25,
});
pool.syncAtmosphere(atmosphere.state);
stage.scene.add(pool.mesh);

// Tighten primary 2048px shadow frustum cleanly around Monument + Stairs + North Pool + Hawz (~3.5x sharper shadow texels!)
atmosphere.fitShadows([
  ...monument.shadowCasters,
  gardens.hawzMarbleMesh,
  gardens.benchesGroup,
]);

// 6) Attach Stageblock Director's Lens (?lens=sheet|clay|ortho|bounds|hud + window.__stageblock.audit())
const lens = attachDirectorLens(stage, {
  heroRoot: monument.group,
  maxDrawCalls: 100,
});

// 7) Explorer Controller (Walk default with seamless interior entry, Drone F toggle, 18s ?demo rail, ?cam presets)
const initialMode: ExplorerMode = demoParam ? 'demo' : 'walk';
const controller = createExplorerController(stage.camera, stage.renderer.domElement, {
  initialMode,
  initialPreset: camParam ?? 'wide',
  initialDemoU: demoStartU,
});

// 8) Procedural Web Audio + 26-second Taj Mahal Dome Reverb (OfflineAudioContext -> ConvolverNode)
const audio = createAmbientAudio();
audio.setTimeOfDay(initialT);

const gtaoPass =
  (stage.composer.passes.find((p) => p.constructor?.name === 'GTAOPass') as GTAOPass | undefined) ?? null;
const bloomPass =
  (stage.composer.passes.find((p) => p.constructor?.name === 'UnrealBloomPass') as UnrealBloomPass | undefined) ??
  null;

function applyQualityTier(q: number): void {
  qualityTier = THREE.MathUtils.clamp(Math.round(q), 0, 3);
  const maxDpr = offlineCaptureMode ? 1 : qualityTier >= 3 ? 2 : qualityTier === 2 ? 1.5 : 1;
  stage.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

  const shadowRes = qualityTier >= 2 ? 2048 : 1024;
  if (atmosphere.sunLight.shadow.mapSize.width !== shadowRes) {
    atmosphere.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    if (atmosphere.sunLight.shadow.map) {
      atmosphere.sunLight.shadow.map.dispose();
      atmosphere.sunLight.shadow.map = null;
    }
  }
  if (interior.sunSpotLight.shadow.mapSize.width !== shadowRes) {
    interior.sunSpotLight.shadow.mapSize.set(shadowRes, shadowRes);
    if (interior.sunSpotLight.shadow.map) {
      interior.sunSpotLight.shadow.map.dispose();
      interior.sunSpotLight.shadow.map = null;
    }
  }

  // Auto-scale photographic post-processing stack across ?q=0..3 tiers:
  if (gtaoPass) {
    gtaoPass.enabled = qualityTier >= 2;
    if (qualityTier >= 3) {
      gtaoPass.blendIntensity = 0.72;
      gtaoPass.updateGtaoMaterial({
        radius: 0.52,
        distanceExponent: 1.45,
        thickness: 1.15,
        distanceFallOff: 1.0,
        scale: 1.0,
        samples: 14,
      });
    } else if (qualityTier === 2) {
      gtaoPass.blendIntensity = 0.58;
      gtaoPass.updateGtaoMaterial({
        radius: 0.48,
        distanceExponent: 1.5,
        thickness: 1.05,
        distanceFallOff: 1.0,
        scale: 1.0,
        samples: 8,
      });
    }
  }

  if (bloomPass) {
    bloomPass.enabled = qualityTier >= 1;
    bloomPass.threshold = qualityTier >= 2 ? 1.08 : 1.12;
    bloomPass.strength = qualityTier >= 3 ? 0.25 : qualityTier === 2 ? 0.22 : 0.18;
    bloomPass.radius = 0.42;
  }

  opticalPass.enabled = qualityTier >= 1;
  opticalPass.uniforms.uGrainStrength.value = qualityTier >= 3 ? 0.018 : qualityTier === 2 ? 0.014 : 0.0;
  opticalPass.uniforms.uVignetteStrength.value = qualityTier >= 3 ? 0.21 : qualityTier === 2 ? 0.18 : 0.14;
  opticalPass.uniforms.uChromaStrength.value = qualityTier >= 3 ? 0.00085 : 0.0;

  if (qualityTier >= 3) {
    pool.setQualityScale(0.5, 1);
    atmosphere.setLutResolution(256, 128);
  } else if (qualityTier === 2) {
    pool.setQualityScale(0.5, 1);
    atmosphere.setLutResolution(256, 128);
  } else if (qualityTier === 1) {
    pool.setQualityScale(0.35, 1);
    atmosphere.setLutResolution(128, 64);
  } else {
    pool.setQualityScale(0.25, 2);
    atmosphere.setLutResolution(128, 64);
  }

  hud.syncQuality(qualityTier);
}

// 9) Minimal Collapsible Frosted-Glass HUD
const hud = createMinimalHud(
  {
    onTimeOfDayChange(t, immediateIbl) {
      atmosphere.setTimeOfDay(t, { immediateIbl });
      pool.syncAtmosphere(atmosphere.state);
      audio.setTimeOfDay(t);
      hud.syncTimeOfDay(atmosphere.state.t, atmosphere.state.phaseLabel);
    },
    onModeChange(mode) {
      controller.setMode(mode);
      hud.syncMode(controller.getMode());
    },
    onPresetClick(preset) {
      controller.applyPreset(preset, false);
    },
    onQualityChange(q) {
      applyQualityTier(q);
    },
    async onAudioToggle() {
      return audio.toggle();
    },
  },
  {
    initialT,
    initialPhaseLabel: atmosphere.state.phaseLabel,
    initialMode: controller.getMode(),
    initialQuality: qualityTier,
    startHidden: Boolean(camParam || lensParam || offlineCaptureMode),
    showDebug: debugParam && !offlineCaptureMode,
  },
);

let renderedFrames = 0;
let lastDebugLogTime = 0;

controller.onModeChange((mode) => hud.syncMode(mode));
controller.setDemoTimeCallback((t) => {
  atmosphere.setTimeOfDay(t, { immediateIbl: renderedFrames === 0 });
  pool.syncAtmosphere(atmosphere.state);
  audio.setTimeOfDay(t);
  hud.syncTimeOfDay(atmosphere.state.t, atmosphere.state.phaseLabel);
});

applyQualityTier(qualityTier);

// --- Exterior-to-Interior Portal Visibility, Shadow Handoff & Exposure Adaptation ---
function computeInteriorPresence(camPos: THREE.Vector3): {
  interiorFactor: number;
  nearChamber: boolean;
  poolProximity: number;
} {
  const inHeightBand = camPos.y >= 5.2 && camPos.y <= 31.5;
  const radialXZ = Math.hypot(camPos.x, camPos.z);

  // Near enough to see through the open South Pishtaq portal into the vaulted marble chamber
  const nearChamber =
    inHeightBand &&
    ((radialXZ < 34.0 && camPos.z > -16.0) || (Math.abs(camPos.x) < 16.0 && camPos.z < 46.0 && camPos.z > 0));

  let interiorFactor = 0;
  if (inHeightBand) {
    if (radialXZ <= 12.2) {
      interiorFactor = 1.0;
    } else if (Math.abs(camPos.x) < 5.5 && camPos.z > 10.0 && camPos.z < 24.5) {
      // Smooth threshold transition across the carved South entrance corridor (z = 24.5 -> 12.0m)
      interiorFactor = THREE.MathUtils.clamp((24.5 - camPos.z) / 12.5, 0, 1);
    }
  }

  // Distance to Al-Kawthar reflecting pool / Hawz water for spatial water murmur audio
  const distToChannel =
    camPos.z > 56.0 && camPos.z < 158.0
      ? Math.max(0, Math.abs(camPos.x) - 3.5)
      : Math.hypot(camPos.x, camPos.z - HAWZ_CENTER_Z);
  const poolProximity =
    camPos.y < 5.5 ? THREE.MathUtils.clamp(1.0 - distToChannel / 24.0, 0, 1) : 0;

  return { interiorFactor, nearChamber, poolProximity };
}

let adaptedExposure = atmosphere.state.exposure;
let lastInteriorFactor = 0;

function updatePortalAndAdaptation(dt: number, snapExposure = false): void {
  const { interiorFactor, nearChamber, poolProximity } = computeInteriorPresence(stage.camera.position);
  lastInteriorFactor = interiorFactor;

  interior.setInteriorVisibility(interiorFactor, nearChamber, atmosphere.state);

  // Clean 1-shadow-caster handoff + portal culling so draw calls stay strictly < 100 indoors & outdoors!
  const fullyInside = interiorFactor > 0.72;
  atmosphere.sunLight.castShadow = !fullyInside;
  // Block unshadowed exterior sun from leaking through solid marble walls into the reverent tomb chamber!
  atmosphere.sunLight.intensity = atmosphere.state.sunIntensity * (1.0 - interiorFactor * 0.96);
  gardens.group.visible = !fullyInside;
  pool.mesh.visible = !fullyInside;

  // Dim exterior hemisphere & environment fill smoothly as you step inside the reverent marble dome
  atmosphere.hemiLight.intensity = atmosphere.state.hemiIntensity * (1.0 - interiorFactor * 0.90);
  stage.scene.environmentIntensity = atmosphere.state.envIntensity * (1.0 - interiorFactor * 0.84);

  // Smooth human-eye exterior-to-interior exposure adaptation (reverent contrast, zero highlight clipping!)
  const targetExposure = THREE.MathUtils.lerp(
    atmosphere.state.exposure,
    1.16,
    interiorFactor,
  );
  if (snapExposure) {
    adaptedExposure = targetExposure;
  } else {
    adaptedExposure += (targetExposure - adaptedExposure) * (1.0 - Math.exp(-dt * 2.2));
  }
  stage.renderer.toneMappingExposure = adaptedExposure;

  audio.updateSpatial(
    {
      interiorFactor,
      poolProximity,
      walkSpeed: controller.getWalkSpeed(),
    },
    dt,
  );
}

// Initial synchronous portal + exposure setup (instant snap on startup so ?cam=interior or ?demo&demoU captures adapted state!)
if (demoParam) {
  controller.update(0.001, 0);
}
updatePortalAndAdaptation(0.016, true);

function countVisibleSceneMeshes(): number {
  let count = 0;
  stage.scene.traverse((o) => {
    if (!o.visible) return;
    // Check ancestor visibility too so culled groups aren't counted
    let cur: THREE.Object3D | null = o.parent;
    while (cur) {
      if (!cur.visible) return;
      cur = cur.parent;
    }
    if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) count++;
  });
  return count;
}

window.__TAJ_DEBUG__ = {
  getMetrics: () => ({
    gpu: gpuString,
    sceneCalls: countVisibleSceneMeshes(),
    totalCalls: stage.stats.drawCalls,
    triangles: stage.stats.triangles,
    fps: stage.stats.avgFps,
    frameMs: stage.stats.rafFrameMs,
    quality: qualityTier,
    timeOfDay: atmosphere.state.t,
    interiorFactor: lastInteriorFactor,
    exposure: stage.renderer.toneMappingExposure,
    reflectionRendered: pool.hasRenderedReflection(),
  }),
  setTimeOfDay: (t: number) => {
    atmosphere.setTimeOfDay(t, { immediateIbl: true });
    pool.syncAtmosphere(atmosphere.state);
    audio.setTimeOfDay(t);
    hud.syncTimeOfDay(atmosphere.state.t, atmosphere.state.phaseLabel);
    updatePortalAndAdaptation(0.016, true);
  },
  setPreset: (id: CameraPresetId) => {
    controller.applyPreset(id, true);
    updatePortalAndAdaptation(0.016, true);
  },
  setQuality: (q: number) => {
    applyQualityTier(q);
  },
};

let showcaseController: TajShowcaseController | null = null;
if (showcaseParam) {
  showcaseController = createShowcaseLoopController({
    stage,
    atmosphere,
    interior,
    gardens,
    pool,
    opticalPass,
    gtaoPass,
    container,
  });
  window.__TAJ_SHOWCASE__ = {
    duration: showcaseController.duration,
    fps: showcaseController.fps,
    setTime: (sec: number) => showcaseController!.setTime(sec),
  };

  if (showcasePlayParam) {
    const startMs = performance.now();
    stage.setRenderOverride(() => {
      const sec = ((performance.now() - startMs) * 0.001) % showcaseController!.duration;
      showcaseController!.setTime(sec);
    });
    stage.start();
    window.__WORLD_READY__ = true;
  } else {
    showcaseController.setTime(0);
    showcaseController.setTime(0);
    window.__WORLD_READY__ = true;
  }
} else {
  stage.onTick((dt, elapsed) => {
    controller.update(dt, elapsed);
    atmosphere.update(dt, elapsed);
    updatePortalAndAdaptation(dt, false);
    interior.update(dt, elapsed);
    gardens.update(dt, elapsed);
    pool.update(dt, elapsed);
    opticalPass.uniforms.uTime.value = elapsed;

    renderedFrames++;
    if (!window.__WORLD_READY__ && renderedFrames >= 3 && stage.scene.environment !== null) {
      const needsPool = camParam !== 'closeup' && camParam !== 'interior' && camParam !== 'detail';
      if (!needsPool || pool.hasRenderedReflection() || renderedFrames >= 8) {
        window.__WORLD_READY__ = true;
        if (debugParam) {
          console.log('[TajMahal Debug]', window.__TAJ_DEBUG__?.getMetrics());
        }
      }
    }

    if (debugParam && elapsed - lastDebugLogTime >= 0.5) {
      lastDebugLogTime = elapsed;
      const m = window.__TAJ_DEBUG__!.getMetrics();
      hud.updateDebug(m);
    }
  });

  stage.start();
}

window.addEventListener('beforeunload', () => {
  showcaseController?.dispose();
  hud.dispose();
  audio.dispose();
  controller.dispose();
  lens.dispose();
  pool.dispose();
  interior.dispose();
  gardens.dispose();
  monument.dispose();
  materials.dispose();
  pbrPack.dispose();
  atmosphere.dispose();
  opticalPass.dispose();
  stage.dispose();
});
}

void boot();
