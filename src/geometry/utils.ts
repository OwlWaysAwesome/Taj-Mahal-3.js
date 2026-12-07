import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Normalizes a BufferGeometry to non-indexed with position, normal, and uv
 * so heterogeneous procedural geometries merge cleanly into a single draw call.
 */
export function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const posAttr = geo.getAttribute('position');
  if (!geo.getAttribute('uv')) {
    const uvs = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      uvs[i * 2] = posAttr.getX(i) * 0.25;
      uvs[i * 2 + 1] = posAttr.getY(i) * 0.25;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  // Keep only position, normal, uv so attributes match identically across merged meshes
  for (const name of Object.keys(geo.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      geo.deleteAttribute(name);
    }
  }
  return geo;
}

export class GeoCollector {
  private buckets = new Map<string, THREE.BufferGeometry[]>();

  public add(bucket: string, geometry: THREE.BufferGeometry, matrix?: THREE.Matrix4): void {
    const norm = normalizeForMerge(geometry);
    if (matrix) {
      norm.applyMatrix4(matrix);
    }
    let arr = this.buckets.get(bucket);
    if (!arr) {
      arr = [];
      this.buckets.set(bucket, arr);
    }
    arr.push(norm);
  }

  public addBox(
    bucket: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rotY = 0,
    rotX = 0,
    rotZ = 0
  ): void {
    const geo = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ'));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    this.add(bucket, geo, m);
    geo.dispose();
  }

