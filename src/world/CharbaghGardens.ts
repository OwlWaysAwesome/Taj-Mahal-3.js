import * as THREE from 'three';
import { setStageblockMeta } from '@stageblock/layout';
import type { TajMaterialPalette } from '../materials/TajMaterials';
import { WATER_LEVEL } from '../materials/TajMaterials';
import type { TajPbrAssetPack } from '../materials/PbrAssetPack';
import {
  attachYamunaMist,
  YAMUNA_MIST_DECLS,
  type AtmosphereFogUniforms,
} from '../atmosphere/mistShader';
import { createFoliageCardSystem } from './FoliageCards';
import {
  GeometryCollector,
  TAG_GATE_MARBLE,
  TAG_GATE_VAULT,
  TAG_MARBLE,
  TAG_PARAPET_FRIEZE,
  TAG_SANDSTONE,
  TAG_WALKWAY_PAVER,
  createBulbousDomeGeometry,
  createMughalArchSpandrelGeometry,
  createRibbedHalfDomeVaultGeometry,
} from './geomUtils';

export const HAWZ_CENTER_Z = 106.0;
export const HAWZ_HALF = 8.4; // 16.8m x 16.8m raised marble terrace
export const HAWZ_TOP_Y = 0.56;
export const GREAT_GATE_Z = 165.0;
export const WALKWAY_Y = 0.14;

export interface FountainNozzleSpec {
  x: number;
  z: number;
  scale: number;
  tipY: number;
  splashRadius: number;
  isGrand: boolean;
}

export const FOUNTAIN_NOZZLES: FountainNozzleSpec[] = (() => {
  const list: FountainNozzleSpec[] = [];
  for (let z = 63.5; z <= 94.5; z += 4.35) {
    list.push({ x: 0, z, scale: 0.92, tipY: 0.42, splashRadius: 0.58, isGrand: false });
  }
  for (let z = 117.5; z <= 150.0; z += 4.35) {
    list.push({ x: 0, z, scale: 0.92, tipY: 0.42, splashRadius: 0.58, isGrand: false });
  }
  // Central imperial Hawz lotus fountain + 4 symmetrical basin corner fountains
  list.push({ x: 0, z: HAWZ_CENTER_Z, scale: 1.35, tipY: 0.60, splashRadius: 0.88, isGrand: true });
  for (const sx of [-3.4, 3.4]) {
    for (const sz of [-3.4, 3.4]) {
      list.push({ x: sx, z: HAWZ_CENTER_Z + sz, scale: 0.95, tipY: 0.44, splashRadius: 0.56, isGrand: false });
    }
  }
  return list;
})();

export interface CharbaghHandle {
  group: THREE.Group;
  greatGateMesh: THREE.Mesh;
  sandstoneMesh: THREE.Mesh;
  wetMarbleRimsMesh: THREE.Mesh;
  hawzMarbleMesh: THREE.Mesh;
  bronzeGratesMesh: THREE.Mesh;
  terrainMesh: THREE.Mesh;
  cypressMesh: THREE.InstancedMesh;
  hedgesMesh: THREE.InstancedMesh;
  treelineMesh: THREE.InstancedMesh;
  fountainParticles: THREE.Points;
  birdsMesh: THREE.InstancedMesh;
  benchesGroup: THREE.Group;
  shadowCasters: THREE.Object3D[];
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds the monumental Agra red sandstone Great Gate (Darwaza-i-Rauza) at z = +165m
 * with a clean pass-through pointed Mughal archway framing the luminous Taj Mahal to the north,
 * white marble inlay borders, shadowed octagonal interior vault, corner turrets, and 11 rooftop cupolas.
 */
function buildGreatGateGeometry(): THREE.BufferGeometry {
  const c = new GeometryCollector();
  const gateW = 44.0;
  const gateH = 22.8;
  const pishtaqW = 18.6;
  const pishtaqH = 27.6;
  const gateDepth = 16.0; // spans local z in [-8, +8] -> world z in [157, 173]
  const archW = 11.4;
  const archSpringY = 8.8;
  const archApexY = 16.8;

  // 1) Central Pishtaq North & South pierced arch portals (leaving a clean 11.4m x 16.8m sightline right through!)
  for (const dir of [-1, 1]) {
    const faceZ = dir * (gateDepth * 0.5 - 1.1);
    const portalGeo = createMughalArchSpandrelGeometry(
      pishtaqW,
      pishtaqH,
      archW,
      archSpringY,
      archApexY,
      2.2,
      18,
    );
    portalGeo.translate(0, 0, faceZ);
    c.add(portalGeo, TAG_SANDSTONE);

    // Crisp white Makrana marble rectangular inlay border framing the Great Gate pishtaq
    const trimZ = dir * (gateDepth * 0.5 + 0.04);
    c.addBox(0.55, pishtaqH - 1.2, 0.18, -(pishtaqW * 0.5 - 0.55), (pishtaqH - 1.2) * 0.5, trimZ, TAG_GATE_MARBLE);
    c.addBox(0.55, pishtaqH - 1.2, 0.18, pishtaqW * 0.5 - 0.55, (pishtaqH - 1.2) * 0.5, trimZ, TAG_GATE_MARBLE);
    c.addBox(pishtaqW - 0.6, 0.55, 0.18, 0, pishtaqH - 0.9, trimZ, TAG_GATE_MARBLE);
    c.addBox(pishtaqW - 1.8, 0.32, 0.18, 0, pishtaqH - 2.35, trimZ, TAG_GATE_MARBLE);

    // Inner vaulted soffit rib framing both portals
    const vaultGeo = createRibbedHalfDomeVaultGeometry(archW, archSpringY, archApexY, 5.2, 14, 6);
    if (dir < 0) {
      vaultGeo.rotateY(Math.PI);
    }
    vaultGeo.translate(0, 0, dir * (gateDepth * 0.5 - 1.8));
    c.add(vaultGeo, TAG_GATE_VAULT);
  }

  // Inner north framing arch cleanly inside the shadowed chamber (z = -4.6, well clear of outer north portal at z = -6.9!)
  const innerFrameArch = createMughalArchSpandrelGeometry(
    pishtaqW - 1.2,
    archApexY + 1.0,
    archW - 0.16,
    5.8,
    10.9,
    1.5,
    18,
  );
  innerFrameArch.translate(0, 0, -4.6);
  c.add(innerFrameArch, TAG_GATE_VAULT);

  // Left & right thick sandstone side walls spanning cleanly between the inner arch and south portal (zero coplanar overlap!)
  const passageWallW = (pishtaqW - archW) * 0.5; // 3.6m
  for (const side of [-1, 1]) {
    c.addBox(
      passageWallW,
      pishtaqH,
      9.4,
      side * (archW * 0.5 + passageWallW * 0.5 + 0.08),
      pishtaqH * 0.5,
      1.0,
      TAG_GATE_VAULT,
    );
    // Inner octagonal splayed corner facets cleanly proud inside shadowed chamber
    const splayGeo = new THREE.BoxGeometry(1.1, archApexY - 0.6, 3.2);
    const sm = new THREE.Matrix4()
      .makeTranslation(side * (archW * 0.5 + 0.42), (archApexY - 0.6) * 0.5, 1.0)
      .multiply(new THREE.Matrix4().makeRotationY(side * 0.42));
    c.add(splayGeo, TAG_GATE_VAULT, sm);
  }

  // High vaulted ceiling slab closing the top of the Great Gate passage above archApexY (16.8m -> 27.6m)
  c.addBox(archW + 1.4, pishtaqH - archApexY + 0.4, gateDepth - 1.6, 0, archApexY + (pishtaqH - archApexY) * 0.5, 0, TAG_GATE_VAULT);
  // Central pishtaq white marble crenellated top cornice
  c.addBox(pishtaqW + 0.5, 0.42, gateDepth + 0.4, 0, pishtaqH + 0.21, 0, TAG_GATE_MARBLE);

  // Raised stone chamber floor (y = 0.36m) + broad north threshold steps descending cleanly to garden walkway (y = 0.14m)
  c.addBox(archW + 4.0, 0.36, gateDepth + 1.2, 0, 0.18, 0, TAG_WALKWAY_PAVER);
  c.addBox(archW + 4.8, 0.24, 1.5, 0, 0.12, -(gateDepth * 0.5 + 1.15), TAG_WALKWAY_PAVER);
  c.addBox(archW + 5.4, 0.14, 1.5, 0, 0.07, -(gateDepth * 0.5 + 2.45), TAG_WALKWAY_PAVER);

  // 3) Flanking Two-Story Red Sandstone Wings (East & West of Pishtaq)
  const wingW = (gateW - pishtaqW) * 0.5; // 12.7m each
  for (const side of [-1, 1]) {
    const wx = side * (pishtaqW * 0.5 + wingW * 0.5);
    c.addBox(wingW, gateH, gateDepth - 2.2, wx, gateH * 0.5, 0, TAG_SANDSTONE);
    // White marble parapet cornice band along wing roof
    c.addBox(wingW + 0.3, 0.45, gateDepth - 1.8, wx, gateH + 0.22, 0, TAG_GATE_MARBLE);

    // Recessed blind Mughal arches on both North & South facades of each wing (2 stories)
    for (const dir of [-1, 1]) {
      const fz = dir * (gateDepth * 0.5 - 1.15);
      for (const storyY of [0.4, 11.4]) {
        const wingArch = createMughalArchSpandrelGeometry(wingW - 1.8, 9.8, 6.2, 4.6, 8.4, 0.85, 10);
        wingArch.translate(wx, storyY, fz + dir * 0.2);
        c.add(wingArch, TAG_SANDSTONE);
        // White marble frame stripe around wing arches
        c.addBox(wingW - 1.4, 0.22, 0.16, wx, storyY + 9.9, fz + dir * 0.65, TAG_GATE_MARBLE);
      }
    }

    // Corner engaged octagonal red-sandstone turrets with white marble chhatri domes!
    for (const dir of [-1, 1]) {
      const tx = side * (gateW * 0.5 + 0.4);
      const tz = dir * (gateDepth * 0.5 - 1.4);
      c.addCylinder(1.85, 2.05, gateH + 1.8, 8, tx, (gateH + 1.8) * 0.5, tz, TAG_SANDSTONE, Math.PI / 8);
      // White marble horizontal inlay rings on turret
      c.addCylinder(2.08, 2.08, 0.32, 8, tx, gateH + 1.85, tz, TAG_GATE_MARBLE, Math.PI / 8);
      // Mini open white marble chhatri atop corner turret
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        c.addCylinder(0.12, 0.14, 2.4, 6, tx + Math.sin(a) * 1.35, gateH + 3.1, tz + Math.cos(a) * 1.35, TAG_GATE_MARBLE);
      }
      const tDome = createBulbousDomeGeometry(1.45, 1.65, 2.4, 16);
      tDome.translate(tx, gateH + 4.25, tz);
      c.add(tDome, TAG_GATE_MARBLE);
    }
  }

