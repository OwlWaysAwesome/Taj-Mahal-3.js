import * as THREE from 'three';
import { PLINTH_HEIGHT, PLINTH_WIDTH, MAUSOLEUM_HALF } from '../world/TajMonument';
import { GREAT_GATE_Z, HAWZ_CENTER_Z, HAWZ_HALF, HAWZ_TOP_Y, WALKWAY_Y } from '../world/CharbaghGardens';

export type ExplorerMode = 'walk' | 'drone' | 'demo';
export type CameraPresetId = 'wide' | 'hero' | 'closeup' | 'seam' | 'interior' | 'detail';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  lookAt: [number, number, number];
  fov: number;
}

export const CAMERA_PRESETS: Record<CameraPresetId, CameraPreset> = {
  wide: {
    id: 'wide',
    label: 'Gate',
    position: [0, 2.2, 169.6],
    lookAt: [0, 21.0, 0],
    fov: 45,
  },
  hero: {
    id: 'hero',
    label: 'Hero',
    position: [-3.65, 2.08, 130.5],
    lookAt: [0.2, 18.8, 0.0],
    fov: 47,
  },
  closeup: {
    id: 'closeup',
    label: 'Arch',
    position: [-26.5, 21.0, 62.5],
    lookAt: [0.5, 30.5, 6.0],
    fov: 41,
  },
  seam: {
    id: 'seam',
    label: 'Seam',
    position: [5.05, 1.18, 72.0],
    lookAt: [-0.45, 1.35, 53.0],
    fov: 38,
  },
  interior: {
    id: 'interior',
    label: 'Chamber',
    position: [1.45, 8.75, 7.25],
    lookAt: [-0.75, 8.95, -0.55],
    fov: 55,
  },
  detail: {
    id: 'detail',
    label: 'Detail',
    position: [-14.2, 23.4, 41.8],
    lookAt: [-7.4, 25.8, 29.0],
    fov: 38,
  },
};

