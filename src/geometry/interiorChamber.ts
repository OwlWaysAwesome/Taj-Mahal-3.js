import * as THREE from 'three';
import { AtmosphereUniforms } from '../atmosphere';
import { WORLD } from '../config';
import { TajMaterials } from '../materials';
import {
  GeoCollector,
  createBulbousOnionDome,
  createMeterUvPlane,
  createMughalArchFacade,
  createMughalSpandrelPlate,
  createOrnamentPanel,
  makeTransform,
} from './utils';

export interface InteriorChamberBundle {
  group: THREE.Group;
  sanctuaryLampLight: THREE.PointLight;
  skyFillLight: THREE.PointLight;
  jaliSunSpot: THREE.SpotLight;
  dustMotes: THREE.Points;
  lightShafts: THREE.Group;
  updateVisibility: (cameraPos: THREE.Vector3, timeOfDay: number, elapsedSec: number, sunColor: THREE.Color) => number;
  dispose: () => void;
}

/**
 * Builds the explorable interior Hasht-Bihisht ("Eight Paradises") Octagonal Tomb Chamber:
 * - Centered at (0, 7.75m, 0) flush with the mausoleum podium & open South pishtaq doorway
 * - 24.5m tall inner vaulted marble dome ceiling rising above 8 double-height arched alcoves
 * - Inlaid octagonal marble star floor
 * - Central octagonal pierced marble Jali lattice screen (alphaTest SDF + shadow-casting depth mat)
 * - Asymmetric cenotaphs: Mumtaz Mahal dead-center + larger, taller Shah Jahan immediately west
 * - Suspended ornate bronze Mughal sanctuary lamp (2400K) + cool 7500K sky fill + floating dust shafts
 */