  // 4) Iconic Row of 11 White Marble Rooftop Mini-Chhatri Cupolas crowning the Great Gate Pishtaq!
  const cupolaCount = 11;
  const cupolaSpan = pishtaqW - 1.6;
  const cupBaseY = pishtaqH + 0.42;
  for (const dir of [-1, 1]) {
    const cz = dir * (gateDepth * 0.5 - 1.8);
    // Low marble parapet screen behind cupolas
    c.addBox(cupolaSpan + 0.6, 0.55, 0.45, 0, cupBaseY + 0.275, cz, TAG_GATE_MARBLE);
    for (let i = 0; i < cupolaCount; i++) {
      const cx = -cupolaSpan * 0.5 + (i / (cupolaCount - 1)) * cupolaSpan;
      // Slender marble pillars
      c.addCylinder(0.11, 0.12, 1.45, 6, cx - 0.45, cupBaseY + 0.95, cz, TAG_GATE_MARBLE);
      c.addCylinder(0.11, 0.12, 1.45, 6, cx + 0.45, cupBaseY + 0.95, cz, TAG_GATE_MARBLE);
      // Miniature bulbous marble dome
      const miniDome = createBulbousDomeGeometry(0.64, 0.72, 1.25, 12);
      miniDome.translate(cx, cupBaseY + 1.65, cz);
      c.add(miniDome, TAG_GATE_MARBLE);
    }
  }

  const built = c.build(true);
  built.translate(0, 0, GREAT_GATE_Z);
  return built;
}

/**
 * Builds the raised marble Lotus Tank (Hawz) platform, marble curbs around ALL reflecting
 * pool channels, stepping curbs, and central channel lotus fountain nozzles.
 * Splits dry upper Hawz terrace from wet-rimmed water-contacting stone so every edge touching
 * water gets Stageblock's 40% darker, 0.10 roughness glossy wet margin!
 */
