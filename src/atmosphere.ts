import * as THREE from 'three';

export interface AtmosphereUniforms {
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSunIntensity: { value: number };
  uSkyZenith: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uMistColor: { value: THREE.Color };
  uMistDensity: { value: number };
  uMistHeightFalloff: { value: number };
  uNightFactor: { value: number };
  uTimeOfDay: { value: number };
  uWaterLevel: { value: number };
  uTime: { value: number };
}

const SKY_LUT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Physically grounded single-scattering Rayleigh + Mie + Ozone sky LUT
// Tuned for luminous Agra Dawn (blue-pink), crisp High Sun, Warm Golden Dusk, and Silvery Moonlight
const SKY_SCATTERING_GLSL = /* glsl */ `
  const float PI = 3.14159265359;
  const vec3 BETA_R = vec3(5.8e-3, 13.5e-3, 33.1e-3);
  const vec3 BETA_OZONE = vec3(1.8e-3, 3.6e-3, 0.3e-3);
  const float BETA_M = 11.0e-3;

  float rayleighPhase(float cosTheta) {
    return (3.0 / (16.0 * PI)) * (1.0 + cosTheta * cosTheta);
  }

  float miePhase(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.0015);
    return (1.0 / (4.0 * PI)) * ((1.0 - g2) / pow(denom, 1.5));
  }

  vec3 computeSingleScatteringSky(
    vec3 viewDir,
    vec3 sunDir,
    float nightFactor,
    float turbidity,
    vec3 moonDir,
    vec3 zenithCol,
    vec3 horizonCol,
    vec3 sunCol
  ) {
    float mu = clamp(viewDir.y, -0.20, 1.0);
    float muPos = max(mu, 0.0);
    float sunElev = sunDir.y;

    // Air mass & single-scattering optical depths
    float viewMass = 1.0 / (max(muPos, 0.03) + 0.15 * pow(max(muPos + 0.14, 0.01), -1.25));
    float sunMass = 1.0 / (max(sunElev + 0.12, 0.03) + 0.15 * pow(max(sunElev + 0.16, 0.01), -1.25));

    vec3 sunTrans = exp(-(BETA_R * 10.5 + BETA_OZONE * 8.0 + vec3(BETA_M * turbidity * 4.5)) * sunMass);
    vec3 scatterR = (1.0 - exp(-BETA_R * 18.0 * viewMass));
    float scatterM = 1.0 - exp(-BETA_M * turbidity * 8.5 * viewMass);

    float cosTheta = dot(viewDir, sunDir);
    float phaseR = rayleighPhase(cosTheta);
    float phaseM = miePhase(cosTheta, 0.76);

    // Smooth physical altitude gradient driven by coupled zenith & horizon sky LUT anchors
    float hCurve = pow(1.0 - muPos, 2.35);
    float midBand = pow(1.0 - muPos, 0.72);
    vec3 baseSky = mix(zenithCol, horizonCol, hCurve);
    // Add true Rayleigh wavelength brightening & ozone twilight blush
    vec3 rayleighLift = scatterR * (0.55 + 2.2 * phaseR) * mix(vec3(0.42, 0.52, 0.78), sunTrans, 0.45);
    vec3 mieGlow = vec3(scatterM) * phaseM * sunCol * (1.8 + 1.4 * turbidity);

    // Rose-apricot ozone twilight glow along low sun angles (blue-pink Agra dawn & warm golden dusk)
    float lowSun = exp(-max(sunElev, 0.0) * 5.2);
    float sunAzimuthGlow = pow(max(cosTheta * 0.5 + 0.5, 0.0), 3.0);
    vec3 twilightGlow = mix(vec3(1.15, 0.62, 0.68), vec3(1.25, 0.68, 0.36), smoothstep(0.0, 1.0, sunAzimuthGlow))
      * lowSun * pow(1.0 - muPos, 2.6) * 0.62;

    vec3 daySky = baseSky * (0.85 + 0.35 * midBand) + rayleighLift * 0.42 + mieGlow * 0.58 + twilightGlow;

    // Soft golden solar aureole in LUT (razor-sharp sun & moon discs rendered analytically per-pixel in sky dome)
    float sunHalo = pow(max(cosTheta, 0.0), 22.0) * 0.42 * smoothstep(-0.04, 0.12, sunElev);
    daySky += sunCol * sunHalo;

    // Silvery Agra Moonlight sky + soft lunar corona in LUT
    float cosMoon = dot(viewDir, moonDir);
    vec3 nightSky = mix(zenithCol, horizonCol, pow(1.0 - muPos, 2.1));
    float moonCorona = pow(max(cosMoon, 0.0), 16.0) * 0.22 + pow(max(cosMoon, 0.0), 90.0) * 0.35;
    nightSky += vec3(0.76, 0.87, 1.0) * moonCorona;

    vec3 sky = mix(daySky, nightSky, nightFactor);

    // Smooth below-horizon river bounce so planar reflections & PMREM never pick up black void
    if (viewDir.y < 0.0) {
      sky = mix(sky, horizonCol * 0.72, smoothstep(0.0, -0.22, viewDir.y));
    }

    return max(sky, vec3(0.005));
  }
`;

