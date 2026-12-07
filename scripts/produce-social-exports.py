import argparse
import base64
import functools
import http.server
import math
import shutil
import socketserver
import subprocess
import threading
from pathlib import Path
import importlib.util
from playwright.sync_api import sync_playwright

_ed_spec = importlib.util.spec_from_file_location(
    "produce_editorial_submission",
    Path(__file__).resolve().parent / "produce-editorial-submission.py",
)
_ed_mod = importlib.util.module_from_spec(_ed_spec)
_ed_spec.loader.exec_module(_ed_mod)
generate_golden_dusk_soundtrack = _ed_mod.generate_golden_dusk_soundtrack

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
EDITORIAL_DIR = ROOT / "editorial-submission"
SOCIAL_DIR = EDITORIAL_DIR / "social-ready"
ARCHIVAL_16X9 = EDITORIAL_DIR / "taj-mahal-golden-dusk-editorial.mp4"
FRAMES_9X16_DIR = SOCIAL_DIR / "_frames_9x16_tmp"

GOLDEN_DUSK_T = 0.725
FPS = 60


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_static_server(directory: Path):
    handler = functools.partial(QuietHandler, directory=str(directory))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / max(edge1 - edge0, 1e-6)))
    return t * t * (3.0 - 2.0 * t)


def ease_in_out_sine(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 0.5 - 0.5 * math.cos(math.pi * t)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def lerp3(a, b, t: float):
    return (lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t))


# ---------------------------------------------------------------------------
# Native 9:16 Vertical Cinema Choreography (1080x1920 @ 60fps, 20.00s exact)
# - Purpose-built vertical lenses so minarets, dome, pool mirror & Great Gate
#   arch fill the phone screen edge-to-edge without any side-crop loss.
# - ZERO black Frame 0 (instant visual hook for Reels / TikTok / Shorts covers!)
# - Constant-momentum 60fps camera motion (0.85 linear + 0.15 sine cushion)
# ---------------------------------------------------------------------------
VERTICAL_SHOTS = [
    {"name": "vshot01_threshold", "dur": 3.50, "dissolve_next": 0.00, "fade_in": 0.00, "fade_out": 0.00},
    {"name": "vshot02_mirror",    "dur": 3.60, "dissolve_next": 0.45, "fade_in": 0.00, "fade_out": 0.00},
    {"name": "vshot03_ornament",  "dur": 3.45, "dissolve_next": 0.50, "fade_in": 0.00, "fade_out": 0.00},
    {"name": "vshot04_sanctum",   "dur": 3.70, "dissolve_next": 0.00, "fade_in": 0.00, "fade_out": 0.00},
    {"name": "vshot05_crown",     "dur": 3.55, "dissolve_next": 0.45, "fade_in": 0.00, "fade_out": 0.00},
    {"name": "vshot06_finale",    "dur": 3.60, "dissolve_next": 0.00, "fade_in": 0.00, "fade_out": 0.55},
]
# Total exact duration: 21.40s - 1.40s dissolves = EXACTLY 20.00s (1,200 frames @ 60fps)


