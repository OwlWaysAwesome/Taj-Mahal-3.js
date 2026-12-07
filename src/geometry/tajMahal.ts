import * as THREE from 'three';
import { WORLD } from '../config';
import { TajMaterials } from '../materials';
import {
  GeoCollector,
  createAmrudDome,
  createCuspedChhatriArch,
  createFlushLotusCollar,
  createKalashaFinial,
  createMeterUvPlane,
  createMughalArchFacade,
  createMughalSpandrelPlate,
  createOrnamentPanel,
  createQalibKariHalfDomeVault,
  makeTransform,
} from './utils';

/**
 * Builds an octagonal open 8-pillared Mughal chhatri pavilion (used around the main drum
 * and crowning the 4 corner minarets). Base sits at y = 0.
 */
function addChhatri(
  col: GeoCollector,
  origin: THREE.Matrix4,
  radius: number,
  pillarH: number,
  domeH: number,
  finialH: number,
  includeBasePedestal: boolean
): void {
  const push = (bucket: string, geo: THREE.BufferGeometry, localM?: THREE.Matrix4) => {
    const m = localM ? origin.clone().multiply(localM) : origin;
    col.add(bucket, geo, m);
    geo.dispose();
  };

  let curY = 0;
  if (includeBasePedestal) {
    const ped = new THREE.CylinderGeometry(radius * 1.12, radius * 1.18, 1.05, 8);
    ped.rotateY(Math.PI / 8);
    push('marble', ped, makeTransform(0, 0.525, 0));
    curY = 1.05;
  }

  // 8 slender octagonal columns + pointed arches connecting adjacent piers
  const sides = 8;
  const pillarR = radius * 0.068;
  const colRingR = radius * 0.88;
  const sideSpan = 2 * colRingR * Math.sin(Math.PI / sides);

  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(ang) * colRingR;
    const pz = Math.sin(ang) * colRingR;

    // Column base + shaft + lotus capital
    const base = new THREE.CylinderGeometry(pillarR * 1.45, pillarR * 1.65, pillarH * 0.08, 8);
    push('marble', base, makeTransform(px, curY + pillarH * 0.04, pz));

    const shaft = new THREE.CylinderGeometry(pillarR * 0.92, pillarR * 1.06, pillarH * 0.84, 8);
    push('marble', shaft, makeTransform(px, curY + pillarH * 0.5, pz));

    const cap = new THREE.CylinderGeometry(pillarR * 1.55, pillarR * 1.0, pillarH * 0.08, 8);
    push('carved', cap, makeTransform(px, curY + pillarH * 0.96, pz));

    // Cusped multifoil Mughal arch spanning between pillar i and i+1 (Reference Photo 1)
    const midAng = ang + Math.PI / sides;
    const apothem = colRingR * Math.cos(Math.PI / sides);
    const archH = pillarH * 0.38;
    const spandrel = createCuspedChhatriArch(
      sideSpan * 1.03,
      archH,
      sideSpan * 0.78,
      archH * 0.84,
      pillarR * 1.7
    );
    push(
      'carved',
      spandrel,
      makeTransform(
        Math.cos(midAng) * apothem,
        curY + pillarH - archH,
        Math.sin(midAng) * apothem,
        -midAng + Math.PI * 0.5
      )
    );
  }

  curY += pillarH;

  // Carved sloped radial eaves brackets (corbels) supporting overhanging chhajja eaves (Reference Photo 1)
  const corbelCount = 16;
  for (let k = 0; k < corbelCount; k++) {
    const cAng = (k / corbelCount) * Math.PI * 2 + Math.PI / 16;
    const br = new THREE.BoxGeometry(radius * 0.048, radius * 0.14, radius * 0.34);
    push(
      'carved',
      br,
      makeTransform(
        Math.sin(cAng) * (radius * 1.04),
        curY - radius * 0.055,
        Math.cos(cAng) * (radius * 1.04),
        cAng,
        0.34
      )
    );
  }

  // Cantilevered overhanging octagonal eaves (chhajja) — wider & deeper shadow lip (Reference Photo image_758cf8.jpg!)
  const chhajja = new THREE.CylinderGeometry(radius * 1.06, radius * 1.45, 0.36, 8);
  chhajja.rotateY(Math.PI / 8);
  push('carved', chhajja, makeTransform(0, curY + 0.18, 0));
  curY += 0.36;

  // Octagonal-to-cylindrical drum under chhatri dome with delicate inlaid frieze band
  const drumH = domeH * 0.22;
  const drum = new THREE.CylinderGeometry(radius * 0.90, radius * 0.94, drumH, 24);
  push('marble', drum, makeTransform(0, curY + drumH * 0.5, 0));

  const band = new THREE.CylinderGeometry(radius * 0.925, radius * 0.925, drumH * 0.20, 24);
  push('pietra', band, makeTransform(0, curY + drumH * 0.84, 0));
  curY += drumH;

  // Wider broad-shouldered Amrud chhatri dome (~1.22x wider with concave ogee apex!) + sculpted lotus collar
  const chDomeR = radius * 0.92;
  const dome = createAmrudDome(chDomeR, domeH, 36, 28);
  push('marble', dome, makeTransform(0, curY - 0.06, 0));

  const lotus = createFlushLotusCollar(chDomeR, domeH, 20);
  push('carved', lotus, makeTransform(0, curY - 0.06, 0));
  curY += domeH - 0.10;

  // Slender weathered bronze kalasha finial
  const finialGeos = createKalashaFinial(finialH, radius / 5.4);
  for (const fg of finialGeos) {
    push('brass', fg, makeTransform(0, curY, 0));
  }
}

/**
 * Adds a Reference-Photo-1-matched Shahjahani guldasta spire:
 * Slender engaged shaft wrapped in delicate high-frequency warm slate-grey (#4a443f) chevron inlay
 * on cream Makrana marble, flaring into a sculpted 12-petal lotus capital & fine bronze spire.
 */
function addGuldasta(col: GeoCollector, x: number, baseY: number, z: number, height: number): void {
  const r = 0.26;
  const shaft = new THREE.CylinderGeometry(r * 0.90, r, height, 12, 1, false);
  // 2.5x finer chevron pattern frequency matching delicate Shahjahani stone marquetry (image_758cf8.jpg)
  const uv = shaft.getAttribute('uv');
  const vRepeat = Math.max(height / 1.55, 1.0);
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, uv.getY(i) * vRepeat);
  }
  col.add('chevron', shaft, makeTransform(x, baseY + height * 0.5, z));
  shaft.dispose();

  // Crisp carved ring collars dividing the chevron shaft
  const ringCount = Math.max(2, Math.floor(height / 6.5));
  for (let ri = 1; ri <= ringCount; ri++) {
    const ry = baseY + (ri / (ringCount + 0.15)) * height;
    const collar = new THREE.CylinderGeometry(r * 1.18, r * 1.18, 0.18, 12);
    col.add('carved', collar, makeTransform(x, ry, z));
    collar.dispose();
  }

  // Sculpted flared multi-petal lotus-bud capital (Reference Photo image_758cf8.jpg!)
  const capY = baseY + height;
  const bellPts = [
    new THREE.Vector2(r * 0.90, 0.0),
    new THREE.Vector2(r * 1.05, 0.16),
    new THREE.Vector2(r * 1.50, 0.54),
    new THREE.Vector2(r * 2.15, 0.98),
    new THREE.Vector2(r * 1.92, 1.14),
    new THREE.Vector2(r * 1.18, 1.46),
    new THREE.Vector2(r * 0.36, 1.70),
    new THREE.Vector2(0.02, 1.84),
  ];
  const capBell = new THREE.LatheGeometry(bellPts, 16);
  capBell.computeVertexNormals();
  col.add('carved', capBell, makeTransform(x, capY, z));
  capBell.dispose();

  // 12 radial sculpted vertical lotus petals hugging the flared guldasta capital
  const fluteCount = 12;
  const fluteGeo = new THREE.CylinderGeometry(0.048, 0.032, 0.88, 5);
  for (let f = 0; f < fluteCount; f++) {
    const a = (f / fluteCount) * Math.PI * 2;
    const fm = makeTransform(
      x + Math.sin(a) * (r * 1.56),
      capY + 0.54,
      z + Math.cos(a) * (r * 1.56),
      a,
      -0.38
    );
    col.add('marble', fluteGeo, fm);
  }
  fluteGeo.dispose();

  // Slender bronze pinnacle finial
  const tip = createKalashaFinial(1.55, 0.21);
  for (const g of tip) {
    col.add('brass', g, makeTransform(x, capY + 1.80, z));
    g.dispose();
  }
}

