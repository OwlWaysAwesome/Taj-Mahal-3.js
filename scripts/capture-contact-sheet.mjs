import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, '.world-check');
const PORT = 4177;
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function findCachedChromiumExecutable() {
  // Check default playwright first
  try {
    const p = chromium.executablePath();
    await fs.access(p);
    return p;
  } catch {
    // Fall back to cached ms-playwright chromium on macOS/Linux
  }

  const cacheRoots = [
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
    path.join(os.homedir(), '.cache', 'ms-playwright'),
  ];
  for (const root of cacheRoots) {
    try {
      const entries = await fs.readdir(root);
      const chroms = entries
        .filter((e) => e.startsWith('chromium-'))
        .sort()
        .reverse();
      for (const dir of chroms) {
        const candidates = [
          path.join(root, dir, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
          path.join(root, dir, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
          path.join(root, dir, 'chrome-mac-arm64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
          path.join(root, dir, 'chrome-linux', 'chrome'),
        ];
        for (const c of candidates) {
          try {
            await fs.access(c);
            return c;
          } catch {
            // continue
          }
        }
      }
    } catch {
      // continue
    }
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for dev/preview server at ${url}`);
}

async function composeGrid(page, tiles, outPath, cols = 2) {
  const rows = Math.ceil(tiles.length / cols);
  const tileW = 640;
  const tileH = 360;
  const labelH = 26;
  const totalW = cols * tileW;
  const totalH = rows * (tileH + labelH);

  const b64Tiles = await Promise.all(
    tiles.map(async (t) => ({
      label: t.label,
      dataUrl: 'data:image/png;base64,' + (await fs.readFile(t.file)).toString('base64'),
    })),
  );

  await page.setViewportSize({ width: totalW, height: totalH });
  await page.setContent(`<!doctype html>
  <html><body style="margin:0;background:#0e1117;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,sans-serif;">
  <canvas id="c" width="${totalW}" height="${totalH}"></canvas>
  <script>
    window.__stitch = async (tiles, cols, tileW, tileH, labelH) => {
      const canvas = document.getElementById('c');
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0e1117';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < tiles.length; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = col * tileW;
        const y = row * (tileH + labelH);
        const img = new Image();
        img.src = tiles[i].dataUrl;
        await img.decode();
        ctx.fillStyle = '#141923';
        ctx.fillRect(x, y, tileW, labelH);
        ctx.fillStyle = '#e8dec9';
        ctx.font = '600 13px -apple-system, sans-serif';
        ctx.fillText(tiles[i].label, x + 12, y + 17);
        ctx.drawImage(img, x, y + labelH, tileW, tileH);
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, tileW - 1, tileH + labelH - 1);
      }
    };
  </script></body></html>`);

  await page.evaluate(
    ({ b64Tiles, cols, tileW, tileH, labelH }) => window.__stitch(b64Tiles, cols, tileW, tileH, labelH),
    { b64Tiles, cols, tileW, tileH, labelH },
  );
  await page.screenshot({ path: outPath });
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForServer(BASE_URL);
    const executablePath = await findCachedChromiumExecutable();
    console.log('Launching Chromium:', executablePath ?? 'playwright-default');

    const browser = await chromium.launch({
      headless: true,
      executablePath,
      args: [
        '--use-gl=angle',
        '--use-angle=metal',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--enable-unsafe-swiftshader',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    const errors = [];
    page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
    });

    async function captureView(query, filename) {
      const url = `${BASE_URL}/${query}`;
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__WORLD_READY__ === true, null, { timeout: 25000 });
      // Allow 4 extra animation frames for rolling telemetry & post-processing stability
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            let n = 0;
            const step = () => {
              if (++n >= 4) resolve(true);
              else requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          }),
      );
      const outPath = path.join(OUT_DIR, filename);
      await page.screenshot({ path: outPath });
      const metrics = await page.evaluate(() => window.__TAJ_DEBUG__?.getMetrics() ?? null);
      return { outPath, metrics };
    }

    // 1) Primary 6-view Pass 3 Contact Sheet at Golden Hour (t=0.72, Flagship q=3)
    const goldenSpecs = [
      { id: 'wide', query: '?cam=wide&q=3&t=0.72', label: 'WIDE  Great Gate Reveal (q=3, t=0.72)', file: 'cam-wide.png' },
      { id: 'hero', query: '?cam=hero&q=3&t=0.72', label: 'HERO  Hawz Tank Three Quarter (q=3, t=0.72)', file: 'cam-hero.png' },
      { id: 'closeup', query: '?cam=closeup&q=3&t=0.72', label: 'CLOSEUP  Pishtaq Arch Drum Plinth (q=3, t=0.72)', file: 'cam-closeup.png' },
      { id: 'detail', query: '?cam=detail&q=3&t=0.72', label: 'DETAIL  Pietra Dura Ashlar Calligraphy (q=3, t=0.72)', file: 'cam-detail.png' },
      { id: 'seam', query: '?cam=seam&q=3&t=0.72', label: 'SEAM  Waterline Wet Marble & Stairs (q=3, t=0.72)', file: 'cam-seam.png' },
      { id: 'interior', query: '?cam=interior&q=3&t=0.72', label: 'INTERIOR  Hasht-Bihisht Jali & Cenotaphs (q=3, t=0.72)', file: 'cam-interior.png' },
    ];

    const goldenResults = {};
    for (const s of goldenSpecs) {
      const res = await captureView(s.query, s.file);
      goldenResults[s.id] = res.metrics;
      console.log(`Captured golden/${s.id}:`, JSON.stringify(res.metrics));
    }

    // 2) Full 6-view Pass 3 Contact Sheet at Blush-Pink Dawn (t=0.06, Flagship q=3)
    const dawnSpecs = [
      { id: 'wide', query: '?cam=wide&q=3&t=0.06', label: 'WIDE  Great Gate Reveal (q=3, t=0.06 Dawn)', file: 'cam-dawn-wide.png' },
      { id: 'hero', query: '?cam=hero&q=3&t=0.06', label: 'HERO  Hawz Tank Three Quarter (q=3, t=0.06 Dawn)', file: 'cam-dawn-hero.png' },
      { id: 'closeup', query: '?cam=closeup&q=3&t=0.06', label: 'CLOSEUP  Pishtaq Arch Drum Plinth (q=3, t=0.06 Dawn)', file: 'cam-dawn-closeup.png' },
      { id: 'detail', query: '?cam=detail&q=3&t=0.06', label: 'DETAIL  Pietra Dura Ashlar Calligraphy (q=3, t=0.06 Dawn)', file: 'cam-dawn-detail.png' },
      { id: 'seam', query: '?cam=seam&q=3&t=0.06', label: 'SEAM  Waterline Wet Marble & Stairs (q=3, t=0.06 Dawn)', file: 'cam-dawn-seam.png' },
      { id: 'interior', query: '?cam=interior&q=3&t=0.06', label: 'INTERIOR  Hasht-Bihisht Jali & Cenotaphs (q=3, t=0.06 Dawn)', file: 'cam-dawn-interior.png' },
    ];

    const dawnResults = {};
    for (const s of dawnSpecs) {
      const res = await captureView(s.query, s.file);
      dawnResults[s.id] = res.metrics;
      console.log(`Captured dawn/${s.id}:`, JSON.stringify(res.metrics));
    }

    // 3) Cinematic 18-second ?demo Showcase Rail 3-Act Verification Strip
    const demoSpecs = [
      { id: 'act1', query: '?demo&demoU=0.00&q=3', label: 'DEMO ACT 1  Great Gate Blush Dawn (u=0.00)', file: 'demo-act1.png' },
      { id: 'act2', query: '?demo&demoU=0.30&q=3', label: 'DEMO ACT 2  Low Pool Fountain Glide (u=0.30)', file: 'demo-act2.png' },
      { id: 'act3', query: '?demo&demoU=0.90&q=3', label: 'DEMO ACT 3  Hasht-Bihisht Jali Chamber (u=0.90)', file: 'demo-act3.png' },
    ];
    const demoResults = {};
    for (const s of demoSpecs) {
      const res = await captureView(s.query, s.file);
      demoResults[s.id] = res.metrics;
      console.log(`Captured demo/${s.id}:`, JSON.stringify(res.metrics));
    }

    // Run Stageblock Director's Lens audit on Hero view!
    await page.goto(`${BASE_URL}/?cam=hero&q=3&t=0.72`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__WORLD_READY__ === true, null, { timeout: 25000 });
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          let n = 0;
          const step = () => (++n >= 6 ? resolve(true) : requestAnimationFrame(step));
          requestAnimationFrame(step);
        }),
    );
    const stageblockAudit = await page.evaluate(() => window.__stageblock?.audit() ?? null);
    console.log('Stageblock Audit (hero, q=3):', JSON.stringify(stageblockAudit, null, 2));

    // Capture Stageblock ?lens=sheet diagnostic view
    await captureView('?cam=hero&q=3&t=0.72&lens=sheet', 'stageblock-lens-sheet.png');

    // 4) Interactive HUD check (no ?cam param -> HUD visible at starting Great Gate view, plus ?debug)
    await captureView('?q=3&t=0.72&debug=1', 'hud-view.png');

    // Stitch Golden Hour 3x2 contact sheet, Dawn 3x2 contact sheet, and 3-Act Demo strip!
    await composeGrid(
      page,
      goldenSpecs.map((s) => ({ label: s.label, file: path.join(OUT_DIR, s.file) })),
      path.join(OUT_DIR, 'contact-sheet.png'),
      3,
    );
    await composeGrid(
      page,
      dawnSpecs.map((s) => ({ label: s.label, file: path.join(OUT_DIR, s.file) })),
      path.join(OUT_DIR, 'contact-sheet-dawn.png'),
      3,
    );
    await composeGrid(
      page,
      demoSpecs.map((s) => ({ label: s.label, file: path.join(OUT_DIR, s.file) })),
      path.join(OUT_DIR, 'demo-rail-sheet.png'),
      3,
    );

    // Save telemetry JSON
    const report = {
      timestamp: new Date().toISOString(),
      errors,
      goldenResults,
      dawnResults,
      demoResults,
      stageblockAudit,
    };
    await fs.writeFile(path.join(OUT_DIR, 'metrics.json'), JSON.stringify(report, null, 2));
    console.log('Console/Page errors:', errors.length);
    if (errors.length > 0) console.error(errors.join('\n'));

    await browser.close();
  } finally {
    server.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
