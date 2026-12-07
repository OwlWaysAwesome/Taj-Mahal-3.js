/// <reference types="vite/client" />
import * as THREE from 'three';

export interface OrnamentPbrSet {
  albedo: THREE.Texture;
  height: THREE.Texture;
  normal: THREE.Texture;
  roughness: THREE.Texture;
  dispose: () => void;
}

export interface OrnamentPipelineBundle {
  calligraphy: OrnamentPbrSet;
  spandrel: OrnamentPbrSet;
  dadoWallPanel: OrnamentPbrSet;
  muqarnasVault: OrnamentPbrSet;
  parapetFrieze: OrnamentPbrSet;
  guldastaChevron: OrnamentPbrSet;
  floorStar: OrnamentPbrSet;
  cypressSprig: THREE.CanvasTexture;
  fountainSheet: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.8): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const oCtx = out.getContext('2d')!;
  const dstImg = oCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255.0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  oCtx.putImageData(dstImg, 0, 0);
  return out;
}

function finalizeSet(
  aC: HTMLCanvasElement,
  hC: HTMLCanvasElement,
  rC: HTMLCanvasElement,
  normalStrength: number,
  repeatX = 1,
  repeatY = 1
): OrnamentPbrSet {
  const nC = heightToNormalCanvas(hC, normalStrength);

  const cfgTex = (c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(c);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    return tex;
  };

  const albedo = cfgTex(aC, true);
  const height = cfgTex(hC, false);
  const normal = cfgTex(nC, false);
  const roughness = cfgTex(rC, false);

  return {
    albedo,
    height,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      height.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

function paintMakranaGround(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  roughByte = 102
): void {
  aCtx.fillStyle = '#ddd5c8';
  aCtx.fillRect(0, 0, w, h);

  hCtx.fillStyle = '#a0a0a0';
  hCtx.fillRect(0, 0, w, h);

  const rh = roughByte.toString(16).padStart(2, '0');
  rCtx.fillStyle = `#${rh}${rh}${rh}`;
  rCtx.fillRect(0, 0, w, h);

  // Subtle natural Makrana marble mineral veining & warm ochre block variation
  for (let i = 0; i < 24; i++) {
    const y0 = (i / 24) * h;
    aCtx.beginPath();
    aCtx.moveTo(0, y0);
    for (let x = 0; x <= w; x += w / 10) {
      const wave = Math.sin(x * 0.012 + i * 1.7) * 18 + Math.cos(x * 0.025 - i * 0.9) * 8;
      aCtx.lineTo(x, y0 + wave);
    }
    aCtx.strokeStyle = i % 2 === 0 ? 'rgba(166, 152, 134, 0.14)' : 'rgba(196, 184, 166, 0.12)';
    aCtx.lineWidth = 2.5 + (i % 4) * 2.2;
    aCtx.stroke();
  }
}

/**
 * 1. Flowing Inlaid Thuluth Calligraphy Border (1024 x 256)
 * Matches reference Photos 1 & 5: dense, fluid, vertical-stemmed Arabic calligraphic strokes
 * in inlaid black slate-onyx with delicate curved sub-linear bowls and diacritic dots,
 * framed by thin recessed double-line black onyx borders.
 */
function buildCalligraphyFrame(): OrnamentPbrSet {
  const w = 1024;
  const h = 256;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMakranaGround(aCtx, hCtx, rCtx, w, h, 102);

  const ink = (
    fn: (ctx: CanvasRenderingContext2D) => void,
    lw: number,
    col = '#1e2024',
    mode: 'stroke' | 'fill' = 'stroke',
    heightByte = '#666666',
    roughHex = '#262626'
  ) => {
    for (const [ctx, style, wMul] of [
      [aCtx, col, 1.0],
      [hCtx, heightByte, 1.25],
      [rCtx, roughHex, 1.0],
    ] as [CanvasRenderingContext2D, string, number][]) {
      ctx.save();
      ctx.strokeStyle = style;
      ctx.fillStyle = style;
      ctx.lineWidth = lw * wMul;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      fn(ctx);
      if (mode === 'fill') ctx.fill();
      else ctx.stroke();
      ctx.restore();
    }
  };

  // Thin crisp recessed double-line black onyx border lines (matching Photos 1 & 5)
  for (const [y, lw] of [
    [10, 3.2],
    [19, 1.6],
    [h - 19, 1.6],
    [h - 10, 3.2],
  ]) {
    ink(
      (ctx) => {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      },
      lw,
      '#1d1f24'
    );
  }

  // Dense, fluid, overlapping Thuluth Arabic calligraphic script rhythm (8 varied verse segments across 1024px)
  let seed = 9182;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const baseY = h * 0.66;
  const topY = 34;

  // Flowing nested Thuluth baseline ribbons & overlapping cursive swoops
  for (let pass = 0; pass < 2; pass++) {
    const yBase = pass === 0 ? baseY : baseY - 46;
    for (let x = 0; x < w; x += 48 + Math.floor(rand() * 34)) {
      const span = 44 + rand() * 58;
      const dip = (pass === 0 ? 18 : 12) + rand() * 22;
      const rise = 10 + rand() * 24;
      ink(
        (ctx) => {
          ctx.beginPath();
          ctx.moveTo(x, yBase - rise * 0.4);
          ctx.bezierCurveTo(
            x + span * 0.28,
            yBase + dip,
            x + span * 0.72,
            yBase + dip * 0.75,
            x + span,
            yBase - rise
          );
        },
        pass === 0 ? 3.2 : 2.3,
        '#24262b'
      );
    }
  }

  // Dense rhythm of tall tapered vertical Alif / Lam hastae strokes with subtle leftward qalam serif hooks
  for (let x = 14; x < w - 10; x += 14 + Math.floor(rand() * 13)) {
    const hTop = topY + rand() * 32;
    const hBot = baseY + (rand() - 0.35) * 30;
    const lean = (rand() - 0.5) * 9;
    ink(
      (ctx) => {
        ctx.beginPath();
        ctx.moveTo(x - 3.5, hTop + 3.5);
        ctx.lineTo(x + 1, hTop);
        ctx.quadraticCurveTo(x + lean * 0.5, (hTop + hBot) * 0.5, x + lean, hBot);
      },
      2.6 + rand() * 1.1,
      '#23252a'
    );
  }

  // Interlaced calligraphic loops (Waw, Ha, Mim, Ain) & fine Tashkil diacritics filling the upper & lower bands
  for (let i = 0; i < 42; i++) {
    const lx = 12 + rand() * (w - 24);
    const ly = 56 + rand() * (h - 108);
    const r = 6 + rand() * 10;
    const a0 = rand() * Math.PI;
    ink(
      (ctx) => {
        ctx.beginPath();
        ctx.arc(lx, ly, r, a0, a0 + Math.PI * (1.1 + rand() * 0.6));
      },
      2.6,
      '#222429'
    );
  }

  // Fine reed-pen diacritics (fatha/kasra slashes, shadda curls & diamond nuqta dots)
  for (let i = 0; i < 95; i++) {
    const dx = 8 + rand() * (w - 16);
    const dy = 32 + rand() * (h - 62);
    if (i % 3 === 0) {
      ink(
        (ctx) => {
          ctx.beginPath();
          ctx.moveTo(dx - 5, dy + 3);
          ctx.lineTo(dx + 5, dy - 3);
        },
        1.7,
        '#2b2d32'
      );
    } else {
      ink(
        (ctx) => {
          ctx.beginPath();
          ctx.moveTo(dx, dy - 3);
          ctx.lineTo(dx + 3, dy);
          ctx.lineTo(dx, dy + 3);
          ctx.lineTo(dx - 3, dy);
          ctx.closePath();
        },
        1.0,
        '#202227',
        'fill'
      );
    }
  }

  return finalizeSet(aC, hC, rC, 2.4, 1, 1);
}

/**
 * 2. Dense Carnelian & Onyx Pietra Dura Floral Spandrel Arabesque (1024 x 512)
 * Matches reference Photos 1, 2, 4, 5: lush, intricate dark-onyx scrolling arabesque vines
 * studded with delicate carnelian-crimson, warm-ochre & sage lotus buds symmetrically filling the spandrel.
 */
function buildSpandrelArabesque(): OrnamentPbrSet {
  const w = 1024;
  const h = 512;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMakranaGround(aCtx, hCtx, rCtx, w, h, 106);

  const drawInlay = (
    fn: (ctx: CanvasRenderingContext2D) => void,
    col: string,
    mode: 'stroke' | 'fill',
    lw = 3.0,
    heightGray = '#767676',
    roughHex = '#242424'
  ) => {
    for (const [ctx, style, wMul] of [
      [aCtx, col, 1.0],
      [hCtx, heightGray, 1.3],
      [rCtx, roughHex, 1.0],
    ] as [CanvasRenderingContext2D, string, number][]) {
      ctx.save();
      ctx.strokeStyle = style;
      ctx.fillStyle = style;
      ctx.lineWidth = lw * wMul;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      fn(ctx);
      if (mode === 'fill') ctx.fill();
      else ctx.stroke();
      ctx.restore();
    }
  };

  // Thin warm-ochre & black onyx rectangular outer border framing the spandrel (Photos 1 & 5)
  drawInlay((ctx) => { ctx.strokeRect(8, 8, w - 16, h - 16); }, '#8d6d43', 'stroke', 4.5, '#727272');
  drawInlay((ctx) => { ctx.strokeRect(14, 14, w - 28, h - 28); }, '#222429', 'stroke', 2.2, '#686868');

  const drawLotusFlower = (cx: number, cy: number, rad: number, rot: number, mainCol: string) => {
    const angles = [-0.85, -0.42, 0, 0.42, 0.85];
    for (const a of angles) {
      drawInlay(
        (ctx) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot + a);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-rad * 0.36, -rad * 0.42, -rad * 0.28, -rad * 0.95, 0, -rad * 1.15);
          ctx.bezierCurveTo(rad * 0.28, -rad * 0.95, rad * 0.36, -rad * 0.42, 0, 0);
          ctx.closePath();
          ctx.restore();
        },
        mainCol,
        'fill',
        1,
        '#727272',
        '#222222'
      );
    }
    // Delicate onyx calyx & warm gold heart
    drawInlay(
      (ctx) => {
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.22, 0, Math.PI * 2);
      },
      '#c48c3e',
      'fill',
      1,
      '#848484',
      '#202020'
    );
  };

  // Symmetrical lush scrolling dark-onyx arabesque tendrils filling left & right spandrel shoulders!
  for (const sgn of [-1, 1]) {
    const mx = (x: number) => w * 0.5 + sgn * x;

    // Dense interlocking fine lacy Mughal arabesque vine network (Reference Photos 1 & 5)
    drawInlay(
      (ctx) => {
        ctx.beginPath();
        // Primary bold sweeping Mughal arabesque scroll
        ctx.moveTo(mx(16), h * 0.14);
        ctx.bezierCurveTo(mx(88), h * 0.03, mx(152), h * 0.30, mx(230), h * 0.10);
        ctx.bezierCurveTo(mx(310), h * 0.01, mx(390), h * 0.28, mx(332), h * 0.46);
        ctx.bezierCurveTo(mx(286), h * 0.62, mx(425), h * 0.40, mx(466), h * 0.18);

        // Counter-scrolling interlaced secondary vine
        ctx.moveTo(mx(42), h * 0.24);
        ctx.bezierCurveTo(mx(122), h * 0.44, mx(192), h * 0.04, mx(292), h * 0.24);
        ctx.bezierCurveTo(mx(388), h * 0.44, mx(468), h * 0.16, mx(448), h * 0.54);
        ctx.bezierCurveTo(mx(428), h * 0.84, mx(342), h * 0.88, mx(296), h * 0.72);

        // Tertiary spiral curls packing upper shoulder, middle triangle & lower spandrel tip
        ctx.moveTo(mx(140), h * 0.14);
        ctx.bezierCurveTo(mx(175), h * 0.38, mx(245), h * 0.36, mx(268), h * 0.18);
        ctx.moveTo(mx(240), h * 0.36);
        ctx.bezierCurveTo(mx(285), h * 0.54, mx(358), h * 0.54, mx(388), h * 0.32);
        ctx.moveTo(mx(370), h * 0.50);
        ctx.bezierCurveTo(mx(432), h * 0.64, mx(486), h * 0.50, mx(474), h * 0.26);
        ctx.moveTo(mx(362), h * 0.66);
        ctx.bezierCurveTo(mx(325), h * 0.78, mx(398), h * 0.92, mx(466), h * 0.86);
        ctx.moveTo(mx(420), h * 0.58);
        ctx.bezierCurveTo(mx(475), h * 0.68, mx(490), h * 0.82, mx(446), h * 0.94);
        // Tight filigree inner curls
        for (const [cx, cyF, r] of [
          [78, 0.14, 18],
          [164, 0.22, 22],
          [246, 0.16, 20],
          [322, 0.22, 24],
          [408, 0.18, 22],
          [416, 0.44, 24],
          [358, 0.58, 20],
          [442, 0.72, 22],
          [378, 0.80, 18],
        ] as [number, number, number][]) {
          ctx.moveTo(mx(cx + r), h * cyF);
          ctx.arc(mx(cx), h * cyF, r, 0, Math.PI * 1.45);
        }
      },
      '#282a2f',
      'stroke',
      2.4,
      '#6c6c6c'
    );

    // Finer secondary dark-jade botanical offshoots & paired Mughal leaves
    const leaves: [number, number, number][] = [
      [62, 0.12, 0.4],
      [112, 0.26, -0.5],
      [158, 0.12, 0.35],
      [212, 0.28, -0.45],
      [268, 0.12, 0.5],
      [312, 0.34, -0.4],
      [362, 0.14, 0.6],
      [428, 0.28, 1.1],
      [464, 0.42, 1.4],
      [378, 0.54, -0.8],
      [448, 0.68, 0.5],
      [338, 0.76, -0.6],
      [414, 0.84, 0.8],
    ];
    for (const [lx, lyF, rot] of leaves) {
      drawInlay(
        (ctx) => {
          ctx.save();
          ctx.translate(mx(lx), h * lyF);
          ctx.rotate(sgn * rot);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(sgn * 11, -8, sgn * 24, -2);
          ctx.quadraticCurveTo(sgn * 11, 7, 0, 0);
          ctx.closePath();
          ctx.restore();
        },
        '#364a3a',
        'fill',
        1,
        '#767676'
      );
    }

    // Lush carnelian-crimson & warm-ochre Mughal palmette rosettes studded across the spandrel (Photos 1 & 5!)
    const blooms: [number, number, number, number, string][] = [
      [76, 0.15, 13, 0.3, '#8b2f25'],
      [136, 0.18, 15, -0.4, '#a6422c'],
      [196, 0.26, 16, -0.2, '#8b2f25'],
      [252, 0.13, 15, 0.5, '#9a3628'],
      [304, 0.28, 17, -0.3, '#8b2f25'],
      [356, 0.16, 16, 0.4, '#b26832'],
      [422, 0.18, 17, 0.8, '#8b2f25'],
      [462, 0.32, 15, 1.2, '#a6422c'],
      [392, 0.44, 18, -0.6, '#8b2f25'],
      [452, 0.54, 16, 1.4, '#9a3628'],
      [348, 0.60, 15, -0.9, '#a6422c'],
      [412, 0.70, 17, 0.7, '#8b2f25'],
      [464, 0.78, 15, 2.0, '#b26832'],
      [362, 0.82, 14, -1.2, '#8b2f25'],
      [432, 0.90, 13, 1.6, '#a6422c'],
    ];
    for (const [bx, byF, rad, rot, col] of blooms) {
      drawLotusFlower(mx(bx), h * byF, rad, sgn * rot, col);
    }
  }

  // Iconic central carnelian lotus medallion right above the pointed arch apex (Photo 5!)
  drawLotusFlower(w * 0.5, h * 0.22, 24, 0, '#8b2f25');

  return finalizeSet(aC, hC, rC, 2.8, 1, 1);
}

