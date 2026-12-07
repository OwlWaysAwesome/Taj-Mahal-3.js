import * as THREE from 'three';

export type QualityTier = 0 | 1 | 2 | 3;
export type CamPresetId = 'wide' | 'hero' | 'closeup' | 'dome' | 'elevation' | 'seam' | 'interior' | 'detail';

export interface QualityConfig {
  tier: QualityTier;
  label: string;
  dprMax: number;
  shadowMapSize: number;
  planarScale: number;
  pmremSize: number;
  enableMotes: boolean;
  enableFountainSpray: boolean;
  fogSamples: number;
}

export const QUALITY_CONFIGS: Record<QualityTier, QualityConfig> = {
  0: {
    tier: 0,
    label: 'Low',
    dprMax: 1.0,
    shadowMapSize: 1024,
    planarScale: 0.25,
    pmremSize: 64,
    enableMotes: false,
    enableFountainSpray: false,
    fogSamples: 1,
  },
  1: {
    tier: 1,
    label: 'Med',
    dprMax: 1.25,
    shadowMapSize: 1024,
    planarScale: 0.35,
    pmremSize: 128,
    enableMotes: true,
    enableFountainSpray: false,
    fogSamples: 1,
  },
  2: {
    tier: 2,
    label: 'High',
    dprMax: 1.5,
    shadowMapSize: 2048,
    planarScale: 0.5,
    pmremSize: 128,
    enableMotes: true,
    enableFountainSpray: true,
    fogSamples: 2,
  },
  3: {
    tier: 3,
    label: 'Ultra',
    dprMax: 2.0,
    shadowMapSize: 2048,
    planarScale: 0.5,
    pmremSize: 256,
    enableMotes: true,
    enableFountainSpray: true,
    fogSamples: 2,
  },
};

// Strict real-world meters (1 unit = 1 meter)
export const WORLD = {
  PLINTH_HALF: 47.5, // 95m x 95m
  PLINTH_HEIGHT: 6.7,
  MAUSOLEUM_HALF: 28.5, // 57m x 57m
  MAUSOLEUM_CHAMFER: 6.5,
  MAUSOLEUM_WALL_H: 21.5, // above plinth terrace
  PISHTAQ_H: 33.0, // above plinth terrace
  MINARET_OFFSET: 43.3,
  MINARET_HEIGHT: 41.6,
  MINARET_TILT_DEG: 1.8,
  WATER_LEVEL: 0.28,
  POOL_START_Z: 51.0,
  POOL_END_Z: 155.5,
  POOL_HALF_W: 3.7, // 7.4m wide water channel
  TANK_CENTER_Z: 103.5,
  TANK_PLATFORM_HALF: 8.6, // 17.2m x 17.2m raised marble lotus tank platform
  TANK_PLATFORM_Y: 0.78,
  TANK_WATER_HALF: 5.2, // 10.4m x 10.4m inner tank water
  GREAT_GATE_Z: 168.0,
  YAMUNA_Y: -5.8,
  EYE_HEIGHT: 1.72,
} as const;

export interface CameraPreset {
  id: CamPresetId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

export const CAMERA_PRESETS: Record<CamPresetId, CameraPreset> = {
  // Great Gate frame looking down the reflecting pool toward the Taj Mahal
  wide: {
    id: 'wide',
    label: 'Gate',
    position: new THREE.Vector3(0, 2.5, 177.2),
    target: new THREE.Vector3(0, 23.0, 0),
    fov: 46,
  },
  // Low three-quarter view beside reflecting pool & central marble tank catching full monument + reflection
  hero: {
    id: 'hero',
    label: 'Hero',
    position: new THREE.Vector3(4.8, 1.95, 127.5),
    target: new THREE.Vector3(-0.3, 19.5, 16.0),
    fov: 47,
  },
  // Main pishtaq arch, dome drum, bulbous onion dome, and plinth marble edge
  closeup: {
    id: 'closeup',
    label: 'Pishtaq',
    position: new THREE.Vector3(21.5, 14.5, 66.0),
    target: new THREE.Vector3(0, 35.5, 4.0),
    fov: 48,
  },
  // Tight architectural dome & upper roofline portrait matching image_758d75.jpg directly!
  dome: {
    id: 'dome',
    label: 'Dome',
    position: new THREE.Vector3(0, 39.0, 76.0),
    target: new THREE.Vector3(0, 51.0, 0),
    fov: 37,
  },
  // Straight-on full front elevation matching image_75903b.jpg directly!
  elevation: {
    id: 'elevation',
    label: 'Front',
    position: new THREE.Vector3(0, 26.0, 128.0),
    target: new THREE.Vector3(0, 37.5, 0),
    fov: 34,
  },
  // Waterline meeting wet marble pool rim and open carved plinth stairs
  seam: {
    id: 'seam',
    label: 'Waterline',
    position: new THREE.Vector3(5.3, 1.32, 65.0),
    target: new THREE.Vector3(-0.8, 2.6, 44.5),
    fov: 44,
  },
  // Hasht-Bihisht interior chamber: clean unobstructed view past the South gateway rail showing cenotaphs, jali lace shadows & full bronze lamp
  interior: {
    id: 'interior',
    label: 'Sanctum',
    position: new THREE.Vector3(0.45, 9.48, 4.75),
    target: new THREE.Vector3(-0.65, 10.65, -0.55),
    fov: 62,
  },
  // Tight architectural detail on pietra dura floral dado, Thuluth calligraphy, chevron colonnette & ashlar marble
  detail: {
    id: 'detail',
    label: 'Detail',
    position: new THREE.Vector3(10.8, 10.35, 34.4),
    target: new THREE.Vector3(8.45, 9.95, 29.35),
    fov: 44,
  },
};

export interface LaunchOptions {
  cam: CamPresetId | null;
  quality: QualityTier;
  timeOfDay: number;
  demo: boolean;
  debug: boolean;
  cinema: boolean;
}

export function parseLaunchOptions(): LaunchOptions {
  const params = new URLSearchParams(window.location.search);
  const camParam = params.get('cam');
  const cam: CamPresetId | null =
    camParam === 'wide' ||
    camParam === 'hero' ||
    camParam === 'closeup' ||
    camParam === 'dome' ||
    camParam === 'elevation' ||
    camParam === 'seam' ||
    camParam === 'interior' ||
    camParam === 'detail'
      ? camParam
      : null;

  const qParam = params.get('q');
  let quality: QualityTier = 3;
  if (qParam !== null) {
    const parsed = Number(qParam);
    if (parsed === 0 || parsed === 1 || parsed === 2 || parsed === 3) {
      quality = parsed;
    }
  }

  const tParam = params.get('t');
  // Default 0.14 = iconic Agra blue-pink golden dawn light sculpting the white marble
  let timeOfDay = 0.14;
  if (tParam !== null) {
    const parsed = Number(tParam);
    if (!Number.isNaN(parsed)) {
      timeOfDay = THREE.MathUtils.clamp(parsed, 0, 1);
    }
  }

  const demo = params.has('demo') && params.get('demo') !== '0';
  const debug = params.has('debug') && params.get('debug') !== '0';
  const cinema = params.has('cinema') && params.get('cinema') !== '0';

  return { cam, quality, timeOfDay, demo, debug, cinema };
}
