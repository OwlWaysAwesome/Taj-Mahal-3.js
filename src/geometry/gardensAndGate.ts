import * as THREE from 'three';
import { AtmosphereUniforms } from '../atmosphere';
import { WORLD } from '../config';
import { TajMaterials } from '../materials';
import {
  GeoCollector,
  createAmrudDome,
  createBulbousOnionDome,
  createFlushLotusCollar,
  createKalashaFinial,
  createMughalArchFacade,
  createQalibKariHalfDomeVault,
  makeTransform,
} from './utils';

export interface GardensBundle {
  group: THREE.Group;
  fountainSpray: THREE.Points;
  dustMotes: THREE.Points;
  updateLiving: (elapsedSec: number) => void;
  dispose: () => void;
}

/**
 * Builds the Great Gate (Darwaza-i-Rauza) at z = +168m framing the south axis reveal:
 * Monumental Agra red sandstone with white marble framing bands, vaulted interior archway,
 * hanging Mughal brass lantern, flanking 2-story sandstone arches, and 11 rooftop white cupolas.
 */
function buildGreatGate(col: GeoCollector): void {
  const gz = WORLD.GREAT_GATE_Z; // 168.0m
  const gateW = 46.0;
  const gateD = 20.0; // spans z in [158.0, 178.0]
  const wallH = 21.5;
  const pishtaqW = 19.6;
  const pishtaqH = 28.5;
  const archW = 11.4;
  const archH = 12.6;

  // Raised sandstone floor through the Great Gate passage
  col.addBox('buff', gateW + 4.0, 0.32, gateD + 4.0, 0, 0.16, gz);

  // North & South Pishtaq faces (both faces frame the passage symmetrically!)
  const pishtaqFace = createMughalArchFacade(pishtaqW, pishtaqH, archW, archH, 2.2, 0.56, 10);
  // North face facing the Taj Mahal at z = gz - gateD/2 = 158.0
  col.add('sandstone', pishtaqFace, makeTransform(0, 0.3, gz - gateD * 0.5 + 2.2, 0));
  // South face behind player at z = gz + gateD/2 = 178.0
  col.add('sandstone', pishtaqFace, makeTransform(0, 0.3, gz + gateD * 0.5 - 2.2, Math.PI));
  pishtaqFace.dispose();

  // Solid side piers forming the shadowed vaulted central hall (x in [±5.7, ±9.8], z in [158, 178])
  for (const sgn of [-1, 1]) {
    col.addBox('sandstone', 4.3, pishtaqH, gateD - 1.2, sgn * (archW * 0.5 + 2.15), pishtaqH * 0.5 + 0.3, gz);
  }
  // Vaulted upper ceiling slab sealing the central passage above archH = 12.6m
  col.addBox('sandstone', archW + 1.0, pishtaqH - archH, gateD - 1.2, 0, archH + (pishtaqH - archH) * 0.5 + 0.3, gz);

  // Subtle white marble decorative outline bands + inlaid white marble arch framing lip around North portal!
  for (const zFace of [gz - gateD * 0.5 - 0.04, gz + gateD * 0.5 + 0.04]) {
    for (const sgn of [-1, 1]) {
      col.addBox('marble', 0.55, pishtaqH - 2.0, 0.12, sgn * (pishtaqW * 0.5 - 0.9), pishtaqH * 0.5, zFace);
      // Inner white marble framing band outlining the towering sandstone portal jambs
      col.addBox('marble', 0.24, archH * 0.62, 0.16, sgn * (archW * 0.5 + 0.14), archH * 0.31 + 0.3, zFace);
    }
    col.addBox('marble', pishtaqW - 1.2, 0.55, 0.12, 0, pishtaqH - 1.2, zFace);
    col.addBox('marble', pishtaqW + 0.6, 0.48, 0.55, 0, pishtaqH + 0.25, zFace);
  }
  // Thin inlaid white marble pointed-arch outline trim framing the inner North portal lip visible in ?cam=wide!
  const archTrim = createMughalArchFacade(archW + 0.62, archH + 0.42, archW + 0.04, archH + 0.02, 0.16, 0.56, 10);
  col.add('marble', archTrim, makeTransform(0, 0.3, gz - gateD * 0.5 + 0.14, 0));
  archTrim.dispose();

  // Interior dark-shadowed ribbed arch vault lining
  const innerRib = createMughalArchFacade(archW + 0.4, archH + 1.0, archW - 0.4, archH - 0.3, 0.7, 0.56, 8);
  for (const zRib of [gz - 4.5, gz, gz + 4.5]) {
    col.add('sandstone', innerRib, makeTransform(0, 0.3, zRib));
  }
  innerRib.dispose();

  // Ornate backlit dark patinated brass Mughal chandelier / lantern suspended cleanly in the archway silhouette!
  // Positioned at z = 164.0m, hanging from ceiling apex (12.9m) down to y = 9.4m so it crowns ?cam=wide dramatically!
  const lampZ = gz - 4.0;
  col.addCylinder('darkBronze', 0.032, 0.032, 2.3, 6, 0, 11.8, lampZ);
  // Ornate tiered dark-bronze Mughal chandelier canopy, filigree crown ring & tapered finial drop
  col.addCylinder('darkBronze', 0.16, 0.68, 0.38, 8, 0, 10.62, lampZ);
  col.addCylinder('darkBronze', 0.76, 0.72, 0.10, 8, 0, 10.42, lampZ);
  // 8 slender chandelier ribs + hanging lotus tassel finials around the outer ring
  for (let r = 0; r < 8; r++) {
    const a = (r / 8) * Math.PI * 2;
    col.addCylinder('darkBronze', 0.028, 0.024, 0.86, 5, Math.sin(a) * 0.54, 9.96, lampZ + Math.cos(a) * 0.54);
    col.addCylinder('darkBronze', 0.04, 0.015, 0.24, 5, Math.sin(a) * 0.72, 10.26, lampZ + Math.cos(a) * 0.72);
  }
  col.addCylinder('darkBronze', 0.50, 0.16, 0.42, 8, 0, 9.36, lampZ);
  const gateDrop = createBulbousOnionDome(0.14, 0.20, 0.34, 8);
  gateDrop.rotateX(Math.PI);
  col.add('darkBronze', gateDrop, makeTransform(0, 9.16, lampZ));
  gateDrop.dispose();
  // Subtle warm backlit candle core glowing softly inside the dark brass chandelier silhouette
  const gateGlow = new THREE.CylinderGeometry(0.24, 0.20, 0.46, 10);
  col.add('lampGlow', gateGlow, makeTransform(0, 9.96, lampZ));
  gateGlow.dispose();

  // Flanking 2-story red sandstone wings (Left & Right of Great Gate pishtaq)
  const wingW = (gateW - pishtaqW) * 0.5; // 13.2m each
  const wingArchLower = createMughalArchFacade(wingW, 9.8, 5.4, 7.8, 2.4, 0.56, 7);
  const wingArchUpper = createMughalArchFacade(wingW, 11.4, 5.4, 7.6, 2.4, 0.56, 7);

  for (const sgn of [-1, 1]) {
    const wx = sgn * (pishtaqW * 0.5 + wingW * 0.5);
    // Solid wing body
    col.addBox('sandstone', wingW - 0.4, wallH, gateD - 4.4, wx, wallH * 0.5 + 0.3, gz);
    // North facing stacked recessed arches
    col.add('sandstone', wingArchLower, makeTransform(wx, 0.3, gz - gateD * 0.5 + 2.4, 0));
    col.add('sandstone', wingArchUpper, makeTransform(wx, 10.1, gz - gateD * 0.5 + 2.4, 0));
    // South facing stacked recessed arches
    col.add('sandstone', wingArchLower, makeTransform(wx, 0.3, gz + gateD * 0.5 - 2.4, Math.PI));
    col.add('sandstone', wingArchUpper, makeTransform(wx, 10.1, gz + gateD * 0.5 - 2.4, Math.PI));

    // White marble parapet strip & octagonal corner turret towers flanking the Great Gate
    col.addBox('marble', wingW + 0.3, 0.42, gateD + 0.3, wx, wallH + 0.45, gz);
    const towerX = sgn * (gateW * 0.5);
    for (const zSgn of [-1, 1]) {
      const tz = gz + zSgn * (gateD * 0.5 - 0.6);
      col.addCylinder('sandstone', 2.2, 2.35, wallH + 2.2, 8, towerX, (wallH + 2.2) * 0.5 + 0.3, tz);
      const tDome = createBulbousOnionDome(1.85, 2.25, 3.2, 16);
      col.add('marble', tDome, makeTransform(towerX, wallH + 2.5, tz));
      tDome.dispose();
    }
  }
  wingArchLower.dispose();
  wingArchUpper.dispose();

  // Iconic row of 11 white-marble domed chhatri cupolas crowning the Great Gate pishtaq!
  const cupolaCount = 11;
  const rowSpan = pishtaqW - 1.8;
  for (let i = 0; i < cupolaCount; i++) {
    const cx = -rowSpan * 0.5 + (i / (cupolaCount - 1)) * rowSpan;
    const cz = gz - gateD * 0.5 + 1.8;
    // Tiny open arcade base + white marble cupola + brass tip
    col.addCylinder('marble', 0.62, 0.66, 1.55, 8, cx, pishtaqH + 1.15, cz);
    const cDome = createBulbousOnionDome(0.62, 0.78, 1.45, 12);
    col.add('marble', cDome, makeTransform(cx, pishtaqH + 1.9, cz));
    cDome.dispose();
    const cTip = createKalashaFinial(0.85, 0.22);
    for (const g of cTip) {
      col.add('brass', g, makeTransform(cx, pishtaqH + 3.3, cz));
      g.dispose();
    }
  }

  // Long low red-sandstone Charbagh perimeter enclosure walls extending east & west from Great Gate
  for (const sgn of [-1, 1]) {
    col.addBox('sandstone', 92.0, 5.2, 1.8, sgn * (gateW * 0.5 + 46.0), 2.6, gz);
    col.addBox('marble', 92.0, 0.26, 2.05, sgn * (gateW * 0.5 + 46.0), 5.3, gz);
    // Side garden enclosure walls running north-south at x = ±115m
    col.addBox('sandstone', 1.8, 5.2, 224.0, sgn * 115.0, 2.6, 56.0);
    col.addBox('marble', 2.05, 0.26, 224.0, sgn * 115.0, 5.3, 56.0);
  }
}

