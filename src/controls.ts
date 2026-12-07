import * as THREE from 'three';
import { CAMERA_PRESETS, CamPresetId, WORLD } from './config';

export type ControlMode = 'walk' | 'drone' | 'demo';

/**
 * Computes the smooth walkable ground/floor elevation at world (x, z)
 * across the Great Gate, Charbagh walkways, raised Hawz marble tank,
 * South Ceremonial Plinth Stairway (y: 0.12 -> 6.70m), and upper marble terrace.
 */
export function getWalkableHeight(x: number, z: number): number {
  const ax = Math.abs(x);
  const PH = WORLD.PLINTH_HALF; // 47.5m

  // 1. Inside the 95m x 95m Main Marble Plinth footprint (and recessed South stairwell)
  if (ax <= PH + 0.2 && z >= -PH - 0.2 && z <= PH + 3.4) {
    // South Ceremonial Stairway (x in [-4.5, +4.5], z from 50.8 ascending to 38.8)
    if (ax <= 4.7 && z >= 38.6 && z <= 51.0) {
      const t = THREE.MathUtils.clamp((50.8 - z) / (50.8 - 38.8), 0, 1);
      return THREE.MathUtils.lerp(0.12, WORLD.PLINTH_HEIGHT, t);
    }
    // Walkable 5-step South mausoleum podium stairs (z = 30.6 -> 28.8) & inner Hasht-Bihisht floor (y = 7.75m)
    const podiumY = WORLD.PLINTH_HEIGHT + 1.05;
    if (ax <= 4.5 && z >= 28.6 && z <= 30.7) {
      const pt = THREE.MathUtils.clamp((30.6 - z) / (30.6 - 28.8), 0, 1);
      return THREE.MathUtils.lerp(WORLD.PLINTH_HEIGHT, podiumY, pt);
    }
    if (ax <= WORLD.MAUSOLEUM_HALF + 0.6 && Math.abs(z) <= WORLD.MAUSOLEUM_HALF + 0.6) {
      return podiumY;
    }
    if (z <= PH + 0.1) {
      return WORLD.PLINTH_HEIGHT;
    }
  }

  // 2. Elevated Square Marble Lotus Tank (Hawz-i-Kawthar) platform around z = 103.5m
  const dzTank = Math.abs(z - WORLD.TANK_CENTER_Z);
  const maxTank = Math.max(ax, dzTank);
  if (maxTank <= WORLD.TANK_PLATFORM_HALF + 1.5) {
    if (maxTank <= WORLD.TANK_PLATFORM_HALF) {
      return WORLD.TANK_PLATFORM_Y;
    }
    const stepT = 1.0 - (maxTank - WORLD.TANK_PLATFORM_HALF) / 1.5;
    return THREE.MathUtils.lerp(0.14, WORLD.TANK_PLATFORM_Y, THREE.MathUtils.clamp(stepT, 0, 1));
  }

  // 3. Great Gate floor platform
  if (ax <= 24.0 && z >= 156.5 && z <= 180.5) {
    return 0.32;
  }

  // 4. Sandstone walkways & forecourt plazas
  if (
    (ax <= 10.4 && z >= 47.5 && z <= 159.0) ||
    (dzTank <= 5.2 && ax <= 112.0) ||
    (z >= 36.5 && z <= 52.5 && ax <= 98.0)
  ) {
    return 0.14;
  }

  // 5. Flanking Mosque / Jawab sandstone terraces
  if (ax >= 72.0 && ax <= 104.0 && Math.abs(z) <= 33.0) {
    return 0.8;
  }

  // 6. Charbagh manicured garden lawns
  return 0.0;
}

/**
 * Resolves simple horizontal walk collisions so the player smoothly glides along
 * pool edges, plinth walls (except the walkable South Stairway), mausoleum walls,
 * minarets, and Great Gate piers instead of clipping through stone or sinking into water.
 */