/**
 * 3. Recessed Exterior Wall Paneling Enclosing Miniature Carved Cusped Blind Arches (512 x 768)
 * Matches Photo 5 (orthographic archway & flanking marble wall bays) — eliminates blank flat slabs!
 */
function buildDadoWallPanel(): OrnamentPbrSet {
  const w = 512;
  const h = 768;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMakranaGround(aCtx, hCtx, rCtx, w, h, 104);

  const carve = (
    fn: (ctx: CanvasRenderingContext2D) => void,
    mode: 'fill' | 'stroke',
    hGray: string,
    aTone: string,
    lw = 4,
    rHex = '#606060'
  ) => {
    for (const [ctx, style, wMul] of [
      [hCtx, hGray, 1.0],
      [aCtx, aTone, 0.72],
      [rCtx, rHex, 1.0],
    ] as [CanvasRenderingContext2D, string, number][]) {
      ctx.save();
      ctx.fillStyle = style;
      ctx.strokeStyle = style;
      ctx.lineWidth = Math.max(lw * wMul, 1.4);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      fn(ctx);
      if (mode === 'fill') ctx.fill();
      else ctx.stroke();
      ctx.restore();
    }
  };

  // Stacked rectangular recessed bay + upper cartouche matching Photo 5's exact architectural paneling
  const drawRecessedBox = (x: number, y: number, bw: number, bh: number, withCuspedArch: boolean) => {
    // Raised outer molding frame
    hCtx.fillStyle = '#bababa';
    hCtx.fillRect(x, y, bw, bh);
    // Recessed stepped inner shadow channel
    hCtx.fillStyle = '#565656';
    hCtx.fillRect(x + 18, y + 18, bw - 36, bh - 36);
    // Flat recessed marble bay face
    hCtx.fillStyle = '#7c7c7c';
    hCtx.fillRect(x + 30, y + 30, bw - 60, bh - 60);

    aCtx.fillStyle = 'rgba(130, 118, 104, 0.14)';
    aCtx.fillRect(x + 20, y + 20, bw - 40, bh - 40);

    // Thin double-line recessed molding outline
    carve((ctx) => { ctx.strokeRect(x + 10, y + 10, bw - 20, bh - 20); }, 'stroke', '#646464', 'rgba(84, 76, 68, 0.42)', 2.4, '#444444');

    if (withCuspedArch) {
      const cx = x + bw * 0.5;
      const ax0 = x + 46;
      const ax1 = x + bw - 46;
      const ayBot = y + bh - 44;
      const aySpring = y + bh * 0.42;
      const ayTop = y + 48;

      // Miniature carved multifoil cusped blind arch inside the recessed bay (Photo 5!)
      const archPath = (ctx: CanvasRenderingContext2D) => {
        ctx.beginPath();
        ctx.moveTo(ax0, ayBot);
        ctx.lineTo(ax0, aySpring);
        ctx.quadraticCurveTo(ax0 + 8, aySpring - 38, ax0 + 38, aySpring - 54);
        ctx.quadraticCurveTo(ax0 + 52, aySpring - 92, ax0 + 92, aySpring - 108);
        ctx.quadraticCurveTo(cx - 28, ayTop + 14, cx, ayTop);
        ctx.quadraticCurveTo(cx + 28, ayTop + 14, ax1 - 92, aySpring - 108);
        ctx.quadraticCurveTo(ax1 - 52, aySpring - 92, ax1 - 38, aySpring - 54);
        ctx.quadraticCurveTo(ax1 - 8, aySpring - 38, ax1, aySpring);
        ctx.lineTo(ax1, ayBot);
        ctx.closePath();
      };
      // Recessed interior behind the miniature cusped arch
      carve(archPath, 'fill', '#626262', 'rgba(122, 110, 96, 0.18)', 2, '#686868');
      carve(archPath, 'stroke', '#d4d4d4', 'rgba(218, 210, 198, 0.45)', 9, '#525252');

      // Sculpted bas-relief Shahjahani floral plant inside the cusped blind arch (matching Photo 5's refined relief!)
      const urnY = ayBot - 32;
      // Fluted carved stone vase pedestal + acanthus base leaves
      carve(
        (ctx) => {
          ctx.beginPath();
          ctx.moveTo(cx - 26, urnY + 14);
          ctx.lineTo(cx + 26, urnY + 14);
          ctx.bezierCurveTo(cx + 38, urnY - 4, cx + 34, urnY - 34, cx + 14, urnY - 48);
          ctx.lineTo(cx - 14, urnY - 48);
          ctx.bezierCurveTo(cx - 34, urnY - 34, cx - 38, urnY - 4, cx - 26, urnY + 14);
          ctx.closePath();
        },
        'fill',
        '#c2c2c2',
        'rgba(222, 214, 202, 0.48)',
        2
      );
      // Symmetrical curving stems + carved tulip/poppy blooms & serrated Mughal leaves
      carve(
        (ctx) => {
          ctx.beginPath();
          ctx.moveTo(cx, urnY - 48);
          ctx.lineTo(cx, ayTop + 68);
          for (const sgn of [-1, 1]) {
            ctx.moveTo(cx, urnY - 56);
            ctx.bezierCurveTo(cx + sgn * 36, urnY - 82, cx + sgn * 72, urnY - 126, cx + sgn * 56, ayTop + 142);
            ctx.moveTo(cx, urnY - 110);
            ctx.bezierCurveTo(cx + sgn * 44, urnY - 138, cx + sgn * 62, urnY - 178, cx + sgn * 36, ayTop + 96);
            ctx.moveTo(cx, urnY - 72);
            ctx.quadraticCurveTo(cx + sgn * 54, urnY - 62, cx + sgn * 76, urnY - 94);
          }
        },
        'stroke',
        '#c4c4c4',
        'rgba(146, 136, 122, 0.25)',
        3.5
      );
      // Carved stone relief lotus/lily flower heads along the bouquet tips
      const reliefBlooms: [number, number, number, number][] = [
        [cx, ayTop + 68, 22, 0],
        [cx - 36, ayTop + 96, 18, -0.45],
        [cx + 36, ayTop + 96, 18, 0.45],
        [cx - 56, ayTop + 142, 17, -0.75],
        [cx + 56, ayTop + 142, 17, 0.75],
        [cx - 72, urnY - 94, 15, -1.0],
        [cx + 72, urnY - 94, 15, 1.0],
      ];
      for (const [bx, by, br, brot] of reliefBlooms) {
        carve(
          (ctx) => {
            ctx.save();
            ctx.translate(bx, by);
            ctx.rotate(brot);
            for (const pa of [-0.55, 0, 0.55]) {
              ctx.save();
              ctx.rotate(pa);
              ctx.beginPath();
              ctx.moveTo(0, 6);
              ctx.bezierCurveTo(-br * 0.42, -br * 0.3, -br * 0.32, -br * 0.95, 0, -br * 1.15);
              ctx.bezierCurveTo(br * 0.32, -br * 0.95, br * 0.42, -br * 0.3, 0, 6);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
            ctx.restore();
          },
          'fill',
          '#cecece',
          'rgba(228, 220, 208, 0.55)',
          2
        );
      }
    }
  };

  // Upper rectangular cartouche + main lower cusped-arch blind niche bay (matching Photo 5's exact 2-tier rhythm)
  drawRecessedBox(22, 22, w - 44, 152, false);
  drawRecessedBox(22, 196, w - 44, h - 218, true);

  return finalizeSet(aC, hC, rC, 3.8, 1, 1);
}

/**
 * 4. Architectural Faceted Mughal Qalib-Kari Vault Cells (1024 x 1024)
 * Matches Photos 1 & 2: bold multi-tier carved plaster/marble interlacing ribs enclosing
 * broad faceted diamond, kite & pointed-arch architectural pockets with warm ochre-ivory stone veining
 * and deep planar facet bounce shading (ZERO repetitive dotted wallpaper!).
 */
function buildMuqarnasVault(): OrnamentPbrSet {
  const w = 1024;
  const h = 1024;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  // Warm aged Makrana marble vault ground with rich ochre/cream mineral clouding
  paintMakranaGround(aCtx, hCtx, rCtx, w, h, 122);
  // Soft warm stone block patchwork across the vault surface
  for (let by = 0; by < 8; by++) {
    for (let bx = 0; bx < 8; bx++) {
      const shade = ((bx * 7 + by * 13) % 5) / 4;
      aCtx.fillStyle = shade > 0.5
        ? `rgba(198, 174, 144, ${0.08 + (shade - 0.5) * 0.14})`
        : `rgba(146, 134, 120, ${0.06 + (0.5 - shade) * 0.12})`;
      aCtx.fillRect(bx * 128, by * 128, 128, 128);
    }
  }

  // Broad 4x4 faceted architectural Mughal qalib-kari rib-netted vaults (no tiny dots!)
  const cols = 4;
  const rows = 4;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = (c + (r % 2) * 0.5) * cw;
      const oy = r * ch;

      for (const shift of [0, -w]) {
        const cx = ox + shift + cw * 0.5;
        const cy = oy + ch * 0.5;
        if (cx < -cw || cx > w + cw) continue;

        const top: [number, number] = [cx, cy - ch * 0.5];
        const right: [number, number] = [cx + cw * 0.5, cy];
        const bot: [number, number] = [cx, cy + ch * 0.5];
        const left: [number, number] = [cx - cw * 0.5, cy];
        const apex: [number, number] = [cx, cy - ch * 0.08];

        // 4 subtle ivory-sculpted planar marble facets (relief driven by 8-step POM + raking light, NOT dark brown triangles!)
        const facets: { pts: [number, number][]; aCol: string; hCol: string }[] = [
          // Upper-left facet (catches warm reflected bounce)
          { pts: [top, apex, left], aCol: 'rgba(232, 224, 210, 0.14)', hCol: '#868686' },
          // Upper-right facet (delicate warm ivory shade)
          { pts: [top, right, apex], aCol: 'rgba(152, 136, 118, 0.11)', hCol: '#626262' },
          // Lower-left facet (soft sunlit ivory bounce)
          { pts: [left, apex, bot], aCol: 'rgba(186, 170, 150, 0.09)', hCol: '#747474' },
          // Lower-right facet (soft sculpted stone shadow pocket)
          { pts: [apex, right, bot], aCol: 'rgba(132, 116, 98, 0.13)', hCol: '#505050' },
        ];

        for (const f of facets) {
          aCtx.fillStyle = f.aCol;
          aCtx.beginPath();
          aCtx.moveTo(f.pts[0][0], f.pts[0][1]);
          aCtx.lineTo(f.pts[1][0], f.pts[1][1]);
          aCtx.lineTo(f.pts[2][0], f.pts[2][1]);
          aCtx.closePath();
          aCtx.fill();

          hCtx.fillStyle = f.hCol;
          hCtx.beginPath();
          hCtx.moveTo(f.pts[0][0], f.pts[0][1]);
          hCtx.lineTo(f.pts[1][0], f.pts[1][1]);
          hCtx.lineTo(f.pts[2][0], f.pts[2][1]);
          hCtx.closePath();
          hCtx.fill();
        }

        // Recessed pointed Mughal stalactite niche nestled delicately in lower half of each cell
        const archFn = (ctx: CanvasRenderingContext2D) => {
          ctx.beginPath();
          ctx.moveTo(cx - cw * 0.28, cy + ch * 0.22);
          ctx.quadraticCurveTo(cx - cw * 0.26, cy - ch * 0.14, cx, cy - ch * 0.34);
          ctx.quadraticCurveTo(cx + cw * 0.26, cy - ch * 0.14, cx + cw * 0.28, cy + ch * 0.22);
          ctx.lineTo(cx, cy + ch * 0.42);
          ctx.closePath();
        };
        hCtx.fillStyle = '#484848';
        archFn(hCtx);
        hCtx.fill();
        aCtx.fillStyle = 'rgba(146, 130, 112, 0.08)';
        archFn(aCtx);
        aCtx.fill();

        // Crisp raised architectural ivory plaster qalib-kari ribs framing every kite & arch facet
        const drawRibs = (ctx: CanvasRenderingContext2D, style: string, lw: number) => {
          ctx.strokeStyle = style;
          ctx.lineWidth = lw;
          ctx.lineJoin = 'round';
          // Outer diamond structural rib
          ctx.beginPath();
          ctx.moveTo(top[0], top[1]);
          ctx.lineTo(right[0], right[1]);
          ctx.lineTo(bot[0], bot[1]);
          ctx.lineTo(left[0], left[1]);
          ctx.closePath();
          ctx.stroke();

          // Inner radiating kite facet ribs
          ctx.beginPath();
          ctx.moveTo(top[0], top[1]);
          ctx.lineTo(apex[0], apex[1]);
          ctx.lineTo(bot[0], bot[1]);
          ctx.moveTo(left[0], left[1]);
          ctx.lineTo(apex[0], apex[1]);
          ctx.lineTo(right[0], right[1]);
          ctx.stroke();

          // Pointed arch sub-rib
          archFn(ctx);
          ctx.stroke();
        };

        drawRibs(hCtx, '#f0f0f0', 9.0);
        drawRibs(aCtx, 'rgba(238, 231, 220, 0.78)', 5.5);
        drawRibs(aCtx, 'rgba(132, 118, 102, 0.24)', 1.4);
      }
    }
  }

  return finalizeSet(aC, hC, rC, 3.8, 1, 1);
}