/**
 * Builds the Central Al-Kawthar Reflecting Pool marble curbs, dark basin floor,
 * Elevated Square Marble Lotus Tank (Hawz-i-Kawthar) with benches & stepping curbs,
 * and Charbagh sandstone walkways.
 */
function buildPoolAndWalkways(col: GeoCollector): void {
  const z0 = WORLD.POOL_START_Z; // 51.0m
  const z1 = WORLD.POOL_END_Z; // 155.5m
  const cw = WORLD.POOL_HALF_W; // 3.7m
  const tz = WORLD.TANK_CENTER_Z; // 103.5m
  const tpH = WORLD.TANK_PLATFORM_HALF; // 8.6m
  const tpY = WORLD.TANK_PLATFORM_Y; // 0.78m
  const tw = WORLD.TANK_WATER_HALF; // 5.2m

  // Recessed dark-teal pool basin floor at y = -0.35m (below WATER_LEVEL = 0.28m)
  col.addBox('basin', cw * 2 + 0.6, 0.2, z1 - z0 + 0.6, 0, -0.45, (z0 + z1) * 0.5);
  col.addBox('basin', tw * 2 + 0.6, 0.2, tw * 2 + 0.6, 0, -0.45, tz);

  // Carved marble coping rims lining North & South segments of Al-Kawthar pool
  // Extending from y = -0.35m up to y = 0.44m so the wet marble rim shader catches the waterline cleanly!
  const curbW = 0.62;
  const curbH = 0.80; // -0.36 to +0.44
  const curbY = 0.04;
  const segNorthLen = (tz - tpH) - z0; // 94.9 - 51.0 = 43.9m
  const segSouthLen = z1 - (tz + tpH); // 155.5 - 112.1 = 43.4m

  for (const sgn of [-1, 1]) {
    const cx = sgn * (cw + curbW * 0.5);
    col.addBox('marble', curbW, curbH, segNorthLen + 0.4, cx, curbY, z0 + segNorthLen * 0.5);
    col.addBox('marble', curbW, curbH, segSouthLen + 0.4, cx, curbY, tz + tpH + segSouthLen * 0.5);
    // Subtle chamfered marble lip cap along top of curb
    col.addBox('carved', curbW + 0.12, 0.1, segNorthLen + 0.4, cx, 0.46, z0 + segNorthLen * 0.5);
    col.addBox('carved', curbW + 0.12, 0.1, segSouthLen + 0.4, cx, 0.46, tz + tpH + segSouthLen * 0.5);
  }
  // North & South end coping curbs closing the reflecting pool cleanly
  col.addBox('marble', cw * 2 + curbW * 2, curbH, curbW, 0, curbY, z0 - curbW * 0.5);
  col.addBox('carved', cw * 2 + curbW * 2 + 0.12, 0.1, curbW + 0.12, 0, 0.46, z0 - curbW * 0.5);
  col.addBox('marble', cw * 2 + curbW * 2, curbH, curbW, 0, curbY, z1 + curbW * 0.5);
  col.addBox('carved', cw * 2 + curbW * 2 + 0.12, 0.1, curbW + 0.12, 0, 0.46, z1 + curbW * 0.5);

  // Elevated Square Marble Lotus Tank Platform (Hawz-i-Kawthar) at z = 103.5m
  // 4 surrounding marble aprons leaving the 10.4m x 10.4m central water basin open!
  const apronW = tpH - tw; // 3.4m wide marble deck on all 4 sides of the central tank
  const deckH = tpY + 0.36; // extends down into basin to y = -0.36m for seamless wet rim!
  const deckMidY = (tpY - 0.36) * 0.5;

  // East & West aprons
  for (const sgn of [-1, 1]) {
    col.addBox('marble', apronW, deckH, tpH * 2, sgn * (tw + apronW * 0.5), deckMidY, tz);
    // Projecting carved cornice lip around inner basin edge
    col.addBox('carved', 0.36, 0.12, tw * 2 + 0.36, sgn * (tw + 0.14), tpY + 0.04, tz);
  }
  // North & South aprons (bridged slightly over channel entry with carved low channel openings)
  for (const sgn of [-1, 1]) {
    const az = tz + sgn * (tw + apronW * 0.5);
    // Left & right piers framing the water channel connection so water flows cleanly under/between!
    const sideW = tpH - cw;
    for (const xs of [-1, 1]) {
      col.addBox('marble', sideW, deckH, apronW, xs * (cw + sideW * 0.5), deckMidY, az);
    }
    // Marble bridge slab crossing the channel at platform deck level (y = 0.52 to 0.78, above WATER_LEVEL 0.28!)
    col.addBox('marble', cw * 2 + 0.4, 0.26, apronW, 0, tpY - 0.13, az);
    col.addBox('carved', tw * 2 + 0.36, 0.12, 0.36, 0, tpY + 0.04, tz + sgn * (tw + 0.14));
  }

  // Graceful 3-step marble perimeter stairs wrapping all 4 outer sides of the raised Hawz tank
  for (let step = 0; step < 3; step++) {
    const sy = ((3 - step) / 3) * tpY;
    const expand = (step + 1) * 0.46;
    const outerHalf = tpH + expand;
    const band = 0.48;
    // East & West step risers
    for (const sgn of [-1, 1]) {
      col.addBox('marble', band, sy, outerHalf * 2, sgn * (outerHalf - band * 0.5), sy * 0.5, tz);
    }
    // North & South step risers (split around water channel width)
    const segW = outerHalf - cw - curbW;
    for (const zs of [-1, 1]) {
      for (const xs of [-1, 1]) {
        col.addBox(
          'marble',
          segW,
          sy,
          band,
          xs * (cw + curbW + segW * 0.5),
          sy * 0.5,
          tz + zs * (outerHalf - band * 0.5)
        );
      }
    }
  }

  // Sculpted Carved White Marble Mughal Garden Benches (recessed carved side legs, chamfered seat moldings & plinth grounding!)
  const benchPositions: [number, number, number][] = [
    [0, tz + tw + apronW * 0.54, 0], // Famous South-apron bench facing Taj Mahal
    [-tw - apronW * 0.52, tz, Math.PI * 0.5], // West-apron bench
    [tw + apronW * 0.52, tz, -Math.PI * 0.5], // East-apron bench
    [-6.6, 74.0, Math.PI * 0.5], // West promenade bench
    [6.6, 74.0, -Math.PI * 0.5], // East promenade bench
    [-6.6, 134.0, Math.PI * 0.5], // South-West promenade bench
    [6.6, 134.0, -Math.PI * 0.5], // South-East promenade bench
  ];
  for (const [bx, bz, brot] of benchPositions) {
    const baseBenchY = Math.abs(bz - tz) < 10.0 && Math.abs(bx) < 9.5 ? tpY : 0.14;
    const bm = makeTransform(bx, baseBenchY, bz, brot);
    // Low grounded plinth foot pads
    const footPad = new THREE.BoxGeometry(0.28, 0.07, 0.72);
    for (const ls of [-0.94, 0.94]) {
      col.add('carved', footPad, bm.clone().multiply(makeTransform(ls, 0.035, 0)));
    }
    footPad.dispose();
    // Recessed carved side legs with decorative stepped knee brackets
    const legCore = new THREE.BoxGeometry(0.14, 0.40, 0.56);
    const legTrim = new THREE.BoxGeometry(0.22, 0.12, 0.64);
    for (const ls of [-0.94, 0.94]) {
      col.add('carved', legCore, bm.clone().multiply(makeTransform(ls, 0.25, 0)));
      col.add('marble', legTrim, bm.clone().multiply(makeTransform(ls, 0.39, 0)));
    }
    legCore.dispose();
    legTrim.dispose();
    // Recessed carved under-seat apron rail & subtle shadow groove
    const apron = new THREE.BoxGeometry(1.78, 0.10, 0.48);
    col.add('carved', apron, bm.clone().multiply(makeTransform(0, 0.41, 0)));
    apron.dispose();
    // Multi-tier chamfered marble seat slab
    const seatUnder = new THREE.BoxGeometry(2.34, 0.06, 0.68);
    const seatTop = new THREE.BoxGeometry(2.42, 0.075, 0.74);
    col.add('carved', seatUnder, bm.clone().multiply(makeTransform(0, 0.48, 0)));
    col.add('marble', seatTop, bm.clone().multiply(makeTransform(0, 0.545, 0)));
    seatUnder.dispose();
    seatTop.dispose();
    // Sculpted scrolled armrests with rounded marble bolsters
    const armBase = new THREE.BoxGeometry(0.13, 0.22, 0.68);
    const armRoll = new THREE.CylinderGeometry(0.08, 0.08, 0.68, 10);
    armRoll.rotateX(Math.PI * 0.5);
    for (const ls of [-1.12, 1.12]) {
      col.add('carved', armBase, bm.clone().multiply(makeTransform(ls, 0.68, 0)));
      col.add('marble', armRoll, bm.clone().multiply(makeTransform(ls, 0.80, 0)));
    }
    armBase.dispose();
    armRoll.dispose();
  }

  // Flanking Red Sandstone & White-Marble-Inlaid Charbagh Walkways along pool (x in [±4.3, ±10.2])
  for (const sgn of [-1, 1]) {
    const wx = sgn * 7.25;
    col.addBox('sandstone', 5.9, 0.14, z1 - z0 + 8.0, wx, 0.07, (z0 + z1) * 0.5);
    // Crisp white marble inlay border trims framing the red sandstone garden footpaths
    col.addBox('marble', 0.22, 0.16, z1 - z0 + 8.0, sgn * 4.55, 0.08, (z0 + z1) * 0.5);
    col.addBox('marble', 0.22, 0.16, z1 - z0 + 8.0, sgn * 9.95, 0.08, (z0 + z1) * 0.5);
    // Outer buff sandstone border curb separating walkway from sunken Charbagh lawns
    col.addBox('buff', 0.45, 0.22, z1 - z0 + 8.0, sgn * 10.35, 0.11, (z0 + z1) * 0.5);

    // Low geometric Mughal clipped boxwood hedge borders flanking the four Charbagh lawn quadrants
    const northHedgeLen = (tz - 5.6) - (z0 + 3.0);
    const southHedgeLen = (z1 - 2.0) - (tz + 5.6);
    col.addBox('hedge', 0.68, 0.58, northHedgeLen, sgn * 10.95, 0.28, z0 + 3.0 + northHedgeLen * 0.5);
    col.addBox('hedge', 0.68, 0.58, southHedgeLen, sgn * 10.95, 0.28, tz + 5.6 + southHedgeLen * 0.5);

    // Cross-axis low clipped Mughal hedges bordering the East-West promenade
    col.addBox('hedge', 88.0, 0.58, 0.68, sgn * 55.2, 0.28, tz - 5.55);
    col.addBox('hedge', 88.0, 0.58, 0.68, sgn * 55.2, 0.28, tz + 5.55);

    // Recessed bronze-grate water drainage runnels cutting cleanly across the sandstone walkways
    // (batched into darkBronze to keep wide-view draw calls comfortably under 100!)
    for (const rz of [60.0, 82.0, 124.0, 146.0]) {
      col.addBox('darkBronze', 5.2, 0.04, 0.42, sgn * 7.25, 0.145, rz);
      col.addBox('marble', 5.32, 0.05, 0.08, sgn * 7.25, 0.14, rz - 0.24);
      col.addBox('marble', 5.32, 0.05, 0.08, sgn * 7.25, 0.14, rz + 0.24);
    }
  }

  // Cross-axis East-West Charbagh sandstone promenade intersecting the central marble tank
  for (const sgn of [-1, 1]) {
    col.addBox('sandstone', 104.0, 0.14, 9.6, sgn * 62.0, 0.07, tz);
    col.addBox('buff', 104.0, 0.22, 0.45, sgn * 62.0, 0.11, tz - 5.0);
    col.addBox('buff', 104.0, 0.22, 0.45, sgn * 62.0, 0.11, tz + 5.0);
  }

  // Grand buff-sandstone forecourt plaza directly south of the marble plinth & in front of the Great Gate
  col.addBox('buff', 195.0, 0.12, 16.0, 0, 0.06, 44.5);
  col.addBox('sandstone', 48.0, 0.14, 8.5, 0, 0.07, 155.5);

  // Subtle instanced-look merged marble & brass fountain nozzles running down centerline x = 0
  const fountainZs: number[] = [];
  for (let z = 54.5; z <= 91.5; z += 5.2) fountainZs.push(z);
  for (let z = 115.5; z <= 152.5; z += 5.2) fountainZs.push(z);
  // Central tank lotus fountains
  const tankFountains: [number, number][] = [
    [0, tz],
    [-2.8, tz - 2.8],
    [2.8, tz - 2.8],
    [-2.8, tz + 2.8],
    [2.8, tz + 2.8],
  ];

  for (const fz of fountainZs) {
    col.addCylinder('carved', 0.15, 0.24, 0.72, 8, 0, 0.02, fz);
    // Flared sculpted marble lotus-cup fountain bowl right above waterline
    col.addCylinder('marble', 0.28, 0.12, 0.14, 10, 0, 0.36, fz);
    col.addCylinder('brass', 0.042, 0.068, 0.26, 8, 0, 0.50, fz);
  }
  for (const [fx, fz] of tankFountains) {
    col.addCylinder('carved', 0.18, 0.28, 0.78, 8, fx, 0.04, fz);
    col.addCylinder('marble', 0.34, 0.15, 0.16, 10, fx, 0.40, fz);
    col.addCylinder('brass', 0.052, 0.08, 0.30, 8, fx, 0.56, fz);
  }

  // Pass 7: Warm Glowing Golden-Dusk Mughal Garden Pathway Lanterns (0 extra draw calls — batched into darkBronze + lampGlow!)
  const lanternSpots: [number, number, number][] = [];
  for (const lz of [58.0, 78.0, 128.0, 148.0]) {
    lanternSpots.push([-4.78, 0.15, lz], [4.78, 0.15, lz]);
  }
  // Four corner lanterns crowning the raised Hawz-i-Kawthar marble lotus tank platform
  lanternSpots.push(
    [-8.1, tpY, tz - 8.1],
    [8.1, tpY, tz - 8.1],
    [-8.1, tpY, tz + 8.1],
    [8.1, tpY, tz + 8.1]
  );
  for (const [lx, ly, lz] of lanternSpots) {
    // Low carved marble pedestal foot + slender dark-bronze Mughal filigree lantern housing + warm amber glass core
    col.addCylinder('carved', 0.18, 0.22, 0.28, 8, lx, ly + 0.14, lz);
    col.addCylinder('darkBronze', 0.055, 0.075, 0.64, 6, lx, ly + 0.58, lz);
    col.addCylinder('darkBronze', 0.19, 0.14, 0.06, 6, lx, ly + 0.90, lz);
    col.addCylinder('lampGlow', 0.095, 0.085, 0.24, 8, lx, ly + 1.04, lz);
    col.addCylinder('darkBronze', 0.04, 0.21, 0.16, 6, lx, ly + 1.24, lz);
  }
}

