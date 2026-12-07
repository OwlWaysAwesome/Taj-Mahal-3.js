import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { QualityTier } from './config';

// Screen-Space Ground-Truth Ambient Occlusion (GTAO) from hardware WebGL2 DepthTexture
// Zero extra scene geometry draw calls — reconstructs view-space positions & normals directly from depth!
const GTAO_RAW_SHADER = {
  uniforms: {
    tDepth: { value: null as THREE.DepthTexture | null },
    uInvProjection: { value: new THREE.Matrix4() },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uCameraNear: { value: 0.18 },
    uCameraFar: { value: 1600.0 },
    uRadius: { value: 0.85 },
    uDirs: { value: 6.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDepth;
    uniform mat4 uInvProjection;
    uniform vec2 uResolution;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uRadius;
    uniform float uDirs;
    varying vec2 vUv;

    const float PI = 3.14159265359;

    vec3 getViewPos(vec2 uv) {
      float d = texture2D(tDepth, uv).r;
      vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec4 view = uInvProjection * clip;
      return view.xyz / max(view.w, 1e-6);
    }

    // Interleaved Gradient Noise (Jimenez) for ultra-clean GTAO dithering
    float ign(vec2 pixel) {
      vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
      return fract(magic.z * fract(dot(pixel, magic.xy)));
    }

    void main() {
      float rawD = texture2D(tDepth, vUv).r;
      if (rawD >= 0.99985) {
        gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0);
        return;
      }

      vec2 texel = 1.0 / uResolution;
      vec3 P = getViewPos(vUv);
      float dist = -P.z;

      // Minimum-difference view-space normal reconstruction (avoids dark silhouette halos!)
      vec3 Pl = getViewPos(vUv - vec2(texel.x, 0.0));
      vec3 Pr = getViewPos(vUv + vec2(texel.x, 0.0));
      vec3 Pd = getViewPos(vUv - vec2(0.0, texel.y));
      vec3 Pu = getViewPos(vUv + vec2(0.0, texel.y));

      vec3 dX = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? (Pr - P) : (P - Pl);
      vec3 dY = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? (Pu - P) : (P - Pd);
      vec3 N = normalize(cross(dX, dY));
      vec3 V = normalize(-P);

      // Screen-space projected sample radius (clamped for cache coherence & distant stability)
      float radiusWorld = uRadius * mix(0.65, 1.65, smoothstep(4.0, 65.0, dist));
      float projScale = uResolution.y * 0.5 / max(dist, 0.4);
      float radiusPx = clamp(radiusWorld * projScale, 4.0, 44.0);

      float noise = ign(gl_FragCoord.xy);
      float phiStep = PI / max(uDirs, 1.0);

      float occSum = 0.0;
      for (int i = 0; i < 6; i++) {
        if (float(i) >= uDirs) break;
        float phi = (float(i) + noise) * phiStep;
        vec2 dir = vec2(cos(phi), sin(phi)) * texel;

        float maxH1 = -1.0;
        float maxH2 = -1.0;

        for (int s = 1; s <= 3; s++) {
          float frac = (float(s) - 0.35 + 0.35 * fract(noise * 7.13 + float(i) * 0.37)) / 3.0;
          vec2 offset = dir * (frac * radiusPx);

          vec2 uv1 = clamp(vUv + offset, vec2(0.002), vec2(0.998));
          vec3 S1 = getViewPos(uv1) - P;
          float len1 = length(S1);
          if (len1 > 0.01 && len1 < radiusWorld * 2.2) {
            float falloff = 1.0 - smoothstep(radiusWorld * 0.55, radiusWorld * 2.2, len1);
            float h = dot(S1 / len1, N) - 0.06;
            maxH1 = max(maxH1, h * falloff);
          }

          vec2 uv2 = clamp(vUv - offset, vec2(0.002), vec2(0.998));
          vec3 S2 = getViewPos(uv2) - P;
          float len2 = length(S2);
          if (len2 > 0.01 && len2 < radiusWorld * 2.2) {
            float falloff = 1.0 - smoothstep(radiusWorld * 0.55, radiusWorld * 2.2, len2);
            float h = dot(S2 / len2, N) - 0.06;
            maxH2 = max(maxH2, h * falloff);
          }
        }

        float vis1 = 1.0 - clamp(maxH1, 0.0, 1.0);
        float vis2 = 1.0 - clamp(maxH2, 0.0, 1.0);
        occSum += 0.5 * (vis1 + vis2);
      }

      float ao = clamp(occSum / max(uDirs, 1.0), 0.18, 1.0);
      // Fade AO gently at extreme distance where atmospheric haze dominates
      ao = mix(ao, 1.0, smoothstep(140.0, 320.0, dist));
      gl_FragColor = vec4(ao, rawD, 0.0, 1.0);
    }
  `,
};

// Depth-aware bilateral blur + HDR scene composite pass
const GTAO_COMPOSITE_SHADER = {
  uniforms: {
    tColor: { value: null as THREE.Texture | null },
    tAo: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uAoStrength: { value: 0.62 },
    uEnableAo: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tColor;
    uniform sampler2D tAo;
    uniform vec2 uResolution;
    uniform float uAoStrength;
    uniform float uEnableAo;
    varying vec2 vUv;

    void main() {
      vec4 col = texture2D(tColor, vUv);
      if (uEnableAo < 0.5) {
        gl_FragColor = col;
        return;
      }

      vec2 texel = 1.0 / uResolution;
      vec2 center = texture2D(tAo, vUv).rg;
      float aoSum = center.r * 2.0;
      float wSum = 2.0;

      // 3x3 depth-aware bilateral cross-blur preserving crisp architectural seams
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          if (x == 0 && y == 0) continue;
          vec2 s = texture2D(tAo, vUv + vec2(float(x), float(y)) * texel * 1.35).rg;
          float dz = abs(s.g - center.g);
          float w = exp(-dz * 1800.0);
          aoSum += s.r * w;
          wSum += w;
        }
      }

      float ao = clamp(aoSum / max(wSum, 0.001), 0.25, 1.0);
      // Preserve bright HDR emissives & specular peaks from AO darkening
      float lum = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
      float emissiveProtect = smoothstep(0.95, 1.8, lum);
      float finalAo = mix(mix(1.0, ao, uAoStrength), 1.0, emissiveProtect);

      // Subtle warm-cool physical bounce tint inside deep crevices instead of dead black
      vec3 aoTint = mix(vec3(0.84, 0.87, 0.94), vec3(1.0), finalAo);
      gl_FragColor = vec4(col.rgb * finalAo * aoTint, col.a);
    }
  `,
};

// Final Photographic Optical Pass:
// Microscopic edge chromatic aberration -> Exact AgX Filmic Tone Mapping -> Natural Vignette -> Film Grain (0.018) -> sRGB
const OPTICAL_FINAL_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uExposure: { value: 1.02 },
    uTime: { value: 0.0 },
    uGrainAmount: { value: 0.018 },
    uVignetteAmount: { value: 0.24 },
    uChromaticAmount: { value: 0.0014 },
    uFade: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    uniform float uTime;
    uniform float uGrainAmount;
    uniform float uVignetteAmount;
    uniform float uChromaticAmount;
    uniform float uFade;
    varying vec2 vUv;

    // Exact Khronos / Three.js AgX Filmic Tone Mapping
    const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
      1.6605, -0.1246, -0.0182,
      -0.5876, 1.1329, -0.1006,
      -0.0728, -0.0083, 1.1187
    );
    const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
      0.6274, 0.0691, 0.0164,
      0.3293, 0.9195, 0.0880,
      0.0433, 0.0113, 0.8956
    );
    const mat3 AgXInsetMatrix = mat3(
      0.856627153315983, 0.137318972929847, 0.11189821299995,
      0.0951212405381588, 0.761241990602591, 0.0767994186031903,
      0.0482516061458583, 0.101439036467562, 0.811302368396859
    );
    const mat3 AgXOutsetMatrix = mat3(
      1.1271005818144368, -0.1413297634984383, -0.14132976349843826,
      -0.11060664309660323, 1.157823702216272, -0.11060664309660294,
      -0.016493938717834573, -0.016493938717834257, 1.2519364065950405
    );

    vec3 agxDefaultContrastApprox(vec3 x) {
      vec3 x2 = x * x;
      vec3 x4 = x2 * x2;
      return + 15.5 * x4 * x2
             - 40.14 * x4 * x
             + 31.96 * x4
             - 6.868 * x2 * x
             + 0.4298 * x2
             + 0.1191 * x
             - 0.00232;
    }

    vec3 agxToneMapping(vec3 color) {
      color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
      color = AgXInsetMatrix * color;
      color = max(color, 1e-10);
      color = log2(color);
      color = (color - (-12.47393)) / (4.026069 - (-12.47393));
      color = clamp(color, 0.0, 1.0);
      color = agxDefaultContrastApprox(color);
      color = AgXOutsetMatrix * color;
      color = pow(max(vec3(0.0), color), vec3(2.2));
      color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
      return clamp(color, 0.0, 1.0);
    }

    vec3 linearToSrgb(vec3 c) {
      vec3 low = c * 12.92;
      vec3 high = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
      return mix(high, low, step(c, vec3(0.0031308)));
    }

    float hashGrain(vec2 p) {
      p = fract(p * vec2(234.34, 435.345));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);

      // 1. Microscopic edge chromatic aberration (zero in center, subtle dispersion only at extreme lens edges)
      vec2 caOffset = centered * r2 * uChromaticAmount;
      float r = texture2D(tDiffuse, clamp(vUv + caOffset, 0.001, 0.999)).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, clamp(vUv - caOffset, 0.001, 0.999)).b;
      vec3 hdr = vec3(r, g, b) * uExposure;

      // 2. Exact AgX Filmic Tone Mapping + subtle theatrical Kodak/Deakins warm-highlight / cool-shadow split-tone
      vec3 mapped = agxToneMapping(hdr);
      float lum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.955, 0.975, 1.045);
      vec3 highTint = vec3(1.032, 1.008, 0.968);
      mapped *= mix(shadowTint, highTint, smoothstep(0.16, 0.78, lum));
      // Gentle film S-curve micro-contrast keeping blacks velvety and dusk highlights luminous
      mapped = mix(mapped, mapped * mapped * (3.0 - 2.0 * mapped), 0.14);

      // 3. Delicate natural camera lens vignette
      float vig = 1.0 - smoothstep(0.24, 0.88, r2 * 2.15) * uVignetteAmount;
      mapped *= vig;

      // 4. Linear -> sRGB encoding
      vec3 srgb = linearToSrgb(mapped);

      // 5. Subtle luminance-weighted photographic film grain (0.018) + seamless ?demo loop fade-to-black
      float grainSeed = hashGrain(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0) - 0.5;
      float midWeight = 1.0 - abs(dot(srgb, vec3(0.3, 0.59, 0.11)) - 0.5) * 0.7;
      srgb += grainSeed * uGrainAmount * midWeight;
      srgb *= clamp(uFade, 0.0, 1.0);

      gl_FragColor = vec4(clamp(srgb, 0.0, 1.0), 1.0);
    }
  `,
};

export class PhotographicPostStack {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly sceneTarget: THREE.WebGLRenderTarget;
  private readonly aoTarget: THREE.WebGLRenderTarget;
  private readonly aoScene: THREE.Scene;
  private readonly aoCamera: THREE.OrthographicCamera;
  private readonly aoMat: THREE.ShaderMaterial;

  private readonly composer: EffectComposer;
  private readonly compositePass: ShaderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly opticalPass: ShaderPass;

  private quality: QualityTier = 3;
  private width = 1280;
  private height = 720;

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, initialQuality: QualityTier) {
    this.renderer = renderer;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);

    const dpr = renderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(this.width * dpr));
    const rtH = Math.max(1, Math.floor(this.height * dpr));

    // Main HDR scene RenderTarget with hardware WebGL2 DepthTexture for zero-extra-geometry GTAO!
    const depthTex = new THREE.DepthTexture(rtW, rtH);
    depthTex.type = THREE.UnsignedIntType;
    this.sceneTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex,
    });

    // Dedicated AO render target (half-res at q=2, 75%-res at q=3 for crisp crevice grounding at 60fps!)
    this.aoTarget = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(rtW * 0.75)), Math.max(1, Math.floor(rtH * 0.75)), {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.aoScene = new THREE.Scene();
    this.aoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.aoMat = new THREE.ShaderMaterial({
      vertexShader: GTAO_RAW_SHADER.vertexShader,
      fragmentShader: GTAO_RAW_SHADER.fragmentShader,
      uniforms: THREE.UniformsUtils.clone(GTAO_RAW_SHADER.uniforms),
      depthTest: false,
      depthWrite: false,
    });
    this.aoMat.uniforms.tDepth.value = this.sceneTarget.depthTexture;
    this.aoScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.aoMat));

    // HDR HalfFloat EffectComposer
    const composerRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.composer = new EffectComposer(renderer, composerRT);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);

    // Pass 1: Depth-aware bilateral GTAO composite reading directly from sceneTarget + aoTarget
    this.compositePass = new ShaderPass(GTAO_COMPOSITE_SHADER);
    this.compositePass.uniforms.tColor.value = this.sceneTarget.texture;
    this.compositePass.uniforms.tAo.value = this.aoTarget.texture;
    this.composer.addPass(this.compositePass);

    // Pass 2: Strictly Selective HDR Bloom (threshold = 1.35, strength = 0.24 -> ONLY brass finial glints, water sparkles & lamp filament, zero marble bloom!)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.24, 0.42, 1.35);
    this.composer.addPass(this.bloomPass);

    // Pass 3: Final Photographic Optical + AgX Tone Mapping + Vignette + Film Grain (0.018) + Edge CA
    this.opticalPass = new ShaderPass(OPTICAL_FINAL_SHADER);
    this.composer.addPass(this.opticalPass);

    this.setQuality(initialQuality);
  }

  public setQuality(tier: QualityTier): void {
    this.quality = tier;
    this.compositePass.uniforms.uEnableAo.value = tier >= 2 ? 1.0 : 0.0;
    this.aoMat.uniforms.uDirs.value = tier === 3 ? 6.0 : 4.0;
    this.bloomPass.enabled = tier >= 1;
    this.opticalPass.uniforms.uChromaticAmount.value = tier >= 2 ? 0.0014 : 0.0;
    this.opticalPass.uniforms.uGrainAmount.value = tier >= 1 ? 0.018 : 0.0;
    this.resize(this.width, this.height);
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const dpr = this.renderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(this.width * dpr));
    const rtH = Math.max(1, Math.floor(this.height * dpr));

    this.sceneTarget.setSize(rtW, rtH);
    const aoScale = this.quality === 3 ? 0.75 : 0.5;
    const aoW = Math.max(1, Math.floor(rtW * aoScale));
    const aoH = Math.max(1, Math.floor(rtH * aoScale));
    this.aoTarget.setSize(aoW, aoH);

    this.aoMat.uniforms.uResolution.value.set(aoW, aoH);
    this.compositePass.uniforms.uResolution.value.set(aoW, aoH);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    this.bloomPass.setSize(this.width, this.height);
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    exposure: number,
    elapsedSec: number,
    fade = 1.0
  ): void {
    // 1. Render main linear HDR scene + DepthTexture (NoToneMapping so HDR > 1.0 feeds selective bloom!)
    const prevToneMapping = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.renderer.setRenderTarget(this.sceneTarget);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    // 2. Screen-space GTAO pass (q >= 2 -> only 1 fullscreen quad!)
    if (this.quality >= 2) {
      this.aoMat.uniforms.uInvProjection.value.copy(camera.projectionMatrixInverse);
      this.aoMat.uniforms.uCameraNear.value = camera.near;
      this.aoMat.uniforms.uCameraFar.value = camera.far;
      this.renderer.setRenderTarget(this.aoTarget);
      this.renderer.render(this.aoScene, this.aoCamera);
    }

    // 3. Run bilateral GTAO composite -> Selective HDR Bloom -> Optical AgX Film Grain/Vignette/CA/Fade pass
    this.opticalPass.uniforms.uExposure.value = exposure;
    this.opticalPass.uniforms.uTime.value = elapsedSec;
    this.opticalPass.uniforms.uFade.value = fade;
    this.renderer.setRenderTarget(null);
    this.composer.render();

    this.renderer.toneMapping = prevToneMapping;
  }

  public dispose(): void {
    this.sceneTarget.dispose();
    this.aoTarget.dispose();
    this.aoMat.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
