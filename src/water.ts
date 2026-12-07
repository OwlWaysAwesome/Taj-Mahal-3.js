import * as THREE from 'three';
import { AtmosphereUniforms } from './atmosphere';
import { WORLD } from './config';

const WATER_VERT = /* glsl */ `
  uniform mat4 uTextureMatrix;
  varying vec4 vReflectUv;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vReflectUv = uTextureMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D uReflectMap;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyZenith;
  uniform vec3 uMistColor;
  uniform float uMistDensity;
  uniform float uMistHeightFalloff;
  uniform float uNightFactor;

  varying vec4 vReflectUv;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.53);
    return fract(p.x * p.y);
  }

  float vNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float waveHeight(vec2 p, float t) {
    // Gentle Agra capillary breeze ripples (calm enough for crisp marble reflection!)
    float w1 = vNoise(p * 1.15 + vec2(t * 0.22, t * 0.14));
    float w2 = vNoise(p * 2.65 - vec2(t * 0.18, -t * 0.27));
    float w3 = vNoise(p * 5.8 + vec2(-t * 0.35, t * 0.24));
    // Concentric fountain droplet landing micro-ripples around centerline nozzles (spaced 5.2m) & lotus tank jets
    float zMod = mod(p.y - 54.5 + 2.6, 5.2) - 2.6;
    float nozzleDist = length(vec2(p.x, zMod));
    // Droplets land in a ring at r ~ 0.45m around each carved marble nozzle!
    float splashRing = abs(nozzleDist - 0.45);
    float ring1 = sin(splashRing * 22.0 - t * 6.5) * exp(-splashRing * 2.2) * 0.34;
    float ring2 = sin(nozzleDist * 13.0 - t * 4.4) * exp(-nozzleDist * 0.85) * 0.22;
    return w1 * 0.48 + w2 * 0.32 + w3 * 0.20 + ring1 + ring2;
  }

  void main() {
    vec2 wpXZ = vWorldPos.xz;
    float eps = 0.06;
    float hC = waveHeight(wpXZ, uTime);
    float hX = waveHeight(wpXZ + vec2(eps, 0.0), uTime);
    float hZ = waveHeight(wpXZ + vec2(0.0, eps), uTime);

    // Subtle capillary ripple normal (gentle so mirror reflection stays legible & majestic)
    vec3 N = normalize(vec3((hC - hX) * 0.52, 1.0, (hC - hZ) * 0.52));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Projective planar reflection UV with ripple normal distortion
    vec2 projUv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
    vec2 distort = N.xz * vec2(0.026, 0.038);
    vec2 sampleUv = clamp(projUv + distort, vec2(0.002), vec2(0.998));
    vec3 reflColor = texture2D(uReflectMap, sampleUv).rgb;

    // Shallow turquoise-teal Agra reflecting pool absorption tint
    float distEdgeChannel = max(${WORLD.POOL_HALF_W.toFixed(2)} - abs(vWorldPos.x), 0.0);
    float inTankZ = step(${(WORLD.TANK_CENTER_Z - WORLD.TANK_WATER_HALF).toFixed(2)}, vWorldPos.z) *
                    step(vWorldPos.z, ${(WORLD.TANK_CENTER_Z + WORLD.TANK_WATER_HALF).toFixed(2)});
    float distEdgeTank = min(
      max(${WORLD.TANK_WATER_HALF.toFixed(2)} - abs(vWorldPos.x), 0.0),
      max(${WORLD.TANK_WATER_HALF.toFixed(2)} - abs(vWorldPos.z - ${WORLD.TANK_CENTER_Z.toFixed(2)}), 0.0)
    );
    float edgeDist = mix(distEdgeChannel, distEdgeTank, inTankZ);
    float depthFactor = smoothstep(0.0, 1.6, edgeDist);

    // Deep slate-emerald vertical water absorption contrasted with high-clarity Fresnel mirror reflection!
    vec3 shallowTint = mix(vec3(0.024, 0.072, 0.076), vec3(0.008, 0.022, 0.036), uNightFactor);
    vec3 deepTint = mix(vec3(0.010, 0.034, 0.044), vec3(0.005, 0.014, 0.028), uNightFactor);
    vec3 waterBody = mix(shallowTint, deepTint, depthFactor);
    waterBody += vec3(0.012, 0.034, 0.036) * (0.25 + 0.75 * max(L.y, 0.0)) * (1.0 - uNightFactor);

    // Physical Schlick Fresnel: dark rich slate-emerald looking steeply down, luminous mirror reflection at grazing angles!
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.038 + (1.0 - 0.038) * pow(1.0 - NdotV, 4.1);
    float reflBlend = clamp(mix(0.24, 0.97, fresnel), 0.22, 0.97);

    vec3 col = mix(waterBody, reflColor, reflBlend);

    // Shimmering white-gold foam ring where fountain droplet arcs land around each centerline nozzle!
    float fzMod = mod(vWorldPos.z - 54.5 + 2.6, 5.2) - 2.6;
    float fDist = length(vec2(vWorldPos.x, fzMod));
    float foamBand = exp(-abs(fDist - 0.45) * 14.0) * (0.55 + 0.45 * sin(fDist * 26.0 - uTime * 7.2));
    float foamMask = foamBand * step(52.0, vWorldPos.z) * step(vWorldPos.z, 154.0);
    col = mix(col, mix(vec3(0.75, 0.80, 0.82) * (0.55 + 0.55 * uSunColor), vec3(0.24, 0.30, 0.42), uNightFactor), foamMask * 0.42);

    // Crisp sun/moon capillary specular sparkle glints + subtle golden breeze shimmer (feeding selective HDR bloom!)
    vec3 H = normalize(L + V);
    float specBroad = pow(max(dot(N, H), 0.0), 120.0) * 0.65;
    float specSharp = pow(max(dot(N, H), 0.0), 640.0) * 3.1;
    col += uSunColor * (specBroad + specSharp) * smoothstep(-0.05, 0.08, L.y);

    // Contact meniscus shadow darkening right along wet marble curbs
    float meniscus = smoothstep(0.0, 0.24, edgeDist);
    col *= mix(0.62, 1.0, meniscus);

    // Match crisp low-foreground atmospheric haze (high midtone contrast on reflecting pool!)
    vec3 diff = vWorldPos - cameraPosition;
    float dist = length(diff);
    float avgH = max((vWorldPos.y + cameraPosition.y) * 0.5, 0.0);
    float heightFactor = exp(-(avgH + 2.0) * uMistHeightFalloff);
    float fogAmt = clamp(1.0 - exp(-dist * uMistDensity * 0.24 * (0.45 + 0.55 * heightFactor)), 0.0, 0.82);
    col = mix(col, uMistColor, fogAmt);

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Real Half-Res Planar Reflection Pool using a vertically mirrored virtual camera
 * with Lengyel's oblique near-plane clipping matrix so everything below y = WATER_LEVEL
 * is cleanly clipped in hardware with zero extra shader variants.
 */
export class PlanarReflectionPool {
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.ShaderMaterial;
  private renderTarget: THREE.WebGLRenderTarget;
  private readonly virtualCamera = new THREE.PerspectiveCamera();
  private readonly textureMatrix = new THREE.Matrix4();
  private readonly reflectorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WORLD.WATER_LEVEL);
  private readonly clipPlane = new THREE.Vector4();
  private readonly qVec = new THREE.Vector4();
  private readonly poolBounds = new THREE.Box3(
    new THREE.Vector3(-WORLD.TANK_WATER_HALF - 0.5, WORLD.WATER_LEVEL - 0.2, WORLD.POOL_START_Z - 0.5),
    new THREE.Vector3(WORLD.TANK_WATER_HALF + 0.5, WORLD.WATER_LEVEL + 0.2, WORLD.POOL_END_Z + 0.5)
  );
  private readonly frustum = new THREE.Frustum();
  private readonly projScreenMat = new THREE.Matrix4();
  private scale: number;

  constructor(atmo: AtmosphereUniforms, initialWidth: number, initialHeight: number, scale: number) {
    this.scale = scale;
    const rtW = Math.max(256, Math.floor(initialWidth * scale));
    const rtH = Math.max(144, Math.floor(initialHeight * scale));

    this.renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });

    // Build exact T-plus-channel water surface shape matching Al-Kawthar pool + central square Hawz tank
    const shape = new THREE.Shape();
    const cw = WORLD.POOL_HALF_W; // 3.7m
    const tw = WORLD.TANK_WATER_HALF; // 5.2m
    const z0 = WORLD.POOL_START_Z; // 51.0m
    const z1 = WORLD.POOL_END_Z; // 155.5m
    const tz0 = WORLD.TANK_CENTER_Z - tw; // 98.3m
    const tz1 = WORLD.TANK_CENTER_Z + tw; // 108.7m

    // Note: Shape is in XY, rotated -PI/2 around X -> world (x, y=WATER_LEVEL, z = -shapeY), so shapeY = -z
    shape.moveTo(-cw, -z0);
    shape.lineTo(cw, -z0);
    shape.lineTo(cw, -tz0);
    shape.lineTo(tw, -tz0);
    shape.lineTo(tw, -tz1);
    shape.lineTo(cw, -tz1);
    shape.lineTo(cw, -z1);
    shape.lineTo(-cw, -z1);
    shape.lineTo(-cw, -tz1);
    shape.lineTo(-tw, -tz1);
    shape.lineTo(-tw, -tz0);
    shape.lineTo(-cw, -tz0);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape, 1);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: {
        uReflectMap: { value: this.renderTarget.texture },
        uTextureMatrix: { value: this.textureMatrix },
        uTime: atmo.uTime,
        uSunDir: atmo.uSunDir,
        uSunColor: atmo.uSunColor,
        uSkyZenith: atmo.uSkyZenith,
        uMistColor: atmo.uMistColor,
        uMistDensity: atmo.uMistDensity,
        uMistHeightFalloff: atmo.uMistHeightFalloff,
        uNightFactor: atmo.uNightFactor,
      },
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = WORLD.WATER_LEVEL;
    this.mesh.name = 'AlKawtharPlanarPool';
    this.mesh.receiveShadow = false;
  }

  public resize(width: number, height: number, scale?: number): void {
    if (scale !== undefined) this.scale = scale;
    const rtW = Math.max(256, Math.floor(width * this.scale));
    const rtH = Math.max(144, Math.floor(height * this.scale));
    if (this.renderTarget.width !== rtW || this.renderTarget.height !== rtH) {
      this.renderTarget.setSize(rtW, rtH);
    }
  }

  /**
   * Renders the mirrored scene into the half-res reflection buffer before the main pass.
   */
  public renderReflection(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera
  ): void {
    // Only render when camera is above water AND reflecting pool intersects the view frustum!
    if (mainCamera.position.y <= WORLD.WATER_LEVEL + 0.02) return;
    mainCamera.updateMatrixWorld();
    this.projScreenMat.multiplyMatrices(mainCamera.projectionMatrix, mainCamera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMat);
    if (!this.frustum.intersectsBox(this.poolBounds)) return;

    const waterY = WORLD.WATER_LEVEL;

    // Mirror camera position & look target across horizontal plane y = waterY
    const camPos = mainCamera.position;
    const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(mainCamera.quaternion);
    const target = camPos.clone().add(lookDir);

    const mirroredPos = new THREE.Vector3(camPos.x, 2 * waterY - camPos.y, camPos.z);
    const mirroredTarget = new THREE.Vector3(target.x, 2 * waterY - target.y, target.z);
    const mirroredUp = new THREE.Vector3(0, 1, 0).applyQuaternion(mainCamera.quaternion);
    mirroredUp.y = -mirroredUp.y;

    this.virtualCamera.fov = mainCamera.fov;
    this.virtualCamera.aspect = mainCamera.aspect;
    this.virtualCamera.near = mainCamera.near;
    this.virtualCamera.far = mainCamera.far;
    this.virtualCamera.position.copy(mirroredPos);
    this.virtualCamera.up.set(0, 1, 0);
    this.virtualCamera.lookAt(mirroredTarget);
    this.virtualCamera.updateMatrixWorld(true);
    this.virtualCamera.projectionMatrix.copy(mainCamera.projectionMatrix);

    // Build texture projection matrix mapping world coords -> reflection RT UV
    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this.textureMatrix.multiply(this.virtualCamera.projectionMatrix);
    this.textureMatrix.multiply(this.virtualCamera.matrixWorldInverse);

    // Apply Lengyel oblique near-plane clipping on y = waterY so submerged basin geometry never bleeds
    const viewPlane = this.reflectorPlane.clone().applyMatrix4(this.virtualCamera.matrixWorldInverse);
    this.clipPlane.set(viewPlane.normal.x, viewPlane.normal.y, viewPlane.normal.z, viewPlane.constant - 0.04);

    const proj = this.virtualCamera.projectionMatrix;
    this.qVec.x = (Math.sign(this.clipPlane.x) + proj.elements[8]) / proj.elements[0];
    this.qVec.y = (Math.sign(this.clipPlane.y) + proj.elements[9]) / proj.elements[5];
    this.qVec.z = -1.0;
    this.qVec.w = (1.0 + proj.elements[10]) / proj.elements[14];

    const c = this.clipPlane.clone().multiplyScalar(2.0 / this.clipPlane.dot(this.qVec));
    proj.elements[2] = c.x;
    proj.elements[6] = c.y;
    proj.elements[10] = c.z + 1.0;
    proj.elements[14] = c.w;

    // Render mirrored scene with water mesh hidden
    const prevRT = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevToneMapping = renderer.toneMapping;

    this.mesh.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.NoToneMapping; // keep HDR linear values for main pass AgX!

    renderer.setRenderTarget(this.renderTarget);
    renderer.clear();
    renderer.render(scene, this.virtualCamera);

    renderer.setRenderTarget(prevRT);
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.toneMapping = prevToneMapping;
    this.mesh.visible = true;
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