/**
 * 5. Flat Inlaid S-Scroll Arabesque Roofline Parapet Frieze + Fine Kanjura Band (1024 x 256)
 * Matches Photo 1 (image_758cf8.jpg) — replaces chunky rounded battlements immediately!
 */
function buildParapetFrieze(): OrnamentPbrSet {
  const w = 1024;
  const h = 256;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMakranaGround(aCtx, hCtx, rCtx, w, h, 102);

  const drawFrieze = (
    fn: (ctx: CanvasRenderingContext2D) => void,
    col: string,
    mode: 'stroke' | 'fill',
    lw = 3.5
  ) => {
    for (const [ctx, style] of [
      [aCtx, col],
      [hCtx, '#6c6c6c'],
      [rCtx, '#282828'],
    ] as [CanvasRenderingContext2D, string][]) {
      ctx.save();
      ctx.strokeStyle = style;
      ctx.fillStyle = style;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      fn(ctx);
      if (mode === 'fill') ctx.fill();
      else ctx.stroke();
      ctx.restore();
    }
  };

  // Top & bottom crisp inlaid border bands
  for (const y of [16, 30, 186, 200, 240]) {
    drawFrieze((ctx) => { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); }, '#3c322b', 'stroke', 3.2);
  }

  // Upper main band: Repeating interlocking S-scroll & palmette frieze (Photo 1 exact roofline motif!)
  const reps = 16;
  const step = w / reps;
  for (let i = 0; i < reps; i++) {
    const cx = (i + 0.5) * step;
    for (const sgn of [-1, 1]) {
      drawFrieze(
        (ctx) => {
          ctx.beginPath();
          ctx.moveTo(cx + sgn * 3, 174);
          ctx.bezierCurveTo(
            cx + sgn * step * 0.44,
            162,
            cx + sgn * step * 0.46,
            98,
            cx + sgn * step * 0.14,
            88
          );
          ctx.bezierCurveTo(
            cx + sgn * step * 0.36,
            78,
            cx + sgn * step * 0.40,
            42,
            cx + sgn * 4,
            44
          );
        },
        '#5a3026',
        'stroke',
        4.6
      );
    }
    // Central trefoil lotus finial in each S-scroll cartouche
    drawFrieze(
      (ctx) => {
        ctx.beginPath();
        ctx.arc(cx, 66, 6, 0, Math.PI * 2);
      },
      '#8b3526',
      'fill'
    );
    drawFrieze(
      (ctx) => {
        ctx.beginPath();
        ctx.moveTo(cx, 170);
        ctx.lineTo(cx, 108);
      },
      '#282a2e',
      'stroke',
      3.0
    );

    // Lower miniature diamond-and-star cornice band (just below the S-scroll frieze in Photo 1!)
    drawFrieze(
      (ctx) => {
        ctx.beginPath();
        ctx.moveTo(cx, 206);
        ctx.lineTo(cx + step * 0.34, 220);
        ctx.lineTo(cx, 234);
        ctx.lineTo(cx - step * 0.34, 220);
        ctx.closePath();
      },
      '#3a312c',
      'stroke',
      2.6
    );
  }

  return finalizeSet(aC, hC, rC, 2.4, 3, 1);
}

