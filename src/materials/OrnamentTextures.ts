import * as THREE from 'three';

export interface OrnamentAtlasTextures {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose(): void;
}

/**
 * Generates a crisp 2048x2048 (1024x1024 per quadrant) zero-asset procedural Mughal ornament atlas:
 * - Albedo (SRGBColorSpace): Museum-calibrated muted Pietra Dura floral spandrel (carnelian,
 *   sage-jade, antique ochre, lapis, umber-onyx), authentic flowing black-marble Thuluth
 *   calligraphy, fine herringbone chevron & trefoil scroll frieze, and carved floral dado relief.
 * - Normal (Tangent-space OpenGL DataTexture): Zero-DC-bias Scharr gradient from synchronized height buffer.
 * - Roughness (Linear): Glossy 0.14 semi-precious inlays vs satin 0.44-0.56 carved Makrana marble.
 */
export function createOrnamentAtlas(): OrnamentAtlasTextures {
  const SIZE = 2048;
  const HALF = SIZE / 2; // 1024px per quadrant!

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = SIZE;
  albedoCanvas.height = SIZE;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = SIZE;
  roughCanvas.height = SIZE;
  const rCtx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = SIZE;
  heightCanvas.height = SIZE;
  const hCtx = heightCanvas.getContext('2d')!;

  // Neutral white base (multiplies over procedural Makrana marble albedo/veining),
  // satin marble roughness (~0.46 -> 118), mid height (128).
  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(0, 0, SIZE, SIZE);
  rCtx.fillStyle = 'rgb(118,118,118)';
  rCtx.fillRect(0, 0, SIZE, SIZE);
  hCtx.fillStyle = 'rgb(128,128,128)';
  hCtx.fillRect(0, 0, SIZE, SIZE);

  const INLAY_ROUGH = 'rgb(36,36,36)'; // ~0.14 mirror-polished semi-precious stone inlay
  const CARVED_ROUGH = 'rgb(142,142,142)'; // ~0.56 carved stone recess

  const strokeAll = (
    drawPath: (ctx: CanvasRenderingContext2D) => void,
    opts: {
      color: string;
      width: number;
      rough?: string;
      heightGray?: number;
      cap?: CanvasLineCap;
      join?: CanvasLineJoin;
    },
  ) => {
    const cap = opts.cap ?? 'round';
    const join = opts.join ?? 'round';

    aCtx.save();
    aCtx.strokeStyle = opts.color;
    aCtx.lineWidth = opts.width;
    aCtx.lineCap = cap;
    aCtx.lineJoin = join;
    aCtx.beginPath();
    drawPath(aCtx);
    aCtx.stroke();
    aCtx.restore();

    rCtx.save();
    rCtx.strokeStyle = opts.rough ?? INLAY_ROUGH;
    rCtx.lineWidth = opts.width;
    rCtx.lineCap = cap;
    rCtx.lineJoin = join;
    rCtx.beginPath();
    drawPath(rCtx);
    rCtx.stroke();
    rCtx.restore();

    const hg = opts.heightGray ?? 116;
    hCtx.save();
    hCtx.strokeStyle = `rgb(${hg},${hg},${hg})`;
    hCtx.lineWidth = opts.width + 1.4;
    hCtx.lineCap = cap;
    hCtx.lineJoin = join;
    hCtx.beginPath();
    drawPath(hCtx);
    hCtx.stroke();
    hCtx.restore();
  };

  const fillAll = (
    drawPath: (ctx: CanvasRenderingContext2D) => void,
    opts: { color: string; rough?: string; heightGray?: number },
  ) => {
    aCtx.save();
    aCtx.fillStyle = opts.color;
    aCtx.beginPath();
    drawPath(aCtx);
    aCtx.fill();
    aCtx.restore();

    rCtx.save();
    rCtx.fillStyle = opts.rough ?? INLAY_ROUGH;
    rCtx.beginPath();
    drawPath(rCtx);
    rCtx.fill();
    rCtx.restore();

    const hg = opts.heightGray ?? 138;
    hCtx.save();
    hCtx.fillStyle = `rgb(${hg},${hg},${hg})`;
    hCtx.beginPath();
    drawPath(hCtx);
    hCtx.fill();
    hCtx.restore();
  };

  // =========================================================================
  // QUADRANT 1: TOP-LEFT (0..1024, 0..1024) -> REFINED PIETRA DURA SPANDREL
  // Gossamer-fine intertwined Mughal spiral scrollwork matching Agra Photo 4!
  // =========================================================================
  {
    const ox = 0;
    const oy = 0;

    // Fine twin inlaid dark-slate & antique-jasper border frame
    const drawRectBorder = (pad: number, lw: number, color: string, hVal: number) => {
      strokeAll((c) => c.rect(ox + pad, oy + pad, HALF - pad * 2, HALF - pad * 2), {
        color,
        width: lw,
        rough: INLAY_ROUGH,
        heightGray: hVal,
        join: 'miter',
      });
    };
    drawRectBorder(18, 6.0, '#2a2623', 102);
    drawRectBorder(34, 4.0, '#9d723c', 114);
    drawRectBorder(46, 2.8, '#302b27', 108);

    const drawSpiralTendril = (
      cx: number,
      cy: number,
      rStart: number,
      rEnd: number,
      turns: number,
      phase: number,
      dirSign: number,
      width: number,
    ) => {
      strokeAll(
        (c) => {
          const steps = 42;
          for (let i = 0; i <= steps; i++) {
            const f = i / steps;
            const ang = phase + dirSign * f * turns * Math.PI * 2;
            const r = rStart + (rEnd - rStart) * f;
            const px = cx + Math.cos(ang) * r;
            const py = cy + Math.sin(ang) * r;
            if (i === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
        },
        { color: '#2b2824', width, rough: INLAY_ROUGH, heightGray: 114 },
      );
    };

    const drawMughalRosette = (
      cx: number,
      cy: number,
      rad: number,
      petalCol: string,
      coreCol: string,
    ) => {
      const petals = 5;
      for (let p = 0; p < petals; p++) {
        const pa = (p / petals) * Math.PI * 2 - Math.PI * 0.5;
        fillAll(
          (c) => {
            const tx = cx + Math.cos(pa) * rad;
            const ty = cy + Math.sin(pa) * rad;
            const sx = -Math.sin(pa) * rad * 0.44;
            const sy = Math.cos(pa) * rad * 0.44;
            c.moveTo(cx, cy);
            c.quadraticCurveTo(cx + Math.cos(pa) * rad * 0.55 + sx, cy + Math.sin(pa) * rad * 0.55 + sy, tx, ty);
            c.quadraticCurveTo(cx + Math.cos(pa) * rad * 0.55 - sx, cy + Math.sin(pa) * rad * 0.55 - sy, cx, cy);
            c.closePath();
          },
          { color: petalCol, rough: INLAY_ROUGH, heightGray: 146 },
        );
      }
      // Fine outline accent & polished gold/lapis center
      fillAll((c) => c.arc(cx, cy, rad * 0.28, 0, Math.PI * 2), {
        color: coreCol,
        rough: INLAY_ROUGH,
        heightGray: 156,
      });
    };

    const drawFineLeaf = (x0: number, y0: number, ang: number, len: number, col = '#41553c') => {
      fillAll(
        (c) => {
          const ex = x0 + Math.cos(ang) * len;
          const ey = y0 + Math.sin(ang) * len;
          const px = -Math.sin(ang) * len * 0.30;
          const py = Math.cos(ang) * len * 0.30;
          c.moveTo(x0, y0);
          c.quadraticCurveTo((x0 + ex) * 0.5 + px, (y0 + ey) * 0.5 + py, ex, ey);
          c.quadraticCurveTo((x0 + ex) * 0.5 - px, (y0 + ey) * 0.5 - py, x0, y0);
          c.closePath();
        },
        { color: col, rough: INLAY_ROUGH, heightGray: 140 },
      );
    };

    const drawHalfArabesque = (mirrorSign: number) => {
      const mx = (xLocal: number) => ox + HALF * 0.5 + mirrorSign * xLocal;
      const my = (yLocal: number) => oy + yLocal;

      // Fine sweeping main arabesque vines tracing gracefully around the pointed Mughal arch
      const vines: Array<Array<[number, number]>> = [
        [
          [16, 330],
          [66, 178],
          [192, 102],
          [346, 114],
          [432, 232],
          [414, 396],
          [442, 590],
          [448, 825],
        ],
        [
          [82, 224],
          [162, 266],
          [268, 220],
          [308, 138],
          [248, 88],
          [174, 128],
        ],
        [
          [232, 116],
          [320, 212],
          [332, 342],
          [388, 428],
          [430, 344],
        ],
        [
          [364, 286],
          [304, 444],
          [352, 594],
          [410, 696],
          [366, 868],
        ],
        [
          [412, 496],
          [462, 418],
          [466, 294],
          [420, 168],
        ],
        [
          [352, 668],
          [314, 782],
          [344, 916],
          [432, 944],
        ],
        [
          [130, 148],
          [94, 96],
          [164, 74],
        ],
      ];

      for (const pts of vines) {
        strokeAll(
          (c) => {
            c.moveTo(mx(pts[0][0]), my(pts[0][1]));
            for (let i = 1; i < pts.length - 1; i++) {
              const cx = mx(pts[i][0]);
              const cy = my(pts[i][1]);
              const nx = mx((pts[i][0] + pts[i + 1][0]) * 0.5);
              const ny = my((pts[i][1] + pts[i + 1][1]) * 0.5);
              c.quadraticCurveTo(cx, cy, nx, ny);
            }
            const last = pts[pts.length - 1];
            c.lineTo(mx(last[0]), my(last[1]));
          },
          { color: '#2b2926', width: 4.2, rough: INLAY_ROUGH, heightGray: 112 },
        );
      }

      // Delicate curled arabesque spiral volutes filling spandrel corners naturally
      const spirals: Array<[number, number, number, number, number]> = [
        [124, 152, 46, 12, 1.35],
        [278, 162, 52, 14, 1.4],
        [384, 156, 44, 12, 1.3],
        [378, 342, 48, 12, 1.4],
        [412, 522, 42, 10, 1.35],
        [376, 742, 46, 12, 1.35],
        [418, 886, 36, 10, 1.25],
      ];
      for (const [sx, sy, r0, r1, turns] of spirals) {
        drawSpiralTendril(mx(sx), my(sy), r0, r1, turns, mirrorSign > 0 ? 0.4 : 2.7, mirrorSign, 3.0);
      }

      // Delicate serrated sage-jade & olive leaves along vines
      const leaves: Array<[number, number, number, number]> = [
        [72, 146, -0.6, 26],
        [152, 118, 0.4, 24],
        [218, 184, 1.1, 25],
        [306, 104, -0.3, 26],
        [356, 188, 0.8, 25],
        [424, 268, 1.3, 27],
        [342, 326, -1.1, 24],
        [388, 456, 0.6, 26],
        [436, 616, 1.4, 26],
        [352, 704, -0.9, 25],
        [404, 824, 0.8, 26],
        [372, 916, -0.5, 24],
      ];
      for (const [lx, ly, ang, len] of leaves) {
        const a = mirrorSign > 0 ? ang : Math.PI - ang;
        drawFineLeaf(mx(lx), my(ly), a, len);
        drawFineLeaf(mx(lx) + Math.cos(a + 0.5) * 6, my(ly) + Math.sin(a + 0.5) * 6, a + 0.65, len * 0.72, '#536446');
      }

      // Muted authentic semi-precious Mughal rosettes (carnelian, burnt ochre, lapis, pale gold)
      const flowers: Array<[number, number, number, string, string]> = [
        [62, 150, 20, '#7c281c', '#b98338'],
        [174, 114, 17, '#a36b2c', '#2a446b'],
        [274, 198, 22, '#78251a', '#c28b3c'],
        [378, 132, 19, '#9f692b', '#78251a'],
        [394, 368, 21, '#7c281c', '#2b476e'],
        [334, 514, 18, '#a46d2e', '#78251a'],
        [418, 728, 20, '#7c281c', '#c28b3c'],
        [368, 902, 18, '#974523', '#2a446b'],
      ];
      for (const [fx, fy, rad, pCol, cCol] of flowers) {
        drawMughalRosette(mx(fx), my(fy), rad, pCol, cCol);
      }
    };

    drawHalfArabesque(1);
    drawHalfArabesque(-1);

    // Refined central Mughal lotus cartouche crest above the arch apex
    const cx = ox + HALF * 0.5;
    const cy = oy + 124;
    fillAll(
      (c) => {
        c.moveTo(cx, cy - 48);
        c.bezierCurveTo(cx + 34, cy - 10, cx + 28, cy + 32, cx, cy + 48);
        c.bezierCurveTo(cx - 28, cy + 32, cx - 34, cy - 10, cx, cy - 48);
        c.closePath();
      },
      { color: '#78261b', rough: INLAY_ROUGH, heightGray: 150 },
    );
    drawMughalRosette(cx, cy + 2, 18, '#b57d32', '#264269');
  }

  // =========================================================================
  // QUADRANT 2: TOP-RIGHT (1024..2048, 0..1024) -> FLOWING BLACK THULUTH CALLIGRAPHY
  // Authentic woven vertical/horizontal Mughal calligraphy in dark slate (zero ladder bars!)
  // =========================================================================
  {
    const ox = HALF;
    const oy = 0;

    // Crisp twin black-onyx & antique-jasper frame borders along left & right edges
    const drawBand = (xLocal: number, w: number, color: string, hVal: number) => {
      fillAll((c) => c.rect(ox + xLocal - w * 0.5, oy, w, HALF), {
        color,
        rough: INLAY_ROUGH,
        heightGray: hVal,
      });
    };
    drawBand(42, 18, '#1a191c', 102);
    drawBand(74, 12, '#9e723a', 114);
    drawBand(98, 9, '#1f1e21', 106);

    drawBand(HALF - 42, 18, '#1a191c', 102);
    drawBand(HALF - 74, 12, '#9e723a', 114);
    drawBand(HALF - 98, 9, '#1f1e21', 106);

    // Subtle inlaid horizontal hairline panel dividers (like real marble slab calligraphy segments in Photo 4)
    for (const dy of [12, HALF * 0.5, HALF - 12]) {
      strokeAll(
        (c) => {
          c.moveTo(ox + 106, oy + dy);
          c.lineTo(ox + HALF - 106, oy + dy);
        },
        { color: '#3b3632', width: 3.5, rough: INLAY_ROUGH, heightGray: 112 },
      );
    }

    // Authentic flowing calligraphic ink ribbon strokes (delicate varied reed-pen weight, no thick horizontal bars!)
    const ink = '#19181a';
    let s = 164812;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    const bandLeft = ox + 132;
    const bandRight = ox + HALF - 132;
    const bandW = bandRight - bandLeft;
    const clusters = 14;
    const clusterH = HALF / clusters;

    for (let r = 0; r < clusters; r++) {
      const yBase = oy + (r + 0.55) * clusterH;

      // 1) Broken organic flowing calligraphic sub-words (2-3 distinct curved ligature sweeps per line!)
      const subWords = 2 + Math.floor(rand() * 2);
      const segW = bandW / subWords;
      for (let w = 0; w < subWords; w++) {
        const wx0 = bandLeft + w * segW + 14 + rand() * 18;
        const wx1 = bandLeft + (w + 1) * segW - 14 - rand() * 18;
        const wy = yBase + (rand() - 0.5) * 14;
        strokeAll(
          (c) => {
            c.moveTo(wx0, wy + 4);
            c.bezierCurveTo(
              wx0 + (wx1 - wx0) * 0.3,
              wy + 16 - rand() * 12,
              wx0 + (wx1 - wx0) * 0.7,
              wy - 10 + rand() * 14,
              wx1,
              wy - 2,
            );
            // Sweeping curved terminal tail
            c.quadraticCurveTo(wx1 + 10, wy + 12, wx1 - 14, wy + 18);
          },
          { color: ink, width: 6.2 + rand() * 2.4, rough: INLAY_ROUGH, heightGray: 100 },
        );
      }

      // 2) Graceful tall vertical alif / lam strokes with slanted reed-pen serifs (signature of Taj Thuluth!)
      const stems = 5 + Math.floor(rand() * 4);
      for (let k = 0; k < stems; k++) {
        const sx = bandLeft + 24 + (k / Math.max(stems - 1, 1)) * (bandW - 48) + (rand() - 0.5) * 32;
        const hStem = 38 + rand() * 34;
        const lean = (rand() - 0.45) * 14;
        const yBot = yBase + 10 - rand() * 12;
        strokeAll(
          (c) => {
            c.moveTo(sx, yBot);
            c.quadraticCurveTo(sx + lean * 0.4, yBot - hStem * 0.5, sx + lean, yBot - hStem);
            c.lineTo(sx + lean - 9, yBot - hStem + 8);
          },
          { color: ink, width: 5.5 + rand() * 2.0, rough: INLAY_ROUGH, heightGray: 98 },
        );
      }

      // 3) Sweeping nested crescent bowls & closed loops (waw / mim / nun / ha shapes)
      for (let b = 0; b < 5; b++) {
        const bx = bandLeft + 34 + rand() * (bandW - 68);
        const by = yBase + (rand() - 0.5) * 36;
        const bw = 22 + rand() * 32;
        const bh = 12 + rand() * 18;
        strokeAll(
          (c) => {
            c.moveTo(bx - bw * 0.55, by - bh * 0.35);
            c.bezierCurveTo(bx - bw * 0.2, by + bh, bx + bw * 0.45, by + bh * 0.9, bx + bw * 0.65, by - bh * 0.5);
          },
          { color: ink, width: 4.8 + rand() * 1.8, rough: INLAY_ROUGH, heightGray: 102 },
        );
      }

      // 4) Fine angled vowel marks (tashkil) & clustered diamond diacritic dots (nuqta)
      for (let d = 0; d < 10; d++) {
        const dx = bandLeft + 26 + rand() * (bandW - 52);
        const dy = yBase - 14 + (rand() - 0.5) * 52;
        if (rand() < 0.58) {
          const dr = 4.2 + rand() * 2.4;
          fillAll(
            (c) => {
              c.moveTo(dx, dy - dr);
              c.lineTo(dx + dr * 1.1, dy);
              c.lineTo(dx, dy + dr);
              c.lineTo(dx - dr * 1.1, dy);
              c.closePath();
            },
            { color: ink, rough: INLAY_ROUGH, heightGray: 104 },
          );
        } else {
          // Fine slanted fatha / kasra accent stroke
          strokeAll(
            (c) => {
              c.moveTo(dx - 9, dy + 4);
              c.lineTo(dx + 9, dy - 4);
            },
            { color: ink, width: 3.4, rough: INLAY_ROUGH, heightGray: 106 },
          );
        }
      }
    }
  }

  // =========================================================================
  // QUADRANT 3: BOTTOM-LEFT (0..1024, 1024..2048)
  // Left sub-panel (0..512): Fine Chevron Herringbone Guldasta Column Inlay
  // Right sub-panel (512..1024): Crisp Trefoil Merlon Scroll Parapet Frieze
  // =========================================================================
  {
    const ox = 0;
    const oy = HALF;
    const subW = HALF / 2; // 512px

    // A) Left sub-panel: Tight, fine black-onyx & marble herringbone chevron (Photo 4!)
    const chevRows = 28;
    const chevH = HALF / chevRows;
    const chevCols = 6;
    const colW = subW / chevCols;
    for (let r = -1; r <= chevRows + 1; r++) {
      const y0 = oy + r * chevH;
      for (let col = 0; col < chevCols; col++) {
        const x0 = ox + col * colW;
        const xMid = x0 + colW * 0.5;
        const x1 = x0 + colW;
        fillAll(
          (c) => {
            c.moveTo(x0, y0);
            c.lineTo(xMid, y0 + chevH * 0.52);
            c.lineTo(x1, y0);
            c.lineTo(x1, y0 + chevH * 0.42);
            c.lineTo(xMid, y0 + chevH * 0.94);
            c.lineTo(x0, y0 + chevH * 0.42);
            c.closePath();
          },
          { color: '#211f1e', rough: INLAY_ROUGH, heightGray: 106 },
        );
      }
    }
    strokeAll(
      (c) => {
        c.moveTo(ox + 5, oy);
        c.lineTo(ox + 5, oy + HALF);
        c.moveTo(ox + subW - 5, oy);
        c.lineTo(ox + subW - 5, oy + HALF);
      },
      { color: '#282420', width: 6, rough: INLAY_ROUGH, heightGray: 102 },
    );

    // B) Right sub-panel (512..1024, 1024..2048): Refined Trefoil Merlon Parapet Frieze (Photo 4!)
    const fx = ox + subW;
    fillAll((c) => c.rect(fx, oy + 44, subW, 22), { color: '#2f1f19', rough: INLAY_ROUGH, heightGray: 104 });
    fillAll((c) => c.rect(fx, oy + 86, subW, 12), { color: '#9c703a', rough: INLAY_ROUGH, heightGray: 114 });
    fillAll((c) => c.rect(fx, oy + HALF - 66, subW, 22), { color: '#2f1f19', rough: INLAY_ROUGH, heightGray: 104 });
    fillAll((c) => c.rect(fx, oy + HALF - 98, subW, 12), { color: '#9c703a', rough: INLAY_ROUGH, heightGray: 114 });

    const motifs = 5;
    const mW = subW / motifs;
    for (let m = 0; m < motifs; m++) {
      const cx = fx + (m + 0.5) * mW;
      const cy = oy + HALF * 0.5;
      strokeAll(
        (c) => {
          c.moveTo(cx - mW * 0.44, cy + 245);
          c.bezierCurveTo(cx - mW * 0.44, cy - 20, cx - mW * 0.16, cy - 170, cx, cy - 260);
          c.bezierCurveTo(cx + mW * 0.16, cy - 170, cx + mW * 0.44, cy - 20, cx + mW * 0.44, cy + 245);
        },
        { color: '#3b2118', width: 9.5, rough: INLAY_ROUGH, heightGray: 96 },
      );
      fillAll(
        (c) => {
          c.moveTo(cx, cy - 156);
          c.bezierCurveTo(cx + 28, cy - 64, cx + 26, cy + 40, cx, cy + 104);
          c.bezierCurveTo(cx - 26, cy + 40, cx - 28, cy - 64, cx, cy - 156);
          c.closePath();
        },
        { color: '#78281c', rough: INLAY_ROUGH, heightGray: 148 },
      );
      for (const sgn of [-1, 1]) {
        fillAll(
          (c) => {
            c.moveTo(cx, cy + 48);
            c.quadraticCurveTo(cx + sgn * 38, cy - 32, cx + sgn * 30, cy + 112);
            c.quadraticCurveTo(cx + sgn * 16, cy + 144, cx, cy + 88);
            c.closePath();
          },
          { color: '#46583e', rough: INLAY_ROUGH, heightGray: 144 },
        );
      }
      strokeAll(
        (c) => {
          c.moveTo(cx, cy + 108);
          c.lineTo(cx, cy + 232);
        },
        { color: '#3b2118', width: 7.0, rough: INLAY_ROUGH, heightGray: 108 },
      );
    }
  }

  // =========================================================================
  // QUADRANT 4: BOTTOM-RIGHT (1024..2048, 1024..2048) -> CARVED MARBLE DADO RELIEF PANEL
  // =========================================================================
  {
    const ox = HALF;
    const oy = HALF;

    strokeAll((c) => c.rect(ox + 28, oy + 28, HALF - 56, HALF - 56), {
      color: '#23201e',
      width: 10,
      rough: INLAY_ROUGH,
      heightGray: 104,
      join: 'miter',
    });
    strokeAll((c) => c.rect(ox + 54, oy + 54, HALF - 108, HALF - 108), {
      color: '#9c6e35',
      width: 6.5,
      rough: INLAY_ROUGH,
      heightGray: 114,
      join: 'miter',
    });
    for (let i = 0; i < 14; i++) {
      const p = 92 + (i / 13) * (HALF - 184);
      for (const [dx, dy] of [
        [p, 41],
        [p, HALF - 41],
        [41, p],
        [HALF - 41, p],
      ]) {
        fillAll((c) => c.arc(ox + dx, oy + dy, 5.5, 0, Math.PI * 2), {
          color: '#7c281c',
          rough: INLAY_ROUGH,
          heightGray: 144,
        });
      }
    }

    // Recessed cusped cartouche background inside carved marble panel
    fillAll(
      (c) => {
        const cx = ox + HALF * 0.5;
        const top = oy + 118;
        const bot = oy + HALF - 102;
        const left = ox + 124;
        const right = ox + HALF - 124;
        c.moveTo(left, bot);
        c.lineTo(left, oy + 332);
        c.quadraticCurveTo(left, oy + 216, cx - 108, oy + 186);
        c.quadraticCurveTo(cx - 34, oy + 168, cx, top);
        c.quadraticCurveTo(cx + 34, oy + 168, cx + 108, oy + 186);
        c.quadraticCurveTo(right, oy + 216, right, oy + 332);
        c.lineTo(right, bot);
        c.closePath();
      },
      { color: '#ece6dc', rough: CARVED_ROUGH, heightGray: 86 },
    );

    const cx = ox + HALF * 0.5;
    const baseY = oy + HALF - 148;

    // Carved bas-relief lotus pedestal
    fillAll(
      (c) => {
        c.moveTo(cx - 88, baseY);
        c.quadraticCurveTo(cx - 108, baseY - 72, cx - 54, baseY - 92);
        c.lineTo(cx + 54, baseY - 92);
        c.quadraticCurveTo(cx + 108, baseY - 72, cx + 88, baseY);
        c.closePath();
      },
      { color: '#faf6ee', rough: 'rgb(92,92,92)', heightGray: 196 },
    );

    const reliefStems: Array<[number, number, number, number]> = [
      [0, -88, 0, -585],
      [-18, -102, -156, -478],
      [18, -102, 156, -478],
      [-30, -112, -242, -338],
      [30, -112, 242, -338],
    ];
    for (const [x0, y0, x1, y1] of reliefStems) {
      strokeAll(
        (c) => {
          c.moveTo(cx + x0, baseY + y0);
          c.quadraticCurveTo(cx + x1 * 0.35, baseY + (y0 + y1) * 0.5, cx + x1, baseY + y1);
        },
        { color: '#fbf7f0', width: 13.0, rough: 'rgb(96,96,96)', heightGray: 186 },
      );
      const fx = cx + x1;
      const fy = baseY + y1;
      for (const sgn of [-1, 0, 1]) {
        fillAll(
          (c) => {
            c.moveTo(fx, fy + 30);
            c.bezierCurveTo(
              fx + sgn * 52 - 18,
              fy - 16,
              fx + sgn * 48 + 18,
              fy - 68,
              fx + sgn * 26,
              fy - 88,
            );
            c.bezierCurveTo(fx + sgn * 8, fy - 46, fx, fy - 12, fx, fy + 30);
            c.closePath();
          },
          { color: '#fffcf5', rough: 'rgb(88,88,88)', heightGray: 214 },
        );
      }
    }

    for (const sgn of [-1, 1]) {
      fillAll(
        (c) => {
          c.moveTo(cx + sgn * 32, baseY - 78);
          c.bezierCurveTo(cx + sgn * 188, baseY - 124, cx + sgn * 266, baseY - 242, cx + sgn * 228, baseY - 328);
          c.bezierCurveTo(cx + sgn * 164, baseY - 228, cx + sgn * 94, baseY - 162, cx + sgn * 32, baseY - 78);
          c.closePath();
        },
        { color: '#faf6ee', rough: 'rgb(96,96,96)', heightGray: 198 },
      );
    }
  }

  // =========================================================================
  // ZERO-DC-BIAS OPENGL TANGENT-SPACE NORMAL MAP VIA 3x3 SCHARR KERNEL
  // =========================================================================
  const hData = hCtx.getImageData(0, 0, SIZE, SIZE).data;
  const normalBytes = new Uint8Array(SIZE * SIZE * 4);
  const strength = 3.6;

  const sampleH = (x: number, y: number): number => {
    const cx = Math.max(0, Math.min(SIZE - 1, x));
    const cy = Math.max(0, Math.min(SIZE - 1, y));
    return hData[(cy * SIZE + cx) * 4] / 255.0;
  };

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (3 * tr + 10 * r + 3 * br - (3 * tl + 10 * l + 3 * bl)) / 16.0;
      const dy = (3 * bl + 10 * b + 3 * br - (3 * tl + 10 * t + 3 * tr)) / 16.0;

      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const dstY = SIZE - 1 - y;
      const idx = (dstY * SIZE + x) * 4;
      normalBytes[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalBytes[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalBytes[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalBytes[idx + 3] = 255;
    }
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.ClampToEdgeWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = 16;
  albedoMap.generateMipmaps = true;
  albedoMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = 16;
  roughnessMap.generateMipmaps = true;
  roughnessMap.needsUpdate = true;

  const normalMap = new THREE.DataTexture(normalBytes, SIZE, SIZE, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.generateMipmaps = true;
  normalMap.anisotropy = 16;
  normalMap.needsUpdate = true;

  return {
    albedoMap,
    normalMap,
    roughnessMap,
    dispose() {
      albedoMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}