/**
 * Adds a Reference-Photo-1-matched flat Mughal roofline parapet:
 * Lower diamond/chevron molding band + crisp flat inlaid S-scroll arabesque frieze (parapetFrieze POM)
 * + top coping cornice + fine pointed kanjura cresting rail (ZERO chunky egg merlons!).
 */
function addParapetFriezeRun(
  col: GeoCollector,
  mat: THREE.Matrix4,
  width: number,
  yBase: number,
  zFront: number
): void {
  const push = (bucket: string, geo: THREE.BufferGeometry, localM: THREE.Matrix4) => {
    col.add(bucket, geo, mat.clone().multiply(localM));
    geo.dispose();
  };

  // Backing parapet masonry wall (height 1.16m, depth 0.62m)
  push('marble', new THREE.BoxGeometry(width + 0.08, 1.16, 0.62), makeTransform(0, yBase + 0.58, zFront - 0.31));
  // Lower projecting carved cornice + fine dark inlaid molding trim
  push('carved', new THREE.BoxGeometry(width + 0.28, 0.22, 0.84), makeTransform(0, yBase + 0.04, zFront - 0.22));
  push('pietra', new THREE.BoxGeometry(width + 0.04, 0.09, 0.08), makeTransform(0, yBase - 0.14, zFront + 0.03));

  // Crisp flat inlaid S-scroll arabesque frieze plate across the front face (POM parapetFrieze!)
  const repeatX = Math.max(width / 3.2, 1.0);
  const friezePlate = createOrnamentPanel(width - 0.08, 0.82, repeatX, 1, false);
  push('parapet', friezePlate, makeTransform(0, yBase + 0.62, zFront + 0.035));

  // Upper crisp coping rail + fine miniature pointed kanjura teeth cresting (0.24m high)
  push('carved', new THREE.BoxGeometry(width + 0.22, 0.15, 0.72), makeTransform(0, yBase + 1.14, zFront - 0.26));
  const toothCount = Math.max(6, Math.round(width / 0.62));
  const toothStep = (width - 0.24) / toothCount;
  const toothGeo = new THREE.ConeGeometry(toothStep * 0.28, 0.26, 4);
  toothGeo.rotateY(Math.PI / 4);
  for (let t = 0; t < toothCount; t++) {
    const tx = -width * 0.5 + 0.12 + (t + 0.5) * toothStep;
    col.add('carved', toothGeo, mat.clone().multiply(makeTransform(tx, yBase + 1.34, zFront - 0.06)));
  }
  toothGeo.dispose();
}

/**
 * Builds the 95m x 95m x 6.7m Marble Plinth with 4-sided recessed blind-arch niches,
 * cornice molding, courtyard paving, and the walkable South Ceremonial Stairway.
 */