/**
 * 6. Delicate Inlaid Warm Slate-Grey Guldasta Zigzag Chevrons (512 x 512)
 * Matches Reference Photo image_758cf8.jpg: fine, high-frequency 45-degree weathered warm slate-grey (#4a443f)
 * chevron inlay set into honed cream Makrana marble — ZERO harsh black-and-white zebra stripes!
 */
function buildGuldastaChevron(): OrnamentPbrSet {
  const w = 512;
  const h = 512;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMakranaGround(aCtx, hCtx, rCtx, w, h, 98);

  // Fine high-frequency 45-degree vertical zigzag chevron inlay (2.5x finer than Pass 5!)
  const cols = 6;
  const colW = w / cols;
  const pitchY = 32; // 16 delicate chevrons per tile -> crisp stone marquetry!

  for (let c = 0; c < cols; c++) {
    const x0 = c * colW;
    const xm = x0 + colW * 0.5;
    const x1 = x0 + colW;

    for (let y = -pitchY; y < h + pitchY; y += pitchY) {
      const drawZigzag = (ctx: CanvasRenderingContext2D, bandH: number) => {
        ctx.beginPath();
        ctx.moveTo(x0, y + pitchY);
        ctx.lineTo(xm, y + pitchY * 0.42);
        ctx.lineTo(x1, y + pitchY);
        ctx.lineTo(x1, y + pitchY + bandH);
        ctx.lineTo(xm, y + pitchY * 0.42 + bandH);
        ctx.lineTo(x0, y + pitchY + bandH);
        ctx.closePath();
        ctx.fill();
      };

      // Weathered warm slate-grey (#4a443f / #5a524a) with delicate pale ochre edge highlight
      aCtx.fillStyle = (Math.floor(y / pitchY) + c) % 2 === 0 ? '#504942' : '#5e564e';
      drawZigzag(aCtx, 11.5);
      hCtx.fillStyle = '#787878';
      drawZigzag(hCtx, 12.0);
      rCtx.fillStyle = '#383838';
      drawZigzag(rCtx, 11.5);
    }

    // Fine warm-slate hairline separating chevron facets
    aCtx.strokeStyle = 'rgba(78, 70, 62, 0.55)';
    aCtx.lineWidth = 2.0;
    aCtx.beginPath();
    aCtx.moveTo(x0, 0);
    aCtx.lineTo(x0, h);
    aCtx.stroke();
  }

  return finalizeSet(aC, hC, rC, 1.8, 1, 1);
}