function buildPoolRimsAndHawz(): {
  wetMarbleRimsGeo: THREE.BufferGeometry;
  hawzDryMarbleGeo: THREE.BufferGeometry;
} {
  const wet = new GeometryCollector();
  const dry = new GeometryCollector();

  const curbTopY = 0.28;
  const curbBotY = -0.48;
  const curbH = curbTopY - curbBotY; // 0.76m
  const curbMidY = (curbTopY + curbBotY) * 0.5;
  const curbW = 0.74;

  // --- 1) North Reflecting Channel Marble Rims (x = ±3.32m, z = 59.6..97.6) ---
  const nLen = 97.6 - 59.6; // 38.0m
  const nMidZ = (59.6 + 97.6) * 0.5;
  for (const side of [-1, 1]) {
    wet.addBox(curbW, curbH, nLen, side * (2.95 + curbW * 0.5), curbMidY, nMidZ, TAG_MARBLE);
    // Subtle inner glossy wet water-contact shelf right at y = 0.06..0.16m inside channel edge
    wet.addBox(0.22, 0.14, nLen, side * (2.95 + 0.04), 0.10, nMidZ, TAG_MARBLE);
    // Subtle outer bevel lip meeting red-sandstone walkway cleanly
    wet.addBox(0.24, 0.14, nLen, side * (2.95 + curbW + 0.08), WALKWAY_Y + 0.05, nMidZ, TAG_MARBLE);
  }
  // North end cap curb closing channel just south of plinth stairs forecourt (z = 59.6..60.35)
  wet.addBox(5.9 + curbW * 2, curbH, 0.85, 0, curbMidY, 59.95, TAG_MARBLE);
  wet.addBox(5.9 + 0.2, 0.14, 0.24, 0, 0.10, 60.35, TAG_MARBLE);

  // --- 2) South Reflecting Channel Marble Rims (x = ±3.32m, z = 114.4..153.6) ---
  const sLen = 153.6 - 114.4; // 39.2m
  const sMidZ = (114.4 + 153.6) * 0.5;
  for (const side of [-1, 1]) {
    wet.addBox(curbW, curbH, sLen, side * (2.95 + curbW * 0.5), curbMidY, sMidZ, TAG_MARBLE);
    wet.addBox(0.24, 0.14, sLen, side * (2.95 + curbW + 0.08), WALKWAY_Y + 0.05, sMidZ, TAG_MARBLE);
  }
  // South end cap curb just north of Great Gate steps (z = 153.2..154.0)
  wet.addBox(5.9 + curbW * 2, curbH, 0.85, 0, curbMidY, 153.55, TAG_MARBLE);

  // --- 3) East & West Cross Channels Marble Rims (z = 103.6..108.4, x = ±8.4..±64.0) ---
  const crossLen = 64.0 - 8.4; // 55.6m
  const crossMidX = (8.4 + 64.0) * 0.5;
  for (const sideX of [-1, 1]) {
    for (const sideZ of [-1, 1]) {
      wet.addBox(crossLen, curbH, 0.65, sideX * crossMidX, curbMidY, HAWZ_CENTER_Z + sideZ * (2.4 + 0.325), TAG_MARBLE);
    }
    wet.addBox(0.75, curbH, 4.8 + 1.3, sideX * 64.3, curbMidY, HAWZ_CENTER_Z, TAG_MARBLE);
  }

  // --- 4) Raised Marble Lotus Tank (Hawz) at z = +106.0m ---
  // Inner wet basin walls (square 10.8m x 10.8m water opening inside the 16.8m x 16.8m platform!)
  const basinHalf = 5.4;
  const rimThickness = HAWZ_HALF - basinHalf; // 3.0m wide elevated marble deck all around the basin!
  // Wet inner vertical collar touching water at y = 0.08m (rising from -0.48m to 0.36m)
  const innerWallH = 0.36 - curbBotY;
  const innerWallMidY = (0.36 + curbBotY) * 0.5;
  for (const side of [-1, 1]) {
    wet.addBox(basinHalf * 2 + 0.9, innerWallH, 0.48, 0, innerWallMidY, HAWZ_CENTER_Z + side * (basinHalf + 0.24), TAG_MARBLE);
    wet.addBox(0.48, innerWallH, basinHalf * 2, side * (basinHalf + 0.24), innerWallMidY, HAWZ_CENTER_Z, TAG_MARBLE);
  }
  // Stepped inner wet coping shelf around the Hawz water edge (y = 0.22m..0.56m)
  for (const side of [-1, 1]) {
    dry.addBox(HAWZ_HALF * 2, HAWZ_TOP_Y - 0.08, rimThickness, 0, 0.08 + (HAWZ_TOP_Y - 0.08) * 0.5, HAWZ_CENTER_Z + side * (basinHalf + rimThickness * 0.5), TAG_MARBLE);
    dry.addBox(rimThickness, HAWZ_TOP_Y - 0.08, basinHalf * 2, side * (basinHalf + rimThickness * 0.5), 0.08 + (HAWZ_TOP_Y - 0.08) * 0.5, HAWZ_CENTER_Z, TAG_MARBLE);
  }
  // Molded top lip coping framing inner basin edge & outer Hawz perimeter
  for (const side of [-1, 1]) {
    dry.addBox(HAWZ_HALF * 2 + 0.22, 0.10, 0.42, 0, HAWZ_TOP_Y + 0.04, HAWZ_CENTER_Z + side * (HAWZ_HALF - 0.15), TAG_MARBLE);
    dry.addBox(0.42, 0.10, HAWZ_HALF * 2 - 0.6, side * (HAWZ_HALF - 0.15), HAWZ_TOP_Y + 0.04, HAWZ_CENTER_Z, TAG_MARBLE);
    wet.addBox(basinHalf * 2 + 0.6, 0.12, 0.38, 0, 0.42, HAWZ_CENTER_Z + side * (basinHalf + 0.18), TAG_MARBLE);
    wet.addBox(0.38, 0.12, basinHalf * 2, side * (basinHalf + 0.18), 0.42, HAWZ_CENTER_Z, TAG_MARBLE);
  }

  // Broad marble stepping curbs ascending from walkways (y = 0.14m) onto Hawz terrace (y = 0.56m)
  // Placed at all 4 chamfered corners of the Hawz platform so the water channels flow cleanly past the cardinal midpoints!
  const stepPositions: Array<[number, number, number]> = [
    [-6.2, HAWZ_CENTER_Z - HAWZ_HALF - 0.55, 0],
    [6.2, HAWZ_CENTER_Z - HAWZ_HALF - 0.55, 0],
    [-6.2, HAWZ_CENTER_Z + HAWZ_HALF + 0.55, Math.PI],
    [6.2, HAWZ_CENTER_Z + HAWZ_HALF + 0.55, Math.PI],
  ];
  for (const [sx, sz, rotY] of stepPositions) {
    const sMat = new THREE.Matrix4().makeTranslation(sx, 0, sz).multiply(new THREE.Matrix4().makeRotationY(rotY));
    const stepC = new GeometryCollector();
    stepC.addBox(3.8, 0.40, 0.65, 0, 0.20, 0.24, TAG_MARBLE);
    stepC.addBox(4.1, 0.26, 0.68, 0, 0.13, -0.32, TAG_MARBLE);
    dry.addPreservingTags(stepC.build(true), sMat, true);
  }

  // --- 5) Central Line of Carved Marble Lotus Fountain Nozzles down North & South Channels + Hawz Corners ---
  for (const n of FOUNTAIN_NOZZLES) {
    const s = n.scale;
    wet.addCylinder(0.16 * s, 0.24 * s, 0.55 * s, 8, n.x, -0.18, n.z, TAG_MARBLE);
    wet.addCylinder(0.19 * s, 0.12 * s, 0.22 * s, 10, n.x, 0.16 * s, n.z, TAG_MARBLE);
    wet.addCylinder(0.05 * s, 0.14 * s, 0.20 * s, 10, n.x, 0.34 * s, n.z, TAG_MARBLE);
  }

  return {
    wetMarbleRimsGeo: wet.build(true),
    hawzDryMarbleGeo: dry.build(true),
  };
}

/**
 * Builds one human-scale sculpted white Makrana marble imperial bench (like the famous
 * Taj Mahal Hawz bench: 2.35m wide, 0.48m seat height, carved Mughal scroll backrest).
 */
function buildMarbleBenchGeometry(): THREE.BufferGeometry {
  const c = new GeometryCollector();
  // Seat slab at y = 0.44..0.52m
  c.addBox(2.35, 0.10, 0.72, 0, 0.47, 0, TAG_MARBLE);
  // Carved pedestal legs & stretcher bar
  for (const sx of [-0.94, 0.94]) {
    c.addBox(0.18, 0.42, 0.64, sx, 0.21, 0, TAG_MARBLE);
    c.addBox(0.24, 0.08, 0.70, sx, 0.04, 0, TAG_MARBLE);
    // Molded armrests
    c.addBox(0.14, 0.28, 0.68, sx, 0.64, -0.02, TAG_MARBLE);
  }
  // Scalloped backrest panel with recessed marble molding
  c.addBox(2.26, 0.56, 0.10, 0, 0.78, -0.32, TAG_PARAPET_FRIEZE);
  c.addBox(2.38, 0.09, 0.14, 0, 1.08, -0.32, TAG_MARBLE);
  return c.build(true);
}

/**
 * Builds the red sandstone Charbagh walkways, plinth apron plaza, sunken lawn curbs,
 * garden perimeter arcaded walls, and authentic flanking Mosque (West) & Jawab (East) silhouettes.
 */
