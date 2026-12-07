import * as THREE from 'three';
import './styles.css';
import { AtmosphereSystem } from './atmosphere';
import { AgraSoundscape } from './audio';
import { QUALITY_CONFIGS, QualityTier, WORLD, parseLaunchOptions } from './config';
import { ExplorationController } from './controls';
import { buildGardensAndGate } from './geometry/gardensAndGate';
import { buildInteriorChamber } from './geometry/interiorChamber';
import { buildTajMahal } from './geometry/tajMahal';
import { MinimalHud } from './hud';
import { createTajMaterials } from './materials';
import { PhotographicPostStack } from './postprocessing';
import { PlanarReflectionPool } from './water';

declare global {
  interface Window {
    __WORLD_READY__?: boolean;
    __WORLD_METRICS__?: {
      gpu: string;
      calls: number;
      triangles: number;
      frameMs: number;
      quality: QualityTier;
      timeOfDay: number;
      interiorBlend: number;
    };
    __CINEMA_DIRECTOR__?: {
      renderFrame: (params: {
        px: number;
        py: number;
        pz: number;
        tx: number;
        ty: number;
        tz: number;
        fov: number;
        timeOfDay: number;
        elapsedSec: number;
        fade?: number;
        exposureScale?: number;
      }) => { calls: number; triangles: number; interiorBlend: number };
      captureFrameDataUrl: (
        params: {
          px: number;
          py: number;
          pz: number;
          tx: number;
          ty: number;
          tz: number;
          fov: number;
          timeOfDay: number;
          elapsedSec: number;
          fade?: number;
          exposureScale?: number;
        },
        mimeType?: 'image/jpeg' | 'image/png',
        quality?: number
      ) => string;
    };
  }
}

function getGpuRendererString(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  if (dbg) {
    return String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
  }
  return String(gl.getParameter(gl.RENDERER));
}