/**
 * 7. Hasht-Bihisht Interior Octagonal Inlaid Marble Star Floor (1024 x 1024)
 */
function buildFloorStar(): OrnamentPbrSet {
  const w = 1024;
  const h = 1024;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMakranaGround(aCtx, hCtx, rCtx, w, h, 56);

  const cx = w * 0.5;
  const cy = h * 0.5;

  const drawOct = (ctx: CanvasRenderingContext2D, r: number, rot = Math.PI / 8) => {
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const ang = rot + (i / 8) * Math.PI * 2;
      const px = cx + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  for (const [r, col, lw] of [
    [475, '#3b3c40', 8],
    [452, '#ad967c', 7],
    [350, '#44454a', 6],
    [255, '#8c6b54', 5],
    [238, '#3b3c40', 4],
  ] as [number, string, number][]) {
    aCtx.strokeStyle = col;
    aCtx.lineWidth = lw;
    drawOct(aCtx, r);
    aCtx.stroke();

    hCtx.strokeStyle = '#707070';
    hCtx.lineWidth = lw + 1;
    drawOct(hCtx, r);
    hCtx.stroke();

    rCtx.strokeStyle = '#282828';
    rCtx.lineWidth = lw;
    drawOct(rCtx, r);
    rCtx.stroke();
  }

  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    aCtx.strokeStyle = i % 2 === 0 ? 'rgba(62, 62, 66, 0.55)' : 'rgba(132, 120, 106, 0.35)';
    aCtx.lineWidth = i % 2 === 0 ? 3.5 : 2.0;
    aCtx.beginPath();
    aCtx.moveTo(cx + Math.cos(ang) * 120, cy + Math.sin(ang) * 120);
    aCtx.lineTo(cx + Math.cos(ang) * 475, cy + Math.sin(ang) * 475);
    aCtx.stroke();
  }

  for (const rot of [0, Math.PI / 4]) {
    aCtx.save();
    aCtx.translate(cx, cy);
    aCtx.rotate(rot);
    aCtx.strokeStyle = '#3d3e42';
    aCtx.lineWidth = 6;
    aCtx.strokeRect(-230, -230, 460, 460);
    aCtx.strokeStyle = '#9c7c60';
    aCtx.lineWidth = 3;
    aCtx.strokeRect(-218, -218, 436, 436);
    aCtx.restore();
  }

  return finalizeSet(aC, hC, rC, 1.5, 1, 1);
}

