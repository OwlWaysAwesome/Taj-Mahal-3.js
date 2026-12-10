import * as THREE from 'three';
import { setStageblockMeta } from '@stageblock/layout';
import type { TajMaterialPalette } from '../materials/TajMaterials';
import type { TimeOfDaySample } from '../atmosphere/SkyAtmosphere';
import { PLINTH_HEIGHT } from './TajMonument';
import {
  GeometryCollector,
  TAG_CALLIGRAPHY,
  TAG_CHEVRON,
  TAG_DADO_RELIEF,
  TAG_DARK_BAND,
  TAG_INTERIOR_STAR_FLOOR,
  TAG_MARBLE,
  TAG_PARAPET_FRIEZE,
  TAG_PIETRA_DURA,
  TAG_VAULT_RIB,
  createArchMoldingGeometry,
  createMughalArchSpandrelGeometry,
  createRibbedHalfDomeVaultGeometry,
} from './geomUtils';

export const CHAMBER_FLOOR_Y = PLINTH_HEIGHT + 0.02; // 6.72m world Y
export const CHAMBER_DOME_HEIGHT = 24.5; // 24.5m tall inner vaulted dome ceiling!
export const CHAMBER_APOTHEM = 10.65;
export const JALI_SCREEN_RADIUS = 4.65;