  public addCylinder(
    bucket: string,
    rTop: number,
    rBot: number,
    h: number,
    segs: number,
    x: number,
    y: number,
    z: number,
    rotY = 0
  ): void {
    const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs, 1, false);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    this.add(bucket, geo, m);
    geo.dispose();
  }

  public buildMeshes(
    materialMap: Record<string, THREE.Material>,
    castShadowBuckets: Set<string>,
    receiveShadowBuckets: Set<string>,
    namePrefix: string
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = namePrefix;
    for (const [key, geos] of this.buckets.entries()) {
      if (geos.length === 0) continue;
      const mat = materialMap[key];
      if (!mat) continue;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${namePrefix}_${key}`;
      mesh.castShadow = castShadowBuckets.has(key);
      mesh.receiveShadow = receiveShadowBuckets.has(key);
      group.add(mesh);
    }
    this.buckets.clear();
    return group;
  }
}

/**
 * Computes points along a four-centered pointed Mughal (Shahjahani) arch contour
 * centered horizontally at x = 0, rising from y = 0 to y = archH, width = archW.
 */
export function sampleMughalArchPoints(
  archW: number,
  archH: number,
  springRatio = 0.56,
  curveSteps = 10
): THREE.Vector2[] {
  const hw = archW * 0.5;
  const springY = archH * springRatio;
  const rise = archH - springY;

  // Authentic Shahjahani pointed four-centered arch using smooth cubic Bezier shoulders -> ogee apex
  const leftCurve = new THREE.CubicBezierCurve(
    new THREE.Vector2(-hw, springY),
    new THREE.Vector2(-hw * 0.94, springY + rise * 0.56),
    new THREE.Vector2(-hw * 0.36, springY + rise * 0.88),
    new THREE.Vector2(0, archH)
  );
  const rightCurve = new THREE.CubicBezierCurve(
    new THREE.Vector2(0, archH),
    new THREE.Vector2(hw * 0.36, springY + rise * 0.88),
    new THREE.Vector2(hw * 0.94, springY + rise * 0.56),
    new THREE.Vector2(hw, springY)
  );

  const pts: THREE.Vector2[] = [];
  pts.push(new THREE.Vector2(-hw, 0));
  const leftPts = leftCurve.getPoints(curveSteps);
  for (let i = 0; i < leftPts.length; i++) pts.push(leftPts[i]);
  const rightPts = rightCurve.getPoints(curveSteps);
  for (let i = 1; i < rightPts.length; i++) pts.push(rightPts[i]);
  pts.push(new THREE.Vector2(hw, 0));
  return pts;
}

/**
 * Extrudes a crisp wall panel [ -panelW/2, +panelW/2 ] x [ 0, panelH ]
 * with a pointed four-centered Mughal arch opening centered at x = 0.
 * Extrusion spans z in [ -depth, 0 ] so front face sits cleanly at z = 0.
 */
export function createMughalArchFacade(
  panelW: number,
  panelH: number,
  archW: number,
  archH: number,
  depth: number,
  springRatio = 0.56,
  curveSteps = 10
): THREE.BufferGeometry {
  const pw = panelW * 0.5;
  const archPts = sampleMughalArchPoints(archW, archH, springRatio, curveSteps);

  const shape = new THREE.Shape();
  shape.moveTo(-pw, 0);
  for (const p of archPts) {
    shape.lineTo(p.x, p.y);
  }
  shape.lineTo(pw, 0);
  shape.lineTo(pw, panelH);
  shape.lineTo(-pw, panelH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: curveSteps,
  });
  // Shift so front face is at z = 0 and recess extends into -Z
  geo.translate(0, 0, -depth);
  return geo;
}

/**
 * Builds a thin architectural spandrel plate above a pointed four-centered Mughal arch
 * with normalized UVs in [0, 1] x [0, 1] for crisp pietra dura floral spandrel mapping.
 */
export function createMughalSpandrelPlate(
  panelW: number,
  panelH: number,
  archW: number,
  archH: number,
  springRatio = 0.54,
  curveSteps = 12
): THREE.BufferGeometry {
  const pw = panelW * 0.5;
  const springY = archH * springRatio;
  const archPts = sampleMughalArchPoints(archW, archH, springRatio, curveSteps);
  // Keep only the arched upper curve above springY
  const upperArch = archPts.slice(1, archPts.length - 1);

  const shape = new THREE.Shape();
  shape.moveTo(-pw, springY);
  for (const p of upperArch) {
    shape.lineTo(p.x, p.y);
  }
  shape.lineTo(pw, springY);
  shape.lineTo(pw, panelH);
  shape.lineTo(-pw, panelH);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, curveSteps);
  const pos = geo.getAttribute('position');
  const uvs = new Float32Array(pos.count * 2);
  const spanH = Math.max(panelH - springY, 0.01);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uvs[i * 2] = (x + pw) / panelW;
    uvs[i * 2 + 1] = (y - springY) / spanH;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Creates a flat panel [w x h] with UVs scaled directly in real-world meters
 * for the analytical pierced marble Jali lattice shader.
 */
export function createMeterUvPlane(w: number, h: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(w, h, 1, 1);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Creates a UV-mapped vertical or horizontal decorative strip panel [w x h]
 * with clean [0..repeatU] x [0..repeatV] UVs for Thuluth calligraphy or dado relief.
 */
export function createOrnamentPanel(
  w: number,
  h: number,
  repeatU = 1,
  repeatV = 1,
  rotateUv90 = false
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(w, h, 1, 1);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (rotateUv90) {
      uv.setXY(i, v * repeatU, u * repeatV);
    } else {
      uv.setXY(i, u * repeatU, v * repeatV);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Creates a smooth pointed four-centered Mughal half-dome shell (Qalib-Kari / netted muqarnas vault)
 * fitting inside a pishtaq or iwan arch recess — zero spiky extruded fan blades!
 * UVs map cleanly across the curved vault for POM muqarnas diamond-and-star coffer pockets.
 */
export function createQalibKariHalfDomeVault(
  archW: number,
  archH: number,
  depth: number,
  springRatio = 0.54
): THREE.BufferGeometry[] {
  const geos: THREE.BufferGeometry[] = [];
  const hw = archW * 0.5;
  const springY = archH * springRatio;
  const rise = archH - springY;

  const zRings = 12;
  const uSteps = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let zi = 0; zi <= zRings; zi++) {
    const tz = zi / zRings; // 0 = front arch opening, 1 = back wall
    const z = -tz * depth;
    const scaleX = Math.sqrt(Math.max(1.0 - tz * tz * 0.90, 0.04));
    const scaleY = Math.sqrt(Math.max(1.0 - tz * tz * 0.85, 0.06));
    const curW = archW * scaleX;
    const curH = springY + rise * scaleY;
    const ringPts = sampleMughalArchPoints(curW, curH, springY / Math.max(curH, 0.01), uSteps / 2);

    const archCurvePts = ringPts.slice(1, ringPts.length - 1);
    for (let ui = 0; ui < archCurvePts.length; ui++) {
      const p = archCurvePts[ui];
      const uNorm = ui / (archCurvePts.length - 1);
      positions.push(p.x, p.y, z);
      uvs.push(uNorm * 2.2, tz * 1.4);
    }
  }

  const stride = uSteps + 1;
  for (let zi = 0; zi < zRings; zi++) {
    for (let ui = 0; ui < stride - 1; ui++) {
      const a = zi * stride + ui;
      const b = (zi + 1) * stride + ui;
      const c = (zi + 1) * stride + (ui + 1);
      const d = zi * stride + (ui + 1);
      // Inward-facing normals (downward -Y and forward +Z)
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const vaultGeo = new THREE.BufferGeometry();
  vaultGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  vaultGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  vaultGeo.setIndex(indices);
  vaultGeo.computeVertexNormals();
  geos.push(vaultGeo);

  // Side jamb walls lining the lower vertical recess below springY
  const jambLeft = new THREE.BoxGeometry(0.45, springY, depth);
  jambLeft.translate(-hw - 0.18, springY * 0.5, -depth * 0.5);
  geos.push(jambLeft);

  const jambRight = new THREE.BoxGeometry(0.45, springY, depth);
  jambRight.translate(hw + 0.18, springY * 0.5, -depth * 0.5);
  geos.push(jambRight);

  return geos;
}

/**
 * Exact Monumental Outer Double-Shell Shahjahani Amrud (Guava) Dome LatheGeometry
 * with analytical seam-welded normals and true concave ogee apex inflection!
 * Reference outer dimensions: drumRadius = 11.25m (22.5m dia), max belly = 12.90m (25.8m wide), height = 22.0m!
 */
const AMRUD_CTRL_MAIN: [number, number][] = [
  [11.25, 0.0],
  [11.15, 0.9],
  [12.25, 3.8],
  [12.90, 7.6],
  [12.35, 11.8],
  [10.55, 15.4],
  [7.45, 18.0],
  [4.10, 19.8],
  [2.05, 20.9],
  [0.85, 21.7],
  [0.0, 22.0],
];

export function createAmrudDome(
  drumRadius: number,
  domeHeight: number,
  radialSegments = 96,
  profileSamples = 56
): THREE.BufferGeometry {
  const rScale = drumRadius / 11.25;
  const hScale = domeHeight / 22.0;

  const ctrlPts = AMRUD_CTRL_MAIN.map(([r, y]) => new THREE.Vector2(r * rScale, y * hScale));
  const spline = new THREE.SplineCurve(ctrlPts);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Sample spline positions + analytical outward tangent normals (dy, -dr) -> welded identically at phi=0 and phi=2*PI!
  const rings: { r: number; y: number; nr: number; ny: number }[] = [];
  for (let vi = 0; vi <= profileSamples; vi++) {
    const t = vi / profileSamples;
    const p = spline.getPoint(t);
    const tang = spline.getTangent(t);
    // Outward 2D normal in (r, y) plane perpendicular to upward tangent (dr, dy): (dy, -dr)
    let nr = tang.y;
    let ny = -tang.x;
    if (vi === profileSamples) {
      nr = 0;
      ny = 1;
    } else {
      const len = Math.hypot(nr, ny) || 1;
      nr /= len;
      ny /= len;
    }
    rings.push({ r: Math.max(p.x, 0.0), y: p.y, nr, ny });
  }

  for (let si = 0; si <= radialSegments; si++) {
    // Exact identical sin/cos at si === 0 and si === radialSegments -> seamless welded normals!
    const u = si / radialSegments;
    const phi = si === radialSegments ? 0 : u * Math.PI * 2;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let vi = 0; vi <= profileSamples; vi++) {
      const ring = rings[vi];
      positions.push(sinP * ring.r, ring.y, cosP * ring.r);
      normals.push(sinP * ring.nr, ring.ny, cosP * ring.nr);
      uvs.push(u, vi / profileSamples);
    }
  }

  const stride = profileSamples + 1;
  for (let si = 0; si < radialSegments; si++) {
    for (let vi = 0; vi < profileSamples; vi++) {
      const a = si * stride + vi;
      const b = (si + 1) * stride + vi;
      const c = (si + 1) * stride + (vi + 1);
      const d = si * stride + (vi + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Keeps backwards compatibility with smaller cupola domes by routing them through the welded-normal amrud profile!
 */
export function createBulbousOnionDome(
  baseRadius: number,
  _maxRadius: number,
  domeH: number,
  radialSegments = 32
): THREE.BufferGeometry {
  return createAmrudDome(baseRadius, domeH, radialSegments, 24);
}

/**
 * Visible Carved Inverted Lotus Collar (Padmakosha) wrapping 32 crisp overlapping raised marble lotus petals
 * hugging the concave upper Amrud dome cone (y_local = 19.2m to 21.8m scaled) + a sculpted beaded horizontal
 * molding ring at the base of the petals (matching Reference Photo image_758d75.jpg!).
 */
export function createFlushLotusCollar(
  drumRadius: number,
  domeHeight: number,
  petals = 32
): THREE.BufferGeometry {
  const rScale = drumRadius / 11.25;
  const hScale = domeHeight / 22.0;
  const ctrlPts = AMRUD_CTRL_MAIN.map(([r, y]) => new THREE.Vector2(r * rScale, y * hScale));
  const spline = new THREE.SplineCurve(ctrlPts);

  // Locate exact spline t range corresponding to y_local = 19.0m .. 21.85m (scaled)
  const yStart = 19.05 * hScale;
  const yEnd = 21.85 * hScale;
  const sampleAtY = (targetY: number): THREE.Vector2 => {
    let lo = 0.5;
    let hi = 1.0;
    for (let iter = 0; iter < 16; iter++) {
      const mid = (lo + hi) * 0.5;
      if (spline.getPoint(mid).y < targetY) lo = mid;
      else hi = mid;
    }
    return spline.getPoint((lo + hi) * 0.5);
  };

  const segs = petals * 4;
  const rings = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    const curY = THREE.MathUtils.lerp(yStart, yEnd, v);
    const pt = sampleAtY(curY);

    // 1. Crisp sculpted beaded horizontal collar ring at the base of the petals (v in [0.0..0.18])
    const beadRing = Math.exp(-Math.pow((v - 0.085) / 0.055, 2.0)) * 0.36;
    // 2. Sculpted overlapping raised inverted lotus petals rising along the concave cone (v in [0.12..0.96])
    const petalEnv = Math.sin(THREE.MathUtils.clamp((v - 0.10) / 0.88, 0, 1) * Math.PI);
    const upperTierEnv = Math.sin(THREE.MathUtils.clamp((v - 0.42) / 0.56, 0, 1) * Math.PI);

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const theta = s === segs ? 0 : u * Math.PI * 2;
      // Primary crisp fluted lotus petals + staggered upper inner petal tier
      const lobe1 = Math.pow(0.5 + 0.5 * Math.cos(theta * petals), 1.55);
      const lobe2 = Math.pow(0.5 + 0.5 * Math.cos(theta * petals + Math.PI), 1.65);
      const beadLobe = 0.65 + 0.35 * Math.cos(theta * petals * 2);

      const relief =
        (0.08 +
          beadRing * beadLobe +
          (0.36 * lobe1 * petalEnv + 0.20 * lobe2 * upperTierEnv)) *
        rScale;
      const rad = Math.max(pt.x + relief, 0.04);
      positions.push(Math.sin(theta) * rad, pt.y + 0.06 * hScale, Math.cos(theta) * rad);
      uvs.push(u * 8, v);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = (r + 1) * stride + s;
      const c = (r + 1) * stride + (s + 1);
      const d = r * stride + (s + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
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
 * Legacy alias routing inverted lotus collar to the flush dome-hugging padmakosha.
 */
export function createInvertedLotusCollar(
  bottomRadius: number,
  _topRadius: number,
  height: number,
  petals = 24
): THREE.BufferGeometry {
  return createFlushLotusCollar(bottomRadius * 3.4, height * 7.2, petals);
}

/**
 * Creates a cusped (multifoil scalloped) Shahjahani Mughal arch panel for chhatri pavilions (Photo 1!).
 */
export function createCuspedChhatriArch(
  panelW: number,
  panelH: number,
  archW: number,
  archH: number,
  depth: number
): THREE.BufferGeometry {
  const pw = panelW * 0.5;
  const hw = archW * 0.5;
  const springY = archH * 0.28;
  const rise = archH - springY;

  const shape = new THREE.Shape();
  shape.moveTo(-pw, 0);
  shape.lineTo(-hw, 0);
  shape.lineTo(-hw, springY);
  // 5-cusp multifoil Mughal arch curve rising to pointed apex (matching Photo 1 chhatri arches!)
  const cusps = 3;
  for (let i = 0; i < cusps; i++) {
    const t0 = i / cusps;
    const t1 = (i + 1) / cusps;
    const x0 = THREE.MathUtils.lerp(-hw, 0, t0);
    const y0 = springY + Math.pow(t0, 0.72) * rise;
    const x1 = THREE.MathUtils.lerp(-hw, 0, t1);
    const y1 = springY + Math.pow(t1, 0.72) * rise;
    const mx = (x0 + x1) * 0.5 - hw * 0.08;
    const my = (y0 + y1) * 0.5 + rise * 0.06;
    shape.quadraticCurveTo(mx, my, x1, y1);
  }
  for (let i = cusps - 1; i >= 0; i--) {
    const t0 = (i + 1) / cusps;
    const t1 = i / cusps;
    const x0 = THREE.MathUtils.lerp(hw, 0, t0);
    const y0 = springY + Math.pow(t0, 0.72) * rise;
    const x1 = THREE.MathUtils.lerp(hw, 0, t1);
    const y1 = springY + Math.pow(t1, 0.72) * rise;
    const mx = (x0 + x1) * 0.5 + hw * 0.08;
    const my = (y0 + y1) * 0.5 + rise * 0.06;
    shape.quadraticCurveTo(mx, my, x1, y1);
  }
  shape.lineTo(hw, 0);
  shape.lineTo(pw, 0);
  shape.lineTo(pw, panelH);
  shape.lineTo(-pw, panelH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  geo.translate(0, 0, -depth);
  return geo;
}

/**
 * Gilded brass Mughal kalasha finial: graduated stacked spheres + spire + crescent moon top.
 * Base sits at y = 0, total height = height.
 */
export function createKalashaFinial(height: number, scale = 1.0): THREE.BufferGeometry[] {
  const geos: THREE.BufferGeometry[] = [];
  const s = scale;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.55 * s, 0.0),
    new THREE.Vector2(0.42 * s, height * 0.06),
    new THREE.Vector2(0.24 * s, height * 0.11),
    // Lower large kumbha sphere
    new THREE.Vector2(0.72 * s, height * 0.20),
    new THREE.Vector2(0.86 * s, height * 0.27),
    new THREE.Vector2(0.70 * s, height * 0.34),
    new THREE.Vector2(0.20 * s, height * 0.39),
    // Middle sphere
    new THREE.Vector2(0.56 * s, height * 0.47),
    new THREE.Vector2(0.62 * s, height * 0.52),
    new THREE.Vector2(0.48 * s, height * 0.57),
    new THREE.Vector2(0.16 * s, height * 0.62),
    // Upper small sphere
    new THREE.Vector2(0.38 * s, height * 0.69),
    new THREE.Vector2(0.40 * s, height * 0.73),
    new THREE.Vector2(0.14 * s, height * 0.78),
    // Tapered spire to apex
    new THREE.Vector2(0.10 * s, height * 0.88),
    new THREE.Vector2(0.03 * s, height * 1.0),
  ];

  const lathe = new THREE.LatheGeometry(pts, 20);
  lathe.computeVertexNormals();
  geos.push(lathe);

  // Authentic upward-curving Mughal crescent moon (hilal) piercing the upper spire
  const crescentR = 0.56 * s;
  const crescent = new THREE.TorusGeometry(crescentR, 0.065 * s, 8, 18, Math.PI * 1.15);
  crescent.rotateZ(Math.PI * 0.925);
  crescent.translate(0, height * 0.89, 0);
  geos.push(crescent);

  return geos;
}

/**
 * Helper to create a matrix composed of position + Y rotation + optional tilt.
 */
export function makeTransform(
  x: number,
  y: number,
  z: number,
  rotY = 0,
  rotX = 0,
  rotZ = 0
): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ'));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  return m;
}