/**
 * 8. Soft Feathery Mediterranean Cypress Sprig Cluster Texture (512 x 512 RGBA)
 */
function buildCypressSprigTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  let seed = 2025;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const cx = w * 0.5;
  const cy = h * 0.54;

  for (let i = 0; i < 195; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * 0.44;
    const x = cx + Math.cos(ang) * rad * w * 0.82;
    const y = cy + Math.sin(ang) * rad * h * 0.96 - (rad < 0.2 ? 12 : 0);
    const distNorm = Math.hypot((x - cx) / (w * 0.42), (y - cy) / (h * 0.46));
    if (distNorm > 1.05) continue;

    const shade = THREE.MathUtils.clamp(0.18 + distNorm * 0.65 + (rand() - 0.5) * 0.24, 0.1, 1.0);
    const r = Math.round(28 + shade * 48);
    const g = Math.round(52 + shade * 68);
    const b = Math.round(28 + shade * 28);

    const tuftLen = 24 + (1.0 - distNorm * 0.45) * 34 + rand() * 18;
    const dirAng = Math.atan2(x - cx, -(y - cy)) * 0.55 + (rand() - 0.5) * 0.5;

    ctx.strokeStyle = `rgb(${r},${g},${b})`;
    ctx.lineWidth = 4.2 + (1.0 - distNorm) * 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    const ex = x + Math.sin(dirAng) * tuftLen;
    const ey = y - Math.cos(dirAng) * tuftLen;
    ctx.lineTo(ex, ey);
    ctx.stroke();

    for (let s = 0; s < 5; s++) {
      const f = 0.25 + (s / 5) * 0.75;
      const sx = x + (ex - x) * f;
      const sy = y + (ey - y) * f;
      for (const side of [-1, 1]) {
        const sAng = dirAng + side * (0.42 + rand() * 0.35);
        const sLen = (1.05 - f * 0.55) * 16 + rand() * 6;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.sin(sAng) * sLen, sy - Math.cos(sAng) * sLen);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 9. Soft Vertical Backlit Water-Sheet & Mist Plume Sprite Texture (256 x 512 RGBA)
 * Replaces sparse white fountain dots with silky architectural Taj Mahal fountain jets!
 */
function buildFountainSheetTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  // Soft vertical water plume core flaring gently upward into aerated mist spray
  for (let i = 0; i < 40; i++) {
    const f = i / 40;
    const y = h * (0.96 - f * 0.88);
    const spread = 14 + Math.pow(f, 0.85) * 78;
    const alpha = Math.sin(Math.pow(f, 0.7) * Math.PI) * 0.14;
    const g = ctx.createRadialGradient(cx, y, 2, cx, y, spread);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha * 1.4})`);
    g.addColorStop(0.55, `rgba(232, 244, 255, ${alpha * 0.65})`);
    g.addColorStop(1, 'rgba(220, 240, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, y, spread, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine sunlit falling water filaments arcing outward from apex
  for (let s = -5; s <= 5; s++) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, h * 0.96);
    ctx.quadraticCurveTo(cx + s * 6, h * 0.16, cx + s * 20, h * 0.94);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Build-time discovery of optional drop-in 2048px WebP ornament plates in public/textures/ornament/
// Supports EITHER single-file color drops (e.g. spandrel_arabesque.webp, calligraphy_frame.webp,
// dado_floral_relief.webp, makrana_marble_ashlar.webp — auto-generating height, Sobel normal & roughness at startup!)
// OR full 4-map PBR sets (*_{albedo,height,normal,roughness}.webp) with ZERO runtime 404 console errors!
const OPTIONAL_ORNAMENT_MAPS = import.meta.glob('/public/textures/ornament/*.webp', {
  query: '?url',
  import: 'default',
}) as Record<string, () => Promise<string>>;

function derivePbrFromColorImage(
  img: HTMLImageElement | HTMLCanvasElement,
  normalStrength = 2.8
): { height: HTMLCanvasElement; normal: HTMLCanvasElement; roughness: HTMLCanvasElement } {
  const w = Math.min(img.width || 1024, 2048);
  const h = Math.min(img.height || 1024, 2048);
  const [srcC, srcCtx] = makeCanvas(w, h);
  srcCtx.drawImage(img, 0, 0, w, h);
  const px = srcCtx.getImageData(0, 0, w, h).data;

  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);
  const hImg = hCtx.createImageData(w, h);
  const rImg = rCtx.createImageData(w, h);

  for (let i = 0; i < px.length; i += 4) {
    const lum = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;
    // Bright marble slightly raised; darker semi-precious inlay / carved grooves slightly recessed
    const hVal = Math.round(THREE.MathUtils.clamp((lum - 0.15) * 1.18, 0.12, 0.96) * 255);
    hImg.data[i] = hVal;
    hImg.data[i + 1] = hVal;
    hImg.data[i + 2] = hVal;
    hImg.data[i + 3] = 255;

    // Polished dark semi-precious inlays (roughness ~0.20) vs honed satin marble (roughness ~0.42)
    const rVal = Math.round(THREE.MathUtils.lerp(0.18, 0.44, THREE.MathUtils.smoothstep(lum, 0.25, 0.82)) * 255);
    rImg.data[i] = rVal;
    rImg.data[i + 1] = rVal;
    rImg.data[i + 2] = rVal;
    rImg.data[i + 3] = 255;
  }
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const nC = heightToNormalCanvas(hC, normalStrength);
  return { height: hC, normal: nC, roughness: rC };
}

function tryUpgradeFromPublic(baseName: string, target: OrnamentPbrSet, normalStrength = 2.8): void {
  const singleKey = `/public/textures/ornament/${baseName}.webp`;
  const albedoKey = `/public/textures/ornament/${baseName}_albedo.webp`;
  const colorResolver = OPTIONAL_ORNAMENT_MAPS[albedoKey] ?? OPTIONAL_ORNAMENT_MAPS[singleKey];
  if (!colorResolver) return;

  const loader = new THREE.TextureLoader();
  const hasExplicit = (suffix: 'height' | 'normal' | 'roughness') =>
    `/public/textures/ornament/${baseName}_${suffix}.webp` in OPTIONAL_ORNAMENT_MAPS;

  const applyCanvas = (tex: THREE.Texture, canvas: HTMLCanvasElement, isColor: boolean) => {
    tex.image = canvas;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
  };

  colorResolver()
    .then((url) => {
      loader.load(url, (loaded) => {
        loaded.colorSpace = THREE.SRGBColorSpace;
        target.albedo.image = loaded.image;
        target.albedo.needsUpdate = true;

        // Auto-generate Sobel normal, height & roughness from dropped color plate if explicit sidecars aren't present
        if (!hasExplicit('height') || !hasExplicit('normal') || !hasExplicit('roughness')) {
          const derived = derivePbrFromColorImage(loaded.image as HTMLImageElement, normalStrength);
          if (!hasExplicit('height')) applyCanvas(target.height, derived.height, false);
          if (!hasExplicit('normal')) applyCanvas(target.normal, derived.normal, false);
          if (!hasExplicit('roughness')) applyCanvas(target.roughness, derived.roughness, false);
        }
      });
    })
    .catch(() => {});

  const loadSidecar = (suffix: 'height' | 'normal' | 'roughness') => {
    const resolver = OPTIONAL_ORNAMENT_MAPS[`/public/textures/ornament/${baseName}_${suffix}.webp`];
    if (!resolver) return;
    resolver()
      .then((url) => {
        loader.load(url, (loaded) => {
          target[suffix].image = loaded.image;
          target[suffix].needsUpdate = true;
        });
      })
      .catch(() => {});
  };
  loadSidecar('height');
  loadSidecar('normal');
  loadSidecar('roughness');
}

/**
 * Injects 8-step Parallax Occlusion Mapping (POM) + self-shadowed depth groove darkening
 * into a MeshPhysicalMaterial's fragment shader using screen-space tangent reconstruction
 * (works on any merged BufferGeometry with zero extra polygons or vertex tangents!).
 */
export function injectParallaxOcclusionMapping(
  shader: THREE.WebGLProgramParametersWithUniforms,
  heightMap: THREE.Texture,
  pomScale = 0.022
): void {
  shader.uniforms.uPomHeightMap = { value: heightMap };
  shader.uniforms.uPomScale = { value: pomScale };

  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform sampler2D uPomHeightMap;
      uniform float uPomScale;

      vec2 computePomUv(vec2 uv, vec3 worldPos, vec3 worldNormal, out float pomCavityAo) {
        vec3 V = normalize(cameraPosition - worldPos);
        vec3 dPdx = dFdx(worldPos);
        vec3 dPdy = dFdy(worldPos);
        vec2 dUdx = dFdx(uv);
        vec2 dUdy = dFdy(uv);

        float det = dUdx.x * dUdy.y - dUdx.y * dUdy.x;
        if (abs(det) < 1e-7) {
          pomCavityAo = 1.0;
          return uv;
        }
        vec3 T = normalize((dPdx * dUdy.y - dPdy * dUdx.y) * sign(det));
        vec3 B = normalize((dPdy * dUdx.x - dPdx * dUdy.x) * sign(det));
        vec3 N = normalize(worldNormal);

        vec3 viewTS = normalize(vec3(dot(V, T), dot(V, B), max(dot(V, N), 0.18)));
        // 8-step Parallax Occlusion Mapping raymarch through heightfield
        const float numLayers = 8.0;
        float layerDepth = 1.0 / numLayers;
        float curLayerDepth = 0.0;
        vec2 deltaUv = (viewTS.xy / max(viewTS.z, 0.25)) * uPomScale / numLayers;

        vec2 curUv = uv;
        float curH = 1.0 - texture2D(uPomHeightMap, curUv).r;

        for (int i = 0; i < 8; i++) {
          if (curLayerDepth >= curH) break;
          curUv -= deltaUv;
          curH = 1.0 - texture2D(uPomHeightMap, curUv).r;
          curLayerDepth += layerDepth;
        }

        // Linear interpolation between final two POM layers for silky depth relief
        vec2 prevUv = curUv + deltaUv;
        float afterD = curH - curLayerDepth;
        float beforeD = (1.0 - texture2D(uPomHeightMap, prevUv).r) - (curLayerDepth - layerDepth);
        float w = clamp(afterD / max(afterD - beforeD, 0.0001), 0.0, 1.0);
        vec2 finalUv = mix(curUv, prevUv, w);

        float finalHeight = texture2D(uPomHeightMap, finalUv).r;
        // Crisp self-shadowed groove darkening in deeply carved recesses
        pomCavityAo = mix(0.76, 1.04, smoothstep(0.25, 0.78, finalHeight));
        return finalUv;
      }`
    )
    .replace(
      '#include <map_fragment>',
      `float vPomAo = 1.0;
      vec2 pomUv = vec2(0.0);
      #ifdef USE_MAP
        pomUv = computePomUv(vMapUv, vTajWorldPos, vTajWorldNormal, vPomAo);
        vec4 sampledDiffuseColor = texture2D(map, pomUv);
        diffuseColor *= sampledDiffuseColor;
        diffuseColor.rgb *= vPomAo;
      #endif`
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `float roughnessFactor = roughness;
      #ifdef USE_ROUGHNESSMAP
        vec4 texelRoughness = texture2D(roughnessMap, pomUv);
        roughnessFactor *= texelRoughness.g;
      #endif`
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#ifdef USE_NORMALMAP_TANGENTSPACE
        vec3 mapN = texture2D(normalMap, pomUv).xyz * 2.0 - 1.0;
        mapN.xy *= normalScale;
        normal = normalize(tbn * mapN);
      #endif`
    );
}