def eval_vertical_shot_pose(shot_idx: int, u: float):
    s = 0.85 * u + 0.15 * ease_in_out_sine(u)

    if shot_idx == 0:
        # Shot 1: Instant-hook Great Gate symmetrical vertical push-in
        pos = lerp3((0.0, 2.65, 175.8), (0.0, 2.82, 168.0), s)
        tgt = lerp3((0.0, 24.5, 0.0), (0.0, 25.8, 0.0), s)
        fov = lerp(61.5, 59.0, s)
        return pos, tgt, fov
    elif shot_idx == 1:
        # Shot 2: Full vertical Al-Kawthar pool mirror glide (sky + monument + full reflection)
        pos = lerp3((2.65, 1.12, 145.5), (2.25, 1.36, 132.5), s)
        tgt = lerp3((-0.12, 14.2, 12.0), (-0.18, 16.0, 10.5), s)
        fov = lerp(64.0, 62.2, s)
        return pos, tgt, fov
    elif shot_idx == 2:
        # Shot 3: Towering vertical crane rise across pishtaq vault, calligraphy & chhatri
        pos = lerp3((21.5, 11.4, 67.5), (24.0, 16.6, 72.2), s)
        tgt = lerp3((-0.8, 25.2, 14.0), (-1.2, 30.8, 11.5), s)
        fov = lerp(57.8, 58.8, s)
        return pos, tgt, fov
    elif shot_idx == 3:
        # Shot 4: Reverent vertical glide inside Hasht-Bihisht sanctum (cenotaphs + soaring vault)
        pos = lerp3((0.96, 9.48, 4.94), (-0.86, 9.54, 4.82), s)
        tgt = lerp3((-0.55, 11.15, -0.55), (-0.60, 11.35, -0.55), s)
        fov = lerp(72.0, 71.0, s)
        return pos, tgt, fov
    elif shot_idx == 4:
        # Shot 5: Constant-angular-velocity telephoto orbit around Amrud dome & bronze finial
        ang = lerp(math.radians(-24.0), math.radians(-8.0), s)
        rad = lerp(92.0, 94.2, s)
        pos = (math.sin(ang) * rad, lerp(43.2, 46.8, s), math.cos(ang) * rad)
        tgt = (0.0, lerp(54.2, 55.0, s), 0.0)
        fov = lerp(50.2, 49.0, s)
        return pos, tgt, fov
    else:
        # Shot 6: Majestic vertical Golden Dusk pull-back across full Charbagh complex (stays cleanly ahead of Great Gate!)
        pos = lerp3((-18.5, 17.5, 134.0), (-25.5, 25.5, 152.0), s)
        tgt = lerp3((-1.8, 25.8, 2.5), (-2.6, 27.2, 0.0), s)
        fov = lerp(63.8, 65.2, s)
        return pos, tgt, fov


def compose_vertical_proof_sheet(context, items, out_file: Path, tile_size=(360, 640)):
    cols = len(items)
    tile_w, tile_h = tile_size
    pad = 16
    header_h = 34
    banner_h = 58
    total_w = pad * (cols + 1) + tile_w * cols
    total_h = banner_h + pad * 2 + tile_h + header_h

    tiles_html = ""
    for img_path, label in items:
        b64 = base64.b64encode(img_path.read_bytes()).decode("ascii")
        tiles_html += f"""
          <div class="tile">
            <div class="label">{label}</div>
            <img src="data:image/png;base64,{b64}" width="{tile_w}" height="{tile_h}" />
          </div>
        """

    comp_page = context.new_page()
    comp_page.set_viewport_size({"width": total_w, "height": total_h})
    comp_page.set_content(
        f"""
        <!doctype html>
        <html>
          <head>
            <style>
              body {{ margin: 0; background: #0b0d12; color: #f3ece2; font-family: -apple-system, sans-serif; }}
              .banner {{
                height: {banner_h}px; display: flex; align-items: center; justify-content: space-between;
                padding: 0 {pad + 4}px; border-bottom: 1px solid #232734; background: #0f1219;
              }}
              .banner-title {{ font-family: Georgia, serif; font-size: 20px; letter-spacing: 0.14em; text-transform: uppercase; }}
              .banner-sub {{ font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #c9a77c; }}
              .grid {{
                padding: {pad}px; display: grid;
                grid-template-columns: repeat({cols}, {tile_w}px); gap: {pad}px;
              }}
              .tile {{ background: #141720; border: 1px solid #262b38; border-radius: 6px; overflow: hidden; }}
              .label {{
                height: {header_h}px; line-height: {header_h}px; padding: 0 10px;
                font-size: 11px; font-weight: 600; color: #e6dac8; background: #10131b;
                white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
              }}
              img {{ display: block; }}
            </style>
          </head>
          <body>
            <div class="banner">
              <div class="banner-title">The Taj Mahal · Native 9:16 Vertical Cut</div>
              <div class="banner-sub">1080 × 1920 · 60fps · Rec.709 · Reels / TikTok / Shorts</div>
            </div>
            <div class="grid">{tiles_html}</div>
          </body>
        </html>
        """,
        wait_until="load",
    )
    comp_page.screenshot(path=str(out_file), type="png")
    comp_page.close()