export interface InteriorChamberHandle {
  group: THREE.Group;
  chamberMesh: THREE.Mesh;
  jaliScreenMesh: THREE.Mesh;
  bronzeLampMesh: THREE.Mesh;
  lampGlowMesh: THREE.Mesh;
  sunSpotLight: THREE.SpotLight;
  lampPointLight: THREE.PointLight;
  setInteriorVisibility(interiorFactor: number, nearChamber: boolean, tod: TimeOfDaySample): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/**
 * Builds the entire 24.5m tall Hasht-Bihisht octagonal tomb chamber marble masonry:
 * - Inlaid marble 8-pointed star (Khatam) floor + South corridor threshold runner
 * - 8 double-height recessed pointed Mughal arched alcoves + carved floral dado panels
 * - Mid-height inlaid Thuluth calligraphy frieze band circling all 8 walls
 * - 24.5m tall ribbed hemispherical inner vaulted dome ceiling & central rosette
 * - Octagonal carved marble Jali screen posts, base plinth & Pietra Dura top rails
 * - Asymmetric cenotaphs of Mumtaz Mahal (center) & larger, taller Shah Jahan (west)
 */
function buildChamberMarbleGeometry(): THREE.BufferGeometry {
  const c = new GeometryCollector();
  const R = CHAMBER_APOTHEM; // 10.65m wall apothem
  const sideW = 2 * R * Math.tan(Math.PI / 8); // ~8.823m per octagonal face

  // 1) Inlaid Marble Star Floor (Tag 10) spanning entire octagon + South threshold corridor
  const floorGeo = new THREE.CylinderGeometry(R / Math.cos(Math.PI / 8) + 0.35, R / Math.cos(Math.PI / 8) + 0.35, 0.14, 8);
  floorGeo.rotateY(Math.PI / 8);
  floorGeo.translate(0, -0.05, 0);
  c.add(floorGeo, TAG_INTERIOR_STAR_FLOOR);
  // Corridor marble floor runner linking chamber floor smoothly out to South Pishtaq threshold
  c.addBox(4.8, 0.14, 13.4, 0, -0.05, 17.0, TAG_INTERIOR_STAR_FLOOR);

  // 2) Eight Double-Height Recessed Pointed Arched Alcoves around the octagonal perimeter
  for (let i = 0; i < 8; i++) {
    // i = 0 faces North (-Z) from South (+Z wall), so wall sits at +Z rotated by i * PI/4
    const wallYaw = (i * Math.PI) / 4;
    const isSouthEntry = i === 0;
    const wallLocal = new GeometryCollector();

    // Wall local coords: front (facing chamber center) at z = 0, receding outward toward +Z (Wait: let's build facing -Z, placed at +Z = R!)
    // Actually easiest: build facing +Z at local z = 0 receding toward -Z, then rotate by (wallYaw + PI) and place at (sin(wallYaw)*R, 0, cos(wallYaw)*R)!
    // Let's verify: for i = 0 (South wall at z = +R), wall faces North (-Z), so rotY = PI puts local +Z -> world -Z (inward toward chamber center)!
    // --- Lower Story (y = 0 .. 8.8m) ---
    if (isSouthEntry) {
      // Open ceremonial walkable doorway (4.4m wide x 7.4m tall) connecting to South entrance tunnel
      const entryArch = createMughalArchSpandrelGeometry(sideW + 0.12, 8.8, 4.45, 4.5, 7.4, 0.72, 16);
      entryArch.translate(0, 0, -0.36);
      wallLocal.add(entryArch, TAG_PIETRA_DURA);
      const entryTrim = createArchMoldingGeometry(4.45, 4.5, 7.4, 0.09, 16);
      entryTrim.translate(0, 0, 0.03);
      wallLocal.add(entryTrim, TAG_MARBLE);
      // Flanking carved marble floral dado panels beside the entry arch
      for (const sgn of [-1, 1]) {
        wallLocal.addBox(1.85, 2.3, 0.12, sgn * 3.25, 1.22, 0.04, TAG_DADO_RELIEF);
      }
    } else {
      // Deep recessed pointed Mughal arched alcove (depth 1.35m) with Pietra Dura spandrel, ribbed vault & carved dado panel
      const archW = 5.4;
      const lowerSpandrel = createMughalArchSpandrelGeometry(sideW + 0.12, 8.8, archW, 4.4, 7.5, 0.58, 14);
      lowerSpandrel.translate(0, 0, -0.29);
      wallLocal.add(lowerSpandrel, TAG_PIETRA_DURA);

      const lowerTrim = createArchMoldingGeometry(archW, 4.4, 7.5, 0.085, 16);
      lowerTrim.translate(0, 0, 0.03);
      wallLocal.add(lowerTrim, TAG_MARBLE);

      const lowerVault = createRibbedHalfDomeVaultGeometry(archW, 4.4, 7.5, 1.35, 12, 5);
      lowerVault.translate(0, 0, -0.24);
      wallLocal.add(lowerVault, TAG_VAULT_RIB);

      // Recessed alcove side cheeks cleanly behind spandrel (zero coplanar z-fighting!) & back panel
      const sidePillar = (sideW - archW) * 0.5;
      wallLocal.addBox(Math.max(0.1, sidePillar - 0.04), 8.8, 0.92, -(archW * 0.5 + sidePillar * 0.5 + 0.02), 4.4, -1.04, TAG_MARBLE);
      wallLocal.addBox(Math.max(0.1, sidePillar - 0.04), 8.8, 0.92, archW * 0.5 + sidePillar * 0.5 + 0.02, 4.4, -1.04, TAG_MARBLE);
      wallLocal.addBox(sideW, 8.8, 0.35, 0, 4.4, -1.52, TAG_MARBLE);

      // Carved floral marble dado wainscoting panels lining lower 2.35m of alcove
      wallLocal.addBox(2.2, 2.25, 0.12, -1.25, 1.2, -1.30, TAG_DADO_RELIEF);
      wallLocal.addBox(2.2, 2.25, 0.12, 1.25, 1.2, -1.30, TAG_DADO_RELIEF);
      // Recessed subtle blind niche arch above dado panel
      const innerNiche = createMughalArchSpandrelGeometry(4.6, 4.5, 3.2, 2.1, 3.85, 0.24, 10);
      innerNiche.translate(0, 2.55, -1.22);
      wallLocal.add(innerNiche, TAG_MARBLE);
    }

    // --- Mid-Height Molded Cornice & Black-Marble Thuluth Calligraphy Frieze (y = 8.8 .. 9.65m) ---
    wallLocal.addBox(sideW + 0.18, 0.22, 0.42, 0, 8.88, 0.08, TAG_MARBLE);
    const calligBand = new THREE.BoxGeometry(0.68, sideW + 0.08, 0.18);
    calligBand.rotateZ(Math.PI / 2);
    calligBand.translate(0, 9.32, 0.02);
    wallLocal.add(calligBand, TAG_CALLIGRAPHY);
    wallLocal.addBox(sideW + 0.18, 0.20, 0.42, 0, 9.72, 0.08, TAG_MARBLE);

    // --- Upper Gallery Recessed Pointed Arches (y = 9.8 .. 17.6m) ---
    const uArchW = 5.3;
    const upperSpandrel = createMughalArchSpandrelGeometry(sideW + 0.12, 7.8, uArchW, 3.6, 6.6, 0.56, 14);
    upperSpandrel.translate(0, 9.8, -0.28);
    wallLocal.add(upperSpandrel, TAG_PIETRA_DURA);

    const upperTrim = createArchMoldingGeometry(uArchW, 3.6, 6.6, 0.08, 14);
    upperTrim.translate(0, 9.8, 0.03);
    wallLocal.add(upperTrim, TAG_MARBLE);

    const upperVault = createRibbedHalfDomeVaultGeometry(uArchW, 3.6, 6.6, 1.35, 12, 5);
    upperVault.translate(0, 9.8, -0.24);
    wallLocal.add(upperVault, TAG_VAULT_RIB);

    const uSide = (sideW - uArchW) * 0.5;
    wallLocal.addBox(Math.max(0.1, uSide - 0.04), 7.8, 0.92, -(uArchW * 0.5 + uSide * 0.5 + 0.02), 13.7, -1.04, TAG_MARBLE);
    wallLocal.addBox(Math.max(0.1, uSide - 0.04), 7.8, 0.92, uArchW * 0.5 + uSide * 0.5 + 0.02, 13.7, -1.04, TAG_MARBLE);
    wallLocal.addBox(sideW, 7.8, 0.35, 0, 13.7, -1.52, TAG_MARBLE);
    // Gallery railing ledge inside upper arch
    wallLocal.addBox(uArchW + 0.1, 0.72, 0.22, 0, 10.18, -0.35, TAG_PARAPET_FRIEZE);

    // Top cornice & trefoil scroll band beneath dome squinch (y = 17.6..18.55m)
    wallLocal.addBox(sideW + 0.25, 0.28, 0.55, 0, 17.72, 0.14, TAG_MARBLE);
    wallLocal.addBox(sideW + 0.12, 0.65, 0.24, 0, 18.18, 0.02, TAG_PARAPET_FRIEZE);

    // Engaged chevron marble colonnette along right corner edge of each octagonal face
    wallLocal.addCylinder(0.24, 0.26, 17.6, 8, sideW * 0.5, 8.8, 0.08, TAG_CHEVRON, Math.PI / 8);

    const wallMat = new THREE.Matrix4()
      .makeTranslation(Math.sin(wallYaw) * R, 0, Math.cos(wallYaw) * R)
      .multiply(new THREE.Matrix4().makeRotationY(wallYaw + Math.PI));
    c.addPreservingTags(wallLocal.build(true), wallMat, true);
  }

  // 3) 24.5m Tall Inner Vaulted Dome Ceiling (local y = 18.2m .. 24.5m, inward-facing normals!)
  const domeStartY = 18.25;
  const domeRise = CHAMBER_DOME_HEIGHT - domeStartY; // 6.25m vaulted dome rise
  const domePts: THREE.Vector2[] = [];
  const domeSteps = 22;
  // Reverse order from apex (y = 24.5, r = 0.04) down to base (y = 18.25, r = 10.9) so Lathe normals face INWARD/DOWNWARD!
  for (let s = 0; s <= domeSteps; s++) {
    const frac = s / domeSteps; // 0 = apex, 1 = drum ring
    const theta = frac * Math.PI * 0.5;
    // Slight pointed Shahjahani inner dome profile
    const r = Math.max(0.04, 10.95 * Math.pow(Math.sin(theta), 0.92));
    const y = domeStartY + domeRise * Math.pow(Math.cos(theta), 0.86);
    domePts.push(new THREE.Vector2(r, y));
  }
  const innerDomeGeo = new THREE.LatheGeometry(domePts, 40);
  innerDomeGeo.computeVertexNormals();
  c.add(innerDomeGeo, TAG_VAULT_RIB);

  // 16 carved radial ribs converging up the inner dome vault to the central medallion rosette
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const ribCurvePts: THREE.Vector3[] = [];
    for (let s = 1; s <= 12; s++) {
      const frac = s / 12;
      const theta = frac * Math.PI * 0.5;
      const r = 10.75 * Math.pow(Math.sin(theta), 0.92);
      const y = domeStartY + domeRise * Math.pow(Math.cos(theta), 0.86) - 0.08;
      ribCurvePts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const ribCurve = new THREE.CatmullRomCurve3(ribCurvePts);
    const ribGeo = new THREE.TubeGeometry(ribCurve, 12, 0.11, 5, false);
    c.add(ribGeo, TAG_MARBLE);
  }
  // Sculpted ceiling crown rosette ring at apex y = 24.42m
  c.addCylinder(1.25, 1.45, 0.22, 16, 0, CHAMBER_DOME_HEIGHT - 0.14, 0, TAG_PARAPET_FRIEZE);

  // 4) Octagonal Carved Marble Jali Screen Structural Frame (radius = 4.65m, height = 2.18m)
  const jR = JALI_SCREEN_RADIUS;
  const jApothem = jR * Math.cos(Math.PI / 8); // ~4.296m
  const jSideW = 2 * jR * Math.sin(Math.PI / 8); // ~3.559m
  const screenH = 2.08;

  for (let i = 0; i < 8; i++) {
    const cornerAng = (i * Math.PI) / 4 + Math.PI / 8;
    const px = Math.sin(cornerAng) * jR;
    const pz = Math.cos(cornerAng) * jR;
    // Octagonal corner marble post with carved lotus finial bud
    c.addCylinder(0.14, 0.15, screenH + 0.16, 8, px, (screenH + 0.16) * 0.5, pz, TAG_MARBLE, cornerAng);
    c.addCylinder(0.20, 0.14, 0.14, 8, px, screenH + 0.22, pz, TAG_MARBLE, cornerAng);
    c.addCylinder(0.03, 0.14, 0.24, 8, px, screenH + 0.40, pz, TAG_MARBLE, cornerAng);

    // Face frame rails (bottom marble plinth curb + Pietra Dura inlaid top cornice rail)
    const faceAng = (i * Math.PI) / 4;
    const fx = Math.sin(faceAng) * jApothem;
    const fz = Math.cos(faceAng) * jApothem;
    const isSouthOpen = i === 0;

    if (isSouthOpen) {
      // Open ceremonial entry archway (1.65m clear opening in center of South screen face!)
      const wingW = (jSideW - 1.65) * 0.5;
      const southFrame = new GeometryCollector();
      for (const sgn of [-1, 1]) {
        const wx = sgn * (1.65 * 0.5 + wingW * 0.5);
        southFrame.addBox(wingW, 0.24, 0.22, wx, 0.12, 0, TAG_MARBLE);
        southFrame.addBox(0.14, screenH + 0.08, 0.18, sgn * 0.85, (screenH + 0.08) * 0.5, 0, TAG_MARBLE);
      }
      // Carved Pietra Dura continuous top lintel spanning over the South screen doorway!
      southFrame.addBox(jSideW + 0.12, 0.22, 0.24, 0, screenH + 0.06, 0, TAG_PARAPET_FRIEZE);
      southFrame.addBox(jSideW + 0.20, 0.08, 0.28, 0, screenH + 0.20, 0, TAG_MARBLE);
      const sm = new THREE.Matrix4()
        .makeTranslation(fx, 0, fz)
        .multiply(new THREE.Matrix4().makeRotationY(faceAng));
      c.addPreservingTags(southFrame.build(true), sm, true);
    } else {
      const fLocal = new GeometryCollector();
      // Molded marble base curb + top cornice beam framing the analytical pierced jali panel
      fLocal.addBox(jSideW, 0.24, 0.22, 0, 0.12, 0, TAG_MARBLE);
      fLocal.addBox(jSideW + 0.06, 0.18, 0.22, 0, screenH + 0.06, 0, TAG_PARAPET_FRIEZE);
      fLocal.addBox(jSideW + 0.16, 0.08, 0.28, 0, screenH + 0.19, 0, TAG_MARBLE);
      // Center vertical marble mullion dividing each screen bay into 2 carved lace lights
      fLocal.addBox(0.11, screenH - 0.20, 0.14, 0, 0.22 + (screenH - 0.20) * 0.5, 0, TAG_MARBLE);
      const fm = new THREE.Matrix4()
        .makeTranslation(fx, 0, fz)
        .multiply(new THREE.Matrix4().makeRotationY(faceAng));
      c.addPreservingTags(fLocal.build(true), fm, true);
    }
  }

  // 5) ASYMMETRIC CENOTAPHS (Mumtaz Mahal dead-center, Shah Jahan larger & taller to the West!)
  const addCenotaph = (opts: {
    cx: number;
    cz: number;
    plinthW: number;
    plinthL: number;
    plinthH: number;
    casketW: number;
    casketL: number;
    casketH: number;
    hasQalamdan: boolean;
  }): void => {
    const { cx, cz, plinthW, plinthL, plinthH, casketW, casketL, casketH, hasQalamdan } = opts;
    // Lower stepped base molding
    c.addBox(plinthW + 0.24, 0.16, plinthL + 0.24, cx, 0.08, cz, TAG_MARBLE);
    c.addBox(plinthW + 0.12, 0.06, plinthL + 0.12, cx, 0.19, cz, TAG_DARK_BAND);
    // Main rectangular inlaid marble plinth decorated with Pietra Dura floral panels
    const mainH = plinthH - 0.22;
    c.addBox(plinthW, mainH, plinthL, cx, 0.22 + mainH * 0.5, cz, TAG_PIETRA_DURA);
    // Molded upper cornice cap on plinth
    c.addBox(plinthW + 0.14, 0.10, plinthL + 0.14, cx, plinthH + 0.05, cz, TAG_MARBLE);
    // Raised inlaid calligraphy collar under casket
    c.addBox(casketW + 0.18, 0.16, casketL + 0.18, cx, plinthH + 0.18, cz, TAG_CALLIGRAPHY);

    // Tapered trapezoidal carved marble cenotaph casket (authentic Mughal tomb profile)
    const casketBaseY = plinthH + 0.26;
    const cGeo = new THREE.BoxGeometry(casketW, casketH, casketL);
    const cPos = cGeo.getAttribute('position');
    for (let i = 0; i < cPos.count; i++) {
      if (cPos.getY(i) > 0) {
        cPos.setX(i, cPos.getX(i) * 0.72);
        cPos.setZ(i, cPos.getZ(i) * 0.84);
      }
    }
    cGeo.computeVertexNormals();
    cGeo.translate(cx, casketBaseY + casketH * 0.5, cz);
    c.add(cGeo, TAG_PIETRA_DURA);

    // Top crown slab + dark inlaid calligraphic slate tablet
    const topY = casketBaseY + casketH;
    c.addBox(casketW * 0.74, 0.08, casketL * 0.86, cx, topY + 0.04, cz, TAG_MARBLE);
    c.addBox(casketW * 0.54, 0.04, casketL * 0.68, cx, topY + 0.10, cz, TAG_DARK_BAND);

    // Royal Pen-Box (Qalamdan) resting atop Shah Jahan's cenotaph!
    if (hasQalamdan) {
      const qGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.78, 12);
      qGeo.rotateX(Math.PI / 2);
      qGeo.translate(cx, topY + 0.20, cz - 0.15);
      c.add(qGeo, TAG_MARBLE);
      c.addBox(0.28, 0.07, 0.92, cx, topY + 0.13, cz - 0.15, TAG_PIETRA_DURA);
    }
  };