function resolveWalkCollision(pos: THREE.Vector3, prevPos: THREE.Vector3): void {
  // Clamp to overall Taj complex bounds
  pos.x = THREE.MathUtils.clamp(pos.x, -110, 110);
  pos.z = THREE.MathUtils.clamp(pos.z, -46.2, 186);

  const ax = Math.abs(pos.x);
  const PH = WORLD.PLINTH_HALF;

  // Keep player out of the reflecting pool water channel & central lotus basin
  const inTankZ = Math.abs(pos.z - WORLD.TANK_CENTER_Z) < WORLD.TANK_WATER_HALF + 0.35;
  const inMainChannelZ =
    pos.z > WORLD.POOL_START_Z - 0.3 &&
    pos.z < WORLD.POOL_END_Z + 0.3 &&
    Math.abs(pos.z - WORLD.TANK_CENTER_Z) > WORLD.TANK_PLATFORM_HALF - 0.1;

  if (inTankZ && ax < WORLD.TANK_WATER_HALF + 0.35) {
    // Push out to nearest marble tank apron edge
    const dx = WORLD.TANK_WATER_HALF + 0.42 - ax;
    const dz = WORLD.TANK_WATER_HALF + 0.42 - Math.abs(pos.z - WORLD.TANK_CENTER_Z);
    if (dx < dz) {
      pos.x = Math.sign(pos.x || 1) * (WORLD.TANK_WATER_HALF + 0.42);
    } else {
      pos.z = WORLD.TANK_CENTER_Z + Math.sign(pos.z - WORLD.TANK_CENTER_Z || 1) * (WORLD.TANK_WATER_HALF + 0.42);
    }
  } else if (inMainChannelZ && ax < WORLD.POOL_HALF_W + 0.42) {
    pos.x = Math.sign(pos.x || 1) * (WORLD.POOL_HALF_W + 0.42);
  }

  // Plinth vertical wall collision when player is still down in the garden (not on South stairs)
  const onPlinth = prevPos.y > WORLD.PLINTH_HEIGHT * 0.5;
  if (!onPlinth) {
    const insidePlinthXZ = ax < PH + 0.8 && pos.z > -PH - 0.8 && pos.z < PH + 0.8;
    const inStairMouth = ax < 4.35 && pos.z > 38.4;
    if (insidePlinthXZ && !inStairMouth) {
      pos.x = prevPos.x;
      pos.z = prevPos.z;
    }
  } else {
    // On upper terrace & walkable Hasht-Bihisht interior chamber:
    // Allow seamless entry through the South pishtaq portal (|x| < 1.9, z in [10.4, 30.5]) into the octagonal chamber (r < 10.6m)!
    const radialDist = Math.hypot(pos.x, pos.z);
    const inSouthEntryCorridor = ax < 1.95 && pos.z >= 9.8 && pos.z <= WORLD.MAUSOLEUM_HALF + 1.4;
    const insideChamber = radialDist < 10.65;
    const mausLim = WORLD.MAUSOLEUM_HALF + 0.9;

    if (insideChamber) {
      // Keep player outside the central octagonal pierced marble Jali screen (r = 5.55m)
      if (radialDist < 5.65) {
        const ang = Math.atan2(pos.z, pos.x);
        pos.x = Math.cos(ang) * 5.65;
        pos.z = Math.sin(ang) * 5.65;
      }
      // Keep player cleanly inside octagonal chamber perimeter unless exiting South doorway
      if (radialDist > 10.55 && !(ax < 1.95 && pos.z > 0)) {
        const ang = Math.atan2(pos.z, pos.x);
        pos.x = Math.cos(ang) * 10.55;
        pos.z = Math.sin(ang) * 10.55;
      }
    } else if (inSouthEntryCorridor) {
      pos.x = THREE.MathUtils.clamp(pos.x, -1.85, 1.85);
    } else if (ax < mausLim && Math.abs(pos.z) < mausLim) {
      const dx = mausLim - ax;
      const dz = mausLim - Math.abs(pos.z);
      if (dx < dz) {
        pos.x = Math.sign(pos.x || 1) * mausLim;
      } else {
        pos.z = Math.sign(pos.z || 1) * mausLim;
      }
    }
    // 4 Corner minarets
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const mx = sx * WORLD.MINARET_OFFSET;
        const mz = sz * WORLD.MINARET_OFFSET;
        const dist = Math.hypot(pos.x - mx, pos.z - mz);
        if (dist < 4.5) {
          const ang = Math.atan2(pos.z - mz, pos.x - mx);
          pos.x = mx + Math.cos(ang) * 4.5;
          pos.z = mz + Math.sin(ang) * 4.5;
        }
      }
    }
    // Prevent falling off E/W/N edges of the 6.7m plinth (allow descending via South stairs)
    const nearSouthStairs = ax < 4.35 && pos.z > 38.5;
    if (!nearSouthStairs) {
      pos.x = THREE.MathUtils.clamp(pos.x, -PH + 0.9, PH - 0.9);
      pos.z = THREE.MathUtils.clamp(pos.z, -PH + 0.9, PH - 0.9);
    }
  }

  // Great Gate solid side piers (passage x in [-5.1, +5.1] is cleanly walkable!)
  if (pos.z > 157.5 && pos.z < 178.5 && ax > 5.0 && ax < 24.0) {
    pos.x = Math.sign(pos.x) * 5.0;
  }
}