export interface ExplorerControllerHandle {
  getMode(): ExplorerMode;
  setMode(mode: ExplorerMode): void;
  getWalkSpeed(): number;
  applyPreset(id: CameraPresetId, instant?: boolean): void;
  setDemoTimeCallback(fn: (t: number) => void): void;
  onModeChange(fn: (mode: ExplorerMode) => void): () => void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

const EYE_HEIGHT = 1.72;
const PLINTH_HALF = PLINTH_WIDTH * 0.5; // 47.5m

/**
 * Analytical walkable surface elevation at world (x, z) for smooth first-person exploration
 * over Great Gate floor, garden walkways, marble pool rims, raised Hawz terrace,
 * south ceremonial plinth stairs, and upper 95m x 95m marble terrace.
 */
function sampleWalkableHeight(x: number, z: number, currentFloorY: number): number {
  const ax = Math.abs(x);

  // 1) Upper Marble Plinth Terrace (95m x 95m, y = 6.70m)
  if (ax <= PLINTH_HALF - 0.6 && Math.abs(z) <= PLINTH_HALF - 0.6) {
    if (currentFloorY >= 3.0) return PLINTH_HEIGHT;
  }

  // 2) Ceremonial South Stairway ascending from z = 59.4m (y = 0.14m) to z = 47.5m (y = 6.70m)
  if (ax <= 5.4 && z >= PLINTH_HALF - 0.8 && z <= 59.8) {
    const stairT = THREE.MathUtils.clamp((59.2 - z) / (59.2 - PLINTH_HALF), 0, 1);
    return THREE.MathUtils.lerp(WALKWAY_Y, PLINTH_HEIGHT, stairT);
  }

  // 3) Elevated White Marble Lotus Tank (Hawz) platform around z = 106m
  const dzHawz = Math.abs(z - HAWZ_CENTER_Z);
  if (ax <= HAWZ_HALF + 0.1 && dzHawz <= HAWZ_HALF + 0.1) {
    return HAWZ_TOP_Y;
  }
  // Hawz stepping curbs transition
  if (ax <= HAWZ_HALF + 1.2 && dzHawz <= HAWZ_HALF + 1.2) {
    const stepT = THREE.MathUtils.clamp(
      1.0 - Math.max(ax - HAWZ_HALF, dzHawz - HAWZ_HALF) / 1.2,
      0,
      1,
    );
    return THREE.MathUtils.lerp(WALKWAY_Y, HAWZ_TOP_Y, stepT);
  }

  // 4) Great Gate (Darwaza-i-Rauza) shadowed vaulted chamber floor & north threshold steps
  if (ax <= 7.0 && z >= GREAT_GATE_Z - 11.2 && z <= GREAT_GATE_Z + 12.0) {
    const gateT = THREE.MathUtils.clamp((z - (GREAT_GATE_Z - 11.2)) / 3.2, 0, 1);
    return THREE.MathUtils.lerp(WALKWAY_Y, 0.36, gateT);
  }

  // 5) Marble pool curbs along North & South channels
  if (ax >= 2.85 && ax <= 3.78 && z >= 59.5 && z <= 153.8) {
    return 0.28;
  }

  // 6) Red sandstone garden walkways & plinth apron plaza
  if (
    (ax <= 8.8 && z >= 47.5 && z <= 157.5) ||
    (dzHawz <= 7.8 && ax <= 72.0) ||
    (z >= 47.5 && z <= 60.5 && ax <= 130.0)
  ) {
    return WALKWAY_Y;
  }

  // 7) Sunken Charbagh grass parterres
  return 0.0;
}

/**
 * Resolves horizontal solid-body obstacles in First-Person Walk mode:
 * keeps walker out of reflecting pool water basins, solid mausoleum octagon walls,
 * corner minarets, plinth vertical side walls (except south stairs), and Great Gate side piers.
 */
function resolveWalkCollision(
  pos: THREE.Vector3,
  prevX: number,
  prevZ: number,
  currentFloorY: number,
): void {
  const pad = 0.65;

  // World garden outer bounds
  pos.x = THREE.MathUtils.clamp(pos.x, -144, 144);
  pos.z = THREE.MathUtils.clamp(pos.z, -46.2, 178.5);

  // If currently on the upper terrace (y > 4m)
  if (currentFloorY > 4.0) {
    // Keep inside marble terrace parapet railing except at the South stairway exit (|x| < 5.1, z > 46)
    pos.x = THREE.MathUtils.clamp(pos.x, -(PLINTH_HALF - 1.15), PLINTH_HALF - 1.15);
    if (pos.z < -(PLINTH_HALF - 1.15)) pos.z = -(PLINTH_HALF - 1.15);
    if (pos.z > PLINTH_HALF - 1.15 && Math.abs(pos.x) > 5.0) {
      pos.z = PLINTH_HALF - 1.15;
    }

    // Walkable South Pishtaq alcove -> vaulted entrance corridor -> Hasht-Bihisht Octagonal Chamber!
    const mHalf = MAUSOLEUM_HALF + 0.9; // 29.4m
    const inInnerChamber = Math.hypot(pos.x, pos.z) < 10.6;
    const inSouthCorridor = Math.abs(pos.x) < 2.25 && pos.z >= 9.6 && pos.z <= 24.4;
    const inSouthAlcove = Math.abs(pos.x) < 6.4 && pos.z > 23.4 && pos.z <= mHalf + 0.4;

    if (inInnerChamber) {
      // Keep inside octagonal chamber inner walls (apothem 10.65m minus 0.65m clearance)
      const rChamber = Math.hypot(pos.x, pos.z);
      if (rChamber > 9.95 && !(pos.z > 9.2 && Math.abs(pos.x) < 1.85)) {
        const s = 9.95 / rChamber;
        pos.x *= s;
        pos.z *= s;
      }

      // Octagonal Jali Screen ring collision (radius ~4.65m, open ceremonial entry on South |x| < 0.72, z > 3.5)
      const rJali = Math.hypot(pos.x, pos.z);
      const prevRJali = Math.hypot(prevX, prevZ);
      const inSouthJaliGate = pos.z > 3.2 && Math.abs(pos.x) < 0.72;
      if (!inSouthJaliGate && rJali > 3.85 && rJali < 5.05) {
        const pushR = prevRJali >= 4.45 ? 5.05 : 3.85;
        const s = pushR / Math.max(rJali, 0.001);
        pos.x *= s;
        pos.z *= s;
      }

      // Keep outside Mumtaz Mahal & Shah Jahan asymmetric cenotaph plinths (x in [-3.1, +1.15], z in [-1.95, +1.95])
      if (pos.x > -3.1 && pos.x < 1.15 && Math.abs(pos.z) < 1.95) {
        const dLeft = Math.abs(pos.x - -3.1);
        const dRight = Math.abs(1.15 - pos.x);
        const dFront = Math.abs(1.95 - pos.z);
        const dBack = Math.abs(pos.z - -1.95);
        const m = Math.min(dLeft, dRight, dFront, dBack);
        if (m === dLeft) pos.x = -3.1;
        else if (m === dRight) pos.x = 1.15;
        else if (m === dFront) pos.z = 1.95;
        else pos.z = -1.95;
      }
    } else if (inSouthCorridor) {
      // Constrain gently inside the 4.4m wide carved marble passage corridor
      pos.x = THREE.MathUtils.clamp(pos.x, -1.72, 1.72);
    } else if (inSouthAlcove) {
      // Inside South Pishtaq archway leading cleanly to the corridor doorway
      pos.x = THREE.MathUtils.clamp(pos.x, -6.1, 6.1);
      if (pos.z < 23.95 && Math.abs(pos.x) > 1.75) {
        pos.z = 23.95;
      }
    } else if (Math.abs(pos.x) < mHalf && Math.abs(pos.z) < mHalf) {
      // Solid exterior mausoleum walls on East, West, North, and flanking South bays
      const dx = mHalf - Math.abs(pos.x);
      const dz = mHalf - Math.abs(pos.z);
      if (dx < dz) {
        pos.x = Math.sign(pos.x || prevX || 1) * mHalf;
      } else {
        pos.z = Math.sign(pos.z || prevZ || 1) * mHalf;
      }
    }

    // Keep outside the 4 corner minaret octagonal bases (±41.8, ±41.8, r = 3.9m)
    const mCorners = [
      [-41.8, -41.8],
      [41.8, -41.8],
      [-41.8, 41.8],
      [41.8, 41.8],
    ];
    for (const [mx, mz] of mCorners) {
      const rx = pos.x - mx;
      const rz = pos.z - mz;
      const d = Math.hypot(rx, rz);
      if (d < 4.15) {
        const inv = 4.15 / Math.max(d, 0.001);
        pos.x = mx + rx * inv;
        pos.z = mz + rz * inv;
      }
    }
    return;
  }

  // On garden level: prevent walking through vertical plinth skirt walls except up south stairway
  if (Math.abs(pos.x) < PLINTH_HALF + pad && Math.abs(pos.z) < PLINTH_HALF + pad) {
    if (!(pos.z > PLINTH_HALF - 1.2 && Math.abs(pos.x) <= 5.2)) {
      const dx = PLINTH_HALF + pad - Math.abs(pos.x);
      const dz = PLINTH_HALF + pad - Math.abs(pos.z);
      if (dx < dz) pos.x = Math.sign(pos.x || prevX || 1) * (PLINTH_HALF + pad);
      else pos.z = Math.sign(pos.z || prevZ || 1) * (PLINTH_HALF + pad);
    }
  }

  // Prevent wading into deep water inside North/South channels or Hawz basin
  const inNorthWater = Math.abs(pos.x) < 2.95 + 0.15 && pos.z > 60.2 && pos.z < 97.6;
  const inSouthWater = Math.abs(pos.x) < 2.95 + 0.15 && pos.z > 114.4 && pos.z < 153.2;
  if (inNorthWater || inSouthWater) {
    pos.x = Math.sign(prevX || pos.x || 1) * 3.18;
  }

  const inHawzWater = Math.abs(pos.x) < 5.45 && Math.abs(pos.z - HAWZ_CENTER_Z) < 5.45;
  if (inHawzWater) {
    const dx = 5.55 - Math.abs(pos.x);
    const dz = 5.55 - Math.abs(pos.z - HAWZ_CENTER_Z);
    if (dx < dz) pos.x = Math.sign(pos.x || prevX || 1) * 5.55;
    else pos.z = HAWZ_CENTER_Z + Math.sign(pos.z - HAWZ_CENTER_Z || 1) * 5.55;
  }

  // Prevent walking through Great Gate side piers (keep passage x in [-5.1, +5.1] clear!)
  if (pos.z > GREAT_GATE_Z - 8.4 && pos.z < GREAT_GATE_Z + 8.4 && Math.abs(pos.x) > 5.05) {
    if (Math.abs(prevX) <= 5.1) {
      pos.x = Math.sign(pos.x) * 5.05;
    } else if (prevZ <= GREAT_GATE_Z - 8.4) {
      pos.z = GREAT_GATE_Z - 8.4;
    } else if (prevZ >= GREAT_GATE_Z + 8.4) {
      pos.z = GREAT_GATE_Z + 8.4;
    }
  }
}

export function createExplorerController(
  camera: THREE.PerspectiveCamera,
  domElement: HTMLElement,
  opts: {
    initialMode?: ExplorerMode;
    initialPreset?: CameraPresetId | null;
    initialDemoU?: number;
  } = {},
): ExplorerControllerHandle {
  let mode: ExplorerMode = opts.initialMode ?? 'walk';
  const modeListeners = new Set<(m: ExplorerMode) => void>();
  let onDemoTime: ((t: number) => void) | null = null;

  // Weighted-inertia Euler look state
  let yaw = 0;
  let pitch = 0.06;
  let targetYaw = 0;
  let targetPitch = 0.06;
  const velocity = new THREE.Vector3();
  let currentFloorY = 0.36;
  let walkBobPhase = 0;
  let droneSpeed = 22.0;

  // Smooth preset transition state
  let transitionActive = false;
  let transitionT = 0;
  const transStartPos = new THREE.Vector3();
  const transEndPos = new THREE.Vector3();
  let transStartYaw = 0;
  let transEndYaw = 0;
  let transStartPitch = 0;
  let transEndPitch = 0;
  let transStartFov = 40;
  let transEndFov = 40;

  // Input states
  const keys = new Set<string>();
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  // Pass 3 Cinematic 18-Second ?demo Showcase Rail:
  // Act 1 (0..4s): Opens framed inside shadowed Agra red sandstone Great Gate at blush-pink Dawn (t=0.05)
  // Act 2 (4..12s): Glides low & weighted over Al-Kawthar fountain reflections & Hawz as sun warms into golden ivory
  // Act 3 (12..18s): Sweeps up marble stairs & through towering South Pishtaq into Hasht-Bihisht chamber as golden Jali lace crawls!
  const demoDuration = 18.0;
  let demoElapsed = (opts.initialDemoU ?? 0) * demoDuration;
  let lastDemoU = -1;
  const demoPosCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0.0, 2.25, 169.8), // 0: Inside shadowed red sandstone Great Gate archway
      new THREE.Vector3(-1.4, 2.05, 148.5), // 1: Emerging over south reflecting channel & fountain arcs
      new THREE.Vector3(-3.5, 2.10, 121.0), // 2: Low skim beside raised marble Hawz tank catching full mirror
      new THREE.Vector3(-2.6, 2.25, 86.0), // 3: Gliding low over north channel reflections & wet marble rims
      new THREE.Vector3(-0.9, 4.75, 55.8), // 4: Rising smoothly up ceremonial south marble stairway
      new THREE.Vector3(0.0, 8.75, 36.5), // 5: Crossing upper marble terrace toward towering South Pishtaq
      new THREE.Vector3(0.0, 8.75, 21.8), // 6: Sweeping through carved-dado South portal threshold (eye adaptation!)
      new THREE.Vector3(0.45, 8.75, 11.4), // 7: Entering the cool 24.5m Hasht-Bihisht octagonal tomb chamber
      new THREE.Vector3(1.65, 8.80, 7.15), // 8: Framing pierced Jali screen, crawling lace shadows, cenotaphs & lamp
    ],
    false,
    'centripetal',
    0.5,
  );

  const demoLookCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0.0, 20.8, 0.0), // 0: Taj Mahal centered through Great Gate portal
      new THREE.Vector3(0.0, 17.5, 0.0), // 1: Full silhouette & reflecting channel
      new THREE.Vector3(0.2, 16.5, 0.0), // 2: Symmetrical mirror reflection across Hawz
      new THREE.Vector3(0.0, 18.2, 4.0), // 3: Rising monument & flanking cypress avenues
      new THREE.Vector3(0.0, 16.8, 12.0), // 4: Pishtaq arch & calligraphy looming ahead
      new THREE.Vector3(0.0, 11.2, 4.0), // 5: Sightline into shadowed south entrance corridor
      new THREE.Vector3(0.0, 9.5, 0.0), // 6: Focusing into reverent inner sanctum
      new THREE.Vector3(-0.55, 9.2, -0.4), // 7: Glowing 2400K bronze lamp & pierced Jali screen
      new THREE.Vector3(-0.85, 8.95, -0.55), // 8: Asymmetric cenotaphs & crawling golden Jali lace shadows
    ],
    false,
    'centripetal',
    0.5,
  );

  const tmpDir = new THREE.Vector3();
  const tmpForward = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function computeYawPitchFromLook(from: THREE.Vector3, target: THREE.Vector3): [number, number] {
    tmpDir.subVectors(target, from).normalize();
    const y = Math.atan2(-tmpDir.x, -tmpDir.z);
    const p = Math.asin(THREE.MathUtils.clamp(tmpDir.y, -0.99, 0.99));
    return [y, p];
  }

  function applyPoseDirect(pos: [number, number, number], lookAt: [number, number, number], fov: number): void {
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    const [y, p] = computeYawPitchFromLook(camera.position, tmpLook.set(lookAt[0], lookAt[1], lookAt[2]));
    yaw = targetYaw = y;
    pitch = targetPitch = p;
    euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
    currentFloorY = sampleWalkableHeight(pos[0], pos[2], pos[1] - EYE_HEIGHT);
    velocity.set(0, 0, 0);
  }

  function setMode(next: ExplorerMode): void {
    if (mode === next) return;
    mode = next;
    transitionActive = false;
    velocity.set(0, 0, 0);
    if (mode === 'walk') {
      currentFloorY = sampleWalkableHeight(camera.position.x, camera.position.z, camera.position.y - EYE_HEIGHT);
      if (camera.position.y > currentFloorY + 6.0) {
        // Gently bring drone explorer back to south walkway if they dropped from high sky
        camera.position.set(0, WALKWAY_Y + EYE_HEIGHT, 92.0);
        currentFloorY = WALKWAY_Y;
      }
    } else if (mode === 'demo') {
      demoElapsed = 0;
      lastDemoU = -1;
    }
    for (const fn of modeListeners) fn(mode);
  }

  function applyPreset(id: CameraPresetId, instant = false): void {
    const preset = CAMERA_PRESETS[id];
    if (!preset) return;
    if (mode === 'demo') {
      mode = 'drone';
      for (const fn of modeListeners) fn(mode);
    }
    if (instant) {
      transitionActive = false;
      applyPoseDirect(preset.position, preset.lookAt, preset.fov);
      // Elevated exterior shots (closeup, detail) switch to drone; walkable chamber (y~8.8) stays walkable!
      const isElevatedExterior = preset.position[1] > 11.0;
      if (isElevatedExterior && mode === 'walk') {
        mode = 'drone';
        for (const fn of modeListeners) fn(mode);
      }
      return;
    }
    const isElevatedExterior = preset.position[1] > 11.0;
    if (isElevatedExterior && mode === 'walk') {
      mode = 'drone';
      for (const fn of modeListeners) fn(mode);
    }
    transStartPos.copy(camera.position);
    transEndPos.set(preset.position[0], preset.position[1], preset.position[2]);
    const [ey, ep] = computeYawPitchFromLook(transEndPos, tmpLook.set(...preset.lookAt));
    transStartYaw = yaw;
    // Shortest angular path for yaw
    let dy = ey - transStartYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    transEndYaw = transStartYaw + dy;
    transStartPitch = pitch;
    transEndPitch = ep;
    transStartFov = camera.fov;
    transEndFov = preset.fov;
    transitionT = 0;
    transitionActive = true;
    velocity.set(0, 0, 0);
  }

  // Event listeners
  function onKeyDown(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;
    keys.add(code);

    if (code === 'KeyF') {
      e.preventDefault();
      setMode(mode === 'drone' ? 'walk' : 'drone');
    } else if (code === 'Digit1') {
      applyPreset('wide', false);
    } else if (code === 'Digit2') {
      applyPreset('hero', false);
    } else if (code === 'Digit3') {
      applyPreset('closeup', false);
    } else if (code === 'Digit4') {
      applyPreset('seam', false);
    } else if (code === 'Digit5') {
      applyPreset('interior', false);
    } else if (code === 'Digit6') {
      applyPreset('detail', false);
    }
  }

  function onKeyUp(e: KeyboardEvent): void {
    keys.delete(e.code);
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    transitionActive = false;
    if (mode === 'demo') setMode('drone');
  }

  function onPointerMove(e: PointerEvent): void {
    if (document.pointerLockElement === domElement) {
      targetYaw -= e.movementX * 0.0022;
      targetPitch = THREE.MathUtils.clamp(targetPitch - e.movementY * 0.0022, -1.42, 1.42);
      transitionActive = false;
      if (mode === 'demo') setMode('drone');
      return;
    }
    if (!isDragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    targetYaw -= dx * 0.0032;
    targetPitch = THREE.MathUtils.clamp(targetPitch - dy * 0.0032, -1.42, 1.42);
  }

  function onPointerUp(): void {
    isDragging = false;
  }

  function onWheel(e: WheelEvent): void {
    if (mode === 'drone') {
      droneSpeed = THREE.MathUtils.clamp(droneSpeed * (e.deltaY > 0 ? 0.88 : 1.14), 5.0, 95.0);
    }
  }

  function onBlur(): void {
    keys.clear();
    isDragging = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: true });

  // Initial pose: start inside the shadowed Great Gate archway framing the Taj Mahal!
  const initPreset = opts.initialPreset ?? 'wide';
  applyPreset(initPreset, true);
  if (opts.initialMode === 'demo') {
    mode = 'demo';
  }

  function update(dt: number, _elapsed: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.08);

    // 1) Pass 3 Cinematic 18-Second ?demo Showcase Rail
    if (mode === 'demo') {
      demoElapsed = (demoElapsed + safeDt) % demoDuration;
      const u = demoElapsed / demoDuration;
      // Weighted S-curve easing along the 3-act rail for silky camera momentum
      const easedU = THREE.MathUtils.clamp(u - 0.025 * Math.sin(u * Math.PI * 2), 0, 1);
      const pos = demoPosCurve.getPointAt(easedU);
      const look = demoLookCurve.getPointAt(easedU);

      // Snap cleanly on initial frame or loop restart so the camera never streaks backwards through walls!
      const wrapped = lastDemoU < 0 || u < lastDemoU;
      lastDemoU = u;
      if (wrapped) {
        camera.position.copy(pos);
      } else {
        camera.position.lerp(pos, 1 - Math.exp(-safeDt * 6.5));
      }

      // Smooth cinematic FOV shift: 45° monumental exterior -> 54° reverent octagonal chamber interior
      const interiorFovBlend = THREE.MathUtils.smoothstep(easedU, 0.65, 0.88);
      const desiredFov = THREE.MathUtils.lerp(45.0, 54.0, interiorFovBlend);
      if (Math.abs(camera.fov - desiredFov) > 0.05) {
        camera.fov = desiredFov;
        camera.updateProjectionMatrix();
      }

      camera.lookAt(look);
      const [y, p] = computeYawPitchFromLook(camera.position, look);
      yaw = targetYaw = y;
      pitch = targetPitch = p;

      // Coupled Time-of-Day storytelling:
      // Act 1 (0..0.18): Blush-pink Agra dawn (0.04 -> 0.08)
      // Act 2 (0.18..0.68): Dawn pink warming into sunlit golden ivory (0.08 -> 0.68)
      // Act 3 (0.68..1.00): Prime Golden Hour sweep inside chamber so Jali lace shadows crawl across the floor (0.68 -> 0.77)
      if (onDemoTime) {
        let tod: number;
        if (u < 0.18) {
          tod = THREE.MathUtils.lerp(0.04, 0.08, u / 0.18);
        } else if (u < 0.68) {
          tod = THREE.MathUtils.lerp(0.08, 0.68, (u - 0.18) / 0.50);
        } else {
          tod = THREE.MathUtils.lerp(0.68, 0.77, (u - 0.68) / 0.32);
        }
        onDemoTime(tod);
      }
      return;
    }

    // 2) Smooth preset transition glide
    if (transitionActive) {
      transitionT = Math.min(1, transitionT + safeDt * 1.15);
      const ease = transitionT * transitionT * (3 - 2 * transitionT);
      camera.position.lerpVectors(transStartPos, transEndPos, ease);
      yaw = targetYaw = THREE.MathUtils.lerp(transStartYaw, transEndYaw, ease);
      pitch = targetPitch = THREE.MathUtils.lerp(transStartPitch, transEndPitch, ease);
      camera.fov = THREE.MathUtils.lerp(transStartFov, transEndFov, ease);
      camera.updateProjectionMatrix();
      euler.set(pitch, yaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(euler);
      if (transitionT >= 1) {
        transitionActive = false;
        currentFloorY = sampleWalkableHeight(camera.position.x, camera.position.z, camera.position.y - EYE_HEIGHT);
      }
      return;
    }

    // 3) Weighted look inertia
    const lookSmooth = 1 - Math.exp(-safeDt * 13.0);
    yaw += (targetYaw - yaw) * lookSmooth;
    pitch += (targetPitch - pitch) * lookSmooth;
    euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);

    // 4) Movement input vector
    const fwdInput =
      (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
      (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const rightInput =
      (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const upInput =
      (keys.has('KeyE') || keys.has('Space') ? 1 : 0) -
      (keys.has('KeyQ') || keys.has('ControlLeft') ? 1 : 0);

    if (mode === 'walk') {
      const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1.85 : 1.0;
      const walkSpeed = 6.2 * sprint;

      tmpForward.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
      tmpRight.set(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();

      const desiredVelX = (tmpForward.x * fwdInput + tmpRight.x * rightInput) * walkSpeed;
      const desiredVelZ = (tmpForward.z * fwdInput + tmpRight.z * rightInput) * walkSpeed;
      const len = Math.hypot(desiredVelX, desiredVelZ);
      const cap = len > walkSpeed ? walkSpeed / len : 1.0;

      const accel = 1 - Math.exp(-safeDt * 9.5);
      velocity.x += (desiredVelX * cap - velocity.x) * accel;
      velocity.z += (desiredVelZ * cap - velocity.z) * accel;

      const prevX = camera.position.x;
      const prevZ = camera.position.z;
      camera.position.x += velocity.x * safeDt;
      camera.position.z += velocity.z * safeDt;

      resolveWalkCollision(camera.position, prevX, prevZ, currentFloorY);

      const targetFloorY = sampleWalkableHeight(camera.position.x, camera.position.z, currentFloorY);
      currentFloorY += (targetFloorY - currentFloorY) * (1 - Math.exp(-safeDt * 12.0));

      const horizSpeed = Math.hypot(velocity.x, velocity.z);
      if (horizSpeed > 0.35) {
        walkBobPhase += safeDt * Math.min(horizSpeed * 1.45, 9.5);
      }
      const bob = horizSpeed > 0.35 ? Math.sin(walkBobPhase) * 0.028 * Math.min(horizSpeed / 5, 1) : 0;
      camera.position.y = currentFloorY + EYE_HEIGHT + bob;
    } else {
      // Free-Fly Drone Mode (6-DOF weighted inertia)
      const boost = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 2.2 : 1.0;
      const spd = droneSpeed * boost;

      tmpForward.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
      tmpRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();

      const desiredX = (tmpForward.x * fwdInput + tmpRight.x * rightInput) * spd;
      const desiredY = (tmpForward.y * fwdInput + upInput) * spd;
      const desiredZ = (tmpForward.z * fwdInput + tmpRight.z * rightInput) * spd;

      const damping = 1 - Math.exp(-safeDt * 6.5);
      velocity.x += (desiredX - velocity.x) * damping;
      velocity.y += (desiredY - velocity.y) * damping;
      velocity.z += (desiredZ - velocity.z) * damping;

      camera.position.addScaledVector(velocity, safeDt);
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, -260, 260);
      camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.85, 165);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, -210, 250);
    }
  }

  return {
    getMode: () => mode,
    setMode,
    getWalkSpeed: () => (mode === 'walk' ? Math.hypot(velocity.x, velocity.z) : 0),
    applyPreset,
    setDemoTimeCallback(fn) {
      onDemoTime = fn;
    },
    onModeChange(fn) {
      modeListeners.add(fn);
      return () => modeListeners.delete(fn);
    },
    update,
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      domElement.removeEventListener('wheel', onWheel);
    },
  };
}