  // Mumtaz Mahal Cenotaph — dead center beneath the 24.5m vaulted dome & hanging lamp!
  addCenotaph({
    cx: 0.0,
    cz: 0.0,
    plinthW: 1.48,
    plinthL: 2.42,
    plinthH: 0.56,
    casketW: 0.92,
    casketL: 1.78,
    casketH: 0.50,
    hasQalamdan: false,
  });

  // Shah Jahan Cenotaph — immediately West (-X), noticeably larger & taller!
  addCenotaph({
    cx: -1.76,
    cz: -0.06,
    plinthW: 1.86,
    plinthL: 3.05,
    plinthH: 0.90,
    casketW: 1.14,
    casketL: 2.24,
    casketH: 0.62,
    hasQalamdan: true,
  });

  const built = c.build(true);
  built.translate(0, CHAMBER_FLOOR_Y, 0);
  return built;
}

/**
 * Builds the pierced analytical marble Jali screen panels inside all 8 octagonal enclosure faces
 * plus tall arched clerestory Jali screens on the sunlit upper gallery windows so angled sunlight
 * projects crisp geometric Mughal lace shadows onto the marble floor & cenotaphs!
 */
function buildJaliScreenPanelsGeometry(): THREE.BufferGeometry {
  const c = new GeometryCollector();
  const jR = JALI_SCREEN_RADIUS;
  const jApothem = jR * Math.cos(Math.PI / 8); // ~4.296m
  const jSideW = 2 * jR * Math.sin(Math.PI / 8); // ~3.559m
  const panelH = 1.78;
  const panelCenterY = 0.24 + panelH * 0.5;

  for (let i = 0; i < 8; i++) {
    const faceAng = (i * Math.PI) / 4;
    const fx = Math.sin(faceAng) * jApothem;
    const fz = Math.cos(faceAng) * jApothem;
    const isSouthOpen = i === 0;

    if (isSouthOpen) {
      // Flanking pierced lattice panels on either side of the 1.65m open entry archway
      const wingW = (jSideW - 1.75) * 0.5;
      for (const sgn of [-1, 1]) {
        const pGeo = new THREE.PlaneGeometry(wingW, panelH);
        const m = new THREE.Matrix4()
          .makeTranslation(fx, panelCenterY, fz)
          .multiply(new THREE.Matrix4().makeRotationY(faceAng))
          .multiply(new THREE.Matrix4().makeTranslation(sgn * (1.75 * 0.5 + wingW * 0.5), 0, 0));
        c.add(pGeo, 0, m, true);
      }
    } else {
      // Twin carved lace panels flanking center marble mullion on all 7 enclosing faces
      const halfSpan = (jSideW - 0.34) * 0.5;
      for (const sgn of [-1, 1]) {
        const pGeo = new THREE.PlaneGeometry(halfSpan, panelH);
        const m = new THREE.Matrix4()
          .makeTranslation(fx, panelCenterY, fz)
          .multiply(new THREE.Matrix4().makeRotationY(faceAng))
          .multiply(new THREE.Matrix4().makeTranslation(sgn * (halfSpan * 0.5 + 0.06), 0, 0));
        c.add(pGeo, 0, m, true);
      }
    }
  }

  // Tall pierced clerestory Jali grille suspended right in front of the sunlit south-west/south-east
  // upper clerestory arch so raking sun rays cast double-layered geometric lace across the chamber floor!
  for (const angDeg of [-45, 45, 0]) {
    const rad = THREE.MathUtils.degToRad(angDeg);
    const rWin = CHAMBER_APOTHEM - 0.45;
    const winGeo = new THREE.PlaneGeometry(4.4, 5.2);
    const wm = new THREE.Matrix4()
      .makeTranslation(Math.sin(rad) * rWin, 13.4, Math.cos(rad) * rWin)
      .multiply(new THREE.Matrix4().makeRotationY(rad + Math.PI));
    c.add(winGeo, 0, wm, true);
  }

  const built = c.build(true);
  built.translate(0, CHAMBER_FLOOR_Y, 0);
  return built;
}

