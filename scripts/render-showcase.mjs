import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, '.world-check', 'showcase-keyframes');
const SHEET_PATH = path.join(ROOT, '.world-check', 'showcase-storyboard.png');
const AUDIO_PATH = path.join(ROOT, '.world-check', 'taj-showcase-audio-master.wav');
const RAW_LOOP_MP4 = path.join(ROOT, '.world-check', 'taj-showcase-raw-overlap.mp4');
const FINAL_MP4 = path.join(ROOT, 'taj-mahal-cinematic-loop.mp4');
const PORT = 4180;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const WIDTH = 1920;
const HEIGHT = 1080;
const LOOP_OVERLAP_SEC = 0.6; // Cross-blend tail 0.6s onto head 0.6s for 100% invisible ripple/bird loop!

const modeArg = process.argv.includes('--full') ? 'full' : 'storyboard';

async function findCachedChromiumExecutable() {
  try {
    const p = chromium.executablePath();
    await fs.access(p);
    return p;
  } catch {
    // fallback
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
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function composeStoryboard(browser, tiles, outPath) {
  const cols = 2;
  const rows = Math.ceil(tiles.length / cols);
  const tileW = 720;
  const tileH = 405;
  const labelH = 26;
  const totalW = cols * tileW;
  const totalH = rows * (tileH + labelH);

  const b64Tiles = await Promise.all(
    tiles.map(async (t) => ({
      label: t.label,
      dataUrl: 'data:image/png;base64,' + (await fs.readFile(t.file)).toString('base64'),
    })),
  );

  const page = await browser.newPage({ viewport: { width: totalW, height: totalH }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html>
  <html><body style="margin:0;background:#0c0e14;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,sans-serif;">
  <canvas id="c" width="${totalW}" height="${totalH}"></canvas>
  <script>
    window.__stitch = async (tiles, cols, tileW, tileH, labelH) => {
      const canvas = document.getElementById('c');
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0c0e14';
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
        ctx.fillStyle = '#f0dec0';
        ctx.font = '600 13px -apple-system, sans-serif';
        ctx.fillText(tiles[i].label, x + 12, y + 17);
        ctx.drawImage(img, x, y + labelH, tileW, tileH);
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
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
  await page.close();
}

async function writeChunk(stream, buf) {
  if (!stream.write(buf)) {
    await new Promise((resolve) => stream.once('drain', resolve));
  }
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
    console.log(`[render-showcase] mode=${modeArg}, Chromium=${executablePath ?? 'default'}`);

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
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    const errors = [];
    page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
    });

    await page.goto(`${BASE_URL}/?showcase=1&q=3`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__WORLD_READY__ === true && Boolean(window.__TAJ_SHOWCASE__), null, {
      timeout: 30000,
    });

    if (modeArg === 'storyboard') {
      const keyframes = [
        { sec: 0.0, name: 'sc01-gate-open.png', label: '01 | 0.0s | Great Gate Shadowed Reveal (Loop Anchor)' },
        { sec: 4.5, name: 'sc02-pool-hawz.png', label: '02 | 4.5s | Low Al-Kawthar Mirror & Hawz Glide' },
        { sec: 9.8, name: 'sc03-portal-entry.png', label: '03 | 9.8s | Crossing Towering South Pishtaq Doorway' },
        { sec: 14.8, name: 'sc04-chamber-jali.png', label: '04 | 14.8s | Inside Hasht-Bihisht Jali & Cenotaphs' },
        { sec: 19.6, name: 'sc05-chamber-dome.png', label: '05 | 19.6s | Inside 24.5m Ribbed Dome & Bronze Lamp' },
        { sec: 22.8, name: 'sc06-pietra-macro.png', label: '06 | 22.8s | Exterior Pietra Dura & Thuluth Macro' },
        { sec: 28.5, name: 'sc07-west-mosque.png', label: '07 | 28.5s | 360° Orbit West Facade & Minarets' },
        { sec: 32.2, name: 'sc08-north-yamuna.png', label: '08 | 32.2s | 360° Orbit North Yamuna Riverfront Mist' },
        { sec: 36.8, name: 'sc09-southeast-dusk.png', label: '09 | 36.8s | 360° Orbit SE Heroic Golden Descent' },
        { sec: 43.9, name: 'sc10-gate-loop-return.png', label: '10 | 43.9s | Great Gate Seamless Loop Return' },
      ];

      const tiles = [];
      for (const kf of keyframes) {
        await page.evaluate((s) => {
          window.__TAJ_SHOWCASE__.setTime(s);
          window.__TAJ_SHOWCASE__.setTime(s);
        }, kf.sec);
        const outFile = path.join(OUT_DIR, kf.name);
        await page.screenshot({ path: outFile, type: 'png' });
        tiles.push({ file: outFile, label: kf.label });
        console.log(`[showcase-storyboard] Captured ${kf.label}`);
      }

      await composeStoryboard(browser, tiles, SHEET_PATH);
      console.log(`[showcase-storyboard] Saved ${SHEET_PATH}`);
    } else {
      // FULL SEAMLESS LOOP RENDER:
      // Step A: Render (duration + 0.6s) frames into an ultra-high-quality intermediate raw MP4
      // Step B: Cross-blend the 0.6s tail [duration .. duration+0.6] onto head [0 .. 0.6] + mux seamless looping audio
      //         -> produces an EXACT 44.0s bt709 yuv420p MP4 where even water ripples & fountain drops loop invisibly!
      const { duration, fps } = await page.evaluate(() => ({
        duration: window.__TAJ_SHOWCASE__.duration,
        fps: window.__TAJ_SHOWCASE__.fps,
      }));
      const overlapFrames = Math.round(LOOP_OVERLAP_SEC * fps);
      const baseFrames = Math.round(duration * fps);
      const totalRenderFrames = baseFrames + overlapFrames;

      console.log(`[render-showcase] Rendering ${totalRenderFrames} frames (${duration}s + ${LOOP_OVERLAP_SEC}s seamless overlap @ ${fps}fps)...`);

      const ffArgs = [
        '-y',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-framerate',
        String(fps),
        '-i',
        'pipe:0',
        '-vf',
        'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
        '-c:v',
        'libx264',
        '-crf',
        '14',
        '-preset',
        'fast',
        '-pix_fmt',
        'yuv420p',
        '-r',
        String(fps),
        RAW_LOOP_MP4,
      ];

      const ffmpeg = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
      let ffErr = '';
      ffmpeg.stderr.on('data', (d) => {
        ffErr += d.toString();
      });

      const cdp = await context.newCDPSession(page);
      const tStart = Date.now();

      for (let frame = 0; frame < totalRenderFrames; frame++) {
        const sec = frame / fps;
        await page.evaluate((s) => {
          window.__TAJ_SHOWCASE__.setTime(s);
        }, sec);
        const { data } = await cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 97,
        });
        await writeChunk(ffmpeg.stdin, Buffer.from(data, 'base64'));

        if (frame % 90 === 0 || frame === totalRenderFrames - 1) {
          const pct = (((frame + 1) / totalRenderFrames) * 100).toFixed(1);
          const elapsedS = (Date.now() - tStart) / 1000;
          const rate = ((frame + 1) / Math.max(0.1, elapsedS)).toFixed(1);
          const etaS = Math.round((totalRenderFrames - frame - 1) / Math.max(0.1, (frame + 1) / elapsedS));
          console.log(`[render-showcase] Frame ${frame + 1}/${totalRenderFrames} (${pct}%) · ${rate} fr/s · ETA ${etaS}s`);
        }
      }

      ffmpeg.stdin.end();
      const code = await new Promise((resolve) => ffmpeg.on('close', resolve));
      if (code !== 0) {
        throw new Error(`ffmpeg intermediate exited with code ${code}:\n${ffErr.slice(-1200)}`);
      }

      // Step B: Seamless loop overlap crossfade (blend [duration..duration+0.6] smoothly into [0..0.6], keep [0.6..duration] untouched!)
      const hasAudio = await fs
        .access(AUDIO_PATH)
        .then(() => true)
        .catch(() => false);

      console.log(`[render-showcase] Finishing seamless ${duration}s loop crossfade & X-optimal bt709 encode (audio=${hasAudio})...`);
      const ov = LOOP_OVERLAP_SEC.toFixed(3);
      const durStr = duration.toFixed(3);
      // [tail] = [duration .. duration+ov] (0..ov), [head] = [0 .. ov] (0..ov), [body] = [ov .. duration]
      // xfade transitions from tail (start of next loop) -> head cleanly across 0..ov!
      // Wait: to keep exact loop alignment (frame 0 = tail at t=duration, transitioning into head at t=ov),
      // blend(tail -> head) over [0..ov], followed seamlessly by body [ov..duration]!
      const filterComplex = [
        `[0:v]trim=start=${durStr}:end=${(duration + LOOP_OVERLAP_SEC).toFixed(3)},setpts=PTS-STARTPTS[tail]`,
        `[0:v]trim=start=0:end=${ov},setpts=PTS-STARTPTS[head]`,
        `[tail][head]blend=all_expr='A*(1-T/${ov})+B*(T/${ov})'[seam]`,
        `[0:v]trim=start=${ov}:end=${durStr},setpts=PTS-STARTPTS[body]`,
        `[seam][body]concat=n=2:v=1:a=0,format=yuv420p[vout]`,
      ].join(';');

      const finalArgs = ['-y', '-i', RAW_LOOP_MP4];
      if (hasAudio) finalArgs.push('-i', AUDIO_PATH);
      finalArgs.push(
        '-filter_complex',
        filterComplex,
        '-map',
        '[vout]',
      );
      if (hasAudio) {
        finalArgs.push('-map', '1:a', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-shortest');
      }
      finalArgs.push(
        '-c:v',
        'libx264',
        '-profile:v',
        'high',
        '-level',
        '4.2',
        '-crf',
        '18',
        '-maxrate',
        '16M',
        '-bufsize',
        '32M',
        '-preset',
        'slow',
        '-pix_fmt',
        'yuv420p',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_range',
        'tv',
        '-r',
        String(fps),
        '-movflags',
        '+faststart',
        FINAL_MP4,
      );

      execFileSync('ffmpeg', finalArgs, { stdio: 'pipe' });
      await fs.rm(RAW_LOOP_MP4, { force: true });
      console.log(`[render-showcase] Done! Encoded seamless loop ${FINAL_MP4} in ${((Date.now() - tStart) / 1000).toFixed(1)}s!`);
    }

    if (errors.length > 0) {
      console.error('[render-showcase] Browser errors detected:', errors);
      process.exitCode = 1;
    }

    await browser.close();
  } finally {
    server.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