/**
 * Builds the flanking Agra red sandstone Mosque (West, x = -86m) and Jawab (East, x = +86m)
 * with white marble bulbous domes & pishtaq accents so wide and hero views have true complex completeness.
 */
function buildMosqueAndJawab(col: GeoCollector): void {
  const distX = 88.0;
  const baseY = 0.8;
  const bLen = 52.0; // north-south length
  const bDepth = 18.0;
  const wallH = 17.5;
  const pH = 23.0;

  const pishtaqGeo = createMughalArchFacade(15.0, pH, 9.2, 16.5, 4.5, 0.55, 8);
  const sideWingGeo = createMughalArchFacade(14.5, wallH, 6.2, 11.2, 3.2, 0.56, 7);
  const vaultGeos = createQalibKariHalfDomeVault(8.8, 16.0, 4.3, 0.55);

  for (const sgn of [-1, 1]) {
    const cx = sgn * distX;
    // Rotate so Mosque (-X) faces East (+X -> rotY = +PI/2) and Jawab (+X) faces West (-X -> rotY = -PI/2)
    const rotY = -sgn * Math.PI * 0.5;
    const rootM = makeTransform(cx, baseY, 0, rotY);

    // Raised red-sandstone terrace plinth under Mosque/Jawab
    col.addBox('sandstone', bDepth + 14.0, baseY + 0.2, bLen + 14.0, cx, baseY * 0.5, 0);

    // Main core body behind facade
    col.add('sandstone', new THREE.BoxGeometry(bLen - 1.0, wallH, bDepth - 4.0), rootM.clone().multiply(makeTransform(0, wallH * 0.5, -bDepth * 0.5 + 1.0)));

    // Central Pishtaq + Smooth Half-Dome Vault
    col.add('sandstone', pishtaqGeo, rootM.clone().multiply(makeTransform(0, 0, bDepth * 0.5)));
    for (const vg of vaultGeos) {
      col.add('sandstone', vg, rootM.clone().multiply(makeTransform(0, 0, bDepth * 0.5 - 0.15)));
    }
    // White marble calligraphy outline frame on red sandstone pishtaq
    const vFrame = new THREE.BoxGeometry(0.45, pH - 1.4, 0.12);
    for (const fs of [-1, 1]) {
      col.add('marble', vFrame, rootM.clone().multiply(makeTransform(fs * 6.8, pH * 0.5, bDepth * 0.5 + 0.06)));
    }
    vFrame.dispose();
    const hFrame = new THREE.BoxGeometry(14.0, 0.45, 0.12);
    col.add('marble', hFrame, rootM.clone().multiply(makeTransform(0, pH - 0.9, bDepth * 0.5 + 0.06)));
    hFrame.dispose();

    // Flanking side arch wings
    for (const ws of [-1, 1]) {
      col.add('sandstone', sideWingGeo, rootM.clone().multiply(makeTransform(ws * 14.8, 0, bDepth * 0.5 - 0.8)));
    }

    // Three signature white marble welded-normal Amrud domes crowning Mosque & Jawab!
    const mainDome = createAmrudDome(6.4, 13.5, 40, 24);
    const mainLotus = createFlushLotusCollar(6.4, 13.5, 16);
    col.add('marble', mainDome, rootM.clone().multiply(makeTransform(0, wallH + 1.8, -1.0)));
    col.add('carved', mainLotus, rootM.clone().multiply(makeTransform(0, wallH + 1.8, -1.0)));
    mainDome.dispose();
    mainLotus.dispose();
    col.add('sandstone', new THREE.CylinderGeometry(6.5, 6.6, 2.2, 24), rootM.clone().multiply(makeTransform(0, wallH + 0.9, -1.0)));

    const sideDome = createAmrudDome(3.8, 8.2, 28, 18);
    const sideLotus = createFlushLotusCollar(3.8, 8.2, 12);
    for (const ws of [-1, 1]) {
      col.add('marble', sideDome, rootM.clone().multiply(makeTransform(ws * 15.2, wallH + 1.1, -1.2)));
      col.add('carved', sideLotus, rootM.clone().multiply(makeTransform(ws * 15.2, wallH + 1.1, -1.2)));
      col.add('sandstone', new THREE.CylinderGeometry(3.85, 3.95, 1.4, 18), rootM.clone().multiply(makeTransform(ws * 15.2, wallH + 0.6, -1.2)));
    }
    sideDome.dispose();
    sideLotus.dispose();

    // Brass finials on the 3 domes
    const mf = createKalashaFinial(4.8, 0.65);
    for (const g of mf) {
      col.add('brass', g, rootM.clone().multiply(makeTransform(0, wallH + 15.1, -1.0)));
      g.dispose();
    }
  }

  pishtaqGeo.dispose();
  sideWingGeo.dispose();
  for (const vg of vaultGeos) vg.dispose();
}

