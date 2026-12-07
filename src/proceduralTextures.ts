import * as THREE from 'three';

export interface ProceduralTextureSet {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
}

export interface OrnamentTextureBundle {
  calligraphy: ProceduralTextureSet;
  pietraDado: ProceduralTextureSet;
  spandrel: ProceduralTextureSet;
  chevron: ProceduralTextureSet;
  floorStar: ProceduralTextureSet;
  cypressSprig: THREE.CanvasTexture;
  dispose: () => void;
}

function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.8): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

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

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finalizeSet(
  albedoCanvas: HTMLCanvasElement,
  heightCanvas: HTMLCanvasElement,
  roughCanvas: HTMLCanvasElement,
  normalStrength: number,
  repeatX = 1,
  repeatY = 1
): ProceduralTextureSet {
  const normalCanvas = heightToNormalCanvas(heightCanvas, normalStrength);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(repeatX, repeatY);
  albedo.anisotropy = 8;

  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(repeatX, repeatY);
  normal.anisotropy = 8;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(repeatX, repeatY);
  roughness.anisotropy = 8;

  return { albedo, normal, roughness };
}

function paintMarbleBase(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  marbleRoughByte = 104
): void {
  aCtx.fillStyle = '#ddd6ca';
  aCtx.fillRect(0, 0, w, h);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, w, h);

  const rHex = marbleRoughByte.toString(16).padStart(2, '0');
  rCtx.fillStyle = `#${rHex}${rHex}${rHex}`;
  rCtx.fillRect(0, 0, w, h);

  // Subtle flowing Makrana calcite mineral veins
  aCtx.save();
  for (let i = 0; i < 20; i++) {
    const y0 = (i / 20) * h;
    aCtx.beginPath();
    aCtx.moveTo(0, y0);
    for (let x = 0; x <= w; x += w / 10) {
      const wave = Math.sin(x * 0.014 + i * 1.9) * 16 + Math.cos(x * 0.028 - i * 0.8) * 7;
      aCtx.lineTo(x, y0 + wave);
    }
    aCtx.strokeStyle = i % 2 === 0 ? 'rgba(170, 160, 146, 0.13)' : 'rgba(192, 182, 164, 0.10)';
    aCtx.lineWidth = 2.5 + (i % 3) * 2.0;
    aCtx.stroke();
  }
  aCtx.restore();
}

/**
 * 1. Fine Continuous Mughal Kufic & Calligraphic-Rhythm Stone Inlay Frieze (1024 x 256)
 * Framed by razor-thin recessed double-line black onyx borders (~1/3 previous stroke thickness)
 * — reads as refined 17th-century architectural stone inlay rather than marker ink or barcodes.
 */