/**
 * Builds the suspended ornate Cairo/Mughal bronze sanctuary lamp & suspension chain
 * hanging from the 24.5m inner dome medallion straight down above Mumtaz Mahal's cenotaph!
 */
function buildSanctuaryLampGeometry(): { bronzeGeo: THREE.BufferGeometry; glowGeo: THREE.BufferGeometry } {
  const b = new GeometryCollector();
  const lampY = 3.95; // hangs gracefully at local y = 3.95m (world y = 10.67m) right inside ?cam=interior above cenotaphs!
  const chainTopY = CHAMBER_DOME_HEIGHT - 0.18;

  // Slender bronze suspension chain rod + ornamental brass beads along length
  const chainLen = chainTopY - (lampY + 1.35);
  b.addCylinder(0.022, 0.022, chainLen, 8, 0, lampY + 1.35 + chainLen * 0.5, 0, 0);
  for (let y = lampY + 2.2; y < chainTopY - 1.0; y += 2.6) {
    const orb = new THREE.SphereGeometry(0.085, 10, 8);
    orb.translate(0, y, 0);
    b.add(orb, 0);
  }

  // Sculpted ornate Mughal bronze sanctuary lantern: lower lotus bowl + upper pierced domed canopy
  // separated around y = 0.48..0.98 so the warm glowing 2400K amber glass core shines cleanly between the 6 bronze ribs!
  const lowerBowlProfile: Array<[number, number]> = [
    [0.0, 0.015], // bottom pendant drop tip
    [0.14, 0.075],
    [0.24, 0.04],
    [0.36, 0.28], // carved lotus underside bowl
    [0.48, 0.46],
    [0.52, 0.44],
    [0.46, 0.34],
  ];
  b.add(new THREE.LatheGeometry(lowerBowlProfile.map(([y, r]) => new THREE.Vector2(r, lampY + y)), 24), 0);

  const upperCanopyProfile: Array<[number, number]> = [
    [0.94, 0.36],
    [0.98, 0.50], // scalloped upper gallery collar
    [1.06, 0.46],
    [1.18, 0.34], // domed bronze canopy
    [1.28, 0.16],
    [1.38, 0.05],
  ];
  b.add(new THREE.LatheGeometry(upperCanopyProfile.map(([y, r]) => new THREE.Vector2(r, lampY + y)), 24), 0);

  // 6 slender bronze filigree ribs framing the glowing 2400K amber lantern core
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.addCylinder(0.022, 0.022, 0.56, 6, Math.cos(a) * 0.40, lampY + 0.73, Math.sin(a) * 0.40, 0);
  }
  // Ornate horizontal bronze filigree belt ring around glowing glass waist
  const waistRing = new THREE.TorusGeometry(0.40, 0.022, 6, 24);
  waistRing.rotateX(Math.PI / 2);
  waistRing.translate(0, lampY + 0.73, 0);
  b.add(waistRing, 0);

  // Inner glowing 2400K oil sanctuary glass lantern core (visible right through the bronze filigree!)
  const glowGeo = new THREE.CylinderGeometry(0.32, 0.27, 0.48, 20);
  glowGeo.translate(0, CHAMBER_FLOOR_Y + lampY + 0.73, 0);

  const bronzeGeo = b.build(true);
  bronzeGeo.translate(0, CHAMBER_FLOOR_Y, 0);
  return { bronzeGeo, glowGeo };
}