function buildMarblePlinth(col: GeoCollector): void {
  const PH = WORLD.PLINTH_HALF; // 47.5m
  const H = WORLD.PLINTH_HEIGHT; // 6.7m

  // Core plinth body split cleanly around the central South Ceremonial Stairwell (x in [-4.7, 4.7], z in [38.5, 47.5])
  // so all 36 human-scale marble stairs descend openly through the plinth skirt!
  const inset = 0.65;
  const fullW = (PH - inset) * 2;
  const backD = (PH - inset) + 38.6; // z from -46.85 to +38.6
  col.addBox('marble', fullW, H - 0.12, backD, 0, (H - 0.12) * 0.5, -PH + inset + backD * 0.5);
  // Left & Right front plinth cheeks flanking the recessed central stairwell (z from 38.6 to 46.85)
  const frontD = (PH - inset) - 38.6;
  const cheekW = (PH - inset) - 4.7;
  for (const sgn of [-1, 1]) {
    col.addBox(
      'marble',
      cheekW,
      H - 0.12,
      frontD,
      sgn * (4.7 + cheekW * 0.5),
      (H - 0.12) * 0.5,
      38.6 + frontD * 0.5
    );
  }

  // Subtle marble courtyard paving deck across top terrace (with clean opening over the South stairwell!)
  col.addBox('marble', PH * 2 - 0.6, 0.16, PH - 0.3 + 38.7, 0, H - 0.08, -(PH - 0.3 - 38.7) * 0.5);
  for (const sgn of [-1, 1]) {
    const deckCheekW = (PH - 0.3) - 4.7;
    col.addBox(
      'marble',
      deckCheekW,
      0.16,
      PH - 0.3 - 38.7,
      sgn * (4.7 + deckCheekW * 0.5),
      H - 0.08,
      38.7 + (PH - 0.3 - 38.7) * 0.5
    );
  }
  // Subtle inlaid dark border line framing the mausoleum on the upper terrace
  const borderR = 32.5;
  for (let side = 0; side < 4; side++) {
    const rot = side * Math.PI * 0.5;
    const strip = new THREE.BoxGeometry(borderR * 2, 0.05, 0.45);
    col.add('pietra', strip, makeTransform(0, H + 0.01, 0, rot).multiply(makeTransform(0, 0, borderR)));
    strip.dispose();
  }

  // 4-sided blind-arch arcade skirt around the 95m perimeter
  const bayCount = 21; // 21 bays x 4.52m = 94.92m
  const bayW = (PH * 2) / bayCount;
  const skirtDepth = 0.72;
  const bayGeo = createMughalArchFacade(bayW + 0.02, H - 0.48, bayW * 0.68, H - 1.55, skirtDepth, 0.55, 7);
  const backPanelGeo = new THREE.BoxGeometry(bayW * 0.76, H - 1.2, 0.12);

  for (let side = 0; side < 4; side++) {
    const rotY = side * Math.PI * 0.5; // 0 = South (+Z), 1 = East (+X), 2 = North (-Z), 3 = West (-X)
    const sideMat = makeTransform(0, 0, 0, rotY);

    for (let i = 0; i < bayCount; i++) {
      // Leave central 3 bays open on South face (side === 0) for the vaulted Ceremonial Stairway portal!
      if (side === 0 && Math.abs(i - 10) <= 1) continue;

      const x = -PH + (i + 0.5) * bayW;
      const localM = makeTransform(x, 0, PH);
      col.add('marble', bayGeo, sideMat.clone().multiply(localM));
      col.add(
        'carved',
        backPanelGeo,
        sideMat.clone().multiply(makeTransform(x, (H - 1.2) * 0.5, PH - skirtDepth + 0.06))
      );
      // Recessed inlaid rectangular blind-arch molding outline framing every plinth niche bay (no blank plinth slabs!)
      const frameV = new THREE.BoxGeometry(0.07, H - 1.0, 0.06);
      for (const fs of [-1, 1]) {
        col.add('pietra', frameV, sideMat.clone().multiply(makeTransform(x + fs * (bayW * 0.45), (H - 1.0) * 0.5 + 0.1, PH + 0.02)));
      }
      frameV.dispose();
    }

    // Continuous unbroken stepped marble cornice & recessed shadow frieze crowning ALL 95m of all 4 faces
    // (including smoothly over the South ceremonial vaulted stair portal — ZERO raw notch in the top wall!)
    const c1 = new THREE.BoxGeometry(PH * 2 + 0.4, 0.34, 1.05);
    col.add('carved', c1, sideMat.clone().multiply(makeTransform(0, H - 0.32, PH + 0.16)));
    c1.dispose();
    const c2 = new THREE.BoxGeometry(PH * 2 + 0.65, 0.22, 1.24);
    col.add('marble', c2, sideMat.clone().multiply(makeTransform(0, H - 0.06, PH + 0.24)));
    c2.dispose();
    const pBand = new THREE.BoxGeometry(PH * 2, 0.11, 0.12);
    col.add('pietra', pBand, sideMat.clone().multiply(makeTransform(0, H - 0.52, PH + 0.02)));
    pBand.dispose();
    const pBand2 = new THREE.BoxGeometry(PH * 2, 0.08, 0.10);
    col.add('pietra', pBand2, sideMat.clone().multiply(makeTransform(0, H - 0.72, PH + 0.02)));
    pBand2.dispose();
  }

  bayGeo.dispose();
  backPanelGeo.dispose();

  // Walkable Grand Ceremonial Stairway on South Face (z = 51.0m ascending to z = 39.0m, y = 0 -> 6.7m)
  // Housed cleanly inside an authentic vaulted arched marble portal beneath the continuous plinth cornice!
  const stairW = 9.2;
  const stairSteps = 36;
  const stairStartZ = 50.8;
  const stairEndZ = 38.8;
  const totalRun = stairStartZ - stairEndZ;
  const stepRun = totalRun / stairSteps;
  const stepRise = H / stairSteps;

  for (let s = 0; s < stairSteps; s++) {
    const topY = (s + 1) * stepRise;
    const zCenter = stairStartZ - (s + 0.5) * stepRun;
    col.addBox('marble', stairW, topY, stepRun + 0.04, 0, topY * 0.5, zCenter);
  }

  // Carved stepped cheek walls (balustrades) flanking the ceremonial stairs
  for (const sgn of [-1, 1]) {
    const wallX = sgn * (stairW * 0.5 + 0.72);
    col.addBox('marble', 1.44, 1.35, 4.4, wallX, 0.675, 49.4);
    col.addBox('carved', 1.66, 0.22, 4.65, wallX, 1.44, 49.4);
    for (let seg = 0; seg < 6; seg++) {
      const segZ = stairStartZ - (seg + 0.5) * (totalRun / 6);
      const segY = ((seg + 1) / 6) * H + 0.95;
      col.addBox('marble', 1.4, segY, totalRun / 6 + 0.1, wallX, segY * 0.5, segZ);
      col.addBox('carved', 1.62, 0.18, totalRun / 6 + 0.16, wallX, segY + 0.08, segZ);
    }
    const post = new THREE.CylinderGeometry(0.36, 0.44, 1.65, 8);
    col.add('carved', post, makeTransform(wallX, 0.825, stairStartZ + 0.55));
    post.dispose();
    const postCap = createAmrudDome(0.36, 0.56, 14, 10);
    col.add('marble', postCap, makeTransform(wallX, 1.65, stairStartZ + 0.55));
    postCap.dispose();

    // Solid overlapping marble jamb blocks behind the South stair portal shoulders (ZERO sky light leak!)
    col.addBox('marble', 3.2, H - 0.08, 3.8, sgn * 6.05, (H - 0.08) * 0.5, PH - 1.55);
    col.addBox('marble', 1.4, H - 0.14, 8.8, sgn * 5.2, (H - 0.14) * 0.5, 42.6);

    // Recessed carved blind-arch Dado wall panels cleanly framed on the outer shoulders of the South stair portal
    const shoulderPanel = createOrnamentPanel(1.38, H - 1.25, 1, 1.4, false);
    col.add('dado', shoulderPanel, makeTransform(sgn * 6.08, (H - 1.25) * 0.5 + 0.2, PH + 0.045));
    shoulderPanel.dispose();
  }

  // Authentic vaulted marble portal flush with the plinth skirt (PH) beneath the continuous unbroken cornice!
  const stairPortal = createMughalArchFacade(bayW * 3 + 0.35, H - 0.48, stairW + 0.15, H - 1.22, 1.35, 0.54, 9);
  col.add('marble', stairPortal, makeTransform(0, 0, PH));
  stairPortal.dispose();
  // Crisp inlaid double-line molding trim outlining the vaulted stair archway & spandrel
  const stairSpandrel = createMughalSpandrelPlate(stairW + 1.1, H - 0.72, stairW + 0.15, H - 1.22, 0.54, 9);
  col.add('spandrel', stairSpandrel, makeTransform(0, 0, PH + 0.032));
  stairSpandrel.dispose();
  col.addBox('pietra', 0.09, H - 0.78, 0.08, -(bayW * 1.5 - 0.12), (H - 0.78) * 0.5, PH + 0.04);
  col.addBox('pietra', 0.09, H - 0.78, 0.08, bayW * 1.5 - 0.12, (H - 0.78) * 0.5, PH + 0.04);
}

/**
 * Builds the 57m x 57m Chamfered Baghdadi Octagon Mausoleum Body,
 * 4 towering 33m pishtaq portals with ribbed half-dome vaults,
 * 2-story flanking & chamfered arches, crenellated parapet,
 * 4 octagonal chhatris, high drum, pinched-neck bulbous double dome, lotus collar, and brass kalasha.
 */
