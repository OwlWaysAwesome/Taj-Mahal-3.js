import * as THREE from 'three';
import type { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import type { StageHandle } from '../stageblock/index';
import type { SkyAtmosphereHandle } from '../atmosphere/SkyAtmosphere';
import type { InteriorChamberHandle } from '../world/InteriorChamber';
import type { CharbaghHandle } from '../world/CharbaghGardens';
import type { ReflectingPoolHandle } from '../world/ReflectingPool';

export const SHOWCASE_DURATION_SEC = 44.0;
export const SHOWCASE_FPS = 30;

export interface TajShowcaseController {
  duration: number;
  fps: number;
  setTime(sec: number): void;
  dispose(): void;
}

interface ShowcaseDeps {
  stage: StageHandle;
  atmosphere: SkyAtmosphereHandle;
  interior: InteriorChamberHandle;
  gardens: CharbaghHandle;
  pool: ReflectingPoolHandle;
  opticalPass: ShaderPass;
  gtaoPass: GTAOPass | null;
  container: HTMLElement;
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function smooth01(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

function smoother01(x: number): number {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Pure cinema, ZERO-TEXT seamless looping showcase of the Taj Mahal (?showcase=1):
 * - Shot 1 (0.0 -> 13.0s): Continuous single take from inside shadowed Great Gate -> low Al-Kawthar mirror
 *   & fountain glide -> ceremonial south stairs -> walking straight through South Pishtaq into Hasht-Bihisht!
 * - Shot 2 (13.0 -> 21.5s): Slow reverent inside-chamber orbital Steadicam around pierced octagonal Jali screens,
 *   sunlit lace shadows, Mumtaz Mahal & Shah Jahan cenotaphs, 2400K bronze sanctuary lamp & 24.5m ribbed dome!
 * - Shot 3 (21.5 -> 27.5s): Intimate exterior golden-hour macro skim past Pietra Dura inlays, Thuluth calligraphy
 *   & rooftop chhatris accelerating seamlessly into the full aerial orbit!
 * - Shot 4 (27.5 -> 39.0s): Grand 360° high cinema drone orbit circling all four facades, Mosque, misty Yamuna
 *   riverfront, Jawab & golden kalasha finial!
 * - Shot 5 (39.0 -> 44.0s): Stately mirror-axis pullback right back into the shadowed Great Gate archway
 *   matching t = 0.0s seamlessly!
 */
export function createShowcaseLoopController(deps: ShowcaseDeps): TajShowcaseController {
  const {
    stage,
    atmosphere,
    interior,
    gardens,
    pool,
    opticalPass,
    gtaoPass,
    container,
  } = deps;

  // Ensure full flagship Pass 5 GTAO & complete monument/gardens are active
  if (gtaoPass) {
    gtaoPass.enabled = true;
  }

  // Pure minimal cross-dissolve curtain (ZERO text, ZERO UI, ZERO labels — only subtle 0.65s dissolves between cuts!)
  const curtain = document.createElement('div');
  curtain.style.cssText =
    'position:fixed;inset:0;z-index:45;pointer-events:none;background:#07080c;opacity:0;';
  container.appendChild(curtain);

  // Shot 1 continuous unbroken Steadicam curve: Great Gate -> Al-Kawthar Pool -> Hawz -> Stairs -> Inside Chamber!
  const entryPosCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0.0, 2.25, 169.4), // 0.0s: Inside shadowed Great Gate portal (exact loop anchor!)
      new THREE.Vector3(-1.3, 2.08, 152.0), // Emerging cleanly over south channel & fountain plumes
      new THREE.Vector3(-3.5, 2.12, 126.0), // Low heroic angle catching full golden reflection across Hawz
      new THREE.Vector3(-3.3, 2.25, 94.0), // Gliding beside wet marble rims & north fountain jets
      new THREE.Vector3(-1.8, 3.65, 64.5), // Approaching ceremonial south marble stairway
      new THREE.Vector3(-0.3, 7.65, 45.5), // Ascending onto the 95m marble plinth terrace
      new THREE.Vector3(0.0, 8.75, 29.5), // Crossing beneath towering 33m South Pishtaq arch
      new THREE.Vector3(0.0, 8.75, 19.2), // Gliding through carved marble dado corridor threshold
      new THREE.Vector3(0.75, 8.76, 11.4), // Stepping into the hushed Hasht-Bihisht octagonal chamber
      new THREE.Vector3(2.25, 8.80, 7.15), // Arriving seamlessly on the chamber orbital Steadicam circle!
    ],
    false,
    'centripetal',
    0.5,
  );

  const entryLookCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0.0, 20.8, 0.0),
      new THREE.Vector3(0.0, 22.0, 0.0),
      new THREE.Vector3(0.2, 23.2, 0.0),
      new THREE.Vector3(0.0, 23.5, 4.0),
      new THREE.Vector3(0.0, 20.5, 12.0),
      new THREE.Vector3(0.0, 14.5, 14.0),
      new THREE.Vector3(0.0, 10.2, 6.0),
      new THREE.Vector3(0.0, 9.35, 1.0),
      new THREE.Vector3(-0.45, 9.15, -0.3),
      new THREE.Vector3(-0.75, 9.05, -0.45),
    ],
    false,
    'centripetal',
    0.5,
  );

  // Shot 3 + Shot 4 continuous unbroken exterior macro skim -> grand 360° monument & Yamuna orbit!
  // Carefully verified radii keep full dome + golden kalasha headroom & clear all 4 minarets (±41.8) and Mosque/Jawab (±108)!
  const orbitPosCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-14.6, 22.8, 42.4), // 21.5s: Intimate macro on SW Pietra Dura spandrel & Thuluth calligraphy
      new THREE.Vector3(-23.5, 28.0, 47.5), // Skimming past chevron colonnette & corner chamfers
      new THREE.Vector3(-52.0, 35.5, 72.0), // Pulling wide outward past SW corner minaret (full dome headroom!)
      new THREE.Vector3(-84.0, 41.0, 24.0), // West flank — full Taj silhouette + sunlit western facade
      new THREE.Vector3(-76.0, 46.5, -52.0), // NW corner curving wide over the sloping Yamuna riverbank
      new THREE.Vector3(-10.0, 50.5, -96.0), // North Yamuna riverfront — full onion dome, golden mist & Mosque/Jawab!
      new THREE.Vector3(68.0, 45.0, -64.0), // NE corner gliding wide past the riverfront & eastern minaret
      new THREE.Vector3(84.0, 34.5, 18.0), // East flank — full monument & eastern terrace
      new THREE.Vector3(58.0, 23.5, 86.0), // SE heroic 3/4 golden dusk sweep descending with full finial headroom!
      new THREE.Vector3(24.0, 13.5, 108.0), // 39.0s: Sweeping low toward the South garden axis
    ],
    false,
    'centripetal',
    0.5,
  );

  const orbitLookCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-6.4, 25.4, 28.6), // Tight on Pietra Dura floral spandrel & Thuluth jamb
      new THREE.Vector3(-3.2, 29.5, 22.0), // Shifting across facade & chhatri eaves
      new THREE.Vector3(0.0, 36.5, 4.0), // Monumental mausoleum + full onion dome & kalasha
      new THREE.Vector3(0.0, 40.5, 0.0), // Centered with generous sky headroom above golden finial
      new THREE.Vector3(0.0, 41.5, 0.0), // Framing full dome + northern minarets
      new THREE.Vector3(0.0, 41.0, 0.0), // North Yamuna silhouette + full golden finial centered
      new THREE.Vector3(0.0, 40.0, 0.0), // Eastern elevation + golden kalasha
      new THREE.Vector3(0.0, 36.5, 0.0), // Full monument & eastern terrace
      new THREE.Vector3(0.0, 32.5, 0.0), // Heroic 3/4 monumental composition with full finial
      new THREE.Vector3(0.0, 27.5, 0.0), // South facade glowing in golden dusk
    ],
    false,
    'centripetal',
    0.5,
  );

  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  let lastIblT = -999;

  function evaluateInteriorFactor(pos: THREE.Vector3): {
    interiorFactor: number;
    nearChamber: boolean;
  } {
    const inHeightBand = pos.y >= 5.2 && pos.y <= 31.5;
    const radialXZ = Math.hypot(pos.x, pos.z);
    const nearChamber =
      inHeightBand &&
      ((radialXZ < 34.0 && pos.z > -16.0) ||
        (Math.abs(pos.x) < 16.0 && pos.z < 46.0 && pos.z > 0));

    let interiorFactor = 0;
    if (inHeightBand) {
      if (radialXZ <= 12.2) {
        interiorFactor = 1.0;
      } else if (Math.abs(pos.x) < 5.5 && pos.z > 10.0 && pos.z < 24.5) {
        interiorFactor = smooth01((24.5 - pos.z) / 12.5);
      }
    }
    return { interiorFactor, nearChamber };
  }

  function setTime(secRaw: number): void {
    // Allow slight > duration times (44.0..44.6s) during loop-overlap rendering by wrapping camera cleanly modulo duration
    // while letting water/fountains/birds continue smoothly!
    const tLoop = ((secRaw % SHOWCASE_DURATION_SEC) + SHOWCASE_DURATION_SEC) % SHOWCASE_DURATION_SEC;

    let todT = 0.715;
    let fov = 45.0;
    let fadeBlack = 0.0;

    if (tLoop < 13.0) {
      // SHOT 1 (0.0 -> 13.0s): Continuous Great Gate -> Al-Kawthar Mirror -> Stairs -> Into Chamber!
      // Non-linear cinema pacing: gentle smooth start out of Great Gate, steady glide over pool, slow reverent doorway entry
      const uRaw = tLoop / 13.0;
      const u = THREE.MathUtils.lerp(uRaw, smooth01(uRaw), 0.35);
      entryPosCurve.getPoint(u, camPos);
      entryLookCurve.getPoint(u, camTarget);

      // Gentle breathing FOV: 45° inside Great Gate -> 47° over wide pool -> 42° up stairs -> 53° inside chamber
      if (u < 0.35) {
        fov = THREE.MathUtils.lerp(45.0, 47.0, smooth01(u / 0.35));
      } else if (u < 0.72) {
        fov = THREE.MathUtils.lerp(47.0, 42.5, smooth01((u - 0.35) / 0.37));
      } else {
        fov = THREE.MathUtils.lerp(42.5, 53.5, smooth01((u - 0.72) / 0.28));
      }
      todT = THREE.MathUtils.lerp(0.715, 0.708, u);
    } else if (tLoop < 21.5) {
      // SHOT 2 (13.0 -> 21.5s): Slow Reverent Inside-Chamber Steadicam Orbit Around Jali Screen, Cenotaphs & Dome!
      const u = (tLoop - 13.0) / 8.5;
      const easeU = smoother01(u);

      // Orbit smoothly inside the 10.65m octagonal chamber at radius ~7.45m (starts seamlessly at (2.25, 8.80, 7.15)!)
      const startAng = Math.atan2(2.25, 7.15); // ~ +0.305 rad (+17.5°)
      const endAng = -2.02; // ~ -115.7° (SW -> West -> NW around the octagonal Jali screen!)
      const ang = THREE.MathUtils.lerp(startAng, endAng, easeU);
      const radius = THREE.MathUtils.lerp(7.50, 7.15, Math.sin(u * Math.PI));

      // Gentle vertical lift in second half keeping the glowing 2400K bronze lamp centered while revealing the 24.5m ribbed dome!
      const camY = THREE.MathUtils.lerp(8.80, 10.65, smooth01((u - 0.30) / 0.70));
      camPos.set(Math.sin(ang) * radius, camY, Math.cos(ang) * radius);

      // Look sweeps from pierced Jali + asymmetric cenotaphs up to frame BOTH glowing lamp AND soaring inner vault!
      const lookLift = smooth01((u - 0.44) / 0.56);
      camTarget.set(
        THREE.MathUtils.lerp(-0.75, 0.08, easeU),
        THREE.MathUtils.lerp(9.05, 14.6, lookLift),
        THREE.MathUtils.lerp(-0.45, 0.0, easeU),
      );
      fov = THREE.MathUtils.lerp(53.5, 57.5, lookLift);

      // Subtle sun-beam rotation inside chamber so golden Jali lace shadows crawl slowly across the marble floor!
      todT = THREE.MathUtils.lerp(0.708, 0.742, u);
    } else if (tLoop < 39.0) {
      // SHOT 3 + SHOT 4 (21.5 -> 39.0s): Continuous Exterior Pietra Dura Macro -> Full 360° Golden Hour Drone Orbit!
      const uRaw = (tLoop - 21.5) / 17.5;
      // Spend extra luxurious time on the intimate Pietra Dura macro & golden North Yamuna riverfront!
      const u = THREE.MathUtils.lerp(uRaw, smooth01(uRaw), 0.25);
      orbitPosCurve.getPoint(u, camPos);
      orbitLookCurve.getPoint(u, camTarget);

      // Macro 37° tight lens -> majestic 47° aerial cinema wide lens (full golden finial headroom!)
      fov = THREE.MathUtils.lerp(37.0, 47.0, smooth01(u / 0.36));
      // Subtle sun warmth curve as we circle all 4 faces (bright warm golden sun across West, North Yamuna mist & East!)
      todT = 0.705 + 0.022 * Math.sin(u * Math.PI);
    } else {
      // SHOT 5 (39.0 -> 44.0s): Stately Mirror-Axis Pullback Right Back Into Shadowed Great Gate (Exact t=0.0s Loop Match!)
      const u = smoother01((tLoop - 39.0) / 5.0);
      camPos.set(
        0.0,
        THREE.MathUtils.lerp(2.15, 2.25, u),
        THREE.MathUtils.lerp(144.0, 169.4, u),
      );
      camTarget.set(
        0.0,
        THREE.MathUtils.lerp(18.8, 20.8, u),
        0.0,
      );
      fov = THREE.MathUtils.lerp(46.2, 45.0, u);
      todT = THREE.MathUtils.lerp(0.710, 0.715, u);
    }

    // Velvety 0.7s cross-dissolves strictly at the 2 exterior <-> interior cut points (21.5s & 39.0s)
    if (tLoop > 21.12 && tLoop < 21.88) {
      const d = Math.abs(tLoop - 21.5) / 0.38;
      fadeBlack = Math.max(fadeBlack, 1 - smooth01(d));
    }
    if (tLoop > 38.62 && tLoop < 39.38) {
      const d = Math.abs(tLoop - 39.0) / 0.38;
      fadeBlack = Math.max(fadeBlack, 1 - smooth01(d));
    }
    curtain.style.opacity = fadeBlack.toFixed(3);

    // Apply camera pose
    stage.camera.position.copy(camPos);
    stage.camera.fov = fov;
    stage.camera.updateProjectionMatrix();
    stage.camera.lookAt(camTarget);
    stage.camera.updateMatrixWorld(true);

    // Coupled Sky LUT + PMREM IBL rebuild when time-of-day shifts (deferIbl: false prevents random async PMREM flashes!)
    const needsIbl = Math.abs(todT - lastIblT) > 0.014;
    atmosphere.setTimeOfDay(todT, { immediateIbl: needsIbl, deferIbl: false });
    if (needsIbl) lastIblT = todT;
    pool.syncAtmosphere(atmosphere.state);

    // Advance deterministic world animations BEFORE applying interior lighting & exposure adaptation
    const dt = 1 / SHOWCASE_FPS;
    atmosphere.update(dt, secRaw);

    // Seamless deterministic Exterior <-> Interior portal handoff & human-eye exposure adaptation!
    const { interiorFactor, nearChamber } = evaluateInteriorFactor(camPos);
    interior.setInteriorVisibility(interiorFactor, nearChamber, atmosphere.state);

    // Fade exterior sun cleanly to 0.0 by interiorFactor = 0.70 BEFORE disabling its shadow map at 0.72 (zero pop, zero leak!)
    const fullyInside = interiorFactor > 0.72;
    const extSunFade = clamp01(1.0 - interiorFactor / 0.70);
    atmosphere.sunLight.castShadow = !fullyInside;
    atmosphere.sunLight.intensity = atmosphere.state.sunIntensity * extSunFade;
    atmosphere.hemiLight.intensity = atmosphere.state.hemiIntensity * (1.0 - interiorFactor * 0.90);
    stage.scene.environmentIntensity = atmosphere.state.envIntensity * (1.0 - interiorFactor * 0.84);
    gardens.group.visible = !fullyInside;
    pool.mesh.visible = !fullyInside;

    stage.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      atmosphere.state.exposure,
      1.16,
      interiorFactor,
    );

    interior.update(dt, secRaw);
    gardens.update(dt, secRaw);
    pool.update(dt, secRaw);
    opticalPass.uniforms.uTime.value = secRaw;

    // Render 1 flagship hero frame
    stage.renderHero();
  }

  return {
    duration: SHOWCASE_DURATION_SEC,
    fps: SHOWCASE_FPS,
    setTime,
    dispose() {
      curtain.remove();
    },
  };
}
