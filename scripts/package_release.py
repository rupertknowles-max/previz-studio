"""Build a versioned Mac package from an explicit list of runtime files."""
import json
import os
from pathlib import Path
import re
import argparse
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
NAME = f"PreViz-Studio-{VERSION}"
LAUNCHER = "Start PreViz Studio.command"
FILES = [
    LAUNCHER, "README.md", "CHANGELOG.md", "requirements.txt", "dist/index.html",
    "server.py", "session_cache.py", "project_files.py", "render_files.py",
    "samples/Courtyard.blend", "scripts/render.py", "scripts/export_glb.py",
    "licenses/inter.txt", "licenses/lucide.txt", "licenses/three.txt",
    "docs/screenshots/framing.jpg", "docs/screenshots/saved-cameras.jpg",
]


LITE_LAUNCHER = "Start PreViz Studio Lite.command"
LITE_FILES = [
    LITE_LAUNCHER, "LITE.md", "dist-lite/index.html", "lite_server.py", "scripts/export_glb.py",
]


def package(lite=False):
    name = f"PreViz-Studio-Lite-{VERSION}" if lite else NAME
    launcher = LITE_LAUNCHER if lite else LAUNCHER
    lock = json.loads((ROOT / "package-lock.json").read_text())
    if not re.fullmatch(r"\d+\.\d+\.\d+", VERSION) or not (
            VERSION == lock["version"] == lock["packages"][""]["version"]):
        raise ValueError("Package and lockfile versions must agree")
    if os.getenv("GITHUB_REF_TYPE") == "tag" and os.getenv("GITHUB_REF_NAME") != f"v{VERSION}":
        raise ValueError("The tag must match the app version")
    if f"## {VERSION}\n" not in (ROOT / "CHANGELOG.md").read_text():
        raise ValueError("Missing release notes")
    output = ROOT / "releases" / f"{name}.zip"
    output.parent.mkdir(exist_ok=True)
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        for filename in (LITE_FILES if lite else FILES):
            source = ROOT / filename
            if not source.is_file() or source.is_symlink():
                raise ValueError(f"Expected release file {filename}")
            archive.write(source, f"{name}/{filename}")
    with ZipFile(output) as archive:
        if archive.testzip() or not (archive.getinfo(f"{name}/{launcher}").external_attr >> 16) & 0o111:
            raise ValueError("Invalid ZIP or launcher is not executable")
    print(output)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--lite", action="store_true")
    package(parser.parse_args().lite)
