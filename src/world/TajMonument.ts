import * as THREE from 'three';
import { setStageblockMeta } from '@stageblock/layout';
import type { TajMaterialPalette } from '../materials/TajMaterials';
import {
  GeometryCollector,
  TAG_CALLIGRAPHY,
  TAG_CHEVRON,
  TAG_COURTYARD_SLAB,
  TAG_DADO_RELIEF,
  TAG_DARK_BAND,
  TAG_JALI,
  TAG_MARBLE,
  TAG_PARAPET_FRIEZE,
  TAG_PIETRA_DURA,
  TAG_VAULT_RIB,
  createArchMoldingGeometry,
  createBulbousDomeGeometry,
  createKalashaFinialGeometry,
  createLotusCollarGeometry,
  createMughalArchSpandrelGeometry,
  createRibbedHalfDomeVaultGeometry,
} from './geomUtils';

export const PLINTH_WIDTH = 95.0;
export const PLINTH_HEIGHT = 6.7;
export const MAUSOLEUM_WIDTH = 57.0;
export const MAUSOLEUM_HALF = MAUSOLEUM_WIDTH * 0.5; // 28.5m
export const MAUSOLEUM_ROOF_Y = PLINTH_HEIGHT + 24.8; // 31.5m world Y

export interface TajMonumentHandle {
  group: THREE.Group;
  plinthMesh: THREE.Mesh;
  mausoleumMesh: THREE.Mesh;
  minaretsMesh: THREE.InstancedMesh;
  chhatrisMesh: THREE.InstancedMesh;
  finialsMesh: THREE.Mesh;
  shadowCasters: THREE.Object3D[];
  dispose(): void;
}

/**
 * Builds one recessed Mughal arched alcove (facade spandrel + arch trim + ribbed half-dome vault
 * + side alcove cheek walls + rear wall with recessed dark Jali lattice window).
 * Local origin: centered in X, bottom at y = 0, front facade plane at z = 0 (recedes toward -Z).
 */
function addRecessedArchAlcove(
  collector: GeometryCollector,
  opts: {
    bayWidth: number;
    bayHeight: number;
    archWidth: number;
    springY: number;
    apexY: number;
    recessDepth: number;
    spandrelThickness: number;
    jaliWindows: Array<{ w: number; h: number; yBase: number; arched?: boolean; walkableOpening?: boolean }>;
    spandrelTag?: number;
    addDadoPanels?: boolean;
    matrix?: THREE.Matrix4;
  },
): void {
  const local = new GeometryCollector();
  const {
    bayWidth,
    bayHeight,
    archWidth,
    springY,
    apexY,
    recessDepth,
    spandrelThickness,
    jaliWindows,
    spandrelTag = TAG_PIETRA_DURA,
    addDadoPanels = false,
  } = opts;

  const ahw = archWidth * 0.5;
  const sidePillarW = Math.max(0.2, (bayWidth - archWidth) * 0.5);

  // 1) Front spandrel arch wall (front face at z = 0, receding to z = -spandrelThickness)
  const spandrelGeo = createMughalArchSpandrelGeometry(
    bayWidth,
    bayHeight,
    archWidth,
    springY,
    apexY,
    spandrelThickness,
    16,
  );
  spandrelGeo.translate(0, 0, -spandrelThickness * 0.5);
  local.add(spandrelGeo, spandrelTag);

  // 2) Molded rope/cable trim around arch opening
  const trimGeo = createArchMoldingGeometry(
    archWidth,
    springY,
    apexY,
    Math.max(0.08, archWidth * 0.011),
    18,
  );
  trimGeo.translate(0, 0, 0.03);
  local.add(trimGeo, TAG_MARBLE);

  // 3) Ribbed pointed half-dome vault soffit cleanly tucked behind front spandrel bevel (zero apex slit!)
  const vaultDepth = Math.max(0.6, recessDepth - spandrelThickness * 0.65);
  const vaultGeo = createRibbedHalfDomeVaultGeometry(
    archWidth + 0.08,
    springY,
    apexY + 0.06,
    vaultDepth,
    14,
    7,
  );
  vaultGeo.translate(0, 0, -spandrelThickness * 0.65);
  local.add(vaultGeo, TAG_VAULT_RIB);

  // 4) Recessed side alcove cheek walls cleanly BEHIND front spandrel (zero coplanar z-fighting!)
  const sideWallDepth = Math.max(0.2, recessDepth - spandrelThickness);
  const sideWallMidZ = -spandrelThickness - sideWallDepth * 0.5;
  const sideWallX = ahw + sidePillarW * 0.5 + 0.02;
  local.addBox(Math.max(0.1, sidePillarW - 0.04), bayHeight, sideWallDepth, -sideWallX, bayHeight * 0.5, sideWallMidZ, TAG_MARBLE);
  local.addBox(Math.max(0.1, sidePillarW - 0.04), bayHeight, sideWallDepth, sideWallX, bayHeight * 0.5, sideWallMidZ, TAG_MARBLE);

  // Inner alcove floor ledge (skipped if open walkable doorway threshold!)
  const walkableWin = jaliWindows.find((w) => w.walkableOpening);
  if (!walkableWin) {
    local.addBox(archWidth + 0.2, 0.26, recessDepth, 0, 0.13, -recessDepth * 0.5, TAG_MARBLE);
  }

  // Recessed angled inner splay panels (signature Taj octagonal niche interior)
  const splayW = recessDepth * 0.65;
  const splayH = springY + 0.4;
  for (const side of [-1, 1]) {
    const splayGeo = new THREE.BoxGeometry(0.28, splayH, splayW);
    const sm = new THREE.Matrix4();
    sm.makeRotationY(side * -0.32);
    sm.setPosition(side * (ahw - 0.35), splayH * 0.5, -recessDepth * 0.52);
    local.add(splayGeo, TAG_VAULT_RIB, sm);

    // Carved floral marble dado relief panels lining the lower 2.4m entrance jambs & splays!
    if (addDadoPanels) {
      const dadoGeo = new THREE.BoxGeometry(0.14, 2.35, 1.95);
      const dm = new THREE.Matrix4();
      dm.makeRotationY(side * -0.32);
      dm.setPosition(side * (ahw - 0.52), 1.32, -recessDepth * 0.52);
      local.add(dadoGeo, TAG_DADO_RELIEF, dm);
      // Front-facing dado relief panel flanking the lower doorway on the back wall
      local.addBox(2.25, 2.35, 0.14, side * (archWidth * 0.31), 1.32, -recessDepth + 0.14, TAG_DADO_RELIEF);
    }
  }

  // 5) Back wall at z = -recessDepth (pierced cleanly if walkableOpening is set!)
  if (walkableWin) {
    const openW = walkableWin.w * 0.86; // ~4.47m walkable clear width
    const openH = walkableWin.h * 0.90; // ~7.38m clear height
    const sideBackW = Math.max(0.5, (bayWidth - openW) * 0.5);
    // Left & right back wall segments flanking the walkable doorway
    local.addBox(sideBackW, openH, 0.48, -(openW * 0.5 + sideBackW * 0.5), openH * 0.5, -recessDepth - 0.18, TAG_MARBLE);
    local.addBox(sideBackW, openH, 0.48, openW * 0.5 + sideBackW * 0.5, openH * 0.5, -recessDepth - 0.18, TAG_MARBLE);
    // Upper back wall above the walkable doorway
    const upperH = bayHeight - openH;
    local.addBox(bayWidth, upperH, 0.48, 0, openH + upperH * 0.5, -recessDepth - 0.18, TAG_MARBLE);
  } else {
    local.addBox(bayWidth, bayHeight, 0.45, 0, bayHeight * 0.5, -recessDepth - 0.18, TAG_MARBLE);
  }

  // 6) Carved recessed Mughal Jali lattice windows / doorways centered in back wall
  for (const win of jaliWindows) {
    const wy = win.yBase;
    if (win.walkableOpening) {
      // Open carved arched doorway surround leading straight into the vaulted chamber corridor!
      const surround = createMughalArchSpandrelGeometry(
        win.w + 0.95,
        win.h + 0.72,
        win.w * 0.86,
        win.h * 0.56,
        win.h * 0.94,
        0.42,
        14,
      );
      surround.translate(0, wy, -recessDepth + 0.16);
      local.add(surround, TAG_PIETRA_DURA);
    } else if (win.arched) {
      // Recessed dark jali panel sized strictly inside the pointed arch cavity (zero corner poke!)
      const jaliH = win.h * 0.84;
      local.addBox(win.w * 0.84, jaliH, 0.16, 0, wy + jaliH * 0.5, -recessDepth + 0.02, TAG_JALI);
      // Carved arch surround framing the jali doorway
      const surround = createMughalArchSpandrelGeometry(
        win.w + 0.85,
        win.h + 0.65,
        win.w * 0.86,
        win.h * 0.54,
        win.h * 0.96,
        0.34,
        12,
      );
      surround.translate(0, wy, -recessDepth + 0.18);
      local.add(surround, TAG_PIETRA_DURA);
    } else {
      // Rectangular dark recessed jali lattice window with molded stone sill & lintel
      local.addBox(win.w, win.h, 0.22, 0, wy + win.h * 0.5, -recessDepth + 0.06, TAG_JALI);
      local.addBox(win.w + 0.42, 0.22, 0.36, 0, wy - 0.08, -recessDepth + 0.14, TAG_MARBLE);
      local.addBox(win.w + 0.42, 0.24, 0.36, 0, wy + win.h + 0.08, -recessDepth + 0.14, TAG_MARBLE);
    }
  }

  const built = local.build(true);
  collector.addPreservingTags(built, opts.matrix, true);
}