function buildMausoleum(col: GeoCollector, jaliCol: GeoCollector): void {
  const baseY = WORLD.PLINTH_HEIGHT; // 6.7m
  const H = WORLD.MAUSOLEUM_HALF; // 28.5m
  const C = WORLD.MAUSOLEUM_CHAMFER; // 6.5m
  const wallH = WORLD.MAUSOLEUM_WALL_H; // 21.5m above terrace
  const pishtaqH = WORLD.PISHTAQ_H; // 33.0m above terrace

  // Subtle 1.05m raised marble plinth podium directly beneath the octagon footprint
  const octShape = new THREE.Shape();
  const hP = H + 0.55;
  const cP = C + 0.25;
  octShape.moveTo(-(hP - cP), -hP);
  octShape.lineTo(hP - cP, -hP);
  octShape.lineTo(hP, -(hP - cP));
  octShape.lineTo(hP, hP - cP);
  octShape.lineTo(hP - cP, hP);
  octShape.lineTo(-(hP - cP), hP);
  octShape.lineTo(-hP, hP - cP);
  octShape.lineTo(-hP, -(hP - cP));
  octShape.closePath();

  const podiumGeo = new THREE.ExtrudeGeometry(octShape, { depth: 1.05, bevelEnabled: false });
  podiumGeo.rotateX(-Math.PI / 2);
  col.add('marble', podiumGeo, makeTransform(0, baseY, 0));
  podiumGeo.dispose();

  // Walkable 5-step marble threshold ascending from plinth terrace (y = 6.7m) onto the mausoleum podium (y = 7.75m)
  // directly in front of the South pishtaq sanctuary doorway!
  const podSteps = 5;
  for (let s = 0; s < podSteps; s++) {
    const sh = ((s + 1) / podSteps) * 1.05;
    const sz = H + 1.85 - s * 0.34;
    col.addBox('marble', 8.6, sh, 0.38, 0, baseY + sh * 0.5, sz);
  }

  // Hollowed structural mausoleum masonry core: 4 solid corner quadrant piers + upper roof ring
  // Leaves the central 22.8m Hasht-Bihisht octagonal tomb chamber & 4 cardinal light/entry passages completely OPEN!
  const pierSize = 10.6;
  const pierCenter = 16.5;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      col.addBox('marble', pierSize, wallH + 0.2, pierSize, sx * pierCenter, baseY + (wallH + 0.2) * 0.5, sz * pierCenter);
    }
  }
  // Upper lintel bridges above the 4 cardinal interior light shafts (y_local = 17.4 to 21.5)
  for (let side = 0; side < 4; side++) {
    const rot = side * Math.PI * 0.5;
    const bridge = new THREE.BoxGeometry(10.5, 4.4, 10.8);
    col.add('marble', bridge, makeTransform(0, baseY + 19.3, 0, rot).multiply(makeTransform(0, 0, 16.6)));
    bridge.dispose();
  }

  // Pass 6 Bug 2 Fix: Sealed outer roof deck notched cleanly BEHIND all 4 recessed pishtaq vaults (z = ±22.4m)
  // so ZERO horizontal white roof slab ever slices through the upper pointed half-dome vault apex (y = 20.6..21.5m)!
  const roofShape = new THREE.Shape();
  const hR = H - 0.15;
  const cR = C;
  const notchHalf = 7.4; // clears pishtaqArchW/2 = 6.5m with generous margin
  const notchIn = 22.3; // sits cleanly behind pishtaq backZ = 23.15m!
  // Trace chamfered octagon perimeter with 4 cardinal arch-vault notches (in XY shape coords -> mapped to XZ via rotateX(-PI/2))
  roofShape.moveTo(-(hR - cR), -hR);
  roofShape.lineTo(-notchHalf, -hR);
  roofShape.lineTo(-notchHalf, -notchIn);
  roofShape.lineTo(notchHalf, -notchIn);
  roofShape.lineTo(notchHalf, -hR);
  roofShape.lineTo(hR - cR, -hR);
  roofShape.lineTo(hR, -(hR - cR));
  roofShape.lineTo(hR, -notchHalf);
  roofShape.lineTo(notchIn, -notchHalf);
  roofShape.lineTo(notchIn, notchHalf);
  roofShape.lineTo(hR, notchHalf);
  roofShape.lineTo(hR, hR - cR);
  roofShape.lineTo(hR - cR, hR);
  roofShape.lineTo(notchHalf, hR);
  roofShape.lineTo(notchHalf, notchIn);
  roofShape.lineTo(-notchHalf, notchIn);
  roofShape.lineTo(-notchHalf, hR);
  roofShape.lineTo(-(hR - cR), hR);
  roofShape.lineTo(-hR, hR - cR);
  roofShape.lineTo(-hR, notchHalf);
  roofShape.lineTo(-notchIn, notchHalf);
  roofShape.lineTo(-notchIn, -notchHalf);
  roofShape.lineTo(-hR, -notchHalf);
  roofShape.lineTo(-hR, -(hR - cR));
  roofShape.closePath();
  // Cut circular opening for the inner vaulted dome rising cleanly inside the high cylindrical drum!
  const drumHole = new THREE.Path();
  drumHole.absarc(0, 0, 11.4, 0, Math.PI * 2, true);
  roofShape.holes.push(drumHole);
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 0.9, bevelEnabled: false });
  roofGeo.rotateX(-Math.PI / 2);
  col.add('marble', roofGeo, makeTransform(0, baseY + wallH - 0.9, 0));
  roofGeo.dispose();

  // Pre-build reusable symmetrical Shahjahani facade modules (exploiting 4-axis qarina!)
  const pishtaqW = 20.0;
  const pishtaqArchW = 13.0;
  const pishtaqArchH = 23.6;
  const pishtaqDepth = 6.2;
  const pishtaqFrontGeo = createMughalArchFacade(
    pishtaqW,
    pishtaqH,
    pishtaqArchW,
    pishtaqArchH,
    1.55,
    0.54,
    12
  );
  const pishtaqInnerArchGeo = createMughalArchFacade(
    pishtaqArchW + 1.8,
    pishtaqArchH + 1.5,
    pishtaqArchW - 0.6,
    pishtaqArchH - 0.5,
    pishtaqDepth - 1.3,
    0.54,
    10
  );
  // Flanking 2-story stacked recessed side arch bay (iwan), 12.0m wide x 21.5m tall
  const wingW = 12.0;
  const wingDepth = 2.8;
  const wingLowerGeo = createMughalArchFacade(wingW, 10.6, 6.4, 8.6, wingDepth, 0.55, 8);
  const wingUpperGeo = createMughalArchFacade(wingW, 10.9, 6.4, 8.4, wingDepth, 0.55, 8);
  const wingLowerSpandrel = createMughalSpandrelPlate(7.4, 9.2, 6.4, 8.6, 0.55, 8);
  const wingUpperSpandrel = createMughalSpandrelPlate(7.4, 9.0, 6.4, 8.4, 0.55, 8);

  // Chamfered 45-deg corner face (width = sqrt(6.5^2 * 2) = 9.19m) with 2-story stacked arches
  const chamferW = Math.hypot(C, C) + 0.2;
  const chamferDepth = 2.2;
  const chamferLowerGeo = createMughalArchFacade(chamferW, 10.6, 4.5, 8.2, chamferDepth, 0.55, 7);
  const chamferUpperGeo = createMughalArchFacade(chamferW, 10.9, 4.5, 8.0, chamferDepth, 0.55, 7);
  const chamferLowerSpandrel = createMughalSpandrelPlate(5.6, 8.8, 4.5, 8.2, 0.55, 7);
  const chamferUpperSpandrel = createMughalSpandrelPlate(5.6, 8.6, 4.5, 8.0, 0.55, 7);

  // Pass 5: Smooth netted qalib-kari POM half-dome vaults (replaces spiky fan spokes!)
  const pishtaqVaultGeos = createQalibKariHalfDomeVault(pishtaqArchW - 0.36, pishtaqArchH - 0.36, pishtaqDepth - 0.25, 0.54);
  const wingVaultGeos = createQalibKariHalfDomeVault(6.25, 8.2, wingDepth - 0.12, 0.55);
  const chamferVaultGeos = createQalibKariHalfDomeVault(4.38, 7.8, chamferDepth - 0.12, 0.55);

  // Inner sanctuary portal & upper jali window on the recessed back wall of each pishtaq
  const innerDoorWall = createMughalArchFacade(pishtaqArchW + 0.6, 10.6, 4.4, 7.6, 0.8, 0.58, 8);
  const innerUpperWall = createMughalArchFacade(pishtaqArchW + 0.6, 13.4, 4.4, 6.4, 0.8, 0.56, 8);

  // Mirror across all 4 cardinal axes (0, 90, 180, 270 deg)
  for (let side = 0; side < 4; side++) {
    const rotY = side * Math.PI * 0.5;
    const faceMat = makeTransform(0, baseY, 0, rotY);

    // 1. Towering Central Pishtaq Portal (protruding proud to z = H + 0.85m)
    const pZ = H + 0.85;
    col.add('marble', pishtaqFrontGeo, faceMat.clone().multiply(makeTransform(0, 0, pZ)));
    col.add('carved', pishtaqInnerArchGeo, faceMat.clone().multiply(makeTransform(0, 0, pZ - 1.5)));

    // Smooth POM netted qalib-kari half-dome vault inside the deep central arch recess
    for (const vg of pishtaqVaultGeos) {
      col.add('muqarnas', vg, faceMat.clone().multiply(makeTransform(0, 0, pZ - 0.2)));
    }

    // Pass 6 Bug 3 Fix: Proper solid 3D architectural thickness (2.6m deep masonry block) for the upper central pishtaq
    // parapet (y = 22.8..33.0m) with beveled rooftop coping — eliminating thin cardboard billboard blades behind the chhatris!
    const upperBlockDepth = 2.6;
    const upperBlockH = pishtaqH - (pishtaqArchH + 0.15);
    const upperBlock = new THREE.BoxGeometry(pishtaqW - 0.08, upperBlockH, upperBlockDepth);
    col.add(
      'marble',
      upperBlock,
      faceMat.clone().multiply(makeTransform(0, pishtaqArchH + 0.15 + upperBlockH * 0.5, pZ - upperBlockDepth * 0.5))
    );
    upperBlock.dispose();
    // Solid beveled rooftop coping cap sealing the top of the 2.6m deep pishtaq portal tower
    const topCap = new THREE.BoxGeometry(pishtaqW + 0.25, 0.36, upperBlockDepth + 0.36);
    col.add('carved', topCap, faceMat.clone().multiply(makeTransform(0, pishtaqH + 0.12, pZ - upperBlockDepth * 0.5)));
    topCap.dispose();
    // Side returns: full recess depth below main roof line (wallH), trimmed cleanly to solid 2.6m depth above wallH!
    const lowerSideReturn = new THREE.BoxGeometry(1.05, wallH + 0.4, 7.2);
    const upperSideReturn = new THREE.BoxGeometry(1.05, pishtaqH - wallH, upperBlockDepth);
    for (const sgn of [-1, 1]) {
      col.add(
        'marble',
        lowerSideReturn,
        faceMat.clone().multiply(makeTransform(sgn * (pishtaqW * 0.5 - 0.52), (wallH + 0.4) * 0.5, pZ - 3.6))
      );
      col.add(
        'marble',
        upperSideReturn,
        faceMat.clone().multiply(makeTransform(sgn * (pishtaqW * 0.5 - 0.52), wallH + (pishtaqH - wallH) * 0.5, pZ - upperBlockDepth * 0.5))
      );
    }
    lowerSideReturn.dispose();
    upperSideReturn.dispose();

    // Recessed back wall inside pishtaq:
    // South face (side === 0) has lower open walkable doorway + upper pierced jali window.
    // East/North/West faces (side !== 0) open tall sunlit lancet jali apertures so angled morning/afternoon sunbeams
    // stream straight into the Hasht-Bihisht tomb chamber and cast razor-sharp geometric lace shadows!
    const backZ = pZ - pishtaqDepth;
    if (side === 0) {
      col.add('marble', innerDoorWall, faceMat.clone().multiply(makeTransform(0, 0, backZ)));
      col.add('marble', innerUpperWall, faceMat.clone().multiply(makeTransform(0, 10.6, backZ)));
      const upperJali = createMeterUvPlane(4.6, 6.6);
      jaliCol.add('jali', upperJali, faceMat.clone().multiply(makeTransform(0, 13.9, backZ - 0.42)));
      upperJali.dispose();
    } else {
      const tallLancetWall = createMughalArchFacade(pishtaqArchW + 0.6, 23.2, 6.0, 18.8, 0.8, 0.72, 8);
      col.add('marble', tallLancetWall, faceMat.clone().multiply(makeTransform(0, 0, backZ)));
      tallLancetWall.dispose();
      const tallJali = createMeterUvPlane(6.2, 18.6);
      jaliCol.add('jali', tallJali, faceMat.clone().multiply(makeTransform(0, 9.4, backZ - 0.42)));
      tallJali.dispose();
    }

    // Pass 2: Procedural Black Marble Thuluth Calligraphy Architrave Frame (cleanly aligned at x = ±8.92m)
    const calligW = 1.08;
    const calligVert = createOrnamentPanel(calligW, pishtaqH - 2.0, 6.0, 1, true);
    for (const sgn of [-1, 1]) {
      col.add(
        'calligraphy',
        calligVert,
        faceMat.clone().multiply(makeTransform(sgn * 8.92, (pishtaqH - 2.0) * 0.5 + 0.7, pZ + 0.035))
      );
    }
    calligVert.dispose();
    const calligHoriz = createOrnamentPanel(18.92, calligW, 4.2, 1, false);
    col.add('calligraphy', calligHoriz, faceMat.clone().multiply(makeTransform(0, pishtaqH - 1.52, pZ + 0.035)));
    calligHoriz.dispose();

    // Pass 2: Pietra dura floral arabesque spandrel plate nestled cleanly inside the calligraphy frame (x in [-8.28, +8.28])
    const pishtaqSpandrel = createMughalSpandrelPlate(16.56, pishtaqH - 2.15, pishtaqArchW, pishtaqArchH, 0.54, 12);
    col.add('spandrel', pishtaqSpandrel, faceMat.clone().multiply(makeTransform(0, 0, pZ + 0.03)));
    pishtaqSpandrel.dispose();

    // Pass 5: Full-height stacked recessed carved blind-arch Dado wall panels on pishtaq piers (Reference Photo 5!)
    // + fine multi-pane window mullions inside upper & inner pishtaq archways!
    for (const sgn of [-1, 1]) {
      // Stacked recessed blind-arch panels along the pier between arch jamb (6.5m) and calligraphy band (8.38m)
      const pierPanel = createOrnamentPanel(1.66, 20.4, 1, 5.5, false);
      col.add('dado', pierPanel, faceMat.clone().multiply(makeTransform(sgn * 7.42, 11.1, pZ + 0.036)));
      pierPanel.dispose();

      // Recessed carved dado bays flanking inner sanctuary doorway
      const innerDado = createOrnamentPanel(2.35, 8.8, 1, 2.5, false);
      col.add('dado', innerDado, faceMat.clone().multiply(makeTransform(sgn * 4.05, 4.6, backZ + 0.036)));
      innerDado.dispose();
    }

    // Crisp multi-pane dark stone window mullions across the upper pishtaq jali window (Reference Photos 4 & 5)
    if (side === 0) {
      const mVert = new THREE.BoxGeometry(0.10, 6.2, 0.14);
      for (const mx of [-1.25, 0, 1.25]) {
        col.add('carved', mVert, faceMat.clone().multiply(makeTransform(mx, 13.7, backZ - 0.34)));
      }
      mVert.dispose();
      const mHoriz = new THREE.BoxGeometry(4.4, 0.10, 0.14);
      for (const my of [12.1, 13.6, 15.1]) {
        col.add('carved', mHoriz, faceMat.clone().multiply(makeTransform(0, my, backZ - 0.34)));
      }
      mHoriz.dispose();
    }

    // Thuluth calligraphy frame tightly encircling the recessed human-scale sanctuary doorway
    const doorCalligV = createOrnamentPanel(0.55, 8.6, 3.0, 1, true);
    for (const sgn of [-1, 1]) {
      col.add('calligraphy', doorCalligV, faceMat.clone().multiply(makeTransform(sgn * 2.55, 5.1, backZ + 0.045)));
    }
    doorCalligV.dispose();
    const doorCalligH = createOrnamentPanel(5.65, 0.55, 2.0, 1, false);
    col.add('calligraphy', doorCalligH, faceMat.clone().multiply(makeTransform(0, 9.55, backZ + 0.045)));
    doorCalligH.dispose();

    // Pass 5: Flat inlaid S-scroll arabesque parapet frieze + fine pointed kanjura cresting (ZERO egg merlons!)
    addParapetFriezeRun(col, faceMat, pishtaqW, pishtaqH, pZ);

    // Full-height engaged diagonal-chevron guldasta spires flanking each pishtaq (rising from baseY past parapet!)
    for (const sgn of [-1, 1]) {
      const gp = new THREE.Vector3(sgn * (pishtaqW * 0.5 - 0.06), 0, pZ - 0.06).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        rotY
      );
      addGuldasta(col, gp.x, baseY + 0.5, gp.z, pishtaqH + 3.2);
    }

    // 2. Flanking 2-Story Stacked Recessed Side Arches (Left & Right of Pishtaq)
    for (const sgn of [-1, 1]) {
      const wx = sgn * (pishtaqW * 0.5 + wingW * 0.5);
      col.add('marble', wingLowerGeo, faceMat.clone().multiply(makeTransform(wx, 0, H)));
      col.add('marble', wingUpperGeo, faceMat.clone().multiply(makeTransform(wx, 10.6, H)));

      // Smooth netted qalib-kari coffered half-dome vaults inside both lower & upper flanking iwans!
      for (const vg of wingVaultGeos) {
        col.add('muqarnas', vg, faceMat.clone().multiply(makeTransform(wx, 0.1, H - 0.08)));
        col.add('muqarnas', vg, faceMat.clone().multiply(makeTransform(wx, 10.65, H - 0.08)));
      }

      // Dense Pietra Dura floral spandrel plates framing both lower & upper flanking iwan arches (Photos 1, 2, 4)
      col.add('spandrel', wingLowerSpandrel, faceMat.clone().multiply(makeTransform(wx, 0, H + 0.032)));
      col.add('spandrel', wingUpperSpandrel, faceMat.clone().multiply(makeTransform(wx, 10.6, H + 0.032)));

      // Reference Photo 5: Recessed rectangular blind-arch wall panels covering the piers left & right of each wing arch!
      const wingPierPanel = createOrnamentPanel(2.35, 9.5, 1, 2.5, false);
      for (const ps of [-1, 1]) {
        col.add('dado', wingPierPanel, faceMat.clone().multiply(makeTransform(wx + ps * 4.55, 5.2, H + 0.034)));
        col.add('dado', wingPierPanel, faceMat.clone().multiply(makeTransform(wx + ps * 4.55, 15.8, H + 0.034)));
      }
      wingPierPanel.dispose();

      // Crisp inlaid 5cm rectangular double-line molding trim outlining each 2-story flanking iwan bay
      const vTrim = new THREE.BoxGeometry(0.08, 9.6, 0.06);
      const hTrim = new THREE.BoxGeometry(7.6, 0.08, 0.06);
      for (const yOff of [0.2, 10.8]) {
        for (const ts of [-1, 1]) {
          col.add('pietra', vTrim, faceMat.clone().multiply(makeTransform(wx + ts * 3.75, yOff + 4.8, H + 0.035)));
        }
        col.add('pietra', hTrim, faceMat.clone().multiply(makeTransform(wx, yOff + 9.55, H + 0.035)));
      }
      vTrim.dispose();
      hTrim.dispose();

      // Deep recessed shadowed side iwan cavities fronted by beveled marble arch frames & pierced stone jali grilles!
      const wingBack = new THREE.BoxGeometry(wingW - 0.6, wallH - 0.4, 0.5);
      col.add('carved', wingBack, faceMat.clone().multiply(makeTransform(wx, wallH * 0.5, H - wingDepth - 1.35)));
      wingBack.dispose();
      const cavityBack = new THREE.BoxGeometry(3.4, 5.2, 0.2);
      col.add('recess', cavityBack, faceMat.clone().multiply(makeTransform(wx, 3.8, H - wingDepth - 1.15)));
      col.add('recess', cavityBack, faceMat.clone().multiply(makeTransform(wx, 14.3, H - wingDepth - 1.15)));
      cavityBack.dispose();
      const winArchFrame = createMughalArchFacade(6.2, 8.2, 3.0, 5.0, 1.15, 0.56, 7);
      col.add('carved', winArchFrame, faceMat.clone().multiply(makeTransform(wx, 0.9, H - wingDepth + 0.05)));
      col.add('carved', winArchFrame, faceMat.clone().multiply(makeTransform(wx, 11.4, H - wingDepth + 0.05)));
      winArchFrame.dispose();
      const sideJali = createMeterUvPlane(3.1, 5.1);
      jaliCol.add('jali', sideJali, faceMat.clone().multiply(makeTransform(wx, 3.55, H - wingDepth - 0.52)));
      jaliCol.add('jali', sideJali, faceMat.clone().multiply(makeTransform(wx, 14.05, H - wingDepth - 0.52)));
      sideJali.dispose();

      // Stringcourse cornice dividing lower & upper story
      const midBand = new THREE.BoxGeometry(wingW + 0.1, 0.38, 0.42);
      col.add('carved', midBand, faceMat.clone().multiply(makeTransform(wx, 10.6, H + 0.15)));
      midBand.dispose();

      // Pass 5: Flat inlaid S-scroll arabesque parapet frieze + fine pointed kanjura cresting along flanking wing
      addParapetFriezeRun(col, faceMat.clone().multiply(makeTransform(wx, 0, 0)), wingW, wallH, H);
    }

    // 3. Chamfered 45-degree Corner Face with 2-Story Recessed Arches, Qalib-Kari Vaults & Blind-Arch Paneling
    const cMid = H - C * 0.5; // 25.25m
    const cornerMat = faceMat
      .clone()
      .multiply(makeTransform(cMid, 0, cMid, Math.PI * 0.25));
    col.add('marble', chamferLowerGeo, cornerMat);
    col.add('marble', chamferUpperGeo, cornerMat.clone().multiply(makeTransform(0, 10.6, 0)));

    for (const vg of chamferVaultGeos) {
      col.add('muqarnas', vg, cornerMat.clone().multiply(makeTransform(0, 0.1, -0.06)));
      col.add('muqarnas', vg, cornerMat.clone().multiply(makeTransform(0, 10.65, -0.06)));
    }
    col.add('spandrel', chamferLowerSpandrel, cornerMat.clone().multiply(makeTransform(0, 0, 0.032)));
    col.add('spandrel', chamferUpperSpandrel, cornerMat.clone().multiply(makeTransform(0, 10.6, 0.032)));

    // Recessed blind-arch Dado wall panels flanking chamfered arch jambs (zero blank corner piers!)
    const chamferPier = createOrnamentPanel(1.9, 9.4, 1, 2.5, false);
    for (const ps of [-1, 1]) {
      col.add('dado', chamferPier, cornerMat.clone().multiply(makeTransform(ps * 3.45, 5.2, 0.034)));
      col.add('dado', chamferPier, cornerMat.clone().multiply(makeTransform(ps * 3.45, 15.8, 0.034)));
    }
    chamferPier.dispose();

    const cBack = new THREE.BoxGeometry(chamferW - 0.6, wallH - 0.4, 0.5);
    col.add('carved', cBack, cornerMat.clone().multiply(makeTransform(0, wallH * 0.5, -chamferDepth - 0.15)));
    cBack.dispose();

    // Flat inlaid S-scroll parapet frieze along chamfered corner roofline (ZERO chunky egg merlons!)
    addParapetFriezeRun(col, cornerMat, chamferW, wallH, 0.0);

    // Full-height engaged chevron guldasta pinnacles at octagon shoulder vertices (Reference Photo 1)
    const g1 = new THREE.Vector3(H - C, 0, H).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const g2 = new THREE.Vector3(H, 0, H - C).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    addGuldasta(col, g1.x, baseY + 0.5, g1.z, wallH + 3.0);
    addGuldasta(col, g2.x, baseY + 0.5, g2.z, wallH + 3.0);
  }

  pishtaqFrontGeo.dispose();
  pishtaqInnerArchGeo.dispose();
  for (const vg of pishtaqVaultGeos) vg.dispose();
  for (const vg of wingVaultGeos) vg.dispose();
  for (const vg of chamferVaultGeos) vg.dispose();
  innerDoorWall.dispose();
  innerUpperWall.dispose();
  wingLowerGeo.dispose();
  wingUpperGeo.dispose();
  wingLowerSpandrel.dispose();
  wingUpperSpandrel.dispose();
  chamferLowerGeo.dispose();
  chamferUpperGeo.dispose();
  chamferLowerSpandrel.dispose();
  chamferUpperSpandrel.dispose();

  // 4. Four Wider Octagonal Domed Chhatris Surrounding the Monumental Outer Drum (Reference Photos 1, 2, 4)
  const roofY = baseY + wallH; // 28.2m
  const chhatriOffset = 15.5; // positioned gracefully around the wider 22.5m outer drum & 25.8m dome belly!
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addChhatri(
        col,
        makeTransform(sx * chhatriOffset, roofY, sz * chhatriOffset),
        4.65,
        5.3,
        4.95,
        3.2,
        true
      );
    }
  }

  // 5. Monumental Outer Cylindrical Drum (Gardan, 22.5m dia) + Broad Full-Shouldered Amrud Dome (25.8m wide x 22.0m tall)
  //    with Concave Ogee Apex + 32-Petal Raised Padmakosha Lotus Collar + Slender Dark Bronze Kalasha Finial!
  //    Matched strictly to Reference Photos image_75903b.jpg & image_758d75.jpg!
  const drumBaseY = roofY - 0.3; // 27.9m world Y
  const drumR = 11.25; // TRUE outer double-shell drum radius = 11.25m (22.5m diameter, nearly spanning central pishtaq!)
  const drumH = 17.2; // rises to world Y = 45.1m -> exposing ~4.0m clearly above the 41.0m pishtaq parapet!

  // Main outer cylindrical drum core
  col.addCylinder('marble', drumR, drumR * 1.006, drumH, 64, 0, drumBaseY + drumH * 0.5, 0);

  // Continuous dense inlaid pointed blind-arch drum frieze (36 tight carved pointed niches — zero sparse grid lines!)
  const drumNiches = 36;
  const nicheW = (2 * Math.PI * drumR) / drumNiches;
  const drumArch = createMughalArchFacade(nicheW + 0.04, 2.55, nicheW * 0.64, 1.95, 0.20, 0.54, 6);
  for (let i = 0; i < drumNiches; i++) {
    const ang = (i / drumNiches) * Math.PI * 2;
    const m = makeTransform(
      Math.sin(ang) * (drumR + 0.10),
      drumBaseY + drumH - 3.35,
      Math.cos(ang) * (drumR + 0.10),
      ang
    );
    col.add('carved', drumArch, m);
  }
  drumArch.dispose();

  // Dense fine arabesque & inlaid chevron cornice collars above and below the drum blind-arch band (image_758d75.jpg!)
  const drumFriezeTop = new THREE.CylinderGeometry(drumR + 0.13, drumR + 0.13, 0.85, 64, 1, true);
  const dfUv = drumFriezeTop.getAttribute('uv');
  for (let i = 0; i < dfUv.count; i++) {
    dfUv.setX(i, dfUv.getX(i) * 18.0);
  }
  col.add('parapet', drumFriezeTop, makeTransform(0, drumBaseY + drumH - 0.62, 0));
  col.add('parapet', drumFriezeTop, makeTransform(0, drumBaseY + drumH - 3.82, 0));
  drumFriezeTop.dispose();

  // Fine horizontal carved bead moldings & delicate thin dark slate inlay hairlines (NOT thick black bars!)
  col.addCylinder('carved', drumR + 0.28, drumR + 0.16, 0.34, 64, 0, drumBaseY + drumH - 0.16, 0);
  col.addCylinder('pietra', drumR + 0.15, drumR + 0.15, 0.11, 64, 0, drumBaseY + drumH - 1.06, 0);
  col.addCylinder('pietra', drumR + 0.15, drumR + 0.15, 0.11, 64, 0, drumBaseY + drumH - 3.38, 0);
  col.addCylinder('pietra', drumR + 0.15, drumR + 0.15, 0.11, 64, 0, drumBaseY + drumH - 4.26, 0);

  // Monumental Broad-Shouldered Amrud Dome (25.8m wide x 22.0m tall, concave ogee apex, welded normals, 96x56!)
  const domeBaseY = drumBaseY + drumH - 0.14; // ~44.96m world Y
  const domeH = 22.0;
  const mainDome = createAmrudDome(drumR, domeH, 96, 56);
  col.add('marble', mainDome, makeTransform(0, domeBaseY, 0));
  mainDome.dispose();

  // Visible Carved 32-Petal Inverted Lotus Collar (Padmakosha) + Beaded Base Molding Ring (image_758d75.jpg!)
  const mainLotus = createFlushLotusCollar(drumR, domeH, 32);
  col.add('carved', mainLotus, makeTransform(0, domeBaseY, 0));
  mainLotus.dispose();

  // Slender 9.5m Dark Weathered-Bronze / Aged-Gilded Kalasha Finial (reaching ~76.2m majestic peak!)
  const kalashaY = domeBaseY + domeH - 0.22; // ~66.74m
  const finialGeos = createKalashaFinial(9.5, 0.86);
  for (const fg of finialGeos) {
    col.add('brass', fg, makeTransform(0, kalashaY, 0));
    fg.dispose();
  }
}