const SKY_LUT_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uNightFactor;
  uniform float uTurbidity;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunColor;

  ${SKY_SCATTERING_GLSL}

  void main() {
    float azimuth = vUv.x * 2.0 * PI;
    float elev = mix(-0.22, PI * 0.5, vUv.y);
    float cosE = cos(elev);
    vec3 dir = vec3(cosE * sin(azimuth), sin(elev), cosE * cos(azimuth));
    vec3 col = computeSingleScatteringSky(
      normalize(dir),
      normalize(uSunDir),
      uNightFactor,
      uTurbidity,
      normalize(uMoonDir),
      uSkyZenith,
      uSkyHorizon,
      uSunColor
    );
    gl_FragColor = vec4(col, 1.0);
  }
`;

const SKY_DOME_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SKY_DOME_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorldDir;
  uniform sampler2D uSkyLut;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uMoonDir;
  uniform float uNightFactor;
  uniform float uTime;
  uniform vec3 uMistColor;

  const float PI = 3.14159265359;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbmClouds(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = rot * p * 2.05 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float elev = asin(clamp(dir.y, -1.0, 1.0));
    float az = atan(dir.x, dir.z);
    if (az < 0.0) az += 2.0 * PI;
    float u = az / (2.0 * PI);
    float v = clamp((elev + 0.22) / (PI * 0.5 + 0.22), 0.002, 0.998);

    vec3 sky = texture2D(uSkyLut, vec2(u, v)).rgb;

    // Analytical per-pixel crisp sun disc and silvery circular moon disc (zero LUT texelation!)
    float cosSun = dot(dir, normalize(uSunDir));
    float sunDisc = smoothstep(0.99955, 0.99982, cosSun) * smoothstep(-0.01, 0.05, uSunDir.y) * (1.0 - uNightFactor);
    sky += uSunColor * sunDisc * 9.5;

    float cosMoon = dot(dir, normalize(uMoonDir));
    float moonEdge = smoothstep(0.99948, 0.99968, cosMoon) * smoothstep(0.25, 0.80, uNightFactor);
    if (moonEdge > 0.001) {
      float maria = 0.84 + 0.16 * noise2(dir.xy * 55.0 + 3.1);
      sky = mix(sky, vec3(1.15, 1.24, 1.38) * maria, moonEdge);
    }

    // Pass 7: Sculpted 2-Layer Painterly Volumetric Agra Sunset Clouds (Altocumulus + Swept Cirrus!)
    // Zero extra draw calls — reflects live in the Al-Kawthar pool & bakes directly into PMREM!
    if (dir.y > 0.015) {
      vec3 sunN = normalize(uSunDir);
      float sunAlign = max(dot(dir, sunN), 0.0);
      float lowSunFactor = smoothstep(0.45, 0.06, max(sunN.y, 0.0)) * (1.0 - uNightFactor);

      // Layer 1: Sculpted mid-altitude altocumulus sunset banks with directional sun-side self-shadowing!
      vec2 p1 = dir.xz / (dir.y + 0.16) * 0.68 + vec2(uTime * 0.0042, -uTime * 0.0018);
      // Domain warp for organic wind-sculpted cloud billows (never uniform Perlin noise!)
      vec2 warp1 = vec2(fbmClouds(p1 * 1.15 + vec2(2.4, 1.1)), fbmClouds(p1 * 1.15 + vec2(7.1, 4.3)));
      float d1 = fbmClouds(p1 + (warp1 - 0.5) * 0.95);
      float d1Fine = fbmClouds(p1 * 2.4 + warp1 * 0.6 - vec2(uTime * 0.002, 0.0));
      float dens1 = d1 * 0.72 + d1Fine * 0.28;

      // Sample offset toward the sun for realistic volumetric lit-edge vs shadowed-belly depth!
      vec2 sunStep = normalize(sunN.xz + vec2(1e-4)) * 0.16;
      float dSun = fbmClouds(p1 + sunStep + (warp1 - 0.5) * 0.95) * 0.72
                 + fbmClouds((p1 + sunStep) * 2.4 + warp1 * 0.6) * 0.28;
      float lightThickness = clamp((dens1 - dSun) * 3.4 + 0.45, 0.0, 1.0);

      float altocumMask = smoothstep(0.42, 0.74, dens1)
        * smoothstep(0.015, 0.13, dir.y)
        * smoothstep(0.95, 0.28, dir.y);

      // Rich twilight-indigo shadowed cloud belly -> rose-coral mid -> molten copper-gold sunlit rim!
      vec3 cloudShadow = mix(
        mix(vec3(0.42, 0.48, 0.62), vec3(0.24, 0.22, 0.36), lowSunFactor),
        vec3(0.06, 0.09, 0.16),
        uNightFactor
      );
      vec3 cloudMid = mix(
        mix(vec3(0.92, 0.94, 0.98), vec3(0.95, 0.52, 0.42), lowSunFactor),
        vec3(0.14, 0.19, 0.30),
        uNightFactor
      );
      vec3 cloudLit = mix(
        mix(vec3(1.15, 1.12, 1.08), uSunColor * 1.48 + vec3(0.22, 0.10, 0.04), lowSunFactor),
        vec3(0.26, 0.34, 0.52),
        uNightFactor
      );
      vec3 altoCol = mix(cloudShadow, cloudMid, smoothstep(0.18, 0.65, lightThickness));
      altoCol = mix(altoCol, cloudLit, smoothstep(0.52, 0.96, lightThickness) * (0.45 + 0.55 * pow(sunAlign, 1.6)));
      // Silver-gold forward Mie rim scattering when looking toward the setting sun
      altoCol += uSunColor * pow(sunAlign, 5.0) * (1.0 - dens1 * 0.6) * 0.85 * (1.0 - uNightFactor);

      sky = mix(sky, altoCol, altocumMask * 0.84);

      // Layer 2: High-altitude wind-streaked gossamer cirrus wisps catching last gold light overhead
      vec2 p2 = dir.xz / (dir.y + 0.26) * vec2(0.55, 1.65) + vec2(uTime * 0.006, uTime * 0.0012);
      float c2 = fbmClouds(p2 + vec2(fbmClouds(p2 * 1.4) * 0.8, 0.0));
      float cirrusMask = smoothstep(0.48, 0.78, c2)
        * smoothstep(0.06, 0.24, dir.y)
        * smoothstep(0.98, 0.40, dir.y);
      vec3 cirrusCol = mix(
        mix(vec3(1.04, 1.02, 1.00), vec3(1.22, 0.72, 0.48), lowSunFactor),
        vec3(0.18, 0.24, 0.38),
        uNightFactor
      );
      sky = mix(sky, cirrusCol, cirrusMask * 0.46 * (1.0 - altocumMask * 0.6));
    }

    // Crisp pinpoint circular stars during moonlight (zero blocky grid squares!)
    if (uNightFactor > 0.30 && dir.y > 0.08) {
      vec2 starUv = dir.xz / (dir.y + 0.35) * 95.0;
      vec2 cell = floor(starUv);
      vec2 local = fract(starUv) - 0.5;
      float rnd = hash21(cell);
      if (rnd > 0.968) {
        vec2 jitter = (vec2(hash21(cell + 17.3), hash21(cell + 53.7)) - 0.5) * 0.55;
        float dist = length(local - jitter);
        float pinpoint = smoothstep(0.11, 0.015, dist);
        float twinkle = 0.72 + 0.28 * sin(uTime * 2.4 + rnd * 90.0);
        float vis = smoothstep(0.08, 0.28, dir.y) * smoothstep(0.30, 0.85, uNightFactor);
        sky += vec3(0.86, 0.91, 1.0) * pinpoint * twinkle * vis * 1.35;
      }
    }

    // Seamless blend of lower horizon band into Yamuna river mist
    float horizonBlend = exp(-max(dir.y, 0.0) * 11.5);
    sky = mix(sky, uMistColor, horizonBlend * 0.82);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export class AtmosphereSystem {
  public readonly uniforms: AtmosphereUniforms;
  public readonly skyMesh: THREE.Mesh;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly bounceLight: THREE.DirectionalLight;
  public readonly gateLanternLight: THREE.PointLight;
  public readonly sanctuaryLight: THREE.PointLight;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly lutTarget: THREE.WebGLRenderTarget;
  private readonly lutScene: THREE.Scene;
  private readonly lutCamera: THREE.OrthographicCamera;
  private readonly lutMaterial: THREE.ShaderMaterial;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly pmremScene: THREE.Scene;
  private readonly pmremDome: THREE.Mesh;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private lastPmremT = -1;
  private lastPmremTime = 0;
  private currentShadowBound = 115;
  private moonDir = new THREE.Vector3(-0.32, 0.44, -0.84).normalize();

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    shadowMapSize: number,
    waterLevel: number
  ) {
    this.renderer = renderer;
    this.scene = scene;

    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0.8, 0.25, -0.4).normalize() },
      uSunColor: { value: new THREE.Color('#ffd3a8') },
      uSunIntensity: { value: 3.2 },
      uSkyZenith: { value: new THREE.Color('#4a72b8') },
      uSkyHorizon: { value: new THREE.Color('#e8b9ad') },
      uMistColor: { value: new THREE.Color('#e2bfb6') },
      uMistDensity: { value: 0.0022 },
      uMistHeightFalloff: { value: 0.036 },
      uNightFactor: { value: 0.0 },
      uTimeOfDay: { value: 0.14 },
      uWaterLevel: { value: waterLevel },
      uTime: { value: 0 },
    };

    // Single-scattering Sky LUT (256 x 128 HalfFloat)
    this.lutTarget = new THREE.WebGLRenderTarget(256, 128, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.lutScene = new THREE.Scene();
    this.lutCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.lutMaterial = new THREE.ShaderMaterial({
      vertexShader: SKY_LUT_VERT,
      fragmentShader: SKY_LUT_FRAG,
      uniforms: {
        uSunDir: this.uniforms.uSunDir,
        uMoonDir: { value: this.moonDir },
        uNightFactor: this.uniforms.uNightFactor,
        uTurbidity: { value: 1.45 },
        uSkyZenith: this.uniforms.uSkyZenith,
        uSkyHorizon: this.uniforms.uSkyHorizon,
        uSunColor: this.uniforms.uSunColor,
      },
      depthTest: false,
      depthWrite: false,
    });
    const lutQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.lutMaterial);
    this.lutScene.add(lutQuad);

    // Sky Dome Mesh sampling the LUT
    const skyGeo = new THREE.SphereGeometry(950, 48, 28);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_DOME_VERT,
      fragmentShader: SKY_DOME_FRAG,
      uniforms: {
        uSkyLut: { value: this.lutTarget.texture },
        uSunDir: this.uniforms.uSunDir,
        uSunColor: this.uniforms.uSunColor,
        uMoonDir: { value: this.moonDir },
        uNightFactor: this.uniforms.uNightFactor,
        uTime: this.uniforms.uTime,
        uMistColor: this.uniforms.uMistColor,
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.renderOrder = -10;
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);

    // Dedicated PMREM generator & lightweight sky dome probe scene
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.pmremScene = new THREE.Scene();
    this.pmremDome = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMat);
    this.pmremScene.add(this.pmremDome);

    // 1 primary shadow-casting DirectionalLight tightly fitted around hero monument + cypress lawns + forecourt
    this.sunLight = new THREE.DirectionalLight('#ffd8b0', 3.9);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 380;
    const d = 108;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.normalBias = 0.032;
    this.sunLight.shadow.bias = -0.00018;
    this.sunLight.target.position.set(0, 12, 34);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Coupled Sky-sampled HemisphereLight (cut by 55% to kill milky wash & unleash true chiaroscuro contrast!)
    this.hemiLight = new THREE.HemisphereLight('#7ba0e0', '#5a4638', 0.32);
    this.scene.add(this.hemiLight);

    // Subtle non-shadow-casting opposing cool sky bounce (kept restrained so shadows stay rich & sculptural)
    this.bounceLight = new THREE.DirectionalLight('#7aa2de', 0.14);
    this.bounceLight.position.set(-80, 35, 90);
    this.scene.add(this.bounceLight);

    // Warm motivated Agra practical lights (backlit Great Gate chandelier + inner Taj sanctuary glow)
    this.gateLanternLight = new THREE.PointLight('#ff8f32', 16, 20, 1.85);
    this.gateLanternLight.position.set(0, 10.2, 164.5);
    this.scene.add(this.gateLanternLight);

    this.sanctuaryLight = new THREE.PointLight('#ff9838', 14, 24, 1.5);
    this.sanctuaryLight.position.set(0, 11.8, 24.5);
    this.scene.add(this.sanctuaryLight);
  }

  public setShadowMapSize(size: number): void {
    if (this.sunLight.shadow.mapSize.x === size) return;
    this.sunLight.shadow.mapSize.set(size, size);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  public setShadowFocus(interiorBlend: number): void {
    // Tighten shadow frustum dynamically from 115m outdoors down to 12.5m centered on the Hasht-Bihisht chamber
    // (~1.2cm shadow texel resolution at 2048x2048 so pierced jali screens cast razor-sharp geometric lace shadows!)
    const targetBound = THREE.MathUtils.lerp(115, 12.5, THREE.MathUtils.smoothstep(interiorBlend, 0.15, 0.85));
    const targetY = THREE.MathUtils.lerp(14, 9.2, interiorBlend);
    const targetZ = THREE.MathUtils.lerp(22, 0.0, interiorBlend);

    this.sunLight.target.position.set(0, targetY, targetZ);
    this.sunLight.target.updateMatrixWorld();

    if (Math.abs(targetBound - this.currentShadowBound) > 0.4) {
      this.currentShadowBound = targetBound;
      const sc = this.sunLight.shadow.camera;
      sc.left = -targetBound;
      sc.right = targetBound;
      sc.top = targetBound;
      sc.bottom = -targetBound;
      sc.updateProjectionMatrix();
      this.sunLight.shadow.normalBias = THREE.MathUtils.lerp(0.04, 0.012, interiorBlend);
    }
  }

  public update(timeOfDay: number, elapsedSec: number, forcePmrem = false, interiorBlend = 0): void {
    const t = THREE.MathUtils.clamp(timeOfDay, 0, 1);
    this.uniforms.uTimeOfDay.value = t;
    this.uniforms.uTime.value = elapsedSec;

    // 0.00 Blue-Pink Agra Dawn -> 0.35 High Sun -> 0.72 Warm Golden Dusk -> 1.00 Silvery Moonlight
    // Tuned for dramatic low raking sunlight (10-14 deg elevation at Dawn t=0.06 & Golden Hour t=0.72!)
    const dayArc = THREE.MathUtils.clamp(t / 0.82, 0, 1);
    const azimuth = THREE.MathUtils.lerp(Math.PI * 0.44, -Math.PI * 0.44, dayArc);
    // Use sharper sine curve so t=0.06 (~11.5 deg) & t=0.72 (~12.2 deg) cast long dramatic diagonal raking shadows!
    const elevRad =
      Math.pow(Math.sin(dayArc * Math.PI), 1.35) * THREE.MathUtils.degToRad(46) +
      THREE.MathUtils.degToRad(6.2);
    const sunElev = t > 0.78 ? THREE.MathUtils.lerp(elevRad, -0.16, (t - 0.78) / 0.22) : elevRad;

    const cosE = Math.cos(sunElev);
    const sunDir = new THREE.Vector3(
      Math.sin(azimuth) * cosE,
      Math.sin(sunElev),
      Math.cos(azimuth) * cosE * 0.54
    ).normalize();

    const nightFactor = THREE.MathUtils.smoothstep(t, 0.74, 0.94);
    this.uniforms.uNightFactor.value = nightFactor;
    this.uniforms.uSunDir.value.copy(sunDir);

    const activeLightDir = sunDir.clone().lerp(this.moonDir, nightFactor).normalize();

    // High-contrast cinematic key light (3.6 - 4.2 warm directional key slicing across cool sky shadows!)
    const dawnCol = new THREE.Color('#ffb27a'); // Warm rose-apricot raking dawn
    const noonCol = new THREE.Color('#fff5e6'); // Crisp high sun
    const duskCol = new THREE.Color('#ff8940'); // Rich fiery golden-hour amber
    const moonCol = new THREE.Color('#bdd6ff'); // Silvery moonlight

    const keyCol = new THREE.Color();
    let keyInt = 3.9;
    if (t < 0.35) {
      const k = t / 0.35;
      keyCol.copy(dawnCol).lerp(noonCol, THREE.MathUtils.smoothstep(k, 0, 1));
      keyInt = THREE.MathUtils.lerp(3.85, 4.15, k);
    } else if (t < 0.76) {
      const k = (t - 0.35) / 0.41;
      keyCol.copy(noonCol).lerp(duskCol, THREE.MathUtils.smoothstep(k, 0.12, 1.0));
      keyInt = THREE.MathUtils.lerp(4.15, 3.65, k);
    } else {
      const k = (t - 0.76) / 0.24;
      keyCol.copy(duskCol).lerp(moonCol, THREE.MathUtils.smoothstep(k, 0, 0.72));
      keyInt = THREE.MathUtils.lerp(3.65, 1.35, k);
    }

    this.uniforms.uSunColor.value.copy(keyCol);
    this.uniforms.uSunIntensity.value = keyInt;
    this.sunLight.color.copy(keyCol);
    // Hand off the single shadow caster cleanly to the indoor jali sunbeam spotlight when inside the tomb chamber
    const outdoorShadowActive = interiorBlend <= 0.45;
    this.sunLight.castShadow = outdoorShadowActive;
    this.sunLight.intensity = keyInt * (1.0 - THREE.MathUtils.smoothstep(interiorBlend, 0.25, 0.75) * 0.92);
    this.setShadowFocus(interiorBlend);
    this.sunLight.position
      .copy(activeLightDir)
      .multiplyScalar(interiorBlend > 0.5 ? 95 : 185)
      .add(this.sunLight.target.position);

    // Luminous, rich photographic Agra Sky Zenith, Horizon & Yamuna River Mist palettes calibrated for AgX filmic output
    const zenithDawn = new THREE.Color('#284b96');
    const zenithNoon = new THREE.Color('#2262bd');
    const zenithDusk = new THREE.Color('#19255a'); // Deeper royal twilight indigo contrasting molten golden clouds!
    const zenithMoon = new THREE.Color('#081022');

    const horizonDawn = new THREE.Color('#f4aeaa'); // Rich blush-pink Agra dawn horizon
    const horizonNoon = new THREE.Color('#aed0e8'); // Crisp sunlit sky-blue horizon
    const horizonDusk = new THREE.Color('#f28848'); // Rich molten sunset apricot-amber
    const horizonMoon = new THREE.Color('#182846'); // Silvery midnight river haze

    const mistDawn = new THREE.Color('#e4aca9');
    const mistNoon = new THREE.Color('#bad3e4');
    const mistDusk = new THREE.Color('#df8b5c');
    const mistMoon = new THREE.Color('#162440');

    const skyZen = new THREE.Color();
    const skyHor = new THREE.Color();
    const mistCol = new THREE.Color();
    // Cut outdoor hemiLight intensity by ~55% to kill milky ambient wash & give photographic shadow depth!
    let hemiInt = 0.31;
    let mistDensity = 0.0014;

    if (t < 0.35) {
      const k = t / 0.35;
      skyZen.copy(zenithDawn).lerp(zenithNoon, k);
      skyHor.copy(horizonDawn).lerp(horizonNoon, k);
      mistCol.copy(mistDawn).lerp(mistNoon, k);
      hemiInt = THREE.MathUtils.lerp(0.30, 0.42, k);
      mistDensity = THREE.MathUtils.lerp(0.0015, 0.0010, k);
    } else if (t < 0.74) {
      const k = (t - 0.35) / 0.39;
      skyZen.copy(zenithNoon).lerp(zenithDusk, k);
      skyHor.copy(horizonNoon).lerp(horizonDusk, k);
      mistCol.copy(mistNoon).lerp(mistDusk, k);
      hemiInt = THREE.MathUtils.lerp(0.42, 0.28, k);
      mistDensity = THREE.MathUtils.lerp(0.0010, 0.0016, k);
    } else {
      const k = (t - 0.74) / 0.26;
      skyZen.copy(zenithDusk).lerp(zenithMoon, k);
      skyHor.copy(horizonDusk).lerp(horizonMoon, k);
      mistCol.copy(mistDusk).lerp(mistMoon, k);
      hemiInt = THREE.MathUtils.lerp(0.28, 0.16, k);
      mistDensity = THREE.MathUtils.lerp(0.0016, 0.0020, k);
    }

    this.uniforms.uSkyZenith.value.copy(skyZen);
    this.uniforms.uSkyHorizon.value.copy(skyHor);
    this.uniforms.uMistColor.value.copy(mistCol);
    this.uniforms.uMistDensity.value = mistDensity;

    const groundBounce = mistCol.clone().lerp(new THREE.Color('#4a392d'), 0.65);
    // Drop indoor ambient fill to ~5% of outdoor sky so the 24.5m Hasht-Bihisht vault recedes into cavernous cool shadow!
    const indoorDim = 1.0 - THREE.MathUtils.smoothstep(interiorBlend, 0.12, 0.85) * 0.94;
    this.hemiLight.color.copy(skyZen).lerp(skyHor, 0.22).lerp(new THREE.Color('#5a86cc'), interiorBlend * 0.82);
    this.hemiLight.groundColor.copy(groundBounce).lerp(new THREE.Color('#1a120c'), interiorBlend * 0.88);
    this.hemiLight.intensity = hemiInt * indoorDim;

    // Restrained opposing cool sky bounce (near-zero indoors)
    this.bounceLight.color.copy(skyZen).lerp(new THREE.Color('#7ca6e2'), 0.35);
    this.bounceLight.intensity = THREE.MathUtils.lerp(0.14, 0.07, nightFactor) * indoorDim;
    this.bounceLight.position.set(-activeLightDir.x * 100, 40, Math.abs(activeLightDir.z) * 80 + 50);

    // Subtle backlit Great Gate chandelier & warm sanctuary accent
    const lanternBoost = 1.0 + nightFactor * 2.2 + THREE.MathUtils.smoothstep(t, 0.52, 0.8) * 0.75;
    const flicker = 1.0 + Math.sin(elapsedSec * 7.3) * 0.03 + Math.sin(elapsedSec * 13.1) * 0.02;
    this.gateLanternLight.intensity = 14.0 * lanternBoost * flicker;
    this.sanctuaryLight.intensity = 12.0 * lanternBoost * flicker;

    this.lutMaterial.uniforms.uTurbidity.value =
      1.35 + (1.0 - Math.sin(dayArc * Math.PI)) * 0.8 * (1.0 - nightFactor);

    // Bake single-scattering Sky LUT
    const prevRT = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.lutTarget);
    this.renderer.render(this.lutScene, this.lutCamera);
    this.renderer.setRenderTarget(prevRT);

    // Live PMREM environment probe
    const now = performance.now();
    const tChanged = Math.abs(t - this.lastPmremT) > 0.015;
    if (forcePmrem || (tChanged && now - this.lastPmremTime > 120)) {
      const nextEnv = this.pmremGenerator.fromScene(this.pmremScene, 0.035);
      if (this.envRT) {
        this.envRT.dispose();
      }
      this.envRT = nextEnv;
      this.scene.environment = nextEnv.texture;
      this.lastPmremT = t;
      this.lastPmremTime = now;
    }
    // Dynamically attenuate global IBL (crisp contrast outdoors, cavernous ~5% ambient inside the tomb chamber!)
    const outdoorEnv = THREE.MathUtils.lerp(0.38, 0.24, nightFactor);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(
      outdoorEnv,
      0.055,
      THREE.MathUtils.smoothstep(interiorBlend, 0.12, 0.85)
    );
  }

  public dispose(): void {
    this.lutTarget.dispose();
    this.lutMaterial.dispose();
    if (this.envRT) this.envRT.dispose();
    this.pmremGenerator.dispose();
  }
}