/**
 * Adds a slender fluted/chevron-inlaid engaged guldasta pinnacle shaft + sculpted lotus capital.
 * Returns the world/local top position for placing a gilded brass finial tip.
 */
function addGuldastaShaft(
  collector: GeometryCollector,
  finialCollector: GeometryCollector,
  x: number,
  yBottom: number,
  yTop: number,
  z: number,
  radius: number,
  finialHeight: number,
): void {
  const shaftH = yTop - yBottom;
  // Octagonal chevron-inlaid shaft
  collector.addCylinder(radius * 0.92, radius, shaftH, 8, x, yBottom + shaftH * 0.5, z, TAG_CHEVRON, Math.PI / 8);

  // Molded ring bands along pinnacle top
  collector.addCylinder(radius * 1.32, radius * 1.05, 0.34, 12, x, yTop - 0.55, z, TAG_MARBLE);
  // Sculpted flared lotus capital (padmakosha bud)
  const capPts = [
    new THREE.Vector2(radius * 0.92, 0),
    new THREE.Vector2(radius * 1.48, 0.42),
    new THREE.Vector2(radius * 1.62, 0.78),
    new THREE.Vector2(radius * 1.15, 1.18),
    new THREE.Vector2(radius * 0.32, 1.55),
    new THREE.Vector2(0.02, 1.72),
  ];
  const capGeo = new THREE.LatheGeometry(capPts, 14);
  capGeo.translate(x, yTop, z);
  collector.add(capGeo, TAG_MARBLE);

  // Brass spire tip above lotus bud
  const fin = createKalashaFinialGeometry(finialHeight, false);
  fin.translate(x, yTop + 1.62, z);
  finialCollector.add(fin, 0);
}

/**
 * Builds the 95m x 95m x 6.7m white Makrana marble plinth with recessed blind-arch niches
 * along all 4 skirts, cornice molding, courtyard paving, terrace balustrade, and chamfered
 * south ceremonial stairway.
 */
