import base64
import functools
import http.server
import json
import shutil
import socketserver
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
OUT_DIR = ROOT / ".world-check"
OUT_DIR.mkdir(parents=True, exist_ok=True)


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


def capture_views():
    httpd, port = start_static_server(DIST_DIR)
    base_url = f"http://127.0.0.1:{port}"

    dawn_views = [
        ("dawn_wide", f"{base_url}/?cam=wide&q=3&t=0.06", "WIDE  |  Great Gate Reveal (Dawn t=0.06, q=3)"),
        ("dawn_hero", f"{base_url}/?cam=hero&q=3&t=0.06", "HERO  |  Cypress Avenue & Tank Mirror (Dawn t=0.06)"),
        ("dawn_closeup", f"{base_url}/?cam=closeup&q=3&t=0.06", "CLOSEUP  |  Pishtaq Pietra Dura & Onion Dome (Dawn)"),
        ("dawn_seam", f"{base_url}/?cam=seam&q=3&t=0.06", "SEAM  |  Fountains, Wet Rim & Plinth Stairs (Dawn)"),
        ("dawn_interior", f"{base_url}/?cam=interior&q=3&t=0.06", "INTERIOR  |  Hasht-Bihisht Jali Lace & Lamp (Dawn)"),
        ("dawn_detail", f"{base_url}/?cam=detail&q=3&t=0.06", "DETAIL  |  Pietra Dura Dado, Calligraphy & Ashlar (Dawn)"),
    ]

    golden_views = [
        ("gold_wide", f"{base_url}/?cam=wide&q=3&t=0.72", "WIDE  |  Great Gate Reveal (Golden Hour t=0.72, q=3)"),
        ("gold_hero", f"{base_url}/?cam=hero&q=3&t=0.72", "HERO  |  Cypress Avenue & Tank Mirror (Golden Hour t=0.72)"),
        ("gold_closeup", f"{base_url}/?cam=closeup&q=3&t=0.72", "CLOSEUP  |  Pishtaq Pietra Dura & Onion Dome (Golden Hour)"),
        ("gold_seam", f"{base_url}/?cam=seam&q=3&t=0.72", "SEAM  |  Fountains, Wet Rim & Plinth Stairs (Golden Hour)"),
        ("gold_interior", f"{base_url}/?cam=interior&q=3&t=0.72", "INTERIOR  |  Hasht-Bihisht Jali Lace & Lamp (Golden Hour)"),
        ("gold_detail", f"{base_url}/?cam=detail&q=3&t=0.72", "DETAIL  |  Pietra Dura Dado, Calligraphy & Ashlar (Golden Hour)"),
    ]

    console_errors = []
    metrics_report = {}

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=[
                "--enable-webgl",
                "--ignore-gpu-blocklist",
                "--use-gl=angle",
            ],
        )
        context = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page = context.new_page()

        page.on("pageerror", lambda err: console_errors.append(f"PAGEERROR: {err}"))
        page.on(
            "console",
            lambda msg: console_errors.append(f"CONSOLE {msg.type}: {msg.text}")
            if msg.type == "error"
            else None,
        )

        def snap_set(items):
            captured = []
            for key, url, label in items:
                page.goto(url, wait_until="domcontentloaded")
                page.wait_for_function("() => window.__WORLD_READY__ === true", timeout=30000)
                page.wait_for_timeout(140)
                metrics = page.evaluate("() => window.__WORLD_METRICS__")
                metrics_report[key] = metrics
                img_path = OUT_DIR / f"{key}.png"
                page.screenshot(path=str(img_path), type="png")
                captured.append((img_path, label))
                print(
                    f"[captured] {key:14s} calls={metrics['calls']} tris={metrics['triangles']} "
                    f"frameMs={metrics['frameMs']:.1f} interior={metrics.get('interiorBlend', 0):.2f}"
                )
            return captured

        dawn_captured = snap_set(dawn_views)
        golden_captured = snap_set(golden_views)

        # Pass 6 direct reference-photo comparison captures (image_75903b.jpg + image_758d75.jpg framing!)
        dome_views = [
            ("elevation_dawn", f"{base_url}/?cam=elevation&q=3&t=0.06", "ELEVATION  |  Full Front Massing (Matches image_75903b.jpg, Dawn t=0.06)"),
            ("dome", f"{base_url}/?cam=dome&q=3&t=0.72", "DOME  |  Broad Amrud, Ogee Apex, 32-Petal Lotus & Ashlar (Matches image_758d75.jpg, Golden)"),
        ]
        dome_captured = snap_set(dome_views)

        # Default interactive HUD view at Dawn
        page.goto(f"{base_url}/?q=3&t=0.06", wait_until="domcontentloaded")
        page.wait_for_function("() => window.__WORLD_READY__ === true", timeout=30000)
        page.wait_for_timeout(150)
        page.screenshot(path=str(OUT_DIR / "hud-default.png"), type="png")

        def compose_grid(items, cols, out_file: Path):
            rows = (len(items) + cols - 1) // cols
            tile_w, tile_h = (800, 450)
            pad = 14
            header_h = 32
            total_w = pad * (cols + 1) + tile_w * cols
            total_h = pad * (rows + 1) + (tile_h + header_h) * rows

            b64_items = []
            for img_path, label in items:
                raw = img_path.read_bytes()
                b64_items.append((base64.b64encode(raw).decode("ascii"), label))

            comp_page = context.new_page()
            comp_page.set_viewport_size({"width": total_w, "height": total_h})
            tiles_html = ""
            for b64, label in b64_items:
                tiles_html += f"""
                  <div class="tile">
                    <div class="label">{label}</div>
                    <img src="data:image/png;base64,{b64}" width="{tile_w}" height="{tile_h}" />
                  </div>
                """
            comp_page.set_content(
                f"""
                <!doctype html>
                <html>
                  <head>
                    <style>
                      body {{
                        margin: 0;
                        background: #0d1016;
                        font-family: -apple-system, BlinkMacSystemFont, sans-serif;
                        padding: {pad}px;
                        display: grid;
                        grid-template-columns: repeat({cols}, {tile_w}px);
                        gap: {pad}px;
                      }}
                      .tile {{
                        background: #151922;
                        border: 1px solid #2b3242;
                        border-radius: 6px;
                        overflow: hidden;
                      }}
                      .label {{
                        height: {header_h}px;
                        line-height: {header_h}px;
                        padding: 0 12px;
                        font-size: 12px;
                        font-weight: 600;
                        letter-spacing: 0.04em;
                        color: #f2ece3;
                        background: #12161e;
                      }}
                      img {{ display: block; }}
                    </style>
                  </head>
                  <body>{tiles_html}</body>
                </html>
                """,
                wait_until="load",
            )
            comp_page.screenshot(path=str(out_file), type="png")
            comp_page.close()

        dawn_sheet = OUT_DIR / "contact-sheet-dawn.png"
        golden_sheet = OUT_DIR / "contact-sheet-golden.png"
        dome_compare = OUT_DIR / "dome-compare.png"
        compose_grid(dawn_captured, 3, dawn_sheet)
        compose_grid(golden_captured, 3, golden_sheet)
        compose_grid(dome_captured, 2, dome_compare)
        shutil.copyfile(dawn_sheet, OUT_DIR / "contact-sheet.png")

        browser.close()

    httpd.shutdown()

    (OUT_DIR / "metrics.json").write_text(
        json.dumps({"metrics": metrics_report, "errors": console_errors}, indent=2)
    )

    if console_errors:
        print("ERRORS FOUND:")
        for e in console_errors:
            print("  ", e)
    else:
        print("ZERO CONSOLE/PAGE ERRORS!")
    print(f"Dawn sheet:   {dawn_sheet}")
    print(f"Golden sheet: {golden_sheet}")


if __name__ == "__main__":
    capture_views()
