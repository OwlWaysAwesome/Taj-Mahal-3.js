import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAG_MARBLE = 0;
export const TAG_PIETRA_DURA = 1;
export const TAG_CALLIGRAPHY = 2;
export const TAG_CHEVRON = 3;
export const TAG_JALI = 4;
export const TAG_PARAPET_FRIEZE = 5;
export const TAG_COURTYARD_SLAB = 6;
export const TAG_DARK_BAND = 7;
export const TAG_VAULT_RIB = 8;
export const TAG_DADO_RELIEF = 9;
export const TAG_INTERIOR_STAR_FLOOR = 10;

export const TAG_SANDSTONE = 0;
export const TAG_GATE_MARBLE = 1;
export const TAG_GATE_VAULT = 2;
export const TAG_WALKWAY_PAVER = 3;

/**
 * Evaluates a point on the right half (x >= 0) of an authentic four-centered
 * Shahjahani pointed Mughal ogee arch.
 * u = 0 -> right springline (halfW, springY)
 * u = 1 -> pointed apex (0, apexY)
 */
export function sampleMughalArchRight(
  u: number,
  halfW: number,
  springY: number,
  apexY: number,
): [number, number] {
  const t = Math.max(0, Math.min(1, u));
  const rise = apexY - springY;
  // Four-centered cubic Bezier approximation of classic Shahjahani arch:
  // Steep vertical tangent at springline, full sweeping shoulder, subtle reverse-ogee lip into pointed apex
  const p0x = halfW;
  const p0y = springY;
  const p1x = halfW;
  const p1y = springY + rise * 0.54;
  const p2x = halfW * 0.44;
  const p2y = springY + rise * 0.84;
  const p3x = 0.0;
  const p3y = apexY;

  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const x = mt2 * mt * p0x + 3 * mt2 * t * p1x + 3 * mt * t2 * p2x + t2 * t * p3x;
  const y = mt2 * mt * p0y + 3 * mt2 * t * p1y + 3 * mt * t2 * p2y + t2 * t * p3y;
  return [x, y];
}

/**
 * Normalizes any BufferGeometry to non-indexed with position, normal, uv, and aTag
 * so mergeGeometries succeeds cleanly with zero attribute mismatches.
 */
export function prepareGeometry(
  raw: THREE.BufferGeometry,
  tag: number,
  matrix?: THREE.Matrix4,
): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (matrix) {
    g.applyMatrix4(matrix);
  }
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const pos = g.getAttribute('position');
  const count = pos.count;
  if (!g.getAttribute('uv')) {
    const uvs = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      uvs[i * 2] = pos.getX(i) * 0.25;
      uvs[i * 2 + 1] = pos.getY(i) * 0.25;
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  }
  const tags = new Float32Array(count);
  tags.fill(tag);
  g.setAttribute('aTag', new THREE.Float32BufferAttribute(tags, 1));

  // Strip stray attributes like color/tangent/uv1 so all parts share identical attribute schema
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'aTag') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

/**
 * Accumulates modular procedural architectural pieces into one tightly batched BufferGeometry.
 */
export class GeometryCollector {
  private parts: THREE.BufferGeometry[] = [];

  add(raw: THREE.BufferGeometry, tag = 0, matrix?: THREE.Matrix4, disposeRaw = true): this {
    this.parts.push(prepareGeometry(raw, tag, matrix));
    if (disposeRaw) raw.dispose();
    return this;
  }

  /**
   * Adds an already-prepared BufferGeometry (from another GeometryCollector) while
   * preserving its per-vertex aTag values!
   */
  addPreservingTags(
    prepared: THREE.BufferGeometry,
    matrix?: THREE.Matrix4,
    disposeSource = true,
  ): this {
    const g = prepared.index ? prepared.toNonIndexed() : prepared.clone();
    if (matrix) {
      g.applyMatrix4(matrix);
    }
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    this.parts.push(g);
    if (disposeSource) prepared.dispose();
    return this;
  }