function buildPlinthGeometry(): THREE.BufferGeometry {
  const root = new GeometryCollector();
  const half = PLINTH_WIDTH * 0.5; // 47.5m

  // 1) Solid core plinth block recessed deeper (0.68m) so blind-arch niches cast crisp dark architectural shadows at 150m!
  root.addBox(PLINTH_WIDTH - 1.36, PLINTH_HEIGHT - 0.16, PLINTH_WIDTH - 1.36, 0, (PLINTH_HEIGHT - 0.16) * 0.5, 0, TAG_MARBLE);

  // 2) Upper marble courtyard paving slabs (y = 6.70m)
  root.addBox(PLINTH_WIDTH - 0.36, 0.18, PLINTH_WIDTH - 0.36, 0, PLINTH_HEIGHT - 0.09, 0, TAG_COURTYARD_SLAB);

  // 3) Four-fold symmetrical plinth skirt with 11 deeply articulated recessed blind-arch niches per face (Photo 1 & 2!)
  const sideCollector = new GeometryCollector();
  const bayCount = 11;
  const usableSpan = PLINTH_WIDTH - 3.6;
  const bayW = usableSpan / bayCount; // ~8.31m per bay

  // Continuous base dado molding & deeper overhanging upper cornice molding casting crisp shadow line!
  sideCollector.addBox(PLINTH_WIDTH + 0.42, 0.62, 0.74, 0, 0.31, half - 0.16, TAG_MARBLE);
  sideCollector.addBox(PLINTH_WIDTH + 0.95, 0.38, 1.02, 0, PLINTH_HEIGHT - 0.19, half - 0.06, TAG_MARBLE);
  sideCollector.addBox(PLINTH_WIDTH + 0.52, 0.16, 0.62, 0, PLINTH_HEIGHT - 0.54, half - 0.22, TAG_DARK_BAND);

  for (let i = 0; i < bayCount; i++) {
    const bx = -usableSpan * 0.5 + (i + 0.5) * bayW;
    // Recessed pointed blind arch frame proud of plinth core (0.62m depth for real shadow pocket!)
    const nicheGeo = createMughalArchSpandrelGeometry(
      bayW - 0.26,
      4.95,
      bayW - 1.65,
      2.65,
      4.42,
      0.58,
      10,
    );
    nicheGeo.translate(bx, 0.62, half - 0.29);
    sideCollector.add(nicheGeo, TAG_MARBLE);

    // Sculpted proud vertical pilaster pier & inner frame molding between blind-arch panels
    sideCollector.addBox(0.46, 5.58, 0.72, bx - bayW * 0.5, 3.38, half - 0.16, TAG_MARBLE);
    // Thin dark inlaid vertical framing rib along each pilaster for crisp Photo-2 architectural rhythm
    sideCollector.addBox(0.08, 5.20, 0.76, bx - bayW * 0.5, 3.32, half - 0.15, TAG_DARK_BAND);
    // Recessed panel top frieze rectangle above each blind arch (like Photo 2!)
    sideCollector.addBox(bayW - 0.72, 0.58, 0.26, bx, 5.84, half - 0.34, TAG_PARAPET_FRIEZE);
  }
  sideCollector.addBox(0.46, 5.58, 0.72, usableSpan * 0.5, 3.38, half - 0.16, TAG_MARBLE);
  sideCollector.addBox(0.08, 5.20, 0.76, usableSpan * 0.5, 3.32, half - 0.15, TAG_DARK_BAND);

  // Corner massive plinth quoins
  sideCollector.addBox(2.0, PLINTH_HEIGHT, 2.0, half - 0.9, PLINTH_HEIGHT * 0.5, half - 0.9, TAG_MARBLE);

  root.addFourFoldSymmetry(sideCollector);

  // 4) Low carved marble terrace parapet railing (y = 6.70..7.55m), broken open at south stairs x in [-6.0, +6.0]
  const railH = 0.86;
  const railT = 0.32;
  const railY = PLINTH_HEIGHT + railH * 0.5;
  const railInset = half - 0.35;
  // North, East, West continuous rails
  root.addBox(PLINTH_WIDTH - 0.7, railH, railT, 0, railY, -railInset, TAG_PARAPET_FRIEZE);
  root.addBox(railT, railH, PLINTH_WIDTH - 0.7, -railInset, railY, 0, TAG_PARAPET_FRIEZE);
  root.addBox(railT, railH, PLINTH_WIDTH - 0.7, railInset, railY, 0, TAG_PARAPET_FRIEZE);
  // South rail split around the central stairway opening [-6.0, +6.0]
  const southRailSpan = half - 0.35 - 6.0; // 41.15m
  root.addBox(southRailSpan, railH, railT, -(6.0 + southRailSpan * 0.5), railY, railInset, TAG_PARAPET_FRIEZE);
  root.addBox(southRailSpan, railH, railT, 6.0 + southRailSpan * 0.5, railY, railInset, TAG_PARAPET_FRIEZE);
  // Crisp marble rail coping cap
  root.addBox(PLINTH_WIDTH - 0.5, 0.14, railT + 0.16, 0, PLINTH_HEIGHT + railH + 0.05, -railInset, TAG_MARBLE);
  root.addBox(railT + 0.16, 0.14, PLINTH_WIDTH - 0.5, -railInset, PLINTH_HEIGHT + railH + 0.05, 0, TAG_MARBLE);
  root.addBox(railT + 0.16, 0.14, PLINTH_WIDTH - 0.5, railInset, PLINTH_HEIGHT + railH + 0.05, 0, TAG_MARBLE);
  root.addBox(southRailSpan + 0.15, 0.14, railT + 0.16, -(6.0 + southRailSpan * 0.5), PLINTH_HEIGHT + railH + 0.05, railInset, TAG_MARBLE);
  root.addBox(southRailSpan + 0.15, 0.14, railT + 0.16, 6.0 + southRailSpan * 0.5, PLINTH_HEIGHT + railH + 0.05, railInset, TAG_MARBLE);

  // 5) Ceremonial South Chamfered Stairway ascending from garden forecourt (z = 59.3m, y = 0.0) to terrace (z = 47.5m, y = 6.70m)
  const stairW = 10.6;
  const totalSteps = 28;
  const zTop = half; // 47.5m
  const zBottom = 59.1; // 11.6m run
  const runTotal = zBottom - zTop;
  const stepDepth = runTotal / totalSteps;
  const stepRise = PLINTH_HEIGHT / totalSteps;

  for (let s = 0; s < totalSteps; s++) {
    const stepTopY = (s + 1) * stepRise;
    const zCenter = zBottom - (s + 0.5) * stepDepth;
    // Solid stepped core block resting cleanly on y = 0 so zero gap beneath stairs!
    const depthExtra = s === totalSteps - 1 ? 0.8 : 0.12;
    root.addBox(stairW, stepTopY, stepDepth + depthExtra, 0, stepTopY * 0.5, zCenter, TAG_MARBLE);
  }

  // Broad lower marble threshold step meeting the garden walkway cleanly
  root.addBox(stairW + 3.4, 0.22, 1.4, 0, 0.11, zBottom + 0.55, TAG_MARBLE);

  // Chamfered / splayed stepped side cheek walls flanking the south stairway
  for (const side of [-1, 1]) {
    const cheekX = side * (stairW * 0.5 + 0.72);
    // Stepped cheek wall rising in 5 monumental architectural tiers
    const tiers = 5;
    for (let t = 0; t < tiers; t++) {
      const frac0 = t / tiers;
      const frac1 = (t + 1) / tiers;
      const tz0 = THREE.MathUtils.lerp(zBottom + 0.5, zTop - 0.2, frac0);
      const tz1 = THREE.MathUtils.lerp(zBottom + 0.5, zTop - 0.2, frac1);
      const tLen = Math.abs(tz0 - tz1) + 0.15;
      const tMidZ = (tz0 + tz1) * 0.5;
      const tH = THREE.MathUtils.lerp(1.35, PLINTH_HEIGHT + 1.05, frac1);
      root.addBox(1.42, tH, tLen, cheekX, tH * 0.5, tMidZ, TAG_MARBLE);
      // Molded cap + dark inlay trim stripe proudly offset on all faces (zero z-fighting!)
      root.addBox(1.58, 0.16, tLen + 0.14, cheekX, tH + 0.08, tMidZ, TAG_MARBLE);
      root.addBox(1.50, 0.11, tLen + 0.08, cheekX, tH - 0.22, tMidZ, TAG_DARK_BAND);
    }
    // Chamfered outward terminal newel pier at foot of stairs
    const newelGeo = new THREE.CylinderGeometry(0.92, 1.04, 1.65, 8);
    newelGeo.rotateY(Math.PI / 8);
    newelGeo.translate(side * (stairW * 0.5 + 0.92), 0.825, zBottom + 0.65);
    root.add(newelGeo, TAG_MARBLE);
  }

  return root.build(true);
}

/**
 * Builds the entire 57m x 57m chamfered Baghdadi octagon mausoleum body, towering 33m pishtaqs,
 * two-story stacked side iwans, chamfered corner niches, engaged chevron guldastas, rooftop
 * crenellated parapet, high cylindrical drum (gardan), pinched-neck bulbous double dome, and
 * sculpted inverted lotus petal collar — merged into ONE draw call via 4-axis qarina symmetry!
 */