function buildCharbaghSandstoneGeometry(): THREE.BufferGeometry {
  const c = new GeometryCollector();

  // 1) North Forecourt Red-Sandstone Apron Plaza around the Taj marble plinth base
  //    Spans x in [-132, +132], z in [-48, +60.2] at y = 0.0..0.14m (flush with plinth base y = 0)
  //    Leave clean cutout under marble plinth core so no z-fighting!
  c.addBox(264, WALKWAY_Y, 13.0, 0, WALKWAY_Y * 0.5, 53.7, TAG_WALKWAY_PAVER); // south apron in front of plinth
  c.addBox(84, WALKWAY_Y, 108.0, -89.5, WALKWAY_Y * 0.5, 0.0, TAG_WALKWAY_PAVER); // west mosque court
  c.addBox(84, WALKWAY_Y, 108.0, 89.5, WALKWAY_Y * 0.5, 0.0, TAG_WALKWAY_PAVER); // east jawab court
  // North terrace rim apron edge along Yamuna overlook
  c.addBox(264, 1.2, 6.0, 0, -0.46, -50.2, TAG_SANDSTONE);

  // 2) Broad Red-Sandstone Walkways flanking North & South Reflecting Channels (width 4.8m each side)
  const walkW = 4.9;
  const walkCenterX = 2.95 + 0.74 + walkW * 0.5; // 6.14m
  for (const side of [-1, 1]) {
    // North walkway segment (z = 59.8..97.8)
    c.addBox(walkW, WALKWAY_Y, 38.2, side * walkCenterX, WALKWAY_Y * 0.5, 78.8, TAG_WALKWAY_PAVER);
    // South walkway segment (z = 114.2..155.5)
    c.addBox(walkW, WALKWAY_Y, 41.5, side * walkCenterX, WALKWAY_Y * 0.5, 134.85, TAG_WALKWAY_PAVER);

    // Low molded red-sandstone outer curbs separating walkways from sunken Charbagh lawns
    const curbX = side * (walkCenterX + walkW * 0.5 + 0.22);
    c.addBox(0.42, 0.28, 37.6, curbX, 0.10, 78.8, TAG_SANDSTONE);
    c.addBox(0.42, 0.28, 41.0, curbX, 0.10, 134.8, TAG_SANDSTONE);
  }

  // Plaza paving framing the raised marble Hawz platform & East-West cross walkways (z = 106m)
  for (const sideZ of [-1, 1]) {
    c.addBox(148.0, WALKWAY_Y, 4.4, 0, WALKWAY_Y * 0.5, HAWZ_CENTER_Z + sideZ * (2.4 + 0.65 + 2.2), TAG_WALKWAY_PAVER);
    c.addBox(148.0, 0.26, 0.40, 0, 0.10, HAWZ_CENTER_Z + sideZ * (2.4 + 0.65 + 4.45), TAG_SANDSTONE);
  }
  // South forecourt plaza directly in front of the Great Gate (z = 152.8..157.5)
  c.addBox(66.0, WALKWAY_Y, 5.4, 0, WALKWAY_Y * 0.5, 155.2, TAG_WALKWAY_PAVER);

  // 3) Flanking Red Sandstone Mosque (West, x = -112m) & Symmetrical Jawab (East, x = +112m)
  //    Authentic Shahjahani composition: triple white Makrana marble bulbous domes + red sandstone pishtaq!
  for (const side of [-1, 1]) {
    const px = side * 112.0;
    const facing = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    const pav = new GeometryCollector();

    // Raised red sandstone base platform (52m long x 20m deep x 1.2m tall)
    pav.addBox(54.0, 1.2, 22.0, 0, 0.6, 0, TAG_SANDSTONE);
    // Main facade body
    pav.addBox(48.0, 13.5, 16.0, 0, 1.2 + 6.75, -1.5, TAG_SANDSTONE);
    // Central towering sandstone pishtaq with pointed arch opening & white marble trim
    const mPish = createMughalArchSpandrelGeometry(14.0, 18.8, 9.2, 7.2, 13.8, 1.8, 12);
    mPish.translate(0, 1.2, 6.4);
    pav.add(mPish, TAG_SANDSTONE);
    pav.addBox(14.4, 0.45, 0.3, 0, 20.1, 7.2, TAG_GATE_MARBLE);
    // Two flanking arched wing portals
    for (const s of [-1, 1]) {
      const wArch = createMughalArchSpandrelGeometry(11.0, 12.2, 6.8, 5.2, 9.2, 1.2, 10);
      wArch.translate(s * 14.5, 1.2, 6.2);
      pav.add(wArch, TAG_SANDSTONE);
    }
    // Triple white Makrana marble bulbous domes crowning the roof!
    const mainDome = createBulbousDomeGeometry(5.6, 6.4, 11.4, 24);
    mainDome.translate(0, 15.2, -1.2);
    pav.add(mainDome, TAG_GATE_MARBLE);
    for (const s of [-1, 1]) {
      const sideDome = createBulbousDomeGeometry(3.4, 3.85, 6.8, 18);
      sideDome.translate(s * 14.2, 15.0, -1.2);
      pav.add(sideDome, TAG_GATE_MARBLE);
    }
    // Four corner white marble chhatris
    for (const sx of [-22.5, 22.5]) {
      for (const sz of [-8.0, 5.2]) {
        pav.addCylinder(1.25, 1.35, 3.2, 8, sx, 16.3, sz, TAG_GATE_MARBLE);
        const cd = createBulbousDomeGeometry(1.3, 1.48, 2.2, 12);
        cd.translate(sx, 17.85, sz);
        pav.add(cd, TAG_GATE_MARBLE);
      }
    }

    const m = new THREE.Matrix4().makeTranslation(px, 0, 0).multiply(new THREE.Matrix4().makeRotationY(facing));
    c.addPreservingTags(pav.build(true), m, true);
  }

  // 4) Red Sandstone Charbagh Enclosure Perimeter Walls (East, West, and South wings flanking Great Gate)
  const wallH = 6.8;
  // East & West enclosure walls (x = ±148m, z = -48..+168m)
  for (const side of [-1, 1]) {
    c.addBox(1.8, wallH, 218.0, side * 148.0, wallH * 0.5, 60.0, TAG_SANDSTONE);
    c.addBox(2.2, 0.45, 218.0, side * 148.0, wallH + 0.22, 60.0, TAG_GATE_MARBLE);
    // South perimeter wings extending outward from the Great Gate to East/West walls
    const southWingLen = 148.0 - 22.0; // 126m
    c.addBox(southWingLen, wallH, 2.2, side * (22.0 + southWingLen * 0.5), wallH * 0.5, GREAT_GATE_Z, TAG_SANDSTONE);
    c.addBox(southWingLen, 0.45, 2.5, side * (22.0 + southWingLen * 0.5), wallH + 0.22, GREAT_GATE_Z, TAG_GATE_MARBLE);
    // Corner red sandstone octagonal watchtowers (burj) at riverfront & garden corners
    c.addCylinder(5.2, 5.6, 13.5, 8, side * 147.0, 6.75, -48.0, TAG_SANDSTONE, Math.PI / 8);
    const burjDome = createBulbousDomeGeometry(3.8, 4.2, 5.5, 16);
    burjDome.translate(side * 147.0, 14.2, -48.0);
    c.add(burjDome, TAG_GATE_MARBLE);
  }

  return c.build(true);
}

/**
 * Builds the Charbagh emerald turf parterres, sunken reflecting pool stone beds,
 * sloping alluvial Yamuna riverbank, broad Yamuna River surface, and far northern floodplain.
 */
function buildGardenAndYamunaTerrainGeometry(): THREE.BufferGeometry {
  const c = new GeometryCollector();

  // 1) Four Verdant Sunken Charbagh Grass Parterre Quadrants (continuous y = -0.02m top inside garden!)
  c.addBox(304.0, 0.32, 130.0, 0, -0.18, 112.0, 0);
  // Subtle dark turquoise sunken pool floor slabs strictly beneath the actual water channels (y = -0.45m)
  c.addBox(7.2, 0.16, 98.0, 0, -0.52, 106.0, 2);
  c.addBox(132.0, 0.16, 6.2, 0, -0.52, HAWZ_CENTER_Z, 2);
  c.addBox(13.0, 0.16, 13.0, 0, -0.52, HAWZ_CENTER_Z, 2);

  // Extended south & side Agra garden lawns outside walls so free-fly never sees void (flush at -0.02m)
  c.addBox(760.0, 0.24, 420.0, 0, -0.14, 210.0, 0);

  // 2) Northern Alluvial Yamuna Riverbank sloping down from behind the Taj plinth (z = -47..-86m, Tag 1)
  const bankGeo = new THREE.PlaneGeometry(760, 48, 32, 10);
  bankGeo.rotateX(-Math.PI / 2);
  const bPos = bankGeo.getAttribute('position');
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const zLocal = bPos.getZ(i); // -24 (north) to +24 (south)
    const t = THREE.MathUtils.clamp((zLocal + 24) / 48, 0, 1); // 0 = river edge, 1 = plinth edge
    const gentleRipple = Math.sin(x * 0.04) * 0.28 + Math.cos(x * 0.11 + zLocal * 0.2) * 0.14;
    bPos.setY(i, THREE.MathUtils.lerp(-4.2, -0.2, Math.pow(t, 1.35)) + gentleRipple * (1 - t));
  }
  bankGeo.computeVertexNormals();
  bankGeo.translate(0, 0, -72.0);
  c.add(bankGeo, 1);

  // 3) Broad Tranquil Yamuna River Surface (z = -84..-255m at y = -3.8m, Tag 2)
  const riverGeo = new THREE.PlaneGeometry(860, 185, 16, 8);
  riverGeo.rotateX(-Math.PI / 2);
  riverGeo.translate(0, -3.8, -172.0);
  c.add(riverGeo, 2);

  // 4) Distant Misty Northern Floodplain & Mehtab Bagh opposite bank (z = -245..-620m, Tag 1)
  const farBank = new THREE.PlaneGeometry(920, 380, 24, 10);
  farBank.rotateX(-Math.PI / 2);
  const fPos = farBank.getAttribute('position');
  for (let i = 0; i < fPos.count; i++) {
    const x = fPos.getX(i);
    const z = fPos.getZ(i);
    const rise = THREE.MathUtils.clamp((-z + 190) / 380, 0, 1);
    const hills = Math.sin(x * 0.018) * 1.4 + Math.cos(x * 0.042 + z * 0.025) * 0.85;
    fPos.setY(i, -3.9 + rise * 4.5 + hills * rise);
  }
  farBank.computeVertexNormals();
  farBank.translate(0, 0, -430.0);
  c.add(farBank, 1);

  return c.build(true);
}