  addBox(
    w: number,
    h: number,
    d: number,
    cx: number,
    cy: number,
    cz: number,
    tag = 0,
    rotY = 0,
  ): this {
    const geo = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4();
    if (rotY !== 0) {
      m.makeRotationY(rotY);
      m.setPosition(cx, cy, cz);
    } else {
      m.makeTranslation(cx, cy, cz);
    }
    return this.add(geo, tag, m, true);
  }

  addCylinder(
    rTop: number,
    rBot: number,
    h: number,
    segs: number,
    cx: number,
    cy: number,
    cz: number,
    tag = 0,
    rotY = 0,
  ): this {
    const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs, 1, false);
    const m = new THREE.Matrix4();
    if (rotY !== 0) {
      m.makeRotationY(rotY);
      m.setPosition(cx, cy, cz);
    } else {
      m.makeTranslation(cx, cy, cz);
    }
    return this.add(geo, tag, m, true);
  }

  /**
   * Mirrors/copies all parts currently inside a source collector around the Y axis
   * for exact 4-axis Shahjahani qarina symmetry.
   */
  addFourFoldSymmetry(source: GeometryCollector): this {
    const base = source.build(false);
    if (!base) return this;
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Matrix4().makeRotationY((i * Math.PI) / 2);
      const clone = base.clone();
      clone.applyMatrix4(m);
      this.parts.push(clone);
    }
    base.dispose();
    return this;
  }

  /**
   * Builds the merged static BufferGeometry and cleans up intermediates.
   */
  build(disposeParts = true): THREE.BufferGeometry {
    if (this.parts.length === 0) {
      const fallback = new THREE.BoxGeometry(0.01, 0.01, 0.01);
      return prepareGeometry(fallback, 0);
    }
    const merged = mergeGeometries(this.parts, false);
    if (!merged) {
      throw new Error('GeometryCollector: mergeGeometries returned null');
    }
    if (disposeParts) {
      for (const p of this.parts) p.dispose();
      this.parts.length = 0;
    }
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }
}

/**
 * Builds an extruded rectangular facade frame pierced by a four-centered pointed Mughal arch.
 * Local space: centered in X [-width/2, +width/2], bottom at y = 0, top at y = height,
 * front face at z = +depth/2, back face at z = -depth/2.
 * UV normalized to [0..1] across the facade for clean Pietra Dura spandrel patterns.
 */
export function createMughalArchSpandrelGeometry(
  width: number,
  height: number,
  archWidth: number,
  springY: number,
  apexY: number,
  depth: number,
  archSteps = 16,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const ahw = Math.min(archWidth * 0.5, hw - 0.12);

  const shape = new THREE.Shape();
  // Start bottom-left, trace outer rectangle clockwise to bottom-right, then up arch opening!
  shape.moveTo(-hw, 0);
  shape.lineTo(-hw, height);
  shape.lineTo(hw, height);
  shape.lineTo(hw, 0);
  shape.lineTo(ahw, 0);
  shape.lineTo(ahw, springY);

  // Right curve from springline up to apex
  for (let i = 1; i <= archSteps; i++) {
    const [x, y] = sampleMughalArchRight(i / archSteps, ahw, springY, apexY);
    shape.lineTo(x, y);
  }
  // Left curve from apex down to left springline
  for (let i = archSteps - 1; i >= 0; i--) {
    const [x, y] = sampleMughalArchRight(i / archSteps, ahw, springY, apexY);
    shape.lineTo(-x, y);
  }
  shape.lineTo(-ahw, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
  });
  // Center extrusion in Z so front is at +depth/2 and back is at -depth/2
  geo.translate(0, 0, -depth * 0.5);

  // Normalize UVs cleanly across the FRONT/BACK facade rectangle [0..1] for Pietra Dura floral alignment,
  // and mark extruded inner arch thickness walls (|nz| < 0.7) with negative sentinel UVs (-1, -1)
  // so Pietra Dura florals never smear across the extruded depth thickness!
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (geo.index) geo.dispose();
  nonIndexed.computeVertexNormals();
  const pos = nonIndexed.getAttribute('position');
  const norm = nonIndexed.getAttribute('normal');
  const uv = nonIndexed.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(norm.getZ(i)) < 0.7) {
      uv.setXY(i, -1.0, -1.0);
    } else {
      const x = pos.getX(i);
      const y = pos.getY(i);
      uv.setXY(i, (x + hw) / Math.max(width, 0.001), y / Math.max(height, 0.001));
    }
  }
  uv.needsUpdate = true;
  return nonIndexed;
}