export class ExplorationController {
  public mode: ControlMode = 'walk';
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;

  // Weighted inertia state
  private yaw = 0; // looking toward -Z (North, Taj Mahal)
  private pitch = 0.06;
  private targetYaw = 0;
  private targetPitch = 0.06;
  private velocity = new THREE.Vector3();
  private bobPhase = 0;
  private keys = new Set<string>();
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerLocked = false;
  private lockedPreset = false;

  // Cinematic 18-second ?demo showcase rail state
  private demoCurvePos: THREE.CatmullRomCurve3;
  private demoCurveLook: THREE.CatmullRomCurve3;
  private demoProgress = 0;
  private readonly demoDurationSec = 18.0;

  public onModeChange?: (mode: ControlMode) => void;
  public onDemoTimeOfDay?: (t: number) => void;
  public onFootstep?: () => void;
  private lastStepSin = 0;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.domElement = domElement;

    // Choreographed 18-second continuous ?demo showcase rail:
    // 1. Opens framed inside the dark silhouetted Great Gate looking at blush-pink dawn Taj Mahal reflected in pool
    // 2. Glides low & weighted over rippling fountain plumes & lotus tank while sun rises into warm golden ivory
    // 3. Smoothly rises ahead of the South plinth stairs looking up through the towering pishtaq portal (never staring into stair risers!)
    //    into the cavernous Hasht-Bihisht chamber as eye adaptation dims & golden jali shadow lace crawls across the floor
    this.demoCurvePos = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 2.5, 177.0),
        new THREE.Vector3(0, 2.35, 160.0),
        new THREE.Vector3(4.5, 1.95, 132.0),
        new THREE.Vector3(5.6, 2.15, 102.0),
        new THREE.Vector3(4.4, 2.65, 72.0),
        new THREE.Vector3(1.6, 5.2, 55.0),
        new THREE.Vector3(0.45, 8.6, 41.0),
        new THREE.Vector3(0.35, 9.4, 27.5),
        new THREE.Vector3(0.38, 9.55, 13.0),
        new THREE.Vector3(0.45, 9.58, 4.7),
      ],
      false,
      'catmullrom',
      0.45
    );

    this.demoCurveLook = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 22.0, 0),
        new THREE.Vector3(0, 21.5, 0),
        new THREE.Vector3(-0.3, 20.5, 12.0),
        new THREE.Vector3(-0.4, 21.5, 10.0),
        new THREE.Vector3(0, 24.5, 12.0),
        new THREE.Vector3(0, 21.0, 12.0),
        new THREE.Vector3(0, 16.5, 12.0),
        new THREE.Vector3(-0.3, 11.2, 4.0),
        new THREE.Vector3(-0.65, 10.2, -0.4),
        new THREE.Vector3(-0.75, 10.2, -0.55),
      ],
      false,
      'catmullrom',
      0.45
    );

    this.bindEvents();
    // Default start inside the shadowed Great Gate portal facing north toward Taj Mahal
    this.applyPreset('wide', false);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;
    if (code === 'KeyF') {
      this.setMode(this.mode === 'drone' ? 'walk' : 'drone');
      return;
    }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyE'].includes(code)) {
      this.keys.add(code);
      this.lockedPreset = false;
      if (this.mode === 'demo') {
        this.setMode('walk');
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (e.button !== 0) return;
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.lockedPreset = false;
    if (this.mode === 'demo') {
      this.setMode('walk');
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.isDragging) {
      dx = e.clientX - this.lastPointerX;
      dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else {
      return;
    }

    const sensitivity = this.pointerLocked ? 0.0022 : 0.0036;
    this.targetYaw -= dx * sensitivity;
    this.targetPitch = THREE.MathUtils.clamp(
      this.targetPitch - dy * sensitivity,
      -Math.PI * 0.44,
      Math.PI * 0.44
    );
  };

  private onMouseUp = (): void => {
    this.isDragging = false;
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.domElement;
  };

  public setMode(next: ControlMode): void {
    if (this.mode === next) return;
    this.mode = next;
    this.lockedPreset = false;
    if (next === 'walk') {
      // Gently snap elevation to walkable ground when returning from drone/demo
      const groundY = getWalkableHeight(this.camera.position.x, this.camera.position.z);
      if (this.camera.position.y > groundY + 12) {
        this.camera.position.y = groundY + WORLD.EYE_HEIGHT;
      }
    }
    this.onModeChange?.(next);
  }

  public applyPreset(id: CamPresetId, lockDeterministic = true): void {
    const p = CAMERA_PRESETS[id];
    this.camera.fov = p.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(p.position);
    this.camera.lookAt(p.target);

    // Sync Euler yaw & pitch so resuming mouse look is seamless with zero jump
    const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = this.targetYaw = euler.y;
    this.pitch = this.targetPitch = euler.x;
    this.velocity.set(0, 0, 0);
    this.lockedPreset = lockDeterministic;
    if (this.mode === 'demo') {
      this.mode = 'walk';
      this.onModeChange?.('walk');
    }
  }

  public startDemo(): void {
    this.mode = 'demo';
    this.lockedPreset = false;
    this.demoProgress = 0;
    this.onModeChange?.('demo');
  }

  /**
   * Returns smooth 0..1 visibility envelope for the 0.8s fade-to-black / fade-in loop transition in ?demo mode.
   */
  public getDemoFade(): number {
    if (this.mode !== 'demo') return 1.0;
    const elapsedInLoop = this.demoProgress * this.demoDurationSec;
    const fadeIn = THREE.MathUtils.smoothstep(elapsedInLoop, 0.0, 0.65);
    const fadeOut = 1.0 - THREE.MathUtils.smoothstep(elapsedInLoop, this.demoDurationSec - 0.8, this.demoDurationSec);
    return fadeIn * fadeOut;
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.mode === 'demo') {
      this.demoProgress = (this.demoProgress + clampedDt / this.demoDurationSec) % 1.0;
      // Smooth ease-in-out weighting along the 18s showcase loop with brief poetic linger in the sanctum
      const u = THREE.MathUtils.clamp(this.demoProgress / 0.90, 0.0, 1.0);
      const eased = u * u * (3.0 - 2.0 * u);
      const pos = this.demoCurvePos.getPointAt(eased);
      const look = this.demoCurveLook.getPointAt(eased);
      this.camera.position.copy(pos);
      this.camera.lookAt(look);
      // Rise smoothly from blush-pink Agra dawn (0.05) -> warm golden ivory morning (0.22) as we glide into the chamber
      const demoT = THREE.MathUtils.lerp(0.05, 0.22, eased);
      this.onDemoTimeOfDay?.(demoT);
      return;
    }

    if (this.lockedPreset) return;

    // Weighted smooth look inertia
    const lookSmooth = 1.0 - Math.exp(-clampedDt * 12.0);
    this.yaw = THREE.MathUtils.lerp(this.yaw, this.targetYaw, lookSmooth);
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, lookSmooth);
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));

    // Movement input
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const vertical =
      this.mode === 'drone'
        ? (this.keys.has('Space') || this.keys.has('KeyE') ? 1 : 0) -
          (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyQ') ? 1 : 0)
        : 0;

    const dir = new THREE.Vector3();
    if (this.mode === 'walk') {
      const fwdVec = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const rightVec = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      dir.addScaledVector(fwdVec, forward).addScaledVector(rightVec, strafe);
    } else {
      const fwdVec = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      dir.addScaledVector(fwdVec, forward).addScaledVector(rightVec, strafe);
      dir.y += vertical;
    }

    if (dir.lengthSq() > 0.0001) dir.normalize();

    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const maxSpeed = this.mode === 'walk' ? (sprint ? 9.5 : 5.4) : 22.0;
    const desiredVel = dir.multiplyScalar(maxSpeed);

    // Weighted acceleration / damping inertia
    const accel = 1.0 - Math.exp(-clampedDt * (this.mode === 'walk' ? 8.5 : 5.2));
    this.velocity.lerp(desiredVel, accel);

    const prevPos = this.camera.position.clone();
    this.camera.position.addScaledVector(this.velocity, clampedDt);

    if (this.mode === 'walk') {
      resolveWalkCollision(this.camera.position, prevPos);
      const groundY = getWalkableHeight(this.camera.position.x, this.camera.position.z);
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (horizSpeed > 0.35) {
        this.bobPhase += clampedDt * (6.2 + horizSpeed * 0.45);
        const curSin = Math.sin(this.bobPhase);
        if (this.lastStepSin >= -0.85 && curSin < -0.85) {
          this.onFootstep?.();
        }
        this.lastStepSin = curSin;
      }
      const headBob = Math.sin(this.bobPhase) * Math.min(horizSpeed / 6.0, 1.0) * 0.042;
      const targetY = groundY + WORLD.EYE_HEIGHT + headBob;
      this.camera.position.y = THREE.MathUtils.lerp(
        this.camera.position.y,
        targetY,
        1.0 - Math.exp(-clampedDt * 10.5)
      );
    } else {
      // Gentle floor safety in drone mode
      this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 1.2, 165.0);
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }
}