function bootstrap(): void {
  window.__WORLD_READY__ = false;

  const opts = parseLaunchOptions();
  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: opts.cinema,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  let currentQuality: QualityTier = opts.quality;
  let currentTimeOfDay = opts.timeOfDay;
  const gpuString = getGpuRendererString(renderer.getContext());

  const applyRendererSize = () => {
    const qCfg = QUALITY_CONFIGS[currentQuality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qCfg.dprMax));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
  applyRendererSize();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.18, 1600);

  // 1. Coupled Single-Scattering Sky LUT + Time-of-Day Atmosphere + Live PMREM
  const atmosphere = new AtmosphereSystem(
    renderer,
    scene,
    QUALITY_CONFIGS[currentQuality].shadowMapSize,
    WORLD.WATER_LEVEL
  );

  // 2. Living Makrana Marble, Agra Sandstone, Procedural Pietra Dura, Calligraphy, Foliage Cards & Jali Materials
  const materials = createTajMaterials(atmosphere.uniforms);

  // 3. Shahjahani Taj Mahal Monument
  const tajMahal = buildTajMahal(materials);
  scene.add(tajMahal);

  // 4. Explorable Hasht-Bihisht Interior Octagonal Tomb Chamber (portal visibility culled outdoors)
  const interior = buildInteriorChamber(materials, atmosphere.uniforms);
  scene.add(interior.group);

  // 5. Great Gate, Reflecting Pool, Lotus Tank, Cypress Foliage Cards, Mughal Hedges, Birds & Yamuna River
  const gardens = buildGardensAndGate(materials, atmosphere.uniforms);
  scene.add(gardens.group);

  // 6. Real Half-Res Planar Reflection Pool (with automatic camera frustum culling)
  const planarPool = new PlanarReflectionPool(
    atmosphere.uniforms,
    window.innerWidth,
    window.innerHeight,
    QUALITY_CONFIGS[currentQuality].planarScale
  );
  scene.add(planarPool.mesh);

  // 7. Disciplined Photographic Post-Processing Stack (DepthTexture GTAO -> Selective HDR Bloom -> Optical AgX Pass)
  const postStack = new PhotographicPostStack(
    renderer,
    window.innerWidth,
    window.innerHeight,
    currentQuality
  );

  const applyQualityTier = (tier: QualityTier) => {
    currentQuality = tier;
    const cfg = QUALITY_CONFIGS[tier];
    applyRendererSize();
    atmosphere.setShadowMapSize(cfg.shadowMapSize);
    planarPool.resize(window.innerWidth, window.innerHeight, cfg.planarScale);
    postStack.setQuality(tier);
    gardens.dustMotes.visible = cfg.enableMotes;
    gardens.fountainSpray.visible = cfg.enableFountainSpray;
    interior.dustMotes.visible = cfg.enableMotes;
    interior.lightShafts.visible = tier >= 1;
  };
  applyQualityTier(currentQuality);

  // 8. Exploration Controls (Walk + Interior Entry + Drone + 18s Cinematic ?demo Showcase Rail + Presets)
  const controls = new ExplorationController(camera, canvas);
  const soundscape = new AgraSoundscape();

  if (opts.cam) {
    controls.applyPreset(opts.cam, true);
  } else if (opts.demo) {
    controls.startDemo();
  }

  // 9. Minimal Collapsible HUD
  const hud = new MinimalHud(
    hudRoot,
    currentTimeOfDay,
    currentQuality,
    controls.mode,
    opts.debug,
    opts.cam !== null || opts.cinema,
    {
      onTimeChange: (t) => {
        currentTimeOfDay = t;
      },
      onModeToggle: (m) => {
        if (m === 'demo') {
          controls.startDemo();
        } else {
          controls.setMode(m);
        }
      },
      onPresetSelect: (id) => {
        controls.applyPreset(id, false);
      },
      onQualityChange: (q) => {
        applyQualityTier(q);
      },
      onAudioToggle: () => soundscape.toggle(),
    }
  );

  controls.onModeChange = (m) => hud.setMode(m);
  controls.onDemoTimeOfDay = (t) => {
    currentTimeOfDay = t;
    hud.setTime(t);
  };
  controls.onFootstep = () => soundscape.triggerFootstep();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    applyRendererSize();
    planarPool.resize(window.innerWidth, window.innerHeight);
    postStack.resize(window.innerWidth, window.innerHeight);
  });

  // Initial synchronous Sky LUT + PMREM + interior visibility sync
  atmosphere.update(currentTimeOfDay, 0, true, 0);
  const initInteriorBlend = interior.updateVisibility(
    camera.position,
    currentTimeOfDay,
    0,
    atmosphere.uniforms.uSunColor.value
  );
  let adaptedExposure = THREE.MathUtils.lerp(1.02, 1.24, initInteriorBlend);
  renderer.toneMappingExposure = adaptedExposure;
  if (initInteriorBlend > 0.01) {
    atmosphere.update(currentTimeOfDay, 0, false, initInteriorBlend);
  }

  let renderedFrames = 0;
  let lastNow = performance.now();
  let rollingFrameMs = 16.6;
  let elapsedSec = 0;
  let debugLogSent = false;
  let cinemaPaused = false;

  // Deterministic Cinema Director API (active when ?cinema=1) for stutter-free 1080p60 film & 2.5K editorial still capture
  const renderCinemaFrame = (p: {
    px: number;
    py: number;
    pz: number;
    tx: number;
    ty: number;
    tz: number;
    fov: number;
    timeOfDay: number;
    elapsedSec: number;
    fade?: number;
    exposureScale?: number;
  }) => {
    cinemaPaused = true;
    currentTimeOfDay = p.timeOfDay;
    elapsedSec = p.elapsedSec;

    camera.fov = p.fov;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    camera.position.set(p.px, p.py, p.pz);
    camera.lookAt(p.tx, p.ty, p.tz);
    camera.updateMatrixWorld(true);

    gardens.updateLiving(elapsedSec);
    const interiorBlend = interior.updateVisibility(
      camera.position,
      currentTimeOfDay,
      elapsedSec,
      atmosphere.uniforms.uSunColor.value
    );
    adaptedExposure = THREE.MathUtils.lerp(1.02, 1.24, interiorBlend) * (p.exposureScale ?? 1.0);
    renderer.toneMappingExposure = adaptedExposure;

    atmosphere.update(currentTimeOfDay, elapsedSec, false, interiorBlend);

    const skipPlanar = interiorBlend > 0.72;
    planarPool.mesh.visible = !skipPlanar;

    renderer.info.reset();
    if (!skipPlanar) {
      planarPool.renderReflection(renderer, scene, camera);
    }
    postStack.render(scene, camera, adaptedExposure, elapsedSec, 1.0 - (p.fade ?? 0));

    return {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      interiorBlend,
    };
  };

  window.__CINEMA_DIRECTOR__ = {
    renderFrame: renderCinemaFrame,
    captureFrameDataUrl: (p, mimeType = 'image/jpeg', quality = 0.96) => {
      renderCinemaFrame(p);
      // Force full GPU pipeline completion BEFORE reading pixels -> 100% eliminates compositor black-frame glitches!
      renderer.getContext().finish();
      return canvas.toDataURL(mimeType, quality);
    },
  };

  const animate = (now: number) => {
    requestAnimationFrame(animate);
    if (cinemaPaused) return;
    const dt = Math.min((now - lastNow) * 0.001, 0.08);
    const frameMs = Math.max(now - lastNow, 0.1);
    lastNow = now;
    rollingFrameMs = rollingFrameMs * 0.9 + frameMs * 0.1;
    elapsedSec += dt;

    controls.update(dt);
    gardens.updateLiving(elapsedSec);

    // Portal visibility culling & smooth exterior-to-interior exposure adaptation
    const interiorBlend = interior.updateVisibility(
      camera.position,
      currentTimeOfDay,
      elapsedSec,
      atmosphere.uniforms.uSunColor.value
    );
    const targetExposure = THREE.MathUtils.lerp(1.02, 1.24, interiorBlend);
    const adaptRate = renderedFrames < 3 ? 1.0 : 1.0 - Math.exp(-dt * 2.4);
    adaptedExposure = THREE.MathUtils.lerp(adaptedExposure, targetExposure, adaptRate);
    renderer.toneMappingExposure = adaptedExposure;

    atmosphere.update(currentTimeOfDay, elapsedSec, false, interiorBlend);
    soundscape.updateSpatial(camera.position.x, camera.position.z, interiorBlend, currentTimeOfDay);

    // Skip planar water reflection on Frame 0 so WebGL2 hardware shadow depth textures allocate cleanly first,
    // and skip when inside the tomb chamber (plus automatic frustum culling in PlanarReflectionPool).
    const skipPlanar = interiorBlend > 0.72 || renderedFrames === 0;
    planarPool.mesh.visible = interiorBlend <= 0.72;

    renderer.info.reset();
    if (!skipPlanar) {
      planarPool.renderReflection(renderer, scene, camera);
    }
    postStack.render(scene, camera, adaptedExposure, elapsedSec, controls.getDemoFade());

    const calls = renderer.info.render.calls;
    const triangles = renderer.info.render.triangles;

    renderedFrames++;
    const metrics = {
      gpu: gpuString,
      calls,
      triangles,
      frameMs: rollingFrameMs,
      quality: currentQuality,
      timeOfDay: currentTimeOfDay,
      interiorBlend,
    };
    window.__WORLD_METRICS__ = metrics;

    if (opts.debug) {
      hud.updateDebug(metrics);
      if (!debugLogSent && renderedFrames >= 2) {
        debugLogSent = true;
        console.log('[TajMahal Debug]', JSON.stringify(metrics));
      }
    }

    if (!window.__WORLD_READY__ && renderedFrames >= 4) {
      window.__WORLD_READY__ = true;
    }
  };

  requestAnimationFrame(animate);
}

bootstrap();