/**
 * Builds a recessed 3D pointed Mughal half-dome ribbed vault (semidome soffit)
 * spanning from front arch opening (z = 0) smoothly back to the recessed back wall (z = -recessDepth).
 */
export function createRibbedHalfDomeVaultGeometry(
  archWidth: number,
  springY: number,
  apexY: number,
  recessDepth: number,
  radialSteps = 18,
  depthRings = 8,
): THREE.BufferGeometry {
  const ahw = archWidth * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Ring r = 0 is the front pointed arch mouth at z = 0;
  // Ring r = depthRings converges cleanly to the rear back-wall apex at z = -recessDepth
  const ringPts = radialSteps * 2 + 1;

  for (let r = 0; r <= depthRings; r++) {
    const vFrac = r / depthRings; // 0 = front arch mouth, 1 = deep rear vault crown
    // Smooth elliptical semi-dome depth curve
    const theta = vFrac * Math.PI * 0.5;
    const zPos = -Math.sin(theta) * recessDepth;
    const widthScale = Math.cos(theta);
    // Arch height rises slightly less near back to meet the recessed rear arch cleanly
    const ringApexY = springY + (apexY - springY) * Math.max(0.28, Math.pow(Math.cos(theta * 0.82), 0.7));

    for (let s = 0; s < ringPts; s++) {
      const uFrac = s / (ringPts - 1); // 0 = left spring, 0.5 = apex, 1 = right spring
      const side = uFrac <= 0.5 ? -1 : 1;
      const archU = side < 0 ? uFrac * 2.0 : (1.0 - uFrac) * 2.0;
      const [rx, ry] = sampleMughalArchRight(archU, ahw * Math.max(widthScale, 0.04), springY, ringApexY);

      // Subtle architectural facet rib indentation along net-vault ribs
      const ribWave = Math.sin(uFrac * Math.PI * 12.0) * 0.045 * Math.sin(vFrac * Math.PI);
      const px = rx * side;
      const py = ry + ribWave;

      positions.push(px, py, zPos);
      uvs.push(uFrac, 1.0 - vFrac);
    }
  }

  for (let r = 0; r < depthRings; r++) {
    for (let s = 0; s < ringPts - 1; s++) {
      const a = r * ringPts + s;
      const b = a + 1;
      const c = (r + 1) * ringPts + s;
      const d = c + 1;
      // Winding facing inward/downward/forward into the arch alcove toward viewer (+Z, -Y)
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a molded cable/rope trim tracing the extrados of a pointed Mughal arch.
 */
export function createArchMoldingGeometry(
  archWidth: number,
  springY: number,
  apexY: number,
  tubeRadius: number,
  steps = 22,
): THREE.BufferGeometry {
  const ahw = archWidth * 0.5;
  const pts: THREE.Vector3[] = [];
  pts.push(new THREE.Vector3(-ahw, 0, 0));
  for (let i = 0; i <= steps; i++) {
    const [x, y] = sampleMughalArchRight(i / steps, ahw, springY, apexY);
    pts.push(new THREE.Vector3(-x, y, 0));
  }
  for (let i = steps - 1; i >= 0; i--) {
    const [x, y] = sampleMughalArchRight(i / steps, ahw, springY, apexY);
    pts.push(new THREE.Vector3(x, y, 0));
  }
  pts.push(new THREE.Vector3(ahw, 0, 0));

  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.15);
  return new THREE.TubeGeometry(curve, steps * 2 + 4, tubeRadius, 6, false);
}

/**
 * True Shahjahani pinched-neck bulbous double-dome LatheGeometry profile.
 * Base rests at local y = 0, top meets lotus collar at local y = domeHeight.
 */
export function createBulbousDomeGeometry(
  baseRadius: number,
  maxRadius: number,
  domeHeight: number,
  radialSegments = 48,
): THREE.BufferGeometry {
  // Normalized profile control samples matching measured Agra Taj Mahal onion dome curvature:
  // Slight inward neck pinch right above the drum -> generous bulbous belly -> graceful ogee point
  const profile: Array<[number, number]> = [
    [0.0, baseRadius * 0.99],
    [0.035, baseRadius * 0.965], // authentic pinched neck!
    [0.09, baseRadius * 0.99],
    [0.18, maxRadius * 0.945],
    [0.29, maxRadius * 0.992],
    [0.39, maxRadius * 1.0], // widest belly around 38-40% dome height
    [0.50, maxRadius * 0.965],
    [0.61, maxRadius * 0.88],
    [0.72, maxRadius * 0.735],
    [0.82, maxRadius * 0.535],
    [0.90, maxRadius * 0.315],
    [0.955, maxRadius * 0.155],
    [0.985, maxRadius * 0.075],
    [1.0, maxRadius * 0.04],
  ];

  const splinePts = profile.map(([h, r]) => new THREE.Vector2(r, h * domeHeight));
  const curve = new THREE.SplineCurve(splinePts);
  const sampled = curve.getPoints(36);
  const geo = new THREE.LatheGeometry(sampled, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted inverted lotus petal collar (padmakosha) crowning the apex of Mughal domes.
 */
export function createLotusCollarGeometry(
  baseRadius: number,
  height: number,
  petals = 24,
): THREE.BufferGeometry {
  const rings = 10;
  const cols = petals * 3;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    const y = v * height;
    // Taper from dome shoulder radius cleanly to finial base
    const baseR = THREE.MathUtils.lerp(baseRadius, baseRadius * 0.16, Math.pow(v, 0.78));
    const fluteAmp = Math.sin(v * Math.PI) * baseRadius * 0.095;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const theta = u * Math.PI * 2;
      const petalRidge = Math.abs(Math.sin(theta * petals * 0.5));
      const rad = baseR + fluteAmp * Math.pow(petalRidge, 1.5);
      positions.push(Math.cos(theta) * rad, y, Math.sin(theta) * rad);
      uvs.push(u * 4, v);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = (r + 1) * (cols + 1) + c;
      const e = d + 1;
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Gilded brass Mughal Kalasha finial: stepped lotus collar, stacked kumbha spheres,
 * tapered spire, and upturned crescent moon (hilal). Local base at y = 0, total height = scale.
 */
export function createKalashaFinialGeometry(totalHeight: number, includeCrescent = true): THREE.BufferGeometry {
  const h = totalHeight;
  const profile: Array<[number, number]> = [
    [0.0, 0.11],
    [0.05, 0.14],
    [0.10, 0.06],
    [0.14, 0.095],
    [0.21, 0.125], // lower large kumbha orb
    [0.28, 0.095],
    [0.32, 0.042],
    [0.37, 0.088], // middle orb
    [0.44, 0.102],
    [0.50, 0.062],
    [0.54, 0.032],
    [0.60, 0.070], // upper orb
    [0.67, 0.042],
    [0.72, 0.022],
    [0.78, 0.045], // top amala bud
    [0.84, 0.016],
    [0.94, 0.010],
    [1.0, 0.002],
  ];

  const collector = new GeometryCollector();
  const lathePts = profile.map(([yFrac, rFrac]) => new THREE.Vector2(rFrac * h, yFrac * h));
  collector.add(new THREE.LatheGeometry(lathePts, 18), 0);

  if (includeCrescent) {
    // Upturned Mughal crescent (hilal) enclosing the upper spire around y = 0.82 * h
    const cRadius = h * 0.088;
    const cY = h * 0.86;
    const cPts: THREE.Vector3[] = [];
    const segs = 14;
    for (let i = 0; i <= segs; i++) {
      const a = THREE.MathUtils.lerp(-Math.PI * 0.72, Math.PI * 0.72, i / segs);
      cPts.push(new THREE.Vector3(Math.sin(a) * cRadius, cY - Math.cos(a) * cRadius * 0.85, 0));
    }
    const cCurve = new THREE.CatmullRomCurve3(cPts);
    const crescent = new THREE.TubeGeometry(cCurve, 16, h * 0.011, 6, false);
    collector.add(crescent, 0);
  }

  return collector.build();
}