/**
 * Builds the Northern Yamuna Riverfront embankment & stepped sandstone ghats behind the plinth.
 */
function buildRiverEmbankment(col: GeoCollector): void {
  // Retaining wall & corner burj (red sandstone riverfront pavilion towers) behind the northern plinth
  col.addBox('sandstone', 240.0, 6.2, 3.6, 0, -2.9, -49.5);
  col.addBox('buff', 240.0, 0.35, 4.0, 0, 0.15, -49.5);

  // Two octagonal red sandstone riverfront corner burj towers at (±108, 0, -49.5)
  for (const sgn of [-1, 1]) {
    col.addCylinder('sandstone', 5.2, 5.6, 14.5, 8, sgn * 108.0, 1.4, -49.5);
    const bDome = createBulbousOnionDome(4.2, 4.8, 6.8, 20);
    col.add('marble', bDome, makeTransform(sgn * 108.0, 8.6, -49.5));
    bDome.dispose();
  }
}

/**
 * Instanced Organic Mediterranean Cypress trees built from soft feathery alpha-tested foliage clusters
 * with asymmetric crowns, baked core-to-tip vertex-color AO, canopy-center normal transfer,
 * slight natural lean/height variation, and crisp alpha-tested directional cast shadows!
 */
function createInstancedCypressTrees(materials: TajMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CharbaghCypresses';

  const cardCollector = new GeoCollector();
  const canopyCenter = new THREE.Vector3(0, 4.8, 0);

  let cSeed = 77;
  const cRand = () => {
    cSeed = (cSeed * 1664525 + 1013904223) % 4294967296;
    return cSeed / 4294967296;
  };

  // 1. Inner vertical volume spine (3 crossed organic cards so tree never looks hollow)
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI + 0.2;
    const plane = new THREE.PlaneGeometry(2.05, 8.2, 1, 3);
    const pos = plane.getAttribute('position');
    for (let v = 0; v < pos.count; v++) {
      const py = THREE.MathUtils.clamp(pos.getY(v) + 4.1, 0, 8.2);
      const t = py / 8.2;
      const prof = Math.sin(Math.pow(t, 0.65) * Math.PI) * 0.95 + (1.0 - t) * 0.25;
      pos.setX(v, pos.getX(v) * prof);
      pos.setY(v, py + 1.1);
    }
    cardCollector.add('cards', plane, makeTransform(0, 0, 0, ang));
    plane.dispose();
  }

  // 2. 48 staggered feathery foliage cloud cards spiraling organically with slight asymmetric crown tips
  const tiers = 12;
  const perTier = 4;
  for (let ti = 0; ti < tiers; ti++) {
    const frac = ti / (tiers - 1);
    const y = 1.55 + frac * 7.35;
    // Soft organic columnar-oval taper with natural undulating waist (breaks spiky triangle cone!)
    const waist = 1.0 + Math.sin(frac * Math.PI * 3.0) * 0.08;
    const rad = Math.max((Math.sin(Math.pow(frac, 0.58) * Math.PI) * 0.96 + (1.0 - frac) * 0.26) * waist, 0.14);
    const cardW = 1.52 * (1.06 - frac * 0.58);
    const cardH = 1.72 * (1.04 - frac * 0.52);

    for (let k = 0; k < perTier; k++) {
      const ang = (k / perTier) * Math.PI * 2 + ti * 1.18 + (cRand() - 0.5) * 0.35;
      const rJit = rad * (0.48 + cRand() * 0.34);
      const yJit = y + (cRand() - 0.5) * 0.42;
      const card = new THREE.PlaneGeometry(cardW, cardH, 1, 1);
      const m = makeTransform(
        Math.sin(ang) * rJit,
        yJit,
        Math.cos(ang) * rJit,
        ang + (cRand() - 0.5) * 0.4,
        -0.26 - frac * 0.18 + (cRand() - 0.5) * 0.24,
        (cRand() - 0.5) * 0.22
      );
      cardCollector.add('cards', card, m);
      card.dispose();
    }
  }
  // Asymmetric natural top leader crown cluster
  const tipCard = new THREE.PlaneGeometry(0.85, 1.35, 1, 1);
  cardCollector.add('cards', tipCard, makeTransform(0.08, 9.15, -0.05, 0.4, -0.08, 0.06));
  cardCollector.add('cards', tipCard, makeTransform(-0.06, 9.25, 0.06, 1.9, 0.06, -0.05));
  tipCard.dispose();

  const builtCards = cardCollector.buildMeshes(
    { cards: materials.cypressFoliage },
    new Set(['cards']),
    new Set(['cards']),
    'CypressCardProto'
  );
  const foliageGeo = (builtCards.children[0] as THREE.Mesh).geometry.clone();
  builtCards.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });

  // Canopy-Center Normal Transfer + Baked Core-to-Tip Botanical Ambient Occlusion in Vertex Colors!
  const posAttr = foliageGeo.getAttribute('position');
  const normAttr = foliageGeo.getAttribute('normal');
  const colors = new Float32Array(posAttr.count * 3);
  const tmpN = new THREE.Vector3();
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const pz = posAttr.getZ(i);
    tmpN
      .set(px - canopyCenter.x, (py - canopyCenter.y) * 0.32 + 0.58, pz - canopyCenter.z)
      .normalize();
    normAttr.setXYZ(i, tmpN.x, tmpN.y, tmpN.z);

    // Compute radial distance from trunk axis relative to canopy envelope at height py
    const hFrac = THREE.MathUtils.clamp((py - 1.2) / 8.2, 0, 1);
    const maxR = Math.max(Math.sin(Math.pow(hFrac, 0.58) * Math.PI) * 1.15 + (1.0 - hFrac) * 0.28, 0.25);
    const radialNorm = THREE.MathUtils.clamp(Math.hypot(px, pz) / maxR, 0, 1);
    // Deep shaded interior core (0.36) -> sun-catching outer needle tips (1.08) + gentle height AO
    const ao = THREE.MathUtils.lerp(0.36, 1.08, Math.pow(radialNorm, 0.78)) * THREE.MathUtils.lerp(0.68, 1.06, hFrac);
    colors[i * 3] = ao * 0.96;
    colors[i * 3 + 1] = ao * 1.02;
    colors[i * 3 + 2] = ao * 0.94;
  }
  normAttr.needsUpdate = true;
  foliageGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const trunkGeo = new THREE.CylinderGeometry(0.10, 0.23, 2.2, 7);
  trunkGeo.translate(0, 1.1, 0);

  const placements: {
    x: number;
    z: number;
    sx: number;
    sy: number;
    rot: number;
    leanX: number;
    leanZ: number;
    tint: THREE.Color;
  }[] = [];
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const makeTint = () => {
    const lum = 0.76 + rand() * 0.34;
    const warm = (rand() - 0.5) * 0.14;
    return new THREE.Color(lum + warm * 0.6, lum * 1.04, lum - warm * 0.5);
  };

  for (let z = 56.0; z <= 151.0; z += 6.4) {
    if (Math.abs(z - WORLD.TANK_CENTER_Z) < 11.8) continue;
    for (const sgn of [-1, 1]) {
      placements.push({
        x: sgn * (12.1 + (rand() - 0.5) * 0.32),
        z: z + (rand() - 0.5) * 0.4,
        sx: 0.84 + rand() * 0.30,
        sy: 0.82 + rand() * 0.38,
        rot: rand() * Math.PI * 2,
        leanX: (rand() - 0.5) * 0.065,
        leanZ: (rand() - 0.5) * 0.065,
        tint: makeTint(),
      });
    }
  }

  const groveBands = [28, 44, 62];
  for (const gx of groveBands) {
    for (let gz = 60; gz <= 152; gz += 14) {
      if (Math.abs(gz - WORLD.TANK_CENTER_Z) < 10) continue;
      for (const sgn of [-1, 1]) {
        if (rand() < 0.35) continue;
        placements.push({
          x: sgn * (gx + (rand() - 0.5) * 4.5),
          z: gz + (rand() - 0.5) * 4.0,
          sx: 0.96 + rand() * 0.45,
          sy: 0.9 + rand() * 0.52,
          rot: rand() * Math.PI * 2,
          leanX: (rand() - 0.5) * 0.075,
          leanZ: (rand() - 0.5) * 0.075,
          tint: makeTint(),
        });
      }
    }
  }

  const foliageInst = new THREE.InstancedMesh(foliageGeo, materials.cypressFoliage, placements.length);
  foliageInst.castShadow = true;
  foliageInst.receiveShadow = true;
  foliageInst.customDepthMaterial = materials.cypressDepthMaterial;

  // Pass 7: Lush Broad-Canopy Agra Banyan / Neem Shade Trees framing the outer Charbagh gardens & Mosque/Jawab!
  // Shares materials.cypressFoliage & merges trunks into the SAME trunkInst (net only +1 InstancedMesh draw call!)
  const broadCollector = new GeoCollector();
  let bSeed = 313;
  const bRand = () => {
    bSeed = (bSeed * 1664525 + 1013904223) % 4294967296;
    return bSeed / 4294967296;
  };
  const canopyLobes: [number, number, number, number][] = [
    [0.0, 6.4, 0.0, 3.2],
    [-2.0, 5.4, 1.3, 2.5],
    [2.1, 5.6, 1.1, 2.5],
    [-1.6, 5.3, -1.8, 2.4],
    [1.8, 5.5, -1.6, 2.4],
    [0.1, 7.6, -0.3, 2.2],
  ];
  for (const [cx, cy, cz, rad] of canopyLobes) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + bRand() * 0.6;
      const elev = (bRand() - 0.35) * 1.1;
      const dist = rad * (0.25 + bRand() * 0.55);
      const cw = rad * (0.95 + bRand() * 0.45);
      const ch = rad * (0.85 + bRand() * 0.45);
      const card = new THREE.PlaneGeometry(cw, ch, 1, 1);
      broadCollector.add(
        'cards',
        card,
        makeTransform(
          cx + Math.cos(a) * Math.cos(elev) * dist,
          cy + Math.sin(elev) * dist * 0.72,
          cz + Math.sin(a) * Math.cos(elev) * dist,
          a + bRand() * 1.2,
          (bRand() - 0.5) * 0.75,
          (bRand() - 0.5) * 0.55
        )
      );
      card.dispose();
    }
  }
  const builtBroad = broadCollector.buildMeshes(
    { cards: materials.cypressFoliage },
    new Set(['cards']),
    new Set(['cards']),
    'BroadTreeProto'
  );
  const broadGeo = (builtBroad.children[0] as THREE.Mesh).geometry.clone();
  builtBroad.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
  // Canopy-Center Normal Transfer + Deep Core-to-Crown Botanical AO for broad shade trees!
  const bPos = broadGeo.getAttribute('position');
  const bNorm = broadGeo.getAttribute('normal');
  const bCols = new Float32Array(bPos.count * 3);
  const bCenter = new THREE.Vector3(0, 5.2, 0);
  for (let i = 0; i < bPos.count; i++) {
    const px = bPos.getX(i);
    const py = bPos.getY(i);
    const pz = bPos.getZ(i);
    tmpN.set(px - bCenter.x, (py - bCenter.y) * 0.85 + 0.75, pz - bCenter.z).normalize();
    bNorm.setXYZ(i, tmpN.x, tmpN.y, tmpN.z);
    const rDist = Math.hypot(px, (py - 5.6) * 1.2, pz);
    const ao = THREE.MathUtils.lerp(0.32, 1.06, THREE.MathUtils.clamp(rDist / 4.2, 0, 1)) *
               THREE.MathUtils.lerp(0.62, 1.08, THREE.MathUtils.clamp((py - 3.0) / 5.5, 0, 1));
    bCols[i * 3] = ao * 0.96;
    bCols[i * 3 + 1] = ao * 1.02;
    bCols[i * 3 + 2] = ao * 0.88;
  }
  bNorm.needsUpdate = true;
  broadGeo.setAttribute('color', new THREE.BufferAttribute(bCols, 3));

  const broadPlacements: { x: number; z: number; sx: number; sy: number; rot: number; tint: THREE.Color }[] = [];
  // Outer framing Agra neem/banyan groves along East & West Charbagh flanks + Mosque/Jawab courtyards
  for (const sgn of [-1, 1]) {
    for (const gx of [48, 72, 96]) {
      for (let gz = 58; gz <= 156; gz += 22) {
        if (Math.abs(gz - WORLD.TANK_CENTER_Z) < 12) continue;
        if (gx === 48 && gz < 72) continue;
        const lum = 0.68 + rand() * 0.34;
        broadPlacements.push({
          x: sgn * (gx + (rand() - 0.5) * 6.5),
          z: gz + (rand() - 0.5) * 6.0,
          sx: 0.95 + rand() * 0.55,
          sy: 0.92 + rand() * 0.48,
          rot: rand() * Math.PI * 2,
          tint: new THREE.Color(lum * 1.02, lum * 1.05, lum * 0.82),
        });
      }
    }
    // Lush framing groves behind the outer plinth shoulders softening Mosque/Jawab edges
    for (const [bx, bz] of [[68, 36], [104, 34], [108, -28]] as [number, number][]) {
      const lum = 0.72 + rand() * 0.28;
      broadPlacements.push({
        x: sgn * bx,
        z: bz,
        sx: 1.15 + rand() * 0.35,
        sy: 1.08 + rand() * 0.35,
        rot: rand() * Math.PI * 2,
        tint: new THREE.Color(lum * 1.04, lum * 1.04, lum * 0.84),
      });
    }
  }

  const broadInst = new THREE.InstancedMesh(broadGeo, materials.cypressFoliage, broadPlacements.length);
  broadInst.castShadow = true;
  broadInst.receiveShadow = true;
  broadInst.customDepthMaterial = materials.cypressDepthMaterial;

  // Single unified InstancedMesh for ALL cypress + broad shade tree trunks (saves draw calls!)
  const trunkInst = new THREE.InstancedMesh(trunkGeo, materials.cypressTrunk, placements.length + broadPlacements.length);
  trunkInst.castShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(p.leanX, p.rot, p.leanZ);
    dummy.scale.set(p.sx, p.sy, p.sx);
    dummy.updateMatrix();
    foliageInst.setMatrixAt(i, dummy.matrix);
    trunkInst.setMatrixAt(i, dummy.matrix);
    foliageInst.setColorAt(i, p.tint);
  }
  for (let i = 0; i < broadPlacements.length; i++) {
    const bp = broadPlacements[i];
    dummy.position.set(bp.x, 0, bp.z);
    dummy.rotation.set(0, bp.rot, 0);
    dummy.scale.set(bp.sx, bp.sy, bp.sx);
    dummy.updateMatrix();
    broadInst.setMatrixAt(i, dummy.matrix);
    broadInst.setColorAt(i, bp.tint);

    dummy.scale.set(bp.sx * 2.1, bp.sy * 2.3, bp.sx * 2.1);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(placements.length + i, dummy.matrix);
  }
  foliageInst.instanceMatrix.needsUpdate = true;
  broadInst.instanceMatrix.needsUpdate = true;
  trunkInst.instanceMatrix.needsUpdate = true;
  if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
  if (broadInst.instanceColor) broadInst.instanceColor.needsUpdate = true;

  group.add(foliageInst, broadInst, trunkInst);
  return group;
}