function buildMausoleumAndDomeGeometry(finialCollector: GeometryCollector): THREE.BufferGeometry {
  const root = new GeometryCollector();
  const H_MAIN = 24.8; // flanking roof height above plinth terrace
  const H_PISHTAQ = 33.0; // towering central pishtaq portal above terrace
  const HALF = MAUSOLEUM_HALF; // 28.5m
  const CHAMFER = 6.8; // 45-degree corner chamfer cut
  const CARDINAL_HALF = HALF - CHAMFER; // 21.7m

  // 1) Hollow Baghdadi Octagon structural core enclosing the 24.5m tall Hasht-Bihisht octagonal chamber!
  //    Upper masonry ring (y = 7.6..24.6m) wraps solidly around the inner octagon void (r = 11.45m);
  //    Lower masonry collar (y = 0..7.6m) leaves the South walkable entrance corridor (x in [-2.3, +2.3], z > 10m) open!
  const cHalf = HALF - 6.4; // 22.1m
  const cCut = CHAMFER - 2.6;
  const innerOctR = 11.55;

  const makeOuterOctShape = (): THREE.Shape => {
    const s = new THREE.Shape();
    s.moveTo(-cHalf + cCut, -cHalf);
    s.lineTo(cHalf - cCut, -cHalf);
    s.lineTo(cHalf, -cHalf + cCut);
    s.lineTo(cHalf, cHalf - cCut);
    s.lineTo(cHalf - cCut, cHalf);
    s.lineTo(-cHalf + cCut, cHalf);
    s.lineTo(-cHalf, cHalf - cCut);
    s.lineTo(-cHalf, -cHalf + cCut);
    s.closePath();
    return s;
  };

  // Upper closed masonry ring above doorway (y = 7.5..24.6m) with central octagonal void for chamber dome
  const upperCoreShape = makeOuterOctShape();
  const innerHole = new THREE.Path();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const hx = Math.cos(a) * innerOctR;
    const hy = Math.sin(a) * innerOctR;
    if (i === 0) innerHole.moveTo(hx, hy);
    else innerHole.lineTo(hx, hy);
  }
  innerHole.closePath();
  upperCoreShape.holes.push(innerHole);

  const upperCoreGeo = new THREE.ExtrudeGeometry(upperCoreShape, { depth: H_MAIN - 7.7, bevelEnabled: false });
  upperCoreGeo.rotateX(-Math.PI / 2);
  upperCoreGeo.translate(0, 7.5, 0);
  root.add(upperCoreGeo, TAG_MARBLE);

  // Lower masonry mass (y = 0..7.5m) with open South vaulted doorway corridor (x in [-2.35, +2.35], z > 0)
  // NOTE: rotateX(-PI/2) maps shape (x, y) -> world (x, z = -y), so world +Z (South) corresponds to shape -Y!
  const lowerCoreShape = new THREE.Shape();
  const doorHalf = 2.32;
  // Trace clockwise outside around the C-collar opening cleanly on shape -Y (world South +Z)
  lowerCoreShape.moveTo(doorHalf, -cHalf);
  lowerCoreShape.lineTo(cHalf - cCut, -cHalf);
  lowerCoreShape.lineTo(cHalf, -cHalf + cCut);
  lowerCoreShape.lineTo(cHalf, cHalf - cCut);
  lowerCoreShape.lineTo(cHalf - cCut, cHalf);
  lowerCoreShape.lineTo(-cHalf + cCut, cHalf);
  lowerCoreShape.lineTo(-cHalf, cHalf - cCut);
  lowerCoreShape.lineTo(-cHalf, -cHalf + cCut);
  lowerCoreShape.lineTo(-cHalf + cCut, -cHalf);
  lowerCoreShape.lineTo(-doorHalf, -cHalf);
  // Step inward along left tunnel wall into inner octagon (world +Z -> shape -Y = -10.67)
  lowerCoreShape.lineTo(-doorHalf, -10.67);
  // Trace inner octagonal void counter-clockwise from South-West to South-East
  const octPts: Array<[number, number]> = [
    [-4.42, -10.67],
    [-10.67, -4.42],
    [-10.67, 4.42],
    [-4.42, 10.67],
    [4.42, 10.67],
    [10.67, 4.42],
    [10.67, -4.42],
    [4.42, -10.67],
  ];
  for (const [ox, oy] of octPts) {
    lowerCoreShape.lineTo(ox, oy);
  }
  lowerCoreShape.lineTo(doorHalf, -10.67);
  lowerCoreShape.closePath();

  const lowerCoreGeo = new THREE.ExtrudeGeometry(lowerCoreShape, { depth: 7.55, bevelEnabled: false });
  lowerCoreGeo.rotateX(-Math.PI / 2);
  root.add(lowerCoreGeo, TAG_MARBLE);

  // Carved marble South entry corridor lining (z = +10.8m to +23.4m) with dado floral relief panels & pointed ceiling
  const tunnelLen = 12.8;
  const tunnelMidZ = 17.1;
  for (const side of [-1, 1]) {
    // Lower carved dado relief panels along both sides of the entry passage
    for (let k = 0; k < 4; k++) {
      const pz = 12.2 + k * 2.95;
      root.addBox(0.14, 2.35, 2.55, side * 2.26, 1.25, pz, TAG_DADO_RELIEF);
    }
    // Molded dado cap rail running length of entry corridor
    root.addBox(0.22, 0.16, tunnelLen, side * 2.24, 2.50, tunnelMidZ, TAG_MARBLE);
  }
  // Pointed barrel-vaulted ceiling over South entry passage (y = 6.2..7.5m) + recessed deep shadow alcove backing
  root.addBox(4.8, 0.35, tunnelLen, 0, 7.38, tunnelMidZ, TAG_VAULT_RIB);
  // Subtle dark shadowed threshold screen inside upper corridor mouth so exterior distant views read deep mystery
  // (actual lower chamber at z < 11.5m opens seamlessly into the walkable Hasht-Bihisht tomb chamber!)
  for (const side of [-1, 1]) {
    root.addBox(0.14, 4.8, tunnelLen - 0.4, side * 2.24, 4.9, tunnelMidZ, TAG_VAULT_RIB);
  }

  // Flat marble roof terrace deck closing top of mausoleum around central drum (y = 24.8m)
  const roofShape = new THREE.Shape();
  const rHalf = HALF - 0.15;
  roofShape.moveTo(-rHalf + CHAMFER, -rHalf);
  roofShape.lineTo(rHalf - CHAMFER, -rHalf);
  roofShape.lineTo(rHalf, -rHalf + CHAMFER);
  roofShape.lineTo(rHalf, rHalf - CHAMFER);
  roofShape.lineTo(rHalf - CHAMFER, rHalf);
  roofShape.lineTo(-rHalf + CHAMFER, rHalf);
  roofShape.lineTo(-rHalf, rHalf - CHAMFER);
  roofShape.lineTo(-rHalf, -rHalf + CHAMFER);
  roofShape.closePath();
  // Cut circular hole under main drum so 24.5m inner chamber dome rises freely inside the double dome!
  const roofDomeHole = new THREE.Path();
  roofDomeHole.absarc(0, 0, 10.4, 0, Math.PI * 2, true);
  roofShape.holes.push(roofDomeHole);
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 0.75, bevelEnabled: false });
  roofGeo.rotateX(-Math.PI / 2);
  roofGeo.translate(0, H_MAIN - 0.75, 0);
  root.add(roofGeo, TAG_COURTYARD_SLAB);

  // 2) Build ALL FOUR 90° facade quadrants (South i=0 has open walkable central doorway into Hasht-Bihisht chamber;
  //    East/North/West i=1..3 have carved recessed arched Jali doors — all merged into 1 single draw call!)
  const pW = 21.2;
  const pZ = HALF + 0.65; // projects 0.65m proud of side bays
  const calligW = 1.38;
  const pishtaqInnerW = pW - calligW * 2.0; // 18.44m
  const pishtaqInnerH = H_PISHTAQ - 1.55 - calligW; // 30.07m
  const sideBayW = CARDINAL_HALF - pW * 0.5; // 11.1m
  const chamWidth = CHAMFER * Math.SQRT2; // 9.617m
  const chamMid = HALF - CHAMFER * 0.5; // 25.1m

  for (let quadIdx = 0; quadIdx < 4; quadIdx++) {
    const isSouthFace = quadIdx === 0;
    const quadCollector = new GeometryCollector();
    const quadFinials = new GeometryCollector();

    // --- A) CENTRAL TOWERING PISHTAQ (21.2m wide x 33.0m tall, proud at z = +29.15m) ---
    // Outer rectangular Thuluth black-marble calligraphic frame (left jamb, right jamb, top lintel)
    quadCollector.addBox(calligW, H_PISHTAQ - 1.55, 0.72, -(pW * 0.5 - calligW * 0.5), (H_PISHTAQ - 1.55) * 0.5, pZ - 0.34, TAG_CALLIGRAPHY);
    quadCollector.addBox(calligW, H_PISHTAQ - 1.55, 0.72, pW * 0.5 - calligW * 0.5, (H_PISHTAQ - 1.55) * 0.5, pZ - 0.34, TAG_CALLIGRAPHY);
    const topCalligGeo = new THREE.BoxGeometry(calligW, pW - 0.2, 0.72);
    topCalligGeo.rotateZ(Math.PI / 2);
    topCalligGeo.translate(0, H_PISHTAQ - 1.55 - calligW * 0.5, pZ - 0.34);
    quadCollector.add(topCalligGeo, TAG_CALLIGRAPHY);

    // Solid side return cheeks & rear attic parapet wall
    quadCollector.addBox(0.9, H_PISHTAQ - 1.2, 1.8, -pW * 0.5 + 0.2, (H_PISHTAQ - 1.2) * 0.5, pZ - 1.15, TAG_MARBLE);
    quadCollector.addBox(0.9, H_PISHTAQ - 1.2, 1.8, pW * 0.5 - 0.2, (H_PISHTAQ - 1.2) * 0.5, pZ - 1.15, TAG_MARBLE);
    quadCollector.addBox(pW, H_PISHTAQ - H_MAIN + 0.8, 3.6, 0, H_MAIN + (H_PISHTAQ - H_MAIN) * 0.5 - 0.3, pZ - 2.35, TAG_MARBLE);

    // Inner Pishtaq Pietra Dura arched portal + 5.6m deep ribbed half-dome alcove + dado reliefs!
    addRecessedArchAlcove(quadCollector, {
      bayWidth: pishtaqInnerW,
      bayHeight: pishtaqInnerH,
      archWidth: 14.2,
      springY: 13.0,
      apexY: 24.4,
      recessDepth: 5.6,
      spandrelThickness: 1.05,
      spandrelTag: TAG_PIETRA_DURA,
      addDadoPanels: true,
      jaliWindows: [
        { w: 5.2, h: 8.2, yBase: 0.0, arched: true, walkableOpening: isSouthFace },
        { w: 4.6, h: 6.4, yBase: 10.2, arched: true },
      ],
      matrix: new THREE.Matrix4().makeTranslation(0, 0, pZ - 0.14),
    });

    // Pishtaq crowning cornice + trefoil crenellated parapet frieze
    quadCollector.addBox(pW + 0.55, 0.38, 1.2, 0, H_PISHTAQ - 1.38, pZ - 0.35, TAG_MARBLE);
    quadCollector.addBox(pW + 0.22, 1.28, 0.58, 0, H_PISHTAQ - 0.55, pZ - 0.28, TAG_PARAPET_FRIEZE);
    quadCollector.addBox(pW + 0.38, 0.20, 0.72, 0, H_PISHTAQ + 0.15, pZ - 0.28, TAG_MARBLE);

    // Tall chevron-inlaid Guldasta pinnacles flanking the Pishtaq
    for (const side of [-1, 1]) {
      addGuldastaShaft(
        quadCollector,
        quadFinials,
        side * (pW * 0.5 + 0.08),
        0.0,
        H_PISHTAQ + 4.9,
        pZ - 0.05,
        0.44,
        2.2,
      );
    }

    // --- B) TWO FLANKING TWO-STORY RECESSED SIDE ARCH BAYS (Iwans) ---
    for (const side of [-1, 1]) {
      const cx = side * (pW * 0.5 + sideBayW * 0.5);
      addRecessedArchAlcove(quadCollector, {
        bayWidth: sideBayW,
        bayHeight: 11.6,
        archWidth: 7.4,
        springY: 5.5,
        apexY: 9.9,
        recessDepth: 3.3,
        spandrelThickness: 0.75,
        spandrelTag: TAG_PIETRA_DURA,
        jaliWindows: [{ w: 2.35, h: 3.45, yBase: 0.35, arched: false }],
        matrix: new THREE.Matrix4().makeTranslation(cx, 0.0, HALF),
      });
      quadCollector.addBox(sideBayW + 0.12, 0.56, 0.9, cx, 11.88, HALF - 0.32, TAG_MARBLE);
      addRecessedArchAlcove(quadCollector, {
        bayWidth: sideBayW,
        bayHeight: 11.54,
        archWidth: 7.4,
        springY: 5.3,
        apexY: 9.75,
        recessDepth: 3.3,
        spandrelThickness: 0.75,
        spandrelTag: TAG_PIETRA_DURA,
        jaliWindows: [{ w: 2.35, h: 3.2, yBase: 0.45, arched: false }],
        matrix: new THREE.Matrix4().makeTranslation(cx, 12.16, HALF),
      });
      quadCollector.addBox(sideBayW + 0.32, 0.42, 1.05, cx, H_MAIN - 0.85, HALF - 0.25, TAG_MARBLE);
      quadCollector.addBox(sideBayW + 0.1, 1.32, 0.54, cx, H_MAIN + 0.05, HALF - 0.22, TAG_PARAPET_FRIEZE);
      quadCollector.addBox(sideBayW + 0.28, 0.18, 0.68, cx, H_MAIN + 0.76, HALF - 0.22, TAG_MARBLE);
      quadCollector.addBox(0.24, 0.20, 0.95, cx + side * (sideBayW * 0.42), H_MAIN - 0.82, HALF + 0.42, TAG_MARBLE);
    }

    addGuldastaShaft(quadCollector, quadFinials, CARDINAL_HALF + 0.04, 0.0, H_MAIN + 5.2, HALF + 0.04, 0.40, 1.85);
    addGuldastaShaft(quadCollector, quadFinials, -(CARDINAL_HALF + 0.04), 0.0, H_MAIN + 5.2, HALF + 0.04, 0.40, 1.85);

    // --- C) 45° CHAMFERED BAGHDADI CORNER FACE ---
    const chamMatLower = new THREE.Matrix4()
      .makeTranslation(chamMid, 0.0, chamMid)
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4));
    const chamMatUpper = new THREE.Matrix4()
      .makeTranslation(chamMid, 12.16, chamMid)
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4));

    addRecessedArchAlcove(quadCollector, {
      bayWidth: chamWidth,
      bayHeight: 11.6,
      archWidth: 5.5,
      springY: 5.2,
      apexY: 9.5,
      recessDepth: 2.35,
      spandrelThickness: 0.65,
      spandrelTag: TAG_PIETRA_DURA,
      jaliWindows: [{ w: 1.9, h: 3.1, yBase: 0.35, arched: false }],
      matrix: chamMatLower,
    });
    addRecessedArchAlcove(quadCollector, {
      bayWidth: chamWidth,
      bayHeight: 11.54,
      archWidth: 5.5,
      springY: 5.1,
      apexY: 9.4,
      recessDepth: 2.35,
      spandrelThickness: 0.65,
      spandrelTag: TAG_PIETRA_DURA,
      jaliWindows: [{ w: 1.9, h: 2.95, yBase: 0.42, arched: false }],
      matrix: chamMatUpper,
    });

    const chamTrim = new GeometryCollector();
    chamTrim.addBox(chamWidth + 0.16, 0.56, 0.85, 0, 11.88, -0.32, TAG_MARBLE);
    chamTrim.addBox(chamWidth + 0.32, 0.42, 0.95, 0, H_MAIN - 0.85, -0.22, TAG_MARBLE);
    chamTrim.addBox(chamWidth + 0.12, 1.32, 0.52, 0, H_MAIN + 0.05, -0.20, TAG_PARAPET_FRIEZE);
    chamTrim.addBox(chamWidth + 0.28, 0.18, 0.65, 0, H_MAIN + 0.76, -0.20, TAG_MARBLE);
    quadCollector.addPreservingTags(chamTrim.build(true), chamMatLower, true);

    const rotM = new THREE.Matrix4().makeRotationY((quadIdx * Math.PI) / 2);
    root.addPreservingTags(quadCollector.build(true), rotM, true);
    finialCollector.addPreservingTags(quadFinials.build(true), rotM, true);
  }

  // 3) GRAND CENTRAL BULBOUS DOUBLE DOME (High Drum + Blind Arcade + Pinched Onion Dome + Lotus Collar)
  const drumBaseY = H_MAIN; // 24.8m local
  const drumR = 10.65;
  const drumH = 11.8;

  // Stepped octagonal roof transition pedestal under drum
  root.addCylinder(11.6, 12.15, 1.35, 16, 0, drumBaseY + 0.68, 0, TAG_MARBLE);

  // Main cylindrical drum (gardan)
  const drumCenterY = drumBaseY + 1.35 + drumH * 0.5;
  root.addCylinder(drumR, drumR, drumH, 48, 0, drumCenterY, 0, TAG_MARBLE);

  // Continuous 360° ring of 32 crisp arched relief pilasters + dark inlaid collar bands around the drum!
  const arcadeCount = 32;
  const arcadeY0 = drumBaseY + 6.4;
  for (let i = 0; i < arcadeCount; i++) {
    const a = (i / arcadeCount) * Math.PI * 2;
    const px = Math.sin(a) * (drumR + 0.12);
    const pz = Math.cos(a) * (drumR + 0.12);
    root.addBox(0.28, 4.4, 0.32, px, arcadeY0 + 2.2, pz, TAG_MARBLE, a);
    // Pointed miniature arch header between drum pilasters
    const aNext = ((i + 0.5) / arcadeCount) * Math.PI * 2;
    const ax = Math.sin(aNext) * (drumR + 0.10);
    const az = Math.cos(aNext) * (drumR + 0.10);
    root.addBox(1.85, 0.42, 0.24, ax, arcadeY0 + 4.35, az, TAG_PARAPET_FRIEZE, aNext);
  }
  // Iconic high-contrast inlaid chevron & arched arcade collar bands crowning the drum right beneath the onion dome (Photo 1 & 3!)
  const drumTopY = drumBaseY + 1.35 + drumH; // 37.95m local
  root.addCylinder(drumR + 0.38, drumR + 0.38, 0.62, 48, 0, drumTopY - 0.32, 0, TAG_PARAPET_FRIEZE);
  root.addCylinder(drumR + 0.24, drumR + 0.24, 0.78, 48, 0, drumTopY - 1.18, 0, TAG_CHEVRON);
  root.addCylinder(drumR + 0.22, drumR + 0.22, 0.16, 48, 0, drumTopY - 1.66, 0, TAG_DARK_BAND);
  root.addCylinder(drumR + 0.28, drumR + 0.28, 0.42, 48, 0, arcadeY0 - 0.18, 0, TAG_PARAPET_FRIEZE);

  // True Pinched-Neck Bulbous Onion Dome (LatheGeometry, y = 37.95..61.15m local -> 44.65..67.85m world!)
  const domeHeight = 23.2;
  const domeGeo = createBulbousDomeGeometry(drumR, 12.05, domeHeight, 52);
  domeGeo.translate(0, drumTopY, 0);
  root.add(domeGeo, TAG_MARBLE);

  // Sculpted Inverted Lotus Petal Collar (Padmakosha) at apex of bulbous dome
  const lotusY = drumTopY + domeHeight - 1.15;
  const lotusGeo = createLotusCollarGeometry(2.72, 2.55, 24);
  lotusGeo.translate(0, lotusY, 0);
  root.add(lotusGeo, TAG_MARBLE);

  // Grand Gilded Brass Kalasha Finial with stacked orbs & crescent (hilal)
  const kalashaGeo = createKalashaFinialGeometry(8.8, true);
  kalashaGeo.translate(0, lotusY + 2.35, 0);
  finialCollector.add(kalashaGeo, 0);

  const built = root.build(true);
  // Shift mausoleum up onto the marble plinth terrace (y = 6.70m)
  built.translate(0, PLINTH_HEIGHT, 0);
  return built;
}