function buildCalligraphySet(): ProceduralTextureSet {
  const w = 1024;
  const h = 256;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMarbleBase(aCtx, hCtx, rCtx, w, h, 102);

  const strokeInlay = (
    fn: (ctx: CanvasRenderingContext2D) => void,
    lineW: number,
    color = '#2b2d32',
    roughByte = 40
  ) => {
    aCtx.save();
    aCtx.strokeStyle = color;
    aCtx.fillStyle = color;
    aCtx.lineWidth = lineW;
    aCtx.lineCap = 'round';
    aCtx.lineJoin = 'round';
    fn(aCtx);
    aCtx.restore();

    hCtx.save();
    hCtx.strokeStyle = '#6f6f6f';
    hCtx.fillStyle = '#6f6f6f';
    hCtx.lineWidth = lineW + 1.5;
    hCtx.lineCap = 'round';
    hCtx.lineJoin = 'round';
    fn(hCtx);
    hCtx.restore();

    const rh = roughByte.toString(16).padStart(2, '0');
    rCtx.save();
    rCtx.strokeStyle = `#${rh}${rh}${rh}`;
    rCtx.fillStyle = `#${rh}${rh}${rh}`;
    rCtx.lineWidth = lineW;
    rCtx.lineCap = 'round';
    rCtx.lineJoin = 'round';
    fn(rCtx);
    rCtx.restore();
  };

  // Thin recessed double-line black onyx framing borders (1/3 previous thickness!)
  for (const [y, lw, col] of [
    [14, 2.8, '#26282e'],
    [24, 1.4, '#5a4e42'],
    [h - 24, 1.4, '#5a4e42'],
    [h - 14, 2.8, '#26282e'],
  ] as [number, number, string][]) {
    strokeInlay(
      (ctx) => {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      },
      lw,
      col,
      38
    );
  }

  // Refined interlocking architectural Mughal Square-Kufic & braided geometric cartouche inlay frieze
  // (Zero repetitive D-loops or mechanical zigzags — varies gracefully across 8 distinct inlaid geometric phrases!)
  const unit = 128;
  const gTop = 44;
  const gBot = h - 44;
  const gMid = h * 0.5;
  const bandH = gBot - gTop;

  // Delicate outer recessed framing hairlines enclosing the geometric frieze
  strokeInlay(
    (ctx) => {
      ctx.beginPath();
      ctx.moveTo(0, gTop - 6);
      ctx.lineTo(w, gTop - 6);
      ctx.moveTo(0, gBot + 6);
      ctx.lineTo(w, gBot + 6);
      ctx.stroke();
    },
    1.5,
    '#4a453e',
    44
  );

  for (let i = 0; i < w / unit; i++) {
    const ox = i * unit;
    const variant = i % 4;

    // 1. Crisp orthogonal & chamfered Mughal Kufic calligraphic-geometry fretwork (varied per phrase)
    strokeInlay(
      (ctx) => {
        ctx.beginPath();
        // Horizontal architectural Kufic baseline connecting seamlessly across all phrases
        ctx.moveTo(ox, gBot - 14);
        ctx.lineTo(ox + unit, gBot - 14);

        if (variant === 0) {
          // Tall vertical Kufic hastae with upper geometric hook return & central braided knot
          ctx.moveTo(ox + 16, gBot - 14);
          ctx.lineTo(ox + 16, gTop + 10);
          ctx.lineTo(ox + 34, gTop + 10);
          ctx.moveTo(ox + 44, gBot - 14);
          ctx.lineTo(ox + 44, gTop + 34);
          ctx.lineTo(ox + 68, gTop + 34);
          ctx.lineTo(ox + 68, gTop + 10);
          ctx.lineTo(ox + 92, gTop + 10);
          ctx.lineTo(ox + 92, gBot - 38);
          ctx.lineTo(ox + 62, gBot - 38);
          ctx.moveTo(ox + 112, gBot - 14);
          ctx.lineTo(ox + 112, gTop + 14);
        } else if (variant === 1) {
          // Interlaced octagonal Kufic medallion + vertical stems
          ctx.moveTo(ox + 18, gBot - 14);
          ctx.lineTo(ox + 18, gTop + 18);
          ctx.lineTo(ox + 42, gTop + 18);
          ctx.lineTo(ox + 42, gBot - 44);
          ctx.moveTo(ox + 64, gTop + 10);
          ctx.lineTo(ox + 94, gTop + 10);
          ctx.lineTo(ox + 94, gBot - 14);
          ctx.moveTo(ox + 64, gTop + 10);
          ctx.lineTo(ox + 64, gBot - 40);
          ctx.lineTo(ox + 114, gBot - 40);
          ctx.lineTo(ox + 114, gTop + 26);
        } else if (variant === 2) {
          // Stepped geometric Kufic arch with twin flanking vertical spires
          ctx.moveTo(ox + 14, gBot - 14);
          ctx.lineTo(ox + 14, gTop + 8);
          ctx.moveTo(ox + 32, gBot - 14);
          ctx.lineTo(ox + 32, gTop + 38);
          ctx.lineTo(ox + 54, gTop + 16);
          ctx.lineTo(ox + 76, gTop + 38);
          ctx.lineTo(ox + 76, gBot - 14);
          ctx.moveTo(ox + 54, gBot - 14);
          ctx.lineTo(ox + 54, gMid + 8);
          ctx.moveTo(ox + 98, gBot - 14);
          ctx.lineTo(ox + 98, gTop + 12);
          ctx.lineTo(ox + 116, gTop + 12);
          ctx.lineTo(ox + 116, gMid + 4);
        } else {
          // Paired nested geometric Kufic meanders & braided vertical finale
          ctx.moveTo(ox + 20, gBot - 14);
          ctx.lineTo(ox + 20, gTop + 12);
          ctx.lineTo(ox + 52, gTop + 12);
          ctx.lineTo(ox + 52, gMid);
          ctx.lineTo(ox + 36, gMid);
          ctx.lineTo(ox + 36, gTop + 32);
          ctx.moveTo(ox + 72, gBot - 14);
          ctx.lineTo(ox + 72, gTop + 22);
          ctx.lineTo(ox + 104, gTop + 22);
          ctx.lineTo(ox + 104, gBot - 36);
          ctx.lineTo(ox + 88, gBot - 36);
          ctx.moveTo(ox + 118, gBot - 14);
          ctx.lineTo(ox + 118, gTop + 10);
        }
        ctx.stroke();
      },
      2.6,
      '#2c2e33',
      38
    );

    // 2. Subtle geometric Kufic diamond dots & delicate warm sandstone-ochre accent knots
    strokeInlay(
      (ctx) => {
        const diamonds: [number, number][] =
          variant % 2 === 0
            ? [
                [30, gMid - 10],
                [80, gMid + 14],
                [102, gTop + 26],
              ]
            : [
                [30, gMid + 16],
                [79, gMid - 6],
                [106, gTop + 18],
              ];
        for (const [dx, dy] of diamonds) {
          ctx.beginPath();
          ctx.moveTo(ox + dx, dy - 4);
          ctx.lineTo(ox + dx + 4, dy);
          ctx.lineTo(ox + dx, dy + 4);
          ctx.lineTo(ox + dx - 4, dy);
          ctx.closePath();
          ctx.fill();
        }
      },
      1.2,
      '#4f4940',
      42
    );

    // Subtle inlaid divider rosette between alternate Kufic cartouches
    if (variant === 1 || variant === 3) {
      strokeInlay(
        (ctx) => {
          const rx = ox + unit - 4;
          ctx.beginPath();
          ctx.moveTo(rx, gMid - bandH * 0.14);
          ctx.lineTo(rx + 6, gMid);
          ctx.lineTo(rx, gMid + bandH * 0.14);
          ctx.lineTo(rx - 6, gMid);
          ctx.closePath();
          ctx.stroke();
        },
        1.5,
        '#6a5c4c',
        44
      );
    }
  }

  return finalizeSet(aC, hC, rC, 2.0, 1, 1);
}

