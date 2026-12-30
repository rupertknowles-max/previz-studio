"""Loopback-only Blender import for Lite, using Blender's bundled Python."""
import argparse
import hashlib
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
from urllib.request import build_opener, ProxyHandler

ROOT = Path(__file__).resolve().parent
PORT = 8011
LIMIT = 512 * 1024**2
conversion = threading.Lock()


class LiteHandler(BaseHTTPRequestHandler):
    timeout = 60

    def reply(self, status, data, kind="text/plain"):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        host = f"127.0.0.1:{self.server.server_port}"
        origin = "http://" + host
        return self.headers.get("Host") == host and self.headers.get("Origin", origin) == origin

    def do_GET(self):
        if not self.allowed():
            return self.reply(403, b"Local access only.")
        if self.path == "/api/lite":
            return self.reply(200, b"PreViz Studio Lite")
        if self.path != "/":
            return self.reply(404, b"Not found.")
        html = (ROOT / "dist-lite/index.html").read_bytes()
        self.reply(200, html.replace(b"<head>", b'<head><meta name="lite-blender">', 1),
                   "text/html; charset=utf-8")

    def do_POST(self):
        if (not self.allowed() or not self.headers.get("Origin")
                or self.headers.get("X-Stillframe") != "1"):
            return self.reply(403, b"Use the local Lite app.")
        if self.path != "/api/convert":
            return self.reply(404, b"Not found.")
        length = self.headers.get("Content-Length", "")
        if not length.isdecimal() or len(length) > 10 or not 8 <= int(length) <= LIMIT:
            return self.reply(413, b"Choose a .blend file up to 512 MiB.")
        if not conversion.acquire(blocking=False):
            return self.reply(409, b"Another Blender file is opening. Try again shortly.")
        try:
            with tempfile.TemporaryDirectory(prefix="previz-lite-") as folder:
                self.convert(Path(folder), int(length))
        finally:
            conversion.release()

    def convert(self, folder, remaining):
        source = folder / "scene.blend"
        preview = folder / "scene.glb"
        digest = hashlib.sha256()
        with source.open("wb") as output:
            while remaining:
                block = self.rfile.read(min(remaining, 1024**2))
                if not block:
                    return self.reply(400, b"Incomplete Blender file.")
                output.write(block)
                digest.update(block)
                remaining -= len(block)
        with source.open("rb") as stream:
            if not stream.read(8).startswith((b"BLENDER", b"\x28\xb5\x2f\xfd", b"\x1f\x8b")):
                return self.reply(400, b"Expected a Blender file.")
        try:
            subprocess.run([
                os.getenv("BLENDER", "blender"), "--background", "--factory-startup",
                "--disable-autoexec", str(source), "--python-exit-code", "1",
                "--python", str(ROOT / "scripts/export_glb.py"), "--", str(preview),
            ], cwd=folder, check=True, timeout=900)
            camera = json.loads(preview.with_suffix(".json").read_bytes())
            metadata = json.dumps({"key": digest.hexdigest(), "camera": camera}).encode()
            size = preview.stat().st_size
        except (OSError, subprocess.SubprocessError, ValueError):
            return self.reply(422, b"Blender could not open this scene. Check the file and Blender version.")
        # Send camera metadata followed by the binary preview in one response.
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(len(metadata) + size))
        self.send_header("X-Metadata-Length", str(len(metadata)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(metadata)
        with preview.open("rb") as stream:
            shutil.copyfileobj(stream, self.wfile)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    url = f"http://127.0.0.1:{args.port}/"
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), LiteHandler)
    except OSError:
        # Reopen the running edition without interrupting an import.
        try:
            with build_opener(ProxyHandler({})).open(url + "api/lite", timeout=2) as response:
                if response.read(64) != b"PreViz Studio Lite":
                    raise OSError()
        except OSError:
            sys.exit(f"Port {args.port} is busy. Close the other app and try again.")
        if args.open:
            subprocess.run(["open", url], check=True)
        return
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(url, flush=True)
        print("Keep this window open. Press Control-C to stop PreViz Studio Lite.")
        if args.open:
            subprocess.run(["open", url])
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