def export_social_16x9():
    """
    Produces a pristine social-media-ready 16:9 delivery master (YouTube / X / LinkedIn):
      - Converts full-range JPEG-sourced yuvj420p (bt470bg) -> strict TV-range yuv420p Rec.709 (bt709)
      - Trims the opening 0.50s black fade-in so Frame 0 is an instant full-brightness visual hook!
      - Caps bitrate to social-optimal ~14 Mbps (CRF 18, maxrate 16M, bufsize 32M, 2s GOP) -> ~30-35 MB
      - Loudness-normalizes stereo AAC 48kHz audio to -14 LUFS / -1.5 dBTP with gentle 0.18s audio fade-in
    """
    SOCIAL_DIR.mkdir(parents=True, exist_ok=True)
    if not ARCHIVAL_16X9.exists():
        raise FileNotFoundError(f"Missing archival 16:9 master: {ARCHIVAL_16X9}")

    out_16x9 = SOCIAL_DIR / "taj-mahal-golden-dusk-16x9.mp4"
    cmd = [
        "ffmpeg",
        "-y",
        "-ss",
        "0.50",
        "-i",
        str(ARCHIVAL_16X9),
        "-vf",
        "scale=in_range=full:out_range=tv:in_color_matrix=bt470bg:out_color_matrix=bt709,"
        "format=yuv420p,"
        "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709",
        "-af",
        "afade=t=in:st=0:d=0.18,loudnorm=I=-14:TP=-1.5:LRA=11",
        "-c:v",
        "libx264",
        "-profile:v",
        "high",
        "-level:v",
        "4.2",
        "-preset",
        "slow",
        "-crf",
        "18",
        "-maxrate",
        "16M",
        "-bufsize",
        "32M",
        "-g",
        "120",
        "-r",
        str(FPS),
        "-pix_fmt",
        "yuv420p",
        "-color_range",
        "tv",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        str(out_16x9),
    ]
    print(f"[social 16:9] Encoding Rec.709 web-optimized 1080p60 -> {out_16x9}")
    subprocess.run(cmd, check=True)
    audit_video(out_16x9, "16:9 Social Master")