/**
 * 2. Carved Makrana Marble Bas-Relief Botanical Urn Dado Panel (512 x 768)
 * — ZERO clip-art red/green flower stickers! Low-contrast warm ivory/taupe sculpted stone
 * driven primarily by crisp Sobel tangent-space normal shading & faint antique stone tinting.
 */
function buildPietraDadoSet(): ProceduralTextureSet {
  const w = 512;
  const h = 768;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMarbleBase(aCtx, hCtx, rCtx, w, h, 108);

  // Helper to sculpt raised/recessed bas-relief marble forms primarily via heightfield + subtle stone tone
  const carveRelief = (
    fn: (ctx: CanvasRenderingContext2D) => void,
    mode: 'fill' | 'stroke',
    heightGray: string,
    albedoTone: string,
    lineW = 4,
    roughHex = '#626262'
  ) => {
    hCtx.save();
    hCtx.fillStyle = heightGray;
    hCtx.strokeStyle = heightGray;
    hCtx.lineWidth = lineW;
    hCtx.lineCap = 'round';
    hCtx.lineJoin = 'round';
    fn(hCtx);
    if (mode === 'fill') hCtx.fill();
    else hCtx.stroke();
    hCtx.restore();

    aCtx.save();
    aCtx.fillStyle = albedoTone;
    aCtx.strokeStyle = albedoTone;
    aCtx.lineWidth = Math.max(lineW * 0.72, 1.5);
    aCtx.lineCap = 'round';
    aCtx.lineJoin = 'round';
    fn(aCtx);
    if (mode === 'fill') aCtx.fill();
    else aCtx.stroke();
    aCtx.restore();

    rCtx.save();
    rCtx.fillStyle = roughHex;
    rCtx.strokeStyle = roughHex;
    rCtx.lineWidth = lineW;
    fn(rCtx);
    if (mode === 'fill') rCtx.fill();
    else rCtx.stroke();
    rCtx.restore();
  };

  // Multi-stepped carved marble outer border molding & recessed niche field
  hCtx.fillStyle = '#9c9c9c';
  hCtx.fillRect(18, 18, w - 36, h - 36);
  hCtx.fillStyle = '#626262';
  hCtx.fillRect(48, 48, w - 96, h - 96);
  hCtx.fillStyle = '#787878';
  hCtx.fillRect(62, 62, w - 124, h - 124);

  // Subtle recessed warm-taupe niche stone darkening (low-contrast architectural relief)
  aCtx.fillStyle = 'rgba(136, 126, 112, 0.14)';
  aCtx.fillRect(54, 54, w - 108, h - 108);

  // Fine inlaid hairline marble frame (muted warm slate & antique ochre, never loud)
  carveRelief(
    (ctx) => {
      ctx.strokeRect(34, 34, w - 68, h - 68);
    },
    'stroke',
    '#6a6a6a',
    'rgba(72, 66, 60, 0.55)',
    3.0,
    '#343434'
  );
  carveRelief(
    (ctx) => {
      ctx.strokeRect(42, 42, w - 84, h - 84);
    },
    'stroke',
    '#949494',
    'rgba(148, 134, 114, 0.35)',
    2.0,
    '#4c4c4c'
  );

  // Sculpted Mughal multifoil cusped arch cartouche carved in bas-relief
  const drawCuspedCartouche = (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.moveTo(92, h - 88);
    ctx.lineTo(92, 265);
    // 5-cusp Mughal scalloped arch shoulder up to pointed apex
    ctx.quadraticCurveTo(96, 224, 126, 206);
    ctx.quadraticCurveTo(138, 170, 178, 152);
    ctx.quadraticCurveTo(205, 116, w * 0.5, 98);
    ctx.quadraticCurveTo(w - 205, 116, w - 178, 152);
    ctx.quadraticCurveTo(w - 138, 170, w - 126, 206);
    ctx.quadraticCurveTo(w - 96, 224, w - 92, 265);
    ctx.lineTo(w - 92, h - 88);
    ctx.closePath();
  };
  carveRelief(drawCuspedCartouche, 'stroke', '#c4c4c4', 'rgba(135, 124, 108, 0.22)', 10, '#585858');

  // Sculpted Fluted Mughal Botanical Urn (Guldasta Vase) at base of bas-relief panel
  const cx = w * 0.5;
  const urnY = h - 148;
  carveRelief(
    (ctx) => {
      ctx.beginPath();
      ctx.moveTo(cx - 46, urnY + 34);
      ctx.lineTo(cx + 46, urnY + 34);
      ctx.lineTo(cx + 34, urnY + 14);
      ctx.bezierCurveTo(cx + 68, urnY - 12, cx + 62, urnY - 58, cx + 26, urnY - 78);
      ctx.lineTo(cx + 36, urnY - 96);
      ctx.lineTo(cx - 36, urnY - 96);
      ctx.lineTo(cx - 26, urnY - 78);
      ctx.bezierCurveTo(cx - 62, urnY - 58, cx - 68, urnY - 12, cx - 34, urnY + 14);
      ctx.closePath();
    },
    'fill',
    '#bdbdbd',
    'rgba(222, 215, 203, 0.85)',
    3,
    '#5c5c5c'
  );
  // Carved vertical fluting ribs on the marble urn
  for (const dx of [-34, -18, 0, 18, 34]) {
    carveRelief(
      (ctx) => {
        ctx.beginPath();
        ctx.moveTo(cx + dx * 0.65, urnY - 82);
        ctx.quadraticCurveTo(cx + dx * 1.25, urnY - 34, cx + dx * 0.72, urnY + 12);
      },
      'stroke',
      '#787878',
      'rgba(128, 118, 104, 0.24)',
      3.0
    );
  }

  // Graceful carved bas-relief botanical stems, acanthus leaves & sculpted stone poppies rising from urn
  const stemBaseY = urnY - 94;
  carveRelief(
    (ctx) => {
      ctx.beginPath();
      ctx.moveTo(cx, stemBaseY);
      ctx.lineTo(cx, 206);
    },
    'stroke',
    '#b6b6b6',
    'rgba(130, 122, 108, 0.22)',
    5.5
  );

  for (const sgn of [-1, 1]) {
    // Lower & upper carved S-scroll tendrils
    carveRelief(
      (ctx) => {
        ctx.beginPath();
        ctx.moveTo(cx, stemBaseY - 16);
        ctx.bezierCurveTo(cx + sgn * 84, stemBaseY - 46, cx + sgn * 116, stemBaseY - 122, cx + sgn * 72, stemBaseY - 188);
        ctx.moveTo(cx, stemBaseY - 124);
        ctx.bezierCurveTo(cx + sgn * 62, stemBaseY - 160, cx + sgn * 98, stemBaseY - 224, cx + sgn * 48, 224);
      },
      'stroke',
      '#b2b2b2',
      'rgba(126, 118, 104, 0.20)',
      4.5
    );

    // Sculpted acanthus leaves carved in subtle marble relief
    const leaves: [number, number, number][] = [
      [48, stemBaseY - 48, 0.6],
      [88, stemBaseY - 118, 0.15],
      [62, stemBaseY - 208, -0.35],
      [40, 266, -0.6],
    ];
    for (const [lx, ly, rot] of leaves) {
      carveRelief(
        (ctx) => {
          ctx.save();
          ctx.translate(cx + sgn * lx, ly);
          ctx.rotate(sgn * rot);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(sgn * 26, -16, sgn * 52, -4);
          ctx.quadraticCurveTo(sgn * 24, 15, 0, 0);
          ctx.closePath();
          ctx.restore();
        },
        'fill',
        '#c2c2c2',
        'rgba(186, 178, 164, 0.36)',
        2
      );
    }

    // Carved side stone blossom buds (faint warm sandstone-ivory patina, zero bright paint!)
    for (const [bx, by] of [
      [74, stemBaseY - 196],
      [50, 224],
    ]) {
      carveRelief(
        (ctx) => {
          ctx.beginPath();
          ctx.ellipse(cx + sgn * bx, by, 15, 22, sgn * 0.22, 0, Math.PI * 2);
        },
        'fill',
        '#cbcbcb',
        'rgba(176, 158, 140, 0.32)',
        2,
        '#4c4c4c'
      );
    }
  }

  // Crown sculpted bas-relief lotus blossom at apex of urn composition
  const fy = 192;
  for (const a of [-0.92, -0.46, 0, 0.46, 0.92]) {
    carveRelief(
      (ctx) => {
        ctx.save();
        ctx.translate(cx, fy + 16);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-18, -22, -13, -52, 0, -62);
        ctx.bezierCurveTo(13, -52, 18, -22, 0, 0);
        ctx.closePath();
        ctx.restore();
      },
      'fill',
      '#d4d4d4',
      'rgba(186, 166, 148, 0.28)',
      2,
      '#4a4a4a'
    );
  }

  return finalizeSet(aC, hC, rC, 3.8, 1, 1);
}