/**
 * Builds recessed cast-bronze slotted water drainage runnel grates along the south plinth apron
 * (base of ceremonial stairs), across red-sandstone walkways, and beside the Hawz stepping curbs.
 */
function buildBronzeRunnelGratesGeometry(): THREE.BufferGeometry {
  const c = new GeometryCollector();
  const topY = WALKWAY_Y + 0.008;

  const addRunnelX = (cx: number, cz: number, lengthX: number, widthZ: number, barStep = 0.22): void => {
    // Dark recessed trough rim rails framing the bronze drainage slot
    c.addBox(lengthX, 0.024, 0.036, cx, topY, cz - widthZ * 0.5, 0);
    c.addBox(lengthX, 0.024, 0.036, cx, topY, cz + widthZ * 0.5, 0);
    // Dark recessed bronze bed floor underneath the grate slots
    c.addBox(lengthX - 0.04, 0.012, widthZ - 0.04, cx, topY - 0.010, cz, 0);
    // Transverse cast-bronze grate slats
    const bars = Math.max(3, Math.floor(lengthX / barStep));
    for (let i = 0; i <= bars; i++) {
      const bx = cx - lengthX * 0.5 + (i / bars) * lengthX;
      c.addBox(0.034, 0.022, widthZ - 0.02, bx, topY + 0.002, cz, 0);
    }
  };

  // 1) South Plinth Stair Apron Drainage Runnel cleanly between & outside stair cheek piers (zero pier intersection!)
  addRunnelX(0, 59.78, 9.2, 0.28, 0.24);
  addRunnelX(-9.3, 59.78, 4.4, 0.28, 0.24);
  addRunnelX(9.3, 59.78, 4.4, 0.28, 0.24);

  // 2) Transverse Charbagh Walkway Irrigation Runnel Grates connecting pool curbs to sunken lawns (z=65.4 visible in ?cam=seam!)
  const runnelZs = [65.4, 79.8, 93.2, 121.0, 134.8, 147.2];
  for (const rz of runnelZs) {
    for (const side of [-1, 1]) {
      addRunnelX(side * 6.14, rz, 4.78, 0.24, 0.24);
    }
  }

  // 3) Hawz Stepping Curb Base Drainage Grates (all 4 corner approaches)
  for (const sx of [-6.2, 6.2]) {
    for (const sz of [HAWZ_CENTER_Z - HAWZ_HALF - 1.38, HAWZ_CENTER_Z + HAWZ_HALF + 1.38]) {
      addRunnelX(sx, sz, 3.7, 0.22, 0.24);
    }
  }

  return c.build(true);
}

/**
 * Builds 1 GPU-driven parabolic fountain water-arc particle system (1 draw call!)
 * emitting graceful 8-spoke crown water jets from every carved marble lotus bud
 * along the Al-Kawthar reflecting channels and raised Hawz lotus tank!
 */