/**
 * Builds the Four Corner Minarets (41.6m tall from plinth terrace),
 * tilted ~1.8 deg outward away from center, with octagonal bases, tapered shafts,
 * dark mortar-band rings, 3 cantilevered balconies with radial brackets, and open 8-pillared chhatris.
 */
function buildMinarets(col: GeoCollector): void {
  const baseY = WORLD.PLINTH_HEIGHT;
  const offset = WORLD.MINARET_OFFSET; // 43.3m
  const tiltRad = THREE.MathUtils.degToRad(WORLD.MINARET_TILT_DEG); // 1.8 deg outward

  const corners: [number, number][] = [
    [-offset, -offset],
    [offset, -offset],
    [offset, offset],
    [-offset, offset],
  ];

  const shaftH = 31.4;
  const rBot = 2.82;
  const rTop = 1.88;
  const basePedH = 2.6;
  const balconyHeights = [10.4, 20.8, 31.1];

  for (const [cx, cz] of corners) {
    // Compute outward radial direction and tilt axis perpendicular to it in XZ plane
    const radial = new THREE.Vector3(cx, 0, cz).normalize();
    const tiltAxis = new THREE.Vector3(0, 1, 0).cross(radial).normalize();
    const tiltQ = new THREE.Quaternion().setFromAxisAngle(tiltAxis, tiltRad);

    const rootM = new THREE.Matrix4().compose(
      new THREE.Vector3(cx, baseY, cz),
      tiltQ,
      new THREE.Vector3(1, 1, 1)
    );

    const push = (bucket: string, geo: THREE.BufferGeometry, localM?: THREE.Matrix4) => {
      const m = localM ? rootM.clone().multiply(localM) : rootM;
      col.add(bucket, geo, m);
      geo.dispose();
    };

    // Octagonal stepped minaret plinth base (vertical seat on terrace so no corner lifts off)
    const octBase = new THREE.CylinderGeometry(3.65, 3.92, basePedH, 8);
    octBase.rotateY(Math.PI / 8);
    col.add('marble', octBase, makeTransform(cx, baseY + basePedH * 0.5, cz));
    octBase.dispose();
    const octCap = new THREE.CylinderGeometry(3.45, 3.72, 0.35, 8);
    octCap.rotateY(Math.PI / 8);
    col.add('carved', octCap, makeTransform(cx, baseY + basePedH + 0.15, cz));
    octCap.dispose();

    // Slightly tapered cylindrical minaret shaft
    const shaft = new THREE.CylinderGeometry(rTop, rBot, shaftH, 28);
    push('marble', shaft, makeTransform(0, basePedH + shaftH * 0.5, 0));

    // Crisp inlaid dark-slate horizontal ashlar mortar-course rings wrapping each tapered minaret (Photo 4)
    for (let b = 1; b <= 18; b++) {
      const frac = b / 19;
      const by = basePedH + shaftH * frac;
      const rAtH = THREE.MathUtils.lerp(rBot, rTop, frac);
      const ring = new THREE.TorusGeometry(rAtH + 0.018, 0.068, 6, 28);
      ring.rotateX(Math.PI * 0.5);
      push('pietra', ring, makeTransform(0, by, 0));
    }

    // Three cantilevered circular balconies (chhajjas) with radial carved brackets & balustrades
    for (let bi = 0; bi < balconyHeights.length; bi++) {
      const bh = balconyHeights[bi];
      const frac = bh / shaftH;
      const rAtH = THREE.MathUtils.lerp(rBot, rTop, frac);
      const balcR = rAtH + 0.92;
      const by = basePedH + bh;

      // Flared corbel collar + balcony slab
      const flare = new THREE.CylinderGeometry(balcR, rAtH + 0.04, 0.52, 24);
      push('carved', flare, makeTransform(0, by - 0.26, 0));

      const slab = new THREE.CylinderGeometry(balcR + 0.08, balcR, 0.24, 24);
      push('marble', slab, makeTransform(0, by + 0.12, 0));

      // Pierced circular parapet balustrade ring
      const railOuter = new THREE.CylinderGeometry(balcR + 0.02, balcR + 0.02, 0.85, 24, 1, true);
      push('carved', railOuter, makeTransform(0, by + 0.62, 0));
      const railCap = new THREE.TorusGeometry(balcR, 0.12, 6, 24);
      railCap.rotateX(Math.PI * 0.5);
      push('marble', railCap, makeTransform(0, by + 1.05, 0));

      // 16 Radial carved bracket corbels supporting each cantilevered balcony
      const bracketCount = 16;
      for (let k = 0; k < bracketCount; k++) {
        const ang = (k / bracketCount) * Math.PI * 2;
        const br = new THREE.BoxGeometry(0.18, 0.62, 0.86);
        const bm = makeTransform(
          Math.sin(ang) * (rAtH + 0.36),
          by - 0.45,
          Math.cos(ang) * (rAtH + 0.36),
          ang,
          0.32
        );
        push('carved', br, bm);
      }
    }

    // Open 8-pillared chhatri pavilion crowning each minaret (total minaret height ~41.6m!)
    const topY = basePedH + shaftH + 0.18;
    addChhatri(col, rootM.clone().multiply(makeTransform(0, topY, 0)), 1.98, 3.25, 2.75, 1.95, false);
  }
}