/**
 * Distant slow-circling Agra evening bird flock silhouetted high against sunset clouds & Yamuna mist (1 draw call!).
 */
function createCirclingYamunaBirds(materials: TajMaterials): {
  mesh: THREE.InstancedMesh;
  update: (elapsedSec: number) => void;
} {
  const positions = new Float32Array([
    0.0, 0.0, 0.35,   -1.05, 0.14, -0.18,   0.0, 0.0, -0.22,
    0.0, 0.0, 0.35,    0.0, 0.0, -0.22,     1.05, 0.14, -0.18,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();

  const count = 30;
  const mesh = new THREE.InstancedMesh(geo, materials.birdSilhouette, count);
  mesh.name = 'YamunaCirclingBirds';
  mesh.frustumCulled = false;

  const specs = Array.from({ length: count }, (_, i) => ({
    cx: (i % 2 === 0 ? -24 : 26) + Math.sin(i * 1.9) * 34,
    cz: -48 - (i % 7) * 16 + (i > 18 ? 35 : 0),
    radius: 20 + (i % 5) * 10,
    alt: 44 + (i % 7) * 6.8,
    speed: 0.11 + (i % 4) * 0.028,
    phase: (i / count) * Math.PI * 2,
    scale: 0.68 + (i % 4) * 0.16,
  }));

  const dummy = new THREE.Object3D();
  const update = (elapsedSec: number) => {
    for (let i = 0; i < count; i++) {
      const b = specs[i];
      const ang = b.phase + elapsedSec * b.speed;
      const x = b.cx + Math.cos(ang) * b.radius;
      const z = b.cz + Math.sin(ang) * b.radius * 0.65;
      const y = b.alt + Math.sin(ang * 2.0 + b.phase) * 2.4;
      const dx = -Math.sin(ang) * b.radius;
      const dz = Math.cos(ang) * b.radius * 0.65;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, Math.atan2(dx, dz), 0.14);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);

  return { mesh, update };
}

/**
 * Wide Yamuna River water plane stretching behind the northern plinth edge (-Z)
 * into the atmospheric Agra river mist.
 */
function createYamunaRiverMesh(atmo: AtmosphereUniforms): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1800, 900, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: atmo.uTime,
      uSunDir: atmo.uSunDir,
      uSunColor: atmo.uSunColor,
      uSkyZenith: atmo.uSkyZenith,
      uSkyHorizon: atmo.uSkyHorizon,
      uMistColor: atmo.uMistColor,
      uMistDensity: atmo.uMistDensity,
      uNightFactor: atmo.uNightFactor,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uMistColor;
      uniform float uMistDensity;
      uniform float uNightFactor;
      varying vec3 vWorldPos;

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float ripple = sin(vWorldPos.x * 0.25 + uTime * 0.8) * cos(vWorldPos.z * 0.18 - uTime * 0.5) * 0.04;
        vec3 N = normalize(vec3(ripple, 1.0, ripple * 0.7));
        float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.5);

        vec3 riverBase = mix(vec3(0.05, 0.08, 0.10), vec3(0.015, 0.025, 0.045), uNightFactor);
        vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, 0.35);
        vec3 col = mix(riverBase, skyRefl, clamp(fresnel * 1.15, 0.2, 0.92));

        vec3 H = normalize(L + V);
        col += uSunColor * pow(max(dot(N, H), 0.0), 180.0) * 0.9;

        float dist = length(vWorldPos - cameraPosition);
        float fogAmt = clamp(1.0 - exp(-dist * uMistDensity * 1.75), 0.0, 0.98);
        col = mix(col, uMistColor, fogAmt);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, WORLD.YAMUNA_Y, -498);
  mesh.name = 'YamunaRiver';
  return mesh;
}