export function createOrnamentPipeline(): OrnamentPipelineBundle {
  const calligraphy = buildCalligraphyFrame();
  const spandrel = buildSpandrelArabesque();
  const dadoWallPanel = buildDadoWallPanel();
  const muqarnasVault = buildMuqarnasVault();
  const parapetFrieze = buildParapetFrieze();
  const guldastaChevron = buildGuldastaChevron();
  const floorStar = buildFloorStar();
  const cypressSprig = buildCypressSprigTexture();
  const fountainSheet = buildFountainSheetTexture();

  // Attempt seamless upgrade from optional 2048px WebP maps in public/textures/ornament/
  // (Supports both single-file color plate drops with auto-Sobel PBR synthesis and explicit 4-map sets!)
  tryUpgradeFromPublic('calligraphy_frame', calligraphy, 2.4);
  tryUpgradeFromPublic('spandrel_arabesque', spandrel, 2.8);
  tryUpgradeFromPublic('dado_floral_relief', dadoWallPanel, 3.6);
  tryUpgradeFromPublic('muqarnas_vault', muqarnasVault, 3.8);
  tryUpgradeFromPublic('makrana_marble_ashlar', floorStar, 1.8);

  const sets = [
    calligraphy,
    spandrel,
    dadoWallPanel,
    muqarnasVault,
    parapetFrieze,
    guldastaChevron,
    floorStar,
  ];

  return {
    calligraphy,
    spandrel,
    dadoWallPanel,
    muqarnasVault,
    parapetFrieze,
    guldastaChevron,
    floorStar,
    cypressSprig,
    fountainSheet,
    dispose: () => {
      for (const s of sets) s.dispose();
      cypressSprig.dispose();
      fountainSheet.dispose();
    },
  };
}