def preview_9x16(base_url: str):
    """Shoots 6 mid-shot vertical keyframes into a quick 9:16 framing contact sheet."""
    SOCIAL_DIR.mkdir(parents=True, exist_ok=True)
    tmp = SOCIAL_DIR / "_preview_9x16_tmp"
    tmp.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=["--enable-webgl", "--ignore-gpu-blocklist", "--use-gl=angle"],
        )
        context = browser.new_context(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
        page = context.new_page()
        page.goto(f"{base_url}/?cinema=1&q=3&t={GOLDEN_DUSK_T}", wait_until="domcontentloaded")
        page.wait_for_function("() => window.__WORLD_READY__ === true", timeout=45000)

        items = []
        for si, shot in enumerate(VERTICAL_SHOTS):
            # Preview u=0.0 for Shot 1 (Frame 0 hook!), u=1.0 for Shot 6 (end of pull-back!), u=0.5 for Shots 2..5
            u = 0.0 if si == 0 else (1.0 if si == 5 else 0.5)
            (px, py, pz), (tx, ty, tz), fov = eval_vertical_shot_pose(si, u)
            payload = {
                "px": px, "py": py, "pz": pz,
                "tx": tx, "ty": ty, "tz": tz,
                "fov": fov, "timeOfDay": GOLDEN_DUSK_T,
                "elapsedSec": 1.0 + si * 3.2, "fade": 0.0,
            }
            page.evaluate("(p) => window.__CINEMA_DIRECTOR__.renderFrame(p)", payload)
            page.evaluate("(p) => window.__CINEMA_DIRECTOR__.renderFrame(p)", payload)
            data_url = page.evaluate(
                "(p) => window.__CINEMA_DIRECTOR__.captureFrameDataUrl(p, 'image/png', 1.0)",
                payload,
            )
            img_path = tmp / f"vpreview_{si}.png"
            img_path.write_bytes(base64.b64decode(data_url.split(",", 1)[1]))
            items.append((img_path, f"S{si+1}: {shot['name']} (u={u:.1f})"))

        proof_path = SOCIAL_DIR / "preview-9x16-framing.png"
        compose_vertical_proof_sheet(context, items, proof_path)
        browser.close()

    shutil.rmtree(tmp, ignore_errors=True)
    print(f"[preview 9:16] Saved framing proof -> {proof_path}")


def export_social_9x16(base_url: str):
    """
    Renders a native 1080x1920 (9:16) 60fps vertical social master (Instagram Reels / TikTok / YouTube Shorts):
      - Native 1080x1920 GPU-flushed Three.js capture (ZERO cropping, ZERO black frames, ZERO text)
      - Strict TV-range yuv420p Rec.709 (bt709), H.264 High L4.2, ~14 Mbps, 2s GOP, +faststart
      - Stereo AAC 48kHz loudness-normalized to -14 LUFS / -1.5 dBTP
    """
    SOCIAL_DIR.mkdir(parents=True, exist_ok=True)
    if FRAMES_9X16_DIR.exists():
        shutil.rmtree(FRAMES_9X16_DIR)
    FRAMES_9X16_DIR.mkdir(parents=True, exist_ok=True)

    shot_meta = []
    cursor_frame = 0
    for si, shot in enumerate(VERTICAL_SHOTS):
        n_frames = int(round(shot["dur"] * FPS))
        dissolve_frames = int(round(shot["dissolve_next"] * FPS))
        shot_meta.append({
            "idx": si,
            "name": shot["name"],
            "n_frames": n_frames,
            "start_frame": cursor_frame,
            "dissolve_frames": dissolve_frames,
            "fade_in": shot["fade_in"],
            "fade_out": shot["fade_out"],
            "dur": shot["dur"],
        })
        cursor_frame += n_frames - dissolve_frames

    total_frames = cursor_frame
    total_dur = total_frames / FPS
    print(f"[social 9:16] Timeline: {total_frames} exact frames @ {FPS}fps = {total_dur:.2f}s (native 1080x1920!)")

    wav_path = SOCIAL_DIR / "_score_9x16_tmp.wav"
    generate_golden_dusk_soundtrack(wav_path, total_dur)

    shot_clips = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=["--enable-webgl", "--ignore-gpu-blocklist", "--use-gl=angle"],
        )
        context = browser.new_context(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        page.goto(f"{base_url}/?cinema=1&q=3&t={GOLDEN_DUSK_T}", wait_until="domcontentloaded")
        page.wait_for_function("() => window.__WORLD_READY__ === true", timeout=45000)

        for meta in shot_meta:
            si = meta["idx"]
            n_frames = meta["n_frames"]
            shot_dir = FRAMES_9X16_DIR / meta["name"]
            shot_dir.mkdir(parents=True, exist_ok=True)
            print(f"[social 9:16] Capturing {meta['name']} ({n_frames} frames @ 1080x1920 60fps)...")

            for fi in range(n_frames):
                u = fi / max(n_frames - 1, 1)
                (px, py, pz), (tx, ty, tz), fov = eval_vertical_shot_pose(si, u)

                sec_in_shot = fi / FPS
                fade = 0.0
                if meta["fade_in"] > 0 and sec_in_shot < meta["fade_in"]:
                    fade = max(fade, 1.0 - smoothstep(0.0, meta["fade_in"], sec_in_shot))
                if meta["fade_out"] > 0 and sec_in_shot > meta["dur"] - meta["fade_out"]:
                    fade = max(fade, smoothstep(meta["dur"] - meta["fade_out"], meta["dur"], sec_in_shot))

                global_sim_t = 0.5 + (meta["start_frame"] + fi) / FPS
                payload = {
                    "px": px, "py": py, "pz": pz,
                    "tx": tx, "ty": ty, "tz": tz,
                    "fov": fov, "timeOfDay": GOLDEN_DUSK_T,
                    "elapsedSec": global_sim_t, "fade": fade,
                }
                if fi == 0:
                    page.evaluate("(p) => window.__CINEMA_DIRECTOR__.renderFrame(p)", payload)
                    page.evaluate("(p) => window.__CINEMA_DIRECTOR__.renderFrame(p)", payload)

                data_url = page.evaluate(
                    "(p) => window.__CINEMA_DIRECTOR__.captureFrameDataUrl(p, 'image/jpeg', 0.96)",
                    payload,
                )
                jpg_bytes = base64.b64decode(data_url.split(",", 1)[1])
                if fade < 0.88 and len(jpg_bytes) < 28000:
                    print(f"  [retry] frame {fi} looked small ({len(jpg_bytes)}B), re-rendering...")
                    data_url = page.evaluate(
                        "(p) => window.__CINEMA_DIRECTOR__.captureFrameDataUrl(p, 'image/jpeg', 0.96)",
                        payload,
                    )
                    jpg_bytes = base64.b64decode(data_url.split(",", 1)[1])

                (shot_dir / f"frame_{fi:04d}.jpg").write_bytes(jpg_bytes)

            # Encode intermediate clip with proper full->tv Rec.709 conversion right at ingest!
            clip_mp4 = FRAMES_9X16_DIR / f"{meta['name']}.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-y",
                    "-framerate", str(FPS),
                    "-i", str(shot_dir / "frame_%04d.jpg"),
                    "-vf",
                    "scale=in_range=full:out_range=tv:in_color_matrix=bt470bg:out_color_matrix=bt709,"
                    "format=yuv420p,"
                    "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709",
                    "-c:v", "libx264", "-crf", "10", "-preset", "fast",
                    "-pix_fmt", "yuv420p",
                    "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                    str(clip_mp4),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            shot_clips.append((clip_mp4, meta))

        browser.close()
        if errors:
            print("9:16 ERRORS:", errors)
        else:
            print("ZERO CONSOLE/WEBGL ERRORS during 9:16 60fps capture!")

    inputs = []
    for clip_mp4, _ in shot_clips:
        inputs += ["-i", str(clip_mp4)]
    inputs += ["-i", str(wav_path)]
    audio_idx = len(shot_clips)

    filter_parts = [f"[{i}:v]fps={FPS},settb=AVTB,format=yuv420p[s{i}]" for i in range(len(shot_clips))]
    cur_label = "[s0]"
    cur_dur = shot_clips[0][1]["n_frames"] / FPS

    for i in range(1, len(shot_clips)):
        prev_meta = shot_clips[i - 1][1]
        next_meta = shot_clips[i][1]
        out_label = f"[v{i}]"
        d_sec = prev_meta["dissolve_frames"] / FPS
        if d_sec > 0.001:
            offset = round(cur_dur - d_sec, 6)
            filter_parts.append(
                f"{cur_label}[s{i}]xfade=transition=fade:duration={d_sec:.4f}:offset={offset:.6f},settb=AVTB{out_label}"
            )
            cur_dur = cur_dur + (next_meta["n_frames"] / FPS) - d_sec
        else:
            filter_parts.append(f"{cur_label}[s{i}]concat=n=2:v=1:a=0,settb=AVTB{out_label}")
            cur_dur = cur_dur + (next_meta["n_frames"] / FPS)
        cur_label = out_label

    filter_parts.append(
        f"{cur_label}eq=contrast=1.03:saturation=1.04:gamma=0.99,"
        f"format=yuv420p,"
        f"setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709[vfinal]"
    )
    filter_parts.append(f"[{audio_idx}:a]loudnorm=I=-14:TP=-1.5:LRA=11[afinal]")
    filter_complex = ";".join(filter_parts)

    out_9x16 = SOCIAL_DIR / "taj-mahal-golden-dusk-9x16.mp4"
    cmd = (
        ["ffmpeg", "-y"]
        + inputs
        + [
            "-filter_complex", filter_complex,
            "-map", "[vfinal]",
            "-map", "[afinal]",
            "-c:v", "libx264",
            "-profile:v", "high",
            "-level:v", "4.2",
            "-preset", "slow",
            "-crf", "18",
            "-maxrate", "16M",
            "-bufsize", "32M",
            "-g", "120",
            "-r", str(FPS),
            "-pix_fmt", "yuv420p",
            "-color_range", "tv",
            "-colorspace", "bt709",
            "-color_primaries", "bt709",
            "-color_trc", "bt709",
            "-c:a", "aac",
            "-b:a", "192k",
            "-ar", "48000",
            "-ac", "2",
            "-shortest",
            "-movflags", "+faststart",
            str(out_9x16),
        ]
    )
    print(f"[social 9:16] Mastering Rec.709 1080x1920 60fps -> {out_9x16}")
    subprocess.run(cmd, check=True)

    audit_video(out_9x16, "9:16 Social Vertical Master")

    # Build final 6-frame storyboard proof extracted directly from the mastered 9:16 MP4!
    proof_tmp = SOCIAL_DIR / "_proof_9x16_tmp"
    proof_tmp.mkdir(parents=True, exist_ok=True)
    proof_times = [
        (0.0, "00:00.0 · Frame 0 Cover Hook"),
        (5.2, "00:05.2 · Pool Mirror Glide"),
        (8.4, "00:08.4 · Pishtaq & Inlay"),
        (11.8, "00:11.8 · Interior Sanctum"),
        (15.2, "00:15.2 · Amrud Dome Arc"),
        (18.2, "00:18.2 · Golden Dusk Finale"),
    ]
    items = []
    for idx, (ts, label) in enumerate(proof_times):
        p_img = proof_tmp / f"p_{idx}.png"
        subprocess.run(
            ["ffmpeg", "-y", "-ss", str(ts), "-i", str(out_9x16), "-frames:v", "1", str(p_img)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        items.append((p_img, label))

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1920, "height": 1080})
        compose_vertical_proof_sheet(context, items, SOCIAL_DIR / "proof-9x16-storyboard.png")
        browser.close()

    shutil.rmtree(proof_tmp, ignore_errors=True)
    shutil.rmtree(FRAMES_9X16_DIR, ignore_errors=True)
    if wav_path.exists():
        wav_path.unlink()
    print(f"[done] 9:16 vertical social master complete: {out_9x16}")


def audit_video(mp4_path: Path, label: str):
    size_mb = mp4_path.stat().st_size / (1024 * 1024)
    bd = subprocess.run(
        ["ffmpeg", "-i", str(mp4_path), "-vf", "blackdetect=d=0.015:pix_th=0.05", "-an", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    black_lines = [ln.strip() for ln in bd.stderr.splitlines() if "black_start" in ln]
    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height,pix_fmt,color_range,color_space,color_primaries,color_transfer,r_frame_rate,bit_rate,duration,nb_frames",
            "-of", "default=noprint_wrappers=1", str(mp4_path),
        ],
        capture_output=True, text=True,
    )
    print(f"\n=== AUDIT: {label} ({size_mb:.1f} MB) ===")
    print(probe.stdout.strip())
    print("blackdetect:", black_lines if black_lines else "NONE (zero black frames)")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview-9x16", action="store_true")
    parser.add_argument("--export-16x9", action="store_true")
    parser.add_argument("--export-9x16", action="store_true")
    args = parser.parse_args()

    if not (args.preview_9x16 or args.export_16x9 or args.export_9x16):
        args.export_16x9 = True
        args.export_9x16 = True

    if args.export_16x9:
        export_social_16x9()

    if args.preview_9x16 or args.export_9x16:
        httpd, port = start_static_server(DIST_DIR)
        base_url = f"http://127.0.0.1:{port}"
        try:
            if args.preview_9x16:
                preview_9x16(base_url)
            if args.export_9x16:
                export_social_9x16(base_url)
        finally:
            httpd.shutdown()


if __name__ == "__main__":
    main()