/**
 * Builds ONE modular rooftop octagonal domed Chhatri (instanced 4x via InstancedMesh).
 * Local base rests cleanly at y = 0.
 */
function buildRoofChhatriGeometry(): { marbleGeo: THREE.BufferGeometry; finialLocalY: number } {
  const c = new GeometryCollector();

  // Octagonal stepped marble base plinth
  c.addCylinder(4.55, 4.78, 0.65, 8, 0, 0.325, 0, TAG_MARBLE, Math.PI / 8);
  c.addCylinder(4.32, 4.42, 0.45, 8, 0, 0.875, 0, TAG_MARBLE, Math.PI / 8);

  // 8 slender octagonal columns arranged at radius 3.68m
  const colR = 3.68;
  const colBaseY = 1.1;
  const colH = 4.65;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const cx = Math.sin(a) * colR;
    const cz = Math.cos(a) * colR;
    c.addCylinder(0.24, 0.28, colH, 8, cx, colBaseY + colH * 0.5, cz, TAG_MARBLE, a);
    // Column lotus base & capital
    c.addCylinder(0.36, 0.42, 0.35, 8, cx, colBaseY + 0.175, cz, TAG_MARBLE, a);
    c.addCylinder(0.42, 0.30, 0.42, 8, cx, colBaseY + colH - 0.18, cz, TAG_MARBLE, a);

    // Pointed Mughal arch panel spanning between adjacent columns
    const aMid = a + Math.PI / 8;
    const spanW = 2 * colR * Math.sin(Math.PI / 8); // ~2.82m
    const midDist = colR * Math.cos(Math.PI / 8); // ~3.40m
    const archGeo = createMughalArchSpandrelGeometry(spanW + 0.15, 2.25, spanW - 0.32, 0.45, 1.75, 0.38, 10);
    const am = new THREE.Matrix4()
      .makeTranslation(Math.sin(aMid) * midDist, colBaseY + colH - 1.95, Math.cos(aMid) * midDist)
      .multiply(new THREE.Matrix4().makeRotationY(aMid));
    c.add(archGeo, TAG_MARBLE, am);
  }

  // Cantilevered overhanging octagonal chhajja eave + 16 radial carved brackets (clearly seen in Photo 4!)
  const eaveY = colBaseY + colH + 0.28; // 6.03m
  const eavePts = [
    new THREE.Vector2(3.65, 0.48),
    new THREE.Vector2(5.48, -0.18),
    new THREE.Vector2(5.42, -0.34),
    new THREE.Vector2(3.55, 0.22),
  ];
  const eaveGeo = new THREE.LatheGeometry(eavePts, 8);
  eaveGeo.rotateY(Math.PI / 8);
  eaveGeo.translate(0, eaveY, 0);
  c.add(eaveGeo, TAG_MARBLE);

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const bx = Math.sin(a) * 4.18;
    const bz = Math.cos(a) * 4.18;
    const bracket = new THREE.BoxGeometry(0.18, 0.36, 0.95);
    const bm = new THREE.Matrix4()
      .makeTranslation(bx, eaveY - 0.08, bz)
      .multiply(new THREE.Matrix4().makeRotationY(a))
      .multiply(new THREE.Matrix4().makeRotationX(0.32));
    c.add(bracket, TAG_MARBLE, bm);
  }

  // Deep shadowed inner ceiling vault soffit inside the open 8-pillared chhatri (authentic dark interior contrast in Photo 1!)
  const innerCeil = new THREE.SphereGeometry(3.45, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.48);
  innerCeil.scale(-1, 0.62, 1);
  innerCeil.translate(0, eaveY + 0.25, 0);
  c.add(innerCeil, TAG_VAULT_RIB);

  // Octagonal drum with inlaid parapet band
  const drumY = eaveY + 0.38;
  c.addCylinder(3.85, 3.95, 1.85, 8, 0, drumY + 0.925, 0, TAG_MARBLE, Math.PI / 8);
  c.addCylinder(4.02, 4.02, 0.32, 8, 0, drumY + 0.24, 0, TAG_PARAPET_FRIEZE, Math.PI / 8);

  // Pinched bulbous chhatri dome
  const domeY = drumY + 1.85; // 8.26m
  const domeH = 5.35;
  const domeGeo = createBulbousDomeGeometry(3.65, 4.12, domeH, 32);
  domeGeo.translate(0, domeY, 0);
  c.add(domeGeo, TAG_MARBLE);

  // Inverted lotus collar
  const lotusY = domeY + domeH - 0.32;
  const lotusGeo = createLotusCollarGeometry(1.05, 0.95, 16);
  lotusGeo.translate(0, lotusY, 0);
  c.add(lotusGeo, TAG_MARBLE);

  return {
    marbleGeo: c.build(true),
    finialLocalY: lotusY + 0.88,
  };
}