export function buildTajMahal(materials: TajMaterials): THREE.Group {
  const col = new GeoCollector();
  const jaliCol = new GeoCollector();

  buildMarblePlinth(col);
  buildMausoleum(col, jaliCol);
  buildMinarets(col);

  const matMap: Record<string, THREE.Material> = {
    marble: materials.makranaMarble,
    carved: materials.marbleCarved,
    pietra: materials.pietraDura,
    brass: materials.gildedBrass,
    recess: materials.darkRecess,
    calligraphy: materials.calligraphyBand,
    dado: materials.pietraDado,
    spandrel: materials.pietraSpandrel,
    muqarnas: materials.muqarnasVault,
    parapet: materials.parapetFrieze,
    chevron: materials.chevronPillar,
  };

  const castShadow = new Set(['marble', 'carved', 'brass']);
  const receiveShadow = new Set([
    'marble',
    'carved',
    'pietra',
    'recess',
    'calligraphy',
    'dado',
    'spandrel',
    'muqarnas',
    'parapet',
    'chevron',
  ]);

  const group = col.buildMeshes(matMap, castShadow, receiveShadow, 'TajMahal');

  const extJali = jaliCol.buildMeshes(
    { jali: materials.jaliScreen },
    new Set(['jali']),
    new Set(['jali']),
    'TajMahalOuterJali'
  );
  extJali.traverse((obj: THREE.Object3D) => {
    if (obj instanceof THREE.Mesh) {
      obj.customDepthMaterial = materials.jaliDepthMaterial;
    }
  });
  group.add(extJali);

  return group;
}