function buildFountainArcParticles(fogUniforms: AtmosphereFogUniforms): {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
} {
  const rand = seededRand(1648);
  const origins: number[] = [];
  const velocities: number[] = [];
  const seeds: number[] = []; // (phase, lifeSec, size, sparklePhase)

  for (const n of FOUNTAIN_NOZZLES) {
    const spokes = n.isGrand ? 10 : 8;
    const perSpoke = n.isGrand ? 22 : 18;
    const baseVy = n.isGrand ? 4.95 : 3.95;
    // Sleeker, tighter Mughal fountain plumes matching Agra lotus jets (no sprawling snow-dot spray!)
    const baseVr = n.isGrand ? 0.58 : 0.44;

    for (let s = 0; s < spokes; s++) {
      const spokeAng = (s / spokes) * Math.PI * 2 + (n.z * 0.13);
      for (let k = 0; k < perSpoke; k++) {
        const ang = spokeAng + (rand() - 0.5) * 0.12;
        const vy = baseVy * (0.92 + rand() * 0.16);
        const vr = baseVr * (0.86 + rand() * 0.24);
        const dropH = Math.max(0.05, n.tipY - WATER_LEVEL);
        const flightT = (vy + Math.sqrt(vy * vy + 19.6 * dropH)) / 9.8;

        origins.push(n.x, n.tipY, n.z);
        velocities.push(Math.cos(ang) * vr, vy, Math.sin(ang) * vr);
        seeds.push((k / perSpoke + rand() * 0.04) % 1.0, flightT, (n.isGrand ? 3.1 : 2.5) + rand() * 1.1, rand() * 6.283);
      }
    }

    // Continuous aerated central vertical jet column rising smoothly from each carved lotus nozzle
    const plumeDrops = n.isGrand ? 48 : 32;
    for (let p = 0; p < plumeDrops; p++) {
      const ang = rand() * Math.PI * 2;
      const vy = (n.isGrand ? 5.35 : 4.25) * (0.88 + rand() * 0.18);
      const vr = 0.04 + rand() * 0.10;
      const dropH = Math.max(0.05, n.tipY - WATER_LEVEL);
      const flightT = (vy + Math.sqrt(vy * vy + 19.6 * dropH)) / 9.8;
      origins.push(n.x, n.tipY, n.z);
      velocities.push(Math.cos(ang) * vr, vy, Math.sin(ang) * vr);
      seeds.push((p / plumeDrops + rand() * 0.03) % 1.0, flightT, (n.isGrand ? 3.4 : 2.7) + rand() * 1.0, rand() * 6.283);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(origins, 3));
  geo.setAttribute('aVel', new THREE.Float32BufferAttribute(velocities, 3));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 4));
  // Explicit bounding sphere covering entire Al-Kawthar fountain corridor so frustum culling works accurately!
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 106.5), 55.0);

  const material = new THREE.ShaderMaterial({
    name: 'TajFountainWaterArcs',
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uWaterLevel: { value: WATER_LEVEL },
      uAtmoFogColor: fogUniforms.uAtmoFogColor,
      uAtmoSunScatterColor: fogUniforms.uAtmoSunScatterColor,
      uAtmoMistColor: fogUniforms.uAtmoMistColor,
      uAtmoSunDir: fogUniforms.uAtmoSunDir,
      uAtmoFogDensity: fogUniforms.uAtmoFogDensity,
      uAtmoMistBaseY: fogUniforms.uAtmoMistBaseY,
      uAtmoMistFalloff: fogUniforms.uAtmoMistFalloff,
      uAtmoMistStrength: fogUniforms.uAtmoMistStrength,
      uAtmoTime: fogUniforms.uAtmoTime,
      uAtmoNightFactor: fogUniforms.uAtmoNightFactor,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aVel;
      attribute vec4 aSeed; // x=phase, y=flightT, z=size, w=sparklePhase
      uniform float uTime;
      uniform float uWaterLevel;

      varying float vLifeFrac;
      varying float vSparkle;
      varying vec3 vWorldPos;

      void main() {
        float lifeFrac = fract( uTime / max( aSeed.y, 0.2 ) + aSeed.x );
        float age = lifeFrac * aSeed.y;
        // Parabolic ballistic water droplet trajectory under 9.8 m/s² gravity + light Agra breeze drift
        vec3 p = position + aVel * age + vec3( 0.0, -4.9 * age * age, 0.0 );
        p.x += sin( uTime * 0.8 + position.z * 0.12 ) * 0.05 * age * age;
        p.y = max( p.y, uWaterLevel + 0.01 );

        vLifeFrac = lifeFrac;
        vSparkle = 0.5 + 0.5 * sin( uTime * 9.5 + aSeed.w + lifeFrac * 12.0 );
        vWorldPos = ( modelMatrix * vec4( p, 1.0 ) ).xyz;

        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mv;
        float dist = max( -mv.z, 1.0 );
        // Vertically motion-blurred fine water-jet ribbons (eliminates discrete floating snow-dot look in stills!)
        float stretch = mix( 0.85, 1.38, sin( lifeFrac * 3.14159 ) );
        gl_PointSize = clamp( aSeed.z * stretch * ( 17.5 / dist ), 1.4, 6.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vLifeFrac;
      varying float vSparkle;
      varying vec3 vWorldPos;

      ${YAMUNA_MIST_DECLS}

      void main() {
        // Shutter-blurred vertical water streak ellipse (2.6x taller than wide -> continuous aerated plume!)
        vec2 c = ( gl_PointCoord - 0.5 ) * vec2( 2.6, 1.05 );
        float d = length( c );
        if ( d > 0.5 ) discard;

        // Soft glowing aerated water mist core
        float core = smoothstep( 0.5, 0.04, d );
        float fadeIO = smoothstep( 0.0, 0.07, vLifeFrac ) * ( 1.0 - smoothstep( 0.86, 1.0, vLifeFrac ) );

        vec3 V = normalize( cameraPosition - vWorldPos );
        vec3 L = normalize( uAtmoSunDir );
        float backLit = pow( clamp( dot( V, -L ), 0.0, 1.0 ), 3.2 );
        float dayFac = 1.0 - uAtmoNightFactor;

        vec3 baseSpray = mix( vec3( 0.70, 0.78, 0.84 ), vec3( 0.44, 0.52, 0.66 ), uAtmoNightFactor );
        vec3 sunGlint = uAtmoSunScatterColor * ( 0.36 + 1.15 * backLit * dayFac ) * ( 0.6 + 0.6 * vSparkle );
        vec3 col = baseSpray * ( 0.52 + 0.42 * dayFac ) + sunGlint * core;
        col += uAtmoSunScatterColor * pow( vSparkle, 6.0 ) * ( 0.32 + 0.8 * backLit ) * dayFac * core;

        col = applyYamunaAerialMist( col, vWorldPos, cameraPosition );
        float alpha = core * core * fadeIO * mix( 0.30, 0.20, uAtmoNightFactor );
        if ( alpha < 0.01 ) discard;
        gl_FragColor = vec4( col, alpha );
      }
    `,
  });

  const points = new THREE.Points(geo, material);
  points.name = 'al_kawthar_fountain_arcs';
  points.castShadow = false;
  points.receiveShadow = false;
  points.renderOrder = 4;
  setStageblockMeta(points, { role: 'atmosphere', allowFloat: true, allowOverlap: true });
  return { points, material };
}

/**
 * Slender swept-wing gliding bird silhouette for distant high-altitude Yamuna river mist life.
 */
function buildBirdGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    // Left inner wing
    0, 0, 0.30, -0.45, 0.12, 0.02, 0, 0.04, -0.22,
    // Left outer swept tip
    -0.45, 0.12, 0.02, -0.96, 0.20, -0.24, 0, 0.04, -0.22,
    // Right inner wing
    0, 0, 0.30, 0, 0.04, -0.22, 0.45, 0.12, 0.02,
    // Right outer swept tip
    0.45, 0.12, 0.02, 0, 0.04, -0.22, 0.96, 0.20, -0.24,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export function buildCharbaghGardens(
  materials: TajMaterialPalette,
  fogUniforms: AtmosphereFogUniforms,
  pbrPack: TajPbrAssetPack,
): CharbaghHandle {
  const group = new THREE.Group();
  group.name = 'charbagh_gardens';

  // 1) Great Gate (Darwaza-i-Rauza) at z = +165m
  const greatGateGeo = buildGreatGateGeometry();
  const greatGateMesh = new THREE.Mesh(greatGateGeo, materials.sandstone);
  greatGateMesh.name = 'darwaza_i_rauza_great_gate';
  greatGateMesh.castShadow = true;
  greatGateMesh.receiveShadow = true;
  setStageblockMeta(greatGateMesh, { role: 'support', allowOverlap: true });
  group.add(greatGateMesh);

  // 2) Charbagh Red Sandstone Walkways, Aprons, Perimeter Walls & Flanking Mosque / Jawab
  const sandstoneGeo = buildCharbaghSandstoneGeometry();
  const sandstoneMesh = new THREE.Mesh(sandstoneGeo, materials.sandstone);
  sandstoneMesh.name = 'charbagh_sandstone';
  sandstoneMesh.castShadow = true;
  sandstoneMesh.receiveShadow = true;
  setStageblockMeta(sandstoneMesh, { role: 'terrain', allowOverlap: true });
  group.add(sandstoneMesh);

  // 3) Wet-Rimmed Marble Pool Curbs, Hawz Inner Basin Walls & Fountain Nozzles
  const { wetMarbleRimsGeo, hawzDryMarbleGeo } = buildPoolRimsAndHawz();
  const wetMarbleRimsMesh = new THREE.Mesh(wetMarbleRimsGeo, materials.wetMarble);
  wetMarbleRimsMesh.name = 'al_kawthar_wet_marble_rims';
  wetMarbleRimsMesh.castShadow = true;
  wetMarbleRimsMesh.receiveShadow = true;
  setStageblockMeta(wetMarbleRimsMesh, { role: 'support', allowOverlap: true });
  group.add(wetMarbleRimsMesh);

  // 4) Elevated Hawz Marble Terrace Platform & Stepping Curbs
  const hawzMarbleMesh = new THREE.Mesh(hawzDryMarbleGeo, materials.marble);
  hawzMarbleMesh.name = 'hawz_marble_tank_platform';
  hawzMarbleMesh.castShadow = true;
  hawzMarbleMesh.receiveShadow = true;
  setStageblockMeta(hawzMarbleMesh, { role: 'support', allowOverlap: true });
  group.add(hawzMarbleMesh);

  // 5) Four Sculpted White Marble Benches instanced into 1 draw call (grounded cleanly on Hawz y = 0.56m!)
  const benchGeo = buildMarbleBenchGeometry();
  const benchesGroup = new THREE.Group();
  benchesGroup.name = 'hawz_marble_benches';
  const benchesInst = new THREE.InstancedMesh(benchGeo, materials.marble, 4);
  benchesInst.name = 'hawz_marble_benches_inst';
  benchesInst.castShadow = true;
  benchesInst.receiveShadow = true;
  const benchSpecs: Array<{ x: number; z: number; rotY: number }> = [
    { x: 0, z: HAWZ_CENTER_Z - 6.85, rotY: Math.PI },
    { x: 0, z: HAWZ_CENTER_Z + 6.85, rotY: 0 },
    { x: -6.85, z: HAWZ_CENTER_Z, rotY: Math.PI / 2 },
    { x: 6.85, z: HAWZ_CENTER_Z, rotY: -Math.PI / 2 },
  ];
  const benchDummy = new THREE.Object3D();
  benchSpecs.forEach((spec, idx) => {
    benchDummy.position.set(spec.x, HAWZ_TOP_Y - 0.01, spec.z);
    benchDummy.rotation.set(0, spec.rotY, 0);
    benchDummy.scale.set(1, 1, 1);
    benchDummy.updateMatrix();
    benchesInst.setMatrixAt(idx, benchDummy.matrix);
  });
  benchesInst.instanceMatrix.needsUpdate = true;
  setStageblockMeta(benchesInst, {
    role: 'prop',
    relation: { kind: 'groundedOn', targetName: 'hawz_marble_tank_platform', sink: 0.01 },
  });
  benchesGroup.add(benchesInst);
  group.add(benchesGroup);

  // 6) Charbagh Turf Lawns, Sloping Yamuna Riverbank, River & Far Misty Plains
  const terrainGeo = buildGardenAndYamunaTerrainGeometry();
  const terrainMesh = new THREE.Mesh(terrainGeo, materials.gardenTerrain);
  terrainMesh.name = 'charbagh_lawns_and_yamuna';
  terrainMesh.castShadow = false;
  terrainMesh.receiveShadow = true;
  setStageblockMeta(terrainMesh, { role: 'terrain', allowOverlap: true });
  group.add(terrainMesh);

  // 6b) Recessed Cast-Bronze Slotted Water Drainage Runnels (1 merged mesh, human-scale craft!)
  const bronzeGratesGeo = buildBronzeRunnelGratesGeometry();
  const bronzeGratesMesh = new THREE.Mesh(bronzeGratesGeo, materials.bronze);
  bronzeGratesMesh.name = 'charbagh_bronze_runnel_grates';
  bronzeGratesMesh.castShadow = false;
  bronzeGratesMesh.receiveShadow = true;
  setStageblockMeta(bronzeGratesMesh, { role: 'terrain', allowOverlap: true });
  group.add(bronzeGratesMesh);

  // 7) Pass 4 Photographic Foliage Card System: Stageblock-compiled Nano Banana Cypresses + Mughal Hedges!
  const foliageCards = createFoliageCardSystem(fogUniforms, pbrPack);
  const rand = seededRand(1632); // Year Taj Mahal construction began!

  interface TreePlacement {
    x: number;
    z: number;
    scaleY: number;
    scaleXZ: number;
    yaw: number;
    leanX: number;
    leanZ: number;
    tint: THREE.Color;
  }
  const treeList: TreePlacement[] = [];

  const pushCypress = (x: number, z: number, heightScale: number, widthScale: number): void => {
    // Subtle near-white botanical variation preserving our photographic cypress needle detail
    const tint = new THREE.Color().setHSL(
      0.26 + (rand() - 0.5) * 0.05,
      0.10 + rand() * 0.10,
      0.86 + (rand() - 0.5) * 0.20,
    );
    treeList.push({
      x,
      z,
      scaleY: heightScale,
      scaleXZ: widthScale * 1.08,
      yaw: rand() * Math.PI * 2,
      leanX: (rand() - 0.5) * 0.04,
      leanZ: (rand() - 0.5) * 0.04,
      tint,
    });
  };

  // Iconic flanking cypress avenue along North channel (x = ±10.65m, cleanly behind low clipped Mughal boxwood border!)
  for (let z = 65.8; z <= 95.2; z += 5.4) {
    for (const side of [-1, 1]) {
      pushCypress(
        side * (10.65 + (rand() - 0.5) * 0.24),
        z + (rand() - 0.5) * 0.32,
        0.82 + rand() * 0.36,
        0.90 + rand() * 0.22,
      );
    }
  }
  // Flanking cypress avenue along South channel (z = 117..149m)
  for (let z = 117.5; z <= 149.0; z += 5.4) {
    for (const side of [-1, 1]) {
      pushCypress(
        side * (10.65 + (rand() - 0.5) * 0.24),
        z + (rand() - 0.5) * 0.32,
        0.84 + rand() * 0.38,
        0.90 + rand() * 0.22,
      );
    }
  }
  // East-West cross avenue cypresses kept outside |x| >= 24m so Hero three-quarter view across Hawz stays unobstructed!
  for (let x = 25.0; x <= 60.0; x += 8.5) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pushCypress(
          sx * x + (rand() - 0.5) * 0.4,
          HAWZ_CENTER_Z + sz * 9.5 + (rand() - 0.5) * 0.3,
          0.76 + rand() * 0.36,
          0.86 + rand() * 0.22,
        );
      }
    }
  }
  // Outer Charbagh garden framing groves (kept clear of Hero sightline corridor!)
  for (let i = 0; i < 36; i++) {
    const sx = i % 2 === 0 ? -1 : 1;
    const gx = sx * (30 + rand() * 94);
    const gz = 68 + rand() * 82;
    if (Math.abs(gz - HAWZ_CENTER_Z) < 14.0) continue;
    pushCypress(gx, gz, 0.96 + rand() * 0.62, 1.12 + rand() * 0.48);
  }

  const cypressMesh = new THREE.InstancedMesh(
    foliageCards.cypressGeometry,
    foliageCards.cypressMaterial,
    treeList.length,
  );
  cypressMesh.name = 'charbagh_cypress_avenue';
  cypressMesh.castShadow = true;
  cypressMesh.receiveShadow = true;
  setStageblockMeta(cypressMesh, {
    role: 'foliage',
    allowOverlap: true,
    relation: { kind: 'groundedOn', targetName: 'charbagh_lawns_and_yamuna', sink: 0.06 },
  });

  const dummy = new THREE.Object3D();
  treeList.forEach((t, idx) => {
    // Grounded directly on the -0.02m Charbagh lawn surface (0.0m gap!)
    dummy.position.set(t.x, -0.02, t.z);
    dummy.rotation.set(t.leanX, t.yaw, t.leanZ);
    dummy.scale.set(t.scaleXZ, t.scaleY, t.scaleXZ);
    dummy.updateMatrix();
    cypressMesh.setMatrixAt(idx, dummy.matrix);
    cypressMesh.setColorAt(idx, t.tint);
  });
  cypressMesh.instanceMatrix.needsUpdate = true;
  if (cypressMesh.instanceColor) cypressMesh.instanceColor.needsUpdate = true;
  group.add(cypressMesh);

  // 7b) Low Geometric Clipped Mughal Boxwood Hedge Borders separating sandstone walkways from Charbagh lawns!
  interface HedgePlacement {
    x: number;
    z: number;
    rotY: number;
    scaleZ: number;
    scaleY: number;
    tint: THREE.Color;
  }
  const hedgeList: HedgePlacement[] = [];
  const pushHedgeRow = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
  ): void => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const totalLen = Math.hypot(dx, dz);
    const segs = Math.max(1, Math.round(totalLen / 3.0));
    const segLen = totalLen / segs;
    const rotY = Math.atan2(dx, dz);
    for (let i = 0; i < segs; i++) {
      const f = (i + 0.5) / segs;
      const tint = new THREE.Color().setHSL(
        0.27 + (rand() - 0.5) * 0.05,
        0.15 + rand() * 0.12,
        0.86 + (rand() - 0.5) * 0.18,
      );
      hedgeList.push({
        x: x0 + dx * f,
        z: z0 + dz * f,
        rotY,
        scaleZ: segLen / 3.0,
        scaleY: 0.92 + rand() * 0.16,
        tint,
      });
    }
  };

  for (const side of [-1, 1]) {
    // North & South main walkway inner lawn borders (just outside the x = ±8.81m red sandstone curb!)
    pushHedgeRow(side * 9.42, 61.5, side * 9.42, 97.4);
    pushHedgeRow(side * 9.42, 114.6, side * 9.42, 151.0);
    // East-West cross walkway borders framing all 4 sunken Charbagh lawn quadrants
    pushHedgeRow(side * 9.7, HAWZ_CENTER_Z - 7.92, side * 62.0, HAWZ_CENTER_Z - 7.92);
    pushHedgeRow(side * 9.7, HAWZ_CENTER_Z + 7.92, side * 62.0, HAWZ_CENTER_Z + 7.92);
    // North forecourt apron lawn border (along z = 60.8m)
    pushHedgeRow(side * 9.7, 60.85, side * 62.0, 60.85);
  }

  const hedgesMesh = new THREE.InstancedMesh(
    foliageCards.hedgeSegmentGeometry,
    foliageCards.hedgeMaterial,
    hedgeList.length,
  );
  hedgesMesh.name = 'charbagh_mughal_hedge_borders';
  hedgesMesh.customDepthMaterial = foliageCards.hedgeDepthMaterial;
  hedgesMesh.castShadow = true;
  hedgesMesh.receiveShadow = true;
  setStageblockMeta(hedgesMesh, {
    role: 'foliage',
    allowOverlap: true,
    relation: { kind: 'groundedOn', targetName: 'charbagh_lawns_and_yamuna', sink: 0.04 },
  });

  hedgeList.forEach((h, idx) => {
    dummy.position.set(h.x, -0.02, h.z);
    dummy.rotation.set(0, h.rotY, 0);
    dummy.scale.set(1.0, h.scaleY, h.scaleZ);
    dummy.updateMatrix();
    hedgesMesh.setMatrixAt(idx, dummy.matrix);
    hedgesMesh.setColorAt(idx, h.tint);
  });
  hedgesMesh.instanceMatrix.needsUpdate = true;
  if (hedgesMesh.instanceColor) hedgesMesh.instanceColor.needsUpdate = true;
  group.add(hedgesMesh);

  // 7c) Distant Misty Agra Neem / Banyan Treeline wrapping behind the East/West perimeter walls & across Yamuna!
  //     (1 InstancedMesh, role: 'foliage', castShadow: false -> only +2 calls, fills empty flat horizon gaps!)
  interface TreelineSpec {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    yaw: number;
    tint: THREE.Color;
  }
  const treelineList: TreelineSpec[] = [];
  const pushBgTree = (x: number, y: number, z: number, scaleMin: number, scaleMax: number): void => {
    const sc = scaleMin + rand() * (scaleMax - scaleMin);
    treelineList.push({
      x,
      y,
      z,
      sx: sc * (0.95 + rand() * 0.45),
      sy: sc * (0.85 + rand() * 0.35),
      yaw: rand() * Math.PI * 2,
      tint: new THREE.Color().setHSL(0.26 + (rand() - 0.5) * 0.06, 0.14 + rand() * 0.10, 0.76 + rand() * 0.24),
    });
  };
  // Lush outer Agra garden groves flanking East & West of the plinth/Mosque/Jawab (fills left & right horizon edges!)
  for (const side of [-1, 1]) {
    for (let z = -35; z <= 65; z += 14.5) {
      pushBgTree(side * (152 + rand() * 24), -0.02, z + (rand() - 0.5) * 5.0, 1.35, 2.25);
    }
    // Lower riverbank neem/tamarind clusters tucked behind the far East/West plinth edges toward Yamuna
    for (let x = 58; x <= 145; x += 14.0) {
      pushBgTree(side * (x + (rand() - 0.5) * 4.0), -1.8, -62 - rand() * 18, 1.15, 1.85);
    }
  }
  // Distant misty Mehtab Bagh opposite Yamuna bank treeline (softly melted into golden/pink river mist!)
  for (let x = -230; x <= 230; x += 19.0) {
    pushBgTree(x + (rand() - 0.5) * 7.0, -2.2, -210 - rand() * 55, 1.85, 3.15);
  }

  const treelineMesh = new THREE.InstancedMesh(
    foliageCards.treelineCrownGeometry,
    foliageCards.treelineMaterial,
    treelineList.length,
  );
  treelineMesh.name = 'agra_distant_treeline';
  treelineMesh.castShadow = false;
  treelineMesh.receiveShadow = false;
  setStageblockMeta(treelineMesh, { role: 'foliage', allowFloat: true, allowOverlap: true });
  treelineList.forEach((tr, idx) => {
    dummy.position.set(tr.x, tr.y, tr.z);
    dummy.rotation.set(0, tr.yaw, 0);
    dummy.scale.set(tr.sx, tr.sy, tr.sx);
    dummy.updateMatrix();
    treelineMesh.setMatrixAt(idx, dummy.matrix);
    treelineMesh.setColorAt(idx, tr.tint);
  });
  treelineMesh.instanceMatrix.needsUpdate = true;
  if (treelineMesh.instanceColor) treelineMesh.instanceColor.needsUpdate = true;
  group.add(treelineMesh);

  // 7d) Animated Parabolic Fountain Water-Arc Particles along Al-Kawthar channels & Hawz lotus tank (1 draw call!)
  const { points: fountainParticles, material: fountainMat } = buildFountainArcParticles(fogUniforms);
  group.add(fountainParticles);

  // 8) Distant Slow-Circling Yamuna Birds silhouetted softly against dawn/dusk mist (1 draw call!)
  const birdCount = 22;
  const birdGeo = buildBirdGeometry();
  const birdMat = new THREE.MeshStandardMaterial({
    name: 'TajYamunaBirds',
    color: '#2b252e',
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  attachYamunaMist(birdMat, fogUniforms);
  const birdsMesh = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
  birdsMesh.name = 'yamuna_circling_birds';
  birdsMesh.castShadow = false;
  birdsMesh.receiveShadow = false;
  birdsMesh.frustumCulled = false;
  setStageblockMeta(birdsMesh, { role: 'atmosphere', allowFloat: true, allowOverlap: true });

  const birdOrbits = Array.from({ length: birdCount }, (_, i) => ({
    centerX: (rand() - 0.5) * 90,
    centerZ: -20 - rand() * 85,
    radius: 24 + rand() * 48,
    height: 44 + rand() * 42,
    speed: (0.07 + rand() * 0.08) * (i % 2 === 0 ? 1 : -1),
    phase: rand() * Math.PI * 2,
    flapRate: 4.2 + rand() * 2.4,
    scale: 0.62 + rand() * 0.48,
  }));
  group.add(birdsMesh);

  function updateBirds(elapsed: number): void {
    for (let i = 0; i < birdCount; i++) {
      const b = birdOrbits[i];
      const ang = b.phase + elapsed * b.speed;
      const x = b.centerX + Math.cos(ang) * b.radius;
      const z = b.centerZ + Math.sin(ang) * b.radius;
      const y = b.height + Math.sin(elapsed * 0.55 + b.phase) * 2.6;
      const heading = -ang + (b.speed > 0 ? 0 : Math.PI);
      const bank = Math.sin(elapsed * b.flapRate + b.phase) * 0.22;
      const flapY = 0.65 + 0.55 * Math.sin(elapsed * b.flapRate + b.phase);

      dummy.position.set(x, y, z);
      dummy.rotation.set(0, heading, bank);
      dummy.scale.set(b.scale, b.scale * flapY, b.scale);
      dummy.updateMatrix();
      birdsMesh.setMatrixAt(i, dummy.matrix);
    }
    birdsMesh.instanceMatrix.needsUpdate = true;
  }
  updateBirds(0);

  return {
    group,
    greatGateMesh,
    sandstoneMesh,
    wetMarbleRimsMesh,
    hawzMarbleMesh,
    bronzeGratesMesh,
    terrainMesh,
    cypressMesh,
    hedgesMesh,
    treelineMesh,
    fountainParticles,
    birdsMesh,
    benchesGroup,
    shadowCasters: [hawzMarbleMesh, wetMarbleRimsMesh, benchesGroup, cypressMesh, hedgesMesh, greatGateMesh],
    update(_dt: number, elapsed: number) {
      fountainMat.uniforms.uTime.value = elapsed;
      updateBirds(elapsed);
    },
    dispose() {
      greatGateGeo.dispose();
      sandstoneGeo.dispose();
      wetMarbleRimsGeo.dispose();
      hawzDryMarbleGeo.dispose();
      bronzeGratesGeo.dispose();
      benchGeo.dispose();
      terrainGeo.dispose();
      foliageCards.dispose();
      fountainParticles.geometry.dispose();
      fountainMat.dispose();
      birdGeo.dispose();
      birdMat.dispose();
    },
  };
}