/**
 * Builds ONE modular 41.6m corner Minaret (instanced 4x via InstancedMesh, tilted 1.8° outward).
 * Includes octagonal plinth, tapered shaft with dark recessed mortar band rings, 3 cantilevered
 * circular balconies (chhajjas) supported by radial brackets, and open 8-pillared chhatri pavilion.
 */
function buildMinaretGeometry(): { marbleGeo: THREE.BufferGeometry; finialLocalY: number } {
  const c = new GeometryCollector();

  // 1) Octagonal chamfered base plinth (y = 0..2.9m)
  c.addCylinder(3.48, 3.65, 2.5, 8, 0, 1.25, 0, TAG_MARBLE, Math.PI / 8);
  c.addCylinder(3.15, 3.55, 0.45, 8, 0, 2.72, 0, TAG_MARBLE, Math.PI / 8);
  c.addCylinder(3.58, 3.58, 0.14, 8, 0, 2.48, 0, TAG_DARK_BAND, Math.PI / 8);

  // 2) Tapered cylindrical marble shaft (y = 2.9..32.6m)
  const shaftY0 = 2.9;
  const shaftY1 = 32.6;
  const shaftH = shaftY1 - shaftY0;
  const rBot = 2.82;
  const rTop = 1.92;
  c.addCylinder(rTop, rBot, shaftH, 28, 0, shaftY0 + shaftH * 0.5, 0, TAG_MARBLE);

  const shaftRadiusAt = (y: number): number =>
    THREE.MathUtils.lerp(rBot, rTop, THREE.MathUtils.clamp((y - shaftY0) / shaftH, 0, 1));

  // Fine delicate recessed dark-slate horizontal mortar joints (authentic Agra masonry rhythm, never thick graphic stripes!)
  for (let y = 4.6; y < 31.8; y += 1.92) {
    // Skip right behind balconies
    if (Math.abs(y - 12.6) < 1.2 || Math.abs(y - 22.6) < 1.2) continue;
    const r = shaftRadiusAt(y);
    c.addCylinder(r + 0.016, r + 0.016, 0.068, 28, 0, y, 0, TAG_DARK_BAND);
  }

  // 3) Three cantilevered circular balconies (chhajjas) supported by 16 radial brackets each
  const balconyHeights = [12.6, 22.6, 32.4];
  for (const by of balconyHeights) {
    const r = shaftRadiusAt(by);
    const deckR = r + 1.02;

    // Flared molded stone under-cornice supporting balcony deck
    c.addCylinder(deckR, r + 0.12, 0.62, 24, 0, by - 0.31, 0, TAG_MARBLE);
    // Balcony slab deck
    c.addCylinder(deckR + 0.06, deckR + 0.06, 0.24, 24, 0, by + 0.12, 0, TAG_MARBLE);
    // Carved circular marble balustrade ring
    const railGeo = new THREE.CylinderGeometry(deckR - 0.04, deckR - 0.04, 0.92, 24, 1, true);
    railGeo.translate(0, by + 0.68, 0);
    c.add(railGeo, TAG_PARAPET_FRIEZE);
    const railInner = new THREE.CylinderGeometry(deckR - 0.22, deckR - 0.22, 0.92, 24, 1, true);
    railInner.scale(-1, 1, 1); // inward facing
    railInner.translate(0, by + 0.68, 0);
    c.add(railInner, TAG_MARBLE);
    // Balustrade coping torus cap
    const capTorus = new THREE.TorusGeometry(deckR - 0.12, 0.11, 6, 24);
    capTorus.rotateX(Math.PI / 2);
    capTorus.translate(0, by + 1.14, 0);
    c.add(capTorus, TAG_MARBLE);

    // 16 radial carved stone brackets under each balcony chhajja
    for (let b = 0; b < 16; b++) {
      const a = (b / 16) * Math.PI * 2;
      const dist = r + 0.45;
      const brk = new THREE.BoxGeometry(0.16, 0.56, 0.82);
      const bm = new THREE.Matrix4()
        .makeTranslation(Math.sin(a) * dist, by - 0.54, Math.cos(a) * dist)
        .multiply(new THREE.Matrix4().makeRotationY(a))
        .multiply(new THREE.Matrix4().makeRotationX(0.38));
      c.add(brk, TAG_MARBLE, bm);
    }

    // Dark recessed doorway opening onto the balcony
    c.addBox(0.88, 1.95, 0.35, 0, by + 1.18, r - 0.04, TAG_JALI);
  }

  // 4) Open 8-pillared Chhatri Pavilion crowning the minaret (y = 32.6..41.6m)
  const pavY = 32.6;
  const pColR = 1.68;
  const pColH = 3.55;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const cx = Math.sin(a) * pColR;
    const cz = Math.cos(a) * pColR;
    c.addCylinder(0.14, 0.17, pColH, 8, cx, pavY + pColH * 0.5, cz, TAG_MARBLE, a);
    // Arched lintel between adjacent pillars
    const aMid = a + Math.PI / 8;
    const spanW = 2 * pColR * Math.sin(Math.PI / 8);
    const midD = pColR * Math.cos(Math.PI / 8);
    const archGeo = createMughalArchSpandrelGeometry(spanW + 0.1, 1.35, spanW - 0.2, 0.28, 1.05, 0.24, 8);
    const am = new THREE.Matrix4()
      .makeTranslation(Math.sin(aMid) * midD, pavY + pColH - 1.25, Math.cos(aMid) * midD)
      .multiply(new THREE.Matrix4().makeRotationY(aMid));
    c.add(archGeo, TAG_MARBLE, am);
  }

  // Minaret Chhatri overhanging octagonal chhajja eave
  const eaveY = pavY + pColH + 0.12; // 36.27m
  const eavePts = [
    new THREE.Vector2(1.68, 0.28),
    new THREE.Vector2(2.72, -0.14),
    new THREE.Vector2(2.68, -0.26),
    new THREE.Vector2(1.62, 0.12),
  ];
  const eaveGeo = new THREE.LatheGeometry(eavePts, 8);
  eaveGeo.rotateY(Math.PI / 8);
  eaveGeo.translate(0, eaveY, 0);
  c.add(eaveGeo, TAG_MARBLE);

  // Shadowed inner ceiling soffit inside minaret chhatri pavilion (crisp dark open-arch silhouette in Photo 1!)
  const mInnerCeil = new THREE.SphereGeometry(1.56, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.48);
  mInnerCeil.scale(-1, 0.58, 1);
  mInnerCeil.translate(0, eaveY + 0.12, 0);
  c.add(mInnerCeil, TAG_VAULT_RIB);

  // Octagonal drum + pinched-neck bulbous mini-dome
  c.addCylinder(1.76, 1.84, 0.78, 8, 0, eaveY + 0.52, 0, TAG_MARBLE, Math.PI / 8);
  const mDomeY = eaveY + 0.88; // 37.15m
  const mDomeH = 2.68;
  const mDomeGeo = createBulbousDomeGeometry(1.72, 1.98, mDomeH, 24);
  mDomeGeo.translate(0, mDomeY, 0);
  c.add(mDomeGeo, TAG_MARBLE);

  // Sculpted inverted lotus collar
  const lotusY = mDomeY + mDomeH - 0.18; // 39.65m
  const lotusGeo = createLotusCollarGeometry(0.55, 0.52, 14);
  lotusGeo.translate(0, lotusY, 0);
  c.add(lotusGeo, TAG_MARBLE);

  // Finial (1.6m) brings total minaret height to ~41.6m above plinth terrace!
  return {
    marbleGeo: c.build(true),
    finialLocalY: lotusY + 0.46,
  };
}