/**
 * 3. Ultra-Fine Dense Low-Contrast Carved Filigree Pishtaq Spandrel (1024 x 512)
 * Blends organically into the Makrana marble at mid-distance — subtle antique taupe/ochre stone inlay
 * and delicate carved spiral relief instead of heavy colored graphics.
 */
function buildSpandrelSet(): ProceduralTextureSet {
  const w = 1024;
  const h = 512;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMarbleBase(aCtx, hCtx, rCtx, w, h, 108);

  for (const sgn of [-1, 1]) {
    const drawDenseFiligree = (ctx: CanvasRenderingContext2D) => {
      // Three layered fine interlocking arabesque spirals filling the arch spandrel densely
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + sgn * 24, h * 0.18);
      ctx.bezierCurveTo(w * 0.5 + sgn * 130, h * 0.05, w * 0.5 + sgn * 215, h * 0.36, w * 0.5 + sgn * 320, h * 0.14);
      ctx.bezierCurveTo(w * 0.5 + sgn * 415, h * 0.04, w * 0.5 + sgn * 475, h * 0.34, w * 0.5 + sgn * 410, h * 0.62);
      ctx.bezierCurveTo(w * 0.5 + sgn * 355, h * 0.84, w * 0.5 + sgn * 465, h * 0.90, w * 0.5 + sgn * 494, h * 0.72);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w * 0.5 + sgn * 72, h * 0.12);
      ctx.bezierCurveTo(w * 0.5 + sgn * 168, h * 0.44, w * 0.5 + sgn * 265, h * 0.10, w * 0.5 + sgn * 385, h * 0.36);
      ctx.bezierCurveTo(w * 0.5 + sgn * 470, h * 0.52, w * 0.5 + sgn * 425, h * 0.78, w * 0.5 + sgn * 315, h * 0.86);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w * 0.5 + sgn * 140, h * 0.22);
      ctx.bezierCurveTo(w * 0.5 + sgn * 210, h * 0.08, w * 0.5 + sgn * 285, h * 0.44, w * 0.5 + sgn * 355, h * 0.28);
      ctx.bezierCurveTo(w * 0.5 + sgn * 410, h * 0.16, w * 0.5 + sgn * 462, h * 0.48, w * 0.5 + sgn * 370, h * 0.74);
      ctx.stroke();
    };

    // Subtle low-contrast antique taupe-ochre filigree that catches grazing light via normal relief
    aCtx.strokeStyle = 'rgba(128, 114, 94, 0.42)';
    aCtx.lineWidth = 1.8;
    drawDenseFiligree(aCtx);
    hCtx.strokeStyle = '#9a9a9a';
    hCtx.lineWidth = 3.0;
    drawDenseFiligree(hCtx);
    rCtx.strokeStyle = '#383838';
    rCtx.lineWidth = 2.0;
    drawDenseFiligree(rCtx);

    // Delicate miniature carved stone rosettes & subtle sandstone-ochre inlaid buds
    const buds: [number, number, number][] = [
      [96, 0.14, 8],
      [172, 0.22, 9],
      [252, 0.16, 9],
      [330, 0.24, 10],
      [410, 0.18, 9],
      [452, 0.40, 10],
      [392, 0.56, 9],
      [442, 0.74, 9],
      [345, 0.82, 8],
    ];
    for (const [rx, ryFrac, rad] of buds) {
      const cx = w * 0.5 + sgn * rx;
      const cy = h * ryFrac;
      for (let p = 0; p < 6; p++) {
        const ang = (p / 6) * Math.PI * 2;
        const px = cx + Math.cos(ang) * rad * 0.62;
        const py = cy + Math.sin(ang) * rad * 0.62;
        aCtx.fillStyle = 'rgba(148, 116, 86, 0.36)';
        hCtx.fillStyle = '#a4a4a4';
        rCtx.fillStyle = '#343434';
        for (const ctx of [aCtx, hCtx, rCtx]) {
          ctx.beginPath();
          ctx.arc(px, py, rad * 0.34, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  return finalizeSet(aC, hC, rC, 2.4, 1, 1);
}

/**
 * 4. Fine High-Frequency Herringbone Pietra Dura Inlay (256 x 512, 3x finer repeat!)
 * Muted slate, warm antique amber-ochre & Makrana ivory — eliminates thick zebra-stripe bands!
 */
function buildChevronSet(): ProceduralTextureSet {
  const w = 256;
  const h = 512;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMarbleBase(aCtx, hCtx, rCtx, w, h, 102);

  // High-frequency dense herringbone stone inlay (step = 16px, repeated 22x vertically!)
  const step = 16;
  for (let y = -step; y < h + step; y += step) {
    const isAlt = Math.abs(Math.floor(y / step)) % 2 === 0;
    const drawBand = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      ctx.moveTo(0, y + step * 0.52);
      ctx.lineTo(w * 0.5, y);
      ctx.lineTo(w, y + step * 0.52);
      ctx.lineTo(w, y + step * 0.80);
      ctx.lineTo(w * 0.5, y + step * 0.28);
      ctx.lineTo(0, y + step * 0.80);
      ctx.closePath();
      ctx.fill();
    };
    aCtx.fillStyle = isAlt ? '#4b4d52' : '#967c5a';
    drawBand(aCtx);
    hCtx.fillStyle = '#747474';
    drawBand(hCtx);
    rCtx.fillStyle = '#2c2c2c';
    drawBand(rCtx);
  }

  return finalizeSet(aC, hC, rC, 1.8, 2, 22);
}

/**
 * 5. Hasht-Bihisht Interior Octagonal Inlaid Marble Star Floor (1024 x 1024)
 * Refined low-contrast inlaid sandstone & slate geometric star bands.
 */
function buildFloorStarSet(): ProceduralTextureSet {
  const w = 1024;
  const h = 1024;
  const [aC, aCtx] = makeCanvas(w, h);
  const [hC, hCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);

  paintMarbleBase(aCtx, hCtx, rCtx, w, h, 58);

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

  const rings: [number, string, number][] = [
    [475, '#3b3c40', 8],
    [452, '#ad967c', 7],
    [350, '#44454a', 6],
    [255, '#8c6b54', 5],
    [238, '#3b3c40', 4],
  ];
  for (const [r, col, lw] of rings) {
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
    const x1 = cx + Math.cos(ang) * 120;
    const y1 = cy + Math.sin(ang) * 120;
    const x2 = cx + Math.cos(ang) * 475;
    const y2 = cy + Math.sin(ang) * 475;

    aCtx.strokeStyle = i % 2 === 0 ? 'rgba(62, 62, 66, 0.55)' : 'rgba(132, 120, 106, 0.35)';
    aCtx.lineWidth = i % 2 === 0 ? 3.5 : 2.0;
    aCtx.beginPath();
    aCtx.moveTo(x1, y1);
    aCtx.lineTo(x2, y2);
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

    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.rotate(rot);
    rCtx.strokeStyle = '#282828';
    rCtx.lineWidth = 8;
    rCtx.strokeRect(-230, -230, 460, 460);
    rCtx.restore();
  }

  return finalizeSet(aC, hC, rC, 1.5, 1, 1);
}

/**
 * 6. Soft Feathery Mediterranean Cypress Sprig Cluster Texture (512 x 512 RGBA)
 * Organic rounded evergreen needle clusters (breaks spiky cone silhouette cleanly!).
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

  // Draw dense overlapping feathery botanical needle rosettes forming soft natural foliage clouds
  for (let i = 0; i < 190; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * 0.44;
    // Slight organic oval silhouette (wider soft shoulder, tapered upper crown)
    const x = cx + Math.cos(ang) * rad * w * 0.82;
    const y = cy + Math.sin(ang) * rad * h * 0.96 - (rad < 0.2 ? 12 : 0);
    const distNorm = Math.hypot((x - cx) / (w * 0.42), (y - cy) / (h * 0.46));
    if (distNorm > 1.05) continue;

    // Darker deeper green in core, sunlit olive-emerald near outer feathery sprig tips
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

    // Soft lateral needle sprays around each twig tip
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

export function createOrnamentTextures(): OrnamentTextureBundle {
  const calligraphy = buildCalligraphySet();
  const pietraDado = buildPietraDadoSet();
  const spandrel = buildSpandrelSet();
  const chevron = buildChevronSet();
  const floorStar = buildFloorStarSet();
  const cypressSprig = buildCypressSprigTexture();

  const sets = [calligraphy, pietraDado, spandrel, chevron, floorStar];
  return {
    calligraphy,
    pietraDado,
    spandrel,
    chevron,
    floorStar,
    cypressSprig,
    dispose: () => {
      for (const s of sets) {
        s.albedo.dispose();
        s.normal.dispose();
        s.roughness.dispose();
      }
      cypressSprig.dispose();
    },
  };
}