export function buildInteriorChamber(
  materials: TajMaterials,
  atmo: AtmosphereUniforms
): InteriorChamberBundle {
  const floorY = WORLD.PLINTH_HEIGHT + 1.05; // 7.75m world Y (flush with mausoleum podium!)
  const chamberR = 11.4; // apothem of the inner octagonal hall (~22.8m across!)
  const domeTopH = 24.5; // 24.5m tall inner vaulted dome ceiling -> world Y = 32.25m

  const col = new GeoCollector();
  const jaliCol = new GeoCollector();

  // 1. Inlaid Octagonal Marble Star Floor (centered at y = floorY + 0.02)
  const floorGeo = new THREE.CircleGeometry(chamberR * 1.12, 8);
  floorGeo.rotateZ(Math.PI / 8);
  floorGeo.rotateX(-Math.PI / 2);
  col.add('floor', floorGeo, makeTransform(0, floorY + 0.02, 0));
  floorGeo.dispose();

  // South entrance vestibule floor strip connecting South pishtaq doorway (z = 23.4) into chamber (z = 11.4)
  col.addBox('marble', 5.2, 0.14, 13.0, 0, floorY - 0.05, 17.5);
  // Subtle inlaid dark border strips along the South entrance vestibule floor
  for (const sgn of [-1, 1]) {
    col.addBox('pietra', 0.22, 0.04, 12.2, sgn * 2.15, floorY + 0.02, 17.4);
  }
  // Vaulted South entrance vestibule side walls & coffered marble ceiling (connecting doorway cleanly)
  for (const sgn of [-1, 1]) {
    col.addBox('marble', 0.85, 8.2, 11.8, sgn * 2.65, floorY + 4.1, 17.2);
    // Pietra dura dado panels lining the South entrance vestibule walls
    for (let k = 0; k < 3; k++) {
      const panel = createOrnamentPanel(2.4, 2.35, 1, 1, false);
      col.add(
        'dado',
        panel,
        makeTransform(sgn * 2.2, floorY + 1.25, 13.8 + k * 3.1, -sgn * Math.PI * 0.5)
      );
      panel.dispose();
    }
  }
  // Vestibule vaulted ceiling slab at y_local = 7.8m
  col.addBox('carved', 5.8, 0.9, 12.2, 0, floorY + 8.1, 17.2);

  // 2. Eight Tall Recessed Double-Height Arched Alcoves (Hasht-Bihisht octagonal perimeter)
  const sideW = 2 * chamberR * Math.tan(Math.PI / 8) + 0.12; // ~9.56m wide per octagon face
  const lowerH = 7.8;
  const upperH = 7.4; // total wall height = 15.2m before dome squinches
  const alcoveDepth = 1.65;

  const lowerArchGeo = createMughalArchFacade(sideW, lowerH, 5.2, 6.6, alcoveDepth, 0.56, 9);
  const upperArchGeo = createMughalArchFacade(sideW, upperH, 5.0, 6.0, alcoveDepth, 0.55, 9);
  const lowerSpandrelGeo = createMughalSpandrelPlate(sideW - 0.9, 7.2, 5.2, 6.6, 0.56, 9);
  const upperSpandrelGeo = createMughalSpandrelPlate(sideW - 0.9, 6.6, 5.0, 6.0, 0.55, 9);

  // Helper to add Reference Photo 3 luminous daylight diffuser + crisp dark stone multi-pane grid mullions
  const addDaylightJaliWindow = (
    wallMat: THREE.Matrix4,
    centerY: number,
    winW: number,
    winH: number,
    zPlane: number
  ) => {
    const jPlane = createMeterUvPlane(winW, winH);
    jaliCol.add('jali', jPlane, wallMat.clone().multiply(makeTransform(0, centerY, zPlane)));
    jPlane.dispose();

    // Soft luminous sky-tinted daylight diffuser glass right behind the stone lattice!
    const diffPlane = new THREE.PlaneGeometry(winW, winH);
    col.add('diffuser', diffPlane, wallMat.clone().multiply(makeTransform(0, centerY, zPlane - 0.14)));
    diffPlane.dispose();

    // Dark carved stone multi-pane grid mullions framing the backlit jali panes (Reference Photo 3)
    const vBar = new THREE.BoxGeometry(0.11, winH, 0.16);
    for (const frac of [-0.26, 0.0, 0.26]) {
      col.add('pietra', vBar, wallMat.clone().multiply(makeTransform(frac * winW, centerY, zPlane + 0.06)));
    }
    vBar.dispose();
    const hBar = new THREE.BoxGeometry(winW, 0.11, 0.16);
    for (const frac of [-0.28, 0.0, 0.26]) {
      col.add('pietra', hBar, wallMat.clone().multiply(makeTransform(0, centerY + frac * winH, zPlane + 0.06)));
    }
    hBar.dispose();
  };

  for (let i = 0; i < 8; i++) {
    // i = 0 is South (+Z, facing camera walking in -> doorway opening!), i = 2 is East (+X), i = 4 is North (-Z), i = 6 is West (-X)
    const ang = (i / 8) * Math.PI * 2;
    const wallMat = makeTransform(
      Math.sin(ang) * chamberR,
      floorY,
      Math.cos(ang) * chamberR,
      ang + Math.PI
    );

    // Lower & upper recessed pointed Mughal arches
    col.add('marble', lowerArchGeo, wallMat);
    col.add('marble', upperArchGeo, wallMat.clone().multiply(makeTransform(0, lowerH, 0)));

    // Carved stringcourse & upper cornice ring encircling all 8 alcoves
    const midCornice = new THREE.BoxGeometry(sideW + 0.1, 0.34, 0.45);
    col.add('carved', midCornice, wallMat.clone().multiply(makeTransform(0, lowerH, 0.12)));
    midCornice.dispose();

    const topCornice = new THREE.BoxGeometry(sideW + 0.2, 0.52, 0.65);
    col.add('carved', topCornice, wallMat.clone().multiply(makeTransform(0, lowerH + upperH, 0.18)));
    topCornice.dispose();

    // Reference Photo 3: Dense floral spandrels over BOTH lower & upper arches +
    // iconic continuous horizontal Thuluth calligraphy frieze band wrapping all 8 octagonal walls between stories!
    col.add('spandrel', lowerSpandrelGeo, wallMat.clone().multiply(makeTransform(0, 0.05, 0.032)));
    col.add('spandrel', upperSpandrelGeo, wallMat.clone().multiply(makeTransform(0, lowerH + 0.65, 0.032)));

    const midCalligStrip = createOrnamentPanel(sideW - 0.12, 0.78, 2.8, 1, false);
    col.add('calligraphy', midCalligStrip, wallMat.clone().multiply(makeTransform(0, lowerH + 0.44, 0.042)));
    midCalligStrip.dispose();

    const topCalligStrip = createOrnamentPanel(sideW - 0.2, 0.68, 2.6, 1, false);
    col.add('calligraphy', topCalligStrip, wallMat.clone().multiply(makeTransform(0, lowerH + upperH - 0.62, 0.042)));
    topCalligStrip.dispose();

    // Vertical inlaid calligraphy borders framing each lower octagonal alcove (Reference Photo 3)
    const vCallig = createOrnamentPanel(0.46, lowerH - 0.4, 2.2, 1, true);
    for (const sgn of [-1, 1]) {
      col.add('calligraphy', vCallig, wallMat.clone().multiply(makeTransform(sgn * (sideW * 0.5 - 0.52), lowerH * 0.5, 0.038)));
    }
    vCallig.dispose();

    // Pietra dura dado panels flanking lower arch jambs
    for (const sgn of [-1, 1]) {
      const dadoP = createOrnamentPanel(1.35, 2.4, 1, 1, false);
      col.add('dado', dadoP, wallMat.clone().multiply(makeTransform(sgn * (sideW * 0.5 - 1.5), 1.32, 0.038)));
      dadoP.dispose();
    }

    // Cardinal sides:
    // i === 0 (South): LOWER is open walkable entrance vestibule; UPPER has luminous daylight-diffuser jali window!
    // i === 2 (East), 4 (North), 6 (West): BOTH lower & upper have luminous two-story arched daylight jali windows!
    // Diagonal sides (i = 1, 3, 5, 7): Solid recessed carved marble niche backs with recessed blind-arch dado relief
    // + luminous arched upper jali clerestory windows (matching Photo 3's bright diagonal two-story arched windows!)
    const isSouthEntry = i === 0;
    const isCardinalLight = i === 2 || i === 4 || i === 6;

    if (isSouthEntry) {
      addDaylightJaliWindow(wallMat, lowerH + 3.05, 5.1, 6.1, -alcoveDepth + 0.22);
    } else if (isCardinalLight) {
      addDaylightJaliWindow(wallMat, 3.35, 5.3, 6.7, -alcoveDepth + 0.22);
      addDaylightJaliWindow(wallMat, lowerH + 3.05, 5.1, 6.1, -alcoveDepth + 0.22);
    } else {
      // Diagonal alcove: luminous lower & upper arched jali windows matching Photo 3's bright radial sanctuary windows!
      addDaylightJaliWindow(wallMat, 3.35, 4.9, 6.4, -alcoveDepth + 0.22);
      addDaylightJaliWindow(wallMat, lowerH + 3.05, 4.8, 5.9, -alcoveDepth + 0.22);
    }

    // Chevron inlaid octagonal corner colonnettes between alcoves
    const colAng = ang + Math.PI / 8;
    const cornerR = chamberR / Math.cos(Math.PI / 8) - 0.12;
    const colonnette = new THREE.CylinderGeometry(0.24, 0.26, lowerH + upperH, 10);
    col.add(
      'chevron',
      colonnette,
      makeTransform(Math.sin(colAng) * cornerR, floorY + (lowerH + upperH) * 0.5, Math.cos(colAng) * cornerR)
    );
    colonnette.dispose();
  }

  lowerArchGeo.dispose();
  upperArchGeo.dispose();
  lowerSpandrelGeo.dispose();
  upperSpandrelGeo.dispose();

  // 3. 24.5m Tall Inner Vaulted Marble Dome Ceiling with Recessed Coffered Muqarnas Vaulting (Reference Photo 3)
  const squinchY = floorY + lowerH + upperH; // 7.75 + 15.2 = 22.95m world Y
  const domeH = domeTopH - (lowerH + upperH); // 9.3m tall pointed vaulted inner dome shell!

  const innerDomePts: THREE.Vector2[] = [];
  const domeSteps = 24;
  for (let s = 0; s <= domeSteps; s++) {
    const f = s / domeSteps;
    const theta = f * Math.PI * 0.5;
    const r = Math.max(chamberR * 1.07 * Math.pow(Math.cos(theta), 0.92), 0.05);
    const y = Math.pow(Math.sin(theta), 0.88) * domeH;
    innerDomePts.push(new THREE.Vector2(r, y));
  }
  innerDomePts.reverse();
  const innerDomeGeo = new THREE.LatheGeometry(innerDomePts, 36);
  // Tile UVs across the inner vault so the POM recessed coffered diamond pattern reads crisply overhead!
  const idUv = innerDomeGeo.getAttribute('uv');
  for (let i = 0; i < idUv.count; i++) {
    idUv.setXY(i, idUv.getX(i) * 8.0, idUv.getY(i) * 3.0);
  }
  innerDomeGeo.computeVertexNormals();
  col.add('muqarnas', innerDomeGeo, makeTransform(0, squinchY - 0.1, 0));
  innerDomeGeo.dispose();

  // Sculpted radial ceiling ribs & rosette medallion at the exact 24.5m dome apex
  for (let r = 0; r < 16; r++) {
    const ang = (r / 16) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 10; s++) {
      const f = s / 10;
      const theta = f * Math.PI * 0.48;
      const rad = chamberR * 1.05 * Math.pow(Math.cos(theta), 0.92);
      const y = Math.pow(Math.sin(theta), 0.88) * domeH;
      pts.push(new THREE.Vector3(Math.sin(ang) * rad, y - 0.06, Math.cos(ang) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const ribTube = new THREE.TubeGeometry(curve, 12, 0.11, 5, false);
    col.add('marble', ribTube, makeTransform(0, squinchY - 0.1, 0));
    ribTube.dispose();
  }
  col.addCylinder('pietra', 1.85, 1.85, 0.12, 16, 0, floorY + domeTopH - 0.12, 0);
  col.addCylinder('brass', 0.65, 0.45, 0.25, 12, 0, floorY + domeTopH - 0.22, 0);

  // 4. Central Octagonal Pierced Marble Jali Screen (r = 5.15m, height = 2.45m)
  // Surrounds Mumtaz Mahal & Shah Jahan's cenotaphs, casting razor-sharp geometric lace shadows!
  const jaliR = 5.15;
  const jaliH = 2.45;
  const jaliSideW = 2 * jaliR * Math.tan(Math.PI / 8); // ~4.27m per octagon face
  const panelFrameH = 0.26;
  const latticeH = jaliH - panelFrameH * 2; // 1.93m tall pierced marble filigree

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const faceMat = makeTransform(
      Math.sin(ang) * jaliR,
      floorY,
      Math.cos(ang) * jaliR,
      ang
    );

    // Lower solid inlaid plinth curb & upper pietra-dura crowned coping rail
    const botRail = new THREE.BoxGeometry(jaliSideW + 0.08, panelFrameH, 0.22);
    col.add('marble', botRail, faceMat.clone().multiply(makeTransform(0, panelFrameH * 0.5, 0)));
    botRail.dispose();

    const topRail = new THREE.BoxGeometry(jaliSideW + 0.14, panelFrameH, 0.28);
    col.add('carved', topRail, faceMat.clone().multiply(makeTransform(0, jaliH - panelFrameH * 0.5, 0)));
    topRail.dispose();

    // Subtle dark inlaid border stripe running along the top jali coping rail
    const railInlay = new THREE.BoxGeometry(jaliSideW + 0.04, 0.08, 0.30);
    col.add('pietra', railInlay, faceMat.clone().multiply(makeTransform(0, jaliH - panelFrameH * 0.5, 0)));
    railInlay.dispose();

    // Real physical 8cm carved thickness on the octagonal Jali screen:
    // Dual front/back pierced filigree planes (+4cm / -4cm) framed by carved 10cm marble trim mullions!
    if (i === 0) {
      const sideLeafW = 0.82;
      for (const sgn of [-1, 1]) {
        const leaf = createMeterUvPlane(sideLeafW, latticeH);
        const lx = sgn * (jaliSideW * 0.5 - sideLeafW * 0.5 - 0.08);
        jaliCol.add('jali', leaf, faceMat.clone().multiply(makeTransform(lx, panelFrameH + latticeH * 0.5, 0.04)));
        jaliCol.add('jali', leaf, faceMat.clone().multiply(makeTransform(lx, panelFrameH + latticeH * 0.5, -0.04)));
        leaf.dispose();
        // Solid 22cm deep carved gateway jamb + recessed trim molding
        const jamb = new THREE.BoxGeometry(0.16, latticeH, 0.24);
        col.add(
          'monolith',
          jamb,
          faceMat.clone().multiply(makeTransform(sgn * (jaliSideW * 0.5 - sideLeafW - 0.14), panelFrameH + latticeH * 0.5, 0))
        );
        jamb.dispose();
      }
    } else {
      // 8cm thick carved marble jali panel (outer + inner filigree faces + carved mid-stile vertical mullion & rim frames)
      const panel = createMeterUvPlane(jaliSideW - 0.22, latticeH - 0.08);
      jaliCol.add('jali', panel, faceMat.clone().multiply(makeTransform(0, panelFrameH + latticeH * 0.5, 0.04)));
      jaliCol.add('jali', panel, faceMat.clone().multiply(makeTransform(0, panelFrameH + latticeH * 0.5, -0.04)));
      panel.dispose();

      // Solid 12cm deep perimeter frame trim + vertical intermediate mullions giving unmistakable physical stone depth
      const innerStile = new THREE.BoxGeometry(0.09, latticeH, 0.14);
      for (const sx of [-jaliSideW * 0.5 + 0.12, -jaliSideW * 0.17, jaliSideW * 0.17, jaliSideW * 0.5 - 0.12]) {
        col.add('carved', innerStile, faceMat.clone().multiply(makeTransform(sx, panelFrameH + latticeH * 0.5, 0)));
      }
      innerStile.dispose();
      const midRail = new THREE.BoxGeometry(jaliSideW - 0.12, 0.07, 0.14);
      col.add('carved', midRail, faceMat.clone().multiply(makeTransform(0, panelFrameH + 0.04, 0)));
      col.add('carved', midRail, faceMat.clone().multiply(makeTransform(0, jaliH - panelFrameH - 0.04, 0)));
      midRail.dispose();
    }

    // Octagonal corner marble posts with tiny carved lotus finials at each jali vertex
    const postAng = ang + Math.PI / 8;
    const postR = jaliR / Math.cos(Math.PI / 8);
    const px = Math.sin(postAng) * postR;
    const pz = Math.cos(postAng) * postR;
    col.addCylinder('marble', 0.16, 0.18, jaliH + 0.18, 8, px, floorY + (jaliH + 0.18) * 0.5, pz);
    const bud = createBulbousOnionDome(0.14, 0.19, 0.36, 10);
    col.add('carved', bud, makeTransform(px, floorY + jaliH + 0.18, pz));
    bud.dispose();
  }

  // 5. Sculpted Monolithic Asymmetric Cenotaphs (Zero LEGO blocks, beveled stepped plinth moldings,
  //    delicate inlaid scroll borders & carved royal Qalamdan pen-box ridge on Shah Jahan's cenotaph!)
  const addCenotaph = (cx: number, cz: number, scaleW: number, scaleL: number, scaleH: number, hasPenBox: boolean) => {
    // Tier 1: Grounded lower stepped monolithic dais with chamfered overhang lip
    col.addBox('monolith', scaleW * 1.54, 0.16 * scaleH, scaleL * 1.48, cx, floorY + 0.08 * scaleH, cz);
    col.addBox('carved', scaleW * 1.46, 0.06 * scaleH, scaleL * 1.40, cx, floorY + 0.19 * scaleH, cz);

    // Tier 2: Sculpted waist plinth with recessed shadow groove & dark pietra dura inlay fillet
    col.addBox('monolith', scaleW * 1.32, 0.24 * scaleH, scaleL * 1.28, cx, floorY + 0.34 * scaleH, cz);
    col.addBox('pietra', scaleW * 1.26, 0.055 * scaleH, scaleL * 1.22, cx, floorY + 0.48 * scaleH, cz);
    col.addBox('monolith', scaleW * 1.18, 0.07 * scaleH, scaleL * 1.14, cx, floorY + 0.54 * scaleH, cz);

    // Tier 3: Main monolithic carved marble casket with recessed waist molding & delicate scroll borders
    const bodyY = floorY + 0.575 * scaleH;
    const bodyH = 0.64 * scaleH;
    col.addBox('monolith', scaleW * 1.04, 0.07 * scaleH, scaleL * 1.03, cx, bodyY + 0.035 * scaleH, cz);
    col.addBox('monolith', scaleW, bodyH - 0.12 * scaleH, scaleL, cx, bodyY + bodyH * 0.5, cz);
    col.addBox('monolith', scaleW * 1.04, 0.07 * scaleH, scaleL * 1.03, cx, bodyY + bodyH - 0.035 * scaleH, cz);

    // Delicate low-contrast inlaid Kufic scroll borders along East/West & South casket faces
    for (const sgn of [-1, 1]) {
      const sideInlay = createOrnamentPanel(scaleL * 0.84, bodyH * 0.56, 1.8, 1, false);
      col.add(
        'calligraphy',
        sideInlay,
        makeTransform(cx + sgn * (scaleW * 0.5 + 0.012), bodyY + bodyH * 0.5, cz, sgn * Math.PI * 0.5)
      );
      sideInlay.dispose();
    }
    const endInlay = createOrnamentPanel(scaleW * 0.78, bodyH * 0.56, 0.8, 1, false);
    col.add('calligraphy', endInlay, makeTransform(cx, bodyY + bodyH * 0.5, cz + scaleL * 0.5 + 0.012, 0));
    endInlay.dispose();

    // Subtle carved bas-relief top panel
    const topInlay = createOrnamentPanel(scaleW * 0.82, scaleL * 0.82, 1, 1, false);
    col.add('dado', topInlay, makeTransform(cx, bodyY + bodyH + 0.012, cz, 0, -Math.PI * 0.5));
    topInlay.dispose();

    // Tier 4: Beveled stepped crown pyramid moldings rising gracefully to the top tablet / Qalamdan
    const crestY = bodyY + bodyH;
    col.addBox('monolith', scaleW * 0.84, 0.08 * scaleH, scaleL * 0.88, cx, crestY + 0.04 * scaleH, cz);
    col.addBox('monolith', scaleW * 0.68, 0.08 * scaleH, scaleL * 0.78, cx, crestY + 0.12 * scaleH, cz);
    col.addBox('monolith', scaleW * 0.50, 0.06 * scaleH, scaleL * 0.68, cx, crestY + 0.19 * scaleH, cz);

    if (hasPenBox) {
      // Sculpted Shahjahani royal Qalamdan (carved marble pen-box ridge with chamfered crown & rounded ends)
      col.addBox('monolith', 0.22, 0.11, 0.82, cx, crestY + 0.27 * scaleH, cz);
      col.addBox('carved', 0.16, 0.055, 0.76, cx, crestY + 0.34 * scaleH, cz);
      col.addBox('pietra', 0.24, 0.025, 0.84, cx, crestY + 0.215 * scaleH, cz);
    } else {
      // Delicate recessed slate tablet motif atop Mumtaz Mahal's cenotaph
      col.addBox('monolith', 0.32, 0.055, 0.62, cx, crestY + 0.24 * scaleH, cz);
      col.addBox('pietra', 0.24, 0.02, 0.54, cx, crestY + 0.275 * scaleH, cz);
    }
  };

  // Mumtaz Mahal — centered at (0, 0)
  addCenotaph(0, 0, 1.05, 2.05, 1.0, false);
  // Shah Jahan — immediately to the West (-X = -1.78m), noticeably larger & taller!
  addCenotaph(-1.78, 0.08, 1.32, 2.52, 1.32, true);

  // 6. Slender Suspended Pierced-Bronze Mughal Sanctuary Lamp (Reference Photo 3!) on a long thin brass chain
  const lampY = floorY + 5.15; // ~12.9m world Y hovering delicately above Mumtaz Mahal & Shah Jahan
  const chainLen = (floorY + domeTopH - 0.25) - (lampY + 0.62);
  col.addCylinder('brass', 0.014, 0.014, chainLen, 6, 0, lampY + 0.62 + chainLen * 0.5, 0);
  // Delicate slender tapered lantern (matching Photo 3 silhouette!)
  col.addCylinder('brass', 0.08, 0.30, 0.36, 8, 0, lampY + 0.42, 0);
  col.addCylinder('brass', 0.32, 0.29, 0.06, 8, 0, lampY + 0.22, 0);
  col.addCylinder('brass', 0.25, 0.20, 0.06, 8, 0, lampY - 0.24, 0);
  col.addCylinder('brass', 0.21, 0.05, 0.24, 8, 0, lampY - 0.38, 0);
  for (let r = 0; r < 6; r++) {
    const a = (r / 6) * Math.PI * 2;
    col.addCylinder('brass', 0.018, 0.016, 0.48, 5, Math.sin(a) * 0.26, lampY, Math.cos(a) * 0.26);
  }
  const lampFinial = createBulbousOnionDome(0.06, 0.09, 0.18, 8);
  lampFinial.rotateX(Math.PI);
  col.add('brass', lampFinial, makeTransform(0, lampY - 0.50, 0));
  lampFinial.dispose();
  const lampCore = new THREE.CylinderGeometry(0.18, 0.14, 0.42, 12);
  col.add('lampGlow', lampCore, makeTransform(0, lampY, 0));
  lampCore.dispose();

  // Build merged interior meshes
  const matMap: Record<string, THREE.Material> = {
    marble: materials.makranaMarble,
    carved: materials.marbleCarved,
    monolith: materials.monolithMarble,
    pietra: materials.pietraDura,
    brass: materials.gildedBrass,
    calligraphy: materials.calligraphyBand,
    dado: materials.pietraDado,
    spandrel: materials.pietraSpandrel,
    muqarnas: materials.muqarnasVault,
    chevron: materials.chevronPillar,
    floor: materials.interiorFloor,
    diffuser: materials.windowDiffuser,
    lampGlow: materials.sanctuaryLampGlow,
  };

  const castShadow = new Set(['marble', 'carved', 'monolith', 'brass']);
  const receiveShadow = new Set([
    'marble',
    'carved',
    'monolith',
    'pietra',
    'calligraphy',
    'dado',
    'spandrel',
    'muqarnas',
    'chevron',
    'floor',
  ]);

  const interiorDetailGroup = col.buildMeshes(matMap, castShadow, receiveShadow, 'HashtBihishtDetail');

  // Build merged analytical pierced Jali screen mesh with matching shadow-casting customDepthMaterial!
  const jaliGroup = jaliCol.buildMeshes(
    { jali: materials.jaliScreen },
    new Set(['jali']),
    new Set(['jali']),
    'HashtBihishtJali'
  );
  jaliGroup.traverse((obj: THREE.Object3D) => {
    if (obj instanceof THREE.Mesh) {
      obj.customDepthMaterial = materials.jaliDepthMaterial;
    }
  });
  interiorDetailGroup.add(jaliGroup);

  // Pass 6 Bug 1 Fix: Lightweight 1-draw-call shadowed interior sanctuary baffle enclosure visible from ALL outdoor distances!
  // Eliminates hollow blue-sky/horizon leak through the open South pishtaq doorway when interiorDetailGroup is culled!
  const baffleCol = new GeoCollector();
  // Deep shadowed octagonal inner chamber wall & ceiling + South entrance vestibule walls/floor/back screen
  const baffleRing = new THREE.CylinderGeometry(12.2, 12.2, 22.0, 8, 1, false);
  baffleRing.scale(-1, 1, 1); // inward-facing normals
  baffleCol.add('baffle', baffleRing, makeTransform(0, floorY + 11.0, 0));
  baffleRing.dispose();
  // Dark shadowed South vestibule enclosure & recessed inner backdrop cleanly BEHIND backZ = 23.15m (ends at z = 22.35m!)
  baffleCol.addBox('baffle', 5.6, 0.2, 11.8, 0, floorY - 0.05, 16.4);
  baffleCol.addBox('baffle', 0.4, 8.2, 11.4, -2.6, floorY + 4.1, 16.6);
  baffleCol.addBox('baffle', 0.4, 8.2, 11.4, 2.6, floorY + 4.1, 16.6);
  baffleCol.addBox('baffle', 5.6, 0.4, 11.4, 0, floorY + 8.0, 16.6);
  baffleCol.addBox('baffle', 6.4, 9.6, 0.5, 0, floorY + 4.8, 10.6);
  const exteriorBaffle = baffleCol.buildMeshes(
    { baffle: materials.darkRecess },
    new Set(),
    new Set(),
    'HashtBihishtExteriorBaffle'
  );

  // Wrapper group always remains visible; swaps seamlessly between full Hasht-Bihisht sanctum (indoors/near) and 1-call baffle (far)!
  const group = new THREE.Group();
  group.name = 'HashtBihisht';
  group.add(interiorDetailGroup, exteriorBaffle);

  // 7. Sacred Chiaroscuro Lighting (Pass 5):
  //    Warm 2400K suspended bronze sanctuary lamp + luminous diffused window bounce (keeping cenotaphs honed ivory, NEVER charcoal!)
  //    + crisp shadow-casting jali sunbeam projecting geometric star-lattice shadows directly across white cenotaphs & floor!
  const sanctuaryLampLight = new THREE.PointLight('#ffaa58', 46, 18, 1.5);
  sanctuaryLampLight.position.set(-0.4, lampY - 0.55, 0.2);
  interiorDetailGroup.add(sanctuaryLampLight);

  const skyFillLight = new THREE.PointLight('#b8d4f4', 22, 28, 1.35);
  skyFillLight.position.set(4.5, floorY + 6.5, 5.2);
  interiorDetailGroup.add(skyFillLight);

  const jaliSunSpot = new THREE.SpotLight('#ffdfb8', 112, 32, Math.PI * 0.27, 0.34, 1.2);
  jaliSunSpot.position.set(10.6, floorY + 5.6, 2.0);
  jaliSunSpot.target.position.set(-1.1, floorY + 0.5, -0.2);
  jaliSunSpot.castShadow = true;
  jaliSunSpot.shadow.mapSize.set(2048, 2048);
  jaliSunSpot.shadow.camera.near = 2.0;
  jaliSunSpot.shadow.camera.far = 26.0;
  jaliSunSpot.shadow.bias = -0.00018;
  jaliSunSpot.shadow.normalBias = 0.012;
  interiorDetailGroup.add(jaliSunSpot);
  interiorDetailGroup.add(jaliSunSpot.target);

  // 8. Soft Floating Interior Dust Motes & Subtle Angled Sunbeam Light Shafts
  const moteCount = 160;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const r = Math.sqrt(Math.random()) * 9.5;
    const a = Math.random() * Math.PI * 2;
    motePos[i * 3] = Math.cos(a) * r;
    motePos[i * 3 + 1] = floorY + 0.6 + Math.random() * 14.5;
    motePos[i * 3 + 2] = Math.sin(a) * r;
    moteSeed[i] = Math.random() * 100;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 1));
  const dustMat = new THREE.ShaderMaterial({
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
        p.x += sin(uTime * 0.22 + aSeed) * 0.35;
        p.y += cos(uTime * 0.16 + aSeed * 1.4) * 0.28;
        p.z += sin(uTime * 0.19 + aSeed * 0.7) * 0.35;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vAlpha = smoothstep(1.2, 3.5, d) * smoothstep(26.0, 8.0, d);
        gl_PointSize = clamp(24.0 / max(d, 0.8), 1.5, 6.0);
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
        vec3 col = mix(mix(uSunColor, vec3(1.0, 0.82, 0.55), 0.4), vec3(1.0, 0.72, 0.38), uNightFactor);
        gl_FragColor = vec4(col, glow * vAlpha * 0.36);
      }
    `,
  });
  const dustMotes = new THREE.Points(dustGeo, dustMat);
  dustMotes.name = 'InteriorDustMotes';
  interiorDetailGroup.add(dustMotes);

  // Layered diagonal volumetric sunbeam shafts streaming through the tall pierced jali windows!
  const shaftGeo = new THREE.PlaneGeometry(5.2, 16.5);
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uSunColor: atmo.uSunColor,
      uNightFactor: atmo.uNightFactor,
      uTime: atmo.uTime,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        float edgeX = smoothstep(0.0, 0.28, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
        float edgeY = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
        // Fine striated sunbeam shafts mimicking light filtering through carved jali filigree!
        float rays = 0.52 + 0.48 * sin(vUv.x * 32.0 + uTime * 0.12) * cos(vUv.x * 13.0 - 0.5);
        float facing = pow(abs(dot(vNormalV, vViewDir)), 0.65);
        float alpha = edgeX * edgeY * rays * facing * 0.115 * (1.0 - uNightFactor * 0.85);
        gl_FragColor = vec4(mix(uSunColor, vec3(1.0, 0.88, 0.72), 0.35), alpha);
      }
    `,
  });
  const lightShafts = new THREE.Group();
  lightShafts.name = 'InteriorLightShafts';
  const shaftOffsets: [number, number, number, number][] = [
    [5.2, floorY + 6.4, -0.4, 0.0],
    [4.4, floorY + 7.2, 1.8, 0.22],
    [4.8, floorY + 5.8, -2.4, -0.22],
  ];
  for (const [sx, sy, sz, yawOff] of shaftOffsets) {
    const m = new THREE.Mesh(shaftGeo, shaftMat);
    m.position.set(sx, sy, sz);
    m.rotation.set(0.18, -0.35 + yawOff, 0.72);
    lightShafts.add(m);
  }
  interiorDetailGroup.add(lightShafts);

  // Portal visibility culling + smooth interior blend factor [0..1]
  // Swaps seamlessly between full Hasht-Bihisht sanctum (near/indoors) and 1-draw-call exteriorBaffle (outdoors/far)
  // so blue sky NEVER leaks through the open South pishtaq doorway from any angle!
  const updateVisibility = (
    cameraPos: THREE.Vector3,
    timeOfDay: number,
    elapsedSec: number,
    sunColor: THREE.Color
  ): number => {
    const distFromCenter = Math.hypot(cameraPos.x, cameraPos.z);
    const shouldRender = distFromCenter < 44.0 && cameraPos.y < 36.0;
    interiorDetailGroup.visible = shouldRender;
    exteriorBaffle.visible = !shouldRender;

    const inX = THREE.MathUtils.smoothstep(16.0 - Math.abs(cameraPos.x), 0.0, 3.5);
    const inZ = THREE.MathUtils.smoothstep(23.6 - Math.abs(cameraPos.z), 0.0, 5.5);
    const inY =
      THREE.MathUtils.smoothstep(cameraPos.y, WORLD.PLINTH_HEIGHT - 0.5, WORLD.PLINTH_HEIGHT + 1.2) *
      THREE.MathUtils.smoothstep(33.5, 29.5, cameraPos.y);
    const interiorBlend = inX * inZ * inY;

    const useIndoorSpotShadow = shouldRender && interiorBlend > 0.45;
    jaliSunSpot.visible = useIndoorSpotShadow;
    jaliSunSpot.castShadow = useIndoorSpotShadow;

    if (shouldRender) {
      const flicker = 1.0 + Math.sin(elapsedSec * 5.8) * 0.025 + Math.sin(elapsedSec * 11.4) * 0.015;
      const nightBoost = 1.0 + THREE.MathUtils.smoothstep(timeOfDay, 0.65, 0.95) * 0.85;
      sanctuaryLampLight.intensity = 46.0 * nightBoost * flicker;

      const dayStrength = 1.0 - THREE.MathUtils.smoothstep(timeOfDay, 0.72, 0.94);
      skyFillLight.intensity = 22.0 * (0.20 + 0.80 * dayStrength);

      // Shift sunlit jali beam & volumetric sunbeam shafts smoothly from East (dawn) to West (golden hour)
      const eastToWest = timeOfDay < 0.42 ? 1.0 : -1.0;
      const sunH = 5.4 + Math.sin(THREE.MathUtils.clamp(timeOfDay / 0.82, 0, 1) * Math.PI) * 2.6;
      jaliSunSpot.position.set(eastToWest * 10.6, floorY + sunH, 2.0);
      jaliSunSpot.target.position.set(-eastToWest * 1.1, floorY + 0.5, -0.2);
      jaliSunSpot.target.updateMatrixWorld();
      jaliSunSpot.color.copy(sunColor);
      jaliSunSpot.intensity = 112.0 * (0.20 + 0.80 * dayStrength);

      // Mirror volumetric sunbeam shaft orientation to match East (dawn) vs West (golden hour) sun direction
      lightShafts.scale.x = eastToWest;
    }

    return interiorBlend;
  };

  return {
    group,
    sanctuaryLampLight,
    skyFillLight,
    jaliSunSpot,
    dustMotes,
    lightShafts,
    updateVisibility,
    dispose: () => {
      group.traverse((obj: THREE.Object3D) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry.dispose();
        }
      });
      dustMat.dispose();
      shaftMat.dispose();
    },
  };
}