export function buildTajMonument(materials: TajMaterialPalette): TajMonumentHandle {
  const group = new THREE.Group();
  group.name = 'taj_mahal_hero';

  const finialCollector = new GeometryCollector();

  // 1) Main Marble Plinth (95m x 95m x 6.7m) + South Chamfered Stairway
  const plinthGeo = buildPlinthGeometry();
  const plinthMesh = new THREE.Mesh(plinthGeo, materials.marble);
  plinthMesh.name = 'taj_marble_plinth';
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  setStageblockMeta(plinthMesh, {
    role: 'support',
    allowOverlap: true,
    relation: { kind: 'manual' },
  });
  group.add(plinthMesh);

  // 2) Mausoleum Body (57m x 57m Baghdadi Octagon) + Towering Pishtaqs + Grand Bulbous Double Dome
  const mausoleumFinials = new GeometryCollector();
  const mausoleumGeo = buildMausoleumAndDomeGeometry(mausoleumFinials);
  // Shift mausoleum finials up by PLINTH_HEIGHT (6.70m) to match world terrace elevation
  const mFinialBuilt = mausoleumFinials.build(true);
  mFinialBuilt.translate(0, PLINTH_HEIGHT, 0);
  finialCollector.add(mFinialBuilt, 0);

  const mausoleumMesh = new THREE.Mesh(mausoleumGeo, materials.marble);
  mausoleumMesh.name = 'taj_mausoleum_and_dome';
  mausoleumMesh.castShadow = true;
  mausoleumMesh.receiveShadow = true;
  setStageblockMeta(mausoleumMesh, {
    role: 'hero',
    allowOverlap: true,
    relation: { kind: 'groundedOn', targetName: 'taj_marble_plinth' },
  });
  group.add(mausoleumMesh);

  // 3) Four Rooftop Octagonal Domed Chhatris (InstancedMesh x 4 = 1 draw call!)
  const { marbleGeo: chhatriGeo, finialLocalY: chhatriFinY } = buildRoofChhatriGeometry();
  const chhatrisMesh = new THREE.InstancedMesh(chhatriGeo, materials.marble, 4);
  chhatrisMesh.name = 'taj_roof_chhatris';
  chhatrisMesh.castShadow = true;
  chhatrisMesh.receiveShadow = true;
  setStageblockMeta(chhatrisMesh, {
    role: 'hero',
    allowOverlap: true,
    relation: { kind: 'groundedOn', targetName: 'taj_mausoleum_and_dome' },
  });

  const chhatriOffsets: Array<[number, number]> = [
    [-15.6, -15.6],
    [15.6, -15.6],
    [-15.6, 15.6],
    [15.6, 15.6],
  ];
  const dummy = new THREE.Object3D();
  const chhatriFinBase = createKalashaFinialGeometry(2.65, false);
  chhatriOffsets.forEach(([cx, cz], idx) => {
    dummy.position.set(cx, MAUSOLEUM_ROOF_Y - 0.04, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chhatrisMesh.setMatrixAt(idx, dummy.matrix);

    const fMat = new THREE.Matrix4().makeTranslation(cx, MAUSOLEUM_ROOF_Y - 0.04 + chhatriFinY, cz);
    finialCollector.add(chhatriFinBase, 0, fMat, false);
  });
  chhatriFinBase.dispose();
  chhatrisMesh.instanceMatrix.needsUpdate = true;
  group.add(chhatrisMesh);

  // 4) Four Corner Minarets (41.6m tall, tilted ~1.8° outward radially, InstancedMesh x 4 = 1 draw call!)
  const { marbleGeo: minaretGeo, finialLocalY: minFinY } = buildMinaretGeometry();
  const minaretsMesh = new THREE.InstancedMesh(minaretGeo, materials.marble, 4);
  minaretsMesh.name = 'taj_corner_minarets';
  minaretsMesh.castShadow = true;
  minaretsMesh.receiveShadow = true;
  setStageblockMeta(minaretsMesh, {
    role: 'hero',
    boundsShape: 'cylinder',
    allowOverlap: true,
    relation: { kind: 'groundedOn', targetName: 'taj_marble_plinth' },
  });

  const minaretPos = 41.8;
  const tiltRad = THREE.MathUtils.degToRad(1.8);
  const minaretCorners: Array<[number, number]> = [
    [-minaretPos, -minaretPos],
    [minaretPos, -minaretPos],
    [-minaretPos, minaretPos],
    [minaretPos, minaretPos],
  ];
  const upVec = new THREE.Vector3(0, 1, 0);
  const minFinBase = createKalashaFinialGeometry(1.65, false);

  minaretCorners.forEach(([mx, mz], idx) => {
    // Tilt outward radially away from (0, 0) by 1.8 degrees just like the real Taj Mahal!
    const radialOut = new THREE.Vector3(mx, 0, mz).normalize();
    const tiltAxis = new THREE.Vector3().crossVectors(upVec, radialOut).normalize();
    const qTilt = new THREE.Quaternion().setFromAxisAngle(tiltAxis, tiltRad);
    // Rotate base doorway slightly toward mausoleum center
    const yaw = Math.atan2(-mx, -mz);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(upVec, yaw);
    const qFinal = qTilt.multiply(qYaw);

    dummy.position.set(mx, PLINTH_HEIGHT - 0.04, mz);
    dummy.quaternion.copy(qFinal);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    minaretsMesh.setMatrixAt(idx, dummy.matrix);

    const localFinOffset = new THREE.Matrix4().makeTranslation(0, minFinY, 0);
    const worldFinMat = dummy.matrix.clone().multiply(localFinOffset);
    finialCollector.add(minFinBase, 0, worldFinMat, false);
  });
  minFinBase.dispose();
  minaretsMesh.instanceMatrix.needsUpdate = true;
  group.add(minaretsMesh);

  // 5) Single merged Gilded Brass Finials mesh (Kalasha + 4 Chhatris + 4 Minarets + 16 Guldasta spires = 1 draw call!)
  const finialsGeo = finialCollector.build(true);
  const finialsMesh = new THREE.Mesh(finialsGeo, materials.brass);
  finialsMesh.name = 'taj_gilded_finials';
  finialsMesh.castShadow = true;
  finialsMesh.receiveShadow = false;
  setStageblockMeta(finialsMesh, {
    role: 'hero',
    allowFloat: true,
    allowOverlap: true,
  });
  group.add(finialsMesh);

  setStageblockMeta(group, {
    role: 'hero',
    allowOverlap: true,
  });

  return {
    group,
    plinthMesh,
    mausoleumMesh,
    minaretsMesh,
    chhatrisMesh,
    finialsMesh,
    shadowCasters: [plinthMesh, mausoleumMesh, chhatrisMesh, minaretsMesh],
    dispose() {
      plinthGeo.dispose();
      mausoleumGeo.dispose();
      chhatriGeo.dispose();
      minaretGeo.dispose();
      finialsGeo.dispose();
    },
  };
}