/**
 * Builds subtle drifting golden dust motes & a soft volumetric Fresnel sunbeam shaft
 * entering from the high arched clerestory into the reverent tomb chamber.
 */
function buildDustMotesAndShaft(): {
  dustPoints: THREE.Points;
  dustMaterial: THREE.ShaderMaterial;
  sunShaftMesh: THREE.Mesh;
  sunShaftMat: THREE.ShaderMaterial;
} {
  // 1) 180 floating dust motes catching light shafts above the cenotaphs & jali screen
  const count = 180;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  let s = 1653;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const rad = Math.sqrt(rand()) * 7.8;
    const ang = rand() * Math.PI * 2;
    positions[i * 3] = Math.cos(ang) * rad;
    positions[i * 3 + 1] = CHAMBER_FLOOR_Y + 0.6 + rand() * 14.0;
    positions[i * 3 + 2] = Math.sin(ang) * rad;
    phases[i] = rand() * Math.PI * 2;
    sizes[i] = 1.6 + rand() * 2.6;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  dustGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  dustGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));

  const dustMaterial = new THREE.ShaderMaterial({
    name: 'TajChamberDustMotes',
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#ffdba4') },
      uOpacity: { value: 0.42 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      varying float vTwinkle;

      void main() {
        vec3 p = position;
        p.x += sin( uTime * 0.24 + aPhase ) * 0.35;
        p.y += sin( uTime * 0.18 + aPhase * 1.7 ) * 0.42;
        p.z += cos( uTime * 0.21 + aPhase * 1.3 ) * 0.35;
        vTwinkle = 0.45 + 0.55 * sin( uTime * 0.85 + aPhase * 3.1 );
        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp( aSize * ( 28.0 / max( -mv.z, 1.0 ) ), 1.2, 6.5 );
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vTwinkle;

      void main() {
        float d = length( gl_PointCoord - 0.5 );
        if ( d > 0.5 ) discard;
        float soft = smoothstep( 0.5, 0.08, d );
        float a = soft * soft * vTwinkle * uOpacity;
        gl_FragColor = vec4( uColor * a, a );
      }
    `,
  });

  const dustPoints = new THREE.Points(dustGeo, dustMaterial);
  dustPoints.name = 'chamber_dust_motes';
  dustPoints.frustumCulled = false;
  setStageblockMeta(dustPoints, { role: 'atmosphere', allowFloat: true, allowOverlap: true });

  // 2) Soft Fresnel volumetric sunlight shaft slanting through high arched clerestory onto Jali screen
  const shaftGeo = new THREE.CylinderGeometry(1.4, 3.6, 17.5, 24, 1, true);
  shaftGeo.translate(0, -8.75, 0);
  const sunShaftMat = new THREE.ShaderMaterial({
    name: 'TajChamberSunShaft',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#ffcf92') },
      uOpacity: { value: 0.075 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        vNormalV = normalize( normalMatrix * normal );
        vViewDir = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        float t = clamp( 1.0 - vUv.y, 0.0, 1.0 );
        float axial = smoothstep( 0.0, 0.16, t ) * pow( clamp( 1.0 - t, 0.001, 1.0 ), 1.3 );
        float edge = pow( abs( dot( normalize( vNormalV ), normalize( vViewDir ) ) ), 1.9 );
        float a = uOpacity * axial * edge;
        if ( a < 0.0005 ) discard;
        gl_FragColor = vec4( uColor * a, a );
      }
    `,
  });
  const sunShaftMesh = new THREE.Mesh(shaftGeo, sunShaftMat);
  sunShaftMesh.name = 'chamber_volumetric_shaft';
  sunShaftMesh.position.set(-5.8, CHAMBER_FLOOR_Y + 13.8, 5.4);
  sunShaftMesh.renderOrder = 6;
  setStageblockMeta(sunShaftMesh, { role: 'atmosphere', allowFloat: true, allowOverlap: true });

  return { dustPoints, dustMaterial, sunShaftMesh, sunShaftMat };
}

export function buildInteriorChamber(materials: TajMaterialPalette): InteriorChamberHandle {
  const group = new THREE.Group();
  group.name = 'hasht_bihisht_interior_chamber';

  // 1) Main Octagonal Marble Chamber + 24.5m Inner Dome + Jali Frame + Asymmetric Cenotaphs (1 draw call!)
  const chamberGeo = buildChamberMarbleGeometry();
  const chamberMesh = new THREE.Mesh(chamberGeo, materials.marble);
  chamberMesh.name = 'chamber_marble_architecture';
  chamberMesh.castShadow = true;
  chamberMesh.receiveShadow = true;
  setStageblockMeta(chamberMesh, { role: 'hero', allowOverlap: true });
  group.add(chamberMesh);

  // 2) Pierced Analytical Marble Jali Octagonal Screen Panels (1 draw call with custom shadow depth shader!)
  const jaliGeo = buildJaliScreenPanelsGeometry();
  const jaliScreenMesh = new THREE.Mesh(jaliGeo, materials.jaliScreen);
  jaliScreenMesh.name = 'chamber_pierced_jali_screen';
  jaliScreenMesh.customDepthMaterial = materials.jaliDepthMaterial;
  jaliScreenMesh.castShadow = true;
  jaliScreenMesh.receiveShadow = true;
  setStageblockMeta(jaliScreenMesh, { role: 'hero', allowOverlap: true });
  group.add(jaliScreenMesh);

  // 3) Ornate Suspended Antique Bronze Sanctuary Lamp + Glowing Core
  const { bronzeGeo, glowGeo } = buildSanctuaryLampGeometry();
  const bronzeLampMesh = new THREE.Mesh(bronzeGeo, materials.bronze);
  bronzeLampMesh.name = 'chamber_bronze_sanctuary_lamp';
  bronzeLampMesh.castShadow = true;
  bronzeLampMesh.receiveShadow = true;
  setStageblockMeta(bronzeLampMesh, { role: 'prop', allowFloat: true, allowOverlap: true });
  group.add(bronzeLampMesh);

  const lampGlowMesh = new THREE.Mesh(glowGeo, materials.lampGlow);
  lampGlowMesh.name = 'chamber_lamp_flame_core';
  lampGlowMesh.castShadow = false;
  lampGlowMesh.receiveShadow = false;
  setStageblockMeta(lampGlowMesh, { role: 'prop', allowFloat: true, allowOverlap: true });
  group.add(lampGlowMesh);

  // 4) Floating Dust Motes & Soft Volumetric Sunbeam Shaft
  const { dustPoints, dustMaterial, sunShaftMesh, sunShaftMat } = buildDustMotesAndShaft();
  group.add(dustPoints);
  group.add(sunShaftMesh);

  // 5) Motivated Interior Lighting Rig:
  //    A) Suspended 2400K Warm Bronze Sanctuary Lamp PointLight directly above Mumtaz Mahal's cenotaph
  const lampPointLight = new THREE.PointLight('#ff9236', 16.0, 24.0, 1.75);
  lampPointLight.name = 'chamber_sanctuary_lamp_light';
  lampPointLight.position.set(0, CHAMBER_FLOOR_Y + 4.65, 0);
  lampPointLight.castShadow = false;
  group.add(lampPointLight);

  //    B) Cool 7500K Sky Fill entering through upper arched clerestory alcoves (rich warm-vs-cool contrast!)
  const coolSkyNorth = new THREE.PointLight('#7eb8ff', 15.0, 34.0, 1.35);
  coolSkyNorth.position.set(3.4, CHAMBER_FLOOR_Y + 14.5, -7.8);
  coolSkyNorth.castShadow = false;
  group.add(coolSkyNorth);

  const coolSkyEast = new THREE.PointLight('#88c0ff', 10.5, 30.0, 1.45);
  coolSkyEast.position.set(8.0, CHAMBER_FLOOR_Y + 11.2, 2.8);
  coolSkyEast.castShadow = false;
  group.add(coolSkyEast);

  //    C) High-Precision Sun-Portal SpotLight elevated cleanly at high clerestory arch (zero screen-post hotspot!)
  //       Projects long razor-sharp geometric 8-pointed star Jali lace shadows across floor & both cenotaphs!
  const sunSpotLight = new THREE.SpotLight('#ffd29a', 92.0, 38.0, 0.64, 0.34, 1.25);
  sunSpotLight.name = 'chamber_jali_sun_portal';
  sunSpotLight.position.set(-9.4, CHAMBER_FLOOR_Y + 8.4, 6.8);
  sunSpotLight.target.position.set(1.2, CHAMBER_FLOOR_Y + 0.1, -1.8);
  sunSpotLight.castShadow = false;
  sunSpotLight.shadow.mapSize.set(2048, 2048);
  sunSpotLight.shadow.camera.near = 2.0;
  sunSpotLight.shadow.camera.far = 32.0;
  sunSpotLight.shadow.bias = -0.00016;
  sunSpotLight.shadow.normalBias = 0.015;
  sunSpotLight.shadow.radius = 1.3;
  group.add(sunSpotLight);
  group.add(sunSpotLight.target);

  // Orient volumetric shaft along the sun-portal vector
  const shaftDir = new THREE.Vector3()
    .subVectors(sunSpotLight.position, sunSpotLight.target.position)
    .normalize();
  const upVec = new THREE.Vector3(0, 1, 0);
  sunShaftMesh.position.set(-6.4, CHAMBER_FLOOR_Y + 11.8, 4.6);
  sunShaftMesh.quaternion.setFromUnitVectors(upVec, shaftDir);

  // Portal-culled by default when outdoors in the gardens!
  group.visible = false;
  let baseLampIntensity = 19.0;

  function setInteriorVisibility(
    interiorFactor: number,
    nearChamber: boolean,
    tod: TimeOfDaySample,
  ): void {
    group.visible = nearChamber;
    if (!nearChamber) {
      sunSpotLight.castShadow = false;
      return;
    }

    const dayBoost = 1.0 - tod.nightFactor * 0.65;
    // Rotate sun portal smoothly from SE (dawn) -> SW (dusk) high in the clerestory arch (zero screen-post hotspot!)
    const azSide = THREE.MathUtils.lerp(8.8, -9.4, THREE.MathUtils.clamp(tod.t / 0.78, 0, 1));
    const elY = THREE.MathUtils.lerp(6.8, 9.6, Math.sin(Math.min(tod.t / 0.75, 1.0) * Math.PI));
    sunSpotLight.position.set(azSide, CHAMBER_FLOOR_Y + elY, 6.6);
    sunSpotLight.target.position.set(-azSide * 0.18, CHAMBER_FLOOR_Y + 0.05, -1.4);
    sunSpotLight.target.updateMatrixWorld();

    sunSpotLight.color.copy(tod.sunColor).lerp(new THREE.Color('#ffd8aa'), (1 - tod.nightFactor) * 0.28);
    // Ramp interior Jali sun-portal smoothly from 0 -> full with shadows already enabled (zero threshold shadow pop!)
    const spotFade = THREE.MathUtils.smoothstep(interiorFactor, 0.02, 0.72);
    sunSpotLight.intensity = THREE.MathUtils.lerp(105.0, 38.0, tod.nightFactor) * spotFade;
    sunSpotLight.castShadow = interiorFactor > 0.015;

    // Cool 7500K sky fill entering high arches vs warm 2400K suspended bronze sanctuary lamp
    coolSkyNorth.intensity = 15.5 * dayBoost * (0.35 + 0.65 * interiorFactor);
    coolSkyEast.intensity = 10.5 * dayBoost * (0.35 + 0.65 * interiorFactor);

    baseLampIntensity = THREE.MathUtils.lerp(17.5, 25.0, tod.nightFactor) * (0.35 + 0.65 * interiorFactor);
    lampPointLight.intensity = baseLampIntensity;

    // Align subtle volumetric sun shaft along active sun portal vector
    shaftDir.subVectors(sunSpotLight.position, sunSpotLight.target.position).normalize();
    sunShaftMesh.position.set(azSide * 0.88, CHAMBER_FLOOR_Y + elY + 2.5, 5.6);
    sunShaftMesh.quaternion.setFromUnitVectors(upVec, shaftDir);
    sunShaftMat.uniforms.uColor.value.copy(sunSpotLight.color);
    sunShaftMat.uniforms.uOpacity.value = 0.058 * (1.0 - tod.nightFactor * 0.6) * interiorFactor;
    dustMaterial.uniforms.uColor.value.copy(sunSpotLight.color).lerp(new THREE.Color('#ffd294'), 0.45);
    dustMaterial.uniforms.uOpacity.value = 0.52 * interiorFactor;
  }

  function update(_dt: number, elapsed: number): void {
    if (!group.visible) return;
    dustMaterial.uniforms.uTime.value = elapsed;
    // Gentle candle breath on the 2400K sanctuary lamp (non-compounding!)
    const flicker = 1.0 + Math.sin(elapsed * 3.1) * 0.025 + Math.sin(elapsed * 7.3) * 0.015;
    lampPointLight.intensity = baseLampIntensity * flicker;
  }

  return {
    group,
    chamberMesh,
    jaliScreenMesh,
    bronzeLampMesh,
    lampGlowMesh,
    sunSpotLight,
    lampPointLight,
    setInteriorVisibility,
    update,
    dispose() {
      chamberGeo.dispose();
      jaliGeo.dispose();
      bronzeGeo.dispose();
      glowGeo.dispose();
      dustPoints.geometry.dispose();
      dustMaterial.dispose();
      sunShaftMesh.geometry.dispose();
      sunShaftMat.dispose();
    },
  };
}