/**
 * Pass 5: Soft distant misty Yamuna far-bank riverbank & lush Agra treeline silhouette band
 * (1 batched draw call) so the northern horizon reads as authentic riverine plains rather than an empty ocean!
 */
function createFarRiverbankTreeline(atmo: AtmosphereUniforms): THREE.Mesh {
  const segs = 120;
  const spanX = 1480;
  const zBank = -385;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const x = (u - 0.5) * spanX;
    // Organic undulating Agra banyan/neem canopy skyline + Mehtab Bagh distant grove mounds
    const treeH =
      14.5 +
      Math.sin(x * 0.022) * 5.2 +
      Math.sin(x * 0.068 + 1.4) * 3.8 +
      Math.cos(x * 0.14 - 0.8) * 2.4 +
      Math.sin(x * 0.31) * 1.4;
    const zWave = zBank + Math.sin(x * 0.011) * 24.0;
    pos.push(x, WORLD.YAMUNA_Y - 0.8, zWave);
    pos.push(x, WORLD.YAMUNA_Y + treeH, zWave);
    uvs.push(u * 24.0, 0.0);
    uvs.push(u * 24.0, 1.0);
    if (i < segs) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMistColor: atmo.uMistColor,
      uSunColor: atmo.uSunColor,
      uNightFactor: atmo.uNightFactor,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWp;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWp = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform vec3 uMistColor;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      varying vec2 vUv;
      varying vec3 vWp;
      void main() {
        // Feathered foliage crown silhouette edge
        float crownNoise = sin(vUv.x * 9.0) * 0.14 + cos(vUv.x * 23.0 + 1.2) * 0.09 + sin(vUv.x * 47.0) * 0.05;
        float alpha = smoothstep(0.98, 0.56, vUv.y + crownNoise);
        float edgeFade = smoothstep(740.0, 420.0, abs(vWp.x));
        vec3 darkFoliage = mix(vec3(0.06, 0.095, 0.065), vec3(0.02, 0.03, 0.045), uNightFactor);
        // Heavily veiled in warm Yamuna river mist so it sits naturally in deep aerial perspective!
        vec3 mistyTree = mix(darkFoliage, uMistColor * (0.94 + uSunColor * 0.08), 0.72);
        gl_FragColor = vec4(mistyTree, alpha * edgeFade * 0.88);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'YamunaFarTreeline';
  return mesh;
}

/**
 * Pass 5: Soft Vertical Backlit Fountain Water-Sheet & Mist Plume Sprites (1 InstancedMesh draw call!)
 * Replaces sparse white dots with luminous feathery vertical water jets catching dawn/golden-hour backlight!
 */
function createBacklitFountainSheets(
  materials: TajMaterials,
  atmo: AtmosphereUniforms
): THREE.InstancedMesh {
  const nozzles: [number, number, number][] = [];
  for (let z = 54.5; z <= 91.5; z += 5.2) nozzles.push([0, z, 1.0]);
  for (let z = 115.5; z <= 152.5; z += 5.2) nozzles.push([0, z, 1.0]);
  nozzles.push(
    [0, WORLD.TANK_CENTER_Z, 1.28],
    [-2.8, WORLD.TANK_CENTER_Z - 2.8, 1.05],
    [2.8, WORLD.TANK_CENTER_Z - 2.8, 1.05],
    [-2.8, WORLD.TANK_CENTER_Z + 2.8, 1.05],
    [2.8, WORLD.TANK_CENTER_Z + 2.8, 1.05]
  );

  // Two crossed vertical water-sheet planes per nozzle merged into one prototype geometry
  const pCol = new GeoCollector();
  const sheetW = 0.62;
  const sheetH = 1.48;
  for (let k = 0; k < 2; k++) {
    const p = new THREE.PlaneGeometry(sheetW, sheetH);
    p.translate(0, sheetH * 0.5, 0);
    pCol.add('sheet', p, makeTransform(0, 0, 0, k * Math.PI * 0.5 + 0.35));
    p.dispose();
  }
  const built = pCol.buildMeshes(
    { sheet: materials.makranaMarble },
    new Set(),
    new Set(),
    'FountainSheetProto'
  );
  const protoGeo = (built.children[0] as THREE.Mesh).geometry.clone();
  built.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });

  const sheetMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uMap: { value: materials.fountainSheetTexture },
      uTime: atmo.uTime,
      uSunColor: atmo.uSunColor,
      uSunDir: atmo.uSunDir,
      uNightFactor: atmo.uNightFactor,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vPhase;
      varying vec3 vWp;
      void main() {
        vUv = uv;
        vec4 wp = vec4(position, 1.0);
        vPhase = 0.0;
        #ifdef USE_INSTANCING
          vPhase = instanceMatrix[3][2] * 0.37 + instanceMatrix[3][0] * 0.51;
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vWp = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform sampler2D uMap;
      uniform float uTime;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uNightFactor;
      varying vec2 vUv;
      varying float vPhase;
      varying vec3 vWp;
      void main() {
        // Gentle vertical upward mist flow + subtle breeze flutter near plume crown
        float sway = sin(uTime * 2.6 + vPhase + vUv.y * 4.5) * 0.035 * vUv.y;
        vec2 uv1 = vec2(clamp(vUv.x + sway, 0.0, 1.0), vUv.y);
        vec4 base = texture2D(uMap, uv1);
        float scroll = fract(vUv.y * 1.4 - uTime * 1.55 + vPhase);
        float shimmer = 0.78 + 0.28 * sin(scroll * 6.28318 + vUv.x * 18.0);

        vec3 V = normalize(cameraPosition - vWp);
        float backLit = pow(clamp(dot(V, -normalize(uSunDir)), 0.0, 1.0), 2.5);
        vec3 dayCol = mix(vec3(0.84, 0.90, 0.96), uSunColor * 1.25 + vec3(0.25), 0.45 + backLit * 0.45);
        vec3 nightCol = vec3(0.32, 0.42, 0.62);
        vec3 col = mix(dayCol, nightCol, uNightFactor) * shimmer;

        float alpha = base.a * (0.64 + backLit * 0.22) * smoothstep(0.0, 0.08, vUv.y);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const inst = new THREE.InstancedMesh(protoGeo, sheetMat, nozzles.length);
  inst.name = 'FountainWaterSheets';
  const dummy = new THREE.Object3D();
  for (let i = 0; i < nozzles.length; i++) {
    const [nx, nz, sc] = nozzles[i];
    dummy.position.set(nx, WORLD.WATER_LEVEL + 0.16, nz);
    dummy.rotation.set(0, (i * 0.7) % Math.PI, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

/**
 * Soft floating Agra morning dust / golden sunlit mist motes & subtle fountain spray plumes
 * (part of the 3-speed living motion budget).
 */
function createLivingParticles(atmo: AtmosphereUniforms): {
  fountainSpray: THREE.Points;
  dustMotes: THREE.Points;
} {
  // 1. Animated parabolic fountain water-arc spray particles along centerline x = 0 + central lotus tank
  const fountainPositions: number[] = [];
  const fountainPhases: number[] = [];
  const fountainAngles: number[] = [];
  const nozzles: [number, number][] = [];
  for (let z = 54.5; z <= 91.5; z += 5.2) nozzles.push([0, z]);
  for (let z = 115.5; z <= 152.5; z += 5.2) nozzles.push([0, z]);
  nozzles.push(
    [0, WORLD.TANK_CENTER_Z],
    [-2.8, WORLD.TANK_CENTER_Z - 2.8],
    [2.8, WORLD.TANK_CENTER_Z - 2.8],
    [-2.8, WORLD.TANK_CENTER_Z + 2.8],
    [2.8, WORLD.TANK_CENTER_Z + 2.8]
  );

  for (const [nx, nz] of nozzles) {
    // 6 graceful parabolic water arcs x 6 droplets per nozzle
    for (let stream = 0; stream < 6; stream++) {
      const baseAng = (stream / 6) * Math.PI * 2 + nz * 0.21;
      for (let k = 0; k < 5; k++) {
        fountainPositions.push(nx, WORLD.WATER_LEVEL + 0.36, nz);
        fountainPhases.push(k / 5 + stream * 0.13 + (nz * 0.07) % 1);
        fountainAngles.push(baseAng);
      }
    }
  }
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.Float32BufferAttribute(fountainPositions, 3));
  sprayGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(fountainPhases, 1));
  sprayGeo.setAttribute('aAngle', new THREE.Float32BufferAttribute(fountainAngles, 1));

  const sprayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: atmo.uTime,
      uSunColor: atmo.uSunColor,
      uNightFactor: atmo.uNightFactor,
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aAngle;
      uniform float uTime;
      varying float vLife;
      void main() {
        float life = fract(uTime * 1.25 + aPhase);
        vLife = life;
        vec3 p = position;
        float radius = life * 0.48;
        float heightArc = 4.0 * life * (1.0 - life) * 1.15 - life * 0.34;
        p.x += cos(aAngle) * radius;
        p.z += sin(aAngle) * radius;
        p.y += heightArc;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((38.0 / max(-mv.z, 1.0)) * (0.45 + 0.55 * sin(life * 3.14159)), 2.0, 10.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.04, d);
        float alpha = core * sin(vLife * 3.14159) * 0.68;
        vec3 col = mix(vec3(0.88, 0.94, 1.0) * (0.55 + 0.72 * uSunColor), vec3(0.35, 0.46, 0.68), uNightFactor);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const fountainSpray = new THREE.Points(sprayGeo, sprayMat);
  fountainSpray.name = 'FountainSpray';

  // 2. Subtle floating golden Agra atmospheric dust/pollen motes catching sunlight
  const moteCount = 260;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 110;
    motePos[i * 3 + 1] = 1.2 + Math.random() * 26.0;
    motePos[i * 3 + 2] = -20 + Math.random() * 195;
    moteSeed[i] = Math.random() * 100;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 1));

  const moteMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: atmo.uTime,
      uSunColor: atmo.uSunColor,
      uNightFactor: atmo.uNightFactor,
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.25 + aSeed) * 1.6;
        p.y += cos(uTime * 0.18 + aSeed * 1.7) * 0.9;
        p.z += sin(uTime * 0.21 + aSeed * 0.8) * 1.4;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = -mv.z;
        vAlpha = smoothstep(4.0, 14.0, dist) * smoothstep(130.0, 35.0, dist);
        gl_PointSize = clamp(24.0 / max(dist, 1.0), 1.5, 5.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.0, d);
        vec3 col = mix(uSunColor * 0.9, vec3(0.55, 0.68, 0.95), uNightFactor);
        gl_FragColor = vec4(col, glow * vAlpha * 0.24);
      }
    `,
  });
  const dustMotes = new THREE.Points(moteGeo, moteMat);
  dustMotes.name = 'AgraDustMotes';

  return { fountainSpray, dustMotes };
}

export function buildGardensAndGate(materials: TajMaterials, atmo: AtmosphereUniforms): GardensBundle {
  const col = new GeoCollector();

  buildGreatGate(col);
  buildPoolAndWalkways(col);
  buildMosqueAndJawab(col);
  buildRiverEmbankment(col);

  const matMap: Record<string, THREE.Material> = {
    marble: materials.makranaMarble,
    carved: materials.marbleCarved,
    pietra: materials.pietraDura,
    sandstone: materials.redSandstone,
    buff: materials.buffSandstone,
    brass: materials.gildedBrass,
    darkBronze: materials.darkBronze,
    lampGlow: materials.sanctuaryLampGlow,
    basin: materials.poolBasin,
    hedge: materials.hedgeFoliage,
  };

  const castShadow = new Set(['marble', 'carved', 'sandstone', 'brass', 'darkBronze', 'hedge']);
  const receiveShadow = new Set(['marble', 'carved', 'sandstone', 'buff', 'basin', 'hedge', 'darkBronze']);

  const group = col.buildMeshes(matMap, castShadow, receiveShadow, 'GardensAndGate');

  // Unified Charbagh manicured lawn + distant Agra plains merged into 1 single draw call!
  const lawnCol = new GeoCollector();
  const lawnGeo = new THREE.PlaneGeometry(360, 290);
  lawnGeo.rotateX(-Math.PI / 2);
  lawnCol.add('lawn', lawnGeo, makeTransform(0, -0.02, 95.0));
  lawnGeo.dispose();

  const outerGeo = new THREE.RingGeometry(155, 920, 48, 1);
  outerGeo.rotateX(-Math.PI / 2);
  lawnCol.add('lawn', outerGeo, makeTransform(0, -6.1, 60));
  outerGeo.dispose();

  const lawnGroup = lawnCol.buildMeshes(
    { lawn: materials.gardenLawn },
    new Set(),
    new Set(['lawn']),
    'CharbaghLawns'
  );
  group.add(lawnGroup);

  // Instanced Cypress Trees (2 draw calls total)
  const cypresses = createInstancedCypressTrees(materials);
  group.add(cypresses);

  // Wide Yamuna River + distant misty far-bank Agra treeline silhouette (eliminates ocean-like horizon!)
  const yamuna = createYamunaRiverMesh(atmo);
  const farTreeline = createFarRiverbankTreeline(atmo);
  group.add(yamuna, farTreeline);

  // Distant slow-circling Yamuna birds silhouetted high against the dawn/dusk mist
  const birds = createCirclingYamunaBirds(materials);
  group.add(birds.mesh);

  // Living fountain backlit water-sheet plumes + subtle spray droplets + Agra dust motes
  const fountainSheets = createBacklitFountainSheets(materials, atmo);
  const { fountainSpray, dustMotes } = createLivingParticles(atmo);
  group.add(fountainSheets, fountainSpray, dustMotes);

  return {
    group,
    fountainSpray,
    dustMotes,
    updateLiving: (elapsedSec: number) => {
      birds.update(elapsedSec);
    },
    dispose: () => {
      group.traverse((obj: THREE.Object3D) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry.dispose();
        }
      });
      (yamuna.material as THREE.Material).dispose();
      (farTreeline.material as THREE.Material).dispose();
      (fountainSheets.material as THREE.Material).dispose();
      (fountainSpray.material as THREE.Material).dispose();
      (dustMotes.material as THREE.Material).dispose();
    },
  };
}
